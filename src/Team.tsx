import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { amountInput, dateLabel, fileMime, kinds, today, type Kind } from './model';
import workshopImage from './assets/workshop.webp';
import { Brand, Dialog, ErrorText, Field, PersianDate } from './ui';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const preference = 'omivo-team-remember';
const client = url && key ? createClient(url, key, {
  auth: {
    detectSessionInUrl: false,
    storage: {
      getItem: name => (localStorage.getItem(preference) === 'yes' ? localStorage : sessionStorage).getItem(name),
      setItem: (name, value) => (localStorage.getItem(preference) === 'yes' ? localStorage : sessionStorage).setItem(name, value),
      removeItem: name => { localStorage.removeItem(name); sessionStorage.removeItem(name); },
    },
  },
}) : null;
type Member = { id: string; name: string; department: string };
type Profile = Member & { role: 'employer' | 'staff' };
type TeamKind = Exclude<Kind,'adjust'>;
type Row = { id: number; author: string; kind: TeamKind; amount: number; occurred_on: string; purpose: string; merchant: string; has_receipt: boolean };
const fields = 'id,author,kind,amount,occurred_on,purpose,merchant,has_receipt';
const format = new Intl.NumberFormat('fa-IR');
const imagePattern = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
async function receiptData(file: File) {
  if (file.size > 1570000 || !['image/jpeg','image/png','image/webp'].includes(fileMime(new Uint8Array(await file.slice(0,16).arrayBuffer())))) {
    throw new Error('عکس JPG، PNG یا WebP تا ۱٫۵ مگابایت انتخاب کن.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let raw = '';
  for (let i=0; i<bytes.length; i+=8192) raw += String.fromCharCode(...bytes.subarray(i,i+8192));
  return 'data:' + fileMime(bytes) + ';base64,' + btoa(raw);
}
async function loadTeam() {
  const { data: profile, error } = await client!.from('omivo_members').select('id,name,department,role').maybeSingle<Profile>();
  if (error || !profile) throw new Error('این حساب در فهرست اعضای دفتر فعال نیست.');
  const result = await client!.rpc('omivo_read_members');
  if (result.error) throw result.error;
  const rows: Row[] = [];
  let cursor = 0;
  while (true) {
    const { data, error: issue } = await client!.from('omivo_transactions').select(fields).gt('id',cursor).order('id').limit(500).returns<Row[]>();
    if (issue) throw issue;
    if (!data?.length) break;
    rows.push(...data);
    cursor = data.at(-1)!.id;
  }
  rows.reverse();
  rows.sort((a,b) => b.occurred_on.localeCompare(a.occurred_on));
  return { profile, members: result.data as Member[], rows };
}
export function Team() {
  const [session,setSession] = useState<Session|null>();
  const [team,setTeam] = useState<Awaited<ReturnType<typeof loadTeam>>>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [remember,setRemember] = useState(false);
  const [revision,setRevision] = useState(0);
  const [from,setFrom] = useState('');
  const [until,setUntil] = useState('');
  const [day,setDay] = useState(today);
  const [receipt,setReceipt] = useState<string>();
  const pending = useRef<{ id: string; payload: string } | undefined>(undefined);
  const photoRequest = useRef(0);
  const [light,setLight] = useState(() => localStorage.getItem('omivo-theme') === 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    localStorage.setItem('omivo-theme', light ? 'light' : 'dark');
  },[light]);
  useEffect(() => {
    if (!client) return;
    const {data:{subscription}} = client.auth.onAuthStateChange((event,next) => {
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setSession(next);
    });
    return () => subscription.unsubscribe();
  },[]);
  const user = session?.user.id;
  useEffect(() => {
    let current = true;
    if (user) void loadTeam().then(value => {
      if (current) { setTeam(value); setError(''); }
    }).catch(() => { if(current) setError('دفتر مشترک در دسترس نیست یا عضویت این حساب فعال نشده است.'); });
    else { setTeam(undefined); setReceipt(undefined); pending.current = undefined; photoRequest.current++; }
    return () => { current = false; };
  },[user,revision]);
  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      localStorage.setItem(preference, remember ? 'yes' : 'no');
      const {error:issue} = await client!.auth.signInWithPassword({email:String(form.get('email')),password:String(form.get('password'))});
      if(issue) setError('ورود ناموفق بود. ایمیل و گذرواژه را بررسی کن.');
    } catch {
      setError('ارتباط با دفتر مشترک برقرار نشد.');
    } finally { setBusy(false); }
  }
  async function add(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const amount = amountInput(String(form.get('amount')));
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 999999999999 || !day) { setError('مبلغ و تاریخ معتبر وارد کن.');return; }
    setBusy(true);setError('');
    try {
      const file = form.get('receipt');
      const photo = file instanceof File && file.size ? await receiptData(file) : null;
      const entry = {
        kind: form.get('kind'), amount, occurred_on: day,
        purpose: String(form.get('purpose')).trim(), merchant: String(form.get('merchant')).trim(), receipt: photo,
      };
      const payload = JSON.stringify(entry);
      if (pending.current?.payload !== payload) pending.current = { id: crypto.randomUUID(), payload };
      const { error: issue } = await client!.from('omivo_transactions').insert({ ...entry, client_id: pending.current.id });
      if(issue && issue.code !== '23505') throw new Error('ثبت انجام نشد. اتصال و اطلاعات را بررسی کن و دوباره بزن.');
      pending.current=undefined;
      element.reset();setDay(today());setRevision(x=>x+1);
    } catch (issue) {setError(issue instanceof Error ? issue.message : 'ثبت انجام نشد.');}
    finally {setBusy(false);}
  }
  async function showReceipt(row:Row) {
    setError('');
    const request = ++photoRequest.current;
    const {data,error:issue} = await client!.from('omivo_transactions').select('receipt').eq('id',row.id).single();
    if (request !== photoRequest.current) return;
    if(issue || !data?.receipt || !imagePattern.test(data.receipt)) setError('نمایش عکس فاکتور ممکن نشد.');
    else setReceipt(data.receipt);
  }
  const balance = team?.rows.reduce((total,row)=>total + BigInt(row.amount)*(row.kind==='expense'||row.kind==='return'?-1n:1n),0n);
  return <main className="team-shell">
    <header className="team-header"><Brand/><a href="./">دفتر شخصی</a><button type="button" className="button secondary" onClick={()=>setLight(x=>!x)}>{light?'حالت شب':'حالت روز'}</button>
      {session && <button className="button secondary" onClick={async()=>{const {error:issue}=await client!.auth.signOut({scope:'local'});if(issue)setError('خروج کامل نشد.');}}>خروج</button>}
    </header>
    {!client ? <section className="card section-card team-auth"><div className="login-art"><img className="workshop-art" src={workshopImage} alt="" /></div><h1>دفتر مشترک</h1><p>اتصال Supabase برای این نسخه هنوز تنظیم نشده است.</p></section>
     : session === undefined ? <p role="status">در حال بررسی ورود…</p>
     : !session ? <section className="card section-card team-auth">
        <div className="login-art"><img className="workshop-art" src={workshopImage} alt="" /></div><h1>ورود به دفتر مشترک</h1>
        <form className="form" onSubmit={signIn}>
          <Field label="ایمیل"><input name="email" type="email" autoComplete="username" required/></Field>
          <Field label="گذرواژه"><input name="password" type="password" autoComplete="current-password" required/></Field>
          <label className="remember-entry"><input type="checkbox" checked={remember} onChange={event=>setRemember(event.target.checked)}/>مرا در این دستگاه به خاطر بسپار</label>
          <button type="submit" className="button primary" disabled={busy}>ورود</button>
        </form></section> : team && team.profile.id === user ? <>
        <section className="card section-card team-summary"><h1>{team.profile.role==='employer'?'نمای کارفرما':'دفتر کارکنان'}</h1>
          <p>{team.profile.name} · {team.profile.department}</p><p className="team-total">{format.format(balance!)} <small>تومان</small></p>
          <p>{team.profile.role==='employer'?'موجودی کل دفتر':'ماندهٔ ثبت‌های من'}</p>
          <button className="button secondary" onClick={()=>setRevision(x=>x+1)}>به‌روزرسانی دفتر</button>
        </section>
        {team.profile.role==='staff' && <section className="card section-card"><h2>ثبت تراکنش</h2><form className="form" onSubmit={add}>
          <Field label="نوع"><select name="kind" defaultValue="expense">{(['expense','deposit','refund','return'] as const).map(kind=><option key={kind} value={kind}>{kinds[kind]}</option>)}</select></Field>
          <Field label="مبلغ به تومان"><input name="amount" inputMode="numeric" required/></Field>
          <PersianDate label="تاریخ تراکنش" value={day} onChange={setDay}/>
          <Field label="برای چه کاری؟"><input name="purpose" maxLength={240} required/></Field>
          <Field label="فروشگاه یا محل"><input name="merchant" maxLength={160} required/></Field>
          <Field label="عکس فاکتور"><input name="receipt" type="file" accept="image/jpeg,image/png,image/webp"/></Field>
          <button className="button primary" disabled={busy}>ثبت تراکنش</button>
        </form></section>}
        <section className="card section-card"><h2>تاریخچهٔ تراکنش‌ها</h2>
          <div className="filters"><PersianDate label="از تاریخ" value={from} onChange={setFrom} allowEmpty/><PersianDate label="تا تاریخ" value={until} onChange={setUntil} allowEmpty/></div>
          <div className="team-list">{team.rows.filter(r=>(!from||r.occurred_on>=from)&&(!until||r.occurred_on<=until)).map(row=>{
            const member = team.members.find(person=>person.id===row.author);
            return <article className="team-entry" key={row.id}><strong>{kinds[row.kind]} · {format.format(row.amount)} تومان</strong>
              <span>{dateLabel(row.occurred_on)} · {member?.name} · {member?.department}</span>
              <span>{row.purpose} — {row.merchant}</span>
              {row.has_receipt && <button className="button secondary" onClick={()=>void showReceipt(row)}>مشاهدهٔ عکس فاکتور</button>}
            </article>;
          })}</div>
        </section>
     </> : !error && <p role="status">در حال بارگیری دفتر…</p>}
    <ErrorText text={error}/>
    {receipt && session && <Dialog title="عکس فاکتور" onClose={()=>setReceipt(undefined)}><div className="team-entry"><img src={receipt} alt="عکس فاکتور تراکنش"/></div></Dialog>}
  </main>;
}
