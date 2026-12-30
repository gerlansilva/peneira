// Planilha do corpus (CSV no padrão Scopus): ler, casar artigos e gravar
export function parseCSV(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  const t = text.replace(/^\ufeff/, '');
  const first = t.slice(0, t.indexOf('\n') + 1 || t.length);
  const sep = first.split(';').length > first.split(',').length ? ';' : ',';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); rows.push([]); cell = ''; }
    else cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return { head: head || [], rows: body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))) };
}

const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
export const toCSV = (head, rows) => '\ufeff' + [head.map(q).join(','), ...rows.map((r) => head.map((h) => q(r[h])).join(','))].join('\r\n');

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const normDoi = (s) => String(s || '').toLowerCase().replace(/^.*?(10\.)/, '$1').replace(/[.,;)\s]+$/, '');

// devolve o índice da linha do artigo, ou -1
export function match(art, rows) {
  const d = normDoi(art.doi);
  if (d) { const i = rows.findIndex((r) => normDoi(r.DOI) === d); if (i >= 0) return i; }
  const t = norm(art.title);
  if (t.split(' ').length < 3) return -1;
  const words = new Set(t.split(' '));
  return rows.findIndex((r) => {
    const u = norm(r.Title);
    if (!u) return false;
    const other = new Set(u.split(' '));
    const common = [...words].filter((w) => other.has(w)).length;
    return t === u || common / (words.size + other.size - common) >= 0.8;
  });
}

const BASE = ['Authors', 'Author full names', 'Affiliations', 'Authors with affiliations', 'Title', 'Year', 'Source title', 'DOI', 'Abstract', 'Author Keywords', 'References'];

// preenche o que está vazio (e, com swap, troca pelo que veio do PDF); artigo sem linha entra como linha nova
export function merge(corpus, arts, swap = false) {
  const head = corpus ? [...corpus.head] : [];
  for (const h of BASE) if (!head.includes(h)) head.push(h);
  const rows = (corpus?.rows || []).map((r) => ({ ...r }));
  for (const a of arts) {
    let row = a.row >= 0 ? rows[a.row] : null;
    if (!row) rows.push(row = {});
    let wrote = false;
    for (const h of BASE) {
      const empty = !String(row[h] || '').trim();
      if (a.values[h] && (empty || (swap && a.swap.includes(h)))) { row[h] = a.values[h]; wrote ||= h === 'References'; }
      else row[h] ??= '';
    }
    if (wrote && head.includes('Total References')) row['Total References'] = a.total;
  }
  return { head, rows };
}
