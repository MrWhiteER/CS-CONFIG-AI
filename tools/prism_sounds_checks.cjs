/* Native Chrome Web Audio observation and trusted CDP gestures. No live APIs. */
'use strict';
async function run({evaluate:e,check,shot,idle,send,delay,calls,errors,audits,configure,saved}) {
  const count=()=>e('__soundProbe.starts.length');
  const launches=()=>e('__soundProbe.starts.filter(s=>s.freq===110).length');
  const ticks=()=>e('__soundProbe.starts.filter(s=>s.freq===2300).length');
  const gear=async()=>{await e(`selectTab('settings');document.querySelector('.scroll').scrollTop=0;document.activeElement?.blur()`);await delay(200);};
  async function click(selector) {
    const point=await e(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
    await delay(100);
  }
  const set=async(values)=>{await e(`PrismSounds.applyPrefs(${JSON.stringify(values)})`);await delay(80);};
  const volume=async(value)=>e(`(()=>{const v=document.querySelector('#ui-sound-volume');v.value=${value};v.dispatchEvent(new Event('input',{bubbles:true}));v.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  const reload=async()=>{await send('Page.reload',{});for(let n=0;n<250;n++){await delay(40);if(await e(`typeof startup!=='undefined'&&startup.finished&&typeof PrismSounds!=='undefined'`))break;}await e('status.clear()');await gear();};
  await check('boot: no audio context, nodes, resume or autoplay',`__soundProbe.contexts.length===0&&__soundProbe.starts.length===0`);
  await gear();
  await check('gear: master, two independent switches, native 0-100 volume and preview',`document.querySelector('#prism-sounds').offsetHeight>0&&['ui-sounds','ui-sound-typing','ui-sound-launch'].every(id=>document.getElementById(id).matches('input[role=switch]:checked'))&&document.querySelector('#ui-sound-volume').min==='0'&&document.querySelector('#ui-sound-volume').max==='100'`);
  await e(`document.querySelector('#ui-sound-preview').click();document.querySelector('#ui-sound-volume').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))`);
  await check('synthetic/programmatic actions cannot unlock or play audio',`__soundProbe.contexts.length===0&&__soundProbe.starts.length===0`);
  await click('#ui-sound-preview');await delay(70);
  await check('trusted preview: creates exactly one native running context',`__soundProbe.contexts.length===1&&__soundProbe.contexts[0].ctx.state==='running'`);
  await check('preview: one click, tiny tick and one six-voice launch',await count()===9);
  await check('preview: exact short scheduled sounds, no timers between notes',`(()=>{const s=__soundProbe.starts;return s[0].freq===1760&&s[1].freq===880&&s[2].freq===2300&&s[3].freq===110&&Math.abs(s[2].at-s[0].at-.15)<.001&&Math.abs(s[3].at-s[0].at-.28)<.001&&Math.max(...s.map(x=>x.stopAt-s[0].at))<1.15})()`);
  await delay(1250);
  await check('one-shot voices end and disconnect naturally',`__soundProbe.starts.every(s=>s.ended&&s.disconnected)`);
  const repeat=await count();await click('#ui-sound-preview');await delay(100);await click('#ui-sound-preview');await delay(1250);
  await check('repeated preview replaces its old scheduled tail',`__soundProbe.starts.slice(${repeat}).every(s=>s.ended&&s.disconnected)&&__soundProbe.contexts.length===1`);
  // The audio clock may advance between any two reads (it did on a CI runner).
  // Make every read advance it, then the notes must still keep their exact spacing.
  const ticking=await count();
  await e(`(()=>{const ctx=__soundProbe.contexts[0].ctx;let at=ctx.currentTime;Object.defineProperty(ctx,'currentTime',{configurable:true,get:()=>at+=.005})})()`);
  await click('#ui-sound-preview');
  await check('preview keeps its spacing while the audio clock advances',`(()=>{const s=__soundProbe.starts.slice(${ticking});return s.length===9&&Math.abs(s[2].at-s[0].at-.15)<.001&&Math.abs(s[3].at-s[0].at-.28)<.001})()`);
  await e(`delete __soundProbe.contexts[0].ctx.currentTime`);await delay(1250);
  // Text input uses real trusted input, including deletion. Pasted/programmatic
  // changes, sliders, password fields and composition never become typewriter noise.
  await e(`setSettingsSub('config');document.querySelector('#config-advanced').open=true`);await click('#cfg-folder');
  let before=await ticks();await send('Input.insertText',{text:'x'});await delay(80);
  await check('trusted typing emits one 19 ms tick',await ticks()===before+1);
  before=await ticks();
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});await delay(80);
  await check('native Backspace also ticks',await ticks()===before+1);
  before=await ticks();for(let i=0;i<12;i++)await send('Input.insertText',{text:'a'});
  await check('typing burst is throttled to at most one tick per 55 ms',await ticks()-before<=3);
  before=await ticks();await e(`document.querySelector('#cfg-folder').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))`);
  await check('scripted input stays silent',await ticks()===before);
  await e(`(()=>{const p=document.createElement('input');p.id='sound-password-test';p.type='password';document.querySelector('[data-panel=settings]').prepend(p);p.focus()})()`);await send('Input.insertText',{text:'private'});await delay(80);
  await check('password input stays silent',await ticks()===before);await e(`document.querySelector('#sound-password-test').remove()`);
  await gear();await click('#ui-sound-typing');before=await ticks();
  await e(`setSettingsSub('config')`);await click('#cfg-folder');await send('Input.insertText',{text:'x'});await delay(80);
  await check('typing preference silences ticks without silencing buttons',await ticks()===before&&await e('__soundProbe.starts.at(-1).freq!==2300'));
  await gear();await click('#ui-sound-typing');
  // Native checkbox/label/keyboard clicks must each produce one click, not two.
  before=await count();await click('#ui-sound-launch');
  await check('switch click uses one two-tone cue',await count()===before+2);
  before=await launches();await click('#ui-sound-preview');await delay(1000);
  await check('preview respects disabled launch sound',await launches()===before);
  await click('#ui-sound-launch');
  await e(`document.querySelector('#ui-sound-typing').focus()`);before=await count();
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});await delay(100);
  await check('keyboard switch toggles natively and sounds once',await count()===before+2&&await e('!document.querySelector("#ui-sound-typing").checked'));
  await check('keyboard switch feedback is immediate without visual travel',`getComputedStyle(document.querySelector('#ui-sound-typing'),'::after').transitionDuration==='0s'`);
  await click('#ui-sound-typing');
  before=await ticks();await e(`document.querySelector('#ui-sound-volume').focus()`);
  for(const key of ['Home','End','ArrowLeft']) {await send('Input.dispatchKeyEvent',{type:'keyDown',key});await send('Input.dispatchKeyEvent',{type:'keyUp',key});}
  await delay(100);
  await check('native slider keys change volume without typing ticks',await ticks()===before&&await e(`document.querySelector('#ui-sound-volume').value==='99'&&document.querySelector('#ui-sound-level').textContent==='99%'`));
  await volume(73);await delay(300);
  await check('volume immediately sets gain and accessible percentage',`document.querySelector('#ui-sound-level').textContent==='73%'&&document.querySelector('#ui-sound-volume').getAttribute('aria-valuetext')==='73 percent'&&Math.abs(__soundProbe.contexts[0].gainTarget-Math.pow(.73,1.6)*.48)<.00001`);
  await check('all four preferences are saved through existing POST endpoint',saved().ui_sounds===true&&saved().ui_sound_typing===true&&saved().ui_sound_launch===true&&saved().ui_sound_volume===73&&calls.some(c=>c.route==='/api/prefs'&&Object.keys(c.body).filter(k=>k.startsWith('ui_sound')).length===4));
  await volume(0);await delay(100);before=await count();
  await check('zero volume disables preview and keeps precise zero',`document.querySelector('#ui-sound-preview').disabled&&document.querySelector('#ui-sound-level').textContent==='0%'`);
  await click('[data-ui-mode=advanced]');await check('zero volume also silences ordinary actions',await count()===before);await gear();await volume(40);await delay(250);
  // Turning off cuts scheduled preview voices, not just the next sound.
  await click('#ui-sound-preview');await click('#ui-sounds');await delay(120);before=await count();
  await check('master off cancels all active and scheduled voices',`__soundProbe.starts.every(s=>s.ended)&&document.querySelector('#ui-sound-preview').disabled&&['typing','launch','volume'].every(n=>document.querySelector('#ui-sound-'+n).disabled)`);
  await click('[data-ui-mode=simple]');await check('master off: buttons are silent',await count()===before);
  await e(`document.querySelector('#ui-sound-preview').click()`);await check('master off: scripted preview stays silent',await count()===before);
  await click('#ui-sounds');await delay(200);
  await check('master on preserves individual choices and level',saved().ui_sounds&&saved().ui_sound_typing&&saved().ui_sound_launch&&saved().ui_sound_volume===40);
  // Failed and overlapping persistence: immediate local feedback with honest retry.
  configure({'/api/prefs':{status:503,reply:{ok:false,error:'fixture unavailable'}}});await volume(61);await delay(150);
  await check('failed save is explicit and retryable',`document.querySelector('#prism-sounds').dataset.save==='error'&&!document.querySelector('#ui-sound-retry').hidden&&document.querySelector('#ui-sound-level').textContent==='61%'`);
  configure({});await click('#ui-sound-retry');await delay(200);
  await check('retry saves the current choices and clears failure',saved().ui_sound_volume===61&&await e(`document.querySelector('#prism-sounds').dataset.save==='saved'&&document.querySelector('#ui-sound-retry').hidden&&!document.querySelector('#ui-sound-retry').getClientRects().length`));
  configure({'/api/prefs':{delay:350}});const saves=calls.length;await volume(12);await delay(40);await volume(84);await volume(27);await delay(900);configure({});
  await check('slow writes are serialized and coalesce to newest value',calls.slice(saves).filter(c=>c.route==='/api/prefs'&&'ui_sound_volume'in c.body).length===2&&saved().ui_sound_volume===27);
  await reload();await check('reload restores all saved choices without creating audio',`document.querySelector('#ui-sound-volume').value==='27'&&document.querySelector('#ui-sounds').checked&&__soundProbe.contexts.length===0`);
  await click('#ui-sound-preview');await delay(1200);
  // Real Play handler, synthetic server: no game or live setting is ever touched.
  await e(`selectTab('launcher');document.querySelector('.scroll').scrollTop=0`);await delay(200);
  before=await launches();const requests=calls.filter(c=>c.route==='/api/play').length;
  configure({'/api/play':{delay:250}});await click('#play');
  await check('Play pending has no early launch chord',await launches()===before);
  await delay(400);
  await check('Play accepted: exactly one launch chord and one real handler POST',await launches()===before+1&&calls.filter(c=>c.route==='/api/play').length===requests+1);
  await e(`pollLaunch();pollLaunch();renderLaunch({active:false,phase:'idle',lines:[]})`);await delay(100);
  await check('status polling and render do not replay launch sound',await launches()===before+1);
  configure({'/api/play':{status:409,reply:{ok:false,error:'already running'}}});await e(`document.querySelector('#play').disabled=false`);before=await launches();await click('#play');await delay(120);
  await check('refused Play has no launch chord and remains usable',await launches()===before&&await e(`!document.querySelector('#play').disabled`));
  configure({'/api/play':{disconnect:true}});await click('#play');await delay(120);
  await check('failed launch network request also stays silent',await launches()===before);
  configure({});await set({ui_sound_launch:false});const mutedRequests=calls.filter(c=>c.route==='/api/play').length;await click('#play');await delay(150);
  await check('Play still launches when its sound is disabled',await launches()===before&&calls.filter(c=>c.route==='/api/play').length===mutedRequests+1);
  // Preference off during the request cancels its token even if reenabled later.
  await set({});configure({'/api/play':{delay:350}});await e(`document.querySelector('#play').disabled=false`);await click('#play');await set({ui_sound_launch:false});await set({});await delay(400);
  await check('turning launch sound off cancels the pending accepted cue',await launches()===before);configure({});
  await e(`PrismSounds.stop();document.querySelector('#play').disabled=false`);await delay(100);
  await check('stop leaves no active voices or queued launch',`__soundProbe.starts.every(s=>s.ended)`);
  // Themes, fit, glass and short icon explanations on both pointer and focus.
  const themes=await e('THEMES.map(t=>t[0])');await check('all ten actual theme tokens are exercised',themes.length===10);
  for(const theme of themes)for(const width of [760,1100,1440]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:2,mobile:false});await e(`applyTheme('${theme}')`);await gear();
    await check(theme+'/'+width+': Sounds fits the frame',`document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1&&document.querySelector('#prism-sounds').scrollWidth<=document.querySelector('#prism-sounds').clientWidth+1`);
    await check(theme+'/'+width+': panel, switches and preview use themed glass',`['#prism-sounds','#ui-sounds','#ui-sound-preview'].every(s=>getComputedStyle(document.querySelector(s)).backdropFilter.includes('blur'))&&getComputedStyle(document.querySelector('#ui-sounds-title svg')).stroke===getComputedStyle(document.querySelector('#ui-sounds-title .prism-icon')).color`);
    await e(`document.querySelector('#ui-sounds-title .prism-icon').focus({preventScroll:true})`);await delay(20);
    await check(theme+'/'+width+': sound icon focus explains its meaning',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Short sounds for your actions in the app.'&&getComputedStyle(document.querySelector('#prism-tooltip')).backdropFilter.includes('blur')`);
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
  for(const theme of ['dark','day']) {
    await e(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);await gear();await set({});await e(`document.activeElement?.blur();status.clear()`);
    await shot(`step4-gear-${theme}.png`);await e(`document.querySelector('#prism-sounds').scrollIntoView({block:'start'})`);await shot(`step4-sounds-${theme}.png`);
    await e(`document.querySelector('#ui-sound-preview').focus({preventScroll:true})`);await delay(30);
    await check(theme+': Preview icon focus explains the enabled mix',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Preview your enabled click, typing and launch sounds.'`);await shot(`step4-sounds-focus-${theme}.png`);
    await e(`document.activeElement.blur()`);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await delay(700);
    const point=await e(`(()=>{const r=document.querySelector('#ui-sounds-title svg').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await delay(70);
    await check(theme+': icon hover has a short delay',`!document.querySelector('#prism-tooltip').matches(':popover-open')`);await delay(220);
    await check(theme+': icon hover has plain words and theme glass',`document.querySelector('#prism-tooltip').matches(':popover-open')&&document.querySelector('#prism-tooltip').textContent==='Short sounds for your actions in the app.'`);await shot(`step4-sounds-tooltip-${theme}.png`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await set({ui_sounds:false});await shot(`step4-sounds-off-${theme}.png`);
    await set({ui_sound_volume:0});await shot(`step4-sounds-muted-${theme}.png`);await set({});
    configure({'/api/prefs':{status:503,reply:{ok:false,error:'fixture unavailable'}}});await volume(40);await delay(100);await shot(`step4-sounds-save-error-${theme}.png`);configure({});await click('#ui-sound-retry');
    for(const [screen,tab] of [['play','launcher'],['stats','faceit'],['advanced','cs2']]) {
      await e(`selectTab('${tab}');document.querySelector('.scroll').scrollTop=0;status.clear()`);if(screen==='play')await e(`PrismShell.applyPrefs({ui_mode:'simple'})`);await delay(350);
      await check(screen+'/'+theme+': existing screen loads alone',`activeTab==='${tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1`);await shot(`step4-${screen}-${theme}.png`);
    }
    await e(`selectTab('gpu');document.querySelector('[data-settings-sub=nvidia]').click()`);await delay(150);
    await check('NVIDIA/'+theme+': gear-only Sounds section stays off graphics route',`document.querySelector('.app').dataset.graphicsNvidia==='true'&&!document.querySelector('#prism-sounds').offsetHeight`);await shot(`step4-nvidia-${theme}.png`);
    for(const [screen,tab] of [['inventory','inventory'],['skins','skins'],['graphics','gpu'],['controls','keyboard'],['scripts','scripts'],['builder','builder'],['files','files'],['fixit','fix']]) {
      await e(`selectTab('${tab}');document.querySelector('.scroll').scrollTop=0;status.clear()`);await delay(150);
      await check(screen+'/'+theme+': existing screen remains available',`activeTab==='${tab}'&&document.querySelectorAll('.tab-panel:not(.hidden)').length===1`);await shot(`step4-${screen}-${theme}.png`);
    }
    await gear();const subs=await e(`[...document.querySelectorAll('#settings-subtabs [data-sub]')].map(b=>b.dataset.sub)`);
    for(const sub of subs) {
      await e(`setSettingsSub('${sub}');document.querySelector('[data-panel=settings] .settings-box>.segwrap').scrollIntoView({block:'start'})`);await delay(150);
      await check('gear/'+sub+'/'+theme+': original section stays available',`document.querySelector('[data-panel=settings] .subpane:not(.hidden)').dataset.sub==='${sub}'`);await shot(`step4-gear-${sub}-${theme}.png`);
    }
  }
  await gear();await delay(400);await idle('step4-gear');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await click('#ui-sound-preview');await delay(1250);
  await check('reduced motion keeps sound controls functional without an idle visual loop',`!document.querySelector('#prism-sounds').getAnimations({subtree:true}).length`);
  await send('Emulation.setEmulatedMedia',{features:[]});
  await e(`selectTab('launcher');document.querySelector('.scroll').scrollTop=0`);await idle('step4-play');await e(`selectTab('cs2')`);await idle('step4-advanced');await e(`selectTab('faceit')`);await delay(1600);await idle('step4-stats');
  audits.push({name:'native Web Audio',detail:await e(`({contexts:__soundProbe.contexts.length,starts:__soundProbe.starts.map(({freq,type,at,stopAt,ended,disconnected})=>({freq,type,at,stopAt,ended,disconnected}))})`)});
  // Missing/blocked audio must never prevent settings, navigation or saves.
  const unsupported=await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.AudioContext=undefined;window.webkitAudioContext=undefined;`});await reload();await click('#ui-sound-preview');
  await check('missing Web Audio degrades visibly and leaves UI working',`document.querySelector('#ui-sound-preview-note').textContent==='Sounds are not available in this browser.'&&document.querySelector('#ui-sounds').checked`);
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:unsupported.identifier});
  const broken=await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.AudioContext=class{constructor(){throw Error('audio device unavailable')}}`});await reload();await click('#ui-sound-preview');await click('#ui-sounds');await delay(100);
  await check('AudioContext construction failure never breaks preferences',saved().ui_sounds===false&&await e(`document.querySelector('#ui-sound-preview').disabled`));
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:broken.identifier});
  for(const c of await require('./prism_sounds_unit.cjs')())await check('engine: '+c.name,c.ok);
  await check('no production browser errors',errors.length===0);
}
run.bootstrap=`(() => {
  const Native=window.AudioContext||window.webkitAudioContext;
  const probe=window.__soundProbe={contexts:[],starts:[]};
  if(!Native)return;
  window.AudioContext=new Proxy(Native,{construct(Target,args){
    const ctx=Reflect.construct(Target,args),info={ctx};probe.contexts.push(info);
    const createGain=ctx.createGain.bind(ctx);ctx.createGain=()=>{const g=createGain();if(!info.master){info.master=g;const target=g.gain.setTargetAtTime.bind(g.gain);g.gain.setTargetAtTime=(value,at,tau)=>{info.gainTarget=value;return target(value,at,tau);};}return g;};
    const createOsc=ctx.createOscillator.bind(ctx);ctx.createOscillator=()=>{
      const osc=createOsc(),start=osc.start.bind(osc),stop=osc.stop.bind(osc),disconnect=osc.disconnect.bind(osc),setFrequency=osc.frequency.setValueAtTime.bind(osc.frequency);let sample,frequency;
      osc.frequency.setValueAtTime=(value,at)=>{frequency=value;return setFrequency(value,at);};
      osc.start=at=>{sample={freq:frequency??osc.frequency.value,type:osc.type,at,ended:false,disconnected:false};probe.starts.push(sample);return start(at);};
      osc.stop=at=>{if(sample)sample.stopAt=at??ctx.currentTime;return stop(at);};
      osc.disconnect=(...args)=>{if(sample)sample.disconnected=true;return disconnect(...args);};
      osc.addEventListener('ended',()=>{if(sample)sample.ended=true;});return osc;
    };return ctx;
  }});
})();`;
module.exports=run;
