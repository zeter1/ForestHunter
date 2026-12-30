import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createSeededRng}=require('../src/core/seeded-rng.js');
const {tiers,tier,create,loot,kinds,restore,boosts}=require('../src/game/stashes.js');
const G=require('../src/game/progression.js');
const {createWeapon}=require('../src/weapons/combat-rules.js');
require('../src/weapons/config.js');
const W=globalThis.ForestHunter.weapons.WDEFS;
const build=()=>({hp:100,maxHp:100,weapons:['sword','pistol'].map(k=>createWeapon(W[k])),hunt:{shells:0}});
assert.equal(Object.keys(kinds).length,15);
assert.deepEqual([.44999,.45,.74999,.75,.89999,.9,.97999,.98].map(tier),[0,1,1,2,2,3,3,4]);
assert.deepEqual([100,135,195,230].map(score=>G.killCash({variant:{score}})),[50,68,98,115]);
assert.equal(G.killCash({isBoss:true}),400);
assert.equal(G.killPoints({isBoss:true},1,1),800);
assert.equal(G.killXpReward({isBoss:true}),500);
{
  let attempts=0,allowDrop=false;
  const field=create(()=>0,kind=>++attempts===1||kind==='drop'&&!allowDrop?null:{},()=>true);
  field.start(0,false);
  assert.equal(field.list.length,7);
  for(let t=30;t<300;t+=30)field.step(t,false);
  const before=field.list.map(s=>s.id);
  assert.equal(before.length,14);
  for(const time of [300,305]){
    assert.equal(field.step(time,false),null);
    assert.deepEqual(field.list.map(s=>s.id),before);
  }
  allowDrop=true;
  const drop=field.step(310,false);
  assert.equal(drop.land,328);
  assert.deepEqual(field.list.map(s=>s.id),[...before,drop.id]);
  const blocked=create(()=>0,()=>null,()=>true);
  blocked.start(0,false);assert.equal(blocked.list.length,0);
}
const rng=createSeededRng(84);
for(let n=0;n<100;n++){
  let visible=null;
  const a=create(rng,()=>({x:1,z:1}),s=>s!==visible);
  a.start(0,n%2===0);
  assert.equal(a.list.length,7);assert.equal(a.list.some(s=>s.night),n%2===0);
  assert.ok(a.list.every(s=>s.expires>=480&&s.expires<=720));
  a.step(29,false);assert.equal(a.list.length,7);
  a.step(60,false);assert.equal(a.list.length,8);
  const x=a.list[0];assert.equal(a.open(x,60),true);
  assert.equal(a.open(x,60),false);
  a.step(62.9,false);assert.ok(a.list.includes(x));
  a.step(63,false);assert.ok(!a.list.includes(x));
  visible=a.list[0];
  const target=a.treasure(63);
  assert.ok(target.marked&&target.rank===4&&target!==visible);
  let flights=0,last=0,peak=0;
  for(let t=64;t<=1800;t++){
    const active=a.list.filter(s=>s.expires>t&&s.opened==null);
    const drop=a.step(t,false);
    assert.ok(active.every(s=>a.list.includes(s)),'removed before expiry at '+t);
    if(drop){
      assert.ok(t-last>=300&&t-last<=600);
      assert.ok(drop.rank>=3&&drop.kind==='drop');
      assert.equal(a.open(drop,t+17.9),false);
      last=t;flights++;
    }
    assert.ok(a.list.length<=15&&a.list.includes(visible));
    peak=Math.max(peak,a.list.length);
  }
  assert.ok(flights>=3);
  assert.equal(peak,15);
}
const categories=new Set(),guns=new Set(),modules=new Set();
for(const kind of Object.keys(kinds))for(let i=0;i<1000;i++){
  const p=build(),rank=i%5;
  p.weapons.push({...createWeapon(W.rifle),assistanceOnly:true});
  if(i%2)p.hp=18;
  p.hunt.shells=i%19;
  const awards=loot({kind,rank,night:i%2===0},p,G.GEAR,rng);
  assert.ok(awards.length>=tiers[rank][3]&&awards.length<=tiers[rank][4]);
  const ids=new Set(['sword','pistol']),parts=new Set();
  for(const {type,id,n} of awards){
    categories.add(type);
    if(type==='weapon'){assert.ok(!ids.has(id));ids.add(id);guns.add(id);}
    if(type==='ammo'&&id)assert.ok(ids.has(id));
    if(type==='heal')assert.ok(p.hp<100&&n>0&&n<=30);
    if(type==='module'){
      assert.ok(!parts.has(id)&&ids.has(G.GEAR[id].weapon));
      parts.add(id);modules.add(id);
    }
    if(type==='shells'){p.hunt.shells+=n;assert.ok(p.hunt.shells<=18);}
    if(type==='xp')assert.ok(n>=50&&n<=300);
  }
}
assert.deepEqual(categories,new Set(['weapon','module','ammo','cash','xp','token','heal','shells','vitality','map',...Object.keys(boosts)]));
assert.equal(guns.size,8);assert.ok(modules.has('lynx-pistol'));
const p=build(),gun=p.weapons[1],shop=G.createShopStock(1);
const key='lynx-pistol';
assert.equal(G.shopOffer(p,'gear',key),null);
assert.equal(shop.stock['gear:'+key],undefined);
G.applyGear(p,'brake-pistol',W);
assert.equal(G.unlockModule(p,key),true);
assert.equal(G.unlockModule(p,key),false);
assert.equal(G.unlockModule(p,'thermal-sniper'),false);
assert.equal(gun.barrel,'brake');
assert.equal(G.stockOffer(p,shop,'gear',key).available,false);
assert.ok(G.changeGear(p,key,W));
assert.deepEqual([gun.spread,gun.recoilScale],[W.pistol.spread*.6,.55]);
assert.ok(G.changeGear(p,key,W,true));assert.equal(gun.spread,W.pistol.spread);
for(const hz of [10,30,60,144]){
  const player=build();player.hp=12;
  for(let i=1;i<=31*hz;i++)restore(player,30,i/hz,1/hz);
  assert.ok(Math.abs(player.hp-72)<1e-8);
}
console.log('Stashes PASS · 100 hunts × 1800 steps, 15000 packs, '+categories.size+' reward categories, 8 weapons, free refit and payouts');
