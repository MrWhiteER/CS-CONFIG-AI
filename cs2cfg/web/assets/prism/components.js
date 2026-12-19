/* A single delegated material light. No timer, layout read or animation at idle. */
(() => {
  'use strict';
  const panels = '.ws-live,.fc-mine-tile,.fc-pmap,.panel,.card,.editor,.fps,.mode-card,.skin-card,.mk-card,.inv-item,.sb-card,.sb-mode,.sb-summary,.plug,.kb-card,.kb-missing-panel,.settings-box,.fc-surface,.fc-stat,.fc-chart,.fix-tile,.fix-hero,.home-hero,.status-card,.prism-appearance,.config-advanced,.config-guide article,.aim-visual,.aim-option,.app-tile,.setup-choice,.setup-toggle,.sp-panel,.rgb-scene,.kb-board,.goxlr-group,.gfx-group,.gfx-display,.gfx-monitor,.gfx-scaling,.gfx-scaling-guide article,.cs2-row,.srow,fieldset';
  const floating = 'dialog,.modal,.chgwin,.updc-dialog,.skin-viewer-box,.dock-panel,.net-popover,.sync-popover,.pd-pop,.kbsw-popover,.bellpop,.setup-window,.setup-shell,.bright-offer,[role="dialog"],[role="alertdialog"],#prism-tooltip';
  const chips = '.chip,.pill,.badge,.flag,.fbadge,.stat,.chg-chip,.setup-chip,.dirty-badge,.fix-chip,.hardware-chip,.sp-chip,.sb-chip';
  const strips = '.prism-segments,.prism-bubble,.segbar,.seg-thumb,.editor-side,.editor-foot';
  const controls = 'button,.btn,input:not([type="hidden"]),select,textarea,[role="button"]:not(svg *)';
  const surfaces = [panels,floating,chips,strips,controls].join(',');
  function mark(root,selector,kind) {
    if (root.matches?.(selector)) root.dataset.prismGlass=kind;
    root.querySelectorAll?.(selector).forEach(element => { element.dataset.prismGlass=kind; });
  }
  function hydrate(root) {
    mark(root,panels,'panel'); mark(root,floating,'floating'); mark(root,chips,'chip'); mark(root,strips,'strip');
    glyphs(root);
  }
  const glyphArt={
    '↗':['external','Open in another app'], '↻':['refresh','Refresh'],
    '⌃':['up','Collapse'], '⌄':['down','Expand'], '▾':['down','Expand'], '▸':['right','Expand'], '›':['right','Next'],
    '≡':['menu','Config commands'], '▤':['file','Config file'], '★':['star','Favorite'], '☆':['star','Add to favorites'],
    '✦':['star','Featured'], '✓':['check','Selected'], '×':['close','Close'], '?':['help','Explain this setting'],
    '↑':['upload','Upload'], '↓':['download','Download'], '←':['left','Back'], '→':['right','Next']
  };
  function glyphs(root) {
    if(!window.PrismIcons||!root.querySelectorAll) return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode()) {
      const node=walker.currentNode,host=node.parentElement;
      if(!host||host.closest('script,style,textarea,option,pre,code,svg,.prism-icon,.kb-cap,.ms-label,.fc-plot')) continue;
      const value=node.textContent.trim();
      const art=glyphArt[value];
      if(art) nodes.push([node,art]);
      else if(/[↗]$/.test(value)&&host.closest('button,a')) nodes.push([node,glyphArt['↗'],value.slice(0,-1)]);
    }
    for(const [node,[name,fallback],prefix] of nodes) {
      const parent=node.parentElement,control=parent.closest('button,a,[role="button"]');
      const words=control?.getAttribute('aria-label')||control?.getAttribute('title')||fallback;
      const box=document.createElement('span');box.innerHTML=PrismIcons.icon(name,words);
      node.replaceWith(...(prefix?[document.createTextNode(prefix+' ')]:[]),box.firstElementChild);
    }
  }
  hydrate(document);
  const observer = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType===1) hydrate(node);
      else if(node.nodeType===3&&glyphArt[node.textContent.trim()]) glyphs(record.target);
    }
  });
  observer.observe(document.body,{childList:true,subtree:true});
  const fine=matchMedia('(hover:hover) and (pointer:fine)'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
  let active=null,rect=null,frame=0,x=0,y=0;
  const diagnostics={frames:0,measurements:0,pending:false};
  function reset() {
    if(frame) cancelAnimationFrame(frame);
    frame=0; diagnostics.pending=false;
    if(active) { active.style.removeProperty('--prism-light-x'); active.style.removeProperty('--prism-light-y'); }
    active=null; rect=null;
  }
  function enter(event) {
    if(!fine.matches||reduce.matches||event.pointerType==='touch') return;
    const next=event.target instanceof Element ? event.target.closest(surfaces) : null;
    if(next===active) return;
    reset();
    if(!next||next.matches(':disabled')||next.closest('[inert]')||next instanceof SVGElement) return;
    active=next; rect=next.getBoundingClientRect(); diagnostics.measurements++;
  }
  function move(event) {
    if(!active||!rect||reduce.matches) return;
    x=event.clientX-rect.left; y=event.clientY-rect.top;
    if(frame) return;
    diagnostics.pending=true;
    frame=requestAnimationFrame(() => {
      frame=0; diagnostics.pending=false;
      if(!active?.isConnected) { reset(); return; }
      // Registered, non-inherited properties touch only this one surface.
      active.style.setProperty('--prism-light-x',x.toFixed(1)+'px');
      active.style.setProperty('--prism-light-y',y.toFixed(1)+'px');
      diagnostics.frames++;
    });
  }
  document.addEventListener('pointerover',enter,{passive:true});
  document.addEventListener('pointermove',move,{passive:true});
  document.addEventListener('pointerout',event => { if(!event.relatedTarget) reset(); },{passive:true});
  document.addEventListener('scroll',reset,{passive:true,capture:true});
  document.addEventListener('cs2cfg:tabchange',reset);
  document.addEventListener('visibilitychange',() => { if(document.hidden) reset(); });
  window.addEventListener('blur',reset); window.addEventListener('resize',reset,{passive:true});
  fine.addEventListener('change',reset); reduce.addEventListener('change',reset);
  window.PrismGlass=Object.freeze({hydrate,reset,selectors:Object.freeze({panels,floating,chips,strips,controls}),diagnostics});
})();
