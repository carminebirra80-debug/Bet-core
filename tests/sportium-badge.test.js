const assert=require("node:assert/strict"),fs=require("node:fs");
const P=require("../receipt-parser.js");
const html=fs.readFileSync(require.resolve("../index.html"),"utf8");
const code=html.slice(html.indexOf("  function punteggioRicevuta("),html.indexOf("  async function leggiRicevuta("));
const ticket=(a,b)=>[
 "Giocata del: 20/12/2026 19:21","ADM: ABC123DEF456ABC123",
 "Schalke vs Borussia Mgladbach",a,"Deportivo La Coruna vs Real Madrid",b,
 "Quota totale : 1,85","Importo pagato: 10,00","Vincita potenziale: 18,51"
].join("\n");
const bad=ticket("GOAL/NO GOAL (GOAL I53)","ESITO FINALE 1X2 @HZ)");
const good=ticket("@ GOAL/NO GOAL GOAL | 1.53","@ ESITO FINALE 1X2 2 |1.21");
async function run(retry){
 const worker={recognize:async x=>({data:{text:x?retry:bad}}),terminate:async()=>{}};
 const ocr=Function("window","caricaLibreriaOCR","creaRicevutaInvertitaSeScura","creaRicevutaAltoContrasto",
   code+";return ocrRicevuta")({BetCoreReceiptParser:P},async()=>({createWorker:async()=>worker}),async()=>null,async(_,badge)=>!!badge);
 return ocr(false,()=>{});
}
(async()=>{
 const r=await run(good);
 assert.deepEqual(r.eventi.map(x=>[x.mercato,x.quota]),[["GOAL",1.53],["2",1.21]]);
 assert.deepEqual(r.avvisi,[]);
 assert.deepEqual([r.quota,r.stake,r.vincitaPotenziale],[1.85,10,18.51]);
 for(const x of [bad,good.replace("1.53","1.55"),good.replace("Schalke","Bayern")]){
  assert.ok((await run(x)).eventi.every(e=>!e.mercato&&!e.quota));
 }
 const extra=P.parseSportium(ticket("GOAL/NO GOAL NO GOAL | 1,53","ESITO FINALE 1X2 X 1,21"));
 assert.deepEqual(extra.eventi.map(e=>e.mercato),["NO GOAL","X"]);
})().catch(err=>{console.error(err);process.exitCode=1;});
