-- BET CORE 4.125, Radar B1. No stake, odds, xG or writes to games.
create schema garmin_radar;
revoke all on schema garmin_radar from public, anon, authenticated;
create table garmin_radar.prefs (
 uid uuid primary key references garmin_monitor.owner(uid) on delete cascade,
 bell boolean not null default false
);
create table garmin_radar.tracks (
 uid uuid not null, eid text not null, primary key(uid,eid),
 foreign key(uid,eid) references garmin_monitor.games(uid,eid) on delete cascade,
 req bigint, asked timestamptz, seen timestamptz, last_ok timestamptz,
 state text not null default 'In attesa', sample jsonb, samples integer default 0,
 signal jsonb, pushed timestamptz, final_score int[]
);
create table garmin_radar.window_b (
 uid uuid, eid text, at_time timestamptz, s jsonb not null,
 primary key(uid,eid,at_time), foreign key(uid,eid) references garmin_radar.tracks(uid,eid) on delete cascade
);
alter table garmin_radar.prefs enable row level security;
alter table garmin_radar.tracks enable row level security;
alter table garmin_radar.window_b enable row level security;

-- Require exact fixture identity. Return no estimates for missing stats.
create function garmin_radar.parse(j jsonb,e text,k timestamptz,h text,a text)
returns jsonb language plpgsql stable set search_path='' as $$
declare c jsonb:=j#>'{header,competitions,0}'; st text:=c#>>'{status,type,name}';
 side text; t jsonb; b jsonb; z jsonb; s jsonb:='{}'; m text;
begin
 if j#>>'{header,id}' is distinct from e or (c->>'date')::timestamptz is distinct from k
 then return null; end if;
 foreach side in array array['home','away'] loop
  select x into strict t from jsonb_array_elements(c->'competitors') x where x->>'homeAway'=side;
  if (t#>>'{team,displayName}') is distinct from (case when side='home' then h else a end)
    or coalesce(t->>'score','') !~ '^[0-9]{1,2}$' then return null; end if;
  s:=s||jsonb_build_object(side,(t->>'score')::int);
  if st in ('STATUS_FIRST_HALF','STATUS_SECOND_HALF') then
   select x into b from jsonb_array_elements(j#>'{boxscore,teams}') x
    where x#>>'{team,id}'=t#>>'{team,id}' and x->>'homeAway'=side;
   select jsonb_object_agg(x->>'name',(x->>'displayValue')::int) into z
    from jsonb_array_elements(b->'statistics') x
    where x->>'name' in ('totalShots','shotsOnTarget','redCards') and x->>'displayValue' ~ '^[0-9]{1,3}$';
   if z ?& array['totalShots','shotsOnTarget','redCards'] and
     (z->>'shotsOnTarget')::int <= (z->>'totalShots')::int then
     s:=s||jsonb_build_object(side||'Stats',z);
   end if;
  end if;
 end loop;
 if st='STATUS_FULL_TIME' and c#>>'{status,type,completed}'='true' then return s||'{"status":"FT"}'::jsonb;end if;
 if st='STATUS_HALFTIME' then return s||'{"status":"HT"}'::jsonb;end if;
 m:=substring(c#>>'{status,displayClock}' from '^([0-9]{1,2})[''′]$');
 if st is null or st not in ('STATUS_FIRST_HALF','STATUS_SECOND_HALF') or c#>>'{status,type,state}' is distinct from 'in'
    or m is null then return null;end if;
 return s||jsonb_build_object('status',st,'minute',m::int);
end $$;

-- B1: a descriptive alert only, one per fixture. Reset on score changes and discontinuities.
create function garmin_radar.pressure(x jsonb,y jsonb) returns jsonb
language plpgsql immutable strict set search_path='' as $$
declare side text; shots int; ongoal int; m int:=(y->>'minute')::int;
begin
 if not (x ?& array['homeStats','awayStats','minute'] and y ?& array['homeStats','awayStats','minute'])
   or x->>'status'<>y->>'status' or x->'home'<>y->'home' or x->'away'<>y->'away'
   or m not between 15 and 80 or m-(x->>'minute')::int not between 9 and 11 then return null;end if;
 foreach side in array array['homeStats','awayStats'] loop
  if (y->side->>'redCards')::int<>0 or (x->side->>'redCards')::int<>0
    or (y->side->>'totalShots')::int<(x->side->>'totalShots')::int
    or (y->side->>'shotsOnTarget')::int<(x->side->>'shotsOnTarget')::int then return null;end if;
 end loop;
 foreach side in array array['homeStats','awayStats'] loop
  shots:=(y->side->>'totalShots')::int-(x->side->>'totalShots')::int;
  ongoal:=(y->side->>'shotsOnTarget')::int-(x->side->>'shotsOnTarget')::int;
  if shots>=3 and ongoal between 2 and shots then
   return jsonb_build_object('side',replace(side,'Stats',''),'shots',shots,'target',ongoal,
    'minute',m,'start',(x->>'minute')::int,'home',y->'home','away',y->'away','model','B1');
  end if;
 end loop;
 return null;
end $$;

create function garmin_radar.tick() returns void language plpgsql set search_path='' as $$
declare r record; j jsonb; s jsonb; x jsonb; sig jsonb; label text; team text;
begin
 if not pg_try_advisory_xact_lock(41250101) then return;end if;
 delete from garmin_radar.window_b where at_time<now()-interval '12 minutes';
 insert into garmin_radar.tracks(uid,eid)
 select uid,eid from garmin_monitor.games where kick between now()-interval '150 minutes' and now()
 and score is null and jsonb_array_length(info->'watch')>0
 and sport ~ '^[a-z0-9._-]+$' and eid ~ '^[0-9]{5,12}$' on conflict do nothing;
 update garmin_radar.tracks t set final_score=g.score,state='Finale',req=null
 from garmin_monitor.games g where g.uid=t.uid and t.eid=g.eid and t.final_score is null and g.score is not null;
 update garmin_radar.tracks t set state='Finale da verificare',req=null
 from garmin_monitor.games g where g.uid=t.uid and t.eid=g.eid and t.final_score is null
 and g.kick<now()-interval '150 minutes' and t.state<>'Finale da verificare';
 for r in select t.*,g.home,g.away,g.sport,g.kick from garmin_radar.tracks t join garmin_monitor.games g using(uid,eid)
  where t.final_score is null and g.kick between now()-interval '150 minutes' and now()
   and jsonb_array_length(g.info->'watch')>0 and g.sport ~ '^[a-z0-9._-]+$' and g.eid ~ '^[0-9]{5,12}$'
  order by t.asked nulls first limit 20 loop
 begin
  if r.req is not null then
   select case when status_code=200 and r.asked>now()-interval '28 seconds' then content::jsonb end
    into j from net._http_response where id=r.req;
   if not found and r.asked>now()-interval '25 seconds' then continue;end if;
   s:=garmin_radar.parse(j,r.eid,r.kick,r.home,r.away);
   label:=case when s is null then 'Dati non verificati' when s->>'status'='FT' then 'Finale'
    when s->>'status'='HT' then 'Intervallo'
    when not (s ?& array['homeStats','awayStats']) then 'Statistiche incomplete'
    when (s#>>'{homeStats,redCards}')::int+(s#>>'{awayStats,redCards}')::int>0 then 'Espulsione'
    else 'In corso' end;
   if label<>'In corso' or r.asked-r.last_ok>interval '80 seconds' or
    r.sample->'status'<>s->'status' or r.sample->'home'<>s->'home' or r.sample->'away'<>s->'away'
    or (s->>'minute')::int < (r.sample->>'minute')::int
    or exists(select from unnest(array['homeStats','awayStats']) side cross join unnest(array['totalShots','shotsOnTarget']) stat
     where (s->side->>stat)::int<(r.sample->side->>stat)::int)
   then delete from garmin_radar.window_b where uid=r.uid and eid=r.eid; end if;
   update garmin_radar.tracks set req=null,state=label,seen=now(),sample=s,
    last_ok=case when s is not null then r.asked else last_ok end,
    samples=samples+case when label='In corso' then 1 else 0 end,
    final_score=case when label='Finale' then array[(s->>'home')::int,(s->>'away')::int] end
    where uid=r.uid and eid=r.eid;
   if label='Finale' then continue;end if;
   if label='In corso' and r.signal is null then
    select w.s into x from garmin_radar.window_b w where w.uid=r.uid and w.eid=r.eid
     and w.at_time between r.asked-interval '650 seconds' and r.asked-interval '550 seconds'
     order by abs(extract(epoch from (r.asked-w.at_time))-600) limit 1;
    insert into garmin_radar.window_b values (r.uid,r.eid,r.asked,s);
    sig:=garmin_radar.pressure(x,s);
    if sig is not null then
     update garmin_radar.tracks set signal=sig||jsonb_build_object('at',r.asked) where uid=r.uid and eid=r.eid;
     if exists(select from garmin_radar.prefs where uid=r.uid and bell) and
      exists(select from public.push_iscrizioni where user_id=r.uid) and
      (select count(*) from garmin_radar.tracks where uid=r.uid and pushed>=date_trunc('day',now(),'Europe/Rome'))<3 then
      team:=case when sig->>'side'='home' then r.home else r.away end;
      begin
       insert into public.notifiche(user_id,titolo,testo,vista,tag,origine)
        values(r.uid,'Radar · SHADOW · '||(s->>'minute')||'′',
         r.home||' – '||r.away||' '||(s->>'home')||'–'||(s->>'away')||'. '||team||', '||
         (sig->>'shots')||' tiri, '||(sig->>'target')||' in porta in circa 10 min. Solo simulazione.',
         'radar','radar-'||floor(extract(epoch from r.asked))::bigint||'-'||r.eid,'radar-b1');
       update garmin_radar.tracks set pushed=now() where uid=r.uid and eid=r.eid;
      exception when others then raise warning 'Radar push: %',sqlstate; end;
     end if;
    end if;
   end if;
  end if;
  if r.asked is null or now()-r.asked>=interval '29 seconds' then
   update garmin_radar.tracks set asked=now(),req=net.http_get(
    'https://site.api.espn.com/apis/site/v2/sports/soccer/'||r.sport||'/summary?event='||r.eid,
    timeout_milliseconds:=8000) where uid=r.uid and eid=r.eid;
  end if;
 exception when others then
  update garmin_radar.tracks set state='Errore di lettura',req=null,sample=null where uid=r.uid and eid=r.eid;
  delete from garmin_radar.window_b where uid=r.uid and eid=r.eid;
  raise warning 'Radar: %',sqlstate;
 end;
 end loop;
end $$;

create function public.radar125(bell_on boolean default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d date:=(now() at time zone 'Europe/Rome')::date;
begin
 if not exists(select from garmin_monitor.owner where uid=u) then raise exception 'Accesso Garmin richiesto';end if;
 if bell_on is not null then
  insert into garmin_radar.prefs values (u,bell_on) on conflict(uid) do update set bell=excluded.bell;
 end if;
 return jsonb_build_object(
 'day',d,'now',now(),'bell',exists(select from garmin_radar.prefs where uid=u and bell),
 'device',exists(select from public.push_iscrizioni where user_id=u),
 'count',(select count(*) from garmin_radar.tracks where uid=u and samples>0 and final_score is not null),
 'games',(select coalesce(jsonb_agg(to_jsonb(a) order by a.kick desc),'[]'::jsonb) from (
 select g.eid,g.home,g.away,g.kick,g.info->'watch' watch,t.last_ok,t.state,t.sample,t.signal,t.samples,t.final_score,t.pushed
 from garmin_monitor.games g left join garmin_radar.tracks t using(uid,eid)
 where g.uid=u and (t.uid is not null or (jsonb_array_length(g.info->'watch')>0 and g.kick>=date_trunc('day',now(),'Europe/Rome')))
 order by g.kick desc limit 300) a));
end $$;
revoke all on all functions in schema garmin_radar from public,anon,authenticated;
revoke all on function public.radar125(boolean) from public,anon;
grant execute on function public.radar125(boolean) to authenticated;
select cron.schedule('garmin-radar-b1','15 seconds','select garmin_radar.tick()');
