// Numeric rules only. The runtime owns the scene, ray hits and payment.
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=Object.create(null);
  (ns.ai??=Object.create(null)).shopGuards=api;
})(globalThis,function(){
  'use strict';
  const guns={
    smg:{detect:20,range:15,damage:86,burst:5,spread:.044,rest:.39},
    rifle:{detect:35,range:30,damage:165,burst:3,spread:.023,rest:.48}
  };
  const posts=[
    [-2.15,6.35,'rifle',0],[2.15,6.35,'smg',500],
    [-5.25,7.05,'smg',750],[5.25,7.05,'rifle',1000],[4.12,4.87,'rifle',1250]
  ].map(([x,z,type,price],index)=>({index,x,z,type,price,...guns[type]}));

  function hireQuote(count,cash,index,price){
    const post=posts[count];
    return post&&count>0&&count===index&&post.price===price&&Number.isSafeInteger(cash)&&cash>=price
      ?{post,balance:cash-price}:null;
  }
  function guardCredit(playerDamage,maxHp){
    return playerDamage>=maxHp*.2;
  }
  // Prefer a rammer even if another guard already covers it. Spread the
  // remaining fire between threats, keeping a small bias for the current one.
  function priority(entrySq,ramming,attacking,boss,claims,current){
    const tier=ramming?0:entrySq<=25?1:attacking?2:3;
    return tier*100+Math.sqrt(entrySq)+(ramming||boss?0:claims*42)-(current?4:0);
  }
  function startGun(weapon){
    return {ammo:weapon.mag,burst:0,delay:0,reload:0,shots:0};
  }
  function tickGun(state,weapon,dt){
    if(state.reload>0){
      state.reload=state.reload<=dt+1e-8?0:state.reload-dt;
      if(!state.reload)state.ammo=weapon.mag;
    }
    // Preserve the fraction of a frame past the fire deadline through
    // the burst pause. Idle time must never accumulate a backlog of shots.
    state.delay=state.delay>0||state.burst?Math.max(-.15,state.delay-dt):0;
  }
  function fire(state,post,weapon,random){
    if(state.delay>1e-8||state.reload>0)return false;
    state.shots++;state.ammo--;state.burst++;
    if(!state.ammo){
      state.reload=weapon.reload;state.burst=state.delay=0;
    }else if(state.burst>=post.burst){
      state.delay+=post.rest+random()*.22;state.burst=0;
    }else state.delay=1/weapon.rof+state.delay;
    return true;
  }
  // Error is a physical displacement in the plane normal to the aimed shot.
  // A fast crossing target and the end of a burst are harder to track.
  function dispersion(post,distance,crossSpeed,burst,random){
    const radius=(.075+distance*post.spread+Math.min(10,crossSpeed)*.038)*(1+burst*.105);
    const angle=random()*Math.PI*2,r=Math.sqrt(random())*radius+(random()<.14?.7:0);
    return {side:Math.cos(angle)*r,up:Math.sin(angle)*r*.85+burst*.018};
  }
  return {posts,hireQuote,guardCredit,priority,startGun,tickGun,fire,dispersion};
});
