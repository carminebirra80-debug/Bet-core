"use strict";
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
const src=fs.readFileSync(require.resolve("../supabase/functions/pronostici/index.ts"),"utf8");
const id="00000000-0000-4000-8000-000000000001";
const alt="00000000-0000-4000-8000-000000000002";
let route,check=true,rows=[],reads=0;
const ctx={
  Deno:{env:{get:k=>k==="SUPABASE_URL"?"https://mock.invalid":"test"},serve:f=>{route=f;}},
  URL,Response,Intl,Date,fetch:async(url,opt)=>{
    if(String(url).endsWith("/auth/v1/user")){
      assert.equal(opt.headers.authorization,"Bearer test");
      return Response.json({id},{status:check?200:401});
    }
    reads++;
    assert.deepEqual(url.searchParams.getAll("chiave"),["like.garmin-pdf:"+id+":*","lte.garmin-pdf:"+id+":"+ctx.giornoRoma(new Date())]);
    assert.equal(url.searchParams.get("limit"),"1");
    assert.equal(url.searchParams.get("order"),"chiave.desc");
    return Response.json(rows);
  }
};
vm.runInNewContext(stripTypeScriptTypes(src),ctx);
const request=(auth=true)=>route(new Request("https://mock.invalid/pronostici?uid="+alt,{
  method:"POST",headers:auth?{authorization:"Bearer test"}:{},body:JSON.stringify({uid:alt})
}));
(async()=>{
  assert.equal(ctx.giornoRoma(new Date("2026-12-20T23:01:00Z")),"2026-12-21");
  assert.equal(ctx.giornoRoma(new Date("2026-07-20T22:01:00Z")),"2026-07-21");
  assert.equal((await request(false)).status,401);
  check=false;
  assert.equal((await request()).status,401);
  assert.equal(reads,0);
  check=true;
  assert.equal((await (await request()).json()).scheda,null);
  const dati={giorno:"2020-01-02",nome:"test.pdf",pdf:"JVBERi0=",pagine:["preview"]};
  rows=[{chiave:"garmin-pdf:"+alt+":"+dati.giorno,dati}];
  assert.equal((await request()).status,502,"documento di un altro utente");
  rows=[{chiave:"garmin-pdf:"+id+":2999-01-02",dati:{...dati,giorno:"2999-01-02"}}];
  assert.equal((await request()).status,502,"documento futuro");
  rows=[{chiave:"garmin-pdf:"+id+":"+dati.giorno,dati:{...dati,interno:"test"}}];
  const r=await request();
  assert.equal(r.status,200);
  assert.match(r.headers.get("cache-control"),/no-store/);
  assert.deepEqual((await r.json()).scheda,dati);
  const ui=fs.readFileSync(require.resolve("../index.html"),"utf8");
  const user={id};
  let revocato,draws=0;
  const page={CLOUD:{user},DB:{auth:{getSession:async()=>({data:{session:{user,access_token:"test"}}})}},
    setTimeout,clearTimeout,AbortController,atob,Uint8Array,Blob,URL:{createObjectURL:()=>"blob:prova",revokeObjectURL:u=>{revocato=u;}},
    window:{addEventListener(){}},S:{vista:"analisi"},provaBC:null,SUPABASE_URL:"https://mock.invalid",SUPABASE_KEY:"test",
    fetch:()=>request(),disegna:()=>{draws++}};
  vm.runInNewContext(ui.slice(ui.indexOf("  var pronosticiPDF="),ui.indexOf("  function vistaLive(){"))+
    ui.match(/  function b64uInByte\(t\)[\s\S]*?\n  \}/)[0],page);
  const p={uid:id,oggi:dati.giorno,ctrl:new AbortController()};
  page.pronosticiPDF=p;
  await page.caricaPronostici(p);
  assert.equal(p.stato,"ok");
  assert.equal(p.nome,"test.pdf");
  assert.equal(draws,1);
  page.chiudiPronostici();
  assert.equal(revocato,"blob:prova");
  assert.equal(page.pronosticiPDF,null);
  assert.ok(p.ctrl.signal.aborted);
  console.log("Pronostici · accesso, data, anteprima e rimozione PDF OK");
})().catch(err=>{console.error(err);process.exitCode=1;});
