/* Workshop: pick a map, then a mode (Utility training, 5v5 vs bots, or one
   of your own uploaded .vcfg modes), then Go. Keys and settings only last
   while on that map and go back on leaving. */
(() => {
  const root = () => document.getElementById('workshop-root');
  let data = null, listening = null, pickedMap = '', pickedMode = '', search = '';
  const yes = v => v ? 'true' : 'false';

  async function call(body) {
    const d = await api('/api/workshop', body || {});
    if (d && d.ok === false) throw new Error(d.error || 'Something went wrong.');
    data = d;
    if (pickedMode && !data.modes[pickedMode]) pickedMode = '';
    paint();
    return d;
  }

  // Map pictures and icons from github.com/MurkyYT/cs2-map-icons. Without
  // the internet: CS2's own picture (/map-art/), then the app's drawn art.
  const mapInfo = id => (data.maps.find(m => m.id === id) || {id});
  function mapPicture(id) {
    const m = mapInfo(id);
    const local = "'/map-art/" + esc(id) + ".png'";
    return '<img class="ws-map-pic" src="' + esc(m.picture || '/map-art/' + id + '.png') + '" alt="" loading="lazy" decoding="async" ' +
      'onerror="if(!this.dataset.f){this.dataset.f=1;this.src=' + (m.picture ? local : "'assets/maps/" + esc(id) + ".webp'") +
      '}else if(this.dataset.f==1){this.dataset.f=2;this.src=\'assets/maps/' + esc(id) + '.webp\'}else{this.src=\'assets/maps/fallback.webp\';this.onerror=null}">';
  }
  function mapLogo(id) {
    const m = mapInfo(id);
    return m.icon ? '<img class="ws-map-logo" src="' + esc(m.icon) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '';
  }
  const mapName = id => (data.maps.find(m => m.id === id) || {}).name || id;

  function sessionLine(s) {
    if (!s) return '';
    const mode = data.modes[s.mode] || {icon: '📄', name: s.mode};
    const text = {launching: 'Starting CS2…', go: 'Switch to CS2, the map loads by itself',
                  loading: 'Loading map…' + (data.apply_key ? ' (stuck? press ' + data.apply_key + ' in CS2)' : ''),
                  on_map: 'Ready. Leave the map and your keys go back'}[s.phase] || '';
    return '<div class="ws-live" title="Workshop session running">' + mapLogo(s.map) + '<span>' + mode.icon + ' ' + esc(mode.name) + ' · ' + esc(mapName(s.map)) + '</span>' +
      '<span class="sub">' + esc(text) + '</span>' +
      '<button class="btn small" type="button" data-ws="stop" title="Cancel the session (your keys still come back when you leave the map)">✕</button></div>';
  }

  function mapCards() {
    const words = search.trim().toLowerCase();
    const shown = data.maps.filter(m => !words || m.name.toLowerCase().includes(words) || m.id.includes(words));
    if (!shown.length) return '<p class="sub">🔍 ∅</p>';
    return shown.map(m =>
      '<div class="ws-map-wrap"><button type="button" class="ws-map' + (m.id === pickedMap ? ' on' : '') + '" data-ws-map="' + esc(m.id) +
      '" aria-pressed="' + yes(m.id === pickedMap) + '" title="Practise on ' + esc(m.name) + '">' + mapPicture(m.id) +
      '<span class="ws-map-name">' + mapLogo(m.id) + esc(m.name) + '</span></button>' +
      '<button type="button" class="ws-star' + (m.star ? ' on' : '') + '" data-ws-star="' + esc(m.id) + '" data-on="' + yes(!m.star) +
      '" aria-pressed="' + yes(!!m.star) + '" title="' + (m.star ? 'Unstar' : 'Star: keep on top') + '">' + (m.star ? '★' : '☆') + '</button></div>').join('');
  }

  function mapGrid() {
    return '<div class="ws-search"><span title="Search maps by name">🔍</span><input type="search" data-ws-search placeholder="Search maps" value="' +
      esc(search) + '" aria-label="Search maps"></div><div class="ws-maps">' + mapCards() + '</div>';
  }

  function options(mode, list) {
    if (!list.length) return '';
    const one = o => {
      if (o.kind === 'toggle') {
        return '<button type="button" class="btn small ws-toggle' + (o.value ? ' primary' : '') +
          '" data-ws-opt="' + esc(o.id) + '" data-mode="' + mode + '" data-value="' + yes(!o.value) +
          '" aria-pressed="' + yes(o.value) + '" title="' + esc(o.name) + '">' + o.icon + ' ' + esc(o.name) + '</button>';
      }
      return '<div class="ws-row"><span class="ws-icon" title="' + esc(o.name) + '">' + o.icon + '</span>' +
        o.choices.map((c, i) => '<button type="button" class="btn small' + (c === o.value ? ' primary' : '') +
          '" data-ws-opt="' + esc(o.id) + '" data-mode="' + mode + '" data-value=\'' + esc(JSON.stringify(c)) +
          '\' aria-pressed="' + yes(c === o.value) + '" title="' + esc(o.name + ': ' + (o.names ? o.names[i] : String(c))) + '">' +
          esc(o.labels ? o.labels[i] : String(c)) + '</button>').join('') +
        '<span class="sub">' + esc(o.name) + '</span></div>';
    };
    const toggles = list.filter(o => o.kind === 'toggle'), choices = list.filter(o => o.kind !== 'toggle');
    return '<div class="ws-options">' + choices.map(one).join('') +
      '<div class="ws-row">' + toggles.map(one).join('') + '</div></div>';
  }

  function profileRow(mode, m) {
    const current = m.profile ? m.profile.file : '';
    return '<div class="ws-row ws-profile"><span title="Keyboard and mouse profile for this mode, from the Controls tab">⌨️🖱️</span> ' +
      '<select data-ws-profile="' + mode + '"><option value="">— Your normal keys —</option>' +
      (data.profiles || []).map(p => '<option value="' + esc(p.file) + '"' + (p.file === current ? ' selected' : '') + '>' +
        esc(p.name) + '</option>').join('') + '</select>' +
      '<button type="button" class="btn small" data-ws-newprofile="' + mode + '" title="New profile for this">➕</button>' +
      (current ? '<button type="button" class="btn small" data-ws-edit="' + esc(current) + '" title="Change its keys on the Controls tab">✏️</button>' : '') +
      '</div>';
  }

  function keyRows(mode, m) {
    const actions = data.actions.filter(a => m.custom || a.modes.includes(mode));
    return '<div class="ws-binds">' + (m.binds.map((b, i) =>
      '<div class="ws-bind">' +
        '<button type="button" class="btn small ws-key" data-ws-key="' + i + '" data-mode="' + mode + '" title="Press a key or mouse button">⌨️ ' +
          esc(listening && listening.mode === mode && listening.index === i ? '…' : b.label) + '</button>' +
        '<span title="does">→</span>' +
        '<select data-ws-action="' + i + '" data-mode="' + mode + '">' +
          actions.map(a => '<option value="' + a.id + '"' + (a.id === b.action ? ' selected' : '') + '>' +
            a.icon + ' ' + esc(a.name) + '</option>').join('') + '</select>' +
        (b.script ? '<span class="ws-note" title="Your Script Builder script is paused here and comes back when you leave">🧩 ' + esc(b.script) + ' ⏸</span>' : '') +
        '<button type="button" class="btn small" data-ws-remove="' + i + '" data-mode="' + mode + '" title="Remove">🗑️</button>' +
      '</div>').join('') || '<span class="sub">No extra key jobs</span>') + '</div>' +
      '<div class="ws-row"><button type="button" class="btn small" data-ws-add="' + mode + '"' + (data.session ? ' disabled' : '') + ' title="Add a key job">➕ ⌨️</button></div>';
  }

  function modePicker() {
    const tiles = data.order.map(id => {
      const m = data.modes[id];
      return '<span class="ws-mode-wrap"><button type="button" class="ws-mode' + (id === pickedMode ? ' on' : '') +
        '" data-ws-mode="' + esc(id) + '" aria-pressed="' + yes(id === pickedMode) + '" title="' + esc(m.about || m.name) + '"><span class="ws-mode-icon">' + m.icon +
        '</span><span>' + esc(m.name) + '</span></button>' +
        (m.custom ? '<button type="button" class="btn small ws-mode-del" data-ws-delmode="' + esc(id) + '" title="Remove this mode">🗑️</button>' : '') +
        '</span>';
    }).join('');
    return '<div class="ws-head"><button type="button" class="btn small" data-ws="maps" title="Back to the maps">↩ 🗺️</button>' +
      '<span class="ws-picked">' + mapLogo(pickedMap) + esc(mapName(pickedMap)) + '</span></div>' +
      '<div class="ws-modes">' + tiles +
      '<label class="ws-mode ws-upload" title="Your own mode: a .vcfg with the game settings">' +
        '<span class="ws-mode-icon">📤</span><span>Upload .vcfg</span>' +
        '<input type="file" accept=".vcfg,.cfg,text/plain" data-ws-upload hidden></label></div>';
  }

  function modePanel() {
    const m = data.modes[pickedMode];
    if (!m) return '';
    const busy = !!data.session;
    return '<section class="panel ws-card"><h2>' + m.icon + ' ' + esc(m.name) + ' · ' + esc(mapName(pickedMap)) + '</h2>' +
      options(pickedMode, m.options) + profileRow(pickedMode, m) + keyRows(pickedMode, m) +
      (m.problems.length ? '<p class="ws-warn">⚠️ ' + m.problems.map(esc).join('<br>⚠️ ') + '</p>' : '') +
      '<button type="button" class="btn primary ws-go" data-ws-go="' + esc(pickedMode) + '" title="Start: CS2 opens this map with these settings and keys"' +
        (busy || m.problems.length ? ' disabled' : '') + '>▶ Go</button></section>';
  }

  function paint() {
    const host = root();
    if (!host || !data) return;
    host.innerHTML = sessionLine(data.session) +
      (pickedMap ? modePicker() + modePanel() : mapGrid());
  }

  async function saveBinds(mode, binds) {
    await call({action: 'binds', mode, binds: binds.filter(b => b.key).map(b => ({key: b.key, action: b.action}))});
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
    const action = (binds[index] || {}).action || data.actions[0].id;
    binds[index] = {key: code, action};
    try { await saveBinds(mode, binds); } catch (e) { status(e.message, true); paint(); }
  }

  function onKey(e) {
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { stopListening(); call({}).catch(() => {}); return; }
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
      if (b.dataset.wsStar) return await call({action: 'star', map: b.dataset.wsStar, on: b.dataset.on === 'true'});
      if (b.dataset.wsMap) { pickedMap = b.dataset.wsMap; return paint(); }
      if (b.dataset.ws === 'maps') { pickedMap = ''; pickedMode = ''; return paint(); }
      if (b.dataset.wsMode) { pickedMode = b.dataset.wsMode; return paint(); }
      if (b.dataset.wsDelmode) {
        if (pickedMode === b.dataset.wsDelmode) pickedMode = '';
        return await call({action: 'remove_mode', mode: b.dataset.wsDelmode});
      }
      if (b.dataset.wsKey != null) return listen(mode, Number(b.dataset.wsKey));
      if (b.dataset.wsAdd) {
        const m = data.modes[b.dataset.wsAdd];
        const first = data.actions.find(a => m.custom || a.modes.includes(b.dataset.wsAdd));
        m.binds.push({key: '', label: '…', action: first.id});
        return listen(b.dataset.wsAdd, m.binds.length - 1);
      }
      if (b.dataset.wsRemove != null) {
        return await saveBinds(mode, data.modes[mode].binds.filter((_, i) => i !== Number(b.dataset.wsRemove)));
      }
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
        await call({action: 'start', mode: b.dataset.wsGo, map: pickedMap});
      }
    } catch (err) { status(err.message || String(err), true); paint(); }
  });

  // Search filters the cards in place, so the box keeps focus while typing.
  document.addEventListener('input', e => {
    const box = e.target.closest('#workshop-root input[data-ws-search]');
    if (!box) return;
    search = box.value;
    const grid = root().querySelector('.ws-maps');
    if (grid) grid.innerHTML = mapCards();
  });

  document.addEventListener('change', async e => {
    const upload = e.target.closest('#workshop-root input[data-ws-upload]');
    if (upload) {
      const file = upload.files && upload.files[0];
      if (!file) return;
      try {
        if (file.size > 64 * 1024) throw new Error('That file is too big for a mode (64 KB at most).');
        const before = new Set(data.order);
        await call({action: 'upload', name: file.name, text: await file.text()});
        pickedMode = data.order.find(id => !before.has(id)) || pickedMode;
        paint();
      } catch (err) { status(err.message || String(err), true); }
      return;
    }
    const pick = e.target.closest('#workshop-root select[data-ws-profile]');
    if (pick) {
      try { await call({action: 'profile', mode: pick.dataset.wsProfile, file: pick.value}); }
      catch (err) { status(err.message, true); }
      return;
    }
    const s = e.target.closest('#workshop-root select[data-ws-action]');
    if (!s) return;
    const binds = data.modes[s.dataset.mode].binds.slice();
    binds[Number(s.dataset.wsAction)] = {...binds[Number(s.dataset.wsAction)], action: s.value};
    try { await saveBinds(s.dataset.mode, binds); } catch (err) { status(err.message, true); }
  });

  // Load when the tab opens; follow a running session while it is open.
  const tab = document.querySelector('.tabs .tab[data-tab="workshop"]');
  let timer = null;
  function follow() {
    const open = tab && tab.getAttribute('aria-selected') === 'true';
    clearInterval(timer); timer = null;
    if (!open) { stopListening(); return; }
    call({}).then(d => { if (d.session) { pickedMap = d.session.map; pickedMode = d.session.mode; paint(); } })
      .catch(err => status(err.message, true));
    timer = setInterval(() => { if (data && data.session && !listening) call({}).catch(() => {}); }, 3000);
  }
  if (tab) {
    new MutationObserver(follow).observe(tab, {attributes: true, attributeFilter: ['aria-selected']});
    follow();
  }
})();
