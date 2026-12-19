/* One native top-layer tooltip for icons, including icons rendered later.
   No polling or per-frame work; keyboard focus uses the owning control. */
(() => {
  'use strict';
  const tip = document.createElement('div');
  tip.id = 'prism-tooltip'; tip.setAttribute('popover', 'manual'); tip.setAttribute('role', 'tooltip');
  document.body.append(tip);
  const tabs = {
    launcher:'Play CS2 through Steam.', faceit:'See your FACEIT and CS2 match record.',
    inventory:'See the items in your Steam inventory.', skins:'Browse all weapon finishes and items.',
    cs2:'Edit your saved CS2 settings.', gpu:'Manage your screen and graphics driver.',
    keyboard:'Set up your keyboard, mouse and binds.', scripts:'Manage your saved scripts.',
    builder:'Build a bind from actions.', workshop:'Practice on a map with temporary settings and keys.', files:'Browse and edit your config files.',
    fix:'Find and repair common problems.', settings:'Change how the app works.'
  };
  const hardware = {
    cpu:'Your processor.', gpu:'Your graphics card.', ram:'Your system memory.', vram:'Your graphics memory.',
    display:'Your game screen.', network:'Your network connection.', keyboard:'Your keyboard.', mouse:'Your mouse.',
    temperature:'Your hardware temperature.', fan:'Your cooling fan.', power:'Your power settings.',
    headset:'Your headphones.', speaker:'Your sound output.', microphone:'Your microphone.',
    steam:'Your Steam account.', lighting:'Your device lighting.', apps:'Apps that can start with your game.'
  };
  let target = null, owner = null, timer, closing, recent = 0, titles = [];
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const interactive = 'button,a[href],input,select,textarea,[tabindex]';
  const iconSelector = '[data-hardware-icon],.hw-icon,.ic,.glyph,.fx-icon,.fix-ic,.fc-logo,.fc-stats-logo,.fc-cs2-logo,.fc-face,.fc-map-logo,.fc-mode-icon,.fc-faceit-badge,.ws-map-logo,.nv-mark,.nv-tab-mark,.nv-mini,.config-mark,.prism-icon,.app-arrow,.dock-face,svg,img[alt]';
  const illustration = '.sb-builder-scene,.simple-scene,.hero-scene,.hero-art,.fix-wallpaper,.fc-plot,.fc-mini,.ms-svg,.aim-scene,.aim-target,.hero-background,.hero-banner,.hero-keypress,.skin-viewer,#prism-tooltip';
  function iconAt(node) {
    if (!(node instanceof Element) || node.closest('#prism-tooltip')) return null;
    const icon = node.closest(iconSelector);
    if (!icon) return null;
    if (icon.closest(illustration)) return null;
    if (icon.matches('svg,img') && !icon.closest('.ic,.glyph,[data-hardware-icon],.hw-icon,.fc-mode-icon,.fc-map-logo,.ws-map-logo')) {
      const r = icon.getBoundingClientRect();
      if (r.width > 72 || r.height > 72 || !r.width || !r.height) return null;
    }
    return icon;
  }
  function words(icon) {
    if (icon.matches('.config-mark')) return 'CS CONFIG AI, your CS2 workspace.';
    if (icon.matches('.nv-mini')) return 'Managed by your selected game preset.';
    if (icon.matches('.nv-mark,.nv-tab-mark')) return 'NVIDIA graphics driver settings.';
    if (icon.matches('.fc-cs2-logo')) return 'A match played in CS2.';
    const explicit = icon.closest('[data-tooltip],[data-tip]');
    if (explicit) return explicit.dataset.tooltip || explicit.dataset.tip;
    const control = icon.closest(interactive);
    if (control?.dataset.tab) return tabs[control.dataset.tab];
    if (control?.dataset.workspace === 'stats') return tabs.faceit;
    if (control?.dataset.workspace === 'advanced') return 'Open every setup and repair tool.';
    const named = icon.closest('[title],[aria-label],[data-tooltip]');
    const kind = icon.closest('[data-hardware-icon]')?.dataset.hardwareIcon;
    const label = named?.dataset.tooltip || named?.getAttribute('title') || named?.getAttribute('aria-label') ||
      hardware[kind] || icon.getAttribute('alt') || icon.querySelector('title')?.textContent ||
      icon.closest('button,a,label,h2,h3,.chip,summary')?.textContent ||
      icon.closest('section')?.querySelector('h2,h3')?.textContent || 'More about this option.';
    return String(label).replace(/\s+/g,' ').trim().slice(0,160);
  }
  // Standalone icons get one focus target. Icons inside controls use that control,
  // avoiding nested tab stops. Added nodes are handled once, without polling.
  function accessibleIcons(root) {
    const icons = [...(root.matches?.(iconSelector) ? [root] : []),...root.querySelectorAll?.(iconSelector) || []];
    for (const icon of icons) {
      if (icon.closest(illustration) || icon.closest(interactive) || icon.parentElement?.closest(iconSelector)) continue;
      if (icon.matches('img') && !icon.alt && !icon.matches('.fc-map-logo,.ws-map-logo,.fc-mode-icon') && !icon.closest('.app-tile,.setup-app-icon')) continue;
      if (icon.matches('svg') && (icon.closest('defs') || icon.getAttribute('width')==='0' || icon.getAttribute('height')==='0' || icon.classList.contains('ms-svg') || Number(icon.getAttribute('width'))>72 || Number(icon.getAttribute('height'))>72)) continue;
      // Chart illustrations and item photography are not icons. Their own controls
      // already provide a useful focus target and accessible descriptions.
      if (icon.matches('img') && !icon.matches('.aim-png,.setup-app-icon,.fc-map-logo,.ws-map-logo,.fc-mode-icon') && !icon.closest('.chip,.dock-face,.app-brand')) continue;
      icon.setAttribute('tabindex','0');
      if (!icon.hasAttribute('aria-label')) icon.setAttribute('aria-label',words(icon));
      icon.removeAttribute('aria-hidden');
    }
  }
  accessibleIcons(document);
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) if (node.nodeType===1) accessibleIcons(node);
  }).observe(document.body,{childList:true,subtree:true});
  function restore() { for (const [element,title] of titles) if (!element.hasAttribute('title')) element.setAttribute('title',title); titles = []; }
  function hide(immediate = false) {
    clearTimeout(timer); clearTimeout(closing);
    if (owner) {
      const ids = (owner.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id);
      if (ids.length) owner.setAttribute('aria-describedby',ids.join(' ')); else owner.removeAttribute('aria-describedby');
    }
    owner = null; target = null; restore(); tip.classList.remove('open');
    if (!tip.matches(':popover-open')) return;
    closing = setTimeout(() => tip.hidePopover(), immediate ? 0 : 100);
  }
  function show(icon, keyboard) {
    if (!icon.isConnected || !icon.getClientRects().length) return;
    // A focus-induced scroll can reposition an already open explanation.
    // Restore its temporarily removed native title before resolving the words.
    restore();
    const label = words(icon); if (!label) return;
    clearTimeout(closing);
    for (let element = icon; element && element !== document.body; element = element.parentElement) {
      if (element.hasAttribute('title')) { titles.push([element,element.getAttribute('title')]); element.removeAttribute('title'); }
    }
    target = icon; owner = icon.closest(interactive) || icon;
    tip.textContent = label; tip.dataset.keyboard = String(keyboard);
    tip.dataset.instant = String(keyboard || Date.now() - recent < 500);
    const ids = new Set((owner.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    ids.add(tip.id); owner.setAttribute('aria-describedby',[...ids].join(' '));
    if (!tip.matches(':popover-open')) tip.showPopover();
    const anchor = icon.getBoundingClientRect(), bounds = tip.getBoundingClientRect();
    const above = anchor.top >= bounds.height + 18;
    tip.style.left = Math.max(8,Math.min(innerWidth-bounds.width-8,anchor.left+anchor.width/2-bounds.width/2))+'px';
    tip.style.top = Math.max(8,Math.min(innerHeight-bounds.height-8,above ? anchor.top-bounds.height-10 : anchor.bottom+10))+'px';
    tip.style.transformOrigin = above ? '50% 100%' : '50% 0%';
    tip.getBoundingClientRect(); tip.classList.add('open'); recent = Date.now();
  }
  function request(icon, keyboard = false) {
    if (!icon || icon === target) return;
    hide(true); clearTimeout(closing); target = icon;
    timer = setTimeout(() => show(icon,keyboard), keyboard || Date.now()-recent<500 ? 0 : 220);
  }
  document.addEventListener('pointerover', event => { if (fine.matches && event.pointerType !== 'touch') request(iconAt(event.target)); }, {passive:true});
  document.addEventListener('pointerout', event => {
    if (target && !target.contains(event.relatedTarget) && !tip.contains(event.relatedTarget)) { clearTimeout(timer); closing = setTimeout(() => hide(),80); }
  }, {passive:true});
  tip.addEventListener('pointerenter', () => clearTimeout(closing));
  tip.addEventListener('pointerleave', () => hide());
  document.addEventListener('focusin', event => {
    const focused = event.target;
    // Rich buttons can start with a large illustration. Continue past it to the
    // actual icon instead of letting the illustration mask that icon's tooltip.
    const icon=iconAt(focused)||(focused instanceof Element ? [...focused.querySelectorAll(iconSelector)].map(iconAt).find(Boolean) : null);
    request(icon,true);
  });
  document.addEventListener('focusout', () => hide(true));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(true); });
  document.addEventListener('click', () => hide(true));
  document.addEventListener('cs2cfg:tabchange', () => hide(true));
  document.addEventListener('scroll', () => {
    // Focusing a newly mounted control can scroll it into view after focusin.
    // Keep its explanation and measure at the new anchor, rather than cancelling
    // the pending focus tooltip in that native focus/scroll race.
    const icon=target;
    if(icon && icon.closest(interactive)===document.activeElement) {
      clearTimeout(timer);timer=setTimeout(()=>show(icon,true),0);
    } else hide(true);
  },true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(true); });
  window.addEventListener('resize', () => hide(true));
})();
