# 0001 – Daten nur lokal, Sicherung ersetzt komplett

**Status:** angenommen (2026-11-28)

## Kontext

Bei Kindern geben oft mehrere Personen Medikamente. „Wann zuletzt gegeben?“ stimmt nur, wenn alle Gaben auf einem Gerät landen. Ein echter Sync bräuchte ein Backend, und Gesundheitsdaten lägen dann in der Cloud. Die App soll wie ChargeLog als reines Frontend auf GitHub Pages laufen.

Aktuell pflegt nur ein Handy die Daten.

## Entscheidung

- Alle Daten liegen ausschließlich in IndexedDB auf dem Gerät. Es gibt kein Backend und keinen Sync.
- Export und Import als JSON-Sicherung. Der Import **ersetzt** nach Bestätigung alle Daten, Zusammenführen gibt es nicht.
- Jeder Datensatz bekommt eine UUID als `id` sowie `createdAt` und `updatedAt`. Damit bleibt ein späterer Abgleich zwischen Geräten möglich, ohne die Daten zu migrieren.

## Folgen

- Mehrere Geräte sind in v1 nicht vorgesehen.
- Geht das Gerät verloren, sind die Daten ohne Sicherung weg.
- Die UUIDs kosten etwas Speicher und sind beim Debuggen weniger lesbar als fortlaufende Nummern.
