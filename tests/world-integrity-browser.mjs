import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,actorQAArgs,actorRendererHook,reportActorRenderer} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:actorQAArgs(['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])});
const page=await browser.newPage({viewport:{width:1000,height:650},deviceScaleFactor:1});
const errors=[];observePage(page,errors);
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
const ground=scene.getObjectByName('forest-ground'),rc=new THREE.Raycaster();
function terrainY(x,z){rc.set(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0));return rc.intersectObject(ground,false)[0].point.y;}
let samples=[],fixture=[];
window.__worldQA={
 setup(){
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
  setQuality('low',true);updateAdaptivePerformance=()=>{};scene.updateMatrixWorld(true);
  let high=null,low=null;
  for(let x=-90;x<=90;x+=3)for(let z=-90;z<=90;z+=3){
    if(isBlocked(new THREE.Vector3(x,0,z),3))continue;
    const y=terrainY(x,z);
    if(!high||y>high.y)high={x,z,y};if(!low||y<low.y)low={x,z,y};
  }
  samples=[high,low];return samples;
 },
 quality(q,level){setQuality(q,true);PERF.adaptiveLevel=level;applyAdaptiveVisualBudget();},
 place(index,type,sub){
  for(const p of fixture){scene.remove(p.mesh);if(p.type!=='weapon')disposeObject3D(p.mesh,true);}
  fixture=[];const {x,z,y}=samples[index];
  const p=new Pickup(new THREE.Vector3(x,0,z),type,sub);fixture.push(p);
  playerObj.position.set(x,y+1.6,z+3.5);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);camera.rotation.set(-.27,0,0);
  environment.updateEnvironmentVisuals(0);
  function measure(phase){
    p.mesh.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(p.mesh);
    // The health/ammo and weapon pad are centered on their root.
    // Probe the terrain independently at the center and four AABB corners.
    const support=[terrainY(x,z),terrainY(box.min.x,box.min.z),terrainY(box.min.x,box.max.z),terrainY(box.max.x,box.min.z),terrainY(box.max.x,box.max.z)];
    const padGap=type==='weapon'?new THREE.Box3().setFromObject(p.mesh.children[0]).min.y-new THREE.Box3().setFromObject(p.mesh.children[1]).max.y:null;
    return {phase,root:p.mesh.position.toArray(),bottom:box.min.y,top:box.max.y,support,clearance:box.min.y-Math.max(...support),centerClearance:box.min.y-y,padGap};
  }
  const spawn=measure('spawn');p.bobT=-Math.PI/2-.24;p.update(.1);const trough=measure('trough');
  p.bobT=Math.PI/2-.24;p.update(.1);const crest=measure('crest');
  const spin=[];p.bobT=-Math.PI/2;p.update(0);
  for(let i=0;i<12;i++){p.mesh.rotation.y=i*Math.PI/6;spin.push(measure('spin-'+i));}
  p.mesh.rotation.y=.48;scene.updateMatrixWorld(true);environment.renderFrame(camera);
  return {index,type,sub,x,z,y,quality:SETTINGS.quality,adaptive:PERF.adaptiveLevel,spawn,trough,crest,spin};
 },
 cleanup(){for(const p of fixture){scene.remove(p.mesh);if(p.type!=='weapon')disposeObject3D(p.mesh,true);}fixture=[];}
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();'+String.fromCharCode(10)+actorRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 if(process.env.FOREST_ACTOR_HARDWARE==='1')await reportActorRenderer(page,browser);
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const sites=await page.evaluate(()=>window.__worldQA.setup());
 assert.ok(sites[0].y>.7&&sites[1].y<-.7,'expected independently raycast high and low terrain');
 const results=[];
 for(let index=0;index<2;index++){
  for(const [type,sub] of [['health','generic'],['ammo','generic'],['weapon','smg'],['weapon','shotgun'],['weapon','rifle'],['weapon','sniper'],['weapon','crossbow'],['weapon','bazooka'],['weapon','trap'],['weapon','mine']]){
   const result=await page.evaluate(([i,t,s])=>window.__worldQA.place(i,t,s),[index,type,sub]);results.push(result);
   if(type==='health'||sub==='bazooka')await page.screenshot({path:join(out,index+'-'+type+'-'+sub+'.png')});
  }
 }
 for(const [quality,adaptive] of [['medium',0],['high',0],['ultra',2]]){
  await page.evaluate(([q,l])=>window.__worldQA.quality(q,l),[quality,adaptive]);
  for(let index=0;index<2;index++)for(const [type,sub] of [['health','generic'],['weapon','bazooka'],['weapon','trap']]){
   const result=await page.evaluate(([i,t,s])=>window.__worldQA.place(i,t,s),[index,type,sub]);
   assert.equal(result.quality,quality);assert.equal(result.adaptive,adaptive);results.push(result);
  }
 }
 await page.evaluate(()=>window.__worldQA.cleanup());
 // The intended center-relative bottom is the legacy bob anchor plus the
 // known underside of the health cross, ammo box or weapon pad. The .03
 // world-unit tolerance also covers terrain contact; .005 covers pad alignment.
 const tolerance=.03,padTolerance=.005; // Independent terrain oracle accuracy: 1e-5.
 const violations=[];let checks=0;
 for(const r of results)for(const m of [r.spawn,r.trough,r.crest,...r.spin]){
  checks++;
  const expectedY=m.phase==='spawn'?.55:m.phase==='crest'?.65:.45;
  const base=r.type==='health'?-.075:r.type==='ammo'?-.1:-.02;
  const finite=[...m.root,m.bottom,m.top,...m.support,m.clearance,m.centerClearance].every(Number.isFinite);
  const anchorError=Math.abs(m.root[1]-(r.y+expectedY));
  const centerError=Math.abs(m.centerClearance-(expectedY+base));
  if(!finite||m.clearance < -tolerance||anchorError>1e-5||centerError>tolerance||(r.type==='weapon'&&(!Number.isFinite(m.padGap)||Math.abs(m.padGap)>padTolerance)))violations.push({index:r.index,type:r.type,sub:r.sub,quality:r.quality,adaptive:r.adaptive,phase:m.phase,clearance:m.clearance,anchorError,centerError,padGap:m.padGap,finite});
 }
 const report={seed:123456789,browser:browser.version(),sites,tolerance,padTolerance,checks,results,violations,errors};
 writeFileSync(join(out,'world-integrity.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({sites,checks,violations,errors}));
 assert.deepEqual(errors,[]);
 assert.deepEqual(violations,[],'pickup support, bob anchor, spin and pad alignment must remain valid');
 console.log('World integrity pickup support PASS');
}catch(error){await captureBrowserFailure(browser,'world-integrity');throw error;}
finally{await browser.close();}
