/* Engine failure/interruption cases that native CDP cannot force reliably. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
module.exports=async function() {
  const checks=[],check=(name,ok)=>checks.push({name,ok:!!ok});
  const source=fs.readFileSync(path.join(__dirname,'../cs2cfg/web/assets/prism/sounds.js'),'utf8');
  function engine({suspended=false,reject=false,missing=false,broken=false}={}) {
    let time=1000,resolveResume;
    const handlers={},data={contexts:0,starts:[],resume:0},param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){},setTargetAtTime(){}});
    class Element { constructor(kind='button'){this.kind=kind;}closest(selector){return selector==='[inert]'?null:this;}matches(selector){if(selector===':disabled,[aria-disabled="true"]')return false;if(selector==='input[type="password"],:disabled,[readonly]')return this.kind==='password';if(selector.startsWith('input,textarea'))return this.kind!=='button';return false;} }
    const doc={hidden:false,getElementById:()=>null,addEventListener:(name,fn)=>(handlers[name]??=[]).push(fn)};
    class AC {
      constructor(){if(broken)throw Error('device');data.contexts++;data.ctx=this;this.state=suspended?'suspended':'running';this.currentTime=1;this.destination={};}
      resume(){data.resume++;return reject?Promise.reject(Error('blocked')):new Promise(resolve=>{resolveResume=()=>{this.state='running';resolve();};});}
      createGain(){return {gain:param(),connect(){},disconnect(){}};}
      createBiquadFilter(){return {frequency:{value:0},connect(){},disconnect(){}};}
      createOscillator(){const osc={frequency:param(),connect(){},disconnect(){osc.disconnected=true;},start(){data.starts.push(osc);},stop(at){if(at===undefined)osc.onended?.();}};return osc;}
    }
    const win={AudioContext:missing?undefined:AC,addEventListener:(name,fn)=>(handlers[name]??=[]).push(fn)};
    vm.runInNewContext(source,{window:win,document:doc,Element,performance:{now:()=>time},setTimeout,clearTimeout,Promise});
    return {data,sound:win.PrismSounds,doc,advance:n=>time+=n,resolve:async()=>{resolveResume?.();for(let i=0;i<6;i++)await Promise.resolve();},emit(name,extra={}){const event={isTrusted:true,target:new Element(),...extra};for(const fn of handlers[name]||[])fn(event);},input(extra={}){const event={isTrusted:true,target:new Element('text'),inputType:'insertText',...extra};for(const fn of handlers.input||[])fn(event);}};
  }
  let a=engine();check('no eager AudioContext',a.data.contexts===0);
  a.emit('click',{isTrusted:false});check('synthetic click does not unlock',a.data.contexts===0);
  a.emit('click');check('one real click makes two voices',a.data.contexts===1&&a.data.starts.length===2);
  a.advance(20);a.emit('click');check('20 ms duplicate click throttled',a.data.starts.length===2);
  a.advance(30);a.emit('click');check('later click is responsive',a.data.starts.length===4);
  let n=a.data.starts.length;a.input({isComposing:true});a.input({inputType:'insertFromPaste'});a.input({inputType:'insertReplacementText'});a.input({isTrusted:false});
  check('IME, paste, autofill and scripted input stay silent',a.data.starts.length===n);
  a.input();a.advance(20);a.input();check('typing ticks throttled independently',a.data.starts.length===n+1);
  a.advance(60);a.input({inputType:'deleteContentForward'});check('native delete tick works',a.data.starts.length===n+2);
  a.sound.applyPrefs({ui_sound_typing:false});n=a.data.starts.length;a.advance(100);a.input();check('typing off is silent',a.data.starts.length===n);
  a.emit('click');check('typing off keeps buttons enabled',a.data.starts.length===n+2);
  a.sound.applyPrefs({ui_sounds:false});check('master off disconnects all voices',a.data.starts.every(o=>o.disconnected));n=a.data.starts.length;a.advance(100);a.emit('click');a.input();check('master off blocks every next voice',a.data.starts.length===n);
  a=engine();a.sound.applyPrefs({ui_sound_volume:0});a.emit('click');check('stored zero never creates context',a.data.contexts===0);
  a.sound.applyPrefs({ui_sounds:false});a.emit('pointerdown');check('stored off never creates context',a.data.contexts===0);
  a=engine({suspended:true});a.emit('click');check('suspended context queues no nodes',a.data.starts.length===0);a.advance(30);await a.resolve();check('fresh resume plays first click',a.data.starts.length===2);
  a=engine({suspended:true});a.emit('click');a.advance(500);await a.resolve();check('slow resume discards old click',a.data.starts.length===0);
  a=engine({suspended:true});a.emit('click');a.sound.applyPrefs({ui_sounds:false});a.sound.applyPrefs({});await a.resolve();check('off/on invalidates deferred sound',a.data.starts.length===0);
  a=engine({suspended:true,reject:true});a.emit('click');await a.resolve();check('resume rejection is harmless and silent',a.data.starts.length===0);
  a=engine({missing:true});a.emit('click');check('missing AudioContext stays harmless',a.data.contexts===0&&a.sound.beginLaunch()===null);
  a=engine({broken:true});a.emit('click');check('device exception stays harmless',a.data.contexts===0);
  a=engine();a.emit('click');n=a.data.starts.length;const first=a.sound.beginLaunch(),second=a.sound.beginLaunch();a.sound.launchAccepted(first);check('superseded launch token stays silent',a.data.starts.length===n);a.sound.launchAccepted(second);a.sound.launchAccepted(second);check('accepted launch sounds exactly once',a.data.starts.length===n+6);
  const late=a.sound.beginLaunch();a.advance(31000);n=a.data.starts.length;a.sound.launchAccepted(late);check('stale launch token never sounds',a.data.starts.length===n);
  a=engine();a.emit('click');const pending=a.sound.beginLaunch();n=a.data.starts.length;a.doc.hidden=true;a.emit('visibilitychange');a.doc.hidden=false;a.sound.launchAccepted(pending);check('backgrounding cancels voices and pending launch',a.data.starts.length===n&&a.data.starts.every(o=>o.disconnected));
  return checks;
};
