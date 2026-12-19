import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { getSidebarWidth, useIsDesktop } from '@/components/AppShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import { ApiError } from '@/services/api';
import {
  getMedicationDetails,
  getSafeSourceUrl,
  isValidMedicationId,
  MedicationDetailsAbortedError,
  MedicationInvalidIdError,
  MedicationNotFoundError,
  type MedicationDetails,
  type VerificationStatus,
} from '@/services/medicationDetails';
import { type MedicationTagTone } from '@/services/medicationSearch';
import { toSearchableText } from '@/services/medicationSearchValidation';
import { ProductVerificationPanel } from '@/components/ProductVerificationPanel';
import { useAuth } from '@/contexts/AuthContext';
import { requestLimitedAllergyAssessment } from '@/services/allergyAssessment';
import {
  createInitialProductVerificationState,
  createProductVerificationController,
  getBoundAssessmentResult,
  type AccountContext,
  type ProductVerificationController,
  type ProductVerificationState,
} from '@/services/productVerificationWorkflow';

type DetailsState =
  | { status: 'loading' }
  | { status: 'invalidId'; message: string }
  | { status: 'notFound' }
  | { status: 'error'; message: string }
  | { status: 'success'; data: MedicationDetails };

type FetchResult =
  | { requestKey: string; status: 'invalidId'; message: string }
  | { requestKey: string; status: 'notFound' }
  | { requestKey: string; status: 'error'; message: string }
  | { requestKey: string; status: 'success'; data: MedicationDetails };

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const MAX_CONTENT_WIDTH = 960;
const TWO_COLUMN_BREAKPOINT = 960;
const HORIZONTAL_DOSAGE_MIN_INNER_WIDTH = 380;

function getMedicationIcon(form: string | null): 'pill' | 'bottle-tonic-outline' {
  if (!form) {
    return 'pill';
  }
  const normalized = toSearchableText(form);
  if (
    normalized.includes('surup') ||
    normalized.includes('suspansiyon') ||
    normalized.includes('cozelti') ||
    normalized.includes('toz') ||
    normalized.includes('aerosol')
  ) {
    return 'bottle-tonic-outline';
  }
  return 'pill';
}

function getTagColors(tone: MedicationTagTone): {
  background: string;
  text: string;
  icon: string;
} {
  if (tone === 'primary') {
    return {
      background: Colors.primarySoft,
      text: Colors.primary,
      icon: Colors.primary,
    };
  }
  if (tone === 'success') {
    return {
      background: Colors.successSoft,
      text: Colors.success,
      icon: Colors.success,
    };
  }
  return {
    background: Colors.background,
    text: Colors.text,
    icon: Colors.textSecondary,
  };
}

function getVerificationBadgeMeta(status: VerificationStatus): {
  label: string;
  description: string;
  background: string;
  border: string;
  text: string;
  icon: IoniconName;
} {
  if (status === 'verified') {
    return {
      label: 'Doğrulanmış',
      description: 'Bu kayıt resmi ilaç kaynakları ile doğrulanmıştır.',
      background: Colors.successSoft,
      border: Colors.success,
      text: Colors.success,
      icon: 'checkmark-circle-outline',
    };
  }
  if (status === 'unverified') {
    return {
      label: 'Doğrulanmamış',
      description: 'Bu bilgi sistemde mevcuttur ancak henüz resmi prospektüs ile doğrulanmamıştır.',
      background: Colors.warningSoft,
      border: Colors.warning,
      text: Colors.warning,
      icon: 'alert-circle-outline',
    };
  }
  return {
    label: 'Bilgi Mevcut Değil',
    description: 'Bu kayıt için doğrulama veya kaynak bilgisi sistemde yer almamaktadır.',
    background: Colors.background,
    border: Colors.border,
    text: Colors.textSecondary,
    icon: 'help-circle-outline',
  };
}

interface MissingFieldNoticeProps {
  text?: string;
}

function MissingFieldNotice({ text = 'Bilgi sistemde mevcut değil' }: MissingFieldNoticeProps) {
  return (
    <View style={styles.missingFieldPill}>
      <Ionicons name="help-circle-outline" size={15} color={Colors.textSecondary} />
      <Text style={styles.missingFieldText}>{text}</Text>
    </View>
  );
}

interface FieldVerificationBadgeProps {
  status: VerificationStatus;
  labelPrefix?: string;
  accessibilityPrefix: string;
}

function FieldVerificationBadge({
  status,
  labelPrefix,
  accessibilityPrefix,
}: FieldVerificationBadgeProps) {
  const meta = getVerificationBadgeMeta(status);
  const displayLabel = labelPrefix ? `${labelPrefix}: ${meta.label}` : meta.label;

  return (
    <View
      accessible
      accessibilityLabel={`${accessibilityPrefix} doğrulama durumu: ${meta.label}`}
      style={[
        styles.fieldStatusBadge,
        {
          backgroundColor: meta.background,
          borderColor: meta.border,
        },
      ]}
    >
      <Ionicons name={meta.icon} size={12} color={meta.text} />
      <Text style={[styles.fieldStatusText, { color: meta.text }]}>{displayLabel}</Text>
    </View>
  );
}

export default function MedicationDetailsScreen() {
  const isDesktop = useIsDesktop();
  const { width } = useWindowDimensions();
  const isTwoColumnGrid = isDesktop && width >= TWO_COLUMN_BREAKPOINT;

  const sidebarWidth = isDesktop ? getSidebarWidth(width) : 0;
  const availableContentWidth = Math.min(MAX_CONTENT_WIDTH, Math.max(0, width - sidebarWidth - 40));
  const cardInnerWidth = isTwoColumnGrid
    ? (availableContentWidth - 16) / 2 - 36
    : availableContentWidth - 36;
  const isDosageHorizontal = cardInnerWidth >= HORIZONTAL_DOSAGE_MIN_INNER_WIDTH;

  const params = useLocalSearchParams<{ id?: string | string[]; q?: string | string[] }>();
  const medicationId = Array.isArray(params.id) ? (params.id[0] ?? '') : (params.id ?? '');
  const trimmedId = medicationId.trim();
  const rawSearchQuery = Array.isArray(params.q) ? (params.q[0] ?? '') : (params.q ?? '');
  const trimmedSearchQuery = rawSearchQuery.trim();
  const searchBackHref = useMemo<Href>(
    () =>
      trimmedSearchQuery
        ? { pathname: '/medication-search', params: { q: trimmedSearchQuery } }
        : '/medication-search',
    [trimmedSearchQuery],
  );

  const [retryCount, setRetryCount] = useState(0);
  const [fetchResult, setFetchResult] = useState<FetchResult | null>(null);
  const requestKey = `${trimmedId}:${retryCount}`;

  const hasValidId = isValidMedicationId(trimmedId);

  useEffect(() => {
    if (!hasValidId) {
      return;
    }

    const controller = new AbortController();

    getMedicationDetails(trimmedId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setFetchResult({ requestKey, status: 'success', data });
        }
      })
      .catch((error: unknown) => {
        if (error instanceof MedicationDetailsAbortedError || controller.signal.aborted) {
          return;
        }

        if (error instanceof MedicationInvalidIdError) {
          setFetchResult({ requestKey, status: 'invalidId', message: error.userMessage });
          return;
        }

        if (error instanceof MedicationNotFoundError) {
          setFetchResult({ requestKey, status: 'notFound' });
          return;
        }

        const message =
          error instanceof ApiError
            ? error.userMessage
            : 'İlaç detayları yüklenirken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';

        setFetchResult({ requestKey, status: 'error', message });
      });

    return () => {
      controller.abort();
    };
  }, [hasValidId, trimmedId, requestKey]);

  const state: DetailsState = !hasValidId
    ? {
        status: 'invalidId',
        message: 'Geçersiz ilaç kimliği. Lütfen ilaç arama ekranından geçerli bir ilaç seçin.',
      }
    : fetchResult && fetchResult.requestKey === requestKey
      ? fetchResult
      : { status: 'loading' };

  const { session, sessionId, signOut, updateTcknRegistered } = useAuth();
  const activeAccountId = session?.patient.userId ?? null;
  const activeAccount = useMemo<AccountContext | null>(
    () => (activeAccountId ? { accountId: activeAccountId, sessionId } : null),
    [activeAccountId, sessionId],
  );

  const readyMedicationId =
    state.status === 'success' && state.data.id === trimmedId ? state.data.id : null;

  const verificationControllerRef = useRef<ProductVerificationController | null>(null);
  const [verificationState, setVerificationState] = useState<ProductVerificationState>(() =>
    createInitialProductVerificationState(activeAccount),
  );

  useEffect(() => {
    if (verificationState.phase === 'error' && verificationState.error?.code === 'TCKN_REQUIRED') {
      updateTcknRegistered(false);
    }
  }, [verificationState.phase, verificationState.error?.code, updateTcknRegistered]);

  useEffect(() => {
    const controller = createProductVerificationController({
      requestAssessment: requestLimitedAllergyAssessment,
      onStateChange: setVerificationState,
    });
    verificationControllerRef.current = controller;

    return () => {
      controller.dispose();
      if (verificationControllerRef.current === controller) {
        verificationControllerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const controller = verificationControllerRef.current;
    if (!controller) {
      return;
    }

    const account = activeAccountId ? { accountId: activeAccountId, sessionId } : null;
    controller.syncAccount(account);

    if (account && readyMedicationId) {
      controller.selectProduct(readyMedicationId, account);
    } else {
      controller.cancel();
    }
  }, [activeAccountId, sessionId, readyMedicationId]);

  const boundAssessmentResult = useMemo(
    () => getBoundAssessmentResult(verificationState, activeAccount, readyMedicationId),
    [verificationState, activeAccount, readyMedicationId],
  );

  const handleBackToSearch = useCallback(() => {
    verificationControllerRef.current?.cancel();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(searchBackHref);
    }
  }, [searchBackHref]);

  const handleConfirmMedication = useCallback(() => {
    void verificationControllerRef.current?.confirm();
  }, []);

  const handleRejectMedication = useCallback(() => {
    verificationControllerRef.current?.reject();
  }, []);

  const handleReturnToConfirmation = useCallback(() => {
    if (!readyMedicationId || !activeAccount) {
      return;
    }
    verificationControllerRef.current?.selectProduct(readyMedicationId, activeAccount);
  }, [readyMedicationId, activeAccount]);

  const handleRetryAssessment = useCallback(() => {
    void verificationControllerRef.current?.retry();
  }, []);

  const handleReauthenticate = useCallback(() => {
    verificationControllerRef.current?.cancel();
    void signOut();
  }, [signOut]);

  const handleGoToHealthProfile = useCallback(() => {
    verificationControllerRef.current?.cancel();
    router.push('/health-profile');
  }, []);

  const renderHeader = () => {
    if (isDesktop) {
      return (
        <View style={styles.desktopHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Arama sonuçlarına dön"
            onPress={handleBackToSearch}
            style={({ pressed }) => [styles.desktopBackLink, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={16} color={Colors.primary} />
            <Text style={styles.desktopBackLinkText}>Arama Sonuçlarına Dön</Text>
          </Pressable>
          <Text style={styles.desktopPageTitle}>İlaç Detayları</Text>
        </View>
      );
    }

    return (
      <ScreenHeader
        title="İlaç Detayları"
        showBack
        backFallback={searchBackHref}
        hideBackOnDesktop
      />
    );
  };

  const renderDetailsContent = (medication: MedicationDetails) => {
    const verificationMeta = getVerificationBadgeMeta(medication.verificationStatus);
    const iconName = getMedicationIcon(medication.pharmaceuticalForm);

    const renderDosageField = (label: string, value: string | null) => (
      <View style={[styles.dosageCell, isDosageHorizontal && styles.dosageCellHorizontal]}>
        <Text style={styles.dosageLabel}>{label}</Text>
        {value ? (
          <Text style={styles.dosageValue}>{value}</Text>
        ) : (
          <Text style={styles.dosageMissingValue}>Sistemde mevcut değil</Text>
        )}
      </View>
    );

    const renderBulletCardContent = (items: string[] | null, emptyText: string) => {
      if (!items || items.length === 0) {
        return <MissingFieldNotice text={emptyText} />;
      }
      return (
        <View style={styles.bulletList}>
          {items.map((entry, index) => (
            <View key={`${entry}-${index}`} style={styles.bulletRow}>
              <View style={styles.bulletDot} />
              <Text style={styles.bulletText}>{entry}</Text>
            </View>
          ))}
        </View>
      );
    };

    const overviewCard = (
      <View style={[styles.sectionCard, isTwoColumnGrid && styles.gridCard]}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.sectionIconBox}>
            <Ionicons name="document-text-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.sectionTitle}>Ne İçin Kullanılır?</Text>
        </View>
        {medication.overview ? (
          <Text style={styles.bodyText}>{medication.overview}</Text>
        ) : (
          <MissingFieldNotice text="Genel kullanım özeti sistemde mevcut değil" />
        )}
      </View>
    );

    const dosageAndFormCard = (
      <View style={[styles.sectionCard, isTwoColumnGrid && styles.gridCard]}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.sectionIconBox}>
            <MaterialCommunityIcons name={iconName} size={18} color={Colors.primary} />
          </View>
          <Text style={styles.sectionTitle}>Form, Uygulama Yolu ve Dozaj</Text>
        </View>

        <View style={styles.metaGrid}>
          <View style={styles.metaCell}>
            <View style={styles.metaCellHeader}>
              <Text style={styles.dosageLabel}>Farmasötik Form</Text>
              <FieldVerificationBadge
                status={medication.fieldVerification.pharmaceuticalForm}
                accessibilityPrefix="Farmasötik form"
              />
            </View>
            {medication.pharmaceuticalForm ? (
              <Text style={styles.dosageValue}>{medication.pharmaceuticalForm}</Text>
            ) : (
              <Text style={styles.dosageMissingValue}>Sistemde mevcut değil</Text>
            )}
          </View>
          <View style={styles.metaCell}>
            <View style={styles.metaCellHeader}>
              <Text style={styles.dosageLabel}>Uygulama Yolu</Text>
              <FieldVerificationBadge
                status={medication.fieldVerification.routeOfAdministration}
                accessibilityPrefix="Uygulama yolu"
              />
            </View>
            {medication.routeOfAdministration ? (
              <Text style={styles.dosageValue}>{medication.routeOfAdministration}</Text>
            ) : (
              <Text style={styles.dosageMissingValue}>Sistemde mevcut değil</Text>
            )}
          </View>
        </View>

        <View style={styles.divider} />

        {medication.dosage ? (
          <View style={[styles.dosageRow, isDosageHorizontal && styles.dosageRowHorizontal]}>
            {renderDosageField('Yaygın Doz', medication.dosage.commonDose)}
            {renderDosageField('Kullanım Sıklığı', medication.dosage.frequency)}
            {renderDosageField('Günlük Maks. Doz', medication.dosage.maxDailyDose)}
          </View>
        ) : (
          <MissingFieldNotice text="Dozaj bilgisi sistemde mevcut değil" />
        )}
      </View>
    );

    const sideEffectsCard = (
      <View style={[styles.sectionCard, isTwoColumnGrid && styles.gridCard]}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.sectionIconBox}>
            <Ionicons name="information-circle-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.sectionTitle}>Sık Görülen Yan Etkiler</Text>
        </View>
        {renderBulletCardContent(
          medication.commonSideEffects,
          'Yan etki bilgisi sistemde mevcut değil',
        )}
      </View>
    );

    const precautionsCard = (
      <View style={[styles.sectionCard, isTwoColumnGrid && styles.gridCard]}>
        <View style={styles.sectionTitleRow}>
          <View style={[styles.sectionIconBox, styles.warningIconBox]}>
            <Ionicons name="warning-outline" size={18} color={Colors.warning} />
          </View>
          <Text style={styles.sectionTitle}>Uyarılar ve Önlemler</Text>
        </View>
        {renderBulletCardContent(
          medication.precautions,
          'Uyarı ve önlem bilgisi sistemde mevcut değil',
        )}
      </View>
    );

    return (
      <View style={styles.detailsStack}>
        {/* Hero Card (Right 35% slot reserved for future "+ İlaçlarıma Ekle" button on desktop >= 768px) */}
        <View style={[styles.heroCard, isTwoColumnGrid && styles.heroCardDesktop]}>
          <View style={[styles.heroTopRow, isDesktop && styles.heroTopRowDesktop]}>
            <View style={[styles.heroIdentity, isDesktop && styles.heroIdentityDesktop]}>
              <View style={[styles.heroIconBox, isTwoColumnGrid && styles.heroIconBoxDesktop]}>
                <MaterialCommunityIcons
                  name={iconName}
                  size={isTwoColumnGrid ? 32 : 26}
                  color={Colors.primary}
                />
              </View>

              <View style={styles.heroTitleGroup}>
                <View style={styles.heroTitleRow}>
                  <Text style={[styles.heroTitle, isDesktop && styles.heroTitleDesktop]}>
                    {medication.name}
                  </Text>
                  <FieldVerificationBadge
                    status={medication.fieldVerification.name}
                    labelPrefix="İlaç Adı"
                    accessibilityPrefix="İlaç adı"
                  />
                </View>

                {medication.activeIngredients.length === 0 ? (
                  <MissingFieldNotice text="Etken madde bilgisi sistemde mevcut değil" />
                ) : (
                  <View style={styles.ingredientsSection}>
                    <Text style={styles.ingredientPrefix}>
                      {medication.activeIngredients.length > 1 ? 'Etken Maddeler' : 'Etken Madde'}
                    </Text>
                    <View style={styles.ingredientsList}>
                      {medication.activeIngredients.map((ingredient, index) => {
                        const strength = ingredient.strength?.trim();
                        return (
                          <View key={`${ingredient.name}-${index}`} style={styles.ingredientChip}>
                            <Text style={styles.ingredientChipText}>
                              <Text style={styles.ingredientName}>{ingredient.name}</Text>
                              {strength ? (
                                <Text style={styles.ingredientStrength}>{` (${strength})`}</Text>
                              ) : null}
                            </Text>
                            <FieldVerificationBadge
                              status={ingredient.verificationStatus}
                              accessibilityPrefix={`Etken madde ${ingredient.name}`}
                            />
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View style={styles.badgeWrapRow}>
                  <View
                    style={[
                      styles.verificationPill,
                      {
                        backgroundColor: verificationMeta.background,
                        borderColor: verificationMeta.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={verificationMeta.icon}
                      size={15}
                      color={verificationMeta.text}
                    />
                    <Text style={[styles.verificationPillText, { color: verificationMeta.text }]}>
                      Genel Kayıt: {verificationMeta.label}
                    </Text>
                  </View>

                  {medication.tags.map((tag, index) => {
                    const palette = getTagColors(tag.tone);
                    return (
                      <View
                        key={`${tag.label}-${index}`}
                        style={[styles.tagPill, { backgroundColor: palette.background }]}
                      >
                        <MaterialCommunityIcons name={tag.icon} size={14} color={palette.icon} />
                        <Text style={[styles.tagPillText, { color: palette.text }]}>
                          {tag.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>

            {isDesktop && <View style={styles.heroActionSlot} />}
          </View>

          {medication.verificationStatus !== 'verified' && (
            <View
              style={[
                styles.statusNoticeBanner,
                medication.verificationStatus === 'unverified'
                  ? styles.unverifiedNoticeBanner
                  : styles.missingNoticeBanner,
              ]}
            >
              <Ionicons
                name={verificationMeta.icon}
                size={18}
                color={verificationMeta.text}
                style={styles.statusNoticeIcon}
              />
              <Text style={styles.statusNoticeText}>{verificationMeta.description}</Text>
            </View>
          )}
        </View>

        <ProductVerificationPanel
          medication={medication}
          workflowState={verificationState}
          boundResult={boundAssessmentResult}
          isDesktop={isDesktop}
          onConfirm={handleConfirmMedication}
          onReject={handleRejectMedication}
          onCancelAssessment={handleReturnToConfirmation}
          onReturnToConfirmation={handleReturnToConfirmation}
          onRetry={handleRetryAssessment}
          onSelectAlternative={handleBackToSearch}
          onReauthenticate={handleReauthenticate}
          onGoToHealthProfile={handleGoToHealthProfile}
        />

        {/* Core Modules (Web: 2-column grid matching Figma; Row 3 reserved for future Interactions & Equivalents issues) */}
        {isTwoColumnGrid ? (
          <>
            <View style={styles.desktopGridRow}>
              {overviewCard}
              {dosageAndFormCard}
            </View>
            <View style={styles.desktopGridRow}>
              {sideEffectsCard}
              {precautionsCard}
            </View>
          </>
        ) : (
          <>
            {overviewCard}
            {dosageAndFormCard}
            {sideEffectsCard}
            {precautionsCard}
          </>
        )}

        {/* Source References & Verification */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.sectionIconBox}>
              <Ionicons name="shield-checkmark-outline" size={18} color={Colors.primary} />
            </View>
            <Text style={styles.sectionTitle}>Kaynak Referansları ve Doğrulama</Text>
          </View>

          {medication.sources.some((source) => source.verificationStatus === 'unverified') && (
            <Text style={styles.sourceHelperText}>
              Kaynak belgelerin doğrulama durumu, ilaç kaydı ve alan doğrulamalarından ayrı
              değerlendirilir.
            </Text>
          )}

          {medication.sources.length > 0 ? (
            <View style={styles.sourcesList}>
              {medication.sources.map((source) => {
                const sourceMeta = getVerificationBadgeMeta(source.verificationStatus);
                const safeUrl = getSafeSourceUrl(source.url);
                const metaText = [
                  source.publisher,
                  source.documentType,
                  source.referenceCode,
                  source.lastUpdated ? `Güncelleme: ${source.lastUpdated}` : undefined,
                ]
                  .filter(Boolean)
                  .join(' • ');

                return (
                  <View key={source.id} style={styles.sourceItem}>
                    <View style={styles.sourceItemMain}>
                      <Text style={styles.sourceTitle}>{source.title}</Text>
                      {metaText.length > 0 && <Text style={styles.sourceMetaText}>{metaText}</Text>}
                      {safeUrl && (
                        <Pressable
                          accessibilityRole="link"
                          accessibilityLabel={`${source.title} kaynağını aç`}
                          hitSlop={8}
                          onPress={() => {
                            Linking.openURL(safeUrl).catch(() => {});
                          }}
                          style={({ pressed }) => [
                            styles.sourceLinkButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons name="open-outline" size={14} color={Colors.primary} />
                          <Text style={styles.sourceLinkText}>Kaynağı Aç</Text>
                        </Pressable>
                      )}
                    </View>
                    <View
                      style={[styles.sourceStatusChip, { backgroundColor: sourceMeta.background }]}
                    >
                      <Ionicons name={sourceMeta.icon} size={14} color={sourceMeta.text} />
                      <Text style={[styles.sourceStatusText, { color: sourceMeta.text }]}>
                        Belge: {sourceMeta.label}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : (
            <MissingFieldNotice text="Bu ilaç için kayıtlı kaynak referansı sistemde mevcut değil" />
          )}
        </View>
      </View>
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        {renderHeader()}

        {state.status === 'loading' && (
          <View accessibilityLiveRegion="polite" style={styles.stateCard}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.stateTitle}>İlaç detayları yükleniyor...</Text>
            <Text style={styles.stateDescription}>
              Seçilen ilaca ait etken madde, form ve kaynak bilgileri getiriliyor.
            </Text>
          </View>
        )}

        {state.status === 'invalidId' && (
          <View accessibilityLiveRegion="polite" style={styles.stateCard}>
            <View style={[styles.stateIconBox, styles.warningIconBox]}>
              <Ionicons name="alert-circle-outline" size={26} color={Colors.warning} />
            </View>
            <Text style={styles.stateTitle}>Geçersiz ilaç bağlantısı</Text>
            <Text style={styles.stateDescription}>{state.message}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Arama sonuçlarına dön"
              onPress={handleBackToSearch}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>Arama Sonuçlarına Dön</Text>
            </Pressable>
          </View>
        )}

        {state.status === 'notFound' && (
          <View accessibilityLiveRegion="polite" style={styles.stateCard}>
            <View style={styles.stateIconBox}>
              <Ionicons name="information-circle-outline" size={26} color={Colors.primary} />
            </View>
            <Text style={styles.stateTitle}>İlaç kaydı bulunamadı</Text>
            <Text style={styles.stateDescription}>
              Aradığınız ilaç kaydı sistemde bulunamadı veya bağlantı geçersiz. İlaç arama ekranına
              dönerek yeni bir arama yapabilirsiniz.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Arama sonuçlarına dön"
              onPress={handleBackToSearch}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>Arama Sonuçlarına Dön</Text>
            </Pressable>
          </View>
        )}

        {state.status === 'error' && (
          <View accessibilityLiveRegion="polite" style={styles.stateCard}>
            <View style={[styles.stateIconBox, styles.errorIconBox]}>
              <Ionicons name="cloud-offline-outline" size={26} color={Colors.danger} />
            </View>
            <Text style={styles.errorTitle}>İlaç detayları yüklenemedi</Text>
            <View style={styles.errorMessageBox}>
              <Text style={styles.errorMessageText}>{state.message}</Text>
            </View>
            <View style={styles.errorActionsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="İlaç detaylarını tekrar yükle"
                onPress={() => setRetryCount((count) => count + 1)}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              >
                <Ionicons name="refresh-outline" size={18} color={Colors.white} />
                <Text style={styles.primaryButtonText}>Tekrar Dene</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Arama sonuçlarına dön"
                onPress={handleBackToSearch}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>Aramaya Dön</Text>
              </Pressable>
            </View>
          </View>
        )}

        {state.status === 'success' && renderDetailsContent(state.data)}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 20,
    paddingBottom: 32,
  },
  container: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    gap: 16,
  },
  desktopHeader: {
    gap: 8,
    marginBottom: 4,
  },
  desktopBackLink: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  desktopBackLinkText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  desktopPageTitle: {
    fontSize: FontSizes.xl,
    fontWeight: '700',
    color: Colors.text,
  },
  detailsStack: {
    gap: 16,
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 18,
    gap: 14,
  },
  heroCardDesktop: {
    padding: 22,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  heroTopRowDesktop: {
    alignItems: 'center',
  },
  heroIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  heroIdentityDesktop: {
    flex: 65,
  },
  heroActionSlot: {
    flex: 35,
    minWidth: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  heroIconBox: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  heroIconBoxDesktop: {
    width: 68,
    height: 68,
    borderRadius: 16,
  },
  heroTitleGroup: {
    flex: 1,
    minWidth: 0,
    gap: 10,
  },
  heroTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  heroTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
    flexShrink: 1,
  },
  heroTitleDesktop: {
    fontSize: FontSizes.xl,
    color: Colors.primary,
  },
  ingredientsSection: {
    gap: 6,
  },
  ingredientPrefix: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  ingredientsList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ingredientChip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  ingredientChipText: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    flexShrink: 1,
  },
  ingredientName: {
    fontWeight: '600',
    color: Colors.text,
  },
  ingredientStrength: {
    fontWeight: '600',
    color: Colors.primary,
  },
  fieldStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  fieldStatusText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
  },
  badgeWrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  verificationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  verificationPillText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  tagPillText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
  },
  statusNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  unverifiedNoticeBanner: {
    backgroundColor: Colors.warningSoft,
    borderColor: Colors.warning,
  },
  missingNoticeBanner: {
    backgroundColor: Colors.background,
    borderColor: Colors.border,
  },
  statusNoticeIcon: {
    marginTop: 1,
  },
  statusNoticeText: {
    flex: 1,
    fontSize: FontSizes.sm,
    color: Colors.text,
    lineHeight: 20,
  },
  desktopGridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 16,
  },
  sectionCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  gridCard: {
    flex: 1,
    minWidth: 0,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningIconBox: {
    backgroundColor: Colors.warningSoft,
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
    flexShrink: 1,
  },
  bodyText: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 21,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  metaCell: {
    flexGrow: 1,
    flexBasis: 160,
    minWidth: 0,
    backgroundColor: Colors.background,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  metaCellHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  dosageRow: {
    flexDirection: 'column',
    gap: 10,
  },
  dosageRowHorizontal: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },
  dosageCell: {
    backgroundColor: Colors.background,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  dosageCellHorizontal: {
    flex: 1,
    minWidth: 0,
  },
  dosageLabel: {
    fontSize: FontSizes.xs,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  dosageValue: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
    lineHeight: 20,
  },
  dosageMissingValue: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    fontStyle: 'italic',
  },
  bulletList: {
    gap: 8,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.primary,
    marginTop: 7,
  },
  bulletText: {
    flex: 1,
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  missingFieldPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  missingFieldText: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
  },
  sourceHelperText: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  sourcesList: {
    gap: 10,
  },
  sourceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
  },
  sourceItemMain: {
    flex: 1,
    minWidth: 180,
    gap: 4,
  },
  sourceTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
  },
  sourceMetaText: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  sourceLinkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 2,
  },
  sourceLinkText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.primary,
  },
  sourceStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  sourceStatusText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
  },
  stateCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  stateIconBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorIconBox: {
    backgroundColor: Colors.dangerSoft,
  },
  stateTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '600',
    color: Colors.text,
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '600',
    color: Colors.danger,
    textAlign: 'center',
  },
  errorMessageBox: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: Colors.dangerSoft,
    borderRadius: 12,
    padding: 12,
  },
  errorMessageText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    textAlign: 'center',
    lineHeight: 20,
  },
  stateDescription: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 520,
  },
  errorActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 4,
  },
  primaryButton: {
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.white,
  },
  secondaryButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  pressed: {
    opacity: 0.75,
  },
});
