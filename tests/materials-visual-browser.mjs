import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const baseline=process.env.FOREST_MATERIALS_BASELINE==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[],shaderErrors=[];observePage(page,errors);page.on("console",m=>{if(m.type()==="error"&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
try{
 await page.route('**/src/game/environment.js',async route=>{
  const response=await route.fetch(),source=await response.text();
  const marker='      upgradeVegetation();';
  if(!source.includes(marker)){await route.fulfill({response,body:source});return;}
  const hook='      const savedRandom=Math.random,seedBefore=visualSeed;let initCalls=0;\n'+
    '      const countedRandom=()=>{initCalls++;return savedRandom();};Math.random=countedRandom;\n'+
    '      try{upgradeVegetation();}finally{const restored=Math.random===countedRandom;Math.random=savedRandom;globalThis.__vegInitProbe={calls:initCalls,restored,visualSeedUnchanged:visualSeed===seedBefore};}';
  const upgrade='      upgradeSurfaceMaterials();';
  const body=source.replace(marker,hook);
  const probe='      let calls2I=0;const prior2I=Math.random,counted2I=()=>{calls2I++;return prior2I();};Math.random=counted2I;try{upgradeSurfaceMaterials();}finally{const restored=Math.random===counted2I;Math.random=prior2I;globalThis.__materialsInitProbe={calls:calls2I,restored};}';
  await route.fulfill({response,body:body.includes(upgrade)?body.replace(upgrade,probe):body});
 });
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=`init();
let renderCount=0,enemy=null,viewmodel=null;
const renderOriginal=environment.renderFrame.bind(environment);
environment.renderFrame=(...args)=>{renderCount++;return renderOriginal(...args);};
window.__vegQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};
  for(const w of P.weapons)w.model.visible=false;
  return _treeColliders.slice().sort((a,b)=>a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z).slice(0,6).map(({x,z})=>({x,z}));
 },
 at:(x,z,yaw,pitch,h=CFG.playerHeight)=>{
  playerObj.position.set(x,environment.groundHeight(x,z)+h,z);playerObj.rotation.set(0,yaw,0);
  camera.position.set(0,0,0);camera.rotation.set(pitch,0,0);
  environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);
  environment.renderFrame(camera);
 },
 quality:(q,l=0)=>{setQuality(q,true);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();},
 weather:(name)=>{environment.weather().setTarget(name,0);environment.updateEnvironmentVisuals(0);},
 snapshot:()=>({colliders:_treeColliders.map(c=>[c.x,c.z,c.r,c.h]),props:_propMeshes.length,structures:structureBoxes.length,
  initProbe:globalThis.__vegInitProbe,materialsInitProbe:globalThis.__materialsInitProbe,renderCount,budget:environment.vegetationSnapshot?.(),memory:{...renderer.info.memory},stats:environment.volumetric().snapshot(),weather:environment.weather().snapshot()}),
 ready:()=>!FX.preparation||(FX.preparation.done&&!renderer.info.programs.some(p=>p.forestFinish)),
 surfaces:()=>{
  const groups={};scene.traverse(o=>{if(!o.isMesh||Array.isArray(o.material))return;const m=o.material;if(!m.userData.forestSurface&&!/^forest-(trunks|roots|ground|crown|grass|ferns)/.test(o.name))return;const k=o.name||m.userData.forestSurface;groups[k]={kind:m.userData.forestSurface||null,type:m.type,color:m.color?.getHex(),roughness:m.roughness,metalness:m.metalness,map:m.map?.uuid,normal:m.normalMap?.uuid||null,rough:m.roughnessMap?.uuid||null,encoding:m.map?.encoding,normalEncoding:m.normalMap?.encoding,roughEncoding:m.roughnessMap?.encoding,alpha:m.alphaTest,depthWrite:m.depthWrite};});return {groups,programs:renderer.info.programs?.length||0,memory:{...renderer.info.memory},weather:environment.weather().snapshot(),library:ForestHunter.assets.surfaceStats?.(),linear:THREE.LinearEncoding,srgb:THREE.sRGBEncoding};
 },
 tickWeather:(name,seconds)=>{environment.weather().setTarget(name,0);environment.updateEnvironmentVisuals(seconds);},
 surfaceRng:()=>{let calls=0;const old=Math.random;Math.random=()=>{calls++;return old();};try{ForestHunter.assets.surfaceBudget('low',2);ForestHunter.assets.surfaceBudget('high',0);}finally{Math.random=old;}return calls;},
 propPosition:(name)=>{const g=scene.children.find(o=>o.name==='forest-prop-'+name&&(name!=='barrel'||o.children.some(m=>m.userData.prop)));return g?.position.toArray();},
 rockPosition:()=>{const m=scene.getObjectByName('forest-boulders'),a=new THREE.Matrix4();m.getMatrixAt(0,a);return a.elements.slice(12,15);},
 randomCheck:()=>{let calls=0;const old=Math.random;Math.random=()=>{calls++;return old();};try{playerObj.position.x+=4;environment.updateEnvironmentVisuals(0);}finally{Math.random=old;}return calls;},
 reduced:(v)=>{menu.prefs.reduced=v;environment.updateEnvironmentVisuals(0);},
 groundCheck:()=>{
  scene.updateMatrixWorld(true);
  const ground=scene.getObjectByName('forest-ground'),mat=new THREE.Matrix4(),ray=new THREE.Raycaster();
  let checks=0,maxError=0,maxColliderError=0;
  for(const m of scene.children.filter(o=>/^forest-(grass-|ferns|roots|trunks-)/.test(o.name))){
   const trunk=m.name.startsWith('forest-trunks-');
   if(trunk)m.geometry.computeBoundingBox();
   for(let i=0;i<m.count;i+=Math.max(1,Math.floor(m.count/12))){
    m.getMatrixAt(i,mat);mat.premultiply(m.matrixWorld);const e=mat.elements;
    ray.set(new THREE.Vector3(e[12],10,e[14]),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObject(ground,false)[0];if(!hit)throw Error('Missing ground ray');
    const base=trunk?e[13]+m.geometry.boundingBox.min.y*Math.hypot(e[4],e[5],e[6]):e[13];
    maxError=Math.max(maxError,Math.abs(base-hit.point.y));checks++;
    if(trunk)maxColliderError=Math.max(maxColliderError,Math.min(..._treeColliders.map(c=>Math.hypot(c.x-e[12],c.z-e[14]))));
   }
  }
  return {checks,maxError,maxColliderError};
 },
 enemy:(x,z,key='normal')=>{
  if(enemy){scene.remove(enemy.mesh);_boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==enemy);disposeObject3D(enemy.mesh,true);}
  enemy=new Boar(new THREE.Vector3(x,0,z),1,key==='boss',key==='boss'?null:key);
  enemy.mesh.rotation.y=Math.PI;scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  return new THREE.Vector3(x,environment.groundHeight(x,z)+.7,z).project(camera).toArray();
 },
 enemyMaterials:()=>({variant:enemy.variantKey,skinned:enemy.visual.mesh.isSkinnedMesh,wet:ForestHunter.assets.surfaceWetUniform.value,roughness:enemy.visual.material.roughness}),
 clearEnemy:()=>{if(enemy){scene.remove(enemy.mesh);_boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==enemy);disposeObject3D(enemy.mesh,true);enemy=null;}},
 weapon:type=>{
  if(viewmodel)camera.remove(viewmodel);viewmodel=wmodel(type);camera.add(viewmodel);viewmodel.position.set(.25,-.3,-.5);viewmodel.rotation.set(0,0,0);
  for(let i=0;i<60;i++)viewmodel.updateViewVisual({dt:.016,reloading:false,progress:0,aiming:false,reduced:false,zoom:1});
  const mats=new Set();viewmodel.traverse(m=>{if(m.isMesh)mats.add(m.material);});
  const other=wmodel(type),shared=new Set();other.traverse(m=>{if(m.isMesh)shared.add(m.material);});
  return {type,privateNames:[...mats].filter(m=>!shared.has(m)).map(m=>m.name).sort(),
   materials:[...mats].map(m=>({kind:m.userData.forestSurface||null,own:!!m.userData.ownFinish,
    roughness:m.roughness,metalness:m.metalness,transparent:m.transparent,map:m.map?.encoding,normal:m.normalMap?.encoding,rough:m.roughnessMap?.encoding}))};
 },
 clearWeapon:()=>{if(viewmodel){camera.remove(viewmodel);viewmodel=null;}},
 disposal:()=>{const before=ForestHunter.assets.surfaceStats(),m=new THREE.MeshStandardMaterial();ForestHunter.assets.bindSurface(THREE,m,'stone',{wet:1});const map=m.map;let disposed=0;const listener=()=>disposed++;map.addEventListener('dispose',listener);const o=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),m);disposeObject3D(o,true);map.removeEventListener('dispose',listener);return {disposed,before,after:ForestHunter.assets.surfaceStats()};},
 pause:()=>setPaused(true)
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const call=(method,...args)=>page.evaluate(([method,args])=>window.__vegQA[method](...args),[method,args]);
 const trees=await call('setup'),t=trees[0],initial=await call('snapshot'),report={baseline,trees,initial,views:[]};
 const shot=async(name,q,l,x,z,yaw,pitch,h)=>{await call('quality',q,l);await call('at',x,z,yaw,pitch,h);await page.screenshot({path:join(out,name+'.png')});const s=await call('snapshot');assert.deepEqual(s.colliders,initial.colliders);assert.equal(s.props,initial.props);report.views.push({name,q,l,budget:s.budget,memory:s.memory,stats:s.stats,surfaces:await call("surfaces")});return s;};
 for(const [q,l] of [['low',0],['medium',0],['high',0],['high',1],['high',2]])await shot(q+'-'+l,q,l,t.x,t.z+8,0,.2);
 await shot('trunk-root','high',0,t.x,t.z+3,0,-.28,1.3);
 await shot('grass-close','high',0,t.x+3,t.z+4,0,-.4,.65);
 await shot('mid-distance','high',0,t.x,t.z+32,0,.08);
 await shot('far-distance','high',0,t.x,t.z+65,0,.04);
 for(const w of ['clear','cloudy','overcast','drizzle','rain','fog']){
  await call('weather',w);
  await shot('weather-'+w,'medium',0,t.x,t.z+9,0,.12);
 }
 await call('quality','high',0);await call('tickWeather','clear',120);await call('at',t.x,t.z+3,0,-.28,1.3);report.dry=await call('surfaces');await page.screenshot({path:join(out,'material-dry.png')});
 await call('tickWeather','rain',30);await call('at',t.x,t.z+3,0,-.28,1.3);report.wet=await call('surfaces');await page.screenshot({path:join(out,'material-wet.png')});
 await call('tickWeather','clear',120);report.dried=await call('surfaces');
 await call('weather','rain');
 const wind=(await call('snapshot')).weather.windUniform;
 await call('reduced',true);assert.ok((await call('snapshot')).weather.windUniform<wind);
 await call('reduced',false);
 assert.equal(await call('randomCheck'),0);
 if(!baseline){
  const highMat=report.views[2].surfaces,lowMat=report.views[0].surfaces;
  const trunks=Object.values(highMat.groups).filter(g=>g.kind==='bark'&&g.type==='MeshStandardMaterial');
  assert.ok(trunks.length>=3&&trunks.every(g=>g.encoding===highMat.srgb&&g.normal&&g.rough&&g.normalEncoding===highMat.linear&&g.roughEncoding===highMat.linear));
  assert.equal(new Set(trunks.map(g=>g.map)).size,1);
  assert.ok(Object.values(lowMat.groups).filter(g=>g.kind==='bark'&&g.type==='MeshStandardMaterial').every(g=>!g.normal&&!g.rough));
  assert.ok(highMat.library.tiles.length<=7);assert.equal(await call('surfaceRng'),0);
  const barkDry=report.dry.groups['forest-trunks-0'],barkWet=report.wet.groups['forest-trunks-0'],barkDried=report.dried.groups['forest-trunks-0'];
  assert.ok(barkWet.roughness<barkDry.roughness&&barkWet.color!==barkDry.color&&barkDried.roughness>barkWet.roughness);
  const crowns=Object.entries(report.wet.groups).filter(([k,v])=>k.startsWith('forest-crown-near-'));assert.ok(crowns.length>3&&crowns.every(([k,v])=>v.depthWrite&&v.alpha===0&&!v.map));
  assert.ok(initial.budget,'vegetation diagnostic missing');
  assert.deepEqual(initial.initProbe,{calls:0,restored:true,visualSeedUnchanged:true});
  assert.deepEqual(initial.materialsInitProbe,{calls:0,restored:true});
  for(const v of report.views){
   assert.ok(v.budget.grassTiles>100&&v.budget.grassNear+v.budget.grassFar<=v.budget.grassCapacity);
   assert.deepEqual(v.budget.geometryIds,initial.budget.geometryIds);
   for(const t of v.budget.trees)assert.equal(t.trunks,t.near+t.far);
  }
  const low=report.views[0].budget,high=report.views[2].budget;
  assert.equal(low.grassNear,0);assert.equal(low.roots,0);
  assert.ok(high.grassFar>0&&high.roots>0&&high.ferns>0&&high.fernTiles>0);
  assert.ok(high.grassNear+high.grassFar>low.grassFar);
  await call('quality','high',0);await call('at',t.x,t.z+8,0,.2);
  // Compare identical resource states after the quality change has finished
  // preparing shaders. Pending compilation is independent of the walk.
  await page.waitForFunction(()=>window.__vegQA.ready());
  const a=await call('snapshot'),surfaceA=await call('surfaces');
  for(let i=0;i<6;i++)await call('at',t.x+i*4,t.z+8,0,.2);
  await call('at',t.x,t.z+8,0,.2);const b=await call('snapshot'),surfaceB=await call('surfaces');
  assert.deepEqual(b.budget.geometryIds,a.budget.geometryIds);
  assert.ok(b.memory.geometries<=a.memory.geometries+2,'geometry resources grew');
  assert.ok(b.memory.textures<=a.memory.textures+1,'texture resources grew');
  assert.equal(surfaceA.programs,surfaceB.programs);assert.deepEqual(surfaceA.library.tiles,surfaceB.library.tiles);
  report.resourceCheck={before:a.memory,after:b.memory,programsBefore:surfaceA.programs,programsAfter:surfaceB.programs};
  report.groundCheck=await call('groundCheck');
  assert.ok(report.groundCheck.checks>20&&report.groundCheck.maxError<.06&&report.groundCheck.maxColliderError<.001);
  await call('weather','clear');await call('at',t.x+3,t.z+12,0,-.08);
  report.enemyProjection=await call('enemy',t.x+3,t.z+4);
  assert.ok(Math.abs(report.enemyProjection[0])<.9&&Math.abs(report.enemyProjection[1])<.9);
  await call('at',t.x+3,t.z+12,0,-.08);
  await page.screenshot({path:join(out,'enemy-understory.png')});
  for(const name of ['tent','gazebo','campfire','barrel','bench','crate']){
   const pos=await call('propPosition',name);assert.ok(pos,name+' missing');
   const [x,y,z]=pos;await shot('prop-'+name,'high',0,x,z+(name==='tent'||name==='gazebo'?7:3),0,name==='tent'||name==='gazebo'?.08:-.22,1.35);
  }
  const rock=await call('rockPosition');await shot('boulder-close','high',0,rock[0],rock[2]+3.2,0,-.17,1.1);
  await call('clearEnemy');await call('tickWeather','clear',120);await call('at',0,0,0,-.12,1.72);report.boars=[];
  for(const key of ['normal','runner','armored','rabid','boss']){
   await call('enemy',0,key==='boss'?-7:-3.8,key);await call('at',0,0,0,-.12,1.72);await page.screenshot({path:join(out,'boar-'+key+'.png')});const m=await call('enemyMaterials');assert.ok(m.skinned);report.boars.push({key,...m});
  }
  await call('clearEnemy');report.weapons=[];
  for(const type of ['pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine']){
   const m=await call('weapon',type);
   // Only the moving optic and per-weapon finish controls are cloned by createWeaponVisual.
   const privateNames={pistol:['sobol-charcoal','sobol-enamel'],bazooka:['grom-olive','grom-signal'],sniper:['taigaGlass']};
   assert.deepEqual(m.privateNames,privateNames[type]||[],type);
   assert.ok(m.materials.some(mat=>mat.kind==='fabric'&&mat.normal===highMat.linear),type);
   const metal=m.materials.filter(mat=>mat.kind==='metal');
   assert.ok(metal.every(mat=>mat.rough===highMat.linear),type);
   if(['pistol','shotgun','crossbow'].includes(type))assert.ok(metal.length>0,type);
   else {
    // Authored finishes supply metalness and roughness directly. The AKM
    // uses a separate wood map and solid steel, the others use textured metal.
    const own=m.materials.filter(mat=>mat.own&&mat.metalness>=.2&&mat.roughness>0&&mat.roughness<=1);
    if(type==='rifle')assert.ok(own.some(mat=>mat.map==null)&&m.materials.some(mat=>mat.own&&mat.map===highMat.srgb),type);
    else assert.ok(own.some(mat=>mat.map===(['trap','mine'].includes(type)?highMat.linear:highMat.srgb)),type);
   }
   assert.ok(m.materials.every(m=>!m.kind||m.map===highMat.srgb));await call('at',0,0,0,-.04,1.72);await page.screenshot({path:join(out,'weapon-'+type+'.png')});report.weapons.push(m);
  }
  await call('clearWeapon');report.disposal=await call('disposal');assert.equal(report.disposal.disposed,0);assert.deepEqual(report.disposal.before,report.disposal.after);
  await call('pause');await page.waitForTimeout(300);
  const paused=await call('snapshot');await page.waitForTimeout(500);
  report.pausedRenders=(await call('snapshot')).renderCount-paused.renderCount;assert.equal(report.pausedRenders,0);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 writeFileSync(join(out,'materials-report.json'),JSON.stringify(report,null,2));
 console.log('Materials visual checks PASS',baseline?'baseline':'updated');
}catch(e){await captureBrowserFailure(browser,'materials-visual');throw e;}finally{await browser.close();}
