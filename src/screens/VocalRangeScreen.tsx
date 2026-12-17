/**
 * VocalRangeScreen.tsx - Detector de rango vocal y tipo de voz
 *
 * Pantalla que permite al usuario seleccionar su rango vocal
 * (nota más baja y nota más alta) y detecta automáticamente
 * su tipo de voz (Tenor, Soprano, etc.).
 *
 * Funcionalidades:
 * - Card "Tu voz" con notas, octavas, tipo de voz y barra del rango
 * - Selector de género (Hombre / Mujer)
 * - Selector de nota inferior y superior (nota + octava)
 * - Preferencia de tono para ajustar las recomendaciones vocales
 * - Persistencia de preferencias con AsyncStorage
 *
 * Clasificación de voces:
 * Hombre:
 *   - Bajo: Mi2 a Mi4
 *   - Barítono: Sol2 a Sol4
 *   - Tenor: Do3 a Do5
 *   - Contratenor: Mi3 a Mi5
 * Mujer:
 *   - Contralto: Fa3 a Fa5
 *   - Mezzosoprano: La3 a La5
 *   - Soprano: Do4 a Do6
 */
import React, {useState, useEffect, useCallback} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
} from 'react-native';
import {COLORS} from '../constants/theme';
import {ESCALA} from '../utils/chordTransposer';
import {loadVocalRange, saveVocalRange} from '../utils/vocalStorage';
import {
  DEFAULT_COMFORT_TOP_BUFFER,
  MAX_COMFORT_TOP_BUFFER,
  MIN_COMFORT_TOP_BUFFER,
} from '../utils/melodyTypes';
import {
  classifyVoiceType,
  formatSemitoneCount,
  formatVocalNote,
  getRangeProgress,
  octavesBetween,
  semitoneWord,
  toMidi,
} from '../utils/vocalUtils';
import {PersonIcon} from '../components/AppIcons';

/** Opciones de notas para el selector */
const NOTE_OPTIONS = ESCALA.map((name, index) => ({name, index}));

/** Opciones de octava */
const OCTAVE_OPTIONS = [2, 3, 4, 5, 6];

interface VocalRangeScreenProps {
  onClose: () => void;
}

/**
 * Pantalla de detector de rango vocal.
 * Permite al usuario seleccionar su rango y detecta su tipo de voz.
 */
export const VocalRangeScreen: React.FC<VocalRangeScreenProps> = ({onClose}) => {
  const [gender, setGender] = useState<'hombre' | 'mujer'>('hombre');
  const [lowerNote, setLowerNote] = useState(0);
  const [lowerOctave, setLowerOctave] = useState(3);
  const [upperNote, setUpperNote] = useState(0);
  const [upperOctave, setUpperOctave] = useState(5);
  const [preferenceOffset, setPreferenceOffset] = useState(0);
  const [comfortTopBuffer, setComfortTopBuffer] = useState(
    DEFAULT_COMFORT_TOP_BUFFER,
  );
  const [showLowerPicker, setShowLowerPicker] = useState(false);
  const [showUpperPicker, setShowUpperPicker] = useState(false);

  useEffect(() => {
    loadVocalRange().then(data => {
      setGender(data.gender);
      setLowerNote(data.minMidi % 12);
      setLowerOctave(Math.floor(data.minMidi / 12));
      setUpperNote(data.maxMidi % 12);
      setUpperOctave(Math.floor(data.maxMidi / 12));
      setPreferenceOffset(data.tonePreferenceSemitones);
      setComfortTopBuffer(data.comfortTopBuffer);
    });
  }, []);

  const handleSave = useCallback(async () => {
    const lowerMidi = toMidi(lowerNote, lowerOctave);
    const upperMidi = toMidi(upperNote, upperOctave);

    if (lowerMidi >= upperMidi) {
      Alert.alert('Rango inválido', 'La nota inferior debe ser menor que la nota superior.');
      return;
    }

    await saveVocalRange({
      gender,
      minMidi: lowerMidi,
      maxMidi: upperMidi,
      tonePreferenceSemitones: preferenceOffset,
      comfortTopBuffer,
    });
    Alert.alert('Guardado', 'Tu rango vocal ha sido guardado.', [{text: 'OK'}]);
  }, [
    gender,
    lowerNote,
    lowerOctave,
    upperNote,
    upperOctave,
    preferenceOffset,
    comfortTopBuffer,
  ]);

  const voiceType = classifyVoiceType(gender, lowerNote, lowerOctave, upperNote, upperOctave);
  const octaves = octavesBetween(lowerOctave, upperOctave);
  const progress = getRangeProgress(
    toMidi(lowerNote, lowerOctave),
    toMidi(upperNote, upperOctave),
  );

  /** Abre/cierra un selector y cierra el otro para no apilar paneles */
  const toggleLowerPicker = useCallback(() => {
    setShowLowerPicker(prev => !prev);
    setShowUpperPicker(false);
  }, []);

  const toggleUpperPicker = useCallback(() => {
    setShowUpperPicker(prev => !prev);
    setShowLowerPicker(false);
  }, []);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerSide}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Cerrar">
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.title}>Rango Vocal</Text>
        <View style={[styles.headerSide, styles.headerSideRight]}>
          <TouchableOpacity
            onPress={handleSave}
            style={styles.saveButton}
            accessibilityRole="button"
            accessibilityLabel="Guardar rango vocal">
            <Text style={styles.saveButtonText}>Guardar</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Card resumen del rango */}
        <View style={styles.rangeCard}>
          <View style={styles.rangeCardTop}>
            <Text style={styles.rangeCardLabel}>TU VOZ</Text>
            <View style={styles.voiceTypeBlock}>
              <Text style={styles.rangeCardLabel}>TIPO DE VOZ</Text>
              <View style={styles.voiceTypeBadge}>
                <Text style={styles.voiceTypeBadgeText} numberOfLines={1}>
                  {voiceType}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.rangeRow}>
            <Text style={styles.rangeNote}>
              {formatVocalNote(lowerNote, lowerOctave)}
            </Text>
            <Text style={styles.rangeSeparator}>—</Text>
            <Text style={styles.rangeNote}>
              {formatVocalNote(upperNote, upperOctave)}
            </Text>
            <Text style={styles.rangeOctaves}>+{octaves} oct</Text>
          </View>

          <View style={styles.rangeTrack}>
            <View
              style={[
                styles.rangeFill,
                {
                  left: `${progress.start * 100}%` as `${number}%`,
                  width: `${(progress.end - progress.start) * 100}%` as `${number}%`,
                },
              ]}
            />
          </View>
        </View>

        {/* Género */}
        <Text style={styles.sectionTitle}>GÉNERO</Text>
        <View style={styles.genderContainer}>
          <TouchableOpacity
            style={[styles.genderButton, gender === 'hombre' && styles.genderButtonActive]}
            onPress={() => setGender('hombre')}
            accessibilityRole="button"
            accessibilityState={{selected: gender === 'hombre'}}>
            <PersonIcon
              color={gender === 'hombre' ? COLORS.accent : COLORS.textSecondary}
              size={15}
            />
            <Text
              style={[
                styles.genderButtonText,
                gender === 'hombre' && styles.genderButtonTextActive,
              ]}>
              Hombre
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.genderButton, gender === 'mujer' && styles.genderButtonActive]}
            onPress={() => setGender('mujer')}
            accessibilityRole="button"
            accessibilityState={{selected: gender === 'mujer'}}>
            <PersonIcon
              color={gender === 'mujer' ? COLORS.accent : COLORS.textSecondary}
              size={15}
            />
            <Text
              style={[
                styles.genderButtonText,
                gender === 'mujer' && styles.genderButtonTextActive,
              ]}>
              Mujer
            </Text>
          </TouchableOpacity>
        </View>

        {/* Notas del rango */}
        <View style={styles.noteLabelsRow}>
          <Text style={styles.noteLabel}>NOTA MÁS BAJA</Text>
          <Text style={styles.noteLabel}>NOTA MÁS ALTA</Text>
        </View>
        <View style={styles.noteSelectorsRow}>
          <TouchableOpacity
            style={styles.noteSelector}
            onPress={toggleLowerPicker}
            accessibilityRole="button"
            accessibilityLabel={`Nota más baja, ${ESCALA[lowerNote]}${lowerOctave}`}>
            <Text style={styles.noteSelectorText}>
              {ESCALA[lowerNote]}
              {lowerOctave}
            </Text>
            <Text style={styles.noteSelectorArrow}>
              {showLowerPicker ? '▴' : '▾'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.noteSelector}
            onPress={toggleUpperPicker}
            accessibilityRole="button"
            accessibilityLabel={`Nota más alta, ${ESCALA[upperNote]}${upperOctave}`}>
            <Text style={styles.noteSelectorText}>
              {ESCALA[upperNote]}
              {upperOctave}
            </Text>
            <Text style={styles.noteSelectorArrow}>
              {showUpperPicker ? '▴' : '▾'}
            </Text>
          </TouchableOpacity>
        </View>

        {(showLowerPicker || showUpperPicker) && (
          <View style={styles.pickerContainer}>
            <View style={styles.pickerRow}>
              <Text style={styles.pickerLabel}>Nota</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.pickerScroll}>
                {NOTE_OPTIONS.map(note => {
                  const isActive = showLowerPicker
                    ? lowerNote === note.index
                    : upperNote === note.index;
                  return (
                    <TouchableOpacity
                      key={note.index}
                      style={[styles.pickerItem, isActive && styles.pickerItemActive]}
                      onPress={() =>
                        showLowerPicker
                          ? setLowerNote(note.index)
                          : setUpperNote(note.index)
                      }>
                      <Text
                        style={[
                          styles.pickerItemText,
                          isActive && styles.pickerItemTextActive,
                        ]}>
                        {note.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
            <View style={styles.pickerRow}>
              <Text style={styles.pickerLabel}>Octava</Text>
              <View style={styles.pickerRowItems}>
                {OCTAVE_OPTIONS.map(oct => {
                  const isActive = showLowerPicker
                    ? lowerOctave === oct
                    : upperOctave === oct;
                  return (
                    <TouchableOpacity
                      key={oct}
                      style={[styles.pickerItem, isActive && styles.pickerItemActive]}
                      onPress={() =>
                        showLowerPicker ? setLowerOctave(oct) : setUpperOctave(oct)
                      }>
                      <Text
                        style={[
                          styles.pickerItemText,
                          isActive && styles.pickerItemTextActive,
                        ]}>
                        {oct}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        {/* Preferencia de tono */}
        <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>
          PREFERENCIA DE TONO
        </Text>
        <View style={styles.preferenceContainer}>
          <Text style={styles.preferenceDescription}>
            Ajusta las recomendaciones vocales. Si sientes que te recomienda tonos
            muy altos, baja el ajuste.
          </Text>

          <View style={styles.preferenceRow}>
            <View style={styles.preferenceSide}>
              <TouchableOpacity
                style={styles.preferenceButton}
                onPress={() => setPreferenceOffset(prev => Math.max(prev - 1, -8))}
                accessibilityRole="button"
                accessibilityLabel="Bajar un semitono">
                <Text style={styles.preferenceButtonText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.preferenceLabelText}>Más graves</Text>
            </View>

            <TouchableOpacity
              style={styles.preferenceCenter}
              onPress={() => setPreferenceOffset(0)}
              accessibilityRole="button"
              accessibilityLabel={`${formatSemitoneCount(preferenceOffset)}. Toca para restablecer`}>
              <Text style={styles.preferenceValue}>
                {preferenceOffset === 0
                  ? '0'
                  : `${preferenceOffset > 0 ? '+' : ''}${preferenceOffset}`}
              </Text>
              <Text style={styles.preferenceUnit}>
                {semitoneWord(preferenceOffset)}
              </Text>
            </TouchableOpacity>

            <View style={styles.preferenceSide}>
              <TouchableOpacity
                style={styles.preferenceButton}
                onPress={() => setPreferenceOffset(prev => Math.min(prev + 1, 8))}
                accessibilityRole="button"
                accessibilityLabel="Subir un semitono">
                <Text style={styles.preferenceButtonText}>+</Text>
              </TouchableOpacity>
              <Text style={styles.preferenceLabelText}>Más agudas</Text>
            </View>
          </View>
        </View>

        {/* Margen de respiro antes del techo */}
        <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>
          MARGEN DE RESPIRO ARRIBA
        </Text>
        <View style={styles.preferenceContainer}>
          <Text style={styles.preferenceDescription}>
            Semitonos de margen antes de tu nota más alta para evitar fatiga
            en cantos exigentes. Se aplica con más fuerza cuando el canto tiene
            intensidad alta en su zona aguda.
          </Text>

          <View style={styles.preferenceRow}>
            <View style={styles.preferenceSide}>
              <TouchableOpacity
                style={styles.preferenceButton}
                onPress={() =>
                  setComfortTopBuffer(prev =>
                    Math.max(prev - 1, MIN_COMFORT_TOP_BUFFER),
                  )
                }
                accessibilityRole="button"
                accessibilityLabel="Reducir margen de respiro">
                <Text style={styles.preferenceButtonText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.preferenceLabelText}>Menos margen</Text>
            </View>

            <TouchableOpacity
              style={styles.preferenceCenter}
              onPress={() => setComfortTopBuffer(DEFAULT_COMFORT_TOP_BUFFER)}
              accessibilityRole="button"
              accessibilityLabel={`${formatSemitoneCount(
                comfortTopBuffer,
              )} de margen. Toca para restablecer`}>
              <Text style={styles.preferenceValue}>{comfortTopBuffer}</Text>
              <Text style={styles.preferenceUnit}>
                {semitoneWord(comfortTopBuffer)}
              </Text>
            </TouchableOpacity>

            <View style={styles.preferenceSide}>
              <TouchableOpacity
                style={styles.preferenceButton}
                onPress={() =>
                  setComfortTopBuffer(prev =>
                    Math.min(prev + 1, MAX_COMFORT_TOP_BUFFER),
                  )
                }
                accessibilityRole="button"
                accessibilityLabel="Aumentar margen de respiro">
                <Text style={styles.preferenceButtonText}>+</Text>
              </TouchableOpacity>
              <Text style={styles.preferenceLabelText}>Más margen</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 20,
  },
  headerSide: {
    width: 92,
    alignItems: 'flex-start',
  },
  headerSideRight: {
    alignItems: 'flex-end',
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: COLORS.textSecondary,
    fontSize: 16,
  },
  title: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  saveButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 18,
  },
  saveButtonText: {
    color: '#06270F',
    fontSize: 14,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },

  /* Card resumen */
  rangeCard: {
    backgroundColor: '#0E1F16',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1D4B31',
    padding: 16,
    marginBottom: 22,
  },
  rangeCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  rangeCardLabel: {
    color: '#8CA396',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  voiceTypeBlock: {
    alignItems: 'flex-end',
  },
  voiceTypeBadge: {
    backgroundColor: COLORS.accent,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 6,
    maxWidth: 130,
  },
  voiceTypeBadgeText: {
    color: '#06270F',
    fontSize: 11,
    fontWeight: '700',
  },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  rangeNote: {
    color: COLORS.text,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  rangeSeparator: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '300',
    marginBottom: 1,
  },
  rangeOctaves: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
    marginLeft: 2,
  },
  rangeTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(0, 230, 118, 0.16)',
    overflow: 'hidden',
    marginTop: 16,
  },
  rangeFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: COLORS.accent,
    borderRadius: 3,
  },

  /* Secciones */
  sectionTitle: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 9,
  },
  sectionTitleSpaced: {
    marginTop: 24,
  },

  /* Género */
  genderContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 22,
  },
  genderButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  genderButtonActive: {
    backgroundColor: '#0F2E1D',
    borderColor: COLORS.accent,
  },
  genderButtonText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  genderButtonTextActive: {
    color: COLORS.accent,
  },

  /* Notas */
  noteLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 9,
  },
  noteLabel: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  noteSelectorsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  noteSelector: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  noteSelectorText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  noteSelectorArrow: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },

  /* Paneles de selección */
  pickerContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  pickerLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    width: 52,
  },
  pickerScroll: {
    flex: 1,
  },
  pickerRowItems: {
    flexDirection: 'row',
    flex: 1,
    gap: 6,
  },
  pickerItem: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 8,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pickerItemActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  pickerItemText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  pickerItemTextActive: {
    color: '#06270F',
    fontWeight: '700',
  },

  /* Preferencia de tono */
  preferenceContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    paddingTop: 18,
  },
  preferenceDescription: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 19,
    marginBottom: 18,
  },
  preferenceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  preferenceSide: {
    alignItems: 'center',
    width: 74,
  },
  preferenceButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#161616',
    alignItems: 'center',
    justifyContent: 'center',
  },
  preferenceButtonText: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '400',
    marginTop: -2,
  },
  preferenceCenter: {
    alignItems: 'center',
    paddingTop: 2,
  },
  preferenceValue: {
    color: COLORS.accent,
    fontSize: 26,
    fontWeight: '700',
  },
  preferenceUnit: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 2,
  },
  preferenceLabelText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 8,
  },
});
