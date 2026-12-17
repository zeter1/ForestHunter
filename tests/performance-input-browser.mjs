import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const hardware=process.env.FOREST_INPUT_HARDWARE==='1';
const args=hardware?['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:['--enable-webgl','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args});
const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
const page=await context.newPage(),errors=[];
observePage(page,errors);
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const result={hardware,browser:browser.version(),executable:process.env.CHROME_PATH||chromium.executablePath(),errors};
await context.addInitScript(()=>{
  let seed=123456789,locked=null;
  Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>locked});
  window.__testSetLock=value=>{locked=value;};
  const change=()=>queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')));
  Element.prototype.requestPointerLock=function(){locked=this;change();return Promise.resolve();};
  document.exitPointerLock=()=>{locked=null;change();};
});
const marker='init();\n}';
const hook=String.raw`
init();
window.__inputQA={
  setup(){
    for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
    boars=[];_boarMeshes=[];spawnTimer=-1e9;bossSpawnPending=false;P.damageGrace=1e6;
    setQuality('low',true);
    // Find a genuinely clear site independently of the heading calculation.
    const site=[[0,0],[10,0],[-10,0],[0,10],[0,-10],[20,20]].find(([x,z])=>
      Array.from({length:8},(_,i)=>i*Math.PI/4).every(a=>solidSweepFraction(x,z,Math.cos(a),Math.sin(a))===1));
    if(!site)throw Error('No clear fixture site');
    playerObj.position.set(site[0],playerFloorHeight(...site),site[1]);P.onGround=true;P.vel.y=0;
    return playerObj.position.toArray();
  },
  mouse(){
    playerObj.rotation.y=0;camera.rotation.set(0,0,0);keys={};
    const dispatch=(x,y,age=0)=>{
      const ev=new MouseEvent('mousemove',{bubbles:true,movementX:x,movementY:y});
      Object.defineProperties(ev,{movementX:{value:x},movementY:{value:y},timeStamp:{value:performance.now()-age}});
      document.dispatchEvent(ev);
      return [playerObj.rotation.y,camera.rotation.x];
    };
    const normal=dispatch(20,-10),flick=dispatch(120,80),stale=dispatch(80,40,400),outlier=dispatch(10000,-10000),invalid=dispatch(NaN,1);
    unlockedResume=true;window.__testSetLock(null);
    const unlocked=dispatch(80,80);
    window.__testSetLock(renderer.domElement);unlockedResume=false;
    gamePaused=true;const paused=dispatch(80,80);gamePaused=false;
    return {normal,flick,stale,outlier,invalid,unlocked,paused,sensitivity:SETTINGS.sensitivity};
  },
  movement(base){
    const rows=[],steps=[{name:'forward',f:1,s:0,keys:{ArrowUp:true}},{name:'back',f:-1,s:0,keys:{ArrowDown:true}},
      {name:'left',f:0,s:-1,keys:{ArrowLeft:true}},{name:'right',f:0,s:1,keys:{ArrowRight:true}},
      {name:'diagonal',f:1,s:1,keys:{ArrowUp:true,ArrowRight:true}},{name:'opposites',f:0,s:0,keys:{ArrowUp:true,ArrowDown:true}}];
    for(const yaw of [0,.5,Math.PI/2,Math.PI])for(const pitch of [0,Math.PI/2,-Math.PI/2])for(const step of steps){
      playerObj.position.fromArray(base);playerObj.rotation.set(0,yaw,0);camera.rotation.set(pitch,0,0);
      P.onGround=true;P.vel.y=0;P.stepTimer=0;keys=step.keys;playerObj.updateMatrixWorld(true);
      const dt=1/60,speed=playerMoveSpeed(P,CFG,false);
      updatePlayer(dt);
      rows.push({yaw,pitch,name:step.name,f:step.f,s:step.s,speed,dt,dx:playerObj.position.x-base[0],dz:playerObj.position.z-base[2]});
    }
    keys={};playerObj.position.fromArray(base);playerObj.rotation.set(0,Math.PI,0);camera.rotation.set(0,0,0);P.onGround=true;P.vel.y=0;
    return rows;
  },
  breakdown(){
    // Diagnostic only, outside measured windows: actual renderBufferDirect calls.
    const groups=new Map(),orig=renderer.renderBufferDirect;
    renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
      if(object?.isMesh&&geometry){
        const index=geometry.index,positions=geometry.attributes?.position,limit=index?.count??positions?.count??0,range=geometry.drawRange;
        const start=Math.max(0,range?.start??0,group?.start??0);
        const end=Math.min(limit,(range?.start??0)+(range?.count??Infinity),(group?.start??0)+(group?.count??Infinity));
        const count=Math.floor(Math.max(0,end-start)/3)*(object.isInstancedMesh?object.count:1);
        let owner=object;while(owner&&!owner.name)owner=owner.parent;
        const label=(owner?.name||'(unnamed)')+' / '+geometry.type;
        const item=groups.get(label)||{label,calls:0,triangles:0,instances:0};
        item.calls++;item.triangles+=count;item.instances+=object.isInstancedMesh?object.count:1;groups.set(label,item);
      }
      return orig.apply(this,arguments);
    };
    try{environment.renderFrame(camera);}finally{renderer.renderBufferDirect=orig;}
    const rows=[...groups.values()].sort((a,b)=>b.triangles-a.triangles);
    return {estimatedMeshTriangles:rows.reduce((s,r)=>s+r.triangles,0),meshCalls:rows.reduce((s,r)=>s+r.calls,0),top:rows.slice(0,20),
      crownTriangles:rows.filter(r=>r.label.startsWith('forest-crown-near-')).reduce((n,r)=>n+r.triangles,0),
      render:environment.volumetric?.().snapshot?.()||renderer.info.render};
  },
  crownProfiles(){
    const hashArrays=arrays=>{let h=2166136261;for(const a of arrays){const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);for(const v of bytes)h=Math.imul(h^v,16777619);}return (h>>>0).toString(16).padStart(8,'0');};
    const result={};
    const tiles=scene.children.filter(m=>m.name.startsWith('forest-crown-near-'));
    const directLights=scene.children.filter(o=>o.isPointLight&&o.visible).map(o=>({name:o.name,intensity:o.intensity}));
    for(const q of ['low','medium','high','ultra']){
      setQuality(q,true);scene.updateMatrixWorld(true);
      const full=this.breakdown(),geos=[...new Map(tiles.map(m=>[m.geometry.index,m.geometry])).values()];
      const matrices=hashArrays(tiles.map(m=>m.instanceMatrix.array));
      const ids=tiles.map(m=>m.geometry.uuid);
      const triangleCounts=geos.map(g=>g.index.count/3);
      const geometryHash=geos.map(g=>hashArrays([g.index.array,g.attributes.position.array,g.attributes.normal.array,g.attributes.color.array]));
      const profile={crownTriangles:full.crownTriangles,sceneTriangles:full.render.sceneTriangles,meshCalls:full.meshCalls,tiles:tiles.length,
        treeCount:tiles.reduce((n,m)=>n+m.count,0),matrices,triangleCounts,geometryHash,
        allOpaqueVolumetric:tiles.every(m=>m.geometry.userData.forestVolume&&!m.material.alphaTest&&!m.material.map&&m.material.depthWrite&&m.frustumCulled)};
      PERF.adaptiveLevel=2;applyAdaptiveVisualBudget();
      profile.stableAdaptive=ids.every((id,i)=>tiles[i].geometry.uuid===id)&&matrices===hashArrays(tiles.map(m=>m.instanceMatrix.array));
      result[q]=profile;
    }
    setQuality('low',true);
    return {profiles:result,directLights};
  }
};
}`;
try{
  await page.route('**/src/game/runtime.js',async route=>{
    const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
    assert.ok(source.includes(marker));
    await route.fulfill({response,body:source.replace(marker,hook)});
  });
  await page.goto(new URL('?perf=1',process.env.FOREST_URL||'http://127.0.0.1:8765/').href);
  await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready',null,{timeout:60000});
  await page.locator('#hunt-btn').click();
  await page.getByRole('button',{name:'Выйти на охоту'}).click();
  await page.waitForFunction(()=>!!document.pointerLockElement);
  const base=await page.evaluate(()=>window.__inputQA.setup());
  result.mouse=await page.evaluate(()=>window.__inputQA.mouse());
  const m=result.mouse,s=m.sensitivity,near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' != '+b);
  near(m.normal[0],-20*s);near(m.normal[1],10*s);near(m.flick[0],-140*s);near(m.flick[1],-70*s);
  for(const name of ['stale','outlier','invalid','unlocked','paused'])assert.deepEqual(m[name],m.flick,name+' changed orientation');
  result.movement=await page.evaluate(base=>window.__inputQA.movement(base),base);
  for(const r of result.movement){
    const n=Math.hypot(r.f,r.s)||1;
    const dx=(-Math.sin(r.yaw)*r.f+Math.cos(r.yaw)*r.s)/n*r.speed*r.dt;
    const dz=(-Math.cos(r.yaw)*r.f-Math.sin(r.yaw)*r.s)/n*r.speed*r.dt;
    near(r.dx,dx);near(r.dz,dz);
  }
  await page.waitForFunction(()=>window.forestPerformanceSnapshot().frames>=3,null,{timeout:60000});
  result.diagnostics=await page.evaluate(()=>window.forestPerformanceSnapshot());
  assert.ok(result.diagnostics.frames>=3&&result.diagnostics.frames<=2048);
  assert.ok(result.diagnostics.rejectedMouse>=3);
  assert.ok(result.diagnostics.maxMs>0&&result.diagnostics.fps>0&&result.diagnostics.renderer);
  assert.match(result.diagnostics.revision,/^\d+$/);
  if(hardware)assert.ok(/ANGLE.*(?:D3D11|Direct3D11)/i.test(result.diagnostics.renderer)&&!/swiftshader|software|basic render|llvmpipe/i.test(result.diagnostics.renderer),result.diagnostics.renderer);
  result.breakdown=await page.evaluate(()=>window.__inputQA.breakdown());
  assert.ok(result.breakdown.meshCalls>0&&result.breakdown.estimatedMeshTriangles>0);
  result.crowns=await page.evaluate(()=>window.__inputQA.crownProfiles());
  console.log('Crown budget:',JSON.stringify(result.crowns));
  const {low,medium,high,ultra}=result.crowns.profiles;
  for(const p of [low,medium,high,ultra]){
    assert.equal(p.treeCount,high.treeCount);assert.equal(p.tiles,high.tiles);assert.equal(p.matrices,high.matrices);
    assert.ok(p.allOpaqueVolumetric&&p.stableAdaptive);
  }
  assert.deepEqual(high.triangleCounts,ultra.triangleCounts);
  assert.deepEqual(high.geometryHash,ultra.geometryHash);
  assert.ok(low.crownTriangles<high.crownTriangles*.4,'low crown budget must remove at least 60% of submitted crown triangles');
  assert.ok(medium.crownTriangles<high.crownTriangles*.7,'medium crown budget must remove at least 30%');
  assert.ok(low.sceneTriangles<high.sceneTriangles*.6,'low total draw budget must be substantially lower');
  assert.ok(result.diagnostics.input.recent.some(f=>f.accepted===2&&f.rejected>=3&&f.dx===140));
  await page.evaluate(()=>document.exitPointerLock());
  const button=page.locator('#save-perf-report');
  await button.waitFor({state:'visible'});
  assert.ok(await button.evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight));
  const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
  const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);
  const exported=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  assert.ok(exported.input.recent.some(f=>!f.locked)&&exported.rejectedMouse>=3);
  assert.equal(exported.revision,result.diagnostics.revision);
  await page.screenshot({path:join(out,'performance-pause.png')});
  assert.deepEqual(errors,[]);
  console.log('Input browser contracts PASS: '+result.movement.length+' movement cases, mouse guards, diagnostics.');
  console.log('Diagnostics:',JSON.stringify(result.diagnostics));
  console.log('Draw breakdown:',JSON.stringify(result.breakdown));
}catch(error){result.error=String(error);await captureBrowserFailure(browser,'performance-input');throw error;}
finally{writeFileSync(join(out,'performance-input.json'),JSON.stringify(result,null,2));await context.close();await browser.close();}
