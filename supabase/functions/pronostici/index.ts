// BET CORE · lettura privata dell'ultima scheda Garmin pubblicata entro oggi.
// live_cache: garmin-pdf:<uid>:<YYYY-MM-DD> → {giorno,nome,pdf,pagine}.
// PDF e anteprime JPEG sono base64. Nessun URL di storage pubblico.
const host = Deno.env.get("SUPABASE_URL")!;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json",
};
function risposta(data: unknown, status=200) {
  return new Response(JSON.stringify(data), {status, headers});
}
function giornoRoma(ora: Date) {
  return new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(ora);
}
// 4.91 · Le proposte esplicite sono allegate alla scheda nel campo "proposte".
// Per ciascuna: gara, mercato (testi), segno, kickoff ISO con fuso, casa,
// ospite e lega ESPN, id ESPN se noto. Non dedurre scelte dai prospetti.
// La classificazione riguarda il pronostico, non la liquidazione del ticket.
function esito(segno:string, h:number, a:number){
  if(![h,a].every(x=>Number.isSafeInteger(x)&&x>=0)) return "verifica";
  const finale=h>a?"1":h<a?"2":"X";
  const ok=(v:boolean)=>v?"ok":"ko";
  if(["1","X","2","1X","X2","12"].includes(segno)) return ok(segno.includes(finale));
  if(segno==="GG"||segno==="NG") return ok((h>0&&a>0)===(segno==="GG"));
  if(segno==="DNB1"||segno==="DNB2") return h===a?"rimborso":ok(segno.endsWith(finale));
  const m=/^([OU])(\d+(?:\.5)?)$/.exec(segno);
  if(m) return h+a===Number(m[2])?"rimborso":ok(m[1]==="O"?h+a>Number(m[2]):h+a<Number(m[2]));
  return "verifica";
}
function norm(v:unknown){
  return String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i").replace(/[^a-z0-9]/g,"");
}
function verifica(p:any, lista:any[], ora:number){
  const t=Date.parse(p.kickoff);
  const base={gara:p.gara,mercato:p.mercato,ora:p.ora,stato:"verifica",risultato:""};
  if(!Number.isFinite(t)) return base;
  if(ora<t) return {...base,stato:"attesa"};
  const match=lista.filter(f=>p.id ? String(f.id)===String(p.id) :
    norm(p.lega)&&norm(p.lega)===norm(f.lega)&&Math.abs(Date.parse(f.ora)-t)<=15*60000)
    .filter(f=>norm(p.casa)&&norm(p.ospite)&&norm(f.casa)===norm(p.casa)&&norm(f.ospite)===norm(p.ospite));
  const f=match.length===1?match[0]:null;
  if(!f) return {...base,stato:ora-t<3*3600000?"attesa":"verifica"};
  if(["PST","CANC","SUSP","ABD"].includes(f.stato)) return {...base,stato:"sospesa"};
  if(f.stato!=="FT") return {...base,stato:ora-t<3*3600000?"attesa":"verifica"};
  if(![f.ft_c,f.ft_o].every(x=>Number.isSafeInteger(x)&&x>=0)) return base;
  return {...base,stato:esito(p.segno,f.ft_c,f.ft_o),risultato:f.ft_c+"–"+f.ft_o};
}
const cacheURL=host+"/rest/v1/live_cache";
function dbHeaders(){
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return {apikey:key,Authorization:"Bearer "+key};
}
async function leggi(url:URL){
  const r=await fetch(url,{headers:dbHeaders()});
  if(!r.ok) throw Error("lettura");
  return await r.json();
}
function compatta(e:any){
  const squadre=e.competitions?.[0]?.competitors||[];
  const team=(l:string)=>squadre.find((s:any)=>s.homeAway===l);
  const h=team("home"),a=team("away"),tipo=e.status?.type||{};
  const stato=tipo.completed && ["STATUS_FULL_TIME","STATUS_FINAL"].includes(tipo.name)?"FT":
    ({STATUS_POSTPONED:"PST",STATUS_CANCELED:"CANC",STATUS_SUSPENDED:"SUSP",STATUS_ABANDONED:"ABD"} as Record<string,string>)[tipo.name]||"?";
  const gol=(x:any)=>stato==="FT"&&/^\d+$/.test(String(x?.score))?Number(x.score):null;
  return {id:e.id,ora:e.date,casa:h?.team?.displayName,ospite:a?.team?.displayName,stato,
    lega:String(e.season?.slug||"").replace(/^\d{4}(-\d{2})?-/,"").replace(/-/g," "),ft_c:gol(h),ft_o:gol(a)};
}
// Se il Live non ha coperto una gara, consulta il tabellone pubblico.
// Cache separata per non sostituire i punteggi usati dalle schedine Live.
async function tabellone(g:string){
  const r=await fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates="+g+"&limit=1000",
    {signal:AbortSignal.timeout(4500),headers:{Accept:"application/json"}});
  if(!r.ok) throw Error("ESPN");
  const dati=(await r.json()).events.map(compatta).filter((e:any)=>e.id);
  if(dati.length) await fetch(cacheURL,{method:"POST",
    headers:{...dbHeaders(),"Content-Type":"application/json",Prefer:"resolution=merge-duplicates"},
    body:JSON.stringify({chiave:"garmin-ft:"+g,aggiornato:new Date().toISOString(),dati})
  }).catch(()=>null);
  return dati;
}
// Rubrica 1.0: solo simulazione. La risposta espone un sottoinsieme del documento privato.
function sceltaGarmin(s:any,giorno:string,ora:number){
  const testo=(x:any)=>typeof x==="string" && x.trim().length>0 && x.length<=500;
  const istante=(x:any)=>testo(x)&&/(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
  if(s?.versione!==1 || ![0,1,2,3].includes(s.stelle) || !testo(s.motivo) || !(istante(s.fissata)<=ora))return;
  if(!s.stelle)return {stelle:0,motivo:s.motivo};
  const t=istante(s.kickoff);
  if(!(istante(s.rilevata)<=istante(s.fissata) && istante(s.fissata)<t) || giornoRoma(new Date(t))!==giorno ||
    ![s.gara,s.casa,s.ospite,s.lega,s.mercato,s.segno,s.book,s.rischio,s.verdetto].every(testo) ||
    !Number.isFinite(s.quota)||s.quota<=1||s.f2!==(s.stelle===1?"NEUTRO":"CONFERMA")||
    (s.stelle===3 && s.book.toLowerCase()!=="sportium"))return;
  const {stelle,gara,kickoff,mercato,quota,book,rilevata,motivo,rischio,verdetto,f2}=s;
  return {stelle,gara,kickoff,mercato,quota,book,rilevata,motivo,rischio,verdetto,f2};
}
function esitoScelta(segno:string,h:number,a:number){
  const mg=/^(?:T([12]))?MG(\d+)-(\d+)$/.exec(segno);
  const gol=(side?:string)=>side==="1"?h:side==="2"?a:h+a;
  if(mg && +mg[2]<=+mg[3])return gol(mg[1])>=+mg[2]&&gol(mg[1])<=+mg[3]?"ok":"ko";
  const tot=/^(?:T([12]))?([OU])(\d+(?:\.\d+)?)$/.exec(segno);
  const ah=/^AH([12])([+-]\d+(?:\.\d+)?)$/.exec(segno);
  if(!tot&&!ah)return esito(segno,h,a);
  const linea=tot?+tot[3]:Number(ah?.[2]);
  if(!Number.isSafeInteger(4*linea))return "verifica";
  const margine=tot?(gol(tot[1])-linea)*(tot[2]==="O"?1:-1):(ah?.[1]==="1"?h-a:a-h)+linea;
  const delta=Number.isInteger(2*linea)?0:.25;
  return ["ko","mezzo_ko","rimborso","mezzo_ok","ok"][2+Math.sign(margine-delta)+Math.sign(margine+delta)];
}
function risolviScelta(s:any,lista:any[],ora:number){
  const f=s.finale90;
  if(ora>=Date.parse(s.kickoff)+90*60000 && typeof f?.fonte==="string" && f.fonte.trim() &&
     [f.casa,f.ospite].every(x=>Number.isSafeInteger(x)&&x>=0)){
    const stato=s.segno==="ALTRO" && ["ok","ko","rimborso","mezzo_ok","mezzo_ko"].includes(f.liquidazione)?
      f.liquidazione:esitoScelta(s.segno,f.casa,f.ospite);
    return {stato,risultato:f.casa+"–"+f.ospite};
  }
  const v=verifica(s,lista,ora);
  if(!v.risultato)return {stato:v.stato,risultato:""};
  const [h,a]=v.risultato.split("–").map(Number);
  return {stato:esitoScelta(s.segno,h,a),risultato:v.risultato};
}
async function esitiSchede(schede:any[]){
  const ora=Date.now();
  const giorni=new Set<string>();
  const scelte=new Map<any,any>();
  for(const d of schede){
    const raw=d.scelta;
    delete d.scelta;
    const validata=sceltaGarmin(raw,d.giorno,ora);
    if(validata){
      d.scelta=validata;
      if(validata.stelle)scelte.set(d,raw);
    }
  }
  const eventi=(d:any)=>scelte.has(d)?[...(d.proposte||[]),scelte.get(d)]:(d.proposte||[]);
  for(const d of schede){
    d.esiti=[];
    for(const p of eventi(d)){
      const t=Date.parse(p.kickoff);
      if(!Number.isFinite(t)||t>ora) continue;
      const parti=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t));
      giorni.add(parti.replace(/-/g,""));
    }
  }
  const elenco=new Map<string,any>(),recenti=new Set<string>();
  function integra(lista:any[]){
    for(const f of lista){
      if(f.id==null) continue;
      const k=String(f.id);
      if(!elenco.has(k)||f.stato==="FT"||elenco.get(k).stato!=="FT") elenco.set(k,f);
    }
  }
  if(giorni.size){
    const u=new URL(cacheURL);
    u.searchParams.set("select","chiave,dati,aggiornato");
    u.searchParams.set("chiave","in.("+[...giorni].flatMap(g=>["garmin-ft:"+g,"espn:"+g]).join(",")+")");
    const disponibili=await leggi(u).catch(()=>[]);
    for(const x of disponibili.sort((a:any,b:any)=>Date.parse(a.aggiornato)-Date.parse(b.aggiornato))){
      if(Array.isArray(x.dati)) integra(x.dati);
      if(ora-Date.parse(x.aggiornato)<120000) recenti.add(x.chiave.split(":")[1]);
    }
    const daLeggere=new Set<string>();
    for(const d of schede) for(const p of eventi(d)){
      const t=Date.parse(p.kickoff);
      if(!Number.isFinite(t)||ora<t+95*60000) continue;
      const v=verifica(p,[...elenco.values()],ora);
      if(v.risultato || v.stato==="sospesa") continue;
      const g=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t)).replace(/-/g,"");
      if(!recenti.has(g)) daLeggere.add(g);
    }
    await Promise.all([...daLeggere].slice(0,5).map(async g=>{try{integra(await tabellone(g));}catch{/* Mancante, mai perso. */}}));
  }
  for(const d of schede){
    d.esiti=(d.proposte||[]).map((p:any)=>verifica(p,[...elenco.values()],ora));
    if(scelte.has(d))Object.assign(d.scelta,risolviScelta(scelte.get(d),[...elenco.values()],ora));
    delete d.proposte;
  }
}

// 4.96. Un blocco per evento ESPN nel documento privato della giornata.
// Probabilità 0..1, pubblicate solo se fissate prima del calcio d'inizio.
function stime496(lista:any[],giorno:string){
  const validi=(Array.isArray(lista)?lista:[]).filter(m=>{
    const t=Date.parse(m?.kickoff);
    return /^\d+$/.test(String(m?.id)) && m.casa && m.ospite && m.gara && Date.parse(m.frozen)<t &&
      Number.isFinite(t) && giornoRoma(new Date(t))===giorno &&
      ["e","d"].every(k=>{
        const a=["1","X","2"].map(x=>m.prob?.[k+x]);
        return a.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&Math.abs(a[0]+a[1]+a[2]-1)<.002;
      });
  });
  return validi.filter(m=>validi.filter(x=>String(x.id)===String(m.id)).length===1).map(m=>{
    const prob:Record<string,number>={};
    for(const k of ["e1","eX","e2","d1","dX","d2","gg","over"]){
      const v=m.prob[k];
      if(Number.isFinite(v)&&v>=0&&v<=1) prob[k]=v;
    }
    return {id:String(m.id),casa:m.casa,ospite:m.ospite,gara:m.gara,kickoff:m.kickoff,frozen:m.frozen,prob};
  });
}
function numeri496(j:any,id:string){
  const teams=j?.boxscore?.teams,game=j?.header?.competitions?.[0];
  if(!Array.isArray(teams)||teams.length!==2||String(game?.id??j?.header?.id)!==id)return null;
  const estrai=(side:string)=>{
    const competitor=game?.competitors?.find((x:any)=>x.homeAway===side);
    const t=teams.find((x:any)=>x.homeAway===side||(!x.homeAway&&competitor?.team?.id&&x.team?.id===competitor.team.id));
    if(!t||!Array.isArray(t.statistics))return null;
    const leggi=(keys:string[],max=999)=>{
      const s=t.statistics.find((v:any)=>keys.includes(norm(v.name))||keys.includes(norm(v.label)));
      const raw=String(s?.displayValue??s?.value??"").trim().replace(/%$/,"").replace(",",".");
      return /^\d+(\.\d+)?$/.test(raw)&&Number(raw)<=max?Number(raw):null;
    };
    return [leggi(["possessionpct","possession","ballpossession"],100),leggi(["shotsontarget","shotsongoal"]),
      leggi(["woncorners","cornerkicks","corners"]),leggi(["yellowcards"]),leggi(["redcards"]),
      leggi(["expectedgoals","xg","expectedgoalstotal"])];
  };
  const h=estrai("home"),a=estrai("away");
  return h&&a&&[...h,...a].some(x=>x!=null)?[h,a]:null;
}
async function dettaglio496(prefisso:string,giorno:string,id:string|null){
  const u=new URL(cacheURL);
  u.searchParams.set("select","chiave,modelli:dati->modelli,proposte:dati->proposte");
  u.searchParams.set("chiave","eq."+prefisso+giorno);
  const d=(await leggi(u))[0];
  if(d&&d.chiave!==prefisso+giorno)return risposta(null,502);
  const modelli=stime496(d?.modelli,giorno);
  if(id){
    let stats=null;
    try{
      const r=await fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event="+id,
        {signal:AbortSignal.timeout(6000),headers:{Accept:"application/json"}});
      if(r.ok) stats=numeri496(await r.json(),id);
    }catch{ /* Le stime restano disponibili anche senza statistiche. */ }
    return risposta({giorno,id,stats,stima:modelli.find(m=>m.id===id)||null});
  }
  const elenco=Array.isArray(d?.proposte)?d.proposte:[];
  const totale:any={proposte:elenco.concat(modelli.map(m=>({...m,segno:"1"})))};
  await esitiSchede([totale]);
  return risposta({giorno,esiti:totale.esiti.slice(0,elenco.length),modelli:modelli.map((m,i)=>({
    gara:m.gara,prob:m.prob,risultato:totale.esiti[elenco.length+i].risultato
  }))});
}

Deno.serve(async (req: Request) => {
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(req.method!=="POST") return risposta(null,405);
  const authorization=req.headers.get("authorization") || "";
  if(!/^Bearer \S+$/i.test(authorization)) return risposta(null,401);
  try {
    // Solo l'identità verificata da Supabase Auth determina il titolare.
    const verifica=await fetch(host+"/auth/v1/user",{
      headers:{apikey:Deno.env.get("SUPABASE_ANON_KEY")!,authorization}
    });
    if(!verifica.ok) return risposta(null,401);
    const uid=(await verifica.json())?.id;
    if(typeof uid!=="string" || !/^[0-9a-f-]{36}$/i.test(uid)) return risposta(null,401);
    const oggi=giornoRoma(new Date());
    const prefisso="garmin-pdf:"+uid+":";
    const params=new URL(req.url).searchParams;
    if(params.get("osservatorio")==="1"){
      const u=new URL(cacheURL);
      u.searchParams.set("select","dati");
      u.searchParams.set("chiave","eq.garmin-osservatorio:"+uid);
      u.searchParams.set("limit","1");
      return risposta({osservatorio:(await leggi(u))[0]?.dati ?? null});
    }
    const mese=params.get("mese"), giorno=params.get("giorno");
    if(mese!==null && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mese)||mese>oggi.slice(0,7)||giorno!==null)) return risposta(null,400);
    if(giorno!==null && (!/^\d{4}-\d{2}-\d{2}$/.test(giorno)||giorno>oggi)) return risposta(null,400);
    const bilancio=params.get("bilancio"),id=params.get("evento");
    if(bilancio!==null||id!==null){
      if(!bilancio||!/^\d{4}-\d{2}-\d{2}$/.test(bilancio)||bilancio>oggi||mese!==null||giorno!==null||
        (id!==null&&!/^\d{1,12}$/.test(id)))return risposta(null,400);
      return await dettaglio496(prefisso,bilancio,id);
    }
    const url=new URL(cacheURL);
    if(mese){
      // L'indice mensile non scarica i PDF e le immagini.
      url.searchParams.set("select","chiave,giorno:dati->>giorno,nome:dati->>nome,etichetta:dati->>etichetta,scelta:dati->scelta,proposte:dati->proposte");
      url.searchParams.append("chiave","like."+prefisso+mese+"-*");
      url.searchParams.append("chiave","lte."+prefisso+oggi);
      url.searchParams.set("order","chiave.desc");
      url.searchParams.set("limit","31");
      const righe=await leggi(url);
      const archivio=righe.filter((r:any)=>r.chiave===prefisso+r.giorno && /^\d{4}-\d{2}-\d{2}$/.test(r.giorno) && r.giorno.startsWith(mese+"-")&&r.giorno<=oggi)
        .map((r:any)=>({giorno:r.giorno,nome:r.nome,etichetta:r.etichetta,scelta:r.scelta,proposte:Array.isArray(r.proposte)?r.proposte:[]}));
      await esitiSchede(archivio);
      return risposta({oggi,archivio});
    }
    url.searchParams.set("select","chiave,dati");
    if(giorno) url.searchParams.set("chiave","eq."+prefisso+giorno);
    else{
      url.searchParams.append("chiave","like."+prefisso+"*");
      url.searchParams.append("chiave","lte."+prefisso+oggi);
    }
    url.searchParams.set("order","chiave.desc");
    url.searchParams.set("limit","1");
    const r=(await leggi(url))[0];
    if(!r) return risposta({oggi,scheda:null});
    const d=r.dati;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d?.giorno)||d.giorno>oggi||r.chiave!==prefisso+d.giorno||(giorno && d.giorno!==giorno))
      return risposta(null,502);
    const scheda:any={giorno:d.giorno,nome:d.nome,pdf:d.pdf,pagine:d.pagine};
    if(Array.isArray(d.proposte)||d.scelta){
      scheda.scelta=d.scelta;
      scheda.proposte=Array.isArray(d.proposte)?d.proposte:[];
      scheda.etichetta=d.etichetta;
      await esitiSchede([scheda]);
    }
    return risposta({oggi,scheda});
  } catch {
    return risposta(null,502);
  }
});
