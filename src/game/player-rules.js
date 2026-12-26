(function attachForestPlayerRules(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestPlayerRules(){
  'use strict';

  function playerMoveSpeed(P,CFG,isRun){
    let spd=P.aiming?(CFG.walkSpeed+P.spdBonus)*0.33:(isRun?CFG.runSpeed+P.spdBonus:CFG.walkSpeed+P.spdBonus);
    if(P.adrenaline&&P.hp<P.maxHp*0.3)spd*=1.5;
    return spd;
  }

  // Read upgrade visibility only on the same short-circuit paths as the DOM handler.
  function pointerLockChangeIntent({locked,shopOpen,lockPending,gameStarted,gamePaused,gameOver,unlockedResume},readUpgradeOpen){
    if(locked){
      if(shopOpen)return 'exit';
      if(lockPending)return 'resume';
      if(gamePaused||gameOver||readUpgradeOpen())return 'exit';
      if(unlockedResume)return 'resume';
      return 'none';
    }
    if(lockPending)return 'none';
    if(gameStarted&&!gameOver&&!gamePaused&&!readUpgradeOpen()&&!unlockedResume)return 'pause';
    return 'none';
  }
  const BREATH_SECONDS=8;
  function createBreath(){return {air:BREATH_SECONDS,tick:0};}
  // Called once per active game frame (0..100 ms). Keep fractional seconds
  // on exhaustion so damage does not drift with the frame rate.
  function stepBreath(state,submerged,dt){
    if(!submerged){
      state.air=Math.min(BREATH_SECONDS,state.air+dt*3);
      state.tick=0;
      return false;
    }
    if(dt<=0)return false;
    if(state.air>0){
      state.air-=dt;
      if(state.air>1e-8)return false;
      state.tick=Math.max(0,-state.air);
      state.air=0;
      return true;
    }
    state.tick+=dt;
    if(state.tick<.4-1e-8)return false;
    state.tick=Math.max(0,state.tick-.4);
    return true;
  }
  function wadingSpeed(speed,depth){
    return depth<=0?speed:Math.min(speed,4.7)*Math.max(.49,1-.28*depth);
  }
  return {playerMoveSpeed,pointerLockChangeIntent,createBreath,stepBreath,wadingSpeed,BREATH_SECONDS};
});
