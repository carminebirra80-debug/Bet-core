"use strict";

// v4.69 (28/11/2026, idea di Carmine): campanella sulle partite del Live.
// Le partite spente non mandano piu' le notifiche dei gol; la mappa dei
// punteggi intanto si aggiorna, cosi' riaccendendo non arrivano tutti i gol
// arretrati insieme.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const {stripTypeScriptTypes}=require("node:module");

process.removeAllListeners("warning");
const root=path.join(__dirname,"..");
const ts=fs.readFileSync(path.join(root,"supabase/functions/notifiche/gol.ts"),"utf8");
const js=stripTypeScriptTypes(ts).replace(/^export /gm,"");
const ctx={};
vm.runInNewContext(js+"\nthis.novita=novita;this.togliMuti=togliMuti;this.cambiaMuto=cambiaMuto;",ctx);
const {novita,togliMuti,cambiaMuto}=ctx;

const T=Date.UTC(2026,10,28,20,0);
function schedina(id,punteggio){
  return {origine:"VEGGENTE",gambe:[{abbinata:{id:id,casa:"Inter",ospite:"Genoa"},punteggio:punteggio,
    stato_partita:"2H",minuto:60,mercato:"1",stato:"passa"}]};
}
function due(punteggioA,punteggioB){
  return [schedina(11,punteggioA),{origine:"OKP",gambe:[{abbinata:{id:22,casa:"PSG",ospite:"Lorient"},punteggio:punteggioB,
    stato_partita:"2H",minuto:60,mercato:"1",stato:"passa"}]}];
}

// Primo giro: si memorizza senza avvisare. Secondo: gol in tutte e due.
let r=novita({},due("1-0","0-0"),T);
r=novita(r.mappa,due("2-0","1-0"),T+120000);
assert.equal(r.avvisi.length,2,"due gol, due avvisi");

// Inter spenta: resta solo il PSG.
let muti=cambiaMuto({},"11",true,T);
const filtrati=togliMuti(r.avvisi,muti);
assert.deepEqual(Array.from(filtrati,a=>a.tag),["gol-22"],"la partita spenta non deve suonare");

// Mentre e' spenta la mappa si aggiorna: riaccendendo non arriva il gol vecchio.
let r2=novita(r.mappa,due("3-0","1-0"),T+240000);
assert.equal(togliMuti(r2.avvisi,muti).length,0,"gol dell'Inter con campanella spenta");
muti=cambiaMuto(muti,"11",false,T+250000);
assert.equal(Object.keys(muti).length,0,"riaccesa");
let r3=novita(r2.mappa,due("3-0","1-0"),T+360000);
assert.equal(togliMuti(r3.avvisi,muti).length,0,"riaccendendo non arrivano i gol arretrati");
let r4=novita(r3.mappa,due("4-0","1-0"),T+480000);
assert.deepEqual(Array.from(togliMuti(r4.avvisi,muti),a=>a.tag),["gol-11"],"dopo la riaccensione i gol nuovi suonano");

// Le voci piu' vecchie di due giorni si tolgono da sole.
const vecchi=cambiaMuto({"5":T-3*86400000,"6":T-3600000},"7",true,T);
assert.deepEqual(Object.keys(vecchi).sort(),["6","7"]);

// L'app: tasto nella riga del Live, chiamate alla funzione notifiche.
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
assert.ok(/campanellaGamba\(s,g\)/.test(html),"la riga del Live deve avere la campanella");
assert.ok(html.includes('chiamaNotifiche("muto",{partita:id, muto:spegni})'),"il tasto deve chiamare ?azione=muto");
assert.ok(html.includes('chiamaNotifiche("muti")'),"il Live deve leggere le partite spente");
const idx=fs.readFileSync(path.join(root,"supabase/functions/notifiche/index.ts"),"utf8");
assert.ok(/togliMuti\(avvisi, muti\)/.test(idx),"il giro dei gol deve saltare le partite spente");
console.log("notifiche-campana: ok");
