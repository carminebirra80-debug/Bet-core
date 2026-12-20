// BET CORE · lettura privata dell'ultima scheda Garmin pubblicata entro oggi.
// live_cache: garmin-pdf:<uid>:<YYYY-MM-DD> → {giorno,nome,pdf,pagine}.
// PDF e anteprime JPEG sono base64. Nessun URL di storage pubblico.
const host = Deno.env.get("SUPABASE_URL")!;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json",
};
function risposta(data: unknown, status=200) {
  return new Response(JSON.stringify(data), {status, headers});
}
function giornoRoma(ora: Date) {
  return new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(ora);
}
Deno.serve(async (req: Request) => {
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(req.method!=="POST") return risposta(null,405);
  const authorization=req.headers.get("authorization") || "";
  if(!/^Bearer \S+$/i.test(authorization)) return risposta(null,401);
  try {
    // Solo l'identità verificata da Supabase Auth determina il titolare.
    const verifica=await fetch(host+"/auth/v1/user",{
      headers:{apikey:Deno.env.get("SUPABASE_ANON_KEY")!,authorization}
    });
    if(!verifica.ok) return risposta(null,401);
    const uid=(await verifica.json())?.id;
    if(typeof uid!=="string" || !/^[0-9a-f-]{36}$/i.test(uid)) return risposta(null,401);
    const oggi=giornoRoma(new Date());
    const prefisso="garmin-pdf:"+uid+":";
    const url=new URL(host+"/rest/v1/live_cache");
    url.searchParams.set("select","chiave,dati");
    url.searchParams.append("chiave","like."+prefisso+"*");
    url.searchParams.append("chiave","lte."+prefisso+oggi);
    url.searchParams.set("order","chiave.desc");
    url.searchParams.set("limit","1");
    const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const lettura=await fetch(url,{headers:{apikey:key,Authorization:"Bearer "+key}});
    if(!lettura.ok) return risposta(null,502);
    const r=(await lettura.json())[0];
    if(!r) return risposta({oggi,scheda:null});
    const d=r.dati;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d?.giorno)||d.giorno>oggi||r.chiave!==prefisso+d.giorno)
      return risposta(null,502);
    return risposta({oggi,scheda:{giorno:d.giorno,nome:d.nome,pdf:d.pdf,pagine:d.pagine}});
  } catch {
    return risposta(null,502);
  }
});
