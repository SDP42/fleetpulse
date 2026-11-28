import {fleet,faults,mountTwin} from './twin.js';
import {centerVehicle,mountMap} from './mapview.js';
import {pages,groups,esc,btn,icon,selector,tag,kv,table,stops,events} from './ui.js';
import {home,trip,routes,desk} from './operations.js';
import {yard,energy,charge,statuses,slots} from './fleet.js';
import {safety,clip,clock} from './safety.js';
const screens={home,trip,routes,desk,fleet,yard,energy,charge,safety,clip};
const defaults={page:'home',run:'R1',trip:'TR-09',entity:'EV-07',stop:2,pin:'DL-17',markers:true,streets:true,twinView:'exterior',twinReturn:'cutaway',partFilter:'all',zoom0:1,zoom1:1,lock:true,candidate:'riverside',option:0,cause:0,component:0,bay:1,onlyFree:false,horizon:2,sensor:1,slot:'4-1',evOnly:false,hours:6,event:0,cursor:10,range:120,offset:8,tab:'',offline:false};
const storageKey='fleetpulse.frontend.r1.v1';
function readSaved(){try{return JSON.parse(localStorage.getItem(storageKey))||{}}catch{return {}}}
let saved=readSaved(),s={},pending=null;
const bounds={stop:[0,5],zoom0:[1,1.8],zoom1:[1,1.8],option:[0,2],cause:[0,2],component:[0,faults.length-1],bay:[0,5],sensor:[0,2],event:[0,2],cursor:[0,20],offset:[0,20]};
const fixed={twinView:['exterior','orbit','cutaway','cabin','part'],twinReturn:['exterior','cutaway','cabin'],partFilter:['all','healthy','flagged','unmeasured'],run:['R1'],trip:['TR-09'],entity:['EV-07','EV-02','V-03'],pin:['DL-17','EV-03','EV-05','EV-07','DL-19'],candidate:['market','riverside'],range:[60,120],horizon:[2,4],hours:[3,6]};
function load(){
 const [path,search]=location.hash.slice(1).split('?'),q=new URLSearchParams(search);
 s={...defaults,...saved,page:Object.hasOwn(pages,path)?path:'home',audit:Array.isArray(saved.audit)?saved.audit:[],holds:Array.isArray(saved.holds)?saved.holds:[]};
 for(const [k,init] of Object.entries(defaults)){
  if(k==='page'||!q.has(k))continue;
  const raw=q.get(k),v=typeof init==='number'?Number(raw):typeof init==='boolean'?raw==='true':raw;
  if(typeof init==='number'&&!k.startsWith('zoom')&&!Number.isInteger(v))continue;
  if(fixed[k]&&!fixed[k].includes(v)||bounds[k]&&(!Number.isFinite(v)||v<bounds[k][0]||v>bounds[k][1]))continue;
  if(k==='slot'&&!slots.some((row,i)=>row.some((_,j)=>raw===i+'-'+j)))continue;
  s[k]=v;
 }
 if(s.page==='fleet')s.entity='V-03';
 if(s.range===60)s.cursor=Math.max(5,Math.min(15,s.cursor));
}
function save(extra){saved={...saved,...extra};Object.assign(s,extra);try{localStorage.setItem(storageKey,JSON.stringify(saved))}catch{notice('Changes are available for this tab only.')}}
function url(){const q=new URLSearchParams();for(const [k,v] of Object.entries(defaults)){if(k==='page')continue;if(['run','trip','entity','stop'].includes(k)||s[k]!==v)q.set(k,s[k]);}return '#'+s.page+'?'+q}
function change(extra,replace=false){history.replaceState({...history.state,scroll:scrollY},'');Object.assign(s,extra);history[replace?'replaceState':'pushState']({scroll:0},'',url());render();}
function go(page){
 const entity=page==='fleet'?'V-03':page==='energy'||page==='charge'||page==='clip'||page==='safety'?'EV-07':s.recovered?'EV-02':'EV-07';
 change({page,entity,tab:''});window.scrollTo(0,0);
}
const tabs={
 home:[['Live map','go:home'],['Trips','go:trip'],['Exceptions','go:desk'],['Service windows','focus:.home-grid'],['Dispatch','go:desk']],
 trip:[['Journey','focus:.journey'],['Manifest','focus:.manifest']],
 routes:[['Plan route','go:trip'],['Route comparison','focus:.route-panes'],['Alternatives','focus:.compare-table'],['Constraints','info:Constraints'],['History','history']],
 fleet:[['Digital twin','focus:.ace-stage'],['Component health','focus:.ace-index'],['Review history','history']],
 yard:[['Yard','focus:.yard-art'],['Dock schedule','focus:.yard-schedule'],['Assignments','focus:.bay-inspector'],['Flow','focus:.dock-grid'],['Configuration','info:Yard configuration']],
 energy:[['Energy','focus:.energy-top'],['Thermal','focus:.thermal'],['Health','info:Battery health'],['Cycles','info:Battery cycles'],['Diagnostics','info:Battery sensors']],
 charge:[['Dispatch board','focus:.charging-board'],['Reserve curve','focus:.charging-bottom'],['Queue','focus:.queue-card'],['Stations','info:Charging stations']],
 safety:[['Evidence review','focus:.safety-recorder'],['Event search','search'],['Simulate','info:Safety replay'],['Reports','history']],
 clip:[['Clip','focus:.video-panel'],['Events','go:safety'],['Related','go:trip'],['Audit','history']],
 desk:[['Incident investigation','focus:.causality'],['Reassignment','focus:.action-comparison'],['What-if','info:What-if'],['History','history']]
};
const selectedDefault={routes:1};
function titlebar(){
 const pg=s.page;
 let left='',end='';
 if(pg==='fleet')left=btn(icon('truck')+'　V-03　⌄','info:Vehicle profile','entity');
 if(pg==='energy')left='<b class="entity-label">EV-07</b>';
 if(pg==='home')end='<b>5 vehicles in service　·　'+(s.recovered?'No open DL-17 cases':'1 trip to review')+'</b>';
 if(pg==='trip')end=`${btn('Trip　TR-09　⌄','info:Trip context')}${btn('Vehicle　'+s.entity+'　⌄','info:Trip context')}<small>Snapshot　10:00 IST</small>`;
 if(pg==='routes')end='<small>Vehicle　EV-07　　 |　　 Snapshot　RC1</small>';
 if(pg==='yard')end=btn('Site　North DC　⌄','info:Yard configuration')+selector('Horizon',[[2,'Next 2 h'],[4,'Next 4 h']],s.horizon,'horizon');
 if(pg==='charge')end=selector('Fleet',[[0,'All vehicles'],[1,'EV-07']],+s.evOnly,'evOnly')+selector('Horizon',[[3,'3 h'],[6,'6 h']],s.hours,'hours');
 const active=tabs[pg].some(t=>t[0]===s.tab)?s.tab:tabs[pg][selectedDefault[pg]||0][0];
 return `<section class="titlebar"><h1>${pages[pg][0]}</h1>${left}<div class="subtabs">${tabs[pg].map(([l,a])=>btn(l,a,l===active?'active':'',`data-tab="${l}"`)).join('')}</div><div class="title-end">${end}</div></section>`;
}
const app=document.querySelector('#app'),dialog=document.querySelector('#dialog');
let releaseViewer=()=>{};
let fleetOffline;
function render(){
 if (s.page==='fleet' && releaseViewer.update && fleetOffline===s.offline) {
   releaseViewer.update(s);
   document.querySelectorAll('.subtabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===(s.tab||'Digital twin')));
   return;
 }
 releaseViewer();releaseViewer=()=>{};
 const pg=s.page;document.title=pages[pg][0]+' · FleetPulse';
 app.innerHTML=`<header class="topbar"><button class="brand" data-act="go:home"><i></i>FleetPulse</button><nav aria-label="Main workspaces">${Object.entries(groups).map(([name,page])=>btn(name,'go:'+page,pages[pg][1]===name?'current':'',pages[pg][1]===name?'aria-current="page"':'')).join('')}</nav><div class="utility">${btn(icon('search'),'search','search','aria-label="Search workspaces and fleet entities"')}${btn('Demo fleet ﹀','switcher','fleet-menu')}</div></header>
 ${s.offline?'<div class="offline">Disconnected preview · last fixture snapshot 10:00 IST　'+btn('Restore preview','offline','small')+'</div>':''}
 ${titlebar()}<main id="main" tabindex="-1" class="screen screen-${pg}">${screens[pg](s)}</main><footer class="status"><span><i></i> Local fixture · S1 / R1</span><span>Trip TR-09　·　28 Nov 2026　·　IST</span>${btn('Workspace index　↗','switcher','text')}</footer>`;
 if(pg==='trip')document.querySelectorAll('.manifest tbody tr')[s.stop]?.classList.add('selected');
 if(pg==='clip')setupVideo();
 if(pg==='home')releaseViewer=mountMap(document.querySelector('.geo-map'),s);
 if(pg==='fleet'){fleetOffline=s.offline;releaseViewer=mountTwin(document.querySelector('.ace-workshop'),s);}
}
function setupVideo(){
 const v=document.querySelector('#video');if(!v)return;
 v.addEventListener('loadedmetadata',()=>{v.currentTime=s.offset},{once:true});
 v.addEventListener('timeupdate',()=>{s.offset=Math.min(20,Math.round(v.currentTime));const label=document.querySelector('#timecode');if(label)label.textContent=clock('09:28:06',s.offset);
 const input=document.querySelector('[data-input=seek]');if(input)input.value=s.offset;
 document.querySelectorAll('.frame').forEach(f=>f.classList.toggle('selected',f.dataset.act==='seek:'+s.offset));
 const line=document.querySelector('.media-track svg path[stroke="#eaa52e"]');if(line)line.setAttribute('d',`M${45+540*s.offset/20} 8V134`);
 history.replaceState(history.state,'',url());});
}
let timer;
function notice(t){clearTimeout(timer);const n=document.querySelector('#notice');n.textContent=t;n.classList.add('visible');timer=setTimeout(()=>n.classList.remove('visible'),3300)}
function modal(title,html){
 if(dialog.open)dialog.close();
 dialog.innerHTML=`<div class="modal-header"><h2>${esc(title)}</h2>${btn(icon('close'),'close','icon-button','aria-label="Close dialog"')}</div><div class="modal-body">${html}</div>`;dialog.showModal();
}
function directory(filter=''){
 const catalog=Object.entries(pages).map(([key,[title,g]])=>[title,g,'go:'+key]);
 catalog.push(['DL-17 · delivery','Trip TR-09 · stop Z-2','go:trip'],['EV-07 · battery pack','Energy','go:energy'],['V-03 · Tata Ace diesel truck','Fleet','go:fleet'],['EV-02 · reassignment','Disruption desk','go:desk'],...events.map(([id,n],i)=>[id+' · '+n,'Safety replay','findevent:'+i]));
 return catalog.filter(([a,b])=>(a+' '+b).toLowerCase().includes(filter.toLowerCase())).map(([a,b,target])=>btn(`<b>${a}</b><small>${b}　›</small>`,target,'directory-row')).join('')||'<p class="empty">No results for this search.</p>';
}
const info={
 'Trip context':()=>[['Trip','TR-09'],['Delivery','DL-17'],['Assigned vehicle',s.recovered?'EV-02':'EV-07'],['Selected stop',stops[s.stop]],['Completion promise','10:40 IST']],
 'Vehicle profile':()=>[['Vehicle','V-03'],['Model reference','Tata Ace'],['Catalogue chassis','445010 · BS-II'],['Powertrain','275 IDI NA diesel'],['Availability','Maintenance review']],
 'Vehicle documents':()=>[['V-03 service record','Inspection due in 3 days'],['Reference','Tata Ace parts catalogue SPT-107 · simulated condition data']],
 'Constraints':()=>[['Riverside','14% arrival charge · above reserve'],['Market Road','9% arrival charge · below 10% reserve'],['Scenario','Route-only comparison RC1']],
 'Yard configuration':()=>[['Site','North DC'],['Bays','6'],['Dwell limit','30 min'],['Service','General freight']],
 'Battery health':()=>[['Estimated state of health','96% · synthetic'],['Usable capacity','50 kWh'],['Reserve floor','10%']],
 'Battery cycles':()=>[['Cycle count','No cycle history supplied for this run']],
 'Battery sensors':()=>[['Outlet','32.1 °C'],['Cell group','41.8 °C'],['Cooling loop','28.6 °C']],
 'Charging stations':()=>[['Station A','4 connectors · 350 kW'],['Station B','4 connectors · 150 kW'],['Candidate','B-1 · 10:14–10:29']],
 'Safety replay':()=>[['Fixture','3 recorded synthetic episodes'],['Current episode',events[s.event][1]],['Replay clock',events[s.event][2]+' IST']],
 'What-if':()=>[['Wait','35 min travel + 12 wait + 5 service → 10:52'],['Reassign','5 min handoff + 25 travel + 3 wait + 5 service → 10:38'],['EV-02','70% charge · available · eligible']]
};
function confirmation(kind){
 if(s.offline){notice('Restore the preview before reviewing an action.');return}
 const id=faults[s.component];
 const descriptor={
  desk:[s.option===0?'Reassign DL-17 to EV-02':'Keep current plan',s.option===0?'EV-02 has 70% charge and sufficient capacity. The local plan projects completion at 10:38, two minutes before the promise.':'Keep the current vehicle. Projected completion is 10:52.'],
  route:['Propose Riverside','RC1 projects 10:38 completion and 14% arrival charge, above the 10% reserve.'],
  service:['Request service review',id+' · diesel vehicle V-03.'],
  hold:[s.holds.includes(s.bay)?'Release bay hold':'Hold bay Z-'+(s.bay+1),'Preview interval 10:35–10:40 IST · EV-07 · North DC.'],
  charge:['Review charging stop','B-1 · 10:14–10:29 · estimated +12 kWh. Delivery completion moves to 11:06, 26 minutes after the promise.']
 }[kind];
 if(!descriptor)return;
 pending=kind;modal(descriptor[0],`<p>${esc(descriptor[1])}</p><div class="callout">This decision is recorded in this browser’s fixture run.</div><div class="modal-actions">${btn('Cancel','close')}${btn('Confirm preview','apply','primary')}</div>`);
}
function apply(){
 const kind=pending;pending=null;dialog.close();if(!kind||s.offline)return;
 let label='',extra={};
 if(kind==='desk'&&!s.recovered&&s.option!==1){label=s.option===0?'DL-17 reassigned to EV-02':'Current plan retained';if(s.option===0)extra.recovered=true}
 if(kind==='route'&&s.candidate==='riverside')label='Riverside proposed · RC1';
 if(kind==='service')label='Service review · '+faults[s.component];
 if(kind==='charge'&&s.slot==='4-1')label='Station B stop proposed · B-1';
 if(kind==='hold'&&(statuses[s.bay]==='Free'||s.holds.includes(s.bay))){const held=s.holds.includes(s.bay);extra.holds=held?s.holds.filter(i=>i!==s.bay):[...s.holds,s.bay];label='Z-'+(s.bay+1)+(held?' hold released':' held 10:35–10:40')}
 if(label){const entries=kind!=='hold'&&s.audit.includes(label)?s.audit:[...s.audit,label];save({...extra,audit:entries});render();notice(label)}
}
function seek(t){const v=document.querySelector('#video');if(v){s.offset=Math.max(0,Math.min(t,20));v.currentTime=s.offset;history.replaceState(history.state,'',url())}}
function act(a,el){
 const [k,v,w]=a.split(':');if(dialog.open&&!['close','apply','togglemarkers','offline'].includes(k)){dialog.close();pending=null}
 if(el?.dataset.tab){s.tab=el.dataset.tab;history.replaceState(history.state,'',url());document.querySelectorAll('.subtabs button').forEach(b=>b.classList.toggle('active',b===el))}
 if(k==='go')return go(v);
 if(k==='close'){pending=null;return dialog.close()}
 if(k==='focus'){const target=document.querySelector(v);if(target){target.scrollIntoView({block:'nearest'});target.classList.remove('attention');void target.offsetWidth;target.classList.add('attention')}return}
 if(k==='info')return modal(v,kv(info[v]?.()||[]));
 if(k==='inspect')return modal('Vehicle '+v,kv([['Status','On schedule'],['Selected route',v],['Snapshot','10:00 IST']]));
 if(k==='switcher')return modal('Demo fleet',`<p class="mono">Local fixture · Scenario S1 · Run R1</p><div class="workspace-links">${directory()}</div>${btn(s.offline?'Restore preview':'Preview disconnect state','offline','wide')}`);
 if(k==='search'){modal('Search FleetPulse','<input id="search" type="search" placeholder="Search a workspace, event, or vehicle" aria-label="Search"><div id="matches">'+directory()+'</div>');document.querySelector('#search').focus();return}
 if(k==='history')return modal('Review history',s.audit.length?table(['Revision','Local decision'],s.audit.map((x,i)=>[i+1,esc(x)])):'<p class="empty">No decisions recorded in run R1.</p>');
 if(k==='layers')return modal('Map layers',btn((s.markers?'✓　':'○　')+'Fleet markers','togglemarkers','wide')+btn((s.streets?'✓　':'○　')+'Street detail on localhost','togglestreets','wide')+'<p>The local atlas is available offline. Street detail loads visible OpenStreetMap tiles when the frontend is served over HTTP.</p>');
 if(k==='togglemarkers'||k==='togglestreets'||k==='offline'){if(dialog.open)dialog.close();const key={togglemarkers:'markers',togglestreets:'streets',offline:'offline'}[k];return change({[key]:!s[key]})}
 if(k==='twin')return change({twinView:v,twinReturn:v==='part'&&s.twinView!=='part'?s.twinView:s.twinReturn});
 if(k==='partfilter')return change({partFilter:v});
 if(k==='routezoom'){const newZoom=Math.max(1,Math.min(1.8,s['zoom'+v]+Number(w)*.2));return change(s.lock?{zoom0:newZoom,zoom1:newZoom}:{['zoom'+v]:newZoom})}
 if(k==='lock')return change({lock:!s.lock,zoom1:!s.lock?s.zoom0:s.zoom1});
 if(k==='pin'){centerVehicle(v);return change({pin:v,markers:true})}
 if(k==='onlyfree')return change({onlyFree:!s.onlyFree});
 if(k==='candidate'||k==='slot')return change({[k]:v});
 if(['stop','component','bay','sensor','cause','option'].includes(k))return change({[k]:Number(v)});
 if(k==='event'||k==='findevent'){change({event:Number(v),cursor:10,page:'safety',entity:'EV-07',tab:''});return}
 if(k==='freebay'){const free=statuses.map((x,i)=>x==='Free'&&!s.holds.includes(i)?i:-1).filter(i=>i>=0);if(free.length)return change({bay:free.find(i=>i!==s.bay)??free[0]});return notice('No compatible free bays.')}
 if(k==='openclip'){change({page:'clip',tab:'',offset:Math.min(20,Math.max(0,8+(s.cursor-10)*6))});scrollTo(0,0);return}
 if(k==='confirm')return confirmation(v);if(k==='apply')return apply();if(k==='seek')return seek(Number(v));
 if(k==='savereview'){const note=document.querySelector('#annotation').value.trim();const revision=(s.annotation?.revision||0)+1;save({review:true,annotation:{text:note,revision,offset:s.offset,eventId:events[0][0],reviewer:'Local reviewer'},audit:[...s.audit,`Reviewed ${events[0][0]} at +${s.offset}s · revision ${revision}`]});render();return notice('Review saved to this browser')}
}
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(el&&!el.disabled)act(el.dataset.act,el);else if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
document.addEventListener('change',e=>{const k=e.target.dataset.change;if(!k)return;const v=Number(e.target.value);change(k==='range'?{range:v,cursor:v===60?Math.max(5,Math.min(15,s.cursor)):s.cursor}:k==='evOnly'?{evOnly:!!v,slot:'4-1'}:{[k]:v})});
document.addEventListener('input',e=>{if(e.target.id==='search')document.querySelector('#matches').innerHTML=directory(e.target.value);if(e.target.id==='annotation')document.querySelector('#note-count').textContent=e.target.value.length+' / 200';if(e.target.dataset.input==='seek')seek(Number(e.target.value));if(e.target.dataset.input==='cursor'){const v=Number(e.target.value);change({cursor:v},true);document.querySelector('[data-input=cursor]').focus()}});
window.addEventListener('popstate',()=>{load();render();requestAnimationFrame(()=>scrollTo(0,history.state?.scroll||0))});
window.addEventListener('storage',e=>{if(e.key===storageKey){saved=readSaved();load();render()}});
load();history.replaceState(history.state,'',url());render();
