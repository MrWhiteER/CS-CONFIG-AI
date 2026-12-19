/* Step 1 preview only. The capture server layers this onto the real index.html.
   Existing panels/ids and the real FACEIT renderer are retained. No live APIs. */
(() => {
  'use strict';
  const q = s => document.querySelector(s);
  const qa = s => [...document.querySelectorAll(s)];
  const params = new URLSearchParams(location.search);
  const names = ['tide', 'prism', 'lens'];
  const concept = names.includes(params.get('concept')) ? params.get('concept') : 'tide';
  const root = document.documentElement;
  root.dataset.concept = concept;
  root.dataset.theme = params.get('theme') === 'day' ? 'daylight' : 'violet';
  root.dataset.boot = 'ready';
  root.dataset.input = 'pointer';
  document.addEventListener('pointerdown',()=>{root.dataset.input='pointer';});
  document.addEventListener('keydown',()=>{root.dataset.input='keyboard';});
  root.classList.remove('setup-checking');
  q('.boot-screen')?.remove();
  const icon = (id, cls = '') => `<svg class="lg-icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${id==='settings'?'<path d="M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z"/><circle cx="12" cy="12" r="3"/>':`<use href="#i-${id}"/>`}</svg>`;
  const button = (id, label, glyph, extra = '') => `<button type="button" data-dest="${id}" ${extra}>${icon(glyph)}<span>${label}</span></button>`;
  const segment = (id, label, items) => `<div id="${id}" class="lg-segments lg-glass" role="tablist" aria-label="${label}"><span class="lg-bubble" aria-hidden="true"></span>${items}</div>`;
  const gl = (title, inner, cls = '') => `<section class="lg-glass ${cls}"><h3>${title}</h3>${inner}</section>`;
  const mark = '<span class="config-mark" aria-hidden="true"></span>';
  const app = q('.app');
  q('.rail').classList.add('lg-original-rail');
  app.insertAdjacentHTML('afterbegin', `<div class="lg-atmosphere" aria-hidden="true"><i></i><i></i><i></i></div>
    <header class="lg-header"><a class="lg-brand" href="?concept=${concept}">${mark}<span>CS CONFIG<small>AI / PLAY YOUR WAY</small></span></a>
      <div class="lg-health"><span class="lg-status-dot"></span>Ready to play<span class="lg-divider"></span>${icon('gauge')}<span>240 Hz</span></div>
      <div class="lg-account"><span class="lg-avatar">E</span><span>Edy<small>Steam connected</small></span></div>
      <button class="lg-gear lg-glass" type="button" popovertarget="lg-settings" aria-label="App settings" title="App settings">${icon('settings')}</button>
    </header>
    <nav class="lg-main-nav" aria-label="Main navigation">${segment('lg-main-tabs', 'Main navigation', button('launcher', 'Play', 'play', 'aria-selected="true" role="tab"') + button('faceit', 'Stats', 'chart', 'aria-selected="false" role="tab"') + button('advanced', 'Advanced', 'sliders', 'hidden aria-selected="false" role="tab"'))}</nav>
    <div id="lg-settings" class="lg-settings lg-glass" popover><h3>${icon('settings')} App settings</h3><p class="lg-muted">Your workspace</p>
      ${segment('lg-mode', 'Workspace mode', '<button role="tab" aria-selected="true" data-ui-mode="simple">Simple</button><button role="tab" aria-selected="false" data-ui-mode="advanced">Advanced</button>')}
      <label class="lg-setting-row">${icon('toggle')}<span>Interface sounds</span><input type="checkbox" role="switch" aria-label="Interface sounds"></label>
      <label class="lg-setting-row">${icon('play')}<span>Launch sound</span><input type="checkbox" role="switch" aria-label="Launch sound" checked></label>
      <label class="lg-setting-row"><span>Volume</span><input type="range" min="0" max="100" value="35" aria-label="Sound volume"></label>
      <div class="lg-theme-picks"><button data-theme-pick="violet" aria-label="Dark theme">Dark</button><button data-theme-pick="daylight" aria-label="Daylight theme">Daylight</button></div>
      <p class="lg-muted lg-small">Preview controls · changes stay in this page.</p></div>
    <footer class="lg-foot"><span>CS CONFIG AI <b>1.27.12</b></span><span>${String(names.indexOf(concept) + 1).padStart(2, '0')} / ${concept.toUpperCase()} <i>·</i> Concept preview <i>·</i> Sample data</span></footer>`);

  // The source navigation remains available as deep-link targets, with no duplicate ids.
  const oldTabs = q('.rail .tabs');
  oldTabs.setAttribute('aria-hidden', 'true'); oldTabs.inert = true;
  const playPane = q('[data-panel="launcher"]');
  playPane.classList.add('lg-play');
  playPane.insertAdjacentHTML('afterbegin', `<div class="lg-page-head"><div><div class="lg-kicker">PLAY / YOUR WORKSPACE</div><h1>Your next match, ready.</h1></div><span class="lg-mode-badge">${icon('shield')} Simple mode</span></div><div class="lg-profile-row"><span class="lg-muted">${icon('layers')} Profiles</span><div id="lg-profile-mount"></div><button type="button" class="lg-icon-btn" aria-label="Add profile" title="Add profile">+</button></div>`);
  const profiles = q('#profile-rail');
  profiles.innerHTML = segment('lg-profiles', 'Profiles', '<button role="tab" aria-selected="true">Match</button><button role="tab" aria-selected="false">Practice</button><button role="tab" aria-selected="false">Default</button>');
  q('#lg-profile-mount').append(profiles);
  const hero = q('#home-hero'); hero.classList.add('lg-glass');
  q('.hero-brand').hidden = true;
  q('#home-readiness').textContent = 'STEAM / COUNTER-STRIKE 2';
  q('.hero-copy > p').textContent = 'Your profile. Your screen. One click to play.';
  q('#play').innerHTML = `${icon('play')}<span>Play CS2<small id="play-sub">through Steam</small></span>${icon('globe')}`;
  q('#play-fix').innerHTML = icon('sync'); q('#play-fix').setAttribute('aria-label', 'Fix stretching and resolution');
  q('#sp-toggle').innerHTML = '<span class="lg-status-dot"></span><span>Dubai</span><b>18 ms</b>';
  q('#sp-toggle').title = 'Sample relay latency';
  q('.hero-copy').insertAdjacentHTML('beforeend', '<div class="lg-launch-meta"><span>2560 × 1440</span><span>240 Hz</span><span>Screen 1</span></div>');
  q('#launch-modes').classList.add('lg-segments', 'lg-glass');
  q('#launch-modes .seg-thumb').className = 'lg-bubble';
  q('#launch-modes').querySelectorAll('button').forEach(b => { b.querySelector('i')?.remove(); });
  const presets = q('#intents').parentElement;
  presets.classList.add('lg-auto', 'lg-glass');
  presets.querySelector('h2').innerHTML = `${icon('sliders')}<span>Auto setup</span><span class="lg-muted lg-small">One choice. Three parts.</span>`;
  q('#intents').className = 'lg-intents';
  qa('#intents .mode-card').forEach(b => {
    const id = b.dataset.intent;
    b.innerHTML = `${icon(id === 'competitive' ? 'crosshair' : id === 'quality' ? 'layers' : 'gauge')}<strong>${id[0].toUpperCase() + id.slice(1)}</strong><small>${{competitive:'Clear sightlines',balanced:'Clarity + detail',quality:'Every detail'}[id]}</small><span class="lg-choice" aria-hidden="true"></span>`;
  });
  presets.insertAdjacentHTML('beforeend', `<div class="lg-auto-bottom"><div class="lg-parts"><span data-part="picture">${icon('layout')}<small>Picture</small></span><span data-part="nvidia">${icon('gpu')}<small>NVIDIA</small></span><span data-part="aim">${icon('crosshair')}<small>Aim</small></span></div><button id="lg-setup" class="lg-action" type="button">${icon('sync')}<span>Auto setup</span>${icon('play')}</button></div><p class="lg-auto-note" role="status">Set up for your screen and the way you play.</p>`);
  const system = q('#live-card'); system.classList.add('lg-glass');
  system.querySelector('h2').innerHTML = `${icon('gauge')}<span>This PC</span><small class="lg-muted">LIVE PREVIEW</small>`;
  const ring = (pct, label, sub) => `<div class="lg-gauge"><div><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="33"/><circle cx="40" cy="40" r="33" pathLength="100" stroke-dasharray="${pct} 100"/></svg><b>${pct}<small>%</small></b></div><strong>${label}</strong><span>${sub}</span></div>`;
  q('#live-gauges').innerHTML = ring(24, 'CPU', '54°C') + ring(38, 'GPU', '58°C') + ring(42, 'RAM', '13 / 32 GB');
  q('#history-stats').innerHTML = '<span>Ryzen 7 7800X3D</span><span>GeForce RTX 4070</span>';
  const options = [
    ['contrast','Boost player contrast','crosshair','Spot players more easily',true],
    ['reflex','NVIDIA Reflex','gpu','Keep your input responsive',true],
    ['shadows','Dynamic shadows','layers','See the shadows that matter',false]
  ];
  // Original vector mini-scene: no Valve footage. Finite hover/focus preview only.
  const scene = id => `<svg class="lg-clip" viewBox="0 0 260 95" aria-hidden="true"><path class="lg-scene-sky" d="M0 0h260v95H0z"/><path class="lg-scene-wall" d="M0 16h66v48h60V8h134v87H0z"/><path class="lg-scene-floor" d="M0 73l260-18v40H0z"/><path class="lg-scene-trim" d="M0 73l260-18M66 16v48h60V8M145 95l24-33"/><g class="lg-scene-player"><ellipse class="lg-scene-shadow" cx="167" cy="80" rx="28" ry="5"/><g class="lg-scene-body"><circle cx="165" cy="35" r="6"/><path d="M158 43q7-4 14 0l4 19h-20zM160 61l-5 18h6l5-16 4 16h6l-6-19M159 46l-9 12 4 3 11-13M171 45l11 7-3 4-10-7"/></g></g><path class="lg-scene-aim" d="M125 42v12m-6-6h12"/><g class="lg-scene-motion"><path d="M193 31h30m-25 8h15m-19 8h22"/></g></svg>`;
  playPane.insertAdjacentHTML('beforeend', `<section class="lg-quick"><div class="lg-section-title"><h3>Make it feel right</h3><span class="lg-muted">Hover or focus to preview</span></div><div class="lg-quick-grid">${options.map(([id,title,glyph,sub,on]) => `<article class="lg-option lg-glass" data-preview="${id}" tabindex="0" aria-label="Preview ${title}"><div class="lg-option-copy">${icon(glyph)}<div><strong>${title}</strong><small>${sub}</small></div><button type="button" role="switch" aria-label="${title}" aria-checked="${on}" class="lg-switch"><span></span></button></div>${scene(id)}<span class="lg-clip-tag">${on ? 'On' : 'Off'}<span>5 s preview ${icon('play')}</span></span></article>`).join('')}</div></section>`);

  const stats = q('[data-panel="faceit"]');
  stats.insertAdjacentHTML('afterbegin', `<div class="lg-page-head"><div><div class="lg-kicker">STATS / YOUR COMPETITIVE RECORD</div><h1>Every match tells a story.</h1></div><span class="lg-mode-badge">${icon('history')} Last 12 matches</span></div>` + segment('lg-stats-tabs', 'Stats sections', button('faceit','Stats','chart','aria-selected="true" role="tab"') + button('inventory','Inventory','layers','aria-selected="false" role="tab"') + button('skins','All Skins','crosshair','aria-selected="false" role="tab"')));
  const advancedNav = document.createElement('div');
  advancedNav.id = 'lg-advanced-wrap';
  advancedNav.innerHTML = `<div class="lg-page-head"><div><div class="lg-kicker">ADVANCED / YOUR TOOLKIT</div><h1>Control every detail.</h1></div><span class="lg-mode-badge">${icon('sliders')} Advanced mode</span></div>` + segment('lg-advanced-tabs','Advanced tools', button('cs2','CS2','sliders','aria-selected="true" role="tab"') + button('gpu','Graphics','gpu','aria-selected="false" role="tab"') + button('keyboard','Controls','layout','aria-selected="false" role="tab"') + button('scripts','Scripts','layers','aria-selected="false" role="tab"') + button('files','Files','folder','aria-selected="false" role="tab"') + button('fix','Fix It','wrench','aria-selected="false" role="tab"'));
  advancedNav.hidden = true;
  q('.scroll').prepend(advancedNav);
  const cs2 = q('[data-panel="cs2"]'); cs2.classList.add('lg-advanced');
  q('#fps-goal').textContent = '240';
  q('#fps-say').textContent = 'Matched to your 240 Hz screen.';
  q('#cs2-sections').classList.add('lg-segments','lg-glass');
  q('#cs2-sections').innerHTML = '<span class="lg-bubble" aria-hidden="true"></span>' + ['Video','Game','Mouse','Audio'].map((name,i)=>`<button type="button" role="tab" aria-selected="${i===0}">${icon(['layout','play','crosshair','toggle'][i])}${name}</button>`).join('');
  q('#cs2-groups').innerHTML = ['Display','Picture','Latency'].map((x,i)=>`<button type="button" class="subtab" aria-selected="${i===1}">${icon(['layout','layers','gauge'][i])}${x}</button>`).join('');
  q('#cs2-body').innerHTML = `<div class="lg-editor-title"><h3>Picture</h3><span>CS2 video settings</span></div><div class="lg-config-row"><span>Boost player contrast<small>Make player edges easier to read</small></span><button class="lg-switch" type="button" role="switch" aria-label="Advanced boost player contrast" aria-checked="true"><span></span></button></div><div class="lg-config-row"><span>NVIDIA Reflex<small>Reduce the time from input to frame</small></span><select aria-label="NVIDIA Reflex"><option>Enabled + Boost</option><option>Enabled</option><option>Disabled</option></select></div><div class="lg-config-row"><span>Global shadow quality<small>Keep the shadows that help you play</small></span><select aria-label="Global shadow quality"><option>High</option><option>Medium</option><option>Low</option></select></div><div class="lg-config-row"><span>Multisampling<small>Smooth geometry at the edges</small></span><select aria-label="Multisampling"><option>4× MSAA</option><option>2× MSAA</option><option>None</option></select></div><div class="lg-config-row"><span>Texture detail<small>Surface clarity</small></span><select aria-label="Texture detail"><option>Medium</option><option>High</option><option>Low</option></select></div>`;
  q('#cs2-etitle').textContent = 'CS2 settings';
  q('#cs2-status').textContent = 'Saved values · sample configuration';
  q('#cs2-apply-now-key').textContent = 'Apply key: F8';
  q('#cs2-apply').textContent = 'Saved';
  q('[data-panel="scripts"]').insertAdjacentHTML('afterbegin', segment('lg-script-tabs','Script tools',button('scripts','Scripts','layers','aria-selected="true" role="tab"')+button('builder','Builder','sliders','aria-selected="false" role="tab"')));
  qa('.panel, .editor, .fps, .fc-surface').forEach(el => el.classList.add('lg-glass'));

  let mode = 'simple', active = 'launcher';
  const advancedIds = ['cs2','gpu','keyboard','scripts','builder','files','fix'];
  function setMode(next) {
    mode = next; root.dataset.uiMode = next;
    q('[data-dest="advanced"]').hidden = next !== 'advanced';
    qa('[data-ui-mode]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.uiMode===next)));
    if (next === 'simple' && advancedIds.includes(active)) show('launcher', true);
    refreshBubbles(true);
  }
  function show(dest, instant = false) {
    if(dest === 'advanced') { setMode('advanced'); dest = 'cs2'; }
    if(advancedIds.includes(dest)) setMode('advanced');
    active = dest;
    qa('.tab-panel').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==dest));
    const adv = advancedIds.includes(dest);
    q('#lg-advanced-wrap').hidden = !adv;
    const main = adv ? 'advanced' : ['inventory','skins'].includes(dest) ? 'faceit' : dest;
    qa('#lg-main-tabs [data-dest]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.dest===main)));
    qa('#lg-advanced-tabs [data-dest]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.dest===dest||dest==='builder'&&b.dataset.dest==='scripts')));
    if(['faceit','inventory','skins'].includes(dest)) {
      if(dest==='faceit') q('[data-panel="faceit"] .lg-page-head').after(q('#lg-stats-tabs'));
      else q(`[data-panel="${dest}"]`).prepend(q('#lg-stats-tabs'));
      qa('#lg-stats-tabs [data-dest]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.dest===dest)));
    }
    q('.scroll').scrollTop = 0;
    refreshBubbles(instant);
    if(dest==='faceit') fcRenderDashboard();
  }
  const flights = new WeakMap();
  // Read the current presentation value before interruption. WAAPI hands transform
  // samples to the compositor; no perpetual frame loop, inherited animated vars or blur.
  function moveBubble(strip, instant = false) {
    const bubble = strip.querySelector(':scope > .lg-bubble');
    const selected = strip.querySelector(':scope > button[aria-selected="true"]');
    if(!bubble||!selected||!strip.getClientRects().length) return;
    const from = getComputedStyle(bubble).transform;
    const previous=flights.get(bubble);
    let vx=0,vy=0;
    if(previous?.animation.playState==='running') {
      const i=Math.min(59,Math.floor(Number(previous.animation.currentTime||0)/500*60));
      vx=(previous.points[i+1].x-previous.points[i].x)*120;
      vy=(previous.points[i+1].y-previous.points[i].y)*120;
    }
    const sr = strip.getBoundingClientRect(), tr = selected.getBoundingClientRect();
    const x = tr.left-sr.left-strip.clientLeft, y=tr.top-sr.top-strip.clientTop;
    const w = tr.width, h=tr.height;
    // Base size is static; use transforms for travel and stretch, never width animation.
    const bw=100, bh=44;
    const end=`translate(${x}px,${y}px) scale(${w/bw},${h/bh})`;
    bubble.getAnimations().forEach(a=>a.cancel());
    bubble.style.transform=end;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(instant||from==='none'||document.hidden) return;
    if(reduced) { bubble.animate([{opacity:.65},{opacity:1}],{duration:160}); return; }
    const start = new DOMMatrix(from), tx=start.e, ty=start.f, sx=start.a, sy=start.d;
    const dx=x-tx, dy=y-ty;
    // Traditional spring from animate/STANDARDS: mass 1, stiffness 100, damping 10.
    // Compress the physical samples into the recommended 0.5 s settle window.
    const response=t=>1-Math.exp(-5*t)*(Math.cos(Math.sqrt(75)*t)+5/Math.sqrt(75)*Math.sin(Math.sqrt(75)*t));
    // Carry screen velocity through a reversal; convert real seconds to the
    // compressed physical clock (1.2 / 0.5), rather than restarting at rest.
    const position=(target,start,velocity,t)=>target+Math.exp(-5*t)*((start-target)*Math.cos(Math.sqrt(75)*t)+(velocity/2.4+5*(start-target))/Math.sqrt(75)*Math.sin(Math.sqrt(75)*t));
    const points=[];
    const frames=Array.from({length:61},(_,i)=>{
      const p=i/60, r=i===60?1:response(p*1.2);
      const px=i===60?x:position(x,tx,vx,p*1.2), py=i===60?y:position(y,ty,vy,p*1.2);
      points.push({x:px,y:py});
      const stretch=1+Math.sin(Math.PI*p)*.12;
      return {offset:p,transform:`translate(${px}px,${py}px) scale(${(sx+(w/bw-sx)*r)*(Math.abs(dx)>Math.abs(dy)?stretch:1)},${(sy+(h/bh-sy)*r)*(Math.abs(dy)>Math.abs(dx)?stretch:1)})`};
    });
    const animation=bubble.animate(frames,{duration:500,easing:'linear'});
    flights.set(bubble,{animation,points});
  }
  function refreshBubbles(instant=false) { qa('.lg-segments').forEach(s=>moveBubble(s,instant)); }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button'); if(!b)return;
    if(b.dataset.dest) show(b.dataset.dest,e.detail===0);
    else if(b.dataset.uiMode) setMode(b.dataset.uiMode);
    else if(b.dataset.themePick) { root.dataset.theme=b.dataset.themePick;refreshBubbles(true); }
    else if(b.matches('[role="switch"]')) { b.setAttribute('aria-checked',String(b.getAttribute('aria-checked')!=='true'));const tag=b.closest('.lg-option')?.querySelector('.lg-clip-tag');if(tag)tag.firstChild.textContent=b.getAttribute('aria-checked')==='true'?'On':'Off'; }
    else if(b.closest('.lg-segments') && !b.dataset.fcSource) {
      const strip=b.closest('.lg-segments'); strip.querySelectorAll(':scope > button').forEach(x=>x.setAttribute('aria-selected',String(x===b)));moveBubble(strip,e.detail===0);
    }
    if(b.dataset.intent) { qa('[data-intent]').forEach(x=>x.setAttribute('aria-pressed',String(x===b))); }
  });
  document.addEventListener('keydown',e=>{
    const strip=e.target.closest('.lg-segments');
    if(!strip||!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    const buttons=[...strip.querySelectorAll(':scope > button')].filter(b=>!b.hidden);
    const current=buttons.indexOf(document.activeElement);if(current<0)return;
    const i=e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)+buttons.length)%buttons.length;
    e.preventDefault();buttons[i].focus();buttons[i].click();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)qa('.lg-segments .lg-bubble').forEach(b=>b.getAnimations().forEach(a=>a.finish()));qa('.lg-option').forEach(el=>el.classList.remove('lg-previewing'));});
  qa('.lg-option').forEach(el=>{
    let timer;const stop=()=>{clearTimeout(timer);el.classList.remove('lg-previewing');};
    const start=()=>{stop();if(document.hidden)return;el.classList.add('lg-previewing');timer=setTimeout(stop,5000);};
    el.addEventListener('pointerenter',()=>{if(matchMedia('(hover:hover) and (pointer:fine)').matches)start();});
    el.addEventListener('pointerleave',stop);el.addEventListener('focusin',start);el.addEventListener('focusout',stop);
    new IntersectionObserver(entries=>{if(!entries[0].isIntersecting)stop();}).observe(el);
  });
  let setupToken=0;
  q('#lg-setup').addEventListener('click',async()=>{
    const token=++setupToken;
    qa('[data-part]').forEach(p=>p.classList.remove('lg-done'));
    q('.lg-auto-note').textContent='Previewing your setup…';
    for(const part of qa('[data-part]')) {
      await new Promise(r=>setTimeout(r,300));if(token!==setupToken)return;
      part.classList.add('lg-done');
    }
    q('.lg-auto-note').textContent='Preview complete · no settings were changed.';
  });
  // Small, separate highlight layer moves with the pointer. Text is never filtered.
  qa('.lg-glass').forEach(el=>{
    const light=document.createElement('span');light.className='lg-pointer-light';light.setAttribute('aria-hidden','true');el.append(light);
    el.addEventListener('pointermove',e=>{if(!matchMedia('(hover:hover) and (pointer:fine)').matches||matchMedia('(prefers-reduced-motion:reduce)').matches)return;const r=el.getBoundingClientRect();light.style.transform=`translate(${e.clientX-r.left-120}px,${e.clientY-r.top-80}px)`;});
  });
  q('#lg-settings').addEventListener('toggle',()=>refreshBubbles(true));
  new ResizeObserver(()=>refreshBubbles(true)).observe(q('.stage'));
  window.LiquidGlass = { show, setMode, refreshBubbles, concept, async ready() { await document.fonts.ready;await Promise.race([Promise.all(qa('img[src]').filter(i=>i.getClientRects().length).map(i=>{i.loading='eager';return i.decode().catch(()=>{});})),new Promise(r=>setTimeout(r,1500))]);refreshBubbles(true); } };
  // Real Stats renderer / canned API shapes from the existing browser harness.
  // Wrap decoration so source changes and real renderer resizes share the bubble.
  const originalDashboard = fcRenderDashboard;
  fcRenderDashboard = function() {
    originalDashboard();
    const sources=q('.fc-sources');
    if(sources) {
      sources.classList.add('lg-segments','lg-glass');
      sources.insertAdjacentHTML('afterbegin','<span class="lg-bubble" aria-hidden="true"></span>');
      sources.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',b.getAttribute('aria-pressed')));
      moveBubble(sources,true);
    }
    const metrics=q('.fc-metric');
    if(metrics) {
      metrics.classList.add('lg-segments','lg-glass');
      metrics.insertAdjacentHTML('afterbegin','<span class="lg-bubble" aria-hidden="true"></span>');
      metrics.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',b.getAttribute('aria-pressed')));
      moveBubble(metrics,true);
    }
  };
  heard = true;
  fixture.matches.forEach((m,i)=>{m.played_at=Math.floor(Date.now()/1000)-i*86400-7200;m.kd=[1.43,.93,1.65,1.24,.84,1.52][i%6];m.map=['de_mirage','de_inferno','de_nuke','de_ancient','de_dust2'][i%5];});
  answer=structuredClone(fixture);fcData=structuredClone(fixture);statsData=statsReply('all');
  fcSource='all';fcLoading=false;fcLoadError='';fcRenderDashboard();
  qa('.fc-surface').forEach(el=>el.classList.add('lg-glass'));
  q('#play').addEventListener('click',()=>{ q('#play-sub').textContent='Concept preview'; });
  setMode(params.get('screen')==='advanced'?'advanced':'simple');
  show(params.get('screen')==='stats'?'faceit':params.get('screen')==='advanced'?'cs2':'launcher',true);
  root.dataset.conceptReady = 'true';
})();
