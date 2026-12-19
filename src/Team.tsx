import { useEffect, useRef, useState, type FormEvent } from 'react';
import { amountInput, dateLabel, fileMime, kinds, today, type Kind } from './model';
import workshopImage from './assets/workshop.webp';
import { Brand, Dialog, ErrorText, Field, PersianDate } from './ui';

type Role = 'staff' | 'employer';
type Profile = { username: string; name: string; department: string; role: Role };
type Row = { id: number; author: string; name: string; department: string; kind: Exclude<Kind,'adjust'>; amount: number; occurred_on: string; purpose: string; merchant: string; has_receipt: boolean };
const format = new Intl.NumberFormat('fa-IR');
const hostedUrl = 'https://omivo-finance.plumplatch7.chatgpt.site/?mode=team';
async function request<T>(path: string, value?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, { method: value === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: value === undefined ? {} : { 'Content-Type': 'application/json' }, body: value === undefined ? undefined : JSON.stringify(value) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'ارتباط با دفتر برقرار نشد.');
  return result;
}
async function receiptData(file: File) {
  if (file.size > 1570000 || !['image/jpeg','image/png','image/webp'].includes(fileMime(new Uint8Array(await file.slice(0,16).arrayBuffer())))) throw new Error('عکس JPG، PNG یا WebP تا ۱٫۵ مگابایت انتخاب کن.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let raw = '';
  for (let index = 0; index < bytes.length; index += 8192) raw += String.fromCharCode(...bytes.subarray(index,index + 8192));
  return 'data:' + fileMime(bytes) + ';base64,' + btoa(raw);
}
export function Team() {
  const [profile,setProfile] = useState<Profile>();
  const [ready,setReady] = useState<boolean>();
  const [role,setRole] = useState<Role>('staff');
  const [rows,setRows] = useState<Row[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [from,setFrom] = useState('');
  const [until,setUntil] = useState('');
  const [day,setDay] = useState(today);
  const [receipt,setReceipt] = useState<string>();
  const [light,setLight] = useState(() => localStorage.getItem('omivo-theme') === 'light');
  const generation = useRef(0);
  const pending = useRef<{ id: string; payload: string } | undefined>(undefined);
  const remote = location.hostname.endsWith('github.io');
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    localStorage.setItem('omivo-theme', light ? 'light' : 'dark');
  },[light]);
  useEffect(() => {
    if (remote) { location.replace(hostedUrl); return; }
    let active = true;
    void request<{ready:boolean;profile:Profile|null}>('status').then(result => { if(active) {setReady(result.ready);setProfile(result.profile || undefined);} }).catch(() => { if(active) setError('دفتر مشترک در دسترس نیست. دوباره تلاش کن.'); });
    return () => {active = false; generation.current++;};
  },[remote]);
  async function load() {
    const version = ++generation.current;
    try {
      let cursor = 0;
      const entries: Row[] = [];
      while (true) {
        const result = await request<{rows:Row[]}>('entries?after=' + cursor);
        if (version !== generation.current) return;
        if (!result.rows.length) break;
        entries.push(...result.rows);
        cursor = result.rows.at(-1)!.id;
      }
      if(version === generation.current) { setRows(entries.sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on) || b.id-a.id));setError(''); }
    } catch (issue) { if(version === generation.current) setError(issue instanceof Error ? issue.message : 'دریافت دفتر انجام نشد.'); }
  }
  useEffect(() => { if(profile) void load(); },[profile]);
  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      const result = await request<{profile:Profile}>('login',{username:form.get('username'),password:form.get('password'),role,remember:form.has('remember')});
      setProfile(result.profile);
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'ورود انجام نشد.'); }
    finally { setBusy(false); }
  }
  async function setup(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      const account = (type:Role) => ({ username:form.get(type+'-username'),password:form.get(type+'-password'),name:form.get(type+'-name'),department:form.get('department') });
      await request('setup',{code:form.get('code'),staff:account('staff'),employer:account('employer')});
      setReady(true);setNotice('هر دو حساب ساخته شدند. با حساب خودت وارد شو.');
    } catch (issue) {setError(issue instanceof Error ? issue.message : 'ساخت حساب انجام نشد.');}
    finally {setBusy(false);}
  }
  async function signOut() {
    setBusy(true);setError('');
    try {
      await request('logout',{});
      generation.current++;setProfile(undefined);setRows([]);setReceipt(undefined);pending.current=undefined;setNotice('');
    } catch {setError('خروج کامل نشد. دوباره تلاش کن.');}
    finally {setBusy(false);}
  }
  async function add(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const amount = amountInput(String(form.get('amount')));
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 999999999999 || !day) { setError('مبلغ و تاریخ معتبر وارد کن.');return; }
    setBusy(true);setError('');setNotice('');
    try {
      const file = form.get('receipt');
      const photo = file instanceof File && file.size ? await receiptData(file) : null;
      const entry = {kind:form.get('kind'),amount,occurred_on:day,purpose:String(form.get('purpose')).trim(),merchant:String(form.get('merchant')).trim(),receipt:photo};
      const payload = JSON.stringify(entry);
      if (pending.current?.payload !== payload) pending.current = {id:crypto.randomUUID(),payload};
      await request('entries',{...entry,client_id:pending.current.id});
      pending.current=undefined;element.reset();setDay(today());setNotice('تراکنش ثبت شد.');await load();
    } catch (issue) {setError(issue instanceof Error ? issue.message : 'ثبت انجام نشد.');}
    finally {setBusy(false);}
  }
  async function showReceipt(row:Row) {
    const version = generation.current;
    try {
      const result = await request<{receipt:string}>('receipts/'+row.id);
      if(version === generation.current) setReceipt(result.receipt);
    } catch {setError('نمایش عکس فاکتور انجام نشد.');}
  }
  const balance = rows.reduce((total,row)=>total + BigInt(row.amount)*(row.kind==='expense'||row.kind==='return'?-1n:1n),0n);
  const filtered = rows.filter(row=>(!from||row.occurred_on>=from)&&(!until||row.occurred_on<=until));
  const expenses = filtered.filter(row=>row.kind==='expense');
  const totals = new Map<string,bigint>();
  for(const entry of expenses) totals.set(entry.merchant,(totals.get(entry.merchant)||0n)+BigInt(entry.amount));
  return <main className="team-shell">
    <header className="team-header"><Brand/><a href="https://omidkhavari1708-pixel.github.io/omivo-finance/">دفتر شخصی</a><button type="button" className="button secondary" onClick={()=>setLight(value=>!value)}>{light?'حالت شب':'حالت روز'}</button>{profile && <button className="button secondary" disabled={busy} onClick={()=>void signOut()}>خروج</button>}</header>
    {remote ? <section className="card section-card"><a className="button primary" href={hostedUrl}>ورود به دفتر مشترک</a></section> : ready === undefined ? <p role="status">در حال اتصال به دفتر…</p> : !ready ? <section className="card section-card team-auth"><h1>راه‌اندازی دفتر کارگاه</h1><p className="muted">فقط بار اول، حساب کارکنان و کارفرما را بساز.</p><form className="form" onSubmit={setup}>
      <Field label="کد راه‌اندازی"><input name="code" autoComplete="off" required/></Field>
      <Field label="بخش کارگاه"><input name="department" defaultValue="گلدوزی" maxLength={100} required/></Field>
      {(['staff','employer'] as const).map(type=><fieldset className="account-fields" key={type}><legend>{type==='staff'?'کارکنان':'کارفرما'}</legend>
        <Field label="نام"><input name={type+'-name'} maxLength={100} required/></Field>
        <Field label="نام کاربری"><input name={type+'-username'} dir="ltr" pattern="[a-zA-Z0-9_.\-]{3,48}" autoComplete="off" required/></Field>
        <Field label="گذرواژه"><input name={type+'-password'} type="password" minLength={10} maxLength={128} autoComplete="new-password" required/></Field>
      </fieldset>)}<p className="muted">نام کاربری با حروف انگلیسی و گذرواژه با حداقل ۱۰ نویسه.</p><button className="button primary" disabled={busy}>ساخت دو حساب</button></form></section> : !profile ? <section className="card section-card team-auth">
      <div className="login-art"><img className="workshop-art" src={workshopImage} alt=""/></div><h1>ورود به اُمیوو</h1>
      <form className="form" onSubmit={signIn}><div className="role-options" role="group" aria-label="نوع ورود">{(['staff','employer'] as const).map(value=><button type="button" className={'button '+(role===value?'primary':'secondary')} aria-pressed={role===value} key={value} onClick={()=>setRole(value)}>{value==='staff'?'کارکنان':'کارفرما'}</button>)}</div>
      <Field label="نام کاربری"><input name="username" autoComplete="username" dir="ltr" required/></Field><Field label="گذرواژه"><input name="password" type="password" autoComplete="current-password" required/></Field>
      <label className="remember-entry"><input type="checkbox" name="remember"/>مرا در این دستگاه به خاطر بسپار</label><button className="button primary" disabled={busy}>ورود</button></form></section> : <>
      <section className="card section-card team-summary"><h1>{profile.role==='employer'?'نمای کارفرما':'دفتر کارکنان'}</h1><p>{profile.name} · {profile.department}</p><p className="team-total">{format.format(balance)} <small>تومان</small></p><p>موجودی کارگاه</p><button className="button secondary" onClick={()=>void load()}>به‌روزرسانی دفتر</button></section>
      {profile.role==='staff' && <section className="card section-card"><h2>ثبت تراکنش</h2><form className="form" onSubmit={add}><Field label="نوع"><select name="kind" defaultValue="expense">{(['expense','deposit','refund','return'] as const).map(kind=><option key={kind} value={kind}>{kinds[kind]}</option>)}</select></Field><Field label="مبلغ به تومان"><input name="amount" inputMode="numeric" required/></Field><PersianDate label="تاریخ تراکنش" value={day} onChange={setDay}/><Field label="برای چه کاری؟"><input name="purpose" maxLength={240} required/></Field><Field label="فروشگاه یا محل"><input name="merchant" maxLength={160} required/></Field><Field label="عکس فاکتور"><input name="receipt" type="file" accept="image/jpeg,image/png,image/webp"/></Field><button className="button primary" disabled={busy}>ثبت تراکنش</button></form></section>}
      <section className="card section-card"><h2>تاریخچهٔ تراکنش‌ها</h2><div className="filters"><PersianDate label="از تاریخ" value={from} onChange={setFrom} allowEmpty/><PersianDate label="تا تاریخ" value={until} onChange={setUntil} allowEmpty/></div>
      {profile.role==='employer' && <div className="employer-report"><p>تعداد خرید در بازه · {format.format(expenses.length)}</p><p>جمع هزینه در بازه · {format.format(expenses.reduce((sum,row)=>sum+BigInt(row.amount),0n))} تومان</p><h3>خرید از فروشنده‌ها</h3>{[...totals].map(([merchant,total])=><p key={merchant}>{merchant} · {format.format(total)} تومان</p>)}</div>}
      <div className="team-list">{filtered.map(row=><article className="team-entry" key={row.id}><strong>{kinds[row.kind]} · {format.format(row.amount)} تومان</strong><span>{dateLabel(row.occurred_on)} · {row.name} · {row.department}</span><span>{row.purpose} — {row.merchant}</span>{!!row.has_receipt && <button className="button secondary" onClick={()=>void showReceipt(row)}>مشاهدهٔ عکس فاکتور</button>}</article>)}{!filtered.length && <p className="muted">تراکنشی در این بازه ثبت نشده است.</p>}</div></section>
    </>}
    <ErrorText text={error}/>{notice && <p role="status">{notice}</p>}
    {receipt && profile && <Dialog title="عکس فاکتور" onClose={()=>setReceipt(undefined)}><div className="team-entry"><img src={receipt} alt="عکس فاکتور تراکنش"/></div></Dialog>}
  </main>;
}
