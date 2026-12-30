export function uid() {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
export function nowIso() {
    return new Date().toISOString();
}
export function capitalize(s) {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
}
export function cleanText(s) {
    if (s == null) return '';
    return String(s).replace(/\s+/g, ' ').trim();
}
const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '–',
    mdash: '—',
    hellip: '…',
    eacute: 'é',
    egrave: 'è',
    ecirc: 'ê',
    aacute: 'á',
    agrave: 'à',
    acirc: 'â',
    atilde: 'ã',
    oacute: 'ó',
    ocirc: 'ô',
    otilde: 'õ',
    uacute: 'ú',
    ucirc: 'û',
    iacute: 'í',
    ccedil: 'ç',
    Eacute: 'É',
    Ccedil: 'Ç',
    Atilde: 'Ã',
    Otilde: 'Õ'
};
export function decodeEntities(s) {
    return s.replace(/&#x([0-9a-f]+);/gi, (_, h)=>String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d)=>String.fromCodePoint(parseInt(d, 10))).replace(/&([a-z]+);/gi, (m, name)=>NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()] ?? m);
}
export function stripHtml(input) {
    if (input == null) return '';
    let s = String(input);
    s = s.replace(/<\/(jats:p|p|jats:title|title|jats:sec|sec|div|li|jats:list-item)>/gi, ' ');
    s = s.replace(/<[^>]+>/g, '');
    s = decodeEntities(s);
    return cleanText(s);
}
export function abstractFromInvertedIndex(index) {
    if (!index || typeof index !== 'object') return '';
    const entries = Object.entries(index);
    const words = [];
    for (const [word, positions] of entries){
        if (!Array.isArray(positions)) continue;
        for (const pos of positions){
            if (typeof pos === 'number') words.push([
                pos,
                word
            ]);
        }
    }
    words.sort((a, b)=>a[0] - b[0]);
    return cleanText(words.map((w)=>w[1]).join(' '));
}
export function normalizeDoi(input) {
    if (input == null) return '';
    let doi = String(input).trim();
    doi = doi.replace(/^doi:\s*/i, '');
    doi = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    doi = doi.replace(/^https?:\/\/(dx\.)?doi\.org%2F/i, '');
    doi = decodeURIComponent(doi);
    doi = doi.replace(/[.,;:\s]+$/, '');
    if (!/^10\.\d{4,9}\/\S+$/.test(doi)) return '';
    return doi.toLowerCase();
}
export function extractDoisFromText(text) {
    const out = [];
    const seen = new Set();
    const matches = text.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g) ?? [];
    for (const raw of matches){
        const doi = raw.replace(/[.,;:)\]}]+$/, '');
        const norm = doi.toLowerCase();
        if (norm && !seen.has(norm)) {
            seen.add(norm);
            out.push(doi);
        }
    }
    return out;
}
export function initialsOf(given) {
    return given.split(/[\s\-.,]+/).filter((p)=>p && !/^(jr|sr|filho|neto|junior)$/i.test(p)).map((p)=>p[0].toUpperCase() + '.').join(' ');
}
const NAME_PARTICLES = new Set([
    'van',
    'von',
    'de',
    'del',
    'della',
    'der',
    'den',
    'di',
    'da',
    'das',
    'do',
    'dos',
    'du',
    'la',
    'le',
    'lo',
    'ten',
    'ter',
    'zu',
    'zur',
    'bin',
    'ibn',
    'al',
    'el'
]);
export function splitFullName(full) {
    const name = cleanText(full);
    if (!name) return {
        family: '',
        given: ''
    };
    if (name.includes(',')) {
        const [family, ...rest] = name.split(',');
        return {
            family: family.trim(),
            given: rest.join(',').trim()
        };
    }
    const parts = name.split(' ');
    if (parts.length === 1) return {
        family: parts[0],
        given: ''
    };
    let famStart = parts.length - 1;
    while(famStart > 1 && NAME_PARTICLES.has(parts[famStart - 1].toLowerCase()))famStart--;
    return {
        family: parts.slice(famStart).join(' '),
        given: parts.slice(0, famStart).join(' ')
    };
}
export function makeAuthor(name, given, family) {
    const n = cleanText(name);
    if (given || family) {
        const full = n || [
            given,
            family
        ].filter(Boolean).join(' ');
        return {
            name: full,
            ...given ? {
                given: cleanText(given)
            } : {},
            ...family ? {
                family: cleanText(family)
            } : {}
        };
    }
    const split = splitFullName(n);
    return {
        name: n,
        family: split.family,
        given: split.given
    };
}
export function authorFamily(a) {
    if (a.family) return a.family;
    return splitFullName(a.name).family;
}
export function authorGiven(a) {
    if (a.given) return a.given;
    if (a.family) return '';
    return splitFullName(a.name).given;
}
export function formatAuthorScopus(a) {
    const family = authorFamily(a);
    const given = authorGiven(a);
    const ini = initialsOf(given);
    if (family && ini) return `${family}, ${ini}`;
    return family || a.name || given;
}
export function formatAuthorFull(a) {
    const family = authorFamily(a);
    const given = authorGiven(a);
    if (family && given) return `${family}, ${given}`;
    return family || a.name || given;
}
export function formatAuthorsShort(authors, max = 3) {
    if (!authors.length) return '';
    const names = authors.slice(0, max).map((a)=>authorFamily(a) || a.name);
    const suffix = authors.length > max ? ' et al.' : '';
    return names.join(', ') + suffix;
}
export function asciiFold(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim();
}
export function normalizeTitle(s) {
    return asciiFold((s ?? '').toLowerCase()).replace(/\s+/g, ' ');
}
export function citationKeyBase(authors, year, title) {
    const first = authors[0] ? asciiFold(authorFamily(authors[0]) || authors[0].name).toLowerCase().split(' ').pop() ?? '' : '';
    const word = normalizeTitle(title).split(' ').find((w)=>w.length > 2) ?? '';
    const y = year ? String(year) : 'nd';
    return `${first || 'item'}${y}${word ? word : ''}`.replace(/[^a-z0-9]/g, '');
}
export function formatDoiUrl(doi) {
    if (!doi) return '';
    return `https://doi.org/${normalizeDoi(doi) || doi}`;
}
const LANGUAGE_NAMES = {
    en: 'English',
    pt: 'Portuguese',
    es: 'Spanish',
    fr: 'French',
    de: 'German',
    it: 'Italian',
    ru: 'Russian',
    zh: 'Chinese',
    ja: 'Japanese',
    ko: 'Korean',
    nl: 'Dutch',
    pl: 'Polish',
    tr: 'Turkish',
    sv: 'Swedish',
    ar: 'Arabic',
    und: 'Undetermined'
};
export function languageName(code) {
    if (!code) return '';
    const key = code.trim().toLowerCase().slice(0, 2);
    if (LANGUAGE_NAMES[key]) return LANGUAGE_NAMES[key];
    return code.trim().length > 2 ? capitalize(code.trim()) : code.trim().toUpperCase();
}
export function itemTypeLabel(type) {
    const labels = {
        journalArticle: 'Artigo de periódico',
        book: 'Livro',
        bookSection: 'Capítulo de livro',
        conferencePaper: 'Trabalho em evento',
        thesis: 'Tese/dissertação',
        report: 'Relatório',
        preprint: 'Preprint',
        webpage: 'Página web',
        other: 'Outro'
    };
    return labels[type] ?? 'Outro';
}
export function documentTypeLabel(type) {
    const labels = {
        journalArticle: 'Article',
        book: 'Book',
        bookSection: 'Book Chapter',
        conferencePaper: 'Conference Paper',
        thesis: 'Thesis',
        report: 'Report',
        preprint: 'Preprint',
        webpage: 'Web Page',
        other: 'Other'
    };
    return labels[type] ?? 'Other';
}
export function itemTypeFromString(raw, fallback = 'journalArticle') {
    const s = String(raw ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (!s) return fallback;
    if ([
        'journalarticle',
        'journal',
        'article',
        'articledejournal',
        'articlejournal',
        'journalpaper',
        'review',
        'magazinearticle',
        'newspaperarticle'
    ].includes(s)) return 'journalArticle';
    if ([
        'book',
        'bookwhole',
        'booksection',
        'chapter',
        'incollection',
        'inbook',
        'bookchapter',
        'bookpart'
    ].includes(s)) {
        return s === 'book' || s === 'bookwhole' ? 'book' : 'bookSection';
    }
    if ([
        'conferencepaper',
        'inproceedings',
        'proceedings',
        'conference',
        'paperconference',
        'proceedingsarticle',
        'proceedingspaper'
    ].includes(s)) return 'conferencePaper';
    if ([
        'thesis',
        'phdthesis',
        'mastersthesis',
        'dissertation',
        'thesisphd',
        'thesismaster'
    ].includes(s)) return 'thesis';
    if ([
        'report',
        'techreport',
        'reporttechnical',
        'standard'
    ].includes(s)) return 'report';
    if ([
        'preprint',
        'postedcontent',
        'articlepreprint'
    ].includes(s)) return 'preprint';
    if ([
        'webpage',
        'web',
        'blogpost',
        'computerprogram',
        'website',
        'online'
    ].includes(s)) return 'webpage';
    return fallback;
}
export function newItem(partial = {}) {
    const ts = nowIso();
    return {
        id: uid(),
        itemType: 'journalArticle',
        title: '',
        authors: [],
        year: null,
        keywords: [],
        keywordsPlus: [],
        concepts: [],
        subjects: [],
        topics: [],
        references: [],
        referencedWorks: [],
        affiliations: [],
        institutions: [],
        countries: [],
        citedByCount: null,
        referenceCount: null,
        tags: [],
        attachments: [],
        annotations: [],
        created: ts,
        modified: ts,
        ...partial
    };
}
export function itemHasPdf(item) {
    return item.attachments.length > 0;
}
export function uniqueStrings(list) {
    const seen = new Set();
    const out = [];
    for (const raw of list){
        const s = cleanText(raw);
        if (!s) continue;
        const key = s.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(s);
    }
    return out;
}
export function splitTags(input) {
    return uniqueStrings(input.split(/[;\n]+/).map((s)=>s.trim()).filter(Boolean));
}
export function splitKeywordInput(input) {
    return uniqueStrings(input.split(/[;\n]+/).map((s)=>s.replace(/^,+|,+$/g, '').trim()).filter(Boolean));
}
export function titleSimilarity(a, b) {
    const na = normalizeTitle(a);
    const nb = normalizeTitle(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    const ta = new Set(na.split(' '));
    const tb = new Set(nb.split(' '));
    let inter = 0;
    for (const t of ta)if (tb.has(t)) inter++;
    const union = new Set([
        ...ta,
        ...tb
    ]).size;
    return union ? inter / union : 0;
}
export function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
export function formatDateShort(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}
let regionDisplay;
export function countryName(code) {
    const raw = String(code || '').trim();
    if (!raw) return '';
    if (regionDisplay === undefined) {
        try {
            regionDisplay = typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([
                'pt-BR'
            ], {
                type: 'region'
            }) : null;
        } catch  {
            regionDisplay = null;
        }
    }
    if (regionDisplay && /^[A-Za-z]{2}$/.test(raw)) {
        try {
            const out = regionDisplay.of(raw.toUpperCase());
            if (out && out.toUpperCase() !== raw.toUpperCase()) return out;
        } catch  {}
    }
    return raw;
}
export function tagColorIndex(label) {
    let h = 0;
    for (const ch of label.trim().toLowerCase())h = h * 31 + ch.codePointAt(0) >>> 0;
    return h % 6;
}
export function canonicalPdfName(item, fallbackName) {
    const authors = item.authors ?? [];
    const title = cleanText(item.title ?? '');
    let base = '';
    if (authors.length > 0 || item.year != null) {
        base = citationKeyBase(authors, item.year, title);
    } else {
        const source = title || String(fallbackName || '').replace(/\.pdf$/i, '');
        base = asciiFold(source).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').split('-').filter(Boolean).slice(0, 4).join('-');
    }
    return `${base || 'anexo'}.pdf`;
}
export function isShoutyTitle(title) {
    const letters = (title.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
    if (letters < 8) return false;
    const upper = (title.match(/[A-ZÀ-Þ]/g) ?? []).length;
    return upper / letters >= 0.7 && (title.match(/\b[A-ZÀ-Þ]{3,}\b/g) ?? []).length >= 2;
}
const KEEP_UPPER = new Set([
    'A',
    'I',
    'O',
    'E',
    'DE',
    'DA',
    'DO',
    'EM',
    'NO',
    'NA',
    'POR',
    'PARA',
    'COM',
    'OU',
    'EUA',
    'USA',
    'UK',
    'US',
    'ONU',
    'UE',
    'OCDE',
    'OECD',
    'IBGE',
    'CAPES',
    'SUS',
    'PIB',
    'IA',
    'AI',
    'TI',
    'PDF',
    'DOI',
    'R',
    'COVID',
    'MDPI',
    'PLOS',
    'IEEE',
    'ACM',
    'CNPQ',
    'DNA',
    'RNA',
    'GIS',
    'API'
]);
export function fixTitleCase(title) {
    const s = cleanText(title);
    if (!s) return s;
    if (!isShoutyTitle(s)) return capitalize(s);
    const isAcronym = (w)=>KEEP_UPPER.has(w) || /^\d+[A-Z]?$/.test(w);
    let first = true;
    return s.split(' ').map((raw)=>{
        if (!raw) return raw;
        const m = raw.match(/^([("'\[“‘]*)(.*?)([)"'\]”’.,;:!?]*)$/);
        if (!m) return raw;
        const [, pre, core, suf] = m;
        if (!core) return raw;
        const fixed = core.split('-').map((part)=>{
            if (!part) return part;
            return isAcronym(part) ? part : part.toLowerCase();
        }).join('-');
        const out = first ? capitalize(fixed) : fixed;
        first = false;
        return pre + out + suf;
    }).join(' ');
}
