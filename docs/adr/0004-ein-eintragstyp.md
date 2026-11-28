# 0004 – Ein einheitlicher Eintragstyp ohne Zeitspannen

**Status:** angenommen (2026-11-28)

## Kontext

Typische Einträge sind „IBU 150 mg wegen Fieber 39,7 und Bauchweh“, „nur Erbrechen“ oder „Fieber gemessen 38,2“. Getrennte Typen für Gabe, Symptom und Messung bräuchten eigene Formulare und würden zusammengehörende Dinge auseinanderreißen.

## Entscheidung

- Es gibt einen Eintragstyp: Person, Datum, optionale Uhrzeit, optional eine Gabe (Medikament + optionale Menge), null bis viele Symptome, optional eine Temperatur (°C, eine Nachkommastelle) und optional eine Notiz.
- Mindestens eine Gabe, ein Symptom oder eine Temperatur muss gesetzt sein. Eine Notiz allein reicht nicht.
- Eine Temperatur setzt das Symptom „Fieber“ nicht automatisch.
- Symptome haben keinen Schweregrad. Details wie „wird stärker“ gehören in die Notiz.
- Es gibt keine Zeitspannen (von bis). Mehrtägige Symptome werden als einzelne Einträge erfasst. Die Übersicht zählt Symptome deshalb nach **Tagen mit Vorkommen**, Medikamente nach **Anzahl der Gaben**.

## Folgen

- Ein Formular deckt alle Fälle ab.
- Pro Eintrag gibt es höchstens eine Gabe. Bekommt jemand zwei Medikamente gleichzeitig, sind das zwei Einträge.
