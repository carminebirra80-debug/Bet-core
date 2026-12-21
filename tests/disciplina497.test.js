"use strict";
const fs=require("fs"),assert=require("node:assert/strict"),vm=require("node:vm");
const h=fs.readFileSync(require.resolve("../index.html"),"utf8");
const store=new Map(),day="2026-12-21";
const ctx={S:{giocate:[],budgetMese:200},registroBC:{privato:false},oggi:()=>day,utenteBozza:()=>"a",
 localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
 el:(tag,a={},kids=[])=>({tag,a,kids:kids.filter(Boolean),value:a?.value}),disegna:()=>{},budgetGiorno:()=>({oggi:10}),versatoQuestoMese:()=>0};
vm.runInNewContext(h.slice(h.indexOf("  function cent497"),h.indexOf("  function vistaCassa("))+h.match(/  function rigaRealeCore\(g\)[\s\S]*?\n  \}/)[0]+["breve","segnato","euro"].map(n=>h.split("\n").find(t=>t.startsWith("  function "+n+"("))).join("\n"),ctx);
for(const v of ["","-2","1.111","NaN","1e5","1,0.2"])assert.equal(ctx.soglia497(v),null);
assert.equal(ctx.soglia497("0"),0);
assert.equal(ctx.soglia497("12,30"),1230);
const b={data:day,stake:6,esito:"persa",profitto:-6};
const righe=[b,{...b,stake:3,esito:"aperta"},{...b,stake:4,esito:"vinta",profitto:2},{...b,osservata:true},{...b,statoCore:"shadow"},{...b,data:"2026-11-30"},{...b,data:"2026-12-18"},{...b,data:"2026-12-18"},{...b,data:"2026-12-22"}];
const c=ctx.calcola497(righe,day,700,1400,0,20000);
assert.deepEqual([c.giocato,c.aperto,c.perdita,c.netto,c.pausa,c.conclusi,c.rischio],[1300,300,400,-400,19,20,true]);
assert.equal(ctx.calcola497(righe,day,400,1300,20000,20000).avvisi.length,3);
assert.equal(ctx.calcola497([],day,null,1000,0,20000).avvisi.length,0);
assert.equal(ctx.calcola497([b],"2027-01-01",null,1000,0,20000).conclusi,0);
function nodes(n){return [n,...n.kids.flatMap(nodes)];}
function panel(){return nodes(ctx.disciplina497());}
const ui=panel();
ui.find(n=>n.tag==="input").value="7,30";
ui.find(n=>n.a?.text==="Salva").a.onclick();
assert.equal(ctx.stato497().limite,730);
ctx.registroBC.privato=true;
assert.ok(!panel().some(n=>n.tag==="input"||String(n.a?.text).includes("7,30")));
ctx.registroBC.privato=false;
ctx.utenteBozza=()=>"b";
assert.equal(ctx.stato497().limite,null);
ctx.utenteBozza=()=>"a";
panel().find(n=>n.a?.text==="Rimuovi limite").a.onclick();
assert.equal(ctx.stato497().limite,null);
console.log("Disciplina OK");
