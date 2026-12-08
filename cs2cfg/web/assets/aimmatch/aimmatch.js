// Only the server computes aim values. Edits preview through /api/aimmatch;
// saving uses the existing config writer, never a mouse-value key binding.
let aimData = null, aimError = '', aimBusy = false, aimLoading = false, aimNote = null;
let aimRead = 0, aimTimer = null;
const aimAsk = {}, aimDraft = {};
const aimReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let aimCountFrame = 0, aimCountFinish = null;
const aimObserved = new Set();
let aimEntranceSeen = false;
const aimVisibility = new IntersectionObserver(entries => entries.forEach(entry => {
  entry.target.dataset.aimInView = String(entry.isIntersecting);
  entry.target.dataset.aimPaused = String(!entry.isIntersecting || document.hidden);
  if (entry.isIntersecting) aimStartEntrance();
}));

function aimStartEntrance() {
  const card = $('aimmatch-card');
  if (aimEntranceSeen || document.hidden || card?.dataset.aimInView !== 'true' || !card.querySelector('.aim-option')) return;
  aimEntranceSeen = true; card.dataset.aimEntered = 'true'; card.dataset.aimEnter = 'start';
  // Only on the first view. Read once so the transition starts from the mounted state.
  card.getBoundingClientRect();
  requestAnimationFrame(() => {
    card.dataset.aimEnter = 'ready';
    setTimeout(() => { delete card.dataset.aimEnter; }, 300);
  });
}

function aimSyncMotion() {
  const card = $('aimmatch-card');
  if (!card) return;
  card.dataset.aimPaused = String(document.hidden || card.dataset.aimInView !== 'true');
  for (const el of aimObserved) if (!el.isConnected) { aimVisibility.unobserve(el); aimObserved.delete(el); }
  [card, ...card.querySelectorAll('.aim-visual,.aim-option,.aim-meter,.aim-step')].forEach(el => {
    if (!aimObserved.has(el)) { aimObserved.add(el); aimVisibility.observe(el); }
  });
  aimStartEntrance();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) aimCountFinish?.();
  aimSyncMotion();
});
aimReducedMotion.addEventListener('change', () => {
  if (aimReducedMotion.matches) {
    aimCountFinish?.();
    // Also finish a one-off picture transition if the preference changes mid-flight.
    $('aimmatch-card')?.getAnimations({subtree:true}).forEach(a => { if (!a.animationName) a.cancel(); });
  }
});

function aimInfoIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/></svg>';
}
function aimCheckIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>';
}
function aimPNG(name, alt, cls = '') {
  return '<img class="aim-png ' + cls + '" src="assets/aimmatch/' + name + '.png" alt="' + esc(alt) + '" decoding="async" width="' + (name.startsWith('source-') || name === 'crosshair' ? 40 : 160) + '" height="' + (name.startsWith('source-') || name === 'crosshair' ? 40 : name === 'game-scene' ? 120 : 112) + '">';
}
function aimTip(key, label) {
  return '<span class="aim-info"><button type="button" class="aim-info-button" aria-label="About ' + label +
    '" aria-describedby="aim-' + key + '-tip">' + aimInfoIcon() + '</button><span class="aim-tip" role="tooltip" id="aim-' + key + '-tip"></span></span>';
}
function aimHow() {
  const steps = [
    ['game-frame','A narrow game picture inside a wide screen','Screen shape','Your game frame','frame'],
    ['stretched-screen','The game picture stretches across the screen','Fill or bars','Wide or original','stretch'],
    ['aim-overshoot','Left-right aim goes past the target','Uneven aim','Past the target','uneven'],
    ['aim-even','Both directions reach the same distance','The fix','Land evenly','even']
  ];
  return '<details class="aim-how" id="aim-how"><summary>' + aimInfoIcon() + 'How it works' + kbIcon('down') + '</summary>' +
    '<div class="aim-steps">' + steps.map(([png,alt,title,caption,loop],i) =>
      '<div class="aim-step"><span class="aim-step-art" style="--aim-step-delay:' + [0,60,100,130][i] + 'ms">' + aimPNG(png,alt,'aim-loop aim-loop-'+loop) + '</span><strong><span class="aim-step-number">' + (i+1) + '</span>' + title + '</strong><p>' + caption + '</p></div>').join('') + '</div></details>';
}

function aimNum(value, digits = 6) {
  return value == null || !Number.isFinite(Number(value)) ? '—' :
    Number(Number(value).toFixed(digits)).toString();
}
function aimAxis(direction) {
  return '<span class="aim-axis" aria-hidden="true">' +
    (direction === 'side' ? kbIcon('left') + kbIcon('right') : kbIcon('up') + kbIcon('down')) + '</span>';
}
function aimInputs() {
  const out = {...aimAsk};
  for (const key of ['native', 'game']) {
    if (['w', 'h'].some(axis => Object.hasOwn(aimDraft, 'aim-' + key + '-' + axis))) {
      out[key] = ['w', 'h'].map(axis => Number($('aim-' + key + '-' + axis)?.value));
    }
  }
  if (Object.hasOwn(aimDraft, 'aim-dpi') && $('aim-dpi')?.value) out.dpi = Number($('aim-dpi').value);
  return out;
}
function aimValidation() {
  for (const key of ['native', 'game']) {
    if (['w', 'h'].some(axis => !$('aim-' + key + '-' + axis)?.validity.valid)) {
      return 'Enter screen and game sizes from 1 to 10,000 px.';
    }
  }
  if (!$('aim-dpi')?.validity.valid) return 'Enter a mouse speed from 100 to 50,000 DPI.';
  return '';
}
function aimBuildControls() {
  const size = (key, title, icon) => '<div class="aim-field"><div class="aim-field-title">' + hwIcon(icon) + title + aimTip(key, title.toLowerCase() + ' size') + '</div>' +
    '<div class="aim-size-inputs"><input type="number" id="aim-' + key + '-w" min="1" max="10000" step="1" required aria-label="' + title + ' width" aria-describedby="aim-' + key + '-source aim-' + key + '-tip">' +
    '<span aria-hidden="true">×</span><input type="number" id="aim-' + key + '-h" min="1" max="10000" step="1" required aria-label="' + title + ' height" aria-describedby="aim-' + key + '-source aim-' + key + '-tip"></div>' +
    '<div class="aim-source" id="aim-' + key + '-source"></div></div>';
  return '<div class="aim-topline"><span class="aim-caption" title="Your saved CS2 sensitivity. Aim match changes only the left-right and up-down values.">' + hwIcon('mouse') +
    'Sensitivity <strong id="aim-sensitivity">—</strong></span><button type="button" class="btn small aim-reload" data-aim-reload aria-label="Read screen and mouse again" title="Read screen and mouse again; clear your preview edits">' + kbIcon('refresh') + '</button></div>' +
    '<div class="aim-workspace"><div class="aim-visual" id="aim-visual"></div><div class="aim-controls" id="aim-controls">' +
    size('native', 'Screen', 'display') + size('game', 'Game', 'ingame') +
    '<div class="aim-field"><div class="aim-field-title" id="aim-fill-label">' + hwIcon('picture') + '<span id="aim-picture-label">Picture</span>' + aimTip('fill', 'picture fit') + '</div>' +
    '<div class="aim-fill" role="group" aria-labelledby="aim-picture-label" aria-describedby="aim-fill-source aim-fill-tip"><button type="button" class="btn" data-aim-fill="1" aria-describedby="aim-fill-tip" title="Stretch the game picture to fill the screen">' + hwIcon('display') + 'Fill</button>' +
    '<button type="button" class="btn" data-aim-fill="0" aria-describedby="aim-fill-tip" title="Keep the game picture’s shape, with black bars"><span class="aim-bars-icon">' + hwIcon('display') + '</span>Black bars</button></div>' +
    '<div class="aim-source" id="aim-fill-source"></div></div>' +
    '<div class="aim-field"><div class="aim-field-title"><label for="aim-dpi">' + hwIcon('mouse') + 'DPI</label>' + aimTip('dpi', 'mouse DPI') + '</div><input type="number" id="aim-dpi" min="100" max="50000" step="1" placeholder="DPI" aria-describedby="aim-dpi-source aim-dpi-tip">' +
    '<div class="aim-source" id="aim-dpi-source"></div></div></div></div>' +
    '<div id="aim-results"></div>' + aimHow() + '<div class="aim-feedback" id="aim-feedback" role="status" aria-live="polite" hidden></div>';
}
function aimSource(id, edited, icon, label, detail) {
  const el = $(id);
  el.dataset.edited = String(edited);
  el.title = edited ? 'Your preview value. Read again to restore detection.' : detail || label;
  const png = {display:'source-windows',ingame:'source-game',config:'source-video',nvidia:'source-nvidia',mouse:'source-mouse'}[icon];
  const source = edited ? 'Your preview' : label;
  el.innerHTML = (edited ? kbIcon('hand') : aimPNG(png,source+' reading')) + esc(edited ? 'Yours' : label);
  const purpose = {'aim-native-source':['game-frame','Screen shape'], 'aim-game-source':['game-frame','Game shape'],
    'aim-fill-source':[aimData.fills?'stretched-screen':'black-bars',aimData.fills?'Stretch to fill':'Keep the shape'], 'aim-dpi-source':['mouse-move','cm / full turn only']};
  const [picture,caption] = purpose[id];
  $(id.replace('-source', '-tip')).innerHTML = '<span class="aim-tip-source">' + aimPNG(png,source+' source') + '<strong>' + esc(source) + '</strong></span> ' +
    aimPNG(picture,caption,'aim-tip-picture') + '<span>' + caption + '</span>';
}
function aimVisual(d) {
  const native = d.native, game = d.game, g = d.suggest;
  if (!native || !game) return hwIcon('display') + '<span class="aim-pending">Add screen + game size</span>';
  const screenRatio = native[0] / native[1], gameRatio = game[0] / game[1];
  const baseWidth = Math.min(100, gameRatio / screenRatio * 100);
  const baseHeight = Math.min(100, screenRatio / gameRatio * 100);
  const width = d.fills ? 100 : baseWidth, height = d.fills ? 100 : baseHeight;
  const stretch = g?.stretch || 1;
  const dimensions = pair => pair.map(n => esc(n)).join(' × ');
  const description = 'Screen ' + native.join(' by ') + ', game ' + game.join(' by ') +
    (d.fills ? ', fills the screen' : ', black bars, original picture shape');
  return '<div class="aim-screen-label">' + hwIcon('display') + dimensions(native) + '</div>' +
    '<div class="aim-monitor" role="img" aria-label="' + esc(description) + '"><div class="aim-glass" style="--aim-aspect:' + screenRatio + '">' +
    '<div class="aim-picture-wrap" style="width:' + baseWidth + '%;height:' + baseHeight + '%"><div class="aim-picture" data-stretched="' + !!(d.fills && g?.stretched) + '" style="--aim-picture-w:' + width + '%;--aim-picture-h:' + height + '%;--aim-scale-x:' + (width / baseWidth) + ';--aim-scale-y:' + (height / baseHeight) + '">' +
    aimPNG('game-scene','Game scene with a target and crates','aim-scene') + '</div></div><span class="aim-game-size">' + dimensions(game) + '</span></div></div>' +
    '<div class="aim-monitor-foot" aria-hidden="true"></div><span class="aim-picture-mode">' + hwIcon('picture') +
    (d.fills ? (g?.stretched ? 'Stretched <strong>×' + aimNum(stretch, 2) + '</strong>' : 'Original shape') : 'Black bars') + '</span>' +
    '<p class="aim-picture-caption aim-visual-caption">' + aimPNG('game-frame','Original game shape') + kbIcon('right') + aimPNG(d.fills?'stretched-screen':'black-bars',d.fills?'Picture fills the screen':'Picture keeps its shape with black bars',d.fills&&g?.stretched?'aim-loop aim-loop-stretch':'') + '<span>' + (d.fills && g?.stretched ? 'Shape → stretch' : d.fills ? 'Same shape' : 'Shape kept') + '</span></p>';
}
function aimMeter(g) {
  const percent = Math.round(Math.abs(g.ratio - 1) * 100);
  const label = g.matched ? 'Already matched' : 'Left-right is ' + (g.ratio > 1 ? 'faster' : 'slower');
  const description = g.matched ? 'Left-right and up-down move equally on screen.' :
    'Left-right moves ' + percent + '% ' + (g.ratio > 1 ? 'faster' : 'slower') + ' than up-down on screen.';
  const max = Math.max(1, g.ratio);
  return '<div class="aim-meter" data-matched="' + !!g.matched + '" role="group" aria-label="' + esc(description) + '" title="' + esc(description) + '">' +
    '<div class="aim-meter-stat"><div class="aim-meter-number">' + (g.matched ? hwIcon('apply') + '<span>1:1</span>' : percent + '%') + '</div>' +
    '<div class="aim-mismatch-rail" role="progressbar" aria-label="Aim difference" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.min(100, percent) + '" aria-valuetext="' + percent + '% difference"><i style="--aim-speed:' + Math.min(1, percent / 100) + '"></i></div></div>' +
    '<div><div class="aim-meter-title">' + (g.matched ? hwIcon('apply') : aimAxis('side')) + label + '<span class="aim-meter-hint">On your screen</span></div>' +
    '<div class="aim-tracks" aria-hidden="true"><div class="aim-track">' + aimAxis('side') + '<span class="aim-track-rail"><i style="--aim-speed:' + (g.ratio / max) + '"></i></span></div>' +
    '<div class="aim-track">' + aimAxis('up') + '<span class="aim-track-rail"><i style="--aim-speed:' + (1 / max) + '"></i></span></div></div>' +
    '<p class="aim-picture-caption aim-meter-caption">' + aimPNG('mouse-move','Same mouse movement left-right and up-down','aim-loop aim-loop-mouse') + '<span>Same move ' + aimAxis('side') + aimAxis('up') + '</span></p></div></div>';
}
function aimDemo(key, g) {
  // Project the server's options into screen travel; never compute saved settings here.
  const yScale = Math.abs(Number(aimData.values?.sensitivity_y_scale?.value ?? 1)) || 1;
  const speed = option => [Math.abs(option.m_yaw) * g.stretch, Math.abs(option.m_pitch) * yScale];
  const all = ['now','keep_side','keep_up'].flatMap(k => speed(g[k]));
  const max = Math.max(...all, 1e-9), [side, up] = speed(g[key]);
  const ratio = side / (up || 1e-9), equal = Math.abs(ratio - 1) <= .005;
  const caption = equal ? 'Land evenly' : Math.round(Math.abs(ratio - 1) * 100) + '% ' + (ratio > 1 ? 'past' : 'short');
  const description = equal ? 'Left-right and up-down travel equally.' : 'Left-right travels ' + aimNum(ratio, 2) + ' times as far as up-down.';
  return '<figure class="aim-demo" aria-label="' + description + '"><div class="aim-demo-stage" role="img" aria-label="' + description + '" style="--aim-travel-x:' + (side / max) + ';--aim-travel-y:' + (up / max) + '">' +
    '<span class="aim-demo-path aim-demo-path-x"></span><span class="aim-demo-path aim-demo-path-y"></span>' +
    '<span class="aim-demo-axis-x">' + aimAxis('side') + '</span><span class="aim-demo-axis-y">' + aimAxis('up') + '</span>' +
    '<span class="aim-demo-sweep aim-demo-sweep-x"><span class="aim-demo-run aim-demo-run-x">' + aimPNG('crosshair','Left-right target') + '</span></span>' +
    '<span class="aim-demo-sweep aim-demo-sweep-y"><span class="aim-demo-run aim-demo-run-y">' + aimPNG('crosshair','Up-down target') + '</span></span>' +
    '</div><span class="aim-demo-ratio">' + (equal ? aimCheckIcon() + 'Equal' : '×' + aimNum(ratio, 2)) + '</span><figcaption class="aim-picture-caption">' + aimPNG(equal?'aim-even':'aim-overshoot',equal?'Both directions land evenly':ratio>1?'Left-right goes past the target':'Left-right falls short of the target','aim-loop aim-loop-'+(equal?'even':'uneven')) + '<span>' + caption + '</span></figcaption></figure>';
}
function aimOption(key, label, g, disabled) {
  const option = g[key], current = key === 'now', recommended = key === g.recommended;
  const why = current ? 'Your saved aim values.' : key === 'keep_side' ?
    'Keep your left-right turn distance and flicks. Adjust up-down to match.' :
    'Keep your up-down feel. Adjust left-right to match.';
  const valueSource = axis => {
    if (!current) return why;
    const v = aimData.values?.[axis];
    return v?.from === 'config' ? 'Your config' : v?.from === 'game' ? 'CS2 settings' : 'CS2 normal';
  };
  const count = (axis, digits = 6) => '<span data-aim-count="' + key + ':' + axis + '" data-value="' + (option[axis] ?? '') + '" data-digits="' + digits + '">' + aimNum(option[axis], digits) + '</span>';
  const distance = (axis, name) => '<span aria-label="' + name + ': ' + (option[axis] == null ? 'DPI needed' : aimNum(option[axis], 1) + ' cm per full turn') + '">' +
    aimAxis(axis) + count(axis, 1) + '</span>';
  return '<article class="aim-option" data-aim-option="' + key + '" data-recommended="' + recommended + '">' +
    '<div class="aim-option-tag">' + (current ? hwIcon('config') + 'Current' : recommended ? hwIcon('apply') + 'Recommended' : '&nbsp;') + '</div>' +
    '<div class="aim-option-head" title="' + esc(why) + '">' + (current ? kbIcon('crosshair') : aimAxis(key === 'keep_side' ? 'side' : 'up')) + '<h3>' + label + '</h3></div>' +
    aimDemo(key, g) +
    '<dl class="aim-values"><div title="' + esc(valueSource('m_yaw')) + '"><dt>' + aimAxis('side') + 'Left-right</dt><dd>' + count('m_yaw') + '</dd></div>' +
    '<div title="' + esc(valueSource('m_pitch')) + '"><dt>' + aimAxis('up') + 'Up-down</dt><dd>' + count('m_pitch') + '</dd></div></dl>' +
    '<div class="aim-distance" title="Mouse travel for a full 360° turn. Add your DPI to see both distances."><div class="aim-distance-label">' + kbIcon('spin') + 'cm / full turn</div>' +
    '<div class="aim-distances">' + distance('side', 'Left-right') + distance('up', 'Up-down') + '</div></div>' +
    (current ? '<div class="aim-current">' + hwIcon('apply') + 'In use</div>' : '<button type="button" class="btn" data-aim-use="' + key + '" title="' + esc(why) + '"' +
      (disabled || g.matched ? ' disabled' : '') + '>' + hwIcon('apply') + (aimBusy ? 'Saving…' : g.matched ? 'Matched' : 'Use this') + '</button>') + '</article>';
}
function renderAimMatch() {
  const box = $('aimmatch-out');
  if (!box) return;
  aimCountFinish?.();
  const before = {};
  box.querySelectorAll('[data-aim-count]').forEach(el => {
    const [key,axis] = el.dataset.aimCount.split(':');
    (before[key] ||= {})[axis] = el.dataset.value === '' ? null : Number(el.dataset.value);
  });
  const meterBefore = [...box.querySelectorAll('.aim-meter i')].map(el => getComputedStyle(el).transform);
  $('aimmatch-card').setAttribute('aria-busy', String(aimLoading || aimBusy));
  if (!aimData) {
    box.innerHTML = '<div class="aim-pending" role="status">' + hwIcon('display') + esc(aimError || 'Reading screen + mouse…') +
      (aimError ? '<button type="button" class="btn small" data-aim-reload>Retry</button>' : '') + '</div>';
    return;
  }
  // Keep the controls mounted: live replies must not steal the caret or focus.
  if (!$('aim-controls')) box.innerHTML = aimBuildControls();
  const d = aimData, v = d.values || {};
  for (const key of ['native', 'game']) {
    ['w', 'h'].forEach((axis, index) => {
      const input = $('aim-' + key + '-' + axis);
      if (!Object.hasOwn(aimDraft, input.id)) input.value = d[key]?.[index] ?? '';
      input.disabled = aimBusy;
      input.setAttribute('aria-invalid', String(Object.hasOwn(aimDraft, input.id) && !input.validity.valid));
    });
  }
  const dpi = $('aim-dpi');
  if (!Object.hasOwn(aimDraft, dpi.id)) dpi.value = d.dpi || '';
  dpi.disabled = aimBusy;
  dpi.setAttribute('aria-invalid', String(!dpi.validity.valid));
  const edited = key => ['w', 'h'].some(axis => Object.hasOwn(aimDraft, 'aim-' + key + '-' + axis));
  aimSource('aim-native-source', edited('native'), 'display', d.screen?.native ? 'Windows' : 'Add size', d.screen?.native ? 'Screen size read from Windows' : 'Enter your screen width and height in pixels');
  const gameFrom = d.screen?.game_from;
  aimSource('aim-game-source', edited('game'), gameFrom === 'running' ? 'ingame' : 'config', gameFrom === 'running' ? 'Running game' : gameFrom === 'video' ? 'Video settings' : 'Add size');
  aimSource('aim-fill-source', Object.hasOwn(aimAsk, 'fills'), 'nvidia', d.screen?.fills_from === 'nvidia' ? 'NVIDIA' : 'Assumed fill', d.screen?.fills_from === 'nvidia' ? 'Picture fit read from NVIDIA' : 'Picture fit could not be read; Fill is assumed');
  aimSource('aim-dpi-source', Object.hasOwn(aimDraft, 'aim-dpi'), 'mouse', d.dpi_from === 'mouse' ? 'Mouse' : 'Add DPI', d.dpi_from === 'mouse' ? 'DPI read from your mouse' : 'Mouse DPI could not be read; enter it here');
  $('aim-sensitivity').textContent = aimNum(v.sensitivity?.value, 3);
  document.querySelectorAll('[data-aim-fill]').forEach(button => {
    button.disabled = aimBusy;
    button.setAttribute('aria-pressed', String((button.dataset.aimFill === '1') === (aimAsk.fills ?? d.fills)));
  });
  document.querySelector('[data-aim-reload]').disabled = aimBusy || aimLoading;
  const invalid = aimValidation(), g = d.suggest;
  const visual = $('aim-visual'), visualHTML = aimVisual(d);
  if (visual._aimHTML !== visualHTML) {
    const previous = visual.querySelector('.aim-picture')?.getBoundingClientRect();
    visual.innerHTML = visualHTML; visual._aimHTML = visualHTML;
    // Return smoothly from the currently visible stretch frame to the real bars.
    const picture = visual.querySelector('.aim-picture'), wrap = visual.querySelector('.aim-picture-wrap');
    if (previous?.width > 0 && previous.height > 0 && picture && !d.fills && !aimReducedMotion.matches && !document.hidden) {
      const base = wrap.getBoundingClientRect();
      if (base.width > 0 && base.height > 0) {
        picture.style.transition = 'none';
        picture.style.transform = 'scale(' + previous.width / base.width + ',' + previous.height / base.height + ')';
        picture.getBoundingClientRect(); picture.style.transition = '';
        requestAnimationFrame(() => { picture.style.transform = ''; });
      }
    }
  }
  const disabled = aimBusy || aimLoading || !!invalid || !!aimError || !d.has_config;
  let html = '';
  if (g) {
    html += aimMeter(g) + '<div class="aim-demo-label">' + hwIcon('mouse') + 'Same mouse move in every picture ' + aimAxis('side') + aimAxis('up') + '</div><div class="aim-options">' + aimOption('now', 'Now', g, disabled) +
      aimOption('keep_side', 'Keep left-right', g, disabled) + aimOption('keep_up', 'Keep up-down', g, disabled) + '</div>';
  } else html += '<div class="aim-pending">' + hwIcon('display') + 'Add screen + game size</div>';
  const now = g?.now || {m_yaw: v.m_yaw?.value, m_pitch: v.m_pitch?.value};
  const changed = ['m_yaw', 'm_pitch'].some(key => now[key] != null && Math.abs(now[key] - .022) > 1e-6);
  html += '<div class="aim-footer">' + (changed ? '<button type="button" class="btn small aim-reset" data-aim-use="reset"' +
    (aimBusy || aimLoading || !d.has_config ? ' disabled' : '') + '>' + kbIcon('refresh') + 'Put both back to CS2 normal</button>' : '<span></span>') +
    '<span class="aim-footer-note">' + (aimLoading ? hwIcon('history') + 'Updating…' : invalid ? hwIcon('display') + esc(invalid) : !d.dpi ? hwIcon('mouse') + 'Add DPI for distances' : '') + '</span></div>';
  if (!d.has_config) html += '<div class="aim-pending">' + hwIcon('config') + '<span>Choose a config folder to save.</span><button type="button" class="btn small" data-aim-config>Config folder</button></div>';
  const results = $('aim-results');
  const updated = results._aimData !== d;
  if (results._aimHTML !== html) {
    results.innerHTML = html; results._aimHTML = html;
    aimAnimateValues(before);
  }
  if (updated) {
    results._aimData = d;
    // Repeatable updates start at the previous painted fill, never a keyframe reset.
    if (!aimReducedMotion.matches && !document.hidden) {
      const rails = [...results.querySelectorAll('.aim-meter i')];
      rails.forEach((el,i) => { el.style.transition = 'none'; el.style.transform = meterBefore[i] || 'scaleX(.01)'; el.style.clipPath = 'inset(0 100% 0 0)'; });
      results.getBoundingClientRect();
      rails.forEach(el => { el.style.transition = ''; });
      requestAnimationFrame(() => rails.forEach(el => { el.style.transform = ''; el.style.clipPath = ''; }));
    }
  }
  const feedback = $('aim-feedback');
  feedback.hidden = !aimError && !aimNote;
  feedback.dataset.state = aimError ? 'error' : 'saved';
  feedback.innerHTML = aimError ? kbIcon('close') + esc(aimError) : aimNote ?
    '<span class="aim-saved-mark">' + aimCheckIcon() + '</span><strong>Saved</strong><small>' + (aimNote.running && aimNote.key ? 'Press <kbd>' + esc(aimNote.key) + '</kbd> in game' :
      aimNote.running ? 'Takes effect next time CS2 starts' : 'Takes effect when CS2 starts') + '</small>' : '';
  if (aimNote && !aimError) {
    feedback.dataset.aimSaved = 'start'; feedback.getBoundingClientRect();
    requestAnimationFrame(() => { feedback.dataset.aimSaved = 'ready'; });
  }
  aimSyncMotion();
}
function aimAnimateValues(before) {
  aimCountFinish?.();
  const nodes = [...$('aim-results').querySelectorAll('[data-aim-count]')].map(el => {
    const [key, axis] = el.dataset.aimCount.split(':');
    return {el, from:before?.[key]?.[axis], to:el.dataset.value === '' ? null : Number(el.dataset.value), digits:Number(el.dataset.digits)};
  }).filter(n => n.from != null && n.to != null && n.from !== n.to);
  const finish = () => {
    cancelAnimationFrame(aimCountFrame); aimCountFrame = 0;
    nodes.forEach(n => { n.el.textContent = aimNum(n.to, n.digits); delete n.el.dataset.counting; });
    aimCountFinish = null;
  };
  if (aimReducedMotion.matches || document.hidden || !nodes.length) { finish(); return; }
  const start = performance.now();
  aimCountFinish = finish;
  nodes.forEach(n => { n.el.textContent = aimNum(n.from, n.digits); n.el.dataset.counting = 'true'; });
  const tick = now => {
    const progress = Math.min(1, (now - start) / 280), eased = 1 - (1 - progress) ** 3;
    nodes.forEach(n => { n.el.textContent = aimNum(n.from + (n.to - n.from) * eased, n.digits); });
    if (progress < 1) aimCountFrame = requestAnimationFrame(tick); else finish();
  };
  aimCountFrame = requestAnimationFrame(tick);
}
async function loadAimMatch(extra) {
  if (aimBusy) return;
  clearTimeout(aimTimer);
  const revision = ++aimRead;
  const body = {...aimInputs(), ...(extra || {})};
  aimLoading = true; aimError = ''; renderAimMatch();
  try {
    const d = await api('/api/aimmatch', body);
    if (revision !== aimRead) return;
    if (!d || d.ok === false) throw new Error(d?.error || 'Screen and mouse could not be read. Try again.');
    aimData = d;
  } catch (err) {
    if (revision === aimRead) aimError = err.message || String(err);
  } finally {
    if (revision === aimRead) { aimLoading = false; renderAimMatch(); }
  }
}
async function useAimMatch(choice) {
  if (aimBusy || aimLoading || !aimData?.has_config || !['keep_side', 'keep_up', 'reset'].includes(choice)) return;
  if (choice !== 'reset' && (aimValidation() || aimError)) return;
  clearTimeout(aimTimer); ++aimRead;
  const body = {...aimInputs(), choice};
  aimBusy = true; aimError = ''; aimNote = null; renderAimMatch();
  try {
    const d = await api('/api/aimmatch/apply', body);
    if (!d || d.ok === false) throw new Error(d?.error || 'Could not save. Try again.');
    aimData = d;
    aimNote = {running: !!d.running, key: (d.apply_keys || [])[0]};
  } catch (err) { aimError = err.message || String(err); }
  finally { aimBusy = false; renderAimMatch(); }
}
document.addEventListener('toggle', e => {
  if (e.target.id !== 'aim-how') return;
  const details = e.target;
  details.dataset.aimOpen = 'start';
  if (details.open) {
    details.getBoundingClientRect();
    requestAnimationFrame(() => { if (details.open) details.dataset.aimOpen = 'ready'; });
  }
  aimSyncMotion();
}, true);
document.addEventListener('click', e => {
  const fill = e.target.closest('[data-aim-fill]');
  if (fill && !fill.disabled) {
    aimAsk.fills = fill.dataset.aimFill === '1'; aimNote = null;
    if (!aimValidation()) return loadAimMatch();
    renderAimMatch();
  }
  const use = e.target.closest('[data-aim-use]');
  if (use && !use.disabled) return useAimMatch(use.dataset.aimUse);
  const reload = e.target.closest('[data-aim-reload]');
  if (reload && !reload.disabled) {
    for (const obj of [aimAsk, aimDraft]) Object.keys(obj).forEach(key => delete obj[key]);
    aimNote = null; return loadAimMatch();
  }
  if (e.target.closest('[data-aim-config]')) document.querySelector('#settings-subtabs [data-sub="config"]')?.click();
});
document.addEventListener('input', e => {
  if (!/^aim-(native|game)-[wh]$|^aim-dpi$/.test(e.target.id || '') || aimBusy) return;
  aimDraft[e.target.id] = e.target.value;
  aimError = ''; aimNote = null;
  clearTimeout(aimTimer); ++aimRead;
  aimLoading = !aimValidation(); renderAimMatch();
  if (aimLoading) aimTimer = setTimeout(() => loadAimMatch(), 240);
});
document.addEventListener('change', e => {
  // Clearing DPI returns to the mouse reading when the edit is finished.
  if (e.target.id === 'aim-dpi' && !e.target.value && !aimBusy) {
    delete aimDraft['aim-dpi'];
    if (!aimValidation()) loadAimMatch();
  }
});
