/* Step 2: full production page, synthetic API replies, no live service or writes.
   node tools/prism_components_capture.cjs. Chrome/CDP, no npm dependencies. */
'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),http=require('http'),vm=require('vm'),assert=require('assert');
const root=path.resolve(__dirname,'..'),web=path.join(root,'cs2cfg/web'),out=path.join(root,'docs/redesign/liquid-glass/build'),work=path.join(root,process.env.PRISM_STEP12?'tmp/prism-step12':process.env.PRISM_STEP11?'tmp/prism-step11':process.env.PRISM_STEP10?'tmp/prism-step10':process.env.PRISM_STEP9?'tmp/prism-step9':process.env.PRISM_STEP8?'tmp/prism-step8':process.env.PRISM_STEP7?'tmp/prism-step7':process.env.PRISM_STEP6?'tmp/prism-step6':process.env.PRISM_STEP5?'tmp/prism-step5':process.env.PRISM_STEP4?'tmp/prism-step4':process.env.PRISM_STEP3?'tmp/prism-step3':'tmp/prism-step2');
fs.mkdirSync(out,{recursive:true});fs.mkdirSync(work,{recursive:true});
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
const source=read('cs2cfg/web/index.html');
const releaseVersion=read('cs2cfg/__init__.py').match(/__version__\s*=\s*"([^"]+)"/)[1];
const part=(s,a,b)=>{const at=s.indexOf(a),end=s.indexOf(b,at);assert(at>=0&&end>at,a);return s.slice(at,end)};
// Reuse the same server samples as the feature checks, with no test actions.
const stats=vm.runInNewContext(read('tests/stats_merge_browser.js').split('async function choose(')[0]+'\n({fixture,summaries,scoreboard,disk,statsReply,api})',{structuredClone,document:{},window:{}});
const merge=require('./prism_merge_fixture.cjs')({stats});
stats.scoreboard.teams.forEach((team,i)=>Object.assign(team,{first_half:i?4:8,second_half:5}));
const graphicsText=read('tools/check_graphics_workspace.cjs');
const gfx=vm.runInNewContext(part(graphicsText,'const setting=', 'let answer=')+'\nfixture');
const keyboardText=read('tools/check_keyboard_workspace.cjs');
const keyboard=vm.runInNewContext(part(keyboardText,'const groups=','async function api(')+'\n({groups,keys})');
const aim=vm.runInNewContext("let missing=false,config=true,running=false,savedChoice='';"+part(read('tools/check_aimmatch.cjs'),'const normal =','async function api(')+'\nreply({})',{structuredClone});
const overlay=vm.runInNewContext(part(source,'function overlaySettingsSample(mode) {','function renderOverlay(d) {')+'\noverlaySettingsSample("waiting")');
overlay.frame_capture_hint='';
const fixText=read('cs2cfg/quickfix.py').split('CATALOGUE: List[Fix] = [')[1].split('\n]\n')[0];
const fixes=[...fixText.matchAll(/Fix\("([^"]+)", "([^"]+)", "([^"]+)"([\s\S]*?)(?=\n    Fix\(|$)/g)].map(m=>({id:m[1],family:m[2],title:m[3],blurb:'Inspect and repair '+m[3].toLowerCase()+'.',needs_admin:m[4].includes('needs_admin=True'),allowed_in_game:m[4].includes('allowed_in_game=True')}));
const hardware={cpu:{name:'AMD Ryzen 7 7800X3D',cores:8,threads:16},gpu:{name:'GeForce RTX 4070',vram_gb:12,driver:'621.01'},ram_gb:32,ram_speed:6000,displays:[{width:2560,height:1440,refresh:240,primary:true,confident:true}],power_plan:'Balanced',steam_running:true,cs2_install:'C:/Games/Counter-Strike 2',steam_path:'C:/Steam/steam.exe'};
const cs2={ok:true,sections:[{id:'video',label:'Video',groups:[{id:'picture',label:'Picture'}]},{id:'game',label:'Game',groups:[]},{id:'input',label:'Mouse',groups:[]},{id:'audio',label:'Audio',groups:[]}],settings:[
 ['r_player_visibility_mode','Boost player contrast','1','toggle',{}],['r_low_latency','NVIDIA Reflex','2','select',{options:{0:'Disabled',1:'Enabled',2:'Enabled + Boost'}}],['setting.gpu_mem_level','Texture detail','1','select',{options:{0:'Low',1:'Medium',2:'High'}}],['volume','Game volume','0.7','slider',{min:0,max:1,step:.01}],['sensitivity','Mouse sensitivity','1.2','number',{}]
].map(([name,label,value,control,spec],i)=>({name,label,value,control,spec,group:'picture',source:'video',file:'cs2_video.txt',line:i+1}))};
const icon='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><path d="M22 50h100l12 12h-30l-10 20H80l4-20H22z" fill="#a46a46"/><path d="M28 42h76v9H28z" fill="#efbc94"/></svg>');
const items=[{asset_id:'101',name:'AK-47 | Copper study',display_name:'AK-47 | Copper study',skin_name:'Copper study',weapon:'AK-47',type:'Rifle',kind:'gun',category:'Rifles',icon,rarity:'Restricted',exterior:'Factory New',marketable:true,paintkit:'1'},{asset_id:'102',name:'M4A1-S | Night study',display_name:'M4A1-S | Night study',skin_name:'Night study',weapon:'M4A1-S',type:'Rifle',kind:'gun',category:'Rifles',icon,rarity:'Classified',exterior:'Minimal Wear',marketable:true,paintkit:'2'}];
items.forEach((item,i)=>Object.assign(item,{weapon_name:item.weapon,weapon_class:i?'weapon_m4a1_silencer':'weapon_ak47',rarity_color:'#a46a46',art:'original-fixture-'+i}));
const setup={ok:true,needed:false,steps:['permission','import','sound','preset','screen','apps','theme'],cloud:{configured:false},sync:{},cfg:{path:'C:/Games/CS2/game/csgo/cfg',exists:true,writable:true},helper:{supported:true,installed:true,current:true},sound:{output:[{id:'headset',name:'Gaming headset',default:true}],input:[{id:'mic',name:'USB microphone',default:true}]},presets:[{id:'competitive',label:'Competitive',fps:410},{id:'balanced',label:'Balanced',fps:320},{id:'quality',label:'Visual',fps:225}],apps:[{id:'discord',name:'Discord',with_game:true}],screens:[{device:'one',size:'2560 × 1440',hz:240,main:true,fastest:true},{device:'two',size:'1920 × 1080',hz:144}],current:{intent:'balanced',theme:'violet',sync_auto:false,cfg_write_ok:true}};
const calls=[],unknown=new Set();
if(process.env.PRISM_STEP6) {
  Object.assign(cs2.settings[0],{source:'cfg',file:'autoexec.cfg',value:'2'});
  for(const [name,value,control='toggle'] of [['cl_crosshair_recoil','0'],['cl_radar_rotate','1'],['cl_radar_always_centered','1'],['snd_mute_losefocus','1','select']])
    cs2.settings.push({name,label:name,value,control,spec:{},source:'cfg',group:'picture',file:'autoexec.cfg',line:cs2.settings.length+1});
}
let simpleMock={};
let quickMock={reply:{ok:true,intent:'balanced',running:false,parts:[{part:'picture',ok:true,text:'Picture and resolution set'},{part:'nvidia',ok:true,text:'NVIDIA set for CS2'},{part:'aim',ok:true,text:'Aim fixed for the stretched picture'}]}};
let soundMock={},soundPrefs={ui_sounds:true,ui_sound_typing:true,ui_sound_launch:true,ui_sound_volume:40};
const fallback={ok:true,available:false,supported:false,running:false,linked:false,configured:false,items:[],files:[],settings:[],scripts:[],plugins:[],groups:[],steps:[],profiles:[],setups:[],history:[],accounts:[],devices:[],adapters:[],output:[],input:[],changes:[],events:[],runs:[],demos:[],regions:[],fixes:[],data:{},ui:{},status:'off'};
function reply(route,body={}) {
 calls.push({route,body});
 if(route==='/api/firstrun')return setup;
 if(route==='/api/scan')return hardware;
 if(route==='/api/prefs')return {ui:{theme:'violet',ui_mode:'simple',tab:'launcher',cfg_folder:'C:/Games/CS2/cfg',...body},cs2_mode:'borderless'};
 if(route==='/api/apps')return {ok:true,apps:{discord:{installed:true,with_game:true},teamspeak:{installed:true,with_game:false}}};
 if(route==='/api/monitor')return {at:100,cpu:{name:'Ryzen 7 7800X3D',percent:24},gpu:{name:'RTX 4070',available:true,percent:38,temperature:58,vram_percent:20,vram_used_mb:2458,vram_total_mb:12288},ram:{percent:42,used_gb:13,total_gb:32},temps:{parts:[]}};
 if(route==='/api/aimmatch')return aim;
 if(route==='/api/overlay')return overlay;
 if(route==='/api/configs/prepare')return {ok:true,root:'C:/App data/generated/account/cfg/custom',folder:'C:/App data/generated/account/cfg/custom',installed:false,state:'ready',reason:'Ready in the app. Allow config files to send them to CS2.'};
 if(route==='/api/cfg/plugins')return {ok:true,features:1,broken:0,suspect:0,disabled:0,plugins:[{id:'duck',name:'Crouch and shoot',kind:'hold',group:'feature',enabled:true,file:'practice.cfg',line:1,states:[],touches:['Crouch','Fire weapon'],applies:[],notes:[],bound_labels:['Mouse 1'],keys:['Mouse 1']}],trash:[]};
 if(route==='/api/tools/sync')return {comparison:{local_hash:'local',remote_hash:'remote',this_pc:'Work PC',source:'Home PC',same_pc:false,per_pc:'Screen and driver choices stay on this PC.',files:[{label:'Practice config',path:'practice.cfg',status:'different',diff:'- sensitivity 1.1\n+ sensitivity 1.2'}],prefs:[{label:'Theme',local:'Violet',remote:'Daylight'}],failed:[],pending:false}};
 if(route==='/api/faceit/apps')return {ok:true,apps:{'faceit-client':{installed:true},'faceit-ac':{installed:true}}};
 if(route==='/api/cfg/starter')return {ok:true,complete:true,missing:[]};
 if(route==='/api/cfg/scan')return {ok:true,folder:'C:/Games/CS2/cfg',cfg_root:'C:/Games/CS2/cfg',files:[{relative:'autoexec.cfg',path:'autoexec.cfg',name:'autoexec.cfg',role:'Startup',order:0,lines:12}],counts:{aliases:2,binds:104,settings:12},exec_chain:[],issues:[],overrides:[],aliases:[],binds:[],settings:[]};
 if(route==='/api/nvidia')return {available:true,intent:'balanced',driver:'621.01',helper:{installed:true,current:true},managed:[{id:'power',name:'Power management',label:'Prefer maximum performance',value:1,managed:true},{id:'latency',name:'Low latency',label:'On',value:1,manual:true,choices:[{value:0,label:'Off'},{value:1,label:'On'}]}],all:[]};
 if(route==='/api/customres')return {available:true,nvidia:true,screens:[{device:'one',number:1,width:2560,height:1440,refresh:240,rates:[240,144,120],main:true}],modes:[]};
 if(route==='/api/preview'||route==='/api/plan')return {intent:body.intent||'balanced',settings:[],estimated_fps:320,launch_current:'-novid',launch_new:'-novid',scores:{}};
 if(route==='/api/profile')return {ok:true,accounts:[{active:true,account:'test',name:'Edy'}],found:1};
 if(route==='/api/stats')return stats.statsReply(body.source||'all');
 if(route==='/api/faceit')return stats.fixture;
 if(route==='/api/demos')return stats.disk;
 if(route==='/api/demos/stats')return stats.scoreboard;
 if(route==='/api/gpu')return gfx;
 if(route==='/api/cs2/settings'||route==='/api/cfg/settings')return cs2;
 if(route==='/api/cfg/keys')return keyboard.keys;
 if(route==='/api/cfg/key/options')return {groups:keyboard.groups,stock:'+forward',current:{command:'+forward'}};
 if(route==='/api/cfg/layouts/profiles')return {default_active:true,profiles:[{file:'warmup.cfg',label:'Warmup',override_count:2,active:false,missing_defaults:[]}]};
 if(route==='/api/cfg/layouts/status')return {profiles:[]};
 if(route==='/api/fix/survey')return {ok:true,fixes,adapters:[{name:'Ethernet',speed:'1 Gbps'}],devices:[{id:'audio',name:'Gaming headset',class:'AudioEndpoint',common:true,restartable:true}],defender:{supported:true,excluded:false},fullscreen:{supported:true,disabled:false},power:{supported:true,boosted:false}};
 if(route==='/api/inventory')return {ok:true,steam_id:'76561198000000000',items,count:items.length};
 if(route==='/api/skins/catalog')return {ok:true,items};
 if(route==='/api/skins/status'||route==='/api/skins/tool_status')return {ok:true,available:true,installed:true};
 if(route==='/api/skins/music')return {kits:[]};
 if(route==='/api/scriptgen/steps')return {groups:[{id:'movement',name:'Movement'}],steps:[{id:'cmd:+duck',group:'movement',label:'Crouch',name:'Crouch',command:'+duck',hold:true},{id:'cmd:+attack',group:'movement',label:'Shoot',name:'Shoot',command:'+attack',hold:true}]};
 if(route==='/api/scriptgen/check')return {ok:true,lines:['+duck'],checks:[],built:{lines:['+duck'],checks:[]}};
 if(route==='/api/cfg/tree')return {ok:true,files:[{path:'autoexec.cfg',name:'autoexec.cfg',lines:12,commands:true}],totals:{files:1,lines:12,bytes:220,errors:0,warnings:0},tree:[],cfg_root:'C:/Games/CS2/cfg'};
 if(route==='/api/cfg/file')return {ok:true,path:body.path,content:'// Your saved settings\nsensitivity 1.2\n',lines:2};
 if(route==='/api/thispc')return {ok:true,screens:setup.screens.map((x,i)=>({...x,picked:!i})),text:''};
 if(route==='/api/audio')return {...setup.sound,selected_output:'headset',selected_input:'mic'};
 if(route==='/api/play/status')return {running:false,steam_running:true,installed:true};
 if(route==='/api/servers/ping')return {regions:[{code:'dxb',city:'Dubai',country:'United Arab Emirates',ping_ms:8,status:'good',loss:0},{code:'fra',city:'Frankfurt',country:'Germany',ping_ms:81,status:'good',loss:0}],updated_at:Date.now()/1000,running:false};
 if(route==='/api/servers/lock')return {firewall:{status:'off'},history:[]};
 if(route==='/api/wingraphics')return {supported:true,parts:{cpu:{name:hardware.cpu.name},gpu:{name:hardware.gpu.name}}};
 if(route==='/api/update'||route==='/api/update/status')return {current:releaseVersion,latest:releaseVersion,state:'current',available:false};
 if(route==='/api/tools/benchmarks')return {plan:{},context:{preset:'Balanced'},runs:[]};
 if(route==='/api/tools/practice')return {session:{},options:{setups:[],maps:[]},lineups:[]};
 unknown.add(route);return fallback;
}
let page=source.replace('src="/workbench.js"','src="workbench.js"');
const errors=[],checks=[],audits=[],screenshots=[];let browser,socket,send,traceComplete,server;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function check(name,expression){const ok=typeof expression==='string'?await evaluate(expression):expression;checks.push({name,ok:!!ok});if(!ok){if(process.env.PRISM_STEP4){const detail=await evaluate(`({volume:document.querySelector('#ui-sound-volume')?.value,level:document.querySelector('#ui-sound-level')?.textContent,enabled:document.querySelector('#ui-sounds')?.checked,typing:document.querySelector('#ui-sound-typing')?.checked,launch:document.querySelector('#ui-sound-launch')?.checked,audio:window.__soundProbe?.contexts.map(c=>({state:c.ctx.state,gain:c.master?.gain.value})),starts:window.__soundProbe?.starts.slice(-12),focus:document.activeElement?.outerHTML.slice(0,250)})`);audits.push({name:'sound failure diagnostic',detail});console.error(detail);}if(process.env.PRISM_STEP3)audits.push({name:'failure diagnostic',detail:await evaluate(`({state:document.querySelector('#prism-quicksetup')?.dataset.state,parts:[...document.querySelectorAll('.quick-part')].map(r=>({part:r.dataset.part,state:r.dataset.state})),animations:document.getAnimations().map(a=>({target:a.effect?.target?.id||a.effect?.target?.className,playState:a.playState}))})`)});throw Error(name);}}
async function shot(name){if(process.env.PRISM_NO_CAPTURE)return;await delay(180);const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name),Buffer.from(r.data,'base64'));screenshots.push(name);}
async function details(name,theme){if(await evaluate(`document.querySelector('.scroll').scrollHeight>document.querySelector('.scroll').clientHeight+80`)){await evaluate(`document.querySelector('.scroll').scrollTop=100000`);await shot(`step2-${name}-details-${theme}.png`);await evaluate(`document.querySelector('.scroll').scrollTop=0`);}}
async function idle(name){
 await evaluate('PrismGlass.reset();status.clear();document.activeElement?.blur()');await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:5});await delay(700);
 const traced=new Promise(r=>traceComplete=r);await send('Tracing.start',{categories:'devtools.timeline',transferMode:'ReturnAsStream'});
 // Force unchanged reads inside the trace as well as allowing normal timers.
 await evaluate(`Promise.all([pollLive(),pollSyncStatus()]).then(()=>paintRunning())`);
 await delay(1200);await send('Tracing.end');
 const {stream}=await traced;let trace='';for(;;){const chunk=await send('IO.read',{handle:stream});trace+=chunk.data;if(chunk.eof)break}await send('IO.close',{handle:stream});
 const events=JSON.parse(trace).traceEvents;const audit={name,milliseconds:1200,layout:events.filter(e=>e.name==='Layout').length,paint:events.filter(e=>e.name==='Paint').length,animations:await evaluate(`document.getAnimations().filter(a=>a.playState==='running').map(a=>({name:a.animationName||'WAAPI',target:a.effect?.target?.getAttribute?.('class')||a.effect?.target?.id}))`)};
 audits.push(audit);fs.writeFileSync(path.join(work,`idle-${name}.json`),trace);await check(name+': idle zero layout/paint',audit.layout===0&&audit.paint===0);
}
(async()=>{
 server=http.createServer(async(req,res)=>{try{
   const route=new URL(req.url,'http://localhost').pathname;
   if(route.startsWith('/item-art/')){res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end(decodeURIComponent(icon.split(',')[1]));return;}
   if(route.startsWith('/map-logo/')){res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="m20 3 15 9v16l-15 9-15-9V12z" fill="#293a42" stroke="#e2d4b6" stroke-width="2"/><path d="m10 27 8-15 4 8 3-4 6 11z" fill="#e2d4b6"/></svg>');return;}
   if(route.startsWith('/api/')){let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
     if(process.env.PRISM_STEP6&&(route==='/api/cfg/settings/apply'||route==='/api/cfg/settings')) {
       calls.push({route,body,method:req.method});const mock=structuredClone(simpleMock[route]||{});
       if(mock.delay)await delay(mock.delay);
       if(mock.disconnect){res.destroy();return;}
       let result=cs2;
       if(route.endsWith('/apply')) {
         const applied=(body.changes||[]).map(c=>({name:c.name,value:c.value,file:c.file||'autoexec.cfg'}));
         result={ok:true,applied,files:['autoexec.cfg'],backup:'fixture-only'};
         if(!mock.status&&!mock.reply)for(const change of body.changes||[])Object.assign(cs2.settings.find(x=>x.name===change.name),{value:change.value,unset:false});
       }
       res.writeHead(mock.status||200,{'Content-Type':'application/json'});res.end(mock.raw??JSON.stringify(mock.reply??result));return;
     }
     if(process.env.PRISM_STEP4&&(route==='/api/prefs'||route==='/api/play')){
       calls.push({route,body,method:req.method});const mock=structuredClone(soundMock[route]||{});
       if(mock.delay)await delay(mock.delay);
       if(mock.disconnect){res.destroy();return;}
       if(route==='/api/prefs'&&!mock.status)Object.assign(soundPrefs,body);
       const result=mock.reply??(route==='/api/prefs'?{ok:true,ui:{theme:'violet',ui_mode:'simple',...soundPrefs},saved:soundPrefs}:{ok:true,active:true,phase:'preparing',lines:[]});
       res.writeHead(mock.status||200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));return;
     }
     if(route==='/api/quicksetup'){
       calls.push({route,body,method:req.method});const mock=structuredClone(quickMock);
       if(mock.delay)await delay(mock.delay);
       if(mock.disconnect){res.destroy();return;}
       res.writeHead(mock.status||200,{'Content-Type':'application/json'});res.end(mock.raw??JSON.stringify(mock.reply));return;
     }
     let result;
     if(route==='/api/prefs'&&req.headers.referer?.includes('/brightness.html'))result={ok:true,ui:{theme:merge.popupTheme}};
     else if(route==='/api/workshop'||route.startsWith('/api/stats/')||route.startsWith('/api/brightness/')){calls.push({route,body,method:req.method});result=await merge.reply(route,body);}
     else result=reply(route,body);
     res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));return;}
   if(route.startsWith('/mode-icon/')||route.startsWith('/companion-icon/')){res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path d="M4 4h24v24H4z" fill="none" stroke="#efbc94"/></svg>');return;}
   const target=path.resolve(web,'.'+decodeURIComponent(route==='/'?'/index.html':route));if(!target.startsWith(web+path.sep))throw Error('Outside fixture');
   const data=route==='/'||route==='/index.html'?page:fs.readFileSync(target);const ext=path.extname(target);
   res.writeHead(200,{'Content-Type':({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'})[ext]||'application/octet-stream'});res.end(data);
 }catch(e){res.writeHead(404);res.end('Fixture asset not found');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 browser=cp.spawn(chrome,['--headless',...(process.env.PRISM_OS_REDUCED_MOTION?['--force-prefers-reduced-motion']:[]),'--no-sandbox','--disable-gpu','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+path.join(work,'chrome-'+Date.now()),'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
 const endpoint=await new Promise((resolve,reject)=>{let str='';const timer=setTimeout(()=>reject(Error('Chrome timeout')),15000);browser.stderr.on('data',chunk=>{str+=chunk;const m=str.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('error',reject)});
 socket=new WebSocket(endpoint);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j});let id=0;const pending=new Map();
 socket.onmessage=event=>{const r=JSON.parse(event.data);if(r.method==='Fetch.requestPaused'){send('Fetch.fulfillRequest',{requestId:r.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'image/svg+xml'}],body:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect width="72" height="72" fill="#3b5268"/><path d="M8 72c0-28 56-28 56 0" fill="#cad6d7"/><ellipse cx="36" cy="28" rx="15" ry="20" fill="#d9ad89"/><path d="M20 26C16-2 62 0 51 29l-4-11-21 2z" fill="#262e3d"/></svg>').toString('base64')}).catch(error=>errors.push(error.message));return;}if(r.method==='Tracing.tracingComplete')traceComplete?.(r.params);if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.exception?.description||r.params.exceptionDetails.text);if(r.method==='Runtime.consoleAPICalled'&&r.params.type==='error')errors.push(r.params.args.map(x=>x.value||x.description).join(' '));if(r.id){const p=pending.get(r.id);pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result)}};
 const raw=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params,sessionId}))});
 const {targetId}=await raw('Target.createTarget',{url:'about:blank'}),{sessionId}=await raw('Target.attachToTarget',{targetId,flatten:true});
 // Windows Server runners have system animations off, so Chrome starts in reduced
 // motion there. Pin full motion unless a check asks for reduced motion itself.
 // PRISM_OS_REDUCED_MOTION=1 reproduces such a machine.
 const motionMedia='prefers-reduced-motion';
 send=(method,params)=>{
   if(method==='Emulation.setEmulatedMedia'&&!(params.features||[]).some(f=>f.name===motionMedia))params={...params,features:[...(params.features||[]),{name:motionMedia,value:'no-preference'}]};
   return raw(method,params,sessionId);
 };
 await send('Emulation.setEmulatedMedia',{features:[]});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
 // PRISM_CPU_THROTTLE=4 reproduces a slow CI runner on a fast PC.
 if(process.env.PRISM_CPU_THROTTLE)await send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.PRISM_CPU_THROTTLE)});
 if(process.env.PRISM_STEP4)await send('Page.addScriptToEvaluateOnNewDocument',{source:require('./prism_sounds_checks.cjs').bootstrap});
 await send('Fetch.enable',{patterns:[{urlPattern:'https://fixture.invalid/*'}]});
 await send('Page.navigate',{url:base});
 for(let n=0;n<300;n++){if(await evaluate('typeof PrismGlass!=="undefined" && typeof startup!=="undefined" && startup.finished'))break;await delay(50);}
 await evaluate('status.clear()');
 fs.writeFileSync(path.join(work,'boot.json'),JSON.stringify({errors,unknown:[...unknown],calls},null,2));
 console.log('Boot:',JSON.stringify({errors,unknown:[...unknown]}));
 await check('full production page boots',`typeof PrismGlass!=='undefined'&&startup.finished`);
 if(process.env.PRISM_STEP12){
   await require(process.env.PRISM_MERGE_REFRESH?'./prism_merge_refresh.cjs':process.env.PRISM_MERGE_FILM?'./prism_merge_motion.cjs':'./prism_merge_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out,model:merge.model,setBrightness:merge.setBrightness,setPopupTheme:merge.setPopupTheme});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP11){
   await require('./prism_picker_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP10){
   await require('./prism_segments_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP9){
   await require('./prism_gap_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP8){
   await require('./prism_header_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP7){
   await require('./prism_builder_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP6){
   await require('./prism_simple_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out,configure:mock=>{simpleMock=mock},model:cs2});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP5){
   await require(process.env.PRISM_STEP5_REFRESH?'./prism_motion_refresh.cjs':'./prism_motion_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP4){
   await require('./prism_sounds_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out,configure:mock=>{soundMock=mock},saved:()=>soundPrefs});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_STEP3){
   await require('./prism_quicksetup_checks.cjs')({evaluate,check,shot,idle,send,delay,calls,errors,audits,screenshots,out,configure:mock=>{quickMock=mock}});
   console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,errors}));return;
 }
 if(process.env.PRISM_PATCH_CAPTURE){
   for(const theme of ['dark','day']){
     await evaluate(`(async()=>{applyTheme('${theme==='dark'?'violet':'daylight'}');await selectTab('gpu');document.querySelector('[data-settings-sub=nvidia]').click()})()`);await delay(400);
     await check('NVIDIA/'+theme+': correct Advanced route',`activeTab==='settings'&&settingsSub==='nvidia'&&document.querySelector('.app').dataset.graphicsNvidia==='true'`);await shot(`step2-nvidia-${theme}.png`);
     await evaluate(`(async()=>{document.querySelector('.prism-gear').click();await new Promise(r=>setTimeout(r,100));setSettingsSub('tools')})()`);await delay(150);
     await evaluate(`document.querySelector('[data-tools-action=sync-review]').click()`);await delay(100);
     await evaluate(`(()=>{const s=document.querySelector('.scroll'),p=document.querySelector('#tools-sync').closest('section');s.scrollTop+=p.getBoundingClientRect().top-s.getBoundingClientRect().top-12})()`);
     await check('Sync/'+theme+': comparison with SVGs',`document.querySelector('#tools-sync').querySelectorAll('.prism-icon svg').length>=5`);await shot(`step2-sync-comparison-${theme}.png`);
     await evaluate(`selectTab('skins')`);await delay(300);await evaluate(`document.querySelector('.scroll').scrollTop=0`);
     await check('Skins/'+theme+': populated themed cards',`document.querySelectorAll('.skin-card').length===2&&[...document.querySelectorAll('.skin-card .art img')].every(e=>e.complete&&e.naturalWidth>0)`);await shot(`step2-skins-${theme}.png`);
   }
   await check('supplement has no browser errors',errors.length===0);console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length}));return;
 }
 const screens=[['play','launcher'],['stats','faceit'],['inventory','inventory'],['skins','skins'],['advanced','cs2'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['workshop','workshop'],['files','files'],['fixit','fix'],['gear','settings']];
 for(const theme of ['dark','day']){
   await evaluate(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);
   for(const [name,tab] of screens){
     await evaluate(`selectTab('${tab}');document.querySelector('.scroll').scrollTop=0`);await delay(500);
     await check(name+'/'+theme+': existing tab loads',`activeTab==='${tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1`);
     await check(name+'/'+theme+': material controls',`[...document.querySelector('.tab-panel:not(.hidden)').querySelectorAll('button,input:not([type=hidden]),select,textarea')].filter(e=>e.getClientRects().length).every(e=>e.matches('[type=range]')||getComputedStyle(e).backdropFilter.includes('blur'))`);
     await shot(`step2-${name}-${theme}.png`);
     if(['play','advanced','controls','builder','files','fixit'].includes(name))await details(name,theme);
   }
   await evaluate(`(async()=>{await selectTab('gpu');document.querySelector('[data-settings-sub=nvidia]').click()})()`);await delay(400);await shot(`step2-nvidia-${theme}.png`);
   await evaluate(`document.querySelector('.prism-gear').click()`);await delay(250);
   const subs=await evaluate(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`);
   for(const sub of subs){await evaluate(`setSettingsSub('${sub}');document.querySelector('.scroll').scrollTop=0`);await delay(250);await shot(`step2-gear-${sub}-${theme}.png`);await details('gear-'+sub,theme);}
   await evaluate(`document.querySelector('[data-tools-action=sync-review]').click()`);await delay(120);await evaluate(`(()=>{const s=document.querySelector('.scroll'),p=document.querySelector('#tools-sync').closest('section');s.scrollTop+=p.getBoundingClientRect().top-s.getBoundingClientRect().top-12})()`);await shot(`step2-sync-comparison-${theme}.png`);
   await evaluate(`selectTab('launcher');document.querySelector('.scroll').scrollTop=0;document.querySelector('#dock-main').click()`);await delay(250);await shot(`step2-accounts-${theme}.png`);await evaluate('dockToggle(false)');
   await evaluate(`document.querySelector('#sp-toggle').click()`);await delay(300);await shot(`step2-server-regions-${theme}.png`);await evaluate(`document.querySelector('#sp-panel').hidePopover()`);
   await evaluate(`document.querySelector('#updc').click()`);await delay(250);await shot(`step2-update-dialog-${theme}.png`);await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
   await evaluate(`appAsk('Keep your unsaved settings?',{yes:'Save changes',no:'Keep editing'});void 0`);await delay(150);await check('dynamic dialog/'+theme+': material',`getComputedStyle(document.querySelector('.app-ask .modal')).backdropFilter.includes('blur')`);await shot(`step2-unsaved-dialog-${theme}.png`);await evaluate(`document.querySelector('[data-ask=no]').click()`);
   await evaluate(`openPictureViewer('', 'Copper study',${JSON.stringify(icon)});void 0`);await delay(150);await shot(`step2-item-viewer-${theme}.png`);await evaluate('closeSkinViewer()');
   await evaluate(`selectTab('faceit');document.querySelector('[data-match]')?.click()`);await delay(250);await shot(`step2-match-dialog-${theme}.png`);await evaluate(`document.querySelector('#mstat-back').classList.add('hidden')`);
   await evaluate(`selectTab('settings');setSettingsSub('apps');openAppPage('discord')`);await delay(200);await shot(`step2-app-discord-${theme}.png`);
   await evaluate(`openSetupWizard({step:'sound'});void 0`);await delay(300);await evaluate(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);await shot(`step2-setup-dialog-${theme}.png`);
   // Close the fixture wizard without saving; no /finish request or preference mutation.
   await evaluate(`document.querySelector('#setup-wizard').hidden=true;document.querySelector('.app').inert=false;setupSession=null`);
 }
 // All existing screens, all ten themes: fields are glass, text follows ink, no overflow.
 const themes=await evaluate('THEMES.map(t=>t[0])');
 for(const theme of themes){
   await evaluate(`applyTheme('${theme}')`);
   for(const [name,tab] of screens){
     await evaluate(`setTab('${tab}');document.querySelector('.scroll').scrollTop=0`);await delay(35);
     await check(theme+'/'+name+': control and panel materials',`(()=>{const p=document.querySelector('.tab-panel:not(.hidden)'),els=[...p.querySelectorAll('button,input:not([type=hidden]):not([type=range]),select,textarea,[data-prism-glass]')].filter(e=>e.getClientRects().length);return els.length>0&&els.every(e=>getComputedStyle(e).backdropFilter.includes('blur')&&getComputedStyle(e).boxShadow!=='none')})()`);
     await check(theme+'/'+name+': content fits frame',`document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1`);
   }
 }
 await evaluate(`applyTheme('violet');selectTab('cs2');document.querySelector('.scroll').scrollTop=0`);await delay(250);
 await check('registered light properties do not inherit',`(()=>{const p=document.querySelector('[data-prism-glass=panel]');p.style.setProperty('--prism-light-x','19px');const ok=getComputedStyle(p.firstElementChild).getPropertyValue('--prism-light-x').trim()!=='19px';p.style.removeProperty('--prism-light-x');return ok})()`);
 const light=await evaluate(`(async()=>{const el=document.querySelector('[data-panel=cs2] .editor');el.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));const before={...PrismGlass.diagnostics},saved=Element.prototype.getBoundingClientRect;let reads=0;Element.prototype.getBoundingClientRect=function(){reads++;return saved.call(this)};for(let n=0;n<30;n++)el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:100+n,clientY:500}));await new Promise(r=>requestAnimationFrame(r));Element.prototype.getBoundingClientRect=saved;const result={frames:PrismGlass.diagnostics.frames-before.frames,measurements:PrismGlass.diagnostics.measurements-before.measurements,reads,x:el.style.getPropertyValue('--prism-light-x')};PrismGlass.reset();return result})()`);
 await check('30 pointer events coalesce into one frame with no layout reads',light.frames===1&&light.measurements===0&&light.reads===0&&!!light.x);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate(`document.querySelector('[data-panel=cs2] .editor').dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));document.querySelector('[data-panel=cs2] .editor').dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:100,clientY:500}))`);
 await check('reduced motion schedules no light frame',`!PrismGlass.diagnostics.pending`);await send('Emulation.setEmulatedMedia',{features:[]});
 // Every visible icon uses the delegated tooltip on real keyboard focus.
 for(const [name,tab] of screens){
   await evaluate(`setTab('${tab}');document.querySelector('.scroll').scrollTop=0`);await delay(100);
   const result=await evaluate(`(async()=>{const roots=[...document.querySelector('.tab-panel:not(.hidden)').querySelectorAll('svg,.prism-icon,.hw-icon,.glyph,.config-mark,.fc-logo')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.width<=72&&r.height<=72&&!e.closest('.fc-plot,.fc-mini,.ms-svg,.aim-target,.hero-scene,.fix-wallpaper')});const owners=new Set(roots.map(e=>e.closest('button,a[href],input,select,textarea,[tabindex]')).filter(Boolean));const failures=[];for(const owner of owners){owner.focus({preventScroll:true});await new Promise(r=>setTimeout(r,15));const tip=document.querySelector('#prism-tooltip');if(!owner.disabled&&(!tip.matches(':popover-open')||!/[a-z]{2}/i.test(tip.textContent)))failures.push(owner.outerHTML.slice(0,220));}return {icons:roots.length,owners:owners.size,failures}})()`);
   audits.push({name:'icons/'+name,...result});await check(name+': every focusable icon explains its meaning',result.failures.length===0);
 }
 // The same icon tooltip is delayed on pointer hover, immediate on focus, and
 // restores its native title/description on dismissal. Verify a real press too.
 for(const theme of ['dark','day']){
   await evaluate(`applyTheme('${theme==='dark'?'violet':'daylight'}');selectTab('launcher');document.activeElement?.blur()`);
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await delay(600);
   const gear=await evaluate(`(()=>{const r=document.querySelector('.prism-gear .ic').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',...gear});await delay(70);
   await check(theme+': hover tooltip waits',`!document.querySelector('#prism-tooltip').matches(':popover-open')`);await delay(200);
   await check(theme+': hover tooltip has plain words and glass',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Change how the app works.'&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')`);
   await shot(`step2-tooltip-${theme}.png`);
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await delay(200);
   await evaluate(`selectTab('cs2');document.querySelector('.scroll').scrollTop=0`);await delay(200);
   const button=await evaluate(`(()=>{const r=document.querySelector('#cs2-reload').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',...button});await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...button});await delay(70);
   await check(theme+': button squishes on press',`new DOMMatrix(getComputedStyle(document.querySelector('#cs2-reload')).transform).a<.99`);await shot(`step2-press-${theme}.png`);
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:4,y:4});await delay(180);
   await check(theme+': interrupted press returns to rest',`getComputedStyle(document.querySelector('#cs2-reload')).transform==='none'||new DOMMatrix(getComputedStyle(document.querySelector('#cs2-reload')).transform).a===1`);
 }
 await evaluate(`selectTab('cs2');document.querySelector('.scroll').scrollTop=0`);await idle('advanced');
 await evaluate(`selectTab('launcher');document.querySelector('.scroll').scrollTop=0`);await idle('play');
 await check('unchanged live reading leaves no tween frame',`homeMotion.jobs.size===0&&!homeMotion.raf&&!PrismGlass.diagnostics.pending`);
 await evaluate(`selectTab('faceit');document.querySelector('.scroll').scrollTop=0`);await idle('stats');
 await check('no production browser errors',errors.length===0);
 console.log(JSON.stringify({checks:checks.length,failures:checks.filter(c=>!c.ok),screenshots:screenshots.length,unknown:[...unknown],errors}));
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{
 fs.writeFileSync(process.env.PRISM_MERGE_REFRESH?path.join(out,'step12-refresh-checks.json'):process.env.PRISM_MERGE_FILM?path.join(out,'step12-motion-checks.json'):process.env.PRISM_MERGE_WORKSHOP_ONLY?path.join(out,'step12-workshop-checks.json'):process.env.PRISM_MERGE_RELEASE_ONLY?path.join(out,'step12-release-browser-checks.json'):process.env.PRISM_STEP12?path.join(out,'step12-checks.json'):process.env.PRISM_STEP11?path.join(out,'step11-checks.json'):process.env.PRISM_STEP10?path.join(out,process.env.PRISM_SEGMENTS_BASELINE?'step10-baseline.json':'step10-checks.json'):process.env.PRISM_STEP9?path.join(out,process.env.PRISM_GAP_BEFORE?'step9-before-checks.json':process.env.PRISM_GAP_GEAR_CAPTURE?'step9-gear-capture-checks.json':'step9-checks.json'):process.env.PRISM_STEP8?path.join(out,process.env.PRISM_HEADER_BEFORE?'step8-before-checks.json':process.env.PRISM_HEADER_CROPS?'step8-crops-checks.json':process.env.PRISM_HEADER_COMPACT?'step8-compact-checks.json':process.env.PRISM_HEADER_DETAILS?'step8-detail-checks.json':'step8-checks.json'):process.env.PRISM_STEP7?path.join(out,'step7-checks.json'):process.env.PRISM_STEP6?path.join(out,'step6-checks.json'):process.env.PRISM_STEP5_REFRESH?path.join(out,'step5-refresh-checks.json'):process.env.PRISM_STEP5?path.join(out,'step5-checks.json'):process.env.PRISM_STEP4?path.join(out,'step4-checks.json'):process.env.PRISM_STEP3?path.join(out,'step3-checks.json'):process.env.PRISM_PATCH_CAPTURE?path.join(out,'step2-supplement-checks.json'):process.env.PRISM_NO_CAPTURE?path.join(work,'components-checks.json'):path.join(out,'step2-checks.json'),JSON.stringify({viewport:[1440,900],deviceScaleFactor:2,fixture:'Full production page and handlers, synthetic HTTP API, no live service',checks,errors,audits,screenshots,unknown:[...unknown]},null,2));
 socket?.close();browser?.kill();server?.close();
});
