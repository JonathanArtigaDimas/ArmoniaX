/**
 * chordLayout.ts - Colocación de los acordes encima de la letra
 *
 * Los acordes de ChordPro se dibujan sobre una línea de texto monoespaciada.
 * Cada acorde debe empezar en la misma columna que la sílaba que acompaña,
 * pero cuando dos acordes están muy juntos (o el acorde crece al transportar,
 * por ejemplo "Fa-" → "Fa#-") el texto de uno tapaba al siguiente.
 *
 * `buildChordLine` coloca los acordes en orden y garantiza siempre al menos
 * un espacio entre ellos. Si un acorde cabe en su columna original la respeta;
 * si no, se desplaza lo mínimo necesario hacia la derecha. Así se conserva la
 * alineación con la letra todo lo posible sin que los acordes se solapen.
 */

/** Acorde y columna (en caracteres) donde debe empezar sobre la letra */
export interface ChordPlacement {
  chord: string;
  position: number;
}

/** Espacios mínimos que deben separar dos acordes contiguos */
const MIN_CHORD_GAP = 1;

/**
 * Construye la línea de acordes sin solapamientos.
 *
 * @param chordPositions - Acordes con su posición original en la letra
 * @returns Línea de texto con los acordes separados por al menos un espacio
 *
 * Ejemplo:
 *   [{chord: 'Fa#-', position: 0}, {chord: 'Mi', position: 3}]
 *   → 'Fa#- Mi'
 *
 *   [{chord: 'Do', position: 0}, {chord: 'Sol', position: 1}]
 *   → 'Do Sol'   (Sol se desplaza una columna, no se superpone)
 */
export function buildChordLine(chordPositions: ChordPlacement[]): string {
  if (chordPositions.length === 0) {
    return '';
  }

  // Orden estable por columna: los acordes de una misma sílaba conservan
  // el orden en que aparecen en el ChordPro original.
  const sorted = chordPositions
    .map((placement, index) => ({...placement, index}))
    .sort((a, b) => a.position - b.position || a.index - b.index);

  let line = '';
  /** Columna mínima donde puede empezar el siguiente acorde */
  let nextFree = 0;

  for (const {chord, position} of sorted) {
    if (!chord) {
      continue;
    }

    const start = Math.max(position, nextFree);
    if (start > line.length) {
      line += ' '.repeat(start - line.length);
    }
    line += chord;

    // Reserva un espacio de separación para el acorde siguiente.
    nextFree = start + chord.length + MIN_CHORD_GAP;
  }

  return line.trimEnd();
}
