// Server del gioco (Supabase): le stesse funzioni che usa il gioco. In modalità prova risponde un finto server nel browser.
(function(){
const URL_='https://wfnvzqdtrprbaecankko.supabase.co',KEY='sb_publishable_gRGe85sxi-hMhyBToD0zmg_V_vGZLwC';
const par=new URLSearchParams(location.search),locale=['localhost','127.0.0.1',''].includes(location.hostname);
const PROVA=locale&&!par.has('vero'),CHIEDI=par.has('accesso');      // la prova esiste solo su questo PC
const K=PROVA?'rally-prova-':'rally-';
const leggi=(k,d)=>{try{return JSON.parse(localStorage.getItem(K+k))??d}catch{return d}};
const scrivi=(k,v)=>localStorage.setItem(K+k,JSON.stringify(v));
let ses=leggi('sessione',null);
async function auth(via,corpo){
  const r=await fetch(URL_+'/auth/v1/'+via,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(corpo)});
  if(!r.ok){const e=new Error(r.status===400?'Email o password non corrette.':r.status===429?'Troppi tentativi: aspetta qualche minuto.':'Il server non risponde: riprova.');e.stato=r.status;throw e}
  const d=await r.json();ses={...ses,a:d.access_token,r:d.refresh_token,fino:Date.now()+(d.expires_in-60)*1000};scrivi('sessione',ses);
}
const dimentica=()=>{ses=null;localStorage.removeItem(K+'sessione')};
let turno=null;                                   // un solo rinnovo per volta: il gettone si usa una volta sola
async function gettone(){
  if(ses?.a&&Date.now()<ses.fino)return ses.a;
  if(!ses?.r){window.Server.scaduta?.();throw new Error('Accesso scaduto: entra di nuovo.')}
  turno??=auth('token?grant_type=refresh_token',{refresh_token:ses.r}).catch(e=>{if(e.stato>=400&&e.stato<404){dimentica();window.Server.scaduta?.()}throw e}).finally(()=>turno=null);
  await turno;return ses.a;
}
async function rpc(fn,arg){
  if(PROVA)return finto(fn,arg);
  const mio=!fn.startsWith('rally_direzione_');        // percorsi e tornei: il server li fa a nome del pilota del gioco
  const t=await gettone();
  const r=await fetch(URL_+'/rest/v1/rpc/'+(mio?'rally_direzione_fa':fn),{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify(mio?{p_cosa:fn,p:arg}:arg)});
  if(!r.ok){const e=new Error(r.status===404?'Sul server manca lo script Rally-direzione-persone.sql.':'Il server non risponde: riprova.');e.stato=r.status;throw e}
  return r.json();
}
// --- finto server
const cod=()=>Array.from({length:5},()=>'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random()*32|0]).join('');
const persone=()=>leggi('f-persone',[]),chiave=()=>crypto.randomUUID().replaceAll('-','');
async function finto(fn,a){
  await new Promise(r=>setTimeout(r,250));
  const tr=leggi('f-percorsi',[]),to=leggi('f-tornei',[]);
  switch(fn){
    case'rally_direzione_io':{const c=leggi('f-chi',null),p=persone().find(x=>x.id===c);return p?{ok:true,capo:false,percorsi:p.percorsi,tornei:p.tornei,pilota:p.pilota}:c==='altro@esempio.it'?{ok:false}:{ok:true,capo:true,percorsi:true,tornei:true,pilota:'pazzoblu'}}
    case'rally_direzione_entra':{const l=persone(),p=l.find(x=>x.k===a.p_chiave);if(!p)return false;p.entrata=new Date().toISOString();scrivi('f-persone',l);scrivi('f-chi',p.id);return true}
    case'rally_direzione_persone':return persone();
    case'rally_direzione_persona_salva':{
      const l=persone(),v=l.find(x=>x.id===a.p_id),n={nome:a.p_nome,pilota:a.p_pilota,percorsi:a.p_percorsi,tornei:a.p_tornei};
      if(n.nome.length<2)return{stato:'nome'};if(n.pilota.length<2)return{stato:'pilota'};
      if([...l.filter(x=>x!==v).map(x=>x.pilota.toLowerCase()),'pazzoblu'].includes(n.pilota.toLowerCase()))return{stato:'preso'};
      if(/^esiste$/i.test(n.pilota)&&!a.p_conferma&&v?.pilota!==n.pilota)return{stato:'esiste'};
      const k=chiave();v?Object.assign(v,n):l.push({...n,id:crypto.randomUUID(),k,entrata:null,n_percorsi:0,n_tornei:0});scrivi('f-persone',l);return v?{stato:'ok'}:{stato:'ok',chiave:k}}
    case'rally_direzione_persona_link':{const l=persone(),p=l.find(x=>x.id===a.p_id);p.k=chiave();scrivi('f-persone',l);return p.k}
    case'rally_direzione_persona_togli':scrivi('f-persone',persone().filter(x=>x.id!==a.p_id));return true;
    case'rally_share_track':{
      const h=JSON.stringify(a.p_route),v=tr.find(t=>t.h===h);
      if(v)return[{status:'ok',code:v.code,seed:v.seed}];
      if(a.p_route.length<2||a.p_rough.length!==a.p_route.length-1||a.p_length<1000||a.p_length>30000)return[{status:'invalid'}];
      const n={code:cod(),seed:1e7+(Math.random()*33554432|0),name:a.p_name,h,length_m:a.p_length};tr.push(n);scrivi('f-percorsi',tr);return[{status:'ok',code:n.code,seed:n.seed}]}
    case'rally_get_track':{const t=tr.find(t=>t.code===a.p_code);return t?[{...t,route:JSON.parse(t.h),author:window.Server.io.pilota}]:[]}
    case'rally_delete_track':scrivi('f-percorsi',tr.filter(t=>t.code!==a.p_code));return true;
    case'rally_tour_create':{
      if(!a.p_stages.length||a.p_stages.length>5||a.p_name.length<2)return[{status:'invalid'}];
      if(a.p_stages.some(s=>s.kind==='shared'&&!tr.some(t=>t.code===s.ref)))return[{status:'invalid'}];
      const n={code:cod(),name:a.p_name,stages:a.p_stages.length,attempts:a.p_attempts,car:a.p_car,is_public:a.p_public,is_mine:true,players:0,fine:Date.now()+a.p_hours*36e5};to.push(n);scrivi('f-tornei',to);return[{status:'ok',code:n.code}]}
    case'rally_tour_list':return to.map(t=>({...t,secs_left:Math.max(0,(t.fine-Date.now())/1000|0)}));
    case'rally_tour_delete':scrivi('f-tornei',to.filter(t=>t.code!==a.p_code));return true;
  }
  throw new Error('funzione '+fn);
}
window.Server={PROVA,CHIEDI,rpc,io:{},leggi,scrivi,
  get dentro(){return PROVA?!!leggi('f-chi',''):!!ses?.r},
  async entra(email,password){
    if(PROVA){await new Promise(r=>setTimeout(r,250));if(password!=='prova')throw new Error('Email o password non corrette.');scrivi('f-chi',email)}
    else{ses=null;await auth('token?grant_type=password',{email,password})}
    await this.verifica();
  },
  // link personale: un accesso anonimo che il server collega alla persona
  async entraLink(k){
    if(!PROVA){ses=null;await auth('signup',{data:{}})}
    if(await rpc('rally_direzione_entra',{p_chiave:k})!==true){await this.esci();throw new Error('Questo link non è valido o è stato sostituito: chiedine uno nuovo.')}
    await this.verifica();
  },
  // il permesso lo dà il server, non questa pagina
  async verifica(){
    const io=await rpc('rally_direzione_io',{});
    if(io?.ok!==true){await this.esci();throw new Error('Accesso non autorizzato: chiedi a chi gestisce la Direzione gara.')}
    this.io=io;
  },
  async esci(){
    if(PROVA){localStorage.removeItem(K+'f-chi');return}
    const a=ses?.a;dimentica();if(a)await fetch(URL_+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+a}}).catch(()=>{});
  }};
})();
