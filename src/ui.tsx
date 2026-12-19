import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, FileText, X, type LucideIcon } from 'lucide-react';
import { fromPersian, longDate, monthLabel, monthLength, monthOf, monthStart, nearbyMonth, number, persian, today, yearNumber, type Kind } from './model';

export const kindIcons: Record<Kind, LucideIcon> = { deposit: ArrowDownLeft, expense: ArrowUpRight, refund: ArrowDownLeft, return: ArrowUpRight, adjust: ArrowLeftRight };
export function Mark({ className = '' }: { className?: string }) {
  return <span className={'brand-mark ' + className} aria-hidden="true"><i /><i /><i /></span>;
}
export function Brand() {
  return <div className="brand"><Mark /><span dir="ltr"><strong>OMIVO</strong><small>FINANCE</small></span></div>;
}
export function Dialog({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const panel = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const node = panel.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return <dialog ref={panel} className={'dialog ' + (wide ? 'wide' : '')} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog-inner">
      <header className="dialog-head"><h2 id={titleId}>{title}</h2><button className="icon-btn" type="button" onClick={onClose} aria-label="بستن"><X size={20} /></button></header>
      {children}
    </div>
  </dialog>;
}
export function Empty({ title, text, icon: Icon = FileText, action }: { title: string; text?: string; icon?: LucideIcon; action?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Icon size={22} strokeWidth={1.6} /></span><strong>{title}</strong>{text && <p>{text}</p>}{action}</div>;
}
export function ErrorText({ text }: { text: string }) {
  return text ? <p className="error-text" role="alert"><CircleAlert size={17} />{text}</p> : null;
}
export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  const id = useId();
  return <div className={'field ' + className}><label htmlFor={id}>{label}</label>
    {isValidElement<{ id?: string }>(children) ? cloneElement(children, { id }) : children}</div>;
}
export function PersianDate({ label, value, onChange, allowEmpty = false }: {
  label: string; value: string; onChange: (date: string) => void; allowEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(monthOf(value || today()));
  const current = value ? persian(value)[2] : 0;
  const first = new Date(monthStart(month) + 'T12:00:00Z').getUTCDay();
  const offset = (first + 1) % 7;
  const [year, part] = month.split('-').map(Number);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);
  return <div className="field date-field" ref={box} onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); event.preventDefault(); setOpen(false); } }}>
    <span>{label}</span>
    <button className="date-trigger" type="button" aria-expanded={open} aria-label={label + (value ? '، ' + longDate(value) : '')}
      onClick={() => { setMonth(monthOf(value || today())); setOpen(!open); }}>{value ? longDate(value) + ' ' + yearNumber(persian(value)[0]) : 'انتخاب تاریخ'}<ChevronLeft size={15} /></button>
    {open && <div className="calendar-pop">
      <div className="calendar-head">
        <button type="button" className="icon-btn" aria-label="ماه قبل" onClick={() => setMonth(nearbyMonth(month, -1))}><ChevronRight size={18} /></button>
        <strong>{monthLabel(month)}</strong>
        <button type="button" className="icon-btn" aria-label="ماه بعد" onClick={() => setMonth(nearbyMonth(month, 1))}><ChevronLeft size={18} /></button>
      </div>
      <div className="calendar-grid">
        {['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'].map(day => <small key={day}>{day}</small>)}
        {Array.from({ length: offset }, (_, i) => <span key={'space' + i} />)}
        {Array.from({ length: monthLength(month) }, (_, index) => {
          const day = index + 1;
          const dayDate = fromPersian(year, part, day);
          return <button type="button" className={month === (value && monthOf(value)) && day === current ? 'selected' : ''} key={day}
            onClick={() => { onChange(dayDate); setOpen(false); }}>{number(day)}</button>;
        })}
      </div>
      <div className="calendar-foot"><button className="text-button" type="button" onClick={() => { onChange(today()); setOpen(false); }}>امروز</button>
        {allowEmpty && <button className="text-button" type="button" onClick={() => { onChange(''); setOpen(false); }}>پاک کردن</button>}</div>
    </div>}
  </div>;
}
export function MonthControl({ value, onChange, initial }: { value: string; onChange: (key: string) => void; initial: string }) {
  return <div className="month-control">
    <button type="button" aria-label="دورهٔ قبلی" onClick={() => onChange(nearbyMonth(value, -1))}><ChevronRight size={17} /></button>
    <button className="month-label" type="button" title="بازگشت به ماه جاری" onClick={() => onChange(initial)}>{monthLabel(value)}</button>
    <button type="button" aria-label="دورهٔ بعدی" onClick={() => onChange(nearbyMonth(value, 1))}><ChevronLeft size={17} /></button>
  </div>;
}
export function FormActions({ onClose, busy, children = 'ذخیره' }: { onClose: () => void; busy?: boolean; children?: ReactNode }) {
  return <div className="form-actions"><button className="button secondary" type="button" onClick={onClose} disabled={busy}>انصراف</button>
    <button className="button primary" type="submit" disabled={busy}>{busy ? 'در حال انجام…' : children}</button></div>;
}
