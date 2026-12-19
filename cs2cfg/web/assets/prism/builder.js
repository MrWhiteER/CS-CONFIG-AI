/* Original vector character: Sera, a Prism field courier. Hand-drawn geometry,
   hierarchical shoulders/elbows/wrists and hips/knees/ankles. No game assets.
   Local illustration only: never emits input, saves, or interprets user code. */
(() => {
  'use strict';
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const ease='cubic-bezier(0.23, 1, 0.32, 1)';
  const host=document.createElement('section');
  host.className='sb-preview';host.id='sb-character-preview';host.setAttribute('aria-labelledby','sb-preview-title');
  const icon=(path)=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  // Paint is static. Palettes follow the same theme tokens as the surrounding glass.
  host.innerHTML=`<div class="sb-preview-head"><h3 id="sb-preview-title">See your bind</h3><span>Motion study / 01</span></div>
    <div class="sb-preview-stage"><div class="sb-preview-legend">PRISM FIELD COURIER<b>Sera / training room</b></div>
    <svg class="sb-builder-scene" viewBox="0 0 420 320" role="img" aria-labelledby="rig-title rig-description">
    <title id="rig-title">Sera demonstrates your selected actions</title><desc id="rig-description">An original illustrated courier in a fitted technical jacket, utility trousers and boots, on a glass training platform.</desc>
    <defs>
      <linearGradient id="rig-jacket" x1="0" y1="0" x2="1" y2=".8"><stop stop-color="var(--accent)"/><stop offset="1" stop-color="var(--panel-2)"/></linearGradient>
      <linearGradient id="rig-cloth" x1="0" y1="0" x2="1" y2="1"><stop stop-color="var(--muted)"/><stop offset="1" stop-color="var(--panel-2)"/></linearGradient>
      <linearGradient id="rig-skin" x1="0" y1="0" x2="1" y2=".8"><stop stop-color="#e4b79c"/><stop offset="1" stop-color="#aa725f"/></linearGradient>
      <linearGradient id="rig-sole"><stop stop-color="var(--ink)"/><stop offset="1" stop-color="var(--muted)"/></linearGradient>
      <linearGradient id="rig-platform" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".14"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".02"/></linearGradient>
    </defs>
    <path d="M28 270l164-34 198 36-170 36z" fill="url(#rig-platform)" stroke="currentColor" stroke-opacity=".23"/>
    <path d="M28 270v7l192 37 170-35v-7M220 308v6M57 270l163 30 139-28M120 257l194 36M83 281l164-34" fill="none" stroke="currentColor" stroke-opacity=".12"/>
    <ellipse cx="202" cy="282" rx="57" ry="9" fill="var(--ink)" opacity=".09"/>
    <g transform="translate(197 0)"><g data-fx="travel"><g data-fx="jump"><g data-bone="body">
      <g data-bone="hipFar"><g data-fx="strideFar"><path d="M-12-8Q-18 14-12 51L-9 62 9 60 12 8 9-8z" fill="url(#rig-cloth)" class="rig-ink"/><path d="M-8 3l1 44M-10 39l19 2" class="rig-seam"/>
        <g data-bone="kneeFar"><path d="M-10-4L-12 14-6 51 10 52 12 3z" fill="url(#rig-cloth)" class="rig-ink"/><path d="M-8 6l17 1-2 13-14-1z" fill="var(--panel-2)" opacity=".8"/>
          <g data-bone="bootFar"><path d="M-9-8L9-7 12 2 26 8Q31 11 27 16H-11L-12 6z" fill="url(#rig-sole)" class="rig-ink"/><path d="M-10 13h38M-4-3l12 2M-4 1l13 2" stroke="var(--panel-2)" fill="none" stroke-width="2"/></g>
        </g></g></g>
      <g data-bone="hipNear"><g data-fx="strideNear"><path d="M-13-9Q-17 7-12 33L-10 61 10 61 15 9 11-9z" fill="url(#rig-cloth)" class="rig-ink"/><path d="M-9 9l-1 20 15 2 3-21z" fill="var(--panel-2)" opacity=".72"/><path d="M-5 4l7 1M-7 38l15 1" class="rig-seam"/>
        <g data-bone="kneeNear"><path d="M-10-4L-12 13-7 52 10 52 12 2z" fill="url(#rig-cloth)" class="rig-ink"/><path d="M-10 5l19 1-2 14H-8z" fill="var(--panel-2)"/><path d="M-5 26l2 17" class="rig-seam"/>
          <g data-bone="bootNear"><path d="M-9-8L9-7 12 2 28 8Q32 12 28 16H-11L-13 6z" fill="url(#rig-sole)" class="rig-ink"/><path d="M-11 13h40M-4-3l12 2M-4 1l13 2" stroke="var(--panel-2)" fill="none" stroke-width="2"/><path d="M-8-4v12" stroke="currentColor" stroke-width="2"/></g>
        </g></g></g>
      <path d="M-24-9Q0-17 22-7L19 13 3 17-7 12-22 13z" fill="var(--panel-2)" class="rig-ink"/>
      <g data-fx="recoil"><g data-bone="torso">
        <g data-bone="armFar"><path d="M-9-6Q-15 10-9 34L-5 40 9 36 10 3z" fill="url(#rig-jacket)" class="rig-ink"/><g data-bone="elbowFar"><path d="M-8-4L-9 15-5 32 6 34 10 5z" fill="url(#rig-cloth)" class="rig-ink"/><path d="M-5 27L-6 36 1 42 9 37 7 28z" fill="url(#rig-skin)" class="rig-ink"/></g></g>
        <path d="M-12-83L10-84 25-70 27-39 18-6Q-4 4-26-7L-28-43-26-69z" fill="url(#rig-jacket)" class="rig-ink"/>
        <path d="M-10-77L-4-64 1-9M-24-32L-7-29M7-28l13-3M-22-13l40 2" class="rig-seam"/>
        <path d="M-21-56l14 3-1 16-13-3zM7-54l13-3 1 17-13 3z" fill="var(--panel-2)" opacity=".8"/>
        <path d="M-19-53l9 2M9-51l9-2" stroke="currentColor" stroke-width="2"/>
        <path d="M-17-77l9 10 9-2 10-11M-23-7l41 1" fill="none" stroke="var(--ink)" stroke-width="4" stroke-opacity=".7"/>
        <path d="M-2-72v58" stroke="var(--ink)" stroke-opacity=".5"/><path d="M-7-44h8v5h-8z" fill="var(--accent)"/>
        <g data-bone="head"><path d="M-8-15L-9 0 3 7 12-1 10-17z" fill="url(#rig-skin)" class="rig-ink"/>
          <path d="M-15-35Q-10-53 8-48L19-39 19-27 25-19 19-16 17-6 7 0-7-5-15-19z" fill="url(#rig-skin)" class="rig-ink"/>
          <path d="M-15-14Q-25-27-17-44L-6-51Q9-58 23-42L19-33 10-36 2-27-7-24-9-10z" fill="#303542" stroke="#252b36" stroke-width="1.2"/>
          <path d="M-16-36Q1-49 17-40M-18-29l12-6" fill="none" stroke="#6a6b77" stroke-width="2"/>
          <path d="M-12-22Q-18-30-20-22T-13-12" fill="url(#rig-skin)" stroke="#875e50"/>
          <path d="M10-26l8-1M17-23h2M12-11l6-1" stroke="#493c3a" stroke-width="1.6" stroke-linecap="round"/>
          <path d="M-14-22l5 1v8h-5z" fill="var(--accent)" stroke="var(--ink)" stroke-width="1"/><path d="M-12-13l12 5h5" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
        </g>
        <g data-bone="armNear"><path d="M-10-5Q-15 6-10 24L-8 37 8 39 12 20 10 2z" fill="url(#rig-jacket)" class="rig-ink"/><path d="M-10 2l19 3-1 10-17-3z" fill="var(--panel-2)" opacity=".8"/><path d="M-5 5h9" stroke="currentColor" stroke-width="2"/>
          <g data-bone="elbowNear"><path d="M-8-4L-10 10-6 30 7 32 11 6z" fill="url(#rig-cloth)" class="rig-ink"/><path d="M-9 17l17 2-1 7-14-2z" fill="var(--panel-2)"/>
            <g data-bone="wrist"><g data-bone="tool">
              <g data-equipment="rifle"><path d="M-6-9H17L22-15H36L40-9H63V-3H37L28 2 22 17 11 14 14 1H2L-9 10-16 8-13-4z" fill="var(--panel-2)" class="rig-ink"/><path d="M27 1l-5 13h9l5-14M3-6h49M24-13h10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M43-8v7M48-8v7M53-8v7" class="rig-seam"/>
                <g data-fx="flash" opacity="0"><path d="M65-6l13-8-3 9 17 2-17 4 3 7-14-8z" fill="var(--accent)"/></g></g>
              <g data-equipment="pistol" opacity="0"><path d="M-5-9H31V-1H8L4 15-6 12-3-1H-7z" fill="var(--panel-2)" class="rig-ink"/><path d="M1-6h23M2 1h8v6H0" stroke="currentColor" fill="none" stroke-width="1.5"/></g>
              <g data-equipment="knife" opacity="0"><path d="M-9-3h14L30-9 25 0 5 3H-9z" fill="var(--muted)" class="rig-ink"/><path d="M2-8v16M-8 0H1" stroke="var(--ink)" stroke-width="3"/></g>
              <g data-equipment="grenade" opacity="0"><path d="M-4-7h11l4 7-1 14-6 4-8-4-3-14z" fill="url(#rig-jacket)" class="rig-ink"/><path d="M0-7v-5h10l3 12M-5 2h15M-5 7h15" fill="none" stroke="var(--ink)" stroke-width="1.5"/><circle cx="13" cy="-9" r="4" class="rig-seam"/></g>
              <g data-equipment="bomb" opacity="0"><rect x="-12" y="-7" width="33" height="22" rx="3" fill="var(--panel-2)" class="rig-ink"/><path d="M-7-2H3v7H-7zM8-2h8M8 3h8M-7 10h23" fill="none" stroke="currentColor" stroke-width="2"/></g>
            </g><path d="M-6-1Q-8-8-3-9L1-5 7-7 10-3 7 4-1 5z" fill="url(#rig-skin)" class="rig-ink"/></g>
          </g></g>
      </g></g>
    </g></g></g></g>
    <g data-fx="projectile" opacity="0"><path d="M-5-5h10v11H-5z" fill="var(--accent)" class="rig-ink"/><path d="M-2-5v-5h7" fill="none" stroke="var(--ink)"/></g>
    <g data-fx="use" opacity="0"><path d="M309 169h29v39h-29z" fill="var(--panel-2)" stroke="currentColor"/><path d="M317 178h13M317 185h13" stroke="currentColor"/><circle cx="324" cy="197" r="3" fill="currentColor"/></g>
    </svg></div>
    <div class="sb-preview-controls"><button type="button" class="btn" data-rig-input aria-pressed="false" data-tooltip="Try this bind here. No input is sent to CS2.">Try bind</button><button type="button" class="btn" data-rig-target hidden>Press target</button><button type="button" class="btn sb-preview-reset" data-rig-reset aria-label="Reset character preview" data-tooltip="Return the character to rest.">${icon('M4 10a8 8 0 1 1 1 7M4 4v6h6')}</button></div>
    <p class="sb-preview-status" aria-live="polite" aria-atomic="true">Ready</p><p class="sb-preview-detail"></p><p class="sb-preview-notice">Illustration only. Config checks below decide what can be saved.</p>`;
  const nodes=Object.fromEntries([...host.querySelectorAll('[data-bone]')].map(n=>[n.dataset.bone,n]));
  const fx=Object.fromEntries([...host.querySelectorAll('[data-fx]')].map(n=>[n.dataset.fx,n]));
  const input=host.querySelector('[data-rig-input]'),target=host.querySelector('[data-rig-target]');
  const status=host.querySelector('.sb-preview-status'),detail=host.querySelector('.sb-preview-detail');
  let model=null,signature='',held=new Set(),equipment='rifle',lastEquipment='pistol',transient='',down=false,on=false,armed=false,targetDown=false,pointer=null,keyDown=null,timers=new Set(),sequenceTimers=new Set(),animations=new Set(),inView=true,restoreFocus=null;
  const labels={'+duck':'Crouch','+attack':'Shoot','+attack2':'Secondary action','+jump':'Jump','+speed':'Walk','+sprint':'Walk','+forward':'Move forward','+back':'Move back','+left':'Move left','+right':'Move right','+moveleft':'Move left','+moveright':'Move right','+use':'Use','+reload':'Reload','+lookatweapon':'Inspect'};
  function later(fn,ms) { const id=setTimeout(()=>{timers.delete(id);fn()},ms);timers.add(id);return id; }
  function stopMotion(blend=false) {
    const snapshots=new Map();
    if(blend&&!reduce.matches&&host.isConnected&&inView)for(const a of animations) {
      const node=a.effect.target,style=getComputedStyle(node);
      snapshots.set(node,{transform:style.transform,opacity:style.opacity});
    }
    for(const id of timers)clearTimeout(id);timers.clear();for(const a of animations)a.cancel();animations.clear();
    // Retarget from the visible frame, so releasing mid-jump or recoil never snaps.
    for(const [node,frame] of snapshots)animate(node,[frame,{transform:'none',opacity:['flash','projectile'].includes(node.dataset.fx)?0:1}],125);
  }
  function animate(node,frames,duration,options={}) {
    if(reduce.matches||!inView||document.hidden)return;
    const a=node.animate(frames,{duration,easing:ease,...options});animations.add(a);
    a.onfinish=()=>{animations.delete(a);a.cancel()};return a;
  }
  function bone(name,x,y,angle=0) { nodes[name].style.transform=`translate(${x}px, ${y}px) rotate(${angle}deg)`; }
  function pose() {
    const crouch=held.has('+duck'),aim=held.has('+attack2'),shoot=held.has('+attack'),walk=held.has('+speed')||held.has('+sprint');
    const moving=['+forward','+back','+left','+right','+moveleft','+moveright'].some(c=>held.has(c));
    const use=held.has('+use'),reload=held.has('+reload')||transient==='reload',inspect=held.has('+lookatweapon')||transient==='inspect';
    const throwReady=equipment==='grenade'&&(shoot||aim);
    // Sustained input runs only while physically held. A toggle gets a finite
    // demonstration, then retains its pose and readable state without idle work.
    const continuous=model?.spec.mode==='hold'&&down||model?.spec.mode==='shift'&&targetDown;
    const lean=use?14:crouch?10:aim?-4:0;
    bone('body',0,crouch?204:166);bone('torso',0,-4,lean);bone('head',0,-85,inspect?12:use?7:0);
    const hip=crouch?-49:moving?-23:0,knee=crouch?98:moving?28:0;
    bone('hipFar',-16,0,hip+(moving?36:0));bone('kneeFar',0,56,knee);bone('bootFar',0,51,-hip-knee-(moving?36:0));
    bone('hipNear',12,0,hip);bone('kneeNear',0,56,knee);bone('bootNear',0,51,-hip-knee);
    let arm=-55,elbow=-46,far=-70,farElbow=-15;
    if(equipment==='knife'){arm=-22;elbow=-54;far=8;farElbow=-25}
    if(equipment==='grenade'){arm=-12;elbow=-56;far=12;farElbow=-18}
    if(throwReady){arm=-168;elbow=-65;far=-42;farElbow=-60}
    if(aim&&equipment!=='grenade'){arm=-64;elbow=-44;far=-73;farElbow=-16}
    if(use){arm=-92;elbow=-4;far=10;farElbow=-20}
    if(reload){arm=-33;elbow=-102;far=-46;farElbow=-100}
    if(inspect){arm=-80;elbow=-72;far=4;farElbow=-32}
    if(transient==='throw'){arm=-105;elbow=-3;far=8;farElbow=-25}
    bone('armFar',-2,-66,far);bone('elbowFar',0,35,farElbow);
    bone('armNear',19,-67,arm);bone('elbowNear',0,36,elbow);bone('wrist',0,34,-arm-elbow-lean);
    bone('tool',0,0,inspect?-34:reload?26:throwReady?-65:0);
    for(const el of host.querySelectorAll('[data-equipment]'))el.style.opacity=el.dataset.equipment===equipment&&!(equipment==='grenade'&&transient==='throw')?'1':'0';
    fx.use.style.opacity=use?'1':'0';
    host.dataset.equipment=equipment;host.dataset.held=[...held].join(' ');host.dataset.state=armed?'armed':on?'on':down?'held':'ready';
    const active=[...held].map(c=>labels[c]||c);if(transient)active.push(transient==='inspect'?'Inspect':transient==='throw'?'Throw':'Reload');
    status.textContent=(armed?'Shift ready. Press the target.':active.length?active.join(' + '):'At rest')+' · '+({rifle:'Primary',pistol:'Secondary',knife:'Knife',grenade:'Grenade',bomb:'Bomb'}[equipment]);
    input.setAttribute('aria-pressed',String(down||on||armed));target.setAttribute('aria-pressed',String(targetDown));
    if(moving) {
      const speed=walk?1200:700;
      animate(fx.strideFar,[{transform:'rotate(0deg)'},{transform:'rotate(12deg)'},{transform:'rotate(-12deg)'},{transform:'rotate(0deg)'}],speed,{iterations:continuous?Infinity:3,easing:'linear'});
      animate(fx.strideNear,[{transform:'rotate(0deg)'},{transform:'rotate(-12deg)'},{transform:'rotate(12deg)'},{transform:'rotate(0deg)'}],speed,{iterations:continuous?Infinity:3,easing:'linear'});
      let x=held.has('+back')?-24:held.has('+left')||held.has('+moveleft')?-16:24;
      animate(fx.travel,[{transform:'translateX(0)'},{transform:`translateX(${x}px)`},{transform:'translateX(0)'}],speed*3,{iterations:continuous?Infinity:1,easing:'linear'});
    }
    if(shoot&&equipment!=='grenade'&&equipment!=='bomb'&&!(aim&&equipment==='knife')) {
      animate(fx.recoil,[{transform:'translateX(0)'},{transform:'translateX(-3px)',offset:.18},{transform:'translateX(0)'}],equipment==='knife'?500:240,{iterations:continuous?Infinity:equipment==='knife'?3:8});
      if(equipment==='rifle')animate(fx.flash,[{opacity:0},{opacity:.9,offset:.1},{opacity:0,offset:.3},{opacity:0}],240,{iterations:continuous?Infinity:8});
    }
    if(aim&&equipment==='knife')animate(fx.recoil,[{transform:'rotate(0deg)'},{transform:'rotate(-8deg)',offset:.3},{transform:'rotate(0deg)'}],500,{iterations:continuous?Infinity:2});
    if(held.has('+jump'))animate(fx.jump,[{transform:'translateY(0)'},{transform:'translateY(-35px)',offset:.38},{transform:'translateY(0)'}],700);
    if(reload)animate(fx.recoil,[{transform:'rotate(0deg)'},{transform:'rotate(-4deg)'},{transform:'rotate(0deg)'}],900);
  }
  // Split command lists without mistaking quoted chat for executable commands.
  function split(text) { return String(text).match(/(?:[^;"\n]|"(?:\\.|[^"\\])*")+/g)||[]; }
  function commands(steps) { return (steps||[]).flatMap(s=>{const def=model?.data?.steps?.find(x=>x.id===s.id);return split(def?.command||(/^cmd:[+-]?[a-z0-9_]+$/i.test(s.id)?s.id.slice(4):''));}).map(c=>c.trim().toLowerCase()); }
  function supported(c) { return Object.hasOwn(labels,c)||/^-[a-z]+$/.test(c)&&Object.hasOwn(labels,'+'+c.slice(1))||/^(slot[1-5]|lastinv|reload|lookatweapon|inspect|throw|throwgrenade)$/.test(c)||/^use weapon_(?:flashbang|smokegrenade|hegrenade|molotov|incgrenade|decoy|c4)$/.test(c); }
  function apply(list) {
    let thrown=false;
    for(const c of list) {
      if(Object.hasOwn(labels,c))held.add(c);
      else if(c.startsWith('-')) { if(equipment==='grenade'&&['-attack','-attack2'].includes(c)&&held.has(c.replace('-','+')))thrown=true;held.delete('+'+c.slice(1)); }
      else if(/^slot[1-5]$/.test(c)||c.startsWith('use weapon_')) {transient='';lastEquipment=equipment;equipment=({'slot1':'rifle','slot2':'pistol','slot3':'knife','slot4':'grenade','slot5':'bomb'}[c]||(c.endsWith('_c4')?'bomb':'grenade'));}
      else if(c==='lastinv'){[equipment,lastEquipment]=[lastEquipment,equipment]}
      else if(c==='reload')transient='reload';
      else if(c==='lookatweapon'||c==='inspect')transient='inspect';
      else if(c==='throw'||c==='throwgrenade')thrown=equipment==='grenade';
    }
    return thrown;
  }
  function throwGrenade(short=false) {
    status.textContent='Throw grenade · '+(short?'Short throw':'Overhand');
    host.dataset.action='throw';
    animate(fx.projectile,[{transform:'translate(237px, 132px) rotate(0deg)',opacity:1},{transform:`translate(${short?280:313}px, ${short?121:63}px) rotate(140deg)`,opacity:1,offset:.45},{transform:`translate(${short?314:383}px, 266px) rotate(310deg)`,opacity:0}],850,{easing:'linear'});
    if(reduce.matches)status.textContent+=' · Still preview';
  }
  function changed(thrown=false,short=false) { stopMotion(true);if(thrown)transient='throw';pose();if(thrown)throwGrenade(short);if(transient)later(()=>{transient='';stopMotion(true);pose()},1200); }
  function clearSequence(){for(const id of sequenceTimers)clearTimeout(id);sequenceTimers.clear();}
  function runCommands(list) {
    clearSequence();const visible=list.filter(supported);
    // Held actions share one key-down. Discrete equipment/actions have a short
    // readable sequence, rather than teleporting straight to its final item.
    if(!reduce.matches&&visible.length>1&&!visible.some(c=>/^[+-]/.test(c))) {
      changed(apply(visible.slice(0,1)));
      visible.slice(1,24).forEach((c,i)=>{const id=setTimeout(()=>{sequenceTimers.delete(id);changed(apply([c]))},(i+1)*180);sequenceTimers.add(id)});
    }else changed(apply(list));
  }
  function releaseActions() {clearSequence();const short=held.has('+attack2')&&!held.has('+attack');const thrown=equipment==='grenade'&&(held.has('+attack')||held.has('+attack2'));held.clear();transient='';return {thrown,short};}
  function press() {
    if(!model||model.listening||input.disabled||down)return;
    down=true;
    if(model.spec.mode==='shift') { if((model.spec.style||'next')==='next'&&armed)armed=false;else armed=true;changed();return; }
    if(model.spec.mode==='toggle'&&on) {on=false;const r=releaseActions();r.thrown=apply(commands(model.spec.release_steps))||r.thrown;changed(r.thrown,r.short);return;}
    if(model.spec.mode==='toggle')on=true;
    runCommands(commands(model.spec.steps));
  }
  function release() {
    if(!down)return;down=false;
    if(model?.spec.mode==='toggle') {poseLabel();return;}
    if(model?.spec.mode==='shift') {if(model.spec.style==='hold'){armed=false;targetDown=false;const r=releaseActions();changed(r.thrown,r.short)}else poseLabel();return;}
    if(model?.spec.mode==='hold') {const r=releaseActions();r.thrown=apply(commands(model.spec.release_steps))||r.thrown;changed(r.thrown,r.short);}
    else { // One-shot commands remain visible, but no held command is kept alive.
      held.clear();poseLabel();
    }
  }
  function poseLabel(){
    input.setAttribute('aria-pressed',String(down||on||armed));host.dataset.state=armed?'armed':on?'on':down?'held':'ready';
    if(model)input.textContent=model.spec.mode==='hold'?'Hold '+(model.keyLabel||'key'):model.spec.mode==='toggle'?(on?'Turn off':'Toggle')+' '+(model.keyLabel||'key'):model.spec.mode==='shift'?'Shift '+(model.keyLabel||'key'):'Press '+(model.keyLabel||'key');
  }
  function targetPress() {if(!armed||targetDown||!model)return;targetDown=true;runCommands(commands(model.spec.steps));if(model.spec.style!=='hold')armed=false;poseLabel();}
  function targetRelease() {if(!targetDown)return;targetDown=false;const r=releaseActions();changed(r.thrown,r.short);}
  function reset(reason='') {
    clearSequence();stopMotion();down=false;on=false;armed=false;targetDown=false;held.clear();transient='';equipment='rifle';lastEquipment='pistol';pointer=null;keyDown=null;delete host.dataset.action;
    if(input.hasPointerCapture?.(host._pointerId))input.releasePointerCapture(host._pointerId);
    pose();poseLabel();if(reason)status.textContent=reason;
  }
  function sync(s) {
    model=s;const sig=JSON.stringify([s.spec,s.binding,s.target]);
    if(sig!==signature){reset();signature=sig;}
    const edited=typeof s.spec.lines_text==='string',list=commands(s.spec.steps),extra=commands(s.spec.release_steps);
    const noAction=!list.some(supported)&&!extra.some(supported);
    input.disabled=edited||!(s.spec.steps.length||s.spec.release_steps?.length)||!!s.listening||noAction;
    poseLabel();
    target.hidden=s.spec.mode!=='shift';target.disabled=input.disabled;target.textContent='Target '+(s.targetLabel||'key');
    const missing=[...(s.spec.steps||[]),...(s.spec.release_steps||[])].filter(step=>{const cmds=commands([step]);return !cmds.length||cmds.some(c=>!supported(c))}).map(step=>s.data.steps.find(d=>d.id===step.id)?.label||step.id);
    detail.textContent=edited?'Edited config lines: use the Script debugger below. The character does not interpret custom code.':missing.length?'Text details: '+[...new Set(missing)].join(', ')+'.':s.spec.mode==='hold'?'Hold this button or Space / Enter. Let go to see the release actions.':s.spec.mode==='toggle'?'One press starts the actions; a second press releases them.':s.spec.mode==='shift'?'Press the shift button, then the target button.':'Press to see the selected actions in order.';
    if(!edited&&s.spec.steps.length&&!list.some(supported)&&!extra.some(supported))status.textContent='No character action · See the explanation below';
    host.querySelector('.sb-preview-notice').textContent='Preview only. Config checks below decide what can be saved.';
  }
  function mount(s) {
    const side=document.querySelector('#sb-out .sb-side');if(!side)return;
    side.prepend(host);sync(s);
    if(restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true});restoreFocus=null;
    // DOM relocation releases native capture; restore it on the persistent button.
    if(pointer!==null)try{input.setPointerCapture(pointer)}catch(_){reset('Preview stopped')}
  }
  function detach() {restoreFocus=host.contains(document.activeElement)?document.activeElement:null;if(host.isConnected)host.remove();}
  function available(){return host.isConnected&&inView&&!document.hidden&&document.querySelector('[data-panel=builder]')?.classList.contains('hidden')===false;}
  input.addEventListener('pointerdown',e=>{if(e.button!==0||pointer!==null||!available()||input.disabled)return;e.preventDefault();input.focus({preventScroll:true});pointer=e.pointerId;host._pointerId=e.pointerId;input.setPointerCapture(e.pointerId);press()});
  input.addEventListener('pointerup',e=>{if(e.pointerId!==pointer)return;pointer=null;release();if(input.hasPointerCapture(e.pointerId))input.releasePointerCapture(e.pointerId);sync(model)});
  input.addEventListener('pointercancel',e=>{if(e.pointerId===pointer)reset('Preview stopped')});
  input.addEventListener('lostpointercapture',()=>{if(pointer!==null&&!input.hasPointerCapture(pointer)){pointer=null;release()}});
  input.addEventListener('click',e=>{if(e.detail===0&&!keyDown){press();release();sync(model)}});
  input.addEventListener('keydown',e=>{if(![' ','Enter'].includes(e.key)||e.repeat||keyDown||!available())return;e.preventDefault();keyDown=e.key;press()});
  input.addEventListener('keyup',e=>{if(e.key!==keyDown)return;e.preventDefault();keyDown=null;release();sync(model)});
  // A held modifier may move focus to the target button before key-up arrives.
  document.addEventListener('keyup',e=>{if(e.key!==keyDown)return;keyDown=null;release();sync(model)});
  target.addEventListener('pointerdown',e=>{if(e.button!==0||!available())return;e.preventDefault();target.focus({preventScroll:true});target.setPointerCapture(e.pointerId);targetPress()});
  target.addEventListener('pointerup',()=>targetRelease());target.addEventListener('pointercancel',()=>reset('Preview stopped'));target.addEventListener('lostpointercapture',()=>targetRelease());
  target.addEventListener('keydown',e=>{if(![' ','Enter'].includes(e.key)||e.repeat)return;e.preventDefault();targetPress()});
  target.addEventListener('keyup',e=>{if(![' ','Enter'].includes(e.key))return;e.preventDefault();targetRelease()});
  target.addEventListener('click',e=>{if(e.detail===0){targetPress();targetRelease()}});
  host.querySelector('[data-rig-reset]').addEventListener('click',()=>{reset();sync(model)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&host.contains(document.activeElement)){reset('Preview reset');sync(model)}});
  document.addEventListener('focusout',()=>queueMicrotask(()=>{if((down||targetDown)&&!host.contains(document.activeElement))reset('Preview stopped')}));
  window.addEventListener('blur',()=>{if(model)reset('Preview stopped')});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&model)reset('Preview paused while hidden')});
  reduce.addEventListener('change',()=>{if(model){clearSequence();stopMotion();pose()}});
  // A slow frame can deliver several entries at once: the newest one is the truth.
  new IntersectionObserver(entries=>{inView=entries[entries.length-1].isIntersecting;if(!inView&&model)reset('Preview paused off screen')},{threshold:.05}).observe(host);
  new MutationObserver(()=>{if(model&&!available()&&(down||on||armed||animations.size||sequenceTimers.size))reset('Preview stopped')}).observe(document.querySelector('[data-panel=builder]'),{attributes:true,attributeFilter:['class']});
  // Intentionally expose state, not input execution: diagnostics are used by the
  // full-production browser harness. No global keyboard binding is installed.
  window.PrismBuilder={mount,detach,sync,reset,get diagnostics(){return {held:[...held],equipment,down,on,armed,targetDown,animations:animations.size,timers:timers.size+sequenceTimers.size,inView}}};
  pose();
})();
