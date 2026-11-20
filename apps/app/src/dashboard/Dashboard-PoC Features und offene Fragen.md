# Dashboard-PoC: Features und offene Fragen

Nov 19, 2026 · @Christian

## Überblick

Der PoC zeigt eine konfigurierbare Startseite für das Fuhrparkmanagement-Tool (E-Mobilität). Nutzer stellen ihre Monats- und Jahres-KPIs als Widgets in einem 12-Spalten-Raster zusammen und bearbeiten das Layout direkt auf der Seite.

## Startseite (Ansicht)

Die Startseite folgt dem UX-Konzept: Begrüßung, ein Hinweis und darunter „Ihre Übersicht“ mit den Widgets des Nutzers.

- **Begrüßung und Hinweis:** Der Hinweis zu gestörten Ladepunkten verlinkt auf das Widget „Ladepunkte mit Störung“, sofern es auf der Seite ist.
- **Widget-Typen:** Kennzahl (KPI mit Vergleichswert), Balkendiagramm, Donut, Statusverteilung und Tabelle. Diagramme werden als SVG auf dem Server gezeichnet und haben eine unsichtbare Datentabelle für Screenreader.
- **Tabellen sind Widgets:** Die Überschrift sitzt in der Karte, also stehen Tabellen wie jedes andere Widget im Raster. Breite Tabellen scrollen innerhalb der Karte.
- **Zeitraum pro Widget:** Jedes Widget hat eine Auswahl der Zeiträume, die für es sinnvoll sind (KPIs: aktueller Monat, Vormonat, aktuelles Jahr, Vorjahr; Diagramme: letzte 6 oder 12 Monate, aktuelles Jahr, Vorjahr; Stationsdaten: letzte 7, 30 oder 90 Tage). Die Auswahl wird sofort per htmx übernommen und mit dem Layout gespeichert.
- **Vergleichswert bei KPIs:** Ein einzelner Monat wird mit dem Vormonat verglichen, mehrere Monate mit demselben Zeitraum ein Jahr früher.
- **Varianten:** Einige Widgets haben einen Umschalter, z. B. Ladekosten/Betriebskosten, AC/DC oder Gesamt/PV. Auch die Variante wird gespeichert.
- **Menü „…“ pro Widget:** „Startseite anpassen“ und „Widget entfernen“. Das Info-Symbol an der Überschrift erklärt, was das Widget zeigt.
- **Ohne JavaScript:** Zeitraum und Variante funktionieren auch als normales Formular mit Neuladen der Seite.

## Widget-Katalog

Der Katalog umfasst 15 Widgets in vier Kategorien. Jedes Widget legt seine erlaubten Breiten, seine Standardbreite, seine Zeiträume und seine Varianten fest. Breiten sind in Zwölfteln angegeben: 3 = Viertel, 4 = Drittel, 6 = Hälfte, 8 = zwei Drittel, 12 = volle Breite.

| Kategorie | Widget | Typ | Breiten (Standard) | Zeitraum | Varianten |
| --- | --- | --- | --- | --- | --- |
| Finanzen | Gesamtkosten | Kennzahl | 3, 4, 6 (4) | Monat bis Jahr | – |
| Finanzen | Energiekosten | Kennzahl | 3, 4, 6 (4) | Monat bis Jahr | – |
| Finanzen | Gesamtkosten | Balken | 4, 6, 8, 12 (4) | Monatsreihen | Ladekosten / Betriebskosten |
| Finanzen | Kostenvergleich | Balken | 4, 6, 8, 12 (4) | aktuelles Jahr, Vorjahr | – |
| Ladevorgänge | Lademenge | Kennzahl | 3, 4, 6 (4) | Monat bis Jahr | – |
| Ladevorgänge | Ladungen | Balken | 4, 6, 8, 12 (4) | Monatsreihen | AC / DC |
| Ladevorgänge | Durchschnittliche Ladedauer | Donut | 4, 6, 8, 12 (4) | 7, 30, 90 Tage | – |
| Ladevorgänge | Geladene Energie | Balken | 4, 6, 8, 12 (4) | Monatsreihen | Gesamt / PV |
| Ladevorgänge | Letzte Ladevorgänge | Tabelle | 8, 12 (12) | „Neueste zuerst“ | – |
| Ladestationen | Aktueller Status Ihrer Ladestationen | Status | 6, 8, 12 (8) | „Jetzt“ | – |
| Ladestationen | Nutzung Ladestationen | Balken | 4, 6, 8, 12 (4) | 7, 30, 90 Tage | Gesamt / PV |
| Ladestationen | Ladepunkte mit Störung | Tabelle | 6, 8, 12 (6) | „Jetzt“ | – |
| Fuhrpark | Fahrzeugauslastung | Balken | 4, 6, 8, 12 (4) | Monatsreihen | – |
| Fuhrpark | Aktive Fahrzeuge | Donut | 4, 6, 8, 12 (4) | aktueller Monat, Vormonat | – |
| Fuhrpark | Fahrleistung | Balken | 4, 6, 8, 12 (4) | Monatsreihen | – |

„Monat bis Jahr“: aktueller Monat, Vormonat, aktuelles Jahr, Vorjahr. „Monatsreihen“: letzte 6 Monate, letzte 12 Monate, aktuelles Jahr, Vorjahr. Der erste Zeitraum ist jeweils der Standard (bei Tagen: letzte 30 Tage). Die Standard-Startseite zeigt drei KPIs, vier Diagramme, den Stationsstatus und die letzten Ladevorgänge.

## Layout-Modell

Ein Layout ist eine geordnete Liste von Widgets, jedes mit Breite und Einstellungen. Freie Platzierung gibt es bewusst nicht, damit die Komplexität handhabbar bleibt.

- **12 Spalten:** Damit sind Viertel und Drittel möglich, und das Raster bleibt für künftige Breiten offen.
- **Automatische Platzierung:** Die Widgets füllen die Reihen der Reihe nach. Passt ein Widget nicht mehr in den Rest einer Reihe, beginnt es die nächste. Es gibt keine Lücken außer am Ende einer Reihe.
- **Gespeichert wird pro Widget:** Widget-ID, Breite und Einstellungen (Zeitraum, Variante), z. B. `{widget: "ladungen", size: 4, settings: {period: "letzte-12-monate", variant: "dc"}}`.
- **Robust gegen Katalogänderungen:** Beim Lesen werden unbekannte oder doppelte Widgets entfernt, unerlaubte Breiten auf den Standard gesetzt und ungültige Einstellungen verworfen.
- **Ein Breakpoint bei 64rem (1024 px):** Das ist der einzige Breakpoint im Produkt, abgestimmt mit dem Frontend am 19.11.2026.
- **Unter 64rem nur Ansicht:** Das Layout wird automatisch auf 2 Spalten abgeleitet. KPIs nehmen eine Spalte, Diagramme und Tabellen beide. Bearbeiten ist dort nicht möglich; die Seite zeigt einen Hinweis.
- **Höhe:** Die Höhe ist derzeit nicht festgelegt. Jede Reihe ist so hoch wie ihr höchstes Widget (siehe offene Fragen).

## Bearbeitungsmodus

Bearbeitet wird direkt auf der Seite und in derselben Breite wie die Ansicht, damit sichtbar ist, wie das Ergebnis aussieht. „Widgets anpassen“ tauscht nur den Bereich „Ihre Übersicht“ aus; die URL wechselt auf `/dashboard/edit`.

- **Graue Zellen im Hintergrund:** Sie zeigen 12 Spalten und alle belegten Reihen plus eine freie Reihe. Beim Ziehen werden sie live mitgeführt.
- **Ziehen und Ablegen:** Widgets werden am Griff verschoben. Die anderen Widgets rücken während des Ziehens nach. Escape bricht ab.
- **Floating Button und Drawer:** „+ Widgets hinzufügen“ öffnet rechts eine Liste der verfügbaren Widgets, gruppiert nach Kategorie und mit Suche. Widgets werden per Klick angehängt oder direkt an eine Stelle im Raster gezogen; der Drawer schließt sich dabei.
- **Entfernen:** Über das Menü oder durch Ziehen auf den Floating Button, der dabei zu „Hier ablegen zum Entfernen“ wird.
- **Menü pro Widget:** An den Anfang, eine Position nach vorne oder hinten, ans Ende, Breite wählen, Widget entfernen.
- **Entwurf:** Alle Änderungen gehen in einen Entwurf. „Speichern“ übernimmt ihn und verlässt den Modus, „Abbrechen“ verwirft ihn, „Auf Standard zurücksetzen“ setzt den Entwurf auf das Standard-Layout. Die Leiste zeigt, ob es ungespeicherte Änderungen gibt.
- **Tastatur und Screenreader:** Alles, was per Ziehen geht, geht auch über Menüs (Tastaturbedienung aus dem Design System). Nach jeder Aktion liegt der Fokus an einer sinnvollen Stelle, und eine Live-Region meldet das Ergebnis.
- **Ohne JavaScript:** Hinzufügen, Verschieben, Breite und Entfernen funktionieren als Formulare mit Neuladen der Seite.

## Architektur und Übernahme ins Produkt

Der wiederverwendbare Kern (Layout-Regeln, Zeiträume, Platzierung) ist rein und getestet. Daten und Speicherung liegen hinter Effect-Services, deren Platzhalter das Produkt austauscht, ohne die Aufrufer zu ändern.

| Datei | Inhalt | Im Produkt |
| --- | --- | --- |
| `layout.ts` | Layout-Schema und Regeln: hinzufügen, verschieben, Breite, Einstellungen, entfernen, bereinigen; typisierte Fehler | übernehmen |
| `positions.ts` | Platzierung im 12er-Raster, von Server und Browser genutzt | übernehmen |
| `periods.ts` | Zeiträume, Monate und Vergleichszeitraum | übernehmen |
| `catalog.ts` | Widget-Katalog und Standard-Layout | an echte Widgets anpassen |
| `store.ts` | `DashboardStore`: Layout und Entwurf pro Nutzer; jetzt im Speicher | durch Datenbank ersetzen (Layout als JSON pro Nutzer) |
| `data.ts` | `DashboardData`: Kennzahlen; jetzt Demo-Daten | durch echte Abfragen ersetzen |
| `charts.tsx`, `widgets.tsx`, `views.tsx` | Server-Rendering der Diagramme, Karten und Seite | Diagramme und Karten ins Design System prüfen |
| `routes.tsx` | HTTP-Routen, htmx-Antworten, Fehler auf 404/500 | an Produkt-Routing und Nutzerkontext anbinden (jetzt fester Nutzer `demo`) |
| `client/dashboard-edit.ts` | Ziehen und Ablegen im Browser | übernehmen |
| `dashboard.css` | Raster, Karten, Bearbeitungsmodus | Werte durch Design-Tokens ersetzen |

Tests: 18 Unit-Tests (vitest) für `layout.ts`, `periods.ts` und `positions.ts`, aufrufbar mit `pnpm --filter @combo/app test`. Die Bedienung wurde mit Playwright in Chrome bei 360, 390 und 1024 px sowie in Desktop-Breite geprüft, ohne automatisierte Browser-Tests im Repo.

## Offene Fragen

Die wichtigste offene Entscheidung ist die Widget-Höhe: Heute bestimmt der Inhalt die Höhe jeder Reihe. Eine Tabelle neben einem Donut macht die ganze Reihe so hoch wie die Tabelle, und die Zahl der Störungen verändert das Layout.

### Widget-Höhe und Tabellen

Vorschlag: eine feste Zeilenhöhe als Rastereinheit auf dem Desktop, wie bei der Breite (z. B. KPI 1 Zeile, Diagramm 2, Tabelle 2–3). Auf dem Handy bleibt die Höhe automatisch. Alternativen: nur Inhalte begrenzen, Höhe bleibt variabel; oder Masonry ohne gemeinsame Reihen.

- [ ] Feste Zeilenhöhe als Rastereinheit einführen (Vorschlag) oder Höhe variabel lassen?
- [ ] Ist die Höhe pro Widget einstellbar wie die Breite, oder fest je Widget-Typ?
- [ ] Tabellen mit mehr Zeilen: erste N Zeilen plus „Alle anzeigen“ (Link zu einer Detailseite) oder Scrollen in der Karte?
- [ ] Welche Detailseiten gibt es im Produkt, auf die „Alle anzeigen“ verlinken kann?

### Mobile (unter 64rem)

- [ ] Ungerade Zahl von KPIs: Die letzte KPI steht allein in einer Reihe. Soll sie dann die volle Breite nehmen?
- [ ] Tablet: Diagramme nehmen die volle Breite. Ist das gewünscht, oder sollen zwei Diagramme nebeneinander stehen?
- [ ] Tabellen auf dem Handy: horizontal scrollen (heute) oder als Kartenliste darstellen?
- [ ] Reicht der Hinweis „Bearbeiten nur auf größeren Bildschirmen“, oder braucht es mobil eine einfache Bearbeitung (z. B. nur Reihenfolge)?

### Bedienung

- [ ] KPI-Karten: Die Zeitraumauswahl steht über dem Wert. Passt das, oder soll sie ins „…“-Menü?
- [ ] Wer den Bearbeitungsmodus ohne Speichern verlässt (z. B. Navigation weg), behält den Entwurf. Beim nächsten Öffnen ist er wieder da. Gewünscht, oder Warnung beim Verlassen?
- [ ] „Auf Standard zurücksetzen“ ändert nur den Entwurf und wird erst mit „Speichern“ wirksam. Ist das so verständlich?
- [ ] Zeitraum und Variante werden auf der Startseite sofort gespeichert, ohne Bearbeitungsmodus. Passt das zum Konzept?

### Produkt und Daten

- [ ] Gilt das Layout pro Nutzer, pro Rolle oder pro Organisation? Gibt es ein vorgegebenes Standard-Layout je Rolle?
- [ ] Welche Widgets sieht welche Rolle (z. B. Finanzen nur mit Berechtigung)?
- [ ] Aus welchen Systemen kommen die Kennzahlen, und wie aktuell sind sie (Echtzeit, täglich, monatlich)?
- [ ] Welche Teile (Karte, Diagramme, Raster) gehen ins Design System, und wann?
