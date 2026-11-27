# Audit funzionale di MediaPlanner Pro

Data: 26 novembre 2026. Branch: `fix/functional-pass` (partito da `main` a `62b51f8`, nessun push).
Motore verificato: quello attivo di default (`placeholder` 0.1.0). Niente di quanto scritto qui è preso dai documenti: tutto viene dall'app in esecuzione in locale e dal codice.

## 1. Sintesi

- **I controlli dell'interfaccia in gran parte funzionano.** Budget, slider, lock, interruttori, tab, salvataggio progetti, share link ed export hanno un effetto reale e persistente.
- **Il problema vero sono i numeri: sono incoerenti tra loro.** La stessa schermata dice che il piano perde quasi tutto il budget ogni mese e che si ripaga in 4-6 mesi. Le due cose non possono essere vere insieme.
- **La causa principale è una sola.** Il "valore giocatore" è usato in due modi incompatibili: come valore a vita di un FTD (per ROAS e valore proiettato) e come base mensile di gioco (per GGR, bonus, NGR). Nello scenario A il primo uso dà 200 € per FTD, il secondo ne implica 8,27 €.
- **I test automatici passano tutti**, quindi non misurano questa incoerenza: verificano che il motore sia stabile, non che i numeri abbiano senso.
- **Ho corretto solo due difetti**, quelli che non cambiano alcun numero. Gli altri cambiano cifre visibili o richiedono una scelta di prodotto: sono elencati nella sezione 7 e aspettano una tua decisione.

## 2. Passo 1: esito dei controlli esistenti

| Controllo | Comando | Esito |
|---|---|---|
| Type-check | `npx tsc -b --noEmit` | Passa |
| Lint | `npm run lint` | Passa, 0 avvisi |
| Unit test | `npm run test:run` | Passa: 131 file, 3185 test (3186 dopo le correzioni) |
| Build | `npm run build` | Passa (avviso sui chunk oltre 500 kB, non bloccante) |
| E2E su dev server | `npm run test:e2e` | 23 su 23 passano, ma solo con la modifica descritta sotto |
| E2E su build di produzione | `npm run test:e2e:prod` | 7 su 7 passano, stessa nota |

Nota sull'E2E: così com'è, su questa macchina fallisce 23 su 23. Playwright 1.58.2 (quello installato dal progetto) non supporta Ubuntu 26.04 e non trova il suo browser. Non è un difetto dell'app. Ho fatto girare le stesse suite con Google Chrome di sistema, tramite una config temporanea fuori dal repository. La CI su GitHub usa Ubuntu 24.04 e non dovrebbe avere il problema, ma non l'ho verificato.

## 3. Cosa funzionava

Ogni riga è stata provata nel browser, registrando lo stato del piano prima e dopo l'azione.

| Area | Controllo | Esito |
|---|---|---|
| Landing | "Start free", "Sign in", link legali | Reali |
| QuickStart | Industria, budget rapidi, obiettivo, mercati, anteprima, "Build my plan" | Reali: il piano arriva su `/app` con gli stessi numeri dell'anteprima |
| Barra KPI | Modifica del budget mensile | Reale. Rifiuta testo e zero |
| Overview | Slider per canale | Reali: gli altri canali si riadattano, quelli bloccati restano fermi |
| Overview | Lock, interruttore on/off | Reali |
| Overview | Vista categoria/canale, gruppi a fisarmonica | Reali (solo visualizzazione) |
| Overview | "Reallocate 20%", "Auto-Fix" | Reali |
| Channels | Ordinamento colonne, slider di riga, lock, interruttore | Reali |
| Channels | Editor canale: prezzo, modello d'acquisto, famiglia | Reali, con la riserva indicata in 4.9 |
| Assumptions | Moltiplicatore di spesa, target CPA e ROAS, 5 tassi del modello ricavi | Reali: GGR, bonus e NGR si aggiornano |
| Assumptions | "Auto-Fix Allocations", "Reset" (con conferma) | Reali |
| Timeline | 9 curve di distribuzione, soft launch, durata, budget del singolo mese | Reali |
| Scenarios | 6 strategie rapide, "Optimize Scenario", "Make 100%" | Agiscono davvero, con le riserve in 4.7 e 4.8 |
| Markets | Slider dei tier, rimozione mercato, "Clear All" | Reali |
| What-if | Curva di decadimento, LTV osservato M1/M3/M6, stress test, sandbox, collapse | Reali |
| Chat AI | Invio, applicazione delle modifiche, riepilogo prima/dopo, "Undo AI change", nuova conversazione, nascondi | Reali, provati con una risposta AI simulata (vedi sezione 8) |
| Progetti | Salva, carica (con conferma), persistenza dopo ricarica | Reali |
| Export (utente pagante) | PDF, CSV, JSON, Excel | Tutti scaricano un file. Ho letto solo il CSV: i valori coincidono con lo schermo |
| Share link | Creazione, copia negli appunti, pagina `/p/<id>` da visitatore non loggato | Reali. Un id inesistente mostra "Plan not found" |
| Report | `/report` con esportazione PDF | Reale per l'utente pagante, bloccata con messaggio per l'utente free |

Per i tre scenari del Passo 3, le formule per modello d'acquisto sono corrette: **CPM, CPC, CPA, RevShare, Hybrid, FlatFee e Retainer coincidono con il calcolo a mano** su spesa, FTD, costo per FTD, valore e ROAS (scenario A: tutte le righe per canale coincidono). Anche allocazione e ripartizione tra canali fissi e variabili sono corrette.

## 4. Cosa era rotto e perché

### 4.1 Il "valore giocatore" ha due significati incompatibili (causa principale)

- **Cosa rappresenta.** Il valore a vita di un FTD è quanto un nuovo depositante rende in totale. L'NGR mensile è quanto rende in un mese, dopo i bonus.
- **Cosa fa l'app.** Usa lo stesso numero per entrambe le cose:
  - valore a vita = FTD × valore giocatore (`src/types/channel.ts:267`);
  - GGR mensile = giocatori attivi × valore giocatore × turnover × margine (`src/lib/igaming-revenue-model.ts:142`).
- **Conseguenza, scenario A.** Valore a vita per FTD: 200 €. NGR del primo mese per FTD: 200 × 1 × 0,035 × 0,65 = 4,55 €. Con retention mensile del 45%, l'NGR di tutta la vita è 4,55 / (1 − 0,45) = 8,27 €. I due numeri differiscono di 24 volte.
- **Cosa vede l'utente.** "Lifetime ROAS 2,18x" e, accanto, "Net / month −28.511 €" su 30.000 € di budget. Ogni piano iGaming appare in perdita quasi totale al mese 1 e contemporaneamente redditizio a vita.

### 4.2 Tre definizioni di payback, tre risposte

| Dove | Formula | Scenario A |
|---|---|---|
| Overview, Report, pagina condivisa | Mese in cui una curva che parte da 15% del valore giocatore al mese supera il costo per FTD (`src/lib/ltv-model.ts:141`) | Mese 4 |
| Tab Channels, colonna "Payback (mo)" | Costo per FTD / (NGR per giocatore × retention) (`src/engine/placeholder-engine.ts:34`) | Da 27 a 73 mesi secondo il canale |
| Calcolo a mano dal modello ricavi | Mesi di NGR decrescente per ripagare il costo per FTD | Mai: 8,27 € a vita contro 91,65 € di costo |

Nel piano creato dal QuickStart le prime due convivono sullo schermo: "Pays back in month 6" in Overview e "38,1 mo" per Affiliates CPA in Channels.

### 4.3 Il valore a 12 mesi supera il valore a vita

- La curva a 12 mesi parte da una costante fissa, 15% del valore giocatore al mese (`src/lib/ltv-model.ts:141`). Non ho trovato nel codice la fonte di questo 15%.
- Scenario A: 292,87 € a 12 mesi contro 200 € a vita. Scenario C: 303,30 € contro 119,39 €.
- Nel What-if si leggono insieme "LTV:CAC (12 mesi) 2,06x" e "Base 1,37x LTV:CAC".
- La curva inoltre ignora i mercati: nello scenario C il valore per FTD scende a 119 € per il mix di tier, ma la curva resta calcolata su 200 €.

### 4.4 Il GGR ignora i mercati

- Il valore a vita viene scalato per mercato (`src/lib/media-plan/channel-metrics.ts:92` e `:96`).
- GGR, bonus e NGR usano invece il valore giocatore non scalato (`src/engine/placeholder-engine.ts:155`, `src/lib/plan-economics.ts:79`).
- Scenario C (mix di tier 20/30/50): GGR atteso 11.706 €, l'app mostra 19.610 €. Il "Net / month" risulta −69.254 € invece di −74.391 €.

### 4.5 I rendimenti decrescenti alzano il costo dei contratti a CPA

- **Cosa rappresenta.** In un accordo CPA si paga una cifra fissa per ogni FTD: il costo per FTD è il prezzo di contratto.
- **Cosa fa l'app.** Applica il tetto di saturazione a tutti i modelli (`src/types/channel.ts:263`), quindi anche a CPA, RevShare e Hybrid.
- **Scenario B.** CPA di contratto 120 € (102,89 € dopo l'indice di mercato): l'app mostra 150,73 € e 247 FTD invece di 362.
- **Aggravante.** L'editor del canale CPA non mostra il tetto di saturazione, quindi l'utente non può né vederlo né cambiarlo. Nel piano del QuickStart "Affiliates - CPA" ha prezzo 200 € e viene mostrato a 236 €.

### 4.6 La Timeline perde le conversioni di Hybrid e RevShare

- `channelsFromPlanSnapshot` ricava il tasso di conversione dai clic (`src/lib/multi-month/calc.ts:133`). I canali Hybrid e RevShare non hanno clic, quindi nella Timeline valgono zero conversioni pur continuando a spendere.
- Piano del QuickStart: Overview 286 FTD al mese, Timeline 244 a parità di budget. La differenza, 42, è esattamente il canale Hybrid.
- Di conseguenza giocatori attivi, GGR, NGR e profitto della Timeline sono sottostimati. Il commento nel codice dichiara che i totali mensili "riproducono i numeri della dashboard": non è così.

### 4.7 Scenarios: i target ricalcolano il piano a ogni tasto

- Nei campi "Target CPA" e "Target ROAS" della tab Scenarios, ogni carattere digitato riequilibra tutte le allocazioni (`src/components/dashboard/ScenarioSidebar.tsx`, `onChange` dei due campi).
- Scrivere "100" produce tre riequilibri in cascata, con target 1, 10 e 100. Il risultato dipende da come si digita.
- Lo stesso campo nel pannello Assumptions non tocca le allocazioni.

### 4.8 Strategie e Budget Wizard assegnano quote a canali che le ignorano

- I canali a costo fisso spendono il loro canone, qualunque quota ricevano.
- Budget Wizard, "Conservative / Safe": porta SEO al 60%, ma nessun KPI cambia.
- "Maximize ROAS": nel piano di prova il ROAS a vita è sceso da 1,38x a 1,26x. La strategia concentra il budget variabile su Retargeting, molto oltre il suo tetto di saturazione.

### 4.9 Altri difetti verificati

- **Reset lascia numeri fantasma.** Dopo "Reset" il budget è 0 ma la barra mostra "FTDs 90" e "Projected Player Value 9.889 €". Il canale "SEO Content" di ripristino ha canone 0 e traffico 5.000 (`src/lib/media-plan/actions.ts`, `createResetChannels`), e il motore conta le conversioni di un canale fisso anche a costo zero.
- **Cambio di modello nell'editor.** Passando un canale a Flat Fee il traffico resta vuoto: FTD 0, ROAS 0,00x, finché l'utente non lo compila. Nessun avviso lo dice.
- **Budget sotto i costi fissi.** Digitando 1.000 € con 3.475 € di canoni, il budget diventa 3.475 €. Non ho visto un messaggio che lo spieghi.
- **Bear, Base, Bull.** Lo scenario Base è sempre lo 0,5% sotto il valore del piano, per un fattore 0,995 fisso (`src/lib/planning-insights.ts`, `retentionFactor`). Overview: KPI 68.754 €, Base 68.410 €.
- **Interruttore on/off non reversibile.** Spegnere e riaccendere un canale non riporta le quote di partenza.
- **Messaggio fallito nella chat.** Un messaggio a cui l'AI non ha risposto resta nella cronologia e viene rispedito insieme al successivo.

## 5. Cosa ho corretto

Due correzioni, un commit ciascuna. Nessuna cambia un numero del piano.

| Commit | File | Difetto | Correzione |
|---|---|---|---|
| `14f3c8c` | `src/lib/planning-insights.ts`, `src/lib/planning-insights.test.ts` | Ogni canale Hybrid, RevShare, Flat Fee e Retainer generava un falso allarme ("CTR is configured but impressions are missing" e simili). L'allarme occupava la scheda "Efficiency Alert", nascondeva l'allarme vero e finiva negli export | I controlli di integrità valgono solo per i canali comprati a impression o a clic. Aggiunto un test |
| `b28c6bf` | `src/components/dashboard/ScenarioSidebar.tsx` | "Reset All" nella tab Scenarios cancellava budget, canali, mercati e target con un solo clic | Stessa finestra di conferma già usata dal pannello Assumptions e dal menu Setup |

**Segnalazione sul motore.** La prima correzione tocca `getMetricIntegrityIssues`, che il motore di default richiama per compilare la lista degli allarmi. Non modifica formule né cifre: cambia solo quali avvisi compaiono.

Verifica dopo le correzioni, nel browser: la scheda Overview mostra l'allarme reale ("Google Search: Low ROAS at above-average spend" con "Auto-Fix"); "Reset All" chiede conferma e "Cancel" lascia il piano intatto. Type-check, lint, 3186 unit test, build ed entrambe le suite E2E passano.

## 6. I tre scenari: atteso contro app

- **Metodo.** `scripts/functional-audit/hand_calc.py` ricalcola tutto senza importare codice dell'app. `run-engine.ts` passa gli stessi input al motore attivo. Tolleranza 0,5%.
- **Input.** I prezzi dei canali sono ipotesi di lavoro scelte per l'audit, non benchmark. I tassi del modello ricavi sono quelli del preset "Crypto Casino" dell'app: valore giocatore 200, margine 3,5%, bonus 35%, retention 45%, reg→FTD 14%, turnover 1.
- **Risultato.** 145 grandezze confrontate, 109 coincidono, 36 no.
- **Cosa copre.** Tutti e sette i modelli d'acquisto compaiono in almeno uno scenario.

Come leggere la colonna "Atteso":
- Payback "—" significa che il piano non si ripaga mai secondo il modello ricavi.
- "Valore a vita implicito" è l'NGR di tutta la vita di un giocatore dato il tasso di retention; la colonna App riporta il valore per FTD che il piano usa per il ROAS.
- Bear e Bull attesi sono il valore del piano −15% e +15%.

#### Scenario A: lancio guidato dagli affiliati, 30.000 €/mese, mercati Tier 1, senza rendimenti decrescenti

Canali: Affiliates CPA 150 €, RevShare 35%, Hybrid 60 € + 20%, rete pubblicitaria crypto a CPM 4 €, SEO retainer 3.000 €.
45 grandezze: 38 coincidono, 7 no. Tutte le righe per canale coincidono.

| Grandezza | Atteso (a mano) | App | Esito |
|---|---:|---:|---|
| Spesa totale | 30.000 | 30.000 | OK |
| FTD totali | 327,33 | 327,33 | OK |
| Costo per FTD | 91,65 | 91,65 | OK |
| Valore a vita della coorte | 65.466 | 65.466 | OK |
| ROAS a vita | 2,18 | 2,18 | OK |
| Registrazioni | 2.338 | 2.338 | OK |
| GGR mese 1 | 2.291 | 2.291 | OK |
| Bonus mese 1 | 801,96 | 801,96 | OK |
| NGR mese 1 | 1.489 | 1.489 | OK |
| Contribuzione mese 1 | −28.511 | −28.511 | OK |
| Mese di payback | — | 4 | DIFF |
| Valore a vita per FTD implicito nel modello ricavi | 8,27 | 200,00 | DIFF |
| Valore a 12 mesi per FTD (non può superare quello a vita, 200) | 200,00 | 292,87 | DIFF |
| Bear | 55.646 | 55.368 | DIFF |
| Base | 65.466 | 65.138 | −0,5%, al limite della tolleranza |
| Bull | 75.286 | 74.909 | DIFF |

#### Scenario B: crescita su paid media, 150.000 €/mese, Brasile + Giappone, tetti di saturazione, sponsorizzazione streamer

Canali: CPC 2,50 €, CPM 5 €, Affiliates CPA 120 € (tetto 80.000 €), Hybrid 50 € + 25%, streamer a canone fisso 20.000 €, SEO retainer 6.000 €.
50 grandezze: 29 coincidono, 21 no. Quasi tutte le differenze discendono dal canale CPA (punto 4.5).

| Grandezza | Atteso (a mano) | App | Esito |
|---|---:|---:|---|
| Affiliates CPA: FTD | 361,56 | 246,80 | DIFF |
| Affiliates CPA: costo per FTD | 102,89 | 150,73 | DIFF |
| Affiliates CPA: ROAS | 1,71 | 1,17 | DIFF |
| Spesa totale | 150.000 | 150.000 | OK |
| FTD totali | 1.272 | 1.157 | DIFF |
| Costo per FTD | 117,95 | 129,65 | DIFF |
| Valore a vita della coorte | 223.845 | 203.645 | DIFF |
| ROAS a vita | 1,49 | 1,36 | DIFF |
| Registrazioni | 9.084 | 8.264 | DIFF |
| GGR mese 1 | 7.835 | 8.099 | DIFF |
| Bonus mese 1 | 2.742 | 2.835 | DIFF |
| NGR mese 1 | 5.092 | 5.264 | DIFF |
| Contribuzione mese 1 | −144.908 | −144.736 | OK |
| Mese di payback | — | 5 | DIFF |
| Valore a vita per FTD implicito nel modello ricavi | 7,28 | 176,01 | DIFF |
| Valore a 12 mesi per FTD (tetto 176,01) | 176,01 | 288,34 | DIFF |
| Bear | 190.268 | 172.233 | DIFF |
| Base | 223.845 | 202.627 | DIFF |
| Bull | 257.422 | 233.021 | DIFF |

Nota: il GGR dell'app è più alto dell'atteso pur con meno FTD, perché non applica l'indice di mercato (punto 4.4).

#### Scenario C: lancio a RevShare, 75.000 €/mese, tier 20/30/50, moltiplicatore di spesa 1,1, un canale spento

Canali: RevShare 40%, Affiliates CPA 90 €, push a CPM 1,50 €, native a CPC 0,60 €, Meta in pausa, listing a canone fisso 5.000 €.
50 grandezze: 42 coincidono, 8 no. Tutte le righe per canale coincidono.

| Grandezza | Atteso (a mano) | App | Esito |
|---|---:|---:|---|
| Spesa totale | 82.000 | 82.000 | OK |
| FTD totali | 2.801 | 2.801 | OK |
| Costo per FTD | 29,27 | 29,27 | OK |
| Valore a vita della coorte | 334.471 | 334.471 | OK |
| ROAS a vita | 4,08 | 4,08 | OK |
| Registrazioni | 20.010 | 20.010 | OK |
| GGR mese 1 | 11.706 | 19.610 | DIFF |
| Bonus mese 1 | 4.097 | 6.863 | DIFF |
| NGR mese 1 | 7.609 | 12.746 | DIFF |
| Contribuzione mese 1 | −74.391 | −69.254 | DIFF |
| Net / month (KPI) | −74.391 | −69.254 | DIFF |
| Mese di payback | — | 2 | DIFF |
| Valore a vita per FTD implicito nel modello ricavi | 4,94 | 119,39 | DIFF |
| Valore a 12 mesi per FTD (tetto 119,39) | 119,39 | 303,30 | DIFF |
| Bear | 284.300 | 282.879 | −0,5%, entro tolleranza |
| Base | 334.471 | 332.799 | −0,5%, entro tolleranza |
| Bull | 384.642 | 382.719 | −0,5%, entro tolleranza |

Nota: con il moltiplicatore 1,1 la spesa (82.000 €) supera il budget (75.000 €). La casella "Budget / month" continua a mostrare 75.000.

#### Riga di codice responsabile di ogni differenza

| Differenza | Riga |
|---|---|
| Payback del piano | `src/lib/ltv-model.ts:141` (curva da 15% del valore giocatore), contro il modello ricavi in `src/lib/igaming-revenue-model.ts` |
| Payback per canale | `src/engine/placeholder-engine.ts:34` |
| Valore a vita contro modello ricavi | `src/types/channel.ts:267` e `src/lib/igaming-revenue-model.ts:142` usano lo stesso input con due significati |
| Valore a 12 mesi oltre il valore a vita | `src/lib/ltv-model.ts:141` |
| CPA di contratto alterato | `src/types/channel.ts:263` |
| GGR non scalato per mercato | `src/engine/placeholder-engine.ts:155`, `src/lib/plan-economics.ts:79` |
| Bear/Base/Bull −0,5% | `src/lib/planning-insights.ts`, `retentionFactor` in `buildScenarioEnvelope` |
| Timeline senza conversioni Hybrid/RevShare | `src/lib/multi-month/calc.ts:133` |

## 7. Controlli finti, scollegati o incoerenti

Non ho rimosso alcun controllo.

| Controllo | Stato | Dettaglio |
|---|---|---|
| "Scenario Comparison" (tab Scenarios) | Scollegato | Dice "Save at least one scenario", ma legge gli scenari multi-mese, che si salvano solo da `MultiMonthGlobalSettings`, componente non montato in nessuna pagina. Gli scenari salvati lì accanto non lo attivano mai |
| Budget Wizard "Conservative / Safe" | Senza effetto | Nel piano di prova nessun KPI cambia (punto 4.8) |
| Curva "Linear" (Timeline) | Doppione | Dà esattamente lo stesso risultato di "Flat" (`src/lib/multi-month/calc.ts:30`) |
| Selettore valuta | Solo simbolo | EUR → USD cambia "€" in "$" e lascia le cifre identiche: nessuna conversione |
| "Review Channel" (Overview) | Quasi inerte | Mostra un avviso e evidenzia una riga che sta in un'altra tab. Dopo la correzione `14f3c8c` compare solo per problemi reali di dati |
| "Try another budget" −20% … +50% | Nome fuorviante | Non è una prova: cambia il budget in modo permanente, i clic si sommano e il risultato è arrotondato a 500 € |
| "See pricing" (Landing, visitatore) | Non mostra i prezzi | `/pricing` rimanda subito a `/sign-up`: chi non ha un account non può vedere i prezzi |
| KPI "Projected Player Value" | Etichetta ambigua | In barra è il totale a vita della coorte (68.754 €). Nella tab Markets la stessa etichetta indica l'NGR del mese 1 (3.214 €) |
| Costi operativi 15% (Timeline) | Costante nascosta | `src/lib/multi-month/calc.ts:303` sottrae il 15% dell'NGR. L'utente non lo vede e non può cambiarlo |
| Valore giocatore | Non modificabile | Dopo l'onboarding non c'è un campo per cambiarlo nel pannello Assumptions, pur essendo l'input che guida GGR e valore a vita |
| Export nel piano Free | Promessa non mantenuta | `plans.ts` elenca "JSON config export" nel Free, ma l'intero menu Export è bloccato. Da `/output` l'utente free può comunque stampare e creare share link |
| Mercati Tier 1 e 2 per utente free | Blocco incoerente | Il QuickStart lascia scegliere Germania e Canada. Nella tab Markets aggiungerli apre "Premium Market Access Required": chi li rimuove non può rimetterli |
| Funzioni "Pro" ed "Enterprise" in elenco | Già disponibili nel Free | La chat AI (Pro) e la pianificazione multi-mese (Enterprise) sono utilizzabili da un utente free |

## 8. Cosa non sono riuscito a verificare

- **AI reale.** In locale manca la chiave Gemini: il gateway risponde 500 e la chat mostra "The AI could not answer just now". Ho provato l'applicazione delle modifiche con una risposta simulata. Qualità delle risposte, limite di 10 turni e chiave personale non sono verificati.
- **Pagamenti.** Checkout Stripe, webhook e aggiornamento del piano dopo il pagamento non sono stati provati. Non ho toccato Stripe.
- **Login reale.** Tutto è stato provato con il login simulato (`MOCK_CLERK=1`). Registrazione e accesso Clerk non sono verificati.
- **Cloud.** Salvataggio progetti e share link hanno usato il sostituto locale, non il Blob store di Vercel.
- **Produzione.** Non ho aperto il sito in produzione.
- **Controlli solo aperti, non usati fino in fondo.** Creazione e cancellazione di un canale, "Import Genius", import ed export di progetti in JSON, voci del menu Setup, onboarding guidato in 6 passi, salvataggio di uno scenario con nome, modifica di CPA/LTV di un mercato, selezioni della sandbox, annulla con Ctrl+Z, grafici della Timeline.
- **Contenuto di PDF ed Excel.** Ho verificato che vengano scaricati, non cosa contengono.
- **Motore "Response curves (beta)".** Non verificato: l'audit riguarda il motore di default.
- **Mobile.** Solo desktop.
- **Blocchi "demo" nel What-if.** L'offuscamento per l'utente free è presente nel codice; non ne ho valutato l'aspetto.

Effetto collaterale da segnalare: `npx playwright install` ha rimosso dalla cache della macchina (`~/.cache/ms-playwright`) i browser `chromium-1248` e `ffmpeg-1013`, che non erano del progetto. Ho reinstallato Chromium con l'ultima versione di Playwright: ora c'è la build 1255, non la 1248. Se un altro strumento richiedeva proprio la 1248, va reinstallata da lì.

## 9. Decisioni che servono da te

In ordine di importanza. Per ciascuna indico cosa farei.

1. **Cosa significa "valore giocatore"** (4.1). È la decisione da cui dipendono payback, ROAS e perdita mensile. Farei una scelta sola: valore a vita in NGR per FTD, con il primo mese ricavato da una curva esplicita. In alternativa, base mensile di gioco, con il valore a vita ricavato da margine, bonus e retention.
2. **Una sola definizione di payback** (4.2), coerente con la scelta 1.
3. **Curva a 12 mesi** (4.3): legarla al valore a vita, così non può superarlo, ed eliminare o documentare la costante 15%.
4. **Rendimenti decrescenti sui contratti CPA, RevShare, Hybrid** (4.5): li toglierei da questi modelli, oppure li renderei visibili e modificabili nell'editor.
5. **GGR e mercati** (4.4): applicare a GGR, bonus e NGR lo stesso indice di mercato del valore a vita.
6. **Timeline e canali Hybrid/RevShare** (4.6): è un errore netto, la correzione è piccola. Cambia i numeri della Timeline, per questo non l'ho applicata.
7. **Reset** (4.9): togliere le conversioni a costo zero. Cambia i numeri dopo il reset.
8. **Target nella tab Scenarios** (4.7): riequilibrare alla conferma del valore e non a ogni tasto, oppure non riequilibrare affatto come fa Assumptions.
9. **Strategie e canali a costo fisso** (4.8): decidere se una strategia può cambiare i canoni o deve distribuire solo il budget variabile, e far rispettare la saturazione a "Maximize ROAS".
10. **Scenario Comparison**: collegarlo agli scenari salvati nella stessa tab, oppure toglierlo.
11. **Free contro Pro**: allineare elenco funzioni, blocchi reali e testo della landing ("Pro adds the AI planner and exports"). Non ho toccato prezzi né piani.
12. **Pagina prezzi per i visitatori**: mostrarla senza registrazione oppure cambiare il testo del link.
13. **Valuta**: convertire davvero oppure presentare il selettore come semplice scelta del simbolo.
14. **Valore giocatore modificabile** dal pannello Assumptions.
15. **Minori**: fattore 0,995 negli scenari, "Linear" uguale a "Flat", costi operativi 15% nascosti, etichetta "Projected Player Value", nome di "Try another budget", messaggio quando il budget è sotto i costi fissi.

## 10. Come riprodurre

```sh
MOCK_CLERK=1 npm run dev          # app locale senza login
npx vite-node scripts/functional-audit/run-engine.ts scripts/functional-audit/scenarios.json
cd scripts/functional-audit && python3 hand_calc.py
```

Il secondo comando scrive `engine-out.json` con l'output del motore attivo; il terzo stampa le differenze e scrive `comparison.md` con tutte le 145 righe.

## 11. Aggiornamento: il valore giocatore è l'NGR a vita per FTD

Data: 26 novembre 2026, stesso branch `fix/functional-pass`, nessun push. Le sezioni 4.1-4.4 e 6 descrivono lo stato **prima** di questo intervento; qui c'è il dopo.

### 11.1 Decisioni applicate

1. **Valore giocatore = NGR a vita per FTD.** Non è più una base mensile.
2. **Curva: il tasso di retention mensile di Assumptions.** Un FTD rende nel primo mese la quota (1 − retention) del suo valore a vita, e ogni mese successivo rende il mese precedente moltiplicato per la retention. Con retention 45%: 55% nel mese 1, poi 24,75%, 11,1% e così via. La somma su tutti i mesi è esattamente il valore a vita.
3. **Campi Margin e Turnover rate nascosti** in Assumptions: non entrano più in nessuna cifra.
4. **GGR e NGR mensili adattati ai mercati**, come effetto accettato: escono dal valore a vita della coorte, che è già adattato.

### 11.2 Chi leggeva il valore giocatore, e come (punto 1 della richiesta)

| Uso | Dove |
|---|---|
| Totale a vita per FTD | `src/types/channel.ts:166` e `:267` (valore e ROAS di ogni canale); `src/lib/media-plan/channel-metrics.ts:84` e `:96` (lo stesso, scalato per mercato); `src/lib/ltv-model.ts`, `buildPlanScenarios` (Bear/Base/Bull); `src/lib/optimization-logic.ts:46` ("Auto-Fix Allocations"); motore beta `src/engine/v1/*` |
| Base mensile (valore × turnover × margine × (1 − bonus)) | `src/lib/igaming-revenue-model.ts` (GGR, bonus, NGR); `src/lib/plan-economics.ts` ("Net / month", break-even, Month-1 ROAS); `src/engine/placeholder-engine.ts` (payback per canale, riquadro di Assumptions); `src/engine/placeholder-timeline.ts` e `src/lib/multi-month/calc.ts` (Timeline); `src/lib/media-plan/selectors.ts` (funnel della tab Markets) |
| Né l'una né l'altra: 15% del valore al mese | `src/lib/ltv-model.ts`, `baselineLtvCurve` (curva a 12 mesi, payback del piano, What-if) |

### 11.3 Cosa ho cambiato

| Commit | Cosa | File principali |
|---|---|---|
| `3cb327e` | Fonte unica: quote mensili, valore cumulato, NGR mensile di coorti sovrapposte, payback di coorte | `src/lib/cohort-value.ts` e test |
| `6f05320` | GGR, bonus, NGR, "Net / month", break-even, Month-1 ROAS, funnel Markets e Timeline leggono dalla fonte unica | `src/lib/igaming-revenue-model.ts`, `src/lib/plan-economics.ts`, `src/engine/placeholder-engine.ts`, `src/lib/media-plan/selectors.ts`, `src/lib/multi-month/calc.ts` |
| `7e634b5` | Curva a 12 mesi, valore a 12 mesi, payback del piano e per canale, What-if leggono dalla fonte unica | `src/lib/ltv-model.ts`, `src/engine/placeholder-engine.ts`, `src/engine/placeholder-what-if.ts`, `src/lib/payback-label.ts`, Overview, pagina condivisa, Report, Plan |
| `5aaf1d1` | Etichetta "Lifetime NGR per FTD" con nota di aiuto; campi Margin e Turnover rimossi; test sui piani salvati | `src/components/dashboard/SettingsConsole.tsx`, `src/components/onboarding/OnboardWizard.tsx` |
| `1c5f48c` | Script indipendente aggiornato alla nuova definizione | `scripts/functional-audit/` |

**La funzione unica.** `cohortMonthlyNgr` in `src/lib/cohort-value.ts` prende valore a vita per FTD, tasso di retention e FTD di ogni mese, e restituisce l'NGR mensile sommando tutte le coorti acquisite fino a quel mese. Nello stesso file stanno il valore cumulato dopo N mesi e il payback. Il GGR è l'NGR diviso (1 − bonus); il bonus è la differenza.

**Quale valore per FTD.** È quello della coorte del piano: valore a vita totale diviso FTD. Tiene conto dei mercati e dei canali che hanno un proprio valore per FTD.

**Segnalazione sul motore di default.** Questi commit cambiano formule del motore di default, per le sole pianificazioni iGaming. Gli altri settori (e-commerce, SaaS, lead gen) non sono toccati: per loro curva, payback e "Net / month" sono quelli di prima, contraddizioni comprese. Il motore beta "Response curves" non è stato modificato.

**What-if.** Churn e tipo di decadimento agiscono sulla retention del piano con la regola che il motore beta usava già: retention elevata a (churn scelto / 4,2%) × velocità del tipo di decadimento. Al valore di default la curva è quella del piano. Un churn più alto abbassa anche il valore a vita, perché il primo mese resta uguale e i successivi rendono meno. Non ho introdotto formule nuove.

### 11.4 Payback: cosa esisteva e cosa ho tenuto

| Definizione | Dove era | Esito |
|---|---|---|
| Primo mese in cui una curva da 15% del valore al mese supera il costo per FTD | Overview, Report, Plan, pagina condivisa, What-if | Sostituita |
| Costo per FTD / (NGR mensile per giocatore × retention) | Tab Channels | Sostituita |
| **Payback di coorte**: primo mese in cui l'NGR cumulato di un FTD copre il costo di acquisizione di quel FTD | Nuova fonte unica | **Tenuta, unica** |
| Mese di pareggio del piano: primo mese in cui il profitto cumulato della Timeline (NGR − spesa − 15% di costi operativi) torna positivo | Solo in "Scenario Comparison", etichetta "Break-even Month" | Lasciata com'è: ha già un'etichetta diversa. Il pannello resta scollegato (sezione 7) |

- Per il piano il costo è il costo per FTD medio; per ogni canale è il costo per FTD di quel canale, con il valore per FTD di quel canale.
- Se il valore a vita è sotto il costo, il payback non esiste. Le schermate ora lo dicono ("No payback: lifetime value per FTD is below its cost", "Never", "—") invece di "12+ months".
- Il payback può cadere oltre il mese 12: in quel caso viene mostrato il mese reale.

### 11.5 Etichetta e salvataggio

- **Etichetta.** In Assumptions c'è ora il riquadro "Lifetime NGR per FTD" con la nota: è il ricavo netto di gioco, dopo i bonus, di un nuovo depositante su tutta la sua vita; è un totale, non una cifra mensile; indica quanta parte viene incassata nel primo mese. Nell'onboarding guidato la scheda del preset e il campo del benchmark proprio usano lo stesso nome. GGR, Bonus, NGR e Gross Contribution sono etichettati "(month 1)".
- **Il riquadro è in sola lettura.** Rendere il valore modificabile dalla dashboard è il punto 14 della sezione 9, che non ho toccato.
- **Salvataggio: nessuna conversione e nessuna nuova versione dello schema.** Il numero salvato (`playerValue`, in `localStorage`, nei progetti, nel cloud e negli share link) era già il valore a vita per ROAS e valore proiettato: quelle cifre restano identiche. Cambiano solo le cifre mensili, che è lo scopo dell'intervento. Convertire il numero avrebbe alterato piani corretti.
- **Niente si perde.** Margine e turnover restano nei dati salvati, solo non vengono più usati. Un test (`src/lib/media-plan/saved-plan-meaning.test.ts`) carica un piano salvato con i vecchi campi e verifica che le cifre a vita non cambino e che quelle mensili restino entro il valore a vita.
- **Share link già creati.** Sono istantanee dei dati, non delle cifre: aprendoli mostreranno le nuove cifre mensili. Non l'ho verificato su un link reale di produzione.

### 11.6 Prima e dopo sulle tre contraddizioni

**1. Valore a vita per FTD contro valore implicito nelle cifre mensili**

| Scenario | Valore a vita usato per il ROAS | Implicito nei mesi, prima | Implicito nei mesi, dopo |
|---|---:|---:|---:|
| A | 200,00 | 8,27 | 200,00 |
| B | 176,01 | 7,28 | 176,01 |
| C | 119,39 | 4,94 | 119,39 |

**2. Payback**

| Scenario | Prima: piano / canali / dal modello ricavi | Dopo: una sola definizione |
|---|---|---|
| A | mese 4 / da 27 a 73 mesi / mai | piano mese 1; canali mese 1 o 2 |
| B | mese 5 / da 42 a 85 mesi / mai | piano mese 2; canali dal mese 1 al 6 |
| C | mese 2 / da 6 a 41 mesi / mai | piano mese 1; canali mese 1 o 2 |

Il payback per canale coincide con il calcolo a mano in tutti i 16 canali attivi dei tre scenari.

**3. Valore a 12 mesi contro valore a vita**

| Scenario | Valore a vita | 12 mesi, prima | 12 mesi, dopo |
|---|---:|---:|---:|
| A | 200,00 | 292,87 | 199,99 |
| B | 176,01 | 288,34 | 176,00 |
| C | 119,39 | 303,30 | 119,39 |

**Cifre del primo mese**

| Scenario | Net mese 1, prima | Net mese 1, dopo |
|---|---:|---:|
| A (budget 30.000) | −28.511 | +6.006 |
| B (budget 150.000) | −144.736 | −37.995 |
| C (spesa 82.000) | −69.254 | +101.959 |

**Piano del QuickStart (iGaming, 50.000 €, Germania + Canada), letto nel browser**

| Cifra | Prima | Dopo |
|---|---:|---:|
| Net / month | −46.786 € | −19.061 € |
| Month-1 ROAS | 0,06x | 0,62x |
| Costo per FTD di pareggio al mese 1 | 11 € | 108 € |
| Payback del piano | mese 6 | mese 3 |
| Payback di Affiliates CPA | 38,1 mesi | 5 mesi |
| Valore a 12 mesi per FTD (What-if) | 361 € | 240 € (uguale al valore a vita) |
| LTV:CAC a 12 mesi contro scenario Base | 2,06x contro 1,37x | 1,37x contro 1,37x |
| NGR del mese 1: Overview contro Timeline | 3.214 € contro 2.700 € | 30.939 € contro 30.900 € |

Valore proiettato (68.754 €), FTD (286), costo per FTD (175 €) e ROAS a vita (1,38x) non sono cambiati.

### 11.7 Confronto con lo script indipendente

`scripts/functional-audit/hand_calc.py` ricalcola i tre scenari con la nuova definizione, sempre senza codice dell'app. **Coincidono 121 grandezze su 145; prima erano 109.** Scenario A: 41 su 45. Scenario B: 30 su 50. Scenario C: 50 su 50.

Le 24 differenze rimaste hanno due sole cause, entrambe fuori dal perimetro di questo intervento:

| Differenze | Causa | Punto della sezione 9 |
|---|---|---|
| 20 nello scenario B: FTD, costo per FTD, valore e ROAS del canale Affiliates CPA, e i totali che ne discendono (FTD, costo per FTD, valore, ROAS, registrazioni, GGR, bonus, NGR, contribuzione, Net / month, Bear/Base/Bull) | I rendimenti decrescenti alzano il costo del contratto CPA: 150,73 € invece di 102,89 € | 4, non toccato |
| 4 nello scenario A: Bear e Bull, valore e LTV:CAC | Fattore fisso 0,995 sugli scenari: tutti e tre sono lo 0,5% sotto il piano, al limite della tolleranza | 15, non toccato |

Nota sul metodo: le righe di payback per canale sono 16 righe in più rispetto alle 145 e usano costo e valore per FTD del canale così come li calcola l'app. Verificano la definizione di payback, non quei due input.

### 11.8 Effetti su altri punti della sezione 9

| Punto | Effetto |
|---|---|
| 5, GGR e mercati | **Risolto** come effetto collaterale accettato: lo scenario C ora coincide in tutte le 50 righe |
| 6, Timeline e canali Hybrid/RevShare | **Risolto in parte**, senza che l'abbia cercato: l'NGR della Timeline ora parte dal valore a vita della coorte, che comprende quei canali, quindi GGR, NGR e profitto tornano a coincidere con l'Overview. Il conteggio di conversioni e giocatori attivi resta sbagliato (244 invece di 286): quella riga di codice non è stata toccata |
| 2 e 3, payback e curva a 12 mesi | Risolti: erano l'oggetto dell'intervento |
| 4, 7, 8-13, 14, 15 e selettore valuta | Non toccati |

### 11.9 Test

Tutte le modifiche ai test hanno un commento che ne spiega il motivo.

- **Aspettative riscritte** perché codificavano la lettura "base mensile": `igaming-revenue-model.test.ts` (GGR 900 → 9.000, NGR 675 → 6.750 per 100 FTD da 150 €), `plan-economics.test.ts`, `plan-health.test.ts`, `roas-pair.test.ts`. Dove serviva un piano in perdita al mese 1 ho alzato la spesa del caso di prova, perché con la nuova lettura quello vecchio non perde più.
- **Riferimenti "pre-port" aggiornati**: `engine-port.test.tsx`, `what-if-port.test.tsx`, `widget-fields.test.ts` confrontavano il motore con una copia della vecchia matematica. Per iGaming il riferimento è ora la curva del valore a vita; per gli altri settori è rimasto quello vecchio.
- **Test nuovi**: la somma delle quote mensili è 1; il valore dopo N mesi non supera mai il valore a vita; la serie mensile coincide con la fonte unica; il payback coincide con una ricerca mese per mese; margine e turnover non cambiano alcuna cifra; i piani salvati si caricano invariati.

### 11.10 Esito dei controlli

| Controllo | Esito |
|---|---|
| Type-check | Passa |
| Lint | Passa, 0 avvisi |
| Unit test | Passa: 133 file, 3235 test (erano 3186) |
| Build | Passa |
| E2E su dev server | 23 su 23, con Chrome di sistema come in sezione 2 |
| E2E su build di produzione | 7 su 7, stessa nota |

Verifica nel browser dopo le modifiche: Overview, Channels, Timeline, Markets, What-if, Assumptions e Report mostrano le cifre della tabella 11.6. Alzando la retention da 0,55 a 0,70 il "Net / month" scende e il valore a vita resta fermo, come previsto dalla curva.

### 11.11 Cosa resta aperto o non verificato

Punti nuovi, emersi da questo intervento, su cui serve una tua decisione:

1. **Il What-if mostra ancora "Churn 4,2%/mo".** È il comando di stress, letto in rapporto al suo valore di default, non il churn reale del piano, che con retention 55% è 45% al mese. Due numeri di churn sullo stesso schermo possono confondere: va rinominato o ritarato.
2. **"Front-Loaded Dropoff" cambia solo la velocità.** La curva a retention costante non ha un parametro di forma, quindi la parte "i sopravvissuti restano di più" di quell'opzione non ha effetto.
3. **Retention 100%.** Viene trattata come 99%, altrimenti il valore a vita non verrebbe mai incassato. È una protezione, non una formula.
4. **LTV osservato a M1/M3/M6.** La calibrazione esistente è rimasta com'è: se i valori inseriti sono più alti della curva, il valore a 12 mesi calibrato può superare il valore a vita dichiarato. Il limite "12 mesi ≤ vita" è garantito senza valori osservati.
5. **Alzare la retention abbassa il primo mese.** Con un valore a vita fisso è corretto (lo stesso totale incassato più lentamente), ma può sorprendere chi la legge come "più retention, più ricavi".
6. **Altri settori.** E-commerce, SaaS e lead gen conservano curva, payback e formule di prima.
7. **Etichetta "Projected Player Value" nella tab Markets.** Ora indica 30.939 €, l'NGR del primo mese: resta ambigua (punto 15).

Non verificato:
- contenuto di PDF ed Excel dopo il cambio (il CSV e le schermate sì);
- testo generato dall'AI, che riceve le nuove cifre dal motore;
- piani e share link reali in produzione e nel cloud di Vercel;
- motore beta, mobile, login e pagamenti reali, come in sezione 8.

## 12. Aggiornamento: CPA a contratto, indice di mercato, scenari e avvisi

Data: 27 novembre 2026, stesso branch `fix/functional-pass`, nessun push. Questa sezione sostituisce quanto scritto in 4.5, nel punto 4 e nel punto 15 della sezione 9 e nella tabella 11.7 per le parti che riguardano i canali CPA e il fattore 0,995.

### 12.1 Decisioni applicate

1. **Il CPA a contratto è il prezzo pagato per FTD, a qualunque budget.** I rendimenti decrescenti non si applicano più ai canali con modello CPA: FTD = budget del canale ÷ CPA (`src/types/channel.ts:258-266`, commit `f0798d3`).
2. **Il CPA a contratto non viene più moltiplicato per l'indice di costo dei mercati** (`src/lib/media-plan/channel-metrics.ts:80-84`). Prima un CPA di 50 € diventava 33,78 € con il mix di Tier di default e 120 € diventava 102,89 € nello scenario B.
3. **Bear, Base e Bull non sono più corretti dello 0,5%.** Il fattore usava come riferimento un churn del 4,0% mentre il default dell'app è 4,2%. Ora il riferimento è il default (`REFERENCE_CHURN_RATE` in `src/lib/planning-insights.ts`), quindi a churn di default Base coincide con il valore del piano e Bear/Bull sono esattamente −15% e +15%.
4. **Sui canali CPA non compaiono più gli avvisi di saturazione**: né "Approaching saturation ceiling and likely facing diminishing returns", né il banner e il conteggio "near saturation", né il suggerimento AI "extra budget there buys very little" (`src/lib/planning-insights.ts`, `src/engine/placeholder-engine.ts`).
5. **Hybrid e RevShare restano soggetti ai rendimenti decrescenti e all'indice di mercato**, per decisione.

### 12.2 Indice di costo e CPA per paese della tab Markets: come si legavano

Verificato prima di modificare. I due valori non si sostituivano: il CPA per paese non diventava mai il prezzo di un canale.

- La tab Markets tiene per ogni paese un CPA e un LTV di mercato (15 paesi, modificabili uno per uno).
- Dai paesi o dai Tier attivi l'app ricava un CPA medio di mercato e lo divide per la media del Tier 1 (110,8 €). Il risultato è l'indice di costo: 1 con solo Tier 1, 0,676 con il mix di default 40/35/25.
- L'indice moltiplicava il prezzo scritto nei canali CPM, CPC, CPA e Hybrid. Per il CPA questo riscalava un prezzo di contratto che l'utente aveva scritto a mano: la tabella mostrava 33,78 € dove era stato scritto 50 €.
- Ora l'indice vale per CPM, CPC e la parte fissa di Hybrid. Cambiare i mercati non cambia più il costo per FTD di un canale CPA; cambia ancora il valore dei suoi FTD, perché l'indice di valore è rimasto com'è.

### 12.3 Effetto sui tre scenari

| Scenario | Grandezza | Sezione 11 | Dopo `f0798d3` (CPA senza rendimenti decrescenti) | Ora |
|---|---|---:|---:|---:|
| A | Costo per FTD | 91,65 € | 91,65 € | 91,65 € |
| A | Base, valore coorte | 65.138 € | 65.138 € | 65.466 € |
| B | Canale CPA, costo per FTD | 150,73 € | 102,89 € | 120,00 € |
| B | FTD totali | 1.157 | 1.272 | 1.220 |
| B | Costo per FTD | 129,65 € | 117,95 € | 122,93 € |
| B | Net / month | −37.995 € | −26.885 € | −31.877 € |
| C | Canale CPA, costo per FTD | 46,54 € | 46,54 € | 90,00 € |
| C | FTD totali | 2.801 | 2.801 | 2.642 |
| C | Costo per FTD | 29,27 € | 29,27 € | 31,04 € |
| C | Net / month | 101.959 € | 101.959 € | 91.468 € |

Lo scenario A non cambia nel costo per FTD perché usa solo Tier 1 (indice 1) e il suo canale CPA non ha tetto.

### 12.4 Confronto con lo script indipendente

**Coincidono 145 grandezze su 145** (121 nella sezione 11, 137 dopo `f0798d3`). Le 16 righe in più di payback per canale coincidono tutte.

Lo script (`hand_calc.py`) è stato aggiornato in un solo punto: per i canali CPA il prezzo atteso è quello di contratto, senza indice di mercato. Già prima si aspettava il CPA senza rendimenti decrescenti e gli scenari senza il fattore 0,995.

### 12.5 Effetto su altri piani

| Piano | Costo per FTD prima di questa sezione | Ora |
|---|---:|---:|
| Piano demo iniziale, 50.000, Tier 40/35/25 | 80,24 € | 65,83 € |
| Piano dell'onboarding iGaming, 50.000, nessun mercato scelto (Tier 1 al 100%) | 173,80 € | 167,40 € |

- **Piano demo.** Il canale CPA passa da 67,97 € (50 € × 0,676, più rendimenti decrescenti) a 33,78 € dopo `f0798d3` e a 50,00 € ora. Il costo per FTD del piano è stato 80,24 €, poi 49,64 €, ora 65,83 €.
- **Piano dell'onboarding.** Senza mercati l'onboarding imposta Tier 1 al 100%, quindi l'indice è 1 e la modifica dell'indice non lo tocca: 167,40 € viene dal solo punto 1.

### 12.6 Test

- `channel.test.ts`: il test dei rendimenti decrescenti usa un canale CPC; test nuovo sul CPA fisso a tre livelli di budget.
- `channel-metrics.test.ts`: test nuovo, il CPA resta il prezzo di contratto con indice di mercato 0,5, 1 e 2.
- `planning-insights.test.ts`: test nuovi, nessun avviso di saturazione su un canale CPA; a churn di default Base è il valore del piano e Bear/Bull sono −15% / +15%.
- `widget-fields.test.ts`: il riferimento per "near saturation" esclude i canali CPA.

| Controllo | Esito |
|---|---|
| Type-check | Passa |
| Lint | Passa |
| Unit test | Passa: 133 file, 3241 test (3239 prima di 12.8) |
| Build | Passa |
| E2E su dev server | 23 su 23, con Chrome di sistema come in sezione 2. Dopo 12.8: una prima esecuzione a server appena avviato ha dato 22 su 23 ("landing page renders" ha trovato due titoli "MediaPlanner Pro" insieme); due esecuzioni successive 23 su 23. Il test non riguarda il codice modificato |

### 12.7 Cosa resta aperto

1. **Piani generati per mercati economici: chiuso**, vedi 12.8.
2. **Il tetto di saturazione dei canali CPA non ha più effetto sui numeri**, ma il generatore di piani lo usa ancora per limitare il budget che assegna al canale e per l'avviso "pinned above its saturation point" (`src/lib/plan-generator.ts`). Lasciato com'è per decisione.
3. **Il cursore Churn del What-if** sposta ancora Bear, Base e Bull quando si allontana dal 4,2%; rispetto a prima il risultato è più alto di mezzo punto a ogni posizione del cursore.
4. **Motore beta** (`src/engine/v1`): non toccato, non raggiungibile dall'interfaccia (vedi 12.9). Applica ancora l'indice di mercato al CPA e il proprio avviso di saturazione; sui piani generati dopo 12.8 applicherebbe quindi l'indice due volte al canale CPA.
5. **Hybrid**: la parte fissa del prezzo è ancora moltiplicata per l'indice di mercato, per decisione.
6. Restano aperti i punti 7-14 della sezione 9 e i punti di 11.11. Il punto 6 (Timeline e canali Hybrid/RevShare) è chiuso, vedi 12.10. Del punto 15 è chiuso solo il fattore 0,995.

### 12.8 Il generatore scrive nel canale CPA il prezzo adattato al mercato

Decisione applicata. Quando genera un piano, il generatore moltiplica il prezzo CPA del pacchetto (cifra da Tier 1) per l'indice di costo dei mercati scelti e scrive il risultato, arrotondato all'unità, nel canale (`src/lib/plan-generator.ts:122-126`). È lo stesso trattamento dei canoni fissi. Da quel momento è un numero fisso: l'utente lo può modificare, il motore non lo moltiplica e cambiare i mercati dopo non lo ricalcola.

Vale per tutti i punti che usano il generatore: QuickStart, wizard dell'onboarding e piani creati dall'assistente AI.

Caso verificato: onboarding iGaming, 50.000 €, India, Nigeria e Vietnam (indice 0,262).

| Grandezza | Prima della sezione 12 | Dopo 12.1, senza questa modifica | Ora |
|---|---:|---:|---:|
| "Affiliates - CPA", prezzo scritto nel canale | 200 € | 200 € | 52 € |
| "Affiliates - CPA", costo per FTD | 52,35 € | 200,00 € | 52,00 € |
| FTD totali | 761 | 518 | 763 |
| Costo per FTD del piano | 65,72 € | 96,57 € | 65,53 € |
| ROAS a vita | 1,35x | 0,91x | 1,35x |

La piccola differenza rispetto alla prima colonna (52,00 contro 52,35) viene dall'arrotondamento all'unità. Con Tier 1 al 100% l'indice è 1 e il piano non cambia: 200 € per FTD, costo per FTD del piano 167,40 €. Il piano demo iniziale non passa dal generatore e resta a 65,83 €.

Il tetto di saturazione dei canali CPA nel generatore non è stato toccato, per decisione. Test nuovi in `plan-generator.test.ts`: prezzo 200 nel Tier 1, 52 su India, Nigeria e Vietnam, e il motore addebita esattamente quel prezzo. Lo script indipendente resta a 145 su 145 (i tre scenari non passano dal generatore).

### 12.9 Motore beta: come si raggiunge

Non è raggiungibile da un utente tramite l'interfaccia, quindi non è stato toccato.

- **Flag interno.** All'avvio l'app legge `localStorage['mediaplan-engine']` (`src/App.tsx:29`, `src/engine/registry.ts`). Con il valore `response-curve` usa il motore beta; senza la chiave usa quello di default. La lettura avviene anche nella build di produzione, ma la chiave si può impostare solo a mano dalla console del browser.
- **Interruttore "Planning engine" in `/settings`.** Esiste solo sul dev server: `src/pages/Settings.tsx:544` e `src/components/settings/EngineSwitch.tsx:14` lo mostrano solo con `import.meta.env.DEV`. Nella build di produzione il testo "Planning engine" non è presente nei file generati.
- Share link e piani salvati non contengono la scelta del motore.

### 12.10 Timeline: il mese 1 coincide con l'Overview

Data: 28 novembre 2026. Segnalazione: sul piano di test (50.000 € al mese, Tier 1 al 100%, retention 0,55) la Timeline mostrava 249 conversioni contro 299 dell'Overview, revenue 70,7K contro 69.700 e NGR di novembre 31,8K contro 31.365.

**Esito della diagnosi: difetto, non avvio graduale.** Nel codice della Timeline non c'è ramp-up, stagionalità o ritardo di conversione applicati al primo mese: con il pattern di default ogni mese riceve lo stesso budget e la quota del primo mese viene dalla stessa fonte dell'Overview (`src/lib/cohort-value.ts`, attraverso `calculateIgamingRevenueSeries`). Le differenze nascevano dai dati in ingresso a quella formula.

| Grandezza | Overview | Timeline prima | Differenza |
|---|---|---|---|
| Conversioni | Somma degli FTD dei canali calcolati dal motore (`src/types/channel.ts`, per Hybrid riga 228) | `clic × CR` per canale (`src/lib/multi-month/calc.ts:215`), con i clic ricavati da una copia del canale | RevShare e Hybrid non hanno clic: la copia dava 0 impression (`calc.ts:137`) e quindi 0 conversioni. Nel piano di test mancavano i 41 FTD del canale Hybrid: 258 invece di 299 |
| Revenue (valore a vita della coorte) | `FTD × valore per FTD` del canale (`src/types/channel.ts:269`) | `spesa × ROAS` del canale (`calc.ts:216`), con il ROAS letto dalla copia (`calc.ts:134`) | A copia aggiornata le due cifre coincidono. La copia però veniva salvata nei mesi e rifatta solo quando cambiavano budget o canali del piano, e mai dopo una modifica manuale a un mese (`MonthConfigPanel.tsx:50-56`). Una modifica in Markets o Assumptions lasciava nella Timeline il ROAS di prima |
| NGR del mese | `FTD × valore per FTD × quota del mese 1` (`src/lib/igaming-revenue-model.ts:191`) | Stessa funzione, alimentata con conversioni e revenue della Timeline (`calc.ts:291-296`) | Ereditava le due differenze sopra |

Limite della diagnosi: il piano di test non è salvato nel browser a cui ho accesso, quindi non ho riprodotto le cifre esatte 249 / 70,7K / 31,8K. Su un piano dell'onboarding iGaming appena generato con gli stessi parametri la Timeline dava 258 conversioni e revenue e NGR identici all'Overview; con la copia non aggiornata divergevano anche revenue e NGR. Uno scarto con meno conversioni e più revenue è coerente con le due cause insieme.

**Correzione.**

1. I canali senza clic portano nella Timeline il loro costo per conversione e le conversioni del mese sono `spesa ÷ costo per conversione` (`calc.ts:138-140, 214-215`).
2. Un mese che segue il piano legge i canali dal piano com'è adesso, non dalla copia salvata (`src/engine/placeholder-timeline.ts:218-232`). I mesi in cui l'utente ha modificato i canali, e quelli importati, tengono i propri.

Piano di test (onboarding iGaming, 50.000 €, Tier 1 al 100%, retention 0,55), primo mese:

| Grandezza | Overview | Timeline prima | Timeline ora |
|---|---:|---:|---:|
| Conversioni | 299 | 258 | 299 |
| Revenue | 72.074 € | 72.074 € | 72.074 € |
| NGR | 32.433 € | 32.433 € | 32.433 € |

Cambiano di conseguenza, nella Timeline, anche giocatori attivi, registrazioni e costo per conversione, che dipendono dalle conversioni.

**Test nuovi** in `src/hooks/multi-month-sync.test.ts`: sul piano di test il mese 1 coincide all'unità con l'Overview per conversioni, revenue e NGR; coincide ancora dopo modifiche a Markets e Assumptions senza rigenerare i mesi; coincide con un canale RevShare; un mese modificato a mano conserva le proprie cifre. Senza la correzione i quattro test falliscono.

| Controllo | Esito |
|---|---|
| Script indipendente | 145 su 145 |
| Type-check, lint, build | Passano |
| Unit test | 133 file, 3245 test |
| E2E su dev server | 23 su 23 |

Cosa resta:

- Il mese coincide con l'Overview quando ha lo stesso budget del piano. Budget, moltiplicatore di spesa e CTR bump della Timeline sono comandi separati da quelli del piano e, se cambiati, spostano il mese.
- I mesi con canali modificati a mano prima di questa correzione non hanno il costo per conversione di RevShare e Hybrid finché non si usa "Plan changed: resync months" o il "Reset" del mese.
- Gli scenari salvati della Timeline e lo Scenario Comparison non sono stati toccati: usano ancora i canali salvati con lo scenario.
- Motore beta (`src/engine/v1/timeline.ts`): non toccato.

### 12.11 Etichette del valore per FTD e derivazione

Data: 28 novembre 2026. Solo etichette e testi: nessun calcolo modificato. L'output del motore sui tre scenari è identico byte per byte a quello di 12.10.

**Come sono legati 250, 271 e 233 sul piano di test.**

| Numero | Cos'è | Dove | Entra nei calcoli? |
|---|---|---|---|
| 250 | Lifetime NGR per FTD di Assumptions (`playerValue`), preso dal pacchetto iGaming alla creazione del piano | `src/components/dashboard/SettingsConsole.tsx:262` | Solo come ripiego: lo usa un canale che non ha un valore proprio (`src/lib/media-plan/channel-metrics.ts:85`). Nei piani generati ogni canale ha il suo valore (`src/lib/plan-generator.ts:142`, da 90 a 300 nel pacchetto iGaming), quindi 250 non incide su nessuna cifra |
| 271 | Media dell'LTV dei cinque paesi Tier 1 | `src/lib/geo-market-data.ts:75-78`; in Markets era "Blended LTV" | Solo come rapporto: LTV dei mercati del piano ÷ 271 è il fattore di mercato (`channel-metrics.ts:78-79`). Con Tier 1 al 100% il fattore è 1 |
| 233 | Valore per FTD che il piano usa davvero: valore a vita della coorte ÷ FTD | Media dei valori dei canali pesata sui loro FTD, per il fattore di mercato (`channel-metrics.ts:93`, `src/types/channel.ts:269`) | Sì: è il numero dietro Projected Player Value, ROAS a vita, NGR mensile e payback |

Il "12M LTV per User" del What-if è lo stesso 233 moltiplicato per la quota incassata in 12 mesi (`1 − 0,55^12`, cioè 99,9%): per questo le due cifre quasi coincidono. Il bonus non trasforma il valore: l'NGR è già al netto dei bonus e il Bonus rate serve solo a risalire al GGR (`src/lib/igaming-revenue-model.ts:14`).

**Etichette applicate.**

| Dove | Prima | Ora |
|---|---|---|
| Header, riquadro del valore (solo iGaming) | "Projected Player Value" | Invariata, con tooltip "Lifetime NGR of the players acquired this month" |
| Markets, ultimo nodo del funnel (solo iGaming) | "Projected Player Value" | "NGR (month 1)" |
| Banner di perdita, sintesi della strategia, dati passati all'AI del report | "Break-even cost per customer" | "Month-1 break-even CPA" |
| Markets, riquadro in alto | "Blended LTV" | "Market reference LTV" |
| Assumptions, sotto Lifetime NGR per FTD | — | Riga di derivazione: valore base → media dei canali pesata sugli FTD (con il numero di canali che usano un valore proprio) × fattore di mercato (LTV di riferimento ÷ Tier 1) = valore per FTD usato dal piano |

La derivazione è letta dalle cifre del motore (`src/lib/value-derivation.ts`) e non ne calcola di nuove; un test verifica che l'ultimo passaggio sia esattamente valore della coorte ÷ FTD.

**Stessa etichetta, numeri diversi: altri punti trovati, non modificati.**

1. **"Blended CPA".** In Markets è il CPA di riferimento dei mercati (`GlobalGeoArbitrageTokenMatrix.tsx:233`); in SummaryCards, export e grafico del What-if è il costo per FTD del piano (`SummaryCards.tsx:103`, `export-service.ts:129`, `LtvForecastPanel.tsx:1188`).
2. **"NGR/FTD"** nel funnel di Markets è l'NGR del primo mese per FTD (`FTDVelocityEngine.tsx:130`), mentre "Lifetime NGR per FTD" in Assumptions è il totale a vita.
3. **"Revenue".** Nella tabella e nei grafici della Timeline è il valore a vita della coorte del mese (`PLTable.tsx:309`, `MultiMonthCharts.tsx:140`), accanto a GGR e NGR che sono mensili. Lo stesso vale per "Revenue" negli export per canale e nel confronto prima/dopo dell'assistente (`export-service.ts:280`, `PlanDiff.tsx:14`).
4. **"ROAS" senza aggettivo** in tabella canali, editor, export e Timeline è il ROAS a vita; l'header distingue "Lifetime ROAS" e ROAS del mese 1.
5. **"LTV:CAC".** Nel What-if il valore grande è calcolato sul valore a 12 mesi (`LtvForecastPanel.tsx:1032`); nelle schede Bear/Base/Bull dello stesso pannello, nel Report e nell'Output è calcolato sul valore a vita (`LtvForecastPanel.tsx:1337`, `Report.tsx:376`).
6. **"Player Value".** "Projected Player Value" è il totale della coorte; "Player Value per FTD" nel Report è il valore di un giocatore nello scenario (`Report.tsx:409`); "12-month player value" è il valore a 12 mesi (`Report.tsx:271`).
7. **"Projected Player Value (lifetime)"** nel Report e nell'Output indica lo stesso numero dell'header con un nome leggermente diverso.

| Controllo | Esito |
|---|---|
| Script indipendente | 145 su 145, output del motore invariato |
| Type-check, lint, build | Passano |
| Unit test | 134 file, 3252 test |
| E2E su dev server | 23 su 23 |

Non verificato a schermo: l'aspetto del tooltip e della riga di derivazione nel browser.

## 13. Parte A: etichette e valori modificabili

Data: 28 novembre 2026, branch `fix/functional-pass`, nessun push. Commit `6e2caf8`.

### 13.1 Etichette (nessun calcolo cambiato)

| Dove | Prima | Ora |
|---|---|---|
| Markets, riquadro in alto | "Blended CPA" | "Market reference CPA" |
| Markets, funnel (iGaming) | "NGR/FTD" | "NGR/FTD (month 1)" |
| Timeline (tabella e grafici), export per canale, confronto prima/dopo dell'assistente | "Revenue" | "Cohort lifetime value" |
| Tabella canali, editor del canale, Overview, link condiviso, export, What-if, Timeline | "ROAS" | "Lifetime ROAS" |
| What-if, valore grande e serie del grafico | "LTV:CAC (12 months)", "LTV:CAC Ratio", "LTV:CAC" | "LTV:CAC (12M)" |
| Schede Bear/Base/Bull, Overview, Report, Output, export | "LTV:CAC", "LTV : CAC Ratio" | "LTV:CAC (lifetime)" |
| Report e Output | "Projected Player Value (lifetime)" | "Projected Player Value" |

Nel resto dell'app "Blended CPA" resta il costo per FTD del piano.

### 13.2 Valori modificabili

- **Valore per FTD su ogni tipo di canale.** L'editor del canale ha un solo campo, "Lifetime NGR per FTD" (negli altri settori "Value per" seguito dal nome della conversione), per tutti i modelli di acquisto. Prima esisteva solo su RevShare e Hybrid, con il nome "Avg Order Value".
- **"Lifetime NGR per FTD" in Assumptions è modificabile.** Mostra la media dei valori dei canali pesata sui loro FTD, prima del fattore di mercato. Scrivendo X tutti i canali vengono moltiplicati per lo stesso fattore, così le differenze relative restano e la media pesata diventa X (`rescaleChannelValues` in `src/lib/value-derivation.ts`). Il fattore è cercato per iterazione e non è semplicemente X diviso il valore attuale: RevShare e Hybrid pagano una quota del valore, quindi cambiando il valore cambiano i loro FTD, cioè i pesi. La riga di derivazione resta: media dei canali × fattore di mercato = valore usato dal piano.
- **Costi operativi della Timeline.** Campo "Operating costs (% of net revenue)" nel pannello della Timeline, 15% di default, da 0 a 100.

### 13.3 Test

`src/engine/editable-inputs.test.ts`: per il valore di un canale di ogni modello, per il valore di Assumptions (anche con fattore di mercato diverso da 1) e per i costi operativi, Overview, mese 1 della Timeline e What-if restano coerenti tra loro e si muovono nella direzione attesa.

## 14. Parte B: soglie, tetto FTD, valuta, Scenario Comparison, churn del What-if

Commit `b707c16`.

- **B1, soglie dei rendimenti decrescenti.** L'interruttore "Enable Saturation Decay" e il campo "Saturation Ceiling" compaiono per ogni modello tranne CPA, con il valore attuale del canale.
- **B2, "Max FTD per month" sui canali CPA.** Campo facoltativo, vuoto di default. Se compilato, FTD = minimo tra budget ÷ CPA e tetto; la spesa del canale è tetto × CPA e la parte di budget non assorbita compare nel canale come "not spent (cap reached)". Non viene spostata su altri canali: la spesa totale del piano scende di quella cifra. Il generatore di piani non limita più il budget dei canali CPA con il vecchio tetto di saturazione e non scrive più per loro "pinned above its saturation point".
- **B3, valuta.** Restano EUR e USD. Accanto al selettore c'è "Conversion rate", modificabile, 1,08 di default (1 EUR in USD). Gli importi restano salvati in EUR e vengono convertiti quando sono mostrati, scritti nei campi, esportati (PDF, CSV, Excel, JSON, con una riga "Currency") o inseriti in un link condiviso. ROAS, LTV:CAC e payback non cambiano perché il motore lavora sempre in EUR.
- **B4, Scenario Comparison.** Causa: il confronto leggeva gli scenari della Timeline, che si potevano salvare solo da un pannello (`MultiMonthGlobalSettings`) mai mostrato a schermo, mentre la tab Scenarios salva i suoi scenari in un altro elenco. Ora il confronto legge quell'elenco, si attiva da 2 scenari in su e mostra affiancati budget, FTD, Cost per FTD, Lifetime ROAS, Net per month e payback, ricalcolati dal motore.
- **B5, churn del What-if.** Sui piani iGaming il cursore è uno stress relativo al piano: si chiama "Churn stress (vs plan)", mostra un moltiplicatore (1,00x = il churn del piano) e ha un tooltip. Il riquadro "Churn …/mo" mostra il churn mensile usato davvero dalla curva, cioè 1 − retention dopo lo stress, e si aggiorna con la retention di Assumptions (45,0% con retention 0,55). Negli altri settori il cursore è già il churn mensile e resta "Churn Rate".

Test: `src/lib/part-b.test.tsx`, `src/components/dashboard/SavedScenarioComparison.test.tsx`, `src/lib/what-if/churn-stress.test.ts`.

## 15. Parte C: controlli verificati

Commit `232ad4d` (e `5fd78ca` per il test E2E). Test in `src/lib/part-c-controls.test.tsx`, `ChannelEditor.test.tsx`, `PlanCanvas.test.tsx`.

| Controllo | Esito | Cosa ho fatto |
|---|---|---|
| Budget Wizard, tutte le strategie | Finto in parte | Riparato. Le quote date ai canali a canone venivano ignorate, perché quei canali spendono il loro canone: "Conservative" dava lo stesso piano di "Balanced". Ora la quota diventa il canone del canale |
| Timeline, curva "Linear" | Finta | Tolta: distribuiva il budget esattamente come "Flat". Il default è ora "Flat", con gli stessi budget di prima |
| Timeline, curva "Custom" | Finta | Tolta, per lo stesso motivo |
| Timeline, le altre 7 curve | Funzionano | Test: ognuna distribuisce in modo diverso da tutte le altre |
| What-if, "Decay Curve Architecture" | Finta sui piani iGaming | Nascosta sui piani iGaming: con una sola curva di retention cambiava solo la velocità del churn, cioè quello che fa il cursore di stress. Negli altri settori cambia la forma della curva e resta |
| Overview, pulsanti di passo del budget | Funzionano | Test su tutti e cinque i passi |
| Channels, pulsante Configure | Funziona | Test: apre l'editor e ciò che si scrive arriva ai numeri del piano |
| Scenarios, "Maximize ROAS" e "Max Visibility" | Funzionano | Test |
| Scenarios, "Secure / Safe" | Finto in parte | Riparato come il Budget Wizard: ora sposta davvero il 70% del budget sui canali a canone |
| Scenarios, "Sandbox Mode" | Finto | Tolto: senza canali mai provati faceva una divisione in parti uguali, identica a "Secure / Safe" |
| Scenarios, "Optimize Scenario" | Funziona | Test |
| What-if, pulsanti di stress e Reset | Funzionano | Test |
| Calibrazione su M1, M3, M6 | Difetto | Riparata: se i valori osservati superano il valore a vita di un cliente compare un avviso e curva, scenari e payback restano fermi al valore a vita |
| Test E2E "landing page renders" | Instabile | Reso stabile: la pagina ha il nome del prodotto come titolo principale e, quando arriva il pannello Assumptions, anche come sottotitolo. Il test ora chiede il titolo principale |

## 16. Parte D: pulizia

- **Motore beta.** Scelta la seconda strada: tolti l'interruttore "Planning engine" di `/settings` e la lettura di `localStorage['mediaplan-engine']` all'avvio (`src/App.tsx`, `src/engine/registry.ts`). L'app usa sempre il motore principale. Il codice di `src/engine/v1` e i suoi test restano nel repository; non applica le regole decise per i canali CPA.
- **Type-check.** Il comando usato finora, `npx tsc --noEmit -p .`, non controllava nessun file: la configurazione principale non elenca sorgenti e rimanda a `tsconfig.app.json`. Da questa sessione il controllo è `npx tsc --noEmit -p tsconfig.app.json`, e passa. Le dichiarazioni "type-check passa" delle sezioni precedenti vanno lette con questa riserva; il codice di quelle sezioni passa il controllo vero oggi.

### 16.1 Scelte che ho fatto

1. **Etichette "ROAS".** Ho rinominato le cifre mostrate (colonne, riquadri, export). Non ho rinominato i campi obiettivo ("ROAS Target"), i nomi delle strategie ("Maximize ROAS") e i testi descrittivi.
2. **"Cohort lifetime value"** vale per tutti i settori, non solo iGaming. "Projected Revenue" nel riepilogo degli export non era nell'elenco e resta.
3. **Serie mensile del grafico What-if**: etichettata "LTV:CAC (12M)" perché è la curva a 12 mesi.
4. **Campo del valore nell'editor**: un solo campo per tutti i modelli al posto di "Avg Order Value".
5. **Lifetime NGR per FTD in Assumptions**: il campo mostra la media pesata sugli FTD, quindi cambia anche quando sposti budget tra canali di valore diverso. La modifica si applica con Invio o uscendo dal campo. Viene riscalato anche il valore di ripiego dei canali senza valore proprio.
6. **Costi operativi**: il campo sta nel pannello della Timeline, non in `MultiMonthGlobalSettings`, che non è mai mostrato.
7. **Tetto FTD**: vuoto o 0 significa nessun tetto. Nella Timeline le quote dei canali sono calcolate sul budget assegnato, così il mese al budget del piano spende quanto il piano; a budget diversi il tetto non viene riapplicato mese per mese.
8. **Valuta base EUR.** Chi aveva scelto una valuta diversa da EUR e USD torna a EUR. Nell'onboarding gli importi scritti (budget, CPA, LTV) sono nella valuta scelta e vengono convertiti quando il piano è creato; fasce e limiti di budget dell'onboarding hanno le stesse cifre in entrambe le valute. Le cifre scritte nella chat dell'assistente AI non vengono convertite.
9. **Scenario Comparison**: mostra tutti gli scenari salvati affiancati, senza selettore. Il vecchio confronto tra scenari della Timeline è stato tolto perché quegli scenari non si potevano salvare.
10. **Churn del What-if**: rinominato il cursore invece di trasformarlo in un valore assoluto, perché sui piani iGaming il churn è già deciso dalla retention.
11. **Strategie e canali a canone**: la quota diventa il canone e il traffico stimato segue il canone allo stesso costo per visita. I canali a canone di categorie non nominate dalla strategia conservano il loro canone.
12. **"Linear" tolta invece di renderla una crescita lineare vera**: era la curva di default e si comportava da "Flat"; renderla crescente avrebbe cambiato i budget di ogni Timeline esistente.
13. **Calibrazione**: i valori M1, M3 e M6 sono cumulati, quindi confronto ciascuno, e la curva che ne risulta, con il valore a vita. Il limite vale dove il piano dichiara un valore a vita (iGaming).
14. **Motore beta**: tolto l'accesso, non il codice.

### 16.2 Cosa resta

- Componenti presenti nel codice ma mai mostrati, non toccati: `BudgetHero`, `ForecastCard`, `SummaryCards`, `AutoOptimizer`, `MultiMonthGlobalSettings`, `EfficiencyAlertBanner`. Non hanno ricevuto né le nuove etichette né la conversione di valuta.
- `STATO_ATTUALE.md` (non tracciato) descrive ancora l'interruttore del motore beta.
- Non verificato a schermo, solo con i test automatici: l'aspetto dei nuovi campi e avvisi nel browser, PDF ed Excel in USD, il link condiviso in USD su un server reale.
- Punti aperti delle sezioni 9 e 11.11 non citati qui.

### 16.3 Numeri finali

Script indipendente: 145 su 145. Unit test: 140 file, 3302 test. Lint, build, type-check: passano. E2E: 23 su 23.

| Piano | Cost per FTD | Lifetime ROAS | FTD | Net per month |
|---|---:|---:|---:|---:|
| Demo iniziale, 50.000 | 65,83 € | 1,67x | 759 | 33.449 € |
| Onboarding iGaming, 50.000, senza mercati | 167,40 € | 1,44x | 299 | −17.567 € |
| Onboarding iGaming, 50.000, India, Nigeria, Vietnam | 65,53 € | 1,35x | 763 | −19.527 € |

Il piano demo non ha un settore impostato, quindi il suo "Net per month" è valore a vita meno spesa; nei due piani iGaming è NGR del primo mese meno spesa, con retention 0,55.
