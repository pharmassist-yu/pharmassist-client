import {
  type AllergyAssessmentOutcome,
  type AllergyAssessmentStatus,
  type AllergyNoMatch,
  type ProductVerificationSummary,
  type WarningSourceStatusWire,
} from '@/services/allergyAssessmentContract';
import { type BoundAllergyAssessmentResult } from '@/services/allergyAssessment';
import { type ProductVerificationErrorState } from '@/services/productVerificationWorkflow';

export type OutcomeVisualTone = 'danger' | 'info' | 'warning';

export interface OutcomePresentationMeta {
  tone: OutcomeVisualTone;
  badgeLabel: string;
  title: string;
  description: string;
  icon: 'warning-outline' | 'information-circle-outline' | 'alert-circle-outline';
}

export interface AssessmentWarningViewItem {
  key: string;
  ingredientName: string;
  sourceStatus: WarningSourceStatusWire;
  sourceBadgeLabel: string;
  isSourceMissing: boolean;
  isComponentUnverified: boolean;
  isAllergyRetired: boolean;
  message: string;
}

export interface AssessmentResultViewModel {
  outcomeMeta: OutcomePresentationMeta;
  isPartiallyIncomplete: boolean;
  partialIncompleteBadgeLabel: string | null;
  warnings: AssessmentWarningViewItem[];
  matchedAllergens: string[];
  unavailableCheckMessages: string[];
  scopeLimitationLead: string;
  notCheckedScopeItems: string[];
  hasSources: boolean;
  emptySourcesNotice: string | null;
  disclaimer: string;
}

export type VerificationErrorPrimaryAction =
  | 'retry'
  | 'reauthenticate'
  | 'go_to_health_profile'
  | 'return_to_confirmation'
  | 'select_alternative';

export interface VerificationErrorActionPlan {
  primaryAction: VerificationErrorPrimaryAction;
  canRetry: boolean;
  canReauthenticate: boolean;
  canGoToHealthProfile: boolean;
  canReturnToConfirmation: boolean;
  canSelectAlternative: boolean;
}

export const PARTIAL_INCOMPLETE_BADGE_LABEL = 'Değerlendirme Kısmen Eksik';

export const SCOPE_LIMITATION_LEAD =
  'Bu kontrol yalnızca profilinizde kayıtlı etken madde alerjilerini karşılaştırır. Aşağıdaki alanlar bu değerlendirmeye dahil değildir:';

export const MATCH_EMPTY_SOURCES_NOTICE =
  'Bu eşleşme için doğrulanmış güncel KÜB kaynağı bulunamadı; ilaç kaydının mevcut kaynaklarını sayfanın altındaki Kaynak Referansları bölümünden inceleyebilirsiniz.';

export const EMPTY_ASSESSMENT_SOURCES_NOTICE =
  'Bu değerlendirme yanıtında eşleşme uyarısına bağlı ayrı bir KÜB kaynağı dönülmedi; ilaç kaydının resmi kaynaklarını sayfanın altındaki Kaynak Referansları bölümünden inceleyebilirsiniz.';

export function normalizeTurkishComparisonText(value: string): string {
  return value.trim().toLocaleLowerCase('tr-TR');
}

export function deduplicateTurkishStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const trimmed = item.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const key = normalizeTurkishComparisonText(trimmed);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }

  return result;
}

export function shouldShowVerificationWarningBanner(summary: ProductVerificationSummary): boolean {
  return summary.hasGaps || summary.overallVerificationStatus !== 'verified';
}

export function getOverallRecordGapNotice(summary: ProductVerificationSummary): string | null {
  if (summary.overallVerificationStatus === 'verified') {
    return null;
  }
  if (summary.overallVerificationStatus === 'missing') {
    return 'Bu ilacın genel kaydı için doğrulama bilgisi sistemde mevcut değil.';
  }
  return 'Bu ilacın genel kaydı henüz resmi kaynaklarla tam olarak doğrulanmamıştır.';
}

export function getOutcomePresentation(
  outcome: AllergyAssessmentOutcome,
  options?: {
    assessmentStatus?: AllergyAssessmentStatus;
    noMatch?: AllergyNoMatch | null;
  },
): OutcomePresentationMeta {
  if (outcome === 'match_found') {
    const isPartiallyIncomplete = options?.assessmentStatus === 'incomplete';
    return {
      tone: 'danger',
      badgeLabel: 'Alerji Eşleşmesi',
      title: 'Kayıtlı etken madde alerjinizle eşleşme bulundu',
      description: isPartiallyIncomplete
        ? 'Bu ilacın etken maddelerinden biri kayıtlı alerji profilinizle eşleşiyor; ancak değerlendirme bazı eksik veya doğrulanmamış bilgiler nedeniyle kısmen eksik kaldı. İlacı kullanmadan önce hekiminize veya eczacınıza danışın.'
        : 'Onayladığınız bu ilacın etken maddeleri ile kayıtlı alerji profiliniz arasında eşleşme tespit edildi. İlacı kullanmadan önce hekiminize veya eczacınıza danışın.',
      icon: 'warning-outline',
    };
  }

  if (outcome === 'no_match_found') {
    const noMatch = options?.noMatch;
    if (noMatch?.basis === 'NONE_REPORTED') {
      return {
        tone: 'info',
        badgeLabel: 'Bildirilmiş Alerji Yok',
        title: 'Profilde bildirilmiş etken madde alerjisi bulunmuyor',
        description: noMatch.message,
        icon: 'information-circle-outline',
      };
    }

    return {
      tone: 'info',
      badgeLabel: 'Etken Madde Eşleşmesi Yok',
      title: 'Kayıtlı etken madde alerjisiyle eşleşme bulunmadı',
      description:
        noMatch?.message ??
        'Profilinizde kayıtlı etken madde alerjileri ile bu ilacın kontrol edilen etken maddeleri arasında aynı etken madde bulunmadı.',
      icon: 'information-circle-outline',
    };
  }

  return {
    tone: 'warning',
    badgeLabel: 'Değerlendirme Eksik',
    title: 'Değerlendirme tamamlanamadı — sonuç eksik',
    description:
      'Eksik veya doğrulanmamış kayıtlar nedeniyle bu ilaç için tam bir alerji karşılaştırması yapılamadı; bu sonuç güvenlik güvencesi vermez. İlacı kullanmadan önce hekiminize veya eczacınıza danışın.',
    icon: 'alert-circle-outline',
  };
}

export function buildAssessmentResultViewModel(
  result: BoundAllergyAssessmentResult,
): AssessmentResultViewModel {
  const outcomeMeta = getOutcomePresentation(result.outcome, {
    assessmentStatus: result.assessmentStatus,
    noMatch: result.noMatch,
  });

  const isPartiallyIncomplete =
    result.outcome === 'match_found' && result.assessmentStatus === 'incomplete';

  const warnings: AssessmentWarningViewItem[] = result.warnings.map((warning, index) => ({
    key: `${warning.allergyIngredientId}-${warning.componentIngredientId}-${index}`,
    ingredientName: warning.ingredientName,
    sourceStatus: warning.sourceStatus,
    sourceBadgeLabel:
      warning.sourceStatus === 'CURRENT_KUB'
        ? "Güncel KÜB'de Doğrulandı"
        : 'Güncel KÜB Kaynağı Yok',
    isSourceMissing: warning.sourceStatus === 'CURRENT_KUB_NOT_FOUND',
    isComponentUnverified: warning.componentVerification === 'UNVERIFIED',
    isAllergyRetired: warning.allergyRetired,
    message: warning.message,
  }));

  const matchedAllergens = deduplicateTurkishStrings(result.matchedAllergens);
  const unavailableCheckMessages = deduplicateTurkishStrings(
    result.reasons.map((reason) => reason.message),
  );
  const notCheckedScopeItems = deduplicateTurkishStrings(
    result.notCheckedScope.map((item) => item.label),
  );

  const hasSources = result.sources.length > 0;
  const emptySourcesNotice = hasSources
    ? null
    : result.outcome === 'match_found'
      ? MATCH_EMPTY_SOURCES_NOTICE
      : EMPTY_ASSESSMENT_SOURCES_NOTICE;

  return {
    outcomeMeta,
    isPartiallyIncomplete,
    partialIncompleteBadgeLabel: isPartiallyIncomplete ? PARTIAL_INCOMPLETE_BADGE_LABEL : null,
    warnings,
    matchedAllergens,
    unavailableCheckMessages,
    scopeLimitationLead: SCOPE_LIMITATION_LEAD,
    notCheckedScopeItems,
    hasSources,
    emptySourcesNotice,
    disclaimer: result.disclaimer,
  };
}

export function getVerificationErrorActionPlan(
  error: ProductVerificationErrorState,
): VerificationErrorActionPlan {
  if (error.code === 'TCKN_REQUIRED') {
    return {
      primaryAction: 'go_to_health_profile',
      canRetry: false,
      canReauthenticate: true,
      canGoToHealthProfile: true,
      canReturnToConfirmation: false,
      canSelectAlternative: false,
    };
  }

  if (error.code === 'UNAUTHORIZED' || error.code === 'FORBIDDEN') {
    return {
      primaryAction: 'reauthenticate',
      canRetry: false,
      canReauthenticate: true,
      canGoToHealthProfile: false,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    };
  }

  if (error.code === 'NOT_ASSESSED' || error.code === 'CONFIRMATION_REQUIRED') {
    return {
      primaryAction: 'return_to_confirmation',
      canRetry: false,
      canReauthenticate: false,
      canGoToHealthProfile: false,
      canReturnToConfirmation: true,
      canSelectAlternative: true,
    };
  }

  if (error.code === 'NOT_FOUND') {
    return {
      primaryAction: 'select_alternative',
      canRetry: false,
      canReauthenticate: false,
      canGoToHealthProfile: false,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    };
  }

  if (error.retryable) {
    return {
      primaryAction: 'retry',
      canRetry: true,
      canReauthenticate: false,
      canGoToHealthProfile: false,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    };
  }

  return {
    primaryAction: 'select_alternative',
    canRetry: false,
    canReauthenticate: false,
    canGoToHealthProfile: false,
    canReturnToConfirmation: false,
    canSelectAlternative: true,
  };
}
