export const pages={
  home:['Fleet operations','Operations'],trip:['Trip workspace','Operations'],routes:['Route comparison','Operations'],desk:['Disruption desk','Operations'],fleet:['Vehicle diagnostics','Fleet'],yard:['Loading yard','Infrastructure'],energy:['EV energy analysis','Energy'],charge:['Charging scheduler','Energy'],safety:['Safety event studio','Safety'],clip:['Dashcam evidence','Safety']
};
export const groups={Operations:'home',Fleet:'fleet',Infrastructure:'yard',Energy:'energy',Safety:'safety'};
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={search:'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',truck:'M2 5h13v12H2z M15 9h4l3 4v4h-7 M5 17a2 2 0 1 0 4 0 M16 17a2 2 0 1 0 4 0',route:'M3 17l6-9 6 6 6-10 M3 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M15 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4',layers:'M2 8l10-5 10 5-10 5z M2 12l10 5 10-5 M2 16l10 5 10-5',box:'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',locate:'M2 10l20-8-8 20-2-10z',arrow:'M9 5l7 7-7 7',clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 6v6l4 2',bolt:'M14 2L5 14h6l-1 8 9-13h-6z',check:'M4 12l5 5L21 5',temp:'M10 14V4a2 2 0 0 1 4 0v10a5 5 0 1 1-4 0',gauge:'M2 17a10 10 0 0 1 20 0 M12 17l5-7',battery:'M2 7h18v12H2z M20 11h2v4h-2 M5 13h4 M7 11v4 M13 13h4',warning:'M12 2L1 21h22z M12 8v6 M12 17v1',close:'M5 5l14 14 M19 5L5 19',play:'M7 4l14 8-14 8z'};
export const icon=(name)=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.route}"/></svg>`;
export const btn=(label,action,cls='',more='')=>`<button type="button" class="${cls}" data-act="${esc(action)}" ${more}>${label}</button>`;
export const jump=(label,to,cls='')=>btn(label,'go:'+to,cls);
export const tag=(v,cls='')=>`<span class="tag ${cls}">${v}</span>`;
export const asset=name=>window.FLEETPULSE_ASSETS?.[name] || './assets/'+name;
export const img=(name,alt,cls='')=>`<img class="${cls}" src="${asset(name+'.webp')}" alt="${esc(alt)}">`;
export const panel=(title,body,cls='',extra='')=>`<section class="panel ${cls}"><header class="panel-head"><h2>${title}</h2>${extra}</header>${body}</section>`;
export const kv=rows=>`<dl class="kv">${rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
export const table=(headers,rows)=>`<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
export const selector=(name,values,current,action)=>`<label class="selector">${name}<select data-change="${action}">${values.map(([k,v])=>`<option value="${esc(k)}" ${String(k)===String(current)?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;
export const progress=v=>`<span class="progress"><i style="width:${v}%"></i></span>`;
export const stamp='<small class="mono">S1 / R1 · 10:00 IST · fixture</small>';
export function plot(series,{max=100,min=0,labels=['0','5','10','15','20'],ticks=4,unit='',threshold=null,cursor=null,dark=false,fill=true}={}) {
 const W=600,H=160,x=i=>45+i*540,y=v=>132-(v-min)/(max-min)*117;
 const lines=series.map(([name,values,color],i)=>{
   const points=values.map((v,j)=>[x(j/(values.length-1)),y(v)]);
   const line=points.map((p,j)=>(j?'L':'M')+p.join(',')).join(' ');
   return `${fill?`<path d="${line} L585,132 L45,132 Z" fill="${color}" opacity=".15"/>`:''}<path d="${line}" fill="none" stroke="${color}" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
 }).join('');
 const grid=Array.from({length:ticks+1},(_,i)=>{const v=min+(max-min)*i/ticks;return `<path d="M45 ${y(v)}H585"/><text x="38" y="${y(v)+4}" text-anchor="end">${Number(v.toFixed(1))}${unit}</text>`}).join('');
 return `<div class="plot ${dark?'plot-dark':''}"><svg role="img" aria-label="${esc(series.map(s=>s[0]).join(', '))} chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><g class="gridlines">${grid}${labels.map((l,i)=>`<path d="M${x(i/(labels.length-1))} 15V132"/><text x="${x(i/(labels.length-1))}" y="153" text-anchor="middle">${l}</text>`).join('')}</g>${lines}${threshold!==null?`<path d="M45 ${y(threshold)}H585" stroke="#df9b21" stroke-width="2" stroke-dasharray="6 4"/>`:''}${cursor!==null?`<path d="M${x(cursor)} 8V134" stroke="#eaa52e" stroke-width="3"/>`:''}</svg><details class="chart-data"><summary>Chart data</summary>${table(['Sample',...series.map(s=>s[0])],series[0][1].map((_,i)=>[i+1,...series.map(s=>s[1][i]??'—')]))}</details></div>`;
}
export const stops=['Depot','Z-1','Z-2','Z-3','Z-4','Warehouse'];
export const windows=['08:00–08:15','09:15–09:30','10:35–11:10','12:20–12:40','13:35–13:55','15:00–15:20'];
export const events=[['EVT-78421','Hard braking','09:28:14'],['EVT-78417','Rapid acceleration','08:41:02'],['EVT-78403','High longitudinal accel.','07:12:36']];
export const telemetry=[
 [78.6,78.6,78,78,77,76,74,71,66,60,47.2,34,29,32,36,39,42,45,48,50,52],
 [0,0,1,0,0,0,0,0,1,9,78,70,26,12,7,4,2,1,0,0,0],
 [-.04,-.03,-.06,-.02,-.05,-.03,-.07,-.1,-.14,-.41,-1.24,-.56,-.06,.26,.23,.15,.08,.05,.08,.04,.07]
];
