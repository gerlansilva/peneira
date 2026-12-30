// Mostra no PDF o trecho de onde veio cada informação
const mem = new Map();
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('peneira-pdf', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('f');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (mode, f) => {
  const d = await db();
  return new Promise((ok, no) => { const q = f(d.transaction('f', mode).objectStore('f')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
};
export async function store(name, file) { mem.set(name, file); try { await run('readwrite', (s) => s.put(file, name)); } catch {} }
export async function forget(name) { mem.delete(name); try { await run('readwrite', (s) => s.delete(name)); } catch {} }
const load = async (name) => { if (mem.has(name)) return mem.get(name); try { return await run('readonly', (s) => s.get(name)); } catch {} };

// só letras e números: assim hifenização, acentos e espaços não atrapalham a busca
export const norm = (s) => String(s || '').normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/\p{M}/gu, '');

// devolve, para uma página, os pedaços de item onde aparecem as agulhas
export function locate(items, needles) {
  let text = '';
  const spans = items.map((it) => { const n = norm(it.str), from = text.length; text += n; return { from, to: text.length }; });
  const ranges = [];
  let score = 0;
  for (const raw of needles) {
    const n = norm(raw);
    if (n.length < 3) continue;
    const step = 28;
    const chunks = n.length <= step ? [n] : Array.from({ length: Math.ceil(n.length / step) }, (_, i) => n.substr(Math.min(i * step, n.length - step), step));
    for (const c of chunks) {
      const at = text.indexOf(c);
      if (at >= 0) { ranges.push([at, at + c.length]); score += c.length; }
    }
  }
  const hits = [];
  spans.forEach((s, i) => {
    for (const [a, b] of ranges) {
      const from = Math.max(a, s.from), to = Math.min(b, s.to);
      if (from < to) hits.push({ i, a: (from - s.from) / (s.to - s.from), b: (to - s.from) / (s.to - s.from) });
    }
  });
  return { hits, score };
}

let box, doc, token = 0;
export function close() { token++; box?.remove(); box = null; doc?.destroy(); doc = null; }

export async function show(pdfjs, name, needles, { fromEnd = false, say } = {}) {
  close();
  const mine = token;
  const file = await load(name);
  if (!file) return say('Adicione o PDF de novo para ver o trecho');
  say('');
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const d = await task.promise;
  if (mine !== token) return task.destroy();
  doc = task;
  const order = Array.from({ length: d.numPages }, (_, i) => fromEnd ? d.numPages - i : i + 1);
  let best = { n: 1, score: 0 };
  for (const n of order) {
    const { items } = await (await d.getPage(n)).getTextContent();
    const { score } = locate(items, needles);
    if (score > best.score) best = { n, score };
  }
  if (mine !== token) return;
  if (!best.score) say('Este dado não está no texto do PDF');

  const mk = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || '' });
  box = mk('div', 'viewer');
  const prev = mk('button', '', '‹'), next = mk('button', '', '›'), x = mk('button', '', '✕'), where = mk('span', 'n');
  prev.title = 'Página anterior'; next.title = 'Próxima página'; x.title = 'Fechar';
  const head = mk('div', 'vh'), body = mk('div', 'vb'), sheet = mk('div', 'pg');
  head.append(prev, where, next, x); body.append(sheet); box.append(head, body);
  document.body.append(box);
  let n = best.n, turn = 0;
  const paint = async () => {
    const t = ++turn;
    const page = await d.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const width = body.clientWidth - 20, scale = width / base.width, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vp = page.getViewport({ scale }), canvas = mk('canvas', '');
    canvas.width = vp.width * dpr; canvas.height = vp.height * dpr;
    canvas.style.width = vp.width + 'px'; canvas.style.height = vp.height + 'px';
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp, transform: [dpr, 0, 0, dpr, 0, 0] }).promise;
    const { items } = await page.getTextContent();
    if (t !== turn || mine !== token) return;
    sheet.replaceChildren(canvas);
    for (const h of locate(items, needles).hits) {
      const it = items[h.i], m = pdfjs.Util.transform(vp.transform, it.transform);
      const tall = Math.hypot(m[2], m[3]), w = it.width * scale, mark = mk('i', 'hl');
      Object.assign(mark.style, { left: m[4] + w * h.a + 'px', top: m[5] - tall * 0.9 + 'px', width: w * (h.b - h.a) + 'px', height: tall * 1.15 + 'px' });
      sheet.append(mark);
    }
    where.textContent = `${n} / ${d.numPages}`;
    prev.disabled = n === 1; next.disabled = n === d.numPages;
    sheet.querySelector('.hl')?.scrollIntoView({ block: 'center' });
  };
  prev.onclick = () => { n--; paint(); };
  next.onclick = () => { n++; paint(); };
  x.onclick = close;
  await paint();
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
