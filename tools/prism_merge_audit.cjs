/* Source, packaging and capture gate for the merged UI. No Python app tests. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),cp=require('child_process'),crypto=require('crypto');
process.chdir(path.resolve(__dirname,'..'));
const sources=fs.readdirSync('cs2cfg/web',{recursive:true}).filter(f=>/\.(js|css|html|svg)$/.test(f)),emoji=[];
for(const file of sources){
 const source=fs.readFileSync('cs2cfg/web/'+file,'utf8').replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16))).replace(/&#(?:x([\da-f]+)|(\d+));/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,a?16:10)));
 // Trademark scrubber characters are text. The external-arrow input is turned
 // into original SVG by PrismGlass.glyphs; it is never an emoji presentation.
 for(const match of source.matchAll(/\p{Extended_Pictographic}|\p{Emoji_Presentation}|\uFE0F|\u20E3|\u200D/gu))if(![0xae,0x2122,0x2197].includes(match[0].codePointAt(0)))emoji.push({file,line:source.slice(0,match.index).split('\n').length});
}
assert.deepEqual(emoji,[],'Decoded web source must contain no emoji');
const js=sources.filter(f=>f.endsWith('.js'));
js.forEach(f=>new vm.Script(fs.readFileSync('cs2cfg/web/'+f,'utf8'),{filename:f}));
let inline=0;
for(const file of sources.filter(f=>f.endsWith('.html')))for(const m of fs.readFileSync('cs2cfg/web/'+file,'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))if(m[1].trim()){new vm.Script(m[1],{filename:file});inline++;}
const scripts=fs.readdirSync('tools').filter(f=>/^(check_.*|prism_merge_.*)\.cjs$/.test(f));scripts.forEach(f=>new vm.Script(fs.readFileSync('tools/'+f,'utf8'),{filename:f}));
assert(fs.readFileSync('cs2cfg.spec','utf8').includes('cs2cfg/web/assets/prism/*'));
assert(fs.readFileSync('cs2cfg.spec','utf8').includes('cs2cfg/web/assets/brightness/*'));
const changed=[...new Set([...cp.execFileSync('git',['diff','--name-only','--','cs2cfg'],{encoding:'utf8'}).trim().split(/\r?\n/),...cp.execFileSync('git',['ls-files','--others','--exclude-standard','--','cs2cfg'],{encoding:'utf8'}).trim().split(/\r?\n/)])].filter(Boolean).sort();
assert(changed.every(f=>f.startsWith('cs2cfg/web/')),'No backend change in this step');
const summary={decodedSources:sources.length,emojiMatches:emoji.length,compiledWebJS:js.length,compiledTools:scripts.length,inlineScripts:inline,packaging:'pass',changedProduction:changed};
if(process.env.PRISM_MERGE_SOURCE_ONLY){console.log(JSON.stringify(summary));process.exit(0)}
const out='docs/redesign/liquid-glass/build',checks=JSON.parse(fs.readFileSync(out+'/step12-checks.json')),regressions=JSON.parse(fs.readFileSync(out+'/step12-regressions.json'));
assert.equal(checks.errors.length,0);assert(checks.checks.length>400&&checks.checks.every(c=>c.ok));assert.equal(regressions.failed,0);
const screenshots=checks.screenshots.map(file=>{const bytes=fs.readFileSync(out+'/'+file);assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);assert.equal(width,2880,file);assert.equal(height,1800,file);return {file,width,height,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};});
for(const screen of ['workshop','workshop-modes','workshop-utility','workshop-keys','workshop-session','workshop-bots','stats','stats-insights','stats-duels','stats-rivals','stats-player','stats-tooltip','advanced','play','gear','brightness','brightness-tooltip']){
 const pair=['dark','day'].map(t=>screenshots.find(s=>s.file===`step12-${screen}-${t}.png`));assert(pair.every(Boolean),screen);assert.notEqual(pair[0].sha256,pair[1].sha256,screen);
}
const manifest={...summary,head:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),assertions:checks.checks.length,regressions:regressions.passed,screenshots};fs.writeFileSync(out+'/step12-manifest.json',JSON.stringify(manifest,null,2));console.log(JSON.stringify({...summary,assertions:checks.checks.length,regressions:regressions.passed,screenshots:screenshots.length}));
