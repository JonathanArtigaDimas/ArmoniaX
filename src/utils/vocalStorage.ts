/**
 * vocalStorage.ts - Persistencia de preferencias de rango vocal
 *
 * Guarda y carga el perfil vocal del usuario con el esquema canónico:
 * - Género (hombre/mujer)
 * - minMidi: límite grave real
 * - maxMidi: límite agudo real
 * - tonePreferenceSemitones: ajuste fino manual (-8 a +8)
 * - comfortTopBuffer: margen de respiro antes del techo (0 a 4)
 *
 * Al leer se aceptan también los campos heredados
 * (`lowerNote`, `lowerOctave`, `upperNote`, `upperOctave`,
 * `preferenceOffset`) para mantener compatibles datos guardados y backups.
 *
 * Clave de AsyncStorage: 'vocal_range'
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_COMFORT_TOP_BUFFER,
  MAX_COMFORT_TOP_BUFFER,
  MIN_COMFORT_TOP_BUFFER,
  VoiceProfile,
} from './melodyTypes';

/** Clave de AsyncStorage para el rango vocal */
const STORAGE_KEY = 'vocal_range';

/** Perfil vocal del usuario */
export interface VocalRangeData extends VoiceProfile {
  gender: 'hombre' | 'mujer';
}

/** Campos heredados de versiones anteriores */
export interface LegacyVocalRangeData {
  gender?: 'hombre' | 'mujer';
  lowerNote?: number;
  lowerOctave?: number;
  upperNote?: number;
  upperOctave?: number;
  preferenceOffset?: number;
}

export type VocalRangeDataInput = Partial<VocalRangeData> & LegacyVocalRangeData;

/** Datos por defecto: hombre, Do3 (36) a Do5 (60) */
export const DEFAULT_VOCAL_RANGE: VocalRangeData = {
  gender: 'hombre',
  minMidi: 36, // Do3
  maxMidi: 60, // Do5
  tonePreferenceSemitones: 0,
  comfortTopBuffer: DEFAULT_COMFORT_TOP_BUFFER,
};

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

/**
 * Normaliza cualquier perfil vocal (canónico o heredado) al esquema actual.
 */
export function normalizeVocalRangeData(
  raw: VocalRangeDataInput | null | undefined,
): VocalRangeData {
  const data = raw ?? {};

  const legacyMin =
    isFiniteNumber(data.lowerNote) && isFiniteNumber(data.lowerOctave)
      ? data.lowerOctave * 12 + data.lowerNote
      : undefined;
  const legacyMax =
    isFiniteNumber(data.upperNote) && isFiniteNumber(data.upperOctave)
      ? data.upperOctave * 12 + data.upperNote
      : undefined;

  const rawMin =
    firstFiniteNumber(data.minMidi, legacyMin) ??
    DEFAULT_VOCAL_RANGE.minMidi;
  const rawMax =
    firstFiniteNumber(data.maxMidi, legacyMax) ??
    DEFAULT_VOCAL_RANGE.maxMidi;

  const minMidi = Math.min(Math.round(rawMin), Math.round(rawMax));
  const maxMidi = Math.max(Math.round(rawMin), Math.round(rawMax));

  const rawPref =
    firstFiniteNumber(
      data.tonePreferenceSemitones,
      data.preferenceOffset,
    ) ?? DEFAULT_VOCAL_RANGE.tonePreferenceSemitones;
  const rawBuffer =
    firstFiniteNumber(data.comfortTopBuffer) ??
    DEFAULT_VOCAL_RANGE.comfortTopBuffer;

  return {
    gender: data.gender === 'mujer' ? 'mujer' : 'hombre',
    minMidi,
    maxMidi,
    tonePreferenceSemitones: Math.round(rawPref),
    comfortTopBuffer: Math.min(
      MAX_COMFORT_TOP_BUFFER,
      Math.max(MIN_COMFORT_TOP_BUFFER, Math.round(rawBuffer)),
    ),
  };
}

/**
 * Carga las preferencias de rango vocal del usuario.
 * Si no hay datos guardados, retorna los valores por defecto.
 */
export async function loadVocalRange(): Promise<VocalRangeData> {
  try {
    const json = await AsyncStorage.getItem(STORAGE_KEY);
    if (json) {
      const data = JSON.parse(json) as VocalRangeDataInput;
      return normalizeVocalRangeData(data);
    }
  } catch {}
  return { ...DEFAULT_VOCAL_RANGE };
}

/**
 * Indica si el usuario ya guardó un rango vocal.
 * Permite distinguir entre "sin configurar" y los valores por defecto.
 */
export async function hasSavedVocalRange(): Promise<boolean> {
  try {
    const json = await AsyncStorage.getItem(STORAGE_KEY);
    return json !== null;
  } catch {
    return false;
  }
}

/**
 * Guarda las preferencias de rango vocal del usuario.
 */
export async function saveVocalRange(data: VocalRangeData): Promise<void> {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(normalizeVocalRangeData(data)),
    );
  } catch {}
}
