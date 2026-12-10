import { ApiError } from '@/services/api';
import { toSearchableText } from '@/services/medicationSearchValidation';

export type MedicationSearchFilter = 'name' | 'activeIngredient';
export type MedicationSortOption = 'relevance' | 'nameAsc' | 'nameDesc';
export type MedicationTagTone = 'primary' | 'success' | 'neutral';
export type MedicationTagIcon =
  'pill' | 'thermometer' | 'shield-outline' | 'heart-outline' | 'water-outline' | 'leaf';

export interface MedicationTag {
  label: string;
  tone: MedicationTagTone;
  icon: MedicationTagIcon;
}

export interface MedicationSearchItem {
  id: string;
  name: string;
  activeIngredients: string[];
  strength?: string;
  pharmaceuticalForm?: string;
  summary?: string;
  tags?: MedicationTag[];
}

export interface MedicationSearchParams {
  query: string;
  filter?: MedicationSearchFilter;
  sortBy?: MedicationSortOption;
  signal?: AbortSignal;
}

export interface MedicationSearchResult {
  items: MedicationSearchItem[];
  totalCount: number;
  query: string;
  filter: MedicationSearchFilter;
  sortBy: MedicationSortOption;
}

export const MOCK_SEARCH_ERROR_QUERY = 'hata';
export const MOCK_DETAILS_ERROR_QUERY = 'detayhata';

export const QUICK_SEARCH_EXAMPLES: Record<MedicationSearchFilter, readonly string[]> = {
  name: ['Parol', 'Augmentin', 'Pedifen', 'Arveles', 'Abilify'],
  activeIngredient: ['Parasetamol', 'İbuprofen', 'Amoksisilin', 'Aripiprazol', 'Salbutamol'],
};

const MOCK_LATENCY_MS = 380;

export class SearchAbortedError extends Error {
  constructor() {
    super('Medication search request was aborted.');
    this.name = 'SearchAbortedError';
  }
}

const MOCK_MEDICATIONS: readonly MedicationSearchItem[] = [
  {
    id: 'med-parol-500-tablet',
    name: 'PAROL 500 mg Tablet',
    activeIngredients: ['Parasetamol'],
    strength: '500 mg',
    pharmaceuticalForm: 'Tablet',
    summary: 'Hafif ve orta şiddetli ağrılar ile ateşin semptomatik tedavisinde kullanılır.',
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
  },
  {
    id: 'med-parol-120-susp',
    name: 'PAROL 120 mg/5 mL Oral Süspansiyon',
    activeIngredients: ['Parasetamol'],
    strength: '120 mg / 5 mL',
    pharmaceuticalForm: 'Oral Süspansiyon',
    summary: 'Çocuklarda hafif ve orta şiddetli ağrı ve ateşin giderilmesinde kullanılır.',
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
  },
  {
    id: 'med-parol-plus-tablet',
    name: 'PAROL PLUS 250/150/50 mg Tablet',
    activeIngredients: ['Parasetamol', 'Propifenazon', 'Kafein'],
    strength: '250 mg / 150 mg / 50 mg',
    pharmaceuticalForm: 'Tablet',
    summary: 'Baş ağrısı, diş ağrısı ve kas ağrılarının semptomatik tedavisinde kullanılır.',
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
  },
  {
    id: 'med-augmentin-500-125',
    name: 'AUGMENTİN-BID 500/125 mg Film Kaplı Tablet',
    activeIngredients: ['Amoksisilin', 'Klavulanik Asit'],
    strength: '500 mg / 125 mg',
    pharmaceuticalForm: 'Film Kaplı Tablet',
    summary:
      'Duyarlı bakterilerin neden olduğu enfeksiyonların tedavisinde kullanılan antibiyotik.',
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Enfeksiyon Tedavisi', tone: 'neutral', icon: 'pill' },
    ],
  },
  {
    id: 'med-augmentin-875-125',
    name: 'AUGMENTİN-BID 875/125 mg Film Kaplı Tablet',
    activeIngredients: ['Amoksisilin', 'Klavulanik Asit'],
    strength: '875 mg / 125 mg',
    pharmaceuticalForm: 'Film Kaplı Tablet',
    summary:
      'Yetişkinlerde bakteriyel enfeksiyonların tedavisinde kullanılan geniş spektrumlu antibiyotik.',
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Enfeksiyon Tedavisi', tone: 'neutral', icon: 'pill' },
    ],
  },
  {
    id: 'med-augmentin-400-57-susp',
    name: 'AUGMENTİN-BID 400/57 mg/5 mL Süspansiyon İçin Kuru Toz',
    activeIngredients: ['Amoksisilin', 'Klavulanik Asit'],
    strength: '400 mg / 57 mg (5 mL)',
    pharmaceuticalForm: 'Süspansiyon İçin Kuru Toz',
    summary: 'Pediatrik bakteriyel enfeksiyonların tedavisinde oral süspansiyon olarak kullanılır.',
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Pediatrik', tone: 'success', icon: 'water-outline' },
    ],
  },
  {
    id: 'med-pedifen-100-syrup',
    name: 'PEDİFEN 100 mg/5 mL Pediatrik Şurup',
    activeIngredients: ['İbuprofen'],
    strength: '100 mg / 5 mL',
    pharmaceuticalForm: 'Şurup',
    summary: 'Çocuklarda ateş düşürücü, ağrı kesici ve iltihap giderici olarak kullanılır.',
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'Ateş Düşürücü', tone: 'success', icon: 'thermometer' },
    ],
  },
  {
    id: 'med-nurofen-400-tablet',
    name: 'NUROFEN 400 mg Kaplı Tablet',
    activeIngredients: ['İbuprofen'],
    strength: '400 mg',
    pharmaceuticalForm: 'Kaplı Tablet',
    summary: 'Ağrı, iltihap ve ateşin azaltılmasında kullanılan non-steroid antiinflamatuvar ilaç.',
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'İltihap Giderici', tone: 'neutral', icon: 'water-outline' },
    ],
  },
  {
    id: 'med-arveles-25-tablet',
    name: 'ARVELES 25 mg Film Kaplı Tablet',
    activeIngredients: ['Deksketoprofen'],
    strength: '25 mg',
    pharmaceuticalForm: 'Film Kaplı Tablet',
    summary:
      'Kas-iskelet ağrıları, adet sancısı ve diş ağrısının kısa süreli tedavisinde kullanılır.',
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'İltihap Giderici', tone: 'neutral', icon: 'water-outline' },
    ],
  },
  {
    id: 'med-majezik-100-tablet',
    name: 'MAJEZİK 100 mg Film Kaplı Tablet',
    activeIngredients: ['Flurbiprofen'],
    strength: '100 mg',
    pharmaceuticalForm: 'Film Kaplı Tablet',
    summary: 'Eklem ve kas ağrıları ile iltihabi durumların semptomatik tedavisinde kullanılır.',
    tags: [
      { label: 'Ağrı Kesici', tone: 'primary', icon: 'pill' },
      { label: 'İltihap Giderici', tone: 'neutral', icon: 'water-outline' },
    ],
  },
  {
    id: 'med-abilify-5-tablet',
    name: 'ABILIFY 5 mg Tablet',
    activeIngredients: ['Aripiprazol'],
    strength: '5 mg',
    pharmaceuticalForm: 'Tablet',
    summary: 'Psikiyatrik durumların tedavisinde hekim kontrolünde kullanılan atipik antipsikotik.',
    tags: [{ label: 'Sinir Sistemi', tone: 'neutral', icon: 'shield-outline' }],
  },
  {
    id: 'med-abilify-10-tablet',
    name: 'ABILIFY 10 mg Tablet',
    activeIngredients: ['Aripiprazol'],
    strength: '10 mg',
    pharmaceuticalForm: 'Tablet',
    summary: 'Psikiyatrik durumların tedavisinde hekim kontrolünde kullanılan atipik antipsikotik.',
    tags: [{ label: 'Sinir Sistemi', tone: 'neutral', icon: 'shield-outline' }],
  },
  {
    id: 'med-klacid-500-tablet',
    name: 'KLACİD 500 mg Film Kaplı Tablet',
    activeIngredients: ['Klaritromisin'],
    strength: '500 mg',
    pharmaceuticalForm: 'Film Kaplı Tablet',
    summary: 'Solunum yolu ve yumuşak doku enfeksiyonlarında kullanılan makrolid antibiyotik.',
    tags: [
      { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
      { label: 'Solunum Yolu', tone: 'neutral', icon: 'water-outline' },
    ],
  },
  {
    id: 'med-ventolin-100-inhaler',
    name: 'VENTOLİN 100 mcg İnhalasyon Aerosolu',
    activeIngredients: ['Salbutamol'],
    strength: '100 mcg / doz',
    pharmaceuticalForm: 'İnhalasyon Aerosolu',
    summary: 'Astım ve bronkospazm belirtilerinin hızlı giderilmesinde kullanılan bronkodilatör.',
    tags: [
      { label: 'Solunum Yolu', tone: 'primary', icon: 'water-outline' },
      { label: 'Bronkodilatör', tone: 'success', icon: 'shield-outline' },
    ],
  },
  {
    id: 'med-coraspin-100-tablet',
    name: 'CORASPİN 100 mg Enterik Kaplı Tablet',
    activeIngredients: ['Asetilsalisilik Asit'],
    strength: '100 mg',
    pharmaceuticalForm: 'Enterik Kaplı Tablet',
    summary: 'Kardiyovasküler koruma amaçlı hekim kontrolünde kullanılan düşük doz antitrombotik.',
    tags: [{ label: 'Kalp Koruması', tone: 'primary', icon: 'heart-outline' }],
  },
  {
    id: 'med-becozyme-c-forte',
    name: 'BECOZYME-C FORTE Lak Tablet',
    activeIngredients: ['B Vitamini Kompleksi', 'Askorbik Asit'],
    pharmaceuticalForm: 'Lak Tablet',
    summary: 'B grubu vitaminler ve C vitamini desteğinde kullanılan kombinasyon preparat.',
    tags: [{ label: 'Vitamin Desteği', tone: 'success', icon: 'leaf' }],
  },
];

function delayWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new SearchAbortedError());
      return;
    }

    const onAbort = () => {
      clearTimeout(timeoutId);
      reject(new SearchAbortedError());
    };

    const timeoutId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function getRelevanceScore(item: MedicationSearchItem, searchableQuery: string): number {
  const searchableName = toSearchableText(item.name);
  const searchableIngredients = item.activeIngredients.map(toSearchableText);

  if (searchableName.startsWith(searchableQuery)) {
    return 4;
  }
  if (searchableIngredients.some((ingredient) => ingredient.startsWith(searchableQuery))) {
    return 3;
  }
  if (searchableName.includes(searchableQuery)) {
    return 2;
  }
  if (searchableIngredients.some((ingredient) => ingredient.includes(searchableQuery))) {
    return 1;
  }
  return 0;
}

function matchesMedication(
  item: MedicationSearchItem,
  searchableQuery: string,
  filter: MedicationSearchFilter,
): boolean {
  if (filter === 'activeIngredient') {
    return item.activeIngredients.some((ingredient) =>
      toSearchableText(ingredient).includes(searchableQuery),
    );
  }

  return toSearchableText(item.name).includes(searchableQuery);
}

export function sortMedications(
  items: readonly MedicationSearchItem[],
  query: string,
  sortBy: MedicationSortOption,
): MedicationSearchItem[] {
  const copy = [...items];

  if (sortBy === 'nameAsc') {
    return copy.sort((a, b) => a.name.localeCompare(b.name, 'tr-TR'));
  }

  if (sortBy === 'nameDesc') {
    return copy.sort((a, b) => b.name.localeCompare(a.name, 'tr-TR'));
  }

  const searchableQuery = toSearchableText(query);
  return copy.sort((a, b) => {
    const scoreDiff = getRelevanceScore(b, searchableQuery) - getRelevanceScore(a, searchableQuery);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    return a.name.localeCompare(b.name, 'tr-TR');
  });
}

/**
 * Searches medications using local mock TİTCK records.
 * When backend integration (17-c) is ready, replace this implementation body with
 * apiRequest(...) from '@/services/api' without changing the UI contract.
 */
export async function searchMedications({
  query,
  filter = 'name',
  sortBy = 'relevance',
  signal,
}: MedicationSearchParams): Promise<MedicationSearchResult> {
  await delayWithSignal(MOCK_LATENCY_MS, signal);

  const searchableQuery = toSearchableText(query);

  if (searchableQuery === MOCK_SEARCH_ERROR_QUERY) {
    throw new ApiError('Simulated medication search error for UI verification.', {
      code: 'NETWORK_ERROR',
      userMessage:
        'İlaç arama servisine şu anda ulaşılamıyor. Lütfen bağlantınızı kontrol edip tekrar deneyin.',
    });
  }

  if (searchableQuery === MOCK_DETAILS_ERROR_QUERY) {
    return {
      items: [
        {
          id: MOCK_DETAILS_ERROR_QUERY,
          name: 'Hata Durumu Test Kaydı',
          activeIngredients: ['Test'],
          pharmaceuticalForm: 'Tablet',
          summary: 'İlaç detay ekranındaki hata ve tekrar dene akışını doğrulamak için test kaydı.',
        },
      ],
      totalCount: 1,
      query,
      filter,
      sortBy,
    };
  }

  const matchedItems = MOCK_MEDICATIONS.filter((item) =>
    matchesMedication(item, searchableQuery, filter),
  );
  const sortedItems = sortMedications(matchedItems, query, sortBy);

  return {
    items: sortedItems,
    totalCount: sortedItems.length,
    query,
    filter,
    sortBy,
  };
}
