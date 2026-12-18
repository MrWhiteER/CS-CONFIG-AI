/* Freeze the real sheet transition at two times for chronological review. */
'use strict';
module.exports=async({evaluate:e,check,shot,send,delay,errors})=>{
 for(const [palette,theme] of [['violet','dark'],['daylight','day']]){
  await e(`applyTheme('${palette}');selectTab('faceit')`);await delay(400);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:2,y:2,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:2,y:2,button:'left',clickCount:1});
  await e(`fcOpenPlayer('s:76561190000000001',document.querySelector('.fc-rival-name'));window.__sheetFilm=[...document.querySelector('.fc-drawer').getAnimations(),...document.querySelector('.fc-drawer-back').getAnimations()];window.__sheetFilm.forEach(a=>a.pause());document.activeElement.blur()`);
  await delay(80);
  await check(theme+': captured real transform/opacity sheet transitions',await e(`window.__sheetFilm.length===2&&window.__sheetFilm.some(a=>a.effect.getTiming().duration===220)&&window.__sheetFilm.every(a=>a.playState==='paused')`));
  const positions=[];
  for(const time of [60,120]){
   await e(`window.__sheetFilm.forEach(a=>a.currentTime=${time});document.querySelector('#prism-tooltip').hidePopover()`);
   positions.push(await e(`document.querySelector('.fc-drawer').getBoundingClientRect().x`));await shot(`step12-stats-player-opening-${time}-${theme}.png`);
  }
  await check(theme+': two frames advance toward the final right-edge sheet',positions[1]<positions[0]);
  await e(`window.__sheetFilm.forEach(a=>a.finish());fcClosePlayer()`);await delay(260);
 }
 await check('motion film has no browser exceptions',errors.length===0);
};
