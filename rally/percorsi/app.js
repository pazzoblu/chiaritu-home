(function(){
const $=id=>document.getElementById(id),D=window.DATI,S=window.Server,R=window.Strade;
const el=(t,p={},...f)=>{const e=Object.assign(document.createElement(t),p);e.append(...f);return e};
const MIN=1200,MAX=8000;
const dice=(id,t,c='')=>{$(id).textContent=t;$(id).className='stato '+c};
const km=m=>(m/1000).toFixed(1).replace('.',',')+' km';
// ------------------------------------------------ mappa
const map=new maplibregl.Map({container:'mappa',style:'https://tiles.openfreemap.org/styles/liberty',center:[12.5,42.5],zoom:5,attributionControl:{compact:false}});
map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
map.addControl(new maplibregl.ScaleControl());
map.getCanvas().style.cursor='crosshair';
// Nomi coi nostri caratteri: in italiano se c'è, poi la forma latina
map.on('style.load',()=>{
  const campi=['name:it','name_it','name:latin','name:en','name_en','name'];
  const nome=['case',...campi.flatMap(k=>[['all',['has',k],['<',['to-string',['get',k]],'\u0370']],['get',k]]),''];
  for(const l of map.getStyle().layers){const t=l.layout?.['text-field'];if(t&&JSON.stringify(t).includes('name'))map.setLayoutProperty(l.id,'text-field',nome)}
});
const linea=c=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:c}}),vuota={type:'FeatureCollection',features:[]};
const VICINO=14;                                         // da questo ingrandimento compaiono strade e incroci, come nell'app
map.on('load',()=>{
  for(const k of['rete','rami','gara','incroci'])map.addSource(k,{type:'geojson',data:vuota});
  const L=(id,source,paint,extra={})=>map.addLayer({id,type:'line',source,layout:{'line-cap':'round','line-join':'round'},paint,...extra});
  const largo=(a,b)=>['interpolate',['linear'],['zoom'],14,a,18,b];
  L('rete-b','rete',{'line-color':'#1d2732','line-width':largo(4,11)},{minzoom:VICINO});
  L('rete','rete',{'line-color':['case',['get','g'],'#d9a25f','#ffffff'],'line-width':largo(2.2,7)},{minzoom:VICINO});
  L('gara-b','gara',{'line-color':'#241700','line-width':['interpolate',['linear'],['zoom'],15.5,11,18,24]});
  L('gara','gara',{'line-color':'#ffbe32','line-width':['interpolate',['linear'],['zoom'],15.5,7,18,17]});
  L('rami-b','rami',{'line-color':'#12300a','line-width':11});
  L('rami','rami',{'line-color':'#8bf04a','line-width':7});
  L('rami-tocco','rami',{'line-color':'#000','line-opacity':0,'line-width':30});
  map.addLayer({id:'incroci',type:'circle',source:'incroci',minzoom:VICINO,paint:{'circle-radius':['interpolate',['linear'],['zoom'],14,3,16,6,18,8],'circle-color':'#fff','circle-stroke-color':'#1d2732','circle-stroke-width':2}});
  for(const k of['rami-tocco','incroci']){map.on('mouseenter',k,()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave',k,()=>map.getCanvas().style.cursor='crosshair')}
  disegna();zona();
});
map.on('moveend',()=>{clearTimeout(attesa);attesa=setTimeout(zona,500)});
// ------------------------------------------------ strade della zona inquadrata
let attesa=0,carico=0,volo=null;
async function zona(){
  if(volo||!map.getSource('rete')||document.body.classList.contains('tornei'))return;
  if(map.getZoom()<VICINO){if(!punti.length&&!gara)dice('stato','Cerca un luogo o avvicinati fino a pochi km: strade e incroci compaiono da soli.');return}
  const b=map.getBounds(),q=[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()];
  if(R.caricata(q))return;
  const n=++carico,y=(q[2]-q[0])*.15,x=(q[3]-q[1])*.15;    // un po' di margine: spostandosi poco non si riscarica
  $('carico').hidden=false;
  try{await R.carica([q[0]-y,q[1]-x,q[2]+y,q[3]+x]);strade();if(!punti.length&&!gara)guida()}
  catch(e){if(n===carico&&!gara)dice('stato',e.message,'no')}
  if(n===carico)$('carico').hidden=true;
}
function strade(){map.getSource('rete').setData(R.rete());map.getSource('incroci').setData(R.incroci());if(punti.length)verdi()}
// ------------------------------------------------ percorso in costruzione: incroci toccati e, fra uno e l'altro, la strada fatta
let punti=[],gambe=[],via=[],pin=[],gara=null,giro=0,aperto=null,rami=[];
const chiuso=()=>via.length>3&&via[0]===via.at(-1);
function disegna(){map.getSource('gara')?.setData(linea(via.length>1?via.map(R.pos):gara?gara.route:[]));map.getSource('rami')?.setData({type:'FeatureCollection',features:rami.map((r,i)=>({...linea(r.map(R.pos)),properties:{i}}))})}
function verdi(){
  rami=[];const u=punti.at(-1);
  if(u!==undefined&&!chiuso()){
    const fatti=new Set(via);fatti.delete(u);const lungo=via.length>2&&R.misura(via).length>600;
    rami=R.rami(u,via.at(-2),fatti).filter(r=>!fatti.has(r[1])&&(!fatti.has(r.at(-1))||lungo&&r.at(-1)===via[0]));
  }
  disegna();
}
function guida(){
  const t=!punti.length?'Tocca un incrocio (pallino bianco) per la partenza.':punti.length<2?'Tocca la strada da prendere (in verde), oppure un incrocio più lontano.':'';
  if(t)dice('stato',t);
}
map.on('click',e=>{
  if(volo)return;
  if(map.getZoom()<VICINO){map.easeTo({center:e.lngLat,zoom:14.6});return}
  if(aperto){punti=[];gambe=[];via=[];gara=null;aperto=null}
  const p=e.point,lontano=id=>{const q=map.project(R.pos(id));return Math.hypot(q.x-p.x,q.y-p.y)};
  // vicino all'incrocio le strade verdi si toccano: lì non si sceglie
  const qui=punti.length?lontano(punti.at(-1)):99;
  const box=[[p.x-22,p.y-22],[p.x+22,p.y+22]],inc=map.queryRenderedFeatures(box,{layers:['incroci']}).map(f=>f.properties.id).sort((a,b)=>lontano(a)-lontano(b))[0];
  const verde=map.queryRenderedFeatures(p,{layers:['rami-tocco']})[0];
  if(inc!==undefined&&lontano(inc)<10&&inc!==punti.at(-1)){const r=verde&&rami[verde.properties.i];prendi(r&&r.at(-1)===inc?r:null,inc);return}
  if(verde&&qui>14){const r=rami[verde.properties.i];prendi(r,r.at(-1));return}
  if(inc===undefined){dice('stato','Tocca un pallino bianco (incrocio) o una strada verde. Ingrandisci se non si vedono.','no');return}
  if(inc===punti.at(-1))return;
  prendi(null,inc);
});
function prendi(strada,id){punti.push(id);if(punti.length>1)gambe.push(strada);calcola()}
$('annulla').onclick=()=>{punti.pop();gambe.length=Math.max(punti.length-1,0);calcola()};
function calcola(){
  atterra();giro++;via=[];let ko='';gambe.length=Math.max(punti.length-1,0);
  for(let i=1;i<punti.length;i++){
    const g=gambe[i-1]??=R.breve(punti[i-1],punti[i],via);
    if(!g){ko='Tra questi punti non trovo una strada: togli l\'ultimo, oppure sposta la mappa per caricare la zona in mezzo.';via=[];break}
    via=via.concat(via.length?g.slice(1):g);
  }
  segna();verdi();
  if(via.length<2){gara=null;$('scheda').hidden=true;ko?dice('stato',ko,'no'):guida();return}
  gara=R.misura(via);mostra(('PS '+(gara.nome||'DALLA MAPPA')).toUpperCase().slice(0,40));
}
function segna(){
  pin.forEach(p=>p.remove());pin=[];$('punti').replaceChildren();$('annulla').hidden=!punti.length;
  const anello=chiuso();
  punti.forEach((id,i)=>{
    const ult=i===punti.length-1&&i>0;
    if((i===0||ult)&&!(anello&&ult)){
      const e=el('div',{className:'pin'+(ult?' arrivo':'')},el('span',{textContent:i===0?'P':'A'})),w=el('div',{},e);w.style.pointerEvents='none';
      pin.push(new maplibregl.Marker({element:w,anchor:'bottom'}).setLngLat(R.pos(id)).addTo(map));
    }
  });
  if(punti.length)$('punti').append(el('li',{textContent:anello?'Anello chiuso':`${punti.length} ${punti.length===1?'punto':'punti'}`}));
}
async function mostra(nome){
  atterra();
  const g=gara,n=giro;disegna();$('scheda').hidden=false;$('nome').value=nome;
  const c=R.curve(g.route);g.c=c;
  $('n-km').textContent=km(g.length);$('n-tor').textContent=c.tornanti;$('n-cur').textContent=c.curve;$('n-ste').textContent=Math.round(g.sterrato*100)+'%';$('n-su').textContent=$('n-giu').textContent='…';
  const lungo=g.length>MAX,corto=g.length<MIN;
  const t=lungo?`È lungo ${km(g.length)}: il massimo è 8. Togli l'ultimo tratto.`:corto?`${km(g.length)}: troppo corto, servono almeno 1,2 km. Tocca la prossima strada verde o un incrocio più lontano.`:aperto?'Percorso salvato. Per farne uno nuovo tocca la mappa.':chiuso()?'Anello: si parte e si arriva allo stesso punto. I giri si scelgono nel gioco.':'Va bene così: salvalo, oppure continua con una strada verde.';
  $('salva').disabled=$('subito').disabled=lungo||corto;dice('stato',t,lungo?'no':corto?'':'ok');
  $('profilo').getContext('2d').clearRect(0,0,9999,999);
  try{const p=await R.profilo(g.route);if(n!==giro||g!==gara)return;$('n-su').textContent=p.su+' m';$('n-giu').textContent=p.giu+' m';traccia(p.h)}catch{$('n-su').textContent=$('n-giu').textContent='–'}
}
function traccia(h){
  const c=$('profilo'),q=devicePixelRatio||1,w=c.clientWidth,a=92;c.width=w*q;c.height=a*q;const x=c.getContext('2d');x.scale(q,q);
  const lo=Math.min(...h),hi=Math.max(...h,lo+20),X=i=>i/(h.length-1)*w,Y=v=>a-6-(v-lo)/(hi-lo)*(a-26);
  x.beginPath();x.moveTo(0,a);h.forEach((v,i)=>x.lineTo(X(i),Y(v)));x.lineTo(w,a);x.fillStyle='#ffbe3233';x.fill();
  x.beginPath();h.forEach((v,i)=>i?x.lineTo(X(i),Y(v)):x.moveTo(0,Y(v)));x.strokeStyle='#ffbe32';x.lineWidth=2;x.stroke();
  x.fillStyle='#a4adb9';x.font='13px "Segoe UI",sans-serif';x.fillText(`da ${Math.round(lo)} a ${Math.round(Math.max(...h))} m`,2,13);
}
$('inverti').onclick=()=>{
  if(punti.length){punti.reverse();gambe=gambe.reverse().map(g=>g&&[...g].reverse());calcola()}
  else if(gara){gara={...gara,route:[...gara.route].reverse(),rough:[...gara.rough].reverse()};aperto=null;giro++;mostra($('nome').value)}
};
$('pulisci').onclick=()=>{punti=[];gambe=[];gara=null;aperto=null;calcola()};
// ------------------------------------------------ anteprima: sorvolo 3D lungo il percorso
const RETE=['rete-b','rete','rami-b','rami','rami-tocco','incroci'];
const INUTILI=/^(poi|road_one_way|highway-shield|road_shield|airport|boundary|highway-name-(minor|path)|(water_name|waterway_line))/;      // in volo solo nomi di paesi, vie e acque
const lisci=(p,n)=>p.map((_,i)=>{let x=0,y=0,k=0;for(let j=Math.max(0,i-n);j<=Math.min(p.length-1,i+n);j++){x+=p[j][0];y+=p[j][1];k++}return[x/k,y/k]});
const verso=(a,b)=>Math.atan2((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1])*180/Math.PI;
const sopra=k=>{for(const g of['gara-b','gara'])map.moveLayer(g,k)};
function rilievo(){
  if(map.getSource('quote'))return;
  map.addSource('quote',{type:'raster-dem',encoding:'terrarium',tileSize:256,maxzoom:13,tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],attribution:'Quote: Mapzen, AWS Terrain Tiles'});
  // il primo strato di scritte: le ombre del rilievo stanno sotto strade e nomi
  const sotto=map.getStyle().layers.find(l=>/^(road|tunnel|bridge|building)/.test(l.id))?.id;
  map.addLayer({id:'ombre',type:'hillshade',source:'quote',layout:{visibility:'none'},paint:{'hillshade-exaggeration':.45,'hillshade-shadow-color':'#3b3a33'}},sotto);
}
let zVolo=17.3;                                         // quanto sta vicina la camera: rotella, + e - la cambiano anche in volo
$('anteprima').onclick=async()=>{
  if(!gara||volo)return;
  const pr=R.campiona(gara.route,10);if(pr.length<20)return;
  const v=volo={zoom:zVolo,p:lisci(pr,3),t:lisci(pr,9),m:0,va:!matchMedia('(prefers-reduced-motion:reduce)').matches,dir:0,
    prima:{center:map.getCenter(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()}};
  v.tot=(v.p.length-1)*10;v.passo=v.tot/Math.min(90,Math.max(25,v.tot/45));v.dir=verso(v.t[0],v.t[9]);
  document.body.classList.add('volo');if(innerWidth<=820)scrollTo(0,0);
  rilievo();v.via=[...RETE,...map.getStyle().layers.map(l=>l.id).filter(k=>INUTILI.test(k))];for(const k of v.via)map.setLayoutProperty(k,'visibility','none');
  // strade e percorso tutti sotto palazzi e scritte: mescolati, il rilievo si ridisegna più volte per fotogramma (da 26 a 5 al secondo)
  sopra(map.getLayer('building-3d')?'building-3d':undefined);
  map.setLayoutProperty('ombre','visibility','visible');map.setMaxPitch(75);map.setPixelRatio(Math.min(1,devicePixelRatio));map.setTerrain({source:'quote',exaggeration:1});
  map.setSky?.({'sky-color':'#8fc1ee','horizon-color':'#dfeaf3','fog-color':'#dfe6ea','sky-horizon-blend':.6,'horizon-fog-blend':.6,'fog-ground-blend':.75});
  $('carico').textContent='Preparo l\'anteprima…';$('carico').hidden=false;$('volo').hidden=false;tasto();inquadra();
  await Promise.race([new Promise(r=>map.once('idle',r)),new Promise(r=>setTimeout(r,7000))]);
  $('carico').hidden=true;$('carico').textContent='Carico le strade…';
  if(volo!==v)return;
  let t0=0,conta=0,da=0;const giro=t=>{if(volo!==v)return;const d=Math.min((t-(t0||t))/1000,.3);t0=t;
    // computer lento: meno dettaglio, un passo per volta, finché il volo scorre
    if(!v.va||document.hidden){conta=0;da=t}else if(++conta&&t-da>1800){const f=conta/(t-da)*1000;conta=0;da=t;if(f<24&&(v.meno=(v.meno||0)+1)<4)[()=>map.setPixelRatio(.75),()=>map.setPixelRatio(.6),()=>map.getStyle().layers.filter(l=>/^highway-name/.test(l.id)).forEach(l=>{map.setLayoutProperty(l.id,'visibility','none');v.via.push(l.id)})][v.meno-1]()}
    if(v.va){v.m+=v.passo*d;if(v.m>=v.tot){v.m=v.tot;v.va=false;tasto()}inquadra(d)}
    requestAnimationFrame(giro)};
  requestAnimationFrame(giro);
};
function inquadra(d=0){
  const v=volo,u=v.m/10,i=Math.min(u|0,v.p.length-2),k=u-i,a=v.p[i],b=v.p[i+1],n=v.t.length-1;
  // si guarda verso la strada che arriva; la camera gira piano, così i tornanti non fanno girare la testa
  const q=verso(v.t[Math.max(0,Math.min(i,n-9)-2)],v.t[Math.min(n,Math.min(i,n-9)+9)]),g=((q-v.dir+540)%360)-180;
  v.dir+=d?g*Math.min(1,d*1.6):g;
  map.jumpTo({center:[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k],bearing:v.dir,pitch:60,zoom:v.zoom});
  $('v-pos').value=v.m/v.tot*1000;$('v-km').textContent=(v.m/1000).toFixed(1).replace('.',',')+' / '+km(v.tot);
}
const tasto=()=>$('v-play').textContent=volo.va?'Pausa':volo.m>=volo.tot?'Rivedi':'Riprendi';
$('v-play').onclick=()=>{if(volo.m>=volo.tot){volo.m=0;volo.va=true;inquadra()}else volo.va=!volo.va;tasto()};
$('v-pos').oninput=()=>{volo.m=$('v-pos').value/1000*volo.tot;volo.va=false;tasto();inquadra()};
// chi muove la mappa si ferma a guardare
for(const k of['dragstart','rotatestart','pitchstart'])map.on(k,e=>{if(volo?.va&&e.originalEvent){volo.va=false;tasto()}});
const vicina=d=>{volo.zoom=zVolo=Math.max(14.5,Math.min(18.8,volo.zoom+d));if(!volo.va)inquadra()};
map.on('wheel',e=>{if(volo){e.preventDefault();vicina(-Math.sign(e.originalEvent.deltaY)*.25)}});
for(const[c,d]of[['in',.5],['out',-.5]])document.querySelector('.maplibregl-ctrl-zoom-'+c).addEventListener('click',e=>{if(volo){e.stopImmediatePropagation();vicina(d)}},true);
function atterra(){
  if(!volo)return;const p=volo.prima,via_=volo.via;volo=null;document.body.classList.remove('volo');
  $('volo').hidden=$('carico').hidden=true;map.setTerrain(null);map.setSky?.(undefined);map.setLayoutProperty('ombre','visibility','none');
  sopra('rami-b');for(const k of via_)map.setLayoutProperty(k,'visibility','visible');
  map.setPixelRatio(devicePixelRatio);map.jumpTo(p);map.setMaxPitch(60);
}
$('v-fine').onclick=atterra;
addEventListener('keydown',e=>{if(e.key==='Escape')atterra()});
// ------------------------------------------------ percorsi salvati nel browser
let miei=S.leggi('percorsi',[]);
const tieni=()=>{S.scrivi('percorsi',miei);elenco()};
function salva(){
  const n=$('nome').value.trim();if(n.length<2){dice('stato','Dai un nome al percorso (almeno 2 lettere).','no');return}
  const uguale=miei.find(m=>JSON.stringify(m.route)===JSON.stringify(gara.route));
  const m=uguale||{id:Date.now(),route:gara.route,rough:gara.rough,length:gara.length};m.name=n;if(!uguale)miei.unshift(m);
  tieni();dice('stato','Salvato. Pubblicalo per avere il codice, oppure mettilo in un torneo.','ok');return m;
}
$('salva').onclick=salva;
$('subito').onclick=async()=>{const m=salva();if(!m)return;const b=$('subito');b.disabled=true;dice('stato','Pubblico…');try{await pubblica(m)}catch(x){dice('stato',x.message,'no')}b.disabled=false;elenco()};
function elenco(){
  const u=$('miei');u.replaceChildren();if(!miei.length)u.append(el('li',{className:'vuoto',textContent:'Ancora nessuno. Quelli che salvi restano in questo browser.'}));
  for(const m of miei){
    const az=el('div',{className:'azioni'},el('button',{textContent:'Vedi',onclick(){apri(m)}}));
    if(m.code)az.append(el('button',{textContent:'Copia codice',onclick(){navigator.clipboard.writeText(m.code);this.textContent='Copiato'}}));
    else az.append(el('button',{textContent:'Pubblica',async onclick(){this.disabled=true;try{await pubblica(m)}catch(x){dice('stato',x.message,'no')}elenco()}}));
    az.append(el('button',{textContent:'Metti nel torneo',onclick(){aggiungiProva({nome:m.name,mio:m.id});scheda('torneo')}}),el('button',{textContent:'Togli',async onclick(){
      if(m.code&&!await chiedi('Togliere il percorso?',`"${m.name}" sparisce anche dal gioco. I tornei che lo usano non funzioneranno più.`,'Togli'))return;
      try{if(m.code)await S.rpc('rally_delete_track',{p_code:m.code});miei=miei.filter(x=>x!==m);tieni()}catch(x){dice('stato','Non riesco a toglierlo: '+x.message,'no')}}}));
    u.append(el('li',{},el('b',{textContent:m.name}),m.code?el('span',{className:'codice',textContent:m.code}):'',el('small',{textContent:km(m.length)+(m.code?', pubblicato':', solo in questo browser')}),az));
  }
  scelte();
}
function apri(m){
  giro++;punti=[];gambe=[];via=[];rami=[];aperto=m.id;segna();let s=0;for(let i=1;i<m.route.length;i++)if(m.rough[i-1])s+=R.dist(m.route[i-1],m.route[i]);
  gara={route:m.route,rough:m.rough,length:m.length,sterrato:s/m.length};scheda('percorso');mostra(m.name);
  const b=m.route.reduce((b,p)=>b.extend(p),new maplibregl.LngLatBounds(m.route[0],m.route[0]));map.fitBounds(b,{padding:60,duration:0});
}
const MOT={nonick:`Nel gioco non c'è un pilota di nome ${S.io.pilota}.`,invalid:'Il server non accetta questi dati.',blocked:'Questo nome non è consentito: scegline un altro.',vietato:'Non hai il permesso: chiedilo a chi gestisce la Direzione gara.',toomany:'Hai raggiunto il massimo: 50 percorsi, oppure 5 tornei aperti e 10 al giorno.'};
async function pubblica(m){
  const r=(await S.rpc('rally_share_track',{p_name:m.name,p_route:m.route,p_rough:m.rough,p_length:m.length,p_circuit:false}))[0];
  if(r?.status!=='ok')throw new Error(MOT[r?.status]||'Pubblicazione non riuscita.');
  m.code=r.code;m.seed=r.seed;tieni();dice('stato',`Pubblicato: nel gioco si apre con il codice ${r.code}.`,'ok');
}
// ------------------------------------------------ cerca un luogo
$('cerca').onsubmit=async e=>{
  e.preventDefault();const q=$('q').value.trim();if(!q)return;const u=$('trovati');u.replaceChildren();
  try{
    const cerca=async l=>(await fetch('https://photon.komoot.io/api/?limit=5&q='+encodeURIComponent(q)+l)).json();
    let d=await cerca('');
    // in giapponese, greco, arabo... il servizio sa rispondere in inglese
    if(d.features.some(f=>/[\u0370-\u1dff\u2c00-\uffff]/.test([f.properties.name,f.properties.city,f.properties.country].join(''))))d=await cerca('&lang=en');
    if(!d.features.length){dice('stato','Nessun luogo trovato con questo nome.','no');return}
    for(const f of d.features){const p=f.properties,t=[...new Set([p.name,p.city,p.state,p.country].filter(Boolean))].join(', ');
      u.append(el('li',{},el('button',{textContent:t,onclick(){u.replaceChildren();map.jumpTo({center:f.geometry.coordinates,zoom:14.6});dice('stato','Carico le strade…')}})))}
  }catch{dice('stato','La ricerca non risponde: spostati a mano sulla mappa.','no')}
};
// ------------------------------------------------ torneo
let prove=S.leggi('bozza',[]);
$('tc').append(el('option',{value:'',textContent:'Libero'}),...D.auto.map(a=>el('option',{value:a.id,textContent:frase(a.name)})));
function frase(t){return t.charAt(0)+t.slice(1).toLowerCase()}
function aggiungiProva(p){if(prove.length>=5){dice('tstato','Un torneo ha al massimo 5 prove.','no');return}prove.push(p);vediProve();dice('tstato','')}
function vediProve(){
  S.scrivi('bozza',prove);$('quante').textContent=`${prove.length} di 5`;const u=$('prove');u.replaceChildren();
  if(!prove.length)u.append(el('li',{className:'vuoto',style:'display:block;counter-increment:none',textContent:'Aggiungi da 1 a 5 prove.'}));
  prove.forEach((p,i)=>{
    const m=p.mio&&miei.find(x=>x.id===p.mio),t=(d,s,l)=>el('button',{type:'button',textContent:s,title:l,ariaLabel:l,disabled:i+d<0||i+d>=prove.length,onclick(){[prove[i],prove[i+d]]=[prove[i+d],prove[i]];vediProve()}});
    u.append(el('li',{},el('b',{textContent:p.nome}),el('span',{className:'tasti'},t(-1,'↑','Sposta su'),t(1,'↓','Sposta giù'),el('button',{type:'button',textContent:'×',title:'Togli',ariaLabel:'Togli '+p.nome,onclick(){prove.splice(i,1);vediProve()}})),
      el('small',{textContent:p.mio?(m?km(m.length)+(m.code?'':', si pubblica creando il torneo'):'percorso tolto: levalo'):p.tipo})));
  });
}
function scelte(){
  const f=$('fonte').value,d=$('scelte');d.replaceChildren();
  const l=f==='miei'?miei.map(m=>m.name):f==='circuiti'?D.circuiti.map(c=>c.name):f==='carriera'?D.carriera.map(voceC):[];
  d.append(...l.map(value=>el('option',{value})));$('scelta').placeholder=f==='codice'?'5 lettere e numeri':'Scrivi per cercare';
}
const voceC=c=>`${frase(c.name.replace(/^PS\d+ /,''))}, ${c.rally.toLowerCase()}`;
$('fonte').onchange=()=>{$('scelta').value='';scelte()};
$('piu').onclick=async()=>{
  const f=$('fonte').value,v=$('scelta').value.trim(),t=v.toLowerCase();if(!v)return;
  const trova=(l,n)=>l.find(x=>n(x).toLowerCase()===t)||(l.filter(x=>n(x).toLowerCase().includes(t)).length===1?l.find(x=>n(x).toLowerCase().includes(t)):null);
  let p=null;
  if(f==='miei'){const m=trova(miei,x=>x.name);if(m)p={nome:m.name,mio:m.id}}
  if(f==='circuiti'){const c=trova(D.circuiti,x=>x.name);if(c)p={nome:c.name,tipo:'circuito, '+km(c.len),s:{seed:1000000+c.id%1000000,name:c.name.slice(0,60),kind:'circuit',ref:String(c.id)}}}
  if(f==='carriera'){const c=trova(D.carriera,voceC);if(c)p={nome:voceC(c),tipo:'carriera',s:{seed:c.seed,name:c.name,kind:'career',ref:''}}}
  if(f==='codice'){try{const r=(await S.rpc('rally_get_track',{p_code:v.toUpperCase()}))[0];if(r)p={nome:r.name,tipo:km(r.length_m)+', di '+r.author,s:{seed:r.seed,name:r.name,kind:'shared',ref:r.code}}}catch{dice('tstato','Il server non risponde: riprova.','no');return}}
  if(!p){dice('tstato','Non trovo questa prova: scegli una voce dell\'elenco.','no');return}
  $('scelta').value='';aggiungiProva(p);
};
$('scelta').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('piu').click()}};
$('deserti').onclick=()=>{
  prove=D.deserti.map((d,i)=>{let m=miei.find(x=>JSON.stringify(x.route)===JSON.stringify(d.route));if(!m){m={id:Date.now()+i,...d};miei.push(m)}return{nome:m.name,mio:m.id}});
  if(!$('tn').value)$('tn').value='Cinque Deserti';tieni();vediProve();dice('tstato','Tappe caricate. Controlla nome, durata e veicolo.');
};
$('torneo').onsubmit=async e=>{
  e.preventDefault();const n=$('tn').value.trim(),b=e.submitter;
  if(n.length<2){dice('tstato','Dai un nome al torneo.','no');$('tn').focus();return}
  if(!prove.length){dice('tstato','Aggiungi almeno una prova.','no');return}
  if(prove.some(p=>p.mio&&!miei.some(m=>m.id===p.mio))){dice('tstato','Una prova non esiste più: toglila dall\'elenco.','no');return}
  const pub=$('tp').value==='1',opz=i=>$(i).selectedOptions[0].textContent.toLowerCase();
  if(!await chiedi('Creare il torneo?',`"${n}": ${prove.length} ${prove.length===1?'prova':'prove'}, ${opz('th')}, tentativi ${opz('ta')}, veicolo ${opz('tc')}. ${pub?'Lo vedranno subito tutti i giocatori.':'Entrerà solo chi ha il codice.'} Dopo non si può modificare, solo eliminare.`,'Crea torneo'))return;
  b.disabled=true;
  try{
    const st=[];
    for(const p of prove){
      if(p.mio){const m=miei.find(x=>x.id===p.mio);if(!m.code){dice('tstato',`Pubblico "${m.name}"…`);await pubblica(m)}st.push({seed:m.seed,name:m.name.slice(0,60),kind:'shared',ref:m.code})}else st.push(p.s);
    }
    dice('tstato','Creo il torneo…');
    const r=(await S.rpc('rally_tour_create',{p_name:n,p_stages:st,p_attempts:+$('ta').value,p_car:$('tc').value,p_public:pub,p_hours:+$('th').value}))[0];
    if(r?.status!=='ok')throw new Error(MOT[r?.status]||'Creazione non riuscita.');
    prove=[];$('tn').value='';vediProve();dice('tstato',`Torneo creato. Codice: ${r.code}.`,'ok');tornei();
  }catch(x){dice('tstato',x.message,'no');vediProve()}
  b.disabled=false;
};
function resta(s){return s<=0?'chiuso':s>=172800?`ancora ${Math.round(s/86400)} giorni`:s>=5400?`ancora ${Math.round(s/3600)} ore`:`ancora ${Math.max(1,s/60|0)} min`}
async function tornei(){
  const u=$('tornei');const vuoto=t=>u.replaceChildren(el('li',{className:'vuoto',textContent:t}));
  try{
    const l=(await S.rpc('rally_tour_list',{p_scope:'mine'})).filter(t=>t.is_mine);if(!l.length){vuoto('Ancora nessun torneo.');return}
    u.replaceChildren(...l.map(t=>el('li',{},el('b',{textContent:t.name}),el('span',{className:'codice',textContent:t.code}),el('small',{textContent:`${resta(t.secs_left)}, ${t.stages} prove, ${t.players} piloti${t.is_public?'':', solo con il codice'}`}),
      el('div',{className:'azioni'},el('button',{textContent:'Copia codice',onclick(){navigator.clipboard.writeText(t.code);this.textContent='Copiato'}}),el('button',{textContent:'Elimina',async onclick(){
        if(!await chiedi('Eliminare il torneo?',`"${t.name}" sparisce per tutti, con la sua classifica. Non si può annullare.`,'Elimina'))return;
        try{await S.rpc('rally_tour_delete',{p_code:t.code})}catch{dice('tstato','Non riesco a eliminarlo: riprova.','no')}tornei()}})))));
  }catch{vuoto('Il server non risponde: riprova più tardi.')}
}
// ------------------------------------------------ nome, finestre, schede
function chiedi(t,p,ok){return new Promise(r=>{$('c-t').textContent=t;$('c-p').textContent=p;$('c-ok').textContent=ok;const d=$('conferma');d.returnValue='';d.onclose=()=>r(d.returnValue==='ok');d.showModal()})}
$('pilota').textContent='Pilota: '+S.io.pilota;
function scheda(k){atterra();for(const x of['percorso','torneo','persone']){const s=x===k;$('p-'+x).hidden=!s;$('t-'+x).setAttribute('aria-selected',s)}document.body.classList.toggle('tornei',k!=='percorso');if(k==='percorso'){map.resize();zona()}else if(k==='torneo'){vediProve();tornei()}else persone()}
$('t-percorso').onclick=()=>scheda('percorso');$('t-torneo').onclick=()=>scheda('torneo');
// ------------------------------------------------ persone: chi può creare percorsi e tornei (solo il capo)
$('t-persone').hidden=!S.io.capo;$('t-persone').onclick=()=>scheda('persone');
$('t-torneo').hidden=!S.io.tornei;
if(!S.io.percorsi)for(const k of['subito'])$(k).hidden=true;
let modifica=null;
const PERS={nome:'Il nome va da 2 a 60 caratteri.',pilota:'Il nome pilota va da 2 a 16 caratteri.',blocked:'Questo nome pilota non è consentito.',preso:"Questo nome pilota è già di un'altra persona dell'elenco."};
function pulisciPersona(){modifica=null;$('persona').reset();$('pe-titolo').textContent='Aggiungi una persona';$('pe-ok').textContent='Aggiungi';$('pe-annulla').hidden=true}
$('pe-annulla').onclick=()=>{pulisciPersona();dice('pe-stato','')};
$('persona').onsubmit=async e=>{
  e.preventDefault();const b=$('pe-ok'),a={p_id:modifica?.id??null,p_nome:$('pe-nome').value.trim(),p_pilota:$('pe-pilota').value.trim(),p_percorsi:$('pe-percorsi').checked,p_tornei:$('pe-tornei').checked,p_conferma:false};
  if(!a.p_percorsi&&!a.p_tornei){dice('pe-stato','Scegli almeno una cosa che può creare.','no');return}
  b.disabled=true;dice('pe-stato','Salvo…');
  try{
    let r=await S.rpc('rally_direzione_persona_salva',a);
    if(r.stato==='esiste'){
      if(!await chiedi('Il pilota esiste già',`Nel gioco c'è già un giocatore di nome "${a.p_pilota}". Percorsi e tornei risulteranno suoi. Continua solo se è la stessa persona.`,'È la stessa persona')){dice('pe-stato','Non salvato: scegli un altro nome pilota.','no');b.disabled=false;return}
      r=await S.rpc('rally_direzione_persona_salva',{...a,p_conferma:true});
    }
    if(r.stato!=='ok')throw new Error(PERS[r.stato]||'Non riesco a salvare: riprova.');
    pulisciPersona();dice('pe-stato',r.chiave?'Persona aggiunta.':'Modifiche salvate.','ok');if(r.chiave)mostraLink(a.p_nome,a.p_pilota,r.chiave);persone();
  }catch(x){dice('pe-stato',x.message,'no')}
  b.disabled=false;
};
function mostraLink(nome,pilota,k){
  $('pl-chi').textContent='Link personale di '+nome;
  const qui=S.PROVA?location.origin+location.pathname:'https://www.chiaritu.it/rally/percorsi/';
  $('pl-testo').value=`Ciao! Ora puoi creare gare per Chop & Run: Rally. Apri questo link dal computer o dal telefono:\n${qui}#invito=${k}\nÈ solo tuo: non darlo ad altri. Nel gioco firmi come ${pilota}.`;
  $('pl-copia').textContent='Copia il messaggio';$('pe-link').hidden=false;$('pe-link').scrollIntoView({block:'nearest'});
}
$('pl-copia').onclick=async()=>{try{await navigator.clipboard.writeText($('pl-testo').value);$('pl-copia').textContent='Copiato'}catch{$('pl-testo').select()}};
$('pl-chiudi').onclick=()=>{$('pe-link').hidden=true;$('pl-testo').value=''};
const quando=t=>t?'ultimo ingresso il '+new Date(t).toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric'}):'non è ancora entrata';
async function persone(){
  const u=$('persone');
  try{
    const l=await S.rpc('rally_direzione_persone',{});
    if(!l.length){u.replaceChildren(el('li',{className:'vuoto',textContent:'Per ora solo tu.'}));return}
    u.replaceChildren(...l.map(p=>{
      const puo=p.percorsi&&p.tornei?'Percorsi e tornei':p.percorsi?'Solo percorsi':'Solo tornei',az=el('div',{className:'azioni'},
        el('button',{textContent:'Modifica',onclick(){modifica=p;$('pe-nome').value=p.nome;$('pe-pilota').value=p.pilota;$('pe-percorsi').checked=p.percorsi;$('pe-tornei').checked=p.tornei;$('pe-titolo').textContent='Modifica persona';$('pe-ok').textContent='Salva';$('pe-annulla').hidden=false;dice('pe-stato','');$('pe-nome').focus()}}),
        el('button',{textContent:'Nuovo link',async onclick(){if(!await chiedi('Creare un nuovo link?',`Il link di prima non funzionerà più e ${p.nome} dovrà entrare con quello nuovo.`,'Crea il link'))return;try{const k=await S.rpc('rally_direzione_persona_link',{p_id:p.id});if(!k)throw new Error('Persona non trovata.');mostraLink(p.nome,p.pilota,k);persone()}catch(x){dice('pe-stato',x.message,'no')}}}),
        el('button',{textContent:'Togli',async onclick(){if(!await chiedi('Togliere la persona?',`${p.nome} non potrà più entrare. I percorsi e i tornei già creati restano nel gioco.`,'Togli'))return;try{await S.rpc('rally_direzione_persona_togli',{p_id:p.id});if(modifica?.id===p.id)pulisciPersona();$('pl-chiudi').onclick();persone()}catch(x){dice('pe-stato',x.message,'no')}}}));
      return el('li',{},el('b',{textContent:p.nome}),el('span',{className:'ruolo',textContent:puo}),el('small',{textContent:`Pilota ${p.pilota} · ${quando(p.entrata)} · ${p.n_percorsi} ${p.n_percorsi===1?'percorso':'percorsi'}, ${p.n_tornei} ${p.n_tornei===1?'torneo':'tornei'}`}),az)}));
  }catch(x){u.replaceChildren(el('li',{className:'vuoto',textContent:x.message}))}
}
$('prova').hidden=!S.PROVA;elenco();vediProve();if(S.PROVA)window.PROVA={map,get gara(){return gara},get rami(){return rami},get punti(){return punti}};
})();
