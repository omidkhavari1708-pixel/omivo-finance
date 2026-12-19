const localFontKey = 'omivo-local-font';
const defaultFont = 'OmivoDefault';
const privateFont = 'OmivoPersonal';
const fontLimit = 512 * 1024;
let activeFace: FontFace | undefined;

export const currentFont = () => activeFace ? privateFont : defaultFont;
export const hasLocalFont = () => Boolean(activeFace);

async function loadFace(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length > fontLimit || bytes[0] !== 119 || bytes[1] !== 79 || bytes[2] !== 70 || bytes[3] !== 50) {
    throw new Error('یک فایل WOFF2 معتبر تا ۵۱۲ کیلوبایت انتخاب کنید.');
  }
  return new FontFace(privateFont, bytes, { weight: '100 900' }).load();
}

function applyFace(face: FontFace) {
  if (activeFace) document.fonts.delete(activeFace);
  activeFace = face;
  document.fonts.add(face);
  document.documentElement.dataset.localFont = 'true';
}

export async function chooseLocalFont(file: File) {
  if (file.size > fontLimit) throw new Error('حجم قلم از ۵۱۲ کیلوبایت بیشتر است.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const face = await loadFace(bytes);
  const chunks = [];
  for (let index = 0; index < bytes.length; index += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(index, index + 8192)));
  }
  localStorage.setItem(localFontKey, btoa(chunks.join('')));
  applyFace(face);
}

export async function restoreLocalFont() {
  const saved = localStorage.getItem(localFontKey);
  if (!saved) return;
  const bytes = Uint8Array.from(atob(saved), character => character.charCodeAt(0));
  const face = await loadFace(bytes);
  if (localStorage.getItem(localFontKey) === saved) applyFace(face);
}

export function resetLocalFont() {
  localStorage.removeItem(localFontKey);
  if (activeFace) document.fonts.delete(activeFace);
  activeFace = undefined;
  delete document.documentElement.dataset.localFont;
}
