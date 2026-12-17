import {
  DEFAULT_COMFORT_TOP_BUFFER,
  HighIntensity,
  MAX_COMFORT_TOP_BUFFER,
  MelodyProfile,
  MIN_COMFORT_TOP_BUFFER,
  SongMelodyData,
  SongMelodyDataInput,
  VoiceProfile,
  VocalVerdict,
  VocalVerdictStatus,
} from './melodyTypes';
import { loadMelodyOverrides } from './melodyStorage';
import {
  clamp,
  getMelodyBounds,
  getMelodyCenter,
  normalizeHighIntensity,
  normalizeMelodyData,
} from './melodyUtils';
import { formatSemitoneCount } from './vocalUtils';

/** Rango de candidatos de transporte (cubre diferencias hombre/mujer) */
export const SHIFT_CANDIDATE_MIN = -12;
export const SHIFT_CANDIDATE_MAX = 12;

/** Porcentaje del rango vocal usado como objetivo suave del centro */
export const CENTER_TARGET_RATIO = 0.55;

/**
 * Coste de un candidato de transporte, separado por prioridades:
 * 1. safety: exceso sobre el techo o déficit bajo el suelo de la voz.
 * 2. character: fatiga en zona alta o bajada innecesaria según highIntensity.
 * 3. centerDistance: cercanía de la tesitura transportada al centro cómodo.
 *
 * Cada nivel solo se compara si el anterior empata, de modo que el
 * desempate por centro nunca puede anular una decisión de rango o fatiga.
 */
interface ShiftCost {
  safety: number;
  character: number;
  centerDistance: number;
}

function isBetterCost(candidate: ShiftCost, best: ShiftCost): boolean {
  if (candidate.safety !== best.safety) {
    return candidate.safety < best.safety;
  }
  if (candidate.character !== best.character) {
    return candidate.character < best.character;
  }
  return candidate.centerDistance < best.centerDistance;
}

/** Penalización por cada semitono fuera de la ventana válida de la voz */
const TOP_EXCESS_PENALTY = 100;
const BOTTOM_EXCESS_PENALTY = 25;

/** Pesos del coste de carácter: exceder el margen pesa más que bajarse de más */
const FATIGUE_OVER_WEIGHT = 2;
const UNNECESSARY_LOWER_WEIGHT = 1;
const CENTER_TIEBREAK_WEIGHT = 1;

/** Si la tesitura está a esta distancia o menos del agudo, se trata como exigente */
const NEAR_TOP_SEMITONES = 3;

/**
 * Perfil vocal de entrada. Acepta el esquema canónico (`minMidi`, `maxMidi`,
 * `tonePreferenceSemitones`, `comfortTopBuffer`) y los campos heredados
 * (`lowerNote`, `lowerOctave`, `upperNote`, `upperOctave`, `preferenceOffset`).
 */
export interface VocalRangeInput {
  minMidi?: number;
  maxMidi?: number;
  tonePreferenceSemitones?: number;
  comfortTopBuffer?: number;
  // Campos heredados (compatibilidad con datos guardados y tests antiguos)
  lowerNote?: number;
  lowerOctave?: number;
  upperNote?: number;
  upperOctave?: number;
  preferenceOffset?: number;
}

let staticMelodyData: Record<string, SongMelodyData> | null = null;

async function getStaticData(): Promise<Record<string, SongMelodyData>> {
  if (!staticMelodyData) {
    const { MELODY_DATA } = await import('../data/melodyData');
    staticMelodyData = MELODY_DATA;
  }
  return staticMelodyData;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function firstFiniteNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (isFiniteNumber(value)) {
      return value;
    }
  }
  return undefined;
}

/** Convierte el rango vocal almacenado en un perfil vocal canónico */
export function toVoiceProfile(range: VocalRangeInput): VoiceProfile {
  const legacyMin =
    isFiniteNumber(range.lowerNote) && isFiniteNumber(range.lowerOctave)
      ? range.lowerOctave * 12 + range.lowerNote
      : undefined;
  const legacyMax =
    isFiniteNumber(range.upperNote) && isFiniteNumber(range.upperOctave)
      ? range.upperOctave * 12 + range.upperNote
      : undefined;

  const rawMin = firstFiniteNumber(range.minMidi, legacyMin) ?? 0;
  const rawMax = firstFiniteNumber(range.maxMidi, legacyMax) ?? rawMin;
  const minMidi = Math.min(Math.round(rawMin), Math.round(rawMax));
  const maxMidi = Math.max(Math.round(rawMin), Math.round(rawMax));

  const pref =
    firstFiniteNumber(
      range.tonePreferenceSemitones,
      range.preferenceOffset,
    ) ?? 0;
  const buffer =
    firstFiniteNumber(range.comfortTopBuffer) ??
    DEFAULT_COMFORT_TOP_BUFFER;

  return {
    minMidi,
    maxMidi,
    tonePreferenceSemitones: Math.round(pref),
    comfortTopBuffer: clamp(
      Math.round(buffer),
      MIN_COMFORT_TOP_BUFFER,
      MAX_COMFORT_TOP_BUFFER,
    ),
  };
}

/** Convierte los datos de un canto en un perfil de melodía normalizado */
export function toMelodyProfile(melody: SongMelodyDataInput): MelodyProfile {
  const data = normalizeMelodyData(melody);
  return {
    melodyMinMidi: data.melodyMinMidi,
    melodyMaxMidi: data.melodyMaxMidi,
    tessituraCenterMidi: data.tessituraCenterMidi,
    highIntensity: normalizeHighIntensity(data.highIntensity),
  };
}

function resolveEffectiveIntensity(melody: MelodyProfile): HighIntensity {
  const intensity = normalizeHighIntensity(melody.highIntensity);
  if (intensity === 'high') {
    return 'high';
  }
  if (intensity === 'low') {
    return 'low';
  }
  const distanceToTop = melody.melodyMaxMidi - melody.tessituraCenterMidi;
  return distanceToTop <= NEAR_TOP_SEMITONES ? 'high' : 'medium';
}

/**
 * Evalúa todos los candidatos de transporte en [SHIFT_CANDIDATE_MIN,
 * SHIFT_CANDIDATE_MAX] y devuelve el de menor coste.
 *
 * Prioridades:
 * 1. Seguridad de rango: pasarse arriba del techo vocal penaliza mucho más
 *    que quedarse corto por abajo.
 * 2. Fatiga/carácter: 'high' reserva comfortTopBuffer semitonos antes del
 *    techo y evita bajar más de lo necesario; 'medium' reserva la mitad del
 *    margen; 'low' permite acercarse al techo sin forzar bajadas.
 * 3. Centro cómodo: la cercanía de la tesitura transportada al 55 % del
 *    rango vocal (+ preferencia) es solo un desempate suave.
 *
 * No se penaliza Math.abs(shift): un +5/+6 para una voz aguda es tan válido
 * como un −3 para una voz grave si ambos caen en la ventana válida.
 */
export function computeRecommendedShift(
  melody: MelodyProfile,
  voice: VoiceProfile,
): number {
  const rawMin = Math.min(melody.melodyMinMidi, melody.melodyMaxMidi);
  const rawMax = Math.max(melody.melodyMinMidi, melody.melodyMaxMidi);
  const melodyMinMidi = Math.round(rawMin);
  const melodyMaxMidi = Math.round(rawMax);
  const tessituraCenterMidi = clamp(
    Math.round(melody.tessituraCenterMidi),
    melodyMinMidi,
    melodyMaxMidi,
  );

  const rawVoiceMin = Math.min(voice.minMidi, voice.maxMidi);
  const rawVoiceMax = Math.max(voice.minMidi, voice.maxMidi);
  const voiceMinMidi = Math.round(rawVoiceMin);
  const voiceMaxMidi = Math.round(rawVoiceMax);
  const tonePreferenceSemitones = Math.round(
    voice.tonePreferenceSemitones || 0,
  );
  const comfortTopBuffer = clamp(
    Math.round(
      isFiniteNumber(voice.comfortTopBuffer)
        ? voice.comfortTopBuffer
        : DEFAULT_COMFORT_TOP_BUFFER,
    ),
    MIN_COMFORT_TOP_BUFFER,
    MAX_COMFORT_TOP_BUFFER,
  );

  const normalizedMelody: MelodyProfile = {
    melodyMinMidi,
    melodyMaxMidi,
    tessituraCenterMidi,
    highIntensity: normalizeHighIntensity(melody.highIntensity),
  };
  const effectiveIntensity = resolveEffectiveIntensity(normalizedMelody);

  /**
   * Techo de confort para fatiga. En 'low' no hay anclaje: la melodía puede
   * acercarse al techo real y el centro decide dentro de la ventana segura.
   * En 'medium' se reserva la mitad del margen y en 'high' el margen completo.
   */
  const comfortBuffer =
    effectiveIntensity === 'high'
      ? comfortTopBuffer
      : effectiveIntensity === 'medium'
        ? Math.floor(comfortTopBuffer / 2)
        : 0;
  const comfortCeiling = voiceMaxMidi - comfortBuffer;
  const usesComfortAnchor = effectiveIntensity !== 'low';

  const targetCenter = clamp(
    voiceMinMidi +
      Math.round((voiceMaxMidi - voiceMinMidi) * CENTER_TARGET_RATIO) +
      tonePreferenceSemitones,
    voiceMinMidi,
    voiceMaxMidi,
  );

  let bestShift = SHIFT_CANDIDATE_MIN;
  let bestCost: ShiftCost | null = null;

  for (
    let shift = SHIFT_CANDIDATE_MIN;
    shift <= SHIFT_CANDIDATE_MAX;
    shift += 1
  ) {
    const transposedLow = melodyMinMidi + shift;
    const transposedHigh = melodyMaxMidi + shift;

    // Prioridad 1: seguridad de rango (ventana válida).
    const topExcess = Math.max(0, transposedHigh - voiceMaxMidi);
    const bottomExcess = Math.max(0, voiceMinMidi - transposedLow);
    const safety =
      topExcess * TOP_EXCESS_PENALTY +
      bottomExcess * BOTTOM_EXCESS_PENALTY;

    // Prioridad 2: fatiga/carácter.
    let character = 0;
    if (usesComfortAnchor) {
      const fatigueExcess = Math.max(0, transposedHigh - comfortCeiling);
      const loweringExcess = Math.max(0, comfortCeiling - transposedHigh);
      character =
        fatigueExcess * FATIGUE_OVER_WEIGHT +
        loweringExcess * UNNECESSARY_LOWER_WEIGHT;
    }

    // Prioridad 3: desempate suave por centro de tesitura.
    const centerDistance =
      Math.abs(tessituraCenterMidi + shift - targetCenter) *
      CENTER_TIEBREAK_WEIGHT;

    const cost: ShiftCost = {safety, character, centerDistance};
    if (bestCost === null || isBetterCost(cost, bestCost)) {
      bestCost = cost;
      bestShift = shift;
    }
  }

  return bestShift;
}

export async function lookupMelodyData(name: string): Promise<SongMelodyData | null> {
  const normalized = normalizeName(name);
  const overrides = await loadMelodyOverrides();
  if (overrides[normalized]) {
    return normalizeMelodyData(overrides[normalized]);
  }
  const staticData = await getStaticData();
  if (staticData[normalized]) {
    return normalizeMelodyData(staticData[normalized]);
  }
  return null;
}

/**
 * Calcula el transporte recomendado y aplica el ajuste de familia melódica
 * manteniendo la melodía dentro de la ventana válida (o repartiendo el
 * exceso si la melodía es más ancha que la voz).
 */
export function computeRecommendedOffset(
  melody: SongMelodyDataInput,
  vocalRange: VocalRangeInput,
  familyAdjustment: number = 0,
): number {
  const melodyProfile = toMelodyProfile(melody);
  const voice = toVoiceProfile(vocalRange);
  let shift = computeRecommendedShift(melodyProfile, voice);

  if (familyAdjustment !== 0 && Number.isFinite(familyAdjustment)) {
    const minValidShift = voice.minMidi - melodyProfile.melodyMinMidi;
    const maxValidShift = voice.maxMidi - melodyProfile.melodyMaxMidi;

    if (minValidShift <= maxValidShift) {
      shift = clamp(
        shift + Math.round(familyAdjustment),
        minValidShift,
        maxValidShift,
      );
    } else {
      shift = Math.round((minValidShift + maxValidShift) / 2);
    }
  }

  return shift;
}

export function analyzeVocalFit(
  melody: SongMelodyDataInput,
  offset: number,
  vocalRange: VocalRangeInput,
): VocalVerdict {
  const data = normalizeMelodyData(melody);
  const voice = toVoiceProfile(vocalRange);
  const userLower = voice.minMidi;
  const userUpper = voice.maxMidi;

  const transposedLow = data.melodyMinMidi + offset;
  const transposedHigh = data.melodyMaxMidi + offset;

  const overlapLow = Math.max(transposedLow, userLower);
  const overlapHigh = Math.min(transposedHigh, userUpper);

  const melodySpan = transposedHigh - transposedLow;
  const overlapSpan = Math.max(0, overlapHigh - overlapLow);
  const fitRatio = melodySpan > 0 ? overlapSpan / melodySpan : 1;

  let status: VocalVerdictStatus;
  let reason: string;

  if (transposedLow >= userLower && transposedHigh <= userUpper) {
    status = 'optimal';
    reason = 'La melodía completa cabe cómodamente en tu rango';
  } else if (fitRatio >= 0.8) {
    status = 'aceptable';
    const parts: string[] = [];
    if (transposedLow < userLower) {
      parts.push(
        `${formatSemitoneCount(userLower - transposedLow)} por debajo`,
      );
    }
    if (transposedHigh > userUpper) {
      parts.push(
        `${formatSemitoneCount(transposedHigh - userUpper)} por encima`,
      );
    }
    reason = `Ligeramente fuera de rango: ${parts.join(' y ')}`;
  } else if (fitRatio >= 0.5) {
    status = 'dificil';
    const parts: string[] = [];
    if (transposedLow < userLower) {
      parts.push(
        `${formatSemitoneCount(userLower - transposedLow)} por debajo`,
      );
    }
    if (transposedHigh > userUpper) {
      parts.push(
        `${formatSemitoneCount(transposedHigh - userUpper)} por encima`,
      );
    }
    reason = `Parcialmente fuera de rango: ${parts.join(' y ')}`;
  } else {
    status = 'fuera';
    reason = 'La melodía queda mayormente fuera de tu rango vocal';
  }

  const score = Math.round(fitRatio * 100);

  return { score, status, reason, offset };
}

export function suggestFamilyByRange(melody: SongMelodyDataInput): string {
  const { minMidi, maxMidi } = getMelodyBounds(melody);
  const span = maxMidi - minMidi;
  if (span <= 10) return 'neutros_balanceados';
  if (minMidi < 40) return 'recitativos_graves';
  if (maxMidi > 60) return 'licorico_agudos';
  if (minMidi >= 40 && maxMidi <= 55) return 'festivos_salmos';
  return 'neutros_balanceados';
}

// Re-export para consumidores que solo importaban helpers desde aquí
export { getMelodyCenter };
