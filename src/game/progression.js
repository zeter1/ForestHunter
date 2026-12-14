(function attachForestProgression(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestProgression(){
  'use strict';

  function createUpgradeCatalog({getPlayer,getConfig,onRadar=()=>{},onArmorEnabled=()=>{}}){
    return {
      t1:[
        {id:'dmg',name:'💥 Убойность +20%',desc:'Урон всего оружия',tier:1,apply:()=>{const p=getPlayer();p.dmgMult+=.2;}},
        {id:'hp',name:'❤️ Макс. HP +40',desc:'Бонус к максимальному HP',tier:1,apply:()=>{const p=getPlayer();p.maxHp+=40;p.hp=Math.min(p.hp+40,p.maxHp);}},
        {id:'spd',name:'⚡ Скорость +15%',desc:'Быстрее ходить и бежать',tier:1,apply:()=>{const p=getPlayer();p.spdBonus+=getConfig().walkSpeed*.15;}},
        {id:'reload',name:'🔧 Перезарядка −20%',desc:'Быстрее перезаряжать',tier:1,apply:()=>{const p=getPlayer();p.reloadMult=Math.max(.15,p.reloadMult-.2);}},
        {id:'crit',name:'🎯 Крит. удар +12%',desc:'Шанс двойного урона',tier:1,apply:()=>{const p=getPlayer();p.critChance=Math.min(.65,p.critChance+.12);}},
        {id:'regen',name:'🌿 Регенерация +1.5/с',desc:'Автовосстановление HP',tier:1,apply:()=>{getPlayer().regen+=1.5;}}
      ],
      t2:[
        {id:'vamp',name:'🧛 Вампиризм',desc:'Лечение 10 HP за каждый kill',tier:2,apply:()=>{getPlayer().vampHeal+=10;}},
        {id:'mag',name:'📦 Двойной магазин',desc:'+50% к объёму магазинов',tier:2,apply:()=>{const p=getPlayer();p.magBonus+=.5;p.weapons.forEach(w=>{w.magazine=Math.round(w.baseMag*(1+p.magBonus));w.curAmmo=Math.min(w.curAmmo,w.magazine);});}},
        {id:'loot',name:'🎁 Охотничья удача',desc:'+50% денег за убийства',tier:2,apply:()=>{getPlayer().lootMult+=.5;}},
        {id:'adr',name:'💊 Адреналин',desc:'Скорость ×1.5 при HP<30%',tier:2,apply:()=>{getPlayer().adrenaline=true;}},
        {id:'armor',name:'🛡️ Бронежилет',desc:'Входящий урон −18%',tier:2,apply:()=>{const p=getPlayer();p.armor=Math.min(.72,p.armor+.18);onArmorEnabled();}},
        {id:'instinct',name:'🦅 Охотничий инстинкт',desc:'Скорость+10%, перезарядка−10%',tier:2,apply:()=>{const p=getPlayer();p.spdBonus+=getConfig().walkSpeed*.1;p.reloadMult=Math.max(.1,p.reloadMult-.1);}}
      ],
      t3:[
        {id:'explode',name:'💣 Взрывные пули',desc:'Урон по площади 2.5м',tier:3,apply:()=>{getPlayer().explosive=true;}},
        {id:'berserk',name:'⚔️ Берсерк',desc:'Урон+40% при HP<50%',tier:3,apply:()=>{getPlayer().berserker=true;}},
        {id:'radar',name:'📡 Охотничий нюх',desc:'Видите кабанов сквозь стены',tier:3,apply:()=>{getPlayer().radar=true;onRadar();}},
        {id:'last',name:'⚡ Второй шанс',desc:'Один раз воскреснуть с 40% HP',tier:3,apply:()=>{getPlayer().lastStand=true;}},
        {id:'death',name:'☠️ Смертельный выстрел',desc:'Каждый 5й выстрел — тройной урон',tier:3,apply:()=>{getPlayer().deadlyShot=true;}},
        {id:'multi',name:'🔱 Рикошет',desc:'15% шанс тройного выстрела',tier:3,apply:()=>{const p=getPlayer();p.multiShot=Math.min(.6,p.multiShot+.15);}}
      ]
    };
  }

  function canOfferUpgrade(up,player){
    if(up.id==='adr')return !player.adrenaline;
    if(up.id==='explode')return !player.explosive;
    if(up.id==='berserk')return !player.berserker;
    if(up.id==='radar')return !player.radar;
    if(up.id==='last')return !player.lastStand;
    if(up.id==='death')return !player.deadlyShot;
    if(up.id==='armor')return player.armor<.7;
    if(up.id==='crit')return player.critChance<.65;
    if(up.id==='multi')return player.multiShot<.6;
    return true;
  }
  function upgradeCardCount(level){return Number(level)>=7?5:Number(level)>=4?4:3;}
  function advanceXpState(state,amount,options={}){
    let level=Math.max(1,Math.trunc(Number(state?.level)||1)),xp=Math.max(0,Number(state?.xp)||0),xpToNext=Math.max(1,Number(state?.xpToNext)||100),levelStreak=Math.max(0,Math.trunc(Number(state?.levelStreak)||0));
    let gained=0,shouldScheduleBoss=false,pending=Boolean(options.bossSpawnPending);
    xp+=Math.max(0,Number(amount)||0);
    while(xp>=xpToNext&&gained<12){
      xp-=xpToNext;level++;xpToNext=Math.floor(level*110);levelStreak++;gained++;
      if(options.canTriggerBoss&&levelStreak>=3&&!options.bossActive&&!pending){levelStreak=0;shouldScheduleBoss=true;pending=true;}
    }
    return {level,xp,xpToNext,levelStreak,gained,upgradeQueueDelta:gained,shouldScheduleBoss};
  }
  const SHOP_PRICES=Object.freeze({pistol:0,smg:300,shotgun:350,rifle:500,sniper:750,crossbow:650,bazooka:1100,trap:180,mine:250});
  const SHOP_AMMO=Object.freeze({pistol:35,smg:70,shotgun:65,rifle:85,sniper:100,crossbow:80,bazooka:600,trap:55,mine:80});
  // Keep reward formulas separate from the runtime's ordered commit/effects.
  function killPoints(boar,combo,scoreMult){
    const comboMult=1+Math.min(9,combo-1)*0.12;
    const base=boar.isBoss?800:(boar.variant?boar.variant.score:100);
    return Math.round(base*comboMult*scoreMult);
  }
  function killStreakPoints(combo,scoreMult){return Math.round(125*(combo/5)*scoreMult);}
  function killXpReward(boar){return boar.isBoss?500:(boar.variant?boar.variant.xp:80);}
  function killCash(boar,mult=1){return Math.round((boar.isBoss?800:(boar.variant?.score||100))*mult);}
  // Prices are derived once from the existing catalogue. Integer percentages
  // avoid floating-point rounding disagreement between world, UI and settlement.
  const SHOP_TROPHIES=Object.freeze({normal:10,runner:15,armored:20,rabid:25,boss:60});
  const SHOP_REPUTATION_CAP=25;
  function shopReputationDiscount(player){
    const points=Number.isSafeInteger(player.shopReputation)?player.shopReputation:0;
    return Math.floor(Math.max(0,Math.min(SHOP_REPUTATION_CAP,points))/5);
  }
  function shopSpecialtyDiscount(id,kind,type){
    return (id===1&&kind==='weapon'||id===2&&kind==='ammo'||id===3&&(kind==='health'||((kind==='weapon'||kind==='ammo')&&(type==='trap'||type==='mine'))))?10:0;
  }
  function shopBuyPrice(base,id,kind,type,player){
    return Math.max(1,Math.floor(base*(100-shopSpecialtyDiscount(id,kind,type))*(100-shopReputationDiscount(player))/10000));
  }
  function shopOffer(player,kind,type){
    const w=player.weapons.find(w=>w.type===type&&!w.assistanceOnly);
    if(kind==='weapon'&&Object.hasOwn(SHOP_PRICES,type)&&SHOP_PRICES[type]>0)return {price:SHOP_PRICES[type],amount:1,available:!w};
    if(kind==='ammo'&&Object.hasOwn(SHOP_AMMO,type))return {price:SHOP_AMMO[type],amount:w?Math.max(1,w.baseMag*2):0,available:!!w};
    if(kind==='health'&&type==='medkit')return {price:60,amount:30,available:player.hp<player.maxHp-.5};
    return null;
  }
  // Independent stock per outpost, replenished on active hunt time only.
  const SHOP_RESTOCK_SECONDS=180;
  function createShopStock(id){
    const stock=Object.create(null);
    for(const type of Object.keys(SHOP_PRICES))if(type!=='pistol')stock['weapon:'+type]=(id===1?3:id===2?2:1);
    for(const type of Object.keys(SHOP_AMMO))stock['ammo:'+type]=id===1?12:id===2?18:8;
    stock['health:medkit']=id===3?18:8;
    return {id,stock,capacity:{...stock},nextRestock:SHOP_RESTOCK_SECONDS};
  }
  function restockShop(state,seconds){
    if(!Number.isFinite(seconds)||seconds<state.nextRestock)return false;
    Object.assign(state.stock,state.capacity);
    state.nextRestock=(Math.floor(seconds/SHOP_RESTOCK_SECONDS)+1)*SHOP_RESTOCK_SECONDS;
    return true;
  }
  function stockOffer(player,state,kind,type,quantity=1){
    const base=shopOffer(player,kind,type);if(!base)return null;
    const rawStock=state.stock[kind+':'+type];
    const stock=Number.isSafeInteger(rawStock)&&rawStock>0?rawStock:0;
    const price=shopBuyPrice(base.price,state.id,kind,type,player);
    const reserve=player.weapons.find(w=>w.type===type&&!w.assistanceOnly)?.totalAmmo??0;
    const useful=kind==='weapon'?1:kind==='health'?Math.ceil(Math.max(0,player.maxHp-player.hp)/base.amount):
      base.amount>0&&Number.isSafeInteger(reserve)&&reserve>=0?Math.floor((Number.MAX_SAFE_INTEGER-reserve)/base.amount):0;
    const cash=Number.isSafeInteger(player.cash)&&player.cash>=0?player.cash:0;
    const max=Math.min(stock,useful,Math.max(0,Math.floor(cash/price)));
    const valid=Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=max;
    return {...base,stock,max,quantity,price,available:base.available&&valid};
  }
  // Pure, all-or-nothing plan. Ammo requires ownership before the cart.
  function shopPurchasePlan(player,state,entries,expectedShopId){
    const fail=(reason,key=null)=>({ok:false,reason,key});
    if(!state||state.id!==expectedShopId||![1,2,3].includes(expectedShopId)||!Array.isArray(entries)||!entries.length||entries.length>18)return fail("shopCartInvalid");
    if(!Number.isSafeInteger(player.cash)||player.cash<0||!Number.isFinite(player.hp)||!Number.isFinite(player.maxHp))return fail("shopCartInvalid");
    const shadow={...player},stock={...state.stock},inventory={...state,stock},seen=new Set(),lines=[];
    let total=0;
    for(const entry of entries){
      if(!entry||typeof entry.kind!=="string"||typeof entry.type!=="string"||!Number.isSafeInteger(entry.quantity)||entry.quantity<1||!Number.isSafeInteger(entry.price)||entry.price<1)return fail("shopCartInvalid");
      const {kind,type,quantity,price}=entry,key=kind+":"+type;
      if(seen.has(key))return fail("shopCartInvalid",key);seen.add(key);
      const offer=stockOffer(shadow,inventory,kind,type,quantity);
      if(!offer)return fail("shopCartInvalid",key);
      if(offer.price!==price)return fail("shopCartPriceChanged",key);
      const cost=price*quantity,amount=offer.amount*quantity;
      if(!Number.isSafeInteger(cost)||!Number.isSafeInteger(amount)||!Number.isSafeInteger(total+cost))return fail("shopCartInvalid",key);
      if(cost>shadow.cash)return fail("shopNoMoney",key);
      if(!offer.available||amount<1)return fail("shopUnavailable",key);
      shadow.cash-=cost;stock[key]-=quantity;total+=cost;
      if(kind==="health")shadow.hp=Math.min(shadow.maxHp,shadow.hp+amount);
      lines.push({kind,type,key,quantity,price,cost,amount});
    }
    return {ok:true,shopId:state.id,lines,total,cash:shadow.cash,hp:shadow.hp,stock};
  }
  // A quote observes active-time restock without committing inventory or player state.
  function shopPurchaseQuote(player,state,entries,expectedShopId,seconds){
    const inventory={...state,stock:{...state.stock}};
    restockShop(inventory,seconds);
    return {...shopPurchasePlan(player,inventory,entries,expectedShopId),nextRestock:inventory.nextRestock};
  }
  // Plan one cart edit without mutating the caller's Map.
  function shopCartAddition(player,state,cart,kind,type,quantity,price){
    if(!Number.isSafeInteger(quantity)||quantity<1)return null;
    const key=kind+':'+type,old=cart.get(key),qty=(old?.quantity||0)+quantity,offer=stockOffer(player,state,kind,type,qty);
    if(!offer?.available||offer.price!==price||(old&&old.price!==price))return null;
    return {key,line:{kind,type,quantity:qty,price}};
  }
  // One owner for cart entries and version. Runtime owns trade guards and commit.
  function createShopCart(){
    const entries=new Map();let version=0;
    return {
      get size(){return entries.size;},
      get version(){return version;},
      get:key=>entries.get(key),
      values:()=>entries.values(),
      clear(){entries.clear();version++;},
      add(player,state,kind,type,quantity,price){
        const addition=shopCartAddition(player,state,entries,kind,type,quantity,price);
        if(!addition)return false;
        entries.set(addition.key,addition.line);version++;return true;
      },
      // Preserve the line captured by the rendered callback, even after a merge.
      adjust(line,delta){line.quantity+=delta;version++;},
      remove(key){entries.delete(key);version++;},
      reprice(player,state){
        for(const line of entries.values())line.price=stockOffer(player,state,line.kind,line.type,line.quantity)?.price??line.price;
        version++;
      }
    };
  }
  function shopSaleOffer(player,kind,type,quantity=1,{equipmentBlocked=false,activeDeployables=false}={}){
    const w=player.weapons.find(w=>w.type===type&&!w.assistanceOnly);
    let price=0,amount=1,owned=0,reason=null;
    if(kind==='weapon'&&Object.hasOwn(SHOP_PRICES,type)&&SHOP_PRICES[type]>0){
      price=Math.floor(SHOP_PRICES[type]*40/100);owned=w?1:0;
    }else if(kind==='ammo'&&Object.hasOwn(SHOP_AMMO,type)){
      // The launcher includes ten rounds. Selling them and the launcher must
      // still return less than its cheapest discounted purchase price.
      price=Math.floor(SHOP_AMMO[type]*(type==='bazooka'?15:30)/100);
      amount=w&&Number.isSafeInteger(w.baseMag)&&w.baseMag>0?w.baseMag*2:0;
      owned=amount&&Number.isSafeInteger(w.totalAmmo)&&w.totalAmmo>=0?Math.floor(w.totalAmmo/amount):0;
    }else if(kind==='trophy'&&Object.hasOwn(SHOP_TROPHIES,type)){
      price=SHOP_TROPHIES[type];const n=player.trophies?.[type];owned=Number.isSafeInteger(n)&&n>=0?n:0;
    }else return null;
    if(kind!=='trophy'){
      if(equipmentBlocked)reason='shopSaleAssistance';
      else if(w?.reloading)reason='shopSaleReload';
      else if(activeDeployables)reason='shopSaleDeployables';
    }
    const cash=player.cash;
    const room=Number.isSafeInteger(cash)&&cash>=0?Math.floor((Number.MAX_SAFE_INTEGER-cash)/price):0;
    const max=reason?0:Math.min(owned,room);
    return {price,amount,owned,max,quantity,reason,available:Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=max};
  }
  // Returns fit the actual shelf capacity; excess used goods leave the local
  // inventory rather than creating new stock. Trophies are a separate sink.
  function returnShopStock(state,kind,type,quantity){
    const key=kind+':'+type,capacity=state.capacity[key],stock=state.stock[key];
    if(!Number.isSafeInteger(quantity)||quantity<1||!Number.isSafeInteger(capacity)||capacity<0||!Number.isSafeInteger(stock)||stock<0||stock>capacity)return false;
    state.stock[key]=stock+Math.min(quantity,capacity-stock);
    return true;
  }
  function awardShopTrophy(player,boar){
    if(!boar?.dead||boar.hp!==0||boar.shopTrophyAwarded)return false;
    const type=boar.isBoss?'boss':boar.variantKey;
    if(!Object.hasOwn(SHOP_TROPHIES,type))return false;
    const n=player.trophies?.[type]??0;
    if(!Number.isSafeInteger(n)||n<0||n===Number.MAX_SAFE_INTEGER)return false;
    player.trophies??=Object.create(null);player.trophies[type]=n+1;boar.shopTrophyAwarded=true;
    return true;
  }
  function addShopReputation(player,quantity){
    if(!Number.isSafeInteger(quantity)||quantity<1)return false;
    const points=Number.isSafeInteger(player.shopReputation)?Math.max(0,Math.min(SHOP_REPUTATION_CAP,player.shopReputation)):0;
    player.shopReputation=points+Math.min(quantity,SHOP_REPUTATION_CAP-points);return true;
  }
  return {shopPurchaseQuote,shopCartAddition,createShopCart,shopPurchasePlan,shopBuyPrice,shopSpecialtyDiscount,shopReputationDiscount,shopSaleOffer,returnShopStock,awardShopTrophy,addShopReputation,SHOP_TROPHIES,SHOP_REPUTATION_CAP,createShopStock,restockShop,stockOffer,SHOP_RESTOCK_SECONDS,createUpgradeCatalog,canOfferUpgrade,upgradeCardCount,advanceXpState,SHOP_PRICES,SHOP_AMMO,killPoints,killStreakPoints,killXpReward,killCash,shopOffer};
});
