// Render-only layers. All ages are advanced by the active game clock.
(()=>{
  'use strict';
  // A sphere only bounds the integral. The density, illumination and cooling
  // are evaluated in the same 3D space for every camera, including the scope.
  const vertex=`
    varying vec3 eye,edge;
    void main(){
      eye=(cameraPosition-modelMatrix[3].xyz)/length(modelMatrix[0].xyz);
      edge=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`;
  const fragment=`
    varying vec3 eye,edge;
    uniform sampler2D field;
    uniform float age,seed,samples,fade,floorY,detail,wind;
    uniform vec3 lightDir;
    uniform float fragmentFire,blast;
    // A tile stores neighbouring slices in R/G. One bilinear fetch plus
    // interpolation in Z reconstructs smooth value noise on WebGL 1 and 2.
    float noise3(vec3 p){
      vec3 cell=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      vec2 uv=cell.xy+vec2(37.,17.)*cell.z+f.xy;
      vec2 n=texture2D(field,(uv+.5)/256.).rg;
      return mix(n.r,n.g,f.z);
    }
    float smokeField(vec3 p){
      const mat3 turn=mat3(.00,.80,.60,-.80,.36,-.48,-.60,-.48,.64);
      float n=.47*noise3(p);
      p=turn*p*2.08+vec3(3.2,1.8,5.7);
      n+=.28*noise3(p);
      p=turn*p*2.15+1.93;
      n+=.16*noise3(p);
      if(detail>0.)n+=.09*noise3(turn*p*2.1);
      else n+=.045;
      return n;
    }
    float lobe(vec3 q,vec3 centre,float r){
      vec3 d=q-centre;
      return r-sqrt(dot(d,d));
    }
    float density(vec3 p,vec3 drift,float plume,out float raw){
      // The central column rises into a cap. Curl outer material over the rim.
      vec3 q=p;
      float radius=length(p.xz);
      float bend=plume*(.08-radius*.19);
      q.y-=bend;
      q.xz*=1.-.36*plume*q.y;
      if(blast>0.){
        // Hot gas rolls over the colder, narrower column. Break up the
        // silhouette differently on each detonation without more noise taps.
        q.xz+=vec2(sin(seed),cos(seed))*q.y*(.14+.24*plume);
        q.y*=1.-.18*plume;
        if(blast>1.)q.xz*=1.+.38*q.y*(1.-plume);
      }
      float shape=.53-length(q*vec3(1.,.96,1.));
      shape=max(shape,lobe(q,vec3(.39,.06,-.10),.316));
      shape=max(shape,lobe(q,vec3(-.34,.12,.19),.346));
      shape=max(shape,lobe(q,vec3(.11,.18,.33),.312));
      shape=max(shape,lobe(q,vec3(-.12,.28,-.29),.353));
      shape=max(shape,lobe(q,vec3(.12,.40,.04),.292));
      shape=max(shape,lobe(q,vec3(-.27,-.19,-.22),.275));
      vec3 tex=(blast>0.?mix(p,q,.32):q)*4.85+drift;
      // Roll the plume in local eddies, leaving no radial seam on its axis.
      tex.y+=radius*.73;
      tex.xz+=p.xz*(.65*sin(q.y*5.+age*1.6));
      if(detail>0.){
        float curl=noise3(tex*.73+vec3(2.,age*.38,5.))-.5;
        tex+=vec3(curl,.65*curl,-curl)*1.24;
      }
      raw=smokeField(tex);
      if(blast>0.)shape+=(raw-.56)*.27-.055*plume;
      return min(shape+(raw-.5)*1.04,(.98-length(p))*2.);
    }
    void main(){
      vec3 ray=normalize(edge-eye);
      float along=dot(eye,ray);
      float disc=along*along-dot(eye,eye)+1.;
      if(disc<=0.)discard;
      float reach=sqrt(disc);
      float start=max(0.,-along-reach),endT=-along+reach;
      if(ray.y<-.00001)endT=min(endT,(floorY-eye.y)/ray.y);
      if(ray.y>.00001)start=max(start,(floorY-eye.y)/ray.y);
      if(endT<=start)discard;
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float dt=(endT-start)/samples;
      float plume=smoothstep(.03,1.65,age);
      vec3 drift=vec3(seed,-.93*age-1.6*plume,seed*.45);
      float cooling=smoothstep(.03,.94,age);
      vec4 acc=vec4(0.);
      for(int i=0;i<44;i++){
        if(float(i)>=samples||acc.a>.992)break;
        vec3 p=eye+ray*(start+(float(i)+.33+.34*jitter)*dt);
        #ifdef GROUND_FIRE
        float h=max(0.,p.y+.25);
        vec2 base=p.xz-vec2(1.,.37)*wind*h*h;
        // A rounded base surrounds a moving fragment, never a floating disc.
        float wood=step(1.5,fragmentFire);
        float root=min(0.,p.y+.25);
        float r=length(vec3(base*(1.+wood*.56),min(1.,fragmentFire)*root*mix(1.9,3.8,wood)));
        if(r>.83||h>1.17)continue;
        vec3 flow=vec3(base.x*5.+seed,h*2.7-age*3.1,base.y*5.-seed);
        flow.xz+=h*vec2(sin(flow.y+base.y*7.),cos(flow.y*.74+base.x*6.))*.56;
        float n=smokeField(flow);
        float bed=noise3(vec3(base*5.,seed));
        float fuel=.58-.38*r-.61*r*r+.51*(bed-.48)+(n-.5)*1.29-h*.79;
        fuel+=wood*(.11*h-.08+.58*(n-.5)+.39*(bed-.5)+.92*root);
        float ash=smoothstep(.28,.65,h)*smoothstep(.42,.73,n)*max(.0,1.-1.6*r)*.26;
        float envelope=smoothstep(.0,.19,min(.82-r,.99-length(p)));
        float flame=smoothstep(.0,.32,fuel);
        float optical=(flame+ash)*fade*envelope;
        if(optical<.001)continue;
        vec3 colour=mix(vec3(.82,.034,.001),vec3(2.5,.51,.012),smoothstep(.04,.31,fuel));
        colour=mix(colour,vec3(3.4,1.9,.52),smoothstep(.26,.65,fuel));
        colour=mix(vec3(.09,.076,.068),colour,flame/(flame+ash));
        #else
        float n;
        float d=density(p,drift,plume,n);
        if(d<-.054)continue;
        float optical=smoothstep(-.054,.095,d)*fade;
        // A second density sample toward the sun darkens the inner folds.
        float shadow=0.;
        if(detail>0.){
          float other;
          shadow=density(p+lightDir*.155,drift,plume,other);
        }else shadow=d-.15*dot(lightDir,p);
        float light=exp(-max(0.,shadow)*10.);
        vec3 soot=mix(vec3(.016,.014,.014),vec3(.295,.278,.253),
                       light*(.58+.42*n)*(.8+.34*p.y));
        float hot=clamp(.65+d*1.22-.63*length(p)+1.68*(n-.5)-cooling*1.51,0.,1.);
        if(blast>0.){
          float fire=1.-smoothstep(.06,.85,age);
          float fold=smoothstep(.15,.83,n);
          float soil=step(1.5,blast)*(1.-smoothstep(-.45,.47,p.y));
          soot*=mix(vec3(.86,.88,.92),vec3(.86,.66,.49),soil);
          soot+=vec3(.47,.092,.012)*fire*fire*fold*(1.-light);
          hot=clamp(hot+.37*fire*(.43+.75*fold)-.14*p.y,0.,1.);
          optical*=mix(.45,1.,fold)*(1.-.28*plume);
        }
        vec3 flame=mix(vec3(.43,.012,.001),vec3(1.7,.22,.006),smoothstep(.20,.60,hot));
        flame=mix(flame,vec3(3.6,2.1,.69),smoothstep(.60,.99,hot));
        vec3 colour=mix(soot,flame,smoothstep(.24,.54,hot));
        colour+=vec3(.27,.044,.006)*(1.-cooling)*exp(-4.*length(p));
        #endif
        float opacity=(1.-exp(-optical*dt*11.5))*(1.-acc.a);
        acc+=vec4(colour*opacity,opacity);
      }
      if(acc.a<.004)discard;
      gl_FragColor=vec4(acc.rgb/acc.a,acc.a);
      #include <encodings_fragment>
    }`;

  function volumePool(T,scene,random,groundHeight){
    const data=new Uint8Array(256*256*4);
    for(let i=0;i<data.length;i+=4)data[i]=Math.floor(random()*256);
    for(let y=0;y<256;y++)for(let x=0;x<256;x++)
      data[(y*256+x)*4+1]=data[(((y+17)&255)*256+((x+37)&255))*4];
    const field=new T.DataTexture(data,256,256,T.RGBAFormat);
    field.wrapS=field.wrapT=T.RepeatWrapping;
    field.magFilter=field.minFilter=T.LinearFilter;field.needsUpdate=true;
    const geo=new T.SphereGeometry(1.025,24,16),view=new T.Vector3();
    function createVolume(fire){
      const u={age:{value:0},field:{value:field},seed:{value:0},fade:{value:1},
        wind:{value:0},fragmentFire:{value:0},blast:{value:0},
        lightDir:{value:new T.Vector3(.5,.8,.34).normalize()},
        floorY:{value:-1},samples:{value:24},detail:{value:1}};
      const mesh=new T.Mesh(geo,new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
        defines:fire?{GROUND_FIRE:1}:{},uniforms:u,transparent:true,depthWrite:false,toneMapped:false}));
      mesh.visible=false;mesh.name=fire?'grom-fire':'grom-volume';
      mesh.renderOrder=fire?4:5;mesh.raycast=()=>{};scene.add(mesh);
      return {mesh,u,age:0,origin:new T.Vector3()};
    }
    const pool=Array.from({length:5},()=>createVolume(false));
    // Independent slots keep rapid impacts from evicting large explosions.
    const impacts=Array.from({length:3},()=>{
      const p=createVolume(false);
      p.mesh.name='upgrade-burst';
      return p;
    });
    function impact(point,rank,seed,floor){
      if(impacts.some(p=>p.mesh.visible&&p.age<.055&&p.origin.distanceToSquared(point)<.81))return false;
      const p=impacts.find(v=>!v.mesh.visible)||impacts.reduce((a,b)=>a.age>b.age?a:b);
      p.origin.copy(point);p.floor=floor;p.age=p.drift=0;p.rank=rank;
      p.life=rank===0?.48:1.16;p.u.seed.value=seed*75;
      p.mesh.visible=true;
      return true;
    }
    function updateImpacts(dt,camera,wind,reduced,heat){
      if(!dt)camera.getWorldPosition(view);
      let newest=null;
      for(const p of impacts){
        const {mesh,u}=p;if(!mesh.visible)continue;
        const t=p.age+=dt;
        if(t>=p.life){mesh.visible=false;continue;}
        const dist=view.distanceTo(p.origin);
        const span=dist/camera.projectionMatrix.elements[5];
        const near=T.MathUtils.smoothstep(span,.42,2.4);
        const rank=reduced?0:p.rank;
        const size=Math.min(.18+.43*(1-Math.exp(-t*24))+.17*t,span*.29);
        p.drift+=dt*wind*Math.min(.42,t);
        mesh.position.copy(p.origin);
        mesh.position.x+=p.drift;mesh.position.z+=p.drift*.37;
        mesh.position.y+=t*.49;
        mesh.scale.setScalar(Math.max(.01,size));
        u.floorY.value=Math.max(-1,(p.floor-mesh.position.y)/Math.max(size,.01));
        u.age.value=t<.3?t*3.2:.96+(t-.3)*.84;
        u.detail.value=rank===2&&near>.55&&t<.32?1:0;
        u.samples.value=rank===0?9:u.detail.value?20:13;
        // Draw the newest core over lingering smoke during bursts.
        mesh.renderOrder=6-t;
        const flame=1-T.MathUtils.smoothstep(t,.055,.25);
        const smoke=.048*(1-t/p.life)**2;
        u.fade.value=(flame*.53+smoke)*(.21+.79*near)*(reduced?.35:1);
        if(rank===2&&t<.22&&near>.3&&(!newest||t<newest.age))newest=p;
      }
      if(newest&&heat&&!heat.w){
        const uv=screenImpact.copy(newest.origin).project(camera);
        const t=newest.age;
        if(uv.z>0&&uv.z<1)heat.set(.5+.5*uv.x,.5+.5*uv.y,.32+2.18*t,
          Math.min(.13,(.24+t*2)/view.distanceTo(newest.origin)));
      }
    }
    const screenImpact=new T.Vector3();
    const fires=Array.from({length:26},()=>createVolume(true));
    const glow=new T.PointLight(0xff731c,0,4.6);
    glow.name='grom-firelight';scene.add(glow);
    const fireLight=new T.Vector3();
    let fireIntensity=0;
    function syncLight(pulse){
      const light=pulse?.light;
      glow.color.setHex(light?light.color.getHex():0xff731c);
      glow.position.copy(light?light.position:fireLight);
      glow.distance=light?light.distance:4.6;
      glow.intensity=light?light.intensity:fireIntensity;
    }
    const burnTime=20;
    function ignite(point,rank,piece=null){
      const p=(!piece&&fires.find(v=>v.mesh.visible&&!v.piece&&v.origin.distanceToSquared(point)<.64))
        ||fires.find(v=>!v.mesh.visible)||fires.reduce((a,b)=>a.age>b.age?a:b);
      p.origin.copy(point);p.rank=rank;p.age=0;p.piece=piece;
      p.u.fragmentFire.value=piece?.timber?2:piece?1:0;
      p.u.seed.value=random()*75;p.u.floorY.value=piece?-.8:-.25;
      p.mesh.position.copy(point);p.mesh.visible=true;
      p.u.age.value=0;p.u.fade.value=0;
    }
    function ignitePieces(pieces){
      for(const piece of pieces)ignite(piece.mesh.position,1,piece);
    }
    function forgetPieces(pieces){
      for(const p of fires)if(p.piece&&pieces.includes(p.piece)){p.mesh.visible=false;p.piece=null;}
    }
    function faceCamera(mesh,dist){
      // When the eye crosses the boundary render the exit face instead.
      mesh.material.side=dist<1.09?T.BackSide:T.FrontSide;
      mesh.material.depthTest=dist>=1.09;
    }
    function start(point,ground,rank,rain,secondary){
      const p=pool.find(v=>!v.mesh.visible)||pool.reduce((a,b)=>a.age>b.age?a:b);
      p.origin.copy(point);p.age=0;p.drift=0;p.ground=ground;
      p.rank=rank;p.life=[2.5,6.2,8.5,10][rank]*(1-.29*rain);
      p.gain=secondary?.64:1;
      p.mesh.visible=true;p.mesh.position.copy(point);p.mesh.scale.setScalar(.6*p.gain);
      p.u.age.value=0;p.u.fade.value=1;p.u.seed.value=random()*75;
      p.u.samples.value=[12,22,32,44][rank];p.u.detail.value=rank;
      p.u.floorY.value=ground?-.015:-1;
      p.u.blast.value=ground?2:1;
    }
    function update(dt,camera,wind,reduced){
      camera.getWorldPosition(view);
      let nearest=null,best=24;
      for(const p of fires){
        const {mesh,u}=p;if(!mesh.visible)continue;
        const t=p.age+=dt;
        const duration=p.piece?.timber?p.piece.life:p.piece?7+13*p.piece.size:burnTime;
        if(t>=duration-1e-6){mesh.visible=false;p.piece=null;continue;}
        if(p.piece)p.piece.mesh.getWorldPosition(p.origin);
        else p.origin.y=groundHeight(p.origin.x,p.origin.z);
        const strength=1-T.MathUtils.smoothstep(t,duration-4,duration);
        const size=p.piece ? .16+p.piece.size*.28 : 1;
        const scale=(.6+1.07*strength)*size,dist=view.distanceTo(p.origin);
        mesh.scale.setScalar(scale);mesh.position.copy(p.origin);
        mesh.position.y+=scale*.25;
        faceCamera(mesh,view.distanceTo(mesh.position)/scale);
        const tier=reduced||dist>27?0:dist<3?Math.min(1,p.rank):p.rank;
        u.age.value=t;u.wind.value=Math.min(.48,wind*.37);
        u.fade.value=T.MathUtils.smoothstep(t,.08,.42)*Math.min(1,strength*3)*(reduced?.48:1);
        u.samples.value=[10,16,22,28][tier];u.detail.value=tier;
        if(!reduced&&p.rank>0&&dist<best){nearest=p;best=dist;}
      }
      fireIntensity=0;
      if(nearest){
        const t=nearest.age;
        fireLight.copy(nearest.mesh.position);fireLight.y+=.21;
        fireIntensity=nearest.u.fade.value*(1-T.MathUtils.smoothstep(best,16,24))
          *(2.4+.27*Math.sin(13*t)+.18*Math.sin(21*t));
      }
      for(const p of pool){
        const {mesh,u}=p;if(!mesh.visible)continue;
        const t=p.age+=dt;
        if(t>=p.life-1e-6){mesh.visible=false;continue;}
        const spread=1-Math.exp(-t*9),rise=1-Math.exp(-t*2.4);
        const scale=p.gain*(.6+2.75*spread+.47*Math.sqrt(t));
        p.drift+=dt*wind*rise;
        mesh.position.copy(p.origin);
        mesh.position.x+=p.drift;mesh.position.z+=p.drift*.37;
        mesh.position.y+=p.gain*((p.ground?1.06:.34)*rise+.79*t);
        mesh.scale.setScalar(scale);
        const dist=view.distanceTo(mesh.position)/scale;
        faceCamera(mesh,dist);
        u.age.value=t;
        u.floorY.value=p.ground?(p.origin.y-mesh.position.y)/scale:-1;
        u.fade.value=(1-T.MathUtils.smoothstep(t/p.life,.09,1))**2*(reduced?.5:1);
        const projected=dist/Math.max(1,camera.projectionMatrix.elements[5]);
        const tier=reduced||projected<.95?0:Math.min(p.rank,projected<1.75||t>3?1:3);
        u.samples.value=[12,22,32,44][tier];u.detail.value=tier;
      }
    }
    return {start,impact,updateImpacts,ignite,ignitePieces,forgetPieces,update,syncLight};
  }
  ForestHunter.assets.createGromEffects=(T,scene,environment,smoke)=>{
    let seed=7628,shock=0,heatAge=1;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const heatPoint=new T.Vector3(),screen=new T.Vector3();
    const particles=[];
    const volumes=volumePool(T,scene,random,environment.groundHeight);
    function slot(mesh){
      mesh.visible=false;mesh.raycast=()=>{};scene.add(mesh);
      return {mesh,v:new T.Vector3(),age:0};
    }
    for(let i=0;i<28;i++){
      const m=new T.Sprite(new T.SpriteMaterial({map:smoke,transparent:true,depthWrite:false,toneMapped:false}));
      m.name='grom-cloud';particles.push(slot(m));
    }
    // Thin emissive streaks use a soft alpha edge and follow projected motion.
    const sparks=Array.from({length:24},()=>{
      const mesh=new T.Sprite(new T.SpriteMaterial({map:smoke,transparent:true,
        blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
      mesh.name='upgrade-spark';mesh.renderOrder=7;
      return slot(mesh);
    });
    const projected=new T.Vector3();
    function impact(point,rank,soil,camera,reduced){
      const floor=environment.groundHeight(point.x,point.z);
      if(!volumes.impact(point,rank,random(),floor))return false;
      // A pellet can land after the frame update. Initialise recycled slots before rendering.
      volumes.updateImpacts(0,camera,0,reduced,null);
      const phase=random()*Math.PI*2;
      for(let i=0;i<[3,6,9][rank];i++){
        const s=sparks.find(p=>!p.mesh.visible);if(!s)break;
        const angle=phase+i*2.4,speed=2.9+random()*4.7;
        s.age=0;s.life=.14+random()*.2;s.floor=floor;s.width=0;
        s.v.set(Math.cos(angle)*speed,random()*7.2-2.7,Math.sin(angle)*speed);
        s.mesh.position.copy(point);s.mesh.scale.set(.028,.028,1);
        s.mesh.material.color.setRGB(2.4,1.35,.42);
        s.mesh.material.rotation=0;s.mesh.material.opacity=reduced?.38:1;s.mesh.visible=true;
      }
      if(soil&&rank&&point.y-floor<.73){
        const rain=environment.weather().rainAmount();
        direction.set(point.x,floor+.025,point.z);
        for(let i=0;i<=rank;i++)dust(direction,phase+i*2.4,rain,.28);
      }
      return true;
    }
    function dust(point,t,rain,scale=1){
      const p=particles.find(x=>!x.mesh.visible);if(!p)return;
      const m=p.mesh,speed=3.8+random()*2;
      p.scale=scale;p.age=0;p.life=(.65+random()*.48)*Math.sqrt(scale);
      p.opacity=(.85-.42*rain)*Math.sqrt(scale);
      p.v.set(Math.cos(t)*speed*scale,.15,Math.sin(t)*speed*scale);
      m.position.copy(point);m.position.x+=Math.cos(t)*.55*scale;m.position.z+=Math.sin(t)*.55*scale;
      m.position.y+=.045;
      m.material.rotation=t;m.material.opacity=p.opacity;m.visible=true;
      m.material.color.setHex(0x795335);m.scale.set(.86*scale,.34*scale,1);m.renderOrder=6;
    }
    function streak(point,velocity,life,width){
      const s=sparks.find(p=>!p.mesh.visible);if(!s)return;
      s.v.copy(velocity);s.age=0;s.life=life;s.width=width;
      s.floor=environment.groundHeight(point.x,point.z);
      const m=s.mesh;m.position.copy(point);m.scale.set(width,width,1);
      m.material.color.setRGB(1.7,.74,.21);m.material.opacity=.88;m.material.rotation=0;m.visible=true;
    }
    const direction=new T.Vector3();
    function kick(point,axis){
      shock=.14;
      for(let i=0;i<7;i++){
        direction.set(random()-.5,random()-.5,random()-.5).multiplyScalar(3).addScaledVector(axis,3+random()*5);
        streak(point,direction,.07+random()*.09,.013);
      }
    }
    // Bounded debris uses shared geometry and the same game clock as the fire.
    const plank=new T.BoxGeometry(1,1,1,1,1,6),stone=new T.DodecahedronGeometry(.55);
    const corners=plank.attributes.position;
    for(let i=0;i<corners.count;i++){
      const x=corners.getX(i),z=corners.getZ(i);
      corners.setX(i,x*(.88+.12*Math.sin(z*21+x*5)));
    }
    plank.computeVertexNormals();
    const capacity=84;
    // Tapered bark and torn fibres share a single draw. Vary both rings
    // so the split and side branches have irregular silhouettes.
    const bark=new T.CylinderGeometry(.76,1,1,11,1);
    const vertices=bark.attributes.position;
    for(let i=0;i<vertices.count;i++){
      const x=vertices.getX(i),z=vertices.getZ(i),a=Math.atan2(z,x);
      const k=1+.1*Math.sin(a*4)+.04*Math.sin(a*5);
      vertices.setX(i,x*k);vertices.setZ(i,z*k);
      if(vertices.getY(i)>0)vertices.setY(i,.5+.093*Math.sin(5*a));
    }
    bark.computeVertexNormals();
    // Distort a shared clod in local space. All coincident vertices get
    // the same offset, so rotating fragments never expose open seams.
    const clod=new T.IcosahedronGeometry(.52,1),soil=clod.attributes.position;
    for(let i=0;i<soil.count;i++){
      const x=soil.getX(i),y=soil.getY(i),z=soil.getZ(i);
      const s=.85+.21*Math.sin(x*17+y*21-z*13)+.18*Math.cos(11*x+9*z);
      soil.setXYZ(i,(x+.33*y)*s,y*s,(z-.29*x)*s);
    }
    clod.computeVertexNormals();
    const debris=[plank,stone,bark,clod].map(geometry=>{
      const batch=new T.InstancedMesh(geometry,new T.MeshLambertMaterial(),capacity);
      if(geometry===bark)ForestHunter.assets.bindSurface(T,batch.material,'bark',{wet:1});
      // r128 sizes instanceColor from the active count on the first write.
      batch.setColorAt(0,new T.Color());batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      batch.instanceColor.setUsage(T.DynamicDrawUsage);
      batch.name='grom-debris';batch.frustumCulled=false;batch.count=0;batch.raycast=()=>{};
      scene.add(batch);return batch;
    });
    const rubble=Array.from({length:capacity},()=>({
      mesh:new T.Object3D(),v:new T.Vector3(),color:new T.Color(),age:30
    }));
    let cursor=0;
    function cinder(point,t){
      direction.set(.22+.36*Math.sin(29*t),1.6+1.5*random(),.38*Math.cos(34*t));
      streak(point,direction,.27+random()*.31,.018);
    }
    function collapseDust(centre){
      const rain=environment.weather().rainAmount();
      for(let i=0;i<14;i++){
        const a=i*2.39996;
        direction.set(centre.x+Math.cos(a)*3.1,0,centre.z+Math.sin(a)*2.8);
        direction.y=environment.groundHeight(direction.x,direction.z)+.16;
        dust(direction,a,rain);
      }
    }
    function snapTree(point,radius,tree){
      // Old splinters lose their support when the same trunk breaks lower.
      for(const p of rubble)if(p.tree===tree){
        p.tree=null;p.rest=false;p.spin=4;p.v.set(0,-.8,0);
      }
      for(let i=0;i<22;i++){
        const a=i*2.39996,x=Math.cos(a),z=Math.sin(a);
        const p=rubble[cursor++%capacity],m=p.mesh;
        p.batch=debris[2];p.age=0;p.rest=i<12;p.tree=p.rest?tree:null;
        m.position.copy(point);m.rotation.set(0,a,0);m.visible=true;
        if(p.rest){
          const h=radius*(.54+random()*.83);
          m.position.x+=x*radius*.64;m.position.z+=z*radius*.64;
          m.position.y+=h*.13;m.scale.set(radius*.18,h,radius*.12);
          m.rotation.z=-.12-random()*.26;
          p.color.setHex(i%3===0?0xce9852:0x563925);
        }else{
          m.scale.set(.026+random()*.042,.17+random()*.69,.037);
          p.v.set(x*(1+random()*3),1.6+random()*4,z*(1+random()*3));
          p.spin=4+random()*6;
          p.color.setHex(i%2?0x52331c:0x925c36);
        }
      }
    }
    function shakeCrown(point,radius){
      const rain=environment.weather().rainAmount();
      for(let i=0;i<7;i++)dust(point,i*2.39996,rain,Math.min(1,radius*.37));
    }
    function wreck(centre,kind){
      const building=kind==='gazebo'||kind==='tent';
      const rock=kind==='stone',timber=kind==='wood';
      const count=building?36:10;
      for(let i=0;i<count;i++){
        const p=rubble[cursor++%rubble.length],m=p.mesh;
        const a=i*2.4+random()*.5,dx=Math.sin(a),dz=Math.cos(a);
        const radius=random()*(building?3.5:rock?.62:.35);
        const size=.5+random()*.75;
        p.tree=null;p.batch=debris[timber?2:rock?1:0];
        // Reuse the tapered bark mesh for splinters from a fallen trunk.
        if(timber)m.scale.set(.026*size,(.15+.09*(i%4))*size,.043*size);
        else if(rock)m.scale.set(.55*size,.44*size,.62*size);
        else m.scale.set(size*(building?2.45:.76),.12*size,size*.28);
        p.color.setHex(timber?(i%3?0x644127:0xc48c54):rock?0x76746a:i%4===0?0x382a20:0x835338);
        p.color.multiplyScalar(.47+random()*.58);
        m.position.set(centre.x+dx*radius,centre.y+.3+random()*(building?3.2:.6),centre.z+dz*radius);
        m.rotation.set(0,a,0);m.visible=true;
        const speed=.4+random()*(building?3.9:2.8);
        p.v.set(dx*speed,random()*3.2,dz*speed);
        p.age=0;p.rest=false;p.spin=(random()-.5)*8;
      }
    }
    // Soil and bark tumble under gravity, lit by the scene. The same
    // instanced batches serve every impact, including rapid follow-up shots.
    function eject(point,ground,rank,rain){
      const phase=random()*6.28;
      for(let i=0;i<(ground?6+rank*5:3+rank*2);i++){
        const p=rubble[cursor++%capacity],m=p.mesh;
        const a=phase+i*2.4+random()*.4,x=Math.cos(a),z=Math.sin(a);
        const size=.04+.105*random()**2,speed=2+random()*5;
        p.batch=debris[ground?3:2];p.tree=null;p.age=26+random();p.rest=false;p.spin=6+random()*13;
        m.position.copy(point);m.position.y+=.04;
        m.rotation.set(a,random()*6,0);m.visible=true;
        if(ground){
          m.scale.set(size*1.18,size*.62,size*(.52+random()*.47));
          p.color.setHex(i%3?0x2d1f15:0x51412e).multiplyScalar((.54+.43*random())*(1-.45*rain));
          p.v.set(x*speed,1.5+random()*5.6,z*speed);
        }else{
          m.scale.set(size*.21,size*(1.9+random()*1.8),size*.12);
          p.color.setHex(i%4?0x4f301e:0xc49158);
          p.v.set(x*speed,random()*7-1,z*speed);
        }
      }
    }
    function burst(point,ground,rank,tree,secondary=false,firePoint=point){
      const rain=environment.weather().rainAmount();
      volumes.start(point,ground,rank,rain,secondary);
      if(!secondary&&firePoint)volumes.ignite(firePoint,rank);
      if(!rank)return;
      if(ground||tree)eject(point,ground,rank,rain);
      if(ground){
        const phase=random()*6;
        for(let i=0;i<rank*3+4;i++)dust(point,i*2.39996+phase,rain,.65+random()*.68);
      }
      environment.weather().ripple(point);
      if(rank===3){heatPoint.copy(point);heatAge=0;}
      for(let i=0;i<3+rank*3;i++){
        const t=i*2.4+random()*.46,s=6+random()*9;
        direction.set(Math.cos(t)*s,random()*9+(ground?1:-3),Math.sin(t)*s);
        streak(point,direction,.19+random()*.25,.022+random()*.017);
      }
    }
    function update(dt,camera,reduced){
      shock=reduced?0:Math.max(0,shock-dt);
      const wind=environment.weather().windSpeed();
      volumes.update(dt,camera,wind,reduced);
      const heat=environment.volumetric().heat;
      heatAge+=dt;
      heat.w=0;
      if(!reduced&&heatAge<.8){
        screen.copy(heatPoint).project(camera);
        if(screen.z<1&&screen.z>0)heat.set(screen.x*.5+.5,screen.y*.5+.5,heatAge,
          Math.min(.25,2.4/Math.max(1,camera.getWorldPosition(direction).distanceTo(heatPoint))));
      }
      volumes.updateImpacts(dt,camera,wind,reduced,heat);
      for(const s of sparks){
        const m=s.mesh;if(!m.visible)continue;
        const t=(s.age+=dt)/s.life;
        s.v.y-=dt*10;
        m.position.addScaledVector(s.v,dt);
        if(t>=1||m.position.y<s.floor){m.visible=false;continue;}
        const v=projected.copy(s.v).transformDirection(camera.matrixWorldInverse);
        m.material.rotation=Math.atan2(v.y,v.x);
        if(s.width){
          const speed=s.v.length()*.027*Math.hypot(v.x,v.y);
          m.material.opacity=(1-t*t)*(reduced?.28:.89);
          m.material.color.setRGB(1.7,.75-.6*t,.19*(1-t));
          m.scale.set(s.width+speed*(1-t),s.width*(1-.63*t),1);
          continue;
        }
        m.material.opacity=(1-t*t)*(reduced?.38:1);
        m.material.color.setRGB(2.4,1.35-t*1.05,.42*(1-t));
        m.scale.set(.035+.27*Math.hypot(v.x,v.y)*(1-t),.035*(1-.65*t),1);
      }
      for(const p of particles){
        const m=p.mesh;if(!m.visible)continue;
        const t=(p.age+=dt)/p.life;
        if(t>=1){m.visible=false;continue;}
        m.position.addScaledVector(p.v,dt*(1-.66*t));
        m.material.rotation+=dt*.19;m.material.opacity=p.opacity*(1-t)**1.45;
        const size=(.86+3.1*Math.sqrt(t))*(p.scale??1);
        m.scale.set(size,size*.41,1);
      }
      for(const batch of debris)batch.count=0;
      for(const p of rubble){
        const m=p.mesh;if(p.age>=30)continue;
        if((p.age+=dt)>=30){p.tree=null;m.visible=false;continue;}
        if(p.age>28)m.scale.multiplyScalar(Math.max(0,1-dt/(30-p.age+dt)));
        if(!p.rest){
          p.v.y-=12*dt;m.position.addScaledVector(p.v,dt);
          m.rotation.x+=dt*p.spin;m.rotation.z+=dt*3;
          const chip=p.batch===debris[2];
          const y=environment.groundHeight(m.position.x,m.position.z)+(chip?m.scale.x:m.scale.y*.44);
          if(p.v.y<=0&&m.position.y<=y){
            m.position.y=y;m.rotation.x=chip?Math.PI/2:0;m.rotation.z=0;
            p.rest=true;
          }
        }
        m.updateMatrix();
        const i=p.batch.count++;
        p.batch.setMatrixAt(i,m.matrix);p.batch.setColorAt(i,p.color);
      }
      for(const batch of debris){
        batch.visible=batch.count>0;
        if(batch.visible)batch.instanceColor.needsUpdate=batch.instanceMatrix.needsUpdate=true;
      }
    }
    return {kick,burst,impact,update,wreck,snapTree,shakeCrown,collapseDust,cinder,debris,ignitePieces:volumes.ignitePieces,forgetPieces:volumes.forgetPieces,syncLight:volumes.syncLight,shake:()=>shock*.082*Math.sin(shock*98)};
  };
})();
