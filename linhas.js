export function pageLines(items, page, pageWidth) {
    const rows = [];
    for (const it of items){
        if (!it.str || !it.str.trim() || !it.transform) continue;
        const y = Math.round(it.transform[5]);
        const size = Math.round((it.height || Math.abs(it.transform[3]) || 0) * 10) / 10;
        let row = rows.find((r)=>Math.abs(r.y - y) <= 2);
        if (!row) rows.push(row = {
            y,
            size,
            parts: []
        });
        row.size = Math.max(row.size, size);
        row.parts.push({
            x: it.transform[4],
            w: it.width || 0,
            s: it.str
        });
    }
    // junta os pedaços vizinhos (itálicos, sobrescritos) antes de procurar colunas
    for (const r of rows) {
        r.parts.sort((a, b)=>a.x - b.x);
        const seg = [];
        for (const p of r.parts) {
            const last = seg[seg.length - 1];
            if (last && p.x - (last.x + last.w) < 9) {
                last.s += (p.x - (last.x + last.w) > 1 ? ' ' : '') + p.s;
                last.w = Math.max(last.w, p.x + p.w - last.x);
            } else seg.push({ ...p });
        }
        r.merged = seg;
    }
    const mid = pageWidth / 2;
    const crosses = (p)=>p.x < mid - 10 && p.x + p.w > mid + 10;
    let twoCol = false;
    if (pageWidth > 0) {
        const all = rows.flatMap((r)=>r.parts).filter((p)=>p.w > 0);
        const segs = rows.flatMap((r)=>r.merged).filter((p)=>p.w > 0);
        const left = all.filter((p)=>p.x + p.w <= mid + 6).length;
        const right = all.filter((p)=>p.x >= mid - 6).length;
        const cross = segs.filter(crosses).length;
        twoCol = all.length >= 16 && left >= 8 && right >= 8 && cross <= segs.length * 0.3;
    }
    const toLine = (r)=>{
        const parts = [
            ...r.parts
        ].sort((a, b)=>a.x - b.x);
        return {
            text: parts.map((p)=>p.s).join(' ').replace(/\s+/g, ' ').trim(),
            size: r.size,
            page,
            y: r.y,
            x: Math.round(parts[0].x)
        };
    };
    if (!twoCol) {
        return rows.sort((a, b)=>b.y - a.y).map(toLine);
    }
    const ordered = rows.sort((a, b)=>b.y - a.y);
    const out = [];
    let segL = [];
    let segR = [];
    const flush = ()=>{
        out.push(...segL, ...segR);
        segL = [];
        segR = [];
    };
    for (const r of ordered){
        if (r.merged.some(crosses)) {
            flush();
            out.push(toLine(r));
            continue;
        }
        const l = r.parts.filter((p)=>p.x + p.w / 2 < mid);
        const rt = r.parts.filter((p)=>p.x + p.w / 2 >= mid);
        if (l.length) segL.push(toLine({
            ...r,
            parts: l
        }));
        if (rt.length) segR.push(toLine({
            ...r,
            parts: rt
        }));
    }
    flush();
    return out;
}
