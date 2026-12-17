export interface NoteRange {
  low: number;
  high: number;
}

/** Peso/repetición del canto en su zona alta */
export type HighIntensity = 'low' | 'medium' | 'high';

/** Perfil de la melodía de un canto (agnóstico al cantante) */
export interface MelodyProfile {
  melodyMinMidi: number;
  melodyMaxMidi: number;
  tessituraCenterMidi: number;
  highIntensity: HighIntensity;
}

/** Perfil vocal del usuario */
export interface VoiceProfile {
  minMidi: number;
  maxMidi: number;
  tonePreferenceSemitones: number;
  comfortTopBuffer: number;
}

export const DEFAULT_COMFORT_TOP_BUFFER = 2;
export const MIN_COMFORT_TOP_BUFFER = 0;
export const MAX_COMFORT_TOP_BUFFER = 4;

export interface SongMelodyData {
  originalKey: number;
  melodyMinMidi: number;
  melodyMaxMidi: number;
  tessituraCenterMidi: number;
  highIntensity?: HighIntensity;
  familyId?: string;
  comment?: string;
}

/**
 * Campos heredados usados por datos persistidos antes del refactor
 * (`low`, `high`, `tessitura`). Se aceptan al leer y se normalizan.
 */
export interface LegacyMelodyFields {
  low?: number;
  high?: number;
  tessitura?: number;
}

export type SongMelodyDataInput = Partial<SongMelodyData> & LegacyMelodyFields;

export type VocalVerdictStatus = 'optimal' | 'aceptable' | 'dificil' | 'fuera';

export interface VocalVerdict {
  score: number;
  status: VocalVerdictStatus;
  reason: string;
  offset: number;
}
