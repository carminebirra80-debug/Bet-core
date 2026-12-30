import assert from 'node:assert/strict';
let handle;globalThis.Deno={env:{get:k=>k==='SUPABASE_SERVICE_ROLE_KEY'?'test':k==='PITCH_API_KEY'?'test-key':undefined},serve:f=>handle=f};
const match=(id)=>({id,time_utc:'2026-12-29T12:00:00Z',status:'finished',home_team:{id:'h',name:'Home'},away_team:{id:'a',name:'Away'},score_home:1,score_away:0});
let shots=0,fail=false;
globalThis.fetch=async (url)=>{
 if(url.endsWith('/leagues'))return Response.json({data:[{id:'l_4WFCIZ',name:'Premier League'}]});
 if(url.includes('/matches?'))return Response.json({data:[match('m_1'),match('m_2')]});
 shots++;
 if(fail)return Response.json({error:{code:'RATE_LIMIT_EXCEEDED'}},{status:429,headers:{'Retry-After':'60'}});
 return Response.json({data:{match_id:url.includes('m_1')?'m_1':'m_2',periods:[{shots:[{id:'s_1',team_id:'h',expected_goals:0.4},{id:'s_2',team_id:'a',expected_goals:0.1}]}]}});
};
await import('../supabase/functions/pitch-xg/index.ts');
const req=(body)=>new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify(body)});
let res=await handle(req({season:'2026/2027',leagueId:'l_4WFCIZ',knownIds:['m_1']}));
let j=await res.json();assert.equal(j.total,2);assert.equal(j.rows.length,1);assert.equal(j.rows[0][0],'m_2');assert.equal(shots,1);assert.equal(j.remaining,0);assert.equal(j.errors.length,0);
fail=true;j=await (await handle(req({season:'2026/2027',leagueId:'l_4WFCIZ',knownIds:['m_1']}))).json();assert.equal(j.rows[0][6],null);assert.equal(j.errors[0].status,429);assert.equal(j.errors[0].retryMs,60000);assert.equal(j.remaining,1);assert.equal(shots,2);
assert.equal((await handle(new Request('https://example.invalid',{method:'POST'}))).status,403);
console.log('PASS mock increment, 429/Retry-After, auth');
