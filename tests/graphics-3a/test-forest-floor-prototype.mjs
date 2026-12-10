import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {layout,limits,createForestFloorPrototype} from './forest-floor-prototype.mjs';
const T=createRequire(import.meta.url)(fileURLToPath(new URL('../../qa-output/cycle-09-2m-combined-program-profile-20261206T122224676Z/three-r128-reference.js',import.meta.url)));
assert.equal(T.REVISION,'128');
const heightAt=(x,z)=>Math.sin(x*.055)*Math.cos(z*.055)*.7+Math.sin(x*.12-z*.08)*.25+Math.sin((x+z)*.025)*.16;
const isClear=(x,z,r)=>Math.hypot(x-35,z-40)>2+r;
const base={size:400,heightAt,isClear,seed:123456789};
let cases=0,placements=0,maxTriangles=0;
for(const seed of [123456789,42])for(const x of [-198,-80,0,35,80,198])for(const z of [-198,-40,0,40,198])for(const q of ['low','medium','high','ultra'])for(const level of [0,1,2]){
 const opts={...base,x,z,quality:q,level,seed},a=layout(opts),b=layout(opts);
 assert.deepEqual(a,b);const all=Object.values(a).flat();
 assert.equal(new Set(all.map(c=>c.id)).size,all.length);
 for(const [k,list] of Object.values(a).entries())assert.ok(list.length<=limits(q,level)[k]);
 for(const c of all){
  assert.ok(Math.abs(c.x)+c.footprint<=198&&Math.abs(c.z)+c.footprint<=198);
  assert.ok(Math.hypot(c.x,c.z)>=14+c.footprint&&isClear(c.x,c.z,c.footprint));
  assert.equal(c.y,heightAt(c.x,c.z));assert.ok(c.fade>=.08&&c.fade<=1);
  for(const d of all)if(c!==d)assert.ok(Math.hypot(c.x-d.x,c.z-d.z)>=c.footprint+d.footprint+.08-1e-10);
 }
 cases++;placements+=all.length;
}
assert.ok(placements>0);
assert.deepEqual(layout({...base,x:40,z:40,isClear:()=>false,quality:'ultra'}),{mushroom:[],stump:[],deadwood:[]});
const scene=new T.Scene(),original=Math.random;let rng=0;
Math.random=()=>{rng++;return .5;};
let p;
try{
 p=createForestFloorPrototype(T,scene,base);
 assert.equal(rng,0);assert.equal(scene.children.length,3);
 const refs=scene.children.map(m=>[m.geometry,m.material,m.instanceMatrix,m.instanceColor]);
 for(const q of ['low','medium','high','ultra'])for(const l of [0,1,2]){
  p.update(35,40,q,l,true);
  const stats=p.stats();for(let i=0;i<3;i++){assert.ok(stats[i].count<=limits(q,l)[i]);assert.equal(stats[i].visible,stats[i].count>0);}
  maxTriangles=Math.max(maxTriangles,stats.reduce((n,m)=>n+m.triangles,0));
  for(const m of scene.children){
   assert.equal(m.raycast(),undefined);assert.equal(m.castShadow,false);
   const matrix=new T.Matrix4();for(let i=0;i<m.count;i++){m.getMatrixAt(i,matrix);assert.ok(matrix.elements.every(Number.isFinite));}
  }
 }
 assert.equal(p.update(35.5,40.5,'ultra',2),false);
 p.update(80,40,'ultra',0);
 assert.ok(p.stats().every(s=>s.count>0));
 scene.children.forEach((m,i)=>assert.deepEqual([m.geometry,m.material,m.instanceMatrix,m.instanceColor],refs[i]));
 assert.equal(rng,0);
 p.dispose();p.dispose();assert.equal(scene.children.length,0);assert.throws(()=>p.update(0,0));
}finally{Math.random=original;}
console.log(JSON.stringify({status:'PASS',three:T.REVISION,cases,placements,maxTriangles,drawBatches:3,gameplayRandomCalls:rng,scope:'CPU geometry only; no WebGL or gameplay integration'},null,2));
