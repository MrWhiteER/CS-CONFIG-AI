/* Offline Aim Match integration check. Uses real UI, icons and theme CSS;
   canned API replies, no game/config/driver writes. Run: node tools/check_aimmatch.cjs */
const fs = require('fs'), path = require('path'), os = require('os');
const cp = require('child_process'), vm = require('vm'), assert = require('assert');
const {pathToFileURL} = require('url');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'cs2cfg/web/index.html'), 'utf8');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cs2-aimmatch-'));
const out = process.env.CS2CFG_TEST_PREVIEWS || path.join(root, 'docs/redesign/aim-match');
const aimCSS = fs.readFileSync(path.join(root,'cs2cfg/web/assets/aimmatch/aimmatch.css'),'utf8');
assert(!/transition\s*:\s*all\b/.test(aimCSS),'No transition: all in Aim Match');
assert(!/scale\(0\)/.test(aimCSS),'No scale(0) entrances');
const pngFiles = fs.readdirSync(path.join(root,'cs2cfg/web/assets/aimmatch')).filter(f=>f.endsWith('.png'));
assert(pngFiles.length===13,'All original illustrations and source PNGs present');
assert(fs.readFileSync(path.join(root,'cs2cfg.spec'),'utf8').includes('cs2cfg/web/assets/aimmatch/*'),'Packaging includes PNGs');
fs.mkdirSync(out, {recursive: true});
const slice = (start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert(a >= 0 && b > a, 'Missing production code boundary: ' + start);
  return html.slice(a, b);
};
for (const s of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(s[1]);
let code = `
const $ = id => document.getElementById(id);
let prefsReady = false;
function rememberPrefs() {}
const esc = x => String(x ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const calls = [], heldReads = []; let apiFailure = '', readMode = '', missing = false, config = true, running = false, savedChoice = '';
const normal = {m_yaw:.022, m_pitch:.022, side:52, up:52};
const custom = {stretch:1.7067, stretched:true, ratio:1.7067, matched:false, recommended:'keep_side', now:normal,
  keep_side:{m_yaw:.022,m_pitch:.037547,side:52,up:30.4}, keep_up:{m_yaw:.012891,m_pitch:.022,side:88.7,up:52}};
const fourThree = {stretch:1.3333, stretched:true, ratio:1.3333, matched:false, recommended:'keep_side', now:normal,
  keep_side:{m_yaw:.022,m_pitch:.029333,side:52,up:39}, keep_up:{m_yaw:.0165,m_pitch:.022,side:69.3,up:52}};
function reply(body) {
  const native = body.native || (missing ? null : [2560,1440]);
  const game = body.game || (missing ? null : [1500,1440]);
  const fills = body.fills ?? true;
  const g = structuredClone(game?.[0] === 1280 ? fourThree : custom);
  if (!fills) Object.assign(g, {stretch:1,stretched:false,ratio:1,matched:true,now:normal,keep_side:normal,keep_up:normal});
  if (savedChoice && savedChoice !== 'reset') { const now = g[savedChoice]; Object.assign(g, {ratio:1,matched:true,now,keep_side:now,keep_up:now}); }
  const d = {ok:true,screen:{running,native:missing?null:[2560,1440],game:missing?null:[1500,1440],game_from:'video',fills:true,fills_from:'nvidia'},
    values:{sensitivity:{value:1,from:'config'},m_yaw:{value:g.now.m_yaw,from:'config'},m_pitch:{value:g.now.m_pitch,from:'config'},sensitivity_y_scale:{value:1,from:'default'}},
    native,game,fills,dpi:body.dpi||800,dpi_from:body.dpi?'typed':'mouse',has_config:config};
  if (native && game) d.suggest = g;
  return structuredClone(d);
}
async function api(route, body = {}) {
  calls.push({route,body:structuredClone(body)});
  if (apiFailure) throw Error(apiFailure);
  if (route === '/api/aimmatch/apply') { savedChoice = body.choice; return {...reply(body),applied:2,running,apply_keys:running?['F8']:[]}; }
  if (route !== '/api/aimmatch') throw Error('Unexpected API: ' + route);
  const d = reply(body);
  if (readMode === 'hold') return new Promise(resolve => heldReads.push({resolve,d}));
  return d;
}
`;
code += fs.readFileSync(path.join(root, 'cs2cfg/web/assets/hardware/icons.js'), 'utf8') + '\n';
code += slice('const KB_ICONS = {', '// The plain name the picker') + '\n';
code += slice('const THEMES = [', 'function currentTheme()') + '\n';
code += slice('function moveSegThumb(which)', 'let mouseData = null;');
code += fs.readFileSync(path.join(root, 'cs2cfg/web/assets/aimmatch/aimmatch.js'), 'utf8');
code += `
const entranceEvidence=[];
new MutationObserver(records=>{for(const r of records)if(r.target.dataset.aimEnter==='ready')entranceEvidence.push([...document.querySelectorAll('.aim-option')].map(e=>({delay:getComputedStyle(e).transitionDelay,duration:getComputedStyle(e).transitionDuration})));}).observe($('aimmatch-card'),{attributes:true,attributeFilter:['data-aim-enter']});
document.documentElement.dataset.boot = 'ready';
document.documentElement.classList.remove('setup-checking');
document.querySelector('.boot-screen')?.remove();
document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== 'settings'));
document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === 'settings')));
document.querySelectorAll('[data-panel="settings"] .subpane').forEach(p => p.classList.toggle('hidden', p.dataset.sub !== 'mouse'));
document.querySelectorAll('#settings-subtabs [data-sub]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.sub === 'mouse')));
moveSegThumb('settings-subtabs');
window.confirm = () => { throw Error('Unexpected confirmation'); };
window.alert = () => { throw Error('Unexpected popup'); };
window.resetAimFixture = async () => {
  clearTimeout(aimTimer); ++aimRead;
  for (const obj of [aimDraft,aimAsk]) Object.keys(obj).forEach(k => delete obj[k]);
  apiFailure = ''; readMode = ''; missing = false; config = true; running = false; savedChoice = '';
  aimData = null; aimError = ''; aimNote = null; aimLoading = false; aimBusy = false;
  await loadAimMatch();
};
resetAimFixture();
`;
new vm.Script(code);
let page = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
  .replace('<head>', '<head><base href="' + pathToFileURL(path.join(root, 'cs2cfg/web/')).href + '">');
page = page.replace('</body>', '<script>' + code.replaceAll('</script', '<\\/script') + '</script></body>');
fs.writeFileSync(path.join(work, 'preview.html'), page);

(async () => {
  const browser = cp.spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless', '--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--allow-file-access-from-files', '--remote-debugging-port=0', '--user-data-dir=' + path.join(work, 'chrome'), 'about:blank'],
    {stdio:['ignore','ignore','pipe'], windowsHide:true});
  let socket, checks = 0;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let stderr = ''; const timer = setTimeout(() => reject(Error('Chrome startup timeout')), 15000);
      browser.stderr.on('data', c => { stderr += c; const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) { clearTimeout(timer); resolve(m[1]); } });
      browser.on('error', e => { clearTimeout(timer); reject(e); });
    });
    socket = new WebSocket(endpoint);
    await new Promise((resolve,reject) => {socket.onopen=resolve;socket.onerror=reject;});
    let id = 0, onScreencast = null; const pending = new Map();
    socket.onmessage = e => {const r=JSON.parse(e.data);if(r.id){const p=pending.get(r.id);pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}else if(r.method==='Page.screencastFrame')onScreencast?.(r.params);};
    const send = (method,params={},sessionId) => new Promise((resolve,reject) => {const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params,sessionId}));});
    const {targetId} = await send('Target.createTarget',{url:'about:blank'});
    const {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true});
    const cmd = (method,params) => send(method,params,sessionId);
    const evalJS = async expression => {
      const r = await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,replMode:true});
      if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const check = async (expression, name) => { const ok=await evalJS(expression); if(!ok) console.error(name,await evalJS(`({focus:document.activeElement?.id,tip:[...document.querySelectorAll('.aim-tip')].map(e=>({text:e.textContent,opacity:getComputedStyle(e).opacity,visibility:getComputedStyle(e).visibility,images:e.querySelectorAll('img[alt]').length})),how:$('aim-how')?.outerHTML.slice(0,150),steps:[...document.querySelectorAll('.aim-step-art')].map(e=>({delay:getComputedStyle(e).transitionDelay,animation:getComputedStyle(e.firstElementChild).animationName})),entered:{...$('aimmatch-card').dataset},entrance:typeof entranceEvidence==='undefined'?null:entranceEvidence})`)); assert(ok, name); checks++; };
    const wait = ms => new Promise(r => setTimeout(r,ms));
    const settled = async () => {
      for (let n=0;n<80;n++) { if (await evalJS('!aimCountFrame')) return; await wait(20); }
      throw Error('Save count-up did not finish');
    };
    const edit = async (id,value) => evalJS(`$('${id}').focus();$('${id}').value=${JSON.stringify(String(value))};$('${id}').dispatchEvent(new Event('input',{bubbles:true}));void 0`);
    const capturePanel = async clip => {
      // Crop the painted viewport bitmap. A CDP clip taller than the original
      // viewport can otherwise shift the app's nested scroll container.
      const shot=await cmd('Page.captureScreenshot',{format:'png'});
      const encoded=await evalJS(`await (async()=>{const picture=new Image();picture.src='data:image/png;base64,${shot.data}';await picture.decode();const canvas=document.createElement('canvas');canvas.width=${Math.round(clip.width)};canvas.height=${Math.round(clip.height)};canvas.getContext('2d').drawImage(picture,${clip.x},${clip.y},${clip.width},${clip.height},0,0,canvas.width,canvas.height);return canvas.toDataURL('image/png').split(',')[1]})()`);
      return Buffer.from(encoded,'base64');
    };
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
    // Windows Server runners (CI) turn animations off, which Chrome reports as
    // reduced motion. Pin full motion so the motion checks test the same thing
    // everywhere; the reduced-motion part below turns it on explicitly.
    const fullMotion = () => cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await fullMotion();
    if (process.env.CS2CFG_CPU_THROTTLE) await cmd('Emulation.setCPUThrottlingRate',{rate:Number(process.env.CS2CFG_CPU_THROTTLE)});
    await cmd('Page.enable'); await cmd('Page.navigate',{url:pathToFileURL(path.join(work,'preview.html')).href});
    await wait(300);
    // Gear now includes Sounds above its existing device sections. Bring the
    // Mouse card into view before checking its visibility-gated entrance.
    await evalJS(`$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});void 0`);
    await cmd('Page.captureScreenshot',{format:'png'});
    // Slow CI runners can need longer than the fixed wait to render the first
    // read and run the entrance; wait for it to finish (up to 5 s) instead.
    for (let n=0;n<250&&!await evalJS(`typeof entranceEvidence!=="undefined"&&document.getElementById("aimmatch-card").dataset.aimEntered==="true"&&!document.getElementById("aimmatch-card").dataset.aimEnter&&entranceEvidence.length>0`);n++) await wait(20);
    await check(`!!document.querySelector('[data-aim-option="keep_side"]')`, 'three cards render');
    await check(`document.querySelectorAll('.aim-option').length===3`, 'Now plus both choices');
    await check(`$('aimmatch-card').dataset.aimEntered==='true'&&entranceEvidence.length===1&&entranceEvidence[0].map(e=>parseFloat(e.delay)).join(',')==='0,0.06,0.1'`, 'first Mouse view has an overlapping, nonuniform card entrance');
    await check(`entranceEvidence[0].every(e=>parseFloat(e.duration)<=.2)`, 'panel and stagger settle within 300ms');
    await check(`await (async()=>{for(const name of ${JSON.stringify(pngFiles)}){const img=new Image();img.src='assets/aimmatch/'+name;await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth%2)return false;const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const pixels=ctx.getImageData(0,0,c.width,c.height).data;if(pixels[3]!==0||!pixels.some((v,i)=>i%4===3&&v>0))return false;}return true})()`, 'all 13 PNGs decode with transparent corners and painted content');
    await check(`document.querySelector('.aim-meter-number').textContent==='71%'`, '71 percent mismatch');
    await check(`document.querySelector('.aim-meter-title').textContent.includes('faster')`, 'correct faster direction');
    await check(`$('aim-native-source').textContent==='Windows'&&$('aim-game-source').textContent==='Video settings'&&$('aim-fill-source').textContent==='NVIDIA'&&$('aim-dpi-source').textContent==='Mouse'`, 'read provenance');
    await check(`!Object.keys(calls[0].body).length`, 'untouched readings are not overrides');
    await check(`document.querySelector('[data-aim-option="keep_side"] .aim-values').textContent.includes('0.037547')`, 'six digit precision');
    await check(`document.querySelector('[data-aim-option="keep_up"] .aim-distances').textContent.includes('88.7')`, 'turn distances');
    await check(`!$('aimmatch-out').textContent.match(/m_yaw|m_pitch|sensitivity_y_scale/)`, 'plain labels');
    await check(`document.querySelector('.aim-monitor').getAttribute('aria-label').includes('2560 by 1440')`, 'screen description');
    await evalJS(`$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});void 0`); await wait(50);
    await check(`getComputedStyle(document.querySelector('.aim-picture')).animationName==='aim-stretch'`, 'stretch loop exists');
    await check(`Math.abs(parseFloat(document.querySelector('.aim-picture-wrap').style.width)-1500/2560*100)<.001`, 'stretch starts at the read game shape');
    await check(`Math.abs(parseFloat(document.querySelector('.aim-picture').style.getPropertyValue('--aim-scale-x'))-2560/1500)<.001`, 'stretch ends at the real screen width');
    await check(`document.querySelectorAll('.aim-demo').length===3&&document.querySelectorAll('.aim-picture-caption').length===5`, 'all pictures have short captions');
    await check(`document.querySelector('[data-aim-option="now"] .aim-demo').getAttribute('aria-label').includes('1.71')&&[...document.querySelectorAll('[data-aim-option]:not([data-aim-option="now"]) .aim-demo')].every(e=>e.getAttribute('aria-label').includes('equally'))`, 'Now is uneven and both fixes match');
    await check(`(()=>{const s=document.querySelector('[data-aim-option="now"] .aim-demo-stage').style;return Math.abs(parseFloat(s.getPropertyValue('--aim-travel-x'))/parseFloat(s.getPropertyValue('--aim-travel-y'))-custom.ratio)<.001})()`, 'demo uses real stretch and current values');
    await check(`(()=>{const a=document.querySelector('[data-aim-option="keep_side"] .aim-demo-stage').style,b=document.querySelector('[data-aim-option="keep_up"] .aim-demo-stage').style;return parseFloat(a.getPropertyValue('--aim-travel-x'))>parseFloat(b.getPropertyValue('--aim-travel-x'))})()`, 'fixes use different real travel speeds');
    await check(`getComputedStyle(document.querySelector('.aim-mismatch-rail i')).transitionProperty==='transform, clip-path'&&document.querySelector('.aim-mismatch-rail').getAttribute('aria-valuenow')==='71'`, 'meter transitions to the mismatch percentage');
    await check(`document.querySelectorAll('.aim-track .aim-axis svg').length===4`, 'meter shows both arrow directions');
    await check(`!$('aim-how').open&&document.querySelectorAll('.aim-steps > div').length===4&&[...document.querySelectorAll('.aim-step-art')].every(e=>e.querySelector('img.aim-png[alt]'))`, 'How it works starts closed with four PNG steps');
    await evalJS(`$('aim-how').querySelector('summary').click();void 0`);
    await cmd('Page.captureScreenshot',{format:'jpeg',quality:30});
    await check(`$('aim-how').open&&document.querySelector('.aim-steps').getBoundingClientRect().height>30`, 'How it works opens');
    await wait(80);
    await check(`[...document.querySelectorAll('.aim-step-art')].map(e=>parseFloat(getComputedStyle(e).transitionDelay)).join(',')==='0,0.06,0.1,0.13'&&[...document.querySelectorAll('.aim-step-art img')].every(e=>getComputedStyle(e).animationName!=='none')`, 'step PNGs enter in sequence and each has its own loop');
    await evalJS(`$('aim-how').querySelector('summary').focus();void 0`);
    await cmd('Page.bringToFront');
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,text:' '});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await wait(30);
    await check(`!$('aim-how').open`, 'How it works closes with the keyboard');
    for (const key of ['native','game','fill','dpi']) {
      await evalJS(`$('aim-${key}-tip').previousElementSibling.focus();void 0`);
      await cmd('Page.captureScreenshot',{format:'jpeg',quality:30});
      await wait(180);
      await check(`getComputedStyle($('aim-${key}-tip')).visibility==='visible'&&getComputedStyle($('aim-${key}-tip')).opacity==='1'&&$('aim-${key}-tip').querySelectorAll('img[alt]').length===2&&$('aim-${key}-tip').textContent.trim().split(/\\s+/).length<=10`, key+' tip explains with PNGs, few words and keyboard focus');
    }
    await check(`['aim-native-w','aim-native-h','aim-game-w','aim-game-h','aim-dpi'].every(id=>$(id).getAttribute('aria-describedby').includes('-tip'))&&[...document.querySelectorAll('[data-aim-fill]')].every(e=>e.getAttribute('aria-describedby').includes('-tip'))`, 'every input is linked to its explanation');
    await evalJS(`document.activeElement.blur();void 0`);
    const info = await evalJS(`(()=>{const r=document.querySelector('.aim-info-button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...info}); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(180);
    await check(`getComputedStyle($('aim-native-tip')).opacity==='1'`, 'tip also opens on hover');
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
    await check(`(()=>{const p=document.querySelector('.aim-picture'),a=p.getAnimations().find(a=>a.animationName==='aim-stretch');a.pause();a.currentTime=0;const start=p.getBoundingClientRect().width;a.currentTime=3000;return Math.abs(p.getBoundingClientRect().width/start-2560/1500)<.01})()`, 'picture visibly stretches by the actual size ratio');
    await check(`(()=>{document.querySelectorAll('.aim-demo-run').forEach(e=>{const a=e.getAnimations()[0];a.pause();a.currentTime=1000});return [...document.querySelectorAll('.aim-demo-stage')].every((e,i)=>{const x=new DOMMatrix(getComputedStyle(e.querySelector('.aim-demo-run-x')).transform).m41,y=new DOMMatrix(getComputedStyle(e.querySelector('.aim-demo-run-y')).transform).m42;return x>0&&y>0&&Math.abs(x/y-(i===0?custom.ratio:1))<.01})})()`, 'crosshairs actually travel unevenly Now and equally in both fixes');
    await evalJS(`document.querySelector('.aim-options').scrollIntoView({block:'center',behavior:'instant'});$('aimmatch-card').getAnimations({subtree:true}).forEach(a=>a.play());void 0`); await wait(100);
    await cmd('Page.captureScreenshot',{format:'jpeg',quality:30});
    const motionBefore = await evalJS(`getComputedStyle(document.querySelector('.aim-demo-run-x')).transform`);
    await wait(200);
    await cmd('Page.captureScreenshot',{format:'jpeg',quality:30});
    await check(`getComputedStyle(document.querySelector('.aim-demo-run-x')).transform!==${JSON.stringify(motionBefore)}`, 'demo is moving over time');
    await evalJS(`$('aimmatch-card').closest('.subpane').classList.add('hidden');void 0`); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(100);
    await check(`[...document.querySelectorAll('.aim-option,.aim-visual')].every(e=>e.dataset.aimPaused==='true')`, 'hidden pane pauses the looping pictures');
    await evalJS(`aimAsk.fills=false;await loadAimMatch()`);
    await check(`aimData.fills===false&&!aimError&&!!document.querySelector('.aim-picture')&&!document.querySelector('.aim-picture').getAnimations().length`, 'bars reply while hidden skips zero-size transition safely');
    await evalJS(`await resetAimFixture()`);
    await evalJS(`$('aimmatch-card').closest('.subpane').classList.remove('hidden');document.querySelector('.aim-visual').scrollIntoView({block:'center',behavior:'instant'});void 0`); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(100);
    await check(`document.querySelector('.aim-visual').dataset.aimPaused==='false'&&getComputedStyle(document.querySelector('.aim-picture')).animationPlayState==='running'`, 'visible pane resumes motion');
    await check(`entranceEvidence.length===1`, 'read replies and view reopens never replay the entrance');
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:650,deviceScaleFactor:1,mobile:false});
    await evalJS(`$('aim-how').open=true;$('aim-how').scrollIntoView({block:'end',behavior:'instant'});void 0`); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(100);
    await check(`document.querySelector('.aim-visual').dataset.aimPaused==='true'&&getComputedStyle(document.querySelector('.aim-picture')).animationPlayState==='paused'`, 'scrolling the picture off screen pauses its loops');
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
    await evalJS(`$('aim-how').open=false;$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});void 0`); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(100);
    await evalJS(`Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));void 0`);
    await check(`getComputedStyle(document.querySelector('.aim-picture')).animationPlayState==='paused'&&[...document.querySelectorAll('.aim-demo-run,.aim-loop')].every(e=>getComputedStyle(e).animationPlayState==='paused')`, 'document visibility pauses every explanatory loop');
    await evalJS(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));void 0`);
    await edit('aim-game-w',1280);
    await check(`document.activeElement.id==='aim-game-w'&&[...document.querySelectorAll('[data-aim-use]')].every(b=>b.disabled)`, 'typing keeps focus and blocks stale save');
    await wait(350);
    await check(`document.activeElement.id==='aim-game-w'&&$('aim-game-w').value==='1280'`, 'reply preserves focus and edit');
    await check(`calls.at(-1).body.game.join(',')==='1280,1440'&&!('native' in calls.at(-1).body)&&!('dpi' in calls.at(-1).body)`, 'only edited size sent');
    await check(`$('aim-game-source').textContent==='Yours'&&$('aim-native-source').textContent==='Windows'`, 'edited source is honest');
    await check(`$('aim-game-tip').textContent.includes('Your preview')&&$('aim-native-tip').textContent.includes('Windows')`, 'tips follow live provenance');
    const count = await evalJS('calls.length');
    await edit('aim-game-h',''); await wait(300);
    await check(`calls.length===${count}&&$('aim-game-h').getAttribute('aria-invalid')==='true'`, 'empty dimension not sent');
    await check(`[...document.querySelectorAll('[data-aim-use]')].every(b=>b.disabled)`, 'invalid size cannot save');
    await edit('aim-game-h',960); await edit('aim-native-w',1920); await edit('aim-native-h',1080); await wait(350);
    await check(`document.querySelector('.aim-meter-number').textContent==='33%'`, '4:3 preview refreshes');
    await edit('aim-dpi',1200); await wait(350);
    await check(`calls.at(-1).body.dpi===1200&&$('aim-dpi-source').textContent==='Yours'`, 'DPI override');
    await edit('aim-dpi','');
    await evalJS(`$('aim-dpi').dispatchEvent(new Event('change',{bubbles:true}));void 0`); await wait(30);
    await check(`$('aim-dpi').value==='800'&&$('aim-dpi-source').textContent==='Mouse'&&!('dpi' in calls.at(-1).body)`, 'cleared DPI reads mouse again');
    await evalJS(`document.querySelector('[data-aim-fill="0"]').click();void 0`); await wait(30);
    await check(`calls.at(-1).body.fills===false&&document.querySelector('.aim-meter-number').textContent==='1:1'`, 'bars matched');
    await check(`parseFloat(document.querySelector('.aim-picture').style.getPropertyValue('--aim-picture-w'))===75`, '4:3 black bars are proportional');
    await check(`getComputedStyle(document.querySelector('.aim-picture')).animationName==='none'&&getComputedStyle(document.querySelector('.aim-picture')).transitionProperty==='transform'`, 'bars stop the stretch loop and can transition back');
    await wait(650);
    await check(`getComputedStyle(document.querySelector('.aim-picture')).transform==='matrix(1, 0, 0, 1, 0, 0)'&&document.querySelectorAll('.aim-demo-ratio').length===3&&[...document.querySelectorAll('.aim-demo-ratio')].every(e=>e.textContent==='Equal')`, 'bars settle at original shape and equal aim');
    await check(`getComputedStyle(document.querySelector('.aim-glass')).backgroundColor==='rgb(5, 5, 7)'`, 'black bars use the Graphics screen color');
    await check(`document.querySelector('.aim-meter-title').textContent.includes('Already matched')`, 'matched state');
    await check(`[...document.querySelectorAll('.aim-option button')].every(b=>b.disabled&&b.textContent.includes('Matched'))`, 'no redundant save when matched');
    await evalJS(`document.querySelector('[data-aim-reload]').click();void 0`); await wait(30);
    await check(`$('aim-game-w').value==='1500'&&$('aim-game-source').textContent==='Video settings'&&!Object.keys(calls.at(-1).body).length`, 'reread restores auto detection');
    await evalJS(`running=true;document.querySelector('[data-aim-use="keep_side"]').click();void 0`); await wait(30);
    await check(`calls.at(-1).route==='/api/aimmatch/apply'&&calls.at(-1).body.choice==='keep_side'`, 'one click saves choice');
    await check(`$('aim-feedback').textContent.includes('Saved')&&document.querySelector('#aim-feedback kbd')?.textContent==='F8'`, 'in-game apply key');
    await check(`!!aimCountFrame&&!!document.querySelector('[data-counting="true"]')&&!!$('aim-feedback').dataset.aimSaved`, 'successful save counts values and starts a check drawing');
    await cmd('Page.captureScreenshot',{format:'jpeg',quality:30});
    await check(`getComputedStyle(document.querySelector('.aim-saved-mark path')).transitionProperty==='clip-path'`, 'save check reveals with a clip-path transition');
    await settled();
    await check(`[...document.querySelectorAll('[data-aim-count]')].every(e=>e.textContent===aimNum(e.dataset.value===''?null:Number(e.dataset.value),Number(e.dataset.digits)))&&!document.querySelector('[data-counting]')`, 'count-up ends at every exact value');
    await check(`document.querySelector('[data-aim-option="now"] .aim-values').textContent.includes('0.037547')`, 'saved value lands at six-digit precision');
    await check(`document.querySelector('.aim-meter-number').textContent==='1:1'&&!!document.querySelector('[data-aim-use="reset"]')`, 'save refreshes match and offers reset');
    await evalJS(`document.querySelector('[data-aim-use="reset"]').click();void 0`); await wait(30);
    await check(`calls.at(-1).body.choice==='reset'&&!document.querySelector('[data-aim-use="reset"]')`, 'reset to CS2 normal');
    await settled();
    await check(`document.querySelectorAll('[data-aim-option="now"] .aim-values [data-aim-count]').length===2&&[...document.querySelectorAll('[data-aim-option="now"] .aim-values [data-aim-count]')].every(e=>e.textContent==='0.022')`, 'reset count-down ends exactly');
    await evalJS(`await resetAimFixture();document.querySelector('[data-aim-use="keep_up"]').click();void 0`); await wait(30);
    await check(`calls.at(-1).body.choice==='keep_up'&&$('aim-feedback').textContent.includes('when CS2 starts')`, 'other choice and closed-game feedback');
    await settled();
    await check(`document.querySelector('[data-aim-count="now:m_yaw"]').textContent==='0.012891'`, 'other choice counts down exactly');
    await evalJS(`await resetAimFixture();config=false;await loadAimMatch()`);
    await check(`[...document.querySelectorAll('[data-aim-use]')].every(b=>b.disabled)&&!!document.querySelector('[data-aim-config]')`, 'no config disables saving and gives route');
    await evalJS(`document.querySelector('[data-aim-config]').click();void 0`);
    await check(`settingsSub==='config'&&!document.querySelector('.subpane[data-sub="config"]').classList.contains('hidden')`, 'config action opens existing folder settings');
    await evalJS(`setSettingsSub('mouse',true)`);
    await evalJS(`await resetAimFixture();apiFailure='Could not save <test>';document.querySelector('[data-aim-use="keep_side"]').click();void 0`); await wait(30);
    await check(`$('aim-feedback').dataset.state==='error'&&$('aim-feedback').textContent.includes('<test>')&&!$('aim-feedback test')&&!aimBusy`, 'escaped save error and unlocked controls');
    await evalJS(`await resetAimFixture();apiFailure='Read failed';await loadAimMatch()`);
    await check(`$('aim-feedback').textContent.includes('Read failed')&&!!document.querySelector('.aim-monitor')`, 'read error preserves UI');
    await evalJS(`aimData=null;renderAimMatch()`);
    await check(`$('aimmatch-out').textContent.includes('Read failed')&&!!document.querySelector('[data-aim-reload]')`, 'initial error retry');
    await evalJS(`apiFailure='';document.querySelector('[data-aim-reload]').click();void 0`); await wait(30);
    await check(`!!document.querySelector('.aim-monitor')`, 'retry recovers');
    await evalJS(`await resetAimFixture();missing=true;await loadAimMatch()`);
    await check(`!document.querySelector('.aim-option')&&$('aimmatch-out').textContent.includes('Add screen + game size')`, 'missing sizes do not invent a preview');
    await evalJS(`await resetAimFixture();aimData.suggest.ratio=.5;renderAimMatch()`);
    await check(`document.querySelector('.aim-meter-number').textContent==='50%'&&document.querySelector('.aim-meter-title').textContent.includes('slower')`, 'slower direction');
    await evalJS(`await resetAimFixture();aimData.native=[1280,1024];renderAimMatch()`);
    await check(`Math.abs(document.querySelector('.aim-glass').getBoundingClientRect().width/document.querySelector('.aim-glass').getBoundingClientRect().height-1.25)<.02`, '5:4 screen preserves shape');
    await evalJS(`aimData.native=[1280,1024];aimData.game=[1920,1080];aimData.fills=false;renderAimMatch()`);
    await check(`parseFloat(document.querySelector('.aim-picture').style.getPropertyValue('--aim-picture-h'))<100&&parseFloat(document.querySelector('.aim-picture').style.getPropertyValue('--aim-picture-w'))===100`, 'wider game has top and bottom bars');
    await evalJS(`await resetAimFixture();aimData.values.sensitivity_y_scale.value=2;Object.assign(aimData.suggest,{stretch:1.5,ratio:.5,now:{m_yaw:-.02,m_pitch:-.03},keep_side:{m_yaw:-.02,m_pitch:-.015},keep_up:{m_yaw:-.04,m_pitch:-.03}});renderAimMatch()`);
    await check(`(()=>{const s=document.querySelector('[data-aim-option="now"] .aim-demo-stage').style;return Math.abs(parseFloat(s.getPropertyValue('--aim-travel-x'))/parseFloat(s.getPropertyValue('--aim-travel-y'))-.5)<.001&&[...document.querySelectorAll('[data-aim-option]:not([data-aim-option="now"]) .aim-demo-stage')].every(e=>e.style.getPropertyValue('--aim-travel-x')===e.style.getPropertyValue('--aim-travel-y'))})()`, 'demo handles slower, inverted and scaled aim from actual values');
    await evalJS(`await resetAimFixture();aimData.screen.game_from='running';aimData.dpi=0;aimData.dpi_from=null;aimData.suggest.now.side=null;aimData.suggest.now.up=null;renderAimMatch()`);
    await check(`$('aim-game-source').textContent==='Running game'&&$('aim-dpi-source').textContent==='Add DPI'&&document.querySelector('[data-aim-option="now"] .aim-distances').textContent.includes('—')`, 'running-game source and unknown DPI');
    await evalJS(`await resetAimFixture();readMode='hold';loadAimMatch();void 0`); await wait(20);
    await edit('aim-game-w',1280); await wait(300);
    await check(`heldReads.length===2`, 'two reads waiting');
    await evalJS(`heldReads[1].resolve(heldReads[1].d);void 0`); await wait(20);
    await evalJS(`heldReads[0].resolve(heldReads[0].d);void 0`); await wait(20);
    await check(`aimData.game[0]===1280&&$('aim-game-w').value==='1280'`, 'old response cannot overwrite latest');
    await evalJS(`await resetAimFixture();readMode='hold';loadAimMatch();void 0`); await wait(20);
    await edit('aim-game-w',''); await evalJS(`heldReads.at(-1).resolve(heldReads.at(-1).d);void 0`); await wait(20);
    await check(`$('aim-game-w').value===''&&!aimLoading&&[...document.querySelectorAll('[data-aim-use]')].every(b=>b.disabled)`, 'invalid edit cancels in-flight result');
    await evalJS(`await resetAimFixture()`);
    await check(`await (async()=>{await loadAimMatch({game:[1280,960]});return !!aimCountFrame&&!!document.querySelector('[data-counting="true"]')})()`, 'live read updates count to new values before any save');
    await settled();
    await check(`await (async()=>{await loadAimMatch({game:[1280,960]});return [...document.querySelectorAll('.aim-meter i')].every(e=>e.style.clipPath.includes('100%'))})()`, 'every successful read fills the meter, including unchanged values');
    await evalJS(`await resetAimFixture()`);
    await evalJS(`document.querySelector('.aim-options').scrollIntoView({block:'center',behavior:'instant'});void 0`);
    const hoverPoint = await evalJS(`(()=>{const r=document.querySelector('.aim-option').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...hoverPoint}); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(220);
    await check(`!matchMedia('(hover:hover) and (pointer:fine)').matches||(()=>{const card=document.querySelector('.aim-option');return Math.abs(new DOMMatrix(getComputedStyle(card).transform).m42+2)<.01&&Math.abs(new DOMMatrix(getComputedStyle(card.querySelector('.aim-option-head').firstElementChild).transform).m41-2)<.01})()`, 'fine-pointer hover lifts cards and nudges icons');
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
    await evalJS(`$('aim-how').open=true;void 0`); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(40);
    await evalJS(`$('aim-how').open=false;$('aim-how').open=true;void 0`); await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(320);
    await check(`$('aim-how').open&&$('aim-how').dataset.aimOpen==='ready'&&document.querySelectorAll('.aim-step-art').length===4&&[...document.querySelectorAll('.aim-step-art')].every(e=>getComputedStyle(e).opacity==='1')`, 'rapid disclosure reopen finishes one sequence without duplicated steps');
    await evalJS(`$('aim-how').open=false;void 0`);
    const themes = await evalJS('THEMES.map(t=>t[0])');
    for (const width of [860,1100,1440]) {
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:1180,deviceScaleFactor:1,mobile:false});
      for (const theme of themes) {
        await evalJS(`applyTheme(${JSON.stringify(theme)});$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});document.activeElement.blur()`);
        await check(`document.documentElement.scrollWidth<=innerWidth&&$('aimmatch-card').scrollWidth<=$('aimmatch-card').clientWidth+1`, width+' '+theme+' no overflow');
        await check(`!!getComputedStyle($('aimmatch-card')).getPropertyValue('--ink')&&[...document.querySelectorAll('.aim-option')].every(e=>e.getBoundingClientRect().width>90)`, width+' '+theme+' usable choices');
        await check(`[...document.querySelectorAll('.aim-field input,.aim-fill button')].every(e=>{const r=e.getBoundingClientRect();return r.width>=30&&r.right<=$('aimmatch-card').getBoundingClientRect().right})`, width+' '+theme+' usable inputs');
        await check(`[...document.querySelectorAll('.aim-fill button')].every(e=>e.getBoundingClientRect().right<=e.closest('.aim-field').getBoundingClientRect().right-3&&e.scrollWidth<=e.clientWidth+1)`, width+' '+theme+' picture labels stay inside their field');
        await check(`[...document.querySelectorAll('.aim-option,.aim-field,.aim-demo')].every(e=>e.scrollWidth<=e.clientWidth+1)&&[...document.querySelectorAll('.aim-demo-stage')].every(e=>Math.abs(e.clientWidth-e.clientHeight)<=1)`, width+' '+theme+' motion pictures fit');
        await check(`document.querySelectorAll('.aim-picture-caption').length===5&&[...document.querySelectorAll('.aim-demo-run')].every(e=>getComputedStyle(e).animationName.startsWith('aim-move'))&&getComputedStyle(document.querySelector('.aim-picture')).animationName==='aim-stretch'`, width+' '+theme+' all motion and captions present');
        await check(`await (async()=>{await Promise.all([...document.querySelectorAll('#aimmatch-card img')].map(e=>e.decode()));return [...document.querySelectorAll('#aimmatch-card img')].every(e=>e.naturalWidth===Number(e.getAttribute('width'))*2&&e.naturalHeight===Number(e.getAttribute('height'))*2&&e.alt.trim().length>4)&&[...document.querySelectorAll('.aim-picture-caption')].every(e=>e.querySelector('img.aim-png'))})()`, width+' '+theme+' transparent 2x PNGs load with plain alt text in every explanation');
        await evalJS(`$('aim-how').open=true;$('aim-fill-tip').previousElementSibling.focus();void 0`);
        await check(`$('aim-how').scrollWidth<=$('aim-how').clientWidth+1&&[...document.querySelectorAll('.aim-steps>div')].every(e=>e.getBoundingClientRect().width>70)&&getComputedStyle($('aim-fill-tip')).visibility==='visible'&&$('aim-fill-tip').getBoundingClientRect().left>0`, width+' '+theme+' explanations and tips fit');
        await evalJS(`$('aim-how').open=false;document.activeElement.blur();void 0`);
      }
    }
    await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await check(`[$('aimmatch-card'),...$('aimmatch-card').querySelectorAll('*')].every(e=>getComputedStyle(e).animationName==='none'&&getComputedStyle(e).transitionProperty==='opacity'&&getComputedStyle(e).transitionDelay==='0s')`, 'reduced motion allows gentle opacity fades only');
    await check(`(()=>{const p=document.querySelector('.aim-picture'),m=new DOMMatrix(getComputedStyle(p).transform);return Math.abs(m.a-2560/1500)<.001&&m.d===1&&[...document.querySelectorAll('.aim-track-rail i,.aim-mismatch-rail i')].every(e=>Math.abs(new DOMMatrix(getComputedStyle(e).transform).a-parseFloat(e.style.getPropertyValue('--aim-speed')))<.001)})()`, 'reduced motion shows final stretch and meter, not empty starts');
    await check(`[...document.querySelectorAll('.aim-demo-stage')].every((e,i)=>{const x=new DOMMatrix(getComputedStyle(e.querySelector('.aim-demo-run-x')).transform).m41,y=new DOMMatrix(getComputedStyle(e.querySelector('.aim-demo-run-y')).transform).m42;return x>0&&y>0&&Math.abs(x/y-(i===0?custom.ratio:1))<.01})`, 'reduced motion shows final unequal/equal travel');
    await evalJS(`document.querySelector('[data-aim-use="keep_side"]').click();void 0`); await wait(30);
    await check(`!aimCountFrame&&!document.querySelector('[data-counting]')&&document.querySelector('[data-aim-count="now:m_pitch"]').textContent==='0.037547'&&$('aimmatch-card').getAnimations({subtree:true}).every(a=>a.effect.getKeyframes().every(f=>!f.transform&&!f.clipPath))`, 'reduced motion save has exact final values and no transform animations');
    await evalJS(`await resetAimFixture();document.querySelector('[data-aim-fill="0"]').click();void 0`); await wait(30);
    await check(`getComputedStyle(document.querySelector('.aim-picture')).transform==='matrix(1, 0, 0, 1, 0, 0)'&&$('aimmatch-card').getAnimations({subtree:true}).every(a=>a.effect.getKeyframes().every(f=>!f.transform&&!f.clipPath))`, 'reduced motion bars have no movement transition');
    await evalJS(`await resetAimFixture()`);
    await fullMotion();
    for (const width of [1440,860]) {
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:width===1440?1700:2200,deviceScaleFactor:1,mobile:false});
      for (const theme of ['violet','daylight']) {
        await evalJS(`applyTheme('${theme}');moveSegThumb('settings-subtabs');$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});document.activeElement.blur()`);
        // Wait for the app's theme transitions before recording final colors.
        await wait(1100);
        // Freeze a clear stretched/peak-travel frame; live loops are checked above.
        await evalJS(`$('aimmatch-card').getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=a.animationName==='aim-stretch'?3000:a.animationName?.startsWith('aim-move')?1000:1000});void 0`);
        const clip = await evalJS(`(()=>{const r=$('aimmatch-card').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`);
        await check(`(()=>{const r=$('aimmatch-card').getBoundingClientRect();return r.y>=0&&r.bottom<=innerHeight})()`, width+' '+theme+' screenshot includes the full panel');
        fs.writeFileSync(path.join(out,(theme==='violet'?'dark':'daylight')+'-'+width+'.png'),await capturePanel(clip));
        if ((width===1440&&theme==='violet')||(width===860&&theme==='daylight')) {
          await evalJS(`$('aim-how').open=true;$('aim-game-tip').previousElementSibling.focus();$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});void 0`);
          await cmd('Page.captureScreenshot',{format:'jpeg',quality:30}); await wait(350);
          const expanded = await evalJS(`(()=>{const r=$('aimmatch-card').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`);
          await check(`$('aim-how').open&&getComputedStyle($('aim-game-tip')).opacity==='1'&&$('aimmatch-card').getBoundingClientRect().bottom<=innerHeight`, width+' '+theme+' explanation screenshot fits');
          fs.writeFileSync(path.join(out,(theme==='violet'?'dark':'daylight')+'-'+width+'-how-it-works.png'),await capturePanel(expanded));
          await evalJS(`$('aim-how').open=false;document.activeElement.blur();void 0`);
        }
      }
    }
    // Chrome's own canvas/WebM encoder records real screenshot frames. No ffmpeg,
    // Playwright dependency, production recorder, or game/config writes needed.
    let video = 'Skipped: Chrome canvas recording is unavailable';
    if (await evalJS(`typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function'`)) {
      await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1800,deviceScaleFactor:1,mobile:false});
      // Fixture-only scroll room keeps the same crop when the disclosure opens
      // or closes; otherwise scroll anchoring shifts the whole panel in-frame.
      await evalJS(`(()=>{const spacer=document.createElement('div');spacer.style.cssText='height:1800px;grid-column:1/-1;pointer-events:none';$('aimmatch-card').parentElement.append(spacer)})()`);
      await evalJS(`await resetAimFixture();applyTheme('violet');moveSegThumb('settings-subtabs');$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});document.activeElement.blur();void 0`);
      await wait(1100);
      await cmd('Page.captureScreenshot',{format:'png'});
      const clip = await evalJS(`(()=>{$('aim-how').open=true;$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});const r=$('aimmatch-card').getBoundingClientRect();const clip={x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width/2)*2,height:Math.ceil((r.height+65)/2)*2,scale:1};$('aim-how').open=false;$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});return clip})()`);
      await check(`${clip.y}+${clip.height}<=innerHeight`, 'video crop includes the full expanded panel and save feedback');
      await evalJS(`(()=>{const canvas=document.createElement('canvas');canvas.width=${clip.width};canvas.height=${clip.height};const context=canvas.getContext('2d',{alpha:false});context.fillStyle=getComputedStyle($('aimmatch-card')).backgroundColor;context.fillRect(0,0,canvas.width,canvas.height);const stream=canvas.captureStream(0);const mimeType=['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:8000000});window.aimRecording={canvas,context,stream,recorder,chunks:[]};recorder.ondataavailable=e=>{if(e.data.size)aimRecording.chunks.push(e.data)};recorder.start(200);$('aimmatch-card').getAnimations({subtree:true}).forEach(a=>{a.currentTime=0;a.play()});aimEntranceSeen=false;delete $('aimmatch-card').dataset.aimEntered;$('aimmatch-card').dataset.aimEnter='start'})()`);
      let framePending = null, frameError = null, frames=0;
      onScreencast = frame => {
        cmd('Page.screencastFrameAck',{sessionId:frame.sessionId}).catch(e=>{frameError=e});
        // Drop a frame if its predecessor is still decoding; never queue stale frames.
        if (framePending) return;
        framePending = evalJS(`await (async()=>{const frame=new Image();frame.src='data:image/jpeg;base64,${frame.data}';await frame.decode();aimRecording.frameSize=[frame.naturalWidth,frame.naturalHeight];const sx=frame.naturalWidth/1440,sy=frame.naturalHeight/1800;aimRecording.context.fillRect(0,0,aimRecording.canvas.width,aimRecording.canvas.height);aimRecording.context.drawImage(frame,${clip.x}*sx,${clip.y}*sy,${clip.width}*sx,${clip.height}*sy,0,0,${clip.width},${clip.height});aimRecording.stream.getVideoTracks()[0].requestFrame()})()`)
          .then(()=>{frames++}).catch(e=>{frameError=e}).finally(()=>{framePending=null});
      };
      await cmd('Page.startScreencast',{format:'jpeg',quality:88,maxWidth:1440,maxHeight:1800,everyNthFrame:1});
      const started = Date.now(); let entered=false, opened=false, closed=false, bars=false, fill=false, saved=false;
      while (Date.now()-started<13000) {
        const elapsed = Date.now()-started;
        if (!entered && elapsed>300) { await evalJS(`aimStartEntrance();void 0`); entered=true; }
        if (!opened && elapsed>3000) { await evalJS(`$('aim-how').querySelector('summary').click();$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});void 0`); opened=true; }
        if (!closed && elapsed>7200) { await evalJS(`$('aim-how').querySelector('summary').click();$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});void 0`); closed=true; }
        if (!bars && elapsed>8000) { await evalJS(`document.querySelector('[data-aim-fill="0"]').click();void 0`); bars=true; }
        if (!fill && elapsed>9200) { await evalJS(`document.querySelector('[data-aim-fill="1"]').click();void 0`); fill=true; }
        if (!saved && elapsed>10600) { await evalJS(`document.querySelector('[data-aim-use="keep_side"]').click();$('aimmatch-card').scrollIntoView({block:'start',behavior:'instant'});void 0`); saved=true; }
        await wait(65);
      }
      await cmd('Page.stopScreencast'); onScreencast=null;
      await framePending; if(frameError)throw frameError;
      const encoded = await evalJS(`await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('WebM encoding timeout')),10000);aimRecording.recorder.onstop=()=>{const blob=new Blob(aimRecording.chunks,{type:'video/webm'});aimRecording.blob=blob;const reader=new FileReader();reader.onload=()=>{clearTimeout(timer);resolve(reader.result.split(',')[1])};reader.readAsDataURL(blob);aimRecording.stream.getTracks().forEach(t=>t.stop())};aimRecording.recorder.stop()})`);
      assert(typeof encoded==='string','Chrome returned encoded WebM bytes');
      const videoPath = path.join(out,'dark-1440-motion.webm');
      fs.writeFileSync(videoPath,Buffer.from(encoded,'base64'));
      await check(`await new Promise(resolve=>{const timer=setTimeout(()=>resolve(false),10000);const v=document.createElement('video');v.onloadeddata=()=>{clearTimeout(timer);window.aimRecordedVideo=v;resolve(v.videoWidth===${clip.width}&&v.videoHeight===${clip.height}&&v.readyState>=2)};v.onerror=()=>{clearTimeout(timer);resolve(false)};v.src=URL.createObjectURL(aimRecording.blob);v.load()})`, 'recorded WebM decodes at the expected size');
      assert(fs.statSync(videoPath).size>10000&&frames>10,'WebM has video frames'); checks++;
      // Extract four decoded frames for visual review; this contact sheet stays in temp.
      const previewHeight=Math.round(600*clip.height/clip.width);
      await evalJS(`window.aimVideoPreview=document.createElement('canvas');aimVideoPreview.width=1200;aimVideoPreview.height=${previewHeight*2};void 0`);
      for (const [i,time] of [.4,2.4,4.5,12.6].entries()) {
        await evalJS(`await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Recorded WebM seek timeout')),10000);const v=aimRecordedVideo;v.onseeked=()=>{clearTimeout(timer);aimVideoPreview.getContext('2d').drawImage(v,${i%2*600},${Math.floor(i/2)*previewHeight},600,${previewHeight});resolve()};v.currentTime=${time}})`);
      }
      const preview=await evalJS(`aimVideoPreview.toDataURL('image/png').split(',')[1]`);
      const previewPath=path.join(work,'video-contact-sheet.png');
      fs.writeFileSync(previewPath,Buffer.from(preview,'base64'));
      video = {path:videoPath,frames,sourceSize:await evalJS('aimRecording.frameSize'),bytes:fs.statSync(videoPath).size,review:previewPath};
    }
    console.log(JSON.stringify({checks, themes:themes.length, widths:[860,1100,1440], screenshots:out, video, fixture:path.join(work,'preview.html')}));
  } finally { socket?.close(); browser.kill(); }
})().catch(e => {console.error(e);process.exitCode=1;});
