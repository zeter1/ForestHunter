import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,actorQAArgs,actorRendererHook,reportActorRenderer} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:actorQAArgs(['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])});
const page=await browser.newPage({viewport:{width:1100,height:750}});
const errors=[];observePage(page,errors);await installSafePointerLock(page.context(),true);
if(process.env.FOREST_ACTOR_HARDWARE==='1'){
 const seed=Number(process.env.FOREST_WORLD_SEED||123456789)>>>0;
 await page.addInitScript(s=>{Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};},seed);
 console.log('Actor QA world seed:',seed);
}
try{
  await page.route('**/src/game/runtime.js',async route=>{
    const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
    assert.ok(source.includes(marker));
    const hook=`init();
window.__relaxedDeathQA=(()=>{
  let site,b;
  function setup(){
    gamePaused=true;setQuality('medium',true);
    for(const a of boars){a.removed=true;scene.remove(a.mesh);disposeObject3D(a.mesh,true);}
    boars=[];_boarMeshes=[];
    for(let x=-60;x<=60&&!site;x+=5)for(let z=-60;z<=60;z+=5)if(!isBlocked(new THREE.Vector3(x,0,z),8)){site=new THREE.Vector3(x,environment.groundHeight(x,z),z);break;}
    if(!site)throw Error('No open test site');
  }
  function frame(){
    scene.updateMatrixWorld(true);
    environment.renderFrame(camera);
  }
  function spawn(key,side,lod){
    if(b){b.mesh.visible=false;}
    for(const stain of scene.children.filter(m=>m.name==='boar-death-blood')){scene.remove(stain);disposeObject3D(stain,true);}
    b=new Boar(site.clone(),1,key==='boss',key);boars.push(b);
    b.mesh.rotation.y=Math.PI/2;b.syncGroundSupport();
    const scale=b.mesh.scale.x;
    const pos=site.clone().add(new THREE.Vector3(2.1*scale,CFG.playerHeight,-side*2.4*scale));
    playerObj.position.copy(pos);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);
    camera.lookAt(site.clone().add(new THREE.Vector3(.12*scale,.52*scale,0)));
    b.visual.setLod(lod==='far'?1000:2,'medium',0);
    const open=b.visual.mesh.morphTargetInfluences[0];
    b.takeDmg(b.hp+1,null,{weaponType:'pistol'});b.deathPose.side=side;
    // Remove loot from this visual fixture, retaining the actual corpse.
    for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
    const dist=lod==='far'?1000:2;
    const steps=[];
    for(let i=0;i<8;i++){b.dyingTime+=.1;updateCorpsePose(b,.1,dist);steps.push(b.visual.mesh.morphTargetInfluences[0]);}
    if(lod==='near'&&(key==='normal'||key==='boss'))frame();
    const v=b.visual,defs=ForestHunter.assets.boar.bones,hooves=[];
    b.mesh.updateMatrixWorld(true);
    for(let i=0;i<4;i++){
      const up=2+2*i,lo=up+1,h=defs[up][2],k=defs[lo][2];
      const hip=v.bones[up].getWorldPosition(new THREE.Vector3());
      const hoof=v.bones[lo].localToWorld(new THREE.Vector3(h[0]-k[0],.035-k[1],h[2]+.079-k[2]));
      const local=b.mesh.worldToLocal(hoof.clone());
      const knee=b.mesh.worldToLocal(v.bones[lo].getWorldPosition(new THREE.Vector3()));
      hooves.push({raised:h[0]*side>0,dy:(hoof.y-hip.y)/scale,gap:hoof.y-environment.groundHeight(hoof.x,hoof.z),roll:v.bones[up].rotation.z,localY:local.y,kneeY:knee.y,localZ:local.z});
    }
    const raw=ForestHunter.assets.boar.variants[key][v.pose.lod],eye=v.mesh.geometry.morphAttributes.position[0];
    return {key,side,lod:v.pose.lod,open,steps,closed:v.mesh.morphTargetInfluences[0],morphCount:raw.closedEye.length,attributeCount:eye.count,settled:b.deathPose.settled,gap:corpseSurfaceGap(b),hooves};
  }
  return {setup,spawn};
})();
}`;
    await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();\n'+actorRendererHook))});
  });
  await page.goto(process.env.FOREST_URL);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'\u0412\u044b\u0439\u0442\u0438 \u043d\u0430 \u043e\u0445\u043e\u0442\u0443'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 await reportActorRenderer(page,browser);
  await page.evaluate(()=>window.__relaxedDeathQA.setup());
  const cases=[];
  for(const key of ['normal','runner','armored','rabid','boss'])for(const side of [-1,1])for(const lod of ['near','far']){
    const r=await page.evaluate(([key,side,lod])=>window.__relaxedDeathQA.spawn(key,side,lod),[key,side,lod]);cases.push(r);
    if(key==='normal'&&lod==='near')await page.screenshot({path:join(out,'normal-'+side+'.png')});
    if(key==='boss'&&lod==='near')await page.screenshot({path:join(out,'boss-'+side+'.png')});
  }
  writeFileSync(join(out,'relaxed-death.json'),JSON.stringify({cases,errors},null,2));
  console.log(JSON.stringify({cases,errors}));
  for(const c of cases){assert.equal(c.open,0);assert.equal(c.closed,1);assert.ok(c.morphCount>100&&c.settled);assert.ok(c.steps.every((x,i)=>i===0||x>=c.steps[i-1]));assert.ok(Math.abs(c.gap-.018)<1e-5);assert.ok(c.hooves.filter(h=>h.raised).every(h=>h.dy<-.12),JSON.stringify(c));assert.ok(c.hooves.every(h=>h.localY<.17&&h.kneeY<.34),JSON.stringify(c));for(const i of [0,2])assert.ok(Math.abs(c.hooves[i].localZ-c.hooves[i+1].localZ)>.10,JSON.stringify(c));}
  assert.deepEqual(errors,[]);
  console.log('20 death cases: closed-eye morph, both flanks, upper hoof drop, outward reach, stagger, ground support PASS');
}catch(e){await captureBrowserFailure(browser,'boar-relaxed-death');throw e;}finally{await browser.close();}
