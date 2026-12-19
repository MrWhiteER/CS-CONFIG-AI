/* Prism UI synthesis. No files, autoplay, polling, animation loop or audio worklet.
   Audio is optional feedback: it never participates in an action's success. */
(() => {
  'use strict';
  const defaults={ui_sounds:true,ui_sound_typing:true,ui_sound_launch:true,ui_sound_volume:40};
  let settings={...defaults},ctx=null,master=null,resuming=null,epoch=0,pendingLaunch=null;
  let lastClick=-Infinity,lastTick=-Infinity,lastPreview=-Infinity;
  const voices=new Set(),root=document.getElementById('prism-sounds');
  const control=id=>document.getElementById(id);
  const now=()=>performance.now();
  const audible=()=>settings.ui_sounds&&settings.ui_sound_volume>0;
  const gain=()=>audible()?Math.pow(settings.ui_sound_volume/100,1.6)*.48:0;
  const allowed=kind=>audible()&&(kind!=='tick'||settings.ui_sound_typing)&&(kind!=='launch'||settings.ui_sound_launch);
  function stopVoices(test=()=>true) {
    for(const voice of voices)if(test(voice)) {
      try { voice.osc.stop(); } catch(_) { /* already ended */ }
      voice.clean();
    }
  }
  function stop() { epoch++;pendingLaunch=null;stopVoices(); }
  function level() {
    if(!master||ctx.state==='closed')return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(gain(),ctx.currentTime,.004);
  }
  // Only trusted pointer/keyboard/input events may create or resume a context.
  // A failed or slow resume never queues a burst of old clicks.
  function unlock(event) {
    if(!event?.isTrusted||!audible()||document.hidden)return;
    try {
      if(!ctx||ctx.state==='closed') {
        const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
        ctx=new AC();master=ctx.createGain();master.gain.value=gain();master.connect(ctx.destination);
      }
      if(ctx.state!=='running'&&!resuming) {
        const attempt=Promise.resolve(ctx.resume()).catch(()=>{}).finally(()=>{if(resuming===attempt)resuming=null;});
        resuming=attempt;
      }
    } catch(_) { /* Unsupported audio must never break the interface. */ }
  }
  function tone(kind,tag,base,freq,{at=0,dur=.1,type='sine',amp=.1,to,cutoff=4500}={}) {
    if(voices.size>=28)return;
    const t=base+at,osc=ctx.createOscillator(),env=ctx.createGain(),filter=ctx.createBiquadFilter();
    const voice={osc,kind,tag,clean(){voices.delete(voice);for(const node of [osc,env,filter])try{node.disconnect();}catch(_){}}};
    voices.add(voice);osc.onended=voice.clean;
    try {
      osc.type=type;osc.frequency.setValueAtTime(freq,t);
      if(to)osc.frequency.exponentialRampToValueAtTime(to,t+dur);
      filter.type='lowpass';filter.frequency.value=cutoff;
      env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(amp,t+.003);
      env.gain.exponentialRampToValueAtTime(.0001,t+dur);
      osc.connect(filter);filter.connect(env);env.connect(master);
      osc.start(t);osc.stop(t+dur+.015);
    } catch(error) { try{osc.stop();}catch(_){}voice.clean();throw error; }
  }
  function synth(kind,at=0,tag=kind,start=ctx.currentTime) {
    if(!allowed(kind))return;
    const base=start+.004+at;
    const note=(freq,options)=>tone(kind,tag,base,freq,options);
    if(kind==='click') {
      note(1760,{dur:.035,type:'square',amp:.045,cutoff:4200,to:1100});
      note(880,{dur:.065,type:'sine',amp:.15,to:620});
    } else if(kind==='tick') {
      note(2300,{dur:.019,type:'triangle',amp:.045,to:1700,cutoff:3600});
    } else if(kind==='launch') {
      // An electric lift, low impact and open fifth. The tail ends in 0.9 s.
      note(110,{dur:.36,type:'sawtooth',amp:.12,to:660,cutoff:2200});
      note(82.4,{at:.1,dur:.38,type:'sine',amp:.23,to:55,cutoff:800});
      note(440,{at:.12,dur:.42,type:'triangle',amp:.17});
      note(660,{at:.18,dur:.46,type:'sine',amp:.16});
      note(880,{at:.25,dur:.5,type:'sine',amp:.13});
      note(1320,{at:.31,dur:.52,type:'triangle',amp:.055,cutoff:3000});
    }
  }
  function perform(action,maxAge=140) {
    if(!ctx||!audible()||document.hidden)return false;
    const at=now(),version=epoch;
    const run=()=>{
      if(version!==epoch||!audible()||document.hidden||ctx.state!=='running'||now()-at>maxAge)return false;
      try { action();return true; } catch(_) { stopVoices();return false; }
    };
    if(ctx.state==='running')return run();
    // No awaiting in an event or launch handler. Resume failure stays silent.
    if(resuming)resuming.then(run).catch(()=>{});
    return false;
  }
  function play(kind) {
    if(!allowed(kind))return false;
    const time=now();
    if(kind==='click') {if(time-lastClick<45)return false;lastClick=time;}
    if(kind==='tick') {if(time-lastTick<55)return false;lastTick=time;}
    return perform(()=>synth(kind));
  }
  function paint() {
    if(!root)return;
    root.dataset.enabled=String(settings.ui_sounds);
    for(const [id,key] of [['ui-sounds','ui_sounds'],['ui-sound-typing','ui_sound_typing'],['ui-sound-launch','ui_sound_launch']])control(id).checked=settings[key];
    for(const id of ['ui-sound-typing','ui-sound-launch','ui-sound-volume'])control(id).disabled=!settings.ui_sounds;
    const volume=control('ui-sound-volume');volume.value=settings.ui_sound_volume;volume.setAttribute('aria-valuetext',settings.ui_sound_volume+' percent');
    control('ui-sound-level').textContent=settings.ui_sound_volume+'%';
    control('ui-sound-preview').disabled=!audible();
    control('ui-sound-preview-note').textContent=!settings.ui_sounds?'Turn UI sounds on to preview.':!settings.ui_sound_volume?'Raise the volume to preview.':'Hear your current mix.';
  }
  function applyPrefs(ui={}) {
    const next={...defaults,...ui},number=Number(next.ui_sound_volume);
    settings={ui_sounds:next.ui_sounds!==false,ui_sound_typing:next.ui_sound_typing!==false,ui_sound_launch:next.ui_sound_launch!==false,ui_sound_volume:Number.isFinite(number)?Math.max(0,Math.min(100,Math.round(number))):40};
    epoch++; // Invalidate delayed audio when a preference changes.
    if(!audible())stop();
    if(!settings.ui_sound_launch){pendingLaunch=null;stopVoices(v=>v.kind==='launch');}
    if(!settings.ui_sound_typing)stopVoices(v=>v.kind==='tick');
    level();paint();
  }
  // Writes are serialized and carry the latest four choices. A slow old reply
  // cannot revert a newer choice or finish after its save. Failures are visible.
  let saveTimer=null,queued=null,saving=false;
  function saveState(state,text) {
    root.dataset.save=state;control('ui-sound-status').textContent=text;
    control('ui-sound-retry').hidden=state!=='error';
  }
  async function flush() {
    clearTimeout(saveTimer);saveTimer=null;
    if(saving||!queued)return;
    saving=true;const body=queued;queued=null;
    saveState('saving','Saving sounds…');
    try {
      await api('/api/prefs',body);
      if(!queued)saveState('saved','Sounds saved.');
    } catch(_) {
      if(!queued){queued=body;saveState('error','Could not save sounds. Your choices work for this session.');return;}
    } finally {saving=false;}
    if(queued)flush();
  }
  function changed(event) {
    const key={'ui-sounds':'ui_sounds','ui-sound-typing':'ui_sound_typing','ui-sound-launch':'ui_sound_launch','ui-sound-volume':'ui_sound_volume'}[event.target.id];
    if(!key)return;
    const value=key==='ui_sound_volume'?Number(event.target.value):event.target.checked;
    applyPrefs({...settings,[key]:value});
    if(typeof prefsNow==='object')Object.assign(prefsNow,settings);
    unlock(event);
    queued={...settings};clearTimeout(saveTimer);
    saveState('saving','Saving sounds…');
    if(event.type==='change')flush();else saveTimer=setTimeout(flush,250);
  }
  function preview(event) {
    if(!event.isTrusted||!audible()||now()-lastPreview<180)return;
    lastPreview=now();unlock(event);stopVoices(v=>v.tag==='preview');
    // One clock reading for all three: the audio clock can move on between calls.
    const played=perform(()=>{const start=ctx.currentTime;synth('click',0,'preview',start);synth('tick',.15,'preview',start);synth('launch',.28,'preview',start);},300);
    if(!played&&!resuming)control('ui-sound-preview-note').textContent='Sounds are not available in this browser.';
  }
  function beginLaunch() {
    pendingLaunch=allowed('launch')&&ctx?{at:now()}:null;return pendingLaunch;
  }
  function cancelLaunch(token) {if(!token||pendingLaunch===token)pendingLaunch=null;}
  function launchAccepted(token) {
    if(!token||pendingLaunch!==token)return;
    pendingLaunch=null;
    if(now()-token.at<30000)play('launch');
  }
  document.addEventListener('pointerdown',unlock,{capture:true,passive:true});
  document.addEventListener('keydown',unlock,{capture:true,passive:true});
  document.addEventListener('click',event=>{
    if(!event.isTrusted)return;
    unlock(event);
    const button=event.target instanceof Element?event.target.closest('button,a[href],summary,[role="button"]'):null;
    if(!button||button.matches(':disabled,[aria-disabled="true"]')||button.closest('[inert]')||button.id==='ui-sound-preview')return;
    if(button.matches('#play-stop,#play-close'))cancelLaunch();
    play('click');
  },true);
  document.addEventListener('input',event=>{
    const el=event.target;
    if(!event.isTrusted||event.isComposing||!el.matches('input,textarea,[contenteditable="true"]')||el.matches('input[type="password"],:disabled,[readonly]'))return;
    if(!/^(insertText|insertCompositionText|deleteContentBackward|deleteContentForward|insertLineBreak|insertParagraph)$/.test(event.inputType||''))return;
    unlock(event);play('tick');
  },true);
  document.addEventListener('change',event=>{
    if(!event.isTrusted||!event.target.matches('input[type="checkbox"],input[type="radio"],select')||event.target.disabled)return;
    unlock(event);play('click');
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',stop);
  if(root) {
    // Checkbox changes save once; slider input gives immediate level feedback.
    root.addEventListener('input',event=>{if(event.target.id==='ui-sound-volume')changed(event);});
    root.addEventListener('change',changed);
    control('ui-sound-preview').addEventListener('click',preview);
    control('ui-sound-retry').addEventListener('click',()=>{queued={...settings};flush();});
  }
  window.PrismSounds=Object.freeze({applyPrefs,beginLaunch,launchAccepted,cancelLaunch,stop});
  applyPrefs(typeof prefsNow==='object'?prefsNow:{});
})();
