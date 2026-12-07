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
const g = tables.GPOS;
const base = g.offset;
const gposLen = g.length;
console.log('GPOS [GPOS+0 .. GPOS+' + (gposLen - 1) + ']');

// Walk every offset16/offset32 reachable and report targets
function check(label, fromAbs, off, size = 16) {
    const target = (size === 16 ? fromAbs + u16(fromAbs + off) : fromAbs + u32(fromAbs + off));
    const rel = target - base;
    const ok = rel >= 0 && rel < gposLen;
    console.log(`  ${label}: stored=${size === 16 ? u16(fromAbs + off) : u32(fromAbs + off)} -> GPOS+${rel} ${ok ? 'OK' : 'OUT OF RANGE'}`);
}

console.log('\nTop-level:');
console.log('  scriptListOff', u16(base + 4), 'featureListOff', u16(base + 6), 'lookupListOff', u16(base + 8), 'featureVarOff', u32(base + 10));

// Script list
const sl = base + u16(base + 4);
const sc = u16(sl);
for (let i = 0; i < sc; i++) {
    const rec = sl + 2 + i * 6;
    const so = u16(rec + 4);
    const s = sl + so;
    console.log('Script', tag(rec), 'at GPOS+', s - base);
    const dls = u16(s);
    if (dls) {
        const d = s + dls;
        console.log('  defaultLangSys at GPOS+', d - base, 'req', u16(d + 2), 'idxCount', u16(d + 4));
    }
}

// Feature list
const fl = base + u16(base + 6);
const fc = u16(fl);
for (let i = 0; i < fc; i++) {
    const rec = fl + 2 + i * 6;
    const fo = u16(rec + 4);
    const f = fl + fo;
    const lc = u16(f + 2);
    console.log('Feature', tag(rec), 'at GPOS+', f - base, 'lookupCount', lc, 'lookups', [...Array(lc)].map((_, k) => u16(f + 4 + 2 * k)));
}

// Lookup list
const ll = base + u16(base + 8);
const lc = u16(ll);
for (let i = 0; i < lc; i++) {
    const lo = u16(ll + 2 + 2 * i);
    const ls = ll + lo;
    const type = u16(ls);
    const flag = u16(ls + 2);
    const subCount = u16(ls + 4);
    console.log(`Lookup ${i} at GPOS+${ls - base} type=${type} flag=0x${flag.toString(16)} subs=${subCount}`);
    let p = ls + 6;
    for (let s = 0; s < subCount; s++) {
        const so = u16(p); p += 2;
        const sub = ls + so;
        console.log(`  ext sub at GPOS+${sub - base}: fmt=${u16(sub)} extType=${u16(sub + 2)}`);
        const innerRel = u32(sub + 4);
        const inner = sub + innerRel;
        console.log(`    inner GPOS+${inner - base}`);
        const itype = u16(sub + 2);
        if (itype === 8) {
            const ifmt = u16(inner);
            console.log('    chained fmt', ifmt);
            if (ifmt === 2) {
                let q = inner + 2;
                const cov1 = u16(q); console.log('    chainedCoverage off', cov1, '-> GPOS+', (inner + cov1) - base); q += 2;
                const cls1 = u16(q); console.log('    backtrackClassDef off', cls1, '-> GPOS+', (inner + cls1) - base); q += 2;
                const cls2 = u16(q); console.log('    inputClassDef off', cls2, '-> GPOS+', (inner + cls2) - base); q += 2;
                const cls3 = u16(q); console.log('    lookaheadClassDef off', cls3, '-> GPOS+', (inner + cls3) - base); q += 2;
                const clsCount = u16(q); console.log('    classCount', clsCount); q += 2;
                const sets = u16(q); q += 2;
                for (let c = 0; c < clsCount; c++) {
                    const setOff = u16(q); q += 2;
                    if (setOff === 0) { console.log(`      class[${c}] null set`); continue; }
                    const set = inner + sets + setOff;
                    const ruleCount = u16(set);
                    console.log(`      class[${c}] chainRuleSet at GPOS+${set - base} rules=${ruleCount}`);
                    let r = set + 2;
                    for (let n = 0; n < ruleCount; n++) {
                        const ruleOff = u16(r); r += 2;
                        const rule = set + ruleOff;
                        const backCnt = u16(rule);
                        let rp = rule + 2 + backCnt * 2;
                        const inpCnt = u16(rp); rp += 2 + (inpCnt - 1) * 2;
                        const lookCnt = u16(rp); rp += 2 + lookCnt * 2;
                        const subCnt2 = u16(rp); rp += 2;
                        console.log(`        rule[${n}] GPOS+${rule - base} back=${backCnt} inp=${inpCnt} look=${lookCnt} subs=${subCnt2}`);
                        for (let k = 0; k < subCnt2; k++) {
                            const li = u16(rp); rp += 2;
                            console.log(`          lookupListIndex=${li}`);
                        }
                    }
                }
            }
        } else if (itype === 1) {
            const ifmt = u16(inner);
            const covOff = u16(inner + 2);
            const vf = u16(inner + 4);
            console.log(`    single fmt=${ifmt} cov -> GPOS+${inner + covOff - base} valueFormat=0x${vf.toString(16)}`);
        }
    }
    if (flag & 0x10) console.log('  markFilteringSet', u16(p));
}
