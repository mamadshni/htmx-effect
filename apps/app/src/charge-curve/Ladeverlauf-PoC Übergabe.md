# Übergabe: Ladeverlauf (Graph / Tabelle)

Stand: 25.11.2026 · Online-Fassung: https://claude.ai/artifact/1uEUJzNQ9g1BUWCwwT7hKZ

## Worum es geht

Der PoC `/graph` zeigt den Ladeverlauf einer Ladesitzung als Graph oder als paginierte Tabelle, umschaltbar über Tabs, und aktualisiert sich live, solange geladen wird. Die Tabelle ist die einzige Datenquelle des Graphen: Jeder Messwert steht genau einmal im HTML. Ziel ist WCAG 2.2 AA; der Graph ist per Tastatur und Screenreader vollständig bedienbar.

Übernommen werden sollen die Bausteine (Graph-Element, Tabs, paginierte Tabelle, Zeichen- und Zeitlogik) und die Barrierefreiheits-Regeln unten. Spielwiese und nicht für das Produkt gedacht: die Vergleichsseite `/graph/compare` mit ihren Auswahlfeldern, die JSON-Datenbank und der simulierte Wallbox-Fiber.

Stand: Branch `dashboard-poc`. Getestet in Chrome (ARIA-Attribute und Accessibility-Baum per Playwright), nicht mit einem echten Screenreader.

## Aufbau und Schnittstellen

Vier Bausteine sind fürs Produkt gedacht; sie kennen weder htmx noch einander, außer über das `source`-Attribut des Graphen. Alle Pfade unter `apps/app/src/charge-curve/`.

| Baustein | Datei | Schnittstelle | Ins Design-System? |
| --- | --- | --- | --- |
| `<charge-chart>` (Graph + Slider) | `client/charge-chart.ts`, `draw.ts`, `chart.tsx` | Attribute `source`, `live`, `min-minutes`, `curve`, `points`, `gap-minutes`, `gaps`; Werte als `<data value="minute,kW,kWh">` | Nein, fachlich; bleibt Produktkomponente |
| Tabs Graph / Tabelle | `client/tabs.ts`, `ViewTabs` in `views.tsx` | ARIA-Markup: `role="tablist"`, `role="tab"` mit `aria-controls`, `role="tabpanel"`; optional `data-view` | Ja, generisch |
| `<paged-table>` | `client/paged-table.ts` | Attribute `page-size`, `label`; umschließt eine normale `<table>` | Ja, generisch |
| Messwert-Tabelle | `readings-table.tsx` | `ReadingsTable`, `ReadingRows`; Zeit-Zelle enthält das `<data>` | Nein, fachlich |
| Zeit- und Formatlogik | `time.ts` | `toSamples`, `sessionStart`, `minuteAt`, `elapsed`, `sampleDate` | Nein, Domäne |

Fürs Design-System fehlen bei Tabs und `<paged-table>` noch: Validierung der Eingaben nach dem `assertIs*`-Muster, Texte über `messages.ts` (de/en statt fest Deutsch), die Tastatur für Tabs in `src/keyboard/` statt im Modul, und Browser-Tests.

Zeitwerte: Ein Messwert ist eine Minute seit Mitternacht des Starttags in der Zeitzone der Wallbox, mit Nachkommastellen für Sekunden (`570.5` = 09:30:30). Über Mitternacht zählt sie weiter (1440 = 00:00 am Folgetag).

## Datenfluss und Live-Updates

Die Tabelle ist die einzige Datenquelle: Der Server rendert alle Messwerte als Zeilen, jede Zeit-Zelle enthält ein `<data value="minute,kW,kWh">`, und `<charge-chart source="<Tabellen-id>">` liest diese Werte. Live-Updates hängen deshalb nur Zeilen an.

```mermaid
flowchart TD
  poller["Poller (verstecktes div)<br/>hx-get …/readings?after=letzter Messwert<br/>hx-swap=none: alles kommt Out-of-Band"]
  server["Server: Polling-Route<br/>ReadingsUpdate in views.tsx<br/>Antwort besteht nur aus Out-of-Band-Swaps"]
  tbody["Tabelle (tbody)<br/>neue Zeilen angehängt<br/>verpackt in template"]
  facts["Kennzahlen (dl)<br/>komplett ersetzt<br/>still, keine Ansage"]
  status["Status-Region<br/>nur Inhalt getauscht<br/>nur beim Ende gesendet"]
  next["Nächster Poller<br/>mit neuem after<br/>nach Ende ohne Trigger"]
  chart["charge-chart source=Tabelle<br/>beobachtet die Tabelle<br/>zeichnet neue Werte mit D3"]
  paged["paged-table<br/>verteilt Zeilen auf Seiten<br/>Fokus und Seite bleiben"]
  poller -- "alle 2 s" --> server
  server --> tbody & facts & status & next
  tbody --> chart & paged
```

Graph und Seitennavigation reagieren über `MutationObserver` auf neue Zeilen; der Server muss sie nicht kennen.

**Fallstricke, die der PoC gelöst hat:**

- **Tabellenzeilen out-of-band:** `<tr>` in einem `<div>` verwirft der HTML-Parser. Die Antwort verpackt sie als `<template><tbody hx-swap-oob="beforeend:#…-rows">…</tbody></template>`; htmx 2 holt Out-of-Band-Inhalte aus `<template>`.
- **Live-Region nie ersetzen:** Die Status-Region bekommt `hx-swap-oob="innerHTML"`, nicht `true`. Ein ersetztes Element mit `role="status"` wird nicht angesagt.
- **Ende der Ladung:** Die letzte Antwort ersetzt den Graphen einmal komplett, damit die x-Achse am letzten Messwert endet. htmx 2 setzt den Fokus danach über die `id` wieder; der Slider springt dabei ans Ende.
- **Graph im versteckten Tab:** Startet die Seite mit `?view=table`, misst der `ResizeObserver` Breite 0 und überspringt die Skalierung; beim Umschalten misst er neu. Gezeichnet wird trotzdem, weil das SVG eine feste viewBox hat.
- **Skript-Reihenfolge:** Das Modul-Skript läuft erst nach dem Parsen. Beim Start des Graphen steht die Tabelle darum schon im DOM. Lädt man es früher, muss der Graph auf die Quelle warten.
- **`<data>` in der Tabelle, nicht im Graph:** Kinder eines `role="slider"` gelten als reine Darstellung und sind für Screenreader unsichtbar. Darum kann die Tabelle nicht im Graph-Element stecken.
- **Ohne `source`** liest der Graph seine eigenen `<data>`-Kinder (so auf `/graph/compare`).

## Barrierefreiheit: was die Umsetzung halten muss

Ziel ist WCAG 2.2 AA. Die folgenden Punkte sind im PoC umgesetzt und sollten bei der Übernahme nicht verloren gehen; in Klammern das jeweilige Kriterium.

### Graph (`<charge-chart>`)

- **Ein Slider statt eines stummen Bildes.** Das Element hat `role="slider"`, `tabindex="0"`, `aria-label` („Ladekurve von … an …“) und `aria-valuetext` mit dem vollen Wert: „13:27:10 Uhr: Ladeleistung 0,0 kW, Lademenge 5,24 kWh“. `aria-valuenow` ist nur der Index des Messwerts, darum ist `aria-valuetext` Pflicht (1.1.1, 4.1.2).
- **Tastatur:** ←/→ und ↓/↑ ein Messwert, mit Shift 10, Bild auf/ab 10, Pos1/Ende erster/letzter (2.1.1). Fokusrahmen über `:focus-visible` (2.4.7).
- **Zeiger ohne Ziehen:** Ein Tipp auf den Graph springt zum nächsten Messwert; Ziehen ist nur eine Abkürzung (2.5.7, neu in 2.2).
- **SVG und Tooltip sind `aria-hidden`.** Alles, was dort steht, liefert der Slider als Text. Sonst liest der Screenreader Achsenbeschriftungen ohne Zusammenhang.
- **Keine Ansage bei jedem Polling.** Solange der Slider den Fokus hat, folgt er neuen Messwerten nicht; `aria-valuetext` bleibt stehen. Mit Ende springt man zum neuesten Wert, nach dem Verlassen folgt er wieder. Ohne diese Regel sagt VoiceOver/NVDA alle 2 s einen neuen Wert an.
- **Platzhalter mit Inhalt:** Bevor die Kurve erscheint, sagt der Slider „Ladevorgang gestartet, die Ladekurve erscheint nach 3 Minuten“.
- **Bewegung:** Bei `prefers-reduced-motion` keine D3- und Tooltip-Übergänge (2.3.3 ist AAA, aber billig).

### Tabelle als Alternative

- **Die Tabelle ist die Textalternative zum Graphen** und muss darum vollständig und live sein: Neue Messwerte kommen als Zeilen dazu (1.1.1). Das ist der Grund, warum sie die Datenquelle des Graphen ist.
- Echte Tabellen-Semantik: `<caption>` (versteckt), `<th scope="col">` für Spalten, die Zeit als `<th scope="row">` (1.3.1).
- Neue Zeilen werden **nicht** angesagt; das würde ständig unterbrechen.

### Paginierung (`<paged-table>`)

- Navigation als `<nav>` mit Namen („Seiten: Messwerte: …“); Seitenknöpfe heißen „Seite 3“, die aktuelle trägt `aria-current="page"`.
- Vor/Zurück am Rand sind `aria-disabled`, nicht `disabled`: Ein deaktivierter Knopf verliert den Fokus, und Tastaturnutzer landen auf `<body>` (2.4.3).
- Beim Blättern sagt eine höfliche Live-Region „Seite 2 von 3, Zeilen 11 bis 20“ an (4.1.3).
- Wird die Navigation neu aufgebaut (neue Seite kommt hinzu), bekommt der zuvor fokussierte Knopf den Fokus zurück. Neu aufgebaut wird nur, wenn sich Seitenzahl oder aktuelle Seite ändern, nicht bei jedem Polling.
- Zeilen anderer Seiten sind `hidden`, nicht entfernt. Ohne JavaScript stehen alle Zeilen da.
- Zielgröße der Knöpfe mindestens 24 × 24 px (2.5.8); im PoC 36 px.

### Tabs Graph / Tabelle

- ARIA-Tabs mit automatischer Aktivierung: ←/→ (umlaufend), Pos1/Ende; nur der gewählte Tab ist per Tab-Taste erreichbar (roving tabindex). Panels sind `role="tabpanel"` mit `aria-labelledby`.
- Jeder Tab ist zugleich ein Link auf `?view=graph|table`. Ohne JavaScript funktioniert der Umschalter, und die Adresse merkt sich die Ansicht.
- Klicks mit Modifikator (Strg/Cmd) öffnen den Link normal.

### Status und Live-Updates

- Der Status ist eine Live-Region mit `role="status"`; beim Ende sagt sie „Ladevorgang Beendet“ an (4.1.3). „Ladevorgang“ steht versteckt davor, damit die Ansage ohne Kontext verständlich ist.
- **Wichtig:** Die Region bleibt im DOM, nur ihr Inhalt wird getauscht (`hx-swap-oob="innerHTML"`). Wird sie als Ganzes ersetzt, sagt kein Screenreader etwas an.
- Sie wird nur beim tatsächlichen Statuswechsel mitgeschickt, nicht bei jedem Polling.
- Kennzahlen (Lademenge, Dauer, …) werden still aktualisiert, ohne Live-Region.

### Sprache

- `lang="de"` auf der Seite, englische Abschnitte mit `lang="en"` (3.1.2).

## Offene Punkte und Entscheidungen

Im Produktumfang verletzt nur noch der Kontrast der Leistungslinie WCAG 2.2 AA; er braucht eine Design-Entscheidung. Der Rest sind Abweichungen vom Grobkonzept oder Grenzen des PoC.

| Thema | Stand im PoC | Wer entscheidet |
| --- | --- | --- |
| Kontrast Leistungslinie (1.4.11, AA) | Grün `#5e9e5e`: 3,22:1 auf Weiß, 2,95:1 auf den grauen Streifen; gestrichelte Lücken mit 75 % Deckkraft ca. 2,2:1. Gefordert sind 3:1. | Design |
| Windows-Kontrastmodus | Nur die beiden Linienfarben sind angepasst. Achsentexte, Streifen und Konturen behalten feste Farben, auf schwarzem Grund schlecht lesbar. Keine WCAG-Pflicht, ungetestet. | Design, dann Entwicklung |
| Kennzahlen über dem Graph | Sechs Werte (Start, Ende, Dauer, Lademenge, Spitzenleistung, Ladestand) statt drei im Entwurf (Lademenge, Max., Ø Ladeleistung) | Produkt, Design |
| Hinweis „Zwischenmesswerte nicht zur Abrechnung“ | Fehlt noch | Produkt |
| Datum in der Spalte „Zeit“ | In der ersten Zeile und bei Tageswechsel, nicht in der letzten. Bei laufender Ladung ist die letzte Zeile vorläufig. | Design |
| Uhrzeit mit Sekunden | Ja, wenn nicht null („13:17:10 Uhr“). Die Wallbox misst teils alle 10 s; ohne Sekunden stehen gleiche Zeiten untereinander. | Design |
| Spalte „Abstand“ | Entfernt, weil nicht im Entwurf. Lücken zeigt nur noch der Graph (gestrichelt). | Design |
| Erste angezeigte Seite | Seite 1 (älteste Messwerte). Bei laufender Ladung wäre die letzte Seite evtl. nützlicher. | Produkt |
| Große Datenmengen | Alle Messwerte stehen im HTML. Bei sehr langen Ladungen mit Tausenden Messwerten prüfen; serverseitige Paginierung hätte zur Folge, dass der Graph wieder eigene Daten braucht. | Entwicklung |
| Sitzungsauswahl auf `/graph/compare` | Sendet bei jeder Änderung ab (verletzt 3.2.2). Nur PoC, nicht übernehmen. | – |

Auch offen: eine Zeile in `CLAUDE.md` oder einer Produkt-Richtlinie, die WCAG 2.2 AA als Ziel festhält; bisher steht das nirgends im Repo.

## Test-Checkliste für die Umsetzung

Der PoC ist nur in Chrome über den Accessibility-Baum geprüft. Vor dem Release mindestens VoiceOver (Safari) und NVDA (Firefox oder Chrome) durchspielen.

**Screenreader**

- [ ] Graph fokussieren: Name, Rolle „Schieberegler“ und voller Wert werden angesagt.
- [ ] Pfeiltasten, Pos1/Ende: jeder Schritt sagt Uhrzeit, Leistung und Lademenge an.
- [ ] Laufende Ladung, Graph fokussiert: 30 s abwarten, es kommt keine Ansage. Ende drücken: neuester Wert.
- [ ] Ladung endet ohne Fokus auf dem Graph: „Ladevorgang Beendet“ wird einmal angesagt.
- [ ] Ladung endet mit Fokus auf dem Graph: Fokus bleibt auf dem Graph (htmx stellt ihn über die `id` wieder her; im PoC nicht beobachtet).
- [ ] Tabs: „Graph, Registerkarte, ausgewählt, 1 von 2“; → wechselt Ansicht und Fokus.
- [ ] Tabelle: Spaltenüberschriften werden beim Navigieren mit angesagt; die Zeit-Spalte gilt als Zeilenüberschrift.
- [ ] Blättern: „Seite 2 von 3, Zeilen 11 bis 20“; am Rand bleibt der Fokus auf „Vorherige Seite“.
- [ ] Laufende Ladung in der Tabellenansicht: neue Zeilen unterbrechen nicht, der Fokus auf einem Seitenknopf bleibt.

**Tastatur und Darstellung**

- [ ] Alles ohne Maus erreichbar, Fokus immer sichtbar und nicht verdeckt (2.4.7, 2.4.11).
- [ ] 200 % und 400 % Zoom bzw. 320 px Breite: nichts abgeschnitten, kein horizontales Scrollen außer in der Tabelle (1.4.4, 1.4.10).
- [ ] Touch: ein Tipp auf den Graph setzt den Slider (2.5.7).
- [ ] `prefers-reduced-motion`: keine Übergänge.
- [ ] Ohne JavaScript: Tabs laden die Ansicht per Link, Tabelle zeigt alle Zeilen.

**Automatisierbar**

- [ ] axe-core in den Browser-Tests für Detailseite, beide Ansichten.
- [ ] Unit-Tests für `<paged-table>` (Seitenfenster mit „…“, Fokus nach Neuaufbau, Zeilen anhängen) und Tabs (Tastatur, `aria-selected`, `hidden`), sobald sie ins Design-System wandern.
- [ ] Test, dass ein Polling-Ergebnis die Status-Region nicht ersetzt, sondern nur ihren Inhalt.
