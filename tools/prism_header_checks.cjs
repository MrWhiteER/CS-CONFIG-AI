/* Full production header; synthetic HTTP replies, never writes live preferences. */
'use strict';
const fs=require('fs'),path=require('path');
module.exports=async({evaluate:e,check,shot,idle,send,delay,calls,errors,audits,screenshots,out})=>{
 const crop=async(name)=>{
   if(process.env.PRISM_NO_CAPTURE)return;
   const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip:{x:0,y:0,width:1440,height:160,scale:1}});
   fs.writeFileSync(path.join(out,name),Buffer.from(data,'base64'));screenshots.push(name);
 };
 for(const [palette,theme] of [['dark','violet'],['day','daylight']]){
   await e(`applyTheme('${theme}');selectTab('launcher');document.activeElement?.blur();status.clear()`);await delay(700);
   await crop(`step8-header-${process.env.PRISM_HEADER_BEFORE?'before':'after'}-${palette}.png`);
 }
 if(process.env.PRISM_HEADER_BEFORE||process.env.PRISM_HEADER_CROPS)return;
 const themes=await e('THEMES.map(t=>t[0])');
 const resize=async width=>{await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await delay(80)};
 const point=async selector=>e(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 const openPicker=()=>e(`if(document.querySelector('#profile-rail').dataset.expanded!=='true')document.querySelector('.pd-trigger').click()`);
 const click=async selector=>{if(selector==='.pd-more'){await openPicker();await delay(200)}const p=await point(selector);await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});await delay(180)};
 const go=async tab=>{await e(`(async()=>{await selectTab('${tab}');document.activeElement?.blur();status.clear();document.querySelector('.scroll').scrollTop=0})()`);await delay(350)};
 const geometry=()=>e(`(()=>{
   const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,cy:r.y+r.height/2}};
   const header=rect('.prism-header'),left=rect('.prism-header-left'),preset=rect('#profile-rail'),right=rect('.prism-header .rail-foot');
   const selectors=['.rail-head','#chip-cpu','#chip-gpu','#chip-ram','#chip-net','#profile-rail','#dock-main','#updc','#sync-indicator','.prism-gear'];
   const controls=selectors.map(s=>({s,...rect('.prism-header '+s),hit:(()=>{const r=document.querySelector('.prism-header '+s).getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return document.querySelector('.prism-header '+s).contains(hit)})()}));
   const logo=rect('.prism-header .brand'),telemetry=rect('.prism-telemetry');
   const siblings=[...document.querySelector('.prism-telemetry').children].map(el=>el.getBoundingClientRect());
   const actions=[...document.querySelector('.prism-header .rail-foot').children].map(el=>el.getBoundingClientRect());
   const noOverlap=rows=>rows.every((r,i)=>!i||r.left>=rows[i-1].right+3);
   return {header,left,preset,right,controls,logo,telemetry,
     fit:controls.every(r=>r.width>0&&r.x>=header.x&&r.right<=header.right&&r.y>=header.y&&r.bottom<=header.bottom),
     aligned:controls.every(r=>Math.abs(r.cy-(header.y+header.height/2))<1&&Math.abs(r.height-44)<1),
     groups:telemetry.right+8<=preset.x&&preset.right+8<=right.x,
     centred:Math.abs(preset.x+preset.width/2-(header.x+header.width/2))<1,
     gaps:logo.right+6<=telemetry.x&&noOverlap(siblings)&&noOverlap(actions),
     border:getComputedStyle(document.querySelector('.accounts-dock')).borderBottomWidth,
     overflow:document.documentElement.scrollWidth>innerWidth,
     glass:getComputedStyle(document.querySelector('.prism-header')).backdropFilter,
     colour:getComputedStyle(document.querySelector('.prism-header')).color,
     ink:getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()};
 })()`);
 const fit=async name=>{
   const g=await geometry();audits.push({name,...g});
   await check(name+': every control stays inside header',g.fit);
   await check(name+': shared 44px height and vertical centre',g.aligned);
   await check(name+': separate groups and centred preset',g.groups&&g.centred);
   await check(name+': consistent gaps and no logo/chip collisions',g.gaps);
   await check(name+': every control receives pointer hits',g.controls.every(c=>c.hit));
   await check(name+': no dock underline or document overflow',g.border==='0px'&&!g.overflow);
   await check(name+': themed glass bar',g.glass.includes('blur')&&!!g.ink);
 };
 const icons=['.brand .config-mark','#chip-cpu [data-hardware-icon]','#chip-gpu [data-hardware-icon]','#chip-ram [data-hardware-icon]','#chip-net [data-hardware-icon]',
   '.pd-trigger svg','.pd-direct [data-pick=competitive] svg','.pd-direct [data-pick=balanced] svg','.pd-direct [data-pick=quality] svg','.pd-more svg','#dock-main .dock-face svg','#dock-main .dock-chevron','#updc .updc-face svg','#sync-indicator svg','.prism-gear svg'];
 if(!process.env.PRISM_HEADER_DETAILS&&!process.env.PRISM_HEADER_COMPACT){
 for(const theme of themes)for(const width of [760,1100,1440]){
   await resize(width);await e(`applyTheme('${theme}');document.activeElement?.blur()`);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await delay(200);
   await fit(theme+'/'+width);
   const focus=await e(`(async()=>{const failed=[],tested=[];for(const s of ${JSON.stringify(icons)}){if(s.startsWith('.pd-direct')||s.startsWith('.pd-more')){if(document.querySelector('#profile-rail').dataset.expanded!=='true')document.querySelector('.pd-trigger').click();}const icon=document.querySelector('.prism-header '+s);if(!icon||!icon.getClientRects().length)continue;const owner=icon.closest('button,[tabindex]')||icon;owner.focus({preventScroll:true});await new Promise(r=>setTimeout(r,18));const tip=document.querySelector('#prism-tooltip');tested.push(s);if(document.activeElement!==owner||!tip.matches(':popover-open')||!/[a-z]{2}/i.test(tip.textContent)||!getComputedStyle(tip).backdropFilter.includes('blur'))failed.push(s)}document.activeElement?.blur();return {tested,failed}})()`);
   audits.push({name:theme+'/'+width+'/focus',...focus});
   await check(theme+'/'+width+': every visible header icon explains itself on focus',focus.tested.length>=12&&focus.failed.length===0);
   // Hover each original icon, including dynamically-rendered account/update art.
   for(const selector of icons){
     if(selector.startsWith('.pd-direct')||selector.startsWith('.pd-more')){await openPicker();await delay(200)}
     const visible=await e(`(()=>{const r=document.querySelector('.prism-header ${selector}')?.getBoundingClientRect();return !!r?.width&&!!r?.height})()`);if(!visible)continue;
     const p=await point('.prism-header '+selector);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await delay(100);await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await delay(250);
     const explained=await e(`document.querySelector('#prism-tooltip').matches(':popover-open')&&/[a-z]{2}/i.test(document.querySelector('#prism-tooltip').textContent)`);
     if(!explained)audits.push({name:'hover failure',selector,point:p,detail:await e(`({hit:document.elementFromPoint(${p.x},${p.y})?.outerHTML.slice(0,800),tip:document.querySelector('#prism-tooltip').outerHTML,focus:document.activeElement?.outerHTML.slice(0,200),account:document.querySelector('#dock-main').outerHTML})`)});
     await check(theme+'/'+width+'/hover/'+selector,explained);
   }
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await delay(200);
   if(width===1440&&!['violet','daylight'].includes(theme))await crop('step8-header-'+theme+'-'+(['paper'].includes(theme)?'day':'dark')+'.png');
 }
 // Breakpoint neighbours catch discontinuities which three fixed sizes miss.
 for(const width of [750,761,800,999,1000,1001,1101,1150,1151,1300,1301,1600]){await resize(width);await fit('breakpoint/'+width)}
 // Longer live readings and identity/status strings cannot change track sizes.
 await resize(760);
 await e(`window.__headerText=['chip-cpu','chip-gpu','chip-ram'].map(id=>document.querySelector('#'+id+' b').textContent);['chip-cpu','chip-gpu','chip-ram'].forEach(id=>document.querySelector('#'+id+' b').textContent='100%');window.__dockText=document.querySelector('.dock-name').textContent;document.querySelector('.dock-name').textContent='A very long connected account name';document.querySelector('#net-summary').textContent='1000 Mbps / 100 ms'`);
 for(const width of [760,1001,1100,1301,1440]){
   await resize(width);await fit('long readings/'+width);
   await check('100 percent readings fit chips/'+width,`['chip-cpu','chip-gpu','chip-ram'].every(id=>{const chip=document.querySelector('#'+id).getBoundingClientRect(),text=document.querySelector('#'+id+' b').getBoundingClientRect();return text.x>=chip.x&&text.right<=chip.right})`);
 }
 await e(`['chip-cpu','chip-gpu','chip-ram'].forEach((id,i)=>document.querySelector('#'+id+' b').textContent=window.__headerText[i]);document.querySelector('.dock-name').textContent=window.__dockText;document.querySelector('#net-summary').textContent='Not tested'`);
 }
 if(!process.env.PRISM_HEADER_COMPACT){
 for(const [palette,theme] of [['dark','violet'],['day','daylight']]){
   await e(`applyTheme('${theme}')`);
   for(const width of [760,1100]){await resize(width);await go('launcher');await crop(`step8-header-${width}-${palette}.png`)}
   await resize(1440);await e(`PrismShell.applyPrefs({ui_mode:'simple'})`);await go('launcher');
   const screens=[['play','launcher'],['stats','faceit'],['inventory','inventory'],['skins','skins'],['advanced','cs2'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['workshop','workshop'],['files','files'],['fixit','fix'],['gear','settings']];
   for(const [name,tab] of screens){await go(tab);await check(name+'/'+palette+': original deep link and header preserved',`activeTab==='${tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1&&document.querySelector('.prism-header').getBoundingClientRect().height===80`);await shot(`step8-${name}-${palette}.png`)}
   await e(`(async()=>{await selectTab('gpu');document.querySelector('[data-settings-sub=nvidia]').click()})()`);await delay(350);await shot(`step8-nvidia-${palette}.png`);
   await click('.prism-gear');await check('gear/'+palette+': real pointer opens app settings',`activeTab==='settings'&&document.querySelector('.prism-gear').getAttribute('aria-selected')==='true'&&document.querySelector('#prism-app').dataset.workspace==='settings'`);
   await go('launcher');
   for(const [trigger,panel,name] of [['#dock-main','#dock-panel','accounts'],['#sync-indicator','#sync-popover','sync'],['#chip-net','#net-card','connection'],['.pd-more','#profile-shelf','presets'],['#updc','#updc-pop','updates']]){
     await click(trigger);
     const opened=await e(`(()=>{const p=document.querySelector('${panel}'),r=p.getBoundingClientRect();return !p.hidden&&!p.classList.contains('hidden')&&r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()`);
     await check(name+'/'+palette+': original control opens its panel inside viewport',opened);await shot(`step8-${name}-${palette}.png`);
     await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(250);
     await check(name+'/'+palette+': Escape dismisses',`(()=>{const p=document.querySelector('${panel}');return p.hidden||p.classList.contains('hidden')||p.matches('[popover]:not(:popover-open)')})()`);
   }
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await delay(650);const p=await point('#sync-indicator svg');await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await delay(60);
   await check(palette+': first hover retains short delay',`!document.querySelector('#prism-tooltip').matches(':popover-open')`);await delay(230);
   await check(palette+': Sync icon explains its current status in plain words',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent===document.querySelector('#sync-detail').textContent&&/sync|settings/i.test(document.querySelector('#prism-tooltip').textContent)`);await shot(`step8-tooltip-${palette}.png`);
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await e('document.activeElement?.blur()');await delay(300);await crop(`step8-header-after-${palette}.png`);
 }
 }
 // Each popover must also fit at the compact width and not consume bar space.
 await resize(760);
 for(const [trigger,panel] of [['#dock-main','#dock-panel'],['#sync-indicator','#sync-popover'],['#chip-net','#net-card'],['.pd-more','#profile-shelf']]){
   await click(trigger);const bounds=await e(`(()=>{const r=document.querySelector('${panel}').getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,viewport:[innerWidth,innerHeight]}})()`);audits.push({name:'compact '+panel,...bounds});await check('compact panel '+panel,bounds.x>=0&&bounds.right<=760&&bounds.y>=0&&bounds.bottom<=900);
   await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(250);
 }
 if(process.env.PRISM_HEADER_COMPACT){await check('no production browser errors',errors.length===0);return}
 await resize(1440);await go('launcher');
 await openPicker();await e(`document.querySelector('.pd-direct [data-pick=balanced]').focus()`);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
 await check('preset keyboard navigation is preserved',`document.activeElement.dataset.pick==='quality'`);
 // Keyboard focuses radios, selection remains on the existing click path.
 await e(`document.querySelector('.prism-gear').focus()`);
 audits.push({name:'keyboard gear before',detail:await e(`({activeTab,focus:document.activeElement?.outerHTML,workspace:document.querySelector('#prism-app').dataset.workspace})`)});
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await delay(250);
 audits.push({name:'keyboard gear after',detail:await e(`({activeTab,focus:document.activeElement?.outerHTML,workspace:document.querySelector('#prism-app').dataset.workspace})`)});
 await check('keyboard Enter activates gear through guarded tab path',`activeTab==='settings'`);
 await e(`document.querySelector('#sync-indicator').focus()`);await delay(30);
 await e(`document.dispatchEvent(new Event('scroll'))`);await delay(30);
 await check('focus/scroll reposition retains the specific Sync explanation',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent===document.querySelector('#sync-detail').textContent`);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await go('launcher');
 await click('#sync-indicator');await check('reduced motion keeps Sync and its panel functional',`!document.querySelector('#sync-popover').hidden`);
 const animations=await e(`document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.target?.closest('.prism-header')).map(a=>({frames:a.effect.getKeyframes()}))`);
 await check('reduced motion header has no moving frames',animations.every(a=>a.frames.every(f=>!f.transform||f.transform==='none')));
 await e('closeSyncPopover()');await send('Emulation.setEmulatedMedia',{features:[]});
 for(const [name,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]){await go(tab);if(tab==='faceit'){await e(`loadDemos().then(loadFaceit)`);await delay(600)}await idle('header-'+name)}
 await check('no header work remains at idle',`document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.target?.closest('.prism-header')).length===0`);
 await check('no production browser errors',errors.length===0);
};
