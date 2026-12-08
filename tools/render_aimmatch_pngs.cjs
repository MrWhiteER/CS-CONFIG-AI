/* Original Aim Match diagrams. Regenerate transparent PNGs at 2x, with Chrome:
   node tools/render_aimmatch_pngs.cjs   (CHROME_PATH may override Chrome.) */
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const out = path.resolve(__dirname, '../cs2cfg/web/assets/aimmatch');
const stroke = '#7b8da8', amber = '#d89942', teal = '#2caa99';
const cross = (x,y,r=11,color=teal) => `<g stroke="${color}"><circle cx="${x}" cy="${y}" r="${r}"/><path d="M${x-r-5} ${y}h10m${2*r-10} 0h10M${x} ${y-r-5}v10m0 ${2*r-10}v10"/></g>`;
const arrows = (x,y,w,h,color=stroke) => `<g stroke="${color}"><path d="M${x-w} ${y}H${x+w}m-6-5 6 5-6 5M${x-w+6} ${y-5}l-6 5 6 5M${x} ${y-h}V${y+h}m-5-6 5 6 5-6M${x-5} ${y-h+6}l5-6 5 6"/></g>`;
const scene = `<path fill="${stroke}" fill-opacity=".16" d="M0 120V60l29-20 25 18V27h26V9h34v41l22-12 24 22v60Z"/><path d="M0 91h160M18 120l46-41m78 41L96 79M54 27v52h26V9m34 41v29h22V38" opacity=".5"/><rect x="18" y="66" width="25" height="25" rx="2" fill="${amber}" fill-opacity=".18"/><path d="m18 66 25 25m0-25L18 91" stroke="${amber}"/>${cross(81,61,13)}`;
const screen = (x,w,stretched=false,bars=false) => `<rect x="10" y="10" width="140" height="84" rx="7" fill="${stroke}" fill-opacity=".05"/><path d="M65 104h30m-15-10v10"/><svg x="${x}" y="17" width="${w}" height="70" viewBox="0 0 160 120" preserveAspectRatio="none">${scene}</svg>${bars?'<path d="M17 18h17v68H17zm109 0h17v68h-17z" fill="#354258" fill-opacity=".7" stroke="none"/>':''}${stretched?`<path stroke="${amber}" d="M20 53h17m-5-5 5 5-5 5m108-5h-17m5-5-5 5 5 5"/>`:''}`;
const art = {
  'game-frame': [160,112,screen(34,92)],
  'stretched-screen': [160,112,screen(17,126,true)],
  'black-bars': [160,112,screen(34,92,false,true)],
  'mouse-move': [160,112,`<rect x="61" y="24" width="38" height="64" rx="19" fill="${stroke}" fill-opacity=".13"/><path d="M80 25v24m-19 0h38m-19-15v6"/>${arrows(80,56,65,48,teal)}`],
  'aim-overshoot': [160,112,`<path d="M18 58h124M80 20v76" stroke-dasharray="3 5" opacity=".6"/><circle cx="110" cy="58" r="16" stroke-dasharray="3 5"/>${cross(136,58,11,amber)}${cross(80,82,11,stroke)}<path d="M20 58h98m-6-5 6 5-6 5M80 24v42m-5-6 5 6 5-6" stroke="${amber}"/>`],
  'aim-even': [160,112,`<path d="M18 58h124M80 20v76" stroke-dasharray="3 5" opacity=".6"/>${cross(116,58,11)}${cross(80,94,11)}<path d="M32 58h63m-6-5 6 5-6 5M80 10v63m-5-6 5 6 5-6" stroke="${teal}"/><path d="m127 22 5 5 11-12" stroke="${teal}"/>`],
  'source-windows': [40,40,`<rect x="4" y="5" width="32" height="24" rx="3"/><path d="M15 35h10m-5-6v6M10 11h8v6h-8zm12 0h8v6h-8zm-12 10h8v3h-8zm12 0h8v3h-8z"/>`],
  'source-game': [40,40,`<path d="M12 12h16c5 0 8 14 7 18-2 5-7-1-10-4H15c-3 3-8 9-10 4-1-4 2-18 7-18Z"/><path d="M11 19h8m-4-4v8m11-5h.1m4 5h.1" stroke="${teal}"/>`],
  'source-video': [40,40,`<rect x="4" y="6" width="32" height="27" rx="4"/><path d="M12 12v15m8-15v15m8-15v15"/><path d="M9 17h6m2 7h6m2-10h6" stroke="${teal}" stroke-width="4"/>`],
  'source-nvidia': [40,40,`<rect x="3" y="8" width="34" height="24" rx="4"/><path d="M8 21c8-12 17-12 24 0-8 9-16 9-24 0Z" stroke="${teal}"/><circle cx="21" cy="20" r="4" stroke="${teal}"/><path d="M10 32v4m7-4v4m7-4v4m7-4v4"/>`],
  'source-mouse': [40,40,`<rect x="10" y="5" width="20" height="31" rx="10"/><path d="M20 5v12m-10 0h20m-10-7v3" stroke="${teal}"/>`],
  'game-scene': [160,120,scene],
  'crosshair': [40,40,cross(20,20,11)]
};
(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(),'aim-png-'));
  const chrome = cp.spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless','--no-sandbox','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+work,'about:blank'],
    {stdio:['ignore','ignore','pipe'],windowsHide:true});
  let socket;
  try {
    const endpoint = await new Promise((resolve,reject)=>{let log='';const timer=setTimeout(()=>reject(Error('Chrome timeout')),15000);chrome.on('error',reject);chrome.stderr.on('data',c=>{log+=c;const m=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});});
    socket = new WebSocket(endpoint); await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
    let next=0; const pending=new Map();
    socket.onmessage=e=>{const r=JSON.parse(e.data);if(r.id){const p=pending.get(r.id);pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}};
    const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,sessionId}));});
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    for (const [name,[w,h,body]] of Object.entries(art)) {
      const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
      const r=await send('Runtime.evaluate',{expression:`(async()=>{const img=new Image();img.src=${JSON.stringify('data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64'))};await img.decode();const c=document.createElement('canvas');c.width=${w*2};c.height=${h*2};c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/png').split(',')[1]})()`,awaitPromise:true,returnByValue:true},sessionId);
      if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));
      fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.result.value,'base64'));
    }
    console.log(`Rendered ${Object.keys(art).length} transparent 2x PNGs in ${out}`);
  } finally {socket?.close();chrome.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
