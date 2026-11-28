'use strict';
const {cities,routes}=window.RAIL;
const colors={350:'#ffc05e',300:'#ff827d',250:'#5cd9c0',200:'#9ba7ff'};
const speeds=[...new Set(routes.map(r=>r.speed))].sort((a,b)=>b-a);
const enabled=new Set(speeds), $=id=>document.getElementById(id), svg=$('chart');
const project=([lon,lat])=>[(lon-80)*15,(55-lat)*18];
const coord=Object.fromEntries(Object.entries(cities).map(([n,ll])=>[n,project(ll)]));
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
 const term=$('search').value.trim();
 visible=routes.filter(r=>enabled.has(r.speed)&&(!term||[r.name,...r.cities].some(n=>n.includes(term))));
 if(!visible.includes(chosen))chosen=null;
 $('filters').innerHTML=speeds.map(s=>'<button class="filter '+(enabled.has(s)?'on':'')+'" style="--c:'+colors[s]+'" data-speed="'+s+'" aria-pressed="'+enabled.has(s)+'"><span class="check">'+(enabled.has(s)?'✓':'')+'</span><span class="rail"></span><b>'+s+'</b><small>km/h</small><span class="n">'+routes.filter(r=>r.speed===s).length+' 条</span></button>').join('');
 $('count').textContent=visible.length+' / '+routes.length+' 条';
 $('list').innerHTML=visible.map(r=>'<button class="row" aria-pressed="'+(r===chosen)+'" data-route="'+routes.indexOf(r)+'" style="--c:'+colors[r.speed]+'"><i></i><span><strong>'+esc(r.name)+'</strong><small>'+esc(r.cities[0])+' — '+esc(r.cities.at(-1))+'</small></span><em>'+r.speed+'</em></button>').join('')||'<p class="empty">没有匹配线路，请调整时速或搜索词。</p>';
 const d=$('detail');d.hidden=!chosen;
 if(chosen){d.style.setProperty('--c',colors[chosen.speed]);d.innerHTML='<button id="close" aria-label="关闭详情">×</button><strong>'+esc(chosen.name)+'</strong> <small style="color:var(--c)">'+chosen.speed+' km/h</small><p>'+chosen.cities.map(esc).join(' · ')+'</p><a class="link" target="_blank" rel="noopener" href="'+esc(chosen.source)+'">查看速度资料 ↗</a>';$('close').onclick=()=>{chosen=null;sync()}}
 draw();
}
function changeFilter(e){const b=e.target.closest('[data-speed]');if(!b)return;const s=Number(b.dataset.speed);enabled.has(s)?enabled.delete(s):enabled.add(s);sync();$('filters').querySelector('[data-speed="'+s+'"]').focus({preventScroll:true})}
$('filters').onclick=changeFilter;$('all').onclick=()=>{speeds.forEach(s=>enabled.add(s));sync()};$('search').oninput=sync;
$('list').onclick=e=>{const b=e.target.closest('[data-route]');if(b)pick(routes[Number(b.dataset.route)],true)};
function bounds(points,pad=45){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),left=Math.min(...xs),top=Math.min(...ys),w=Math.max(...xs)-left,h=Math.max(...ys)-top;return {x:left-pad,y:top-pad,w:w+pad*2,h:h+pad*2}}
function fit(b){const aspect=(svg.clientWidth||1)/(svg.clientHeight||1),w=Math.max(b.w,b.h*aspect),h=w/aspect;return{x:b.x+(b.w-w)/2,y:b.y+(b.h-h)/2,w,h}}
function pick(r,focus){chosen=r;if(focus){box=fit(bounds(r.cities.map(n=>coord[n]),42));}sync()}
function scale(){return box.w/(svg.clientWidth||1)}
const major='北京 上海 广州 深圳 武汉 郑州 长沙 成都 重庆 西安 兰州 乌鲁木齐 哈尔滨 沈阳 长春 杭州 南京 昆明 贵阳 南宁 合肥 福州 厦门 南昌 济南 天津 西宁 银川 太原 呼和浩特 海口'.split(' ');
function draw(){if(!box)return;svg.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '));
 for(const id of ['lines','nodes','labels'])group(id).replaceChildren();
 const k=scale(),ordered=visible.filter(r=>r!==chosen).concat(chosen?[chosen]:[]),names=new Map();
 for(const r of ordered){const active=!chosen||r===chosen,pts=r.cities.map(n=>coord[n].join(',')).join(' '),c=colors[r.speed];const style={points:pts,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'};
 if(active)node('polyline',{...style,stroke:'#11212b','stroke-width':5.5*k,opacity:.85},group('lines'));
 node('polyline',{...style,stroke:c,'stroke-width':(r===chosen?4:2.6)*k,opacity:active?1:.23},group('lines'));
 const hit=node('polyline',{...style,stroke:'transparent','stroke-width':11*k,'pointer-events':'stroke',cursor:'pointer'},group('lines'));hit.onclick=()=>{if(!moved)pick(r,false)};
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
 }}
function resize(){home=fit(bounds([...new Set(routes.flatMap(r=>r.cities))].map(n=>coord[n]),28));box={...home};draw()}
function zoom(f,ax=.5,ay=.5){const w=Math.max(home.w/18,Math.min(home.w*2,box.w*f)),h=w*box.h/box.w;box={x:box.x+(box.w-w)*ax,y:box.y+(box.h-h)*ay,w,h};draw()}
$('plus').onclick=()=>zoom(.72);$('minus').onclick=()=>zoom(1/.72);$('reset').onclick=()=>{box={...home};chosen=null;sync()};
svg.addEventListener('wheel',e=>{e.preventDefault();const b=svg.getBoundingClientRect();zoom(Math.exp(Math.max(-300,Math.min(300,e.deltaY))*.002),(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height)},{passive:false});
let drag=null,moved=false;
svg.onpointerdown=e=>{moved=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY,box:{...box}}};
svg.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!moved&&Math.hypot(dx,dy)<4)return;moved=true;svg.setPointerCapture(e.pointerId);box={...drag.box,x:drag.box.x-dx*scale(),y:drag.box.y-dy*scale()};draw()};
window.addEventListener('pointerup',()=>drag=null);svg.onpointercancel=()=>drag=null;
new ResizeObserver(resize).observe(svg);resize();sync();
