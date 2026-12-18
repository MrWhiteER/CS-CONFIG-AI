/* Simple settings use the existing cfg scan/model/write path. No invented defaults.
   Original SVG studies, one finite WAAPI timeline per interested card, no idle loop. */
(() => {
  'use strict';
  const root=document.getElementById('prism-simple');
  if(!root)return;
  const app=document.getElementById('prism-app'),grid=document.getElementById('simple-options');
  const note=document.getElementById('simple-status'),retry=document.getElementById('simple-retry');
  const reduce=matchMedia('(prefers-reduced-motion:reduce)'),fine=matchMedia('(hover:hover) and (pointer:fine)');
  const options=[
    {id:'contrast',name:'r_player_visibility_mode',label:'Player contrast',on:'1',off:'0',values:['0','1','2'],icon:'M4 19 9 5h6l5 14M7 14h10M12 3v18',tip:'Make players stand out from the scenery.',copy:'Separate player shapes from busy scenery.',before:'Without contrast',after:'Boosted contrast'},
    {id:'recoil',name:'cl_crosshair_recoil',label:'Follow recoil',on:'1',off:'0',icon:'M12 3v5m0 8v5M3 12h5m8 0h5M9 9h6v6H9z',tip:'Let the crosshair follow weapon recoil.',copy:'See the crosshair move with each shot.',before:'Fixed crosshair',after:'Follows recoil'},
    {id:'rotate',name:'cl_radar_rotate',label:'Rotate radar',on:'1',off:'0',icon:'M5 8a8 8 0 1 1-1 8M5 3v5h5m2 1-3 7 7-3z',tip:'Turn the radar map as your view turns.',copy:'Keep your direction facing up on the radar.',before:'North stays up',after:'View stays up'},
    {id:'radar',name:'cl_radar_always_centered',label:'Wider radar view',on:'0',off:'1',icon:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 7h10v10H7z',tip:'Let the radar move off center to fit more of the map.',copy:'Let the map fit instead of centering on you.',before:'Always centered',after:'More map in view'},
    {id:'audio',name:'snd_mute_losefocus',label:'Background audio',on:'0',off:'1',icon:'M3 9h4l5-4v14l-5-4H3zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',tip:'Keep game audio playing when you switch to another app.',copy:'Keep hearing the game after you switch apps.',before:'Muted away',after:'Audio stays on'}
  ];
  let data=null,dataKey=null,loading=null,refreshAgain=false,busy=false,epoch=0,hovered=null,focused=null,active=null;
  const timelines=new Map(),inView=new WeakMap();
  const sceneVisible=card=>!document.hidden&&app.dataset.workspace==='play'&&app.dataset.uiMode==='simple'&&inView.get(card)!==false;
  const identity=()=>String(currentAccount())+'|'+document.getElementById('cfg-folder').value.trim();
  const item=option=>dataKey===identity()?data?.settings?.find(x=>x.name===option.name):null;
  const conflict=option=>[...cs2Edits.values()].some(x=>x.name===option.name)||[...cfgEdits.values()].some(x=>x.name===option.name);
  const blocked=()=>busy||!!loading||document.getElementById('prism-quicksetup')?.getAttribute('aria-busy')==='true'||(typeof profileApplyBusy!=='undefined'&&profileApplyBusy);
  function message(text,error=false) {note.textContent=text;root.dataset.state=error?'error':'ready';retry.hidden=!error;}
  // Hand-drawn geometry: a fictional folded-concrete training court, never a game asset.
  function courtyard(id) {
    return `<defs><linearGradient id="ss-sky-${id}" x2="0" y2="1"><stop stop-color="#172b40"/><stop offset="1" stop-color="#51727e"/></linearGradient><linearGradient id="ss-floor-${id}" x2="0" y2="1"><stop stop-color="#354554"/><stop offset="1" stop-color="#141f30"/></linearGradient></defs>
      <path fill="url(#ss-sky-${id})" d="M0 0h240v148H0z"/><path fill="#1c2d3f" d="M0 42 57 30v48H0zM173 27h45v60h-45z"/><path fill="#3d5664" d="m16 52 54-11v48H16zM159 50l81-20v65h-81z"/>
      <path fill="#73909a" opacity=".35" d="m21 55 44-9v3l-44 9zM165 55l70-18v3l-70 18z"/><path fill="url(#ss-floor-${id})" d="M0 89h240v59H0z"/>
      <path stroke="#6a8591" stroke-width=".5" opacity=".45" d="m120 86-97 62m97-62 21 62m-21-62 111 62M0 114h240M0 139h240"/>
      <path fill="#1a2939" d="M93 39h45v54H93z"/><path fill="#435e69" d="M96 42h39v48H96z"/><path fill="#283d4b" d="M99 45h33v45H99z"/>
      <path stroke="#7f969e" stroke-width="1" opacity=".3" d="M102 45v45m8-45v45m8-45v45m8-45v45"/>
      <path fill="#a38363" d="M39 86h29v25H39z"/><path fill="#5a4e49" d="m68 86 10-5v25l-10 5z"/><path fill="#c5a17a" d="m39 86 10-5h29l-10 5z"/>
      <path fill="#1c3441" d="M185 75h31v35h-31z"/><path class="ss-accent" opacity=".35" d="M186 77h2v30h-2z"/>
      <path fill="#314653" d="m168 35 12-3v-8l-12 3z"/><path fill="#577681" d="m168 27 12-3 7 3-12 3z"/><path stroke="#445c67" d="M170 35v13m8-15v13"/>
      <ellipse cx="120" cy="111" rx="17" ry="3" fill="#070e1b" opacity=".5"/>`;
  }
  const target=`<path fill="#425969" stroke="#8d9ba0" stroke-width=".7" d="m112 73-7 5-3 17 6 2 3-12-1 18h7l3-9 3 9h7l-1-18 3 12 6-2-3-17-7-5z"/><path fill="#647583" d="M113 60q7-5 14 0l1 11-6 5h-4l-6-5z"/><path fill="#182d3c" d="m113 64 14-1-1 5-12 1z"/><path fill="#7f929b" d="m111 78 18-1-3 11h-12z"/><path fill="#263f4f" d="m112 91-2 20h7l3-16 4 16h7l-3-20z"/>`;
  const crosshair=`<path d="M-8 0h5m6 0h5M0-8v5m0 6v5" stroke-width="1.5" fill="none"/>`;
  const map=`<path fill="#3c5263" stroke="#7a939c" stroke-width="1.3" d="M45 24h63v21h32V24h52v26h20v46h-27v30h-51v-19h-24v19H44V91H24V51h21z"/><path fill="#172c3c" stroke="#708993" d="M63 43h26v25H63zM154 44h22v25h-22zM61 89h28v17H61zM139 86h27v21h-27z"/><path stroke="#9db3b7" opacity=".5" stroke-dasharray="2 3" fill="none" d="M46 71h68v17h69M121 45v45"/><circle class="ss-accent" cx="52" cy="78" r="3"/><circle fill="#c7ad7b" cx="181" cy="80" r="3"/>`;
  function scene(option) {
    let art='';
    if(['contrast','recoil'].includes(option.id)) {
      art=courtyard(option.id)+`<g>${target}</g>`;
      if(option.id==='contrast')art+=`<g data-clip="contrast" fill="none" stroke="#d9f8ec" stroke-width="2.2"><path d="m112 60 8-3 7 3 1 11-3 4 10 3 3 17-6 2-3-12 2 26h-7l-4-16-3 16h-7l1-26-3 12-6-2 3-17 10-4-3-3z"/></g><g transform="translate(120 83)" class="ss-line">${crosshair}</g>`;
      else art+=`<g data-clip="shots" fill="#e5c795"><circle cx="120" cy="85" r="1.5"/><circle cx="121" cy="79" r="1.5"/><circle cx="124" cy="72" r="1.5"/><circle cx="130" cy="62" r="1.5"/></g><g transform="translate(120 85)"><g data-clip="recoil" class="ss-line">${crosshair}</g></g><path fill="#344c5d" stroke="#8b9d9d" stroke-width=".8" d="m150 148-11-18-12-7-1-14 6-3 9 16 22 7 11 19z"/><path fill="#99abb0" d="m127 109-4-8 4-2 6 9z"/>`;
    } else if(['rotate','radar'].includes(option.id)) {
      art=`<path fill="#142638" d="M0 0h240v148H0z"/><path stroke="#385568" opacity=".3" stroke-width=".5" d="M0 25h240M0 50h240M0 75h240M0 100h240M0 125h240M25 0v148M50 0v148M75 0v148M100 0v148M125 0v148M150 0v148M175 0v148M200 0v148M225 0v148"/><g data-clip="world">${map}</g><g data-clip="player"><circle cx="120" cy="78" r="9" fill="#132637" stroke="#9dbbc5" opacity=".9"/><path class="ss-accent" d="m120 71 4 11-4-2-4 2z"/></g><path stroke="#bbd1d9" opacity=".5" fill="none" d="M9 34v-8h8m206 0h8v8M9 122v8h8m206 0h8v-8"/>`;
    } else {
      art=courtyard('audio')+`<g>${target}</g><g data-clip="desktop"><rect x="14" y="35" width="132" height="100" rx="5" fill="#1b2c42" stroke="#9babb6"/><path fill="#516c82" d="M15 40q0-4 4-4h122q4 0 4 4v10H15z"/><circle cx="23" cy="43" r="2" fill="#a5b4bd"/><path stroke="#7f98ab" stroke-width="4" d="M28 65h50m-50 13h101m-101 11h101m-101 11h69"/><rect x="28" y="114" width="40" height="9" rx="3" fill="#526e86"/></g><g transform="translate(174 69)"><path class="ss-accent" d="M0 0h8l12-10v36L8 16H0z"/><g data-clip="waves" stroke="#c7e3e5" stroke-width="2" fill="none"><path d="M26-2q13 10 0 20m7-27q23 17 0 34"/></g><path data-clip="muted" stroke="#b9ccd3" stroke-width="2" d="m26 0 15 16m0-16L26 16"/></g>`;
    }
    return `<svg class="simple-scene" viewBox="0 0 240 148" width="240" height="148" aria-hidden="true" focusable="false">${art}</svg>`;
  }
  grid.innerHTML=options.map(o=>`<article class="simple-card" data-prism-glass="panel" data-option="${o.id}"><div class="simple-preview" aria-hidden="true">${scene(o)}<span class="simple-preview-label" data-preview-label="off">${o.before}</span><span class="simple-preview-label" data-preview-label="on">${o.after}</span><span class="simple-clip-track"></span></div><div class="simple-card-copy"><button type="button" class="simple-switch" id="simple-${o.id}" role="switch" aria-checked="false" aria-label="${o.label}" aria-describedby="simple-copy-${o.id}" data-tooltip="${o.tip}" disabled><span class="prism-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${o.icon}"/></svg></span><span class="simple-switch-name">${o.label}<span class="simple-switch-state">Reading…</span></span><span class="simple-switch-track" aria-hidden="true"></span></button><p id="simple-copy-${o.id}">${o.copy}</p></div></article>`).join('');
  function sync(next) {
    if(next?.settings){data=next;dataKey=identity();}
    for(const o of options) {
      const x=item(o),b=document.getElementById('simple-'+o.id),raw=x?.value;
      const value=raw==null||String(raw).trim()===''?null:String(Number(raw));
      const unset=!!x?.unset||value===null,valid=unset||!!(o.values||['0','1']).includes(value);
      const on=!unset&&(o.id==='contrast'?Number(value)>0:value===o.on);
      b.setAttribute('aria-checked',String(on));b.disabled=!x||!valid||x.spec?.readonly||blocked()||conflict(o);
      const state=conflict(o)?'Unsaved in Advanced':!x?'Unavailable':x.spec?.readonly?'Read only':!valid?'Custom · Advanced':unset?'Not set':on?'On':'Off';
      const label=b.querySelector('.simple-switch-state');if(label.textContent!==state)label.textContent=state;
      b.closest('.simple-card').dataset.unset=String(unset);
    }
  }
  async function refresh() {
    if(!startup.finished)return;
    if(loading||busy){refreshAgain=true;return loading;}
    const version=epoch,key=identity();
    message('Reading your saved game settings…');root.dataset.state='loading';
    loading=(async()=>{
      try {
        // Existing loader scans the selected folder and preserves Advanced edits.
        const loaded=await loadCs2Settings(false,true,()=>version===epoch&&key===identity());
        if(version!==epoch||key!==identity())return;
        if(!loaded)throw Error('Could not read game settings. Check your config folder and try again.');
        if(!cs2Data?.settings||!document.getElementById('cfg-folder').value.trim())throw Error('Choose a config folder in gear to use these options.');
        sync(cs2Data);message('Saved to your config when changed. Use your apply key or next launch to use them in CS2.');
      } catch(error) {if(version===epoch) {data=null;sync();message(error.message||'Could not read settings. Try again.',true);}}
      finally {loading=null;sync();if(refreshAgain){refreshAgain=false;refresh();}}
    })();
    return loading;
  }
  async function save(option) {
    if(document.getElementById('simple-'+option.id).disabled||blocked()||conflict(option)||!item(option))return;
    const x=item(option),version=epoch,key=identity(),oldOn=document.getElementById('simple-'+option.id).getAttribute('aria-checked')==='true';
    busy=true;root.setAttribute('aria-busy','true');sync();
    const card=document.querySelector(`[data-option="${option.id}"]`);card.dataset.pending='true';
    message('Saving '+option.label.toLowerCase()+'…');
    try {
      const value=oldOn?option.off:option.on;
      const change={name:x.name,value,file:x.file,line:x.line,source:x.source,unset:x.unset};
      const result=await api('/api/cfg/settings/apply',{account:currentAccount(),changes:[change]});
      if(!Array.isArray(result?.applied)||!result.applied.some(a=>a.name===x.name&&String(a.value)===value))throw Error('The app did not confirm this setting. Read settings again before retrying.');
      if(version!==epoch||key!==identity())return;
      x.value=value;x.unset=false;sync();
      // Re-read current file/line locations without clearing any pending edits.
      const loaded=await loadCs2Settings(false,true,()=>version===epoch&&key===identity());
      if(version!==epoch||key!==identity())return;
      if(!loaded)throw Error('The save was accepted, but settings could not be read back. Read settings again.');
      sync(cs2Data);
      if(String(item(option)?.value)!==value)throw Error('The saved value did not match when read back. Read settings again before retrying.');
      message(option.label+' saved. Use your apply key or next launch to use it in CS2.');
    } catch(error) {
      if(version===epoch&&key===identity()) {data=null;message('Could not confirm '+option.label.toLowerCase()+'. '+(error.message||'Read settings again, then retry.'),true);}
    } finally {
      busy=false;root.setAttribute('aria-busy','false');card.dataset.pending='false';sync();
      if(refreshAgain){refreshAgain=false;refresh();}
    }
  }
  function timeline(card) {
    if(timelines.has(card))return timelines.get(card);
    const animations=[],duration=4600;
    const animate=(selector,frames,easing='linear')=>{
      const el=card.querySelector(selector);if(!el)return;
      const a=el.animate(frames,{duration,easing,fill:'both'});a.pause();a.currentTime=0;animations.push(a);
    };
    const phases=(off,on)=>[{...off,offset:0},{...off,offset:.44},{...on,offset:.5},{...on,offset:1}];
    animate('[data-preview-label="off"]',phases({opacity:1},{opacity:0}));
    animate('[data-preview-label="on"]',phases({opacity:0},{opacity:1}));
    animate('.simple-clip-track',[{transform:'scaleX(0)'},{transform:'scaleX(1)'}]);
    const id=card.dataset.option;
    if(id==='contrast')animate('[data-clip="contrast"]',phases({opacity:0},{opacity:.7}));
    if(id==='recoil') {
      const shot=[{transform:'translate(0,0)',offset:0},{transform:'translate(0,0)',offset:.54},{transform:'translate(1px,-6px)',offset:.65},{transform:'translate(4px,-13px)',offset:.76},{transform:'translate(11px,-23px)',offset:.88},{transform:'translate(11px,-23px)',offset:1}];
      animate('[data-clip="recoil"]',shot);
      animate('[data-clip="shots"]',[{opacity:0,offset:0},{opacity:1,offset:.28},{opacity:1,offset:.44},{opacity:0,offset:.5},{opacity:1,offset:.88},{opacity:1,offset:1}]);
    }
    if(id==='rotate') {
      animate('[data-clip="world"]',[{transform:'rotate(0deg)',offset:0},{transform:'rotate(0deg)',offset:.5},{transform:'rotate(-46deg)',offset:.85},{transform:'rotate(-46deg)',offset:1}]);
      animate('[data-clip="player"]',[{transform:'rotate(0deg)',offset:0},{transform:'rotate(46deg)',offset:.32},{transform:'rotate(46deg)',offset:.44},{transform:'rotate(0deg)',offset:.5},{transform:'rotate(0deg)',offset:1}]);
    }
    if(id==='radar') {
      animate('[data-clip="world"]',phases({transform:'translate(66px,-4px) scale(1.35)'},{transform:'translate(0,0) scale(.9)'}));
      animate('[data-clip="player"]',phases({transform:'translate(0,0)'},{transform:'translate(-60px,0)'}));
    }
    if(id==='audio') {
      animate('[data-clip="desktop"]',[{opacity:0,offset:0},{opacity:1,offset:.2},{opacity:1,offset:1}]);
      animate('[data-clip="muted"]',phases({opacity:1},{opacity:0}));
      animate('[data-clip="waves"]',phases({opacity:0},{opacity:1}));
    }
    timelines.set(card,animations);return animations;
  }
  function playback() {
    const next=hovered||focused;
    const changed=active!==next;
    for(const [card,animations] of timelines)if(card!==next||!sceneVisible(card)||reduce.matches) {animations.forEach(a=>a.pause());card.dataset.preview='paused';}
    active=null;
    if(!next||!sceneVisible(next)||reduce.matches)return;
    const animations=timeline(next);
    if(animations.every(a=>a.currentTime>=a.effect.getTiming().duration)) {
      if(!changed){next.dataset.preview='finished';active=next;return;}
      animations.forEach(a=>a.currentTime=0);
    }
    animations.forEach(a=>a.play());next.dataset.preview='playing';active=next;
  }
  const observer=new IntersectionObserver(entries=>{entries.forEach(e=>inView.set(e.target,e.isIntersecting));playback();},{root:document.querySelector('.scroll'),threshold:.15});
  grid.querySelectorAll('.simple-card').forEach(card=>{
    observer.observe(card);
    card.addEventListener('pointerenter',e=>{if(fine.matches&&e.pointerType!=='touch'){hovered=card;playback();}});
    card.addEventListener('pointerleave',()=>{if(hovered===card)hovered=null;playback();});
    card.addEventListener('focusin',()=>{focused=card;playback();});
    card.addEventListener('focusout',e=>{if(!card.contains(e.relatedTarget)){focused=null;playback();}});
    card.querySelector('button').addEventListener('click',()=>save(options.find(o=>o.id===card.dataset.option)));
  });
  function visibility() {playback();if(sceneVisible(root)&&(!data||dataKey!==identity())&&startup.finished)refresh();sync();}
  new MutationObserver(visibility).observe(app,{attributes:true,attributeFilter:['data-ui-mode','data-workspace']});
  new MutationObserver(()=>sync()).observe(document.getElementById('prism-quicksetup'),{attributes:true,attributeFilter:['aria-busy']});
  document.addEventListener('visibilitychange',playback);
  document.addEventListener('cs2cfg:ready',visibility);
  document.addEventListener('cs2cfg:tabchange',visibility);
  reduce.addEventListener('change',()=>{if(reduce.matches){timelines.forEach(a=>a.forEach(a=>a.cancel()));timelines.clear();}playback();});
  fine.addEventListener('change',()=>{hovered=null;playback();});
  window.addEventListener('blur',()=>{hovered=null;focused=null;playback();});
  retry.addEventListener('click',refresh);
  globalThis.PrismSimple=Object.freeze({sync,refresh,invalidate(){epoch++;data=null;dataKey=null;message('Reading your saved game settings…');sync();},get saving(){return busy;},get active(){return active?.dataset.option||null;}});
  visibility();
})();
