'use strict';
const network=window.NETWORK;
const cities={...window.RAIL.cities,...network.extraCities};
const routes=[...window.RAIL.routes,...network.extraRoutes];
const key=r=>r.speed||0;
const codes=r=>window.RAILCODES[r.name]||[];
const normalize=value=>String(value??'').normalize('NFKC').trim().toUpperCase().replace(/\s+/g,'');
const dictionary=new Map();
for(const series of Object.values(window.RAILCODES))for(const entry of series)if(entry)dictionary.set(String(entry.code),entry);
const services=new Map(routes.map(r=>[r.name,[]]));
for(const s of window.SERVICES)for(const n of s.routeNames)services.get(n)?.push(s);
const git=network.meta.geometrySource;
const colors={0:"#aab7c2",350:'#ffc05e',300:'#ff827d',250:'#5cd9c0',200:'#9ba7ff'};
const speeds=[...new Set(routes.map(key))].sort((a,b)=>b-a);
const enabled=new Set(speeds), $=id=>document.getElementById(id), svg=$('chart');
const project=([lon,lat])=>[(lon-80)*15,(55-lat)*18];
const coord=Object.fromEntries(Object.entries(cities).map(([n,ll])=>[n,project(ll)]));
const shapes=new Map(routes.map(route=>{
 const geo=network.geometry[route.name];
 const paths=geo?.length?geo.map(path=>path.map(project)):[route.cities.map(n=>coord[n])];
 const d=paths.map(path=>'M'+path.map(p=>p.map(v=>+v.toFixed(3)).join(',')).join('L')).join('');
 const points=paths.flat(),stops=route.cities.map(n=>coord[n]);
 const guide=geo?.length && stops.some(([x,y])=>!points.some(([a,b])=>(a-x)**2+(b-y)**2<45))
   ? 'M'+stops.map(p=>p.join(',')).join('L') : '';
 return [route,{points,d,guide,extent:[...points,...stops],gis:!!geo?.length}];
}));
$('coverage').textContent='线路数据截至 '+network.meta.asOf+'，收录 '+routes.length+' 条运营线路或区段，其中 '+routes.filter(r=>shapes.get(r).gis).length+' 条含 GIS 轨迹，'+routes.filter(r=>codes(r).length).length+' 条已匹配社区整理的工务线路编号。';
$('gitsrc').href=git;$('codesrc').href=window.CODEMETA.source;$('stdsrc').href=window.CODEMETA.standard;
const groups=['land','grid','lines','nodes','labels'];
function node(tag,attributes,root=svg){
 const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attributes))el.setAttribute(k,v);
 root.append(el); return el;
}
for(const id of groups)node('g',{id:'g-'+id});
const group=id=>$('g-'+id);
node('path',{d:LAND,fill:'#213442',stroke:'#425766','stroke-width':0.65},group('land'));
node('path',{d:PROV,fill:'none',stroke:'#425764','stroke-width':0.6,opacity:.9},group('land'));
for(let x=-300;x<1400;x+=75)node('path',{d:'M'+x+' -500v1800',stroke:'#c7dfea',opacity:.05},group('grid'));
for(let y=-450;y<1200;y+=90)node('path',{d:'M-400 '+y+'h2000',stroke:'#c7dfea',opacity:.05},group('grid'));
let chosen=null,visible=[],box,home;
const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function sync(){
 const term=normalize($('search').value);
 const matchService=s=>normalize(s.number)===term||normalize(s.number).split('/').includes(term);
 visible=routes.filter(r=>enabled.has(key(r))&&(!term||
  [r.name,...r.cities,...(r.aliases||[])].some(n=>normalize(n).includes(term))||
  codes(r).some(x=>normalize(x.code)===term||normalize(x.name).includes(term))||
  services.get(r.name).some(matchService)));
 if(!visible.includes(chosen))chosen=null;
 $('filters').innerHTML=speeds.map(s=>'<button class="filter '+(enabled.has(s)?'on':'')+'" style="--c:'+colors[s]+'" data-speed="'+s+'" aria-pressed="'+enabled.has(s)+'"><span class="check">'+(enabled.has(s)?'✓':'')+'</span><span class="rail"></span><b>'+(s||'待核实')+'</b><small>'+(s?'km/h':'')+'</small><span class="n">'+routes.filter(r=>key(r)===s).length+' 条</span></button>').join('');
 $('count').textContent=visible.length+' / '+routes.length+' 条';
 $('list').innerHTML=visible.map(r=>{
 const names=[...new Set(codes(r).map(x=>x.code))],train=services.get(r.name).find(matchService);
 const sub=[...names,train?.number,r.cities.length?r.cities[0]+' — '+r.cities.at(-1):'GIS 线路'].filter(Boolean);
 return '<button class="row" aria-pressed="'+(r===chosen)+'" data-route="'+routes.indexOf(r)+'" style="--c:'+colors[key(r)]+'"><i></i><span><strong>'+esc(r.name)+'</strong><small>'+sub.map(esc).join(' · ')+'</small></span><em>'+(r.speed||'待核实')+'</em></button>'
 }).join('')||'<p class="empty">没有匹配记录。可调整时速筛选，或输入完整线路编号。</p>';
 if(!visible.length && dictionary.has(term)){
  const entry=dictionary.get(term);
  const mapped=routes.some(r=>codes(r).some(x=>x.code===entry.code));
  $('list').innerHTML='<p class="empty"><b>'+esc(entry.code)+' · '+esc(entry.name)+'</b><br>'+(mapped?'当前速度筛选已隐藏关联线路，可点“全选”显示。':'本图暂未收录此编号对应的可定位区段。')+' <a target="_blank" rel="noopener" href="'+esc(entry.source)+'">编号来源</a></p>';
 }
 const d=$('detail');d.hidden=!chosen;
 if(chosen){
 const r=chosen,ids=codes(r),trains=services.get(r.name),matches=trains.filter(matchService);
 const sample=[...new Set([...matches,...trains.slice(0,5)])];
 const link=(url,label)=>'<a class="link" target="_blank" rel="noopener" href="'+esc(url)+'">'+esc(label)+'</a>';
 d.style.setProperty('--c',colors[key(r)]);
 d.innerHTML='<button id="close" aria-label="关闭详情">×</button><strong>'+esc(r.name)+'</strong> <small style="color:var(--c)">'+(r.speed?r.speed+' km/h':'运营时速待核实')+'</small>'+
 (r.cities.length?'<p>'+r.cities.map(esc).join(' · ')+'</p>':'')+
 '<p>线路编号（社区整理）　'+(ids.length?ids.map(x=>link(x.source,x.code+' '+x.name)).join(' · '):'尚未核实')+'</p>'+
 (sample.length?'<details '+(matches.length?'open':'')+'><summary>车次示例（收录 '+trains.length+' 个）</summary>'+sample.map(t=>link(t.source,t.number+' '+t.description)).join('<br>')+'</details>':'')+
 '<p class="metadata">'+(r.source?link(r.source,r.speed?'速度资料':'线路资料')+' · ':'')+(shapes.get(r).gis?link(git,'GIS 轨迹（可能分段）'):'城市连线示意')+'</p>';
 $('close').onclick=()=>{chosen=null;sync()}
 }
 draw();
}
function changeFilter(e){const b=e.target.closest('[data-speed]');if(!b)return;const s=Number(b.dataset.speed);enabled.has(s)?enabled.delete(s):enabled.add(s);sync();$('filters').querySelector('[data-speed="'+s+'"]').focus({preventScroll:true})}
$('filters').onclick=changeFilter;$('all').onclick=()=>{speeds.forEach(s=>enabled.add(s));sync()};$('search').oninput=sync;
$('list').onclick=e=>{const b=e.target.closest('[data-route]');if(b)pick(routes[Number(b.dataset.route)],true)};
function bounds(points,pad=45){
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 for(const [x,y] of points){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)}
 return {x:left-pad,y:top-pad,w:right-left+pad*2,h:bottom-top+pad*2};
}
function fit(b){const aspect=(svg.clientWidth||1)/(svg.clientHeight||1),w=Math.max(b.w,b.h*aspect),h=w/aspect;return{x:b.x+(b.w-w)/2,y:b.y+(b.h-h)/2,w,h}}
function pick(r,focus){chosen=r;if(focus){box=fit(bounds(shapes.get(r).extent,18));}sync()}
function scale(){return box.w/(svg.clientWidth||1)}
const major='北京 上海 广州 深圳 武汉 郑州 长沙 成都 重庆 西安 兰州 乌鲁木齐 哈尔滨 沈阳 长春 杭州 南京 昆明 贵阳 南宁 合肥 福州 厦门 南昌 济南 天津 西宁 银川 太原 呼和浩特 海口'.split(' ');
function draw(){if(!box)return;svg.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '));
 for(const id of ['lines','nodes','labels'])group(id).replaceChildren();
 const k=scale(),ordered=visible.filter(r=>r!==chosen).concat(chosen?[chosen]:[]),names=new Map();
 for(const r of ordered){const active=!chosen||r===chosen,c=colors[key(r)];const style={d:shapes.get(r).d,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'};
 const shape=shapes.get(r);
 if(shape.guide){
  const guide=node('path',{...style,d:shape.guide,stroke:c,'stroke-width':1.4*k,'stroke-dasharray':(3*k)+' '+(4*k),opacity:active ? .58 : .16},group('lines'));
  guide.dataset.route=routes.indexOf(r);
 }
 if(!shape.gis)style['stroke-dasharray']=(4*k)+' '+(2*k);
 if(active)node('path',{...style,stroke:'#11212b','stroke-width':5.5*k,opacity:.85},group('lines'));
 node('path',{...style,stroke:c,'stroke-width':(r===chosen?4:2.6)*k,opacity:active?1:.23},group('lines'));
 const hit=node('path',{...style,stroke:'transparent','stroke-width':11*k,'pointer-events':'stroke',cursor:'pointer'},group('lines'));hit.dataset.route=routes.indexOf(r);
 for(const n of r.cities)names.set(n,(names.get(n)||0)+1);
 }
 const weights=n=>(chosen?.cities.includes(n)?200:0)+(major.includes(n)?100:0)+names.get(n);
 const occupied=[];for(const n of [...names.keys()].sort((a,b)=>weights(b)-weights(a))){
 const [x,y]=coord[n];if(x<box.x||y<box.y||x>box.x+box.w||y>box.y+box.h)continue;
 const important=major.includes(n)||names.get(n)>1,active=!chosen||chosen.cities.includes(n);
 node('circle',{cx:x,cy:y,r:k*(important?3.4:1.9),fill:active?'#e5e9dc':'#85919b',stroke:'#19303c','stroke-width':1.2*k,'pointer-events':'none'},group('nodes'));
 if(!active||(!important&&!chosen&&k>0.65))continue;
 const fs=important?13:11,w=(n.length*fs+4)*k,h=(fs+4)*k;
 for(const [dx,dy] of [[5,-5],[5,14],[-w/k-5,-5],[-w/k-5,14]]){const l=x+dx*k,b=y+dy*k,t=b-h,rt=l+w;
 if(occupied.some(a=>a[0]<rt&&a[2]>l&&a[1]<b&&a[3]>t))continue;
 occupied.push([l,t,rt,b]);const label=node('text',{x:l,y:b,class:'lab','font-size':fs*k,style:'stroke-width:'+2.6*k},group('labels'));label.textContent=n;break}
 }
 if($('badges').getAttribute('aria-pressed')==='true'){
  for(const r of chosen?[chosen]:visible){
   const ids=[...new Set(codes(r).map(x=>x.code))];if(ids.length!==1)continue;
   const pts=shapes.get(r).points,w=36*k,h=15*k;
   for(const fraction of [.5,.3,.7,.15,.85]){
    const [x,y]=pts[Math.floor((pts.length-1)*fraction)],l=x-w/2,t=y+5*k;
    if(l<box.x||l+w>box.x+box.w||t<box.y||t+h>box.y+box.h||occupied.some(a=>a[0]<l+w&&a[2]>l&&a[1]<t+h&&a[3]>t))continue;
    const g=node('g',{'pointer-events':'none'},group('labels'));
    node('rect',{x:l,y:t,width:w,height:h,rx:3*k,fill:'#172731',stroke:colors[key(r)],'stroke-width':.8*k},g);
    node('text',{x,y:t+11*k,'text-anchor':'middle',fill:'#f4f5eb','font-family':'monospace','font-size':10*k},g).textContent=ids[0];
    occupied.push([l,t,l+w,t+h]);break;
   }
  }
 }
}
$('badges').onclick=e=>{const b=e.currentTarget;b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));draw()};
function resize(){home=fit(bounds([...new Set(routes.flatMap(r=>r.cities))].map(n=>coord[n]),28));box={...home};draw()}
function zoom(f,ax=.5,ay=.5){const w=Math.max(home.w/64,Math.min(home.w*2,box.w*f)),h=w*box.h/box.w;box={x:box.x+(box.w-w)*ax,y:box.y+(box.h-h)*ay,w,h};draw()}
$('plus').onclick=()=>zoom(.72);$('minus').onclick=()=>zoom(1/.72);$('reset').onclick=()=>{box={...home};chosen=null;sync()};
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
