"use strict";

// v4.69 (29/11/2026, chiesto da Carmine): passaggio "dal fondo al conto",
// saldo del fondo vincite e budget del mese contato solo sui soldi dal conto.
// Caso vero di novembre (estratto Revolut): nel fondo entrano 200 €, 120 €
// tornano nelle ricariche, 70 € tornano sul conto: restano 10 €.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

const html=fs.readFileSync(require.resolve("../index.html"),"utf8");
function estrai(inizio, fine){
  const i=html.indexOf(inizio), j=html.indexOf(fine,i);
  assert.ok(i>=0&&j>i,"blocco non trovato: "+inizio);
  return html.slice(i,j);
}
const codice=[
  estrai("  function tipoMovimento(v){","  // Effetto del movimento sulla cassa"),
  estrai("  function importoCassa(v){","  function totalePrelevato("),
  estrai("  function versatoQuestoMese(","  function conti("),
  estrai("  function cent(n){","\n"),
  estrai("  var NOTA_DAL_FONDO","  function rigaFreschi("),
  estrai("  function cassaDiMovimento(v){","  // Esegue un calcolo")
].join("\n");
const v=(data,importo,tipo,nota,cassa)=>({data,importo,tipoMovimento:tipo,nota:nota||null,cassa:cassa||"PRINCIPALE"});
const S={versamenti:[
  v("2026-11-05",50,"prelievo","Sul conto","CODICI"),
  v("2026-11-07",100,"prelievo","Al fondo vincite","CODICI"),
  v("2026-11-07",60,"fondo","Dal fondo al conto"),
  v("2026-11-08",70,"prelievo","Al fondo vincite","CODICI"),
  v("2026-11-14",10,"versamento","Dal fondo vincite · Sportium"),
  v("2026-11-14",10,"fondo","Dal fondo al conto"),
  v("2026-11-15",10,"versamento","Dal fondo vincite · Sportbet","CODICI"),
  v("2026-11-17",10,"versamento","Dal fondo vincite","CODICI"),
  v("2026-11-21",10,"versamento","Dal fondo vincite","CODICI"),
  v("2026-11-22",20,"versamento","Dal fondo vincite"),
  v("2026-11-22",30,"prelievo","Al fondo vincite"),
  v("2026-11-24",30,"versamento","Dal fondo vincite","CODICI"),
  v("2026-11-28",30,"versamento","Dal fondo vincite"),
  v("2026-11-29",25,"versamento",null)                       // soldi dal conto
]};
const ctx={S,Math,Number,String,Object,CASSA:"PRINCIPALE",oggi:()=>"2026-11-29"};
vm.runInNewContext(codice+"\nthis.freschi=soldiFreschi;this.tipo=tipoMovimento;this.mese=versatoQuestoMese;this.mov=movimentiCassa;this.importoCassa=importoCassa;",ctx);

const tutto=ctx.freschi("","");
assert.equal(tutto.fondoAlConto,70);
assert.equal(tutto.fondo,10,"nel fondo devono restare 10 €, come su Revolut");
assert.equal(tutto.dalConto,25);
assert.equal(tutto.netti,cent(25-50-70),"freschi: 25 dal conto - 50 tornati - 70 dal fondo al conto");
function cent(n){ return Math.round(n*100)/100; }

// Il passaggio fondo -> conto non tocca la cassa Sportium.
assert.equal(ctx.tipo(S.versamenti[2]),"fondo");
assert.ok(!ctx.mov().some(x=>x.tipoMovimento==="fondo"),"i passaggi del fondo non sono movimenti dei book");
const cassa=ctx.mov().reduce((t,x)=>t+ctx.importoCassa(x),0);
assert.equal(cassa,10+20-30+30+25,"cassa Sportium solo con i suoi movimenti");

// Budget: solo i 25 € dal conto, non i 120 € dal fondo.
assert.equal(ctx.mese(),25,"il budget conta solo i soldi presi dal conto");
assert.equal(ctx.mese(true),120,"i 120 € dal fondo, mostrati a parte nella nota");

assert.match(html,/"text":"Dal fondo al conto"/);
assert.match(html,/"Nel fondo vincite ora"/);
console.log("fondo-conto: ok");
