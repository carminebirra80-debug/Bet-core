"use strict";
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
const giorno="2026-01-01",uid="00000000-0000-4000-8000-000000000001";
const partita={id:"50",gara:"A - B",casa:"A",ospite:"B",lega:"lega",kickoff:giorno+"T18:00Z"};
const s={...partita,versione:1,stelle:1,fissata:giorno+"T11:00Z",rilevata:giorno+"T10:00Z",
 segno:"U2.5",quota:2.1,book:"Prova",mercato:"Under 2,5",motivo:"A",rischio:"B",f2:"NEUTRO",verdetto:"PASS"};
let route;
const ctx={URL,Response,Intl,Date,Deno:{serve:f=>route=f,env:{get:()=>"https://example.invalid"}},
 fetch:async u=>{
  if(String(u).endsWith("auth/v1/user"))return Response.json({id:uid});
  const q=u.searchParams;
  if(q.get("chiave").startsWith("in."))return Response.json([{aggiornato:new Date(),chiave:"espn:20260101",dati:[
    {...partita,ora:partita.kickoff,ft_c:1,ft_o:1,stato:"FT"}]}]);
  const chiave="garmin-pdf:"+uid+":"+giorno;
  const d={giorno,nome:"test.pdf",pdf:"JVBERi0=",pagine:[],scelta:s,proposte:[{...partita,segno:"O2.5"}]};
  if(q.get("order")&&q.get("limit")==="31"){
    assert.ok(q.get("select").includes("scelta:dati->scelta"));
    return Response.json([{chiave,...d},{chiave:"altro",...d}]);
  }
  return Response.json([{chiave,dati:d}]);
 }};
vm.runInNewContext(stripTypeScriptTypes(fs.readFileSync(require.resolve("../supabase/functions/pronostici/index.ts"),"utf8")),ctx);
const ui=fs.readFileSync(require.resolve("../index.html"),"utf8");
vm.runInNewContext(ui.slice(ui.indexOf("  function stelle112"),ui.indexOf("  function indiceAnalisi")),ctx);
const check=(patch)=>ctx.sceltaGarmin({...s,...patch},giorno,Date.parse(giorno+"T19:00Z"));
assert.equal(check({}).stelle,1);
for(const p of [{stelle:4},{quota:0},{fissata:s.kickoff},{f2:"CONTRARIO"},{stelle:3,f2:"CONFERMA"},{rilevata:""}])assert.equal(check(p),undefined);
assert.equal(check({stelle:3,book:"Sportium",f2:"CONFERMA"}).stelle,3);
assert.equal(check({stelle:0}).stelle,0);
for(const [segno,h,a,stato] of [["O2",1,1,"rimborso"],["U2.25",1,1,"mezzo_ok"],["AH1-0.25",1,1,"mezzo_ko"],["AH2+0.5",1,1,"ok"],["DNB1",1,1,"rimborso"],["T1O1.5",1,2,"ko"],["T2MG1-2",1,2,"ok"],["ALTRO",0,0,"verifica"]]){
 assert.equal(ctx.esitoScelta(segno,h,a),stato);
}
const stat=ctx.statistiche112(["ok","rimborso","ko","mezzo_ko","mezzo_ok","attesa","verifica"].map(stato=>({...s,stato,quota:3})));
assert.equal(stat[0].chiuse,5);
assert.equal(stat[0].roi,30);
assert.equal(stat[1].roi,null);
assert.equal(ctx.risolviScelta({...s,segno:"ALTRO",finale90:{casa:1,ospite:2,fonte:"Ufficiale",liquidazione:"ko"}},[],Date.parse(giorno+"T21:00Z")).stato,"ko");
(async()=>{
 for(const q of ["mese=2026-01","giorno="+giorno]){
  const res=await route(new Request("https://example.invalid/?"+q,{method:"POST",headers:{authorization:"Bearer test"}}));
  const body=await res.json();
  if(body.archivio)assert.equal(body.archivio.length,1);
  const d=body.scheda||body.archivio[0];
  assert.equal(d.esiti.length,1);
  assert.equal(d.esiti[0].stato,"ko");
  assert.equal(d.scelta.stato,"ok");
  assert.equal(d.scelta.verdetto,"PASS");
  assert.equal(d.scelta.id,undefined);
 }
 console.log("Scelta Garmin OK");
})().catch(e=>{console.error(e);process.exitCode=1;});
