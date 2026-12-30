(function(root){
  'use strict';
  const ns=root.ForestHunter??={};
  // Every delayed hit carries a snapshot. Later changes at the counter cannot alter it.
  function shot(w,hunt,now,unlimited){
    let cost=w.trigger==='volley2'&&(unlimited||w.curAmmo>1)?2:1;
    if(w.perk==='rain'&&now<w.rainUntil&&++w.rainShots%2===0)cost=0;
    if(w.trigger==='spin'){
      w.spinCount=now-w.spinAt<.2?Math.min(10,w.spinCount+1):1;
      w.spinAt=now;
    }
    const repeat=w.trigger==='three'?2:w.trigger==='twin'?1:0;
    const hot=w.ammoMod==='incendiary'&&((hunt.fireRounds=(hunt.fireRounds||0)+1)%5===0);
    return {cost,bonus:w.perk==='last'&&!unlimited&&w.curAmmo===1?3:1,
      payload:w.ammoMod,hot,silent:w.barrel==='muffler',recover:w.accessory==='reclaim'&&!unlimited,
      repeat:unlimited?repeat:Math.min(repeat,Math.max(0,w.curAmmo-cost))};
  }
  function gate(w,now){
    return w?.trigger==='spin'&&now-w.spinAt<.2?{...w,rof:w.rof*(1+.05*w.spinCount)}:w;
  }
  function hit(b,shot,now){
    if(!shot||!alive(b))return;
    if(shot.hot)ignite(b,now,'smg');
    if(shot.payload==='poison'){
      if(!(b.poisonEnd>now))b.poisonStart=now;
      b.poisonEnd=now+8;
    }
    if(shot.payload==='bleed'){
      b.bleedEnd=now+6;
      b.bleedFrom=b.mesh.position.clone();
    }
    if(shot.payload==='tether'){
      b.tether=b.mesh.position.clone();b.tetherEnd=now+6;
    }
  }
  function ignite(b,now,type){
    if(!(b.fireEnd>now))b.fireStart=now;
    b.fireEnd=now+4;b.fireType=type;
  }
  function overlap(t,dt,start,end){
    return end>t-dt?Math.max(0,Math.min(end,t)-Math.max(start,t-dt)):0;
  }
  function alive(b){return b&&!b.dead&&!b.dying&&!b.removed;}
  function damage(b,amount,weaponType){
    if(amount>0&&alive(b))b.takeDmg(amount,null,{weaponType});
  }
  function create(ctx){
    const {THREE,P,hunt,now,animals,placed,view,trigger,remove,ground,walk,player}=ctx;
    const flames=[],slow={left:0,wait:0};
    let burst=null;
    const current=()=>P.weapons[P.curWeapon];
    function time(dt,active){
      if(!active)return dt;
      const slowDt=Math.min(slow.left,dt);
      slow.left=Math.max(0,slow.left-dt);
      slow.wait=Math.max(0,slow.wait-(dt-slowDt));
      return dt-.68*slowDt;
    }
    function secondary(){
      const w=current();
      if(!w)return false;
      if(w.type==='mine'){
        const d=placed().find(d=>d.sensor==='remote'&&ready(d));
        if(d){trigger(d);return true;}
        return false;
      }
      if(!P.aiming||w.reloading)return false;
      if(w.perk==='focus'&&!slow.left&&!slow.wait){
        slow.left=3;slow.wait=20;return true;
      }
      if(w.accessory==='grenade'&&hunt.grenades>0&&!(hunt.grenadeAt>now())&&ctx.grenade()){
        hunt.grenades--;hunt.grenadeAt=now()+1;return true;
      }
      return false;
    }
    function queue(w,count){
      burst=count?{w,count}:null;
    }
    function follow(shoot){
      if(!burst)return;
      const w=burst.w;
      if(w!==current()||w.reloading){burst=null;return;}
      if(shoot()&&burst&&--burst.count<=0)burst=null;
    }
    function cone(ray,w,power){
      const flame=w.action==='flame';
      if(flame)view.cone(ray,ctx.clearDistance(ray,10));
      for(const b of animals()){
        if(!alive(b))continue;
        const to=b.mesh.position.clone().sub(ray.origin);
        to.y+=.8*b.mesh.scale.x;
        const distance=to.length();
        if(distance>10||to.normalize().dot(ray.direction)<.89)continue;
        if(ctx.clearDistance(new THREE.Ray(ray.origin,to),distance)<distance-.05)continue;
        if(w.perk==='shock'&&distance<7&&!b.trappedBy){
          b.push={dir:to,left:b.isBoss?1:3};
          b.stunTimer=Math.max(b.stunTimer,.24);
        }
        if(flame){
          ignite(b,now(),'shotgun');
          damage(b,power,'shotgun');
        }
      }
    }
    function napalm(p){
      flames.push({p:p.clone(),start:now(),end:now()+8});
    }
    function tick(dt){
      const t=now();
      for(let i=flames.length-1;i>=0;i--){
        const f=flames[i];
        if(f.end<=t-dt){flames.splice(i,1);continue;}
        view.pool(f.p,t,ground);
      }
      for(const b of animals()){
        if(!alive(b))continue;
        const p=b.mesh.position;
        if(b.push){
          const step=Math.min(b.push.left,dt*13);
          if(b.trappedBy||!walk(b,b.push.dir,step,null,player())||(b.push.left-=step)<=0)b.push=null;
          if(!b.trappedBy)b.syncGroundSupport();
        }
        if(b.tether&&t>=b.tetherEnd)b.tether=null;
        if(b.tether)view.rope(b.tether,p);
        // Independent of the rifle's distance-based bleed. A new cut refreshes it.
        if(b.swordWound&&t+1e-8>=b.swordWound.next){
          const cut=b.swordWound;
          cut.next++;if(!--cut.ticks)b.swordWound=null;
          damage(b,15,'sword');
          if(!alive(b))continue;
        }
        if(t<b.bleedEnd){
          b.bleeding=(b.bleeding||0)+7*Math.hypot(p.x-b.bleedFrom.x,p.z-b.bleedFrom.z);
          b.bleedFrom.copy(p);
        }
        const burning=overlap(t,dt,b.fireStart,b.fireEnd),poison=overlap(t,dt,b.poisonStart,b.poisonEnd);
        let inPool=0;
        for(const f of flames)if(f.p.distanceToSquared(p)<=36)inPool=Math.max(inPool,overlap(t,dt,f.start,f.end));
        if(burning||inPool)view.burn(p,t);
        if(poison)view.poison(p,t);
        // Accumulate in simulation time. Only apply reaction/flash events four times a second.
        if(burning||inPool||poison||b.bleeding||b.trappedBy?.teeth||b.effects){
          const e=b.effects??={next:t+.25};
          if(burning)e.fire=(e.fire||0)+24*burning;
          if(inPool)e.pool=(e.pool||0)+80*inPool;
          if(poison)e.poison=(e.poison||0)+35*poison;
          if(b.trappedBy?.teeth)e.teeth=(e.teeth||0)+45*dt;
          if(t+1e-8>=e.next){
            damage(b,e.fire,b.fireType||'smg');damage(b,e.pool,'bazooka');
            damage(b,e.poison,'crossbow');damage(b,e.teeth,'trap');damage(b,b.bleeding,'rifle');
            b.bleeding=0;b.effects=null;
          }
        }
      }
    }
    function place(w,d){
      if(d.type==='mine'){
        d.sensor=w.sensor;d.jump=w.charge==='jumpMine';d.chain=w.link==='chain';
      }else{
        d.uses=w.frame==='reuse'?3:1;d.bait=w.lureMod==='bait';
        d.teeth=w.jaws==='teeth';d.beacon=w.tracking==='beacon';
      }
    }
    function caught(d){
      if(d.beacon)ctx.beep(d.id);
    }
    function release(d){
      if(!(d.uses>1)){remove(d);return;}
      d.uses--;d.caughtBoar.trappedBy=null;d.caughtBoar=null;
      d.contact=null;d.triggered=false;d.lastAnimated=undefined;
      // Free traps freeze at age 1 under unlimited arsenal assistance.
      d.age=.32;d.armTime=1;d.used=true;
    }
    function ready(d){
      return !d.removed&&!d.triggered&&d.age>=d.armTime&&d.type==='mine'&&!d.chainAt&&!d.jumpAt;
    }
    function chain(d){
      let step=0;
      for(const other of placed()){
        if(other===d||!ready(other)||other.mesh.position.distanceToSquared(d.mesh.position)>144)continue;
        other.chainAt=now()+.3*(++step);
      }
    }
    function automate(d){
      if(d.chainAt){
        if(now()>=d.chainAt){d.chainAt=0;trigger(d);}
        return true;
      }
      if(d.sensor==='remote')return true;
      if(d.sensor==='smart'){
        let n=0;
        for(const b of animals())if(alive(b)&&d.mesh.position.distanceToSquared(b.mesh.position)<=36&&++n>=3){
          trigger(d,b);break;
        }
        return true;
      }
      if(d.bait&&!(d.lureAt>now())){
        d.lureAt=now()+2;
        let target,range=24*24;
        for(const b of animals()){
          if(!alive(b)||b.isBoss||b.trappedBy||ctx.charging(b))continue;
          const dist=d.mesh.position.distanceToSquared(b.mesh.position);
          if(dist<range){range=dist;target=b;}
        }
        if(target)ctx.lure(target,d.mesh.position.clone(),now()+2.1);
      }
      return false;
    }
    function jump(d){
      const u=Math.min(1,(now()-d.jumpAt)/.35);
      d.mesh.position.y=d.baseY+1.4*u*(2-u);
      if(u>=1){d.jumpAt=null;d.triggered=false;trigger(d,null,0,true);}
    }
    function steer(r,dt,travel,cam,next){
      if(!r.guide)return false;
      const v=new THREE.Vector3();
      if(r.guide==='homing'&&alive(r.lock)){
        v.copy(r.lock.mesh.position);v.y+=.8*r.lock.mesh.scale.x;
        v.sub(r.position).normalize();
      }else if(r.guide==='guided'&&current()===r.owner)cam.getWorldDirection(v);
      else {r.guide='coast';v.copy(r.axis);}
      r.axis.lerp(v,1-Math.exp(-11*dt)).normalize();
      next.copy(r.position).addScaledVector(r.axis,travel-r.travel);
      r.travel=travel;
      return true;
    }
    function split(r,spawn){
      const up=new THREE.Vector3(0,1,0),side=new THREE.Vector3().crossVectors(r.direction,up);
      if(side.lengthSq()<.001)side.set(1,0,0);
      side.normalize();up.crossVectors(side,r.direction).normalize();
      for(let i=-2;i<=2;i++){
        const axis=r.direction.clone().addScaledVector(side,i*.085).addScaledVector(up,-Math.abs(i)*.014).normalize();
        spawn(r.position,axis,i===0?r.guide:null,i===0?r.lock:null,r.owner);
      }
    }
    return {secondary,time,slow,queue,follow,cone,napalm,tick,place,caught,release,chain,automate,jump,steer,split};
  }
  const api={create,alive,shot,gate,hit};
  (ns.game??={}).workshop=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
