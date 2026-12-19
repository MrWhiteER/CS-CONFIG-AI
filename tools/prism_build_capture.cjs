/* Production Prism shell + real navigation/prefs/CS2/Stats renderers, offline.
   Synthetic API data only. No live backend, user profile, or npm dependency.
   node tools/prism_build_capture.cjs */
'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),assert=require('assert'),vm=require('vm');
const {pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),out=path.join(root,'docs/redesign/liquid-glass/build');
const work=path.join(root,'tmp/prism-build');fs.mkdirSync(work,{recursive:true});fs.mkdirSync(out,{recursive:true});
const source=fs.readFileSync(path.join(root,'cs2cfg/web/index.html'),'utf8').replace(/\r\n/g,'\n');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const slice=(from,to)=>{const at=source.indexOf(from),end=source.indexOf(to,at);assert(at>=0&&end>at,from);return source.slice(at,end);};
for(const script of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(script[1]);
const workshopFixture=require('./prism_merge_fixture.cjs')({stats:{statsReply:()=>({matches:[]}),api:async()=>({ok:true})}}).model;
let runtime=read('tests/stats_merge_browser.js').split('async function choose(')[0];
runtime+=`
let musicNow=null,gpuData={},skinsToolStatus=true,skinsData={},cfgSettings=null;
const cfgEdits=new Map(),startup={finished:false},serverPingWidget={shown(){},hidden(){}},sb={};
let settingsSub='nvidia',settingsSubChosen=false,prefsReady=true,prefsNow={},prefsCs2Mode='',intent='balanced',mouseShape='two',xhairData=null,wgData=null,applyScriptStatus=null;
let guardAnswer='cancel',guardCalls=0;
async function askAboutChanges(){guardCalls++;return guardAnswer}
async function saveCs2(){cs2Edits.clear();return true}
async function saveCommonSettings(){return true}
function updateSettingButtons(){}function closeSkinViewer(){}function placeMusicPlayer(){}function stopMusic(){}
function loadCs2Settings(){}function loadGpu(){}function loadTree(){}function loadInventory(){}function loadSkinsToolStatus(){}function loadSkinsCatalog(){}function loadPlugins(){}async function sbLoad(){}function sbRefreshSaved(){}function loadKeyboard(){}function loadFixes(){}
function loadSetups(){}function loadCrosshairX(){}function loadCompanions(){}function startCompanionsWatch(){}function loadMachine(){}function loadCloud(){}function loadNvidia(){}
function rememberPrefs(){calls.push({route:'remember',body:{tab:activeTab,ui_mode:window.PrismShell?.mode}})}
function renderFps(){}function paintIntent(){}function setStretchMode(){}function loadFavourites(){}function kbLoadFocus(){}function kbLoadProfileIcons(){}function renderKbSwitcher(){}function renderCrosshairX(){}function renderMachine(){}function renderThemes(){}function loadOverlay(){}
const currentAccount=()=> 'test';
const originalApi=api;api=async(route,body={})=>{if(route==='/api/workshop')return ${JSON.stringify(workshopFixture)};if(route==='/api/prefs'){calls.push({route,body});if(window.failPrefs)throw Error('offline');return {ui:{...prefsNow,...body}}}return originalApi(route,body)};
`;
runtime+=read('cs2cfg/web/assets/hardware/icons.js')+'\n';
runtime+=slice('function ring(value','function meter(');
runtime+=slice('function renderHardware(d) {',"/* The machine's scores,");
runtime+=slice('function moveSegThumb(which) {','// The bar is flexible,');
runtime+=slice('const THEMES = [','function currentTheme()');
runtime+=slice('let cs2Data = null;','function cs2GroupsOf(');
runtime+=slice('let activeTab = "launcher";','function markPending(');
runtime+=slice('function applyPrefs(ui) {','let saveTimer = null;');
runtime+=read('cs2cfg/web/assets/faceit/dashboard.js')+'\n';
runtime+=slice('let demoData = null;','/* Crosshair X.');
runtime+=read('cs2cfg/web/assets/accounts/dock.js')+'\n';
runtime+=`
function setSettingsSub(name){settingsSub=name;document.querySelectorAll('[data-panel="settings"] .subpane').forEach(p=>p.classList.toggle('hidden',p.dataset.sub!==name));document.querySelectorAll('#settings-subtabs [data-sub]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.sub===name)));moveSegThumb('settings-subtabs')}
document.querySelector('.boot-screen')?.remove();document.documentElement.dataset.boot='ready';document.documentElement.classList.remove('setup-checking');
cs2Data={sections:[{id:'video',label:'Video',groups:[{id:'picture',label:'Picture'}]},{id:'game',label:'Game',groups:[]},{id:'input',label:'Mouse',groups:[]},{id:'audio',label:'Audio',groups:[]}],settings:[
 ['r_player_visibility_mode','Boost player contrast','1','toggle',{}],['r_low_latency','NVIDIA Reflex','2','select',{options:{0:'Disabled',1:'Enabled',2:'Enabled + Boost'}}],['setting.gpu_mem_level','Texture detail','1','select',{options:{0:'Low',1:'Medium',2:'High'}}],['setting.msaa_samples','Multisampling','4','select',{options:{0:'None',2:'2× MSAA',4:'4× MSAA'}}],['setting.shadow_quality','Shadow quality','2','select',{options:{0:'Low',1:'Medium',2:'High'}}]
].map(([name,label,value,control,spec],i)=>({name,label,value,control,spec,group:'picture',source:'video',file:'cs2_video.txt',line:i+1}))};
cs2Section='video';cs2Group='picture';renderCs2Sections();renderCs2Body();updateCs2Buttons();
renderHardware({cpu:{name:'AMD Ryzen 7 7800X3D',cores:8,threads:16},gpu:{name:'GeForce RTX 4070',vram_gb:12,driver:'Fixture'},ram_gb:32,ram_speed:6000,displays:[{width:2560,height:1440,refresh:240,primary:true,confident:true}],power_plan:'Balanced',steam_running:true,cs2_install:'C:/Games/Counter-Strike 2',steam_path:'C:/Steam/steam.exe'});
$('live-gauges').innerHTML=ring(24,'CPU','54°C')+ring(38,'GPU','58°C')+ring(42,'RAM','13 / 32 GB');
$('chip-cpu').querySelector('b').textContent='Ryzen 7 7800X3D';$('chip-gpu').querySelector('b').textContent='RTX 4070';$('chip-ram').querySelector('b').textContent='32 GB';
$('updc').querySelector('.updc-say').textContent='Up to date';$('updc').querySelector('.updc-sub').textContent='1.27.12 · fixture';
$('history-stats').textContent='Synthetic readings · capture fixture';
dockSteam={linked:true,state:'linked',found:12};renderAccountsDock();
`;
runtime+=read('cs2cfg/web/assets/prism/shell.js')+'\n';
runtime+=read('cs2cfg/web/assets/prism/icons.js')+'\n';
runtime+=read('cs2cfg/web/workshop.js')+'\n';
runtime+=read('cs2cfg/web/assets/prism/components.js')+'\n';
runtime+=read('cs2cfg/web/assets/prism/tooltips.js')+'\n';
runtime+=read('cs2cfg/web/assets/prism/motion.js')+'\n';
runtime+=`applyPrefs({ui_mode:'simple',theme:'violet',tab:'launcher'});loadDemos().then(loadFaceit).then(()=>{window.prismReady=true});`;
new vm.Script(runtime);
let html=source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace('<head>','<head><base href="'+pathToFileURL(path.join(root,'cs2cfg/web/')).href+'">');
html=html.replace('</body>',()=>'<script>'+runtime.replaceAll('</script','<\\/script')+'</script></body>');
const fixture=path.join(work,'fixture.html');fs.writeFileSync(fixture,html);
const results=[],errors=[],audits=[];let browser,socket,command,traceComplete;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function evaluate(expression){const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function check(name,expression){const ok=await evaluate(expression);results.push({name,ok:!!ok});if(!ok)console.error(await evaluate(`JSON.stringify({tooltip:document.querySelector('#prism-tooltip').outerHTML,focus:document.activeElement.outerHTML.slice(0,400)})`));assert(ok,name);}
async function shot(name){if(process.env.PRISM_NO_CAPTURE)return;const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name),Buffer.from(r.data,'base64'));}
async function navigate(query=''){await command('Page.navigate',{url:pathToFileURL(fixture).href+query});const end=Date.now()+10000;while(Date.now()<end){if(await evaluate('window.prismReady===true'))return;await delay(60)}throw Error('Fixture bootstrap failed: '+errors.join('\n'));}
(async()=>{
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 browser=cp.spawn(chrome,['--headless','--no-sandbox','--disable-gpu','--allow-file-access-from-files','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+path.join(work,'chrome-'+Date.now()),'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
 const endpoint=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('Chrome startup timeout')),15000);browser.stderr.on('data',chunk=>{text+=chunk;const m=text.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('error',reject)});
 socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});let id=0;const pending=new Map();
 socket.onmessage=event=>{const r=JSON.parse(event.data);if(r.method==='Tracing.tracingComplete')traceComplete?.(r.params);if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.exception?.description||r.params.exceptionDetails.text);if(r.id){const p=pending.get(r.id);pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result)}};
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params,sessionId}))});
 const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});command=(method,params)=>send(method,params,sessionId);
 await command('Page.enable');await command('Runtime.enable');
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
 await navigate();
 await check('thirteen unique data-tab targets including Workshop','new Set([...document.querySelectorAll(".tabs [data-tab]")].map(b=>b.dataset.tab)).size===13 && document.querySelectorAll(".tabs [data-tab]").length===13');
 await check('Simple initially exposes Play, Stats and gear','document.querySelectorAll("#prism-main-tabs > button:not([hidden])").length===2 && !!document.querySelector(".prism-gear[data-tab=settings]")');
 for(const theme of ['dark','day']) {
   await evaluate(`applyPrefs({ui_mode:'simple',tab:'launcher',theme:'${theme==='dark'?'violet':'daylight'}'})`);await delay(850);
   for(const [screen,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]) {
     await evaluate(`selectTab('${tab}');document.querySelector('.scroll').scrollTop=0`);await delay(350);
     await check(`${screen}/${theme}: one visible panel`,'document.querySelectorAll(".tab-panel:not(.hidden)").length===1');
     await check(`${screen}/${theme}: frame fits`,'document.querySelector(".app").getBoundingClientRect().bottom<=innerHeight && document.querySelector(".scroll").scrollWidth<=document.querySelector(".scroll").clientWidth+1');
     if(screen==='advanced') {
       await check(`CS2/${theme}: sections and editor remain usable`, 'document.querySelector("#cs2-sections").getBoundingClientRect().height>=32 && document.querySelector("#cs2-body").getBoundingClientRect().height>=140');
       await evaluate('document.querySelector(".scroll").scrollTop=10000');
       await check(`CS2/${theme}: save footer reachable`, 'document.querySelector("#cs2-apply").getBoundingClientRect().bottom<=document.querySelector(".scroll").getBoundingClientRect().bottom');
       await evaluate('document.querySelector(".scroll").scrollTop=0');
     }
     await shot(`step2-shell-${screen}-${theme}.png`);
   }
 }
 // The shared tooltip also reaches icons added by existing panel renderers.
 await evaluate(`selectTab('launcher');document.querySelector('.prism-gear').blur()`);
 const gear=await evaluate(`(()=>{const r=document.querySelector('.prism-gear .ic').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await command('Input.dispatchMouseEvent',{type:'mouseMoved',...gear});await delay(50);
 await check('icon tooltip waits before opening',`!document.querySelector('#prism-tooltip').matches(':popover-open')`);await delay(300);
 await check('hover icon explains meaning in a glass tooltip',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Change how the app works.'&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')`);
 for(const theme of ['dark','day']) {await evaluate(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);await delay(850);await shot(`step2-shell-tooltip-${theme}.png`)}
 const tooltipBox=await evaluate(`(()=>{const r=document.querySelector('#prism-tooltip').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await command('Input.dispatchMouseEvent',{type:'mouseMoved',...tooltipBox});await delay(150);
 await check('tooltip remains open while hovered',`document.querySelector('#prism-tooltip').matches(':popover-open')`);
 await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:400,y:760});await delay(220);
 await evaluate(`document.querySelector('.prism-gear').focus()`);await delay(30);
 await check('keyboard icon focus gets description without movement',`document.querySelector('.prism-gear').getAttribute('aria-describedby').includes('prism-tooltip')&&document.querySelector('#prism-tooltip').dataset.keyboard==='true'&&document.querySelector('#prism-tooltip').getAnimations().length===0`);
 await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);await delay(30);
 await check('Escape dismisses tooltip and restores native title',`!document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('.prism-gear').title==='App settings'&&!document.querySelector('.prism-gear').hasAttribute('aria-describedby')`);
 await evaluate(`(()=>{const b=document.createElement('button');b.id='fixture-dynamic-icon';b.title='Record your voice.';b.innerHTML='<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="5"/></svg>';document.body.append(b);b.focus()})()`);await delay(30);
 await check('later rendered icons use the same tooltip',`document.querySelector('#prism-tooltip').textContent==='Record your voice.'`);
 await evaluate(`document.querySelector('#fixture-dynamic-icon').remove();setTab('launcher')`);await delay(30);
 await check('navigation dismisses icon tooltip',`!document.querySelector('#prism-tooltip').matches(':popover-open')`);
 // Deep links and lazy loading remain on the production navigation path.
 for(const tab of ['launcher','faceit','inventory','skins','cs2','gpu','keyboard','scripts','builder','workshop','files','fix','settings']) {
   await evaluate(`selectTab('${tab}')`);
   await check('selectTab '+tab,`document.querySelector('.tab-panel:not(.hidden)').dataset.panel==='${tab}'`);
 }
 await navigate('?tab=builder');
 await check('query deep link reveals Builder in Advanced',`activeTab==='builder'&&PrismShell.mode==='advanced'&&document.querySelector('#prism-script-tabs [data-tab=builder]').getAttribute('aria-selected')==='true'`);
 await navigate();await evaluate(`applyPrefs({ui_mode:'simple',tab:'cs2'})`);
 await check('legacy saved Advanced tab respects Simple default',`activeTab==='launcher'&&PrismShell.mode==='simple'`);
 // Reload without a query before testing stored preferences.
 await navigate();await evaluate(`applyPrefs({ui_mode:'advanced',tab:'files'})`);
 await check('stored Advanced preference restores tools',`activeTab==='files'&&PrismShell.mode==='advanced'`);
 await evaluate(`selectTab('settings');document.querySelector('[data-ui-mode=simple]').click()`);await delay(80);
 await check('mode switch posts only ui_mode',`calls.some(c=>c.route==='/api/prefs'&&JSON.stringify(c.body)==='{"ui_mode":"simple"}')&&PrismShell.mode==='simple'`);
 await evaluate(`window.failPrefs=true;document.querySelector('[data-ui-mode=advanced]').click()`);await delay(80);
 await check('failed mode save restores prior selection',`PrismShell.mode==='simple'&&document.querySelector('#prism-mode-status').textContent.includes('Could not save')`);await evaluate('window.failPrefs=false');
 await evaluate(`(async()=>{await selectTab('cs2');cs2Edits.set(cs2Key(cs2Data.settings[0]),{name:cs2Data.settings[0].name,value:'0'});guardAnswer='cancel';document.querySelector('[data-workspace=stats]').click()})()`);await delay(80);
 await check('parent navigation retains unsaved-edit guard',`activeTab==='cs2'&&guardCalls===1`);
 await evaluate(`guardAnswer='discard';document.querySelector('[data-workspace=stats]').click()`);await delay(80);
 await check('discard continues through original guard',`activeTab==='faceit'&&cs2Edits.size===0`);
 await evaluate(`(async()=>{await selectTab('gpu');document.querySelector('#prism-graphics-tabs [data-settings-sub=nvidia]').click()})()`);await delay(100);
 await check('NVIDIA belongs to Advanced Graphics',`activeTab==='settings'&&settingsSub==='nvidia'&&document.querySelector('.app').dataset.graphicsNvidia==='true'&&document.querySelector('#prism-advanced-tabs [data-tab=gpu]').getAttribute('aria-selected')==='true'`);
 await evaluate(`document.querySelector('.prism-gear').click()`);await delay(100);
 await check('gear returns full Settings from NVIDIA',`document.querySelector('.app').dataset.workspace==='settings'&&document.querySelector('.app').dataset.graphicsNvidia==='false'`);
 await evaluate(`selectTab('launcher');document.querySelector('#dock-main').click()`);await delay(250);
 await check('header Accounts opens below trigger inside viewport',`(()=>{const r=document.querySelector('#dock-panel').getBoundingClientRect(),a=document.querySelector('#dock-main').getBoundingClientRect();return r.top>=a.bottom&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})()`);
 await evaluate('dockToggle(false)');await delay(800);
 await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:720,y:820});
 await evaluate('applyTheme("violet");PrismShell.sync("launcher",true)');
 await evaluate(`document.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));selectTab('faceit')`);await delay(65);
 await check('main glass bubble is in flight',`document.querySelector('#prism-main-tabs .prism-bubble').getAnimations().some(a=>a.playState==='running')`);
 await shot('step2-shell-bubble-inflight-dark.png');
 await evaluate(`selectTab('launcher')`);await delay(350);
 await check('rapid reversal settles on Play',`document.querySelector('#prism-main-tabs [aria-selected=true]').dataset.tab==='launcher'&&document.querySelector('#prism-main-tabs .prism-bubble').getAnimations().length===0`);
 await evaluate(`selectTab('faceit')`);
 await evaluate(`document.querySelector('#prism-main-tabs .prism-bubble').getAnimations().forEach(a=>a.pause())`);
 const clip=await evaluate(`(()=>{const r=document.querySelector('#prism-main-tabs').getBoundingClientRect();return {x:r.x-8,y:r.y-8,width:r.width+16,height:r.height+16,scale:1}})()`),frames=[];
 for(const ms of [0,52,104,156,208,260]) {
   await evaluate(`document.querySelector('#prism-main-tabs .prism-bubble').getAnimations().forEach(a=>a.currentTime=${ms})`);await delay(35);
   const r=await command('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:false});frames.push({ms,data:r.data});
 }
 await check('spring has distinct real rendered frames',JSON.stringify(new Set(frames.map(f=>f.data)).size>=4));
 await evaluate(`(()=>{const strip=document.createElement('div');strip.id='prism-frame-review';strip.style.cssText='position:fixed;inset:0;z-index:99999;background:#18161c;color:#f5eee9;padding:25px;font:14px Segoe UI';strip.innerHTML='<h2 style="font-size:20px;margin:0 0 12px">Prism · Play → Stats</h2><p style="color:#bfb0b1;font-size:12px">Actual Chromium frames · 260 ms spring · 1440 × 900 / 2× capture</p><div style="display:grid;grid-template-columns:repeat(6,1fr);gap:12px">'+${JSON.stringify(frames)}.map(f=>'<figure style="margin:0;text-align:center"><img style="width:100%" src="data:image/png;base64,'+f.data+'"><figcaption>'+f.ms+' ms</figcaption></figure>').join('')+'</div>';document.body.append(strip)})()`);await delay(80);
 const stripShot=await command('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:1440,height:330,scale:1}});fs.writeFileSync(path.join(out,'step2-shell-bubble-strip-dark.png'),Buffer.from(stripShot.data,'base64'));
 await evaluate(`document.querySelector('#prism-frame-review').remove();PrismShell.refresh(true)`);
 await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));selectTab('faceit')`);
 await check('keyboard navigation has no shell flight',`document.querySelector('#prism-main-tabs .prism-bubble').getAnimations().length===0`);
 await evaluate(`document.querySelector('#prism-stats-tabs [data-tab=faceit]').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}))`);
 await check('arrows remain inside visible sub-segment',`document.activeElement.dataset.tab==='skins'`);
 await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate(`document.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));selectTab('launcher')`);
 await check('reduced motion is opacity only',`document.querySelector('#prism-main-tabs .prism-bubble').getAnimations().every(a=>a.effect.getKeyframes().every(k=>!('transform' in k)))`);
 await delay(200);await command('Emulation.setEmulatedMedia',{features:[]});
 const themes=await evaluate('THEMES.map(t=>t[0])');
 for(const width of [760,1100,1440]) {
   await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});
   for(const theme of themes){await evaluate(`applyTheme('${theme}');setTab('cs2');PrismShell.refresh(true)`);await delay(40);
     await check(`${theme}/${width}: shell and content fit`,'document.querySelector(".scroll").scrollWidth<=document.querySelector(".scroll").clientWidth+1 && document.querySelector("#prism-advanced-tabs").scrollWidth<=document.querySelector("#prism-advanced-tabs").clientWidth+1 && document.querySelector("#prism-advanced-tabs").getBoundingClientRect().right<=document.querySelector(".app").getBoundingClientRect().right');
   }
 }
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
 await evaluate(`applyTheme('violet');setTab('cs2');PrismShell.refresh(true)`);await delay(500);
 // Measure the settled shell on a static editor; existing live gauges have their
 // own animation/performance coverage and are outside this step.
 const traced=new Promise(resolve=>traceComplete=resolve);await command('Tracing.start',{categories:'devtools.timeline',transferMode:'ReturnAsStream'});await delay(1200);await command('Tracing.end');
 const {stream}=await traced;let trace='';for(;;){const r=await command('IO.read',{handle:stream});trace+=r.data;if(r.eof)break}await command('IO.close',{handle:stream});
 fs.writeFileSync(path.join(work,'idle-trace.json'),trace);const events=JSON.parse(trace).traceEvents;const audit={milliseconds:1200,layout:events.filter(e=>e.name==='Layout').length,paint:events.filter(e=>e.name==='Paint').length,runningAnimations:await evaluate(`document.getAnimations().filter(a=>a.playState==="running").map(a=>({name:a.animationName,target:a.effect?.target?.id||a.effect?.target?.getAttribute?.("class")}))`),runningShellAnimations:await evaluate(`document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.target?.closest?.('.prism-nav-host')).length`)};audits.push(audit);
 await check('settled shell has zero layout, paint and running animation',JSON.stringify(audit.layout===0&&audit.paint===0&&audit.runningShellAnimations===0));
 assert(!errors.length,errors.join('\n'));
 console.log(JSON.stringify({checks:results.length,failures:results.filter(r=>!r.ok),audits,screenshots:out}));
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{
 fs.writeFileSync(path.join(process.env.PRISM_NO_CAPTURE?work:out,process.env.PRISM_NO_CAPTURE?'shell-checks.json':'step2-shell-checks.json'),JSON.stringify({source:'Production DOM, shell, tab guards, prefs, CS2 and Stats renderers; synthetic API data; live backend not invoked',viewport:[1440,900],deviceScaleFactor:2,checks:results,errors,audits},null,2)+'\n');
 socket?.close();browser?.kill();
});
