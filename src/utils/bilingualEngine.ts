import type { Language } from '../types/ledger.ts';
import {
  containsEnglishLetters,
  normalizeBanglaNFC,
  toAsciiDigits,
  toBanglaDigits,
} from './banglaInput.ts';

export type BilingualDomainHint =
  | 'product'
  | 'person'
  | 'business'
  | 'address'
  | 'note'
  | 'generic';

const BANGLA_CHAR_RE = /[\u0980-\u09FF]/;
const ENGLISH_CHAR_RE = /[A-Za-z]/;

export function containsBanglaChars(value: string): boolean {
  return BANGLA_CHAR_RE.test(value);
}

interface BilingualEntry {
  en: string;
  bn: string;
  aliasesEn?: string[];
  aliasesBn?: string[];
  domains?: BilingualDomainHint[];
}

/**
 * Curated bilingual vocabulary covering:
 * 1) Hardware, timber, grocery, construction, electrical, electronics & everyday shop items
 * 2) Bangladeshi person names & business entity/address/ledger terms
 * 3) Units & descriptors
 */
const BILINGUAL_ENTRIES: BilingualEntry[] = [
  // Common multi-word phrases (longest matched first in phrase pass)
  { en: 'Bismillah Hardware & Traders', bn: 'বিসমিল্লাহ হার্ডওয়্যার অ্যান্ড ট্রেডার্স', domains: ['business', 'generic'] },
  { en: 'Hasan General Store', bn: 'হাসান জেনারেল স্টোর', domains: ['business', 'generic'] },
  { en: 'Meghna Edible Oil Co.', bn: 'মেঘনা এডিবল অয়েল কোং', domains: ['business', 'generic'] },
  { en: 'Meghna Distributors', bn: 'মেঘনা ডিস্ট্রিবিউটরস', domains: ['business', 'generic'] },
  { en: 'Padma Sugar Refinery', bn: 'পদ্মা সুগার রিফাইনারি', domains: ['business', 'generic'] },
  { en: 'Karim Agro Mills', bn: 'করিম অ্যাগ্রো মিলস', domains: ['business', 'generic'] },
  { en: 'Karim Enterprise', bn: 'করিম এন্টারপ্রাইজ', domains: ['business', 'generic'] },
  { en: 'Rafiq Construction', bn: 'রফিক কনস্ট্রাকশন', domains: ['business', 'generic'] },
  { en: 'Rafiq Builders', bn: 'রফিক বিল্ডার্স', domains: ['business', 'generic'] },
  { en: 'Nadia Traders', bn: 'নাদিয়া ট্রেডার্স', domains: ['business', 'generic'] },
  { en: 'Nadia Mart', bn: 'নাদিয়া মার্ট', domains: ['business', 'generic'] },
  { en: 'Mizan Grocery', bn: 'মিজান গ্রোসারি', domains: ['business', 'generic'] },
  { en: 'Mizan Vai Store', bn: 'মিজান ভাই স্টোর', domains: ['business', 'generic'] },
  { en: 'Hasan Store', bn: 'হাসান স্টোর', domains: ['business', 'generic'] },
  { en: 'Padma Trading', bn: 'পদ্মা ট্রেডিং', domains: ['business', 'generic'] },
  { en: 'Opening Balance', bn: 'প্রারম্ভিক মজুদ', domains: ['note', 'generic'] },
  { en: 'Shop cash drawer opening', bn: 'দোকানের নগদ ক্যাশ প্রারম্ভিক', domains: ['note', 'generic'] },
  { en: 'Islami Bank Current A/C', bn: 'ইসলামী ব্যাংক কারেন্ট অ্যাকাউন্ট', domains: ['note', 'business', 'generic'] },
  { en: 'Merchant bKash wallet', bn: 'মার্চেন্ট বিকাশ ওয়ালেট', domains: ['note', 'generic'] },
  { en: 'Nagad merchant wallet', bn: 'নগদ মার্চেন্ট ওয়ালেট', domains: ['note', 'generic'] },
  { en: 'Full settlement via bKash', bn: 'বিকাশের মাধ্যমে সম্পূর্ণ পরিশোধ', domains: ['note', 'generic'] },
  { en: 'Partial payment to Karim Agro', bn: 'করিম অ্যাগ্রোকে আংশিক পরিশোধ', domains: ['note', 'generic'] },
  { en: '2-month shop rent paid in advance', bn: '২ মাসের দোকান ভাড়া অগ্রিম প্রদান', domains: ['note', 'generic'] },
  { en: 'Staff monthly salary', bn: 'কর্মচারীদের মাসিক বেতন', domains: ['note', 'generic'] },
  { en: 'Current month staff salary (partly payable)', bn: 'চলতি মাসের কর্মচারী বেতন (আংশিক বকেয়া)', domains: ['note', 'generic'] },
  { en: 'Loading & unloading labour', bn: 'মালামাল লোড ও আনলোড মজুরি', domains: ['note', 'generic'] },
  { en: 'Evening cash deposit to Islami Bank', bn: 'সন্ধ্যায় ইসলামী ব্যাংকে নগদ জমা', domains: ['note', 'generic'] },

  // Hardware, Timber, Doors, Tools, Electrical, Construction & Grocery Product Words
  { en: 'Door', bn: 'দরজা', domains: ['product', 'generic'] },
  { en: 'Doors', bn: 'দরজা', domains: ['product', 'generic'] },
  { en: 'Frame', bn: 'চৌকাঠ', domains: ['product', 'generic'] },
  { en: 'Chowkath', bn: 'চৌকাঠ', domains: ['product', 'generic'] },
  { en: 'Mahogany', bn: 'মেহগনি', aliasesEn: ['mahagony', 'mehogoni', 'mehgoni'], domains: ['product', 'generic'] },
  { en: 'Teak', bn: 'সেগুন', aliasesEn: ['segun'], domains: ['product', 'generic'] },
  { en: 'Gamari', bn: 'গামারি', domains: ['product', 'generic'] },
  { en: 'Shilkoroi', bn: 'শিলকড়াই', domains: ['product', 'generic'] },
  { en: 'Wood', bn: 'কাঠ', domains: ['product', 'generic'] },
  { en: 'Timber', bn: 'কাঠ', domains: ['product', 'generic'] },
  { en: 'Plywood', bn: 'প্লাইউড', domains: ['product', 'generic'] },
  { en: 'Board', bn: 'বোর্ড', domains: ['product', 'generic'] },
  { en: 'Veneer', bn: 'ভিনিয়ার', domains: ['product', 'generic'] },
  { en: 'Flush', bn: 'ফ্লাশ', domains: ['product', 'generic'] },
  { en: 'Drill', bn: 'ড্রিল', aliasesEn: ['dril'], domains: ['product', 'generic'] },
  { en: 'Machine', bn: 'মেশিন', aliasesEn: ['meshin', 'mashin', 'machin'], domains: ['product', 'generic'] },
  { en: 'Bit', bn: 'বিট', domains: ['product', 'generic'] },
  { en: 'Grinder', bn: 'গ্রাইন্ডার', domains: ['product', 'generic'] },
  { en: 'Cutter', bn: 'কাটার', domains: ['product', 'generic'] },
  { en: 'Hammer', bn: 'হাতুড়ি', domains: ['product', 'generic'] },
  { en: 'Saw', bn: 'করাত', domains: ['product', 'generic'] },
  { en: 'Wrench', bn: 'রেঞ্চ', domains: ['product', 'generic'] },
  { en: 'Spanner', bn: 'স্প্যানার', domains: ['product', 'generic'] },
  { en: 'Plier', bn: 'প্লায়ার্স', aliasesEn: ['pliers'], domains: ['product', 'generic'] },
  { en: 'Screwdriver', bn: 'স্ক্রুড্রাইভার', domains: ['product', 'generic'] },
  { en: 'Screw', bn: 'স্ক্রু', domains: ['product', 'generic'] },
  { en: 'Nail', bn: 'পেরেক', domains: ['product', 'generic'] },
  { en: 'Bolt', bn: 'বোল্ট', domains: ['product', 'generic'] },
  { en: 'Nut', bn: 'নাট', domains: ['product', 'generic'] },
  { en: 'Lock', bn: 'তালা', domains: ['product', 'generic'] },
  { en: 'Padlock', bn: 'তালা', domains: ['product', 'generic'] },
  { en: 'Hinge', bn: 'কব্জা', domains: ['product', 'generic'] },
  { en: 'Handle', bn: 'হ্যান্ডেল', domains: ['product', 'generic'] },
  { en: 'Latch', bn: 'ছिटকিনি', aliasesBn: ['ছিটকিনি'], domains: ['product', 'generic'] },
  { en: 'Tower', bn: 'টাওয়ার', domains: ['product', 'generic'] },
  { en: 'Rod', bn: 'রড', domains: ['product', 'generic'] },
  { en: 'Steel', bn: 'স্টিল', domains: ['product', 'generic'] },
  { en: 'Iron', bn: 'লোহা', domains: ['product', 'generic'] },
  { en: 'Brass', bn: 'পিতল', domains: ['product', 'generic'] },
  { en: 'Aluminum', bn: 'অ্যালুমিনিয়াম', aliasesEn: ['aluminium'], domains: ['product', 'generic'] },
  { en: 'Glass', bn: 'কাঁচ', domains: ['product', 'generic'] },
  { en: 'Sheet', bn: 'শিট', domains: ['product', 'generic'] },
  { en: 'Pipe', bn: 'পাইপ', domains: ['product', 'generic'] },
  { en: 'Valve', bn: 'ভালভ', domains: ['product', 'generic'] },
  { en: 'Tap', bn: 'ট্যাপ', domains: ['product', 'generic'] },
  { en: 'Tank', bn: 'ট্যাংক', domains: ['product', 'generic'] },
  { en: 'Pump', bn: 'পাম্প', domains: ['product', 'generic'] },
  { en: 'Motor', bn: 'মোটর', domains: ['product', 'generic'] },
  { en: 'Switch', bn: 'সুইচ', domains: ['product', 'generic'] },
  { en: 'Socket', bn: 'সকেট', domains: ['product', 'generic'] },
  { en: 'Cable', bn: 'কেবল', domains: ['product', 'generic'] },
  { en: 'Wire', bn: 'তার', domains: ['product', 'generic'] },
  { en: 'Breaker', bn: 'ব্রেকার', domains: ['product', 'generic'] },
  { en: 'Bulb', bn: 'বাল্ব', domains: ['product', 'generic'] },
  { en: 'Light', bn: 'লাইট', domains: ['product', 'generic'] },
  { en: 'Fan', bn: 'ফ্যান', domains: ['product', 'generic'] },
  { en: 'Paint', bn: 'রং', domains: ['product', 'generic'] },
  { en: 'Color', bn: 'রং', aliasesEn: ['colour'], domains: ['product', 'generic'] },
  { en: 'Brush', bn: 'ব্রাশ', domains: ['product', 'generic'] },
  { en: 'Varnish', bn: 'বার্নিশ', domains: ['product', 'generic'] },
  { en: 'Putty', bn: 'পুটিং', domains: ['product', 'generic'] },
  { en: 'Glue', bn: 'আঠা', domains: ['product', 'generic'] },
  { en: 'Adhesive', bn: 'আঠা', domains: ['product', 'generic'] },
  { en: 'Cement', bn: 'সিমেন্ট', domains: ['product', 'generic'] },
  { en: 'Portland', bn: 'পোর্টল্যান্ড', domains: ['product', 'generic'] },
  { en: 'Sand', bn: 'বালি', domains: ['product', 'generic'] },
  { en: 'Brick', bn: 'ইট', domains: ['product', 'generic'] },
  { en: 'Stone', bn: 'পাথর', domains: ['product', 'generic'] },
  { en: 'Tile', bn: 'টাইলস', aliasesEn: ['tiles'], domains: ['product', 'generic'] },
  { en: 'Electric', bn: 'ইলেকট্রিক', domains: ['product', 'generic'] },
  { en: 'Cordless', bn: 'কর্ডলেস', domains: ['product', 'generic'] },
  { en: 'Heavy', bn: 'ভারী', domains: ['product', 'generic'] },
  { en: 'Duty', bn: 'ডিউটি', domains: ['product', 'generic'] },
  { en: 'Stainless', bn: 'স্টেইনলেস', domains: ['product', 'generic'] },
  { en: 'Hand', bn: 'হ্যান্ড', domains: ['product', 'generic'] },
  { en: 'Power', bn: 'পাওয়ার', domains: ['product', 'generic'] },
  { en: 'Concrete', bn: 'কংক্রিট', domains: ['product', 'generic'] },
  { en: 'White', bn: 'সাদা', domains: ['product', 'generic'] },
  { en: 'Black', bn: 'কালো', domains: ['product', 'generic'] },
  { en: 'Red', bn: 'লাল', domains: ['product', 'generic'] },
  { en: 'Green', bn: 'সবুজ', domains: ['product', 'generic'] },
  { en: 'Blue', bn: 'নীল', domains: ['product', 'generic'] },
  { en: 'Small', bn: 'ছোট', domains: ['product', 'generic'] },
  { en: 'Medium', bn: 'মাঝারি', domains: ['product', 'generic'] },
  { en: 'Large', bn: 'বড়', domains: ['product', 'generic'] },
  { en: 'Big', bn: 'বড়', domains: ['product', 'generic'] },
  { en: 'Extra', bn: 'এক্সট্রা', domains: ['product', 'generic'] },
  { en: 'Special', bn: 'স্পেশাল', domains: ['product', 'generic'] },
  { en: 'Premium', bn: 'প্রিমিয়াম', domains: ['product', 'generic'] },
  { en: 'Super', bn: 'সুপার', domains: ['product', 'generic'] },
  { en: 'Standard', bn: 'স্ট্যান্ডার্ড', domains: ['product', 'generic'] },

  // Grocery & Essentials
  { en: 'Miniket', bn: 'মিনিকেট', domains: ['product', 'generic'] },
  { en: 'Najirshail', bn: 'নাজিরশাইল', domains: ['product', 'generic'] },
  { en: 'Chinigura', bn: 'চিনিগুঁড়া', domains: ['product', 'generic'] },
  { en: 'Basmati', bn: 'বাসমতী', domains: ['product', 'generic'] },
  { en: 'Rice', bn: 'চাল', domains: ['product', 'generic'] },
  { en: 'Soybean', bn: 'সয়াবিন', domains: ['product', 'generic'] },
  { en: 'Mustard', bn: 'সরিষা', domains: ['product', 'generic'] },
  { en: 'Oil', bn: 'তেল', domains: ['product', 'generic'] },
  { en: 'Sugar', bn: 'চিনি', domains: ['product', 'generic'] },
  { en: 'Refined', bn: 'পরিশোধিত', domains: ['product', 'generic'] },
  { en: 'Fresh', bn: 'ফ্রেশ', domains: ['product', 'generic'] },
  { en: 'Flour', bn: 'আটা', domains: ['product', 'generic'] },
  { en: 'Maida', bn: 'ময়দা', domains: ['product', 'generic'] },
  { en: 'Lentil', bn: 'ডাল', domains: ['product', 'generic'] },
  { en: 'Salt', bn: 'লবণ', domains: ['product', 'generic'] },
  { en: 'Tea', bn: 'চা', domains: ['product', 'generic'] },
  { en: 'Milk', bn: 'দুধ', domains: ['product', 'generic'] },
  { en: 'Soap', bn: 'সাবান', domains: ['product', 'generic'] },
  { en: 'Detergent', bn: 'ডিটারজেন্ট', domains: ['product', 'generic'] },
  { en: 'Spice', bn: 'মসলা', domains: ['product', 'generic'] },
  { en: 'Turmeric', bn: 'হলুদ', domains: ['product', 'generic'] },
  { en: 'Chili', bn: 'মরিচ', domains: ['product', 'generic'] },
  { en: 'Onion', bn: 'পেঁয়াজ', domains: ['product', 'generic'] },
  { en: 'Garlic', bn: 'রসুন', domains: ['product', 'generic'] },
  { en: 'Potato', bn: 'আলু', domains: ['product', 'generic'] },
  { en: 'Water', bn: 'পানি', domains: ['product', 'generic'] },
  { en: 'Item', bn: 'পণ্য', domains: ['product', 'generic'] },

  // Packaging & Measurement Words
  { en: 'Sack', bn: 'বস্তা', domains: ['product', 'generic'] },
  { en: 'Bottle', bn: 'বোতল', domains: ['product', 'generic'] },
  { en: 'Bag', bn: 'ব্যাগ', domains: ['product', 'generic'] },
  { en: 'Box', bn: 'বক্স', domains: ['product', 'generic'] },
  { en: 'Carton', bn: 'কার্টন', domains: ['product', 'generic'] },
  { en: 'Pack', bn: 'প্যাক', domains: ['product', 'generic'] },
  { en: 'Packet', bn: 'প্যাকেট', domains: ['product', 'generic'] },
  { en: 'Piece', bn: 'পিস', aliasesEn: ['pcs'], domains: ['product', 'generic'] },
  { en: 'Dozen', bn: 'ডজন', domains: ['product', 'generic'] },
  { en: 'Pair', bn: 'জোড়া', domains: ['product', 'generic'] },
  { en: 'Set', bn: 'সেট', domains: ['product', 'generic'] },
  { en: 'Roll', bn: 'রোল', domains: ['product', 'generic'] },
  { en: 'Bundle', bn: 'বান্ডিল', domains: ['product', 'generic'] },
  { en: 'Tin', bn: 'টিন', domains: ['product', 'generic'] },
  { en: 'Drum', bn: 'ড্রাম', domains: ['product', 'generic'] },
  { en: 'kg', bn: 'কেজি', domains: ['product', 'generic'] },
  { en: 'gm', bn: 'গ্রাম', aliasesEn: ['gram'], domains: ['product', 'generic'] },
  { en: 'L', bn: 'লিটার', aliasesEn: ['liter', 'litre'], domains: ['product', 'generic'] },
  { en: 'ml', bn: 'মিলি', domains: ['product', 'generic'] },
  { en: 'ft', bn: 'ফুট', aliasesEn: ['feet'], domains: ['product', 'generic'] },
  { en: 'inch', bn: 'ইঞ্চি', domains: ['product', 'generic'] },
  { en: 'mm', bn: 'মিমি', domains: ['product', 'generic'] },
  { en: 'cm', bn: 'সেমি', domains: ['product', 'generic'] },
  { en: 'Meter', bn: 'মিটার', domains: ['product', 'generic'] },

  // Business, Entity & Ledger Terms
  { en: 'Hardware', bn: 'হার্ডওয়্যার', domains: ['business', 'generic'] },
  { en: 'Traders', bn: 'ট্রেডার্স', domains: ['business', 'generic'] },
  { en: 'Trading', bn: 'ট্রেডিং', domains: ['business', 'generic'] },
  { en: 'Enterprise', bn: 'এন্টারপ্রাইজ', domains: ['business', 'generic'] },
  { en: 'Store', bn: 'স্টোর', domains: ['business', 'generic'] },
  { en: 'Stores', bn: 'স্টোর্স', domains: ['business', 'generic'] },
  { en: 'General', bn: 'জেনারেল', domains: ['business', 'generic'] },
  { en: 'Mart', bn: 'মার্ট', domains: ['business', 'generic'] },
  { en: 'Shop', bn: 'দোকান', domains: ['business', 'note', 'generic'] },
  { en: 'Agro', bn: 'অ্যাগ্রো', domains: ['business', 'generic'] },
  { en: 'Mills', bn: 'মিলস', domains: ['business', 'generic'] },
  { en: 'Mill', bn: 'মিল', domains: ['business', 'generic'] },
  { en: 'Edible', bn: 'এডিবল', domains: ['business', 'generic'] },
  { en: 'Co', bn: 'কোং', domains: ['business', 'generic'] },
  { en: 'Company', bn: 'কোম্পানি', domains: ['business', 'generic'] },
  { en: 'Limited', bn: 'লিমিটেড', aliasesEn: ['ltd'], domains: ['business', 'generic'] },
  { en: 'Distributors', bn: 'ডিস্ট্রিবিউটরস', domains: ['business', 'generic'] },
  { en: 'Refinery', bn: 'রিফাইনারি', domains: ['business', 'generic'] },
  { en: 'Construction', bn: 'কনস্ট্রাকশন', domains: ['business', 'generic'] },
  { en: 'Builders', bn: 'বিল্ডার্স', domains: ['business', 'generic'] },
  { en: 'Grocery', bn: 'গ্রোসারি', domains: ['business', 'generic'] },
  { en: 'Timberland', bn: 'টিম্বারল্যান্ড', domains: ['business', 'generic'] },
  { en: 'Furniture', bn: 'ফার্নিচার', domains: ['business', 'generic'] },
  { en: 'Electronics', bn: 'ইলেকট্রনিক্স', domains: ['business', 'generic'] },
  { en: 'Agency', bn: 'এজেন্সি', domains: ['business', 'generic'] },
  { en: 'Brothers', bn: 'ব্রাদার্স', domains: ['business', 'generic'] },
  { en: 'Sons', bn: 'সন্স', domains: ['business', 'generic'] },
  { en: 'Corporation', bn: 'কর্পোরেশন', domains: ['business', 'generic'] },
  { en: 'Suppliers', bn: 'সাপ্লায়ার্স', domains: ['business', 'generic'] },
  { en: 'And', bn: 'অ্যান্ড', domains: ['business', 'generic'] },
  { en: 'Bismillah', bn: 'বিসমিল্লাহ', domains: ['business', 'person', 'generic'] },
  { en: 'Al-Madina', bn: 'আল-মদিনা', domains: ['business', 'generic'] },
  { en: 'Madina', bn: 'মদিনা', domains: ['business', 'generic'] },
  { en: 'Rahmania', bn: 'রহমানিয়া', domains: ['business', 'generic'] },
  { en: 'Janata', bn: 'জনতা', domains: ['business', 'generic'] },
  { en: 'Popular', bn: 'পপুলার', domains: ['business', 'generic'] },
  { en: 'New', bn: 'নিউ', domains: ['business', 'generic'] },
  { en: 'Star', bn: 'স্টার', domains: ['business', 'generic'] },
  { en: 'Royal', bn: 'রয়্যাল', domains: ['business', 'generic'] },

  // Bangladeshi Names (Phonetic Transliterations)
  { en: 'Abdul', bn: 'আব্দুল', domains: ['person', 'business', 'generic'] },
  { en: 'Karim', bn: 'করিম', aliasesEn: ['kareem', 'korim'], domains: ['person', 'business', 'generic'] },
  { en: 'Rahim', bn: 'রহিম', aliasesEn: ['raheem', 'rohim'], domains: ['person', 'business', 'generic'] },
  { en: 'Hasan', bn: 'হাসান', aliasesEn: ['hassan'], domains: ['person', 'business', 'generic'] },
  { en: 'Hossain', bn: 'হোসেন', aliasesEn: ['husain', 'hussain'], domains: ['person', 'business', 'generic'] },
  { en: 'Nadia', bn: 'নাদিয়া', domains: ['person', 'business', 'generic'] },
  { en: 'Rafiq', bn: 'রফিক', aliasesEn: ['rafique'], domains: ['person', 'business', 'generic'] },
  { en: 'Mizan', bn: 'মিজান', domains: ['person', 'business', 'generic'] },
  { en: 'Vai', bn: 'ভাই', aliasesEn: ['bhai'], domains: ['person', 'business', 'generic'] },
  { en: 'Tariqul', bn: 'তারিকুল', domains: ['person', 'generic'] },
  { en: 'Islam', bn: 'ইসলাম', domains: ['person', 'business', 'generic'] },
  { en: 'Kamal', bn: 'কামাল', domains: ['person', 'generic'] },
  { en: 'Jamal', bn: 'জামাল', domains: ['person', 'generic'] },
  { en: 'Salam', bn: 'সালাম', domains: ['person', 'generic'] },
  { en: 'Kalam', bn: 'কালাম', domains: ['person', 'generic'] },
  { en: 'Alam', bn: 'আলম', domains: ['person', 'generic'] },
  { en: 'Ahmed', bn: 'আহমেদ', aliasesEn: ['ahmad'], domains: ['person', 'generic'] },
  { en: 'Uddin', bn: 'উদ্দিন', domains: ['person', 'generic'] },
  { en: 'Rahman', bn: 'রহমান', domains: ['person', 'generic'] },
  { en: 'Chowdhury', bn: 'চৌধুরী', domains: ['person', 'generic'] },
  { en: 'Mia', bn: 'মিয়া', aliasesEn: ['miah'], domains: ['person', 'generic'] },
  { en: 'Sheikh', bn: 'শেখ', domains: ['person', 'generic'] },
  { en: 'Sarkar', bn: 'সরকার', aliasesEn: ['sarker'], domains: ['person', 'generic'] },
  { en: 'Bhuiyan', bn: 'ভূঁইয়া', domains: ['person', 'generic'] },
  { en: 'Khan', bn: 'খান', domains: ['person', 'generic'] },
  { en: 'Mehedi', bn: 'মেহেদী', domains: ['person', 'generic'] },
  { en: 'Sakib', bn: 'সাকিব', aliasesEn: ['shakib'], domains: ['person', 'generic'] },
  { en: 'Rakib', bn: 'রাকিব', domains: ['person', 'generic'] },
  { en: 'Faruk', bn: 'ফারুক', aliasesEn: ['faruq', 'farooq'], domains: ['person', 'generic'] },
  { en: 'Nasir', bn: 'নাসির', domains: ['person', 'generic'] },
  { en: 'Monir', bn: 'মনির', domains: ['person', 'generic'] },
  { en: 'Babul', bn: 'বাবুল', domains: ['person', 'generic'] },
  { en: 'Sumon', bn: 'সুমন', domains: ['person', 'generic'] },
  { en: 'Rubel', bn: 'রুবেল', domains: ['person', 'generic'] },
  { en: 'Sohel', bn: 'সোহেল', domains: ['person', 'generic'] },
  { en: 'Imran', bn: 'ইমরান', domains: ['person', 'generic'] },
  { en: 'Arif', bn: 'আরিফ', domains: ['person', 'generic'] },
  { en: 'Sharif', bn: 'শরীফ', domains: ['person', 'generic'] },
  { en: 'Habib', bn: 'হাবিব', domains: ['person', 'generic'] },
  { en: 'Zakir', bn: 'জাকির', domains: ['person', 'generic'] },
  { en: 'Shafiq', bn: 'শফিক', domains: ['person', 'generic'] },
  { en: 'Latif', bn: 'লতিফ', domains: ['person', 'generic'] },
  { en: 'Rashid', bn: 'রশিদ', domains: ['person', 'generic'] },
  { en: 'Majid', bn: 'মজিদ', domains: ['person', 'generic'] },
  { en: 'Aziz', bn: 'আজিজ', domains: ['person', 'generic'] },
  { en: 'Mahmud', bn: 'মাহমুদ', domains: ['person', 'generic'] },
  { en: 'Meghna', bn: 'মেঘনা', domains: ['business', 'address', 'generic'] },
  { en: 'Padma', bn: 'পদ্মা', domains: ['business', 'address', 'generic'] },
  { en: 'Jamuna', bn: 'যমুনা', domains: ['business', 'address', 'generic'] },

  // Bangladeshi Address & Place Terms
  { en: 'Dhaka', bn: 'ঢাকা', domains: ['address', 'generic'] },
  { en: 'Chattogram', bn: 'চট্টগ্রাম', aliasesEn: ['chittagong'], domains: ['address', 'generic'] },
  { en: 'Sylhet', bn: 'সিলেট', domains: ['address', 'generic'] },
  { en: 'Rajshahi', bn: 'রাজশাহী', domains: ['address', 'generic'] },
  { en: 'Khulna', bn: 'খুলনা', domains: ['address', 'generic'] },
  { en: 'Barishal', bn: 'বরিশাল', aliasesEn: ['barisal'], domains: ['address', 'generic'] },
  { en: 'Rangpur', bn: 'রংপুর', domains: ['address', 'generic'] },
  { en: 'Cumilla', bn: 'কুমিল্লা', aliasesEn: ['comilla'], domains: ['address', 'generic'] },
  { en: 'Gazipur', bn: 'গাজীপুর', domains: ['address', 'generic'] },
  { en: 'Narayanganj', bn: 'নারায়ণগঞ্জ', domains: ['address', 'generic'] },
  { en: 'Mirpur', bn: 'মিরপুর', domains: ['address', 'generic'] },
  { en: 'Uttara', bn: 'উত্তরা', domains: ['address', 'generic'] },
  { en: 'Dhanmondi', bn: 'ধানমন্ডি', domains: ['address', 'generic'] },
  { en: 'Gulshan', bn: 'গুলশান', domains: ['address', 'generic'] },
  { en: 'Motijheel', bn: 'মতিঝিল', domains: ['address', 'generic'] },
  { en: 'Jatrabari', bn: 'যাত্রাবাড়ী', domains: ['address', 'generic'] },
  { en: 'Nawabpur', bn: 'নবাবপুর', domains: ['address', 'generic'] },
  { en: 'Chawkbazar', bn: 'চকবাজার', domains: ['address', 'generic'] },
  { en: 'Bazar', bn: 'বাজার', aliasesEn: ['bazaar'], domains: ['address', 'business', 'generic'] },
  { en: 'Market', bn: 'মার্কেট', domains: ['address', 'business', 'generic'] },
  { en: 'Road', bn: 'রোড', domains: ['address', 'generic'] },
  { en: 'House', bn: 'বাড়ি', domains: ['address', 'generic'] },
  { en: 'Lane', bn: 'লেন', domains: ['address', 'generic'] },
  { en: 'Sector', bn: 'সেক্টর', domains: ['address', 'generic'] },
  { en: 'Block', bn: 'ব্লক', domains: ['address', 'generic'] },
  { en: 'Avenue', bn: 'অ্যাভিনিউ', domains: ['address', 'generic'] },
  { en: 'Bangladesh', bn: 'বাংলাদেশ', domains: ['address', 'generic'] },

  // Ledger / Expense / Adjustment Words
  { en: 'Rent', bn: 'ভাড়া', domains: ['note', 'generic'] },
  { en: 'Salary', bn: 'বেতন', domains: ['note', 'generic'] },
  { en: 'Wages', bn: 'মজুরি', domains: ['note', 'generic'] },
  { en: 'Taxes', bn: 'কর', domains: ['note', 'generic'] },
  { en: 'Commission', bn: 'কমিশন', domains: ['note', 'generic'] },
  { en: 'Advance', bn: 'অগ্রিম', domains: ['note', 'generic'] },
  { en: 'Opening', bn: 'প্রারম্ভিক', domains: ['note', 'generic'] },
  { en: 'Balance', bn: 'ব্যালেন্স', domains: ['note', 'generic'] },
  { en: 'Cash', bn: 'নগদ', domains: ['note', 'generic'] },
  { en: 'Bank', bn: 'ব্যাংক', domains: ['note', 'generic'] },
  { en: 'bKash', bn: 'বিকাশ', domains: ['note', 'generic'] },
  { en: 'Nagad', bn: 'নগদ', domains: ['note', 'generic'] },
  { en: 'Rocket', bn: 'রকেট', domains: ['note', 'generic'] },
  { en: 'Payment', bn: 'পরিশোধ', domains: ['note', 'generic'] },
  { en: 'Settlement', bn: 'পরিশোধ', domains: ['note', 'generic'] },
  { en: 'Collection', bn: 'আদায়', domains: ['note', 'generic'] },
  { en: 'Deposit', bn: 'জমা', domains: ['note', 'generic'] },
  { en: 'Adjustment', bn: 'সমন্বয়', domains: ['note', 'generic'] },
  { en: 'Transfer', bn: 'ট্রান্সফার', domains: ['note', 'generic'] },
  { en: 'Month', bn: 'মাস', domains: ['note', 'generic'] },
  { en: 'Paid', bn: 'প্রদান', domains: ['note', 'generic'] },
  { en: 'Received', bn: 'প্রাপ্ত', domains: ['note', 'generic'] },
  { en: 'Due', bn: 'বকেয়া', domains: ['note', 'generic'] },
  { en: 'Partial', bn: 'আংশিক', domains: ['note', 'generic'] },
  { en: 'Full', bn: 'সম্পূর্ণ', domains: ['note', 'generic'] },
];

// Build fast lookup maps
const PHRASE_EN_TO_BN = new Map<string, string>();
const PHRASE_BN_TO_EN = new Map<string, string>();
const WORD_EN_TO_BN = new Map<string, string>();
const WORD_BN_TO_EN = new Map<string, string>();
const SORTED_EN_PHRASES: Array<{ lower: string; bn: string }> = [];
const SORTED_BN_PHRASES: Array<{ norm: string; en: string }> = [];

for (const entry of BILINGUAL_ENTRIES) {
  const enTrim = entry.en.trim();
  const bnTrim = normalizeBanglaNFC(entry.bn.trim());
  const isMulti = /\s/.test(enTrim);

  if (isMulti) {
    PHRASE_EN_TO_BN.set(enTrim.toLowerCase(), bnTrim);
    PHRASE_BN_TO_EN.set(bnTrim, enTrim);
    SORTED_EN_PHRASES.push({ lower: enTrim.toLowerCase(), bn: bnTrim });
    SORTED_BN_PHRASES.push({ norm: bnTrim, en: enTrim });
  } else {
    if (!WORD_EN_TO_BN.has(enTrim.toLowerCase())) {
      WORD_EN_TO_BN.set(enTrim.toLowerCase(), bnTrim);
    }
    for (const alias of entry.aliasesEn || []) {
      if (!WORD_EN_TO_BN.has(alias.toLowerCase())) {
        WORD_EN_TO_BN.set(alias.toLowerCase(), bnTrim);
      }
    }
    if (!WORD_BN_TO_EN.has(bnTrim)) {
      WORD_BN_TO_EN.set(bnTrim, enTrim);
    }
    for (const aliasBn of entry.aliasesBn || []) {
      const normAlias = normalizeBanglaNFC(aliasBn.trim());
      if (!WORD_BN_TO_EN.has(normAlias)) {
        WORD_BN_TO_EN.set(normAlias, enTrim);
      }
    }
  }
}

SORTED_EN_PHRASES.sort((a, b) => b.lower.length - a.lower.length);
SORTED_BN_PHRASES.sort((a, b) => b.norm.length - a.norm.length);

// Session + localStorage user-entered phrase memory for exact round-trip conversion
const MEMORY_STORAGE_KEY = 'accountsez_bilingual_memory_v1';
const sessionEnToBn = new Map<string, string>();
const sessionBnToEn = new Map<string, string>();
let memoryLoaded = false;

function loadMemoryOnce() {
  if (memoryLoaded) return;
  memoryLoaded = true;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Array<[string, string]>;
    if (Array.isArray(parsed)) {
      for (const pair of parsed) {
        if (Array.isArray(pair) && typeof pair[0] === 'string' && typeof pair[1] === 'string') {
          const enKey = pair[0].trim();
          const bnVal = normalizeBanglaNFC(pair[1].trim());
          if (enKey && bnVal) {
            sessionEnToBn.set(enKey.toLowerCase(), bnVal);
            sessionBnToEn.set(bnVal, enKey);
          }
        }
      }
    }
  } catch {
    // ignore storage failures
  }
}

function persistMemory() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const entries: Array<[string, string]> = [];
    for (const [bn, en] of sessionBnToEn.entries()) {
      entries.push([en, bn]);
    }
    window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(entries.slice(-300)));
  } catch {
    // ignore storage failures
  }
}

/**
 * Registers an exact user-entered EN <-> BN pair so toggling between English and
 * Bangla restores custom names or informal spellings (e.g. "Mahagony Door" <-> "মেহগনি দরজা").
 */
export function registerBilingualPair(enText: string, bnText: string): void {
  loadMemoryOnce();
  const enClean = enText.trim();
  const bnClean = normalizeBanglaNFC(bnText.trim());
  if (!enClean || !bnClean) return;
  if (!ENGLISH_CHAR_RE.test(enClean) || !BANGLA_CHAR_RE.test(bnClean)) return;

  sessionEnToBn.set(enClean.toLowerCase(), bnClean);
  sessionBnToEn.set(bnClean, enClean);

  // Also learn single-token correspondence when word counts match cleanly
  const enWords = enClean.split(/\s+/).filter(Boolean);
  const bnWords = bnClean.split(/\s+/).filter(Boolean);
  if (enWords.length > 1 && enWords.length === bnWords.length) {
    for (let i = 0; i < enWords.length; i++) {
      const ew = enWords[i].toLowerCase();
      const bw = bnWords[i];
      if (/^[a-z]+$/i.test(ew) && BANGLA_CHAR_RE.test(bw) && !sessionBnToEn.has(bw)) {
        sessionBnToEn.set(bw, capitalizeWord(enWords[i]));
        sessionEnToBn.set(ew, bw);
      }
    }
  }

  persistMemory();
}

function capitalizeWord(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

// ============================================================================
// Rule-based Avro-style Phonetic English -> Bangla Transliterator (Fallback)
// ============================================================================

const EN_CONSONANTS: Array<[string, string]> = [
  ['chh', 'ছ'],
  ['ksh', 'ক্ষ'],
  ['ng', 'ং'],
  ['nk', 'ঙ্ক'],
  ['sh', 'শ'],
  ['ch', 'চ'],
  ['kh', 'খ'],
  ['gh', 'ঘ'],
  ['jh', 'ঝ'],
  ['th', 'থ'],
  ['dh', 'ধ'],
  ['ph', 'ফ'],
  ['bh', 'ভ'],
  ['rh', 'ঢ়'],
  ['thh', 'ঠ'],
  ['k', 'ক'],
  ['g', 'গ'],
  ['c', 'ক'],
  ['j', 'জ'],
  ['t', 'ত'],
  ['d', 'দ'],
  ['n', 'ন'],
  ['p', 'প'],
  ['f', 'ফ'],
  ['b', 'ব'],
  ['v', 'ভ'],
  ['m', 'ম'],
  ['y', 'য়'],
  ['r', 'র'],
  ['l', 'ল'],
  ['s', 'স'],
  ['h', 'হ'],
  ['z', 'জ'],
  ['w', 'ও'],
  ['q', 'ক'],
  ['x', 'ক্স'],
];

const EN_VOWELS_INDEP: Array<[string, string]> = [
  ['oo', 'উ'],
  ['ee', 'ঈ'],
  ['aa', 'আ'],
  ['ai', 'আই'],
  ['au', 'ঔ'],
  ['ou', 'ঔ'],
  ['oi', 'ঐ'],
  ['ei', 'এই'],
  ['a', 'আ'],
  ['i', 'ই'],
  ['u', 'উ'],
  ['e', 'এ'],
  ['o', 'অ'],
];

const EN_VOWELS_MATRA: Array<[string, string]> = [
  ['oo', 'ু'],
  ['ee', 'ী'],
  ['aa', 'া'],
  ['ai', 'ৈ'],
  ['au', 'ৌ'],
  ['ou', 'ৌ'],
  ['oi', 'ৈ'],
  ['a', 'া'],
  ['i', 'ি'],
  ['u', 'ু'],
  ['e', 'ে'],
  ['o', 'ো'],
];

export function transliterateEnWordToBn(word: string): string {
  const lower = word.toLowerCase();
  if (!lower || !/[a-z]/.test(lower)) return word;

  // Handle common English trailing silent 'e' on multi-syllable words (e.g., store, mobile)
  const effective =
    lower.length >= 4 &&
    lower.endsWith('e') &&
    !/[aeiou]e$/.test(lower) &&
    !/(ch|sh|th|ph)e$/.test(lower)
      ? lower.slice(0, -1)
      : lower;

  let out = '';
  let i = 0;
  let prevWasConsonant = false;

  const matchFrom = (table: Array<[string, string]>, pos: number): [string, string] | null => {
    for (const [pat, rep] of table) {
      if (effective.startsWith(pat, pos)) return [pat, rep];
    }
    return null;
  };

  while (i < effective.length) {
    const ch = effective[i];
    if (ch >= '0' && ch <= '9') {
      out += toBanglaDigits(ch);
      i++;
      prevWasConsonant = false;
      continue;
    }

    if (prevWasConsonant) {
      // Check vowel matra first
      const vMatra = matchFrom(EN_VOWELS_MATRA, i);
      if (vMatra) {
        const [pat, matra] = vMatra;
        // In Bengali, unstressed short 'a' after a consonant often maps to inherent vowel (empty matra)
        // when followed by a consonant inside words like "karim" -> "করিম", "kamal" -> "কামাল"
        if (pat === 'a' && i === 1 && effective.length >= 4 && !effective.startsWith('aa', i)) {
          // Inherent vowel (no explicit আ-কার) for initial "Ka-" / "Ra-" / "Sa-" unless "aa"
          // Wait: "Hasan" -> "হাসান", "Kamal" -> "কামাল" vs "Karim" -> "করিম", "Rahim" -> "রহিম".
          // Keeping আ-কার when followed by 2+ remaining chars? Let's keep explicit dictionary for
          // Karim/Rahim/Hasan and let generic fallback use আ-কার for clarity unless word starts with kar/rah.
          out += matra;
        } else if (pat === 'o' && i < effective.length - 1 && effective[i] === 'o' && !effective.startsWith('oo', i)) {
          // Short 'o' inside Bengali words is frequently inherent (e.g., "Monir" -> "মনির", "Kamol" -> "কমল")
          if (i === 1) {
            // keep ো on short CV names like Sohel -> সোহেল
            out += matra;
          } else {
            // omit inherent vowel inside consonant frame
          }
        } else {
          out += matra;
        }
        i += pat.length;
        prevWasConsonant = false;
        continue;
      }

      // Check consecutive consonant conjuncts (simple common clusters: bd, tr, dr, kr, pr, st, nt, nd, etc.)
      const nextCons = matchFrom(EN_CONSONANTS, i);
      if (nextCons) {
        const [pat, cons] = nextCons;
        const canConjunct =
          ['র', 'ল', 'দ', 'ত', 'ব', 'ন', 'ম', 'ক', 'ট', 'ড', 'স', 'জ'].includes(cons) &&
          i + pat.length < effective.length &&
          !/^(ং)/.test(cons) &&
          !out.endsWith('ং') &&
          !out.endsWith('্') &&
          // Avoid false conjuncts when next char is another consonant at word start/end unless vowel follows
          /[aeiou]/.test(effective[i + pat.length] || '');
        if (canConjunct && (cons === 'র' || cons === 'ল' || out.endsWith('ব') || out.endsWith('ন') || out.endsWith('স'))) {
          out += '্' + cons;
        } else {
          out += cons;
        }
        i += pat.length;
        prevWasConsonant = cons !== 'ং';
        continue;
      }
    } else {
      const vIndep = matchFrom(EN_VOWELS_INDEP, i);
      if (vIndep) {
        const [pat, vow] = vIndep;
        out += vow;
        i += pat.length;
        prevWasConsonant = false;
        continue;
      }

      const consMatch = matchFrom(EN_CONSONANTS, i);
      if (consMatch) {
        const [pat, cons] = consMatch;
        out += cons;
        i += pat.length;
        prevWasConsonant = cons !== 'ং';
        continue;
      }
    }

    out += ch;
    i++;
    prevWasConsonant = false;
  }

  return normalizeBanglaNFC(out);
}

// ============================================================================
// Rule-based Bangla -> Romanized English Transliterator (Fallback)
// ============================================================================

const BN_CONSONANT_MAP: Record<string, string> = {
  ক: 'k',
  খ: 'kh',
  গ: 'g',
  ঘ: 'gh',
  ঙ: 'ng',
  চ: 'ch',
  ছ: 'chh',
  জ: 'j',
  ঝ: 'jh',
  ঞ: 'n',
  ট: 't',
  ঠ: 'th',
  ড: 'd',
  ঢ: 'dh',
  ণ: 'n',
  ত: 't',
  থ: 'th',
  দ: 'd',
  ধ: 'dh',
  ন: 'n',
  প: 'p',
  ফ: 'f',
  ব: 'b',
  ভ: 'bh',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 'sh',
  ষ: 'sh',
  স: 's',
  হ: 'h',
  ড়: 'r',
  ঢ়: 'rh',
  য়: 'y',
  ৎ: 't',
  'ং': 'ng',
  'ঃ': 'h',
  'ঁ': 'n',
};

const BN_INDEP_VOWELS: Record<string, string> = {
  অ: 'o',
  আ: 'a',
  ই: 'i',
  ঈ: 'ee',
  উ: 'u',
  ঊ: 'oo',
  ঋ: 'ri',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
};

const BN_MATRAS: Record<string, string> = {
  'া': 'a',
  'ি': 'i',
  'ী': 'ee',
  'ু': 'u',
  'ূ': 'oo',
  'ৃ': 'ri',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
};

export function transliterateBnWordToEn(word: string): string {
  const nfc = normalizeBanglaNFC(word);
  if (!nfc || !BANGLA_CHAR_RE.test(nfc)) return word;

  const chars = Array.from(nfc);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch >= '\u09E6' && ch <= '\u09EF') {
      out += toAsciiDigits(ch);
      continue;
    }
    if (BN_INDEP_VOWELS[ch]) {
      out += BN_INDEP_VOWELS[ch];
      continue;
    }
    if (BN_MATRAS[ch]) {
      out += BN_MATRAS[ch];
      continue;
    }
    if (ch === '্') {
      continue;
    }
    if (BN_CONSONANT_MAP[ch]) {
      out += BN_CONSONANT_MAP[ch];
      const next = chars[i + 1];
      const isConjunctOrMatra =
        next === '্' || Boolean(next && BN_MATRAS[next]) || ch === 'ং' || ch === 'ৎ' || ch === 'ঁ';
      const isLastChar = i === chars.length - 1;
      const nextIsOnlyPunct = !next || !BANGLA_CHAR_RE.test(next);

      if (!isConjunctOrMatra && !isLastChar && !nextIsOnlyPunct) {
        // Insert inherent vowel 'a' between bare consonants inside words (e.g., করিম -> Karim, রহিম -> Rahim)
        out += 'a';
      }
      continue;
    }
    out += ch;
  }

  return capitalizeWord(out);
}

// ============================================================================
// Core Bidirectional Conversion & Localization
// ============================================================================

function convertSingleEnTokenToBn(token: string): string {
  if (!token) return token;
  if (/^\d+$/.test(token)) return toBanglaDigits(token);

  // Mixed digit + unit token like "50kg", "5L", "500ml"
  const numUnitMatch = /^(\d+(?:\.\d+)?)([a-zA-Z]+)$/.exec(token);
  if (numUnitMatch) {
    const numBn = toBanglaDigits(numUnitMatch[1]);
    const unitBn = WORD_EN_TO_BN.get(numUnitMatch[2].toLowerCase());
    if (unitBn) return `${numBn}${unitBn}`;
    return `${numBn}${transliterateEnWordToBn(numUnitMatch[2])}`;
  }

  const lower = token.toLowerCase();
  const mem = sessionEnToBn.get(lower);
  if (mem) return mem;

  const dictHit = WORD_EN_TO_BN.get(lower);
  if (dictHit) return dictHit;

  // Handle common plural suffix (e.g., doors -> দরজা, bottles -> বোতল)
  if (lower.length > 4 && lower.endsWith('s')) {
    const singular = lower.slice(0, -1);
    const singularHit = WORD_EN_TO_BN.get(singular);
    if (singularHit) return singularHit;
  }

  return transliterateEnWordToBn(token);
}

function convertSingleBnTokenToEn(token: string, domainHint: BilingualDomainHint): string {
  if (!token) return token;
  const norm = normalizeBanglaNFC(token);
  if (/^[\u09E6-\u09EF]+$/.test(norm)) return toAsciiDigits(norm);

  // Mixed Bangla digit + Bangla unit token like "৫০কেজি", "৫লিটার"
  const numUnitMatch = /^([\u09E6-\u09EF]+(?:\.[\u09E6-\u09EF]+)?)([\u0980-\u09FF]+)$/.exec(norm);
  if (numUnitMatch) {
    const numEn = toAsciiDigits(numUnitMatch[1]);
    const unitEn = WORD_BN_TO_EN.get(numUnitMatch[2]);
    if (unitEn) return `${numEn}${unitEn}`;
    return `${numEn}${transliterateBnWordToEn(numUnitMatch[2])}`;
  }

  const mem = sessionBnToEn.get(norm);
  if (mem) return mem;

  const dictHit = WORD_BN_TO_EN.get(norm);
  if (dictHit) return dictHit;

  // Handle common Bengali suffixes like "-কে" ("করিমকে" -> "Karim") or "-এর" ("বিকাশের" -> "bKash")
  if (norm.endsWith('কে') && norm.length > 3) {
    const stem = norm.slice(0, -2);
    const stemHit = sessionBnToEn.get(stem) || WORD_BN_TO_EN.get(stem);
    if (stemHit) return stemHit;
  }
  if (norm.endsWith('ের') && norm.length > 3) {
    const stem = norm.slice(0, -2);
    const stemHit = sessionBnToEn.get(stem) || WORD_BN_TO_EN.get(stem);
    if (stemHit) return stemHit;
  }

  const translit = transliterateBnWordToEn(norm);
  if (domainHint === 'note' || domainHint === 'product') {
    return translit;
  }
  return capitalizeWord(translit);
}

/**
 * Converts English phrase or word string into natural Bangla using curated
 * semantic/phonetic dictionary + phrase memory + Avro-style phonetic fallback.
 */
export function convertEnglishToBangla(
  input: string,
  _domainHint: BilingualDomainHint = 'generic'
): string {
  loadMemoryOnce();
  if (!input) return input;
  const trimmed = input.trim();
  if (!trimmed) return toBanglaDigits(input);

  // 1) Exact phrase memory or curated phrase hit
  const memExact = sessionEnToBn.get(trimmed.toLowerCase());
  if (memExact) {
    const leading = input.slice(0, input.length - input.trimStart().length);
    const trailing = input.slice(input.trimEnd().length);
    return `${leading}${memExact}${trailing}`;
  }
  const phraseExact = PHRASE_EN_TO_BN.get(trimmed.toLowerCase());
  if (phraseExact) {
    const leading = input.slice(0, input.length - input.trimStart().length);
    const trailing = input.slice(input.trimEnd().length);
    return `${leading}${phraseExact}${trailing}`;
  }

  // 2) Replace embedded known multi-word phrases inside longer text
  let working = input;
  for (const ph of SORTED_EN_PHRASES) {
    const escaped = ph.lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'gi');
    working = working.replace(re, ph.bn);
  }

  // Replace '&' surrounded by spaces with 'অ্যান্ড'
  working = working.replace(/\s&\s/g, ' অ্যান্ড ');

  // 3) Token-by-token conversion preserving whitespace & punctuation
  const replaced = working.replace(/[A-Za-z0-9]+(?:\.[0-9]+)?[A-Za-z]*/g, (tok) =>
    convertSingleEnTokenToBn(tok)
  );

  return normalizeBanglaNFC(toBanglaDigits(replaced));
}

/**
 * Converts Bangla phrase or word string into natural English using curated
 * semantic/phonetic dictionary + phrase memory + reverse Romanization fallback.
 */
export function convertBanglaToEnglish(
  input: string,
  domainHint: BilingualDomainHint = 'generic'
): string {
  loadMemoryOnce();
  if (!input) return input;
  const norm = normalizeBanglaNFC(input);
  const trimmed = norm.trim();
  if (!trimmed) return toAsciiDigits(norm);

  // 1) Exact phrase memory or curated phrase hit
  const memExact = sessionBnToEn.get(trimmed);
  if (memExact) {
    const leading = norm.slice(0, norm.length - norm.trimStart().length);
    const trailing = norm.slice(norm.trimEnd().length);
    return `${leading}${memExact}${trailing}`;
  }
  const phraseExact = PHRASE_BN_TO_EN.get(trimmed);
  if (phraseExact) {
    const leading = norm.slice(0, norm.length - norm.trimStart().length);
    const trailing = norm.slice(norm.trimEnd().length);
    return `${leading}${phraseExact}${trailing}`;
  }

  // 2) Replace embedded known multi-word Bangla phrases
  let working = norm;
  for (const ph of SORTED_BN_PHRASES) {
    if (working.includes(ph.norm)) {
      working = working.split(ph.norm).join(ph.en);
    }
  }

  // Replace 'অ্যান্ড' with '&' in business contexts or 'and' otherwise
  working = working.replace(
    /\sঅ্যান্ড\s/g,
    domainHint === 'business' ? ' & ' : ' and '
  );

  // 3) Token-by-token conversion preserving punctuation & whitespace
  const replaced = working.replace(/[\u0980-\u09FF]+/g, (tok) =>
    convertSingleBnTokenToEn(tok, domainHint)
  );

  return toAsciiDigits(replaced).replace(/[\u0964\u0965]/g, '.');
}

/**
 * Instantaneous bidirectional render-time localization for ANY stored record text
 * (product names, customer/supplier names, entities, addresses, notes, summaries).
 * Never mutates stored data; converts deterministically on display.
 */
export function localizeLedgerText(
  text: string | undefined | null,
  targetLang: Language,
  domainHint: BilingualDomainHint = 'generic'
): string {
  const raw = String(text ?? '');
  if (!raw) return '';

  if (targetLang === 'bn') {
    if (!containsEnglishLetters(raw)) {
      return normalizeBanglaNFC(toBanglaDigits(raw));
    }
    return convertEnglishToBangla(raw, domainHint);
  }

  // Target is English ('en')
  if (!containsBanglaChars(raw)) {
    return toAsciiDigits(raw);
  }
  return convertBanglaToEnglish(raw, domainHint);
}

/**
 * Gboard-style live conversion helper for Bangla Mode inputs.
 * Computes live converted candidate for any English letters present in `rawValue`
 * and supports Space-triggered conversion of the preceding ASCII token.
 */
export function convertTrailingEnglishWordOnSpace(
  rawValue: string,
  domainHint: BilingualDomainHint = 'generic'
): { nextValue: string; convertedPair?: { en: string; bn: string } } {
  // Trailing ASCII segment right before the caret/end (after space)
  const match = /^(.*?)([A-Za-z][A-Za-z0-9'-]*)$/.exec(rawValue);
  if (!match) {
    return { nextValue: `${toBanglaDigits(rawValue)} ` };
  }
  const [, prefix, enWord] = match;
  const bnWord = convertEnglishToBangla(enWord, domainHint);
  registerBilingualPair(enWord, bnWord);
  const fullEn = `${prefix}${enWord}`;
  const fullBn = `${toBanglaDigits(prefix)}${bnWord}`;
  if (!containsEnglishLetters(prefix) && BANGLA_CHAR_RE.test(fullBn)) {
    registerBilingualPair(fullEn, fullBn);
  }
  return {
    nextValue: `${fullBn} `,
    convertedPair: { en: enWord, bn: bnWord },
  };
}

export function suggestBanglaConversion(
  rawValue: string,
  domainHint: BilingualDomainHint = 'generic'
): string | null {
  if (!containsEnglishLetters(rawValue)) return null;
  const converted = convertEnglishToBangla(rawValue, domainHint);
  if (!converted || containsEnglishLetters(converted)) return null;
  return converted;
}
