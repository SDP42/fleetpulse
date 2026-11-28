import {vehicles,mumbai,fleetRoutes,clamp,mapCamera,mercator,inverse,drawAtlas} from './geography.js';
const pointers=new Map();
function centerVehicle(id){const v=vehicles.find(v=>v[0]===id);if(v)Object.assign(mapCamera,{lon:v[2],lat:v[3],zoom:12})}
function mountMap(root,state){
 const view=root?.querySelector?.('.geo-viewport');if(!view)return ()=>{};
 const base=view.querySelector('canvas'),overlay=view.querySelector('.route-overlay'),tileLayer=view.querySelector('.tile-layer');
 const tiles=new Map();const canLoad=location.protocol==='http:'||location.protocol==='https:';
 const streets=canLoad&&!state.offline&&state.streets;
 let frame=0,ready=true,drag=null,zoomGesture=null,errors=0;
 const ctx=base.getContext('2d'),ctxRoutes=overlay.getContext('2d');
 const localPoint=e=>{const r=view.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 const scale=()=>256*2**mapCamera.zoom;
 function setCenter(x,y){const [lon,lat]=inverse(x,y);mapCamera.lon=clamp(lon,65,99);mapCamera.lat=clamp(lat,6,37.5)}
 function coord(x,y){const [cx,cy]=mercator(mapCamera.lon,mapCamera.lat);return [cx+(x-view.clientWidth/2)/scale(),cy+(y-view.clientHeight/2)/scale()]}
 function zoomAt(z,x,y,anchor=coord(x,y)){mapCamera.zoom=clamp(z,3.2,streets?18:13.5);setCenter(anchor[0]-(x-view.clientWidth/2)/scale(),anchor[1]-(y-view.clientHeight/2)/scale());queue()}
 function pan(dx,dy){const [x,y]=mercator(mapCamera.lon,mapCamera.lat);setCenter(x-dx/scale(),y-dy/scale());queue()}
 function queue(){if(!frame&&ready)frame=requestAnimationFrame(draw)}
 function updateTiles(w,h){
  if(!streets)return;const z=Math.floor(mapCamera.zoom),n=2**z,side=scale()/n;
  const [x,y]=mercator(mapCamera.lon,mapCamera.lat),x0=x*n-w/(2*side),y0=y*n-h/(2*side);
  const seen=new Set();
  for(let col=Math.floor(x0);col<=Math.floor(x0+w/side);col++)for(let row=Math.floor(y0);row<=Math.floor(y0+h/side);row++){
   if(col<0||col>=n||row<0||row>=n)continue;const id=z+'/'+col+'/'+row;seen.add(id);let el=tiles.get(id);
   if(!el){el=document.createElement('img');el.alt='';el.draggable=false;el.decoding='async';el.referrerPolicy='strict-origin-when-cross-origin';
    el.onload=()=>{if(!ready)return;el.classList.add('loaded');root.querySelector('[data-atlas]').textContent='Street map';};
    el.onerror=()=>{errors++;if(ready&&errors>1)root.querySelector('[data-atlas]').textContent='Atlas fallback · tiles unavailable';};
    tileLayer.append(el);tiles.set(id,el);el.src='https://tile.openstreetmap.org/'+id+'.png'}
   el.style.cssText=`left:${(col-x0)*side}px;top:${(row-y0)*side}px;width:${side+.45}px;height:${side+.45}px`;
  }
  for(const [id,el] of tiles){if(!seen.has(id)){el.onload=null;el.onerror=null;el.remove();tiles.delete(id)}}
 }
 function draw(){
  frame=0;if(!ready)return;const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;
  const dpr=Math.min(window.devicePixelRatio||1,2);for(const canvas of [base,overlay]){if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctxRoutes.setTransform(dpr,0,0,dpr,0,0);ctxRoutes.clearRect(0,0,w,h);
  const [cx,cy]=mercator(mapCamera.lon,mapCamera.lat);const project=(lon,lat)=>{const [x,y]=mercator(lon,lat);return [(x-cx)*scale()+w/2,(y-cy)*scale()+h/2]};
  drawAtlas(ctx,w,h,project,mapCamera.zoom);updateTiles(w,h);
  if(mapCamera.zoom>8.8){fleetRoutes.forEach((line,i)=>{ctxRoutes.beginPath();line.forEach((p,j)=>{const [x,y]=project(...p);if(j)ctxRoutes.lineTo(x,y);else ctxRoutes.moveTo(x,y)});ctxRoutes.lineCap='round';ctxRoutes.lineJoin='round';ctxRoutes.lineWidth=5;ctxRoutes.strokeStyle='#f6fff4';ctxRoutes.stroke();ctxRoutes.lineWidth=2.8;ctxRoutes.strokeStyle=i===1?'#b57722':'#087c78';ctxRoutes.stroke()})}
  for(const el of view.querySelectorAll('[data-vehicle]')){const v=vehicles.find(v=>v[0]===el.dataset.vehicle);const [x,y]=project(v[2],v[3]);el.hidden=x<-28||y<-15||x>w+28||y>h+35||(mapCamera.zoom<9.5&&v[0]!==state.pin);el.style.left=x+'px';el.style.top=y+'px'}
  root.querySelector('[data-map-title]').textContent=mapCamera.zoom<7?'India':Math.abs(mapCamera.lon-72.88)<.65&&Math.abs(mapCamera.lat-19.08)<.55?'Mumbai':'India';
  const metres=90*40075016.7*Math.cos(mapCamera.lat*Math.PI/180)/scale(); const step=10**Math.floor(Math.log10(metres));const num=[5,2,1].find(x=>x*step<=metres)*step;const label=root.querySelector('[data-scale]');label.style.width=(num/metres*90)+'px';label.textContent=num>=1000?num/1000+' km':num+' m';
  root.querySelector('[data-coords]').textContent=mapCamera.lat.toFixed(4)+'° N　'+mapCamera.lon.toFixed(4)+'° E';
 }
 root.querySelector('[data-credit]').hidden=!streets;root.querySelector('[data-atlas]').textContent=streets?'Loading street detail…':'Fleet atlas · generalized';
 function preset(k){if(k==='india'){const w=view.clientWidth,h=view.clientHeight;const z=Math.min(Math.log2(w/(256*0.112)),Math.log2(h/(256*.106)));Object.assign(mapCamera,{lon:81.6,lat:22.1,zoom:clamp(z,3.2,5.2)})}else{Object.assign(mapCamera,{lon:mumbai[0],lat:mumbai[1],zoom:view.clientWidth<650?10.9:11.55})}queue()}
 root.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>{const k=b.dataset.map;if(k==='in'||k==='out')zoomAt(mapCamera.zoom+(k==='in'?1:-1),view.clientWidth/2,view.clientHeight/2);else preset(k)});
 view.onwheel=e=>{e.preventDefault();const [x,y]=localPoint(e);zoomAt(mapCamera.zoom-clamp(e.deltaY*(e.deltaMode===1?.042:.0035),-1,1),x,y)};
 view.ondblclick=e=>{if(!e.target.closest('button'))zoomAt(mapCamera.zoom+1,...localPoint(e))};
 function pinch(){const [a,b]=[...pointers.values()];return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,d:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))}}
 view.onpointerdown=e=>{if(e.button!==0||e.target.closest('button'))return;const p=localPoint(e);view.focus({preventScroll:true});view.setPointerCapture(e.pointerId);pointers.set(e.pointerId,p);drag=p;view.classList.add('dragging');if(pointers.size===2){const g=pinch();zoomGesture={...g,z:mapCamera.zoom,anchor:coord(g.x,g.y)}}};
 view.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const p=localPoint(e);pointers.set(e.pointerId,p);
  if(pointers.size===2&&zoomGesture){const g=pinch();zoomAt(zoomGesture.z+Math.log2(g.d/zoomGesture.d),g.x,g.y,zoomGesture.anchor)}else if(drag)pan(p[0]-drag[0],p[1]-drag[1]);drag=p};
 view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>{pointers.delete(e.pointerId);zoomGesture=null;drag=pointers.size?[...pointers.values()][0]:null;if(!drag)view.classList.remove('dragging')};
 view.onkeydown=e=>{if(e.target!==view)return;const keys={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};if(keys[e.key]){e.preventDefault();pan(...keys[e.key])}else if(['+','=','-','Home'].includes(e.key)){e.preventDefault();if(e.key==='Home')preset('mumbai');else zoomAt(mapCamera.zoom+(e.key==='-'?-1:1),view.clientWidth/2,view.clientHeight/2)}};
 const resize=new ResizeObserver(queue);resize.observe(view);draw();
 return ()=>{ready=false;resize.disconnect();cancelAnimationFrame(frame);pointers.clear();for(const el of tiles.values()){el.onload=null;el.onerror=null}};
}
export {centerVehicle,mountMap};
