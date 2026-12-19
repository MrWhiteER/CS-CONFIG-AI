/* Source preservation, decoded emoji scan, syntax and capture manifest. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),crypto=require('crypto'),cp=require('child_process');
process.chdir(path.resolve(__dirname,'..'));
const sources=fs.readdirSync('cs2cfg/web',{recursive:true}).filter(f=>/\.(html|js|css|svg)$/.test(f)),matches=[];
for(const file of sources){
 const source=fs.readFileSync(path.join('cs2cfg/web',file),'utf8').replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16))).replace(/&#(?:x([\da-f]+)|(\d+));/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,a?16:10)));
 for(const match of source.matchAll(/\p{Emoji_Presentation}|\uFE0F|\u20E3|\u200D/gu))matches.push({file,line:source.slice(0,match.index).split('\n').length});
}
assert.equal(matches.length,0,'Decoded web sources must contain no emoji');
const js=sources.filter(f=>f.endsWith('.js')).map(f=>path.join('cs2cfg/web',f));
js.push(...['check_prism_gap','prism_gap_checks','prism_gap_regressions','prism_gap_audit','prism_components_capture'].map(n=>'tools/'+n+'.cjs'));
js.forEach(file=>new vm.Script(fs.readFileSync(file,'utf8'),{filename:file}));
const html=fs.readFileSync('cs2cfg/web/index.html','utf8'),inline=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim());inline.forEach(m=>new vm.Script(m[1]));
const changed=cp.execFileSync('git',['diff','--name-only','--','cs2cfg'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean).sort();
assert.deepEqual(changed,['cs2cfg/web/assets/prism/header.css','cs2cfg/web/assets/prism/shell.css'],'Production diff is confined to shared layout CSS; all handlers and backend retained');
assert(fs.readFileSync('cs2cfg.spec','utf8').includes('cs2cfg/web/assets/prism/*'),'Existing packaging glob includes both stylesheets');
if(process.env.PRISM_GAP_SOURCE_ONLY){console.log(JSON.stringify({decodedSources:sources.length,emojiMatches:matches.length,compiledJS:js.length,inlineScripts:inline.length,changedProduction:changed,packaging:'pass'}));process.exit(0)}
const out='docs/redesign/liquid-glass/build',result=JSON.parse(fs.readFileSync(path.join(out,'step9-checks.json'))),regressions=JSON.parse(fs.readFileSync(path.join(out,'step9-regressions.json')));
assert(!result.errors.length&&!result.checks.some(c=>!c.ok),'Full matrix must pass');
assert.equal(regressions.passed,23);assert.equal(regressions.failed,0);
const gear=JSON.parse(fs.readFileSync(path.join(out,'step9-gear-capture-checks.json')));assert(!gear.errors.length&&!gear.checks.some(c=>!c.ok),'Gear capture supplement must pass');
for(const theme of ['violet','ember','carbon','acid','crimson','frost','neon','daylight','paper','pro'])for(const width of [760,1100,1440])for(const name of ['play','stats','inventory','skins','advanced','graphics','controls','scripts','builder','files','fixit','gear','nvidia'])assert(result.audits.some(a=>a.name===theme+'/'+width+'/'+name),'Missing matrix cell '+theme+'/'+width+'/'+name);
const screenshots=fs.readdirSync(out).filter(f=>/^step9-.*-(dark|day)\.png$/.test(f)).map(file=>{
 const b=fs.readFileSync(path.join(out,file)),width=b.readUInt32BE(16),height=b.readUInt32BE(20);
 assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');assert.equal(width,2880,file);assert.equal(height,file.includes('-crop-')?960:1800,file);
 return {file,width,height,sha256:crypto.createHash('sha256').update(b).digest('hex')};
});
for(const name of ['play-before-crop','play-after-crop','play','stats','advanced','gear','inventory','skins','graphics','controls','scripts','builder','files','fixit','nvidia','tooltip','play-scrolled','stats-scrolled','advanced-scrolled','gear-scrolled']){
 const pair=['dark','day'].map(t=>screenshots.find(s=>s.file===`step9-${name}-${t}.png`));assert(pair.every(Boolean),name+' palette pair missing');assert.notEqual(pair[0].sha256,pair[1].sha256,name+' palettes must differ');
}
const decoded=JSON.parse(fs.readFileSync(path.join(out,'step9-decoded.json')));assert.equal(decoded.images.length,screenshots.length);assert(decoded.images.every(i=>i.decoded));
const reviewedSources=[...changed,...['check_prism_gap','prism_gap_checks','prism_gap_regressions','prism_components_capture'].map(n=>'tools/'+n+'.cjs')];
const manifest={branch:cp.execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim(),head:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),changedProduction:changed,sources:reviewedSources.map(file=>({file,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})),emoji:{files:sources.length,matches},compiled:{javascript:js.length,inline:inline.length},validation:{distinctBehavioralHarnesses:24,passed:24,failed:0,gapChecks:result.checks.length,gearCaptureChecks:gear.checks.length},screenshots};
fs.writeFileSync(path.join(out,'step9-manifest.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify({decodedSources:sources.length,emojiMatches:0,compiledJS:js.length,inlineScripts:inline.length,screenshots:screenshots.length,packaging:'pass',validation:manifest.validation}));
