/**
 * CantosVozScreen.tsx - Pestaña principal "Cantos y Voz"
 *
 * Reúne en un solo lugar el acceso a los cantos y al rango vocal:
 *
 * Sección CANTOS:
 * - CNC: lista de cantos con acordes
 * - Carpetas: organización personalizada de cantos
 * - Tradicional: canto sin acordes (próximamente)
 *
 * Sección RANGO VOCAL:
 * - Resumen de la tesitura guardada (notas, tipo de voz y octavas)
 * - Barra visual del rango
 * - Acceso a la pantalla para configurarlo
 *
 * Las pantallas se abren como modales full-screen con lazy loading,
 * igual que en el resto de la app.
 */
import React, {useCallback, useState, Suspense} from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ActivityIndicator,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {COLORS} from '../constants/theme';
import {
  MusicNoteIcon,
  FolderIcon,
  BookIcon,
  MicIcon,
} from '../components/AppIcons';
import {
  loadVocalRange,
  hasSavedVocalRange,
  DEFAULT_VOCAL_RANGE,
  VocalRangeData,
} from '../utils/vocalStorage';
import {
  classifyVoiceType,
  formatMidiNote,
  getRangeProgress,
  octavesBetween,
} from '../utils/vocalUtils';

/** Lazy loading de las pantallas que se abren desde esta pestaña */
const SongsListScreen = React.lazy(() =>
  import('./SongsListScreen').then(m => ({default: m.SongsListScreen})),
);
const FolderScreen = React.lazy(() =>
  import('./FolderScreen').then(m => ({default: m.FolderScreen})),
);
const VocalRangeScreen = React.lazy(() =>
  import('./VocalRangeScreen').then(m => ({default: m.VocalRangeScreen})),
);

/** Componente de carga mientras se descarga una pantalla */
const Fallback = () => (
  <View style={styles.fallback}>
    <ActivityIndicator size="large" color={COLORS.accent} />
  </View>
);

type BadgeTone = 'solid' | 'soft' | 'warning';

interface MenuCardProps {
  /** Recibe el color que debe usar el icono según el estado de la tarjeta */
  icon: (color: string) => React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string;
  badgeTone?: BadgeTone;
  highlight?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  children?: React.ReactNode;
}

/**
 * Tarjeta reutilizable del menú.
 * Mantiene el mismo lenguaje visual para CNC, Carpetas, Tradicional y Rango Vocal.
 */
const MenuCard: React.FC<MenuCardProps> = ({
  icon,
  title,
  subtitle,
  badge,
  badgeTone = 'solid',
  highlight = false,
  disabled = false,
  onPress,
  accessibilityLabel,
  children,
}) => {
  const iconColor = disabled
    ? COLORS.textSecondary
    : highlight
      ? COLORS.background
      : COLORS.accent;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        highlight && styles.cardHighlight,
        disabled && styles.cardDisabled,
      ]}
      activeOpacity={0.7}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${title}. ${subtitle}`}
      accessibilityState={{disabled}}>
      <View
        style={[
          styles.iconContainer,
          highlight && styles.iconContainerHighlight,
          disabled && styles.iconContainerDisabled,
        ]}>
        {icon(iconColor)}
      </View>

      <View style={styles.cardBody}>
        <View style={styles.titleRow}>
          <Text style={[styles.cardTitle, disabled && styles.cardTitleDisabled]}>
            {title}
          </Text>
          {badge && (
            <View
              style={[
                styles.badge,
                badgeTone === 'solid' && styles.badgeSolid,
                badgeTone === 'soft' && styles.badgeSoft,
                badgeTone === 'warning' && styles.badgeWarning,
              ]}>
              <Text
                style={[
                  styles.badgeText,
                  badgeTone === 'solid' && styles.badgeTextSolid,
                  badgeTone === 'soft' && styles.badgeTextSoft,
                  badgeTone === 'warning' && styles.badgeTextWarning,
                ]}>
                {badge}
              </Text>
            </View>
          )}
        </View>

        <Text style={styles.cardSubtitle}>{subtitle}</Text>
        {children}
      </View>

      {!disabled && <Text style={styles.chevron}>›</Text>}
    </TouchableOpacity>
  );
};

/**
 * Pantalla principal de la pestaña "Cantos y Voz".
 */
export const CantosVozScreen: React.FC = () => {
  const insets = useSafeAreaInsets();

  const [showCNC, setShowCNC] = useState(false);
  const [showCarpetas, setShowCarpetas] = useState(false);
  const [showVocalRange, setShowVocalRange] = useState(false);

  const [vocalRange, setVocalRange] = useState<VocalRangeData>(
    DEFAULT_VOCAL_RANGE,
  );
  const [isConfigured, setIsConfigured] = useState(false);

  const loadVocalData = useCallback(async () => {
    const [data, configured] = await Promise.all([
      loadVocalRange(),
      hasSavedVocalRange(),
    ]);
    setVocalRange(data);
    setIsConfigured(configured);
  }, []);

  // Refresca el resumen cada vez que la pestaña vuelve a estar visible.
  useFocusEffect(
    useCallback(() => {
      loadVocalData();
    }, [loadVocalData]),
  );

  const handleCloseVocalRange = useCallback(() => {
    setShowVocalRange(false);
    loadVocalData();
  }, [loadVocalData]);

  const lowerMidi = vocalRange.minMidi;
  const upperMidi = vocalRange.maxMidi;
  const lowerNote = ((lowerMidi % 12) + 12) % 12;
  const lowerOctave = Math.floor(lowerMidi / 12);
  const upperNote = ((upperMidi % 12) + 12) % 12;
  const upperOctave = Math.floor(upperMidi / 12);

  const lowerLabel = formatMidiNote(lowerMidi);
  const upperLabel = formatMidiNote(upperMidi);
  const rangeLabel = `${lowerLabel} – ${upperLabel}`;
  const voiceType = classifyVoiceType(
    vocalRange.gender,
    lowerNote,
    lowerOctave,
    upperNote,
    upperOctave,
  );
  const octaves = octavesBetween(lowerOctave, upperOctave);
  const progress = getRangeProgress(lowerMidi, upperMidi);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {paddingTop: insets.top + 8},
        ]}
        showsVerticalScrollIndicator={false}>
        <Text style={styles.screenTitle}>Cantos y Voz</Text>

        <Text style={styles.sectionTitle}>CANTOS</Text>

        <MenuCard
          icon={color => <MusicNoteIcon color={color} size={28} />}
          title="CNC"
          subtitle="Cantos con acordes"
          badge="REPERTORIO"
          badgeTone="solid"
          highlight
          onPress={() => setShowCNC(true)}
          accessibilityLabel="CNC, cantos con acordes, repertorio"
        />

        <MenuCard
          icon={color => <FolderIcon color={color} size={26} />}
          title="Carpetas"
          subtitle="Organiza tus cantos"
          onPress={() => setShowCarpetas(true)}
          accessibilityLabel="Carpetas, organiza tus cantos"
        />

        <MenuCard
          icon={color => <BookIcon color={color} size={26} />}
          title="Tradicional"
          subtitle="Canto sin acordes"
          badge="PRÓXIMAMENTE"
          badgeTone="warning"
          disabled
          accessibilityLabel="Tradicional, próximamente"
        />

        <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>
          RANGO VOCAL
        </Text>

        <MenuCard
          icon={color => <MicIcon color={color} size={28} />}
          title={isConfigured ? rangeLabel : 'Configura tu rango'}
          subtitle={
            isConfigured
              ? 'Tu tesitura · Transposición activa'
              : 'Toca para definir tu tesitura'
          }
          badge={isConfigured ? voiceType : undefined}
          badgeTone="soft"
          onPress={() => setShowVocalRange(true)}
          accessibilityLabel={
            isConfigured
              ? `Rango vocal, ${rangeLabel}, ${voiceType}, ${octaves} octavas. Toca para ajustar`
              : 'Rango vocal sin configurar. Toca para definir tu tesitura'
          }>
          {isConfigured && (
            <View style={styles.rangeProgress}>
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
              <View style={styles.rangeLabels}>
                <Text style={styles.rangeLabel}>{lowerLabel}</Text>
                <Text style={styles.rangeOctaves}>+{octaves} oct</Text>
                <Text style={styles.rangeLabel}>{upperLabel}</Text>
              </View>
            </View>
          )}
        </MenuCard>
      </ScrollView>

      {showCNC && (
        <Modal
          visible={showCNC}
          animationType="slide"
          onRequestClose={() => setShowCNC(false)}>
          <Suspense fallback={<Fallback />}>
            <SongsListScreen onClose={() => setShowCNC(false)} />
          </Suspense>
        </Modal>
      )}

      {showCarpetas && (
        <Modal
          visible={showCarpetas}
          animationType="slide"
          onRequestClose={() => setShowCarpetas(false)}>
          <Suspense fallback={<Fallback />}>
            <FolderScreen onClose={() => setShowCarpetas(false)} />
          </Suspense>
        </Modal>
      )}

      {showVocalRange && (
        <Modal
          visible={showVocalRange}
          animationType="slide"
          onRequestClose={handleCloseVocalRange}>
          <Suspense fallback={<Fallback />}>
            <VocalRangeScreen onClose={handleCloseVocalRange} />
          </Suspense>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  screenTitle: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 24,
  },
  sectionTitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  sectionTitleSpaced: {
    marginTop: 24,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardHighlight: {
    borderColor: COLORS.accent,
  },
  cardDisabled: {
    opacity: 0.55,
  },
  iconContainer: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: COLORS.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  iconContainerHighlight: {
    backgroundColor: COLORS.accent,
  },
  iconContainerDisabled: {
    backgroundColor: COLORS.surfaceLight,
  },
  cardBody: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  cardTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '700',
  },
  cardTitleDisabled: {
    color: COLORS.textSecondary,
  },
  cardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  badge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeSolid: {
    backgroundColor: COLORS.accent,
  },
  badgeSoft: {
    backgroundColor: COLORS.accentDark,
  },
  badgeWarning: {
    backgroundColor: COLORS.warningDark,
    borderWidth: 1,
    borderColor: COLORS.warning,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  badgeTextSolid: {
    color: COLORS.background,
  },
  badgeTextSoft: {
    color: COLORS.accent,
  },
  badgeTextWarning: {
    color: COLORS.warning,
  },
  chevron: {
    color: COLORS.textSecondary,
    fontSize: 26,
    fontWeight: '300',
    marginLeft: 8,
  },
  rangeProgress: {
    marginTop: 14,
  },
  rangeTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0, 230, 118, 0.25)',
    overflow: 'hidden',
  },
  rangeFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: COLORS.accent,
    borderRadius: 2,
  },
  rangeLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  rangeLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  rangeOctaves: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  fallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
});
