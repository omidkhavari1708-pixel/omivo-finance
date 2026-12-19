const encoder = new TextEncoder();
const cookieName = '__Host-omivo-session';
const imagePattern = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const hex = buffer => [...new Uint8Array(buffer)].map(value => value.toString(16).padStart(2, '0')).join('');
const digest = value => crypto.subtle.digest('SHA-256', encoder.encode(value)).then(hex);
const random = () => crypto.randomUUID() + crypto.randomUUID();
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, key, 256));
}
function equal(a, b) {
  if (a.length !== b.length) return false;
  let different = 0;
  for (let index = 0; index < a.length; index++) different |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return different === 0;
}
const profile = account => ({ username: account.username, name: account.name, department: account.department, role: account.role });
function json(value, status = 200, headers = {}) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
}
function fail(message, status = 400) { return json({ error: message }, status); }
async function body(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('اطلاعات فرم دریافت نشد.');
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2150000) { await reader.cancel(); throw new Error('حجم اطلاعات بیش از حد مجاز است.'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function current(request, db) {
  const token = request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  if (!token || token.length > 100) return null;
  return db.prepare('SELECT a.* FROM sessions s JOIN accounts a ON a.username=s.username WHERE s.token_hash=? AND s.expires>?').bind(await digest(token), Date.now()).first();
}
async function limited(request, db) {
  const address = await digest(request.headers.get('CF-Connecting-IP') || 'unknown');
  const now = Date.now();
  await db.prepare('INSERT INTO login_limits(address,attempts,reset_at) VALUES(?,1,?) ON CONFLICT(address) DO UPDATE SET attempts=CASE WHEN reset_at<=? THEN 1 ELSE attempts+1 END,reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END').bind(address, now + 900000, now, now).run();
  const row = await db.prepare('SELECT attempts FROM login_limits WHERE address=?').bind(address).first();
  return row.attempts > 12;
}
function accountValid(value) {
  return value && /^[a-zA-Z0-9_.-]{3,48}$/.test(value.username) && typeof value.password === 'string' && value.password.length >= 10 && value.password.length <= 128 && typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 100;
}
export async function api(request, env) {
  const url = new URL(request.url);
  const db = env.DB;
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) return fail('درخواست مجاز نیست.', 403);
  if (url.pathname === '/api/status' && request.method === 'GET') {
    const account = await current(request, db);
    const ready = !!await db.prepare('SELECT username FROM accounts LIMIT 1').first();
    return json({ ready, profile: account ? profile(account) : null });
  }
  if (url.pathname === '/api/setup' && request.method === 'POST') {
    if (await limited(request, db)) return fail('چند دقیقه دیگر دوباره تلاش کن.', 429);
    const input = await body(request);
    if (!env.SETUP_CODE || typeof input.code !== 'string' || !equal(await digest(input.code), await digest(env.SETUP_CODE))) return fail('کد راه‌اندازی معتبر نیست.', 403);
    if (await db.prepare('SELECT username FROM accounts LIMIT 1').first()) return fail('دفتر قبلاً راه‌اندازی شده است.', 409);
    if (!accountValid(input.staff) || !accountValid(input.employer) || input.staff.username.toLowerCase() === input.employer.username.toLowerCase()) return fail('دو نام کاربری متفاوت با حروف انگلیسی و گذرواژه‌های حداقل ۱۰ نویسه وارد کن.');
    const statements = [];
    for (const role of ['staff', 'employer']) {
      const account = input[role];
      const salt = random();
      statements.push(db.prepare('INSERT INTO accounts(username,role,salt,password_hash,name,department) VALUES(?,?,?,?,?,?)').bind(account.username.toLowerCase(), role, salt, await passwordHash(account.password, salt), account.name.trim(), String(account.department || 'کارگاه').slice(0,100)));
    }
    await db.batch(statements);
    return json({ ok: true });
  }
  if (url.pathname === '/api/login' && request.method === 'POST') {
    if (await limited(request, db)) return fail('تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره تلاش کن.', 429);
    const input = await body(request);
    if (typeof input.username !== 'string' || typeof input.password !== 'string' || input.password.length > 128) return fail('نام کاربری یا گذرواژه درست نیست.', 401);
    const account = await db.prepare('SELECT * FROM accounts WHERE username=?').bind(input.username.toLowerCase().trim()).first();
    const hashed = await passwordHash(input.password, account?.salt || 'omivo-invalid-account-salt');
    if (!account || !equal(hashed, account.password_hash) || account.role !== input.role) return fail('نام کاربری، گذرواژه یا نوع ورود درست نیست.', 401);
    const token = random();
    const age = input.remember === true ? 30 * 86400 : 12 * 3600;
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE expires<=?').bind(Date.now()),
      db.prepare('INSERT INTO sessions(token_hash,username,expires) VALUES(?,?,?)').bind(await digest(token), account.username, Date.now() + age * 1000),
    ]);
    return json({ profile: profile(account) }, 200, { 'Set-Cookie': `${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict${input.remember === true ? '; Max-Age=' + age : ''}` });
  }
  const account = await current(request, db);
  if (!account) return fail('ابتدا وارد دفتر شو.', 401);
  if (url.pathname === '/api/logout' && request.method === 'POST') {
    const token = request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (token) await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookieName + '=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
  }
  if (url.pathname === '/api/entries' && request.method === 'GET') {
    const cursor = Number(url.searchParams.get('after') || 0);
    if (!Number.isSafeInteger(cursor) || cursor < 0) return fail('صفحه معتبر نیست.');
    const { results } = await db.prepare("SELECT t.id,t.author,t.kind,t.amount,t.occurred_on,t.purpose,t.merchant,t.receipt IS NOT NULL AS has_receipt,a.name,a.department FROM transactions t JOIN accounts a ON a.username=t.author WHERE t.id>? AND (?='employer' OR t.author=?) ORDER BY t.id LIMIT 500").bind(cursor, account.role, account.username).all();
    return json({ rows: results });
  }
  if (url.pathname === '/api/entries' && request.method === 'POST') {
    if (account.role !== 'staff') return fail('ثبت تراکنش برای حساب کارکنان فعال است.', 403);
    const input = await body(request);
    if (!['deposit','expense','refund','return'].includes(input.kind) || !Number.isSafeInteger(input.amount) || input.amount < 1 || input.amount > 999999999999 || !/^\d{4}-\d{2}-\d{2}$/.test(input.occurred_on) || new Date(input.occurred_on).toISOString().slice(0,10) !== input.occurred_on || typeof input.purpose !== 'string' || !input.purpose.trim() || input.purpose.length > 240 || typeof input.merchant !== 'string' || !input.merchant.trim() || input.merchant.length > 160 || !/^[a-f0-9-]{36}$/.test(input.client_id)) return fail('اطلاعات تراکنش معتبر نیست.');
    if (input.receipt != null && (typeof input.receipt !== 'string' || input.receipt.length > 2100000 || !imagePattern.test(input.receipt))) return fail('عکس فاکتور معتبر نیست.');
    await db.prepare('INSERT INTO transactions(client_id,author,kind,amount,occurred_on,purpose,merchant,receipt) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(client_id) DO NOTHING').bind(input.client_id, account.username, input.kind, input.amount, input.occurred_on, input.purpose.trim(), input.merchant.trim(), input.receipt || null).run();
    return json({ ok: true });
  }
  const receipt = /^\/api\/receipts\/(\d+)$/.exec(url.pathname);
  if (receipt && request.method === 'GET') {
    const row = await db.prepare("SELECT receipt FROM transactions WHERE id=? AND (?='employer' OR author=?)").bind(Number(receipt[1]), account.role, account.username).first();
    if (!row?.receipt) return fail('فاکتور پیدا نشد.', 404);
    return json({ receipt: row.receipt });
  }
  return fail('صفحه پیدا نشد.', 404);
}
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      try { return await api(request, env); }
      catch { return fail('عملیات کامل نشد. اتصال را بررسی کن و دوباره تلاش کن.', 500); }
    }
    return env.ASSETS.fetch(request);
  },
};
