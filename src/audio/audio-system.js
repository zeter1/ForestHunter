(()=>{
  'use strict';
  const root=globalThis.ForestHunter??=(Object.create(null));
  const audioNs=root.audio??=(Object.create(null));

  audioNs.createAudioSystem=function createAudioSystem(getVolume){
    let audioCtx,audioMaster,effectsGain,interfaceGain,musicGain,ambient=[],rocketNoise;
    const channels={effects:1,interface:.55,music:0};
    const rocketCues={
      rocketLaunch:{length:.25,cutoff:1950,endCutoff:380,noise:.44,pitch:142,endPitch:50,body:.26},
      rocketImpact:{length:.52,cutoff:860,endCutoff:95,noise:.54,pitch:94,endPitch:34,body:.31},
      rocketReady:{length:.095,cutoff:2900,endCutoff:1100,noise:.20,pitch:670,endPitch:380,body:.09}
    };
    function initAudio(){try{audioCtx=new(window.AudioContext||window.webkitAudioContext)();audioMaster=audioCtx.createGain();audioMaster.gain.value=getVolume();audioMaster.connect(audioCtx.destination);effectsGain=audioCtx.createGain();interfaceGain=audioCtx.createGain();musicGain=audioCtx.createGain();for(const [g,k] of [[effectsGain,'effects'],[interfaceGain,'interface'],[musicGain,'music']]){g.gain.value=channels[k];g.connect(audioMaster);}}catch(e){}}
    function playRocketCue(cue,output,t){
      if(!rocketNoise){
        const samples=Math.ceil(audioCtx.sampleRate*.54);
        rocketNoise=audioCtx.createBuffer(1,samples,audioCtx.sampleRate);
        const data=rocketNoise.getChannelData(0);
        let seed=414527;
        for(let i=0;i<samples;i++){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          data[i]=seed/2147483648-1;
        }
      }
      const end=t+cue.length;
      const noise=audioCtx.createBufferSource(),filter=audioCtx.createBiquadFilter(),air=audioCtx.createGain();
      noise.buffer=rocketNoise;
      filter.type='lowpass';filter.frequency.setValueAtTime(cue.cutoff,t);
      filter.frequency.exponentialRampToValueAtTime(cue.endCutoff,end);
      air.gain.setValueAtTime(.001,t);air.gain.linearRampToValueAtTime(cue.noise,t+.009);
      air.gain.exponentialRampToValueAtTime(.001,end);
      noise.connect(filter);filter.connect(air);air.connect(output);noise.start(t);noise.stop(end);
      const tone=audioCtx.createOscillator(),body=audioCtx.createGain();
      tone.type='triangle';tone.frequency.setValueAtTime(cue.pitch,t);
      tone.frequency.exponentialRampToValueAtTime(cue.endPitch,end);
      body.gain.setValueAtTime(.001,t);body.gain.linearRampToValueAtTime(cue.body,t+.014);
      body.gain.exponentialRampToValueAtTime(.001,end);
      tone.connect(body);body.connect(output);tone.start(t);tone.stop(end);
    }
    function snd(type,level=1){
      if(!audioCtx)return;
      try{
        const t=audioCtx.currentTime;
        const g=audioCtx.createGain();
        g.connect((type==='ui'?interfaceGain:effectsGain)||audioMaster||audioCtx.destination);
        if(Object.hasOwn(rocketCues,type)){
          g.gain.value=level;
          playRocketCue(rocketCues[type],g,t);
        } else if(type==='ui'){
          const o=audioCtx.createOscillator();o.type='sine';o.frequency.setValueAtTime(520,t);o.frequency.exponentialRampToValueAtTime(340,t+.06);g.gain.setValueAtTime(.035,t);g.gain.exponentialRampToValueAtTime(.001,t+.08);o.connect(g);o.start();o.stop(t+.09);
        } else if(type==='pistol'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(650,t); o.frequency.exponentialRampToValueAtTime(80,t+0.09);
          g.gain.setValueAtTime(0.2,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.11);
          o.connect(g); o.start(); o.stop(t+0.12);
        } else if(type==='smg'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(500,t); o.frequency.exponentialRampToValueAtTime(60,t+0.06);
          g.gain.setValueAtTime(0.13,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.07);
          o.connect(g); o.start(); o.stop(t+0.08);
        } else if(type==='shotgun'){
          const n=audioCtx.createBuffer(1,audioCtx.sampleRate*0.22,audioCtx.sampleRate);
          const d=n.getChannelData(0);
          for(let i=0;i<d.length;i++) d[i]=(Math.random()*2-1)*Math.exp(-i/(audioCtx.sampleRate*0.022));
          const src=audioCtx.createBufferSource(); src.buffer=n;
          g.gain.setValueAtTime(0.35,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.2);
          src.connect(g); src.start();
        } else if(type==='rifle'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(700,t); o.frequency.exponentialRampToValueAtTime(55,t+0.1);
          g.gain.setValueAtTime(0.25,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.12);
          o.connect(g); o.start(); o.stop(t+0.13);
        } else if(type==='sniper'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(900,t); o.frequency.exponentialRampToValueAtTime(40,t+0.18);
          g.gain.setValueAtTime(0.38,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.22);
          o.connect(g); o.start(); o.stop(t+0.24);
        } else if(type==='crossbow'){
          const o=audioCtx.createOscillator();
          o.type='sine'; o.frequency.setValueAtTime(300,t); o.frequency.exponentialRampToValueAtTime(70,t+0.08);
          g.gain.setValueAtTime(0.18,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.1);
          o.connect(g); o.start(); o.stop(t+0.12);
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
        } else if(type==='pickup'){
          const o=audioCtx.createOscillator();
          o.type='sine'; o.frequency.setValueAtTime(500,t); o.frequency.exponentialRampToValueAtTime(1200,t+0.15);
          g.gain.setValueAtTime(0.15,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.2);
          o.connect(g); o.start(); o.stop(t+0.2);
        } else if(type==='step'){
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
          g.gain.setValueAtTime(0.2,t); g.gain.exponentialRampToValueAtTime(0.01,t+0.14);
          o.connect(g); o.start(); o.stop(t+0.15);
        } else if(type==='die'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(180,t); o.frequency.linearRampToValueAtTime(35,t+0.55);
          g.gain.setValueAtTime(0.14,t); g.gain.linearRampToValueAtTime(0,t+0.58);
          o.connect(g); o.start(); o.stop(t+0.6);
        } else if(type==='grunt'){
          const o=audioCtx.createOscillator();
          o.type='sawtooth'; o.frequency.setValueAtTime(130,t); o.frequency.linearRampToValueAtTime(55,t+0.28);
          g.gain.setValueAtTime(0.1,t); g.gain.linearRampToValueAtTime(0,t+0.3);
          o.connect(g); o.start(); o.stop(t+0.3);
        }
      }catch(e){}
    }
    function setVolume(value){if(audioMaster)audioMaster.gain.value=value;}
    function updateAmbient(){
      if(!audioCtx||audioCtx.state!=='running'||!musicGain)return;
      if(channels.music<=0){for(const o of ambient){try{o.stop();}catch(e){}}ambient=[];return;}
      if(ambient.length)return;
      const frequencies=[55,82.41,110,164.81];
      frequencies.forEach((f,i)=>{
        const o=audioCtx.createOscillator(),gain=audioCtx.createGain();
        o.type=i===0?'sine':'triangle';o.frequency.value=f;
        gain.gain.value=[.035,.018,.012,.007][i];o.connect(gain);gain.connect(musicGain);o.start();ambient.push(o);
      });
    }
    function setChannelVolume(channel,value){
      if(!(channel in channels))return;
      channels[channel]=Math.max(0,Math.min(1,Number(value)||0));
      const gain={effects:effectsGain,interface:interfaceGain,music:musicGain}[channel];
      if(gain&&audioCtx)gain.gain.setTargetAtTime(channels[channel],audioCtx.currentTime,.05);
      if(channel==='music')updateAmbient();
    }
    function resume(){
      if(audioCtx&&audioCtx.state==='suspended'){
        const result=audioCtx.resume();
        result?.then?.(updateAmbient).catch?.(()=>{});
        return result;
      }
      updateAmbient();return null;
    }
    return {init:initAudio,play:snd,setVolume,setChannelVolume,resume};
  };
})();
