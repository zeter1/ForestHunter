// Original low-poly sculpted shopkeepers. Y-up, +Z faces the customer.
// Rigid articulated clothing panels; deterministic geometry and vertex colour.
// Only named joints change matrices; static shop fittings stay cached.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  const profiles=[
    {height:1.88,width:1.06,skin:0xb98062,hair:0x49392f,shirt:0x5c6252,vest:0x66442e,pants:0x343b37,boot:0x342b24,iris:0x62766c,style:'armorer'},
    {height:1.79,width:1.13,skin:0xd19c7d,hair:0x795b43,shirt:0x6a4834,vest:0x78643e,pants:0x424139,boot:0x382e28,iris:0x575e43,style:'supplier'},
    {height:1.84,width:.96,skin:0xc79573,hair:0x443a32,shirt:0x52654a,vest:0x384f39,pants:0x435441,boot:0x30352e,iris:0x4c6874,style:'ranger'}
  ];
  // Geometry batches are scoped to a single joint and share a vertex-colour
  // material. Smooth ring surfaces with asymmetric anatomical cross-sections
  // are used instead of stacked primitive spheres for the body and face.
  function sculpt(T,material){
    const pos=[],col=[],idx=[];
    const color=new T.Color();
    function tube(rings,base,n=16,shape=null){
      const offset=pos.length/3;
      for(let j=0;j<rings.length;j++){
        const [y,rx,rz,cx=0,cz=0]=rings[j];
        for(let i=0;i<n;i++){
          const a=2*Math.PI*i/n,s=Math.sin(a),c=Math.cos(a);
          const v=shape?.(j,a,s,c)||[0,0,0,1];
          pos.push(cx+rx*s+v[0],y+v[1],cz+rz*c+v[2]);
          const shade=(.94+.045*c+.025*Math.cos(i*2.7+j*1.9))*v[3];
          color.setHex(typeof base==="function"?base(j,a,s,c):base).convertSRGBToLinear().multiplyScalar(shade);
          col.push(color.r,color.g,color.b);
          if(j<rings.length-1){
            const k=offset+j*n+i,l=offset+j*n+(i+1)%n;
            idx.push(k,l,k+n,l,l+n,k+n);
          }
        }
      }
      // Cap the rings with centre vertices, avoiding open cloth/body surfaces.
      for(const end of [0,rings.length-1]){
        const [y,,,x=0,z=0]=rings[end],k=pos.length/3;
        pos.push(x,y,z);color.setHex(typeof base==="function"?base(end,0,0,1):base).convertSRGBToLinear().multiplyScalar(.9);col.push(color.r,color.g,color.b);
        for(let i=0;i<n;i++){
          const a=offset+end*n+i,b=offset+end*n+(i+1)%n;
          if(end===0)idx.push(k,b,a);else idx.push(k,a,b);
        }
      }
    }
    function oval(x,y,z,rx,ry,rz,base,n=12){
      const rings=[];
      for(let i=0;i<=8;i++){const a=-Math.PI/2+Math.PI*i/8,r=Math.max(.015,Math.cos(a));rings.push([y+ry*Math.sin(a),rx*r,rz*r,x,z]);}
      tube(rings,base,n);
    }
    function panel(points,base){
      const off=pos.length/3;color.setHex(base).convertSRGBToLinear();
      for(const p of points){pos.push(...p);col.push(color.r,color.g,color.b);}
      for(let i=1;i<points.length-1;i++)idx.push(off,off+i,off+i+1);
    }
    function finish(parent,name){
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
      const mesh=new T.Mesh(g,material);mesh.name=name;mesh.receiveShadow=true;parent.add(mesh);return mesh;
    }
    return {tube,oval,panel,finish};
  }
  function joint(T,parent,name,x,y,z){
    const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
  }
  function setPose(node,x=0,y=0,z=0){
    node.rotation.set(x,y,z);node.updateMatrix();
  }
  ns.createShopkeeper=(T,id)=>{
    const p=profiles[id-1];if(!p)throw new RangeError('shopkeeper profile');
    const root=new T.Group();root.name='shopkeeper-'+p.style;
    const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide});
    const clothMaterial=material.clone();
    // Object-space textile pattern: no texture download, deterministic, and
    // antialiases out as the material is viewed at a distance.
    clothMaterial.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vKeeperCloth;').replace('#include <begin_vertex>','#include <begin_vertex>\nvKeeperCloth=position;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vKeeperCloth;').replace('#include <color_fragment>',String.raw`#include <color_fragment>
        vec3 cloth=vKeeperCloth*vec3(440.,440.,440.);
        float weave=sin(cloth.x)*sin(cloth.y)+.4*sin(cloth.z+cloth.y);
        float fade=1.-smoothstep(.65,3.,length(fwidth(cloth)));
        float broad=sin(vKeeperCloth.y*83.+sin(vKeeperCloth.x*42.)*2.);
        diffuseColor.rgb*=1.+weave*.055*fade+broad*.025;
      `);
    };
    clothMaterial.customProgramCacheKey=()=> 'keeper-textile-v1';
    const k=p.height/1.84,w=p.width;
    root.scale.set(w,k,1);
    // Anatomical feet, trousers, belt and coat. Soles sit at local Y=0.
    const legs=sculpt(T,clothMaterial);
    for(const side of [-1,1]){
      const x=side*.102;
      legs.tube([[0,.078,.115,x,.038],[.025,.082,.14,x,.048],[.069,.077,.135,x,.047],[.12,.068,.084,x,0],[.20,.067,.068,x,-.01]],p.boot);
      legs.tube([[.16,.071,.071,x,-.005],[.26,.078,.077,x,0],[.40,.079,.081,x,.008],[.51,.086,.091,x,0],[.61,.093,.092,x,-.008],[.75,.11,.105,x,0],[.91,.121,.11,side*.091,0]],p.pants,18,(j,a,s,c)=>[0,0,.003*Math.cos(a*5+j),1]);
      // Boot cuff and stitched toe ridge.
      legs.tube([[.145,.071,.072,x,0],[.18,.073,.073,x,0]],0x4c4335);
      for(let i=0;i<3;i++)legs.oval(x,.092+i*.018,.072-i*.019,.041,.004,.006,0x92816b,8);
    }
    legs.tube([[.79,.188,.113],[.88,.21,.128],[.96,.183,.112]],p.pants,24);
    legs.finish(root,'keeper-legs');
    const torso=joint(T,root,'keeper-spine',0,.91,0),body=sculpt(T,clothMaterial);
    // One closed torso shell, with sewn garment colour regions. This avoids
    // the intersecting shirt/vest shells seen in r19 screenshots.
    const rings=[[-.05,.184,.111],[-.015,.187,.116],[.046,.185,.119],[.055,.186,.121],[.13,.193,.126],[.25,.214,.132],[.36,.231,.137],[.44,.241,.124],[.49,.244,.114],[.54,.199,.097],[.59,.091,.077]];
    const surfaceColor=(j,a,s,c)=>{
      const y=rings[j][0];
      if(y<.046)return 0x41362c;
      if(y>.49)return id===2?0x9b8060:p.shirt;
      // Open collar and shirt sleeves; apron/vest remains on torso.
      if(y>.34&&c>.2&&Math.abs(s)<(y-.34)*3.1)return p.shirt;
      if(id===1&&c<-.1)return p.shirt;
      return p.vest;
    };
    body.tube(rings,surfaceColor,48,(j,a,s,c)=>[0,0,.0015*Math.cos(a*11+j),1]);
    function surfaceZ(y,x){
      let j=0;while(j<rings.length-2&&rings[j+1][0]<y)j++;
      const a=rings[j],b=rings[j+1],f=Math.max(0,Math.min(1,(y-a[0])/(b[0]-a[0])));
      const rx=a[1]+(b[1]-a[1])*f,rz=a[2]+(b[2]-a[2])*f;
      return rz*Math.sqrt(Math.max(.02,1-(x/rx)**2));
    }
    // Tessellate small patches onto the curved garment with positive offset.
    // These are stitched pocket panels, not another intersecting vest shell.
    function patch(x0,x1,y0,y1,color,offset=.006){
      for(let i=0;i<6;i++)for(let j=0;j<4;j++){
        const a=x0+(x1-x0)*i/6,b=x0+(x1-x0)*(i+1)/6;
        const c=y0+(y1-y0)*j/4,d=y0+(y1-y0)*(j+1)/4;
        body.panel([[a,c,surfaceZ(c,a)+offset],[b,c,surfaceZ(c,b)+offset],[b,d,surfaceZ(d,b)+offset],[a,d,surfaceZ(d,a)+offset]],color);
      }
    }
    body.oval(0,.01,surfaceZ(.01,0)+.006,.038,.023,.009,0xa18b61);
    for(const side of [-1,1]){
      const x=side*.105;
      patch(x-.055,x+.055,.16,.265,p.shirt);
      patch(x-.061,x+.061,.262,.286,0x89765a,.009);
      patch(x-.05,x+.05,.164,.174,0x73634c,.009);
      if(id===1){const a=side*.137;patch(a-.013,a+.013,.08,.42,0x94734c);}
      if(id===2){patch(x-.047,x+.047,.31,.375,0x645239);patch(x-.05,x+.05,.374,.39,0x9b8060,.009);}
    }
    for(let i=0;i<4;i++){const y=.12+i*.079;body.oval(0,y,surfaceZ(y,0)+.007,.009,.009,.006,0x9b8968,8);}
    if(id===3){patch(-.17,-.065,.36,.418,0x9a946b);body.oval(-.116,.39,surfaceZ(.39,-.116)+.011,.023,.017,.004,0x38503c);}
    body.finish(torso,'keeper-clothing');
    const head=joint(T,torso,'keeper-head',0,.61,0),face=sculpt(T,material);
    face.tube([[-.08,.063,.064],[.045,.066,.071],[.075,.079,.08]],p.skin,20);
    const headRings=[[.018,.044,.052,0,.021],[.04,.074,.075,0,.013],[.071,.09,.085,0,.006],[.102,.098,.092,0,.002],[.128,.104,.094],[.157,.101,.092],[.187,.098,.088],[.216,.094,.084],[.244,.075,.069],[.265,.04,.039],[.272,.009,.009]];
    face.tube(headRings,p.skin,40,(j,a,s,c)=>{
      const front=Math.max(0,c),nose=(j===3?.016:j===4?.031:j===5?.023:j===6?.004:0)*Math.pow(front,55);
      const cheek=(j===3||j===4)?.008*Math.exp(-Math.pow((Math.abs(s)-.55)*6,2))*front:0;
      const socket=j===5?-.009*Math.exp(-Math.pow((Math.abs(s)-.42)*10,2))*front:0;
      return [0,0,nose+cheek+socket,1-.085*Math.pow(Math.abs(s),2)];
    });
    for(const side of [-1,1]){
      face.oval(side*.102,.128,-.003,.018,.033,.019,p.skin);
      face.oval(side*.111,.127,.009,.008,.021,.009,0x95634e);
      // Narrow recessed eyes, iris, lids and eyebrows; not floating spheres.
      const x=side*.042;
      face.oval(x,.155,.084,.024,.009,.009,0x6c4a3e,12);
      face.oval(x,.155,.092,.016,.0057,.004,0xb7ac94,12);
      face.oval(x,.155,.096,.006,.0057,.003,p.iris,10);
      face.oval(x,.155,.098,.003,.0038,.002,0x25231f,8);
      face.oval(x,.171,.087,.024,.0036,.006,p.hair,12);
      face.oval(side*.014,.109,.108,.008,.004,.004,0x805242,8);
    }
    face.oval(0,.077,.086,.031,.005,.007,0x815344,16);
    face.oval(0,.070,.084,.022,.005,.006,0xb87e68,12);
    // Hair cap and sideburns; profile-specific beard or cap.
    face.tube([[.183,.098,.091,0,-.008],[.21,.101,.093,0,-.006],[.247,.084,.077],[.274,.038,.043],[.279,.006,.008]],p.hair,28,(j,a,s,c)=>[0,.002*Math.sin(a*13),0,1]);
    for(const side of [-1,1])face.oval(side*.091,.156,-.02,.011,.036,.035,p.hair);
    if(id===1){
      face.tube([[.019,.044,.056,0,.023],[.042,.076,.079,0,.016],[.055,.084,.083,0,.007]],0x65584d,28);
      face.oval(0,.092,.097,.035,.008,.006,0x65584d,16);
    }
    if(id===2){
      face.tube([[.205,.108,.101],[.234,.109,.101],[.273,.092,.086],[.291,.052,.054],[.296,.009,.009]],0x6a5744,28);
      face.tube([[.205,.109,.102],[.225,.111,.103]],0x9a8161,28);
    }
    if(id===3){
      face.tube([[.205,.105,.102],[.231,.107,.103],[.261,.09,.085],[.271,.064,.064]],0x3e5640,28);
      face.oval(0,.207,.10,.10,.009,.074,0x354735,24);
    }
    face.finish(head,'keeper-face');
    const arms=[];
    for(const side of [-1,1]){
      const upper=joint(T,torso,side<0?'keeper-upper-left':'keeper-upper-right',side*.227,.47,0);
      const up=sculpt(T,clothMaterial);
      up.tube([[-.25,.052,.057],[ -.20,.064,.067],[-.11,.083,.073],[-.03,.085,.081],[.033,.067,.067]],p.shirt,18);
      up.finish(upper,'keeper-sleeve');
      const lower=joint(T,upper,'keeper-elbow',0,-.24,0),lo=sculpt(T,material);
      lo.tube([[-.22,.046,.048],[-.19,.049,.05],[-.10,.058,.06],[0,.057,.06]],p.shirt,16);
      lo.tube([[-.225,.048,.049],[-.193,.051,.052]],p.vest,16);
      lo.tube([[-.325,.034,.023,0,.008],[-.305,.047,.03,0,.005],[-.266,.046,.03],[-.218,.031,.029]],p.skin,16);
      for(let i=0;i<4;i++)lo.oval((i-1.5)*.019,-.321,.009,.009,.028,.017,p.skin,8);
      lo.oval(-side*.045,-.275,.017,.016,.028,.019,p.skin,10);
      lo.finish(lower,'keeper-forearm-hand');arms.push({upper,lower,side});
    }
    const model={root,torso,head,arms,phase:id*1.7,time:0,accumulator:0,attention:0,look:0,greeting:0,mode:'idle',updates:0};
    ns.poseShopkeeper(model,false,0);
    return model;
  };
  ns.poseShopkeeper=(m,reduced,dt)=>{
    const t=m.time+m.phase,b=reduced?0:Math.sin(t*2.1),s=reduced?0:Math.sin(t*.89);
    const g=reduced?0:Math.sin(Math.PI*Math.min(1,m.greeting/1.25));
    setPose(m.torso,.012*b-.018*g,.10*m.look,.013*s);
    setPose(m.head,.025*b+.15*g,.62*m.look,.035*s*(1-m.attention));
    for(const {upper,lower,side} of m.arms){
      setPose(upper,-.025-.025*m.attention-(side===1?.035*g:0),0,side*(.14+.025*s)+(side===1?.12*g:0));
      setPose(lower,-.105-.025*b-(side===1?.055*g:0),0,side===1?-.22*g:0);
    }
    m.updates++;
  };
  ns.updateShopkeeper=(m,dt,player,near,reduced)=>{
    m.time+=dt;m.accumulator+=dt;
    // Nearby interactions update at simulation cadence, remote shops at 2 Hz.
    const interval=near?0:.5;
    if(m.accumulator<interval)return;
    const elapsed=m.accumulator;m.accumulator=0;
    const f=1-Math.exp(-elapsed*6),target=near?1:0;
    m.attention=reduced?target:m.attention+(target-m.attention)*f;
    const yaw=near?Math.max(-1,Math.min(1,Math.atan2(player.x-m.root.parent.position.x-m.root.position.x,player.z-m.root.parent.position.z-m.root.position.z))):0;
    m.look=reduced?yaw:m.look+(yaw-m.look)*f;
    m.greeting=Math.max(0,m.greeting-elapsed);
    if(!m.greeting&&m.mode==='farewell')m.mode='idle';
    ns.poseShopkeeper(m,reduced,elapsed);
  };
  ns.greetCustomer=(m,reduced)=>{
    m.attention=1;m.greeting=reduced?0:1.25;
  };
  ns.shopkeeperTrade=(m,open,reduced)=>{
    m.mode=open?'trade':'farewell';m.greeting=reduced?0:1.25;m.attention=1;
    // The trade overlay pauses gameplay; set a real pose immediately.
    if(!reduced){m.greeting=.78;ns.poseShopkeeper(m,false,0);}
    else ns.poseShopkeeper(m,true,0);
  };
})();
