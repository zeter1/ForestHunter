(()=>{
  'use strict';
  const root=globalThis.ForestHunter??=(Object.create(null));
  const ui=root.ui??=(Object.create(null));

  ui.createDomCache=function createDomCache(doc=document){
    const DOM={};
    function cacheDom(){
      DOM.wname=doc.getElementById('wname');
      DOM.wstats=doc.getElementById('wstats');
      DOM.curAmmo=doc.getElementById('cur-ammo');
      DOM.totAmmo=doc.getElementById('tot-ammo');
      DOM.hpFill=doc.getElementById('hp-fill');
      DOM.hpText=doc.getElementById('hp-text');
      DOM.armorText=doc.getElementById('armor-text');
      DOM.scoreSpan=doc.querySelector('#score span');
      DOM.bcountSpan=doc.querySelector('#bcount span');
      DOM.kcountSpan=doc.querySelector('#kcount span');
      DOM.lvlSpan=doc.querySelector('#lvl span');
      DOM.xpFill=doc.getElementById('xp-fill');
      DOM.reloadWrap=doc.getElementById('reload-wrap');
      DOM.reloadFill=doc.getElementById('reload-fill');
      DOM.contract=doc.getElementById('contract');
      DOM.combo=doc.getElementById('combo');
      DOM.damageArrow=doc.getElementById('damage-arrow');
      DOM.eventFeed=doc.getElementById('event-feed');
      DOM.upgradeCountdown=doc.getElementById('upgrade-countdown');
      DOM.upgradeCountNumber=doc.getElementById('upgrade-count-number');
      DOM.upgradeCountLabel=doc.getElementById('upgrade-count-label');
      DOM.upgradeCountHint=doc.getElementById('upgrade-count-hint');
      DOM.lowHpPulse=doc.getElementById('lowhp-pulse');
      DOM.deployableStatus=doc.getElementById('deployable-status');
      DOM.hud=doc.getElementById('hud');
      DOM.health=DOM.hpText.closest('.health');
      DOM.ammo=doc.getElementById('ammo-block');
      DOM.slots=doc.querySelectorAll('#wslots .slot');
      DOM.hpValue=doc.getElementById('hp-value');
      DOM.hpMax=doc.getElementById('hp-max');
      DOM.hpCaption=doc.getElementById('hp-caption');
      DOM.xpValue=doc.getElementById('xp-value');
      DOM.cash=doc.getElementById('cash-value');
      DOM.legend=doc.getElementById('enemy-legend');
      DOM.reloadHint=doc.getElementById('reload-hint');
      DOM.reloadKey=DOM.reloadHint.querySelector('kbd');
      DOM.reloadAction=DOM.reloadHint.querySelector('span');
    }
    return {DOM,cacheDom};
  };
})();
