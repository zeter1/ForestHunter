(()=>{
  'use strict';
  const root=globalThis.ForestHunter??=(Object.create(null));
  const audioNs=root.audio??=(Object.create(null));

  audioNs.createAudioSystem=function createAudioSystem(getVolume){
    let audioCtx,audioMaster,effectsGain,interfaceGain,musicGain,weaponNoise;
    const musicLevel=.21;
    const channels={effects:1,interface:.55,music:0};
    let echoIndex=0;
    const forestShot={length:.19,cutoff:5360,endCutoff:160,noise:.46,pitch:202,endPitch:50,body:.26,attack:.002};
    const taigaShot={length:.27,cutoff:6430,endCutoff:128,noise:.54,pitch:176,endPitch:38,body:.31,attack:.0015};
    const sobolShot={length:.155,cutoff:6110,endCutoff:235,noise:.39,pitch:239,endPitch:63,body:.235,attack:.0015};
    const weaponCues={
      pistol:sobolShot,pistolRoom:sobolShot,
      krotSet:{length:.27,cutoff:2300,endCutoff:260,noise:.165,pitch:176,endPitch:60,body:.15,attack:.004},
      krotMud:{length:.33,cutoff:1180,endCutoff:140,noise:.21,pitch:126,endPitch:49,body:.105,attack:.008},
      upgradeBurst:{length:.235,cutoff:4120,endCutoff:115,noise:.34,pitch:148,endPitch:38,body:.38,attack:.002},
      krotPulse:{length:.51,cutoff:3600,endCutoff:62,noise:.56,pitch:166,endPitch:32,body:.49,attack:.002},
      krotSoil:{length:.41,cutoff:5600,endCutoff:1300,noise:.18,pitch:384,endPitch:104,body:.018,attack:.047},
      sledLand:{length:.21,cutoff:2050,endCutoff:130,noise:.21,pitch:145,endPitch:69,body:.12,attack:.006},
      sledWet:{length:.24,cutoff:1060,endCutoff:180,noise:.25,pitch:103,endPitch:64,body:.07,attack:.008},
      sledCatch:{length:.11,cutoff:4850,endCutoff:1270,noise:.26,pitch:670,endPitch:265,body:.11,attack:.001},
      sledBreath:{length:.52,cutoff:1050,endCutoff:320,noise:.12,pitch:136,endPitch:71,body:.031,attack:.072},
      sobolLeather:{length:.21,cutoff:1520,endCutoff:370,noise:.073,pitch:208,endPitch:113,body:.013,attack:.035},
      sobolDrop:{length:.09,cutoff:2770,endCutoff:460,noise:.067,pitch:1070,endPitch:810,body:.018,attack:.002},
      sobolFloor:{length:.14,cutoff:5140,endCutoff:1080,noise:.055,pitch:2160,endPitch:1850,body:.053,attack:.001},
      sobolBark:{length:.105,cutoff:3290,endCutoff:340,noise:.23,pitch:416,endPitch:119,body:.11,attack:.002},
      sobolCloth:{length:.095,cutoff:2170,endCutoff:296,noise:.128,pitch:142,endPitch:68,body:.027,attack:.004},
      sobolMud:{length:.16,cutoff:1170,endCutoff:165,noise:.20,pitch:155,endPitch:69,body:.064,attack:.007},
      sobolRelease:{length:.12,cutoff:3390,endCutoff:440,noise:.14,pitch:510,endPitch:175,body:.041,attack:.002},
      sobolSeat:{length:.135,cutoff:3470,endCutoff:220,noise:.20,pitch:327,endPitch:109,body:.09,attack:.002},
      sobolClose:{length:.091,cutoff:4830,endCutoff:610,noise:.14,pitch:810,endPitch:246,body:.056,attack:.001},
      sniper:taigaShot,sniperRoom:taigaShot,
      rifle:forestShot,rifleRoom:forestShot,
      rifleRelease:{length:.12,cutoff:2950,endCutoff:410,noise:.17,pitch:284,endPitch:131,body:.055,attack:.004},
      rifleSeat:{length:.145,cutoff:3920,endCutoff:310,noise:.21,pitch:480,endPitch:102,body:.11,attack:.002},
      rifleClose:{length:.09,cutoff:5450,endCutoff:670,noise:.17,pitch:740,endPitch:232,body:.058,attack:.002},
      rifleDrop:{length:.125,cutoff:5430,endCutoff:1210,noise:.075,pitch:1760,endPitch:1270,body:.046,attack:.002},
      shotgun:{length:.32,cutoff:6500,endCutoff:115,noise:.61,pitch:159,endPitch:42,body:.38,attack:.002},
      egerCloth:{length:.21,cutoff:1900,endCutoff:600,noise:.11,pitch:115,endPitch:88,body:.014,attack:.057},
      egerRelease:{length:.115,cutoff:3600,endCutoff:460,noise:.23,pitch:320,endPitch:148,body:.075,attack:.003},
      egerSeat:{length:.14,cutoff:4800,endCutoff:225,noise:.27,pitch:510,endPitch:105,body:.13,attack:.002},
      egerDrop:{length:.11,cutoff:4100,endCutoff:1170,noise:.1,pitch:1260,endPitch:850,body:.068,attack:.001},
      crossbow:{length:.21,cutoff:3700,endCutoff:230,noise:.28,pitch:206,endPitch:81,body:.15,attack:.002},
      ravenTap:{length:.12,cutoff:3100,endCutoff:260,noise:.28,pitch:238,endPitch:91,body:.12,attack:.001},
      ravenSoft:{length:.14,cutoff:970,endCutoff:150,noise:.14,pitch:109,endPitch:52,body:.11,attack:.002},
      ravenSeat:{length:.092,cutoff:2600,endCutoff:680,noise:.16,pitch:462,endPitch:201,body:.056,attack:.004},
      smg:{length:.142,cutoff:3140,endCutoff:310,noise:.43,pitch:168,endPitch:74,body:.14,attack:.002},
      smgRoom:{length:.12,cutoff:3950,endCutoff:460,noise:.38,pitch:176,endPitch:81,body:.15,attack:.002},
      smgRelease:{length:.098,cutoff:3650,endCutoff:580,noise:.18,pitch:341,endPitch:112,body:.08,attack:.004},
      smgClose:{length:.11,cutoff:5270,endCutoff:440,noise:.17,pitch:641,endPitch:207,body:.064,attack:.002},
      smgFloor:{length:.17,cutoff:5350,endCutoff:1290,noise:.053,pitch:2080,endPitch:1590,body:.048,attack:.001},
      smgDrop:{length:.078,cutoff:2510,endCutoff:1060,noise:.046,pitch:1180,endPitch:770,body:.016,attack:.002},
      steelHit:{length:.098,cutoff:5200,endCutoff:540,noise:.19,pitch:410,endPitch:240,body:.065,attack:.001},
      smgGlass:{length:.19,cutoff:6600,endCutoff:1740,noise:.18,pitch:2530,endPitch:1470,body:.059,attack:.001},
      smgStone:{length:.094,cutoff:3900,endCutoff:810,noise:.19,pitch:740,endPitch:297,body:.059,attack:.002},
      smgWood:{length:.115,cutoff:2330,endCutoff:280,noise:.15,pitch:310,endPitch:98,body:.126,attack:.003},
      smgEarth:{length:.136,cutoff:1490,endCutoff:123,noise:.21,pitch:137,endPitch:55,body:.056,attack:.005},
      smgSeat:{length:.074,cutoff:4200,endCutoff:1020,noise:.22,pitch:565,endPitch:240,body:.075,attack:.003},
      gromEquip:{length:.21,cutoff:2650,endCutoff:540,noise:.18,pitch:390,endPitch:113,body:.065},
      gromOpen:{length:.13,cutoff:4100,endCutoff:690,noise:.22,pitch:370,endPitch:115,body:.1},
      gromSeat:{length:.16,cutoff:3300,endCutoff:685,noise:.22,pitch:550,endPitch:139,body:.09},
      gromCloth:{length:.2,cutoff:1700,endCutoff:390,noise:.10,pitch:145,endPitch:110,body:.008,attack:.036},
      gromFlight:{length:.43,cutoff:2040,endCutoff:590,noise:.23,pitch:145,endPitch:83,body:.065,attack:.068},
      rocketLaunch:{length:.25,cutoff:1950,endCutoff:380,noise:.44,pitch:142,endPitch:50,body:.26},
      rocketImpact:{length:.52,cutoff:860,endCutoff:95,noise:.54,pitch:94,endPitch:34,body:.31},
      rocketReady:{length:.095,cutoff:2900,endCutoff:1100,noise:.20,pitch:670,endPitch:380,body:.09}
    };
    function initAudio(){try{audioCtx=new(window.AudioContext||window.webkitAudioContext)();audioMaster=audioCtx.createGain();audioMaster.gain.value=getVolume();audioMaster.connect(audioCtx.destination);effectsGain=audioCtx.createGain();interfaceGain=audioCtx.createGain();musicGain=audioCtx.createGain();for(const [g,k] of [[effectsGain,'effects'],[interfaceGain,'interface'],[musicGain,'music']]){g.gain.value=k==='music'?channels.music*musicLevel:channels[k];g.connect(audioMaster);}
      loadFieldSounds(audioNs.fieldSounds);
      loadFieldSounds(audioNs.trailSounds);
      loadFieldSounds(audioNs.swordSounds);
      loadFieldSounds(audioNs.impactSounds);
      updateMusic();
    }catch(e){console.warn('Audio unavailable',e.name);}}
    // Each cue uses a region, gain, optional speed and optional retained synthesis gain.
    const fieldCues={
      step:['step',1],boards:['boards',.86],sand:['sand',1],snow:['snow',1],iceStep:['snow',.67,1.22,.55],
      wetStep:['step',.79,.83],wade:['wade',1],splash:['splash',1],bubble:['bubble',.78],drink:['drink',1],
      hoof:['step',.88,1.3,.52],hoofWet:['wade',.85,1.22,.32],
      boarSniff:['sniff',.92],grunt:['grunt',1,.84],boarRush:['rush',1,.95],boarBoss:['alphaRoar',.97,1],
      boss:['alpha',1.25,.78],boarHurt:['yelp',.88,.94],die:['die',.9,.76],
      doorOpen:['open',.95],doorClose:['close',1],shopBell:['bell',1.12],trade:['coins',1.22],
      doorThud:['thud',1],doorSplit:['thud',.93,1.13,.53],doorCrash:['break',1,1,.46],
      ui:['ui',.92],pickup:['award',.86,1.26],levelup:['award',1.48,.93],hit:['hit',1.3,1,.4],
      swordChopHit:['swordHit',1.04,.84],
      cloth:['cloth',1.25],equip:['equip',.86],empty:['empty',.69],
      sobolLeather:['cloth',1.33],egerCloth:['cloth',1.11,.87],
      sobolSeat:['seat',.83,1.2],rifleSeat:['seat',.93],smgSeat:['seat',.84,1.09],egerSeat:['seat',.93,.89],
      rifleClose:['bolt',.83,1.22],sobolClose:['empty',.95,.87],smgClose:['empty',1.12,.75],
      smgWood:['wood',.76],sobolBark:['wood',.85,.83],smgStone:['stone',1.05,1.18,.38],
      pistol:['pistol',1,1,.46],pistolRoom:['pistol',.84,1.08,.64],
      rifle:['rifle',.89,.94,.52],rifleRoom:['rifle',.79,1.03,.63],
      smg:['bizon',.72,1,.48],smgRoom:['bizon',.66,1.04,.61],
      sniper:['svd',1.06,1,.48],sniperRoom:['svd',.87,1.04,.62],shotgun:['shotgun',1,.85,.58],
      crossbow:['bow',.95,1,.48],rocketLaunch:['launch',1,1,.52],
      smgGlass:['glass',1],sobolMud:['mud',.94],
      sobolRelease:['pistolMag',.83,1,.38],rifleRelease:['akMag',.84,1,.28],smgRelease:['ppMag',.91,1,.32],
      sniperRelease:['svdBolt',1,.92],egerRelease:['pump',.92,1,.28],gromSeat:['tube',.84,1,.31],
      ravenSeat:['lock',.74,1.23,.47],sledCatch:['snapTrap',1,1,.48],
      krotSet:['lock',.9,1,.44],krotMud:['lock',.83,.87,.53],
      gpsOn:['target',.76,.74],gpsMode:['mode',.86],gpsTarget:['target',.94]
    };
    const fallback={drumHit:'steelHit',tyreHit:'sobolDrop',boardHit:'smgWood',armTrap:'sobolLeather',plant:'sobolLeather',rip:'sobolCloth',sniperRelease:'rifleRelease',gpsOn:'ui',gpsTarget:'ui',gpsMode:'ui',
      collapse:'doorCrash',ladder:'boards',shellWood:'sobolFloor',shellRock:'smgFloor',shellSoil:'sobolDrop',boards:'step',sand:'step',snow:'step',wetStep:'step',splash:'wade',drink:'pickup',
      trade:'pickup',equip:'egerCloth',cloth:'egerCloth',doorOpen:'egerCloth',doorClose:'doorThud'};
    const banks=new Map(),takes=Object.create(null),effects=new Set();
    function bankFor(key){
      const pack=audioNs.swordSounds?.regions?.[key]?audioNs.swordSounds:
        audioNs.impactSounds?.regions?.[key]?audioNs.impactSounds:
        audioNs.trailSounds?.regions?.[key]?audioNs.trailSounds:audioNs.fieldSounds;
      return banks.get(pack);
    }
    function decodeRecording(data){
      const raw=atob(data.replaceAll('_','/'));
      const bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      return audioCtx.decodeAudioData(bytes.buffer);
    }
    async function loadFieldSounds(pack){
      if(!pack?.regions||!audioCtx.decodeAudioData)return;
      try{
        banks.set(pack,{regions:pack.regions,buffer:await decodeRecording(pack.data)});
      }catch(error){console.warn('Field sounds unavailable',error.name);}
    }
    function validRegion(region,bank){
      return Array.isArray(region)&&Number.isFinite(region[0])&&region[0]>=0&&
        Number.isFinite(region[1])&&region[1]>0&&region[0]+region[1]<=bank.buffer.duration;
    }
    function playField(key,output,t,gain,speed=1,cue=key,active=null){
      const bank=bankFor(key);
      if(!bank)return false;
      const variants=bank.regions[key];
      if(!Array.isArray(variants)||!variants.length)return false;
      const n=takes[cue]||0;
      const region=variants[n%variants.length];
      if(!validRegion(region,bank))return false;
      takes[cue]=n+1;
      const [start,length]=region;
      const src=audioCtx.createBufferSource(),amp=audioCtx.createGain();
      src.buffer=bank.buffer;
      src.playbackRate.value=speed*[1,.976,1.021,.991,1.014][n%5];
      amp.gain.value=gain;
      src.connect(amp);amp.connect(output);
      if(active){
        if(['birds','crow','pecker','gulls'].includes(key))src.bird=true;
        active.add(src);
        src.onended=()=>active.delete(src);
      }
      src.start(t,start,length);
      return true;
    }

    const dialogue=new Map();
    let speaker=null,speechId=0;
    function stopKeeper(){
      speechId++;
      if(speaker){speaker.stop();speaker.disconnect();speaker=null;}
    }
    async function warnDoor(language){
      stopKeeper();
      const id=speechId,key=language==='en'?'en':'ru';
      if(!audioCtx||!channels.effects||!getVolume())return;
      try{
        if(!dialogue.has(key)){
          const data=Uint8Array.from(atob(audioNs.shopVoice[key]),c=>c.charCodeAt(0));
          dialogue.set(key,audioCtx.decodeAudioData(data.buffer));
        }
        const buffer=await dialogue.get(key);
        if(id!==speechId||audioCtx.state!=='running')return;
        const source=audioCtx.createBufferSource();
        source.buffer=buffer;source.connect(effectsGain);
        source.onended=()=>{source.disconnect();if(speaker===source)speaker=null;};
        speaker=source;source.start();
      }catch(error){
        dialogue.delete(key);
        console.warn('Shop voice unavailable',error.name);
      }
    }
    function playWeaponCue(cue,output,t){
      if(!weaponNoise){
        const samples=Math.ceil(audioCtx.sampleRate*.54);
        weaponNoise=audioCtx.createBuffer(1,samples,audioCtx.sampleRate);
        const data=weaponNoise.getChannelData(0);
        let seed=414527;
        for(let i=0;i<samples;i++){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          data[i]=seed/2147483648-1;
        }
      }
      const end=t+cue.length;
      const noise=audioCtx.createBufferSource(),filter=audioCtx.createBiquadFilter(),air=audioCtx.createGain();
      noise.buffer=weaponNoise;
      filter.type='lowpass';filter.frequency.setValueAtTime(cue.cutoff,t);
      filter.frequency.exponentialRampToValueAtTime(cue.endCutoff,end);
      air.gain.setValueAtTime(.001,t);air.gain.linearRampToValueAtTime(cue.noise,t+(cue.attack??.009));
      air.gain.exponentialRampToValueAtTime(.001,end);
      noise.connect(filter);filter.connect(air);air.connect(output);noise.start(t);noise.stop(end);
      const tone=audioCtx.createOscillator(),body=audioCtx.createGain();
      tone.type='triangle';tone.frequency.setValueAtTime(cue.pitch,t);
      tone.frequency.exponentialRampToValueAtTime(cue.endPitch,end);
      body.gain.setValueAtTime(.001,t);body.gain.linearRampToValueAtTime(cue.body,t+(cue.attack??.014));
      body.gain.exponentialRampToValueAtTime(.001,end);
      tone.connect(body);body.connect(output);tone.start(t);tone.stop(end);
    }
    const boarCues={
      doorThud:{length:.21,cutoff:1090,endCutoff:130,noise:.28,pitch:142,endPitch:50,body:.26,attack:.004},
      doorSplit:{length:.32,cutoff:4300,endCutoff:310,noise:.39,pitch:204,endPitch:64,body:.18,attack:.003},
      doorCrash:{length:.71,cutoff:5900,endCutoff:168,noise:.49,pitch:128,endPitch:37,body:.3,attack:.005},
      hoof:{length:.106,cutoff:2180,endCutoff:112,noise:.15,pitch:168,endPitch:66,body:.106,attack:.003},
      hoofWet:{length:.16,cutoff:1260,endCutoff:280,noise:.195,pitch:127,endPitch:58,body:.079,attack:.01},
      boarSniff:{length:.32,cutoff:2140,endCutoff:320,noise:.105,pitch:128,endPitch:81,body:.015,attack:.066},
      grunt:{length:.295,cutoff:1470,endCutoff:375,noise:.14,pitch:108,endPitch:63,body:.078,attack:.047,voice:true},
      boarRush:{length:.34,cutoff:1880,endCutoff:230,noise:.19,pitch:128,endPitch:78,body:.083,attack:.048,voice:true},
      boarBoss:{length:.46,cutoff:1450,endCutoff:105,noise:.19,pitch:86,endPitch:43,body:.109,attack:.054,voice:true},
      boarHurt:{length:.21,cutoff:2460,endCutoff:520,noise:.115,pitch:276,endPitch:141,body:.076,attack:.022,voice:true},
      die:{length:.53,cutoff:1640,endCutoff:205,noise:.16,pitch:173,endPitch:47,body:.092,attack:.057,voice:true}
    };
    const uiCue=key=>key==='ui'||key==='gpsOn'||key==='gpsMode'||key==='gpsTarget';
    function snd(type,level=1,pan=0,position=null){
      if(!audioCtx)return;
      try{
        const t=audioCtx.currentTime;
        let g=audioCtx.createGain();
        const bus=(uiCue(type)?interfaceGain:effectsGain)||audioMaster||audioCtx.destination;
        // Coordinates already follow the listener. Distance is applied by the caller.
        if(position&&audioCtx.createPanner){
          const p=audioCtx.createPanner();
          p.panningModel='HRTF';p.rolloffFactor=0;
          p.positionX.value=position.x;p.positionY.value=position.y;p.positionZ.value=position.z;
          g.connect(p);p.connect(bus);
        }else if(pan&&audioCtx.createStereoPanner){
          const stereo=audioCtx.createStereoPanner();stereo.pan.value=Math.min(1,Math.max(-1,pan));
          g.connect(stereo);stereo.connect(bus);
        }else g.connect(bus);
        const sample=fieldCues[type];
        const key=sample?.[0]||type;
        const extra=audioNs.swordSounds?.regions?.[key]||audioNs.impactSounds?.regions?.[key]||audioNs.trailSounds?.regions?.[key];
        if((sample||extra)&&playField(key,g,t,(sample?.[1]??1)*level,sample?.[2],type,
            extra&&!uiCue(type)?effects:null)){
          // Keep the original transients and room reflections on their own gain node.
          if(!sample?.[3])return;
          const output=g;
          g=audioCtx.createGain();g.connect(output);
          level*=sample[3];
        }else type=fallback[type]||type;
        if(Object.hasOwn(weaponCues,type)){
          g.gain.value=level;
          const pistol=type==='pistol'||type==='pistolRoom';
          if(!pistol)playWeaponCue(weaponCues[type],g,t);
          if(type==='krotPulse'){
            playWeaponCue(weaponCues.krotSoil,g,t+.065);
            playWeaponCue({...weaponCues.krotPulse,cutoff:690,noise:.19,pitch:77,body:.13,attack:.04},g,t+.164);
            playWeaponCue({...weaponCues.krotSoil,cutoff:3200,noise:.064},g,t+.34);
          }else if(type==='krotSet'||type==='krotMud'){
            playWeaponCue({...weaponCues.krotSoil,length:.19,noise:.062},g,t+.025);
          }else if(type==='sledCatch'){
            playWeaponCue({...weaponCues.sledCatch,length:.24,noise:.028,pitch:1720,endPitch:1630,body:.036},g,t+.036);
            playWeaponCue(weaponCues.sledLand,g,t+.065);
          }else if(type==='sobolFloor'){
            playWeaponCue({...weaponCues.sobolFloor,pitch:2410,body:.024,noise:.028},g,t+.064);
          }else if(type==='sobolLeather'){
            playWeaponCue({...weaponCues.sobolLeather,length:.10,cutoff:2050,noise:.047,body:.009},g,t+.095);
          }
          if(type==='rocketLaunch'||type==='rocketImpact'){
            const hit=type==='rocketImpact',i=echoIndex++%4;
            playWeaponCue({length:.50,cutoff:hit?1350:3210,endCutoff:90,noise:.25,pitch:84+i*3,
              endPitch:33,body:.17,attack:.017},g,t+.026);
            playWeaponCue({length:.48,cutoff:904,endCutoff:140,noise:.14,pitch:93,endPitch:40,
              body:.083,attack:.052},g,t+(hit?.265:.132)+i*.011);
            if(hit)for(let k=0;k<4;k++)playWeaponCue({length:.1,cutoff:3200-320*k,endCutoff:340,
              noise:.075,pitch:430-k*61,endPitch:135,body:.028},g,t+.29+k*.095+i*.008);
          }
          if(type==='gromEquip'||type==='gromOpen'||type==='gromSeat')
            playWeaponCue(weaponCues.gromCloth,g,t+.062);
          if(pistol){
            const room=type==='pistolRoom',v=echoIndex++%5;
            playWeaponCue({...sobolShot,pitch:223+v*8,cutoff:5670+v*220,noise:.35+.015*v},g,t);
            const echo=audioCtx.createStereoPanner?.();
            if(echo){
              echo.pan.value=(v%2?1:-1)*(room?.16:.36);
              echo.connect(g);
            }
            playWeaponCue({length:.074,cutoff:4620,endCutoff:820,noise:.105,pitch:860+23*v,
              endPitch:208,body:.036,attack:.002},g,t+.028);
            playWeaponCue({length:room?.19:.45,cutoff:room?2940:1290,endCutoff:110,noise:room?.21:.145,
              pitch:134+v*4,endPitch:43,body:.09,attack:.012},echo||g,t+(room?.034:.117)+v*.003);
          }
          if(type==='sniper'||type==='sniperRoom'){
            const room=type==='sniperRoom',v=echoIndex++%4;
            playWeaponCue({length:.096,cutoff:5100,endCutoff:730,noise:.14,pitch:740+17*v,
              endPitch:160,body:.049,attack:.002},g,t+.034);
            playWeaponCue({length:room?.18:.49,cutoff:room?2510:1440,endCutoff:93,noise:.18,
              pitch:86+v*3,endPitch:36,body:.105,attack:.023},g,t+(room?.042:.108)+v*.005);
            if(!room)playWeaponCue({length:.51,cutoff:960,endCutoff:120,noise:.092,
              pitch:80,endPitch:42,body:.04,attack:.04},g,t+.289+v*.011);
          }
          if(type==='smg'||type==='smgRoom'){
            const room=type==='smgRoom',v=echoIndex++%5;
            playWeaponCue({length:.06,cutoff:4480+175*v,endCutoff:920,noise:.11,pitch:640+31*v,
              endPitch:187,body:.044,attack:.002},g,t+.011+v*.001);
            playWeaponCue({length:room?.15:.34,cutoff:room?2510:1270,endCutoff:168,noise:room?.135:.09,
              pitch:94+v*5,endPitch:40,body:.049,attack:.012},g,t+(room?.031:.105)+v*.003);
          }
          if(type==='rifle'||type==='rifleRoom'){
            const room=type==='rifleRoom',variation=echoIndex++%4;
            playWeaponCue({length:.074,cutoff:4320,endCutoff:850,noise:.094,pitch:630+variation*31,
              endPitch:179,body:.051,attack:.003},g,t+.018);
            playWeaponCue({length:room?.19:.4,cutoff:room?2400:1250,endCutoff:141,noise:room?.19:.135,
              pitch:97+variation*4,endPitch:39,body:.078,attack:.017},g,t+(room?.034:.115)+variation*.006);
          }
          if(type==='shotgun'){
            const variant=echoIndex++%3;
            playWeaponCue({length:.50,cutoff:1440+variant*140,endCutoff:98,noise:.24,
              pitch:86+variant*4,endPitch:37,body:.17,attack:.013},g,t+.018);
            playWeaponCue({length:.47,cutoff:1150,endCutoff:162,noise:.13,
              pitch:98,endPitch:55,body:.049,attack:.026},g,t+.136+variant*.009);
          }
          if(type==='crossbow')playWeaponCue({length:.29,cutoff:1550,endCutoff:120,noise:.096,
            pitch:119,endPitch:106,body:.073,attack:.008},g,t+.018);
        } else if(type==='ui'){
          const o=audioCtx.createOscillator();o.type='sine';o.frequency.setValueAtTime(520,t);o.frequency.exponentialRampToValueAtTime(340,t+.06);g.gain.setValueAtTime(.035,t);g.gain.exponentialRampToValueAtTime(.001,t+.08);o.connect(g);o.start();o.stop(t+.09);
        } else if(type==='bazooka'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(160,t); o.frequency.exponentialRampToValueAtTime(35,t+0.22);
          g.gain.setValueAtTime(0.34,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.26);
          o.connect(g); o.start(); o.stop(t+0.28);
        } else if(type==='empty'){
          const o=audioCtx.createOscillator();
          o.type='square'; o.frequency.setValueAtTime(110,t);
          g.gain.setValueAtTime(0.07,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.04);
          o.connect(g); o.start(); o.stop(t+0.05);
        } else if(type==='shopBell'){
          for(const [delay,freq,volume] of [[0,987.77,.061],[0,2007,.015],[.145,1318.51,.045]]){
            const start=t+delay,o=audioCtx.createOscillator(),v=audioCtx.createGain();
            o.frequency.value=freq;v.gain.setValueAtTime(.0001,start);
            v.gain.exponentialRampToValueAtTime(volume*level,start+.009);
            v.gain.exponentialRampToValueAtTime(.0001,start+.85);
            o.connect(v);v.connect(g);o.start(start);o.stop(start+.87);
          }
        } else if(type==='pickup'){
          const o=audioCtx.createOscillator();
          o.type='sine'; o.frequency.setValueAtTime(500,t); o.frequency.exponentialRampToValueAtTime(1200,t+0.15);
          g.gain.setValueAtTime(0.15,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.2);
          o.connect(g); o.start(); o.stop(t+0.2);
        } else if(type==='iceStep'){
          g.gain.value=level;
          playWeaponCue({length:.12,cutoff:4580,endCutoff:1350,noise:.092,pitch:295,endPitch:81,body:.041,attack:.004},g,t);
          playWeaponCue({length:.20,cutoff:1690,endCutoff:480,noise:.029,pitch:154,endPitch:111,body:.016,attack:.012},g,t+.036);
        } else if(type==='bubble'||type==='wade'){
          g.gain.value=level;
          const deep=type==='bubble';
          playWeaponCue({length:.32,cutoff:deep?540:2650,endCutoff:330,noise:.116,pitch:148,endPitch:74,body:.031,attack:.03},g,t);
          playWeaponCue({length:.18,cutoff:deep?720:3700,endCutoff:510,noise:.056,pitch:305,endPitch:488,body:.009,attack:.012},g,t+.084);
        } else if(type==='step'){
          if(natureState&&!natureState.indoor){
            if(natureState.snow>.3)playWeaponCue({length:.15,cutoff:5250,endCutoff:560,noise:.113,pitch:122,endPitch:48,body:.027,attack:.024},g,t);
            else if(natureState.wet>.41)playWeaponCue({length:.16,cutoff:1840,endCutoff:235,noise:.095,pitch:97,endPitch:65,body:.026,attack:.019},g,t);
          }
          const o=audioCtx.createOscillator();
          o.type='triangle'; o.frequency.setValueAtTime(55,t); o.frequency.exponentialRampToValueAtTime(22,t+0.08);
          g.gain.setValueAtTime(0.04,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.08);
          o.connect(g); o.start(); o.stop(t+0.09);
        } else if(type==='levelup'){
          const o=audioCtx.createOscillator();
          o.type='sine'; o.frequency.setValueAtTime(400,t); o.frequency.exponentialRampToValueAtTime(900,t+0.35);
          g.gain.setValueAtTime(0.22,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.4);
          o.connect(g); o.start(); o.stop(t+0.4);
        } else if(type==='boss'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(80,t); o.frequency.linearRampToValueAtTime(40,t+0.8);
          g.gain.setValueAtTime(0.35,t); g.gain.linearRampToValueAtTime(0,t+0.9);
          o.connect(g); o.start(); o.stop(t+0.9);
        } else if(type==='hit'){
          const o=audioCtx.createOscillator();
          o.type='triangle'; o.frequency.setValueAtTime(180,t); o.frequency.exponentialRampToValueAtTime(35,t+0.14);
          g.gain.setValueAtTime(0.2*level,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.14);
          o.connect(g); o.start(); o.stop(t+0.15);
        } else if(Object.hasOwn(boarCues,type)){
          g.gain.value=level;
          const cue=boarCues[type];
          playWeaponCue(cue,g,t);
          if(type==='doorSplit'||type==='doorCrash'){
            // The grain gives in short bursts. The two leaves then hit
            // the floor .089 s apart, matching the offset in createDoorDamage.
            const broken=type==='doorCrash';
            for(const delay of broken?[.022,.071,.165,.22]:[.031,.076])
              playWeaponCue({length:.086,cutoff:5480,endCutoff:460,noise:.25,pitch:347-delay*533,
                endPitch:93,body:.077,attack:.001},g,t+delay);
            if(broken){
              for(const delay of [.61,.699])playWeaponCue(boarCues.doorThud,g,t+delay);
              for(const [i,pitch] of [2450,3630,1990,3170,4140,2680].entries())
                playWeaponCue({length:.12+i*.018,cutoff:8500,endCutoff:2480,noise:.076,pitch,
                  endPitch:pitch*.975,body:.021,attack:.002},g,t+.073+i*.084);
            }
          }
          if(cue.voice){
            // Short, rough, descending throat pulses underneath the breath.
            const count=Math.floor(cue.length*18);
            for(let i=0;i<count;i++){
              const phase=i/count,time=t+.025+i*.046;
              const pitch=cue.pitch*(1.16-.48*phase+.095*Math.sin(i*2.7));
              const gain=cue.body*(1-phase)*.59;
              playWeaponCue({length:.078,cutoff:650+pitch*4,endCutoff:260,noise:gain*1.6,
                pitch,endPitch:Math.max(36,pitch*.68),body:gain,attack:.011},g,time);
            }
          }
        }
      }catch(e){}
    }
    // Nature has its own user-controlled bus. No wall-clock thunder timers:
    // the simulation of weather emits a sequence number after the sound delay.
    let nature=null,nextMix=0,lastThunder=0,natureState=null;
    let submerged=false;
    const subFilter=()=>{ // Keep interface and music outside the water filter.
      const filter=audioCtx.createBiquadFilter();
      filter.type='lowpass';filter.frequency.value=21000;filter.Q.value=-3;
      effectsGain.disconnect();effectsGain.connect(filter);filter.connect(audioMaster);
      return filter;
    };
    let waterFilter;
    function stopEffects(){
      if(!audioCtx)return;
      for(const src of effects)src.stop();
      effects.clear();
    }
    function createNature(){
      const ctx=audioCtx,bus=ctx.createGain(),rate=ctx.sampleRate;
      bus.gain.value=0;bus.connect(audioMaster);
      const noise=ctx.createBuffer(1,Math.floor(rate*4.3),rate),data=noise.getChannelData(0);
      let seed=0x791bbe3;
      function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
      for(let i=0;i<data.length;i++)data[i]=rand()*2-1;
      function layer(type,frequency,offset,q){
        const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
        src.buffer=noise;src.loop=true;filter.type=type;filter.frequency.value=frequency;filter.Q.value=q;
        gain.gain.value=0;src.connect(filter);filter.connect(gain);gain.connect(bus);src.start(0,offset);
        return {filter,gain:gain.gain};
      }
      const gust=layer('lowpass',390,0,.62),rain=layer('bandpass',3180,.97,.56);
      const shelter=layer('bandpass',675,1.77,1.4);
      const surf=layer('lowpass',920,2.52,.62),foam=layer('bandpass',2450,3.29,.74);
      // Only run long loops while the corresponding weather / coast is audible.
      const beds=new Map(),calls=new Set();
      function bed(key,value,t){
        const bank=bankFor(key);
        if(!bank)return false;
        let entry=beds.get(key);
        if(!entry&&value>.001){
          const region=bank.regions[key]?.[0];
          if(!validRegion(region,bank))return false;
          const [start,length]=region;
          const src=ctx.createBufferSource(),amp=ctx.createGain();
          src.buffer=bank.buffer;src.loop=true;src.loopStart=start;src.loopEnd=start+length;
          amp.gain.value=0;src.connect(amp);amp.connect(bus);src.start(t,start);
          entry={src,amp};beds.set(key,entry);
        }
        if(entry){
          entry.amp.gain.setTargetAtTime(value,t,.12);
          if(value<=.001){entry.src.stop(t+.62);beds.delete(key);}
        }
        return true;
      }
      function quiet(t){
        bus.gain.setTargetAtTime(0,t,.025);
        for(const src of calls)src.stop(t+.14);
        calls.clear();
        for(const {src,amp} of beds.values()){
          amp.gain.setTargetAtTime(0,t,.025);src.stop(t+.14);
        }
        beds.clear();
      }

      let callAt=ctx.currentTime+3,dropAt=0,coastAt=0,treeAt=0,tentAt=0,dripAt=0;
      let hushUntil=0,flockAt=0,forecast=false,forestCall=0,coastCall=0;
      const field=(key,t,level=1)=>playField(key,bus,t,level,1,key,calls);
      function startle(t,w){
        if(!w||w.indoor||w.underwater||w.night>.7||w.surf>.55||w.ice>.55||w.rain>.18||w.snowfall>.4)return;
        if(t>=flockAt){
          for(const src of calls)if(src.bird)src.stop(t+.04);
          field('wings',t+.14,.97);flockAt=t+23+rand()*12;
        }
        hushUntil=t+6;callAt=Math.max(callAt,hushUntil+rand()*3);
      }
      function surroundings(t,w,shore){
        const open=!w.indoor&&!w.underwater,ice=w.ice||0;
        const woods=open?1-Math.max(shore,ice):0;
        const calm=w.rain<.08&&w.wind<.6&&w.snowfall<.35,night=w.night>.7;
        bed('pines',woods*Math.max(0,Math.min(.72,(w.wind-.21)*1.1)),t);
        bed('blizzard',open&&w.snowfall>.75?Math.max(0,Math.min(1,w.wind-.54)):0,t);
        bed('crickets',w.season==='summer'&&calm&&night&&t>hushUntil?woods*.86:0,t);
        bed('under',w.underwater?.72:0,t);
        bed('tinRoof',w.roof==='shop'&&!w.underwater?w.rain*.73:0,t);
        bed('canvasRoof',w.roof==='canvas'&&!w.underwater?w.rain*.88:0,t);
        if(w.forecast&&!forecast&&open){field('gust',t,.72);field('rumble',t+1.1,.78);}
        forecast=w.forecast;
        if(w.canvas>.02&&w.wind>.24&&!w.underwater&&t>=tentAt){
          field('tent',t,w.canvas*Math.min(.94,w.wind));tentAt=t+4+rand()*7;
        }
        if(woods>.4&&w.drips>0&&w.rain<.04&&t>=dripAt){
          field('drips',t,.85*w.drips);dripAt=t+3.4+rand()*2;
        }
        if(woods>.45&&t>=treeAt&&(w.wind>.61||w.season==='winter')){
          field(w.season==='winter'&&w.wind<.86?'frost':'groan',t,.65);treeAt=t+13+rand()*24;
        }
        if(open&&Math.max(shore,ice)>.28&&t>=coastAt){
          const key=ice>.28?(coastCall%2?'iceWater':'iceFlex'):(!night&&w.rain<.25&&coastCall%2===0?'gulls':'shingle');
          if(key!=='gulls'||t>hushUntil)field(key,t,.82*Math.max(shore,ice));
          coastCall++;coastAt=t+6+rand()*10;
        }
        if(woods>.47&&t>=callAt&&t>hushUntil&&calm){
          callAt=t+7+rand()*13;
          const i=forestCall++;
          if(night){
            if(i%5===2)field('wolf',t,.75);else birds(t,true);
          }else if(i%5===1)field('pecker',t,.87);
          else if(i%5===3)field('crow',t,.86);
          else if(i%5===4&&w.season==='summer'&&w.grass)field('insects',t,.75);
          else birds(t,false);
        }
      }
      function thunder(t,inside){
        if(playField('thunder',bus,t,inside?.48:1,1,'thunder',calls))return;
        for(let i=0;i<3;i++){
          const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain();
          const start=t+i*.31+rand()*.07,end=start+1.6+i*.49;
          src.buffer=noise;
          filter.type='lowpass';filter.frequency.setValueAtTime(i===0?550:218,start);
          filter.frequency.exponentialRampToValueAtTime(69,end);
          g.gain.setValueAtTime(.0001,start);
          g.gain.linearRampToValueAtTime((inside?.43:.73)/(i+1),start+.085+i*.14);
          g.gain.exponentialRampToValueAtTime(.001,end);
          src.connect(filter);filter.connect(g);g.connect(bus);src.start(start,rand()*.6);src.stop(end);
        }
      }
      function birds(t,night){
        if(playField(night?'owl':'birds',bus,t,1,1,night?'owl':'birds',calls))return;
        const f=night?398:1700+rand()*1200;
        for(let i=0;i<(night?2:3);i++){
          const start=t+i*(night?.47:.19),end=start+(night?.31:.127);
          const tone=ctx.createOscillator(),g=ctx.createGain();
          tone.frequency.setValueAtTime(f*(1+i*.054),start);
          tone.frequency.exponentialRampToValueAtTime(f*(night?1.06:1.39),start+.046);
          tone.frequency.exponentialRampToValueAtTime(f*(night?.86:.97),end);
          g.gain.setValueAtTime(.0001,start);g.gain.linearRampToValueAtTime(night?.017:.006,start+.03);
          g.gain.exponentialRampToValueAtTime(.0001,end);
          tone.connect(g);g.connect(bus);tone.start(start);tone.stop(end);
        }
      }
      function mix(t,w,volume){
        const inside=w.indoor||w.underwater;
        bus.gain.setTargetAtTime(volume,t,.075);
        const shore=w.surf||0,swell=w.swell||0;
        const waves=bed('sea',w.underwater?0:shore*(.63+.29*swell),t);
        const shower=bed('rain',w.rain*(w.underwater?0:w.indoor?.13:.85),t);
        surf.gain.setTargetAtTime(shore*(.14+.15*swell)*(waves&&!w.underwater?.28:1),t,.33);
        surf.filter.frequency.setTargetAtTime(w.underwater?158:480+730*swell,t,.28);
        foam.gain.setTargetAtTime(w.underwater?0:shore*(.009+.033*swell*swell)*(waves?.22:1),t,.21);
        gust.gain.setTargetAtTime((.029+.16*w.wind)*(inside?.14:1),t,.24);
        gust.filter.frequency.setTargetAtTime(235+465*w.wind,t,.25);
        rain.gain.setTargetAtTime(w.rain*(inside?.012:shower?.012:.059),t,.19);
        shelter.gain.setTargetAtTime(w.indoor?w.rain*.112:0,t,.17);
        if(t>=dropAt&&w.rain>.04&&!w.underwater&&(!shower||inside)){
          dropAt=t+.055+rand()*.22/(w.rain+.25);
          playWeaponCue({length:.078,cutoff:inside?1640:4420,endCutoff:612,noise:.027*w.rain,
            pitch:inside?635:1220,endPitch:240,body:inside?.015:.004,attack:.002},bus,t);
        }
        surroundings(t,w,shore);
        if(w.thunder!==lastThunder){lastThunder=w.thunder;thunder(t,inside);}
      }
      return {bus,mix,quiet,startle};
    }
    function updateNature(state,volume,active){
      if(!active&&natureState)stopEffects();
      natureState=active?state:null;
      if(!audioCtx||!audioMaster)return;
      const t=audioCtx.currentTime;
      const below=Boolean(active&&state?.underwater);
      if(below!==submerged&&effectsGain){
        submerged=below;waterFilter??=subFilter();
        waterFilter.frequency.setTargetAtTime(below?540:21000,t,.065);
      }
      if(!active||!volume||audioCtx.state!=='running'){
        if(state)lastThunder=state.thunder;
        if(nature&&nextMix!==0){nature.quiet(t);nextMix=0;}
        return;
      }
      if(t<nextMix)return;
      if(!nature)nature=createNature();
      nature.mix(t,state,volume);nextMix=t+.09;
    }
    function setVolume(value){if(audioMaster)audioMaster.gain.value=value;}
    let roomGain=null,indoors=false;
    function setIndoor(inside){
      if(inside===indoors)return;
      indoors=inside;
      if(roomGain)roomGain.gain.setTargetAtTime(inside?.32:1,audioCtx.currentTime,.18);
    }
    // One looping source, independent of the effects and weather buses.
    let musicBuffer=null,musicSource=null,musicRequested=false;
    async function updateMusic(){
      if(!audioCtx||!musicGain||!channels.music||musicSource||audioCtx.state!=='running')return;
      if(!musicBuffer){
        if(musicRequested||!audioNs.forestMusic)return;
        musicRequested=true;
        try{
          musicBuffer=await decodeRecording(audioNs.forestMusic);
        }catch(error){
          console.warn('Music unavailable',error.name);
          return;
        }
        // Volume or playback state may have changed during decoding.
        if(!channels.music||audioCtx.state!=='running')return;
      }
      if(!roomGain){
        roomGain=audioCtx.createGain();
        roomGain.gain.value=indoors?.32:1;
        roomGain.connect(musicGain);
      }
      const source=audioCtx.createBufferSource();
      source.buffer=musicBuffer;
      source.loop=true;
      source.connect(roomGain);
      source.onended=()=>{
        source.disconnect();
        musicSource=null;
        if(channels.music)updateMusic();
      };
      musicSource=source;
      source.start();
    }

    function setChannelVolume(channel,value){
      if(!(channel in channels))return;
      channels[channel]=Math.max(0,Math.min(1,Number(value)||0));
      const gain={effects:effectsGain,interface:interfaceGain,music:musicGain}[channel];
      if(!gain||!audioCtx)return;
      if(channel==='music'){
        const t=audioCtx.currentTime;
        gain.gain.setTargetAtTime(channels.music*musicLevel,t,channels.music?.05:.01);
        if(!channels.music&&musicSource)musicSource.stop(t+.06);
        else updateMusic();
      }else gain.gain.setTargetAtTime(channels[channel],audioCtx.currentTime,.05);
    }
    function resume(){
      if(audioCtx&&audioCtx.state==='suspended'){
        const result=audioCtx.resume();
        result?.then?.(updateMusic).catch?.(()=>{});
        return result;
      }
      updateMusic();return null;
    }
    return {init:initAudio,play:snd,startle:()=>{if(nextMix)nature?.startle(audioCtx.currentTime,natureState);},updateNature,setIndoor,warnDoor,stopKeeper,setVolume,setChannelVolume,resume};
  };
})();
