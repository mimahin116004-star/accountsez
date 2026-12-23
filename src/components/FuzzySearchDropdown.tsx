import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Edit2, Search, Sparkles, X } from 'lucide-react';
import type { Language, UnitType } from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  normalizeBanglaNFC,
  sanitizeStrictBanglaText,
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import {
  convertTrailingEnglishWordOnSpace,
  suggestBanglaConversion,
} from '../utils/bilingualEngine';
import { fuzzySearchItems, type FuzzySearchItem } from '../utils/fuzzySearch';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { COMMON_UNITS, getUnitDisplayLabel, isPresetUnit } from '../utils/units';
import {
  applyWordCompletion,
  extractVocabularyWords,
  suggestWordCompletions,
} from '../utils/wordAutocomplete';
import { BanglaTextInput } from './BanglaInputs';

export interface FuzzySearchDropdownProps<T extends FuzzySearchItem> {
  id?: string;
  items: T[];
  selectedId?: string | null;
  onSelect: (item: T) => void;
  onEditItem?: (item: T, patch: { name: string; unit: UnitType }) => void;
  placeholder?: string;
  ariaLabel?: string;
  noMatchMessage?: string;
  emptyMessage?: string;
  lang?: Language;
  threshold?: number;
  disabled?: boolean;
  required?: boolean;
  /**
   * When true (default for Purchase/Sale item inputs), keeps the input text synced
   * to the currently selected item's name when closed. Set false for table-filter/jump
   * search bars (like Inventory) that start blank until the user searches.
   */
  syncInputWithSelected?: boolean;
  priceLabel?: string;
  stockLabel?: string;
  corpusWords?: string[];
  className?: string;
  inputClassName?: string;
  dropdownClassName?: string;
  testId?: string;
  footerAction?: {
    label: string;
    onClick: () => void;
  };
}

export function FuzzySearchDropdown<T extends FuzzySearchItem>({
  id,
  items,
  selectedId,
  onSelect,
  onEditItem,
  placeholder,
  ariaLabel,
  noMatchMessage,
  emptyMessage,
  lang = 'en',
  threshold = 0.4,
  disabled = false,
  required = false,
  syncInputWithSelected = true,
  priceLabel,
  stockLabel,
  corpusWords,
  className = '',
  inputClassName = '',
  dropdownClassName = '',
  testId,
  footerAction,
}: FuzzySearchDropdownProps<T>) {
  const generatedId = useId();
  const inputId = id || `fuzzy-search-${generatedId}`;
  const listboxId = `${inputId}-listbox`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const isComposingRef = useRef(false);

  const selectedItem = useMemo(
    () => (selectedId ? items.find((item) => item.id === selectedId) || null : null),
    [items, selectedId]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [hasTyped, setHasTyped] = useState(false);
  const [query, setQuery] = useState<string>(() =>
    syncInputWithSelected && selectedItem ? selectedItem.name : ''
  );
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [hasBanglaWarning, setHasBanglaWarning] = useState(false);

  // Inline item edit state inside dropdown
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState<string>('Piece');
  const [editCustomUnitMode, setEditCustomUnitMode] = useState(false);
  const [editNameWarning, setEditNameWarning] = useState(false);
  const [editUnitWarning, setEditUnitWarning] = useState(false);
  const [editError, setEditError] = useState('');

  // Sync display text when external selection changes or selected item is edited
  useEffect(() => {
    if (!hasTyped && !editingItemId) {
      if (syncInputWithSelected) {
        setQuery(selectedItem?.name || '');
      }
    }
  }, [selectedItem, hasTyped, editingItemId, syncInputWithSelected]);

  useEffect(() => {
    if (lang !== 'bn' && hasBanglaWarning) {
      setHasBanglaWarning(false);
    } else if (
      lang === 'bn' &&
      !hasTyped &&
      hasBanglaWarning &&
      (!query || (!containsEnglishLetters(query) && !sanitizeStrictBanglaText(query).hadDisallowed))
    ) {
      setHasBanglaWarning(false);
    }
  }, [lang, hasBanglaWarning, hasTyped, query]);

  const effectiveQuery = hasTyped ? normalizeBanglaNFC(query) : '';
  const filteredItems = useMemo(
    () => fuzzySearchItems(items, effectiveQuery, { threshold }),
    [items, effectiveQuery, threshold]
  );

  const mergedCorpusWords = useMemo(() => {
    const fromItems = extractVocabularyWords(
      items.map((it) => `${it.name} ${it.searchAliases || ''}`),
      lang
    );
    return corpusWords && corpusWords.length > 0
      ? [...corpusWords, ...fromItems]
      : fromItems;
  }, [items, corpusWords, lang]);

  const wordSuggestions = useMemo(() => {
    if (!isOpen || !hasTyped || !effectiveQuery.trim() || editingItemId) return [];
    return suggestWordCompletions(effectiveQuery, mergedCorpusWords, lang, {
      threshold,
      limit: 5,
    });
  }, [isOpen, hasTyped, effectiveQuery, mergedCorpusWords, lang, threshold, editingItemId]);

  const gboardPhraseSuggestion = useMemo(() => {
    if (lang !== 'bn' || !hasTyped || editingItemId) return null;
    return suggestBanglaConversion(query, 'product');
  }, [lang, hasTyped, query, editingItemId]);

  // Keep activeIndex valid when filtered results change
  useEffect(() => {
    if (!isOpen) return;
    if (filteredItems.length === 0) {
      setActiveIndex(-1);
      return;
    }
    if (!hasTyped && selectedId) {
      const selIdx = filteredItems.findIndex((it) => it.id === selectedId);
      setActiveIndex(selIdx >= 0 ? selIdx : 0);
    } else {
      setActiveIndex(0);
    }
  }, [filteredItems, isOpen, hasTyped, selectedId]);

  // Keep highlighted option visible when navigating via Up/Down keys
  useEffect(() => {
    if (!isOpen || activeIndex < 0 || editingItemId) return;
    const el = optionRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen, editingItemId]);

  const cancelInlineEdit = () => {
    setEditingItemId(null);
    setEditName('');
    setEditUnit('Piece');
    setEditCustomUnitMode(false);
    setEditNameWarning(false);
    setEditUnitWarning(false);
    setEditError('');
  };

  const closeAndRestore = () => {
    isComposingRef.current = false;
    cancelInlineEdit();
    setIsOpen(false);
    setHasTyped(false);
    setHasBanglaWarning(false);
    if (syncInputWithSelected) {
      setQuery(selectedItem?.name || '');
    }
  };

  // Close dropdown on click/pointer outside
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (ev: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        closeAndRestore();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  });

  const handleSelectItem = (item: T) => {
    if (editingItemId === item.id) return;
    isComposingRef.current = false;
    cancelInlineEdit();
    onSelect(item);
    setQuery(item.name);
    setHasTyped(false);
    setHasBanglaWarning(false);
    setIsOpen(false);
  };

  const startInlineEdit = (item: T) => {
    const rawUnit = item.unit || 'Piece';
    const isPreset = isPresetUnit(rawUnit);
    setEditingItemId(item.id);
    setEditName(item.name);
    setEditUnit(rawUnit);
    setEditCustomUnitMode(!isPreset);
    setEditNameWarning(false);
    setEditUnitWarning(false);
    setEditError('');
    setIsOpen(true);
  };

  const handleSaveInlineEdit = (item: T) => {
    if (!onEditItem) return;
    const trimmedName = normalizeBanglaNFC(editName.trim());
    const trimmedUnit = normalizeBanglaNFC(editUnit.trim());

    if (!trimmedName) {
      setEditError(lang === 'bn' ? 'পণ্যের নাম লিখুন।' : 'Product name is required.');
      return;
    }
    if (!trimmedUnit) {
      setEditError(lang === 'bn' ? 'একক নির্বাচন বা লিখুন।' : 'Unit is required.');
      return;
    }
    if (
      lang === 'bn' &&
      (editNameWarning ||
        editUnitWarning ||
        containsEnglishLetters(trimmedName) ||
        (!isPresetUnit(trimmedUnit) && containsEnglishLetters(trimmedUnit)))
    ) {
      setEditError(BANGLA_ONLY_WARNING);
      return;
    }

    onEditItem(item, { name: trimmedName, unit: trimmedUnit });
    if (syncInputWithSelected && selectedId === item.id && !hasTyped) {
      setQuery(trimmedName);
    }
    cancelInlineEdit();
  };

  const handleAcceptWord = (word: string) => {
    const nextWithSpace = applyWordCompletion(query, word);
    if (lang === 'bn') {
      const sanitized = sanitizeStrictBanglaText(nextWithSpace);
      setQuery(sanitized.value);
      setHasBanglaWarning(containsEnglishLetters(sanitized.value));
    } else {
      setQuery(nextWithSpace);
    }
    setHasTyped(true);
    setIsOpen(true);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore
        }
      }
    });
  };

  const handleInputFocus = () => {
    if (disabled) return;
    setIsOpen(true);
    setHasTyped(false);
    if (syncInputWithSelected && selectedItem && inputRef.current) {
      inputRef.current.select();
    }
  };

  const commitQueryValue = (raw: string) => {
    if (lang === 'bn') {
      if (containsEnglishLetters(raw)) {
        setQuery(raw);
        setHasBanglaWarning(true);
      } else {
        const sanitized = sanitizeStrictBanglaText(raw);
        setHasBanglaWarning(sanitized.hadDisallowed);
        setQuery(sanitized.value);
      }
    } else {
      setQuery(raw);
    }
    setHasTyped(true);
    if (!isOpen) setIsOpen(true);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const nativeEvent = e.nativeEvent as InputEvent | undefined;
    const isIme =
      lang === 'bn' &&
      (isComposingRef.current || Boolean(nativeEvent && nativeEvent.isComposing));

    if (isIme) {
      setQuery(val);
      setHasTyped(true);
      if (!isOpen) setIsOpen(true);
      return;
    }

    commitQueryValue(val);
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionUpdate = (e: React.CompositionEvent<HTMLInputElement>) => {
    setQuery(e.currentTarget.value);
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    if (lang === 'bn') {
      commitQueryValue(e.currentTarget.value);
    }
  };

  const handleClear = () => {
    isComposingRef.current = false;
    cancelInlineEdit();
    setQuery('');
    setHasTyped(true);
    setHasBanglaWarning(false);
    setIsOpen(true);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        return;
      }
      if (filteredItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        return;
      }
      if (filteredItems.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? filteredItems.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Tab' && isOpen && wordSuggestions.length > 0) {
      e.preventDefault();
      handleAcceptWord(wordSuggestions[0].word);
      return;
    }

    if (
      e.key === ' ' &&
      lang === 'bn' &&
      !isComposingRef.current &&
      containsEnglishLetters(query) &&
      /[A-Za-z]\.?$/.test(query)
    ) {
      const el = e.currentTarget;
      if (el.selectionStart === null || el.selectionStart === query.length) {
        e.preventDefault();
        const { nextValue } = convertTrailingEnglishWordOnSpace(query, 'product');
        const cleaned = sanitizeStrictBanglaText(nextValue).value;
        setQuery(cleaned);
        setHasTyped(true);
        setHasBanglaWarning(containsEnglishLetters(cleaned));
        setIsOpen(true);
        return;
      }
    }

    if (e.key === 'Enter') {
      if (isOpen) {
        e.preventDefault();
        if (filteredItems.length > 0) {
          const target = filteredItems[activeIndex >= 0 ? activeIndex : 0] || filteredItems[0];
          if (target) handleSelectItem(target);
        } else if (wordSuggestions.length > 0) {
          handleAcceptWord(wordSuggestions[0].word);
        }
      }
      return;
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        closeAndRestore();
      }
      return;
    }

    if (e.key === 'Tab') {
      if (!editingItemId) {
        closeAndRestore();
      }
    }
  };

  const activeOptionId =
    isOpen && activeIndex >= 0 && filteredItems[activeIndex]
      ? `${inputId}-option-${filteredItems[activeIndex].id}`
      : undefined;

  const resolvedNoMatch =
    noMatchMessage ||
    (lang === 'bn' ? 'কোনো মিল থাকা পণ্য পাওয়া যায়নি' : 'No matching items found');
  const resolvedEmpty =
    emptyMessage || (lang === 'bn' ? 'কোনো পণ্য তালিকাভুক্ত নেই' : 'No items available');
  const resolvedStockLabel = stockLabel || (lang === 'bn' ? 'মজুদ' : 'Stock');
  const resolvedPriceLabel = priceLabel || (lang === 'bn' ? 'গড় মূল্য' : 'Unit Cost');

  return (
    <div ref={containerRef} data-testid={testId} className={`relative ${className}`}>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          aria-invalid={lang === 'bn' && hasBanglaWarning ? true : undefined}
          disabled={disabled}
          required={required && !selectedId}
          value={query}
          onFocus={handleInputFocus}
          onChange={handleInputChange}
          onCompositionStart={handleCompositionStart}
          onCompositionUpdate={handleCompositionUpdate}
          onCompositionEnd={handleCompositionEnd}
          onKeyDown={handleKeyDown}
          placeholder={
            placeholder ||
            (lang === 'bn'
              ? 'পণ্যের নাম বা কোড লিখে খুঁজুন...'
              : 'Search item by name or SKU...')
          }
          title={query || undefined}
          className={`w-full min-h-[44px] pl-9 pr-14 rounded-lg border bg-[var(--bg-surface)] text-xs sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 disabled:opacity-60 ${
            lang === 'bn' && hasBanglaWarning
              ? 'border-red-500 focus:ring-red-500/20'
              : 'border-[var(--border-hairline)] focus:ring-[var(--accent)]'
          } ${inputClassName}`}
        />

        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {query && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={lang === 'bn' ? 'সার্চ মুছুন' : 'Clear search'}
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            tabIndex={-1}
            aria-label={
              lang === 'bn'
                ? isOpen
                  ? 'পণ্যের তালিকা বন্ধ করুন'
                  : 'পণ্যের তালিকা খুলুন'
                : isOpen
                ? 'Close item list'
                : 'Open item list'
            }
            onClick={() => {
              if (isOpen) {
                closeAndRestore();
              } else {
                setIsOpen(true);
                setHasTyped(false);
                inputRef.current?.focus();
              }
            }}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {lang === 'bn' && gboardPhraseSuggestion && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => {
              const cleaned = sanitizeStrictBanglaText(`${gboardPhraseSuggestion} `).value;
              setQuery(cleaned);
              setHasTyped(true);
              setHasBanglaWarning(false);
              setIsOpen(true);
              inputRef.current?.focus();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-xs font-bold text-[var(--accent-ink)] hover:brightness-95 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>বাংলায় খুঁজুন: {gboardPhraseSuggestion}</span>
          </button>
        </div>
      )}

      {lang === 'bn' && hasBanglaWarning && (
        <p role="alert" className="mt-1 text-[11px] font-semibold text-red-600 leading-snug">
          {BANGLA_ONLY_WARNING}
          {gboardPhraseSuggestion ? ' (Space চাপুন বা পরামর্শে ক্লিক করুন)' : ''}
        </p>
      )}

      {isOpen && (
        <div
          className={`absolute left-0 right-0 sm:min-w-[400px] sm:max-w-[520px] max-w-[calc(100vw-2rem)] top-full mt-1.5 z-40 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg overflow-hidden ${dropdownClassName}`}
        >
          {wordSuggestions.length > 0 && (
            <div className="px-3 py-2 bg-[var(--bg-subtle)]/75 border-b border-[var(--border-hairline)]">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                <span>{lang === 'bn' ? 'শব্দ সম্পূর্ণ করুন' : 'Complete Word'}</span>
                <span>{lang === 'bn' ? 'Tab / ক্লিক' : 'Tab / Click'}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {wordSuggestions.map((sug, idx) => (
                  <button
                    key={`${sug.word}-${idx}`}
                    type="button"
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => handleAcceptWord(sug.word)}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                      idx === 0
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent-ink)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {sug.word}
                  </button>
                ))}
              </div>
            </div>
          )}

          {items.length === 0 ? (
            <div className="px-4 py-3 text-xs text-[var(--text-muted)] text-center">
              {resolvedEmpty}
            </div>
          ) : filteredItems.length === 0 ? (
            <div
              role="status"
              data-testid={`${inputId}-no-match`}
              className="px-4 py-3 text-xs font-medium text-[var(--text-muted)] text-center"
            >
              {resolvedNoMatch}
            </div>
          ) : (
            <ul
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel || (lang === 'bn' ? 'পণ্যের তালিকা' : 'Matching items')}
              className="max-h-72 overflow-y-auto divide-y divide-[var(--border-hairline)]"
            >
              {filteredItems.map((item, idx) => {
                const isHighlighted = idx === activeIndex;
                const isSelected = selectedId === item.id;
                const outOfStock = item.stockQty <= 0;
                const isRowEditing = editingItemId === item.id;

                if (isRowEditing) {
                  const unitSelectVal =
                    editCustomUnitMode || (editUnit && !isPresetUnit(editUnit))
                      ? '__custom__'
                      : editUnit || 'Piece';
                  return (
                    <li
                      key={item.id}
                      role="presentation"
                      data-testid={`${inputId}-edit-panel-${item.id}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelInlineEdit();
                        }
                      }}
                      className="p-3 bg-[var(--accent-soft)]/45 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[var(--accent-ink)]">
                          {lang === 'bn' ? 'পণ্য সম্পাদনা' : 'Edit Product'}
                        </span>
                        <span className="text-[10px] font-mono-num text-[var(--text-muted)]">
                          {lang === 'bn' ? toBanglaDigits(item.code) : toAsciiDigits(item.code)}
                        </span>
                      </div>

                      {editError && (
                        <div className="rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700">
                          {editError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                        <div className="sm:col-span-7">
                          <label
                            htmlFor={`${inputId}-inline-name-${item.id}`}
                            className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-0.5"
                          >
                            {lang === 'bn' ? 'পণ্যের নাম' : 'Product Name'}
                          </label>
                          <BanglaTextInput
                            id={`${inputId}-inline-name-${item.id}`}
                            data-testid={`${inputId}-edit-name-${item.id}`}
                            type="text"
                            autoFocus
                            lang={lang}
                            domainHint="product"
                            value={editName}
                            onChangeValue={setEditName}
                            onWarningChange={setEditNameWarning}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !(lang === 'bn' && containsEnglishLetters(editName))) {
                                e.preventDefault();
                                e.stopPropagation();
                                handleSaveInlineEdit(item);
                              }
                            }}
                            className="w-full min-h-[36px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)]"
                          />
                        </div>

                        <div className="sm:col-span-5">
                          <label
                            htmlFor={`${inputId}-inline-unit-${item.id}`}
                            className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-0.5"
                          >
                            {t('unit', lang)}
                          </label>
                          <select
                            id={`${inputId}-inline-unit-${item.id}`}
                            data-testid={`${inputId}-edit-unit-${item.id}`}
                            value={unitSelectVal}
                            onChange={(e) => {
                              const next = e.target.value;
                              if (next === '__custom__') {
                                setEditCustomUnitMode(true);
                                if (isPresetUnit(editUnit)) {
                                  setEditUnit('');
                                }
                              } else {
                                setEditCustomUnitMode(false);
                                setEditUnitWarning(false);
                                setEditUnit(next);
                              }
                            }}
                            className="w-full min-h-[36px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
                          >
                            {COMMON_UNITS.map((u) => (
                              <option key={u.value} value={u.value}>
                                {lang === 'bn' ? u.labelBn : u.labelEn}
                              </option>
                            ))}
                            <option value="__custom__">
                              {lang === 'bn' ? '+ নিজস্ব একক...' : '+ Custom Unit...'}
                            </option>
                          </select>

                          {(editCustomUnitMode || unitSelectVal === '__custom__') && (
                            <div className="mt-1.5">
                              <BanglaTextInput
                                type="text"
                                lang={lang}
                                domainHint="product"
                                value={editUnit}
                                onChangeValue={setEditUnit}
                                onWarningChange={setEditUnitWarning}
                                placeholder={lang === 'bn' ? 'যেমন: ড্রাম' : 'Custom unit'}
                                className="w-full min-h-[34px] px-2 rounded-lg border border-[var(--accent-border)] bg-[var(--bg-surface)] text-xs"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        <button
                          type="button"
                          data-testid={`${inputId}-edit-cancel-${item.id}`}
                          onClick={cancelInlineEdit}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>{t('cancel', lang)}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`${inputId}-edit-save-${item.id}`}
                          disabled={lang === 'bn' && (editNameWarning || editUnitWarning)}
                          onClick={() => handleSaveInlineEdit(item)}
                          className="min-h-[32px] px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('save', lang)}</span>
                        </button>
                      </div>
                    </li>
                  );
                }

                return (
                  <li
                    key={item.id}
                    role="presentation"
                    className={`flex items-stretch transition-colors ${
                      isHighlighted
                        ? 'bg-[var(--accent-soft)]'
                        : isSelected
                        ? 'bg-[var(--bg-subtle)]/80'
                        : 'hover:bg-[var(--bg-subtle)]/60'
                    }`}
                  >
                    <button
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      id={`${inputId}-option-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected || isHighlighted}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelectItem(item)}
                      className="flex-1 min-w-0 text-left px-3.5 py-2.5 space-y-1 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <span className="text-xs sm:text-[13px] font-semibold text-[var(--text-primary)] whitespace-normal break-words leading-snug min-w-0">
                          {item.name}
                        </span>
                        <span
                          className={`shrink-0 text-[11px] sm:text-xs font-mono-num font-semibold whitespace-nowrap ${
                            outOfStock ? 'text-red-700' : 'text-[var(--accent-ink)]'
                          }`}
                        >
                          {resolvedStockLabel}: {formatNumber(item.stockQty, lang)}{' '}
                          {getUnitDisplayLabel(item.unit, lang)}
                        </span>
                      </div>

                      <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] font-mono-num text-[10px] font-semibold text-[var(--text-secondary)]">
                          {lang === 'bn' ? toBanglaDigits(item.code) : toAsciiDigits(item.code)}
                        </span>
                        <span>
                          {lang === 'bn' ? 'একক' : 'Unit'}: {getUnitDisplayLabel(item.unit, lang)}
                        </span>
                        {typeof item.unitPrice === 'number' && item.unitPrice > 0 && (
                          <span>
                            · {resolvedPriceLabel}:{' '}
                            <strong className="font-mono-num text-[var(--text-secondary)]">
                              {formatBDT(item.unitPrice, lang)}
                            </strong>
                          </span>
                        )}
                      </div>
                    </button>

                    {onEditItem && (
                      <button
                        type="button"
                        data-testid={`${inputId}-edit-btn-${item.id}`}
                        aria-label={
                          lang === 'bn' ? `${item.name} সম্পাদনা করুন` : `Edit ${item.name}`
                        }
                        title={lang === 'bn' ? 'পণ্য সম্পাদনা করুন' : 'Edit product'}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          startInlineEdit(item);
                        }}
                        className="shrink-0 px-2.5 flex items-center justify-center border-l border-[var(--border-hairline)]/60 text-[var(--text-muted)] hover:text-[var(--accent-ink)] hover:bg-[var(--bg-surface)]/80 cursor-pointer transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {footerAction && (
            <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 px-3 py-2">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  footerAction.onClick();
                }}
                className="w-full text-left text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
              >
                {footerAction.label}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
