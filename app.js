import { pageLines } from './linhas.js';
import { parseArticle } from './pdfparse.js';
import { parseReference, toScopusReference } from './refparse.js';
import { parseCSV, toCSV, match, merge } from './planilha.js';
import { complete, apply, identify, LABEL } from './completar.js';
import { readAuthors, readInstitutions, scopusNames, instKey } from './autores.js';
import { show, store, forget, close } from './ver.js';

const CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/';
let pdfjsPromise;
function loadPdfjs() {
  pdfjsPromise ??= (async () => {
    globalThis.pdfjsWorker = await import(CDN + 'pdf.worker.min.mjs');
    return import(CDN + 'pdf.min.mjs');
  })().catch((e) => { pdfjsPromise = undefined; throw e; });
  return pdfjsPromise;
}

const $ = (id) => document.getElementById(id);
const KEY = 'peneira-v1';
let arts = [], cur = 0, tab = 0, corpus = null;
try { arts = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}
try { corpus = JSON.parse(localStorage.getItem(KEY + '-corpus')); } catch {}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(arts)); } catch {} };
const downloads = window.claude?.use ? window.claude.use('downloads') : Promise.resolve(null);
const say = (t) => { $('st').textContent = t; };
let mcp = null, busy = false, pending = false;
window.claude?.use?.('mcp').then((m) => { mcp = m; if (m && arts.length) draw(); });
const call = async (tool, input) => {
  const { payload } = await mcp.callTool('OpenAlex', tool, input);
  return typeof payload === 'string' ? JSON.parse(payload) : payload;
};

async function save(filename, data) {
  const d = await downloads;
  try {
    if (d) await d.save({ filename, data });
    else {
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data])), download: filename });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  } catch { say('Não foi salvo'); }
}

const names = (s) => String(s || '').split(';').map((x) => x.trim()).filter(Boolean);
// botão que abre o PDF no trecho de onde veio o dado
const PIN = 'M12 5a7 7 0 1 0 0 14 7 7 0 1 0 0-14M12 2v3M12 19v3M2 12h3M19 12h3';
const pin = (a, needles, fromEnd) => el('button', { type: 'button', className: 'pin', title: 'Ver no PDF', onclick: async () => {
  try { await show(await loadPdfjs(), a.name, needles().filter(Boolean), { fromEnd, say }); } catch (e) { console.error(e); say('O PDF não abriu'); }
} }, icon(PIN));
async function read(file) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const lines = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    lines.push(...pageLines(content.items, i, page.view[2] - page.view[0]));
  }
  await task.destroy();
  const art = parseArticle(lines);
  const count = (list) => list.reduce((n, k) => n + k.list.length, 0);
  const doi = /10\.\d{4,9}\/[^\s"<>]+/.exec(lines.filter((l) => l.page === 1).map((l) => l.text).join(' '))?.[0].replace(/[.,;)]+$/, '') || '';
  const found = { name: file.name, title: art.title || file.name, doi, year: art.year ? String(art.year) : '', authors: readAuthors(lines, art.title).join('; '), institutions: readInstitutions(lines).join('; '), source: '', abstracts: art.abstracts, keywords: art.keywords, refs: art.references.map((raw) => {
    const out = toScopusReference(raw).replace(/\.,\s*,/g, '.,');
    const p = parseReference(raw);
    const ok = p.authors.length && p.title && p.year && !/([A-Z]\.){5,}/.test(out);
    return { raw, out, ok };
  }) };
  // como saiu da leitura, para o relatório do teste
  found.first = { authors: names(found.authors).length, institutions: names(found.institutions).length, refs: found.refs.length, flagged: found.refs.filter((r) => !r.ok).length,
    abstract: found.abstracts.some((x) => x.text), keywords: count(found.keywords) };
  return found;
}

const slug = (s) => s.replace(/\.pdf$/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w -]+/g, '').trim().slice(0, 80) || 'artigo';
const markdown = (a) => [`# ${a.title}`, `Arquivo: ${a.name}`, ...(a.authors ? [`Autores: ${a.authors}`] : []), ...(a.institutions ? [`Instituições: ${a.institutions}`] : []),
  ...a.abstracts.map((x) => `## ${x.label}\n\n${x.text}`),
  ...a.keywords.map((k) => `## ${k.label}\n\n${k.list.join('; ')}`),
  '## Referências (formato Scopus)\n\n' + a.refs.map((r, i) => `${i + 1}. ${r.out}${r.ok ? '' : ' [conferir]'}`).join('\n'),
  '## Como estão no PDF\n\n' + a.refs.map((r, i) => `${i + 1}. ${r.raw}`).join('\n'),
].join('\n\n') + '\n';

// para o CSV: a versão em inglês, se houver; senão a primeira
const abstractOf = (a) => (a.abstracts.find((x) => x.label === 'Abstract') || a.abstracts[0])?.text || '';
const keywordsOf = (a) => (a.keywords.find((k) => /^key/i.test(k.label)) || a.keywords[0])?.list.join('; ') || '';

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
const icon = (d) => {
  const t = el('span', { className: 'i' });
  t.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  return t;
};
// texto que pode ser corrigido no próprio lugar
function field(tag, value, set, props = {}) {
  const e = el(tag, { textContent: value, spellcheck: false, ...props });
  e.setAttribute('contenteditable', 'plaintext-only');
  e.oninput = () => { set(e.textContent.trim()); if (arts[cur]) arts[cur].edited = true; keep(); };
  return e;
}

function panelResumo(a) {
  if (!a.abstracts.length) a.abstracts.push({ label: 'Resumo', text: '' });
  return a.abstracts.flatMap((x) => [el('h2', {}, x.label, pin(a, () => [x.text])),
    field('p', x.text, (v) => { x.text = v; a.absEdited = true; }, { className: 'txt' })]);
}

function panelChaves(a) {
  if (!a.keywords.length) a.keywords.push({ label: 'Palavras-chave', list: [] });
  return a.keywords.flatMap((k) => {
    const chips = k.list.map((t, i) => {
      const c = field('span', t, (v) => { k.list[i] = v; a.kwEdited = true; }, { className: 'chip' });
      c.onblur = () => { if (!c.textContent.trim()) { k.list.splice(i, 1); a.kwEdited = true; keep(); draw(); } };
      return c;
    });
    const add = el('button', { className: 'chip add', title: 'Nova', textContent: '+', onclick: () => {
      k.list.push(''); draw();
      $('view').querySelectorAll('.chip:empty')[0]?.focus();
    } });
    return [el('h2', {}, k.label, pin(a, () => [k.list.join(' ')])), el('div', { className: 'kw' }, ...chips, add)];
  });
}

function panelRefs(a) {
  const change = () => { a.edited = true; keep(); draw(); };
  const act = (title, d, onclick, cls = '') => el('button', { title, className: cls, onclick }, icon(d));
  const OK = 'M5 12l5 5 9-10', NO = 'M6 6l12 12M18 6 6 18';
  const cards = a.refs.map((r, i) => {
    if (pending && r.checked) return null;
    const text = field('div', r.out, (v) => { r.out = v; r.edited = true; });
    const body = el('div', { className: 'body' }, text, el('div', { className: 'o', textContent: r.raw }));
    if (r.from) body.append(el('span', { className: 'tag', textContent: 'completada · ' + r.from }));
    if (r.sug && !r.from) {
      const what = Object.entries(r.sug.add).map(([f, v]) => `${LABEL[f]} ${v}`).join(' · ');
      body.append(el('div', { className: 'sug' },
        el('span', {}, 'OpenAlex: ' + what + (r.sug.doi ? ' · doi ' + r.sug.doi : '')),
        act('Aceitar', OK, () => { r.out = apply(r); r.doi = r.sug.doi; r.from = 'OpenAlex'; r.ok = true; change(); }),
        act('Recusar', NO, () => { delete r.sug; change(); })));
    }
    return el('li', { value: i + 1, className: r.checked ? 'done' : r.ok ? '' : 'v' }, body,
      el('div', { className: 'act' },
        pin(a, () => [r.raw || r.out], true),
        act('Conferida', OK, () => { r.checked = !r.checked; if (r.checked) r.ok = true; change(); }, r.checked ? 'on' : ''),
        act('Excluir', NO, () => { if (!r.manual) a.removed = (a.removed || 0) + 1; a.refs.splice(i, 1); change(); })));
  }).filter(Boolean);
  const ol = el('ol', {}, ...cards);
  const done = a.refs.filter((r) => r.checked).length;
  const tool = (text, d, onclick, cls = '') => el('button', { className: 'sm ' + cls, onclick }, icon(d), text);
  const bar = el('div', { className: 'tools' },
    el('span', { className: 'n', textContent: `${done} de ${a.refs.length} conferidas` }),
    tool('Pendentes', 'M4 6h16M7 12h10M10 18h4', () => { pending = !pending; draw(); }, pending ? 'sel' : ''),
    tool('Original', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6', () => ol.classList.toggle('orig')),
    tool('Nova', 'M12 5v14M5 12h14', () => { a.refs.push({ raw: '', out: '', ok: false, manual: true }); pending = false; change();
      $('view').querySelector('li:last-child [contenteditable]')?.focus(); }));
  if (mcp) bar.append(tool('Completar', 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14M21 21l-5-5', () => fill(a), 'main'));
  return [bar, ol];
}

async function fill(a) {
  if (busy) return;
  busy = true;
  say('OpenAlex…');
  try {
    const { asked, found } = await complete(a.refs, call, (n, total) => say(`OpenAlex ${n} / ${total}`));
    say(asked ? `${found} sugestões em ${asked} consultadas` : 'Nada a completar');
  } catch (e) { console.error(e); say('A OpenAlex não respondeu'); }
  busy = false; keep(); draw();
}

async function lookup(a) {
  if (busy) return;
  busy = true;
  say('OpenAlex…');
  try {
    const n = await identify(a, call, instKey);
    say(n ? `${n} campos preenchidos pela OpenAlex` : 'A OpenAlex não tem o que falta');
  } catch (e) { console.error(e); say('A OpenAlex não respondeu'); }
  busy = false; keep(); draw();
}

// linha do artigo na planilha: escolhida à mão, ou reconhecida pelo DOI ou pelo título
// -1 é linha nova; -2, ainda sem escolha (fica fora do CSV, para não duplicar artigo)
const rowOf = (a) => {
  if (!corpus) return -1;
  if (a.row !== undefined) return a.row;
  const i = match(a, corpus.rows);
  return i < 0 ? -2 : i;
};

function meta(a) {
  const places = () => names(a.institutions).map((x) => x.replace(/,[^,]*$/, ''));
  const needles = { authors: () => names(a.authors), institutions: places };
  const item = (key, label) => el('div', { className: 'f' }, el('span', { textContent: label }),
    field('div', a[key] || '', (v) => { a[key] = v; }, { className: 'val' }),
    a[key] ? pin(a, needles[key] || (() => [a[key]])) : '');
  const box = el('div', { className: 'meta' }, item('title', 'Título'), item('authors', 'Autores'), item('institutions', 'Instituições'), item('year', 'Ano'), item('source', 'Revista'), item('doi', 'DOI'),
    el('div', { className: 'f' }, el('span', { textContent: 'Arquivo' }), el('div', { className: 'val fixed', textContent: a.name })));
  if (idFields(a) < 6) box.append(el('button', { type: 'button', className: 'lookup', onclick: () => lookup(a) },
    icon('M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14M21 21l-5-5'), 'OpenAlex'));
  if (!corpus) return [box];
  const sel = el('select', { onchange: (e) => { a.row = Number(e.target.value); keep(); draw(); } },
    el('option', { value: -2, textContent: 'Escolher…' }),
    el('option', { value: -1, textContent: 'Artigo novo (cria uma linha)' }),
    ...corpus.rows.map((r, i) => ({ r, i })).sort((x, y) => (y.r.Year - x.r.Year) || x.r.Title.localeCompare(y.r.Title))
      .map(({ r, i }) => el('option', { value: i, textContent: `${r.Year || ''} · ${r.Title}`.slice(0, 110) })));
  sel.value = rowOf(a);
  const row = corpus.rows[rowOf(a)];
  if (!row) return [box, el('label', { className: 'row' }, el('span', { textContent: 'Na planilha' }), sel)];
  const empty = ['Affiliations', 'Abstract', 'Author Keywords', 'References'].filter((h) => !String(row[h] || '').trim() || ($('swap').checked && valuesOf(a)[h]));
  const label = { Affiliations: 'instituições', Abstract: 'resumo', 'Author Keywords': 'palavras-chave', References: 'referências' };
  return [box, el('label', { className: 'row' }, el('span', { textContent: 'Na planilha' }), sel),
    el('div', { className: 'file', textContent: empty.length ? 'Vai preencher: ' + empty.map((h) => label[h]).join(', ') : 'Nada a preencher nesta linha' })];
}

// os quatro grupos de metadados: ícone, nome, o que foi achado
const ICONS = {
  id: 'M4 5h16v14H4zM8 10h3M8 14h8M14 10h2',
  resumo: 'M5 6h14M5 10h14M5 14h14M5 18h9',
  chaves: 'M4 12V5h7l9 9-7 7zM8 9h.01',
  refs: 'M6 4h13v16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 18a2 2 0 0 1 2-2h13',
};
const idFields = (a) => [a.title, a.authors, a.institutions, a.year, a.source, a.doi].filter(Boolean).length;
const TABS = [
  { name: 'Identificação', icon: ICONS.id, panel: meta, ok: (a) => idFields(a) === 6,
    value: (a) => `${idFields(a)} de 6`, note: (a) => a.doi ? 'com DOI' : 'sem DOI' },
  { name: 'Resumo', icon: ICONS.resumo, panel: panelResumo, ok: (a) => a.abstracts.some((x) => x.text),
    value: (a) => a.abstracts.filter((x) => x.text).length || '—', note: (a) => a.abstracts.filter((x) => x.text).map((x) => x.label).join(' · ') || 'não achado' },
  { name: 'Palavras-chave', icon: ICONS.chaves, panel: panelChaves, ok: (a) => a.keywords.some((k) => k.list.length),
    value: (a) => a.keywords.reduce((n, k) => n + k.list.length, 0) || '—', note: (a) => a.keywords.filter((k) => k.list.length).map((k) => k.label).join(' · ') || 'não achadas' },
  { name: 'Referências', icon: ICONS.refs, panel: panelRefs, ok: (a) => a.refs.length > 0,
    value: (a) => a.refs.length || '—', note: (a) => { const n = a.refs.filter((r) => !r.ok && !r.checked).length; return !a.refs.length ? 'não achadas' : n ? `${n} a conferir` : 'sem alertas'; } },
];

function drawList() {
  $('total').textContent = arts.length;
  $('list').replaceChildren(...arts.map((a, i) => el('button', { className: 'item' + (i === cur ? ' sel' : ''), onclick: () => { cur = i; close(); draw(); } },
    el('span', { className: 't', textContent: a.title }),
    el('span', { className: 'f', textContent: a.name }),
    el('span', { className: 'found' }, ...TABS.map((t) => {
      const g = icon(t.icon); g.classList.add('c' + TABS.indexOf(t)); g.classList.toggle('on', t.ok(a)); g.title = t.name; return g;
    })))));
}

function draw() {
  $('app').classList.toggle('empty', !arts.length);
  $('csv').hidden = $('report').hidden = !arts.length;
  $('sheet').querySelector('span').textContent = corpus ? `Planilha · ${corpus.rows.length}` : 'Planilha';
  $('swapbox').hidden = !corpus;
  cur = Math.min(cur, arts.length - 1);
  if (!arts.length) { cur = 0; $('view').replaceChildren(); $('list').replaceChildren(); $('total').textContent = ''; return; }
  drawList();
  const a = arts[cur];
  const tiles = TABS.map((t, i) => el('button', { className: 'tab c' + i + (i === tab ? ' sel' : '') + (t.ok(a) ? ' ok' : ''), onclick: () => { tab = i; draw(); } },
    el('span', { className: 'k' }, icon(t.icon), t.name),
    el('span', { className: 'num', textContent: t.value(a) }),
    el('span', { className: 'note', textContent: t.note(a) })));
  $('view').replaceChildren(
    el('div', { className: 'head' },
      field('h1', a.title, (v) => { a.title = v; drawList(); }),
      pin(a, () => [a.title]),
      el('button', { title: 'Baixar .md', onclick: () => save(slug(a.name) + '.md', markdown(a)) }, icon('M12 4v11m-4-4 4 4 4-4M5 20h14')),
      el('button', { title: 'Retirar', onclick: () => { close(); forget(a.name); arts.splice(cur, 1); keep(); draw(); } }, icon('M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12'))),
    el('div', { className: 'bar' }, ...tiles),
    el('section', {}, ...TABS[tab].panel(a)));
}

async function add(files) {
  const pdfs = [...files].filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  let failed = 0;
  for (const [k, f] of pdfs.entries()) {
    say(`${k + 1} / ${pdfs.length}`);
    try {
      const a = await read(f);
      await store(a.name, f);
      const i = arts.findIndex((x) => x.name === a.name);
      // o mesmo arquivo é lido de novo, a não ser que já tenha sido corrigido à mão
      if (i < 0) arts.push(a); else if (!arts[i].edited) arts[i] = a;
      cur = i < 0 ? arts.length - 1 : i;
      keep(); draw();
    } catch (e) { console.error(e); failed++; }
  }
  say(failed ? `${failed} PDF não lido` : '');
  $('f').value = '';
}

const valuesOf = (a) => {
  const who = scopusNames(names(a.authors), corpus?.rows), places = names(a.institutions);
  return {
  Authors: who.map((p) => p.short).join(', '), 'Author full names': who.map((p) => p.full).join('; '), Affiliations: places.join('; '),
  // com uma só instituição, ela vale para todos os autores
  'Authors with affiliations': places.length === 1 ? who.map((p) => `${p.short} (${places[0]})`).join('; ') : '',
  Title: a.title, Year: a.year, 'Source title': a.source, DOI: a.doi,
  Abstract: abstractOf(a), 'Author Keywords': keywordsOf(a),
  References: a.refs.map((r) => r.out.replace(/;/g, ',')).join('; '),
  };
};
$('csv').onclick = () => {
  // na troca, resumo e palavras-chave só entram em inglês, como o restante do corpus
  const swapOf = (a) => [...(a.abstracts.some((x) => x.label === 'Abstract' && x.text) ? ['Abstract'] : []),
    ...(a.keywords.some((k) => /^key/i.test(k.label) && k.list.length) ? ['Author Keywords'] : []), 'References'];
  const chosen = arts.filter((a) => rowOf(a) !== -2);
  const left = arts.length - chosen.length;
  say(left ? `${left} sem linha escolhida, fora do CSV` : '');
  const out = merge(corpus, chosen.map((a) => ({ row: rowOf(a), values: valuesOf(a), total: a.refs.length, swap: swapOf(a) })), $('swap').checked);
  save(corpus ? corpus.name.replace(/\.csv$/i, '') + '_completa.csv' : 'artigos.csv', toCSV(out.head, out.rows));
};
// o que a ferramenta achou e o que foi preciso corrigir, artigo por artigo
$('report').onclick = () => {
  const yes = (v) => v ? 'sim' : 'não';
  const rows = arts.map((a) => {
    const f = a.first || {}, n = (test) => a.refs.filter(test).length;
    return { 'Arquivo': a.name, 'Título': a.title, 'Autores encontrados': f.authors ?? '', 'Instituições encontradas': f.institutions ?? '',
      'Resumo encontrado': yes(f.abstract), 'Resumo corrigido': yes(a.absEdited),
      'Palavras-chave encontradas': f.keywords ?? '', 'Palavras-chave corrigidas': yes(a.kwEdited),
      'Referências extraídas': f.refs ?? '', 'Marcadas pela ferramenta': f.flagged ?? '',
      'Corrigidas à mão': n((r) => r.edited && !r.manual), 'Excluídas': a.removed || 0, 'Acrescentadas à mão': n((r) => r.manual),
      'Completadas pela OpenAlex': n((r) => r.from), 'Conferidas': n((r) => r.checked), 'Total final': a.refs.length };
  });
  save('relatorio_teste.csv', toCSV(Object.keys(rows[0]), rows));
};
$('sheet').onclick = () => $('s').click();
$('swap').onchange = draw;
$('s').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const data = parseCSV(await file.text());
  if (!data.head.includes('Title')) say('A planilha precisa da coluna Title');
  else {
    corpus = { name: file.name, ...data };
    for (const a of arts) delete a.row;
    keep();
    try { localStorage.setItem(KEY + '-corpus', JSON.stringify(corpus)); } catch {}
    say(''); draw();
  }
  $('s').value = '';
};
$('f').onchange = (e) => { add(e.target.files); };
for (const ev of ['dragover', 'dragleave', 'drop']) addEventListener(ev, (e) => {
  e.preventDefault();
  $('app').classList.toggle('over', ev === 'dragover');
  if (ev === 'drop') add(e.dataTransfer.files);
});
draw();
