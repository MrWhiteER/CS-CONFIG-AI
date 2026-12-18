/* Workshop: pick a map, then a mode (Utility training, 5v5 vs bots, or one
   of your own uploaded .vcfg modes), then Go. Keys and settings only last
   while on that map and go back on leaving. */
(() => {
  const root = () => document.getElementById('workshop-root');
  let data = null, listening = null, pickedMap = '', pickedMode = '', search = '';
  const yes = v => v ? 'true' : 'false';
  const icon = (name, label) => PrismIcons.icon(name, label);
  const modeIcon = (id, label) => icon(id === 'utility' ? 'grenade' : id === '5v5' ? 'team' : 'file', label);
  const optionIcons = {infinite_ammo:'infinity',grenade_path:'path',impacts:'target',buy_anywhere:'cart',respawn:'refresh',bots:'bot',bots_still:'pause',round_minutes:'clock',difficulty:'bot',team:'shield',rounds:'number',overtime:'add',money:'coins',freeze:'pause',warmup:'speed',friendly_fire:'target'};
  let busy = false, saving = 0;

  async function call(body) {
    const mutation = !!body?.action;
    const focused = mutation && root().contains(document.activeElement) ? document.activeElement : null;
    const locked = mutation ? [...root().querySelectorAll('button,input,select')].filter(el => !el.disabled) : [];
    if(mutation) { saving++;root().setAttribute('aria-busy','true');locked.forEach(el=>el.disabled=true); }
    try {
      const d = await api('/api/workshop', body || {});
      if (d && d.ok === false) throw new Error(d.error || 'Something went wrong.');
      const changed = JSON.stringify(data) !== JSON.stringify(d);
      data = d;
      if (pickedMode && !data.modes[pickedMode]) pickedMode = '';
      if (changed) paint(focused);
      return d;
    } finally {
      if(mutation) {
        saving--;root().setAttribute('aria-busy',yes(saving>0));locked.forEach(el=>{if(el.isConnected)el.disabled=false;});
        if(focused?.isConnected&&document.activeElement===document.body&&!root().closest('.hidden'))focused.focus({preventScroll:true});
      }
    }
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
    const mode = data.modes[s.mode] || {name: s.mode};
    const text = {launching: 'Starting CS2…', go: 'Switch to CS2, the map loads by itself',
                  loading: 'Loading map…' + (data.apply_key ? ' (stuck? press ' + data.apply_key + ' in CS2)' : ''),
                  on_map: 'Ready. Leave the map and your keys go back'}[s.phase] || '';
    return '<div class="ws-live" role="status">' + modeIcon(s.mode, 'Workshop session running') + '<span>' + esc(mode.name) + ' · ' + esc(mapName(s.map)) + '</span>' +
      '<span class="sub">' + esc(text) + '</span>' +
      '<button class="btn small" type="button" data-ws="stop" title="Stop the session; your keys return when you leave the map">' + icon('close','Stop the session') + '</button></div>';
  }

  function mapCards() {
    const words = search.trim().toLowerCase();
    const shown = data.maps.filter(m => !words || m.name.toLowerCase().includes(words) || m.id.includes(words));
    if (!shown.length) return '<p class="sub ws-empty">' + icon('search','No matching maps') + 'No maps match. Try another name.</p>';
    return shown.map(m =>
      '<div class="ws-map-wrap"><button type="button" class="ws-map' + (m.id === pickedMap ? ' on' : '') + '" data-ws-map="' + esc(m.id) +
      '" aria-pressed="' + yes(m.id === pickedMap) + '" title="Practise on ' + esc(m.name) + '">' + mapPicture(m.id) +
      '<span class="ws-map-name">' + mapLogo(m.id) + esc(m.name) + '</span></button>' +
      '<button type="button" class="ws-star' + (m.star ? ' on' : '') + '" data-ws-star="' + esc(m.id) + '" data-on="' + yes(!m.star) +
      '" aria-pressed="' + yes(!!m.star) + '" title="' + (m.star ? 'Remove from favorites' : 'Favorite: keep this map on top') + '">' + icon('star',m.star ? 'Remove from favorites' : 'Favorite: keep this map on top') + '</button></div>').join('');
  }

  function mapGrid() {
    return '<div class="ws-search">' + icon('search','Search maps by name') + '<input type="search" data-ws-search placeholder="Search maps" value="' +
      esc(search) + '" aria-label="Search maps"></div><div class="ws-maps">' + mapCards() + '</div>';
  }

  function options(mode, list) {
    if (!list.length) return '';
    const one = o => {
      if (o.kind === 'toggle') {
        return '<button type="button" class="btn small ws-toggle' + (o.value ? ' primary' : '') +
          '" data-ws-opt="' + esc(o.id) + '" data-mode="' + mode + '" data-value="' + yes(!o.value) +
          '" aria-pressed="' + yes(o.value) + '" title="' + esc(o.name) + '">' + icon(optionIcons[o.id] || 'settings',o.name) + ' ' + esc(o.name) + '</button>';
      }
      return '<div class="ws-row ws-choice"><span class="ws-option-label">' + icon(optionIcons[o.id] || 'settings',o.name) + esc(o.name) + '</span><div class="ws-values" role="group" aria-label="' + esc(o.name) + '">' +
        o.choices.map((c, i) => '<button type="button" class="btn small' + (c === o.value ? ' primary' : '') +
          '" data-ws-opt="' + esc(o.id) + '" data-mode="' + mode + '" data-value=\'' + esc(JSON.stringify(c)) +
          '\' aria-pressed="' + yes(c === o.value) + '" title="' + esc(o.name + ': ' + (o.names ? o.names[i] : String(c))) + '">' +
          esc(o.names ? o.names[i] : String(c)) + '</button>').join('') + '</div></div>';
    };
    const toggles = list.filter(o => o.kind === 'toggle'), choices = list.filter(o => o.kind !== 'toggle');
    return '<div class="ws-options">' + choices.map(one).join('') +
      '<div class="ws-row">' + toggles.map(one).join('') + '</div></div>';
  }

  function profileRow(mode, m) {
    const current = m.profile ? m.profile.file : '';
    return '<div class="ws-row ws-profile">' + icon('keyboard','Keyboard and mouse profile from Controls') +
      '<select aria-label="Keyboard and mouse profile" data-ws-profile="' + mode + '"><option value="">Your normal keys</option>' +
      (data.profiles || []).map(p => '<option value="' + esc(p.file) + '"' + (p.file === current ? ' selected' : '') + '>' +
        esc(p.name) + '</option>').join('') + '</select>' +
      '<button type="button" class="btn small" data-ws-newprofile="' + mode + '" title="New Controls profile for this mode">' + icon('add','New Controls profile for this mode') + '</button>' +
      (current ? '<button type="button" class="btn small" data-ws-edit="' + esc(current) + '" title="Change its keys on the Controls tab">' + icon('edit','Change this profile in Controls') + '</button>' : '') +
      '</div>';
  }

  function keyRows(mode, m) {
    const actions = data.actions.filter(a => m.custom || a.modes.includes(mode));
    return '<div class="ws-binds">' + (m.binds.map((b, i) =>
      '<div class="ws-bind">' +
        '<button type="button" class="btn small ws-key" data-ws-key="' + i + '" data-mode="' + mode + '" title="Press a key or mouse button; Escape cancels">' + icon('keyboard','Set a key or mouse button; Escape cancels') +
          esc(listening && listening.mode === mode && listening.index === i ? '…' : b.label) + '</button>' +
        icon('right','This key performs the selected action') +
        '<select aria-label="Action for key ' + (i+1) + '" data-ws-action="' + i + '" data-mode="' + mode + '">' +
          actions.map(a => '<option value="' + a.id + '"' + (a.id === b.action ? ' selected' : '') + '>' +
            esc(a.name) + '</option>').join('') + '</select>' +
        (b.script ? '<span class="ws-note">' + icon('pause','Your Script Builder script returns when you leave') + esc(b.script) + '</span>' : '') +
        '<button type="button" class="btn small" data-ws-remove="' + i + '" data-mode="' + mode + '" title="Remove this key job">' + icon('trash','Remove this key job') + '</button>' +
      '</div>').join('') || '<span class="sub">No extra key jobs</span>') + '</div>' +
      '<div class="ws-row"><button type="button" class="btn small" data-ws-add="' + mode + '"' + (data.session ? ' disabled' : '') + ' title="Add a key job">' + icon('add','Add a key job') + 'Add key</button></div>';
  }

  function modePicker() {
    const tiles = data.order.map(id => {
      const m = data.modes[id];
      return '<span class="ws-mode-wrap"><button type="button" class="ws-mode' + (id === pickedMode ? ' on' : '') +
        '" data-ws-mode="' + esc(id) + '" aria-pressed="' + yes(id === pickedMode) + '" title="' + esc(m.about || m.name) + '"><span class="ws-mode-icon">' + modeIcon(id,m.about || m.name) +
        '</span><span>' + esc(m.name) + '</span></button>' +
        (m.custom ? '<button type="button" class="btn small ws-mode-del" data-ws-delmode="' + esc(id) + '" title="Remove this mode">' + icon('trash','Remove this uploaded mode') + '</button>' : '') +
        '</span>';
    }).join('');
    return '<div class="ws-head"><button type="button" class="btn small" data-ws="maps" title="Back to the maps">' + icon('left','Back to the maps') + 'Maps</button>' +
      '<span class="ws-picked">' + mapLogo(pickedMap) + esc(mapName(pickedMap)) + '</span></div>' +
      '<div class="ws-modes">' + tiles +
      '<button type="button" class="ws-mode ws-upload" data-ws="upload" title="Upload a .vcfg with your game settings">' +
        '<span class="ws-mode-icon">' + icon('upload','Upload a .vcfg with your game settings') + '</span><span>Upload .vcfg</span></button>' +
        '<input type="file" accept=".vcfg,.cfg,text/plain" data-ws-upload hidden></div>';
  }

  function modePanel() {
    const m = data.modes[pickedMode];
    if (!m) return '';
    const busy = !!data.session;
    return '<section class="panel ws-card"><h2>' + modeIcon(pickedMode,m.name) + esc(m.name) + ' · ' + esc(mapName(pickedMap)) + '</h2>' +
      options(pickedMode, m.options) + profileRow(pickedMode, m) + keyRows(pickedMode, m) +
      (m.problems.length ? '<p class="ws-warn" role="alert">' + icon('warning','Resolve these key conflicts before starting') + m.problems.map(esc).join('<br>') + '</p>' : '') +
      '<button type="button" class="btn primary ws-go" data-ws-go="' + esc(pickedMode) + '" title="Start: CS2 opens this map with these settings and keys"' +
        (busy || m.problems.length ? ' disabled' : '') + '>' + icon('play','Start this Workshop session') + 'Go</button></section>';
  }

  function paint(focusHint) {
    const host = root();
    if (!host || !data) return;
    const active = host.contains(document.activeElement) ? document.activeElement :
      document.activeElement===document.body&&!host.closest('.hidden') ? focusHint : null;
    const key = active && [...active.attributes].find(a => a.name.startsWith('data-ws-'));
    const position = document.querySelector('.scroll')?.scrollTop;
    host.innerHTML = sessionLine(data.session) +
      (pickedMap ? modePicker() + modePanel() : mapGrid());
    if (key) {
      const replacement = [...host.querySelectorAll('button,input,select')].find(el => el.getAttribute(key.name) === key.value && (!active.dataset.mode || el.dataset.mode === active.dataset.mode));
      replacement?.focus({preventScroll:true});
    }
    if (position !== undefined) document.querySelector('.scroll').scrollTop = position;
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
    try { await saveBinds(mode, binds); paint(); } catch (e) { status(e.message, true); paint(); }
  }

  function onKey(e) {
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { stopListening(); paint(); call({}).catch(() => {}); return; }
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
    if (!b || busy || b.disabled) return;
    const mode = b.dataset.mode;
    try {
      if (b.dataset.wsStar) return await call({action: 'star', map: b.dataset.wsStar, on: b.dataset.on === 'true'});
      if (b.dataset.ws === 'upload') return root().querySelector('[data-ws-upload]').click();
      if (b.dataset.wsMap) { pickedMap = b.dataset.wsMap; paint(); root().querySelector('[data-ws-mode]')?.focus({preventScroll:true}); return; }
      if (b.dataset.ws === 'maps') { pickedMap = ''; pickedMode = ''; paint(); root().querySelector('[data-ws-search]')?.focus({preventScroll:true}); return; }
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
        const tab = document.querySelector('.tab[data-tab="keyboard"]');
        if (tab) tab.click();
        status('Pick "' + ((data.profiles.find(p => p.file === b.dataset.wsEdit) || {}).name || '') + '" on Controls to change its keys');
        return;
      }
      if (b.dataset.ws === 'reload') return await call({});
      if (b.dataset.ws === 'stop') return await call({action: 'stop'});
      if (b.dataset.wsGo) {
        busy = true; b.disabled = true;
        await call({action: 'start', mode: b.dataset.wsGo, map: pickedMap});
      }
    } catch (err) { status(err.message || String(err), true); paint(); }
    finally { busy = false; }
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
  const tab = document.querySelector('.tab[data-tab="workshop"]');
  let timer = null;
  function follow() {
    const open = tab && tab.getAttribute('aria-selected') === 'true';
    clearInterval(timer); timer = null;
    if (!open || document.hidden) { if(listening) { stopListening(); paint(); } return; }
    call({}).then(d => { if (d.session) { pickedMap = d.session.map; pickedMode = d.session.mode; paint(); } })
      .catch(err => { status(err.message, true); if(!data) root().innerHTML='<p class="sub">Could not load Workshop.</p><button type="button" class="btn" data-ws="reload">Try again</button>'; });
    timer = setInterval(() => { if (data && data.session && !listening && !saving) call({}).catch(() => {}); }, 3000);
  }
  if (tab) {
    new MutationObserver(follow).observe(tab, {attributes: true, attributeFilter: ['aria-selected']});
    follow();
    document.addEventListener('visibilitychange', follow);
    window.addEventListener('blur', () => { if (listening) { stopListening(); paint(); } });
  }
})();
