// Adds a GPOS type-2 PairAdjustment (kern feature) to TestTracking3.ttf.
// The original GPOS blob is preserved byte-for-byte so the variable tracking
// (trak feature / type-9 extension lookups) keeps working unchanged.
import fs from 'node:fs';

const SRC = '/workspace/test/fonts/TestTracking3.ttf';
const DST = '/workspace/test/fonts/TestTracking3.ttf';
const data = fs.readFileSync(SRC);

const u16 = o => data.readUInt16BE(o);
const u32 = o => data.readUInt32BE(o);
const wtag = o => data.toString('latin1', o, o + 4);

// ---------- read sfnt directory ----------
const sfntVersion = data.subarray(0, 4);
const numTables = u16(4);
const records = [];
for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    records.push({
        tag: wtag(rec),
        checksum: u32(rec + 4),
        offset: u32(rec + 8),
        length: u32(rec + 12)
    });
}
const byTag = Object.fromEntries(records.map(r => [r.tag, r]));
const gposRec = byTag.GPOS;
const gposBase = gposRec.offset;
const gposLen = gposRec.length;

// glyph ids
const gid = {
    A: 36, L: 47, T: 55, V: 57, W: 58, e: 72, o: 82
};

// pair kerning values, identical to the existing legacy `kern` table
const pairs = [
    { left: gid.A, right: gid.V, value: -152 },
    { left: gid.A, right: gid.W, value: -76 },
    { left: gid.L, right: gid.T, value: -152 },
    { left: gid.T, right: gid.e, value: -227 },
    { left: gid.T, right: gid.o, value: -227 }
];

// ---------- little byte builder ----------
class Builder {
    constructor() { this.bytes = []; }
    u16(v) {
        if (v < 0) v = v & 0xffff;
        this.bytes.push((v >> 8) & 0xff, v & 0xff);
    }
    u32(v) {
        if (v < 0) v = v >>> 0;
        this.bytes.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
    }
    tag(s) { for (const c of s) this.bytes.push(c.charCodeAt(0)); }
    raw(buf) { for (const b of buf) this.bytes.push(b); }
    align2() { if (this.bytes.length % 2) this.bytes.push(0); }
    patch16(at, v) {
        if (v < 0) v = v & 0xffff;
        this.bytes[at] = (v >> 8) & 0xff;
        this.bytes[at + 1] = v & 0xff;
    }
    get buffer() { return Buffer.from(this.bytes); }
}

// ---------- build the new pair-positioning lookup blob ----------
// coverage: format 1, three left glyphs sorted
const coverageGlyphs = [...new Set(pairs.map(p => p.left))].sort((a, b) => a - b);
// pairSets grouped per coverage glyph, in coverage order
const pairSets = coverageGlyphs.map(g => pairs.filter(p => p.left === g));

const lookup = new Builder();
// Lookup table header (6 bytes) + one subtable offset
const lookupHeaderLen = 6;
lookup.u16(2);                       // lookupType = 2 (PairAdjustment)
lookup.u16(0);                       // lookupFlag
lookup.u16(1);                       // subTableCount
const subOffsetPos = lookup.bytes.length;
lookup.u16(0);                       // placeholder subtableOffset (from lookup start)

// ---- PairPos subtable (format 1) ----
const subStart = lookup.bytes.length;
lookup.u16(1);                       // posFormat = 1
const coverageOffsetPos = lookup.bytes.length;
lookup.u16(0);                       // placeholder coverage offset (from subtable start)
lookup.u16(0x0004);                  // valueFormat1 = X_ADVANCE
lookup.u16(0x0000);                  // valueFormat2 = empty
const pairSetCountPos = lookup.bytes.length;
lookup.u16(pairSets.length);         // pairSetCount
const pairSetOffsetPositions = [];
for (let i = 0; i < pairSets.length; i++) {
    pairSetOffsetPositions.push(lookup.bytes.length);
    lookup.u16(0);                   // placeholder pairSet offset (from subtable start)
}

// coverage table
const coverageStart = lookup.bytes.length;
lookup.patch16(coverageOffsetPos, coverageStart - subStart);
lookup.u16(1);                       // coverage format 1
lookup.u16(coverageGlyphs.length);
for (const g of coverageGlyphs) lookup.u16(g);

// pair sets
pairSets.forEach((set, i) => {
    lookup.align2();
    const setStart = lookup.bytes.length;
    lookup.patch16(pairSetOffsetPositions[i], setStart - subStart);
    lookup.u16(set.length);          // pairValueCount
    for (const p of set) {
        lookup.u16(p.right);         // second glyph
        lookup.u16(p.value);         // value1.xAdvance (valueFormat1 = X_ADVANCE)
        // value2 empty
    }
});
lookup.patch16(subOffsetPos, subStart); // subtable offset from lookup start
const newLookupBytes = lookup.buffer;
console.log('new lookup size:', newLookupBytes.length, 'bytes');
console.log('coverage glyphs:', coverageGlyphs);

// ---------- build the new GPOS table ----------
const gpos = new Builder();
// header (GPOS 1.1, 10 bytes)
gpos.u32(0x00010001);
const scriptListOffPos = gpos.bytes.length; gpos.u16(0);
const featureListOffPos = gpos.bytes.length; gpos.u16(0);
const lookupListOffPos = gpos.bytes.length; gpos.u16(0);
gpos.u32(0);                          // featureVariationsOffset = 0

// ScriptList
const scriptListStart = gpos.bytes.length;
gpos.patch16(scriptListOffPos, scriptListStart);
gpos.u16(1);                          // scriptCount
// ScriptRecord (tag + offset from ScriptList start)
gpos.tag('latn');
const scriptRecordOffPos = gpos.bytes.length; gpos.u16(0);
const scriptTableStart = gpos.bytes.length;
gpos.patch16(scriptRecordOffPos, scriptTableStart - scriptListStart);
gpos.u16(4);                          // defaultLangSysOffset (from ScriptTable start)
gpos.u16(0);                          // langSysCount
// LangSys
const langSysStart = gpos.bytes.length;
gpos.u16(0);                          // lookupOrder
gpos.u16(0xffff);                     // reqFeatureIndex = none
gpos.u16(2);                          // featureIndexCount: kern + trak
gpos.u16(0);                          // feature index 0 = kern
gpos.u16(1);                          // feature index 1 = trak

// FeatureList (tags alphabetical: kern before trak)
const featureListStart = gpos.bytes.length;
gpos.patch16(featureListOffPos, featureListStart);
gpos.u16(2);                          // featureCount
const featureRecordOffPositions = [];
gpos.tag('kern'); featureRecordOffPositions.push(gpos.bytes.length); gpos.u16(0);
gpos.tag('trak'); featureRecordOffPositions.push(gpos.bytes.length); gpos.u16(0);
const featureTableStarts = [];
for (let i = 0; i < 2; i++) {
    const fs = gpos.bytes.length;
    featureTableStarts.push(fs);
    gpos.patch16(featureRecordOffPositions[i], fs - featureListStart);
    gpos.u16(0);                      // featureParams offset = null
    if (i === 0) {
        gpos.u16(1);                  // kern -> new pair lookup only
        gpos.u16(4);                  // lookupListIndex 4
    } else {
        gpos.u16(2);                  // trak -> original extension lookups
        gpos.u16(0);
        gpos.u16(1);
    }
}

// LookupList
const lookupListStart = gpos.bytes.length;
gpos.patch16(lookupListOffPos, lookupListStart);
gpos.u16(5);                          // lookupCount
const oldLookupListRel = u16(gposBase + 8);
const oldLookupListAbs = gposBase + oldLookupListRel;
const oldLookupOffsets = [];
for (let i = 0; i < 4; i++) oldLookupOffsets.push(u16(oldLookupListAbs + 2 + i * 2));

// The preserved blob begins right after the five lookup-offset records (10 bytes).
// LookupList offsets are relative to the LookupList start.
const blobStart = lookupListStart + 2 + 5 * 2;
// Original lookups: their position relative to the preserved blob start is unchanged.
const oldLookupBlobRelative = oldLookupOffsets.map(off => oldLookupListRel + off);
for (const rel of oldLookupBlobRelative) {
    gpos.u16(blobStart + rel - lookupListStart);
}
// 5th lookup (new pair adjustment) sits after the preserved blob; patched later.
const newLookupRecordPos = gpos.bytes.length;
gpos.u16(0);

// preserve the entire original GPOS blob as a self-contained unit
if (gpos.bytes.length !== blobStart) throw new Error('blob position mismatch');
gpos.raw(data.subarray(gposBase, gposBase + gposLen));

// append the new pair lookup (2-byte aligned)
gpos.align2();
const newLookupGposOffset = gpos.bytes.length;
gpos.patch16(newLookupRecordPos, newLookupGposOffset - lookupListStart);
gpos.raw(newLookupBytes);
gpos.align2();

const newGpos = gpos.buffer;
console.log('new GPOS size:', newGpos.length, 'bytes (was', gposLen + ')');

// ---------- reassemble the sfnt ----------
function checksum(buf) {
    let sum = 0;
    const padded = (buf.length + 3) & ~3;
    for (let i = 0; i < padded; i += 4) {
        sum = (sum + (
            ((buf[i] || 0) << 24) |
            ((buf[i + 1] || 0) << 16) |
            ((buf[i + 2] || 0) << 8) |
            (buf[i + 3] || 0)
        )) >>> 0;
    }
    return sum >>> 0;
}

const tableBlobs = records.map(r => {
    if (r.tag === 'GPOS') return newGpos;
    return Buffer.from(data.subarray(r.offset, r.offset + r.length));
});
const tagToBlob = Object.fromEntries(records.map((r, i) => [r.tag, tableBlobs[i]]));

// header: 12 bytes + 16 bytes per record; table data begins on 4-byte boundary
let offset = 12 + numTables * 16;
while (offset % 4) offset++;
const newRecords = records.map((r, i) => {
    const blob = tableBlobs[i];
    const rec = { tag: r.tag, checksum: checksum(blob), offset, length: blob.length };
    offset += blob.length;
    while (offset % 4) offset++;
    return rec;
});

const fileSize = offset;
const out = Buffer.alloc(fileSize);
sfntVersion.copy(out, 0);
out.writeUInt16BE(numTables, 4);
const highestPower = 2 ** Math.floor(Math.log2(numTables));
out.writeUInt16BE(16 * highestPower, 6);
out.writeUInt16BE(Math.floor(Math.log2(highestPower)), 8);
out.writeUInt16BE(numTables * 16 - 16 * highestPower, 10);

// table records sorted alphabetically by tag
const sortedRecs = [...newRecords].sort((a, b) => (a.tag < b.tag ? -1 : 1));
sortedRecs.forEach((r, i) => {
    const rec = 12 + i * 16;
    out.write(r.tag, rec, 'latin1');
    out.writeUInt32BE(r.checksum, rec + 4);
    out.writeUInt32BE(r.offset, rec + 8);
    out.writeUInt32BE(r.length, rec + 12);
});
for (const r of newRecords) {
    tagToBlob[r.tag].copy(out, r.offset);
}

// head.checkSumAdjustment over the whole file
const headRec = newRecords.find(r => r.tag === 'head');
out.writeUInt32BE(0, headRec.offset + 8);
const wholeChecksum = checksum(out);
const adjustment = (0xb1b0afba - wholeChecksum) >>> 0;
out.writeUInt32BE(adjustment, headRec.offset + 8);

fs.writeFileSync(DST, out);
console.log('wrote', DST, out.length, 'bytes; head.checkSumAdjustment = 0x' + adjustment.toString(16));
