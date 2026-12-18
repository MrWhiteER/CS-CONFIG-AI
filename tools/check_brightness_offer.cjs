// Headless Chrome check of the brightness offer card (assets/brightness).
// Stubs the app's api()/status()/esc(); checks focus, exit and answer flows.
//   node tools/check_brightness_offer.cjs [screenshot.png]
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const asset = n => fs.readFileSync(path.join(root, 'cs2cfg/web/assets/brightness', n), 'utf8');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bright-check-'));
const page = `<!doctype html><html><head><meta charset="utf-8"><style>
:root{--ink:#e8eef6;--muted:#8a97a8;--accent:#4cc2ff;--good:#3ddc84;--line:rgba(255,255,255,.12);--panel-2:#141b26;--bg:#0b1018}
body{margin:0;background:var(--bg);font:13px system-ui,"Segoe UI",sans-serif;color:var(--ink);height:100vh}
${asset('offer.css')}</style></head><body><input id="other">
<script>
window.calls=[];window.notes=[];window.replies=[];
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function status(t,o){notes.push(String(t&&t.message||t));}
async function api(p,b){calls.push([p,b]);const r=replies.shift();if(!r)return{ok:true,state:'quiet'};return r;}
</script><script>${asset('offer.js')}</script></body></html>`;
fs.writeFileSync(path.join(work, 'index.html'), page);
const OFFER = {ok:true,state:'offer',key:'2.5000->1.6900',from:'2.5',to:'1.69',from_pct:84,to_pct:110,file:'mrwhiteer/mainsettings/gamesettings.vcfg',adds_line:false};

(async () => {
  const chrome = cp.spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', '--remote-debugging-port=0',
     '--user-data-dir=' + path.join(work, 'chrome'), 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true});
  let socket, passed = 0;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let err = ''; const t = setTimeout(() => reject(Error('Chrome startup timeout')), 15000);
      chrome.stderr.on('data', c => { err += c; const m = err.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); resolve(m[1]); } });
    });
    socket = new WebSocket(endpoint);
    await new Promise((res, rej) => { socket.onopen = res; socket.onerror = rej; });
    let id = 0; const pending = new Map();
    socket.onmessage = e => { const r = JSON.parse(e.data); if (r.id) { const p = pending.get(r.id); pending.delete(r.id); r.error ? p.reject(Error(JSON.stringify(r.error))) : p.resolve(r.result); } };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, {resolve, reject}); socket.send(JSON.stringify({id: n, method, params, sessionId})); });
    const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
    const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
    const cmd = (m, p) => send(m, p, sessionId);
    const js = async expression => { const r = await cmd('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true, replMode: true}); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const ok = async (expr, name) => { assert(await js(expr), name); passed++; console.log('ok', name); };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await cmd('Emulation.setDeviceMetricsOverride', {width: 1100, height: 700, deviceScaleFactor: 2, mobile: false});
    await cmd('Page.enable');
    await cmd('Page.navigate', {url: 'file:///' + path.join(work, 'index.html').replace(/\\/g, '/')});
    await wait(500);

    // Game running, nothing changed: no card, one cheap check per focus.
    await wait(300); await js(`calls.length=0;replies.length=0;replies.push({ok:true,state:'quiet'});dispatchEvent(new Event('focus'));`); await wait(100);
    await ok(`!document.querySelector('.bright-offer') && calls.length===1`, 'quiet focus shows nothing');
    // Status reads while playing never ask anything.
    await js(`cs2Brightness.game(true);cs2Brightness.game(true);`); await wait(50);
    await ok(`calls.length===1`, 'no checks while the game keeps running');
    // Focus during the game with a change: card, no focus stolen.
    await js(`document.getElementById('other').focus();replies.push(${JSON.stringify(OFFER)});dispatchEvent(new Event('focus'));`); await wait(300);
    await ok(`!!document.querySelector('.bright-offer')`, 'focus shows the offer');
    await ok(`document.activeElement.id==='other'`, 'offer does not take focus');
    await ok(`document.querySelector('.bright-offer .mv').textContent==='84%→110%'`, 'shows 84% -> 110%');
    // Same change again on focus and on exit: still one card.
    await js(`replies.push(${JSON.stringify(OFFER)});dispatchEvent(new Event('focus'));`); await wait(150);
    await js(`replies.push(${JSON.stringify(OFFER)});cs2Brightness.game(false);`); await wait(150);
    await ok(`document.querySelectorAll('.bright-offer').length===1`, 'offered once across focus and exit');
    const shot = await cmd('Page.captureScreenshot', {format: 'png'});
    const out = process.argv[2] || path.join(work, 'offer.png');
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    // Keep old -> decline sent, card gone, nothing saved.
    await js(`replies.push({ok:true,saved:false});document.querySelector('.bright-offer .keep').click();`); await wait(300);
    await ok(`JSON.stringify(calls.at(-1))===JSON.stringify(['/api/brightness/answer',{save:false,key:'2.5000->1.6900'}])`, 'keep old sends a no');
    await ok(`!document.querySelector('.bright-offer') && notes.length===0`, 'no card and no message after no');
    // A new change, saved after exit (file settling first, retried).
    const NEXT = {...OFFER, key: '2.5000->1.8000', to: '1.8', to_pct: 106};
    await js(`cs2Brightness.game(true);replies.push({ok:true,state:'settling'},${JSON.stringify(NEXT)});cs2Brightness.game(false);`);
    await wait(3600);
    await ok(`!!document.querySelector('.bright-offer') && calls.at(-1)[0]==='/api/brightness/check'`, 'exit retries a settling file, then offers');
    await js(`replies.push({ok:true,saved:true,value:'1.8',percent:106});document.querySelector('.bright-offer .save').click();`); await wait(300);
    await ok(`calls.at(-1)[1].save===true && notes.at(-1)==='Brightness 106% saved'`, 'save sends a yes and confirms');
    // Focus right as CS2 writes its file: retried, not dropped.
    const THIRD = {...OFFER, key: '2.5000->1.7000', to: '1.7', to_pct: 109};
    await js(`replies.push({ok:true,state:'settling'},${JSON.stringify(THIRD)});dispatchEvent(new Event('focus'));`);
    await wait(2000);
    await ok(`document.querySelector('.bright-offer')?.dataset.key==='2.5000->1.7000'`, 'focus retries a settling file');
    // Answered in the popup window: this card goes away on the next look.
    await js(`replies.push({ok:true,state:'declined'});dispatchEvent(new Event('focus'));`); await wait(400);
    await ok(`!document.querySelector('.bright-offer')`, 'card closes once answered elsewhere');
    console.log(`brightness offer: ${passed} passed; screenshot ${out}`);
  } finally {
    socket?.close(); chrome.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
