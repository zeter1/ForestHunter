import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const G=require('../src/game/progression.js');
const rules=require('../src/game/workshop.js');
const {createWeapon,advanceDeployableState}=require('../src/weapons/combat-rules.js');
const locale=require('../src/ui/game-locale.js');
require('../src/weapons/config.js');
const W=globalThis.ForestHunter.weapons.WDEFS;
const build=()=>({weapons:Object.values(W).map(createWeapon),cash:100000,hp:100,maxHp:100,hunt:{}});
const player=build(),stock=G.createShopStock(1);
const parts=Object.entries(G.GEAR).filter(([,g])=>g.weapon&&!g.stashOnly);
const newParts=parts.slice(33);
assert.equal(parts.length,74);
assert.equal(newParts.length,41);
assert.equal(new Set(newParts.map(([,g])=>g.mode)).size,41);
for(const type of Object.keys(W))assert.equal(newParts.filter(([,g])=>g.weapon===type).length,type==='sword'?5:4);
assert.equal(new Set(parts.map(([,g])=>g.rarity)).size,5);
const quote=(...ids)=>G.shopPurchasePlan(player,stock,ids.map(type=>({type,kind:'gear',quantity:1,price:G.GEAR[type].price})),1);
const upgrades=parts.filter(([,g])=>g.weapon==='sword').map(([id])=>id);
assert.equal(upgrades.length,5);assert.ok(quote(...upgrades).ok);
assert.equal(G.shopOffer(player,'ammo','sword'),null);
assert.equal(G.shopOffer(player,'weapon','sword'),null);
assert.equal(G.shopSaleOffer(player,'weapon','sword'),null);
const blade=player.weapons.find(w=>w.melee);
const {swordStrike,weaponFireGate}=require('../src/weapons/combat-rules.js');
assert.equal(weaponFireGate(blade,{shootOnce:true,now:1000,unlimitedAmmo:true}),'blocked');
assert.deepEqual([swordStrike(blade).damage,swordStrike(blade,true).damage],[120,220]);
assert.ok(!quote('bleed-rifle','ap-rifle').ok);
assert.ok(!quote('cluster-bazooka','burst-bazooka').ok);
assert.ok(quote('pierce-sniper','thermal-sniper','rangefinder-sniper','focus-sniper').ok);
for(const [id,g] of parts){
  assert.ok(quote(id).ok,id);
  const w=player.weapons.find(w=>w.type===g.weapon);
  const before=w.curAmmo+w.totalAmmo;
  assert.equal(G.changeGear(player,id,W),false);
  G.applyGear(player,id,W);
  assert.equal(w[g.slot],g.mode);
  assert.ok(!quote(id).ok,id);
  assert.equal(w.curAmmo+w.totalAmmo,before,id);
  if(newParts.some(([key])=>key===id)){
    for(const lang of ['ru','en'])for(const key of ['','.note','.stat'])assert.ok(locale.format('gear.'+g.mode+key,{},lang),id);
  }
}
const quick=swordStrike(blade),heavy=swordStrike(blade,true);
assert.deepEqual([quick.damage,heavy.damage,quick.bleed,heavy.targets],[192,352,true,2]);
assert.deepEqual([quick.duration,heavy.duration],[.5,1]);
assert.ok(G.changeGear(player,'alphaFang-sword',W,true));
assert.equal(swordStrike(blade,true).damage,275);
assert.ok(G.changeGear(player,'alphaFang-sword',W));
player.cash=0;
for(const [id,g] of parts){
  const w=player.weapons.find(w=>w.type===g.weapon);
  stock.stock['gear:'+id]=0;
  if(G.gearInstalled(w,g))assert.ok(G.changeGear(player,id,W,true));
  w.reloading=true;assert.ok(!G.changeGear(player,id,W));w.reloading=false;
  assert.ok(G.changeGear(player,id,W),id);
  assert.equal(w[g.slot],g.mode);
  assert.equal(player.cash,0);assert.equal(stock.stock['gear:'+id],0);
}
const smg=player.weapons.find(w=>w.type==='smg');
smg.curAmmo=75;smg.totalAmmo=25;
assert.ok(G.changeGear(player,'fast-smg',W));
assert.deepEqual([smg.magazine,smg.curAmmo,smg.totalAmmo],[30,30,70]);
assert.ok(G.changeGear(player,'drum-smg',W));
assert.deepEqual([smg.magazine,smg.curAmmo,smg.totalAmmo],[75,30,70]);
player.weapons.splice(player.weapons.indexOf(smg),1);
assert.ok(!G.changeGear(player,'drum-smg',W));
player.weapons.push(createWeapon(W.smg));assert.ok(G.changeGear(player,'drum-smg',W));
assert.ok(!G.changeGear(build(),'drum-smg',W));
for(const [trigger,n] of [['twin',1],['three',2]]){
  assert.equal(rules.shot({trigger,curAmmo:1},{},0,false).repeat,0);
  assert.equal(rules.shot({trigger,curAmmo:0},{},0,true).repeat,n);
  for(const aiming of [false,true]){
    const w={trigger,curAmmo:6},P={weapons:[w],curWeapon:0,aiming};
    const burst=rules.create({P});
    let hits=0;
    burst.queue(w,rules.shot(w,{},0,false).repeat);
    burst.follow(()=>false); // Still inside the fire interval.
    P.aiming=!aiming;
    for(let i=0;i<4;i++)burst.follow(()=>{hits++;return true;});
    assert.equal(hits,n);
    burst.queue(w,n);
    w.reloading=true;burst.follow(()=>assert.fail('Shot during reload'));
    w.reloading=false;burst.follow(()=>assert.fail('Burst resumed after reload'));
  }
}
const mods=rules.create({P:player,remove:d=>d.removed=true});
for(const paid of [true,false]){
  const trap={type:'trap',paid,uses:3,age:1,armTime:.4};
  for(let i=1;i<=3;i++){
    trap.caughtBoar={trappedBy:trap};trap.triggered=true;mods.release(trap);
    if(i===3){assert.ok(trap.removed);break;}
    let state;
    for(let n=0;n<100;n++){
      state=advanceDeployableState(trap,.02,105,true);
      trap.age=state.age;
    }
    assert.ok(state.armed);
  }
}
const scope=player.weapons.findIndex(w=>w.type==='sniper');
player.curWeapon=scope;player.aiming=true;
assert.ok(mods.secondary());assert.equal(mods.time(.1,false),.1);assert.equal(mods.slow.left,3);
assert.ok(Math.abs(mods.time(.1,true)-.032)<1e-8);
mods.time(2.9,true);assert.ok(!mods.secondary());
mods.time(20,true);assert.ok(mods.secondary());
// A frame straddling expiry must not lose or add a full frame of damage.
for(const hz of [17,30,60,144]){
  let t=0;
  const b={hp:1000,mesh:{position:{}},takeDmg(dmg){this.hp-=dmg;}};
  const world=rules.create({P:player,now:()=>t,animals:()=>[b],view:{burn(){},poison(){}}});
  rules.hit(b,{hot:true,payload:'poison'},0);
  for(let i=1;i<=9*hz;i++){t=i/hz;world.tick(1/hz);}
  assert.ok(Math.abs(b.hp-(1000-24*4-35*8))<1e-6,'damage at '+hz+' fps');
}
console.log('Workshop PASS: 74 parts, 41 unique modes, RU/EN, carts, refits, ammo, resale, traps, slow time');
