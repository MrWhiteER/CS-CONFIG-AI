/* Combined stats presentation. API and FACEIT scoreboard handlers stay in index.html. */
let fcMetric = 'kd';
const FC_LEVEL_COLORS = ['', '#eeeeee', '#1ce400', '#1ce400', '#ffc800', '#ffc800', '#ffc800', '#ffc800', '#ff6309', '#ff6309', '#ff1f00'];
const fcNumber = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const fcValue = (v, digits=0) => fcNumber(v) === null ? '—' : v.toFixed(digits);
const fcKD = m => fcNumber(m.kd);
/* Plain names only: nothing on screen reads like de_dust2 or scrimcomp2v2.
   Mirrors cs2cfg/maps.py (tests/test_maps.py keeps the two in step). */
const FC_MAP_NAMES = {"de_dust2": "Dust II", "de_mirage": "Mirage", "de_inferno": "Inferno", "de_nuke": "Nuke", "de_ancient": "Ancient", "de_ancient_night": "Ancient Night", "de_anubis": "Anubis", "de_vertigo": "Vertigo", "de_overpass": "Overpass", "de_train": "Train", "de_cache": "Cache", "de_cbble": "Cobblestone", "de_tuscan": "Tuscan", "de_basalt": "Basalt", "de_edin": "Edin", "de_palais": "Palais", "de_whistle": "Whistle", "de_thera": "Thera", "de_mills": "Mills", "de_memento": "Memento", "de_assembly": "Assembly", "de_jura": "Jura", "de_grail": "Grail", "de_brewery": "Brewery", "de_dogtown": "Dogtown", "de_golden": "Golden", "de_rooftop": "Rooftop", "de_palacio": "Palacio", "de_shortdust": "Shortdust", "de_lake": "Lake", "de_bank": "Bank", "de_safehouse": "Safehouse", "de_sanctum": "Sanctum", "de_poseidon": "Poseidon", "de_stronghold": "Stronghold", "de_vineyard": "Vineyard", "de_overpass_night": "Overpass Night", "cs_italy": "Italy", "cs_office": "Office", "cs_agency": "Agency", "cs_militia": "Militia", "cs_assault": "Assault", "ar_baggage": "Baggage", "ar_shoots": "Shoots", "ar_shoots_night": "Shoots Night", "ar_pool_day": "Pool Day", "ar_lunacy": "Lunacy", "ar_monastery": "Monastery"};
const FC_MAP_ALIASES = {"de_dustii": "de_dust2", "de_dust_ii": "de_dust2", "de_dust": "de_dust2", "de_cobblestone": "de_cbble", "de_italy": "cs_italy", "de_office": "cs_office", "de_agency": "cs_agency", "de_militia": "cs_militia", "de_baggage": "ar_baggage", "de_shoots": "ar_shoots", "de_pool_day": "ar_pool_day", "de_poolday": "ar_pool_day"};
const FC_MODE_NAMES = {"premier": "Premier", "competitive": "Competitive", "scrimcomp2v2": "Wingman", "wingman": "Wingman", "casual": "Casual", "deathmatch": "Deathmatch", "gungameprogressive": "Arms Race", "armsrace": "Arms Race", "gungametrbomb": "Demolition", "survival": "Danger Zone", "cooperative": "Co-op", "coopmission": "Co-op Strike", "training": "Training", "custom": "Custom", "retakes": "Retakes", "skirmish": "War Games", "faceit": "FACEIT", "5v5": "5v5"};
const FC_MAP_PREFIX = /^(de|cs|ar|dz|gd|aim|fy|awp|mg|wp|coop|lobby)_/i;
const fcFlat = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const FC_MAP_BY_NAME = Object.fromEntries(Object.entries(FC_MAP_NAMES).map(([k,v]) => [fcFlat(v), k]));
function fcMapId(map) {
  const key = String(map || '').trim().toLowerCase().replace(/\\/g,'/').split('/').pop().replace(/\s+/g,'_');
  if (!key) return '';
  if (Object.hasOwn(FC_MAP_NAMES, key)) return key;
  if (Object.hasOwn(FC_MAP_ALIASES, key)) return FC_MAP_ALIASES[key];
  const flat = fcFlat(key.replace(FC_MAP_PREFIX, ''));
  if (Object.hasOwn(FC_MAP_BY_NAME, flat)) return FC_MAP_BY_NAME[flat];
  return FC_MAP_PREFIX.test(key) || key.includes('_') ? key : 'de_' + key;
}
function fcMapName(map) {
  const key = fcMapId(map);
  if (!key) return 'Unknown map';
  if (Object.hasOwn(FC_MAP_NAMES, key)) return FC_MAP_NAMES[key];
  return key.replace(FC_MAP_PREFIX, '').split(/[_-]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Unknown map';
}
/* The mode as CS2 shows it: the game's own icon (from the player's install)
   beside the name. Premier's icon is the game's wide wordmark, so it stands
   in for the word. No icon (no CS2 here): just the name. */
/* FACEIT matches get FACEIT's own wordmark in the same spot, the way Premier
   gets CS2's: an orange badge with the logo (faceit-logo.svg as a mask). */
function fcFaceitBadge() {
  return '<span class="fc-faceit-badge" role="img" aria-label="FACEIT"><i></i></span>';
}
function fcModeLabel(mode) {
  const name = fcModeName(mode);
  if (!name) return '—';
  const key = name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  return '<span class="fc-mode-label" title="'+esc(name)+'"><img class="fc-mode-icon" src="/mode-icon/'+encodeURIComponent(key)+'.svg" alt="" '+
    'onload="if(this.naturalWidth>2*this.naturalHeight)this.parentNode.classList.add(\'fc-wordmark\')" onerror="this.remove()"><span class="fc-mode-name">'+esc(name)+'</span></span>';
}
function fcModeName(mode) {
  const text = String(mode || '').trim();
  if (!text) return '';
  return FC_MODE_NAMES[text.toLowerCase().replace(/[\s_-]/g, '')] ||
    text.split(/[\s_-]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}
/* Bundled thumbnails are available as soon as Stats opens. */
const FC_MAP_PLAIN = 'assets/maps/fallback.webp';
/* Map banner = CS2's own loading-screen picture, cut from the player's install
   (/map-art/). No CS2 on this PC: the bundled drawn art, then the plain card. */
function fcMapAsset(map) {
  const key = fcMapId(map);
  return /^[a-z0-9_]{2,48}$/.test(key) ? '/map-art/' + key + '.png' : FC_MAP_PLAIN;
}
function fcMapLogo(map) {
  const key = fcMapId(map);
  return /^[a-z0-9_]{2,48}$/.test(key) ? '<img class="fc-map-logo" data-tip="' + esc(fcMapName(map)) + ' logo" src="/map-logo/' + key + '.png" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '';
}
function fcMapFallback(img) {
  const key = fcMapId(img.dataset.map || '');
  const drawn = Object.hasOwn(FC_MAP_NAMES, key) ? 'assets/maps/' + key + '.webp' : '';
  if (drawn && !img.src.endsWith(drawn)) { img.src = drawn; return; }
  img.onerror = null;
  img.src = FC_MAP_PLAIN;
}
function fcWhen(m, full=false) {
  return fcNumber(m.played_at) > 0 ? (full || m.played_at>Date.now()/1000 ? new Date(m.played_at*1000).toLocaleString() : ago(m.played_at)) : 'Time unavailable';
}
function fcDelta(v) {
  return fcNumber(v) === null ? '—' : (v>0?'+':'') + v;
}
function fcChartWidth(metric) {
  const width=document.querySelector('[data-panel="faceit"]').clientWidth;
  const elo=statsData?.faceit?.linked===true && fcSource!=='cs2';
  if(width<=700) return Math.max(240,width-36);
  if(width<=900) return metric!=='elo' && elo ? width-36 : (width-14)/2-36;
  return elo ? (width-28)*1.2/3.4-36 : (width-14)*1.6/2.6-36;
}
/* Values stay at their chronological index. A missing ELO breaks the path;
   it is never reconstructed from today's rating or joined across a gap. */
function fcLineChart(matches, metric, mini=false) {
  const values = matches.map(m => metric==='kd' ? fcKD(m) :
    metric==='elo' ? (fcNumber(m.elo)>0 ? m.elo : null) : fcNumber(m.adr));
  const valid = values.filter(v=>v!==null);
  if (!valid.length) return '<p class="fc-caption">No '+(metric==='elo'?'ELO':metric.toUpperCase())+' readings in these matches.</p>';
  const w=mini?600:Math.round(fcChartWidth(metric)), h=mini?100:170, left=mini?5:40, right=mini?5:15, top=14, bottom=mini?5:29;
  let lo=Math.min(...valid), hi=Math.max(...valid);
  const pad = Math.max((hi-lo)*.15, metric==='elo'?10:metric==='kd'?.1:5);
  lo=Math.max(0,lo-pad); hi+=pad;
  const x=i=>left + (w-left-right)*(values.length===1?.5:i/(values.length-1));
  const y=v=>h-bottom-(v-lo)/(hi-lo)*(h-top-bottom);
  let path='', connected=false;
  values.forEach((v,i)=>{if(v===null){connected=false;return;} path+=(connected?'L':'M')+x(i).toFixed(2)+','+y(v).toFixed(2)+' ';connected=true;});
  const label=metric==='kd'?'K/D':metric.toUpperCase();
  const ticks=mini?'':[lo,(lo+hi)/2,hi].map(v=>'<line class="fc-grid" x1="'+left+'" x2="'+(w-right)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(left-8)+'" y="'+(y(v)+4)+'" text-anchor="end">'+fcValue(v,metric==='kd'?2:0)+'</text>').join('');
  const points=values.map((v,i)=>v===null?'':'<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(mini?2.5:3.5)+'"'+(mini?'':' tabindex="0" role="img" aria-label="'+esc(fcWhen(matches[i],true)+', '+label+' '+fcValue(v,metric==='kd'?2:metric==='adr'?1:0))+'"')+'><title>'+esc(fcWhen(matches[i],true)+' · '+fcMapName(matches[i].map)+' · '+label+' '+fcValue(v,metric==='kd'?2:metric==='adr'?1:0))+'</title></circle>').join('');
  return '<svg class="'+(mini?'fc-mini':'fc-plot')+'" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" role="img" aria-label="'+label+' over '+matches.length+' matches, oldest to newest"><title>'+label+' · oldest to newest</title>'+ticks+'<g class="fc-draw"><path d="'+path+'" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke"/>'+points+'</g>'+(mini?'':'<text x="'+left+'" y="'+(h-5)+'">Oldest</text><text x="'+(w-right)+'" y="'+(h-5)+'" text-anchor="end">Latest</text>')+'</svg>';
}
function fcChartTable(matches, metric) {
  return '<details class="fc-chart-table"><summary>View match values</summary><table><thead><tr><th>Date</th><th>Map</th><th>'+ (metric==='kd'?'K/D':metric.toUpperCase())+'</th></tr></thead><tbody>'+matches.map(m=>{
    const n=metric==='kd'?fcKD(m):metric==='elo'?(fcNumber(m.elo)>0?m.elo:null):m.adr;
    return '<tr><td>'+esc(fcWhen(m,true))+'</td><td>'+esc(fcMapName(m.map))+'</td><td>'+fcValue(n,metric==='kd'?2:metric==='adr'?1:0)+'</td></tr>';
  }).join('')+'</tbody></table></details>';
}
function fcMapBars(matches) {
  const groups=new Map();
  matches.forEach(m=>{const key=m.map||'';const row=groups.get(key)||{n:0,w:0};row.n++;if(m.won)row.w++;groups.set(key,row);});
  return '<div class="fc-maps">'+[...groups].sort((a,b)=>b[1].n-a[1].n).map(([map,g])=>{
    const pct=g.w/g.n*100;
    return '<div class="fc-map-bar"><span>'+esc(fcMapName(map))+'</span><svg viewBox="0 0 100 9" preserveAspectRatio="none" role="img" aria-label="'+esc(fcMapName(map))+': '+Math.round(pct)+' percent wins, '+g.w+' of '+g.n+' matches"><rect width="100" height="9" rx="3" fill="var(--line)"/><g class="fc-draw"><rect width="'+pct+'" height="9" rx="3" fill="currentColor"/></g></svg><small>'+Math.round(pct)+'% · '+g.w+'/'+g.n+'</small></div>';
  }).join('')+'</div>';
}
function fcRenderTrend(matches) {
  return fcLineChart(matches,fcMetric)+fcChartTable(matches,fcMetric);
}
/* The list and headline values come from /api/stats. FACEIT's separate
   payload is retained only for profile identity and ELO history. */
let statsData = null;
let fcSource = 'all';
let fcAccount = null;
let fcLoading = false;
let fcLoadError = '';
const fcSources = ['all','faceit','cs2'];
const fcSourceName = source => source === 'faceit' ? 'FACEIT' : source === 'cs2' ? 'CS2' : 'All';
function fcSourceIcon(source) {
  return '<span class="fc-source-icon '+(source==='cs2'?'fc-cs2-logo':'fc-logo')+'" role="img" aria-label="'+fcSourceName(source)+'" data-tip="'+(source==='cs2'?'Played in CS2 matchmaking':'Played on FACEIT')+'"></span>';
}
function fcSyncAccount() {
  const key = String((whoData && whoData.accounts || []).find(a=>a.active)?.account || 'session');
  if (key === fcAccount) return key;
  fcAccount = key;
  try { const saved=sessionStorage.getItem('stats-source:'+key); fcSource=fcSources.includes(saved)?saved:'all'; } catch (_) { fcSource='all'; }
  statsData=null;
  fcData=null;
  fcSeen={};
  // Drafts and expanded rows belong to the account that was on screen.
  if($('fc-wrap')) $('fc-wrap').innerHTML='';
  return key;
}
/* A CS2 match from Steam's history, shaped for the same scoreboard window the
   FACEIT matches use, laid out like CS2's own Tab screen. Steam's page has no
   ADR, multi-kills or halves, so those columns are left out for CS2. */
function fcCs2Scoreboard(m) {
  const roster=m.players?.length ? m.players : [{...m, name:'You', you:true, team:0}];
  const players=roster.map(p=>({...p,nickname:p.name||'Player',
    kd:fcNumber(p.kills)!==null&&fcNumber(p.deaths)!==null?(p.deaths?p.kills/p.deaths:p.kills):null}));
  const hasTeams=players.some(p=>p.team===1);
  const half=Math.ceil(players.length/2);
  const sides=[0,1].map(t=>players.filter((p,i)=>hasTeams?(p.team||0)===t:(t===0?i<half:i>=half)));
  const [ours,theirs]=String(m.score||'').split('/').map(v=>parseInt(v,10));
  const mine=Math.max(0,sides.findIndex(side=>side.some(p=>p.you)));
  const score=side=>side===mine?ours:theirs;
  const teams=sides.map((side,t)=>({name:t===mine?'Your team':'Opponents',score:Number.isFinite(score(t))?score(t):'—',
    won:t===mine?m.won===true:m.won===false&&!m.tied,players:side.sort((a,b)=>(b.score||0)-(a.score||0))}));
  if(mine===1) teams.reverse();
  return {source:'cs2',tied:!!m.tied,match_id:m.match_id,map:m.map,mode:m.mode,rounds:m.rounds,played_at:m.played_at,teams,score:m.score};
}
function fcOutcome(m) { return m.tied ? 'D' : m.won===true ? 'W' : m.won===false ? 'L' : '—'; }
function fcOutcomeTip(m) { return m.tied ? 'Draw' : m.won===true ? 'Win' : m.won===false ? 'Loss' : 'Result unknown'; }
function fcOutcomeClass(m) { return m.tied || typeof m.won!=='boolean' ? 'fc-draw-result' : m.won ? 'fc-win' : 'fc-loss'; }
function fcPercent(v) { return fcNumber(v)===null ? '—' : fcValue(v)+'%'; }
/* One match, opened: the whole lobby, every earlier game with each player
   (/api/stats/match, cs2cfg/encounters.py) and, when a replay of the match is
   on this PC, who killed whom (cs2cfg/duels.py). Icons first, few words. */
const FC_SVG=(d,extra='')=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'+extra+'>'+d+'</svg>';
const FC_ICON={
  arrow:FC_SVG('<path d="m6 9 6 6 6-6"/>',' class="fc-arrow-icon"'),
  met:FC_SVG('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'),
  team:FC_SVG('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'),
  versus:FC_SVG('<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6M16 16l4 4M19 21l2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4M7 17l-3 3M3 19l2 2"/>'),
  skull:FC_SVG('<circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><path d="M8 20v2h8v-2"/><path d="M16 20a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20"/>'),
  target:FC_SVG('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'),
  flame:FC_SVG('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14 0-5.5 3-7 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'),
  bolt:FC_SVG('<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>'),
  shield:FC_SVG('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  swap:FC_SVG('<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>'),
  flash:FC_SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  crown:FC_SVG('<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/>'),
  download:FC_SVG('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
  spark:FC_SVG('<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'),
};
const fcMatchInfo=new Map(), fcMatchTimers=new Map();
let fcRivals=null;
const fcKeyOf=m=>m.source+':'+m.match_id;
function fcChip(icon,text,title,cls=''){return '<span class="fc-chip '+cls+'" title="'+esc(title)+'">'+icon+'<b>'+text+'</b></span>';}
function fcTough(v){
  if(fcNumber(v)===null) return '';
  const level=v>=65?'hard':v>=40?'even':'easy';
  return '<span class="fc-tough '+level+'" title="How hard they are to play against: '+v+'%"><i style="--v:'+v+'%"></i><b>'+v+'%</b></span>';
}
function fcMetCell(p){
  const b=p&&p.before;
  if(!p) return '<td class="fc-met"></td>';
  if(!b) return '<td class="fc-met"><span class="fc-new" data-tip="First game with this player">New</span></td>';
  const chips=[fcChip(FC_ICON.met,b.games+'×','Games together before')];
  if(b.with) chips.push(fcChip(FC_ICON.team,b.with_wins+'–'+(b.with-b.with_wins),'As your teammate: wins – losses'));
  if(b.against) chips.push(fcChip(FC_ICON.versus,b.against_wins+'–'+b.against_losses,'Against you: your wins – losses'),fcTough(b.tough));
  if(b.killed_me||b.i_killed) chips.push(fcChip(FC_ICON.target,b.i_killed+':'+b.killed_me,'Kills between you in earlier replays: yours : theirs',b.killed_me>b.i_killed?'bad':'good'));
  return '<td class="fc-met">'+chips.join('')+'</td>';
}
function fcDuelCell(p){
  const h=p&&p.here;
  if(!h||p.teammate) return '<td class="fc-duel"></td>';
  return '<td class="fc-duel">'+fcChip(FC_ICON.target,(h.kills||0)+':'+(h.deaths||0),'This game: you killed them : they killed you',h.deaths>h.kills?'bad':h.kills>h.deaths?'good':'')+
    (h.weapon_by?'<small title="Their weapon against you">'+esc(h.weapon_by.replace(/_silencer$/,'-s').toUpperCase())+'</small>':'')+'</td>';
}
function fcLobby(m,info){
  const players=info?.players||{};
  let teams;
  if(m.source==='cs2'){
    const all=(m.players||[]).map(p=>({...p,steam64:p.account||'',key:p.account?'s:'+p.account:'n:'+String(p.name||'').trim().toLowerCase()}));
    const me=all.find(p=>p.you);
    if(!me) return '';
    teams=[[...all.filter(p=>p.team===me.team)],[...all.filter(p=>p.team!==me.team)]];
  } else {
    const board=info?.board;
    if(!board?.teams) return board?.error?'<p class="fc-caption">'+esc(board.error)+'</p>':'';
    const mine=board.teams.findIndex(t=>(t.players||[]).some(p=>!players['f:'+p.player_id]));
    teams=board.teams.map(t=>(t.players||[]).map(p=>({...p,name:p.nickname,faceit:p.nickname,key:'f:'+p.player_id,you:!players['f:'+p.player_id]})));
    if(mine===1) teams.reverse();
  }
  const row=p=>{
    const kd=fcNumber(p.kills)!==null&&fcNumber(p.deaths)!==null?(p.deaths?p.kills/p.deaths:p.kills):null;
    const e=players[p.key];
    return '<tr class="'+(p.you?'is-you':'')+(info?.nemesis&&e&&p.account===info.nemesis?' is-nemesis':'')+'"><th scope="row"><div class="fc-who">'+
      (p.you?'<span class="fc-face" data-tip="You"><span>'+esc(String(p.name||'?').slice(0,1).toUpperCase())+'</span>'+(/^https:\/\//.test(p.avatar||'')?'<img src="'+esc(p.avatar)+'" alt="" onerror="this.remove()">':'')+'</span>':fcFace(p))+
      '<span class="fc-name">'+esc(p.name||'Player')+'</span>'+(info?.nemesis===p.steam64&&window.PrismIcons?'<span class="fc-nemesis">'+PrismIcons.icon('skull','The player who killed you most this game')+'</span>':'')+'<span class="fc-links">'+fcQuickLinks(p)+'</span></div></th><td>'+fcValue(p.kills)+'</td><td>'+fcValue(p.deaths)+'</td><td>'+fcValue(p.assists)+'</td><td>'+fcValue(kd,2)+'</td>'+
      (p.you?'<td class="fc-met"></td><td class="fc-duel"></td>':fcMetCell(e)+fcDuelCell(e))+'</tr>';
  };
  const sorted=t=>[...t].sort((a,b)=>(b.kills||0)-(a.kills||0));
  return '<div class="fc-lobby">'+teams.map((t,i)=>'<table class="fc-team '+(i?'theirs':'ours')+'"><colgroup><col class="c-name"><col span="4" class="c-num"><col class="c-met"><col class="c-duel"></colgroup><thead><tr><th scope="col">'+(i?FC_ICON.versus+' Opponents':FC_ICON.team+' Your team')+'</th><th data-tip="Kills">K</th><th data-tip="Deaths">D</th><th data-tip="Assists">A</th><th data-tip="Kills divided by deaths">K/D</th><th data-tip="Your earlier games with this player">'+FC_ICON.met+' Met</th><th'+(i?' data-tip="This game, from the replay: you killed them : they killed you"':'')+'>'+(i?FC_ICON.target+' Duel':'')+'</th></tr></thead><tbody>'+sorted(t).map(row).join('')+'</tbody></table>').join('')+'</div>';
}
function fcMine(info){
  const x=info?.mine; if(!x) return '';
  const clutches=x.clutches||[], won=clutches.filter(c=>c.won).length;
  const multi=Object.entries(x.multi||{}).map(([k,v])=>v+'×'+k+'K').join(' ')||'—';
  const name=sid=>sid?esc(info.players?.['s:'+sid]?.name||''):'';
  const tile=(icon,label,value,tip)=>'<div class="fc-mine-tile" data-tip="'+esc(tip)+'"><span>'+icon+'</span><small>'+label+'</small><b>'+value+'</b></div>';
  return '<div class="fc-mine">'+tile(FC_ICON.bolt,'Openings',(x.opening_kills||0)+' : '+(x.opening_deaths||0),'First kill of a round: times you got it : times you were the first to die')+
    tile(FC_ICON.swap,'Trades',(x.trades||0),'Times you killed the enemy who had just killed a teammate (within 5 seconds)')+
    tile(FC_ICON.crown,'Clutches',won+' / '+clutches.length,'Rounds you were the last one alive on your team: won / played')+
    tile(FC_ICON.shield,'KAST',fcPercent(x.kast),'Share of rounds where you got a kill or assist, survived, or were avenged')+
    tile(FC_ICON.flame,'ADR',fcValue(x.adr,1),'Average damage you did to enemies per round')+
    tile(FC_ICON.spark,'Multi-kills',multi,'Rounds with 2, 3, 4 or 5 kills by you')+
    tile(FC_ICON.flash,'Flash assists',x.flash_assists||0,'Kills by teammates on enemies you had flashed')+
    (name(info.nemesis)?tile(FC_ICON.skull,'Nemesis',name(info.nemesis),'The player who killed you most this game'):'')+
    (name(info.victim)?tile(FC_ICON.target,'Your target',name(info.victim),'The player you killed most this game'):'')+'</div>';
}
function fcPanel(m){
  const info=fcMatchInfo.get(fcKeyOf(m));
  const loading=!info?'<p class="fc-loading" role="status"><span class="fc-spin"></span></p>':'';
  const replay=info&&!info.has_replay?(m.source==='cs2'?(info.replay?.url?(info.replay.job?.state==='downloading'?'<p class="fc-replay"><span class="fc-spin"></span>'+Math.round(100*(info.replay.job.done||0)/Math.max(1,info.replay.job.total||1))+'%</p>':
      '<button type="button" class="btn small fc-replay" data-fc-replay="'+esc(m.match_id)+'" title="Download the replay to see who killed whom">'+FC_ICON.download+'Replay</button>'):''):
      '<button type="button" class="btn small fc-replay" data-match="'+esc(m.match_id)+'" title="Get the replay to see who killed whom">'+FC_ICON.download+'Replay</button>'):'';
  return loading+fcMine(info)+fcLobby(m,info)+(info?.reading?'<p class="fc-caption fc-reading"><span class="fc-spin"></span>Reading replays</p>':'')+replay;
}
async function fcOpenMatch(m,tries=0){
  const key=fcKeyOf(m);
  clearTimeout(fcMatchTimers.get(key));
  if(document.hidden||document.querySelector('[data-panel="faceit"]')?.classList.contains('hidden'))return;
  let info;
  try { info=await api('/api/stats/match',{source:m.source,match_id:m.match_id}); } catch(_) { info=null; }
  if(!info||info.ok===false) info={players:{},board:info?.error?{error:info.error}:null};
  fcMatchInfo.set(key,info);
  document.querySelectorAll('[data-fc-live]').forEach(el=>{if(el.dataset.fcLive===key) el.innerHTML=fcPanel(m);});
  const open=[...document.querySelectorAll('[data-fc-expand]')].some(b=>b.dataset.fcExpand===key&&b.getAttribute('aria-expanded')==='true');
  if(open&&!document.hidden&&!document.querySelector('[data-panel="faceit"]')?.classList.contains('hidden')&&tries<30&&(info.reading||info.replay?.job?.state==='downloading'))
    fcMatchTimers.set(key,setTimeout(()=>fcOpenMatch(m,tries+1),2500));
}
function fcFollowMatches(){
  fcMatchTimers.forEach(clearTimeout);fcMatchTimers.clear();
  if(document.hidden||document.querySelector('[data-panel="faceit"]')?.classList.contains('hidden'))return;
  for(const m of statsData?.matches||[]){
    const key=fcKeyOf(m),info=fcMatchInfo.get(key);
    if((info?.reading||info?.replay?.job?.state==='downloading')&&[...document.querySelectorAll('[data-fc-expand]')].some(b=>b.dataset.fcExpand===key&&b.getAttribute('aria-expanded')==='true'))fcOpenMatch(m);
  }
}
document.addEventListener('visibilitychange',fcFollowMatches);
document.addEventListener('cs2cfg:tabchange',fcFollowMatches);
function fcToggleMatch(key,open){
  document.querySelectorAll('[data-fc-expand]').forEach(b=>{if(b.dataset.fcExpand===key)b.setAttribute('aria-expanded',String(open));});
  const button=[...document.querySelectorAll('[data-fc-expand]')].find(b=>b.dataset.fcExpand===key);
  const panel=button&&document.getElementById(button.getAttribute('aria-controls'));
  const card=button&&button.closest('.fc-match');
  if(!panel||!card) return;
  if(open){
    panel.hidden=false;
    void panel.offsetHeight;          // start the slide from closed
    card.classList.add('open');
    const m=(statsData?.matches||[]).find(r=>fcKeyOf(r)===key);
    if(m) fcOpenMatch(m);
  } else {
    card.classList.remove('open');
    const done=()=>{if(!card.classList.contains('open')) panel.hidden=true;};
    if(window.PrismShell||matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done,320);
  }
}
async function fcLoadRivals(){
  try { const r=await api('/api/stats/rivals',{}); if(r&&r.ok!==false){fcRivals=r;const el=$('fc-rivals');if(el)el.outerHTML=fcRivalsHtml();} } catch(_) {}
}
function fcRivalsHtml(){
  const r=fcRivals||{};
  const tips={'Met most':'Players you shared the most games with','Toughest':'Opponents you lose to most often','Best partners':'Teammates you win with most','Nemesis':'Players who killed you most (from replays on this PC)'};
  const card=(icon,title,list,value)=>list&&list.length?'<section class="fc-rival fc-surface"><h4 data-tip="'+tips[title]+'">'+icon+title+'</h4><ol>'+list.slice(0,3).map(p=>'<li>'+fcFace(p,'small')+'<button type="button" class="fc-rival-name" data-fc-player="'+esc(p.key)+'">'+esc(p.name||'Player')+'</button><b>'+value(p)+'</b><span class="fc-links">'+fcQuickLinks(p)+'</span></li>').join('')+'</ol></section>':'';
  const html=card(FC_ICON.met,'Met most',r.met_most,p=>p.games+'×')+card(FC_ICON.flame,'Toughest',r.toughest,p=>(p.tough??'—')+'%')+
    card(FC_ICON.team,'Best partners',r.best_partners,p=>p.with_wins+'–'+(p.with-p.with_wins))+card(FC_ICON.skull,'Nemesis',r.nemesis,p=>p.killed_me+' '+FC_ICON.skull);
  return '<div id="fc-rivals" class="fc-rivals fc-entry">'+html+'</div>';
}
/* Every player shown anywhere gets: Steam avatar, a Steam button, check-site
   buttons (Leetify etc.), and the avatar opens their page (Edy's rule). */
FC_ICON.steam=FC_SVG('<circle cx="15.5" cy="8.5" r="3.5"/><circle cx="8" cy="16" r="2.5"/><path d="M2 12.5 8 16M12.6 10.8 9.9 14.4"/><circle cx="12" cy="12" r="10"/>');
FC_ICON.check=FC_SVG('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>');
FC_ICON.close=FC_SVG('<path d="M18 6 6 18M6 6l12 12"/>');
FC_ICON.clock=FC_SVG('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>');
const FC_SITES={steam:'Steam',leetify:'Leetify',csstats:'csstats.gg',csdb:'csdb.gg',faceitfinder:'FACEIT finder',steamiduk:'SteamID.uk',faceit:'FACEIT'};
const FC_SITE_TIPS={steam:'Open their Steam profile',leetify:'Leetify: aim, reaction and preaim scores. Helps spot cheaters',csstats:'csstats.gg: full match history, rank and HS%',
  csdb:'csdb.gg: stats with a cheating score',faceitfinder:'FACEIT finder: their FACEIT account, level and ELO',steamiduk:'SteamID.uk: VAC and game bans, old names',faceit:'Open their FACEIT profile'};
function fcFace(p,size=''){
  const url=String(p.avatar||'');
  return '<button type="button" class="fc-face '+size+'" data-fc-player="'+esc(p.key)+'" data-tip="'+esc((p.name||'Player')+': open their page')+'" aria-label="Open '+esc(p.name||'player')+' page">'+
    (/^https:\/\//.test(url)?'<img src="'+esc(url)+'" alt="" loading="lazy" onerror="this.remove()">':'')+'<span>'+esc(String(p.name||'?').slice(0,1).toUpperCase())+'</span></button>';
}
function fcSiteButton(site,p,label=false){
  return '<button type="button" class="fc-site fc-site-'+site+'" data-fc-open="'+site+'" data-steam64="'+esc(p.steam64||'')+'" data-nick="'+esc(p.faceit||'')+'" data-tip="'+esc(FC_SITE_TIPS[site])+'" aria-label="'+esc(FC_SITES[site])+'">'+
    (site==='steam'?FC_ICON.steam:site==='faceit'?fcSourceIcon('faceit'):FC_ICON.check)+(label?'<span>'+FC_SITES[site]+'</span>':'')+'</button>';
}
function fcQuickLinks(p){
  if(p.steam64) return fcSiteButton('steam',p)+fcSiteButton('leetify',p);
  return p.faceit?fcSiteButton('faceit',p):'';
}
let fcPlayerOpen=null, fcPlayerFocus=null, fcPlayerRequest=0, fcPlayerInert=[];
function fcPlayerLock(page) {
  if(fcPlayerInert.length) return;
  for(let node=page;node.parentElement;node=node.parentElement) {
    for(const el of node.parentElement.children) if(el!==node&&!el.inert&&!['SCRIPT','STYLE','LINK'].includes(el.tagName)&&el.id!=='prism-tooltip') { el.inert=true;fcPlayerInert.push(el); }
    if(node.parentElement===document.body) break;
  }
}
async function fcOpenPlayer(key,from){
  if(fcPlayerOpen===key){document.querySelector('#fc-player-page .fc-drawer-close')?.focus();return;}
  const request=++fcPlayerRequest;
  if(fcPlayerOpen===null)fcPlayerFocus=from||document.activeElement;
  fcPlayerOpen=key;
  let page=$('fc-player-page');
  if(!page){page=document.createElement('div');page.id='fc-player-page';page.className='fc-drawer-wrap';document.querySelector('[data-panel="faceit"]').appendChild(page);}
  page.innerHTML='<div class="fc-drawer-back" data-fc-player-close></div><aside class="fc-drawer" role="dialog" aria-modal="true" aria-label="Player"><button type="button" class="fc-drawer-close" data-fc-player-close aria-label="Close">'+FC_ICON.close+'</button><p class="fc-loading"><span class="fc-spin"></span></p></aside>';
  page.hidden=false;page.inert=false;
  if(window.PrismShell) { page.setAttribute('popover','manual');if(!page.matches(':popover-open'))page.showPopover(); }
  fcPlayerLock(page);void page.offsetHeight;page.classList.add('open');
  page.querySelector('.fc-drawer-close').focus();
  let r;try{r=await api('/api/stats/player',{key});}catch(e){r={ok:false,error:String(e.message||e)};}
  if(fcPlayerOpen!==key||request!==fcPlayerRequest) return;
  page.querySelector('.fc-drawer').innerHTML='<button type="button" class="fc-drawer-close" data-fc-player-close aria-label="Close">'+FC_ICON.close+'</button>'+(r&&r.ok!==false?fcPlayerHtml(r):'<p class="fc-caption">'+esc(r?.error||'No games with this player')+'</p>');
  page.querySelector('.fc-drawer-close').focus();
}
function fcClosePlayer(){
  const page=$('fc-player-page');if(!page||page.hidden)return;
  fcPlayerOpen=null;page.classList.remove('open');
  fcPlayerRequest++;fcPlayerInert.forEach(el=>el.inert=false);fcPlayerInert=[];
  page.inert=true;
  setTimeout(()=>{if(!page.classList.contains('open')){if(page.matches(':popover-open'))page.hidePopover();page.hidden=true;page.inert=false;}},matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.prismInput==='keyboard'?0:220);
  if(fcPlayerFocus&&fcPlayerFocus.isConnected)fcPlayerFocus.focus({preventScroll:true});
}
function fcPlayerHtml(r){
  const p={...r};
  const tile=(icon,label,value,tip)=>'<div class="fc-mine-tile" data-tip="'+esc(tip)+'"><span>'+icon+'</span><small>'+label+'</small><b>'+value+'</b></div>';
  const date=t=>t?new Date(t*1000).toLocaleDateString():'—';
  const streak=r.streak?.count?(r.streak.kind==='won'?'Won ':'Lost ')+r.streak.count:'—';
  const maps=(r.maps||[]).map(m=>'<div class="fc-pmap"><img class="fc-pmap-art" src="'+fcMapAsset(m.map)+'" data-map="'+esc(fcMapId(m.map))+'" alt="" loading="lazy" onerror="fcMapFallback(this)"><div class="fc-pmap-body"><b>'+fcMapLogo(m.map)+esc(fcMapName(m.map))+'</b><span>'+m.games+'× · <i class="up">'+m.wins+'</i>–<i class="down">'+m.losses+'</i></span></div></div>').join('');
  const games=(r.matches||[]).map(g=>'<li class="'+(g.tied?'tied':g.won?'won':g.won===false?'lost':'')+'"><img class="fc-pgame-art" src="'+fcMapAsset(g.map)+'" data-map="'+esc(fcMapId(g.map))+'" alt="" loading="lazy" onerror="fcMapFallback(this)"><span class="fc-pgame-map">'+fcMapLogo(g.map)+'<b>'+esc(fcMapName(g.map))+'</b><small>'+esc(date(g.played_at))+'</small></span>'+
    '<span data-tip="'+(g.teammate?'They were your teammate':'They played against you')+'">'+(g.teammate?FC_ICON.team:FC_ICON.versus)+'</span><span class="fc-result '+fcOutcomeClass(g)+'" data-tip="'+fcOutcomeTip(g)+'">'+fcOutcome(g)+'</span><span class="fc-pgame-score">'+esc(g.score||'')+'</span>'+
    '<span title="Their K/D">'+fcValue(g.their_kd,2)+'</span>'+(g.i_killed!==null&&g.i_killed!==undefined&&!g.teammate?fcChip(FC_ICON.target,g.i_killed+':'+g.killed_me,'You killed them : they killed you',g.killed_me>g.i_killed?'bad':'good'):'<span></span>')+'</li>').join('');
  return '<header class="fc-phead">'+fcFace({...p,avatar:r.avatar},'big')+'<div><h3>'+esc(r.name||'Player')+'</h3><p class="fc-caption">'+FC_ICON.clock+' '+esc(date(r.first))+' → '+esc(date(r.last))+'</p></div></header>'+
    '<div class="fc-psites">'+(r.sites||[]).map(s=>fcSiteButton(s.site,p,true)).join('')+'</div>'+
    '<div class="fc-mine">'+tile(FC_ICON.met,'Games',r.games+'×','Games you played in the same match')+tile(FC_ICON.team,'Together',r.with_wins+'–'+(r.with-r.with_wins),'As your teammate: wins – losses')+tile(FC_ICON.versus,'Against',r.against_wins+'–'+r.against_losses,'Against you: your wins – your losses')+
      tile(FC_ICON.flame,'Tough',fcNumber(r.tough)===null?'—':r.tough+'%','How hard they are to beat: mostly how often you lost against them')+tile(FC_ICON.target,'Kills',r.duel_games?r.i_killed+' : '+r.killed_me:'—','From replays on this PC: you killed them : they killed you')+tile(FC_ICON.bolt,'K/D',fcValue(r.my_kd,2)+' / '+fcValue(r.their_kd,2),'Average K/D in your shared games: yours / theirs')+
      tile(FC_ICON.swap,'Damage',r.duel_games?r.dmg+' : '+r.dmg_by:'—','From replays: damage you did to them : they did to you')+tile(FC_ICON.crown,'Streak',streak,'Your current run of wins or losses against them')+'</div>'+
    (maps?'<h4 class="fc-ph">Maps</h4><div class="fc-pmaps">'+maps+'</div>':'')+
    (games?'<h4 class="fc-ph">Games</h4><ol class="fc-pgames">'+games+'</ol>':'');
}
document.addEventListener('click',e=>{
  const face=e.target.closest('[data-fc-player]');
  if(face){e.preventDefault();fcOpenPlayer(face.dataset.fcPlayer,face);return;}
  if(e.target.closest('[data-fc-player-close]')){fcClosePlayer();return;}
  const site=e.target.closest('[data-fc-open]');
  if(site){api('/api/stats/open',{site:site.dataset.fcOpen,steam64:site.dataset.steam64,nickname:site.dataset.nick}).then(r=>{if(r&&r.ok===false)status(r.error,{kind:'error'});});}
});
document.addEventListener('keydown',e=>{
  if(fcPlayerOpen===null)return;
  if(e.key==='Escape'){e.preventDefault();fcClosePlayer();}
  if(e.key==='Tab'){
    const buttons=[...document.querySelectorAll('#fc-player-page button,#fc-player-page a[href],#fc-player-page [tabindex="0"]')].filter(el=>el.getClientRects().length&&!el.disabled&&!el.closest('[inert]'));
    const at=buttons.indexOf(document.activeElement);
    if(buttons.length&&(e.shiftKey?at<=0:at===buttons.length-1)){e.preventDefault();buttons[e.shiftKey?buttons.length-1:0].focus();}
  }
});
document.addEventListener('cs2cfg:tabchange',()=>{if(fcPlayerOpen!==null&&typeof activeTab==='string'&&activeTab!=='faceit')fcClosePlayer();});
/* Hover or focus any icon in Stats: a short plain explanation (Edy's rule).
   title attributes are turned into the same bubble, so nothing is missed. */
let fcTipEl=null, fcTipFor=null;
function fcTipShow(el){
  if(window.PrismShell) return; // Prism owns the delayed top-layer explanation.
  if(el.hasAttribute('title')){el.dataset.tip=el.dataset.tip||el.getAttribute('title');el.removeAttribute('title');}
  const text=el.dataset.tip; if(!text) return;
  if(!fcTipEl){fcTipEl=document.createElement('div');fcTipEl.className='fc-tip';fcTipEl.setAttribute('role','tooltip');document.body.appendChild(fcTipEl);}
  fcTipFor=el;fcTipEl.textContent=text;fcTipEl.classList.add('show');
  const r=el.getBoundingClientRect(), t=fcTipEl.getBoundingClientRect();
  let top=r.top-t.height-8, left=r.left+r.width/2-t.width/2;
  if(top<6) top=r.bottom+8;
  fcTipEl.style.top=Math.round(top)+'px';fcTipEl.style.left=Math.round(Math.max(6,Math.min(innerWidth-t.width-6,left)))+'px';
}
function fcTipHide(){fcTipFor=null;if(fcTipEl)fcTipEl.classList.remove('show');}
const fcTipTarget=e=>e.target.closest&&e.target.closest('[data-panel="faceit"] [data-tip], [data-panel="faceit"] [title]');
document.addEventListener('pointerover',e=>{const el=fcTipTarget(e);if(el&&el!==fcTipFor)fcTipShow(el);else if(!el&&fcTipFor)fcTipHide();});
document.addEventListener('focusin',e=>{const el=fcTipTarget(e);if(el)fcTipShow(el);else fcTipHide();});
document.addEventListener('scroll',fcTipHide,true);
document.addEventListener('click',fcTipHide);
function fcRenderDashboard() {
  const wrap=$('fc-wrap'); if(!wrap) return;
  const expanded=new Set([...wrap.querySelectorAll('[data-fc-expand][aria-expanded="true"]')].map(b=>b.dataset.fcExpand));
  const keyDraft=$('fc-key')?.value || '', keyFocused=document.activeElement?.id==='fc-key';
  const draft=$('fc-nick')?.value || '', focused=document.activeElement?.id==='fc-nick';
  const selection=focused?[$('fc-nick').selectionStart,$('fc-nick').selectionEnd]:null;
  const data=statsData||{}, faceit=data.faceit||{}, p=faceit.player||{};
  const matches=Array.isArray(data.matches)?data.matches:[], summary=data.summary||{};
  const chronological=[...matches].reverse();
  const faceitMatches=(fcData?.matches||[]).filter(m=>m.source!=='cs2').slice().reverse();
  const showFaceit=faceit.linked===true && fcSource!=='cs2';
  const sample=fcValue(summary.matches)+' '+(summary.matches===1?'match':'matches');
  const filters='<div class="fc-toolbar"><div class="fc-sources" role="group" aria-label="Match source">'+fcSources.map(source=>
    '<button type="button" data-fc-source="'+source+'" aria-pressed="'+(fcSource===source)+'">'+(source==='all'?'':fcSourceIcon(source))+'<span>'+fcSourceName(source)+'</span><span class="fc-count">'+fcValue(data.counts?.[source])+'</span></button>').join('')+
    '</div><div class="fc-toolbar-end"><span class="fc-caption" role="status">'+(fcLoading?'Updating stats…':fcSource==='cs2'?(data.cs2?.recording?'Recording on this PC':'Local match history'):'One record. Every match.')+'</span><button class="btn small" id="fc-refresh"'+(fcLoading?' disabled':'')+'>Refresh</button></div></div>';
  const level=Number.isInteger(p.level)&&p.level>=1&&p.level<=10?p.level:null;
  const avatar=p.avatar && /^https?:\/\//i.test(p.avatar) ? '<img src="'+esc(p.avatar)+'" alt="" onerror="this.remove()">' : '';
  const head=showFaceit?'<div class="fc-player fc-surface fc-entry"><div class="fc-avatar"><span>'+esc(String(p.nickname||'?').slice(0,1).toUpperCase())+'</span>'+avatar+'</div><div class="fc-identity"><div class="fc-caption">'+fcSourceIcon('faceit')+' FACEIT'+(p.country?' · '+esc(p.country):'')+'</div><h3>'+esc(p.nickname||'FACEIT player')+'</h3></div>'+(level?'<span class="fc-level" title="FACEIT skill level '+level+'" aria-label="Skill level '+level+'">'+level+'</span>':'<span class="fc-caption">Unranked</span>')+'<div class="fc-rating">'+(faceitMatches.some(m=>fcNumber(m.elo)>0)?fcLineChart(faceitMatches,'elo',true):'')+'<div><span class="fc-label">Current ELO</span><strong>'+fcValue(fcNumber(p.elo)>0?p.elo:null)+'</strong></div></div><button class="btn small" id="fc-forget">Unfollow</button></div>':'';
  const follow=faceit.linked!==true?'<section class="fc-follow-card fc-surface"><div>'+fcSourceIcon('faceit')+'</div><div><h3>Add your FACEIT matches</h3><p>Follow a nickname to bring ELO and FACEIT history into this view.</p></div><div class="fc-follow"><input id="fc-nick" type="text" spellcheck="false" aria-label="FACEIT nickname" placeholder="FACEIT nickname" value="'+esc(draft)+'"><button class="btn small" id="fc-link">Follow</button></div></section>':'';
  const sourceLegend='<span class="fc-stat-sources" aria-label="Stats sources">'+(fcSource==='all'?[fcSourceIcon('faceit'),fcSourceIcon('cs2')].join(''):fcSourceIcon(fcSource))+'</span>';
  const form=matches.slice(0,5).map(m=>'<span class="fc-result '+fcOutcomeClass(m)+'" title="'+esc(fcSourceName(m.source)+' · '+fcMapName(m.map)+' · '+fcWhen(m,true))+'">'+fcSourceIcon(m.source)+fcOutcome(m)+'</span>').join('');
  const card=(label,value,caption)=>'<div class="fc-stat fc-surface"><span class="fc-label">'+label+sourceLegend+'</span><strong>'+value+'</strong><span class="fc-caption">'+caption+'</span></div>';
  const stats='<div class="fc-stats fc-entry">'+card('K/D ratio',fcValue(summary.kd,2),'Total kills ÷ deaths')+card('Average ADR',fcValue(summary.adr,1),'Damage per round')+card('Win rate',fcPercent(summary.win_rate),fcValue(summary.wins)+' wins / '+sample)+card('Headshots',fcPercent(summary.hs_percent),'Average HS%')+'<div class="fc-stat fc-surface"><span class="fc-label">Recent form</span><div class="fc-form">'+(form||'<span class="fc-caption">No matches yet</span>')+'</div><span class="fc-caption">Latest first</span></div></div>';
  const elo=showFaceit?'<section class="fc-chart fc-surface"><div class="fc-chart-head"><h3>'+fcSourceIcon('faceit')+' ELO history</h3><span class="fc-caption">FACEIT · after each match</span></div>'+fcLineChart(faceitMatches,'elo')+fcChartTable(faceitMatches,'elo')+'</section>':'';
  const charts=matches.length?'<div class="fc-charts fc-entry '+(showFaceit?'':'fc-charts-solo')+'">'+elo+'<section class="fc-chart fc-surface"><div class="fc-chart-head"><h3>Performance by map</h3><span class="fc-caption">Win rate · wins / played</span></div>'+fcMapBars(matches)+'</section><section class="fc-chart fc-surface fc-trend"><div class="fc-chart-head"><h3>Performance trend</h3><div class="fc-metric" role="group" aria-label="Trend metric"><button class="btn small" data-fc-metric="kd" aria-pressed="'+(fcMetric==='kd')+'">K/D</button><button class="btn small" data-fc-metric="adr" aria-pressed="'+(fcMetric==='adr')+'">ADR</button></div></div><div id="fc-trend-plot">'+fcRenderTrend(chronological)+'</div></section></div>':'';
  const have=new Set((demoData?.demos||[]).map(d=>d.name));
  const rows=matches.map((m,i)=>{
    const id='fc-detail-'+i, key=m.source+':'+m.match_id, open=expanded.has(key), local=m.source==='cs2';
    const detail=local?[['MVPs',fcValue(m.mvps)],['HS%',fcPercent(m.hs_percent)],['K/R',fcValue(m.kr,2)],['2K',fcValue(m.double)],['3K',fcValue(m.triple)],['4K',fcValue(m.quadro)],['5K',fcValue(m.penta)]]:
      [['Team',String(m.team||'').replace(/^team_/i,'')||'Unavailable'],['ELO after match',fcValue(fcNumber(m.elo)>0?m.elo:null)]];
    detail.unshift(['Rounds',fcValue(m.rounds)],['K/D',fcValue(m.kd,2)]);
    detail.push(['Played',fcWhen(m,true)]);
    const toggleAttrs=' data-fc-expand="'+esc(key)+'" aria-expanded="'+open+'" aria-controls="'+id+'"';
    return '<article class="fc-match fc-surface'+(open?' open':'')+' '+(m.tied?'tied':m.won===true?'won':m.won===false?'lost':'unknown')+'"><div class="fc-match-row"><button class="fc-match-toggle"'+toggleAttrs+'><img class="fc-map-art" src="'+fcMapAsset(m.map)+'" data-map="'+esc(fcMapId(m.map))+'" alt="" loading="lazy" decoding="async" onerror="fcMapFallback(this)"><span class="fc-match-map"><b>'+fcMapLogo(m.map)+esc(fcMapName(m.map))+'</b><span class="fc-match-source">'+fcSourceIcon(m.source)+fcSourceName(m.source)+'</span><small>'+esc(fcWhen(m))+(!local&&have.has(demoNameFor(m))?' · Downloaded':'')+'</small></span><span class="fc-result '+fcOutcomeClass(m)+'" data-tip="'+fcOutcomeTip(m)+'">'+fcOutcome(m)+'</span><span class="fc-match-value"><small>Score</small>'+esc(m.score||'—')+'</span><span class="fc-match-value"><small>K / D / A</small>'+[m.kills,m.deaths,m.assists].map(v=>fcValue(v)).join(' / ')+'</span><span class="fc-match-value"><small>ADR</small>'+fcValue(m.adr,1)+'</span><span class="fc-match-value fc-mode '+(!local?(m.elo_delta>0?'up':m.elo_delta<0?'down':''):'')+'"><small>'+ (local?'Mode':'ELO')+'</small>'+(local?fcModeLabel(m.mode):fcFaceitBadge()+'<span class="fc-elo-delta">'+fcDelta(m.elo_delta)+'</span>')+'</span></button><div class="fc-match-actions"><button type="button" class="fc-arrow"'+toggleAttrs+' aria-label="Match stats for '+esc(fcMapName(m.map)+' '+fcWhen(m,true))+'" data-tip="Open all stats of this match">'+FC_ICON.arrow+'</button></div></div><div class="fc-match-detail" id="'+id+'"'+(open?'':' hidden')+'><div class="fc-detail-inner"><div class="fc-detail-tiles">'+(local?'<p class="fc-own-line">Your match stats <span>CS2 records your own line on this PC.</span></p>':'')+detail.map(([k,v])=>'<div><small>'+k+'</small><b>'+esc(v)+'</b></div>').join('')+'</div><div class="fc-live" data-fc-live="'+esc(key)+'">'+fcPanel(m)+'</div></div></div></article>';
  }).join('');
  const empty=fcSource==='faceit'?'<h3>No FACEIT matches yet</h3><p>'+(faceit.linked===true?'Your recent FACEIT matches will appear here when available.':'Follow a nickname above to see FACEIT matches. Your local CS2 history is available under All or CS2.')+'</p>':
    '<h3>Your next match starts the story</h3><p>CS2 matches appear here after your next Competitive, Premier or Wingman game. Connect Steam in Settings to bring in older games.</p>'+(data.cs2?.recording&&!data.cs2?.heard?'<p class="fc-restart">Not hearing from CS2 yet. If CS2 is open, restart it once to turn on match recording.</p>':'');
  const warning=fcLoadError?'<p class="fc-warning" role="alert">'+esc(fcLoadError)+(statsData?' Your last loaded stats remain below.':'')+' Use Refresh to try again.</p>':
    (faceit.error?'<p class="fc-warning" role="status">FACEIT'+(faceit.stale?' · last good read':'')+': '+esc(faceit.error)+'</p>':'')+
    (faceit.needs_key&&showFaceit?'<div class="fc-follow fc-key"><input id="fc-key" type="password" spellcheck="false" autocomplete="off" aria-label="FACEIT key" placeholder="FACEIT key" value="'+esc(keyDraft)+'"><button class="btn small" id="fc-key-save" title="Get a free key at developers.faceit.com">Use key</button></div>':'');
  wrap.setAttribute('aria-busy',String(fcLoading));
  wrap.innerHTML=filters+warning+head+follow+stats+charts+(matches.length?fcRivalsHtml():'')+'<div class="fc-section-head"><h3>Match history <span class="fc-caption">'+sample+'</span></h3><span class="fc-caption">'+fcSourceName(fcSource)+' · latest first</span></div><div class="fc-history">'+(rows||'<div class="fc-empty fc-surface">'+(fcLoading?'Loading your stats…':empty)+'</div>')+'</div>';
  if(focused && $('fc-nick')) {$('fc-nick').focus();$('fc-nick').setSelectionRange(...selection);}
  if(keyFocused && $('fc-key')) $('fc-key').focus();
}
document.addEventListener('click', async e=>{
  const source=e.target.closest('[data-fc-source]');
  if(source && source.dataset.fcSource!==fcSource) {
    fcSource=source.dataset.fcSource;
    try {sessionStorage.setItem('stats-source:'+fcAccount,fcSource);} catch (_) {}
    // Clear the previous filter's rows while its replacement is loading.
    statsData=statsData?{...statsData,matches:[],summary:{}}:null;
    await loadFaceit();
  }
  const toggle=e.target.closest('[data-fc-expand]');
  if(toggle) fcToggleMatch(toggle.dataset.fcExpand,toggle.getAttribute('aria-expanded')!=='true');
  const replay=e.target.closest('[data-fc-replay]');
  if(replay) {
    replay.disabled=true;
    const m=(statsData?.matches||[]).find(r=>r.source==='cs2'&&r.match_id===replay.dataset.fcReplay);
    api('/api/stats/replay',{match_id:replay.dataset.fcReplay}).then(r=>{if(r&&r.ok===false)status(r.error,{kind:'error'});if(m)fcOpenMatch(m);});
  }
  const metric=e.target.closest('[data-fc-metric]');
  if(metric) {fcMetric=metric.dataset.fcMetric;document.querySelectorAll('[data-fc-metric]').forEach(b=>b.setAttribute('aria-pressed',String(b===metric)));$('fc-trend-plot').innerHTML=fcRenderTrend([...(statsData?.matches||[])].reverse());}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='fc-nick') $('fc-link').click();if(e.key==='Enter'&&e.target.id==='fc-key') $('fc-key-save').click();});
function fcPauseMotion() {
  const pane=document.querySelector('[data-panel="faceit"]');
  document.documentElement.classList.toggle('fc-paused',document.hidden||!pane||pane.classList.contains('hidden'));
}
document.addEventListener('visibilitychange',fcPauseMotion);
document.addEventListener('DOMContentLoaded',()=>{
  const pane=document.querySelector('[data-panel="faceit"]');
  if(pane) {
    new MutationObserver(fcPauseMotion).observe(pane,{attributes:true,attributeFilter:['class']});
    let width=0;
    new ResizeObserver(()=>{
      if(pane.clientWidth && pane.clientWidth!==width) {
        width=pane.clientWidth;
        if(statsData) fcRenderDashboard();
      }
    }).observe(pane);
  }
  fcPauseMotion();
});
