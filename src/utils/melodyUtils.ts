/**
 * melodyUtils.ts - Helpers puros para los datos de melodía
 *
 * Centraliza la lectura y normalización de SongMelodyData para que el
 * analizador, el almacenamiento y el editor trabajen siempre con datos
 * consistentes:
 * - melodyMinMidi <= melodyMaxMidi
 * - valores enteros
 * - tessituraCenterMidi siempre dentro de [melodyMinMidi, melodyMaxMidi]
 * - si falta la tesitura se usa el punto medio
 * - highIntensity por defecto 'medium'
 *
 * Acepta también los campos heredados `low`, `high` y `tessitura` para
 * mantener compatibles los datos guardados y los backups antiguos.
 *
 * No importa AsyncStorage ni otros módulos de almacenamiento para evitar
 * dependencias circulares.
 */
import {
  HighIntensity,
  SongMelodyData,
  SongMelodyDataInput,
} from './melodyTypes';

/** Limita un valor al intervalo [min, max] */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Indica si un número es un MIDI utilizable */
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

/** Normaliza el valor de highIntensity; si falta o no es válido usa 'medium' */
export function normalizeHighIntensity(value: unknown): HighIntensity {
  return value === 'low' || value === 'high' || value === 'medium'
    ? value
    : 'medium';
}

/**
 * Devuelve los extremos reales de la melodía en MIDI, ordenados y redondeados.
 * Acepta tanto los campos canónicos como los heredados.
 */
export function getMelodyBounds(melody: SongMelodyDataInput): {
  minMidi: number;
  maxMidi: number;
} {
  const rawMin = firstFiniteNumber(melody.melodyMinMidi, melody.low);
  const rawMax = firstFiniteNumber(melody.melodyMaxMidi, melody.high);
  const min = rawMin !== undefined ? Math.round(rawMin) : 0;
  const max =
    rawMax !== undefined ? Math.round(rawMax) : min;
  return {
    minMidi: Math.min(min, max),
    maxMidi: Math.max(min, max),
  };
}

/**
 * Devuelve la nota central (tesitura) efectiva de una melodía.
 * Si no está definida o no es válida, usa el punto medio del rango.
 * Siempre queda dentro de [minMidi, maxMidi].
 */
export function getMelodyCenter(melody: SongMelodyDataInput): number {
  const { minMidi, maxMidi } = getMelodyBounds(melody);
  const fallback = Math.round((minMidi + maxMidi) / 2);
  const rawCenter = firstFiniteNumber(
    melody.tessituraCenterMidi,
    melody.tessitura,
  );
  const raw =
    rawCenter !== undefined ? Math.round(rawCenter) : fallback;
  return clamp(raw, minMidi, maxMidi);
}

/**
 * Devuelve una copia normalizada de los datos de melodía con el esquema
 * canónico (melodyMinMidi, melodyMaxMidi, tessituraCenterMidi, highIntensity).
 */
export function normalizeMelodyData(
  melody: SongMelodyDataInput,
): SongMelodyData {
  const { minMidi, maxMidi } = getMelodyBounds(melody);
  const center = getMelodyCenter(melody);
  const rawKey = firstFiniteNumber(melody.originalKey);
  const originalKey =
    rawKey !== undefined
      ? ((Math.round(rawKey) % 12) + 12) % 12
      : 0;

  const normalized: SongMelodyData = {
    originalKey,
    melodyMinMidi: minMidi,
    melodyMaxMidi: maxMidi,
    tessituraCenterMidi: center,
    highIntensity: normalizeHighIntensity(melody.highIntensity),
  };

  if (melody.familyId !== undefined) {
    normalized.familyId = melody.familyId;
  }
  if (melody.comment !== undefined) {
    normalized.comment = melody.comment;
  }

  return normalized;
}

/**
 * Comprueba si unos datos de melodía son válidos sin modificarlos.
 * La tesitura y highIntensity son opcionales.
 */
export function isMelodyDataValid(melody: SongMelodyDataInput): boolean {
  const rawMin = firstFiniteNumber(melody.melodyMinMidi, melody.low);
  const rawMax = firstFiniteNumber(melody.melodyMaxMidi, melody.high);
  if (rawMin === undefined || rawMax === undefined) {
    return false;
  }
  if (rawMin > rawMax) {
    return false;
  }

  const rawCenter = firstFiniteNumber(
    melody.tessituraCenterMidi,
    melody.tessitura,
  );
  if (rawCenter !== undefined) {
    if (rawCenter < rawMin || rawCenter > rawMax) {
      return false;
    }
  }

  if (
    melody.highIntensity !== undefined &&
    melody.highIntensity !== 'low' &&
    melody.highIntensity !== 'medium' &&
    melody.highIntensity !== 'high'
  ) {
    return false;
  }

  return true;
}
