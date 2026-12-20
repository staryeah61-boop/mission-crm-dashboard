// Vercel Routing Middleware — /admin 과 관리자 API를 비밀번호로 잠급니다.
// 비밀번호는 코드에 없고 Vercel 환경변수 ADMIN_PASSWORD 에만 있습니다.
// 로그인에 성공하면 비밀번호로 만든 서명(HMAC) 쿠키를 8시간 동안 발급합니다.
export const config = { matcher: ['/admin', '/admin/:path*', '/api/admin-data'] };

const COOKIE = 'mcrm_admin';
const MAX_AGE = 60 * 60 * 8;

async function sessionToken(password) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode('mission-crm-admin-v1'));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function readCookie(header, name) {
  for (const part of (header || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
// 로그인 후 돌아갈 주소: /admin 아래 경로만 허용 (다른 사이트로 보내는 것 방지)
function safeNext(v) {
  v = String(v || '').replace(/[^\x20-\x7e]/g, c => encodeURIComponent(c)); // 한글 등은 주소용으로 인코딩
  return /^\/admin(?:[/?#]|$)/.test(v) && !v.startsWith('//') && !v.includes('..') && !/[\r\n\\]/.test(v) ? v : '/admin';
}
function loginPage(message, status) {
  const msg = message ? `<p class="err" role="alert">${message}</p>` : '';
  const body = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>관리자 로그인 · Mission CRM</title><meta name="robots" content="noindex">
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f9f9f9;color:#191919;font-family:system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif}
@media (prefers-color-scheme:dark){body{background:#0b0b0b;color:#efefef}.card{background:#191919!important;border-color:rgba(255,255,255,.1)!important}input{background:#0b0b0b!important;color:#efefef!important;border-color:#474747!important}.sub{color:#9c9c9c!important}}
.card{background:#fff;border:1px solid rgba(11,11,11,.1);border-radius:12px;padding:28px;width:min(360px,90vw)}
h1{font-size:20px;margin:0 0 4px}.sub{color:#666;font-size:13px;margin:0 0 20px}
label{font-size:13px;font-weight:600;display:block;margin-bottom:6px}
input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #c2c2c2;border-radius:8px;font-size:15px;background:#fff;color:#191919}
button{margin-top:14px;width:100%;padding:10px;border:0;border-radius:8px;background:#257de0;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
.err{color:#dc3c3d;font-size:13px;margin:0 0 12px}a{color:#257de0;font-size:13px}
</style></head><body><main class="card">
<h1>Mission CRM 관리자</h1><p class="sub">관리자 비밀번호를 입력하세요.</p>${msg}
<form method="POST" action="/admin"><input type="hidden" name="next" id="next" value="/admin"><label for="pw">비밀번호</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
<button type="submit">로그인</button></form>
<p style="margin:16px 0 0"><a href="/">← 대시보드로</a></p></main>
<script>document.getElementById('next').value = location.pathname.startsWith('/admin') ? location.pathname + location.search + location.hash : '/admin';</script></body></html>`;
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const isApi = url.pathname.startsWith('/api/');
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    return isApi
      ? Response.json({ error: 'ADMIN_PASSWORD not configured' }, { status: 503 })
      : loginPage('관리자 비밀번호가 아직 설정되지 않았습니다. (Vercel 환경변수 ADMIN_PASSWORD)', 503);
  }
  const expected = await sessionToken(password);

  // 로그아웃
  if (url.pathname === '/admin' && url.searchParams.has('logout')) {
    return new Response(null, { status: 303, headers: { Location: '/admin', 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` } });
  }
  // 로그인 폼 제출
  if (url.pathname === '/admin' && request.method === 'POST') {
    const form = await request.formData().catch(() => null);
    const given = String((form && form.get('password')) || '');
    if (given && safeEqual(await sessionToken(given), expected)) {
      return new Response(null, { status: 303, headers: { Location: safeNext(form.get('next')), 'Set-Cookie': `${COOKIE}=${expected}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}` } });
    }
    return loginPage('비밀번호가 맞지 않습니다.', 401);
  }
  // 이미 로그인됨 → 원래 요청 그대로 진행
  if (safeEqual(readCookie(request.headers.get('cookie'), COOKIE), expected)) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }
  return isApi ? Response.json({ error: 'unauthorized' }, { status: 401 }) : loginPage('', 401);
}
