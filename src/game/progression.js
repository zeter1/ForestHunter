(function attachForestProgression(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestProgression(){
  'use strict';

  // Workshop equipment uses the same stock, quote and settlement as the physical shelves.
  // Per shell, before player bonuses and critical hits. Flame damage excludes burn ticks.
  function shotgunLoad(w){
    if(w.action==='slug')return {mode:'slug',count:1,damage:210};
    if(w.action==='flame')return {mode:'flame',count:0,damage:w.dmg*5};
    return {mode:w.action==='buck'?'buck':'shot',count:w.pellets??8,damage:w.dmg};
  }
  const MAGAZINES=['pistol','smg','shotgun','rifle','sniper'];
  // A slot is local to one owned item. Alternatives in that slot replace one another.
  const modules=[
    ['fast','module',220,MAGAZINES,'reload'],['large','module',280,MAGAZINES,'mag'],
    ['precision','barrel',240,['pistol','smg','rifle','sniper']],
    ['choke','barrel',240,['shotgun']],['brake','barrel',260,MAGAZINES],
    ['rapid','action',320,['pistol','smg','rifle']],
    ['power','action',360,['pistol','smg','rifle','sniper']],
    ['buck','action',350,['shotgun']],['string','action',300,['crossbow']],
    ['winch','module',280,['crossbow']],['burst','payload',480,['bazooka']],
    ['fuse','payload',260,['mine']],['spring','action',190,['trap']],
    ['muffler','barrel',300,['pistol']],
    ['laser','sight',250,['pistol']],
    ['last','perk',450,['pistol']],
    ['twin','trigger',500,['pistol']],
    ['spin','trigger',450,['smg']],
    ['incendiary','ammoMod',650,['smg']],
    ['drum','module',600,['smg']],
    ['rain','perk',700,['smg']],
    ['volley2','trigger',550,['shotgun']],
    ['shock','perk',500,['shotgun']],
    ['slug','action',450,['shotgun']],
    ['flame','action',800,['shotgun']],
    ['ap','ammoMod',500,['rifle']],
    ['grenade','accessory',950,['rifle']],
    ['three','trigger',350,['rifle']],
    ['bleed','ammoMod',600,['rifle']],
    ['thermal','sight',850,['sniper']],
    ['rangefinder','accessory',400,['sniper']],
    ['pierce','ammoMod',750,['sniper']],
    ['focus','perk',1000,['sniper']],
    ['poison','ammoMod',400,['crossbow']],
    ['reclaim','accessory',350,['crossbow']],
    ['tether','ammoMod',550,['crossbow']],
    ['fan','trigger',700,['crossbow']],
    ['homing','guidance',1200,['bazooka']],
    ['cluster','payload',1400,['bazooka']],
    ['napalm','payload',1000,['bazooka']],
    ['guided','guidance',900,['bazooka']],
    ['remote','sensor',350,['mine']],
    ['smart','sensor',450,['mine']],
    ['jumpMine','charge',550,['mine']],
    ['chain','link',650,['mine']],
    ['bait','lureMod',250,['trap']],
    ['teeth','jaws',300,['trap']],
    ['reuse','frame',500,['trap']],
    ['beacon','tracking',200,['trap']],
    ['diamond','edge',350,['sword']],
    ['lightGrip','grip',300,['sword']],
    ['bloodEdge','groove',500,['sword']],
    ['cleave','arc',650,['sword']],
    ['alphaFang','trophy',1100,['sword']]
  ];
  const rarity=price=>price>=1000?4:price>=750?3:price>=500?2:price>=300?1:0;
  const GEAR=Object.freeze(Object.fromEntries([
    ['gps',{price:200,amount:1}],['vest',{price:440,amount:25}],['shells',{price:210,amount:6}],
    ...modules.flatMap(([mode,slot,price,weapons,icon=mode])=>weapons.map(weapon=>
      [mode+'-'+weapon,{weapon,mode,slot,price,icon,amount:1,rarity:rarity(price)}])),
    ['lynx-pistol',{weapon:'pistol',mode:'lynx',slot:'barrel',price:0,icon:'lynx',amount:1,rarity:4,stashOnly:true}]
  ]));
  function gearInstalled(gun,gear){return gun?.[gear.slot]===gear.mode;}
  function moduleStats(base,mode){
    switch(mode){
      case 'precision':return {spread:base.spread*.6,recoilScale:1};
      case 'lynx':return {spread:base.spread*.6,recoilScale:.55};
      case 'choke':return {spread:base.spread*.55,recoilScale:1};
      case 'brake':return {spread:base.spread,recoilScale:.55};
      case 'rapid':case 'power':return {
        rof:base.rof*(mode==='rapid'?1.2:.9),dmg:mode==='rapid'?base.dmg:Math.round(base.dmg*1.25)
      };
      case 'buck':return {pellets:10};
      case 'string':return {boltSpeed:140};
      case 'winch':return {reload:2.1};
      case 'burst':return {blastRadius:9};
      case 'fuse':return {armTime:.55};
      case 'spring':return {lifetime:210};
      case 'fast':case 'large':return magazineStats(base,mode);
      case 'drum':return {magazine:75,reload:base.reload};
      default:return {};
    }
  }
  function magazineStats(base,mode){
    return {magazine:mode==='large'?Math.round(base.mag*1.5):base.mag,
      reload:Math.round(base.reload*(mode==='fast'?.82:mode==='large'?1.14:1)*10)/10};
  }
  // Restore only the part that is being changed. A spare module never creates ammo.
  function fitGear(weapon,gear,base,remove=false){
    const defaults={
      module:base.type==='crossbow'?{reload:base.reload}:magazineStats(base,null),
      barrel:{spread:base.spread,recoilScale:1},
      action:{rof:base.rof,dmg:base.dmg,...(base.type==='shotgun'?{pellets:8}:{}),...(base.type==='crossbow'?{boltSpeed:95}:{})},
      payload:base.type==='mine'?{armTime:1.05}:{blastRadius:base.blastRadius}
    };
    const stats={...defaults[gear.slot],...(!remove&&moduleStats(base,gear.mode))};
    if(gear.slot==='action'&&base.type==='trap')delete weapon.lifetime;
    if(stats.magazine){
      const excess=Math.max(0,weapon.curAmmo-stats.magazine);
      weapon.curAmmo-=excess;weapon.totalAmmo+=excess;
    }
    Object.assign(weapon,stats);
    if(remove)delete weapon[gear.slot];
    else weapon[gear.slot]=gear.mode;
    if(gear.slot==='trigger')weapon.spinCount=0;
    if(gear.mode==='rain')weapon.rainUntil=0;
  }
  function changeGear(player,type,defs,remove=false){
    const gear=GEAR[type];
    if(!gear?.weapon||!player.hunt?.workshop?.has(type))return false;
    const w=player.weapons.find(w=>w.type===gear.weapon&&!w.assistanceOnly);
    if(!w||w.reloading||w.visualReloadLeft||gearInstalled(w,gear)!==remove)return false;
    fitGear(w,gear,defs[gear.weapon],remove);
    return true;
  }
  function unlockModule(player,type){
    const gear=GEAR[type];
    if(!gear?.weapon||player.hunt.workshop?.has(type)||
      !player.weapons.some(w=>w.type===gear.weapon&&!w.assistanceOnly))return false;
    (player.hunt.workshop??=new Set()).add(type);
    if(gear.mode==='grenade')player.hunt.grenades??=3;
    return true;
  }
  function applyGear(player,type,defs){
    const gear=GEAR[type];
    if(type==='gps')player.hunt.gps=true;
    else if(type==='vest'){
      player.hunt.vest=true;player.maxHp+=gear.amount;player.hp+=gear.amount;
    }else if(type==='shells')player.hunt.shells+=gear.amount;
    else{
      const weapon=player.weapons.find(w=>w.type===gear.weapon&&!w.assistanceOnly);
      unlockModule(player,type);
      fitGear(weapon,gear,defs[gear.weapon]);
    }
  }
  function advanceXpState(state,amount){
    let level=Math.max(1,Math.trunc(Number(state?.level)||1)),xp=Math.max(0,Number(state?.xp)||0),xpToNext=Math.max(1,Number(state?.xpToNext)||100);
    let gained=0,bossesEarned=0;
    xp+=Math.max(0,Number(amount)||0);
    while(xp>=xpToNext&&gained<12){
      xp-=xpToNext;level++;xpToNext=Math.floor(level*110);gained++;
      if(level%10===0)bossesEarned++;
    }
    return {level,xp,xpToNext,gained,upgradeQueueDelta:gained,bossesEarned};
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
  function killXpReward(boar){return boar.isBoss?500:(boar.variant?boar.variant.xp:28);}
  function killCash(boar,mult=1){return Math.round((boar.isBoss?800:(boar.variant?.score||100))*.5*mult);}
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
    if(kind==='gear'&&player.hunt&&Object.hasOwn(GEAR,type)){
      const gear=GEAR[type];
      if(gear.stashOnly&&!player.hunt.workshop?.has(type))return null;
      const gun=gear.weapon&&player.weapons.find(v=>v.type===gear.weapon&&!v.assistanceOnly);
      const available=type==='gps'?!player.hunt.gps:type==='vest'?!player.hunt.vest:type==='shells'?player.hunt.shells<=12:
        !!gun&&!player.hunt.workshop?.has(type)&&!gearInstalled(gun,gear)&&!gun.reloading&&!gun.visualReloadLeft;
      return {...gear,available,unlocked:!!gear.weapon&&!!player.hunt.workshop?.has(type)};
    }
    return null;
  }
  // Independent stock per outpost, replenished on active hunt time only.
  const SHOP_RESTOCK_SECONDS=180;
  function createShopStock(id){
    const stock=Object.create(null);
    for(const type of Object.keys(SHOP_PRICES))if(type!=='pistol')stock['weapon:'+type]=(id===1?3:id===2?2:1);
    for(const type of Object.keys(SHOP_AMMO))stock['ammo:'+type]=id===1?12:id===2?18:8;
    stock['health:medkit']=id===3?18:8;
    for(const type of Object.keys(GEAR))if(!GEAR[type].stashOnly)stock['gear:'+type]=type==='shells'?4:GEAR[type].weapon?2:1;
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
    const useful=kind==='weapon'||kind==='gear'?1:kind==='health'?Math.ceil(Math.max(0,player.maxHp-player.hp)/base.amount):
      base.amount>0&&Number.isSafeInteger(reserve)&&reserve>=0?Math.floor((Number.MAX_SAFE_INTEGER-reserve)/base.amount):0;
    const cash=Number.isSafeInteger(player.cash)&&player.cash>=0?player.cash:0;
    const max=base.stashOnly?0:Math.min(stock,useful,Math.max(0,Math.floor(cash/price)));
    const valid=Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=max;
    return {...base,stock,max,quantity,price,available:base.available&&valid};
  }
  // Pure, all-or-nothing plan. Ammo requires ownership before the cart.
  function shopPurchasePlan(player,state,entries,expectedShopId){
    const fail=(reason,key=null)=>({ok:false,reason,key});
    if(!state||state.id!==expectedShopId||![1,2,3].includes(expectedShopId)||!Array.isArray(entries)||!entries.length||entries.length>18+Object.keys(GEAR).length)return fail("shopCartInvalid");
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
      if(kind==='gear'&&offer.weapon){
        const slot=offer.slot+':'+offer.weapon;
        if(seen.has(slot))return fail("shopCartInvalid",key);
        seen.add(slot);
      }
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
    if(kind==='gear'&&offer.weapon){
      for(const row of cart.values()){
        const other=row.kind==='gear'&&GEAR[row.type];
        if(other?.weapon===offer.weapon&&other.slot===offer.slot)return null;
      }
    }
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
  return {shotgunLoad,shopPurchaseQuote,shopCartAddition,createShopCart,shopPurchasePlan,shopBuyPrice,shopSpecialtyDiscount,shopReputationDiscount,shopSaleOffer,returnShopStock,awardShopTrophy,addShopReputation,SHOP_TROPHIES,SHOP_REPUTATION_CAP,createShopStock,restockShop,stockOffer,SHOP_RESTOCK_SECONDS,GEAR,magazineStats,moduleStats,gearInstalled,changeGear,applyGear,unlockModule,advanceXpState,SHOP_PRICES,SHOP_AMMO,killPoints,killStreakPoints,killXpReward,killCash,shopOffer};
});
