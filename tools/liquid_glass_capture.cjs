/* Dependency-free Chromium/CDP capture. Start the read-only server first:
   python tools/liquid_glass_capture.py --serve
   node tools/liquid_glass_capture.cjs
   No npm package required. Never touches a live backend or user browser profile. */
'use strict';
const fs=require('fs'), path=require('path'), cp=require('child_process'), assert=require('assert');
const root=path.resolve(__dirname,'..'), preview=path.join(root,'docs/redesign/liquid-glass/preview');
const base=process.env.LIQUID_GLASS_URL||'http://127.0.0.1:8823';
const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const work=path.join(root,'tmp/liquid-glass');fs.mkdirSync(work,{recursive:true});fs.mkdirSync(preview,{recursive:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const results=[],errors=[],audits=[];
let browser,socket,send,command,traceComplete;
async function evaluate(expression) {
  const out=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(out.exceptionDetails)throw Error(out.exceptionDetails.exception?.description||out.exceptionDetails.text);
  return out.result.value;
}
async function navigate(name,screen,theme='dark') {
  await command('Page.navigate',{url:`${base}/?concept=${name}&screen=${screen}&theme=${theme}`});
  const end=Date.now()+20000;
  while(Date.now()<end) {if(await evaluate('document.documentElement?.dataset.conceptReady==="true"'))break;await delay(80);}
  assert(await evaluate('!!window.LiquidGlass'),'Concept bootstrap failed');
  await evaluate('LiquidGlass.ready()');await delay(650);
}
async function screenshot(file,clip) {
  const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,...(clip?{clip:{...clip,scale:1}}:{})});
  if(file)fs.writeFileSync(path.join(preview,file),Buffer.from(shot.data,'base64'));
  return shot.data;
}
function strip(name,frames) {
  return `<!doctype html><html><head><style>*{box-sizing:border-box}body{margin:0;background:#111721;color:#e5edf9;font:14px "Segoe UI",sans-serif;padding:24px 34px}h1{font-size:20px;font-weight:500;margin:0 0 5px}p{font-size:11px;color:#a7b5c9;margin:0 0 24px}main{display:grid;grid-template-columns:repeat(6,1fr);gap:16px;align-items:start}figure{margin:0;min-width:0;padding:8px 0;background:#ffffff04;border:1px solid #ffffff13;border-radius:12px;text-align:center}img{max-width:100%;max-height:185px;object-fit:contain}figcaption{font-size:10px;color:#a7b5c9;margin-top:8px}</style></head><body><h1>${name[0].toUpperCase()+name.slice(1)} · Play → Stats</h1><p>Real browser frames · shared sliding glass bubble · 500 ms spring · 1440 × 900 / 2× capture</p><main>${frames.map(f=>`<figure><img src="data:image/png;base64,${f.image}"><figcaption>${f.ms} ms</figcaption></figure>`).join('')}</main></body></html>`;
}
async function check(name,expr) {const value=await evaluate(expr);results.push({name,ok:!!value});assert(value,name);}
(async()=>{
  assert((await fetch(base)).ok,'Start python tools/liquid_glass_capture.py --serve first');
  browser=cp.spawn(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+path.join(work,'chrome-'+Date.now()),'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
  const endpoint=await new Promise((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(Error('Chrome startup timed out: '+out.slice(-1500))),20000);browser.stderr.on('data',chunk=>{out+=chunk;const m=out.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});browser.on('error',reject);});
  socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let id=0;const pending=new Map();socket.onmessage=e=>{const r=JSON.parse(e.data);if(r.method==='Tracing.tracingComplete'&&traceComplete)traceComplete(r.params);if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.exception?.description||r.params.exceptionDetails.text);if(r.id){const p=pending.get(r.id);pending.delete(r.id);if(r.error)p.reject(Error(JSON.stringify(r.error)));else p.resolve(r.result);}};
  send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params,sessionId}));});
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});command=(method,params)=>send(method,params,sessionId);
  await command('Page.enable');await command('Runtime.enable');
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
  const only=process.env.LIQUID_GLASS_ONLY?.split(',');
  for(const name of ['tide','prism','lens'].filter(n=>!only||only.includes(n))) {
    for(const screen of ['play','stats','advanced'])for(const theme of ['dark','day']) {
      await navigate(name,screen,theme);
      await check(`${name}/${screen}/${theme}: viewport`, 'innerWidth===1440 && innerHeight===900 && devicePixelRatio===2');
      await check(`${name}/${screen}/${theme}: two tabs in Simple`, `document.querySelectorAll('#lg-main-tabs > button:not([hidden])').length===${screen==='advanced'?3:2}`);
      await check(`${name}/${screen}/${theme}: one original panel`, '[...document.querySelectorAll(".tab-panel")].filter(p=>!p.classList.contains("hidden")).length===1');
      await check(`${name}/${screen}/${theme}: no horizontal overflow`, 'document.querySelector(".scroll").scrollWidth<=document.querySelector(".scroll").clientWidth+1');
      const layout=await evaluate(`({bottom:document.querySelector('.tab-panel:not(.hidden)').getBoundingClientRect().bottom,stageBottom:document.querySelector('.stage').getBoundingClientRect().bottom, scroll:document.querySelector('.scroll').scrollHeight,client:document.querySelector('.scroll').clientHeight})`);
      console.log(name,screen,theme,JSON.stringify(layout));
      if(screen==='play')await check(`${name}/${theme}: all simple previews fit`, 'document.querySelector(".lg-quick").getBoundingClientRect().bottom<=document.querySelector(".stage").getBoundingClientRect().bottom+1');
      if(screen==='advanced')await check(`${name}/${theme}: five settings and footer fit`, 'document.querySelector(".editor-foot").getBoundingClientRect().bottom<=document.querySelector(".stage").getBoundingClientRect().bottom+1 && document.querySelectorAll(".lg-config-row").length===5');
      await screenshot(`${name}-${screen}-${theme}.png`);
    }
    await navigate(name,'play');
    await check(name+': original 12 deep links retained','document.querySelectorAll(".lg-original-rail [data-tab]").length===12');
    await check(name+': actual Stats rows','document.querySelectorAll(".fc-match").length===12');
    await check(name+': finite preview is initially idle','document.querySelectorAll(".lg-previewing").length===0');
    await evaluate('LiquidGlass.show("faceit")');await delay(80);
    await check(name+': bubble is in flight','document.querySelector("#lg-main-tabs .lg-bubble").getAnimations().some(a=>a.playState==="running")');
    await evaluate('LiquidGlass.show("launcher")');await delay(650);
    await check(name+': rapid reversal settles on Play','document.querySelector("#lg-main-tabs [aria-selected=true]").dataset.dest==="launcher" && document.querySelector("#lg-main-tabs .lg-bubble").getAnimations().length===0');
    await evaluate('document.querySelector(".lg-gear").click()');
    await check(name+': gear exposes mode and sounds','document.querySelector("#lg-settings").matches(":popover-open") && document.querySelectorAll("#lg-settings [data-ui-mode]").length===2 && document.querySelectorAll("#lg-settings input").length===3');
    await evaluate('document.querySelector("#lg-settings").hidePopover()');
    await delay(300);
    const idleAnimations=await evaluate('document.getAnimations().filter(a=>a.playState==="running").map(a=>({name:a.animationName||"WAAPI",target:a.effect?.target?.id||a.effect?.target?.className}))');
    const tracing=new Promise(resolve=>traceComplete=resolve);
    await command('Tracing.start',{categories:'devtools.timeline',transferMode:'ReturnAsStream'});await delay(1200);await command('Tracing.end');
    const {stream}=await tracing;let trace='';
    for(;;){const r=await command('IO.read',{handle:stream});trace+=r.data;if(r.eof)break;}await command('IO.close',{handle:stream});
    const events=JSON.parse(trace).traceEvents, paint=events.filter(e=>e.name==='Paint').length, layoutCount=events.filter(e=>e.name==='Layout').length;
    audits.push({concept:name,idleMilliseconds:1200,paint,layout:layoutCount,runningAnimations:idleAnimations});
    await check(name+': zero idle motion',JSON.stringify(idleAnimations.length===0));
    await check(name+': zero idle paint/layout',JSON.stringify(paint===0&&layoutCount===0));
    await evaluate('LiquidGlass.show("faceit")');
    await evaluate('document.querySelector("#lg-main-tabs .lg-bubble").getAnimations().forEach(a=>a.pause())');
    const box=await evaluate('(()=>{const r=document.querySelector(".lg-main-nav").getBoundingClientRect();return {x:r.x-8,y:r.y-8,width:r.width+16,height:r.height+16}})()');
    const frames=[];
    for(const ms of [0,80,160,260,380,500]) {
      await evaluate(`document.querySelector('#lg-main-tabs .lg-bubble').getAnimations().forEach(a=>a.currentTime=${ms})`);await delay(40);
      frames.push({ms,image:await screenshot(null,box)});
    }
    assert(new Set(frames.map(f=>f.image)).size>=4,'Bubble frames must visibly change');
    await command('Page.navigate',{url:'about:blank'});await delay(50);
    await evaluate(`document.open();document.write(${JSON.stringify(strip(name,frames))});document.close();`);await delay(150);
    await screenshot(`${name}-bubble-strip.png`,{x:0,y:0,width:1440,height:330});
    // Reduced motion keeps a short fade, removes the spatial path.
    await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await navigate(name,'play');
    await evaluate('LiquidGlass.show("faceit")');
    await check(name+': reduced bubble opacity only','document.querySelector("#lg-main-tabs .lg-bubble").getAnimations().every(a=>a.effect.getKeyframes().every(k=>!("transform" in k)))');
    await delay(200);
    await command('Emulation.setEmulatedMedia',{features:[]});
    const themeSource=fs.readFileSync(path.join(root,'cs2cfg/web/index.html'),'utf8');
    const themes=[...themeSource.slice(themeSource.indexOf('const THEMES = ['),themeSource.indexOf('function applyTheme(')).matchAll(/\["([a-z]+)"/g)].map(m=>m[1]);
    assert(themes.length===10);
    for(const theme of themes) {
      await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}; LiquidGlass.refreshBubbles(true)`);
      await check(name+': '+theme+' theme has ink and glass','getComputedStyle(document.body).color!=="rgba(0, 0, 0, 0)" && getComputedStyle(document.querySelector("#lg-main-tabs")).backdropFilter.includes("blur")');
    }
    console.log('Captured',name);
  }
  assert(!errors.length,'Browser errors: '+errors.join('\n'));
  fs.writeFileSync(path.join(preview,'capture-report.json'),JSON.stringify({viewport:[1440,900],deviceScaleFactor:2,browser:chrome,source:'cs2cfg/web/index.html; real Stats renderer; isolated sample-data runtime',checks:results,audits,errors},null,2)+'\n');
  console.log('PASS',results.length,'checks; screenshots:',preview);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{if(socket)socket.close();if(browser)browser.kill();});
