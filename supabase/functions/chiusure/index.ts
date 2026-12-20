// BET CORE · quote di chiusura (12/12/2026).
// Ogni mattina (cron "quote-chiusura") salva in quote_chiusura, per ogni gamba
// chiusa del registro del Veggente e delle giocate vere (codici esclusi), la
// probabilita' equa della giocata alla chiusura del mercato: quote DraftKings
// del riepilogo ESPN (pickcenter, apertura e chiusura), senza margine.
// 1, X, 2, doppie chance e Over/Under sulla linea di DraftKings sono
// "diretti"; GG/NG, combo e multigol vengono da un Poisson tarato su 1X2 e
// Over/Under di chiusura ("modello"). Prova sul passato del 12/12/2026: 630
// giocate, esiti ESPN uguali al registro in tutti i casi.
// Abbinamento delle partite e lettura dei mercati copiati dalla funzione live
// (stesso comportamento); le gambe sui giocatori restano fuori.

const URL_DB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GIORNO_TTL_MS = 6 * 3600 * 1000; // calendario del giorno: ogni 6 ore
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard";
const ESPN_SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(o: unknown, s = 200) {
  return new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
}

// ---------- accesso al database (service role) ----------
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_DB}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`db ${path.split("?")[0]}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function cacheLeggi(chiave: string): Promise<{ dati: any; eta: number } | null> {
  const r = await rest(`live_cache?chiave=eq.${encodeURIComponent(chiave)}&select=dati,aggiornato`);
  if (!r || !r.length) return null;
  return { dati: r[0].dati, eta: Date.now() - new Date(r[0].aggiornato).getTime() };
}
async function cacheScrivi(chiave: string, dati: unknown) {
  await rest("live_cache", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ chiave, dati, aggiornato: new Date().toISOString() }),
  });
}

// ---------- fonte: ESPN ----------
const STATI_ESPN: Record<string, string> = {
  STATUS_SCHEDULED: "NS", STATUS_FIRST_HALF: "1H", STATUS_HALFTIME: "HT", STATUS_SECOND_HALF: "2H",
  STATUS_FULL_TIME: "FT", STATUS_FINAL: "FT", STATUS_END_OF_REGULATION: "ET", STATUS_OVERTIME: "ET",
  STATUS_EXTRA_TIME: "ET", STATUS_END_OF_EXTRATIME: "ET", STATUS_HALFTIME_ET: "ET", STATUS_SHOOTOUT: "P",
  STATUS_FINAL_AET: "AET", STATUS_FINAL_PEN: "PEN", STATUS_FINAL_ET: "AET",
  STATUS_POSTPONED: "PST", STATUS_CANCELED: "CANC", STATUS_ABANDONED: "ABD", STATUS_FORFEIT: "AWD",
  STATUS_SUSPENDED: "SUSP", STATUS_DELAYED: "SUSP", STATUS_RAIN_DELAY: "SUSP",
};
// Ora italiana con fuso esplicito ("2026-10-17T18:00:00+02:00"): l'app ne
// mostra i caratteri 11-16, quindi l'ora UTC di ESPN va convertita qui.
function oraRoma(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const p: Record<string, string> = {};
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "longOffset" })
    .formatToParts(d).forEach((x) => { p[x.type] = x.value; });
  const off = (p.timeZoneName || "GMT+01:00").replace("GMT", "") || "+00:00";
  return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}:00${off}`;
}
const numero = (v: unknown) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));
function compatta(e: any) {
  const c = e.competitions?.[0] || {};
  const t = c.competitors || [];
  const h = t.find((x: any) => x.homeAway === "home") || {}, a = t.find((x: any) => x.homeAway === "away") || {};
  const tipo = e.status?.type || {};
  let stato = STATI_ESPN[tipo.name] || (tipo.state === "in" ? "LIVE" : tipo.state === "pre" ? "NS" : tipo.completed ? "FT" : "?");
  const iniziata = stato !== "NS" && stato !== "PST" && stato !== "CANC";
  const gc = iniziata ? numero(h.score) : null, go = iniziata ? numero(a.score) : null;
  // A fine partita ESPN da' il punteggio finale. Dopo i supplementari non si
  // sa quello dei 90 minuti (su cui si chiudono le giocate): resta da verificare.
  const fin90 = stato === "FT";
  return {
    id: numero(e.id), ora: oraRoma(e.date), stato, minuto: numero(String(e.status?.displayClock || "").split("'")[0]),
    lega: String(e.season?.slug || "").replace(/^\d{4}(-\d{2})?-/, "").replace(/-/g, " "), paese: null,
    casa: h.team?.displayName || null, ospite: a.team?.displayName || null, gc, go,
    ft_c: fin90 ? gc : null, ft_o: fin90 ? go : null,
  };
}
// Giorno ESPN (AAAAMMGG, giornata americana): una giornata italiana D cade
// fra il giorno D-1 (partite fra mezzanotte e le 6) e il giorno D di ESPN.
function giorniEspn(d: string) {
  const t = new Date(d + "T12:00:00Z").getTime();
  return [t - 86400000, t].map((x) => new Date(x).toISOString().slice(0, 10).replace(/-/g, ""));
}
async function scaricaEspn(g: string) {
  const r = await fetch(`${ESPN}?dates=${g}&limit=1000`, {
    headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/129 Mobile Safari/537.36", Accept: "application/json" },
  });
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  const j = await r.json();
  const lista = (j.events || []).map(compatta).filter((f: any) => f.id !== null);
  await cacheScrivi("espn:" + g, lista);
  return lista;
}

// ---------- nomi squadre ----------
const ALIAS: Record<string, string> = {
  "bayern monaco": "bayern munich", "bayern munchen": "bayern munich", "lipsia": "rb leipzig", "barcellona": "barcelona", "strasburgo": "strasbourg",
  "psg": "paris saint germain", "siviglia": "sevilla", "colonia": "cologne", "koln": "cologne", "francoforte": "frankfurt",
  "eintracht francoforte": "eintracht frankfurt", "real betis": "betis", "atletico madrid": "atletico madrid",
  "atletico": "atletico madrid", "inter": "inter", "internazionale": "inter", "milan": "ac milan",
  "man utd": "manchester united", "man united": "manchester united", "man city": "manchester city",
  "nottingham": "nottingham forest", "dortmund": "borussia dortmund", "gladbach": "borussia monchengladbach",
  "sporting lisbona": "sporting cp", "lisbona": "sporting cp", "marsiglia": "marseille", "lione": "lyon",
  "nizza": "nice", "tolosa": "toulouse", "amburgo": "hamburg", "stoccarda": "stuttgart", "magonza": "mainz",
  "friburgo": "freiburg", "brema": "werder bremen", "werder brema": "werder bremen", "norimberga": "nurnberg",
  "salisburgo": "salzburg", "stella rossa": "crvena zvezda", "red star belgrade": "crvena zvezda", "bruges": "club brugge", "club bruges": "club brugge", "anversa": "antwerp",
  "maiorca": "mallorca", "saragozza": "zaragoza", "copenaghen": "copenhagen", "zurigo": "zurich",
  "basilea": "basel", "ginevra": "servette", "atene": "athens", "lovanio": "oh leuven", "praga": "prague",
  "monaco 1860": "1860 munich", "eintracht": "eintracht frankfurt", "verona": "verona", "spal": "spal",
};
const VUOTE = new Set(["fc", "ac", "as", "ss", "ssc", "us", "cf", "sc", "afc", "cfc", "calcio", "club", "the", "de",
  "sv", "vfb", "vfl", "tsg", "fk", "sk", "if", "bk", "ud", "cd", "rcd", "sd", "rc", "ogc", "losc", "1", "1899", "1909", "1913"]);
// Nomi di citta' in italiano dentro un nome di squadra: il ticket scrive
// "AEK Atene" e "Slavia Praga", ESPN "AEK Athens" e "Slavia Prague"
// (20/10/2026, due gambe di Champions "partita non trovata"). Si traducono
// parola per parola, a differenza di ALIAS che vale solo per il nome intero.
const PAROLE: Record<string, string> = {
  "atene": "athens", "praga": "prague", "belgrado": "belgrade", "zagabria": "zagreb", "kiev": "kyiv",
  "mosca": "moscow", "varsavia": "warsaw", "bucarest": "bucharest", "salonicco": "thessaloniki",
  "lisbona": "lisbon", "copenaghen": "copenhagen",
  // Solo qui (12/12/2026): nazionali e citta' scritte in italiano dal Veggente.
  "lipsia": "leipzig", "belgio": "belgium", "germania": "germany", "olanda": "netherlands", "danimarca": "denmark",
  "norvegia": "norway", "svezia": "sweden", "spagna": "spain", "francia": "france", "inghilterra": "england",
  "scozia": "scotland", "galles": "wales", "irlanda": "ireland", "svizzera": "switzerland", "croazia": "croatia",
  "polonia": "poland", "ungheria": "hungary", "grecia": "greece", "turchia": "turkiye", "portogallo": "portugal",
  "cipro": "cyprus", "islanda": "iceland", "finlandia": "finland", "ucraina": "ukraine", "slovacchia": "slovakia",
  "lituania": "lithuania", "lettonia": "latvia", "lussemburgo": "luxembourg", "moldavia": "moldova",
  "bielorussia": "belarus", "kazakistan": "kazakhstan", "israele": "israel", "azerbaigian": "azerbaijan",
  "gibilterra": "gibraltar", "ceca": "czechia", "italia": "italy", "faroe": "faroe", "isole": "islands",
};
// Lettere che la scomposizione NFD non riduce a una lettera semplice:
// senza questo "Bodø" diventava "bod" e non si abbinava a "Bodo".
const LETTERE: Record<string, string> = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "ł": "l", "đ": "d", "ı": "i", "þ": "th" };
function base(s: string) {
  return (s || "").toLowerCase().replace(/[øæœßłđıþ]/g, (c) => LETTERE[c]).normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function norm(s: string) {
  let b = base(s);
  if (ALIAS[b]) b = ALIAS[b];
  return b.split(" ").map((t) => PAROLE[t] || t).filter((t) => t && !VUOTE.has(t)).join(" ");
}
// Distanza di modifica fra due parole, solo per nomi quasi uguali.
function distanza(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prec[j] + 1, cur[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prec = cur;
  }
  return prec[b.length];
}
// Una lettera di differenza nei nomi lunghi non deve far perdere la partita
// (18/10/2026: "Olympiakos" sul ticket, "Olympiacos" su ESPN).
function parolaUguale(t: string, u: string) {
  if (t === u) return true;
  const n = Math.min(t.length, u.length);
  return n >= 6 && distanza(t, u) <= 1;
}
function simile(a: string, b: string) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if ((x.length >= 4 && y.includes(x)) || (y.length >= 4 && x.includes(y))) return 0.9;
  const tx = new Set(x.split(" ")), ty = [...new Set(y.split(" "))];
  let comuni = 0;
  tx.forEach((t) => { if (t.length >= 3 && ty.some((u) => parolaUguale(t, u))) comuni++; });
  return comuni / Math.max(tx.size, ty.length);
}
function squadre(evento: string): [string, string] | null {
  const p = (evento || "").split(/\s+(?:vs\.?|v|-|–)\s+/i);
  return p.length === 2 ? [p[0].trim(), p[1].trim()] : null;
}
const GIOVANILI = /\b(u1[5-9]|u2[0-3]|women|w|ii|iii|b|reserves?|youth|primavera|jong|amateurs)\b/i;
const LEGHE_ESCLUSE = /(u1[5-9]|u2[0-3]|women|feminine|wsl|youth|primavera|reserve|frauen|femenina|liga f\b|ncaa)/i;
// Gamba con il suo giorno (24/11/2026): una multipla OKP giocata il 24 con
// Juventus-Omonia e Ajax-Thun del 26. Si cerca la partita solo fra quelle di
// quel giorno (ora italiana), cosi' non si abbina la stessa squadra in un
// altro giorno; senza giorno si cerca in tutti, come prima.
const GIORNO_RE = /^\d{4}-\d\d-\d\d$/;
function abbinaNelGiorno(evento: string, data: string | null, partite: any[]) {
  if (!data || !GIORNO_RE.test(data)) return abbina(evento, partite);
  return abbina(evento, partite.filter((f: any) => String(f.ora || "").slice(0, 10) === data));
}
function oggiRoma() { return (oraRoma(new Date().toISOString()) || "").slice(0, 10); }

function abbina(evento: string, partite: any[]) {
  const sq = squadre(evento);
  if (!sq) return null;
  let migliore: any = null, punti = 0;
  for (const f of partite) {
    if (LEGHE_ESCLUSE.test(f.lega || "") || GIOVANILI.test(f.casa || "") || GIOVANILI.test(f.ospite || "")) continue;
    const a = simile(sq[0], f.casa), b = simile(sq[1], f.ospite);
    if (a < 0.6 || b < 0.6) continue;
    const p = a + b;
    if (p > punti) { punti = p; migliore = f; }
  }
  return migliore;
}

// ---------- mercati ----------
type Cond = { tipo: "segno"; segno: string } | { tipo: "ou"; over: boolean; linea: number | null }
  | { tipo: "gg"; si: boolean } | { tipo: "multigol"; da: number; a: number }
  | { tipo: "squadra"; lato: "c" | "o"; da: number | null; a: number | null; over: boolean | null; linea: number | null }
;

// Due squadre insieme (25/11/2026: codice con "MultiGol 2-4 Casa + MultiGol
// 1-3 Ospite"): due condizioni sul risultato, una per squadra.
function mercatoDueSquadre(s: string): Cond[] | null {
  const t = s.replace(/[^A-Z0-9+\- ]/g, " ").replace(/\s+/g, " ").trim();
  const m = t.match(/^MULTI ?GOL (\d) ?- ?(\d) (CASA|OSPITE) ?\+ ?MULTI ?GOL (\d) ?- ?(\d) (CASA|OSPITE)(?: S[IL1])?$/);
  if (!m || m[3] === m[6]) return null;
  const c1: Cond = { tipo: "squadra", lato: m[3] === "CASA" ? "c" : "o", da: Number(m[1]), a: Number(m[2]), over: null, linea: null };
  const c2: Cond = { tipo: "squadra", lato: m[6] === "CASA" ? "c" : "o", da: Number(m[4]), a: Number(m[5]), over: null, linea: null };
  return c1.lato === "c" ? [c1, c2] : [c2, c1];
}

// Gol di una sola squadra (20/10/2026: codice con sei "MULTIGOL x-y OSPITE SI"
// tutti "non seguito"). Si valutano col risultato: multigol e over/under della
// squadra di casa o ospite. Tutto il resto con casa/ospite (tiri, angoli,
// tempi, segno insieme) resta non seguito.
function mercatoSquadra(s: string): Cond | null {
  if (/TIRI|\bTRI\b|PORTA|ANGOL|CORNER|CARTELL|AMMONIZ|TEMPO|\b[12]\s?T\b|[12]\s?°|HANDICAP|ESATT|PARI|DISPARI|MARCATOR|\bNO\b|\bPT\b/.test(s)) return null;
  const osp = /OSPITE|TEAM\s*2|SQUADRA\s*2|\bAWAY\b/.test(s), cas = /\bCASA\b|TEAM\s*1|SQUADRA\s*1|\bHOME\b/.test(s);
  if (osp === cas) return null;
  let t = s.replace(/(^|[^A-Z])[UV]\s*[\/F]\s*[O0](?![A-Z])/g, "$1U/O").replace(/,/g, ".");
  const mg = t.match(/MULTIGOL\s*(\d)\s*-\s*(\d)/);
  const ou = t.match(/(OVER|UNDER)\s*(\d)\.(\d)/) || t.match(/U\/O\s*(\d)\.?(\d)\b.*\b(OVER|UNDER)/);
  if (!!mg === !!ou) return null;
  // Niente altro nel testo: "1 + MULTIGOL CASA 2-3" non si legge a meta'.
  const resto = t.replace(/MULTIGOL\s*\d\s*-\s*\d|U\/O\s*\d\.?\d|(OVER|UNDER)\s*\d\.\d|OVER|UNDER|OSPITE|CASA|TEAM\s*[12]|SQUADRA\s*[12]|AWAY|HOME|GOL|\bS[IL1]\b|[^A-Z0-9]/g, "");
  if (resto) return null;
  const lato = osp ? "o" : "c";
  if (mg) return { tipo: "squadra", lato, da: Number(mg[1]), a: Number(mg[2]), over: null, linea: null };
  const o = ou as RegExpMatchArray;
  const over = (o[1] === "OVER" || o[3] === "OVER");
  const linea = o[1] === "OVER" || o[1] === "UNDER" ? Number(o[2] + "." + o[3]) : Number(o[1] + "." + o[2]);
  return { tipo: "squadra", lato, da: null, a: null, over, linea };
}

const NON_GESTITI = new RegExp([
  "HANDICAP", "HCP", "\\bAH\\b", "\\bEH\\b", "\\(\\s*[-+]\\s*\\d", "DNB", "DRAW NO BET", "RIMBORS",
  "\\b[12]\\s?T\\b", "[12]\\s?°", "TEMPO", "PARZIALE", "\\bHT\\b", "INTERVALLO",
  "ESATT", "ANGOL", "CORNER", "CARTELL", "AMMONIZ", "ESPULS", "\\bCARD", "MARCATOR", "GOLEADOR", "ANYTIME",
  "\\bPARI\\b", "DISPARI", "SQUADRA", "CASA OVER", "OSPITE OVER", "OVER CASA", "OVER OSPITE", "UNDER CASA", "UNDER OSPITE",
  "\\bTEAM\\b", "VINCE", "SEGNA IN", "\\bCASA\\b", "\\bOSPITE\\b", "\\bHOME\\b", "\\bAWAY\\b",
  "TIRI", "\\bTRI\\b", "PORTA", "\\sO\\s", "PT/FT", "\\bPT\\b", "ALMENO", "PALO", "MULTIGOL(?!\\s*\\d\\s*-\\s*\\d)",
].join("|"));
function leggiMercato(testo: string, segni?: string | null): { cond: Cond[]; leggibile: boolean } {
  const cond: Cond[] = [];
  let s = (testo || "").toUpperCase();
  const tronca = s.indexOf("COMBINAZIONI");
  if (tronca > 0) s = s.slice(0, tronca);
  // Gambe sui giocatori: qui non si valutano.
  if (/\bSEGNA\b|MARCATORE|GOLEADOR|ANYTIME/.test(s)) return { cond: [], leggibile: false };
  const due = mercatoDueSquadre(s);
  if (due) return { cond: due, leggibile: true };
  const sq = mercatoSquadra(s);
  if (sq) return { cond: [sq], leggibile: true };
  // Prudenza (17/10/2026): un mercato che il Live non sa valutare (tempi,
  // handicap, DNB, esatto, angoli, cartellini, marcatori, pari/dispari, gol
  // di una squadra) resta "non seguito" invece di essere letto come un
  // mercato simile: meglio nessuna proposta di esito che una sbagliata.
  if (NON_GESTITI.test(s)) return { cond: [], leggibile: false };
  // "V/O 2,5", "UFO 25": l'OCR del ticket Sportbet storpia "U/O" (18/10/2026).
  s = s.replace(/(^|[^A-Z])[UV]\s*[\/F]\s*[O0](?![A-Z])/g, "$1U/O");
  s = s.replace(/U\/0/g, "U/O").replace(/0V(ER)?/g, "OV$1").replace(/,/g, ".");
  let linea: number | null = null;
  const m1 = s.match(/U\/O\s*(\d)\.?(\d)/);
  const m2 = s.match(/(OVER|UNDER)\s*(\d)\.(\d)/);
  if (m2) linea = Number(m2[2] + "." + m2[3]);
  else if (m1) linea = Number(m1[1] + "." + m1[2]);
  const mg = s.match(/MULTIGOL\s*(\d)\s*-\s*(\d)/);
  if (mg) cond.push({ tipo: "multigol", da: Number(mg[1]), a: Number(mg[2]) });
  s = s.replace(/ESITO FINALE/g, " ").replace(/GOAL\/NO GOAL/g, " ").replace(/GG\/NG/g, " ").replace(/1X2/g, " ")
    .replace(/U\/O\s*\d*\.?\d*/g, " ").replace(/MULTIGOL\s*\d\s*-\s*\d/g, " ").replace(/^\s*J\s+/, " ");
  if (/\bOVER\b|\bOV\b/.test(s)) cond.push({ tipo: "ou", over: true, linea });
  else if (/\bUNDER\b/.test(s)) cond.push({ tipo: "ou", over: false, linea });
  if (/NO ?GOAL|\bNG\b/.test(s)) cond.push({ tipo: "gg", si: false });
  else if (/\bGOAL\b|\bGG\b/.test(s)) cond.push({ tipo: "gg", si: true });
  const sg = segni ? segni.toUpperCase().replace(/[^12X]/g, "") : null;
  if (sg) cond.unshift({ tipo: "segno", segno: sg });
  else {
    const t = s.replace(/OVER\s*\d\.\d|UNDER\s*\d\.\d/g, " ").match(/(?:^|[\s+])(1X|X2|12|1|X|2)(?=$|[\s+])/);
    if (t) cond.unshift({ tipo: "segno", segno: t[1] });
  }
  return { cond, leggibile: cond.length > 0 };
}
function verifica(c: Cond, h: number, a: number): boolean | null {
  const tot = h + a;
  if (c.tipo === "segno") {
    const r = h > a ? "1" : h < a ? "2" : "X";
    return c.segno.includes(r);
  }
  if (c.tipo === "ou") return c.linea === null ? null : c.over ? tot > c.linea : tot < c.linea;
  if (c.tipo === "gg") return c.si ? h > 0 && a > 0 : !(h > 0 && a > 0);
  if (c.tipo === "squadra") {
    const g = c.lato === "c" ? h : a;
    if (c.da !== null && c.a !== null) return g >= c.da && g <= c.a;
    return c.linea === null ? null : c.over ? g > c.linea : g < c.linea;
  }
  return tot >= c.da && tot <= c.a;
}
const FINITE = new Set(["FT", "AET", "PEN"]);
const IN_CORSO = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT", "SUSP"]);
const NULLE = new Set(["PST", "CANC", "ABD", "AWD", "WO"]);
function statoGamba(cond: Cond[], f: any): string {
  if (!f) return "non_abbinata";
  if (NULLE.has(f.stato)) return "rinviata";
  if (!IN_CORSO.has(f.stato) && !FINITE.has(f.stato)) return "da_iniziare";
  if (!cond.length) return "non_seguita";
  const fin = FINITE.has(f.stato);
  if (fin && f.stato !== "FT" && (f.ft_c === null || f.ft_c === undefined)) return "da_verificare";
  const h = fin && f.ft_c !== null && f.ft_c !== undefined ? f.ft_c : (f.gc ?? 0);
  const a = fin && f.ft_o !== null && f.ft_o !== undefined ? f.ft_o : (f.go ?? 0);
  const esiti = cond.map((c) => verifica(c, h, a));
  if (esiti.some((e) => e === null)) return "da_verificare";
  const ok = esiti.every((e) => e);
  return fin ? (ok ? "vinta" : "persa") : (ok ? "passa" : "non_passa");
}


function decimale(v: unknown): number | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (/^even$/i.test(s)) return 2;
  const n = Number(s.replace("+", ""));
  if (!isFinite(n) || n === 0) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}
type Quote = { p1: number; px: number; p2: number; margine: number; linea: number | null; pover: number | null };
function leggiQuote(pc: any, quando: "open" | "close"): Quote | null {
  const ml = pc?.moneyline;
  if (!ml) return null;
  const q = [ml.home, ml.draw, ml.away].map((x: any) => decimale(x?.[quando]?.odds));
  if (q.some((v) => !v || v <= 1)) return null;
  const inv = q.map((v) => 1 / (v as number)), s = inv[0] + inv[1] + inv[2];
  const r: Quote = { p1: inv[0] / s, px: inv[1] / s, p2: inv[2] / s, margine: s - 1, linea: null, pover: null };
  const t = pc?.total;
  const lo = t?.over?.[quando]?.line, qo = decimale(t?.over?.[quando]?.odds), qu = decimale(t?.under?.[quando]?.odds);
  const l = Number(String(lo || "").replace(/^[ou]/i, ""));
  if (lo && qo && qu && isFinite(l) && l > 0) {
    const a = 1 / qo, b = 1 / qu;
    r.linea = l; r.pover = a / (a + b);
  }
  return r;
}
async function quoteEspn(id: number): Promise<any | null> {
  const chiave = "espn-q:" + id;
  const c = await cacheLeggi(chiave).catch(() => null);
  if (c?.dati?.fin && c.dati.chiusura) return c.dati;
  try {
    const r = await fetch(`${ESPN_SUMMARY}?event=${id}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/129 Mobile Safari/537.36", Accept: "application/json" },
    });
    if (!r.ok) throw new Error(`ESPN summary ${r.status}`);
    const j = await r.json();
    const pc = (j?.pickcenter || [])[0] || null;
    const d = { fin: !!j?.header?.competitions?.[0]?.status?.type?.completed, fonte: pc?.provider?.name || null,
      apertura: leggiQuote(pc, "open"), chiusura: leggiQuote(pc, "close") };
    if (d.fin && d.chiusura) await cacheScrivi(chiave, d).catch(() => null);
    return d;
  } catch (_) {
    return c ? c.dati : null;
  }
}
const GOL_MAX = 11;
function pmf(l: number) {
  const p = [Math.exp(-l)];
  for (let k = 1; k < GOL_MAX; k++) p.push(p[k - 1] * l / k);
  return p;
}
function scarto(q: Quote, lh: number, la: number) {
  const ph = pmf(lh), pa = pmf(la);
  let u = 0, x = 0, d = 0, o = 0;
  for (let i = 0; i < GOL_MAX; i++) for (let j = 0; j < GOL_MAX; j++) {
    const p = ph[i] * pa[j];
    if (i > j) u += p; else if (i === j) x += p; else d += p;
    if (q.linea !== null && i + j > q.linea) o += p;
  }
  let e = (u - q.p1) ** 2 + (x - q.px) ** 2 + (d - q.p2) ** 2;
  if (q.pover !== null) e += (o - q.pover) ** 2;
  return e;
}
function tara(q: Quote): [number, number] {
  let best: [number, number] = [1.3, 1.1], be = Infinity;
  for (let lh = 0.15; lh <= 4.2; lh += 0.05) for (let la = 0.15; la <= 4.2; la += 0.05) {
    const e = scarto(q, lh, la);
    if (e < be) { be = e; best = [lh, la]; }
  }
  const [h0, a0] = best;
  for (let lh = h0 - 0.05; lh <= h0 + 0.05; lh += 0.005) for (let la = a0 - 0.05; la <= a0 + 0.05; la += 0.005) {
    if (lh <= 0 || la <= 0) continue;
    const e = scarto(q, lh, la);
    if (e < be) { be = e; best = [lh, la]; }
  }
  return best;
}
function probGamba(cond: Cond[], q: Quote | null): { p: number; metodo: string } | null {
  if (!q || !cond.length) return null;
  if (cond.length === 1 && cond[0].tipo === "segno") {
    const pp: Record<string, number> = { "1": q.p1, X: q.px, "2": q.p2 };
    const segni = [...new Set(cond[0].segno.split(""))];
    if (segni.some((s) => !(s in pp))) return null;
    return { p: segni.reduce((a, s) => a + pp[s], 0), metodo: "diretto" };
  }
  if (cond.length === 1 && cond[0].tipo === "ou" && q.pover !== null && cond[0].linea === q.linea) {
    return { p: cond[0].over ? q.pover : 1 - q.pover, metodo: "diretto" };
  }
  if (q.pover === null || q.linea === null) return null;
  const [lh, la] = tara(q);
  const ph = pmf(lh), pa = pmf(la);
  let p = 0;
  for (let i = 0; i < GOL_MAX; i++) for (let j = 0; j < GOL_MAX; j++) {
    const esiti = cond.map((c) => verifica(c, i, j));
    if (esiti.some((e) => e === null)) return null;
    if (esiti.every((e) => e)) p += ph[i] * pa[j];
  }
  return { p, metodo: "modello" };
}
// Ripiego (12/12/2026): se il nome non basta ("PSV - Club Brugge" contro
// "PSV Eindhoven", "RB Lipsia"), si cercano le partite che iniziano alla
// stessa ora (entro 20 minuti) e si accetta la piu' simile se ogni squadra ha
// almeno meta' delle parole in comune con il nome ESPN.
function parole(s: string) { return [...new Set(norm(s).split(" ").filter((t) => t.length >= 3))]; }
function vicino(a: string, b: string) {
  const x = parole(a), y = parole(b);
  if (!x.length || !y.length) return 0;
  const comuni = x.filter((t) => y.some((u) => parolaUguale(t, u) || (t.length >= 4 && u.startsWith(t)) || (u.length >= 4 && t.startsWith(u)))).length;
  return comuni / Math.min(x.length, y.length);
}
function abbinaPerOra(evento: string, kickoff: string | null, partite: any[]) {
  const sq = squadre(evento);
  const k = kickoff ? new Date(kickoff).getTime() : NaN;
  if (!sq || isNaN(k)) return null;
  let migliore: any = null, punti = 0;
  for (const f of partite) {
    const t = new Date(f.ora).getTime();
    if (isNaN(t) || Math.abs(t - k) > 20 * 60000) continue;
    if (LEGHE_ESCLUSE.test(f.lega || "") || GIOVANILI.test(f.casa || "") || GIOVANILI.test(f.ospite || "")) continue;
    const a = vicino(sq[0], f.casa), b = vicino(sq[1], f.ospite);
    if (a < 0.5 || b < 0.5) continue;
    if (a + b > punti) { punti = a + b; migliore = f; }
  }
  return migliore;
}
function giornoDi(iso: string | null | undefined) { return iso ? (oraRoma(iso) || "").slice(0, 10) || null : null; }
// 4.89. La prima osservazione in archivio non è l'ora di lettura sul book.
// Una voce per versione di prezzo, mai aggiornamenti su un'osservazione esistente.
const CAMPI_QUOTA = "id,data,kickoff,quota_sportbet,quota_rif,quota_letta_at,fonte_quota,quota_ricavata";
function tracciaQuota(g: any, visto: string) {
  const sb = Number(g.quota_sportbet) > 1;
  const quota = sb ? Number(g.quota_sportbet) : Number(g.quota_rif);
  const fonte = sb ? "Sportbet" : "riferimento";
  const ora = Date.parse(g.quota_letta_at || "");
  const inizio = Date.parse(g.kickoff || "");
  const stato = !(quota > 1) ? "assente" : g.quota_ricavata ? "ricavata" :
    !Number.isFinite(ora) ? (sb ? "senza_orario" : "riferimento") :
    ora > Date.parse(visto) ? "orario_incoerente" :
    !Number.isFinite(inizio) ? "senza_kickoff" : ora >= inizio ? "dopo_inizio" : sb ? "pre" : "riferimento";
  return { fonte, quota: quota > 1 ? quota : null, stato,
    letta: Number.isFinite(ora) ? new Date(ora).toISOString() : null };
}
async function registraQuote(righe: any[]) {
  const visto = new Date().toISOString();
  const dati = righe.map((g) => {
    const t = tracciaQuota(g, visto);
    return { chiave: ["bc489", g.id, t.fonte, t.quota, t.letta, t.stato, g.quota_rif, g.kickoff, g.fonte_quota].join(":"),
      aggiornato: visto, dati: { ...t, id: g.id, prima_osservazione: visto,
        kickoff: g.kickoff, riferimento: g.quota_rif, fonte_riferimento: g.fonte_quota } };
  }).filter((x) => x.dati.quota != null);
  for (let i = 0; i < dati.length; i += 200) {
    await rest("live_cache?on_conflict=chiave", { method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(dati.slice(i,i+200)) });
  }
  return dati.length;
}

// Stesso perimetro di proposte_oggi: autorizzazione e selezione tramite
// la RPC originale in contesto utente. Nessun id deciso dal chiamante.
async function proposteConFonte(req: Request) {
  const auth = req.headers.get("authorization") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!anon || !/^Bearer \S+$/i.test(auth)) return json({errore:"Accesso richiesto"},401);
  const headers = { apikey: anon, Authorization: auth, "Content-Type":"application/json" };
  const utente = await fetch(URL_DB+"/auth/v1/user", { headers });
  if (!utente.ok || !(await utente.json())?.id) return json({errore:"Sessione scaduta"},401);
  const risposta = await fetch(URL_DB+"/rest/v1/rpc/proposte_oggi", {method:"POST", headers, body:"{}"});
  if (!risposta.ok) return json({errore:"Proposte non disponibili"},502);
  const elenco = await risposta.json();
  const ids = (elenco?.giocate || []).map((g: any) => String(g.id)).filter((id: string) => /^\d+$/.test(id));
  if (ids.length) {
    const righe = await rest("veggente_giocate?id=in.("+ids.join(",")+")&select="+CAMPI_QUOTA);
    const visto = new Date().toISOString();
    const mappa = new Map<string,any>(righe.map((g: any) => [String(g.id),g]));
    for (const voce of elenco.giocate) {
      const dato = mappa.get(String(voce.id));
      if (!dato) continue;
      const t = tracciaQuota(dato, visto);
      if (t.quota === Number(voce.quota)) voce.traccia = t;
    }
    await registraQuote(righe).catch(() => console.error("Tracciamento quote non disponibile"));
  }
  return json(elenco);
}

async function pagine(percorso: string) {
  const tutte: any[] = [];
  for (let offset=0; ; offset+=500) {
    const righe = await rest(percorso+"&limit=500&offset="+offset) || [];
    tutte.push(...righe);
    if (righe.length < 500) return tutte;
  }
}
const RIPROVA = new Set(["non_trovata", "non_finita", "senza_quote"]);

async function chiusure(giorni: number, massimo: number) {
  const oggi = oggiRoma();
  const dal = new Date(new Date(oggi + "T12:00:00Z").getTime() - giorni * 86400000).toISOString().slice(0, 10);
  const esistenti = await pagine(`quote_chiusura?data=gte.${dal}&select=fonte,rif,stato,evento,mercato,data,aggiornato,espn_id&order=fonte.asc,rif.asc`);
  const precedenti = new Map<string,any>(esistenti.map((r) => [r.fonte+"|"+r.rif,r]));
  const vg = await pagine(`veggente_giocate?data=gte.${dal}&data=lte.${oggi}&select=${CAMPI_QUOTA},partita,mercato,esito&order=data.asc,id.asc`);
  const pk = await pagine(`picks?tipo=eq.reale&stato_core=eq.ufficiale&data=gte.${dal}&esito=in.(Vinta,Persa)&origine=neq.CODICI` +
    `&select=id,data,evento,mercato,gambe,quota,origine&order=data.asc,id.asc`);
  const tracciate = await registraQuote(vg).catch(() => { console.error("Tracciamento quote non disponibile"); return null; });
  const cand: any[] = [];
  for (const g of vg) {
    if (g.esito !== "WIN" && g.esito !== "LOSE") continue;
    cand.push({ fonte: "veggente", rif: String(g.id), giorno: giornoDi(g.kickoff) || g.data, evento: g.partita, mercato: g.mercato, kickoff: g.kickoff || null,
      quota: Number(g.quota_sportbet || g.quota_rif) || null });
  }
  for (const p of pk) {
    const gg = Array.isArray(p.gambe) ? p.gambe.filter((x: any) => x && x.evento) : [];
    if (gg.length) gg.forEach((x: any, i: number) => cand.push({ fonte: "pick", rif: p.id + ":" + i, giorno: GIORNO_RE.test(String(x.data || "")) ? x.data : p.data,
      evento: x.evento, mercato: x.mercato, quota: Number(x.quota) || null }));
    else if (squadre(p.evento)) cand.push({ fonte: "pick", rif: p.id + ":0", giorno: p.data, evento: p.evento, mercato: p.mercato, quota: Number(p.quota) || null });
  }
  const nuove: any[] = [], recuperi: any[] = [];
  for (const c of cand) {
    const prima = precedenti.get(c.fonte+"|"+c.rif);
    if (!prima) nuove.push(c);
    else if (RIPROVA.has(prima.stato) && prima.evento === c.evento && prima.mercato === c.mercato &&
             prima.data === c.giorno && Date.now()-Date.parse(prima.aggiornato) >= GIORNO_TTL_MS) {
      recuperi.push({...c, prima});
    }
  }
  const daFare = nuove.concat(recuperi).slice(0, massimo);
  const aggiorna = new Set(daFare.filter(c => c.prima && c.prima.stato !== "senza_quote")
    .flatMap(c => giorniEspn(c.giorno)));
  const giorniE = [...new Set(daFare.flatMap((c) => giorniEspn(c.giorno)))];
  const perGiorno: Record<string, any[]> = {};
  for (const g of giorniE) {
    const c = await cacheLeggi("espn:" + g).catch(() => null);
    const vecchia = !c || !c.dati?.length || (c.eta > GIORNO_TTL_MS &&
      (aggiorna.has(g) || c.dati.some((f: any) => !FINITE.has(f.stato) && !NULLE.has(f.stato))));
    perGiorno[g] = c ? c.dati : [];
    if (vecchia) { try { perGiorno[g] = await scaricaEspn(g); } catch (_) { /* resta la cache */ } }
  }
  const partite = giorniE.flatMap((g) => perGiorno[g] || []);
  const abbinate = daFare.map((c) => ({ c, f: abbinaNelGiorno(c.evento, c.giorno, partite) || abbinaPerOra(c.evento, c.kickoff, partite) }));
  const ids = [...new Set(abbinate.filter((x) => x.f && FINITE.has(x.f.stato)).map((x) => x.f.id as number))];
  const quote = new Map<number, any>();
  for (let i = 0; i < ids.length; i += 8) {
    const lotto = ids.slice(i, i + 8);
    const res = await Promise.all(lotto.map((id) => quoteEspn(id)));
    lotto.forEach((id, k) => quote.set(id, res[k]));
  }
  const vecchio = (g: string) => g < new Date(new Date(oggi + "T12:00:00Z").getTime() - 2 * 86400000).toISOString().slice(0, 10);
  const righe: any[] = [];
  let recuperate = 0;
  const conta: Record<string, number> = {};
  for (const { c, f } of abbinate) {
    const r: any = { fonte: c.fonte, rif: c.rif, data: c.giorno, evento: c.evento, mercato: c.mercato, quota: c.quota,
      espn_id: f ? f.id : null, partita_espn: f ? `${f.casa} - ${f.ospite}` : null, p_apertura: null, p_chiusura: null,
      metodo: null, margine: null, vinta: null, fonte_quote: null, stato: "", aggiornato: new Date().toISOString() };
    if (!f) { if (!vecchio(c.giorno)) continue; r.stato = "non_trovata"; }
    else if (NULLE.has(f.stato)) r.stato = "rinviata";
    else if (!FINITE.has(f.stato)) { if (!vecchio(c.giorno)) continue; r.stato = "non_finita"; }
    else {
      const q = quote.get(f.id);
      const m = leggiMercato(c.mercato);
      const st = statoGamba(m.cond, f);
      r.vinta = st === "vinta" ? true : st === "persa" ? false : null;
      if (!q) { if (!vecchio(c.giorno)) continue; r.stato = "senza_quote"; }
      else if (!q.chiusura) r.stato = "senza_quote";
      else {
        const pc = probGamba(m.cond, q.chiusura), po = probGamba(m.cond, q.apertura);
        if (!pc) r.stato = "mercato_non_valutabile";
        else {
          r.stato = "ok"; r.p_chiusura = Math.round(pc.p * 10000) / 10000; r.metodo = pc.metodo;
          r.p_apertura = po ? Math.round(po.p * 10000) / 10000 : null;
          r.margine = Math.round(q.chiusura.margine * 10000) / 10000; r.fonte_quote = q.fonte;
        }
      }
    }
    if (c.prima) {
      // Un fallimento non cancella mai un esito. Concorrenza protetta
      // dal filtro sullo stato e sulla versione letta. Quota originale intatta.
      if (r.stato !== "ok" || (c.prima.espn_id && String(c.prima.espn_id)!==String(r.espn_id))) continue;
      const patch = { ...r };
      for (const k of ["fonte","rif","quota","data","evento","mercato"]) delete patch[k];
      const aggiornate = await rest(`quote_chiusura?fonte=eq.${r.fonte}&rif=eq.${encodeURIComponent(r.rif)}` +
        `&stato=eq.${c.prima.stato}&aggiornato=eq.${encodeURIComponent(c.prima.aggiornato)}&select=rif`,
        { method:"PATCH", headers:{Prefer:"return=representation"}, body:JSON.stringify(patch) });
      recuperate += aggiornate?.length || 0;
      continue;
    }
    conta[r.stato] = (conta[r.stato] || 0) + 1;
    righe.push(r);
  }
  let inserite = 0;
  for (let i = 0; i < righe.length; i += 200) {
    const nuoveRighe = await rest("quote_chiusura?on_conflict=fonte,rif&select=rif", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify(righe.slice(i, i + 200)) });
    inserite += nuoveRighe?.length || 0;
  }
  return { dal, candidate: cand.length, gia_fatte: cand.length - nuove.length - recuperi.length,
    in_questo_giro: daFare.length, salvate: inserite + recuperate, per_stato: conta, recuperate,
    riprovate: daFare.filter(c => c.prima).length, tracciate,
    restano: nuove.length + recuperi.length - daFare.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method === "POST" && new URL(req.url).pathname.endsWith("/chiusure/oggi")) {
      return await proposteConFonte(req).catch(() => json({errore:"Tracciamento non disponibile"},502));
    }
    const segreto = await rest("rpc/live_segreto_prova", { method: "POST", body: "{}" });
    if (!segreto || (req.headers.get("x-live-prova") || "") !== segreto) return json({ errore: "Non autorizzato." }, 401);
    const qs = new URL(req.url).searchParams;
    const giorni = Math.min(60, Math.max(1, Number(qs.get("giorni")) || 7));
    const massimo = Math.min(400, Math.max(1, Number(qs.get("massimo")) || 250));
    return json(await chiusure(giorni, massimo));
  } catch (e) {
    return json({ errore: String(e) }, 500);
  }
});
