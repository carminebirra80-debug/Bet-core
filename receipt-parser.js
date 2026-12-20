(function(root, factory){
  var api = factory();
  if(typeof module === "object" && module.exports) module.exports = api;
  else root.BetCoreReceiptParser = api;
})(typeof self !== "undefined" ? self : this, function(){
  "use strict";

  function compatta(v){
    return String(v || "")
      .replace(/[\u2012\u2013\u2014\u2212]/g, "-")
      .replace(/[\u00A0\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function righePulite(testo){
    return String(testo || "")
      .replace(/\r/g, "\n")
      .split(/\n+/)
      .map(compatta)
      .filter(Boolean);
  }

  function numeroItaliano(v){
    var s = String(v || "").replace(/\s/g, "");
    if(!/^\d+\.\d{2}$/.test(s)) s=s.replace(/\./g, "").replace(",", ".");
    var n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function numeroQuota(v){
    var s = String(v || "").replace(/\s/g, "").replace(",", ".");
    var n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function dataIso(giorno, mese, anno){
    return String(anno).padStart(4, "0") + "-" + String(mese).padStart(2, "0") + "-" + String(giorno).padStart(2, "0");
  }

  function dataOraLocale(match){
    if(!match) return "";
    return dataIso(match[1], match[2], match[3]) + "T" + String(match[4]).padStart(2, "0") + ":" + String(match[5]).padStart(2, "0");
  }

  function normalizzaAdm(v){
    return String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "")
      .replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/Z/g, "2").replace(/G/g, "6");
  }

  function normalizzaEvento(v){
    return compatta(v)
      .replace(/\s+v(?:s|\.)?\s+/i, " vs ")
      .replace(/\s*\(\s*\d+\s*:\s*\d+\s*\).*$/i, "")
      .replace(/\s*[~\-]+\s*$/g, "")
      .replace(/^[-|:;,.\s]+|[-|:;,.\s]+$/g, "");
  }

  function sembraEvento(linea){
    var s = compatta(linea);
    if(s.length < 7 || s.length > 100) return false;
    if(/\b(?:quota|importo|vincita|giocata|adm)\b/i.test(s)) return false;
    return /\s+v(?:s|\.)?\s+/i.test(s);
  }

  function sembraRigaProgramma(linea){
    return /^(?:.{1,4} )?\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}[:.]\d{2}\b/.test(compatta(linea));
  }

  function rumoreInterfaccia(linea){
    var s = compatta(linea).toUpperCase();
    return /^(?:CARICA|STAMPA|CONDIVIDI|CASH\s*OUT|CERCA|SPORT|LIVE|SCHEDINA|GIOCHI|ACCOUNT|GIOCATA)$/.test(s) ||
      /^(?:ACQUISTATO PRESSO|SERVIZIO CONTI GIOCO)/.test(s) ||
      /^(?:QUOTA TOTALE|IMPORTO PAGATO|VINCITA POTENZIALE)/.test(s);
  }

  function normalizzaParoleMercato(v){
    var s = compatta(v).toUpperCase();
    s = s
      .replace(/MULTI\s*GOAL/g, "MULTIGOAL")
      .replace(/\bMULTIG(?:L|OL)?\b/g, "MULTIGOAL")
      .replace(/\bDC\s+OUT\b/g, "X2")
      .replace(/\bMG\s*(\d+\s*-\s*\d+)\b/g, "MULTIGOAL $1")
      .replace(/NO\s+GOL\b/g, "NO GOAL")
      .replace(/\bSORE\b/g, "OSPITE")
      .replace(/\b(?:SEITE|SE1TE|5EITE)\b/g, "OSPITE")
      .replace(/\bOSPI(?:R|T|I|L|1)[A-Z0-9]*\b/g, "OSPITE")
      .replace(/\bOSP\s*ITE\b/g, "OSPITE")
      .replace(/\bCAS[A4]\b/g, "CASA")
      .replace(/^\W+/, "")
      .replace(/[\"'`\u2018\u2019\u201C\u201D]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return s;
  }

  function pulisciMercato(righe, quota){
    var parti = [];
    (righe || []).forEach(function(riga){
      var s = normalizzaParoleMercato(riga);
      if(!s || rumoreInterfaccia(s) || sembraRigaProgramma(s) || sembraEvento(s)) return;
      s = s
        .replace(/\bS[I1]\s*[\[\](){|Il!]?\s*\d+[.,]\d{1,3}\s*$/i, "")
        .replace(/\bS[I1]\s*[\[\](){|Il!]?\s*\d{2,4}\s*$/i, "")
        .replace(/[\[\](){|Il!]\s*\d+[.,]\d{1,3}\s*$/i, "")
        .replace(/[\[\](){|Il!]\s*\d{2,4}\s*$/i, "")
        .replace(/\s+\d+[.,]\d{1,3}\s*$/i, "")
        .replace(/^S[I1]\s*[|Il!]\s*/i, "")
        .replace(/^[-+|:;,.\s]+|[-+|:;,.\s]+$/g, "")
        .trim();
      if(s && !/^(?:SI|NO)$/.test(s)) parti.push(s);
    });
    var mercato = compatta(parti.join(" ")).toUpperCase();
    if(quota){
      var q = String(quota.toFixed(2)).replace(".", "[.,]");
      mercato = mercato.replace(new RegExp("(?:SI\\s*)?[|Il!]?\\s*" + q + "\\s*$", "i"), "").trim();
    }
    var combo = mercato.match(/\b(1X|X2|12)\s*\+\s*MULTIGOAL\s+(\d+)\s*-\s*(\d+)/i);
    if(combo) mercato = combo[1].toUpperCase() + " + MULTIGOAL " + combo[2] + "-" + combo[3];
    return mercato;
  }

  function tipoMercato(mercato){
    var s = String(mercato || "").toUpperCase();
    var componenti = [];
    var reMultigol = /MULTIGOAL\s+(\d+)\s*-\s*(\d+)\s+(CASA|OSPITE)/g;
    var m;
    while((m = reMultigol.exec(s))){
      componenti.push({tipo:"MULTIGOAL_SQUADRA", squadra:m[3], min:Number(m[1]), max:Number(m[2])});
    }
    if(componenti.length) return {tipo:componenti.length > 1 ? "COMBO" : "MULTIGOAL_SQUADRA", componenti:componenti};
    var dc=s.match(/(?:^|\W)(1X|X2|12)(?:\W|$)/);
    var mg=s.match(/MULTIGOAL\s+(\d+)\s*-\s*(\d+)/);
    if(dc&&mg) return {tipo:"COMBO",componenti:[
      {tipo:"DOPPIA_CHANCE",selezione:dc[1]},
      {tipo:"MULTIGOAL",min:Number(mg[1]),max:Number(mg[2])}
    ]};
    if(mg) return {tipo:"MULTIGOAL",componenti:[{tipo:"MULTIGOAL",min:Number(mg[1]),max:Number(mg[2])}]};
    if(/\bNO GOAL\b/.test(s)) return {tipo:"NO_GOAL", componenti:[]};
    if(/\bGOAL\b/.test(s)) return {tipo:"GOAL", componenti:[]};
    if(/\bOVER\b/.test(s)) return {tipo:"OVER", componenti:[]};
    if(/\bUNDER\b/.test(s)) return {tipo:"UNDER", componenti:[]};
    if(/HANDICAP/.test(s)) return {tipo:"HANDICAP", componenti:[]};
    if(/^(?:1|X|2|1X|X2|12)(?:\b|\s|\+)/.test(s)) return {tipo:"ESITO", componenti:[]};
    return {tipo:"ALTRO", componenti:[]};
  }

  // Sul telefono linea e segno sono separati. "U/O 2.5" può diventare
  // "vo25" in OCR. Una linea da sola non identifica il segno né la quota.
  function selezioneSportium(righe,totale){
    var testo=compatta(righe.join(" ")).toUpperCase().replace(/^[^A-Z0-9]+/,"");
    // Sportium mobile mostra prima il nome del mercato, poi la scelta nel badge.
    // Una semplice etichetta GOAL/NO GOAL non equivale a NO GOAL.
    var famiglia=testo.match(/^(GOAL\s*\/\s*NO\s*GOAL|ESITO\s+FINALE\s+1X2)\b(.*)$/);
    if(famiglia && !/[+&]/.test(famiglia[2])){
      var scelta=famiglia[2].match(/^[\s|!(\[]*(NO\s*GOAL|GOAL|1|X|2)(?:[\s|!I\[\]()]+(\d{1,3}[.,]\d{2,3}))?[\s|!)\].]*$/);
      if(!scelta || /^G/.test(famiglia[1])!==/GOAL$/.test(scelta[1])) return {mercato:"",quota:null};
      var valore=numeroQuota(scelta[2]);
      return {mercato:scelta[1].replace(/^NO\s*GOAL$/,"NO GOAL"),quota:valore>1?valore:null};
    }
    // Il separatore verticale può comparire anche fra linea e segno.
    // Accetta gli artefatti OCR intorno alla quota solo dopo OVER/UNDER.
    var gol=testo.match(/^(?:[UV][\/\\]?[O0]|WO)\s*(\d{1,2})\s*[.,]?\s*([05])[\s|!()[\]IL]*(OVER|UNDER)[\s|!()[\]IL]*(\d{1,3}[.,]\d{2,3})?[\s|!()[\].,]*$/);
    if(gol){
      var quotaGol=numeroQuota(gol[4]);
      return {mercato:(gol[3]==="OVER"?"Over ":"Under ")+Number(gol[1])+"."+gol[2],quota:quotaGol>1?quotaGol:null};
    }
    var prezzo=testo.match(/(?:[|!\[\]]\s*|\s+)(\d{1,3}[.,]\d{2,3})[.,\s|]*$/);
    var q=prezzo?numeroQuota(prezzo[1]):null;
    var base=prezzo?testo.slice(0,prezzo.index).trim():testo;
    var mercato=pulisciMercato(righe,totale);
    if(/^(?:[UV][\/\\]?[O0]|WO)\s*\d/.test(testo) && !/\b(?:OVER|UNDER)\b/.test(testo)) mercato="";
    return {mercato:mercato,quota:q>1 && (/[|!\[\]]/.test(prezzo[0]) || /\d[.,]\d\s+(OVER|UNDER)\b/.test(base)) ? q : null};
  }

  function parseSportium(testo){
    var raw = String(testo || "");
    var righe = righePulite(raw);
    var unito = righe.join("\n");
    var avvisi = [];

    var adm = unito.match(/\bADM\s*[:;]?\s*([A-Z0-9]{12,30})\b/i);
    var giocata = unito.match(/GIOCATA\s+DEL\s*[:;]?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})[:.](\d{2})/i);
    var quotaMatch = unito.match(/QUOTA\s+TOTALE\s*[:;]?\s*([0-9]+[.,][0-9]{1,3})/i);
    var stakeMatch = unito.match(/IMPORTO\s+PAGATO\s*[:;]?\s*([0-9.]+(?:,[0-9]{1,2})?)/i);
    var vincitaMatch = unito.match(/VINCITA\s+POTENZIALE\s*[:;]?\s*([0-9.]+(?:,[0-9]{1,2})?)/i);
    var quota = quotaMatch ? numeroQuota(quotaMatch[1]) : null;
    var stake = stakeMatch ? numeroItaliano(stakeMatch[1]) : null;

    var eventi = [];
    var corrente = null;
    var stop = false;
    righe.forEach(function(linea){
      if(/^QUOTA\s+TOTALE/i.test(linea)) stop = true;
      if(stop) return;
      if(sembraEvento(linea)){
        if(corrente) eventi.push(corrente);
        corrente = {evento:normalizzaEvento(linea), righeMercato:[]};
        return;
      }
      if(!corrente || sembraRigaProgramma(linea) || rumoreInterfaccia(linea)) return;
      corrente.righeMercato.push(linea);
    });
    if(corrente) eventi.push(corrente);

    eventi = eventi.map(function(x){
      var sel = selezioneSportium(x.righeMercato, quota);
      var mercato = sel.mercato;
      var struttura = tipoMercato(mercato);
      return {evento:x.evento, mercato:mercato, struttura:struttura, quota:sel.quota};
    }).filter(function(x){ return x.evento; });

    if(!adm) avvisi.push("Codice ADM non riconosciuto");
    if(!giocata) avvisi.push("Data e ora della giocata non riconosciute");
    if(!quota || quota <= 1) avvisi.push("Quota non riconosciuta");
    if(!stake || stake <= 0) avvisi.push("Importo non riconosciuto");
    if(!eventi.length) avvisi.push("Evento non riconosciuto");
    eventi.forEach(function(x, i){ if(!x.mercato) avvisi.push("Mercato non riconosciuto per l'evento " + (i + 1)); });

    var data = giocata ? dataIso(giocata[1], giocata[2], giocata[3]) : "";
    return {
      bookmaker:"Sportium",
      ticketId:adm ? normalizzaAdm(adm[1]) : "",
      data:data,
      orarioIngresso:dataOraLocale(giocata),
      quota:quota,
      stake:stake,
      vincitaPotenziale:vincitaMatch ? numeroItaliano(vincitaMatch[1]) : null,
      tipoSchedina:eventi.length > 1 ? "MULTIPLA" : "SINGOLA",
      eventi:eventi,
      avvisi:avvisi,
      testoOcr:raw
    };
  }

  // Sportbet stampa sempre gli importi e le quote con due decimali: se l'OCR
  // perde il separatore ("100 €" per 1,00 €, "135" per 1.35) le ultime due
  // cifre sono i decimali.
  function numeroSportbet(v){
    var s = String(v || "").replace(/\s/g, "");
    if(/^\d{3,}$/.test(s)) return Number(s) / 100;
    if(/[.,]\d{2}$/.test(s)) return numeroItaliano(s.replace(/\.(?=\d{2}$)/, ","));
    return null;
  }

  function lineaIntestazioneSportbet(linea){
    return /\|/.test(linea) && !/\bRef\b/i.test(linea) && /\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}[:.]\d{2}/.test(linea);
  }

  function eventoSportbet(linea){
    // Dopo il punteggio ("Venezia - Napoli 1 - 0") lo screenshot del ticket
    // da computer puo' avere pezzi della pagina dietro ("1-0 che", "1-2 oo€"):
    // si taglia dal punteggio in poi, e i segni sporchi in testa.
    var s = compatta(linea).replace(/\s+\d+\s*[-:]\s*\d+(?:\s.*)?$/, "").replace(/^[^A-Za-z0-9\u00C0-\u017F]+/, "");
    var parti = s.split(/\s*-\s+|\s+-\s*/);
    if(parti.length !== 2 || !parti[0] || !parti[1]) return "";
    return normalizzaEvento(parti[0] + " vs " + parti[1]);
  }

  // Errori tipici dell'OCR sul segno arancione del ticket Sportbet (ticket
  // da computer del 17/10/2026): "6G"/"66" per GG, "OVV" per OV. Un segno che
  // resta incomprensibile restituisce null: meglio una gamba "non seguita"
  // che un mercato letto a meta' (con "1+6G" letto come "1" il Live avrebbe
  // potuto dare vinta una gamba persa).
  function tokenSegno(t){
    var x = String(t || "").toUpperCase().replace(/\s/g, "");
    if(/^[1IL|]$/.test(x)) return "1";
    if(/^(?:X|2|1X|X2|12)$/.test(x)) return x;
    if(/^(?:IX|LX)$/.test(x)) return "1X";
    if(/^(?:GG|G6|6G|66|GC|CG|C6|6C)$/.test(x)) return "GG";
    if(/^(?:NG|N6|NC)$/.test(x)) return "NG";
    if(/^(?:O|0)+V+$/.test(x) || /^[O0]VER$/.test(x)) return "OV";
    if(/^U+N+$/.test(x) || x === "UNDER") return "UN";
    if(x === "GOAL") return "GG";
    if(x === "NOGOAL") return "NG";
    return null;
  }
  // Intestazioni combinate del ticket: "1X2 + GG/NG" col segno "2 + GG",
  // "U/O 2.5 + GG/NG" col segno "GG + OV" (l'ordine del segno puo' cambiare).
  // Restituisce undefined se l'intestazione non e' una combinazione nota,
  // null se lo e' ma il segno non si legge con sicurezza.
  function mercatoCombinato(n, s){
    var parti = n.split(/\s*\+\s*/), soglia = null, ammessi = {};
    for(var i = 0; i < parti.length; i++){
      var p = parti[i].replace(/\s/g, "").replace(/^[|IL]+(?=1X2)/, "");
      var uo = p.match(/^(?:U\/[O0]|UNDER\/OVER)(\d+[.,]\d)$/);
      if(/^[1IL|]?X2$/.test(p) || p === "ESITOFINALE") ammessi.segno = true;
      else if(/^GG\/NG$|^GOAL\/NOGOAL$/.test(p)) ammessi.gol = true;
      else if(uo){ ammessi.uo = true; soglia = uo[1].replace(",", "."); }
      else return undefined;
    }
    var pezzi = s.split(/\s*\+\s*/).filter(Boolean);
    if(pezzi.length !== parti.length) return null;
    var out = [];
    for(var j = 0; j < pezzi.length; j++){
      var t = tokenSegno(pezzi[j]);
      if(!t) return null;
      if(/^(?:1|X|2|1X|X2|12)$/.test(t) && ammessi.segno) out.unshift(t);
      else if((t === "GG" || t === "NG") && ammessi.gol) out.push(t);
      else if((t === "OV" || t === "UN") && ammessi.uo) out.push((t === "OV" ? "OVER " : "UNDER ") + soglia);
      else return null;
    }
    return out.join(" + ");
  }

  function mercatoSportbet(nome, segno){
    var n = compatta(nome).toUpperCase().replace(/^[|IL1]\s+(?=1X2|U\/|GG)/, "");
    var s = compatta(segno).toUpperCase().replace(/[^0-9A-Z+.,\/ ]/g, "");
    if(/^[1IL|]?X2$/.test(n.replace(/\s/g, "")) || n === "1X2" || n === "ESITO FINALE") return tokenSegno(s) || s;
    if(/\+/.test(n)){
      var comb = mercatoCombinato(n, s);
      if(comb !== undefined) return comb || "";
    }
    // Intestazioni semplici del ticket da telefono (18/10/2026): "U/O 2,5"
    // col segno "OVER", "GG/NG" col segno "GG", doppia chance col segno "1X".
    var nn = n.replace(/\s/g, ""), t = tokenSegno(s);
    // Anche le letture storpiate dall'OCR: "V/O 2,5", "UFO 25", "U/O25".
    var uoSemplice = nn.match(/^(?:[UV][\/F]?[O0][O0]?|UNDER\/OVER)(\d)[.,]?(\d)$/);
    if(uoSemplice) return t === "OV" || t === "UN" ? (t === "OV" ? "OVER " : "UNDER ") + uoSemplice[1] + "." + uoSemplice[2] : "";
    if(/^(?:GG\/NG|GOAL\/NOGOAL)$/.test(nn)) return t === "GG" || t === "NG" ? t : "";
    if(/^(?:DOPPIACHANCE|DC)$/.test(nn)) return /^(?:1X|X2|12)$/.test(t || "") ? t : "";
    // "Under/Over 3.5" col segno "UN"/"OV", anche combinato: "1X + Under/Over
    // 3.5" con segno "1X + UN" diventa "1X + UNDER 3.5" (schedina del 07/10/2026).
    var uo = n.match(/UNDER\s*\/\s*OVER\s*(\d+[.,]\d)/);
    if(uo){
      var soglia = uo[1].replace(",", ".");
      return s.split(/\s*\+\s*/).map(function(p){
        return /^UN/.test(p) ? "UNDER " + soglia : /^OV/.test(p) ? "OVER " + soglia : p;
      }).join(" + ");
    }
    // Un'intestazione rimasta nel mercato ("I 1X2 + GG/NG") vuol dire che il
    // segno non e' stato letto: niente mercato, la gamba resta da completare.
    var fuori = compatta(n + " " + s);
    if(/1X2|GG\/NG|[UV]\s*[\/F]\s*[O0]\s*\d/.test(fuori)) return "";
    return fuori;
  }

  // La lista "Mie scommesse" di Sportbet puo' contenere piu' schedine una
  // sotto l'altra: ognuna finisce con la riga "Ref. <codice> | <data ora>".
  // Si legge la prima che ha gli eventi visibili (dettagli aperti).
  function bloccoSportbet(righe){
    var blocchi = [], corrente = [];
    righe.forEach(function(linea){
      corrente.push(linea);
      if(/\bRef\b\.?\s*[A-Z0-9]{10,}/i.test(linea)){ blocchi.push(corrente); corrente = []; }
    });
    var conEventi = blocchi.filter(function(b){ return b.some(lineaIntestazioneSportbet); });
    return {blocco: conEventi[0] || blocchi[0] || righe, totale: blocchi.length};
  }

  function parseSportbet(testo){
    var raw = String(testo || "");
    var sel = bloccoSportbet(righePulite(raw));
    var righe = sel.blocco;
    var avvisi = [];

    var eventi = [];
    for(var i = 0; i < righe.length; i++){
      if(!lineaIntestazioneSportbet(righe[i])) continue;
      var evento = eventoSportbet(righe[i + 1] || "");
      var gamba = {evento:evento, mercato:"", quota:null};
      for(var j = i + 2; j < righe.length && !lineaIntestazioneSportbet(righe[j]); j++){
        if(/^(?:HT|FT|CARDS|CORNERS)\b/i.test(righe[j])) continue;
        // Il segno puo' essere combinato, es. "1X + UN".
        var m = righe[j].match(/^(.*?\S)\s+(\S{1,6}(?:\s*\+\s*\S{1,6})?)\s+(\d+[.,]\d{2}|\d{3,4})\b/);
        if(m){
          gamba.mercato = mercatoSportbet(m[1], m[2]); gamba.quota = numeroSportbet(m[3]);
          if(!gamba.mercato) gamba.grezzo = compatta(m[1] + " " + m[2]);
          break;
        }
        if(/^IMPORTO\b/i.test(righe[j])) break;
      }
      eventi.push(gamba);
    }

    // Sistema (ticket "Sistema (7)"): la quota totale non esiste ("Non
    // disponibile") e una gamba persa non vuol dire schedina persa.
    var sistemaRiga = righe.join("\n").match(/\bSISTEMA\s*\((\d+)\)/i);
    var sistema = sistemaRiga ? Number(sistemaRiga[1]) : 0;

    var stake = null, bonus = null, quota = null, importoFinale = null, esitoBook = "";
    // Con selezioni ancora aperte Sportbet aggiunge a sinistra la colonna
    // "Selezioni aperte 2/2": l'etichetta non e' piu' a inizio riga e i valori
    // finiscono su piu' righe ("aperte totale Vincita potenziale 25,00 €",
    // poi "10,00 € 0,07 €", poi "2/2 2.49"). Si leggono fino a 3 righe,
    // fermandosi al riquadro del cashout o al Ref. (schedina del 07/10/2026).
    var iImporto = righe.findIndex(function(l){ return /\bIMPORTO\b/i.test(l) && !/IMPORTO\s+PAGATO/i.test(l); });
    if(iImporto >= 0 && righe[iImporto + 1]){
      var etichette = righe[iImporto];
      var parti = [];
      for(var k = iImporto + 1; k < righe.length && parti.length < 3; k++){
        if(/QUESTO TICKET|RISCOSS|CASHOUT|\bREF\b|^(?:SINGOLA|MULTIPLA|SISTEMA)\b/i.test(righe[k])) break;
        parti.push(righe[k]);
      }
      var valori = parti.join(" ");
      // "Vincita" a volte esce storpiata ("\/jncita"): basta "potenziale".
      var esitoMatch = valori.match(/\b(VIN\w*\s+POTENZIALE|\w+\s+POTENZIALE|VIN\w*|PERDENT\w*|RIMBORS\w*)\s*([0-9.,]+)\s*€/i);
      if(esitoMatch){
        var tipo = esitoMatch[1].toUpperCase();
        esitoBook = /POTENZIALE/.test(tipo) ? "aperta" : /^VIN/.test(tipo) ? "vinta" : /^PERD/.test(tipo) ? "persa" : "rimborsata";
        importoFinale = numeroSportbet(esitoMatch[2]);
        valori = valori.replace(esitoMatch[0], " ");
      }
      var euro = [], reEuro = /([0-9][0-9.,]*)\s*€/g, e;
      while((e = reEuro.exec(valori))) euro.push(numeroSportbet(e[1]));
      stake = euro[0] != null ? euro[0] : null;
      if(/BONUS/i.test(etichette) && euro.length > 1) bonus = euro[1];
      var resto = valori.replace(/[0-9][0-9.,]*\s*€/g, " ").match(/\b(\d+[.,]\d{2}|\d{3,4})\b/);
      if(resto) quota = numeroSportbet(resto[1]);
    }

    // Controllo incrociato: la quota totale e' il prodotto delle gambe.
    var prodotto = eventi.length && eventi.every(function(x){ return x.quota > 1; })
      ? eventi.reduce(function(p, x){ return p * x.quota; }, 1) : null;
    if(sistema){
      quota = null;
      avvisi.push("Sistema su " + sistema + " partite: la quota totale non esiste, inseriscila tu (vincita massima / puntata)");
    }else if(prodotto && (!quota || Math.abs(quota - prodotto) / prodotto > .03)){
      if(quota) avvisi.push("Quota totale letta (" + quota.toFixed(2) + ") diversa dal prodotto delle gambe: uso " + prodotto.toFixed(2));
      quota = Math.round(prodotto * 100) / 100;
    }

    var ref = righe.join("\n").match(/\bRef\b\.?\s*([A-Z0-9]{10,})\s*\|?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})[:.](\d{2})/i);

    if(!ref) avvisi.push("Codice Ref. e data della giocata non riconosciuti");
    if(!sistema && (!quota || quota <= 1)) avvisi.push("Quota non riconosciuta");
    if(!stake || stake <= 0) avvisi.push("Importo non riconosciuto");
    if(!eventi.length) avvisi.push("Evento non riconosciuto (apri i Dettagli della schedina prima dello screenshot)");
    eventi.forEach(function(x, n){
      if(!x.evento) avvisi.push("Evento non riconosciuto per la gamba " + (n + 1));
      if(!x.mercato) avvisi.push("Mercato non riconosciuto per l'evento " + (n + 1) + (x.grezzo ? " (letto: " + x.grezzo + "): il Live non la seguira'" : ""));
    });
    if(sel.totale > 1) avvisi.push("Nello screenshot ci sono " + sel.totale + " schedine: letta solo quella con i dettagli aperti");

    return {
      bookmaker:"Sportbet",
      ticketId:ref ? normalizzaAdm(ref[1]) : "",
      data:ref ? dataIso(ref[2], ref[3], ref[4]) : "",
      orarioIngresso:ref ? dataOraLocale([null, ref[2], ref[3], ref[4], ref[5], ref[6]]) : "",
      quota:quota,
      stake:stake,
      bonus:bonus,
      vincitaPotenziale:esitoBook === "persa" ? null : importoFinale,
      esitoBook:esitoBook,
      tipoSchedina:eventi.length > 1 ? "MULTIPLA" : "SINGOLA",
      sistema:sistema,
      eventi:eventi.filter(function(x){ return x.evento; }).map(function(x){
        return {evento:x.evento, mercato:x.mercato, quota:x.quota, struttura:tipoMercato(x.mercato)};
      }),
      avvisi:avvisi,
      testoOcr:raw
    };
  }

  // Importo, bonus e vincita del ticket Sportbet da una lettura "a testo
  // sparso" (Tesseract psm 11), 18/10/2026: nel ticket da telefono il
  // riquadro "Importo / Bonus" letto riga per riga esce illeggibile, a testo
  // sparso no ("Importo totale 2,00 € 1,00 € Vincita potenziale 21,13 €").
  // Si leggono solo gli importi DOPO la parola Importo: prima, nello
  // screenshot da computer, c'e' la pagina dietro.
  function importiSportbet(testo, quota){
    var t = compatta(String(testo || "").replace(/\s+/g, " "));
    var out = {stake:null, bonus:null, vincita:null};
    var i = t.search(/\bIMPORTO\b(?!\s*:)/i);
    if(i < 0) return out;
    var dopo = t.slice(i);
    var fine = dopo.search(/\bRIGIOCA\b|\bREF\b|\bCONDIVIDI\b/i);
    if(fine > 0) dopo = dopo.slice(0, fine);
    var vin = dopo.match(/\bV\w*NCITA\s+(?:POTENZIALE|MASSIMA)?\s*([0-9][0-9.,]*)\s*€/i);
    if(vin){ out.vincita = numeroSportbet(vin[1]); dopo = dopo.replace(vin[0], " "); }
    var euro = [], re = /([0-9][0-9.,]*)\s*€/g, e;
    while((e = re.exec(dopo))) euro.push(numeroSportbet(e[1]));
    euro = euro.filter(function(x){ return x !== null && x > 0; });
    if(euro.length) out.stake = euro[0];
    var etichette = t.slice(Math.max(0, i - 60), i + 40);
    if(/\bBONUS\b/i.test(etichette) && euro.length > 1) out.bonus = euro[1];
    // Controllo: vincita = puntata x quota + bonus. Se il bonus non si legge
    // ma vincita e quota si', il bonus e' la differenza.
    var q = Number(quota);
    if(out.stake && q > 1 && out.vincita){
      var diff = Math.round((out.vincita - out.stake * q) * 100) / 100;
      if(out.bonus === null && diff > 0.05) out.bonus = diff;
      if(out.bonus !== null && Math.abs(diff - out.bonus) > 0.1) out.bonus = diff > 0.05 ? diff : null;
    }
    return out;
  }

  // Riquadro Importo / Bonus / Quota totale / Vincita del ticket Sportbet
  // letto per posizione (21/10/2026). A testo sparso l'ordine delle parole
  // si mescola (il 19/10 il bonus 1,02 era finito come puntata); con le
  // coordinate di ogni parola si prende il numero sotto la sua etichetta.
  // Poi il controllo: vincita = puntata x quota + bonus. Se la quota letta
  // e' monca ("10.2" per 10.28) o non torna, si ricava dagli altri tre.
  function paroleDaTsv(tsv){
    var out = [];
    String(tsv || "").split(/\r?\n/).forEach(function(riga){
      var c = riga.split("\t");
      if(c.length < 12 || c[0] !== "5") return;
      var t = String(c[11] || "").trim();
      if(!t) return;
      var x = Number(c[6]), y = Number(c[7]), w = Number(c[8]), hh = Number(c[9]);
      if(!isFinite(x) || !isFinite(y)) return;
      out.push({t:t, x0:x, y0:y, x1:x + w, y1:y + hh});
    });
    return out;
  }

  function importiDaParole(parole, sistema){
    var out = {stake:null, bonus:null, quota:null, vincita:null, coerente:false, quotaRicavata:false};
    var P = (parole || []).map(function(p){
      return {t:String(p.t || ""), u:String(p.t || "").toUpperCase().replace(/[^A-Z0-9.,/]/g, ""), x0:p.x0, y0:p.y0, x1:p.x1, y1:p.y1};
    });
    var NUM = /^\d{1,5}[.,]\d{1,2}$/;
    function alta(p){ return Math.max(8, p.y1 - p.y0); }
    function etichetta(nome){ return P.filter(function(p){ return p.u === nome; }); }
    function sotto(lab, dal){
      var h = alta(lab), base = dal === undefined ? lab.y1 : dal, migliore = null;
      P.forEach(function(p){
        if(!NUM.test(p.u)) return;
        var cx = (p.x0 + p.x1) / 2;
        if(cx < lab.x0 - h || cx > lab.x1 + 2 * h) return;
        if(p.y0 < base - 0.4 * h || p.y0 > base + 3 * h) return;
        if(!migliore || p.y0 < migliore.y0) migliore = p;
      });
      return migliore;
    }
    function numero(p){
      if(!p) return null;
      var s = p.u.replace(",", ".");
      var n = Number(s);
      return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
    }
    var imp = etichetta("IMPORTO")[0];
    if(!imp) return out;
    var hImp = alta(imp);
    // Le altre etichette del riquadro stanno sulla stessa fascia di Importo.
    function vicina(lista){ return lista.filter(function(p){ return Math.abs(p.y0 - imp.y0) < 4 * hImp; })[0] || null; }
    var bon = vicina(etichetta("BONUS"));
    var quo = null;
    etichetta("QUOTA").forEach(function(q){
      if(quo) return;
      var tot = P.filter(function(p){ return p.u === "TOTALE" && p.y0 > q.y0 && p.y0 - q.y1 < 2 * alta(q) && Math.abs(p.x0 - q.x0) < 2 * alta(q); })[0];
      if(tot && Math.abs(q.y0 - imp.y0) < 4 * hImp) quo = {lab:q, tot:tot};
    });
    var vin = vicina(etichetta("VINCITA"));
    out.stake = numero(sotto(imp));
    if(bon){ var b = sotto(bon); out.bonus = b ? numero(b) : null; }
    var qp = quo ? sotto(quo.tot) : null;
    var q = numero(qp), qDecimali = qp ? (qp.u.split(/[.,]/)[1] || "").length : 0;
    if(vin){
      var hv = alta(vin), v = null;
      P.forEach(function(p){
        if(!NUM.test(p.u) || p.x0 <= vin.x1) return;
        if(p.y1 < vin.y0 - 0.5 * hv || p.y0 > vin.y1 + 0.5 * hv) return;
        if(!v || p.x0 < v.x0) v = p;
      });
      out.vincita = numero(v);
    }
    if(sistema){ out.quota = null; return out; }
    var s = out.stake, bb = out.bonus || 0, vv = out.vincita;
    var torna = function(x){ return s && vv && x > 1 && Math.abs(s * x + bb - vv) <= 0.02 + 0.006 * s; };
    if(q && qDecimali === 2 && torna(q)){ out.quota = q; out.coerente = true; }
    else if(s && vv && vv > s){
      var calc = Math.round((vv - bb) / s * 100) / 100;
      // La quota ricavata deve somigliare a quella letta, se ce n'e' una:
      // "10.2" e 10.28 si', un 3.5 contro 10.28 no (vuol dire letture sbagliate).
      if(!q || String(calc).indexOf(String(q).replace(/0+$/, "").replace(/\.$/, "")) === 0 || Math.abs(calc - q) < 0.1){
        out.quota = calc; out.quotaRicavata = true; out.coerente = true;
      } else out.quota = qDecimali === 2 ? q : null;
    } else out.quota = qDecimali === 2 ? q : null;
    return out;
  }

  function riconosciBookmaker(testo){
    var s = String(testo || "");
    if(/\bADM\s*[:;]/i.test(s) || /GIOCATA\s+DEL/i.test(s)) return "Sportium";
    if(/sportbet/i.test(s) || /\bRef\b\.?\s*[A-Z0-9]{10,}/i.test(s) || /\bSEGNO\b/i.test(s)) return "Sportbet";
    return "Sportium";
  }

  function parseRicevuta(testo){
    return riconosciBookmaker(testo) === "Sportbet" ? parseSportbet(testo) : parseSportium(testo);
  }

  return {
    parseRicevuta:parseRicevuta,
    parseSportbet:parseSportbet,
    importiSportbet:importiSportbet,
    importiDaParole:importiDaParole,
    paroleDaTsv:paroleDaTsv,
    riconosciBookmaker:riconosciBookmaker,
    parseSportium:parseSportium,
    tipoMercato:tipoMercato,
    pulisciMercato:pulisciMercato
  };
});
