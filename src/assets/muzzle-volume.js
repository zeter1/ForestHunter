// Small world-space volumes for the game muzzle FX. The cube only bounds the ray integral.
(()=>{
  'use strict';
  const assets=globalThis.ForestHunter.assets??={};
  const vertex=`
    varying vec3 localSurface;
    varying vec3 localEye;
    void main() {
      localSurface=position;
      vec3 eye=cameraPosition-modelMatrix[3].xyz;
      vec3 x=modelMatrix[0].xyz, y=modelMatrix[1].xyz, z=modelMatrix[2].xyz;
      localEye=vec3(dot(eye,x)/dot(x,x),dot(eye,y)/dot(y,y),dot(eye,z)/dot(z,z));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    }
  `;
  const fragment=`
    varying vec3 localSurface;
    varying vec3 localEye;
    uniform float strength;
    uniform float age;
    uniform float seed;
    uniform float steps;
    uniform float sobol;

    float hash3(vec3 p) {
      p=fract(p*0.1031);
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float cloud(vec3 p) {
      vec3 cell=floor(p), f=fract(p);
      f=f*f*(3.0-2.0*f);
      return mix(
        mix(mix(hash3(cell),hash3(cell+vec3(1,0,0)),f.x),
            mix(hash3(cell+vec3(0,1,0)),hash3(cell+vec3(1,1,0)),f.x),f.y),
        mix(mix(hash3(cell+vec3(0,0,1)),hash3(cell+vec3(1,0,1)),f.x),
            mix(hash3(cell+vec3(0,1,1)),hash3(cell+vec3(1,1,1)),f.x),f.y),f.z);
    }
    float tongue(vec2 offset,float t,float radius) {
      float r=radius*(.68+.54*sin(3.14159*t))*pow(max(1.0-t,.0001),.6);
      vec2 q=offset/r;
      return exp(-1.75*dot(q,q))*pow(max(1.0-t,0.0),.44);
    }
    vec4 density(vec3 p) {
      #ifdef SMOKE
        vec3 q=p+vec3(.11*sin(p.y*3.0+seed),.0,.13*cos(p.x*3.0+seed));
        float n=cloud(p*4.2+vec3(seed,-age*1.6,seed*.6));
        n=mix(n,cloud(p*8.6+vec3(0.0,-age,seed)),.26);
        float core=max(0.0,1.0-dot(q,q));
        float wisps=core*core*smoothstep(.22,.74,n+core*.22);
        if(sobol>0.0){
          float curl=sin(p.y*6.4+age*4.5+seed)*.24;
          float ribbon=exp(-48.0*pow(abs(p.x+curl+.14*(n-.5)),2.0));
          float split=exp(-62.0*pow(abs(p.x-.41-curl*.55),2.0));
          wisps*=.055+1.48*ribbon+.84*split;
          return vec4(mix(vec3(.20,.24,.28),vec3(.54,.57,.60),n),wisps*2.7);
        }
        return vec4(mix(vec3(.20,.23,.22),vec3(.37,.40,.39),n),wisps*2.35);
      #else
        float t=clamp(p.z*.5+.5,0.0,.999);
        float extinction=smoothstep(.0,.075,t);
        vec2 q=p.xy-vec2(.09*sin(seed+t*4.5),.09*cos(seed+t*3.0))*t;
        float heat=tongue(q,t,.34);
        for(int i=0;i<4;i++) {
          float branch=float(i);
          float tip=.52+.36*hash3(vec3(branch+1.0,seed,2.0));
          float a=branch*1.62+seed+sobol*(.36*sin(seed+3.0*branch)+age*.28);
          float u=min(t/tip,.999);
          vec2 curve=vec2(cos(a+.24*u),sin(a+.24*u))*(.21*u+.53*u*u);
          heat=max(heat,tongue(q-curve,u,.20)*(1.0-smoothstep(tip-.075,tip,t))*.90);
        }
        float n=cloud(p*vec3(6,6,9)+vec3(seed,0,age*2.4));
        float hot=smoothstep(.26,.86,heat);
        vec3 color=mix(vec3(1.0,.17,.018),vec3(1.0,.92,.72),hot);
        float body=max(heat*(.60+.56*n)-.045,0.0);
        if(sobol>0.0){
          color=mix(vec3(1.,.24,.028),vec3(1.,.96,.79),smoothstep(.17,.67,heat));
          body*=1.24-.56*age;
        }
        float aura=.105*exp(-3.2*dot(p.xy,p.xy))*(1.0-t);
        float sideFade=1.0-smoothstep(.78,1.0,max(abs(p.x),abs(p.y)));
        return vec4(color,extinction*sideFade*(body*3.2+aura));
      #endif
    }
    void main() {
      vec3 ray=normalize(localSurface-localEye);
      vec3 inv=1.0/(sign(ray)*max(abs(ray),vec3(.00001))+vec3(.0000001));
      vec3 a=(-1.0-localEye)*inv,b=(1.0-localEye)*inv;
      vec3 entry=min(a,b),exit=max(a,b);
      float nearT=max(0.0,max(entry.x,max(entry.y,entry.z)));
      float farT=min(exit.x,min(exit.y,exit.z));
      float delta=(farT-nearT)/steps;
      if(delta<=0.0)discard;
      vec4 field=vec4(0.0);
      for(int i=0;i<18;i++) {
        if(float(i)>=steps)break;
        vec3 p=localEye+ray*(nearT+(float(i)+.5)*delta);
        vec4 sampleValue=density(p);
        float aStep=(1.0-exp(-sampleValue.a*delta*strength))*(1.0-field.a);
        field+=vec4(sampleValue.rgb*aStep,aStep);
        if(field.a>.985)break;
      }
      if(field.a<.004)discard;
      gl_FragColor=vec4(field.rgb/field.a,field.a);
      #include <encodings_fragment>
    }
  `;

  assets.createMuzzleVolume=(T,geometry,smoke=false)=>{
    const material=new T.ShaderMaterial({
      defines:smoke?{SMOKE:1}:{},vertexShader:vertex,fragmentShader:fragment,
      transparent:true,depthWrite:false,toneMapped:false,
      uniforms:{strength:{value:0},age:{value:0},seed:{value:0},steps:{value:12},sobol:{value:0}}
    });
    material.userData.forestMuzzle=true;
    const mesh=new T.Mesh(geometry,material);
    mesh.visible=false;
    return mesh;
  };
})();
