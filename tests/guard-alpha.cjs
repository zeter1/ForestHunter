// Isolated combat benchmark for tests/coast-browser.cjs. Frames use a fixed
// simulation step while the renderer runs on the browser's real RAF clock.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
function probe(){
  window.alphaTrial=async function({count=4,mode='normal',frames=360,quality='high'}={}){
    const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const shop=shops[0],defense=shop.defense;
    setQuality(quality);
    for(const b of boars){b.removed=true;scene.remove(b.mesh);}
    boars=[];_boarMeshes=[];spawnTimer=-1e9;
    P.level=7;P.kills=17;menu.prefs.invulnerable=true;unlimitedArsenalActive=true;
    const yaw=.96;
    coastQA.view(0,-6,yaw,-.035,'day','rain',30,'winter');
    if(!P.weapons.some(w=>w.type==='rifle'))addWeapon('rifle');
    switchWeapon(P.weapons.findIndex(w=>w.type==='rifle'));
    setAimState(false);
    for(let i=0;i<60;i++)updateViewMotion(1/60);
    for(const post of ForestHunter.ai.shopGuards.posts.slice(defense.guards.length,count)){
      ForestHunter.assets.withVisualRandom(()=>defense.hire(post));
      renderer.includeForestActors?.([defense.guards.at(-1).view.root]);
    }
    for(const [x,z] of [[78,-27],[-82,-31],[-40,65],[46,68]]){
      const b=new Boar(new THREE.Vector3(x,0,z),1.96,false,'normal');
      b.foraging=true;boars.push(b);
    }
    const prog=()=>renderer.info.programs.length;
    const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const pending=[],rows=[],gpu=[];
    function poll(){
      if(!ext)return;
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
        for(const [q] of pending)gl.deleteQuery(q);
        pending.length=0;return;
      }
      while(pending.length&&gl.getQueryParameter(pending[0][0],gl.QUERY_RESULT_AVAILABLE)){
        const [q,i]=pending.shift(),time=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
        if(Number.isFinite(time)&&time>0)gpu.push({frame:i,time});
        gl.deleteQuery(q);
      }
    }
    for(let i=0;i<24||!coastQA.ready();i++){if(i>1300)throw Error('Preparation did not finish');await raf();}
    const startPrograms=prog(),start=performance.now();
    const boss=bossBoar=new Boar(new THREE.Vector3(-Math.sin(yaw)*6.8,0,-6-Math.cos(yaw)*6.8),1+P.level*.12,true);
    const spawn=performance.now()-start;
    bossActive=true;boars.push(boss);boss.hp=boss.maxHp=1000000;
    document.getElementById('boss-wrap').style.display='flex';
    const initial=P.shotCount;
    let r=null,n=0,guardHits=0,hunterHits=0;
    const receive=boss.takeDmg;
    boss.takeDmg=function(d,p,meta,...a){
      if(meta.guard)guardHits++;else hunterHits++;
      return receive.call(this,d,p,meta,...a);
    };
    for(const [obj,key,label] of [[defense,'update','guards'],[environment,'groundHitDistance','ground'],[FX.bulletBlood,'emit','skin']]){
      const old=obj[key];
      obj[key]=function(...args){
        if(!r)return old.apply(this,args);
        const t=performance.now();
        try{return old.apply(this,args);}finally{r[label]+=performance.now()-t;}
      };
    }
    const draw=drawFieldView;
    drawFieldView=function(...args){
      if(!r)return draw(...args);
      const visible=FX.flashPool.filter(f=>f.light.visible);
      const saved=visible.map(f=>f.light.visible);
      if(mode==='single')for(const f of visible.slice(1))f.light.visible=false;
      r.flashes=FX.muzzleMeshPool.filter(f=>f.active&&f.mesh.visible).length;
      r.lights=+shopInteriorLight.visible+visible.filter(f=>f.light.visible).length;
      const q=ext&&n%4===0&&pending.length<20?gl.createQuery():null;
      if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
      try{
        const t=performance.now();
        r.logic=t-r.start;draw(...args);
        r.render=performance.now()-t;
        r.programs=prog();
        const prev=rows.at(-2)?.programs??startPrograms;
        if(r.programs>prev){
          const added=renderer.info.programs.slice(prev);
          r.newPrograms=added.map(p=>p.name);
          r.sources=[];
          scene.traverseVisible(o=>{
            if(!o.material||r.sources.length>=8)return;
            for(const m of Array.isArray(o.material)?o.material:[o.material]){
              if(added.includes(renderer.properties.get(m)?.currentProgram))
                r.sources.push([o.name,o.parent?.name,o.geometry?.type,m.type,!!m.vertexColors,!!m.map,!!o.isSkinnedMesh]);
            }
          });
        }
        r.player=P.shotCount-initial;r.npc=defense.guards.reduce((sum,g)=>sum+g.gun.shots,0);
      }finally{
        if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push([q,n]);}
        if(mode==='single')visible.forEach((f,i)=>f.light.visible=saved[i]);
      }
    };
    const delta=clock.getDelta;
    let done=false;
    clock.getDelta=()=>{
      if(done)return 0;
      const t=performance.now();
      if(r)r.ms=t-r.start;
      poll();
      if(n===frames){
        done=true;r=null;shooting=false;return 0;
      }
      r={frame:n++,start:t,guards:0,ground:0,skin:0};
      rows.push(r);
      camera.rotation.x=-.035;
      if(n===6){shooting=true;shootOnce=true;}
      return 1/60;
    };
    while(!done)await raf();
    clock.getDelta=delta;drawFieldView=draw;
    for(let i=0;i<24&&pending.length;i++){await raf();poll();}
    for(const [q] of pending)gl.deleteQuery(q);
    return {startPrograms,spawn,quality:SETTINGS.quality,mode,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
      guardHits,hunterHits,shots:defense.guards.map(g=>g.gun.shots),playerShots:P.shotCount-initial,
      distance:playerObj.position.distanceTo(boss.mesh.position),rows,gpu};
  };
}
async function check({page,out,options}){
  await page.setViewportSize({width:1920,height:912});
  const data=await page.evaluate(opts=>window.alphaTrial(opts),options);
  const {rows,gpu,...info}=data;
  const stats=a=>{
    a.sort((a,b)=>a-b);
    const p=f=>a.length?+a[Math.ceil(f*a.length)-1].toFixed(2):null;
    return [p(.5),p(.95),p(.99),p(1)];
  };
  const phases=Object.fromEntries(['ms','logic','render','guards','ground','skin'].map(k=>[k,stats(rows.map(r=>r[k]))]));
  const spikes=rows.filter((r,i)=>r.programs>(rows[i-1]?.programs??data.startPrograms)||r.ms>=50).slice(0,12)
    .map(r=>[r.frame,+r.ms.toFixed(1),+r.render.toFixed(1),r.lights,r.programs,r.npc]);
  const summary={...info,phases,over50:rows.filter(r=>r.ms>=50).length,over100:rows.filter(r=>r.ms>=100).length,
    gpu:[gpu.length,...stats(gpu.map(g=>g.time))],spikes};
  fs.writeFileSync(path.join(out,'alpha.json'),JSON.stringify({summary,...data}),{flag:'wx'});
  console.log('ALPHA',JSON.stringify(summary));
  assert.ok(data.shots.every(x=>x>0)&&data.guardHits>0&&data.hunterHits>0);
  assert.ok(rows.some(r=>r.flashes>=3));
  assert.ok(rows.every(r=>Number.isFinite(r.ms)&&r.ms>0));
  if(!options?.original)assert.ok(rows.every(r=>r.lights<=2),'Unexpected shader variant on a volley');
  await page.screenshot({path:path.join(out,'battle.png')});
}
module.exports={probe,check};
