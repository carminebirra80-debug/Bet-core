-- Quote di chiusura (v4.73, 12/12/2026).
-- Ogni mattina la funzione chiusure salva, per ogni gamba
-- chiusa del registro del Veggente e delle giocate vere (codici esclusi), la
-- probabilita' equa alla chiusura del mercato (DraftKings via ESPN, senza
-- margine). L'app la mostra in Rendimento > "Contro la quota di chiusura".

create table if not exists public.quote_chiusura (
  fonte text not null check (fonte in ('veggente', 'pick')),
  rif text not null,               -- veggente: id della giocata; pick: "<id>:<indice gamba>"
  data date not null,              -- giorno della partita (ora italiana)
  evento text,
  mercato text,
  quota numeric,                   -- quota presa (Sportbet o di riferimento; per le giocate vere quella della gamba)
  espn_id bigint,
  partita_espn text,
  p_apertura numeric,
  p_chiusura numeric,
  metodo text,                     -- diretto (1X2, doppia chance, Over/Under sulla linea) o modello (Poisson)
  margine numeric,                 -- margine DraftKings sull'1X2 di chiusura
  vinta boolean,                   -- dal risultato ESPN dei 90 minuti
  fonte_quote text,
  stato text not null,             -- ok, non_trovata, non_finita, rinviata, senza_quote, mercato_non_valutabile
  aggiornato timestamptz not null default now(),
  primary key (fonte, rif)
);
create index if not exists quote_chiusura_data on public.quote_chiusura (data);
alter table public.quote_chiusura enable row level security;
comment on table public.quote_chiusura is
  'BET CORE: probabilita'' equa di ogni gamba alla chiusura del mercato (DraftKings via ESPN). Scrive solo la funzione chiusure; l''app legge con chiusure_riepilogo().';

-- Riepilogo per l'app: metodo del Veggente (A e B) e giocate vere per origine.
create or replace function public.chiusure_riepilogo(dal date default '2026-11-01')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with v as (
    select q.*, g.voto,
      (coalesce(g.cassandra, '') || coalesce(g.cassandra_esito, '') || coalesce(g.note, '')) ilike '%CONCORDE%' as conc,
      exists (select 1 from public.veggente_proposte_gambe pg join public.veggente_proposte p on p.id = pg.proposta_id
              where pg.giocata_id = g.id and p.tipo = 'RADDOPPIO') as radd
    from public.quote_chiusura q
    join public.veggente_giocate g on q.fonte = 'veggente' and g.id = q.rif::bigint
    where q.stato = 'ok' and q.data >= dal and g.voto in ('A', 'B') and auth.uid() is not null
  ), p as (
    select q.*, k.origine
    from public.quote_chiusura q
    join public.picks k on q.fonte = 'pick' and k.id = split_part(q.rif, ':', 1)::uuid
    where q.stato = 'ok' and q.data >= dal and k.user_id = auth.uid()
  ), righe as (
    select 'metodo' s, 1 o, 'A e B' g, vinta, p_chiusura pc, p_apertura pa, quota, metodo from v
    union all select 'metodo', 2, 'A', vinta, p_chiusura, p_apertura, quota, metodo from v where voto = 'A'
    union all select 'metodo', 3, 'A CONCORDE', vinta, p_chiusura, p_apertura, quota, metodo from v where voto = 'A' and conc
    union all select 'metodo', 4, 'B', vinta, p_chiusura, p_apertura, quota, metodo from v where voto = 'B'
    union all select 'metodo', 5, 'Gambe dei raddoppi', vinta, p_chiusura, p_apertura, quota, metodo from v where radd
    union all select 'giocate', 10, case origine when 'BETCORE_2027' then 'BET CORE 2027' when 'VEGGENTE' then 'Veggente'
      when 'OKP' then 'OKP' when 'LIBERA' then 'Libera' else coalesce(origine, 'Altre') end,
      vinta, p_chiusura, p_apertura, quota, metodo from p
  )
  select coalesce(jsonb_agg(x order by x.o, x.gruppo), '[]'::jsonb) from (
    select s as sezione, min(o) as o, g as gruppo, count(*) as n,
      count(*) filter (where vinta) as vinte, round(sum(pc), 1) as attese,
      round((avg(quota * pc - 1) filter (where quota > 1)) * 100, 1) as clv,
      count(*) filter (where quota > 1) as n_clv,
      count(*) filter (where metodo = 'diretto' and pa is not null and pc > pa + 0.001) as verso,
      count(*) filter (where metodo = 'diretto' and pa is not null) as n_dir
    from righe where vinta is not null group by s, g
  ) x;
$$;
revoke all on function public.chiusure_riepilogo(date) from public, anon;
grant execute on function public.chiusure_riepilogo(date) to authenticated;

-- Ogni mattina alle 06:17 ora italiana (05:17 UTC): le gambe dei 7 giorni prima.
select cron.unschedule('quote-chiusura') where exists (select 1 from cron.job where jobname = 'quote-chiusura');
select cron.schedule('quote-chiusura', '17 5 * * *', $job$
  select net.http_post(
    url := 'https://sfcqxlerijeptejryruk.supabase.co/functions/v1/chiusure?giorni=7',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-live-prova', (select decrypted_secret from vault.decrypted_secrets where name = 'live_prova' limit 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$job$);
