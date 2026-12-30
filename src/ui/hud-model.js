(function attachForestHudModel(root,factory){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./game-locale.js'):root.ForestHunter.ui.gameLocale,
    node?require('../game/progression.js').shotgunLoad:root.ForestHunter.game.shotgunLoad);
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.ui??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestHudModel(locale,shotgunLoad){
  'use strict';
  const pct=(value,total)=>Number(total)>0?Math.max(0,Math.min(100,Number(value||0)/Number(total)*100)):0;
  // Both timestamps use active hunt time. Pauses never consume the grace interval.
  function isCombatHud(now,lastThreat){
    return now>=lastThreat&&now-lastThreat<4;
  }
  function needsReloadHint(w,unlimited){
    return !!w&&!unlimited&&!w.deployable&&!w.reloading&&w.totalAmmo>0&&w.curAmmo<=w.magazine*.25;
  }
  function buildPlayerHud(player,language='ru',armor=player?.armor){
    return {
      hpPct:pct(player?.hp,player?.maxHp),
      hpLabel:locale.format('health',{hp:Math.ceil(Math.max(0,Number(player?.hp)||0)),max:Number(player?.maxHp)||0},language),
      armorLabel:locale.format('armor',{percent:Math.round((Number(armor)||0)*100)},language),
      xpPct:pct(player?.xp,player?.xpToNext)
    };
  }
  function buildWeaponHud(weapon,dmgMult,installed,cfg,ammoNames,language='ru',caught=0){
    const load=weapon?.type==='shotgun'?shotgunLoad(weapon):null;
    const dmgTxt=Math.round((Number(load?.damage??weapon?.dmg)||0)*(Number(dmgMult)||1));
    const ammo=locale.format('ammo.'+weapon?.type,{},language,ammoNames?.[weapon?.type]||'');
    if(weapon?.type==='trap')return {damage:dmgTxt,stats:locale.format('sledStats',{installed,caught},language)};
    if(weapon?.deployable)return {damage:dmgTxt,stats:locale.format('deployableStats',{installed:Number(installed)||0},language)};
    const type=weapon?.type;
    const label=locale.format('hud.class.'+type,{},language,locale.format('weapon.'+type,{},language));
    const caliber=load&&load.mode!=='shot'?locale.format('gear.'+load.mode,{},language):locale.format('hud.ammo.'+type,{},language,ammo);
    const damage=load?.count>1?dmgTxt+' × '+load.count:dmgTxt;
    const stats=locale.format('weaponStats',{damage,ammo:caliber},language);
    return {damage:dmgTxt,stats:label?label+' · '+stats:stats};
  }
  function buildContractHud(contract,language='ru'){
    const t=(key,args={},fallback='')=>locale.format(key,args,language,fallback);
    if(!contract)return `<strong>${t('contract')}</strong><span>${t('contractWaiting')}</span>`;
    const title=contract.completed?t('contractCompleted'):t('contract.title.'+contract.id,{},t('contract')).toUpperCase();
    const description=t('contract.desc.'+contract.id);
    const icon=id=>`<svg aria-hidden="true"><use href="#fh-${id}"/></svg>`;
    const target=Number(contract.target),progress=Number(contract.progress);
    const segments='<i class="done"></i>'.repeat(progress)+'<i></i>'.repeat(target-progress);
    const points=t('hud.points',{score:Number(contract.rewardScore)});
    const cash=t('hud.cash',{cash:Number(contract.rewardCash)});
    return `<strong>${icon('sight')}${title}</strong><span class="objective">${description}<b>${progress} / ${target}</b></span>`+
      `<div class="segments" aria-hidden="true">${segments}</div>`+
      `<div class="prize">${t('hud.reward')}<b>${icon('trophy')}${points}</b><b>${icon('coins')}${cash}</b></div>`;
  }
  function buildDeployableHud(traps,mines,cfg){
    const tc=Number(traps)||0,mc=Number(mines)||0;
    return {visible:Boolean(tc||mc),text:`🪤 ${tc}   💣 ${mc}`};
  }
  function countAliveBoars(boars){let count=0;for(const b of boars||[])if(!b.dead&&!b.removed)count++;return count;}
  // Target selection preserves shop entrance offset and first-wins tie order.
  function selectNavigatorShop(shops,target,pos){
    const distance=s=>Math.hypot(s.x-pos.x,s.z+4.4-pos.z);
    return shops.find(s=>s.id===target)||shops.reduce((a,b)=>!a||distance(b)<distance(a)?b:a,null);
  }
  function buildNavigatorModel(pos,yaw,shop,camp,campIndex){
    const dx=(camp?camp.x:shop.x)-pos.x,dz=(camp?camp.z:shop.z+4.4)-pos.z;
    const dist=Math.hypot(dx,dz),angle=Math.atan2(dx,-dz)+yaw;
    const bearing=((angle*180/Math.PI+180)%360+360)%360-180;
    const heading=(((-yaw*180/Math.PI)%360)+360)%360;
    const statusKey=dist<5?(camp?'navCampArrived':'navArrived'):Math.abs(bearing)<15?'navAhead':Math.abs(bearing)>150?'navBack':bearing<0?'navLeft':'navRight';
    return {target:camp?'camp-'+(campIndex+1):shop.id,distance:Math.round(dist),bearing,heading,headingText:String(Math.round(heading)%360).padStart(3,'0'),statusKey};
  }
  // Entry guide owns only visit identity and active-time countdown; runtime owns DOM and visit effects.
  function createShopGuideState(seconds){
    let site=null,remaining=0;
    return {
      get remaining(){return remaining;},
      enter(next){site=next;remaining=seconds;},
      advance(current,elapsed){if(site===current)remaining=Math.max(0,remaining-elapsed);},
      isVisible(shops,started,paused,over,insideShop){
        if(site&&(!shops.includes(site)||!site.visiting||over)){site=null;remaining=0;}
        return !!(started&&!paused&&!over&&site&&remaining>1e-9&&insideShop()===site);
      }
    };
  }
  return {buildPlayerHud,buildWeaponHud,buildContractHud,buildDeployableHud,countAliveBoars,selectNavigatorShop,buildNavigatorModel,createShopGuideState,isCombatHud,needsReloadHint};
});
