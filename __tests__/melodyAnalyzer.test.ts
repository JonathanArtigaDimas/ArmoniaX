/**
 * Pruebas de la lógica de melodía y de la recomendación vocal.
 *
 * Verifican:
 * - Normalización de los datos de melodía (incluidos los campos heredados).
 * - Que el transporte respeta las prioridades del motor: seguridad de rango,
 *   margen/fatiga según highIntensity y, solo al final, cercanía del centro.
 * - Que una voz aguda puede recibir desplazamientos positivos sin sesgo a 0.
 * - Que los mensajes usan "1 semitono" / "2 semitonos" correctamente.
 */
import {
  analyzeVocalFit,
  computeRecommendedOffset,
} from '../src/utils/melodyAnalyzer';
import {
  clamp,
  getMelodyCenter,
  isMelodyDataValid,
  normalizeMelodyData,
} from '../src/utils/melodyUtils';
import {
  HighIntensity,
  SongMelodyData,
  SongMelodyDataInput,
} from '../src/utils/melodyTypes';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));

// Barítono: La2 (33) — Fa#4 (54)
const VOZ_BARITONO = {
  minMidi: 33,
  maxMidi: 54,
  tonePreferenceSemitones: 0,
  comfortTopBuffer: 2,
};

// Voz más aguda: La3 (45) — Re5 (62)
const VOZ_AGUDA = {
  minMidi: 45,
  maxMidi: 62,
  tonePreferenceSemitones: 0,
  comfortTopBuffer: 2,
};

// Rango heredado: La2 (33) — Fa4 (53)
const VOZ_LA2_FA4 = {
  lowerNote: 9,
  lowerOctave: 2,
  upperNote: 5,
  upperOctave: 4,
};

// Voz estrecha heredada: Mi3 (40) — Mi4 (52)
const VOZ_MI3_MI4 = {
  lowerNote: 4,
  lowerOctave: 3,
  upperNote: 4,
  upperOctave: 4,
};

// Melodía de referencia del caso real: Fa3 (41) — Sol4 (55), centro Do4 (48)
function melody(
  tessitura?: number,
  highIntensity?: HighIntensity,
): SongMelodyDataInput {
  return {
    originalKey: 0,
    melodyMinMidi: 41,
    melodyMaxMidi: 55,
    ...(tessitura !== undefined ? {tessituraCenterMidi: tessitura} : {}),
    ...(highIntensity !== undefined ? {highIntensity} : {}),
  };
}

describe('helpers de melodía', () => {
  test('clamp limita al intervalo', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
  });

  test('getMelodyCenter usa la tesitura, el punto medio o la recorta', () => {
    expect(getMelodyCenter(melody(48))).toBe(48);
    expect(getMelodyCenter(melody())).toBe(48);
    expect(getMelodyCenter(melody(60))).toBe(55);
    expect(getMelodyCenter(melody(30))).toBe(41);
  });

  test('normalizeMelodyData usa el esquema canónico y acepta campos heredados', () => {
    const normalized = normalizeMelodyData({
      originalKey: 21,
      low: 60,
      high: 40,
      tessitura: 70,
      highIntensity: 'high',
    });
    expect(normalized).toMatchObject({
      originalKey: 9,
      melodyMinMidi: 40,
      melodyMaxMidi: 60,
      tessituraCenterMidi: 60,
      highIntensity: 'high',
    });

    const withoutCenter = normalizeMelodyData({
      originalKey: 0,
      low: 40,
      high: 55,
    });
    expect(withoutCenter).toMatchObject({
      melodyMinMidi: 40,
      melodyMaxMidi: 55,
      tessituraCenterMidi: 48,
      highIntensity: 'medium',
    });
  });

  test('isMelodyDataValid comprueba orden, centro e intensidad', () => {
    expect(isMelodyDataValid(melody(45))).toBe(true);
    expect(isMelodyDataValid(melody())).toBe(true);
    expect(isMelodyDataValid(melody(40))).toBe(false);
    expect(isMelodyDataValid(melody(56))).toBe(false);
    expect(
      isMelodyDataValid({originalKey: 0, low: 55, high: 40}),
    ).toBe(false);
  });
});

describe('computeRecommendedOffset: prioridades del motor', () => {
  test('canto agudo exigente en barítono: −3, no −7', () => {
    expect(computeRecommendedOffset(melody(48, 'high'), VOZ_BARITONO)).toBe(-3);
  });

  test('un centro alto no arrastra a −7 cuando la intensidad es alta', () => {
    // Centro Sol4 (52), muy cerca del agudo de la melodía. El margen manda.
    expect(computeRecommendedOffset(melody(52, 'high'), VOZ_BARITONO)).toBe(-3);
  });

  test('una tesitura cerca del agudo se trata como exigente aunque no declare high', () => {
    // Distancia al agudo = 55 - 52 = 3 semitonos → margen completo.
    expect(computeRecommendedOffset(melody(52), VOZ_BARITONO)).toBe(-3);
  });

  test('la misma melodía en una voz más aguda permite +5', () => {
    expect(computeRecommendedOffset(melody(48, 'high'), VOZ_AGUDA)).toBe(5);
  });

  test('con menos margen de respiro la voz aguda permite +6', () => {
    expect(
      computeRecommendedOffset(melody(48, 'high'), {
        ...VOZ_AGUDA,
        comfortTopBuffer: 1,
      }),
    ).toBe(6);
  });

  test('intensidad baja deja acercarse al techo sin forzar bajadas', () => {
    expect(computeRecommendedOffset(melody(48, 'low'), VOZ_AGUDA)).toBe(6);
  });

  test('no penaliza desplazamientos positivos aunque 0 esté dentro del rango', () => {
    const voz = {
      minMidi: 34,
      maxMidi: 61,
      tonePreferenceSemitones: 0,
      comfortTopBuffer: 2,
    };
    // El margen de 2 semitonos deja el agudo de la melodía en 59.
    expect(computeRecommendedOffset(melody(48, 'high'), voz)).toBe(4);
  });

  test('intensidad media reserva la mitad del margen', () => {
    expect(computeRecommendedOffset(melody(48, 'medium'), VOZ_BARITONO)).toBe(
      -2,
    );
  });

  test('compatibilidad con el rango vocal heredado', () => {
    // La2–Fa4 (33–53): el margen alto deja el agudo de la melodía en 51.
    expect(computeRecommendedOffset(melody(48, 'high'), VOZ_LA2_FA4)).toBe(-4);
  });

  test('la preferencia de tono mueve el centro con intensidad baja', () => {
    const melodyLow: SongMelodyData = {
      originalKey: 0,
      melodyMinMidi: 40,
      melodyMaxMidi: 50,
      tessituraCenterMidi: 45,
      highIntensity: 'low',
    };
    expect(computeRecommendedOffset(melodyLow, VOZ_BARITONO)).toBe(0);
    expect(
      computeRecommendedOffset(melodyLow, {
        ...VOZ_BARITONO,
        tonePreferenceSemitones: 2,
      }),
    ).toBe(2);
  });

  test('melodía más ancha que la voz: evita pasarse del techo y reparte abajo', () => {
    const ancha: SongMelodyData = {
      originalKey: 4,
      melodyMinMidi: 40,
      melodyMaxMidi: 60,
      tessituraCenterMidi: 43,
      highIntensity: 'medium',
    };
    const offset = computeRecommendedOffset(ancha, VOZ_MI3_MI4);
    expect(offset).toBe(-8);
    // El agudo queda en el techo (52) y el exceso se reparte por abajo.
    expect(60 + offset).toBe(52);
    expect(40 + offset).toBe(32);
  });

  test('el ajuste de familia se aplica sin sacar la melodía del rango', () => {
    expect(computeRecommendedOffset(melody(48, 'high'), VOZ_BARITONO, 2)).toBe(
      -1,
    );
    expect(computeRecommendedOffset(melody(48, 'high'), VOZ_BARITONO, 6)).toBe(
      -1,
    );
    expect(computeRecommendedOffset(melody(48, 'high'), VOZ_BARITONO, -5)).toBe(
      -8,
    );
  });
});

describe('analyzeVocalFit sin cambios de clasificación', () => {
  test('óptimo cuando toda la melodía cabe', () => {
    const verdict = analyzeVocalFit(melody(48), -7, VOZ_BARITONO);
    expect(verdict.status).toBe('optimal');
    expect(verdict.score).toBe(100);
  });

  test('aceptable, difícil y fuera según el solapamiento', () => {
    expect(analyzeVocalFit(melody(48), 0, VOZ_BARITONO).status).toBe(
      'aceptable',
    );
    expect(analyzeVocalFit(melody(48), 5, VOZ_BARITONO).status).toBe('dificil');
    expect(analyzeVocalFit(melody(48), 10, VOZ_BARITONO).status).toBe('fuera');
  });

  test('usa singular cuando el exceso es de un semitono', () => {
    const verdict = analyzeVocalFit(melody(48), 0, VOZ_BARITONO);
    expect(verdict.reason).toContain('1 semitono por encima');
    expect(verdict.reason).not.toContain('1 semitonos');
  });

  test('usa plural cuando el exceso es de varios semitonos', () => {
    const verdict = analyzeVocalFit(melody(48), 1, VOZ_BARITONO);
    expect(verdict.reason).toContain('2 semitonos por encima');
  });
});
