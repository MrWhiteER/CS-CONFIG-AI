(() => {
 const {escape:e,icon,label}=window.overlayUI;
 const fields={fps:'FPS',one_percent_low:'1% low',frame_time_ms:'Frame time',cpu_percent:'CPU',gpu_percent:'GPU',gpu_temp_c:'GPU temperature'};
 window.overlayRenderers.settings=(root,d,call)=>{
 const s=d.settings||{},tools=window.overlayShell.tools;
 const check=(key,label)=>'<label class="check"><input type="checkbox" data-setting="'+key+'" '+(s[key]?'checked':'')+'>'+label+'</label>';
 root.innerHTML='<div class="settings-section"><h3>Shortcuts</h3><label>Open overlay<input type="text" data-setting="overlay_panel_hotkey" value="'+e(s.overlay_panel_hotkey)+'"></label><label>Toggle pinned telemetry<input type="text" data-setting="overlay_hotkey" value="'+e(s.overlay_hotkey)+'"></label></div><div class="settings-section"><h3>While you play</h3>'+check('overlay_lineups_round_start','Show smokes at round start')+check('overlay_glass','Glass blur behind')+check('overlay_dim_game','Dim game')+check('overlay_sounds','Sounds')+check('overlay_sound_ambient','Soft background hum')+'<label class="opacity-setting">Sound volume<input type="range" min="0" max="100" data-setting="overlay_sound_volume" value="'+(s.overlay_sound_volume??40)+'"><output>'+(s.overlay_sound_volume??40)+'%</output></label>'+check('overlay_hide_in_rounds','Hide during live rounds')+check('overlay_always_visible','Always visible')+check('overlay_hide_from_capture','Hide from capture')+'<label>Widget corner<select data-setting="overlay_corner">'+['top_left','top_right','bottom_left','bottom_right'].map(c=>'<option '+(s.overlay_corner===c?'selected':'')+' value="'+c+'">'+c.replace('_',' ')+'</option>').join('')+'</select></label></div><div class="settings-section"><h3>Pinned telemetry fields</h3><div class="field-options">'+Object.entries(fields).map(([key,label])=>'<label class="check"><input type="checkbox" data-field="'+key+'" '+((s.overlay_fields||[]).includes(key)?'checked':'')+'>'+label+'</label>').join('')+'</div></div><div class="settings-section"><h3>Your dock</h3><div data-tool-order></div><p>Use the arrows to reorder tools. Settings stays available.</p></div><p data-status class="tool-status" role="status"></p>';
 const opacitySection=document.createElement('div');opacitySection.className='settings-section opacity-settings';
 opacitySection.innerHTML='<h3>Tool backgrounds</h3><p>0%: clear. Also applies to pinned widgets.</p>'+tools.map(t=>'<label class="opacity-setting">'+e(label(t))+'<input type="range" min="0" max="100" data-tool-opacity="'+t.id+'" value="'+(window.overlayShell.layout[t.id]?.opacity??10)+'"><output>'+(window.overlayShell.layout[t.id]?.opacity??10)+'%</output></label>').join('');
 root.querySelectorAll('.settings-section')[2].before(opacitySection);
 for(const input of opacitySection.querySelectorAll('[data-tool-opacity]')){input.oninput=()=>{window.overlayShell.setOpacity(input.dataset.toolOpacity,input.value);input.nextElementSibling.textContent=input.value+'%';};input.onchange=()=>window.overlayShell.saveLayout();}
 let order=[...(s.overlay_tools||tools.map(t=>t.id)),...tools.filter(t=>!(s.overlay_tools||[]).includes(t.id)).map(t=>t.id)];order=[...new Set(order)];
 const enabled=new Set(s.overlay_tools||tools.map(t=>t.id));
 const renderOrder=()=>{
 const list=root.querySelector('[data-tool-order]');list.innerHTML=order.map((id,i)=>{const tool=tools.find(t=>t.id===id);return '<div class="dock-setting"><label class="check"><input type="checkbox" data-tool="'+id+'" '+(enabled.has(id)?'checked':'')+' '+(id==='settings'?'disabled':'')+'>'+icon(id==='lineups'?'crosshair':tool.icon)+e(label(tool))+'</label><button data-up="'+id+'" aria-label="Move '+id+' up" '+(!i?'disabled':'')+'>'+icon('up')+'</button><button data-down="'+id+'" aria-label="Move '+id+' down" '+(i===order.length-1?'disabled':'')+'>'+icon('down')+'</button></div>';}).join('');
 for(const box of list.querySelectorAll('[data-tool]'))box.onchange=()=>{box.checked?enabled.add(box.dataset.tool):enabled.delete(box.dataset.tool);save();};
 for(const button of list.querySelectorAll('[data-up],[data-down]'))button.onclick=()=>{const id=button.dataset.up||button.dataset.down,i=order.indexOf(id),j=i+(button.dataset.up?-1:1);[order[i],order[j]]=[order[j],order[i]];renderOrder();save();};
 };renderOrder();
 // No Save button: every change is kept the moment it is made.
 let saving=Promise.resolve();
 function save(){
 const args={overlay_tools:order.filter(id=>enabled.has(id)),overlay_fields:[...root.querySelectorAll('[data-field]')].filter(b=>b.checked).map(b=>b.dataset.field)};
 for(const input of root.querySelectorAll('[data-setting]'))args[input.dataset.setting]=input.type==='checkbox'?input.checked:input.type==='range'?Number(input.value):input.value;
 const status=root.querySelector('[data-status]');
 saving=saving.catch(()=>{}).then(async()=>{try{const result=await call('save',args);window.overlayShell.applySettings(result.settings);status.textContent='✓';}catch(error){status.textContent=error?.message||'Not kept. Try again.';}});
 return saving;
 }
 for(const input of root.querySelectorAll('[data-setting],[data-field]'))input.onchange=save;
 const volume=root.querySelector('[data-setting="overlay_sound_volume"]');volume.oninput=()=>{volume.nextElementSibling.textContent=volume.value+'%';window.overlaySounds?.configure({volume:Number(volume.value)});};
 };
})();
