// docs/cleaning_log.md → docs/cleaning_log.html (읽기 좋은 정리 로그 페이지)
// 사용: node tools/build_log.mjs   (로그 md를 고친 뒤 다시 실행)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const md = fs.readFileSync(path.join(ROOT, 'docs/cleaning_log.md'), 'utf8').replace(/^\uFEFF/, '');

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
const slug = (s, i) => `s${i}`;

const lines = md.split(/\r?\n/);
const out = [], toc = [];
let i = 0, h2 = 0;
while (i < lines.length) {
  const l = lines[i];
  if (!l.trim()) { i++; continue; }
  let m;
  if ((m = l.match(/^(#{1,3}) (.*)$/))) {
    const lvl = m[1].length;
    if (lvl === 2) { const id = slug(m[2], ++h2); toc.push([id, m[2]]); out.push(`<h2 id="${id}">${inline(m[2])}</h2>`); }
    else out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`);
    i++; continue;
  }
  if (l.startsWith('|')) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
    const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    const align = cells(rows[1]).map(c => c.endsWith(':') ? 'num' : '');
    const head = cells(rows[0]).map((c, k) => `<th class="${align[k]}">${inline(c)}</th>`).join('');
    const body = rows.slice(2).map(r => `<tr>${cells(r).map((c, k) => `<td class="${align[k]}">${inline(c)}</td>`).join('')}</tr>`).join('');
    out.push(`<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`);
    continue;
  }
  if (l.startsWith('> ')) { out.push(`<blockquote>${inline(l.slice(2))}</blockquote>`); i++; continue; }
  if (/^\s*([-*]|\d+\.) /.test(l)) {
    // 들여쓰기 2칸 = 한 단계 중첩
    const stack = [];
    let html = '';
    while (i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i])) {
      const [, sp, mk, txt] = lines[i].match(/^(\s*)([-*]|\d+\.) (.*)$/);
      const depth = Math.floor(sp.length / 2), tag = /\d/.test(mk) ? 'ol' : 'ul';
      while (stack.length > depth + 1) html += `</li></${stack.pop()}>`;
      if (stack.length === depth + 1) html += '</li>';
      else stack.push(tag), html += `<${tag}>`;
      html += `<li>${inline(txt)}`;
      i++;
    }
    while (stack.length) html += `</li></${stack.pop()}>`;
    out.push(html);
    continue;
  }
  const para = [];
  while (i < lines.length && lines[i].trim() && !/^(#|\||> |\s*([-*]|\d+\.) )/.test(lines[i])) para.push(lines[i++]);
  out.push(`<p>${inline(para.join(' '))}</p>`);
}

const title = out.shift().replace(/<\/?h1>/g, '');
const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>데이터 정리 처리 로그 · Mission CRM</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <div class="viz-root doc">
    <header class="page-head">
      <div><h1>${title}</h1><p class="sub">원본 _raw 파일의 중복·표기 불일치·결측·이상치를 무엇을, 왜 고쳤는지 기록한 문서입니다. <a href="/docs/cleaning_log.md">원문(Markdown)</a></p></div>
      <nav class="admin-nav"><a href="/">← 대시보드</a></nav>
    </header>
    <nav class="toc card" aria-label="목차"><strong>목차</strong><ol>${toc.map(([id, t]) => `<li><a href="#${id}">${inline(t)}</a></li>`).join('')}</ol></nav>
    <article class="doc-body">
${out.join('\n')}
    </article>
  </div>
</body>
</html>
`;
fs.writeFileSync(path.join(ROOT, 'docs/cleaning_log.html'), html, 'utf8');
console.log('docs/cleaning_log.html', html.length, 'chars,', toc.length, 'sections');
