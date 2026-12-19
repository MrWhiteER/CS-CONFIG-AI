'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
process.chdir(path.resolve(__dirname,'..'));
const sources=fs.readdirSync('cs2cfg/web',{recursive:true}).filter(f=>/\.(html|js|css|svg)$/.test(f)),matches=[];
for(const file of sources) {
 const text=fs.readFileSync(path.join('cs2cfg/web',file),'utf8').replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16))).replace(/&#(?:x([\da-f]+)|(\d+));/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,a?16:10)));
 for(const m of text.matchAll(/\p{Emoji_Presentation}|\uFE0F|\u20E3|\u200D/gu))matches.push({file,line:text.slice(0,m.index).split('\n').length});
}
assert.equal(matches.length,0,'Decoded web sources must contain no emoji');
const js=sources.filter(f=>f.endsWith('.js')).map(f=>path.join('cs2cfg/web',f));
js.push(...['check_prism_builder','prism_builder_checks','prism_builder_regressions','prism_builder_audit','prism_components_capture'].map(n=>'tools/'+n+'.cjs'));
js.forEach(file=>new vm.Script(fs.readFileSync(file,'utf8'),{filename:file}));
const html=fs.readFileSync('cs2cfg/web/index.html','utf8');
const inline=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim());inline.forEach(m=>new vm.Script(m[1]));
const css=fs.readFileSync('cs2cfg/web/assets/prism/builder.css','utf8'),code=fs.readFileSync('cs2cfg/web/assets/prism/builder.js','utf8');
assert(!/transition\s*:\s*all|will-change|ease-in[;, ]/.test(css),'No unbounded properties/permanent layers/ease-in');
assert(!/requestAnimationFrame|setInterval|fetch\s*\(|\bapi\s*\(|eval\s*\(/.test(code),'Rig must have no idle scheduler, API writes or code interpretation');
assert(code.includes('prefers-reduced-motion')&&code.includes('visibilitychange')&&code.includes('IntersectionObserver'),'Rig has lifecycle guards');
assert(fs.readFileSync('cs2cfg.spec','utf8').includes('cs2cfg/web/assets/prism/*'),'Existing datas glob packages new assets');
const out='docs/redesign/liquid-glass/build';
const screenshots=fs.readdirSync(out).filter(f=>/^step7-.*-(dark|day)\.png$/.test(f)).map(file=>{
 const b=fs.readFileSync(path.join(out,file));assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');assert.equal(b.readUInt32BE(16),2880,file);assert.equal(b.readUInt32BE(20),1800,file);
 return {file,width:2880,height:1800,sha256:crypto.createHash('sha256').update(b).digest('hex')};
});
for(const name of ['builder','builder-crouch-shoot','builder-aim','builder-jump','builder-walk','builder-pistol','builder-knife','builder-grenade','builder-throw','builder-bomb','builder-use','builder-reload','builder-inspect','builder-release','builder-reduced','builder-tooltip','builder-debugger','play','stats','advanced','gear']) {
 const pair=['dark','day'].map(t=>screenshots.find(s=>s.file===`step7-${name}-${t}.png`));assert(pair.every(Boolean),name+' palette pair missing');assert.notEqual(pair[0].sha256,pair[1].sha256,name+' captures must differ');
}
assert(screenshots.length>=56,'Complete screen and chronological frame coverage');
const sourceFiles=['cs2cfg/web/index.html','cs2cfg/web/assets/prism/builder.js','cs2cfg/web/assets/prism/builder.css','cs2cfg/web/assets/prism/motion.js','cs2cfg/web/assets/prism/tooltips.js','cs2cfg.spec'];
const sourceHashes=Object.fromEntries(sourceFiles.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
const result={emojiScan:{files:sources.length,matches},syntax:{js:js.length,inline:inline.length},sourceHashes,screenshots};
fs.writeFileSync(path.join(out,'step7-manifest.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({emojiFiles:sources.length,emojiMatches:matches.length,js:js.length,inline:inline.length,screenshots:screenshots.length}));
