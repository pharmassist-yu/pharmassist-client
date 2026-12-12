export interface PersonalHealthInformation {
  fullName: string;
  email: string;
  dateOfBirth: string;
  sexId: string;
  pregnancyStatusId: string;
  breastfeedingStatusId: string;
}

export type AllergyCategory = 'Etken Madde' | 'Yardımcı Madde';

export interface HealthRecord {
  id: string;
  name: string;
  category?: AllergyCategory;
}

export interface HealthProfile {
  personalInformation: PersonalHealthInformation;
  conditions: HealthRecord[];
  allergies: HealthRecord[];
}

export function createEmptyHealthProfile(): HealthProfile {
  return {
    personalInformation: {
      fullName: '',
      email: '',
      dateOfBirth: '',
      sexId: '',
      pregnancyStatusId: '',
      breastfeedingStatusId: '',
    },
    conditions: [],
    allergies: [],
  };
}
