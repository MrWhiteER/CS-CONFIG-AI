/* Fixture completeness and supplementary review states; no shipping UI changes. */
'use strict';
module.exports=async({evaluate:e,check,shot,idle,send,delay,errors})=>{
  const go=async(tab)=>{await e(`document.documentElement.dataset.prismInput='pointer';selectTab('${tab}');document.querySelector('.scroll').scrollTop=0;status.clear()`);await delay(450);};
  for(const theme of ['dark','day']) {
    await e(`applyTheme('${theme==='dark'?'violet':'daylight'}')`);
    await go('scripts');
    await check(theme+': complete script feature fixture',`document.querySelector('#plug-summary').textContent.startsWith('1')&&!document.querySelector('#plug-out').textContent.includes('undefined')`);
    await shot(`step5-scripts-${theme}.png`);
    await go('settings');await e(`setSettingsSub('config');document.querySelector('[data-panel=settings] .settings-box>.segwrap').scrollIntoView({block:'start'})`);await delay(350);
    await check(theme+': prepared config fixture renders normal state',`document.querySelector('#configs-title').textContent==='Your configs are ready in the app'`);await shot(`step5-gear-config-${theme}.png`);
    await e(`setSettingsSub('overlay');document.querySelector('[data-panel=settings] .settings-box>.segwrap').scrollIntoView({block:'start'})`);await delay(350);
    await check(theme+': overlay has six HUD field controls and no fixture error',`document.querySelectorAll('[data-overlay-field]').length===6&&!document.querySelector('#overlay-out').textContent.includes('Cannot read')`);await shot(`step5-gear-overlay-${theme}.png`);
    await e(`document.querySelector('.scroll').scrollTop=100000`);await shot(`step5-gear-overlay-details-${theme}.png`);
    await idle('step5-overlay-'+theme);
    await go('faceit');await e(`document.querySelector('[data-match]').click()`);await delay(400);
    await check(theme+': score dialog has complete team halves',`!document.querySelector('#mstat-back').textContent.includes('undefined')&&document.querySelectorAll('.halves').length===2`);await shot(`step5-match-dialog-${theme}.png`);await e(`document.querySelector('#mstat-back').classList.add('hidden')`);
    await go('inventory');await e(`openPictureViewer('AK-47','Copper study','data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><path fill="#bc895f" d="M80 160h400v40H330l-35 105h-45l20-105H80z"/></svg>'));void 0`);await delay(350);
    await check(theme+': item viewer retains the shared glass surface',`document.querySelector('.skin-viewer-box').getClientRects().length>0&&getComputedStyle(document.querySelector('.skin-viewer-box')).backdropFilter.includes('blur')`);await shot(`step5-item-viewer-${theme}.png`);await e(`closeSkinViewer()`);
    await go('launcher');await e(`document.querySelector('.pd-trigger').click();document.querySelector('.pd-more').click()`);await delay(300);
    await check(theme+': profile popover scales from its centered trigger',`(()=>{const p=document.querySelector('.pd-pop'),r=p.getBoundingClientRect(),o=getComputedStyle(p).transformOrigin.split(' ');return !p.hidden&&Math.abs(parseFloat(o[0])-r.width/2)<2&&parseFloat(o[1])===0})()`);await shot(`step5-profile-popover-${theme}.png`);await e(`document.querySelector('.pd-more').click()`);
  }
  await check('supplement has no browser errors',errors.length===0);
};
if(require.main===module) {
  process.env.PRISM_STEP5='1';process.env.PRISM_STEP5_REFRESH='1';
  require('./prism_components_capture.cjs');
}
