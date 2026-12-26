"use strict";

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

const picks=[
  {id:1,data:"2026-08-31",tipster:"io",evento:"Roma - Lecce",mercato:"2 + Over 1.5",nota:"",quota:1.60,quotaChiusura:1.50,probabilitaStimata:.70,probabilitaTimestamp:"2026-08-31T12:00:00Z",quotaCheck:null,confidence:3,debrief:"ok",statoCore:"ufficiale",stake:2,osservata:false,bookmaker:"Sportium",faseIngresso:"PRE",classificazione:"BET PILOT",ticketId:"ABC1",orarioIngresso:"2026-08-31T12:10:00Z",tipoSchedina:"SINGOLA",gambe:[],esito:"vinta",profitto:1.20},
  {id:2,data:"2026-08-31",tipster:"io",evento:"Roma - Lecce",mercato:"2 + Over 1.5",nota:"",quota:1.55,quotaChiusura:1.50,probabilitaStimata:.70,probabilitaTimestamp:"2026-08-31T12:00:00Z",quotaCheck:null,confidence:3,debrief:"ok",statoCore:"ufficiale",stake:1,osservata:false,bookmaker:"Sportium",faseIngresso:"LIVE",classificazione:"BET PILOT",ticketId:"ABC2",orarioIngresso:"2026-08-31T12:11:00Z",tipoSchedina:"SINGOLA",gambe:[],esito:"vinta",profitto:.55},
  {id:3,data:"2026-08-31",tipster:"io",evento:"Barcellona vs Rayo",mercato:"MULTIGOAL 3-5 CASA + MULTIGOAL 0-1 OSPITE",nota:"",quota:2,quotaCheck:null,confidence:3,debrief:"",statoCore:"ufficiale",stake:5,osservata:false,bookmaker:"Sportium",faseIngresso:"PRE",classificazione:"PERSONALE",ticketId:"ABC3",orarioIngresso:"2026-08-31T21:09:00Z",tipoSchedina:"SINGOLA",gambe:[],esito:"aperta",profitto:0},
  {id:4,data:"2026-08-30",tipster:"io",evento:"Storico",mercato:"",nota:"",quota:2,quotaCheck:null,confidence:3,debrief:"",statoCore:"scartata",stake:0,osservata:true,bookmaker:"Sportium",faseIngresso:"PRE",classificazione:"SCARTATA",ticketId:"",orarioIngresso:"",tipoSchedina:"SINGOLA",gambe:[],esito:"persa",profitto:0},
  // Multipla inserita a mano prima che esistesse il campo gambe: nel registro
  // reale ce ne sono 20 su 71, ed erano tutte impossibili da correggere.
  {id:5,data:"2026-08-27",tipster:"io",evento:"",mercato:"MULTIPLA",nota:"Multipla storica senza gambe",quota:5.31,quotaCheck:null,confidence:3,debrief:"",statoCore:"ufficiale",stake:3.50,osservata:false,bookmaker:"Sportium",faseIngresso:"PRE",classificazione:"PERSONALE",ticketId:"",orarioIngresso:"",tipoSchedina:"MULTIPLA",gambe:[],esito:"vinta",profitto:15.08}
];
const storage={
  "registro-tipster-v1":JSON.stringify({giocate:picks,versamenti:[
    {id:1,data:"2026-08-01",importo:10,tipoMovimento:"versamento"},
    {id:2,data:"2026-08-31",importo:3.50,tipoMovimento:"rettifica",nota:"Rettifica contabile"}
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
  from:table=>({
    upsert:async(rows,options)=>{calls.push({azione:"upsert",table,rows,options});salvaNelCloud(table,rows);return {error:null};},
    select:()=>{
      const result={error:null,data:table==="impostazioni"?null:righeCloud(table),count:table==="picks"?picks.length:0};
      const chain={
        eq:()=>chain,
        order:()=>chain,range:async(a,b)=>{const t=Array.isArray(result.data)?result.data:[];return {error:null,data:t.slice(a,b+1),count:t.length};},
        maybeSingle:async()=>result,
        then:(resolve,reject)=>Promise.resolve(result).then(resolve,reject)
      };
      return chain;
    },
    delete:()=>{calls.push({azione:"delete",table});return {eq:()=>({eq:async()=>({error:null})})};},
    update:()=>({eq:()=>({eq:async()=>({error:null})})})
  })
};
const window={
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
  assert.equal(app.children[1].tagName,"NAV");
  // Il Core (Market Lab) e "Versato finora" in alto sono stati tolti il
  // 17/10/2026: non servivano. Il versato resta nella scheda Cassa.
  assert.ok(!app.children[1].children.some(x=>x.textContent==="Core"),"la scheda Core non deve esserci");
  assert.ok(!app.children[0].textContent.includes("Versato finora"),"Versato finora non va piu' in alto");

  clickNav(app,"Live");
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Inserisci manualmente").listeners.click();
  assert.ok(app.textContent.includes("Importa ricevuta Sportium"));
  // La probabilità stimata compare solo per le giocate BET Core: è il campo
  // su cui poggiano Brier, log loss e calibrazione del protocollo.
  assert.ok(!app.textContent.includes("Probabilità stimata"),"fuori da BET Core i campi del protocollo non servono");
  // I campi del vecchio protocollo si aprono dalla modifica di una riga storica.
  clickNav(app,"Registro");
  const storica=findElement(app,x=>x.tagName==="LI"&&x.textContent.includes("Roma - Lecce"));
  findElement(storica,x=>x.tagName==="BUTTON"&&x.textContent==="Modifica").listeners.click();
  const bOrigine=findElement(app,x=>x.tagName==="BUTTON"&&String(x.className).indexOf("scelta")===0&&x.textContent==="BET Core (storico)");
  assert.ok(bOrigine,"bottone dell'origine non trovato");
  assert.equal(bOrigine.attributes["aria-pressed"],"true");
  assert.ok(app.textContent.includes("Probabilità stimata"));
  assert.ok(!app.textContent.includes("Probabilità indipendente congelata"));
  const stima=findElement(app,x=>x.tagName==="INPUT"&&x.attributes.placeholder==="52.0");
  stima.value="";stima.listeners.input.call(stima);
  assert.ok(app.textContent.includes("non sarà misurabile"));

  // Quota equa ed EV si aggiornano mentre si digita: e' il motivo per cui la
  // probabilita' dovrebbe smettere di restare vuota, quindi si verifica che il
  // calcolo arrivi a schermo, non solo che il campo esista.
  const inQuota=findElement(app,x=>x.tagName==="INPUT"&&x.attributes.placeholder==="2.30");
  const inProb=findElement(app,x=>x.tagName==="INPUT"&&x.attributes.placeholder==="52.0");
  assert.ok(inQuota&&inProb,"per BET Core quota e probabilità devono esserci entrambe");

  inProb.value="50"; inProb.listeners.input.call(inProb);
  inQuota.value="2.30"; inQuota.listeners.input.call(inQuota);
  const rigaEV=document.getElementById("ev-live").textContent;
  // p=50% -> quota equa 2.00 ; EV a 2.30 = 0.5 x 2.30 - 1 = +15%
  assert.ok(rigaEV.includes("2.00"),"quota equa attesa 2.00: "+rigaEV);
  assert.ok(rigaEV.includes("+15.0%"),"EV atteso +15.0%: "+rigaEV);

  // Prezzo che non copre la stima: p=30% -> quota equa 3.33 contro 2.30
  inProb.value="30"; inProb.listeners.input.call(inProb);
  const rigaBassa=document.getElementById("ev-live").textContent;
  assert.ok(rigaBassa.includes("non copre la tua stima"),"atteso avviso prezzo insufficiente: "+rigaBassa);
  assert.ok(rigaBassa.includes("-31.0%"),"EV atteso -31.0%: "+rigaBassa);
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Annulla modifica").listeners.click();
  clickNav(app,"Rendimento");
  // Le giocate di prova sono di agosto: fuori dal periodo di default.
  const tuttoStorico=findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Tutto");
  assert.ok(tuttoStorico,"selettore del periodo non trovato");
  tuttoStorico.listeners.click();
  assert.ok(app.textContent.includes("BET Core")&&app.textContent.includes("Libera"),"schede per origine attese");
  assert.ok(app.textContent.includes("Rendimento per mercato"));
  clickNav(app,"Cassa");
  // Cassa riorganizzata (28/10/2026): mese per mese e risultato in due righe.
  assert.ok(app.textContent.includes("Mese per mese"));
  assert.ok(app.textContent.includes("€30,33 in cassa + €0,00 prelevati − €10,00 versati. Comprende +€3,50 di rettifiche e bonus"),
    "La rettifica deve aumentare la cassa senza essere mostrata come versamento");
  assert.ok(app.textContent.includes("rettifica +€3,50"),
    "La rettifica deve essere riconoscibile nei riepiloghi");
  // I due ticket ABC1 e ABC2 hanno la stessa data, lo stesso evento e lo
  // stesso mercato. In Cassa devono restare due giocate reali distinte:
  // raggrupparli come una sola ipotesi e' corretto solo nelle metriche Core.
  assert.ok(app.textContent.includes("3 ticket reali · ROI +259%"),
    "Il riepilogo mensile deve contare i ticket reali, non i gruppi analitici");
  findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Giorni").listeners.click();
  assert.ok(app.textContent.includes("2 vinte · ROI +58%"),
    "Il riepilogo giornaliero deve contare entrambi i ticket dello stesso mercato");

  // I limiti di gioco servivano alla puntata consigliata, tolta dal modulo
  // Nuova: dal 17/10/2026 in Cassa resta solo il tetto ai versamenti.
  const testoCassa=app.textContent;
  // Dal 31/10/2026 il tetto si imposta in Dati; in Cassa resta la barra.
  assert.ok(!testoCassa.includes("Tetto ai versamenti del mese")&&testoCassa.includes("Versato questo mese"),
    "in Cassa la barra del budget, non il campo del tetto");
  clickNav(app,"Dati");
  assert.ok(app.textContent.includes("Tetto ai versamenti del mese"),
    "Il budget mensile deve dichiarare che riguarda i versamenti, non le giocate");
  clickNav(app,"Cassa");
  assert.ok(!testoCassa.includes("Limiti di gioco")&&!findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="% della cassa"),
    "i limiti di gioco non hanno piu' effetto e non vanno mostrati");

  // Registro compatto: esito, Modifica ed Elimina sulla stessa riga, e
  // l'origine non ripetuta accanto alla sigla.
  clickNav(app,"Registro");
  const rigaAperta=findElement(app,x=>x.tagName==="LI"&&x.textContent.includes("Barcellona vs Rayo"));
  const rigaBottoni=findElement(rigaAperta,x=>x.className==="riga-azioni");
  assert.ok(rigaBottoni,"riga delle azioni compatta mancante");
  const testi=rigaBottoni.children.filter(x=>x.tagName==="BUTTON").map(x=>x.textContent).join(",");
  assert.equal(testi,"Vinta,Persa,Rimb.,Modifica,Elimina");
  assert.ok(!findElement(rigaAperta,x=>x.className==="meta tab"&&x.textContent.includes("Libera")),"origine ripetuta nella riga");
  const filtri=findElement(app,x=>x.className==="filters488");
  assert.ok(filtri,"filtri del registro mancanti");

  clickNav(app,"Guida");
  assert.ok(app.textContent.includes("Codici")&&!app.textContent.includes("Market Lab"));
  clickNav(app,"Dati");
  const invia=findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Invia ora");
  assert.ok(invia,"Pulsante Invia ora non trovato");
  invia.listeners.click();
  await new Promise(resolve=>setTimeout(resolve,5));

  const picksUpsert=ultimeInviate(calls,"picks");
  assert.ok(picksUpsert,"Upsert picks non eseguito");
  assert.equal(picksUpsert.options.onConflict,"user_id,legacy_id");
  assert.equal(picksUpsert.rows[0].legacy_id,"ticket:ABC1");
  assert.equal(picksUpsert.rows[0].famiglia_mercato,"COMBO");
  assert.equal(picksUpsert.rows[0].origine,"BET_CORE","una BET PILOT di agosto è del protocollo");
  assert.equal(calls.filter(x=>x.azione==="delete").length,0,"La sync non deve cancellare tabelle");

  // Regressione: una multipla storica senza gambe registrate non si riusciva a
  // modificare. Il controllo "almeno due gambe" usciva prima ancora di leggere
  // la puntata, e l'errore veniva scritto in cima alla pagina — fuori dalla
  // vista di chi aveva appena premuto Salva in fondo a un form lungo. Dal lato
  // dell'utente l'app sembrava semplicemente non salvare, senza dire perche'.
  clickNav(app,"Registro");
  const rigaStorica=findElement(app,x=>x.tagName==="LI"&&x.textContent.includes("Multipla storica senza gambe"));
  assert.ok(rigaStorica,"riga della multipla storica non trovata nel registro");
  const bottoneModifica=findElement(rigaStorica,x=>x.tagName==="BUTTON"&&x.textContent==="Modifica");
  assert.ok(bottoneModifica,"pulsante Modifica non trovato sulla multipla storica");
  bottoneModifica.listeners.click();

  // Il campo si cerca per struttura e non con getElementById: nell'app il suo
  // id e' assegnato come proprieta' (inStake.id=...) e non come attributo,
  // quindi il Document finto di questo test non lo indicizza.
  const bloccoStake=findElement(app,x=>x.children.some(c=>c.tagName==="LABEL"&&c.textContent==="Puntata"));
  assert.ok(bloccoStake,"blocco 'Puntata' assente nel form di modifica");
  const campoStake=bloccoStake.children.find(c=>c.tagName==="INPUT");
  assert.ok(campoStake,"campo puntata assente nel form di modifica");
  campoStake.value="3.00"; campoStake.listeners.input.call(campoStake);

  const bottoneSalva=findElement(app,x=>x.tagName==="BUTTON"&&x.textContent==="Salva modifica");
  assert.ok(bottoneSalva,"pulsante Salva modifica non trovato");
  bottoneSalva.listeners.click();

  const modificata=JSON.parse(storage["registro-tipster-v1"]).giocate.find(x=>String(x.id)==="5");
  assert.equal(modificata.stake,3,"la puntata corretta deve essere salvata, non respinta");
  // Su una vinta il profitto va ricalcolato sulla nuova puntata: 3 x 5.31 - 3
  assert.ok(Math.abs(modificata.profitto-12.93)<0.005,
    "profitto atteso 12.93 dopo la correzione, trovato "+modificata.profitto);
  assert.equal(modificata.gambe.length,0,"la multipla storica resta senza gambe, non ne acquisisce di vuote");
  // Il titolo non deve diventare "Multipla · 0 gambe": per le giocate vecchie
  // il nome visibile e' la nota, e la correzione della puntata non deve
  // cancellarlo.
  assert.equal(modificata.evento,"","il titolo della giocata storica non va riscritto");
  assert.equal(modificata.nota,"Multipla storica senza gambe","la nota deve restare intatta");

  // Un versamento successivo non deve esistere retroattivamente nel saldo.
  // Con 10 versati, +40, -30 e altri 10 versati dopo, il massimo documentato
  // e' 50 e il saldo finale 30: il vecchio calcolo inventava un picco di 60.
  const sorgenteAndamento=html.match(/(function andamento\(chiuse\)\{[\s\S]*?\n  \})\n\n  \/\/ Quanto pesa/);
  assert.ok(sorgenteAndamento,"funzione andamento non trovata nel sorgente");
  const provaContesto={
    S:{versamenti:[
      {id:10,data:"2026-08-01",importo:10},
      {id:11,data:"2026-09-01",importo:10}
    ]},
    // andamento lavora sui movimenti della cassa attiva (17/10/2026).
    movimentiCassa:function(){ return provaContesto.S.versamenti; },
    eSpostamento:function(){ return false; },
    risultato:null
  };
  vm.runInNewContext(sorgenteAndamento[1]+`; risultato=andamento([
    {id:20,data:"2026-08-02",profitto:40},
    {id:21,data:"2026-08-03",profitto:-30}
  ]);`,provaContesto);
  const provaAndamento=provaContesto.risultato;
  assert.equal(provaAndamento.picco,50,"il versamento futuro non deve gonfiare il picco passato");
  assert.equal(provaAndamento.drawdown,20,"drawdown atteso 20 dal massimo documentato di 50");
  assert.equal(provaAndamento.pct,40,"percentuale di drawdown attesa 40%");
  assert.equal(provaAndamento.dataPicco,"2026-08-02","data del picco documentato errata");
  assert.ok(html.includes("dal massimo documentato di"),"la UI deve dichiarare il limite del dato storico");

  console.log("app smoke: ok");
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
  // Dalla v4.60 le schede sono nella barra in basso; Dati e Guida nell'intestazione.
  const button=app.children[1].children.find(x=>x.textContent===label)
    ||findElement(app.children[0],x=>x.tagName==="BUTTON"&&x.textContent===label);
  assert.ok(button,"Pulsante di navigazione non trovato: "+label);
  button.listeners.click();
}
