// Server del gioco (Supabase): le stesse funzioni che usa il gioco. In modalità prova risponde un finto server nel browser.
(function(){
const URL_='https://wfnvzqdtrprbaecankko.supabase.co',KEY='sb_publishable_gRGe85sxi-hMhyBToD0zmg_V_vGZLwC';
const par=new URLSearchParams(location.search),locale=['localhost','127.0.0.1',''].includes(location.hostname);
const PROVA=locale&&!par.has('vero'),CHIEDI=par.has('accesso');      // la prova esiste solo su questo PC
const PILOTA='pazzoblu';                                            // percorsi e tornei sono del tuo utente nel gioco (sql/Rally-direzione-pilota.sql)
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
  const mio=fn!=='rally_direzione_ok';                 // tutto il resto passa dal tuo utente nel gioco
  const t=await gettone();
  const r=await fetch(URL_+'/rest/v1/rpc/'+(mio?'rally_direzione_fa':fn),{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify(mio?{p_cosa:fn,p:arg}:arg)});
  if(!r.ok){const e=new Error(mio&&r.status===404?'Manca lo script Rally-direzione-pilota.sql sul server.':'Il server non risponde: riprova.');e.stato=r.status;throw e}
  return r.json();
}
// --- finto server
const cod=()=>Array.from({length:5},()=>'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random()*32|0]).join('');
async function finto(fn,a){
  await new Promise(r=>setTimeout(r,250));
  const tr=leggi('f-percorsi',[]),to=leggi('f-tornei',[]);
  switch(fn){
    case'rally_direzione_ok':return leggi('f-chi','')!=='altro@esempio.it';
    case'rally_share_track':{
      const h=JSON.stringify(a.p_route),v=tr.find(t=>t.h===h);
      if(v)return[{status:'ok',code:v.code,seed:v.seed}];
      if(a.p_route.length<2||a.p_rough.length!==a.p_route.length-1||a.p_length<1000||a.p_length>30000)return[{status:'invalid'}];
      const n={code:cod(),seed:1e7+(Math.random()*33554432|0),name:a.p_name,h,length_m:a.p_length};tr.push(n);scrivi('f-percorsi',tr);return[{status:'ok',code:n.code,seed:n.seed}]}
    case'rally_get_track':{const t=tr.find(t=>t.code===a.p_code);return t?[{...t,route:JSON.parse(t.h),author:PILOTA}]:[]}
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
window.Server={PROVA,CHIEDI,PILOTA,rpc,leggi,scrivi,
  get dentro(){return PROVA?!!leggi('f-chi',''):!!ses?.r},
  async entra(email,password){
    if(PROVA){await new Promise(r=>setTimeout(r,250));if(password!=='prova')throw new Error('Email o password non corrette.');scrivi('f-chi',email)}
    else{ses=null;await auth('token?grant_type=password',{email,password})}
    await this.verifica();
  },
  // il permesso lo dà il server, non questa pagina
  async verifica(){
    let ok;try{ok=await rpc('rally_direzione_ok',{})}catch(e){if(e.stato===404)throw new Error('Manca lo script Rally-direzione.sql sul server.');throw e}
    if(ok!==true){await this.esci();throw new Error('Questo indirizzo non è autorizzato.')}
  },
  async esci(){
    if(PROVA){localStorage.removeItem(K+'f-chi');return}
    const a=ses?.a;dimentica();if(a)await fetch(URL_+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+a}}).catch(()=>{});
  }};
})();
