/**
 * vocalUtils.ts - Lógica compartida de rango vocal
 *
 * Centraliza el cálculo de tesitura, clasificación de tipo de voz y
 * posicionamiento visual de la barra de rango. Se usa tanto en la pantalla
 * de Rango Vocal como en el resumen de la pestaña "Cantos y Voz".
 *
 * La conversión a MIDI usa la convención interna de la app:
 *   midi = octava * 12 + índiceNota
 * Por ejemplo, Do3 = 3 * 12 + 0 = 36.
 */
import {ESCALA} from './chordTransposer';

/** Definición de un tipo de voz y su rango de referencia */
export interface VoiceType {
  name: string;
  gender: 'hombre' | 'mujer';
  /** Nota más baja en la convención MIDI interna */
  lowerMidi: number;
  /** Nota más alta en la convención MIDI interna */
  upperMidi: number;
}

/** Tipos de voz con sus rangos de referencia */
export const VOICE_TYPES: VoiceType[] = [
  // Hombres
  {name: 'Bajo', gender: 'hombre', lowerMidi: 2 * 12 + 4, upperMidi: 4 * 12 + 4},       // Mi2 a Mi4
  {name: 'Barítono', gender: 'hombre', lowerMidi: 2 * 12 + 7, upperMidi: 4 * 12 + 7},   // Sol2 a Sol4
  {name: 'Tenor', gender: 'hombre', lowerMidi: 3 * 12 + 0, upperMidi: 5 * 12 + 0},       // Do3 a Do5
  {name: 'Contratenor', gender: 'hombre', lowerMidi: 3 * 12 + 4, upperMidi: 5 * 12 + 4}, // Mi3 a Mi5
  // Mujeres
  {name: 'Contralto', gender: 'mujer', lowerMidi: 3 * 12 + 5, upperMidi: 5 * 12 + 5},   // Fa3 a Fa5
  {name: 'Mezzosoprano', gender: 'mujer', lowerMidi: 3 * 12 + 9, upperMidi: 5 * 12 + 9}, // La3 a La5
  {name: 'Soprano', gender: 'mujer', lowerMidi: 4 * 12 + 0, upperMidi: 6 * 12 + 0},      // Do4 a Do6
];

/** Dominio visual de la barra: Do2 (24) → Do6 (72) en la convención interna */
export const VOCAL_DISPLAY_LOW_MIDI = 24;
export const VOCAL_DISPLAY_HIGH_MIDI = 72;

/** Datos mínimos para formatear un rango vocal */
export interface VocalRangeLike {
  lowerNote: number;
  lowerOctave: number;
  upperNote: number;
  upperOctave: number;
}

/**
 * Convierte nota + octava a la convención MIDI interna.
 */
export function toMidi(noteIndex: number, octave: number): number {
  return octave * 12 + noteIndex;
}

/**
 * Calcula la cantidad de octavas entre dos notas.
 * La nota intermedia no afecta al cálculo de octavas.
 */
export function octavesBetween(lowerOctave: number, upperOctave: number): number {
  return Math.max(0, upperOctave - lowerOctave);
}

/**
 * Clasifica el tipo de voz basado en el rango seleccionado.
 * Conserva el algoritmo original: elige el tipo cuyo rango contiene
 * una mayor porción del rango del usuario.
 */
export function classifyVoiceType(
  gender: 'hombre' | 'mujer',
  lowerNote: number,
  lowerOctave: number,
  upperNote: number,
  upperOctave: number,
): string {
  const userLower = toMidi(lowerNote, lowerOctave);
  const userUpper = toMidi(upperNote, upperOctave);
  const userRange = userUpper - userLower;

  const candidates = VOICE_TYPES.filter(v => v.gender === gender);

  if (candidates.length === 0) {
    return 'Desconocido';
  }

  let bestMatch = candidates[0];
  let bestScore = Infinity;

  for (const voice of candidates) {
    const overlapLower = Math.max(userLower, voice.lowerMidi);
    const overlapUpper = Math.min(userUpper, voice.upperMidi);
    const overlap = Math.max(0, overlapUpper - overlapLower);
    const score = userRange - overlap;

    if (score < bestScore) {
      bestScore = score;
      bestMatch = voice;
    }
  }

  return bestMatch.name;
}

/**
 * Formatea una nota con octava en estilo título: "La2", "Fa4".
 */
export function formatVocalNote(noteIndex: number, octave: number): string {
  const name = ESCALA[noteIndex] ?? '';
  if (!name) {
    return `${octave}`;
  }
  return name.charAt(0) + name.slice(1).toLowerCase() + octave;
}

/**
 * Formatea un valor MIDI interno como nota con octava: "Mi3".
 * Útil para mostrar rangos melódicos calculados.
 */
export function formatMidiNote(midi: number): string {
  const octave = Math.floor(midi / 12);
  const noteIndex = ((midi % 12) + 12) % 12;
  return formatVocalNote(noteIndex, octave);
}

/**
 * Devuelve la palabra "semitono" o "semitonos" según la cantidad.
 */
export function semitoneWord(count: number): string {
  return Math.abs(count) === 1 ? 'semitono' : 'semitonos';
}

/**
 * Formatea una cantidad con su unidad: "1 semitono", "2 semitonos".
 */
export function formatSemitoneCount(count: number): string {
  return `${count} ${semitoneWord(count)}`;
}

/**
 * Formatea un desplazamiento con signo: "+2 semitonos", "-1 semitono".
 */
export function formatSignedSemitones(count: number): string {
  const sign = count > 0 ? '+' : '';
  return `${sign}${formatSemitoneCount(count)}`;
}

/**
 * Formatea un rango completo: "La2 – Fa4".
 */
export function formatVocalRange(data: VocalRangeLike): string {
  return `${formatVocalNote(data.lowerNote, data.lowerOctave)} – ${formatVocalNote(
    data.upperNote,
    data.upperOctave,
  )}`;
}

/**
 * Calcula la posición (0-1) del rango dentro del dominio visual.
 * Se recorta para evitar desbordes en la barra.
 */
export function getRangeProgress(
  lowerMidi: number,
  upperMidi: number,
): {start: number; end: number} {
  const span = VOCAL_DISPLAY_HIGH_MIDI - VOCAL_DISPLAY_LOW_MIDI;
  const clamp = (value: number) => Math.min(1, Math.max(0, value));

  const start = clamp((lowerMidi - VOCAL_DISPLAY_LOW_MIDI) / span);
  const end = clamp((upperMidi - VOCAL_DISPLAY_LOW_MIDI) / span);

  return {start, end: Math.max(start, end)};
}
