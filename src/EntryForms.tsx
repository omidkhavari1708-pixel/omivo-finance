import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Camera, Download, FileText, Minus, Paperclip, Plus, Trash2 } from 'lucide-react';
import { amountInput, categoryName, dateLabel, itemTotal, kinds, methods, money, normalize, number, today, type Attachment, type Entry, type Item, type Kind, type Ledger } from './model';
import { Dialog, ErrorText, Field, FormActions, PersianDate } from './ui';
import { download, prepareFile, type NewFile } from './vault';

export type SaveEntry = (entry: Entry, files: NewFile[]) => Promise<void>;
interface ItemFields { id: string; name: string; quantity: string; unit: string; price: string }
const newItem = (): ItemFields => ({ id: crypto.randomUUID(), name: '', quantity: '۱', unit: 'عدد', price: '' });
const amountText = (value: string) => {
  const clean = normalize(value).replace(/[٬,\s]/g, '');
  return /^\d+$/.test(clean) && Number.isSafeInteger(Number(clean)) ? number(Number(clean)) : value;
};
const parseItem = (item: ItemFields): Item => {
  const quantity = normalize(item.quantity).replace('٫', '.').trim();
  return { name: item.name.trim(), unit: item.unit.trim(), quantity: /^\d+(\.\d{1,3})?$/.test(quantity) ? Number(quantity) : NaN, price: amountInput(item.price) };
};
const issueText = (issue: unknown) => issue instanceof Error ? issue.message : 'انجام عملیات ممکن نشد.';

export function EntryForm({ kind, entry, ledger, onSave, onClose }: { kind: Kind; entry?: Entry; ledger: Ledger; onSave: SaveEntry; onClose: () => void }) {
  const [record, setRecord] = useState({
    title: entry?.title ?? '', date: entry?.date ?? today(), category: entry?.category ?? '', person: entry?.person ?? '',
    method: entry?.method ?? methods[0], reference: entry?.reference ?? '',
    reason: entry?.reason ?? '', notes: entry?.notes ?? '',
  });
  const [amount, setAmount] = useState(entry ? number(Math.abs(entry.amount)) : '');
  const [negative, setNegative] = useState((entry?.amount ?? 0) < 0);
  const [items, setItems] = useState<ItemFields[]>(() => (entry?.items ?? []).map(item => ({ ...item, id: crypto.randomUUID(), price: number(item.price), quantity: number(item.quantity) })));
  const [attached, setAttached] = useState<Attachment[]>(entry?.attachments ?? []);
  const [newFiles, setNewFiles] = useState<NewFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const expense = kind === 'expense';
  const resetError = () => setError('');
  const update = (key: keyof typeof record, value: string) => setRecord(current => ({ ...current, [key]: value }));
  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setFileBusy(true);
    resetError();
    try {
      const prepared = await Promise.all([...files].map(file => prepareFile(file)));
      setNewFiles(current => [...current, ...prepared]);
      setAttached(current => [...current, ...prepared.map(file => file.meta)]);
    } catch (issue) { setError(issueText(issue)); }
    finally { setFileBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || fileBusy) return;
    resetError();
    const parsed = items.map(parseItem);
    const total = parsed.length ? parsed.reduce((sum, item) => sum + itemTotal(item), 0) : amountInput(amount);
    if (!record.title.trim() || !Number.isSafeInteger(total) || total <= 0 ||
      parsed.some(item => !item.name || !item.unit) || (expense && !record.category)) {
      setError('عنوان، مبلغ و دسته‌بندی یا اطلاعات اقلام را بررسی کنید.'); return;
    }
    const next: Entry = {
      ...record, title: record.title.trim(), id: entry?.id ?? crypto.randomUUID(),
      created: entry?.created ?? new Date().toISOString(), kind,
      amount: kind === 'adjust' && negative ? -total : total, items: parsed, attachments: attached,
    };
    inFlight.current = true;
    setBusy(true);
    try { await onSave(next, newFiles.filter(file => attached.some(item => item.id === file.meta.id))); }
    catch (issue) { setError(issueText(issue)); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const total = items.length ? items.map(parseItem).reduce((sum, item) => sum + itemTotal(item), 0) : amountInput(amount);
  const changeItem = (id: string, key: Exclude<keyof ItemFields, 'id'>, value: string) =>
    setItems(current => current.map(item => item.id === id ? { ...item, [key]: value } : item));
  return <Dialog title={entry ? 'ویرایش ' + kinds[kind] : kind === 'expense' ? 'ثبت هزینه' : kinds[kind]} onClose={() => !busy && onClose()} wide>
    <form className="form" onSubmit={submit}>
      <div className="form-grid">
        <Field label={expense ? 'عنوان هزینه' : 'عنوان یا علت'}><input required maxLength={150} value={record.title} onChange={event => update('title', event.target.value)} placeholder={expense ? 'مثلاً خرید نخ گلدوزی' : 'مثلاً تنخواه خرید مواد اولیه'} /></Field>
        <Field label="مبلغ (تومان)"><input required={!items.length} readOnly={Boolean(items.length)} inputMode="numeric"
          value={items.length ? Number.isSafeInteger(total) ? number(total) : '—' : amount}
          onChange={event => setAmount(amountText(event.target.value))} placeholder="۰" /></Field>
        <PersianDate label="تاریخ" value={record.date} onChange={date => update('date', date)} />
        {expense && <Field label="دسته‌بندی"><select required value={record.category} onChange={event => update('category', event.target.value)}><option value="">انتخاب دسته</option>
          {ledger.categories.filter(category => !category.archived || category.id === record.category).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>}
        <Field label={expense ? 'فروشنده' : kind === 'deposit' ? 'پرداخت‌کننده' : 'طرف حساب'}>
          <input value={record.person} maxLength={150} onChange={event => update('person', event.target.value)} /></Field>
        <Field label="روش پرداخت"><select value={record.method} onChange={event => update('method', event.target.value)}>
          {methods.map(method => <option key={method}>{method}</option>)}</select></Field>
        <Field label={expense ? 'شمارهٔ فاکتور (اختیاری)' : 'شمارهٔ پیگیری (اختیاری)'}><input dir="auto" maxLength={150} value={record.reference} onChange={event => update('reference', event.target.value)} /></Field>
        {expense && <Field label="علت خرید"><input value={record.reason} maxLength={150} onChange={event => update('reason', event.target.value)} /></Field>}
        {kind === 'adjust' && <Field label="اثر بر موجودی"><select value={negative ? 'out' : 'in'} onChange={event => setNegative(event.target.value === 'out')}><option value="in">افزایش</option><option value="out">کاهش</option></select></Field>}
        <Field label="توضیحات" className="full"><textarea rows={2} maxLength={4000} value={record.notes} onChange={event => update('notes', event.target.value)} /></Field>
      </div>
      {expense && <div className="form-part"><div className="part-title"><h3>اقلام خرید</h3><button type="button" className="text-button" onClick={() => setItems(current => [...current, newItem()])}><Plus size={16} /> افزودن قلم</button></div>
        {items.map((item, index) => <div className="item-row" key={item.id}>
          <Field label={'نام قلم ' + number(index + 1)}><input required maxLength={150} value={item.name} onChange={event => changeItem(item.id, 'name', event.target.value)} /></Field>
          <Field label="تعداد"><input required inputMode="decimal" value={item.quantity} onChange={event => changeItem(item.id, 'quantity', event.target.value)} /></Field>
          <Field label="واحد"><input required maxLength={30} value={item.unit} onChange={event => changeItem(item.id, 'unit', event.target.value)} /></Field>
          <Field label="قیمت واحد"><input required inputMode="numeric" value={item.price} onChange={event => changeItem(item.id, 'price', amountText(event.target.value))} /></Field>
          <span className="item-total">{Number.isSafeInteger(itemTotal(parseItem(item))) ? money(itemTotal(parseItem(item))) : '—'}</span>
          <button type="button" className="icon-btn danger" aria-label="حذف قلم" onClick={() => setItems(current => current.filter(value => value.id !== item.id))}><Minus size={17} /></button>
        </div>)}
      </div>}
      <div className="form-part"><div className="part-title"><h3>{expense ? 'فاکتور و پیوست‌ها' : 'رسید و پیوست‌ها'}</h3></div>
        <div className="file-actions">
          <label className="button secondary file-button"><Paperclip size={17} /> انتخاب فایل<input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" disabled={fileBusy || busy}
            onChange={event => { void addFiles(event.target.files); event.target.value = ''; }} /></label>
          <label className="button secondary file-button"><Camera size={17} /> دوربین<input type="file" accept="image/*" capture="environment" disabled={fileBusy || busy}
            onChange={event => { void addFiles(event.target.files); event.target.value = ''; }} /></label>
        </div>
        {fileBusy && <small className="muted">در حال بررسی فایل…</small>}
        {attached.length > 0 && <ul className="attachments-list">{attached.map(file => <li key={file.id}><FileText size={17} /><span dir="auto">{file.name}</span><button type="button" className="icon-btn danger" aria-label={'حذف ' + file.name} onClick={() => setAttached(current => current.filter(value => value.id !== file.id))}><Trash2 size={16} /></button></li>)}</ul>}
      </div>
      <ErrorText text={error} />
      <FormActions onClose={onClose} busy={busy || fileBusy}>{entry ? 'ذخیرهٔ تغییرات' : 'ثبت تراکنش'}</FormActions>
    </form>
  </Dialog>;
}

export function EntryDetails({ entry, ledger, balance, onClose, onEdit, onDelete, onFile }: {
  entry: Entry; ledger: Ledger; balance: number; onClose: () => void; onEdit: () => void; onDelete: () => void; onFile: (file: Attachment) => void;
}) {
  const log = ledger.audit.filter(item => item.target === entry.id).slice().reverse();
  return <Dialog title={entry.title} onClose={onClose} wide>
    <div className="details stack">
      <div className="detail-money"><span>{kinds[entry.kind]}</span><strong>{money(entry.amount)}</strong></div>
      <dl className="details-grid">
        {[
          ['شناسه', entry.id], ['تاریخ', dateLabel(entry.date)], ['روش پرداخت', entry.method],
          ['دسته‌بندی', entry.category ? categoryName(ledger, entry.category) : '—'], ['طرف حساب', entry.person || '—'],
          ['شمارهٔ فاکتور یا پیگیری', entry.reference || '—'], ['موجودی پس از تراکنش', money(balance)], ['علت خرید', entry.reason || '—'],
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd dir="auto">{value}</dd></div>)}
      </dl>
      {entry.notes && <p className="muted details-notes">{entry.notes}</p>}
      {entry.items.length > 0 && <div className="form-part"><h3>اقلام خرید</h3><ul className="plain-list">{entry.items.map((item, index) => <li key={index}><span>{item.name} · {number(item.quantity)} {item.unit}</span><strong>{money(itemTotal(item))}</strong></li>)}</ul></div>}
      {entry.attachments.length > 0 && <div className="form-part"><h3>پیوست‌ها</h3><ul className="plain-list">{entry.attachments.map(file => <li key={file.id}><button className="text-button" onClick={() => onFile(file)}><FileText size={17} /><bdi>{file.name}</bdi></button></li>)}</ul></div>}
      <details className="change-log"><summary>تاریخچهٔ تغییرات ({number(log.length)})</summary>
        <ul className="plain-list">{log.map(item => <li key={item.id}><span>{item.title}<small>{item.before && ` قبلاً ${item.before.title}، ${money(item.before.amount)}، ${dateLabel(item.before.date)}`}</small></span><time dateTime={item.at}>{new Date(item.at).toLocaleString('fa-IR')}</time></li>)}</ul>
      </details>
      <div className="form-actions"><button className="button secondary danger" onClick={onDelete}><Trash2 size={17} /> حذف تراکنش</button>
        <button className="button primary" onClick={onEdit}>ویرایش تراکنش</button></div>
    </div>
  </Dialog>;
}

function PDFPreview({ blob }: { blob: Blob }) {
  const [state, setState] = useState<{ page: number; total: number }>({ page: 1, total: 0 });
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    let cleanup = () => {};
    void (async () => {
      try {
        const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
        if (!active) return;
        GlobalWorkerOptions.workerSrc = worker.default;
        const data = await blob.arrayBuffer();
        if (!active) return;
        const loading = getDocument({ data, useSystemFonts: true });
        cleanup = () => { void loading.destroy().catch(() => undefined); };
        const doc = await loading.promise;
        const page = await doc.getPage(state.page);
        if (!active || !canvas.current) return;
        setState(current => current.total === doc.numPages ? current : { ...current, total: doc.numPages });
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(1.7, 1000 / base.width) });
        canvas.current.width = viewport.width;
        canvas.current.height = viewport.height;
        const task = page.render({ canvas: canvas.current, viewport });
        cleanup = () => { task.cancel(); void loading.destroy().catch(() => undefined); };
        await task.promise;
      } catch {
        if (active) setError('پیش‌نمایش این PDF ممکن نیست. فایل اصلی را می‌توانید دانلود کنید.');
      }
    })();
    return () => { active = false; cleanup(); };
  }, [blob, state.page]);
  return <div className="file-pdf"><ErrorText text={error} /><canvas ref={canvas} hidden={Boolean(error)} aria-label={'پیش‌نمایش صفحهٔ ' + number(state.page)} />
    {state.total > 1 && <div className="pdf-pages"><button className="button secondary" disabled={state.page <= 1} onClick={() => setState({ ...state, page: state.page - 1 })}>قبل</button><span>{number(state.page)} از {number(state.total)}</span><button className="button secondary" disabled={state.page >= state.total} onClick={() => setState({ ...state, page: state.page + 1 })}>بعد</button></div>}
  </div>;
}
export function FilePreview({ file, blob, onClose, onRemove }: { file: Attachment; blob: Blob; onClose: () => void; onRemove?: () => void }) {
  const [url, setUrl] = useState('');
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!file.mime.startsWith('image/')) return;
    const source = URL.createObjectURL(blob);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [blob, file.mime]);
  return <Dialog title={file.name} onClose={onClose} wide>
    <div className="attachment-preview">
      {url ? <button className={'preview-image ' + (zoom ? 'zoomed' : '')} onClick={() => setZoom(!zoom)} aria-label={zoom ? 'اندازهٔ اصلی' : 'بزرگ‌نمایی تصویر'}><img src={url} alt={file.name} /></button>
        : file.mime === 'application/pdf' && <PDFPreview blob={blob} />}
    </div>
    <div className="form-actions preview-actions">
      {onRemove && <button className="button secondary danger" onClick={onRemove}><Trash2 size={17} /> حذف پیوست</button>}
      <button className="button primary" onClick={() => download(blob, file.name)}><Download size={17} /> دانلود فایل اصلی</button>
    </div>
  </Dialog>;
}
export function NewChoices({ onChoose }: { onChoose: (kind: Kind) => void }) {
  return <div className="new-choices">
    <button className="choice receives" onClick={() => onChoose('deposit')}><ArrowDownLeft size={23} /><span><strong>ثبت تنخواه</strong><small>ثبت وجه دریافتی از مدیریت</small></span></button>
    <button className="choice spends" onClick={() => onChoose('expense')}><ArrowUpRight size={23} /><span><strong>ثبت هزینه</strong><small>خرید یا پرداخت با امکان پیوست فاکتور</small></span></button>
    <div className="more-choices"><ArrowLeftRight size={17} />{(['refund', 'return', 'adjust'] as const).map(kind => <button key={kind} className="text-button" onClick={() => onChoose(kind)}>{kinds[kind]}</button>)}</div>
  </div>;
}
