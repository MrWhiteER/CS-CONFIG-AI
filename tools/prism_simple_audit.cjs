/* Decode escapes before the emoji scan; compile every shipped script and inline
   body; record source hashes and exact step-6 capture dimensions. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto'),assert=require('assert');
process.chdir(path.resolve(__dirname,'..'));
const sources=fs.readdirSync('cs2cfg/web',{recursive:true}).filter(f=>/\.(html|js|css|svg)$/.test(f)),matches=[];
for(const file of sources) {
  const s=fs.readFileSync(path.join('cs2cfg/web',file),'utf8').replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16))).replace(/&#(?:x([\da-f]+)|(\d+));/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,a?16:10)));
  for(const m of s.matchAll(/\p{Emoji_Presentation}|\uFE0F|\u20E3|\u200D/gu))matches.push({file,character:m[0],line:s.slice(0,m.index).split('\n').length});
}
assert.equal(matches.length,0,'No emojis in decoded web sources');
const js=sources.filter(f=>f.endsWith('.js')).map(f=>path.join('cs2cfg/web',f));
js.push('tools/check_prism_simple.cjs','tools/prism_simple_checks.cjs','tools/prism_simple_regressions.cjs','tools/prism_simple_audit.cjs','tools/prism_build_capture.cjs','tools/prism_components_capture.cjs');
js.forEach(file=>new vm.Script(fs.readFileSync(file,'utf8'),{filename:file}));
const inline=[...fs.readFileSync('cs2cfg/web/index.html','utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim());inline.forEach(m=>new vm.Script(m[1]));
const changed=['cs2cfg/web/index.html','cs2cfg/web/assets/prism/simple.css','cs2cfg/web/assets/prism/simple.js','cs2cfg/web/assets/prism/motion.js','cs2cfg/web/assets/prism/tooltips.js','cs2cfg/web/assets/prism/quicksetup.js'];
const hashes=Object.fromEntries(changed.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
const css=fs.readFileSync('cs2cfg/web/assets/prism/simple.css','utf8');
assert(!/transition\s*:\s*all|will-change|ease-in[;, ]/.test(css),'No unbounded transitions, permanent layers or ease-in');
const spec=fs.readFileSync('cs2cfg.spec','utf8');assert(spec.includes('cs2cfg/web/assets/prism/*'),'Existing datas glob packages both Simple files');
const out='docs/redesign/liquid-glass/build';
const screenshots=fs.readdirSync(out).filter(f=>/^step6-.*-(dark|day)\.png$/.test(f)).map(file=>{
  const b=fs.readFileSync(path.join(out,file));assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a',file);
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20);assert(width===2880&&height===1800,file+' must be 1440x900 at 2x');return {file,width,height,sha256:crypto.createHash('sha256').update(b).digest('hex')};
});
assert(screenshots.length>=36,'All required step-6 screens captured');
for(const screen of ['simple-options','play','stats','advanced','gear']) {
  const dark=screenshots.find(s=>s.file===`step6-${screen}-dark.png`),day=screenshots.find(s=>s.file===`step6-${screen}-day.png`);
  assert(dark&&day&&dark.sha256!==day.sha256,screen+' palettes must differ');
}
fs.writeFileSync(path.join(out,'step6-manifest.json'),JSON.stringify({emojiScan:{files:sources.length,matches},syntax:{js:js.length,inline:inline.length},sourceHashes:hashes,screenshots},null,2));
console.log(JSON.stringify({emojiFiles:sources.length,emojiMatches:matches.length,js:js.length,inline:inline.length,screenshots:screenshots.length}));
