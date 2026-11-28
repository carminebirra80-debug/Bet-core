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
//   un'ultima notifica "passa" o "saltata" e poi niente piu' gol di quella
//   partita. Se la stessa partita e' anche in un'altra gamba ancora aperta
//   (per esempio un 1X2) le notifiche continuano. Se il VAR annulla il gol
//   che aveva deciso, la partita torna seguita.
// - Campanella del Live (v4.69, chiesto da Carmine il 28/11/2026): le partite
//   che Carmine spegne a mano dall'app non mandano piu' gol (vedi togliMuti).

export type Visto = { p: string; t: number; c?: boolean };
export type Mappa = Record<string, Visto>;
export type Avviso = { titolo: string; testo: string; tag: string };
// Partite spente a mano: id della partita -> quando e' stata spenta (ms).
export type Muti = Record<string, number>;

const DUE_GIORNI = 2 * 86400000;
const IN_GIOCO = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT", "SUSP", "FT", "AET", "PEN"]);

const STATO: Record<string, string> = {
  passa: "per ora passa",
  non_passa: "per ora non passa",
  vinta: "gia' vinta",
  persa: "persa",
};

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
  const partite = new Map<string, { casa: string; ospite: string; p: string; minuto: any; finita: boolean;
    gambe: string[]; decise: ("vinta" | "persa" | null)[]; mercati: string[] }>();
  for (const s of schedine || []) {
    for (const g of s.gambe || []) {
      const a = g.abbinata;
      if (!a || a.id === undefined || a.id === null || !g.punteggio || !IN_GIOCO.has(String(g.stato_partita))) continue;
      const id = String(a.id);
      const x = partite.get(id) || { casa: a.casa, ospite: a.ospite, p: g.punteggio, minuto: g.minuto,
        finita: ["FT", "AET", "PEN"].includes(String(g.stato_partita)), gambe: [] as string[],
        decise: [] as ("vinta" | "persa" | null)[], mercati: [] as string[] };
      const st = STATO[g.stato];
      const riga = `il tuo ${g.mercato}` + (st ? ` ${st}` : "");
      if (!x.gambe.includes(riga)) x.gambe.push(riga);
      const pg = gol(g.punteggio);
      x.decise.push(pg ? decisa(g, pg[0], pg[1]) : null);
      if (!x.mercati.includes(g.mercato)) x.mercati.push(g.mercato);
      partite.set(id, x);
    }
  }

  const mappa: Mappa = {};
  for (const [id, v] of Object.entries(prima || {})) if (ora - v.t < DUE_GIORNI) mappa[id] = v;

  const avvisi: Avviso[] = [];
  for (const [id, x] of partite) {
    const vecchio = mappa[id];
    const chiusa = !x.finita && x.decise.length > 0 && x.decise.every((d) => d !== null);
    mappa[id] = { p: x.p, t: ora, ...(chiusa ? { c: true } : {}) };
    if (!vecchio || vecchio.p === x.p) continue;
    // Gia' in silenzio e ancora decisa: nessun avviso.
    if (vecchio.c && chiusa) continue;
    const ora_ = gol(x.p), prima_ = gol(vecchio.p);
    if (!ora_ || !prima_) continue;
    const dc = ora_[0] - prima_[0], dosp = ora_[1] - prima_[1];
    let titolo: string;
    if (dc < 0 || dosp < 0) titolo = `Gol annullato · ${x.casa} ${x.p} ${x.ospite}`;
    else if (dc > 0 && dosp === 0) titolo = `GOL ${x.casa} · ${x.casa} ${x.p} ${x.ospite}`;
    else if (dosp > 0 && dc === 0) titolo = `GOL ${x.ospite} · ${x.casa} ${x.p} ${x.ospite}`;
    else titolo = `GOL · ${x.casa} ${x.p} ${x.ospite}`;
    const minuto = x.finita ? "finita" : (x.minuto ? `${x.minuto}'` : "");
    let testo: string;
    if (chiusa) {
      // L'ultima notifica di questa partita: dice com'e' andata la giocata.
      const tutte = x.decise.every((d) => d === "vinta"), nessuna = x.decise.every((d) => d === "persa");
      const esito = tutte ? `✅ ${x.mercati.join(", ")} passa` : nessuna ? `❌ ${x.mercati.join(", ")} saltata`
        : `${x.mercati.join(", ")} decisa`;
      titolo = (tutte ? "✅ " : nessuna ? "❌ " : "") + titolo;
      testo = [minuto, esito, "smetto di seguirla"].filter(Boolean).join(" · ");
    } else {
      testo = [minuto, x.gambe.join(" · ")].filter(Boolean).join(" · ");
    }
    avvisi.push({ titolo, testo, tag: `gol-${id}` });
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
