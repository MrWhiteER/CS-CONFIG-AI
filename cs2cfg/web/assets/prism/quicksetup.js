/* One explicit write, three real outcomes. No settings are applied on selection. */
(() => {
  'use strict';
  const root = document.getElementById('prism-quicksetup');
  if (!root) return;
  const app = document.getElementById('prism-app');
  const button = document.getElementById('quick-setup');
  const label = document.getElementById('quick-button-label');
  const note = document.getElementById('quick-status');
  const strip = document.getElementById('quick-intents');
  const choices = [...strip.querySelectorAll('button')];
  const rows = [...root.querySelectorAll('[data-part]')];
  const captions = {competitive:'Less detail. Clear sightlines.', balanced:'Clarity meets atmosphere.', quality:'Every detail. Every shadow.'};
  const idleText = ['Picture and resolution.', 'CS2 driver settings.', 'Same aim both ways.'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let selected = 'balanced', busy = false, inView = true, flushReveal = null;
  const flights = new Set();
  const visible = () => inView && !document.hidden && app.dataset.workspace === 'play' && app.dataset.uiMode === 'simple';
  const motion = () => visible() && !reduce.matches && document.documentElement.dataset.prismInput !== 'keyboard';
  function cancelMotion() { flights.forEach(a => a.cancel()); flights.clear(); }
  function visibility() {
    root.dataset.visible = String(visible());
    if (!motion()) { flushReveal?.(); cancelMotion(); }
  }
  function setPart(row, state, text) {
    row.dataset.state = state;
    row.querySelector('.quick-part-status').textContent = {idle:'Ready',pending:'Waiting',success:'Set',skipped:'Skipped',failed:'Failed',unknown:'Unconfirmed'}[state];
    row.querySelector('.quick-part-text').textContent = text;
  }
  function syncIntent(name) {
    if (busy || !Object.hasOwn(captions,name)) return;
    selected = name;
    choices.forEach(b => {
      const active = b.dataset.quickIntent === name;
      b.setAttribute('aria-selected',String(active)); b.tabIndex = active ? 0 : -1;
    });
    document.getElementById('quick-choice').textContent = captions[name];
    window.PrismShell?.refresh();
  }
  function choose(name) {
    if (busy || !Object.hasOwn(captions,name)) return;
    if (selected !== name) {
      cancelMotion(); root.dataset.state = 'idle';
      rows.forEach((row,i) => setPart(row,'idle',idleText[i]));
      label.textContent = 'Auto setup';
      note.textContent = name[0].toUpperCase() + name.slice(1) + ' selected. Press Auto setup to apply it.';
    }
    // The existing quiet path remembers the choice without applying a profile.
    chooseIntent(name,true);
    syncIntent(name);
  }
  strip.addEventListener('click', e => {
    const target = e.target.closest('[data-quick-intent]');
    if (target) choose(target.dataset.quickIntent);
  });
  strip.addEventListener('keydown', e => {
    const at = choices.indexOf(e.target);
    if (busy || at < 0 || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (at + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
    choose(choices[next].dataset.quickIntent); choices[next].focus();
  });
  function reveal(parts) {
    const outcomes = rows.map(row => {
      const part = parts.find(p => p && p.part === row.dataset.part);
      return {row, state:!part || typeof part.ok !== 'boolean' ? 'failed' : part.skipped ? 'skipped' : part.ok ? 'success' : 'failed',
        text:typeof part?.text === 'string' && part.text.trim() ? part.text : 'No result received. Run Auto setup again.'};
    });
    const paint = (outcome, animate) => {
      setPart(outcome.row,outcome.state,outcome.text);
      if (!animate) return;
      const animation = outcome.row.querySelector('.quick-icon-fill').animate([
        {transform:'scaleY(.14)',opacity:0}, {transform:'scaleY(1)',opacity:1}
      ],{duration:180,easing:'cubic-bezier(.23,1,.32,1)'});
      flights.add(animation);
      const done = () => flights.delete(animation);
      animation.addEventListener('finish',done,{once:true}); animation.addEventListener('cancel',done,{once:true});
    };
    if (!motion()) { outcomes.forEach(outcome => paint(outcome,false)); return Promise.resolve(outcomes); }
    return new Promise(resolve => {
      const timers = [];
      const finish = () => { timers.forEach(clearTimeout); flushReveal = null; resolve(outcomes); };
      flushReveal = () => { outcomes.forEach(outcome => paint(outcome,false)); cancelMotion(); finish(); };
      // The returned work is already done: a short, non-uniform wave explains it.
      outcomes.forEach((outcome,i) => timers.push(setTimeout(() => paint(outcome,true),[0,70,120][i])));
      timers.push(setTimeout(finish,300));
    });
  }
  async function run() {
    if (busy) return;
    if (document.getElementById('prism-simple')?.getAttribute('aria-busy') === 'true') {
      note.textContent = 'A game option is being saved. Wait for it to finish, then try Auto setup.'; return;
    }
    if (typeof profileApplyBusy !== 'undefined' && profileApplyBusy) {
      note.textContent = 'A profile is being applied. Wait for it to finish, then try Auto setup.'; return;
    }
    busy = true; button.disabled = true; choices.forEach(b => b.disabled = true);
    cancelMotion(); root.dataset.state = 'busy'; root.setAttribute('aria-busy','true');
    label.textContent = 'Setting up…';
    note.textContent = 'Setting up ' + selected[0].toUpperCase() + selected.slice(1) + '. Waiting for results…';
    rows.forEach(row => setPart(row,'pending','Waiting for result.'));
    const appliedIntent = selected;
    let reply;
    try {
      try { reply = await api('/api/quicksetup',{intent:appliedIntent}); }
      catch (error) {
        // api() rejects ok:false, including valid partial success responses.
        if (Array.isArray(error.data?.parts)) reply = error.data;
        else throw error;
      }
      if (!Array.isArray(reply?.parts)) throw new Error('No setup results were returned.');
      const outcomes = await reveal(reply.parts);
      const failed = outcomes.some(p => p.state === 'failed');
      root.dataset.state = reply.running ? 'running' : failed || reply.ok !== true ? 'failed' : 'done';
      const title = appliedIntent[0].toUpperCase() + appliedIntent.slice(1);
      note.textContent = reply.running ? 'CS2 is running. Close CS2 and run Auto setup again so every setting can be saved.' :
        failed || reply.ok !== true ? 'Some settings need attention. Check the results, then run Auto setup again.' :
        title + ' setup complete.' + (outcomes.some(p => p.state === 'skipped') ? ' Skipped parts were left as they are.' : ' You are ready to play.');
    } catch (error) {
      root.dataset.state = 'error';
      rows.forEach(row => setPart(row,'unknown','No result received.'));
      let reason = error?.message || 'The connection was lost.';
      if (/failed to fetch|networkerror|load failed/i.test(reason)) reason = 'The connection was lost.';
      else if (/JSON|No setup results/i.test(reason)) reason = 'The app did not return setup results.';
      else if (/^HTTP \d+$/i.test(reason)) reason = 'The app could not finish the request.';
      note.textContent = 'Could not confirm setup. ' + reason + ' Some changes may have been saved. Check the connection, then try again.';
    } finally {
      root.setAttribute('aria-busy','false'); busy = false;
      button.disabled = false; choices.forEach(b => b.disabled = false);
      label.textContent = root.dataset.state === 'done' ? 'Set up again' : root.dataset.state === 'idle' ? 'Auto setup' : 'Try Auto setup again';
      // A different profile may have been selected elsewhere while this ran.
      syncIntent(typeof intent === 'string' ? intent : selected);
      globalThis.PrismSimple?.refresh();
    }
  }
  button.addEventListener('click',run);
  new MutationObserver(visibility).observe(app,{attributes:true,attributeFilter:['data-workspace','data-ui-mode']});
  new IntersectionObserver(entries => { inView = entries[entries.length - 1].isIntersecting; visibility(); }).observe(root);
  document.addEventListener('visibilitychange',visibility);
  document.addEventListener('keydown',() => { flushReveal?.(); cancelMotion(); },true);
  reduce.addEventListener('change',visibility);
  window.PrismQuickSetup = Object.freeze({syncIntent});
  syncIntent(typeof intent === 'string' ? intent : 'balanced');
  rows.forEach((row,i) => setPart(row,'idle',idleText[i])); visibility();
})();
