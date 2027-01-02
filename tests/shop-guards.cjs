// Loaded by the isolated tests/coast-browser.cjs fixture.
const assert=require('node:assert/strict');
function probe(){
  const shop=shops[0],squad=shop.defense.guards;
  let liveBoar;
  function clear(){
    for(const b of boars){b.removed=true;scene.remove(b.mesh);}
    boars=[];_boarMeshes=[];
  }
  window.guardQA={
    setup(){
      clear();spawnTimer=-1e9;P.cash=499;updateHUD();
      coastQA.view(0,-28.18,0,-.08);
      return [shopInteraction()?.kind,squad.length,P.cash,runSeconds];
    },
    money(n){P.cash=n;renderShop();},
    state(){
      return {count:squad.length,cash:P.cash,trades:shopHistory.length,types:squad.map(g=>g.post.type),
        shots:squad.map(g=>g.gun.shots),kills:P.kills,xp:P.xp,combo:P.combo,paused:gamePaused};
    },
    attempt(i,price){return hireShopGuard(i,price);},
    language(lang){menu.prefs.language=lang;applyGameLanguage(lang);renderShop();},
    range(){
      clear();coastQA.view(-3.8,-16.1,-.44,-.21);
      const b=new Boar(new THREE.Vector3(.5,0,-8),1,false,'normal');
      b.hp=b.maxHp=50000;boars.push(b);
      return squad[0].gun.shots;
    },
    pausedStep(){
      for(let i=0;i<30;i++)shop.defense.update(.05,runSeconds,boars,false);
      return squad[0].gun.shots;
    },
    poseShot(phase){
      const g=squad[0];
      for(let i=0;i<320;i++){
        runSeconds+=.025;
        FX.update(.025);
        shop.defense.update(.025,runSeconds,boars,false);
        if(phase==='fire'?g.kick===1:g.gun.reload>1&&g.gun.reload<1.17){
          updateGuardStatus();return [g.gun.shots,g.gun.ammo,g.gun.reload];
        }
      }
      return [];
    },
    finishRange(){clear();},
    covered(){
      clear();coastQA.view(0,-29,0,0);
      setShopDoorAngle(shop.door,0);shop.door.target=0;
      const b=new Boar(new THREE.Vector3(0,0,-22.72),1,false,'normal');
      boars.push(b);
      for(let i=0;i<35;i++)shop.defense.update(.05,runSeconds+=.05,boars,false);
      const closed=b.hp;
      setShopDoorAngle(shop.door,SHOP_DOOR_ANGLE);shop.door.target=SHOP_DOOR_ANGLE;
      for(let i=0;i<75&&!b.dead;i++)shop.defense.update(.05,runSeconds+=.05,boars,false);
      const open=b.hp;
      clear();
      return {closed,open};
    },
    remove(){
      const views=squad.map(g=>g.view.root);
      const hit=shopWalls.find(w=>w.impact.site===shop).impact;
      destroyScenery({receiver:hit,point:new THREE.Vector3(0,5,-25),kind:'structure'},new THREE.Vector3(0,0,-1));
      return [squad.length,shops.length,views.filter(v=>v.parent).length,document.getElementById('guard-status').hidden];
    },
    combat(){
      clear();coastQA.view(0,-27,Math.PI,-.12);
      const add=(x,z,health=330)=>{
        const b=new Boar(new THREE.Vector3(x,0,z),1,false,'normal');
        b.hp=b.maxHp=health;
        boars.push(b);return b;
      };
      const tick=(n,b,move=false)=>{
        for(let i=0;i<n&&!b.dead;i++){
          runSeconds+=.05;
          if(move){
            b.mesh.position.x=2*Math.sin(i*.14);b.travelX=5.6*Math.cos(i*.14);
            b.syncGroundSupport();
          }
          shop.defense.update(.05,runSeconds,boars,false);
          FX.update(.05);
        }
      };
      const before=this.state(),b=add(0,-10);
      tick(90,b);
      const after=this.state();
      clear();
      const mixed=add(0,-10);
      mixed.takeDmg(80,null,{weaponType:'pistol'});
      tick(90,mixed);
      const shared=this.state();clear();
      const rear=add(0,-26);
      tick(70,rear);
      const blocked=this.state();clear();
      const moving=add(0,-7,500000);
      const right=P.weapons[1],ammo=right.curAmmo;
      const start=this.state(),damage=[];
      const receive=moving.takeDmg;
      moving.takeDmg=function(d,pt,meta,shot){damage.push([d,meta.guard,meta.weaponType]);receive.call(this,d,pt,meta,shot);};
      let reloads=0;
      for(let j=0;j<20;j++){
        tick(20,moving,true);
        reloads+=squad.filter(g=>g.gun.reload>0).length;
      }
      const end=this.state();
      const shotCount=end.shots.reduce((sum,n,i)=>sum+n-start.shots[i],0);
      return {before,after,shared,blocked,shots:end.shots,shotCount,hits:damage.length,reloads,
        types:[...new Set(damage.map(a=>a.join('/')))],ammo:[ammo,right.curAmmo],hp:moving.hp};
    },
    trails(){
      clear();
      coastQA.view(0,-27,0,0);
      runSeconds=nextShopTrailAt;
      const random=Math.random;
      let n=0;
      try{
        Math.random=()=>++n===2?.99:random();
        updateShopTrails();
      }finally{Math.random=random;}
      const full=shopTrailSpawn()===null;
      const sites=boars.map(b=>[b.shopTrail,b.trailSide,b.mesh.position.distanceTo(playerObj.position),isBlocked(b.mesh.position,.8)]);
      const herd=boars.slice(),before=this.state(),distances=herd.map(()=>1e3);
      let steps=0;
      for(;steps<1500&&herd.some(b=>!b.dead);steps++){
        runSeconds+=.05;
        for(const [i,b] of herd.entries())if(!b.dead){
          b.update(.05,playerObj.position);
          distances[i]=Math.min(distances[i],Math.hypot(b.mesh.position.x,b.mesh.position.z+21.5));
        }
        shop.defense.update(.05,runSeconds,boars,false);
        FX.update(.05);
      }
      const after=this.state();
      return {full,sites,distances,steps,dead:herd.map(b=>b.dead),before,after};
    },
    away(){
      clear();coastQA.view(250,200,0,0);updateGuardStatus();
      const hidden=document.getElementById('guard-status').hidden;
      const b=new Boar(new THREE.Vector3(.5,0,-8),1,false,'normal');
      b.shopTrail=b.foraging=true;b.trailSide=1;b.idleT=0;
      b.hp=b.maxHp=20000;boars.push(b);
      const tick=()=>{
        runSeconds+=.05;
        b.update(.05,playerObj.position);
        shop.defense.update(.05,runSeconds,boars,false);FX.update(.05);
      };
      for(let i=0;i<100&&b.hp===b.maxHp;i++)tick();
      const hit=b.hp,p=b.mesh.position.clone();
      for(let i=0;i<30;i++)tick();
      const result={hidden,hit,hp:b.hp,patrol:b.state===BS.PATROL,foraging:b.foraging,moved:p.distanceTo(b.mesh.position)};
      for(let i=0;i<400&&!b.dead;i++)tick();
      coastQA.view(0,-27,Math.PI,0);updateGuardStatus();
      return {...result,dead:b.dead,visible:!document.getElementById('guard-status').hidden,after:this.state()};
    },
    liveTarget(){
      clear();coastQA.view(0,-27,Math.PI,0);
      liveBoar=new Boar(new THREE.Vector3(-.5,0,-10),1,false,'normal');
      boars.push(liveBoar);return {cash:P.cash,hp:P.hp};
    },
    liveState(){return {dead:liveBoar.dead,cash:P.cash,hp:P.hp};},
    portrait(i,d=1.03,angle=0){
      const g=squad[i],head=g.view.root.getObjectByName('guard-head');
      const p=head.getWorldPosition(new THREE.Vector3()),yaw=g.yaw+head.rotation.y+angle;
      return [p.x+d*Math.sin(yaw),p.z+d*Math.cos(yaw),yaw,-.22,'day','clear',1];
    },
    models(){
      return squad.map(g=>{
        const m=g.view.root,face=m.getObjectByName('guard-face'),attr=face.geometry.attributes;
        const p=attr.position;
        face.geometry.computeBoundingBox();
        const bounds=face.geometry.boundingBox;
        return {kit:m.userData.guardLook,volume:bounds.max.z-bounds.min.z,
          profile:[bounds.min.y,bounds.max.x,bounds.max.z],
          attached:face.parent===m.getObjectByName('guard-head')&&!!m.getObjectByName('guard-'+m.userData.guardLook),
          finite:[p,attr.uv,attr.normal].every(a=>a.array.every(Number.isFinite))};
      });
    },
    blink(){
      const counts=()=>squad.map(g=>g.view.root.getObjectByName('guard-face').geometry.drawRange.count);
      const step=t=>{
        squad.forEach(g=>g.view.pose(g,t,false,.016));
        if(this.models().some(m=>!m.finite))throw Error('Non-finite vertices during blink');
        return counts();
      };
      return [step(0),step(.075),step(.4)];
    },
    pistol(){
      clear();coastQA.view(0,-5,0,0);
      const b=new Boar(new THREE.Vector3(0,0,-10),1,false,'normal');
      b.hp=b.maxHp=5000;boars.push(b);
      switchWeapon(P.weapons.findIndex(w=>w.type==='pistol'));
      const w=P.weapons[P.curWeapon],ammo=w.curAmmo,shots=P.shotCount;
      menu.prefs.reduced=false;unlimitedArsenalActive=false;setAimState(true);
      camera.rotation.x=Math.atan2(b.mesh.position.y+.8*b.mesh.scale.x-playerObj.position.y,5);
      for(let j=0;j<60;j++)updateViewMotion(1/60);
      scene.updateMatrixWorld(true);
      w.lastShot=-1e9;shootOnce=true;
      const fired=shoot();
      for(let i=0;i<12&&pellets.length;i++)advancePellets(.05);
      setAimState(false);clear();
      return [fired,ammo-w.curAmmo,P.shotCount-shots,b.maxHp-b.hp];
    },
    volley(){
      for(let j=0;j<4;j++)FX.update(.1);
      const axis=new THREE.Vector3(0,0,1),p=new THREE.Vector3(0,2,-14);
      const flash=g=>FX.flash(g?g.view.muzzle.getWorldPosition(new THREE.Vector3()):p,false,g?.post.type||'rifle',axis,!!g);
      for(const g of squad.slice(0,3))flash(g);
      flash();
      for(const g of squad.slice(3))flash(g);
      const fire=FX.muzzleMeshPool.filter(f=>f.active&&f.mesh.visible).length;
      const lights=()=>FX.flashPool.filter(f=>f.active&&f.light.visible);
      const first=lights();
      const atPlayer=first.length===1&&first[0].light.position.equals(p);
      flash();
      const overlap=lights().length;
      for(let j=0;j<4;j++)FX.update(.1);
      return [fire,first.length,atPlayer,overlap,lights().length];
    },
    groundChecks(){
      const ground=scene.getObjectByName('forest-ground'),cast=new THREE.Raycaster();
      const step=CFG.worldSize/CFG.groundCells,rand=ForestHunter.core.createSeededRng(129);
      let total=0,hits=0,cuts=0;
      const test=(x,z,height,dx,dy,dz,far)=>{
        cast.ray.origin.set(x,environment.groundHeight(x,z)+height,z);
        cast.ray.direction.set(dx,dy,dz).normalize();cast.far=far;
        const ref=cast.intersectObject(ground,true).find(h=>h.distance>0)??null;
        const h=environment.groundHitDistance(cast.ray,far,true);
        const d=environment.groundHitDistance(cast.ray,far);
        if(h?.object!==ref?.object||h?.faceIndex!==ref?.faceIndex||
           (ref?Math.abs(h.distance-ref.distance)>1e-5||Math.abs(d-ref.distance)>1e-5:d!==null))
          throw Error('Ground contact mismatch at ray '+total);
        total++;if(ref)hits++;
        if(ref?.object.name==='forest-ground-cut')cuts++;
      };
      ground.updateWorldMatrix(true,true);
      for(let i=0;i<160;i++){
        const x=i%3?(rand()-.5)*680:(i%11-5)*step+(i%5-2)*.0001;
        const z=i%7?(rand()-.5)*680:(i%9-4)*step;
        test(x,z,i%8?rand()*3:.0001,rand()-.5,i%2?-.4:rand()*.1,rand()-.5,i%9?rand()*40:41);
      }
      environment.scorchGround(11,-12,0,true);
      ground.updateWorldMatrix(true,true);
      for(let i=0;i<20;i++){
        test(9+i*.21,-12,1,0,-1,0,3);
        test(8,-12+i*.09,.08,1,-.01,0,7);
      }
      return {total,hits,cuts};
    },
    pose(){
      for(let i=0;i<60;i++){
        runSeconds+=.05;shop.defense.update(.05,runSeconds,boars,false);FX.update(.05);
      }
      updateGuardStatus();
      scene.updateMatrixWorld(true);
      return squad.map(g=>{
        const m=g.view.root,p=m.position;
        return [m.name,p.x,p.y,p.z,new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).y,
          g.view.muzzle.getWorldPosition(new THREE.Vector3()).toArray()];
      });
    }
  };
}
async function check({page,call,snap,info}){
  const run=(k,...args)=>page.evaluate(([k,a])=>guardQA[k](...a),[k,args]);
  const click=s=>page.locator(s).click();
  const initial=await run('setup');
  assert.deepEqual(initial.slice(0,3),['counter',1,499]);
  assert.deepEqual((await run('state')).types,['rifle']);
  await page.keyboard.press('KeyE');
  await page.locator('#shop-screen').waitFor({state:'visible'});
  await click('[data-category=guards]');
  const hire=page.locator('[data-go=hire]');
  assert.ok(await hire.isDisabled());
  assert.equal(await run('attempt',1,500),false);
  await run('money',3500);
  assert.equal(await run('attempt',1,499),false);
  let balance=3500;
  for(const [i,price] of [500,750,1000,1250].entries()){
    assert.equal(await hire.getAttribute('data-price'),String(price));
    if(i===2){
      await snap('counter');
      const boxes=await page.locator('.guard-post').evaluateAll(rows=>rows.map(r=>r.querySelector('img').getBoundingClientRect().bottom<=r.querySelector('b').getBoundingClientRect().top));
      assert.ok(boxes.length===5&&boxes.every(Boolean),'No overlaps');
      await run('language','en');
      assert.match(await hire.innerText(),/Hire for \$1000/);
      await run('language','ru');
      await page.setViewportSize({width:414,height:800});
      await snap('narrow');
      assert.ok(await hire.evaluate(b=>b.scrollWidth<=b.clientWidth&&b.closest('#shop-ledger').scrollWidth<=b.closest('#shop-ledger').clientWidth));
      await page.setViewportSize({width:1600,height:900});
      await hire.focus();await page.keyboard.press('Enter');
    }else await hire.click();
    assert.equal(await run('attempt',i+1,price),false);
    balance-=price;
    if(i===0){
      await run('range');
      assert.equal(await run('pausedStep'),0);
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!guardQA.state().paused);
      assert.equal(await run('attempt',2,750),false);
      const firing=await run('poseShot','fire');
      assert.equal(firing[1],19);
      await snap('fire',-4,-16.95,-.82,-.12);
      const reload=await run('poseShot','reload');
      assert.equal(reload[1],0);assert.ok(reload[2]>1);
      await snap('reload',-4,-16.95,-.82,-.12);
      await run('finishRange');
      await call('view',0,-28.18,0,-.08);
      await page.keyboard.press('KeyE');
      await click('[data-category=guards]');
    }
    const state=await run('state');
    assert.deepEqual([state.count,state.cash,state.trades,state.paused],[i+2,balance,i+1,true]);
  }
  assert.ok(await hire.isDisabled());
  assert.equal(await run('attempt',5,0),false);
  assert.deepEqual((await run('state')).types,['rifle','smg','smg','rifle','rifle']);
  await click('[data-category=history]');
  assert.equal(await page.locator('.shop-history-row').count(),4);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!guardQA.state().paused);
  console.log('On duty',await run('state'),await run('pose'));
  const models=await run('models');
  assert.deepEqual(models.map(m=>m.kit),['signals','ranger','heavy','officer','scout']);
  for(const m of models)assert.ok(m.attached&&m.finite&&m.volume>.27,JSON.stringify(m));
  assert.equal(new Set(models.map(m=>m.profile.join(','))).size,5);
  for(let i=0;i<5;i++){
    await snap('post-'+(i+1),...await run('portrait',i));
    await snap('angle-'+(i+1),...await run('portrait',i,.93,.74));
    await snap('profile-'+(i+1),...await run('portrait',i,1,1.52));
  }
  await snap('entrance',0,-9,0,-.04,'day','clear',4);
  await snap('guard',-3.1,-16.52,-.4,-.23,'day','clear',1);
  await snap('rifle',-4.9,-15.99,.18,-.21,'day','clear',1);
  await snap('close',-2.85,-17.71,-.63,-.22,'day','clear',1);
  await snap('detail',-6.51,-16.07,-.60,-.18,'day','clear',1);
  await snap('portrait',-6.02,-16.81,-.59,-.20,'day','clear',1);
  await snap('face',-2.95,-18.04,-.94,-.09,'day','clear',1);
  await snap('pair',-4.1,-15,.025,-.18,'day','clear',2);
  const [open,blink,rest]=await run('blink');
  assert.ok(blink[0]>open[0]&&open[0]===rest[0]);
  assert.ok(blink.slice(1).some((n,i)=>n===open[i+1]));
  const combat=await run('combat');
  console.log('Combat result',JSON.stringify(combat));
  assert.deepEqual([combat.after.kills,combat.after.combo,combat.after.xp,combat.after.cash],[0,0,0,10]);
  assert.deepEqual([combat.shared.kills,combat.shared.combo,combat.shared.xp,combat.shared.cash],[1,1,28,60]);
  assert.deepEqual(combat.shared.shots,combat.blocked.shots);
  assert.deepEqual(combat.types.sort(),['165/true/rifle','86/true/smg']);
  assert.ok(combat.shotCount>combat.hits&&combat.hits>0&&combat.reloads>0);
  assert.equal(combat.ammo[0],combat.ammo[1]);
  const trails=await run('trails');
  console.log('Natural approach',JSON.stringify(trails));
  assert.equal(trails.sites.length,2);
  assert.ok(trails.full&&trails.sites[0][1]===-trails.sites[1][1]);
  assert.ok(trails.sites.every(([local,,distance,overlap])=>local&&distance>=45&&!overlap));
  assert.ok(trails.dead.every(Boolean));
  assert.equal(trails.after.cash-trails.before.cash,20);
  const door=await run('covered');
  console.log('Door',door);
  assert.deepEqual(door,{closed:330,open:0});
  const before=await run('state'),away=await run('away');
  console.log('Away and back',away);
  assert.ok(away.hit<20000&&away.hp<away.hit&&away.hp>0);
  assert.ok(away.foraging&&away.patrol&&away.moved>.25,'A wounded animal keeps moving when the hunter is far away');
  assert.ok(away.hidden&&away.visible&&away.dead);
  assert.deepEqual([away.after.count,away.after.trades,away.after.cash],[5,4,before.cash+10]);
  const live=await run('liveTarget');
  await call('live',true);
  await page.waitForFunction(()=>guardQA.liveState().dead,null,{timeout:15000});
  await call('live',false);
  assert.deepEqual(await run('liveState'),{dead:true,cash:live.cash+10,hp:live.hp});
  const pistol=await run('pistol');
  console.log('Pistol',pistol);
  assert.deepEqual(pistol.slice(0,3),[true,1,1]);
  assert.ok(pistol[3]>0);
  assert.deepEqual(await run('volley'),[6,1,true,1,0]);
  const ground=await run('groundChecks');
  console.log('Ground reference',ground);
  assert.ok(ground.total===200&&ground.hits>0&&ground.hits<ground.total&&ground.cuts>0);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.guardQA&&document.documentElement.dataset.forestBoot==='ready',null,{timeout:45000});
  assert.deepEqual(await run('state'),{count:0,cash:0,trades:0,types:[],shots:[],kills:0,xp:0,combo:0,paused:false});
  if(!await page.locator('[data-action=choose-start]').isVisible())await click('#hunt-btn');
  await click('[data-action=choose-start]');
  await page.waitForFunction(()=>!!document.pointerLockElement);
  await call('start');await run('setup');
  await page.keyboard.press('KeyE');await click('[data-category=guards]');
  await run('money',500);await hire.click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!guardQA.state().paused);
  assert.equal((await run('state')).count,2);
  assert.deepEqual(await run('remove'),[0,0,0,true]);
}
module.exports={probe,check};
