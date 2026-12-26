// Actual world meshes, isolated virtual input, a damageable test plate behind the receiver.
const assert=require('node:assert/strict');
function probe(){
  const V=(x,y,z)=>new THREE.Vector3(x,y,z);
  const sceneItem=kind=>scene.children.find(m=>m.userData.field===kind);
  const world=(g,x,y,z)=>g.localToWorld(V(x,y,z));
  const plate=new THREE.Mesh(new THREE.BoxGeometry(.14,.14,.14),new THREE.MeshBasicMaterial());
  const prop=plate.userData.prop={mesh:plate,hp:1000,exploded:false};
  const fragments=()=>scene.children.filter(m=>m.visible&&m.name==='surface-impact-particle').map(m=>m.userData.fragment);
  function shoot(a,b,dt=.03,type='rifle',target=true,steps=[]){
    const range=a.distanceTo(b)+.01,ray=new THREE.Ray(a,b.clone().sub(a).normalize());
    plate.position.copy(b);plate.updateMatrixWorld(true);prop.hp=1000;
    if(target)_propMeshes.push(plate);
    const volley={id:++P.shotCount,offset:V(0,0,0)};
    launchPellet(ray,a,100,false,volley,type,false,range);
    const item=pellets.at(-1),hits=[];
    for(let i=0;i<200&&pellets.includes(item);i++){
      const d=steps[i]??dt;
      const trace=sweepPellet(item,d);
      if(trace.passes)hits.push(...trace.passes.map(h=>[impactKind(h.obstacle.exact),!!h.out]));
      if(trace.result.first.type!=='none')hits.push([trace.result.first.type,trace.result.obstacle?.kind]);
      advancePellets(d);
    }
    if(target)_propMeshes.pop();
    return {hits,loss:1000-prop.hp,left:pellets.length,distance:item.distance,brushed:volley.brushed};
  }
  // Draw the same frozen scene twice, without particles. Only the cut mask changes.
  function sample(){
    const gl=renderer.getContext(),pixels=new Uint8Array(180*180*4);
    renderer.render(scene,camera);
    gl.readPixels(Math.floor(gl.drawingBufferWidth/2)-90,Math.floor(gl.drawingBufferHeight/2)-90,
      180,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    return pixels;
  }
  function changed(a,b){
    let n=0;
    for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>12)n++;
    return n;
  }
  function look(a,b){
    const d=b.clone().sub(a).normalize();
    coastQA.view(a.x,a.z,Math.atan2(-d.x,-d.z),Math.asin(d.y),'day','clear',4);
    playerObj.position.copy(a);camera.position.set(0,0,0);playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  }
  window.hitQA={
    ready:()=>FX.surfaceImpact.ready(),
    reuse(){
      const g=sceneItem('tent'),a=world(g,2.38,1.34,.16),b=world(g,.1,1.34,.16);
      look(a,b);
      const marks=()=>scene.children.filter(m=>m.visible&&m.name==='surface-impact-mark');
      shoot(a,b,.01,'smg',false);
      const tear=marks().find(m=>m.userData.surface==='fabric');
      if(!tear)throw Error('No tear before recycling');
      sample();
      plate.position.copy(b);plate.updateMatrixWorld(true);
      const direction=b.clone().sub(a).normalize();
      const hit=new THREE.Raycaster(a,direction).intersectObject(plate)[0];
      // Fill the entire pool with rigid contacts, then reuse it for a burst in rain.
      for(let i=0;i<48;i++)FX.surfaceImpact.emit({hit,kind:'metal'},direction,camera,{reduced:true});
      const rigid=marks().filter(m=>m.userData.surface==='metal'&&!m.geometry.attributes.flutter).length;
      const reset=tear.material.onBeforeCompile===THREE.Material.prototype.onBeforeCompile;
      FX.surfaceImpact.update(60,camera);
      const expired=marks().length===0;
      environment.weather().configure({weatherSeason:'summer',weatherTime:'day',weatherType:'rain'},true);
      for(let i=0;i<32;i++)environment.updateEnvironmentVisuals(.05);
      for(let i=0;i<8;i++){
        const z=.32+(i%4)*.11,y=1.24+.19*(i>>2)+.052*Math.sin(i*4);
        shoot(a,world(g,.1,y,z),.01,'smg',false);
      }
      FX.surfaceImpact.update(61,camera);
      return {rigid,reset,expired,tears:marks().filter(m=>m.geometry.attributes.flutter).length};
    },
    tentWind(){
      const g=sceneItem('tent'),a=world(g,2.38,1.34,.16),b=world(g,.1,1.34,.16);
      look(a,b);
      const shot=shoot(a,b,.01,'smg',false);
      FX.surfaceImpact.update(1,camera);
      const holes=scene.children.filter(m=>m.visible&&m.name==='surface-impact-mark'&&m.userData.surface==='fabric');
      function pixels(speed){
        environment.field().wind(.18,speed);
        const shown=sample();
        holes.forEach(m=>m.visible=false);
        const hidden=sample();
        holes.forEach(m=>m.visible=true);
        return changed(shown,hidden);
      }
      const calm=pixels(0),wind=Array.from({length:12},()=>pixels(1));
      FX.surfaceImpact.update(60,camera);
      const retained=holes.filter(m=>m.visible).length;
      look(b,a);
      const inside=retained?pixels(1):0;
      look(a,b);
      const later=retained?pixels(1):0;
      return {hits:shot.hits,count:holes.length,calm,wind,retained,inside,later};
    },
    tent(){
      const g=sceneItem('tent'),a=world(g,.35,1.31,3.8),b=world(g,.35,1.31,-2.14);
      look(a,b);const one=shoot(a,b),many=shoot(a,b,.001);
      const short=shoot(a,world(g,.35,1.31,0),.006);
      FX.surfaceImpact.update(.045,camera);
      return {one,many,short,fragments:fragments().length,marks:scene.children.filter(m=>m.visible&&m.name==='surface-impact-mark').map(m=>m.userData.surface)};
    },
    board(){
      const g=sceneItem('gazebo');
      for(let x=-1.85;x<=1.85;x+=.29)for(let y=.4;y<2.1;y+=.18){
        const a=world(g,x,y,1.85),b=world(g,x,y,-3.65);
        const dir=b.clone().sub(a).normalize(),ray=new THREE.Ray(a,dir);
        const h=firstObstacleHit(ray,5.5,true,false,null,true);
        if(h?.receiver?.group!==g||!h.exact||impactKind(h.exact)!=='wood')continue;
        const thru=throughMaterial({type:'rifle',volley:{}},ray,h,1);
        if(!thru?.back)continue;
        const target=ray.at(thru.back.distance+.26,new THREE.Vector3());
        const first=shoot(a,target);
        const split=shoot(a,target,.001,'rifle',true,[(h.distance+.001)/340]);
        const clear=shoot(a,target,.001,'shotgun');
        look(a,target);
        shoot(a,target);FX.surfaceImpact.update(.061,camera);
        return {first,split,clear,thickness:thru.back.distance-h.distance};
      }
      return null;
    },
    trees(){
      const records={};
      for(const c of _treeColliders){
        const y=environment.groundHeight(c.x,c.z)+1.4;
        for(const x of [0,.08,.14,.18,.22,.26,.3,.34]){
          const a=V(c.x+x,y,c.z+1.5),b=V(c.x+x,y,c.z-1.5);
          const ray=new THREE.Ray(a,V(0,0,-1)),o=firstObstacleHit(ray,3,true,false,null,true);
          if(o?.receiver!==c.impact||!o.exact)continue;
          const rc=new THREE.Raycaster(a,ray.direction,0,3),hits=rc.intersectObject(o.exact.object,false);
          if(hits.length!==2)continue;
          const width=hits[1].distance-hits[0].distance;
          const key=width>.3?'thick':width<.15&&width>.06?'thin':null;
          if(!key||records[key])continue;
          const s=shoot(a,b,.002,'rifle');
          const slow=shoot(a,b,.03,'rifle');
          const local=ray.direction.clone().transformDirection(o.exact.object.matrixWorld.clone().invert());
          records[key]={width,slow:slow.loss,alignment:hits[0].face.normal.dot(hits[1].face.normal),
            incidence:hits.map(h=>h.face.normal.dot(local)),...s};
        }
        if(records.thick&&records.thin)break;
      }
      return records;
    },
    hard(kind){
      const g=sceneItem(kind==='stone'?'well':'tractor');
      for(let x=-1.1;x<1.1;x+=.105)for(let y=.21;y<1.7;y+=.177){
        const a=world(g,x,y,3.65),b=world(g,x,y,-2.9),ray=new THREE.Ray(a,b.clone().sub(a).normalize());
        const h=firstObstacleHit(ray,6,true,false,null,true);
        if(h?.receiver?.group!==g||!h.exact||impactKind(h.exact)!==kind)continue;
        const point=ray.at(h.distance+.35,V(0,0,0));
        look(a,point);FX.surfaceImpact.update(1,camera);
        const shot=shoot(a,point,.03,'sniper');FX.surfaceImpact.update(.036,camera);
        return {kind,...shot,fragments:fragments()};
      }
    },
    leaves(kind){
      const check=(a,b)=>{
        const ray=new THREE.Ray(a,b.clone().sub(a).normalize()),length=a.distanceTo(b);
        const o=firstObstacleHit(ray,length,true,false,null,true);
        const h=environment.foliageContact(ray,0,o?.distance??length);
        if(h?.kind!==kind||h.distance<1.3)return;
        look(a,b);FX.surfaceImpact.update(1,camera);
        const before=sample(),control=changed(before,sample());
        const shot=shoot(a,ray.at(h.distance+.07,V(0,0,0)),.025,'rifle',false);
        const pieces=scene.children.filter(m=>m.visible&&m.name==='surface-impact-particle');
        for(const m of pieces)m.visible=false;
        const cutPixels=changed(before,sample());
        for(const m of pieces)m.visible=true;
        FX.surfaceImpact.update(.092,camera);environment.updateEnvironmentVisuals(.092);
        const withPieces=sample();
        for(const m of pieces)m.visible=false;
        const fragmentPixels=changed(withPieces,sample());
        for(const m of pieces)m.visible=true;
        return {kind,control,cutPixels,fragmentPixels,contact:h.distance,cut:environment.weather().clipped(kind,h.point),nearby:environment.weather().clipped(kind,h.point.clone().add(V(.4,0,0))),...shot,fragments:fragments()};
      };
      if(kind==='grass'){
        coastQA.view(0,17,0,-.55,'day','clear',4);
        for(let i=0;i<140;i++){
          const x=(i%14-7)*.4,z=17-Math.floor(i/14)*.45;
          const v=check(V(x,environment.groundHeight(x,z)+1.55,z),V(x,environment.groundHeight(x,z-3)-.14,z-3));if(v)return v;
        }
      }else{
        for(const c of _treeColliders.slice(0,15)){
          const y=environment.groundHeight(c.x,c.z);
          for(let h=2.2;h<13;h+=.28){
            const v=check(V(c.x+1.5,y+1.6,c.z+4.8),V(c.x+.79,y+h,c.z-.1));if(v)return v;
          }
        }
      }
    },
    wetShot(){
      coastQA.view(0,17,0,-.52,'day','rain',10);
      const wx=environment.weather(),old=wx.ripple;
      let waves=0;
      wx.ripple=p=>{waves++;old(p);};
      try{
        FX.surfaceImpact.update(2,camera);
        const a=playerObj.position.clone(),b=a.clone().add(V(0,-2.5,-4));
        const shot=shoot(a,b,.025,'rifle',false);
        return {waves,wet:wx.wetnessAmount(),...shot,fragments:fragments()};
      }finally{wx.ripple=old;}
    },
    frame(dt){
      FX.surfaceImpact.update(dt,camera);environment.updateEnvironmentVisuals(dt);
      return fragments().length;
    },
    longShot(dt){
      const start=V(0,55,178),axis=V(0,0,-1);
      const time=2.65,range=rocketTravel(time);
      prop.hp=1000;plate.position.set(0,start.y-rocketDrop(time),start.z-range);
      plate.updateMatrixWorld(true);_propMeshes.push(plate);
      launchRocket(new THREE.Raycaster(start,axis),start.clone(),260,false,7,520);
      let crossed=false;
      for(let i=0;i<Math.ceil(rocketLifetime/dt)+1&&rockets.length;i++){
        advanceRockets(dt);
        if(rockets.length&&start.z-rockets[0].position.z>300)crossed=true;
      }
      _propMeshes.pop();
      return {crossed,range,loss:1000-prop.hp,left:rockets.length};
    },
    rocketTarget(move){
      const start=V(0,35,0),d=V(0,0,-1);
      prop.hp=1000;plate.position.set(0,35,-27);plate.updateMatrixWorld(true);_propMeshes.push(plate);
      launchRocket(new THREE.Raycaster(start,d),start.clone(),260,false,7,520);
      advanceRockets(.12);const first=[prop.hp,rockets.length];
      if(move){plate.position.x=5;plate.updateMatrixWorld(true);}
      for(let i=0;i<120&&rockets.length;i++)advanceRockets(.05);
      _propMeshes.pop();return {first,last:[prop.hp,rockets.length]};
    }
  };
}
async function check({page,snap}){
  await page.waitForFunction(()=>hitQA.ready());
  const run=async(k,...args)=>{
    const data=await page.evaluate(([key,params])=>hitQA[key](...params),[k,args]);
    console.log(k,JSON.stringify(data));return data;
  };
  const wet=await run('wetShot');
  for(const [suffix,dt] of [['05',.05],['15',.1],['35',.2]]){
    await run('frame',dt);await snap('rain-'+suffix);
  }
  assert.ok(wet.wet>.4&&wet.fragments.includes('mud'));
  assert.equal(wet.waves,0,'A normal bullet must never trigger the explosion wave');
  const cloth=await run('tentWind');await snap('tent-wind');
  assert.ok(cloth.count>0&&cloth.calm>4&&cloth.wind.every(n=>n>cloth.calm*.45),'Moving canvas must not hide a hole');
  assert.equal(cloth.retained,cloth.count,'Keep fabric damage beyond the temporary impact timer');
  assert.ok(cloth.inside>4&&cloth.later>4,'Tear must be visible from both sides after one minute');
  const t=await run('tent');await snap('tent');
  assert.ok(t.one.loss>0&&t.one.loss<t.short.loss&&t.short.loss<100&&t.marks.includes('fabric'));
  assert.equal(t.one.loss,t.many.loss);assert.equal(t.one.left,0);
  const w=await run('board');await snap('board');
  assert.ok(w.first.loss>0&&w.first.loss<100&&w.first.hits[1][1]);assert.equal(w.split.loss,w.first.loss);if(w.thickness>.039)assert.equal(w.clear.loss,0);
  const trees=await run('trees');
  for(const kind of ['metal','stone']){
    const h=await run('hard',kind);await snap(kind);assert.equal(h.loss,0);assert.ok(h.fragments.includes(kind));
  }
  for(const kind of ['grass','branch']){
    const e=await run('leaves',kind);await snap(kind);assert.ok(e.brushed&&e.fragments.includes(kind));assert.equal(e.left,0);
    assert.ok(e.fragmentPixels>e.control+40,'Fragments must be visible');
    assert.ok(e.cutPixels>e.control+2,'Cut must remove visible foliage');
    assert.ok(e.cut&&!e.nearby);assert.ok(e.fragments.filter(s=>s===kind).length>=3);
    const later=await run('frame',.13);await snap(kind+'-22');
    assert.ok(later>0);
    assert.equal(await run('frame',1),0);await snap(kind+'-end');
  }
  assert.deepEqual(await run('rocketTarget',false),{first:[1000,1],last:[740,0]});
  assert.deepEqual(await run('rocketTarget',true),{first:[1000,1],last:[1000,0]});
  for(const dt of [1/30,1/120]){
    const f=await run('longShot',dt);assert.ok(f.crossed&&f.range>350);
    assert.deepEqual([f.loss,f.left],[260,0]);
  }
  assert.equal(trees.thick.loss,0);assert.ok(trees.thin.loss<100&&trees.thin.loss>0);
  assert.ok(trees.thin.alignment>-.08,'Keep the grazing case that opposite-face testing missed');
  assert.ok(trees.thin.incidence[0]*trees.thin.incidence[1]<0);
  assert.ok(Math.abs(trees.thin.loss-trees.thin.slow)<.00001);
  assert.equal(trees.thick.slow,0);
  assert.deepEqual(await run('reuse'),{rigid:48,reset:true,expired:true,tears:8});
  await snap('tent-burst-rain');
  console.log('Material, foliage and moving target PASS');
}
module.exports={probe,check};
