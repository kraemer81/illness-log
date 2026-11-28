# 0005 – Keine Dosierungsempfehlungen und keine medizinischen Vorgaben

**Status:** angenommen (2026-11-28)

## Kontext

Die App dokumentiert Medikamentengaben, oft bei Kindern. Würde sie Dosen vorschlagen oder Grenzwerte vorgeben, entstünde der Eindruck medizinischer Beratung, und falsche Werte könnten schaden.

## Entscheidung

- Personen haben **kein Gewicht**, und die App berechnet keine Dosen.
- Die Dosis wird nur mit der **zuletzt verwendeten Menge derselben Person für dasselbe Medikament** vorbefüllt. Konfigurierbare Standarddosen gibt es nicht.
- Der **Mindestabstand** eines Medikaments ist optional und wird nur von der Person eingetragen, auch beim Startkatalog bleibt er leer. Ist er gesetzt, zeigt die App „frühestens ab“. Beim Speichern prüft und warnt sie **nicht**.
- Eine Tageshöchstmenge gibt es nicht.
- Erinnerungen und Benachrichtigungen gibt es in v1 nicht, denn ohne Backend wären sie nicht zuverlässig.

## Folgen

- Für die Richtigkeit der Abstände und Mengen sind die Nutzer verantwortlich. Die App stellt nur dar, was erfasst wurde.
