// Scenario for the isolated Playwright fixture in coast-browser.cjs.
const assert=require('node:assert/strict');

function probe(){
  const vector=()=>new THREE.Vector3();
  window.boreQA={
    setup(type,aim,slug=false){
      if(!P.weapons.some(w=>w.type===type))addWeapon(type);
      switchWeapon(P.weapons.findIndex(w=>w.type===type));
      setAimState(aim);
      const w=P.weapons[P.curWeapon];
      if(type==='shotgun')w.action=slug?'slug':undefined;
      unlimitedArsenalActive=true;P.multiShot=0;
      w.visualShots=w.visualReloadLeft=0;
      for(let i=0;i<60;i++)updateViewMotion(1/60);
    },
    observeBurst(){
      // Record the actual origin on each automatic shot, including while the
      // sights are moving. Keep the real fire gate and mouse handlers active.
      const launch=launchPellet;
      const burst=window.bizonBurst=[];
      launchPellet=function(ray,start,...args){
        burst.push({aim:P.aiming,muzzle:ray.origin.distanceTo(start),eye:ray.origin.distanceTo(camera.getWorldPosition(vector()))});
        return launch(ray,start,...args);
      };
    },
    fire(){
      const w=P.weapons[P.curWeapon],model=w.model;
      playerObj.updateMatrixWorld(true);
      const anchor=name=>model.getViewAnchor(name,vector());
      // The line from the rear sight to the front sight independently
      // measures the barrel orientation before the kick is applied.
      const pose=()=>({muzzle:anchor('muzzle'),bore:anchor('frontSight').sub(anchor('rearSight')).normalize()});
      const visible=withShopViewClearance(()=>model.visible?pose():null);
      const {muzzle,bore}=visible||pose();
      const eye=camera.getWorldPosition(vector()),forward=camera.getWorldDirection(vector());
      const marks=[],emit=FX.surfaceImpact.emit;
      FX.surfaceImpact.emit=function(...args){
        if(args[0].hit)marks.push(args[0].hit.point.clone());
        return emit.apply(this,args);
      };
      try{
        w.lastShot=-1e9;shootOnce=true;
        const count=w.type==='shotgun'&&w.action!=='slug'?8:1;
        if(!shoot()||pellets.length!==count)throw Error('Missing projectile');
        const shots=pellets.slice(),p=shots[0],mean=vector();
        for(const shot of shots)mean.add(shot.ray.direction);
        mean.normalize();
        const width=Math.max(...shots.map(s=>s.ray.direction.angleTo(mean)));
        advancePellets(.001);
        const tracer=p.tracer?.flying?p.ray.distanceToPoint(p.tip):null;
        for(let i=0;i<12&&pellets.length;i++)advancePellets(.05);
        if(pellets.length)throw Error('Unresolved projectile');
        const hit=marks[0];
        const stats={angle:mean.angleTo(bore),origin:p.ray.origin.distanceTo(muzzle),
          eye:p.ray.origin.distanceTo(eye),aim:mean.angleTo(forward),width,count,
          offset:p.volley.offset.length(),tracer,visible:!!visible,marks:marks.length,
          start:p.ray.origin.x,wall:hit?.x,contact:hit?Math.max(...marks.map(q=>
            Math.min(...shots.map(s=>s.ray.distanceToPoint(q))))):null};
        FX.update(.1);
        return stats;
      }finally{
        FX.surfaceImpact.emit=emit;
      }
    }
  };
}
async function check({page,call}){
  const run=(k,...args)=>page.evaluate(([k,a])=>window.boreQA[k](...a),[k,args]);
  for(const [type,slug] of [['smg'],['pistol'],['rifle'],['shotgun',false],['shotgun',true]]){
    for(const [x,yaw] of [[13,Math.PI/2],[19,Math.PI/2-.31]]){
      await call('view',x,-25,yaw,-.06,'day','rain',4);
      await run('setup',type,false,slug);
      for(let i=0;i<3;i++){
        const d=await run('fire');
        assert.ok(d.origin<1e-6&&d.angle<1e-6&&d.offset<1e-6,JSON.stringify(d));
        assert.ok(d.tracer!==null&&d.tracer<1e-5&&d.contact!==null&&d.contact<1e-5,JSON.stringify(d));
        if(d.count>1)assert.ok(d.width>.001&&d.width<.048,JSON.stringify(d));
      }
    }
    await call('view',8,-25,Math.PI/2,-.06);
    await run('setup',type,false,slug);
    const near=await run('fire');
    assert.ok(near.start>near.wall&&near.contact!==null&&near.contact<1e-5,JSON.stringify(near));
    if(near.visible)assert.ok(near.angle<1e-6&&near.origin<1e-6,JSON.stringify(near));
    await call('view',13,-25,Math.PI/2,-.06);
    await run('setup',type,true,slug);
    const aimed=await run('fire');
    assert.ok(aimed.eye<1e-6&&aimed.aim<.011&&aimed.contact!==null,JSON.stringify(aimed));
    if(type==='smg'){
      await run('setup',type,false);
      const back=await run('fire');
      assert.ok(back.origin<1e-6&&back.angle<1e-6&&back.aim>.05,JSON.stringify(back));
    }
    console.log(type,slug?'slug':'standard','hip, tracer, wall, close clearance, aim passed');
  }
  await call('view',13,-25,Math.PI/2,-.06);
  await run('setup','smg',false);
  // Use real frame deltas for the held trigger so the sights, recoil and
  // projectiles advance between mouse events, unlike the single-shot probes.
  await call('live',true);
  await run('observeBurst');
  const group=aim=>page.waitForFunction(aim=>bizonBurst.length>=2&&bizonBurst.slice(-2).every(s=>s.aim===aim),aim,{timeout:8000});
  await page.mouse.down({button:'left'});
  await group(false);
  await page.mouse.down({button:'right'});
  await group(true);
  await page.mouse.up({button:'right'});
  await group(false);
  await page.mouse.up({button:'left'});
  const burst=await page.evaluate(()=>bizonBurst);
  for(const s of burst)assert.ok(s.aim?s.eye<1e-6&&s.muzzle>.1:s.muzzle<1e-6&&s.eye>.1,JSON.stringify(s));
  console.log('Bizon held trigger, hip / aim / hip',burst.length,'shots passed');
}
module.exports={probe,check};
