import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createShore,SEA_LEVEL,ICE_LEVEL}=require('../src/game/coast.js');
const {stepBreath,createBreath,wadingSpeed}=require('../src/game/player-rules.js');
const edge=(x,z)=>.62*Math.sin(x*.05)*Math.cos(z*.051)+.29*Math.sin(.126*x+.13*z);

assert.ok(ICE_LEVEL>SEA_LEVEL);
const axes=(r,q)=>[[r,q],[-r,q],[q,r],[q,-r]];
let routes=0;
for(const half of [200,400]){
  const {height,surface}=createShore(half*2,edge);
  for(let i=-half;i<=half;i++){
    for(let side=0;side<4;side++){
      let last=edge(...axes(half,i)[side]),shallow=false,deep=false;
      for(let d=0;d<=40;d+=.25){
        const h=height(...axes(half+d,i)[side]);
        assert.equal(surface(...axes(half+d,i)[side],false),h);
        assert.equal(surface(...axes(half+d,i)[side],true),Math.max(ICE_LEVEL,h));
        assert.ok(Number.isFinite(h)&&Math.abs(h-last)<.225,'discontinuity '+[side,d,i,h,last]);
        if(d===0)assert.ok(Math.abs(h-last)<.007);
        const depth=SEA_LEVEL-h;
        if(depth>.1&&depth<1.1)shallow=true;
        if(depth>1.72)deep=true;
        if(deep)assert.ok(depth>1.72,'unexpected dry bank '+[side,d,i]);
        last=h;
      }
      assert.ok(shallow&&deep&&last<SEA_LEVEL-3);
      routes++;
    }
  }
  for(const x of [-1,1])for(const z of [-1,1]){
    let last=height(half*x,half*z);
    for(let d=0;d<=40;d+=.1){
      const y=height((half+d)*x,(half+d)*z);
      assert.ok(Math.abs(y-last)<.18);last=y;
    }
    assert.ok(last<SEA_LEVEL-3);
    assert.equal(surface((half+40)*x,(half+40)*z,true),ICE_LEVEL);
  }
}
for(const hz of [10,30,60,144]){
  const b=createBreath(),ticks=[];
  for(let i=1;i<=12*hz;i++)if(stepBreath(b,true,1/hz))ticks.push(i/hz);
  assert.equal(ticks.length,11);
  ticks.forEach((v,i)=>assert.ok(Math.abs(v-(8+.4*i))<1/hz+1e-8));
  for(let i=0;i<3*hz;i++)assert.equal(stepBreath(b,false,1/hz),false);
  assert.deepEqual(b,createBreath());
}
assert.equal(wadingSpeed(12,0),12);
assert.ok(wadingSpeed(12,1)<6.5&&wadingSpeed(6.5,2)>2);
console.log('Coast OK',routes,'crossings, 8 corners and 4 frame rates');
