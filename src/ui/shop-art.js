// Artwork is shared by the picker, item details and cart. Create it only on a counter visit.
(()=>{
'use strict';
const G=ForestHunter.game;
const assets={};
for(const name of ['sword','sword-alpha',...Object.keys(G.SHOP_PRICES)])assets[name]='src/assets/hud-icons/'+name+'.png';
for(const name of ['armor','explode','mag','reload'])assets[name]='src/assets/upgrade-icons/'+name+'.png';
const icon=(name,cl='')=>'<svg aria-hidden="true" class="i '+cl+'"><use href="#ar-'+name+'"/></svg>';
const picture=(key,cl='')=>'<img alt="" draggable="false" class="shop-preview product '+key+' '+cl+'" src="'+assets[key]+'">';
const vector=(svg)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="520" height="264" viewBox="0 0 260 132">'+svg+'</svg>');
assets.gps=vector(`<g transform="translate(130 66) rotate(9)">
  <rect x="-34" y="-65" width="17" height="27" rx="6" fill="#222c26"/>
  <rect x="-41" y="-58" width="82" height="118" rx="12" fill="#252c26" stroke="#131d19" stroke-width="5"/>
  <rect x="-35" y="-54" width="70" height="108" rx="8" fill="#485447" stroke="#98a082" stroke-width="2"/>
  <rect x="-30" y="-44" width="60" height="71" rx="4" fill="#98c39b" stroke="#121e1d" stroke-width="5"/>
  <path d="M-27 4L-4-7 11 0 27-9V24H-27Z" fill="#417865"/><path d="M-27-23L2-16 9 2 27 9" stroke="#fcefaa" stroke-width="4" fill="none"/>
  <path d="M-8 7L0-17 9 7 0 2Z" fill="#0c8ce1" stroke="white" stroke-width="2"/>
  <circle cy="41" r="10" fill="#d48633" stroke="#172320" stroke-width="4"/><path d="M-28 41h13m30 0h13" stroke="#1b231e" stroke-width="10"/>
</g>`);
function metal(id,stops,vertical=false){
  return '<linearGradient id="'+id+'" '+(vertical?'x2="0" y2="1"':'')+'>'+stops.split(' ').map((color,i,colors)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="#'+color+'"/>').join('')+'</linearGradient>';
}
const palette='<defs>'+metal('brass','684524 db9d50 fff1bd dfa85b a26b35 5c3821 cf9257')+metal('cu','58321b bd6a37 f1b977 b76a39 693421 c06f3e')+metal('red','782114 e24a2d f1754a b83422 781e16 ac3022')+metal('metal','282e30 848d8f d0d5c9 565d5d 303a3d 818788')+metal('green','3c4334 8d9466 c5c08b 969959 58653f 414530 686d48')+metal('box','606649 3c432e 4b4c37',true)+metal('fabric','ce5842 963124 74201b',true)+metal('band','baa781 e6d9ba b09570',true)+'</defs>';
function cartridge(t){
 const shell=t==='shotgun',small=['smg','pistol'].includes(t);
 const body=shell?'<rect x="-12" y="-75" width="24" height="75" rx="2" fill="url(#red)"/><path d="M-12-71h24M-12-68h24M-12-64h24M-12-27h24M-12-23h24" stroke="#35170f" opacity=".55"/><path d="M-12-75q12-4 24 0" fill="#ec9570"/><rect x="-12" y="-19" width="24" height="17" fill="url(#brass)"/>':small?'<path d="M-9-24v-8Q-8-45 0-46Q8-45 9-32v8Z" fill="url(#cu)"/><rect x="-10" y="-31" width="20" height="27" fill="url(#brass)"/>':'<path d="M-5-49v-15L0-85L5-64v15" fill="url(#cu)"/><path d="M-6-58H6v9l3 5v41H-9v-41l3-5Z" fill="url(#brass)"/><path d="M-6-49H6M-9-44H9" stroke="#b2854a"/>';
 const w=shell?13:small?10:9;
 return body+'<rect x="-'+(w-2)+'" y="-5" width="'+(w*2-4)+'" height="4" fill="url(#cu)"/><rect x="-'+w+'" y="-2" width="'+(w*2)+'" height="4" rx="1" fill="url(#brass)"/>';
}
function pack(t,label,trim){
 let bullets='';
 const number=t==='shotgun'?3:4;
 for (let i=0;i<number;i++)bullets+='<g transform="translate('+(t==='shotgun'?163+i*26:158+i*20)+' '+(108-i%2*4)+') scale('+(t==='sniper'?1.16:t==='pistol'||t==='smg'?1.12:1)+')">'+cartridge(t)+'</g>';
 return vector(palette+'<g transform="translate(24 42) skewY(4)"><path d="M0 0 44-27H173L129 0Z" fill="#8a8b61" stroke="#b5ac80"/><path d="M129 0 173-27V39L129 66Z" fill="#34382a"/><path d="M0 0H129V66H0Z" fill="url(#box)" stroke="#858461"/><path fill="none" d="M0 13H129L173-14M2 62H128" stroke="#20251b" stroke-width="2"/><path fill="none" d="M0 1H129L173-26" stroke="#c1b892"/><path d="M11 66V0L55-27H74L30 0V66Z" fill="'+trim+'"/><path d="M11 0h19" stroke="#faf3c6"/><path d="M88-23h55L119-9H65Z" fill="#42462f"/><path d="M88-21h41m-46 3h43m-47 3h33" stroke="#bfb593" stroke-width="1.5"/><rect x="38" y="20" width="82" height="37" rx="2" fill="#d8c99e"/><text x="79" y="43" font-family="Arial" font-weight="800" text-anchor="middle" font-size="17" fill="#33362a">'+label+'</text><path d="M43 49h32m3 0h23m2 0h10" stroke="#36372e" stroke-width="2"/></g>'+bullets);
}
// Workshop emblems use the same brass finish as ammunition and the counter trim.
const tools={
  diamond:'<path d="M-32-10L-17-26H17L32-10L0 29ZM-32-10H32M-17-26L-10-10L0-26L10-10L17-26M-10-10L0 29L10-10"/>',
  lightGrip:'<path d="M-25 16L10-20L21-9L-14 27ZM-29 12L-10 31M1-29L30 0M-14 5L-11 20M-6-3L-3 12M2-11L5 4"/>',
  bloodEdge:'<path d="M0-32C-7-16-22-5-22 8A22 22 0 0 0 22 8C22-5 7-16 0-32ZM-13 9Q-11 18-3 20"/>',
  cleave:'<path d="M-35 15Q-10-32 31-20Q-2-9-24 24ZM25-5L34-21L17-30M-9 22Q9 3 26 1"/>',
  alphaFang:'<path d="M-29-24L-1-30Q21-6 28 30Q-15 17-29-24ZM-20-10L8-16M-8-4Q1 13 19 24"/>',
  mag:'<path d="M-23-29H14L23 22L-13 30ZM-9-17L-3 15M3-17L9 13M-13 20L19 13"/>',
  reload:'<path d="M-27 4A28 28 0 1 1-15 24M-36-5L-26 9L-11 0M0-15V0L12 6"/>',
  muffler:'<path d="M-30-9H8V9H-30ZM-20-9V9M-9-9V9M17-9Q26 0 17 9M24-18Q40 0 24 18"/>',
  laser:'<path d="M-30 20L-12 2L-2 12L-20 30ZM-7 7L16-16M23-34V-28M32-20H37M9-20H3M23-10V-4M25-20A4 4 0 1 1 17-20A4 4 0 1 1 25-20"/>',
  last:'<path d="M-29 13V-13L-20-26L-11-13V13ZM-29 22H-11M2-16Q28-28 25-9Q24 0 10 0Q28-1 26 12Q24 28 1 18"/>',
  twin:'<path d="M-33-19H11L30-10L11-2H-33ZM-24-19V-2M-33 6H2L21 15L2 23H-33ZM-24 6V23"/>',
  spin:'<path d="M-28 17A31 31 0 1 1 28 17M-20 8H-15M-16-9L-12-5M0-16V-11M0 10L20-10M-5 10A5 5 0 1 0 5 10A5 5 0 1 0-5 10"/>',
  incendiary:'<path d="M-5 31Q-36 19-16-14L-11 0Q6-19-1-33Q16-25 16-2L23-10Q34 16 6 31Q15 11 0 5Q-11 16-5 31Z"/>',
  drum:'<path d="M-13-19V-31H13V-19M24 6A24 24 0 1 1-24 6A24 24 0 1 1 24 6M10 6A10 10 0 1 1-10 6A10 10 0 1 1 10 6M0-18V-4M10 6H24M0 16V30M-10 6H-24"/>',
  rain:'<path d="M-23-18V13L-16 24L-9 13V-18ZM-16-29V-24M3-6V17L10 28L17 17V-6ZM10-27V-16M28-19V7"/>',
  volley2:'<path d="M0 0A16 16 0 1 1-32 0A16 16 0 1 1 0 0A16 16 0 1 1 32 0A16 16 0 1 1 0 0M-17 0H-15M15 0H17M-8-26H8M-8 26H8"/>',
  shock:'<path d="M-32-12L-16 0L-32 12M-14-19Q6 0-14 19M0-26Q27 0 0 26M15-28Q45 0 15 28"/>',
  slug:'<path d="M-23 23L-31 15L-3-13Q11-27 27-26Q28-10 14 4L-14 32ZM-21 6L-5 22M-12-3L4 13M-3-12L13 4"/>',
  flame:'<path d="M-34-5H-21Q0-8 21-26L16-14L32-10L21 0L34 12L15 10L18 24Q-2 8-21 5H-34ZM-9 0H9"/>',
  ap:'<path d="M-6-30L20-21Q25 12-6 31Q-31 17-31-10M-32 9L29-9L18 4M29-9L12-15"/>',
  grenade:'<path d="M-32-18H19V-7H-32ZM-21-5H12V13H-21ZM-12-4V12M-3-4V12M-22 12L-26 24H-15L-10 13M19-1H29L35 5L29 11H19Z"/>',
  three:'<path d="M-31-21L-15 0L-31 21M-8-21L8 0L-8 21M14-21L30 0L14 21"/>',
  bleed:'<path d="M-8-31Q-13-16-26 3A20 20 0 1 0 10 3Q-3-16-8-31ZM-19 9Q-19 17-10 19M13-17H31M20-6H34M23 5H32"/>',
  thermal:'<path d="M-36 0Q0-39 36 0Q0 39-36 0ZM11 0A11 11 0 1 1-11 0A11 11 0 1 1 11 0M-13-24L-10-30M0-25V-34M13-24L10-30"/>',
  rangefinder:'<path d="M-32-9V-23H-18M18-23H32V-9M32 9V23H18M-18 23H-32V9M-26 0H-10L-5-10L4 10L10 0H26"/>',
  pierce:'<path d="M-25-15V21M-6-22V24M13-25V18M-36 8L34-8L21-14M34-8L25 4"/>',
  focus:'<path d="M-21-29H21M-21 29H21M-16-28Q-16-9-4 0Q-16 10-16 28M16-28Q16-9 4 0Q16 10 16 28M-10-16H10M-9 19L0 10L9 19Z"/>',
  poison:'<path d="M-12 24V10Q-28 6-24-12Q-22-29 0-29Q22-29 24-12Q28 6 12 10V24ZM-5 23V16M5 23V16M-14-6L-8-4M14-6L8-4M0 4V5"/>',
  reclaim:'<path d="M-24 9A26 26 0 1 1-2 27M-34-1L-23 13L-10 1M-12 12L14-14M14-14H2M14-14V-2"/>',
  tether:'<path d="M-33 21H-17M-25 21V-9M-31-9H-19M-24 0C-17 35 17 29 10-2Q4-20-3-7Q-8 7 11 2L31-18M31-18L17-17M31-18L30-4"/>',
  fan:'<path d="M0 30V-32M-9-21L0-32L9-21M0 30L-30-12L-29 2M-30-12L-16-8M0 30L30-12L29 2M30-12L16-8"/>',
  homing:'<path d="M26 0A26 26 0 1 1-26 0A26 26 0 1 1 26 0M0-34V-18M0 18V34M-34 0H-18M18 0H34M-10 8L0-11L10 8L0 4Z"/>',
  cluster:'<path d="M0 31V4L-28-12M0 4L-15-22M0 4V-29M0 4L15-22M0 4L28-12M-30-14V-16M-16-24V-26M0-32V-34M16-24V-26M30-14V-16"/>',
  napalm:'<path d="M-33 23H33M-24 13Q-35 4-24-10L-17 2Q-22-13-6-29Q-4-10 6-4L13-17Q33 0 22 13M-6 12L0 3L6 12"/>',
  guided:'<path d="M-14-23Q-14-33 0-33Q14-33 14-23V0Q14 13 0 13Q-14 13-14 0ZM-14-14H14M0-32V-15M0 14V32M-32-3H-21M21-3H32M-7 25L0 32L7 25"/>',
  remote:'<path d="M-13 30V-3H13V30ZM0-4V-21M-13-14Q-21-23-12-29M13-14Q21-23 12-29M-23-8Q-37-22-23-34M23-8Q37-22 23-34M-4 9H4"/>',
  smart:'<path d="M-23 2A8 8 0 1 1-7 2A8 8 0 1 1-23 2M7 2A8 8 0 1 1 23 2A8 8 0 1 1 7 2M-8-20A8 8 0 1 1 8-20A8 8 0 1 1-8-20M-31 15Q0 39 31 15"/>',
  jumpMine:'<path d="M-27 26H27M-21 9V-1Q0-11 21-1V9ZM0-10V-33L-10-22M0-33L10-22M-30-20L-23-13M30-20L23-13"/>',
  chain:'<path d="M-3-15L6-24Q24-37 30-18Q32-10 22-1L13 8M3 15L-6 24Q-24 37-30 18Q-32 10-22 1L-13-8M-12 12L12-12"/>',
  bait:'<path d="M-15-10Q6-25 20-10Q35 8 13 17Q-5 26-19 8ZM-17 6L-30 21M-33 14L-25 25M8-21Q-3-26 6-34M-7-21Q-18-26-10-34"/>',
  teeth:'<path d="M-31-18L-21-4L-11-19L0-5L11-19L21-4L31-18M-31 18L-21 4L-11 19L0 5L11 19L21 4L31 18"/>',
  reuse:'<path d="M-27-6Q-10-42 21-19L28-11M28-11V-29M28-11H10M27 6Q10 42-21 19L-28 11M-28 11V29M-28 11H-10M-5 0H5"/>',
  beacon:'<path d="M0 33Q-23 6-23-7A23 23 0 1 1 23-7Q23 6 0 33ZM9-7A9 9 0 1 1-9-7A9 9 0 1 1 9-7"/>',

  precision:'<circle r="22"/><path d="M0-32v20M0 12v20M-32 0h20M12 0h20"/><circle r="3" fill="#ffd974"/>',
  lynx:'<path d="M-26-31L-8-16H8L26-31 22 5 0 29-22 5ZM-16-3L-6 2M16-3L6 2M-4 12H4"/>',
  choke:'<path d="M-30-21h12l30 11h18M-30 21h12L12 10h18M-30 0h60M-30-10l26 5m-26 15 26-5"/>',
  brake:'<path d="M-32-7h14v-7h44v28h-44V7h-14m35-13v12m12-12v12M-8-6v12M-14-23l-8-8M-1-23l-8-8m-5 54-8 8m21-8-8 8"/>',
  rapid:'<path d="M-30-22-9 0l-21 22M-10-22 11 0l-21 22M10-22 31 0 10 22" stroke-width="8"/>',
  power:'<g transform="rotate(32)"><path d="M0-36q11 13 11 27h-22q0-14 11-27Z" fill="#f3b354"/><path d="M-13 0h26v26h-26zM-14 34h28M-4 5v14"/></g>',
  buck:'<g fill="url(#brass)" stroke="#624323" stroke-width="1">'+[[0,0],[0,-23],[20,-11],[20,11],[0,23],[-20,11],[-20,-11]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="9"/>').join('')+'</g>',
  string:'<path d="M-32 0h65M21-10 33 0 21 10M-18 0l-12-10m12 10-12 10M4-30Q-21 0 4 30M4-30-17 0 4 30"/>',
  winch:'<circle r="23"/><circle r="8"/><path d="M-12-28h29M-12 28h29M0 0l26-18v-14"/>',
  burst:'<path d="M0-36 7-16 25-26 16-6 36 0 16 7 25 26 6 16 0 36-7 16-25 26-16 6-36 0-16-7-25-26-6-16Z" fill="#a96323"/><circle r="7" fill="#ffe1a0"/>',
  fuse:'<circle cy="5" r="25"/><path d="M0-32v11M-9-32H9M0 5 13-7m8-5 6-7M0 18v4M-17 5h4M0-11v4"/>',
  spring:'<path d="M-14-33v8L18-15Q26-11 16-9L-16-4Q-24-2-16 1L16 6Q24 8 16 11L-16 17Q-24 19-16 22L14 27V34"/>'
};
function emblem(mark){
 const body=palette+'<circle r="60" stroke="#151a14" stroke-width="6" fill="url(#brass)"/>'+
   '<circle r="53" fill="#1c231f" stroke="#815c2b" stroke-width="3"/><circle r="47" fill="#2b3026" stroke="#8e7947" stroke-width="2"/>'+
   '<g stroke="#ffda80" stroke-linecap="round" stroke-linejoin="round" stroke-width="5" fill="none">'+mark+'</g>';
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-66 -66 132 132">'+body+'</svg>');
}
function buildArt(en){
// The brass stamp identifies the host weapon on interchangeable older designs.
const stamps={pistol:'P',smg:'SMG',rifle:'AK',sniper:'SVD',shotgun:'12'};
for(const [id,g] of Object.entries(G.GEAR)){
  if(!g.weapon)continue;
  const stamped=['mag','reload','precision','power','rapid','brake'].includes(g.icon);
  const stamp=stamps[g.weapon];
  const mark=stamped?'<g transform="translate(0 -8) scale(.8)">'+tools[g.icon]+'</g>'+
    '<text x="0" y="38" fill="#ffdf92" stroke="none" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="17">'+stamp+'</text>':tools[g.icon];
  assets['part-'+id]=emblem(mark);
}
for (const [t,label,trim] of [['pistol','9 мм','#c9a158'],['smg','9 мм ПП','#69a8a6'],['rifle','7,62 мм','#c7803b'],['shotgun','ДРОБЬ','#a93c26'],['sniper','12,7 мм','#7285a7']])assets['a-'+t]=pack(t,en?({pistol:'9 mm',smg:'9 SMG',rifle:'7.62 mm',shotgun:'SHELLS',sniper:'12.7 mm'})[t]:label,trim);
assets['a-crossbow']=vector(palette+[0,1,2].map((n)=>'<g transform="translate('+(13+12*n)+' '+(76+n*18)+') rotate(-14)"><path d="M23 0H204" stroke="#3a3933" stroke-width="6"/><path d="M23-1H204" stroke="#bbbdb6" stroke-width="1.5"/><path d="M0 0 30-8 26 0 30 8Z" fill="#898e8c"/><path d="M0 0 30-8 25 0Z" fill="#d6dbd6"/><path d="M158-3 191-12H209L201-3Z" fill="#d96c32"/><path d="M158 3 191 12H209l-8-9Z" fill="#d1c5a6"/><rect x="210" y="-4" height="8" width="4" fill="#e79640"/></g>').join(''));
assets['a-bazooka']=vector(palette+[0,1].map(n=>'<g transform="translate('+(22+n*10)+' '+(80+n*34)+') rotate(-16)"><path d="M0 0 37-14H95L119-8H194V8H119L95 14H37Z" fill="url(#green)" transform="rotate(0)"/><path d="M2 0 37-11H94L119-6H187" stroke="#c3c4a0" stroke-width="3" opacity=".65" fill="none"/><path d="M155-6 178-17H201L196-5ZM155 6 178 17H201L196 5Z" fill="#565948"/><path d="M42-14v28m49-28v28" stroke="#e9c85d" stroke-width="6"/><rect x="196" y="-8" width="9" height="16" fill="url(#metal)"/></g>').join(''));
assets.medkit=vector(palette+'<g transform="translate(34 21) rotate(-5 96 60)"><rect x="63" y="-6" width="64" height="30" rx="10" stroke="#342e28" stroke-width="10" fill="none"/><path d="M4 23 25 7H177Q193 8 194 24V85L175 101Z" fill="#732e20"/><path d="M6 22 26 6H177L159 22Z" fill="#de765b"/><rect x="0" y="19" width="178" height="86" rx="14" fill="url(#fabric)" stroke="#682b23" stroke-width="2"/><rect x="6" y="24" width="166" height="75" rx="10" stroke="#ef9a71" stroke-dasharray="4 3" fill="none"/><path d="M24 104V19L44 6H61L40 19V104M136 104V19L157 6H174L152 19V104" fill="url(#band)"/><path fill="none" d="M0 59H178L193 46M0 62H178L193 49" stroke="#4a281f" stroke-width="2"/><rect x="55" y="29" width="67" height="64" rx="9" fill="#81241a" stroke="#dd8262"/><path d="M81 37H97V53H113V69H97V85H81V69H65V53H81Z" fill="#fff1d2"/><path d="M21 54h21v17H21Zm112 0h21v17h-21Z" fill="#393c32" stroke="#948373" stroke-width="2"/><path d="M25 62h13m100 0h12" stroke="#bca987" stroke-width="3"/></g>');
assets.trophy=vector(palette+'<circle cx="130" cy="66" r="59" stroke="url(#brass)" stroke-width="8" fill="#494839"/><circle cx="130" cy="66" r="49" stroke="#d3ab64" stroke-width="2" fill="#332f24"/><path transform="translate(84 29) scale(2.2)" fill-rule="evenodd" fill="url(#brass)" d="M1 22c1-3 3-4 5-6l3-6 5-1-2-6 7 4 6-5-1 3 7-3-1 3 6-1-2 2c5 2 7 6 7 9l-3-1 2 6-4-1-1 6-7-4-4 7-1-3-4 5-6-4-6 .8-4-.6Zm10-9 1 3 4-2Zm7-3 4-4-1 6Zm-6 12 7-3-2 4Zm-9-1 1 2 2-1-1-2Z"/>');
}
function artwork(item){
 const {kind,type}=item;
 if(kind==='ammo'&&['trap','mine'].includes(type))return '<div class="pair">'+picture(type)+picture(type)+'</div>';
 if(kind==='gear'&&G.GEAR[type].weapon)return '<div class="module">'+picture(type==='alphaFang-sword'?'sword-alpha':G.GEAR[type].weapon)+picture('part-'+type)+'</div>';
 return picture(kind==='trophy'?'trophy':kind==='ammo'?'a-'+type:kind==='gear'&&type!=='gps'?(type==='vest'?'armor':'explode'):type);
}
function treeline(){
 let seed=48831;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function spruce(){
   let d='M-.8 2L-.4 -75 0 -99 .7 -75 1 2Z';
   for(let i=0;i<34;i++){
     let y=-97+i*2.52+rand()*2,sign=i%2?-1:1;
     let w=(1.15+Math.pow((100+y)/94,.79)*15)*(rand()*.45+.7);
     let slope=.23+rand()*.54,up=rand()*3;
     const b=(u,v)=>' '+(u*sign).toFixed(1)+' '+(y+v).toFixed(1);
     d+='M0 '+(y-2).toFixed(1)+'L'+b(.46*w,w*slope*.5)+b(.49*w,w*slope*.5-up)+b(.7*w,w*slope*.7)+b(w,w*slope-rand()*2)+b(.77*w,w*slope+1.5)+b(.91*w,w*slope+2)+b(.47*w,w*slope+2.6)+b(.56*w,w*slope+4)+b(.2*w,w*slope*.61+4)+b(0,w*slope+4)+'Z';
   }
   return '<path d="'+d+'"/>';
 }
 let trees='';
 for(let i=0;i<4;i++)trees+='<g id="ar-tree'+i+'">'+spruce()+'</g>';
 let layers='';
 for(let j=0;j<5;j++){
   const h=[13,21,30,51,93][j],color=['#b1aa7a','#858e64','#53674c','#304d3c','#152e25'][j];
   let dots='',base='M-10 145',x=-10;
   while(x<935){
     const dist=Math.abs(x-436)/450;
     let y=[57,75,94,124,159][j]+(8+2*j)*Math.sin(j*.7+x*.016)+7*Math.cos(j*.8+x*.027)-dist*(16+5*j);
     if(j===4)y+=56*Math.exp(-((x-462)**2)/15000)-18;
     const level=h*(.55+.81*rand())*(j===4?(.68+dist):1);
     base+='L'+x.toFixed(1)+' '+(y-4).toFixed(1);
     dots+='<use href="#ar-tree'+Math.floor(rand()*4)+'" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') scale('+(level/100*(1+rand()*.33)).toFixed(3)+' '+(level/100).toFixed(3)+')"/>';
     x+=h*(.063+rand()*.104)+.65;
   }
   layers+='<g fill="'+color+'"><path d="'+base+'V180H-10Z"/>'+dots+'</g>';
   if(j===2)layers+='<ellipse cx="432" cy="73" rx="250" ry="76" fill="url(#ar-haze)"/>';
 }
 return '<svg aria-hidden="true" viewBox="0 0 900 132" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs>'+trees+
 '<linearGradient id="ar-skyline" x2="0" y2="1"><stop stop-color="#93a297"/><stop offset=".46" stop-color="#edd39a"/><stop offset="1" stop-color="#c5a066"/></linearGradient><radialGradient id="ar-haze"><stop stop-color="#ffe4a0" stop-opacity=".73"/><stop offset="1" stop-color="#faca79" stop-opacity="0"/></radialGradient></defs>'+
 '<rect width="900" height="132" fill="url(#ar-skyline)"/><ellipse cx="438" cy="42" rx="230" ry="123" fill="url(#ar-haze)"/><circle cx="439" cy="48" r="22.5" fill="#fff3c1"/><path d="M0 56L190 11L285 41L323 25L384 56L415 51L452 63L498 38L519 42L560 20L685 41L793 5L900 33V132H0Z" fill="#626f5e" opacity=".47"/><path d="M0 54Q214 15 380 73Q520 51 606 44T900 54V140H0Z" fill="#65755b" opacity=".32"/>'+layers+
 '<path d="M370 29q5-1 8 3 2-6 10-7m-28 15q5-2 8 2 3-5 8-5m14 4q4-1 6 2 3-4 7-4" stroke="#283d30" stroke-width="1.7" fill="none" stroke-linecap="round"/></svg>';
}

let lastLanguage;
ForestHunter.ui.shopArt={icon,artwork,gps:assets.gps,prepare(root,en){
  if(lastLanguage!==en){buildArt(en);lastLanguage=en}
  if(!root.firstChild)root.innerHTML=treeline();
}};
})();
