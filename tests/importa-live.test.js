"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"), vm=require("node:vm");
const P=require("../receipt-parser.js");
const html=fs.readFileSync(process.env.BETCORE_INDEX||require.resolve("../index.html"),"utf8");
const ticket=`Giocata del: 17/11/2026 12:00
ADM: 12345678901234567890
Scontrino acquistato!
17/11/2026 16:00 - Calcio - Serie A
Aurora vs Atletico Verde
@ vo25 OVER | 1.33.
17/11/2026 17:00 - Calcio - Serie B
Sporting Azzurro vs Unione Calcio
@ U/O 2.5 OVER | 1.42
Quota totale : 1.89
Importo pagato: 20,00 €
Vincita potenziale 37,77 €
Cashout 17,60 €`;
// Testo effettivamente mostrato su Android, inclusi separatori e parentesi OCR.
const android=ticket.replace("@ vo25 OVER | 1.33.","U/O25 | OVER [1.33]").replace("@ U/O 2.5 OVER | 1.42","U/O25 | OVER |1.42)");
const r=P.parseRicevuta(android);
assert.deepEqual(r.eventi.map(x=>[x.mercato,x.quota]),[["Over 2.5",1.33],["Over 2.5",1.42]]);
assert.deepEqual(r.eventi,P.parseRicevuta(ticket).eventi);
assert.deepEqual(P.parseRicevuta(android.replace("U/O25 | OVER [1.33]","U/025 | UNDER (1,33)")).eventi[0],
  P.parseRicevuta(ticket.replace("vo25 OVER","U/O 2,5 UNDER")).eventi[0]);
assert.equal(r.vincitaPotenziale,37.77);
assert.equal(P.parseRicevuta(ticket.replace("20,00","20.00")).stake,20);
assert.equal(P.parseRicevuta(ticket.replace("vo25 OVER","U/O 2,5 UNDER")).eventi[0].mercato,"Under 2.5");
assert.equal(P.parseRicevuta(ticket.replace("vo25 OVER | 1.33.","U/O 2.5")).eventi[0].mercato,"");
class Node {
  constructor(tag){this.tagName=tag;this.children=[];this.style={};this.attr={};this.listeners={};this.textContent="";}
  setAttribute(k,v){this.attr[k]=v;}
  get disabled(){return !!this.attr.disabled;}
  set disabled(v){if(v)this.attr.disabled=true;else delete this.attr.disabled;}
  addEventListener(k,v){this.listeners[k]=v;}
  appendChild(n){this.children.push(n);}
  find(text){return this.textContent===text?this:this.children.map(x=>x.find(text)).find(Boolean);}
  byLabel(text){return this.attr["aria-label"]===text?this:this.children.map(x=>x.byLabel(text)).find(Boolean);}
}
const document={createElement:t=>new Node(t)};
const localStorage={getItem:()=>null,setItem:()=>{}};
const window={addEventListener(){},scrollTo(){},confirm(){return false;},BetCoreReceiptParser:P};
const ctx={document,window,localStorage,console,Date,JSON,Intl,Math,URL,setTimeout,clearTimeout,navigator:{}};
const script=html.slice(html.lastIndexOf("<script>")+8,html.indexOf("  try{\n    carica();\n    temaBC();"));
vm.runInNewContext(script+`
  oggiRomaLive=()=>"2026-11-17";disegna=()=>{};salva=()=>{};
  window.test={S,registroBC,verificaLive,importazioneLive,usaBozzaLive,
    set:b=>{bozzaLive=b;},get:()=>bozzaLive,importaLive,ocr:f=>{ocrRicevuta=f;}};
})();`,ctx);
const api=window.test;
const b={uid:"",r,origine:"GARMIN_BET_2027",quando:"PRE"};
assert.equal(api.verificaLive(r),"");
assert.match(api.verificaLive({...r,data:"2026-11-16"}),/oggi/);
assert.match(api.verificaLive({...r,quota:1.55}),/quota/);
assert.match(api.verificaLive({...r,stake:200}),/Importo/);
assert.match(api.verificaLive({...r,eventi:r.eventi.slice(1),quota:1.42}),/Importo/);
assert.match(api.verificaLive({...r,ticketId:""}),/Codice/);
assert.ok(api.importazioneLive().find("＋  Importa screenshot"));
const incompleta=P.parseRicevuta(android.replace("[1.33]",""));
assert.equal(incompleta.eventi[0].mercato,"Over 2.5");
assert.equal(incompleta.eventi[0].quota,null);
api.set({...b,r:incompleta,origine:""});
const ui=api.importazioneLive();
const conferma=ui.find("Conferma e registra");
assert.ok(conferma.disabled);
const origine=ui.byLabel("Origine della giocata");
origine.value=b.origine;
origine.listeners.change.call(origine);
assert.ok(conferma.disabled,"la scelta dell'origine non supera un dato mancante");
const quota=ui.byLabel("Quota Aurora vs Atletico Verde");
for(const valore of ["1,30","1.33abc","-1,33","133","1,3",""]){
  quota.value=valore;
  quota.listeners.input.call(quota);
  assert.ok(conferma.disabled,valore);
}
quota.value="1,";
quota.listeners.input.call(quota);
assert.equal(api.importazioneLive().byLabel("Quota Aurora vs Atletico Verde").attr.value,"1,","una quota in corso di modifica si conserva");
assert.ok(api.importazioneLive().find("Conferma e registra").disabled);
quota.value="1,33";
quota.listeners.input.call(quota);
assert.equal(incompleta.eventi[0].quota,1.33);
assert.equal(conferma.disabled,false);
assert.equal(api.S.giocate.length,0);
api.set(b);
assert.ok(api.importazioneLive().find("€37,77"));
assert.equal(api.importazioneLive().find("Conferma e registra").disabled,false);
api.importazioneLive().find("Annulla").listeners.click();
api.usaBozzaLive(b,false);
assert.equal(api.S.giocate.length,0);
api.set(b);
api.registroBC.privato=true;
api.usaBozzaLive(b,false);
assert.equal(api.S.giocate.length,0);
api.registroBC.privato=false;
api.S.form.nota="Bozza da conservare";
api.usaBozzaLive(b,true);
assert.equal(api.S.form.nota,"Bozza da conservare");
const ok=api.importazioneLive().find("Conferma e registra");
ok.listeners.click();ok.listeners.click();
assert.equal(api.S.giocate.length,1);
assert.equal(api.S.form.nota,"Bozza da conservare");
const g=api.S.giocate[0];
assert.equal(g.esito,"aperta");assert.equal(g.profitto,0);assert.equal(g.incassato,null);
assert.equal(g.quota,1.89);assert.equal(g.stake,20);assert.equal(g.gambe[1].quota,1.42);
assert.equal(g.tipster,"garmin_bet_2027");assert.equal(g.ticketId,r.ticketId);
assert.ok(!("testoOcr" in g));
api.set({...b});
assert.ok(api.importazioneLive().find("Apri Registro"));
assert.ok(!api.importazioneLive().find("Conferma e registra"));
api.usaBozzaLive(api.get(),false);assert.equal(api.S.giocate.length,1);
api.set(null);
(async()=>{
  let end;
  api.ocr(()=>new Promise(resolve=>{end=resolve;}));
  const pending=api.importaLive({});
  api.importazioneLive().find("Annulla").listeners.click();
  end(r);await pending;
  assert.equal(api.get(),null);
  assert.equal(api.S.giocate.length,1);
  console.log("Importa Live · OCR, importi, conferma, privacy, annullamento e duplicati OK");
})().catch(err=>{console.error(err);process.exitCode=1;});
