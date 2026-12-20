// Mission CRM 관리자 페이지 — /api/admin-data (서버에서 secret 키로 조회)의 결과를 표로 보여 줍니다.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const fmtInt = n => Number(n).toLocaleString('ko-KR');
  const has = (r, flag) => (r.quality_flags || '').split(/[;|]/).includes(flag);

  function table(container, head, rows, numCols = []) {
    const t = document.createElement('table');
    const tr = t.createTHead().insertRow();
    head.forEach((h, i) => { const th = document.createElement('th'); th.textContent = h; if (numCols.includes(i)) th.className = 'num'; tr.append(th); });
    const tb = t.createTBody();
    for (const r of rows) {
      const row = tb.insertRow();
      r.forEach((v, i) => {
        const td = row.insertCell();
        if (v && typeof v === 'object') { td.textContent = v.text; td.className = v.cls || ''; } else td.textContent = v ?? '';
        if (numCols.includes(i)) td.classList.add('num');
      });
    }
    if (!rows.length) { const row = tb.insertRow(); const td = row.insertCell(); td.colSpan = head.length; td.textContent = '해당 없음'; }
    container.replaceChildren(t);
  }

  function render(D) {
    const byId = Object.fromEntries(D.customers.map(c => [c.customer_id, c]));

    // 1) 전화번호가 다른 중복
    const phoneDup = D.duplicates.filter(d => (d.dup_type || '').includes('phone'));
    table($('t-dup'), ['고객 ID', '이름', '남긴 전화번호', '제거된 행의 전화번호', '이메일'],
      phoneDup.map(d => { const k = byId[d.customer_id] || {}; return [d.customer_id, k.name, k.phone || '(없음)', { text: d.phone || '(없음)', cls: 'flag' }, k.email]; }));

    // 2) 한 세대에 유효 계약 여러 건
    const active = D.contracts.filter(c => c.status !== '해지');
    const byUnit = {};
    for (const c of active) (byUnit[c.unit_id] ||= []).push(c);
    const multi = Object.entries(byUnit).filter(([, cs]) => cs.length > 1).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    table($('t-unit'), ['세대', '유효 계약 수', '계약 (상태 · 계약일 · 고객 · 담당자)'],
      multi.map(([u, cs]) => [u, cs.length, cs.map(c => `${c.contract_id} ${c.status} · ${c.contract_date} · ${(byId[c.customer_id] || {}).name || c.customer_id} · ${c.sales_rep}`).join('\n')]), [1]);

    // 3) 미래 날짜 · 분양가 0원 · 공유 이메일
    const etc = [];
    D.customers.filter(c => has(c, 'signup_date_future')).forEach(c => etc.push(['미래 가입일', c.customer_id, `${c.name} · 가입일 ${c.signup_date}`]));
    D.futureConsults.forEach(c => etc.push(['미래 상담일', c.consult_id, `고객 ${(byId[c.customer_id] || {}).name || c.customer_id} · ${c.consult_date} · ${c.channel} · ${c.outcome}`]));
    D.contracts.filter(c => has(c, 'contract_date_future')).forEach(c => etc.push(['미래 계약일', c.contract_id, `${c.contract_date} · ${c.status} · ${c.sales_rep}`]));
    D.contracts.filter(c => has(c, 'price_zero_outlier')).forEach(c => etc.push(['분양가 0원', c.contract_id, `세대 ${c.unit_id} · ${c.status} · ${c.sales_rep} (분양가·계약금·대출 비워 둠)`]));
    const byEmail = {};
    D.customers.filter(c => c.email).forEach(c => (byEmail[c.email] ||= []).push(c));
    Object.entries(byEmail).filter(([, cs]) => cs.length > 1).forEach(([e, cs]) => etc.push(['공유 이메일', e, cs.map(c => `${c.customer_id} ${c.name}`).join(', ')]));
    table($('t-etc'), ['구분', 'ID / 값', '내용'], etc);

    // 4) 제외 상담
    table($('t-exc'), ['상담 ID', '제외 사유', '고객 ID', '세대 ID', '상담일', '담당자', '결과'],
      D.excluded.map(c => [c.consult_id, { text: c.exclude_reason, cls: 'flag' }, c.customer_id, c.unit_id, c.consult_date, c.consultant, c.outcome]));

    // 5) 고객 연락처 + 검색
    // 대시보드에서 넘어온 필터: ?grade=VIP, ?lead=블로그, ?contract=no|yes, ?q=검색어
    const contracted = new Set(active.map(c => c.customer_id));
    const P = new URLSearchParams(location.search);
    const F = { grade: P.get('grade'), lead: P.get('lead'), contract: P.get('contract'), wish: P.get('wish') };
    const CS = D.consultSummary || {};
    const fLabels = [F.grade && `등급: ${F.grade}`, F.lead && `가입 경로: ${F.lead}`, F.contract === 'no' && '유효 계약 없음', F.contract === 'yes' && '유효 계약 있음', F.wish === 'yes' && '상담에서 ‘계약희망’ (마지막 상담이 오래된 순)'].filter(Boolean);
    if (fLabels.length) {
      const bar = $('cust-filter'); bar.hidden = false;
      const t = document.createElement('span'); t.textContent = `대시보드에서 선택한 조건 — ${fLabels.join(' · ')}`;
      const a = document.createElement('a'); a.href = '/admin#sec-cust'; a.textContent = '조건 해제';
      bar.replaceChildren(t, a);
    }
    const drawCustomers = q => {
      const s = q.trim().toLowerCase();
      let rows = D.customers.filter(c =>
        (F.wish !== 'yes' || (CS[c.customer_id] || {}).wish) &&
        (!F.grade || c.grade === F.grade) && (!F.lead || c.lead_source === F.lead) &&
        (F.contract !== 'no' || !contracted.has(c.customer_id)) && (F.contract !== 'yes' || contracted.has(c.customer_id)) &&
        (!s || [c.customer_id, c.name, c.phone, c.email].some(v => (v || '').toLowerCase().includes(s))));
      if (F.wish === 'yes') rows = [...rows].sort((a, b) => ((CS[a.customer_id] || {}).last || '').localeCompare((CS[b.customer_id] || {}).last || ''));
      $('cust-count').textContent = `${fmtInt(rows.length)}명 / 전체 ${fmtInt(D.customers.length)}명`;
      table($('t-cust'), ['고객 ID', '이름', '전화번호', '이메일', '등급', '가입 경로', '지역', '유효 계약', '마지막 상담일', '상태'],
        rows.map(c => [c.customer_id, c.name, c.phone || { text: '(없음)', cls: 'muted' }, c.email || { text: '(없음)', cls: 'muted' }, c.grade, c.lead_source, c.region,
          contracted.has(c.customer_id) ? '있음' : { text: '없음', cls: 'muted' }, (CS[c.customer_id] || {}).last || { text: '(상담 없음)', cls: 'muted' }, c.status]));
    };
    $('q').value = P.get('q') || '';
    $('q').addEventListener('input', e => drawCustomers(e.target.value));
    drawCustomers($('q').value);

    // 요약 타일
    const tiles = [
      ['전화번호가 다른 중복 고객', phoneDup.length, '명', 'sec-dup', '고객에게 실제 번호 확인'],
      ['유효 계약이 여러 건인 세대', multi.length, '세대', 'sec-unit', `관련 계약 ${fmtInt(multi.reduce((s, [, cs]) => s + cs.length, 0))}건`],
      ['미래 날짜 · 0원 · 공유 이메일', etc.length, '건', 'sec-etc', '입력 오류 여부 확인'],
      ['집계 제외 상담', D.excluded.length, '건', 'sec-exc', 'ID 오타 여부 확인'],
      ['연락처 빠진 고객', D.customers.filter(c => !c.phone || !c.email).length, '명', 'sec-cust', `전화 없음 ${fmtInt(D.customers.filter(c => !c.phone).length)} · 이메일 없음 ${fmtInt(D.customers.filter(c => !c.email).length)}`],
      ['전체 고객', D.customers.length, '명', 'sec-cust', '중복 제거 후 · 아래에서 검색'],
    ];
    $('todo-tiles').replaceChildren(...tiles.map(([l, v, unit, target, n]) => {
      const a = document.createElement('a'); a.className = 'card tile tile-link'; a.href = `#${target}`;
      const p1 = document.createElement('p'); p1.className = 'kpi-label'; p1.textContent = l;
      const p2 = document.createElement('p'); p2.className = 'kpi-value'; p2.textContent = `${fmtInt(v)}${unit}`;
      const p3 = document.createElement('p'); p3.className = 'kpi-note'; p3.textContent = n;
      a.append(p1, p2, p3); return a;
    }));
  }

  (async () => {
    try {
      const res = await fetch('/api/admin-data', { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 401) { location.href = '/admin'; return; }
      const D = await res.json();
      if (!res.ok) throw new Error(D.error || res.status);
      render(D);
      $('status').hidden = true; $('app').hidden = false;
      $('loaded-at').textContent = `실시간 연결 · 마지막 갱신 ${new Date(D.fetchedAt).toLocaleString('ko-KR')}`;
      // 데이터를 그린 뒤 주소의 #위치(예: #sec-cust)로 이동
      if (location.hash) { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t) t.scrollIntoView(); }
    } catch (e) {
      const s = $('status'); s.textContent = `데이터를 불러오지 못했습니다: ${e.message}`; s.classList.add('error');
    }
  })();
})();
