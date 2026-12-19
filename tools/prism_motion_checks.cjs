'use strict';
const fs=require('fs'),path=require('path');
module.exports=async({evaluate:e,check,shot,idle,send,delay,errors,audits,screenshots,out})=>{
  const pointer=()=>e(`document.documentElement.dataset.prismInput='pointer'`);
  const go=async(tab)=>{await pointer();await e(`selectTab('${tab}');document.querySelector('.scroll').scrollTop=0;status.clear();document.activeElement?.blur()`);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});};
  async function click(selector) {
    if(selector.startsWith('.pd-direct')||selector==='.pd-more'){await e(`document.querySelector('.pd-trigger').click()`);await delay(200)}
    const p=await e(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});
  }
  // Sample on the frame after the controller's own flush: event-ordered, not a wall-clock guess.
  const flushed=()=>e(`new Promise(r=>requestAnimationFrame(()=>r(PrismMotion.pending)))`);
  const landed=()=>e(`Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>0))).then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))`);
  const motion=async()=>{await flushed();return e(`document.getAnimations().filter(a=>a.playState==='running').map(a=>({target:a.effect?.target?.id||a.effect?.target?.getAttribute('class'),frames:a.effect.getKeyframes(),timing:a.effect.getTiming()}))`);};
  const props=frames=>frames.every(f=>Object.keys(f).every(k=>['offset','computedOffset','easing','composite','transform','opacity'].includes(k)));
  await check('motion controller loaded and existing panels preserved',`!!PrismMotion&&document.querySelectorAll('.tab-panel').length===13`);
  await delay(700);await e('status.clear()');
  await go('cs2');
  let running=await motion();audits.push({name:'first tool entrance',animations:running});
  await check('tool entrance runs on the compositor',running.some(a=>a.frames.some(f=>f.transform))&&running.every(a=>props(a.frames)));
  await check('tool group completes inside 300 ms',running.every(a=>a.timing.duration+a.timing.delay<=300));
  await check('one entrance per container, no nested flights',`(()=>{const a=document.getAnimations().filter(a=>a.playState==='running'&&!(a instanceof CSSTransition)&&a.effect?.target?.closest('.tab-panel')&&a.effect.getKeyframes().some(f=>'opacity'in f)).map(a=>a.effect.target);return !a.some(el=>a.some(parent=>parent!==el&&parent.contains(el)))})()`);
  await landed();await check('completed flights release animation effects',`PrismMotion.active===0&&!PrismMotion.pending`);
  // Deliberate first-load sibling cards, then repeated entry as one gesture.
  // The survey reply is part of the first view: read it before the visit so the
  // wave is judged on real cards, not on how fast this runner answers HTTP.
  await e(`loadFixes()`);
  await go('launcher');await flushed();await e(`selectTab('fix')`);
  const wave=await motion();audits.push({name:'first Fix It wave',animations:wave});
  await check('first tool uses non-uniform overlapping support delays',wave.some(a=>a.timing.delay===40)&&wave.some(a=>a.timing.delay===70)&&wave.every(a=>a.timing.delay+a.timing.duration<300));
  for(const tab of ['inventory','skins','cs2','keyboard','builder','workshop','files','fix','faceit','launcher']) {await go(tab);await delay(15);}
  await landed();
  await check('rapid navigation leaves one panel and no old flights',`document.querySelectorAll('.tab-panel:not(.hidden)').length===1&&activeTab==='launcher'&&PrismMotion.active===0&&document.getAnimations().every(a=>a.playState!=='running')`);
  await go('cs2');await flushed();
  await check('repeated navigation is one short entrance, no stagger',`(()=>{const a=document.querySelector('[data-panel=cs2]').getAnimations();return a.length===1&&a[0].effect.getTiming().delay===0&&a[0].effect.getTiming().duration===160})()`);
  await go('settings');await e(`setSettingsSub('config')`);await delay(30);await e(`setSettingsSub('sound')`);await delay(30);await e(`setSettingsSub('mouse')`);await delay(350);
  await check('sub-tab reversal leaves only its selected pane',`settingsSub==='mouse'&&document.querySelectorAll('[data-panel=settings] .subpane:not(.hidden)').length===1&&PrismMotion.active===0`);
  // The old layout-based segment thumb now uses the shared finite spring.
  await pointer();await e(`setSettingsSub('config')`);await delay(35);
  await check('gear segments move with transform only',`(()=>{const t=document.querySelector('#settings-subtabs>.seg-thumb');return t.style.transform.includes('translate')&&!t.style.left&&!t.style.width&&t.getAnimations().every(a=>a.effect.getKeyframes().every(f=>Object.keys(f).every(k=>['offset','computedOffset','easing','composite','transform','opacity'].includes(k))))})()`);
  const before=await e(`getComputedStyle(document.querySelector('#settings-subtabs>.seg-thumb')).transform`);
  await e(`setSettingsSub('sound')`);
  const after=await e(`getComputedStyle(document.querySelector('#settings-subtabs>.seg-thumb')).transform`);
  await check('mid-flight segment retarget starts from its current position',Math.abs(new DOMMatrixLike(before).x-new DOMMatrixLike(after).x)<15);
  await delay(350);
  await go('cs2');await delay(300);
  // Hover and cancelled press use actual pointer events and CSS transitions.
  const pos=await e(`(()=>{const r=document.querySelector('.prism-gear').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...pos});await delay(180);
  await check('icon responds to fine-pointer hover',`getComputedStyle(document.querySelector('.prism-gear [data-prism-motion-icon]')).transform!=='none'`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...pos});await delay(80);
  await check('button squish is a real press',`new DOMMatrix(getComputedStyle(document.querySelector('.prism-gear')).transform).a<.99`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:4,y:4});await delay(200);
  await check('cancelled press returns to rest without queued effects',`getComputedStyle(document.querySelector('.prism-gear')).transform==='none'||new DOMMatrix(getComputedStyle(document.querySelector('.prism-gear')).transform).a===1`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  await e(`document.querySelector('.prism-gear').focus()`);await delay(25);
  await check('keyboard focus gets an immediate explanation without motion',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').dataset.keyboard==='true'&&document.querySelector('#prism-tooltip').getAnimations().length===0`);
  await e(`selectTab('inventory')`);await delay(40);
  await check('keyboard navigation never choreographs a view',`PrismMotion.active===0&&document.querySelector('[data-panel=inventory]').getAnimations({subtree:true}).length===0`);
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await delay(80);
  await go('fix');running=await motion();audits.push({name:'reduced entrance',animations:running});
  await check('reduced motion collapses choreography to a short fade',running.length>0&&running.every(a=>a.timing.delay===0&&a.timing.duration<=160&&a.frames.every(f=>!('transform'in f))));
  await landed();await check('reduced motion releases every motion flight',`PrismMotion.active===0`);
  await e(`appAsk('Keep your unsaved settings?',{yes:'Save changes',no:'Keep editing'});void 0`);await delay(30);
  running=await motion();await check('reduced-motion dialog uses opacity only',running.every(a=>a.frames.every(f=>!('transform'in f))));await e(`document.querySelector('[data-ask=no]').click()`);
  await send('Emulation.setEmulatedMedia',{features:[]});
  await go('launcher');await delay(350);
  await click('.prism-gear');await delay(30);
  await e(`appAsk('Keep your unsaved settings?',{yes:'Save changes',no:'Keep editing'});void 0`);
  await e(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  running=await motion();audits.push({name:'dialog entrance',animations:running});await check('dialog pops from .97, never zero scale',running.some(a=>a.target?.includes('modal')&&a.frames.some(f=>f.transform?.includes('0.97')))&&running.every(a=>props(a.frames)));
  await e(`document.querySelector('[data-ask=no]').click()`);await delay(40);
  await check('dismissed dialog cancels its entrance immediately',`![...document.querySelectorAll('.app-ask')].length&&PrismMotion.targets.every(el=>el.isConnected&&!el.matches('.modal'))`);
  await pointer();await e(`status('Your settings are ready.',{id:'motion-check',kind:'done'})`);await delay(35);
  await check('toast entrance is a retargetable CSS transition',`document.querySelector('.status-card').getAnimations().some(a=>a instanceof CSSTransition)&&getComputedStyle(document.querySelector('.status-card')).animationName==='none'`);
  await e(`status('Updated settings are ready.',{id:'motion-check',kind:'done'})`);await delay(15);
  await check('repeated toast updates retain one card',`document.querySelectorAll('.status-card').length===1`);
  await e(`status.dismiss('motion-check')`);await delay(25);
  await check('toast exit retargets without restarting a keyframe',`document.querySelector('.status-card').classList.contains('leaving')&&getComputedStyle(document.querySelector('.status-card')).animationName==='none'`);
  await delay(230);await check('toast removal cleans up the queue and DOM',`!document.querySelector('.status-card')`);
  await go('settings');await e(`setSettingsSub(settingsSub==='sound'?'config':'sound')`);await delay(30);
  await e(`Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))`);
  audits.push({name:'hidden lifecycle',detail:await e(`({active:PrismMotion.active,pending:PrismMotion.pending,animations:document.getAnimations().filter(a=>a.playState==='running').map(a=>({name:a.animationName,target:a.effect?.target?.outerHTML.slice(0,180)}))})`)});
  await check('hiding the page cancels flights, pending frames and loops',`PrismMotion.active===0&&!PrismMotion.pending&&document.getAnimations().every(a=>a.playState!=='running')`);
  await e(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`);await delay(100);
  await check('returning to the page does not replay old entrances',`PrismMotion.active===0&&!PrismMotion.pending`);
  await go('launcher');await delay(350);
  await click('#updc');await delay(35);
  await check('existing dialog opens through its hidden wrapper with one entrance',`PrismMotion.targets.some(el=>el.matches('.updc-dialog'))&&!PrismMotion.targets.some(el=>el.matches('.updc-veil'))`);
  await e(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);await delay(60);
  await check('existing dialog close cancels its hidden flight',`!PrismMotion.targets.some(el=>el.matches('.updc-dialog'))`);
  await go('cs2');await delay(300);
  await e(`document.querySelector('[data-panel=cs2]').insertAdjacentHTML('afterbegin','<section id="motion-many" style="height:160px;overflow:hidden">'+Array.from({length:200},(_,i)=>'<div class="skin-card" style="height:80px">Item '+i+'</div>').join('')+'</section>')`);await delay(35);
  await check('large lists never create offscreen entrance layers',`PrismMotion.active<12&&PrismMotion.targets.every(el=>{const r=el.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0})`);
  await e(`document.querySelector('#motion-many').remove()`);await delay(40);
  await check('removing a list releases all detached animation targets',`PrismMotion.targets.every(el=>el.isConnected)`);
  await go('launcher');await delay(300);
  await e(`(async()=>{const original=api;try{api=async(route,body)=>{const d=await original(route,body);if(route==='/api/monitor')d.cpu.percent=47;return d;};await pollLive();}finally{api=original;}})()`);
  await check('live sensor changes show exact values without text or stroke tweens',`document.querySelector('#live-gauges .val').textContent==='47'&&homeMotion.jobs.size===0&&!homeMotion.raf`);
  await e(`pollLive()`);
  await click('.pd-direct [data-pick=quality]');
  running=await motion();await check('profile picker uses bounded transform and opacity only',running.every(a=>props(a.frames)&&a.timing.duration<=300));
  // Every changed screen, gear subsection and floating surface, dark and day.
  const screens=[['play','launcher'],['stats','faceit'],['inventory','inventory'],['skins','skins'],['advanced','cs2'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['workshop','workshop'],['files','files'],['fixit','fix'],['gear','settings']];
  for(const [name,tab] of screens) {
    await go(tab);await delay(350);
    const result=await e(`(async()=>{const p=document.querySelector('.tab-panel:not(.hidden)'),owners=new Set([...p.querySelectorAll('svg,.ic,.hw-icon,.prism-icon,.glyph')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.width<=72&&r.height>0&&r.height<=72&&!el.closest('.hero-scene,.fc-plot,.fc-mini,.ms-svg,.aim-scene,.aim-target,.fix-wallpaper')}).map(el=>el.closest('button,a[href],input,select,textarea,[tabindex]')).filter(Boolean)),failures=[];for(const el of owners){if(el.disabled)continue;el.focus({preventScroll:true});await new Promise(r=>setTimeout(r,20));const t=document.querySelector('#prism-tooltip'),r=el.getBoundingClientRect();if(r.bottom>0&&r.top<innerHeight&&(!t.matches(':popover-open')||!/[a-z]{2}/i.test(t.textContent)))failures.push({el:el.outerHTML,tip:t.outerHTML,rect:{top:r.top,bottom:r.bottom},icons:[...el.querySelectorAll('svg,.prism-icon')].map(i=>({html:i.outerHTML.slice(0,200),rect:i.getBoundingClientRect().toJSON()}))});}document.activeElement?.blur();return {owners:owners.size,failures}})()`);
    audits.push({name:'all icon focus/'+name,...result});await check(name+': all visible icon owners have plain-words focus explanations',result.failures.length===0);
    await pointer();await idle('step5-'+name);
    await check(name+': no running idle animations or controller frames',`document.getAnimations().every(a=>a.playState!=='running')&&!PrismMotion.active&&!PrismMotion.pending&&!PrismGlass.diagnostics.pending`);
  }
  for(const theme of ['dark','day']) {
    await e(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);
    for(const [name,tab] of screens) {
      await go(tab);if(name==='play')await e(`PrismShell.applyPrefs({ui_mode:'simple'})`);await delay(350);
      await check(`${theme}/${name}: single usable original panel`, `activeTab==='${tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1&&document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1`);
      await shot(`step5-${name}-${theme}.png`);
      const detail=await e(`document.querySelector('.scroll').scrollHeight>document.querySelector('.scroll').clientHeight+100`);
      if(detail&&['play','advanced','controls','builder','files','fixit'].includes(name)){await e(`document.querySelector('.scroll').scrollTop=100000`);await shot(`step5-${name}-details-${theme}.png`);}
    }
    await go('gpu');await e(`document.querySelector('[data-settings-sub=nvidia]').click()`);await delay(350);await shot(`step5-nvidia-${theme}.png`);
    await go('settings');await delay(350);
    const subs=await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`);
    for(const sub of subs) {await e(`setSettingsSub('${sub}');document.querySelector('[data-panel=settings] .settings-box>.segwrap').scrollIntoView({block:'start'})`);await delay(350);await shot(`step5-gear-${sub}-${theme}.png`);}
    await go('launcher');await delay(350);await click('#dock-main');await delay(250);await shot(`step5-accounts-${theme}.png`);await e('dockToggle(false)');
    await click('#sp-toggle');await delay(300);await shot(`step5-server-regions-${theme}.png`);await e(`document.querySelector('#sp-panel').hidePopover()`);
    await click('#updc');await delay(300);await shot(`step5-update-dialog-${theme}.png`);await e(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await pointer();await e(`appAsk('Keep your unsaved settings?',{yes:'Save changes',no:'Keep editing'});void 0`);await delay(300);await shot(`step5-unsaved-dialog-${theme}.png`);await e(`document.querySelector('[data-ask=no]').click()`);
    await pointer();await e(`status('Your settings are ready.',{id:'capture',kind:'done'})`);await delay(250);await shot(`step5-toast-${theme}.png`);await e(`status.clear()`);
    await go('faceit');await delay(400);await e(`document.querySelector('[data-match]')?.click()`);await delay(300);await shot(`step5-match-dialog-${theme}.png`);await e(`document.querySelector('#mstat-back').classList.add('hidden')`);
    await pointer();await e(`openSetupWizard({step:'sound'});void 0`);await delay(400);await e(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);await shot(`step5-setup-dialog-${theme}.png`);await e(`document.querySelector('#setup-wizard').hidden=true;document.querySelector('.app').inert=false;setupSession=null`);
    await go('launcher');await delay(600);
    const gear=await e(`(()=>{const r=document.querySelector('.prism-gear .ic').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    // Time the hover delay inside the page (pointer event to popover toggle), so a slow runner cannot fake or break it.
    await e(`(()=>{const tip=document.querySelector('#prism-tooltip');window.__tipHover={};document.querySelector('.prism-gear').addEventListener('pointerover',()=>{__tipHover.over??=performance.now()},{once:true});tip.addEventListener('toggle',ev=>{if(ev.newState==='open')__tipHover.open??=performance.now()});window.__tipOpened=new Promise(r=>{const t=setTimeout(r,4000);tip.addEventListener('toggle',ev=>{if(ev.newState==='open'){clearTimeout(t);r()}})})})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...gear});await e('__tipOpened');
    await check(theme+': icon hover waits briefly',`__tipHover.open-__tipHover.over>=180`);
    await check(theme+': plain-words tooltip is themed glass',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Change how the app works.'&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')`);await shot(`step5-tooltip-${theme}.png`);
  }
  // Theme/viewport material and motion policy, including every focusable icon.
  for(const theme of await e('THEMES.map(t=>t[0])')) {
    await e(`applyTheme('${theme}')`);
    for(const width of [760,1100,1440]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await go('cs2');await delay(300);
      await check(`${theme}/${width}: compositor-only transitions`, `(()=>{const p=document.querySelector('[data-panel=cs2]');return [...p.querySelectorAll('*')].filter(el=>el.getClientRects().length).every(el=>getComputedStyle(el).transitionProperty.split(',').every(s=>['none','transform','opacity'].includes(s.trim())))})()`);
      await check(`${theme}/${width}: frame fit`, `document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1`);
      await e(`document.querySelector('.prism-gear').focus({preventScroll:true})`);await delay(25);
      await check(`${theme}/${width}: themed plain-words focus tooltip`, `document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Change how the app works.'&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')`);await e(`document.activeElement.blur()`);
    }
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
  // Slow down an actual first navigation gesture, capture its real WAAPI frames.
  await e(`applyTheme('violet')`);await go('launcher');await delay(400);await go('fix');await flushed();
  await e(`window.__motionFrames=document.getAnimations().filter(a=>a.playState==='running');__motionFrames.forEach(a=>a.pause())`);
  for(const at of [0,35,70,110,160,260]) {
    await e(`__motionFrames.forEach(a=>a.currentTime=${at})`);
    if(!process.env.PRISM_NO_CAPTURE){const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const name=`step5-motion-${at}-dark.png`;fs.writeFileSync(path.join(out,name),Buffer.from(r.data,'base64'));screenshots.push(name);}
  }
  await e(`__motionFrames.forEach(a=>a.cancel());PrismMotion.settle()`);
  await check('motion capture and cancellation release all effects',`PrismMotion.active===0`);
  await check('no browser exceptions',errors.length===0);
};
// The browser already checks the actual DOMMatrix. This tiny parser compares CDP
// snapshots without requiring DOM APIs in Node.
function DOMMatrixLike(value){const m=String(value).match(/^matrix\(([^)]+)\)/);this.x=m?Number(m[1].split(',')[4]):0;}
