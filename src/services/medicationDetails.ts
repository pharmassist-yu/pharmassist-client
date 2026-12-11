import { ApiError } from '@/services/api';
import { type MedicationTag } from '@/services/medicationSearch';

export type VerificationStatus = 'verified' | 'unverified' | 'missing';

export interface MedicationFieldVerification {
  name: VerificationStatus;
  pharmaceuticalForm: VerificationStatus;
  routeOfAdministration: VerificationStatus;
}

export interface MedicationActiveIngredient {
  name: string;
  strength: string | null;
  verificationStatus: VerificationStatus;
}

export interface MedicationDosageInfo {
  commonDose: string | null;
  frequency: string | null;
  maxDailyDose: string | null;
}

export interface MedicationSourceReference {
  id: string;
  title: string;
  publisher: string;
  documentType: 'KÜB' | 'KT' | 'Ön Kayıt';
  referenceCode?: string;
  lastUpdated?: string;
  verificationStatus: Exclude<VerificationStatus, 'missing'>;
}

export interface MedicationDetails {
  id: string;
  name: string;
  isMockData?: boolean;
  verificationStatus: VerificationStatus;
  verificationNote?: string;
  fieldVerification: MedicationFieldVerification;
  activeIngredients: MedicationActiveIngredient[];
  pharmaceuticalForm: string | null;
  routeOfAdministration: string | null;
  overview: string | null;
  dosage: MedicationDosageInfo | null;
  commonSideEffects: string[] | null;
  precautions: string[] | null;
  tags: MedicationTag[];
  sources: MedicationSourceReference[];
}

export const MOCK_DETAILS_ERROR_ID = 'detayhata';

const MOCK_LATENCY_MS = 360;

export class MedicationDetailsAbortedError extends Error {
  constructor() {
    super('Medication details request was aborted.');
    this.name = 'MedicationDetailsAbortedError';
  }
}

export class MedicationNotFoundError extends Error {
  constructor(id: string) {
    super(`Medication record not found: ${id}`);
    this.name = 'MedicationNotFoundError';
  }
}

const MOCK_MEDICATION_DETAILS: Readonly<Record<string, MedicationDetails>> = {
  'med-parol-500-tablet': {
    id: 'med-parol-500-tablet',
    name: 'PAROL 500 mg Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Parasetamol', strength: '500 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Hafif ve orta şiddetli ağrılar (baş ağrısı, diş ağrısı, kas ağrısı) ile ateşin semptomatik tedavisinde kullanılır.',
    dosage: {
      commonDose: '1–2 tablet (500–1000 mg)',
      frequency: '4–6 saatte bir',
      maxDailyDose: '4.000 mg (8 tablet)',
    },
    commonSideEffects: [
      'Mide bulantısı ve hazımsızlık (seyrek)',
      'Deri döküntüsü veya kaşıntı',
      'Hafif uyku hali veya baş dönmesi',
    ],
    precautions: [
      'Karaciğer yetmezliği olan hastalar hekim kontrolü olmadan kullanmamalıdır.',
      'Parasetamol içeren diğer ilaçlarla eş zamanlı kullanımda günlük toplam doz aşılmamalıdır.',
      'Düzenli alkol kullanımı karaciğer hasarı riskini artırabilir.',
    ],
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
    sources: [
      {
        id: 'src-parol-500-kub',
        title: 'PAROL 500 mg Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
      {
        id: 'src-parol-500-kt',
        title: 'PAROL 500 mg Tablet — Kullanma Talimatı',
        publisher: 'Örnek Kaynak',
        documentType: 'KT',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-parol-120-susp': {
    id: 'med-parol-120-susp',
    name: 'PAROL 120 mg/5 mL Oral Süspansiyon',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Parasetamol', strength: '120 mg / 5 mL', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Oral Süspansiyon',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Çocuklarda hafif ve orta şiddetli ağrı ile ateşin semptomatik giderilmesinde kullanılan oral süspansiyondur.',
    dosage: {
      commonDose: '10–15 mg/kg (vücut ağırlığına göre)',
      frequency: '4–6 saatte bir',
      maxDailyDose: '60 mg/kg/gün',
    },
    commonSideEffects: ['Hafif mide rahatsızlığı', 'Alerjik deri döküntüsü (seyrek)'],
    precautions: [
      'Kullanmadan önce şişe iyice çalkalanmalıdır.',
      'Dozaj mutlaka çocuğun vücut ağırlığına göre ve ölçek kaşığı ile ayarlanmalıdır.',
      '3 günden uzun süren ateş durumunda hekime başvurulmalıdır.',
    ],
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
    sources: [
      {
        id: 'src-parol-susp-kub',
        title: 'PAROL 120 mg/5 mL Oral Süspansiyon — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-parol-plus-tablet': {
    id: 'med-parol-plus-tablet',
    name: 'PAROL PLUS 250/150/50 mg Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Parasetamol', strength: '250 mg', verificationStatus: 'verified' },
      { name: 'Propifenazon', strength: '150 mg', verificationStatus: 'verified' },
      { name: 'Kafein', strength: '50 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Baş ağrısı, diş ağrısı, adet sancısı ve kas-iskelet ağrılarının kısa süreli semptomatik tedavisinde kullanılan kombine ağrı kesicidir.',
    dosage: {
      commonDose: '1–2 tablet',
      frequency: 'Gerektiğinde 6–8 saatte bir',
      maxDailyDose: '6 tablet / gün',
    },
    commonSideEffects: [
      'Uykusuzluk veya çarpıntı (kafein içeriğine bağlı)',
      'Mide bulantısı ve mide yanması',
      'Ciltte kızarıklık veya kaşıntı (seyrek)',
    ],
    precautions: [
      'Kafein içerdiğinden akşam saatlerinde kullanım uyku düzenini etkileyebilir.',
      'Parasetamol veya pirazolon türevlerine duyarlılığı olanlarda kullanılmamalıdır.',
      'Uzun süreli ve hekim önerisi dışında düzenli kullanım önerilmez.',
    ],
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
    sources: [
      {
        id: 'src-parol-plus-kub',
        title: 'PAROL PLUS Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
      {
        id: 'src-parol-plus-kt',
        title: 'PAROL PLUS Tablet — Kullanma Talimatı',
        publisher: 'Örnek Kaynak',
        documentType: 'KT',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-augmentin-500-125': {
    id: 'med-augmentin-500-125',
    name: 'AUGMENTİN-BID 500/125 mg Film Kaplı Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Amoksisilin', strength: '500 mg', verificationStatus: 'verified' },
      { name: 'Klavulanik Asit', strength: '125 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Film Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Duyarlı bakterilerin yol açtığı solunum yolu, idrar yolu ve yumuşak doku enfeksiyonlarının tedavisinde kullanılan geniş spektrumlu antibiyotiktir.',
    dosage: {
      commonDose: '1 tablet (500/125 mg)',
      frequency: '12 saatte bir (veya hekim önerisine göre 8 saatte bir)',
      maxDailyDose: 'Hekim reçetesine göre belirlenir',
    },
    commonSideEffects: ['İshal', 'Mide bulantısı ve kusma', 'Mukokutanöz kandidiyazis (mantar)'],
    precautions: [
      'Penisilin veya beta-laktam alerjisi olan hastalarda kesinlikle kullanılmamalıdır.',
      'Mide hassasiyetini azaltmak için yemek başlangıcında alınması önerilir.',
      'Şikayetler azalsa dahi hekimin belirlediği tedavi süresi tamamlanmalıdır.',
    ],
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Enfeksiyon Tedavisi', tone: 'neutral', icon: 'pill' },
    ],
    sources: [
      {
        id: 'src-aug-500-kub',
        title: 'AUGMENTİN-BID 500/125 mg — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-augmentin-875-125': {
    id: 'med-augmentin-875-125',
    name: 'AUGMENTİN-BID 875/125 mg Film Kaplı Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Amoksisilin', strength: '875 mg', verificationStatus: 'verified' },
      { name: 'Klavulanik Asit', strength: '125 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Film Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Yetişkinlerde ve 40 kg üzeri çocuklarda bakteriyel enfeksiyonların tedavisinde kullanılan beta-laktam/beta-laktamaz inhibitörü kombinasyonudur.',
    dosage: {
      commonDose: '1 tablet (875/125 mg)',
      frequency: '12 saatte bir',
      maxDailyDose: '2 tablet / gün (1.750 mg amoksisilin)',
    },
    commonSideEffects: ['İshal', 'Bulantı ve karın rahatsızlığı', 'Deri döküntüsü'],
    precautions: [
      'Penisilin grubu antibiyotiklere alerjisi olanlarda kullanılmamalıdır.',
      'Böbrek yetmezliği durumunda doz ayarlaması gerekir.',
      'Tedavi sırasında şiddetli ve sulu ishal gelişirse hekime başvurulmalıdır.',
    ],
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Enfeksiyon Tedavisi', tone: 'neutral', icon: 'pill' },
    ],
    sources: [
      {
        id: 'src-aug-875-kub',
        title: 'AUGMENTİN-BID 875/125 mg — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
      {
        id: 'src-aug-875-kt',
        title: 'AUGMENTİN-BID 875/125 mg — Kullanma Talimatı',
        publisher: 'Örnek Kaynak',
        documentType: 'KT',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-augmentin-400-57-susp': {
    id: 'med-augmentin-400-57-susp',
    name: 'AUGMENTİN-BID 400/57 mg/5 mL Süspansiyon İçin Kuru Toz',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Amoksisilin', strength: '400 mg / 5 mL', verificationStatus: 'verified' },
      { name: 'Klavulanik Asit', strength: '57 mg / 5 mL', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Süspansiyon İçin Kuru Toz',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Pediatrik bakteriyel enfeksiyonların tedavisinde sulandırılarak oral süspansiyon şeklinde kullanılan antibiyotiktir.',
    dosage: {
      commonDose: '25/3.6 – 45/6.4 mg/kg/gün',
      frequency: '2 bölünmüş dozda (12 saatte bir)',
      maxDailyDose: 'Hekim reçetesine göre belirlenir',
    },
    commonSideEffects: ['İshal', 'Bulantı', 'Bebeklerde pişik veya mantar enfeksiyonu'],
    precautions: [
      'Sulandırıldıktan sonra buzdolabında (2–8 °C) saklanmalı ve 7 gün içinde tüketilmelidir.',
      'Her dozdan önce şişe iyice çalkalanmalıdır.',
    ],
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Pediatrik', tone: 'success', icon: 'water-outline' },
    ],
    sources: [
      {
        id: 'src-aug-400-kub',
        title: 'AUGMENTİN-BID 400/57 mg Süspansiyon — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-pedifen-100-syrup': {
    id: 'med-pedifen-100-syrup',
    name: 'PEDİFEN 100 mg/5 mL Pediatrik Şurup',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'İbuprofen', strength: '100 mg / 5 mL', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Şurup',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Çocuklarda ateş düşürücü, ağrı kesici ve iltihap giderici olarak kullanılan non-steroid antiinflamatuvar (NSAİİ) şuruptur.',
    dosage: {
      commonDose: '5–10 mg/kg',
      frequency: '6–8 saatte bir',
      maxDailyDose: '30–40 mg/kg/gün',
    },
    commonSideEffects: ['Mide bulantısı veya karın ağrısı', 'Hafif baş ağrısı veya baş dönmesi'],
    precautions: [
      'Mide hassasiyetini azaltmak için tok karnına verilmesi önerilir.',
      'Su çiçeği enfeksiyonu sırasında hekim onayı olmadan kullanılmamalıdır.',
    ],
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
    sources: [
      {
        id: 'src-pedifen-kub',
        title: 'PEDİFEN 100 mg/5 mL Şurup — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-nurofen-400-tablet': {
    id: 'med-nurofen-400-tablet',
    name: 'NUROFEN 400 mg Kaplı Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [{ name: 'İbuprofen', strength: '400 mg', verificationStatus: 'verified' }],
    pharmaceuticalForm: 'Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Ağrı, iltihap ve ateşin azaltılmasında kullanılan non-steroid antiinflamatuvar (NSAİİ) ilaçtır.',
    dosage: {
      commonDose: '200–400 mg (1 tablet)',
      frequency: '6–8 saatte bir',
      maxDailyDose: '1.200 mg / gün',
    },
    commonSideEffects: ['Mide rahatsızlığı (bulantı, hazımsızlık)', 'Baş ağrısı', 'Baş dönmesi'],
    precautions: [
      'Mide tahrişini azaltmak için yemekle birlikte veya tok karnına alınmalıdır.',
      'Hekim önerisi olmadan uzun süreli veya yüksek dozda kullanılmamalıdır.',
      'Mide ülseri, böbrek veya kalp rahatsızlığı öyküsü olanlar dikkatli kullanmalıdır.',
    ],
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'İltihap Giderici', tone: 'neutral', icon: 'water-outline' },
    ],
    sources: [
      {
        id: 'src-nurofen-kub',
        title: 'NUROFEN 400 mg Kaplı Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
      {
        id: 'src-nurofen-kt',
        title: 'NUROFEN 400 mg Kaplı Tablet — Kullanma Talimatı',
        publisher: 'Örnek Kaynak',
        documentType: 'KT',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-arveles-25-tablet': {
    id: 'med-arveles-25-tablet',
    name: 'ARVELES 25 mg Film Kaplı Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Deksketoprofen', strength: '25 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Film Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Kas-iskelet sistemi ağrıları, adet sancısı ve diş ağrısının kısa süreli semptomatik tedavisinde kullanılır.',
    dosage: {
      commonDose: '25 mg (1 tablet)',
      frequency: '8 saatte bir',
      maxDailyDose: '75 mg / gün (3 tablet)',
    },
    commonSideEffects: ['Mide bulantısı ve karın ağrısı', 'Hazımsızlık', 'İshal'],
    precautions: [
      'Aktif mide ülseri veya gastrointestinal kanama öyküsü olanlarda kullanılmamalıdır.',
      'Kısa süreli tedavi içindir; şikayetler devam ederse hekime danışılmalıdır.',
    ],
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'İltihap Giderici', tone: 'neutral', icon: 'water-outline' },
    ],
    sources: [
      {
        id: 'src-arveles-kub',
        title: 'ARVELES 25 mg Film Kaplı Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-majezik-100-tablet': {
    id: 'med-majezik-100-tablet',
    name: 'MAJEZİK 100 mg Film Kaplı Tablet',
    isMockData: true,
    verificationStatus: 'unverified',
    verificationNote: 'Bu kayıttaki bazı alanlar henüz resmi prospektüs ile doğrulanmamıştır.',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'unverified',
    },
    activeIngredients: [
      { name: 'Flurbiprofen', strength: '100 mg', verificationStatus: 'unverified' },
    ],
    pharmaceuticalForm: 'Film Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Eklem ve kas ağrıları, romatizmal yakınmalar ve iltihabi durumların semptomatik tedavisinde kullanılan NSAİİ preparattır.',
    dosage: {
      commonDose: '100 mg (1 tablet)',
      frequency: 'Günde 2–3 kez',
      maxDailyDose: '300 mg / gün',
    },
    commonSideEffects: ['Hazımsızlık ve mide yanması', 'Baş ağrısı', 'Hafif ödem'],
    precautions: null,
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'İltihap Giderici', tone: 'neutral', icon: 'water-outline' },
    ],
    sources: [
      {
        id: 'src-majezik-draft',
        title: 'MAJEZİK 100 mg — Otomatik Ayrıştırılmış Ön Kayıt',
        publisher: 'Örnek Veri Hattı',
        documentType: 'Ön Kayıt',
        verificationStatus: 'unverified',
      },
    ],
  },
  'med-abilify-5-tablet': {
    id: 'med-abilify-5-tablet',
    name: 'ABILIFY 5 mg Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [{ name: 'Aripiprazol', strength: '5 mg', verificationStatus: 'verified' }],
    pharmaceuticalForm: 'Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Psikiyatrik durumların tedavisinde yalnızca uzman hekim kontrolünde kullanılan atipik antipsikotik ilaçtır.',
    dosage: {
      commonDose: '5–15 mg',
      frequency: 'Günde 1 kez',
      maxDailyDose: '30 mg / gün',
    },
    commonSideEffects: ['Huzursuzluk (akatizi)', 'Uykusuzluk veya uyku hali', 'Baş ağrısı'],
    precautions: [
      'Hekim onayı olmadan doz değiştirilmemeli veya tedavi aniden bırakılmamalıdır.',
      'Tedavi sürecinde düzenli klinik takip önerilir.',
    ],
    tags: [{ label: 'Sinir Sistemi', tone: 'neutral', icon: 'shield-outline' }],
    sources: [
      {
        id: 'src-abilify-5-kub',
        title: 'ABILIFY 5 mg Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-abilify-10-tablet': {
    id: 'med-abilify-10-tablet',
    name: 'ABILIFY 10 mg Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [{ name: 'Aripiprazol', strength: '10 mg', verificationStatus: 'verified' }],
    pharmaceuticalForm: 'Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Psikiyatrik durumların tedavisinde yalnızca uzman hekim kontrolünde kullanılan atipik antipsikotik ilaçtır.',
    dosage: {
      commonDose: '10–15 mg',
      frequency: 'Günde 1 kez',
      maxDailyDose: '30 mg / gün',
    },
    commonSideEffects: ['Huzursuzluk (akatizi)', 'Baş dönmesi', 'Mide bulantısı'],
    precautions: [
      'Hekim onayı olmadan doz değiştirilmemeli veya tedavi aniden sonlandırılmamalıdır.',
      'Araç ve makine kullanırken olası uyku hali açısından dikkatli olunmalıdır.',
    ],
    tags: [{ label: 'Sinir Sistemi', tone: 'neutral', icon: 'shield-outline' }],
    sources: [
      {
        id: 'src-abilify-10-kub',
        title: 'ABILIFY 10 mg Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-klacid-500-tablet': {
    id: 'med-klacid-500-tablet',
    name: 'KLACİD 500 mg Film Kaplı Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Klaritromisin', strength: '500 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Film Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Üst ve alt solunum yolu enfeksiyonları ile yumuşak doku enfeksiyonlarında kullanılan makrolid grubu antibiyotiktir.',
    dosage: {
      commonDose: '500 mg (1 tablet)',
      frequency: '12 saatte bir',
      maxDailyDose: '1.000 mg / gün',
    },
    commonSideEffects: ['Ağızda tat değişikliği', 'Mide bulantısı veya ishal', 'Baş ağrısı'],
    precautions: [
      'Makrolid grubu antibiyotiklere aşırı duyarlılığı olanlarda kullanılmamalıdır.',
      'Kalp ritmi (QT uzaması) riski olan hastalarda hekim değerlendirmesi gereklidir.',
    ],
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Solunum Yolu', tone: 'neutral', icon: 'water-outline' },
    ],
    sources: [
      {
        id: 'src-klacid-kub',
        title: 'KLACİD 500 mg Film Kaplı Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-ventolin-100-inhaler': {
    id: 'med-ventolin-100-inhaler',
    name: 'VENTOLİN 100 mcg İnhalasyon Aerosolu',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Salbutamol', strength: '100 mcg / doz', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'İnhalasyon Aerosolu',
    routeOfAdministration: 'İnhalasyon (Solunum Yoluyla)',
    overview:
      'Astım ve bronkospazm belirtilerinin hızlı giderilmesinde ve egzersize bağlı bronkospazmın önlenmesinde kullanılan kısa etkili bronkodilatördür.',
    dosage: {
      commonDose: '1–2 puf (100–200 mcg)',
      frequency: 'Gerektiğinde (4–6 saatte bir)',
      maxDailyDose: '8 puf (800 mcg) / gün',
    },
    commonSideEffects: ['Ellerde hafif titreme (tremor)', 'Baş ağrısı', 'Çarpıntı (taşikardi)'],
    precautions: [
      'Kurtarıcı inhaler ihtiyacında ani artış astım kontrolünün kötüleştiğini gösterebilir; hekime başvurulmalıdır.',
      'Uygulama öncesi inhalasyon cihazı iyice çalkalanmalıdır.',
    ],
    tags: [
      { label: 'Solunum Yolu', tone: 'primary', icon: 'water-outline' },
      { label: 'Bronkodilatör', tone: 'success', icon: 'shield-outline' },
    ],
    sources: [
      {
        id: 'src-ventolin-kub',
        title: 'VENTOLİN 100 mcg İnhalasyon Aerosolu — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-coraspin-100-tablet': {
    id: 'med-coraspin-100-tablet',
    name: 'CORASPİN 100 mg Enterik Kaplı Tablet',
    isMockData: true,
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Asetilsalisilik Asit', strength: '100 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Enterik Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview:
      'Kardiyovasküler koruma amaçlı hekim kontrolünde kullanılan düşük doz antitrombotik (kan sulandırıcı) ilaçtır.',
    dosage: {
      commonDose: '100 mg (1 tablet)',
      frequency: 'Günde 1 kez',
      maxDailyDose: 'Hekim önerisine göre belirlenir',
    },
    commonSideEffects: ['Mide yanması veya hazımsızlık', 'Kolay morarma veya hafif kanama eğilimi'],
    precautions: [
      'Enterik kaplı tablet kırılmadan, ezilmeden ve çiğnenmeden bütün olarak yutulmalıdır.',
      'Planlı cerrahi veya diş işlemleri öncesinde hekime düzenli kullanım bilgisi verilmelidir.',
    ],
    tags: [{ label: 'Kalp Koruması', tone: 'primary', icon: 'heart-outline' }],
    sources: [
      {
        id: 'src-coraspin-kub',
        title: 'CORASPİN 100 mg Enterik Kaplı Tablet — Kısa Ürün Bilgisi',
        publisher: 'Örnek Kaynak',
        documentType: 'KÜB',
        verificationStatus: 'verified',
      },
    ],
  },
  'med-becozyme-c-forte': {
    id: 'med-becozyme-c-forte',
    name: 'BECOZYME-C FORTE Lak Tablet',
    isMockData: true,
    verificationStatus: 'missing',
    verificationNote:
      'Bu ilaç kaydı için henüz doğrulanmış prospektüs eşleştirmesi yapılmamıştır; bazı alanlar sistemde mevcut değildir.',
    fieldVerification: {
      name: 'unverified',
      pharmaceuticalForm: 'unverified',
      routeOfAdministration: 'missing',
    },
    activeIngredients: [
      { name: 'B Vitamini Kompleksi', strength: null, verificationStatus: 'unverified' },
      { name: 'Askorbik Asit', strength: null, verificationStatus: 'missing' },
    ],
    pharmaceuticalForm: 'Lak Tablet',
    routeOfAdministration: null,
    overview: 'B grubu vitaminler ve C vitamini desteğinde kullanılan kombinasyon preparattır.',
    dosage: null,
    commonSideEffects: null,
    precautions: [
      'Önerilen günlük vitamin desteğini aşmadan hekim veya eczacı danışmanlığıyla kullanınız.',
    ],
    tags: [{ label: 'Vitamin Desteği', tone: 'success', icon: 'leaf' }],
    sources: [],
  },
};

/**
 * Own-property-only Map lookup prevents inherited Object.prototype keys
 * (e.g. "constructor", "toString", "__proto__") from resolving as medication records.
 */
const MOCK_MEDICATION_DETAILS_BY_ID = new Map<string, MedicationDetails>(
  Object.entries(MOCK_MEDICATION_DETAILS),
);

function delayWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new MedicationDetailsAbortedError());
      return;
    }

    const onAbort = () => {
      clearTimeout(timeoutId);
      reject(new MedicationDetailsAbortedError());
    };

    const timeoutId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Fetches medication details using local mock records aligned with the planned backend DTO.
 * Replace this implementation body with apiRequest(...) from '@/services/api' once backend
 * endpoints are integrated.
 */
export async function getMedicationDetails(
  id: string,
  signal?: AbortSignal,
): Promise<MedicationDetails> {
  await delayWithSignal(MOCK_LATENCY_MS, signal);

  const normalizedId = id.trim();

  if (normalizedId === MOCK_DETAILS_ERROR_ID) {
    throw new ApiError('Simulated medication details error for UI verification.', {
      code: 'NETWORK_ERROR',
      userMessage:
        'İlaç detay bilgileri şu anda yüklenemiyor. Lütfen bağlantınızı kontrol edip tekrar deneyin.',
    });
  }

  const record = MOCK_MEDICATION_DETAILS_BY_ID.get(normalizedId);
  if (!record) {
    throw new MedicationNotFoundError(normalizedId);
  }

  return record;
}
