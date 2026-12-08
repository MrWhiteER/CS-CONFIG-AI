/* Offline Aim Match integration check. Uses real UI, icons and theme CSS;
   canned API replies, no game/config/driver writes. Run: node tools/check_aimmatch.cjs */
const fs = require('fs'), path = require('path'), os = require('os');
const cp = require('child_process'), vm = require('vm'), assert = require('assert');
const {pathToFileURL} = require('url');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'cs2cfg/web/index.html'), 'utf8');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cs2-aimmatch-'));
const out = process.env.CS2CFG_TEST_PREVIEWS || path.join(root, 'docs/redesign/aim-match');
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
    ['--headless', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', '--remote-debugging-port=0', '--user-data-dir=' + path.join(work, 'chrome'), 'about:blank'],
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
    let id = 0; const pending = new Map();
    socket.onmessage = e => {const r=JSON.parse(e.data);if(r.id){const p=pending.get(r.id);pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}};
    const send = (method,params={},sessionId) => new Promise((resolve,reject) => {const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params,sessionId}));});
    const {targetId} = await send('Target.createTarget',{url:'about:blank'});
    const {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true});
    const cmd = (method,params) => send(method,params,sessionId);
    const evalJS = async expression => {
      const r = await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,replMode:true});
      if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const check = async (expression, name) => { assert(await evalJS(expression), name); checks++; };
    const wait = ms => new Promise(r => setTimeout(r,ms));
    const edit = async (id,value) => evalJS(`$('${id}').focus();$('${id}').value=${JSON.stringify(String(value))};$('${id}').dispatchEvent(new Event('input',{bubbles:true}));void 0`);
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
    await cmd('Page.enable'); await cmd('Page.navigate',{url:pathToFileURL(path.join(work,'preview.html')).href});
    await wait(300);
    await check(`!!document.querySelector('[data-aim-option="keep_side"]')`, 'three cards render');
    await check(`document.querySelectorAll('.aim-option').length===3`, 'Now plus both choices');
    await check(`document.querySelector('.aim-meter-number').textContent==='71%'`, '71 percent mismatch');
    await check(`document.querySelector('.aim-meter-title').textContent.includes('faster')`, 'correct faster direction');
    await check(`$('aim-native-source').textContent==='Windows'&&$('aim-game-source').textContent==='Video settings'&&$('aim-fill-source').textContent==='NVIDIA'&&$('aim-dpi-source').textContent==='Mouse'`, 'read provenance');
    await check(`!Object.keys(calls[0].body).length`, 'untouched readings are not overrides');
    await check(`document.querySelector('[data-aim-option="keep_side"] .aim-values').textContent.includes('0.037547')`, 'six digit precision');
    await check(`document.querySelector('[data-aim-option="keep_up"] .aim-distances').textContent.includes('88.7')`, 'turn distances');
    await check(`!$('aimmatch-out').textContent.match(/m_yaw|m_pitch|sensitivity_y_scale/)`, 'plain labels');
    await check(`document.querySelector('.aim-monitor').getAttribute('aria-label').includes('2560 by 1440')`, 'screen description');
    await edit('aim-game-w',1280);
    await check(`document.activeElement.id==='aim-game-w'&&[...document.querySelectorAll('[data-aim-use]')].every(b=>b.disabled)`, 'typing keeps focus and blocks stale save');
    await wait(350);
    await check(`document.activeElement.id==='aim-game-w'&&$('aim-game-w').value==='1280'`, 'reply preserves focus and edit');
    await check(`calls.at(-1).body.game.join(',')==='1280,1440'&&!('native' in calls.at(-1).body)&&!('dpi' in calls.at(-1).body)`, 'only edited size sent');
    await check(`$('aim-game-source').textContent==='Yours'&&$('aim-native-source').textContent==='Windows'`, 'edited source is honest');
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
    await check(`getComputedStyle(document.querySelector('.aim-glass')).backgroundColor==='rgb(5, 5, 7)'`, 'black bars use the Graphics screen color');
    await check(`document.querySelector('.aim-meter-title').textContent.includes('Already matched')`, 'matched state');
    await check(`[...document.querySelectorAll('.aim-option button')].every(b=>b.disabled&&b.textContent.includes('Matched'))`, 'no redundant save when matched');
    await evalJS(`document.querySelector('[data-aim-reload]').click();void 0`); await wait(30);
    await check(`$('aim-game-w').value==='1500'&&$('aim-game-source').textContent==='Video settings'&&!Object.keys(calls.at(-1).body).length`, 'reread restores auto detection');
    await evalJS(`running=true;document.querySelector('[data-aim-use="keep_side"]').click();void 0`); await wait(30);
    await check(`calls.at(-1).route==='/api/aimmatch/apply'&&calls.at(-1).body.choice==='keep_side'`, 'one click saves choice');
    await check(`$('aim-feedback').textContent.includes('Saved')&&document.querySelector('#aim-feedback kbd')?.textContent==='F8'`, 'in-game apply key');
    await check(`document.querySelector('.aim-meter-number').textContent==='1:1'&&!!document.querySelector('[data-aim-use="reset"]')`, 'save refreshes match and offers reset');
    await evalJS(`document.querySelector('[data-aim-use="reset"]').click();void 0`); await wait(30);
    await check(`calls.at(-1).body.choice==='reset'&&!document.querySelector('[data-aim-use="reset"]')`, 'reset to CS2 normal');
    await evalJS(`await resetAimFixture();document.querySelector('[data-aim-use="keep_up"]').click();void 0`); await wait(30);
    await check(`calls.at(-1).body.choice==='keep_up'&&$('aim-feedback').textContent.includes('when CS2 starts')`, 'other choice and closed-game feedback');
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
    const themes = await evalJS('THEMES.map(t=>t[0])');
    for (const width of [860,1100,1440]) {
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:1180,deviceScaleFactor:1,mobile:false});
      for (const theme of themes) {
        await evalJS(`applyTheme(${JSON.stringify(theme)});$('aimmatch-card').scrollIntoView({block:'start'});document.activeElement.blur()`);
        await check(`document.documentElement.scrollWidth<=innerWidth&&$('aimmatch-card').scrollWidth<=$('aimmatch-card').clientWidth+1`, width+' '+theme+' no overflow');
        await check(`!!getComputedStyle($('aimmatch-card')).getPropertyValue('--ink')&&[...document.querySelectorAll('.aim-option')].every(e=>e.getBoundingClientRect().width>90)`, width+' '+theme+' usable choices');
        await check(`[...document.querySelectorAll('.aim-field input,.aim-fill button')].every(e=>{const r=e.getBoundingClientRect();return r.width>=30&&r.right<=$('aimmatch-card').getBoundingClientRect().right})`, width+' '+theme+' usable inputs');
      }
    }
    await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await check(`[...$('aimmatch-card').querySelectorAll('*')].every(e=>getComputedStyle(e).animationName==='none'&&getComputedStyle(e).transitionDuration.split(',').every(v=>parseFloat(v)===0))`, 'reduced motion');
    await cmd('Emulation.setEmulatedMedia',{features:[]});
    for (const width of [1440,860]) {
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:width===1440?1050:1280,deviceScaleFactor:1,mobile:false});
      for (const theme of ['violet','daylight']) {
        await evalJS(`applyTheme('${theme}');moveSegThumb('settings-subtabs');$('aimmatch-card').scrollIntoView({block:'start'});document.activeElement.blur()`);
        // Wait for the app's theme transitions before recording final colors.
        await wait(1100);
        const clip = await evalJS(`(()=>{const r=$('aimmatch-card').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`);
        const shot = await cmd('Page.captureScreenshot',{format:'png',clip});
        fs.writeFileSync(path.join(out,(theme==='violet'?'dark':'daylight')+'-'+width+'.png'),Buffer.from(shot.data,'base64'));
      }
    }
    console.log(JSON.stringify({checks, themes:themes.length, widths:[860,1100,1440], screenshots:out, fixture:path.join(work,'preview.html')}));
  } finally { socket?.close(); browser.kill(); }
})().catch(e => {console.error(e);process.exitCode=1;});
