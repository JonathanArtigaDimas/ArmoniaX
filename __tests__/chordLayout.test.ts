/**
 * Pruebas de la colocación de acordes encima de la letra.
 *
 * El objetivo es que dos acordes nunca se superpongan, aunque el segundo
 * esté pegado al primero o el nombre del acorde crezca al transportar
 * (por ejemplo "Fa-" → "Fa#-").
 */
import {buildChordLine} from '../src/utils/chordLayout';
import {parseChordPro} from '../src/utils/chordProParser';

describe('buildChordLine', () => {
  test('respeta la columna original cuando hay espacio suficiente', () => {
    expect(
      buildChordLine([
        {chord: 'Do', position: 0},
        {chord: 'Sol', position: 8},
      ]),
    ).toBe('Do      Sol');
  });

  test('separa con un espacio acordes pegados en la misma sílaba', () => {
    expect(
      buildChordLine([
        {chord: 'Fa#-', position: 0},
        {chord: 'Mi', position: 0},
      ]),
    ).toBe('Fa#- Mi');
  });

  test('no deja que un acorde largo tape al siguiente', () => {
    // "Fa#-" ya no cabe antes de la columna 3: Mi se desplaza.
    expect(
      buildChordLine([
        {chord: 'Fa#-', position: 0},
        {chord: 'Mi', position: 3},
        {chord: 'Sol', position: 6},
      ]),
    ).toBe('Fa#- Mi Sol');
  });

  test('recupera la alineación original cuando vuelve a haber hueco', () => {
    expect(
      buildChordLine([
        {chord: 'Fa#-', position: 0},
        {chord: 'Mi', position: 2},
        {chord: 'Sol', position: 12},
      ]),
    ).toBe('Fa#- Mi     Sol');
  });

  test('ordena por columna aunque lleguen desordenados', () => {
    expect(
      buildChordLine([
        {chord: 'Sol', position: 6},
        {chord: 'Do', position: 0},
      ]),
    ).toBe('Do    Sol');
  });

  test('devuelve cadena vacía sin acordes', () => {
    expect(buildChordLine([])).toBe('');
  });

  test('parsea el caso real Fa#- seguido de Mi', () => {
    const [line] = parseChordPro('[Fa#-]Dios[Mi] mío', 0, 0, 'sharp');
    if (line.type !== 'chordpro') {
      throw new Error('La línea debería ser chordpro');
    }
    expect(buildChordLine(line.chordPositions)).toBe('Fa#- Mi');
  });
});
