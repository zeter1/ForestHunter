// Deterministic decorative texture pixels; no Canvas/Three.js/cache or gameplay RNG ownership.
(()=>{
  "use strict";
  const ns=globalThis.ForestHunter.assets??={};
  function fillWeaponSurfacePixels(data,kind,wood){
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      const n=((Math.imul(x+17,374761393)^Math.imul(y+71,668265263))>>>0)%43;
      const v=kind==='viewWood'?190+15*Math.sin(x*.29+1.6*Math.sin(y*.055))+7*Math.sin(x*.63+y*.022)+n*.34:
        wood?174+22*Math.sin(y*.30+3*Math.sin(x*.028))+n:
        172+n+((x%4===0||y%4===0)?-30:16);
      const i=(y*128+x)*4;data[i]=data[i+1]=data[i+2]=Math.max(0,Math.min(255,v));data[i+3]=255;
    }
  }
  function fillWalnutPixels(data,check,figured){
    for(let y=0;y<512;y++)for(let x=0;x<512;x++){
      const wave=figured?10*Math.sin(.014*y+.023*x)+4*Math.cos(.035*y-.02*x)+1.4*Math.sin(.052*y+.05*x):0;
      const grain=x+.021*y+4*Math.sin(y*.013+x*.037)+2*Math.cos(y*.027+x*.08)+wave;
      const n=((Math.imul(x+41,601819)^Math.imul(y+223,19349663))>>>0)%21;
      const u=(x+y*.52)%22,v=(x+512*2-y*.52)%22;
      const cut=check?(Math.min(u,v)<3?-91:Math.min(u,v)<6?36:0):0;
      const a=190+16*Math.sin(grain*.46)+8*Math.sin(grain*1.72)+13*Math.cos(grain*.175)+n+cut;
      if(figured){
        const streak=Math.sin(.14*grain+.1*Math.sin(y*.1));
        const aged=65+.69*a+11*streak+((n===5&&streak>.95)?42:0);
        data.set([aged,aged*.97,aged*.93,255],(y*512+x)*4);
      }else data.set([a,a,a,255],(y*512+x)*4);
    }
  }
  const weaponPatternHash=(x,y)=>{
      let k=Math.imul(x,1597334677)^Math.imul(y,3812015801);
      k=Math.imul(k^(k>>>16),2246822519);
      return ((k^(k>>>13))>>>0)/4294967296-.5;
    };
  function fillTaigaPixels(data,n,kind){
    const hash=weaponPatternHash;
    const noise=(x,y)=>{
      const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
      const a=u*u*(3-2*u),b=v*v*(3-2*v);
      return ((1-a)*hash(i,j)+a*hash(i+1,j))*(1-b)+((1-a)*hash(i,j+1)+a*hash(i+1,j+1))*b;
    };
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const fleck=hash(x,y),cloud=noise(x/27,y/25),fine=noise(x/4,y/5);
      let v;
      if(kind==='grain'){
        const t=x+22*noise(x/81,y/135)+6*noise(x/29,y/81)+1.4*noise(x/6,y/24);
        const fibre=noise(t/2,y/39),light=noise(t/10,y/88);
        v=196+80*light+65*fibre+24*fleck+31*cloud-24*Math.pow(Math.sin(.21*t+light*5),8);
      }else if(kind==='graphite'){
        v=205+9*cloud+8*fine+17*fleck;
      }else if(kind==='nubuck'){
        v=189+15*cloud+26*fine+62*fleck+12*noise(x/11,y/14);
      }else if(kind==='hide'){
        v=181+43*cloud+40*fine+41*fleck+21*noise(x/11,y/14);
        v-=38*Math.max(0,1-Math.abs(noise(x/13,y/19)+.2)*24);
      }else{
        v=208+22*cloud+14*fine+18*fleck+22*noise(x/1.5,y/28);
      }
      const i=(x+n*y)*4;
      data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
    }
  }
  Object.assign(ns,{fillWeaponSurfacePixels,fillWalnutPixels,weaponPatternHash,fillTaigaPixels});
})();
