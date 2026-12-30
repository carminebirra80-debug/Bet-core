-- Private xG ingestion. Derive the new authenticated request routine inside
-- Postgres from the existing trusted routine; never export the bearer credential.
DO $migration$
DECLARE src text;
BEGIN
  src:=pg_get_functiondef('garmin_xg.fetch_batch(integer,integer,text)'::regprocedure);
  IF strpos(src,'fetch_batch(yr integer, off integer, lid text DEFAULT NULL::text)')=0
     OR strpos(src,'jsonb_build_object(''season'',yr::text||''/''||(yr+1)::text,''offset'',off,''leagueId'',lid)')=0 THEN
    RAISE EXCEPTION 'Existing request routine signature differs; review before migration';
  END IF;
  src:=replace(src,'fetch_batch(yr integer, off integer, lid text DEFAULT NULL::text)',
    'fetch_incremental(yr integer, off integer, lid text, known jsonb)');
  src:=replace(src,'jsonb_build_object(''season'',yr::text||''/''||(yr+1)::text,''offset'',off,''leagueId'',lid)',
    'jsonb_build_object(''season'',yr::text||''/''||(yr+1)::text,''offset'',off,''leagueId'',lid,''knownIds'',known)');
  EXECUTE src;
END $migration$;
REVOKE ALL ON FUNCTION garmin_xg.fetch_incremental(integer,integer,text,jsonb) FROM PUBLIC, anon, authenticated;
CREATE TABLE garmin_xg.sync_leagues (
  league_id text PRIMARY KEY, league text NOT NULL UNIQUE, enabled boolean NOT NULL DEFAULT true
);
ALTER TABLE garmin_xg.sync_leagues ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON garmin_xg.sync_leagues FROM PUBLIC, anon, authenticated;
INSERT INTO garmin_xg.sync_leagues (league_id,league) VALUES
 ('l_4WFCIZ','Premier League'),('l_0ALvwF','Serie A'),('l_4QexZg','Liga Portugal');
CREATE TABLE garmin_xg.sync_requests (
  request_id bigint PRIMARY KEY, league_id text NOT NULL REFERENCES garmin_xg.sync_leagues(league_id),
  season text NOT NULL, day date NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
  known_count integer NOT NULL CHECK(known_count>=0),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','complete','partial','failed')),
  completed_at timestamptz, provider_total integer, imported integer NOT NULL DEFAULT 0,
  remaining integer, details jsonb, next_try_at timestamptz
);
ALTER TABLE garmin_xg.sync_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON garmin_xg.sync_requests FROM PUBLIC, anon, authenticated;
CREATE INDEX sync_requests_league_day_idx ON garmin_xg.sync_requests(league_id,day,requested_at DESC);
CREATE UNIQUE INDEX sync_requests_one_pending_idx ON garmin_xg.sync_requests(league_id) WHERE status='pending';

CREATE FUNCTION garmin_xg.sync_tick() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE
  day_rome date := (now() AT TIME ZONE 'Europe/Rome')::date;
  yr int := extract(year from day_rome)::int - CASE WHEN extract(month from day_rome)<7 THEN 1 ELSE 0 END;
  season_now text := yr::text||'/'||(yr+1)::text;
  rec record; cfg record; reply record; p jsonb; good jsonb; errors jsonb; invalid int; retry_ms numeric;
  known jsonb; prior record; n int; rid bigint; did jsonb:='[]'::jsonb;
BEGIN
  IF NOT pg_try_advisory_xact_lock(6043302026) THEN RETURN jsonb_build_object('status','already_running'); END IF;
  FOR rec IN SELECT q.*,l.league FROM garmin_xg.sync_requests q JOIN garmin_xg.sync_leagues l USING(league_id) WHERE q.status='pending' LOOP
    SELECT id,status_code,timed_out,error_msg,content,created INTO reply FROM net._http_response WHERE id=rec.request_id;
    IF NOT FOUND THEN
      IF rec.requested_at < now()-interval '10 minutes' THEN
        UPDATE garmin_xg.sync_requests SET status='failed',completed_at=now(),details=jsonb_build_object('error','response_timeout'),next_try_at=now()+interval '10 minutes' WHERE request_id=rec.request_id;
      END IF;
      CONTINUE;
    END IF;
    BEGIN
      p:=reply.content::jsonb;
      IF coalesce(reply.status_code,0)<>200 OR coalesce(reply.timed_out,false) OR p IS NULL OR p ? 'error' THEN
        retry_ms:=CASE WHEN (p#>>'{error,retryMs}') ~ '^[0-9]+$' THEN (p#>>'{error,retryMs}')::numeric ELSE 0 END;
        UPDATE garmin_xg.sync_requests SET status='failed',completed_at=now(),
          details=jsonb_build_object('http',reply.status_code,'timeout',reply.timed_out,'stage',p->'stage','error',p->'error','quota',p->'quota'),
          next_try_at=now()+greatest(interval '10 minutes',least(retry_ms,86400000)*interval '1 millisecond') WHERE request_id=rec.request_id;
        CONTINUE;
      END IF;
      IF p->>'leagueId' IS DISTINCT FROM rec.league_id OR p->>'league' IS DISTINCT FROM rec.league OR p->>'season' IS DISTINCT FROM rec.season
        OR p->>'version' IS DISTINCT FROM '9' OR p->>'offset' IS DISTINCT FROM '0'
        OR jsonb_typeof(p->'rows') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'errors') IS DISTINCT FROM 'array'
        OR NOT coalesce((p->>'total')~'^[0-9]+$' AND (p->>'eligible')~'^[0-9]+$' AND (p->>'remaining')~'^[0-9]+$',false)
        OR (p->>'total')::int-(p->>'eligible')::int<>rec.known_count
        OR jsonb_array_length(p->'rows')>32 OR jsonb_array_length(p->'rows')<>(SELECT count(DISTINCT r->>0) FROM jsonb_array_elements(p->'rows') r)
      THEN RAISE EXCEPTION 'inconsistent response identity or counts'; END IF;
      SELECT coalesce(jsonb_agg(r),'[]'::jsonb) INTO good
      FROM jsonb_array_elements(p->'rows') r
      WHERE CASE WHEN jsonb_typeof(r)='array' AND jsonb_array_length(r)=9
          AND jsonb_typeof(r->4)='number' AND jsonb_typeof(r->5)='number'
          AND jsonb_typeof(r->6)='number' AND jsonb_typeof(r->7)='number' AND jsonb_typeof(r->8)='number'
          AND (r->>1)~'^20[0-9]{2}-[0-9]{2}-[0-9]{2}T'
        THEN (r->>0)~'^m_[A-Za-z0-9]+$' AND (r->>1)::timestamptz<now() AND r->>2<>r->>3
          AND (r->>4)~'^[0-9]+$' AND (r->>5)~'^[0-9]+$' AND (r->>8)~'^[1-9][0-9]*$'
          AND (r->>6)::numeric>=0 AND (r->>7)::numeric>=0
          AND (r->>6)::numeric+(r->>7)::numeric<=(r->>8)::numeric+0.0001
        ELSE false END;
      errors:=p->'errors'; invalid:=jsonb_array_length(p->'rows')-jsonb_array_length(good);
      IF invalid<>jsonb_array_length(errors)
        OR (p->>'remaining')::int<>(p->>'eligible')::int-jsonb_array_length(good)
        OR EXISTS(SELECT 1 FROM jsonb_array_elements(good) r JOIN garmin_xg.history h ON h.league=rec.league AND h.row_data->>0=r->>0 AND h.season=rec.season)
        OR EXISTS(SELECT 1 FROM jsonb_array_elements(errors) e WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'rows') r WHERE r->>0=e->>'id' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(good) g WHERE g->>0=r->>0)))
      THEN RAISE EXCEPTION 'inconsistent validated rows or errors'; END IF;
      IF jsonb_array_length(good)>0 THEN
        INSERT INTO garmin_xg.batches(request_id,fetched,payload)
        VALUES(rec.request_id,reply.created,p||jsonb_build_object('rows',good,'validated',true,'source','PitchAPI'))
        ON CONFLICT(request_id) DO NOTHING;
      END IF;
      SELECT coalesce(max(CASE WHEN e->>'retryMs'~'^[0-9]+$' THEN (e->>'retryMs')::numeric ELSE 0 END),0) INTO retry_ms FROM jsonb_array_elements(errors) e;
      UPDATE garmin_xg.sync_requests SET status=CASE WHEN (p->>'remaining')::int=0 THEN 'complete' ELSE 'partial' END,
        completed_at=now(),provider_total=(p->>'total')::int,imported=jsonb_array_length(good),remaining=(p->>'remaining')::int,
        details=jsonb_build_object('errors',errors,'quota',p->'quota'),
        next_try_at=now()+greatest(interval '10 minutes',least(retry_ms,86400000)*interval '1 millisecond') WHERE request_id=rec.request_id;
      did:=did||jsonb_build_array(jsonb_build_object('league',rec.league,'imported',jsonb_array_length(good),'remaining',p->>'remaining'));
    EXCEPTION WHEN OTHERS THEN
      UPDATE garmin_xg.sync_requests SET status='failed',completed_at=now(),details=jsonb_build_object('error','validation_failed','sqlstate',SQLSTATE),next_try_at=now()+interval '10 minutes' WHERE request_id=rec.request_id;
    END;
  END LOOP;
  FOR cfg IN SELECT * FROM garmin_xg.sync_leagues WHERE enabled LOOP
    IF EXISTS(SELECT 1 FROM garmin_xg.sync_requests WHERE league_id=cfg.league_id AND status='pending') THEN CONTINUE; END IF;
    SELECT count(*) INTO n FROM garmin_xg.sync_requests WHERE league_id=cfg.league_id AND day=day_rome;
    IF n>=8 THEN CONTINUE; END IF;
    SELECT status,next_try_at,day INTO prior FROM garmin_xg.sync_requests WHERE league_id=cfg.league_id ORDER BY requested_at DESC,request_id DESC LIMIT 1;
    IF FOUND AND ((prior.day=day_rome AND prior.status='complete') OR prior.next_try_at>now()) THEN CONTINUE; END IF;
    SELECT coalesce(jsonb_agg(row_data->>0 ORDER BY row_data->>0),'[]'::jsonb) INTO known FROM garmin_xg.history
      WHERE league=cfg.league AND season=season_now AND jsonb_typeof(row_data->6)='number' AND jsonb_typeof(row_data->7)='number';
    rid:=garmin_xg.fetch_incremental(yr,0,cfg.league_id,known);
    IF rid IS NULL THEN RAISE EXCEPTION 'missing internal request configuration'; END IF;
    INSERT INTO garmin_xg.sync_requests(request_id,league_id,season,day,known_count) VALUES(rid,cfg.league_id,season_now,day_rome,jsonb_array_length(known));
    did:=did||jsonb_build_array(jsonb_build_object('league',cfg.league,'queued',rid,'known',jsonb_array_length(known)));
  END LOOP;
  RETURN did;
END $fn$;
REVOKE ALL ON FUNCTION garmin_xg.sync_tick() FROM PUBLIC, anon, authenticated;
-- Daily UTC 04:00-07:50, checks only enqueue if new work is due.
SELECT cron.schedule('garmin-xg-incremental','*/10 4-7 * * *','select garmin_xg.sync_tick()');
