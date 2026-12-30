// Completa só o que falta numa referência, consultando a OpenAlex; nada entra sem aceite
import { parseReference, formatScopus } from './refparse.js';

const FIELDS = ['source', 'volume', 'issue', 'pages', 'year'];
export const LABEL = { source: 'fonte', volume: 'v.', issue: 'n.', pages: 'pp.', year: 'ano' };

const lacks = (p) => p.authors.length && p.title && FIELDS.some((f) => !p[f]);
const sure = (m) => m.work && (m.match === 'exact' || (m.match === 'likely' && m.year_consistent !== false && m.author_consistent !== false));

export function missing(p, w) {
  if (p.year && w.year && p.year !== Number(w.year)) return null; // outra edição
  const from = { year: w.year };
  if (w.venue && !/^https?:/i.test(w.venue)) from.source = w.venue;
  if (w.type === 'article') Object.assign(from, { volume: w.volume, issue: w.issue, pages: w.pages });
  const add = {};
  for (const f of FIELDS) if (!p[f] && from[f]) add[f] = f === 'year' ? Number(from[f]) : String(from[f]).replace(/;/g, ',');
  return Object.keys(add).length ? { add, doi: w.doi || '' } : null;
}

export const apply = (ref) => formatScopus({ ...parseReference(ref.raw), ...ref.sug.add });

export async function complete(refs, call, progress) {
  const todo = refs.filter((r) => !r.edited && !r.manual && !r.from && lacks(parseReference(r.raw)));
  let found = 0, done = 0;
  for (let i = 0; i < todo.length; i += 25) {
    const batch = todo.slice(i, i + 25);
    const res = await call('resolve_references', { references: batch.map((r) => r.raw.slice(0, 600)) });
    for (const [k, m] of (res.results || []).entries()) {
      progress(++done, todo.length);
      if (!sure(m)) continue;
      const w = await call('get_work', { id: m.work.id });
      const sug = missing(parseReference(batch[k].raw), w);
      if (sug) { batch[k].sug = sug; found++; }
    }
  }
  return { asked: todo.length, found };
}

// Identificação do próprio artigo: pelo DOI ou pelo título; só entra no que está vazio
export async function identify(a, call, key) {
  let id = a.doi;
  if (!id) {
    const m = (await call('resolve_references', { references: [`${a.title} ${a.year}`.trim().slice(0, 600)] })).results?.[0];
    if (!m || !sure(m)) return 0;
    id = m.work.id;
  }
  const w = await call('get_work', { id });
  const places = new Map();
  for (const p of w.authors || []) for (const i of p.institutions || []) if (!places.has(key(i))) places.set(key(i), i);
  const from = {
    authors: (w.authors || []).map((p) => p.name).join('; '), institutions: [...places.values()].join('; '),
    year: w.year ? String(w.year) : '', source: w.venue && !/^https?:/i.test(w.venue) ? w.venue : '', doi: w.doi || '',
  };
  let n = 0;
  for (const f of Object.keys(from)) if (!a[f] && from[f]) { a[f] = from[f]; n++; }
  return n;
}
