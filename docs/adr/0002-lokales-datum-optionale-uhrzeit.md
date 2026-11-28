# 0002 – Lokales Datum und optionale Uhrzeit als Strings

**Status:** angenommen (2026-11-28)

## Kontext

Medikamentengaben haben fast immer eine genaue Uhrzeit. Symptome wie Husten oder Schnupfen lassen sich aber oft nur einem Tag zuordnen, und importierte alte Notizen haben teils keine Uhrzeit, die sich auch nicht mehr ableiten lässt.

## Entscheidung

- Ein Eintrag speichert `date` als lokales Kalenderdatum (`YYYY-MM-DD`) und `time` als lokale Uhrzeit (`HH:mm`) oder `null` („ohne Uhrzeit“).
- Es gibt keinen Zeitstempel mit Zeitzone. Gespeichert wird, was die Person auf der Uhr gesehen hat.
- Ein Feld für die Tageszeit (morgens, abends …) gibt es nicht. Das gehört in die Notiz, oder man wählt eine ungefähre Uhrzeit.
- Ein Eintrag darf nicht nach dem aktuellen Zeitpunkt liegen, also weder ein späteres Datum noch heute eine spätere Uhrzeit haben. Wer etwas gleich gibt, erfasst es mit „Jetzt“.
- Innerhalb eines Tages stehen Einträge ohne Uhrzeit oben („ganztags“), danach folgen die übrigen nach Uhrzeit.
- `createdAt`/`updatedAt` sind dagegen technische Metadaten und werden als ISO-Zeitstempel gespeichert.

## Folgen

- Die Einträge sind eindeutig und sortierbar, ohne Ärger mit Zeitzonen oder der Sommerzeit. Es gibt ohnehin nur ein Gerät.
- „Vor 3 h 20 min“ und „frühestens ab“ lassen sich nur bei Einträgen mit Uhrzeit berechnen. Einträge ohne Uhrzeit erscheinen als „heute“ oder „gestern“.
- Bei Reisen über Zeitzonen hinweg können Abstände um die Zeitverschiebung falsch erscheinen. Das nehmen wir in Kauf.
