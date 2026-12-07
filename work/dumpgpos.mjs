import { parse } from '/workspace/src/opentype.mjs';
import fs from 'node:fs';
import { inspect } from 'node:util';

const buffer = fs.readFileSync('/workspace/test/fonts/TestTracking3.ttf');
const font = parse(buffer, { lowMemory: false });
const gpos = font.tables.gpos;

console.log('GPOS keys:', Object.keys(gpos));
console.log('\nscripts:', inspect(gpos.scripts, { depth: 6, maxArrayLength: 200 }));
console.log('\nfeatures:', inspect(gpos.features, { depth: 4, maxArrayLength: 200 }));
console.log('\nnumLookups:', gpos.lookups.length);
for (let i = 0; i < gpos.lookups.length; i++) {
    const l = gpos.lookups[i];
    console.log(`\n--- lookup ${i} lookupType=${l.lookupType} lookupFlag=${l.lookupFlag} subtableCount=${l.subtables.length}`);
    console.log(inspect(l.subtables, { depth: 8, maxArrayLength: 300, breakLength: 200 }));
}
