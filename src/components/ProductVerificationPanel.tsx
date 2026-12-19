import { type ComponentProps, useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import {
  buildProductVerificationSummary,
  type ProductVerificationSummary,
} from '@/services/allergyAssessmentContract';
import { type BoundAllergyAssessmentResult } from '@/services/allergyAssessment';
import {
  getSafeSourceUrl,
  type MedicationDetails,
  type VerificationStatus,
} from '@/services/medicationDetailsContract';
import {
  buildAssessmentResultViewModel,
  getOverallRecordGapNotice,
  getVerificationErrorActionPlan,
  shouldShowVerificationWarningBanner,
  type OutcomeVisualTone,
} from '@/services/productVerificationPresentation';
import { type ProductVerificationState } from '@/services/productVerificationWorkflow';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface ProductVerificationPanelProps {
  medication: MedicationDetails;
  workflowState: ProductVerificationState;
  boundResult: BoundAllergyAssessmentResult | null;
  isDesktop: boolean;
  onConfirm: () => void;
  onReject: () => void;
  onCancelAssessment: () => void;
  onReturnToConfirmation: () => void;
  onRetry: () => void;
  onSelectAlternative: () => void;
  onReauthenticate: () => void;
  onGoToHealthProfile: () => void;
}

function getStatusPillMeta(status: VerificationStatus): {
  label: string;
  background: string;
  border: string;
  text: string;
  icon: IoniconName;
} {
  if (status === 'verified') {
    return {
      label: 'Doğrulanmış',
      background: Colors.successSoft,
      border: Colors.success,
      text: Colors.success,
      icon: 'checkmark-circle-outline',
    };
  }
  if (status === 'unverified') {
    return {
      label: 'Doğrulanmamış',
      background: Colors.warningSoft,
      border: Colors.warning,
      text: Colors.warning,
      icon: 'alert-circle-outline',
    };
  }
  return {
    label: 'Bilgi Mevcut Değil',
    background: Colors.background,
    border: Colors.border,
    text: Colors.textSecondary,
    icon: 'help-circle-outline',
  };
}

function getOutcomeToneColors(tone: OutcomeVisualTone): {
  background: string;
  border: string;
  accent: string;
  badgeBackground: string;
} {
  if (tone === 'danger') {
    return {
      background: Colors.dangerSoft,
      border: Colors.danger,
      accent: Colors.danger,
      badgeBackground: Colors.white,
    };
  }
  if (tone === 'warning') {
    return {
      background: Colors.warningSoft,
      border: Colors.warning,
      accent: Colors.warning,
      badgeBackground: Colors.white,
    };
  }
  return {
    background: Colors.primarySoft,
    border: Colors.primary,
    accent: Colors.primary,
    badgeBackground: Colors.white,
  };
}

function StatusChip({
  status,
  accessibilityPrefix,
}: {
  status: VerificationStatus;
  accessibilityPrefix: string;
}) {
  const meta = getStatusPillMeta(status);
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
      <Text style={[styles.fieldStatusText, { color: meta.text }]}>{meta.label}</Text>
    </View>
  );
}

function SummaryFieldRow({
  label,
  value,
  status,
  isDesktop,
  missingText = 'Sistemde mevcut değil',
}: {
  label: string;
  value: string | null;
  status: VerificationStatus;
  isDesktop: boolean;
  missingText?: string;
}) {
  return (
    <View style={[styles.fieldCard, isDesktop && styles.fieldCardDesktop]}>
      <View style={styles.fieldHeaderRow}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <StatusChip status={status} accessibilityPrefix={label} />
      </View>
      <Text style={value ? styles.fieldValue : styles.fieldMissingValue}>
        {value ?? missingText}
      </Text>
    </View>
  );
}

function PendingConfirmationView({
  summary,
  isDesktop,
  onConfirm,
  onReject,
  onSelectAlternative,
}: {
  summary: ProductVerificationSummary;
  isDesktop: boolean;
  onConfirm: () => void;
  onReject: () => void;
  onSelectAlternative: () => void;
}) {
  const showWarningBanner = shouldShowVerificationWarningBanner(summary);
  const overallRecordNotice = getOverallRecordGapNotice(summary);

  return (
    <View style={styles.sectionBody}>
      <Text style={styles.leadText}>
        Kişisel alerji kontrolü başlatılmadan önce elinizdeki veya aradığınız ilacın aşağıdaki
        kimlik bilgilerini doğrulayın. Onay vermeden değerlendirme yapılmaz.
      </Text>

      {showWarningBanner && (
        <View style={[styles.statusNoticeBanner, styles.unverifiedNoticeBanner]}>
          <Ionicons
            name="alert-circle-outline"
            size={18}
            color={Colors.warning}
            style={styles.statusNoticeIcon}
          />
          <View style={styles.bannerContent}>
            <Text style={styles.warningTitle}>
              Onay öncesi dikkat edilmesi gereken eksik veya doğrulanmamış bilgiler var
            </Text>
            <View style={styles.bulletList}>
              {overallRecordNotice && (
                <Text style={styles.statusNoticeText}>• {overallRecordNotice}</Text>
              )}
              {summary.gaps.map((gap, index) => (
                <Text key={`${gap.field}-${gap.kind}-${index}`} style={styles.statusNoticeText}>
                  • {gap.message}
                </Text>
              ))}
            </View>
          </View>
        </View>
      )}

      <View style={[styles.fieldsGrid, isDesktop && styles.fieldsGridDesktop]}>
        <SummaryFieldRow
          label="İlaç Adı"
          value={summary.name.length > 0 ? summary.name : null}
          status={summary.nameVerificationStatus}
          isDesktop={isDesktop}
        />

        <SummaryFieldRow
          label="Farmasötik Form"
          value={summary.pharmaceuticalForm}
          status={summary.pharmaceuticalFormVerificationStatus}
          isDesktop={isDesktop}
        />

        <SummaryFieldRow
          label="Uygulama Yolu"
          value={summary.routeOfAdministration}
          status={summary.routeOfAdministrationVerificationStatus}
          isDesktop={isDesktop}
        />
      </View>

      <View style={styles.fieldCard}>
        <View style={styles.fieldHeaderRow}>
          <Text style={styles.fieldLabel}>Etken Maddeler ve Doz / Güç</Text>
          {summary.activeIngredients.length === 0 ? (
            <StatusChip status="missing" accessibilityPrefix="Etken maddeler" />
          ) : summary.strengthSummary.status !== 'complete' ? (
            <StatusChip status="missing" accessibilityPrefix="Doz ve güç bilgisi" />
          ) : null}
        </View>

        {summary.activeIngredients.length === 0 ? (
          <View style={styles.missingFieldPill}>
            <Ionicons name="help-circle-outline" size={15} color={Colors.textSecondary} />
            <Text style={styles.missingFieldText}>
              Etken madde ve doz/güç bilgisi sistemde mevcut değil
            </Text>
          </View>
        ) : (
          <View style={styles.ingredientsList}>
            {summary.activeIngredients.map((ingredient, index) => (
              <View
                key={`${ingredient.name}-${index}`}
                style={[styles.ingredientRow, index > 0 && styles.ingredientRowDivider]}
              >
                <View style={styles.ingredientTextGroup}>
                  <Text style={styles.ingredientName}>{ingredient.name}</Text>
                  <Text
                    style={
                      ingredient.strength !== null
                        ? styles.ingredientStrength
                        : styles.ingredientMissingStrength
                    }
                  >
                    {ingredient.strength !== null
                      ? `Doz/Güç: ${ingredient.strength}`
                      : 'Doz/Güç: Sistemde mevcut değil'}
                  </Text>
                </View>
                <StatusChip
                  status={ingredient.verificationStatus}
                  accessibilityPrefix={`${ingredient.name} etken maddesi`}
                />
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={[styles.actionsRow, isDesktop && styles.actionsRowDesktop]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bu ilacı onayla ve sınırlı alerji kontrolü yap"
          onPress={onConfirm}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="shield-checkmark-outline" size={18} color={Colors.white} />
          <Text style={styles.primaryButtonText}>Bu İlacı Onayla ve Alerji Kontrolü Yap</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bu ilaç değil, reddet"
          onPress={onReject}
          style={({ pressed }) => [styles.dangerSecondaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="close-circle-outline" size={16} color={Colors.danger} />
          <Text style={styles.dangerSecondaryButtonText}>Bu İlaç Değil</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Başka ilaç seç"
          onPress={onSelectAlternative}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="search-outline" size={16} color={Colors.primary} />
          <Text style={styles.secondaryButtonText}>Başka İlaç Seç</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ProductVerificationPanel({
  medication,
  workflowState,
  boundResult,
  isDesktop,
  onConfirm,
  onReject,
  onCancelAssessment,
  onReturnToConfirmation,
  onRetry,
  onSelectAlternative,
  onReauthenticate,
  onGoToHealthProfile,
}: ProductVerificationPanelProps) {
  const summary = useMemo(() => buildProductVerificationSummary(medication), [medication]);

  // Fail-closed guards: never render panel for idle, mismatched medication, or missing payload.
  if (workflowState.phase === 'idle' || workflowState.productId !== medication.id) {
    return null;
  }
  if (workflowState.phase === 'result' && boundResult === null) {
    return null;
  }
  if (workflowState.phase === 'error' && workflowState.error === null) {
    return null;
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.panelHeader}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.sectionIconBox}>
            <Ionicons name="shield-checkmark-outline" size={18} color={Colors.primary} />
          </View>
          <View style={styles.panelHeadingText}>
            <Text style={styles.sectionTitle}>İlaç Doğrulama ve Sınırlı Alerji Kontrolü</Text>
            <Text style={styles.panelSubtitle}>
              Kayıtlı alerji profiliniz yalnızca onayladığınız bu ilaçla karşılaştırılır
            </Text>
          </View>
        </View>
      </View>

      {workflowState.phase === 'pending_confirmation' && (
        <PendingConfirmationView
          summary={summary}
          isDesktop={isDesktop}
          onConfirm={onConfirm}
          onReject={onReject}
          onSelectAlternative={onSelectAlternative}
        />
      )}

      {workflowState.phase === 'rejected' && (
        <View style={styles.sectionBody}>
          <View style={[styles.statusNoticeBanner, styles.missingNoticeBanner]}>
            <Ionicons
              name="hand-left-outline"
              size={18}
              color={Colors.textSecondary}
              style={styles.statusNoticeIcon}
            />
            <View style={styles.bannerContent}>
              <Text style={styles.neutralBannerTitle}>
                Bu ilaç reddedildi — alerji kontrolü yapılmadı
              </Text>
              <Text style={styles.statusNoticeText}>
                Yanlış ilaç üzerinden hatalı sonuç üretilmemesi için değerlendirme başlatılmadı.
                Arama sonuçlarına dönüp doğru ilacı seçebilirsiniz.
              </Text>
            </View>
          </View>

          <View style={[styles.actionsRow, isDesktop && styles.actionsRowDesktop]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Başka ilaç seç"
              onPress={onSelectAlternative}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Ionicons name="search-outline" size={18} color={Colors.white} />
              <Text style={styles.primaryButtonText}>Başka İlaç Seç</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Doğrulama ekranına geri dön"
              onPress={onReturnToConfirmation}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Ionicons name="arrow-undo-outline" size={16} color={Colors.primary} />
              <Text style={styles.secondaryButtonText}>Doğrulamaya Dön</Text>
            </Pressable>
          </View>
        </View>
      )}

      {workflowState.phase === 'assessing' && (
        <View
          accessibilityLiveRegion="polite"
          accessibilityState={{ busy: true }}
          style={styles.assessingBox}
        >
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.assessingTitle}>Sınırlı alerji kontrolü yapılıyor...</Text>
          <Text style={styles.assessingSubtitle}>
            Yalnızca onayladığınız bu ilaç için kayıtlı alerji profiliniz kontrol ediliyor.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Alerji kontrolü isteğini iptal et"
            onPress={onCancelAssessment}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Ionicons name="close-outline" size={16} color={Colors.primary} />
            <Text style={styles.secondaryButtonText}>İptal Et</Text>
          </Pressable>
        </View>
      )}

      {workflowState.phase === 'error' &&
        workflowState.error !== null &&
        (() => {
          const plan = getVerificationErrorActionPlan(workflowState.error);
          const errorTitle =
            workflowState.error.code === 'TCKN_REQUIRED'
              ? 'TCKN doğrulaması gerekli'
              : 'Alerji kontrolü tamamlanamadı';

          return (
            <View style={styles.sectionBody}>
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[styles.statusNoticeBanner, styles.errorNoticeBanner]}
              >
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color={Colors.danger}
                  style={styles.statusNoticeIcon}
                />
                <View style={styles.bannerContent}>
                  <Text style={styles.errorBannerTitle}>{errorTitle}</Text>
                  <Text style={styles.statusNoticeText}>{workflowState.error.message}</Text>
                </View>
              </View>

              <View style={[styles.actionsRow, isDesktop && styles.actionsRowDesktop]}>
                {plan.canRetry && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Alerji kontrolünü tekrar dene"
                    onPress={onRetry}
                    style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="refresh-outline" size={18} color={Colors.white} />
                    <Text style={styles.primaryButtonText}>Tekrar Dene</Text>
                  </Pressable>
                )}

                {plan.canGoToHealthProfile && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Sağlık profiline git"
                    onPress={onGoToHealthProfile}
                    style={({ pressed }) => [
                      plan.primaryAction === 'go_to_health_profile'
                        ? styles.primaryButton
                        : styles.secondaryButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name="person-circle-outline"
                      size={plan.primaryAction === 'go_to_health_profile' ? 18 : 16}
                      color={
                        plan.primaryAction === 'go_to_health_profile'
                          ? Colors.white
                          : Colors.primary
                      }
                    />
                    <Text
                      style={
                        plan.primaryAction === 'go_to_health_profile'
                          ? styles.primaryButtonText
                          : styles.secondaryButtonText
                      }
                    >
                      Sağlık Profiline Git
                    </Text>
                  </Pressable>
                )}

                {plan.canReauthenticate && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Yeniden giriş yap"
                    onPress={onReauthenticate}
                    style={({ pressed }) => [
                      plan.primaryAction === 'reauthenticate'
                        ? styles.primaryButton
                        : styles.secondaryButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name="log-in-outline"
                      size={plan.primaryAction === 'reauthenticate' ? 18 : 16}
                      color={
                        plan.primaryAction === 'reauthenticate' ? Colors.white : Colors.primary
                      }
                    />
                    <Text
                      style={
                        plan.primaryAction === 'reauthenticate'
                          ? styles.primaryButtonText
                          : styles.secondaryButtonText
                      }
                    >
                      Yeniden Giriş Yap
                    </Text>
                  </Pressable>
                )}

                {plan.canReturnToConfirmation && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="İlaç doğrulama adımına dön"
                    onPress={onReturnToConfirmation}
                    style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="arrow-undo-outline" size={18} color={Colors.white} />
                    <Text style={styles.primaryButtonText}>Doğrulamaya Dön</Text>
                  </Pressable>
                )}

                {plan.canSelectAlternative && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Başka ilaç seç"
                    onPress={onSelectAlternative}
                    style={({ pressed }) => [
                      plan.primaryAction === 'select_alternative'
                        ? styles.primaryButton
                        : styles.secondaryButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name="search-outline"
                      size={plan.primaryAction === 'select_alternative' ? 18 : 16}
                      color={
                        plan.primaryAction === 'select_alternative' ? Colors.white : Colors.primary
                      }
                    />
                    <Text
                      style={
                        plan.primaryAction === 'select_alternative'
                          ? styles.primaryButtonText
                          : styles.secondaryButtonText
                      }
                    >
                      Başka İlaç Seç
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })()}

      {workflowState.phase === 'result' &&
        boundResult !== null &&
        (() => {
          const viewModel = buildAssessmentResultViewModel(boundResult);
          const toneColors = getOutcomeToneColors(viewModel.outcomeMeta.tone);

          return (
            <View style={styles.sectionBody}>
              <View
                accessibilityLiveRegion="polite"
                style={[
                  styles.outcomeCard,
                  {
                    backgroundColor: toneColors.background,
                    borderColor: toneColors.border,
                  },
                ]}
              >
                <View style={styles.outcomeHeaderRow}>
                  <View
                    style={[
                      styles.fieldStatusBadge,
                      {
                        backgroundColor: toneColors.badgeBackground,
                        borderColor: toneColors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={viewModel.outcomeMeta.icon}
                      size={12}
                      color={toneColors.accent}
                    />
                    <Text style={[styles.fieldStatusText, { color: toneColors.accent }]}>
                      {viewModel.outcomeMeta.badgeLabel}
                    </Text>
                  </View>

                  {viewModel.isPartiallyIncomplete &&
                    viewModel.partialIncompleteBadgeLabel !== null && (
                      <View
                        style={[
                          styles.fieldStatusBadge,
                          {
                            backgroundColor: Colors.warningSoft,
                            borderColor: Colors.warning,
                          },
                        ]}
                      >
                        <Ionicons name="alert-circle-outline" size={12} color={Colors.warning} />
                        <Text style={[styles.fieldStatusText, { color: Colors.warning }]}>
                          {viewModel.partialIncompleteBadgeLabel}
                        </Text>
                      </View>
                    )}
                </View>

                <Text style={styles.outcomeTitle}>{viewModel.outcomeMeta.title}</Text>
                <Text style={styles.outcomeDescription}>{viewModel.outcomeMeta.description}</Text>
              </View>

              {boundResult.outcome === 'match_found' && viewModel.warnings.length > 0 && (
                <View style={styles.detailBlock}>
                  <Text style={styles.detailBlockTitle}>Eşleşen Etken Madde Uyarıları</Text>
                  <View style={styles.warningList}>
                    {viewModel.warnings.map((warning) => (
                      <View key={warning.key} style={styles.warningCard}>
                        <View style={styles.warningHeaderRow}>
                          <View style={styles.warningIngredientRow}>
                            <Ionicons name="warning-outline" size={15} color={Colors.danger} />
                            <Text style={styles.warningIngredientName}>
                              {warning.ingredientName}
                            </Text>
                          </View>

                          <View style={styles.chipsWrap}>
                            <View
                              style={[
                                styles.fieldStatusBadge,
                                warning.isSourceMissing
                                  ? {
                                      backgroundColor: Colors.warningSoft,
                                      borderColor: Colors.warning,
                                    }
                                  : {
                                      backgroundColor: Colors.primarySoft,
                                      borderColor: Colors.primary,
                                    },
                              ]}
                            >
                              <Ionicons
                                name={
                                  warning.isSourceMissing
                                    ? 'alert-circle-outline'
                                    : 'document-text-outline'
                                }
                                size={12}
                                color={warning.isSourceMissing ? Colors.warning : Colors.primary}
                              />
                              <Text
                                style={[
                                  styles.fieldStatusText,
                                  {
                                    color: warning.isSourceMissing
                                      ? Colors.warning
                                      : Colors.primary,
                                  },
                                ]}
                              >
                                {warning.sourceBadgeLabel}
                              </Text>
                            </View>

                            {warning.isComponentUnverified && (
                              <View
                                style={[
                                  styles.fieldStatusBadge,
                                  {
                                    backgroundColor: Colors.warningSoft,
                                    borderColor: Colors.warning,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name="alert-circle-outline"
                                  size={12}
                                  color={Colors.warning}
                                />
                                <Text style={[styles.fieldStatusText, { color: Colors.warning }]}>
                                  Doğrulanmamış Bileşen
                                </Text>
                              </View>
                            )}

                            {warning.isAllergyRetired && (
                              <View
                                style={[
                                  styles.fieldStatusBadge,
                                  {
                                    backgroundColor: Colors.background,
                                    borderColor: Colors.border,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name="time-outline"
                                  size={12}
                                  color={Colors.textSecondary}
                                />
                                <Text
                                  style={[styles.fieldStatusText, { color: Colors.textSecondary }]}
                                >
                                  Pasif / Geçmiş Alerji
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>

                        <Text style={styles.detailItemText}>{warning.message}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {viewModel.unavailableCheckMessages.length > 0 && (
                <View style={styles.detailBlock}>
                  <Text style={styles.detailBlockTitle}>Eksik Kalan Kontroller</Text>
                  <View style={styles.bulletList}>
                    {viewModel.unavailableCheckMessages.map((reasonText, index) => (
                      <Text key={`unavailable-${index}`} style={styles.detailItemText}>
                        • {reasonText}
                      </Text>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.detailBlock}>
                <Text style={styles.detailBlockTitle}>Kapsam Dışı (Kontrol Edilmeyen) Alanlar</Text>
                <Text style={styles.detailMutedText}>{viewModel.scopeLimitationLead}</Text>
                <View style={styles.bulletList}>
                  {viewModel.notCheckedScopeItems.map((scopeItem, index) => (
                    <Text key={`not-checked-${index}`} style={styles.detailItemText}>
                      • {scopeItem}
                    </Text>
                  ))}
                </View>
              </View>

              <View style={styles.detailBlock}>
                <Text style={styles.detailBlockTitle}>Değerlendirme Kaynakları</Text>
                {viewModel.hasSources ? (
                  <View style={styles.sourcesList}>
                    {boundResult.sources.map((source) => {
                      const safeUrl = getSafeSourceUrl(source.url);
                      const metaLine = [
                        source.documentType,
                        source.section ? `Bölüm: ${source.section}` : undefined,
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <View key={source.id} style={styles.sourceItem}>
                          <View style={styles.sourceItemMain}>
                            <Text style={styles.sourceTitle}>{source.title}</Text>
                            {metaLine.length > 0 && (
                              <Text style={styles.sourceMetaText}>{metaLine}</Text>
                            )}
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
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.detailMutedText}>{viewModel.emptySourcesNotice}</Text>
                )}
              </View>

              <View style={[styles.statusNoticeBanner, styles.missingNoticeBanner]}>
                <Ionicons
                  name="information-circle-outline"
                  size={18}
                  color={Colors.textSecondary}
                  style={styles.statusNoticeIcon}
                />
                <Text style={styles.disclaimerText}>{viewModel.disclaimer}</Text>
              </View>

              <View style={[styles.actionsRow, isDesktop && styles.actionsRowDesktop]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Başka ilaç seç"
                  onPress={onSelectAlternative}
                  style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                >
                  <Ionicons name="search-outline" size={16} color={Colors.primary} />
                  <Text style={styles.secondaryButtonText}>Başka İlaç Seç</Text>
                </Pressable>
              </View>
            </View>
          );
        })()}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 18,
    gap: 14,
  },
  panelHeader: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingBottom: 12,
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
  panelHeadingText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
    flexShrink: 1,
  },
  panelSubtitle: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  sectionBody: {
    gap: 12,
  },
  leadText: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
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
  errorNoticeBanner: {
    backgroundColor: Colors.dangerSoft,
    borderColor: Colors.danger,
  },
  statusNoticeIcon: {
    marginTop: 1,
  },
  bannerContent: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  warningTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.text,
    lineHeight: 20,
  },
  neutralBannerTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.text,
    lineHeight: 20,
  },
  errorBannerTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.danger,
    lineHeight: 20,
  },
  statusNoticeText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    lineHeight: 20,
  },
  fieldsGrid: {
    gap: 10,
  },
  fieldsGridDesktop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  fieldCard: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  fieldCardDesktop: {
    flexGrow: 1,
    flexBasis: 240,
    minWidth: 0,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  fieldLabel: {
    fontSize: FontSizes.xs,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  fieldValue: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
    lineHeight: 20,
  },
  fieldMissingValue: {
    fontSize: FontSizes.sm,
    fontStyle: 'italic',
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  missingFieldPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  missingFieldText: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    flexShrink: 1,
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
    maxWidth: '100%',
  },
  fieldStatusText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    flexShrink: 1,
  },
  ingredientsList: {
    gap: 8,
    marginTop: 2,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  ingredientRowDivider: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  ingredientTextGroup: {
    flex: 1,
    minWidth: 180,
    gap: 2,
  },
  ingredientName: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
  },
  ingredientStrength: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  ingredientMissingStrength: {
    fontSize: FontSizes.xs,
    fontStyle: 'italic',
    color: Colors.warning,
  },
  actionsRow: {
    gap: 10,
  },
  actionsRowDesktop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  primaryButton: {
    minHeight: 48,
    paddingHorizontal: 18,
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
    flexShrink: 1,
    textAlign: 'center',
  },
  secondaryButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
    flexShrink: 1,
    textAlign: 'center',
  },
  dangerSecondaryButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dangerSecondaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.danger,
    flexShrink: 1,
    textAlign: 'center',
  },
  assessingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 12,
    gap: 10,
  },
  assessingTitle: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  assessingSubtitle: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 480,
  },
  // Intentional 3-tier card hierarchy: sectionCard 18 > outcomeCard 14 > fieldCard/warningCard/detailBlock/sourceItem 12
  outcomeCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  outcomeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  outcomeTitle: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  outcomeDescription: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    lineHeight: 20,
  },
  detailBlock: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  detailBlockTitle: {
    fontSize: FontSizes.xs,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  bulletList: {
    gap: 4,
  },
  detailItemText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    lineHeight: 20,
  },
  detailMutedText: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  warningList: {
    gap: 10,
  },
  warningCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.danger,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  warningHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  warningIngredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  warningIngredientName: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.text,
    flexShrink: 1,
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
    backgroundColor: Colors.surface,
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
  disclaimerText: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.75,
  },
});
