/* Runs inside the existing full-production fixture host. Never a live backend. */
'use strict';
module.exports=async function({evaluate:e,check,shot,idle,send,delay,calls,errors,audits,configure}) {
  const part=(part,ok=true,text,extra={})=>({part,ok,text:text||({picture:'Picture and resolution set',nvidia:'NVIDIA set for CS2',aim:'Aim fixed for the stretched picture'})[part],...extra});
  const success={ok:true,intent:'balanced',running:false,parts:[part('picture'),part('nvidia'),part('aim')]};
  const quickCalls=()=>calls.filter(c=>c.route==='/api/quicksetup');
  const settle=async()=>{for(let i=0;i<120;i++){if(await e(`document.querySelector('#prism-quicksetup').getAttribute('aria-busy')!=='true'`)){await e(`Promise.allSettled(document.querySelector('#prism-quicksetup').getAnimations({subtree:true}).map(a=>a.finished))`);return;}await delay(25)}throw Error('Auto setup did not settle');};
  const setupView=async()=>{await e(`(async()=>{await selectTab('launcher');PrismShell.applyPrefs({ui_mode:'simple'});const s=document.querySelector('.scroll'),r=document.querySelector('#prism-quicksetup');s.scrollTop+=r.getBoundingClientRect().top-s.getBoundingClientRect().top-12;document.activeElement?.blur()})()`);await delay(100);};
  const run=async(mock)=>{configure(mock);await e(`document.querySelector('#quick-setup').click()`);await settle();};
  await setupView();
  await check('Simple: Auto setup available and Advanced launcher choices retained but hidden',`document.querySelector('#prism-quicksetup').offsetHeight>0&&!document.querySelector('#prism-advanced-intents').offsetHeight&&document.querySelectorAll('#intents .mode-card').length===3`);
  await check('idle: three original SVGs, named outcomes and no running setup animations',`document.querySelectorAll('.quick-part-icon svg').length===3&&[...document.querySelectorAll('.quick-part')].every(r=>r.dataset.state==='idle')&&!document.querySelector('#prism-quicksetup').getAnimations({subtree:true}).length`);
  for(const theme of ['dark','day']){
    await e(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);await setupView();await shot(`step3-setup-ready-${theme}.png`);
    await e(`document.querySelector('.scroll').scrollTop=0`);await shot(`step3-play-ready-${theme}.png`);
  }
  await e(`applyTheme('violet')`);await setupView();
  const originalWrites=calls.filter(c=>c.route==='/api/apply').length;
  for(const name of ['competitive','quality','balanced']){
    await e(`document.querySelector('[data-quick-intent=${name}]').click()`);
    await check(name+': selection updates shared intent without applying',`intent==='${name}'&&document.querySelector('[data-quick-intent=${name}]').getAttribute('aria-selected')==='true'`);
  }
  await check('choosing never calls apply or quicksetup',calls.filter(c=>c.route==='/api/apply').length===originalWrites&&quickCalls().length===0);
  await e(`document.querySelector('[data-quick-intent=balanced]').focus()`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'End',code:'End'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'End',code:'End'});
  await check('keyboard End selects Quality with one tab stop and instant indicator',`intent==='quality'&&document.activeElement.dataset.quickIntent==='quality'&&document.querySelectorAll('#quick-intents button[tabindex="0"]').length===1&&document.querySelector('#quick-intents .prism-bubble').getAnimations().length===0`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight'});
  await check('keyboard arrows wrap and preserve radio-like tab selection',`intent==='competitive'&&document.activeElement.dataset.quickIntent==='competitive'`);
  await e(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));document.querySelector('[data-quick-intent=quality]').click();document.querySelector('[data-quick-intent=balanced]').click()`);await delay(25);
  await check('intent bubble is a real interruptible flight',`document.querySelector('#quick-intents .prism-bubble').getAnimations().some(a=>a.playState==='running'&&a.effect.getKeyframes().some(f=>f.transform))`);
  await delay(300);
  await check('interrupted bubble settles on chosen segment',`(()=>{const a=document.querySelector('#quick-intents .prism-bubble').getBoundingClientRect(),b=document.querySelector('[data-quick-intent=balanced]').getBoundingClientRect();return Math.abs(a.x-b.x)<1&&Math.abs(a.width-b.width)<1})()`);

  // Exercise every palette and fit boundary with the real material/tooltip code.
  const themes=await e('THEMES.map(t=>t[0])');
  await check('matrix includes all ten real themes',themes.length===10&&new Set(themes).size===10&&themes.every(t=>typeof t==='string'));
  for(const theme of themes)for(const width of [760,1100,1440]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});
    await e(`applyTheme('${theme}')`);await setupView();await delay(100);
    await check(theme+'/'+width+': setup and segments fit the viewport',`(()=>{const s=document.querySelector('.scroll'),r=document.querySelector('#prism-quicksetup'),b=document.querySelector('#quick-intents');return s.scrollWidth<=s.clientWidth+1&&r.getBoundingClientRect().width<=s.clientWidth+1&&b.scrollWidth<=b.clientWidth+1})()`);
    await check(theme+'/'+width+': glass and theme-coloured vector icons',`getComputedStyle(document.querySelector('#quick-setup')).backdropFilter.includes('blur')&&getComputedStyle(document.querySelector('#quick-intents')).backdropFilter.includes('blur')&&getComputedStyle(document.querySelector('.quick-part-icon svg')).stroke===getComputedStyle(document.querySelector('.quick-part-icon')).color`);
    await e(`document.querySelector('.quick-part-icon').focus()`);await delay(20);
    await check(theme+'/'+width+': icon focus opens a themed glass explanation',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Your CS2 picture settings and screen resolution.'&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')`);
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
  await e(`applyTheme('violet')`);await setupView();
  for(const selector of ['#quick-setup',...['picture','nvidia','aim'].map(n=>`[data-part=${n}] .quick-part-icon`)]){
    await e(`document.querySelector('${selector}').focus()`);await delay(30);
    await check(selector+': focused icon has a short plain-words tooltip',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent.length>12&&document.querySelector('#prism-tooltip').textContent.length<100&&document.activeElement.getAttribute('aria-describedby').includes('prism-tooltip')`);
  }

  // Real HTTP, all failure paths included. Disabled controls plus an in-handler
  // guard prevent synthetic/re-entrant clicks from issuing another request.
  const before=quickCalls().length;
  configure({reply:success,delay:650});
  await e(`document.activeElement?.blur();document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));document.querySelector('#quick-setup').click();document.querySelector('#quick-setup').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await delay(100);
  await check('busy: one POST, exact intent body, disabled action and choices',quickCalls().length===before+1&&quickCalls().at(-1).method==='POST'&&JSON.stringify(quickCalls().at(-1).body)==='{"intent":"balanced"}');
  await check('busy: named state and all three pending results',`document.querySelector('#quick-setup').disabled&&document.querySelector('#quick-button-label').textContent==='Setting up…'&&[...document.querySelectorAll('#quick-intents button')].every(b=>b.disabled)&&[...document.querySelectorAll('.quick-part')].every(r=>r.dataset.state==='pending')`);
  await settle();
  await check('success: three confirmed outcomes, action available',`document.querySelector('#prism-quicksetup').dataset.state==='done'&&[...document.querySelectorAll('.quick-part')].every(r=>r.dataset.state==='success')&&!document.querySelector('#quick-setup').disabled&&document.querySelector('#quick-status').textContent.includes('Balanced setup complete')`);
  await check('success: no continuing animation',`document.querySelector('#prism-quicksetup').getAnimations({subtree:true}).length===0`);
  for(const name of ['competitive','quality','balanced']){
    await e(`document.querySelector('[data-quick-intent=${name}]').click()`);
    await check(name+': new choice clears stale results',`document.querySelector('#prism-quicksetup').dataset.state==='idle'&&[...document.querySelectorAll('.quick-part')].every(r=>r.dataset.state==='idle')`);
    await run({reply:{...success,intent:name}});
    await check(name+': request submits chosen intent',quickCalls().at(-1).body.intent===name&&await e(`document.querySelector('#quick-status').textContent.startsWith('${name[0].toUpperCase()+name.slice(1)} setup complete')`));
  }

  // Observe the actual result mutation times and fill keyframes; the response
  // arrives as one object, then picture/NVIDIA/aim reveal within a 300 ms wave.
  configure({reply:{...success,parts:[success.parts[2],success.parts[0],success.parts[1]]},delay:70});
  const wave=await e(`(async()=>{const root=document.querySelector('#prism-quicksetup'),samples=[];const watch=new MutationObserver(records=>{for(const r of records)if(r.target.matches('.quick-part')&&r.target.dataset.state==='success')samples.push({part:r.target.dataset.part,at:performance.now(),frames:r.target.querySelector('.quick-icon-fill').getAnimations().flatMap(a=>a.effect.getKeyframes())})});watch.observe(root,{subtree:true,attributes:true,attributeFilter:['data-state']});document.querySelector('#quick-setup').click();while(root.getAttribute('aria-busy')==='true')await new Promise(r=>setTimeout(r,10));watch.disconnect();return samples})()`);
  audits.push({name:'ordered result wave',samples:wave});
  await check('results: returned parts map by name, reveal in picture/NVIDIA/aim order',wave.map(s=>s.part).join(',')==='picture,nvidia,aim');
  await check('results: non-uniform short gaps and transform/opacity fill',wave[1].at-wave[0].at>=35&&wave[2].at-wave[1].at>=20&&wave[2].at-wave[0].at<240&&wave.every(s=>s.frames.some(f=>f.transform==='scaleY(0.14)'&&Number(f.opacity)===0)));

  await run({reply:{...success,parts:[part('picture'),part('nvidia',true,'No NVIDIA card, nothing to set',{skipped:true}),part('aim',true,'Aim already feels the same both ways',{skipped:true})]}});
  await check('skips: labelled, dashed and distinct from successful parts',`document.querySelector('[data-part=picture]').dataset.state==='success'&&document.querySelector('[data-part=nvidia]').dataset.state==='skipped'&&document.querySelector('[data-part=aim] .quick-part-status').textContent==='Skipped'&&getComputedStyle(document.querySelector('[data-part=nvidia] .quick-part-icon')).borderStyle==='dashed'&&document.querySelector('#quick-status').textContent.includes('left as they are')`);
  await run({reply:{...success,ok:false,parts:[part('picture',false,'Picture settings could not be written'),part('nvidia'),part('aim',false,'Aim fix could not be saved')]}});
  await check('partial failure: api rejection keeps every real result',`document.querySelector('#prism-quicksetup').dataset.state==='failed'&&document.querySelector('[data-part=picture]').dataset.state==='failed'&&document.querySelector('[data-part=nvidia]').dataset.state==='success'&&document.querySelector('[data-part=aim] .quick-part-text').textContent==='Aim fix could not be saved'&&document.querySelector('[data-part=picture] .quick-part-status').textContent==='Failed'`);
  await run({status:409,reply:{...success,ok:false,running:true,parts:[part('picture',false,'Close CS2 and apply again'),part('nvidia'),part('aim',true,'Aim already feels the same both ways',{skipped:true})]}});
  await check('running plus HTTP error: per-part results kept and close-then-retry guidance',`document.querySelector('#prism-quicksetup').dataset.state==='running'&&document.querySelector('#quick-status').textContent.includes('Close CS2 and run Auto setup again')&&document.querySelector('[data-part=nvidia]').dataset.state==='success'`);
  await run({reply:{...success,running:true}});
  await check('running:true never claims ready to play',`document.querySelector('#prism-quicksetup').dataset.state==='running'&&!document.querySelector('#quick-status').textContent.includes('ready to play')`);
  await run({status:403,reply:{ok:false,error:'Config files are not allowed.'}});
  await check('refusal: plain error, no false success and retry enabled',`document.querySelector('#prism-quicksetup').dataset.state==='error'&&document.querySelector('#quick-status').textContent.includes('Config files are not allowed.')&&[...document.querySelectorAll('.quick-part')].every(r=>r.dataset.state==='unknown')&&!document.querySelector('#quick-setup').disabled`);
  await run({disconnect:true});
  await check('network: unconfirmed outcomes, uncertain writes explained and retry available',`document.querySelector('#prism-quicksetup').dataset.state==='error'&&document.querySelector('#quick-status').textContent.includes('Some changes may have been saved')&&!document.querySelector('#quick-setup').disabled`);
  await run({raw:'this is not JSON'});
  await check('invalid JSON is recoverable with plain words',`document.querySelector('#prism-quicksetup').dataset.state==='error'&&document.querySelector('#quick-status').textContent.includes('The app did not return setup results.')&&!document.querySelector('#quick-status').textContent.includes('JSON')`);
  await run({reply:{ok:true}});
  await check('missing results cannot claim success',`document.querySelector('#prism-quicksetup').dataset.state==='error'`);
  await run({reply:{...success,parts:[part('picture'),part('aim')]}});
  await check('missing part cannot silently succeed',`document.querySelector('#prism-quicksetup').dataset.state==='failed'&&document.querySelector('[data-part=nvidia]').dataset.state==='failed'&&document.querySelector('[data-part=nvidia] p').textContent.includes('No result received')`);
  await run({reply:{...success,parts:[part('picture',false,'<img id="quick-injection" src=x onerror="throw 1">'),part('nvidia'),part('aim')]}});
  await check('backend result text is escaped by textContent',`!document.querySelector('#quick-injection')&&document.querySelector('[data-part=picture] p').textContent.startsWith('<img')`);

  configure({reply:success,delay:350});const navBefore=quickCalls().length;
  await e(`document.querySelector('#quick-setup').click();selectTab('faceit')`);await delay(80);
  await check('navigation: work continues once, hidden spinner stops',`document.querySelector('#prism-quicksetup').dataset.visible==='false'&&document.querySelector('#quick-setup').disabled&&getComputedStyle(document.querySelector('.quick-action-icon')).animationName==='none'`);
  await settle();await setupView();
  await check('returning keeps results without resubmitting',quickCalls().length===navBefore+1&&await e(`document.querySelector('#prism-quicksetup').dataset.state==='done'`));
  // Leaving mid-reveal collapses remaining frames; returning never replays them.
  configure({reply:success,delay:30});
  await e(`document.querySelector('#quick-setup').click();setTimeout(()=>selectTab('faceit'),65)`);await settle();await setupView();
  await check('interruption: no stale result timers or replay on return',`[...document.querySelectorAll('.quick-part')].every(r=>r.dataset.state==='success')&&[...document.querySelectorAll('.quick-icon-fill,.quick-action-icon')].every(el=>el.getAnimations().length===0)`);
  configure({reply:success,delay:400});
  await e(`document.querySelector('#quick-setup').click();document.querySelector('.scroll').scrollTop=100000`);await delay(100);
  await check('offscreen: loading motion stops while request continues',`document.querySelector('#prism-quicksetup').dataset.visible==='false'&&document.querySelector('#quick-setup').disabled&&getComputedStyle(document.querySelector('.quick-action-icon')).animationName==='none'`);
  await settle();await setupView();
  await check('offscreen: results settle without a deferred replay',`document.querySelector('#prism-quicksetup').dataset.state==='done'&&[...document.querySelectorAll('.quick-icon-fill')].every(el=>el.getAnimations().length===0)`);
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  configure({reply:success,delay:100});
  await e(`document.querySelector('#quick-setup').click()`);await delay(25);
  await check('reduced motion: no loading rotation',`getComputedStyle(document.querySelector('.quick-action-icon')).animationName==='none'`);await settle();
  await check('reduced motion: all results readable with no travel',`document.querySelector('#prism-quicksetup').dataset.state==='done'&&[...document.querySelectorAll('.quick-icon-fill,.quick-action-icon')].every(el=>el.getAnimations().length===0)`);
  await send('Emulation.setEmulatedMedia',{features:[]});
  await e(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
  await run({reply:success});
  await check('keyboard run: no forced motion',`document.querySelector('#prism-quicksetup').getAnimations({subtree:true}).length===0`);
  await e(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);

  // Screens are real production renders at the requested 1440x900 / 2x.
  for(const theme of ['dark','day']){
    await e(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);await setupView();
    await run({reply:success});
    await e(`document.querySelector('.scroll').scrollTop=0`);await shot(`step3-play-${theme}.png`);
    await setupView();await shot(`step3-setup-success-${theme}.png`);
    configure({reply:success,delay:750});await e(`document.querySelector('#quick-setup').click()`);await shot(`step3-setup-busy-${theme}.png`);await settle();
    await run({reply:{...success,parts:[part('picture'),part('nvidia',true,'No NVIDIA card, nothing to set',{skipped:true}),part('aim',true,'Aim already feels the same both ways',{skipped:true})]}});await shot(`step3-setup-skipped-${theme}.png`);
    await run({reply:{...success,ok:false,parts:[part('picture',false,'Picture settings could not be written'),part('nvidia'),part('aim',false,'Aim fix could not be saved')]}});await shot(`step3-setup-failed-${theme}.png`);
    await run({reply:{...success,ok:false,running:true,parts:[part('picture',false,'Close CS2 and apply again'),part('nvidia'),part('aim',true,'Aim already feels the same both ways',{skipped:true})]}});await shot(`step3-setup-running-${theme}.png`);
    await run({disconnect:true});await shot(`step3-setup-error-${theme}.png`);
    await run({reply:success});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await delay(600);
    const icon=await e(`(()=>{const r=document.querySelector('[data-part=aim] .quick-part-icon svg').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...icon});await delay(70);
    await check(theme+': hover explanation waits briefly',`!document.querySelector('#prism-tooltip').matches(':popover-open')`);await delay(230);
    await check(theme+': hover shows plain words and theme glass',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Match horizontal and vertical aim for your picture.'`);await shot(`step3-setup-tooltip-${theme}.png`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});
    for(const [name,tab] of [['stats','faceit'],['advanced','cs2'],['gear','settings']]){
      await e(`selectTab('${tab}');document.querySelector('.scroll').scrollTop=0`);await delay(250);
      await check(name+'/'+theme+': existing screen still loads alone',`activeTab==='${tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1`);await shot(`step3-${name}-${theme}.png`);
    }
    await check('Advanced/'+theme+': original launcher cards available, Auto setup absent',`document.querySelector('.app').dataset.uiMode==='advanced'&&getComputedStyle(document.querySelector('#prism-quicksetup')).display==='none'`);
    await e(`selectTab('launcher')`);await delay(100);
    await check('Advanced/'+theme+': old choices remain unchanged',`document.querySelector('#prism-advanced-intents').offsetHeight>0&&document.querySelectorAll('#intents .mode-card').length===3`);
  }
  await setupView();await idle('step3-setup');
  await check('setup: no running animation or pending light after idle',`document.querySelector('#prism-quicksetup').getAnimations({subtree:true}).length===0&&!PrismGlass.diagnostics.pending`);
  await e(`selectTab('cs2')`);await idle('step3-advanced');
  await e(`selectTab('faceit')`);
  // FACEIT's existing chart entry is data-driven and outlives the shell flight.
  // This is an idle trace: let that finite entry settle before measuring it.
  await delay(1600);await idle('step3-stats');
  await check('no production browser exceptions',errors.length===0);
};
