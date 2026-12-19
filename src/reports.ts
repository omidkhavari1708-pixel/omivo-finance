import { balances, categoryName, dateLabel, kinds, monthLabel, money, number, signed, summarize, today, type Attachment, type Ledger } from './model';
import { download } from './vault';
import { currentFont } from './font';

export const reportRows = (ledger: Ledger, month: string) => {
  const running = balances(ledger.entries).byId;
  return summarize(ledger.entries, month).rows.map(entry => [
    dateLabel(entry.date), kinds[entry.kind], entry.title, categoryName(ledger, entry.category),
    signed(entry), running.get(entry.id) ?? 0,
    entry.attachments.map(file => file.name).join('، '),
  ]);
};
export const transactionHeaders = ['تاریخ', 'نوع', 'عنوان', 'دسته', 'مبلغ (تومان)', 'مانده (تومان)', 'پیوست‌ها'];
export function summaryRows(ledger: Ledger, month: string): (number | string)[][] {
  const summary = summarize(ledger.entries, month);
  return [
    ['واحد', ledger.settings.unit], ['مسئول', ledger.settings.name], ['برند', ledger.settings.brand],
    ['دوره', monthLabel(month)], ['تاریخ تهیه', dateLabel(today())],
    ['ماندهٔ ابتدا', summary.opening], ['تنخواه دریافتی', summary.totals.deposit],
    ['مجموع هزینه‌ها', summary.totals.expense], ['برگشت وجه', summary.totals.refund],
    ['تنخواه بازگردانده‌شده', summary.totals.return], ['اصلاح حساب', summary.totals.adjust],
    ['ماندهٔ پایان', summary.closing], ['تعداد خریدها', summary.expenses.length],
    ['تعداد فاکتورها', summary.invoices], ['هزینه‌های فاقد فاکتور', summary.missing.length],
  ];
}
function csvCell(value: number | string) {
  if (typeof value === 'number') return String(value);
  // Spreadsheet applications can interpret a user-entered title as a formula.
  const text = /^[\s]*[=+\-@＝＋−＠\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}
async function createXlsx(ledger: Ledger, month: string) {
  const { spreadsheet } = await import('./xlsx');
  return spreadsheet([
    { name: 'خلاصه', widths: [31, 31], rows: [...summaryRows(ledger, month), ['محل امضا', '']] },
    { name: 'تراکنش‌ها', widths: [22, 24, 35, 25, 20, 20, 44], header: true,
      rows: [transactionHeaders, ...reportRows(ledger, month)] },
    { name: 'دسته‌ها', widths: [30, 25], header: true,
      rows: [['دسته', 'مبلغ (تومان)'], ...[...summarize(ledger.entries, month).categories].map(([id, value]) => [categoryName(ledger, id), value])] },
  ]);
}
const toImage = async (blob: Blob) => {
  const image = new Image();
  const source = URL.createObjectURL(blob);
  try { image.src = source; await image.decode(); return image; }
  finally { URL.revokeObjectURL(source); }
};
async function createPdf(ledger: Ledger, month: string, attachments: Attachment[], read: ReadFile) {
  const [{ jsPDF }, { PDFDocument, PDFName }] = await Promise.all([import('jspdf'), import('pdf-lib')]);
  const font = currentFont();
  await document.fonts.load(`600 18px ${font}`);
  const pdf = new jsPDF({ compress: true, unit: 'mm', format: 'a4' });
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('ساخت PDF در این مرورگر ممکن نیست.');
  const left = 70, right = 1170;
  const text = (value: string, x: number, y: number, size = 23, color = '#3a3550', align: CanvasTextAlign = 'right', max = 1100, weight = 500) => {
    context.textAlign = align;
    context.direction = 'rtl';
    context.fillStyle = color;
    context.font = `${weight} ${size}px ${font}, sans-serif`;
    let shown = value;
    if (context.measureText(shown).width > max) {
      const glyphs = Array.from(value);
      while (glyphs.length && context.measureText(glyphs.join('') + '…').width > max) glyphs.pop();
      shown = glyphs.join('') + '…';
    }
    context.fillText(shown, x, y);
  };
  const rect = (x: number, y: number, w: number, h: number, color: string) => { context.fillStyle = color; context.fillRect(x, y, w, h); };
  let pages = 0;
  function flush() {
    text(`صفحهٔ ${number(pages + 1)}`, left, 1690, 20, '#736982', 'left');
    text('محل امضا  ........................................', right, 1690, 22);
    if (pages++) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 210, 297);
  }
  function page(title: string) {
    rect(0, 0, 1240, 1754, '#ffffff');
    rect(left, 70, right - left, 130, '#f3edff');
    text(title, right - 28, 126, 40, '#2b1d50', 'right', 970, 750);
    text(`${monthLabel(month)} · ${ledger.settings.unit}`, right - 28, 169, 22, '#534470');
  }
  page('گزارش مالی ' + ledger.settings.brand);
  if (ledger.settings.logo) {
    const logo = await toImage(await read(ledger.settings.logo));
    const scale = Math.min(115 / logo.naturalWidth, 74 / logo.naturalHeight);
    context.drawImage(logo, left + 22, 98, logo.naturalWidth * scale, logo.naturalHeight * scale);
  }
  let y = 247;
  const lines = summaryRows(ledger, month);
  for (let index = 0; index < lines.length; index += 2) {
    lines.slice(index, index + 2).forEach(([label, value], col) => {
      const x = right - col * 565;
      const formatted = typeof value === 'number' ? (index >= 12 ? number(value) : money(value)) : value || '—';
      text(String(label), x, y, 22, '#5e537b', 'right', 222);
      text(formatted, x - 230, y, 22, '#20192c', 'right', 295, 650);
    });
    y += 46;
  }
  y += 22;
  const positions = [1170, 940, 755, 485, 295, 156];
  const widths = [212, 171, 254, 172, 125, 102];
  function heading() {
    rect(left, y - 28, right - left, 46, '#eee9fa');
    ['تاریخ', 'نوع', 'عنوان', 'دسته', 'مبلغ', 'مانده'].forEach((label, index) =>
      text(label, positions[index] - 8, y + 4, 20, '#332650', 'right', widths[index], 750));
    y += 47;
  }
  heading();
  for (const [index, row] of reportRows(ledger, month).entries()) {
    if (y > 1585) { flush(); page('تراکنش‌های دوره'); y = 253; heading(); }
    if (index % 2 === 0) rect(left, y - 22, right - left, 37, '#f8f6fc');
    row.slice(0, 6).forEach((value, col) => text(typeof value === 'number' ? number(value) : value,
      positions[col] - 8, y + 1, col > 3 ? 17 : 19, '#372f47', 'right', widths[col]));
    y += 38;
  }
  y += 30;
  if (y > 1570) { flush(); page('تفکیک هزینه‌ها'); y = 254; }
  text('تفکیک هزینه‌ها بر اساس دسته', right, y, 25, '#271d40', 'right', 1100, 750);
  y += 40;
  for (const [id, value] of summarize(ledger.entries, month).categories) {
    if (y > 1585) { flush(); page('تفکیک هزینه‌ها'); y = 254; }
    text(categoryName(ledger, id), right, y);
    text(money(value), right - 530, y);
    y += 39;
  }
  flush();
  if (!attachments.length) return pdf.output('blob');
  const merged = await PDFDocument.load(pdf.output('arraybuffer'));
  for (const file of attachments) {
    const blob = await read(file);
    if (file.mime === 'application/pdf') {
      let original;
      try { original = await PDFDocument.load(await blob.arrayBuffer()); }
      catch { throw new Error(`فاکتور «${file.name}» برای افزودن به PDF قابل خواندن نیست.`); }
      for (const copy of await merged.copyPages(original, original.getPageIndices())) {
        copy.node.delete(PDFName.of('Annots'));
        copy.node.delete(PDFName.of('AA'));
        merged.addPage(copy);
      }
    } else {
      const img = await toImage(blob);
      const flatten = document.createElement('canvas');
      const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      flatten.width = Math.max(1, img.naturalWidth * scale);
      flatten.height = Math.max(1, img.naturalHeight * scale);
      const ctx = flatten.getContext('2d');
      if (!ctx) throw new Error('ساخت صفحهٔ پیوست ممکن نیست.');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, flatten.width, flatten.height);
      ctx.drawImage(img, 0, 0, flatten.width, flatten.height);
      const picture = await merged.embedJpg(flatten.toDataURL('image/jpeg', .88));
      const target = merged.addPage([595.28, 841.89]);
      const ratio = Math.min(535 / picture.width, 775 / picture.height);
      target.drawImage(picture, { x: (595.28 - picture.width * ratio) / 2, y: (841.89 - picture.height * ratio) / 2,
        width: picture.width * ratio, height: picture.height * ratio });
    }
  }
  return new Blob([new Uint8Array(await merged.save())], { type: 'application/pdf' });
}
export type ReadFile = (file: Attachment) => Promise<Blob>;
export async function exportReport(format: 'csv' | 'xlsx' | 'pdf', ledger: Ledger, month: string, include: boolean, read: ReadFile, isActive: () => boolean) {
  const attachments = include ? summarize(ledger.entries, month).rows.flatMap(row => row.attachments) : [];
  const name = 'omivo-' + month;
  const send = (file: Blob, filename: string) => {
    if (!isActive()) throw new Error('دفتر قفل شد.');
    download(file, filename);
  };
  if (format === 'pdf') {
    send(await createPdf(ledger, month, attachments, read), name + '.pdf');
    return;
  }
  const blob = format === 'xlsx' ? await createXlsx(ledger, month) : new Blob(['\ufeff' +
    [...summaryRows(ledger, month), ['محل امضا', ''], [], transactionHeaders, ...reportRows(ledger, month), [], ['دسته', 'مبلغ (تومان)'],
      ...[...summarize(ledger.entries, month).categories].map(([id, value]) => [categoryName(ledger, id), value])]
      .map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  if (!attachments.length) { send(blob, name + '.' + format); return; }
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = { [name + '.' + format]: new Uint8Array(await blob.arrayBuffer()) };
  for (const [index, file] of attachments.entries()) {
    files['invoices/' + (index + 1) + '-' + file.name.replace(/[^\p{L}\p{N}_. -]/gu, '_')] = new Uint8Array(await (await read(file)).arrayBuffer());
  }
  send(new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: 'application/zip' }), name + '.zip');
}
export async function printAttachments(files: Attachment[], read: ReadFile) {
  const urls: string[] = [];
  try {
    for (const file of files) {
      const blob = await read(file);
      if (file.mime !== 'application/pdf') {
        urls.push(URL.createObjectURL(blob));
        continue;
      }
      const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
      GlobalWorkerOptions.workerSrc = worker.default;
      const task = getDocument({ data: await blob.arrayBuffer(), useSystemFonts: true });
      try {
        const documentPdf = await task.promise;
        for (let num = 1; num <= documentPdf.numPages; num++) {
          const page = await documentPdf.getPage(num);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1.5, 1200 / base.width) });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          const picture = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('آماده‌سازی پیوست برای چاپ ممکن نیست.')), 'image/jpeg', .88));
          urls.push(URL.createObjectURL(picture));
        }
      } finally { await task.destroy(); }
    }
    await Promise.all(urls.map(url => {
      const image = new Image();
      image.src = url;
      return image.decode();
    }));
    return urls;
  } catch {
    urls.forEach(url => URL.revokeObjectURL(url));
    throw new Error('آماده‌سازی یکی از فاکتورها برای چاپ ممکن نیست.');
  }
}
