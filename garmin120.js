(()=>{
'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'), num=(v,n=2)=>Number.isFinite(v)?v.toFixed(n).replace('.',','):'N/D', pct=p=>Number.isFinite(p)?num(p*100,1)+'%':'N/D', tz='Europe/Rome',
day=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:tz}), time=t=>t?new Date(t).toLocaleTimeString('it-IT',{timeZone:tz}):'N/D',date=t=>t?day(t)+' · '+time(t):'N/D',
card=x=>'<section class="gcard">'+x+'</section>', line=(a,b)=>'<div class="grow"><span>'+a+'</span><b>'+b+'</b></div>', sub=x=>'<div class="gsub">'+x+'</div>',
lamp=(a,v)=>'<span class="glamp"><i style="background:'+['#ff8088','#f5bf63','#54dfaf'][v]+'"></i>'+a+'</span>',
fold=(a,b,o=false)=>'<details '+(o?'open':'')+'><summary>'+a+'</summary>'+b+'</details>',
buttons=(a,b)=>'<button type="button" class="chip" data-g="'+a+'">'+b+'</button>',
pick=(a,x)=>'<select aria-label="'+a+'" data-filter="'+a+'"><option value="">'+a+'</option>'+[...new Set(x.filter(Boolean))].sort().map(k=>'<option>'+esc(k)+'</option>').join('')+'</select>';
function result(s,k){
 if(!s)return null;
 let [a,b]=s,v={'1':a>b,'X':a===b,'2':a<b,Goal:a*b>0,'No Goal':a*b===0,'Over 2,5':a+b>2,'Under 2,5':a+b<3};
 return Object.hasOwn(v,k)?+v[k]:null
}
function benchmark(i,k){
 const n=['1','X','2'].indexOf(k);
 return i.pin&&n>=0?(1/i.pin[n])/i.pin.reduce((a,b)=>a+1/b,0):null
}
function prices(g,r){return [...(r.quote?[{price:r.quote,stamp:r.quote_at,note:'Prima lettura'}]:[]),...(g.obs||[]).filter(o=>o.market===r.market)]}
function why(g,r){
 if(g.info.manual)return 'Osservazione manuale';
 if(g.home==='Manchester United'&&r.market==='2')return 'Forte distanza tra stima e mercato sul Sunderland';
 if(g.home==='Aston Villa'&&r.market==='1')return 'Vantaggio iniziale fragile';
 if(!r.elo)return 'Solo DC al congelamento sui gol. xG successivo';
 return 'PASS di giornata · Pinnacle non simultaneo. Motivo specifico N/D'
}
function plot(a){
 if(a.length<2)return '';
 let p=a.map(o=>o.price),lo=Math.min(...p),hi=Math.max(...p),pts=p.map((v,i)=>[12+276*i/(p.length-1),hi===lo?26:44-36*(v-lo)/(hi-lo)]);
 return '<svg viewBox="0 0 300 54" width="100%" role="img" aria-label="Sportium in ordine di lettura"><path d="M10 45H290" stroke="#50627a"/><polyline fill="none" stroke="#edbf5c" stroke-width="2" points="'+pts.join(' ')+'"/>'+pts.map(([x,y])=>'<circle fill="#edbf5c" r="4" cx="'+x+'" cy="'+y+'"/>').join('')+'</svg>'
}
function market(g,r,compact=false){
 let i=g.info,k=r.market,p=prices(g,r),q=p.at(-1)?.price,b=benchmark(i,k);
 const body= plot(p)+p.map((o,n)=>line('Sportium '+time(o.stamp),odd(o.price)+(n?'  Δ '+odd(o.price-p[n-1].price):''))+sub(esc(o.note))).join('')+
 (i.manual?'':sub('Stime iniziali · '+time(i.freeze))+[['Dixon-Coles',r.dc],['Elo',r.elo],['xG · simulazione '+time(i.revision),r.xg]].filter(x=>x[1]).map(([a,v])=>line(a+' · '+pct(v),'equa '+num(1/v))+sub('Vantaggio teorico a stima fissa '+num(100*(v-1/q),1)+' punti'+' · EV '+pct(v*q-1))).join('')+
 (b?line('Pinnacle senza margine · '+i.pinDate,pct(b)+' · equa '+num(1/b)):'')+sub('Accordo modelli nel ricalcolo · '+esc(r.consensus)))+
 sub(why(g,r));
 return compact?body:fold(esc(k)+' · '+num(q)+(i.watch.includes(k)?'  ◉':'')+' · '+(i.manual?'Da verificare':i.watch.includes(k)&&(!state(g).valid||state(g).decision.market===k)?state(g).verdict:'PASS'),body+(i.watch.includes(k)?'':editor(g,r)),false)
}
function quality(g){
 let i=g.info,r=i.rows,a=r.flatMap(x=>prices(g,x)),f=a.sort((a,b)=>Date.parse(b.stamp)-Date.parse(a.stamp))[0],l=g.logs?.at(-1);
 return '<div class="glights">'+lamp('DC',r.some(x=>x.dc)?2:0)+lamp('Elo 1X2',r.some(x=>x.elo)?2:0)+lamp('xG '+(i.revision?'post quota':''),i.revision?1:0)+lamp('Sportium '+time(f?.stamp),!f?0:Date.now()-Date.parse(f.stamp)<300000?2:1)+lamp('Pinnacle '+(i.pinDate||'N/D'),i.pin?1:0)+lamp('Veggente',i.ve?2:0)+lamp('Cassandra',i.ca?2:0)+lamp('Formazioni',l?.msg?.includes('22 titolari')?2:0)+'</div>'
}
function game(g,watch){
 let i=g.info;
 return card(fold(time(g.kick).slice(0,5)+' · '+esc(g.home+' – '+g.away)+(g.score?' · '+g.score.join('–'):'')+
 sub(esc(g.league)+' · '+(i.manual?'Da verificare':i.watch.length?state(g).verdict:'PASS')+(i.watch.length?' · sotto lente '+esc(i.watch.join(', ')):'')),
 (i.watch.length?report(g):'')+checks(g)+
 i.rows.filter(r=>!watch||i.watch.includes(r.market)).map(r=>market(g,r)).join(''),watch))
}
function rows(d){
 let out=(d.history||[]).flatMap(h=>h.righe.map(r=>({...r,data:h.data,tipo:h.tipo})));
 for(let g of d.games||[])if(!g.info.manual)for(let r of g.info.rows){
 let k=r.market,m=r.elo?'1X2 · '+k:k,dt=day(g.kick),gara=g.home+'–'+g.away;
 if(out.some(a=>a.data===dt&&a.gara===gara&&a.mercato===m))continue;
 out.push({data:dt,gara,lega:g.league,mercato:m,p:[r.dc,null,r.elo,benchmark(g.info,k)],esito:result(g.score,k),giudizio:g.info.watch.includes(k)&&state(g).valid&&state(g).decision.market===k?'VALIDATA':'PASS',tipo:'Prepartita',reason:why(g,r),score:g.score?.join('–'),source:[g.info.ve===k?'Veggente':'',g.info.ca===k?'Cassandra':''].filter(Boolean).join(' + ')})
 }
 return out.sort((a,b)=>b.data.localeCompare(a.data))
}
function stats(a){
 let f=a.filter(r=>r.tipo==='Prepartita'&&[0,1].includes(r.esito)),avg=x=>x.reduce((s,v)=>s+v,0)/x.length;
 return sub('Solo prepartita con esito · esclusi ricostruzioni e xG tardivi. Brier più basso indica minore errore. Campioni diversi non sono direttamente confrontabili.')+
 ['Dixon-Coles','xG','Elo','Pinnacle senza margine¹'].map((name,i)=>{
 let b=f.filter(r=>Number.isFinite(r.p?.[i])),n=b.length;
 return card(line(name,n+' esiti')+(n?line('Brier',num(avg(b.map(r=>(r.p[i]-r.esito)**2)),3))+line('Stima media / osservata',pct(avg(b.map(r=>r.p[i])))+' / '+pct(avg(b.map(r=>r.esito))))+
 fold('Calibrazione per fascia',[0,.2,.4,.6,.8].map(t=>{let v=b.filter(r=>r.p[i]>=t&&r.p[i]<(t===.8?1.01:t+.2-1e-10));return v.length?line(Math.round(t*100)+'–'+Math.round(t*100+20)+'% · '+v.length,pct(avg(v.map(r=>r.p[i])))+' / '+pct(avg(v.map(r=>r.esito)))):''}).join('')):sub('Campione N/D')))
 }).join('')+sub('¹ Terne storiche indicizzate, non simultanee. Concordanza editoriale solo per indicazioni identiche al mercato.')+
 ['Veggente','Cassandra','Veggente + Cassandra'].map(s=>{let z=a.filter(r=>r.source?.includes(s)),b=z.filter(r=>[0,1].includes(r.esito));return line(s,z.length+' coincidenze · '+b.length+' esiti · '+pct(avg(b.map(r=>r.esito))))}).join('')
}
function api(d){
 return card(line('Quota API xG',d.quota?esc(d.quota.left+' / '+d.quota.max):'N/D')+sub('Ultimo residuo comunicato · '+date(d.quota?.at))+buttons('sync','Sincronizza ora')+sub('Aggiornamento incrementale · intervallo minimo 10 minuti, massimo 8 richieste per lega al giorno.'))+
 d.api.map(l=>{let a=Object.entries(l.counts||{});return card(line(esc(l.name),esc(l.status||'N/D'))+sub('Ultima richiesta '+date(l.at)+'<br>Conclusione '+date(l.done))+
 line('Gare con xG / fornitore',a.reduce((s,x)=>s+x[1],0)/2+' / '+(l.total??'N/D'))+((l.status==='partial'||l.status==='failed')?sub('Errore '+esc(l.stage||l.http||'dati incompleti')+' · mancanti '+(l.missing??'N/D')+' · nuovo tentativo consentito '+date(l.retry)):'')+fold(a.length+' squadre · copertura stagione',a.map(([k,n])=>line(esc(k),n)).join(''))) }).join('')
}
const watchForm=fold('Aggiungi gara sotto lente','<form data-act="watch">'+sub('Usa ID e nomi esatti ESPN. Ora italiana. Solo osservazione, nessuna puntata.')+'<select name="sport">'+Object.entries({'eng.1':'Premier League','ita.1':'Serie A','esp.1':'Liga','por.1':'Liga Portugal','ger.1':'Bundesliga','fra.1':'Ligue 1'}).map(([v,k])=>'<option value="'+v+'">'+k+'</option>').join('')+'</select>'+['eid','home','away','kick','market'].map((k,i)=>'<label>'+['ID evento ESPN','Casa','Trasferta','Inizio','Mercato'][i]+'<input required name="'+k+'" type="'+(i===3?'datetime-local':'text')+'"></label>').join('')+'<button class="secondario">Aggiungi</button></form>')
const odd=v=>num(v,Number.isFinite(v)&&Math.abs(v*100-Math.round(v*100))>1e-7?3:2);
function parseOdd(v){
 let s=v.trim().replace(',','.');
 return /^\d{1,5}(\.\d{1,3})?$/.test(s)&&+s>=1.001&&+s<=10000?+s:null
}
function movement(g,r){
 let p=prices(g,r),o=p.at(-1),prev=p.at(-2),delta=prev?+(o.price-prev.price).toFixed(3):0;
 let title=r.market==='1'?g.home+' vincente':r.market==='2'?g.away+' vincente':r.market==='X'?'Pareggio':r.market;
 return line(esc(title),prev?odd(prev.price)+' → '+odd(o.price):odd(o?.price))+
 sub(o?'Sportium · '+time(o.stamp)+(prev?' · '+(delta>0?'↑ +'+odd(delta):delta<0?'↓ '+odd(delta):'Invariata'):' · Prima lettura'):'Nessuna quota registrata')
}
function editor(g,r){
 if(g.score||Date.now()>=Date.parse(g.kick))return '';
 return '<form class="gquick" data-act="price"><input type="hidden" name="eid" value="'+esc(g.eid)+'"><input type="hidden" name="market" value="'+esc(r.market)+'"><input required inputmode="decimal" autocomplete="off" name="price" aria-label="Nuova quota Sportium '+esc(g.home+' '+r.market)+'" placeholder="Nuova quota"><button class="secondario">Salva quota</button><details><summary>Nota facoltativa</summary><input name="note" maxlength="200" aria-label="Nota"></details><small role="status"></small></form>'
}
function state(g){
 const i=g.info,rev=i.reviews||{},phase=rev['T−25']?'T−25':rev['T−60']?'T−60':null;
 const snapshot=rev[phase],decision=i.decisions?.[phase],final=phase==='T−25',missing=!final&&Date.now()>Date.parse(g.kick)-23*60000;
 const valid=!!(final&&decision?.validated===true&&decision.market&&decision.verdict==='VALIDATA');
 const verdict=valid?'VALIDATA':missing?'SOSPESA':decision?.verdict==='PASS'?'PASS':snapshot?.decision==='PASS'||i.initialVerdict==='PASS'?'PASS':'SOSPESA';
 return {phase,snapshot,decision,final,missing,valid,verdict}
}
function report(g){
 const i=g.info,{phase,snapshot,decision,final,missing,valid,verdict}=state(g);
 const stamp=snapshot?phase+' · '+time(snapshot.stamp).slice(0,5):'In attesa';
 let html=line(missing?'T−25 mancante':final?'Decisione finale':'Provvisoria',esc(verdict))+
 sub(stamp+(valid?' · '+esc(decision.market):'')+(snapshot?' · '+esc(snapshot.message):''))+
 sub(esc(decision?.reason||i.explanation||'Validazione non disponibile.'));
 if(snapshot){
 let prev=i.reviews['T−60'];
 html+=sub(Object.entries(snapshot.prices||{}).map(([m,o])=>{
 let before=final?prev?.prices?.[m]?.price:null;
 return esc(m)+' · '+(before?odd(before)+' → ':'')+odd(o.price)
 }).join(' / ')+' · quote nella finestra del controllo');
 }
 const alt=i.alternative,r=i.rows.find(x=>x.market===alt?.market);
 if(!valid&&alt&&r){
 const last=prices(g,r).at(-1),manual=alt.reported&&(!alt.added||Date.parse(last?.stamp)<Date.parse(alt.added)),q=manual?alt.reported:last?.price;
 const label=manual?'riferita da te, ora N/D':last?'ultima lettura '+time(last.stamp):'ora N/D';
 let comment=Number.isFinite(q)&&r.xg&&r.dc?(q*r.xg>1&&q*r.dc>1?'Prezzo sopra entrambe le eque.':q*r.dc>1||q*r.xg>1?'Solo una stima vede valore.':'Prezzo sotto o pari a entrambe le eque.'):'';
 html+='<aside class="galt">'+sub('ALTERNATIVA NON VALIDATA · 0 €')+line(esc(alt.market),odd(q))+sub(label+' · '+esc(alt.reason))+
 sub(comment+' Equa DC '+odd2(r.dc)+' · xG tardivo '+odd2(r.xg))+'</aside>';
 }
 if(final&&!valid)html+=sub('Nessuna nuova validazione · stime ferme al calcolo iniziale.');
 return '<div class="greview" data-review="'+esc(g.eid)+'">'+html+'</div>'
}
function odd2(p){return p?num(1/p):'N/D'}
function summary(w){
 const selected=w.filter(g=>state(g).valid),choice=selected.filter(g=>state(g).decision?.choice===true),done=w.filter(g=>state(g).final);
 return '<section class="gcard gchoice">'+line('Scelta di Garmin',choice.length===1?esc(choice[0].home+' · '+state(choice[0]).decision.market):'Nessuna')+
 sub('T−25 registrati '+done.length+'/'+w.length+' · '+selected.length+' validate · aggiornato '+time(Date.now()).slice(0,5))+'</section>'
}

function watchCard(g){
 let i=g.info,deadline=[60,25,2].map(n=>Date.parse(g.kick)-n*60000).find(t=>t>Date.now());
 let heading=line(time(g.kick).slice(0,5)+' · '+esc(g.league),g.score?g.score.join('–'):'')+'<h3>'+esc(g.home+' – '+g.away)+'</h3>';
 return card(heading+report(g)+i.rows.filter(r=>i.watch.includes(r.market)).map(r=>'<div class="gprice">'+movement(g,r)+editor(g,r)+fold('Storico e stime',market(g,r,true))+'</div>').join('')+
 (deadline?sub('Prossimo controllo · '+time(deadline).slice(0,5)):'')+fold('Controlli e fonti',checks(g)))
}
function home(d,today,watched,n,all){
 let dateLabel=new Date(d.day+'T12:00Z').toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long',timeZone:tz});
 return sub(esc(dateLabel)+' · Simulazione · 0 €')+
 (watched.length?summary(watched):'')+
 line('Sotto lente · '+n,buttons('refresh','Aggiorna'))+
 (watched.map(watchCard).join('')||sub('Nessun mercato sotto lente oggi.'))+
 fold('Tutte le gare · '+today.length,'<div class="gall">'+today.map(g=>game(g,false)).join('')+'</div>')+
 watchForm+all.filter(g=>day(g.kick)>d.day).map(g=>sub(day(g.kick))+watchCard(g)).join('')
}

function checks(g){let i=g.info;return quality(g)+sub('Veggente · '+esc(i.ve||'N/D')+'<br>Cassandra · '+esc(i.ca||'N/D'))+
 ['T−60','T−25','Chiusura'].map((ph,n)=>{
 let l=g.logs?.find(x=>x.phase===ph),t=Date.parse(g.kick)-[60,25,2][n]*60000;
 let obs=(g.obs||[]).filter(x=>Math.abs(Date.parse(x.stamp)-t)<120000);
 return i.watch.length?line(ph,time(t))+sub((l?time(l.at_time)+' · '+esc(l.msg||'In raccolta'):Date.now()>t+120000?'Controllo N/D':'Previsto')+' · '+(obs.length?obs.map(x=>esc(x.market)+' @ '+num(x.price)).join(', '):'quota N/D')):''
 }).join('')+sub('Stime iniziali conservate · '+esc(state(g).verdict))}
function mount({db,uid,view,go}){
 let el=document.createElement('div');el.className='pag g118';
 if(!db||!uid){el.innerHTML=card('Accedi da Dati per visualizzare Garmin.');return el}
 let rpc=async(action='read',payload={})=>{let {data,error}=await db.rpc('garmin118',{action,payload});if(error)throw Error(error.message);return data};
 let version=0;
 async function refresh(message=''){
 let current=++version;
 el.innerHTML=sub('Caricamento Garmin…');
 try{
 let d=await rpc(),all=d.games||[],today=all.filter(g=>day(g.kick)===d.day),watched=today.filter(g=>g.info.watch.length),n=watched.reduce((s,g)=>s+g.info.watch.length,0),main='';
 let header='<div class="grow"><strong>'+({oggi:'Oggi',analisi:'Integrità delle fonti',monitor:'Monitoraggio',archivio:'Archivio PASS',modelli:'Precisione dei modelli',api:'Stato API xG'})[view]+'</strong>'+buttons('refresh','Aggiorna')+'</div>';
 let legend=sub('Verde · disponibile. Ambra · parziale, differito o quota oltre 5 minuti. Rosso · dato assente. Freschezza per ultima lettura della gara.');
 if(view==='api')main=api(d);
 else if(view==='archivio'||view==='modelli'){
 let a=rows(d).filter(r=>view==='modelli'||r.giudizio==='PASS');
 main='<div class="gfilters">'+pick('Campionato',a.map(r=>r.lega))+pick('Mercato',a.map(r=>r.mercato))+pick('Data',a.map(r=>r.data))+'</div><div class="gres"></div>';
 if(view==='archivio')main+=fold('Cronologia delle gare',all.map(g=>sub(day(g.kick))+game(g,false)).join(''));
 }else if(view==='analisi')main=fold(today.length+' gare registrate · controlla le fonti',legend+today.map(g=>card(esc(g.home+' – '+g.away)+quality(g))).join('')+buttons('api','Stato API'));
 else {header='';main=home(d,today,watched,n,all)}
 if(current!==version)return;
 el.innerHTML=header+sub(esc(message))+main;
 if(el.querySelector('.gres')){
 let filter=()=>{let [l,m,t]=Array.from(el.querySelectorAll('select[data-filter]'),x=>x.value),a=rows(d).filter(r=>(view==='modelli'||r.giudizio==='PASS')&&(!l||r.lega===l)&&(!m||r.mercato===m)&&(!t||r.data===t));
 el.querySelector('.gres').innerHTML=view==='modelli'?stats(a):sub(a.length+' PASS · esito riferito al mercato osservato')+a.map(r=>card(sub(esc(r.data+' · '+r.lega+' · '+r.tipo))+line(esc(r.gara),esc(r.score||''))+line(esc(r.mercato),r.esito===1?'Verificato':r.esito===0?'Non verificato':'Esito N/D')+sub(esc(r.reason||'Motivo non registrato')))).join('')};
 el.onchange=filter;filter()
 }
 }catch(e){el.innerHTML=card('Garmin non disponibile · '+esc(e.message)+buttons('refresh','Riprova'))}
 }
 async function send(a,p,b){
 if(a==='price'){
 let f=b.form,msg=f.querySelector('small'),v=parseOdd(p.price);
 if(!v){msg.textContent='Inserisci una quota maggiore di 1, con massimo 3 decimali.';return}
 let target=f.closest('.gprice'),input=f.elements.price;
 b.disabled=input.disabled=true;msg.textContent='Salvataggio…';
 try{
 await rpc(a,{...p,price:String(v)});
 input.value='';f.elements.note.value='';msg.textContent='Quota salvata.';
 if(!target){await refresh('Quota salvata.');return}
 try{
 let d=await rpc(),g=d.games.find(x=>x.eid===p.eid);
 let cardNode=target.closest('.gcard'),j=[...cardNode.querySelectorAll('.gprice')].indexOf(target);
 let tmp=document.createElement('div');tmp.innerHTML=watchCard(g);
 let fresh=tmp.querySelectorAll('.gprice')[j];
 fresh.querySelector('small').textContent='Quota salvata';
 target.replaceWith(fresh);
 cardNode.querySelector('.greview').outerHTML=report(g);
 let list=el.querySelector('.gall');
 if(list)list.innerHTML=d.games.filter(x=>day(x.kick)===d.day).map(x=>game(x,false)).join('');
 }catch{msg.textContent='Salvata. Aggiorna per vedere lo storico.'}
 }catch(e){msg.textContent=e.message}
 finally{b.disabled=input.disabled=false}
 return
 }
 b.disabled=true;
 try{let v=await rpc(a,p);await refresh(a==='sync'?(v?v+' leghe in coda. Aggiorna tra due minuti.':'Nessuna richiesta inviata. Verifica intervallo, limiti o richieste in corso.'):'Osservazione salvata.')}
 catch(e){b.disabled=false;b.after(document.createTextNode(' '+e.message))}
 }
 el.onclick=e=>{let a=e.target.dataset.g;if(a==='refresh')refresh();else if(a==='sync')send(a,{},e.target);else if(a)go(a)};
 el.onsubmit=e=>{e.preventDefault();let f=e.target,p=Object.fromEntries(new FormData(f));if(p.sport)p.league=f.elements.sport.selectedOptions[0].text;send(f.dataset.act,p,f.querySelector('button'))};
 if((view==='oggi'||view==='monitor')&&typeof window.setInterval==='function'){
 let busy=false;
 const timer=window.setInterval(async()=>{
 if(!el.isConnected){window.clearInterval(timer);return}
 if(busy||document.hidden||el.querySelector('form :disabled'))return;
 busy=true;let id=version;
 try{
 const d=await rpc();if(id!==version||el.querySelector('form :disabled'))return;
 const w=(d.games||[]).filter(g=>day(g.kick)===d.day&&g.info.watch.length);
 let box=el.querySelector('.gchoice');if(box&&w.length)box.outerHTML=summary(w);
 el.querySelectorAll('.gprice').forEach(node=>{
 const form=node.querySelector('form');
 if(!form)return;
 const g=d.games?.find(x=>x.eid===form.elements.eid.value);
 if(g&&Date.parse(g.kick)<=Date.now())form.remove()
 });
 el.querySelectorAll('[data-review]').forEach(node=>{
 const g=d.games?.find(x=>x.eid===node.dataset.review);if(g)node.outerHTML=report(g)
 })
 }catch{let box=el.querySelector('.gchoice');if(box)box.innerHTML=sub('Aggiornamento non disponibile · riprova')}
 finally{busy=false}
 },60000)
 }
 refresh();return el
}
window.Garmin120={mount}
})();