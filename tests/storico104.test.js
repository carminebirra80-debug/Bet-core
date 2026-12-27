"use strict";
const fs=require("fs"),vm=require("vm"),assert=require("node:assert/strict");
const html=fs.readFileSync(require.resolve("../index.html"),"utf8");
const ctx={trova:nome=>({nome}),origineDi:g=>g.origine,infoOrigine:nome=>({nome}),URL,Response,Intl,AbortSignal};
for(const name of ["rigaRealeCore","piuGiorni","tipoMovimento","importoCassa","esami104","serie104"]){
  const pos=html.indexOf("  function "+name+"(");
  vm.runInNewContext(html.slice(pos,html.indexOf("\n  }",pos)+4),ctx);
}
const prob={d1:.7,dX:.2,d2:.1,gg:.3,over:.26,e1:.45,eX:.45,e2:.1};
const match={id:1,casa:"Home",ospite:"Away",gara:"Home - Away",kickoff:"2025-12-01T14:00Z",frozen:"2025-12-01T10:00Z",prob,dc51b:{d1:.71,dX:.2,d2:.09},versione:"5.0",ris:"1–0",lega:"B"};
const a=ctx.esami104([match,{...match,ris:""},{...match,lega:"C"}],"1X2",4,"B");
assert.equal(a["DC 5.0"].n,0);
assert.equal(a["DC 5.1B"].wait,1);
assert.equal(a["DC 5.1B"].ok,1);
assert.equal(ctx.esami104([match],"1X2",0,"").Elo.n,0);
assert.equal(ctx.esami104([match],"Under 2,5",4,"")["DC 5.0"].ok,1);
assert.equal(ctx.esami104([match],"No Goal",4,"")["DC 5.0"].n,0);
const bet={data:"2025-12-01",tipster:"io",origine:"VEGGENTE",profitto:10,stake:10,esito:"vinta"};
const end="2025-12-02";
const s=ctx.serie104([bet,{...bet,esito:"aperta"},{...bet,osservata:true},{...bet,statoCore:"shadow"},
  {...bet,data:end,origine:"CODICI",profitto:-5,esito:"persa"}],
  [{data:"2025-11-30",importo:100},{data:end,tipoMovimento:"prelievo",importo:50}],bet.data,end);
assert.equal(s.list.at(-1).saldo,55);
assert.equal(s.list.at(-1).roi,25);
assert.equal(s.dd,55);
assert.equal(s.netDD,5);
assert.equal(s.groups.size,2);
assert.equal(s.groups.get("CODICI").net,-5);
const uid="a".repeat(36);
ctx.Deno={serve:fn=>ctx.handler=fn,env:{get:()=>"https://example.invalid"}};
ctx.fetch=async url=>{
  url=new URL(url);
  if(url.pathname==="/auth/v1/user")return Response.json({id:uid});
  if(url.searchParams.get("select").includes("modelli")){
    const chiave="garmin-pdf:"+uid+":2025-12-01";
    return Response.json([{chiave,nome:"Analisi_5.0.pdf",modelli:[match,{...match,id:2,frozen:match.kickoff}]},
      {chiave:chiave.replace(uid,"b".repeat(36)),modelli:[match]}]);
  }
  return Response.json([{chiave:"espn:20251201",dati:[{...match,stato:"FT",ft_c:1,ft_o:0}]}]);
};
vm.runInNewContext(require("node:module").stripTypeScriptTypes(fs.readFileSync(require.resolve("../supabase/functions/storico-modelli/index.ts"),"utf8")),ctx);
(async()=>{
 const url="https://example.invalid/?mese=2025-12";
 assert.equal((await ctx.handler(new Request(url,{method:"POST"}))).status,401);
 const r=await ctx.handler(new Request(url,{method:"POST",headers:{authorization:"Bearer test"}}));
 assert.equal(r.status,200);
 const data=await r.json();
 assert.equal(data.gare.length,1);
 assert.equal(data.gare[0].versione,"5.0");
 assert.equal(data.gare[0].ris,"1–0");
 assert.equal(data.scarti,1);
 console.log("storico104 ok");
})().catch(err=>{console.error(err);process.exitCode=1;});
