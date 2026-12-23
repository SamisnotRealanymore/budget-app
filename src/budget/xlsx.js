// A small reader for .xlsx files (the "Download → Microsoft Excel" export of a
// Google Sheet). It runs entirely in the browser: the file never leaves the
// device. Only cell values and named ranges are read; formulas, formatting and
// anything else in the file are ignored.
import { unzipSync, strFromU8 } from 'fflate';

const MAX_BYTES = 40 * 1024 * 1024; // a budget sheet is a few MB at most

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) =>
  String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    }
    return ENT[e.toLowerCase()] ?? m;
  });
const attr = (tag, name) => {
  const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"'));
  return m ? decode(m[1]) : null;
};
/** all text inside <t> elements (rich text has several) */
const texts = (xml) => {
  let out = '';
  xml.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (m, t) => {
    out += decode(t);
    return m;
  });
  return out;
};

export function colIndex(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
export function parseRef(ref) {
  const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref);
  return m ? { c: colIndex(m[1]), r: +m[2] } : null;
}

/** Excel serial date → 'YYYY-MM-DD' (1900 date system, which Google Sheets uses). */
export function serialToISO(n) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1 || n > 2958465) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 10);
}

export function readWorkbook(bytes) {
  if (bytes.byteLength > MAX_BYTES) throw new Error('That file is too big to be your budget sheet.');
  let files;
  try {
    files = unzipSync(new Uint8Array(bytes), {
      filter: (f) =>
        /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name) &&
        f.originalSize < 200 * 1024 * 1024,
    });
  } catch {
    throw new Error(
      "That doesn't look like an Excel (.xlsx) file. In Google Sheets use File → Download → Microsoft Excel (.xlsx).",
    );
  }
  const get = (p) => (files[p] ? strFromU8(files[p]) : null);
  const wb = get('xl/workbook.xml');
  if (!wb)
    throw new Error(
      "That doesn't look like an Excel (.xlsx) file. In Google Sheets use File → Download → Microsoft Excel (.xlsx).",
    );

  const rels = {};
  (get('xl/_rels/workbook.xml.rels') || '').replace(/<Relationship\b[^>]*>/g, (tag) => {
    rels[attr(tag, 'Id')] = attr(tag, 'Target');
    return tag;
  });
  const shared = [];
  (get('xl/sharedStrings.xml') || '').replace(/<si>([\s\S]*?)<\/si>/g, (m, si) => {
    shared.push(texts(si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')));
    return m;
  });

  const sheetPaths = {};
  wb.replace(/<sheet\b[^>]*>/g, (tag) => {
    const target = rels[attr(tag, 'r:id')];
    if (target)
      sheetPaths[attr(tag, 'name')] = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    return tag;
  });
  const names = {};
  wb.replace(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g, (m, a, body) => {
    if (/localSheetId=/.test(a)) return m; // sheet-scoped names aren't used here
    const name = attr(' ' + a, 'name');
    const ref = decode(body).trim();
    const mm = /^(?:'((?:[^']|'')+)'|([^!]+))!(\$?[A-Z]+\$?\d+)(?::(\$?[A-Z]+\$?\d+))?$/.exec(ref);
    if (name && mm) {
      const a1 = parseRef(mm[3]),
        a2 = parseRef(mm[4] || mm[3]);
      names[name] = { sheet: (mm[1] || mm[2]).replace(/''/g, "'"), r1: a1.r, c1: a1.c, r2: a2.r, c2: a2.c };
    }
    return m;
  });

  const cache = {};
  function sheet(name) {
    if (cache[name]) return cache[name];
    const xml = sheetPaths[name] && get(sheetPaths[name]);
    if (!xml) return null;
    const cells = new Map();
    xml.replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (m, a, inner) => {
      const ref = parseRef(attr(' ' + a, 'r') || '');
      if (!ref || !inner) return m;
      const t = attr(' ' + a, 't');
      const v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
      let val = null;
      if (t === 's') val = shared[+v] ?? null;
      else if (t === 'inlineStr') val = texts(inner);
      else if (t === 'str') val = v != null ? decode(v) : null;
      else if (t === 'b') val = v === '1';
      else if (t === 'e') val = null;
      else if (v != null && v !== '') {
        const n = Number(v);
        val = Number.isFinite(n) ? n : null;
      }
      if (val !== null && val !== '') cells.set(ref.r * 16384 + ref.c, val);
      return m;
    });
    let maxRow = 0;
    cells.forEach((v, k) => {
      maxRow = Math.max(maxRow, Math.floor(k / 16384));
    });
    const s = { name, maxRow, get: (r, c) => cells.get(r * 16384 + c) ?? null };
    cache[name] = s;
    return s;
  }
  return { sheetNames: Object.keys(sheetPaths), names, sheet };
}
