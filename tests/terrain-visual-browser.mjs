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
const errors=[],shaderErrors=[];observePage(page,errors);page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
const detail=environment.terrainDetail(),ground=scene.getObjectByName('forest-ground');
const snap=()=>({tree:_treeColliders.length,structures:structureBoxes.length,props:_propMeshes.length,playerHeight:CFG.playerHeight,worldSize:CFG.worldSize,player:playerObj.position.toArray()});
const matrices=()=>{
 const result={};for(const o of scene.children.filter(o=>o.userData.terrainDetail)){
  const a=[];for(let i=0;i<o.count;i++){const m=new THREE.Matrix4();o.getMatrixAt(i,m);a.push(m.elements.map(v=>+v.toFixed(5)));}result[o.name]=a;
 }return result;
};
window.__terrainQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,Math.PI,0);camera.position.set(0,0,0);camera.rotation.set(-.35,0,0);
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};
  for(const w of P.weapons)w.model.visible=false;
  setQuality('medium',true);return snap();
 },
 at:(x,z,pitch)=>{
  playerObj.position.set(x,CFG.playerHeight,z);camera.rotation.set(pitch,0,0);environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);
  return snap();
 },
 quality:(q,l=0)=>{setQuality(q,true);if(l)detail.budget(q,l,playerObj.position.x,playerObj.position.z);return detail.stats();},
 toggle:enabled=>{detail.setEnabled(enabled);return detail.stats();},
 snapshot:()=>snap(),
 rays:()=>{
  scene.updateMatrixWorld(true);const rc=new THREE.Raycaster();
  return [[0,0],[.5,.4],[-.7,-.55],[8,3],[-13,17]].map(([x,z])=>{
   rc.set(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0));
   return rc.intersectObject(ground,false)[0]?.point.toArray();
  });
 },
 matrices,
 validate:()=>{
  const meshes=scene.children.filter(o=>o.userData.terrainDetail),rc=new THREE.Raycaster();
  let finite=true,maxError=0,maxY=-Infinity;
  for(const o of meshes)for(let i=0;i<o.count;i++){
   const m=new THREE.Matrix4();o.getMatrixAt(i,m);
   const v=new THREE.Vector3().setFromMatrixPosition(m);
   finite=finite&&m.elements.every(Number.isFinite);
   rc.set(new THREE.Vector3(v.x,10,v.z),new THREE.Vector3(0,-1,0));
   const hit=rc.intersectObject(ground,false)[0];if(hit)maxError=Math.max(maxError,Math.abs(v.y-hit.point.y));else finite=false;
   maxY=Math.max(maxY,v.y);
  }
  return {finite,maxError,maxY};
 },
 randomCheck:()=>{
  let calls=0;const old=Math.random;Math.random=()=>{calls++;return old();};
  try{detail.budget('high',0,32,21);detail.update(45,28,true);detail.budget('medium',0,0,0);}finally{Math.random=old;}
  return calls;
 },
 sample:ms=>new Promise(resolve=>{
  const begin=performance.now(),calls=[],triangles=[];let frames=0;
  function tick(t){frames++;const stats=environment.volumetric().snapshot();calls.push(stats.calls);triangles.push(stats.triangles);
   const elapsed=t-begin;if(elapsed<ms){requestAnimationFrame(tick);return;}
   const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
   resolve({elapsedMs:Math.round(elapsed),frames,fps:frames*1000/elapsed,drawCalls:median(calls),renderTriangles:median(triangles)});
  }requestAnimationFrame(tick);
 })
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const initial=await page.evaluate(()=>window.__terrainQA.setup());
 const raysBefore=await page.evaluate(()=>{window.__terrainQA.toggle(false);return window.__terrainQA.rays();});
 const shots=[];
 for(const [name,x,z,pitch] of [['clearing',0,0,-.35],['close',0,0,-.92],['forest',32,21,-.57]]){
  await page.evaluate(([x,z,pitch])=>window.__terrainQA.at(x,z,pitch),[x,z,pitch]);
  for(const enabled of [false,true]){
   await page.evaluate(enabled=>window.__terrainQA.toggle(enabled),enabled);await page.waitForTimeout(300);
   const filename=name+'-'+(enabled?'after':'before')+'.png';await page.screenshot({path:join(out,filename)});shots.push(filename);
  }
 }
 await page.evaluate(()=>window.__terrainQA.at(0,0,-.35));
 const raysAfter=await page.evaluate(()=>window.__terrainQA.rays());assert.deepEqual(raysBefore,raysAfter);
 assert.deepEqual(initial,await page.evaluate(()=>window.__terrainQA.snapshot()));
 const budgets=[];
 for(const [q,l] of [['low',0],['medium',0],['high',0],['high',2]]){
  const stats=await page.evaluate(([q,l])=>window.__terrainQA.quality(q,l),[q,l]);
  assert.ok(stats.batches.every(b=>b.count>0&&b.count<=b.max));assert.equal(stats.normal,q==='high'&&l===0);assert.ok(stats.batches.every(b=>b.colorCapacity===b.max));
  const alignment=await page.evaluate(()=>window.__terrainQA.validate());assert.ok(alignment.finite&&alignment.maxError<.04,'detail must sit on existing terrain');
  budgets.push({...stats,alignment});
  await page.waitForTimeout(300);await page.screenshot({path:join(out,q+'-'+l+'.png')});
 }
 assert.ok(budgets[0].batches[0].count<budgets[1].batches[0].count&&budgets[1].batches[0].count<budgets[2].batches[0].count);
 assert.ok(budgets[3].batches[0].count<budgets[2].batches[0].count);
 await page.evaluate(()=>window.__terrainQA.quality('medium',0));
 const m1=await page.evaluate(()=>window.__terrainQA.matrices());
 await page.evaluate(()=>{window.__terrainQA.at(44,23,-.35);window.__terrainQA.at(0,0,-.35);});
 const m2=await page.evaluate(()=>window.__terrainQA.matrices());assert.deepEqual(m1,m2);
 assert.equal(await page.evaluate(()=>window.__terrainQA.randomCheck()),0);
 const samples=[];
 for(const enabled of [false,true,true,false]){
  await page.evaluate(v=>window.__terrainQA.toggle(v),enabled);await page.waitForTimeout(400);
  samples.push({enabled,...await page.evaluate(()=>window.__terrainQA.sample(1200))});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 writeFileSync(join(out,'terrain-visual.json'),JSON.stringify({initial,raysBefore,raysAfter,budgets,samples,shots,stableMatrices:true,gameplayRandomCalls:0},null,2));
 console.log('Terrain budgets',JSON.stringify(budgets));console.log('A/B diagnostic',JSON.stringify(samples));console.log('Terrain visual QA PASS');
}catch(error){await captureBrowserFailure(browser,'terrain-visual');throw error;}
finally{await browser.close();}

