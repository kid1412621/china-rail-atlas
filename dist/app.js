'use strict';
const network=window.NETWORK;
const official=window.OFFICIAL;
const cities={...official.coords,...window.RAIL.cities,...network.extraCities};
const routes=[...window.RAIL.routes,...network.extraRoutes,...official.routes];
const openingYear=r=>official.openingYears[r.name]??null;
const key=r=>r.speed && r.speed<200 ? -1 : (r.speed||0);
const stopList=r=>r.stops||official.evidence[r.name]?.stops||r.cities;
const passenger=window.PASSENGERS;
const normalize=value=>String(value??'').normalize('NFKC').trim().toUpperCase().replace(/\s+/g,'');
const trains=passenger.trains;
const services=new Map(routes.map(r=>[r.name,[]]));
for(const t of trains)for(const n of t.routeNames||[])services.get(n)?.push(t);
for(const group of services.values())group.sort((a,b)=>a.number.localeCompare(b.number,'en',{numeric:true}));
const git=network.meta.geometrySource;
const colors={'-1':'var(--slow)',0:'var(--s0)',350:'var(--s350)',300:'var(--s300)',250:'var(--s250)',200:'var(--s200)'};
const speeds=[...new Set(routes.map(key))].sort((a,b)=>(b===-1?160:b)-(a===-1?160:a));
const enabled=new Set(speeds), $=id=>document.getElementById(id), svg=$('chart');
const project=([lon,lat])=>[(lon-80)*15,(55-lat)*18];
const coord=Object.fromEntries(Object.entries(cities).map(([n,ll])=>[n,project(ll)]));
const dPath=points=>points.length?'M'+points.map(p=>p.map(v=>+v.toFixed(4)).join(',')).join('L'):'';
const shapes=new Map(routes.map(route=>{
 const [ll,observed,anchors]=window.CONNECTED[route.name]||official.paths[route.name],points=ll.map(project);
 let measured='',previous=false;
 for(let i=0;i<observed.length;i++){
  if(observed[i])measured+=(previous?'':'M'+points[i].join(','))+'L'+points[i+1].join(',');
  previous=observed[i];
 }
 return [route,{points,d:dPath(points),measured,extent:points,anchors:anchors?.map(project)||points,gis:observed.some(Boolean)}];
}));
$('coverage').textContent='线路核对日期 '+official.asOf+'。收录 '+routes.length+' 条线路或区段。客运车次快照日期 '+passenger.asOf+'，共 '+trains.length.toLocaleString('zh-CN')+' 项记录。';
$('gitsrc').href=git; $('scheduleSrc').href=passenger.source; $('stationSrc').href=passenger.stationSource;
const systemTheme=window.matchMedia('(prefers-color-scheme: dark)');
const theme=$('theme');
try{theme.value=localStorage.getItem('rail-theme')||'auto'}catch{}
function applyTheme(){
 const light=theme.value==='day'||(theme.value==='auto'&&!systemTheme.matches);
 document.documentElement.dataset.theme=light?'day':'night';
 document.querySelector('meta[name="theme-color"]').content=light?'#f7faf7':'#101922';
}
theme.onchange=()=>{try{localStorage.setItem('rail-theme',theme.value)}catch{}applyTheme()};
systemTheme.addEventListener('change',applyTheme);applyTheme();
const groups=['land','grid','lines','nodes','labels'];
function node(tag,attributes,root=svg){
 const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attributes))el.setAttribute(k,v);
 root.append(el); return el;
}
for(const id of groups)node('g',{id:'g-'+id});
const group=id=>$('g-'+id);
node('path',{d:LAND,fill:'var(--land)',stroke:'var(--border-map)','stroke-width':0.65},group('land'));
node('path',{d:PROV,fill:'none',stroke:'var(--border-map)','stroke-width':0.6,opacity:.9},group('land'));
for(let x=-300;x<1400;x+=75)node('path',{d:'M'+x+' -500v1800',stroke:'#c7dfea',opacity:.05},group('grid'));
for(let y=-450;y<1200;y+=90)node('path',{d:'M-400 '+y+'h2000',stroke:'#c7dfea',opacity:.05},group('grid'));
const yearSelect=$('openingYear');
const years=[...new Set(routes.map(openingYear).filter(Boolean))].sort((a,b)=>b-a);
for(const year of years)yearSelect.add(new Option(year+' 年',year));
if(routes.some(r=>!openingYear(r)))yearSelect.add(new Option('年份待核实','unknown'));
function matchesOpeningYear(route){
 const selected=yearSelect.value;
 const year=openingYear(route);
 return !selected || (selected==='unknown'?year===null:year===Number(selected));
}
let chosen=null,visible=[],box,home,mode='routes',selectedTrain=null,limit=50;
let tripPoints=[],tripNames=[],tripGeometry=[],request=0,tripStatus='';
const tokens=t=>normalize(t.number).split('/');
function expandNumber(value){
 const parts=normalize(value).split('/');
 const first=parts[0].match(/^([A-Z]+)([0-9]+)$/);
 if(!first||parts.length===1)return normalize(value);
 return parts.map((part,i)=>i&&/^\d+$/.test(part)?first[1]+first[2].slice(0,Math.max(0,first[2].length-part.length))+part:part).join('/');
}
const hasNumber=(t,q)=>expandNumber(t.number)===expandNumber(q)||tokens(t).includes(q);
const link=(url,label)=>'<a class="link" target="_blank" rel="noopener" href="'+esc(url)+'">'+esc(label)+'</a>';

const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function sync(){
 const term=normalize($('search').value);
 const trainView=mode==='trains';
 $('speedPanel').hidden=trainView;
 visible=routes.filter(r=>(trainView||enabled.has(key(r)))&&(trainView
   ? (!selectedTrain || (tripPoints.length<2 && !tripGeometry.length && (selectedTrain.routeNames||[]).includes(r.name)))
   : (matchesOpeningYear(r)&&(!term||[r.name,...r.cities,...stopList(r),...(r.aliases||[])].some(n=>normalize(n).includes(term))))));
 if(!visible.includes(chosen))chosen=null;
 $('routeMode').setAttribute('aria-pressed',!trainView);$('trainMode').setAttribute('aria-pressed',trainView);
 $('filters').innerHTML=speeds.map(s=>'<button class="filter '+(enabled.has(s)?'on':'')+'" style="--c:'+colors[s]+'" data-speed="'+s+'" aria-pressed="'+enabled.has(s)+'"><span class="check">'+(enabled.has(s)?'✓':'')+'</span><span class="rail"></span><b>'+(s===-1?'低于 200':s||'待核实')+'</b><small>'+(s?'km/h':'')+'</small><span class="n">'+routes.filter(r=>key(r)===s).length+' 条</span></button>').join('');
 if(trainView){
  const results=term?trains.filter(t=>tokens(t).some(n=>n.startsWith(term))||hasNumber(t,term)||[t.origin,t.destination].some(n=>n&&normalize(n).includes(term))):trains;
  const ranked=term?[...results.filter(t=>hasNumber(t,term)),...results.filter(t=>!hasNumber(t,term))]:results;
  $('count').textContent=ranked.length+' 项';
  $('list').innerHTML=ranked.slice(0,limit).map(t=>'<button class="row" data-train="'+trains.indexOf(t)+'" style="--c:var(--service)" aria-pressed="'+(t===selectedTrain)+'"><i></i><span><strong>'+esc(t.number)+'</strong><small>'+esc(trainHint(t))+'</small></span></button>').join('')+(ranked.length>limit?'<button class="more" id="more">显示更多车次</button>':'')||'<p class="empty">当前快照未收录这个客运车次。</p>';
 }else{
  $('count').textContent=visible.length+' / '+routes.length+' 条';
  $('list').innerHTML=visible.map(r=>'<button class="row" aria-pressed="'+(r===chosen)+'" data-route="'+routes.indexOf(r)+'" style="--c:'+colors[key(r)]+'"><i></i><span><strong>'+esc(r.name)+'</strong><small>'+esc(stopList(r)[0]+' — '+stopList(r).at(-1))+'</small></span><em>'+(r.speed||'待核实')+'</em></button>').join('')||'<p class="empty">没有匹配线路，可调整时速、年份或搜索条件。</p>';
 }
 const d=$('detail');d.hidden=!selectedTrain&&!chosen;
 if(selectedTrain){
  const t=selectedTrain;
  d.style.setProperty('--c','var(--service)');
  const stops=t.stops||[];
  d.innerHTML='<button id="close" aria-label="关闭详情">×</button><strong>'+esc(t.number)+'</strong> <small>客运列车</small><p>'+esc(trainHint(t))+'</p>'+
   (stops.length?'<details open><summary>经停 '+stops.length+' 站</summary><p>'+stops.map(esc).join(' · ')+'</p></details>':'')+
   '<p class="metadata">'+esc(tripStatus)+'</p>'+link(t.source||passenger.source,'车次资料');
 }else if(chosen){
  const r=chosen,e=official.evidence[r.name],stops=stopList(r),ts=services.get(r.name)||[];
  d.style.setProperty('--c',colors[key(r)]);
  d.innerHTML='<button id="close" aria-label="关闭详情">×</button><strong>'+esc(r.name)+'</strong> <small>'+(r.speed?r.speed+' km/h':'运营时速待核实')+'</small><p>'+stops.map(esc).join(' · ')+'</p>'+
   (r.stops&&r.cities.length<stops.length?'<p class="metadata">已定位 '+r.cities.length+' / '+stops.length+' 个站点</p>':'')+
   (openingYear(r)?'<p class="metadata">开通年份 '+openingYear(r)+' 年'+(e?.openingNote?' · '+esc(e.openingNote):'')+'</p>':'')+
   (r.design?'<p class="metadata">设计时速 '+esc(r.design)+' km/h</p>':'')+
   (ts.length?'<p>已关联客运车次</p>'+ts.slice(0,8).map(t=>'<button class="trainchip" data-train="'+trains.indexOf(t)+'">'+esc(t.number)+'</button>').join(''):'')+
   '<p class="metadata">'+[r.agency&&link(r.source,'通车资料 · '+r.agency),e?.url&&link(e.url,'线路资料 · '+e.agency),r.supporting&&link(r.supporting.url,r.supporting.agency),!r.agency&&r.source!==e?.url&&link(r.source,'线路与时速资料'),r.geometrySource?link(r.geometrySource,'OpenStreetMap 轨迹与站间补线'):official.paths[r.name]?(shapes.get(r).gis?link(passenger.gtfs,'时刻表轨迹与站间示意线'):'按已定位站点连续连线 · 示意'):(shapes.get(r).gis?link(git,'GIS 轨迹与缺口补线'):'连续示意线')].filter(Boolean).join(' · ')+'</p>';
 }
 if(!d.hidden)$('close').onclick=()=>{clearPick();sync()};
 draw();
}
function changeFilter(e){const b=e.target.closest('[data-speed]');if(!b)return;const s=Number(b.dataset.speed);enabled.has(s)?enabled.delete(s):enabled.add(s);sync();$('filters').querySelector('[data-speed="'+s+'"]').focus({preventScroll:true})}
yearSelect.onchange=()=>{clearPick();sync()};
$('filters').onclick=changeFilter;$('all').onclick=()=>{speeds.forEach(s=>enabled.add(s));sync()};
function trainHint(t){return t.origin&&t.destination?t.origin+' — '+t.destination:(t.description||(t.routeNames||[]).join(' · '))}
function clearPick(){selectedTrain=null;chosen=null;tripNames=[];tripPoints=[];tripGeometry=[];request++}
function setMode(m){clearPick();mode=m;limit=50;$('search').value='';sync()}
$('routeMode').onclick=()=>setMode('routes');$('trainMode').onclick=()=>setMode('trains');
$('search').oninput=()=>{
 clearPick();limit=50;
 const q=normalize($('search').value);
 if(/^[A-Z0-9]/.test(q))mode='trains';
 else if(q && routes.some(r=>normalize(r.name).includes(q)))mode='routes';
 sync();
 if(mode==='trains'&&q){const found=trains.find(t=>hasNumber(t,q));if(found)pickTrain(found)}
};
function drawTrain(t){
 tripPoints=[];tripNames=[];
 for(const n of t.stops||[]){const ll=passenger.stations[n];if(!ll)continue;tripNames.push(n);tripPoints.push(project(ll))}
 const count=t.stops?.length||0;
 if(tripPoints.length<2 && !(t.routeNames||[]).length){
  const endpoints=[t.origin,t.destination].filter(n=>passenger.stations[n]);
  if(endpoints.length===2){tripNames=endpoints;tripPoints=endpoints.map(n=>project(passenger.stations[n]));}
 }
 if(tripGeometry.length>1){
  tripStatus='时刻表配套轨迹 · '+(count?'经停 '+count+' 站':'站序待补');
  box=fit(bounds(tripGeometry,14));
 }else if(tripPoints.length>=2){
  tripStatus=count&&tripNames.every(n=>t.stops.includes(n))?'停站连线示意 · 已定位 '+tripPoints.length+'/'+count+' 站':'仅示意始发与终到，完整经停路径待补。';box=fit(bounds(tripPoints,14));
 }else{
  const sections=(t.routeNames||[]).flatMap(n=>routes.filter(r=>r.name===n).flatMap(r=>shapes.get(r).points));
  tripStatus=count?'经停表已加载，地图定位点不足。':'当前仅有车次及已收录区段资料。';
  if(sections.length){box=fit(bounds(sections,18));tripStatus+=' 地图显示已关联的线路区段。'}
 }
 sync();
}
async function pickTrain(t){
 clearPick();mode='trains';selectedTrain=t;const generation=request;
 drawTrain(t);
 if(passenger.fetchShape){
  passenger.fetchShape(t).then(ll=>{
   if(generation!==request||!Array.isArray(ll)||ll.length<2)return;
   tripGeometry=ll.map(project);drawTrain(t);
  }).catch(()=>{});
 }
 if(!t.stops?.length&&passenger.fetchStops){
  tripStatus='正在读取经停表…';sync();
  try{const stops=await passenger.fetchStops(t);if(generation!==request)return;if(stops?.length)t.stops=stops;drawTrain(t)}
  catch{if(generation===request){tripStatus='经停表暂时无法读取。';sync()}}
 }
}
function listClick(e){
 if(e.target.closest('#more')){limit+=50;sync();return}
 const train=e.target.closest('[data-train]');if(train){const t=trains[Number(train.dataset.train)];$('search').value=t.number;pickTrain(t);return}
 const b=e.target.closest('[data-route]');if(b)pick(routes[Number(b.dataset.route)],true);
}
$('list').onclick=listClick;$('detail').addEventListener('click',listClick);
function bounds(points,pad=45){
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 for(const [x,y] of points){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)}
 return {x:left-pad,y:top-pad,w:right-left+pad*2,h:bottom-top+pad*2};
}
function fit(b){const aspect=(svg.clientWidth||1)/(svg.clientHeight||1),w=Math.max(b.w,b.h*aspect),h=w/aspect;return{x:b.x+(b.w-w)/2,y:b.y+(b.h-h)/2,w,h}}
function pick(r,focus){if(selectedTrain)return;if(mode==='trains'){mode='routes';$('search').value=''}chosen=r;if(focus){box=fit(bounds(shapes.get(r).extent,18));}sync()}
function scale(){return box.w/(svg.clientWidth||1)}
const major='北京 上海 广州 深圳 武汉 郑州 长沙 成都 重庆 西安 兰州 乌鲁木齐 哈尔滨 沈阳 长春 杭州 南京 昆明 贵阳 南宁 合肥 福州 厦门 南昌 济南 天津 西宁 银川 太原 呼和浩特 海口'.split(' ');
function draw(){if(!box)return;svg.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '));
 for(const id of ['lines','nodes','labels'])group(id).replaceChildren();
 const k=scale(),ordered=visible.filter(r=>r!==chosen).concat(chosen?[chosen]:[]),names=new Map();
 for(const r of ordered){const active=!chosen||r===chosen,c=colors[key(r)];const style={d:shapes.get(r).d,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'};
 const shape=shapes.get(r);
 if(active)node('path',{...style,stroke:'var(--rail-edge)','stroke-width':5*k},group('lines'));
 node('path',{...style,stroke:c,'stroke-width':(r===chosen?3.8:2.6)*k,opacity:active?(shape.gis ? .62 : .85):.22},group('lines'));
 if(shape.measured)node('path',{...style,d:shape.measured,stroke:c,'stroke-width':(r===chosen?3.8:2.6)*k,opacity:active?1:.22},group('lines'));
 const hit=node('path',{...style,stroke:'transparent','stroke-width':11*k,'pointer-events':'stroke',cursor:'pointer'},group('lines'));hit.dataset.route=routes.indexOf(r);
 for(const [i,n] of r.cities.entries()){const prior=names.get(n);names.set(n,{count:(prior?.count||0)+1,point:shape.anchors[i]||coord[n]})}
 }
 const weights=n=>(chosen?.cities.includes(n)?200:0)+(major.includes(n)?100:0)+names.get(n).count;
 const occupied=[];for(const n of [...names.keys()].sort((a,b)=>weights(b)-weights(a))){
 const [x,y]=chosen?.cities.includes(n)?shapes.get(chosen).anchors[chosen.cities.indexOf(n)]:names.get(n).point;if(x<box.x||y<box.y||x>box.x+box.w||y>box.y+box.h)continue;
 const important=major.includes(n)||names.get(n).count>1,active=!chosen||chosen.cities.includes(n);
 node('circle',{cx:x,cy:y,r:k*(important?3.4:1.9),fill:active?'var(--station)':'#85919b',stroke:'var(--station-edge)','stroke-width':1.2*k,'pointer-events':'none'},group('nodes'));
 if(!active||(!important&&!chosen&&k>0.65))continue;
 const fs=important?13:11,w=(n.length*fs+4)*k,h=(fs+4)*k;
 for(const [dx,dy] of [[5,-5],[5,14],[-w/k-5,-5],[-w/k-5,14]]){const l=x+dx*k,b=y+dy*k,t=b-h,rt=l+w;
 if(occupied.some(a=>a[0]<rt&&a[2]>l&&a[1]<b&&a[3]>t))continue;
 occupied.push([l,t,rt,b]);const label=node('text',{x:l,y:b,class:'lab','font-size':fs*k,style:'stroke-width:'+2.6*k},group('labels'));label.textContent=n;break}
 }
 if($('badges').getAttribute('aria-pressed')==='true'){
  for(const r of chosen?[chosen]:visible){
   const number=selectedTrain?.number||services.get(r.name)?.[0]?.number;if(!number)continue;
   const pts=shapes.get(r).points,w=(number.length*6.5+8)*k,h=15*k;
   for(const fraction of [.5,.3,.7,.15,.85]){
    const [x,y]=pts[Math.floor((pts.length-1)*fraction)],l=x-w/2,t=y+5*k;
    if(l<box.x||l+w>box.x+box.w||t<box.y||t+h>box.y+box.h||occupied.some(a=>a[0]<l+w&&a[2]>l&&a[1]<t+h&&a[3]>t))continue;
    const g=node('g',{'pointer-events':'none'},group('labels'));
    node('rect',{x:l,y:t,width:w,height:h,rx:3*k,fill:'var(--badge)',stroke:colors[key(r)],'stroke-width':.8*k},g);
    node('text',{x,y:t+11*k,'text-anchor':'middle',fill:'var(--badge-text)','font-family':'monospace','font-size':10*k},g).textContent=number;
    occupied.push([l,t,l+w,t+h]);break;
   }
  }
 }
 if(selectedTrain&&(tripPoints.length||tripGeometry.length)){
  const g=group('labels');
  const servicePath=tripGeometry.length?tripGeometry:tripPoints;
  node('path',{d:dPath(servicePath),fill:'none',stroke:'var(--service)','stroke-width':3*k,'stroke-linejoin':'round','pointer-events':'none'},g);
  for(let i=0;i<tripPoints.length;i++){
   const [x,y]=tripPoints[i];
   node('circle',{cx:x,cy:y,r:3*k,fill:'var(--station)',stroke:'var(--service)','stroke-width':1.2*k},g);
   if(i===0||i===tripPoints.length-1||k<.22)node('text',{x:x+5*k,y:y-5*k,class:'lab','font-size':12*k,style:'stroke-width:'+2*k},g).textContent=tripNames[i];
  }
  if($('badges').getAttribute('aria-pressed')==='true'){
   const [x,y]=servicePath[Math.floor(servicePath.length/2)];node('text',{x:x+6*k,y:y+15*k,class:'lab','font-size':13*k,style:'stroke-width:'+3*k},g).textContent=selectedTrain.number;
  }
 }

}
$('badges').onclick=e=>{const b=e.currentTarget;b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));draw()};
function resize(){
 const wasHome=!home||!box||['x','y','w','h'].every(k=>Math.abs(box[k]-home[k])<1e-5);
 const previousHome=home;
 home=fit(bounds([...new Set(routes.flatMap(r=>r.cities))].map(n=>coord[n]),28));
 if(wasHome){box={...home}}
 else{
  const ratio=box.w/previousHome.w,w=home.w*ratio,h=home.h*ratio;
  box={x:box.x+(box.w-w)/2,y:box.y+(box.h-h)/2,w,h};
 }
 draw();
}
function zoom(f,ax=.5,ay=.5){const w=Math.max(home.w/64,Math.min(home.w*2,box.w*f)),h=w*box.h/box.w;box={x:box.x+(box.w-w)*ax,y:box.y+(box.h-h)*ay,w,h};draw()}
$('plus').onclick=()=>zoom(.72);$('minus').onclick=()=>zoom(1/.72);$('reset').onclick=()=>{box={...home};clearPick();if(mode==='trains'){mode='routes';$('search').value=''}sync()};
svg.addEventListener('wheel',e=>{e.preventDefault();const b=svg.getBoundingClientRect();zoom(Math.exp(Math.max(-300,Math.min(300,e.deltaY))*.002),(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height)},{passive:false});
const fingers=new Map();
let gesture=null,moved=false,pendingFrame=0,tapRoute;
function sample(){
 const [a,b]=[...fingers.values()];
 return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}:{...a,span:0};
}
function begin(){gesture=fingers.size?{start:sample(),view:{...box},rect:svg.getBoundingClientRect()}:null}
svg.onpointerdown=e=>{
 if(e.button!==0||fingers.size>=2)return;
 if(!fingers.size){moved=false;tapRoute=e.target.closest('[data-route]')?.dataset.route}
 else{moved=true;tapRoute=null}
 fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});svg.setPointerCapture(e.pointerId);begin();
};
svg.onpointermove=e=>{
 if(!fingers.has(e.pointerId))return;
 fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 const p=sample(),{start,view,rect}=gesture;
 if(!moved&&Math.hypot(p.x-start.x,p.y-start.y)<4)return;
 moved=true;
 const w=start.span?Math.max(home.w/64,Math.min(home.w*2,view.w*start.span/p.span)):view.w,h=w*view.h/view.w;
 box={x:view.x+((start.x-rect.left)*view.w-(p.x-rect.left)*w)/rect.width,
      y:view.y+((start.y-rect.top)*view.h-(p.y-rect.top)*h)/rect.height,w,h};
 if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{pendingFrame=0;svg.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '))});
};
function end(e){
 if(!fingers.delete(e.pointerId))return;
 if(e.type!=='pointerup')moved=true;
 if(pendingFrame){cancelAnimationFrame(pendingFrame);pendingFrame=0}
 begin();
 if(!fingers.size&&!moved&&tapRoute!=null)pick(routes[Number(tapRoute)],false);
 else draw();
}
svg.onpointerup=svg.onpointercancel=svg.onlostpointercapture=end;
new ResizeObserver(resize).observe(svg);resize();sync();
