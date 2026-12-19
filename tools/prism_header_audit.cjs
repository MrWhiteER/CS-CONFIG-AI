'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),crypto=require('crypto'),cp=require('child_process');
process.chdir(path.resolve(__dirname,'..'));
const sources=fs.readdirSync('cs2cfg/web',{recursive:true}).filter(f=>/\.(html|js|css|svg)$/.test(f)),matches=[];
for(const file of sources){
 const text=fs.readFileSync(path.join('cs2cfg/web',file),'utf8').replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16))).replace(/&#(?:x([\da-f]+)|(\d+));/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,a?16:10)));
 for(const m of text.matchAll(/\p{Emoji_Presentation}|\uFE0F|\u20E3|\u200D/gu))matches.push({file,line:text.slice(0,m.index).split('\n').length});
}
assert.equal(matches.length,0,'Decoded web sources must contain no emoji');
const js=sources.filter(f=>f.endsWith('.js')).map(f=>path.join('cs2cfg/web',f));
js.push(...['check_prism_header','prism_header_checks','prism_header_regressions','prism_header_audit','prism_components_capture'].map(n=>'tools/'+n+'.cjs'));
js.forEach(file=>new vm.Script(fs.readFileSync(file,'utf8'),{filename:file}));
const html=fs.readFileSync('cs2cfg/web/index.html','utf8'),inline=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim());inline.forEach(m=>new vm.Script(m[1]));
const baseline=cp.execFileSync('git',['show','HEAD:cs2cfg/web/index.html'],{encoding:'utf8',maxBuffer:8*1024*1024});
// The sole handler edit converts the existing connection popup's viewport
// coordinates to its new header offset parent. Every other handler stays exact.
const bodies=s=>[...s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim()).map(m=>m[1].replace(/\r\n/g,'\n').replace(/function positionNetDetails\(\) \{[\s\S]*?\n\}/,'function positionNetDetails() { /* header coordinates */ }'));
assert.deepEqual(bodies(html),bodies(baseline),'All other inline feature handlers remain unchanged');
const ids=s=>[...s.matchAll(/<[^>]+\bid="([^"]+)"/g)].map(m=>m[1]).sort();
assert.deepEqual(ids(html),ids(baseline),'Every original static control id and its count is retained');
const css=fs.readFileSync('cs2cfg/web/assets/prism/header.css','utf8');
assert(!/transition\s*:\s*all|will-change|@keyframes|animation\s*:/.test(css),'Header adds no animation/idle layers');
assert(fs.readFileSync('cs2cfg.spec','utf8').includes('cs2cfg/web/assets/prism/*'),'Existing datas glob packages header asset');
const out='docs/redesign/liquid-glass/build';
const screenshots=fs.readdirSync(out).filter(f=>/^step8-.*-(dark|day)\.png$/.test(f)).map(file=>{
 const b=fs.readFileSync(path.join(out,file)),width=b.readUInt32BE(16),height=b.readUInt32BE(20);
 assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');assert.equal(width,2880,file);assert.equal(height,file.includes('-header-')?320:1800,file);
 return {file,width,height,sha256:crypto.createHash('sha256').update(b).digest('hex')};
});
for(const name of ['header-before','header-after','header-760','header-1100','play','stats','inventory','skins','advanced','graphics','controls','scripts','builder','files','fixit','gear','nvidia','accounts','sync','connection','presets','updates','tooltip']){
 const pair=['dark','day'].map(t=>screenshots.find(s=>s.file===`step8-${name}-${t}.png`));assert(pair.every(Boolean),name+' palette pair missing');assert.notEqual(pair[0].sha256,pair[1].sha256,name+' captures must differ');
}
const sourceFiles=['cs2cfg/web/index.html','cs2cfg/web/assets/prism/header.css','cs2cfg/web/assets/prism/tooltips.js','tools/check_prism_header.cjs','tools/prism_header_checks.cjs','tools/prism_components_capture.cjs'];
const header=JSON.parse(fs.readFileSync(path.join(out,'step8-checks.json'))),regressions=JSON.parse(fs.readFileSync(path.join(out,'step8-regressions.json')));
assert(!header.errors.length&&!header.checks.some(c=>!c.ok),'Final full header matrix must pass');
assert.equal(regressions.passed,22);assert.equal(regressions.failed,0);
const manifest={branch:cp.execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim(),head:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sources:sourceFiles.map(file=>({file,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})),emoji:{files:sources.length,matches},compiled:{javascript:js.length,inline:inline.length},validation:{distinctBehavioralHarnesses:23,passed:23,failed:0,headerChecks:header.checks.length,headerAudits:header.audits.length},screenshots};
fs.writeFileSync(path.join(out,'step8-manifest.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify({decodedSources:sources.length,emojiMatches:0,compiledJS:js.length,inlineScripts:inline.length,screenshots:screenshots.length,packaging:'pass'}));
