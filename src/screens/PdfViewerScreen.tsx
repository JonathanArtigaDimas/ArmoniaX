/**
 * PdfViewerScreen.tsx - Visor de PDF y ChordPro de cantos
 *
 * Pantalla multifuncional que muestra la información de un canto:
 *
 * 1. Visor de PDF: muestra páginas extraídas del himnario
 * 2. Visor de ChordPro: muestra acordes y letra en formato estructurado
 * 3. Transporte de acordes: transpone acordes con +/- semitonos
 * 4. Sugerencias de capo: calcula y muestra posición óptima de capo
 * 5. Guardado de sugerencias: permite guardar configuraciones personalizadas
 * 6. Notas personales: campo de texto por canto
 *
 * Funcionalidades del ChordPro:
 * - Parsing de formato ChordPro ([Am]Letra, {title: Nombre})
 * - Transporte inline de acordes
 * - Detección de acordes fáciles/difíciles
 * - Sugerencia automática de capo
 * - Guardado de configuraciones personalizadas (nombre + offset + capo)
 *
 * El PDF se extrae del himnario bundled usando pdf-lib.
 * Los acordes vienen de chordProData.ts (cancionero.js + caché).
 *
 * Usado como modal desde SongsListScreen y FolderScreen.
 */
import React, {useEffect, useMemo, useRef, useState, useCallback} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import Pdf from 'react-native-pdf';
import {COLORS} from '../constants/theme';
import {extractPdfPages} from '../utils/pdfExtractor';
import {loadNote, saveNote} from '../utils/noteStorage';
import {
  CapoSuggestion,
  loadCapoSuggestions,
  saveCapoSuggestion,
  removeCapoSuggestion,
} from '../utils/capoStorage';
import {lookupChordPro} from '../data/chordProData';
import {
  parseChordPro,
  extractMetadata,
  getDisplayLines,
  ChordProParsedLine,
  extractUniqueChords,
  suggestCapo,
  isAllEasy,
  detectKeyFifths,
} from '../utils/chordProParser';
import {transposeChord, parseAcorde, ESCALA, getKeyName, getKeyLabel, transposeKeyFifths} from '../utils/chordTransposer';
import type {AccidentalPreference} from '../utils/chordTransposer';
import {buildChordLine} from '../utils/chordLayout';
import {loadVocalRange, VocalRangeData} from '../utils/vocalStorage';
import {loadVocalOffset, saveVocalOffset, removeVocalOffset} from '../utils/vocalOffsetStorage';
import {MELODIC_FAMILIES} from '../utils/melodicFamilies';
import {saveExtractedChordPro} from '../utils/chordProExtractor';
import {useSettings} from '../contexts/SettingsContext';
import {lookupMelodyData, computeRecommendedOffset, analyzeVocalFit} from '../utils/melodyAnalyzer';
import {getMelodyCenter} from '../utils/melodyUtils';
import {SongMelodyData, VocalVerdict, VocalVerdictStatus} from '../utils/melodyTypes';
import {
  formatMidiNote,
  formatSignedSemitones,
  semitoneWord,
} from '../utils/vocalUtils';
import MelodyEditorModal from '../components/MelodyEditorModal';

const detectOriginalKey = (text: string): number => {
  const chords = extractUniqueChords(text);
  if (chords.length === 0) return 0;
  const parsed = parseAcorde(chords[0]);
  return parsed ? parsed.indice : 0;
};

interface PdfViewerScreenProps {
  songName: string;
  cantoNumber: number;
  pages?: number[];
  page?: number;
  onClose: () => void;
}

/**
 * Visor de PDF y ChordPro de cantos.
 * Combina visor de PDF con transporte de acordes y notas personales.
 */
export const PdfViewerScreen: React.FC<PdfViewerScreenProps> = ({
  songName,
  cantoNumber,
  pages,
  page,
  onClose,
}) => {
  const pdfRef = useRef<any>(null);
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showChords, setShowChords] = useState(false);
  const [chordProText, setChordProText] = useState<string | null>(null);

  const [transposeOffset, setTransposeOffset] = useState(0);
  const [savedCapoActive, setSavedCapoActive] = useState(false);
  const [activeSavedCapo, setActiveSavedCapo] = useState<number | null>(null);
  const [savedSuggestions, setSavedSuggestions] = useState<CapoSuggestion[]>([]);
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [newSuggestionName, setNewSuggestionName] = useState('');

  const [showNote, setShowNote] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [notePreview, setNotePreview] = useState('');

  const [showMenuDropdown, setShowMenuDropdown] = useState(false);

  const [showRecomendacionesModal, setShowRecomendacionesModal] = useState(false);
  const [showGuardadosModal, setShowGuardadosModal] = useState(false);
  const [manualCapo, setManualCapo] = useState(0);
  const [showCapoDropdown, setShowCapoDropdown] = useState(false);
  const [showTonalidadModal, setShowTonalidadModal] = useState(false);
  const [showVocalModal, setShowVocalModal] = useState(false);
  const [vocalRange, setVocalRange] = useState<VocalRangeData | null>(null);

  const [showChordProEditor, setShowChordProEditor] = useState(false);
  const [chordProEditText, setChordProEditText] = useState('');

  const {developerMode, accidentalPreference} = useSettings();

  // Modo de escritura forzada para los acordes (undefined = profesional).
  const spelling = accidentalPreference === 'professional'
    ? undefined
    : accidentalPreference;

  const resolvedPages = useMemo(
    () => pages ?? (page ? [page] : []),
    [pages, page],
  );
  const hasPdfPages = resolvedPages.length > 0;
  const sortedPages = [...resolvedPages].sort((a, b) => a - b);
  const pageInfo =
    sortedPages.length === 1
      ? `Pág. ${sortedPages[0]}`
      : sortedPages.length > 1
      ? `Pág. ${sortedPages[0]}-${sortedPages[sortedPages.length - 1]}`
      : '';

  useEffect(() => {
    loadNote(cantoNumber).then(text => {
      setNotePreview(text);
    });
  }, [cantoNumber]);

  const handleShowChords = useCallback(async () => {
    setShowChords(true);
    setTransposeOffset(0);
    setSavedCapoActive(false);
    setActiveSavedCapo(null);
    const text = lookupChordPro(songName);
    setChordProText(text);
    const saved = await loadCapoSuggestions(songName);
    setSavedSuggestions(saved);
  }, [songName]);

  useEffect(() => {
    if (!hasPdfPages) {
      setLoading(false);
      handleShowChords();
      return;
    }

    let cancelled = false;

    async function loadPdf() {
      try {
        const uri = await extractPdfPages(resolvedPages);
        if (!cancelled) {
          setPdfUri(uri);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(String(err));
          setLoading(false);
        }
      }
    }

    loadPdf();

    return () => {
      cancelled = true;
    };
  }, [resolvedPages, hasPdfPages, handleShowChords]);

  const handleOpenNote = useCallback(async () => {
    const text = await loadNote(cantoNumber);
    setNoteText(text);
    setShowNote(true);
  }, [cantoNumber]);

  const handleSaveNote = useCallback(async () => {
    await saveNote(cantoNumber, noteText);
    setNotePreview(noteText);
    setShowNote(false);
  }, [cantoNumber, noteText]);

  const handleSaveChordPro = useCallback(async () => {
    await saveExtractedChordPro(songName, chordProEditText);
    setChordProText(chordProEditText);
    setShowChordProEditor(false);
  }, [songName, chordProEditText]);

  const handleSaveCapoSuggestion = useCallback(async () => {
    if (!newSuggestionName.trim()) {
      return;
    }
    await saveCapoSuggestion(songName, {
      name: newSuggestionName.trim(),
      offset: transposeOffset,
      capo: manualCapo,
    });
    const updated = await loadCapoSuggestions(songName);
    setSavedSuggestions(updated);
    setNewSuggestionName('');
    setManualCapo(0);
    setShowCapoDropdown(false);
    setShowSaveInput(false);
  }, [songName, manualCapo, transposeOffset, newSuggestionName]);

  const handleDeleteCapoSuggestion = useCallback((index: number) => {
    Alert.alert(
      'Eliminar sugerencia',
      `¿Eliminar "${savedSuggestions[index].name}"?`,
      [
        {text: 'Cancelar', style: 'cancel'},
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            await removeCapoSuggestion(songName, index);
            const updated = await loadCapoSuggestions(songName);
            setSavedSuggestions(updated);
          },
        },
      ],
    );
  }, [songName, savedSuggestions]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.closeButton}>
          <Text style={styles.closeText}>✕</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title} numberOfLines={1}>
            {songName}
          </Text>
          <Text style={styles.pageInfo}>{pageInfo || 'Acordes'}</Text>
        </View>
        <View style={styles.headerButtons}>
          <TouchableOpacity onPress={handleShowChords} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>♫</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleOpenNote}
            style={styles.headerButton}>
            <Text style={styles.headerButtonText}>+</Text>
            {notePreview.trim().length > 0 && <View style={styles.noteDot} />}
          </TouchableOpacity>
        </View>
      </View>

      {notePreview.trim().length > 0 && (
        <TouchableOpacity
          style={styles.notePreviewCard}
          onPress={handleOpenNote}
          activeOpacity={0.7}>
          <Text style={styles.notePreviewLabel}>Nota personalizada</Text>
          <Text style={styles.notePreviewText} numberOfLines={3}>
            {notePreview}
          </Text>
        </TouchableOpacity>
      )}

      {loading && hasPdfPages && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Extrayendo páginas...</Text>
        </View>
      )}

      {error && (
        <View style={styles.loadingContainer}>
          <Text style={styles.errorText}>Error: {error}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setError(null);
              setLoading(true);
              setPdfUri(null);
            }}>
            <Text style={styles.retryButtonText}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      )}

      {pdfUri && (
        <Pdf
          ref={pdfRef}
          source={{uri: `file://${pdfUri}`}}
          scale={1.0}
          minScale={0.5}
          maxScale={3.0}
          enablePaging={false}
          horizontal={false}
          fitPolicy={0}
          spacing={10}
          onLoadComplete={() => {
            setLoading(false);
          }}
          onError={(err) => {
            setLoading(false);
            setError(String(err));
          }}
          style={[styles.pdf, loading && styles.pdfHidden]}
        />
      )}

      {!hasPdfPages && !loading && (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Presiona ♫ para ver los acordes</Text>
        </View>
      )}

      <Modal
        visible={showChords}
        animationType="slide"
        onRequestClose={() => {
          setShowChords(false);
          setTransposeOffset(0);
        }}>
        <View style={styles.chordsContainer}>
          <View style={styles.chordsHeader}>
            <TouchableOpacity
              onPress={() => {
                setShowChords(false);
                setTransposeOffset(0);
              }}
              style={[styles.closeButton, {backgroundColor: '#F0F0F0'}]}>
              <Text style={[styles.closeText, {color: '#333333'}]}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.chordsTitle} numberOfLines={1}>
              {songName}
            </Text>
            <TouchableOpacity
              style={styles.menuButton}
              onPress={() => setShowMenuDropdown(!showMenuDropdown)}
              accessibilityLabel="Menú de opciones"
              accessibilityRole="button">
              <Text style={styles.menuButtonText}>☰</Text>
            </TouchableOpacity>
          </View>

          {/* Dropdown del menú de opciones — diseño limpio y minimalista */}
          {showMenuDropdown && (
            <View style={styles.dropdownContainer}>
              <TouchableOpacity
                style={styles.dropdownBackdrop}
                activeOpacity={1}
                onPress={() => setShowMenuDropdown(false)}
              />
              <View style={styles.dropdownMenu}>
                <TouchableOpacity
                  style={styles.dropdownItem}
                  onPress={() => {
                    setShowMenuDropdown(false);
                    setShowRecomendacionesModal(true);
                  }}>
                  <Text style={styles.dropdownItemIcon}>🎯</Text>
                  <Text style={styles.dropdownItemText}>Recomendaciones</Text>
                  <Text style={styles.dropdownItemChevron}>›</Text>
                </TouchableOpacity>
                <View style={styles.dropdownSeparator} />
                <TouchableOpacity
                  style={styles.dropdownItem}
                  onPress={() => {
                    setShowMenuDropdown(false);
                    setShowGuardadosModal(true);
                  }}>
                  <Text style={styles.dropdownItemIcon}>💾</Text>
                  <Text style={styles.dropdownItemText}>Guardados</Text>
                  <Text style={styles.dropdownItemChevron}>›</Text>
                </TouchableOpacity>
                <View style={styles.dropdownSeparator} />
                <TouchableOpacity
                  style={styles.dropdownItem}
                  onPress={() => {
                    setShowMenuDropdown(false);
                    setShowTonalidadModal(true);
                  }}>
                  <Text style={styles.dropdownItemIcon}>🎵</Text>
                  <Text style={styles.dropdownItemText}>Tonalidad</Text>
                  <Text style={styles.dropdownItemChevron}>›</Text>
                </TouchableOpacity>
                <View style={styles.dropdownSeparator} />
                <TouchableOpacity
                  style={styles.dropdownItem}
                  onPress={async () => {
                    setShowMenuDropdown(false);
                    const data = await loadVocalRange();
                    setVocalRange(data);
                    setShowVocalModal(true);
                  }}>
                  <Text style={styles.dropdownItemIcon}>🎤</Text>
                  <Text style={styles.dropdownItemText}>Recomendación Vocal</Text>
                  <Text style={styles.dropdownItemChevron}>›</Text>
                </TouchableOpacity>
                {developerMode && (
                  <>
                    <View style={styles.dropdownSeparator} />
                    <TouchableOpacity
                      style={styles.dropdownItem}
                      onPress={() => {
                        setShowMenuDropdown(false);
                        setChordProEditText(chordProText || '');
                        setShowChordProEditor(true);
                      }}>
                      <Text style={styles.dropdownItemIcon}>📝</Text>
                      <Text style={styles.dropdownItemText}>ChordPro</Text>
                      <Text style={styles.dropdownItemChevron}>›</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          )}

          {chordProText && (() => {
            const displayCapo = savedCapoActive && activeSavedCapo != null && activeSavedCapo > 0
              ? activeSavedCapo
              : null;
            return (
              <View style={styles.transposeBar}>
                {transposeOffset !== 0 && (
                  <TouchableOpacity
                    style={styles.originalButton}
                    onPress={() => { setSavedCapoActive(false); setActiveSavedCapo(null); setTransposeOffset(0); }}>
                    <Text style={styles.originalButtonText}>Original</Text>
                  </TouchableOpacity>
                )}
                {displayCapo != null && displayCapo > 0 && (
                  <Text style={styles.capoIndicator}>Capo {displayCapo}</Text>
                )}
                <TouchableOpacity
                  style={styles.transposeButton}
                  onPress={() => { setSavedCapoActive(false); setActiveSavedCapo(null); setTransposeOffset(prev => Math.max(prev - 1, -11)); }}>
                  <Text style={styles.transposeButtonText}>−</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.transposeReset}
                  onPress={() => { setSavedCapoActive(false); setActiveSavedCapo(null); setTransposeOffset(0); }}>
                  <Text style={styles.transposeLabel}>
                    {transposeOffset === 0
                      ? 'Original'
                      : formatSignedSemitones(transposeOffset)}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.transposeButton}
                  onPress={() => { setSavedCapoActive(false); setActiveSavedCapo(null); setTransposeOffset(prev => Math.min(prev + 1, 11)); }}>
                  <Text style={styles.transposeButtonText}>+</Text>
                </TouchableOpacity>
              </View>
            );
          })()}

          {transposeOffset !== 0 && !savedSuggestions.some(s => s.offset === transposeOffset) && (
            <View style={styles.saveSuggestionContainer}>
              <TouchableOpacity
                style={styles.saveSuggestionButton}
                onPress={() => {
                  setManualCapo(activeSavedCapo ?? 0);
                  setShowCapoDropdown(false);
                  setShowSaveInput(true);
                }}>
                <Text style={styles.saveSuggestionButtonText}>Guardar configuración</Text>
              </TouchableOpacity>
            </View>
          )}

          {chordProText ? (
            <ScrollView
              contentContainerStyle={styles.chordsContent}
              showsVerticalScrollIndicator={true}>
              {(() => {
                const parsed = parseChordPro(
                  chordProText,
                  transposeOffset,
                  undefined,
                  spelling,
                );
                const metadata = extractMetadata(parsed);
                const displayLines = getDisplayLines(parsed);
                return (
                  <>
                    {metadata.title && (
                      <Text style={styles.chordProTitle}>
                        {metadata.title}
                      </Text>
                    )}
                    {metadata.subtitle && (
                      <Text style={styles.chordProSubtitle}>
                        {metadata.subtitle}
                      </Text>
                    )}
                    {(metadata.title || metadata.subtitle) && (
                      <View style={styles.chordProDivider} />
                    )}
                    {displayLines.map((line, i) => (
                      <ChordProLineView key={i} line={line} />
                    ))}
                  </>
                );
              })()}
            </ScrollView>
          ) : (
            <ScrollView
              contentContainerStyle={styles.chordsContent}
              showsVerticalScrollIndicator={true}>
              <Text style={styles.chordsText}>
                No hay acordes disponibles para este canto.
              </Text>
            </ScrollView>
          )}
        </View>
      </Modal>

      <Modal
        visible={showNote}
        animationType="slide"
        onRequestClose={() => setShowNote(false)}>
        <KeyboardAvoidingView
          style={styles.noteContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.noteHeader}>
            <TouchableOpacity
              onPress={() => setShowNote(false)}
              style={styles.closeButton}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.noteTitle} numberOfLines={1}>
              Nota — {songName}
            </Text>
            <TouchableOpacity onPress={handleSaveNote} style={styles.saveButton}>
              <Text style={styles.saveButtonText}>Guardar</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.noteInput}
            placeholder="Escribe tu nota aquí..."
            placeholderTextColor={COLORS.textSecondary}
            value={noteText}
            onChangeText={setNoteText}
            multiline
            textAlignVertical="top"
            autoFocus
          />
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={showSaveInput}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setShowSaveInput(false);
          setNewSuggestionName('');
          setManualCapo(0);
          setShowCapoDropdown(false);
        }}>
        <View style={styles.saveInputOverlay}>
          <View style={styles.saveInputContainer}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.saveInputLabel}>Nombre de la sugerencia</Text>
              <TextInput
                style={styles.saveInput}
                placeholder="Ej: Versión grave"
                placeholderTextColor="#999999"
                value={newSuggestionName}
                onChangeText={setNewSuggestionName}
                autoFocus
              />

              <Text style={styles.saveInputLabel}>Capo</Text>
              <TouchableOpacity
                style={styles.capoDropdownButton}
                onPress={() => setShowCapoDropdown(!showCapoDropdown)}>
                <Text style={styles.capoDropdownButtonText}>
                  {manualCapo === 0 ? 'Sin capo' : `Capo ${manualCapo}`}
                </Text>
                <Text style={styles.capoDropdownArrow}>
                  {showCapoDropdown ? '▴' : '▾'}
                </Text>
              </TouchableOpacity>
              {showCapoDropdown && (
                <View style={styles.capoDropdownList}>
                  <ScrollView style={styles.capoDropdownScroll} nestedScrollEnabled>
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(num => (
                      <TouchableOpacity
                        key={num}
                        style={[
                          styles.capoDropdownItem,
                          manualCapo === num && styles.capoDropdownItemActive,
                        ]}
                        onPress={() => {
                          setManualCapo(num);
                          setShowCapoDropdown(false);
                        }}>
                        <Text
                          style={[
                            styles.capoDropdownItemText,
                            manualCapo === num && styles.capoDropdownItemTextActive,
                          ]}>
                          {num === 0 ? 'Sin capo' : `Capo ${num}`}
                        </Text>
                        {manualCapo === num && (
                          <Text style={styles.capoDropdownCheck}>✓</Text>
                        )}
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}
            </ScrollView>

            <View style={styles.saveInputButtons}>
              <TouchableOpacity
                style={styles.saveInputCancel}
                onPress={() => {
                  setShowSaveInput(false);
                  setNewSuggestionName('');
                  setManualCapo(0);
                  setShowCapoDropdown(false);
                }}>
                <Text style={styles.saveInputCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveInputConfirm}
                onPress={handleSaveCapoSuggestion}>
                <Text style={styles.saveInputConfirmText}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Recomendaciones */}
      <Modal
        visible={showRecomendacionesModal}
        animationType="slide"
        onRequestClose={() => setShowRecomendacionesModal(false)}>
        <View style={styles.recomendacionesContainer}>
          <View style={styles.recomendacionesHeader}>
            <TouchableOpacity
              onPress={() => setShowRecomendacionesModal(false)}
              style={styles.recomendacionesCloseButton}>
              <Text style={styles.recomendacionesCloseText}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.recomendacionesTitle}>Recomendaciones</Text>
            <View style={{width: 40}} />
          </View>

          {chordProText ? (() => {
            const originalChords = extractUniqueChords(chordProText);
            const originalFifths = detectKeyFifths(chordProText);
            const targetFifths = transposeKeyFifths(originalFifths, transposeOffset);
            const currentChords = transposeOffset === 0 && !spelling
              ? originalChords
              : originalChords.map(c => transposeChord(c, transposeOffset, true, {
                  keyFifths: targetFifths,
                  accidental: spelling,
                }));

            if (isAllEasy(currentChords)) {
              return (
                <View style={styles.recomendacionesEmptyContainer}>
                  <Text style={styles.recomendacionesEmptyIcon}>✓</Text>
                  <Text style={styles.recomendacionesEmptyTitle}>¡Todo listo!</Text>
                  <Text style={styles.recomendacionesEmptyText}>
                    Todos los acordes son fáciles. No se necesita capo.
                  </Text>
                </View>
              );
            }

            const capoSuggestion = suggestCapo(currentChords, targetFifths, spelling);
            if (!capoSuggestion) {
              return (
                <View style={styles.recomendacionesEmptyContainer}>
                  <Text style={styles.recomendacionesEmptyIcon}>🎵</Text>
                  <Text style={styles.recomendacionesEmptyTitle}>Sin recomendación</Text>
                  <Text style={styles.recomendacionesEmptyText}>
                    No se pudo encontrar una posición de capo óptima para estos acordes.
                  </Text>
                </View>
              );
            }

            return (
              <View style={styles.recomendacionesContent}>
                <Text style={styles.recomendacionesSectionTitle}>Sugerencia de Capo</Text>
                <TouchableOpacity
                  style={styles.recomendacionesCard}
                  activeOpacity={0.7}
                  onPress={() => {
                    setSavedCapoActive(true);
                    setActiveSavedCapo(capoSuggestion.capo);
                    setTransposeOffset(prev => prev - capoSuggestion.capo);
                    setShowRecomendacionesModal(false);
                  }}>
                  <View style={styles.recomendacionesCardIconContainer}>
                    <Text style={styles.recomendacionesCardIcon}>🎸</Text>
                  </View>
                  <View style={styles.recomendacionesCardContent}>
                    <Text style={styles.recomendacionesCardTitle}>
                      Capo {capoSuggestion.capo}
                    </Text>
                    <Text style={styles.recomendacionesCardSubtitle}>
                      {capoSuggestion.displayChords.join(', ')}
                    </Text>
                  </View>
                  <Text style={styles.recomendacionesCardArrow}>›</Text>
                </TouchableOpacity>
                <Text style={styles.recomendacionesHint}>
                  Toca la card para aplicar esta configuración
                </Text>
              </View>
            );
          })() : (
            <View style={styles.recomendacionesEmptyContainer}>
              <Text style={styles.recomendacionesEmptyIcon}>🎵</Text>
              <Text style={styles.recomendacionesEmptyTitle}>Sin acordes</Text>
              <Text style={styles.recomendacionesEmptyText}>
                No hay acordes disponibles para este canto.
              </Text>
            </View>
          )}
        </View>
      </Modal>

      {/* Modal de Guardados */}
      <Modal
        visible={showGuardadosModal}
        animationType="slide"
        onRequestClose={() => setShowGuardadosModal(false)}>
        <View style={styles.guardadosContainer}>
          <View style={styles.guardadosHeader}>
            <TouchableOpacity
              onPress={() => setShowGuardadosModal(false)}
              style={styles.guardadosCloseButton}>
              <Text style={styles.guardadosCloseText}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.guardadosTitle}>Guardados</Text>
            <TouchableOpacity
              style={styles.guardadosAddButton}
              onPress={() => {
                setShowGuardadosModal(false);
                setManualCapo(activeSavedCapo ?? 0);
                setShowCapoDropdown(false);
                setShowSaveInput(true);
              }}>
              <Text style={styles.guardadosAddButtonText}>+</Text>
            </TouchableOpacity>
          </View>

          {savedSuggestions.length > 0 ? (
            <View style={styles.guardadosContent}>
              <Text style={styles.guardadosSectionTitle}>Configuraciones guardadas</Text>
              {savedSuggestions.map((saved, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.guardadosCard}
                  activeOpacity={0.7}
                  onPress={() => {
                    setSavedCapoActive(true);
                    setActiveSavedCapo(saved.capo);
                    setTransposeOffset(saved.offset);
                    setShowGuardadosModal(false);
                  }}
                  onLongPress={() => handleDeleteCapoSuggestion(idx)}>
                  <View style={styles.guardadosCardIconContainer}>
                    <Text style={styles.guardadosCardIcon}>💾</Text>
                  </View>
                  <View style={styles.guardadosCardContent}>
                    <Text style={styles.guardadosCardTitle}>{saved.name}</Text>
                    <Text style={styles.guardadosCardSubtitle}>
                      {saved.capo > 0 ? `Capo ${saved.capo}` : 'Sin capo'}
                      {saved.offset !== 0 ? ` · ${formatSignedSemitones(saved.offset)}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.guardadosCardArrow}>›</Text>
                </TouchableOpacity>
              ))}
              <Text style={styles.guardadosHint}>
                Toca para aplicar · Mantén presionado para eliminar
              </Text>
            </View>
          ) : (
            <View style={styles.guardadosEmptyContainer}>
              <Text style={styles.guardadosEmptyIcon}>📂</Text>
              <Text style={styles.guardadosEmptyTitle}>Sin configuraciones</Text>
              <Text style={styles.guardadosEmptyText}>
                Aún no has guardado ninguna configuración. Usa el botón "+" para guardar una.
              </Text>
            </View>
          )}
        </View>
      </Modal>

      {/* Modal de Tonalidad */}
      <Modal
        visible={showTonalidadModal}
        animationType="slide"
        onRequestClose={() => setShowTonalidadModal(false)}>
        <View style={styles.recomendacionesContainer}>
          <View style={styles.recomendacionesHeader}>
            <TouchableOpacity
              onPress={() => setShowTonalidadModal(false)}
              style={styles.recomendacionesCloseButton}>
              <Text style={styles.recomendacionesCloseText}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.recomendacionesTitle}>Tonalidad</Text>
            <View style={{width: 40}} />
          </View>

          {chordProText ? (() => {
            const originalKey = detectOriginalKey(chordProText);
            const originalFifths = detectKeyFifths(chordProText);
            const currentKey = ((originalKey + transposeOffset) % 12 + 12) % 12;
            const currentFifths = transposeKeyFifths(originalFifths, transposeOffset);
            const originalKeyName = spelling
              ? getKeyName(originalKey, spelling === 'flat')
              : getKeyName(originalKey, originalFifths < 0);
            const currentKeyName = spelling
              ? getKeyName(currentKey, spelling === 'flat')
              : getKeyName(currentKey, currentFifths < 0);

            return (
              <View style={styles.recomendacionesContent}>
                <Text style={styles.recomendacionesSectionTitle}>
                  Tonalidad original: {originalKeyName}
                </Text>
                <Text style={styles.recomendacionesHint}>
                  Actual: {currentKeyName}
                </Text>

                <ScrollView style={{ marginTop: 10 }}>
                  {ESCALA.map((_nota, num) => {
                    const nota = spelling
                      ? getKeyName(num, spelling === 'flat')
                      : getKeyLabel(num);
                    const isOriginal = num === originalKey;
                    const isCurrent = num === currentKey;
                    
                    return (
                      <TouchableOpacity
                        key={num}
                        style={[
                          styles.guardadosCard,
                          isCurrent && { backgroundColor: COLORS.surfaceActive }
                        ]}
                        activeOpacity={0.7}
                        onPress={() => {
                          const diff = ((num - originalKey) % 12 + 12) % 12;
                          const semitones = diff > 6 ? diff - 12 : diff;
                          setTransposeOffset(semitones);
                          setSavedCapoActive(false);
                          setActiveSavedCapo(null);
                          setShowTonalidadModal(false);
                        }}>
                        <View style={[styles.guardadosCardIconContainer, { width: 72, backgroundColor: 'transparent' }]}>
                          <Text style={[styles.guardadosCardTitle, isCurrent && { color: COLORS.accent }]}>{nota}</Text>
                        </View>
                        <View style={styles.guardadosCardContent}>
                          {isOriginal && (
                            <Text style={[styles.guardadosCardSubtitle, { color: COLORS.accent }]}>
                              Original
                            </Text>
                          )}
                        </View>
                        {isCurrent && (
                          <Text style={[styles.recomendacionesCardArrow, { color: COLORS.accent }]}>✓</Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                <Text style={styles.recomendacionesHint}>
                  Toca una tonalidad para transportar el canto
                </Text>
              </View>
            );
          })() : (
            <View style={styles.recomendacionesEmptyContainer}>
              <Text style={styles.recomendacionesEmptyIcon}>🎵</Text>
              <Text style={styles.recomendacionesEmptyTitle}>Sin acordes</Text>
              <Text style={styles.recomendacionesEmptyText}>
                No hay acordes disponibles para este canto.
              </Text>
            </View>
          )}
        </View>
      </Modal>

      {/* Modal de Recomendación Vocal */}
      <Modal
        visible={showVocalModal}
        animationType="slide"
        onRequestClose={() => setShowVocalModal(false)}>
        <VocalRecomModal
          chordProText={chordProText}
          vocalRange={vocalRange}
          cantoNumber={cantoNumber}
          cantoName={songName}
          accidentalPreference={accidentalPreference}
          onClose={() => setShowVocalModal(false)}
          onApply={(offset) => {
            setTransposeOffset(offset);
            setSavedCapoActive(false);
            setActiveSavedCapo(null);
            setShowVocalModal(false);
          }}
        />
      </Modal>

      {/* Modal Editor ChordPro (solo en modo desarrollador) */}
      {developerMode && (
        <Modal
          visible={showChordProEditor}
          animationType="slide"
          onRequestClose={() => setShowChordProEditor(false)}>
          <View style={styles.editorContainer}>
            <View style={styles.editorHeader}>
              <TouchableOpacity onPress={() => setShowChordProEditor(false)}>
                <Text style={styles.editorClose}>Cancelar</Text>
              </TouchableOpacity>
              <Text style={styles.editorTitle}>Editar ChordPro</Text>
              <TouchableOpacity onPress={handleSaveChordPro}>
                <Text style={styles.editorSave}>Guardar</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              multiline
              value={chordProEditText}
              onChangeText={setChordProEditText}
              style={styles.editorInput}
              textAlignVertical="top"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </Modal>
      )}
    </View>
  );
};

/**
 * Apariencia del veredicto vocal según el estado.
 * Mantiene el mismo lenguaje visual para óptimo, aceptable, difícil y fuera de rango.
 */
const VERDICT_THEMES: Record<
  VocalVerdictStatus,
  {
    title: string;
    glyph: string;
    color: string;
    cardBackground: string;
    cardBorder: string;
    glyphColor: string;
  }
> = {
  optimal: {
    title: 'Óptimo',
    glyph: '✓',
    color: COLORS.accent,
    cardBackground: '#0E1F16',
    cardBorder: '#1D4B31',
    glyphColor: '#06270F',
  },
  aceptable: {
    title: 'Aceptable',
    glyph: '✓',
    color: '#FFC53D',
    cardBackground: '#221B0B',
    cardBorder: '#4D3D14',
    glyphColor: '#2A1F00',
  },
  dificil: {
    title: 'Difícil',
    glyph: '!',
    color: COLORS.warning,
    cardBackground: '#231708',
    cardBorder: '#4A3211',
    glyphColor: '#2A1600',
  },
  fuera: {
    title: 'Fuera de rango',
    glyph: '✕',
    color: COLORS.error,
    cardBackground: '#230E0E',
    cardBorder: '#4D1F1F',
    glyphColor: '#2A0A0A',
  },
};

/**
 * Modal de Recomendación Vocal.
 * Calcula el transporte óptimo basado en el rango vocal del usuario
 * y permite ajuste fino ±1 semitono antes de aplicar.
 * Guarda el offset usado por canto para recordarlo la próxima vez.
 */
const VocalRecomModal: React.FC<{
  chordProText: string | null;
  vocalRange: VocalRangeData | null;
  cantoNumber: number;
  cantoName: string;
  accidentalPreference: AccidentalPreference;
  onClose: () => void;
  onApply: (offset: number) => void;
}> = ({
  chordProText,
  vocalRange,
  cantoNumber,
  cantoName,
  accidentalPreference,
  onClose,
  onApply,
}) => {
  const spelling = accidentalPreference === 'professional'
    ? undefined
    : accidentalPreference;
  const [adjustment, setAdjustment] = useState(0);
  const [savedOffset, setSavedOffset] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null);
  const [melodyData, setMelodyData] = useState<SongMelodyData | null>(null);
  const [melodyLoaded, setMelodyLoaded] = useState(false);
  const [showMelodyEditor, setShowMelodyEditor] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Cargar offset guardado para este canto al montar
  useEffect(() => {
    loadVocalOffset(cantoNumber).then(offset => {
      setSavedOffset(offset);
      setLoaded(true);
    });
  }, [cantoNumber]);

  // Cargar datos de melodía para este canto
  useEffect(() => {
    setMelodyLoaded(false);
    lookupMelodyData(cantoName).then(data => {
      setMelodyData(data);
      setMelodyLoaded(true);
    });
  }, [cantoName]);

  const handleRemoveSavedOffset = async () => {
    await removeVocalOffset(cantoNumber);
    setSavedOffset(null);
  };

  if (!chordProText || !vocalRange) {
    return (
      <View style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={onClose} style={styles.modalCloseButton}>
            <Text style={styles.modalCloseText}>✕</Text>
          </TouchableOpacity>
          <Text style={styles.modalTitle}>Recomendación Vocal</Text>
          <View style={{width: 40}} />
        </View>
        <View style={styles.modalEmptyContainer}>
          <Text style={styles.modalEmptyIcon}>🎤</Text>
          <Text style={styles.modalEmptyTitle}>
            {!chordProText ? 'Sin acordes' : 'Configura tu rango vocal'}
          </Text>
          <Text style={styles.modalEmptyText}>
            {!chordProText
              ? 'No hay acordes disponibles para este canto.'
              : 'Ve a Cantos y Voz → Rango Vocal para configurar tu rango antes de usar esta función.'}
          </Text>
        </View>
      </View>
    );
  }

  const originalKey = detectOriginalKey(chordProText);
  const originalChords = extractUniqueChords(chordProText);
  const originalFifths = detectKeyFifths(chordProText);
  const originalKeyName = spelling
    ? getKeyName(originalKey, spelling === 'flat')
    : getKeyName(originalKey, originalFifths < 0);

  // Estimación melódica desde los acordes (solo para el veredicto de respaldo
  // cuando no hay datos de melodía definidos para este canto)
  const allChordIndices = originalChords
    .map(c => parseAcorde(c))
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .map(p => p.indice);
  const maxChordIndex = allChordIndices.length > 0 ? Math.max(...allChordIndices) : originalKey;
  const minChordIndex = allChordIndices.length > 0 ? Math.min(...allChordIndices) : originalKey;
  const chordSpan = ((maxChordIndex - minChordIndex) % 12 + 12) % 12;
  const estimatedMelodicRise = Math.min(chordSpan + 3, 9);
  const estimatedMelodicDrop = Math.min(chordSpan > 4 ? 3 : 2, 4);

  // Calcular offset base: 10% del rango vocal + preferencia del usuario
  const userLower = vocalRange.minMidi;
  const userUpper = vocalRange.maxMidi;
  const pref = vocalRange.tonePreferenceSemitones || 0;

  // Si hay datos de melodía, usarlos para calcular el offset óptimo
  // (coloca el rango melódico dentro del rango vocal del usuario).
  // Si no, usar la heurística basada en los acordes.
  const heuristicOffset = (() => {
    const target = Math.round(userLower + (userUpper - userLower) * 0.10) + pref;
    let off = ((target - originalKey) % 12 + 12) % 12;
    if (off > 6) off -= 12;
    return off;
  })();

  const melodyOffset = melodyLoaded && melodyData
    ? computeRecommendedOffset(melodyData, vocalRange)
    : heuristicOffset;

  // Offset de la familia seleccionada
  // adjustment === 0 significa "tonalidad original" (0 semitonos)
  const familyOffset = selectedFamily
    ? (() => {
        const adj = MELODIC_FAMILIES.find(f => f.id === selectedFamily)?.adjustment ?? 0;
        if (adj === 0) return 0;
        return melodyLoaded && melodyData
          ? computeRecommendedOffset(melodyData, vocalRange, adj)
          : melodyOffset + adj;
      })()
    : null;

  // Prioridad: familia seleccionada > offset guardado > cálculo automático
  const baseOffset = familyOffset !== null
    ? familyOffset
    : (loaded && savedOffset !== null ? savedOffset : melodyOffset);
  const finalOffset = baseOffset + adjustment;
  const recommendedKeyIndex = ((originalKey + finalOffset) % 12 + 12) % 12;
  const targetFifths = transposeKeyFifths(originalFifths, finalOffset);
  const recommendedKeyName = spelling
    ? getKeyName(recommendedKeyIndex, spelling === 'flat')
    : getKeyName(recommendedKeyIndex, targetFifths < 0);
  const transposedChords = originalChords.map(c => transposeChord(c, finalOffset, true, {
    keyFifths: targetFifths,
    accidental: spelling,
  }));
  const rangeLabel = `${formatMidiNote(userLower)} — ${formatMidiNote(userUpper)}`;
  const offsetText = finalOffset === 0
    ? 'Sin cambio'
    : formatSignedSemitones(finalOffset);

  // Veredicto vocal: usa la melodía real si está disponible,
  // o el rango estimado desde los acordes como respaldo.
  const fallbackMelody: SongMelodyData = (() => {
    const baseOctave = Math.floor(vocalRange.minMidi / 12);
    const tonicAbs = baseOctave * 12 + originalKey;
    return {
      originalKey,
      melodyMinMidi: tonicAbs - estimatedMelodicDrop,
      melodyMaxMidi: tonicAbs + estimatedMelodicRise,
      tessituraCenterMidi: tonicAbs,
      highIntensity: 'medium',
    };
  })();

  const verdict: VocalVerdict | null = melodyLoaded
    ? analyzeVocalFit(melodyData ?? fallbackMelody, finalOffset, vocalRange)
    : null;

  /** Colores del veredicto actual (o neutro mientras carga la melodía) */
  const theme = verdict ? VERDICT_THEMES[verdict.status] : null;

  const melodyForDisplay = melodyData ?? fallbackMelody;

  /** Datos originales de la melodía (los que se editan en el editor) */
  const melodyOriginalLabel = `${formatMidiNote(
    melodyForDisplay.melodyMinMidi,
  )} — ${formatMidiNote(melodyForDisplay.melodyMaxMidi)}`;
  const melodyOriginalCenterLabel = formatMidiNote(
    getMelodyCenter(melodyForDisplay),
  );

  /** Rango melódico ya transportado, que es el que se cantará */
  const melodyTransposedLabel = `${formatMidiNote(
    melodyForDisplay.melodyMinMidi + finalOffset,
  )} — ${formatMidiNote(melodyForDisplay.melodyMaxMidi + finalOffset)}`;
  const melodyTransposedCenterLabel = formatMidiNote(
    getMelodyCenter(melodyForDisplay) + finalOffset,
  );

  const melodySummary = melodyData
    ? `${formatMidiNote(melodyData.melodyMinMidi)} — ${formatMidiNote(
        melodyData.melodyMaxMidi,
      )} · centro ${formatMidiNote(getMelodyCenter(melodyData))}`
    : null;

  const handleApply = async () => {
    await saveVocalOffset(cantoNumber, finalOffset);
    onApply(finalOffset);
  };

  return (
    <View style={styles.modalContainer}>
      <View style={styles.modalHeader}>
        <TouchableOpacity onPress={onClose} style={styles.modalCloseButton}>
          <Text style={styles.modalCloseText}>✕</Text>
        </TouchableOpacity>
        <Text style={styles.modalTitle}>Recomendación Vocal</Text>
        <View style={{width: 40}} />
      </View>

      <ScrollView
        contentContainerStyle={styles.modalScrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Veredicto vocal */}
        <View
          style={[
            styles.verdictCard,
            theme && {
              backgroundColor: theme.cardBackground,
              borderColor: theme.cardBorder,
            },
          ]}>
          <View style={styles.verdictTopRow}>
            <Text style={styles.verdictLabel}>
              Veredicto vocal{melodyData ? '' : ' (estimado)'}
            </Text>
            {verdict && theme && (
              <View style={[styles.verdictScoreBadge, {backgroundColor: theme.color}]}>
                <Text style={[styles.verdictScoreBadgeText, {color: theme.glyphColor}]}>
                  {verdict.score}%
                </Text>
              </View>
            )}
          </View>

          {verdict && theme && (
            <View style={styles.verdictMainRow}>
              <View style={[styles.verdictIconCircle, {backgroundColor: theme.color}]}>
                <Text style={[styles.verdictIconGlyph, {color: theme.glyphColor}]}>
                  {theme.glyph}
                </Text>
              </View>
              <View style={styles.verdictTextBlock}>
                <Text style={styles.verdictStatus}>{theme.title}</Text>
                <Text style={styles.verdictReason}>{verdict.reason}</Text>
              </View>
            </View>
          )}

          <View style={styles.verdictRangesRow}>
            <View style={styles.verdictRangeBlock}>
              <Text style={styles.verdictRangeLabel}>
                Tu rango · {vocalRange.gender}
              </Text>
              <Text style={styles.verdictRangeValue}>{rangeLabel}</Text>
            </View>
            <TouchableOpacity
              style={styles.verdictRangeBlockRight}
              activeOpacity={0.7}
              onPress={() => setShowMelodyEditor(true)}
              accessibilityRole="button"
              accessibilityLabel="Editar datos de melodía">
              <Text style={styles.verdictRangeLabel}>Melodía original</Text>
              <Text style={styles.verdictRangeValueMelody}>{melodyOriginalLabel}</Text>
              <Text style={styles.verdictRangeCenter}>
                Centro {melodyOriginalCenterLabel}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tonalidades y transporte */}
        <View style={styles.tonalityCard}>
          <View style={styles.tonalityRow}>
            <Text style={styles.tonalityLabel}>Tonalidad original</Text>
            <Text style={styles.tonalityValue}>{originalKeyName}</Text>
          </View>
          <View style={styles.tonalityDivider} />
          <View style={styles.tonalityRow}>
            <Text style={styles.tonalityLabel}>Tonalidad recomendada</Text>
            <Text style={[styles.tonalityValue, styles.tonalityValueAccent]}>
              {recommendedKeyName}
            </Text>
          </View>
          <View style={styles.tonalityDivider} />
          <View style={styles.tonalityRow}>
            <Text style={styles.tonalityLabel}>Transporte</Text>
            <Text
              style={[
                styles.tonalityValue,
                finalOffset !== 0 && styles.tonalityValueAccent,
              ]}>
              {offsetText}
            </Text>
          </View>
          <View style={styles.tonalityDivider} />
          <View style={styles.tonalityRow}>
            <Text style={styles.tonalityLabel}>Melodía transportada</Text>
            <View style={styles.tonalityValueBlock}>
              <Text
                style={[
                  styles.tonalityValue,
                  finalOffset !== 0 && styles.tonalityValueAccent,
                ]}>
                {melodyTransposedLabel}
              </Text>
              <Text style={styles.tonalitySubValue}>
                Centro {melodyTransposedCenterLabel}
              </Text>
            </View>
          </View>
          <View style={styles.tonalityDivider} />

          <View style={styles.tonalityAdjustRow}>
            <TouchableOpacity
              style={styles.adjustButton}
              onPress={() => setAdjustment(prev => Math.max(prev - 1, -6))}
              accessibilityRole="button"
              accessibilityLabel="Bajar un semitono">
              <Text style={styles.adjustButtonText}>−</Text>
            </TouchableOpacity>
            <View style={styles.adjustCenter}>
              <Text style={styles.adjustValue}>
                {finalOffset === 0 ? '0' : `${finalOffset > 0 ? '+' : ''}${finalOffset}`}
              </Text>
              <Text style={styles.adjustUnit}>{semitoneWord(finalOffset)}</Text>
            </View>
            <TouchableOpacity
              style={styles.adjustButton}
              onPress={() => setAdjustment(prev => Math.min(prev + 1, 6))}
              accessibilityRole="button"
              accessibilityLabel="Subir un semitono">
              <Text style={styles.adjustButtonText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Acordes resultantes */}
        <Text style={styles.chordsLabel}>Acordes resultantes</Text>
        <View style={styles.chordsRow}>
          {transposedChords.map((chord, i) => (
            <View key={i} style={styles.chordChip}>
              <Text style={styles.chordChipText}>{chord}</Text>
            </View>
          ))}
        </View>

        {/* Botón aplicar */}
        <TouchableOpacity
          style={styles.applyButton}
          activeOpacity={0.85}
          onPress={handleApply}>
          <Text style={styles.applyButtonText}>Aplicar transporte</Text>
        </TouchableOpacity>

        {/* Ajustes avanzados (plegados por defecto) */}
        <TouchableOpacity
          style={styles.advancedToggle}
          activeOpacity={0.7}
          onPress={() => setShowAdvanced(prev => !prev)}
          accessibilityRole="button"
          accessibilityState={{expanded: showAdvanced}}>
          <Text style={styles.advancedToggleText}>
            {selectedFamily
              ? `Ajustes avanzados · ${MELODIC_FAMILIES.find(f => f.id === selectedFamily)?.name ?? ''}`
              : 'Ajustes avanzados'}
          </Text>
          <Text style={styles.advancedToggleChevron}>
            {showAdvanced ? '▴' : '▾'}
          </Text>
        </TouchableOpacity>

        {showAdvanced && (
          <View>
            {/* Indicador de offset guardado */}
            {loaded && savedOffset !== null && (
              <View style={styles.vocalSavedBadge}>
                <Text style={styles.vocalSavedBadgeText}>
                  Offset guardado: {formatSignedSemitones(savedOffset)}
                </Text>
                <TouchableOpacity onPress={handleRemoveSavedOffset}>
                  <Text style={styles.vocalSavedBadgeClose}>✕</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Datos de melodía */}
            <TouchableOpacity
              style={styles.melodyRow}
              activeOpacity={0.7}
              onPress={() => setShowMelodyEditor(true)}>
              <Text style={styles.melodyRowIcon}>✎</Text>
              <View style={styles.melodyRowTextContainer}>
                <Text style={styles.melodyRowTitle}>Datos de melodía</Text>
                <Text style={styles.melodyRowSubtitle}>
                  {melodySummary
                    ? `${melodySummary} · Toca para editar`
                    : 'Sin datos: añade el rango melódico para un veredicto más preciso'}
                </Text>
              </View>
              <Text style={styles.melodyRowChevron}>›</Text>
            </TouchableOpacity>

            {/* Selector de Familia Melódica */}
            <View style={styles.vocalFamilyContainer}>
              <Text style={styles.vocalFamilyTitle}>Familia melódica</Text>
              <Text style={styles.vocalFamilyHint}>
                Selecciona la familia que mejor describe este canto
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {MELODIC_FAMILIES.map(family => (
                  <TouchableOpacity
                    key={family.id}
                    style={[
                      styles.vocalFamilyChip,
                      selectedFamily === family.id && styles.vocalFamilyChipActive,
                    ]}
                    onPress={() => setSelectedFamily(
                      selectedFamily === family.id ? null : family.id,
                    )}>
                    <Text style={styles.vocalFamilyChipIcon}>{family.icon}</Text>
                    <Text style={[
                      styles.vocalFamilyChipName,
                      selectedFamily === family.id && styles.vocalFamilyChipNameActive,
                    ]}>
                      {family.name}
                    </Text>
                    <Text style={styles.vocalFamilyChipOffset}>
                      {formatSignedSemitones(family.adjustment)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Badge de familia seleccionada */}
            {selectedFamily && (
              <View style={styles.vocalFamilyBadge}>
                <Text style={styles.vocalFamilyBadgeText}>
                  {MELODIC_FAMILIES.find(f => f.id === selectedFamily)?.icon}{' '}
                  {MELODIC_FAMILIES.find(f => f.id === selectedFamily)?.name}
                  {' '}— {formatSignedSemitones(familyOffset ?? 0)}
                </Text>
                <TouchableOpacity onPress={() => setSelectedFamily(null)}>
                  <Text style={styles.vocalFamilyBadgeClose}>✕</Text>
                </TouchableOpacity>
              </View>
            )}

            <Text style={styles.modalHint}>
              {selectedFamily
                ? (() => {
                    const f = MELODIC_FAMILIES.find(fam => fam.id === selectedFamily);
                    const adj = f?.adjustment ?? 0;
                    return `Familia "${f?.name}" aplicada (${formatSignedSemitones(adj)} sobre la recomendación) · Ajusta con +/− si es necesario`;
                  })()
                : loaded && savedOffset !== null
                  ? 'Se cargó tu offset guardado para este canto · Ajusta con +/− si es necesario'
                  : 'Selecciona una familia o ajusta con +/− para encontrar tu tonalidad ideal'}
            </Text>
          </View>
        )}
      </ScrollView>

      <MelodyEditorModal
        visible={showMelodyEditor}
        cantoName={cantoName}
        originalKey={originalKey}
        initial={melodyData}
        onClose={() => setShowMelodyEditor(false)}
        onSaved={data => {
          setMelodyData(data);
          setShowMelodyEditor(false);
        }}
      />
    </View>
  );
};

/**
 * Componente que renderiza una línea del ChordPro.
 * Posiciona los acordes encima de la letra usando espacios.
 *
 * Ejemplo visual:
 *   [Am]  [Do7]
 *   La raíz del
 *
 * Los acordes se alinean con su posición en la letra.
 * `buildChordLine` respeta esa columna siempre que haya espacio y desplaza
 * el acorde lo mínimo necesario cuando dos quedarían pegados, de modo que
 * nunca se tapan entre sí (por ejemplo "Fa#-" junto a "Mi").
 */
const ChordProLineView: React.FC<{line: ChordProParsedLine}> = ({line}) => {
  if (line.type === 'empty') {
    return <View style={styles.chordProEmptyLine} />;
  }

  if (line.type === 'plain') {
    return (
      <Text style={styles.chordProPlainText}>
        {line.segments.map((seg, i) => (
          <Text key={i} style={seg.bold ? {fontWeight: '700'} : undefined}>
            {seg.text}
          </Text>
        ))}
      </Text>
    );
  }

  if (line.type === 'chordpro') {
    const chordDisplay = buildChordLine(line.chordPositions);

    return (
      <Text style={styles.chordProBoth}>
        <Text style={styles.chordProChord}>{chordDisplay}</Text>
        {'\n'}
        {line.segments.map((seg, i) => (
          <Text key={i} style={seg.bold ? {fontWeight: '700'} : undefined}>
            {seg.text}
          </Text>
        ))}
      </Text>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: COLORS.textSecondary,
    fontSize: 18,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 8,
  },
  title: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
  },
  pageInfo: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtonText: {
    color: COLORS.background,
    fontSize: 20,
    fontWeight: '700',
  },
  noteDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.warning,
  },
  notePreviewCard: {
    backgroundColor: COLORS.surface,
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  notePreviewLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
    opacity: 0.7,
  },
  notePreviewText: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 20,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: COLORS.textSecondary,
    marginTop: 12,
    fontSize: 14,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  retryButton: {
    marginTop: 16,
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 24,
  },
  retryButtonText: {
    color: '#121212',
    fontSize: 14,
    fontWeight: '700',
  },
  pdf: {
    flex: 1,
    width: '100%',
  },
  pdfHidden: {
    opacity: 0,
  },
  chordsContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  chordsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  chordsTitle: {
    flex: 1,
    color: '#000000',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  transposeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
    gap: 12,
  },
  transposeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  transposeButtonText: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
  },
  transposeReset: {
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  transposeLabel: {
    color: COLORS.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  capoSuggestion: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: '#F0F7FF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D0E4FF',
  },
  capoSuggestionText: {
    color: '#1A73E8',
    fontSize: 13,
    fontWeight: '600',
  },
  capoSuggestionHint: {
    color: '#5F9AE8',
    fontSize: 11,
    marginTop: 2,
  },
  chordsContent: {
    padding: 20,
    paddingBottom: 40,
  },
  chordsText: {
    color: '#000000',
    fontSize: 16,
    lineHeight: 24,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  noteContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  noteTitle: {
    flex: 1,
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  saveButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  saveButtonText: {
    color: COLORS.background,
    fontSize: 14,
    fontWeight: '700',
  },
  noteInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 16,
    padding: 20,
    textAlignVertical: 'top',
  },
  chordProTitle: {
    color: COLORS.accent,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 2,
  },
  chordProSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 4,
  },
  chordProDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 10,
  },
  chordProEmptyLine: {
    height: 14,
  },
  chordProPlainText: {
    color: '#000000',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 4,
  },
  chordProBoth: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 4,
  },
  chordProChord: {
    color: '#FF6D00',
  },
  chordProLyric: {
    color: '#000000',
  },
  capoIndicator: {
    color: '#1A73E8',
    fontSize: 13,
    fontWeight: '700',
    marginRight: 4,
  },
  originalButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: COLORS.accent,
  },
  originalButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  capoSuggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 8,
    gap: 8,
  },
  saveSuggestionContainer: {
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  saveSuggestionButton: {
    backgroundColor: '#E8F5E9',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  saveSuggestionButtonText: {
    color: '#2E7D32',
    fontSize: 13,
    fontWeight: '600',
  },
  savedSuggestionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: 16,
    marginBottom: 8,
    gap: 8,
  },
  savedSuggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: '#E8F5E9',
    borderWidth: 1,
    borderColor: '#A5D6A7',
    gap: 6,
  },
  savedSuggestionChipText: {
    color: '#2E7D32',
    fontSize: 12,
    fontWeight: '600',
  },
  savedSuggestionCapo: {
    color: '#558B2F',
    fontSize: 11,
    fontWeight: '500',
  },
  savedSuggestionHint: {
    color: '#999999',
    fontSize: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    textAlign: 'center',
  },
  saveInputOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveInputContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    marginHorizontal: 32,
    width: 300,
  },
  saveInputLabel: {
    color: '#000000',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  saveInput: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#000000',
    fontSize: 14,
    marginBottom: 16,
  },
  saveInputButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  saveInputCancel: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  saveInputCancelText: {
    color: '#666666',
    fontSize: 14,
    fontWeight: '500',
  },
  saveInputConfirm: {
    backgroundColor: '#1A73E8',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  saveInputConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  capoDropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 8,
    backgroundColor: '#FFFFFF',
  },
  capoDropdownButtonText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '500',
  },
  capoDropdownArrow: {
    color: '#999999',
    fontSize: 14,
  },
  capoDropdownList: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    marginBottom: 16,
    maxHeight: 200,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  capoDropdownScroll: {
    maxHeight: 200,
  },
  capoDropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  capoDropdownItemActive: {
    backgroundColor: '#F0F7FF',
  },
  capoDropdownItemText: {
    color: '#333333',
    fontSize: 14,
    fontWeight: '400',
  },
  capoDropdownItemTextActive: {
    color: '#1A73E8',
    fontWeight: '600',
  },
  capoDropdownCheck: {
    color: '#1A73E8',
    fontSize: 16,
    fontWeight: '700',
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  menuButtonText: {
    color: COLORS.text,
    fontSize: 20,
  },
  dropdownContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
  },
  dropdownBackdrop: {
    flex: 1,
  },
  dropdownMenu: {
    position: 'absolute',
    top: 56,
    right: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 4,
    minWidth: 220,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 8},
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 12,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  dropdownSeparator: {
    height: 1,
    backgroundColor: '#F0F0F0',
    marginHorizontal: 16,
  },
  dropdownItemIcon: {
    fontSize: 16,
    width: 24,
    textAlign: 'center',
  },
  dropdownItemText: {
    color: '#1A1A1A',
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  dropdownItemChevron: {
    color: '#C0C0C0',
    fontSize: 20,
    fontWeight: '300',
  },
  dropdownCheck: {
    color: COLORS.accent,
    fontSize: 16,
    fontWeight: '700',
  },
  // ─── Estilos unificados para TODOS los modales ───
  // Cada modal (Recomendaciones, Guardados, Tonalidad, Vocal)
  // reutiliza estos tokens para consistencia visual.
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
  },
  modalCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: {
    color: COLORS.textSecondary,
    fontSize: 16,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  modalScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },
  modalSectionTitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
    marginTop: 4,
  },
  modalHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 20,
    opacity: 0.5,
  },
  modalEmptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  modalEmptyIcon: {
    fontSize: 48,
    marginBottom: 16,
    opacity: 0.5,
  },
  modalEmptyTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  modalEmptyText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
  // Cards reutilizables para los modales
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalCardIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  modalCardIcon: {
    fontSize: 24,
  },
  modalCardContent: {
    flex: 1,
  },
  modalCardTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 3,
  },
  modalCardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  modalCardArrow: {
    color: COLORS.textSecondary,
    fontSize: 24,
    fontWeight: '300',
    marginLeft: 8,
  },
  // ─── Legacy aliases → mapean al sistema unificado ───
  // Se mantienen para que las JSX existentes de Recomendaciones,
  // Guardados y Tonalidad sigan compilando sin cambiar todo el JSX.
  recomendacionesContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  recomendacionesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
  },
  recomendacionesCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recomendacionesCloseText: {
    color: COLORS.textSecondary,
    fontSize: 16,
  },
  recomendacionesTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  recomendacionesContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  recomendacionesSectionTitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  recomendacionesCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  recomendacionesCardIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  recomendacionesCardIcon: {
    fontSize: 24,
  },
  recomendacionesCardContent: {
    flex: 1,
  },
  recomendacionesCardTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 3,
  },
  recomendacionesCardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  recomendacionesCardArrow: {
    color: COLORS.textSecondary,
    fontSize: 24,
    fontWeight: '300',
    marginLeft: 8,
  },
  recomendacionesHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 20,
    opacity: 0.5,
  },
  recomendacionesEmptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  recomendacionesEmptyIcon: {
    fontSize: 48,
    marginBottom: 16,
    opacity: 0.5,
  },
  recomendacionesEmptyTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  recomendacionesEmptyText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
  // Guardados modal (aliases al estilo unificado)
  guardadosContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  guardadosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
  },
  guardadosCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guardadosCloseText: {
    color: COLORS.textSecondary,
    fontSize: 16,
  },
  guardadosTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  guardadosAddButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guardadosAddButtonText: {
    color: COLORS.background,
    fontSize: 20,
    fontWeight: '700',
  },
  guardadosContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  guardadosSectionTitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  guardadosCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  guardadosCardIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  guardadosCardIcon: {
    fontSize: 24,
  },
  guardadosCardContent: {
    flex: 1,
  },
  guardadosCardTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 3,
  },
  guardadosCardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  guardadosCardArrow: {
    color: COLORS.textSecondary,
    fontSize: 24,
    fontWeight: '300',
    marginLeft: 8,
  },
  guardadosHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 20,
    opacity: 0.5,
  },
  guardadosEmptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  guardadosEmptyIcon: {
    fontSize: 48,
    marginBottom: 16,
    opacity: 0.5,
  },
  guardadosEmptyTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  guardadosEmptyText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
  // ─── Estilos específicos del modal Vocal ───
  // Card del veredicto (color dinámico según optimal / aceptable / dificil / fuera)
  verdictCard: {
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
  },
  verdictTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  verdictLabel: {
    color: '#8CA396',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    flex: 1,
  },
  verdictScoreBadge: {
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginLeft: 8,
  },
  verdictScoreBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  verdictMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  verdictIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  verdictIconGlyph: {
    fontSize: 20,
    fontWeight: '700',
  },
  verdictTextBlock: {
    flex: 1,
  },
  verdictStatus: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 3,
  },
  verdictReason: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  verdictRangesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  verdictRangeBlock: {
    flex: 1,
  },
  verdictRangeBlockRight: {
    alignItems: 'flex-end',
    flexShrink: 0,
    paddingLeft: 12,
  },
  verdictRangeLabel: {
    color: '#8CA396',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  verdictRangeValue: {
    color: COLORS.accent,
    fontSize: 18,
    fontWeight: '700',
  },
  verdictRangeValueMelody: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  verdictRangeCenter: {
    color: '#8CA396',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  melodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  melodyRowIcon: {
    fontSize: 18,
    color: COLORS.accent,
    marginRight: 12,
  },
  melodyRowTextContainer: {
    flex: 1,
  },
  melodyRowTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  melodyRowSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  melodyRowChevron: {
    color: COLORS.textSecondary,
    fontSize: 22,
    fontWeight: '300',
    marginLeft: 8,
  },
  vocalOptionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  vocalOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  vocalOptionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  vocalOptionLabel: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  vocalOptionKey: {
    fontSize: 18,
    fontWeight: '700',
  },
  vocalOptionDesc: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 4,
    opacity: 0.7,
  },
  vocalChordChipSmall: {
    backgroundColor: COLORS.background,
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  vocalChordChipSmallText: {
    fontSize: 12,
    fontWeight: '600',
  },
  tonalityCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  tonalityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 15,
  },
  tonalityLabel: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  tonalityValueBlock: {
    alignItems: 'flex-end',
  },
  tonalityValue: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  tonalityValueAccent: {
    color: COLORS.accent,
  },
  tonalitySubValue: {
    color: '#8CA396',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  tonalityDivider: {
    height: 1,
    backgroundColor: '#2A2A2A',
  },
  tonalityAdjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 6,
  },
  adjustButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#161616',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustButtonText: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '400',
    marginTop: -2,
  },
  adjustCenter: {
    alignItems: 'center',
  },
  adjustValue: {
    color: COLORS.accent,
    fontSize: 24,
    fontWeight: '700',
  },
  adjustUnit: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 1,
  },
  chordsLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  chordsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 24,
  },
  chordChip: {
    backgroundColor: COLORS.background,
    borderRadius: 9,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#2C4A38',
  },
  chordChipText: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '600',
  },
  applyButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 24,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyButtonText: {
    color: '#06270F',
    fontSize: 15,
    fontWeight: '700',
  },
  advancedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: 6,
  },
  advancedToggleText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  advancedToggleChevron: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginLeft: 6,
  },
  vocalSavedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.accentDark,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  vocalSavedBadgeText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  vocalSavedBadgeClose: {
    color: COLORS.textSecondary,
    fontSize: 16,
    paddingLeft: 8,
  },
  vocalFamilyContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  vocalFamilyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  vocalFamilyHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 10,
  },
  vocalFamilyChip: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: 10,
    padding: 10,
    marginRight: 8,
    minWidth: 110,
    alignItems: 'center',
  },
  vocalFamilyChipActive: {
    backgroundColor: COLORS.surfaceActive,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  vocalFamilyChipIcon: {
    fontSize: 20,
    marginBottom: 4,
  },
  vocalFamilyChipName: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  vocalFamilyChipNameActive: {
    color: COLORS.accent,
  },
  vocalFamilyChipOffset: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  vocalFamilyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.accentDark,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  vocalFamilyBadgeText: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  vocalFamilyBadgeClose: {
    color: COLORS.textSecondary,
    fontSize: 16,
    paddingLeft: 8,
  },
  editorContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  editorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  editorClose: {
    color: COLORS.textSecondary,
    fontSize: 16,
  },
  editorTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '600',
  },
  editorSave: {
    color: COLORS.accent,
    fontSize: 16,
    fontWeight: '600',
  },
  editorInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    fontFamily: 'monospace',
    padding: 16,
    backgroundColor: COLORS.surface,
  },
});
