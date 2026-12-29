"use strict";
const fs=require("node:fs"), vm=require("node:vm"), assert=require("node:assert/strict");
const html=fs.readFileSync(require.resolve("../index.html"),"utf8");
const ctx={osservatorioMercati:()=>({attr:{},children:[]}),DB:null,CLOUD:{user:null},el:(tag,attr,children)=>({tag,attr:attr||{},children:children||[],
  appendChild(n){this.children.push(n);}})};
const metodo=html.slice(html.indexOf("  function guidaAnalisi("),html.indexOf("  // Giocate aperte da piu"));
const pdf=html.slice(html.indexOf("  function sezionePronostici("),html.indexOf("  function vistaLive("));
vm.runInNewContext(metodo+"\n"+pdf,ctx);
function testo(n){return [n.attr.text||"",...n.children.filter(Boolean).map(testo)].join(" ");}
const guida=ctx.vistaGuida(), sezione=guida.children[0];
assert.equal(sezione.tag,"section");
assert.match(testo(sezione),/GARMIN BET 5\.0/);
const voci=sezione.children.filter(n=>n.tag==="details");
assert.equal(voci.length,7);
for(const v of voci){
  assert.equal(v.children[0].tag,"summary");
  assert.ok(testo(v.children[0]).trim().length>5);
  assert.ok(v.children.length>1);
}
for(const parola of ["1X2","GG","Under 2,5","Elo","Dixon-Coles","SHADOW","PASS","T−60","T−25","Rendimento"]){
  assert.ok(testo(sezione).includes(parola),parola);
}
assert.match(testo(voci[3]),/75,4%.*1,33.*1,35.*74,1%.*1,3 punti percentuali.*73,4%/);
for(const titolo of ["Origine","Codici","Ricevuta Sportbet o Sportium","Singola o multipla","Sincronizzazione"]){
  assert.ok(testo(guida).includes(titolo),titolo);
}
const off=ctx.sezionePronostici();
assert.equal(off.children[0].tag,"details");
assert.equal(off.children[0].attr.open,undefined);
assert.equal(testo(off.children[0].children[1]),testo(sezione));
assert.match(testo(off),/Accedi al cloud/);
ctx.DB={};ctx.CLOUD.user={id:"prova"};
ctx.pronosticiPDF={stato:"ok",giorno:"2026-12-20",oggi:"2026-12-20",pagine:[],url:"blob:prova",nome:"test.pdf"};
const on=ctx.sezionePronostici();
assert.match(testo(on),/Come leggere le analisi.*Apri PDF.*Scarica/);
assert.equal(ctx.pronosticiPDF.url,"blob:prova");
console.log("Guida analisi · sette capitoli, esempio, guida preesistente, anteprima e offline OK");
