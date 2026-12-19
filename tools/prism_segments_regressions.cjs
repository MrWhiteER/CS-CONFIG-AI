/* Run the existing checks sequentially: several own the same screenshot paths.
   Preserve task-start tracked render artifacts, never restore source files. */
'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process');
const root=path.resolve(__dirname,'..'),work=path.join(root,'tmp/prism-step10/regressions');fs.mkdirSync(work,{recursive:true});
const dirty=new Set(cp.execFileSync('git',['diff','--name-only','-z'],{cwd:root,encoding:'utf8'}).split('\0'));
const tracked=cp.execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(f=>f.startsWith('docs/')&&/\.(png|webm)$/.test(f)&&!dirty.has(f));
const before=new Map(tracked.map(f=>[f,fs.readFileSync(path.join(root,f))]));
const scripts=fs.readdirSync(__dirname).filter(f=>/^check_.*\.cjs$/.test(f)&&f!=='check_prism_segments.cjs').sort();
scripts.push('prism_build_capture.cjs','prism_components_capture.cjs');
const results=[];
try {
  for(const script of scripts) {
    const run=cp.spawnSync(process.execPath,[path.join(__dirname,script)],{cwd:root,encoding:'utf8',env:{...process.env,PRISM_NO_CAPTURE:'1'},windowsHide:true,timeout:600000,maxBuffer:8*1024*1024});
    const log=(run.stdout||'')+(run.stderr||'');fs.writeFileSync(path.join(work,script+'.log'),log);
    const result={script,exit:run.status,pass:run.status===0,error:run.error?.message,summary:log.trim().split('\n').slice(-8).join('\n')};results.push(result);console.log(JSON.stringify(result));
  }
} finally {
  let restored=0;
  for(const [file,bytes] of before)if(!fs.readFileSync(path.join(root,file)).equals(bytes)){fs.writeFileSync(path.join(root,file),bytes);restored++;}
  fs.writeFileSync(path.join(root,'docs/redesign/liquid-glass/build/step10-regressions.json'),JSON.stringify({results,passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length,restoredTaskStartArtifacts:restored},null,2));
}
if(results.some(r=>!r.pass))process.exitCode=1;
