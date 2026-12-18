/* Step 11: production DOM/handlers, trusted CDP input, fixture HTTP only. */
'use strict';
const fs=require('fs'),path=require('path');
module.exports=async({evaluate:e,check,shot,idle,send,delay,calls,errors,audits,screenshots,out})=>{
 const point=s=>e(`(()=>{const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 const move=async s=>send('Input.dispatchMouseEvent',{type:'mouseMoved',...(typeof s==='string'?await point(s):s)});
 const click=async s=>{const p=await point(s);await move(p);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...p})};
 const key=async(key,code=key,extra={})=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code,...extra})};
 const settled=async()=>{await delay(210);await e(`Promise.all(document.getAnimations().filter(a=>a.effect?.target?.closest('#profile-rail')).map(a=>a.finished.catch(()=>{})))`)};
 const close=async()=>{await e(`document.querySelector('.prism-gear').focus({preventScroll:true});document.activeElement.blur()`);await move({x:2,y:2});await settled()};
 const open=async()=>{if(await e(`document.querySelector('#profile-rail').dataset.expanded!=='true'`))await click('.pd-trigger');await settled()};
 const resize=async width=>{await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await settled()};
 const go=async tab=>{await close();await e(`(async()=>{await selectTab('${tab}');document.querySelector('.scroll').scrollTop=0;status.clear()})()`);await delay(240)};
 const state=()=>e(`(()=>{
   const root=document.querySelector('#profile-rail'),t=root.querySelector('.pd-trigger'),rail=root.querySelector('.pd-rail');
   const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
   const visible=el=>!el.closest('[inert],[hidden]')&&getComputedStyle(el).visibility==='visible'&&getComputedStyle(el).opacity!=='0';
   return {expanded:root.dataset.expanded==='true',label:t.textContent.trim(),intent,trigger:rect(t),track:rect(root),glass:rect(root.querySelector('.pd-glass')),header:rect(root.closest('header')||document.querySelector('.prism-header')),
     siblings:['.prism-header-left','.prism-header .rail-foot','.scroll'].map(s=>rect(document.querySelector(s))),
     accessible:[...root.querySelectorAll('button')].filter(visible).map(b=>({pick:b.dataset.pick||b.className,tab:b.tabIndex,expanded:b.getAttribute('aria-expanded')})),
     inert:rail.inert,ariaHidden:rail.getAttribute('aria-hidden'),ariaExpanded:t.getAttribute('aria-expanded'),
     buttons:[...rail.querySelectorAll('[role=radio]')].map(b=>({...rect(b),pick:b.dataset.pick,checked:b.getAttribute('aria-checked'),label:b.getAttribute('aria-label')})),
     more:rect(rail.querySelector('.pd-more')),seat:rect(rail.querySelector('.pd-slider')),focus:document.activeElement.className||document.activeElement.dataset.pick,
     overflow:document.documentElement.scrollWidth>innerWidth,colour:getComputedStyle(t).color,background:getComputedStyle(root.querySelector('.pd-glass')).background,blur:getComputedStyle(root.querySelector('.pd-glass')).backdropFilter};
 })()`);
 const same=(a,b)=>JSON.stringify(a.siblings)===JSON.stringify(b.siblings)&&JSON.stringify(a.header)===JSON.stringify(b.header);
 const aligned=s=>{const b=s.buttons.find(b=>b.checked==='true');return ['x','y'].every(k=>Math.abs(s.seat[k]-b[k]-2)<.2)&&Math.abs(s.seat.width-b.width+4)<.2&&Math.abs(s.seat.height-b.height+4)<.2};
 const collapsed=async name=>{
   const s=await state();audits.push({name,...s});
   await check(name+': one selected icon and plain name at rest',!s.expanded&&s.inert&&s.ariaHidden==='true'&&s.ariaExpanded==='false'&&s.accessible.length===1&&s.label===s.intent[0].toUpperCase()+s.intent.slice(1));
   await check(name+': centred glass pill with themed readable ink',Math.abs(s.trigger.x+s.trigger.width/2-s.header.x-s.header.width/2)<.2&&Math.abs(s.glass.width-s.trigger.width)<.2&&s.blur.includes('blur')&&!!s.colour&&!s.overflow);
   await check(name+': hidden choices have no keyboard stops',s.accessible[0].tab===0&&s.accessible[0].pick==='pd-trigger');return s;
 };
 const expanded=async(name,before)=>{
   const s=await state();audits.push({name,...s});
   await check(name+': explicit expansion reveals three named radios and details',s.expanded&&!s.inert&&s.ariaHidden==='false'&&s.ariaExpanded==='true'&&s.accessible.length===4&&s.buttons.length===3&&s.buttons.every(b=>b.label)&&s.buttons.filter(b=>b.checked==='true').length===1);
   await check(name+': step 10 gaps and separated chevron preserved',s.buttons.slice(1).every((b,i)=>Math.abs(b.x-s.buttons[i].right-6)<.15)&&Math.abs(s.more.x-s.buttons[2].right-10)<.15);
   await check(name+': bubble precisely inset in selected preset',aligned(s));
   await check(name+': header siblings and workspace never shift',same(before,s));return s;
 };
 const themes=await e('THEMES.map(t=>t[0])');
 const widths=process.env.PRISM_PICKER_COMPLETION?[]:process.env.PRISM_PICKER_SMOKE?[760,1440]:[600,640,700,760,820,1000,1100,1300,1440];
 await go('launcher');
 for(const theme of (process.env.PRISM_PICKER_SMOKE?['violet','daylight']:themes))for(const width of widths){
   await close();await resize(width);await e(`applyTheme('${theme}');PrismShell.applyPrefs({ui_mode:'simple'})`);
   const name=theme+'/'+width,before=await collapsed(name);console.log('Picker:',name);
   await move('.pd-trigger svg');await delay(200);
   await check(name+': hover hints never expand or change selection',`document.querySelector('#profile-rail').dataset.expanded==='false'&&intent===${JSON.stringify(before.intent)}`);
   await open();await expanded(name,before);
   await key('Escape');await settled();await collapsed(name+'/escape');
   await check(name+': Escape restores focus to selected pill',`document.activeElement.matches('.pd-trigger')`);
   // Native disclosure keys; radio arrows only move focus, matching previous behavior.
   for(const [k,code,extra] of [['ArrowDown','ArrowDown',{}],['Enter','Enter',{windowsVirtualKeyCode:13,text:'\r'}],[' ','Space',{windowsVirtualKeyCode:32,text:' '}]]){
     await key(k,code,extra);await check(name+'/'+code+': opens and focuses selected preset',`document.querySelector('#profile-rail').dataset.expanded==='true'&&document.activeElement.matches('.pd-direct [aria-checked=true]')`);
     await key('End');await check(name+'/'+code+': End reaches Quality without applying',`document.activeElement.dataset.pick==='quality'&&intent===${JSON.stringify(before.intent)}`);
     await key('Home');await key('ArrowLeft');await check(name+'/'+code+': arrows wrap to Quality',`document.activeElement.dataset.pick==='quality'`);
     await key('Escape');
   }
   await settled();await check(name+': keyboard activity leaves header fixed',same(before,await state()));
 }
 await resize(1440);await go('launcher');
 for(const name of ['competitive','balanced','quality']){
   const before=await state(),applyBefore=calls.filter(c=>c.route==='/api/apply').length;await open();await click(`.pd-direct [data-pick=${name}]`);await delay(360);
   await check(name+': selection sends one existing apply request',calls.filter(c=>c.route==='/api/apply').length===applyBefore+(before.intent===name?0:1));
   await check(name+': trusted selection applies exactly the existing intent',`intent==='${name}'&&document.body.dataset.intent==='${name}'`);await collapsed('selected/'+name);
   await check(name+': selection restores the pill and preserves header geometry',same(before,await state())&&await e(`document.activeElement.matches('.pd-trigger')`));
 }
 // Re-selecting the active preset must not call apply again.
 await delay(300);const applies=()=>calls.filter(c=>c.route==='/api/apply').length,applyCount=applies();
 await open();await click('.pd-direct [aria-checked=true]');await delay(350);await check('current profile closes without a second apply',applies()===applyCount);await collapsed('reselect');
 for(const tab of ['faceit','cs2','settings']){await go(tab);await open();await click(`.pd-direct [data-pick=${tab==='cs2'?'quality':'balanced'}]`);await delay(330);await collapsed('selection on '+tab);await check(tab+': active workspace survives profile change',`activeTab==='${tab}'`)}
 await go('launcher');await open();await key('Home');await key('Enter','Enter',{windowsVirtualKeyCode:13,text:'\r'});await delay(350);await check('keyboard Enter selects focused radio and collapses',`intent==='competitive'&&document.querySelector('#profile-rail').dataset.expanded==='false'`);await check('keyboard Enter selects focused radio and collapses with the current profile focus explanation',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent===document.querySelector('.pd-trigger').dataset.tooltip`);
 await open();await key('End');await key(' ','Space',{windowsVirtualKeyCode:32,text:' '});await delay(350);await check('keyboard Space selects focused radio and collapses',`intent==='quality'&&document.querySelector('#profile-rail').dataset.expanded==='false'`);await check('keyboard Space selects focused radio and collapses with the current profile focus explanation',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent===document.querySelector('.pd-trigger').dataset.tooltip`);
 await open();await click('.brand .config-mark');await settled();await collapsed('outside click');
 await open();await e(`document.querySelector('.prism-gear').focus({preventScroll:true})`);await settled();await collapsed('focus leaving');await check('focus dismissal does not steal outside focus',`document.activeElement.matches('.prism-gear')`);
 await close();await open();await move({x:2,y:2});await delay(100);await check('pointer leave has a short grace period',`document.querySelector('#profile-rail').dataset.expanded==='true'`);await move('.pd-more');await delay(320);await check('returning to picker cancels pending dismissal',`document.querySelector('#profile-rail').dataset.expanded==='true'`);await move({x:2,y:2});await delay(480);await collapsed('pointer leave');
 await open();await click('.pd-more');await settled();await check('expanded details preserve caption, status, taglines and choices',`!document.querySelector('#profile-shelf').hidden&&document.querySelectorAll('#profile-shelf [role=radio]').length===3&&document.querySelector('#profile-shelf small').textContent==='Clear sightlines'`);
 await move('#profile-shelf .pd-option[data-pick=balanced]');await delay(330);await check('moving into details keeps expansion alive',`document.querySelector('#profile-rail').dataset.expanded==='true'`);await click('#profile-shelf [data-pick=balanced]');await delay(350);await collapsed('details selection');
 // Every picker icon: existing themed glass explanation, both input methods.
 for(const theme of themes){await close();await e(`applyTheme('${theme}')`);
   for(const selector of ['.pd-trigger svg','.pd-direct [data-pick=competitive] svg','.pd-direct [data-pick=balanced] svg','.pd-direct [data-pick=quality] svg','.pd-more svg']){
     if(!selector.includes('trigger'))await open();
     await move(selector);await delay(260);await check(theme+'/'+selector+': delayed hover explanation',`document.querySelector('#prism-tooltip').matches(':popover-open')&&/[a-z]{2}/i.test(document.querySelector('#prism-tooltip').textContent)&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')`);
     await e(`document.activeElement?.blur();document.querySelector('${selector}').closest('button').focus({preventScroll:true})`);await delay(35);await check(theme+'/'+selector+': keyboard focus explanation',`document.querySelector('#prism-tooltip').matches(':popover-open')&&/[a-z]{2}/i.test(document.querySelector('#prism-tooltip').textContent)`);
   }
 }
 // Touch has explicit activation, with no hover/leave-driven close.
 await close();await send('Emulation.setTouchEmulationEnabled',{enabled:true});
 const tap=async selector=>{const p=await point(selector);await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(230)};
 await tap('.pd-trigger');await check('touch tap explicitly expands',`document.querySelector('#profile-rail').dataset.expanded==='true'`);
 await e(`document.querySelector('#profile-rail').dispatchEvent(new PointerEvent('pointerleave',{pointerType:'touch'}))`);await delay(350);await check('touch pointerleave never dismisses a pending choice',`document.querySelector('#profile-rail').dataset.expanded==='true'`);await tap('.pd-direct [data-pick=quality]');await collapsed('touch selection');await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 // Pointer transitions use the existing Prism easing and compositor properties.
 await close();await click('.pd-trigger');const flights=await e(`document.querySelector('#profile-rail').getAnimations({subtree:true}).filter(a=>a.playState==='running').map(a=>({frames:a.effect.getKeyframes(),timing:a.effect.getTiming()}))`);audits.push({name:'pointer expansion properties',flights});await check('expansion uses only transform and opacity, at most 180ms',flights.length>0&&flights.every(a=>a.timing.duration<=180&&a.frames.every(f=>Object.keys(f).every(k=>['offset','computedOffset','easing','composite','transform','opacity'].includes(k)))));
 // Frame samples through interrupted open/close retain stable header geometry.
 await close();await e(`document.documentElement.dataset.prismInput='pointer'`);
 const frames=await e(`(async()=>{const rows=[],root=document.querySelector('#profile-rail'),trigger=root.querySelector('.pd-trigger'),frame=()=>new Promise(requestAnimationFrame),rects=()=>['.prism-header-left','.prism-header .rail-foot','.scroll'].map(s=>document.querySelector(s).getBoundingClientRect().toJSON());const start=rects();for(let n=0;n<4;n++){trigger.click();await frame();await frame();document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));await frame();rows.push(rects())}trigger.click();for(let n=0;n<14;n++){await frame();rows.push(rects())}return {start,rows,animations:root.getAnimations({subtree:true}).filter(a=>a.playState==='running').map(a=>({frames:a.effect.getKeyframes(),timing:a.effect.getTiming()}))}})()`);
 audits.push({name:'interrupted expand/collapse frames',...frames});await check('rapid reversals never shift header or content in any frame',frames.rows.every(r=>JSON.stringify(r)===JSON.stringify(frames.start)));
 await settled();await check('interrupted expansion settles without leftover animations',`document.querySelector('#profile-rail').getAnimations({subtree:true}).every(a=>a.playState!=='running')`);
 await resize(760);await check('resize while expanded retains exact bubble alignment',aligned(await state()));await close();await resize(1440);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await open();
 await check('reduced motion has no moving picker frames',`document.querySelector('#profile-rail').getAnimations({subtree:true}).filter(a=>a.playState==='running').every(a=>a.effect.getKeyframes().every(f=>!f.transform))`);await key('Escape');await send('Emulation.setEmulatedMedia',{features:[]});
 await e(`document.querySelector('.pd-trigger').focus()`);await key('ArrowDown');audits.push({name:'keyboard immediate flights',detail:await e(`document.querySelector('#profile-rail').getAnimations({subtree:true}).filter(a=>a.playState==='running').map(a=>({target:a.effect.target.outerHTML.slice(0,200),frames:a.effect.getKeyframes(),timing:a.effect.getTiming()}))`)});await check('keyboard expansion is immediate with no motion',`document.querySelector('#profile-rail').getAnimations({subtree:true}).every(a=>a.playState!=='running')`);await key('Escape');
 await open();await e(`Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))`);await check('hidden document collapses and cancels pending picker work',`document.querySelector('#profile-rail').dataset.expanded==='false'&&document.querySelector('#profile-rail').getAnimations({subtree:true}).every(a=>a.playState!=='running')`);await e(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`);await close();
 const screens=[['play','launcher'],['stats','faceit'],['inventory','inventory'],['skins','skins'],['advanced','cs2'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['workshop','workshop'],['files','files'],['fixit','fix'],['gear','settings']];
 for(const [palette,theme] of [['dark','violet'],['day','daylight']]){
   await e(`applyTheme('${theme}');PrismShell.applyPrefs({ui_mode:'simple'})`);await go('launcher');
   for(const expandedState of [false,true]){
     if(expandedState)await open();await move({x:720,y:76});await e(`document.activeElement?.blur()`); // Refocus below to avoid dismissing expansion.
     if(expandedState)await open();else await close();
     await move(expandedState?'.pd-direct [aria-checked=true]':{x:2,y:2});await settled();
     // No hover tooltip/caption in the state close-ups; keep keyboard focus for expansion.
     await e(`document.querySelector('#profile-caption').hidden=true;document.querySelector('#prism-tooltip').hidePopover()`);
     const name='step11-picker-'+(expandedState?'expanded':'collapsed')+'-'+palette+'.png';
     if(!process.env.PRISM_NO_CAPTURE){const s=await state(),clip={x:s.track.x-20,y:s.track.y-18,width:s.track.width+40,height:s.track.height+36,scale:1};const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip});fs.writeFileSync(path.join(out,name),Buffer.from(data,'base64'));screenshots.push(name)}
     await shot('step11-play-picker-'+(expandedState?'expanded':'collapsed')+'-'+palette+'.png');
   }
   // Freeze the actual CSS transitions at known times for frame-by-frame review.
   for(const direction of ['opening','closing']){
     if(direction==='opening'){await close();await click('.pd-trigger')}else await e(`document.querySelector('.prism-gear').focus({preventScroll:true})`);
     await e(`window.__pickerFilm=document.querySelector('#profile-rail').getAnimations({subtree:true}).filter(a=>a.effect.target.matches('.pd-glass,.pd-rail,.pd-trigger'));window.__pickerFilm.forEach(a=>a.pause());document.querySelector('#profile-caption').hidden=true;document.querySelector('#prism-tooltip').hidePopover()`);
     for(const time of [60,120]){await e(`window.__pickerFilm.forEach(a=>a.currentTime=${time})`);await delay(25);
       if(!process.env.PRISM_NO_CAPTURE){const r=(await state()).track,clip={x:r.x-20,y:r.y-18,width:r.width+40,height:r.height+36,scale:1};const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip});const name='step11-picker-'+direction+'-'+time+'-'+palette+'.png';fs.writeFileSync(path.join(out,name),Buffer.from(data,'base64'));screenshots.push(name)}
     }
     await e(`window.__pickerFilm.forEach(a=>a.finish());delete window.__pickerFilm`);await settled();
   }
   for(const [name,tab] of screens){await go(tab);await check(name+'/'+palette+': existing deep link retained',`activeTab==='${tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1`);await shot('step11-'+name+'-'+palette+'.png')}
   await go('gpu');await e(`document.querySelector('[data-settings-sub=nvidia]').click()`);await delay(330);await shot('step11-nvidia-'+palette+'.png');
   await go('settings');for(const sub of await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`)){await e(`setSettingsSub('${sub}');document.querySelector('.scroll').scrollTop=0`);await delay(330);await e(`(()=>{const s=document.querySelector('.scroll'),tabs=document.querySelector('#settings-subtabs');s.scrollTop+=tabs.getBoundingClientRect().top-s.getBoundingClientRect().top})()`);await shot('step11-gear-'+sub+'-'+palette+'.png')}
   await go('launcher');await open();await click('.pd-more');await settled();await shot('step11-picker-details-'+palette+'.png');await close();
   await move('.pd-trigger svg');await delay(280);await shot('step11-picker-tooltip-'+palette+'.png');await close();
 }
 for(const [name,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]){await go(tab);if(name==='stats'){await e('loadDemos().then(loadFaceit)');await delay(600)}await idle('step11-'+name)}
 await check('no production exceptions',errors.length===0);await check('no real launch or quicksetup called',!calls.some(c=>c.route==='/api/play'||c.route==='/api/quicksetup'));
};
