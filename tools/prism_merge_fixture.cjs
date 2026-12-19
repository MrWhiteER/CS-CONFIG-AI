/* In-memory replies only. Exercises production handlers without touching CS2. */
'use strict';
module.exports=({stats})=>{
 for(const m of stats.statsReply('all').matches)for(const p of m.players||[])p.avatar='https://fixture.invalid/avatar.svg';
 const toggle=(id,name,value=true)=>({id,name,value,kind:'toggle',icon:String.fromCodePoint(0x1f3af)});
 const choice=(id,name,choices,value,names)=>({id,name,choices,value,names,kind:'choice',labels:choices.map(()=>String.fromCodePoint(0x1f480))});
 const modes={
  utility:{name:'Utility training',about:'Practice grenade paths and key jobs',icon:String.fromCodePoint(0x1f4a3),custom:false,profile:{file:'warmup.cfg',name:'Warmup'},problems:[],binds:[{key:'mouse5',label:'Mouse 5',action:'voice_rethrow',script:'Talk and throw'}],options:[toggle('infinite_ammo','Endless grenades and ammo'),toggle('grenade_path','Show grenade path'),toggle('impacts','Show bullet hits',false),toggle('buy_anywhere','Buy anywhere, any time'),toggle('respawn','Respawn after dying'),choice('bots','Bots',[0,1,5],0),toggle('bots_still','Bots stand still'),choice('round_minutes','Round length (minutes)',[5,30,60],60)]},
  '5v5':{name:'5v5 vs bots',about:'Play a competitive game against bots',icon:String.fromCodePoint(0x1f916),custom:false,profile:null,problems:[],binds:[],options:[choice('difficulty','Bot level',[0,1,2,3],2,['Easy','Normal','Hard','Expert']),choice('team','Your side',['any','ct','t'],'any',['Random','Counter-Terrorists','Terrorists']),choice('rounds','Rounds',[16,24,30],24),toggle('overtime','Overtime'),choice('money','Start money',[800,4000,16000],800),choice('freeze','Freeze time (seconds)',[0,5,15],15),toggle('warmup','Warmup first',false),toggle('friendly_fire','Team damage',false)]}
 };
 const model={ok:true,modes,order:['utility','5v5'],maps:['mirage','dust2','inferno','nuke','ancient','anubis','train','overpass','vertigo','office','italy'].map((id,i)=>({id:(i<9?'de_':'cs_')+id,name:id==='dust2'?'Dust II':id[0].toUpperCase()+id.slice(1),picture:'',icon:'/map-logo/'+(i<9?'de_':'cs_')+id+'.png',star:i===0})),actions:[{id:'voice_rethrow',name:'Talk + throw last grenade again',modes:['utility']},{id:'rethrow',name:'Throw last grenade again',modes:['utility']},{id:'voice',name:'Talk',modes:['utility','5v5']},{id:'restart',name:'Restart round',modes:['utility','5v5']}],profiles:[{file:'warmup.cfg',name:'Warmup'}],session:null,apply_key:'F9'};
 let brightness={ok:true,state:'quiet'},serial=0,popupTheme='violet';
 const statsApi=stats.api;
 async function reply(route,body={}){
  if(route==='/api/workshop'){
   const m=model.modes[body.mode];
   if(body.action==='star'){model.maps.find(m=>m.id===body.map).star=body.on;model.maps.sort((a,b)=>Number(b.star)-Number(a.star));}
   if(body.action==='option')m.options.find(o=>o.id===body.option).value=body.value;
   if(body.action==='binds')m.binds=body.binds.map(b=>({...b,label:b.key}));
   if(body.action==='profile')m.profile=body.file?{file:body.file,name:'Warmup'}:null;
   if(body.action==='new_profile'){model.profiles.push({file:'training.cfg',name:'Training'});m.profile={file:'training.cfg',name:'Training'};}
   if(body.action==='upload'){const id='custom_'+(++serial);model.order.push(id);model.modes[id]={name:body.name.replace(/\.(v?cfg)$/,''),about:'Your uploaded game settings',custom:true,profile:null,problems:[],binds:[],options:[]};}
   if(body.action==='remove_mode'){delete model.modes[body.mode];model.order=model.order.filter(id=>id!==body.mode);}
   if(body.action==='start')model.session={mode:body.mode,map:body.map,phase:'on_map'};
   if(body.action==='stop')model.session=null;
   return structuredClone(model);
  }
  if(route==='/api/brightness/check')return structuredClone(brightness);
  if(route==='/api/brightness/answer'){brightness={ok:true,state:'quiet'};return {ok:true,saved:body.save,percent:110,value:'1.69'};}
  if(route.startsWith('/api/stats/')){
   const r=await statsApi(route,body);
   if(route==='/api/stats/rivals')for(const list of Object.values(r))if(Array.isArray(list))list.forEach((p,i)=>Object.assign(p,{key:'s:76561190000000001',steam64:'76561190000000001',avatar:'https://fixture.invalid/avatar.png'}));
   if(route==='/api/stats/player'){r.avatar='https://fixture.invalid/avatar.svg';r.sites=['steam','leetify','csstats','csdb','faceitfinder','steamiduk'].map(site=>({site}));}
   return r;
  }
 }
 return {model,reply,setBrightness:value=>{brightness=value},get popupTheme(){return popupTheme},setPopupTheme:value=>{popupTheme=value}};
};
