// Ingresso: mappa e strumenti si caricano solo dopo che il server ha riconosciuto un indirizzo autorizzato.
(function(){
const $=id=>document.getElementById(id),S=window.Server;
const V=new URL(document.currentScript.src).search;      // stessa versione per tutti: il browser non mescola file vecchi e nuovi
const PEZZI=[['https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.js','sha384-SYKAG6cglRMN0RVvhNeBY0r3FYKNOJtznwA0v7B5Vp9tr31xAHsZC0DqkQ/pZDmj'],['dati.js'+V],['strade.js'+V],['app.js'+V]];
const carica=([src,integrity])=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;if(integrity){s.integrity=integrity;s.crossOrigin='anonymous'}s.onload=ok;s.onerror=()=>no(new Error('Non riesco a caricare la pagina: controlla la connessione.'));document.body.append(s)});
const dice=(t,c='')=>{$('estato').textContent=t;$('estato').className='stato '+c};
let caricata=false;
async function apri(){$('porta').hidden=true;document.body.classList.remove('chiuso');$('esci').hidden=S.PROVA&&!S.CHIEDI&&S.io.capo;if(!caricata){for(const p of PEZZI)await carica(p);caricata=true}}
function chiudi(t='',c=''){$('porta').hidden=false;document.body.classList.add('chiuso');dice(t,c);$('email').focus()}
$('entra').onsubmit=async e=>{
  e.preventDefault();$('ebtn').disabled=true;dice('Controllo…');
  try{await S.entra($('email').value.trim(),$('pass').value);$('pass').value='';await apri()}
  catch(x){chiudi(x.message,'no')}
  $('ebtn').disabled=false;
};
$('esci').onclick=async()=>{await S.esci();location.reload()};
S.scaduta=()=>{chiudi('Accesso scaduto: entra di nuovo.','no')};
(async()=>{
  const inv=/^#invito=([0-9a-f]{32})$/i.exec(location.hash);
  if(inv){
    history.replaceState(null,'',location.pathname+location.search);      // il link personale non resta nell'indirizzo
    document.body.classList.add('chiuso');dice('Apro il tuo accesso…');
    await S.entraLink(inv[1].toLowerCase());return apri();
  }
  if(S.PROVA&&!S.CHIEDI){await S.verifica();return apri()}
  if(!S.dentro)return chiudi();
  try{await S.verifica();await apri()}catch(x){chiudi(x.message,'no')}
})().catch(x=>chiudi(x.message,'no'));
})();
