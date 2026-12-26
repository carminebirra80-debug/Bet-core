"use strict";

// 06/10/2026: Rubino e Mercante eliminati (anche le loro giocate), scheda
// Tipster diventata Rendimento. Agosto e settembre restano nei conti: Carmine
// ha scelto di contare tutto da agosto, statistiche e cassa.

const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

class Element {
  constructor(tag,document){
    this.tagName=String(tag).toUpperCase();
    this.ownerDocument=document;
    this.children=[];
    this.parentNode=null;
    this.style={};
    this.listeners={};
    this.attributes={};
    this.className="";
    this._text="";
  }
  appendChild(child){
    child.parentNode=this;
    this.children.push(child);
    return child;
  }
  removeChild(child){
    const i=this.children.indexOf(child);
    if(i>=0)this.children.splice(i,1);
    child.parentNode=null;
    return child;
  }
  replaceChild(next,old){
    const i=this.children.indexOf(old);
    if(i>=0){this.children[i]=next;next.parentNode=this;old.parentNode=null;}
    return old;
  }
  addEventListener(name,handler){this.listeners[name]=handler;}
  setAttribute(name,value){
    this.attributes[name]=String(value);
    if(name==="id")this.ownerDocument.ids[String(value)]=this;
    this[name]=value;
  }
  get firstChild(){return this.children[0]||null;}
  set textContent(value){this._text=String(value==null?"":value);}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join("");}
  set innerHTML(value){this._text=String(value||"");this.children=[];}
  get innerHTML(){return this.textContent;}
}

class Document {
  constructor(){
    this.ids={};
    this.head=new Element("head",this);
    this.body=new Element("body",this);
    const app=new Element("div",this);
    app.setAttribute("id","app");
    this.body.appendChild(app);
  }
  createElement(tag){return new Element(tag,this);}
  getElementById(id){return this.ids[id]||null;}
}


// Una giocata principale e una cassa principale con 50 versati.
const base={quotaCheck:null,confidence:null,debrief:"",statoCore:"ufficiale",osservata:false,bookmaker:"Sportium",
  faseIngresso:"PRE",classificazione:"PERSONALE",ticketId:"",orarioIngresso:"",gambe:[],tipoSchedina:"SINGOLA",nota:""};
const oggiIso=(()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);})();
const picks=[
  {...base,id:1,data:"2026-10-16",tipster:"io",origine:"VEGGENTE",evento:"Inter - Roma",mercato:"1",quota:2,stake:5,esito:"vinta",profitto:5},
  // Un codice di ieri ancora aperto: deve comparire in "Ancora da chiudere".
  {...base,id:2,data:"2026-10-16",tipster:"io",origine:"CODICI",codiceSchedina:"111111",evento:"Codice 111111",mercato:"MULTIPLA",
    tipoSchedina:"MULTIPLA",bookmaker:"Sportbet",quota:4,stake:1,esito:"aperta",profitto:0,orarioIngresso:"2026-10-16T10:00:00.000Z"}
];
const storage={
  "registro-tipster-v1":JSON.stringify({giocate:picks,versamenti:[
    {id:1,data:"2026-10-01",importo:50,tipoMovimento:"versamento"}
  ],tetti:{sabato:10,domenica:10,feriali:5},budgetMese:200}),
  "registro-tipster-cloud-sync":"1",
  "registro-tipster-guided-v1":"1"
};

const localStorage={
  getItem:key=>Object.prototype.hasOwnProperty.call(storage,key)?storage[key]:null,
  setItem:(key,value)=>{storage[key]=String(value);},
  removeItem:key=>{delete storage[key];}
};
const document=new Document();
const calls=[];
const session={user:{id:"user-test",email:"test@example.com"}};
// Il cloud finto ricorda le righe inviate, come quello vero: dal 23/10/2026
// l'app sincronizza anche all'apertura e una seconda sync deve ritrovarle.
const cloudFinto={};
function salvaNelCloud(table,rows){ if(!Array.isArray(rows)) return; const m=cloudFinto[table]||(cloudFinto[table]=new Map()); rows.forEach(r=>m.set(r.legacy_id,JSON.parse(JSON.stringify(r)))); }
function righeCloud(table){ return cloudFinto[table]?[...cloudFinto[table].values()].map(r=>JSON.parse(JSON.stringify(r))):[]; }
const db={
  auth:{
    getSession:async()=>({data:{session}}),
    getUser:async()=>({data:{user:session.user}}),
    onAuthStateChange:cb=>{setTimeout(()=>cb("INITIAL_SESSION",session),0);}
  },
  // Le proposte del Veggente arrivano da una funzione, non da una tabella.
  rpc:async(nome,parametri)=>{
    calls.push({azione:"rpc",nome,parametri});
    return {error:null,data:[
      {id:64,data:"2026-10-14",tipo:"RADDOPPIO",stato:"PROPOSTA",quota_totale:2.16,giocata:false,
        gambe:[{partita:"Italia - Israele",mercato:"Over 2.5",quota:1.44,voto:"A"},{partita:"Norvegia - Slovenia",mercato:"1",quota:1.50,voto:"A"}]},
      {id:65,data:"2026-10-14",tipo:"MULTIPLA_5",stato:"PROPOSTA",quota_totale:4.59,giocata:false,
        gambe:[{partita:"A - B",mercato:"1",quota:1.5},{partita:"C - D",mercato:"Goal",quota:1.7},{partita:"E - F",mercato:"X2",quota:1.8}]}
    ]};
  },
  from:table=>({
    upsert:async(rows,options)=>{calls.push({azione:"upsert",table,rows,options});salvaNelCloud(table,rows);return {error:null};},
    select:()=>{
      const result={error:null,data:table==="impostazioni"?null:righeCloud(table),count:0};
      const chain={eq:()=>chain,order:()=>chain,range:async(a,b)=>{const t=Array.isArray(result.data)?result.data:[];return {error:null,data:t.slice(a,b+1),count:t.length};},maybeSingle:async()=>({error:null,data:null}),
        then:(resolve,reject)=>Promise.resolve(result).then(resolve,reject)};
      return chain;
    },
    delete:()=>{calls.push({azione:"delete",table});return {eq:()=>({eq:async()=>({error:null})})};},
    update:()=>({eq:()=>({eq:async()=>({error:null})})})
  })
};
// Lettore OCR finto (18/10/2026): restituisce il testo vero di Tesseract sul
// ticket Sportbet del sistema del 17/10. Basta a provare i pulsanti
// "Da screenshot" e "Ricevuta" della scheda Codici senza immagini vere.
let testoTicket=fs.readFileSync(require.resolve("./dati/sportbet-sistema-pc.txt"),"utf8");
const _crea=document.createElement.bind(document);
document.createElement=function(tag){
  const e=_crea(tag);
  if(String(tag).toLowerCase()==="canvas") e.getContext=()=>({drawImage(){},putImageData(){},
    getImageData:()=>({data:new Uint8ClampedArray(64).fill(20)})});
  return e;
};
const window={
  Tesseract:{createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:testoTicket}}),terminate:async()=>{}})},
  createImageBitmap:async()=>({width:671,height:1076,close(){}}),
  BetCoreMarketTaxonomy:require("../market-taxonomy.js"),
  BetCoreMarketMetrics:require("../market-metrics.js"),
  BetCoreSyncMerge:require("../sync-merge.js"),
  BetCoreReceiptParser:require("../receipt-parser.js"),
  supabase:{createClient:()=>db},
  addEventListener:()=>{},scrollTo:()=>{},confirm:()=>true,alert:()=>{}
};
const sandbox={window,document,localStorage,navigator:{},console,Date,Math,JSON,Object,Array,String,Number,
  Boolean,RegExp,Promise,Infinity,parseFloat,parseInt,isNaN,setTimeout,clearTimeout,URL,Blob};
window.window=window;window.document=document;window.localStorage=localStorage;window.navigator=sandbox.navigator;

const html=fs.readFileSync(require.resolve("../index.html"),"utf8");
const inline=html.slice(html.lastIndexOf("<script>")+8,html.lastIndexOf("</script>"));
vm.runInNewContext(inline,sandbox,{filename:"index-inline.js"});

function ultimeInviate(calls,table){
  // Dal 23/10/2026 l'app sincronizza anche all'apertura: le righe possono
  // partire in piu' invii. Conta l'ultima versione inviata di ogni riga.
  const per=new Map();
  calls.filter(x=>x.azione==="upsert"&&x.table===table).forEach(c=>c.rows.forEach(r=>per.set(r.legacy_id,r)));
  const tutte=calls.filter(x=>x.azione==="upsert"&&x.table===table);
  return tutte.length?{options:tutte[tutte.length-1].options,rows:[...per.values()]}:null;
}
(async()=>{
  await new Promise(resolve=>setTimeout(resolve,5));
  const app=document.getElementById("app");
  const cassaInAlto=()=>app.children[0].textContent;
  clickNav(app,"Cassa");
  assert.ok(findElement(app,x=>x.className==="cassa-book"&&x.attributes["data-book"]==="PRINCIPALE").textContent.startsWith("Sportium€55,00"),"cassa principale attesa 50 + 5");

  // Registrare un codice: tre campi e +. La puntata parte da 1 €.
  clickNav(app,"Codici");
  assert.ok(app.textContent.includes("Cassa codici · Sportbet"));
  assert.ok(app.textContent.includes("Ancora da chiudere"),"il codice di ieri ancora aperto va mostrato");
  function campo(ph){ return findElement(app,x=>x.tagName==="INPUT"&&x.attributes.placeholder===ph); }
  const puntata=findElement(app,x=>x.tagName==="INPUT"&&x.parentNode&&x.parentNode.className==="codici-riga"&&x.attributes.value==="1");
  assert.ok(puntata,"la puntata deve partire da 1 €");
  async function registra(codice,quota,stake){
    const c=campo("Codice"), q=campo("Quota");
    c.value=codice; q.value=quota;
    const p=findElement(app,x=>x.tagName==="INPUT"&&x.parentNode&&x.parentNode.className==="codici-riga"&&x.attributes.placeholder===undefined);
    if(stake!==undefined) p.value=stake; else p.value=p.attributes.value;
    findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="+").listeners.click();
    // L'app usa l'ora in millisecondi come id: a mano due codici non cadono
    // mai nello stesso millisecondo, qui si'. Senza pausa il test era
    // instabile (17/10/2026: falliva una volta su due anche su main).
    await new Promise(resolve=>setTimeout(resolve,3));
  }
  await registra("186516","4.20");
  await registra("521267","7.85","3");
  await registra("186516","4.20","1");   // stesso codice giocato due volte: due giocate
  let salvate=JSON.parse(storage["registro-tipster-v1"]).giocate.filter(g=>g.origine==="CODICI");
  assert.equal(salvate.length,4,"tre codici nuovi piu' quello di ieri");
  const nuovo=salvate.find(g=>g.codiceSchedina==="521267");
  assert.equal(nuovo.quota,7.85); assert.equal(nuovo.stake,3); assert.equal(nuovo.bookmaker,"Sportbet");
  assert.equal(nuovo.data,oggiIso); assert.equal(nuovo.esito,"aperta");
  assert.equal(storage["registro-ultima-puntata-codici"],"1","si ricorda l'ultima puntata usata");
  // Quota mancante: niente codice, e l'errore lo dice.
  await registra("999999","");
  assert.ok(cassaInAlto().includes("Inserisci la quota del codice"));
  assert.equal(JSON.parse(storage["registro-tipster-v1"]).giocate.filter(g=>g.origine==="CODICI").length,4);

  // Cassa codici: si parte spostando 20 € dalla principale. Dal 28/10/2026
  // i movimenti dei due book si registrano tutti dalla scheda Cassa.
  clickNav(app,"Codici");
  assert.ok(findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Vai ai movimenti Sportbet"),"dai Codici si arriva ai movimenti");
  clickNav(app,"Cassa");
  // Dal 31/10/2026 il modulo dei movimenti si apre con un tasto.
  assert.ok(!findElement(app,x=>x.tagName==="INPUT"&&x.id==="movimento-importo"),"modulo chiuso di serie");
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Registra movimento").listeners.click();
  const importo=findElement(app,x=>x.tagName==="INPUT"&&x.id==="movimento-importo");
  importo.value="20";
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Sposta su Sportbet").listeners.click();
  // Principale: 55 - 20 = 35. Codici: 20 versati, nessuna giocata chiusa.
  assert.ok(!cassaInAlto().includes("dal massimo documentato"),"spostare soldi non e' un calo della cassa: "+cassaInAlto());
  const scheda=b=>findElement(app,x=>x.className==="cassa-book"&&x.attributes["data-book"]===b);
  assert.ok(scheda("PRINCIPALE").textContent.startsWith("Sportium€35,00"),"la principale scende di 20");
  assert.ok(app.textContent.includes("Soldi veri+€5,00"),"il risultato reale resta +5");
  const mov=JSON.parse(storage["registro-tipster-v1"]).versamenti;
  assert.ok(mov.some(v=>v.cassa==="CODICI"&&v.importo===20&&v.tipoMovimento==="rettifica"));
  // Lo spostamento fra casse e' una coppia di righe: niente tasto per
  // spostarne una sola nell'altra cassa (20/10/2026).
  const rigaSpost=findElement(app,x=>x.tagName==="LI"&&x.className==="vers"&&x.textContent.includes("spostamento · Sportbet"));
  assert.ok(rigaSpost,"spostamento nel registro dei movimenti");
  assert.ok(!findElement(rigaSpost,x=>x.tagName==="BUTTON"&&/^Sposta in/.test(x.textContent)),"niente tasto Sposta sullo spostamento");
  assert.ok(findElement(app,x=>x.tagName==="LI"&&x.className==="vers"&&x.textContent.includes("spostamento · Sportium-€20,00")),"l'altra meta' dello spostamento");
  assert.ok(mov.some(v=>v.cassa==="PRINCIPALE"&&v.importo===-20&&v.tipoMovimento==="rettifica"));
  clickNav(app,"Codici");
  let verd=findElement(app,x=>x.className==="verdetto").textContent;
  assert.ok(verd.includes("€20,00"),"la cassa codici sale a 20: "+verd);
  assert.ok(verd.includes("€6,00 in gioco"),"1+3+1+1 in gioco: "+verd);
  assert.ok(verd.includes("risultato +€0,00"),"spostare soldi non e' un risultato: "+verd);

  // Chiusura direttamente dalla lista: 521267 vinto (3 x 7.85 - 3 = 20.55).
  const rigaVinta=findElement(app,x=>x.tagName==="LI"&&x.className==="codici-voce"&&x.textContent.includes("521267"));
  findElement(rigaVinta,x=>x.tagName==="BUTTON"&&x.textContent==="Vinta").listeners.click();
  await new Promise(resolve=>setTimeout(resolve,5));
  const rigaPersa=findElement(app,x=>x.tagName==="LI"&&x.className==="codici-voce"&&x.textContent.includes("111111"));
  findElement(rigaPersa,x=>x.tagName==="BUTTON"&&x.textContent==="Persa").listeners.click();
  await new Promise(resolve=>setTimeout(resolve,5));
  verd=findElement(app,x=>x.className==="verdetto").textContent;
  // 20 + 20.55 - 1 = 39.55
  assert.ok(verd.includes("€39,55"),"cassa codici dopo le chiusure: "+verd);
  assert.ok(verd.includes("risultato +€19,55"),"risultato dei codici: "+verd);
  // Dal 4.101 i saldi di entrambi i book si leggono nel Riepilogo, verificato sotto.
  assert.ok(verd.includes("€2,00 in gioco"),"il saldo dei codici mostra la quota in gioco");
  assert.ok(app.textContent.includes("+€20,55"),"profitto del codice vinto nella lista");

  // Cassa: il totale delle due casse. Principale 35, codici 39,55.
  clickNav(app,"Cassa");
  // Dal 28/10/2026: una scheda per book, poi i totali.
  assert.ok(scheda("PRINCIPALE").textContent.startsWith("Sportium€35,00"),"Sportium: "+scheda("PRINCIPALE").textContent.slice(0,40));
  const sb=scheda("CODICI").textContent;
  assert.ok(sb.startsWith("Sportbet€39,55"),"Sportbet: "+sb.slice(0,40));
  assert.ok(sb.includes("di cui €2,00 in gioco · liberi €37,55"),"in gioco e liberi: "+sb);
  const tt=findElement(app,x=>x.className==="cassa-totali").textContent;
  assert.ok(tt.includes("Totale€74,55")&&tt.includes("In gioco€2,00")&&tt.includes("Liberi€72,55"),"totali: "+tt);
  // Risultato: principale +5, codici +19,55 (lo spostamento non conta).
  const ris=findElement(app,x=>String(x.className).indexOf("verdetto-soldi")>=0).textContent;
  assert.ok(ris.includes("Soldi veri+€24,55"),"risultato totale: "+ris);
  assert.ok(ris.includes("€74,55 in cassa + €0,00 prelevati − €50,00 versati"),"la formula si legge: "+ris);

  // Riepilogo giornaliero delle due casse (v4.38). Il 16/10: principale +5
  // (Inter - Roma, Sportium) e codici -1 (111111, Sportbet) = +4. Oggi solo
  // il codice vinto,
  // +20,55; lo spostamento di 20 fra le casse si annulla e non compare.
  // Storico: di serie i mesi; i giorni con un tocco (31/10/2026).
  assert.ok(!app.textContent.includes("Riepilogo giornaliero"),"di serie lo storico mostra i mesi");
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Giorni").listeners.click();
  assert.ok(app.textContent.includes("Riepilogo giornaliero · Sportium + Sportbet"),"titolo del riepilogo a due casse");
  assert.ok(!app.textContent.includes("Mese per mese"),"un elenco solo alla volta");
  const giorno=d=>findElement(app,x=>x.className&&String(x.className).indexOf("mese")===0&&x.children.length>=3&&
    x.children[0].textContent.indexOf(d)===0);
  const ieri=giorno("16/10");
  assert.ok(ieri,"riga del 16/10 mancante");
  assert.equal(ieri.children[0].textContent,"16/10+€4,00","totale del 16/10 = +5 - 1: "+ieri.textContent);
  assert.equal(ieri.children[2].textContent,"Sportium +€5,00 · Sportbet -€1,00","dettaglio per cassa: "+ieri.textContent);
  const oggiRiga=giorno(oggiIso.slice(8,10)+"/"+oggiIso.slice(5,7));
  assert.ok(oggiRiga,"riga di oggi mancante");
  assert.equal(oggiRiga.children[0].textContent.slice(5),"+€20,55","oggi conta il codice vinto: "+oggiRiga.textContent);
  assert.equal(oggiRiga.children[2].textContent,"Sportbet +€20,55","oggi gioca solo la cassa codici: "+oggiRiga.textContent);
  assert.ok(!oggiRiga.textContent.includes("rettifica"),"lo spostamento fra casse si annulla: "+oggiRiga.textContent);

  // Riepilogo mensile delle due casse: ottobre 2026 = Sportium +5 e
  // Sportbet -1, piu' il codice vinto di oggi se il test gira in ottobre.
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Mesi").listeners.click();
  assert.ok(app.textContent.includes("Mese per mese · Sportium + Sportbet"),"titolo del mensile a due casse");
  const ottobre=findElement(app,x=>String(x.className).indexOf("riep-mese")===0&&x.attributes["data-mese"]==="2026-10");
  assert.ok(ottobre,"riga di ottobre 2026 mancante");
  const inOttobre=oggiIso.slice(0,7)==="2026-10";
  assert.equal(ottobre.children[0].textContent,"Ottobre 2026");
  const giocate=ottobre.children[1].textContent;
  assert.ok(giocate.startsWith("Giocate"+(inOttobre?"+€24,55":"+€4,00")),"totale del mese: "+giocate);
  assert.ok(giocate.endsWith("Sportium +€5,00 · Sportbet "+(inOttobre?"+€19,55":"-€1,00")),"mese per bookmaker: "+giocate);
  // Lo spostamento di oggi si annulla nei movimenti del mese.
  assert.ok(ottobre.children[2].textContent.startsWith("Movimenti"),"movimenti del mese: "+ottobre.children[2].textContent);

  function filtraCodici(){
    const filtro=findElement(app,x=>x.tagName==="SELECT"&&x.attributes["aria-label"]==="Tipster");
    filtro.value="CODICI"; filtro.listeners.change.call(filtro);
  }
  // Registro: i codici non lo intasano, compaiono solo col loro filtro.
  clickNav(app,"Registro");
  assert.ok(app.textContent.includes("Inter - Roma"));
  assert.ok(!app.textContent.includes("Codice 186516"),"i codici non vanno nella vista Tutte");
  filtraCodici();
  assert.ok(app.textContent.includes("Codice 186516")&&!app.textContent.includes("Inter - Roma"));

  // Nota (v4.39): il modulo di modifica ha il campo, la nota si salva, si
  // vede nel Registro e nella lista Codici, e va al cloud.
  const vinto=findElement(app,x=>x.tagName==="LI"&&String(x.className).indexOf("voce")===0&&x.textContent.includes("Codice 521267"));
  findElement(vinto,x=>x.tagName==="BUTTON"&&x.textContent==="Modifica").listeners.click();
  const nota=findElement(app,x=>x.tagName==="TEXTAREA"&&x.id==="campo-nota");
  assert.ok(nota,"campo Nota mancante nel modulo");
  assert.equal(nota.value,"","nota vuota all'inizio");
  nota.value="bonus 4,20 incluso nella quota"; nota.listeners.input.call(nota);
  findElement(app,x=>x.tagName==="BUTTON"&&x.id==="bottone-registra").listeners.click();
  await new Promise(resolve=>setTimeout(resolve,5));
  const conNota=JSON.parse(storage["registro-tipster-v1"]).giocate.find(g=>g.codiceSchedina==="521267");
  assert.equal(conNota.nota,"bonus 4,20 incluso nella quota","la nota si salva");
  assert.equal(conNota.stake,3,"la modifica della nota non tocca la puntata");
  clickNav(app,"Registro");
  filtraCodici();
  assert.ok(app.textContent.includes("bonus 4,20 incluso nella quota"),"la nota si vede nel Registro");
  clickNav(app,"Codici");
  assert.ok(app.textContent.includes("€3,00 · bonus 4,20 incluso nella quota"),"la nota si vede nella lista Codici");

  // Rendimento: scheda Codici Veggente a parte, la scheda Veggente non li vede.
  clickNav(app,"Rendimento");
  const rend=app.textContent;
  assert.ok(rend.includes("Codici Veggente+€19,55"),"scheda codici: +20,55 - 1: "+rend.slice(0,400));
  assert.ok(rend.includes("Codici2"),"due codici chiusi");
  assert.ok(rend.includes("Quota 6 – 10+€20,55"),"fascia di quota del codice vinto");
  assert.ok(rend.includes("Veggente+€5,00"),"la scheda Veggente resta con la sua sola giocata");


  // Sync: origine e codice vanno al cloud, i movimenti con la loro cassa.
  clickNav(app,"Dati");
  assert.ok(app.textContent.includes("BET Core versione "+html.match(/var VERSIONE = "([^"]+)"/)[1]),"la versione si vede in fondo a Dati");
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Invia ora").listeners.click();
  await new Promise(resolve=>setTimeout(resolve,5));
  const up=ultimeInviate(calls,"picks");
  const rigaCodice=up.rows.find(r=>r.codice_schedina==="521267");
  assert.ok(rigaCodice,"il codice va al cloud");
  // Dopo il primo invio l'identita' nel cloud e' fissata sulla giocata: un
  // ticket aggiunto dopo non deve piu' cambiarla (19/10/2026, codice 685766).
  const dopoInvio=JSON.parse(storage["registro-tipster-v1"]).giocate.filter(g=>g.codiceSchedina==="186516");
  assert.ok(dopoInvio.length&&dopoInvio.every(g=>g.cloudLegacyId===String(g.id)),"identita' cloud fissata al primo invio: "+JSON.stringify(dopoInvio.map(g=>g.cloudLegacyId)));
  assert.equal(rigaCodice.origine,"CODICI");
  assert.equal(rigaCodice.nota,"bonus 4,20 incluso nella quota","la nota va al cloud");
  const upV=ultimeInviate(calls,"versamenti");
  assert.ok(upV.rows.some(r=>r.cassa==="CODICI"&&r.importo===20),"il movimento della cassa codici va al cloud con la sua cassa");
  assert.ok(upV.rows.some(r=>r.cassa==="PRINCIPALE"&&r.importo===50),"i movimenti vecchi restano della principale");

  // Ricevuta su un codice gia' registrato (18/10/2026): le partite del ticket
  // si attaccano al codice, la nota dice che e' un sistema, il ticket si
  // salva; la puntata diversa viene segnalata ma non cambiata da sola.
  clickNav(app,"Codici");
  const scegli=async(input)=>{ input.files=[{name:"ticket.jpg"}]; input.listeners.change.call(input); await new Promise(r=>setTimeout(r,20)); };
  const riga186=findElement(app,x=>x.tagName==="LI"&&x.className==="codici-voce"&&x.textContent.includes("186516")&&x.textContent.includes("Ricevuta"));
  assert.ok(riga186,"il codice aperto senza partite deve avere il pulsante Ricevuta");
  assert.ok(!findElement(app,x=>x.tagName==="LI"&&x.className==="codici-voce"&&x.textContent.includes("521267")&&x.textContent.includes("Ricevuta")),
    "un codice gia' chiuso non ha il pulsante Ricevuta");
  await scegli(findElement(riga186,x=>x.tagName==="INPUT"&&x.type==="file"));
  let salv=JSON.parse(storage["registro-tipster-v1"]).giocate;
  const conTicket=salv.find(g=>g.codiceSchedina==="186516"&&g.gambe.length);
  assert.ok(conTicket,"partite attaccate al codice");
  assert.equal(conTicket.gambe.length,7);
  assert.deepEqual(conTicket.gambe[4],{evento:"Brentford vs Liverpool",mercato:"GG + OVER 2.5",quota:1.69,esito:null});
  assert.equal(conTicket.nota,"Sistema (7)","la nota dice che e' un sistema: il Live non lo dara' perso alla prima gamba");
  assert.equal(conTicket.ticketId,"DF07EA0A1110CF360907");
  assert.equal(conTicket.stake,1,"la puntata non cambia da sola");
  assert.ok(app.textContent.includes("186516: 7 partite collegate al Live."),"messaggio di conferma: "+app.textContent.slice(0,300));
  assert.ok(app.textContent.includes("sul ticket la puntata e' €2,20, qui €1,00"),"puntata diversa segnalata");
  assert.ok(app.textContent.includes("· 7 partite · Sistema (7)"),"la riga del codice mostra le partite");
  assert.ok(!findElement(app,x=>x.tagName==="LI"&&x.className==="codici-voce"&&x.textContent.includes("7 partite")&&x.textContent.includes("Ricevuta")),
    "con tutte le partite lette il pulsante Ricevuta sparisce");
  // La ricevuta aggiunge il ticket, ma la giocata nel cloud resta la stessa
  // riga (18/10/2026: il codice 664156 era finito due volte nel cloud).
  clickNav(app,"Dati");
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Invia ora").listeners.click();
  await new Promise(resolve=>setTimeout(resolve,5));
  const inviate=calls.filter(x=>x.azione==="upsert"&&x.table==="picks").pop().rows.filter(r=>r.codice_schedina==="186516");
  const conPartite=inviate.find(r=>(r.gambe||[]).length===7);
  assert.ok(conPartite,"il codice con le partite va al cloud");
  assert.equal(conPartite.legacy_id,String(conTicket.id),"stessa identita' di prima: niente seconda riga nel cloud");
  clickNav(app,"Codici");

  // Stessa ricevuta del codice 186516, anche se cambia il codice proposto.
  const primaDelDuplicato=storage["registro-tipster-v1"];
  await scegli(findElement(app,x=>x.tagName==="INPUT"&&x.type==="file"&&x.parentNode.className==="bc-codici"));
  assert.ok(app.textContent.includes("Ricevuta già registrata"));
  assert.ok(!app.textContent.includes("Ticket letto:"));
  assert.equal(storage["registro-tipster-v1"],primaDelDuplicato);
  // Una seconda ricevuta, con identificativo diverso, resta registrabile.
  testoTicket=testoTicket.replace("DFO7EA0A1110CF360907","DF07EA0A1110CF360908");
  await scegli(findElement(app,x=>x.tagName==="INPUT"&&x.type==="file"&&x.parentNode&&x.parentNode.className==="bc-codici"));
  assert.ok(app.textContent.includes("Ticket letto: 7 partite · puntata €2,20 · sistema"),"riepilogo del ticket letto");
  assert.ok(app.textContent.includes("Venezia vs Napoli — 2 + GG"));
  const qn=findElement(app,x=>x.tagName==="INPUT"&&x.attributes.placeholder==="Quota?");
  assert.ok(qn,"per un sistema la quota resta da scrivere");
  const pn=findElement(app,x=>x.tagName==="INPUT"&&x.parentNode&&x.parentNode.className==="codici-riga"&&x.attributes.value==="2.2");
  assert.ok(pn,"puntata letta dal ticket");
  findElement(app,x=>x.tagName==="INPUT"&&x.attributes.placeholder==="Codice").value="576335";
  qn.value="10.31";
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="+").listeners.click();
  salv=JSON.parse(storage["registro-tipster-v1"]).giocate;
  const nuovoSis=salv.find(g=>g.codiceSchedina==="576335");
  assert.ok(nuovoSis,"codice da screenshot registrato");
  assert.equal(nuovoSis.stake,2.2); assert.equal(nuovoSis.quota,10.31);
  assert.equal(nuovoSis.gambe.length,7);
  assert.equal(nuovoSis.nota,"Sistema (7)");
  assert.equal(nuovoSis.ticketId,"DF07EA0A1110CF360908");
  assert.ok(!app.textContent.includes("Ticket letto:"),"dopo il + il riquadro del ticket sparisce");

  // Tasto Bonus (v4.44): su un codice aperto conta quando si chiude Vinta;
  // su uno gia' vinto ricalcola il profitto. La quota resta quella vera.
  // (Qui restano i codici registrati da screenshot: l'"Invia ora" piu' sopra
  // ha riallineato il resto al cloud finto, che e' vuoto.)
  clickNav(app,"Codici");
  const riga576=()=>findElement(app,x=>x.tagName==="LI"&&x.className==="codici-voce"&&x.textContent.includes("576335"));
  const bonusSu=(valore)=>{
    findElement(riga576(),x=>x.tagName==="BUTTON"&&/^Bonus/.test(x.textContent)).listeners.click();
    const inB=findElement(riga576(),x=>x.tagName==="INPUT"&&x.attributes.placeholder==="Bonus €");
    assert.ok(inB,"campo bonus nella riga");
    inB.value=valore;
    findElement(riga576(),x=>x.tagName==="BUTTON"&&x.textContent==="OK").listeners.click();
  };
  const g576=()=>JSON.parse(storage["registro-tipster-v1"]).giocate.find(g=>g.codiceSchedina==="576335");
  bonusSu("1");
  assert.equal(g576().bonus,1);
  assert.equal(g576().esito,"aperta");
  assert.ok(riga576().textContent.includes("€2,20 · 7 partite · bonus €1,00"),"il bonus si vede nella riga: "+riga576().textContent);
  assert.ok(findElement(riga576(),x=>x.tagName==="BUTTON"&&x.textContent==="Bonus ✓"),"il tasto mostra che il bonus c'e'");
  findElement(riga576(),x=>x.tagName==="BUTTON"&&x.textContent==="Vinta").listeners.click();
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(g576().esito,"vinta");
  assert.equal(g576().quota,10.31,"la quota resta quella vera");
  assert.equal(Math.round(g576().profitto*100)/100,21.48,"2,20 x 10,31 - 2,20 + 1 di bonus");
  bonusSu("2,50");
  assert.equal(Math.round(g576().profitto*100)/100,22.98,"bonus cambiato dopo la vincita: profitto ricalcolato");
  // Il bonus va al cloud; le giocate senza bonus non mandano la colonna.
  clickNav(app,"Dati");
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Invia ora").listeners.click();
  await new Promise(resolve=>setTimeout(resolve,5));
  const righe=calls.filter(x=>x.azione==="upsert"&&x.table==="picks").pop().rows;
  assert.equal(righe.find(r=>r.codice_schedina==="576335").bonus,2.5,"il bonus va al cloud");
  const tutteInviate=calls.filter(x=>x.azione==="upsert"&&x.table==="picks").flatMap(x=>x.rows);
  assert.ok(tutteInviate.some(r=>!r.bonus),"ci sono giocate inviate senza bonus");
  assert.ok(tutteInviate.filter(r=>r.codice_schedina!=="576335").every(r=>!("bonus" in r)),
    "senza bonus niente colonna: l'app funziona anche prima della migrazione");

  console.log("codici: ok");
})().catch(e=>{console.error(e);process.exitCode=1;});

function findElement(root,predicate){
  if(predicate(root))return root;
  for(const child of root.children||[]){
    const found=findElement(child,predicate);
    if(found)return found;
  }
  return null;
}

function clickNav(app,label){
  if(label==="Codici"){
    clickNav(app,"Cassa");
    const barra=findElement(app,x=>x.className==="bc-tabs487");
    return findElement(barra,x=>x.tagName==="BUTTON"&&x.textContent===label).listeners.click();
  }
  const button=app.children[1].children.find(x=>x.textContent===label)
    ||findElement(app.children[0],x=>x.tagName==="BUTTON"&&x.textContent===label);
  assert.ok(button,"Pulsante di navigazione non trovato: "+label);
  button.listeners.click();
}
