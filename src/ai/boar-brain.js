(function attachForestBoarBrain(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.ai??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestBoarBrain(){
  'use strict';
  const BS={IDLE:0,PATROL:1,ALERT:2,CHASE:3,CHARGE:4,ATTACK:5};
  const ACTIVE_ATTACK_STATES=new Set([BS.CHARGE,BS.ATTACK]);

  function canJoinAttack(boars,boar,maxAttackers,attackerBonus=0){
    const active=(boars||[]).filter(other=>other!==boar&&!other.dead&&!other.dying&&!other.removed&&ACTIVE_ATTACK_STATES.has(other.state)).length;
    return active<Math.max(1,(Number(maxAttackers)||0)+(Number(attackerBonus)||0));
  }
  function queueMovementDecision(distance,attackRange,queueHoldDist,speed){
    const hold=(Number(attackRange)||0)+(Number(queueHoldDist)||0);
    const d=Number(distance)||0,base=Math.max(0,Number(speed)||0);
    if(d>hold)return {direction:1,speed:base*.52};
    if(d<hold-1.2)return {direction:-1,speed:base*.35};
    return {direction:0,speed:0};
  }
  function chargeSpeed(speed,variantKey){return Math.min((Number(speed)||0)*3.2,variantKey==='runner'?24:28);}
  function chooseVariant(level,randomValue){
    const r=Math.max(0,Math.min(1,Number(randomValue)||0)),l=Math.max(1,Math.trunc(Number(level)||1));
    if(l>=5&&r<.13)return 'rabid';
    if(l>=3&&r<.31)return 'armored';
    if(l>=2&&r<.56)return 'runner';
    return 'normal';
  }
  function boarCap(level,cfg,capBonus=0){
    const l=Math.max(1,Math.trunc(Number(level)||1));
    const hardMax=(Number(cfg?.maxBoars)||8)+2;
    return Math.max(2,Math.min(hardMax,(Number(cfg?.startBoars)||2)+Math.floor((l-1)/2)+(Number(capBonus)||0)));
  }

  // Finite candidate traversal only; the caller owns the position and clearance.
  function visitSpawnCandidates(minDist,maxDist,attempts,rng,candidate){
    for(let i=0;i<attempts;i++){
      const angle=rng()*Math.PI*2;
      const dist=minDist+rng()*(maxDist-minDist);
      if(candidate(angle,dist))return true;
    }
    // Same clearance callback, no extra RNG on deterministic fallback.
    for(const dist of [minDist,(minDist+maxDist)*0.5,maxDist]){
      for(let i=0;i<32;i++){
        if(candidate(i*Math.PI/16,dist))return true;
      }
    }
    return false;
  }

  // Actor-local numeric initialization; scene/mesh creation stays with the actor.
  function rollBoarStats(isBoss,variant,lm,diff,rng){
    const queueHoldDist=3.2+rng()*0.9;
    const hearRadius=isBoss?115:78;
    const v=variant||{hp:1,speed:1,dmg:1,scale:1};
    const maxHp=isBoss?Math.round(2400*lm*diff.enemyHp):Math.round(330*lm*v.hp*diff.enemyHp);
    const speed=isBoss?Math.min(6.8*lm*diff.enemySpeed,10.8):Math.min((3.6+rng()*1.0)*lm*v.speed*diff.enemySpeed,10.5);
    const damage=isBoss?Math.round(30*lm*diff.enemyDmg):Math.round(13*lm*v.dmg*diff.enemyDmg);
    return {queueHoldDist,hearRadius,maxHp,hp:maxHp,speed,damage,attackRange:isBoss?3.5:2.55*v.scale,alertRadius:isBoss?145:115};
  }

  // Evaluate the bearing at contact, relative to the committed heading.
  function boarStrikeFacesPlayer(dx,dz,yaw,isBoss=false){
    return dx*Math.sin(yaw)+dz*Math.cos(yaw)>=Math.hypot(dx,dz)*(isBoss?.48:.63);
  }

  function stepBoarState(state,context,dt,rng=Math.random){
    const step=Math.max(0,Number(dt)||0);
    const next={
      state:Number(state?.state)||BS.IDLE,
      idleT:Number(state?.idleT)||0,
      alertTimer:Number(state?.alertTimer)||0,
      chargeCooldown:Number(state?.chargeCooldown)||0,
      chargeT:Number(state?.chargeT)||0,
      attackCooldown:Number(state?.attackCooldown)||0,
      isBoss:Boolean(state?.isBoss),
      attackRange:Math.max(0,Number(state?.attackRange)||0),
      alertRadius:Math.max(0,Number(state?.alertRadius)||0)
    };
    const distance=Math.max(0,Number(context?.distance)||0);
    const canAttack=Boolean(context?.canAttack);
    const aware=context?.aware??(distance<next.alertRadius);
    const facing=context?.facing!==false;
    let action='none';
    let newPatrolOffset=null;
    let alertPulse=false;
    let captureChargeDirection=false;
    let attack=false;
    let chargeExpired=false;

    switch(next.state){
      case BS.IDLE:
        next.idleT-=step;
        if(aware){
          next.state=context?.foraging?BS.ALERT:BS.CHASE;
          next.alertTimer=0;
        }
        else if(next.idleT<=0){
          next.state=BS.PATROL;
          newPatrolOffset={x:(rng()-0.5)*35,z:(rng()-0.5)*35};
          next.idleT=3+rng()*4;
        }
        break;
      case BS.PATROL:
        if(aware){
          next.state=context?.foraging?BS.ALERT:BS.CHASE;
          next.alertTimer=0;
        }
        else if(!context?.hasPatrolTarget)next.state=BS.IDLE;
        else if(Number(context?.patrolDistance)<1.2){
          next.state=BS.IDLE;
          next.idleT=1.5+rng()*2;
        }else{
          action='patrol';
          next.idleT-=step;
          if(next.idleT<=0)next.state=BS.IDLE;
        }
        break;
      case BS.ALERT:
        next.alertTimer+=step;
        if(context?.foraging){
          action='alert';
          if(next.alertTimer>=.44||distance<next.attackRange){
            next.alertTimer=0;
            next.state=BS.CHASE;
          }
          break;
        }
        if(next.alertTimer>0.5){
          next.alertTimer=0;
          alertPulse=true;
        }
        if(distance<next.alertRadius||next.isBoss)next.state=BS.CHASE;
        else if(distance>next.alertRadius*1.6)next.state=BS.PATROL;
        break;
      case BS.CHASE:
        next.chargeCooldown-=step;
        if(!canAttack)action='queue';
        else if(!facing&&distance<next.attackRange)action='turn';
        else if(next.chargeCooldown<=0&&distance<30&&distance>4&&!next.isBoss){
          next.state=BS.CHARGE;
          next.chargeT=0.95;
          next.chargeCooldown=3+rng()*2.6;
          captureChargeDirection=true;
        }else if(distance<next.attackRange){
          next.state=BS.ATTACK;
          next.attackCooldown=Math.max(next.attackCooldown,0.34);
          action=next.isBoss?'swat':'windup';
        }else action='chase';
        break;
      case BS.CHARGE:
        if(!canAttack){
          next.state=BS.CHASE;
          next.chargeT=0;
        }else{
          next.chargeT-=step;
          action=next.chargeT>0.65?'chargeWindup':'chargeMove';
          if(next.chargeT<=0){
            next.state=BS.CHASE;
            chargeExpired=true;
          }
        }
        break;
      case BS.ATTACK:
        if(!canAttack)next.state=BS.CHASE;
        else{
          next.attackCooldown-=step;
          // Leaving the existing attack hysteresis must win over a strike
          // becoming due on the same step. A successful dodge emits no hit.
          if(distance>next.attackRange+1)next.state=BS.CHASE;
          else if(next.attackCooldown<=0){
            attack=facing;
            if(attack)next.attackCooldown=0.85;
            else{
              next.state=BS.CHASE;
              next.attackCooldown=.36;
              action='miss';
            }
          }else if(next.attackCooldown<=.34)action=next.isBoss?'swat':'windup';
          else action='turn';
        }
        break;
    }

    return {...next,action,newPatrolOffset,alertPulse,captureChargeDirection,attack,chargeExpired};
  }

  // Bounded A* over relative coordinates. Every edge, including a shortcut,
  // must fit the actor's swept footprint. No random tie-breaking or scene data.
  function findBoarRoute(start,goal,clear,step=1.15,budget=360){
    const open=[],seen=new Map(),edges=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    function offer(i,j,g,parent){
      const id=i*65536+j;
      if(seen.has(id)&&seen.get(id).g<=g)return;
      const x=start.x+i*step,z=start.z+j*step;
      if(parent&&!clear(parent.x,parent.z,x,z))return;
      const h=Math.hypot(goal.x-x,goal.z-z);
      const n={id,i,j,x,z,g,h,f:g+h*1.18,parent};
      seen.set(id,n);
      let k=open.length;
      while(k&&open[(k-1)>>1].f>n.f){open[k]=open[(k-1)>>1];k=(k-1)>>1;}
      open[k]=n;
    }
    function pop(){
      const n=open[0],last=open.pop();
      if(open.length){
        let k=0;
        while(2*k+1<open.length){
          let child=2*k+1;
          if(child+1<open.length&&open[child+1].f<open[child].f)child++;
          if(open[child].f>=last.f)break;
          open[k]=open[child];k=child;
        }
        open[k]=last;
      }
      return n;
    }
    offer(0,0,0,null);
    let best=open[0];
    while(open.length&&budget>0){
      const n=pop();
      if(seen.get(n.id)!==n)continue;
      budget--;
      if(n.h<best.h)best=n;
      if(clear(n.x,n.z,goal.x,goal.z)){
        best={x:goal.x,z:goal.z,parent:n};break;
      }
      for(const [a,b] of edges)offer(n.i+a,n.j+b,n.g+(a&&b?Math.SQRT2:1)*step,n);
    }
    // A player's center can be closer to a shelf than the animal fits.
    // In that case the last reachable node is still useful.
    const path=[];
    while(best.parent){
      path.push({x:best.x,z:best.z});
      let prev=best.parent;
      while(prev.parent&&clear(prev.parent.x,prev.parent.z,best.x,best.z))prev=prev.parent;
      best=prev;
    }
    return path.reverse();
  }

  return {BS,ACTIVE_ATTACK_STATES,findBoarRoute,boarStrikeFacesPlayer,canJoinAttack,queueMovementDecision,chargeSpeed,chooseVariant,boarCap,visitSpawnCandidates,rollBoarStats,stepBoarState};
});
