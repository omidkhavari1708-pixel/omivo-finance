import Dexie, { type Table } from 'dexie';
import { allowedLedger, attachmentList, audit, fileLimit, fileMime, freshLedger, monthOf, monthStart, today, type Attachment, type Entry, type Ledger } from './model';

interface Cipher { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
interface Header { salt: Uint8Array<ArrayBuffer>; iterations: number; key: Cipher }
interface Meta extends Cipher { id: 'ledger'; revision: string; header: Header; remembered?: { key: CryptoKey; until: number } }
interface StoredFile extends Cipher { id: string }
export interface Session { ledger: Ledger; key: CryptoKey; revision: string }
export interface NewFile { meta: Attachment; bytes: ArrayBuffer }
type Packed = { iv: string; data: string };
type PackedHeader = { salt: string; iterations: number; key: Packed };
type Backup = { format: 'OMIVO/1'; header: PackedHeader; ledger: Packed; files: (Packed & { id: string })[] };

class VaultDatabase extends Dexie {
  meta!: Table<Meta, string>;
  files!: Table<StoredFile, string>;
  constructor() {
    super('omivo-finance-v1');
    this.version(1).stores({ meta: 'id', files: 'id' });
  }
}
const db = new VaultDatabase();
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const iterations = 600000;
const backupMax = 128 * 1024 * 1024;
const lockChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('omivo-vault-events') : null;
export function signalLock() { lockChannel?.postMessage('lock'); }
export function onRemoteLock(callback: () => void) {
  const receive = (event: MessageEvent) => { if (event.data === 'lock') callback(); };
  lockChannel?.addEventListener('message', receive);
  return () => lockChannel?.removeEventListener('message', receive);
}
const uuid = () => crypto.randomUUID();
const additional = (purpose: string) => encoder.encode('OMIVO/1/' + purpose);
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
async function derive(password: string, salt: Uint8Array<ArrayBuffer>, count: number) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: count },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const dataKey = (raw: ArrayBuffer | Uint8Array<ArrayBuffer>) =>
  crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function encrypt(key: CryptoKey, data: BufferSource, purpose: string): Promise<Cipher> {
  const iv = random(12);
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: additional(purpose) }, key, data) };
}
const decrypt = (key: CryptoKey, value: Cipher, purpose: string) =>
  crypto.subtle.decrypt({ name: 'AES-GCM', iv: value.iv, additionalData: additional(purpose) }, key, value.data);
async function makeHeader(password: string, raw: BufferSource): Promise<Header> {
  const salt = random(16);
  const wrapper = await derive(password, salt, iterations);
  return { salt, iterations, key: await encrypt(wrapper, raw, 'data-key') };
}
async function unwrap(header: Header, password: string) {
  try {
    const wrapper = await derive(password, header.salt, header.iterations);
    return await decrypt(wrapper, header.key, 'data-key');
  } catch {
    throw new Error('گذرواژه درست نیست یا فایل آسیب دیده است.');
  }
}
const sealLedger = (key: CryptoKey, ledger: Ledger) => encrypt(key, encoder.encode(JSON.stringify(ledger)), 'ledger');
async function openLedger(key: CryptoKey, cipher: Cipher, validate = false): Promise<Ledger> {
  const ledger: unknown = JSON.parse(decoder.decode(await decrypt(key, cipher, 'ledger')));
  if (validate && !allowedLedger(ledger)) throw new Error('ساختار دفتر مالی معتبر نیست.');
  return ledger as Ledger;
}
export async function inspectVault() {
  return Boolean(await db.meta.get('ledger'));
}
export async function startVault(password: string, name: string, opening = 0): Promise<Session> {
  const raw = random(32);
  try {
    const key = await dataKey(raw);
    const header = await makeHeader(password, raw);
    const ledger = freshLedger(name);
    if (opening) {
      const first = monthStart(monthOf(today()));
      const date = new Date(Date.parse(first) - 86400000).toISOString().slice(0, 10);
      const entry: Entry = { id: uuid(), date, created: new Date().toISOString(), title: 'ماندهٔ افتتاحیه',
        kind: 'adjust', amount: opening, person: '', category: '', method: '', reason: '', reference: '',
        notes: '', items: [], attachments: [] };
      ledger.entries.push(entry);
      ledger.periods[monthOf(date)] = {};
      ledger.audit.push(audit(entry.id, 'ثبت ماندهٔ افتتاحیه', undefined, entry));
    }
    const revision = uuid();
    const cipher = await sealLedger(key, ledger);
    await db.meta.add({ id: 'ledger', ...cipher, revision, header });
    navigator.storage?.persist?.().catch(() => undefined);
    return { ledger, key, revision };
  } finally { raw.fill(0); }
}
export async function unlockVault(password: string): Promise<Session> {
  const record = await db.meta.get('ledger');
  if (!record) throw new Error('دفتر مالی هنوز ساخته نشده است.');
  const raw = await unwrap(record.header, password);
  try {
    const key = await dataKey(raw);
    return { ledger: await openLedger(key, record), key, revision: record.revision };
  } finally { new Uint8Array(raw).fill(0); }
}
export async function rememberVault(session: Session) {
  const until = Date.now() + 30 * 86400000;
  await db.transaction('rw', db.meta, async () => {
    const current = await requireRevision(session.revision);
    await db.meta.put({ ...current, remembered: { key: session.key, until } });
  });
  return until;
}
export async function forgetVault() {
  await db.meta.update('ledger', { remembered: undefined });
}
export async function resumeVault(): Promise<{ session: Session; until: number } | undefined> {
  const record = await db.meta.get('ledger');
  const saved = record?.remembered;
  if (!record || !saved) return;
  if (saved.until <= Date.now()) { await forgetVault(); return; }
  return { session: { ledger: await openLedger(saved.key, record), key: saved.key, revision: record.revision }, until: saved.until };
}
async function requireRevision(revision: string) {
  const current = await db.meta.get('ledger');
  if (!current || revision !== current.revision) {
    throw new Error('دفتر در یک تب دیگر تغییر کرده است. صفحه را تازه‌سازی و دوباره باز کنید.');
  }
  return current;
}
export async function commit(session: Session, ledger: Ledger, files: NewFile[] = [], remove: string[] = []): Promise<Session> {
  if (!allowedLedger(ledger)) throw new Error('مبلغ یا دادهٔ ثبت‌شده معتبر نیست.');
  const key = session.key;
  const [cipher, encrypted] = await Promise.all([
    sealLedger(key, ledger),
    Promise.all(files.map(async file => ({ id: file.meta.id, ...await encrypt(key, file.bytes, 'file/' + file.meta.id) }))),
  ]);
  const revision = uuid();
  await db.transaction('rw', db.meta, db.files, async () => {
    const current = await requireRevision(session.revision);
    if (encrypted.length) await db.files.bulkAdd(encrypted);
    if (remove.length) await db.files.bulkDelete(remove);
    await db.meta.put({ ...current, ...cipher, revision });
  });
  return { key, ledger, revision };
}
export async function changePassword(session: Session, previous: string, next: string): Promise<Session> {
  const record = await requireRevision(session.revision);
  const raw = await unwrap(record.header, previous);
  try {
    const header = await makeHeader(next, raw);
    const revision = uuid();
    await db.transaction('rw', db.meta, async () => {
      const current = await requireRevision(session.revision);
      await db.meta.put({ ...current, header, revision, remembered: undefined });
    });
    signalLock();
    return { ...session, revision };
  } finally { new Uint8Array(raw).fill(0); }
}
export async function wipe(session: Session) {
  await db.transaction('rw', db.meta, db.files, async () => {
    await requireRevision(session.revision);
    await db.files.clear();
    await db.meta.clear();
  });
  signalLock();
}
export async function prepareFile(file: File, onlyImage = false): Promise<NewFile> {
  if (file.size < 1 || file.size > fileLimit) throw new Error('اندازهٔ هر فایل باید حداکثر ۱۵ مگابایت باشد.');
  const bytes = await file.arrayBuffer();
  const mime = fileMime(new Uint8Array(bytes));
  if (!mime || (onlyImage && !mime.startsWith('image/'))) throw new Error('فرمت فایل پشتیبانی نمی‌شود.');
  return { bytes, meta: { id: uuid(), name: file.name.slice(0, 250), mime, size: file.size } };
}
export async function readFile(key: CryptoKey, file: Attachment) {
  const record = await db.files.get(file.id);
  if (!record) throw new Error('فایل در این دستگاه پیدا نشد.');
  return new Blob([await decrypt(key, record, 'file/' + file.id)], { type: file.mime });
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function toBase64(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const native = (view as Uint8Array<ArrayBuffer> & { toBase64?: () => string }).toBase64;
  if (native) return native.call(view);
  const chunks = [];
  for (let start = 0; start < view.length; start += 8192) chunks.push(String.fromCharCode(...view.subarray(start, start + 8192)));
  return btoa(chunks.join(''));
}
function fromBase64(value: string) {
  if (typeof value !== 'string') throw new Error('فایل پشتیبان معتبر نیست.');
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
const pack = (value: Cipher): Packed => ({ iv: toBase64(value.iv), data: toBase64(value.data) });
function unpack(value: Packed): Cipher {
  const iv = fromBase64(value.iv);
  const data = fromBase64(value.data);
  if (iv.length !== 12 || data.length < 16) throw new Error('فایل پشتیبان معتبر نیست.');
  return { iv, data: data.buffer };
}
export async function makeBackup(session: Session, backupAt?: string) {
  const capture = await db.transaction('r', db.meta, db.files, async () => ({
    current: await requireRevision(session.revision),
    records: await db.files.toArray(),
  }));
  const { current, records } = capture;
  const ledger = backupAt ? await sealLedger(session.key, { ...session.ledger, backupAt }) : current;
  const bytes = ledger.data.byteLength + records.reduce((sum, record) => sum + record.data.byteLength, 0);
  if (bytes * 1.4 > backupMax) throw new Error('حجم این دفتر برای پشتیبان‌گیری در این نسخه زیاد است.');
  const backup: Backup = {
    format: 'OMIVO/1', ledger: pack(ledger),
    header: { salt: toBase64(current.header.salt), iterations: current.header.iterations, key: pack(current.header.key) },
    files: records.map(record => ({ id: record.id, ...pack(record) })),
  };
  return new Blob([JSON.stringify(backup)], { type: 'application/octet-stream' });
}
export async function validateBackup(file: File, password: string) {
  if (file.size > backupMax) throw new Error('حجم فایل پشتیبان بیش از حد مجاز است.');
  let backup: Backup;
  let header: Header;
  let encrypted: Cipher;
  try {
    backup = JSON.parse(await file.text());
    if (backup.format !== 'OMIVO/1' || !Array.isArray(backup.files)) throw new Error();
    const salt = fromBase64(backup.header.salt);
    if (salt.length !== 16 || backup.header.iterations !== iterations) throw new Error();
    header = { salt, iterations, key: unpack(backup.header.key) };
    encrypted = unpack(backup.ledger);
  } catch {
    throw new Error('قالب فایل پشتیبان معتبر نیست.');
  }
  const raw = await unwrap(header, password);
  try {
    const key = await dataKey(raw);
    const ledger = await openLedger(key, encrypted, true);
    const references = new Map(attachmentList(ledger).map(file => [file.id, file]));
    if (references.size !== backup.files.length) throw new Error('تعداد فایل‌های پشتیبان معتبر نیست.');
    const files: StoredFile[] = [];
    for (const stored of backup.files) {
      const file = references.get(stored.id);
      if (!file) throw new Error('فایل نامعتبر یا تکراری در پشتیبان وجود دارد.');
      const cipher = unpack(stored);
      const bytes = await decrypt(key, cipher, 'file/' + file.id);
      if (bytes.byteLength !== file.size || fileMime(new Uint8Array(bytes)) !== file.mime) throw new Error('یک پیوست آسیب دیده است.');
      files.push({ id: file.id, ...cipher });
      references.delete(file.id);
    }
    return { key, header, encrypted, files, ledger };
  } catch (issue) {
    if (issue instanceof DOMException) throw new Error('اطلاعات فایل پشتیبان آسیب دیده است.');
    throw issue;
  } finally { new Uint8Array(raw).fill(0); }
}
export async function restoreBackup(candidate: Awaited<ReturnType<typeof validateBackup>>, previous?: Session) {
  const revision = uuid();
  await db.transaction('rw', db.meta, db.files, async () => {
    if (previous) await requireRevision(previous.revision);
    else if (await db.meta.get('ledger')) throw new Error('ابتدا قفل دفتر فعلی را باز کنید.');
    await db.files.clear();
    await db.files.bulkAdd(candidate.files);
    await db.meta.put({ id: 'ledger', revision, header: candidate.header, ...candidate.encrypted });
  });
  signalLock();
  return { ledger: candidate.ledger, key: candidate.key, revision };
}
