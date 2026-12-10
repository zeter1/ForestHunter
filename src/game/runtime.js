
if(!window.THREE){
  const failedUi=globalThis.ForestHunter?.ui;
  const failedLanguage=failedUi?.menu?.prefs?.language==='en'?'en':'ru';
  document.documentElement.lang=failedLanguage;
  const failedText=(key,fallback)=>failedUi?.gameLocale?.format(key,{},failedLanguage)||fallback;
  document.getElementById('gc').innerHTML=`
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#071007;color:#fff;padding:30px;text-align:center;font-family:Segoe UI,sans-serif">
      <div style="max-width:720px;background:rgba(0,0,0,.65);border:1px solid #775500;border-radius:16px;padding:28px">
        <h1 style="color:#ffaa00;margin-bottom:14px">${failedText('loadFailureTitle','Не удалось загрузить Three.js')}</h1>
        <p style="line-height:1.6;color:#ddd">${failedText('loadFailureBody','Проверьте подключение к интернету и перезагрузите страницу. Игра попробовала загрузить библиотеку с двух серверов.')}</p>
      </div>
    </div>`;
}else{
// ===== MODULE BINDINGS =====
const ForestHunter=globalThis.ForestHunter;
if(!ForestHunter?.core||!ForestHunter?.game||!ForestHunter?.ai||!ForestHunter?.weapons||!ForestHunter?.audio||!ForestHunter?.ui){
  throw new Error('Forest Hunter modules were not loaded in the expected order');
}
const {readJson,writeJson}=ForestHunter.core;
const {CFG,createEnvironmentSystem,createUpgradeCatalog,canOfferUpgrade,upgradeCardCount,advanceXpState,SHOP_PRICES,SHOP_AMMO,killCash,shopOffer,createShopStock,restockShop,stockOffer,shopPurchasePlan,shopSaleOffer,returnShopStock,awardShopTrophy,addShopReputation,shopReputationDiscount,SHOP_TROPHIES}=ForestHunter.game;
const {DIFFICULTIES,BOAR_VARIANTS,BS,canJoinAttack,queueMovementDecision,chargeSpeed,chooseVariant,boarCap,stepBoarState}=ForestHunter.ai;
const {WDEFS,AMMO_COLORS,AMMO_NAMES,createWeapon,weaponFireGate,rollShotDamage,shotSpread,beginReloadState,reloadProgress,stepReloadFrame,deployableLimit,advanceDeployableState,selectDeployableTarget,blastFalloff,selectHitCandidate,rayCircleDistanceXZ}=ForestHunter.weapons;
const {createAudioSystem}=ForestHunter.audio;
const {createDomCache,buildPlayerHud,buildWeaponHud,buildContractHud,buildDeployableHud,countAliveBoars}=ForestHunter.ui;
const menu=ForestHunter.ui.menu;
const gameLocale=ForestHunter.ui.gameLocale;
const gameMessage=gameLocale.message;
const gameText=(key,args={},fallback='')=>gameLocale.format(key,args,menu.prefs.language,fallback);
const weaponMessage=(type,fallback='')=>gameMessage('weapon.'+type,{},fallback);
const ammoMessage=(type,fallback='')=>gameMessage('ammo.'+type,{},fallback);
let appliedGameLanguage=null;
function renderGameMessage(value){
  if(value?.key==='upgradeAcquired'&&menu.prefs.language==='en')return gameText(value.key,{name:ForestHunter.ui.locale.translate(value.args.name)});
  return gameLocale.render(value,menu.prefs.language);
}
function applyGameLanguage(language){
  if(appliedGameLanguage===language)return;
  appliedGameLanguage=language;
  for(const [id,key] of Object.entries({'reload-label':'reload','boss-name':'bossName','esc-hint':'pauseHint','enemy-legend':'enemyLegend'})){
    document.getElementById(id).textContent=gameText(key);
  }
  for(const [id,key] of Object.entries({score:'score',lvl:'level',bcount:'boars',kcount:'kills'})){
    document.getElementById(id).firstChild.nodeValue=gameText(key);
  }
  const comboLabel=gameText('combo',{count:Math.max(1,P.combo)});
  DOM.combo.textContent=comboLabel;HUD_LAST.comboLabel=comboLabel;
  if(P.weapons.length)updateSlots();
  const msg=document.getElementById('msg');
  if(msg._gameMessage!=null)msg.textContent=renderGameMessage(msg._gameMessage);
  DOM.eventFeed?.querySelectorAll('.feed-item').forEach(item=>{if(item._gameMessage!=null)item.textContent=renderGameMessage(item._gameMessage);});
  const hint=document.getElementById('pickup-hint');
  if(hint._pickup)hint.textContent=hint._pickup.label();
  for(const s of shops){ForestHunter.assets.updateShopSigns(s.mesh,language,shopName(s.id));updateShopStockLabels(s);}
  sceneDirty=true;
  updateShopHud();if(shopOpen)renderShop();updateNavigator();updateShopInteraction();
  if(gameStarted&&gamePaused&&!gameOver)menu.pauseStats(P,SETTINGS.difficulty,runSeconds,runContracts);
}
let runSeconds=0,runContracts=0,ownedUpgrades=[],lockPending=false,lockTimer=0,previewCamera=null,previewClock=0,lastPreviewFrame=0;
let unlimitedArsenalActive=false;
const shops=[],shopWalls=[];let shopInteriorLight=null,shopLightSite=null;
const SHOP_DOOR_WIDTH=3.10,SHOP_DOOR_ANGLE=-Math.PI/2,SHOP_DOOR_SPEED=2.8;
const _doorLocalBox=new THREE.Box3(new THREE.Vector3(0,0,-.20),new THREE.Vector3(SHOP_DOOR_WIDTH,3.15,.20));
let gpsVisual=null,gpsRequested=false,gpsAmount=0,gpsCamp=-1;
let shopOpen=false,activeShop=null,navigatorTarget=0,shopCategory="all",shopQuery="",shopReceipt="",shopSelectedKey=null,shopQuantities=new Map();
const shopCart=new Map();let shopCartVersion=0;
const shopHistory=[];let shopHistorySequence=0;
const SHOP_HISTORY_LIMIT=100;
const SHOP_PRODUCT_RANGE=4.2,_shopProductRay=new THREE.Ray(),_shopProductHit=new THREE.Vector3();
const SETTINGS = {difficulty:'normal',diff:DIFFICULTIES.normal,quality:'medium',sensitivity:0.002,volume:0.7};

// ===== GLOBALS =====
let scene, camera, renderer, clock;
let playerObj;
let gameStarted=false, gamePaused=false, gameOver=false;
let keys={}, shooting=false, shootOnce=false, aimHeld=false;
let boars=[], pickups=[], structureBoxes=[];
let upgradeQueue=0;
let bossActive=false, bossBoar=null, bossSpawnPending=false, bossSpawnAt=0;
let jumpQueued=false, spawnTimer=0, lastHeadshotShot=-1;
let contract=null, lastContractId='', contractSerial=0;
let shootableProps=[], _propMeshes=[], deployables=[];
let upgradeCountdownToken=0, upgradeChoiceArmed=false;
let sunLight=null, environment=null;
let deathCinematic=null, lockRequestId=0, lockViaEscape=false, unlockedResume=false, nativeUnlockAt=-Infinity;
let viewBobTime=0, viewBobX=0, viewBobY=0, weaponSwayX=0, weaponSwayY=0;
const VISUAL_MAX={grass:1800,dust:280};
// Pre-built list of boar meshes for raycasting (maintained on spawn/die)
let _boarMeshes=[];

// ===== PERF / PRECACHE =====
const {createFrameMeter,stepAdaptiveWindow,sceneRenderMode,isGraphicsQuality,normalizeGraphicsQuality}=ForestHunter.game;
const PERF = {hudTick:0,lastFps:null,adaptiveLevel:0,slowWindows:0,fastWindows:0,sampling:false};
const frameMeter=createFrameMeter();
let sceneDirty=true,lastSceneMode='hidden';
const HUD_LAST = {};
const WEAPON_MODEL_CACHE = {};
const _screenCenter = new THREE.Vector2(0,0);
const _shootRay = new THREE.Raycaster();
const rocketRay = new THREE.Raycaster();
const rockets = [];
const ROCKET_RANGE = 70;
const ROCKET_SPEED = 125;
const ROCKET_VISUAL_RELOAD = 1.05;
const _knockDir = new THREE.Vector3();
const CACHE_VERSION = 'v2026-07-27-ultimate-6';
const SETTINGS_STORAGE_KEY = 'forestHunterSettingsV2';
const CACHE_NAME = `forest-hunter-${CACHE_VERSION}`;
const THREE_SRC = document.getElementById('three-src')?.src || 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
function canUseRuntimeCache(){
  // Service Worker / Cache API intentionally work only in secure contexts.
  // file:// is left untouched so the game does not break when opened directly.
  return location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}
async function pruneOldRuntimeCaches(){
  if(!('caches' in window))return;
  const names=await caches.keys();
  await Promise.all(names.map(n=>n.startsWith('forest-hunter-')&&n!==CACHE_NAME?caches.delete(n):false));
}
async function cacheGameAssets(force=false){
  if(!canUseRuntimeCache() || !('caches' in window)){
    console.warn('Forest Hunter cache: нужен запуск через localhost/HTTPS, file:// не поддерживает Cache API.');
    return false;
  }
  const urls=[location.href.split('#')[0],THREE_SRC];
  const cache=await caches.open(CACHE_NAME);
  if(!force){
    let missing=false;
    for(const url of urls){
      if(!(await cache.match(url))){missing=true;break;}
    }
    if(!missing){console.info('Forest Hunter cache: уже готов.');return true;}
  }
  const attempts=[];
  for(const url of urls){
    try{
      const sameOrigin=new URL(url,location.href).origin===location.origin;
      const res=await fetch(url,{cache:'reload',mode:sameOrigin?'same-origin':'cors'});
      if(!res.ok&&res.type!=='opaque')throw new Error(`HTTP ${res.status}`);
      await cache.put(url,res.clone());
    }catch(err){
      attempts.push(`${url}: ${err&&err.message?err.message:err}`);
    }
  }
  await pruneOldRuntimeCaches();
  if(attempts.length)console.warn('Forest Hunter cache: часть ресурсов не обновилась',attempts);
  else console.info(force?'Forest Hunter cache: обновлён.':'Forest Hunter cache: создан.');
  return attempts.length===0;
}
function initRuntimeCache(){
  // В одиночном HTML нет Service Worker, поэтому не перехватываем Ctrl+F5
  // и не создаём бесполезный Cache API-кэш, который браузер всё равно не использует.
}

function precacheAssets(){
  // Build heavy weapon models once; gameplay receives cheap clones.
  Object.keys(WDEFS).forEach(t=>{ if(!WEAPON_MODEL_CACHE[t]) WEAPON_MODEL_CACHE[t]=_buildWModel(t); });
}

// ===== DOM CACHE =====
const {DOM,cacheDom}=createDomCache(document);

// ===== PLAYER =====
const P = {
  hp:CFG.playerHp, maxHp:CFG.playerHp, score:0, kills:0, headshots:0, cash:0,
  trophies:Object.create(null), shopReputation:0,
  combo:0, comboTimer:0, maxCombo:0,
  level:1, xp:0, xpToNext:100,
  weapons:[], curWeapon:0,
  vel:new THREE.Vector3(), onGround:false, descentActor:null,
  aiming:false, stepTimer:0, shotCount:0,
  dmgMult:1, reloadMult:1, spdBonus:0, critChance:0, regen:0,
  vampHeal:0, magBonus:0, lootMult:1, armor:0,
  adrenaline:false, explosive:false, berserker:false, radar:false,
  lastStand:false, lastStandUsed:false, deadlyShot:false, multiShot:0,
  levelStreak:0, // consecutive levels (for boss trigger)
  damageGrace:0, lastDamageSource:null,
};

const UPGRADES=createUpgradeCatalog({
  getPlayer:()=>P,
  getConfig:()=>CFG,
  onRadar:()=>activateRadar(),
  onArmorEnabled:()=>{const el=document.getElementById('armor-text');if(el)el.style.display='block';}
});

// ===== AUDIO =====
const audio=createAudioSystem(()=>SETTINGS.volume);
function initAudio(){audio.init();}
function snd(type,level){audio.play(type,level);}

// ===== FX (optimised - reuse meshes) =====
function makeSmokeTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');
  // Overlapping soft lobes give the puff a broken edge without a hard sprite outline.
  const lobes=[[32,32,28],[22,28,17],[36,19,15],[44,31,16],[36,43,17],[23,40,13]];
  for(const [x,y,r] of lobes){
    const glow=ctx.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,'rgba(255,255,255,.55)');
    glow.addColorStop(.38,'rgba(255,255,255,.28)');
    glow.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=glow;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  return new THREE.CanvasTexture(canvas);
}

const MUZZLE_PROFILES={
  pistol:{size:.33,light:1.55},smg:{size:.37,light:1.65},shotgun:{size:.55,light:2.55},
  rifle:{size:.49,light:2.20},sniper:{size:.51,light:2.35}
};

const FX = {
  pool:[], tracers:[],
  tracerPool:[], flashPool:[], explosionLightPool:[], muzzleMeshPool:[], shellPool:[],
  smokePool:[], muzzleSmokePool:[], rocketModels:[], rocketGlows:[],
  _init(){
    this.initRocketFX();
    this.bulletBlood=ForestHunter.assets.createBulletBlood(THREE,scene,(x,z)=>environment.groundHeight(x,z));
    this.surfaceImpact=ForestHunter.assets.createSurfaceImpacts(THREE,scene,(x,z)=>environment.groundHeight(x,z));
    // Pre-create particle pool
    const geo=new THREE.SphereGeometry(0.07,4,3);
    for(let i=0;i<60;i++){
      const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0x888888}));
      m.visible=false; scene.add(m);
      this.pool.push({mesh:m,life:0,vel:new THREE.Vector3(),active:false});
    }
    // Moving tracer pool: a bright core and a soft halo make bullet flight readable.
    const tCoreGeo=new THREE.CylinderGeometry(0.018,0.005,1,5);tCoreGeo.rotateX(Math.PI/2);
    const tGlowGeo=new THREE.CylinderGeometry(0.038,0.011,1,5);tGlowGeo.rotateX(Math.PI/2);
    for(let i=0;i<40;i++){
      const group=new THREE.Group();
      const core=new THREE.Mesh(tCoreGeo,new THREE.MeshBasicMaterial({color:0xfff4b0,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending}));
      const glow=new THREE.Mesh(tGlowGeo,new THREE.MeshBasicMaterial({color:0xffa62b,transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending}));
      group.add(glow,core);group.visible=false;scene.add(group);
      this.tracerPool.push({mesh:group,core,glow,life:0,active:false,start:new THREE.Vector3(),dir:new THREE.Vector3(),distance:0,travel:0,speed:260,trail:3});
    }
    // Muzzle flash light pool (NO more add/remove per shot!)
    for(let i=0;i<4;i++){
      const L=new THREE.PointLight(0xffaa44,0,12);
      L.visible=false;scene.add(L);
      this.flashPool.push({light:L,life:0,active:false});
    }
    for(let i=0;i<3;i++){
      const L=new THREE.PointLight(0xff6600,0,12);
      L.visible=false;scene.add(L);
      this.explosionLightPool.push({light:L,life:0,active:false});
    }
    const bounds=new THREE.BoxGeometry(2,2,2);
    this.flashAxis=new THREE.Vector3(0,0,1);
    this.flashDirection=new THREE.Vector3();
    for(let i=0;i<6;i++){
      const mesh=ForestHunter.assets.createMuzzleVolume(THREE,bounds);
      scene.add(mesh);this.muzzleMeshPool.push({mesh,life:0,active:false});
      const puff=ForestHunter.assets.createMuzzleVolume(THREE,bounds,true);
      scene.add(puff);this.muzzleSmokePool.push({mesh:puff,age:0,velocity:new THREE.Vector3()});
    }
    const shellGeo=new THREE.CylinderGeometry(0.012,0.012,0.055,6);
    shellGeo.rotateZ(Math.PI/2);
    for(let i=0;i<24;i++){
      const m=new THREE.Mesh(shellGeo,new THREE.MeshStandardMaterial({color:0xb88a38,metalness:.82,roughness:.28}));
      m.visible=false;scene.add(m);
      this.shellPool.push({mesh:m,life:0,vel:new THREE.Vector3(),spin:new THREE.Vector3(),active:false});
    }
  },
  initRocketFX(){
    const smokeMap=makeSmokeTexture();
    for(let i=0;i<56;i++){
      const material=new THREE.SpriteMaterial({map:smokeMap,transparent:true,opacity:0,depthWrite:false});
      const mesh=new THREE.Sprite(material);
      mesh.visible=false;scene.add(mesh);
      this.smokePool.push({mesh,age:0,life:0,opacity:0,velocity:new THREE.Vector3()});
    }
    const glowCanvas=document.createElement('canvas');
    glowCanvas.width=glowCanvas.height=64;
    const ctx=glowCanvas.getContext('2d');
    const radial=ctx.createRadialGradient(32,32,1,32,32,31);
    radial.addColorStop(0,'rgba(255,244,198,1)');
    radial.addColorStop(.24,'rgba(255,184,81,.78)');
    radial.addColorStop(.62,'rgba(246,102,40,.31)');
    radial.addColorStop(1,'rgba(246,102,40,0)');
    ctx.fillStyle=radial;ctx.fillRect(0,0,64,64);
    const glowMap=new THREE.CanvasTexture(glowCanvas);glowMap.encoding=THREE.sRGBEncoding;
    for(let i=0;i<4;i++){
      const mesh=new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap,transparent:true,
        opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
      mesh.visible=false;scene.add(mesh);
      this.rocketGlows.push({mesh,life:0});
    }
    const bodyGeometry=new THREE.CylinderGeometry(.069,.083,.32,10).rotateX(Math.PI/2);
    const noseGeometry=new THREE.ConeGeometry(.069,.14,10).rotateX(Math.PI/2);
    const bandGeometry=new THREE.CylinderGeometry(.085,.085,.033,10).rotateX(Math.PI/2);
    const flameGeometry=new THREE.ConeGeometry(.084,.86,10).rotateX(-Math.PI/2);
    const bodyMaterial=new THREE.MeshBasicMaterial({color:0x363e2e});
    const noseMaterial=new THREE.MeshBasicMaterial({color:0x99978a});
    const bandMaterial=new THREE.MeshBasicMaterial({color:0xb98d43});
    const exhaust=(color,opacity)=>new THREE.MeshBasicMaterial({color,transparent:true,opacity,
      blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
    const flameMaterial=exhaust(0xff731c,.54),coreMaterial=exhaust(0xffcf78,.76);
    for(let i=0;i<4;i++){
      const mesh=new THREE.Group();
      const body=new THREE.Mesh(bodyGeometry,bodyMaterial);
      const nose=new THREE.Mesh(noseGeometry,noseMaterial);nose.position.z=.23;
      const band=new THREE.Mesh(bandGeometry,bandMaterial);band.position.z=-.096;
      const flame=new THREE.Mesh(flameGeometry,flameMaterial);flame.position.z=-.57;
      const core=new THREE.Mesh(flameGeometry,coreMaterial);core.position.z=-.38;core.scale.set(.55,.55,.49);
      const plume=new THREE.Group();plume.name='plume';plume.add(flame,core);
      mesh.add(body,nose,band,plume);
      mesh.visible=false;scene.add(mesh);this.rocketModels.push(mesh);
    }
  },
  rocketBurst(point,launch=false){
    const glow=this.rocketGlows.find(g=>!g.mesh.visible);
    if(!glow)return;
    glow.mesh.position.copy(point);
    glow.mesh.scale.setScalar(launch?.49:1.05);
    glow.mesh.material.opacity=launch?.72:.85;
    glow.mesh.visible=true;
    glow.launch=launch;
    glow.duration=launch?.070:.24;
    glow.life=glow.duration;
  },
  smoke(point,dust=false,angle=0,size=1,opacity=1){
    const p=this.smokePool.find(p=>!p.mesh.visible);if(!p)return;
    const mesh=p.mesh;
    mesh.position.copy(point);
    mesh.material.rotation=angle;
    mesh.material.color.setHex(dust?0xb8a084:0xb7b9b1);
    p.opacity=(dust?.64:.52)*opacity;mesh.material.opacity=p.opacity;
    mesh.scale.set((dust?1.12:.62)*size,(dust?.66:.65)*size,1);
    p.age=0;p.life=dust?.53:.63;
    if(dust)p.velocity.set(Math.cos(angle)*2.1,.42,Math.sin(angle)*2.1);
    else p.velocity.set(.58+Math.sin(angle)*.37,.54,.19+Math.cos(angle)*.3);
    mesh.visible=true;
  },
  _get(){return this.pool.find(p=>!p.active)||null;},
  flash(pos,rocket=false,weaponType='pistol',direction=null){
    // Retain the pre-existing visual random draws for deterministic shot sequences.
    const variant=rocket?0:Math.random(),variation=rocket?0:Math.random();
    if(weaponType==='crossbow')return;
    const profile=MUZZLE_PROFILES[weaponType]||MUZZLE_PROFILES.pistol;
    const reduced=menu.prefs.reduced;
    const low=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2;
    const f=this.flashPool.find(f=>!f.active)||this.flashPool[0];
    f.light.position.copy(pos);
    f.brightness=rocket?3.5:profile.light*(reduced?.19:low?.56:1);
    f.light.distance=rocket?12:low?2.3:3.65;
    f.light.intensity=f.brightness;f.light.visible=true;
    f.active=true;f.duration=f.life=rocket?.071:reduced?.029:.049;f.rocket=rocket;
    if(rocket){this.rocketBurst(pos,true);return;}
    const fm=this.muzzleMeshPool.find(x=>!x.active)||this.muzzleMeshPool[0];
    const axis=direction||camera.getWorldDirection(this.flashDirection);
    const seed=variant*19.0;
    const steps=low||reduced?8:SETTINGS.quality==='medium'?12:16;
    const uniforms=fm.mesh.material.uniforms;
    fm.mesh.quaternion.setFromUnitVectors(this.flashAxis,axis);
    const size=profile.size*1.15*(.90+.20*variation)*(reduced?.72:1);
    const radius=size*(P.aiming?.52:.43);
    fm.mesh.scale.set(radius,radius,size*(P.aiming?.42:.50));
    fm.mesh.position.copy(pos).addScaledVector(axis,fm.mesh.scale.z);
    fm.opacity=reduced?.52:1.17;
    uniforms.seed.value=seed;uniforms.age.value=0;
    uniforms.steps.value=steps;uniforms.strength.value=fm.opacity;
    fm.mesh.visible=true;fm.duration=fm.life=reduced?.033:.058;fm.active=true;
    if(!reduced&&(!low||!this.muzzleSmokePool.some(p=>p.mesh.visible))){
      const puff=this.muzzleSmokePool.find(p=>!p.mesh.visible);
      if(puff){
        const smoke=puff.mesh.material.uniforms;
        puff.mesh.quaternion.copy(fm.mesh.quaternion);
        puff.mesh.position.copy(pos).addScaledVector(axis,.055);
        puff.velocity.copy(axis).multiplyScalar(.60);puff.velocity.y+=.32;
        puff.age=0;puff.size=profile.size*(low?.24:.28);
        puff.opacity=low?.44:.68;
        puff.mesh.scale.set(puff.size,puff.size,puff.size*1.25);
        smoke.seed.value=seed;smoke.age.value=0;smoke.strength.value=0;smoke.steps.value=low?8:12;
        puff.mesh.visible=true;
      }
    }
  },
  shell(pos,weaponType,anchored=false){
    if(SETTINGS.quality==='low'||weaponType==='crossbow'||weaponType==='bazooka')return;
    const s=this.shellPool.find(x=>!x.active);if(!s)return;
    const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    const up=new THREE.Vector3(0,1,0);
    s.mesh.position.copy(pos);
    if(!anchored)s.mesh.position.addScaledVector(right,.09).addScaledVector(up,.03);
    s.vel.copy(right).multiplyScalar(1.7+Math.random()*1.2).addScaledVector(up,1.6+Math.random()*.8);
    s.spin.set((Math.random()-.5)*18,(Math.random()-.5)*18,(Math.random()-.5)*18);
    s.life=1.25;s.active=true;s.mesh.visible=true;
  },
  tracer(start,end,weaponType='pistol'){
    const dir=new THREE.Vector3().subVectors(end,start);
    const len=dir.length();if(len<0.12)return;dir.normalize();
    const t=this.tracerPool.find(p=>!p.active);if(!t)return;
    const speeds={pistol:230,smg:285,shotgun:205,rifle:340,sniper:480,crossbow:95};
    const colors={pistol:0xffe09a,smg:0xfff2a8,shotgun:0xffc36a,rifle:0xfff7c8,sniper:0xe6f4ff,crossbow:0xd9b2ff};
    t.active=true;t.start.copy(start);t.dir.copy(dir);t.distance=Math.min(len,135);t.travel=0;
    const lengths={pistol:1.04,smg:.88,shotgun:.64,rifle:1.45,sniper:1.95,crossbow:2.2};
    t.speed=speeds[weaponType]||270;t.trail=lengths[weaponType]||1.1;
    t.fadeTime=weaponType==='crossbow'?.13:.052;t.life=t.fadeTime;
    t.core.material.color.setHex(colors[weaponType]||0xfff1a8);
    t.glow.material.color.setHex(weaponType==='crossbow'?0xc694ff:0xffa62b);
    t.core.material.opacity=1;t.glow.material.opacity=.32;
    t.mesh.position.copy(start);t.mesh.lookAt(end);
    const shown=Math.min(.09,t.distance);
    const width=weaponType==='crossbow'?1:.52;
    t.mesh.scale.set(width,width,shown);t.mesh.position.addScaledVector(dir,shown*.5);t.mesh.visible=true;
  },
  impact(pos,blood,compact=false){
    const color=blood?0x990000:0xffaa33;
    const count=blood?12:8;
    for(let i=0;i<count;i++){
      const p=this._get(); if(!p)return;
      p.mesh.visible=true; p.mesh.position.copy(pos);
      p.mesh.material.color.setHex(color);
      p.mesh.scale.setScalar(compact?.38:1);
      p.vel.set((Math.random()-.5)*9,Math.random()*7,(Math.random()-.5)*9);
      p.life=compact?.25:.6; p.active=true;
    }
  },
  explosion(pos,compact=false){
    for(let i=0;i<20;i++){
      const p=this._get(); if(!p)break;
      p.mesh.visible=true; p.mesh.position.copy(pos);
      p.mesh.material.color.setHex(compact?(i<9?0xeeb15a:0x795334):(i<10?0xff6600:0xff2200));
      p.mesh.scale.setScalar(compact?.32+i%4*.11:1);
      p.vel.set((Math.random()-.5)*14,Math.random()*10+2,(Math.random()-.5)*14);
      p.life=compact?.22+i%3*.055:.9; p.active=true;
    }
    const f=this.explosionLightPool.find(f=>!f.active)||this.explosionLightPool[0];
    f.light.position.copy(pos); f.light.intensity=18;f.light.visible=true;
    f.active=true; f.life=0.18;
  },
  update(dt){
    this.bulletBlood.update(dt);
    this.surfaceImpact.update(dt,camera);
    for(const f of this.flashPool){
      if(!f.active)continue;
      f.life-=dt;
      if(f.life<=0){f.light.intensity=0;f.light.visible=false;f.active=false;}
      else if(!f.rocket)f.light.intensity=f.brightness*(f.life/f.duration)**1.8;
    }
    for(const f of this.explosionLightPool){
      if(!f.active)continue;
      f.life-=dt;
      if(f.life<=0){f.light.intensity=0;f.light.visible=false;f.active=false;}
      else f.light.intensity=18*(f.life/0.18);
    }
    for(const f of this.muzzleMeshPool){
      if(!f.active)continue;
      f.life-=dt;
      const uniforms=f.mesh.material.uniforms;
      if(f.life<=0){f.mesh.visible=false;uniforms.strength.value=0;f.active=false;}
      else{
        const remaining=f.life/f.duration;
        uniforms.age.value=1-remaining;
        uniforms.strength.value=f.opacity*remaining**1.65;
      }
    }
    for(const p of this.muzzleSmokePool){
      if(!p.mesh.visible)continue;
      p.age+=dt;
      const progress=p.age/.34;
      if(progress>=1){p.mesh.visible=false;continue;}
      p.mesh.position.addScaledVector(p.velocity,dt);
      const size=p.size*(1+1.15*progress);
      p.mesh.scale.set(size,size,size*1.25);
      const rise=THREE.MathUtils.smoothstep(p.age,.004,.046);
      const uniforms=p.mesh.material.uniforms;
      uniforms.age.value=progress;
      uniforms.strength.value=p.opacity*rise*(1-progress)**1.55;
    }
    for(const s of this.shellPool){
      if(!s.active)continue;
      s.life-=dt;
      const pos=s.mesh.position;
      // Preserve the shell's existing .02 clearance, relative to the terrain
      // rather than the old flat world plane. Retire on the crossing step.
      if(s.life<=0||pos.y<environment.groundHeight(pos.x,pos.z)+.02){s.mesh.visible=false;s.active=false;continue;}
      s.vel.y-=9.8*dt;pos.addScaledVector(s.vel,dt);
      if(pos.y<environment.groundHeight(pos.x,pos.z)+.02){s.mesh.visible=false;s.active=false;continue;}
      s.mesh.rotation.x+=s.spin.x*dt;s.mesh.rotation.y+=s.spin.y*dt;s.mesh.rotation.z+=s.spin.z*dt;
    }
    for(const p of this.pool){
      if(!p.active)continue;
      p.life-=dt;
      if(p.life<=0){p.mesh.visible=false;p.active=false;continue;}
      p.vel.y-=14*dt;
      p.mesh.position.addScaledVector(p.vel,dt);
      const pos=p.mesh.position;
      // The particle center's ground termination follows the same terrain
      // triangles as actor support; particles above a depression stay alive.
      if(pos.y<environment.groundHeight(pos.x,pos.z)){p.mesh.visible=false;p.active=false;}
    }
    for(const p of this.smokePool){
      if(!p.mesh.visible)continue;
      p.age+=dt;
      if(p.age>=p.life){p.mesh.visible=false;continue;}
      const progress=p.age/p.life;
      p.mesh.position.addScaledVector(p.velocity,dt);
      p.mesh.scale.multiplyScalar(1+dt*1.65);
      p.mesh.material.opacity=p.opacity*(1-progress)*(1-progress);
    }
    for(const glow of this.rocketGlows){
      if(!glow.mesh.visible)continue;
      glow.life-=dt;
      if(glow.life<=0){glow.mesh.visible=false;continue;}
      const fade=glow.life/glow.duration;
      glow.mesh.scale.setScalar(glow.launch?.49+(1-fade)*.25:1.05+(1-fade)*3.1);
      glow.mesh.material.opacity=(glow.launch?.72:.85)*fade*fade;
    }
    for(const t of this.tracerPool){
      if(!t.active)continue;
      if(t.travel>=t.distance)t.life-=dt;
      t.travel=Math.min(t.distance,t.travel+t.speed*dt);
      const shown=Math.min(t.trail,t.travel);
      t.mesh.position.copy(t.start).addScaledVector(t.dir,t.travel-shown*.5);
      t.mesh.scale.z=shown;
      const fade=Math.max(0,t.life/t.fadeTime);
      t.core.material.opacity=fade;t.glow.material.opacity=.32*fade;
      if(t.life<=0){t.mesh.visible=false;t.active=false;}
    }
    for(let i=this.tracers.length-1;i>=0;i--){
      const t=this.tracers[i]; t.life-=dt;
      t.mesh.material.opacity=Math.max(0,t.life/0.05*0.8);
      if(t.life<=0){scene.remove(t.mesh);this.tracers.splice(i,1);}
    }
  }
};

// ===== WEAPON CLASS =====
function mkWeapon(type){ return createWeapon(WDEFS[type]); }

// ===== WEAPON MODELS =====
function _buildWModel(type){
  const g=new THREE.Group();
  const M =(c,me=0.85,ro=0.22)=>new THREE.MeshStandardMaterial({color:c,metalness:me,roughness:ro});
  const dark=M(0x23282a,0.42,0.34);
  const metal=M(0x44494a,0.48,0.34);
  const steel=M(0x677071,0.52,0.32);
  const wood=(c=0x5c3a1e)=>new THREE.MeshStandardMaterial({color:c,metalness:0.02,roughness:0.88});
  const glass=new THREE.MeshStandardMaterial({color:0x2255aa,metalness:0.1,roughness:0.05,transparent:true,opacity:0.65});

  if(type==='pistol'){
    const slide=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.135,0.31),metal); slide.position.set(0,0.018,-0.015);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.022,0.022,0.22),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.23;
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.19,0.11),wood()); grip.position.set(0,-0.115,0.065); grip.rotation.x=0.12;
    const trigger=new THREE.Mesh(new THREE.TorusGeometry(0.028,0.007,5,8,Math.PI),dark); trigger.position.set(0,-0.032,0.032); trigger.rotation.y=Math.PI/2;
    const sight=new THREE.Mesh(new THREE.BoxGeometry(0.02,0.014,0.016),dark); sight.position.set(0,0.077,-0.19);
    g.add(slide,barrel,grip,trigger,sight);
  } else if(type==='smg'){
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.12,0.36),metal); rcv.position.set(0,0.02,0.04);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.018,0.22),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.19;
    const drum=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.055,0.36,12),dark); drum.rotation.x=Math.PI/2; drum.position.set(0,-0.072,0.04);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.065,0.08,0.22),steel); stock.position.set(0,0.01,0.31);
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.075,0.16,0.09),wood(0x2a2a2a)); grip.position.set(0,-0.09,0.08); grip.rotation.x=0.1;
    const fs=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.065,0.2),dark); fs.position.set(0,-0.032,-0.09);
    g.add(rcv,barrel,drum,stock,grip,fs);
  } else if(type==='shotgun'){
    const b1=new THREE.Mesh(new THREE.CylinderGeometry(0.032,0.032,0.58),dark); b1.rotation.x=Math.PI/2; b1.position.set(0.042,0.01,-0.38);
    const b2=b1.clone(); b2.position.set(-0.042,0.01,-0.38);
    const fore=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.1,0.3),wood(0x6B3A1F)); fore.position.set(0,-0.04,-0.19);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.16,0.42),wood()); stock.position.set(0,0.02,0.29); stock.rotation.x=-0.07;
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.135,0.24),metal); rcv.position.set(0,0.02,0.04);
    const guard=new THREE.Mesh(new THREE.TorusGeometry(0.034,0.009,5,10,Math.PI),dark); guard.position.set(0,-0.038,0.12); guard.rotation.y=Math.PI/2;
    g.add(b1,b2,fore,stock,rcv,guard);
  } else if(type==='rifle'){
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.016,0.95),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.65;
    const hg=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.09,0.42),wood(0x4a2e1a)); hg.position.set(0,-0.022,-0.28);
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.112,0.135,0.46),metal); rcv.position.set(0,0.02,0.07);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.135,0.46),wood()); stock.position.set(0,0.025,0.46); stock.rotation.x=-0.1;
    const mag=new THREE.Mesh(new THREE.BoxGeometry(0.065,0.2,0.12),dark); mag.position.set(0,-0.15,0.05); mag.rotation.x=0.12;
    const scope=new THREE.Mesh(new THREE.CylinderGeometry(0.02,0.02,0.22),dark); scope.rotation.x=Math.PI/2; scope.position.set(0,0.115,-0.12);
    const mnt=new THREE.Mesh(new THREE.BoxGeometry(0.045,0.038,0.2),metal); mnt.position.set(0,0.08,-0.12);
    const gas=new THREE.Mesh(new THREE.CylinderGeometry(0.016,0.016,0.28),dark); gas.rotation.x=Math.PI/2; gas.position.set(0,-0.062,-0.25);
    g.add(barrel,hg,rcv,stock,mag,scope,mnt,gas);
  } else if(type==='sniper'){
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.015,0.012,1.15),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.75;
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.125,0.44),metal); rcv.position.set(0,0.02,0.06);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.085,0.115,0.4),wood()); stock.position.set(0,0.018,0.44); stock.rotation.x=-0.1;
    const hg=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.08,0.36),wood(0x4a2e1a)); hg.position.set(0,-0.022,-0.22);
    const mag=new THREE.Mesh(new THREE.BoxGeometry(0.055,0.14,0.09),dark); mag.position.set(0,-0.12,0.04); mag.rotation.x=-0.12;
    const scopeT=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,0.36),dark); scopeT.rotation.x=Math.PI/2; scopeT.position.set(0,0.115,-0.1);
    const lens=new THREE.Mesh(new THREE.CylinderGeometry(0.026,0.026,0.035,10),glass); lens.rotation.x=Math.PI/2; lens.position.set(0,0.115,-0.285);
    const mnt=new THREE.Mesh(new THREE.BoxGeometry(0.055,0.042,0.3),steel); mnt.position.set(0,0.075,-0.1);
    const brake=new THREE.Mesh(new THREE.CylinderGeometry(0.022,0.022,0.065,8),steel); brake.rotation.x=Math.PI/2; brake.position.z=-1.36;
    const cheek=new THREE.Mesh(new THREE.BoxGeometry(0.065,0.085,0.26),wood()); cheek.position.set(0,0.085,0.3);
    g.add(barrel,rcv,stock,hg,mag,scopeT,lens,mnt,brake,cheek);
  } else if(type==='crossbow'){
    const body=new THREE.Mesh(new THREE.BoxGeometry(0.13,0.058,0.56),wood(0x7B5835));
    const lbL=new THREE.Mesh(new THREE.BoxGeometry(0.04,0.025,0.42),dark); lbL.position.set(0.19,0.09,-0.04); lbL.rotation.z=0.35;
    const lbR=lbL.clone(); lbR.position.set(-0.19,0.09,-0.04); lbR.rotation.z=-0.35;
    const str=new THREE.Mesh(new THREE.BoxGeometry(0.38,0.005,0.005),new THREE.MeshBasicMaterial({color:0xdddddd})); str.position.set(0,0.2,-0.04);
    const arrow=new THREE.Mesh(new THREE.CylinderGeometry(0.011,0.011,0.52),wood(0x9B7B3E)); arrow.rotation.x=Math.PI/2; arrow.position.set(0,0.024,-0.12);
    const tip=new THREE.Mesh(new THREE.ConeGeometry(0.018,0.1,4),metal); tip.rotation.x=-Math.PI/2; tip.position.set(0,0.024,-0.39);
    const trig=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.16,0.09),wood()); trig.position.set(0,-0.09,0.08); trig.rotation.x=0.08;
    g.add(body,lbL,lbR,str,arrow,tip,trig);
  } else if(type==='bazooka'){
    const tube=new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.07,0.72,14),dark); tube.rotation.x=Math.PI/2; tube.position.z=-0.22;
    const muzzle=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.075,0.12,14),metal); muzzle.rotation.x=Math.PI/2; muzzle.position.z=-0.62;
    const rear=new THREE.Mesh(new THREE.CylinderGeometry(0.095,0.075,0.1,14),steel); rear.rotation.x=Math.PI/2; rear.position.z=0.2;
    const rocket=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.035,0.34,10),new THREE.MeshStandardMaterial({color:0x775533,roughness:0.45,metalness:0.25})); rocket.rotation.x=Math.PI/2; rocket.position.z=-0.48;
    const tip=new THREE.Mesh(new THREE.ConeGeometry(0.04,0.12,10),new THREE.MeshStandardMaterial({color:0xff3322,roughness:0.35,metalness:0.2})); tip.rotation.x=-Math.PI/2; tip.position.z=-0.71;
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.16,0.1),wood(0x2a2a2a)); grip.position.set(0,-0.12,-0.08); grip.rotation.x=0.12;
    const handle=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.055,0.22),steel); handle.position.set(0,0.105,-0.2);
    const sight=new THREE.Mesh(new THREE.BoxGeometry(0.035,0.08,0.08),metal); sight.position.set(0,0.16,-0.44);
    g.add(tube,muzzle,rear,rocket,tip,grip,handle,sight);
  } else if(type==='trap'){
    const base=new THREE.Mesh(new THREE.CylinderGeometry(.19,.22,.055,14),steel);base.rotation.x=Math.PI/2;base.position.z=-.12;
    const jawMat=M(0x6a4c2c,.72,.36);
    [-1,1].forEach(side=>{const jaw=new THREE.Mesh(new THREE.TorusGeometry(.18,.028,6,14,Math.PI),jawMat);jaw.rotation.set(Math.PI/2,0,side>0?0:Math.PI);jaw.position.set(side*.09,.03,-.18);g.add(jaw);});
    const handle=new THREE.Mesh(new THREE.BoxGeometry(.1,.16,.18),wood(0x35281d));handle.position.set(0,-.12,.06);g.add(base,handle);
  } else if(type==='mine'){
    const body=new THREE.Mesh(new THREE.CylinderGeometry(.2,.24,.12,14),new THREE.MeshStandardMaterial({color:0x354034,metalness:.65,roughness:.42}));body.rotation.x=Math.PI/2;body.position.z=-.13;
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(.075,.1,.07,10),steel);cap.rotation.x=Math.PI/2;cap.position.z=-.2;
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(.025,6,5),new THREE.MeshBasicMaterial({color:0xff3322}));lamp.position.set(0,.09,-.23);
    const grip=new THREE.Mesh(new THREE.BoxGeometry(.1,.17,.16),wood(0x283126));grip.position.set(0,-.13,.04);g.add(body,cap,lamp,grip);
  }
  g.position.set(0.25,-0.3,-0.5);
  return g;
}
function wmodel(type,firstPerson=true){
  if(!WEAPON_MODEL_CACHE[type]) WEAPON_MODEL_CACHE[type]=_buildWModel(type);
  const clone=ForestHunter.assets?.createWeaponVisual?.(THREE,WEAPON_MODEL_CACHE[type],type,firstPerson)||WEAPON_MODEL_CACHE[type].clone(true);
  clone.traverse(c=>{ if(c.isMesh){ c.castShadow=false; c.receiveShadow=false; } });
  return clone;
}
function addWeapon(type,assistanceOnly=false,prepared=null){
  const w=prepared||mkWeapon(type);
  if(P.magBonus>0)w.magazine=Math.round(w.baseMag*(1+P.magBonus));
  w.assistanceOnly=assistanceOnly;
  w.model=w.model||wmodel(type);w.model.visible=P.weapons.length===0;camera.add(w.model);
  P.weapons.push(w);
  return w;
}
// Converting a virtual assistance weapon must not transfer virtual pickups
// or reload state into real, sellable inventory. Preserve its existing model.
function acquireOwnedWeapon(type,prepared=null){
  const existing=P.weapons.find(w=>w.type===type);
  if(!existing)return addWeapon(type,false,prepared);
  if(existing.assistanceOnly){
    const fresh=prepared||mkWeapon(type),model=existing.model;
    if(P.magBonus>0)fresh.magazine=Math.round(fresh.baseMag*(1+P.magBonus));
    Object.assign(existing,fresh,{model,assistanceOnly:false});
    existing.rocketVisualReload=0;
  }
  return existing;
}
function applyArsenalPreference(){
  const enabled=menu.prefs.unlimitedArsenal;
  if(!gameStarted||gameOver||enabled===unlimitedArsenalActive)return;
  unlimitedArsenalActive=enabled;
  if(enabled){
    for(const w of P.weapons){
      w.reloading=false;w.reloadLeft=0;w.reloadDuration=0;
    }
    for(const type of Object.keys(WDEFS)){
      if(!P.weapons.some(w=>w.type===type))addWeapon(type,true);
    }
  }else{
    if(P.weapons[P.curWeapon].assistanceOnly)switchWeapon(0);
    const current=P.weapons[P.curWeapon];
    P.weapons=P.weapons.filter(w=>{
      if(!w.assistanceOnly)return true;
      camera.remove(w.model);disposeObject3D(w.model,true);return false;
    });
    P.curWeapon=P.weapons.indexOf(current);
  }
  updateSlots();sceneDirty=true;
}

// Ground-relative gameplay distances retain the old planar vertical offsets
// (eye height, jump, pickup bob and deployable height). Ballistic rays and
// impact-centred explosive splash still use actual world-space geometry.
function horizontalDistanceSq(a,b){
  const x=a.x-b.x,z=a.z-b.z;return x*x+z*z;
}
function relativeHeight(pos){return pos.y-environment.groundHeight(pos.x,pos.z);}
function supportDistanceSq(a,b,ay,by){
  const y=ay-by;return horizontalDistanceSq(a,b)+y*y;
}

// ===== BOAR AI STATES =====
function canBoarAttack(boar){
  return canJoinAttack(boars,boar,CFG.maxAttackers,SETTINGS.diff.attackerBonus);
}
const BOSS_SOLID_EXTRA=1.25;
// Regular spawn uses .8, a conservative margin above every ordinary variant.
// Ordinary boars fit the 3.10m entrance; retain the oversized boss exclusion.
// This conservative horizontal core clearance is separate from forest circles.
function shopAnimalPad(extra){
  return extra>=BOSS_SOLID_EXTRA?2.2*2.1*1.04:1.12*(1+Math.max(0,extra-.55));
}
function boarSolidExtra(boar){
  return boar.isBoss?BOSS_SOLID_EXTRA:0.55+Math.max(0,(boar.variant?.scale||1)-1);
}
const BOAR_AVOIDANCE=[0,0.45,-0.45,0.9,-0.9,Math.PI/2,-Math.PI/2].map(a=>[Math.cos(a),Math.sin(a)]);
// Alive-actor core contact. These yaw-local support distances come from
// the clipped, posed continuous torso/neck loft (local z <= 1.17), measured
// across both LODs, five terrain sites, turn/gait/lunge/recoil and boss pulse.
// Rounded outward by .05 local units. The boss front also reserves the
// existing attack-reachable muzzle approach (max radius < 3.048 on ground).
// Terminal muzzle/tusks, tail, corpses and ballistic proxies are separate.
const BOAR_CONTACT_NORMALS=Array.from({length:16},(_,i)=>[Math.sin(i*Math.PI/8),Math.cos(i*Math.PI/8)]);
const BOAR_CONTACT_SHAPES={
  boss:{s:[1.38,1.31,1.15,.85,.65,.74,.88,.98,1.05],top:1.53},
  normal:{s:[1.30,1.29,1.12,.80,.53,.64,.81,.94,1.00],top:1.43},
  runner:{s:[1.29,1.27,1.08,.75,.43,.58,.80,.96,1.03],top:1.35},
  armored:{s:[1.30,1.31,1.15,.85,.65,.70,.84,.94,1.00],top:1.51},
  rabid:{s:[1.30,1.29,1.11,.79,.52,.65,.83,.97,1.03],top:1.54}
};
function boarContactScale(boar){
  // The maximum authored boss pulse makes the footprint independent of
  // visual quality and avoids a breathing collider at a stationary player.
  return boar.isBoss?2.1*1.04:(boar.variant?.scale||1);
}
function boarContactActive(boar){
  return !boar.dead&&!boar.dying&&!boar.removed;
}
function boarContactGap(boar,pp,yaw){
  if(!pp||!boarContactActive(boar))return Infinity;
  const p=boar.mesh.position,scale=boarContactScale(boar),shape=BOAR_CONTACT_SHAPES[boar.variantKey]||BOAR_CONTACT_SHAPES.normal;
  const ox=pp.x-p.x,oz=pp.z-p.z;
  if(ox*ox+oz*oz>(1.5*scale)**2||pp.y-CFG.playerHeight>p.y+shape.top*scale+.05)return Infinity;
  const c=Math.cos(yaw),s=Math.sin(yaw),x=ox*c-oz*s,z=ox*s+oz*c;
  let gap=-Infinity;
  for(let i=0;i<16;i++){
    const n=BOAR_CONTACT_NORMALS[i],r=shape.s[Math.min(i,16-i)]*scale;
    gap=Math.max(gap,x*n[0]+z*n[1]-r);
  }
  return gap;
}
function boarHeadingAllowed(boar,pp,yaw){
  return boarContactGap(boar,pp,yaw)>=Math.min(0,boarContactGap(boar,pp,boar.mesh.rotation.y))-1e-10;
}
function setBoarContactHeading(boar,pp,yaw){
  if(boarHeadingAllowed(boar,pp,yaw))boar.mesh.rotation.y=yaw;
}
// Earliest strict interior of a convex footprint along relative XZ motion.
// Like the world-circle sweep, tangency is legal; initial overlap may
// recover but must not deepen. At an interior point the maximum signed
// supporting-plane gap is convex along a segment, so an outward initial
// derivative guarantees no subsequent deepening.
function boarContactFraction(boar,pp,dx,dz,yaw){
  if(!pp||!boarContactActive(boar))return 1;
  const distance=Math.hypot(dx,dz);
  if(distance===0)return 1;
  const p=boar.mesh.position,scale=boarContactScale(boar),shape=BOAR_CONTACT_SHAPES[boar.variantKey]||BOAR_CONTACT_SHAPES.normal;
  const ox=pp.x-p.x,oz=pp.z-p.z,r=1.5*scale;
  if(Math.min(ox,ox+dx)>r||Math.max(ox,ox+dx)<-r||Math.min(oz,oz+dz)>r||Math.max(oz,oz+dz)<-r)return 1;
  // Preserve a high jump over the core. The pad covers the measured
  // terrain grade during this horizontal segment; no visual LOD query.
  if(pp.y-CFG.playerHeight>p.y+shape.top*scale+.05+.08*distance)return 1;
  const c=Math.cos(yaw),s=Math.sin(yaw),x=ox*c-oz*s,z=ox*s+oz*c;
  const vx=dx*c-dz*s,vz=dx*s+dz*c;
  let entry=0,exit=1,maxGap=-Infinity,maxRate=-Infinity;
  for(let i=0;i<16;i++){
    const n=BOAR_CONTACT_NORMALS[i],g=x*n[0]+z*n[1]-shape.s[Math.min(i,16-i)]*scale;
    const rate=vx*n[0]+vz*n[1];
    if(g>maxGap+1e-10){maxGap=g;maxRate=rate;}
    else if(g>=maxGap-1e-10){maxGap=Math.max(maxGap,g);maxRate=Math.max(maxRate,rate);}
    // World-to-local rotation introduces roundoff at exact tangency.
    // Treat only sub-nanometric signed gaps/rates as parallel contact.
    if(Math.abs(rate)<=1e-10){if(g>=-1e-10)return 1;}
    else if(rate<0)entry=Math.max(entry,-g/rate);
    else exit=Math.min(exit,-g/rate);
    if(entry>=exit-1e-12)return 1; // No strict interior on this segment.
  }
  if(maxGap<0)return maxRate>=-1e-10?1:0;
  return Math.max(0,entry-1e-4/distance);
}
function playerActorSweepFraction(from,dx,dz,above=null){
  let stop=1;
  for(const boar of boars){
    if(boar===above)continue;
    stop=Math.min(stop,boarContactFraction(boar,from,dx,dz,boar.mesh.rotation.y));
    if(stop===0)break;
  }
  return stop;
}
// Descending contact with the established conservative core prism. This
// is a one-way roof: never lift an already overlapping player, never grant
// a grounded/jump state on an actor. Redirect only the unused downward
// travel along a separating plane, subject to all other horizontal solids.
function playerActorDescent(p,targetY,dt){
  let support=null,top=targetY;
  for(const b of boars){
    if(!boarContactActive(b))continue;
    const q=b.mesh.position,scale=boarContactScale(b),shape=BOAR_CONTACT_SHAPES[b.variantKey]||BOAR_CONTACT_SHAPES.normal;
    const ox=p.x-q.x,oz=p.z-q.z;
    if(ox*ox+oz*oz>(1.5*scale)**2)continue;
    const h=q.y+shape.top*scale+.05+CFG.playerHeight;
    // Root support may rise within the existing .05 vertical skin after
    // the actor update. Hold current height in that skin; never snap up.
    // A support already contacted during the preceding descending step
    // remains eligible when its root rises; do not lift the player.
    if(h<=top||(h-.05>p.y+1e-9&&b!==P.descentActor))continue;
    const c=Math.cos(b.mesh.rotation.y),s=Math.sin(b.mesh.rotation.y),x=ox*c-oz*s,z=ox*s+oz*c;
    let gap=-Infinity;
    for(let i=0;i<16;i++){
      const n=BOAR_CONTACT_NORMALS[i];
      gap=Math.max(gap,x*n[0]+z*n[1]-shape.s[Math.min(i,16-i)]*scale);
    }
    if(gap<0){support=b;top=h;}
  }
  if(!support){P.descentActor=null;return false;}
  P.descentActor=support;
  p.y=Math.min(p.y,top); // downward time-of-impact, never an upward snap
  const budget=Math.min(p.y-targetY,CFG.runSpeed*dt);
  const q=support.mesh.position,scale=boarContactScale(support),shape=BOAR_CONTACT_SHAPES[support.variantKey]||BOAR_CONTACT_SHAPES.normal;
  const c=Math.cos(support.mesh.rotation.y),s=Math.sin(support.mesh.rotation.y),ox=p.x-q.x,oz=p.z-q.z;
  const x=ox*c-oz*s,z=ox*s+oz*c;
  // Prefer a flank/rear exit. A forward exit from the clipped core
  // can land in the terminal muzzle, which is not part of this prism.
  let bestGap=-Infinity,bestX=0,bestZ=0,clearExit=Infinity;
  // Look beyond this frame's small budget: prefer a complete reachable
  // flank/rear exit over a shorter normal that leads into a tree/wall.
  for(let i=4;i<=12;i++){
    const n=BOAR_CONTACT_NORMALS[i],gap=x*n[0]+z*n[1]-shape.s[Math.min(i,16-i)]*scale;
    const exit=-gap+1e-4,d=Math.min(budget,exit);
    if(exit>=clearExit&&gap+d<=bestGap+1e-10)continue;
    const nx=n[0]*c+n[1]*s,nz=-n[0]*s+n[1]*c;
    const dx=nx*d,dz=nz*d;
    const clear=exit<clearExit&&solidSweepFraction(p.x,p.z,nx*exit,nz*exit)===1&&
      playerActorSweepFraction(p,nx*exit,nz*exit,support)===1&&
      playerFloorHeight(p.x+nx*exit,p.z+nz*exit)<=p.y;
    if(!clear&&clearExit!==Infinity)continue;
    const f=Math.min(solidSweepFraction(p.x,p.z,dx,dz),playerActorSweepFraction(p,dx,dz,support));
    const progress=gap+d*f;
    if(f<=0||(!clear&&progress<=bestGap+1e-10))continue;
    if(playerFloorHeight(p.x+dx*f,p.z+dz*f)>p.y)continue;
    if(clear)clearExit=exit;
    bestGap=progress;bestX=dx*f;bestZ=dz*f;
  }
  p.x+=bestX;p.z+=bestZ;
  // Bound retained descent speed while redirecting; if no legal escape
  // segment exists, absorb the normal velocity rather than accumulating it.
  P.vel.y=bestX!==0||bestZ!==0?Math.max(P.vel.y,-CFG.runSpeed):0;
  return true;
}
function boarWorldContactFraction(boar,pp,dx,dz,extra){
  return Math.min(solidSweepFraction(boar.mesh.position.x,boar.mesh.position.z,dx,dz,extra),
    boarContactFraction(boar,pp,-dx,-dz,boar.mesh.rotation.y));
}
function moveBoarSafely(boar,dir,distance,chargeContact=null,pp=null){
  const length=Math.hypot(dir.x,dir.z);
  if(distance<=0||length<0.01)return false;
  const p=boar.mesh.position,extra=boarSolidExtra(boar);
  const x=dir.x/length,z=dir.z/length;
  // Preserve the established full-step avoidance order. Reject a candidate
  // if any part of its horizontal segment penetrates a solid proxy.
  for(const [c,s] of BOAR_AVOIDANCE){
    const dx=(x*c-z*s)*distance,dz=(x*s+z*c)*distance;
    // Charge contact uses the existing ground-relative attack range, not a
    // new physical radius. Stop at first entry before the center can pass
    // the player; validate the actual truncated path against world solids.
    const attackStop=chargeContact&&chargeContact.radius>0?solidCircleStop(p.x,p.z,dx,dz,dx*dx+dz*dz,0,chargeContact.x,chargeContact.z,chargeContact.radius,1):1;
    const desiredYaw=Math.atan2(dx,dz);
    // If a turn would intrude at the starting position, retain the old
    // heading during translation and try the desired heading at its end.
    const yaw=boarHeadingAllowed(boar,pp,desiredYaw)?desiredYaw:boar.mesh.rotation.y;
    const actorStop=boarContactFraction(boar,pp,-dx*attackStop,-dz*attackStop,yaw);
    const t=attackStop*actorStop,hit=attackStop<1&&actorStop===1;
    if(t===0&&!hit)continue;
    if(solidSweepFraction(p.x,p.z,dx*t,dz*t,extra)===1){
      p.x+=dx*t;p.z+=dz*t;
      if(chargeContact)chargeContact.hit=hit;
      boar.mesh.rotation.y=yaw;
      setBoarContactHeading(boar,pp,desiredYaw);
      return true;
    }
  }
  return false;
}
function separateBoars(boar,pp=null){
  if(boar.dead||boar.dying||boar.removed)return;
  const p=boar.mesh.position,extra=boarSolidExtra(boar);
  for(const other of boars){
    if(other===boar||other.dead||other.dying||other.removed)continue;
    const dx=p.x-other.mesh.position.x,dz=p.z-other.mesh.position.z;
    const minDist=(boar.isBoss?2.6:0.85*(boar.variant?.scale||1))+(other.isBoss?2.6:0.85*(other.variant?.scale||1));
    const d2=dx*dx+dz*dz;
    if(d2<minDist*minDist){
      const d=Math.sqrt(d2),push=(minDist-d)*0.35;
      // Coincident centers have no normal. Use a deterministic heading
      // (without consuming gameplay RNG), trying other axes if obstructed.
      const nx=d>0?dx/d:Math.sin(boar.mesh.rotation.y);
      const nz=d>0?dz/d:Math.cos(boar.mesh.rotation.y);
      let sx=nx*push,sz=nz*push;
      let fraction=boarWorldContactFraction(boar,pp,sx,sz,extra);
      if(d===0&&fraction===0){
        // A coincident pair in a narrow corridor may only have lateral room.
        for(let i=0;i<3&&fraction===0;i++){
          const oldX=sx;sx=-sz;sz=oldX;
          fraction=boarWorldContactFraction(boar,pp,sx,sz,extra);
        }
      }
      p.x+=sx*fraction;p.z+=sz*fraction;
    }
  }
}
function keepBoarAtAttackQueueDistance(boar,pp,dt){
  const dx=pp.x-boar.mesh.position.x,dz=pp.z-boar.mesh.position.z;
  const len=Math.hypot(dx,dz);
  if(len<0.01)return 0;
  const dir=new THREE.Vector3(dx/len,0,dz/len);
  setBoarContactHeading(boar,pp,Math.atan2(dir.x,dir.z));
  const decision=queueMovementDecision(len,boar.attackRange,boar.queueHoldDist,boar.speed);
  if(decision.direction===0)return 0;
  if(decision.direction<0)dir.multiplyScalar(-1);
  return moveBoarSafely(boar,dir,decision.speed*dt,null,pp)?decision.speed:0;
}

// ===== BOAR CLASS =====
const BOAR_CORPSE_LIFETIME_MS=180_000;
class Boar{
  constructor(pos, lm=1, isBoss=false, variantKey=null){
    this.lm=lm; this.isBoss=isBoss;
    this.variantKey=isBoss?'boss':(variantKey||chooseVariant(P.level,Math.random()));
    this.variant=isBoss?null:BOAR_VARIANTS[this.variantKey];
    this.lastHitMeta={};
    this.dead=false; this.dying=false; this.removed=false;
    this.dyingTime=0; this.animTime=0;
    this.isFlashing=false; this.flashTimer=0; this.flashLit=false;
    this.state=BS.IDLE; this.idleT=1+Math.random()*2;
    this.patrolTarget=null; this.chargeT=0;
    this.chargeCooldown=2.8+Math.random()*3.0;
    this.chargeDir=new THREE.Vector3();
    this.alertTimer=0;
    this.attackCooldown=0;
    this.stunTimer=0; this.trappedBy=null; this.deathPose=null; this.deathFragments=null;
    this.queueHoldDist=3.2+Math.random()*0.9;
    this.hearRadius=isBoss?115:78;

    const v=this.variant||{hp:1,speed:1,dmg:1,scale:1};
    this.maxHp = isBoss ? Math.round(2400*lm*SETTINGS.diff.enemyHp) : Math.round(330*lm*v.hp*SETTINGS.diff.enemyHp);
    this.hp = this.maxHp;
    // Уровень, вариант и выбранная сложность совместно определяют силу врага.
    this.speed = isBoss ? Math.min(6.8*lm*SETTINGS.diff.enemySpeed,10.8) : Math.min((3.6+Math.random()*1.0)*lm*v.speed*SETTINGS.diff.enemySpeed,10.5);
    this.damage = isBoss ? Math.round(30*lm*SETTINGS.diff.enemyDmg) : Math.round(13*lm*v.dmg*SETTINGS.diff.enemyDmg);
    this.attackRange = isBoss ? 3.5 : 2.55*v.scale;
    this.alertRadius = isBoss ? 145 : 115;

    this.mesh=this.buildMesh(isBoss);
    this.mesh.position.copy(pos);
    this.mesh.rotation.order="YXZ";
    this.mesh.userData.boar=this;
    this.mesh.traverse(c=>{if(c.isMesh&&!c.userData.visualOnly){c.userData.boar=this; _boarMeshes.push(c);}});
    scene.add(this.mesh);
    if(isBoss){ this.mesh.scale.set(2.1,2.1,2.1); this.state=BS.CHASE; }
    else if(this.variant&&this.variant.scale!==1)this.mesh.scale.setScalar(this.variant.scale);
    this.syncGroundSupport();
    if(P.radar) addRadarDot(this);
  }

  syncGroundSupport(){
    const m=this.mesh,p=m.position,yaw=m.rotation.y,s=m.scale.x;
    p.y=environment.groundHeight(p.x,p.z);
    // Fit the supporting plane over the authored four-hoof rest footprint
    // (hip x=+/- .28, contact z=.509/-.361), in the current heading.
    // Root tilt moves the visual skeleton and existing hit proxies together.
    const c=Math.cos(yaw),d=Math.sin(yaw),w=.28*s,front=.509*s,back=-.361*s;
    const rx=w*c,rz=-w*d,fx=front*d,fz=front*c,bx=back*d,bz=back*c;
    const fl=environment.groundHeight(p.x+fx-rx,p.z+fz-rz);
    const fr=environment.groundHeight(p.x+fx+rx,p.z+fz+rz);
    const bl=environment.groundHeight(p.x+bx-rx,p.z+bz-rz);
    const br=environment.groundHeight(p.x+bx+rx,p.z+bz+rz);
    m.rotation.x=-Math.atan((fl+fr-bl-br)/(2*(front-back)));
    m.rotation.z=Math.atan((fr+br-fl-bl)/(4*w));
  }

  buildMesh(boss=false){
    const g=new THREE.Group();
    const skinCol = boss ? 0x5a0a0a : (this.variant?this.variant.skin:0x3d2817);
    const darkCol = boss ? 0x2a0505 : (this.variant?this.variant.dark:0x1f160f);
    const glowEmit = boss ? new THREE.Color(0.4,0,0) : new THREE.Color(0,0,0);
    const mk=(c,e=null)=>new THREE.MeshStandardMaterial({color:c,roughness:0.88,metalness:0,emissive:e||new THREE.Color(0,0,0)});
    const skin=mk(skinCol,glowEmit);
    const dark=mk(darkCol);
    const tusk=new THREE.MeshStandardMaterial({color:0xe8dcc0,roughness:0.28,metalness:0.12});
    const eye=new THREE.MeshStandardMaterial({color:boss?0xff0000:0xdd2200,emissive:new THREE.Color(boss?0.6:0.2,0,0),roughness:0.2,metalness:0});

    // Body
    const torso=new THREE.Mesh(new THREE.CylinderGeometry(0.46,0.56,1.2,10),skin.clone());
    torso.rotation.z=Math.PI/2; torso.position.y=0.76; torso.castShadow=true; g.add(torso);
    const back=new THREE.Mesh(new THREE.SphereGeometry(0.5,10,8),skin.clone());
    back.scale.set(1,0.72,1.2); back.position.set(0,0.94,0); back.castShadow=true; g.add(back);
    const belly=new THREE.Mesh(new THREE.SphereGeometry(0.46,10,8),skin.clone());
    belly.scale.set(0.88,0.65,1.1); belly.position.set(0,0.54,0.05); g.add(belly);

    // Bristle ridge
    for(let i=0;i<6;i++){
      const br=new THREE.Mesh(new THREE.ConeGeometry(0.038,0.22,4),dark.clone());
      br.position.set(0,1.16,-0.35+i*0.14); br.rotation.x=-0.25; g.add(br);
    }

    // Head
    const hg=new THREE.Group();
    const head=new THREE.Mesh(new THREE.BoxGeometry(0.54,0.54,0.72),skin.clone());
    head.position.set(0,0.04,0); head.castShadow=true; hg.add(head);
    const snout=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.17,0.24,8),dark.clone());
    snout.rotation.x=Math.PI/2; snout.position.set(0,-0.04,0.47); hg.add(snout);
    // Nostrils
    const nGeo=new THREE.SphereGeometry(0.032,5,4);
    const nl=new THREE.Mesh(nGeo,dark.clone()); nl.position.set(0.055,-0.04,0.58); hg.add(nl);
    const nr=nl.clone(); nr.position.set(-0.055,-0.04,0.58); hg.add(nr);
    // Tusks
    [0.175,-0.175].forEach(tx=>{
      const t=new THREE.Mesh(new THREE.ConeGeometry(0.036,0.42,6),tusk.clone());
      t.rotation.x=Math.PI/2.1; t.position.set(tx,-0.18,0.49); hg.add(t);
    });
    // Eyes
    [0.175,-0.175].forEach(ex=>{
      const e=new THREE.Mesh(new THREE.SphereGeometry(0.068,8,8),eye.clone());
      e.position.set(ex,0.16,0.37); hg.add(e);
    });
    // Ears
    [0.25,-0.25].forEach(ex=>{
      const ea=new THREE.Mesh(new THREE.ConeGeometry(0.09,0.24,4),dark.clone());
      ea.position.set(ex,0.4,-0.04); ea.rotation.z=ex>0?-0.32:0.32; hg.add(ea);
    });
    if(boss){
      // Boss horns
      [0.2,-0.2].forEach(hx=>{
        const horn=new THREE.Mesh(new THREE.ConeGeometry(0.055,0.45,6),new THREE.MeshStandardMaterial({color:0x220000,roughness:0.4,metalness:0.3}));
        horn.position.set(hx,0.52,-0.05); horn.rotation.z=hx>0?-0.35:0.35; hg.add(horn);
      });
    }
    hg.position.set(0,0.88,0.96);
    hg.userData.hitZone='head';
    this.head=hg; this.headBaseZ=hg.position.z; g.add(hg);

    // Tail
    const tail=new THREE.Mesh(new THREE.CylinderGeometry(0.038,0.02,0.44),dark.clone());
    tail.rotation.x=Math.PI/2.3; tail.position.set(0,0.86,-0.92); g.add(tail);

    // Legs
    this.legs=[];
    [[0.28,0.35,0.43],[-0.28,0.35,0.43],[0.28,0.35,-0.44],[-0.28,0.35,-0.44]].forEach(p=>{
      const lg=new THREE.Group();
      const up=new THREE.Mesh(new THREE.CylinderGeometry(0.077,0.066,0.34),dark.clone()); up.position.y=-0.17;
      const lo=new THREE.Mesh(new THREE.CylinderGeometry(0.062,0.046,0.3),dark.clone()); lo.position.y=-0.48;
      const hoof=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.08,0.1),new THREE.MeshStandardMaterial({color:0x111111,roughness:0.6})); hoof.position.y=-0.66;
      lg.add(up,lo,hoof); lg.position.set(...p); this.legs.push(lg); g.add(lg);
    });
    // Dedicated invisible combat hitboxes close the gaps between decorative body parts.
    const hitMat=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,colorWrite:false});
    const bodyHit=new THREE.Mesh(new THREE.BoxGeometry(1.08,1.18,1.38),hitMat);bodyHit.position.set(0,.74,-.08);bodyHit.userData.hitZone='body';g.add(bodyHit);
    const headHit=new THREE.Mesh(new THREE.BoxGeometry(.76,.74,.88),hitMat.clone());headHit.position.set(0,.91,.95);headHit.userData.hitZone='head';g.add(headHit);
    this.visual=ForestHunter.assets?.attachBoarVisual?.(THREE,g,this.head,this.legs,this.variantKey);
    return g;
  }

  startFlash(lightUp=true){
    if(!this.isFlashing){this.isFlashing=true;this.flashTimer=0.09;}
    if(lightUp&&!this.flashLit){
      this.flashLit=true;
      this.mesh.traverse(c=>{if(c.isMesh&&c.material&&c.material.emissive)c.material.emissive.setHex(0x882200);});
    }
  }
  updateFlash(dt){
    if(!this.isFlashing)return;
    this.flashTimer-=dt;
    if(this.flashTimer<=0){
      this.isFlashing=false;
      if(!this.flashLit)return;
      this.flashLit=false;
      this.mesh.traverse(c=>{if(c.isMesh&&c.material&&c.material.emissive)c.material.emissive.setHex(c.userData.visualOnly?0x000000:this.isBoss?0x440000:0x000000);});
    }
  }

  update(dt,pp){
    if(this.removed)return;
    if(this.deathPose?.settled){this.visual?.updateHitMarks(dt);return;}
    const dist=Math.sqrt(supportDistanceSq(this.mesh.position,pp,relativeHeight(this.mesh.position),relativeHeight(pp)));
    if(this.trappedBy&&!this.dying){
      this.state=BS.IDLE;this.chargeT=0;
      this.updateFlash(dt);
      // Freeze locomotion and attack pose while the trap holds the animal.
      this.visual?.update(dt,0,'stun',false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,true);
      this.syncGroundSupport();return;
    }
    // Hunt assistance: stop living animals without interrupting damage or death.
    if(menu.prefs.stopBoars&&!this.dying){
      if(this.state===BS.CHARGE||this.state===BS.ATTACK){
        this.state=BS.CHASE;this.chargeT=0;
        this.attackCooldown=Math.max(this.attackCooldown,.34);
      }
      this.updateFlash(dt);
      for(const leg of this.legs)leg.rotation.x=0;
      this.visual?.update(dt,0,'idle',false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,true);
      this.syncGroundSupport();return;
    }
    // Дальше 160м не тратим CPU на поведение, но дальнее зрение до alertRadius сохраняется.
    if(dist>160&&this.state!==BS.ATTACK&&!this.dying){
      this.visual?.update(dt,0,"idle",false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced);
      this.updateFlash(dt);
      return;
    }
    if(this.dying){
      this.dyingTime+=dt;
      if(this.deathFragments)updateDeathFragments(this.deathFragments,dt);
      else updateCorpsePose(this,dt,dist);
      return;
    }
    this.updateFlash(dt);
    if(this.stunTimer>0){this.stunTimer=Math.max(0,this.stunTimer-dt);this.visual?.update(dt,0,"stun",false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced);this.syncGroundSupport();return;}

    const toP=new THREE.Vector3().subVectors(pp,this.mesh.position); toP.y=0;
    const toLen=toP.length();
    let moveSpeed=0;

    const patrolDistance=this.patrolTarget
      ? Math.hypot(this.patrolTarget.x-this.mesh.position.x,this.patrolTarget.z-this.mesh.position.z)
      : Infinity;
    const approach=shopPursuitWaypoint(this,pp,dist);
    if(approach&&this.state===BS.CHARGE){this.state=BS.CHASE;this.chargeT=0;}
    const decision=stepBoarState({
      state:this.state,idleT:this.idleT,alertTimer:this.alertTimer,
      chargeCooldown:approach?Math.max(this.chargeCooldown,dt+.2):this.chargeCooldown,chargeT:this.chargeT,attackCooldown:this.attackCooldown,
      isBoss:this.isBoss,attackRange:this.attackRange,alertRadius:this.alertRadius
    },{
      distance:approach?Math.max(dist,this.attackRange+1.1):dist,canAttack:canBoarAttack(this,pp),
      hasPatrolTarget:Boolean(this.patrolTarget),patrolDistance
    },dt,Math.random);

    this.state=decision.state;
    this.idleT=decision.idleT;
    this.alertTimer=decision.alertTimer;
    this.chargeCooldown=decision.chargeCooldown;
    this.chargeT=decision.chargeT;
    this.attackCooldown=decision.attackCooldown;

    if(decision.newPatrolOffset){
      this.patrolTarget=this.mesh.position.clone().add(new THREE.Vector3(decision.newPatrolOffset.x,0,decision.newPatrolOffset.z));
    }
    if(decision.alertPulse){
      boars.forEach(b=>{
        if(b!==this&&!b.dead&&!b.trappedBy&&horizontalDistanceSq(b.mesh.position,this.mesh.position)<16*16){
          if(b.state===BS.IDLE||b.state===BS.PATROL)b.state=BS.CHASE;
        }
      });
    }
    if(decision.captureChargeDirection&&toLen>0.01)this.chargeDir.copy(toP).normalize();

    if(decision.action==='queue'){
      moveSpeed=keepBoarAtAttackQueueDistance(this,pp,dt);
    }else if(decision.action==='patrol'&&this.patrolTarget){
      const toPat=new THREE.Vector3().subVectors(this.patrolTarget,this.mesh.position);toPat.y=0;
      if(toPat.lengthSq()>0.0001){
        toPat.normalize();
        setBoarContactHeading(this,pp,Math.atan2(toPat.x,toPat.z));
        moveSpeed=moveBoarSafely(this,toPat,this.speed*0.32*dt,null,pp)?this.speed*0.32:0;
      }
    }else if(decision.action==='chase'&&toLen>0.01){
      const pursuit=approach?new THREE.Vector3(approach.x-this.mesh.position.x,0,approach.z-this.mesh.position.z):toP;
      const remaining=pursuit.length();pursuit.normalize();
      setBoarContactHeading(this,pp,Math.atan2(pursuit.x,pursuit.z));
      moveSpeed=moveBoarSafely(this,pursuit,Math.min(this.speed*dt,remaining),null,pp)?this.speed:0;
    }else if(decision.action==='chargeWindup'){
      if(toLen>0.01){this.chargeDir.copy(toP).normalize();setBoarContactHeading(this,pp,Math.atan2(this.chargeDir.x,this.chargeDir.z));}
    }else if(decision.action==='chargeMove'){
      const chSpd=chargeSpeed(this.speed,this.variantKey);
      // Resolve an already-reached target before translating. Otherwise
      // sweep the same attack range along each valid movement candidate.
      // In particular, never compute knockback from the far side of a
      // player whose center was crossed during this simulation step.
      const dy=relativeHeight(pp)-relativeHeight(this.mesh.position);
      const contact={x:pp.x,z:pp.z,radius:Math.sqrt(Math.max(0,this.attackRange*this.attackRange-dy*dy)),hit:dist<this.attackRange};
      if(!contact.hit){
        if(moveBoarSafely(this,this.chargeDir,chSpd*dt,contact,pp))moveSpeed=chSpd;
        else {this.state=BS.CHASE;this.chargeT=0;this.chargeCooldown=Math.max(this.chargeCooldown,1.2);}
      }
      if(contact.hit){
        playerTakeDmg(this.damage*2.1,this.mesh.position,true);
        if(!shopBlocksAttack(this.mesh.position,pp))playerKnockback(this.mesh.position,this.isBoss?9.0:6.8,this.isBoss?17:12.5);
        this.state=BS.CHASE;
        this.chargeT=0;
      }
      if(decision.chargeExpired)this.state=BS.CHASE;
    }

    if(decision.attack){
      playerTakeDmg(this.damage,this.mesh.position,true);
      if(!shopBlocksAttack(this.mesh.position,pp))playerKnockback(this.mesh.position,this.isBoss?7.0:5.0,this.isBoss?15:10.5);
      if(this.head){
        const baseZ=Number.isFinite(this.headBaseZ)?this.headBaseZ:0.96;
        this.head.position.z=baseZ+0.18;
        setTimeout(()=>{if(this.head&&!this.dead)this.head.position.z=baseZ;},160);
      }
    }

    // Leg animation
    this.animTime+=dt*Math.max(moveSpeed,0)*1.8;
    if(this.legs.length>=4){
      this.legs[0].rotation.x=Math.sin(this.animTime)*0.55;
      this.legs[1].rotation.x=Math.sin(this.animTime+Math.PI)*0.55;
      this.legs[2].rotation.x=Math.sin(this.animTime+Math.PI)*0.55;
      this.legs[3].rotation.x=Math.sin(this.animTime)*0.55;
    }
    this.visual?.update(dt,moveSpeed,decision.action,decision.attack,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced);
    separateBoars(this,pp);
    // Boss pulse
    if(this.isBoss){
      const pulse=1+Math.sin(performance.now()*0.005)*0.04;
      this.mesh.scale.set(2.1*pulse,2.1*pulse,2.1*pulse);
      const bfx=document.getElementById('boss-vfx');
      bfx.style.opacity=(0.12+Math.sin(performance.now()*0.004)*0.06).toString();
    }
    this.syncGroundSupport();
  }

  takeDmg(amt,pt,meta={},shot=null){
    if(this.dead||this.dying||this.removed)return;
    this.lastHitMeta=meta||{};
    this.hp=Math.max(0,this.hp-amt);
    const cause=this.lastHitMeta.weaponType;
    const bullet=shot&&FX.bulletBlood.supports(cause);
    this.startFlash(!bullet);
    if(!this.trappedBy)this.state=BS.CHASE;
    this.chargeCooldown=Math.min(this.chargeCooldown,0.55);
    boars.forEach(b=>{
      if(b!==this&&!b.dead&&!b.dying&&!b.removed&&!b.trappedBy&&horizontalDistanceSq(b.mesh.position,this.mesh.position)<this.hearRadius*this.hearRadius){
        b.state=BS.CHASE;
        b.chargeCooldown=Math.min(b.chargeCooldown,1.0);
      }
    });
    if(bullet){
      const light=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
      FX.bulletBlood.emit(this,shot.hit,shot.ray,cause,P.shotCount,light);
    }else if(pt)FX.impact(pt,true,cause==='bazooka'||cause==='mine');
    if(this.isBoss){
      const pct=this.hp/this.maxHp*100;
      document.getElementById('boss-hp-fill').style.width=pct+'%';
    }
    if(this.hp<=0){this.dead=true;this.dying=true;this.die(pt);}
  }

  die(hitPoint){
    if(this.trappedBy)removeDeployable(this.trappedBy);
    _boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==this);
    if(this.radarDot)this.radarDot.visible=false;
    this.updateFlash(1);
    const awarded=registerKill(this);
    snd('die');
    if(P.vampHeal>0)P.hp=Math.min(P.maxHp,P.hp+P.vampHeal);

    // XP зависит от типа противника и сложности.
    const xpReward=this.isBoss?500:(this.variant?this.variant.xp:80);
    grantXP(xpReward,!this.isBoss);
    updateHUD();

    // Terrain-conforming blood stain; its transparent texture has no visible quad.
    const bd=createDeathBlood(this.mesh.position,this.isBoss);
    scene.add(bd);
    const cause=this.lastHitMeta.weaponType;
    if(cause==='bazooka'||cause==='mine'||cause==='barrel'){
      this.deathFragments=ForestHunter.assets.withVisualRandom(()=>createDeathFragments(this,hitPoint));
      if(this.deathFragments)this.mesh.visible=false;
    }
    if(!this.deathFragments){
      const side=this.visual?.markedSide()||(Math.sin(this.mesh.position.x*17+this.mesh.position.z*31)>=0?1:-1);
      this.deathPose={x:this.mesh.rotation.x,z:this.mesh.rotation.z,side,settled:false};
    }

    if(this.isBoss){
      bossActive=false; bossBoar=null;
      document.getElementById('boss-wrap').style.display='none';
      document.getElementById('boss-vfx').style.opacity='0';
      showMsg(gameMessage('bossDefeated',{points:awarded}),4500);
    }

    setTimeout(()=>{
      if(!this.removed){
        this.removed=true;
        scene.remove(this.mesh);
        disposeObject3D(this.mesh,true);
        if(this.deathFragments){
          scene.remove(this.deathFragments.group);
          disposeObject3D(this.deathFragments.group,true);
        }
        boars=boars.filter(b=>b!==this);
        sceneDirty=true;
        updateHUD();
      }
      setTimeout(()=>{scene.remove(bd);disposeObject3D(bd,true);sceneDirty=true;},15_000);
    },BOAR_CORPSE_LIFETIME_MS);
  }
}


/** Visual-only death support: use posed vertices, not the actor's standing pivot. */
function deathSurfaceGap(mesh,positions=mesh.geometry.attributes.position){
  mesh.updateWorldMatrix(true,false);
  const a=positions,p=new THREE.Vector3();
  let gap=Infinity;
  for(let i=0;i<a.count;i++){
    p.fromBufferAttribute(a,i);
    const morph=mesh.geometry.morphAttributes.position?.[0],influence=mesh.morphTargetInfluences?.[0]||0;
    if(morph&&influence)p.set(p.x+morph.getX(i)*influence,p.y+morph.getY(i)*influence,p.z+morph.getZ(i)*influence);
    if(mesh.isSkinnedMesh)mesh.boneTransform(i,p);
    p.applyMatrix4(mesh.matrixWorld);
    gap=Math.min(gap,p.y-environment.groundHeight(p.x,p.z));
  }
  return gap;
}
function corpseSurfaceGap(boar){
  boar.mesh.updateMatrixWorld(true);
  if(boar.visual?.mesh)return deathSurfaceGap(boar.visual.mesh);
  let gap=Infinity;
  boar.mesh.traverse(m=>{if(m.isMesh&&m.visible&&m.material.colorWrite!==false)gap=Math.min(gap,deathSurfaceGap(m));});
  return gap;
}
function updateCorpsePose(boar,dt,dist){
  const m=boar.mesh;
  const pose=boar.deathPose??(boar.deathPose={x:m.rotation.x,z:m.rotation.z,side:1,settled:false});
  if(pose.settled)return;
  boar.visual?.update(dt,0,'death',false,false,true,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced,pose.side);
  const t=Math.min(1,boar.dyingTime/.72),e=t*t*(3-2*t);
  // Retain the longitudinal terrain pitch and roll over the support plane.
  m.rotation.x=pose.x;
  m.rotation.z=pose.z+pose.side*Math.PI/2*e;
  const gap=corpseSurfaceGap(boar);
  if(Number.isFinite(gap))m.position.y+=.018-gap;
  pose.settled=t===1;
}
/** Partition the displayed pose into rigid pieces without switching its LOD. */
function createDeathFragments(boar,hitPoint){
  const visual=boar.visual;
  if(!visual?.mesh)return null;
  const source=visual.mesh,g=source.geometry;
  const {position,color,furMask}=g.attributes;
  const index=g.index;
  boar.mesh.updateMatrixWorld(true);
  const points=[];
  for(let i=0;i<position.count;i++){
    const local=new THREE.Vector3().fromBufferAttribute(position,i),world=local.clone();
    source.boneTransform(i,world);world.applyMatrix4(source.matrixWorld);
    // Warp the clipping coordinates only. The posed surface stays in place.
    const {x,y,z}=local;
    local.x+=.021*Math.sin(y*12+z*8);
    local.y+=.028*Math.sin(x*11+z*14);
    local.z+=.047*Math.sin(x*15+y*9)+.024*Math.sin(y*19-z*4);
    points.push({local,world,normal:new THREE.Vector3(),fur:furMask.getX(i),
      col:new THREE.Vector3().fromBufferAttribute(color,i)});
  }
  // Accumulate smooth normals on the posed surface before splitting its triangles.
  const edge=new THREE.Vector3(),face=new THREE.Vector3();
  for(let i=0;i<index.count;i+=3){
    const a=points[index.getX(i)],b=points[index.getX(i+1)],c=points[index.getX(i+2)];
    face.subVectors(b.world,a.world).cross(edge.subVectors(c.world,a.world));
    a.normal.add(face);b.normal.add(face);c.normal.add(face);
  }
  for(const point of points)point.normal.normalize();
  // The paired, tilted planes share boundaries; the asymmetry varies the silhouettes.
  const middle=[[2,1,-.86,-.24],[2,-1,.62,.27]],upper=[1,1,.43,.12],lower=[1,-1,.43,.12];
  const regions=[[[2,1,.62,.27]],[[2,-1,-.86,-.24]],
    [...middle,upper,[2,1,-.08,.38]],[...middle,upper,[2,-1,-.08,.38]],
    ...[-1,1].flatMap(x=>[-1,1].map(z=>[...middle,lower,[0,x,0],[2,z,-.08,.38]]))];
  const buckets=regions.map(planes=>({planes,pos:[],col:[],normals:[],fur:[],
    cuts:planes.map(()=>[]),bounds:new THREE.Box3(),support:new Set()}));
  const signed=(v,[axis,sign,limit,lean=0])=>
    sign*(v.local.getComponent(axis)-limit-lean*v.local.getComponent((axis+1)%3));
  const mix=(v,w,t)=>({
    local:v.local.clone().lerp(w.local,t),world:v.world.clone().lerp(w.world,t),
    col:v.col.clone().lerp(w.col,t),normal:v.normal.clone().lerp(w.normal,t).normalize(),
    fur:THREE.MathUtils.lerp(v.fur,w.fur,t)
  });
  function clip(poly,plane){
    const out=[];
    for(let i=0;i<poly.length;i++){
      const v=poly[i],w=poly[(i+1)%poly.length],dv=signed(v,plane),dw=signed(w,plane);
      if(dv>=0)out.push(v);
      if((dv>=0)!==(dw>=0))out.push(mix(v,w,dv/(dv-dw)));
    }
    return out;
  }
  const push=(bucket,v)=>{
    bucket.pos.push(v.world.x,v.world.y,v.world.z);
    bucket.col.push(v.col.x,v.col.y,v.col.z);
    bucket.normals.push(v.normal.x,v.normal.y,v.normal.z);
    bucket.fur.push(v.fur);
    bucket.bounds.expandByPoint(v.world);
    bucket.support.add(v.world);
  };
  for(let i=0;i<index.count;i+=3){
    const tri=[points[index.getX(i)],points[index.getX(i+1)],points[index.getX(i+2)]];
    for(const bucket of buckets){
      let poly=tri;
      for(const plane of bucket.planes){poly=clip(poly,plane);if(poly.length<3)break;}
      if(poly.length<3)continue;
      for(let j=1;j<poly.length-1;j++){push(bucket,poly[0]);push(bucket,poly[j]);push(bucket,poly[j+1]);}
      bucket.planes.forEach((plane,j)=>{for(const v of poly)if(Math.abs(signed(v,plane))<1e-7)bucket.cuts[j].push(v);});
    }
  }
  // Close each section with its original rim and a recessed, uneven inner ring.
  for(const bucket of buckets)bucket.planes.forEach(([axis],j)=>{
    const axes=[0,1,2].filter(k=>k!==axis),u=v=>v.local.getComponent(axes[0]),vtx=v=>v.local.getComponent(axes[1]);
    const verts=bucket.cuts[j].slice().sort((a,b)=>u(a)-u(b)||vtx(a)-vtx(b));
    const cross=(a,b,c)=>(u(b)-u(a))*(vtx(c)-vtx(a))-(vtx(b)-vtx(a))*(u(c)-u(a));
    const hull=list=>{const h=[];for(const p of list){while(h.length>=2&&cross(h[h.length-2],h[h.length-1],p)<=1e-10)h.pop();h.push(p);}return h;};
    if(verts.length<3)return;
    const ring=hull(verts).slice(0,-1).concat(hull(verts.reverse()).slice(0,-1));
    if(ring.length<3)return;
    const center=ring.reduce((sum,v)=>sum.add(v.world),new THREE.Vector3()).divideScalar(ring.length);
    const interior=bucket.bounds.getCenter(new THREE.Vector3());
    const recessed=center.clone().lerp(interior,.14);
    const nested=ring.map((v,k)=>{
      const ridge=.5+.5*Math.sin(k*2.4+j);
      return {point:v.world.clone().lerp(center,.27+.1*ridge).lerp(interior,.045+.09*ridge),
        shade:.77+.19*ridge};
    });
    const cap=(p,shade)=>{
      bucket.pos.push(p.x,p.y,p.z);
      bucket.col.push(.125*shade,.048*shade,.034*shade);
      bucket.fur.push(0);
      bucket.support.add(p);
    };
    for(let k=0;k<ring.length;k++){
      const next=(k+1)%ring.length;
      const v=nested[k],w=nested[next];
      cap(ring[k].world,.62);cap(ring[next].world,.62);cap(w.point,w.shade);
      cap(ring[k].world,.62);cap(w.point,w.shade);cap(v.point,v.shade);
      cap(v.point,v.shade);cap(w.point,w.shade);cap(recessed,.91);
    }
  });
  const group=new THREE.Group();group.name='boar-death-fragments';
  const detailedCoat=visual.pose.lod==='near'&&SETTINGS.quality!=='low'&&PERF.adaptiveLevel<2;
  const mat=ForestHunter.assets.createBoarCoatMaterial(THREE,{value:detailedCoat?1:0});
  mat.side=THREE.DoubleSide;
  const pieces=[],origin=boar.mesh.position,blast=hitPoint||origin;
  const {weaponType,rocketDirection}=boar.lastHitMeta;
  const fromMine=weaponType==='mine';
  const flight=rocketDirection?.clone();
  if(flight){flight.y=0;flight.normalize();}
  const across=flight&&new THREE.Vector3(-flight.z,0,flight.x);
  for(const [i,b] of buckets.entries()){
    if(b.pos.length<9)continue;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(b.pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(b.col,3));
    geo.setAttribute('furMask',new THREE.Float32BufferAttribute(b.fur,1));
    geo.computeBoundingBox();
    const center=geo.boundingBox.getCenter(new THREE.Vector3());
    const support=[];
    // Match BufferGeometry.translate: its input and result are both Float32.
    for(const v of b.support)support.push(Math.fround(v.x)-center.x,Math.fround(v.y)-center.y,Math.fround(v.z)-center.z);
    const supportPositions=new THREE.Float32BufferAttribute(support,3);
    geo.translate(-center.x,-center.y,-center.z);geo.computeVertexNormals();geo.computeBoundingSphere();
    geo.attributes.normal.array.set(b.normals);
    const m=new THREE.Mesh(geo,mat);m.position.copy(center);m.castShadow=true;m.receiveShadow=true;group.add(m);
    const dir=new THREE.Vector3(center.x-blast.x,0,center.z-blast.z);
    const a=i*2.399963+origin.x*.17;
    if(dir.lengthSq()<.04)dir.set(Math.cos(a),0,Math.sin(a));else dir.normalize();
    const size=THREE.MathUtils.clamp(geo.boundingSphere.radius/(.72*boar.mesh.scale.x),.22,1);
    const lightness=1-size;
    const drift=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
    const velocity=dir.clone().addScaledVector(drift,.16).normalize();
    if(fromMine){
      const near=Math.max(0,1-Math.hypot(center.x-blast.x,center.z-blast.z)/boar.mesh.scale.x);
      velocity.multiplyScalar(1.7+lightness*2.3).setY(4.5+near*1.4+lightness);
    }else if(flight){
      velocity.multiplyScalar(1+lightness*1.3).addScaledVector(flight,3.8+lightness*1.8);
      // Spread along the side of the impact as well, so neighboring sections separate.
      const offset=((center.x-origin.x)*across.x+(center.z-origin.z)*across.z)/boar.mesh.scale.x;
      velocity.addScaledVector(across,THREE.MathUtils.clamp(offset,-1.2,1.2)*2.35);
      velocity.y=1.65+lightness*3.3+rocketDirection.y*.7;
    }else{
      velocity.multiplyScalar(2.7+lightness*2.9).setY(2.6+lightness*3.1);
    }
    if(boar.isBoss)velocity.multiplyScalar(1.13);
    const tumble=2.2+lightness*6.4;
    const spin=new THREE.Vector3(velocity.z*.32+drift.x*.5,drift.z*.6,-velocity.x*.32+drift.z*.5)
      .normalize().multiplyScalar(tumble);
    pieces.push({mesh:m,supportPositions,velocity,spin,size,bounces:0,settling:null,settled:false});
  }
  if(!pieces.length){mat.dispose();return null;}
  scene.add(group);return {group,pieces};
}

function fragmentRestRotation(piece,x,z){
  const {mesh,supportPositions}=piece;
  const radius=mesh.geometry.boundingSphere.radius;
  const step=Math.max(.12,radius*.35);
  const height=environment.groundHeight;
  const groundUp=new THREE.Vector3(
    height(x-step,z)-height(x+step,z),2*step,height(x,z-step)-height(x,z+step)
  ).normalize();
  const incomingUp=groundUp.clone().applyQuaternion(mesh.quaternion.clone().invert());
  const points=supportPositions.array;
  const best=incomingUp.clone();
  let bestScore=Infinity;

  // Lower the center and prefer a low profile. This tips off small protrusions
  // that happen to hit first, while favoring a short roll between similar poses.
  function consider(up){
    let bottom=Infinity,top=-Infinity;
    for(let i=0;i<points.length;i+=3){
      const projection=points[i]*up.x+points[i+1]*up.y+points[i+2]*up.z;
      bottom=Math.min(bottom,projection);top=Math.max(top,projection);
    }
    const score=-bottom+.24*(top-bottom)+radius*.06*(1-up.dot(incomingUp));
    if(score<bestScore){bestScore=score;best.copy(up);}
  }
  consider(best);
  const sample=new THREE.Vector3();
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
    if(i||j||k)consider(sample.set(i,j,k).normalize());
  }
  const base=new THREE.Vector3(),side=new THREE.Vector3(),forward=new THREE.Vector3();
  for(const angle of [.36,.18,.09,.045,.0225]){
    base.copy(best);
    side.set(Math.abs(base.y)<.8?0:1,Math.abs(base.y)<.8?1:0,0).cross(base).normalize();
    forward.crossVectors(base,side);
    for(let i=0;i<8;i++){
      const heading=i*Math.PI/4;
      consider(sample.copy(base).addScaledVector(side,angle*Math.cos(heading))
        .addScaledVector(forward,angle*Math.sin(heading)).normalize());
    }
  }
  const tippedUp=best.applyQuaternion(mesh.quaternion);
  return new THREE.Quaternion().setFromUnitVectors(tippedUp,groundUp).multiply(mesh.quaternion);
}

function updateDeathFragments(effect,dt){
  for(const p of effect.pieces){
    if(p.settled)continue;
    const m=p.mesh;
    if(p.settling){
      const rest=p.settling;
      rest.elapsed+=dt;
      const t=Math.min(1,rest.elapsed/.32);
      const eased=t*t*(3-2*t);
      m.position.x=rest.x+rest.dx*eased;
      m.position.z=rest.z+rest.dz*eased;
      m.quaternion.slerpQuaternions(rest.start,rest.target,eased);
      m.position.y+=THREE.MathUtils.lerp(.018,.006,eased)-deathSurfaceGap(m,p.supportPositions);
      if(t===1){p.settling=null;p.settled=true;}
      continue;
    }
    p.velocity.y-=17*dt;m.position.addScaledVector(p.velocity,dt);
    m.rotation.x+=p.spin.x*dt;m.rotation.y+=p.spin.y*dt;m.rotation.z+=p.spin.z*dt;
    const r=m.geometry.boundingSphere.radius;
    if(m.position.y-environment.groundHeight(m.position.x,m.position.z)>r+1)continue;
    const gap=deathSurfaceGap(m,p.supportPositions);
    if(gap>.018)continue;
    m.position.y+=.018-gap;
    if(p.velocity.y<0){
      p.bounces++;
      if(p.bounces>=2||Math.abs(p.velocity.y)<1.35){
        const x=m.position.x,z=m.position.z,dx=p.velocity.x*.05,dz=p.velocity.z*.05;
        p.settling={elapsed:0,x,z,dx,dz,start:m.quaternion.clone(),
          target:fragmentRestRotation(p,x+dx,z+dz)};
      }else{
        p.velocity.y*=-THREE.MathUtils.lerp(.32,.14,p.size);
        p.velocity.x*=.48;p.velocity.z*=.48;p.spin.multiplyScalar(.58);
      }
    }
  }
}

// Visual-only stain: private seeded random stream, no new gameplay RNG draws.
function createDeathBlood(pos,isBoss){
  let seed=(Math.imul(Math.round(pos.x*1000),73856093)^Math.imul(Math.round(pos.z*1000),19349663)^0x9e3779b9)>>>0;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(256,256),data=image.data;
  const phase=rand()*Math.PI*2,angle=rand()*Math.PI*2,cs=Math.cos(angle),sn=Math.sin(angle);
  const drops=Array.from({length:24},()=>{
    const a=rand()*Math.PI*2,r=.53+rand()*.36;
    return {x:Math.cos(a)*r,y:Math.sin(a)*r,r:.014+rand()*.055,a:.48+rand()*.38};
  });
  const clamp=v=>Math.max(0,Math.min(1,v));
  for(let j=0;j<256;j++)for(let i=0;i<256;i++){
    const u=(i+.5)/128-1,v=(j+.5)/128-1;
    const x=u*cs-v*sn,y=u*sn+v*cs;
    const ax=x/.66,ay=y/.46,t=Math.atan2(ay,ax);
    const grain=rand(),r=Math.hypot(ax,ay);
    const edge=1+.13*Math.sin(3*t+phase)+.085*Math.sin(7*t-phase)+.045*Math.sin(13*t+phase)+.035*(grain-.5);
    const coverage=clamp((edge-r)/.105);
    const wet=clamp((edge-r)/.52);
    let alpha=coverage*(.61+.28*wet)*(.78+.22*grain);
    for(const d of drops){
      const dx=u-d.x,dy=v-d.y;
      if(Math.abs(dx)>d.r*1.35||Math.abs(dy)>d.r*1.35)continue;
      alpha=Math.max(alpha,clamp((1-Math.hypot(dx,dy)/d.r)*3)*d.a*(.78+.22*grain));
    }
    const k=(j*256+i)*4;
    data[k]=Math.round(77-21*wet+17*grain);
    data[k+1]=Math.round(12-5*wet+6*grain);
    data[k+2]=Math.round(9-4*wet+4*grain);
    data[k+3]=Math.round(255*alpha*clamp((.98-Math.max(Math.abs(u),Math.abs(v)))/.06));
  }
  ctx.putImageData(image,0,0);
  // r128 texture UUID generation also calls Math.random; keep it cosmetic.
  const originalRandom=Math.random;
  let map;
  try{Math.random=rand;map=new THREE.CanvasTexture(canvas);}finally{Math.random=originalRandom;}
  map.encoding=THREE.sRGBEncoding;
  map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  const size=isBoss?5.4:2.8;
  const geo=new THREE.PlaneGeometry(size,size,20,20);
  geo.rotateX(-Math.PI/2);
  const vertices=geo.attributes.position;
  const base=environment.groundHeight(pos.x,pos.z);
  for(let i=0;i<vertices.count;i++){
    const x=pos.x+vertices.getX(i),z=pos.z+vertices.getZ(i);
    vertices.setY(i,environment.groundHeight(x,z)-base+.028);
  }
  vertices.needsUpdate=true;
  const mat=new THREE.MeshBasicMaterial({map,transparent:true,opacity:.96,depthWrite:false,alphaTest:.015,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name='boar-death-blood';
  mesh.position.set(pos.x,base,pos.z);
  return mesh;
}

// ===== BOSS SPAWN =====
function scheduleBossSpawn(delay=2500){
  if(bossActive||bossSpawnPending||gameOver)return;
  bossSpawnPending=true;
  // Like contracts and combo timers, the warning delay uses active hunt time.
  bossSpawnAt=runSeconds+delay/1000;
}
function spawnBoss(){
  if(bossActive||gameOver||gamePaused)return;
  const pp=playerObj.position;
  const pos=findSafeSpawn(pp,50,72,32,BOSS_SOLID_EXTRA);
  if(!pos){scheduleBossSpawn(1000);return;}
  bossActive=true;
  const lm=1+P.level*0.12;
  bossBoar=new Boar(pos,lm,true);
  boars.push(bossBoar);
  snd('boss');
  showMsg(gameMessage('bossApproaches'),4000);
  document.getElementById('boss-wrap').style.display='flex';
  document.getElementById('boss-hp-fill').style.width='100%';
}

// ===== RADAR =====
function activateRadar(){
  boars.forEach(b=>{if(!b.dead&&!b.removed)addRadarDot(b);});
}
let radarDotMap=null;
const _radarRay=new THREE.Ray(),_radarTarget=new THREE.Vector3();
function addRadarDot(boar){
  if(boar.radarDot)return;
  if(!radarDotMap){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(32,32,25,0,Math.PI*2);ctx.fill();
    radarDotMap=new THREE.CanvasTexture(canvas);
    radarDotMap.forestSharedSurface=true;
  }
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:radarDotMap,color:boar.isBoss?0xff0000:0xff3300,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
  sp.scale.set(.22,.22,.22);sp.position.y=.85;
  sp.visible=false;
  boar.mesh.add(sp);boar.radarDot=sp;
}
function updateRadarDots(){
  camera.getWorldPosition(_radarRay.origin);
  for(const boar of boars){
    const dot=boar.radarDot;
    if(!dot)continue;
    if(boar.dead||boar.dying||boar.removed){dot.visible=false;continue;}
    dot.getWorldPosition(_radarTarget);
    _radarRay.direction.subVectors(_radarTarget,_radarRay.origin);
    const distance=_radarRay.direction.length();
    // Only reveal hidden targets; never draw an overhead marker on a visible boar.
    dot.visible=false;
    if(distance<=.1)continue;
    _radarRay.direction.multiplyScalar(1/distance);
    const hit=firstObstacleHit(_radarRay,distance);
    dot.visible=!!hit&&hit.distance<distance-.15;
  }
}

// ===== PICKUP CLASS =====
class Pickup{
  constructor(pos,type,sub){
    this.type=type; this.sub=sub||'generic';
    this.mesh=this.build();
    this.mesh.position.copy(pos);
    // One support offset at the root; preserve the existing local visual pad
    // and bob. Pickups are stationary in XZ for their entire lifetime.
    this.supportY=environment.groundHeight(pos.x,pos.z);
    this.mesh.position.y=this.supportY+.55;
    scene.add(this.mesh);
    this.bobT=Math.random()*10;
    this.age=0;
  }
  build(){
    const g=new THREE.Group();
    if(this.type==='weapon'){
      const m=wmodel(this.sub,false); m.rotation.set(0,Math.PI/2,Math.PI/2); m.scale.set(1.6,1.6,1.6);
      // Match the transformed model base to the top of its existing pickup pad.
      // Bounds are evaluated once at construction, not during animation.
      const bounds=new THREE.Box3().setFromObject(m);
      if(Number.isFinite(bounds.min.y))m.position.y+=0.02-bounds.min.y;
      g.add(m);
      const pad=new THREE.Mesh(new THREE.CylinderGeometry(0.4,0.4,0.04),new THREE.MeshBasicMaterial({color:0x553300}));
      g.add(pad);
    } else if(this.type==='health'){
      const box=new THREE.Mesh(new THREE.BoxGeometry(0.42,0.14,0.3),new THREE.MeshLambertMaterial({color:0xffffff}));
      const v1=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.15,0.22),new THREE.MeshLambertMaterial({color:0xcc0000}));
      const v2=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.15,0.1),new THREE.MeshLambertMaterial({color:0xcc0000}));
      g.add(box,v1,v2);
    } else if(this.type==='ammo'){
      const c=AMMO_COLORS[this.sub]||AMMO_COLORS.generic;
      const box=new THREE.Mesh(new THREE.BoxGeometry(0.3,0.2,0.44),new THREE.MeshLambertMaterial({color:c}));
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.06,0.46),new THREE.MeshLambertMaterial({color:0x222222}));
      stripe.position.y=0.07;
      g.add(box,stripe);
    }
    return g;
  }
  update(dt){
    this.age+=dt;
    this.bobT+=dt*2.4; this.mesh.position.y=this.supportY+.55+Math.sin(this.bobT)*.1;
    this.mesh.rotation.y+=dt*1.6;
  }
  label(){
    if(this.type==='weapon'){
      const n=WDEFS[this.sub]&&WDEFS[this.sub].name||this.sub;
      return gameText('pickupWeapon',{weapon:weaponMessage(this.sub,n)});
    }
    if(this.type==='health')return gameText(P.hp>=P.maxHp-0.5?'healthFull':'pickupHealth');
    return gameText('pickupAmmo',{ammo:ammoMessage(this.sub,AMMO_NAMES[this.sub]||'')});
  }
}

function removePickupAt(index){
  const p=pickups[index];
  if(!p)return;
  scene.remove(p.mesh);
  if(p.type!=='weapon')disposeObject3D(p.mesh,true);
  pickups.splice(index,1);
}
function makeRoomForPickup(){
  if(pickups.length<CFG.maxPickups)return;
  let oldest=0;
  for(let i=1;i<pickups.length;i++)if(pickups[i].age>pickups[oldest].age)oldest=i;
  removePickupAt(oldest);
}
function spawnPickup(pos,type,sub){
  makeRoomForPickup();
  pickups.push(new Pickup(pos,type,sub));
}
function spawnWpnPickup(pos,forced=null){
  makeRoomForPickup();
  const types=['smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine'];
  const type=forced||types[Math.floor(Math.random()*types.length)];
  pickups.push(new Pickup(pos,'weapon',type));
}
function canCollectPickup(p){
  if(p.type==='health')return P.hp<P.maxHp-0.5;
  return true;
}
function checkPickups(){
  const pp=playerObj.position,py=relativeHeight(pp);
  let nearest=null,minD=Infinity;
  for(let i=pickups.length-1;i>=0;i--){
    const p=pickups[i]; const d=Math.sqrt(supportDistanceSq(pp,p.mesh.position,py,p.mesh.position.y-p.supportY));
    if(d<2.3&&canCollectPickup(p)){applyPickup(p);removePickupAt(i);snd('pickup');continue;}
    if(d<5&&d<minD){minD=d;nearest=p;}
  }
  const h=document.getElementById('pickup-hint');
  h._pickup=nearest;
  const display=nearest?'block':'none';
  if(h.style.display!==display)h.style.display=display;
  if(nearest){const label=nearest.label();if(h.textContent!==label)h.textContent=label;}
}
function applyPickup(p){
  if(p.type==='weapon'){
    const has=P.weapons.find(w=>w.type===p.sub);
    if(has&&!has.assistanceOnly){
      const bonus=has.baseMag*2;
      has.totalAmmo+=bonus;
      showMsg(gameMessage('duplicateWeapon',{weapon:weaponMessage(has.type,has.name),count:bonus}),2000);
    } else {
      const w=acquireOwnedWeapon(p.sub);
      updateSlots();
      showMsg(gameMessage('weaponCollected',{weapon:weaponMessage(w.type,w.name)}),2500);
    }
  } else if(p.type==='health'){
    const old=P.hp; P.hp=Math.min(P.maxHp,P.hp+30);
    showMsg(`+${Math.round(P.hp-old)} HP ❤️`,1500);
  } else if(p.type==='ammo'){
    const w=P.weapons.find(w=>w.type===p.sub)||P.weapons[P.curWeapon]||P.weapons[0];
    if(w){const b=w.baseMag*2;w.totalAmmo+=b;showMsg(gameMessage('ammoCollected',{count:b,ammo:ammoMessage(w.type,AMMO_NAMES[w.type]||gameText('ammo.fallback'))}),1500);}
  }
  updateHUD();
}

// ===== SHOOTING =====
function shoot(){
  if(!gameStarted||gamePaused||gameOver||shopOpen){shootOnce=false;return;}
  stowGps(true);
  const w=P.weapons[P.curWeapon];
  // Ordinary weapons defend the player indoors; keep placement and explosive launch restricted.
  if((w?.deployable||w?.type==='bazooka')&&shopFootprint(playerObj.position.x,playerObj.position.z)){shootOnce=false;return;}
  const now=performance.now();
  const unlimitedAmmo=unlimitedArsenalActive;
  const fireGate=weaponFireGate(w,{shootOnce,now,unlimitedAmmo});
  if(fireGate==='blocked')return;
  if(fireGate==='empty'){shootOnce=false;w.lastShot=now;snd('empty');if(w.totalAmmo>0)startReload(w,true);return;}

  // Traps and mines are placed in front of the player instead of firing a ray.
  if(w.deployable){
    shootOnce=false;
    if(!placeDeployable(w.type))return;
    w.lastShot=now;if(!unlimitedAmmo)w.curAmmo--;
    w.model?.deployViewVisual?.();
    if(!unlimitedAmmo&&w.curAmmo<=0&&w.totalAmmo>0)startReload(w,true);
    updateHUD();return;
  }

  shootOnce=false;
  w.lastShot=now;if(!unlimitedAmmo)w.curAmmo--;
  const rocketShot=w.type==='bazooka';
  snd(rocketShot?'rocketLaunch':w.type);

  // Resolve this shot from the current aim, before visual recoil changes the camera.
  playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  const rc=_shootRay;rc.setFromCamera(_screenCenter,camera);
  // The rendered muzzle anchors tracers and the rocket. Aim is sampled above.
  const mpos=w.model?.getViewAnchor?.('muzzle',new THREE.Vector3())||
    new THREE.Vector3(0,-0.12,-0.88).applyMatrix4(camera.matrixWorld);
  const epos=w.model?.getViewAnchor?.('eject',new THREE.Vector3());
  if(!rocketShot){
    const visualDirection=w.model?.getMuzzleDirection?.(FX.flashDirection)||rc.ray.direction;
    FX.flash(mpos,false,w.type,visualDirection);
  }
  FX.shell(epos||mpos,w.type,Boolean(epos));
  if(w.model&&!rocketShot){
    if(!menu.prefs.reduced)w.model.position.z+=w.type==='shotgun'||w.type==='sniper'?0.055:0.025;
    w.model.kickViewVisual?.();
  }

  const recoilAmt=w.type==='bazooka'?0.035:w.type==='sniper'?0.02:w.type==='shotgun'?0.022:0.01;
  camera.rotation.x=Math.min(Math.PI/2-0.01,camera.rotation.x+recoilAmt);

  P.shotCount++;
  const damageState=rollShotDamage({
    baseDamage:w.dmg,dmgMult:P.dmgMult,
    berserker:P.berserker,hp:P.hp,maxHp:P.maxHp,
    deadlyShot:P.deadlyShot,shotCount:P.shotCount,
    critChance:P.critChance
  },Math.random);
  let dmg=damageState.damage;
  const isCrit=damageState.critical;
  if(damageState.deadly)showMsg(gameMessage('deadlyShot'),700);

  const spread=shotSpread(w.spread,P.aiming);
  const origin=rc.ray.origin.clone();
  const fire=(dir,dmgMult=1,visual=true)=>{
    const d=dir.clone();d.x+=(Math.random()-.5)*spread;d.y+=(Math.random()-.5)*spread;d.normalize();
    doHit(new THREE.Raycaster(origin.clone(),d),dmg*dmgMult,mpos,isCrit,{weaponType:w.type,visualTracer:visual});
  };

  if(w.type==='shotgun'){
    for(let i=0;i<8;i++)fire(rc.ray.direction.clone(),1,i<4);
  } else if(rocketShot){
    const d=rc.ray.direction.clone();d.x+=(Math.random()-.5)*spread;d.y+=(Math.random()-.5)*spread;d.normalize();
    launchRocket(new THREE.Raycaster(origin,d),mpos,dmg,isCrit,w.blastRadius,w.blastDmg,w.model);
    w.model?.kickViewVisual?.();
    if(unlimitedAmmo||w.curAmmo>0)w.rocketVisualReload=ROCKET_VISUAL_RELOAD;
  } else {
    fire(rc.ray.direction.clone());
    if(P.multiShot>0&&Math.random()<P.multiShot){
      for(let i=0;i<2;i++){const d2=rc.ray.direction.clone();d2.x+=(Math.random()-.5)*0.08;d2.y+=(Math.random()-.5)*0.08;d2.normalize();doHit(new THREE.Raycaster(origin.clone(),d2),dmg*0.5,mpos,false,{weaponType:w.type,visualTracer:true});}
    }
  }
  // The empty magazine starts reloading immediately after the final projectile is created.
  if(!unlimitedAmmo&&w.curAmmo<=0&&w.totalAmmo>0)startReload(w,true);
  updateHUD();
}

function userDataUp(object,key){
  let o=object;
  while(o){if(o.userData&&o.userData[key]!==undefined)return o.userData[key];o=o.parent;}
  return null;
}
function nearestPropHit(rc){
  if(!_propMeshes.length)return null;
  const hits=rc.intersectObjects(_propMeshes,false);
  for(const h of hits){
    const prop=userDataUp(h.object,'prop');
    if(prop&&!prop.exploded)return {hit:h,prop};
  }
  return null;
}
function damageProp(prop,amount,point,legacyImpact=true){
  if(!prop||prop.exploded)return;
  prop.hp-=amount;
  if(legacyImpact)prop.mesh.traverse(o=>{
    if(o.isMesh&&o.material&&o.material.emissive){
      o.material.emissive.setHex(0x551100);
      setTimeout(()=>{if(!prop.exploded&&o.material)o.material.emissive.setHex(0x000000);},70);
    }
  });
  if(legacyImpact)FX.impact(point||prop.position,false);
  if(prop.hp<=0)explodeBarrel(prop);
}
function explodeBarrel(prop){
  if(!prop||prop.exploded)return;
  prop.exploded=true;
  FX.surfaceImpact.forget(prop.mesh);
  const pos=prop.position.clone();
  _propMeshes=_propMeshes.filter(m=>m.userData.prop!==prop);
  shootableProps=shootableProps.filter(p=>p!==prop);
  scene.remove(prop.mesh);
  disposeObject3D(prop.mesh,true);
  FX.explosion(pos);
  snd('bazooka');
  addFeed(gameMessage('barrelExploded'));
  boars.forEach(b=>{
    if(b.dead||b.dying||b.removed)return;
    const d=Math.sqrt(supportDistanceSq(b.mesh.position,pos,relativeHeight(b.mesh.position),pos.y));
    if(d<8)b.takeDmg(460*(1-d/8),pos,{weaponType:'barrel'});
  });
  const pd=Math.sqrt(supportDistanceSq(playerObj.position,pos,relativeHeight(playerObj.position),pos.y));
  if(pd<7)playerTakeDmg(Math.max(5,58*(1-pd/7)),pos);
}
function traceShot(rc,range,solidObstacles=false,surfaceImpact=false){
  const obstacle=firstObstacleHit(rc.ray,range,surfaceImpact);
  const propHit=nearestPropHit(rc);

  let liveHit=null;
  if(_boarMeshes.length){
    // Keep fast moving enemies and their dedicated hitboxes on the current frame.
    for(const b of boars)if(!b.dead&&!b.removed)b.mesh.updateMatrixWorld(true);
    const hits=rc.intersectObjects(_boarMeshes,false);
    for(const h of hits){
      let boar=h.object.userData.boar;
      if(!boar){let o=h.object;while(o&&!boar){boar=o.userData.boar;o=o.parent;}}
      if(boar&&!boar.dead&&!boar.dying&&!boar.removed){liveHit={hit:h,boar};break;}
    }
  }

  const first=selectHitCandidate({
    obstacleDistance:obstacle?.distance,
    obstacleKind:obstacle?.kind,
    propDistance:propHit?.hit?.distance,
    boarDistance:(solidObstacles||obstacle?.shopSolid)&&obstacle&&obstacle.distance<=liveHit?.hit.distance
      ?null:liveHit?.hit.distance,
    range
  });
  return {first,obstacle,propHit,liveHit};
}

function doHit(rc,dmg,startPos,crit,opts={}){
  const range=opts.range||130;
  const result=traceShot(rc,range,false,FX.bulletBlood.supports(opts.weaponType));
  if(FX.bulletBlood.supports(opts.weaponType)){
    const stop=Math.min(result.first.distance,result.obstacle?.distance??range);
    const contact=FX.bulletBlood.hitCorpse(boars,rc.ray,stop);
    if(contact){
      if(opts.visualTracer!==false)FX.tracer(startPos,contact.point,opts.weaponType);
      const light=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
      FX.bulletBlood.emit(contact.boar,contact,rc.ray,opts.weaponType,P.shotCount,light,true);
      return;
    }
  }
  resolveShot(result,rc.ray,dmg,startPos,crit,opts);
}

function resolveShot(result,ray,dmg,startPos,crit,opts){
  const {first,obstacle,propHit,liveHit}=result;
  const hasBlast=Boolean(opts.explosionRadius&&opts.explosionDmg);
  const bullet=FX.bulletBlood.supports(opts.weaponType);
  const reduced=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
  if(first.type==='obstacle'){
    const point=obstacle.point;
    const contact=bullet&&(obstacle.groundContact?{hit:obstacle.groundContact,kind:'ground'}:
      FX.surfaceImpact.find(ray,obstacle.receiver,obstacle.distance,opts.range||130));
    if(opts.visualTracer!==false)FX.tracer(startPos,contact?.hit.point||point,opts.weaponType);
    if(bullet){
      FX.surfaceImpact.emit(contact,ray.direction,camera,{reduced,
        wet:environment.weather()?.wetnessAmount()>.40,owner:obstacle.receiver?.moving?obstacle.receiver.group:null});
    }else FX.impact(point,false);
    if(hasBlast)explode(point,opts.explosionRadius,opts.explosionDmg*0.8,opts.weaponType);
    return;
  }
  if(first.type==='prop'){
    const {hit,prop}=propHit;
    if(opts.visualTracer!==false)FX.tracer(startPos,hit.point,opts.weaponType);
    if(bullet)FX.surfaceImpact.emit({hit},ray.direction,camera,{reduced,owner:prop.mesh});
    damageProp(prop,dmg,hit.point,!bullet);
    if(hasBlast)explode(hit.point,opts.explosionRadius,opts.explosionDmg*0.75,opts.weaponType);
    return;
  }
  if(first.type==='boar'){
    const {hit:h,boar}=liveHit;
    const headshot=userDataUp(h.object,'hitZone')==='head'&&!hasBlast;
    const dealt=dmg*(headshot?1.8:1);
    const rocketDirection=hasBlast&&opts.weaponType==='bazooka'?ray.direction.clone():null;
    if(opts.visualTracer!==false)FX.tracer(startPos,h.point,opts.weaponType);
    boar.takeDmg(dealt,h.point,{headshot,weaponType:opts.weaponType||'unknown',rocketDirection},{hit:h,ray});
    if(headshot&&lastHeadshotShot!==P.shotCount){
      lastHeadshotShot=P.shotCount;
      P.headshots++;
      updateContract('headshot');
      addFeed(gameMessage('headshotFeed'));
    }
    if(headshot&&crit)showMsg(gameMessage('criticalHeadshot'),650);
    else if(headshot)showMsg(gameMessage('headshot'),520);
    else if(crit)showMsg(gameMessage('critical'),500);
    if(hasBlast)explode(h.point,opts.explosionRadius,opts.explosionDmg,opts.weaponType,boar,rocketDirection);
    else if(P.explosive)explode(h.point);
    return;
  }

  if(opts.visualTracer!==false)FX.tracer(startPos,ray.at(first.distance,new THREE.Vector3()),opts.weaponType);
}

function launchRocket(aim,muzzle,damage,critical,radius,blastDamage,model){
  const {first}=traceShot(aim,ROCKET_RANGE,true);
  const target=aim.ray.at(first.distance,new THREE.Vector3());
  // Use the distant viewing direction for contacts closer than the view model.
  const spaceForMuzzle=first.distance>=2.2;
  const poseTarget=spaceForMuzzle?target:aim.ray.at(4,new THREE.Vector3());
  muzzle=model?.alignRocketShot?.(poseTarget)||muzzle;
  // The lowered art can put the muzzle behind an obstacle beside the center ray.
  const offset=muzzle.clone().sub(aim.ray.origin);
  const muzzleDistance=offset.length();
  let start=aim.ray.origin;
  if(spaceForMuzzle&&muzzleDistance>0&&offset.dot(aim.ray.direction)<first.distance){
    const muzzleRay=new THREE.Raycaster(start,offset.divideScalar(muzzleDistance),0,muzzleDistance);
    if(traceShot(muzzleRay,muzzleDistance,true).first.type==='none')start=muzzle;
  }
  const direction=target.clone().sub(start).normalize();
  if(direction.lengthSq()===0)direction.copy(aim.ray.direction);
  const mesh=FX.rocketModels.find(model=>!model.visible);
  const plume=mesh?.getObjectByName('plume');
  if(mesh){
    mesh.position.copy(start);mesh.lookAt(target);mesh.visible=true;
    plume.scale.set(1,1,.22);
  }
  if(start===muzzle){
    FX.flash(start,true);
    if(!menu.prefs.reduced)FX.smoke(start.clone().addScaledVector(direction,.19),false,.55,.67,.67);
  }
  rockets.push({position:start.clone(),direction,mesh,plume,remaining:ROCKET_RANGE,smokeIn:.64,
    damage,critical,options:{weaponType:'bazooka',visualTracer:false,explosionRadius:radius,explosionDmg:blastDamage}});
}

function advanceRockets(dt){
  for(let i=rockets.length-1;i>=0;i--){
    const rocket=rockets[i];
    const step=Math.min(rocket.remaining,ROCKET_SPEED*dt);
    if(step<=0)continue;
    rocketRay.set(rocket.position,rocket.direction);
    rocketRay.far=step;
    const hit=traceShot(rocketRay,step,true);
    const distance=hit.first.distance;
    const lightFX=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
    const spacing=lightFX?2.8:1.65;
    for(;rocket.smokeIn<distance;rocket.smokeIn+=spacing){
      const point=rocketRay.ray.at(rocket.smokeIn,new THREE.Vector3());
      const travel=ROCKET_RANGE-rocket.remaining+rocket.smokeIn;
      FX.smoke(point,false,travel*2.39,.52+Math.min(1,travel/28)*.52,lightFX?.71:.85);
    }
    rocket.smokeIn-=distance;
    rocket.position.addScaledVector(rocket.direction,distance);
    rocket.remaining-=distance;
    if(hit.first.type==='none'&&rocket.remaining>0){
      rocket.mesh?.position.copy(rocket.position);
      if(rocket.plume)rocket.plume.scale.z=Math.min(1,.22+(ROCKET_RANGE-rocket.remaining)*.35);
      continue;
    }
    if(rocket.mesh)rocket.mesh.visible=false;
    rockets.splice(i,1);
    if(hit.first.type==='none')continue;
    resolveShot(hit,rocketRay.ray,rocket.damage,rocket.position,rocket.critical,rocket.options);
    const ground=hit.first.type==='obstacle'&&hit.obstacle?.kind==='ground';
    const puff=rocket.position.clone();
    puff.y+=.23;
    if(!menu.prefs.reduced)FX.rocketBurst(puff);
    const count=lightFX?3:6;
    for(let j=0;j<count;j++){
      const angle=j*Math.PI*2/count;
      FX.smoke(puff,ground,angle,ground?1.14:1.34,.83);
    }
    snd('rocketImpact',.30+.70*(rocket.remaining/ROCKET_RANGE));
    if(gameOver||gamePaused)break;
  }
}

function explode(pos,radius=2.5,baseDmg=80,weaponType='explosive',directTarget=null,rocketDirection=null){
  boars.forEach(b=>{
    if(!b.dead&&!b.dying&&!b.removed){
      const d=b.mesh.position.distanceTo(pos);
      if(d<radius)b.takeDmg(blastFalloff(baseDmg,d,radius)*P.dmgMult,pos,
        {weaponType,rocketDirection:b===directTarget?rocketDirection:null});
    }
  });
  FX.explosion(pos,Boolean(rocketDirection));
}

// ===== RELOAD =====
function updateReloadBar(w){
  if(!DOM.reloadWrap||!DOM.reloadFill)return;
  const visible=Boolean(w?.reloading),pct=visible?reloadProgress(w):0;
  if(HUD_LAST.reloadVisible!==visible){DOM.reloadWrap.style.display=visible?'flex':'none';HUD_LAST.reloadVisible=visible;}
  if(HUD_LAST.reloadPct!==pct){DOM.reloadFill.style.transition='none';DOM.reloadFill.style.width=pct+'%';HUD_LAST.reloadPct=pct;}
}
function updateReloads(dt){
  let changed=false;
  P.weapons.forEach(w=>{
    const state=stepReloadFrame(w,dt);
    if(state.completed){
      changed=true;
      if(w===P.weapons[P.curWeapon]){
        if(w.type==='bazooka')snd('rocketReady');
        else if(w.type==='smg')snd('smgSeat');
      }
    }
    if(w.rocketVisualReload>0){
      w.rocketVisualReload=Math.max(0,w.rocketVisualReload-dt);
      if(w.rocketVisualReload===0&&w===P.weapons[P.curWeapon]&&(unlimitedArsenalActive||w.curAmmo>0))
        snd('rocketReady');
    }
  });
  const cur=P.weapons[P.curWeapon];
  updateReloadBar(cur);
  if(changed)updateHUD();
}
function startReload(w,automatic=false){
  if(unlimitedArsenalActive||!beginReloadState(w,P.reloadMult))return false;
  if(w.rocketVisualReload)w.rocketVisualReload=0;
  if(automatic&&w===P.weapons[P.curWeapon])addFeed(gameMessage('autoReload'),900);
  updateReloadBar(P.weapons[P.curWeapon]);updateHUD();return true;
}
function reload(){stowGps(true);startReload(P.weapons[P.curWeapon],false);}

// ===== TRAPS AND MINES =====
function countDeployables(type){let count=0;for(const d of deployables)if(d.type===type&&!d.removed)count++;return count;}
function buildDeployableMesh(type){
  const g=new THREE.Group();
  if(type==='trap'){
    const metal=new THREE.MeshStandardMaterial({color:0x6c5843,metalness:.72,roughness:.38});
    const base=new THREE.Mesh(new THREE.CylinderGeometry(.42,.46,.08,16),metal);base.position.y=.06;g.add(base);
    [-1,1].forEach(side=>{
      const jaw=new THREE.Mesh(new THREE.TorusGeometry(.38,.055,7,18,Math.PI),metal);
      jaw.rotation.x=Math.PI/2;jaw.rotation.z=side>0?0:Math.PI;jaw.position.set(side*.17,.15,0);g.add(jaw);
      for(let i=0;i<5;i++){const tooth=new THREE.Mesh(new THREE.ConeGeometry(.035,.16,5),metal);tooth.position.set(side*(.05+i*.065),.22,-.22+Math.abs(2-i)*.035);tooth.rotation.z=side>0?-.28:.28;g.add(tooth);}
    });
    const plate=new THREE.Mesh(new THREE.CylinderGeometry(.17,.2,.035,14),new THREE.MeshStandardMaterial({color:0x8b6a3d,metalness:.55,roughness:.45}));plate.position.y=.13;g.add(plate);
  }else{
    const body=new THREE.Mesh(new THREE.CylinderGeometry(.42,.5,.18,16),new THREE.MeshStandardMaterial({color:0x39453a,metalness:.68,roughness:.42}));body.position.y=.1;g.add(body);
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(.16,.24,.11,12),new THREE.MeshStandardMaterial({color:0x596257,metalness:.72,roughness:.34}));cap.position.y=.24;g.add(cap);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(.045,8,6),new THREE.MeshBasicMaterial({color:0xff2a1a}));lamp.position.set(0,.33,0);lamp.userData.indicator=true;g.add(lamp);
    for(let i=0;i<8;i++){const a=i/8*Math.PI*2;const spike=new THREE.Mesh(new THREE.ConeGeometry(.035,.24,5),new THREE.MeshStandardMaterial({color:0x4d554d,metalness:.7,roughness:.38}));spike.position.set(Math.cos(a)*.45,.1,Math.sin(a)*.45);spike.rotation.z=Math.PI/2;spike.rotation.y=-a;g.add(spike);}
  }
  return g;
}
function removeDeployable(d){
  if(!d||d.removed)return;d.removed=true;
  if(d.caughtBoar){if(d.caughtBoar.trappedBy===d)d.caughtBoar.trappedBy=null;d.caughtBoar=null;}
  scene.remove(d.mesh);disposeObject3D(d.mesh,true);deployables=deployables.filter(x=>x!==d);updateHUD();
}
function placeDeployable(type){
  const max=deployableLimit(type,CFG);
  if(countDeployables(type)>=max){showMsg(gameMessage(type==='trap'?'trapLimit':'mineLimit'),1500);return false;}
  const forward=new THREE.Vector3();camera.getWorldDirection(forward);forward.y=0;if(forward.lengthSq()<.01)forward.set(0,0,-1);forward.normalize();
  const pos=playerObj.position.clone().addScaledVector(forward,2.35);pos.y=environment.groundHeight(pos.x,pos.z)+.02;
  if(shopFootprint(pos.x,pos.z)||isBlocked(pos,.45)||deployables.some(d=>!d.removed&&horizontalDistanceSq(d.mesh.position,pos)<2.25)){showMsg(gameMessage('deployBlocked'),1300);return false;}
  const mesh=buildDeployableMesh(type);mesh.position.copy(pos);mesh.rotation.y=playerObj.rotation.y;scene.add(mesh);
  const d={type,mesh,age:0,armTime:type==='mine'?1.05:.4,removed:false,triggered:false};deployables.push(d);
  snd('pickup');addFeed(gameMessage(type==='trap'?'trapPlaced':'minePlaced'));updateHUD();return true;
}
function triggerDeployable(d,boar){
  if(!d||d.triggered||d.removed||!boar||boar.dead||boar.removed||(d.type==='trap'&&boar.trappedBy))return;d.triggered=true;
  if(d.type==='trap'){
    d.caughtBoar=boar;boar.trappedBy=d;boar.state=BS.IDLE;boar.chargeT=0;
    // A sprung trap remains occupied until the captured animal dies.
    for(const jaw of d.mesh.children){if(jaw.geometry?.type==='TorusGeometry'){jaw.rotation.x=Math.PI*.22;jaw.position.y=.23;}}
    snd('pickup');addFeed(gameMessage(boar.isBoss?'bossTrapped':'boarTrapped'));updateHUD();
  }else{
    const pos=d.mesh.position.clone();removeDeployable(d);FX.explosion(pos,true);snd('bazooka');
    const dust=pos.clone();
    dust.y+=.16;
    const count=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced?3:6;
    for(let i=0;i<count;i++)FX.smoke(dust,true,i*Math.PI*2/count,1.5);
    boars.forEach(b=>{if(b.dead||b.dying||b.removed)return;const dist=Math.sqrt(supportDistanceSq(b.mesh.position,pos,relativeHeight(b.mesh.position),.02));if(dist<WDEFS.mine.blastRadius)b.takeDmg(blastFalloff(WDEFS.mine.dmg,dist,WDEFS.mine.blastRadius)*P.dmgMult,pos,{weaponType:'mine'});});
    addFeed(gameMessage('mineTriggered'));
  }
}
function updateDeployables(dt){
  for(let i=deployables.length-1;i>=0;i--){
    const d=deployables[i];if(d.removed)continue;
    if(d.caughtBoar&&!d.caughtBoar.dead&&!d.caughtBoar.removed)continue;
    const state=advanceDeployableState(d,dt,CFG.deployableLifetime);
    d.age=state.age;
    if(d.type==='mine'){
      const lamp=d.mesh.children.find(c=>c.userData.indicator);
      if(lamp)lamp.visible=d.age<d.armTime?Math.floor(d.age*8)%2===0:true;
    }
    if(state.expired){removeDeployable(d);continue;}
    if(!state.armed)continue;
    const distances=[];
    for(let bi=0;bi<boars.length;bi++){
      const b=boars[bi];
      if(b.dead||b.dying||b.removed||(d.type==='trap'&&b.trappedBy))continue;
      distances.push({index:bi,distanceSq:supportDistanceSq(b.mesh.position,d.mesh.position,relativeHeight(b.mesh.position),.02)});
    }
    const target=selectDeployableTarget(distances,state.radius);
    if(target.targetIndex>=0)triggerDeployable(d,boars[target.targetIndex]);
  }
}

// ===== PLAYER =====
// ===== TREE SPATIAL GRID =====
const _CELL=10;
const TREE_MOVEMENT_RADIUS=1.6;
const _treeGrid=new Map();
const _treeColliders=[];
function _regTree(x,z,mesh,index){
  const k=(Math.floor(x/_CELL)+1000)*2001+(Math.floor(z/_CELL)+1000);
  let a=_treeGrid.get(k); if(!a){a=[];_treeGrid.set(k,a);} a.push(x,z);
  const transform=new THREE.Matrix4();mesh.getMatrixAt(index,transform);
  transform.elements[13]+=environment.groundHeight(x,z);
  _treeColliders.push({x,z,r:0.62,h:8,impact:{mesh,transform,kind:'bark'}});
}
function isBlocked(pos,extraRadius=0){
  const px=pos.x,pz=pos.z;
  const cx=Math.floor(px/_CELL),cz=Math.floor(pz/_CELL);
  const treeR=TREE_MOVEMENT_RADIUS+extraRadius;
  for(let dx=-1;dx<=1;dx++){for(let dz=-1;dz<=1;dz++){
    const a=_treeGrid.get((cx+dx+1000)*2001+(cz+dz+1000));
    if(a){for(let i=0;i<a.length;i+=2){const ddx=px-a[i],ddz=pz-a[i+1];if(ddx*ddx+ddz*ddz<treeR*treeR)return true;}}
  }}
  for(const s of structureBoxes){const dx=px-s.x,dz=pz-s.z;const r=s.r+extraRadius;if(dx*dx+dz*dz<r*r)return true;}
  const shopPad=extraRadius>0?shopAnimalPad(extraRadius):.25;
  for(const wall of shopWalls){if(wall.walk&&insideWall(px,pz,wall.box,shopPad))return true;}
  for(const s of shops){
    if(extraRadius>=BOSS_SOLID_EXTRA&&insideWall(px,pz,s.animalBarrier,shopPad))return true;
    const [x,z]=doorLocal(s,px,pz);if(insideWall(x,z,_doorLocalBox,shopPad))return true;
  }
  return false;
}
function findSafeSpawn(center,minDist,maxDist,attempts=24,extraRadius=0.8){
  const lim=CFG.worldSize/2-6;
  const minSq=Math.max(0,minDist-1e-8)**2,maxSq=(maxDist+1e-8)**2;
  const p=new THREE.Vector3();
  function candidate(angle,dist){
    p.set(
      Math.max(-lim,Math.min(lim,center.x+Math.cos(angle)*dist)),0,
      Math.max(-lim,Math.min(lim,center.z+Math.sin(angle)*dist))
    );
    // Clamping at the map edge can collapse the intended spawn ring.
    const d2=horizontalDistanceSq(center,p);
    if(d2<minSq||d2>maxSq||isBlocked(p,extraRadius)||shops.some(s=>Math.abs(p.x-s.x)<6&&Math.abs(p.z-s.z)<8))return false;
    return !boars.some(b=>!b.dead&&!b.removed&&horizontalDistanceSq(b.mesh.position,p)<36);
  }
  for(let i=0;i<attempts;i++){
    const angle=Math.random()*Math.PI*2;
    const dist=minDist+Math.random()*(maxDist-minDist);
    if(candidate(angle,dist))return p;
  }
  // Keep the search finite and validate every fallback against the same
  // clearance, spawn ring and occupancy contract. No extra RNG consumption.
  for(const dist of [minDist,(minDist+maxDist)*0.5,maxDist]){
    for(let i=0;i<32;i++){
      if(candidate(i*Math.PI/16,dist))return p;
    }
  }
  return null;
}
function firstObstacleHit(ray,maxDist,visual=false){
  let best=maxDist+1,bestKind='none',shopSolid=false,receiver=null;
  for(const c of _treeColliders){
    const t=rayCircleDistanceXZ(ray,c,c.r,maxDist,c.h);
    if(t!==null&&t<best){best=t;bestKind='tree';receiver=c.impact;}
  }
  for(const s of structureBoxes){
    const t=rayCircleDistanceXZ(ray,s,s.r,maxDist,s.h||5);
    if(t!==null&&t<best){best=t;bestKind='structure';receiver=s.impact;}
  }
  for(const wall of shopWalls){
    const hit=ray.intersectBox(wall.box,_shopRayHit);
    if(hit){const t=hit.distanceTo(ray.origin);if(t<best){best=t;bestKind='structure';shopSolid=true;receiver=wall.impact;}}
  }
  for(const s of shops){
    const [x,z]=doorLocal(s,ray.origin.x,ray.origin.z),[dx,dz]=doorVector(s.door.angle,ray.direction.x,ray.direction.z);
    const localRay=new THREE.Ray(new THREE.Vector3(x,ray.origin.y-s.base,z),new THREE.Vector3(dx,ray.direction.y,dz));
    const hit=localRay.intersectBox(_doorLocalBox,_shopRayHit);
    if(hit){const t=hit.distanceTo(localRay.origin);if(t<best){best=t;bestKind='structure';shopSolid=true;receiver=visual?{group:s.door.pivot,moving:true}:null;}}
  }
  const ground=environment.groundHitDistance(ray,Math.min(best,maxDist),visual);
  const groundT=visual?ground?.distance??null:ground;
  if(groundT!==null&&groundT<best){best=groundT;bestKind='ground';shopSolid=false;receiver=null;}
  if(best>maxDist)return null;
  return {distance:best,kind:bestKind,shopSolid,point:ray.origin.clone().addScaledVector(ray.direction,best),
    receiver,groundContact:visual&&bestKind==='ground'?ground:null};
}
function disposeObject3D(root,disposeGeometry=false){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(obj=>{
    if(obj.isSkinnedMesh&&obj.skeleton){
      if(obj.skeleton.dispose)obj.skeleton.dispose();else obj.skeleton.boneTexture?.dispose();
    }
    if(disposeGeometry&&obj.isMesh&&obj.geometry&&!obj.geometry.userData.forestSharedBoar&&!obj.geometry.userData.forestSharedWeapon)geometries.add(obj.geometry);
    const mats=obj.material?(Array.isArray(obj.material)?obj.material:[obj.material]):[];
    mats.forEach(m=>{if(m.userData.forestSharedWeapon)return;materials.add(m);if(m.map&&!m.map.forestSharedSurface)textures.add(m.map);});
  });
  textures.forEach(t=>t.dispose&&t.dispose());
  materials.forEach(m=>m.dispose&&m.dispose());
  geometries.forEach(g=>g.dispose&&g.dispose());
}
// Earliest penetrating circle contact for a horizontal segment. Tangency
// is legal; an existing overlap may recover, but must never deepen.
function solidCircleStop(x,z,dx,dz,a,skin,cx,cz,r,stop){
  const ox=x-cx,oz=z-cz;
  const c=ox*ox+oz*oz-r*r,b=ox*dx+oz*dz;
  if(c<=0)return b<0?0:stop;
  if(b>=0)return stop;
  const disc=b*b-a*c;
  if(disc<=0)return stop;
  const t=c/(-b+Math.sqrt(disc));
  return t<stop?Math.max(0,t-skin):stop;
}
const _shopRayHit=new THREE.Vector3();
function insideWall(x,z,box,pad){
  return x>box.min.x-pad&&x<box.max.x+pad&&z>box.min.z-pad&&z<box.max.z+pad;
}
function shopWallStop(x,z,dx,dz,box,pad,skin,stop){
  const minX=box.min.x-pad,maxX=box.max.x+pad,minZ=box.min.z-pad,maxZ=box.max.z+pad;
  if(insideWall(x,z,box,pad)){
    const distances=[x-minX,maxX-x,z-minZ,maxZ-z];
    const nearest=Math.min(...distances);
    return distances.some((d,i)=>d<=nearest+1e-8&&[-dx,dx,-dz,dz][i]>0)?stop:0;
  }
  let enter=0,exit=stop;
  for(const [p,d,min,max] of [[x,dx,minX,maxX],[z,dz,minZ,maxZ]]){
    if(Math.abs(d)<1e-12){if(p<=min||p>=max)return stop;continue;}
    const a=(min-p)/d,b=(max-p)/d;
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
    if(exit<=enter)return stop;
  }
  return enter<stop?Math.max(0,enter-skin):stop;
}
// Shared horizontal movement contract. The tree grid bounds the swept
// region; structure proxies retain their registered radii. No scene scans.
function solidSweepFraction(x,z,dx,dz,extra=0){
  const a=dx*dx+dz*dz;
  if(a===0)return 1;
  const lim=CFG.worldSize/2-2;
  let stop=1;
  if(dx>0)stop=Math.min(stop,(lim-x)/dx);
  else if(dx<0)stop=Math.min(stop,(-lim-x)/dx);
  if(dz>0)stop=Math.min(stop,(lim-z)/dz);
  else if(dz<0)stop=Math.min(stop,(-lim-z)/dz);
  stop=Math.max(0,stop);
  if(stop===0)return 0;
  const endX=x+dx*stop,endZ=z+dz*stop;
  const skin=1e-4/Math.sqrt(a);
  const treeR=TREE_MOVEMENT_RADIUS+extra;
  const minCX=Math.floor((Math.min(x,endX)-treeR)/_CELL);
  const maxCX=Math.floor((Math.max(x,endX)+treeR)/_CELL);
  const minCZ=Math.floor((Math.min(z,endZ)-treeR)/_CELL);
  const maxCZ=Math.floor((Math.max(z,endZ)+treeR)/_CELL);
  for(let cx=minCX;cx<=maxCX;cx++)for(let cz=minCZ;cz<=maxCZ;cz++){
    const trees=_treeGrid.get((cx+1000)*2001+(cz+1000));
    if(trees)for(let i=0;i<trees.length;i+=2){
      stop=solidCircleStop(x,z,dx,dz,a,skin,trees[i],trees[i+1],treeR,stop);
      if(stop===0)return 0;
    }
  }
  for(const s of structureBoxes){
    stop=solidCircleStop(x,z,dx,dz,a,skin,s.x,s.z,s.r+extra,stop);
    if(stop===0)return 0;
  }
  const shopPad=extra>0?shopAnimalPad(extra):.25;
  for(const wall of shopWalls){
    if(!wall.walk)continue;
    stop=shopWallStop(x,z,dx,dz,wall.box,shopPad,skin,stop);
    if(stop===0)return 0;
  }
  for(const s of shops){
    // Only the oversized boss retains the full-building exclusion.
    if(extra>=BOSS_SOLID_EXTRA)stop=shopWallStop(x,z,dx,dz,s.animalBarrier,shopPad,skin,stop);
    const [lx,lz]=doorLocal(s,x,z),[ldx,ldz]=doorVector(s.door.angle,dx,dz);
    stop=shopWallStop(lx,lz,ldx,ldz,_doorLocalBox,shopPad,skin,stop);
    if(stop===0)return 0;
  }
  return stop;
}
function clipPlayerKnockback(from,to){
  const x=from.x,z=from.z,dx=to.x-x,dz=to.z-z;
  if(dx*dx+dz*dz<1e-12)return; // Preserve the knockback dead zone.
  const stop=Math.min(solidSweepFraction(x,z,dx,dz),playerActorSweepFraction(from,dx,dz));
  to.x=x+dx*stop;to.z=z+dz*stop;
}
function playerKnockback(fromPos,power=3.5,up=7.5){
  if(!playerObj||gameOver)return;
  _knockDir.subVectors(playerObj.position,fromPos);
  _knockDir.y=0;
  if(_knockDir.lengthSq()<0.0001){
    camera.getWorldDirection(_knockDir);
    _knockDir.y=0;
    _knockDir.multiplyScalar(-1);
  }
  if(_knockDir.lengthSq()>0.0001)_knockDir.normalize();
  const np=playerObj.position.clone().addScaledVector(_knockDir,power);
  clipPlayerKnockback(playerObj.position,np);
  playerObj.position.x=np.x;
  playerObj.position.z=np.z;
  const floor=playerFloorHeight(playerObj.position.x,playerObj.position.z);
  playerObj.position.y=P.onGround?floor:Math.max(floor,playerObj.position.y);
  P.descentActor=null;P.vel.y=Math.max(P.vel.y,up);
  P.onGround=false;
}
function showDamageDirection(fromPos){
  if(!fromPos||!DOM.damageArrow)return;
  const forward=new THREE.Vector3();camera.getWorldDirection(forward);forward.y=0;forward.normalize();
  const toSource=new THREE.Vector3().subVectors(fromPos,playerObj.position);toSource.y=0;
  if(toSource.lengthSq()<0.001)return;
  toSource.normalize();
  const cross=forward.x*toSource.z-forward.z*toSource.x;
  const dot=forward.dot(toSource);
  const angle=Math.atan2(cross,dot)*180/Math.PI;
  DOM.damageArrow.style.transform=`rotate(${angle}deg)`;
  DOM.damageArrow.classList.add('show');
  clearTimeout(DOM.damageArrow._timer);
  DOM.damageArrow._timer=setTimeout(()=>DOM.damageArrow.classList.remove('show'),420);
}
function playerTakeDmg(amt,fromPos=null,animal=false){
  if(animal&&fromPos&&shopBlocksAttack(fromPos,playerObj.position))return;
  if(gameOver||deathCinematic||menu.prefs.invulnerable)return;
  // Небольшое окно защиты не даёт нескольким врагам снять всё здоровье в один кадр.
  if(P.damageGrace>0)return;
  P.damageGrace=0.18;
  if(fromPos)P.lastDamageSource=fromPos.clone?fromPos.clone():new THREE.Vector3(fromPos.x||0,fromPos.y||0,fromPos.z||0);
  showDamageDirection(fromPos);
  if(P.armor>0)amt=Math.round(amt*(1-P.armor));
  amt=Math.max(1,Number.isFinite(amt)?amt:1);
  P.hp=Math.max(0,P.hp-amt);
  snd('hit');
  const vig=document.getElementById('dmg-vfx');
  vig.style.opacity=1; setTimeout(()=>{vig.style.opacity=0;},200);
  if(P.hp<=0){
    if(P.lastStand&&!P.lastStandUsed){P.lastStandUsed=true;P.hp=Math.round(P.maxHp*0.4);P.damageGrace=1.15;showMsg(gameMessage('secondChance'),3000);updateHUD();return;}
    playerDie(fromPos||P.lastDamageSource);
  }
  updateHUD();
}
function finishDeathScreen(){
  document.getElementById('hud').style.display='none';
  document.getElementById('death-screen').style.display='flex';
  document.getElementById('final-score').textContent=P.score;
  document.getElementById('final-kills').textContent=P.kills;
  document.getElementById('final-level').textContent=P.level;
  document.getElementById('final-headshots').textContent=P.headshots;
  document.getElementById('final-combo').textContent=P.maxCombo;
  const record=menu.saveRun({score:P.score,kills:P.kills,level:P.level,headshots:P.headshots,maxCombo:P.maxCombo,seconds:Math.floor(runSeconds),contracts:runContracts,difficulty:SETTINGS.difficulty,date:new Date().toISOString()});
  document.getElementById('final-new-record').hidden=!record.newRecord;
  document.getElementById('final-time').textContent=menu.duration(runSeconds);
  document.getElementById('final-contracts').textContent=runContracts;
  const best=saveBestScore(P.score,P.kills,P.level);
  document.getElementById('final-record').textContent=`Рекорд: ${best.score} очков · ${best.kills} убийств · ур. ${best.level}`;
  updateCursorState();menu.focus('new-hunt-btn');
}
function playerDie(fromPos=null){
  if(gameOver||deathCinematic)return;
  gameOver=true;bossSpawnPending=false;bossSpawnAt=0;menu.close();clearTimeout(lockTimer);lockPending=false;
  ++upgradeCountdownToken;upgradeChoiceArmed=false;
  resetCombatInput();
  if(document.pointerLockElement)document.exitPointerLock();
  document.getElementById('pause-screen').style.display='none';
  document.getElementById('upgrade-screen').style.display='none';
  document.getElementById('death-screen').style.display='none';
  document.getElementById('hud').style.display='block';
  P.weapons.forEach(w=>{if(w.model)w.model.visible=false;});

  playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  scene.attach(camera);
  const start=camera.position.clone();
  const focus=playerObj.position.clone().add(new THREE.Vector3(0,-0.58,0));
  const attacker=fromPos&&Number.isFinite(fromPos.x)?new THREE.Vector3(fromPos.x,fromPos.y||0,fromPos.z):focus.clone().add(new THREE.Vector3(4,0,4));
  const toward=new THREE.Vector3().subVectors(attacker,focus);toward.y=0;
  if(toward.lengthSq()<0.01)toward.set(1,0,1);toward.normalize();
  const side=new THREE.Vector3(-toward.z,0,toward.x);
  const end=focus.clone().addScaledVector(side,5.4).addScaledVector(toward,-2.4);end.y=focus.y+3.3;
  deathCinematic={elapsed:0,duration:menu.prefs.reduced?.05:2.35,start,end,focus,attacker};
  showMsg(gameMessage('fatalHit'),1450);
  updateCursorState();
}
function updateDeathCinematic(dt){
  if(!deathCinematic)return;
  const d=deathCinematic;
  d.elapsed+=Math.min(dt,0.05);
  const t=Math.min(1,d.elapsed/d.duration);
  const eased=1-Math.pow(1-t,3);
  camera.position.lerpVectors(d.start,d.end,eased);
  const look=d.focus.clone().lerp(d.attacker,Math.min(.22,eased*.22));
  look.y=d.focus.y-.22;
  camera.lookAt(look);
  if(t>=1){deathCinematic=null;finishDeathScreen();}
}
function switchWeapon(idx){
  if(idx<0||idx>=P.weapons.length||idx===P.curWeapon)return;
  stowGps(true);
  P.weapons[P.curWeapon].model.visible=false;
  P.curWeapon=idx;
  const w=P.weapons[idx];
  w.model.visible=true;
  setAimState(aimHeld);
  // Use the active game frame only, so equip freezes in a stable pause.
  const target=w.model.userData.readyPos||(w.model.userData.readyPos=new THREE.Vector3(0.25,-0.3,-0.5));
  if(menu.prefs.reduced||w.model.userData.viewmodel)w.model.position.copy(target);
  else w.model.position.set(0.5,-0.58,-0.55);
  w.model.equipViewVisual?.();
  updateHUD();
}
function updatePlayer(dt){
  if(!gameStarted||gamePaused||gameOver)return;
  if(P.damageGrace>0)P.damageGrace=Math.max(0,P.damageGrace-dt);
  const isRun=actionActive('run');
  let spd=P.aiming?(CFG.walkSpeed+P.spdBonus)*0.33:(isRun?CFG.runSpeed+P.spdBonus:CFG.walkSpeed+P.spdBonus);
  if(P.adrenaline&&P.hp<P.maxHp*0.3)spd*=1.5;

  const dir=new THREE.Vector3(); camera.getWorldDirection(dir); dir.y=0; if(dir.length()>0)dir.normalize();
  const right=new THREE.Vector3().crossVectors(dir,new THREE.Vector3(0,1,0)).normalize();
  const move=new THREE.Vector3();
  if(actionActive('up'))move.add(dir);
  if(actionActive('down'))move.sub(dir);
  if(actionActive('left'))move.sub(right);
  if(actionActive('right'))move.add(right);
  if(move.length()>0){
    move.normalize();
    const p=playerObj.position,dx=move.x*spd*dt,dz=move.z*spd*dt;
    // The actual shortened segment must satisfy both the established world
    // solids and alive-actor footprint, not just its requested endpoint.
    const stop=Math.min(solidSweepFraction(p.x,p.z,dx,dz),playerActorSweepFraction(p,dx,dz));
    p.x+=dx*stop;p.z+=dz*stop;
    if(P.onGround){P.stepTimer+=dt;if(P.stepTimer>(isRun?0.26:0.46)){P.stepTimer=0;snd('step');}}
  }
  const lim=CFG.worldSize/2-2;
  playerObj.position.x=Math.max(-lim,Math.min(lim,playerObj.position.x));
  playerObj.position.z=Math.max(-lim,Math.min(lim,playerObj.position.z));
  const floor=playerFloorHeight(playerObj.position.x,playerObj.position.z);
  if(P.onGround&&P.vel.y<=0){
    // Grounded movement follows both uphill and downhill without a false jump.
    playerObj.position.y=floor;P.vel.y=0;P.descentActor=null;
  }else{
    const p=playerObj.position,targetY=p.y+P.vel.y*dt;
    P.vel.y-=CFG.gravity*dt;
    if(targetY<p.y&&playerActorDescent(p,Math.max(floor,targetY),dt)){
      // Actor contact never enables a new jump or terrain-grounded movement.
      P.onGround=false;
    }else{
      P.descentActor=null;p.y=targetY;
      if(p.y<=floor){
        p.y=floor;
        if(P.vel.y<=0){P.vel.y=0;P.onGround=true;}
      }
    }
  }
  const ceiling=playerShopCeiling(playerObj.position);
  if(playerObj.position.y>ceiling){
    playerObj.position.y=Math.max(floor,ceiling);
    if(P.vel.y>0)P.vel.y=0;
  }
  if(jumpQueued&&P.onGround){P.vel.y=10;P.onGround=false;}
  jumpQueued=false;
  if(P.regen>0&&P.hp<P.maxHp)P.hp=Math.min(P.maxHp,P.hp+P.regen*dt);
}

function updateViewMotion(dt){
  if(!camera||!gameStarted)return;
  const moving=['up','down','left','right'].some(actionActive);
  const running=Boolean(actionActive('run'));
  const amp=menu.prefs.reduced?0:(P.aiming ? .006 : (running ? .022 : .014));
  if(moving&&P.onGround)viewBobTime+=dt*(running?11:7.5);
  const targetX=moving&&P.onGround?Math.sin(viewBobTime)*amp:0;
  const targetY=moving&&P.onGround?Math.abs(Math.cos(viewBobTime))*amp*.75:0;
  viewBobX+=(targetX-viewBobX)*Math.min(1,dt*10);viewBobY+=(targetY-viewBobY)*Math.min(1,dt*10);
  camera.position.x=viewBobX;camera.position.y=viewBobY;
  const w=P.weapons[P.curWeapon];
  if(w&&w.model){
    const base=w.model.userData.readyPos||(w.model.userData.readyPos=new THREE.Vector3(.25,-.3,-.5));
    w.model.position.x+=(base.x+viewBobX*.9-w.model.position.x)*Math.min(1,dt*14);
    w.model.position.y+=(base.y-viewBobY*.45-w.model.position.y)*Math.min(1,dt*14);
    w.model.position.z+=(base.z-w.model.position.z)*Math.min(1,dt*18);
    const motion=menu.prefs.reduced?0:1;
    w.model.rotation.z+=((viewBobX*1.5+weaponSwayX)*motion-w.model.rotation.z)*Math.min(1,dt*10);
    w.model.rotation.x+=(weaponSwayY*motion-w.model.rotation.x)*Math.min(1,dt*12);
    const loaded=unlimitedArsenalActive||w.curAmmo>0;
    const visualReload=loaded?w.rocketVisualReload||0:0;
    const progress=w.reloading?reloadProgress(w)/100:visualReload>0?1-visualReload/ROCKET_VISUAL_RELOAD:0;
    w.model.updateViewVisual?.({dt,reloading:w.reloading||visualReload>0,progress,aiming:P.aiming,reduced:menu.prefs.reduced,zoom:w.zoom,moving,running,loaded});
  }
  updateGpsPose(dt);
  weaponSwayX*=Math.max(0,1-dt*8);weaponSwayY*=Math.max(0,1-dt*8);
}

function spawnBoar(){
  const alive=countAliveBoars(boars);
  if(alive>=boarCap(P.level,CFG,SETTINGS.diff.capBonus))return;
  const pp=playerObj.position;
  const pos=findSafeSpawn(pp,CFG.spawnRadiusMin,CFG.spawnRadiusMax,24);
  if(!pos)return; // The regular respawn timer will try again.
  const lm=1+(P.level-1)*0.16;
  const b=new Boar(pos,lm,false,chooseVariant(P.level,Math.random()));
  if(P.radar)addRadarDot(b);
  boars.push(b);
}

// ===== COMBO / CONTRACTS =====
function addFeed(text,duration=2300){
  if(!DOM.eventFeed)return;
  const item=document.createElement('div');
  item.className='feed-item';item._gameMessage=text;item.textContent=renderGameMessage(text);
  DOM.eventFeed.prepend(item);
  while(DOM.eventFeed.children.length>4)DOM.eventFeed.lastElementChild.remove();
  setTimeout(()=>item.remove(),duration);
}
function registerKill(boar){
  P.combo=P.comboTimer>0?P.combo+1:1;
  P.comboTimer=CFG.comboSeconds;
  P.maxCombo=Math.max(P.maxCombo,P.combo);
  const comboMult=1+Math.min(9,P.combo-1)*0.12;
  const base=boar.isBoss?800:(boar.variant?boar.variant.score:100);
  const points=Math.round(base*comboMult*SETTINGS.diff.scoreMult);
  P.kills++;P.score+=points;
  const cash=killCash(boar,P.lootMult);P.cash+=cash;
  if(boar instanceof Boar)awardShopTrophy(P,boar);
  addFeed(gameMessage('cashEarned',{cash}));
  updateContract('kill',boar);
  updateContract('combo',P.combo);
  if(P.combo>0&&P.combo%5===0){
    const streakBonus=Math.round(125*(P.combo/5)*SETTINGS.diff.scoreMult);
    P.score+=streakBonus;
    P.cash+=50;
    addFeed(gameMessage('streakReward',{count:P.combo,points:streakBonus}),3200);
  }else if(boar.variantKey&&boar.variantKey!=='normal'&&!boar.isBoss)addFeed(gameMessage('eliteDefeated',{enemy:gameMessage('enemy.'+boar.variantKey,{},boar.variant.name),points}));
  else if(P.combo>=3)addFeed(gameMessage('streakFeed',{count:P.combo,points}));
  return points;
}
function updateCombo(dt){
  if(P.comboTimer<=0)return;
  P.comboTimer=Math.max(0,P.comboTimer-dt);
  if(P.comboTimer===0)P.combo=0;
}
function makeContract(){
  const level=P.level;
  const pool=[
    {id:'kills',title:'Зачистка',desc:'Уничтожьте кабанов',target:6+Math.min(8,Math.floor(level/2)),rewardScore:350+level*35,rewardXp:90},
    {id:'headshots',title:'Меткий охотник',desc:'Попадите в голову',target:4+Math.min(5,Math.floor(level/3)),rewardScore:430+level*40,rewardXp:110},
    {id:'elite',title:'Опасная добыча',desc:'Уничтожьте особых кабанов',target:2+Math.min(3,Math.floor(level/4)),rewardScore:520+level*45,rewardXp:130},
    {id:'combo',title:'Без передышки',desc:'Достигните серии убийств',target:4+Math.min(4,Math.floor(level/4)),rewardScore:470+level*40,rewardXp:115}
  ];
  let choices=pool.filter(c=>c.id!==lastContractId);
  const c={...choices[Math.floor(Math.random()*choices.length)]};
  c.progress=0;c.serial=++contractSerial;c.completed=false;
  lastContractId=c.id;
  return c;
}
function startNewContract(){
  contract=makeContract();
  updateHUD();
  addFeed(gameMessage('newContract',{title:gameMessage('contract.title.'+contract.id,{},contract.title)}),3000);
}
function updateContract(event,payload){
  if(!contract||contract.completed)return;
  if(contract.id==='kills'&&event==='kill')contract.progress++;
  if(contract.id==='headshots'&&event==='headshot')contract.progress++;
  if(contract.id==='elite'&&event==='kill'&&(payload.isBoss||payload.variantKey!=='normal'))contract.progress++;
  if(contract.id==='combo'&&event==='combo')contract.progress=Math.max(contract.progress,payload);
  contract.progress=Math.min(contract.target,contract.progress);
  if(contract.progress>=contract.target)completeContract();
}
function completeContract(){
  if(!contract||contract.completed)return;
  contract.completed=true;runContracts++;
  const rewardScore=contract.rewardScore;
  P.score+=rewardScore;
  // Contracts count toward the boss threshold just like ordinary combat XP.
  // Active/pending boss guards still prevent duplicate spawns.
  grantXP(contract.rewardXp);
  P.cash+=Math.round(rewardScore/2);
  snd('levelup');
  showMsg(gameMessage('contractAward',{points:rewardScore}),3200);
  addFeed(gameMessage('suppliesAward'),3400);
  updateHUD();
  // Keep the completed contract visible until 2.2 seconds of active hunt time pass.
  contract.nextAt=runSeconds+2.2;
}

// ===== UPGRADES =====
function grantXP(amount,canTriggerBoss=true){
  const result=advanceXpState({
    level:P.level,xp:P.xp,xpToNext:P.xpToNext,levelStreak:P.levelStreak
  },amount,{canTriggerBoss,bossActive,bossSpawnPending});
  P.level=result.level;P.xp=result.xp;P.xpToNext=result.xpToNext;P.levelStreak=result.levelStreak;
  upgradeQueue+=result.upgradeQueueDelta;
  if(result.shouldScheduleBoss)scheduleBossSpawn(2500);
  if(result.gained>0)setTimeout(()=>processUpgradeQueue(),700);
}
function processUpgradeQueue(){
  if(upgradeQueue>0&&!gamePaused&&!gameOver){upgradeQueue--;showUpgradeMenu();}
}
function showUpgradeMenu(){
  if(gameOver)return;
  gamePaused=true;
  resetCombatInput();
  upgradeChoiceArmed=false;
  const token=++upgradeCountdownToken;
  document.getElementById('pause-screen').style.display='none';
  const screen=document.getElementById('upgrade-screen');
  const container=document.getElementById('uopts');
  if(document.pointerLockElement)document.exitPointerLock();
  snd('levelup');

  const pool=[];
  UPGRADES.t1.filter(up=>canOfferUpgrade(up,P)).forEach(u=>pool.push({...u,tierClass:'t1',tierLabel:'Базовое'}));
  if(P.level>=3)UPGRADES.t2.filter(up=>canOfferUpgrade(up,P)).forEach(u=>pool.push({...u,tierClass:'t2',tierLabel:'Продвинутое'}));
  if(P.level>=5)UPGRADES.t3.filter(up=>canOfferUpgrade(up,P)).forEach(u=>pool.push({...u,tierClass:'t3',tierLabel:'Элитное'}));
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
  const cardCount=upgradeCardCount(P.level);
  const options=pool.slice(0,Math.min(cardCount,pool.length));

  container.innerHTML='';container.className='locked';
  DOM.upgradeCountdown.hidden=false;
  DOM.upgradeCountNumber.textContent='•';
  DOM.upgradeCountLabel.textContent='Выбор улучшения';
  DOM.upgradeCountHint.textContent='Отпустите кнопки мыши, затем выберите способность.';
  document.getElementById('upgrade-subtitle').textContent=`Уровень ${P.level} · выберите одно улучшение`;
  const clean=up=>up.name.replace(/^[^А-Яа-яЁёA-Za-z]+/u,'');
  const deltas={dmg:()=>`×${P.dmgMult.toFixed(2)} → ×${(P.dmgMult+.2).toFixed(2)}`,hp:()=>`${P.maxHp} → ${P.maxHp+40} HP`,spd:()=>'+15% скорости',reload:()=>`${Math.round(P.reloadMult*100)}% → ${Math.round(Math.max(.15,P.reloadMult-.2)*100)}%`,crit:()=>`${Math.round(P.critChance*100)}% → ${Math.round(Math.min(.65,P.critChance+.12)*100)}%`,regen:()=>`${P.regen.toFixed(1)} → ${(P.regen+1.5).toFixed(1)}/с`,vamp:()=>'+10 HP за убийство',mag:()=>'+50% базового объёма',loot:()=>'+50% денег за убийства',adr:()=> '×1,5 при HP < 30%',armor:()=>`${Math.round(P.armor*100)}% → ${Math.round(Math.min(.72,P.armor+.18)*100)}%`,instinct:()=>'+10% / −10%',explode:()=> 'Радиус 2,5 м',berserk:()=> '+40% при HP < 50%',radar:()=> 'Обнаружение целей',last:()=> '40% HP',death:()=> '×3 каждый 5-й',multi:()=>`${Math.round(P.multiShot*100)}% → ${Math.round(Math.min(.6,P.multiShot+.15)*100)}%`};
  const owned=document.getElementById('upgrade-owned');
  owned.textContent=ownedUpgrades.length?'Получено: '+ownedUpgrades.join(' · '):'Пока нет полученных улучшений';
  const finishChoice=(up)=>{
    if(!upgradeChoiceArmed||token!==upgradeCountdownToken||gameOver)return;
    upgradeChoiceArmed=false;++upgradeCountdownToken;
    up.apply();ownedUpgrades.push(clean(up));
    screen.style.display='none';container.innerHTML='';
    updateHUD();showMsg(gameMessage('upgradeAcquired',{name:clean(up)}),2200);
    if(upgradeQueue>0){
      // The next locked choice must already own the screen when this handler returns.
      upgradeQueue--;showUpgradeMenu();
    }else{
      gamePaused=true;requestPointerLockSafe();
    }
    updateCursorState();
  };
  options.forEach((up,i)=>{
    const card=document.createElement('button');card.type='button';card.disabled=true;
    card.className=`ucard ${up.tierClass}`;
    const tier=document.createElement('span');tier.className='tier';tier.textContent=up.tierLabel;
    card.append(tier,ForestHunter.ui.upgradeIcon(up.id));
    const name=document.createElement('h3');name.textContent=clean(up);
    const delta=document.createElement('strong');delta.className='perk-delta';delta.textContent=deltas[up.id]?.()||'';
    const desc=document.createElement('p');desc.textContent=up.desc.replace('каждый kill','каждое убийство');
    const key=document.createElement('kbd');key.textContent=`[${i+1}]`;
    card.append(name,delta,desc,key);let freshPointer=false;
    card.addEventListener('pointerdown',e=>{freshPointer=upgradeChoiceArmed&&e.button===0;});
    card.addEventListener('click',e=>{if(e.detail>0&&!freshPointer)return;finishChoice(up);});container.append(card);
  });
  screen.style.display='flex';updateCursorState();
  setTimeout(()=>{
    if(token!==upgradeCountdownToken||gameOver)return;
    DOM.upgradeCountdown.hidden=true;container.className='ready';
    container.querySelectorAll('button').forEach(card=>card.disabled=false);
    upgradeChoiceArmed=true;container.querySelector('button')?.focus({preventScroll:true});
  },550);

}

// ===== HUD =====
function updateHUD(){
  const w=P.weapons[P.curWeapon];
  if(w){
    const weaponView=buildWeaponHud(w,P.dmgMult,countDeployables(w.type),CFG,AMMO_NAMES,menu.prefs.language);
    const stats=weaponView.stats;
    const weaponName=gameText('weapon.'+w.type,{},w.name);
    if(HUD_LAST.wname!==weaponName){DOM.wname.textContent=weaponName;HUD_LAST.wname=weaponName;}
    if(HUD_LAST.wstats!==stats){DOM.wstats.textContent=stats;HUD_LAST.wstats=stats;}
    const ammo=unlimitedArsenalActive?'∞':w.curAmmo, reserve=unlimitedArsenalActive?'∞':w.totalAmmo;
    if(HUD_LAST.curAmmo!==ammo){DOM.curAmmo.textContent=ammo;HUD_LAST.curAmmo=ammo;}
    if(HUD_LAST.totalAmmo!==reserve){DOM.totAmmo.textContent=reserve;HUD_LAST.totalAmmo=reserve;}
    updateReloadBar(w);
  }
  const playerView=buildPlayerHud(P,menu.prefs.language);
  const hpPct=playerView.hpPct;
  if(HUD_LAST.hpPct!==hpPct){DOM.hpFill.style.width=hpPct+'%';HUD_LAST.hpPct=hpPct;}
  if(DOM.lowHpPulse)DOM.lowHpPulse.classList.toggle('on',hpPct>0&&hpPct<28);
  const hpLabel=playerView.hpLabel;
  if(HUD_LAST.hpLabel!==hpLabel){DOM.hpText.textContent=hpLabel;HUD_LAST.hpLabel=hpLabel;}
  if(P.armor>0){
    const armorLabel=playerView.armorLabel;
    if(HUD_LAST.armorLabel!==armorLabel){DOM.armorText.textContent=armorLabel;HUD_LAST.armorLabel=armorLabel;}
  }
  updateShopHud();
  if(HUD_LAST.score!==P.score){DOM.scoreSpan.textContent=P.score;HUD_LAST.score=P.score;}
  if(HUD_LAST.kills!==P.kills){DOM.kcountSpan.textContent=P.kills;HUD_LAST.kills=P.kills;}
  if(HUD_LAST.level!==P.level){DOM.lvlSpan.textContent=P.level;HUD_LAST.level=P.level;}
  const xpPct=playerView.xpPct;
  if(HUD_LAST.xpPct!==xpPct){DOM.xpFill.style.width=xpPct+'%';HUD_LAST.xpPct=xpPct;}
  const contractHtml=buildContractHud(contract,menu.prefs.language);
  if(HUD_LAST.contractHtml!==contractHtml){DOM.contract.innerHTML=contractHtml;HUD_LAST.contractHtml=contractHtml;}
  if(P.combo>=2&&P.comboTimer>0){
    const comboLabel=gameText('combo',{count:P.combo});
    if(HUD_LAST.comboLabel!==comboLabel){DOM.combo.textContent=comboLabel;HUD_LAST.comboLabel=comboLabel;}
    DOM.combo.classList.add('on');
  }else DOM.combo.classList.remove('on');
  if(DOM.deployableStatus){
    const deployableView=buildDeployableHud(countDeployables('trap'),countDeployables('mine'),CFG);
    if(HUD_LAST.deployableVisible!==deployableView.visible){DOM.deployableStatus.style.display=deployableView.visible?'block':'none';HUD_LAST.deployableVisible=deployableView.visible;}
    if(HUD_LAST.deployableText!==deployableView.text){DOM.deployableStatus.textContent=deployableView.text;HUD_LAST.deployableText=deployableView.text;}
  }

  // Boar count and slot classes are refreshed less often; this keeps HUD intact but cuts DOM churn.
  if((PERF.hudTick++%6)===0 || HUD_LAST.weaponIdx!==P.curWeapon || HUD_LAST.weaponLen!==P.weapons.length){
    const aliveCount=countAliveBoars(boars);
    if(HUD_LAST.aliveCount!==aliveCount){DOM.bcountSpan.textContent=aliveCount;HUD_LAST.aliveCount=aliveCount;}
    if(!DOM.slots)DOM.slots=document.querySelectorAll('.slot');
    DOM.slots.forEach((s,i)=>{
      s.classList.toggle('active',i===P.curWeapon);
      s.classList.toggle('locked',i>=P.weapons.length);
    });
    HUD_LAST.weaponIdx=P.curWeapon;
    HUD_LAST.weaponLen=P.weapons.length;
  }
}
function updateSlots(){
  document.querySelectorAll('.slot').forEach((s,i)=>{
    if(i<P.weapons.length){
      s.classList.remove('locked');
      s.querySelector('.snum').textContent=i+1;
      if(s.children[1])s.children[1].textContent=gameText('weapon.'+P.weapons[i].type,{},P.weapons[i].name).split(' ')[0];
    }else if(s.children[1]){
      s.children[1].textContent='🔒';
    }
  });
  updateHUD();
}
function showMsg(txt,dur){
  const m=document.getElementById('msg');
  m._gameMessage=txt;m.textContent=renderGameMessage(txt); m.style.opacity=1;
  clearTimeout(m._t);
  m._t=setTimeout(()=>{m.style.opacity=0;},dur);
}
// Deterministic clear sites in three separated regions.
function createShops(){
  const anchors=[[0,-25],[-112,75],[115,80]];
  const props=scene.children.filter(o=>o.name.startsWith('forest-prop-'));
  const siteOffsets=[];
  for(let dz=-60;dz<=60;dz+=3)for(let dx=-60;dx<=60;dx+=3)siteOffsets.push([dx,dz]);
  siteOffsets.sort((a,b)=>a[0]*a[0]+a[1]*a[1]-b[0]*b[0]-b[1]*b[1]);
  for(const [ax,az] of anchors){
    let site=null;
    for(const [dx,dz] of siteOffsets){
      const x=ax+dx,z=az+dz;
      if(Math.abs(x)>CFG.worldSize/2-15||Math.abs(z)>CFG.worldSize/2-15||Math.hypot(x,z)<13)continue;
      if(_treeColliders.some(t=>{
        const tx=Math.abs(t.x-x),tz=t.z-z;
        // Reserve the side/rear pursuit corridor (5.7 m + 2.35 m maximum tree collision radius + margin). Also reserve the front
        // approach (12 m deep, 6 m either side) plus the mature crown margin.
        // Select a clear site rather than moving trees or their colliders.
        return (tx<8.5&&Math.abs(tz)<9)||Math.hypot(Math.max(0,tx-6),Math.max(0,3.5-tz,tz-12))<5.5;
      }))continue;
      if(structureBoxes.some(t=>Math.abs(t.x-x)<7+t.r&&Math.abs(t.z-z)<9+t.r))continue;
      if(props.some(t=>Math.abs(t.position.x-x)<7&&Math.abs(t.position.z-z)<9))continue;
      if(shops.some(t=>Math.hypot(t.x-x,t.z-z)<65))continue;
      const heights=[];
      for(let i=-5;i<=5;i++)for(let j=-4;j<=5;j++)heights.push(environment.groundHeight(x+i,z+j));
      if(Math.max(...heights)-Math.min(...heights)>.85)continue;
      site={x,z,base:Math.min(...heights)-.12,top:Math.max(...heights)+4.05};break;
    }
    if(!site)throw new Error('No clear shop site for region '+ax+','+az);
    ForestHunter.assets.withVisualRandom(()=>buildShop(site,shops.length+1));shops.push(site);
  }
  updateShopHud();
}
function buildShop(site,id){
  const {x,z,base,top}=site,h=top-base;
  const g=new THREE.Group();g.name='forest-shop-'+id;g.position.set(x,base,z);
  const palette=ForestHunter.assets.shopPalette(THREE);
  const {wood,metal,glass,lamp}=palette;
  const profile=ForestHunter.assets.shopArchitecture(id),{wall,trim,accent}=palette.profiles[id-1];
  const cube=new THREE.BoxGeometry(1,1,1);
  function box(px,py,pz,w,height,d,material,solid=false,walk=true){
    const m=new THREE.Mesh(cube,material);m.position.set(px,py,pz);m.scale.set(w,height,d);
    m.receiveShadow=true;g.add(m);
    if(solid){const c=new THREE.Vector3(x+px,base+py,z+pz),half=new THREE.Vector3(w/2,height/2,d/2);
      const impact={mesh:m,kind:material===glass?'glass':material===metal?'metal':'wood'};
      m.userData.impactWall=impact;
      shopWalls.push({box:new THREE.Box3(c.clone().sub(half),c.clone().add(half)),walk,impact});}
    return m;
  }
  box(-4,h/2,0,.26,h,7,wall,true);box(4,h/2,0,.26,h,7,wall,true);
  box(0,h/2,-3.5,8,h,.26,wall,true);
  const [ww,wh]=profile.window,wy=h*.52,windows=[];
  for(const side of [-1,1]){
    const cx=side*2.86,left=side<0?-4:1.7,right=side<0?-1.7:4;
    const lo=cx-ww/2,hi=cx+ww/2,bottom=wy-wh/2,top=wy+wh/2;
    // Real wall aperture; glass retains collision/ray blocking, not opacity.
    box((left+lo)/2,h/2,3.5,lo-left,h,.26,wall,true);
    box((hi+right)/2,h/2,3.5,right-hi,h,.26,wall,true);
    box(cx,bottom/2,3.5,ww,bottom,.26,wall,true);
    box(cx,(top+h)/2,3.5,ww,h-top,.26,wall,true);
    const pane=box(cx,wy,3.5,ww,wh,.045,glass,true);pane.name='shop-window-glass';pane.receiveShadow=false;windows.push(pane.userData.impactWall);
  }
  box(0,h-.43,3.5,3.4,.86,.26,wall,true,false);
  if(h-.86>3.15)box(0,(h-.86+3.15)/2,3.5,3.4,h-.86-3.15,.26,wall,true,false);
  box(0,h+.04,0,8.5,.20,7.5,trim,true,false);
  ForestHunter.assets.buildShopRoof(THREE,g,h,id,palette);
  const detail=(...args)=>{const m=box(...args);m.userData.shopDetail=true;return m;};
  const frame=(...args)=>{box(...args).userData.windowFrame=true;};
  for(const side of [-1,1]){
    box(side*4.06,h/2,3.56,id===1?.26:.18,h,.22,trim);
    box(side*1.65,h/2,3.57,.14,h,.22,trim);
    // The thin frame receives visual hits in front of the glass proxy.
    for(const dy of [-1,1])frame(side*2.86,wy+dy*(wh/2+.055),3.58,ww+.22,.11,.24,trim);
    for(const dx of [-1,1])frame(side*2.86+dx*(ww/2+.055),wy,3.58,.11,wh,.24,trim);
    if(id===2)for(const d of [-ww/6,ww/6])frame(side*2.86+d,h*.52,3.76,.045,wh,.05,accent);
    else frame(side*2.86,h*.52,3.76,.055,wh,.05,trim);
    if(id!==2)frame(side*2.86,h*.52,3.76,ww,.055,.05,trim);
  }
  if(id===2){
    // Warehouse cladding: vertical seam strips instead of log courses.
    for(let i=-9;i<=9;i++){
      const z=i*.37;for(const side of [-1,1])detail(side*4.14,h/2,z,.028,h,.027,trim);
    }
    for(let i=-10;i<=10;i++)detail(i*.37,h/2,-3.64,.027,h,.028,trim);
  }else for(let i=1;i<Math.floor(h/.36);i++){
    const y=i*.36;
    detail(-4.14,y,0,.025,.024,7,trim);detail(4.14,y,0,.025,.024,7,trim);
    detail(0,y,-3.64,8,.024,.025,trim);
    if(y<h-.86)for(const side of [-1,1]){
      const cx=side*2.86,left=side<0?-4:1.7,right=side<0?-1.7:4;
      if(Math.abs(y-wy)>wh/2+.11)detail(side*2.85,y,3.64,2.3,.024,.025,trim);
      else for(const [a,b] of [[left,cx-ww/2-.11],[cx+ww/2+.11,right]])if(b>a)detail((a+b)/2,y,3.64,b-a,.024,.025,trim);
    }
  }
  // Strong distinct structural details, above the walkable contact area.
  if(id===1)for(const side of [-1,1]){
    box(side*2.86,h*.77,3.68,2.08,.24,.14,metal);
    box(side*4.12,h*.77,0,.17,.23,7.03,trim);
  }
  if(id===3)for(const side of [-1,1]){
    const brace=box(side*4.15,h*.73,0,.12,.17,3.0,trim);brace.rotation.x=.32;
    box(side*4.15,h*.45,0,.13,.14,6.8,accent);
  }
  const keeperX=0,keeperZ=-2.97,keeperY=environment.groundHeight(x+keeperX,z+keeperZ)-base+.025;
  // Counter height follows the merchant floor, rather than the lowest site sample.
  const counterTop=keeperY+1.02,counterBody=counterTop-.19;
  box(0,.05+counterBody/2,-2.35,4.6,counterBody,.65,trim,true);
  box(0,counterTop-.07,-2.35,4.8,.14,.85,wood,true);
  for(const side of [-1,1]){
    box(side*3.38,1.45,-1.05,.55,2.35,2.5,trim,true);
    // Shelf boards are owned exclusively by decorateShop; collision envelope stays below.
    box(side*1.93,h-.88,3.74,.22,.38,.16,lamp);
  }
  site.inventory=createShopStock(id);
  ForestHunter.assets.decorateShop(THREE,g,box,h,id,wmodel,palette,counterTop,Object.keys(site.inventory.stock));
  // Collision-only envelopes include shelf lips, labels, packages and fascia.
  const shopProxy=(x0,y0,z0,x1,y1,z1)=>shopWalls.push({box:new THREE.Box3(
    new THREE.Vector3(x+x0,base+y0,z+z0),new THREE.Vector3(x+x1,base+y1,z+z1)),walk:true,impact:{group:g,slack:.38}});
  shopProxy(-2.40,.05,-2.775,2.40,counterTop,-1.865);
  shopProxy(2.73,.10,-2.35,3.70,2.98,.25);
  shopProxy(-3.70,.10,-2.35,-2.73,2.98,.25);
  const floorGeo=new THREE.PlaneGeometry(7.7,6.7,24,24);floorGeo.rotateX(-Math.PI/2);
  const v=floorGeo.attributes.position;
  for(let i=0;i<v.count;i++)v.setY(i,environment.groundHeight(x+v.getX(i),z+v.getZ(i))-base+.025);
  // Retain the same floor samples used by the rendered triangles.
  site.floorSamples=Array.from({length:v.count},(_,i)=>v.getY(i)+base);
  floorGeo.computeVertexNormals();
  const floor=new THREE.Mesh(floorGeo,palette.floor);floor.name="shop-floor";floor.receiveShadow=true;g.add(floor);
  box(0,h-.36,3.70,3.91,1.07,.15,trim);
  ForestHunter.assets.createShopSign(THREE,g,palette,{key:'exterior',id,width:3.65,height:.91,position:[0,h-.36,3.79],color:profile.sign});
  ForestHunter.assets.updateShopSigns(g,menu.prefs.language,shopName(id));
  // Capture actual individual geometry before static instancing. This is
  // presentation collision, separate from the locomotion and ballistic proxies.
  g.updateWorldMatrix(true,true);
  site.viewSolids=[];site.productSight=[];site.sightBlockers=[];
  g.traverse(o=>{
    if(o.isMesh&&o!==floor&&o.geometry){
      if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
      if(o.geometry.boundingBox.isEmpty())return;
      const bounds=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      site.viewSolids.push(bounds.clone().expandByScalar(.012));
      let key=null;
      for(let p=o;p&&p!==g;p=p.parent)if(p.userData.catalogKey){key=p.userData.catalogKey;break;}
      if(key&&Object.hasOwn(site.inventory.stock,key))site.productSight.push({key,bounds});
      else site.sightBlockers.push(bounds);
    }
  });
  // Batch repeated timber boards and fittings by material instead of
  // paying one draw call per board; wall proxies remain independent.
  const groups=new Map(),windowFrameBatches=[];g.userData.detailBatches=[];g.userData.detailVisible=true;
  for(const m of g.children.filter(o=>o.geometry===cube&&!o.material.transparent)){
    const detail=!!m.userData.shopDetail,receiveShadow=m.receiveShadow,key=m.material.uuid+':'+Number(detail)+':'+Number(receiveShadow);
    if(!groups.has(key))groups.set(key,{material:m.material,detail,receiveShadow,parts:[]});
    m.updateMatrix();groups.get(key).parts.push(m);
  }
  for(const {material,detail,receiveShadow,parts} of groups.values()){
    const batch=new THREE.InstancedMesh(cube,material,parts.length);
    batch.name=detail?'shop-detail-batch':'shop-fittings';batch.receiveShadow=receiveShadow;
    batch.userData.surfaceImpact=material===palette.metal||material===palette.brass?'metal':'wood';
    parts.forEach((m,i)=>{
      batch.setMatrixAt(i,m.matrix);
      if(m.userData.impactWall)Object.assign(m.userData.impactWall,{mesh:batch,transform:m.matrix.clone()});
      g.remove(m);
    });
    batch.instanceMatrix.needsUpdate=true;g.add(batch);
    if(detail)g.userData.detailBatches.push(batch);
    if(parts.some(m=>m.userData.windowFrame))windowFrameBatches.push(batch);
  }
  for(const window of windows)window.parts=[window.mesh,...windowFrameBatches];
  const pivot=ForestHunter.assets.createShopDoor(THREE,palette,SHOP_DOOR_WIDTH);
  pivot.position.set(-1.55,0,3.5);g.add(pivot);
  site.door={pivot,angle:0,target:0,blocked:false};
  // Placement anchor stays independent of the model, for future interior variants.
  const keeper=ForestHunter.assets.createShopkeeper(THREE,id);
  keeper.root.position.set(keeperX,keeperY,keeperZ);g.add(keeper.root);site.keeper=keeper;
  site.counterTop=counterTop;
  // A body proxy entirely behind the counter; no changes to the customer aisle.
  const center=new THREE.Vector3(x+keeperX,base+keeperY+.90,z+keeperZ);
  const half=new THREE.Vector3(.43,.93,.20);
  shopWalls.push({box:new THREE.Box3(center.clone().sub(half),center.clone().add(half)),walk:true});
  site.animalBarrier=new THREE.Box3(new THREE.Vector3(x-4.27,base,z-3.75),new THREE.Vector3(x+4.27,top,z+3.75));
  scene.add(g);site.id=id;site.mesh=g;updateShopStockLabels(site);
}
// Exact piecewise-linear height of the shop's 24x24 floor grid, matching
// Three.PlaneGeometry's triangle diagonal. Outside it retain terrain.
function playerFloorHeight(x,z){
  let ground=environment.groundHeight(x,z);
  for(const s of shops){
    const u=(x-s.x+3.85)/7.7*24,v=(z-s.z+3.35)/6.7*24;
    if(u<0||u>24||v<0||v>24||!s.floorSamples)continue;
    const i=Math.min(23,Math.floor(u)),j=Math.min(23,Math.floor(v)),a=u-i,b=v-j,k=j*25+i,f=s.floorSamples;
    const y=a+b<=1?f[k]+a*(f[k+1]-f[k])+b*(f[k+25]-f[k]):
      f[k+26]+(1-a)*(f[k+25]-f[k+26])+(1-b)*(f[k+1]-f[k+26]);
    ground=Math.max(ground,y);
  }
  return ground+CFG.playerHeight;
}
function playerShopCeiling(p){
  let y=Infinity;
  for(const s of shops){
    const x=Math.abs(p.x-s.x),z=p.z-s.z;
    if(x<4.2&&Math.abs(z)<3.7)y=Math.min(y,s.top-.28);
    // Closed/open door both retain a solid lintel above the opening.
    if(x<1.95&&Math.abs(z-3.5)<.38)y=Math.min(y,s.base+3.15-.20);
    // Exposed ceiling beams and lamps.
    if(x<3.9&&[-2.5,0,2.5].some(t=>Math.abs(z-t)<.23))
      y=Math.min(y,s.top-(x<.58?.70:.48));
  }
  return y;
}
// Render-only viewmodel clearance. Keep the simulation pose, shot anchors,
 // camera and input untouched. Mesh-local boxes enclose all rigid triangles;
 // transform them after the final animation and choose a clear render pose.
function shopViewMeshBoxes(root,space=null){
  const boxes=[];
  root.updateWorldMatrix(true,true);
  root.traverseVisible(o=>{
    if(!o.isMesh||!o.geometry)return;
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    const matrix=space?new THREE.Matrix4().multiplyMatrices(space,o.matrixWorld):o.matrixWorld;
    if(!o.geometry.boundingBox.isEmpty())boxes.push(o.geometry.boundingBox.clone().applyMatrix4(matrix));
  });
  return boxes;
}
function shopFloorIntersects(s,b){
  const x0=Math.max(0,Math.floor((b.min.x-s.x+3.85)/7.7*24));
  const x1=Math.min(24,Math.ceil((b.max.x-s.x+3.85)/7.7*24));
  const z0=Math.max(0,Math.floor((b.min.z-s.z+3.35)/6.7*24));
  const z1=Math.min(24,Math.ceil((b.max.z-s.z+3.35)/6.7*24));
  if(x0>x1||z0>z1)return false;
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)if(b.min.y<=s.floorSamples[j*25+i]+.012)return true;
  return false;
}
function nearbyViewShops(){
  const p=playerObj.position;
  return shops.filter(s=>Math.abs(p.x-s.x)<8.5&&Math.abs(p.z-s.z)<8);
}
function shopViewObstacles(sites){
  return sites.map(s=>{
    s.door.pivot.updateWorldMatrix(true,true);
    const inverse=s.door.pivot.matrixWorld.clone().invert();
    return {site:s,solids:s.viewSolids.concat(shopViewMeshBoxes(s.keeper.root)),inverse,
      door:shopViewMeshBoxes(s.door.pivot,inverse).map(b=>b.expandByScalar(.012))};
  });
}
function shopViewPoseClear(root,obstacles){
  const boxes=shopViewMeshBoxes(root);
  for(const {site,solids,inverse,door} of obstacles){
    for(const b of boxes){
      if(solids.some(s=>s.intersectsBox(b))||shopFloorIntersects(site,b))return false;
    }
    const local=shopViewMeshBoxes(root,inverse);
    if(local.some(b=>door.some(d=>d.intersectsBox(b))))return false;
  }
  return true;
}
function withShopViewClearance(render){
  const sites=nearbyViewShops();
  const root=gpsVisual?.visible?gpsVisual:P.weapons[P.curWeapon]?.model;
  if(!sites.length||!root?.visible)return render();
  const obstacles=shopViewObstacles(sites),position=root.position.clone(),quaternion=root.quaternion.clone();
  const visible=root.visible;
  try{
    // First keep the original pose; then progressively retract/lower it.
    // A close wall, floor, shelf or register can leave no safe visible pose.
    // In that case stow the viewmodel for this frame instead of intersecting.
    const poses=[[0,0,0],[.12,.025,.10],[.24,.055,.20],[.36,.09,.30],[.48,.13,.42]];
    let clear=false;
    for(const [back,down,tilt] of poses){
      root.position.copy(position);root.position.z+=back;root.position.y-=down;
      root.quaternion.copy(quaternion);if(tilt)root.rotateX(-tilt);
      if(shopViewPoseClear(root,obstacles)){clear=true;break;}
    }
    root.visible=clear;
    return render();
  }finally{
    root.position.copy(position);root.quaternion.copy(quaternion);root.visible=visible;
    root.updateWorldMatrix(true,true);
  }
}
function shopFootprint(x,z){return shops.some(s=>Math.abs(x-s.x)<4.5&&Math.abs(z-s.z)<4);}
function insideShop(){
  if(!playerObj)return null;
  const {x,y,z}=playerObj.position;
  return shops.find(s=>Math.abs(x-s.x)<3.15&&z-s.z>-1.75&&z-s.z<2.9&&y<s.top)||null;
}
function doorVector(angle,x,z){const c=Math.cos(angle),s=Math.sin(angle);return [c*x-s*z,s*x+c*z];}
function doorLocal(shop,x,z,angle=shop.door.angle){return doorVector(angle,x-shop.x+1.55,z-shop.z-3.5);}
// Conservative swept angular clearance in the door's rotating frame.
// Each coordinate is sinusoidal: endpoints and internal extrema bound
// the whole arc, so contact on the opposite face does not freeze opening.
function shopDoorArcClear(s,p,pad,next,from=s.door.angle){
  const [x0,z0]=doorLocal(s,p.x,p.z,from),[x1,z1]=doorLocal(s,p.x,p.z,next);
  let minX=Math.min(x0,x1),maxX=Math.max(x0,x1),minZ=Math.min(z0,z1),maxZ=Math.max(z0,z1);
  const r=Math.hypot(x0,z0);
  if(z0*z1<0){if(x0>0)maxX=r;else minX=-r;}
  if(x0*x1<0){if(z0>0)maxZ=r;else minZ=-r;}
  const b=_doorLocalBox;
  if(maxX<=b.min.x-pad||minX>=b.max.x+pad||maxZ<=b.min.z-pad||minZ>=b.max.z+pad)return true;
  if(!insideWall(x0,z0,b,pad))return false;
  // Recover a legacy overlapping actor only by continuous separation
  // through its closest face. Never sweep farther into the actor.
  const distances=[x0-b.min.x+pad,b.max.x+pad-x0,z0-b.min.z+pad,b.max.z+pad-z0];
  const nearest=Math.min(...distances);
  const separates=[maxX<=x0&&x1<x0,minX>=x0&&x1>x0,maxZ<=z0&&z1<z0,minZ>=z0&&z1>z0];
  return distances.some((v,i)=>v<=nearest+1e-8&&separates[i]);
}
function shopDoorActorsClear(s,next,from=s.door.angle){
  return shopDoorArcClear(s,playerObj.position,.25,next,from)&&
    !boars.some(b=>!b.dead&&!b.dying&&!b.removed&&!shopDoorArcClear(s,b.mesh.position,shopAnimalPad(boarSolidExtra(b)),next,from));
}
function shopDoorOpeningTarget(s){
  const d=s.door,limit=Math.abs(SHOP_DOOR_ANGLE);
  if(Math.abs(d.angle)>1e-8)return Math.sign(d.angle)*limit;
  const preferred=playerObj.position.z>=s.z+3.5?limit:-limit;
  // Prefer opening away from the player, but allow the other side when
  // an animal or other actor occupies the preferred swing.
  const pathClear=target=>{
    const n=Math.ceil(Math.abs(target)/.025);
    for(let i=0;i<n;i++)if(!shopDoorActorsClear(s,target*(i+1)/n,target*i/n))return false;
    return true;
  };
  return pathClear(preferred)||!pathClear(-preferred)?preferred:-preferred;
}
// Shop geometry is included in the environment's static matrix cache.
// Keep the hinged pivot's actual local matrix in sync with collision.
function setShopDoorAngle(d,angle){
  d.angle=angle;d.pivot.rotation.y=angle;d.pivot.updateMatrix();
}
function updateShopDoors(dt){
  for(const s of shops){const d=s.door;if(d.angle===d.target){d.blocked=false;continue;}
    let budget=menu.prefs.reduced?Math.PI:dt*SHOP_DOOR_SPEED;
    while(budget>1e-8&&Math.abs(d.target-d.angle)>1e-8){
      let step=Math.min(.025,budget,Math.abs(d.target-d.angle)),next=d.angle;
      const clear=a=>shopDoorActorsClear(s,a);
      // Subdivide near a corner instead of falsely rejecting a clear arc.
      while(step>=1e-5){
        next=d.angle+Math.sign(d.target-d.angle)*step;
        if(clear(next))break;
        step*=.5;
      }
      if(step<1e-5){
        // A requested close must never trap the player. Reopen on its
        // existing swing side; ordinary opening still requires the key.
        if(d.target===0){d.target=Math.sign(d.angle||1)*Math.abs(SHOP_DOOR_ANGLE);d.blocked=false;}else d.blocked=true;
        break;
      }
      d.blocked=false;setShopDoorAngle(d,next);budget-=step;
      if(Math.abs(d.target-d.angle)<1e-8)setShopDoorAngle(d,d.target);
    }
  }
}
function shopItemName(kind,type,short=false){
  if(kind==='health')return gameText('shopHealth');
  const weapon=gameText('weapon.'+type,{},WDEFS[type]?.name||type);
  if(kind==='weapon')return weapon;
  if(short)return gameText('shopAmmoLabel',{weapon});
  const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);
  return gameText('shopAmmo',{weapon,count:Math.max(1,(w?.baseMag??WDEFS[type]?.mag??1)*2)});
}
function shopOfferReason(kind,type,offer){
  if(offer.available)return 'shopAvailable';
  const owned=P.weapons.some(w=>w.type===type&&!w.assistanceOnly);
  if(kind==='weapon'&&owned)return 'shopOwned';
  if(!offer.stock)return 'shopSoldOut';
  if(kind==='ammo'&&!owned)return 'shopRequiresWeapon';
  if(kind==='health'&&P.hp>=P.maxHp-.5)return 'shopFullHealth';
  if(P.cash<offer.price)return 'shopNoMoney';
  return 'shopUnavailable';
}
function updateShopStockLabels(s){
  if(ForestHunter.assets.updateShopStockLabels(s.mesh,menu.prefs.language,s.inventory.stock,key=>shopItemName(...key.split(':'),true),count=>gameText('shopStock',{count})))sceneDirty=true;
}
function productRayDistance(ray,bounds){
  if(bounds.containsPoint(ray.origin))return 0;
  const hit=ray.intersectBox(bounds,_shopProductHit);
  return hit?hit.distanceTo(ray.origin):Infinity;
}
function shopProductHit(s){
  camera.getWorldPosition(_shopProductRay.origin);camera.getWorldDirection(_shopProductRay.direction);
  let nearest=SHOP_PRODUCT_RANGE,key=null;
  for(const p of s.productSight){
    const distance=productRayDistance(_shopProductRay,p.bounds);
    if(distance<nearest){nearest=distance;key=p.key;}
  }
  if(!key)return null;
  // Actual pre-batch mesh bounds, not oversized locomotion proxies, protect
  // the line of sight. Dynamic NPC/door geometry is checked only on a hit.
  for(const box of s.sightBlockers)if(productRayDistance(_shopProductRay,box)<nearest-.001)return null;
  for(const root of [s.door.pivot,s.keeper.root]){
    for(const box of shopViewMeshBoxes(root))if(productRayDistance(_shopProductRay,box)<nearest-.001)return null;
  }
  return {shop:s,kind:'product',key,distance:nearest};
}
function shopInteraction(){
  if(!playerObj||!P.onGround)return null;
  const p=playerObj.position;
  const s=insideShop();
  if(s){
    const product=shopProductHit(s);if(product)return product;
    if(Math.abs(p.x-s.x)<2.2&&p.z-s.z<.15)return {shop:s,kind:'counter'};
  }
  for(const s of shops){
    const [x,z]=doorLocal(s,p.x,p.z),near=Math.hypot(x-Math.max(0,Math.min(SHOP_DOOR_WIDTH,x)),z);
    const frameNear=Math.hypot(Math.max(0,Math.abs(p.x-s.x)-1.55),p.z-s.z-3.5);
    if(Math.min(near,frameNear)<2.05&&Math.abs(p.x-s.x)<3.4&&Math.abs(p.z-s.z-3.5)<3.5)return {shop:s,kind:'door'};
  }
  return null;
}
function shopInteractKey(){return menu.keyAction('KeyE')?'F4':'KeyE';}
function updateShopkeepers(dt){
  const player=playerObj.position;
  for(const s of shops){
    const near=shopSheltered(player)&&Math.abs(player.x-s.x)<3.86&&Math.abs(player.z-s.z)<3.37;
    ForestHunter.assets.updateShopkeeper(s.keeper,dt,player,near,menu.prefs.reduced);
  }
  updateShopVisuals();
}
function updateShopVisuals(){
  if(!playerObj||!shops.length)return;
  const player=playerObj.position,quality=SETTINGS.quality;
  const radius=quality==='low'?28:quality==='medium'?60:95;
  let lit=null;
  for(const s of shops){
    if(restockShop(s.inventory,runSeconds))updateShopStockLabels(s);
    const dx=player.x-s.x,dz=player.z-s.z;
    // Hysteresis prevents flicker at the detail boundary; structural meshes,
    // doors, stock, signs and NPCs are never removed by this visual LOD.
    const limit=radius+(s.mesh.userData.detailVisible?5:0),visible=dx*dx+dz*dz<limit*limit;
    if(s.mesh.userData.detailVisible!==visible){s.mesh.userData.detailVisible=visible;for(const b of s.mesh.userData.detailBatches)b.visible=visible;sceneDirty=true;}
    if(Math.abs(dx)<3.86&&Math.abs(dz)<3.37&&player.y<s.top)lit=s;
  }
  if(!shopInteriorLight)return;
  const enabled=quality!=='low'&&PERF.adaptiveLevel<2&&!!lit;
  if(shopInteriorLight.visible!==enabled||shopLightSite!==lit){
    shopInteriorLight.visible=enabled;shopLightSite=lit;
    if(lit){
      shopInteriorLight.position.set(lit.x,lit.top-.65,lit.z-.7);
      shopInteriorLight.color.setHex(ForestHunter.assets.shopArchitecture(lit.id).light);
      shopInteriorLight.updateMatrix();
    }
    sceneDirty=true;
  }
}
function updateShopInteraction(){
  const el=document.getElementById('shop-interact');if(!el)return;
  const hit=gameStarted&&!gamePaused&&!gameOver?shopInteraction():null;
  el.hidden=!hit;
  if(hit){
    const key=shopInteractKey().replace('Key','');let label;
    if(hit.kind==='product'){
      const [kind,type]=hit.key.split(':'),offer=stockOffer(P,hit.shop.inventory,kind,type);
      label=gameText('shopInspect',{key,name:shopItemName(kind,type,true),price:offer.price,stock:offer.stock,status:gameText(shopOfferReason(kind,type,offer))});
    }else{
      const message=hit.kind==='counter'?'shopKeeperTrade':hit.shop.door.blocked?'shopDoorBlocked':hit.shop.door.target===0?'shopDoorOpen':'shopDoorClose';
      label=gameText(message,{key,keeper:gameText('shopKeeper'+hit.shop.id)});
    }
    if(el.textContent!==label)el.textContent=label;
  }
}
function interactShop(){
  const hit=shopInteraction();if(!hit)return;
  if(hit.kind==='counter'||hit.kind==='product')openShop(hit.shop);
  else{const s=hit.shop,d=s.door;d.target=d.target===0||(d.blocked&&Math.abs(d.angle)<1e-8)?shopDoorOpeningTarget(s):0;d.blocked=false;}
}
function shopSheltered(p){return shops.some(s=>Math.abs(p.x-s.x)<3.86&&Math.abs(p.z-s.z)<3.37&&p.y<s.top);}
// Route ordinary pursuers around solid walls to the real front opening.
// Never teleport or waive door/wall/furniture collision; the existing swept
// movement decides whether each step can actually be taken.
function shopPursuitWaypoint(boar,pp,dist){
  if(boar.isBoss)return null;
  const p=boar.mesh.position;
  const s=shops.find(s=>Math.abs(pp.x-s.x)<3.86&&Math.abs(pp.z-s.z)<3.37&&pp.y<s.top);
  if(!s||Math.abs(p.x-s.x)>18||Math.abs(p.z-s.z)>18||shopSheltered(p))return null;
  if(dist<boar.attackRange&&!shopBlocksAttack(p,pp))return null;
  const x=p.x-s.x,z=p.z-s.z,center=.17;
  const point=(a,b)=>({x:s.x+a,z:s.z+b});
  if(z<-4.7&&Math.abs(x)<5.55)return point(x<0?-5.7:5.7,z);
  if(z<4.8&&Math.abs(x)>2)return point(x<0?-5.7:5.7,5.2);
  if(z>3.7&&Math.abs(x-center)>.09)return point(center,5.2);
  return point(center,2.9);
}
function shopBlocksAttack(from,to){
  const dx=to.x-from.x,dz=to.z-from.z;
  return shopWalls.some(w=>w.walk&&shopWallStop(from.x,from.z,dx,dz,w.box,0,0,1)<1)||shops.some(s=>{const [x,z]=doorLocal(s,from.x,from.z),[a,b]=doorVector(s.door.angle,dx,dz);return shopWallStop(x,z,a,b,_doorLocalBox,0,0,1)<1;});
}
function updateShopHud(){
  const el=document.getElementById('shop-hud');if(!el)return;
  const text=gameText('shopBalance',{cash:P.cash});
  if(el.textContent!==text)el.textContent=text;
  if(shopOpen)document.getElementById('shop-balance').textContent=text;
}
function shopName(id){return gameText('shopName'+id);}
function stowGps(immediate=false){
  gpsRequested=false;
  if(immediate&&gpsVisual&&(gpsAmount>0||gpsVisual.visible)){
    gpsAmount=0;gpsVisual.visible=false;
    const w=P.weapons[P.curWeapon];if(w?.model&&!gameOver)w.model.visible=true;
  }
}
function toggleGps(fallback=false){
  if(!gpsVisual)return;
  if(fallback){
    stowGps(true);document.body.classList.toggle('gps-fallback');updateNavigator();return;
  }
  document.body.classList.remove('gps-fallback');
  if(gpsRequested){stowGps();return;}
  const w=P.weapons[P.curWeapon];
  if(shooting||aimHeld||w?.reloading||w?.rocketVisualReload)return;
  gpsRequested=true;updateNavigator();
  if(menu.prefs.reduced)updateGpsPose(0);
}
function updateGpsPose(dt){
  if(!gpsVisual)return;
  const w=P.weapons[P.curWeapon];
  const next=gpsRequested?1:0;
  gpsAmount=menu.prefs.reduced?next:Math.max(0,Math.min(1,gpsAmount+Math.sign(next-gpsAmount)*dt*4.5));
  const eased=gpsAmount*gpsAmount*(3-2*gpsAmount);
  const wasVisible=gpsVisual.visible;
  gpsVisual.pose(eased,camera.aspect,viewBobX,viewBobY,SETTINGS.quality==='low');
  if(w?.model&&wasVisible!==gpsVisual.visible)w.model.visible=!gpsVisual.visible;
}
function updateNavigator(){
  if(!playerObj||!shops.length)return;
  const pos=playerObj.position;
  const distance=s=>Math.hypot(s.x-pos.x,s.z+4.4-pos.z);
  const shop=shops.find(s=>s.id===navigatorTarget)||shops.reduce((a,b)=>distance(a)<=distance(b)?a:b);
  const camp=gpsCamp>=0?environment.navigationCamps()[gpsCamp]:null;
  const dx=(camp?camp.x:shop.x)-pos.x,dz=(camp?camp.z:shop.z+4.4)-pos.z;
  const dist=Math.hypot(dx,dz),angle=Math.atan2(dx,-dz)+playerObj.rotation.y;
  const bearing=((angle*180/Math.PI+180)%360+360)%360-180;
  const heading=(((-playerObj.rotation.y*180/Math.PI)%360)+360)%360;
  const name=camp?gameText('navCamp',{number:gpsCamp+1}):shopName(shop.id);
  const status=gameText(dist<5?(camp?'navCampArrived':'navArrived'):Math.abs(bearing)<15?'navAhead':Math.abs(bearing)>150?'navBack':bearing<0?'navLeft':'navRight');
  const label=gameText('navDistance',{distance:Math.round(dist)});
  const headingText=String(Math.round(heading)%360).padStart(3,'0');
  const put=(id,value)=>{const el=document.getElementById(id);if(el.textContent!==value)el.textContent=value;};
  document.getElementById('navigator').dataset.target=String(camp?'camp-'+(gpsCamp+1):shop.id);
  document.getElementById('nav-arrow').style.transform='rotate('+bearing.toFixed(1)+'deg)';
  document.getElementById('nav-compass').style.transform='rotate('+(-heading).toFixed(1)+'deg)';
  put('nav-target',name);put('nav-distance',label);
  put('nav-heading',headingText+'°');put('nav-title',gameText('navTitle'));put('nav-hint',gameText('navDeviceHint'));
  put('nav-status',status);
  if(gpsVisual&&(gpsRequested||gpsAmount>0))gpsVisual.updateScreen({heading:headingText,bearing:Math.round(bearing),target:name,distance:label,status,direct:gameText('navDirect'),hint:gameText('navScreenHint')},SETTINGS.quality==='low');
}
function cycleNavigator(camps=false){
  if(!shops.length)return;
  if(camps){const count=environment.navigationCamps().length;if(count)gpsCamp=(gpsCamp+1)%count;}
  else {
    if(gpsCamp>=0){gpsCamp=-1;navigatorTarget=0;}
    else {
      updateNavigator();
      const current=Number(document.getElementById('navigator').dataset.target)||shops[0].id;
      navigatorTarget=shops[(shops.findIndex(s=>s.id===current)+1)%shops.length].id;
    }
  }
  updateNavigator();
}
function renderShop(){
  const shop=activeShop;if(!shop)return;
  if(restockShop(shop.inventory,runSeconds))updateShopStockLabels(shop);
  document.getElementById('shop-title').textContent=shopName(shop.id);
  document.getElementById('shop-subtitle').textContent=gameText('shopSpecialty'+shop.id)+' · '+gameText('shopReputation',{points:P.shopReputation,discount:shopReputationDiscount(P)});
  document.getElementById('shop-balance').textContent=gameText('shopBalance',{cash:P.cash});
  document.getElementById('shop-close').textContent=gameText('shopClose');
  document.getElementById('shop-restock').textContent=gameText('shopRestock',{seconds:Math.ceil(shop.inventory.nextRestock-runSeconds)});
  document.getElementById('shop-receipt').textContent=shopReceipt;
  const tabs=document.getElementById('shop-tabs');tabs.replaceChildren();
  for(const kind of ['all','weapon','ammo','health','sell','cart','history']){
    const b=document.createElement('button');b.type='button';b.textContent=gameText('shopCategory.'+kind);b.dataset.category=kind;
    b.setAttribute('aria-pressed',String(shopCategory===kind));if(kind==='cart')b.textContent=gameText('shopCartTab',{count:shopCart.size});b.addEventListener('click',()=>{shopCategory=kind;document.getElementById('shop-items').scrollTop=0;renderShop();document.querySelector('[data-category="'+kind+'"]').focus({preventScroll:true});});tabs.append(b);
  }
  const search=document.getElementById('shop-search');search.placeholder=gameText('shopSearch');search.setAttribute('aria-label',gameText('shopSearch'));search.value=shopQuery;search.disabled=shopCategory==='cart'||shopCategory==='history';
  search.oninput=()=>{shopQuery=search.value;renderShopItems();};
  renderShopItems();
}
function focusShopQuantity(key,delta){
  const row=document.querySelector('[data-item="'+key+'"]');
  const buttons=row?.querySelectorAll('.shop-quantity button');
  const target=buttons?.[delta<0?0:1],other=buttons?.[delta<0?1:0];
  (target&&!target.disabled?target:other&&!other.disabled?other:row?.querySelector('button:not(:disabled)')||document.getElementById('shop-close')).focus({preventScroll:true});
}
function renderShopItems(){
  const list=document.getElementById('shop-items'),scroll=list.scrollTop;
  renderShopItemsBody(list);list.scrollTop=scroll;
}
function renderShopItemsBody(list){
  list.replaceChildren();
  if(shopCategory==='history'){renderShopHistory(list);return;}
  if(shopCategory==='cart'){renderShopCart(list);return;}
  if(shopCategory==='sell'){renderShopSales(list);return;}
  function add(kind,type,label){
    if(shopCategory!=='all'&&shopCategory!==kind)return;
    if(shopQuery&&!label.toLocaleLowerCase().includes(shopQuery.trim().toLocaleLowerCase()))return;
    const inventory=activeShop.inventory,key=kind+':'+type;
    const base=stockOffer(P,inventory,kind,type);if(!base)return;
    let qty=Math.min(Math.max(1,shopQuantities.get(key)||1),Math.max(1,base.max));
    const offer=stockOffer(P,inventory,kind,type,qty);
    const row=document.createElement('article');row.className='shop-item';row.dataset.item=key;
    if(key===shopSelectedKey){row.dataset.selected='true';row.tabIndex=-1;}
    const meta=document.createElement('div');meta.className='shop-item-meta';
    const category=document.createElement('small');category.textContent=gameText('shopCategory.'+kind);
    const name=document.createElement('strong');name.textContent=label;
    const stock=document.createElement('span');stock.className='shop-stock';stock.textContent=gameText('shopStock',{count:offer.stock});
    const details=document.createElement('span');details.className='shop-details';
    if(kind==='weapon'){const w=WDEFS[type];details.textContent=gameText('shopWeaponStats',{damage:w.dmg,capacity:w.mag});}
    else if(kind==='ammo'){const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);details.textContent=w?gameText('shopReserve',{count:w.totalAmmo}):gameText('shopRequiresWeapon');}
    else details.textContent=gameText('health',{hp:Math.ceil(P.hp),max:P.maxHp});
    const priceLabel=document.createElement('span');priceLabel.className='shop-details';priceLabel.textContent=gameText('shopPrice',{price:offer.price});
    meta.append(shopPreview(kind,type),category,name,stock,details,priceLabel);
    const actions=document.createElement('div');actions.className='shop-actions';
    if(kind!=='weapon'){
      const adjust=document.createElement('div');adjust.className='shop-quantity';
      const n=document.createElement('span');n.textContent=String(qty);
      for(const delta of [-1,1]){
        const b=document.createElement('button');b.type='button';b.textContent=delta<0?'−':'+';b.setAttribute('aria-label',gameText(delta<0?'shopLess':'shopMore'));b.disabled=delta<0?qty<=1:qty>=offer.max;
        b.addEventListener('click',()=>{shopQuantities.set(key,qty+delta);renderShopItems();focusShopQuantity(key,delta);});
        if(delta<0)adjust.append(b,n);else adjust.append(b);
      }actions.append(adjust);
    }
    const button=document.createElement('button');button.type='button';
    const price=offer.price*qty;
    button.textContent=offer.available?gameText('shopBuy',{price}):gameText(shopOfferReason(kind,type,offer));
    if(!offer.available)button.title=gameText('shopPrice',{price});
    button.disabled=!offer.available;button.dataset.kind=kind;button.dataset.type=type;
    button.addEventListener('click',()=>{if(buyShopItem(kind,type,qty,offer.price)){shopReceipt=gameText('shopPurchased',{name:label,count:qty,price});shopQuantities.delete(key);renderShop();(document.querySelector('[data-kind="'+kind+'"][data-type="'+type+'"]:not(:disabled)')||document.getElementById('shop-close')).focus({preventScroll:true});}});
    const addCart=document.createElement('button');addCart.type='button';addCart.dataset.cartAdd=key;addCart.textContent=gameText('shopCartAdd');
    addCart.disabled=!offer.available||(shopCart.get(key)?.quantity||0)+qty>offer.max;
    addCart.addEventListener('click',()=>{if(addShopCart(kind,type,qty,offer.price)){shopReceipt=gameText('shopCartAdded',{name:label,count:qty});renderShop();(document.querySelector('[data-cart-add="'+key+'"]:not(:disabled)')||document.querySelector('[data-category=cart]')).focus({preventScroll:true});}});
    actions.append(button,addCart);row.append(meta,actions);list.append(row);
  }
  for(const type of Object.keys(SHOP_PRICES))if(type!=='pistol')add('weapon',type,shopItemName('weapon',type));
  for(const type of Object.keys(SHOP_AMMO)){
    const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);
    if(w||shopSelectedKey==='ammo:'+type)add('ammo',type,shopItemName('ammo',type));
  }
  add('health','medkit',shopItemName('health','medkit'));
  if(!list.children.length){const empty=document.createElement('p');empty.className='shop-empty';empty.textContent=gameText('shopEmpty');list.append(empty);}
}
function shopTradeLegal(){return !!(shopOpen&&gameStarted&&!gameOver&&gamePaused&&activeShop&&insideShop()===activeShop);}
function purchaseQuote(entries,shopId){
  if(!shopTradeLegal()||activeShop.id!==shopId)return {ok:false,reason:'shopCartInvalid'};
  const inventory={...activeShop.inventory,stock:{...activeShop.inventory.stock}};
  restockShop(inventory,runSeconds);
  return {...shopPurchasePlan(P,inventory,entries,shopId),nextRestock:inventory.nextRestock};
}
function recordShopTrade(operation,shopId,lines,total){
  shopHistory.push({sequence:++shopHistorySequence,shopId,operation,total,lines:lines.map(({kind,type,quantity,price})=>({kind,type,quantity,price}))});
  if(shopHistory.length>SHOP_HISTORY_LIMIT)shopHistory.shift();
}
function renderShopHistory(list){
  if(!shopHistory.length){const empty=document.createElement('p');empty.className='shop-empty';empty.textContent=gameText('shopHistoryEmpty');list.append(empty);return;}
  for(const entry of [...shopHistory].reverse()){
    const row=document.createElement('article');row.className='shop-history-row';row.dataset.trade=String(entry.sequence);
    const heading=document.createElement('strong');heading.textContent=gameText(entry.operation==='buy'?'shopHistoryBuy':'shopHistorySell',{sequence:entry.sequence,shop:shopName(entry.shopId),price:entry.total});row.append(heading);
    for(const line of entry.lines){
      const detail=document.createElement('span');detail.className='shop-details';
      const name=line.kind==='trophy'?gameText('shopTrophy.'+line.type):shopItemName(line.kind,line.type,line.kind==='ammo');
      detail.textContent=name+' · '+gameText('shopCartLine',{count:line.quantity,price:line.price,total:line.quantity*line.price});row.append(detail);
    }
    list.append(row);
  }
}
// Small cached catalog schematics; no WebGL renderer, scene or texture allocation.
const shopPreviewCache=new Map();
const shopPreviewShapes={
  pistol:'M10 15H46V23H29L25 39H15L19 23H10Z',
  smg:'M4 20L13 16H34V13H53V17H71V22H53L49 29H38L35 39H27L29 28H14L4 34Z M38 25H57V31H38Z',
  shotgun:'M3 32L20 21H40V16H77V20H49V25H25L10 38Z M39 23H59V29H39Z',
  rifle:'M3 32L18 19H44V15H74V20H47V24H39L42 34L35 39L29 25H24L19 35H13L16 25L7 36Z',
  sniper:'M3 33L18 21H43V16H78V20H44L40 25H30L26 35H20L22 26L7 38Z M28 11H47V15H28Z M34 25H42V35H34Z',
  crossbow:'M4 28H70V32H30L25 41H19L21 32H4Z M54 10L78 25L54 44L60 27Z M48 24H73V27H48Z',
  bazooka:'M4 15H69L78 20V28L69 33H4L9 24Z M22 33H32L30 42H23Z M48 11H58V15H48Z',
  trap:'M10 28L16 17L31 12H49L64 17L70 28L64 39H16Z M20 27L28 21H52L60 27L52 33H28Z',
  mine:'M12 30L22 21H58L68 30V36H12Z M31 16H49V21H31Z',
  medkit:'M14 13H66V39H14Z M34 18H46V23H51V30H46V35H34V30H29V23H34Z'
};
function shopPreview(kind,type){
  const key=kind+':'+type;
  if(!shopPreviewCache.has(key)){
    const shape=shopPreviewShapes[type]||'M27 12L19 24L28 38L40 43L52 38L61 24L53 12L48 25L40 30L32 25Z';
    const artwork=kind==='ammo'?'<rect x="4" y="5" width="72" height="42" rx="4" fill="#6b6546" stroke="#d3bb80"/><path d="'+shape+'" fill="#e8d8a8" transform="translate(9 4) scale(.8)"/><path d="M9 10H71" stroke="#d3bb80" stroke-width="2"/>':'<path d="'+shape+'" fill="#d8c99a" stroke="#e9d8a7" stroke-width="1" fill-rule="evenodd"/>';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50">'+artwork+'</svg>';
    shopPreviewCache.set(key,'data:image/svg+xml,'+encodeURIComponent(svg));
  }
  const img=document.createElement('img');img.className='shop-preview';img.src=shopPreviewCache.get(key);img.alt='';img.width=80;img.height=50;img.dataset.preview=key;return img;
}
function completeShopPurchase(entries,shopId){
  const plan=purchaseQuote(entries,shopId);if(!plan.ok)return false;
  // Prepare weapon state/models before any economic mutation.
  const prepared=new Map();
  try{
    for(const line of plan.lines)if(line.kind==='weapon'){
      const w=mkWeapon(line.type);if(!P.weapons.some(v=>v.type===line.type))w.model=wmodel(line.type);prepared.set(line.type,w);
    }
  }catch(error){
    for(const w of prepared.values())if(w.model)disposeObject3D(w.model,true);
    console.error('Shop weapon preparation failed',error);return false;
  }
  for(const line of plan.lines){
    if(line.kind==='weapon')acquireOwnedWeapon(line.type,prepared.get(line.type));
    else if(line.kind==='ammo')P.weapons.find(w=>w.type===line.type&&!w.assistanceOnly).totalAmmo+=line.amount;
  }
  P.hp=plan.hp;P.cash=plan.cash;Object.assign(activeShop.inventory.stock,plan.stock);activeShop.inventory.nextRestock=plan.nextRestock;
  recordShopTrade('buy',shopId,plan.lines,plan.total);
  updateShopStockLabels(activeShop);snd('pickup');updateSlots();sceneDirty=true;return true;
}
function buyShopItem(kind,type,quantity=1,quotedPrice=null){
  if(!shopTradeLegal())return false;
  const offer=stockOffer(P,activeShop.inventory,kind,type,quantity);if(!offer)return false;
  return completeShopPurchase([{kind,type,quantity,price:quotedPrice??offer.price}],activeShop.id);
}
function clearShopCart(){shopCart.clear();shopCartVersion++;}
function addShopCart(kind,type,quantity,price){
  if(!shopTradeLegal()||!Number.isSafeInteger(quantity)||quantity<1)return false;
  const key=kind+':'+type,old=shopCart.get(key),qty=(old?.quantity||0)+quantity,offer=stockOffer(P,activeShop.inventory,kind,type,qty);
  if(!offer?.available||offer.price!==price||(old&&old.price!==price))return false;
  shopCart.set(key,{kind,type,quantity:qty,price});shopCartVersion++;return true;
}
function checkoutShopCart(version,shopId){
  if(version!==shopCartVersion||!shopCart.size||!completeShopPurchase([...shopCart.values()],shopId))return false;
  clearShopCart();return true;
}
function renderShopCart(list){
  const version=shopCartVersion,shopId=activeShop.id,entries=[...shopCart.values()];
  const plan=purchaseQuote(entries,shopId),total=entries.reduce((sum,e)=>sum+e.price*e.quantity,0);
  const action=(key,fn,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=gameText(key);b.disabled=disabled;b.addEventListener('click',fn);return b;};
  const refresh=(selector,alternate)=>{renderShop();(document.querySelector(selector+':not(:disabled)')||(alternate&&document.querySelector(alternate+':not(:disabled)'))||document.querySelector('[data-category=cart]')).focus({preventScroll:true});};
  const summary=document.createElement('div');summary.className='shop-cart-summary';
  const label=document.createElement('strong');label.textContent=gameText('shopCartTotal',{price:total});summary.append(label);
  if(entries.length){
    const confirm=action('shopCartConfirm',()=>{if(checkoutShopCart(version,shopId)){shopReceipt=gameText('shopCartPurchased',{price:total});refresh('[data-category=cart]');}else{shopReceipt=gameText('shopCartInvalid');refresh('[data-category=cart]');}},!plan.ok);confirm.dataset.cartConfirm='true';summary.append(confirm);
    const clear=action('shopCartClear',()=>{clearShopCart();refresh('[data-category=cart]');});clear.dataset.cartClear='true';summary.append(clear);
    const reprice=action('shopCartReprice',()=>{for(const e of shopCart.values())e.price=stockOffer(P,activeShop.inventory,e.kind,e.type,e.quantity)?.price??e.price;shopCartVersion++;refresh('[data-cart-confirm]');},!entries.some(e=>stockOffer(P,activeShop.inventory,e.kind,e.type,e.quantity)?.price!==e.price));reprice.dataset.cartReprice='true';summary.append(reprice);
  }
  const status=document.createElement('span');status.className='shop-details';status.textContent=gameText(entries.length?(plan.ok?'shopAvailable':plan.reason):'shopCartEmpty');summary.append(status);list.append(summary);
  for(const e of entries){
    const key=e.kind+':'+e.type,offer=stockOffer(P,activeShop.inventory,e.kind,e.type,e.quantity);
    const row=document.createElement('article');row.className='shop-item shop-cart-row';row.dataset.cartItem=key;
    const meta=document.createElement('div');meta.className='shop-item-meta';
    const name=document.createElement('strong');name.textContent=shopItemName(e.kind,e.type);
    const line=document.createElement('span');line.className='shop-details';line.textContent=gameText('shopCartLine',{count:e.quantity,price:e.price,total:e.price*e.quantity});
    const status=document.createElement('span');status.className='shop-stock';status.textContent=gameText(offer?.price!==e.price?'shopCartPriceChanged':offer?.available?'shopAvailable':offer?shopOfferReason(e.kind,e.type,offer):'shopUnavailable');meta.append(shopPreview(e.kind,e.type),name,line,status);
    const actions=document.createElement('div');actions.className='shop-actions';
    for(const delta of [-1,1]){const b=action(delta<0?'shopLess':'shopMore',()=>{e.quantity+=delta;shopCartVersion++;refresh('[data-cart-item="'+key+'"] [data-cart-delta="'+delta+'"]','[data-cart-item="'+key+'"] [data-cart-delta="'+(-delta)+'"]');},delta<0?e.quantity<=1:e.quantity>=(offer?.max||0));b.textContent=delta<0?'−':'+';b.setAttribute('aria-label',gameText(delta<0?'shopLess':'shopMore'));b.dataset.cartDelta=String(delta);actions.append(b);}
    const remove=action('shopCartRemove',()=>{shopCart.delete(key);shopCartVersion++;refresh('[data-cart-confirm]');});remove.dataset.cartRemove=key;actions.append(remove);row.append(meta,actions);list.append(row);
  }
}
function currentSaleOffer(kind,type,quantity=1){
  return shopSaleOffer(P,kind,type,quantity,{equipmentBlocked:unlimitedArsenalActive,activeDeployables:(type==='trap'||type==='mine')&&countDeployables(type)>0});
}
function sellShopItem(kind,type,quantity=1){
  if(!shopOpen||!gameStarted||gameOver||!gamePaused||insideShop()!==activeShop)return false;
  const inventory=activeShop.inventory;
  if(restockShop(inventory,runSeconds))updateShopStockLabels(activeShop);
  const offer=currentSaleOffer(kind,type,quantity);if(!offer?.available)return false;
  if(kind!=='trophy'&&!returnShopStock(inventory,kind,type,quantity))return false;
  if(kind==='weapon'){
    const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);
    if(!w||w.type==='pistol')return false;
    if(w===P.weapons[P.curWeapon])switchWeapon(0);
    const current=P.weapons[P.curWeapon];
    camera.remove(w.model);disposeObject3D(w.model,true);
    P.weapons.splice(P.weapons.indexOf(w),1);P.curWeapon=P.weapons.indexOf(current);
  }else if(kind==='ammo'){
    const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);
    if(!w)return false;
    w.totalAmmo-=offer.amount*quantity;
  }else if(kind==='trophy'){
    P.trophies[type]-=quantity;addShopReputation(P,quantity);
  }else return false;
  P.cash+=offer.price*quantity;recordShopTrade('sell',activeShop.id,[{kind,type,quantity,price:offer.price}],offer.price*quantity);updateShopStockLabels(activeShop);snd('pickup');updateSlots();sceneDirty=true;return true;
}
function renderShopSales(list){
  function add(kind,type,label){
    if(shopQuery&&!label.toLocaleLowerCase().includes(shopQuery.trim().toLocaleLowerCase()))return;
    const key='sell:'+kind+':'+type,base=currentSaleOffer(kind,type);
    if(!base)return;
    const qty=Math.min(Math.max(1,shopQuantities.get(key)||1),Math.max(1,base.max));
    const offer=currentSaleOffer(kind,type,qty);
    const row=document.createElement('article');row.className='shop-item shop-sale-item';row.dataset.item=key;
    const meta=document.createElement('div');meta.className='shop-item-meta';
    const name=document.createElement('strong');name.textContent=label;
    const stock=document.createElement('span');stock.className='shop-stock';stock.textContent=gameText('shopSaleOwned',{count:offer.owned});
    const details=document.createElement('span');details.className='shop-details';details.textContent=gameText(kind==='weapon'?'shopSaleWeaponNote':kind==='ammo'?'shopSaleAmmoNote':'shopSaleTrophyNote',{count:offer.amount});
    const price=document.createElement('span');price.className='shop-details';price.textContent=gameText('shopPrice',{price:offer.price});
    meta.append(shopPreview(kind,type),name,stock,details,price);
    const actions=document.createElement('div');actions.className='shop-actions';
    if(kind!=='weapon'){
      const adjust=document.createElement('div');adjust.className='shop-quantity';
      const n=document.createElement('span');n.textContent=String(qty);
      for(const delta of [-1,1]){
        const b=document.createElement('button');b.type='button';b.textContent=delta<0?'−':'+';b.setAttribute('aria-label',gameText(delta<0?'shopLess':'shopMore'));b.disabled=delta<0?qty<=1:qty>=offer.max;
        b.addEventListener('click',()=>{shopQuantities.set(key,qty+delta);renderShopItems();focusShopQuantity(key,delta);});
        if(delta<0)adjust.append(b,n);else adjust.append(b);
      }actions.append(adjust);
    }
    const b=document.createElement('button');b.type='button';b.dataset.saleKind=kind;b.dataset.saleType=type;
    b.disabled=!offer.available;b.textContent=gameText(offer.available?'shopSell':offer.reason||'shopSaleUnavailable',{price:offer.price*qty});
    b.addEventListener('click',()=>{if(sellShopItem(kind,type,qty)){shopReceipt=gameText('shopSold',{name:label,count:qty,price:offer.price*qty});shopQuantities.delete(key);renderShop();(document.querySelector('[data-sale-kind="'+kind+'"][data-sale-type="'+type+'"]:not(:disabled)')||document.getElementById('shop-close')).focus({preventScroll:true});}});
    actions.append(b);row.append(meta,actions);list.append(row);
  }
  for(const w of P.weapons)if(!w.assistanceOnly){
    if(w.type!=='pistol')add('weapon',w.type,shopItemName('weapon',w.type));
    add('ammo',w.type,shopItemName('ammo',w.type,true));
  }
  for(const type of Object.keys(SHOP_TROPHIES))add('trophy',type,gameText('shopTrophy.'+type));
  if(!list.children.length){const empty=document.createElement('p');empty.className='shop-empty';empty.textContent=gameText('shopEmpty');list.append(empty);}
}
function openShop(shop){
  if(!gameStarted||gamePaused||gameOver||isUpgradeOpen())return;
  const hit=shopInteraction();
  if(hit?.shop!==shop||!['counter','product'].includes(hit.kind))return;
  shopSelectedKey=hit.kind==='product'?hit.key:null;
  shopCategory="all";shopQuery="";shopReceipt="";shopQuantities.clear();clearShopCart();
  activeShop=shop;shopOpen=true;gamePaused=true;resetCombatInput();unlockedResume=false;
  ForestHunter.assets.shopkeeperTrade(shop.keeper,true,menu.prefs.reduced);sceneDirty=true;
  if(document.pointerLockElement)document.exitPointerLock();
  document.getElementById('shop-screen').hidden=false;
  renderShop();updateShopInteraction();updateCursorState();
  const selected=document.querySelector('#shop-items [data-selected="true"]');
  if(selected){selected.scrollIntoView({block:'nearest'});(selected.querySelector('[data-kind]:not(:disabled)')||selected).focus({preventScroll:true});}
  else document.getElementById('shop-close').focus();
}
function closeShop(){
  if(!shopOpen)return;
  // Keep the position, orientation and movement state when leaving the UI.
  ForestHunter.assets.shopkeeperTrade(activeShop.keeper,false,menu.prefs.reduced);
  shopOpen=false;activeShop=null;shopSelectedKey=null;clearShopCart();document.getElementById('shop-screen').hidden=true;
  updateNavigator();sceneDirty=true;
  requestPointerLockSafe(true);
}
function isUpgradeOpen(){
  return document.getElementById('upgrade-screen').style.display==='flex';
}
function actionActive(action){
  const aliases={up:['ArrowUp'],down:['ArrowDown'],left:['ArrowLeft'],right:['ArrowRight'],run:menu.prefs.keys.run==='ShiftLeft'?['ShiftRight']:[]};
  return Boolean(keys[menu.prefs.keys[action]]||(aliases[action]||[]).some(k=>keys[k]));
}
function setAimState(held){
  if(held)stowGps(true);
  aimHeld=held;
  const weapon=P.weapons[P.curWeapon];
  P.aiming=Boolean(held&&weapon&&!weapon.deployable);
  if(!camera)return;
  camera.fov=P.aiming?weapon.zoom:75;
  if(!P.aiming)weapon?.model?.hideScopeReticle?.();
  camera.updateProjectionMatrix();
}
function resetCombatInput(){
  stowGps(true);
  keys={};
  shooting=false;
  shootOnce=false;
  jumpQueued=false;
  setAimState(false);
  if(camera){camera.position.x=0;camera.position.y=0;}
  viewBobX=0;viewBobY=0;
}
function updateCursorState(){
  updateShopInteraction();
  const showCursor=!gameStarted||gamePaused||(!gameOver&&unlockedResume)||isUpgradeOpen()||(gameOver&&!deathCinematic);
  document.body.classList.toggle('menu-open',showCursor);
  document.body.classList.toggle('gameplay-active',gameStarted&&!showCursor);
  if(renderer&&renderer.domElement)renderer.domElement.style.cursor=showCursor?'default':'none';
}
function resumeAfterLock(withoutLock=false){
  clearTimeout(lockTimer);lockPending=false;lockViaEscape=false;gamePaused=false;unlockedResume=withoutLock;
  document.getElementById('pause-screen').style.display='none';
  document.getElementById('menu-status').textContent='';
  const toast=document.getElementById('menu-toast');
  if(withoutLock)menu.toast('Щёлкните по игре для захвата курсора.');
  else if(toast.dataset.escapeHint==='1')toast.hidden=true;
  toast.dataset.escapeHint=withoutLock?'1':'0';
  processUpgradeQueue();updateCursorState();
}
function pointerLockFailed(requestId=lockRequestId){
  if(!lockPending||requestId!==lockRequestId||document.pointerLockElement===renderer?.domElement)return;
  const viaEscape=lockViaEscape;
  clearTimeout(lockTimer);lockPending=false;lockViaEscape=false;
  if(gameStarted&&!gameOver&&!isUpgradeOpen()){
    if(viaEscape){resumeAfterLock(true);return;}
    setPaused(true,false);
    document.getElementById('menu-status').textContent='Не удалось захватить мышь. Нажмите «Продолжить охоту», чтобы повторить.';
    menu.toast('Захват мыши недоступен. Охота приостановлена.');
  }
}
function requestPointerLockSafe(viaEscape=false){
  if(!renderer||!renderer.domElement||gameOver||isUpgradeOpen())return;
  if(document.pointerLockElement===renderer.domElement){resumeAfterLock();return;}
  if(lockPending)return;
  const requestId=++lockRequestId;
  lockViaEscape=viaEscape;unlockedResume=false;
  lockPending=true;gamePaused=true;resetCombatInput();updateCursorState();
  lockTimer=setTimeout(()=>pointerLockFailed(requestId),1800);
  try{
    const result=renderer.domElement.requestPointerLock();
    if(result&&typeof result.catch==='function')result.catch(()=>pointerLockFailed(requestId));
  }catch(e){pointerLockFailed(requestId);}
}
function setPaused(paused,requestLock=true,viaEscape=false){
  if(!gameStarted||gameOver||isUpgradeOpen())return;
  const ps=document.getElementById('pause-screen');
  if(paused){
    clearTimeout(lockTimer);lockPending=false;lockViaEscape=false;unlockedResume=false;gamePaused=true;
    if(document.getElementById('menu-toast').dataset.escapeHint==='1'){document.getElementById('menu-toast').hidden=true;document.getElementById('menu-toast').dataset.escapeHint='0';}
    document.getElementById('menu-status').textContent='';
    resetCombatInput();ps.style.display='flex';
    const w=P.weapons[P.curWeapon];
    document.getElementById('pw').textContent=w?`Оружие: ${w.name}`:'Оружие: нет';
    menu.pauseStats(P,SETTINGS.difficulty,runSeconds,runContracts);
    if(document.pointerLockElement)document.exitPointerLock();
    menu.focus('resume-btn');
  }else if(requestLock){
    if(document.getElementById('menu-status').textContent)document.getElementById('menu-toast').hidden=true;
    document.getElementById('menu-status').textContent='';
    requestPointerLockSafe(viaEscape);
  }
  updateCursorState();
}
function togglePause(){
  setPaused(!gamePaused,true);
}
function readBestScore(){
  const value=readJson('forestHunterBest',null);
  if(value&&Number.isFinite(value.score))return {score:value.score||0,kills:value.kills||0,level:value.level||1};
  return {score:0,kills:0,level:1};
}
function saveBestScore(score,kills,level){
  const old=readBestScore();
  const best=score>old.score?{score,kills,level}:old;
  writeJson('forestHunterBest',best);
  return best;
}
function updateRecordText(){menu.refreshRecords();}
async function toggleFullscreen(){
  try{
    if(!document.fullscreenElement)await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  }catch(e){menu.toast('Полноэкранный режим недоступен в этом браузере');}
}
function updateFullscreenButtons(){
  document.querySelectorAll('.fullscreen-btn').forEach(btn=>{btn.textContent=document.fullscreenElement?'Выйти из полного экрана':'На весь экран';});
}

function loadSavedSettings(){
  const saved=readJson(SETTINGS_STORAGE_KEY,null);
  if(!saved)return;
  if(DIFFICULTIES[saved.difficulty]){SETTINGS.difficulty=saved.difficulty;SETTINGS.diff=DIFFICULTIES[saved.difficulty];}
  if(isGraphicsQuality(saved.quality))SETTINGS.quality=saved.quality;
  if(Number.isFinite(saved.sensitivity))SETTINGS.sensitivity=Math.max(.0012,Math.min(.0036,saved.sensitivity));
  if(Number.isFinite(saved.volume))SETTINGS.volume=Math.max(0,Math.min(1,saved.volume));
}
function saveSettings(){
  writeJson(SETTINGS_STORAGE_KEY,{difficulty:SETTINGS.difficulty,quality:SETTINGS.quality,sensitivity:SETTINGS.sensitivity,volume:SETTINGS.volume});
}
function applyAdaptiveVisualBudget(){
  if(!renderer||!environment)return;
  environment.applyVisualBudget({
    renderer,quality:SETTINGS.quality,adaptiveLevel:PERF.adaptiveLevel,
    devicePixelRatio:window.devicePixelRatio||1,width:window.innerWidth,height:window.innerHeight,
    sunLight
  });
  updateShopVisuals();sceneDirty=true;
}
function resetFrameSampling(){
  frameMeter.reset();PERF.sampling=false;PERF.lastFps=null;PERF.slowWindows=0;PERF.fastWindows=0;
  const label=document.getElementById('fps-indicator');if(label&&label.textContent!=='FPS —')label.textContent='FPS —';
}
function updateAdaptivePerformance(rawDt){
  if(!PERF.sampling){PERF.sampling=true;return;}
  const sample=frameMeter.observe(rawDt);if(!sample)return;
  PERF.lastFps=sample.fps;
  const previous=PERF.adaptiveLevel;
  const next=stepAdaptiveWindow({level:previous,slow:PERF.slowWindows,fast:PERF.fastWindows},sample.fps);
  PERF.slowWindows=next.slow;PERF.fastWindows=next.fast;
  if(next.level!==previous){
    PERF.adaptiveLevel=next.level;applyAdaptiveVisualBudget();
    addFeed(gameMessage(next.level>previous?'adaptiveLower':next.level===0?'adaptiveRestore':'adaptivePartialRestore'),2600);
  }
}
function updateMenuBackground(){
  document.body.classList.toggle('ui-live-background',Boolean(!gameStarted&&previewCamera&&menu.prefs.liveBackground&&!menu.prefs.reduced&&SETTINGS.quality!=='low'&&!matchMedia('(prefers-reduced-motion: reduce)').matches));
}
function setQuality(value,notify=false){
  value=normalizeGraphicsQuality(value);
  SETTINGS.quality=value;updateMenuBackground();
  if(notify){PERF.adaptiveLevel=0;resetFrameSampling();}
  if(!renderer)return;
  // Preserve color and visibility across quality/adaptive transitions.
  renderer.toneMappingExposure=1.02;
  applyAdaptiveVisualBudget();
  const vignette=document.getElementById('cinematic-vignette');if(vignette)vignette.style.opacity=value==='low' ? .55 : 1;
  if(notify)addFeed(gameMessage('qualityChanged',{quality:gameMessage('quality.'+value)}));
}
function syncSettingControls(source){
  const cls=source.className.split(' ').find(c=>c.endsWith('-select')||c.endsWith('-range'));
  if(!cls)return;
  document.querySelectorAll('.'+cls).forEach(el=>{if(el!==source)el.value=source.value;});
}
function applySettingControl(el,notify=false){
  syncSettingControls(el);
  if(el.classList.contains('difficulty-select')){
    if(gameStarted){el.value=SETTINGS.difficulty;return;}
    SETTINGS.difficulty=el.value;SETTINGS.diff=DIFFICULTIES[el.value]||DIFFICULTIES.normal;
  }
  if(el.classList.contains('quality-select')){setQuality(el.value,notify);document.querySelectorAll('.quality-select').forEach(control=>control.value=SETTINGS.quality);}
  if(el.classList.contains('sensitivity-range')){
    SETTINGS.sensitivity=0.002*(Number(el.value)/100);
    document.querySelectorAll('.sensitivity-value').forEach(v=>v.textContent=el.value+'%');
  }
  if(el.classList.contains('volume-range')){
    SETTINGS.volume=Number(el.value)/100;
    audio.setVolume(SETTINGS.volume);
    document.querySelectorAll('.volume-value').forEach(v=>v.textContent=el.value+'%');
  }
  saveSettings();
}
function initSettingsControls(){
  document.querySelectorAll('.difficulty-select').forEach(el=>el.value=SETTINGS.difficulty);
  document.querySelectorAll('.quality-select').forEach(el=>el.value=SETTINGS.quality);
  const sens=Math.round(SETTINGS.sensitivity/.002*100);
  const vol=Math.round(SETTINGS.volume*100);
  document.querySelectorAll('.sensitivity-range').forEach(el=>el.value=String(sens));
  document.querySelectorAll('.volume-range').forEach(el=>el.value=String(vol));
  document.querySelectorAll('.difficulty-select,.quality-select,.sensitivity-range,.volume-range').forEach(el=>{
    const evt=el.tagName==='SELECT'?'change':'input';
    el.addEventListener(evt,()=>applySettingControl(el,gameStarted));
  });
  document.querySelectorAll('#start-settings select,#start-settings input').forEach(el=>applySettingControl(el,false));
}
function spawnInitialBoars(){
  const count=Math.min(CFG.startBoars,boarCap(P.level,CFG,SETTINGS.diff.capBonus));
  for(let i=0;i<count;i++){
    const pos=findSafeSpawn(playerObj.position,32,54,24);
    if(!pos)break; // Later regular spawns replenish the population.
    boars.push(new Boar(pos,1,false,chooseVariant(P.level,Math.random())));
  }
}

// ===== INIT =====
function init(){
  cacheDom();
  loadSavedSettings();
  initSettingsControls();
  menu.init({isStarted:()=>gameStarted,fullscreen:toggleFullscreen,updateFullscreen:updateFullscreenButtons,resetSettings:()=>{document.querySelectorAll('#start-settings select,#start-settings input').forEach(el=>{if(el.classList.contains('difficulty-select')&&gameStarted)return;el.value=el.classList.contains('difficulty-select')?'normal':el.classList.contains('quality-select')?'medium':el.classList.contains('sensitivity-range')?'100':'70';applySettingControl(el,false);});},sound:()=>{audio.resume();snd('ui');},resumeAudio:()=>audio.resume(),preferencesChanged:p=>{audio.setChannelVolume('effects',p.effectVolume/100);audio.setChannelVolume('interface',p.interfaceVolume/100);audio.setChannelVolume('music',p.musicVolume/100);updateMenuBackground();applyGameLanguage(p.language);applyArsenalPreference();}});
  updateRecordText();
  updateFullscreenButtons();
  initRuntimeCache();
  initAudio();
  clock=new THREE.Clock();
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0xa0aaa4);
  scene.fog=new THREE.FogExp2(0xa0aaa4,0.0105);

  camera=new THREE.PerspectiveCamera(75,window.innerWidth/window.innerHeight,0.1,800);
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',precision:'highp'});
  renderer.setSize(window.innerWidth,window.innerHeight,false);
  renderer.domElement.style.width='100%';
  renderer.domElement.style.height='100%';
  renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  document.getElementById('gc').appendChild(renderer.domElement);

  // Lights
  const amb=new THREE.AmbientLight(0xa2adb0,.26);scene.add(amb);
  const hemi=new THREE.HemisphereLight(0xc4d9e8,0x77705a,.72);scene.add(hemi);
  sunLight=new THREE.DirectionalLight(0xffdfaa,1.12);
  sunLight.position.set(90,58,60);sunLight.castShadow=false;
  sunLight.shadow.camera.left=-36;sunLight.shadow.camera.right=36;
  sunLight.shadow.camera.top=36;sunLight.shadow.camera.bottom=-36;
  sunLight.shadow.camera.near=20;sunLight.shadow.camera.far=220;
  sunLight.shadow.mapSize.set(1024,1024);sunLight.shadow.bias=-0.00035;sunLight.shadow.normalBias=.035;
  scene.add(sunLight);scene.add(sunLight.target);
  const fill=new THREE.DirectionalLight(0x91b4d2,.20);fill.position.set(-80,55,-60);scene.add(fill);
  environment=createEnvironmentSystem({
    THREE,scene,CFG,VISUAL_MAX,structureBoxes,renderer,
    registerTree:_regTree,prepareShops:createShops,shopFootprint,
    registerPropMesh:mesh=>_propMeshes.push(mesh),
    registerShootableProp:prop=>shootableProps.push(prop),
    getPlayer:()=>playerObj,
    getSunLight:()=>sunLight,getReducedMotion:()=>menu.prefs.reduced,weatherLights:{hemi,ambient:amb,fill}
  });
  environment.createSkyEnvironment();

  playerObj=new THREE.Object3D();
  playerObj.position.set(0,CFG.playerHeight,0);
  playerObj.add(camera); scene.add(playerObj);

  precacheAssets();
  FX._init();
  environment.createWorld();
  // One non-shadow-casting warm fixture, only active in a nearby interior.
  shopInteriorLight=new THREE.PointLight(0xffe6bf,.82,8.5,1.5);
  shopInteriorLight.name='shop-interior-light';shopInteriorLight.visible=false;shopInteriorLight.matrixAutoUpdate=false;scene.add(shopInteriorLight);
  playerObj.position.y=environment.groundHeight(playerObj.position.x,playerObj.position.z)+CFG.playerHeight;P.onGround=true;
  environment.initWeather();
  setQuality(SETTINGS.quality,false);
  previewCamera=new THREE.PerspectiveCamera(54,window.innerWidth/window.innerHeight,.1,800);
  updateMenuBackground();
  addWeapon('pistol');
  gpsVisual=ForestHunter.assets.createNavigatorVisual(THREE,P.weapons[0].model);camera.add(gpsVisual);
  updateSlots();

  // Первые противники создаются после выбора сложности и нажатия «Начать охоту».


  // Spawn intervals
  setInterval(()=>{
    if(gameStarted&&!gamePaused&&!gameOver&&boars.length>0&&Math.random()<0.4){
      const alive=boars.filter(b=>!b.dead&&!b.removed);
      if(alive.length>0)snd('grunt');
    }
  },5000);

  // Events
  document.addEventListener('mousemove',e=>{
    if(!gameStarted||gamePaused||gameOver)return;
    if(document.pointerLockElement!==renderer.domElement&&!unlockedResume)return;
    const sens=SETTINGS.sensitivity;
    playerObj.rotation.y-=e.movementX*sens;
    camera.rotation.x-=e.movementY*sens;
    weaponSwayX=menu.prefs.reduced?0:Math.max(-.035,Math.min(.035,-e.movementX*.00028));
    weaponSwayY=menu.prefs.reduced?0:Math.max(-.025,Math.min(.025,e.movementY*.00022));
    camera.rotation.x=Math.max(-Math.PI/2,Math.min(Math.PI/2,camera.rotation.x));
  });
  document.addEventListener('pointerlockchange',()=>{
    updateCursorState();
    if(document.pointerLockElement===renderer.domElement){
      if(shopOpen){document.exitPointerLock();return;}
      if(lockPending){resumeAfterLock();}else if(gamePaused||gameOver||isUpgradeOpen()){document.exitPointerLock();}else if(unlockedResume){resumeAfterLock();}
      return;
    }
    // An unlock notification is not a failed request. Only an explicit
    // pointerlockerror, rejected promise or timeout can fail a pending lock.
    if(lockPending)return;
    if(gameStarted&&!gameOver&&!gamePaused&&!isUpgradeOpen()&&!unlockedResume){nativeUnlockAt=performance.now();setPaused(true,false);}
  });
  document.addEventListener('pointerlockerror',()=>pointerLockFailed());
  document.addEventListener('keydown',e=>{
    if(menu.dialogOpen()||e.defaultPrevented)return;
    if(shopOpen){
      if(e.code==='Escape'&&!e.repeat){e.preventDefault();closeShop();}
      if(e.code==='Tab'){
        const items=[...document.querySelectorAll('#shop-screen button:not(:disabled),#shop-search:not(:disabled)')];
        if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus();}
        else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}
      }
      return;
    }
    if(isUpgradeOpen()){
      if(!upgradeChoiceArmed||e.repeat){if(e.code==='Enter'||e.code==='Space'||/^Digit[1-5]$/.test(e.code))e.preventDefault();return;}
      const cards=[...document.querySelectorAll('#uopts button:not(:disabled)')];
      const i=cards.indexOf(document.activeElement);
      if(/^Digit[1-5]$/.test(e.code)){e.preventDefault();cards[Number(e.code.slice(-1))-1]?.click();}
      else if(e.code==='ArrowRight'||e.code==='ArrowLeft'){e.preventDefault();cards[(Math.max(0,i)+(e.code==='ArrowRight'?1:cards.length-1))%cards.length]?.focus();}
      return;
    }
    if(e.code==='Escape'){
      e.preventDefault();
      if(!gameStarted||gameOver||isUpgradeOpen())return;
      if(e.repeat)return;
      if(!gamePaused||lockPending){setPaused(true,false);return;}
      // The browser may deliver its unlock notification before keydown.
      // Ignore that same gesture, not a fresh press once pause has settled.
      if(performance.now()-nativeUnlockAt<250)return;
      if(document.getElementById('pause-screen').style.display==='flex')setPaused(false,true,true);
      return;
    }
    if(!gameStarted||gameOver||gamePaused||(document.pointerLockElement!==renderer.domElement&&!unlockedResume))return;
    if(e.code==="F2"){e.preventDefault();if(!e.repeat)cycleNavigator(e.shiftKey);return;}
    if(e.code==="F3"){e.preventDefault();if(!e.repeat)toggleGps(e.shiftKey);return;}
    if(e.code===shopInteractKey()){e.preventDefault();if(!e.repeat)interactShop();return;}
    keys[e.code]=true;
    if(menu.keyAction(e.code)==='jump'&&!e.repeat){e.preventDefault();jumpQueued=true;}
    if(menu.keyAction(e.code)==='reload'||(e.code==='KeyK'&&menu.prefs.keys.reload==='KeyR'&&!menu.keyAction(e.code)))reload();
    if(e.code>='Digit1'&&e.code<='Digit9')switchWeapon(parseInt(e.code[5])-1);
  });
  document.addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='Escape')nativeUnlockAt=-Infinity;});
  document.addEventListener('mousedown',e=>{
    if(!gameStarted||gamePaused||gameOver)return;
    if(document.pointerLockElement!==renderer.domElement){requestPointerLockSafe();updateCursorState();return;}
    if(e.button===0&&!shooting){
      shooting=true;shootOnce=true;
      // A quick click may begin and end between two animation frames.
      // The weapon gate still enforces reload, magazine and fire interval.
      shoot();
    }
    if(e.button===2)setAimState(true);
  });
  document.addEventListener('wheel',e=>{
    if(!gameStarted||gamePaused||gameOver||(document.pointerLockElement!==renderer.domElement&&!unlockedResume)||P.weapons.length<2)return;
    e.preventDefault();
    const dir=e.deltaY>0?1:-1;
    const next=(P.curWeapon+dir+P.weapons.length)%P.weapons.length;
    switchWeapon(next);
  },{passive:false});
  document.addEventListener('mouseup',e=>{
    if(e.button===0){shooting=false;shootOnce=false;}
    if(e.button===2)setAimState(false);
  });
  document.addEventListener('contextmenu',e=>{if(gameStarted&&!gamePaused&&!gameOver)e.preventDefault();});
  document.getElementById('start-btn').addEventListener('click',()=>{
    if(gameStarted)return;
    document.getElementById('start-screen').style.display='none';
    document.getElementById('hud').style.display='block';
    gameStarted=true;updateMenuBackground();
    gamePaused=true;
    applyArsenalPreference();
    updateCursorState();
    spawnInitialBoars();
    updateNavigator();
    startNewContract();
    resetCombatInput();
    requestPointerLockSafe();
    audio.resume();
  });
  document.getElementById('shop-close').addEventListener('click',closeShop);
  document.getElementById('resume-btn').addEventListener('click',()=>setPaused(false,true));
  document.getElementById('new-hunt-btn').addEventListener('click',()=>{try{sessionStorage.setItem('forestHunterOpenHunt','1');}catch(e){}location.reload();});
  document.getElementById('death-home-btn').addEventListener('click',()=>location.reload());
  document.querySelectorAll('.fullscreen-btn').forEach(btn=>btn.addEventListener('click',toggleFullscreen));
  document.addEventListener('fullscreenchange',updateFullscreenButtons);
  window.addEventListener('blur',()=>{if(gameStarted&&!gamePaused&&!gameOver&&!isUpgradeOpen())setPaused(true,false);else resetCombatInput();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&gameStarted&&!gamePaused&&!gameOver&&!isUpgradeOpen())setPaused(true,false);});
  window.addEventListener('resize',()=>{
    camera.aspect=window.innerWidth/window.innerHeight;
    camera.updateProjectionMatrix();
    if(previewCamera){previewCamera.aspect=camera.aspect;previewCamera.updateProjectionMatrix();}
    applyAdaptiveVisualBudget();sceneDirty=true;
  });

  updateCursorState();menu.focus('hunt-btn');
  try{if(sessionStorage.getItem('forestHunterOpenHunt')){sessionStorage.removeItem('forestHunterOpenHunt');menu.open('hunt',document.getElementById('hunt-btn'));}}catch(e){}
  animate();
  document.documentElement.dataset.forestBoot='ready';
}

let _frameN=0;
function animate(){
  requestAnimationFrame(animate);
  _frameN++;
  const rawDt=clock.getDelta(),dt=Math.min(rawDt,0.1);
  const active=gameStarted&&!gamePaused&&!gameOver;
  if(!active&&PERF.sampling)resetFrameSampling();
  if(active){
    runSeconds+=dt;
    if(bossSpawnPending&&runSeconds>=bossSpawnAt){bossSpawnPending=false;bossSpawnAt=0;spawnBoss();}
    if(contract?.completed&&runSeconds>=contract.nextAt)startNewContract();
    updateCombo(dt);
    spawnTimer+=dt*1000;
    if(spawnTimer>=CFG.respawnDelay*SETTINGS.diff.spawnMult){spawnTimer=0;spawnBoar();}
    updateShopDoors(dt);
    updatePlayer(dt);
    updateShopkeepers(dt);
    updateAdaptivePerformance(rawDt);
    updateViewMotion(dt);
    environment.updateEnvironmentVisuals(dt);
    const pp=playerObj.position;
    for(let i=boars.length-1;i>=0&&!gameOver;i--){if(!boars[i].removed)boars[i].update(dt,pp);}
    if(!gameOver&&!gamePaused){
      if(P.radar&&_frameN%4===0)updateRadarDots();
      FX.update(dt);
      advanceRockets(dt);
    }
    // A lethal attack or rocket impact ends simulation for this frame.
    if(!gameOver&&!gamePaused){
      for(let i=pickups.length-1;i>=0;i--){
        const p=pickups[i];
        p.update(dt);
        if(p.age>CFG.pickupLifetime&&supportDistanceSq(pp,p.mesh.position,relativeHeight(pp),p.mesh.position.y-p.supportY)>900)removePickupAt(i);
      }
      updateDeployables(dt);
      updateReloads(dt);
      if(_frameN%2===0)environment.updateCampfires(performance.now()*0.003);
      // Shoot handling
      const w=P.weapons[P.curWeapon];
      if(shooting&&w){
        if(w.auto)shoot();
        else if(shootOnce)shoot();
      }
      checkPickups();
      updateShopHud();
      if(_frameN%4===0){updateHUD();updateNavigator();}
      updateShopInteraction();
      if(_frameN%30===0&&menu.prefs.fps){const label=document.getElementById('fps-indicator');const text=PERF.lastFps===null?'FPS —':'FPS '+Math.round(PERF.lastFps);if(label.textContent!==text)label.textContent=text;}
    }
  }
  if(deathCinematic)updateDeathCinematic(dt);
  const mode=sceneRenderMode({started:gameStarted,paused:gamePaused,over:gameOver,cinematic:Boolean(deathCinematic),preview:Boolean(document.body.classList.contains('ui-live-background')&&previewCamera)});
  if(mode!==lastSceneMode){sceneDirty=true;lastSceneMode=mode;}
  if(mode==='preview'){
    const now=performance.now();if(sceneDirty||now-lastPreviewFrame>=83){lastPreviewFrame=now;previewClock+=.0025;
      previewCamera.position.set(26+Math.sin(previewClock)*5,6.4,39+Math.cos(previewClock)*5);
      previewCamera.lookAt(-12,2,-20);renderer.render(scene,previewCamera);sceneDirty=false;
    }
  }else if(mode==='live'||(mode==='static'&&sceneDirty)){
    withShopViewClearance(()=>{environment.renderFrame(camera);sceneDirty=false;});
  }
}

init();
}
