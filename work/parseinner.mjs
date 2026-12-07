import fs from 'node:fs';

const buf = fs.readFileSync('/workspace/test/fonts/TestTracking3.ttf');
const u16 = o => buf.readUInt16BE(o);
const u32 = o => buf.readUInt32BE(o);
const tag = o => buf.toString('latin1', o, o + 4);
const numTables = u16(4);
const tables = {};
for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    tables[tag(rec)] = { checksum: u32(rec + 4), offset: u32(rec + 8), length: u32(rec + 12) };
}
const base = tables.GPOS.offset;
const ll = base + u16(base + 8);
const lookupCount = u16(ll);

for (let i = 0; i < lookupCount; i++) {
    const ls = ll + u16(ll + 2 + i * 2);
    const type = u16(ls);
    const subOff = u16(ls + 6);
    const sub = ls + subOff;
    const extType = u16(sub + 2);
    const inner = sub + u32(sub + 4);
    console.log(`\nlookup ${i}: type ${type} -> ext type ${extType}, inner at GPOS+${inner - base}`);
    if (extType === 8) {
        // Chained positioning
        const fmt = u16(inner);
        console.log('  chained fmt=', fmt);
        if (fmt === 3) {
            const backtrackCnt = u16(inner + 2);
            let p = inner + 4;
            p += backtrackCnt * 2;
            const inputCnt = u16(p); p += 2;
            p += (inputCnt - 1) * 2;
            const lookaheadCnt = u16(p); p += 2;
            p += lookaheadCnt * 2;
            const chainedCount = u16(p); p += 2;
            console.log(`  backtrack=${backtrackCnt} input=${inputCnt} lookahead=${lookaheadCnt} chainedLookups=${chainedCount}`);
            for (let c = 0; c < chainedCount; c++) {
                const clo = u16(p); p += 2;
                const cl = inner + clo;
                console.log(`   chained[${c}] lookupType=${u16(cl)} at GPOS+${cl - base}`);
            }
        }
    } else if (extType === 1) {
        const fmt = u16(inner);
        console.log('  single adj fmt=', fmt);
        if (fmt === 1) {
            const covOff = u16(inner + 2);
            const vf = u16(inner + 4);
            console.log(`   coverageOff=${covOff} valueFormat=0x${vf.toString(16)}`);
            // value record follows: format 1 single value record
            let p = inner + 6;
            if (vf & 0x0001) { console.log('   xPlacement=', buf.readInt16BE(p)); p += 2; }
            if (vf & 0x0004) { console.log('   xAdvance=', buf.readInt16BE(p)); p += 2; }
            if (vf & 0x0080) {
                const deltaSetOuter = u16(p), deltaSetInner = u16(p + 2);
                console.log(`   xAdvDevice VariationIndex outer=${deltaSetOuter} inner=${deltaSetInner}`);
                p += 4;
            }
            const cov = inner + covOff;
            const cf = u16(cov), cc = u16(cov + 2);
            const glyphs = [];
            for (let g = 0; g < cc; g++) glyphs.push(u16(cov + 4 + g * 2));
            console.log(`   coverage fmt=${cf} count=${cc} glyphs=[${glyphs.join(',')}]`);
        }
    }
}

// GDEF
const gdef = tables.GDEF;
console.log('\nGDEF at', gdef.offset, 'len', gdef.length);
const gb = gdef.offset;
for (const [name, off] of [['version', -1], ['classDef', u16(gb + 4)]]) {
    if (off >= 0) console.log(' ', name, off);
}
