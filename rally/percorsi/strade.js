// Strade vere da OpenStreetMap e quote: stesse regole del gioco (scripts/osm_area.gd).
(function(){
const SRV=['https://overpass-api.de/api/interpreter','https://overpass.openstreetmap.fr/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const TIPI='trunk|primary|secondary|tertiary|unclassified|residential|track|road|living_street|service|trunk_link|primary_link|secondary_link|tertiary_link';
const GREZZO=new Set(['gravel','unpaved','dirt','ground','compacted','fine_gravel','grass','earth','mud','sand','pebblestone']);
const nodi=new Map(),vic=new Map(),prese=new Set(),vie=[];let zone=[];
const rad=Math.PI/180;
function dist(a,b){const x=(a[0]-b[0])*rad*Math.cos((a[1]+b[1])/2*rad),y=(a[1]-b[1])*rad;return Math.hypot(x,y)*6371000}
async function overpass(q){
  let ult='';
  for(const s of SRV){
    const c=new AbortController(),t=setTimeout(()=>c.abort(),28000);
    try{const r=await fetch(s,{method:'POST',body:new URLSearchParams({data:q}),signal:c.signal});
      if(!r.ok){ult=r.status;continue}
      const d=await r.json();if(d.elements&&!d.remark)return d;ult='risposta incompleta'}
    catch(e){ult=e.name}finally{clearTimeout(t)}
  }
  throw new Error('I server delle strade non rispondono ('+ult+'). Riprova tra un minuto.');
}
const dentro=(z,b)=>z[0]<=b[0]&&z[1]<=b[1]&&z[2]>=b[2]&&z[3]>=b[3];
// riquadro [sud, ovest, nord, est]
async function carica(b){
  if(zone.some(z=>dentro(z,b)))return;
  const d=await overpass(`[out:json][timeout:25];way["highway"~"^(${TIPI})$"]["access"!~"private|no"](${b.map(v=>v.toFixed(5)).join(',')});out geom;`);
  for(const e of d.elements){
    if(prese.has(e.id)||!e.geometry)continue;prese.add(e.id);
    const t=e.tags,g=t.highway==='track'||GREZZO.has(t.surface),lat=s=>!/[^\u0000-\u036f\u1e00-\u1eff\u2000-\u2bff]/.test(s),nm=[t['name:it'],t.name,t['name:en'],t.int_name,t['name:ja-Latn'],t['name:zh-Latn-pinyin'],t['name:ko-Latn']].find(s=>s&&lat(s))||t.ref||t.name||'';
    vie.push([e.nodes,g]);
    e.nodes.forEach((n,i)=>nodi.set(n,[e.geometry[i].lon,e.geometry[i].lat]));
    for(let i=1;i<e.nodes.length;i++){const a=e.nodes[i-1],c=e.nodes[i],m=dist(nodi.get(a),nodi.get(c));
      (vic.get(a)??vic.set(a,[]).get(a)).push([c,m,g,nm]);(vic.get(c)??vic.set(c,[]).get(c)).push([a,m,g,nm])}
  }
  zone.push(b);
}
const attorno=(p,m)=>{const y=m/111320,x=y/Math.cos(p[1]*rad);return[p[1]-y,p[0]-x,p[1]+y,p[0]+x]};
function vicino(p,max=180){let id=null,md=max;for(const[k,q]of nodi){if(Math.abs(q[1]-p[1])>.004||!incrocio(k))continue;const d=dist(p,q);if(d<md){md=d;id=k}}return id}
// Percorso più corto. Ripassare da una strada già fatta costa di più: così una tappa intermedia non torna indietro se può evitarlo.
function via(a,b,fatte){
  const D=new Map([[a,0]]),P=new Map(),fatto=new Set(),h=[[0,a]];
  const push=x=>{h.push(x);let i=h.length-1;while(i&&h[(i-1)>>1][0]>h[i][0]){[h[i],h[(i-1)>>1]]=[h[(i-1)>>1],h[i]];i=(i-1)>>1}};
  const pop=()=>{const r=h[0],u=h.pop();if(h.length){h[0]=u;let i=0;for(;;){let c=2*i+1;if(c>=h.length)break;if(c+1<h.length&&h[c+1][0]<h[c][0])c++;if(h[i][0]<=h[c][0])break;[h[i],h[c]]=[h[c],h[i]];i=c}}return r};
  while(h.length){const[d,u]=pop();if(fatto.has(u))continue;fatto.add(u);if(u===b)break;
    for(const[v,m]of vic.get(u)||[]){const n=d+m*(fatte.has(u<v?u+'-'+v:v+'-'+u)?6:1);if(n<(D.get(v)??1/0)){D.set(v,n);P.set(v,u);push([n,v])}}}
  if(!fatto.has(b))return null;
  const o=[b];while(o[0]!==a)o.unshift(P.get(o[0]));return o;
}
// Come nell'app: un incrocio è dove si può scegliere (o dove la strada finisce)
const vicini=a=>[...new Set((vic.get(a)||[]).map(x=>x[0]))];
const incrocio=a=>vicini(a).length!==2;
// Le strade che partono da a, ognuna fino al prossimo incrocio; evita = nodi del percorso già fatto
function rami(a,da,evita){
  const o=[];
  for(const n of vicini(a)){
    if(n===da)continue;const p=[a,n],c=new Set(p);let u=a,x=n;
    while(!evita.has(x)){const v=vicini(x);if(v.length!==2)break;const y=v[0]===u?v[1]:v[0];if(c.has(y))break;p.push(y);c.add(y);u=x;x=y}
    o.push(p);
  }
  return o;
}
const tratto=(a,b)=>a<b?a+'-'+b:b+'-'+a;
function breve(a,b,ids){const f=new Set();for(let i=1;i<ids.length;i++)f.add(tratto(ids[i-1],ids[i]));return via(a,b,f)}
function misura(ids){
  const route=ids.map(i=>nodi.get(i).map(v=>+v.toFixed(6))),rough=[],nomi={};let m=0,sterr=0;
  for(let i=1;i<ids.length;i++){const e=vic.get(ids[i-1]).find(x=>x[0]===ids[i]);rough.push(e[2]);m+=e[1];if(e[2])sterr+=e[1];if(e[3])nomi[e[3]]=(nomi[e[3]]||0)+e[1]}
  return{ids,route,rough,length:Math.round(m),sterrato:m?sterr/m:0,nome:Object.entries(nomi).sort((a,b)=>b[1]-a[1])[0]?.[0]||''};
}
// Rete e incroci da disegnare sulla mappa
const linea=(c,p={})=>({type:'Feature',properties:p,geometry:{type:'LineString',coordinates:c}});
const rete=()=>({type:'FeatureCollection',features:vie.map(([n,g])=>linea(n.map(i=>nodi.get(i)),{g}))});
const incroci=()=>({type:'FeatureCollection',features:[...vic.keys()].filter(incrocio).map(i=>({type:'Feature',properties:{id:i},geometry:{type:'Point',coordinates:nodi.get(i)}}))});
// Punti ogni 10 m, per curve e quote
function campiona(r,passo){const o=[r[0]];let av=0;for(let i=1;i<r.length;i++){const d=dist(r[i-1],r[i]);let s=passo-av;while(s<=d){const k=s/d;o.push([r[i-1][0]+(r[i][0]-r[i-1][0])*k,r[i-1][1]+(r[i][1]-r[i-1][1])*k]);s+=passo}av=d-(s-passo)}return o}
function curve(r){
  const p=campiona(r,10),dir=[];for(let i=1;i<p.length;i++)dir.push(Math.atan2((p[i][1]-p[i-1][1]),(p[i][0]-p[i-1][0])*Math.cos(p[i][1]*rad)));
  let n=0,t=0,ac=0,dr=0,fermo=0;
  const chiudi=()=>{const g=Math.abs(ac)/rad;if(g>=130)t++;if(g>=25)n++;ac=0;fermo=0};
  for(let i=1;i<dir.length;i++){let d=dir[i]-dir[i-1];d=Math.atan2(Math.sin(d),Math.cos(d));
    if(Math.abs(d)<.035){if(++fermo>3){chiudi();dr=0}continue}
    if(dr&&Math.sign(d)!==dr)chiudi();dr=Math.sign(d);ac+=d;fermo=0}
  chiudi();return{curve:n,tornanti:t};
}
const quad=new Map();
async function quota(tx,ty){
  const k=tx+'/'+ty;if(!quad.has(k))quad.set(k,new Promise((ok,no)=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);ok(x.getImageData(0,0,256,256).data)};i.onerror=no;i.src=`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/${k}.png`}));
  return quad.get(k);
}
async function profilo(r){
  const m=r.length>1?r.reduce((s,p,i)=>i?s+dist(r[i-1],p):0,0):0,p=campiona(r,Math.max(25,m/260)),h=[];
  for(const q of p){const n=8192*256,x=(q[0]+180)/360*n,y=(1-Math.asinh(Math.tan(q[1]*rad))/Math.PI)/2*n;
    const d=await quota(x>>8,y>>8),i=((y&255)*256+(x&255))*4;h.push(d[i]*256+d[i+1]+d[i+2]/256-32768)}
  const s=h.map((_,i)=>{const w=h.slice(Math.max(0,i-3),i+4);return w.reduce((a,b)=>a+b)/w.length});
  let su=0,giu=0,rif=s[0];for(const v of s){if(v-rif>3){su+=v-rif;rif=v}else if(rif-v>3){giu+=rif-v;rif=v}}
  return{h:s,su:Math.round(su),giu:Math.round(giu)};
}
window.Strade={dist,campiona,carica,attorno,vicino,rami,breve,misura,rete,incroci,incrocio,curve,profilo,pos:i=>nodi.get(i),caricata:b=>zone.some(z=>dentro(z,b))};
})();
