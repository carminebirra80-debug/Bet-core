(()=>{
'use strict';
const zone='Europe/Rome';
const day=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:zone});
const clock=t=>new Date(t).toLocaleTimeString('it-IT',{timeZone:zone,hour:'2-digit',minute:'2-digit'});
const esc=v=>String(v??'').replace(/[<>"'&]/g,c=>'&#'+c.charCodeAt(0)+';');
const icon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 10a7 7 0 0 1 14 0c0 5 2 6 2 7H3c0-1 2-2 2-7M10 21h4"/></svg>';
const style=`<style>
.r125{margin:14px auto 80px;max-width:640px;display:grid;gap:12px;color:var(--testo);font-variant-numeric:tabular-nums}
.r125 section,.r125 details{padding:14px;border:1px solid var(--bordo);border-radius:16px;background:var(--campo);min-width:0;overflow-wrap:anywhere}
.r125 .rhead{background:linear-gradient(125deg,#113746,#0a1e36 72%);color:#f2f8ff;border-color:#235063}
.r125 .rrow{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.r125 .rtitle{font-size:23px;font-weight:750;line-height:1.2}
.r125 .rlabel{font-weight:750;letter-spacing:1.5px;font-size:11px;color:#75e4c4;margin-bottom:4px}
.r125 p,.r125 summary{font-size:13px;line-height:1.5;margin:6px 0 0}
.r125 .rmuted{color:var(--tenue2);font-size:13px}
.r125 .rhead p{color:#c4d6e8}
.r125 button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;background:transparent;color:inherit;border:1px solid var(--bordo);border-radius:12px;padding:7px 10px;font-size:13px;font-weight:650}
.r125 .rhead button{border-color:#608294}
.r125 button[aria-pressed=true]{background:#75e4c4;color:#08283c}
.r125 summary{cursor:pointer;font-weight:700;margin:0;font-size:15px}
.r125 progress{width:100%;height:6px;display:block;margin:10px 0 5px;accent-color:#75e4c4}
.r125 .rgame{padding:12px 0;border-top:1px solid var(--bordo);margin-top:10px}
.r125 .rgame:last-child{padding-bottom:1px}
.r125 .rscore{font-weight:750;color:var(--oro);font-size:16px}
.r125 .rsignal{padding:9px 11px;background:#48bf9a15;border-left:3px solid #48bf9a;margin-top:8px}
.r125 .rteams{font-size:16px;flex:1;min-width:145px}
.r125 .rblank{padding:10px 0}
.r125 .rblank button{margin-top:10px;color:var(--oro)}
.r125 .rhead .rrow{gap:6px}
</style>`;
function game(g,now){
 const s=g.sample,f=g.final_score,b=g.signal;
 const old=!g.last_ok||now-Date.parse(g.last_ok)>90000;
 const active=!f&&s&&s.minute&&!old;
 const score=f?f.join(' – '):s&&!old?s.home+' – '+s.away:'';
 const status=f?'Finale':now<Date.parse(g.kick)?'In programma':old&&s?'Dati scaduti':g.state||'In attesa';
 const fields=active&&s.homeStats&&s.awayStats;
 let result='';
 if(b&&f)result=f[0]<b.home||f[1]<b.away?'Esito da verificare':f[0]+f[1]>b.home+b.away?'Altro gol dopo il segnale':'Nessun altro gol';
 return '<article class="rgame"><div class="rrow rmuted"><span>'+day(g.kick).slice(5).split('-').reverse().join('/')+' · '+clock(g.kick)+'</span><span>'+(active?s.minute+'′ · ':'')+esc(status)+'</span></div>'+
 '<div class="rrow"><strong class="rteams">'+esc(g.home)+' – '+esc(g.away)+'</strong><span class="rscore">'+score+'</span></div>'+
 (fields?'<p>Tiri '+s.homeStats.totalShots+'–'+s.awayStats.totalShots+' · In porta '+s.homeStats.shotsOnTarget+'–'+s.awayStats.shotsOnTarget+'</p>':'')+
 (b?'<div class="rsignal"><b>'+b.minute+'′ · '+b.home+'–'+b.away+' · '+esc(g[b.side])+'</b><p>Dal '+b.start+'′ al '+b.minute+'′ ha fatto '+b.shots+' tiri, di cui '+b.target+' in porta.</p>'+(result?'<p><b>'+result+'</b></p>':'')+'</div>':'')+
 '<p class="rmuted">Sotto lente · '+esc(g.watch.join(' / '))+(f?' · '+(g.samples||0)+(g.samples===1?' lettura completa':' letture complete'):g.last_ok?' · Dati delle '+clock(g.last_ok):'')+'</p></article>';
}
function render(d){
 const now=Date.parse(d.now);
 const past=g=>g.final_score||g.state==='Finale da verificare';
 const live=d.games.filter(g=>!past(g)).sort((a,b)=>Date.parse(a.kick)-Date.parse(b.kick));
 const archive=d.games.filter(past),n=archive.filter(g=>g.signal).length;
 return style+'<section class="rhead"><div class="rrow"><div><div class="rlabel">SHADOW · 0 €</div><div class="rtitle">Live Radar</div></div>'+
 '<button data-bell aria-pressed="'+d.bell+'" aria-label="Avvisi Radar">'+icon+(d.bell?'Avvisi attivi':'Avvisi spenti')+'</button></div>'+
 '<progress max="200" value="'+Math.min(200,d.count)+'" aria-label="Partite osservate"></progress><p>'+d.count+' / 200 gare osservate · Solo simulazione</p>'+
 (!d.device?'<p>Per ricevere gli avvisi, attiva le notifiche in Dati.</p>':'')+'</section>'+
 '<section><div class="rrow"><b>Sotto lente · '+live.length+'</b><button data-refresh>↻ Aggiorna</button></div>'+
 (live.length?live.map(g=>game(g,now)).join(''):'<div class="rblank"><b>Nessuna gara in attesa</b><p>Il Radar segue le partite che aggiungi in Oggi, comprese le PASS. Non serve una schedina.</p><button data-go>Apri Oggi →</button></div>')+
 '<p class="rmuted">ESPN · Controllo app alle '+clock(d.now)+'</p></section>'+
 '<details data-history><summary>Archivio · '+archive.length+(archive.length===1?' gara':' gare')+' · '+n+(n===1?' segnale':' segnali')+'</summary>'+
 (archive.length?archive.map(g=>game(g,now)).join(''):'<p>Qui troverai le gare concluse, anche quelle senza segnale.</p>')+'</details>'+
 '<details data-rules><summary>Come funziona il Radar</summary><p>B1 · Tra il 15′ e l’80′ cerchiamo almeno 3 tiri della stessa squadra, di cui 2 in porta, in circa 10 minuti dello stesso tempo, senza gol né espulsioni.</p><p>Registriamo se arriva un altro gol di una delle due squadre. Il conteggio include le gare concluse con almeno una lettura completa.</p><p>Un avviso per gara, massimo tre al giorno. La campanella vale per i dispositivi iscritti. Gli avvisi gol restano separati.</p><p>Le statistiche possono arrivare in ritardo. Quote, valore e rendimento non sono calcolati.</p></details>';
}
function mount(db,user,go){
 const el=document.createElement('div');el.className='r125';
 if(!db||!user){el.textContent='Accedi al cloud da Dati per vedere il Radar.';return el}
 let busy=false,timer;
 async function refresh(bell=null){
  if(busy)return;
  clearTimeout(timer);
  if(!el.isConnected)return;
  if(document.hidden&&bell===null){timer=setTimeout(()=>refresh(),10000);return}
  busy=true;
  const opens=[...el.querySelectorAll('details[open]')].map(e=>e.hasAttribute('data-history')?'data-history':'data-rules');
  el.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
   const {data,error}=await db.rpc('radar125',{bell_on:bell});
   if(error||!data)throw Error();
   if(!el.isConnected)return;
   el.innerHTML=render(data);
   opens.forEach(k=>el.querySelector('['+k+']').open=true);
   el.querySelector('[data-bell]').onclick=()=>refresh(!data.bell);
   const more=el.querySelector('[data-go]');if(more)more.onclick=go;
  }catch{
   el.innerHTML=style+'<section>Radar non disponibile. Controlla la connessione e l’accesso.<p><button data-refresh>Riprova</button></p></section>';
  }finally{
   busy=false;
   if(el.isConnected){el.querySelector('[data-refresh]').onclick=()=>refresh();timer=setTimeout(()=>refresh(),30000)}
  }
 }
 el.textContent='Caricamento Radar…';timer=setTimeout(()=>refresh(),0);return el;
}
window.Radar125={mount};
})();
