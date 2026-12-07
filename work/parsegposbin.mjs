import fs from 'node:fs';

const buf = fs.readFileSync('/workspace/test/fonts/TestTracking3.ttf');

function u16(off) { return buf.readUInt16BE(off); }
function u32(off) { return buf.readUInt32BE(off); }
function tag(off) { return buf.toString('latin1', off, off + 4); }

const numTables = u16(4);
const tables = {};
for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    tables[tag(rec)] = { checksum: u32(rec + 4), offset: u32(rec + 8), length: u32(rec + 12) };
}
console.log('sfnt version:', tag(0));
for (const [t, r] of Object.entries(tables)) console.log(`  ${t} offset=${r.offset} length=${r.length}`);

const g = tables.GPOS;
const base = g.offset;
const gv = u32(base);
console.log('\nGPOS version: 0x' + gv.toString(16), `(${g.length} bytes)`);
const scriptListOff = u16(base + 4);
const featureListOff = u16(base + 6);
const lookupListOff = u16(base + 8);
let featureVarOff = 0;
if (gv === 0x00010001) {
    featureVarOff = u32(base + 10);
    console.log('featureVariationsOffset:', featureVarOff);
}

// LookupList: lookup offsets are relative to the LookupList table
const ll = base + lookupListOff;
const lookupCount = u16(ll);
console.log('\nLookupList at GPOS+', lookupListOff, '(abs', ll, ') lookupCount =', lookupCount);
const lookupOffsets = [];
for (let i = 0; i < lookupCount; i++) {
    const lo = u16(ll + 2 + i * 2);
    lookupOffsets.push(lo);
    console.log(`  lookup[${i}] offset=${lo} (abs ${ll + lo})`);
}
for (let i = 0; i < lookupCount; i++) {
    const ls = ll + lookupOffsets[i];
    const nextStart = i + 1 < lookupCount ? ll + lookupOffsets[i + 1] : null;
    const lookupType = u16(ls);
    const lookupFlag = u16(ls + 2);
    const subCount = u16(ls + 4);
    console.log(`\nlooking ${i}: type=${lookupType} flag=0x${lookupFlag.toString(16)} subCount=${subCount}`);
    let p = ls + 6;
    for (let s = 0; s < subCount; s++) {
        const subOff = u16(p);
        p += 2;
        const sub = ls + subOff;
        if (lookupType === 9) {
            const fmt = u16(sub);
            const extType = u16(sub + 2);
            const extOff = u32(sub + 4);
            const inner = sub + extOff;
            const innerFmt = u16(inner);
            console.log(`  sub[${s}] off=${subOff} fmt=${fmt} extensionLookupType=${extType} extensionOffset=${extOff} -> inner fmt=${innerFmt} at ${extOff + subOff}`);
        } else {
            console.log(`  sub[${s}] off=${subOff} fmt=${u16(sub)}`);
        }
    }
    if (lookupFlag & 0x10) {
        console.log('  markFilteringSet:', u16(p));
        p += 2;
    }
    if (nextStart !== null) console.log(`  lookup span to next lookup: ${nextStart - ls} bytes`);
}

// Feature list
const fl = base + featureListOff;
const featCount = u16(fl);
console.log('\nFeatureList at', featureListOff, 'featureCount =', featCount);
for (let i = 0; i < featCount; i++) {
    const rec = fl + 2 + i * 6;
    const ft = tag(rec);
    const fto = u16(rec + 4);
    const f = fl + fto;
    const params = u16(f);
    const lcnt = u16(f + 2);
    const lk = [];
    for (let k = 0; k < lcnt; k++) lk.push(u16(f + 4 + k * 2));
    console.log(`  feature[${i}] ${ft} params=${params} lookups=[${lk.join(',')}]`);
}

// Script list
const sl = base + scriptListOff;
const scriptCount = u16(sl);
console.log('\nScriptList at', scriptListOff, 'scriptCount =', scriptCount);
for (let i = 0; i < scriptCount; i++) {
    const rec = sl + 2 + i * 6;
    const st = tag(rec);
    const so = u16(rec + 4);
    const s = sl + so;
    const dls = u16(s);
    console.log(`  script ${st} defaultLangSysOffset=${dls}`);
    if (dls) {
        const d = s + dls;
        const req = u16(d + 2);
        const idxCount = u16(d + 4);
        const idxs = [];
        for (let k = 0; k < idxCount; k++) idxs.push(u16(d + 6 + k * 2));
        console.log(`    defaultLangSys reqFeatureIndex=${req} featureIndexes=[${idxs.join(',')}]`);
    }
}

// Find the end of the referenced blob: highest offset reached by tables (rough: GPOS.length, but check featureVars)
console.log('\nGPOS total length:', g.length);
console.log('first lookup abs:', base + lookupOffsets[0]);
