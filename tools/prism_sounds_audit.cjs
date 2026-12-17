/* Decoded source scan, compilation, artifact dimensions and source hashes. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');
process.chdir(path.resolve(__dirname,'..'));
const files=fs.readdirSync('cs2cfg/web',{recursive:true}).filter(f=>/\.(html|js|css|svg)$/.test(f)),matches=[];
for(const file of files){const s=fs.readFileSync(path.join('cs2cfg/web',file),'utf8').replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16))).replace(/&#(?:x([\da-f]+)|(\d+));/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,a?16:10)));for(const m of s.matchAll(/\p{Emoji_Presentation}|\uFE0F|\u20E3|\u200D/gu))matches.push({file,character:m[0],line:s.slice(0,m.index).split('\n').length});}
const js=['cs2cfg/web/assets/prism/sounds.js','tools/check_prism_sounds.cjs','tools/prism_sounds_checks.cjs','tools/prism_sounds_unit.cjs','tools/prism_sounds_audit.cjs','tools/prism_components_capture.cjs','tools/check_aimmatch.cjs'];
js.forEach(f=>new vm.Script(fs.readFileSync(f,'utf8'),{filename:f}));
const inline=[...fs.readFileSync('cs2cfg/web/index.html','utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim());inline.forEach(m=>new vm.Script(m[1]));
const source=['cs2cfg/web/index.html','cs2cfg/web/assets/prism/sounds.css','cs2cfg/web/assets/prism/sounds.js'];
const hashes=Object.fromEntries(source.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
const out='docs/redesign/liquid-glass/build',screenshots=fs.readdirSync(out).filter(f=>/^step4-.*-(dark|day)\.png$/.test(f)).map(file=>{const bytes=fs.readFileSync(path.join(out,file));if(bytes.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error(file+' is not PNG');const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);if(width!==2880||height!==1800)throw Error(file+' has wrong dimensions');return {file,width,height};});
const data={emojiScan:{files:files.length,matches},syntax:{files:js.length,inline:inline.length},sourceHashes:hashes,screenshots};
fs.writeFileSync(path.join(out,'step4-manifest.json'),JSON.stringify(data,null,2));console.log(JSON.stringify(data));if(matches.length)process.exitCode=1;
