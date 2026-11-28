import {btn,icon,asset,esc,plot} from './ui.js';
import {assemblies,parts,signals,catalogue,modelId,modelPage} from './tata.js';
const faults = parts.map(p => p.name + ' · ' + p.number);
const credit = '<a href="' + modelPage + '" target="_blank" rel="noopener">3D model by ppetrickshiv ↗</a>';
const source = (p) => catalogue + '#page=' + p.page + '&view=Fit&toolbar=1';
const stateOf = p => signals[p.number]?.state || 'Unmeasured';
const badge = p => '<span class="ace-state ' + stateOf(p).toLowerCase() + '">' + stateOf(p) + '</span>';
const modeOf = s => ['cutaway','part'].includes(s.twinView) ? 'drawing' : s.twinView === 'cabin' ? 'walk' : s.twinView === 'orbit' ? 'orbit' : 'overview';

function stage(s,p) {
  const mode = modeOf(s);
  if (mode === 'drawing') return `<iframe class="ace-drawing" title="Tata Motors illustrated parts list, table ${p.table}" src="${source(p)}"></iframe>`;
  if (mode === 'orbit' || mode === 'walk') {
    const nav = mode === 'walk' ? 'fps' : 'orbit';
    return `<iframe title="Interactive Tata Ace · ${nav}" src="https://sketchfab.com/models/${modelId}/embed?autostart=1&amp;navigation=${nav}&amp;ui_infos=0&amp;ui_watermark_link=1&amp;dnt=1" allow="autoplay; fullscreen; xr-spatial-tracking" allowfullscreen></iframe>`;
  }
  return `<div class="ace-cover"><div class="ace-cover-image"><img src="${asset('tata-ace.webp')}" alt="Front view of the Tata Ace exterior model by ppetrickshiv"></div><div class="ace-hero-copy"><span>LIGHT COMMERCIAL VEHICLE</span><h2>Tata Ace</h2><p>Vehicle V-03<br>Diesel · Mumbai fleet</p>${btn(icon('box')+' Explore in 3D','twin:orbit','ace-launch')}</div></div>`;
}
function stageKey(s,p) {const mode=modeOf(s);return mode==='drawing'?mode+'-'+p.page:mode;}
function stageTools(s) {
  const mode=modeOf(s);
  return [['overview','exterior','Overview'],['orbit','orbit','Orbit'],['walk','cabin','Walk through'],['drawing','part','Parts drawing']].map(([k,v,label])=>btn(label,'twin:'+v,mode===k?'selected':'',`aria-pressed="${mode===k}"`)).join('');
}
function caption(s,p) {
  const mode=modeOf(s);
  if(mode==='drawing')return `<span>Table ${p.table} · Figure <b>${p.figure}</b> · PDF page ${p.page}</span><a href="${source(p)}" target="_blank" rel="noopener">Open drawing ↗</a>`;
  const label={overview:'Exterior reference',orbit:'Drag to orbit · scroll to zoom',walk:'Settings → Navigation → First person · W A S D to move'}[mode];
  return `<span>${label}</span>${credit}`;
}
function inspector(s,p) {
  const sig=signals[p.number], saved=s.audit.includes('Service review · '+faults[s.component]);
  const trace=sig?.samples, val=trace?.at(-1) ?? sig?.value;
  const chart=trace ? plot([[sig.label,trace,'#137e77']],{min:Math.floor(Math.min(...trace)*.97),max:Math.ceil(Math.max(...trace)*1.03),labels:['09:51','','','10:00'],ticks:2}) : '';
  return `<div class="ace-ins-head"><span class="ace-eyebrow">Component inspector</span>${badge(p)}</div><h2>${p.name}</h2><div class="ace-serial">TATA P/N <strong>${p.number}</strong></div><p class="ace-desc">${p.description}</p>
  <div class="ace-read"><small>${sig?sig.label:'Condition record'}</small><strong>${sig?val:'Awaiting inspection'} <em>${sig?.unit||''}</em></strong>${chart}<p>${sig?sig.note:'No component measurement or technician inspection has been recorded for this part.'}</p></div>
  <div class="ace-ref"><span>${p.group}</span><span>Table ${p.table} / Fig. ${p.figure}</span></div><div class="ace-actions">${btn('Inspect drawing','twin:part','primary')}${btn(saved?'Review requested':'Request review','confirm:service','',saved||s.offline?'disabled':'')}</div>`;
}
function entries(s,group,query) {
  const q=query.trim().toLowerCase().replace(/\s+/g,' ');
  const rows=parts.map((p,i)=>({p,i})).filter(({p})=>(group==='all'||group===p.group)&&(!q||(p.name+' '+p.group+' '+p.number).toLowerCase().includes(q)||q.replace(/[\s-]/g,'')===p.number)&&(s.partFilter==='all'||(s.partFilter==='flagged'?['Watch','Alert'].includes(stateOf(p)):s.partFilter==='healthy'?stateOf(p)==='Nominal':stateOf(p)==='Unmeasured')));
  return rows.map(({p,i})=>btn(`<span class="ace-partname">${p.name}</span><span class="ace-pn">${p.number}</span><span class="ace-system">${p.group}</span>${badge(p)}`,'component:'+i,'ace-row '+(i===s.component?'current':''),`aria-pressed="${i===s.component}" aria-label="${esc(p.name+', '+p.number+', '+stateOf(p))}"`)).join('') || '<p class="ace-empty">No parts match these filters.</p>';
}
function filters(s){return [['all','All parts'],['flagged','Needs review'],['healthy','Nominal'],['unmeasured','Unmeasured']].map(([k,t])=>btn(t,'partfilter:'+k,s.partFilter===k?'selected':'',`aria-pressed="${s.partFilter===k}"`)).join('');}
function fleet(s) {
  const p=parts[s.component]||parts[0];
  return `<div class="ace-workshop"><header class="ace-heading"><div><span class="ace-eyebrow">Fleet engineering / V-03</span><h2>Vehicle inspection</h2></div><span class="ace-replay">Demo replay · 10:00 IST</span></header>
  <div class="ace-upper"><section class="ace-stage"><div class="ace-bar"><strong>Vehicle explorer</strong><div data-ace-tools>${stageTools(s)}</div></div><div class="ace-media" data-stage="${stageKey(s,p)}">${stage(s,p)}</div><div class="ace-caption" data-caption>${caption(s,p)}</div></section><aside class="ace-inspector" aria-live="polite">${inspector(s,p)}</aside></div>
  <section class="ace-index"><header><div><span class="ace-eyebrow">Parts catalogue · SPT-107</span><h2>Component directory</h2><p>${parts.length} parts across ${assemblies.length} assemblies · Ace 275 IDI NA BS-II</p></div><div class="ace-search"><input type="search" aria-label="Search parts by name or Tata part number" placeholder="Search name or part number"><select aria-label="Filter by assembly"><option value="all">All assemblies</option>${assemblies.map(([g])=>`<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select></div></header>
  <div class="ace-filters" data-part-filters>${filters(s)}</div><div class="ace-headrow"><span>Component</span><span>Tata part number</span><span>Assembly</span><span>Demo condition</span></div><div class="ace-rows">${entries(s,'all','')}</div></section>
  <footer class="ace-sources">Exterior reconstruction by ppetrickshiv · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Internal references from the <a href="${catalogue}" target="_blank" rel="noopener">Tata Motors Ace parts list, December 2005 ↗</a>. The model author has not certified a chassis match. All readings are simulated.</footer></div>`;
}
function mountTwin(root, s) {
  if (!root?.querySelector) return ()=>{};
  const search=root.querySelector('input'), group=root.querySelector('select'), rows=root.querySelector('.ace-rows');
  let current=s;
  function refreshList(){rows.innerHTML=entries(current,group.value,search.value);}
  search.addEventListener('input',refreshList);group.addEventListener('change',refreshList);
  const cleanup=()=>{search.removeEventListener('input',refreshList);group.removeEventListener('change',refreshList);};
  cleanup.update=(next)=>{
    current=next;
    const p=parts[next.component], media=root.querySelector('.ace-media'), key=stageKey(next,p);
    if(media.dataset.stage!==key){media.dataset.stage=key;media.innerHTML=stage(next,p);}
    root.querySelector('[data-ace-tools]').innerHTML=stageTools(next);
    root.querySelector('[data-caption]').innerHTML=caption(next,p);
    root.querySelector('.ace-inspector').innerHTML=inspector(next,p);
    root.querySelector('[data-part-filters]').innerHTML=filters(next);
    const focusAct=document.activeElement?.dataset.act;
    refreshList();
    if(focusAct && /^(component|partfilter|twin):/.test(focusAct))root.querySelector('[data-act="'+focusAct+'"]')?.focus({preventScroll:true});
  };
  return cleanup;
}
export {fleet,faults,mountTwin};
