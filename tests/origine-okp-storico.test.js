"use strict";

// v4.78 (13/12/2026, chiesto da Carmine): OKP non si sceglie piu' per le
// giocate nuove, ma le 5 giocate OKP gia' registrate (22/11-05/12) devono
// restare OKP: se OKP sparisse da origineValida finirebbero sotto Veggente.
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
  estrai("  var ORIGINI = [","  // Dal 15/09/2026"),
  "  var INIZIO_VEGGENTE = \"2026-09-15\"; var ORIGINE_CODICI={id:\"CODICI\",nome:\"Codici\"};",
  estrai("  function origineValida(v){","\n  }\n")+"\n  }\n",
  estrai("  function origineDi(g){","  // La classificazione del protocollo")
].join("\n");
const ctx={};
vm.createContext(ctx);
vm.runInContext(codice+"\nthis.ORIGINI=ORIGINI;this.origineDi=origineDi;this.infoOrigine=infoOrigine;this.ORIGINI_STORICHE=ORIGINI_STORICHE;",ctx);

const ids=ctx.ORIGINI.map(o=>o.id);
assert.ok(!ids.includes("OKP"),"OKP non deve essere fra le scelte del modulo Nuova");
assert.equal(ids.join(","),"VEGGENTE,LIBERA,BETCORE_2027,MUSE_2027,GARMIN_BET_2027");

const okp={origine:"OKP",data:"2026-11-22"};
assert.equal(ctx.origineDi(okp),"OKP","una giocata OKP gia' registrata resta OKP");
assert.equal(ctx.infoOrigine("OKP").nome,"OKP (storico)");
assert.ok(ctx.ORIGINI_STORICHE.some(o=>o.id==="OKP"),"OKP resta nel Rendimento come storico");
assert.equal(ctx.infoOrigine("SCONOSCIUTA").id,"LIBERA","la riserva resta Libera");
console.log("ok origine-okp-storico");
