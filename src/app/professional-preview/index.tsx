import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  View,
} from 'react-native';
import { usePreviewIsDesktop } from '@/components/ProfessionalPreviewShell';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import { SYNTHETIC_PATIENTS } from '@/services/professionalPreviewFixtures';
import {
  calculateAge,
  formatTurkishDate,
  getInitials,
  isPlainTcknQuery,
  searchActiveSyntheticPatients,
  validateProfessionalPreviewSearchQuery,
} from '@/services/professionalPreviewService';
import type { SyntheticPatientRecord } from '@/types/professionalPreview';

export default function ProfessionalPreviewSearchScreen() {
  const isDesktop = usePreviewIsDesktop();
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [hasPendingInput, setHasPendingInput] = useState(true);

  const plainTcknSubmitted = useMemo(() => isPlainTcknQuery(submittedQuery), [submittedQuery]);
  const patients = useMemo(
    () => searchActiveSyntheticPatients(submittedQuery, SYNTHETIC_PATIENTS),
    [submittedQuery],
  );

  const handleQueryChange = (nextText: string) => {
    setQuery(nextText);
    setHasPendingInput(true);

    if (nextText.trim().length === 0) {
      setSubmittedQuery('');
      setValidationMessage(null);
      return;
    }

    const validation = validateProfessionalPreviewSearchQuery(nextText);
    if (!validation.valid && validation.reason === 'invalid-chars') {
      setValidationMessage(validation.message);
      return;
    }

    setValidationMessage(null);
  };

  const handleSubmitSearch = () => {
    Keyboard.dismiss();
    const validation = validateProfessionalPreviewSearchQuery(query);
    if (!validation.valid) {
      setValidationMessage(validation.message);
      setHasPendingInput(true);
      return;
    }

    setValidationMessage(null);
    setSubmittedQuery(validation.normalizedQuery);
    setHasPendingInput(validation.normalizedQuery.length === 0);
  };

  const handleClearSearch = () => {
    setQuery('');
    setSubmittedQuery('');
    setValidationMessage(null);
    setHasPendingInput(true);
    inputRef.current?.focus();
  };

  const handleSelectPatient = (patient: SyntheticPatientRecord) => {
    router.push({
      pathname: '/professional-preview/[patientId]',
      params: { patientId: patient.id },
    });
  };

  const showMobileSearchButton = !isDesktop && hasPendingInput;
  const showWarningBorder = validationMessage !== null || plainTcknSubmitted;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.container}>
        <View style={styles.headerBlock}>
          <Text style={styles.title}>Hasta Arama</Text>
          <Text style={styles.subtitle}>
            Planlanan salt okunur sağlık profesyoneli iş akışının önizlemesi. Yalnızca aktif örnek
            hasta kayıtları listelenir; benzer isimleri maskeli TCKN ve doğum tarihinden ayırt
            edebilirsiniz.
          </Text>
        </View>

        <View style={[styles.searchArea, isDesktop && styles.searchCardDesktop]}>
          <Text style={styles.searchLabel}>Hasta Ara</Text>

          <View style={styles.searchRow}>
            <View
              style={[
                styles.inputWrapper,
                isInputFocused && !showWarningBorder && styles.inputWrapperFocused,
                showWarningBorder && styles.inputWrapperWarning,
              ]}
            >
              <Ionicons
                name="search-outline"
                size={20}
                color={
                  showWarningBorder
                    ? Colors.warning
                    : isInputFocused
                      ? Colors.primary
                      : Colors.textSecondary
                }
              />
              <TextInput
                ref={inputRef}
                value={query}
                onChangeText={handleQueryChange}
                onSubmitEditing={handleSubmitSearch}
                onFocus={() => setIsInputFocused(true)}
                onBlur={() => setIsInputFocused(false)}
                placeholder="Ad, soyad veya maskeli TCKN (ör. 123******45)..."
                placeholderTextColor={Colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Örnek hasta arama kutusu"
                style={[styles.input, webNoOutlineStyle]}
              />
              {query.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Arama metnini temizle"
                  onPress={handleClearSearch}
                  style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
                >
                  <Ionicons name="close" size={20} color={Colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>

            {isDesktop ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hasta ara"
                onPress={handleSubmitSearch}
                style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}
              >
                <Text style={styles.searchButtonText}>Hasta Ara</Text>
              </Pressable>
            ) : null}
          </View>

          {validationMessage ? (
            <View accessibilityLiveRegion="polite" style={styles.inlineWarning}>
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={Colors.warning}
                style={styles.inlineWarningIcon}
              />
              <Text style={styles.inlineWarningText}>{validationMessage}</Text>
            </View>
          ) : null}

          {showMobileSearchButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hasta ara"
              onPress={handleSubmitSearch}
              style={({ pressed }) => [styles.mobileSearchButton, pressed && styles.pressed]}
            >
              <Ionicons name="search-outline" size={18} color={Colors.white} />
              <Text style={styles.searchButtonText}>Hasta Ara</Text>
            </Pressable>
          ) : null}

          <Text style={styles.helperText}>
            Örnek aramalar: &ldquo;Ahmet Yılmaz&rdquo; (aynı isimli 2 kayıt), &ldquo;Fatma
            Şahin&rdquo;, &ldquo;İbrahim&rdquo; veya &ldquo;123******45&rdquo;.
          </Text>
        </View>

        <View style={styles.resultsCard}>
          <View style={styles.resultsHeader}>
            <Text style={styles.resultsTitle}>
              {submittedQuery
                ? `Arama Sonuçları (${patients.length})`
                : `Aktif Örnek Hastalar (${patients.length})`}
            </Text>
            <View style={styles.activeOnlyTag}>
              <Text style={styles.activeOnlyTagText}>Yalnızca Aktif Kayıtlar</Text>
            </View>
          </View>

          {patients.length === 0 ? (
            <View accessibilityLiveRegion="polite" style={styles.emptyState}>
              <View style={styles.emptyIconBox}>
                <Ionicons
                  name={plainTcknSubmitted ? 'shield-outline' : 'search-outline'}
                  size={28}
                  color={plainTcknSubmitted ? Colors.warning : Colors.textSecondary}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {plainTcknSubmitted
                  ? 'Açık 11 haneli TCKN ile arama desteklenmez'
                  : 'Eşleşen aktif örnek hasta bulunamadı'}
              </Text>
              <Text style={styles.emptyDescription}>
                {plainTcknSubmitted
                  ? 'Bu önizlemede TCKN değerleri yalnızca maskeli biçimde (ör. 123******45) saklanır. Hasta adı, soyadı veya görünür maskeli TCKN ile arayabilirsiniz.'
                  : `“${submittedQuery}” için aktif bir örnek hasta kaydı bulunamadı. Pasif veya silinmiş örnek kayıtlar bilinçli olarak gösterilmez.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Aramayı Temizle"
                onPress={handleClearSearch}
                style={({ pressed }) => [styles.resetButton, pressed && styles.pressed]}
              >
                <Text style={styles.resetButtonText}>Aramayı Temizle</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.list}>
              {patients.map((patient) => {
                const age = calculateAge(patient.dateOfBirth);
                const ageDisplay = age !== null ? `${age} yaş` : 'Hesaplanamadı';
                return (
                  <Pressable
                    key={patient.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${patient.fullName} profilini görüntüle`}
                    onPress={() => handleSelectPatient(patient)}
                    style={({ pressed }) => [
                      styles.patientRow,
                      !isDesktop && styles.patientRowMobile,
                      pressed && styles.patientRowPressed,
                    ]}
                  >
                    <View style={styles.patientIdentity}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{getInitials(patient.fullName)}</Text>
                      </View>

                      <View style={styles.patientInfo}>
                        <View style={styles.nameRow}>
                          <Text style={styles.patientName}>{patient.fullName}</Text>
                          <View style={styles.statusBadge}>
                            <Text style={styles.statusBadgeText}>Aktif • Örnek Kayıt</Text>
                          </View>
                        </View>

                        <Text style={styles.metaLine}>
                          TCKN: {patient.maskedTckn} • Doğum:{' '}
                          {formatTurkishDate(patient.dateOfBirth)} ({ageDisplay}) • {patient.sex}
                        </Text>

                        <Text style={styles.countsLine}>
                          {patient.conditions.length} kronik hastalık • {patient.allergies.length}{' '}
                          alerji • {patient.currentMedications.length} güncel ilaç
                        </Text>
                      </View>
                    </View>

                    {isDesktop ? (
                      <View style={styles.viewAction}>
                        <Text style={styles.viewActionText}>Profili Görüntüle</Text>
                        <Ionicons name="chevron-forward" size={16} color={Colors.primary} />
                      </View>
                    ) : (
                      <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.noticeBox}>
          <Ionicons name="information-circle-outline" size={20} color={Colors.primary} />
          <Text style={styles.noticeText}>
            Bu bir demo önizlemedir; gerçek hasta verisi, canlı personel yetkilendirmesi, ilaç arama
            veya klinik değerlendirme araçları içermez.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const webNoOutlineStyle = Platform.select<TextStyle>({
  web: {
    outlineStyle: 'none',
    outlineWidth: 0,
    outlineColor: 'transparent',
  } as unknown as TextStyle,
});

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 32,
  },
  container: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    gap: 16,
  },
  headerBlock: {
    gap: 6,
  },
  title: {
    fontSize: FontSizes.xl,
    fontWeight: '700',
    color: Colors.text,
  },
  subtitle: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  searchArea: {
    gap: 12,
  },
  searchCardDesktop: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  searchLabel: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  inputWrapper: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 4,
  },
  inputWrapperFocused: {
    borderColor: Colors.primary,
  },
  inputWrapperWarning: {
    borderColor: Colors.warning,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    fontSize: FontSizes.sm,
    color: Colors.text,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  clearButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchButton: {
    minHeight: 48,
    minWidth: 112,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileSearchButton: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  searchButtonText: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.white,
  },
  inlineWarning: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Colors.warningSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inlineWarningIcon: {
    marginTop: 1,
  },
  inlineWarningText: {
    flex: 1,
    fontSize: FontSizes.sm,
    color: Colors.text,
    lineHeight: 19,
  },
  helperText: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  resultsCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  resultsTitle: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  activeOnlyTag: {
    backgroundColor: Colors.successSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  activeOnlyTagText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.success,
  },
  list: {
    gap: 10,
  },
  patientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    padding: 14,
    backgroundColor: Colors.surface,
  },
  patientRowMobile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  patientRowPressed: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
  },
  patientIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.primary,
  },
  patientInfo: {
    flex: 1,
    gap: 4,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  patientName: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  statusBadge: {
    backgroundColor: Colors.successSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.success,
  },
  metaLine: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  countsLine: {
    fontSize: FontSizes.xs,
    color: Colors.textMuted,
  },
  viewAction: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: Colors.primary,
    backgroundColor: Colors.surface,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  viewActionText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 10,
  },
  emptyIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  emptyDescription: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 480,
  },
  resetButton: {
    marginTop: 4,
    minHeight: 48,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 14,
  },
  noticeText: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: Colors.text,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.75,
  },
});
