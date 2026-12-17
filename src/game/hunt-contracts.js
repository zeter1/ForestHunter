(function attachHuntContracts(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
function createHuntContract(level,lastContractId,serial,rng=Math.random){
  const pool=[
    {id:'kills',title:'Зачистка',desc:'Уничтожьте кабанов',target:6+Math.min(8,Math.floor(level/2)),rewardScore:350+level*35,rewardXp:90},
    {id:'headshots',title:'Меткий охотник',desc:'Попадите в голову',target:4+Math.min(5,Math.floor(level/3)),rewardScore:430+level*40,rewardXp:110},
    {id:'elite',title:'Опасная добыча',desc:'Уничтожьте особых кабанов',target:2+Math.min(3,Math.floor(level/4)),rewardScore:520+level*45,rewardXp:130},
    {id:'combo',title:'Без передышки',desc:'Достигните серии убийств',target:4+Math.min(4,Math.floor(level/4)),rewardScore:470+level*40,rewardXp:115}
  ];
  let choices=pool.filter(c=>c.id!==lastContractId);
  const c={...choices[Math.floor(rng()*choices.length)]};
  c.rewardCash=Math.round(c.rewardScore/2);
  c.progress=0;c.serial=serial;c.completed=false;
  return c;
}

function advanceHuntContract(contract,event,payload){
  if(!contract||contract.completed)return false;
  if(contract.id==='kills'&&event==='kill')contract.progress++;
  if(contract.id==='headshots'&&event==='headshot')contract.progress++;
  if(contract.id==='elite'&&event==='kill'&&(payload.isBoss||payload.variantKey!=='normal'))contract.progress++;
  if(contract.id==='combo'&&event==='combo')contract.progress=Math.max(contract.progress,payload);
  contract.progress=Math.min(contract.target,contract.progress);
  return contract.progress>=contract.target;
}

  return {createHuntContract,advanceHuntContract};
});
