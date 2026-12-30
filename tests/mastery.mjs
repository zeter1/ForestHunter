import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../src/game/mastery.js');
const shop=require('../src/game/progression.js');
const {rollBoarStats}=require('../src/ai/boar-brain.js');
require('../src/weapons/config.js');
const weapons=globalThis.ForestHunter.weapons.WDEFS;
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' vs '+expected);
const make=(...ids)=>{
  const s=m.create();
  for(const id of ids)assert.ok(m.learn(s,id,2),id);
  return s;
};
const upgrade=(s,id)=>{s.crowns++;assert.ok(m.learn(s,id,5,true));};
const victim=()=>({hp:500,maxHp:500,variantKey:'normal'});
const player={weapons:Object.values(weapons),curWeapon:2,hp:100,maxHp:100};
assert.deepEqual(m.levelOptions(m.create(),player,{}),['burst','wrap','lure']);
{
  const path=make('lure');
  const second=m.levelOptions(path,player,{});
  assert.deepEqual(second,['feed','dodge','herd']);
  assert.deepEqual(m.levelOptions(path,player,{},second),['bounce','rush','trail']);
  m.learn(path,'dodge',3);
  assert.deepEqual(m.levelOptions(path,player,{}),['mark','guard','echo']);
}
let seed=106;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
let deals=0;
for(let mask=0;mask<64;mask++){
  const p={...player,weapons:mask&8?[weapons.pistol]:player.weapons,curWeapon:mask&8?0:2,hp:mask&16?55:100};
  const prefs={unlimitedArsenal:!!(mask&1),invulnerable:!!(mask&2),stopBoars:!!(mask&4)};
  const s=m.create();s.shells=mask&32?18:0;
  for(let level=2;level<=101;level++){
    const choices=m.levelOptions(s,p,prefs,[],random),fresh=m.levelOptions(s,p,prefs,choices,random);
    assert.equal(new Set(choices).size,3);
    assert.equal(choices.length,3);
    assert.ok(!fresh.some(id=>choices.includes(id)));
    for(const id of [...choices,...fresh]){
      assert.ok(!s.owned[id]&&m.active(id,p,prefs));
      if(prefs.unlimitedArsenal)assert.ok(!['supply','feed'].includes(id));
      if(prefs.invulnerable)assert.ok(!['care','wrap','rush','guard','respite'].includes(id));
      if(s.shells===18)assert.notEqual(id,'cache');
    }
    const selected=(fresh.length===3&&random()<.5?fresh:choices)[Math.floor(random()*3)];
    if(!m.bonuses.includes(selected))assert.ok(m.learn(s,selected,level));
    if(level%4===0){
      s.crowns++;
      const options=m.evolutionOptions(s,p,prefs);
      assert.ok(options.length<=3);
      if(options.length)assert.ok(m.learn(s,options[0],level,true));
    }
    deals++;
  }
  assert.ok(s.history.length<=36);
}
{
  const s=make('lure','dodge','mark');
  assert.deepEqual(m.evolutionOptions(s,player,{}),[]);
  s.crowns++;
  assert.deepEqual(m.evolutionOptions(s,player,{}),['lure','dodge','mark']);
  assert.ok(m.learn(s,'dodge',5,true));
  assert.equal(s.crowns,0);
  assert.ok(!m.learn(s,'lure',5,true)&&!m.learn(s,'dodge',5));
  assert.equal(m.contractReward(s,{id:'kills',target:6},2),null);assert.equal(s.swap,true);
  for(const reward of ['bigGame','tempo',undefined])assert.equal(m.contractReward(s,{id:'elite',target:3},5),reward);
  assert.equal(s.history.length,6);assert.equal(s.swap,true);
  const target=victim(),v={id:1};
  m.evade(s,11);
  m.beginShot(s,v,'shotgun',13.99);
  assert.equal(m.hit(s,target,'shotgun',v,true,100,14,1),150);
  for(let i=1;i<8;i++)assert.equal(m.hit(s,target,'shotgun',v,false,100,14,1),150);
  assert.equal(s.stats.dodge.uses,1);
  const next={id:2};m.beginShot(s,next,'shotgun',14);
  assert.equal(m.hit(s,target,'shotgun',next,false,100,14,1),125);
  assert.equal(m.hit(s,target,'shotgun',next,false,100,18,1),100);
  assert.equal(m.create().swap,false);
}
{
  const s=make('guard','rush','wrap');
  upgrade(s,'guard');upgrade(s,'rush');
  const p={hp:100,maxHp:100};
  const hurt=(amount,t,animal=true)=>{const wound=m.wound(s,p,amount,animal,t);p.hp=wound.after;return wound;};
  assert.ok(!hurt(10,0,false).anchored);
  assert.ok(hurt(40,1).anchored);assert.equal(p.hp,70);assert.equal(s.walkEnd,3);
  assert.ok(!hurt(40,4).guarded);assert.equal(p.hp,30);assert.equal(s.rushEnd,8);
  const v={};m.beginShot(s,v,'pistol',5);
  assert.equal(m.hit(s,victim(),'pistol',v,false,100,5,1),135);
  m.recover(s,p,8.9);assert.equal(p.hp,30);
  m.recover(s,p,9);m.recover(s,p,10);assert.equal(p.hp,50);
  assert.equal(s.stats.wrap.healed,20);assert.equal(s.stats.guard.prevented,20);
  assert.ok(hurt(40,13).anchored);assert.equal(s.rushEnd,8);
  hurt(2,34);assert.equal(s.rushEnd,8,'Must cross the threshold again');
}
{
  const s=make('burst','short','pistol','feed','stop','steady'),b=victim();
  const shot=(id,type,now,head=false,target=b)=>{
    const v={id};m.beginShot(s,v,type,now);return m.hit(s,target,type,v,head,100,now,26);
  };
  assert.deepEqual([1,2,3,5,6,7,8].map(i=>shot(i,'smg',i)),[100,100,100,100,100,100,160]);
  assert.deepEqual([9,10,11,12].map(i=>shot(i,'smg',i,false,i===10?victim():b)),[100,100,100,100]);
  assert.deepEqual([13,14,15,16].map(i=>shot(i,'rifle',i*.2)),[100,100,170,100]);
  assert.deepEqual([17,18,19].map(i=>shot(i,'rifle',3+i*.2)),[100,100,170]);
  shot(20,'pistol',9,true);assert.equal(shot(21,'pistol',10),175);assert.equal(shot(22,'pistol',10.1),100);
  s.focus=b;s.focusAt=12;
  assert.equal(shot(23,'sniper',12.9),100);assert.equal(shot(24,'sniper',13),145);
  const w={type:'smg',magazine:30,curAmmo:25,totalAmmo:10};
  m.refill(s,w,false,9);assert.deepEqual([w.curAmmo,w.totalAmmo],[30,5]);
  w.curAmmo=0;m.refill(s,w,true,10);assert.equal(w.curAmmo,0);
  Object.assign(w,{reloading:true,emptyReload:true,reloadLeft:1.9,reloadDuration:2.2});
  m.refill(s,w,false,11);assert.deepEqual([w.curAmmo,w.totalAmmo,w.reloading,w.reloadLeft],[5,0,false,0]);
  Object.assign(w,{reloading:true,emptyReload:false,totalAmmo:10});
  m.refill(s,w,false,12);assert.equal(w.reloading,true,'Keep a manual partial reload');
  const v={id:25};s.shells=2;m.beginShot(s,v,'shotgun',20);
  for(let i=0;i<8;i++)m.hit(s,b,'shotgun',v,false,10,20,1);
  assert.equal(b.noCharge,22);assert.equal(s.shells,1);assert.equal(s.stats.stop.uses,1);
  m.beginShot(s,{},'crossbow',21);assert.equal(s.shells,1);
}
{
  const w={type:'smg',curAmmo:30,totalAmmo:75,magazine:30,baseMag:30};
  const p={...player,weapons:[w],cash:1500,hunt:make(),shopReputation:0};
  const stock=shop.createShopStock(1);
  const offer=type=>shop.stockOffer(p,stock,'gear',type);
  const line=type=>({kind:'gear',quantity:1,price:offer(type).price,type});
  const quote=(...lines)=>shop.shopPurchasePlan(p,stock,lines,1);
  assert.equal(offer('fast-rifle').available,false);
  assert.equal(quote(line('large-smg'),line('fast-smg')).ok,false);
  assert.equal(quote({...line('shells'),quantity:2}).ok,false);
  assert.equal(quote({...line('vest'),price:1}).ok,false);
  assert.equal(quote(line('vest'),line('large-smg'),line('shells')).ok,true);
  assert.equal(p.cash,1500);assert.equal(p.hunt.shells,0);
  shop.applyGear(p,'vest',weapons);assert.equal(offer('vest').available,false);
  assert.deepEqual([p.maxHp,p.hp],[125,125]);
  shop.applyGear(p,'large-smg',weapons);
  assert.deepEqual([w.magazine,w.reload,w.curAmmo],[45,2.5,30]);
  w.curAmmo=45;w.totalAmmo=60;
  shop.applyGear(p,'fast-smg',weapons);
  assert.deepEqual([w.magazine,w.reload,w.curAmmo,w.totalAmmo],[30,1.8,30,75]);
  assert.equal(offer('fast-smg').available,false);
  w.reloading=true;assert.equal(offer('large-smg').available,false);
  for(let i=0;i<3;i++)shop.applyGear(p,'shells',weapons);
  assert.equal(offer('shells').available,false);
}
{
  const catalog=Object.entries(shop.GEAR).filter(([,g])=>!g.stashOnly);
  assert.equal(catalog.length,77);
  const p={...player,weapons:player.weapons.map(w=>({...w,curAmmo:w.mag,totalAmmo:w.ammo})),cash:25000,hunt:make(),shopReputation:0};
  const stock=shop.createShopStock(1),offer=type=>shop.stockOffer(p,stock,'gear',type);
  const plan=(...types)=>shop.shopPurchasePlan(p,stock,types.map(type=>({kind:'gear',quantity:1,price:offer(type).price,type})),1);
  assert.equal(plan('brake-pistol','precision-pistol').ok,false);
  assert.equal(plan('rapid-pistol','power-pistol').ok,false);
  assert.equal(plan('power-pistol','large-pistol','brake-pistol','precision-rifle','gps').ok,true);
  assert.equal(offer('gps').price,200);
  for(const [type,gear] of catalog.slice(0,36)){
    assert.ok(plan(type).ok,type);
    shop.applyGear(p,type,weapons);
    if(type!=='shells')assert.equal(offer(type).available,false,type);
    if(gear.weapon)assert.equal(p.weapons.find(w=>w.type===gear.weapon)[gear.slot],gear.mode);
  }
  assert.equal(p.hunt.gps,true);
  const byType=type=>p.weapons.find(w=>w.type===type);
  const smg=byType('smg');
  assert.deepEqual([smg.dmg,smg.rof,smg.spread,smg.recoilScale,smg.magazine],[28,11*.9,weapons.smg.spread,.55,45]);
  shop.applyGear(p,'precision-smg',weapons);
  shop.applyGear(p,'rapid-smg',weapons);
  assert.deepEqual([smg.dmg,smg.rof,smg.spread,smg.recoilScale,smg.magazine],[22,11*1.2,weapons.smg.spread*.6,1,45]);
  shop.applyGear(p,'choke-shotgun',weapons);
  assert.deepEqual([byType('shotgun').spread,byType('shotgun').recoilScale,byType('shotgun').pellets],[weapons.shotgun.spread*.55,1,10]);
  assert.deepEqual([byType('crossbow').boltSpeed,byType('crossbow').reload,byType('bazooka').blastRadius,
    byType('mine').armTime,byType('trap').lifetime],[140,2.1,9,.55,210]);
}
const shots=(level,skill)=>{
  const b=rollBoarStats(false,null,1+.16*(level-1),{enemyHp:1,enemySpeed:1,enemyDmg:1},random);
  b.variantKey='normal';
  const s=skill?make('burst'):make(),base=weapons.smg.dmg*m.multiplier(level);
  let i=0;
  while(b.hp>0&&i<200)b.hp-=m.hit(s,b,'smg',{id:++i},false,base,i*.09,20);
  return i;
};
const table=[1,2,4,8,12,20,50].map(level=>[level,shots(level,false),shots(level,true)]);
assert.deepEqual(table[1],[2,16,14]);assert.deepEqual(table[2],[4,17,15]);
for(const [level,base,boost] of table){close(m.multiplier(level),1+(level-1)*.12);assert.ok(boost<base&&boost>=base*.8&&base<=20);}
console.log('Mastery PASS',deals,'deals. Level / Bizon body hits / with Controlled fire',JSON.stringify(table));
