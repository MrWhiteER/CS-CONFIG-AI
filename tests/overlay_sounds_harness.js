// Overlay sounds: synthesized, quiet, silent when turned off, no timers left behind.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let made=0,started=0,timers=new Map(),id=0;
const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}});
const node=()=>({connect(){},start(){started++;},stop(){},frequency:param(),gain:param(),type:''});
class AudioContext{constructor(){made++;this.state='running';this.currentTime=0;this.destination={};}createGain(){return node();}createOscillator(){return node();}createBiquadFilter(){return node();}resume(){return Promise.resolve();}}
const listeners={};
const ctx={window:{AudioContext},performance:{now:()=>Date.now()},matchMedia:()=>({matches:false}),
 setTimeout:(fn,ms)=>{timers.set(++id,fn);return id;},clearTimeout:k=>timers.delete(k),
 document:{addEventListener:(t,f)=>listeners[t]=f}};
ctx.window.window=ctx.window;
vm.createContext(ctx);vm.runInContext(fs.readFileSync('cs2cfg/web/assets/overlay/sounds.js','utf8').replace('(() => {','(function(){').replace(/window\./g,'window.'),ctx);
const s=ctx.window.overlaySounds;
s.configure({enabled:false});s.play('open');s.ambient(true);assert.equal(made,0,'off = no audio at all');
s.configure({enabled:true,volume:40,ambient:true});
for(const name of ['open','close','click','toggle','loaded','error'])s.play(name);
assert.equal(made,1);assert(started>0);
s.loading(true);assert.equal(timers.size,1);s.loading(false);assert.equal(timers.size,0,'pulse stops when loading ends');
s.ambient(true);s.stop();
listeners.click({target:{closest:()=>({disabled:false,matches:()=>false})}});
console.log('Overlay sounds: off is silent, all sounds play, loading pulse cleans up');
