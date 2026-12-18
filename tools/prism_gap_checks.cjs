/* Full production UI, fixture HTTP only; no game or user settings writes. */
'use strict';
const fs=require('fs'),path=require('path');
module.exports=async({evaluate:e,check,shot,idle,send,delay,errors,audits,screenshots,out})=>{
 const go=async tab=>{await e(`(async()=>{await selectTab('${tab}');document.activeElement?.blur();status.clear();document.querySelector('.scroll').scrollTop=0})()`);await delay(330)};
 const geometry=()=>e(`(()=>{const rect=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,position:s.position,top:s.top,paddingTop:s.paddingTop,marginTop:s.marginTop,minHeight:s.minHeight,display:s.display}};const panel=document.querySelector('.tab-panel:not(.hidden)'),first=[...panel.children].find(el=>el.getClientRects().length&&getComputedStyle(el).position!=='absolute');return {header:rect(document.querySelector('.prism-header')),stage:rect(document.querySelector('.stage')),scroll:rect(document.querySelector('.scroll')),panel:rect(panel),first:rect(first),context:[...document.querySelectorAll('.prism-context')].filter(el=>!el.hidden).map(rect),viewport:[innerWidth,innerHeight],scrollOverflow:document.querySelector('.scroll').scrollWidth>document.querySelector('.scroll').clientWidth+1,bodyOverflow:document.documentElement.scrollWidth>innerWidth,stageChildren:[...document.querySelector('.stage').children].map(el=>({id:el.id,class:el.className,...rect(el)}))}})()`);
 const crop=async(name)=>{if(process.env.PRISM_NO_CAPTURE)return;const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip:{x:0,y:0,width:1440,height:480,scale:1}});fs.writeFileSync(path.join(out,name),Buffer.from(data,'base64'));screenshots.push(name)};
 for(const [palette,theme] of [['dark','violet'],['day','daylight']]){
   await e(`applyTheme('${theme}')`);await go('launcher');
   const g=await geometry();audits.push({name:'play/'+palette,...g});
   await crop(`step9-play-${process.env.PRISM_GAP_BEFORE?'before':'after'}-crop-${palette}.png`);
 }
 if(process.env.PRISM_GAP_BEFORE)return;
 const screens=[['play','launcher'],['stats','faceit'],['inventory','inventory'],['skins','skins'],['advanced','cs2'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['workshop','workshop'],['files','files'],['fixit','fix'],['gear','settings'],['nvidia','nvidia']];
 const visit=async tab=>{await go(tab==='nvidia'?'gpu':tab);if(tab==='nvidia'){await e(`document.querySelector('[data-settings-sub=nvidia]').click();document.activeElement?.blur();document.querySelector('.scroll').scrollTop=0`);await delay(330)}};
 const resize=async width=>{await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await delay(80)};
 if(process.env.PRISM_GAP_GEAR_CAPTURE){
   for(const [palette,theme] of [['dark','violet'],['day','daylight']]){
     await e(`applyTheme('${theme}')`);await go('settings');
     const subs=await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`);
     for(const sub of subs){
       await e(`setSettingsSub('${sub}');document.querySelector('.scroll').scrollTop=0`);await delay(330);
       await e(`(()=>{const s=document.querySelector('.scroll'),tabs=document.querySelector('#settings-subtabs');s.scrollTop+=tabs.getBoundingClientRect().top-s.getBoundingClientRect().top})()`);await delay(200);
       await check('gear/'+sub+'/'+palette+': selected section is visible below fixed toolbar',`(()=>{const pane=document.querySelector('.subpane[data-sub="${sub}"]'),s=document.querySelector('.scroll').getBoundingClientRect(),h=document.querySelector('.prism-header').getBoundingClientRect(),tabs=document.querySelector('#settings-subtabs').getBoundingClientRect(),p=pane.getBoundingClientRect();return activeTab==='settings'&&!pane.classList.contains('hidden')&&p.y<s.bottom&&p.bottom>s.y&&Math.abs(s.y-h.bottom-20)<.1&&tabs.y>=s.y-.5&&tabs.bottom<=s.bottom})()`);
       await shot(`step9-gear-${sub}-${palette}.png`);
     }
   }
   await check('gear capture has no production browser errors',errors.length===0);return;
 }
 const fit=async name=>{
   const g=await geometry();audits.push({name,...g});
   const gap=20,first=g.context[0]||g.stage,previous=g.context[0]||g.header;
   await check(name+': shared header-to-content/context section gap',Math.abs(first.y-g.header.bottom-gap)<.1);
   await check(name+': context-to-scrollport section gap',!g.context.length||Math.abs(g.stage.y-previous.bottom-gap)<.1);
   await check(name+': no empty row before panel/first content',Math.abs(g.scroll.y-g.stage.y)<.1&&Math.abs(g.panel.y-g.scroll.y)<.1&&Math.abs(g.first.y-g.panel.y)<.1);
   await check(name+': content scrollport stays above bottom navigation',g.stage.height>300&&g.stage.bottom<g.viewport[1]-90);
   await check(name+': header/context/content fit viewport without overlap',!g.bodyOverflow&&!g.scrollOverflow&&g.stage.x>=0&&g.stage.right<=g.viewport[0]&&g.stage.y>=g.header.bottom&&g.context.every(c=>c.bottom<=g.stage.y));
   const scroll=await e(`(()=>{const s=document.querySelector('.scroll'),h=document.querySelector('.prism-header'),c=[...document.querySelectorAll('.prism-context')].find(el=>!el.hidden),nav=document.querySelector('.prism-main');const top=h.getBoundingClientRect().top,contextTop=c?.getBoundingClientRect().top,navTop=nav.getBoundingClientRect().top;s.scrollTop=60;const moved=s.scrollTop,stable=h.getBoundingClientRect().top===top&&c?.getBoundingClientRect().top===contextTop&&nav.getBoundingClientRect().top===navTop;s.scrollTop=0;return {stable,moved,scrollable:s.scrollHeight>s.clientHeight,overflow:getComputedStyle(s).overflowY,bottom:s.getBoundingClientRect().bottom,navTop,contextFit:!c||[...c.querySelectorAll('button')].filter(b=>b.getClientRects().length).every(b=>{const r=b.getBoundingClientRect(),cr=c.getBoundingClientRect();return r.x>=cr.x&&r.right<=cr.right&&r.bottom<=cr.bottom})}})()`);
   await check(name+': scrolling leaves toolbar/context/bottom navigation fixed',scroll.stable&&(!scroll.scrollable||scroll.moved>0));
   await check(name+': no context clipping or bottom navigation overlap',scroll.contextFit&&scroll.bottom+10<=scroll.navTop);
   return g;
 };
 const themes=await e('THEMES.map(t=>t[0])');
 for(const theme of themes)for(const width of [760,1100,1440]){
   await resize(width);await e(`applyTheme('${theme}');PrismShell.applyPrefs({ui_mode:'simple'})`);
   for(const [name,tab] of screens){await visit(tab);await fit(theme+'/'+width+'/'+name);await check(theme+'/'+width+'/'+name+': original route preserved',`activeTab==='${tab==='nvidia'?'settings':tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1`)}
   await check(theme+'/'+width+': exactly one visible legacy panel',`document.querySelectorAll('.tab-panel:not(.hidden)').length===1`);
   // Newly flowed shell icons retain pointer hit areas and glass hover/focus help.
   const targets=await e(`['.prism-gear','.prism-main [data-tab=launcher]',...[...document.querySelectorAll('.prism-context:not([hidden]) button')].filter(b=>b.getClientRects().length&&b.querySelector('.ic,svg')).map(b=>'#'+b.parentElement.id+' button:nth-of-type('+([...b.parentElement.querySelectorAll(':scope>button')].indexOf(b)+1)+')')]`);
   for(const selector of targets){
     await e(`document.activeElement?.blur()`);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await delay(90);
     const p=await e(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}),r=(el.querySelector('.ic,svg')||el).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
     await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await delay(250);
     audits.push({name:theme+'/'+width+'/tooltip/'+selector,detail:await e(`({point:${JSON.stringify(p)},hit:document.elementFromPoint(${p.x},${p.y})?.outerHTML.slice(0,300),tip:document.querySelector('#prism-tooltip').outerHTML})`)});
     await check(theme+'/'+width+': hover explanation '+selector,`(()=>{const t=document.querySelector('#prism-tooltip');return t.matches(':popover-open')&&/[a-z]{2}/i.test(t.textContent)&&getComputedStyle(t).backdropFilter.includes('blur')})()`);
     await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});await e(`document.querySelector(${JSON.stringify(selector)}).focus({preventScroll:true})`);await delay(25);
     await check(theme+'/'+width+': focus explanation '+selector,`document.querySelector('#prism-tooltip').matches(':popover-open')&&/[a-z]{2}/i.test(document.querySelector('#prism-tooltip').textContent)`);
   }
   await e('document.activeElement?.blur()');
   await go('settings');
   const subs=await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`);
   for(const sub of subs){await e(`setSettingsSub('${sub}');document.querySelector('.scroll').scrollTop=0`);await delay(100);await fit(theme+'/'+width+'/gear-'+sub)}
   console.log('Matrix:',theme,width);
 }
 await resize(1440);
 for(const [palette,theme] of [['dark','violet'],['day','daylight']]){
   await e(`applyTheme('${theme}');PrismShell.applyPrefs({ui_mode:'simple'})`);
   for(const [name,tab] of screens){await visit(tab);await shot(`step9-${name}-${palette}.png`);if(['play','stats','advanced','gear'].includes(name)){await e(`document.querySelector('.scroll').scrollTop=100000`);await delay(150);await shot(`step9-${name}-scrolled-${palette}.png`);await e(`document.querySelector('.scroll').scrollTop=0`)}}
   await go('settings');
   const subs=await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`);
   for(const sub of subs){await e(`setSettingsSub('${sub}');document.querySelector('.scroll').scrollTop=0`);await delay(330);await fit(theme+'/1440/gear-'+sub);await e(`(()=>{const s=document.querySelector('.scroll'),tabs=document.querySelector('#settings-subtabs');s.scrollTop+=tabs.getBoundingClientRect().top-s.getBoundingClientRect().top})()`);await shot(`step9-gear-${sub}-${palette}.png`)}
   await resize(1440);await e(`PrismShell.applyPrefs({ui_mode:'simple'})`);await go('launcher');await crop(`step9-play-after-crop-${palette}.png`);
   await e(`document.querySelector('.prism-gear').focus({preventScroll:true})`);await delay(40);await shot(`step9-tooltip-${palette}.png`);await e(`document.activeElement?.blur()`);
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 for(const [name,tab] of screens){await visit(tab);await fit('reduced/1440/'+name)}
 await send('Emulation.setEmulatedMedia',{features:[]});
 for(const [name,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]){await go(tab);if(tab==='faceit'){await e('loadDemos().then(loadFaceit)');await delay(600)}await idle('gap-'+name)}
 await check('no production browser errors',errors.length===0);
};
