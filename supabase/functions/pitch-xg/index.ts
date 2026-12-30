/** PitchAPI xG ingestion. Credentials remain in the deployed environment. */
const arr=(v:any,n:string)=>Array.isArray(v)?v:v?.[n]??[];
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
class ProviderError extends Error {
  constructor(public status:number|null,public code:string,public retryMs=0){super(code);}
}
const INTERNAL_HASH=Deno.env.get("GARMIN_XG_CHECK_HASH")??"__CONFIGURED_AT_DEPLOYMENT__";
Deno.serve(async req=>{
  const token=req.headers.get("x-check")||"";
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
  const role=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(req.method!=="POST"|| (hash!==INTERNAL_HASH && (!role||req.headers.get("Authorization")!=="Bearer "+role)))return new Response(null,{status:403});
  const key=["PITCH_API_KEY","PITCHAPI_KEY"].map(k=>Deno.env.get(k)?.trim()).find(Boolean);
  if(!key)return Response.json({error:"missing_secret",version:9},{status:503});
  const deadline=Date.now()+24000;
  let stage="parameters",quota:Record<string,string|null>={};
  const err=(e:unknown)=>e instanceof ProviderError?{status:e.status,code:e.code,retryMs:e.retryMs}:{status:null,code:"invalid_response",retryMs:0};
  async function get(path:string){
    for(let attempt=0;;attempt++){
      try{
        const left=deadline-Date.now();
        if(left<300)throw new ProviderError(null,"batch_deadline");
        const r=await fetch("https://api.pitchapi.dev/v1/"+path,{headers:{"X-API-KEY":key!},redirect:"error",signal:AbortSignal.timeout(Math.min(7000,left))});
        quota=Object.fromEntries(["X-Quota-Limit","X-Quota-Remaining","X-Quota-Reset","Retry-After"].map(k=>[k,r.headers.get(k)]));
        const j=await r.json().catch(()=>null);
        if(!r.ok){
          const raw=j?.error?.code??j?.code??"http_"+r.status;
          const code=typeof raw==="string"&&/^[A-Za-z0-9_]{1,80}$/.test(raw)?raw:"http_"+r.status;
          const retry=r.headers.get("Retry-After");
          const ms=retry?(Number.isFinite(Number(retry))?Math.max(0,Number(retry)*1000):Math.max(0,Date.parse(retry)-Date.now())):500;
          throw new ProviderError(r.status,code,Number.isFinite(ms)?ms:500);
        }
        if(!j)throw new ProviderError(null,"invalid_json");
        return j.data??j;
      }catch(e){
        const p=e instanceof ProviderError?e:new ProviderError(null,"network_or_timeout",500);
        const retryable=p.status===429 || (p.status!==null&&p.status>=500) || p.code==="network_or_timeout";
        const pause=Math.max(500,p.retryMs);
        if(!retryable||attempt>=1||pause>2500||Date.now()+pause+800>=deadline)throw p;
        await wait(pause);
      }
    }
  }
  try{
    const {season,offset=0,leagueId,knownIds}=await req.json();
    if(!Number.isInteger(offset)||offset<0||!/^20\d\d\/20\d\d$/.test(season)|| (knownIds!==undefined&&(!Array.isArray(knownIds)||knownIds.length>2000||knownIds.some((x:any)=>typeof x!=="string"||!/^m_[A-Za-z0-9]+$/.test(x))||offset!==0)))return Response.json({error:"parameters"},{status:400});
    stage="leagues";
    const leagues=arr(await get("leagues"),"leagues");
    if(leagueId==="catalog")return Response.json({leagues:leagues.map((l:any)=>[l.id,l.name,l.country]),quota});
    const league=leagues.find((l:any)=>leagueId?l.id===leagueId:/^(liga portugal|primeira liga)/i.test(l.name)&&!/ 2|segunda/i.test(l.name));
    if(!league)return Response.json({error:"league"},{status:404});
    stage="matches";
    const ms=arr(await get("leagues/"+encodeURIComponent(league.id)+"/matches?season="+encodeURIComponent(season)),"matches").filter((m:any)=>m.status==="finished").sort((a:any,b:any)=>a.time_utc.localeCompare(b.time_utc)||a.id.localeCompare(b.id));
    if(new Set(ms.map((m:any)=>m.id)).size!==ms.length)throw new ProviderError(null,"duplicate_match_ids");
    const known=new Set<string>(knownIds??[]);
    const available=knownIds===undefined?ms:ms.filter((m:any)=>!known.has(m.id));
    const batch=available.slice(offset,offset+32);
    stage="shots"; const rows:any[]=[];const errors:any[]=[];
    for(let i=0;i<batch.length;i+=4){
      const retrieved=await Promise.all(batch.slice(i,i+4).map(async (m:any)=>{
        const h=m.home_team,a=m.away_team;
        const base=[m.id,m.time_utc,h.name,a.name,m.score_home,m.score_away];
        try{
          if (!Number.isInteger(m.score_home)||m.score_home<0||!Number.isInteger(m.score_away)||m.score_away<0||!Number.isFinite(Date.parse(m.time_utc))||h.id===a.id)throw new ProviderError(null,"invalid_match");
          const s=await get("matches/"+encodeURIComponent(m.id)+"/shots");
          if(s.match_id!==m.id)throw new ProviderError(null,"match_id_mismatch");
          const shots=arr(s,"periods").flatMap((p:any)=>p.shots??[]);
          let x=0,y=0;
          if(!shots.length||new Set(shots.map((t:any)=>t.id)).size!==shots.length)throw new ProviderError(null,"missing_or_duplicate_shots");
          for(const t of shots){
            const v=t.expected_goals;
            if(!Number.isFinite(v)||v<0||v>1)throw new ProviderError(null,"invalid_xg");
            if(t.team_id===h.id)x+=v;else if(t.team_id===a.id)y+=v;else throw new ProviderError(null,"unknown_team");
          }
          return {row:[...base,+x.toFixed(5),+y.toFixed(5),shots.length]};
        }catch(e){return {row:[...base,null,null,0],error:{id:m.id,...err(e)}};}
      }));
      for(const x of retrieved){rows.push(x.row);if(x.error)errors.push(x.error);}
    }
    return Response.json({version:9,league:league.name,leagueId:league.id,season,total:ms.length,eligible:available.length,offset,remaining:Math.max(0,available.length-offset-rows.length+errors.length),rows,errors,quota});
  }catch(e){return Response.json({version:9,stage,error:err(e),quota},{status:502});}
});
