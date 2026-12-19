'use strict';
module.exports=async({evaluate:e,check,shot,idle,send,delay,calls,errors,audits,configure,model})=>{
  const ids=['contrast','recoil','rotate','radar','audio'];
  const names=['r_player_visibility_mode','cl_crosshair_recoil','cl_radar_rotate','cl_radar_always_centered','snd_mute_losefocus'];
  const wait=async(expr)=>{for(let i=0;i<150;i++){if(await e(expr))return;await delay(30)}throw Error('Timed out: '+expr)};
  const writes=()=>calls.filter(c=>c.route==='/api/cfg/settings/apply');
  const go=async()=>{await e(`(async()=>{PrismShell.applyPrefs({ui_mode:'simple'});await selectTab('launcher');document.activeElement?.blur();status.clear();document.getElementById('prism-simple').scrollIntoView({block:'center'})})()`);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await delay(350);};
  const away=async()=>{await e('document.activeElement?.blur()');await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await delay(200);};
  const point=async(selector)=>e(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const hover=async(id)=>{await away();const p=await point('#simple-'+id+' .prism-icon');await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});};
  const click=async(id)=>{const p=await point('#simple-'+id);await send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});};
  const settled=()=>wait(`document.getElementById('prism-simple').getAttribute('aria-busy')!=='true'&&document.getElementById('prism-simple').dataset.state!=='loading'`);
  const clip=()=>e(`document.getAnimations().filter(a=>a.effect?.target?.closest('.simple-preview')).map(a=>({state:a.playState,time:a.currentTime,timing:a.effect.getTiming(),frames:a.effect.getKeyframes(),id:a.effect.target.closest('.simple-card').dataset.option}))`);
  const seek=async(id,ms)=>e(`document.querySelector('[data-option="${id}"]').getAnimations({subtree:true}).filter(a=>a.effect?.target?.closest('.simple-preview')).forEach(a=>{a.pause();a.currentTime=${ms}})`);
  await wait(`!!PrismSimple&&document.querySelectorAll('.simple-switch:not(:disabled)').length===5`);
  await check('five existing game options load without writes',writes().length===0);
  await check('model high contrast is retained as on',`document.getElementById('simple-contrast').getAttribute('aria-checked')==='true'&&cs2Data.settings.find(x=>x.name==='r_player_visibility_mode').value==='2'`);
  await check('inverse radar and audio options read correctly',`document.getElementById('simple-radar').getAttribute('aria-checked')==='false'&&document.getElementById('simple-audio').getAttribute('aria-checked')==='false'`);
  await check('scene artwork has no external images, animation tags or focus stops',`document.querySelectorAll('.simple-scene image,.simple-scene foreignObject,.simple-scene animate,.simple-scene [tabindex],.simple-scene [data-prism-motion-icon]').length===0&&document.querySelectorAll('.simple-scene').length===5`);
  await check('retry control is visually hidden until a read or save fails',`getComputedStyle(document.getElementById('simple-retry')).display==='none'`);
  await go();
  for(let i=0;i<ids.length;i++) {
    const id=ids[i];await click(id);await settled();
    const last=writes().at(-1),c=last.body.changes[0];
    await check(id+': exactly one existing save-path change',last.method==='POST'&&last.body.changes.length===1&&c.name===names[i]&&c.source==='cfg'&&c.file==='autoexec.cfg'&&Number.isInteger(c.line));
    await check(id+': correct normal or inverse write',c.value===(id==='contrast'?'0':id==='rotate'?'0':['radar','audio'].includes(id)?'0':'1'));
    await check(id+': truthful confirmed result and model',`document.getElementById('simple-status').textContent.includes('saved.')&&cs2Data.settings.find(x=>x.name==='${names[i]}').value==='${c.value}'`);
    await check(id+': write targets the selected account',last.body.account===await e('currentAccount()'));
    await check(id+': toggle has an accessible name and description',`(()=>{const b=document.getElementById('simple-${id}');return b.getAttribute('role')==='switch'&&!!b.getAttribute('aria-label')&&!!document.getElementById(b.getAttribute('aria-describedby'))})()`);
    await away();
  }
  // A pending Advanced value is never included, deleted or overwritten.
  await e(`{const x=cs2Data.settings.find(x=>x.name==='sensitivity');cs2Edits.set(cs2Key(x),{name:x.name,value:'1.9',file:x.file,line:x.line,source:x.source});PrismSimple.sync();}`);
  await click('recoil');await settled();
  await check('unrelated pending Advanced edit survives Simple save',`[...cs2Edits.values()].some(x=>x.name==='sensitivity'&&x.value==='1.9')`);
  await e(`{const x=cs2Data.settings.find(x=>x.name==='cl_crosshair_recoil');cs2Edits.set(cs2Key(x),{...x,value:'1'});updateCs2Buttons()}`);
  let count=writes().length;
  await e(`document.getElementById('simple-recoil').click()`);await delay(80);
  await check('same-option pending Advanced edit disables Simple save',writes().length===count&&await e(`document.getElementById('simple-recoil').disabled&&document.querySelector('#simple-recoil .simple-switch-state').textContent==='Unsaved in Advanced'`));
  await e(`document.getElementById('cs2-reset').click()`);await check('Advanced discard re-enables Simple option',`!document.getElementById('simple-recoil').disabled`);
  // Common config editor conflicts get the same protection.
  await e(`cfgEdits.set('test',{name:'cl_radar_rotate',value:'1'});PrismSimple.sync()`);
  await check('common config editor pending value is protected',`document.getElementById('simple-rotate').disabled`);
  await e(`cfgEdits.clear();PrismSimple.sync()`);
  // Single-flight saves, errors, unconfirmed responses, retry and fresh metadata.
  configure({'/api/cfg/settings/apply':{delay:250}});count=writes().length;
  await e(`document.getElementById('simple-radar').click();document.getElementById('simple-radar').click();document.getElementById('simple-audio').click()`);
  await delay(60);await check('rapid changes are single-flight and all switches are disabled',`document.querySelectorAll('.simple-switch:disabled').length===5`);
  const quickCount=calls.filter(c=>c.route==='/api/quicksetup').length;
  await e(`document.getElementById('quick-setup').click()`);await delay(50);
  await check('Auto setup waits for an active Simple save',calls.filter(c=>c.route==='/api/quicksetup').length===quickCount);
  const profileCount=calls.filter(c=>c.route==='/api/apply').length;
  await e(`applyProfile('mode')`);
  await check('profile apply waits for an active Simple save',calls.filter(c=>c.route==='/api/apply').length===profileCount&&await e('!profileApplyBusy'));
  await settled();await check('rapid repeat writes exactly once',writes().length===count+1);configure({});
  await e(`document.getElementById('prism-quicksetup').setAttribute('aria-busy','true')`);await delay(30);
  await check('Simple switches wait for Auto setup',`document.querySelectorAll('.simple-switch:disabled').length===5`);
  await e(`document.getElementById('prism-quicksetup').setAttribute('aria-busy','false')`);await delay(30);
  await e(`profileApplyBusy=true;PrismSimple.sync()`);count=writes().length;
  await e(`document.getElementById('simple-audio').click()`);
  await check('Simple saves wait for profile application',writes().length===count&&await e(`document.querySelectorAll('.simple-switch:disabled').length===5`));
  await e(`profileApplyBusy=false;PrismSimple.sync()`);
  for(const [label,mock] of [['refused',{status:400,reply:{ok:false,error:'Config is read only.'}}],['unconfirmed',{reply:{ok:true,applied:[],files:[]}}],['invalid JSON',{raw:'no json'}],['disconnected',{disconnect:true}]]) {
    configure({'/api/cfg/settings/apply':mock});await e(`document.getElementById('simple-audio').click()`);await settled();
    await check(label+': no success claim, explicit retry and stale controls disabled',`document.getElementById('prism-simple').dataset.state==='error'&&!document.getElementById('simple-retry').hidden&&document.querySelectorAll('.simple-switch:disabled').length===5&&!document.getElementById('simple-status').textContent.includes('saved.')`);
    configure({});await e('PrismSimple.refresh()');await settled();await check(label+': read retry restores saved states',`document.querySelectorAll('.simple-switch:not(:disabled)').length===5`);
  }
  configure({'/api/cfg/settings':{status:500,reply:{ok:false,error:'Read failed'}}});await e('PrismSimple.refresh()');await settled();
  await check('read failure does not reuse stale data',`document.getElementById('prism-simple').dataset.state==='error'&&document.querySelectorAll('.simple-switch:disabled').length===5`);
  configure({});await e('PrismSimple.refresh()');await settled();
  configure({'/api/cfg/settings':{reply:structuredClone(model)}});
  await e(`document.getElementById('simple-audio').click()`);await settled();
  await check('accepted write with mismatched readback never claims success',`document.getElementById('prism-simple').dataset.state==='error'&&document.getElementById('simple-status').textContent.includes('did not match')&&document.querySelectorAll('.simple-switch:disabled').length===5`);
  configure({});await e(`document.getElementById('simple-retry').click()`);await settled();
  await check('visible retry uses a read without another write',`document.getElementById('simple-retry').hidden&&document.querySelectorAll('.simple-switch:not(:disabled)').length===5`);
  const x=model.settings.find(x=>x.name==='cl_radar_rotate');x.unset=true;x.value='';await e('PrismSimple.refresh()');await settled();
  await check('unset option is disclosed without inventing a default',`document.querySelector('#simple-rotate .simple-switch-state').textContent==='Not set'&&!document.getElementById('simple-rotate').disabled`);
  await e(`document.getElementById('simple-rotate').click()`);await settled();await check('unset option uses existing append metadata',writes().at(-1).body.changes[0].unset===true&&writes().at(-1).body.changes[0].value==='1');
  x.value='7';await e('PrismSimple.refresh()');await settled();await check('unsupported custom value stays available in Advanced',`document.querySelector('#simple-rotate .simple-switch-state').textContent==='Custom · Advanced'&&document.getElementById('simple-rotate').disabled`);x.value='1';
  await e('PrismSimple.refresh()');await settled();
  x.spec.readonly=true;await e('PrismSimple.refresh()');await settled();count=writes().length;
  await e(`document.getElementById('simple-rotate').click()`);
  await check('read-only model option cannot be written',writes().length===count&&await e(`document.getElementById('simple-rotate').disabled&&document.querySelector('#simple-rotate .simple-switch-state').textContent==='Read only'`));
  delete x.spec.readonly;await e('PrismSimple.refresh()');await settled();
  // Simulate reselecting an account while an old response is in flight.
  configure({'/api/cfg/settings/apply':{delay:250}});
  await e(`document.getElementById('simple-radar').click();PrismSimple.invalidate()`);await settled();
  await check('account invalidation ignores the old save response',`document.querySelectorAll('.simple-switch:disabled').length===5&&!document.getElementById('simple-status').textContent.includes('saved.')`);
  configure({});await e('PrismSimple.refresh()');await settled();
  // A delayed read cannot repopulate either editor after invalidation.
  configure({'/api/cfg/settings':{delay:250}});
  await e(`PrismSimple.refresh();PrismSimple.invalidate();cs2Data=null`);await delay(400);
  await check('invalidated read cannot repopulate the shared Advanced model',`cs2Data===null&&document.querySelectorAll('.simple-switch:disabled').length===5`);
  configure({});await e('PrismSimple.refresh()');await settled();
  const oldFolder=await e(`document.getElementById('cfg-folder').value`),scans=calls.filter(c=>c.route==='/api/cfg/scan').length;
  await e(`document.getElementById('cfg-folder').value='C:/Other/cfg';PrismSimple.sync();document.getElementById('simple-audio').click()`);
  await check('changed folder disables stale option data',`document.querySelectorAll('.simple-switch:disabled').length===5`);
  await e('PrismSimple.refresh()');await settled();
  await check('changed folder uses the existing scanner before reading settings',calls.filter(c=>c.route==='/api/cfg/scan').length===scans+1&&calls.filter(c=>c.route==='/api/cfg/scan').at(-1).body.folder==='C:/Other/cfg');
  await e(`document.getElementById('cfg-folder').value=${JSON.stringify(oldFolder)};PrismSimple.refresh()`);await settled();await go();
  // Prove all five timelines actually move and stop. Explanations are finite.
  for(const id of ids) {
    await hover(id);await delay(100);
    let running=await clip();running=running.filter(a=>a.id===id);
    await check(id+': pointer interest starts a finite clip',running.length>=4&&running.every(a=>a.state==='running'&&a.timing.duration===4600&&a.timing.iterations===1));
    await check(id+': transform and opacity only',running.every(a=>a.frames.every(f=>Object.keys(f).every(k=>['offset','computedOffset','easing','composite','transform','opacity'].includes(k)))));
    const t=running[0].time;await delay(100);await check(id+': real browser time advances',(await clip()).filter(a=>a.id===id)[0].time>t);
    await away();const paused=await clip();const p=paused.filter(a=>a.id===id)[0].time;await delay(100);
    await check(id+': pointer leave pauses without resetting',paused.filter(a=>a.id===id).every(a=>a.state!=='running')&&Math.abs((await clip()).find(a=>a.id===id).time-p)<1);
    await e(`document.getElementById('simple-${id}').focus({preventScroll:true})`);await delay(80);
    await check(id+': focus resumes preview and plain-words tooltip',`PrismSimple.active==='${id}'&&document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent.length>12`);
    await away();
  }
  await e(`document.getElementById('simple-contrast').focus({preventScroll:true})`);
  const pointer=await point('#simple-audio .prism-icon');await send('Input.dispatchMouseEvent',{type:'mouseMoved',...pointer});await delay(80);
  await check('pointer preview takes precedence over a previously focused switch',`PrismSimple.active==='audio'`);await away();
  await hover('contrast');await delay(4750);
  await check('clip finishes within five seconds without repeating',!(await clip()).filter(a=>a.id==='contrast').some(a=>a.state==='running'));
  await e(`document.querySelector('[data-option=contrast]').dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))`);await delay(70);
  await check('continued interest does not loop a completed clip',!(await clip()).filter(a=>a.id==='contrast').some(a=>a.state==='running'));
  await away();await hover('contrast');await delay(80);
  await check('completed clip replays on the next hover',(await clip()).filter(a=>a.id==='contrast').every(a=>a.state==='running'&&a.time<500));await away();
  await e(`document.querySelector('[data-option=recoil]').dispatchEvent(new PointerEvent('pointerenter',{pointerType:'touch'}))`);
  await check('touch does not generate synthetic hover motion',!(await clip()).some(a=>a.state==='running'));
  await hover('audio');await e(`Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))`);await delay(80);
  await check('hidden document pauses all preview timelines',!(await clip()).some(a=>a.state==='running'));
  await e(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`);await away();
  await hover('rotate');await e(`dispatchEvent(new Event('blur'))`);await delay(80);
  await check('window blur releases pointer and focus playback',!(await clip()).some(a=>a.state==='running')&&await e('PrismSimple.active===null'));await away();
  await hover('recoil');await e(`document.querySelector('.scroll').scrollTop=0`);await delay(300);
  await check('offscreen clips pause',!(await clip()).some(a=>a.state==='running'));
  await go();await hover('radar');await e(`selectTab('faceit')`);await delay(100);
  await check('navigation pauses every clip',!(await clip()).some(a=>a.state==='running'));
  await go();await hover('contrast');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await delay(150);
  await check('reduced motion cancels clips and shows a still',(await clip()).length===0&&await e(`getComputedStyle(document.querySelector('[data-option=contrast] [data-clip=contrast]')).opacity==='.7'||getComputedStyle(document.querySelector('[data-option=contrast] [data-clip=contrast]')).opacity==='0.7'`));
  await e(`document.getElementById('simple-audio').focus({preventScroll:true})`);await check('reduced-motion focus remains still',(await clip()).length===0);
  await send('Emulation.setEmulatedMedia',{features:[]});await away();
  // All production palettes and responsive arrangements, mouse + focus explanations.
  const actualThemes=await e('THEMES.map(t=>t[0])');audits.push({name:'themes',themes:actualThemes});
  for(const theme of actualThemes)for(const width of [860,1100,1440]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});
    await e(`applyTheme('${theme}')`);await go();
    await check(`${theme}/${width}: requested palette remains active`,`(document.documentElement.dataset.theme||'violet')==='${theme}'`);
    await check(`${theme}/${width}: cards fit without horizontal overflow`,`document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1&&[...document.querySelectorAll('.simple-card')].every(c=>c.scrollWidth<=c.clientWidth+1)`);
    const material=await e(`(()=>{const b=document.querySelector('.simple-switch'),s=getComputedStyle(b),probe=document.createElement('i');probe.style.color='var(--accent)';document.body.append(probe);const accent=getComputedStyle(probe).color;probe.remove();return {blur:s.backdropFilter,color:getComputedStyle(b.querySelector('.prism-icon')).color,accent}})()`);
    audits.push({name:theme+'/'+width,material});
    await check(`${theme}/${width}: theme-colored drawn icons and glass`,material.blur.includes('blur')&&material.color===material.accent);
    for(const id of ids) {
      await e(`document.activeElement?.blur();document.getElementById('simple-${id}').focus()`);await delay(15);
      await check(`${theme}/${width}/${id}: keyboard tooltip`, `document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent===document.getElementById('simple-${id}').dataset.tooltip`);
    }
    await away();await hover('audio');await delay(350);
    await check(`${theme}/${width}: mouse tooltip explains icon`,`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent===document.getElementById('simple-audio').dataset.tooltip`);
    await away();
    if(width===1440)for(const id of ids) {
      await hover(id);await delay(280);
      await check(`${theme}/${id}: mouse tooltip uses the option explanation`,`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent===document.getElementById('simple-${id}').dataset.tooltip`);
      await away();
    }
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
  // Capture a fresh launch rather than the intentional failure-test history.
  await send('Page.reload');await delay(1000);
  await wait(`typeof PrismSimple!=='undefined'&&document.querySelectorAll('.simple-switch:not(:disabled)').length===5`);
  for(const [theme,palette] of [['dark','violet'],['day','daylight']]) {
    await e(`applyTheme('${palette}')`);await go();await away();
    await check(`${theme}: screenshot palette is correct`,`(document.documentElement.dataset.theme||'violet')==='${palette}'`);
    await check(`${theme}: all new cards are visible in the options capture`,`(()=>{const clip=document.querySelector('.scroll').getBoundingClientRect();return [...document.querySelectorAll('.simple-card')].every(c=>{const r=c.getBoundingClientRect();return r.top>=clip.top&&r.bottom<=clip.bottom})})()`);
    await shot(`step6-simple-options-${theme}.png`);
    for(const id of ids) {
      await hover(id);await seek(id,900);await shot(`step6-preview-${id}-before-${theme}.png`);
      await seek(id,4200);await shot(`step6-preview-${id}-after-${theme}.png`);await away();
    }
    await e(`document.getElementById('simple-recoil').focus({preventScroll:true})`);await seek('recoil',3300);await shot(`step6-simple-focus-tooltip-${theme}.png`);await away();
    configure({'/api/cfg/settings/apply':{status:400,reply:{ok:false,error:'Config is read only.'}}});await e(`document.getElementById('simple-audio').click()`);await settled();await shot(`step6-simple-save-error-${theme}.png`);configure({});await e('PrismSimple.refresh()');await settled();
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await shot(`step6-simple-reduced-motion-${theme}.png`);await send('Emulation.setEmulatedMedia',{features:[]});
    for(const [screen,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]) {
      await e(`selectTab('${tab}');document.querySelector('.scroll').scrollTop=0;document.activeElement?.blur();status.clear()`);await delay(500);await shot(`step6-${screen}-${theme}.png`);
      await check(`${screen}/${theme}: preserved and fitting`,`document.querySelectorAll('.tab-panel:not(.hidden)').length===1&&document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1`);
      await check(`${screen}/${theme}: capture retains palette`,`(document.documentElement.dataset.theme||'violet')==='${palette}'`);
    }
  }
  await go();await away();await idle('step6-simple-options');
  for(const [name,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2'],['gear','settings']]) {
    await e(`selectTab('${tab}')`);await e(`document.querySelector('.scroll').scrollTop=0`);
    // Finish a real data refresh before measuring a settled dashboard.
    if(tab==='faceit')await e('loadFaceit()');
    await idle('step6-'+name);
  }
  await check('idle leaves no running scene animations',!(await clip()).some(a=>a.state==='running'));
  await check('no production JavaScript errors',errors.length===0);
};
