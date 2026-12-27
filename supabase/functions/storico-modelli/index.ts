// Archivio privato di sole stime. Stesse regole FT di pronostici, nessuna scrittura.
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
  return dati;
}
async function esitiSchede(schede:any[]){
  const ora=Date.now();
  const giorni=new Set<string>();
  for(const d of schede){
    d.esiti=[];
    for(const p of d.proposte||[]){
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
    for(const d of schede) for(const p of d.proposte||[]){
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
    delete d.proposte;
  }
}

// 4.96. Un blocco per evento ESPN nel documento privato della giornata.
// Probabilità 0..1, pubblicate solo se fissate prima del calcio d'inizio.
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
    const mese=new URL(req.url).searchParams.get("mese")||"";
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(mese)||mese>oggi.slice(0,7))return risposta(null,400);
    const url=new URL(cacheURL);
    url.searchParams.set("select","chiave,nome:dati->>nome,etichetta:dati->>etichetta,modelli:dati->modelli");
    url.searchParams.append("chiave","like."+prefisso+mese+"-*");
    url.searchParams.append("chiave","lte."+prefisso+oggi);
    url.searchParams.set("limit","31");
    const rows=await leggi(url), proposte:any[]=[], seen=new Set<string>();
    let scarti=0;
    for(const row of rows){
      const day=row.chiave.slice(-10);
      if(row.chiave!==prefisso+day||!day.startsWith(mese+"-")||day>oggi)continue;
      const lista=Array.isArray(row.modelli)?row.modelli:[];
      const tags=new Set((String(row.nome)+" "+String(row.etichetta)).toUpperCase().match(/(?<![\d.])5\.(?:0|1B)(?![A-Z0-9]|\.\d)/g)||[]);
      for(const m of lista){
        const id=String(m?.id), t=Date.parse(m?.kickoff);
        if(!/^\d+$/.test(id)||!m.casa||!m.ospite||!m.gara||!(Date.parse(m.frozen)<t)||
           !Number.isFinite(t)||giornoRoma(new Date(t))!==day||seen.has(id)||
           lista.filter((x:any)=>String(x?.id)===id).length!==1){scarti++;continue;}
        seen.add(id);
        const versione=String(m.versioneDC??m.dcVersion??(tags.size===1?[...tags][0]:"")).toUpperCase();
        // Contratto facoltativo per stime parallele: dc50 e dc51b con d1,dX,d2,gg,over.
        function estrai(p:any){
          const v:Record<string,number>={};
          for(const k of ["e1","eX","e2","d1","dX","d2","gg","over"]){
            if(Number.isFinite(p?.[k])&&p[k]>=0&&p[k]<=1)v[k]=p[k];
          }
          return v;
        }
        proposte.push({id,gara:String(m.gara),casa:m.casa,ospite:m.ospite,kickoff:m.kickoff,segno:"1",
          lega:String(m.lega||"N/D"),day,versione,prob:estrai(m.prob),dc50:estrai(m.dc50),dc51b:estrai(m.dc51b)});
      }
    }
    const pack:any={proposte};
    await esitiSchede([pack]);
    return risposta({mese,scarti,gare:proposte.map(({id,gara,lega,day,versione,prob,dc50,dc51b},i)=>({
      id,gara,lega,day,versione,prob,dc50,dc51b,ris:pack.esiti[i].risultato
    }))});
  }catch{return risposta(null,502);}
});
