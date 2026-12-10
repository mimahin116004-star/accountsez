import type { BusinessProfile, Language } from '../types/ledger.ts';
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
  { en: 'Abdul Karim', bn: 'আব্দুল করিম', aliasesBn: ['আবদুল করিম'], domains: ['person', 'generic'] },
  { en: 'Shagun Door', bn: 'সেগুন দরজা', aliasesEn: ['shagoon door', 'segun door', 'teak door'], domains: ['product', 'generic'] },
  { en: 'Mahogany Door', bn: 'মেহগনি দরজা', aliasesEn: ['mahagony door', 'mehogoni door'], domains: ['product', 'generic'] },
  { en: 'Gamari Door', bn: 'গামারি দরজা', domains: ['product', 'generic'] },
  { en: 'Door Frame', bn: 'দরজার চৌকাঠ', domains: ['product', 'generic'] },
  { en: 'Shagun Frame', bn: 'সেগুন চৌকাঠ', domains: ['product', 'generic'] },
  { en: 'Mahogany Frame', bn: 'মেহগনি চৌকাঠ', aliasesEn: ['mahagony frame'], domains: ['product', 'generic'] },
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
  { en: 'New Market', bn: 'নিউ মার্কেট', domains: ['address', 'business', 'generic'] },
  { en: 'Elephant Road', bn: 'এলিফ্যান্ট রোড', domains: ['address', 'generic'] },
  { en: 'Karwan Bazar', bn: 'কারওয়ান বাজার', aliasesEn: ['kawran bazar', 'kawran bazaar'], domains: ['address', 'generic'] },
  { en: 'Shakhari Bazar', bn: 'শাঁখারীবাজার', domains: ['address', 'generic'] },
  { en: "Cox's Bazar", bn: 'কক্সবাজার', aliasesEn: ['coxs bazar', 'cox bazar'], domains: ['address', 'generic'] },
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

  // Hardware, Timber, Doors, Furniture, Tools, Electrical, Construction & Grocery Product Words
  { en: 'Door', bn: 'দরজা', aliasesEn: ['doors'], domains: ['product', 'generic'] },
  { en: 'Frame', bn: 'চৌকাঠ', domains: ['product', 'generic'] },
  { en: 'Chowkath', bn: 'চৌকাঠ', aliasesEn: ['choukath', 'chowkat'], domains: ['product', 'generic'] },
  { en: 'Shagun', bn: 'সেগুন', aliasesEn: ['shagoon', 'sagun', 'sagoon', 'segun', 'teak', 'teek'], domains: ['product', 'generic'] },
  { en: 'Mahogany', bn: 'মেহগনি', aliasesEn: ['mahagony', 'mahogony', 'mahogani', 'mehogoni', 'mehgoni', 'mehogany'], aliasesBn: ['মেহগনী', 'মেহগুণি'], domains: ['product', 'generic'] },
  { en: 'Gamari', bn: 'গামারি', aliasesEn: ['gamar', 'gambhar'], domains: ['product', 'generic'] },
  { en: 'Shilkoroi', bn: 'শিলকড়াই', aliasesEn: ['shilkorai', 'shil koroi'], domains: ['product', 'generic'] },
  { en: 'Garjan', bn: 'গর্জন', aliasesEn: ['gorjan', 'gurjan'], domains: ['product', 'generic'] },
  { en: 'Chapalish', bn: 'চাপালিশ', domains: ['product', 'generic'] },
  { en: 'Jarul', bn: 'জারুল', domains: ['product', 'generic'] },
  { en: 'Akashmoni', bn: 'আকাশমণি', domains: ['product', 'generic'] },
  { en: 'Koroi', bn: 'কড়ই', domains: ['product', 'generic'] },
  { en: 'Chambol', bn: 'চাম্বল', domains: ['product', 'generic'] },
  { en: 'Sundari', bn: 'সুন্দরী', domains: ['product', 'generic'] },
  { en: 'Wood', bn: 'কাঠ', domains: ['product', 'generic'] },
  { en: 'Timber', bn: 'কাঠ', domains: ['product', 'generic'] },
  { en: 'Timber', bn: 'টিম্বার', domains: ['business'] },
  { en: 'Plank', bn: 'তক্তা', domains: ['product', 'generic'] },
  { en: 'Batten', bn: 'বাতা', domains: ['product', 'generic'] },
  { en: 'Beam', bn: 'বিম', domains: ['product', 'generic'] },
  { en: 'Pillar', bn: 'খুঁটি', domains: ['product', 'generic'] },
  { en: 'Shutter', bn: 'পাল্লা', aliasesEn: ['palla'], domains: ['product', 'generic'] },
  { en: 'Panel', bn: 'প্যানেল', domains: ['product', 'generic'] },
  { en: 'Partex', bn: 'পারটেক্স', domains: ['product', 'generic'] },
  { en: 'Melamine', bn: 'মেলামাইন', domains: ['product', 'generic'] },
  { en: 'Formica', bn: 'ফরমাইকা', domains: ['product', 'generic'] },
  { en: 'Polish', bn: 'পালিশ', domains: ['product', 'generic'] },
  { en: 'Lacquer', bn: 'ল্যাকার', domains: ['product', 'generic'] },
  { en: 'Spirit', bn: 'স্পিরিট', domains: ['product', 'generic'] },
  { en: 'Sandpaper', bn: 'সিরিশ কাগজ', domains: ['product', 'generic'] },
  { en: 'Sawmill', bn: 'সমিল', domains: ['business', 'address', 'generic'] },
  { en: 'Almirah', bn: 'আলমারি', domains: ['product', 'generic'] },
  { en: 'Bed', bn: 'খাট', domains: ['product', 'generic'] },
  { en: 'Sofa', bn: 'সোফা', domains: ['product', 'generic'] },
  { en: 'Table', bn: 'টেবিল', domains: ['product', 'generic'] },
  { en: 'Chair', bn: 'চেয়ার', domains: ['product', 'generic'] },
  { en: 'Wardrobe', bn: 'ওয়ারড্রোব', domains: ['product', 'generic'] },
  { en: 'Cabinet', bn: 'ক্যাবিনেট', domains: ['product', 'generic'] },
  { en: 'Window', bn: 'জানালা', domains: ['product', 'generic'] },
  { en: 'Grill', bn: 'গ্রিল', domains: ['product', 'generic'] },
  { en: 'Gate', bn: 'গেট', domains: ['product', 'address', 'generic'] },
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
  { en: 'Latch', bn: 'ছিটকিনি', domains: ['product', 'generic'] },
  { en: 'Tower', bn: 'টাওয়ার', domains: ['product', 'address', 'generic'] },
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
  { en: 'CFT', bn: 'সিএফটি', domains: ['product', 'generic'] },
  { en: 'SFT', bn: 'এসএফটি', domains: ['product', 'generic'] },
  { en: 'RFT', bn: 'আরএফটি', domains: ['product', 'generic'] },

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
  { en: 'Factory', bn: 'ফ্যাক্টরি', aliasesBn: ['কারখানা'], domains: ['business', 'generic'] },
  { en: 'Foundry', bn: 'ফাউন্ড্রি', domains: ['business', 'generic'] },
  { en: 'Industries', bn: 'ইন্ডাস্ট্রিজ', domains: ['business', 'generic'] },
  { en: 'Industry', bn: 'ইন্ডাস্ট্রি', domains: ['business', 'generic'] },
  { en: 'Garments', bn: 'গার্মেন্টস', domains: ['business', 'generic'] },
  { en: 'Textiles', bn: 'টেক্সটাইলস', domains: ['business', 'generic'] },
  { en: 'Textile', bn: 'টেক্সটাইল', domains: ['business', 'generic'] },
  { en: 'Packaging', bn: 'প্যাকেজিং', domains: ['business', 'generic'] },
  { en: 'Spinning', bn: 'স্পিনিং', domains: ['business', 'generic'] },
  { en: 'Engineering', bn: 'ইঞ্জিনিয়ারিং', domains: ['business', 'generic'] },
  { en: 'Bengal', bn: 'বেঙ্গল', domains: ['business', 'address', 'generic'] },
  { en: 'Mild', bn: 'মাইল্ড', domains: ['product', 'generic'] },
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
  { en: 'Abdul', bn: 'আব্দুল', aliasesBn: ['আবদুল'], domains: ['person', 'business', 'generic'] },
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
  { en: 'Mohammad', bn: 'মোহাম্মদ', aliasesEn: ['muhammad'], domains: ['person', 'generic'] },
  { en: 'Haji', bn: 'হাজী', domains: ['person', 'generic'] },
  { en: 'Alhaj', bn: 'আলহাজ্ব', domains: ['person', 'generic'] },
  { en: 'Tarek', bn: 'তারেক', aliasesEn: ['tariq'], domains: ['person', 'generic'] },
  { en: 'Nabil', bn: 'নাবিল', domains: ['person', 'generic'] },
  { en: 'Fahim', bn: 'ফাহিম', domains: ['person', 'generic'] },
  { en: 'Foysal', bn: 'ফয়সাল', aliasesEn: ['faisal'], domains: ['person', 'generic'] },
  { en: 'Rashed', bn: 'রাশেদ', domains: ['person', 'generic'] },
  { en: 'Jahir', bn: 'জহির', domains: ['person', 'generic'] },
  { en: 'Zahid', bn: 'জাহিদ', domains: ['person', 'generic'] },
  { en: 'Shahin', bn: 'শাহিন', aliasesEn: ['shaheen'], domains: ['person', 'generic'] },
  { en: 'Sajib', bn: 'সজীব', aliasesEn: ['sojib'], domains: ['person', 'generic'] },
  { en: 'Sajjad', bn: 'সাজ্জাদ', domains: ['person', 'generic'] },
  { en: 'Ashraf', bn: 'আশরাফ', domains: ['person', 'generic'] },
  { en: 'Firoz', bn: 'ফিরোজ', domains: ['person', 'generic'] },
  { en: 'Mamun', bn: 'মামুন', domains: ['person', 'generic'] },
  { en: 'Masud', bn: 'মাসুদ', domains: ['person', 'generic'] },
  { en: 'Nazmul', bn: 'নাজমুল', domains: ['person', 'generic'] },
  { en: 'Nurul', bn: 'নুরুল', domains: ['person', 'generic'] },
  { en: 'Parvez', bn: 'পারভেজ', domains: ['person', 'generic'] },
  { en: 'Rana', bn: 'রানা', domains: ['person', 'generic'] },
  { en: 'Rasel', bn: 'রাসেল', aliasesEn: ['russell'], domains: ['person', 'generic'] },
  { en: 'Riaz', bn: 'রিয়াজ', domains: ['person', 'generic'] },
  { en: 'Saiful', bn: 'সাইফুল', domains: ['person', 'generic'] },
  { en: 'Sattar', bn: 'সাত্তার', domains: ['person', 'generic'] },
  { en: 'Selim', bn: 'সেলিম', domains: ['person', 'generic'] },
  { en: 'Siddiq', bn: 'সিদ্দিক', domains: ['person', 'generic'] },
  { en: 'Sujon', bn: 'সুজন', domains: ['person', 'generic'] },
  { en: 'Zaman', bn: 'জামান', domains: ['person', 'generic'] },
  { en: 'Fatema', bn: 'ফাতেমা', domains: ['person', 'generic'] },
  { en: 'Ayesha', bn: 'আয়েশা', domains: ['person', 'generic'] },
  { en: 'Nusrat', bn: 'নুসরাত', domains: ['person', 'generic'] },
  { en: 'Sadia', bn: 'সাদিয়া', domains: ['person', 'generic'] },
  { en: 'Meghna', bn: 'মেঘনা', domains: ['business', 'address', 'generic'] },
  { en: 'Padma', bn: 'পদ্মা', domains: ['business', 'address', 'generic'] },
  { en: 'Jamuna', bn: 'যমুনা', domains: ['business', 'address', 'generic'] },

  // Bangladeshi Address, Locality, Upazila & District Terms
  { en: 'Keraniganj', bn: 'কেরানীগঞ্জ', aliasesEn: ['keranigonj', 'keranigunj', 'karaniganj'], aliasesBn: ['কেরানিগঞ্জ', 'কেরাণীগঞ্জ'], domains: ['address', 'generic'] },
  { en: 'Jinjira', bn: 'জিঞ্জিরা', domains: ['address', 'generic'] },
  { en: 'Savar', bn: 'সাভার', domains: ['address', 'generic'] },
  { en: 'Ashulia', bn: 'আশুলিয়া', domains: ['address', 'generic'] },
  { en: 'Dhamrai', bn: 'ধামরাই', domains: ['address', 'generic'] },
  { en: 'Nawabganj', bn: 'নবাবগঞ্জ', domains: ['address', 'generic'] },
  { en: 'Dohar', bn: 'দোহার', domains: ['address', 'generic'] },
  { en: 'Tongi', bn: 'টঙ্গী', domains: ['address', 'generic'] },
  { en: 'Kaliganj', bn: 'কালীগঞ্জ', domains: ['address', 'generic'] },
  { en: 'Sreepur', bn: 'শ্রীপুর', domains: ['address', 'generic'] },
  { en: 'Rupganj', bn: 'রূপগঞ্জ', domains: ['address', 'generic'] },
  { en: 'Sonargaon', bn: 'সোনারগাঁও', domains: ['address', 'generic'] },
  { en: 'Fatullah', bn: 'ফতুল্লা', domains: ['address', 'generic'] },
  { en: 'Siddhirganj', bn: 'সিদ্ধিরগঞ্জ', domains: ['address', 'generic'] },
  { en: 'Demra', bn: 'ডেমরা', domains: ['address', 'generic'] },
  { en: 'Shyampur', bn: 'শ্যামপুর', domains: ['address', 'generic'] },
  { en: 'Kamrangirchar', bn: 'কামরাঙ্গীরচর', domains: ['address', 'generic'] },
  { en: 'Lalbagh', bn: 'লালবাগ', domains: ['address', 'generic'] },
  { en: 'Sutrapur', bn: 'সূত্রাপুর', domains: ['address', 'generic'] },
  { en: 'Wari', bn: 'ওয়ারী', domains: ['address', 'generic'] },
  { en: 'Shahbagh', bn: 'শাহবাগ', domains: ['address', 'generic'] },
  { en: 'Farmgate', bn: 'ফার্মগেট', domains: ['address', 'generic'] },
  { en: 'Tejgaon', bn: 'তেজগাঁও', domains: ['address', 'generic'] },
  { en: 'Mohakhali', bn: 'মহাখালী', domains: ['address', 'generic'] },
  { en: 'Banani', bn: 'বনানী', domains: ['address', 'generic'] },
  { en: 'Baridhara', bn: 'বারিধারা', domains: ['address', 'generic'] },
  { en: 'Bashundhara', bn: 'বসুন্ধরা', domains: ['address', 'generic'] },
  { en: 'Badda', bn: 'বাড্ডা', domains: ['address', 'generic'] },
  { en: 'Rampura', bn: 'রামপুরা', domains: ['address', 'generic'] },
  { en: 'Khilgaon', bn: 'খিলগাঁও', domains: ['address', 'generic'] },
  { en: 'Malibagh', bn: 'মালিবাগ', domains: ['address', 'generic'] },
  { en: 'Moghbazar', bn: 'মগবাজার', domains: ['address', 'generic'] },
  { en: 'Paltan', bn: 'পল্টন', domains: ['address', 'generic'] },
  { en: 'Mohammadpur', bn: 'মোহাম্মদপুর', domains: ['address', 'generic'] },
  { en: 'Adabor', bn: 'আদাবর', domains: ['address', 'generic'] },
  { en: 'Shyamoli', bn: 'শ্যামলী', domains: ['address', 'generic'] },
  { en: 'Gabtoli', bn: 'গাবতলী', domains: ['address', 'generic'] },
  { en: 'Pallabi', bn: 'পল্লবী', domains: ['address', 'generic'] },
  { en: 'Khilkhet', bn: 'খিলক্ষেত', domains: ['address', 'generic'] },
  { en: 'Kadamtali', bn: 'কদমতলী', domains: ['address', 'generic'] },
  { en: 'Mugda', bn: 'মুগদা', domains: ['address', 'generic'] },
  { en: 'Hazaribagh', bn: 'হাজারীবাগ', domains: ['address', 'generic'] },
  { en: 'Bangshal', bn: 'বংশাল', domains: ['address', 'generic'] },
  { en: 'Islampur', bn: 'ইসলামপুর', domains: ['address', 'generic'] },
  { en: 'Sadarghat', bn: 'সদরঘাট', domains: ['address', 'generic'] },
  { en: 'Postogola', bn: 'পোস্তগোলা', domains: ['address', 'generic'] },
  { en: 'Tantibazar', bn: 'তাঁতিবাজার', domains: ['address', 'generic'] },
  { en: 'Dhaka', bn: 'ঢাকা', domains: ['address', 'generic'] },
  { en: 'Chattogram', bn: 'চট্টগ্রাম', aliasesEn: ['chittagong'], domains: ['address', 'generic'] },
  { en: 'Sylhet', bn: 'সিলেট', domains: ['address', 'generic'] },
  { en: 'Rajshahi', bn: 'রাজশাহী', domains: ['address', 'generic'] },
  { en: 'Khulna', bn: 'খুলনা', domains: ['address', 'generic'] },
  { en: 'Barishal', bn: 'বরিশাল', aliasesEn: ['barisal'], domains: ['address', 'generic'] },
  { en: 'Rangpur', bn: 'রংপুর', domains: ['address', 'generic'] },
  { en: 'Mymensingh', bn: 'ময়মনসিংহ', domains: ['address', 'generic'] },
  { en: 'Cumilla', bn: 'কুমিল্লা', aliasesEn: ['comilla'], domains: ['address', 'generic'] },
  { en: 'Gazipur', bn: 'গাজীপুর', domains: ['address', 'generic'] },
  { en: 'Narayanganj', bn: 'নারায়ণগঞ্জ', aliasesEn: ['narayangonj'], domains: ['address', 'generic'] },
  { en: 'Bogura', bn: 'বগুড়া', aliasesEn: ['bogra'], domains: ['address', 'generic'] },
  { en: 'Jashore', bn: 'যশোর', aliasesEn: ['jessore'], domains: ['address', 'generic'] },
  { en: 'Feni', bn: 'ফেনী', domains: ['address', 'generic'] },
  { en: 'Noakhali', bn: 'নোয়াখালী', domains: ['address', 'generic'] },
  { en: 'Brahmanbaria', bn: 'ব্রাহ্মণবাড়িয়া', domains: ['address', 'generic'] },
  { en: 'Tangail', bn: 'টাঙ্গাইল', domains: ['address', 'generic'] },
  { en: 'Manikganj', bn: 'মানিকগঞ্জ', aliasesEn: ['manikgonj'], domains: ['address', 'generic'] },
  { en: 'Munshiganj', bn: 'মুন্সীগঞ্জ', aliasesEn: ['munshigonj'], domains: ['address', 'generic'] },
  { en: 'Narsingdi', bn: 'নরসিংদী', domains: ['address', 'generic'] },
  { en: 'Kishoreganj', bn: 'কিশোরগঞ্জ', domains: ['address', 'generic'] },
  { en: 'Faridpur', bn: 'ফরিদপুর', domains: ['address', 'generic'] },
  { en: 'Sirajganj', bn: 'সিরাজগঞ্জ', domains: ['address', 'generic'] },
  { en: 'Pabna', bn: 'পাবনা', domains: ['address', 'generic'] },
  { en: 'Dinajpur', bn: 'দিনাজপুর', domains: ['address', 'generic'] },
  { en: 'Kushtia', bn: 'কুষ্টিয়া', domains: ['address', 'generic'] },
  { en: 'Satkhira', bn: 'সাতক্ষীরা', domains: ['address', 'generic'] },
  { en: 'Chandpur', bn: 'চাঁদপুর', domains: ['address', 'generic'] },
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
  { en: 'Para', bn: 'পাড়া', domains: ['address', 'generic'] },
  { en: 'Moholla', bn: 'মহল্লা', domains: ['address', 'generic'] },
  { en: 'Thana', bn: 'থানা', domains: ['address', 'generic'] },
  { en: 'Upazila', bn: 'উপজেলা', domains: ['address', 'generic'] },
  { en: 'District', bn: 'জেলা', domains: ['address', 'generic'] },
  { en: 'Village', bn: 'গ্রাম', domains: ['address', 'generic'] },
  { en: 'Floor', bn: 'তলা', domains: ['address', 'generic'] },
  { en: 'Plot', bn: 'প্লট', domains: ['address', 'generic'] },
  { en: 'Plaza', bn: 'প্লাজা', domains: ['address', 'business', 'generic'] },
  { en: 'Complex', bn: 'কমপ্লেক্স', domains: ['address', 'business', 'generic'] },
  { en: 'Center', bn: 'সেন্টার', aliasesEn: ['centre'], domains: ['address', 'business', 'generic'] },
  { en: 'Bridge', bn: 'ব্রিজ', domains: ['address', 'generic'] },
  { en: 'Chowrasta', bn: 'চৌরাস্তা', domains: ['address', 'generic'] },
  { en: 'More', bn: 'মোড়', domains: ['address', 'generic'] },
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

  // Hardware, Electrical, Construction, Industrial & Commercial Abbreviations
  { en: 'SS', bn: 'এস এস', aliasesEn: ['s.s.', 's.s'], aliasesBn: ['এসএস'], domains: ['product', 'generic'] },
  { en: 'MS', bn: 'এম এস', aliasesEn: ['m.s.', 'm.s'], aliasesBn: ['এমএস'], domains: ['product', 'generic'] },
  { en: 'GI', bn: 'জি আই', aliasesEn: ['g.i.', 'g.i'], aliasesBn: ['জিআই'], domains: ['product', 'generic'] },
  { en: 'CI', bn: 'সি আই', aliasesEn: ['c.i.', 'c.i'], aliasesBn: ['সিআই'], domains: ['product', 'generic'] },
  { en: 'PVC', bn: 'পিভিসি', aliasesEn: ['p.v.c.', 'p.v.c'], aliasesBn: ['পি ভি সি'], domains: ['product', 'generic'] },
  { en: 'UPVC', bn: 'ইউপিভিসি', aliasesBn: ['ইউ পি ভি সি'], domains: ['product', 'generic'] },
  { en: 'CPVC', bn: 'সিপিভিসি', aliasesBn: ['সি পি ভি সি'], domains: ['product', 'generic'] },
  { en: 'HDPE', bn: 'এইচডিপিই', domains: ['product', 'generic'] },
  { en: 'PPR', bn: 'পিপিআর', domains: ['product', 'generic'] },
  { en: 'ABS', bn: 'এবিএস', domains: ['product', 'generic'] },
  { en: 'MDF', bn: 'এমডিএফ', domains: ['product', 'generic'] },
  { en: 'HDF', bn: 'এইচডিএফ', domains: ['product', 'generic'] },
  { en: 'WPC', bn: 'ডব্লিউপিসি', domains: ['product', 'generic'] },
  { en: 'FRP', bn: 'এফআরপি', domains: ['product', 'generic'] },
  { en: 'RCC', bn: 'আরসিসি', domains: ['product', 'generic'] },
  { en: 'LED', bn: 'এলইডি', domains: ['product', 'generic'] },
  { en: 'LCD', bn: 'এলসিডি', domains: ['product', 'generic'] },
  { en: 'SMD', bn: 'এসএমডি', domains: ['product', 'generic'] },
  { en: 'COB', bn: 'সিওবি', domains: ['product', 'generic'] },
  { en: 'AC', bn: 'এসি', aliasesBn: ['এ সি'], domains: ['product', 'generic'] },
  { en: 'DC', bn: 'ডিসি', aliasesBn: ['ডি সি'], domains: ['product', 'generic'] },
  { en: 'MCB', bn: 'এমসিবি', domains: ['product', 'generic'] },
  { en: 'MCCB', bn: 'এমসিসিবি', domains: ['product', 'generic'] },
  { en: 'DB', bn: 'ডিবি', aliasesBn: ['ডি বি'], domains: ['product', 'generic'] },
  { en: 'IPS', bn: 'আইপিএস', domains: ['product', 'generic'] },
  { en: 'UPS', bn: 'ইউপিএস', domains: ['product', 'generic'] },
  { en: 'CCTV', bn: 'সিসিটিভি', domains: ['product', 'generic'] },
  { en: 'DVR', bn: 'ডিভিআর', domains: ['product', 'generic'] },
  { en: 'NVR', bn: 'এনভিআর', domains: ['product', 'generic'] },
  { en: 'HP', bn: 'এইচপি', aliasesBn: ['এইচ পি'], domains: ['product', 'generic'] },
  { en: 'KV', bn: 'কেভি', aliasesBn: ['কে ভি'], domains: ['product', 'generic'] },
  { en: 'KVA', bn: 'কেভিএ', domains: ['product', 'generic'] },
  { en: 'KW', bn: 'কেডব্লিউ', domains: ['product', 'generic'] },
  { en: 'RPM', bn: 'আরপিএম', domains: ['product', 'generic'] },
  { en: 'CNC', bn: 'সিএনসি', domains: ['product', 'generic'] },
  { en: 'UV', bn: 'ইউভি', aliasesBn: ['ইউ ভি'], domains: ['product', 'generic'] },
  { en: 'HD', bn: 'এইচডি', aliasesBn: ['এইচ ডি'], domains: ['product', 'generic'] },
  { en: 'PKT', bn: 'প্যাকেট', domains: ['product'] },
  { en: 'CTN', bn: 'কার্টন', domains: ['product'] },
  { en: 'DOZ', bn: 'ডজন', domains: ['product'] },
  { en: 'SQFT', bn: 'এসএফটি', domains: ['product'] },
  { en: 'Nos', bn: 'নং', domains: ['product', 'generic'] },
  { en: 'Taka', bn: 'টাকা', aliasesEn: ['tk', 'bdt'], domains: ['note', 'generic'] },
  { en: 'VAT', bn: 'ভ্যাট', domains: ['note', 'business', 'generic'] },
  { en: 'GST', bn: 'জিএসটি', domains: ['note', 'business', 'generic'] },
  { en: 'BIN', bn: 'বিন', domains: ['business', 'note', 'generic'] },
  { en: 'NID', bn: 'এনআইডি', domains: ['person', 'note', 'generic'] },
  { en: 'VIP', bn: 'ভিআইপি', domains: ['person', 'business', 'generic'] },
  { en: 'MD', bn: 'এমডি', aliasesBn: ['এম ডি'], domains: ['business', 'generic'] },
  { en: 'Md.', bn: 'মুহাম্মাদ', aliasesEn: ['md'], aliasesBn: ['মোঃ', 'মো.', 'মুহাম্মদ', 'মোহাম্মাদ'], domains: ['person'] },
  { en: 'Mr.', bn: 'জনাব', aliasesEn: ['mr'], aliasesBn: ['মি.', 'মিঃ'], domains: ['person', 'generic'] },
  { en: 'Mrs.', bn: 'মিসেস', aliasesEn: ['mrs'], aliasesBn: ['বেগম'], domains: ['person', 'generic'] },
  { en: 'Ms.', bn: 'মিস', aliasesEn: ['ms'], aliasesBn: ['জনাবা'], domains: ['person', 'generic'] },
  { en: 'Dr.', bn: 'ডা.', aliasesEn: ['dr'], aliasesBn: ['ডাঃ', 'ডক্টর'], domains: ['person', 'generic'] },
  { en: 'Prof.', bn: 'অধ্যাপক', aliasesEn: ['prof'], aliasesBn: ['প্রফেসর'], domains: ['person', 'generic'] },
  { en: 'Engr.', bn: 'প্রকৌশলী', aliasesEn: ['engr'], aliasesBn: ['ইঞ্জিনিয়ার'], domains: ['person', 'generic'] },
  { en: 'CEO', bn: 'সিইও', domains: ['business', 'person', 'generic'] },
  { en: 'GM', bn: 'জিএম', aliasesBn: ['জি এম'], domains: ['business', 'person'] },
  { en: 'HR', bn: 'এইচআর', aliasesBn: ['এইচ আর'], domains: ['business', 'generic'] },
  { en: 'BD', bn: 'বিডি', aliasesBn: ['বি ডি'], domains: ['business', 'address', 'generic'] },
  { en: 'USA', bn: 'ইউএসএ', aliasesEn: ['u.s.a.', 'u.s.a'], domains: ['address', 'generic'] },
  { en: 'UK', bn: 'ইউকে', aliasesEn: ['u.k.', 'u.k'], aliasesBn: ['ইউ কে'], domains: ['address', 'generic'] },
  { en: 'UAE', bn: 'ইউএই', domains: ['address', 'generic'] },
  { en: 'TV', bn: 'টিভি', aliasesBn: ['টি ভি'], domains: ['product', 'generic'] },
  { en: 'PC', bn: 'পিসি', aliasesBn: ['পি সি'], domains: ['product', 'generic'] },
  { en: 'USB', bn: 'ইউএসবি', domains: ['product', 'generic'] },
  { en: 'WiFi', bn: 'ওয়াইফাই', aliasesEn: ['wi-fi'], domains: ['product', 'generic'] },
  { en: 'OK', bn: 'ওকে', aliasesBn: ['ও কে'], domains: ['note', 'generic'] },
  { en: 'COD', bn: 'সিওডি', domains: ['note', 'business', 'generic'] },
  { en: 'EMI', bn: 'ইএমআই', domains: ['note', 'business', 'generic'] },
  { en: 'POS', bn: 'পিওএস', domains: ['note', 'business', 'generic'] },
  { en: 'SKU', bn: 'এসকেইউ', domains: ['product', 'generic'] },
  { en: 'MRP', bn: 'এমআরপি', domains: ['product', 'note', 'generic'] },
  { en: 'Qty', bn: 'পরিমাণ', domains: ['product', 'note', 'generic'] },
  { en: 'Avg', bn: 'গড়', domains: ['product', 'note', 'generic'] },
  { en: 'Max', bn: 'সর্বোচ্চ', domains: ['note', 'generic'] },
  { en: 'Min', bn: 'সর্বনিম্ন', domains: ['note', 'generic'] },
  { en: 'Ref', bn: 'রেফারেন্স', domains: ['note', 'generic'] },
  { en: 'A/C', bn: 'অ্যাকাউন্ট', domains: ['business', 'note', 'generic'] },
  { en: 'Rd', bn: 'রোড', domains: ['address'] },
];

// Build fast generic + domain-aware lookup maps
const PHRASE_EN_TO_BN = new Map<string, string>();
const PHRASE_BN_TO_EN = new Map<string, string>();
const DOMAIN_PHRASE_EN_TO_BN = new Map<string, string>();
const DOMAIN_PHRASE_BN_TO_EN = new Map<string, string>();

const WORD_EN_TO_BN = new Map<string, string>();
const WORD_BN_TO_EN = new Map<string, string>();
const DOMAIN_WORD_EN_TO_BN = new Map<string, string>();
const DOMAIN_WORD_BN_TO_EN = new Map<string, string>();

const SORTED_EN_PHRASES: Array<{ lower: string; bn: string }> = [];
const SORTED_BN_PHRASES: Array<{ norm: string; en: string }> = [];

function registerEnSideEntry(enKeyRaw: string, bnVal: string, domains: BilingualDomainHint[]) {
  const lower = enKeyRaw.trim().toLowerCase();
  if (!lower) return;
  if (/\s|\//.test(lower)) {
    if (!PHRASE_EN_TO_BN.has(lower)) {
      PHRASE_EN_TO_BN.set(lower, bnVal);
      SORTED_EN_PHRASES.push({ lower, bn: bnVal });
    }
    for (const d of domains) {
      const k = `${d}::${lower}`;
      if (!DOMAIN_PHRASE_EN_TO_BN.has(k)) DOMAIN_PHRASE_EN_TO_BN.set(k, bnVal);
    }
  } else {
    if (domains.includes('generic') && !WORD_EN_TO_BN.has(lower)) {
      WORD_EN_TO_BN.set(lower, bnVal);
    }
    if (!WORD_EN_TO_BN.has(lower)) {
      WORD_EN_TO_BN.set(lower, bnVal);
    }
    for (const d of domains) {
      const k = `${d}::${lower}`;
      if (!DOMAIN_WORD_EN_TO_BN.has(k)) DOMAIN_WORD_EN_TO_BN.set(k, bnVal);
    }
  }
}

function registerBnSideEntry(bnKeyRaw: string, enVal: string, domains: BilingualDomainHint[]) {
  const norm = normalizeBanglaNFC(bnKeyRaw.trim());
  if (!norm) return;
  if (/\s/.test(norm)) {
    if (!PHRASE_BN_TO_EN.has(norm)) {
      PHRASE_BN_TO_EN.set(norm, enVal);
      SORTED_BN_PHRASES.push({ norm, en: enVal });
    }
    for (const d of domains) {
      const k = `${d}::${norm}`;
      if (!DOMAIN_PHRASE_BN_TO_EN.has(k)) DOMAIN_PHRASE_BN_TO_EN.set(k, enVal);
    }
  } else {
    if (domains.includes('generic') && !WORD_BN_TO_EN.has(norm)) {
      WORD_BN_TO_EN.set(norm, enVal);
    }
    if (!WORD_BN_TO_EN.has(norm)) {
      WORD_BN_TO_EN.set(norm, enVal);
    }
    for (const d of domains) {
      const k = `${d}::${norm}`;
      if (!DOMAIN_WORD_BN_TO_EN.has(k)) DOMAIN_WORD_BN_TO_EN.set(k, enVal);
    }
  }
}

for (const entry of BILINGUAL_ENTRIES) {
  const enTrim = entry.en.trim();
  const bnTrim = normalizeBanglaNFC(entry.bn.trim());
  const domains: BilingualDomainHint[] =
    entry.domains && entry.domains.length > 0 ? entry.domains : ['generic'];

  registerEnSideEntry(enTrim, bnTrim, domains);
  for (const alias of entry.aliasesEn || []) {
    registerEnSideEntry(alias, bnTrim, domains);
  }

  registerBnSideEntry(bnTrim, enTrim, domains);
  for (const aliasBn of entry.aliasesBn || []) {
    registerBnSideEntry(aliasBn, enTrim, domains);
  }
}

SORTED_EN_PHRASES.sort((a, b) => b.lower.length - a.lower.length);
SORTED_BN_PHRASES.sort((a, b) => b.norm.length - a.norm.length);

// User / developer configurable custom dictionary (synced from BusinessProfile)
const CUSTOM_PHRASE_EN_TO_BN = new Map<string, string>();
const CUSTOM_PHRASE_BN_TO_EN = new Map<string, string>();
const CUSTOM_WORD_EN_TO_BN = new Map<string, string>();
const CUSTOM_WORD_BN_TO_EN = new Map<string, string>();
let customEnPhrasesSorted: Array<{ lower: string; bn: string }> = [];
let customBnPhrasesSorted: Array<{ norm: string; en: string }> = [];
let customDictionaryList: Array<{ en: string; bn: string }> = [];

function rebuildCustomPhraseArrays() {
  customEnPhrasesSorted = Array.from(CUSTOM_PHRASE_EN_TO_BN.entries())
    .map(([lower, bn]) => ({ lower, bn }))
    .sort((a, b) => b.lower.length - a.lower.length);
  customBnPhrasesSorted = Array.from(CUSTOM_PHRASE_BN_TO_EN.entries())
    .map(([norm, en]) => ({ norm, en }))
    .sort((a, b) => b.norm.length - a.norm.length);
}

/**
 * Adds custom bilingual dictionary pairs at runtime (useful for domain-specific
 * product terms, local market names, or customer names).
 */
export function addCustomDictionaryEntries(
  pairs: Array<{ en: string; bn: string }>
): void {
  for (const pair of pairs) {
    const enTrim = String(pair?.en || '').trim();
    const bnTrim = normalizeBanglaNFC(String(pair?.bn || '').trim());
    if (!enTrim || !bnTrim) continue;

    if (/\s/.test(enTrim) || /\s/.test(bnTrim)) {
      CUSTOM_PHRASE_EN_TO_BN.set(enTrim.toLowerCase(), bnTrim);
      CUSTOM_PHRASE_BN_TO_EN.set(bnTrim, enTrim);
    } else {
      CUSTOM_WORD_EN_TO_BN.set(enTrim.toLowerCase(), bnTrim);
      CUSTOM_WORD_BN_TO_EN.set(bnTrim, enTrim);
    }

    const existsIdx = customDictionaryList.findIndex(
      (p) => p.en.toLowerCase() === enTrim.toLowerCase()
    );
    if (existsIdx >= 0) {
      customDictionaryList[existsIdx] = { en: enTrim, bn: bnTrim };
    } else {
      customDictionaryList.push({ en: enTrim, bn: bnTrim });
    }
  }
  rebuildCustomPhraseArrays();
}

/**
 * Replaces the active custom dictionary set (used when switching or loading a BusinessProfile).
 */
export function syncCustomDictionaryEntries(
  pairs?: Array<{ en: string; bn: string }>
): void {
  CUSTOM_PHRASE_EN_TO_BN.clear();
  CUSTOM_PHRASE_BN_TO_EN.clear();
  CUSTOM_WORD_EN_TO_BN.clear();
  CUSTOM_WORD_BN_TO_EN.clear();
  customEnPhrasesSorted = [];
  customBnPhrasesSorted = [];
  customDictionaryList = [];
  if (pairs && pairs.length > 0) {
    addCustomDictionaryEntries(pairs);
  }
}

export function getCustomDictionaryEntries(): Array<{ en: string; bn: string }> {
  return [...customDictionaryList];
}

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

  const existingDictEn = WORD_BN_TO_EN.get(bnClean);
  const isOnlyLowercaseOfDictWord =
    existingDictEn &&
    !/\s/.test(enClean) &&
    enClean === enClean.toLowerCase() &&
    existingDictEn.toLowerCase() === enClean;

  sessionEnToBn.set(enClean.toLowerCase(), bnClean);
  if (!isOnlyLowercaseOfDictWord) {
    sessionBnToEn.set(bnClean, enClean);
  }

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

const PLACE_SUFFIX_RULES: Array<{ re: RegExp; bnSuffix: string }> = [
  { re: /^([a-z]{2,}?)(ganj|gonj|gunj)$/, bnSuffix: 'গঞ্জ' },
  { re: /^([a-z]{3,}?)(nagar|nogor)$/, bnSuffix: 'নগর' },
  { re: /^([a-z]{3,}?)(bazar|bazaar)$/, bnSuffix: 'বাজার' },
  { re: /^([a-z]{3,}?)abad$/, bnSuffix: 'আবাদ' },
  { re: /^([a-z]{3,}?)pur$/, bnSuffix: 'পুর' },
  { re: /^([a-z]{3,}?)gram$/, bnSuffix: 'গ্রাম' },
];

export function transliterateEnWordToBn(word: string): string {
  const lower = word.toLowerCase();
  if (!lower || !/[a-z]/.test(lower)) return word;

  for (const rule of PLACE_SUFFIX_RULES) {
    const m = rule.re.exec(lower);
    if (m) {
      const stem = m[1];
      const stemHit = WORD_EN_TO_BN.get(stem) || transliterateEnWordToBn(stem);
      return normalizeBanglaNFC(`${stemHit}${rule.bnSuffix}`);
    }
  }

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
      const vMatra = matchFrom(EN_VOWELS_MATRA, i);
      if (vMatra) {
        const [pat, matra] = vMatra;
        if (pat === 'a' && i === 1 && effective.length >= 4 && !effective.startsWith('aa', i)) {
          out += matra;
        } else if (pat === 'o' && i < effective.length - 1 && effective[i] === 'o' && !effective.startsWith('oo', i)) {
          if (i === 1) {
            out += matra;
          }
        } else {
          out += matra;
        }
        i += pat.length;
        prevWasConsonant = false;
        continue;
      }

      const nextCons = matchFrom(EN_CONSONANTS, i);
      if (nextCons) {
        const [pat, cons] = nextCons;
        const canConjunct =
          ['র', 'ল', 'দ', 'ত', 'ব', 'ন', 'ম', 'ক', 'ট', 'ড', 'স', 'জ'].includes(cons) &&
          i + pat.length < effective.length &&
          !/^(ং)/.test(cons) &&
          !out.endsWith('ং') &&
          !out.endsWith('্') &&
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

const EN_LETTER_BN: Record<string, string> = {
  a: 'এ',
  b: 'বি',
  c: 'সি',
  d: 'ডি',
  e: 'ই',
  f: 'এফ',
  g: 'জি',
  h: 'এইচ',
  i: 'আই',
  j: 'জে',
  k: 'কে',
  l: 'এল',
  m: 'এম',
  n: 'এন',
  o: 'ও',
  p: 'পি',
  q: 'কিউ',
  r: 'আর',
  s: 'এস',
  t: 'টি',
  u: 'ইউ',
  v: 'ভি',
  w: 'ডব্লিউ',
  x: 'এক্স',
  y: 'ওয়াই',
  z: 'জেড',
};

const BN_SPOKEN_LETTER_TO_EN = new Map<string, string>(
  Object.entries(EN_LETTER_BN).map(([enLetter, bnSound]) => [
    normalizeBanglaNFC(bnSound),
    enLetter.toUpperCase(),
  ])
);

const BN_SPOKEN_KEYS_LONGEST = Array.from(BN_SPOKEN_LETTER_TO_EN.keys()).sort(
  (a, b) => b.length - a.length
);

// Bangla single-token spoken letters that also exist as everyday Bangla function words
const AMBIGUOUS_BN_SPOKEN_WORDS = new Set(['ও', 'আর', 'এ', 'কে', 'টি', 'ই']);

const COMMON_UPPER_WORDS_NON_ACRONYMS = new Set([
  'THE', 'AND', 'FOR', 'ARE', 'BUT', 'NOT', 'YOU', 'ALL', 'ANY', 'CAN', 'HAD', 'HER', 'WAS',
  'ONE', 'OUR', 'OUT', 'DAY', 'GET', 'HAS', 'HIM', 'HIS', 'HOW', 'MAN', 'NEW', 'NOW', 'OLD',
  'SEE', 'TWO', 'WAY', 'WHO', 'BOY', 'DID', 'ITS', 'LET', 'PUT', 'SAY', 'SHE', 'TOO', 'USE',
  'WITH', 'THAT', 'THIS', 'FROM', 'THEY', 'HAVE', 'WERE', 'BEEN', 'WILL', 'WHAT', 'WHEN',
  'MAKE', 'LIKE', 'TIME', 'JUST', 'KNOW', 'TAKE', 'INTO', 'YEAR', 'YOUR', 'GOOD', 'SOME',
  'THEM', 'THAN', 'THEN', 'LOOK', 'ONLY', 'COME', 'OVER', 'ALSO', 'BACK', 'WORK', 'WELL',
  'EVEN', 'WANT', 'GIVE', 'MOST', 'VERY', 'MUCH', 'MORE', 'PAID', 'DUE', 'CASH', 'BANK',
  'SALE', 'SOLD', 'COST', 'RATE', 'UNIT', 'ITEM', 'NAME', 'DATE', 'NOTE', 'RENT', 'LOSS',
  'TOP', 'LOW', 'HOT', 'DRY', 'WET', 'PRO', 'YES', 'OFF', 'OWN', 'RUN', 'BIG', 'RED',
]);

const EXACT_UPPER_TWO_LETTER_ACRONYMS = new Set([
  'IT', 'ID', 'AM', 'PM', 'AI', 'HR', 'RO', 'PU', 'UV', 'HD', 'DB', 'OK', 'TV', 'PC', 'AC', 'DC',
]);

const BN_LETTER_RE_SRC = '[\\u0980-\\u09E5\\u09F0-\\u09FF]';

function spellOutAcronymToBn(letters: string): string {
  const parts = letters
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .split('')
    .map((ch) => EN_LETTER_BN[ch] || ch);
  if (parts.length === 0) return letters;
  if (parts.length === 2) return parts.join(' ');
  return parts.join('');
}

function tryDecodeCompactBnAcronym(normToken: string): string | null {
  let pos = 0;
  const out: string[] = [];
  while (pos < normToken.length) {
    let matched = false;
    for (const key of BN_SPOKEN_KEYS_LONGEST) {
      if (normToken.startsWith(key, pos)) {
        out.push(BN_SPOKEN_LETTER_TO_EN.get(key) || '');
        pos += key.length;
        matched = true;
        break;
      }
    }
    if (!matched) return null;
  }
  if (out.length < 3) return null;
  return out.join('');
}

function collapseSpokenBnAcronymRuns(text: string): string {
  // Split into alternating Bangla word tokens and non-Bangla separators
  const parts = text.split(/([\u0980-\u09E5\u09F0-\u09FF]+)/);
  if (parts.length < 5) return text;

  const isSpaceSep = (s: string) => /^[ \t]+$/.test(s);
  const out: string[] = [];
  let i = 0;

  while (i < parts.length) {
    const token = parts[i];
    const spoken = i % 2 === 1 ? BN_SPOKEN_LETTER_TO_EN.get(token) : undefined;
    if (spoken) {
      const letters: string[] = [spoken];
      const rawTokens: string[] = [token];
      let j = i;
      while (
        j + 2 < parts.length &&
        isSpaceSep(parts[j + 1]) &&
        BN_SPOKEN_LETTER_TO_EN.has(parts[j + 2])
      ) {
        j += 2;
        letters.push(BN_SPOKEN_LETTER_TO_EN.get(parts[j])!);
        rawTokens.push(parts[j]);
      }

      const hasUnambiguous = rawTokens.some((t) => !AMBIGUOUS_BN_SPOKEN_WORDS.has(t));
      if (letters.length >= 2 && hasUnambiguous) {
        out.push(letters.join(''));
        i = j + 1;
        continue;
      }
    }
    out.push(token);
    i++;
  }

  return out.join('');
}

function lookupEnWord(lower: string, domainHint: BilingualDomainHint): string | undefined {
  return (
    CUSTOM_WORD_EN_TO_BN.get(lower) ||
    sessionEnToBn.get(lower) ||
    DOMAIN_WORD_EN_TO_BN.get(`${domainHint}::${lower}`) ||
    WORD_EN_TO_BN.get(lower)
  );
}

function lookupBnWord(norm: string, domainHint: BilingualDomainHint): string | undefined {
  return (
    CUSTOM_WORD_BN_TO_EN.get(norm) ||
    sessionBnToEn.get(norm) ||
    DOMAIN_WORD_BN_TO_EN.get(`${domainHint}::${norm}`) ||
    WORD_BN_TO_EN.get(norm)
  );
}

function convertSingleEnTokenToBn(
  token: string,
  domainHint: BilingualDomainHint = 'generic',
  isForcedAcronym = false
): string {
  if (!token) return token;
  if (/^\d+$/.test(token)) return toBanglaDigits(token);

  // Mixed digit + unit/code token like "50kg", "5L", "500ml", "3S"
  const numUnitMatch = /^(\d+(?:\.\d+)?)([a-zA-Z]+)$/.exec(token);
  if (numUnitMatch) {
    const numBn = toBanglaDigits(numUnitMatch[1]);
    const unitBn = lookupEnWord(numUnitMatch[2].toLowerCase(), 'product');
    if (unitBn) return `${numBn}${unitBn}`;
    const codeSuffix = convertSingleEnTokenToBn(numUnitMatch[2], domainHint, isForcedAcronym);
    return `${numBn}${codeSuffix}`;
  }

  // Compact letter + digit grade/size code like "SS304", "A4", "M8", "CAT6"
  const alphaNumMatch = /^([A-Za-z]+)(\d+(?:\.\d+)?)$/.exec(token);
  if (alphaNumMatch) {
    const alphaPart = alphaNumMatch[1];
    const numBn = toBanglaDigits(alphaNumMatch[2]);
    if (alphaPart.length === 1) {
      const singleBn = EN_LETTER_BN[alphaPart.toLowerCase()];
      if (singleBn) return `${singleBn}${numBn}`;
    }
    const alphaBn = convertSingleEnTokenToBn(alphaPart, domainHint, isForcedAcronym);
    return `${alphaBn}${numBn}`;
  }

  // Context-sensitive all-caps short acronyms vs person honorifics
  if (token === 'MD' && domainHint !== 'person') return 'এমডি';
  if (/^Md\.?$/i.test(token) && (token !== 'MD' || domainHint === 'person')) {
    return lookupEnWord('md.', 'person') || 'মুহাম্মাদ';
  }
  if (token === 'GM' && domainHint !== 'product') return 'জিএম';
  if (EXACT_UPPER_TWO_LETTER_ACRONYMS.has(token)) {
    return lookupEnWord(token.toLowerCase(), domainHint) || spellOutAcronymToBn(token);
  }

  const lower = token.toLowerCase();
  const hit = lookupEnWord(lower, domainHint);
  if (hit) return hit;

  // Handle common plural suffix (e.g., doors -> দরজা, bottles -> বোতল)
  if (lower.length > 4 && lower.endsWith('s')) {
    const singular = lower.slice(0, -1);
    const singularHit = lookupEnWord(singular, domainHint);
    if (singularHit) return singularHit;
  }

  // Unseen vowelless alphabetic clusters (e.g. "ss", "rfl", "xyz", "bsrm", "bpl")
  if (
    /^[a-z]{2,6}$/i.test(token) &&
    (!/[aeiouy]/i.test(lower) || (!/[aeiou]/i.test(lower) && (lower.includes('x') || /^y[bcdfghjklmnpqrstvwxz]+$/i.test(lower))))
  ) {
    return spellOutAcronymToBn(token);
  }

  // Explicit dotted or uppercase short acronyms (e.g. "G.I.", "AB", "EVA", "CPU")
  if (
    isForcedAcronym ||
    (/^[A-Z]{2,4}$/.test(token) && !COMMON_UPPER_WORDS_NON_ACRONYMS.has(token))
  ) {
    return spellOutAcronymToBn(token);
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
    const unitEn = lookupBnWord(numUnitMatch[2], 'product');
    if (unitEn) return `${numEn}${unitEn}`;
    return `${numEn}${transliterateBnWordToEn(numUnitMatch[2])}`;
  }

  // Mixed Bangla letters + Bangla digits like "এ৪", "প্লট৫"
  const alphaNumBnMatch = /^([\u0980-\u09E5\u09F0-\u09FF]+)([\u09E6-\u09EF]+)$/.exec(norm);
  if (alphaNumBnMatch) {
    const alphaEn = BN_SPOKEN_LETTER_TO_EN.get(alphaNumBnMatch[1]) ||
      lookupBnWord(alphaNumBnMatch[1], domainHint) ||
      transliterateBnWordToEn(alphaNumBnMatch[1]);
    return `${alphaEn}${toAsciiDigits(alphaNumBnMatch[2])}`;
  }

  const hit = lookupBnWord(norm, domainHint);
  if (hit) return hit;

  // Handle compact unseen Bangla acronym tokens such as "আরএফএল" -> "RFL", "এক্সওয়াইজেড" -> "XYZ"
  const decodedAcronym = tryDecodeCompactBnAcronym(norm);
  if (decodedAcronym) return decodedAcronym;

  // Handle common Bengali suffixes like "-কে" ("করিমকে" -> "Karim") or "-এর" ("বিকাশের" -> "bKash")
  if (norm.endsWith('কে') && norm.length > 3) {
    const stem = norm.slice(0, -2);
    const stemHit = lookupBnWord(stem, domainHint);
    if (stemHit) return stemHit;
  }
  if (norm.endsWith('ের') && norm.length > 3) {
    const stem = norm.slice(0, -2);
    const stemHit = lookupBnWord(stem, domainHint);
    if (stemHit) return stemHit;
  }

  // Handle place suffixes on unseen Bangla words (-গঞ্জ, -পুর, -নগর, -বাজার, -গ্রাম)
  for (const [bnSuf, enSuf] of [
    ['গঞ্জ', 'ganj'],
    ['নগর', 'nagar'],
    ['বাজার', 'bazar'],
    ['পুর', 'pur'],
    ['গ্রাম', 'gram'],
  ] as const) {
    if (norm.endsWith(bnSuf) && norm.length > bnSuf.length + 1) {
      const stem = norm.slice(0, -bnSuf.length);
      const stemEn = lookupBnWord(stem, domainHint) || transliterateBnWordToEn(stem);
      return `${capitalizeWord(stemEn)}${enSuf}`;
    }
  }

  const translit = transliterateBnWordToEn(norm);
  if (domainHint === 'note' || domainHint === 'product') {
    return translit;
  }
  return capitalizeWord(translit);
}

/**
 * Converts English phrase or word string into natural Bangla using curated
 * semantic/phonetic dictionary + custom glossary + phrase memory + abbreviation & phonetic fallback.
 */
export function convertEnglishToBangla(
  input: string,
  domainHint: BilingualDomainHint = 'generic'
): string {
  loadMemoryOnce();
  if (!input) return input;
  const trimmed = input.trim();
  if (!trimmed) return toBanglaDigits(input);

  const lowerTrimmed = trimmed.toLowerCase();
  const exactHit =
    CUSTOM_PHRASE_EN_TO_BN.get(lowerTrimmed) ||
    sessionEnToBn.get(lowerTrimmed) ||
    DOMAIN_PHRASE_EN_TO_BN.get(`${domainHint}::${lowerTrimmed}`) ||
    PHRASE_EN_TO_BN.get(lowerTrimmed);

  if (exactHit) {
    const leading = input.slice(0, input.length - input.trimStart().length);
    const trailing = input.slice(input.trimEnd().length);
    return `${leading}${exactHit}${trailing}`;
  }

  // 2) Replace embedded known custom + curated multi-word phrases inside longer text
  let working = input;
  for (const ph of [...customEnPhrasesSorted, ...SORTED_EN_PHRASES]) {
    const escaped = ph.lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'gi');
    working = working.replace(re, ph.bn);
  }

  // Replace '&' surrounded by spaces with 'অ্যান্ড'
  working = working.replace(/\s&\s/g, ' অ্যান্ড ');

  // 2b) Handle dotted initialisms like "S.S.", "S.S", "M.S.", "G.I.", "U.S.A."
  working = working.replace(
    /(?<![A-Za-z0-9])((?:[A-Za-z]\.){2,}[A-Za-z]?|[A-Za-z]\.[A-Za-z])(?![A-Za-z0-9.])/g,
    (match) => {
      const lowerDot = match.toLowerCase();
      const directHit = lookupEnWord(lowerDot, domainHint);
      if (directHit) return directHit;
      const compact = match.replace(/\./g, '');
      return convertSingleEnTokenToBn(compact, domainHint, true);
    }
  );

  // 2c) Handle English honorific abbreviations with trailing period (e.g. "Mr. Ahmed", "Md. Rakib", "Mrs. Fatema", "Dr. Karim")
  working = working.replace(
    /(?<![A-Za-z0-9])(Mrs|Ms|Mr|Dr|Prof|Engr|Md)\.(?=\s|$)/gi,
    (full, stem: string) => {
      if (full === 'MD.' && domainHint === 'business') {
        return 'এমডি';
      }
      const hit =
        lookupEnWord(full.toLowerCase(), 'person') ||
        lookupEnWord(stem.toLowerCase(), 'person');
      return hit || full;
    }
  );

  // 3) Token-by-token conversion preserving whitespace & punctuation
  const replaced = working.replace(/[A-Za-z0-9]+(?:\.[0-9]+)?[A-Za-z0-9]*/g, (tok) =>
    convertSingleEnTokenToBn(tok, domainHint)
  );

  return normalizeBanglaNFC(toBanglaDigits(replaced));
}

/**
 * Converts Bangla phrase or word string into natural English using curated
 * semantic/phonetic dictionary + custom glossary + phrase memory + reverse Romanization fallback.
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

  const exactHit =
    CUSTOM_PHRASE_BN_TO_EN.get(trimmed) ||
    sessionBnToEn.get(trimmed) ||
    DOMAIN_PHRASE_BN_TO_EN.get(`${domainHint}::${trimmed}`) ||
    PHRASE_BN_TO_EN.get(trimmed);

  if (exactHit) {
    const leading = norm.slice(0, norm.length - norm.trimStart().length);
    const trailing = norm.slice(norm.trimEnd().length);
    return `${leading}${exactHit}${trailing}`;
  }

  // 2) Replace embedded known custom + curated multi-word Bangla phrases on token boundaries
  let working = norm;
  for (const ph of [...customBnPhrasesSorted, ...SORTED_BN_PHRASES]) {
    if (working.includes(ph.norm)) {
      const escaped = ph.norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<!${BN_LETTER_RE_SRC})${escaped}(?!${BN_LETTER_RE_SRC})`, 'g');
      working = working.replace(re, ph.en);
    }
  }

  // 2b) Collapse unseen spoken-letter Bangla acronym sequences (e.g. "আর এফ এল" -> "RFL")
  working = collapseSpokenBnAcronymRuns(working);

  // Replace 'অ্যান্ড' with '&' in business contexts or 'and' otherwise
  working = working.replace(
    /\sঅ্যান্ড\s/g,
    domainHint === 'business' ? ' & ' : ' and '
  );

  // 3) Token-by-token conversion preserving punctuation & whitespace (include optional trailing dot for honorifics like "ডা.", "মি.", "মো.")
  const replaced = working.replace(/[\u0980-\u09FF]+\.?/g, (tok) => {
    if (tok.endsWith('.')) {
      const exactDotHit = lookupBnWord(normalizeBanglaNFC(tok), domainHint);
      if (exactDotHit) return exactDotHit;
      return `${convertSingleBnTokenToEn(tok.slice(0, -1), domainHint)}.`;
    }
    return convertSingleBnTokenToEn(tok, domainHint);
  });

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
  const match = /^(.*?)([A-Za-z][A-Za-z0-9'-]*\.?)$/.exec(rawValue);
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

/**
 * Resolves a stored entity/party/product field cleanly across EN and BN:
 * - In Bangla mode (`bn`), returns the explicitly recorded/saved `explicitBnValue` if present,
 *   preserving user-edited Bangla spelling permanently across invoices, PDFs, and future views;
 *   only falls back to `localizeLedgerText` when no explicit Bangla string was recorded.
 * - In English mode (`en`), preserves genuine English text, or translates Bangla-only text.
 */
export function resolveLocalizedRecordField(
  primaryValue: string | undefined | null,
  explicitBnValue: string | undefined | null,
  targetLang: Language,
  domainHint: BilingualDomainHint = 'generic'
): string {
  const raw = String(primaryValue ?? '').trim();
  const explicitBn = normalizeBanglaNFC(String(explicitBnValue ?? '').trim());

  if (targetLang === 'bn') {
    if (explicitBn) {
      return toBanglaDigits(explicitBn);
    }
    if (!raw) return '';
    return localizeLedgerText(raw, 'bn', domainHint);
  }

  // targetLang === 'en'
  if (raw && !containsBanglaChars(raw)) {
    return toAsciiDigits(raw);
  }
  if (explicitBn) {
    return localizeLedgerText(explicitBn, 'en', domainHint);
  }
  if (raw) {
    return localizeLedgerText(raw, 'en', domainHint);
  }
  return '';
}

/**
 * Resolves business entity branding & contact info from User & Settings for Invoices, PDFs,
 * Reports, Dashboard, and Sidebar using explicit saved Bangla fields when in Bangla mode.
 */
export function resolveBusinessEntityInfo(
  profile: Pick<
    BusinessProfile,
    'businessName' | 'businessNameBn' | 'address' | 'addressBn' | 'phone' | 'email' | 'logoPngDataUrl'
  >,
  targetLang: Language
): {
  businessName: string;
  address: string;
  phone: string;
  email: string;
  logoPngDataUrl?: string;
} {
  const isBn = targetLang === 'bn';
  const fallbackBiz = isBn ? 'ব্যবসায়িক হিসাব খাতা' : 'Business Ledger';
  const resolvedName =
    resolveLocalizedRecordField(
      profile.businessName,
      profile.businessNameBn,
      targetLang,
      'business'
    ) || fallbackBiz;
  const resolvedAddress = resolveLocalizedRecordField(
    profile.address,
    profile.addressBn,
    targetLang,
    'address'
  );
  const rawPhone = (profile.phone || '').trim();
  return {
    businessName: resolvedName,
    address: resolvedAddress,
    phone: isBn ? toBanglaDigits(rawPhone) : toAsciiDigits(rawPhone),
    email: (profile.email || '').trim(),
    logoPngDataUrl: profile.logoPngDataUrl,
  };
}

