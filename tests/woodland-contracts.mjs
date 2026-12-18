// Offline CPU checks for the placement field, source imagery and packed specimens.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const assets={};
const context={ForestHunter:{assets},Image:class {},atob};
for(const name of ['understory','forest-soil','woodland']){
  const file=new URL('../src/assets/'+name+'.js',import.meta.url);
  const source=readFileSync(file,'utf8');
  runInNewContext('(function(Math){'+source+'\n})(Math)',context,{filename:name+'.js'});
}
assert.equal(assets.soilScans.length,8);
assert.equal(assets.forestScans.length,5);
for(const {src} of [...assets.soilScans,...assets.forestScans]){
  assert.ok(src.startsWith('data:image/webp;base64,'));
  const image=Buffer.from(src.split(',')[1],'base64');
  assert.equal(image.toString('ascii',0,4),'RIFF');
  assert.equal(image.toString('ascii',8,12),'WEBP');
  assert.equal(image.readUInt32LE(4)+8,image.length);
}
const T={
  DataTexture:class {constructor(data,width,height){this.image={data,width,height};}},
  BufferAttribute:class {constructor(array,itemSize){this.array=array;this.count=array.length/itemSize;}},
  BufferGeometry:class {
    attributes={};
    setAttribute(name,a){this.attributes[name]=a;}
    setIndex(a){this.index=a;}
    computeVertexNormals(){}
    computeBoundingSphere(){}
  }
};
const wood=assets.woodland;
for(const name of ['bilberry','lingonberry','juniper','spruce','fern','fernFine','mossRock','stump','snag','cones']){
  const mesh=wood.specimen(T,name),{position,color}=mesh.attributes;
  assert.ok(position.count>0&&position.count===color.count,name);
  assert.ok(position.array.every(n=>Number.isFinite(n)&&Math.abs(n)<3),name);
  assert.ok(color.array.every(n=>n>=0&&n<=1),name);
  assert.ok(mesh.index.count>0&&mesh.index.count%3===0,name);
  assert.ok(mesh.index.array.every(i=>i<position.count),name);
}
assert.ok(assets.understory.fernFine[0]>assets.understory.fern[0]);
const site={x:0,z:-25,half:7};
const field=wood.habitat(T,400,site,(x,z)=>z<10?0:-.8);
assert.equal(field.texture.image.data.length,1024*1024*4);
for(let z=-19;z<2;z+=.2){
  const x=field.center(z);
  assert.ok(field.at(x,z,2)>.78,'gap on approach at '+z);
  if(z>field.porchZ+2){
    for(const side of [-1,1])assert.equal(field.at(x+side*2,z,2),0);
  }
}
// The path fans out to a wider landing across the front of the shop.
assert.ok(field.at(2,field.porchZ+.45,2)>.4);
assert.equal(field.at(site.half+1,field.porchZ+.45,2),0);
assert.equal(field.at(0,20,2),0);
const light=field.at(13,15,3),grass=field.at(13,15,1);
field.stamp(13,15,2,.63,.94);
assert.ok(field.at(13,15,3)<light*.5&&field.at(13,15,0)>.87);
assert.equal(field.at(13,15,1),grass);
assert.equal(field.at(16,15,0),0);
field.stamp(-200,-200,3,.54,.88);
assert.ok(field.at(-200,-200,0)>.84);
assert.equal(field.at(200,200,0),0);
// Scars survive overlapping hits, subsequent contact stamps and many
// independent blasts without corrupting the track or wrapping at the border.
const channels=(x,z)=>[0,1,2].map(k=>field.at(x,z,k));
const initial=channels(13,15),outer=field.at(16,15,3),edge=field.at(200,200,3);
field.texture.needsUpdate=false;
field.scorch(13,15,2.45);
const char=field.at(13,15,3);
assert.ok(field.texture.needsUpdate&&char<48/255);
assert.equal(field.at(16,15,3),outer);
assert.deepEqual(channels(13,15),initial);
field.texture.needsUpdate=false;
field.scorch(13,15,2.45);
assert.equal(field.texture.needsUpdate,false);
field.scorch(15,15,2.45);
field.stamp(13,15,1,.61);
field.scorch(-200,-200,2.45);
assert.ok(field.at(-200,-200,3)<48/255);
assert.equal(field.at(200,200,3),edge);
for(let i=0;i<200;i++)field.scorch(-175+i%50*7,55+Math.floor(i/50)*9,2.45);
assert.equal(field.at(13,15,3),char);
assert.deepEqual(channels(13,15),initial);
console.log('PASS woodland: trail, contact shading, persistent burns, edges, 10 meshes, 13 WebP textures');
