// The terrain shader and every planting pass read the same world-space habitat map.
// All constructors run inside the visual RNG scope, after the gameplay world is built.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const mix=(a,b,t)=>a+(b-a)*t;
  function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
  function hash(x,z,s){
    let h=Math.imul(x,374761393)^Math.imul(z,668265263)^Math.imul(s,1597334677);
    h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;
  }
  function noise(x,z,seed){
    const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
    return mix(mix(hash(i,j,seed),hash(i+1,j,seed),u),mix(hash(i,j+1,seed),hash(i+1,j+1,seed),u),v);
  }
  function specimen(T,name){
    const [count,encoded]=ns.understory[name]??ns.shore.plants[name],raw=atob(encoded);
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),data=new DataView(bytes.buffer);
    const xyz=new Float32Array(count*3),rgb=new Float32Array(count*3),idx=new Uint16Array((bytes.length-9*count)/2);
    const linear=n=>n<=10?n/3294.6:Math.pow((n/255+.055)/1.055,2.4);
    for(let i=0;i<count;i++)for(let j=0;j<3;j++){
      xyz[i*3+j]=data.getInt16(i*9+j*2,true)*.0001;
      rgb[i*3+j]=linear(bytes[i*9+6+j]);
    }
    for(let i=0;i<idx.length;i++)idx[i]=data.getUint16(9*count+2*i,true);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(xyz,3));
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    g.setIndex(new T.BufferAttribute(idx,1));g.computeVertexNormals();g.computeBoundingSphere();
    g.name=name;return g;
  }
  // x,z map to u,1-v on the rotated PlaneGeometry. R = canopy/litter,
  // G = ground cover, B = worn path. A stores contact light (48..255)
  // or burnt earth (0..47). This field lives as long as the hunting ground.
  function habitat(T,size,site,heightAt){
    const n=size>400?2048:1024,step=size/n,half=size*.5,scale=1/step;
    const rgba=new Uint8Array(n*n*4);
    const offset=(x,z)=>4*(Math.min(n-1,Math.max(0,((x+half)*scale)|0))+
        n*Math.min(n-1,Math.max(0,((z+half)*scale)|0)));
    const at=(x,z,k)=>rgba[offset(x,z)+k]/255;
    function center(z){
      const t=z-site.z-5.55;
      return site.x+smooth(0,4,t)*(.79*Math.sin(t*.58)+.54*Math.sin(t*.25));
    }
    for(let j=0;j<n;j++){
      const z=(j+.5)*step-half,d=z-site.z-5.55,mid=center(z);
      const width=.65+.11*Math.cos(.32*d)+.41*(1-smooth(0,2.5,d));
      for(let i=0;i<n;i++){
        const x=(i+.5)*step-half,k=4*(i+n*j);
        // Keep small-scale irregularity independent of the large clearings.
        const meadow=noise(x*.074,z*.074,58),patch=noise(x*.41,z*.41,17);
        const wet=smooth(.14,-.94,heightAt(x,z));
        const cover=clamp(.06+.50*meadow+.54*patch+.16*wet);
        const dist=Math.abs(x-mid)+.22*(noise(x*1.63,z*1.63,31)-.5);
        let path=0;
        if(d>-.8&&d<30){
          path=(1-smooth(width-.26,width+.34,dist))*(1-smooth(22,30,d));
          // The earth fans out in front of the porch.
          if(Math.abs(x-site.x)<site.half&&d<1.6)path=Math.max(path,.68*(1-smooth(0,1.55,d)));
        }
        rgba[k]=0;rgba[k+1]=Math.round(cover*255);rgba[k+2]=Math.round(path*255);
        rgba[k+3]=Math.round(249-21*wet-16*patch);
      }
    }
    function stamp(x,z,radius,shade,litter=0){
      const u=(x+half)*scale-.5,v=(z+half)*scale-.5,r=radius*scale,rr=1/(r*r);
      const right=Math.min(n-1,Math.floor(u+r)),last=Math.min(n-1,Math.floor(v+r));
      for(let j=Math.max(0,Math.ceil(v-r));j<=last;j++){
        for(let i=Math.max(0,Math.ceil(u-r));i<=right;i++){
          const a=1-((u-i)*(u-i)+(v-j)*(v-j))*rr;
          if(a<=0)continue;
          const k=4*(i+n*j);
          if(rgba[k+3]>=48)rgba[k+3]=Math.max(48,Math.round(rgba[k+3]*(1-shade*a*a)));
          if(litter)rgba[k]=Math.max(rgba[k],Math.round(255*litter*a));
        }
      }
    }
    // The blue channel drives both soil and plant rejection. Stamp it once.
    function trample(x,z,radius,amount){
      const u=(x+half)*scale-.5,v=(z+half)*scale-.5,r=radius*scale;
      for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(n-1,v+r);j++)
        for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(n-1,u+r);i++){
          const a=smooth(1,.52,Math.hypot(u-i,v-j)/r+.11*(hash(i,j,15)-.5));
          const k=4*(i+n*j)+2;
          rgba[k]=Math.max(rgba[k],Math.round(255*amount*a));
        }
      stamp(x,z,radius,.49*amount);
    }
    function scorch(x,z,radius){
      const u=(x+half)*scale-.5,v=(z+half)*scale-.5,r=radius*scale;
      const bound=r*1.14,right=Math.min(n-1,Math.floor(u+bound)),last=Math.min(n-1,Math.floor(v+bound));
      let dirty=false;
      for(let j=Math.max(0,Math.ceil(v-bound));j<=last;j++){
        for(let i=Math.max(0,Math.ceil(u-bound));i<=right;i++){
          const d=Math.hypot(u-i,v-j)/r+.052*(noise(i*.49,j*.49,61)-.5);
          if(d>=1.11)continue;
          const k=4*(i+n*j)+3;
          const ash=Math.min(47,Math.round(4+42*d*d+hash(i,j,83)*1.5));
          if(ash<rgba[k]){rgba[k]=ash;dirty=true;}
        }
      }
      if(dirty)texture.needsUpdate=true;
    }
    const texture=new T.DataTexture(rgba,n,n,T.RGBAFormat);
    texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
    texture.generateMipmaps=true;texture.needsUpdate=true;
    return {texture,stamp,trample,scorch,at,center,porchZ:site.z+5.55};
  }

  // The four albedos have different physical repeat distances. Each detail map
  // stores the tangent normal XY and roughness together. No additional pass.
  function soil(T,field,size,tex){
    const maps=ns.soilScans.map((image,i)=>{
      const map=i===0?tex.map:i===1?tex.relief:new T.Texture();
      map.wrapS=map.wrapT=T.RepeatWrapping;
      const bind=()=>{map.image=image;map.needsUpdate=true;};
      if(image.complete&&image.naturalWidth)bind();else image.addEventListener('load',bind,{once:true});
      return map;
    });
    const leaves=new T.Texture();
    leaves.wrapS=leaves.wrapT=T.RepeatWrapping;
    const litter=ns.forestScans[4],assign=()=>{leaves.image=litter;leaves.needsUpdate=true;};
    if(litter.complete&&litter.naturalWidth)assign();else litter.addEventListener('load',assign,{once:true});
    const layers={leafBed:{value:leaves},land:{value:field.texture},soilWet:ns.surfaceWetUniform};
    for(let i=2;i<maps.length;i++)layers['soil'+i]={value:maps[i]};
    function compile(shader){
      Object.assign(shader.uniforms,layers);
      shader.fragmentShader='uniform sampler2D leafBed,land,soil2,soil3,soil4,soil5,soil6,soil7;\nuniform float soilWet;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          vec2 pos=vUv*2.5;
          vec4 region=texture2D(land,vec2(pos.x/${size.toFixed(1)},1.-pos.y/${size.toFixed(1)}));
          vec2 lawn=pos*.326, moss=pos*.292, pine=pos*.472, stone=pos*.554;
          vec3 a=texture2D(map,lawn).rgb;
          vec3 b=texture2D(soil2,moss).rgb;
          vec3 c=texture2D(soil4,pine).rgb;
          vec3 d=texture2D(soil6,stone).rgb;
          vec3 litter=texture2D(leafBed,pos*.38).rgb;
          float grit=(dot(a,vec3(.32,.54,.14))-.613);
          float seam=(b.g-.4)*.69+grit*.56+(litter.g-.46)*.43;
          float track=smoothstep(.17,.82,region.b+seam*1.02);
          float needles=smoothstep(.29,.92,region.r+seam*1.71);
          float green=smoothstep(.25,.91,region.g+seam);
          float under=smoothstep(.09,.74,region.r+seam*.53);
          float glade=clamp(.27+.66*green-.34*under,0.,1.);
          vec4 w=vec4(glade,1.-glade,0.,0.)*(1.-needles);
          w.z=needles;
          w=mix(w,vec4(0.,0.,0.,1.),track);
          vec3 turf=a*mix(vec3(.54,.56,.452),vec3(.42,.52,.331),green);
          vec3 lichen=b*mix(vec3(.63,.59,.54),vec3(.56,.64,.41),green);
          vec3 duff=mix(c*vec3(.59,.53,.49),litter*vec3(.64,.59,.45),.51);
          vec3 flecks=abs(litter-vec3(.55,.45,.32));
          float leaf=smoothstep(.24,.43,max(flecks.r,flecks.b));
          duff*=mix(.72,1.56,leaf);
          vec3 trail=d*vec3(.79,.85,.89)+vec3(.188,.19,.192);
          vec3 albedo=turf*w.x+lichen*w.y+duff*w.z+trail*w.w;
          albedo=mix(albedo,litter*vec3(.81,.76,.62),leaf*(.22+.33*under)*(1.-track*.74));
          albedo*=mix(.81,1.17,smoothstep(.21,.60,grit+.418))*(1.-track*.17)+track*.17;
          float wetEarth=soilWet*(.08+.22*track+.17*under);
          float shade=region.a;
          if(region.a<.188){
            // Break the transition with the same fine grain as the surrounding soil.
            float edge=region.a+.027*seam;
            float burn=1.-smoothstep(.115,.183,edge);
            float coal=smoothstep(.056,.157,edge);
            float grain=dot(d,vec3(.36,.44,.20))+.33*grit+.29*(litter.r-.52);
            float ash=smoothstep(.135,.55,grain+.17*leaf+.21*(c.r-.42))*(1.-coal);
            vec3 charred=mix(vec3(.082,.074,.067),vec3(.241,.148,.099),coal);
            charred=charred*(.55+1.71*grain)+vec3(.26,.253,.241)*ash;
            albedo=mix(albedo,charred,burn);
            w=mix(w,vec4(0.,0.,.32,.68),burn);
            shade=mix(shade,.54+.38*smoothstep(.03,.11,edge),burn);
          }
          diffuseColor.rgb*=mapTexelToLinear(vec4(albedo,1.)).rgb*shade*vec3(.93,.88,.94)*(1.-wetEarth);
          #ifdef USE_NORMALMAP
            vec3 detail=texture2D(normalMap,lawn).rgb*w.x+texture2D(soil3,moss).rgb*w.y
                       +texture2D(soil5,pine).rgb*w.z+texture2D(soil7,stone).rgb*w.w;
          #endif
        `)
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          #ifdef USE_NORMALMAP
            roughnessFactor*=clamp(.62+detail.b*.46,.65,1.);
          #endif
          roughnessFactor=clamp(roughnessFactor*(1.-wetEarth*.68),.31,1.);
        `)
        .replace('#include <normal_fragment_maps>',`
          #ifdef USE_NORMALMAP
            vec2 slope=(detail.rg*2.-1.)*normalScale;
            vec3 bump=vec3(slope,sqrt(max(.05,1.-dot(slope,slope))));
            normal=perturbNormal2Arb(-vViewPosition,normal,bump,faceDirection);
          #endif
        `);
    }
    return {compile,budget(aniso){
      for(const m of maps){
        const samples=Math.min(aniso,m===maps[0]||m===maps[6]?8:4);
        if(m.anisotropy!==samples){m.anisotropy=samples;if(m.image)m.needsUpdate=true;}
      }
    }};
  }


  // Hand-shaped quadratic blades, seed panicles and small broadleaf plants.
  // Bake one cutout atlas per world. No Canvas work while walking.
  function grassAtlas(T){
    const c=document.createElement('canvas'),s=512;
    c.width=c.height=s*2;
    const g=c.getContext('2d');
    let seed=9171;
    const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    function oval(x,y,w,h,ang,col){
      g.fillStyle=col;g.beginPath();g.ellipse(x,y,w,h,ang,0,Math.PI*2);g.fill();
    }
    function stalk(x,y,dx,h,w,curve,col,head){
      const X=x+dx,Y=y-h,control=x+dx*curve;
      const apex=Y-Math.abs(dx)*(head?.035:.51),light=g.createLinearGradient(0,y,0,Y);
      light.addColorStop(0,'#2d3018');light.addColorStop(.28,col[0]);light.addColorStop(.8,col[1]);light.addColorStop(1,col[2]);
      g.fillStyle=light;g.beginPath();g.moveTo(x-w,y);
      g.quadraticCurveTo(control-w,apex,X,Y);
      g.quadraticCurveTo(control+w,apex+(dx<0?-1:1)*w*1.4,x+w,y);g.closePath();g.fill();
      if(head){
        g.strokeStyle='#d9b677';g.lineWidth=1.5;
        g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(control,apex,X,Y);g.stroke();
        const bend=dx*.27+(dx<0?-11:11),fall=20+.25*Math.abs(dx);
        const length=62+rand()*9;
        g.beginPath();g.moveTo(X,Y);g.quadraticCurveTo(X+bend*.36,Y-length*.58,X+bend,Y-length+fall*.67);g.stroke();
        g.lineWidth=.9;
        for(let i=0;i<7;i++){
          const side=i%2?1:-1,t=(i+.33)/7;
          const px=X+bend*t*(.72+.28*t),py=Y-length*t*(1.16-.16*t)+fall*.67*t*t;
          const k=side*(6+rand()*9)*(1-.78*t)+bend*.17,dy=7+rand()*9;
          g.beginPath();g.moveTo(px,py);g.quadraticCurveTo(px+k*.8,py-dy*.91,px+k,py-dy);g.stroke();
          oval(px+k,py-dy,1.27,4.28,Math.atan2(k,dy),'#debb80');
          oval(px+k*.7+side*2,py-dy*.72,1.08,3.5,Math.atan2(k+side*5,dy),col[2]);
        }
      }
    }
    const colors=[['#525c25','#9b9d44','#ccc581'],['#4a5320','#788938','#b7b568'],
      ['#60662d','#a7aa5d','#d5ca83'],['#5d482b','#ac8c55','#f6d79c'],['#4f5c2c','#80924b','#acb475']];
    for(let id=0;id<4;id++){
      g.save();g.translate((id%2)*s,(id>>1)*s);
      g.beginPath();g.rect(5,4,502,504);g.clip();
      const tuft=(id===1||id===2);
      for(let j=0;j<(tuft?63:68);j++){
        const side=rand()*2-1,x=256+side*(tuft?62:133);
        const dir=side*.62+(rand()-.5)*.82;
        const dx=dir*(tuft?182:116);
        const h=(.27+.73*rand())*[219,343,386,158][id]*(1-.31*Math.abs(side));
        const col=colors[rand()<.12?3:rand()<.52?1:rand()<.45?0:4];
        stalk(x,500+rand()*36,dx,h,.82+rand()*.94,rand()*.31,col,false);
      }
      if(id===1)for(let j=0;j<5;j++){
        const f=j/2-1;
        stalk(248+f*34,506,f*127+rand()*24-9,361-Math.abs(f)*75+rand()*64,1.51,.18,colors[3],true);
      }
      if(id===2)for(let j=0;j<12;j++){
        const d=rand()-.5;
        stalk(255+d*111,505,d*322,140+rand()*165,1.7,.18,colors[2],false);
      }
      if(id===3)for(let j=0;j<13;j++){
        const x=94+rand()*324,y=400+rand()*70,dx=rand()*53-26;
        stalk(x,504,dx,506-y,2.5,.4,colors[1],false);
        for(let i=0;i<3;i++){
          const a=i*2.09;
          oval(x+dx+Math.sin(a)*8,y+Math.cos(a)*8,8,11,-a,i===2?'#799137':'#8c9a4c');
        }
      }
      // Sparse tiny off-white flowers above the clover.
      if(id===3)for(let j=0;j<3;j++){
        const x=118+rand()*237,y=301+rand()*87;
        stalk(x+19,504,-19,504-y,1.5,.4,colors[4],false);
        for(let i=0;i<5;i++){
          const a=i*1.257;
          oval(x+Math.sin(a)*4.3,y+Math.cos(a)*4.3,1.9,3.5,-a,'#ded1a6');
        }
        oval(x,y,2,2,0,'#c09840');
      }
      g.restore();
    }
    // White atlas patch for the folded foreground blades.
    g.fillStyle='white';g.fillRect(1,1,25,25);
    const map=new T.CanvasTexture(c);map.premultiplyAlpha=true;map.anisotropy=2;return map;
  }
  function clump(T,geometry,rank){
    const p=[],uv=[],colors=[],idx=[],cards=[2,3,3,4][rank];
    const bands=rank>=2?2:1;
    for(let i=0;i<cards;i++){
      const angle=Math.PI*i/cards+.08*i,dx=Math.cos(angle),dz=Math.sin(angle);
      const k=p.length/3,cell=[0,2,1,3][i];
      for(let j=0;j<=bands;j++){
        const t=j/bands,off=(i%2?.046:-.052)+t*t*.054;
        for(const side of [-1,1]){
          const x=side*.592;
          p.push(x*dx+off*dz,t*.80-.012,x*dz-off*dx);
          uv.push(((cell%2)+.5+side*.442)/2,(1-(cell>>1)+.012+.975*t)/2);
          const light=.43+.53*t;
          colors.push(light,light,light);
        }
        if(j){const b=k+(j-1)*2;idx.push(b,b+1,b+2,b+1,b+3,b+2);}
      }
    }
    if(rank===3)for(let i=0;i<4;i++){
      const a=i*2.399,x=Math.cos(a),z=Math.sin(a),k=p.length/3;
      for(const [t,h,r] of [[.06,-.01,.010],[.124,.225,.007],[.27,.33,.0001]]){
        for(const side of [-1,1]){
          p.push(x*t-z*r*side,h,z*t+x*r*side);
          uv.push(.012,.988);
          colors.push(.052+h*.39,.068+h*.43,.016+h*.12);
        }
      }
      idx.push(k,k+1,k+2,k+1,k+3,k+2,k+2,k+3,k+4);
    }
    const group=geometry(p,idx,uv,colors),norm=group.attributes.normal;
    for(let i=0;i<norm.count;i++)norm.setXYZ(i,0,1,0);
    group.name='field-grass-'+rank;return group;
  }
  function dressGrass(T,m){
    m.map=grassAtlas(T);m.alphaTest=.19;m.alphaToCoverage=true;
    m.color.setRGB(1,1,1);m.vertexColors=true;
    m.onBeforeCompile=shader=>{
      // The unlit side of a thin blade transmits light. Avoid dark X-shaped planes.
      shader.vertexShader='varying float eyeRange, grassFilter;\n'+shader.vertexShader
        .replace('#include <project_vertex>',`
          #include <project_vertex>
          eyeRange=length(mvPosition.xyz);
          // Reference FOV 75 degrees. Magnified grass retains individual stems.
          grassFilter=smoothstep(5.,28.,eyeRange*1.303/projectionMatrix[1][1]);
        `)
        .replace('#include <uv_vertex>',`
        #include <uv_vertex>
        #ifdef USE_INSTANCING
          float variant=mod(floor(15.7*abs(instanceMatrix[3].x)+6.8*abs(instanceMatrix[3].z)),4.);
          if(uv.x>.02 || uv.y<.96){
            vec2 tile=vec2(mod(variant,2.),floor(variant*.5));
            vUv=mod(uv+tile*.5,1.);
            if(vUv.x>.5 && vUv.y>.5 && abs(instanceMatrix[1].y)<.865)vUv.x-=.5;
            if(variant>1.5)vUv.x=floor(vUv.x*2.)*.5+.5-mod(vUv.x,.5);
          }
        #endif
      `);
      shader.fragmentShader='varying float eyeRange, grassFilter;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          // Prefilter subpixel stems before alpha-to-coverage. Recover pigment
          // from the premultiplied mip without black fringes or bright specks.
          vec4 blade=texture2D(map,vUv,1.18*grassFilter);
          float coverage=smoothstep(.061,.48+.08*grassFilter,blade.a)*(1.-smoothstep(48.,85.,eyeRange));
          if(coverage<.035) discard;
          vec3 pigment=blade.rgb/max(blade.a,.25-.14*grassFilter);
          pigment=mix(pigment,vec3(.46,.51,.24),.32*grassFilter);
          diffuseColor.rgb*=min(pigment*pigment,vec3(1.))*vec3(.72,.69,.79);
          diffuseColor.a=coverage;
        `)
        .replace('#include <alphatest_fragment>','')
        .replace('( gl_FrontFacing ) ? vIndirectFront : vIndirectBack','vIndirectFront')
        .replace('( gl_FrontFacing ) ? vLightFront : vLightBack','vLightFront');
    };
    m.customProgramCacheKey=()=> 'meadow-stems-v2';
  }
  ns.woodland={habitat,soil,clump,dressGrass,specimen,hash,noise,smooth};
})();
