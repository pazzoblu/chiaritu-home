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
map.on('load',()=>{
  map.addSource('gara',{type:'geojson',data:linea([])});
  map.addLayer({id:'gara-b',type:'line',source:'gara',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#241700','line-width':10}});
  map.addLayer({id:'gara',type:'line',source:'gara',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffbe32','line-width':6}});
  disegna();
});
const linea=c=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:c}});
// ------------------------------------------------ percorso in costruzione
let punti=[],pin=[],gara=null,giro=0,aperto=null;
function disegna(){map.getSource('gara')?.setData(linea(gara?gara.route:[]))}
map.on('click',e=>{if(map.getZoom()<11){dice('stato','Troppo lontano: avvicinati finché vedi le strade.','no');return}aggiungi([e.lngLat.lng,e.lngLat.lat])});
async function aggiungi(p){
  if(aperto){punti=[];aperto=null}
  const n=++giro;dice('stato','Carico le strade…');
  try{await R.carica(R.attorno(p,900))}catch(x){dice('stato',x.message,'no');return}
  const id=R.vicino(p);if(id===null){dice('stato','Qui non ci sono strade percorribili: tocca più vicino a una strada.','no');return}
  if(punti.at(-1)===id){dice('stato','È lo stesso punto di prima.','no');return}
  punti.push(id);if(n===giro)await calcola();
}
async function calcola(){
  const n=++giro;segna();
  if(punti.length<2){gara=null;disegna();$('scheda').hidden=true;dice('stato',punti.length?'Ora tocca l\'arrivo. Altri tocchi allungano il percorso.':'Tocca la partenza sulla mappa.');return}
  dice('stato','Cerco la strada…');
  try{
    let g=null;
    for(const m of[700,2200]){                        // prima il riquadro stretto, poi uno più largo
      const q=punti.map(R.pos),b=q.map(p=>R.attorno(p,m));
      const z=[Math.min(...b.map(x=>x[0])),Math.min(...b.map(x=>x[1])),Math.max(...b.map(x=>x[2])),Math.max(...b.map(x=>x[3]))];
      if(R.dist([z[1],z[0]],[z[3],z[2]])>24000)throw new Error('I punti sono troppo lontani: una gara è lunga al massimo 8 km.');
      await R.carica(z);if(n!==giro)return;
      g=R.percorso(punti);if(g&&g.length<=MAX)break;
    }
    if(!g)throw new Error('Non c\'è una strada che unisca questi punti.');
    gara=g;mostra(('PS '+(g.nome||'SENZA NOME')).toUpperCase().slice(0,40));
  }catch(x){if(n===giro){gara=null;disegna();$('scheda').hidden=true;dice('stato',x.message,'no')}}
}
function segna(){
  pin.forEach(p=>p.remove());pin=[];$('punti').replaceChildren();
  punti.forEach((id,i)=>{
    const ult=i===punti.length-1&&i>0,t=i===0?'P':ult?'A':String(i);
    const e=el('div',{className:'pin'+(ult?' arrivo':'')},el('span',{textContent:t})),w=el('div',{},e);
    const m=new maplibregl.Marker({element:w,anchor:'bottom',draggable:true}).setLngLat(R.pos(id)).addTo(map);
    m.on('dragend',async()=>{const q=m.getLngLat(),p=[q.lng,q.lat];try{await R.carica(R.attorno(p,900))}catch(x){dice('stato',x.message,'no');segna();return}const v=R.vicino(p);if(v!==null)punti[i]=v;calcola()});
    w.addEventListener('click',x=>x.stopPropagation());pin.push(m);
    const nome=i===0?'Partenza':ult?'Arrivo':'Tappa '+i;
    $('punti').append(el('li',{},nome,el('button',{textContent:'×',title:'Togli '+nome.toLowerCase(),ariaLabel:'Togli '+nome.toLowerCase(),onclick(){punti.splice(i,1);calcola()}})));
  });
}
async function mostra(nome){
  const g=gara,n=giro;disegna();$('scheda').hidden=false;$('nome').value=nome;
  const c=R.curve(g.route);g.c=c;
  $('n-km').textContent=km(g.length);$('n-tor').textContent=c.tornanti;$('n-cur').textContent=c.curve;$('n-ste').textContent=Math.round(g.sterrato*100)+'%';$('n-su').textContent=$('n-giu').textContent='…';
  const ko=g.length>MAX?`È lungo ${km(g.length)}: il massimo è 8. Togli o sposta un punto.`:g.length<MIN?'È troppo corto: servono almeno 1,2 km.':'';
  $('salva').disabled=!!ko;dice('stato',ko||'Percorso valido. Trascina i segnaposto per cambiarlo.',ko?'no':'ok');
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
  if(punti.length){punti.reverse();calcola()}
  else if(gara){gara={...gara,route:[...gara.route].reverse(),rough:[...gara.rough].reverse()};aperto=null;giro++;mostra($('nome').value)}
};
$('pulisci').onclick=()=>{punti=[];gara=null;aperto=null;calcola()};
// ------------------------------------------------ percorsi salvati nel browser
let miei=S.leggi('percorsi',[]);
const tieni=()=>{S.scrivi('percorsi',miei);elenco()};
$('salva').onclick=()=>{
  const n=$('nome').value.trim();if(n.length<2){dice('stato','Dai un nome al percorso (almeno 2 lettere).','no');return}
  const uguale=miei.find(m=>JSON.stringify(m.route)===JSON.stringify(gara.route));
  if(uguale){uguale.name=n}else miei.unshift({id:Date.now(),name:n,route:gara.route,rough:gara.rough,length:gara.length});
  tieni();dice('stato','Salvato. Pubblicalo per avere il codice, oppure mettilo in un torneo.','ok');
};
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
  giro++;punti=[];aperto=m.id;segna();let s=0;for(let i=1;i<m.route.length;i++)if(m.rough[i-1])s+=R.dist(m.route[i-1],m.route[i]);
  gara={route:m.route,rough:m.rough,length:m.length,sterrato:s/m.length};scheda('percorso');mostra(m.name);
  const b=m.route.reduce((b,p)=>b.extend(p),new maplibregl.LngLatBounds(m.route[0],m.route[0]));map.fitBounds(b,{padding:60,duration:0});
}
const MOT={nonick:'Prima scegli il nome pilota.',invalid:'Il server non accetta questi dati.',blocked:'Questo nome non è consentito: scegline un altro.',toomany:'Hai raggiunto il massimo: 50 percorsi, oppure 5 tornei aperti e 10 al giorno.'};
async function pubblica(m){
  if(!await nome())throw new Error('Serve un nome pilota per pubblicare.');
  const r=(await S.rpc('rally_share_track',{p_name:m.name,p_route:m.route,p_rough:m.rough,p_length:m.length,p_circuit:false}))[0];
  if(r?.status!=='ok')throw new Error(MOT[r?.status]||'Pubblicazione non riuscita.');
  m.code=r.code;m.seed=r.seed;tieni();dice('stato',`Pubblicato: nel gioco si apre con il codice ${r.code}.`,'ok');
}
// ------------------------------------------------ cerca un luogo
$('cerca').onsubmit=async e=>{
  e.preventDefault();const q=$('q').value.trim();if(!q)return;const u=$('trovati');u.replaceChildren();
  try{
    const d=await(await fetch('https://photon.komoot.io/api/?limit=5&q='+encodeURIComponent(q))).json();
    if(!d.features.length){dice('stato','Nessun luogo trovato con questo nome.','no');return}
    for(const f of d.features){const p=f.properties,t=[...new Set([p.name,p.city,p.state,p.country].filter(Boolean))].join(', ');
      u.append(el('li',{},el('button',{textContent:t,onclick(){u.replaceChildren();map.jumpTo({center:f.geometry.coordinates,zoom:13});dice('stato','Tocca la partenza sulla mappa.')}})))}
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
  if(!await nome())return;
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
  if(!S.nome){vuoto('Qui trovi i tornei che crei da questo browser.');return}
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
function nome(sempre){
  if(S.nome&&!sempre)return Promise.resolve(true);
  return new Promise(r=>{const d=$('chi');$('nick').value=S.nome;dice('nstato','');d.returnValue='';
    $('nok').onclick=async e=>{e.preventDefault();$('nok').disabled=true;let k;try{k=await S.cambiaNome($('nick').value.trim())}catch{k='Il server non risponde: riprova.'}$('nok').disabled=false;if(k){dice('nstato',k,'no');return}d.close('ok')};
    d.onclose=()=>{pil();tornei();r(d.returnValue==='ok')};d.showModal()});
}
const pil=()=>$('pilota').textContent=S.nome?'Pilota: '+S.nome:'Scegli il nome pilota';
$('pilota').onclick=()=>nome(true);
function scheda(k){for(const x of['percorso','torneo']){const s=x===k;$('p-'+x).hidden=!s;$('t-'+x).setAttribute('aria-selected',s)}document.body.classList.toggle('tornei',k==='torneo');if(k==='percorso')map.resize();else{vediProve();tornei()}}
$('t-percorso').onclick=()=>scheda('percorso');$('t-torneo').onclick=()=>scheda('torneo');
$('prova').hidden=!S.PROVA;pil();elenco();vediProve();window.PROVA={map,aggiungi,get gara(){return gara}};
})();
