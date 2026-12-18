/* Production document and handlers; mock HTTP never changes the owner's PC. */
'use strict';
const fs=require('fs'),path=require('path');
module.exports=async({evaluate:e,check,shot,idle,send,delay,calls,errors,audits,screenshots,out})=>{
 const go=async tab=>{await e(`(async()=>{await selectTab('${tab}');document.activeElement?.blur();status.clear();document.querySelector('.scroll').scrollTop=0})()`);await delay(120)};
 const inventory=()=>e(`(()=>{const roots=[...new Set([...document.querySelectorAll('button,[role=tab],[role=radio]')].map(el=>el.parentElement))].filter(el=>{const s=getComputedStyle(el);return el.getClientRects().length&&['flex','inline-flex','grid','inline-grid'].includes(s.display)&&[...el.children].filter(c=>c.matches('button,[role=tab],[role=radio]')&&c.getClientRects().length).length>1});return roots.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el),buttons=[...el.children].filter(c=>c.matches('button,[role=tab],[role=radio]')&&c.getClientRects().length).map(c=>{const b=c.getBoundingClientRect();return {text:c.textContent.trim().slice(0,30),x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height}});return {id:el.id,cls:el.className,gap:s.gap,padding:s.padding,rect:{x:r.x,y:r.y,right:r.right,bottom:r.bottom},buttons}})})()`);
 const screens=[['play','launcher'],['stats','faceit'],['inventory','inventory'],['skins','skins'],['advanced','cs2'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['workshop','workshop'],['files','files'],['fixit','fix'],['gear','settings']];
 for(const [name,tab] of screens){await go(tab);audits.push({name:'inventory/'+name,groups:await inventory()})}
 await go('settings');
 for(const sub of await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`)){await e(`setSettingsSub('${sub}')`);await delay(100);audits.push({name:'inventory/gear-'+sub,groups:await inventory()})}
 if(process.env.PRISM_SEGMENTS_BASELINE){console.log('Segment inventory saved');return}
 const resize=async width=>{await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await delay(90)};
 const header=()=>e(`(()=>{
   const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
   const bar=document.querySelector('.prism-header'),rail=document.querySelector('.pd-rail'),direct=document.querySelector('.pd-direct'),buttons=[...direct.children],more=rail.querySelector('.pd-more'),chosen=direct.querySelector('[aria-checked=true]');
   const h=rect(bar),r=rect(rail),b=buttons.map(rect),m=rect(more),s=rect(rail.querySelector('.pd-slider')),t=rect(chosen),style=getComputedStyle(rail);
   const left=rect(document.querySelector('.prism-telemetry')),right=rect(document.querySelector('.prism-header .rail-foot'));
   return {h,r,b,m,s,t,left,right,gaps:b.slice(1).map((v,i)=>v.x-b[i].right),moreGap:m.x-b[2].right,padding:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft],edges:[b[0].x-r.x-rail.clientLeft,b[0].y-r.y-rail.clientTop,r.right-m.right-rail.clientLeft,r.bottom-b[0].bottom-rail.clientTop],overflow:document.documentElement.scrollWidth>innerWidth,
     hit:[...buttons,more,...document.querySelector('.prism-header .rail-foot').children].every(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})};
 })()`);
 const aligned=g=>Math.abs(g.s.x-g.t.x-2)<.15&&Math.abs(g.s.y-g.t.y-2)<.15&&Math.abs(g.s.right-g.t.right+2)<.15&&Math.abs(g.s.bottom-g.t.bottom+2)<.15;
 const openPicker=()=>e(`if(document.querySelector('#profile-rail').dataset.expanded!=='true')document.querySelector('.pd-trigger').click()`);
 const fit=async name=>{
   await openPicker();await delay(200);
   const g=await header();audits.push({name,...g});
   await check(name+': presets have even 6px gaps; chevron has separate 10px gutter',g.gaps.every(v=>Math.abs(v-6)<.1)&&Math.abs(g.moreGap-10)<.1);
   await check(name+': equal 6px inner padding on four sides',g.padding.every(v=>v==='6px')&&g.edges.every(v=>Math.abs(v-6)<.15));
   await check(name+': bubble is precisely inset 2px inside selected button',aligned(g));
   await check(name+': centred preset, 80px toolbar, disjoint groups and no overflow',Math.abs(g.h.height-80)<.1&&Math.abs(g.r.x+g.r.width/2-g.h.x-g.h.width/2)<.1&&g.left.right+6<=g.r.x&&g.r.right+6<=g.right.x&&!g.overflow&&g.hit&&g.left.x>=g.h.x&&g.right.right<=g.h.right);
 };
 const groups=async name=>{
   const data=await inventory();audits.push({name:'groups/'+name,groups:data});
   const exclude=g=>['kb-row','editor-head','editor-foot'].includes(g.cls);
   const gaps=data.filter(g=>!exclude(g)).flatMap(g=>g.buttons.slice(1).map((b,i)=>({group:g.id||g.cls,gap:Math.abs(b.y-g.buttons[i].y)<2?b.x-g.buttons[i].right:b.y-g.buttons[i].bottom}))).filter(v=>v.gap<5.8);
   await check(name+': no touching items in any visible control group',gaps.length===0);
   const pads=await e(`(()=>{const selectors='.prism-segments,.segbar,.fc-sources,.kb-mode,.chg-pick,.chist-filter,.settings-box .bias,.themes';return [...document.querySelectorAll(selectors)].filter(el=>el.getClientRects().length).map(el=>{const s=getComputedStyle(el);return {id:el.id||el.className,pads:[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft]}})})()`);
   await check(name+': segmented tracks have equal inner padding',pads.every(p=>p.pads.every(v=>v==='6px')));
   await e(`(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);await Promise.all([...document.querySelectorAll('.prism-bubble,.seg-thumb')].flatMap(el=>el.getAnimations()).map(a=>a.finished.catch(()=>{})));})()`);
   const geometry=await e(`(()=>{const failures=[];for(const strip of document.querySelectorAll('.prism-segments,.segbar')){if(!strip.getClientRects().length)continue;const bubble=strip.querySelector(':scope>.prism-bubble,:scope>.seg-thumb'),button=strip.querySelector(':scope>button[aria-selected=true]');if(!bubble||!button)continue;const a=bubble.getBoundingClientRect(),b=button.getBoundingClientRect();if(['x','y','width','height'].some(k=>Math.abs(a[k]-b[k])>.2))failures.push({id:strip.id,a:a.toJSON(),b:b.toJSON()})}return failures})()`);
   if(gaps.length||geometry.length)console.log(JSON.stringify({name,gaps,geometry}));
   await check(name+': every visible segment bubble matches its selected control',geometry.length===0);
   await check(name+': workspace stays within frame',`document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1`);
 };
 const themes=await e('THEMES.map(t=>t[0])');
 const widths=process.env.PRISM_SEGMENTS_WIDTHS?process.env.PRISM_SEGMENTS_WIDTHS.split(',').map(Number):[600,640,700,760,1000,1150,1300,1440];
 if(!process.env.PRISM_SEGMENTS_INTERACTIONS_ONLY){
 for(const theme of themes)for(const width of widths){
   await resize(width);await e(`applyTheme('${theme}');PrismShell.applyPrefs({ui_mode:'simple'})`);await go('launcher');
   await fit(theme+'/'+width);
   for(const intent of ['competitive','quality','balanced']){
     await e(`document.documentElement.dataset.prismInput='pointer';document.querySelector('.pd-trigger').click();document.querySelector('.pd-direct [data-pick=${intent}]').click()`);await delay(290);
     await check(theme+'/'+width+'/'+intent+': changed preset and bubble align',aligned(await header()));
   }
   // All feature workspaces at owner-requested widths; narrower widths test
   // header and adaptive navigation without claiming a phone-sized app.
   if([760,1000,1150,1300,1440].includes(width)){
     for(const [name,tab] of screens){await go(tab);await groups(theme+'/'+width+'/'+name)}
     for(const sub of ['nvidia','look','mouse','editing']){
       await e(`setSettingsSub('${sub}')`);await delay(290);await groups(theme+'/'+width+'/gear-'+sub);
     }
   }
   console.log('Segments:',theme,width);
 }
 for(const width of [619,620,621,699,701,759,761,819,820,821,999,1001,1099,1100,1101,1149,1151,1299,1301]){await resize(width);await fit('breakpoint/'+width)}
 }
 if(process.env.PRISM_SEGMENTS_INTERACTIONS_ONLY){
   for(const theme of themes)for(const width of [760,1000,1150,1300,1440]){
     await resize(width);await e(`applyTheme('${theme}')`);await go('settings');await e(`setSettingsSub('nvidia')`);await delay(290);
     await check(theme+'/'+width+': actual GPU/CPU bias section selected',`settingsSub==='nvidia'&&document.querySelector('.settings-box .bias').getBoundingClientRect().width>0`);
     await groups(theme+'/'+width+'/gear-nvidia');
   }
 }
 if(process.env.PRISM_SEGMENTS_LAYOUT_ONLY)return;
 // Sample interrupted motion and a resize in-flight using the real handler.
 await resize(1440);await go('launcher');
 const motion=await e(`(async()=>{
   const rail=document.querySelector('.pd-rail'),seat=rail.querySelector('.pd-slider'),pick=n=>{if(document.querySelector('#profile-rail').dataset.expanded!=='true')document.querySelector('.pd-trigger').click();rail.querySelector('[data-pick='+n+']').click()},frame=()=>new Promise(requestAnimationFrame),rect=()=>seat.getBoundingClientRect().toJSON();
   document.documentElement.dataset.prismInput='pointer';pick('competitive');await new Promise(r=>setTimeout(r,290));pick('quality');await new Promise(r=>setTimeout(r,70));const before=rect();pick('balanced');await Promise.resolve();const after=rect(),samples=[];
   for(let i=0;i<20;i++){await frame();samples.push(rect())}return {before,after,samples,animations:seat.getAnimations().filter(a=>a.playState==='running').length,properties:seat.getAnimations().flatMap(a=>a.effect.getKeyframes().flatMap(f=>Object.keys(f)))}})()`);
 audits.push({name:'interrupted bubble',...motion});
 await check('interrupted bubble retargets from displayed frame without jumping',Math.abs(motion.before.x-motion.after.x)<.2);
 const g=await header();await check('animated bubble keeps vertical breathing room and stays within preset track',motion.samples.every(s=>s.x>=g.b[0].x+1.5&&s.right<=g.b[2].right-1.5&&Math.abs(s.y-g.b[0].y-2)<.2));
 await check('interrupted bubble settles exactly with no running animation',aligned(g)&&motion.animations===0);
 await openPicker();await e(`document.querySelector('.pd-direct [data-pick=quality]').click()`);await delay(60);await resize(1000);await fit('resize during bubble flight');
 // CSS bias thumb must include the new gutters, including after resize.
 await resize(1440);await go('settings');await e(`setSettingsSub('nvidia')`);await delay(300);
 await check('bias track and choices are visible before measuring',`document.querySelector('.settings-box .bias').getBoundingClientRect().width>0`);
 const biasIndex=await e(`document.querySelector('.settings-box .bias').style.getPropertyValue('--bias-index')`);
 for(const width of [760,1000,1440]){await resize(width);for(const index of [0,1,2]){
   const b=await e(`(()=>{const el=document.querySelector('.settings-box .bias');el.style.setProperty('--bias-index','${index}');return !!el})()`);await delay(290);
   await check('bias/'+width+'/'+index+': selected bubble includes gutter spacing',`(()=>{const el=document.querySelector('.settings-box .bias'),a=el.querySelector('.bias-thumb').getBoundingClientRect(),b=el.querySelectorAll('button')[${index}].getBoundingClientRect();return ['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<.2)})()`);
 }}
 await e(`document.querySelector('.settings-box .bias').style.setProperty('--bias-index',${JSON.stringify(biasIndex)})`);
 // The global icon explanation mechanism must survive every changed screen.
 await resize(1440);
 for(const theme of themes){await e(`applyTheme('${theme}')`);for(const [name,tab] of screens){await go(tab);
   const result=await e(`(async()=>{const icons=[...document.querySelectorAll('.prism-header svg,.tab-panel:not(.hidden) svg,.prism-nav-host svg')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.width<=72&&r.height<=72&&!el.closest('.fc-plot,.fc-mini,.ms-svg,.aim-target,.hero-scene,.fix-wallpaper,[data-prism-illustration]')});const owners=[...new Set(icons.map(el=>el.closest('button,a[href],[tabindex]')).filter(Boolean))].filter(el=>!el.disabled&&el.getClientRects().length&&!el.closest('[inert]')&&getComputedStyle(el).visibility==='visible'),failures=[];for(const owner of owners){owner.focus({preventScroll:true});await new Promise(r=>setTimeout(r,12));const tip=document.querySelector('#prism-tooltip');if(!tip.matches(':popover-open')||!/[a-z]{2}/i.test(tip.textContent)||!getComputedStyle(tip).backdropFilter.includes('blur'))failures.push(owner.outerHTML.slice(0,160));}document.activeElement?.blur();return {owners:owners.length,failures}})()`);
   audits.push({name:'icons/'+theme+'/'+name,...result});await check(theme+'/'+name+': every focusable icon has themed glass explanation',result.owners>0&&!result.failures.length);
 }}
 for(const theme of themes){await e(`applyTheme('${theme}')`);await go('launcher');
   for(const selector of ['.pd-direct [data-pick=competitive]','.pd-direct [data-pick=balanced]','.pd-direct [data-pick=quality]','.pd-more','.prism-gear']){
     await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await delay(100);
     if(selector.startsWith('.pd-'))await openPicker();
     const point=await e(`(()=>{const el=document.querySelector('${selector}'),r=el.querySelector('svg').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
     await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await delay(260);
     await check(theme+'/'+selector+': delayed plain-words hover tooltip',`document.querySelector('#prism-tooltip').matches(':popover-open')&&/[a-z]{2}/i.test(document.querySelector('#prism-tooltip').textContent)`);
   }
 }
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await e(`document.documentElement.dataset.prismInput='pointer';document.querySelector('.pd-direct [data-pick=competitive]').click()`);await delay(120);await fit('reduced motion');
 await check('reduced motion drops moving bubble frames',`!document.querySelector('.pd-slider').getAnimations().some(a=>a.playState==='running'&&a.effect.getKeyframes().some(f=>f.transform))`);
 await send('Emulation.setEmulatedMedia',{features:[]});
 await e(`document.documentElement.dataset.prismInput='keyboard';document.querySelector('.pd-direct [data-pick=quality]').click()`);await check('keyboard selection aligns immediately',aligned(await header()));
 await check('keyboard selection has no bubble animation',`!document.querySelector('.pd-slider').getAnimations().some(a=>a.playState==='running')`);
 // Every changed workspace and gear section at the required 1440x900 / 2x.
 for(const [palette,theme] of [['dark','violet'],['day','daylight']]){
   await e(`applyTheme('${theme}');PrismShell.applyPrefs({ui_mode:'simple'})`);await go('launcher');
   const r=(await header()).r;
   if(!process.env.PRISM_NO_CAPTURE){const clip={x:r.x-12,y:r.y-12,width:r.width+24,height:r.height+24,scale:1};const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip});const name='step10-picker-'+palette+'.png';fs.writeFileSync(path.join(out,name),Buffer.from(data,'base64'));screenshots.push(name)}
   for(const [name,tab] of screens){await go(tab);await shot('step10-'+name+'-'+palette+'.png')}
   await go('gpu');await e(`document.querySelector('[data-settings-sub=nvidia]').click()`);await delay(330);await shot('step10-nvidia-'+palette+'.png');
   await go('settings');for(const sub of await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`)){
     await e(`setSettingsSub('${sub}');document.querySelector('.scroll').scrollTop=0`);await delay(330);
     await e(`(()=>{const s=document.querySelector('.scroll'),tabs=document.querySelector('#settings-subtabs');s.scrollTop+=tabs.getBoundingClientRect().top-s.getBoundingClientRect().top})()`);await delay(100);await shot('step10-gear-'+sub+'-'+palette+'.png');
   }
 }
 for(const [name,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]){await go(tab);if(name==='stats'){await e(`loadDemos().then(loadFaceit)`);await delay(600)}await idle('step10-'+name)}
 await check('no production exceptions',errors.length===0);
 await check('no live settings or game launch called',!calls.some(c=>c.route==='/api/play'||c.route==='/api/quicksetup'));
};
