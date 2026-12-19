/* Decoded emoji grep, compilation, source hashes and exact capture dimensions. */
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
js.push('tools/check_prism_motion.cjs','tools/prism_motion_checks.cjs','tools/prism_motion_refresh.cjs','tools/prism_motion_regressions.cjs','tools/prism_motion_audit.cjs','tools/prism_build_capture.cjs','tools/prism_components_capture.cjs');
js.forEach(file=>new vm.Script(fs.readFileSync(file,'utf8'),{filename:file}));
const inline=[...fs.readFileSync('cs2cfg/web/index.html','utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim());inline.forEach(m=>new vm.Script(m[1]));
const changed=['cs2cfg/web/index.html','cs2cfg/web/assets/prism/motion.css','cs2cfg/web/assets/prism/motion.js','cs2cfg/web/assets/prism/shell.js','cs2cfg/web/assets/prism/tooltips.js','cs2cfg/web/assets/hardware/icons.css'];
const hashes=Object.fromEntries(changed.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
const css=fs.readFileSync('cs2cfg/web/assets/prism/motion.css','utf8');
assert(!/transition\s*:\s*all|scale\(0\)|will-change|ease-in[;, ]/.test(css),'No unbounded transition, zero-scale entrance, permanent layers or ease-in');
assert(!/hw-breathe|kbspin 7s/.test(changed.filter(f=>/icons.css|index.html/.test(f)).map(f=>fs.readFileSync(f,'utf8')).join('\n')),'Old hardware and Controls idle loops removed');
const out='docs/redesign/liquid-glass/build';
const screenshots=fs.readdirSync(out).filter(f=>/^step5-.*-(dark|day)\.png$/.test(f)).map(file=>{
  const b=fs.readFileSync(path.join(out,file));assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a',file);
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20);assert(width===2880&&height===1800,file+' must be 1440x900 at 2x');return {file,width,height};
});
const data={emojiScan:{files:sources.length,matches},syntax:{js:js.length,inline:inline.length},sourceHashes:hashes,screenshots};
fs.writeFileSync(path.join(out,'step5-manifest.json'),JSON.stringify(data,null,2));
console.log(JSON.stringify({emojiFiles:sources.length,emojiMatches:matches.length,js:js.length,inline:inline.length,screenshots:screenshots.length}));
