import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  useWindowDimensions,
  View,
} from 'react-native';
import { useIsDesktop } from '@/components/AppShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import { ApiError } from '@/services/api';
import {
  QUICK_SEARCH_EXAMPLES,
  SearchAbortedError,
  searchMedications,
  sortMedications,
  type MedicationSearchFilter,
  type MedicationSearchItem,
  type MedicationSortOption,
  type MedicationTagTone,
} from '@/services/medicationSearch';
import {
  toSearchableText,
  validateMedicationSearchQuery,
} from '@/services/medicationSearchValidation';

type SearchState =
  | { status: 'idle' }
  | { status: 'invalid'; message: string }
  | { status: 'loading'; query: string; filter: MedicationSearchFilter }
  | { status: 'empty'; query: string; filter: MedicationSearchFilter }
  | { status: 'error'; query: string; filter: MedicationSearchFilter; message: string }
  | {
      status: 'success';
      query: string;
      filter: MedicationSearchFilter;
      items: MedicationSearchItem[];
      totalCount: number;
    };

interface FilterOption {
  value: MedicationSearchFilter;
  label: string;
}

interface SortOption {
  value: MedicationSortOption;
  label: string;
}

const FILTER_OPTIONS: readonly FilterOption[] = [
  { value: 'name', label: 'İlaç Adı' },
  { value: 'activeIngredient', label: 'Etken Madde' },
];

const SORT_OPTIONS: readonly SortOption[] = [
  { value: 'relevance', label: 'Varsayılan' },
  { value: 'nameAsc', label: 'Ada Göre (A-Z)' },
  { value: 'nameDesc', label: 'Ada Göre (Z-A)' },
];

const WIDE_CARD_BREAKPOINT = 1024;

function formatMedicationMeta(item: MedicationSearchItem): string | null {
  const parts = [item.pharmaceuticalForm, item.strength].filter((part): part is string =>
    Boolean(part && part.trim().length > 0),
  );
  return parts.length > 0 ? parts.join(' • ') : null;
}

function getMedicationIcon(form?: string): 'pill' | 'bottle-tonic-outline' {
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

function getFilterLabel(filter: MedicationSearchFilter): string {
  return filter === 'activeIngredient' ? 'Etken Madde' : 'İlaç Adı';
}

function getSortLabel(sortBy: MedicationSortOption): string {
  const matched = SORT_OPTIONS.find((option) => option.value === sortBy);
  return matched ? matched.label : 'Varsayılan';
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

export default function MedicationSearchScreen() {
  const isDesktop = useIsDesktop();
  const { width } = useWindowDimensions();
  const isWideDesktop = isDesktop && width >= WIDE_CARD_BREAKPOINT;

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<MedicationSearchFilter>('name');
  const [sortBy, setSortBy] = useState<MedicationSortOption>('relevance');
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [hasPendingInput, setHasPendingInput] = useState(true);
  const [searchState, setSearchState] = useState<SearchState>({ status: 'idle' });
  const [selectedMedication, setSelectedMedication] = useState<MedicationSearchItem | null>(null);

  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const activeControllerRef = useRef<AbortController | null>(null);

  const abortActiveRequest = useCallback(() => {
    if (activeControllerRef.current !== null) {
      activeControllerRef.current.abort();
      activeControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      abortActiveRequest();
    };
  }, [abortActiveRequest]);

  const runSearch = useCallback(
    async (
      rawQuery: string,
      activeFilter: MedicationSearchFilter,
      activeSort: MedicationSortOption,
      options?: { resetSortOnComplete?: boolean },
    ) => {
      abortActiveRequest();
      setIsSortMenuOpen(false);

      const validation = validateMedicationSearchQuery(rawQuery);
      if (!validation.valid) {
        setSelectedMedication(null);
        setHasPendingInput(true);
        setSearchState({ status: 'invalid', message: validation.message });
        return;
      }

      const controller = new AbortController();
      activeControllerRef.current = controller;
      setHasPendingInput(false);

      setSearchState({
        status: 'loading',
        query: validation.normalizedQuery,
        filter: activeFilter,
      });

      try {
        const result = await searchMedications({
          query: validation.normalizedQuery,
          filter: activeFilter,
          sortBy: activeSort,
          signal: controller.signal,
        });

        if (controller.signal.aborted) {
          return;
        }

        if (options?.resetSortOnComplete) {
          setSortBy('relevance');
        }

        if (result.items.length === 0) {
          setSelectedMedication(null);
          setSearchState({
            status: 'empty',
            query: result.query,
            filter: result.filter,
          });
          return;
        }

        setSelectedMedication((prev) =>
          prev && result.items.some((item) => item.id === prev.id) ? prev : null,
        );
        setSearchState({
          status: 'success',
          query: result.query,
          filter: result.filter,
          items: result.items,
          totalCount: result.totalCount,
        });
      } catch (error) {
        if (error instanceof SearchAbortedError || controller.signal.aborted) {
          return;
        }

        const message =
          error instanceof ApiError
            ? error.userMessage
            : 'İlaç araması sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';

        setSelectedMedication(null);
        setSearchState({
          status: 'error',
          query: validation.normalizedQuery,
          filter: activeFilter,
          message,
        });
      }
    },
    [abortActiveRequest],
  );

  const displayedItems = useMemo(() => {
    if (searchState.status !== 'success') {
      return [];
    }
    return sortMedications(searchState.items, searchState.query, sortBy);
  }, [searchState, sortBy]);

  const handleQueryChange = (nextText: string) => {
    setQuery(nextText);
    abortActiveRequest();
    setIsSortMenuOpen(false);
    setHasPendingInput(true);

    if (nextText.trim().length === 0) {
      setSelectedMedication(null);
      setSearchState({ status: 'idle' });
      return;
    }

    const validation = validateMedicationSearchQuery(nextText);
    if (!validation.valid && validation.reason === 'invalid-chars') {
      setSelectedMedication(null);
      setSearchState({ status: 'invalid', message: validation.message });
      return;
    }

    setSearchState((prev) =>
      prev.status === 'invalid' || prev.status === 'error' || prev.status === 'loading'
        ? { status: 'idle' }
        : prev,
    );
  };

  const handleSubmitSearch = () => {
    Keyboard.dismiss();
    void runSearch(query, filter, 'relevance', { resetSortOnComplete: true });
  };

  const handleClearSearch = () => {
    abortActiveRequest();
    setIsSortMenuOpen(false);
    setQuery('');
    setSortBy('relevance');
    setSelectedMedication(null);
    setHasPendingInput(true);
    setSearchState({ status: 'idle' });
    inputRef.current?.focus();
  };

  const handleFilterChange = (nextFilter: MedicationSearchFilter) => {
    if (nextFilter === filter) {
      return;
    }

    setIsSortMenuOpen(false);
    setFilter(nextFilter);

    if (query.trim().length > 0 && !hasPendingInput) {
      void runSearch(query, nextFilter, sortBy);
    }
  };

  const handleSortSelect = (nextSort: MedicationSortOption) => {
    setSortBy(nextSort);
    setIsSortMenuOpen(false);
  };

  const handleQuickSearch = (example: string) => {
    Keyboard.dismiss();
    setQuery(example);
    void runSearch(example, filter, 'relevance', { resetSortOnComplete: true });
  };

  const handleRetry = () => {
    void runSearch(query, filter, sortBy);
  };

  const handleSelectMedication = (item: MedicationSearchItem) => {
    // Future navigation: router.push(`/medications/${item.id}`) once Medication Details is added.
    setIsSortMenuOpen(false);
    setSelectedMedication(item);
  };

  const isInvalid = searchState.status === 'invalid';
  const isLoading = searchState.status === 'loading';
  const showMobileSearchButton = !isDesktop && hasPendingInput;
  const quickExamples = QUICK_SEARCH_EXAMPLES[filter];
  const searchPlaceholder =
    filter === 'activeIngredient'
      ? 'Etken madde girin (ör. Parasetamol, İbuprofen)'
      : 'İlaç adı girin (ör. Parol, Augmentin)';

  const renderResultCard = (item: MedicationSearchItem) => {
    const isSelected = selectedMedication?.id === item.id;
    const metaText = formatMedicationMeta(item);
    const ingredientsLabel = item.activeIngredients.join(', ');
    const iconName = getMedicationIcon(item.pharmaceuticalForm);
    const tags = item.tags ?? [];

    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityLabel={`${item.name} ilacını seç`}
        accessibilityState={{ selected: isSelected }}
        onPress={() => handleSelectMedication(item)}
        style={({ pressed }) => [
          styles.resultCard,
          isDesktop && styles.resultCardDesktop,
          isWideDesktop && styles.resultCardWide,
          isSelected && styles.resultCardSelected,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.resultMain}>
          <View
            style={[
              styles.resultIconBox,
              isDesktop && styles.resultIconBoxDesktop,
              isSelected && styles.resultIconBoxSelected,
            ]}
          >
            <MaterialCommunityIcons
              name={iconName}
              size={isDesktop ? 26 : 22}
              color={Colors.primary}
            />
          </View>

          <View style={[styles.resultTextGroup, isDesktop && styles.resultTextGroupDesktop]}>
            <Text style={[styles.resultName, isDesktop && styles.resultNameDesktop]}>
              {item.name}
            </Text>

            {ingredientsLabel.length > 0 && (
              <Text style={styles.resultIngredients}>Etken Madde: {ingredientsLabel}</Text>
            )}

            {metaText && !isDesktop && <Text style={styles.resultMeta}>{metaText}</Text>}

            {isDesktop && item.summary && <Text style={styles.resultSummary}>{item.summary}</Text>}

            {isDesktop && metaText && <Text style={styles.resultMetaDesktop}>{metaText}</Text>}

            {isDesktop && !isWideDesktop && tags.length > 0 && (
              <View style={styles.tagsWrapRow}>
                {tags.map((tag) => {
                  const palette = getTagColors(tag.tone);
                  return (
                    <View
                      key={tag.label}
                      style={[styles.tagPill, { backgroundColor: palette.background }]}
                    >
                      <MaterialCommunityIcons name={tag.icon} size={14} color={palette.icon} />
                      <Text style={[styles.tagPillText, { color: palette.text }]}>{tag.label}</Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>

        {isWideDesktop && tags.length > 0 && (
          <View style={styles.tagsColumn}>
            {tags.map((tag) => {
              const palette = getTagColors(tag.tone);
              return (
                <View
                  key={tag.label}
                  style={[styles.tagPill, { backgroundColor: palette.background }]}
                >
                  <MaterialCommunityIcons name={tag.icon} size={14} color={palette.icon} />
                  <Text style={[styles.tagPillText, { color: palette.text }]}>{tag.label}</Text>
                </View>
              );
            })}
          </View>
        )}

        {isDesktop ? (
          <View style={[styles.detailsPill, isSelected && styles.detailsPillSelected]}>
            <Text style={[styles.detailsPillText, isSelected && styles.detailsPillTextSelected]}>
              Detayları Gör
            </Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={isSelected ? Colors.white : Colors.primary}
            />
          </View>
        ) : (
          <Ionicons
            name="chevron-forward"
            size={20}
            color={isSelected ? Colors.primary : Colors.textSecondary}
          />
        )}
      </Pressable>
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={styles.container}>
        <ScreenHeader
          title="İlaç Arama"
          subtitle={
            isDesktop
              ? 'İlaç bilgilerini, etken maddelerini, formlarını ve dozlarını arayın.'
              : undefined
          }
          showBack
          backFallback="/home"
          hideBackOnDesktop
        />

        <View style={[styles.searchArea, isDesktop && styles.searchPanelDesktop]}>
          <View style={styles.searchRow}>
            <View
              style={[
                styles.inputWrapper,
                isInputFocused && !isInvalid && styles.inputWrapperFocused,
                isInvalid && styles.inputWrapperWarning,
              ]}
            >
              <Ionicons
                name="search-outline"
                size={20}
                color={
                  isInvalid
                    ? Colors.warning
                    : isInputFocused
                      ? Colors.primary
                      : Colors.textSecondary
                }
              />
              <TextInput
                ref={inputRef}
                value={query}
                onChangeText={handleQueryChange}
                onSubmitEditing={handleSubmitSearch}
                onFocus={() => {
                  setIsInputFocused(true);
                  setIsSortMenuOpen(false);
                }}
                onBlur={() => setIsInputFocused(false)}
                placeholder={searchPlaceholder}
                placeholderTextColor={Colors.textSecondary}
                returnKeyType="search"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="İlaç adı veya etken madde arama alanı"
                style={[styles.textInput, webNoOutlineStyle]}
              />
              {query.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Arama metnini temizle"
                  onPress={handleClearSearch}
                  style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
                >
                  <Ionicons name="close" size={20} color={Colors.textSecondary} />
                </Pressable>
              )}
            </View>

            {isDesktop && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="İlaç ara"
                disabled={isLoading}
                onPress={handleSubmitSearch}
                style={({ pressed }) => [
                  styles.searchButton,
                  isLoading && styles.buttonDisabled,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.searchButtonText}>Ara</Text>
              </Pressable>
            )}
          </View>

          {searchState.status === 'invalid' && (
            <View accessibilityLiveRegion="polite" style={styles.inlineWarning}>
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={Colors.warning}
                style={styles.inlineWarningIcon}
              />
              <Text style={styles.inlineWarningText}>{searchState.message}</Text>
            </View>
          )}

          <View style={styles.filterRow}>
            <Text style={styles.filterLabel}>Arama türü:</Text>
            <View style={styles.filterChips}>
              {FILTER_OPTIONS.map((option) => {
                const isActive = filter === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityLabel={`${option.label} filtresini seç`}
                    accessibilityState={{ selected: isActive }}
                    onPress={() => handleFilterChange(option.value)}
                    style={({ pressed }) => [
                      styles.filterChip,
                      isDesktop && styles.filterChipDesktop,
                      isActive && styles.filterChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {showMobileSearchButton && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="İlaç ara"
              disabled={isLoading}
              onPress={handleSubmitSearch}
              style={({ pressed }) => [
                styles.mobileSearchButton,
                isLoading && styles.buttonDisabled,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="search-outline" size={18} color={Colors.white} />
              <Text style={styles.searchButtonText}>Ara</Text>
            </Pressable>
          )}
        </View>

        {searchState.status === 'idle' && (
          <View style={styles.stateCard}>
            <View style={styles.stateIconBox}>
              <MaterialCommunityIcons name="pill" size={26} color={Colors.primary} />
            </View>
            <Text style={styles.stateTitle}>İlaç veya etken madde aramaya başlayın</Text>
            <Text style={styles.stateDescription}>
              {filter === 'activeIngredient'
                ? 'Etken madde adını (ör. Parasetamol, İbuprofen) yazarak örnek ilaç kayıtları içinde arama yapabilirsiniz.'
                : 'Ticari ilaç adını (ör. Parol, Augmentin) yazarak örnek ilaç kayıtları içinde arama yapabilirsiniz.'}
            </Text>

            <View style={styles.quickSection}>
              <Text style={styles.quickLabel}>Hızlı örnek aramalar:</Text>
              <View style={styles.quickChips}>
                {quickExamples.map((example) => (
                  <Pressable
                    key={example}
                    accessibilityRole="button"
                    accessibilityLabel={`${example} için hızlı arama yap`}
                    onPress={() => handleQuickSearch(example)}
                    style={({ pressed }) => [
                      styles.quickChip,
                      isDesktop && styles.quickChipDesktop,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.quickChipText}>{example}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        )}

        {searchState.status === 'loading' && (
          <View accessibilityLiveRegion="polite" style={styles.stateCard}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.stateTitle}>İlaçlar aranıyor...</Text>
            <Text style={styles.stateDescription}>
              “{searchState.query}” için eşleşen kayıtlar getiriliyor.
            </Text>
          </View>
        )}

        {searchState.status === 'empty' && (
          <View accessibilityLiveRegion="polite" style={styles.stateCard}>
            <View style={styles.stateIconBox}>
              <Ionicons name="information-circle-outline" size={26} color={Colors.primary} />
            </View>
            <Text style={styles.stateTitle}>Sonuç bulunamadı</Text>
            <Text style={styles.stateDescription}>
              “{searchState.query}” için ({getFilterLabel(searchState.filter)}) eşleşen bir ilaç
              kaydı bulunamadı. Yazımı kontrol edebilir veya yukarıdaki arama türünü
              değiştirebilirsiniz.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Aramayı temizle"
              onPress={handleClearSearch}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>Aramayı Temizle</Text>
            </Pressable>
          </View>
        )}

        {searchState.status === 'error' && (
          <View accessibilityLiveRegion="polite" style={styles.stateCard}>
            <View style={[styles.stateIconBox, styles.errorIconBox]}>
              <Ionicons name="cloud-offline-outline" size={26} color={Colors.danger} />
            </View>
            <Text style={styles.errorTitle}>Arama tamamlanamadı</Text>
            <View style={styles.errorMessageBox}>
              <Text style={styles.errorMessageText}>{searchState.message}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Aramayı tekrar dene"
              onPress={handleRetry}
              style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
            >
              <Ionicons name="refresh-outline" size={18} color={Colors.white} />
              <Text style={styles.retryButtonText}>Tekrar Dene</Text>
            </Pressable>
          </View>
        )}

        {searchState.status === 'success' && (
          <View style={[styles.resultsSection, isDesktop && styles.resultsContainerDesktop]}>
            <View style={styles.resultsHeader}>
              <Text style={styles.resultsTitle}>
                {isDesktop ? `Arama Sonuçları (${searchState.totalCount})` : 'Arama Sonuçları'}
              </Text>

              {isDesktop ? (
                <View style={styles.sortWrapper}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Sıralama seçeneği: ${getSortLabel(sortBy)}`}
                    accessibilityState={{ expanded: isSortMenuOpen }}
                    onPress={() => setIsSortMenuOpen((prev) => !prev)}
                    style={({ pressed }) => [styles.sortTrigger, pressed && styles.pressed]}
                  >
                    <Text style={styles.sortTriggerLabel}>
                      Sıralama: <Text style={styles.sortTriggerValue}>{getSortLabel(sortBy)}</Text>
                    </Text>
                    <Ionicons
                      name={isSortMenuOpen ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={Colors.textSecondary}
                    />
                  </Pressable>

                  {isSortMenuOpen && (
                    <View style={styles.sortMenu}>
                      {SORT_OPTIONS.map((option) => {
                        const isActive = option.value === sortBy;
                        return (
                          <Pressable
                            key={option.value}
                            accessibilityRole="button"
                            accessibilityLabel={`${option.label} ile sırala`}
                            accessibilityState={{ selected: isActive }}
                            onPress={() => handleSortSelect(option.value)}
                            style={({ pressed }) => [
                              styles.sortMenuItem,
                              isActive && styles.sortMenuItemActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.sortMenuItemText,
                                isActive && styles.sortMenuItemTextActive,
                              ]}
                            >
                              {option.label}
                            </Text>
                            {isActive && (
                              <Ionicons name="checkmark" size={16} color={Colors.primary} />
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              ) : (
                <Text style={styles.resultsCount}>{searchState.totalCount} sonuç bulundu</Text>
              )}
            </View>

            {selectedMedication && (
              <View style={styles.selectionBanner}>
                <View style={styles.selectionBannerContent}>
                  <Ionicons name="checkmark-circle-outline" size={20} color={Colors.primary} />
                  <View style={styles.selectionBannerText}>
                    <Text style={styles.selectionTitle}>
                      Seçilen ilaç: {selectedMedication.name}
                    </Text>
                    <Text style={styles.selectionSubtitle}>
                      İlaç detayları ekranı eklendiğinde bu seçim doğrudan detay sayfasını
                      açacaktır.
                    </Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Seçimi kapat"
                  onPress={() => setSelectedMedication(null)}
                  style={({ pressed }) => [styles.dismissButton, pressed && styles.pressed]}
                >
                  <Ionicons name="close" size={18} color={Colors.textSecondary} />
                </Pressable>
              </View>
            )}

            <View style={styles.resultsList}>{displayedItems.map(renderResultCard)}</View>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const webNoOutlineStyle = Platform.select<TextStyle>({
  web: {
    outlineStyle: 'none',
    outlineWidth: 0,
    outlineColor: 'transparent',
  } as unknown as TextStyle,
});

const styles = StyleSheet.create({
  scrollContent: {
    padding: 20,
    paddingBottom: 32,
  },
  container: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    gap: 16,
  },
  searchArea: {
    gap: 12,
  },
  searchPanelDesktop: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  inputWrapper: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 4,
  },
  inputWrapperFocused: {
    borderColor: Colors.primary,
  },
  inputWrapperWarning: {
    borderColor: Colors.warning,
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    fontSize: FontSizes.md,
    color: Colors.text,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  clearButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchButton: {
    minHeight: 48,
    minWidth: 104,
    paddingHorizontal: 22,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileSearchButton: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  searchButtonText: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.white,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  inlineWarning: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Colors.warningSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inlineWarningIcon: {
    marginTop: 1,
  },
  inlineWarningText: {
    flex: 1,
    fontSize: FontSizes.sm,
    color: Colors.text,
    lineHeight: 19,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterLabel: {
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.textSecondary,
    marginRight: 4,
  },
  filterChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipDesktop: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  filterChipActive: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
  },
  filterChipText: {
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  filterChipTextActive: {
    color: Colors.primary,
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
  quickSection: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  quickLabel: {
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  quickChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  quickChip: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipDesktop: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  quickChipText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  secondaryButton: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  secondaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  retryButton: {
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  retryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.white,
  },
  resultsSection: {
    gap: 12,
  },
  resultsContainerDesktop: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 20,
    gap: 14,
    overflow: 'visible',
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    zIndex: 20,
  },
  resultsTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  resultsCount: {
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  sortWrapper: {
    position: 'relative',
    zIndex: 20,
  },
  sortTrigger: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  sortTriggerLabel: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
  },
  sortTriggerValue: {
    fontWeight: '600',
    color: Colors.text,
  },
  sortMenu: {
    position: 'absolute',
    top: 46,
    right: 0,
    zIndex: 30,
    minWidth: 210,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 6,
    gap: 4,
    shadowColor: Colors.text,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  sortMenuItem: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  sortMenuItemActive: {
    backgroundColor: Colors.primarySoft,
  },
  sortMenuItemText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
  },
  sortMenuItemTextActive: {
    color: Colors.primary,
    fontWeight: '600',
  },
  selectionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 4,
    paddingVertical: 10,
  },
  selectionBannerContent: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  selectionBannerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  selectionTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
  },
  selectionSubtitle: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  dismissButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultsList: {
    gap: 12,
    zIndex: 1,
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 16,
  },
  resultCardDesktop: {
    padding: 18,
  },
  resultCardWide: {
    gap: 18,
  },
  resultCardSelected: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
  },
  resultMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  resultIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultIconBoxDesktop: {
    width: 52,
    height: 52,
    borderRadius: 14,
  },
  resultIconBoxSelected: {
    backgroundColor: Colors.surface,
  },
  resultTextGroup: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  resultTextGroupDesktop: {
    gap: 5,
  },
  resultName: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  resultNameDesktop: {
    color: Colors.primary,
  },
  resultIngredients: {
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.text,
  },
  resultMeta: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
  },
  resultMetaDesktop: {
    fontSize: FontSizes.sm,
    fontWeight: '400',
    color: Colors.textSecondary,
  },
  resultSummary: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  tagsColumn: {
    width: 168,
    gap: 8,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  tagsWrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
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
  detailsPill: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.primary,
    backgroundColor: Colors.surface,
  },
  detailsPillSelected: {
    backgroundColor: Colors.primary,
  },
  detailsPillText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  detailsPillTextSelected: {
    color: Colors.white,
  },
  pressed: {
    opacity: 0.75,
  },
});
