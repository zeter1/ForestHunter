import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,actorQAArgs,actorRendererHook,reportActorRenderer} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:actorQAArgs(['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[],shaderErrors=[];observePage(page,errors);page.on("console",m=>{if(m.type()==="error"&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
const marker='init();\n}';
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
let specimen=null;
function removeSpecimen(b){
 b.removed=true;scene.remove(b.mesh);_boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==b);
 disposeObject3D(b.mesh,true);boars=boars.filter(x=>x!==b);
}
window.__boarQA={
 coatLoaded(){return specimen?.visual?.material.userData.coat?.value===1;},
 setup:()=>{
  for(const b of [...boars])removeSpecimen(b);
  shops[0].defense.dispose();nextShopTrailAt=Infinity;
  spawnTimer=-1e9;P.damageGrace=1e6;contract=null;
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);
  camera.position.set(0,0,0);camera.rotation.set(-.16,0,0);
  setQuality('medium',true);updateAdaptivePerformance=()=>{};
 },
 specimen:(key,legacy)=>{
  if(specimen)removeSpecimen(specimen);
  const boss=key==='boss';
  specimen=new Boar(new THREE.Vector3(0,0,boss?-7:-3.8),1,boss,boss?null:key);
  boars.push(specimen);specimen.update=()=>{};specimen.mesh.rotation.y=.78;
  if(specimen.mesh.children.some(child=>child.isSprite))throw Error("Unexpected boar overhead sprite");
  const visual=[],legacyMeshes=[];
  specimen.mesh.traverse(o=>{if(o.isMesh){if(o.userData.visualOnly)visual.push(o);else legacyMeshes.push(o);}});
  const before=visual.every(o=>o.visible)&&legacyMeshes.every(o=>!o.visible);
  visual.forEach(o=>o.visible=!legacy);legacyMeshes.forEach(o=>o.visible=legacy);
  specimen.mesh.updateMatrixWorld(true);
  return {key,defaultVisibility:before,visualMeshes:visual.length,legacyMeshes:legacyMeshes.length,
   renderTriangles:visual.reduce((sum,o)=>sum+o.geometry.index.count/3,0),
   raycastMeshes:_boarMeshes.filter(o=>o.userData.boar===specimen).length,
   visualInRaycast:visual.some(o=>_boarMeshes.includes(o)),hp:specimen.hp,maxHp:specimen.maxHp};
 },
 toggle:legacy=>{specimen.mesh.traverse(o=>{if(o.isMesh)o.visible=o.userData.visualOnly?!legacy:legacy;});},
 lifetime:()=>{
  const geometry=specimen.visual.body.geometry;
  let disposed=0;geometry.addEventListener('dispose',()=>disposed++);
  const b=new Boar(new THREE.Vector3(20,0,-20),1,specimen.isBoss,specimen.variantKey);
  const shared=b.visual.body.geometry===geometry;
  const skeleton=b.visual.mesh.skeleton;
  if(skeleton.computeBoneTexture&&!skeleton.boneTexture)skeleton.computeBoneTexture();
  if(!skeleton.boneTexture){b.visual.mesh.frustumCulled=false;renderer.render(scene,camera);}
  const texture=skeleton.boneTexture;let boneDisposed=0;
  texture?.addEventListener('dispose',()=>boneDisposed++);
  removeSpecimen(b);return {shared,disposed,boneTexture:!!texture,boneDisposed};
 },
 rig:()=>{
  const v=specimen.visual,m=v.mesh,g=m.geometry,weights=g.getAttribute('skinWeight'),ids=g.getAttribute('skinIndex');
  let valid=true,blended=0;for(let i=0;i<weights.count;i++){
   const w=[weights.getX(i),weights.getY(i),weights.getZ(i),weights.getW(i)];
   const si=[ids.getX(i),ids.getY(i),ids.getZ(i),ids.getW(i)];
   valid=valid&&Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-5&&w.every(x=>x>=0)&&si.every(x=>x>=0&&x<v.bones.length);
   if(w[0]>.001&&w[1]>.001)blended++;
  }
  const near=g.index.count/3,skeleton=m.skeleton,legacy=_boarMeshes.length;
  // Rest-pose silhouette diagnostic, not a balance change. Rays are transformed
  // from local space to the real world, through the same legacy hit meshes.
  specimen.mesh.updateMatrixWorld(true);
  const old=_boarMeshes.filter(o=>o.userData.boar===specimen);
  const proxy=new THREE.Mesh(g,m.material);proxy.matrixWorld.copy(m.matrixWorld);
  const matrix=specimen.mesh.matrixWorld,ray=new THREE.Raycaster();
  const coverage=[];
  for(const view of ['side','front','rear']){
   let visible=0,covered=0,combatOnly=0,miss=0;
   const side=view==='side',dir=new THREE.Vector3(side?-1:0,0,side?0:view==='front'?-1:1).transformDirection(matrix);
   for(let yi=0;yi<=20;yi++)for(let xi=0;xi<=(side?34:18);xi++){
    const y=.04+yi*.08,x=side?-1.12+xi*.08:-.72+xi*.08;
    const origin=new THREE.Vector3(side?4:x,y,side?x:view==='front'?4:-4).applyMatrix4(matrix);
    ray.set(origin,dir);
    const vHit=ray.intersectObject(proxy,false).length>0,bHit=ray.intersectObjects(old,false).length>0;
    if(vHit){visible++;if(bHit)covered++;else miss++;}
    else if(bHit)combatOnly++;
   }
   coverage.push({view,visible,covered,miss,combatOnly,ratio:visible?covered/visible:0});
  }
  const threshold=32*(specimen.isBoss?1.45:1);
  const transitions=[v.setLod(threshold+2,'medium',0),v.setLod(threshold+5,'medium',0),v.setLod(threshold,'medium',0)];
  const far=m.geometry.index.count/3;
  transitions.push(v.setLod(threshold-5,'medium',0));
  const qualityTransitions=[v.setLod(25*(specimen.isBoss?1.45:1),'low',0),v.setLod(25*(specimen.isBoss?1.45:1),'high',0),v.setLod(40*(specimen.isBoss?1.45:1),'high',2)];
  v.setLod(3,'high',0);
  const sameSkeleton=m.skeleton===skeleton,raycastsUnchanged=_boarMeshes.length===legacy;
  // Verify a weighted vertex actually deforms, not merely a bone transform.
  function sample(){
   specimen.mesh.updateMatrixWorld(true);m.skeleton.update();
   const pos=m.geometry.getAttribute('position'),si=m.geometry.getAttribute('skinIndex');
   const i=Array.from({length:pos.count},(_,i)=>i).find(i=>si.getX(i)===3&&pos.getY(i)<.10);
   const p=new THREE.Vector3().fromBufferAttribute(pos,i);
   return typeof m.boneTransform==='function'?m.boneTransform(i,p).toArray():null;
  }
  const rest=sample();
  for(let i=0;i<20;i++)v.update(.025,4,'chase',false,false,false,5,'medium',0);
  const run=sample(),gait=v.pose.gait,knee=v.bones[3].rotation.x;
  const displacement=rest&&run?Math.hypot(...run.map((x,i)=>x-rest[i])):null;
  v.update(.06,0,'attack',true,false,false,5,'medium',0);
  const attack=v.bones[1].position.z;
  v.update(.04,0,'idle',false,true,false,5,'medium',0);
  const recoil=v.pose.recoil;
  for(let i=0;i<30;i++)v.update(.025,0,'death',false,false,true,5,'medium',0);
  const death=v.pose.death,curl=v.bones[3].rotation.x;
  // The documented relaxed-death pose (2026-12-09) supersedes a
  // curled knee. Check all four pairs on both authored death flanks.
  const deathFlanks=[];
  for(const side of [-1,1]){
   v.update(.025,0,'death',false,false,true,5,'medium',0,false,side);
   deathFlanks.push({side,death:v.pose.death,eyes:m.morphTargetInfluences[0],
    joints:Array.from({length:4},(_,i)=>{
     const up=2+2*i,lo=up+1;
     return [v.bones[up].rotation.x,v.bones[lo].rotation.x,v.bones[up].rotation.z,v.bones[lo].rotation.z];
    })});
  }
  return {skinned:m.isSkinnedMesh,bones:v.bones.length,valid,blended,near,far,transitions,qualityTransitions,sameSkeleton,raycastsUnchanged,gait,knee,displacement,attack,recoil,death,curl,deathFlanks,coverage};
 },
 pose:(mode)=>{
  const v=specimen.visual; // update() owns pose; no direct write to the read-only view.
  if(mode==='far'){v.setLod(150,'medium',0);return;}
  v.setLod(3,'medium',0);
  for(let i=0;i<12;i++)v.update(.025,mode==='run'?5:0,mode==='run'?'chase':'idle',false,false,false,3,'medium',0);
 },
 meshContract:()=>{
  // Actual Three.js objects, with deterministic world RNG and optional visual attachment.
  for(const b of [...boars])removeSpecimen(b);specimen=null;
  const assets=ForestHunter.assets,attach=assets.attachBoarVisual,oldRandom=Math.random,radar=P.radar;
  const cases=[];P.radar=false;gamePaused=true;
  try{
   for(const key of ['normal','runner','armored','rabid','boss'])for(const attached of [false,true]){
    assets.attachBoarVisual=attached?attach:undefined;
    let seed=123456789,calls=0;const rng=()=>{calls++;seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    Math.random=rng;const b=new Boar(new THREE.Vector3(0,0,-5),1,key==='boss',key);boars.push(b);
    const draws=calls,restored=Math.random===rng,next=rng();
    Math.random=oldRandom;
    const nodes=[],paths=new Map(),geometries=new Map(),materials=new Map();
    const id=(map,o)=>{if(!map.has(o))map.set(o,map.size);return map.get(o);};
    function visit(o,path,visualBranch=false){
     const isVisual=visualBranch||!!o.userData.visualOnly;paths.set(o,path);
     const entry={path,type:o.type,name:o.name,position:o.position.toArray(),rotation:o.rotation.toArray(),scale:o.scale.toArray(),
      visible:o.visible,castShadow:o.castShadow,receiveShadow:o.receiveShadow,hitZone:o.userData.hitZone??null,visualOnly:!!o.userData.visualOnly,
      registered:_boarMeshes.includes(o),owner:o.userData.boar===b,uuid:isVisual?null:o.uuid};
     if(o.isMesh){
      const g=o.geometry,m=o.material;
      entry.geometry={id:id(geometries,g),type:g.type,parameters:g.parameters??null,vertices:g.attributes.position.count,indices:g.index?.count??null,shared:!!g.userData.forestSharedBoar,uuid:isVisual?null:g.uuid};
      entry.material={id:id(materials,m),type:m.type,color:m.color?.getHex()??null,emissive:m.emissive?.getHex()??null,roughness:m.roughness??null,metalness:m.metalness??null,opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite,colorWrite:m.colorWrite,uuid:isVisual?null:m.uuid};
     }
     nodes.push(entry);o.children.forEach((c,i)=>visit(c,path+'/'+i,isVisual));
    }
    visit(b.mesh,'root');
    const proxies=nodes.filter(n=>n.registered),meshes=nodes.filter(n=>n.geometry);
    if(!restored||b.mesh.userData.boar!==b||b.headBaseZ!==b.head.position.z||b.legs.length!==4||!paths.has(b.head)||b.legs.some(l=>!paths.has(l)))throw Error('mesh owner contract '+key);
    if(Boolean(b.visual)!==attached||proxies.length!==meshes.length-(attached?1:0)||proxies.some(n=>!n.owner||n.visualOnly||n.visible===attached)||meshes.filter(n=>n.visualOnly).length!==(attached?1:0))throw Error('proxy contract '+key);
    cases.push({key,attached,draws,next,restored,head:paths.get(b.head),headBaseZ:b.headBaseZ,legs:b.legs.map(l=>paths.get(l)),visual:attached?paths.get(b.visual.mesh):null,nodes});
    removeSpecimen(b);
   }
  }finally{Math.random=oldRandom;assets.attachBoarVisual=attach;P.radar=radar;}
  return cases;
 },
 matchedSetup:()=>{
  for(const b of [...boars])removeSpecimen(b);specimen=null;gamePaused=true;
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);camera.rotation.set(-.16,0,0);
  for(const w of P.weapons)w.model.visible=false;
  setQuality('medium',true);environment.weather().setTarget('clear',0);environment.updateEnvironmentVisuals(0);
 },
 matched:(key,lod)=>{
  if(lod==='near'){
   if(specimen)removeSpecimen(specimen);
   const boss=key==='boss';specimen=new Boar(new THREE.Vector3(0,0,boss?-7:-3.8),1,boss,boss?null:key);
   boars.push(specimen);specimen.update=()=>{};specimen.mesh.rotation.y=.78;specimen.syncGroundSupport();
   for(let i=0;i<12;i++)specimen.visual.update(.025,4,'chase',false,false,false,5,'medium',0);
  }
  specimen.visual.setLod(lod==='near'?3:150,'medium',0);
  scene.updateMatrixWorld(true);environment.renderFrame(camera);
  const stats=environment.volumetric().snapshot();
  return {key,lod:specimen.visual.pose.lod,quality:SETTINGS.quality,adaptive:PERF.adaptiveLevel,dpr:renderer.getPixelRatio(),
   camera:camera.matrixWorld.toArray(),root:specimen.mesh.matrixWorld.toArray(),pose:specimen.visual.pose,
   weather:environment.weather().snapshot().target,triangles:specimen.visual.mesh.geometry.index.count/3,drawCalls:stats.calls,renderTriangles:stats.triangles};
 },
 benchSetup:()=>{
  for(const b of [...boars])removeSpecimen(b);
  specimen=null;setQuality('medium',true);updateAdaptivePerformance=()=>{};
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);camera.rotation.set(-.10,0,0);
  const keys=['normal','runner','armored','rabid','boss','normal','runner','armored'];
  keys.forEach((key,i)=>{
   const x=(i%4-1.5)*2.7,z=-8-Math.floor(i/4)*4,boss=key==='boss';
   const b=new Boar(new THREE.Vector3(x,0,z),1,boss,boss?null:key);
   b.mesh.rotation.y=.65;b.update=()=>{};boars.push(b);
  });
  return boars.length;
 },
 benchMode:mode=>{
  for(const b of boars)b.visual.setLod(mode==='near'?3:150,'medium',0);
  return boars.reduce((sum,b)=>sum+b.visual.mesh.geometry.index.count/3,0);
 },
 benchSample:ms=>new Promise(resolve=>{
  const begin=performance.now(),calls=[],triangles=[];let frames=0;
  function tick(t){
   frames++;const stats=environment.volumetric().snapshot();calls.push(stats.calls);triangles.push(stats.triangles);
   const elapsed=t-begin;
   if(elapsed<ms){requestAnimationFrame(tick);return;}
   const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
   resolve({elapsedMs:Math.round(elapsed),frames,fps:frames*1000/elapsed,drawCalls:median(calls),renderTriangles:median(triangles)});
  }
  requestAnimationFrame(tick);
 })
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();\n'+actorRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();
 await page.waitForFunction(()=>!!document.pointerLockElement);
 const rendererProof=await reportActorRenderer(page,browser);
 await page.evaluate(()=>window.__boarQA.setup());
 const results=[];
 for(const key of ['normal','runner','armored','rabid','boss']){
  const r=await page.evaluate(key=>window.__boarQA.specimen(key,true),key);
  assert.equal(r.defaultVisibility,true);assert.equal(r.visualMeshes,1);
  assert.equal(r.visualInRaycast,false);assert.equal(r.raycastMeshes,r.legacyMeshes);
  assert.ok(r.renderTriangles>1000&&r.renderTriangles<12000);
  await page.waitForTimeout(500);await page.screenshot({path:join(out,key+'-before.png')});
  await page.evaluate(()=>window.__boarQA.toggle(false));
  await page.waitForTimeout(500);await page.screenshot({path:join(out,key+'-after.png')});
  await page.waitForFunction(()=>window.__boarQA.coatLoaded(),undefined,{timeout:6000});
  const life=await page.evaluate(()=>window.__boarQA.lifetime());
  assert.equal(life.shared,true);assert.equal(life.disposed,0);assert.equal(life.boneDisposed,life.boneTexture?1:0);
  const rig=await page.evaluate(()=>window.__boarQA.rig());
  assert.equal(rig.skinned,true);assert.equal(rig.bones,13);assert.ok(rig.valid&&rig.blended>20);
  assert.ok(rig.far<rig.near*.4);assert.deepEqual(rig.transitions,['near','far','far','near']);
  assert.deepEqual(rig.qualityTransitions,['far','near','far']);
  assert.ok(rig.sameSkeleton&&rig.raycastsUnchanged&&rig.gait>.9);
  assert.ok(rig.coverage.every(x=>x.visible>0&&x.covered+x.miss===x.visible));
  assert.ok(rig.displacement!==null&&rig.displacement>.02,'skinned vertex must move');
  console.log("Rig pose diagnostic",JSON.stringify({key,attack:rig.attack,recoil:rig.recoil,death:rig.death,curl:rig.curl}));
  assert.ok(rig.attack>.80&&rig.recoil>0&&rig.death===1);
  assert.ok(Math.abs(rig.curl-.18)<1e-10,'neutral death knee uses the authored relaxed pose');
  assert.equal(rig.deathFlanks.length,2);
  for(const {side,death,eyes,joints} of rig.deathFlanks){
   assert.equal(death,1);assert.equal(eyes,1);assert.equal(joints.length,4);
   for(let i=0;i<4;i++){
    const raised=(i%2===0?1:-1)*side>0,fore=i<2;
    const expected=[raised?(fore?.12:-.12):(fore?-.32:.32),raised?(fore?-.22:.20):(fore?.18:-.16),
     side*(raised?-.30:.09),side*(raised?-.12:.06)];
    assert.ok(joints[i].every((v,j)=>Math.abs(v-expected[j])<1e-10),JSON.stringify({key,side,i,actual:joints[i],expected}));
   }
  }
  await page.evaluate(()=>window.__boarQA.pose('run'));
  await page.waitForTimeout(300);await page.screenshot({path:join(out,key+'-run.png')});
  await page.evaluate(()=>window.__boarQA.pose('far'));
  await page.waitForTimeout(300);await page.screenshot({path:join(out,key+'-lod.png')});
  results.push({...r,...life,rig});
 }
 assert.equal(await page.evaluate(()=>window.__boarQA.benchSetup()),8);
 const benchmark=[];
 for(const mode of ['near','far','far','near']){
  const boarTriangles=await page.evaluate(mode=>window.__boarQA.benchMode(mode),mode);
  await page.waitForTimeout(600);
  const sample=await page.evaluate(()=>window.__boarQA.benchSample(1600));
  benchmark.push({mode,boarTriangles,...sample});
 }
 assert.ok(benchmark[1].boarTriangles<benchmark[0].boarTriangles*.4);
 assert.ok(benchmark[1].renderTriangles<benchmark[0].renderTriangles);
 writeFileSync(join(out,'boar-lod-benchmark.json'),JSON.stringify({renderer:rendererProof.renderer,unmasked:rendererProof.unmasked,viewport:'1280x720',quality:'medium',specimens:8,sameCamera:true,forcedLOD:true,benchmark},null,2));
 console.log('LOD benchmark',JSON.stringify(benchmark));
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 writeFileSync(join(out,'boar-visual.json'),JSON.stringify(results,null,2));
 const meshContract=await page.evaluate(()=>window.__boarQA.meshContract());
 assert.equal(meshContract.length,10);
 writeFileSync(join(out,'mesh-contract.json'),JSON.stringify(meshContract,null,2));
 await page.evaluate(()=>window.__boarQA.matchedSetup());
 const matched=[];
 for(const key of ['normal','runner','armored','rabid','boss'])for(const lod of ['near','far']){
  const frame=await page.evaluate(([key,lod])=>window.__boarQA.matched(key,lod),[key,lod]);
  assert.equal(frame.lod,lod);assert.equal(frame.quality,'medium');assert.equal(frame.adaptive,0);assert.equal(frame.dpr,1);
  matched.push(frame);await page.screenshot({path:join(out,'matched-'+key+'-'+lod+'.png')});
 }
 writeFileSync(join(out,'matched-frames.json'),JSON.stringify(matched,null,2));
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 console.log('RF05.e mesh contracts '+meshContract.length+' and fixed-pose frames '+matched.length+' PASS');
 console.log(JSON.stringify(results));console.log('Boar visual QA PASS');
}catch(error){await captureBrowserFailure(browser,'boar-visual');throw error;}
finally{await browser.close();}
