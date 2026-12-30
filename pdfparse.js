import { normalizeTitle, titleSimilarity } from './util.js';
import { frontMatter } from './resumo.js';
const ABSTRACT_RE = /^(abstract|resumo|resumen|résumé)\b[\s.:—–-]*(.*)$/i;
const KEYWORDS_RE = /^(key\s*-?words?|palavras[\s-]*chave|palabras[\s-]*clave|mots[\s-]*clés|index terms)\s*[:—–-]\s*(.*)$/i;
const SECTION_RE = /^(\d+(\.\d+)*\.?\s+)?(introduction|introdução|introducción|background|methods?|método|metodologia|1\.?\s)/i;
const ACCENT_MARKS = {
    '´': {
        a: 'á',
        e: 'é',
        i: 'í',
        o: 'ó',
        u: 'ú',
        A: 'Á',
        E: 'É',
        I: 'Í',
        O: 'Ó',
        U: 'Ú',
        'ı': 'í'
    },
    '`': {
        a: 'à',
        e: 'è',
        i: 'ì',
        o: 'ò',
        u: 'ù',
        A: 'À',
        E: 'È',
        I: 'Ì',
        O: 'Ò',
        U: 'Ù'
    },
    'ˆ': {
        a: 'â',
        e: 'ê',
        i: 'î',
        o: 'ô',
        u: 'û',
        A: 'Â',
        E: 'Ê',
        I: 'Î',
        O: 'Ô',
        U: 'Û'
    },
    '^': {
        a: 'â',
        e: 'ê',
        i: 'î',
        o: 'ô',
        u: 'û',
        A: 'Â',
        E: 'Ê',
        I: 'Î',
        O: 'Ô',
        U: 'Û'
    },
    '˜': {
        a: 'ã',
        o: 'õ',
        n: 'ñ',
        A: 'Ã',
        O: 'Õ',
        N: 'Ñ'
    },
    '~': {
        a: 'ã',
        o: 'õ',
        n: 'ñ',
        A: 'Ã',
        O: 'Õ',
        N: 'Ñ'
    },
    '¨': {
        a: 'ä',
        e: 'ë',
        i: 'ï',
        o: 'ö',
        u: 'ü',
        A: 'Ä',
        E: 'Ë',
        I: 'Ï',
        O: 'Ö',
        U: 'Ü'
    }
};
export function normalizePdfText(input) {
    let s = input.replace(/\u00ad/g, '').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/([cC])\s*¸/g, (_m, c)=>c === 'C' ? 'Ç' : 'ç');
    s = s.replace(/([\p{L}çÇ])(\s*)((?:[´`ˆ^˜~¨]\s*)+)([aAeEiIoOuUı])/gu, (m, prev, gap, marks, base)=>{
        const list = marks.replace(/[^´`ˆ^˜~¨]/g, '');
        const joins = !gap || prev === 'ç' || prev === 'Ç';
        for(let i = list.length - 1; i >= 0; i--){
            const rep = ACCENT_MARKS[list[i]]?.[base];
            if (rep) return (joins ? prev : prev + gap) + rep;
        }
        return m;
    });
    return s;
}
const clean = (s)=>normalizePdfText(s).replace(/\s+/g, ' ').replace(/(\p{L})- (\p{Ll})/gu, '$1$2').trim();
function foldHeading(text) {
    const t = normalizePdfText(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const words = t.replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
    if (words.length > 0 && words.every((w)=>w.length === 1)) return words.join('');
    return words.join(' ');
}
const REF_HEADING_RE = /^(?:(?:\d+(?:\.\d+)*|[ivxlcdm]+)\.?\s+)?(?:references?|references? cited|works? cited|literature cited|cited literature|bibliography|bibliographie|bibliografia(?: consultada| citada| recomendada)?|referencias?(?: bibliograficas?| consultadas?| citadas?)?|obras? citadas?|references? (?:and )?notes?|notes? (?:and )?references?|references? (?:and )?bibliography|bibliography (?:and )?references?|referencias? e bibliografia|bibliografia e referencias?|referencias? e notas?)$/;
export function isReferenceHeading(text) {
    const raw = text.trim();
    if (!raw || raw.length > 90) return false;
    if (/(\.{3,}|…{1,})\s*\d+\s*$/.test(raw)) return false;
    const f = foldHeading(raw);
    // versalete: o PDF separa a primeira letra ("R EFERENCIAS")
    return REF_HEADING_RE.test(f) || (/^[\p{Lu}\d]/u.test(raw) && REF_HEADING_RE.test(f.replace(/\b([a-z]) (?=[a-z]{3,})/g, '$1')));
}
function splitKeywords(s) {
    return clean(s).replace(/\.$/, '').split(/\s*[;·•|]\s*|\s*,\s*(?![^()]*\))/).map((k)=>k.trim()).filter((k)=>k.length > 1 && k.length < 80);
}
export function splitReferences(lines) {
    return splitReferencesPaged(lines).map((r)=>r.text);
}
const PARTICLE = 'da|de|do|das|dos|e|y|van|von|der|den|la|le|del|di|du|ten|ter';
const AUTHOR_INITIAL_RE = new RegExp(`^(?:(?:${PARTICLE})\\s+)?\\p{Lu}[\\p{L}'’.-]+(?:\\s+(?:\\p{Lu}[\\p{L}'’.-]+|${PARTICLE}))*,\\s+\\p{Lu}(?:\\.|[\\p{Ll}]{1,3}\\b)`, 'u');
const AUTHOR_YEAR_RE = /^[(]?[\p{Lu}][\p{L}'’.,&:\s-]{1,90}\(\d{4}[a-z]?\)/u;
const UPPER_SURNAME_RE = /^(\p{Lu}{2,}[\p{L}'’-]*\s+){0,3}\p{Lu}{2,}[\p{L}'’-]*,\s+\p{Lu}/u;
const VANCOUVER_RE = /^\p{Lu}[\p{L}'’-]+\s+\p{Lu}{1,3}[,.]/u;
const AUTHOR_DOT_RE = new RegExp(`^(?:(?:${PARTICLE})\\s+)?\\p{Lu}[\\p{L}'’.-]+\\.\\s+\\p{Lu}\\.(?:\\s*\\p{Lu}\\.)*`, 'u');
const NUMBERED_RE = /^(\[\d+\]|\(\d+\)|\d{1,3}[.)])\s+\p{Lu}/u;
const ENDS_OK_RE = /[.\d)\]"”’']$/;
const ENDS_URL_RE = /(?:https?:\/\/|www\.)\S+$/i;
// recuo francês: a margem esquerda diz onde começa cada referência
function hangingStarts(lines, pages, xs) {
    if (xs.length !== lines.length || lines.length < 10) return null;
    const key = (i)=>pages[i] + (xs[i] < 250 ? 'e' : 'd');
    const base = new Map();
    for (const [i] of lines.entries()) {
        const same = lines.map((_, j)=>j).filter((j)=>key(j) === key(i));
        base.set(key(i), Math.min(...same.map((j)=>xs[j]).filter((x)=>same.filter((j)=>Math.abs(xs[j] - x) <= 2).length >= Math.min(3, same.length))));
    }
    const off = xs.map((x, i)=>x - base.get(key(i)));
    const starts = off.map((d)=>d <= 3);
    const n = starts.filter(Boolean).length;
    const indented = off.filter((d)=>d > 7 && d < 70).length;
    const upper = lines.filter((l, i)=>starts[i] && /^[\p{Lu}\[\d—–_]/u.test(l.trim())).length;
    const ok = n >= 5 && indented >= lines.length * 0.25 && n + indented >= lines.length * 0.9 && upper >= n * 0.98;
    return ok ? starts : null;
}
export function splitReferencesPaged(lines, pages = [], xs = []) {
    const out = [];
    let cur = '';
    let curPage = 0;
    const startsNew = (l, prev)=>{
        if (/^\[\d+\]/.test(l) || /^(_{3,}|[—–-]{3,})/.test(l)) return true;
        if (NUMBERED_RE.test(l)) return true;
        if (!prev) return false;
        // continuação: a linha anterior pede complemento
        if (/-$/.test(prev.trim()) || /^(En|In):?\s+\p{Lu}\./u.test(l)) return false;
        if (/\b(En|In):?\s+\p{Lu}\..*,\s*\p{Lu}\.$/u.test(prev.trim())) return false;
        if (/[,&]$|\bIn:$|\b(En|In):?\s+(\p{Lu}\.\s*)+$/u.test(prev.trim())) return false;
        if (/^(CD[ -]ROM|\p{Lu}\.\s*(\p{Lu}\.\s*)?\(\d{4})/u.test(l)) return false;
        if (/^\p{Lu}{4,}\.\s/u.test(l) && ENDS_OK_RE.test(prev)) return true;
        if (AUTHOR_YEAR_RE.test(l)) return true;
        const done = ENDS_OK_RE.test(prev) || ENDS_URL_RE.test(prev);
        if (!done) return false;
        if (/^\p{Lu}[\p{L}'’-]+,\s*\p{Lu};/u.test(l)) return true;
        return AUTHOR_INITIAL_RE.test(l) || UPPER_SURNAME_RE.test(l) || VANCOUVER_RE.test(l) || AUTHOR_DOT_RE.test(l);
    };
    const bracketed = lines.filter((l)=>/^\s*\[\d+\]/.test(l)).length >= 5;
    const hang = hangingStarts(lines, pages, xs);
    lines.forEach((raw, idx)=>{
        const l = normalizePdfText(raw).trim();
        if (!l) return;
        if (cur && (bracketed ? /^\[\d+\]/.test(l) : hang ? hang[idx] : startsNew(l, cur))) {
            out.push({
                text: clean(cur),
                page: curPage
            });
            cur = l;
            curPage = pages[idx] ?? 0;
        } else {
            if (!cur) curPage = pages[idx] ?? 0;
            cur = cur ? cur + ' ' + l : l;
        }
    });
    if (cur) out.push({
        text: clean(cur),
        page: curPage
    });
    const cleaned = out.map((r)=>({
            ...r,
            text: r.text.replace(/^(\[\d+\]|\(\d+\)|\d{1,3}[.)])\s*/, '')
        }));
    const AUTH = /^((?:\p{Lu}[\p{L}'’ -]+,\s*(?:\p{Lu}\.\s*)+;?\s*)+)/u;
    for(let i = 1; i < cleaned.length; i++){
        if (/^(_{3,}|[—–-]{3,})[.,]?\s*/.test(cleaned[i].text)) {
            const prev = AUTH.exec(cleaned[i - 1].text);
            if (prev) cleaned[i].text = cleaned[i].text.replace(/^(_{3,}|[—–-]{3,})[.,]?\s*/, prev[1].trim().replace(/;$/, '') + ' ');
        }
    }
    return cleaned.filter((r)=>r.text.length > 25);
}
export function parseArticle(lines) {
    const res = {
        authors: [],
        keywords: [],
        references: []
    };
    if (!lines.length) return res;
    const first = lines.filter((l)=>l.page === 1);
    const absIdx = lines.findIndex((l)=>ABSTRACT_RE.test(l.text.trim()));
    const head = first.filter((l)=>(absIdx < 0 ? true : lines.indexOf(l) < absIdx) && /\p{L}{3}/u.test(l.text) && !/^(art[íi]culos?|artigos?|original (paper|article)|research article)$/i.test(l.text.trim()) && !/^\p{Lu}{2,8}$/u.test(l.text.trim()));
    const maxSize = Math.max(...head.map((l)=>l.size), 0);
    const titleLines = head.filter((l)=>l.size >= maxSize - 0.6 && l.text.trim().length > 2 && !/^arxiv:/i.test(l.text));
    if (titleLines.length) {
        const firstIdx = head.indexOf(titleLines[0]);
        const block = [];
        for(let i = firstIdx; i < head.length; i++){
            if (i > firstIdx && /^(\p{Lu}\p{Ll}+ ){1,3}\p{Lu}\p{Ll}+, .+ (y|e|and|&) /u.test(head[i].text)) break;
            if (head[i].size >= maxSize - 0.6) block.push(head[i]);
            else break;
        }
        res.title = clean(block.map((l)=>l.text).join(' '));
        const after = head.slice(firstIdx + block.length);
        const parseNames = (t)=>clean(t.replace(/[\d*†‡§]+/g, '')).split(/\s*(?:;|,|\band\b|\be\b|&)\s*/i).map((a)=>a.trim()).filter((a)=>/^\p{Lu}[\p{L}.'’ -]{3,60}$/u.test(a) && a.split(' ').length >= 2);
        const AFFIL = /@|universi|institut|departa|school|faculd|centro|laborat|programa|pós|college|escola|\bof\b|^\d/i;
        for (const l of after.slice(0, 4)){
            if (AFFIL.test(l.text)) break;
            const names = parseNames(l.text);
            if (!names.length) break;
            res.authors.push(...names);
        }
    }
    Object.assign(res, frontMatter(lines));
    let refIdx = -1;
    lines.forEach((l, i)=>{
        if (isReferenceHeading(l.text)) refIdx = i;
    });
    if (refIdx >= 0) {
        const count = new Map();
        for (const l of lines){
            const k = l.text.trim();
            if (!count.has(k)) count.set(k, new Set());
            count.get(k).add(l.page);
        }
        const runningPages = new Map();
        for (const l of lines){
            const k = l.text.trim().replace(/\s+\d{1,4}$/, '').replace(/\d+/g, '#');
            if (k.replace(/[^\p{L}]/gu, '').length < 8 && !/\(#\)/.test(k)) continue;
            if (!runningPages.has(k)) runningPages.set(k, new Set());
            runningPages.get(k).add(l.page);
        }
        const sizeFreq = new Map();
        let inspected = 0;
        for(let i = refIdx + 1; i < lines.length && inspected < 40; i++){
            const tt = lines[i].text.trim();
            if (!tt || /^(p[áa]gina|page)?\s*\d{1,4}$/i.test(tt)) continue;
            const sz = Math.round((lines[i].size || 0) * 10) / 10;
            sizeFreq.set(sz, (sizeFreq.get(sz) ?? 0) + 1);
            inspected++;
        }
        let bodySize = 0;
        let best = 0;
        for (const [sz, n] of sizeFreq)if (n > best) {
            best = n;
            bodySize = sz;
        }
        const headingSize = lines[refIdx].size || 0;
        const body = [];
        const bodyPages = [];
        const bodyX = [];
        for(let i = refIdx + 1; i < lines.length; i++){
            const t = lines[i].text.trim();
            if (/^(appendix|ap[êe]ndice|anexos?|agradecimentos?|acknowledg\w*|supplement(?:ary|al)?|material suplementar|breve curr[íi]culo|curr[íi]culo|sobre os autores|sobre o autor|biografia|authors?'? contributions?|contribui[çc][õo]es dos autores|funding|financiamento|conflicts? of interest|conflitos? de interesses?|declarations?|declara[çc][õo]es)(\b[\s.:—–-].{0,40})?$/i.test(t)) break;
            if (/^(notas|notes)[\s.:]*$/i.test(t)) break;
            if (/^(publisher.s note|como citar|how to cite|libros de texto analizados)/i.test(t)) break;
            if (/^refer[êe]ncias dos trabalhos analisados/i.test(t)) continue;
            // bloco dos autores depois da lista
            if (body.length && /orcid\.org\/\d{4}/i.test(lines.slice(i + 1, i + 3).map((x) => x.text).join(' ')) && !/\(\d{4}|doi|https?:/i.test(t) && /@|^\p{Lu}\p{L}+( \p{Lu}\.?\p{L}*){1,4}$/u.test(t)) break;
            if (/orcid\.org\/\d{4}-/i.test(t) && /@/.test(t)) break;
            if (/^(recibido|received|accepted|aceptado|publicado)\s*:/i.test(t)) break;
            if (/^\p{Lu}[\p{L}. ]+\p{Lu}[\p{L}]+$/u.test(t) && /@|orcid/i.test(lines[i + 1]?.text || '')) break;
            if (/^(las? autor(as?|es)$|os? autor(es)?$|as autoras$|acerca de los autores|sobre os autores|sobre los autores|about the authors|autor(es)? de correspond|corresponding author|notes on contributors|submetido em|recebido em)/i.test(t)) break;
            if (/^(p[áa]gina|page)?\s*\d{1,4}$/i.test(t)) continue;
            if (!body.length && /^(bibliogr[áa]ficas?|citadas?|consultada|e notas|and notes)\s*$/i.test(foldHeading(t))) continue;
            if ((count.get(t)?.size ?? 0) >= 3 && t.length < 90) continue;
            if ((runningPages.get(t.replace(/\s+\d{1,4}$/, '').replace(/\d+/g, '#'))?.size ?? 0) >= 3 && t.length < 120) continue;
            const sz = lines[i].size || 0;
            if (body.length > 0 && headingSize > 0 && bodySize > 0 && sz >= headingSize - 0.2 && sz >= bodySize + 1.2 && t.length <= 90 && /^[\p{Lu}\d]/u.test(t) && !/[,;:.]$/.test(t) && !/^(\[\d+\]|\(\d+\)|\d{1,3}[.)])\s/.test(t)) {
                break;
            }
            body.push(t);
            bodyPages.push(lines[i].page);
            bodyX.push(lines[i].x);
        }
        const paged = splitReferencesPaged(body, bodyPages, bodyX);
        res.references = paged.map((r)=>r.text);
        res.referencePages = paged.map((r)=>r.page);
    }
    const text = lines.slice(0, 80).map((l)=>l.text).join(' ');
    const y = /(?:©|copyright|publicado|published|received|recebido|accepted|aceito)\D{0,25}\b(19[5-9]\d|20[0-4]\d)\b/i.exec(text);
    if (y) res.year = Number(y[1]);
    return res;
}
export function registryMatches(pdfTitle, pdfYear, reg) {
    const a = normalizeTitle(pdfTitle);
    const b = normalizeTitle(reg.title || '');
    if (!a || !b) return true;
    const contained = a.includes(b) || b.includes(a);
    if (!contained && titleSimilarity(pdfTitle, reg.title) < 0.85) return false;
    if (pdfYear && reg.year && Math.abs(pdfYear - reg.year) > 1) return false;
    return true;
}
export function mergeParsed(item, parsed) {
    if (!parsed) return item;
    const out = {
        ...item
    };
    if (!out.authors.length && parsed.authors.length) {
        out.authors = parsed.authors.map((n)=>{
            const parts = n.split(' ');
            let k = parts.length - 1;
            while(k > 1 && /^(di|del|della|van|von|der|den|la|le)$/.test(parts[k - 1]))k--;
            return {
                name: n,
                given: parts.slice(0, k).join(' '),
                family: parts.slice(k).join(' ')
            };
        });
    }
    if (!out.abstract && parsed.abstract) {
        out.abstract = parsed.abstract;
        out.abstractSource = 'pdf';
    }
    if (!out.keywords.length && parsed.keywords.length) out.keywords = parsed.keywords;
    if (parsed.references.length && !out.refPages?.length && (!out.references.length || parsed.references.length >= 0.7 * out.references.length)) {
        out.references = parsed.references;
        out.refPages = parsed.referencePages;
    }
    if (!out.year && parsed.year) out.year = parsed.year;
    return out;
}
