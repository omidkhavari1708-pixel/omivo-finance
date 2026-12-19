import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  ArrowDownToLine, ArrowLeft, ArrowLeftRight, CalendarDays, ChartNoAxesCombined, Check, ChevronLeft, CircleUserRound, CloudDownload,
  LayoutDashboard, LockKeyhole, Plus, ReceiptText, Settings2, ShieldCheck, UnlockKeyhole, Upload, X,
} from 'lucide-react';
import { Dashboard } from './Dashboard';
import { EntryDetails, EntryForm, FilePreview, NewChoices } from './EntryForms';
import { CloseMonth, Invoices, PasswordDialog, Reports, SettingsPage, Transactions } from './Pages';
import { audit, balanceInput, balances, clearDateCache, freshLedger, impactedClosed, longDate, monthLabel, monthOf, normalize, number, summarize, today, type Attachment, type Entry, type Kind, type Ledger, type Settings } from './model';
import { Brand, Dialog, Empty, ErrorText, Field, FormActions, MonthControl } from './ui';
import { changePassword, commit, download, inspectVault, makeBackup, onRemoteLock, readFile, restoreBackup, rememberVault, forgetVault, resumeVault, signalLock, startVault, unlockVault, validateBackup, wipe, type NewFile, type Session } from './vault';
import { restoreLocalFont } from './font';
import { Team } from './Team';
import workshopImage from './assets/workshop.webp';
import './style.css';

const nav = {
  home: { label: 'خانه', title: 'نمای کلی', icon: LayoutDashboard },
  transactions: { label: 'تراکنش‌ها', title: 'تراکنش‌ها', icon: ArrowLeftRight },
  invoices: { label: 'فاکتورها', title: 'آرشیو فاکتورها', icon: ReceiptText },
  reports: { label: 'گزارش‌ها', title: 'گزارش‌های مالی', icon: ChartNoAxesCombined },
  settings: { label: 'تنظیمات', title: 'تنظیمات', icon: Settings2 },
};
type View = keyof typeof nav;
type Modal = { type: 'auth' | 'new' | 'password' | 'restore' | 'close' } |
  { type: 'entry'; kind: Kind; entry?: Entry } | { type: 'details'; entry: Entry } |
  { type: 'file'; file: Attachment; blob: Blob; entry?: Entry };
interface Prompt { title: string; text: string; label: string; danger?: boolean; resolve: (value: boolean) => void }
const initialLedger = freshLedger();
const route = (): View => {
  const name = location.hash.replace(/^#\/?/, '');
  return Object.hasOwn(nav, name) ? name as View : 'home';
};
const issueText = (issue: unknown) => issue instanceof Error ? issue.message : 'انجام عملیات ممکن نشد.';

function Auth({ exists, onAccess, onClose, onRestore }: {
  exists: boolean; onAccess: (name: string, password: string, opening: number, remember: boolean) => Promise<void>; onClose: () => void; onRestore?: () => void;
}) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [remember, setRemember] = useState(false);
  const [opening, setOpening] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!exists && (password.length < 8 || password !== again || !name.trim())) return setError('نام را وارد کنید و گذرواژه‌ای با دست‌کم ۸ نویسه انتخاب کنید. تکرار آن باید یکسان باشد.');
    const amount = !exists && opening.trim() ? balanceInput(opening) : 0;
    if (!Number.isSafeInteger(amount)) return setError('ماندهٔ افتتاحیه را به تومان وارد کنید.');
    setBusy(true); setError('');
    try { await onAccess(name.trim(), password, amount, remember); }
    catch (issue) { setError(issueText(issue)); }
    finally { setBusy(false); }
  }
  return <Dialog title={exists ? 'بازکردن قفل دفتر' : 'راه‌اندازی دفتر مالی'} onClose={() => !busy && onClose()}>
    <form className="form" onSubmit={submit}>
      <div className="login-art"><img className="workshop-art" src={workshopImage} alt="" /></div>
      {!exists && <Field label="نام مسئول"><input required value={name} onChange={event => setName(event.target.value)} maxLength={100} autoComplete="name" /></Field>}
      <Field label="گذرواژه"><input type="password" required value={password} onChange={event => setPassword(event.target.value)} autoComplete={exists ? 'current-password' : 'new-password'} /></Field>
      {!exists && <>
        <Field label="ماندهٔ افتتاحیه به تومان (اختیاری)"><input inputMode="text" value={opening} onChange={event => setOpening(event.target.value)} placeholder="۰" /></Field>
        <Field label="تکرار گذرواژه"><input type="password" required value={again} onChange={event => setAgain(event.target.value)} autoComplete="new-password" /></Field>
        <p className="muted">گذرواژه کلید دسترسی به داده‌های رمزنگاری‌شده است. در صورت فراموشی، بازیابی داده‌ها ممکن نیست. برای انتقال یا بازیابی دفتر، نسخهٔ پشتیبان تهیه کنید.</p>
      </>}
      <label className="remember-entry"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} />مرا در این دستگاه به خاطر بسپار</label>
      {remember && <p className="muted">تا ۳۰ روز در این مرورگر. برای دستگاه مشترک، این گزینه را خاموش بگذار.</p>}
      <ErrorText text={error} />
      {onRestore && <button className="text-button" type="button" disabled={busy} onClick={onRestore}><Upload size={17} /> بازیابی دفتر از پشتیبان</button>}
      <FormActions busy={busy} onClose={onClose}>{exists ? 'بازکردن قفل' : 'ساخت دفتر مالی'}</FormActions>
    </form>
  </Dialog>;
}

function Restore({ hasCurrent, onClose, onRestore }: {
  hasCurrent: boolean; onClose: () => void; onRestore: (candidate: Awaited<ReturnType<typeof validateBackup>>) => Promise<void>;
}) {
  const [file, setFile] = useState<File>();
  const [pass, setPass] = useState('');
  const [candidate, setCandidate] = useState<Awaited<ReturnType<typeof validateBackup>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true); setError('');
    try {
      if (candidate) await onRestore(candidate);
      else {
        const ready = await validateBackup(file, pass);
        setCandidate(ready);
        setPass('');
      }
    } catch (issue) { setError(issueText(issue)); }
    finally { setBusy(false); }
  }
  return <Dialog title="بازیابی دفتر مالی" onClose={() => !busy && onClose()}><form className="form" onSubmit={submit}>
    {candidate
      ? <div className="restore-summary"><ShieldCheck size={24} /><div><strong>فایل پشتیبان معتبر است</strong><p>{number(candidate.ledger.entries.length)} تراکنش و {number(candidate.files.length)} فایل</p>
        <small>{hasCurrent ? 'پیش از جایگزینی، پشتیبان داده‌های فعلی دانلود می‌شود.' : 'پس از بازیابی، گذرواژهٔ این پشتیبان برای دفتر استفاده می‌شود.'}</small></div></div>
      : <>
        <Field label="فایل پشتیبان اُمیوو"><input type="file" required accept=".omivo,.omivo-backup,application/octet-stream" onChange={event => setFile(event.target.files?.[0])} /></Field>
        <Field label="گذرواژهٔ فایل پشتیبان"><input type="password" required value={pass} onChange={event => setPass(event.target.value)} autoComplete="off" /></Field>
      </>}
    <ErrorText text={error} /><FormActions busy={busy} onClose={onClose}>{candidate ? 'تأیید و بازیابی' : 'اعتبارسنجی فایل'}</FormActions>
  </form></Dialog>;
}

function App() {
  const [view, setView] = useState<View>(route);
  const [day, setDay] = useState(today);
  const currentMonth = monthOf(day);
  const [month, setMonth] = useState(currentMonth);
  const [exists, setExists] = useState<boolean>();
  const [session, setSession] = useState<Session>();
  const sessionRef = useRef<Session | undefined>(undefined);
  const [modal, setModal] = useState<Modal | null>(null);
  const [prompt, setPrompt] = useState<Prompt>();
  const promptRef = useRef<Prompt | undefined>(undefined);
  const [rememberedUntil, setRememberedUntil] = useState<number>();
  const [toast, setToast] = useState('');
  const [storageError, setStorageError] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try { return localStorage.getItem('omivo-theme') === 'light' ? 'light' : 'dark'; }
    catch { return 'dark'; }
  });
  const queued = useRef<(() => void) | null>(null);
  const ledger = session?.ledger ?? initialLedger;
  const running = useMemo(() => balances(ledger.entries), [ledger.entries]);
  const { needRefresh: [updateAvailable, setUpdateAvailable], updateServiceWorker } = useRegisterSW();
  const closeModal = useCallback(() => setModal(null), []);
  const tell = useCallback((message: string) => setToast(message), []);
  useEffect(() => {
    void restoreLocalFont().catch(() => undefined);
    void resumeVault().catch(() => undefined).then(restored => {
      if (restored) {
        setRememberedUntil(restored.until);
        sessionRef.current = restored.session;
        setSession(restored.session);
        setTheme(restored.session.ledger.settings.theme);
      }
      return inspectVault();
    }).then(setExists).catch(() => setStorageError('ذخیره‌سازی محلی این مرورگر در دسترس نیست.'));
    const listener = () => setView(route());
    window.addEventListener('hashchange', listener);
    const tick = () => setDay(today());
    const clock = window.setInterval(tick, 30000);
    window.addEventListener('focus', tick);
    return () => { window.removeEventListener('hashchange', listener); window.removeEventListener('focus', tick); clearInterval(clock); };
  }, []);
  const previousMonth = useRef(currentMonth);
  useEffect(() => {
    if (previousMonth.current !== currentMonth) {
      const was = previousMonth.current;
      previousMonth.current = currentMonth;
      setMonth(key => key === was ? currentMonth : key);
    }
  }, [currentMonth]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#101010' : '#f3f3f3');
    try { localStorage.setItem('omivo-theme', theme); } catch { /* appearance is optional */ }
  }, [theme]);
  const changeSession = useCallback((next: Session | undefined) => {
    sessionRef.current = next;
    setSession(next);
    if (next) setTheme(next.ledger.settings.theme);
  }, []);
  useEffect(() => {
    if (!session || session.ledger.periods[currentMonth]) return;
    const source = session;
    void commit(session, { ...session.ledger, periods: { ...session.ledger.periods, [currentMonth]: {} } }).then(next => {
      if (sessionRef.current === source) changeSession(next);
    }).catch(() => undefined);
  }, [currentMonth, session, changeSession]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 3600);
    return () => clearTimeout(timeout);
  }, [toast]);
  const finishPrompt = useCallback((value: boolean) => {
    const current = promptRef.current;
    promptRef.current = undefined;
    setPrompt(undefined);
    current?.resolve(value);
  }, []);
  const lock = useCallback((broadcast = true) => {
    if (!sessionRef.current) return;
    queued.current = null;
    finishPrompt(false);
    setModal(null);
    changeSession(undefined);
    clearDateCache();
    setRememberedUntil(undefined);
    void forgetVault().catch(() => undefined);
    setExists(true);
    setToast('');
    if (broadcast) signalLock();
  }, [changeSession, finishPrompt]);
  useEffect(() => onRemoteLock(() => lock(false)), [lock]);
  useEffect(() => {
    if (!session) return;
    if (rememberedUntil) {
      const checkExpiry = () => { if (Date.now() >= rememberedUntil) lock(); };
      // Browser timers are capped below 30 days and may pause when the tab is hidden.
      const expiryCheck = window.setInterval(checkExpiry, 30000);
      window.addEventListener('focus', checkExpiry);
      document.addEventListener('visibilitychange', checkExpiry);
      checkExpiry();
      return () => {
        clearInterval(expiryCheck);
        window.removeEventListener('focus', checkExpiry);
        document.removeEventListener('visibilitychange', checkExpiry);
      };
    }
    const interval = session.ledger.settings.timeout * 60000;
    let last = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const record = () => {
      if (Date.now() - last >= interval) { lock(); return; }
      last = Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => lock(), interval);
    };
    const check = () => { if (Date.now() - last >= interval) lock(); };
    record();
    const events = ['pointerdown', 'keydown', 'scroll', 'wheel'];
    events.forEach(event => window.addEventListener(event, record, { passive: true }));
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, record));
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [session, lock, rememberedUntil]);
  function ask(title: string, text: string, label = 'تأیید', danger = false) {
    return new Promise<boolean>(resolve => {
      const next = { title, text, label, danger, resolve };
      promptRef.current = next;
      setPrompt(next);
    });
  }
  function access(next?: () => void) {
    if (sessionRef.current) { next?.(); return; }
    if (exists === undefined || storageError) return;
    queued.current = next ?? null;
    setModal({ type: 'auth' });
  }
  function show(next: View) {
    setView(next);
    location.hash = '/' + next;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function navigate(next: View) {
    if (next === 'home') show(next);
    else access(() => show(next));
  }
  function register(kind?: Kind) {
    access(() => setModal(kind ? { type: 'entry', kind } : { type: 'new' }));
  }
  function getSession() {
    if (!sessionRef.current) throw new Error('ابتدا قفل دفتر را باز کنید.');
    return sessionRef.current;
  }
  async function save(next: Ledger, files: NewFile[] = [], remove: string[] = []) {
    const current = getSession();
    const changed = await commit(current, next, files, remove);
    if (sessionRef.current !== current) throw new Error('دفتر قفل شد. برای ادامه دوباره آن را باز کنید.');
    changeSession(changed);
    return changed;
  }
  async function authorizePeriods(entries: Ledger, before?: Entry, after?: Entry) {
    const affected = impactedClosed(entries, before, after);
    if (!affected.length) return entries;
    if (!await ask('اصلاح دوره‌های بسته', 'برای اعمال این تغییر، این دوره‌ها بازگشایی می‌شوند و مانده‌ها دوباره محاسبه خواهند شد: ' +
      affected.map(monthLabel).join('، ') + ' .', 'تأیید و بازگشایی')) return null;
    const periods = { ...entries.periods };
    const logs = [...entries.audit];
    for (const key of affected) {
      periods[key] = { ...periods[key], closed: false };
      logs.push(audit(key, 'بازگشایی برای اصلاح دفتر؛ موجودی واقعی قبلی ' + number(periods[key].actual ?? 0) + ' تومان'));
    }
    return { ...entries, periods, audit: logs };
  }
  async function saveEntry(value: Entry, files: NewFile[]) {
    const current = getSession().ledger;
    const before = current.entries.find(row => row.id === value.id);
    if (before && !await ask('ویرایش تراکنش', 'تغییر در تاریخچهٔ دفتر ثبت می‌شود و مانده‌ها دوباره محاسبه خواهند شد.', 'ذخیرهٔ ویرایش')) return;
    const authorized = await authorizePeriods(current, before, value);
    if (!authorized) return;
    const entries = current.entries.some(row => row.id === value.id)
      ? current.entries.map(row => row.id === value.id ? value : row) : [...current.entries, value];
    const remove = (before?.attachments ?? []).filter(file => !value.attachments.some(next => next.id === file.id)).map(file => file.id);
    const key = monthOf(value.date);
    const periods = { ...authorized.periods, [key]: authorized.periods[key] ?? {} };
    const next = { ...authorized, entries, periods, audit: [...authorized.audit, audit(value.id, before ? 'ویرایش تراکنش' : 'ثبت تراکنش', before, value)] };
    await save(next, files, remove);
    setModal(null);
    setMonth(key);
    tell(balances(entries).total < 0 ? 'تراکنش ثبت شد. موجودی تنخواه منفی است.' : before ? 'تغییرات ذخیره شد.' : 'تراکنش ثبت شد.');
  }
  async function deleteEntry(before: Entry) {
    try {
      if (!await ask('حذف تراکنش', '«' + before.title + '» و پیوست‌های آن حذف می‌شوند. تغییر در تاریخچه ثبت می‌شود.', 'حذف تراکنش', true)) return;
      const current = getSession().ledger;
      const authorized = await authorizePeriods(current, before);
      if (!authorized) return;
      await save({ ...authorized, entries: current.entries.filter(row => row.id !== before.id),
        audit: [...authorized.audit, audit(before.id, 'حذف تراکنش', before)] }, [], before.attachments.map(file => file.id));
      closeModal();
      tell('تراکنش حذف شد.');
    } catch (issue) { tell(issueText(issue)); }
  }
  async function openFile(file: Attachment, entry?: Entry) {
    try {
      const current = getSession();
      const blob = await readFile(current.key, file);
      if (sessionRef.current?.key === current.key) setModal({ type: 'file', file, blob, entry });
    } catch (issue) { tell(issueText(issue)); }
  }
  async function removeFile(file: Attachment, before: Entry) {
    try {
      if (!await ask('حذف پیوست', 'فایل «' + file.name + '» از آرشیو حذف می‌شود.', 'حذف پیوست', true)) return;
      const current = getSession().ledger;
      const after = { ...before, attachments: before.attachments.filter(item => item.id !== file.id) };
      const authorized = await authorizePeriods(current, before, after);
      if (!authorized) return;
      await save({ ...authorized, entries: current.entries.map(row => row.id === before.id ? after : row),
        audit: [...authorized.audit, audit(before.id, 'حذف پیوست', before, after)] }, [], [file.id]);
      setModal({ type: 'details', entry: after });
      tell('پیوست حذف شد.');
    } catch (issue) { tell(issueText(issue)); }
  }
  async function settings(value: Settings, file?: NewFile) {
    const current = getSession().ledger;
    if (!value.name || !value.unit || !value.brand) throw new Error('نام مسئول، برند و واحد را وارد کنید.');
    const remove = current.settings.logo && current.settings.logo.id !== value.logo?.id ? [current.settings.logo.id] : [];
    await save({ ...current, settings: value }, file ? [file] : [], remove);
    tell('تنظیمات ذخیره شد.');
  }
  async function category(id: string, name: string, archived?: boolean) {
    const current = getSession().ledger;
    if (!name || current.categories.some(item => item.id !== id && normalize(item.name).trim() === normalize(name).trim())) {
      throw new Error('نامی متفاوت برای دسته‌بندی وارد کنید.');
    }
    const categories = id ? current.categories.map(item => item.id === id ? { ...item, name, archived: archived ?? item.archived } : item)
      : [...current.categories, { id: crypto.randomUUID(), name }];
    await save({ ...current, categories });
    tell('دسته‌بندی ذخیره شد.');
  }
  async function backup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const current = getSession();
      const backupAt = new Date().toISOString();
      const blob = await makeBackup(current, backupAt);
      if (sessionRef.current !== current) return;
      await save({ ...current.ledger, backupAt });
      download(blob, 'omivo-backup-' + today() + '.omivo');
      tell('فایل پشتیبان آمادهٔ دانلود است.');
    } catch (issue) { tell(issueText(issue)); }
    finally { setBackupBusy(false); }
  }
  async function removeAll() {
    try {
      if (!await ask('حذف کامل اطلاعات', 'همهٔ تراکنش‌ها، فاکتورها و تنظیمات این دستگاه حذف می‌شوند. در صورت نیاز ابتدا پشتیبان تهیه کنید.', 'ادامه', true)) return;
      if (!await ask('تأیید نهایی حذف', 'این حذف قابل بازگردانی نیست. آیا دفتر مالی این دستگاه حذف شود؟', 'حذف دائمی', true)) return;
      await wipe(getSession());
      lock(false);
      setExists(false);
      show('home');
      tell('دفتر مالی این دستگاه پاک شد.');
    } catch (issue) { tell(issueText(issue)); }
  }
  async function reopen() {
    try {
      if (!await ask('بازگشایی حساب ماه', 'دورهٔ ' + monthLabel(month) + ' دوباره برای ویرایش باز می‌شود و این تغییر ثبت خواهد شد.', 'بازگشایی')) return;
      const current = getSession().ledger;
      await save({ ...current, periods: { ...current.periods, [month]: { ...current.periods[month], closed: false } },
        audit: [...current.audit, audit(month, 'بازگشایی حساب ماه؛ موجودی واقعی قبلی ' + number(current.periods[month]?.actual ?? 0) + ' تومان')] });
      tell('حساب ماه باز شد.');
    } catch (issue) { tell(issueText(issue)); }
  }
  const showEntry = (entry: Entry) => setModal({ type: 'details', entry });
  const overdue = Boolean(session && (!ledger.backupAt || Date.now() - Date.parse(ledger.backupAt) > 7 * 86400000));
  const read = (file: Attachment) => readFile(getSession().key, file);
  const mode = session ? 'open' : exists ? 'locked' : 'setup';
  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand-link" onClick={() => navigate('home')} aria-label="خانهٔ اُمیوو"><Brand /></button>
      <nav className="sidebar-nav" aria-label="ناوبری اصلی">
        {(Object.keys(nav) as View[]).map(key => {
          const Icon = nav[key].icon;
          return <button key={key} className={view === key ? 'selected' : ''} aria-current={view === key ? 'page' : undefined} onClick={() => navigate(key)}><Icon size={20} strokeWidth={1.7} />{nav[key].label}{view === key && <ChevronLeft className="nav-indicator" size={16} />}</button>;
        })}
      </nav>
      <button className="sidebar-new button primary" onClick={() => register()}><Plus size={21} /> ثبت تراکنش</button>
      <div className="sidebar-bottom">
        <div className="local-status"><ShieldCheck size={16} /><span>ذخیره‌سازی محلی</span><i /></div>
        <button className="profile" onClick={() => navigate('settings')}><span className="avatar">{session ? ledger.settings.name.charAt(0) : <CircleUserRound size={20} />}</span>
          <span><strong>{session ? ledger.settings.name : 'دفتر شخصی'}</strong><small>{ledger.settings.unit}</small></span><ChevronLeft size={16} /></button>
      </div>
    </aside>
    <main className="main-content">
      <div className="mobile-masthead"><button className="brand-link" onClick={() => navigate('home')} aria-label="خانهٔ اُمیوو"><Brand /></button>
        <button className="icon-btn mobile-lock" onClick={() => session ? lock() : access()} aria-label={session ? 'قفل دفتر' : 'بازکردن دفتر'}>{session ? <LockKeyhole size={20} /> : <UnlockKeyhole size={20} />}</button></div>
      <header className="page-header">
        <div><p className="eyebrow"><CalendarDays size={15} />{longDate(day)}</p><h1>{nav[view].title}</h1>
          <p className="page-subtitle">{view === 'home' ? session ? 'دفتر مالی ' + ledger.settings.unit + ' · ' + ledger.settings.name : 'دفتر مالی واحد گلدوزی' : ledger.settings.unit}</p></div>
        <div className="header-controls"><button type="button" className="button secondary" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'حالت روز' : 'حالت شب'}</button><a className="button secondary" href="?mode=team">دفتر مشترک</a>
          {view !== 'settings' && <MonthControl value={month} onChange={setMonth} initial={currentMonth} />}
          <button className="button secondary header-lock" disabled={exists === undefined || Boolean(storageError)} onClick={() => session ? lock() : access()}>
            {session ? <LockKeyhole size={17} /> : <UnlockKeyhole size={17} />}{session ? 'قفل دفتر' : exists ? 'بازکردن قفل' : 'راه‌اندازی دفتر'}</button>
        </div>
      </header>
      <ErrorText text={storageError} />
      {view === 'home' && <Dashboard ledger={ledger} month={month} mode={mode} balances={running.byId} onRegister={register} onNavigate={navigate} onEntry={showEntry} />}
      {!session && view !== 'home' && <section className="card section-card"><Empty icon={LockKeyhole} title={exists ? 'این دفتر قفل است' : 'دفتر مالی را راه‌اندازی کنید'}
        action={<button className="button primary" onClick={() => access()}>{exists ? 'بازکردن قفل' : 'راه‌اندازی دفتر'}</button>} /></section>}
      {session && view === 'transactions' && <Transactions ledger={ledger} month={month} balances={running.byId} onEntry={showEntry} onNew={() => register()} />}
      {session && view === 'invoices' && <Invoices ledger={ledger} month={month} onEntry={showEntry} onFile={(file, entry) => void openFile(file, entry)} onExpense={() => register('expense')} />}
      {session && view === 'reports' && <Reports ledger={ledger} month={month} read={read} isActive={() => sessionRef.current?.key === session.key} onCloseMonth={() => setModal({ type: 'close' })} onReopen={() => void reopen()} onToast={tell} />}
      {session && view === 'settings' && <SettingsPage ledger={ledger} onSave={settings} onCategory={category} onPassword={() => setModal({ type: 'password' })}
        onBackup={() => void backup()} onRestore={() => setModal({ type: 'restore' })} onWipe={() => void removeAll()} />}
      {overdue && <div className="backup-reminder"><CloudDownload size={19} /><span>{ledger.backupAt ? 'از آخرین پشتیبان بیش از یک هفته گذشته است.' : 'برای حفظ دفتر مالی، اولین نسخهٔ پشتیبان را تهیه کنید.'}</span>
        <button className="text-button" disabled={backupBusy} onClick={() => void backup()}>{backupBusy ? 'در حال آماده‌سازی…' : 'تهیهٔ پشتیبان'}<ArrowLeft size={16} /></button></div>}
    </main>
    <nav className="mobile-nav" aria-label="ناوبری موبایل">
      {(['home', 'transactions', 'new', 'reports', 'settings'] as const).map(key => {
        if (key === 'new') return <button key={key} className="mobile-new" onClick={() => register()}><span><Plus size={24} /></span>ثبت جدید</button>;
        const Icon = nav[key].icon;
        return <button key={key} className={view === key ? 'selected' : ''} aria-current={view === key ? 'page' : undefined} onClick={() => navigate(key)}><Icon size={20} strokeWidth={1.65} />{nav[key].label}</button>;
      })}
    </nav>
    {toast && <div className="toast" role="status"><Check size={19} /><span>{toast}</span><button className="icon-btn" onClick={() => setToast('')} aria-label="بستن اعلان"><X size={15} /></button></div>}
    {updateAvailable && !modal && !prompt && <div className="toast update-toast"><ArrowDownToLine size={18} /><span>نسخهٔ جدید آماده است.</span>
      <button className="text-button" onClick={() => void updateServiceWorker(true)}>به‌روزرسانی</button><button className="icon-btn" onClick={() => setUpdateAvailable(false)} aria-label="بعداً"><X size={16} /></button></div>}
    {modal?.type === 'auth' && <Auth exists={Boolean(exists)} onClose={() => { queued.current = null; closeModal(); }}
      onRestore={!exists ? () => { queued.current = null; setModal({ type: 'restore' }); } : undefined}
      onAccess={async (name, pass, opening, remember) => {
        const next = exists ? await unlockVault(pass) : await startVault(pass, name, opening);
        setRememberedUntil(remember ? await rememberVault(next) : undefined);
        changeSession(next); setExists(true); closeModal();
        const action = queued.current; queued.current = null; action?.();
        tell(exists ? 'قفل دفتر باز شد.' : 'دفتر مالی آماده است.');
      }} />}
    {modal?.type === 'restore' && <Restore hasCurrent={Boolean(session)} onClose={closeModal} onRestore={async candidate => {
      const old = sessionRef.current;
      const previous = old ? await makeBackup(old) : undefined;
      if (old && sessionRef.current !== old) throw new Error('دفتر قفل شد.');
      if (previous) download(previous, 'omivo-before-restore-' + today() + '.omivo');
      const next = await restoreBackup(candidate, old);
      if (old && sessionRef.current !== old) return;
      setRememberedUntil(undefined); changeSession(next); setExists(true); closeModal(); show('home'); tell('دفتر مالی بازیابی شد.');
    }} />}
    {session && modal?.type === 'new' && <Dialog title="ثبت تراکنش جدید" onClose={closeModal}><NewChoices onChoose={kind => setModal({ type: 'entry', kind })} /></Dialog>}
    {session && modal?.type === 'entry' && <EntryForm key={modal.entry?.id ?? modal.kind} kind={modal.kind} entry={modal.entry} ledger={ledger} onClose={closeModal} onSave={saveEntry} />}
    {session && modal?.type === 'details' && <EntryDetails entry={modal.entry} ledger={ledger} balance={running.byId.get(modal.entry.id) ?? 0}
      onClose={closeModal} onEdit={() => setModal({ type: 'entry', kind: modal.entry.kind, entry: modal.entry })} onDelete={() => void deleteEntry(modal.entry)}
      onFile={file => void openFile(file, modal.entry)} />}
    {session && modal?.type === 'file' && <FilePreview file={modal.file} blob={modal.blob}
      onClose={() => modal.entry ? showEntry(modal.entry) : closeModal()}
      onRemove={modal.entry ? () => { if (modal.entry) void removeFile(modal.file, modal.entry); } : undefined} />}
    {session && modal?.type === 'close' && <CloseMonth ledger={ledger} month={month} onClose={closeModal} onSave={async (actual, disposition) => {
      const current = getSession().ledger;
      const expected = summarize(current.entries, month).closing;
      await save({ ...current, periods: { ...current.periods, [month]: { actual, expected, disposition, closed: true } },
        audit: [...current.audit, audit(month, 'بستن ماه؛ موجودی واقعی ' + number(actual) + ' تومان')] });
      closeModal(); tell('حساب ماه بسته شد.');
    }} />}
    {session && modal?.type === 'password' && <PasswordDialog onClose={closeModal} onSave={async (before, after) => {
      const source = getSession();
      const next = await changePassword(source, before, after);
      if (sessionRef.current === source) { setRememberedUntil(undefined); changeSession(next); closeModal(); tell('گذرواژه تغییر کرد.'); }
    }} />}
    {prompt && <Dialog title={prompt.title} onClose={() => finishPrompt(false)}><div className="form">
      <p className="prompt-text">{prompt.text}</p><div className="form-actions"><button className="button secondary" onClick={() => finishPrompt(false)}>انصراف</button>
        <button className={'button ' + (prompt.danger ? 'destructive' : 'primary')} onClick={() => finishPrompt(true)}>{prompt.label}</button></div></div></Dialog>}
  </div>;
}

createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).get('mode') === 'team' ? <Team /> : <App />);
