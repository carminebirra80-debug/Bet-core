-- 13/12/2026 (v4.77): origine Muse 2027. Già applicata sul database.
alter table public.picks drop constraint if exists picks_origine_check;
alter table public.picks add constraint picks_origine_check
  check (origine in ('VEGGENTE','BET_CORE','LIBERA','CODICI','OKP','BETCORE_2027','MUSE_2027'));
