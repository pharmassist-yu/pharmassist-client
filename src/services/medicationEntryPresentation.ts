import {
  emptyDoseDraft,
  INTERVAL_LABELS,
  validateDosage,
  type CatalogOption,
  type DoseDraft,
  type Dosage,
  type IntervalUnit,
  type ProfileEntry,
} from '@/services/healthProfileApi';

type ConfirmedDraft = {
  selected?: CatalogOption;
  dose: DoseDraft;
  explicitUnit?: { id: string; code: string };
};

// Re-selecting the same product preserves edits. A different product must never
// inherit a dose or frequency entered for the previous product.
export function confirmMedicationSelection(draft: ConfirmedDraft, candidate: CatalogOption): ConfirmedDraft {
  if (draft.selected?.id === candidate.id) return { ...draft, selected: candidate };
  return { selected: candidate, dose: emptyDoseDraft(), explicitUnit: undefined };
}

export function resolveMedicationCandidate(options: readonly CatalogOption[], selectedId?: string) {
  return options.find((option) => option.id === selectedId);
}

function positiveInt32(value: string): boolean {
  return /^\d+$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= 2147483647;
}

export type FrequencyMode = 'PER_PERIOD' | 'EVERY_INTERVAL';

export function inferFrequencyMode(draft: DoseDraft): FrequencyMode | undefined {
  if (!draft.intervalValue && !draft.intervalUnit && !draft.doseCount) return undefined;
  return Number(draft.doseCount) === 1 &&
    (Number(draft.intervalValue) > 1 || draft.intervalUnit === 'HOUR')
    ? 'EVERY_INTERVAL' : 'PER_PERIOD';
}

// Changing the interpretation clears the previous frequency, never the dose.
export function frequencyDraftForMode(draft: DoseDraft, mode?: FrequencyMode): DoseDraft {
  return {
    ...draft,
    doseCount: mode === 'EVERY_INTERVAL' ? '1' : '',
    intervalValue: mode === 'PER_PERIOD' ? '1' : '',
    intervalUnit: '',
  };
}

const PERIOD_LABELS: Record<IntervalUnit, string> = {
  HOUR: 'Saatte', DAY: 'Günde', WEEK: 'Haftada', MONTH: 'Ayda',
};

export function periodLabel(unit: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(PERIOD_LABELS, unit)
    ? PERIOD_LABELS[unit as IntervalUnit] : undefined;
}

// UI-specific validation gives a message matching the currently visible fields.
export function frequencyInputError(draft: DoseDraft, mode?: FrequencyMode): string | null {
  if (!mode) {
    return draft.frequencyType === 'AS_NEEDED' && !draft.doseCount.trim() &&
      !draft.intervalValue.trim() && !draft.intervalUnit
      ? null : 'İlacınızı nasıl kullandığınızı seçin.';
  }
  if (mode === 'PER_PERIOD') {
    if (!periodLabel(draft.intervalUnit)) return 'Hangi dönemde kullandığınızı seçin.';
    if (!positiveInt32(draft.intervalValue)) return 'Dönem uzunluğunu pozitif bir tam sayı olarak girin.';
    if (!positiveInt32(draft.doseCount)) return 'Kullanım sayısını pozitif bir tam sayı olarak girin.';
  } else {
    if (!positiveInt32(draft.intervalValue)) return 'İki kullanım arasındaki süreyi pozitif bir tam sayı olarak girin.';
    if (!periodLabel(draft.intervalUnit)) return 'Süre birimini seçin.';
    if (draft.doseCount !== '1') return 'Belirli aralıklarla kullanımda her aralık için tek kullanım kaydedilir.';
  }
  return null;
}

export function frequencySummary(
  draft: Pick<DoseDraft, 'frequencyType' | 'doseCount' | 'intervalValue' | 'intervalUnit'>,
  mode?: FrequencyMode,
): string | null {
  const complete = positiveInt32(draft.intervalValue) && positiveInt32(draft.doseCount) &&
    Object.prototype.hasOwnProperty.call(INTERVAL_LABELS, draft.intervalUnit);
  const absent = !draft.intervalValue.trim() && !draft.doseCount.trim() && !draft.intervalUnit;
  if (draft.frequencyType !== 'REGULAR' && draft.frequencyType !== 'AS_NEEDED') return null;
  if (absent && draft.frequencyType === 'AS_NEEDED') return 'Gerektiğinde';
  if (!complete) return null;

  const count = Number(draft.doseCount);
  const length = Number(draft.intervalValue);
  const unit = draft.intervalUnit as IntervalUnit;
  const label = INTERVAL_LABELS[unit].toLocaleLowerCase('tr');
  const prefix = draft.frequencyType === 'AS_NEEDED' ? 'Gerektiğinde · ' : '';
  const everyInterval = mode === 'EVERY_INTERVAL' ||
    (mode === undefined && count === 1 && (length > 1 || unit === 'HOUR'));
  if (everyInterval && count === 1) {
    // Turkish locative suffix follows vowel harmony.
    const suffix = unit === 'HOUR' ? 'te' : unit === 'DAY' ? 'de' : 'da';
    return prefix + length + ' ' + label + suffix + ' bir';
  }
  return prefix + (length === 1 ? PERIOD_LABELS[unit] : length + ' ' + label + ' içinde') + ' ' + count + ' kez';
}

export function savedFrequencySummary(dosage: Dosage): string | null {
  return frequencySummary({
    frequencyType: dosage.frequencyType,
    doseCount: dosage.doseCount?.toString() ?? '',
    intervalValue: dosage.intervalValue?.toString() ?? '',
    intervalUnit: dosage.intervalUnit ?? '',
  });
}

// This is a summary of user-entered values, not a recommendation or schedule.
// Reuse the dose validator so a unit needing review is not shown as confirmed.
export function medicationDraftPreview(
  draft: DoseDraft, units: readonly CatalogOption[],
  entry?: ProfileEntry, explicitUnit?: ConfirmedDraft['explicitUnit'], mode?: FrequencyMode,
): { doseText: string | null; frequencyText: string | null } {
  const doseOnly = validateDosage({
    ...draft, frequencyType: 'AS_NEEDED', doseCount: '', intervalValue: '', intervalUnit: '',
  }, units, entry, explicitUnit);
  const unit = units.find((option) => option.id === draft.doseUnitId);
  const doseText = doseOnly.valid && unit
    ? 'Her kullanımda ' + String(doseOnly.dosage.doseValue).replace('.', ',') + ' ' + unit.name
    : null;
  return { doseText, frequencyText: frequencySummary(draft, mode) };
}
