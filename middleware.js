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
  const msg = message ? `<p class="err" role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>${message}</p>` : '';
  const body = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>관리자 로그인 · 분양 CRM 인사이트 리포트</title><meta name="robots" content="noindex">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>
:root{color-scheme:light dark;--bg:#f4f6fa;--card:#fff;--text:#16203a;--muted:#5b6478;--line:#d5dae4;--blue:#257de0;--a:#0b2550;--b:#1d63c9}
@media (prefers-color-scheme:dark){:root{--bg:#0b0d12;--card:#161a22;--text:#eef1f6;--muted:#9aa3b5;--line:#343b48;--a:#071a38;--b:#154f9f}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--text);font-family:"Pretendard Variable",Pretendard,system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif}
.shell{display:grid;grid-template-columns:1.1fr 1fr;width:min(920px,100%);border-radius:24px;overflow:hidden;background:var(--card);box-shadow:0 2px 6px rgba(16,24,40,.06),0 24px 60px rgba(16,24,40,.14);animation:rise .7s cubic-bezier(.2,.8,.2,1) both}
@keyframes rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
.brand{position:relative;overflow:hidden;padding:44px 40px;color:#fff;background:radial-gradient(120% 140% at 100% 0%,var(--b) 0%,var(--a) 62%);display:flex;flex-direction:column;justify-content:space-between;gap:36px;min-height:460px}
.brand svg.art{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.brand>*{position:relative}
.eyebrow{display:inline-block;margin:0;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22)}
.brand h1{font-size:30px;line-height:1.3;font-weight:800;letter-spacing:-.02em;margin:16px 0 10px}
.brand .lead{margin:0;font-size:15px;line-height:1.6;color:rgba(255,255,255,.82)}
.feats{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.feats li{display:flex;gap:12px;align-items:center;font-size:14px;color:rgba(255,255,255,.9)}
.feats .ic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;flex:none;background:rgba(255,255,255,.14)}
.feats svg,.err svg,.lock svg,.field svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.panel{padding:48px 40px;display:flex;flex-direction:column;justify-content:center}
.lock{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--blue) 14%,transparent);color:var(--blue);margin-bottom:18px}
.lock svg{width:22px;height:22px}
.panel h2{font-size:22px;font-weight:700;margin:0 0 6px;letter-spacing:-.01em}
.panel .sub{margin:0 0 24px;font-size:14px;color:var(--muted);line-height:1.55}
label{font-size:13px;font-weight:600;display:block;margin-bottom:8px}
.field{position:relative}
.field>svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--muted)}
input{width:100%;padding:13px 44px 13px 42px;border:1px solid var(--line);border-radius:12px;font:inherit;font-size:15px;background:transparent;color:var(--text);transition:border-color .2s,box-shadow .2s}
input:focus{outline:none;border-color:var(--blue);box-shadow:0 0 0 4px color-mix(in srgb,var(--blue) 20%,transparent)}
.toggle{position:absolute;right:6px;top:50%;transform:translateY(-50%);border:0;background:none;color:var(--muted);font:inherit;font-size:12px;font-weight:600;padding:8px;cursor:pointer;border-radius:8px}
.toggle:hover,.toggle:focus-visible{color:var(--blue);outline:none}
button[type=submit]{margin-top:18px;width:100%;padding:13px;border:0;border-radius:12px;font:inherit;font-size:15px;font-weight:700;color:#fff;cursor:pointer;background:linear-gradient(135deg,#2f8af0,#1d63c9);box-shadow:0 8px 20px rgba(37,125,224,.3);transition:transform .2s,box-shadow .2s}
button[type=submit]:hover,button[type=submit]:focus-visible{transform:translateY(-1px);box-shadow:0 12px 26px rgba(37,125,224,.4);outline:none}
.err{display:flex;gap:8px;align-items:center;margin:0 0 16px;padding:10px 12px;border-radius:10px;font-size:13px;font-weight:600;color:#c62f30;background:rgba(220,60,61,.1)}
@media (prefers-color-scheme:dark){.err{color:#ff8a8a;background:rgba(255,90,90,.12)}}
.back{display:inline-flex;align-items:center;gap:6px;margin-top:22px;font-size:13px;font-weight:600;color:var(--blue);text-decoration:none}
.back:hover{text-decoration:underline}
.note{margin:22px 0 0;padding-top:18px;border-top:1px solid var(--line);font-size:12px;color:var(--muted);line-height:1.6}
@media (max-width:760px){.shell{grid-template-columns:1fr}.brand{min-height:0;padding:32px 26px;gap:24px}.brand h1{font-size:24px}.feats{display:none}.panel{padding:32px 26px}}
@media (prefers-reduced-motion:reduce){.shell{animation:none}}
</style></head><body>
<div class="shell">
  <section class="brand" aria-label="리포트 소개">
    <svg class="art" viewBox="0 0 600 600" aria-hidden="true" preserveAspectRatio="xMaxYMax slice">
      <defs><linearGradient id="l" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient></defs>
      <path d="M0 520 C100 500 160 440 260 450 S400 360 480 380 S560 320 600 330" fill="none" stroke="url(#l)" stroke-width="2"/>
      <g fill="#fff" opacity=".07"><rect x="420" y="430" width="28" height="170" rx="5"/><rect x="460" y="390" width="28" height="210" rx="5"/><rect x="500" y="340" width="28" height="260" rx="5"/><rect x="540" y="300" width="28" height="300" rx="5"/></g>
    </svg>
    <div>
      <p class="eyebrow">AID 30+ Track 2_3기_1조 과제제출</p>
      <h1>분양 CRM 인사이트 리포트</h1>
      <p class="lead">고객·상담·계약·광고 데이터를 정리하고 분석해, 바로 실행할 수 있는 인사이트를 찾아 제안하기</p>
    </div>
    <ul class="feats">
      <li><span class="ic"><svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg></span>고객 이름·연락처가 포함된 전체 명단</li>
      <li><span class="ic"><svg viewBox="0 0 24 24"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg></span>사람이 확인해야 할 데이터 목록</li>
      <li><span class="ic"><svg viewBox="0 0 24 24"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></span>인사이트별 바로 연락할 고객 명단</li>
    </ul>
  </section>
  <main class="panel">
    <div class="lock"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>
    <h2>관리자 로그인</h2>
    <p class="sub">개인정보가 담긴 페이지입니다. 관리자 비밀번호를 입력하세요.</p>
    ${msg}
    <form method="POST" action="/admin"><input type="hidden" name="next" id="next" value="/admin">
      <label for="pw">비밀번호</label>
      <div class="field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L20 3M17 6l3 3M15 8l2 2"/></svg>
        <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus placeholder="비밀번호 입력">
        <button type="button" class="toggle" id="toggle" aria-controls="pw" aria-pressed="false">보기</button></div>
      <button type="submit">로그인</button>
    </form>
    <a class="back" href="/">← 리포트(대시보드)로 돌아가기</a>
    <p class="note">로그인은 8시간 동안 유지됩니다. 공용 컴퓨터에서는 사용 후 로그아웃해 주세요.</p>
  </main>
</div>
<script>
document.getElementById('next').value = location.pathname.startsWith('/admin') ? location.pathname + location.search + location.hash : '/admin';
var t = document.getElementById('toggle'), p = document.getElementById('pw');
t.addEventListener('click', function () { var show = p.type === 'password'; p.type = show ? 'text' : 'password'; t.textContent = show ? '숨기기' : '보기'; t.setAttribute('aria-pressed', show); p.focus(); });
</script></body></html>`;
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
