// Field models. Local +Z is the front. One indexed shell and one close-up pass
// per model, shared by every copy. Dimensions in metres, timber UVs follow grain.
(()=>{
  'use strict';
  const ns=ForestHunter.assets;
  const {sin,cos,PI}=Math,TAU=2*PI;
  const plank=0,bark=1,cloth=2,iron=3,cut=4,stone=5,paint=6,leaf=7,fly=8,shakes=9,slab=10,birch=11;
  const colors=[0xd9d4c6,0xcac9be,0x939672,0x76736b,0xb7a58e,0x958c7c,0xe5e2ca,0x959a6a,
    0xf0f0dd,0xdedbc0,0xf6e8ce,0xe0d8c6];
  const tiles=[[0,0,1024],[1024,0,1024],[0,1024,256],[512,1024,512],[1024,1024,512],[1536,1024,512],
    [0,1280,256],[256,1024,256],[0,1536,512],[512,1536,512],[1024,1536,512],[1536,1536,512]];
  const pair=[-1,1];
  ns.fieldTiles={plank:tiles[plank],bark:tiles[bark],cloth:tiles[cloth],iron:tiles[iron],
    cut:tiles[cut],stone:tiles[stone],paint:tiles[paint],fly:tiles[fly],slab:tiles[slab]};
  function noise(seed){
    let state=seed;
    return ()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  }
  function atlas(T){
    const c=document.createElement('canvas');c.width=c.height=2048;
    const ctx=c.getContext('2d');
    const tex=new T.CanvasTexture(c);tex.forestSharedSurface=true;tex.encoding=T.sRGBEncoding;tex.anisotropy=4;
    function scan(img,k,fallback){
      const [x,y,w]=tiles[k];
      const put=()=>{ctx.drawImage(img,x,y,w,w);tex.needsUpdate=true;};
      ctx.fillStyle=fallback;ctx.fillRect(x,y,w,w);
      if(img?.naturalWidth)put();else img?.addEventListener('load',put,{once:true});
    }
    scan(ns.fieldTimber,plank,'#937960');scan(ns.forestScans?.[2],bark,'#654c3d');scan(ns.forestScans?.[0],stone,'#888879');
    ctx.fillStyle='#f8f8f8';ctx.fillRect(0,1024,512,512);
    function sheet(img,keys){
      function install(){
        const w=img.naturalWidth/2,h=img.naturalHeight/2;
        keys.forEach((k,i)=>{
          const [x,y,size]=tiles[k];
          ctx.drawImage(img,(i%2)*w+5,(i>>1)*h+5,w-10,h-10,x,y,size,size);
        });
        tex.needsUpdate=true;
      }
      if(img.naturalWidth)install();else{
        ctx.fillStyle='#777160';
        for(const k of keys){const [x,y,w]=tiles[k];ctx.fillRect(x,y,w,w);}
        img.addEventListener('load',install,{once:true});
      }
    }
    sheet(ns.fieldSwatches,[cloth,iron,cut,leaf]);
    sheet(ns.fieldCamp,[fly,shakes,slab,birch]);
    return tex;
  }

  function build(T,kind,variant){
    const rand=noise(837+variant*141),data=()=>({xyz:[],uv:[],rgb:[],ix:[],wind:[]});
    const body=data(),trim=data(),sections=[];
    // CPU-only tags per vertex. A single batched shell can contain cloth, posts and stone.
    const impactKinds=[],timbers=[],soundParts=[];
    // Keep the existing render materials, collision surfaces and penetration rules.
    function soundPart(cue,draw){
      const first=body.xyz.length/3;
      draw();
      soundParts.push({first,end:body.xyz.length/3,cue});
    }
    let nextBeam=0,beamId=0;
    // Record contiguous ranges in the shared mesh, without making extra meshes
    // for intact models. Offsets and resting angles are in the object's own frame.
    function fracture(x,z,roll,pitch,delay=0,mode=''){
      sections.push({first:body.xyz.length/3,index:body.ix.length,x,z,roll,pitch,delay,mode});
    }
    let dst=body,breeze=0,shade=1,rainRoof=null;
    const col=new T.Color(),origin=new T.Vector3(),axis=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();
    function detail(fn){const prev=dst;dst=trim;fn();dst=prev;}
    function vertex(p,k,c,x,y,gain=1){
      const [tx,ty,w]=tiles[k],i=dst.xyz.length/3;
      if(dst===body){
        const fabric=k===fly||k===cloth&&kind==='tent';
        impactKinds.push(fabric?'fabric':k===stone?'stone':k===iron||k===paint?'metal':
          k===bark||k===birch?'bark':k===plank||k===slab||k===cut||k===shakes?'wood':null);
        timbers.push(beamId);
      }
      dst.xyz.push(...p);
      dst.uv.push((tx+12+(w-24)*x)/2048,1-(ty+12+(w-24)*y)/2048);
      col.setHex(c??colors[k]).convertSRGBToLinear();
      let f=shade*gain*(.35+.65*Math.min(1,Math.max(0,p[1]*2.2)));
      // Stable, baked-in shelter occlusion, including quality levels without shadow maps.
      if(kind==='gazebo'&&p[1]<2.44){
        f*=.42+.58*Math.min(1,Math.max(0,(p[2]+1.3)*.365));
        const l=Math.max(0,1-Math.hypot(p[0]+.48,p[1]-1.927,p[2]-.774)*.592);
        col.r+=.57*l*l;col.g+=.21*l*l;col.b+=.032*l*l;
      }
      dst.rgb.push(col.r*f,col.g*f,col.b*f);
      // Two linear weights let clipped bullet marks follow each triangle exactly.
      const angle=p[2]*4.8+p[0]*2.7;
      dst.wind.push(breeze?breeze*sin(angle):0,breeze?breeze*cos(angle):0);
      return i;
    }
    function quad(a,b,c,d,k,tint,amount=1){
      const i=vertex(a,k,tint,0,0,amount);
      vertex(b,k,tint,1,0,amount);vertex(c,k,tint,1,1,amount);vertex(d,k,tint,0,1,amount);
      dst.ix.push(i,i+1,i+2,i,i+2,i+3);
    }
    // A bevelled board or a tapered round of timber with independent end grain.
    function beam(a,b,w,h,k=plank,c,n=0,taper=1,mitre=false){
      beamId=dst===body&&(k===bark||k===birch||k===plank||k===slab)?++nextBeam:0;
      origin.fromArray(a);axis.fromArray(b).sub(origin);
      const len=axis.length();axis.normalize();
      if(Math.abs(axis.y)>.999)u.set(1,0,0);else u.set(axis.z,0,-axis.x).normalize();
      v.crossVectors(axis,u);
      const rect=[[-1,-.77],[-.81,-1],[.81,-1],[1,-.77],[1,.77],[.81,1],[-.81,1],[-1,.77]];
      const steps=n||8,s=[],e=[],xy=[],sa=rand()*.45,sb=rand()*.17;
      const shade0=shade;
      shade*=.84+.26*rand();
      for(let i=0;i<steps;i++){
        const p=n?[cos(i*TAU/n),sin(i*TAU/n)]:rect[i];
        xy.push(p);
        const dx=(p[0]*w*u.x+p[1]*h*v.x)*.5,dy=(p[0]*w*u.y+p[1]*h*v.y)*.5,dz=(p[0]*w*u.z+p[1]*h*v.z)*.5;
        // Plumb cut at the ridge. Both slopes end exactly at x=0, so their
        // fascia and soffit faces do not overlap at the join.
        s.push(mitre?[0,a[1]+dy-dx*axis.y/axis.x,a[2]+dz]:[a[0]+dx,a[1]+dy,a[2]+dz]);
        e.push([b[0]+dx*taper,b[1]+dy*taper,b[2]+dz*taper]);
      }
      for(let i=0;i<steps;i++){
        const j=(i+1)%steps,du=n?.85/steps:Math.min(.46,Math.max(.09,i%2?w:h));
        const l=Math.min(.82,Math.max(.15,len*.63)),x=n?.06+i*du:sa;
        const f=!n&&!(i%2)?1.11:1;
        const q=dst.xyz.length/3;
        if(k===birch||k===slab){
          vertex(s[i],k,c,sb,x,f);vertex(s[j],k,c,sb,x+du,f);
          vertex(e[j],k,c,sb+l,x+du,f);vertex(e[i],k,c,sb+l,x,f);
        }else{
          vertex(s[i],k,c,x,sb,f);vertex(s[j],k,c,x+du,sb,f);
          vertex(e[j],k,c,x+du,sb+l,f);vertex(e[i],k,c,x,sb+l,f);
        }
        dst.ix.push(q,q+1,q+2,q,q+2,q+3);
      }
      for(const end of [s,e]){
        if(mitre&&end===s)continue;
        const endGrain=k===bark||k===plank||k===birch||k===slab;
        const tint=k===plank?0x607080:k===slab?0x738399:[0x738294,0x696e79,0x8e99a7,0x656775][Math.floor(rand()*4)];
        const q=dst.xyz.length/3;
        for(let i=0;i<steps;i++)vertex(end[i],endGrain?cut:k,endGrain?tint:c,.5+.49*xy[i][0],.5+.49*xy[i][1],k===plank?.69:1);
        for(let i=1;i<steps-1;i++)end===e?dst.ix.push(q,q+i,q+i+1):dst.ix.push(q,q+i+1,q+i);
      }
      shade=shade0;beamId=0;
    }
    function rod(a,b,d,k=iron,c,n=8,t=1){beam(a,b,d,d,k,c,n,t);}
    function post(x,y,z,h,d,k=bark,c,n=9,t=1){rod([x,y,z],[x,y+h,z],d,k,c,n,t);}
    function box(x,y,z,w,h,d,k=plank,c){
      if(h>w&&h>d)beam([x,y-h/2,z],[x,y+h/2,z],w,d,k,c);
      else if(d>w)beam([x,y,z-d/2],[x,y,z+d/2],w,h,k,c);
      else beam([x-w/2,y,z],[x+w/2,y,z],d,h,k,c);
    }
    function arc(at,r,d,from,to,k,c,plane='xy',steps=10){
      const p=a=>[at[0]+(plane==='yz'?0:r*cos(a)),at[1]+(plane==='xz'?0:r*sin(a)),at[2]+(plane==='xy'?0:plane==='xz'?r*sin(a):r*cos(a))];
      for(let i=0;i<steps;i++)rod(p(from+(to-from)*i/steps),p(from+(to-from)*(i+1)/steps),d,k,c,5);
    }
    function bolt(x,y,z,d=.044){
      rod([x,y,z],[x,y,z+.023],d*1.55,iron,0x4c3e30,10);
      rod([x,y,z+.02],[x,y,z+.04],d,iron,0x9a8d7a,6);
    }
    function geometry(part){
      if(!part.ix.length)return null;
      const g=new T.BufferGeometry();
      for(const [name,a,size] of [['position',part.xyz,3],['uv',part.uv,2],['color',part.rgb,3],['flutter',part.wind,2]])
        g.setAttribute(name,new T.Float32BufferAttribute(a,size));
      const cover={gazebo:2.39,cabin:2.36,warehouse:2.36,woodshed:2.13,dugout:2.12,tower:5.31,hide:2.19,feeder:1.26};
      const snow=new Uint8Array(part.xyz.length/3);
      for(let i=0;i<snow.length;i++)snow[i]=kind!=='campfire'&&part.xyz[3*i+1]>=(cover[kind]??-.1)?1:0;
      g.setAttribute('snowExposure',new T.BufferAttribute(snow,1));
      if(rainRoof)g.userData.rainRoof=rainRoof;
      if(part===body){
        g.userData.impactKinds=impactKinds;
        if(soundParts.length)g.userData.soundParts=soundParts;
        g.userData.timbers=Uint32Array.from(timbers);
      }
      if(part===body&&sections.length)g.userData.sections=sections;
      g.setIndex(part.ix);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
      return g;
    }
    const dark=0x392f26,steel=0xaaa79a,rope=0xd6ac72,rubber=0x292925,oak=0xd6b798;
    function logs(x,y,z,cols,rows,depth,d=.22){
      const base=shade;
      for(let j=0;j<rows;j++)for(let i=0;i<cols-(j%2);i++){
        fracture((i-cols*.5)*.084*j,.314*sin(i*j+2),.098*j,.049*sin(i+j),.016*j,'log');
        const u=x+(i-(cols-1-j%2)*.5)*d,v=y+d*(.5+j*.867);
        const size=d*(.87+.22*rand()),end=z+depth/2+rand()*.16;
        shade=base*(.79+.31*rand());
        rod([u,v,z-depth/2],[u+(rand()-.5)*d*.21,v+(rand()-.5)*d*.28,end],size,
          kind!=='logs'&&rand()<.61?birch:bark,undefined,7+Math.floor(rand()*4),.84+rand()*.26);
        if(rand()<.4)detail(()=>rod([u,v+.008,end+.002],[u+size*.36,v+size*.16,end+.008],.009,iron,dark,3));
      }
      shade=base;
    }
    function roll(x,y,z,len,d,c){
      rod([x-len/2,y,z],[x+len/2,y,z],d,cloth,c,15);
      for(const side of pair){
        const q=x+side*len*.31;
        rod([q-.025,y,z],[q+.025,y,z],d+.018,iron,0x6a462a,14);
        box(q,y+.02,z+d/2+.011,.06,.044,.018,iron,steel);
        const end=x+side*len/2;
        for(let i=1;i<4;i++)rod([end,y,z],[end+side*.004*i,y,z],d*(1-.2*i),cloth,i%2?0x363722:0x706747,14);
      }
    }
    function lamp(x,y,z){
      post(x,y,z,.06,.21,iron,dark,12);
      for(const s of pair)rod([x+.068*s,y+.04,z+.05],[x+.062*s,y+.286,z+.051],.012,iron,dark);
      post(x,y+.06,z,.19,.137,paint,0xffb64d,12,.84);
      post(x,y+.25,z,.08,.23,iron,0x69513b,12,.48);
      for(const s of pair)post(x+.084*s,y+.04,z,.23,.015,iron);
      arc([x,y+.31,z],.085,.012,0,PI,iron,dark);
    }
    function bag(x,y,z,med=false){
      const fabric=med?0x824233:0x535740;
      box(x,y+.23,z,.41,.46,.24,cloth,fabric);
      box(x,y+.185,z+.135,.31,.22,.11,cloth,med?0xe4cfad:0x766f50);
      box(x,y+.4,z+.115,.43,.134,.086,cloth,med?0x903928:0x675e44);
      for(const s of pair){
        box(x+s*.155,y+.25,z+.166,.033,.39,.029,cloth,dark);
        box(x+s*.155,y+.31,z+.19,.054,.04,.021,iron,steel);
        box(x+s*.219,y+.18,z,.09,.26,.18,cloth,fabric);
      }
      arc([x,y+.45,z],.07,.024,0,PI,cloth,dark);
      if(med)for(const d of [0,1])box(x,y+.19,z+.195+d*.006,d?.15:.048,d?.048:.15,.01,paint,0xb31c12);
    }
    function ammo(x,y,z){
      box(x,y+.12,z,.45,.24,.25,iron,0x647248);
      box(x,y+.245,z,.485,.052,.283,iron,0x70784d);
      for(const s of pair)box(x+.155*s,y+.195,z+.142,.052,.113,.029,iron,steel);
      box(x,y+.3,z,.174,.028,.044,iron,dark);
      for(let i=0;i<4;i++){
        const q=x-.073+i*.05;
        post(q,y+.275,z+.076,.078,.034,iron,0xebbc67);
        post(q,y+.353,z+.076,.036,.03,iron,0xb77342,7,.2);
      }
    }
    function crate(x,y,z,v){
      for(const s of pair){
        for(let i=0;i<4;i++){
          if(kind==='crate')fracture(.1*cos(i),s*.109*i,.012,1.47*s,.013*i);
          const h=y+.079+i*.138;
          if(v&&i===3&&s===1)beam([x-.438,h,z+.306],[x+.148,h-.025,z+.305],.046,.121,plank);
          else box(x,h,z+s*.302,.87,.121,.046,plank);
          if(kind==='crate')fracture(.118*i*s,.058*sin(i),1.52*s,.084,.013*i);
          box(x+s*.414,h,z,.042,.118,.55,plank);
        }
        for(const t of pair){
          if(kind==='crate')fracture(.115*s,.134*t,1.431*s,.113,.01);
          box(x+.389*s,y+.295,z+.274*t,.081,.58,.08,iron,0x716352);
          box(x+.397*s,y+.48,z+.321*t,.089,.16,.029,iron,0x988271);
          if(t>0)bolt(x+.396*s,y+.48,z+.327,.029);
        }
      }
      if(kind==='crate')fracture(0,0,0,0,0,'fixed');
      box(x,y+.04,z,.82,.078,.58);
      if(!v){
        if(kind==='crate')fracture(.336,-.24,.163,-.38,.053);
        for(let i=-1;i<2;i++)box(x,y+.587,z+i*.207,.88,.056,.201);
        for(const s of pair)box(x+.311*s,y+.617,z,.062,.025,.66,iron);
        box(x,y+.506,z+.342,.087,.16,.035,iron,steel);
      }else detail(()=>{
        for(let i=0;i<6;i++)arc([x,y+.34+.047*i,z],.204,.051,0,TAU,cloth,0xad9779,'xz',16);
        beam([x-.207,y+.524,z+.278],[x-.211,y+.388,z+.363],.138,.061,cloth,0x917156,9);
        for(let j=0;j<4;j++)rod([x-.269+j*.036,y+.401,z+.362],[x-.281+j*.036,y+.274+.012*Math.abs(j-2),z+.377],.034,cloth,0xb0926b,7,.82);
      });
    }
    function bench(){
      for(const s of pair){
        fracture(.22*s,.039,-1.47*s,.089,.014);
        beam([s*.89,-.134,.034],[s*.808,.391,0],.292,.341,plank,undefined,0,.834);
        box(s*.81,.356,0,.208,.135,.554);
        beam([s*.82,.23,-.202],[s*.826,1.052,-.382],.12,.148,plank);
        bolt(.828*s,.265,.162,.062);
      }
      // Split slab with live edges. The seat and backrest have solid, split end caps.
      function board(back){
        fracture(.07,back?-.487:.252,.074,back?-1.27:.153,.051);
        let prev;
        for(let j=0;j<=16;j++){
          const t=j/16,x=(t-.5)*(back?2.36:2.453),y=back?.899+.033*t:.48;
          const w=(back?.186:.29)+.012*sin(t*16)+rand()*.015;
          const at=(a,b)=>back?[x,y-a,-.225+b+.207*a]:[x,y+b,a];
          const ring=[at(-w+.025,.067),at(w-.029,.067),at(w,.039),at(w-.009,-.052),at(w-.035,-.076),
            at(-w+.015,-.076),at(-w,-.033),at(-w,.032)];
          if(prev)for(let i=0;i<8;i++){
            const l=(i+1)%8,k=i===0||i===4?slab:bark;
            const top=i===0?.025:.051,bottom=i===0?.98:.205,light=i===0?1.13:i===1||i===7?1.5:.84;
            const q=vertex(prev[i],k,undefined,t-1/16,top,light);
            vertex(ring[i],k,undefined,t,top,light);vertex(ring[l],k,undefined,t,bottom,light);vertex(prev[l],k,undefined,t-1/16,bottom,light);
            dst.ix.push(q,q+1,q+2,q,q+2,q+3);
          }
          if(!j||j===16){
            const q=dst.xyz.length/3;
            ring.forEach((p,i)=>vertex(p,cut,undefined,i>0&&i<5?.98:.02,i>=3&&i<=6?.69:.35));
            for(let i=1;i<7;i++)dst.ix.push(q,q+i,q+i+1);
          }
          prev=ring;
        }
      }
      board(false);board(true);
      detail(()=>{
        for(const s of pair)for(const h of [.829,1.01])bolt(.825*s,h,-.153-(h-.9)*.206,.045);
        if(variant%3===2){bag(.58,.55,0);return;}
        const x=.687;
        post(x,.543,-.049,.322,.161,iron,0x59613e,18);
        for(const y of [.551,.838])post(x,y,-.049,.026,.173,iron,0x353931,18);
        post(x,.858,-.049,.048,.138,iron,rubber,16);
        post(x,.906,-.049,.088,.128,iron,0xfffcf8,18);
        post(x,.987,-.049,.01,.124,paint,steel,18,.89);
        arc([x+.068,.73,-.049],.081,.018,-PI/2,PI/2,iron,steel);
        post(.424,.547,.067,.117,.127,iron,0x72765d,16);
        post(.424,.664,.067,.008,.132,paint,steel,16);
        post(.424,.672,.067,.003,.113,paint,0x28231e,16);
        arc([.365,.612,.067],.038,.015,PI/2,PI*1.5,iron,steel);
        for(let j=0;j<2;j++){
          const a=.688-j*.062,y=.57+.032*j;
          beam([a,y,.059],[a-.063,y+.003,.233],.145,.044,cloth,0x86785e,9,.92);
          beam([a+.013,y,.046],[a,y+.008,.092],.16,.057,cloth,0x997850,9);
          rod([a-.073,y,.125],[a-.175,y-.006,.207],.044,cloth,0xb59672,8,.69);
          for(let i=0;i<4;i++){
            const b=a-.108+i*.032;
            rod([b,y,.209],[b-.039,y+.002,.296],.033,cloth,0x88775e);
            rod([b-.039,y+.002,.296],[b-.056,y-.054+.011*Math.abs(i-2),.347],.032,cloth,0x857663,7,.71);
          }
        }
      });
    }
    function roof(y,w,d,rise,broken=false){
      if(!broken)rainRoof=[w*1.018,d,y+.11,rise];
      const peak=y+rise;
      for(const s of pair){
        const edge=s*w,end=broken&&s>0?-.3:d;
        const rafter=(z,h,inset,span,thick,c)=>beam([0,peak+h,z],[edge*inset,y+h,z],span,thick,plank,c,0,1,true);
        const point=(t,z,lift)=>[edge*t,peak-rise*t+lift,z];
        const split=d>1.35&&end===d;
        for(const part of split?[-1,1]:[0]){
          const a=part>0?.004:-d,b=part<0?-.004:end;
          if(kind==='tower')fracture(1.742*s,-1.013,s*.46,0,.17);
          else fracture(s*w*(part>0?.19:.51),part*.63-.254,s*Math.atan2(rise,w)+.193*(part||s),s*.209,.14+.023*part,'roof');
          rafter((b+a)*.5,0,1,b-a,.098,0x90867b);
          for(const z of [-d+.073,d-.073])if(z>=a&&z<=b)rafter(z,-.016,1,.179,.183);
          for(const f of [.18,.43,.69,.88]){
            const z=-d+f*2*d;
            if(z>=a&&z<=b)rafter(z,-.096,.977,.12,.149);
          }
          const q=dst.xyz.length/3,ua=(a+d)/(end+d),ub=(b+d)/(end+d);
          vertex(point(0,a,.109),shakes,undefined,ua,0);vertex(point(0,b,.109),shakes,undefined,ub,0);
          vertex(point(1,b,.11),shakes,undefined,ub,1);vertex(point(1,a,.11),shakes,undefined,ua,1);
          dst.ix.push(q,q+1,q+2,q,q+2,q+3);
        }
        detail(()=>{
          const cols=Math.ceil((end+d)/.294),rows=8;
          for(let j=0;j<rows;j++){
            const start=j/rows;
            for(let i=0;i<cols;i++){
              const span=(end+d)/cols,z=-d+i*span,tip=(j+1)/rows+rand()*.018;
              const a=i/cols,b=(i+1)/cols,k=vertex(point(start,z,.123),shakes,undefined,a,start,.69);
              vertex(point(start,z+span,.123),shakes,undefined,b,start,.69);
              vertex(point(tip,z+span-.004,.161),shakes,undefined,b,(j+1)/rows);
              vertex(point(tip,z,.162),shakes,undefined,a,(j+1)/rows);
              dst.ix.push(k,k+1,k+2,k,k+2,k+3);
              if(rand()<.21)beam(point(tip-.036,z,.175),point(tip-.025,z+span,.173),.081,.037,leaf,0xc0c181,7,.53);
              else quad(point(tip,z,.161),point(tip,z+span,.161),point(tip,z+span,.112),point(tip,z,.112),bark,0x958667);
            }
          }
        });
      }
      fracture(.197,kind==='well'?-.63:-1.674,0,0,.19);
      beam([0,peak+.166,-d-.084],[0,peak+.166,d+.084],.231,.112,slab);
    }
    function shelter(){
      for(const x of pair){
        for(const z of pair){
          const a=1.87*x,b=1.34*z;
          fracture(0,0,0,0,0,'fixed');
          box(a,-.045,b,.435,.39,.45,stone,0xd7d3c7);
          fracture(.62*x,.31*z,-1.34*x,.13,.01,'frame');
          box(a,1.29,b,.243,2.38,.253,slab,0xc0c0b9);
          beam([a,1.68,b],[x*1.14,2.39,b],.142,.158);
          beam([a,1.65,b],[a,2.38,z*.61],.15,.137);
          if(z>0)detail(()=>{bolt(a,2.33,b+.112);bolt(a,1.77,b+.113);bolt(x*1.28,2.27,b+.074);});
        }
        fracture(.32*x,-.29*x,.26,.09,.08);
        box(x*1.87,2.48,0,.248,.18,3.54);
        fracture(.12*x,.83*x,.11,1.512*x,.109);
        box(0,2.37,1.34*x,4.27,.23,.234);
        box(0,2.802,1.34*x,.164,.775,.152);
      }
      roof(2.369,2.47,1.984,1.252);
      shade=.85;
      for(let i=0;i<11;i++){
        fracture(.137*sin(i),-.119*i,.046,1.57,.008*i);
        box(0,.153+i*.208,-1.34,3.75,.197,.09);
      }
      for(let i=0;i<11;i++){
        fracture(.118*i,.117*cos(i),-1.57,.031,.009*i);
        box(1.88,.153+i*.208,0,.108,.198,2.61);
      }
      fracture(.44,-1.21,.074,-1.421,.089,'frame');
      for(let i=0;i<5;i++)box(0,2.576+i*.194,-1.34,3.892-i*.779,.192,.095);
      box(0,1.27,-1.254,.164,2.384,.131);
      fracture(0,0,0,0,0,'fixed');
      for(let i=0;i<12;i++)box(0,.044,-1.35+.24*i,3.92,.133,.233);
      logs(-1.21,.12,-.214,5,6,1.836,.213);
      fracture(.22,.34,.22,.07);
      crate(.924,.124,-.84,0);shade=1;
      detail(()=>{
        lamp(-.48,1.728,.774);post(-.48,2.08,.774,.409,.022,iron);
        box(-.48,2.507,0,.098,.124,2.862);
        bag(1.48,1.067,-1.114);
        post(1.51,.121,-.47,.344,.305,iron,steel,14,1.24);
        arc([1.51,.44,-.47],.18,.012,0,PI,iron,steel);
        if(variant%2)ammo(.96,.75,-.82);else bag(.918,.746,-.896,true);
        post(-1.16,-.095,1.83,.64,.59,bark,0xc8beaa,14,.86);
        for(let j=0;j<8;j++){
          const a=j*TAU/8;
          rod([-1.16+.36*cos(a),-.069,1.83+.36*sin(a)],[-1.16+.209*cos(a),.413,1.83+.209*sin(a)],.151,bark,0xd9cfb8,6,.45);
        }
        beam([-1.14,.582,1.82],[-.47,.8,1.81],.052,.064,plank);
        beam([-1.133,.51,1.821],[-1.186,.667,1.82],.093,.204,iron,0x959392,0,.59);
      });
    }
    function tent(){
      const canvas=[0xf1eddc,0xe5d1b2,0xd1e0cf,0xcdc6a9][variant%4];
      const peak=2.383,depth=1.734,w=1.722;
      rainRoof=[w,depth,peak-2.013,2.013];
      const roofPoint=(s,t,f)=>[s*(w*t-.089*sin(t*PI)*sin(f*PI)),
        peak-2.013*t-sin(f*PI)*(.085*t+.043*t*sin(t*22))+.028*sin(f*38+t*4)*sin(t*PI),depth*(2*f-1)];
      for(const s of pair){
        fracture(.21*s,-.389*s,.856*s,.063,.086,'canvas');
        const rows=12,cols=28;
        for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
          const t=i/rows,f=j/cols;
          breeze=sin(PI*t)*sin(PI*f);
          const q=vertex(roofPoint(s,t,f),fly,canvas,f,t,.91+.2*sin(f*38+t*4)+.09*sin(f*13));
          if(i&&j){
            if(s>0)dst.ix.push(q-cols-2,q-cols-1,q,q-cols-2,q,q-1);
            else dst.ix.push(q-cols-2,q,q-cols-1,q-cols-2,q-1,q);
          }
        }
        breeze=0;
        box(s*w,.12,0,.048,.501,depth*2,fly,0x897469);
        fracture(.062*s,.13,0,0,0,'canvas');
        for(const j of [0,.5,1]){
          const [a,y,z]=roofPoint(s,1,j),ex=s*2.186,ez=z*1.229;
          const eye=roofPoint(s,j===.5?.96:.61,j);
          rod(eye,[ex,.091,ez],.018,cloth,0xe1ccb1,5);
          rod([ex,-.113,ez],[ex+.079*s,.235,ez+.045],.049,plank);
          detail(()=>{
            let prev=roofPoint(s,0,j);
            for(let i=1;i<=12;i++){
              const p=roofPoint(s,i/12,j);rod(prev,p,.03,fly,0xe8d7b6,5);prev=p;
            }
            rod([a,y,z],[ex,.117,ez],.012,cloth,rope,5);
            rod([ex,.091,ez],[ex*.936,.245,ez*.983],.03,plank);
          });
        }
        fracture(.166*s,.315*s,.028,-s*1.526,.051,'canvas');
        const z=depth*s;
        quad([-w,.381,z],[w,.381,z],[w,-.092,z],[-w,-.092,z],fly,0x837366);
        for(const sign of pair){
          // An inner zippered door and two gathered leaves with deep radiating folds.
          const door=(u,t)=>[sign*u*t*w,peak-(peak-.126)*t,z+s*(.043+.048*t*sin(u*13+t*3))];
          const n=14;
          for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
            const t=j/n,f=i/n;
            const q=vertex(door(f,t),fly,s>0?0x78849e:canvas,f,t,.817+.185*sin(f*13+t*3));
            if(i&&j)dst.ix.push(q-n-2,q-n-1,q,q-n-2,q,q-1);
          }
          const tie=[sign*.867,1.052,z+.19*s],top=[0,peak+.027,z+.117*s],foot=[sign*1.036,.112,z+.154*s];
          quad(top,[sign*w,.371,z+s*.068],[sign*w,.063,z+s*.071],foot,fly,canvas);
          quad(top,[sign*w,.371,z+s*.068],foot,tie,fly,canvas);
          for(let j=0;j<4;j++){
            const k=j*.054*sign;
            const join=[tie[0]+k,tie[1],tie[2]-.028*j];
            rod([k*.46,top[1],top[2]],join,.105,fly,canvas,7,1.27);
            rod(join,[foot[0]+k*1.5,foot[1]+rand()*.094,foot[2]],.097,fly,canvas,7,1.62);
          }
          rod([tie[0]*.928,1.139,tie[2]],[tie[0]*1.213,.987,tie[2]-.062*s],.136,cloth,0x8c7049);
          rod([sign*.024,.119,z+.079*s],[sign*.024,peak-.177,z+.079*s],.019,cloth,0x897352,5);
        }
        fracture(.56*s,-.361*s,1.445*s,.119,.022);
        post(0,-.094,z-.083*s,peak+.218,.078,plank);
      }
      fracture(.524,-.12,.51,-.037,.084);
      rod([0,peak+.031,-1.89],[0,peak+.031,1.89],.094,plank);
      detail(()=>{
        for(let i=0;i<7;i++)rod([0,peak+.02,-1.634+.54*i],[0,peak+.02,-1.591+.54*i],.126,cloth,rope);
        roll(.705,.176,2.067,.813,.336,0x89805c);
      });
    }
    function hearth(){
      post(0,-.078,0,.114,1.342,iron,0x38332e,17);
      function rock(x,z,r,h){
        const n=7,first=dst.xyz.length/3,lean=rand()*.121;
        for(let j=0;j<3;j++)for(let i=0;i<n;i++){
          const a=TAU*i/n+.16*j,sz=[.904,1,.524][j]*(.747+rand()*.461);
          const q=vertex([x+r*cos(a)*sz+lean*j*.52,[-.072,h*.47,h][j]+rand()*h*.217,z+r*sin(a)*sz],stone,0xccc6c0,
            .5+.414*sz*cos(a),.5+.414*sz*sin(a),.63+.52*rand());
          if(j){const b=i===n-1?q-n+1:q+1;dst.ix.push(q-n,q,b,b,b-n,q-n);}
        }
        const q=first+2*n;
        for(let i=1;i<n-1;i++)dst.ix.push(q,q+i+1,q+i);
      }
      for(let i=0;i<14;i++){
        const a=TAU*i/14,r=.637+.071*rand();
        rock(r*cos(a),r*sin(a),.19+.051*rand(),.122+.141*rand());
      }
      detail(()=>{for(let i=0;i<41;i++){
        const a=TAU*rand(),r=.37+rand()*.525;
        rock(r*cos(a),r*sin(a),.03+.048*rand(),.023+.048*rand());
      }});
      for(let i=0;i<7;i++){
        const x=cos(i*2.4)*.45,z=sin(i*2.4)*.45;
        rod([x,.096,z],[-x*.52,.184,-z*.52],.13,bark,0x65594d);
      }
      for(let i=0;i<3;i++)rod([cos(i*TAU/3+.51)*.825,.022,sin(i*TAU/3+.51)*.825],[0,1.376,0],.033,iron);
      post(0,.851,0,.556,.021,iron);
      post(0,.489,0,.069,.327,iron,0x6a6561,18,1.368);
      post(0,.558,0,.183,.447,iron,0x5c5a58,18,1.059);
      post(0,.741,0,.038,.49,iron,0xa59f94,18);
      post(0,.779,0,.043,.446,iron,0x827a69,18,.59);
      post(0,.822,0,.048,.077,iron);
      arc([0,.719,0],.22,.018,0,PI,iron,steel);
    }
    function drum(red){
      const c=red?0xc55336:0x829eaa;
      fracture(.664,.138,.598,1.499,.031);
      post(0,0,0,.908,.627,iron,c,22);
      for(const y of [.015,.315,.611,.883])post(0,y,0,.033,.661,iron,red?0x8e2918:0x474440,22);
      detail(()=>{
        for(let i=0;i<80;i++){
          const a=rand()*TAU,x=.314*cos(a),z=.314*sin(a),h=.022+rand()*.852;
          rod([x,h,z],[x,h+rand()*.085,z],.005+.012*rand(),iron,rand()<.72?0x553928:0xad9585,4,.36);
        }
      });
      if(red){
        for(let i=0;i<4;i++){
          const a=i*PI/2,s=sin(a),c=cos(a);
          const pt=(x,y)=>[s*.318+c*x,.45+y,c*.318-s*x];
          const shape=[[-.013,-.092],[-.068,-.066],[-.087,-.032],[-.081,.034],[-.047,.001],
            [-.047,.069],[-.006,.125],[-.011,.063],[.028,.029],[.059,.077],[.088,.011],[.074,-.057],
            [.023,-.092],[.047,-.045],[.017,-.016],[.006,.022],[-.031,-.04]];
          for(let j=0;j<shape.length-1;j++){
            const mid=j<5?[-.046,-.024]:j<8?[-.017,.04]:[.044,-.009];
            quad(pt(...shape[j]),pt(...shape[j+1]),pt(...mid),pt(0,.026),paint,0xf2d6ad);
          }
        }
      }else detail(()=>{arc([0,.932,0],.21,.006,0,PI,paint,0x8e9994,'xz');});
      fracture(-.412,.3,-.081,-.033,.061,'loose');
      post(0,.91,0,.016,.591,iron,red?0xa7432a:0x495c69,22);
      post(0,.916,0,.019,.654,iron,0x86725e,22);
      post(0,.931,0,.006,.617,iron,red?0xab4937:0x7f989e,22);
      if(red)post(.184,.923,0,.029,.094,iron,dark);
    }
    function blind(){
      const y=3.12;
      for(const s of pair){
        for(const t of pair){
          fracture(1.126*s,.83*t,-s*1.451,0);
          rod([s*1.395,-.219,t*1.395],[s*.981,y,t*.981],.226,slab,0xe7ded2,10,.87);
          rod([s*1.285,.808,t*1.285],[s*.981,y-.054,t*.988],.032,iron,steel,5);
          bolt(s*.981,y-.069,t*1.104,.071);
          fracture(.752*s,.916*t,0,t*.817,.047);
          beam([s*.984,y-.143,t*.975],[s*1.31,.545,-t*1.311],.09,.127);
          fracture(1.97*s,-.22*t,-s*1.57,0,.148);
          box(s*.922,y+1.11,t*.922,.121,2.26,.12);
          if(t===s)for(let j=0;j<6;j++){
            fracture(.708*s,.17*(j-3),s*1.57,0,.09);
            box(s*.951,y+.144+.198*j,0,.094,.188,1.921);
            fracture(.08*(j-3),t*.695,0,t*1.57,.087);
            if(t<0)box(0,y+.144+.198*j,t*.951,1.912,.188,.095);
            else for(const edge of pair)box(edge*.711,y+.144+.198*j,t*.951,.493,.188,.095);
          }
          if(t===s)fracture(.97*t,t*1.271,0,t*1.57,.134);
          if(t===s)box(0,y+2.019,t*.954,1.932,.236,.091);
          if(t===s)fracture(1.141*s,1.119*t,s*1.57,0,.146);
          if(t===s)box(s*.954,y+2.019,0,.102,.236,1.93);
        }
        fracture(s*.849,-1.738,s*.768,0,.024);
        beam([s*1.31,.545,-1.311],[-s*.981,y,-.985],.088,.123);
      }
      for(let j=0;j<2;j++){
        fracture(j===0?.261:-.351,1.074+.3*j,0,-1.164,.026);
        for(const s of pair)rod([s*.418,-.115+1.675*j,2.422-.701*j],[s*.418,1.56+1.676*j,1.721-.7*j],.104,plank);
        for(let i=5*j;i<5*j+5;i++)box(0,.193+i*.314,2.3-i*.136,.934,.094,.112);
      }
      for(let j=-4;j<=4;j++){
        fracture(.132*j,j*.176,0,0,.053);
        box(0,y-.075,j*.257,2.32,.15,.254);
      }
      roof(y+2.232,1.319,1.312,.552);
    }
    function trough(){
      for(const s of pair){
        fracture(.421*s,-.16,-1.348*s,.218,.019);
        for(const t of pair)beam([s*.77,-.098,t*.411],[s*.77,.746,-t*.261],.114,.105);
        post(s*.816,.283,0,1.075,.127,plank);
        fracture(.083,.37*s,.05,.16);
        rod([-.931,.572,s*.232],[.931,.572,s*.232],.274,bark,oak,11);
      }
      fracture(-.198,-.11,.149,.603);
      box(0,.535,0,1.718,.14,.414,plank);box(0,.644,0,1.621,.083,.281,cut,0xe89c41);
      fracture(.136,.358,.16,.01,.095,'roof');
      for(const s of pair)beam([0,1.576,0],[0,1.276,.572*s],2.228,.097,plank);
      detail(()=>{
        for(const s of pair){
          for(const t of pair)beam([s*.816,1.021,0],[s*.816,1.29,.419*t],.078,.081);
          bolt(s*.781,.531,.36);
          for(let j=0;j<4;j++)for(let i=0;i<9;i++){
            const x=-1.09+i*.247,h=1.648-j*.078,z=j*.144*s;
            quad([x,h,z],[x+.244,h,z],[x+.244,h-.054,z+.183*s],[x,h-.054,z+.183*s],slab,0xc5c1b6);
          }
        }
        for(let j=0;j<105;j++)box((rand()-.5)*1.5,.69+.026*rand(),(rand()-.5)*.24,.037,.021,.029,paint,rand()<.5?0xe2ac48:0xf6ce88);
        box(0,1.671,0,2.351,.057,.128);
      });
    }
    function cabin(ruin,store){
      const w=2.14,d=1.64;
      shade=.82;
      for(const s of pair){
        for(let i=0;i<12;i++){
          const h=.058+i*.198;
          if(!ruin||s<0||i<7){
            fracture(s*(i*.117-.34),.16*sin(i),s*.067,.08*cos(i),i*.008,'log');
            rod([s*w,h,-d-.139],[s*w,h,d+.116],.223,bark,0xf2dbc3,9);
          }
          // Glazed opening, shutter or broken window. Keep the centre door clear.
          const windowGap=!store&&i>=5&&i<=9;
          fracture(s*.29*sin(i*3),i*.138-.35,.037*cos(i),1.49,.005*i);
          if(!windowGap)box(s*1.392,h,d,1.486,.188,.139);
          else for(const a of pair)box(s*1.392+a*.592,h,d,.303,.193,.146);
        }
        fracture(.226*s,1.041,.033,1.533,.017,'frame');
        box(.648*s,1.107,d,.151,2.214,.196);
        fracture(.41*s,.51*s,.045,s*1.381,.054,'frame');
        if(!store){
          for(const y of [.937,1.947])box(s*1.39,y,1.727,1.073,.1,.144);
          for(const t of pair)box(s*1.39+t*.455,1.44,1.696,.085,1.015,.082);
          if(!ruin){
            box(s*1.39,1.423,1.671,.039,1.0,.047);
            box(s*1.922,1.425,1.763,.301,.945,.051,plank,0x849075);
          }else beam([s*1.855,1.782,1.78],[s*.921,1.195,1.778],.063,.129);
        }else{
          for(let j=0;j<5;j++)box(s*(.858+j*.257),1.093,1.796,.251,2.21,.087,plank,0xbfb8a4);
          for(const y of [.16,2.049])box(s*1.389,y,1.863,1.263,.08,.062,iron);
          beam([s*.795,.272,1.887],[s*1.98,2.01,1.889],.074,.12);
        }
      }
      for(let j=0;j<12;j++){
        fracture(.44*sin(17*j),.309-.15*j,.05*sin(j),.13,j*.008,'log');
        rod([-2.28,.059+j*.198,-d],[2.28,.059+j*.198,-d],.219,bark,0xe0c7a2);
      }
      fracture(-.516,.074,.032,1.336,.106,'frame');
      for(let j=0;j<4;j++)box(0,2.46+.183*j,1.623,4.03-j*.99,.178,.099);
      box(0,2.274,d,4.617,.176,.208);
      fracture(0,0,0,0,0,'fixed');
      box(0,.01,0,4.3,.142,3.349);box(0,.002,2.044,2.128,.162,.79);
      shade=1;roof(2.396,2.54,2.016,.873,ruin);
      if(!ruin&&!store){
        fracture(-.59,-.668,1.336,.081,.069,'stone');
        box(-1.364,2.982,-.884,.396,1.388,.389,stone,0xd1b7a3);
        box(-1.364,3.707,-.884,.494,.127,.465,iron);
        fracture(-.054,.226,-.012,1.284,.021,'stone');
        box(-1.364,.663,-.884,.734,1.138,.777,stone);
        fracture(.412,-.138,.82,.823,.072);
        post(-1.364,1.22,-.884,1.387,.244,iron);
        fracture(-.081,.29,.238,1.39,.031);
        box(-1.364,.663,-.489,.542,.593,.077,iron,dark);
        fracture(.052,.109,.032,.069,.021);
        box(.994,.775,-.955,1.494,.106,.719);
        for(const s of pair)for(const t of pair)box(.994+s*.591,.421,-.955+t*.224,.088,.735,.093);
        detail(()=>{lamp(1.047,.841,-.925);bag(.522,.836,-.91,true);});
      }else if(store){
        for(let j=0;j<4;j++){
          fracture(.11*j,.392*j,.09,-.19,j*.037);
          box(0,.197+j*.542,-1.185,3.844,.08,.678);
        }
        fracture(-.143,-.94,.04,-1.49,.024);
        for(const s of pair)box(1.752*s,1.06,-1.18,.104,2.061,.574);
        for(let i=0;i<3;i++){fracture(.1*i,.21,.21*i,.197);crate(i*1.01-.961,.236,-1.17,i%2);ammo(.956*i-.88,.785,-1.199);}
        detail(()=>{bag(-.73,1.327,-1.215,true);roll(.742,1.49,-1.179,1.042,.307,0x737553);});
      }else{
        fracture(.213,.13,.09,.019,.016);
        for(let j=0;j<6;j++)beam([1.51,.121,.729-j*.22],[2.91,.54+rand()*.31,-.147-j*.246],.142,.166);
        fracture(-.233,.52,.41,.226,.069);
        crate(-1.338,.093,-.731,1);
      }
    }
    function wheel(x,y,z,r,flat=false){
      const side=Math.sign(x)||1;
      function hub(radius,width,c,k=iron){
        beam([x-width*.5,y,z],[x+width*.5,y,z],r*radius*2,r*radius*(flat?1.56:2),k,c,22);
      }
      soundPart('tyreHit',()=>{hub(1,.358,0x474440);hub(.846,.381,0x3e3a34);});
      hub(.629,.395,0x897053);hub(.56,.404,0x4c4940);
      hub(.486,.419,0x777e56);hub(.319,.436,0x625338);hub(.186,.478,0x554539);
      // Keep the tread when the wheel separates, even at low detail.
      for(let i=0;i<21;i++){
        const a=i/21*TAU;
        const point=(u,t)=>[x+u,y+sin(a+t)*r*(flat?.788:1),z+cos(a+t)*r];
        soundPart('tyreHit',()=>{
          for(const s of pair)beam(point(s*.174,-.086),point(0,.079),.094,.088,iron,0x534d46,4);
        });
        if(i%3===0)rod([x+side*.212,y+.31*r*sin(a),z+.31*r*cos(a)],[x+side*.235,y+.31*r*sin(a),z+.31*r*cos(a)],.046,iron,steel,6);
      }
    }
    function vehicle(tractor){
      const hull=tractor?0x818358:0x806447,base=tractor?.794:.442,top=tractor?2.871:1.829;
      fracture(.084,-.057,-.084,.054,0,'chassis');
      box(0,base,0,1.67,.445,3.635,iron,hull);
      for(const s of pair){
        // Axles separate from the chassis. One tyre rolls, the others tip over.
        fracture(s>0?.22:-.92,s>0?-.71:-.862,s>0?-1.42:.22,.29,0,'wheel');
        wheel(s*.956,tractor?.746:.339,-1.03,tractor?.756:.35);
        fracture(s>0?.402:-1.32,.93-s*.57,s*1.549,-.138,.014,'wheel');
        wheel(s*.951,tractor?.537:.27,1.118,tractor?.548:.35,!tractor);
        fracture(.53*s,-.53,-1.44*s,.17,.061,'frame');
        for(const t of pair)beam([s*.854,base+.186,t*.987-.34],[s*.793,top,t*.788-.412],.098,.097,iron,hull);
        box(s*.838,base+.386,-.336,.068,.452,1.927,iron,hull);
        fracture(.49*s,-1.19,.47*s,.16,.069);
        box(s*.942,tractor?1.585:.812,-1.083,.473,.101,1.457,iron,hull);
        fracture(.076*s,.47,.12*s,.085,.043,'loose');
        box(s*.754,base+.535,.537,.282,.088,.104,iron,dark);
        fracture(1.12*s,.63,s*1.28,-.35,0,'loose');
        rod([s*.59,base+.454,1.791],[s*.59,base+.454,1.943],.248,iron,hull,12);
        rod([s*.59,base+.454,1.944],[s*.59,base+.454,1.956],.192,paint,0xdac79a,12);
      }
      fracture(.47,-1.85,-.13,-.29,.125,'panel');
      box(0,top,-.393,1.899,.163,1.892,iron,hull);
      fracture(-.109,.172,-.331,.214,.031,'hood');
      box(0,base+.365,1.202,1.522,tractor?.772:.504,1.353,iron,hull);
      box(0,base+.348,1.889,.916,.483,.084,iron,rubber);
      for(let j=0;j<9;j++)box(0,base+.128+j*.053,1.938,.911,.021,.022,iron,steel);
      fracture(.464,1.09,-.066,.35,.048);
      box(0,base-.101,1.921,2.081,.19,.316,iron,0x504539);
      for(const s of pair){fracture(s*.87,-.84,.93*s,-.64,.046);box(s*.422,base+.418,-.543,.506,.469,.443,cloth,dark);box(s*.42,base+.706,-.741,.516,.657,.155,cloth,dark);}
      if(tractor){
        for(const s of pair){
          fracture(.62*s,.01,-1.504*s,0,.026,'panel');
          box(s*.818,1.361,-.495,.102,.794,1.657,iron,hull);
          beam([s*.568,2.824,.426],[s*.681,1.547,1.549],.065,.077,iron,0x907660);
          box(s*.834,2.123,-.468,.081,1.417,.102,iron,hull);
          box(s*.893,1.621,-.317,.034,.063,.193,iron,steel);
          fracture(.46*s,.5,-1.313*s,.063,.029);
          box(s*.812,1.31,1.277,.076,.429,.83,iron,0x353934);
          for(let j=0;j<7;j++)box(s*.863,1.124+j*.06,1.276,.053,.034,.804,iron,hull);
          fracture(.273*s,.12,-.19*s,.217,.024);
          box(s*.884,.556,.034,.547,.095,.726,iron,0x615444);
          fracture(1.31*s,-.187,s*1.12,-.097,.022);
          box(s*1.164,1.479,-1.092,.097,.238,1.472,iron,hull);
          fracture(.64*s,.074,s*1.519,.08,.019);
          box(s*.637,.544,2.021,.17,.726,.553,iron,0x755c45);
          bolt(s*.632,.587,2.294,.096);
          fracture(.24*s,-.09,.59,.22,.102,'loose');
          box(s*.699,2.676,.377,.235,.148,.11,iron,0x5d503e);
        }
        fracture(-.31,-.004,.37,.45,.057);
        box(0,1.716,.347,1.696,.084,.093,iron,hull);
        fracture(-.143,-.487,.051,-1.29,.057,'frame');
        box(0,1.398,-1.267,1.695,.807,.132,iron,hull);
        box(0,2.247,-1.224,1.573,1.081,.05,iron,0x647676);
        fracture(-.27,.065,-.04,.22);
        box(0,.296,2.109,1.491,.213,.419,iron,0x685748);
        fracture(-.41,.4,1.304,-.18,.088);
        post(-.539,1.514,.833,1.369,.096,iron,rubber);post(-.539,2.839,.833,.075,.159,iron);
        fracture(.72,.67,.092,.03);
        rod([-.592,.755,2.098],[.592,.755,2.098],.31,iron,dark,14);
        for(const s of pair)rod([s*.46,.755,2.098],[s*.55,.755,2.098],.516,iron,hull,14);
      }else{
        fracture(-.124,-.18,.09,-.37,.043);
        box(0,.726,-1.456,1.623,.704,.669,iron,hull);
        beam([-.769,.862,-1.791],[.645,1.551,-2.324],.109,.145,iron,hull);
      }
      detail(()=>{
        if(tractor){
          for(const s of pair){
            for(let j=0;j<15;j++)box(s*.819,2.225,-1.217+j*.106,.013,.996,.013,iron,rubber);
            for(let j=0;j<10;j++)box(s*.819,1.795+j*.098,-.477,.016,.016,1.486,iron,0x555449);
          }
          for(let j=0;j<10;j++)box(-.421+j*.094,1.141,1.95,.016,.477,.02,iron,0x615642);
          rod([0,.879,2.293],[0,.406,2.405],.033,iron,steel);
          arc([0,.303,2.405],.109,.045,1.33,5.91,iron,0xb39973);
        }
        if(tractor)for(let j=0;j<21;j++)rod([-.45+.042*j,.755,2.098],[-.424+.042*j,.755,2.098],.344,iron,steel,14);
        arc([-.365,base+.749,.174],.164,.029,0,TAU,iron,rubber);
        rod([-.365,base+.749,.174],[-.365,base+.327,.544],.05,iron);
      });
    }
    function landmark(){
      if(kind==='well'){
        // Recessed mortar behind the lining. Only above-ground blocks break loose.
        const p=(a,y,r)=>[r*sin(a),y,r*cos(a)];
        for(let i=0;i<28;i++){
          const a=i*TAU/28,b=(i+1)*TAU/28;
          quad(p(a,.632,.644),p(b,.632,.644),p(b,-.91,.644),p(a,-.91,.644),stone,0x646665);
          quad(p(a,.632,.644),p(b,.632,.644),p(b,.632,.872),p(a,.632,.872),stone,0x696759);
          quad(p(a,.632,.872),p(b,.632,.872),p(b,-.51,.872),p(a,-.51,.872),stone,0x72695e);
          quad(p(a,-.15,.63),p(b,-.15,.63),p(b,-.15,1.015),p(a,-.15,1.015),stone,0x867969);
        }
        // Each voussoir owns a disjoint angular interval. Bevel both rims and
        // leave a real joint on every course, even at the inside of the curve.
        const step=TAU/14;
        for(let j=-3;j<4;j++)for(let i=0;i<14;i++){
          const a=(i+j*.5)*step+.005,b=a+step-.01,h=.042+j*.192;
          const ring=(y,dr,da)=>[p(a+da,y,.604+dr),p(b-da,y,.604+dr),p(b-da,y,.93-dr),p(a+da,y,.93-dr)];
          const base=ring(h-.092,0,0),shoulder=ring(h+.074,0,0),top=ring(h+.092,.016,.018);
          const tint=j<0?0x798689:j===3?0xe1dfd1:0xbab5a8;
          if(j>=0){
            const r=(j===0||j===1&&i>4&&i<10)?0:.09+.38*j+.47*sin(11*i+5*j);
            const theta=(a+b)*.5;
            if(r===0)fracture(0,0,0,0,0,'fixed');
            else{
              const side=(i+j)%5===0?1.54:.135;
              fracture(r*sin(theta),r*cos(theta),side*sin(i*7+j),.123*cos(i+j),.016*j,'stone');
            }
          }
          shade=.95+.109*sin(i*14.31+j*4.29);
          for(let k=0;k<4;k++){
            const l=(k+1)%4;
            quad(base[k],base[l],shoulder[l],shoulder[k],stone,tint);
            quad(shoulder[k],shoulder[l],top[l],top[k],stone,tint,.86);
          }
          quad(...top,stone,tint);
          quad(...base.reverse(),stone,tint,.64);
        }
        shade=1;
        for(const s of pair){
          fracture(.94*s,-.46*s,-1.47*s,.14,.037);
          post(.781*s,.329,0,1.641,.154,slab);
          rod([.746*s,1.349,0],[.746*s,1.798,.489],.086,plank);
          rod([.661*s,1.327,0],[.884*s,1.327,0],.224,iron,0x675341,14);
        }
        fracture(.14,.41,-.09,1.42,.048);
        rod([-.994,1.327,0],[1.029,1.327,0],.157,plank);
        rod([.993,1.327,0],[.993,1.051,.174],.047,iron);
        rod([.993,1.051,.174],[1.235,1.051,.174],.061,plank);
        for(let i=0;i<10;i++)rod([-.347+i*.034,1.327,0],[-.315+i*.034,1.327,0],.208,cloth,rope,14);
        post(-.294,.631,.092,.715,.026,cloth,rope);
        fracture(-.71,1.29,.29,1.46,.01,'loose');
        arc([-.294,.47,.092],.161,.014,0,PI,iron,steel);
        post(-.294,.158,.092,.019,.24,iron,rubber,16);
        for(let i=0;i<16;i++){
          const p=(j,y,r)=>[-.294+r*cos(j*TAU/16),y,.092+r*sin(j*TAU/16)];
          quad(p(i,.16,.12),p(i+1,.16,.12),p(i+1,.474,.16),p(i,.474,.16),iron,0xb7b5a6);
        }
        for(const y of [.191,.421,.474])arc([-.294,y,.092],.12+.128*(y-.16),.017,0,TAU,iron,steel,'xz',16);
        roof(1.919,1.134,.886,.5);
      }
      if(kind==='dugout'||kind==='hide'||kind==='woodshed'){
        const earth=kind==='dugout',hide=kind==='hide';
        for(const s of pair)for(const t of pair){
          fracture(.69*s,.32*t,-1.458*s,.136);
          post(s*1.531,-.116,t*1.158,2.448,.153);
        }
        for(let j=0;j<10;j++){
          fracture(.13*sin(j),.13-.135*j,.042*cos(j),.079*j,.01*j,'log');
          const h=j*.214+.05;
          if(hide)for(const s of pair)rod([.574*s,h,-1.182],[1.566*s,h,-1.182],.217,bark);
          else rod([-1.564,h,-1.182],[1.566,h,-1.182],.217,bark);
          if(!hide||j<6)for(const s of pair){
            fracture(s*(.154*j-.33),.17*sin(j),.16*j,.05*cos(j),.012*j,'log');
            rod([s*1.491,h,-1.163],[s*1.491,h,1.217],.217,bark);
          }
          if(hide&&j<5)fracture(.23*sin(j),.109*j,.03,1.59,.01*j);
          if(hide&&j<5)box(0,h,1.155,3.018,.205,.125);
        }
        if(earth){
          for(const s of pair){
            fracture(.29*s,.91,.023,1.35,.04);
            box(s*1.06,1.077,1.229,.956,2.244,.258,bark);
          }
          fracture(.127,-.11,.07,.111,.085,'roof');
          rainRoof=[3.782/2,3.244/2,2.417,0];
          box(0,2.276,0,3.782,.282,3.244,leaf);
          for(const s of pair)for(let j=0;j<5;j++){
            fracture(s*.318*j,.195*cos(j),-.362*j*s,.037,.018*j);
            box(s*(2.14-.138*j),j*.381+.101,0,1.021,.651,3.18,leaf);
          }
        }else if(hide){
          fracture(.309,-.411,.06,.085,.092,'canvas');
          rainRoof=[3.411/2,2.739/2,2.368,0];
          box(0,2.301,0,3.411,.133,2.739,cloth,0x596040);
          fracture(.285,.619,.044,1.437,.039);
          for(let j=0;j<27;j++){
            const t=rand()*3-1.5;
            beam([t,.2,1.281],[t+rand()*.49,1.184+.342*rand(),1.263],.112,.14,leaf);
          }
          detail(()=>{for(let i=0;i<22;i++)for(const s of pair)rod([-1.56+i*.128,1.27,1.379],[-1.56+i*.128+s*.206,1.071,1.396],.013,cloth,0x4e5731,4);});
        }else{roof(2.162,1.871,1.383,.659);logs(0,.008,-.25,12,7,1.532);}
      }
      if(kind==='fence'){
        for(let j=-3;j<=3;j++)if(j!==0){
          fracture(.08*j,.57*sin(j),.1*j,j>0?1.442:-1.58);
          rod([j,-.218,0],[j+.18*rand(),1.28+rand()*.22,0],.164,bark);
        }
        for(const s of pair)for(const y of [.5,.957]){
          fracture(.13*s,.34*s*y,.045,1.41,.03);
          beam([s*3.13,y,.1],[s*.888,y-(s>0?.29:.021),.132],.078,.161);
        }
        fracture(-.014,.317,.062,1.37);
        beam([-.988,.956,.123],[-.189,.137,.261],.052,.128);
      }
      if(kind==='logs'){
        logs(0,0,0,5,3,3.036,.431);
        const tarp=(s,t,f)=>{
          const u=Math.min(1,t*1.506);
          return [s*(1.145*u+.024*sin(f*22)*t),1.324-.095*u-.61*Math.max(0,3*t-2)+.052*sin(f*28+t*6),-1.446+2.724*f];
        };
        for(const s of pair){
          fracture(.541*s,.49,-s*.439,.089,.092,'canvas');
          for(let i=0;i<6;i++)for(let j=0;j<22;j++){
            const t=i/6,f=j/22;
            const q=dst.xyz.length/3;
            for(const [a,b] of [[t,f],[t+1/6,f],[t+1/6,f+1/22],[t,f+1/22]]){
              breeze=.55*Math.sin(a*PI)*Math.sin(PI*b);
              vertex(tarp(s,a,b),fly,0x8dbaff,b,a,.95+.24*sin(b*28+a*6));
            }
            dst.ix.push(q,q+1,q+2,q,q+2,q+3);
          }
          breeze=0;
          fracture(.592*s,.34*s,-1.426*s,.131,.032);
          for(const z of [-.862,.732]){
            beam([0,1.379,z],[s*1.187,1.281,z],.08,.04,iron,0x766353);
            beam([s*1.187,1.281,z],[s*1.105,.036,z],.081,.04,iron,0x786952);
            box(s*1.192,.923,z,.065,.185,.127,iron,steel);
            box(s*1.216,.923,z,.04,.109,.081,iron,dark);
          }
        }
      }
      if(kind==='sign'||kind==='camera'){
        fracture(.575,.341,-1.479,.168,.03);
        const cam=kind==='camera';
        if(!cam)post(0,-.119,0,2.075,.164,bark,oak,10,.79);
        if(cam){
          rod([0,-.19,0],[0,2.926,-.08],.789,bark,0xa8a393,17,.619);
          fracture(3.88,.017,-1.564,.035,.086,'log');
          rod([0,2.926,-.08],[.167,7.971,-.06],.492,bark,0xa8a393,14,.32);
          fracture(1.3,1.09,-1.443,.041,.046);
          for(let j=0;j<10;j++){
            const a=j*TAU/10,h=2.53+.379*j;
            rod([0,h,0],[.641*cos(a),h+.205,.611*sin(a)],.153,bark,undefined,8,.192);
            rod([.882*cos(a),-.096,.792*sin(a)],[.198*cos(a),.77,.198*sin(a)],.288,bark,0xaaa79a,8,.59);
          }
          fracture(-.41,.62,-.457,.197,.033,'loose');
          for(const y of [1.223,1.419])post(0,y,-.041,.072,.67,cloth,dark,16);
          for(const s of pair){
            box(.149*s,1.353,.322,.036,.366,.044,iron,0x88845c);
            for(const h of [1.21,1.382,1.507])box(.148*s,h,.289,.05,.052,.086,iron,0x8d815a);
          }
          box(0,1.565,.293,.311,.043,.143,iron,0xb2a47a);
          box(0,1.344,.229,.278,.422,.169,cloth,0x999958);
          box(0,1.251,.313,.193,.108,.021,iron,0x404039);
          for(const [h,d] of [[1.429,.128],[1.26,.092]]){
            rod([0,h,.311],[0,h,.344],d,iron,rubber,14);
            rod([0,h,.345],[0,h,.358],d*.61,paint,0x293736,14);
            box(.013,h+.011,.362,.012,.014,.006,paint,steel);
          }
        }else{
          for(const s of pair){
            fracture(.28*s,.372*s,.103,1.43*s,.067);
            const y=1.577+.156*s;
            box(s*.209,y,.095,1.25,.236,.065);
            for(const t of pair)beam([s*.556,y+.078*t,.134],[s*.73,y,.134],.02,.04,paint,0xefe7c9);
          }
        }
      }
      if(kind==='salt'){
        fracture(.244,.13,1.513,.071);
        post(0,-.069,0,.729,.492,bark);
        fracture(-.346,.213,.129,.072,.054,'stone');
        box(0,.758,0,.324,.193,.265,stone,0xffefd7);
      }
      if(kind==='pallet'){
        for(let i=0;i<7;i++)box(0,.01,i*.228-.701,2.193,.072,.215,slab,0xb5ab9a);
      }
      if(kind==='tools'){
        fracture(.281,.26,.14,1.25);
        soundPart('drumHit',()=>{
          box(0,.294,0,.414,.588,.238,iron,0x64754c);
          box(0,.66,0,.233,.042,.101,iron,0x4b5839);for(const s of pair){
            box(s*.091,.625,0,.042,.078,.082,iron);
            beam([s*.151,.092,.121],[-s*.149,.48,.123],.024,.033,iron);
          }
        });
        fracture(.47,-.42,-1.476,.16,.021,'wheel');
        soundPart('tyreHit',()=>rod([.274,.336,-.073],[.54,.336,-.073],.649,iron,rubber,19));
        rod([.267,.336,-.073],[.548,.336,-.073],.334,iron,steel,18);
      }
    }
    // Each imported plank is a separate breakable piece with lengthwise UVs.
    function dinghy(){
      const {parts,boat}=ns.shore;
      const bytes=Uint8Array.from(atob(boat),c=>c.charCodeAt(0)),data=new DataView(bytes.buffer);
      for(let j=0;j<parts.length;j++){
        const end=parts[j+1]??bytes.length/10;
        fracture(.64*(rand()-.5),.85*(rand()-.5),1.3*(rand()-.5),.23*(rand()-.5),.07*rand(),'panel');
        for(let i=parts[j];i<end;i++){
          const k=10*i,band=bytes[k+8],tint=bytes[k+9]/255;
          const x=data.getInt16(k,true)*.0001,y=data.getInt16(k+2,true)*.0001,z=data.getInt16(k+4,true)*.0001;
          body.xyz.push(x,y,z);
          const paint=band<2&&variant===1?1-band:band;
          body.uv.push(bytes[k+6]/255,1-(paint+bytes[k+7]/255)*.25);
          const light=tint*(.48+.52*Math.min(1,Math.max(0,y*2.15)));
          body.rgb.push(light,light,light);body.wind.push(0,0);
          timbers.push(j+1);impactKinds.push('wood');
          if(i%4===0)body.ix.push(i,i+1,i+2,i,i+2,i+3);
        }
      }
    }
    switch(kind){
      case 'boat':dinghy();break;
      case 'tent':tent();break;
      case 'gazebo':shelter();break;
      case 'campfire':hearth();break;
      case 'bench':bench();break;
      case 'crate':crate(0,0,0,variant%2);break;
      case 'barrel':drum(variant===1);break;
      case 'tower':blind();break;
      case 'feeder':trough();break;
      case 'cabin':case 'ruin':case 'warehouse':cabin(kind==='ruin',kind==='warehouse');break;
      case 'tractor':case 'car':vehicle(kind==='tractor');break;
      case 'health':bag(0,0,0,true);break;
      case 'ammo':ammo(0,0,0);break;
      default:landmark();
    }
    return [geometry(body),geometry(trim)];
  }

  function fieldKit(T){
    const map=atlas(T),models=new Map(),wave={value:new T.Vector2()};
    let phase=0;
    const base=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.013,roughness:.89,vertexColors:true,side:T.DoubleSide});
    function flutterShader(shader){
      shader.uniforms.campWave=wave;
      shader.vertexShader='attribute vec2 flutter;uniform vec2 campWave;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed.y+=dot(flutter,campWave);');
    }
    function finish(m){
      m.userData.field=true;ns.bindWetSurface(m,.75);
      m.customProgramCacheKey=()=> 'camp-cloth';
      m.onBeforeCompile=flutterShader;
      return m;
    }
    finish(base);
    const paint=new T.Texture(ns.shore.paint);
    paint.forestSharedSurface=true;paint.encoding=T.sRGBEncoding;paint.anisotropy=4;
    if(paint.image.complete&&paint.image.naturalWidth)paint.needsUpdate=true;
    else paint.image.addEventListener('load',()=>{paint.needsUpdate=true;},{once:true});
    const boatMaterial=finish(base.clone());
    boatMaterial.map=boatMaterial.bumpMap=paint;
    function model(kind,variant=0,own=false){
      const key=kind+'-'+variant;
      if(!models.has(key))models.set(key,build(T,kind,variant));
      const [shell,details]=models.get(key),group=new T.Group();
      group.userData.rainRoof=shell.userData.rainRoof;
      const mesh=new T.Mesh(shell,kind==='boat'?boatMaterial:own?finish(base.clone()):base);
      mesh.flutterShader=flutterShader;
      mesh.receiveShadow=true;mesh.userData.surfaceImpact=['tractor','car','barrel','tools','ammo'].includes(kind)?'metal':
        kind==='tent'?'fabric':kind==='well'?'stone':'wood';
      group.add(mesh);
      if(details){
        const trim=new T.Mesh(details,mesh.material);
        trim.receiveShadow=true;trim.raycast=()=>{};group.add(trim);
      }
      return group;
    }
    return {model,base,wind(dt,speed){
      phase+=dt*3.4;
      wave.value.set(Math.cos(phase),Math.sin(phase)).multiplyScalar(speed*.045);
    }};
  }
  ns.fieldKit=fieldKit;
})();
