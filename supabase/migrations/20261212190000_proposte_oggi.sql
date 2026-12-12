-- Da giocare oggi (v4.74, 12/12/2026): le giocate del Veggente del giorno
-- (ora italiana) con voto A o B CONCORDE e il raddoppio del giorno, per la
-- scheda "Da giocare oggi" del Live. Sola lettura, solo utenti loggati.
create or replace function public.proposte_oggi()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with g0 as (select (now() at time zone 'Europe/Rome')::date as d),
  gi as (
    select g.id, g.kickoff, g.partita, g.competizione, g.mercato,
      coalesce(g.quota_sportbet, g.quota_rif) as quota, g.voto, g.sezione, g.esito,
      (coalesce(g.cassandra, '') || coalesce(g.cassandra_esito, '') || coalesce(g.note, '')) ilike '%CONCORDE%' as conc,
      (select p.id from public.veggente_proposte_gambe pg join public.veggente_proposte p on p.id = pg.proposta_id
        where pg.giocata_id = g.id and p.tipo = 'RADDOPPIO' order by p.id desc limit 1) as radd
    from public.veggente_giocate g, g0
    where auth.uid() is not null
      and coalesce(g.sport, 'calcio') ilike 'calc%'
      and ((g.kickoff is not null and (g.kickoff at time zone 'Europe/Rome')::date = g0.d)
           or (g.kickoff is null and g.data = g0.d))
  )
  select jsonb_build_object(
    'giorno', (select d from g0),
    'giocate', coalesce((select jsonb_agg(to_jsonb(x) order by x.kickoff nulls last, x.voto)
                         from gi x where x.voto = 'A' or (x.voto = 'B' and x.conc)), '[]'::jsonb),
    'raddoppi', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'quota', p.quota_totale, 'stato', p.stato,
                           'giocato', p.pick_id is not null) order by p.id)
                          from public.veggente_proposte p, g0
                          where p.data = g0.d and p.tipo = 'RADDOPPIO' and auth.uid() is not null), '[]'::jsonb)
  );
$$;
revoke all on function public.proposte_oggi() from public, anon;
grant execute on function public.proposte_oggi() to authenticated;
