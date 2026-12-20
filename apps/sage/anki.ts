// Flashcards → an Anki deck file (.apkg): a zip holding an Anki 2.1 collection (SQLite, schema 11) and an empty media
// list. Double-clicking it imports the deck into Anki with the cards new and unscheduled. No packages: bun:sqlite and a
// stored (uncompressed) zip.
import { Database } from "bun:sqlite";
import { createHash, randomBytes } from "node:crypto";

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
/** Card text (Markdown + $maths$) → Anki HTML: maths as MathJax \(…\) and \[…\], bold, line breaks. */
export const cardHtml = (s: string) => esc(s.trim())
  .replace(/\$\$([\s\S]+?)\$\$/g, "\\[$1\\]").replace(/(?<![\\$\d])\$((?:\\.|[^$\n\\])+?)\$(?!\d)/g, (all, m: string) => /\\[a-zA-Z]|[\^_{]|^\S(?:.*\S)?$/.test(m) ? `\\(${m}\\)` : all) // desktop md.ts's rule: "$5 or $6" is money
  .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return ~c >>> 0; };

/** A zip with every entry stored as is (Anki reads it; the collection is small). */
export function zip(files: [string, Uint8Array][]) {
  const parts: Uint8Array[] = [], dir: Uint8Array[] = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = new TextEncoder().encode(name), crc = crc32(data);
    const head = (size: number, sig: number) => { const b = new DataView(new ArrayBuffer(size)); b.setUint32(0, sig, true); return b; };
    const l = head(30, 0x04034b50);
    l.setUint16(4, 20, true); l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, n.length, true);
    const c = head(46, 0x02014b50);
    c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true);
    parts.push(new Uint8Array(l.buffer), n, data); dir.push(new Uint8Array(c.buffer), n);
    at += 30 + n.length + data.length;
  }
  const size = dir.reduce((s, d) => s + d.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Uint8Array(Buffer.concat([...parts, ...dir, new Uint8Array(end.buffer)]));
}

const SCHEMA = `CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);`;

/** The deck as .apkg bytes. Ids come from the clock, as Anki's own do, so two decks never collide. */
export function apkg(deckName: string, cards: { front: string; back: string }[], now = Date.now()) {
  const sec = Math.floor(now / 1000), did = now, mid = now + 1;
  const deck = (id: number, name: string) => ({ id, name, mod: sec, usn: -1, desc: "", dyn: 0, conf: 1, collapsed: false, extendNew: 10, extendRev: 50, newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] });
  const fld = (name: string, ord: number) => ({ name, ord, sticky: false, rtl: false, font: "Arial", size: 20, media: [] });
  const model = { id: mid, name: "Sage Basic", type: 0, mod: sec, usn: -1, sortf: 0, did, tags: [], vers: [], req: [[0, "any", [0]]], flds: [fld("Front", 0), fld("Back", 1)],
    tmpls: [{ name: "Card 1", ord: 0, qfmt: "{{Front}}", afmt: "{{FrontSide}}<hr id=answer>{{Back}}", did: null, bqfmt: "", bafmt: "" }],
    css: ".card{font-family:'Segoe UI',system-ui,sans-serif;font-size:20px;line-height:1.5;text-align:center;color:#18181b;background:#fff}.nightMode.card{color:#fafafa;background:#18181b}",
    latexPre: "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n", latexPost: "\\end{document}" };
  const dconf = { 1: { id: 1, name: "Default", mod: 0, usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, dyn: false,
    new: { bury: true, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 7], order: 1, perDay: 20, separate: true },
    lapse: { delays: [10], leechAction: 0, leechFails: 8, minInt: 1, mult: 0 }, rev: { bury: true, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, minSpace: 1, perDay: 200 } } };
  const conf = { activeDecks: [1], curDeck: 1, newSpread: 0, collapseTime: 1200, timeLim: 0, estTimes: true, dueCounts: true, curModel: null, nextPos: cards.length + 1, sortType: "noteFld", sortBackwards: false, addToCur: true };
  const db = new Database(":memory:");
  db.run(SCHEMA);
  db.query("INSERT INTO col VALUES (1,?,?,?,11,0,0,0,?,?,?,?,'{}')").run(sec, now, now, JSON.stringify(conf), JSON.stringify({ [mid]: model }),
    JSON.stringify({ 1: deck(1, "Default"), [did]: deck(did, deckName) }), JSON.stringify(dconf));
  const note = db.query("INSERT INTO notes VALUES (?,?,?,?,-1,'sage',?,?,?,0,'')"), card = db.query("INSERT INTO cards VALUES (?,?,?,0,?,-1,0,0,?,0,0,0,0,0,0,0,0,'')");
  cards.forEach((c, i) => {
    const front = cardHtml(c.front), plain = front.replace(/<[^>]+>/g, "");
    const csum = parseInt(createHash("sha1").update(plain).digest("hex").slice(0, 8), 16);
    note.run(now + 10 + i, randomBytes(8).toString("base64url"), mid, sec, `${front}\x1f${cardHtml(c.back)}`, plain, csum);
    card.run(now + 10 + i, now + 10 + i, did, sec, i + 1);
  });
  const bytes = db.serialize();
  db.close();
  return zip([["collection.anki2", new Uint8Array(bytes)], ["media", new TextEncoder().encode("{}")]]);
}
