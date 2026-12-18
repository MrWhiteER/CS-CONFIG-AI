/* Decode UI escapes, compile JS, constrain production scope, verify captures. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),crypto=require('crypto'),cp=require('child_process');
process.chdir(path.resolve(__dirname,'..'));
const sources=fs.readdirSync('cs2cfg/web',{recursive:true}).filter(f=>/\.(html|js|css|svg)$/.test(f)),emoji=[];
for(const file of sources){
 const source=fs.readFileSync(path.join('cs2cfg/web',file),'utf8').replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16))).replace(/&#(?:x([\da-f]+)|(\d+));/gi,(_,a,b)=>String.fromCodePoint(parseInt(a||b,a?16:10)));
 for(const match of source.matchAll(/\p{Emoji_Presentation}|\uFE0F|\u20E3|\u200D/gu))emoji.push({file,line:source.slice(0,match.index).split('\n').length});
}
assert.equal(emoji.length,0,'Decoded web sources must contain zero emoji');
const scripts=sources.filter(f=>f.endsWith('.js')).map(f=>path.join('cs2cfg/web',f));
scripts.push(...['check_prism_picker','prism_picker_checks','prism_picker_regressions','prism_picker_audit','prism_components_capture','prism_header_checks','prism_motion_checks','prism_motion_refresh','prism_segments_checks'].map(n=>'tools/'+n+'.cjs'));
scripts.forEach(file=>new vm.Script(fs.readFileSync(file,'utf8'),{filename:file}));
const html=fs.readFileSync('cs2cfg/web/index.html','utf8'),inline=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].trim());inline.forEach(m=>new vm.Script(m[1]));
const baseline=cp.execFileSync('git',['show','HEAD:cs2cfg/web/index.html'],{encoding:'utf8',maxBuffer:8*1024*1024});
const outsideRail=s=>s.replace(/\r\n/g,'\n').replace(/const profileRail = \(\(\) => \{[\s\S]*?\n\}\)\(\);/,'/* profile rail */');
assert.equal(outsideRail(html),outsideRail(baseline),'Only the profile rail changes inside index.html');
const changed=cp.execFileSync('git',['diff','--name-only','--','cs2cfg'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean).sort();
assert.deepEqual(changed,['cs2cfg/web/assets/prism/header.css','cs2cfg/web/index.html']);
assert(fs.readFileSync('cs2cfg.spec','utf8').includes('cs2cfg/web/assets/prism/*'),'Existing glob packages header styles');
const summary={decodedSources:sources.length,emojiMatches:emoji.length,compiledJS:scripts.length,inlineScripts:inline.length,changedProduction:changed,otherInlineHandlers:'unchanged',packaging:'pass'};
if(process.env.PRISM_PICKER_SOURCE_ONLY){console.log(JSON.stringify(summary));process.exit(0)}
const out='docs/redesign/liquid-glass/build',result=JSON.parse(fs.readFileSync(path.join(out,'step11-checks.json'))),regressions=JSON.parse(fs.readFileSync(path.join(out,'step11-regressions.json')));
assert(!result.errors.length&&!result.checks.some(c=>!c.ok),'Full picker matrix must pass');assert.equal(regressions.failed,0);assert.equal(regressions.passed,25);
const screenshots=result.screenshots.map(file=>{const bytes=fs.readFileSync(path.join(out,file)),width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');const crop=/step11-picker-(collapsed|expanded|opening|closing)-/.test(file);assert.equal(width,crop?600:2880,file);assert.equal(height,crop?160:1800,file);return {file,width,height,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}});
for(const screen of ['picker-collapsed','picker-expanded','play-picker-collapsed','play-picker-expanded','play','stats','inventory','skins','advanced','graphics','controls','scripts','builder','files','fixit','gear','picker-details','picker-tooltip']){
 const pair=['dark','day'].map(t=>screenshots.find(s=>s.file===`step11-${screen}-${t}.png`));assert(pair.every(Boolean),screen+' pair missing');assert.notEqual(pair[0].sha256,pair[1].sha256,screen+' palettes must differ');
}
const files=['cs2cfg/web/index.html','cs2cfg/web/assets/prism/header.css','tools/check_prism_picker.cjs','tools/prism_picker_checks.cjs','tools/prism_picker_audit.cjs','tools/prism_picker_regressions.cjs','tools/prism_components_capture.cjs','tools/prism_header_checks.cjs','tools/prism_motion_checks.cjs','tools/prism_motion_refresh.cjs','tools/prism_segments_checks.cjs'];
const manifest={...summary,branch:cp.execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim(),head:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),validation:{passed:26,failed:0,pickerAssertions:result.checks.length},sources:files.map(file=>({file,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})),screenshots};
fs.writeFileSync(path.join(out,'step11-manifest.json'),JSON.stringify(manifest,null,2));console.log(JSON.stringify({...summary,screenshots:screenshots.length,validation:manifest.validation}));
