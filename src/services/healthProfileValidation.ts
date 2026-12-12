import type { HealthRecord, PersonalHealthInformation } from '@/types/healthProfile';

export type PersonalHealthInformationErrors = Partial<
  Record<keyof PersonalHealthInformation, string>
>;

export interface FormattedDateOfBirthInput {
  value: string;
  selectionStart: number;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SEX_IDS = ['female', 'male', 'unspecified'];
const STATUS_IDS = ['yes', 'no', 'unspecified'];

export function formatDateOfBirthInput(
  input: string,
  previousValue = '',
  previousSelectionStart = previousValue.length,
): FormattedDateOfBirthInput {
  let commonPrefixLength = 0;
  while (
    commonPrefixLength < previousValue.length &&
    commonPrefixLength < input.length &&
    previousValue[commonPrefixLength] === input[commonPrefixLength]
  ) {
    commonPrefixLength += 1;
  }

  let previousSuffixStart = previousValue.length;
  let inputSuffixStart = input.length;
  while (
    previousSuffixStart > commonPrefixLength &&
    inputSuffixStart > commonPrefixLength &&
    previousValue[previousSuffixStart - 1] === input[inputSuffixStart - 1]
  ) {
    previousSuffixStart -= 1;
    inputSuffixStart -= 1;
  }

  const insertedText = input.slice(commonPrefixLength, inputSuffixStart);
  const deletedText = previousValue.slice(commonPrefixLength, previousSuffixStart);
  const rawSelectionStart = commonPrefixLength + insertedText.length;
  const digits = (input.match(/[0-9]/g) ?? []).slice(0, 8).join('');
  let value = '';

  for (let index = 0; index < digits.length; index += 1) {
    value += digits[index];
    if (index === 1 || index === 3) {
      value += '.';
    }
  }

  const digitsBeforeCursor = Math.min(
    (input.slice(0, rawSelectionStart).match(/[0-9]/g) ?? []).length,
    digits.length,
  );
  let selectionStart =
    digitsBeforeCursor + (digitsBeforeCursor >= 2 ? 1 : 0) + (digitsBeforeCursor >= 4 ? 1 : 0);

  if (deletedText === '.' && insertedText === '') {
    if (previousSelectionStart === commonPrefixLength + 1) {
      selectionStart = commonPrefixLength;
    } else if (previousSelectionStart === commonPrefixLength) {
      selectionStart = commonPrefixLength + 1;
    }
  }

  return { value, selectionStart };
}

export function parseDateOfBirth(dateOfBirth: string, today = new Date()): Date | null {
  const dateMatch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dateOfBirth.trim());
  if (!dateMatch) {
    return null;
  }

  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const year = Number(dateMatch[3]);
  if (year < 1900 || year > today.getFullYear()) {
    return null;
  }

  const birthDate = new Date(0);
  birthDate.setHours(0, 0, 0, 0);
  birthDate.setFullYear(year, month - 1, day);

  const todayDate = new Date(today);
  todayDate.setHours(0, 0, 0, 0);
  if (
    birthDate.getFullYear() !== year ||
    birthDate.getMonth() !== month - 1 ||
    birthDate.getDate() !== day ||
    birthDate > todayDate
  ) {
    return null;
  }

  return birthDate;
}

export function calculateAge(dateOfBirth: string, today = new Date()): number | null {
  const birthDate = parseDateOfBirth(dateOfBirth, today);
  if (!birthDate) {
    return null;
  }

  const todayDate = new Date(today);
  let age = todayDate.getFullYear() - birthDate.getFullYear();
  if (
    todayDate.getMonth() < birthDate.getMonth() ||
    (todayDate.getMonth() === birthDate.getMonth() && todayDate.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }
  return age;
}

export function formatDateOfBirth(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

export function validatePersonalHealthInformation(
  values: PersonalHealthInformation,
): PersonalHealthInformationErrors {
  const errors: PersonalHealthInformationErrors = {};

  if (!values.fullName.trim()) {
    errors.fullName = 'Ad soyad alanı zorunludur.';
  }

  if (!values.email.trim()) {
    errors.email = 'E-posta alanı zorunludur.';
  } else if (!EMAIL_PATTERN.test(values.email.trim())) {
    errors.email = 'Geçerli bir e-posta adresi girin.';
  }

  if (!values.dateOfBirth.trim()) {
    errors.dateOfBirth = 'Doğum tarihi alanı zorunludur.';
  } else if (!parseDateOfBirth(values.dateOfBirth)) {
    errors.dateOfBirth = 'Geçerli bir doğum tarihi girin (GG.AA.YYYY).';
  }

  if (!values.sexId) {
    errors.sexId = 'Cinsiyet seçin veya “Belirtilmedi” seçeneğini işaretleyin.';
  } else if (!SEX_IDS.includes(values.sexId)) {
    errors.sexId = 'Geçerli bir cinsiyet seçin.';
  }

  if (values.pregnancyStatusId && !STATUS_IDS.includes(values.pregnancyStatusId)) {
    errors.pregnancyStatusId = 'Geçerli bir gebelik durumu seçin.';
  }

  if (values.breastfeedingStatusId && !STATUS_IDS.includes(values.breastfeedingStatusId)) {
    errors.breastfeedingStatusId = 'Geçerli bir emzirme durumu seçin.';
  }

  return errors;
}

export function validateHealthRecordSelection(
  selectedId: string | undefined,
  options: readonly HealthRecord[],
  records: readonly HealthRecord[],
  excludedRecordId?: string,
): { valid: true; record: HealthRecord } | { valid: false; message: string } {
  if (!selectedId) {
    return { valid: false, message: 'Listeden bir seçenek belirleyin.' };
  }

  const record = options.find((option) => option.id === selectedId);
  if (!record) {
    return { valid: false, message: 'Listeden geçerli bir seçenek belirleyin.' };
  }

  if (records.some((existing) => existing.id === record.id && existing.id !== excludedRecordId)) {
    return { valid: false, message: 'Bu kayıt listenizde zaten bulunuyor.' };
  }

  return { valid: true, record };
}
