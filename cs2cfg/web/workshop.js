/* Workshop: one button for a practice map that is set up and ready.
   Utility training or 5v5 against bots; a few keys get a Workshop job
   only while on that map and go back on leaving. */
(() => {
  const root = () => document.getElementById('workshop-root');
  let data = null, listening = null;
  const MODES = [
    {id: 'utility', icon: '💣', name: 'Utility training'},
    {id: '5v5', icon: '⚔️', name: '5v5 vs bots'},
  ];
  const yes = v => v ? 'true' : 'false';

  function options(mode, list) {
    const toggles = list.filter(o => o.kind === 'toggle'), choices = list.filter(o => o.kind !== 'toggle');
    return '<div class="ws-options">' + choices.map(one).join('') +
      '<div class="ws-row">' + toggles.map(one).join('') + '</div></div>';
    function one(o) {
      if (o.kind === 'toggle') {
        return '<button type="button" class="btn small ws-toggle' + (o.value ? ' primary' : '') +
          '" data-ws-opt="' + esc(o.id) + '" data-mode="' + mode + '" data-value="' + yes(!o.value) +
          '" aria-pressed="' + yes(o.value) + '" title="' + esc(o.name) + '">' + o.icon + ' ' + esc(o.name) + '</button>';
      }
      return '<div class="ws-row" title="' + esc(o.name) + '"><span class="ws-icon">' + o.icon + '</span>' +
        o.choices.map((c, i) => '<button type="button" class="btn small' + (c === o.value ? ' primary' : '') +
          '" data-ws-opt="' + esc(o.id) + '" data-mode="' + mode + '" data-value=\'' + esc(JSON.stringify(c)) +
          '\' aria-pressed="' + yes(c === o.value) + '">' + esc(o.labels ? o.labels[i] : String(c)) + '</button>').join('') +
        '<span class="sub">' + esc(o.name) + '</span></div>';
    }
  }

  function profileRow(mode, m) {
    const list = data.profiles || [];
    const current = m.profile ? m.profile.file : '';
    return '<div class="ws-row ws-profile" title="Keyboard and mouse profile from the Controls tab">⌨️🖱️ ' +
      '<select data-ws-profile="' + mode + '"><option value="">— Your normal keys —</option>' +
      list.map(p => '<option value="' + esc(p.file) + '"' + (p.file === current ? ' selected' : '') + '>' +
        esc(p.name) + '</option>').join('') + '</select>' +
      '<button type="button" class="btn small" data-ws-newprofile="' + mode + '" title="New profile for this">➕</button>' +
      (current ? '<button type="button" class="btn small" data-ws-edit="' + esc(current) + '" title="Change its keys on the Controls tab">✏️</button>' : '') +
      '</div>';
  }

  async function call(body) {
    const d = await api('/api/workshop', body || {});
    if (d && d.ok === false) throw new Error(d.error || 'Something went wrong.');
    data = d; paint();
    return d;
  }

  function sessionLine(s) {
    if (!s) return '';
    const mode = MODES.find(m => m.id === s.mode) || MODES[0];
    const map = (data.maps.find(m => m.id === s.map) || {}).name || s.map;
    const text = {launching: 'Starting CS2…', go: 'Switch to CS2, the map loads by itself',
                  loading: 'Loading map…' + (data.apply_key ? ' (stuck? press ' + data.apply_key + ' in CS2)' : ''),
                  on_map: 'Ready. Leave the map and your keys go back'}[s.phase] || '';
    return '<div class="ws-live"><span>' + mode.icon + ' ' + esc(mode.name) + ' · ' + esc(map) + '</span>' +
      '<span class="sub">' + esc(text) + '</span>' +
      '<button class="btn small" type="button" data-ws="stop" title="Cancel">✕</button></div>';
  }

  function card(mode) {
    const m = data.modes[mode.id];
    const actions = data.actions.filter(a => a.modes.includes(mode.id));
    const maps = data.maps.map(x => '<button type="button" class="btn small' + (x.id === m.map ? ' primary' : '') +
      '" data-ws-map="' + esc(x.id) + '" data-mode="' + mode.id + '" aria-pressed="' + (x.id === m.map) + '">' +
      esc(x.name) + '</button>').join('');
    const binds = m.binds.map((b, i) =>
      '<div class="ws-bind">' +
        '<button type="button" class="btn small ws-key" data-ws-key="' + i + '" data-mode="' + mode.id + '" title="Press a key or mouse button">⌨️ ' +
          esc(listening && listening.mode === mode.id && listening.index === i ? '…' : b.label) + '</button>' +
        '<span aria-hidden="true">→</span>' +
        '<select data-ws-action="' + i + '" data-mode="' + mode.id + '">' +
          actions.map(a => '<option value="' + a.id + '"' + (a.id === b.action ? ' selected' : '') + '>' +
            a.icon + ' ' + esc(a.name) + '</option>').join('') + '</select>' +
        (b.script ? '<span class="ws-note" title="Your Script Builder script is paused here and comes back when you leave">🧩 ' + esc(b.script) + ' ⏸</span>' : '') +
        '<button type="button" class="btn small" data-ws-remove="' + i + '" data-mode="' + mode.id + '" title="Remove">🗑️</button>' +
      '</div>').join('');
    const level = options(mode.id, m.options);
    const busy = !!data.session;
    return '<section class="panel ws-card">' +
      '<h2>' + mode.icon + ' ' + esc(mode.name) + '</h2>' +
      '<div class="ws-row ws-maps">🗺️ ' + maps + '</div>' + level +
      profileRow(mode.id, m) +
      '<div class="ws-binds">' + (binds || '<span class="sub">No extra key jobs</span>') + '</div>' +
      '<div class="ws-row"><button type="button" class="btn small" data-ws-add="' + mode.id + '"' + (busy ? ' disabled' : '') + ' title="Add a key swap">➕ ⌨️</button></div>' +
      (m.problems.length ? '<p class="ws-warn">⚠️ ' + m.problems.map(esc).join('<br>⚠️ ') + '</p>' : '') +
      '<button type="button" class="btn primary ws-go" data-ws-go="' + mode.id + '"' +
        (busy || m.problems.length ? ' disabled' : '') + '>▶ Go</button>' +
    '</section>';
  }

  function paint() {
    const host = root();
    if (!host || !data) return;
    host.innerHTML = sessionLine(data.session) +
      '<div class="ws-grid">' + MODES.map(card).join('') + '</div>';
  }

  async function saveBinds(mode, binds) {
    await call({action: 'binds', mode, binds: binds.map(b => ({key: b.key, action: b.action}))});
  }

  function stopListening() {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('mousedown', onMouse, true);
    listening = null;
  }

  async function takeKey(code) {
    const {mode, index} = listening;
    stopListening();
    const binds = data.modes[mode].binds.slice();
    const action = (binds[index] || {}).action || data.actions.find(a => a.modes.includes(mode)).id;
    binds[index] = {key: code, action};
    try { await saveBinds(mode, binds); } catch (e) { status(e.message, true); paint(); }
  }

  function onKey(e) {
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { stopListening(); paint(); return; }
    takeKey(e.code);
  }

  function onMouse(e) {
    const name = {1: 'mouse3', 3: 'mouse4', 4: 'mouse5'}[e.button];
    if (!name) return;   // left and right click stay clicks
    e.preventDefault(); e.stopPropagation();
    takeKey(name);
  }

  function listen(mode, index) {
    stopListening();
    listening = {mode, index};
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    paint();
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('#workshop-root button');
    if (!b) return;
    const mode = b.dataset.mode;
    try {
      if (b.dataset.wsKey != null) return listen(mode, Number(b.dataset.wsKey));
      if (b.dataset.wsAdd) {
        const m = data.modes[b.dataset.wsAdd];
        m.binds.push({key: '', label: '…', action: data.actions.find(a => a.modes.includes(b.dataset.wsAdd)).id});
        return listen(b.dataset.wsAdd, m.binds.length - 1);
      }
      if (b.dataset.wsRemove != null) {
        const binds = data.modes[mode].binds.filter((_, i) => i !== Number(b.dataset.wsRemove));
        return await saveBinds(mode, binds);
      }
      if (b.dataset.wsMap) { data.modes[mode].map = b.dataset.wsMap; return paint(); }
      if (b.dataset.wsOpt) return await call({action: 'option', mode, option: b.dataset.wsOpt, value: JSON.parse(b.dataset.value)});
      if (b.dataset.wsNewprofile) return await call({action: 'new_profile', mode: b.dataset.wsNewprofile});
      if (b.dataset.wsEdit) {
        const tab = document.querySelector('.tabs .tab[data-tab="keyboard"]');
        if (tab) tab.click();
        status('⌨️ Pick "' + ((data.profiles.find(p => p.file === b.dataset.wsEdit) || {}).name || '') + '" on Controls to change its keys');
        return;
      }
      if (b.dataset.ws === 'stop') return await call({action: 'stop'});
      if (b.dataset.wsGo) {
        b.disabled = true;
        await call({action: 'start', mode: b.dataset.wsGo, map: data.modes[b.dataset.wsGo].map});
      }
    } catch (err) { status(err.message || String(err), true); paint(); }
  });

  document.addEventListener('change', async e => {
    const pick = e.target.closest('#workshop-root select[data-ws-profile]');
    if (pick) {
      try { await call({action: 'profile', mode: pick.dataset.wsProfile, file: pick.value}); }
      catch (err) { status(err.message, true); }
      return;
    }
    const s = e.target.closest('#workshop-root select[data-ws-action]');
    if (!s) return;
    const mode = s.dataset.mode;
    const binds = data.modes[mode].binds.slice();
    binds[Number(s.dataset.wsAction)] = {...binds[Number(s.dataset.wsAction)], action: s.value};
    try { await saveBinds(mode, binds.filter(b => b.key)); } catch (err) { status(err.message, true); }
  });

  // Load when the tab opens; follow a running session while it is open.
  const tab = document.querySelector('.tabs .tab[data-tab="workshop"]');
  let timer = null;
  function follow() {
    const open = tab && tab.getAttribute('aria-selected') === 'true';
    clearInterval(timer); timer = null;
    if (!open) { stopListening(); return; }
    call({}).catch(err => status(err.message, true));
    timer = setInterval(() => { if (data && data.session && !listening) call({}).catch(() => {}); }, 3000);
  }
  if (tab) {
    new MutationObserver(follow).observe(tab, {attributes: true, attributeFilter: ['aria-selected']});
    follow();
  }
})();
