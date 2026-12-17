/**
 * Pruebas de la lógica compartida de rango vocal.
 *
 * Verifican que la extracción desde VocalRangeScreen no cambió la
 * clasificación existente y que la barra de progreso se posiciona bien.
 */
import {
  VOCAL_DISPLAY_HIGH_MIDI,
  VOCAL_DISPLAY_LOW_MIDI,
  classifyVoiceType,
  formatMidiNote,
  formatSemitoneCount,
  formatSignedSemitones,
  formatVocalNote,
  formatVocalRange,
  getRangeProgress,
  octavesBetween,
  semitoneWord,
  toMidi,
} from '../src/utils/vocalUtils';

describe('conversión y formato', () => {
  test('convierte nota y octava a MIDI interno', () => {
    expect(toMidi(0, 3)).toBe(36); // Do3
    expect(toMidi(9, 2)).toBe(33); // La2
    expect(toMidi(5, 4)).toBe(53); // Fa4
  });

  test('calcula las octavas entre dos notas', () => {
    expect(octavesBetween(2, 4)).toBe(2);
    expect(octavesBetween(4, 4)).toBe(0);
    expect(octavesBetween(4, 2)).toBe(0);
  });

  test('formatea notas y rangos en estilo título', () => {
    expect(formatVocalNote(9, 2)).toBe('La2');
    expect(formatVocalNote(5, 4)).toBe('Fa4');
    expect(formatVocalNote(0, 3)).toBe('Do3');
    expect(
      formatVocalRange({
        lowerNote: 9,
        lowerOctave: 2,
        upperNote: 5,
        upperOctave: 4,
      }),
    ).toBe('La2 – Fa4');
  });

  test('formatea valores MIDI internos', () => {
    expect(formatMidiNote(toMidi(9, 2))).toBe('La2');
    expect(formatMidiNote(toMidi(4, 3))).toBe('Mi3');
    expect(formatMidiNote(toMidi(7, 4))).toBe('Sol4');
    expect(formatMidiNote(toMidi(0, 4) + 12)).toBe('Do5');
  });

  test('usa singular y plural al contar semitonos', () => {
    expect(semitoneWord(0)).toBe('semitonos');
    expect(semitoneWord(1)).toBe('semitono');
    expect(semitoneWord(-1)).toBe('semitono');
    expect(semitoneWord(2)).toBe('semitonos');
    expect(formatSemitoneCount(1)).toBe('1 semitono');
    expect(formatSemitoneCount(2)).toBe('2 semitonos');
    expect(formatSignedSemitones(1)).toBe('+1 semitono');
    expect(formatSignedSemitones(-1)).toBe('-1 semitono');
    expect(formatSignedSemitones(0)).toBe('0 semitonos');
  });
});

describe('clasificación de tipo de voz', () => {
  test('hombres', () => {
    expect(classifyVoiceType('hombre', 4, 2, 4, 4)).toBe('Bajo');       // Mi2–Mi4
    expect(classifyVoiceType('hombre', 9, 2, 5, 4)).toBe('Barítono');  // La2–Fa4
    expect(classifyVoiceType('hombre', 0, 3, 0, 5)).toBe('Tenor');     // Do3–Do5
  });

  test('mujeres', () => {
    expect(classifyVoiceType('mujer', 5, 3, 5, 5)).toBe('Contralto');     // Fa3–Fa5
    expect(classifyVoiceType('mujer', 9, 3, 9, 5)).toBe('Mezzosoprano'); // La3–La5
    expect(classifyVoiceType('mujer', 0, 4, 0, 6)).toBe('Soprano');      // Do4–Do6
  });
});

describe('barra de progreso del rango', () => {
  test('posiciona La2–Fa4 dentro del dominio visual', () => {
    const {start, end} = getRangeProgress(toMidi(9, 2), toMidi(5, 4));
    expect(start).toBeCloseTo(0.1875, 4);
    expect(end).toBeCloseTo(0.6042, 4);
  });

  test('recorta valores fuera del dominio', () => {
    expect(getRangeProgress(0, 200)).toEqual({start: 0, end: 1});
    expect(getRangeProgress(VOCAL_DISPLAY_LOW_MIDI, VOCAL_DISPLAY_HIGH_MIDI)).toEqual({
      start: 0,
      end: 1,
    });
  });

  test('nunca devuelve un fin menor que el inicio', () => {
    const {start, end} = getRangeProgress(60, 40);
    expect(end).toBeGreaterThanOrEqual(start);
  });
});
