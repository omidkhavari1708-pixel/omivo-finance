export type Kind = 'deposit' | 'expense' | 'refund' | 'return' | 'adjust';
export const kinds: Record<Kind, string> = {
  deposit: 'دریافت تنخواه', expense: 'هزینه', refund: 'برگشت وجه',
  return: 'بازگرداندن تنخواه', adjust: 'اصلاح حساب',
};
export const methods = ['نقدی', 'کارت‌به‌کارت', 'انتقال بانکی', 'سایر'];
export const months = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const colors = ['#a285ff', '#6d99ff', '#65c9d1', '#dc88ed', '#f1a86c', '#8883ba'];

export interface Item { name: string; quantity: number; unit: string; price: number }
export interface Attachment { id: string; name: string; mime: string; size: number }
export interface Entry {
  id: string; kind: Kind; title: string; amount: number; date: string; created: string;
  category: string; person: string; method: string; reference: string; reason: string; notes: string;
  items: Item[]; attachments: Attachment[];
}
export interface Category { id: string; name: string; archived?: boolean }
export interface Period { closed?: boolean; actual?: number; expected?: number; disposition?: 'carry' | 'settled' }
export interface Audit { id: string; at: string; target: string; title: string; before?: Entry; after?: Entry }
export interface Settings { name: string; brand: string; unit: string; timeout: number; theme: 'dark' | 'light'; logo?: Attachment }
export interface Ledger { version: 1; entries: Entry[]; categories: Category[]; periods: Record<string, Period>; audit: Audit[]; settings: Settings; backupAt?: string }

const defaultCategories = ['نخ گلدوزی', 'سوزن', 'لایی گلدوزی', 'لوازم مصرفی', 'قطعات دستگاه', 'تعمیرات', 'حمل‌ونقل', 'خدمات', 'سایر هزینه‌ها'];
export const freshLedger = (name = ''): Ledger => ({
  version: 1, entries: [], categories: defaultCategories.map((label, index) => ({ id: 'cat-' + index, name: label })),
  periods: { [monthOf(today())]: {} }, audit: [],
  settings: { name, brand: 'اُمیوو', unit: 'واحد گلدوزی', timeout: 5, theme: 'dark' },
});

const fa = new Intl.NumberFormat('fa-IR');
const faYear = new Intl.NumberFormat('fa-IR', { useGrouping: false });
export const yearNumber = (value: number) => faYear.format(value);
export const number = (value: number) => fa.format(value);
export const money = (value: number) => number(value) + ' تومان';
export function normalize(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632)))
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200e\u200f]/g, ' ');
}
export function amountInput(value: string) {
  const clean = normalize(value).replace(/[٬,\s]/g, '');
  return /^\d+$/.test(clean) && Number.isSafeInteger(Number(clean)) ? Number(clean) : NaN;
}
export function balanceInput(value: string) {
  const trimmed = value.trim();
  return /^[−-]/.test(trimmed) ? -amountInput(trimmed.slice(1)) : amountInput(trimmed);
}
export function itemTotal(item: Item) {
  const thousandths = Math.round(item.quantity * 1000);
  if (!Number.isSafeInteger(thousandths) || Math.abs(thousandths / 1000 - item.quantity) > 0.0000001 ||
      !Number.isSafeInteger(item.price) || item.price < 0 || thousandths <= 0) return NaN;
  const total = Number((BigInt(thousandths) * BigInt(item.price) + 500n) / 1000n);
  return Number.isSafeInteger(total) ? total : NaN;
}

const pFormatter = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
const todayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
const displayDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const displayLong = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const dateCache = new Map<string, number[]>();
export const clearDateCache = () => dateCache.clear();
export function today() {
  const values = Object.fromEntries(todayFormatter.formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
export function persian(iso: string) {
  const known = dateCache.get(iso);
  if (known) return known;
  const parts = Object.fromEntries(pFormatter.formatToParts(new Date(iso + 'T12:00:00Z')).map(part => [part.type, part.value]));
  const result = [Number(parts.year), Number(parts.month), Number(parts.day)];
  dateCache.set(iso, result);
  return result;
}
const pad = (value: number) => String(value).padStart(2, '0');
export const monthOf = (iso: string) => {
  const [year, month] = persian(iso);
  return `${year}-${pad(month)}`;
};
export const longDate = (iso: string) => displayLong.format(new Date(iso + 'T12:00:00Z'));
export const dateLabel = (iso: string) => displayDate.format(new Date(iso + 'T12:00:00Z'));
export const monthLabel = (key: string) => {
  const [year, month] = key.split('-').map(Number);
  return `${months[month - 1]} ${yearNumber(year)}`;
};
export function nearbyMonth(key: string, delta: number) {
  const [year, month] = key.split('-').map(Number);
  const index = year * 12 + month - 1 + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}
const starts = new Map<string, string>();
export function monthStart(key: string) {
  const existing = starts.get(key);
  if (existing) return existing;
  const [year, month] = key.split('-').map(Number);
  const base = Date.UTC(year + 621, 2, 19 + (month - 1) * 30, 12);
  for (let offset = -5; offset <= 12; offset++) {
    const iso = new Date(base + offset * 86400000).toISOString().slice(0, 10);
    if (monthOf(iso) === key && persian(iso)[2] === 1) {
      starts.set(key, iso);
      return iso;
    }
  }
  throw new Error('ماه شمسی معتبر نیست.');
}
export function monthLength(key: string) {
  return Math.round((Date.parse(monthStart(nearbyMonth(key, 1))) - Date.parse(monthStart(key))) / 86400000);
}
export function fromPersian(year: number, month: number, day: number) {
  if (!Number.isInteger(year) || year < 1200 || year > 1600 || month < 1 || month > 12 || day < 1) return '';
  const key = `${year}-${pad(month)}`;
  if (day > monthLength(key)) return '';
  return new Date(Date.parse(monthStart(key)) + (day - 1) * 86400000).toISOString().slice(0, 10);
}
export const isIso = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
export const compare = (a: Entry, b: Entry) => a.date.localeCompare(b.date) || a.created.localeCompare(b.created) || a.id.localeCompare(b.id);
export const signed = (entry: Entry) => entry.kind === 'expense' || entry.kind === 'return' ? -entry.amount : entry.amount;
export function safeAdd(a: number, b: number) {
  const total = a + b;
  if (!Number.isSafeInteger(total)) throw new Error('مبلغ از محدودهٔ قابل محاسبه بیشتر است.');
  return total;
}
export function balances(entries: Entry[]) {
  let total = 0;
  const byId = new Map<string, number>();
  for (const entry of [...entries].sort(compare)) {
    total = safeAdd(total, signed(entry));
    byId.set(entry.id, total);
  }
  return { total, byId };
}
export function summarize(entries: Entry[], key: string) {
  const start = monthStart(key);
  const end = monthStart(nearbyMonth(key, 1));
  const rows = entries.filter(row => row.date >= start && row.date < end);
  const opening = entries.filter(row => row.date < start).reduce((sum, row) => safeAdd(sum, signed(row)), 0);
  const totals: Record<Kind, number> = { deposit: 0, expense: 0, refund: 0, return: 0, adjust: 0 };
  const expenses = rows.filter(row => row.kind === 'expense');
  const categories = new Map<string, number>();
  for (const row of rows) {
    totals[row.kind] = safeAdd(totals[row.kind], row.amount);
    if (row.kind === 'expense') categories.set(row.category, safeAdd(categories.get(row.category) ?? 0, row.amount));
  }
  return {
    rows, opening, totals, expenses, categories,
    closing: rows.sort(compare).reduce((sum, row) => safeAdd(sum, signed(row)), opening),
    missing: expenses.filter(row => row.attachments.length === 0),
    invoices: expenses.reduce((sum, row) => sum + row.attachments.length, 0),
  };
}
export function impactedClosed(ledger: Ledger, before?: Entry, after?: Entry) {
  const months = [before, after].flatMap(entry => entry ? [monthOf(entry.date)] : []);
  if (!months.length) return [];
  const first = months.sort()[0];
  const sameFinancialEvent = before && after && before.date === after.date && before.kind === after.kind && before.amount === after.amount;
  return Object.keys(ledger.periods).filter(key => ledger.periods[key].closed &&
    (months.includes(key) || (!sameFinancialEvent && key > first))).sort();
}
export function audit(target: string, title: string, before?: Entry, after?: Entry): Audit {
  const snapshot = (entry?: Entry) => entry ? { ...entry, attachments: [...entry.attachments] } : undefined;
  return { id: crypto.randomUUID(), at: new Date().toISOString(), target, title, before: snapshot(before), after: snapshot(after) };
}
export const categoryName = (ledger: Ledger, id: string) => ledger.categories.find(category => category.id === id)?.name ?? 'بدون دسته‌بندی';
export const fileLimit = 15 * 1024 * 1024;
export const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export function fileMime(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((item, index) => bytes[index] === item)) return 'image/png';
  const text = new TextDecoder().decode(bytes.slice(0, 12));
  if (text.startsWith('RIFF') && text.slice(8) === 'WEBP') return 'image/webp';
  if (text.startsWith('%PDF-')) return 'application/pdf';
  return '';
}
export function attachmentList(ledger: Ledger) {
  return [...ledger.entries.flatMap(row => row.attachments), ...(ledger.settings.logo ? [ledger.settings.logo] : [])];
}
export function allowedLedger(value: unknown): value is Ledger {
  if (!value || typeof value !== 'object') return false;
  const ledger = value as Ledger;
  const short = (value: unknown, limit = 4000) => typeof value === 'string' && value.length <= limit;
  const attachment = (file: Attachment) => file && short(file.id, 100) && short(file.name, 250) &&
    allowedMimes.includes(file.mime) && Number.isSafeInteger(file.size) && file.size > 0 && file.size <= fileLimit;
  const entry = (row: Entry) => row && short(row.id, 100) && Object.hasOwn(kinds, row.kind) &&
    short(row.title, 150) && row.title.trim() && Number.isSafeInteger(row.amount) && row.amount !== 0 &&
    (row.kind === 'adjust' || row.amount > 0) && isIso(row.date) &&
    short(row.created, 40) && Number.isFinite(Date.parse(row.created)) &&
    [row.category, row.person, row.method, row.reference, row.reason, row.notes].every(field => short(field)) &&
    Array.isArray(row.items) && row.items.every(item => item && short(item.name, 150) && short(item.unit, 30) &&
      Number.isFinite(itemTotal(item))) && Array.isArray(row.attachments) && row.attachments.every(attachment);
  const settings = ledger.settings;
  if (ledger.version !== 1 || !settings || ![settings.name, settings.brand, settings.unit].every(field => short(field, 100)) ||
    !['dark', 'light'].includes(settings.theme) || ![1, 3, 5, 10, 15, 30].includes(settings.timeout) ||
    (settings.logo && (!attachment(settings.logo) || !settings.logo.mime.startsWith('image/'))) ||
    !Array.isArray(ledger.entries) || !ledger.entries.every(entry) ||
    !Array.isArray(ledger.categories) || !ledger.categories.every(cat => cat && short(cat.name, 70) && short(cat.id, 100) &&
      (cat.archived === undefined || typeof cat.archived === 'boolean')) ||
    !Array.isArray(ledger.audit) || !ledger.audit.every(log => log && [log.id, log.at, log.target, log.title].every(field => short(field)) &&
      (!log.before || entry(log.before)) && (!log.after || entry(log.after))) ||
    !ledger.periods || typeof ledger.periods !== 'object' || Array.isArray(ledger.periods) ||
    !Object.entries(ledger.periods).every(([key, period]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(key) && period &&
      typeof period === 'object' && (period.closed === undefined || typeof period.closed === 'boolean') &&
      (!period.closed || (Number.isSafeInteger(period.actual) && Number.isSafeInteger(period.expected) &&
        (period.disposition === 'carry' || period.disposition === 'settled')))) ||
    (ledger.backupAt !== undefined && !Number.isFinite(Date.parse(ledger.backupAt)))) return false;
  const files = attachmentList(ledger);
  if (new Set(ledger.entries.map(row => row.id)).size !== ledger.entries.length ||
      new Set(files.map(file => file.id)).size !== files.length ||
      new Set(ledger.categories.map(cat => cat.id)).size !== ledger.categories.length) return false;
  try {
    balances(ledger.entries);
    for (const key of new Set(ledger.entries.map(row => monthOf(row.date)))) summarize(ledger.entries, key);
    return true;
  } catch {
    return false;
  }
}
