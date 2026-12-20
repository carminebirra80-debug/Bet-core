"use strict";
const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm");
const html=fs.readFileSync(process.env.BETCORE_INDEX||require.resolve("../index.html"),"utf8");
const ctx={};
for(const name of ["legacyCloud","bonusDi","mercatoGrafico","prezzoGrafico","quotaGrafica","valoriBC","creaProvaBC","rientroBC","indizioBC"]){
  const start=html.indexOf("  function "+name+"(");
  assert(start>0,name);
  vm.runInNewContext(html.slice(start,html.indexOf("\n  function ",start+1)),ctx);
}
const g={id:1,stake:5,quota:12.81,evento:"Sistema",nota:"A-B 1 2.62 / X 3.40, C-D X 3.25 / 2 2.18. 5-uple 4 x 1,25 €",gambe:[
  ["A vs B","1X (doppia fissa)",2.62],["C vs D","X2 (doppia fissa)",2.18],
  ["E vs F","Under 3.5",1.66],["G vs H","GG",1.58],["I vs J","Under 2.5",1.70]
].map(([evento,mercato,quota])=>({evento,mercato,quota}))};
const s={sistema:true,gambe:g.gambe.map(x=>({partita:x.evento,mercato:x.mercato==="GG"?"Goal":x.mercato}))};
Object.assign(s.gambe[0],{stato_partita:"FT",punteggio:"1-1"});
const prima=JSON.stringify([s,g]);
const p=ctx.creaProvaBC(s,g), scelte=[p.scelte[0],"2","Under 3.5","Goal","Under 2.5"];
assert.equal(p.scelte[0],"X");
assert.equal(ctx.rientroBC(p,p.scelte),null);
assert.equal(ctx.rientroBC(p,scelte),41.31);
scelte[1]="X";assert.equal(ctx.rientroBC(p,scelte),61.59);
scelte[1]="1";assert.equal(ctx.rientroBC(p,scelte),0);
assert.equal(JSON.stringify([s,g]),prima);
assert.equal(ctx.rientroBC(ctx.creaProvaBC(s,{...g,nota:"ridotto"}),scelte),null);
const singola=ctx.creaProvaBC({gambe:[{partita:"X vs Y",mercato:"1 DNB"}]},
  {id:2,stake:10,quota:1.75,evento:"X vs Y",tipoSchedina:"SINGOLA"});
for(const [v,n] of [["1",17.5],["X",10],["2",0]])assert.equal(ctx.rientroBC(singola,[v]),n);
assert.match(ctx.indizioBC({mercato:"Goal",punteggio:"2-0"},["A","B"]),/B deve segnare/);
assert.match(ctx.indizioBC({mercato:"Under 2.5",punteggio:"1-1"},["A","B"]),/nessuno/);
console.log("Simulatore e Live OK");
