"use strict";

// Quote di chiusura (12/12/2026): funzione "chiusure",
// provata senza rete. Partita vera: Elche-Sevilla dell'11/12/2026 (0-0), con
// il pickcenter ESPN salvato in tests/dati. Le probabilita' attese sono
// quelle della prova sul passato fatta in Python (scipy, stessa idea).
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {stripTypeScriptTypes}=require("node:module");

process.removeAllListeners("warning");
const sorgente=stripTypeScriptTypes(fs.readFileSync(require.resolve("../supabase/functions/chiusure/index.ts"),"utf8"));
const riepilogo=JSON.parse(fs.readFileSync(require.resolve("./dati/espn-summary-elche-sevilla.json"),"utf8"));

const tabellone={events:[{id:"401882773",date:"2026-12-11T20:00Z",season:{slug:"2026-27-laliga"},
  status:{type:{name:"STATUS_FULL_TIME",state:"post",completed:true},displayClock:"90'+5'"},
  competitions:[{competitors:[{homeAway:"home",team:{displayName:"Elche"},score:"0"},
    {homeAway:"away",team:{displayName:"Sevilla"},score:"0"}]}]},
  // Per il ripiego sull'orario: "PSV - Club Brugge" contro "PSV Eindhoven".
  {id:"401900001",date:"2026-12-11T17:45Z",season:{slug:"2026-27-uefa-champions-league"},
  status:{type:{name:"STATUS_FULL_TIME",state:"post",completed:true},displayClock:"90'+3'"},
  competitions:[{competitors:[{homeAway:"home",team:{displayName:"PSV Eindhoven"},score:"2"},
    {homeAway:"away",team:{displayName:"Club Brugge"},score:"1"}]}]}]};

const giocate=[
  {id:1,data:"2026-12-11",partita:"Elche - Siviglia",mercato:"2",kickoff:"2026-12-11T20:00:00+00:00",quota_sportbet:"1.95"},
  {id:2,data:"2026-12-11",partita:"Elche - Siviglia",mercato:"1X",kickoff:"2026-12-11T20:00:00+00:00",quota_rif:"1.90"},
  {id:3,data:"2026-12-11",partita:"Elche - Siviglia",mercato:"Under 2.5",kickoff:"2026-12-11T20:00:00+00:00",quota_rif:"1.80"},
  {id:4,data:"2026-12-11",partita:"Elche - Siviglia",mercato:"GG",kickoff:"2026-12-11T20:00:00+00:00",quota_rif:"1.85"},
  {id:5,data:"2026-12-11",partita:"Elche - Siviglia",mercato:"1X + Over 1.5",kickoff:"2026-12-11T20:00:00+00:00",quota_rif:"2.60"},
  {id:6,data:"2026-12-11",partita:"Elche - Siviglia",mercato:"Sevilla segna o assist Lukebakio",kickoff:"2026-12-11T20:00:00+00:00"},
  {id:8,data:"2026-12-11",partita:"PSV - Club Brugge",mercato:"1",kickoff:"2026-12-11T17:45:00+00:00"},
  {id:9,data:"2026-12-11",partita:"PSV - Club Brugge",mercato:"1",kickoff:"2026-12-11T20:00:00+00:00"},
  {id:7,data:"2026-12-05",partita:"Squadra Inventata - Altra Inventata",mercato:"1",kickoff:"2026-12-05T20:00:00+00:00"},
];
const picks=[
  {id:"11111111-1111-1111-1111-111111111111",data:"2026-12-11",evento:"Multipla · 2 gambe",mercato:"MULTIPLA",origine:"BETCORE_2027",quota:2.1,
    gambe:[{evento:"Elche vs Siviglia",mercato:"2 DNB",quota:1.4},{evento:"Elche vs Siviglia",mercato:"X2",quota:1.3,data:"2026-12-11"}]},
];

class Orologio extends Date {
  static now(){return Date.parse("2026-12-12T12:00:00Z");}
  constructor(...a){super(...(a.length?a:[Orologio.now()]));}
}
let vecchie=null,patches=[],tracce=[];
let scritte=null, urlPicks="";
async function fetchFinto(url,init){
  const u=String(url);
  const ok=(d)=>new Response(d===undefined?"":JSON.stringify(d),{status:200});
  if(u.includes("rpc/live_segreto_prova")) return ok("segreto");
  if(u.includes("/rest/v1/quote_chiusura")){
    if(init&&init.method==="POST"){ assert.ok(!vecchie,"non reinserire le chiusure"); scritte=JSON.parse(init.body); return ok(scritte); }
    if(init?.method==="PATCH"){patches.push([u,JSON.parse(init.body)]);return ok([{rif:"test"}]);}
    if(vecchie) return ok(vecchie);
    return ok([{fonte:"veggente",rif:"99"}]);
  }
  if(u.includes("/rest/v1/veggente_giocate")) return ok(giocate.filter(g=>!u.includes("id=in.")||g.id===1).map(g=>({...g,esito:"WIN"})));
  if(u.includes("/auth/v1/user")) return ok({id:"utente"});
  if(u.includes("/rpc/proposte_oggi")) return ok({giocate:[{id:1,quota:1.95}]});
  if(u.includes("live_cache?on_conflict=")){
    assert.equal(init.headers.Prefer,"resolution=ignore-duplicates");
    tracce.push(...JSON.parse(init.body)); return ok();
  }
  if(u.includes("/rest/v1/picks?")){ urlPicks=u; return ok(picks); }
  if(u.includes("/rest/v1/live_cache")) return init&&init.method==="POST" ? ok() : ok([]);
  if(u.includes("/summary?event=401882773")) return ok(riepilogo);
  if(u.includes("/summary?event=401900001")) return ok(riepilogo);
  if(u.startsWith("https://site.api.espn.com/") && u.includes("/scoreboard")) return ok(u.includes("dates=20261211")?tabellone:{events:[]});
  throw new Error("chiamata inattesa: "+u);
}

let gestore=null;
const sandbox={Deno:{env:{get:()=>"https://finto.supabase.co"},serve:h=>{gestore=h;}},
  fetch:fetchFinto,Response,Request,URL,Intl,Date:Orologio,JSON,Math,Number,String,Object,Array,RegExp,Set,Map,Promise,
  isNaN,isFinite,Infinity,encodeURIComponent,console};
vm.runInNewContext(sorgente,sandbox,{filename:"chiusure-index.js"});

(async()=>{
  // Senza il codice del Vault non parte.
  const no=await gestore(new Request("https://finto.supabase.co/functions/v1/chiusure",{method:"POST",body:"{}"}));
  assert.equal(no.status,401);

  const r=await gestore(new Request("https://finto.supabase.co/functions/v1/chiusure?giorni=30",
    {method:"POST",headers:{"x-live-prova":"segreto"},body:"{}"}));
  const j=await r.json();
  assert.equal(r.status,200,JSON.stringify(j));
  assert.ok(urlPicks.includes("origine=neq.CODICI"),"i codici restano fuori");
  assert.ok(scritte,"nessuna riga scritta");
  const per=Object.fromEntries(scritte.map(x=>[x.fonte+"|"+x.rif,x]));
  const vicino=(a,b,msg)=>assert.ok(Math.abs(a-b)<0.004,msg+": "+a+" invece di "+b);

  const due=per["veggente|1"];
  assert.equal(due.stato,"ok"); assert.equal(due.metodo,"diretto"); assert.equal(due.vinta,false);
  vicino(due.p_chiusura,0.4873,"2 alla chiusura"); vicino(due.p_apertura,0.4267,"2 all'apertura");
  assert.equal(due.quota,1.95,"quota Sportbet prima di quota_rif");
  assert.equal(due.partita_espn,"Elche - Sevilla");
  vicino(per["veggente|2"].p_chiusura,0.5127,"1X"); assert.equal(per["veggente|2"].vinta,true);
  vicino(per["veggente|3"].p_chiusura,0.5108,"Under 2.5 diretto"); assert.equal(per["veggente|3"].metodo,"diretto");
  vicino(per["veggente|4"].p_chiusura,0.5115,"GG dal modello"); assert.equal(per["veggente|4"].metodo,"modello");
  vicino(per["veggente|5"].p_chiusura,0.3549,"1X + Over 1.5 dal modello");
  assert.equal(per["veggente|6"].stato,"mercato_non_valutabile","giocatore: niente probabilita'");
  assert.equal(per["veggente|7"].stato,"non_trovata","partita che ESPN non ha (giorno vecchio)");
  assert.equal(per["pick|11111111-1111-1111-1111-111111111111:0"].stato,"mercato_non_valutabile","DNB non valutabile");
  const x2=per["pick|11111111-1111-1111-1111-111111111111:1"];
  assert.equal(x2.stato,"ok"); assert.equal(x2.vinta,true); assert.equal(x2.quota,1.3);
  assert.equal(per["veggente|8"].partita_espn,"PSV Eindhoven - Club Brugge","ripiego sull'orario");
  assert.equal(per["veggente|8"].vinta,true);
  assert.equal(per["veggente|9"],undefined,"orario diverso: nessun abbinamento (giorno recente, si riprova)");
  assert.equal(j.salvate,scritte.length);
  vecchie=scritte.map(x=>({...x,aggiornato:"2026-12-11T23:00:00Z",
    stato:({1:"senza_quote",2:"non_trovata",3:"non_finita"})[x.rif]||x.stato}));
  const replica=await sandbox.chiusure(30,250);
  assert.equal(replica.recuperate,3);
  assert.equal(patches.length,3);
  for(const [url,dati] of patches){
    assert.match(url,/&rif=eq\.[123]&stato=eq\..+&aggiornato=eq\./);
    assert.equal(dati.stato,"ok"); assert.ok(!("quota" in dati));
  }
  const adesso="2026-12-12T12:00:00.000Z",g=giocate[0];
  assert.equal(sandbox.tracciaQuota(g,adesso).stato,"senza_orario");
  assert.equal(sandbox.tracciaQuota({...g,quota_letta_at:g.kickoff},adesso).stato,"dopo_inizio");
  assert.equal(sandbox.tracciaQuota({...g,quota_letta_at:"2026-12-11T19:00Z"},adesso).stato,"pre");
  assert.equal(sandbox.tracciaQuota({quota_rif:1.5},adesso).stato,"riferimento");
  const rif=sandbox.tracciaQuota({quota_rif:1.55,quota_letta_at:"2026-12-11T19:00Z",kickoff:g.kickoff},adesso);
  assert.equal(rif.stato,"riferimento");
  assert.equal(rif.letta,"2026-12-11T19:00:00.000Z");
  assert.equal(sandbox.tracciaQuota({...g,quota_ricavata:true},adesso).stato,"ricavata");
  assert.ok(tracce.some(t=>t.dati.id===1 && t.dati.letta===null && t.dati.prima_osservazione===adesso));
  const oggi="https://finto.supabase.co/functions/v1/chiusure/oggi";
  assert.equal((await gestore(new Request(oggi,{method:"POST"}))).status,401);
  const el=await gestore(new Request(oggi,{method:"POST",headers:{authorization:"Bearer prova"}}));
  assert.equal((await el.json()).giocate[0].traccia.fonte,"Sportbet");
  console.log("chiusure: ok ("+scritte.length+" righe)");
})().catch(e=>{ console.error(e); process.exit(1); });
