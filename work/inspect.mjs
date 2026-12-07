import { parse } from '/workspace/src/opentype.mjs';
import fs from 'node:fs';

const buffer = fs.readFileSync('/workspace/test/fonts/TestTracking3.ttf');
const font = parse(buffer, { lowMemory: false });

console.log('tables:', Object.keys(font.tables).sort().join(' '));
console.log('unitsPerEm:', font.unitsPerEm);
console.log('numGlyphs:', font.glyphs.length);

if (font.tables.fvar) {
    console.log('\nFVAR axes:');
    for (const axis of font.tables.fvar.axes) {
        console.log(`  ${axis.tag} min=${axis.minValue} default=${axis.defaultValue} max=${axis.maxValue}`);
    }
}

console.log('\nGlyph advances:');
for (const ch of ['A', 'V', 'W', 'T', 'e', 's', 't', 'L', 'H', 'O']) {
    const g = font.charToGlyph(ch);
    console.log(`  ${ch} gid=${g.index} name=${g.name} advance=${g.advanceWidth}`);
}

if (font.tables.kern) {
    console.log('\nKERN table present');
}
if (font.tables.GPOS) {
    const gpos = font.tables.GPOS;
    console.log('\nGPOS present');
    console.log('  scripts:', gpos.scripts ? Object.keys(gpos.scripts) : 'n/a');
    console.log('  features:', gpos.features ? gpos.features.map(f => f.tag) : 'n/a');
    console.log('  lookups:', gpos.lookups ? gpos.lookups.length : 0);
}
