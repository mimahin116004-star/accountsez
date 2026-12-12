import React, { useState } from 'react';
import { Building2, Check, Factory, Mail, MapPin, Phone, Save, Tag, User, X } from 'lucide-react';
import type { Language, PartyAddressType, PartyStatus, SupplySourceType } from '../types/ledger';
import {
  containsEnglishLetters,
  normalizeBanglaNFC,
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import {
  containsBanglaChars,
  localizeLedgerText,
  registerBilingualPair,
  resolveLocalizedRecordField,
} from '../utils/bilingualEngine';
import type { GlobalPartyEditPayload } from '../utils/partyDirectory';
import { normalizeAndAutoCorrectProfileText } from '../utils/textNormalization';
import { BanglaTextInput } from './BanglaInputs';
import { DismissibleOverlay } from './DismissibleOverlay';
import { PreRecordBanglaPreview } from './PreRecordBanglaPreview';

interface Props {
  lang: Language;
  initialMode: 'create' | 'edit';
  initialParty?: Partial<GlobalPartyEditPayload> & {
    role?: 'customer' | 'supplier';
    sourceType?: SupplySourceType;
  };
  spellingCorpus?: string[];
  onSave: (payload: GlobalPartyEditPayload) => void;
  onClose: () => void;
}

export const EditPartyModal: React.FC<Props> = ({
  lang,
  initialMode,
  initialParty,
  spellingCorpus = [],
  onSave,
  onClose,
}) => {
  const initRole = initialParty?.role || 'customer';
  const initSourceType = initialParty?.sourceType || 'vendor';
  const initNameDomain = initRole === 'supplier' && initSourceType === 'factory' ? 'business' : 'person';

  const [role, setRole] = useState<'customer' | 'supplier'>(initRole);
  const [sourceType, setSourceType] = useState<SupplySourceType>(initSourceType);
  const [name, setName] = useState(() =>
    initialParty?.name
      ? resolveLocalizedRecordField(initialParty.name, initialParty.nameBn, lang, initNameDomain)
      : ''
  );
  const [entityName, setEntityName] = useState(() =>
    initialParty?.entityName || initialParty?.entityNameBn
      ? resolveLocalizedRecordField(initialParty.entityName, initialParty.entityNameBn, lang, 'business')
      : ''
  );
  const [phone, setPhone] = useState(() =>
    initialParty?.phone
      ? lang === 'bn'
        ? toBanglaDigits(initialParty.phone)
        : toAsciiDigits(initialParty.phone)
      : ''
  );
  const [email, setEmail] = useState(initialParty?.email || '');
  const [address, setAddress] = useState(() =>
    initialParty?.address || initialParty?.addressBn
      ? resolveLocalizedRecordField(initialParty.address, initialParty.addressBn, lang, 'address')
      : ''
  );
  const [addressType, setAddressType] = useState<PartyAddressType>(
    initialParty?.addressType || 'entity'
  );
  const [nameAltDraft, setNameAltDraft] = useState<string | undefined>(() => {
    if (initialMode !== 'edit') return undefined;
    if (lang === 'en') return initialParty?.nameBn;
    return initialParty?.name && containsEnglishLetters(initialParty.name)
      ? initialParty.name
      : undefined;
  });
  const [entityNameAltDraft, setEntityNameAltDraft] = useState<string | undefined>(() => {
    if (initialMode !== 'edit') return undefined;
    if (lang === 'en') return initialParty?.entityNameBn;
    return initialParty?.entityName && containsEnglishLetters(initialParty.entityName)
      ? initialParty.entityName
      : undefined;
  });
  const [addressAltDraft, setAddressAltDraft] = useState<string | undefined>(() => {
    if (initialMode !== 'edit') return undefined;
    if (lang === 'en') return initialParty?.addressBn;
    return initialParty?.address && containsEnglishLetters(initialParty.address)
      ? initialParty.address
      : undefined;
  });
  const [category, setCategory] = useState(initialParty?.category || '');
  const [notes, setNotes] = useState(initialParty?.notes || '');
  const [status, setStatus] = useState<PartyStatus>(
    initialParty?.status || (initialMode === 'create' ? 'prospect' : 'active')
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [hasInputWarning, setHasInputWarning] = useState(false);

  const originalName = initialParty?.originalName ?? (initialMode === 'edit' ? initialParty?.name : undefined);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasInputWarning) {
      setErrorMsg(
        lang === 'bn'
          ? 'অনুগ্রহ করে বাংলায় লিখুন বা রূপান্তর চিহ্নে ক্লিক করুন।'
          : 'Please resolve input formatting warnings before saving.'
      );
      return;
    }

    const nameDomain = role === 'supplier' && sourceType === 'factory' ? 'business' : 'person';
    const cleanNameInput =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(name, nameDomain).trim()
        : normalizeBanglaNFC(name).trim();
    if (!cleanNameInput) {
      setErrorMsg(
        lang === 'bn' ? 'নাম লেখা আবশ্যক।' : 'Name is required.'
      );
      return;
    }

    const cleanEntityInput =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(entityName, 'business').trim()
        : normalizeBanglaNFC(entityName).trim();
    const cleanAddressInput =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(address, 'address').trim()
        : normalizeBanglaNFC(address).trim();
    const cleanCategory =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(category, 'business').trim()
        : category.trim();
    const cleanNotes =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(notes, 'note').trim()
        : notes.trim();

    let finalName = cleanNameInput;
    let finalNameBn: string | undefined;
    let finalEntity: string | undefined = cleanEntityInput || undefined;
    let finalEntityBn: string | undefined;
    let finalAddress: string | undefined = cleanAddressInput || undefined;
    let finalAddressBn: string | undefined;

    if (lang === 'en') {
      finalName = cleanNameInput;
      finalNameBn = nameAltDraft?.trim()
        ? normalizeBanglaNFC(nameAltDraft.trim())
        : containsEnglishLetters(cleanNameInput)
        ? localizeLedgerText(cleanNameInput, 'bn', nameDomain)
        : initialParty?.nameBn;
      if (finalNameBn && containsEnglishLetters(cleanNameInput) && containsBanglaChars(finalNameBn)) {
        registerBilingualPair(cleanNameInput, finalNameBn);
      }

      if (cleanEntityInput) {
        finalEntity = cleanEntityInput;
        finalEntityBn = entityNameAltDraft?.trim()
          ? normalizeBanglaNFC(entityNameAltDraft.trim())
          : containsEnglishLetters(cleanEntityInput)
          ? localizeLedgerText(cleanEntityInput, 'bn', 'business')
          : initialParty?.entityNameBn;
        if (finalEntityBn && containsEnglishLetters(cleanEntityInput) && containsBanglaChars(finalEntityBn)) {
          registerBilingualPair(cleanEntityInput, finalEntityBn);
        }
      } else {
        finalEntity = undefined;
        finalEntityBn = undefined;
      }

      if (cleanAddressInput) {
        finalAddress = cleanAddressInput;
        finalAddressBn = addressAltDraft?.trim()
          ? normalizeBanglaNFC(addressAltDraft.trim())
          : containsEnglishLetters(cleanAddressInput)
          ? localizeLedgerText(cleanAddressInput, 'bn', 'address')
          : initialParty?.addressBn;
        if (finalAddressBn && containsEnglishLetters(cleanAddressInput) && containsBanglaChars(finalAddressBn)) {
          registerBilingualPair(cleanAddressInput, finalAddressBn);
        }
      } else {
        finalAddress = undefined;
        finalAddressBn = undefined;
      }
    } else {
      finalNameBn = cleanNameInput;
      const resolvedEnName = nameAltDraft?.trim()
        ? normalizeAndAutoCorrectProfileText(nameAltDraft.trim(), nameDomain).trim()
        : containsBanglaChars(cleanNameInput)
        ? localizeLedgerText(cleanNameInput, 'en', nameDomain)
        : initialParty?.name && containsEnglishLetters(initialParty.name)
        ? initialParty.name
        : cleanNameInput;
      finalName = resolvedEnName || cleanNameInput;
      if (containsEnglishLetters(finalName) && containsBanglaChars(finalNameBn)) {
        registerBilingualPair(finalName, finalNameBn);
      }

      if (cleanEntityInput) {
        finalEntityBn = cleanEntityInput;
        const resolvedEnEntity = entityNameAltDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(entityNameAltDraft.trim(), 'business').trim()
          : containsBanglaChars(cleanEntityInput)
          ? localizeLedgerText(cleanEntityInput, 'en', 'business')
          : initialParty?.entityName && containsEnglishLetters(initialParty.entityName)
          ? initialParty.entityName
          : cleanEntityInput;
        finalEntity = resolvedEnEntity || cleanEntityInput;
        if (containsEnglishLetters(finalEntity) && containsBanglaChars(finalEntityBn)) {
          registerBilingualPair(finalEntity, finalEntityBn);
        }
      } else {
        finalEntity = undefined;
        finalEntityBn = undefined;
      }

      if (cleanAddressInput) {
        finalAddressBn = cleanAddressInput;
        const resolvedEnAddr = addressAltDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(addressAltDraft.trim(), 'address').trim()
          : containsBanglaChars(cleanAddressInput)
          ? localizeLedgerText(cleanAddressInput, 'en', 'address')
          : initialParty?.address && containsEnglishLetters(initialParty.address)
          ? initialParty.address
          : cleanAddressInput;
        finalAddress = resolvedEnAddr || cleanAddressInput;
        if (containsEnglishLetters(finalAddress) && containsBanglaChars(finalAddressBn)) {
          registerBilingualPair(finalAddress, finalAddressBn);
        }
      } else {
        finalAddress = undefined;
        finalAddressBn = undefined;
      }
    }

    onSave({
      role,
      ...(role === 'supplier' ? { sourceType } : {}),
      originalName,
      name: finalName,
      ...(finalNameBn !== undefined ? { nameBn: finalNameBn } : {}),
      entityName: finalEntity,
      ...(finalEntityBn !== undefined ? { entityNameBn: finalEntityBn } : {}),
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      address: finalAddress,
      ...(finalAddressBn !== undefined ? { addressBn: finalAddressBn } : {}),
      addressType: finalAddress ? addressType : undefined,
      category: cleanCategory || undefined,
      notes: cleanNotes || undefined,
      status,
    });
    onClose();
  };

  return (
    <DismissibleOverlay
      onClose={onClose}
      ariaLabel={
        initialMode === 'create'
          ? lang === 'bn'
            ? 'নতুন ক্রেতা বা সরবরাহকারী যোগ করুন'
            : 'Add customer or supplier profile'
          : lang === 'bn'
          ? 'প্রোফাইল সম্পাদনা করুন'
          : 'Edit party profile'
      }
    >
      <div
        data-testid="edit-party-modal"
        className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              {initialMode === 'create'
                ? lang === 'bn'
                  ? 'সম্ভাব্য ক্রেতা / সরবরাহকারী যোগ করুন'
                  : 'Add Potential Customer / Supplier'
                : lang === 'bn'
                ? 'প্রোফাইল সম্পাদনা (সর্বত্র সিঙ্ক হবে)'
                : 'Edit Profile (Syncs Across Entire App)'}
            </h3>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              {lang === 'bn'
                ? 'এখানে পরিবর্তন করলে ক্রয়, বিক্রয়, ইনভেন্টরি, পাওনা/দেনা ও ইনভয়েসে স্বয়ংক্রিয়ভাবে আপডেট হবে।'
                : 'Changes immediately sync across Purchase, Sale, Inventory, Payables, Receivables, and Invoices.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
            className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {/* Role & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                {lang === 'bn' ? 'ধরন / উৎস' : 'Party Role / Source'}
              </span>
              {initialMode === 'create' ? (
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="party-role-customer"
                    onClick={() => setRole('customer')}
                    className={`min-h-[38px] px-2 rounded-lg border text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors ${
                      role === 'customer'
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {lang === 'bn' ? 'ক্রেতা' : 'Customer'}
                  </button>
                  <button
                    type="button"
                    data-testid="party-role-supplier"
                    onClick={() => {
                      setRole('supplier');
                      setSourceType('vendor');
                    }}
                    className={`min-h-[38px] px-2 rounded-lg border text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors ${
                      role === 'supplier' && sourceType !== 'factory'
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {lang === 'bn' ? 'সরবরাহকারী' : 'Supplier'}
                  </button>
                  <button
                    type="button"
                    data-testid="party-role-factory"
                    onClick={() => {
                      setRole('supplier');
                      setSourceType('factory');
                    }}
                    className={`min-h-[38px] px-2 rounded-lg border text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      role === 'supplier' && sourceType === 'factory'
                        ? 'bg-purple-700 text-white border-purple-700'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Factory className="w-3 h-3 shrink-0" />
                    <span>{lang === 'bn' ? 'কারখানা' : 'Factory'}</span>
                  </button>
                </div>
              ) : role === 'customer' ? (
                <div className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 flex items-center text-xs font-semibold text-[var(--text-primary)]">
                  {lang === 'bn' ? 'ক্রেতা / সম্ভাব্য ক্রেতা' : 'Customer / Prospect'}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="party-source-vendor"
                    onClick={() => setSourceType('vendor')}
                    className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      sourceType !== 'factory'
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {lang === 'bn' ? 'ভেন্ডর / সরবরাহকারী' : 'Supplier (Vendor)'}
                  </button>
                  <button
                    type="button"
                    data-testid="party-source-factory"
                    onClick={() => setSourceType('factory')}
                    className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      sourceType === 'factory'
                        ? 'bg-purple-700 text-white border-purple-700'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Factory className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'bn' ? 'কারখানা' : 'Factory'}</span>
                  </button>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="edit-party-status"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                {lang === 'bn' ? 'অবস্থা (স্ট্যাটাস)' : 'Status'}
              </label>
              <select
                id="edit-party-status"
                data-testid="edit-party-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as PartyStatus)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                <option value="active">
                  {lang === 'bn' ? 'সক্রিয় (Active)' : 'Active'}
                </option>
                <option value="prospect">
                  {lang === 'bn' ? 'সম্ভাব্য (Prospect)' : 'Potential / Prospect'}
                </option>
                <option value="inactive">
                  {lang === 'bn' ? 'নিষ্ক্রিয় (Inactive)' : 'Inactive'}
                </option>
              </select>
            </div>
          </div>

          {/* Name */}
          <div>
            <label
              htmlFor="edit-party-name"
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              {role === 'supplier' && sourceType === 'factory' ? (
                <Factory className="w-3.5 h-3.5 text-purple-700" />
              ) : (
                <User className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              )}
              <span>
                {role === 'supplier' && sourceType === 'factory'
                  ? lang === 'bn'
                    ? 'কারখানার নাম *'
                    : 'Factory Name *'
                  : lang === 'bn'
                  ? 'নাম *'
                  : 'Name *'}
              </span>
            </label>
            <BanglaTextInput
              id="edit-party-name"
              data-testid="edit-party-name"
              value={name}
              onChangeValue={(val) => {
                setName(val);
                if (initialMode === 'create') setNameAltDraft(undefined);
                if (errorMsg) setErrorMsg('');
              }}
              lang={lang}
              domainHint={role === 'supplier' && sourceType === 'factory' ? 'business' : 'person'}
              profileDomain={role === 'supplier' && sourceType === 'factory' ? 'business' : 'person'}
              spellingCorpus={spellingCorpus}
              onWarningChange={setHasInputWarning}
              placeholder={
                role === 'supplier' && sourceType === 'factory'
                  ? lang === 'bn'
                    ? 'যেমন: করিম অ্যাগ্রো মিলস'
                    : 'e.g. Karim Agro Mills'
                  : lang === 'bn'
                  ? 'যেমন: আব্দুল করিম'
                  : 'e.g. Abdul Karim'
              }
              className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <PreRecordBanglaPreview
              visible
              lang={lang}
              englishValue={name}
              domainHint={role === 'supplier' && sourceType === 'factory' ? 'business' : 'person'}
              customBn={nameAltDraft}
              onChangeCustomBn={setNameAltDraft}
              testId="edit-party-name-bn-preview"
            />
          </div>

          {/* Entity / Company Name */}
          <div>
            <label
              htmlFor="edit-party-entity"
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>{lang === 'bn' ? 'প্রতিষ্ঠানের নাম' : 'Company / Entity Name'}</span>
            </label>
            <BanglaTextInput
              id="edit-party-entity"
              data-testid="edit-party-entity"
              value={entityName}
              onChangeValue={(val) => {
                setEntityName(val);
                if (initialMode === 'create') setEntityNameAltDraft(undefined);
              }}
              lang={lang}
              domainHint="business"
              profileDomain="business"
              spellingCorpus={spellingCorpus}
              onWarningChange={setHasInputWarning}
              placeholder={
                lang === 'bn' ? 'যেমন: করিম টিম্বার হাউজ' : 'e.g. Karim Timber House'
              }
              className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <PreRecordBanglaPreview
              visible
              lang={lang}
              englishValue={entityName}
              domainHint="business"
              customBn={entityNameAltDraft}
              onChangeCustomBn={setEntityNameAltDraft}
              testId="edit-party-entity-bn-preview"
            />
          </div>

          {/* Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-party-phone"
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                <Phone className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>{lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone Number'}</span>
              </label>
              <BanglaTextInput
                id="edit-party-phone"
                data-testid="edit-party-phone"
                value={phone}
                onChangeValue={setPhone}
                lang={lang}
                validationMode="phone"
                onWarningChange={setHasInputWarning}
                placeholder={lang === 'bn' ? '০১৭১১-০০০০০০' : '01711-000000'}
                className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-party-email"
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                <Mail className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>{lang === 'bn' ? 'ইমেইল' : 'Email'}</span>
              </label>
              <BanglaTextInput
                id="edit-party-email"
                data-testid="edit-party-email"
                type="email"
                value={email}
                onChangeValue={setEmail}
                lang={lang}
                validationMode="exempt"
                placeholder="party@example.com"
                className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>
          </div>

          {/* Address + Address Type */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="edit-party-address"
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
              >
                <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>{lang === 'bn' ? 'ঠিকানা' : 'Address'}</span>
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                {(['entity', 'home'] as const).map((tOpt) => (
                  <button
                    key={tOpt}
                    type="button"
                    onClick={() => setAddressType(tOpt)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border cursor-pointer ${
                      addressType === tOpt
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-ink)] font-semibold'
                        : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                    }`}
                  >
                    {addressType === tOpt && <Check className="w-3 h-3" />}
                    <span>
                      {tOpt === 'entity'
                        ? lang === 'bn'
                          ? 'প্রতিষ্ঠান'
                          : 'Entity'
                        : lang === 'bn'
                        ? 'বাসা'
                        : 'Home'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <BanglaTextInput
              id="edit-party-address"
              data-testid="edit-party-address"
              value={address}
              onChangeValue={(val) => {
                setAddress(val);
                if (initialMode === 'create') setAddressAltDraft(undefined);
              }}
              lang={lang}
              domainHint="address"
              profileDomain="address"
              spellingCorpus={spellingCorpus}
              onWarningChange={setHasInputWarning}
              placeholder={
                lang === 'bn'
                  ? 'যেমন: কেরানীগঞ্জ বাজার, ঢাকা'
                  : 'e.g. Keraniganj Bazar, Dhaka'
              }
              className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <PreRecordBanglaPreview
              visible
              lang={lang}
              englishValue={address}
              domainHint="address"
              customBn={addressAltDraft}
              onChangeCustomBn={setAddressAltDraft}
              testId="edit-party-address-bn-preview"
            />
          </div>

          {/* Category & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-party-category"
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                <Tag className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>{lang === 'bn' ? 'ক্যাটাগরি / ধরন' : 'Category / Segment'}</span>
              </label>
              <BanglaTextInput
                id="edit-party-category"
                data-testid="edit-party-category"
                value={category}
                onChangeValue={setCategory}
                lang={lang}
                domainHint="business"
                profileDomain="business"
                onWarningChange={setHasInputWarning}
                placeholder={lang === 'bn' ? 'পাইকারি / ঠিকাদার' : 'Wholesale / Contractor'}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-party-notes"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {lang === 'bn' ? 'নোট / মন্তব্য' : 'Notes'}
              </label>
              <BanglaTextInput
                id="edit-party-notes"
                data-testid="edit-party-notes"
                value={notes}
                onChangeValue={setNotes}
                lang={lang}
                domainHint="generic"
                profileDomain="note"
                onWarningChange={setHasInputWarning}
                placeholder={
                  lang === 'bn' ? 'ক্রেডিট শর্ত বা পছন্দ' : 'Credit terms or preferences'
                }
                className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              {errorMsg}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              data-testid="edit-party-save-btn"
              className="aez-btn-brush min-h-[40px] px-5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'সংরক্ষণ ও সিঙ্ক করুন' : 'Save & Sync'}</span>
            </button>
          </div>
        </form>
      </div>
    </DismissibleOverlay>
  );
};
