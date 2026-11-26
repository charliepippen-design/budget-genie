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
