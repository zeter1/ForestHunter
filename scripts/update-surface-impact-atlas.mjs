import {readFileSync,writeFileSync} from 'node:fs';

const atlas=readFileSync(new URL('../src/assets/surface-impact-atlas.png',import.meta.url));
const target=new URL('../src/assets/surface-impact-atlas-local.js',import.meta.url);
const header='// Generated from surface-impact-atlas.png by scripts/update-surface-impact-atlas.mjs.\n';
writeFileSync(target,header+"globalThis.ForestHunter.assets.surfaceImpactLocalAtlas='data:image/png;base64,"+atlas.toString('base64')+"';\n");
