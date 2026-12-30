// Autores e instituições lidos da primeira página do PDF
const NOT_NAME = /universi|facul|institu|journal|revista|zdm|educa|matem|mathemat|estat|estad[íi]st|statist|article|paper|issn|vol\.|resumo|resumen|abstract|brasil|brazil|espa[ñn]a|spain|chile|colombia|departament|sociedad|society|avances|investiga|recebido|accepted|published/i;
const NOT_PARTICLE = /(^|\s)(of|the|in|on|for|to|el|los|las|una|um|uma|na|no|nas|nos|em|en|por|para|com|con|with)(\s|$)/i;
const PARTICLE = /^(de|da|do|das|dos|del|la|van|von|y|di)$/i;
const key = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const clean = (s) => s.replace(/[\u2010\u2011]/g, '-').replace(/[\d*@†‡§¹²³]+/g, ' ').replace(/\s+/g, ' ').trim();

const isName = (s) => {
  const w = s.split(' ');
  return w.length >= 2 && w.length <= 7 && !NOT_NAME.test(s) && !NOT_PARTICLE.test(s) &&
    w.every((x) => PARTICLE.test(x) || /^\p{Lu}[\p{L}'’.-]*$/u.test(x)) && !PARTICLE.test(w[0]);
};
// NOME EM MAIÚSCULAS vira Nome
const cased = (s) => s !== s.toUpperCase() ? s : s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/ (De|Da|Do|Dos|Das|Del|Y) /g, (m) => m.toLowerCase());

export function readAuthors(lines, title = '') {
  const page = lines.filter((l) => l.page === 1);
  let end = page.findIndex((l) => /^(abstract|resumo|resumen|summary)(?![\p{L}])/iu.test(l.text.trim()));
  if (end < 0) end = Math.min(page.length, 14);
  const t = key(title), found = new Map();
  for (const l of page.slice(0, end)) {
    const text = clean(l.text);
    if (!text || (t && t.includes(key(text)) && key(text).split(' ').length > 3)) continue;
    const parts = text.split(/\s*[·•;,]\s*|\s+(?:y|e|and|&)\s+/u).map((p) => p.trim()).filter(Boolean);
    if (!parts.length || !parts.every(isName)) continue;
    // linha toda em maiúsculas costuma ser título; só vale se for curta
    if (text === text.toUpperCase() && text.split(' ').length > 5) continue;
    for (const p of parts) if (!found.has(key(p))) found.set(key(p), cased(p));
  }
  return [...found.values()];
}

const NEXT = '(?!Universi|University|Faculdade|Facultad)';
const INST = new RegExp(
  '(?<!(?:pela|pelo|by|por la|from the)\\s)(?:(?:Pontif[íi]cia)\\s+)?' +
  '(?:(?:Universidade|Universidad|Universitat|Universit[ée]|Universit[àa]|Faculdades?|Facultad|Instituto Federal|Instituto Superior|Centro Universit[áa]rio)' +
  `(?:\\s+${NEXT}(?:de|do|da|del|dos|das|la|las|y|e|\\p{Lu}[\\p{L}’'-]+))+` +
  "|(?:\\p{Lu}[\\p{L}-]+[ \\t])?University(?:\\s+of(?:\\s+\\p{Lu}[\\p{L}-]+)+)?)", 'gu');
const COUNTRY = { brasil: 'Brazil', brazil: 'Brazil', 'españa': 'Spain', spain: 'Spain', chile: 'Chile', colombia: 'Colombia', 'méxico': 'Mexico', mexico: 'Mexico', argentina: 'Argentina', portugal: 'Portugal', peru: 'Peru', 'perú': 'Peru', uruguay: 'Uruguay', italy: 'Italy', italia: 'Italy', 'united kingdom': 'United Kingdom', 'united states': 'United States', australia: 'Australia', germany: 'Germany', israel: 'Israel' };
export const instKey = (s) => key(s.split(',')[0]).replace(/\b(universidade|universidad|university|universitat)\b/g, 'univ').replace(/\b(de|do|da|del|of)\b /g, '');

export function readInstitutions(lines) {
  const page = lines.filter((l) => l.page === 1);
  let end = page.findIndex((l) => /^(abstract|resumo|resumen|summary)(?![\p{L}])/iu.test(l.text.trim()));
  if (end < 0) end = 0;
  const sizes = page.map((l) => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 10;
  // cabeçalho, notas de rodapé e o trecho depois de e-mail ou titulação
  let after = 0;
  const zone = page.filter((l, i) => {
    if (/@|e-?mail|^\W*(doutor|mestr|doctor|professor|profesor|docente)/i.test(l.text)) after = 8;
    return i < end || l.size < body - 0.4 || after-- > 0;
  });
  const text = zone.map((l) => l.text.trim()).join(' ').replace(/(\p{Ll}) ?- (?=\p{Ll})/gu, '$1').replace(/\s+/g, ' ');
  const found = new Map();
  for (const m of text.matchAll(INST)) {
    const name = m[0].replace(/(\s+(de|do|da|del|dos|das|la|las|y|e))+$/u, '').trim();
    if (name.split(' ').length < 2) continue;
    const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 60).split(/Universi|Faculdade|Facultad/)[0];
    const c = /\b(brasil|brazil|españa|spain|chile|colombia|méxico|mexico|argentina|portugal|per[uú]|uruguay|italy|italia|united kingdom|united states|australia|germany|israel)(?![\p{L}])/iu.exec(tail);
    const k = instKey(name), full = c ? `${name}, ${COUNTRY[c[1].toLowerCase()]}` : name;
    if (!found.has(k) || (c && !found.get(k).includes(','))) found.set(k, full);
  }
  return [...found.values()];
}

// "Nome Sobrenome" no padrão da planilha; quem já está no corpus mantém a grafia de lá
export function scopusNames(list, rows = []) {
  const known = new Map();
  for (const r of rows) {
    const full = String(r['Author full names'] || '').split(';').map((s) => s.trim()).filter(Boolean);
    const short = String(r.Authors || '').split(/(?<=\.),\s*|;\s*/).map((s) => s.trim()).filter(Boolean);
    if (full.length === short.length) full.forEach((f, i) => known.set(f, short[i]));
  }
  return list.map((name) => {
    const w = key(name).split(' ').filter((x) => x.length > 1);
    for (const [full, short] of known) {
      const [sur, given = ''] = full.split(',');
      const s = key(sur).split(' '), g = key(given).split(' ')[0];
      if (w.includes(s[0]) && g && w[0][0] === g[0]) return { short, full };
    }
    const p = name.split(' ');
    let cut = p.length - 1;
    if (/^(junior|júnior|filho|neto)$/i.test(p[cut]) && cut > 1) cut--;
    const sur = p.slice(cut).join(' ');
    const ini = p.slice(0, cut).filter((x) => !PARTICLE.test(x)).map((x) => x[0] + '.').join('');
    return { short: `${sur} ${ini}`.trim(), full: `${sur}, ${p.slice(0, cut).join(' ')}` };
  });
}
