/* Shared, finite glass indicator; all panel navigation still uses selectTab. */
(() => {
  'use strict';
  const app = document.querySelector('.app');
  if (!app || !document.getElementById('prism-main-tabs')) return;
  const all = selector => [...document.querySelectorAll(selector)];
  const advanced = ['cs2', 'gpu', 'keyboard', 'scripts', 'builder', 'workshop', 'files', 'fix'];
  const stats = ['faceit', 'inventory', 'skins'];
  const flights = new WeakMap();
  let mode = 'simple', modeBusy = false, lastStats = 'faceit', lastAdvanced = 'cs2';
  let keyboard = false;
  document.addEventListener('keydown', () => { keyboard = true; document.documentElement.dataset.prismInput = 'keyboard'; refresh(true); }, true);
  document.addEventListener('pointerdown', () => { keyboard = false; document.documentElement.dataset.prismInput = 'pointer'; }, true);

  function bubble(strip, instant = false) {
    const light = strip.querySelector(':scope > .prism-bubble,:scope > .seg-thumb');
    const selected = strip.querySelector(':scope > button[aria-selected="true"]');
    if (light) light.hidden = !selected;
    if (!light || !selected || !strip.getClientRects().length) return;
    const box = strip.getBoundingClientRect(), target = selected.getBoundingClientRect();
    if (!target.width) return;
    const x = target.left - box.left - strip.clientLeft, y = target.top - box.top - strip.clientTop;
    const scaleX = target.width / 100, scaleY = target.height / 44;
    const before = getComputedStyle(light).transform;
    const previous = flights.get(light);
    let vx = 0, vy = 0;
    if (previous?.animation.playState === 'running') {
      const at = Math.min(59, Math.floor(Number(previous.animation.currentTime || 0) / 260 * 60));
      vx = (previous.points[at + 1].x - previous.points[at].x) * 60 / .26;
      vy = (previous.points[at + 1].y - previous.points[at].y) * 60 / .26;
    }
    const end = `translate(${x}px,${y}px) scale(${scaleX},${scaleY})`;
    if (light.style.transform === end) {
      // An unchanged selection does not restart its indicator on data refresh.
      if (!previous || previous.animation.playState !== 'running') return;
      if (!instant) return;
    }
    light.getAnimations().forEach(a => a.cancel());
    light.style.transform = end;
    if (instant || keyboard || document.hidden || before === 'none') return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      light.animate([{ opacity:.65 }, { opacity:1 }], { duration:160 });
      return;
    }
    const start = new DOMMatrix(before), points = [];
    // The skill's mass=1, stiffness=100, damping=10 spring, sampled once into
    // WAAPI. Clock compression keeps this frequent tab interaction within 260ms.
    const clock = 1.2 / .26, omega = Math.sqrt(75);
    const position = (to, from, velocity, t) => to + Math.exp(-5*t) * ((from-to)*Math.cos(omega*t) + (velocity/clock+5*(from-to))/omega*Math.sin(omega*t));
    const frames = Array.from({ length:61 }, (_, i) => {
      const p = i / 60, t = p * 1.2;
      const r = i === 60 ? 1 : 1 - Math.exp(-5*t)*(Math.cos(omega*t)+5/omega*Math.sin(omega*t));
      const px = i === 60 ? x : position(x,start.e,vx,t), py = i === 60 ? y : position(y,start.f,vy,t);
      points.push({ x:px, y:py });
      const stretch = 1 + Math.sin(Math.PI*p)*.1;
      return { offset:p, transform:`translate(${px}px,${py}px) scale(${(start.a+(scaleX-start.a)*r)*stretch},${start.d+(scaleY-start.d)*r})` };
    });
    const animation = light.animate(frames, { duration:260, easing:'linear' });
    flights.set(light, { animation, points });
  }
  function refresh(instant = false) { all('.prism-segments,.segbar').forEach(strip => bubble(strip, instant)); }
  function paintMode() {
    app.dataset.uiMode = mode;
    document.getElementById('prism-advanced-button').hidden = mode !== 'advanced';
    all('[data-ui-mode]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.uiMode === mode)));
  }
  function sync(name, instant = false, route) {
    const nvidia = name === 'settings' && route === 'nvidia';
    if (stats.includes(name)) lastStats = name;
    if (advanced.includes(name) || nvidia) { lastAdvanced = nvidia ? 'nvidia' : name; mode = 'advanced'; }
    const workspace = stats.includes(name) ? 'stats' : advanced.includes(name) || nvidia ? 'advanced' : name === 'settings' ? 'settings' : 'play';
    app.dataset.workspace = workspace;
    app.dataset.scriptTools = String(name === 'scripts' || name === 'builder');
    app.dataset.graphicsTools = String(name === 'gpu' || nvidia);
    app.dataset.graphicsNvidia = String(nvidia);
    paintMode();
    document.getElementById('prism-stats-context').hidden = workspace !== 'stats';
    document.getElementById('prism-advanced-context').hidden = workspace !== 'advanced';
    document.getElementById('prism-script-tabs').hidden = name !== 'scripts' && name !== 'builder';
    document.getElementById('prism-graphics-tabs').hidden = name !== 'gpu' && !nvidia;
    document.querySelector('[data-tab="gpu"]').setAttribute('aria-selected', String(name === 'gpu' || nvidia));
    document.querySelector('[data-tab="settings"]').setAttribute('aria-selected', String(name === 'settings' && !nvidia));
    all('#prism-graphics-tabs > button').forEach(button => button.setAttribute('aria-selected', String(nvidia ? button.dataset.settingsSub === 'nvidia' : button.dataset.shellTab === 'gpu')));
    all('[data-workspace]').filter(b => b.tagName === 'BUTTON').forEach(button => button.setAttribute('aria-selected', String(button.dataset.workspace === workspace)));
    document.getElementById('prism-scripts-button').setAttribute('aria-selected', String(name === 'scripts' || name === 'builder'));
    document.getElementById('prism-saved-scripts').setAttribute('aria-selected', String(name === 'scripts'));
    refresh(instant);
  }
  function apply(ui) {
    mode = ui.ui_mode === 'advanced' ? 'advanced' : 'simple';
    paintMode(); refresh(true);
  }
  async function changeMode(next) {
    if (modeBusy || mode === next) return;
    const old = mode;
    if (next === 'simple' && app.dataset.workspace === 'advanced' && !(await selectTab('launcher'))) return;
    modeBusy = true; mode = next; paintMode(); refresh();
    const note = document.getElementById('prism-mode-status');
    note.textContent = 'Saving workspace…';
    try {
      await api('/api/prefs', { ui_mode:next });
      prefsNow.ui_mode = next;
      note.textContent = next === 'simple' ? 'Simple · Play and Stats.' : 'Advanced · all tools available.';
    } catch (error) {
      mode = old; paintMode(); refresh(true);
      note.textContent = 'Could not save workspace. Try again.';
    } finally { modeBusy = false; }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.uiMode) changeMode(button.dataset.uiMode);
    else if (button.dataset.workspace) {
      const target = button.dataset.workspace === 'stats' ? lastStats : lastAdvanced;
      selectTab(target === 'nvidia' ? 'settings' : target, target === 'nvidia' ? 'nvidia' : undefined).then(ok => {
        if (ok && target === 'nvidia') setSettingsSub('nvidia');
      });
    }
    else if (button.dataset.shellTab) {
      selectTab(button.dataset.shellTab, button.dataset.settingsSub).then(ok => {
        if (ok && button.dataset.settingsSub) setSettingsSub(button.dataset.settingsSub);
      });
    }
  });
  document.querySelector('.prism-mode').addEventListener('keydown', event => {
    const buttons = all('.prism-mode > button'), at = buttons.indexOf(event.target);
    if (at < 0 || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    buttons[event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - at].focus();
  });
  // Resizing only measures at the event boundary, never during the flight.
  new ResizeObserver(() => refresh(true)).observe(app);
  document.addEventListener('visibilitychange', () => { if (document.hidden) all('.prism-bubble,.seg-thumb').forEach(b => b.getAnimations().forEach(a => a.cancel())); else refresh(true); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => refresh(true));
  window.PrismShell = { sync, applyPrefs:apply, refresh, moveSegment:bubble, get mode() { return mode; } };
  apply(typeof prefsNow === 'object' ? prefsNow : {});
  sync(typeof activeTab === 'string' ? activeTab : 'launcher', true);
})();
