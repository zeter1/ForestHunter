import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const rules=require('../src/ai/shop-guards.js');
require('../src/weapons/config.js');
const {WDEFS}=globalThis.ForestHunter.weapons;
const {createSeededRng}=require('../src/core/seeded-rng.js');

assert.deepEqual(rules.posts.map(p=>p.type),['rifle','smg','smg','rifle','rifle']);
assert.equal(rules.posts[0].price,0);
assert.equal(rules.hireQuote(0,0,0,0),null);
let cash=3500;
for(const [i,price] of [500,750,1000,1250].entries()){
  const n=i+1;
  const quote=rules.hireQuote(n,cash,n,price);
  assert.equal(quote.post.type,n<=2?'smg':'rifle');
  assert.equal(quote.balance,cash-price);
  assert.equal(rules.hireQuote(n,price-1,n,price),null);
  assert.equal(rules.hireQuote(n,cash,n,price-1),null);
  assert.equal(rules.hireQuote(n+1,cash,n,price),null);
  cash=quote.balance;
}
assert.equal(cash,0);
assert.equal(rules.hireQuote(5,99999,5,1500),null);
assert.equal(rules.guardCredit(65,330),false);
assert.equal(rules.guardCredit(66,330),true);
assert.ok(rules.priority(9,true,true,false,5,false)<rules.priority(5,false,true,false,0,true));
assert.ok(rules.priority(160,false,true,false,1,false)>rules.priority(250,false,true,false,0,false));
for(const index of [1,0]){
  const post=rules.posts[index],w=WDEFS[post.type];
  assert.equal(Math.ceil(330/post.damage),index===1?4:2);
  const counts=[];
  for(const fps of [10,30,60,144]){
    const rnd=createSeededRng(615),gun=rules.startGun(w),dt=1/fps;
    let empty=false,t=0,last=0;
    for(let i=0;i<fps*25;i++){
      t+=dt;
      rules.tickGun(gun,w,dt);
      if(!rules.fire(gun,post,w,rnd))continue;
      if(empty){assert.ok(t-last>=w.reload-1e-8);empty=false;}
      if(gun.ammo===0){assert.equal(gun.reload,w.reload);last=t;empty=true;}
      assert.ok(gun.ammo>=0&&gun.ammo<w.mag);
    }
    counts.push(gun.shots);
  }
  console.log(post.type,counts);
  assert.ok(Math.max(...counts)-Math.min(...counts)<=6);
  const sample=(distance,speed)=>{
    const random=createSeededRng(8);
    let sum=0;
    for(let i=0;i<300;i++){
      const {side,up}=rules.dispersion(post,distance,speed,i%post.burst,random);
      sum+=Math.hypot(side,up);
    }
    return sum;
  };
  assert.ok(sample(5,0)<sample(post.range,0));
  assert.ok(sample(5,0)<sample(5,8));
}
console.log('Guard contracts passed');
