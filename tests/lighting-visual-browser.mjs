import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[];observePage(page,errors);
const shaderErrors=[];page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=`init();
const sky=scene.getObjectByName('forest-sky');
window.__lightingQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};
  for(const w of P.weapons)w.model.visible=false;
 },
 at:(x,z,yaw,pitch)=>{
  playerObj.position.set(x,CFG.playerHeight,z);playerObj.rotation.set(0,yaw,0);
  camera.position.set(0,0,0);camera.rotation.set(pitch,0,0);
  environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);
 },
 quality:(q,l=0)=>{setQuality(q,true);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();environment.updateEnvironmentVisuals(0);},
 snapshot:()=>{
  const direction=sunLight.position.clone().sub(sunLight.target.position).normalize();
  return {direction:direction.toArray(),skyDirection:sky.material.uniforms.sunDir.value.toArray(),
    alignment:direction.dot(sky.material.uniforms.sunDir.value),
    centerError:sky.position.distanceTo(playerObj.position),fog:scene.fog.density,fogColor:scene.fog.color.getHex(),
    horizon:sky.material.uniforms.horizon.value.getHex(),exposure:renderer.toneMappingExposure,
    shadows:renderer.shadowMap.enabled,cast:sunLight.castShadow,map:sunLight.shadow.mapSize.toArray(),
    trees:_treeColliders.length,props:_propMeshes.length,structures:structureBoxes.length,
    target:sunLight.target.position.toArray(),calls:environment.volumetric().snapshot().calls,triangles:environment.volumetric().snapshot().triangles};
 },
 frame:()=>{environment.renderFrame(camera);return environment.volumetric().snapshot().calls;},
 randomCheck:()=>{let calls=0;const old=Math.random;Math.random=()=>{calls++;return old();};try{environment.updateEnvironmentVisuals(0);}finally{Math.random=old;}return calls;}
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 await page.evaluate(()=>window.__lightingQA.setup());
 const results=[];
 for(const [q,l] of [['low',0],['medium',0],['high',0],['high',1],['high',2]]){
  await page.evaluate(([q,l])=>{window.__lightingQA.quality(q,l);window.__lightingQA.at(32,21,Math.PI,-.10);},[q,l]);
  await page.evaluate(()=>window.__lightingQA.frame());
  const s=await page.evaluate(()=>window.__lightingQA.snapshot());
  assert.ok(s.alignment>0.999999&&s.centerError<1e-6);
  assert.equal(s.fogColor,s.horizon);assert.equal(s.shadows,q==='high'&&l===0);assert.equal(s.cast,s.shadows);
  if(results.length){for(const k of ['fog','exposure','trees','props','structures'])assert.equal(s[k],results[0][k]);}
  results.push({q,l,...s});await page.screenshot({path:join(out,q+'-'+l+'.png')});
 }
 await page.evaluate(()=>{window.__lightingQA.quality('high',0);window.__lightingQA.at(0,0,0,-.10);});
 const a=await page.evaluate(()=>window.__lightingQA.snapshot());
 await page.evaluate(()=>window.__lightingQA.at(.001,0,0,-.10));
 const b=await page.evaluate(()=>window.__lightingQA.snapshot());
 assert.deepEqual(a.target,b.target,'sub-texel movement must not shift the shadow center');
 await page.evaluate(()=>window.__lightingQA.at(0,0,Math.PI+.98,.35));
 await page.evaluate(()=>window.__lightingQA.frame());
 await page.screenshot({path:join(out,'sun-clearing.png')});
 assert.equal(await page.evaluate(()=>window.__lightingQA.randomCheck()),0);
 assert.deepEqual(shaderErrors,[]);
 assert.deepEqual(errors,[]);
 writeFileSync(join(out,'lighting-report.json'),JSON.stringify({results,shaderErrors,errors},null,2));
 console.log('Lighting browser checks passed: direction, fog, shadow budget, sub-texel stability, RNG and world counts.');
}catch(e){await captureBrowserFailure(browser,'lighting-visual');throw e;}finally{await browser.close();}
