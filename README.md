# Krankenbuch

Eine Progressive Web App, um Medikamentengaben, Symptome und Fieber mehrerer Personen (vor allem Kinder) zu erfassen und jederzeit zu sehen, wann zuletzt etwas gegeben wurde. Die Oberfläche ist nur auf Deutsch.

Live: <https://kraemer81.github.io/illness-log/>

Gebaut mit Svelte 5, TypeScript (strict) und Vite. Alle Daten bleiben auf dem Gerät in IndexedDB (über Dexie). `vite-plugin-pwa` liefert Manifest, Offline-Cache und den Update-Hinweis.

Die App gibt keine Dosierungsempfehlungen und kennt keine medizinischen Grenzwerte (siehe [ADR 0005](docs/adr/0005-keine-medizinischen-vorgaben.md)).

## Voraussetzungen

- Node.js 26 (siehe `.nvmrc`; mit nvm: `nvm use`)

## Starten

```sh
npm install
npm run dev        # Dev-Server unter http://localhost:5173/illness-log/
```

Den Service Worker gibt es nur im Production-Build. Offline-Modus, Installation und Update-Hinweis lokal ausprobieren:

```sh
npm run build
npm run preview    # http://localhost:4173/illness-log/
```

## Testen

```sh
npm run check      # svelte-check: Typprüfung für .ts- und .svelte-Dateien
npm test           # Vitest, einmaliger Lauf
npm run test:watch # Vitest im Watch-Modus
```

Die Tests prüfen die öffentliche Schnittstelle des Stores (`src/lib/store/store.ts`) gegen eine echte Dexie-Datenbank auf `fake-indexeddb`, mit einer frischen Datenbank pro Test. Svelte-Komponenten werden nicht unit-getestet.

## Deployment

Jeder Push auf `main` startet `.github/workflows/ci.yml`: install → Typprüfung → Tests → Build → Deploy auf GitHub Pages. Der Deploy-Job läuft nur, wenn alle vorherigen Schritte erfolgreich waren. Pull Requests durchlaufen dieselben Prüfungen ohne Deploy.

Die App läuft unter dem Unterpfad `/illness-log/`. Vites `base` sowie `scope` und `start_url` der PWA in `vite.config.ts` müssen zum Repository-Namen passen. Eine Umbenennung des Repositorys ändert die URL, eine installierte App muss dann neu installiert werden.

## Projektstruktur

```
src/
  main.ts                 öffnet den Store und startet die App
  App.svelte              App-Rahmen: Tabs, Theme, Update-Hinweis
  app.css                 Design-Tokens (hell/dunkel) und Basis-Styles
  lib/store/store.ts      Store: gesamte Fachlogik und Persistenz
  lib/store/rules.ts      Fachregeln: Standardeinstellungen, Startkatalog, Validierung
  lib/format.ts           deutsche Formatierung von Zahlen, Datum und Einheiten
  lib/components/         gemeinsame UI-Komponenten
  tabs/                   Erfassen, Verlauf, Einstellungen
public/favicon.svg        Quelle für alle generierten App-Icons (pwa-assets.config.ts)
GLOSSARY.md               Fachbegriffe (Englisch, für Code und Agenten)
docs/adr/                 Architekturentscheidungen
```
