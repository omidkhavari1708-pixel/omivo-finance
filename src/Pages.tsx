import { chooseLocalFont, hasLocalFont, resetLocalFont } from './font';
import { useState, type FormEvent } from 'react';
import { Archive, CalendarCheck2, ChartNoAxesCombined, CloudDownload, Download, FileSpreadsheet, FileText, FolderOpen, KeyRound, ListFilter, LockKeyhole, Plus, Printer, ReceiptText, RotateCcw, Search, Settings2, ShieldCheck, Trash2, Upload, Wallet } from 'lucide-react';
import { EntriesTable } from './Dashboard';
import { balanceInput, categoryName, compare, dateLabel, kinds, monthLabel, monthOf, money, normalize, number, summarize, today, type Attachment, type Entry, type Kind, type Ledger, type Settings } from './model';
import { exportReport, printAttachments, reportRows, summaryRows, transactionHeaders, type ReadFile } from './reports';
import { Dialog, Empty, ErrorText, Field, FormActions, PersianDate } from './ui';
import { prepareFile, type NewFile } from './vault';

const issueText = (issue: unknown) => issue instanceof Error ? issue.message : 'انجام عملیات ممکن نشد.';
export function Transactions({ ledger, month, balances, onEntry, onNew }: {
  ledger: Ledger; month: string; balances: Map<string, number>; onEntry: (entry: Entry) => void; onNew: () => void;
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [category, setCategory] = useState('');
  const [period, setPeriod] = useState('selected');
  const [sort, setSort] = useState('new');
  const [advanced, setAdvanced] = useState(false);
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [log, setLog] = useState(false);
  const match = normalize(query.trim().toLowerCase());
  const rows = ledger.entries.filter(row =>
    (period === 'all' || monthOf(row.date) === month) && (!kind || row.kind === kind) &&
    (!category || row.category === category) && (!from || row.date >= from) && (!until || row.date <= until) &&
    (!match || normalize([row.title, row.person, row.reference, row.notes, row.id, categoryName(ledger, row.category)].join(' ').toLowerCase()).includes(match)))
    .sort((a, b) => sort === 'old' ? compare(a, b) : sort === 'largest' ? Math.abs(b.amount) - Math.abs(a.amount) || compare(b, a)
      : sort === 'smallest' ? Math.abs(a.amount) - Math.abs(b.amount) || compare(b, a) : compare(b, a));
  return <div className="stack">
    <section className="card section-card">
      <div className="section-title"><div><h2>دفتر تراکنش‌ها</h2><p>{number(rows.length)} نتیجه</p></div><button className="button primary" onClick={onNew}><Plus size={19} /> ثبت تراکنش</button></div>
      <div className="filters">
        <label className="search"><Search size={18} /><input value={query} onChange={event => setQuery(event.target.value)} aria-label="جست‌وجوی تراکنش" placeholder="جست‌وجوی تراکنش…" /></label>
        <select value={period} onChange={event => setPeriod(event.target.value)} aria-label="دورهٔ تراکنش‌ها"><option value="selected">دورهٔ انتخابی</option><option value="all">همهٔ ماه‌ها</option></select>
        <select value={kind} onChange={event => setKind(event.target.value)} aria-label="نوع تراکنش"><option value="">همهٔ انواع</option>{Object.entries(kinds).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <select value={category} onChange={event => setCategory(event.target.value)} aria-label="دسته‌بندی تراکنش"><option value="">همهٔ دسته‌ها</option>{ledger.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
        <button className="button secondary" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}><ListFilter size={17} /> فیلتر بیشتر</button>
      </div>
      {advanced && <div className="filters advanced"><PersianDate label="از تاریخ" value={from} onChange={setFrom} allowEmpty /><PersianDate label="تا تاریخ" value={until} onChange={setUntil} allowEmpty />
        <Field label="مرتب‌سازی"><select value={sort} onChange={event => setSort(event.target.value)}><option value="new">تاریخ، جدیدترین</option><option value="old">تاریخ، قدیمی‌ترین</option><option value="largest">مبلغ، بیشترین</option><option value="smallest">مبلغ، کمترین</option></select></Field></div>}
      {rows.length ? <EntriesTable rows={rows} ledger={ledger} balances={balances} onEntry={onEntry} />
        : <Empty icon={Wallet} title="تراکنشی پیدا نشد" text={ledger.entries.length ? 'فیلتر یا عبارت جست‌وجو را تغییر دهید.' : 'برای شروع، یک دریافت یا هزینه ثبت کنید.'} />}
    </section>
    <section className="card section-card">
      <div className="section-title"><h2>تاریخچهٔ تغییرات دفتر</h2><button className="text-button" onClick={() => setLog(!log)}>{log ? 'بستن تاریخچه' : 'مشاهدهٔ تاریخچه'}</button></div>
      {log && (ledger.audit.length ? <ul className="plain-list">{[...ledger.audit].reverse().map(item => <li key={item.id}><span>{item.title}<small>{item.before?.title ?? item.after?.title ?? ''}</small></span><time dateTime={item.at}>{new Date(item.at).toLocaleString('fa-IR')}</time></li>)}</ul> : <Empty title="هنوز تغییری ثبت نشده" />)}
    </section>
  </div>;
}

export function Invoices({ ledger, month, onFile, onEntry, onExpense }: {
  ledger: Ledger; month: string; onFile: (file: Attachment, entry: Entry) => void; onEntry: (entry: Entry) => void; onExpense: () => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [monthOnly, setMonthOnly] = useState(true);
  const [missingOnly, setMissingOnly] = useState(false);
  const key = normalize(query.trim().toLowerCase());
  const rows = ledger.entries.filter(row => row.kind === 'expense' &&
    (!monthOnly || monthOf(row.date) === month) && (!category || row.category === category) &&
    (missingOnly ? !row.attachments.length : Boolean(row.attachments.length)) &&
    (!key || normalize([row.title, row.reference, row.person, ...row.attachments.map(file => file.name)].join(' ').toLowerCase()).includes(key)))
    .sort((a, b) => compare(b, a));
  return <section className="card section-card">
    <div className="section-title"><div><h2>فاکتورهای خرید</h2><p>{number(rows.length)} هزینه</p></div><button className="button primary" onClick={onExpense}><Plus size={18} /> ثبت هزینه</button></div>
    <div className="filters">
      <label className="search"><Search size={18} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="جست‌وجوی فاکتور، فروشنده یا هزینه…" aria-label="جست‌وجوی فاکتور" /></label>
      <select value={monthOnly ? 'month' : 'all'} onChange={event => setMonthOnly(event.target.value === 'month')} aria-label="دورهٔ فاکتورها"><option value="month">دورهٔ انتخابی</option><option value="all">همهٔ ماه‌ها</option></select>
      <select value={category} onChange={event => setCategory(event.target.value)} aria-label="دستهٔ فاکتور"><option value="">همهٔ دسته‌ها</option>{ledger.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
      <button className={'button secondary ' + (missingOnly ? 'active-filter' : '')} onClick={() => setMissingOnly(!missingOnly)} aria-pressed={missingOnly}>فاقد فاکتور</button>
    </div>
    {rows.length ? <div className="invoice-grid">{rows.map(row => <article className="invoice-tile" key={row.id}>
      <span className="invoice-icon"><ReceiptText size={23} /></span><button className="text-button" onClick={() => onEntry(row)}>{row.title}</button>
      <p>{dateLabel(row.date)} · {categoryName(ledger, row.category)}</p>
      <ul className="plain-list">{row.attachments.map(file => <li key={file.id}><button className="text-button" onClick={() => onFile(file, row)}><FileText size={16} /><bdi>{file.name}</bdi></button></li>)}</ul>
      {!row.attachments.length && <span className="tag warn">فاقد فاکتور</span>}
    </article>)}</div> : <Empty icon={FolderOpen} title={missingOnly ? 'هزینهٔ فاقد فاکتور پیدا نشد' : 'فاکتوری پیدا نشد'}
      text="فاکتور پیوست‌شده به هزینه در این آرشیو نمایش داده می‌شود." />}
  </section>;
}

export function Reports({ ledger, month, read, isActive, onCloseMonth, onReopen, onToast }: {
  ledger: Ledger; month: string; read: ReadFile; isActive: () => boolean; onCloseMonth: () => void; onReopen: () => void; onToast: (message: string) => void;
}) {
  const [attach, setAttach] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const summary = summarize(ledger.entries, month);
  const period = ledger.periods[month];
  async function run(format: 'pdf' | 'xlsx' | 'csv' | 'print') {
    if (busy) return;
    setError(''); setBusy(format);
    let printUrls: string[] = [];
    let printNodes: HTMLElement | null = null;
    try {
      if (format === 'print') {
        if (attach) {
          printUrls = await printAttachments(summary.rows.flatMap(row => row.attachments), read);
          printNodes = document.querySelector('.print-attachments');
          for (const url of printUrls) {
            const img = document.createElement('img'); img.src = url; img.alt = 'پیوست فاکتور'; printNodes?.append(img);
          }
        }
        if (isActive()) window.print();
      } else {
        await exportReport(format, ledger, month, attach, read, isActive);
        onToast('گزارش آمادهٔ دانلود است.');
      }
    } catch (issue) { setError(issueText(issue)); }
    finally {
      if (printUrls.length) {
        const clear = () => { printNodes?.replaceChildren(); printUrls.forEach(url => URL.revokeObjectURL(url)); };
        if (window.matchMedia('print').matches) window.addEventListener('afterprint', clear, { once: true });
        else if (isActive()) setTimeout(clear, 60000);
        else clear();
      }
      setBusy('');
    }
  }
  return <div className="stack">
    <div className="report-grid">
      <section className="card section-card">
        <div className="section-title"><div><h2>خلاصهٔ مالی دوره</h2><p>{monthLabel(month)}</p></div><span className={'tag ' + (period?.closed ? 'warn' : 'green')}><CalendarCheck2 size={16} />{period?.closed ? 'بسته‌شده' : 'باز'}</span></div>
        <ul className="plain-list report-lines">{[
          ['ماندهٔ ابتدای ماه', money(summary.opening)], ['تنخواه دریافتی', money(summary.totals.deposit)],
          ['هزینه‌ها', money(summary.totals.expense)], ['برگشت وجه', money(summary.totals.refund)],
          ['تنخواه بازگردانده‌شده', money(summary.totals.return)], ['اصلاح حساب', money(summary.totals.adjust)],
          ['ماندهٔ پایان ماه', money(summary.closing)], ['خریدها', number(summary.expenses.length)],
          ['فاکتورها', number(summary.invoices)], ['هزینه‌های فاقد فاکتور', number(summary.missing.length)],
        ].map(([label, value]) => <li key={label}><span>{label}</span><strong>{value}</strong></li>)}</ul>
        <div className="form-actions"><button className="button secondary" onClick={period?.closed ? onReopen : onCloseMonth}>
          {period?.closed ? <RotateCcw size={17} /> : <LockKeyhole size={17} />}{period?.closed ? 'بازگشایی حساب ماه' : 'بستن حساب ماه'}</button></div>
        {period?.closed && <p className="muted">موجودی واقعی {money(period.actual ?? 0)} · اختلاف {money((period.actual ?? 0) - (period.expected ?? 0))} · {period.disposition === 'settled' ? 'تسویه' : 'انتقال مانده'}</p>}
      </section>
      <div className="stack">
        <section className="card section-card"><div className="section-title"><h2>خروجی گزارش</h2><span className="section-icon"><Download size={19} /></span></div>
          <div className="export-grid">
            <button className="button secondary" disabled={Boolean(busy)} onClick={() => void run('pdf')}><FileText size={18} /> PDF</button>
            <button className="button secondary" disabled={Boolean(busy)} onClick={() => void run('xlsx')}><FileSpreadsheet size={18} /> Excel</button>
            <button className="button secondary" disabled={Boolean(busy)} onClick={() => void run('csv')}><FileText size={18} /> CSV</button>
            <button className="button secondary" disabled={Boolean(busy)} onClick={() => void run('print')}><Printer size={18} /> چاپ</button>
          </div>
          <label className="checkbox"><input type="checkbox" checked={attach} onChange={event => setAttach(event.target.checked)} /> افزودن فاکتورها به خروجی</label>
          {busy && <p className="muted" role="status">در حال آماده‌سازی گزارش…</p>}
          <ErrorText text={error} />
        </section>
        <section className="card section-card"><div className="section-title"><h2>تفکیک هزینه‌ها</h2><span className="section-icon"><ChartNoAxesCombined size={18} /></span></div>
          {summary.categories.size ? <ul className="plain-list">{[...summary.categories].sort((a, b) => b[1] - a[1]).map(([id, value]) => <li key={id}>{categoryName(ledger, id)}<strong>{money(value)}</strong></li>)}</ul>
            : <Empty title="هزینه‌ای برای تفکیک وجود ندارد" icon={ReceiptText} />}
        </section>
      </div>
    </div>
    <div className="print-report">
      <h1>گزارش مالی {ledger.settings.brand}</h1>
      <dl>{summaryRows(ledger, month).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{typeof value === 'number' ? number(value) : value}</dd></div>)}</dl>
      <h2>تراکنش‌های دوره</h2><table><thead><tr>{transactionHeaders.map(title => <th key={title}>{title}</th>)}</tr></thead>
        <tbody>{reportRows(ledger, month).map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{typeof cell === 'number' ? number(cell) : cell}</td>)}</tr>)}</tbody></table>
      <h2>تفکیک هزینه‌ها</h2><dl>{[...summary.categories].map(([id, value]) => <div key={id}><dt>{categoryName(ledger, id)}</dt><dd>{money(value)}</dd></div>)}</dl>
      <p className="signature">محل امضا ........................................</p><div className="print-attachments" />
    </div>
  </div>;
}
export function CloseMonth({ ledger, month, onClose, onSave }: {
  ledger: Ledger; month: string; onClose: () => void; onSave: (actual: number, disposition: 'carry' | 'settled') => Promise<void>;
}) {
  const snapshot = summarize(ledger.entries, month);
  const [text, setText] = useState('');
  const [disposition, setDisposition] = useState<'carry' | 'settled'>('carry');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const value = balanceInput(text);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(value - snapshot.closing)) return setError('موجودی واقعی را به تومان وارد کنید.');
    if (disposition === 'settled' && (value !== 0 || snapshot.closing !== 0)) return setError('برای تسویه، ابتدا بازگرداندن تنخواه یا اصلاح حساب را ثبت کنید تا هر دو مانده صفر شوند.');
    setBusy(true);
    try { await onSave(value, disposition); }
    catch (issue) { setError(issueText(issue)); }
    finally { setBusy(false); }
  }
  return <Dialog title={'بستن حساب ' + monthLabel(month)} onClose={() => !busy && onClose()}>
    <form className="form" onSubmit={submit}>
      <div className="detail-money"><span>موجودی محاسبه‌شده</span><strong>{money(snapshot.closing)}</strong></div>
      <Field label="موجودی واقعی (تومان)"><input required inputMode="text" value={text} onChange={event => setText(event.target.value)} placeholder="۰" /></Field>
      {Number.isSafeInteger(value) && <p className="muted">اختلاف موجودی واقعی و دفتر: {money(value - snapshot.closing)}</p>}
      <Field label="وضعیت مانده"><select value={disposition} onChange={event => setDisposition(event.target.value as 'carry' | 'settled')}><option value="carry">انتقال مانده به ماه بعد</option><option value="settled">تسویه با مدیریت</option></select></Field>
      <div className="form-part"><h3>هزینه‌های فاقد فاکتور ({number(snapshot.missing.length)})</h3>{snapshot.missing.length > 0 &&
        <ul className="plain-list">{snapshot.missing.map(row => <li key={row.id}>{row.title}<strong>{money(row.amount)}</strong></li>)}</ul>}</div>
      <ErrorText text={error} /><FormActions busy={busy} onClose={onClose}>تأیید و بستن حساب</FormActions>
    </form>
  </Dialog>;
}

export function SettingsPage({ ledger, onSave, onCategory, onPassword, onBackup, onRestore, onWipe }: {
  ledger: Ledger; onSave: (settings: Settings, file?: NewFile) => Promise<void>;
  onCategory: (id: string, name: string, archived?: boolean) => Promise<void>;
  onPassword: () => void; onBackup: () => void; onRestore: () => void; onWipe: () => void;
}) {
  const [form, setForm] = useState(ledger.settings);
  const [logo, setLogo] = useState<NewFile>();
  const [localFont, setLocalFont] = useState(hasLocalFont);
  const [fontBusy, setFontBusy] = useState(false);
  const [fontError, setFontError] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categoryLabel, setCategoryLabel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [categoryError, setCategoryError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try { await onSave({ ...form, name: form.name.trim(), unit: form.unit.trim(), brand: form.brand.trim() }, logo); setLogo(undefined); }
    catch (issue) { setError(issueText(issue)); }
    finally { setBusy(false); }
  }
  async function category(event: FormEvent) {
    event.preventDefault();
    setCategoryError('');
    try { await onCategory(categoryId, categoryLabel.trim()); setCategoryId(''); setCategoryLabel(''); }
    catch (issue) { setCategoryError(issueText(issue)); }
  }
  return <div className="settings-grid">
    <div className="stack">
      <section className="card section-card"><div className="section-title"><h2>مشخصات و ظاهر</h2><span className="section-icon"><Settings2 size={19} /></span></div>
        <form className="form" onSubmit={save}>
          <div className="form-grid">
            <Field label="نام مسئول"><input required value={form.name} maxLength={100} onChange={event => setForm({ ...form, name: event.target.value })} /></Field>
            <Field label="نام برند"><input required value={form.brand} maxLength={100} onChange={event => setForm({ ...form, brand: event.target.value })} /></Field>
            <Field label="نام واحد"><input required value={form.unit} maxLength={100} onChange={event => setForm({ ...form, unit: event.target.value })} /></Field>
            <Field label="ظاهر"><select value={form.theme} onChange={event => setForm({ ...form, theme: event.target.value as Settings['theme'] })}><option value="dark">تیره</option><option value="light">روشن</option></select></Field>
            <Field label="قفل خودکار پس از"><select value={form.timeout} onChange={event => setForm({ ...form, timeout: Number(event.target.value) })}>
              {[1, 3, 5, 10, 15, 30].map(timeout => <option key={timeout} value={timeout}>{number(timeout)} دقیقه</option>)}</select></Field>
            <div className="field"><span>لوگو (اختیاری)</span><label className="button secondary file-button"><Upload size={16} /> انتخاب تصویر
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={async event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                setError('');
                try { const prepared = await prepareFile(file, true); setLogo(prepared); setForm(current => ({ ...current, logo: prepared.meta })); }
                catch (issue) { setError(issueText(issue)); }
              }} /></label>
              {form.logo && <button className="text-button danger" type="button" onClick={() => { setLogo(undefined); setForm({ ...form, logo: undefined }); }}>حذف {form.logo.name}</button>}
            </div>
          </div>
          <ErrorText text={error} /><div className="form-actions"><button className="button primary" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}</button></div>
        </form>
      </section>
      <section className="card section-card">
        <div className="section-title"><h2>قلم این دستگاه</h2></div>
        <p className="muted">{localFont ? 'قلم شخصی در این مرورگر فعال است.' : 'برای استفاده از پینار، فایل WOFF2 خودت را انتخاب کن. فایل در همین مرورگر می‌ماند.'}</p>
        <div className="settings-actions">
          <label className="button secondary file-button"><Upload size={16} /> {fontBusy ? 'در حال بررسی…' : 'انتخاب قلم'}
            <input type="file" accept=".woff2,font/woff2" disabled={fontBusy} onChange={async event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setFontBusy(true); setFontError('');
              try { await chooseLocalFont(file); setLocalFont(true); }
              catch (issue) { setFontError(issueText(issue)); }
              finally { setFontBusy(false); }
            }} />
          </label>
          {localFont && <button className="button secondary" disabled={fontBusy} onClick={() => {
            setFontError('');
            try { resetLocalFont(); setLocalFont(false); }
            catch (issue) { setFontError(issueText(issue)); }
          }}>قلم پیش‌فرض</button>}
        </div>
        <ErrorText text={fontError} />
      </section>
      <section className="card section-card"><div className="section-title"><h2>دسته‌بندی هزینه‌ها</h2><span className="section-icon"><Archive size={19} /></span></div>
        <form className="category-form" onSubmit={category}><Field label={categoryId ? 'نام جدید دسته' : 'نام دستهٔ جدید'}><input required maxLength={70} value={categoryLabel} onChange={event => setCategoryLabel(event.target.value)} /></Field>
          <button className="button primary">{categoryId ? 'ذخیره' : 'افزودن'}</button>
          {categoryId && <button className="text-button" type="button" onClick={() => { setCategoryId(''); setCategoryLabel(''); }}>انصراف</button>}</form>
        <ErrorText text={categoryError} />
        <ul className="plain-list category-list">{ledger.categories.map(item => <li key={item.id}><span>{item.name}{item.archived && <small>بایگانی‌شده</small>}</span>
          <div><button className="text-button" onClick={() => { setCategoryId(item.id); setCategoryLabel(item.name); }}>تغییر نام</button>
            <button className="text-button" onClick={() => { setCategoryError(''); onCategory(item.id, item.name, !item.archived).catch(issue => setCategoryError(issueText(issue))); }}>{item.archived ? 'فعال‌کردن' : 'بایگانی'}</button></div></li>)}</ul>
      </section>
    </div>
    <div className="stack">
      <section className="card section-card"><div className="section-title"><h2>پشتیبان و بازیابی</h2><span className="section-icon"><CloudDownload size={19} /></span></div>
        <p className="muted">{ledger.backupAt ? 'آخرین تهیهٔ فایل: ' + new Date(ledger.backupAt).toLocaleDateString('fa-IR') : 'هنوز پشتیبان تهیه نشده است.'}</p>
        <p className="muted">اطلاعات در همین مرورگر ذخیره می‌شوند. حذف داده‌های مرورگر یا خرابی دستگاه ممکن است آن‌ها را از بین ببرد. انتقال دفتر به دستگاه دیگر با فایل پشتیبان انجام می‌شود.</p>
        <div className="settings-actions"><button className="button primary" onClick={onBackup}><Download size={18} /> تهیهٔ پشتیبان</button><button className="button secondary" onClick={onRestore}><Upload size={18} /> بازیابی فایل</button></div>
      </section>
      <section className="card section-card"><div className="section-title"><h2>امنیت</h2><span className="section-icon"><ShieldCheck size={19} /></span></div>
        <div className="settings-actions"><button className="button secondary" onClick={onPassword}><KeyRound size={18} /> تغییر گذرواژه</button>
          <button className="button secondary danger" onClick={onWipe}><Trash2 size={18} /> حذف کامل داده‌ها</button></div>
        <p className="muted">نسخهٔ اُمیوو فایننس {number(0)}.{number(1)}.{number(0)}</p>
      </section>
    </div>
  </div>;
}

export function PasswordDialog({ onSave, onClose }: { onSave: (before: string, after: string) => Promise<void>; onClose: () => void }) {
  const [before, setBefore] = useState('');
  const [after, setAfter] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (after.length < 8 || after !== repeat) return setError('گذرواژهٔ جدید باید دست‌کم ۸ نویسه باشد و تکرار آن مطابقت داشته باشد.');
    setBusy(true); setError('');
    try { await onSave(before, after); }
    catch (issue) { setError(issueText(issue)); }
    finally { setBusy(false); }
  }
  return <Dialog title="تغییر گذرواژه" onClose={() => !busy && onClose()}><form className="form" onSubmit={submit}>
    <Field label="گذرواژهٔ فعلی"><input type="password" autoComplete="current-password" required value={before} onChange={event => setBefore(event.target.value)} /></Field>
    <Field label="گذرواژهٔ جدید"><input type="password" autoComplete="new-password" required value={after} onChange={event => setAfter(event.target.value)} /></Field>
    <Field label="تکرار گذرواژهٔ جدید"><input type="password" autoComplete="new-password" required value={repeat} onChange={event => setRepeat(event.target.value)} /></Field>
    <p className="muted">نسخه‌های پشتیبان قبلی با گذرواژهٔ زمان تهیهٔ خودشان باز می‌شوند.</p>
    <ErrorText text={error} /><FormActions busy={busy} onClose={onClose}>تغییر گذرواژه</FormActions>
  </form></Dialog>;
}
