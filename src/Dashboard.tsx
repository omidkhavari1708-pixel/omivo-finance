import { useEffect, useMemo, useRef } from 'react';
import { Activity, ArrowDownLeft, ArrowLeft, ArrowUpRight, ChartNoAxesCombined, FileText, History, ListChecks, LockKeyhole, Plus, ReceiptText, Wallet } from 'lucide-react';
import { categoryName, colors, dateLabel, kinds, monthLabel, monthLength, money, nearbyMonth, number, persian, signed, summarize, type Entry, type Kind, type Ledger } from './model';
import { Empty, kindIcons } from './ui';

function useCanvas(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const paint = () => {
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.scale(scale, scale);
      draw(context, width, height);
    };
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    paint();
    return () => observer.disconnect();
  }, [draw]);
  return ref;
}
function HeroRings() {
  const ref = useCanvas((ctx, width, height) => {
    const ringGradient = ctx.createLinearGradient(0, height, width, 15);
    ringGradient.addColorStop(0, 'rgba(116,155,255,.03)');
    ringGradient.addColorStop(.28, 'rgba(156,139,255,.35)');
    ringGradient.addColorStop(.65, 'rgba(222,198,255,.48)');
    ringGradient.addColorStop(1, 'rgba(206,183,255,.02)');
    ctx.strokeStyle = ringGradient;
    for (let ring = 0; ring < 20; ring++) {
      ctx.beginPath();
      for (let step = 0; step <= 180; step++) {
        const angle = step / 180 * Math.PI * 2;
        const radiusX = (width * .20 + ring * width * .010);
        const radiusY = (height * .17 + ring * height * .013);
        const phase = angle + ring * .025;
        const px = Math.cos(phase) * radiusX + Math.sin(2 * phase) * radiusX * .09;
        const py = Math.sin(phase) * radiusY + Math.cos(2 * phase) * radiusY * .13;
        const x = width * .49 + px * .83 + py * .55 + ring * width * .002;
        const y = height * .50 - px * .40 + py * .84;
        if (step === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineWidth = ring % 4 === 0 ? 1 : .65;
      ctx.stroke();
    }
  });
  return <canvas ref={ref} className="hero-rings" aria-hidden="true" />;
}
function Chart({ rows, past, month, prev }: { rows: Entry[]; past: Entry[]; month: string; prev: string }) {
  const length = monthLength(month);
  function points(entries: Entry[], count: number) {
    const daily = Array<number>(count).fill(0);
    for (const entry of entries) daily[persian(entry.date)[2] - 1] += entry.amount;
    let total = 0;
    return daily.map(value => total += value);
  }
  const current = points(rows, length);
  const before = points(past, monthLength(prev));
  const max = Math.max(...current, ...before, 1);
  const labels = [max, max * .75, max * .5, max * .25, 0];
  const format = (value: number) => value >= 1e6 ? number(Math.round(value / 1e5) / 10) + ' م' : value >= 1000 ? number(Math.round(value / 100) / 10) + ' ه‍' : number(Math.round(value));
  const ref = useCanvas((ctx, width, height) => {
    if (!rows.length && !past.length) return;
    const top = 7, bottom = height - 4;
    const draw = (values: number[], color: string, fill: boolean) => {
      ctx.beginPath();
      values.forEach((value, i) => {
        const x = width - 3 - i / (values.length - 1) * (width - 6);
        const y = bottom - value / max * (bottom - top);
        if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      if (!fill) ctx.setLineDash([5, 6]);
      ctx.strokeStyle = color;
      ctx.lineWidth = fill ? 2.4 : 1.5;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
      if (fill) {
        ctx.lineTo(3, height); ctx.lineTo(width - 3, height); ctx.closePath();
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, '#9d78ff50');
        gradient.addColorStop(1, '#9d78ff06');
        ctx.fillStyle = gradient; ctx.fill();
      }
    };
    if (past.length) draw(before, '#6994d9', false);
    if (rows.length) draw(current, '#ad8cff', true);
  });
  return <div className="chart" role="img" aria-label={`هزینهٔ ماه جاری ${money(current.at(-1) ?? 0)}، هزینهٔ ماه قبل ${money(before.at(-1) ?? 0)}`}>
    <div className="chart-axis" aria-hidden="true">{labels.map((value, index) => <span key={index}>{!rows.length && !past.length ? (index === 4 ? '۰' : '—') : format(value)}</span>)}</div>
    <div className="chart-plot">
      <div className="chart-grid" aria-hidden="true">{labels.map((_, index) => <i key={index} />)}</div>
      <canvas ref={ref} aria-hidden="true" />
      {!rows.length && !past.length && <div className="chart-empty"><Activity size={21} /><span>هنوز هزینه‌ای در این دوره ثبت نشده</span></div>}
      <div className="chart-days" aria-hidden="true">{[1, 5, 10, 15, 20, 25, length].map((day, index) => <span key={index}>{number(day)}</span>)}</div>
    </div>
  </div>;
}
export function EntriesTable({ rows, ledger, balances, onEntry }: { rows: Entry[]; ledger: Ledger; balances: Map<string, number>; onEntry: (entry: Entry) => void }) {
  return <div className="table-wrap"><table className="entries">
    <thead><tr><th>تراکنش</th><th>تاریخ</th><th>دسته‌بندی</th><th>فاکتور</th><th>مبلغ</th><th>مانده</th><th><span className="sr-only">جزئیات</span></th></tr></thead>
    <tbody>{rows.map(row => {
      const Icon = kindIcons[row.kind];
      return <tr key={row.id}><td><button className="entry-name" onClick={() => onEntry(row)}><span className={'entry-icon ' + row.kind}><Icon size={18} /></span><span><strong>{row.title}</strong><small>{kinds[row.kind]}</small></span></button></td>
        <td>{dateLabel(row.date)}</td><td>{row.category ? categoryName(ledger, row.category) : '—'}</td>
        <td>{row.attachments.length ? <span className="tag"><FileText size={13} />{number(row.attachments.length)} فایل</span> : row.kind === 'expense' ? <span className="tag warn">فاقد فاکتور</span> : '—'}</td>
        <td className={signed(row) < 0 ? 'amount-out' : 'amount-in'}>{money(signed(row))}</td><td>{money(balances.get(row.id) ?? 0)}</td>
        <td><button className="icon-btn" aria-label={'جزئیات ' + row.title} onClick={() => onEntry(row)}><ArrowLeft size={16} /></button></td></tr>;
    })}</tbody>
  </table></div>;
}
export function Dashboard({ ledger, month, mode, balances, onRegister, onNavigate, onEntry }: {
  ledger: Ledger; month: string; mode: 'setup' | 'locked' | 'open'; balances: Map<string, number>;
  onRegister: (kind?: Kind) => void; onNavigate: (view: 'transactions' | 'reports' | 'invoices') => void; onEntry: (entry: Entry) => void;
}) {
  const summary = useMemo(() => summarize(ledger.entries, month), [ledger, month]);
  const prev = nearbyMonth(month, -1);
  const previous = useMemo(() => summarize(ledger.entries, prev), [ledger, prev]);
  const categories = [...summary.categories].sort((a, b) => b[1] - a[1]);
  const categorySlices = categories.length > 5
    ? [...categories.slice(0, 4), ['__rest', categories.slice(4).reduce((sum, item) => sum + item[1], 0)] as [string, number]]
    : categories;
  let angle = 0;
  const segments = categorySlices.map(([, value], index) => {
    const start = angle;
    angle += value / summary.totals.expense * 100;
    return `${colors[index]} ${start}% ${angle}%`;
  });
  const last = [...summary.rows].reverse().slice(0, 5);
  const locked = mode === 'locked';
  const stats = [
    { title: 'ماندهٔ ابتدای ماه', value: summary.opening, label: 'تومان', icon: History, tone: 'violet' },
    { title: 'تنخواه دریافتی', value: summary.totals.deposit, label: 'تومان', icon: ArrowDownLeft, tone: 'green' },
    { title: 'هزینه‌های ماه', value: summary.totals.expense, label: 'تومان', icon: ArrowUpRight, tone: 'blue' },
    { title: 'تراکنش‌های دوره', value: summary.rows.length, label: 'تراکنش', icon: ListChecks, tone: 'pink' },
  ];
  return <div className="dashboard stack">
    <div className="overview-grid">
      <section className="balance-card" aria-label="موجودی تنخواه">
        <HeroRings />
        <div className="balance-top"><span className="balance-icon"><Wallet size={22} strokeWidth={1.7} /></span><span>موجودی تنخواه</span></div>
        <div className="balance-value"><strong className={summary.closing < 0 ? 'balance-negative' : ''}>{locked ? '••••••' : number(summary.closing)}</strong>{!locked && <span>تومان</span>}</div>
        <div className="balance-meta"><span className="balance-date">{monthLabel(month)}</span><i />{locked ? 'دفتر قفل است' : summary.closing < 0 ? 'موجودی منفی' : ledger.periods[month]?.closed ? 'دورهٔ بسته' : 'ماندهٔ دوره'}</div>
      </section>
      <section className="card quick-card">
        <div className="section-title"><h2>دسترسی سریع</h2><span className="section-icon"><Plus size={19} /></span></div>
        <div className="quick-grid">
          <button className="quick receives" onClick={() => onRegister('deposit')}><span><ArrowDownLeft size={19} /></span><strong>ثبت تنخواه</strong></button>
          <button className="quick spends" onClick={() => onRegister('expense')}><span><ArrowUpRight size={19} /></span><strong>ثبت هزینه</strong></button>
        </div>
        <div className="quick-links">
          <button onClick={() => onNavigate('transactions')}><History size={17} /> تراکنش‌ها <ArrowLeft size={15} /></button>
          <button onClick={() => onNavigate('reports')}><ChartNoAxesCombined size={17} /> گزارش ماهانه <ArrowLeft size={15} /></button>
        </div>
      </section>
    </div>
    <div className="stats-grid">{stats.map(({ title, value, label, icon: Icon, tone }) => <section className="card stat" key={title}>
      <div className="stat-top"><span>{title}</span><span className={'stat-icon ' + tone}><Icon size={19} strokeWidth={1.7} /></span></div>
      <div className="stat-value"><strong>{locked ? '—' : number(value)}</strong><small>{locked ? '' : label}</small></div>
    </section>)}</div>
    <div className="analytics-grid">
      <section className="card chart-card">
        <div className="section-title"><div><h2>روند هزینه‌ها</h2><p>مقایسهٔ هزینهٔ تجمعی دو دوره</p></div><span className="section-icon"><Activity size={19} /></span></div>
        {locked ? <Empty icon={LockKeyhole} title="دفتر قفل است" /> : <Chart rows={summary.expenses} past={previous.expenses} month={month} prev={prev} />}
        <div className="chart-key"><span><i />این ماه</span><span><i />ماه قبل</span></div>
      </section>
      <section className="card category-card">
        <div className="section-title"><div><h2>ترکیب هزینه‌ها</h2><p>سهم دسته‌های هزینه از کل دوره</p></div><span className="section-icon"><ChartNoAxesCombined size={19} /></span></div>
        <div className={'donut-area ' + (segments.length ? 'populated' : '')}>
          <div className="donut" style={segments.length ? { background: 'conic-gradient(' + segments.join(',') + ')' } : {}} role="img" aria-label={locked ? 'دفتر قفل است' : `هزینهٔ کل ${money(summary.totals.expense)}`}>
            <div><strong>{locked ? '—' : number(summary.totals.expense)}</strong><small>تومان</small></div>
          </div>
          {!!segments.length && <ul className="category-key">{categorySlices.map(([id, value], index) => <li key={id}><i style={{ backgroundColor: colors[index] }} /><span>{id === '__rest' ? 'باقی دسته‌ها' : categoryName(ledger, id)}</span><strong>{number(Math.round(value / summary.totals.expense * 100))}٪</strong></li>)}</ul>}
        </div>
        {!segments.length && !locked && <p className="donut-empty">با ثبت هزینه، سهم هر دسته نمایش داده می‌شود.</p>}
      </section>
    </div>
    <section className="card activity-card">
      <div className="section-title"><div><h2>آخرین تراکنش‌ها</h2><button className="under-title" onClick={() => onNavigate('invoices')}><ReceiptText size={15} />{locked ? 'آرشیو فاکتورها' : number(summary.missing.length) + ' هزینهٔ فاقد فاکتور'}</button></div>
        <button className="text-button" onClick={() => onNavigate('transactions')}>مشاهدهٔ همه <ArrowLeft size={17} /></button></div>
      {last.length ? <EntriesTable rows={last} ledger={ledger} balances={balances} onEntry={onEntry} />
        : <Empty icon={locked ? LockKeyhole : History} title={locked ? 'دفتر قفل است' : 'تراکنشی در این دوره ندارید'}
          text={locked ? 'برای مشاهدهٔ داده‌ها قفل را باز کنید.' : 'با ثبت اولین دریافت یا هزینه، تاریخچهٔ مالی شروع می‌شود.'} />}
    </section>
  </div>;
}
