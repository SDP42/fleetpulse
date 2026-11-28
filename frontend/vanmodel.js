const systems=[
 ['Coolant circuit','Engine bay','Temperature','°C',[91,92,93,95,97,99,101,104,106,108],[75,100],'F101 · Coolant over temperature','Coolant temperature rose above the fixture review limit during the last 40 minutes.',[-1.83,1.00,.30]],
 ['Radiator fan','Engine bay','Fan efficiency','%',[94,93,92,90,87,85,82,79,75,72],[80,100],'F036 · Fan efficiency low','Fan output is below the requested fixture duty.',[-2.18,.93,0]],
 ['Engine mount','Powertrain','Vibration RMS','g',[.42,.43,.48,.52,.58,.65,.72,.77,.80,.82],[0,.75],'F012 · Vibration level high','Mount vibration has moved outside its simulated operating band.',[-1.37,.65,.44]],
 ['Engine block','Powertrain','Engine speed','rpm',[1870,2020,1980,2050,2150,2260,2200,2120,2170,2180],[800,3000],null,'Engine speed is inside the simulated operating band.',[-1.66,.93,-.07]],
 ['Auxiliary battery','Electrical','Charging voltage','V',[13.6,13.7,13.8,13.8,13.9,13.8,13.7,13.9,13.8,13.8],[12.5,14.8],null,'The auxiliary supply is stable in this snapshot.',[-1.79,1.00,-.52]],
 ['Air intake','Engine bay','Filter pressure drop','kPa',[1.2,1.2,1.3,1.4,1.3,1.5,1.5,1.6,1.5,1.6],[0,3],null,'Intake restriction is within the fixture range.',[-1.47,1.03,.54]],
 ['Transmission','Powertrain','Oil temperature','°C',[65,68,71,74,77,79,80,82,81,82],[55,100],null,'Gearbox oil temperature is within range.',[-.77,.57,0]],
 ['Propeller shaft','Powertrain','Vibration RMS','mm/s',[1.1,1.2,1.2,1.3,1.4,1.3,1.4,1.3,1.5,1.4],[0,3],null,'The driveline vibration trace is steady.',[.27,.48,0]],
 ['Rear differential','Powertrain','Oil temperature','°C',[51,53,56,58,60,62,63,65,66,66],[35,90],null,'Rear axle oil temperature is stable.',[1.51,.48,0]],
 ['Front brakes','Chassis','Disc temperature','°C',[62,65,70,83,92,98,94,88,85,84],[20,180],null,'Front brake temperature is within the fixture band.',[-1.54,.52,.88]],
 ['Rear suspension','Chassis','Spring travel','mm',[30,34,32,37,42,38,36,35,34,36],[12,65],null,'Rear spring travel is within its expected range.',[1.51,.63,.63]],
 ['Fuel tank','Powertrain','Fuel level','%',[69,69,68,68,68,67,67,66,66,65],[15,100],null,'Fuel reserve is above the fixture minimum.',[.44,.62,-.49]],
 ['Steering assembly','Cabin','Steering angle','°',[-7,-4,1,3,-5,-8,-1,4,3,2],[-35,35],null,'The steering angle trace follows the simulated journey.',[-1.23,1.40,-.44]],
 ['Instrument cluster','Cabin','Supply voltage','V',[13.5,13.6,13.6,13.7,13.7,13.7,13.8,13.7,13.7,13.7],[12,15],null,'The dashboard supply is inside its operating band.',[-1.37,1.49,-.31]],
 ['Cabin ventilation','Cabin','Outlet temperature','°C',[27,26,25,24,23,22,22,22,21,22],[17,28],null,'Cabin outlet temperature is stable.',[-1.36,1.37,.40]],
 ['Cargo sensor','Cargo bay','Bay temperature','°C',[24,24,24,25,25,25,26,26,25,25],[15,32],null,'Cargo temperature is within the configured dry-freight range.',[1.73,1.55,-.79]]
].map(([name,group,metric,unit,trace,band,fault,description,pos],index)=>({name,group,metric,unit,trace,band,fault,description,pos,index,value:trace.at(-1)}));
const profile=[[-2.53,.64],[-2.56,.96],[-2.43,1.21],[-1.91,1.33],[-1.38,2.10],[-1.12,2.23],[2.06,2.23],[2.30,2.15],[2.36,2.0],[2.36,.65]];
function makeModel(){
 const faces=[];const face=(verts,color,id=-1,layer='core')=>faces.push({verts,color,id,layer});
 function prism(outline,z1,z2,c,id=-1,layer='core'){
  const a=outline.map(([x,y])=>[x,y,z1]),b=outline.map(([x,y])=>[x,y,z2]);
  face(a,c,id,layer);face([...b].reverse(),c,id,layer);
  for(let i=0;i<a.length;i++){const j=(i+1)%a.length;face([a[i],b[i],b[j],a[j]],c,id,layer)}
 }
 function box(x,y,z,w,h,d,c,id=-1,layer='core'){
  prism([[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]],z-d/2,z+d/2,c,id,layer);
 }
 function tube(a,b,r,c,id=-1,layer='core',steps=12,rim=0){
  let dir=normalize(b.map((v,i)=>v-a[i])),u=normalize(cross(dir,Math.abs(dir[1])>.85?[1,0,0]:[0,1,0])),v=cross(dir,u);
  const ring=(p,rad)=>Array.from({length:steps},(_,i)=>p.map((q,k)=>q+rad*(u[k]*Math.cos(i*2*Math.PI/steps)+v[k]*Math.sin(i*2*Math.PI/steps))));
  const l=ring(a,r),h=ring(b,r),innerA=rim?ring(a,rim):null,innerB=rim?ring(b,rim):null;
  for(let i=0;i<steps;i++){const j=(i+1)%steps;face([l[i],l[j],h[j],h[i]],c,id,layer);if(rim){face([l[i],innerA[i],innerA[j],l[j]],c,id,layer);face([h[j],innerB[j],innerB[i],h[i]],c,id,layer)}}
  if(!rim){face(l,c,id,layer);face(h,c,id,layer)}
 }
 function pipe(pts,r,c,id){for(let i=1;i<pts.length;i++)tube(pts[i-1],pts[i],r,c,id,'core',7)}
 // Bodywork follows the van silhouette. Individual panels separate for the cutaway.
 for(const sign of [-1,1]){
  const z=.91*sign;face(profile.map(([x,y])=>[x,y,z]),'#c5d3d7',-1,'shell');
  const side=(pts,col,offset=.012)=>face(pts.map(([x,y])=>[x,y,z+sign*offset]),col,-1,'shell');
  side([[-1.83,1.38],[-1.31,2.06],[-.67,2.06],[-.67,1.41]],'#305362');
  side([[-.53,1.42],[-.53,2.06],[-.23,2.06],[-.23,1.42]],'#426a78');
  side([[.01,1.42],[.01,2.03],[2.05,2.03],[2.12,1.96],[2.12,1.42]],'#b0c4cc');
  side([[-.1,.97],[2.25,.97],[2.25,1.05],[-.1,1.05]],'#159d8b',.028);
  side([[-2.46,.70],[2.32,.70],[2.32,.82],[-2.43,.82]],'#405966',.031);
  box(-.78,1.32,z+sign*.03,.17,.035,.035,'#233e4a',-1,'shell');box(.10,1.32,z+sign*.03,.18,.035,.035,'#233e4a',-1,'shell');
  box(-1.62,1.43,sign*1.02,.14,.05,.22,'#253f49',-1,'shell');box(-1.62,1.47,sign*1.13,.19,.16,.10,'#273f4b',-1,'shell');
 }
 for(let i=0;i<profile.length;i++){const j=(i+1)%profile.length;const [x,y]=profile[i],[u,v]=profile[j];face([[x,y,-.91],[u,v,-.91],[u,v,.91],[x,y,.91]],i===3?'#294959':'#d2dfe1',-1,'shell')}
 face([[-1.89,1.36,-.79],[-1.39,2.095,-.79],[-1.39,2.095,.79],[-1.89,1.36,.79]],'#426779',-1,'shell');
 for(let i=0;i<5;i++)box(.5,2.244,-.6+i*.3,2.85,.018,.025,'#abbfc6',-1,'shell');
 box(-2.56,.78,0,.10,.17,1.78,'#334a54',-1,'shell');box(-2.54,.99,0,.055,.19,.87,'#273e48',-1,'shell');
 for(const sign of [-1,1]){box(-2.52,1.065,sign*.66,.055,.12,.36,'#fff1bc',-1,'shell');box(2.36,1.36,sign*.84,.04,.38,.1,'#c4604e',-1,'shell')}
 // Frame, cabin furniture and doors are also visible from inside.
 for(const z of [-.53,.53])box(0,.47,z,4.12,.13,.14,'#56727c',-1,'frame');
 box(.24,.815,0,3.95,.06,1.7,'#798d94',-1,'inside');
 for(let i=0;i<9;i++)box(.13+i*.235,.855,0,.026,.015,1.56,'#657d85',-1,'inside');
 for(const z of [-.44,.44]){
  box(-.77,1.00,z,.48,.15,.5,'#384b59',-1,'inside');box(-.49,1.24,z,.115,.57,.5,'#425965',-1,'inside');box(-.49,1.60,z,.12,.19,.30,'#526a78',-1,'inside');
 }
 box(-1.40,1.29,0,.24,.25,1.63,'#465d69',-1,'inside');
 for(const z of [-.85,.85]){box(.39,1.42,z,3.72,.045,.045,'#8da4ac',-1,'inside');for(const x of [-.3,.55,1.38,2.15])box(x,1.45,z,.05,1.24,.06,'#849fa9',-1,'inside')}
 for(const x of [-.17,.65,1.48,2.08])box(x,2.12,0,.055,.055,1.7,'#91a8b1',-1,'inside');
 for(const x of [-1.54,1.51])for(const sign of [-1,1]){
  const a=sign*.77,b=sign*1.01,id=x<0?9:10;
  tube([x,.49,a],[x,.49,b],.44,'#283943',id,'wheel',24);
  tube([x,.49,b],[x,.49,b+sign*.017],.265,'#a5b6bd',id,'wheel',20);
  tube([x,.49,b+sign*.018],[x,.49,b+sign*.035],.16,'#465d69',id,'wheel',12);
  for(let i=0;i<6;i++){const t=i*Math.PI/3;tube([x+.185*Math.cos(t),.49+.185*Math.sin(t),b+sign*.02],[x+.185*Math.cos(t),.49+.185*Math.sin(t),b+sign*.038],.026,'#334955',id,'wheel',6)}
 }
 box(-1.70,.95,-.07,.67,.40,.57,'#6d8e9a',3);box(-1.7,1.18,-.07,.71,.08,.61,'#577782',3);
 for(let i=0;i<5;i++)box(-1.94+i*.12,1.235,-.06,.045,.036,.46,'#b4c3c7',3);
 box(-2.19,.92,0,.075,.47,1.07,'#526d78',1);
 for(let j=0;j<12;j++)box(-2.239,.92,-.47+j*.085,.025,.41,.026,'#98b1b6',1);
 tube([-2.13,.93,0],[-2.04,.93,0],.22,'#456775',1);
 for(let i=0;i<5;i++){const t=i*2*Math.PI/5;pipe([[-2.026,.93,0],[-2.026,.93+.17*Math.cos(t),.17*Math.sin(t)]],.038,'#9baeb6',1)}
 box(-1.84,1.015,.36,.25,.27,.25,'#daac64',0);tube([-1.84,1.15,.36],[-1.84,1.20,.36],.067,'#af7640',0);
 pipe([[-1.84,1.00,.36],[-2.01,1.00,.41],[-2.15,.98,.37]],.037,'#39bda2',0);
 pipe([[-1.82,.91,.35],[-1.68,.86,.36],[-1.61,.86,.17]],.031,'#38b29b',0);
 box(-1.37,.63,.42,.25,.15,.19,'#c4a273',2);
 box(-1.78,1.00,-.57,.36,.27,.24,'#425c6d',4);box(-1.78,1.15,-.57,.38,.035,.25,'#77949f',4);
 for(const dx of [-.1,.1])tube([-1.78+dx,1.17,-.57],[-1.78+dx,1.215,-.57],.026,dx<0?'#de8467':'#c5cfcf',4);
 box(-1.43,1.0,.6,.30,.24,.24,'#567c82',5);pipe([[-1.43,1.10,.58],[-1.52,1.15,.42],[-1.6,1.12,.15]],.058,'#455e62',5);
 box(-.79,.58,0,.57,.30,.37,'#77929a',6);tube([-.53,.49,0],[1.51,.49,0],.062,'#839ba3',7);
 tube([1.52,.49,-.76],[1.52,.49,.76],.06,'#617985',8);box(1.51,.49,0,.29,.25,.33,'#748b93',8);
 for(const z of [-.7,.7]){
  tube([-1.54,.49,z-.04],[-1.54,.49,z+.04],.25,'#a9b6ba',9,'core',16);
  tube([1.5,.48,z],[1.43,.88,z],.053,'#87a5a2',10);
  for(let i=0;i<5;i++)tube([1.47,.54+i*.055,z],[1.47,.56+i*.055,z],.087,'#9fb9be',10)
 }
 box(.45,.6,-.48,.82,.29,.45,'#6f8586',11);for(const x of [.19,.69])box(x,.6,-.48,.044,.3,.46,'#9eacaa',11);
 tube([-1.26,1.41,-.44],[-1.21,1.42,-.44],.163,'#273e4c',12,'core',18,.128);
 pipe([[-1.21,1.42,-.57],[-1.21,1.39,-.44],[-1.21,1.42,-.31]],.017,'#647e89',12);
 box(-1.30,1.49,-.38,.055,.105,.26,'#224b58',13);box(-1.269,1.49,-.38,.014,.063,.21,'#75d5bc',13);
 for(let j=0;j<5;j++)box(-1.26,1.37,.30+j*.037,.035,.066,.014,'#859ca2',14);
 box(1.71,1.55,-.8,.17,.16,.065,'#bcd1cb',15);box(1.71,1.56,-.755,.10,.06,.012,'#489c89',15);
 return faces;
}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function normalize(v){const n=Math.hypot(...v)||1;return v.map(x=>x/n)}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export {systems,makeModel,normalize,cross,dot};
