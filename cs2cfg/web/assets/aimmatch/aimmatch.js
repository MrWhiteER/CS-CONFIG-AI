// Only the server computes aim values. Edits preview through /api/aimmatch;
// saving uses the existing config writer, never a mouse-value key binding.
let aimData = null, aimError = '', aimBusy = false, aimLoading = false, aimNote = null;
let aimRead = 0, aimTimer = null;
const aimAsk = {}, aimDraft = {};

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
  const size = (key, title, icon) => '<div class="aim-field"><div class="aim-field-title">' + hwIcon(icon) + title + '</div>' +
    '<div class="aim-size-inputs"><input type="number" id="aim-' + key + '-w" min="1" max="10000" step="1" required aria-label="' + title + ' width" aria-describedby="aim-' + key + '-source">' +
    '<span aria-hidden="true">×</span><input type="number" id="aim-' + key + '-h" min="1" max="10000" step="1" required aria-label="' + title + ' height" aria-describedby="aim-' + key + '-source"></div>' +
    '<div class="aim-source" id="aim-' + key + '-source"></div></div>';
  return '<div class="aim-topline"><span class="aim-caption" title="Your saved CS2 sensitivity. Aim match changes only the left-right and up-down values.">' + hwIcon('mouse') +
    'Sensitivity <strong id="aim-sensitivity">—</strong></span><button type="button" class="btn small aim-reload" data-aim-reload aria-label="Read screen and mouse again" title="Read screen and mouse again; clear your preview edits">' + kbIcon('refresh') + '</button></div>' +
    '<div class="aim-workspace"><div class="aim-visual" id="aim-visual"></div><div class="aim-controls" id="aim-controls">' +
    size('native', 'Screen', 'display') + size('game', 'Game', 'ingame') +
    '<div class="aim-field"><div class="aim-field-title" id="aim-fill-label">' + hwIcon('picture') + 'Picture</div>' +
    '<div class="aim-fill" role="group" aria-labelledby="aim-fill-label" aria-describedby="aim-fill-source"><button type="button" class="btn" data-aim-fill="1" title="Stretch the game picture to fill the screen">' + hwIcon('display') + 'Fill</button>' +
    '<button type="button" class="btn" data-aim-fill="0" title="Keep the game picture’s shape, with black bars"><span class="aim-bars-icon">' + hwIcon('display') + '</span>Bars</button></div>' +
    '<div class="aim-source" id="aim-fill-source"></div></div>' +
    '<div class="aim-field"><label class="aim-field-title" for="aim-dpi">' + hwIcon('mouse') + 'DPI</label><input type="number" id="aim-dpi" min="100" max="50000" step="1" placeholder="DPI" aria-describedby="aim-dpi-source">' +
    '<div class="aim-source" id="aim-dpi-source"></div></div></div></div>' +
    '<div id="aim-results"></div><div class="aim-feedback" id="aim-feedback" role="status" aria-live="polite" hidden></div>';
}
function aimSource(id, edited, icon, label, detail) {
  const el = $(id);
  el.dataset.edited = String(edited);
  el.title = edited ? 'Your preview value. Read again to restore detection.' : detail || label;
  el.innerHTML = (edited ? kbIcon('hand') : hwIcon(icon)) + esc(edited ? 'Yours' : label);
}
function aimVisual(d) {
  const native = d.native, game = d.game, g = d.suggest;
  if (!native || !game) return hwIcon('display') + '<span class="aim-pending">Add screen + game size</span>';
  const screenRatio = native[0] / native[1], gameRatio = game[0] / game[1];
  const width = d.fills ? 100 : Math.min(100, gameRatio / screenRatio * 100);
  const height = d.fills ? 100 : Math.min(100, screenRatio / gameRatio * 100);
  const stretch = g?.stretch || 1;
  const dimensions = pair => pair.map(n => esc(n)).join(' × ');
  const description = 'Screen ' + native.join(' by ') + ', game ' + game.join(' by ') +
    (d.fills ? ', fills the screen' : ', black bars, original picture shape');
  return '<div class="aim-screen-label">' + hwIcon('display') + dimensions(native) + '</div>' +
    '<div class="aim-monitor" role="img" aria-label="' + esc(description) + '"><div class="aim-glass" style="--aim-aspect:' + screenRatio + '">' +
    '<div class="aim-picture" style="--aim-picture-w:' + width + '%;--aim-picture-h:' + height + '%;--aim-stretch:' + Math.min(4, Math.max(.25, stretch)) + '">' +
    '<span class="aim-target">' + kbIcon('crosshair').replace('<svg ', '<svg preserveAspectRatio="none" ') + '</span><span class="aim-game-size">' + dimensions(game) + '</span></div></div></div>' +
    '<div class="aim-monitor-foot" aria-hidden="true"></div><span class="aim-picture-mode">' + hwIcon('picture') +
    (d.fills ? (g?.stretched ? 'Stretched <strong>×' + aimNum(stretch, 2) + '</strong>' : 'Original shape') : 'Black bars') + '</span>';
}
function aimMeter(g) {
  const percent = Math.round(Math.abs(g.ratio - 1) * 100);
  const label = g.matched ? 'Already matched' : 'Left-right is ' + (g.ratio > 1 ? 'faster' : 'slower');
  const description = g.matched ? 'Left-right and up-down move equally on screen.' :
    'Left-right moves ' + percent + '% ' + (g.ratio > 1 ? 'faster' : 'slower') + ' than up-down on screen.';
  const max = Math.max(1, g.ratio);
  return '<div class="aim-meter" data-matched="' + !!g.matched + '" role="img" aria-label="' + esc(description) + '" title="' + esc(description) + '">' +
    '<div class="aim-meter-number">' + (g.matched ? hwIcon('apply') + '<span>1:1</span>' : percent + '%') + '</div>' +
    '<div><div class="aim-meter-title">' + (g.matched ? hwIcon('apply') : aimAxis('side')) + label + '<span class="aim-meter-hint">On your screen</span></div>' +
    '<div class="aim-tracks" aria-hidden="true"><div class="aim-track">' + aimAxis('side') + '<span class="aim-track-rail"><i style="--aim-speed:' + (g.ratio / max * 100) + '%"></i></span></div>' +
    '<div class="aim-track">' + aimAxis('up') + '<span class="aim-track-rail"><i style="--aim-speed:' + (1 / max * 100) + '%"></i></span></div></div></div></div>';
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
  const distance = (axis, name) => '<span aria-label="' + name + ': ' + (option[axis] == null ? 'DPI needed' : aimNum(option[axis], 1) + ' cm per full turn') + '">' +
    aimAxis(axis) + aimNum(option[axis], 1) + '</span>';
  return '<article class="aim-option" data-aim-option="' + key + '" data-recommended="' + recommended + '">' +
    '<div class="aim-option-tag">' + (current ? hwIcon('config') + 'Current' : recommended ? hwIcon('apply') + 'Recommended' : '&nbsp;') + '</div>' +
    '<div class="aim-option-head" title="' + esc(why) + '">' + (current ? kbIcon('crosshair') : aimAxis(key === 'keep_side' ? 'side' : 'up')) + '<h3>' + label + '</h3></div>' +
    '<dl class="aim-values"><div title="' + esc(valueSource('m_yaw')) + '"><dt>' + aimAxis('side') + 'Left-right</dt><dd>' + aimNum(option.m_yaw) + '</dd></div>' +
    '<div title="' + esc(valueSource('m_pitch')) + '"><dt>' + aimAxis('up') + 'Up-down</dt><dd>' + aimNum(option.m_pitch) + '</dd></div></dl>' +
    '<div class="aim-distance" title="Mouse travel for a full 360° turn. Add your DPI to see both distances."><div class="aim-distance-label">' + kbIcon('spin') + 'cm / full turn</div>' +
    '<div class="aim-distances">' + distance('side', 'Left-right') + distance('up', 'Up-down') + '</div></div>' +
    (current ? '<div class="aim-current">' + hwIcon('apply') + 'In use</div>' : '<button type="button" class="btn" data-aim-use="' + key + '" title="' + esc(why) + '"' +
      (disabled || g.matched ? ' disabled' : '') + '>' + hwIcon('apply') + (aimBusy ? 'Saving…' : g.matched ? 'Matched' : 'Use this') + '</button>') + '</article>';
}
function renderAimMatch() {
  const box = $('aimmatch-out');
  if (!box) return;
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
  aimSource('aim-fill-source', Object.hasOwn(aimAsk, 'fills'), 'nvidia', d.screen?.fills_from === 'nvidia' ? 'NVIDIA' : 'Assumed fill', 'Read NVIDIA scaling when available; otherwise assume the picture fills');
  aimSource('aim-dpi-source', Object.hasOwn(aimDraft, 'aim-dpi'), 'mouse', d.dpi_from === 'mouse' ? 'Mouse' : 'Add DPI', 'DPI is only used to show turn distances');
  $('aim-sensitivity').textContent = aimNum(v.sensitivity?.value, 3);
  document.querySelectorAll('[data-aim-fill]').forEach(button => {
    button.disabled = aimBusy;
    button.setAttribute('aria-pressed', String((button.dataset.aimFill === '1') === (aimAsk.fills ?? d.fills)));
  });
  document.querySelector('[data-aim-reload]').disabled = aimBusy || aimLoading;
  const invalid = aimValidation(), g = d.suggest;
  $('aim-visual').innerHTML = aimVisual(d);
  const disabled = aimBusy || aimLoading || !!invalid || !!aimError || !d.has_config;
  let html = '';
  if (g) {
    html += aimMeter(g) + '<div class="aim-options">' + aimOption('now', 'Now', g, disabled) +
      aimOption('keep_side', 'Keep left-right', g, disabled) + aimOption('keep_up', 'Keep up-down', g, disabled) + '</div>';
  } else html += '<div class="aim-pending">' + hwIcon('display') + 'Add screen + game size</div>';
  const now = g?.now || {m_yaw: v.m_yaw?.value, m_pitch: v.m_pitch?.value};
  const changed = ['m_yaw', 'm_pitch'].some(key => now[key] != null && Math.abs(now[key] - .022) > 1e-6);
  html += '<div class="aim-footer">' + (changed ? '<button type="button" class="btn small aim-reset" data-aim-use="reset"' +
    (aimBusy || aimLoading || !d.has_config ? ' disabled' : '') + '>' + kbIcon('refresh') + 'Put both back to CS2 normal</button>' : '<span></span>') +
    '<span class="aim-footer-note">' + (aimLoading ? hwIcon('history') + 'Updating…' : invalid ? hwIcon('display') + esc(invalid) : !d.dpi ? hwIcon('mouse') + 'Add DPI for distances' : '') + '</span></div>';
  if (!d.has_config) html += '<div class="aim-pending">' + hwIcon('config') + '<span>Choose a config folder to save.</span><button type="button" class="btn small" data-aim-config>Config folder</button></div>';
  $('aim-results').innerHTML = html;
  const feedback = $('aim-feedback');
  feedback.hidden = !aimError && !aimNote;
  feedback.dataset.state = aimError ? 'error' : 'saved';
  feedback.innerHTML = aimError ? kbIcon('close') + esc(aimError) : aimNote ?
    hwIcon('apply') + '<strong>Saved</strong><small>' + (aimNote.running && aimNote.key ? 'Press <kbd>' + esc(aimNote.key) + '</kbd> in game' :
      aimNote.running ? 'Takes effect next time CS2 starts' : 'Takes effect when CS2 starts') + '</small>' : '';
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
