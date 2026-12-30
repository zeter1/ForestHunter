(()=>{
  'use strict';
  const root=globalThis.ForestHunter??=(Object.create(null));
  const game=root.game??=(Object.create(null));
  game.CFG={
  worldSize:800, coreSize:400, groundCells:56, treeCount:160, outerTrees:1200, startBoars:3, maxBoars:8, maxAttackers:2,
  gravity:28, walkSpeed:6.5, runSpeed:12, playerHeight:1.72,
  playerHp:100, spawnRadiusMin:45, spawnRadiusMax:110, respawnDelay:10500,
  initialPickups:55, maxPickups:70, pickupLifetime:180, comboSeconds:4.5,
  deployableLifetime:105
};
})();
