// Graphics 3A isolated prototype. Not loaded by the production game.
const TYPES = Object.freeze(['mushroom','stump','deadwood']);
const budgets = Object.freeze({
  low:[0,0,0], medium:[16,4,6], high:[32,8,12], ultra:[48,12,18]
});
const cells=[1.6,4.2,3.2], radii=[13,19,17], extents=[.22,.39,.61];
function hash(x,z,s){
  let h=(Math.imul(x,0x1f123bb5)^Math.imul(z,0x5f356495)^Math.imul(s,0x6c8e9cf5))>>>0;
  h=Math.imul(h^(h>>>16),0x45d9f3b); h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h^(h>>>16))>>>0)/4294967296;
}
export function limits(quality,level){
  const base=Object.hasOwn(budgets,quality)?budgets[quality]:budgets.medium;
  const scale=level===0?1:level===1?.5:0;
  return base.map(n=>Math.floor(n*scale));
}
export function layout({x,z,size,heightAt,isClear,quality='medium',level=0,seed=1}){
  if(![x,z,size,seed].every(Number.isFinite)||size<=0||typeof heightAt!=='function'||typeof isClear!=='function')throw new TypeError('Invalid placement inputs');
  const result={mushroom:[],stump:[],deadwood:[]}, caps=limits(quality,level);
  const accepted=[];
  for(let k=0;k<TYPES.length;k++){
    if(!caps[k])continue;
    const g=cells[k],r=radii[k]*(level===1?.8:1),cx=Math.floor(x/g),cz=Math.floor(z/g),range=Math.ceil(r/g)+1;
    const candidates=[], salt=(seed|0)+173*k;
    for(let i=cx-range;i<=cx+range;i++)for(let j=cz-range;j<=cz+range;j++){
      const patch=hash(Math.floor(i/3),Math.floor(j/3),salt+7);
      const h=hash(i,j,salt+8);
      if(h<(k===0?.34+patch*.46:.44+patch*.25))continue;
      const px=(i+.18+.64*hash(i,j,salt+1))*g,pz=(j+.18+.64*hash(i,j,salt+2))*g;
      const scale=.72+hash(i,j,salt+3)*.56,footprint=extents[k]*scale;
      const distance=Math.hypot(px-x,pz-z);
      if(distance>r||Math.hypot(px,pz)<14+footprint||Math.abs(px)+footprint>size/2-2||Math.abs(pz)+footprint>size/2-2)continue;
      const angle=hash(i,j,salt+4)*Math.PI*2;
      if(!isClear(px,pz,footprint))continue;
      const y=heightAt(px,pz);
      if(!Number.isFinite(y))continue;
      const dx=Math.cos(angle)*footprint,dz=Math.sin(angle)*footprint;
      const a=heightAt(px-dx,pz-dz),b=heightAt(px+dx,pz+dz);
      if(!Number.isFinite(a)||!Number.isFinite(b)||Math.max(Math.abs(a-y),Math.abs(b-y))>.18)continue;
      const fade=Math.min(1,Math.max(0,(r-distance)/2.5));
      if(fade<.08)continue;
      candidates.push({id:k+':'+i+':'+j,x:px,y,z:pz,angle,scale,fade,footprint,distance,slope:(b-a)/(2*footprint),tint:.78+.22*hash(i,j,salt+5)});
    }
    candidates.sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id));
    for(const c of candidates){
      if(result[TYPES[k]].length>=caps[k])break;
      if(accepted.some(a=>Math.hypot(a.x-c.x,a.z-c.z)<a.footprint+c.footprint+.08))continue;
      accepted.push(c);result[TYPES[k]].push(c);
    }
  }
  return result;
}
// Scope Three r128 UUID RNG away from gameplay. No RNG during update.
function independentRandom(fn){
  const original=Math.random;let state=0x539ac731;
  Math.random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  try{return fn();}finally{Math.random=original;}
}
function profile(T,points,sides,paint){
  const geo=new T.LatheGeometry(points.map(p=>new T.Vector2(...p)),sides);
  const p=geo.attributes.position,colors=[],col=new T.Color();
  for(let i=0;i<p.count;i++){
    const radius=Math.hypot(p.getX(i),p.getZ(i)),y=p.getY(i);
    col.setHex(paint(radius,y,i));colors.push(col.r,col.g,col.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));return geo;
}
export function createForestFloorPrototype(T,scene,placement){
  const batches=independentRandom(()=>{
    const geometries=[
      profile(T,[[0,0],[.025,0],[.028,.105],[.105,.115],[.15,.145],[.127,.19],[.068,.217],[0,.225]],10,(r,y)=>y<.113?0xc1b48b:y<.145?0x9b7852:0x9f542d),
      profile(T,[[0,0],[.24,0],[.245,.04],[.18,.16],[.17,.23],[.16,.245],[.105,.247],[.06,.248],[0,.249]],9,(r,y)=>y<.244?0x504033:r>.13?0xa38a5e:r>.08?0x765d3b:0xc2a576),
      profile(T,[[0,0],[.065,0],[.078,.05],[.075,.26],[.052,.48],[.04,.55],[0,.55]],8,(r,y)=>y<.001||y>.545?0xb69b69:0x584632)
    ];
    return geometries.map((geometry,k)=>{
      const material=new T.MeshLambertMaterial({vertexColors:true});
      const mesh=new T.InstancedMesh(geometry,material,budgets.ultra[k]);
      mesh.name='qa-3a-'+TYPES[k];mesh.frustumCulled=false;mesh.raycast=()=>{};
      mesh.castShadow=false;mesh.receiveShadow=false;
      mesh.setColorAt(0,new T.Color(0xffffff));
      mesh.count=0;mesh.visible=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.instanceColor.setUsage(T.DynamicDrawUsage);scene.add(mesh);return mesh;
    });
  });
  const {dummy,tint,axis,up}=independentRandom(()=>({dummy:new T.Object3D(),tint:new T.Color(),axis:new T.Vector3(),up:new T.Vector3(0,1,0)}));
  let last=null,disposed=false;
  function update(x,z,quality='medium',level=0,force=false){
    if(disposed)throw new Error('Prototype disposed');
    if(!force&&last&&last.quality===quality&&last.level===level&&Math.hypot(last.x-x,last.z-z)<2)return false;
    const items=layout({...placement,x,z,quality,level});
    for(let k=0;k<batches.length;k++){
      const mesh=batches[k],list=items[TYPES[k]];
      for(let i=0;i<list.length;i++){
        const c=list[i],s=c.scale*c.fade;
        dummy.position.set(c.x,c.y-.012,c.z);dummy.scale.set(s,s,s);
        if(k===2){
          axis.set(Math.cos(c.angle),c.slope,Math.sin(c.angle)).normalize();
          dummy.quaternion.setFromUnitVectors(up,axis);
          dummy.position.addScaledVector(axis,-.275*s);dummy.position.y+=.047*s;
        }else dummy.rotation.set(0,c.angle,0);
        dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
        mesh.setColorAt(i,tint.setRGB(c.tint,c.tint,c.tint));
      }
      mesh.count=list.length;mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    }
    last={x,z,quality,level};return true;
  }
  function stats(){return batches.map((m,k)=>({type:TYPES[k],count:m.count,capacity:budgets.ultra[k],triangles:m.count*m.geometry.index.count/3,visible:m.visible}));}
  function dispose(){if(disposed)return;disposed=true;for(const m of batches){scene.remove(m);m.dispose();m.geometry.dispose();m.material.dispose();}}
  return {update,stats,dispose};
}
