// 관리자 전용 데이터 API (Vercel 서버 함수)
// - middleware.js 가 먼저 로그인 쿠키를 확인하고, 여기서도 한 번 더 확인합니다.
// - 개인정보(이름·전화·이메일)는 공개 키로 읽을 수 없게 막혀 있어, 서버에만 있는 SUPABASE_SECRET_KEY 로 읽습니다.
//   secret 키는 Vercel 환경변수에만 있고 브라우저로 전달되지 않습니다.
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://bjfrbukpbyusczyokltu.supabase.co';

async function sessionToken(password) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode('mission-crm-admin-v1'));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function readCookie(header, name) {
  for (const part of (header || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

async function fetchAll(key, table, query) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}&limit=1000&offset=${offset}`, { headers: { apikey: key } });
    if (!res.ok) throw new Error(`${table}: ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const password = process.env.ADMIN_PASSWORD;
  if (!password || readCookie(req.headers.cookie, 'mcrm_admin') !== await sessionToken(password)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const key = (process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!key) return res.status(503).json({ error: 'SUPABASE_SECRET_KEY 환경변수가 설정되지 않았습니다.' });
  if (!/^sb_secret_[\x21-\x7e]+$/.test(key)) {
    return res.status(503).json({ error: 'SUPABASE_SECRET_KEY 값 형식이 올바르지 않습니다. Supabase API Keys 화면에서 sb_secret_로 시작하는 키를 복사 버튼으로 다시 복사해 붙여넣어 주세요. (한글·공백이 섞이면 안 됩니다)' });
  }
  try {
    const [customers, duplicates, excluded, contracts, futureConsults, consults] = await Promise.all([
      fetchAll(key, 'customers', 'select=*&order=customer_id'),
      fetchAll(key, 'customers_duplicates_removed', 'select=*&order=customer_id'),
      fetchAll(key, 'consultations_excluded', 'select=*&order=consult_id'),
      fetchAll(key, 'contracts', 'select=contract_id,customer_id,unit_id,contract_date,status,sales_rep,quality_flags&order=contract_id'),
      fetchAll(key, 'consultations', 'select=consult_id,customer_id,unit_id,consult_date,channel,outcome&quality_flags=like.*future*&order=consult_date'),
      fetchAll(key, 'consultations', 'select=customer_id,consult_date,outcome&order=consult_id'),
    ]);
    // 고객별 마지막 상담일과 '계약희망' 기록 여부
    const consultSummary = {};
    for (const c of consults) {
      const s = (consultSummary[c.customer_id] ||= { last: null, wish: false });
      if (!s.last || c.consult_date > s.last) s.last = c.consult_date;
      if (c.outcome === '계약희망') s.wish = true;
    }
    res.status(200).json({ customers, duplicates, excluded, contracts, futureConsults, consultSummary, fetchedAt: new Date().toISOString() });
  } catch (e) {
    res.status(502).json({ error: `Supabase 조회 실패 (${e.message})` });
  }
}
