import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
function run(...args){
  const r=spawnSync(process.execPath,['scripts/code-map.mjs',...args],{cwd:root,encoding:'utf8'});
  if(r.error)throw r.error;
  return {status:r.status,out:r.stdout,err:r.stderr};
}
const index=run();
assert.equal(index.status,0);
for(const name of ['sobol','sled','arsenal','akm','forest-boar']){
  assert.ok(index.out.includes('src/assets/'+name+'.js [packed/large data;'),name);
}
const focused=run('--file','src/game/player-rules.js','playerMoveSpeed');
assert.equal(focused.status,0);
assert.ok(focused.out.includes('src/game/player-rules.js'));
assert.ok(!focused.out.includes('src/game/runtime.js'));
const tests=run('--tests','--file','tests','playerMoveSpeed');
assert.equal(tests.status,0);
assert.ok(tests.out.includes('tests/contracts.mjs'));
assert.ok(!tests.out.split(String.fromCharCode(10)).some(l=>l.startsWith('src/')));
const combined=run('--file','src/game/player-rules.js','--file','src/game/runtime.js','playerMoveSpeed');
assert.equal(combined.status,0);
assert.ok(combined.out.includes('src/game/player-rules.js'));
assert.ok(combined.out.includes('src/game/runtime.js'));
const declaration=run('createBoarMesh');
assert.equal(declaration.status,0);
assert.ok(declaration.out.startsWith('src/assets/boar-mesh.js'));
assert.equal(run('--file').status,2);
assert.equal(run('--unknown').status,2);
assert.equal(run('--file','src/game/player-rules.js','NoSuchSymbol_123456789').status,1);
assert.equal(run('--help').status,0);
const html=run('--file','index.html','shop-guide');
assert.equal(html.status,0);
assert.ok(html.out.startsWith('index.html'));
assert.ok(html.out.includes('shop-guide'));
assert.equal(run('--file','../index.html').status,2);
assert.equal(run('--file','src/game/player-rules.js','--file','index.html','shop-guide').status,0);
const ranked=run('shopPurchaseQuote');
assert.equal(ranked.status,0);
assert.ok(ranked.out.startsWith('src/game/progression.js'));
console.log('code-map contracts PASS');
