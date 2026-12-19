/* Step 12: real page, real input and handlers; only HTTP replies are synthetic. */
'use strict';
module.exports=async({evaluate:e,check,shot,idle,send,delay,calls,errors,audits,model,setBrightness,setPopupTheme})=>{
 const until=async(expression)=>{for(let n=0;n<80;n++){if(await e(expression))return;await delay(50)}throw Error('Timed out: '+expression)};
 const move=async selector=>{if(typeof selector==='string'){await e(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await delay(100)}const p=typeof selector==='string'?await e(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`):selector;await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});return p};
 const click=async selector=>{const p=await move(selector);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...p});await delay(120)};
 const key=async(key,code=key,extra={})=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code,...extra})};
 const go=async tab=>{await e(`(async()=>{if(fcPlayerOpen!==null)fcClosePlayer();await selectTab('${tab}');document.querySelector('.scroll').scrollTop=0;status.clear()})()`);await delay(260);if(tab==='workshop')await until(`!!document.querySelector('[data-ws-map],[data-ws-mode]')`)};
 const back=async()=>{if(await e(`!!document.querySelector('[data-ws="maps"]')`))await click('[data-ws="maps"]')};
 const openMatch=async()=>{if(await e(`document.querySelector('.fc-match:nth-child(2) .fc-arrow').getAttribute('aria-expanded')!=='true'`))await click('.fc-match:nth-child(2) .fc-arrow');await until(`!!document.querySelector('.fc-match.open .fc-team')`)};
 const capture=async name=>{if(!name.includes('tooltip')){await e(`document.activeElement?.blur()`);await move({x:2,y:2});await delay(130)}await shot(name)};
 const fit=async name=>{
  const s=await e(`(()=>{const strip=document.querySelector('#prism-advanced-tabs'),r=strip.getBoundingClientRect(),buttons=[...strip.querySelectorAll(':scope>button')].map(el=>{const b=el.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width}}),scroll=document.querySelector('.scroll');return {visible:r.width>0,r:{x:r.x,right:r.right,bottom:r.bottom},buttons,frame:document.documentElement.scrollWidth<=innerWidth,scroll:scroll.scrollWidth<=scroll.clientWidth+1}})()`);
  await check(name+': seven separated Advanced tabs fit',s.buttons.length===7&&(!s.visible||s.buttons.every((b,i)=>b.x>=s.r.x&&b.right<=s.r.right+1&&(!i||b.y>s.buttons[i-1].y||b.x-s.buttons[i-1].right>=5.9)))&&s.frame&&s.scroll);
  await check(name+': outer frame never scrolls',await e(`scrollY===0&&document.querySelector('#prism-app').getBoundingClientRect().top>=0`));
 };
 const tip=async(selector,text)=>{
  await move({x:2,y:2});await delay(600);await move(selector);await delay(280);
  audits.push({name:'tooltip '+text,state:await e(`({text:document.querySelector('#prism-tooltip').textContent,open:document.querySelector('#prism-tooltip').matches(':popover-open'),legacy:!!document.querySelector('.fc-tip.show')})`)});
  await check('hover explanation: '+text,await e(`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent.includes(${JSON.stringify(text)})&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')&&!document.querySelector('.fc-tip.show')`));
  await e(`document.querySelector(${JSON.stringify(selector)}).closest('button,[tabindex]')?.focus({preventScroll:true})`);await delay(60);
  await check('focus explanation: '+text,await e(`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent.includes(${JSON.stringify(text)})`));
  await e(`document.activeElement.blur()`);await move({x:2,y:2});
 };
 const noEmoji=async name=>check(name+': rendered UI contains no emoji',await e(`!/[\u{1F300}-\u{1FAFF}\uFE0F\u20E3\u200D]/u.test(document.querySelector('.tab-panel:not(.hidden)').textContent)`));
 await check('thirteen retained deep links, seven Advanced destinations',await e(`document.querySelectorAll('.tab[data-tab]').length===13&&new Set([...document.querySelectorAll('.tab[data-tab]')].map(b=>b.dataset.tab)).size===13&&document.querySelectorAll('.tab-panel').length===13&&!!document.querySelector('#prism-advanced-tabs [data-tab=workshop]')`));
 await check('release 1.27.14 browser assets boot in dependency order',await e(`(async()=>{const r=await api('/api/update/status',{}),scripts=[...document.scripts].map(s=>s.getAttribute('src'));return r.current==='1.27.14'&&startup.finished&&scripts.indexOf('/workshop.js')>scripts.indexOf('/workbench.js')&&typeof cs2Brightness.check==='function'})()`));
 if(process.env.PRISM_MERGE_RELEASE_ONLY){await check('release browser boots without exceptions',errors.length===0);return;}
 await go('workshop');await until(`document.querySelectorAll('.ws-map').length===11`);
 await check('Workshop map cards show bundled fallback pictures',await e(`Promise.all([...document.querySelectorAll('.ws-map-pic')].map(async i=>{i.loading='eager';await i.decode().catch(()=>{});return i.naturalWidth>0})).then(v=>v.every(Boolean))`));
 await tip('[data-tab=workshop] .ic','Practice on a map');
 await e(`document.querySelector('[data-tab=scripts]').focus()`);await key('ArrowRight');
 await check('right arrow reaches Workshop without activating',await e(`document.activeElement.dataset.tab==='workshop'&&activeTab==='workshop'`));
 await key('ArrowRight');await check('right arrow continues to Files',await e(`document.activeElement.dataset.tab==='files'`));await key('ArrowLeft');await key('Enter');await go('workshop');
 await e(`document.querySelector('[data-ws-search]').focus();document.querySelector('[data-ws-search]').value='nuke';document.querySelector('[data-ws-search]').dispatchEvent(new Event('input',{bubbles:true}))`);
 await check('search keeps focus and filters maps',await e(`document.activeElement.matches('[data-ws-search]')&&document.querySelectorAll('.ws-map').length===1&&document.querySelector('.ws-map').dataset.wsMap==='de_nuke'`));
 await click('[data-ws-star=de_nuke]');await until(`document.querySelector('[data-ws-star=de_nuke]').getAttribute('aria-pressed')==='true'`);
 await check('favorite saves and retains keyboard focus',calls.some(c=>c.route==='/api/workshop'&&c.body.action==='star'&&c.body.map==='de_nuke'&&c.body.on)&&await e(`document.activeElement.dataset.wsStar==='de_nuke'`));
 await tip('[data-ws-star=de_nuke] .prism-icon','Remove from favorites');
 await e(`document.querySelector('[data-ws-search]').value='unknown';document.querySelector('[data-ws-search]').dispatchEvent(new Event('input',{bubbles:true}))`);
 await check('empty search explains recovery',await e(`document.querySelector('.ws-empty').textContent.includes('Try another name')`));
 await e(`document.querySelector('[data-ws-search]').value='';document.querySelector('[data-ws-search]').dispatchEvent(new Event('input',{bubbles:true}))`);
 await click('[data-ws-map=de_mirage]');await click('[data-ws-mode=utility]');
 await check('all eight Utility options and linked profile preserved',await e(`document.querySelectorAll('[data-ws-opt]').length===12&&document.querySelector('[data-ws-profile]').value==='warmup.cfg'&&!!document.querySelector('[data-ws-edit]')`));
 await click('[data-ws-opt=impacts]');await until(`document.querySelector('[data-ws-opt=impacts]').getAttribute('aria-pressed')==='true'`);
 await check('toggle calls original option endpoint',calls.some(c=>c.route==='/api/workshop'&&c.body.option==='impacts'&&c.body.value===true));
 await click('[data-ws-key]');await key('Escape');await check('Escape cancels key capture',await e(`document.querySelector('.ws-key').textContent.includes('Mouse 5')`));
 await click('[data-ws-key]');await key('k','KeyK');await until(`document.querySelector('.ws-key').textContent.includes('KeyK')`);
 await check('key capture uses original bind action',calls.some(c=>c.body.action==='binds'&&c.body.binds[0].key==='KeyK'));
 await tip('[data-ws-add] .prism-icon','Add a key job');
 await click('[data-ws-add]');await key('m','KeyM');await until(`document.querySelector('[data-ws-key="1"]')?.textContent.includes('KeyM')`);
 await e(`(()=>{const s=document.querySelector('[data-ws-action="1"]');s.value='restart';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await delay(180);
 await check('added key action saves without changing the original key',calls.some(c=>c.body.action==='binds'&&c.body.binds.length===2&&c.body.binds[1].action==='restart'));
 await click('[data-ws-remove="1"]');await until(`document.querySelectorAll('[data-ws-key]').length===1`);
 await click('[data-ws-newprofile]');await until(`document.querySelector('[data-ws-profile]').value==='training.cfg'`);
 await check('new Controls profile is linked to the mode',calls.some(c=>c.body.action==='new_profile'&&c.body.mode==='utility'));
 await e(`(()=>{const s=document.querySelector('[data-ws-profile]');s.value='warmup.cfg';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await until(`document.querySelector('[data-ws-profile]').value==='warmup.cfg'`);await delay(120);
 await check('profile selector retains the original server contract',calls.some(c=>c.body.action==='profile'&&c.body.file==='warmup.cfg'));
 await click('[data-ws-edit]');await check('profile link opens Controls',await e(`activeTab==='keyboard'`));await go('workshop');
 await click('[data-ws-mode="5v5"]');
 await check('5v5 difficulty and side labels are plain words',await e(`document.querySelector('.ws-card').textContent.includes('Expert')&&document.querySelector('.ws-card').textContent.includes('Counter-Terrorists')&&document.querySelectorAll('[data-ws-opt]').length===19`));
 await noEmoji('5v5 with deliberately emoji API labels');
 await e(`(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['sv_cheats 1'],'My warmup.vcfg',{type:'text/plain'}));const input=document.querySelector('[data-ws-upload]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await until(`document.querySelector('.ws-card h2')?.textContent.includes('My warmup')`);
 await check('upload chooses new custom mode',calls.some(c=>c.body.action==='upload'&&c.body.name==='My warmup.vcfg'));
 await click('[data-ws-delmode]');await until(`!document.querySelector('[data-ws-delmode]')`);
 await click('[data-ws-mode=utility]');await click('[data-ws-go]');await until(`!!document.querySelector('[data-ws=stop]')`);
 await check('Workshop Go starts correct map and mode once',calls.filter(c=>c.body.action==='start').length===1&&calls.some(c=>c.body.action==='start'&&c.body.mode==='utility'&&c.body.map==='de_mirage'));
 await check('running session prevents another launch',await e(`document.querySelector('[data-ws-go]').disabled`));
 await idle('step12-workshop-session');await click('[data-ws=stop]');await until(`!document.querySelector('[data-ws=stop]')`);
 await check('stop restores editable session UI',await e(`!document.querySelector('[data-ws-go]').disabled`));
 if(process.env.PRISM_MERGE_WORKSHOP_ONLY){await check('Workshop browser has no production exceptions',errors.length===0);return;}
 const themes=await e('THEMES.map(t=>t[0])'),themeTokens={};
 for(const theme of themes)for(const width of (process.env.PRISM_MERGE_COMPLETION?[]:[600,760,820,1000,1100,1200,1440])){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await e(`applyTheme('${theme}')`);await go('workshop');await back();await fit(theme+'/'+width+'/maps');
  await click('[data-ws-map=de_mirage]');await click('[data-ws-mode="5v5"]');await fit(theme+'/'+width+'/modes');
  await check(theme+'/'+width+': option gutters and glass',await e(`(()=>{const groups=[...document.querySelectorAll('.ws-values')];return groups.every(g=>getComputedStyle(g).gap==='6px')&&getComputedStyle(document.querySelector('.ws-mode')).backdropFilter.includes('blur')})()`));
  const geometry=await e(`(()=>{const b=document.querySelector('[data-tab=workshop]').getBoundingClientRect(),r=document.querySelector('#prism-advanced-tabs>.prism-bubble').getBoundingClientRect();return {x:b.x-r.x,y:b.y-r.y,w:b.width-r.width,h:b.height-r.height}})()`);
  await check(theme+'/'+width+': Workshop selection bubble aligns',Object.values(geometry).every(v=>Math.abs(v)<.25));
  if(width===600||width===1440){await tip('[data-tab=workshop] .ic','Practice on a map');await go('faceit');await fit(theme+'/'+width+'/stats');await noEmoji(theme+'/'+width+'/stats');}
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});await go('faceit');await e('loadDemos().then(loadFaceit).then(fcLoadRivals)');await delay(350);
 await check('all four rivals groups and their profile links render',await e(`document.querySelectorAll('.fc-rival').length===4&&document.querySelectorAll('.fc-rival .fc-site-steam').length===4&&document.querySelectorAll('.fc-rival .fc-site-leetify').length===4`));
 await check('rival Steam avatars decode',await e(`Promise.all([...document.querySelectorAll('.fc-rival .fc-face img')].map(async i=>{await i.decode().catch(()=>{});return i.naturalWidth>0})).then(v=>v.length===4&&v.every(Boolean))`));
 await e(`fcSource='cs2';loadFaceit()`);await until(`document.querySelectorAll('.fc-match').length===4`);
 await openMatch();
 await check('inline lobby, met-before and replay duels retained',await e(`document.querySelectorAll('.fc-match.open .fc-team tbody tr').length===10&&document.querySelectorAll('.fc-match.open .fc-mine-tile').length>=7&&document.querySelector('.fc-match.open .fc-met').parentElement.parentElement.textContent.includes('3×')&&document.querySelector('.fc-match.open .fc-duel').getClientRects().length>0`));
 await tip('.fc-match.open .fc-site-steam svg','Steam profile');
 await click('.fc-match.open .fc-site-steam');await check('Steam button calls fixed server-side site opener',calls.some(c=>c.route==='/api/stats/open'&&c.body.site==='steam'&&c.body.steam64));
 await click('.fc-match.open button.fc-face');await until(`!!document.querySelector('#fc-player-page .fc-pmaps')`);await e(`Promise.all(document.querySelector('.fc-drawer').getAnimations().map(a=>a.finished.catch(()=>{})))`);
 await check('player sheet has one bounded transform transition',await e(`getComputedStyle(document.querySelector('.fc-drawer')).transitionDuration==='0.22s'&&getComputedStyle(document.querySelector('.fc-drawer')).transitionProperty==='transform'`));
 await check('player sheet is in top layer with six check-site buttons',await e(`document.querySelector('#fc-player-page').matches(':popover-open')&&document.querySelectorAll('.fc-psites .fc-site').length===6&&document.activeElement.matches('.fc-drawer-close')`));
 await key('Tab','Tab',{shiftKey:true,modifiers:8});await check('player sheet wraps keyboard focus',await e(`document.activeElement.closest('#fc-player-page')!==null&&!document.activeElement.matches('.fc-drawer-close')`));
 await key('Escape');await delay(260);await check('closing restores focus and removes background inert',await e(`!document.querySelector('#fc-player-page').matches(':popover-open')&&document.activeElement.matches('.fc-face')&&!document.querySelector('.prism-header').inert`));
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await go('workshop');await check('reduced motion removes card movement',await e(`['none','opacity'].includes(getComputedStyle(document.querySelector('.ws-mode')).transitionProperty)&&getComputedStyle(document.querySelector('.ws-mode')).transform==='none'`));await send('Emulation.setEmulatedMedia',{features:[]});
 for(const palette of themes){
  await e(`applyTheme('${palette}')`);themeTokens[palette]=await e(`Object.fromEntries(['ink','muted','line','bg','panel','panel-2','accent','good','warn','bad'].map(k=>[k,getComputedStyle(document.documentElement).getPropertyValue('--'+k).replace(/\\s/g,'')]))`);
  for(const width of [600,1000,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await go('faceit');await e(`fcSource='cs2';loadFaceit()`);await delay(250);await openMatch();
   await check(palette+'/'+width+': duel table scrolls locally and all columns remain available',await e(`(()=>{const s=document.querySelector('.scroll'),l=document.querySelector('.fc-match.open .fc-lobby'),d=document.querySelector('.fc-match.open .fc-team .fc-duel');return s.scrollWidth<=s.clientWidth+1&&l.scrollWidth>=l.clientWidth&&getComputedStyle(l).overflowX==='auto'&&getComputedStyle(d).display==='table-cell'})()`));
   await click('.fc-match.open button.fc-face');await until(`!!document.querySelector('#fc-player-page .fc-pmaps')`);await e(`Promise.all(document.querySelector('.fc-drawer').getAnimations().map(a=>a.finished.catch(()=>{})))`);
   await check(palette+'/'+width+': player sheet fits with glass and readable theme ink',await e(`(()=>{const d=document.querySelector('.fc-drawer'),r=d.getBoundingClientRect();return r.x>=-1&&r.right<=innerWidth+1&&r.height<=innerHeight+1&&getComputedStyle(d).backdropFilter.includes('blur')&&document.querySelectorAll('.fc-psites button').length===6})()`));
   await tip('.fc-drawer .fc-site-leetify svg','Leetify');await e('fcClosePlayer()');await delay(230);
  }
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
 for(const [palette,theme] of [['violet','dark'],['daylight','day']]){
  await e(`applyTheme('${palette}')`);await go('workshop');await back();await capture('step12-workshop-'+theme+'.png');
  await e(`document.querySelector('[data-ws-search]').value='nuke';document.querySelector('[data-ws-search]').dispatchEvent(new Event('input',{bubbles:true}))`);await capture('step12-workshop-search-'+theme+'.png');
  await e(`document.querySelector('[data-ws-search]').value='';document.querySelector('[data-ws-search]').dispatchEvent(new Event('input',{bubbles:true}))`);
  await click('[data-ws-map=de_mirage]');await capture('step12-workshop-modes-'+theme+'.png');await e(`(()=>{const t=new DataTransfer();t.items.add(new File(['sv_cheats 1'],'Practice mode.vcfg'));const i=document.querySelector('[data-ws-upload]');i.files=t.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await until(`!!document.querySelector('[data-ws-delmode]')`);await capture('step12-workshop-uploaded-'+theme+'.png');await click('[data-ws-delmode]');await click('[data-ws-mode=utility]');await capture('step12-workshop-utility-'+theme+'.png');await e(`document.querySelector('.scroll').scrollTop=100000`);await capture('step12-workshop-keys-'+theme+'.png');await click('[data-ws-go]');await capture('step12-workshop-session-'+theme+'.png');await click('[data-ws=stop]');await click('[data-ws-mode="5v5"]');await e(`document.querySelector('.scroll').scrollTop=0`);await capture('step12-workshop-bots-'+theme+'.png');
  await go('faceit');await e(`fcSource='all';loadDemos().then(loadFaceit).then(fcLoadRivals)`);await delay(450);await capture('step12-stats-'+theme+'.png');await e(`document.querySelector('#fc-rivals').scrollIntoView({block:'start'})`);await capture('step12-stats-rivals-'+theme+'.png');
  await e(`fcSource='cs2';loadFaceit()`);await delay(350);await openMatch();await e(`document.querySelector('.fc-match.open').scrollIntoView({block:'start'})`);await capture('step12-stats-insights-'+theme+'.png');await e(`document.querySelector('.fc-match.open .fc-lobby').scrollIntoView({block:'start'})`);await capture('step12-stats-duels-'+theme+'.png');await click('.fc-match.open button.fc-face');await until(`!!document.querySelector('#fc-player-page .fc-pmaps')`);await e(`Promise.all(document.querySelector('.fc-drawer').getAnimations().map(a=>a.finished.catch(()=>{})))`);await capture('step12-stats-player-'+theme+'.png');await tip('.fc-site-csstats svg','csstats.gg');await capture('step12-stats-tooltip-'+theme+'.png');await e('fcClosePlayer()');await delay(260);
  for(const [screen,tab] of [['play','launcher'],['advanced','cs2'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['files','files'],['fixit','fix'],['inventory','inventory'],['skins','skins'],['gear','settings']]){await go(tab);await capture('step12-'+screen+'-'+theme+'.png')}
  setBrightness({ok:true,state:'offer',key:'step12-'+theme,from:'2.5',to:'1.69',from_pct:84,to_pct:110,file:'gamesettings.vcfg'});await go('launcher');await e(`cs2Brightness.check('focus')`);await until(`!!document.querySelector('.bright-offer')`);await capture('step12-brightness-'+theme+'.png');await tip('.bright-offer .save .prism-icon','Save this brightness');await capture('step12-brightness-tooltip-'+theme+'.png');await click('.bright-offer .'+(theme==='dark'?'save':'keep'));await delay(260);
 }
 await check('brightness Save and Keep old both reach original endpoint',calls.some(c=>c.route==='/api/brightness/answer'&&c.body.save===true)&&calls.some(c=>c.route==='/api/brightness/answer'&&c.body.save===false));
 for(const [screen,tab] of [['workshop','workshop'],['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]){await go(tab);if(screen==='stats'){await e('loadDemos().then(loadFaceit)');await delay(650)}await idle('step12-'+screen)}
 await check('no production browser exceptions',errors.length===0);
 await check('no real Play or Auto setup called',!calls.some(c=>c.route==='/api/play'||c.route==='/api/quicksetup'));
 // The actual small desktop window uses the same card, palettes and tooltips.
 const origin=await e('location.origin');
 await send('Emulation.setDeviceMetricsOverride',{width:380,height:196,deviceScaleFactor:2,mobile:false});
 for(const palette of themes){
  setPopupTheme(palette);setBrightness({ok:true,state:'offer',key:'popup-'+palette,from:'2.5',to:'1.69',from_pct:84,to_pct:110,file:'gamesettings.vcfg'});
  await send('Page.navigate',{url:origin+'/brightness.html?palette='+palette});await until(`!!document.querySelector('.bright-offer')`);
  await check(palette+': native brightness window uses the saved palette',await e(`document.documentElement.dataset.theme==='${palette}'`));
  const tokens=await e(`Object.fromEntries(['ink','muted','line','bg','panel','panel-2','accent','good','warn','bad'].map(k=>[k,getComputedStyle(document.documentElement).getPropertyValue('--'+k).replace(/\\s/g,'')]))`);
  await check(palette+': native palette tokens match the main app',JSON.stringify(tokens)===JSON.stringify(themeTokens[palette]));
  await check(palette+': native card and action buttons fit the real window',await e(`(()=>{const r=document.querySelector('.bright-offer .acts').getBoundingClientRect();return r.bottom<=innerHeight&&r.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth})()`));
  await tip('.bright-offer .save .prism-icon','Save this brightness');
  await click('.bright-offer .keep');await delay(200);
 }
 await check('release browser integration has no exceptions',errors.length===0);
 audits.push({themeWidthPairs:themes.length*7,apiMutations:'fixture only',calls:calls.filter(c=>c.route==='/api/workshop'||c.route.startsWith('/api/stats/')||c.route.startsWith('/api/brightness/'))});
};
