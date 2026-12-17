/**
 * melodyStorage.ts - Persistencia de datos de melodía personalizados
 *
 * Guarda overrides de SongMelodyData por nombre de canto normalizado.
 * Los overrides tienen prioridad sobre los datos estáticos de melodyData.ts.
 *
 * Estructura en AsyncStorage (esquema canónico):
 * {
 *   "a la cena del cordero": {
 *     originalKey: 9,
 *     melodyMinMidi: 40,
 *     melodyMaxMidi: 55,
 *     tessituraCenterMidi: 48,
 *     highIntensity: "medium",
 *     ...
 *   }
 * }
 *
 * Al leer se aceptan también los campos heredados `low`, `high` y
 * `tessitura` y se normalizan al esquema canónico.
 *
 * Clave de AsyncStorage: 'melody_data_overrides'
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SongMelodyData, SongMelodyDataInput } from './melodyTypes';
import { normalizeMelodyData } from './melodyUtils';

const STORAGE_KEY = 'melody_data_overrides';

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export async function loadMelodyOverrides(): Promise<Record<string, SongMelodyData>> {
  try {
    const json = await AsyncStorage.getItem(STORAGE_KEY);
    if (json) {
      const parsed = JSON.parse(json) as Record<string, SongMelodyDataInput>;
      const normalized: Record<string, SongMelodyData> = {};
      for (const [name, data] of Object.entries(parsed)) {
        if (data && typeof data === 'object') {
          normalized[name] = normalizeMelodyData(data);
        }
      }
      return normalized;
    }
  } catch {}
  return {};
}

export async function saveMelodyOverride(
  name: string,
  data: SongMelodyDataInput,
): Promise<void> {
  try {
    const store = await loadMelodyOverrides();
    store[normalizeName(name)] = normalizeMelodyData(data);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {}
}

export async function removeMelodyOverride(name: string): Promise<void> {
  try {
    const store = await loadMelodyOverrides();
    delete store[normalizeName(name)];
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {}
}
