"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const {stripTypeScriptTypes}=require("node:module");
const uid="00000000-0000-4000-8000-000000000001",giorno="2025-01-02",chiave="garmin-pdf:"+uid+":"+giorno;
const d={giorno,nome:"gara.pdf",pdf:"JVBERi0=",pagine:[],proposte:[]};
let route,mode="mese";
const ctx={URL,Response,Intl,Date,Deno:{serve:f=>route=f,env:{get:()=>"https://example.invalid"}},
 fetch:async u=>{
  if(String(u).endsWith("auth/v1/user"))return Response.json({id:uid});
  const q=u.searchParams;
  if(mode==="mese"){
    assert.equal(q.get("chiave"),"like.garmin-pdf:"+uid+":2025-01-*");
    assert.ok(!q.get("select").includes("pdf"));
    return Response.json([{chiave,...d},{chiave:"altro",...d}]);
  }
  assert.equal(q.get("chiave"),"eq."+chiave);
  return Response.json([{chiave,dati:d}]);
 }};
vm.runInNewContext(stripTypeScriptTypes(fs.readFileSync(require.resolve("../supabase/functions/pronostici/index.ts"),"utf8")),ctx);
const html=fs.readFileSync(require.resolve("../index.html"),"utf8");
vm.runInNewContext(html.slice(html.indexOf("  function riepilogoEsiti"),html.indexOf("  function mostraEsiti")),ctx);
const call=q=>route(new Request("https://example.invalid/?"+q,{method:"POST",headers:{authorization:"Bearer test"}}));
(async()=>{
 assert.equal((await call("mese=2025-13")).status,400);
 assert.equal((await call("giorno=2999-10-10")).status,400);
 assert.equal((await call("mese=2025-01&giorno="+giorno)).status,400);
 const rows=(await (await call("mese=2025-01")).json()).archivio;
 assert.equal(rows.length,1);
 assert.equal(rows[0].pdf,undefined);
 mode="giorno";
 assert.equal((await (await call("giorno="+giorno)).json()).scheda.nome,d.nome);
 assert.equal(ctx.riepilogoEsiti(["ok","ko","attesa","rimborso","verifica","sospesa"].map(stato=>({stato}))),"1 su 2 · 50%");
 assert.ok(!ctx.riepilogoEsiti([]).includes("%"));
 const p={casa:"Casa",ospite:"Ospite",kickoff:"2025-01-02T18:00Z",segno:"O2.5",id:12};
 const f={...p,stato:"FT",ft_c:2,ft_o:1};
 assert.equal(ctx.verifica(p,[f],Date.now()).stato,"ok");
 assert.equal(ctx.verifica({...p,segno:"U2.5"},[f],Date.now()).stato,"ko");
 assert.equal(ctx.verifica({...p,segno:"DNB1"},[{...f,ft_o:2}],Date.now()).stato,"rimborso");
 assert.equal(ctx.verifica(p,[{...f,stato:"HT"}],Date.now()).stato,"verifica");
 console.log("Archivio OK");
})().catch(e=>{console.error(e);process.exitCode=1;});
