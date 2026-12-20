# Garmin Bet · Dixon-Coles 5.1 in simulazione

**Prima verifica del 20 dicembre 2026.** La candidata da seguire in parallelo è **5.1B**. Aggiunge le due stagioni precedenti mantenendo il dimezzamento del peso dei risultati ogni 180 giorni. Nel confronto storico ha avuto l'errore medio più basso in tutti e tre i mercati. L'evidenza è più chiara su 1X2 e Over/Under 2,5. Sul Goal resta incerta.

Il test è esplorativo e non comporta modifiche alla 5.0, all'app, al database o alle regole di gioco. Nessuna puntata e nessun automatismo.

## Che cosa cambia

| Variante | Dati di allenamento | Dimezzamento |
|---|---|---|
| 5.0 di riferimento | Stagione in corso fino al blocco | 180 giorni |
| 5.1A | Stessa finestra | 90 giorni |
| 5.1B | Stagione in corso e due precedenti | 180 giorni |
| 5.1AB | Stagione in corso e due precedenti | 90 giorni |

La finestra della 5.0 è una convenzione per questo confronto. Il motore 5.0 utilizza lo storico fornito, che oggi comprendeva solo i risultati disponibili dal 16 ottobre. Qui si confrontano differenti scelte di storico e pesi, mantenendo la formula Dixon-Coles. Dimezzare il periodo a 90 giorni ha peggiorato la log loss 1X2 sia con lo storico breve sia con quello esteso.

## Risultati sulle stesse 2.674 gare

La log loss penalizza in particolare le previsioni molto sicure che sbagliano. Un valore più basso indica probabilità migliori. L'intervallo riguarda la differenza tra 5.1B e 5.0. Valori sotto zero favoriscono 5.1B.

| Mercato | 5.0 | 5.1A | 5.1B | 5.1AB | Intervallo 95% della differenza B − 5.0 |
|---|---:|---:|---:|---:|---:|
| 1X2 | 0,98861 | 0,99095 | **0,97749** | 0,98283 | −0,0163 a −0,0061 |
| Goal/No Goal | 0,68860 | 0,68859 | **0,68470** | 0,68591 | −0,0080 a +0,0001 |
| Over/Under 2,5 | 0,68522 | 0,68462 | **0,67089** | 0,67602 | −0,0197 a −0,0088 |

Per contare gli esiti corretti si prende il segno con la probabilità più alta per ogni gara. Per i mercati a due esiti si usa il 50%. Il Brier misura l'errore quadratico medio delle probabilità, sommato sui tre segni per 1X2. Anche in questo caso è preferibile un valore basso.

| Mercato | Esiti corretti 5.0 | Esiti corretti 5.1B | Brier 5.0 | Brier 5.1B |
|---|---:|---:|---:|---:|
| 1X2 | 1.373 (51,35%) | 1.398 (52,28%) | 0,58928 | 0,58187 |
| Goal/No Goal | 1.485 (55,53%) | 1.497 (55,98%) | 0,24753 | 0,24576 |
| Over/Under 2,5 | 1.561 (58,38%) | 1.596 (59,69%) | 0,24507 | 0,23888 |

### Come leggere il 57% sul Goal

Tra le stime dal 55% incluso al 60% escluso, la 5.1B ha previsto in media il **57,36%**. Entrambe le squadre hanno segnato in **264 partite su 461**, il **57,27%**. L'intervallo al 95% per la frequenza osservata va dal 53,25% al 61,49%. Per la 5.0 la media era del 57,47% e il Goal è uscito in 262 gare su 420 (62,38%). Ogni modello assegna alla fascia partite diverse. Il confronto diretto fra i modelli vale sulla tabella completa.

È una verifica esplorativa di calibrazione. Un 57% è una stima con ampio margine di errore sul singolo evento. La frequenza nella sola fascia portoghese della 5.1B è 28 su 49, troppo poco per una conclusione locale.

### Controllo per campionato e periodo

Le colonne mostrano la log loss della 5.0 e della 5.1B in quest'ordine.

| Campionato | Gare | 1X2 | Goal/No Goal | Over/Under 2,5 |
|---|---:|---:|---:|---:|
| Bundesliga | 522 | 1,0203 → 1,0133 | 0,6666 → 0,6651 | 0,6680 → 0,6568 |
| Premier League | 651 | 0,9817 → 0,9698 | 0,6801 → 0,6797 | 0,6810 → 0,6718 |
| Liga | 649 | 0,9843 → 0,9763 | 0,6934 → 0,6902 | 0,6869 → 0,6728 |
| Serie A | 330 | 0,9953 → 0,9838 | 0,7032 → 0,6939 | 0,7020 → 0,6758 |
| Primeira Liga | 522 | 0,9666 → 0,9488 | 0,7060 → 0,6980 | 0,6950 → 0,6784 |
| 2023/24 | 1.494 | 0,9746 → 0,9658 | 0,6835 → 0,6809 | 0,6834 → 0,6704 |
| 2024/25 | 1.180 | 1,0064 → 0,9923 | 0,6951 → 0,6895 | 0,6875 → 0,6715 |

Le due righe per stagione raggruppano le stesse gare. La composizione dei campionati varia tra le stagioni.

## Protocollo e limiti

- Archivio [OpenFootball, revisione verificata](https://github.com/openfootball/football.json/tree/254520874b77d916d77ce64888e7889963b4efc6). Sono stati controllati 20 file, dal 2021/22 al 2024/25. Le prime due stagioni servono solo come storico. Sei varianti di nomi portoghesi sono state uniformate.
- Delle 3.504 gare in calendario nei due anni di verifica, sono state escluse le 380 della Serie A 2024/25 per dieci risultati mancanti e altre 450 senza confronto completo fra le quattro varianti. Minimo tecnico di cinque gare per squadra. Le stime si ricalcolano per campionato prima di ogni data.
- È una ricostruzione storica. L'archivio riporta le date delle partite senza garantire quando ogni risultato è stato pubblicato o corretto. Per prudenza, a ogni data si escludono sia quel giorno sia il giorno precedente. Le date convenzionali del replay non vanno usate come registrazioni reali prepartita.
- Il controllo della formula, separato dal test storico, ha usato 486 risultati FT dell'archivio ESPN di BET CORE e 18 previsioni 1X2 della 5.0 salvate il 20 dicembre. Scarto massimo inferiore a 0,0001 punti percentuali con il gradiente analitico. Alcune righe della cache sono state aggiornate dopo il blocco originale. Il controllo verifica la parità numerica e non conta come nuova previsione.
- Intervalli esplorativi con 2.000 ricampionamenti di date intere, seme 51. Non correggono per confronti multipli o correlazione tra date. La scelta della candidata è avvenuta guardando questi dati e richiede una verifica su nuove gare.
- Mancano serie allineate di quote prepartita, xG e assenze con orario di disponibilità. Nessuna conclusione sulla redditività o sul vantaggio rispetto ai bookmaker. Per la prossima verifica tenere fissa la 5.1B, salvare entrambe le versioni prima della partita e confrontarle con mercati completi privati del margine. Validare separatamente xG e assenze prima di considerarli come variabili.

## Riproduzione

Usare Python 3.11 o successivo con NumPy e SciPy. Per questa esecuzione sono stati usati NumPy 2.3.5 e SciPy 1.17.0. La cartella indicata nel comando deve contenere il repository OpenFootball alla revisione indicata, con percorsi come `2023-24/pt.1.json`.

```bash
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python3 analytics/dixon_replay.py /percorso/football.json > scores.json
python3 tests/dixon-shadow.test.py
```

Il JSON prodotto include i risultati per stagione e campionato, le esclusioni e la calibrazione per decili. Per 1X2 la calibrazione riguarda il segno più probabile, negli altri due casi riguarda il Goal e l'Over.

Per una simulazione prepartita eseguire `python3 analytics/dixon_shadow.py < input.json`. Il JSON richiede `league`, `season` (anno iniziale intero), `home`, `away`, `kick`, `cut` e `history`. Ogni riga dello storico richiede `id`, `league`, `season`, `home`, `away`, `kick`, `known`, `gh`, `ga`. Usare date ISO con fuso, identità coerenti, reti intere e la disponibilità reale dell'ultimo dato in `known`. Il chiamante deve verificare la completezza degli archivi. Il motore controlla la presenza delle stagioni e il minimo per squadra. Le varianti con storico esteso sono omesse se mancano intere stagioni. Nessun recupero automatico o salvataggio dei dati.
