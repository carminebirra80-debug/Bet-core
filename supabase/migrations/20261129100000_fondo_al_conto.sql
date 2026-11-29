-- 29/11/2026 (v4.69, chiesto da Carmine): nuovo tipo di movimento "fondo" =
-- soldi riportati dal fondo vincite (salvadanaio "Scommesse" su Revolut) al
-- conto in banca. Non tocca le casse dei book; serve al saldo del fondo.
-- Da eseguire in Supabase › SQL Editor PRIMA di aggiornare l'app.
alter table public.versamenti drop constraint versamenti_tipo_movimento_check;
alter table public.versamenti add constraint versamenti_tipo_movimento_check
  check (tipo_movimento = any (array['versamento'::text, 'rettifica'::text, 'prelievo'::text, 'fondo'::text]));

-- I due passaggi dal fondo al conto gia' fatti, letti dall'estratto Revolut:
-- 07/11 10:47 60 € e 14/11 14:22 10 €. Dopo questi il fondo fa 10 €, come su Revolut.
insert into public.versamenti (user_id, legacy_id, data, importo, nota, tipo_movimento, cassa)
select '67f50b6a-bac2-4e51-9f92-7a8fee648293', x.l, x.d::date, x.i, 'Dal fondo al conto', 'fondo', 'PRINCIPALE'
from (values ('revolut:fondo-20261107-1047','2026-11-07',60),('revolut:fondo-20261114-1422','2026-11-14',10)) x(l,d,i)
where not exists (select 1 from public.versamenti v where v.legacy_id = x.l);
