// Resumos e palavras-chave, em qualquer idioma, a partir das linhas do PDF.
const ABS = /^(abstract|resumo|resumen|summary|r[ée]sum[ée])(?![\p{L}])\s*[.:—–\-\p{S}•·]?\s*(.*)$/iu;
const KW = /^(key\s*-?\s*words?(?:\s*\/\s*palabras\s+clave)?|palavras\s*-?\s*chave|palabras\s*-?\s*clave|mots\s*-?\s*cl[ée]s|index terms)(?![\p{L}])\s*([:.—–\-\p{S}•]?)\s*(.*)$/iu;
const STOP = /^(\d+\.?\s+)?(introdu[çc][ãa]o|introducci[óo]n|introduction)\b|^\d+\s+\p{Lu}\p{Ll}|^(recebido|recibido|received|accepted|aceito|nota:|doi\b|https?:|\*|©)/iu;
const LANG = { abstract: 'Abstract', resumo: 'Resumo', resumen: 'Resumen', summary: 'Summary', resume: 'Résumé', résumé: 'Résumé' };

const flat = (s) => s.replace(/[\u2010-\u2015\u00ad]/g, '-').replace(/\s+/g, ' ').trim();
const join = (parts) => parts.join('\n')
  .replace(/(\p{Ll}) ?-\n(?=\p{Ll})/gu, '$1').replace(/\n/g, ' ')
  .replace(/\s+([,.;:])/g, '$1').replace(/\s+/g, ' ').trim();

export function frontMatter(lines) {
  const abstracts = [], keywords = [];
  const t = lines.map((l) => flat(l.text));
  const label = (i) => {
    const a = ABS.exec(t[i]);
    // rótulo de resumo: sozinho na linha ou seguido de pontuação / maiúscula
    if (a && (!a[2] || /^\S+\s*[.:—–\-\p{S}•·]/u.test(t[i]))) return ['abs', a];
    const k = KW.exec(t[i]);
    if (k && (k[2] || /[·•;]/.test(k[3]))) return ['kw', k];
    return null;
  };
  for (let i = 0; i < t.length; i++) {
    const hit = label(i);
    if (!hit) continue;
    const [kind, m] = hit;
    const first = kind === 'abs' ? m[2] : m[3];
    const parts = first ? [first] : [];
    let size = first ? lines[i].size : null;
    let prev = lines[i], gaps = [], skipped = 0;
    for (let j = i + 1; j < t.length && join(parts).length < (kind === 'abs' ? 4000 : 400); j++) {
      const l = lines[j], s = t[j];
      if (!s) continue;
      // frase ainda aberta: notas de rodapé e cabeçalhos no meio são pulados
      const open = kind === 'abs' && parts.length && !/[.!?]["”']?$/.test(parts[parts.length - 1]);
      if (label(j)) break;
      if (STOP.test(s)) { if (open && /^[*©]|^https?:/.test(s)) continue; break; }
      // o rótulo às vezes vem em corpo maior que o texto do resumo
      if (size === null || (parts.length === 1 && first && !/[.!?]$/.test(first))) size = l.size;
      if (Math.abs(l.size - size) > (open ? 0.3 : 1)) { if (open && ++skipped < 14) continue; break; }
      // cabeçalho corrido no topo da página seguinte
      if (open && l.page !== prev.page && s.endsWith('...')) continue;
      const gap = l.page === prev.page ? prev.y - l.y : null;
      if (kind === 'kw' && /[.]$/.test(join(parts))) break;
      if (kind === 'kw' && gap !== null && gap > size * 2) break;
      // parágrafo novo: espaço bem maior que o das linhas anteriores
      if (kind === 'abs' && gap > 0 && gaps.length > 1 && gap > Math.min(...gaps) * 1.7 && /[.!?]$/.test(join(parts))) break;
      if (gap > 0) gaps.push(gap);
      parts.push(s);
      prev = l;
    }
    const text = join(parts);
    const name = flat(m[1]);
    if (kind === 'abs' && text.length > 80) abstracts.push({ label: LANG[name.toLowerCase()] || name, text });
    if (kind === 'kw' && text) {
      const sep = /[;·•|]/.test(text) ? /\s*[;·•|]\s*/ : /,/.test(text) ? /\s*,\s*(?![^()]*\))/ : /\.\s+/;
      const list = text.replace(/\.$/, '').split(sep).map((k) => k.trim()).filter((k) => k.length > 1 && k.length < 90);
      keywords.push({ label: name, list });
    }
  }
  return { abstracts, keywords };
}
