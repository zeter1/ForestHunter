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
  return {playerMoveSpeed,pointerLockChangeIntent};
});
