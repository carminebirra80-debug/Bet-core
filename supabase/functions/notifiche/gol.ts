// Notifiche dei gol (v4.59, 07/11/2026). Carmine ha scelto "ogni gol" nelle
// partite delle sue schedine aperte. La funzione riceve le schedine dal Live
// (stessa lettura di ESPN e stessi abbinamenti che vede nell'app) e qui si
// confronta il punteggio con quello visto al giro prima.
// - La prima volta che una partita compare si memorizza senza avvisare: una
//   giocata fatta in live sul 2-1 non deve far suonare i due gol gia' fatti.
// - Se il punteggio scende (gol annullato dal VAR) si avvisa lo stesso.
// - Ogni partita ha la sua etichetta: il gol nuovo sostituisce sul telefono
//   la notifica del gol prima.
// - Silenzio a giocata decisa (v4.60, chiesto da Carmine il 07/11/2026):
//   quando tutte le gambe su una partita sono gia' decise a partita in corso
//   (GG fatto, Over superato, Under o No Goal saltati, Multigol sforato) arriva
//   una notifica "passa" o "saltata" e poi niente piu' gol di quella
//   partita. Se la stessa partita e' anche in un'altra gamba ancora aperta
//   (per esempio un 1X2) le notifiche continuano. Se il VAR annulla il gol
//   che aveva deciso, la partita torna seguita.
// - v4.80: anche se i gol sono in silenzio, un solo finale al passaggio da live a finita.
// - Campanella del Live (v4.69, chiesto da Carmine il 28/11/2026): le partite
//   che Carmine spegne a mano dall'app non mandano piu' gol (vedi togliMuti).

export type Visto = { p: string; t: number; c?: boolean; finita?: boolean };
export type Mappa = Record<string, Visto>;
export type Avviso = { titolo: string; testo: string; tag: string };
// Partite spente a mano: id della partita -> quando e' stata spenta (ms).
export type Muti = Record<string, number>;

const DUE_GIORNI = 2 * 86400000;
const IN_GIOCO = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT", "SUSP", "FT", "AET", "PEN"]);

function rigaMercato(g: any, s: any, finita: boolean): string {
  let nome = String(g.mercato || "Mercato");
  const q = Number(s.quota);
  // Mai attribuire a una gamba la quota totale della multipla.
  const quota = !s.sistema && s.gambe.length === 1 && Number.isFinite(q) && q > 1
    ? " @" + q.toLocaleString("it-IT", {minimumFractionDigits:2, maximumFractionDigits:4}) : "";
  let stato = "Da verificare";
  const pg = gol(g.punteggio);
  const dnb = /^(?:([12])\s*(?:DNB|DRAW NO BET)|(?:DNB|DRAW NO BET)\s*([12]))$/i.exec(nome.trim());
  if (pg && dnb && ["1H","HT","2H","LIVE","FT"].includes(g.stato_partita)) {
    const casa = (dnb[1] || dnb[2]) === "1";
    nome = (casa ? g.abbinata.casa : g.abbinata.ospite) + " DNB";
    const diff = (pg[0] - pg[1]) * (casa ? 1 : -1);
    stato = diff === 0 ? (finita ? "🟡 Rimborso previsto" : "🟡 Rimborso provvisorio")
      : diff > 0 ? (finita ? "✅ Pronostico corretto" : "🟢 Attualmente vincente")
      : (finita ? "❌ Pronostico errato" : "🔴 Attualmente perdente");
  } else if (finita) {
    if (g.stato === "vinta") stato = "✅ Pronostico corretto";
    if (g.stato === "persa") stato = "❌ Pronostico errato";
  } else if (pg) {
    const esito = decisa(g, pg[0], pg[1]);
    if (esito) stato = esito === "vinta" ? "✅ Passa" : "❌ Saltata";
    else if (g.stato === "passa") stato = "🟢 Attualmente vincente";
    else if (g.stato === "non_passa") stato = "🔴 Attualmente perdente";
  }
  return nome + quota + " · " + stato;
}

function gol(p: string): [number, number] | null {
  const m = /^(\d+)-(\d+)$/.exec(String(p || ""));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// Una condizione del mercato come la scrive il Live (descrivi): "1X", "Over
// 2.5", "Under 3.5", "Goal", "No Goal", "Multigol 2-4", "Over 0.5 casa",
// "Multigol 1-3 ospite". Dice se e' gia' decisa col punteggio h-a a partita in
// corso (i gol non tornano indietro): "vinta", "persa" o null (ancora aperta).
function condizione(t: string, h: number, a: number): "vinta" | "persa" | null {
  const s = t.trim();
  let m = /^(Over|Under) (\d+(?:\.\d+)?)(?: (casa|ospite))?$/.exec(s);
  if (m) {
    const g = m[3] === "casa" ? h : m[3] === "ospite" ? a : h + a;
    const oltre = g > Number(m[2]);
    if (m[1] === "Over") return oltre ? "vinta" : null;
    return oltre ? "persa" : null;
  }
  m = /^Multigol (\d+)-(\d+)(?: (casa|ospite))?$/.exec(s);
  if (m) {
    const g = m[3] === "casa" ? h : m[3] === "ospite" ? a : h + a;
    return g > Number(m[2]) ? "persa" : null;
  }
  if (s === "Goal") return h > 0 && a > 0 ? "vinta" : null;
  if (s === "No Goal") return h > 0 && a > 0 ? "persa" : null;
  return null; // 1X2, doppia chance e tutto il resto: si decide solo alla fine
}

// Una gamba: gia' decisa? Le gambe finite le decide il Live (vinta/persa);
// quelle che il Live non sa leggere restano sempre aperte (si avvisa).
export function decisa(g: { mercato?: string; stato?: string }, h: number, a: number): "vinta" | "persa" | null {
  if (g.stato === "vinta" || g.stato === "persa") return g.stato;
  if (g.stato !== "passa" && g.stato !== "non_passa") return null;
  const esiti = String(g.mercato || "").split(" + ").map((c) => condizione(c, h, a));
  if (!esiti.length) return null;
  if (esiti.includes("persa")) return "persa";
  return esiti.every((e) => e === "vinta") ? "vinta" : null;
}

export function novita(prima: Mappa, schedine: any[], ora = Date.now()): { mappa: Mappa; avvisi: Avviso[] } {
  // Partite in corso o finite, con le gambe che le riguardano.
  const partite = new Map<string, { casa: string; ospite: string; p: string; minuto: any; fase: string; finita: boolean;
    gambe: string[]; decise: ("vinta" | "persa" | null)[] }>();
  for (const s of schedine || []) {
    for (const g of s.gambe || []) {
      const a = g.abbinata;
      if (!a || a.id === undefined || a.id === null || !g.punteggio || !IN_GIOCO.has(String(g.stato_partita))) continue;
      const id = String(a.id);
      const x = partite.get(id) || { casa: a.casa, ospite: a.ospite, p: g.punteggio, minuto: g.minuto, fase: String(g.stato_partita),
        finita: ["FT", "AET", "PEN"].includes(String(g.stato_partita)), gambe: [] as string[],
        decise: [] as ("vinta" | "persa" | null)[] };
      const riga = rigaMercato(g, s, x.finita);
      if (!x.gambe.includes(riga)) x.gambe.push(riga);
      const pg = gol(g.punteggio);
      x.decise.push(pg ? decisa(g, pg[0], pg[1]) : null);
      partite.set(id, x);
    }
  }

  const mappa: Mappa = {};
  for (const [id, v] of Object.entries(prima || {})) if (ora - v.t < DUE_GIORNI) mappa[id] = v;

  const avvisi: Avviso[] = [];
  for (const [id, x] of partite) {
    const vecchio = mappa[id];
    const chiusa = !x.finita && x.decise.length > 0 && x.decise.every((d) => d !== null);
    const pg = gol(x.p);
    if (!pg) continue;
    mappa[id] = { p: x.p, t: ora, finita: x.finita, ...(chiusa ? { c: true } : {}) };
    // Prima osservazione e mappe precedenti alla 4.80: niente finali arretrati.
    if (!vecchio) continue;
    const finale = x.finita && vecchio.finita === false;
    const cambiato = vecchio.p !== x.p;
    if (!finale && (!cambiato || (vecchio.c && chiusa))) continue;
    const primaG = gol(vecchio.p);
    if (!primaG) continue;
    const dc = pg[0] - primaG[0], dt = pg[1] - primaG[1];
    const minuto = x.minuto ? " · " + x.minuto + "′" : "";
    const extra = x.fase === "AET" ? " · d.t.s." : x.fase === "PEN" ? " · rigori" : "";
    let titolo: string;
    if (finale) titolo = "🏁 FINE PARTITA" + extra;
    else if (x.finita || (dc < 0 && dt > 0) || (dt < 0 && dc > 0)) titolo = "🔄 RISULTATO CORRETTO";
    else if (dc < 0 || dt < 0) titolo = "↩️ GOL ANNULLATO O RETTIFICA" + minuto;
    else if (dc + dt === 1) titolo = "⚽ GOL " + (dc ? x.casa : x.ospite).toUpperCase() + "!" + minuto;
    else titolo = "⚽ PUNTEGGIO AGGIORNATO" + minuto;
    const righe = x.gambe.slice(0, 3);
    if (x.gambe.length > 3) righe.push("Altri mercati nel Live");
    const testo = [x.casa + " " + x.p + " " + x.ospite, ...righe].join("\n");
    avvisi.push({ titolo, testo, tag: "gol-" + id });
  }
  return { mappa, avvisi };
}

// Campanella del Live (v4.69): toglie gli avvisi delle partite spente a mano.
// La mappa dei punteggi intanto si aggiorna lo stesso, cosi' riaccendendo la
// campanella non arrivano tutti insieme i gol fatti nel frattempo.
export function togliMuti(avvisi: Avviso[], muti: Muti): Avviso[] {
  return (avvisi || []).filter((a) => !Object.prototype.hasOwnProperty.call(muti || {}, a.tag.replace(/^gol-/, "")));
}

// Spegne o riaccende una partita. Le voci piu' vecchie di due giorni si
// tolgono da sole: una partita non dura tanto.
export function cambiaMuto(muti: Muti, id: string, muto: boolean, ora = Date.now()): Muti {
  const out: Muti = {};
  for (const [k, t] of Object.entries(muti || {})) if (ora - Number(t) < DUE_GIORNI) out[k] = Number(t);
  const chiave = String(id);
  if (muto) out[chiave] = ora;
  else delete out[chiave];
  return out;
}
