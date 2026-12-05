(function attachForestHudModel(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?require('./game-locale.js'):root.ForestHunter.ui.gameLocale);
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.ui??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestHudModel(locale){
  'use strict';
  const pct=(value,total)=>Number(total)>0?Math.max(0,Math.min(100,Number(value||0)/Number(total)*100)):0;
  function buildPlayerHud(player,language='ru'){
    return {
      hpPct:pct(player?.hp,player?.maxHp),
      hpLabel:locale.format('health',{hp:Math.ceil(Math.max(0,Number(player?.hp)||0)),max:Number(player?.maxHp)||0},language),
      armorLabel:locale.format('armor',{percent:Math.round((Number(player?.armor)||0)*100)},language),
      xpPct:pct(player?.xp,player?.xpToNext)
    };
  }
  function buildWeaponHud(weapon,dmgMult,installed,cfg,ammoNames,language='ru'){
    const dmgTxt=Math.round((Number(weapon?.dmg)||0)*(Number(dmgMult)||1));
    const max=weapon?.type==='trap'?Number(cfg?.maxTraps||0):Number(cfg?.maxMines||0);
    const ammo=locale.format('ammo.'+weapon?.type,{},language,ammoNames?.[weapon?.type]||'');
    const stats=weapon?.deployable?locale.format('deployableStats',{damage:dmgTxt,installed:Number(installed)||0,max},language):locale.format('weaponStats',{damage:dmgTxt,ammo},language);
    return {damage:dmgTxt,stats};
  }
  function buildContractHud(contract,language='ru'){
    const t=(key,args={},fallback='')=>locale.format(key,args,language,fallback);
    if(!contract)return `<strong>${t('contract')}</strong><span>${t('contractWaiting')}</span>`;
    const title=contract.completed?t('contractCompleted'):t('contract.title.'+contract.id,{},contract.title||'').toUpperCase();
    const description=t('contract.desc.'+contract.id,{},contract.desc||'');
    return `<strong>${title}</strong><span>${t('contractProgress',{description,progress:contract.progress,target:contract.target})}<br>${t('contractReward',{score:contract.rewardScore})}</span>`;
  }
  function buildDeployableHud(traps,mines,cfg){
    const tc=Number(traps)||0,mc=Number(mines)||0;
    return {visible:Boolean(tc||mc),text:`🪤 ${tc}/${Number(cfg?.maxTraps||0)}   💣 ${mc}/${Number(cfg?.maxMines||0)}`};
  }
  function countAliveBoars(boars){let count=0;for(const b of boars||[])if(!b.dead&&!b.removed)count++;return count;}
  return {buildPlayerHud,buildWeaponHud,buildContractHud,buildDeployableHud,countAliveBoars};
});
