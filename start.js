(function(){
"use strict";
const engineURL="./engine.js?v=fa53d9a26d94";
function rangeSound(){
 let audio,noise,master;
 function toggle(){
  if(audio){off();return false}
  try{
   const Audio=window.AudioContext||window.webkitAudioContext;
   audio=new Audio();audio.resume().catch(()=>{});
   master=audio.createGain();master.gain.value=.34;master.connect(audio.destination);
   noise=audio.createBuffer(1,Math.floor(audio.sampleRate*.32),audio.sampleRate);
   const data=noise.getChannelData(0);
   for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
   return true
  }catch{off();return false}
 }
 function off(){
  if(audio){if(master)master.gain.value=0;audio.close().catch(()=>{});audio=noise=master=null}
 }
 function note(hz,to,volume,duration,delay=0){
  if(!audio)return;
  const t=audio.currentTime+delay,g=audio.createGain();
  const src=hz?audio.createOscillator():audio.createBufferSource();
  if(hz){
   src.frequency.setValueAtTime(hz,t);src.frequency.exponentialRampToValueAtTime(to,t+duration);
   src.connect(g)
  }else{
   src.buffer=noise;const filter=audio.createBiquadFilter();
   filter.type='lowpass';filter.frequency.setValueAtTime(to,t);
   filter.frequency.exponentialRampToValueAtTime(230,t+duration);
   src.connect(filter);filter.connect(g)
  }
  g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
  g.connect(master);src.start(t);src.stop(t+duration+.01)
 }
 return {toggle,off,
  impact(){note(0,480,.76,.31);note(103,38,.7,.19);note(0,920,.27,.18,.036)},
  fire(points){
   note(0,7900,.85,.23);note(137,36,.48,.17);note(0,1700,.21,.26,.035);
   if(points)note(points===10?1360:930,points===10?1440:870,.18,.15,.05)
  },
  click(){note(0,10000,.53,.057);note(680,220,.08,.04,.04)}
 }
}

;
const $=s=>document.querySelector(s);
const home=$('#home'),field=$('#field'),canvas=$('#room'),start=$('#start');
const guide=$('#manual'),loading=$('#loading'),soundToggle=$('#soundToggle'),screenButton=$('#screen');
const coarse=matchMedia('(pointer:coarse)').matches,reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const recordKey='sungnyemun.survival.best.v1',sound=rangeSound();
const pose={x:0,z:36,yaw:0,pitch:0},velocity={x:0,z:0,yaw:0,pitch:0};
const keys=new Set(),stick={x:0,y:0};
let battle=null,room=null,renderer=null,layer=null,starting=false,failed=false;
let unmuted=false,pending=0,previous=0;
function record(n){
 $('#record').textContent=Number.isSafeInteger(n)&&n>0?n.toLocaleString('ko-KR'):'0'
}
try{record(Number(localStorage.getItem(recordKey)))}catch{}
function toggleSound(){
 unmuted=sound.toggle();
 const label=unmuted?'효과음 끄기':'효과음 켜기';
 soundToggle.title=label;soundToggle.setAttribute('aria-label',label);
 soundToggle.setAttribute('aria-pressed',String(unmuted));
 soundToggle.querySelector('use').setAttribute('href',unmuted?'#sound':'#quiet');
 if(unmuted)sound.click();
 return unmuted
}
soundToggle.addEventListener('click',toggleSound);
const full=()=>document.fullscreenElement||document.webkitFullscreenElement;
const root=document.documentElement;
function updateFull(){
 const label=full()?'전체 화면 종료':'전체 화면';
 screenButton.title=label;screenButton.setAttribute('aria-label',label);
 screenButton.setAttribute('aria-pressed',String(!!full()));
 screenButton.querySelector('use').setAttribute('href',full()?'#shrink':'#expand')
}
if(document.fullscreenEnabled||document.webkitFullscreenEnabled){
 screenButton.hidden=false;
 screenButton.onclick=async()=>{
  try{
   if(full())await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
   else await (root.requestFullscreen||root.webkitRequestFullscreen).call(root)
  }catch{screenButton.hidden=true}
 };
 document.addEventListener('fullscreenchange',updateFull);
 document.addEventListener('webkitfullscreenchange',updateFull);updateFull()
}
function device(name){
 for(const b of guide.querySelectorAll('[data-device]')){
  const current=b.dataset.device===name;b.setAttribute('aria-pressed',String(current));
  $('#'+b.dataset.device).hidden=!current
 }
}
for(const b of guide.querySelectorAll('[data-device]'))b.onclick=()=>device(b.dataset.device);
$('#guide').onclick=e=>{
 device(e.pointerType==='touch'||(!e.pointerType&&coarse)?'touch':'pc');
 guide.showModal();guide.scrollTop=0
};
$('#gotIt').onclick=$('#manual .close').onclick=()=>guide.close();
guide.addEventListener('click',e=>{if(e.target===guide)guide.close()});
$('#failure').addEventListener('cancel',e=>e.preventDefault());
$('#retry').onclick=()=>location.reload();
if(!reduced.matches){
 const sparks=$('#sparks');
 for(let i=0;i<(coarse?9:22);i++){
  const mote=document.createElement('i');
  mote.style.left=(i*37%92)+'%';mote.style.top=(52+(i*19)%53)+'%';
  mote.style.animationDelay=-(i*.919)+'s';mote.style.animationDuration=(5+i%7)+'s';
  sparks.append(mote)
 }
}

;
const gameMouse=(()=>{
 let mode='free',ticket=0,retrying=false;
 const owns=()=>document.pointerLockElement===canvas;
 const active=()=>mode==='pending'||mode==='locked';
 const supported=()=>typeof canvas.requestPointerLock==='function'&&typeof document.exitPointerLock==='function';
 function set(next){
  if(next===mode)return;
  mode=next;battle?.syncMouse()
 }
 function unlock(end=false){
  ++ticket;
  if(end)set('free');
  else if(active())set('resume');
  if(owns())document.exitPointerLock()
 }
 function changed(){
  if(owns()){
   // Permission can resolve after cancellation, blur or a mode change.
   if(!active()||battle?.frozen||(!starting&&!battle)||document.hidden||document.querySelector('dialog[open]')){
    document.exitPointerLock();return
   }
   set('locked')
  }else if(mode==='locked'){
   // Browsers can consume Esc without sending us a keydown.
   battle?.pause();stop();invalidate()
  }
 }
 function denied(){
  if(mode!=='pending'||owns())return;
  // Browsers can briefly reject attempts just after their Esc gesture.
  // Leave another safe click available rather than firing it as a shot.
  set(retrying?'retry':'blocked')
 }
 function request(resume=false){
  if(!supported()||active()||document.hidden||(!starting&&!battle))return;
  const token=++ticket;
  retrying=resume;
  set('pending');
  try{
   // Some implementations return void and only fire the document events.
   canvas.requestPointerLock()?.catch(()=>{if(token===ticket)denied()})
  }catch{denied()}
 }
 document.addEventListener('pointerlockchange',changed);
 document.addEventListener('pointerlockerror',denied);
 return {supported,request,unlock,active,get mode(){return mode},
  enter(e){
   const mouse=e?.pointerType==='mouse';
   const keys=!e?.pointerType&&(!coarse||matchMedia('(any-pointer:fine)').matches);
   if(e?.isTrusted&&!e.sourceCapabilities?.firesTouchEvents&&(mouse||keys))request()
  },
  toggle(){if(active()){battle?.pause()}else request()}
 }
})();
function shiftAim(dx,dy,touch){
 if(!battle||battle.frozen||battle.occupied)return;
 const speed=(touch?1.9:2.35)*(1-battle.aim*.46)/Math.min(innerHeight,Math.max(innerWidth,440));
 pose.yaw-=dx*speed;
 pose.pitch=clamp(pose.pitch-dy*speed*(touch?.62:1),-1.47,Math.PI*.5);
 invalidate()
}
const jumpButton=$('#jump'),duckButton=$('#crouch');
function syncActions(){
 const crouched=room.motion.crouched;
 if(duckButton.getAttribute('aria-pressed')!==String(crouched)){
  duckButton.setAttribute('aria-pressed',String(crouched));
  duckButton.querySelector('span').textContent=crouched?'일어서기':'앉기';
  duckButton.setAttribute('aria-label',crouched?'일어서기':'앉기')
 }
 jumpButton.classList.toggle('aloft',!room.motion.grounded)
}
function action(what){
 if(!battle||battle.frozen||battle.occupied)return;
 room.act(what,pose);syncActions();invalidate()
}
// Pointerdown is intentional. The thumb on the joystick can remain pressed
// and the second finger can jump without waiting for a synthetic click.
for(const button of [jumpButton,duckButton]){
 button.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  e.preventDefault();action(button.id)
 });
 button.addEventListener('click',e=>{if(!e.detail)action(button.id)})
}
const has=k=>Number(keys.has(k));
function walkPlayer(dt){
  const runHeld=keys.has("ShiftLeft")||keys.has("ShiftRight");
  const walk=has('KeyW')-has('KeyS')-stick.y,strafe=has('KeyD')-has('KeyA')+stick.x;
  const push=Math.min(1,Math.hypot(stick.x,stick.y));
  const amount=Math.hypot(walk,strafe),walkSpeed=2.48,runSpeed=5;
  let quick=runHeld?1:clamp((push-.68)/.32,0,1);
  const aim=battle.aim;
  // Ease out of sprint when backing up or raising the sights.
  const back=amount?clamp(-4*walk/amount,0,1):0;
  quick*=1-Math.max(aim,back);
  let pace=(walkSpeed+quick*(runSpeed-walkSpeed))/(push&&!runHeld?Math.max(.68,push):1);
  if(aim)pace*=1-aim*(room.motion.crouched? .25 : .45);
  const speed=room.pace(pose,pace,quick)/Math.max(1,amount);
  const target={yaw:1.45*(has('ArrowLeft')-has('ArrowRight')),pitch:has('ArrowUp')-has('ArrowDown'),
   x:speed*(strafe*Math.cos(pose.yaw)-walk*Math.sin(pose.yaw)),
   z:-speed*(walk*Math.cos(pose.yaw)+strafe*Math.sin(pose.yaw))};
  for(const k in velocity){
   const control=(k==='x'||k==='z')?room.motion.control:1;
   velocity[k]+=(target[k]-velocity[k])*(reduced.matches&&control===1?1:1-Math.exp(-dt*16*control));
   if(Math.abs(velocity[k])<.003)velocity[k]=0;
   pose[k]+=dt*velocity[k]
  }
}

;
const joystick=$('#joystick'),knob=$('#joystick i'),touches=new Map();
const canMove=()=>battle&&!battle.frozen&&!battle.occupied&&!starting;
let stickId=null,originX=0,originY=0,radius=0,lastGap=0;
function moveStick(e){
 if(e.pointerId!==stickId)return;
 const x=e.clientX-originX,y=e.clientY-originY;
 const d=Math.hypot(x,y),len=Math.max(radius,d),dead=.09;
 const amount=clamp((d/radius-dead)/(1-dead),0,1);
 stick.x=d?x/d*amount:0;stick.y=d?y/d*amount:0;
 knob.style.transform='translate('+x/len*radius+'px,'+y/len*radius+'px)';
 invalidate()
}
function freeStick(e){
 if(e&&e.pointerId!==stickId)return;
 stickId=null;stick.x=stick.y=0;knob.style.transform='';
 joystick.classList.remove('dragging')
}
joystick.onpointerdown=e=>{
 if(stickId!==null||!canMove())return;
 e.preventDefault();stickId=e.pointerId;joystick.setPointerCapture(stickId);
 const b=joystick.getBoundingClientRect();
 originX=b.x+b.width/2;originY=b.y+b.height/2;radius=b.width*.36;
 joystick.classList.add('dragging');moveStick(e)
};
joystick.onpointermove=moveStick;
joystick.onpointercancel=joystick.onlostpointercapture=joystick.onpointerup=freeStick;

function separation(){
 const [a,b]=touches.values();
 return a&&b?Math.max(10,Math.hypot(a.x-b.x,a.y-b.y)):0
}
canvas.addEventListener('pointerdown',e=>{
 if(e.pointerType==='mouse'||!canMove()||touches.size>=2)return;
 e.preventDefault();canvas.setPointerCapture(e.pointerId);
 touches.set(e.pointerId,{x:e.clientX,y:e.clientY});lastGap=separation()
});
canvas.addEventListener('pointermove',e=>{
 const pos=touches.get(e.pointerId);if(!pos||!canMove())return;
 const x=e.clientX-pos.x,y=e.clientY-pos.y;pos.x=e.clientX;pos.y=e.clientY;
 if(touches.size===2){
  const d=separation();room.cameraDistance=room.cameraDistance*lastGap/d;
  lastGap=d;invalidate()
 }else shiftAim(x,y,true)
});
for(const type of ['pointercancel','lostpointercapture','pointerup']){
 canvas.addEventListener(type,e=>{if(touches.delete(e.pointerId))lastGap=0})
}
canvas.addEventListener('wheel',e=>{
 if(!canMove())return;
 e.preventDefault();
 room.cameraDistance=room.cameraDistance*Math.exp(clamp(e.deltaY*(e.deltaMode===0?.0018:.035),-.5,.5));
 invalidate()
},{passive:false});

function stop(keepMouse=false){
 keys.clear();freeStick();touches.clear();lastGap=0;previous=0;
 velocity.x=velocity.z=velocity.pitch=velocity.yaw=0;
 battle?.release();
 if(!keepMouse&&gameMouse.active())gameMouse.unlock()
}
const movement=new Set(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
window.addEventListener('keydown',e=>{
 if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
 if(!battle||starting||failed)return;
 if(e.code==='Escape'){
  if(!battle.frozen&&!e.repeat)battle.pause();
  return
 }
 if(battle.frozen&&e.code!=='KeyP')return;
 if(battle.key(e)){e.preventDefault();return}
 if(e.code==='KeyM'){
  if(!e.repeat)$('#rangeSound').click();
  e.preventDefault();return
 }
 if(!canMove())return;
 if(e.code==='Space'||e.code==='KeyC'){
  e.preventDefault();if(!e.repeat)action(e.code==='Space'?'jump':'crouch');
  return
 }
 if(movement.has(e.code)){e.preventDefault();keys.add(e.code);invalidate()}
});
window.addEventListener('keyup',e=>{
 keys.delete(e.code);battle?.key(e)
});
function blurGame(){
 if(battle&&!battle.frozen)battle.pause();
 else if(starting)gameMouse.unlock(true)
}
window.addEventListener('blur',blurGame);
document.addEventListener('visibilitychange',()=>{if(document.hidden)blurGame()});
window.addEventListener('pagehide',blurGame);
let resizing=0,resizePending=false;
function resize(){
 if(!room||!battle)return;
 cancelAnimationFrame(resizing);
 resizing=requestAnimationFrame(()=>{
  if(!battle||failed)return;
  // Resizing a WebGL buffer clears it. Keep the paused frame under the menu.
  touches.clear();freeStick();resizePending=true;invalidate()
 })
}
window.addEventListener('resize',resize);
window.visualViewport?.addEventListener('resize',resize);

function invalidate(){
 if(!pending&&!starting&&battle&&!battle.frozen&&!failed)pending=requestAnimationFrame(frame)
}
const walkStart={x:0,z:0};
function frame(t){
 pending=0;
 if(!battle||battle.frozen||document.hidden||failed)return;
 // Limit costly mobile rendering on 90/120 Hz devices. Simulation uses seconds.
 if(coarse&&previous&&t-previous<15.4){invalidate();return}
 const dt=previous?clamp((t-previous)*.001,0,.065):0;previous=t;
 try{
  if(resizePending){room.resize();resizePending=false}
  walkStart.x=pose.x;walkStart.z=pose.z;
  if(!battle.occupied)walkPlayer(dt);
  pose.pitch=clamp(pose.pitch,-1.47,Math.PI*.5);
  room.constrain(pose,walkStart,dt);
  room.draw(pose,t,reduced.matches,true);syncActions();invalidate()
 }catch(err){fail(err)}
}

;
const ui={
 canvas,coarse,gameMouse,sound,record,recordKey,toggleSound,soundOn:()=>unmuted,
 wake:invalidate,look:shiftAim,stop,leave:backToMenu,resetPlayer:()=>room.resetPlayer(pose)
};
const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
function busy(on){
 $('#toolbar').inert=on;$('.commands').hidden=on;loading.hidden=!on;
 home.setAttribute('aria-busy',String(on))
}
function progress(percent,caption){
 if(failed)return;
 if(caption)$('#step').textContent=caption;
 $('#percent').textContent=percent+'%';$('#bar').value=percent
}
function fail(error,caption){
 if(failed)return;
 failed=true;starting=false;
 console.error(error);
 stop();gameMouse.unlock(true);field.hidden=true;home.hidden=false;busy(false);
 $('#reason').textContent=caption||(location.protocol==='file:'&&engineURL?
 '웹 빌드는 서버에서 열어야 합니다. 오프라인에서는 프로젝트 맨 위의 index.html을 열어 주세요.':
 '파일을 불러오는 중 문제가 생겼습니다. 브라우저의 그래픽 가속과 연결 상태를 확인해 주세요.');
 $('#failure').showModal()
}
canvas.addEventListener('webglcontextlost',e=>{
 e.preventDefault();fail(new Error('WebGL context lost'),'그래픽 연결이 끊겼습니다. 다른 앱을 닫고 게임을 다시 불러와 주세요.')
});
async function loadEngine(){
 if(window.GateEngine)return;
 if(!engineURL)throw new Error('Missing game engine');
 await new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.onload=resolve;script.onerror=()=>reject(Error('Could not load game engine'));
  script.src=engineURL;document.head.append(script)
 })
}
async function prepare(){
 await loadEngine();
 const {createSungnyemun,readArchitecture}=window.GateEngine;
 const files=JSON.parse($('#world').textContent),controller=new AbortController(),{signal}=controller;
 try{
  renderer=new THREE.WebGLRenderer({canvas,alpha:false,antialias:!coarse&&innerWidth>=720,
   powerPreference:'high-performance',preserveDrawingBuffer:false});
  renderer.outputColorSpace=THREE.LinearSRGBColorSpace
 }catch(error){
  fail(error,'이 브라우저에서 3D 화면을 열 수 없습니다. WebGL을 지원하는 브라우저에서 그래픽 가속을 켜고 다시 시도해 주세요.');
  return
 }
 progress(10,'숭례문 불러오는 중');
 try{
  const [stage,avatar,gun,infected]=await Promise.all([
   createSungnyemun(renderer,files,signal,n=>progress(10+Math.round(n*.38))),
   readArchitecture(files.avatar,signal),readArchitecture(files.rifle,signal),readArchitecture(files.infected,signal)
  ]);
  if(failed)return;
  room=stage;
  progress(56,'캐릭터 준비 중');await nextPaint();
  // Share assets across rounds and visits. Do not compile or render on the title screen.
  const [combat]=await Promise.all([room.equip(avatar,gun,infected,ui),room.loadInside(signal)]);
  layer=combat;
  $('#world').remove();
  progress(83,'전투 준비 중');await nextPaint()
 }catch(err){controller.abort();throw err}
}
async function launch(event){
 if(starting||battle||failed)return;
 starting=true;
 field.hidden=false;busy(true);progress(layer?85:2,layer?'전투 준비 중':'게임 불러오는 중');
 gameMouse.enter(event);
 try{
  await nextPaint();
  if(!layer)await prepare();
  if(failed)return;
  battle=layer;
  room.resize();resizePending=false;battle.enter(pose);room.resetPlayer(pose);syncActions();
  room.draw(pose,performance.now(),reduced.matches,true);
  progress(100,'준비 완료');await nextPaint();
  if(failed)return;
  starting=false;previous=0;home.hidden=true;busy(false);
  if(document.hidden||!document.hasFocus())battle.pause();
  else if(!battle.frozen){canvas.focus({preventScroll:true});invalidate()}
 }catch(err){fail(err)}
}
function backToMenu(){
 if(!battle)return;
 stop();gameMouse.unlock(true);cancelAnimationFrame(pending);pending=0;
 battle.leave();battle=null;field.hidden=true;home.hidden=false;start.focus({preventScroll:true})
}
start.addEventListener('click',launch);

})();