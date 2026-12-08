/* Neon overlay sounds, made live with Web Audio: no sound files ship.
   Every sound is short and quiet; the game keeps playing underneath.
   window.overlaySounds.play('open'|'close'|'click'|'toggle'|'loaded'|'error'),
   .loading(true|false) for a soft pulse while waiting, .ambient(true|false),
   .configure({enabled, volume 0-100, ambient}). */
(() => {
 'use strict';
 let ctx=null,master=null,settings={enabled:true,volume:40,ambient:true},pad=null,pulse=null,pending=0,last=0;
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function audio(){
  if(!settings.enabled)return null;
  if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;ctx=new AC();master=ctx.createGain();master.connect(ctx.destination);}
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  master.gain.value=Math.pow(settings.volume/100,1.6)*.5;
  return ctx;
 }
 function tone(freq,{at=0,dur=.12,type='sine',gain=.3,to=null,attack=.006,filter=null}={}){
  const c=audio();if(!c)return;const t=c.currentTime+at;
  const osc=c.createOscillator(),env=c.createGain();osc.type=type;osc.frequency.setValueAtTime(freq,t);
  if(to)osc.frequency.exponentialRampToValueAtTime(to,t+dur);
  env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(gain,t+attack);env.gain.exponentialRampToValueAtTime(.0001,t+dur);
  let node=osc;if(filter){const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=filter;osc.connect(f);node=f;}
  node.connect(env);env.connect(master);osc.start(t);osc.stop(t+dur+.02);
 }
 const sounds={
  // Boot: a bright rising sweep with a two-note neon chord on top.
  open(){tone(180,{dur:.32,type:'sawtooth',to:720,gain:.12,filter:2400});tone(660,{at:.1,dur:.28,type:'triangle',gain:.18});tone(990,{at:.16,dur:.34,type:'sine',gain:.14});},
  // Leaving: the same colours falling away, shorter.
  close(){tone(720,{dur:.22,type:'sawtooth',to:160,gain:.1,filter:2000});tone(495,{at:.04,dur:.18,type:'triangle',gain:.12});},
  click(){tone(1800,{dur:.035,type:'square',gain:.05,filter:5000});tone(900,{dur:.05,type:'sine',gain:.1});},
  toggle(){tone(1200,{dur:.05,type:'triangle',gain:.12});tone(1600,{at:.05,dur:.06,type:'triangle',gain:.1});},
  loaded(){tone(1320,{dur:.08,type:'sine',gain:.1});tone(1980,{at:.06,dur:.1,type:'sine',gain:.08});},
  error(){tone(220,{dur:.18,type:'square',gain:.06,filter:900});tone(196,{at:.12,dur:.2,type:'square',gain:.06,filter:900});}
 };
 function play(name){
  const now=performance.now();if(name==='click'&&now-last<40)return;last=now;
  try{sounds[name]?.();}catch(_){}
 }
 function loading(on){
  pending=Math.max(0,pending+(on?1:-1));
  if(pending&&!pulse){pulse=setTimeout(function beat(){if(!pending){pulse=null;return;}tone(880,{dur:.09,type:'sine',gain:.05});pulse=setTimeout(beat,520);},350);}
  if(!pending&&pulse){clearTimeout(pulse);pulse=null;}
 }
 function ambient(on){
  if(pad){const {nodes,env}=pad;pad=null;try{env.gain.setTargetAtTime(0,ctx.currentTime,.25);setTimeout(()=>nodes.forEach(n=>n.stop()),900);}catch(_){}}
  if(!on||!settings.ambient||reduced())return;
  const c=audio();if(!c)return;
  // Very low pad: two detuned tones through a slowly breathing filter.
  const env=c.createGain(),filter=c.createBiquadFilter(),lfo=c.createOscillator(),depth=c.createGain();
  filter.type='lowpass';filter.frequency.value=420;lfo.frequency.value=.08;depth.gain.value=160;lfo.connect(depth);depth.connect(filter.frequency);
  const a=c.createOscillator(),b=c.createOscillator();a.type='sawtooth';b.type='sawtooth';a.frequency.value=55;b.frequency.value=82.6;
  a.connect(filter);b.connect(filter);filter.connect(env);env.connect(master);
  env.gain.setValueAtTime(0,c.currentTime);env.gain.linearRampToValueAtTime(.035,c.currentTime+1.2);
  [a,b,lfo].forEach(n=>n.start());pad={nodes:[a,b,lfo],env};
 }
 function configure(value){
  settings={...settings,...value};
  if(!settings.enabled){loading(false);pending=0;ambient(false);}
  else if(master)master.gain.value=Math.pow(settings.volume/100,1.6)*.5;
 }
 function stop(){pending=0;if(pulse){clearTimeout(pulse);pulse=null;}ambient(false);}
 // Every button press clicks; links and toggles get their own sound.
 document.addEventListener('click',event=>{const control=event.target.closest('button,a,summary');if(control&&!control.disabled)play(control.matches('[data-launch],[aria-pressed]')?'toggle':'click');},true);
 document.addEventListener('change',event=>{if(event.target.matches('input[type=checkbox],select'))play('toggle');},true);
 window.overlaySounds={play,loading,ambient,configure,stop};
})();
