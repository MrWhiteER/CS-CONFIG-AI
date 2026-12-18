/* Event-driven choreography. WAAPI owns the frames, no library or idle rAF.
   One entrance per container; repeated navigation is a single short gesture. */
(() => {
  'use strict';
  // Policy and controller activate together. Isolated legacy renderers retain
  // their own CSS when they do not load the production motion module.
  document.documentElement.setAttribute('data-prism-motion','');
  window.PrismShell?.refresh(true);
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const ease=getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim()||'cubic-bezier(0.23,1,0.32,1)';
  const panels='.tab-panel,.subpane';
  const floating='.modal,.chgwin,.updc-dialog,.skin-viewer-box,.mstat,.setup-shell,.sync-popover,.net-popover,.pd-pop,.kbsw-popover,.bellpop,.sp-panel,.dock-panel';
  const cards='.card,.panel,.home-hero,.prism-quicksetup,.prism-appearance,.prism-sounds,.mode-card,.app-tile,.skin-card,.inv-item,.fix-tile,.kb-card,.gfx-group,.config-guide article,.sb-card,.setup-choice';
  const roots=panels+','+floating+',.upd-toast,.toast,[role="status"]';
  const flights=new Map(),seen=new WeakSet(),visited=new WeakSet(),pending=new Set(),intended=new WeakSet();
  let frame=0,waveUntil=performance.now()+900,route='',lastPointer=null;
  const diagnostics={runs:0,cancellations:0,flushes:0};
  const keyboard=()=>document.documentElement.dataset.prismInput==='keyboard';
  function visible(el) {
    if(!el.isConnected||document.hidden||el.closest('.hidden,[hidden],[inert]')||!el.getClientRects().length)return false;
    const r=el.getBoundingClientRect();
    if(r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth)return false;
    const scroll=el.closest('.scroll');
    if(scroll) {const clip=scroll.getBoundingClientRect();if(r.bottom<=clip.top||r.top>=clip.bottom)return false;}
    return true;
  }
  function cancel(el) {
    const old=flights.get(el); if(!old)return;
    old.cancel();flights.delete(el);diagnostics.cancellations++;
  }
  function enter(el,{delay=0,duration=180,distance=6,scale=1,direction=1}={}) {
    if(!visible(el)||keyboard()||el.closest('#prism-tooltip'))return;
    // Capture before cancelling: an interrupted surface continues from its current
    // presentation, never jumps to an old first frame or queues a second entrance.
    const old=flights.get(el),current=old?getComputedStyle(el):null;
    const from=old?{opacity:current.opacity,transform:current.transform}:
      reduced.matches?{opacity:.55}:{opacity:.55,transform:`translateY(${distance*direction}px) scale(${scale})`};
    cancel(el);
    if(reduced.matches)delete from.transform;
    const to=reduced.matches?{opacity:1}:{opacity:1,transform:getComputedStyle(el).transform};
    const animation=el.animate([from,to],{duration:reduced.matches?125:duration,delay:reduced.matches?0:delay,easing:ease,fill:'backwards'});
    flights.set(el,animation);diagnostics.runs++;
    animation.onfinish=()=>{if(flights.get(el)===animation){flights.delete(el);animation.cancel();}};
  }
  function iconize(root) {
    const selector='.ic,.hw-icon,.prism-icon,.glyph,.fx-icon,.fix-ic,.nv-tab-mark,.nv-mark,.config-mark,.fc-logo,.fc-stats-logo,.fc-cs2-logo,.app-arrow,svg[tabindex],button svg,a svg,[role="button"] svg';
    for(const el of [...(root.matches?.(selector)?[root]:[]),...root.querySelectorAll?.(selector)||[]]) {
      if(el.closest('.sb-builder-scene,.simple-scene,.hero-scene,.hero-art,.aim-scene,.aim-target,.fix-wallpaper,.fc-plot,.fc-mini,.ms-svg,#prism-tooltip')||el.parentElement?.closest('[data-prism-motion-icon]'))continue;
      if(!el.hasAttribute('data-prism-motion-icon'))el.setAttribute('data-prism-motion-icon','');
    }
  }
  function reveal(root) {
    if(!visible(root)||keyboard())return;
    // Existing CSS transitions carry these surfaces and retarget automatically.
    if(root.matches('.status-card,.dock-panel,.pd-pop'))return;
    if(root.matches(floating)) {
      if(root.closest('.modal,.chgwin,.updc-dialog,.setup-shell')!==root&&root.parentElement.closest(floating))return;
      if(lastPointer&&!root.matches('.modal,.chgwin,.updc-dialog,.skin-viewer-box,.mstat,.setup-shell')) {
        const r=root.getBoundingClientRect();root.style.transformOrigin=`${Math.max(0,Math.min(r.width,lastPointer.x-r.left))}px ${Math.max(0,Math.min(r.height,lastPointer.y-r.top))}px`;
      }
      enter(root,{duration:root.matches('.sp-panel,.dock-panel,.sync-popover,.net-popover')?180:250,scale:.97,distance:4});return;
    }
    if(root.matches('.upd-toast,.toast,[role="status"]')) { if(root.textContent.trim())enter(root,{duration:200,scale:.97,distance:6});return; }
    if(visited.has(root)) {enter(root,{duration:160,distance:4});return;}
    visited.add(root);
    // Lead and at most three supports overlap with shrinking 40/30/30ms gaps.
    // The parent stays still. Descendants of these cards never enter separately.
    const group=[...root.querySelectorAll(cards)].filter(el=>visible(el)&&!el.parentElement.closest(cards)&&!el.closest('.subpane.hidden')).slice(0,4);
    if(group.length<2) {enter(root);return;}
    group.forEach((el,i)=>{seen.add(el);enter(el,{delay:[0,40,70,100][i],duration:180,distance:[8,6,4,4][i]});});
  }
  function flush() {
    frame=0;diagnostics.flushes++;
    // Hidden or detached flights are cancelled even if data arrived after leaving.
    for(const el of flights.keys())if(!visible(el))cancel(el);
    const list=[...pending];pending.clear();
    if(document.hidden||keyboard())return;
    const candidates=list.filter(el=>visible(el)&&!list.some(parent=>parent!==el&&parent.contains(el)));
    for(const root of candidates) {
      // The gesture window is judged when the change was queued, not when a late frame arrives.
      if(!intended.has(root)&&!root.matches(floating))continue;
      if([...flights.keys()].some(parent=>parent!==root&&parent.contains(root)))continue;
      if(root.matches(roots))reveal(root);
      else if(root.matches(cards)&&!seen.has(root)&&![...flights.keys()].some(parent=>parent.contains(root))) {seen.add(root);enter(root);}
    }
  }
  function queue(el) {
    if(document.hidden||keyboard())return;
    if(performance.now()<=waveUntil)intended.add(el);else intended.delete(el);
    pending.add(el);if(!frame)frame=requestAnimationFrame(flush);
  }
  iconize(document);
  new MutationObserver(records=>{
    for(const record of records) {
      if(record.type==='childList'&&record.removedNodes.length)for(const el of flights.keys())if(!el.isConnected)cancel(el);
      if(record.type==='childList')for(const node of record.addedNodes)if(node.nodeType===1) {
        iconize(node);
        if(node.matches(roots+','+cards))queue(node);
        else node.querySelectorAll(roots+','+cards).forEach(queue);
      }
      if(record.type==='attributes') {
        const el=record.target;
        const changed=record.attributeName==='class'?/\bhidden\b/.test(record.oldValue||'')!==el.classList.contains('hidden')||/\bis-open\b/.test(record.oldValue||'')!==el.classList.contains('is-open'):true;
        if(changed) {
          if(el.matches(roots))queue(el);
          else el.querySelectorAll(roots).forEach(queue);
        }
      }
    }
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['class','hidden','open']});
  document.addEventListener('pointerdown',event=>{lastPointer={x:event.clientX,y:event.clientY};},{passive:true});
  document.addEventListener('click',()=>{waveUntil=performance.now()+600;},true);
  document.addEventListener('cs2cfg:tabchange',event=>{
    waveUntil=performance.now()+600;
    if(event.detail.tab===route)return;
    route=event.detail.tab;
    document.querySelectorAll('.tab-panel:not(.hidden)').forEach(queue);
    for(const el of flights.keys())if(!visible(el))cancel(el);
  });
  document.addEventListener('toggle',event=>{if(event.target.matches?.('.sp-panel')&&event.newState==='open'){waveUntil=performance.now()+600;queue(event.target);} },true);
  function settle() {if(frame)cancelAnimationFrame(frame);frame=0;pending.clear();for(const el of flights.keys())cancel(el);}
  document.addEventListener('keydown',settle,true);
  document.addEventListener('scroll',settle,{passive:true,capture:true});
  reduced.addEventListener('change',settle);
  document.addEventListener('visibilitychange',()=>{document.documentElement.toggleAttribute('data-prism-hidden',document.hidden);if(document.hidden)settle();});
  window.addEventListener('blur',settle);
  window.PrismMotion=Object.freeze({settle,diagnostics,get active(){return flights.size;},get targets(){return [...flights.keys()];},get pending(){return !!frame;}});
  if(typeof homeMotion==='object') {
    for(const job of homeMotion.jobs.values())job.draw(job.target);
    homeMotion.jobs.clear();cancelAnimationFrame(homeMotion.raf);homeMotion.raf=0;
  }
})();
