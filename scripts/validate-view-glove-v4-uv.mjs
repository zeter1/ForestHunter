// Independent, CPU-only verification of the generated QA assets (not a browser gate).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/^\uFEFF/,'');
const readSleeve=f=>{
  const c=vm.createContext({});
  vm.runInContext(read(f),c,{filename:f,timeout:1000});
  return JSON.parse(JSON.stringify(c.ForestHunter.assets.viewSleeve));
};
const audit=(a,expectedTriangles,expectedUV)=>{
  assert.equal(a.position.length,expectedTriangles*9);
  assert.equal(a.normal.length,a.position.length);
  assert.equal(a.uv.length,expectedTriangles*6);
  assert.ok(Object.values(a).every(x=>Array.isArray(x)&&x.every(Number.isFinite)));
  assert.ok(a.uv.every(x=>x>=0&&x<=1));
  const edges=new Map(),vertices=new Map(),adj=[];
  let degenerate=0,uvDegenerate=0,badNormals=0,volume=0;
  const point=i=>{
    const v=a.position.slice(i,i+3),key=v.join(',');
    if(!vertices.has(key)){vertices.set(key,vertices.size);adj.push(new Set());}
    return [v,vertices.get(key)];
  };
  const sub=(a,b)=>a.map((x,j)=>x-b[j]);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],0);
  for(let t=0;t<expectedTriangles;t++){
    const i=t*9,j=t*6, p=[point(i),point(i+3),point(i+6)];
    const n=cross(sub(p[1][0],p[0][0]),sub(p[2][0],p[0][0]));
    if(Math.hypot(...n)<1e-10)degenerate++;
    volume+=dot(p[0][0],cross(p[1][0],p[2][0]))/6;
    for(let k=0;k<3;k++){
      const n=a.normal.slice(i+k*3,i+k*3+3);
      if(Math.abs(Math.hypot(...n)-1)>1e-4)badNormals++;
      const x=p[k][1],y=p[(k+1)%3][1],key=x<y?x+':'+y:y+':'+x;
      const e=edges.get(key)??{count:0,orientation:0};
      e.count++;e.orientation+=x<y?1:-1;edges.set(key,e);
      adj[x].add(y);adj[y].add(x);
    }
    const u=a.uv;
    if(Math.abs((u[j+2]-u[j])*(u[j+5]-u[j+1])-(u[j+4]-u[j])*(u[j+3]-u[j+1]))<1e-10)uvDegenerate++;
  }
  let components=0;
  const unseen=new Set(adj.keys());
  while(unseen.size){
    const stack=[unseen.values().next().value];unseen.delete(stack[0]);components++;
    while(stack.length){for(const i of adj[stack.pop()])if(unseen.delete(i))stack.push(i);}
  }
  const nonManifold=[...edges.values()].filter(e=>e.count!==2).length;
  const wrongWinding=[...edges.values()].filter(e=>e.orientation!==0).length;
  const result={triangles:expectedTriangles,vertices:vertices.size,components,degenerate,uvDegenerate,badNormals,nonManifold,wrongWinding,signedVolume:volume};
  assert.equal(degenerate,0,JSON.stringify(result));assert.equal(uvDegenerate,expectedUV,JSON.stringify(result));
  assert.equal(badNormals,0);assert.equal(nonManifold,0);assert.equal(wrongWinding,0);assert.equal(components,1);
  assert.ok(volume>0,'Expected outward closed mesh winding');
  return result;
};
const dir=process.argv.includes('--packed')?'qa-output/view-glove-candidate-v4-packed-20261209/':'qa-output/view-glove-candidate-v4-uv-20261209/';
const data=JSON.parse(read(dir+'glove-right-candidate.json'));
const original=JSON.parse(read('qa-output/view-glove-candidate-v4-20261209/glove-right-candidate.json'));
assert.deepEqual(data.position,original.position,'UV revision changed positions');
assert.deepEqual(data.normal,original.normal,'UV revision changed normals');
const indices=JSON.parse(read(dir+'material-indices.json'));
const report=audit(data,2400,0);
assert.equal(indices.length,report.triangles);
assert.ok(indices.every(x=>x===0));
const euler=report.vertices-report.triangles*3/2+report.triangles;
assert.equal(euler,2,'Unexpected topological handle in relaxed hand');
const bounds=[0,1,2].map(axis=>{
  const coords=data.position.filter((_,i)=>i%3===axis);
  return [Math.min(...coords),Math.max(...coords)];
});
const sub=(a,b)=>a.map((x,j)=>x-b[j]);
const dot=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const axisRange=(p,a)=>{const d=p.map(v=>dot(v,a));return [Math.min(...d),Math.max(...d)]};
const edges=p=>p.map((x,i)=>sub(p[(i+1)%3],x));
const make=(p)=>({p,e:edges(p),box:p[0].map((_,i)=>{const v=p.map(x=>x[i]);return [Math.min(...v),Math.max(...v)]})});
const pos=[],uv=[];
for(let i=0;i<report.triangles;i++){
  pos.push(make([0,1,2].map(k=>data.position.slice(i*9+k*3,i*9+k*3+3))));
  uv.push(make([0,1,2].map(k=>data.uv.slice(i*6+k*2,i*6+k*2+2))));
}
const aabb=(a,b,eps=0)=>a.box.every(([lo,hi],i)=>lo<=b.box[i][1]+eps&&hi+eps>=b.box[i][0]);
const separated=(p,q,axis,eps,strict=false)=>{
  const l=Math.hypot(...axis);if(l<1e-14)return false;
  const n=axis.map(v=>v/l),a=axisRange(p,n),b=axisRange(q,n);
  return strict?Math.min(a[1],b[1])-Math.max(a[0],b[0])<=eps:a[1]<b[0]-eps||b[1]<a[0]-eps;
};
const uvOverlaps=[],meshContacts=[];
let uvCandidates=0,meshCandidates=0,skippedSharedVertex=0;
for(let i=0;i<pos.length;i++)for(let j=i+1;j<pos.length;j++){
  const u=uv[i],v=uv[j];
  if(aabb(u,v)){
    uvCandidates++;
    const axes=[...u.e,...v.e].map(([x,y])=>[-y,x]);
    if(!axes.some(a=>separated(u.p,v.p,a,1e-8,true)))uvOverlaps.push([i,j]);
  }
  const a=pos[i],b=pos[j];
  if(!aabb(a,b,1e-8))continue;
  if(a.p.some(p=>b.p.some(q=>p.every((v,k)=>v===q[k])))){skippedSharedVertex++;continue;}
  meshCandidates++;
  const na=cross(a.e[0],a.e[1]),nb=cross(b.e[0],b.e[1]);
  const axes=[na,nb,...a.e.flatMap(e=>b.e.map(f=>cross(e,f))),...a.e.map(e=>cross(na,e)),...b.e.map(e=>cross(nb,e))];
  if(!axes.some(ax=>separated(a.p,b.p,ax,1e-8)))meshContacts.push([i,j]);
}
const textureFiles=['glove-base-color.png','glove-height.png'].map(file=>{
  const b=fs.readFileSync(path.join(root,dir,file));
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(b.readUInt32BE(16),512);assert.equal(b.readUInt32BE(20),512);
  return {file,bytes:b.length,width:512,height:512};
});
const out={...report,euler,genus:0,bounds,materialSlots:1,textureFiles,
  uvCandidates,uvOverlapPairs:uvOverlaps,meshCandidates,meshNonadjacentContactPairs:meshContacts,skippedSharedVertex,
  note:'Float64 SAT on exported rounded positions and UV, ignores shared-vertex 3D triangle pairs; contact not proof of penetration, zero not certified absence of all self-intersections. No animation/game acceptance.'};
fs.writeFileSync(path.join(root,dir,'export-audit.json'),JSON.stringify(out,null,2));
console.log(JSON.stringify(out,null,2));
assert.equal(uvOverlaps.length,0,'Positive UV triangle overlap beyond tolerance');
assert.equal(meshContacts.length,0,'Nonadjacent mesh contact');