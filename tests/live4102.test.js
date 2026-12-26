"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync(process.env.BETCORE_INDEX||require.resolve("../index.html"),"utf8");
const store=new Map();
const sessionStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
const window={addEventListener(){},scrollTo(){},sessionStorage};
const ctx={window,document:{},localStorage:{getItem:()=>null},navigator:{},console,URL,Intl,setTimeout,clearTimeout,AbortController};
const source=html.slice(html.lastIndexOf("<script>")+8,html.indexOf("  try{\n    carica();\n    temaBC();"));
vm.runInNewContext(source+`
  disegna=()=>{};salva=()=>{};oggiRomaLive=()=>"2026-12-26";
  window.api={LIVE,S,CLOUD,statoFonteLive,propostaLive,confermaLive,liveRegistroBC,
    attaccaRicevuta,aggiungiCodice,importaLive,recuperaBozzaLive,eliminaBozzaLive,conservaBozzaLive,
    setOCR:f=>{ocrRicevuta=f;},draft:()=>bozzaLive,reset:()=>{bozzaLive=null;},
    chiusure:0,aggiornamenti:0};
  chiudi=async()=>{window.api.chiusure++;};
  caricaLive=async()=>{window.api.aggiornamenti++;};
})();`,ctx);
const a=window.api, l=a.LIVE;
(async()=>{
  const now=Date.now(),g={id:123,esito:"aperta",ticketId:"X123",gambe:[]};
  const s={legacy_id:"ticket:X123",proposta:"vinta",gambe:[]};
  a.S.giocate=[g];
  assert.ok(!a.statoFonteLive(now).ok);
  l.dati={aggiornato:new Date(now).toISOString(),cacheLiveMs:12000,schedine:[s],avvisi:[]};
  l.ultimo=now;
  assert.ok(a.statoFonteLive(now+47999).ok);
  assert.equal(a.statoFonteLive(now+48000).stato,"ritardo");
  assert.equal(a.propostaLive(g),s);
  assert.equal(a.liveRegistroBC(g),s);
  l.dati.avvisi=["Fonte non disponibile"];
  assert.equal(a.statoFonteLive(now).stato,"errore");
  assert.equal(a.propostaLive(g),null);
  l.dati.avvisi=[];l.dati.cacheLiveMs=60001;
  assert.equal(a.liveRegistroBC(g),null);
  await a.confermaLive(s);
  assert.equal(a.chiusure,0);assert.equal(a.aggiornamenti,1);
  delete l.dati.cacheLiveMs;
  assert.ok(!a.statoFonteLive(now).ok);
  l.dati.cacheLiveMs=0;l.dati.aggiornato=new Date(now-65000).toISOString();
  assert.ok(!a.statoFonteLive(now).ok);
  l.dati.aggiornato=new Date(now).toISOString();
  l.errore="Connessione assente";
  assert.ok(!a.statoFonteLive(now).ok);
  l.errore=null;
  await a.confermaLive({...s});
  assert.equal(a.chiusure,0,"il pulsante di una risposta sostituita non chiude nulla");
  await a.confermaLive(s);
  assert.equal(a.chiusure,1);

  const r={ticketId:" x123 ",eventi:[{evento:"A - B",mercato:"1",quota:2}],quota:2,stake:1};
  const other={id:321,nota:"originale",gambe:[]};
  assert.match(a.attaccaRicevuta(other,r),/già registrata/);
  assert.equal(other.gambe.length,0);
  assert.equal(a.aggiungiCodice("1",2,1,r),false);
  assert.equal(a.S.giocate.length,1);
  assert.match(a.attaccaRicevuta(g,{...r,ticketId:"new"}),/diversa/);

  a.CLOUD.user={id:"user1"};
  a.setOCR(async()=>({...r,ticketId:"ticket2",testoOcr:"esempio privato"}));
  await a.importaLive({});
  const b=a.draft();
  b.origine="LIBERA";b.quando="LIVE";b.r.eventi[0].quota=1.5;
  a.conservaBozzaLive(b);
  assert.equal(store.size,1);
  assert.ok(![...store.values()][0].includes("esempio privato"));
  a.reset();a.recuperaBozzaLive();
  assert.equal(a.draft().r.eventi[0].quota,1.5);
  assert.equal(a.draft().origine,"LIBERA");assert.equal(a.draft().quando,"LIVE");
  a.reset();a.CLOUD.user={id:"user2"};a.recuperaBozzaLive();
  assert.equal(a.draft(),null);assert.equal(store.size,0);
  await a.importaLive({});
  a.draft().giorno="2026-12-25";a.conservaBozzaLive(a.draft());
  a.reset();a.recuperaBozzaLive();
  assert.equal(a.draft(),null);assert.equal(store.size,0);
  await a.importaLive({});a.eliminaBozzaLive();
  assert.equal(store.size,0);
  console.log("4.102 · fonte, esiti, ricevute e bozze OK");
})().catch(e=>{console.error(e);process.exitCode=1;});
