/* Real Chromium motion/visibility audit. No server, Steam or third-party packages.
   node tools/overlay_motion_review.cjs
   Screenshots: node tools/overlay_preview.cjs --neon */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {pathToFileURL}=require('node:url');
const {bundle,chrome}=require('./overlay_preview.cjs');

async function audit(){
 const $=s=>document.querySelector(s),body=document.body;
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const check=(value,message)=>{if(!value)throw new Error(message);};
 const frame=()=>{getComputedStyle($('#dock')).opacity;};
 const animations=()=>document.getAnimations();
 const moving=()=>animations().filter(a=>a.playState==='running');
 const snapshot=()=>({dock:getComputedStyle($('#dock')).transform,window:getComputedStyle($('.tool-window')).transform});
 const checkProperties=()=>{
  for(const animation of animations()){
   for(const keyframe of animation.effect.getKeyframes()){
    const properties=Object.keys(keyframe).filter(k=>!['offset','computedOffset','easing','composite'].includes(k));
    check(properties.every(k=>['transform','opacity','display'].includes(k)),'Unexpected animated property: '+properties);
   }
   const timing=animation.effect.getComputedTiming();
   if(timing.iterations!==Infinity)check(timing.endTime<=300,'UI motion exceeds 300ms');
  }
 };
 const results=[];
 try{
  await wait(350);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Inspect actual browser keyframes, including pseudo-elements and transitions.
  checkProperties();
  for(const node of document.querySelectorAll('.tool-window, .tool-body, .window-head, #dock, .shell-header')){
   const style=getComputedStyle(node);
   check(style.filter==='none'&&style.textShadow==='none','Filtered or shadowed text');
  }
  results.push('composite properties / crisp text');
  const control=$('[data-launch="performance"]');control.focus();
  control.click();frame();await wait(40);checkProperties();control.click();frame();checkProperties();await wait(300);
  check(document.activeElement===control,'Dock toggle lost keyboard focus');
  check(!$('.tool-window[data-tool="performance"]').hidden,'Reversed tool toggle stayed hidden');
  check(getComputedStyle($('.tool-window[data-tool="performance"]')).opacity==='1','Reversed tool toggle did not settle: '+JSON.stringify({opacity:getComputedStyle($('.tool-window[data-tool="performance"]')).opacity,animations:animations().map(a=>({name:a.transitionProperty||a.animationName,time:a.currentTime,state:a.playState,timing:a.effect.getComputedTiming()}))}));
  results.push('tool reversal / persistent dock focus');
  window.overlayPanelActive(false);frame();checkProperties();await wait(40);
  window.overlayPanelActive(true);frame();await wait(350);
  check(getComputedStyle($('#dock')).opacity==='1','Shell reversal did not settle');
  check(snapshot().window==='none'&&snapshot().dock==='none','Settled text remains transformed');
  results.push('shell reversal / crisp settled transforms');
  for(const theme of ['violet','ember','carbon','acid','crimson','frost','neon','daylight','pro','paper']){
   document.documentElement.dataset.theme=theme;
   const pane=$('.tool-window[data-tool="performance"]');
   window.overlayShell.setOpacity('performance',0);frame();
   const clear=getComputedStyle(pane);
   check(clear.backgroundColor==='rgba(0, 0, 0, 0)'&&clear.backgroundImage==='none'&&clear.boxShadow==='none','0% is not clear in '+theme);
   window.overlayShell.setOpacity('performance',100);frame();
   check(getComputedStyle(pane).getPropertyValue('--surface-opacity').trim()==='100%','Opacity lost in '+theme);
  }
  results.push('10 themes / clear and opaque surfaces');
  document.documentElement.dataset.theme='pro';frame();
  check(animations().every(a=>a.effect.getTiming().iterations!==Infinity),'Pro theme retains invisible idle loops');
  document.documentElement.dataset.theme='violet';frame();
  // Separate document visibility suspension from a normal 120ms close.
  Object.defineProperty(document,'hidden',{configurable:true,value:true});
  document.dispatchEvent(new Event('visibilitychange'));frame();
  check(moving().length===0,'Animations still running in hidden document');
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  document.dispatchEvent(new Event('visibilitychange'));frame();await wait(350);
  check(body.classList.contains('active'),'Document visibility did not resume');
  window.overlayPanelActive(false);frame();await wait(160);
  check(moving().length===0,'Hidden shell retains a running animation');
  results.push('document hidden / shell hidden: zero running motion');
  window.overlayPanelActive(true);frame();await wait(350);
  if(reduced){
   check(animations().length===0,'Reduced motion retains animations');
   check(snapshot().window==='none'&&snapshot().dock==='none','Reduced motion retains displacement');
   results.push('reduced motion: no displacement, delays or loops');
  }else{
   // Loops are bounded to two 2px border strips; static focus glow never loops.
   control.blur();frame();
   const loops=animations().filter(a=>a.effect.getTiming().iterations===Infinity);
   check(loops.length===2,'Expected exactly two dock border trails');
   check(loops.every(a=>a.effect.target.id==='dock'),'Idle motion escaped the dock');
   results.push('idle motion: two small dock strips only');
  }
  return {ok:true,reduced,results};
 }catch(error){return {ok:false,error:error.stack,results};}
}

async function review(reduced){
 // Virtual-time screenshots do not advance compositor time reliably. Use a real
 // headless Chromium clock and its native WebSocket/CDP interface for this audit.
 const base=path.resolve(__dirname,'../tmp/overlay-shell');fs.mkdirSync(base,{recursive:true});
 const work=fs.mkdtempSync(path.join(base,'motion-review-'));
 const file=path.join(work,'shell.html');fs.writeFileSync(file,bundle());
 const child=cp.spawn(chrome(),['--headless','--no-sandbox','--remote-debugging-port=0','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+path.join(work,'profile'),'--window-size=1440,1000'],{windowsHide:true,env:{...process.env,TEMP:work,TMP:work}});
 let socket;
 try{
  const endpoint=await new Promise((resolve,reject)=>{
   let stderr='';const timeout=setTimeout(()=>reject(new Error('Chromium debugger timed out')),10000);
   child.once('error',error=>{clearTimeout(timeout);reject(error);});
   child.once('exit',code=>{clearTimeout(timeout);reject(new Error('Chromium exited: '+code));});
   child.stderr.on('data',chunk=>{stderr+=chunk;const match=stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timeout);resolve(match[1]);}});
  });
  socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let sequence=0;const pending=new Map(),listeners=new Map();
  socket.onmessage=event=>{
   const data=JSON.parse(event.data);
   if(data.id){const request=pending.get(data.id);pending.delete(data.id);if(data.error)request.reject(new Error(data.error.message));else request.resolve(data.result);}
   else listeners.get(data.method)?.(data);
  };
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,sessionId}));});
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  await send('Page.enable',{},sessionId);
  await send('Page.bringToFront',{},sessionId);
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]},sessionId);
  const loaded=new Promise(resolve=>listeners.set('Page.loadEventFired',resolve));
  await send('Page.navigate',{url:pathToFileURL(file).href+'?preview=1'},sessionId);await loaded;
  const evaluated=await send('Runtime.evaluate',{expression:'('+audit.toString()+')()',awaitPromise:true,returnByValue:true},sessionId);
  assert(!evaluated.exceptionDetails,JSON.stringify(evaluated.exceptionDetails));
  const result=evaluated.result.value;
  assert(result?.ok,JSON.stringify(result,null,2));
  console.log((reduced?'Reduced motion':'Standard motion')+': '+result.results.join('; ')+' — PASS');
  if(!reduced){
   // Inspect steady-state cost after promotion/entry. This is a local Chromium
   // paint/layout check, not a claim about FPS in CS2 on the owner's GPU.
   await new Promise(resolve=>setTimeout(resolve,400));
   const events=[];listeners.set('Tracing.dataCollected',data=>events.push(...data.params.value));
   const traced=new Promise(resolve=>listeners.set('Tracing.tracingComplete',resolve));
   await send('Tracing.start',{categories:'devtools.timeline',transferMode:'ReportEvents'});
   await new Promise(resolve=>setTimeout(resolve,1500));
   await send('Tracing.end');await traced;
   const paints=events.filter(e=>e.name==='Paint').length,layouts=events.filter(e=>e.name==='Layout').length;
   assert.equal(layouts,0,'Idle motion triggers layout');
   assert.equal(paints,0,'Idle motion triggers paint');
   console.log('Idle trace (1.5 s): '+layouts+' layout / '+paints+' paint events — PASS');
  }
  await send('Browser.close');
 }finally{
  socket?.close();
  if(child.exitCode===null)await new Promise(resolve=>{child.once('exit',resolve);child.kill();});
  if(!path.resolve(work).startsWith(base+path.sep))throw new Error('Review cleanup escaped workspace');
  fs.rmSync(work,{recursive:true,force:true,maxRetries:10,retryDelay:100});
 }
}
(async()=>{for(const reduced of [false,true])await review(reduced);})().catch(error=>{console.error(error);process.exitCode=1;});
