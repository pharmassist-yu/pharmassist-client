export type SyntheticPatientStatus = 'active' | 'inactive' | 'deleted';

export type SyntheticPatientSex = 'Erkek' | 'Kadın';

export type SyntheticAllergyCategory = 'Etken Madde' | 'Yardımcı Madde';

export interface SyntheticConditionRecord {
  readonly id: string;
  readonly name: string;
}

export interface SyntheticAllergyRecord {
  readonly id: string;
  readonly name: string;
  readonly category: SyntheticAllergyCategory;
}

export interface SyntheticMedicationRecord {
  readonly id: string;
  readonly name: string;
  readonly dosage: string;
  readonly frequency: string;
}

export interface SyntheticPatientRecord {
  readonly id: string;
  readonly status: SyntheticPatientStatus;
  readonly fullName: string;
  readonly maskedTckn: string;
  readonly dateOfBirth: string;
  readonly sex: SyntheticPatientSex;
  readonly email: string;
  readonly pregnancyStatus: string | null;
  readonly breastfeedingStatus: string | null;
  readonly conditions: readonly SyntheticConditionRecord[];
  readonly allergies: readonly SyntheticAllergyRecord[];
  readonly currentMedications: readonly SyntheticMedicationRecord[];
}
