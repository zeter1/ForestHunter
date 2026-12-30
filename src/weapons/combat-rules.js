(function attachForestCombatRules(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.weapons??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestCombatRules(){
  'use strict';
  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

  // Closed-form travel keeps the launch and coast independent of the render rate.
  // The island spans 400 m plus the beaches. The fail-safe lies beyond
  // even a corner-to-corner shot, inside the camera's 800 m far plane.
  const rocketLifetime=6;
  function rocketTravel(t){
    const boost=.30,burn=Math.min(t,boost),coast=Math.max(0,t-boost);
    return 110*burn+20*burn*burn/boost+150*coast/(1+.03*coast);
  }
  function rocketDrop(t){return 4.905*Math.max(0,t-1.25)**2;}
  function createWeapon(def){
    return {...def,curAmmo:def.mag,baseMag:def.mag,magazine:def.mag,totalAmmo:def.ammo,lastShot:0,reloading:false,reloadLeft:0,reloadDuration:0,model:null};
  }
  // Snapshot at wind-up. Changing gear in a paused shop affects only the next cut.
  function swordStrike(w,heavy=false,multiplier=1){
    const speed=w.grip==='lightGrip'?1.2:1;
    const power=1+(w.edge==='diamond'?.25:0)+(w.trophy==='alphaFang'?.35:0);
    const wide=w.arc==='cleave';
    return {heavy,damage:Math.round((heavy?w.heavy:w.dmg)*power*multiplier),
      reach:w.reach,targets:wide?2:1,halfAngle:wide?55:heavy?21:34,bleed:w.groove==='bloodEdge',
      contact:(heavy?.45:.16)/speed,duration:(heavy?1.2:.6)/speed};
  }
  function requiresAim(weapon){
    return weapon?.type==='crossbow'||weapon?.type==='sniper'||weapon?.type==='bazooka';
  }
  function weaponFireGate(weapon,{shootOnce=false,now=0,unlimitedAmmo=false,aiming=false}={}){
    if(weapon?.melee)return 'blocked';
    // Automatic follow-up frames have no new click. Only a fresh click needs a hint.
    if(requiresAim(weapon)&&!aiming)return shootOnce?'aimRequired':'blocked';
    // Pausing advances the wall clock while the in-game arrow is still being replaced.
    if((weapon?.type==='crossbow'||weapon?.type==='bazooka')&&weapon.visualReloadLeft>0)return 'blocked';
    if(!weapon||weapon.reloading)return 'blocked';
    if(!weapon.auto&&!shootOnce)return 'blocked';
    if(Number(now)-Number(weapon.lastShot||0)<1000/Math.max(.01,Number(weapon.rof)||1))return 'blocked';
    if(!unlimitedAmmo&&Number(weapon.curAmmo||0)<=0)return 'empty';
    return 'ready';
  }
  function computeShotDamage({baseDamage,dmgMult=1,berserker=false,hp=0,maxHp=1,deadlyShot=false,shotCount=0,critChance=0,critRoll=1}){
    let damage=(Number(baseDamage)||0)*(Number(dmgMult)||1);
    const berserk=Boolean(berserker)&&Number(hp)<Number(maxHp)*.5;if(berserk)damage*=1.4;
    const deadly=Boolean(deadlyShot)&&Number(shotCount)>0&&Number(shotCount)%5===0;if(deadly)damage*=3;
    const critical=Number(critRoll)<clamp(Number(critChance)||0,0,1);if(critical)damage*=2;
    return {damage,berserk,deadly,critical};
  }
  function shotSpread(baseSpread,aiming){return Math.max(0,Number(baseSpread)||0)*(aiming?.22:1);}
  function beginReloadState(weapon,reloadMult=1){
    if(!weapon||weapon.reloading||weapon.curAmmo===weapon.magazine||weapon.totalAmmo<=0)return false;
    weapon.reloading=true;weapon.reloadDuration=Math.max(.05,(Number(weapon.reload)||0)*(Number(reloadMult)||1));weapon.reloadLeft=weapon.reloadDuration;return true;
  }
  function finishReloadState(weapon){
    if(!weapon)return 0;
    const need=Math.max(0,Number(weapon.magazine||0)-Number(weapon.curAmmo||0));
    const take=Math.min(need,Math.max(0,Number(weapon.totalAmmo||0)));
    weapon.curAmmo+=take;weapon.totalAmmo-=take;weapon.reloading=false;weapon.reloadLeft=0;weapon.reloadDuration=0;return take;
  }
  function reloadProgress(weapon){
    if(!weapon||!weapon.reloading||weapon.reloadDuration<=0)return 0;
    return clamp((1-weapon.reloadLeft/weapon.reloadDuration)*100,0,100);
  }
  // Ordered cue thresholds for a single reload progress interval. Playback,
  // selected-slot guards and wall-clock readiness remain runtime concerns.
  function reloadCueNames(type,before,after,emptyReload=false){
    const cues=[];
    const cross=(at,name)=>{if(before<at&&after>=at)cues.push(name);};
    if(type==='bazooka'){cross(18,'gromOpen');cross(79,'gromSeat');}
    else if(type==='pistol'){cross(21,'sobolRelease');cross(76,'sobolSeat');if(emptyReload)cross(89,'sobolClose');}
    else if(type==='smg'){cross(19,'smgRelease');cross(78,'smgSeat');if(emptyReload)cross(89,'smgClose');}
    else if(type==='rifle'||type==='sniper'){cross(21,'rifleRelease');cross(76,'rifleSeat');if(emptyReload)cross(88,'rifleClose');}
    else if(type==='shotgun'){cross(24,'egerRelease');cross(79,'egerSeat');}
    return cues;
  }
  function deployableLimit(type){return type==='trap'||type==='mine'?Infinity:0;}
  function deployableTriggerRadius(type){return type==='trap'?1.35:1.65;}
  // Swept stance in the XZ plane, independent of render detail and frame cadence.
  function sledContact(feet,x,z,scale,footprint=.44){
    let best=null,limit=(footprint+.055*scale)**2;
    for(const f of feet){
      const dx=f.x-f.px,dz=f.z-f.pz;
      const t=clamp(((x-f.px)*dx+(z-f.pz)*dz)/(dx*dx+dz*dz||1),0,1);
      const distanceSq=(f.px+dx*t-x)**2+(f.pz+dz*t-z)**2;
      if(distanceSq>limit||f.prevLift+(f.lift-f.prevLift)*t>.102/scale)continue;
      limit=distanceSq;best={index:f.index,distanceSq};
    }
    return best;
  }
  function returnSled(weapon,paid){
    if(!weapon||!paid)return;
    if(weapon.curAmmo===0&&!weapon.reloading)weapon.curAmmo++;
    else weapon.totalAmmo++;
  }
  function blastFalloff(baseDamage,distance,radius){
    const r=Math.max(.0001,Number(radius)||0);
    return Math.max(0,(Number(baseDamage)||0)*(1-Math.max(0,Number(distance)||0)/r));
  }

  function rollShotDamage(options,rng=Math.random){
    return computeShotDamage({...options,critRoll:rng()});
  }

  function stepReloadFrame(weapon,dt){
    if(!weapon?.reloading)return {active:false,completed:false,reloadLeft:Number(weapon?.reloadLeft)||0};
    weapon.reloadLeft-=Math.max(0,Number(dt)||0);
    if(weapon.reloadLeft<=0){
      const loaded=finishReloadState(weapon);
      return {active:false,completed:true,loaded,reloadLeft:0};
    }
    return {active:true,completed:false,loaded:0,reloadLeft:weapon.reloadLeft};
  }

  function advanceDeployableState(deployable,dt,lifetime,unlimited=false){
    // Free traps keep their ready state under assistance. Resume the remaining
    // lifetime on exit, without ever making an old placement play its landing twice.
    const freeze=unlimited&&deployable?.type==='trap'&&deployable.paid===false&&deployable.age>=1;
    const age=Math.max(0,Number(deployable?.age)||0)+(freeze?0:Math.max(0,Number(dt)||0));
    const expired=deployable?.type!=='mine'&&age>Math.max(0,Number(lifetime)||0);
    const armed=!expired&&!deployable?.triggered&&age>=Math.max(0,Number(deployable?.armTime)||0);
    return {age,expired,armed,radius:deployableTriggerRadius(deployable?.type)};
  }

  function selectDeployableTarget(distances,radius){
    const limit=Math.max(0,Number(radius)||0);
    let targetIndex=-1,best=limit*limit;
    for(const candidate of distances||[]){
      const distanceSq=Math.max(0,Number(candidate?.distanceSq)||0);
      if(distanceSq<best){
        best=distanceSq;
        targetIndex=Math.trunc(Number(candidate?.index));
      }
    }
    return {targetIndex,distanceSq:best};
  }

  function selectHitCandidate({obstacleDistance=null,obstacleKind='none',propDistance=null,boarDistance=null,range=130}={}){
    const maxRange=Math.max(0,Number(range)||0);
    const asDistance=value=>{
      if(value===null||value===undefined)return null;
      const distance=Number(value);
      return Number.isFinite(distance)&&distance>=0&&distance<=maxRange?distance:null;
    };
    const boar=asDistance(boarDistance);
    const tolerance=obstacleKind==='structure'?0.72:0.3;
    const rawObstacle=asDistance(obstacleDistance);
    const obstacle=rawObstacle!==null&&(boar===null||rawObstacle+tolerance<boar)?rawObstacle:null;
    const prop=asDistance(propDistance);
    const choices=[];
    if(obstacle!==null)choices.push({type:'obstacle',distance:obstacle});
    if(prop!==null)choices.push({type:'prop',distance:prop});
    if(boar!==null)choices.push({type:'boar',distance:boar});
    choices.sort((a,b)=>a.distance-b.distance);
    return choices[0]||{type:'none',distance:maxRange};
  }

  // The runtime owns the live projectile array and effects; this frame owns only
  // a sorted snapshot of contact events. Equal replacement times stay ahead of
  // existing equal-time events (strict <), unlike an ordinary stable re-sort.
  function processPelletContacts(projectiles,{sweep,isStale,apply,shouldStop}){
    const frame=projectiles.map(p=>sweep(p)).sort((a,b)=>a.time-b.time);
    for(let i=0;i<frame.length;i++){
      const event=frame[i];
      if(isStale(event)){
        const replacement=sweep(event.p);
        let j=i;
        while(j+1<frame.length&&frame[j+1].time<replacement.time){
          frame[j]=frame[j+1];j++;
        }
        frame[j]=replacement;i--;continue;
      }
      apply(event);
      if(shouldStop())break;
    }
  }

  function isStalePelletContact({result,corpse}){
    const target=result.first.type==='boar'?result.liveHit.boar:null;
    const prop=result.first.type==='prop'?result.propHit.prop:null;
    return !corpse&&(target?.dead||target?.dying||target?.removed||prop?.exploded);
  }

  return {rocketLifetime,rocketTravel,rocketDrop,sledContact,returnSled,processPelletContacts,isStalePelletContact,reloadCueNames,createWeapon,swordStrike,requiresAim,weaponFireGate,computeShotDamage,rollShotDamage,shotSpread,beginReloadState,finishReloadState,reloadProgress,stepReloadFrame,deployableLimit,deployableTriggerRadius,advanceDeployableState,selectDeployableTarget,blastFalloff,selectHitCandidate};
});
