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
 return compact?body:fold(esc(k)+' · '+num(q)+(i.watch.includes(k)?'  ◉':'')+' · '+(i.manual?'Da verificare':i.watch.includes(k)&&state(g).valid&&state(g).decision.market===k?'Validata':'PASS'),body+(i.watch.includes(k)?'':editor(g,r)),false)
}
function quality(g){
 let i=g.info,r=i.rows,a=r.flatMap(x=>prices(g,x)),f=a.sort((a,b)=>Date.parse(b.stamp)-Date.parse(a.stamp))[0],l=g.logs?.at(-1);
 return '<div class="glights">'+lamp('DC',r.some(x=>x.dc)?2:0)+lamp('Elo 1X2',r.some(x=>x.elo)?2:0)+lamp('xG '+(i.revision?'post quota':''),i.revision?1:0)+lamp('Sportium '+time(f?.stamp),!f?0:Date.now()-Date.parse(f.stamp)<300000?2:1)+lamp('Pinnacle '+(i.pinDate||'N/D'),i.pin?1:0)+lamp('Veggente',i.ve?2:0)+lamp('Cassandra',i.ca?2:0)+lamp('Formazioni',l?.msg?.includes('22 titolari')?2:0)+'</div>'
}
function game(g,watch){
 let i=g.info;
 return card(fold(time(g.kick).slice(0,5)+' · '+esc(g.home+' – '+g.away)+(g.score?' · '+g.score.join('–'):'')+
 sub(esc(g.league)+' · '+(i.manual?'Da verificare':i.watch.length?state(g).verdict:'PASS')),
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
const competitions={"eng.1":"Premier League","ita.1":"Serie A","por.1":"Liga Portugal","ita.2":"Serie B","esp.1":"LaLiga","ger.1":"Bundesliga","fra.1":"Ligue 1","ned.1":"Eredivisie","eng.2":"Championship","bel.1":"First Division A","tur.1":"Super Lig","esp.2":"LaLiga2","ger.2":"2. Bundesliga","fra.2":"Ligue 2"};
const labels124={'LaLiga':'La Liga','LaLiga2':'La Liga 2','First Division A':'Belgio · Pro League','Super Lig':'Turchia · Süper Lig','Championship':'Inghilterra · Championship','Serie B':'Italia · Serie B','Bundesliga':'Germania · Bundesliga'};
function leagueLabel(k){return labels124[k]||k}
function api(d){
 const leagues=d.api.filter(l=>l.enabled!==false).sort((a,b)=>a.name.localeCompare(b.name,'it'));
 const count=l=>Object.values(l.counts||{}).reduce((s,x)=>s+x,0)/2;
 const ready=leagues.filter(l=>l.status==='complete'&&l.total>0&&count(l)===l.total);
 const labels={complete:'Completa',partial:'Parziale',pending:'In corso',failed:'Errore'};
 return card(line('Quota API xG',d.quota?esc(d.quota.left+' / '+d.quota.max):'N/D')+sub('Ultimo residuo comunicato · '+date(d.quota?.at))+line('Copertura stagione in corso',ready.length+' / '+leagues.length)+line('Gare con xG',leagues.reduce((s,l)=>s+count(l),0))+buttons('sync','Sincronizza ora')+sub('Aggiornamento incrementale · intervallo minimo 10 minuti, massimo 8 richieste per lega al giorno.'))+
 leagues.map(l=>{let a=Object.entries(l.counts||{});let state=l.status==='complete'&&count(l)!==l.total?'Da verificare':labels[l.status]||'N/D';
 return card(fold(esc(leagueLabel(l.name))+' · '+count(l)+' / '+(l.total??'N/D'),
 line('Sincronizzazione',state)+sub('Ultima richiesta '+date(l.at)+'<br>Conclusione '+date(l.done))+
 line('Storico xG 2025/26',(l.archive25??'N/D')+(l.total25?' / '+l.total25:''))+
 ((l.status==='partial'||l.status==='failed')?sub('Errore '+esc(l.stage||l.http||'dati incompleti')+' · mancanti '+(l.missing??'N/D')+' · nuovo tentativo consentito '+date(l.retry)):'')+fold(a.length+' squadre · stagione corrente',a.map(([k,n])=>line(esc(k),n)).join('')),state!=='Completa')) }).join('')
}
const watchForm=fold('Aggiungi gara sotto lente','<form data-act="watch">'+sub('Usa ID e nomi esatti ESPN. Ora italiana. Solo osservazione, nessuna puntata.')+'<select name="sport">'+Object.entries(competitions).map(([v,k])=>'<option value="'+v+'">'+k+'</option>').join('')+'</select>'+['eid','home','away','kick','market'].map((k,i)=>'<label>'+['ID evento ESPN','Casa','Trasferta','Inizio','Mercato'][i]+'<input required name="'+k+'" type="'+(i===3?'datetime-local':'text')+'"></label>').join('')+'<button class="secondario">Aggiungi</button></form>')
const odd=v=>num(v,Number.isFinite(v)&&Math.abs(v*100-Math.round(v*100))>1e-7?3:2);
function parseOdd(v){
 let s=v.trim().replace(',','.');
 return /^\d{1,5}(\.\d{1,3})?$/.test(s)&&+s>=1.001&&+s<=10000?+s:null
}
function movement(g,r){
 let p=prices(g,r),o=p.at(-1),prev=p.at(-2),delta=prev?+(o.price-prev.price).toFixed(3):0;
 let title=r.market==='1'?g.home+' vincente':r.market==='2'?g.away+' vincente':r.market==='X'?'Pareggio':r.market;
 return line(esc(title),prev?odd(p[0].price)+' → '+odd(o.price):odd(o?.price))+
 sub(o?(prev?'Iniziale → ultima · ':'')+'Sportium · '+time(o.stamp)+(prev?' · ultima variazione '+(delta>0?'↑ +'+odd(delta):delta<0?'↓ '+odd(delta):'Invariata'):' · Prima lettura'):'Nessuna quota registrata')
}
function editor(g,r){
 if(g.score||Date.now()>=Date.parse(g.kick))return '';
 return '<form class="gquick" data-act="price"><input type="hidden" name="eid" value="'+esc(g.eid)+'"><input type="hidden" name="market" value="'+esc(r.market)+'"><input required inputmode="decimal" autocomplete="off" name="price" aria-label="Nuova quota Sportium '+esc(g.home+' '+r.market)+'" placeholder="Nuova quota"><button class="secondario">Salva quota</button><details><summary>Nota facoltativa</summary><input name="note" maxlength="200" aria-label="Nota"></details><small role="status"></small></form>'
}
function state(g){
 const i=g.info,rev=i.reviews||{},phase=rev['T−25']?'T−25':rev['T−60']?'T−60':null;
 const snapshot=rev[phase],decision=i.decisions?.[phase],final=phase==='T−25',missing=!final&&Date.now()>Date.parse(g.kick)-23*60000;
 const valid=!!(final&&decision?.validated===true&&i.rows.some(r=>r.market===decision.market)&&decision.verdict==='VALIDATA');
 const reviewed=valid||!!(final&&decision?.verdict==='PASS'&&decision.reason);
 return {phase,snapshot,decision,final,missing,valid,reviewed,verdict:valid?decision.market:'PASS'}
}
function report(g){
 const {phase,snapshot,decision,final,missing,valid,reviewed,verdict}=state(g);
 const label=reviewed?'Decisione finale':final?'Indicazione iniziale':'Indicazione provvisoria';
 const name=valid?({'1':g.home+' vincente','2':g.away+' vincente','X':'Pareggio'}[verdict]||verdict):'PASS';
 const status=missing?'Controllo T−25 mancante':snapshot?phase+' · '+time(snapshot.stamp).slice(0,5)+(final&&!reviewed?' · Nessuna rivalutazione registrata':''):'In attesa dei controlli';
 const why=reviewed?decision.reason:g.info.explanation;
 return '<div class="greview" data-review="'+esc(g.eid)+'">'+sub(label+' · '+status)+(why?sub(esc(why)):'')+'</div>'
}
function pickName(g){
 const s=state(g);
 return s.valid?({'1':g.home+' vincente','2':g.away+' vincente','X':'Pareggio'}[s.verdict]||s.verdict):'PASS'
}
function light(g){
 const s=state(g);
 if(s.reviewed)return [2,'Analisi completata'];
 if(s.final||s.missing||g.score||Date.now()>=Date.parse(g.kick))return [0,s.final?'Rivalutazione assente':'Dati insufficienti'];
 return [1,s.snapshot?.message?.includes('22 titolari')?'In attesa del T−25':'In attesa delle formazioni']
}
function summary(w){
 const validated=w.filter(g=>state(g).valid);
 const choice=validated.length===1?validated:validated.filter(g=>state(g).decision?.choice===true);
 const current=choice.length===1?choice[0]:null;
 const lights=w.map(light),level=w.length?Math.min(...lights.map(x=>x[0])):0;
 const label=w.length?(lights.every(x=>x[1]===lights[0][1])?lights[0][1]:level===0?'Dati incompleti':'Controlli in corso'):'Nessuna gara sotto lente';
 const title=current?esc(current.home+' – '+current.away)+' · '+esc(pickName(current)):validated.length?'Nessuna scelta unica':'Nessuna selezione validata';
 return '<section class="gchoice" aria-live="polite"><div class="gstar">★ La scelta di Garmin</div><b>'+title+'</b>'+lamp(label,level)+'</section>'
}
function heading(g){

 const score=g.score?' · '+g.score.join('–'):'';
 return '<span class="gmatch" data-head="'+esc(g.eid)+'"><span><small>'+time(g.kick).slice(0,5)+score+' · '+esc(g.league)+'</small><span>'+esc(g.home+' – '+g.away)+'</span></span><b>'+esc(pickName(g))+'</b></span>'
}
function nextCheck(g){
 const t=[60,25,2].map(n=>Date.parse(g.kick)-n*60000).find(v=>v>Date.now());
 return '<div data-next="'+esc(g.eid)+'">'+(t&&!g.score?sub('Prossimo controllo · '+time(t).slice(0,5)):'')+'</div>'
}
function watchCard(g){
 const i=g.info;
 return '<details class="gcard gfixture"><summary>'+heading(g)+'</summary>'+report(g)+nextCheck(g)+
 i.rows.filter(r=>i.watch.includes(r.market)).map(r=>'<div class="gprice">'+movement(g,r)+editor(g,r)+fold('Grafico e stime',market(g,r,true))+'</div>').join('')+
 fold('Controlli e fonti',checks(g))+'</details>'
}
function home(d,today,watched,n,all){
 const dateLabel=new Date(d.day+'T12:00Z').toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long',timeZone:tz});
 const future=all.filter(g=>day(g.kick)>d.day);
 return '<div class="gday">'+sub(esc(dateLabel)+' · Simulazione 0 €')+buttons('refresh','Aggiorna')+'</div>'+
 summary(watched)+(watched.length?'<h3 class="gwatch">Sotto lente</h3>'+watched.map(watchCard).join(''):'')+
 fold('Tutte le gare · '+today.length,'<div class="gall">'+today.map(g=>game(g,false)).join('')+'</div>')+
 (future.length?fold('Prossime gare · '+future.length,future.map(g=>sub(day(g.kick))+watchCard(g)).join('')):'')+watchForm
}
function checks(g){let i=g.info;return quality(g)+sub('Veggente · '+esc(i.ve||'N/D')+'<br>Cassandra · '+esc(i.ca||'N/D'))+
 ['T−60','T−25','Chiusura'].map((ph,n)=>{
 let l=g.logs?.find(x=>x.phase===ph),t=Date.parse(g.kick)-[60,25,2][n]*60000;
 let obs=(g.obs||[]).filter(x=>Math.abs(Date.parse(x.stamp)-t)<120000);
 return i.watch.length?line(ph,time(t))+sub((l?time(l.at_time)+' · '+esc(l.msg||'In raccolta'):Date.now()>t+120000?'Controllo N/D':'Previsto')+' · '+(obs.length?obs.map(x=>esc(x.market)+' @ '+num(x.price)).join(', '):'quota N/D')):''
 }).join('')+sub('Stime iniziali conservate · '+esc(state(g).verdict))}
function score60(score,market){
 if(!Array.isArray(score)||score.length!==2||!score.every(x=>Number.isInteger(x)&&x>=0))return null;
 let n=score[0]+score[1];
 if(market==='Over 1,5')return +(n>=2);
 if(market==='Multigol 2–4')return +(n>=2&&n<=4);
 return result(score,market)
}
function metrics60(rows,key){
 const mean=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
 const picks=rows.filter(g=>g[key]&&g[key]!=='PASS'),returns=[],clv=[],probs=[],out=[];
 for(const g of picks){
 const k=g[key],q=g.evidence.prices[k],y=score60(g.score,k),close=g.closing?.[k];
 if(y===null||!(q>1))continue;
 returns.push(y*q-1);
 if(close>1)clv.push(q/close-1);
 const ps=g.estimates[k].filter(Number.isFinite);
 probs.push(Math.min(...ps));out.push(y)
 }
 return {n:picks.length,wins:out.reduce((s,n)=>s+n,0),roi:mean(returns),clv:mean(clv),nc:clv.length,
 brier:mean(probs.map((p,i)=>(p-out[i])**2)),avg:mean(probs),seen:mean(out)}
}
function dashboard60(data,limit=200){
 const compared=data.filter(g=>g.compared&&g.v5&&g.v6);
 const finished=compared.filter(g=>score60(g.score,'1')!==null).slice(0,limit);
 const n=finished.length;
 const overall=compared.filter(g=>score60(g.score,'1')!==null).length;
 const detailsByLeague=Object.values(competitions).map(name=>{
 let cases=finished.filter(g=>g.league===name);
 if(!cases.length)return line(esc(leagueLabel(name)),'0 gare');
 return fold(esc(leagueLabel(name))+' · '+cases.length+' gare', ['v5','v6'].map((key,i)=>{
 let m=metrics60(cases,key);
 return line(i?'6.0':'5.0',m.n+' selezioni · '+pct(m.roi))+sub('Brier '+num(m.brier,3)+' · esiti positivi '+m.wins+' su '+m.n)
 }).join(''))
 }).join('');
 const panels=['v5','v6'].map((key,i)=>{
 let m=metrics60(finished,key);
 return fold(i?'6.0 · Simulazione':'5.0 · Riferimento',
 line('Selezioni / PASS',m.n+' / '+(n-m.n))+line('Esiti positivi',m.wins+' su '+m.n)+line('Rendimento simulato',pct(m.roi))+line('Prezzo vs chiusura · '+m.nc,pct(m.clv))+line('Brier sulle scelte',num(m.brier,3))+line('Stima / frequenza',pct(m.avg)+' / '+pct(m.seen)),false)
 }).join('');
 const pending=data.length-compared.length;
 const detail=data.slice().reverse().map(g=>fold(esc(g.home+' – '+g.away)+' · '+(g.score?g.score.join('–'):'in attesa'),
 sub(esc(g.league)+' · '+date(g.kick))+line('Congelata',date(g.frozen))+line('Gare storiche',g.sample)+line('Scenario prequote',esc(g.scenario||'Nessuno'))+
 line('5.0',esc(g.v5||'N/D'))+line('6.0',esc(g.v6||'N/D'))+sub(esc(g.why||'Seconda fase non acquisita'))+
 (g.compared?sub('Confronto '+date(g.compared)+' · chiusura '+date(g.closed)):'')+
 Object.entries(g.estimates).map(([k,p])=>line(esc(k),p.filter(Number.isFinite).map(pct).join(' / '))).join('')+sub('Ordine delle stime · DC, xG, Elo se pertinente'))).join('');
 return card(line('Garmin 5.0 / 6.0','0 €')+sub('Esperimento separato · nessun effetto su Oggi o Cassa')+
 line('Gare concluse comuni',n+' / '+limit)+'<progress max="'+limit+'" value="'+n+'" style="width:100%;accent-color:var(--oro)"></progress>'+
 sub('Solo congelate '+pending+' · in attesa di risultato '+(compared.length-overall))+
 fold('Campionati e traguardi',sub('Gare concluse comuni · '+overall+' · rendimento simulato sulle selezioni')+'<select aria-label="Campione del confronto" data-checkpoint>'+[200,500,1000,2000].map(k=>'<option value="'+k+'" '+(limit===k?'selected':'')+'>Prime '+k+' gare</option>').join('')+'</select>'+detailsByLeague)+
 (n?panels:sub('In attesa di gare con stime congelate prima dei prezzi, due decisioni ed esito verificato.'))+
 (data.length?fold('Registro del test · '+data.length,detail):'')+
 fold('Regole sperimentali',sub('Prime 200 gare concluse comuni in ordine di inizio, compresi i PASS. 14 campionati. Nessun recupero retroattivo.')+
 sub('Si sceglie prima dei prezzi lo scenario con la più alta stima minima tra DC, xG ed Elo dove pertinente. Ogni modello deve superare il 50%. Parità risolta in ordine 1, X, 2, Goal, No Goal, Over e Under 2,5, poi Over 1,5 e Multigol 2–4 se disponibili.')+
 sub('Prezzo superiore a tutte le eque, Pinnacle senza margine entro 5 minuti e scarto inferiore a 10 punti per ogni modello. F1 e F2 confermati, almeno una fonte editoriale concorde e nessuna contraria o assente. Altrimenti PASS. Nessuna seconda scelta.')+
 sub('Soglie da verificare. Rendimento a unità virtuale costante. Prezzo rispetto alla chiusura Sportium = quota iniziale / finale − 1. Brier e calibrazione usano la probabilità minima sulle rispettive scelte, come indicatore sperimentale. Campioni di selezioni diversi, nessuna classifica automatica.')))
}
function import60(){return  fold('Importa dati 6.0 · JSON',sub('Importa i dati delle analisi Garmin in tre fasi. Ogni file JSON contiene un elenco di gare. Il primo invio per fase è definitivo. La dichiarazione di indipendenza richiede un controllo umano.')+
 '<form data-trial="true"><select aria-label="Fase" name="op"><option value="freeze">1 · Stime indipendenti</option><option value="compare">2 · Decisione 5.0 e prezzi</option><option value="close">3 · Chiusura Sportium</option></select><input name="file" type="file" accept=".json" required aria-label="Dati delle gare"><button class="secondario">Registra simulazione</button><small role="status"></small></form>'+
 sub('Campi comuni league, home, away e kick ISO con fuso. Prima fase con blind=true e model del calcolo Garmin (DC, xG, Elo_1X2, n, campione_minimo). Nelle fasi successive source=Sportium, observed ISO e prices per mercato. Seconda fase con v5, pinnacleFair, pinAt, f1 e f2 (ok se verificati), veggente e cassandra (concorde, neutro o discorde). Chiusura entro gli ultimi 5 minuti prima della gara.'))}
async function trial60(root,db,technical=false){
 const box=root.querySelector('.trial60');if(!box)return;
 try{
 if(!technical){
 const {data,error}=await db.rpc('garmin60',{op:'read',batch:[]});
 if(error)throw error;
 box.innerHTML=dashboard60(data);
 box.onchange=e=>{if(e.target.matches('[data-checkpoint]')){
 box.innerHTML=dashboard60(data,Number(e.target.value));
 const sel=box.querySelector('[data-checkpoint]');sel.closest('details').open=true;sel.focus({preventScroll:true})
 }};return
 }
 box.innerHTML=import60();
 const f=box.querySelector('form');
 f.onsubmit=async ev=>{
 ev.preventDefault();ev.stopPropagation();
 const b=f.querySelector('button'),msg=f.querySelector('small');b.disabled=true;
 try{
 let file=f.elements.file.files[0];if(file.size>2000000)throw Error('File troppo grande');
 let batch=JSON.parse(await file.text());
 if(!Array.isArray(batch)||!batch.length)throw Error('Serve un elenco di gare');
 const {error}=await db.rpc('garmin60',{op:f.elements.op.value,batch});
 if(error)throw error;
 f.reset();msg.textContent="Dati registrati · confronto in Analisi → Avanzate."
 }catch(e){msg.textContent=e.code==='23505'?'Gara già registrata. Nessun duplicato.':e.message}
 finally{b.disabled=false}
 }
 }catch(e){box.textContent='Confronto 6.0 non disponibile · '+e.message}
}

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
 let header='<div class="grow"><strong>'+({oggi:'Oggi',analisi:'Integrità delle fonti',monitor:'Monitoraggio',archivio:'Archivio PASS',modelli:'Precisione dei modelli',api:'Impostazioni avanzate'})[view]+'</strong>'+buttons('refresh','Aggiorna')+'</div>';
 let legend=sub('Verde · disponibile. Ambra · parziale, differito o quota oltre 5 minuti. Rosso · dato assente. Freschezza per ultima lettura della gara.');
 if(view==='api')main='<div class="trial60"></div>'+api(d);
 else if(view==='archivio'||view==='modelli'){
 let a=rows(d).filter(r=>view==='modelli'||r.giudizio==='PASS');
 main='<div class="gfilters">'+pick('Campionato',a.map(r=>r.lega))+pick('Mercato',a.map(r=>r.mercato))+pick('Data',a.map(r=>r.data))+'</div><div class="gres"></div>';
 if(view==='archivio')main+=fold('Cronologia delle gare',all.map(g=>sub(day(g.kick))+game(g,false)).join(''));
 }else if(view==='analisi')main=fold(today.length+' gare registrate · controlla le fonti',legend+today.map(g=>card(esc(g.home+' – '+g.away)+quality(g))).join('')+buttons('api','Stato API'));
 else {header='';main=home(d,today,watched,n,all)}
 if(current!==version)return;
 el.innerHTML=header+(message?sub(esc(message)):'')+(view==='modelli'?'<div class="trial60">Caricamento confronto…</div>':'')+main;
 if(view==='modelli'||view==='api')trial60(el,db,view==='api');
 if(el.querySelector('.gres')){
 let filter=()=>{let [l,m,t]=Array.from(el.querySelectorAll('select[data-filter]'),x=>x.value),a=rows(d).filter(r=>(view==='modelli'||r.giudizio==='PASS')&&(!l||r.lega===l)&&(!m||r.mercato===m)&&(!t||r.data===t));
 el.querySelector('.gres').innerHTML=view==='modelli'?stats(a):sub(a.length+' PASS · esito riferito al mercato osservato')+a.map(r=>card(sub(esc(r.data+' · '+r.lega+' · '+r.tipo))+line(esc(r.gara),esc(r.score||''))+line(esc(r.mercato),r.esito===1?'Verificato':r.esito===0?'Non verificato':'Esito N/D')+sub(esc(r.reason||'Motivo non registrato')))).join('')};
 el.onchange=e=>{if(e.target.matches('select[data-filter]'))filter()};filter()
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
 el.onsubmit=e=>{e.preventDefault();let f=e.target,p=Object.fromEntries(new FormData(f));if(p.sport)p.league=competitions[p.sport];send(f.dataset.act,p,f.querySelector('button'))};
 if((view==='oggi'||view==='monitor')&&typeof window.setInterval==='function'){
 let busy=false;
 const timer=window.setInterval(async()=>{
 if(!el.isConnected){window.clearInterval(timer);return}
 if(busy||document.hidden||el.querySelector('form :disabled'))return;
 busy=true;let id=version;
 try{
 const d=await rpc();if(id!==version||el.querySelector('form :disabled'))return;
 const w=(d.games||[]).filter(g=>day(g.kick)===d.day&&g.info.watch.length);
 let box=el.querySelector('.gchoice');if(box)box.outerHTML=summary(w);
 for(const selector of ['[data-head]','[data-next]']){
 el.querySelectorAll(selector).forEach(node=>{
 const g=d.games?.find(x=>x.eid===(node.dataset.head||node.dataset.next));
 if(g)node.outerHTML=node.dataset.head?heading(g):nextCheck(g)
 })
 }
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
window.Garmin124={mount}
})();