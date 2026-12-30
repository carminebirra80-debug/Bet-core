# Garmin Bet 6.0 · protocollo prospettico del 30 dicembre 2026

Il riferimento resta la 5.0. In BET CORE 4.124 il confronto è in Analisi → Avanzate. La Home continua a usare il verdetto ufficiale. Nessuna esposizione e nessuna promozione automatica. Il test inizia da zero. Le gare del 30 dicembre hanno xG successivi al prezzo e sono escluse.

## Come acquisire una giornata

Prima delle quote, per ciascuna lega attiva, fissare l'intero insieme di gare ammissibili. Conservare le omissioni motivate nel rapporto del giorno. Escludere ricostruzioni, dati tardivi, gare già viste e storico non verificato. L'attestazione di indipendenza è responsabilità di chi produce l'analisi. L'app non può rilevare le quote viste fuori dall'app.

Il produttore delle analisi invia tre elenchi JSON separati tramite la funzione Supabase garmin60 con parametri op e batch, nella sessione autenticata del proprietario, oppure tramite Acquisizione tecnica. Non inviare chiavi. Ogni lotto è atomico. Non inviare di nuovo lotti già acquisiti. Per ogni fase usare gli stessi campi league, home, away e kick con fuso ISO e nomi ufficiali dello storico.

1. **freeze**. Prima di aprire quote e pronostici, aggiungere solo blind=true e model del calcolo indipendente. Servono n, campione_minimo di almeno cinque gare, DC e xG con esiti in ordine 1 X 2, GG e over25, più Elo_1X2. Probabilità decimali, mai percentuali. Campione principale fisso di sette mercati. Non mescolarlo con le estensioni opzionali over15 e mg24. Conservare separatamente il dossier F1 e le fonti originali. Attendere conferma della scrittura prima di leggere le quote.
2. **compare**. Dopo aver fissato il verdetto ufficiale 5.0 e il contesto, allegare v5 con il mercato preciso o PASS. Non convertire un dato mancante in PASS. Usare source=Sportium, observed con fuso, prices come oggetto mercato → quota decimale. Mercati supportati 1, X, 2, Goal, No Goal, Over 2,5 e Under 2,5. Allegare pinnacleFair come oggetto mercato → probabilità senza margine da vettore completo, pinAt con fuso. Quotazioni Sportium entro cinque minuti e benchmark entro cinque minuti dalla lettura. Per lo scenario congelato, f1 e f2 valgono ok solo se confermati. Per veggente e cassandra indicare concorde, neutro, discorde o nd. Non equiparare due mercati diversi. Dati mancanti comportano PASS sperimentale. Non cambiare la 5.0 se il formato non supporta la scelta ufficiale. Escludere e documentare il caso.
3. **close**. Registrare source, observed e prices Sportium negli ultimi cinque minuti prima del calcio d'inizio. Nessuna chiusura ricostruita. I risultati vengono cercati alla lettura nel monitor e nello storico xG per corrispondenza esatta di lega, ora e squadre. Rinvii e identità incerte devono restare fuori dal confronto fino a verifica.

## Regola 6.0 e lettura

Fissare prima del prezzo il mercato con la massima probabilità minima fra modelli pertinenti, tutti sopra il 50%. Parità risolta nell'ordine dei mercati sopra. Il minimo è un criterio di ordinamento prudenziale, non una probabilità calibrata. Niente ripiego sul lato opposto. Prezzo superiore a tutte le eque, distanza dal benchmark sotto 10 punti per ciascun modello, F1 e F2 confermati, almeno una fonte editoriale concorde senza dissensi o dati assenti. Queste soglie sperimentali non sono validate. Nessuna ponderazione dei tipster, nessun mercato asiatico in questa prima versione.

Valutare le prime 200 gare concluse comuni in ordine di inizio, compresi i PASS. Confrontare frequenza di selezione, accuratezza, rendimento per unità virtuale, Brier e calibrazione sulle scelte con il medesimo indicatore prudenziale e variazione relativa prezzo iniziale / chiusura meno uno. Rendimento e Brier si riferiscono ai rispettivi sottoinsiemi di selezioni. Mostrare sempre le dimensioni dei campioni e le chiusure disponibili. Nessuna conclusione di superiorità dalla sola redditività. Non modificare la 5.0 al raggiungimento del traguardo.


## Estensione a 14 leghe · 30 dicembre 2026

Il primo confronto rimane su 200 gare. In Analisi → Avanzate → Campionati e traguardi si può estendere la vista alle prime 500, 1.000 o 2.000 gare comuni. La base storica xG e i risultati già noti non incrementano questi contatori. Ogni lega ha un conteggio separato. Non scegliere retroattivamente il traguardo più favorevole.

| Valore league per le importazioni | Paese | Codice ESPN |
|---|---|---|
| Serie A | Italia | ita.1 |
| Serie B | Italia | ita.2 |
| Premier League | Inghilterra | eng.1 |
| Championship | Inghilterra | eng.2 |
| LaLiga | Spagna | esp.1 |
| LaLiga2 | Spagna | esp.2 |
| Bundesliga | Germania | ger.1 |
| 2. Bundesliga | Germania | ger.2 |
| Ligue 1 | Francia | fra.1 |
| Ligue 2 | Francia | fra.2 |
| Liga Portugal | Portogallo | por.1 |
| Eredivisie | Paesi Bassi | ned.1 |
| First Division A | Belgio | bel.1 |
| Super Lig | Turchia | tur.1 |

Il registro in Supabase associa ciascun nome a un identificativo PitchAPI univoco. Le gare concluse possono includere playoff se compresi nella stagione del fornitore. Escludere gli abbinamenti incerti e verificare la fase prima delle stime. Gli esiti si collegano per identità esatta. La sincronizzazione periodica aggiorna lo storico xG. Previsioni congelate, prezzi, contesto e decisioni restano le tre fasi di acquisizione indicate sopra. Nessun aggiornamento automatico della strategia ufficiale.
