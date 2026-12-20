// Mission CRM 대시보드 — Supabase REST에서 데이터를 읽어 지표·차트·인사이트를 그립니다. (외부 라이브러리 없음)
(function () {
  'use strict';
  const CFG = window.DASHBOARD_CONFIG;
  const NS = 'http://www.w3.org/2000/svg';
  const $ = id => document.getElementById(id);

  // ---------- 데이터 불러오기 ----------
  async function fetchAll(table, select) {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const url = `${CFG.supabaseUrl}/rest/v1/${table}?select=${encodeURIComponent(select)}&limit=1000&offset=${offset}`;
      const res = await fetch(url, { headers: { apikey: CFG.supabaseKey, Authorization: `Bearer ${CFG.supabaseKey}` } });
      if (!res.ok) throw new Error(`${table} 불러오기 실패 (${res.status})`);
      const page = await res.json();
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  }

  // ---------- 관리자 페이지 링크 (개인정보는 /admin에서만, 로그인 필요) ----------
  const adminUrl = (params, section) => {
    const q = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v)).toString();
    return `/admin${q ? `?${q}` : ''}#${section}`;
  };
  function adminLink(href, label) {
    const a = document.createElement('a'); a.className = 'admin-link'; a.href = href;
    a.textContent = `${label} (관리자 로그인) →`;
    return a;
  }

  // ---------- 포맷 ----------
  const fmtInt = n => Math.round(n).toLocaleString('ko-KR');
  const fmtPct = (n, d = 1) => `${(n * 100).toFixed(d)}%`;
  const fmtWon = man => `${fmtInt(Math.round(man * 10000 / 100) * 100)}원`; // 만원 → 원(100원 단위)
  const fmtEok = man => `${(man / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억원`;
  const groupBy = (rows, key) => rows.reduce((m, r) => { const k = typeof key === 'function' ? key(r) : r[key]; (m[k] ||= []).push(r); return m; }, {});

  // ---------- 통계: 두 비율 차이 검정(z-test, 양측) ----------
  function pValue(a, n, b, m) {
    const p = (a + b) / (n + m), se = Math.sqrt(p * (1 - p) * (1 / n + 1 / m));
    if (!se) return 1;
    const z = Math.abs(a / n - b / m) / se, t = 1 / (1 + 0.2316419 * z);
    const d = 0.3989423 * Math.exp(-z * z / 2);
    return 2 * d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  }
  const fmtP = p => p < 0.001 ? 'p<0.001' : `p=${p.toFixed(2)}`;

  // ---------- 지표 계산 ----------
  function compute({ customers, consultations, contracts, units, ads }) {
    const unitType = Object.fromEntries(units.map(u => [u.unit_id, u.type]));
    const valid = contracts.filter(c => c.status !== '해지');
    const contractedCust = new Set(valid.map(c => c.customer_id));
    const conv = contractedCust.size / customers.length;
    const done = contracts.filter(c => c.status === '완료');
    const doneAmount = done.reduce((s, c) => s + (c.price_10k_krw || 0), 0);
    const cancelRate = contracts.filter(c => c.status === '해지').length / contracts.length;
    const sold = units.filter(u => u.status === '계약완료').length;
    const adSpend = ads.reduce((s, a) => s + a.spend_10k_krw, 0);
    const adLeads = ads.reduce((s, a) => s + a.leads, 0);

    const segment = key => Object.entries(groupBy(customers, key)).map(([k, rs]) => {
      const c = rs.filter(r => contractedCust.has(r.customer_id)).length;
      return { label: k, n: rs.length, contracted: c, rate: c / rs.length };
    }).sort((a, b) => b.rate - a.rate);

    const months = [...new Set([...consultations.map(c => c.consult_date.slice(0, 7)), ...contracts.map(c => c.contract_date.slice(0, 7))])].sort();
    const consByM = groupBy(consultations, c => c.consult_date.slice(0, 7));
    const contByM = groupBy(contracts, c => c.contract_date.slice(0, 7));
    const monthly = months.map(m => ({ month: m, cons: (consByM[m] || []).length, cont: (contByM[m] || []).length }));

    // 광고 채널별 CPL: 첫 6개월 vs 마지막 6개월
    const adMonths = [...new Set(ads.map(a => a.month))].sort();
    const first6 = new Set(adMonths.slice(0, 6)), last6 = new Set(adMonths.slice(-6));
    const cplOf = rs => rs.reduce((s, a) => s + a.spend_10k_krw, 0) / rs.reduce((s, a) => s + a.leads, 0);
    const cpl = Object.entries(groupBy(ads, 'channel')).map(([ch, rs]) => ({
      label: ch, first: cplOf(rs.filter(a => first6.has(a.month))), last: cplOf(rs.filter(a => last6.has(a.month))),
      lastSpend: rs.filter(a => last6.has(a.month)).reduce((s, a) => s + a.spend_10k_krw, 0),
      spend: rs.reduce((s, a) => s + a.spend_10k_krw, 0), leads: rs.reduce((s, a) => s + a.leads, 0),
    })).map(r => ({ ...r, change: r.last / r.first - 1 })).sort((a, b) => b.change - a.change);
    const adPeriod = { first: `${adMonths[0]}~${adMonths[5]}`, last: `${adMonths[adMonths.length - 6]}~${adMonths[adMonths.length - 1]}` };

    const interest = groupBy(customers, 'interest_type');
    const validUnits = new Set(contracts.filter(c => c.status !== '해지').map(c => c.unit_id));
    const types = Object.entries(groupBy(units, 'type')).map(([t, us]) => {
      const s = us.filter(u => u.status === '계약완료').length;
      const withValid = us.filter(u => validUnits.has(u.unit_id)).length;
      const area = us.reduce((a, u) => a + u.area_m2, 0), price = us.reduce((a, u) => a + u.price_10k_krw, 0);
      return { label: t, n: us.length, sold: s, rate: s / us.length, withValid, validRate: withValid / us.length, interest: (interest[t] || []).length, perM2: price / area };
    }).sort((a, b) => b.rate - a.rate);

    const reps = Object.entries(groupBy(contracts, 'sales_rep')).map(([r, cs]) => {
      const d = cs.filter(c => c.status === '완료');
      return { label: r, n: cs.length, done: d.length, doing: cs.filter(c => c.status === '진행중').length,
        cancel: cs.filter(c => c.status === '해지').length, amount: d.reduce((s, c) => s + (c.price_10k_krw || 0), 0) };
    }).map(r => ({ ...r, cancelRate: r.cancel / r.n })).sort((a, b) => b.cancelRate - a.cancelRate);

    // 매물 마스터 상태 vs 계약 데이터 대조
    const validByUnit = groupBy(contracts.filter(c => c.status !== '해지'), 'unit_id');
    const recon = {
      notSoldButContract: units.filter(u => u.status !== '계약완료' && validUnits.has(u.unit_id)).length,
      soldNoContract: units.filter(u => u.status === '계약완료' && !validUnits.has(u.unit_id)).length,
      multiUnits: Object.values(validByUnit).filter(cs => cs.length > 1).length,
      multiContracts: Object.values(validByUnit).filter(cs => cs.length > 1).reduce((a, cs) => a + cs.length, 0),
      contractRate: validUnits.size / units.length,
    };
    // 상담 결과 '계약희망'이 한 번이라도 있었던 고객
    const wished = new Set(consultations.filter(c => c.outcome === '계약희망').map(c => c.customer_id));
    const priced = valid.filter(c => c.price_10k_krw);
    const avgPrice = priced.reduce((a, c) => a + c.price_10k_krw, 0) / priced.length;

    return { unitType, recon, wished, avgPrice, customers, consultations, contracts, units, valid, contractedCust, conv, doneAmount, done, cancelRate, sold,
      adSpend, adLeads, lead: segment('lead_source'), grade: segment('grade'), monthly, cpl, adPeriod, types, reps };
  }

  // ---------- 툴팁 ----------
  const tip = $('tooltip');
  function showTip(evt, title, rows, extra) {
    tip.replaceChildren();
    const t = document.createElement('div'); t.className = 't-title'; t.textContent = title; tip.append(t);
    for (const r of rows) {
      const row = document.createElement('div'); row.className = 't-row';
      if (r.color) { const k = document.createElement('span'); k.className = 't-key'; k.style.background = r.color; row.append(k); }
      const v = document.createElement('span'); v.className = 't-val'; v.textContent = r.value;
      const n = document.createElement('span'); n.className = 't-name'; n.textContent = r.name || '';
      row.append(v, n); tip.append(row);
    }
    for (const e of extra || []) { const x = document.createElement('div'); x.className = 't-extra'; x.textContent = e; tip.append(x); }
    tip.hidden = false;
    let x, y;
    if (evt.clientX !== undefined && evt.type !== 'focus') { x = evt.clientX; y = evt.clientY; }
    else { const b = evt.target.getBoundingClientRect(); x = b.right; y = b.top + b.height / 2; }
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = `${Math.min(x + 14, window.innerWidth - w - 8)}px`;
    tip.style.top = `${Math.max(8, Math.min(y - h / 2, window.innerHeight - h - 8))}px`;
  }
  const hideTip = () => { tip.hidden = true; };
  const cssVar = name => getComputedStyle(document.querySelector('.viz-root')).getPropertyValue(name).trim();

  // ---------- SVG 헬퍼 ----------
  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    if (parent) parent.append(n);
    return n;
  }
  function text(parent, x, y, str, attrs) { const t = el('text', { x, y, ...attrs }, parent); t.textContent = str; return t; }
  // 가로 막대: 오른쪽(데이터 끝)만 4px 둥글게, 기준선 쪽은 직각
  function hBarPath(x, y, w, h, r = 4) {
    r = Math.min(r, w, h / 2);
    if (w <= 0) return '';
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }
  function niceMax(v) { const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }

  // 가로 막대 차트 (계열 1~2개)
  function hBarChart(container, { rows, series, max, ref, fmt, labelW = 104, tipFn, onClick }) {
    container.replaceChildren();
    const W = Math.max(container.clientWidth, 280);
    const barH = series.length === 1 ? 20 : 12, inner = series.length === 1 ? 0 : 2, rowGap = 14;
    const rowH = barH * series.length + inner * (series.length - 1);
    const top = ref ? 22 : 6, valueW = 64;
    const H = top + rows.length * (rowH + rowGap) - rowGap + 8;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' }, container);
    const x0 = labelW, plotW = W - labelW - valueW;
    const sx = v => x0 + (v / max) * plotW;
    el('line', { x1: x0, x2: x0, y1: top - 4, y2: H - 4, class: 'base-line' }, svg);
    rows.forEach((r, i) => {
      const y = top + i * (rowH + rowGap);
      const g = el('g', { class: 'bar-group' }, svg);
      text(g, x0 - 10, y + rowH / 2 + 4, r.label, { 'text-anchor': 'end', class: 'label-primary' });
      series.forEach((s, j) => {
        const v = s.value(r), by = y + j * (barH + inner);
        el('path', { d: hBarPath(x0, by, sx(v) - x0, barH), class: `mark-${j + 1}` }, g);
        text(g, sx(v) + 6, by + barH / 2 + 4, fmt(v), { class: series.length === 1 ? 'value' : 'value' });
      });
      const hit = el('rect', { x: 0, y: y - rowGap / 2, width: W, height: rowH + rowGap, class: onClick ? 'hit clickable' : 'hit', tabindex: 0,
        role: onClick ? 'link' : 'img',
        'aria-label': `${r.label}: ${series.map(s => `${s.name} ${fmt(s.value(r))}`).join(', ')}${onClick ? '. 누르면 고객 명단(관리자)' : ''}` }, g);
      if (onClick) {
        hit.addEventListener('click', () => onClick(r));
        hit.addEventListener('keydown', e => { if (e.key === 'Enter') onClick(r); });
      }
      const on = e => { const t = tipFn(r); showTip(e, t.title, t.rows, t.extra); };
      hit.addEventListener('pointermove', on); hit.addEventListener('focus', on);
      hit.addEventListener('pointerleave', hideTip); hit.addEventListener('blur', hideTip);
    });
    if (ref) {
      // 기준선은 막대 위·숫자 아래에 오도록, 막대 그룹 다음이 아니라 숫자보다 먼저 그린다
      const rx = sx(ref.value);
      const line = el('line', { x1: rx, x2: rx, y1: top - 6, y2: H - 4, class: 'ref-line' });
      const firstValue = svg.querySelector('.value');
      svg.insertBefore(line, firstValue ? firstValue.parentNode : null);
      svg.querySelectorAll('.value').forEach(v => svg.append(v)); // 숫자를 맨 위로 (글자는 pointer-events 없음)
      text(svg, rx, top - 10, `${ref.label} ${fmt(ref.value)}`, { 'text-anchor': rx > W - 120 ? 'end' : 'middle', class: 'ref-label' });
    }
  }

  // 선 차트 (계열 1개) + 십자선 툴팁
  function lineChart(container, { points, name, fmtTick }) {
    container.replaceChildren();
    const W = Math.max(container.clientWidth, 260), H = 200;
    const m = { l: 34, r: 28, t: 12, b: 28 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${name} 월별 추이` }, container);
    const max = niceMax(Math.max(...points.map(p => p.v)) * 1.1);
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const sx = i => m.l + (i / (points.length - 1)) * pw, sy = v => m.t + ph - (v / max) * ph;
    for (let k = 0; k <= 4; k++) {
      const v = (max / 4) * k, y = sy(v);
      el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: k === 0 ? 'base-line' : 'grid-line' }, svg);
      text(svg, m.l - 6, y + 4, fmtTick(v), { 'text-anchor': 'end', class: 'tick' });
    }
    points.forEach((p, i) => { if (p.label.endsWith('-01')) text(svg, sx(i), H - 8, p.label.slice(0, 4), { 'text-anchor': 'start', class: 'tick' }); });
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(i)},${sy(p.v)}`).join('');
    el('path', { d: `${d}L${sx(points.length - 1)},${sy(0)}L${sx(0)},${sy(0)}Z`, class: 'area-1' }, svg);
    el('path', { d, class: 'line-1' }, svg);
    const last = points[points.length - 1];
    el('circle', { cx: sx(points.length - 1), cy: sy(last.v), r: 4, class: 'dot-1' }, svg);
    const cross = el('line', { y1: m.t, y2: m.t + ph, class: 'crosshair', visibility: 'hidden' }, svg);
    const dot = el('circle', { r: 4, class: 'dot-1', visibility: 'hidden' }, svg);
    const hit = el('rect', { x: m.l, y: m.t, width: pw, height: ph, class: 'hit', tabindex: 0, 'aria-label': `${name} 차트. 좌우 화살표로 월 이동` }, svg);
    let idx = points.length - 1;
    const show = (i, evt) => {
      idx = i; const p = points[i];
      cross.setAttribute('x1', sx(i)); cross.setAttribute('x2', sx(i)); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', sx(i)); dot.setAttribute('cy', sy(p.v)); dot.setAttribute('visibility', 'visible');
      showTip(evt, p.label, [{ value: `${fmtInt(p.v)}건`, name, color: cssVar('--series-1') }]);
    };
    hit.addEventListener('pointermove', e => {
      const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) * (W / b.width);
      show(Math.max(0, Math.min(points.length - 1, Math.round(((x - m.l) / pw) * (points.length - 1)))), e);
    });
    hit.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show(Math.max(0, Math.min(points.length - 1, idx + (e.key === 'ArrowRight' ? 1 : -1))), { type: 'focus', target: hit }); }
    });
    hit.addEventListener('focus', () => show(idx, { type: 'focus', target: hit }));
    const off = () => { hideTip(); cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
    hit.addEventListener('pointerleave', off); hit.addEventListener('blur', off);
  }

  // 표 만들기 (값은 textContent로만 넣음)
  function table(container, head, rows, numCols = []) {
    const t = document.createElement('table');
    const tr = t.createTHead().insertRow();
    head.forEach((h, i) => { const th = document.createElement('th'); th.textContent = h; if (numCols.includes(i)) th.className = 'num'; tr.append(th); });
    const tb = t.createTBody();
    for (const r of rows) {
      const row = tb.insertRow();
      r.forEach((v, i) => {
        const td = row.insertCell();
        if (v && typeof v === 'object' && v.href) { const a = document.createElement('a'); a.href = v.href; a.textContent = v.text; a.className = 'admin-link'; a.style.marginTop = 0; td.append(a); }
        else if (v && typeof v === 'object') { td.textContent = v.text; td.className = v.cls || ''; } else td.textContent = v;
        if (numCols.includes(i)) td.classList.add('num');
      });
    }
    container.replaceChildren(t);
  }

  // ---------- 화면 그리기 ----------
  function renderKPIs(M) {
    $('kpi-conv').textContent = fmtPct(M.conv);
    $('kpi-conv-note').textContent = `고객 ${fmtInt(M.customers.length)}명 중 ${fmtInt(M.contractedCust.size)}명이 유효 계약(완료·진행중) 보유`;
    const tiles = [
      ['고객 수', `${fmtInt(M.customers.length)}명`, '중복 제거 후'],
      ['상담 건수', `${fmtInt(M.consultations.length)}건`, `상담 고객 ${fmtInt(new Set(M.consultations.map(c => c.customer_id)).size)}명`],
      ['유효 계약', `${fmtInt(M.valid.length)}건`, `완료 ${fmtInt(M.done.length)} · 진행중 ${fmtInt(M.valid.length - M.done.length)}`],
      ['완료 계약 금액', fmtEok(M.doneAmount), `계약 ${fmtInt(M.done.length)}건 분양가 합계`],
      ['계약 해지율', fmtPct(M.cancelRate), `전체 계약 ${fmtInt(M.contracts.length)}건 중 해지 ${fmtInt(M.contracts.length - M.valid.length)}건`],
      ['세대 분양률 (매물 마스터)', fmtPct(M.sold / M.units.length), `계약 데이터 기준 ${fmtPct(M.recon.contractRate)} — 불일치, 인사이트 2 참고`],
    ];
    $('kpi-tiles').replaceChildren(...tiles.map(([l, v, n]) => {
      const d = document.createElement('div'); d.className = 'card tile';
      const a = document.createElement('p'); a.className = 'kpi-label'; a.textContent = l;
      const b = document.createElement('p'); b.className = 'kpi-value'; b.textContent = v;
      const c = document.createElement('p'); c.className = 'kpi-note'; c.textContent = n;
      d.append(a, b, c);
      if (l === '고객 수') d.append(adminLink(adminUrl({}, 'sec-cust'), '고객 명단 보기'));
      return d;
    }));
  }

  function renderInsights(M) {
    const pctChg = v => `${v > 0 ? '+' : ''}${(v * 100).toFixed(0)}%`;
    const pp = v => `${(v * 100).toFixed(1)}%p`;
    const rest = (rows, label) => rows.filter(r => r.label !== label).reduce((a, r) => ({ n: a.n + r.n, c: a.c + r.contracted }), { n: 0, c: 0 });
    const items = [];

    // 1) 광고 채널 CPL
    const blog = M.lead.find(r => r.label === '블로그');
    const blogCpl = M.cpl.find(r => r.label === '블로그'), portal = M.cpl.find(r => r.label === '포털검색광고');
    if (blog && blogCpl && portal) {
      const o = rest(M.lead, '블로그'), p = pValue(blog.contracted, blog.n, o.c, o.n);
      const monthlyBlog = blogCpl.lastSpend / 6, shift = monthlyBlog * 0.2;
      const gain = shift / portal.last - shift / blogCpl.last;
      items.push({
        title: '블로그 광고비는 효율이 떨어지고, 포털검색광고는 좋아지고 있습니다',
        chips: [['광고 집행 24개월 전수 데이터', 'strong'], [`블로그 고객 전환율 차이는 우연일 수 있음 (${fmtP(p)})`, 'weak']],
        find: `리드 1건을 얻는 비용이 블로그는 ${fmtWon(blogCpl.first)} → ${fmtWon(blogCpl.last)}(${pctChg(blogCpl.change)})로 올랐고, 포털검색광고는 ${fmtWon(portal.first)} → ${fmtWon(portal.last)}(${pctChg(portal.change)})로 내렸습니다.`,
        evidence: `비교 기간: ${M.adPeriod.first} vs ${M.adPeriod.last}. 블로그 유입 고객의 계약 전환율은 ${fmtPct(blog.rate)}(${fmtInt(blog.n)}명)로 나머지 고객 ${fmtPct(o.c / o.n)}보다 낮지만, 이 차이는 통계적으로 확실하지 않아 제안의 근거로는 리드당 비용만 사용했습니다.`,
        action: `블로그 월 광고비의 20%(약 ${fmtInt(shift)}만원)를 포털검색광고로 옮겨 3개월 시험합니다.`,
        link: [adminUrl({ lead: '블로그' }, 'sec-cust'), '블로그 유입 고객 명단'],
        impact: `마지막 6개월 리드당 비용 그대로라면 같은 예산으로 리드가 월 약 ${gain.toFixed(1)}건 더 생깁니다. 측정 지표: 채널별 월 리드당 비용, 리드→계약 전환율(3개월 후).`,
      });
    }

    // 2) 매물 마스터 vs 계약 데이터 불일치
    const R = M.recon, t59b = M.types.find(r => r.label === '59B'), masterRate = M.sold / M.units.length;
    items.push({
      title: '매물 마스터의 분양 상태가 실제 계약과 맞지 않아, 분양률로 판촉을 정하면 틀립니다',
      chips: [[`매물 ${fmtInt(M.units.length)}세대 · 계약 ${fmtInt(M.contracts.length)}건 전수 대조`, 'strong']],
      find: `매물 마스터에는 ‘계약완료’가 아닌데 유효 계약(완료·진행중)이 있는 세대가 ${fmtInt(R.notSoldButContract)}개입니다. 반대로 ${fmtInt(R.multiUnits)}개 세대에는 유효 계약이 2건 이상(${fmtInt(R.multiContracts)}건) 걸려 있습니다.`,
      evidence: `분양률이 마스터 기준 ${fmtPct(masterRate)}, 계약 기준 ${fmtPct(R.contractRate)}로 ${pp(R.contractRate - masterRate)} 차이 납니다.${t59b ? ` 예: 59B는 마스터 기준 분양률이 ${fmtPct(t59b.rate)}로 가장 낮아 ‘안 팔리는 타입’으로 보이지만, 계약 데이터로는 ${t59b.n}세대 중 ${t59b.withValid}세대에 유효 계약이 있습니다.` : ''}`,
      action: `① /admin의 ‘유효 계약이 여러 건인 세대’ 목록으로 이중 계약·해지 누락을 정리하고, ② 매물 상태를 계약 데이터에서 자동으로 갱신하도록 바꿉니다. 정리 전까지는 타입별 할인·판촉 결정에 마스터 분양률을 쓰지 않습니다.`,
      link: [adminUrl({}, 'sec-unit'), '유효 계약이 여러 건인 세대 목록'],
      impact: `이중 계약 세대 ${fmtInt(R.multiUnits)}개를 정리하지 않으면 잔여 세대 수와 분양률이 계속 잘못 보고됩니다. 측정 지표: 마스터-계약 불일치 세대 수(목표 0), 유효 계약 2건 이상 세대 수(목표 0).`,
    });

    // 3) 등급·상담 결과가 계약을 예측하지 못함
    const vip = M.grade.find(r => r.label === 'VIP'), newbie = M.grade.find(r => r.label === '신규');
    if (vip && newbie) {
      const o = rest(M.grade, 'VIP'), pVip = pValue(vip.contracted, vip.n, o.c, o.n);
      const w = M.customers.filter(c => M.wished.has(c.customer_id)), nw = M.customers.filter(c => !M.wished.has(c.customer_id));
      const wc = w.filter(c => M.contractedCust.has(c.customer_id)).length, nwc = nw.filter(c => M.contractedCust.has(c.customer_id)).length;
      const pWish = pValue(wc, w.length, nwc, nw.length);
      const vipLeft = vip.n - vip.contracted, toAvg = Math.max(0, Math.round(vip.n * M.conv) - vip.contracted);
      items.push({
        title: '고객 등급과 상담 결과 기록으로는 누가 계약할지 구분되지 않습니다',
        chips: [[`고객 ${fmtInt(M.customers.length)}명 · 상담 ${fmtInt(M.consultations.length)}건`, 'strong'], [`VIP 전환율 차이는 우연일 수 있음 (${fmtP(pVip)})`, 'weak']],
        find: `상담에서 한 번이라도 ‘계약희망’으로 기록된 고객의 계약 전환율은 ${fmtPct(wc / w.length)}(${fmtInt(w.length)}명)로, 그렇지 않은 고객 ${fmtPct(nwc / nw.length)}(${fmtInt(nw.length)}명)과 차이가 없습니다(${fmtP(pWish)}). VIP(${fmtPct(vip.rate)})는 오히려 신규(${fmtPct(newbie.rate)})보다 낮습니다.`,
        evidence: `등급별 전환율: ${M.grade.map(g => `${g.label} ${fmtPct(g.rate)}`).join(' · ')}. 등급·상담 결과가 계약 가능성을 반영한다면 높은 등급, ‘계약희망’ 고객의 전환율이 뚜렷하게 높아야 합니다.`,
        action: `VIP 미계약 고객 ${fmtInt(vipLeft)}명을 무작위로 반씩 나눠 절반에게만 전담 재상담을 3개월 진행하고 전환율을 비교합니다. 동시에 ‘계약희망’ 기록 기준(예: 청약 서류 요청 여부)을 정해 상담팀에 공유합니다.`,
        link: [adminUrl({ grade: 'VIP', contract: 'no' }, 'sec-cust'), `VIP 미계약 고객 ${fmtInt(vipLeft)}명 명단`],
        impact: `VIP 전환율이 전체 평균(${fmtPct(M.conv)})까지 오르면 계약 약 ${fmtInt(toAvg)}건, 평균 계약가 ${fmtEok(M.avgPrice)} 기준 약 ${fmtEok(toAvg * M.avgPrice)}이 늘어납니다. 측정 지표: 실험군·대조군 계약 전환율.`,
      });
    }

    $('insights').replaceChildren(...items.map((it, i) => {
      const c = document.createElement('article'); c.className = 'card insight';
      const n = document.createElement('span'); n.className = 'num'; n.textContent = `인사이트 ${i + 1}`;
      const h = document.createElement('h3'); h.textContent = it.title;
      const meta = document.createElement('div'); meta.className = 'meta';
      for (const [t, cls] of it.chips) { const ch = document.createElement('span'); ch.className = `chip ${cls}`; ch.textContent = `${cls === 'strong' ? '근거: ' : '참고: '}${t}`; meta.append(ch); }
      c.append(n, h, meta);
      for (const [label, body, cls] of [['발견', it.find, ''], ['근거 데이터', it.evidence, ''], ['제안 액션', it.action, 'action'], ['기대 효과 · 측정 지표', it.impact, 'impact']]) {
        const s = document.createElement('div'); s.className = `step ${cls}`;
        const l = document.createElement('span'); l.className = 'step-label'; l.textContent = label;
        const p = document.createElement('p'); p.textContent = body;
        s.append(l, p); c.append(s);
      }
      if (it.link) c.append(adminLink(...it.link));
      return c;
    }));
  }

  function renderCharts(M) {
    const pctMax = r => Math.min(1, niceMax(Math.max(...r) * 1.05));
    lineChart($('c-month-cons'), { points: M.monthly.map(m => ({ label: m.month, v: m.cons })), name: '상담', fmtTick: v => fmtInt(v) });
    lineChart($('c-month-cont'), { points: M.monthly.map(m => ({ label: m.month, v: m.cont })), name: '계약', fmtTick: v => fmtInt(v) });

    const segTip = (r, unit) => ({ title: r.label, rows: [{ value: fmtPct(r.rate), name: '계약 전환율', color: cssVar('--series-1') }],
      extra: [`${unit} ${fmtInt(r.n)}명 중 계약 ${fmtInt(r.contracted)}명`, '누르면 이 고객 명단 보기 (관리자)'] });
    hBarChart($('c-lead'), { rows: M.lead, series: [{ name: '전환율', value: r => r.rate }], max: 0.6, ref: { value: M.conv, label: '전체 평균' },
      fmt: v => fmtPct(v), tipFn: r => segTip(r, '고객'), onClick: r => { location.href = adminUrl({ lead: r.label }, 'sec-cust'); } });
    hBarChart($('c-grade'), { rows: M.grade, series: [{ name: '전환율', value: r => r.rate }], max: 0.6, ref: { value: M.conv, label: '전체 평균' },
      fmt: v => fmtPct(v), tipFn: r => segTip(r, '고객'), onClick: r => { location.href = adminUrl({ grade: r.label }, 'sec-cust'); } });

    const legend = $('l-cpl'); legend.replaceChildren();
    [[`처음 6개월 (${M.adPeriod.first})`, '--series-1'], [`마지막 6개월 (${M.adPeriod.last})`, '--series-2']].forEach(([n, v]) => {
      const s = document.createElement('span'); const i = document.createElement('i'); i.style.background = `var(${v})`;
      s.append(i, document.createTextNode(n)); legend.append(s);
    });
    const cplMax = niceMax(Math.max(...M.cpl.flatMap(r => [r.first, r.last])) * 1.05);
    hBarChart($('c-cpl'), { rows: M.cpl, series: [{ name: '처음 6개월', value: r => r.first }, { name: '마지막 6개월', value: r => r.last }],
      max: cplMax, fmt: v => fmtWon(v), labelW: 112,
      tipFn: r => ({ title: r.label, rows: [{ value: fmtWon(r.first), name: '처음 6개월', color: cssVar('--series-1') }, { value: fmtWon(r.last), name: '마지막 6개월', color: cssVar('--series-2') }],
        extra: [`변화 ${r.change > 0 ? '+' : ''}${(r.change * 100).toFixed(0)}% · 24개월 리드 ${fmtInt(r.leads)}건`] }) });

    const tl = $('l-type'); tl.replaceChildren();
    [['매물 마스터 ‘계약완료’', '--series-1'], ['유효 계약이 있는 세대', '--series-2']].forEach(([n, v]) => {
      const s = document.createElement('span'); const i = document.createElement('i'); i.style.background = `var(${v})`;
      s.append(i, document.createTextNode(n)); tl.append(s);
    });
    hBarChart($('c-type'), { rows: M.types, series: [{ name: '마스터 기준', value: r => r.rate }, { name: '계약 기준', value: r => r.validRate }], max: 1,
      fmt: v => fmtPct(v),
      tipFn: r => ({ title: `${r.label} 타입 (${r.n}세대)`, rows: [{ value: fmtPct(r.rate), name: `마스터 계약완료 ${r.sold}세대`, color: cssVar('--series-1') }, { value: fmtPct(r.validRate), name: `유효 계약 있음 ${r.withValid}세대`, color: cssVar('--series-2') }],
        extra: [`차이 ${((r.validRate - r.rate) * 100).toFixed(0)}%p`] }) });
  }

  function renderTables(M) {
    table($('t-month'), ['월', '상담 건수', '계약 건수'], M.monthly.map(m => [m.month, fmtInt(m.cons), fmtInt(m.cont)]), [1, 2]);
    table($('t-lead'), ['유입경로', '고객', '계약 고객', '전환율', '명단(관리자)'], M.lead.map(r => [r.label, fmtInt(r.n), fmtInt(r.contracted), fmtPct(r.rate), { text: '보기', href: adminUrl({ lead: r.label }, 'sec-cust') }]), [1, 2, 3]);
    table($('t-grade'), ['등급', '고객', '계약 고객', '전환율', '명단(관리자)'], M.grade.map(r => [r.label, fmtInt(r.n), fmtInt(r.contracted), fmtPct(r.rate), { text: '보기', href: adminUrl({ grade: r.label }, 'sec-cust') }]), [1, 2, 3]);
    table($('t-cpl'), ['채널', '처음 6개월', '마지막 6개월', '변화', '24개월 광고비', '24개월 리드'],
      M.cpl.map(r => [r.label, fmtWon(r.first), fmtWon(r.last), `${r.change > 0 ? '+' : ''}${(r.change * 100).toFixed(0)}%`, fmtEok(r.spend), fmtInt(r.leads)]), [1, 2, 3, 4, 5]);
    table($('t-type'), ['타입', '세대', '마스터 계약완료', '마스터 분양률', '유효 계약 세대', '계약 기준 분양률'],
      M.types.map(r => [r.label, fmtInt(r.n), fmtInt(r.sold), fmtPct(r.rate), fmtInt(r.withValid), fmtPct(r.validRate)]), [1, 2, 3, 4, 5]);
    const avg = M.cancelRate;
    table($('t-rep'), ['담당자', '계약', '완료', '진행중', '해지', '해지율', '완료 금액'],
      M.reps.map(r => [r.label, fmtInt(r.n), fmtInt(r.done), fmtInt(r.doing), fmtInt(r.cancel),
        { text: `${fmtPct(r.cancelRate)}${r.cancelRate > avg * 1.4 ? ' ▲ 평균보다 높음' : ''}`, cls: r.cancelRate > avg * 1.4 ? 'flag' : '' }, fmtEok(r.amount)]), [1, 2, 3, 4, 5, 6]);
  }

  // ---------- 시작 ----------
  (async () => {
    try {
      const [customers, consultations, contracts, units, ads] = await Promise.all([
        fetchAll('customers', 'customer_id,grade,lead_source,interest_type,status'),
        fetchAll('consultations', 'consult_id,customer_id,channel,consult_date,outcome'),
        fetchAll('contracts', 'contract_id,customer_id,unit_id,contract_date,price_10k_krw,status,sales_rep'),
        fetchAll('units', 'unit_id,type,area_m2,price_10k_krw,status'),
        fetchAll('ad_spend', 'month,channel,spend_10k_krw,leads'),
      ]);
      const M = compute({ customers, consultations, contracts, units, ads });
      $('status').hidden = true; $('app').hidden = false;
      $('loaded-at').textContent = `(불러온 시각 ${new Date().toLocaleString('ko-KR')})`;
      renderKPIs(M); renderInsights(M); renderTables(M); renderCharts(M);
      let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => renderCharts(M), 150); });
      window.__dashboard = M; // 확인용
    } catch (e) {
      const s = $('status'); s.textContent = `데이터를 불러오지 못했습니다: ${e.message}`; s.classList.add('error');
    }
  })();
})();
