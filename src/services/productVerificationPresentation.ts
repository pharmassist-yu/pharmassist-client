import {
  type AllergyAssessmentOutcome,
  type ProductVerificationSummary,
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

export interface AssessmentResultViewModel {
  outcomeMeta: OutcomePresentationMeta;
  matchedAllergens: string[];
  emptyMatchNotice: string | null;
  uncheckedFactors: string[];
  additionalReasons: string[];
  hasSources: boolean;
  emptySourcesNotice: string | null;
  disclaimer: string;
}

export type VerificationErrorPrimaryAction =
  'retry' | 'reauthenticate' | 'return_to_confirmation' | 'select_alternative';

export interface VerificationErrorActionPlan {
  primaryAction: VerificationErrorPrimaryAction;
  canRetry: boolean;
  canReauthenticate: boolean;
  canReturnToConfirmation: boolean;
  canSelectAlternative: boolean;
}

export const EMPTY_MATCHED_ALLERGENS_NOTICE =
  'Kayıtlı alerji bilgilerinizle olası bir eşleşme bildirildi, ancak eşleşen spesifik etken madde ayrıca listelenmedi.';

export const EMPTY_ASSESSMENT_SOURCES_NOTICE =
  'Bu değerlendirme yanıtında ayrıca kaynak bağlantısı dönülmedi; ilaç kaydının resmi kaynaklarını sayfanın altındaki Kaynak Referansları bölümünden inceleyebilirsiniz.';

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

export function getOutcomePresentation(outcome: AllergyAssessmentOutcome): OutcomePresentationMeta {
  if (outcome === 'match_found') {
    return {
      tone: 'danger',
      badgeLabel: 'Olası Eşleşme',
      title: 'Kayıtlı alerjilerinizle olası eşleşme bulundu',
      description:
        'Onayladığınız bu ilacın etken maddeleri ile kayıtlı alerji profiliniz arasında olası bir çakışma tespit edildi. İlacı kullanmadan önce doktorunuza veya eczacınıza danışın.',
      icon: 'warning-outline',
    };
  }

  if (outcome === 'no_match_found') {
    return {
      tone: 'info',
      badgeLabel: 'Kayıtlarda Eşleşme Yok',
      title: 'Kayıtlı alerjilerle eşleşme bulunamadı',
      description:
        'Kayıtlı alerji listeniz ile bu ilacın değerlendirilen etken maddeleri arasında eşleşme bulunmadı. Bu sonuç ilacın tamamen güvenli veya size uygun olduğu anlamına gelmez.',
      icon: 'information-circle-outline',
    };
  }

  return {
    tone: 'warning',
    badgeLabel: 'Eksik Bilgi',
    title: 'Eksik bilgi nedeniyle değerlendirme tamamlanamadı',
    description:
      'İlaç kaydı veya alerji profili bilgileri tam olmadığı için sınırlı alerji karşılaştırması tamamlanamadı.',
    icon: 'alert-circle-outline',
  };
}

export function buildAssessmentResultViewModel(
  result: BoundAllergyAssessmentResult,
): AssessmentResultViewModel {
  const outcomeMeta = getOutcomePresentation(result.outcome);
  const matchedAllergens = deduplicateTurkishStrings(result.matchedAllergens);
  const uncheckedFactors = deduplicateTurkishStrings(result.uncheckedFactors);

  const uncheckedKeySet = new Set(uncheckedFactors.map(normalizeTurkishComparisonText));
  const additionalReasons = deduplicateTurkishStrings(
    result.reasons.map((reason) => reason.message),
  ).filter((message) => !uncheckedKeySet.has(normalizeTurkishComparisonText(message)));

  const hasSources = result.sources.length > 0;

  return {
    outcomeMeta,
    matchedAllergens,
    emptyMatchNotice:
      result.outcome === 'match_found' && matchedAllergens.length === 0
        ? EMPTY_MATCHED_ALLERGENS_NOTICE
        : null,
    uncheckedFactors,
    additionalReasons,
    hasSources,
    emptySourcesNotice: hasSources ? null : EMPTY_ASSESSMENT_SOURCES_NOTICE,
    disclaimer: result.disclaimer,
  };
}

export function getVerificationErrorActionPlan(
  error: ProductVerificationErrorState,
): VerificationErrorActionPlan {
  if (error.code === 'UNAUTHORIZED' || error.code === 'FORBIDDEN') {
    return {
      primaryAction: 'reauthenticate',
      canRetry: false,
      canReauthenticate: true,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    };
  }

  if (error.code === 'NOT_ASSESSED' || error.code === 'CONFIRMATION_REQUIRED') {
    return {
      primaryAction: 'return_to_confirmation',
      canRetry: false,
      canReauthenticate: false,
      canReturnToConfirmation: true,
      canSelectAlternative: true,
    };
  }

  if (error.code === 'NOT_FOUND') {
    return {
      primaryAction: 'select_alternative',
      canRetry: false,
      canReauthenticate: false,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    };
  }

  if (error.retryable) {
    return {
      primaryAction: 'retry',
      canRetry: true,
      canReauthenticate: false,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    };
  }

  return {
    primaryAction: 'select_alternative',
    canRetry: false,
    canReauthenticate: false,
    canReturnToConfirmation: false,
    canSelectAlternative: true,
  };
}
