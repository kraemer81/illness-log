# 0003 – Verwalteter Katalog für Medikamente und Symptome

**Status:** angenommen (2026-11-28)

## Kontext

Dieselben Medikamente und Symptome wiederholen sich ständig. Für die Übersicht und eine spätere Mustererkennung dürfen „IBU“, „Ibu“ und „Ibuprofen“ nicht drei verschiedene Dinge sein. Das Erfassen soll trotzdem schnell bleiben.

## Entscheidung

- Medikamente und Symptome sind eigene Datensätze (der **Katalog**). Einträge verweisen per ID darauf.
- Tippt man beim Erfassen einen unbekannten Namen, wird er direkt im Katalog angelegt, bei Medikamenten zusammen mit einer Einheit. Namen sind innerhalb ihrer Art eindeutig, Groß- und Kleinschreibung zählt dabei nicht.
- Medikamente haben nur **eine Ebene**: Name, Einheit (mg, ml, Sprühstoß, Tropfen, Stück) und optional einen Mindestabstand. Eine Unterscheidung von Produkt und Wirkstoff oder eine Umrechnung von Konzentrationen gibt es nicht.
- Ein Katalogeintrag, der noch in Einträgen verwendet wird, wird beim Löschen nur **archiviert** und taucht dann nicht mehr in den Vorschlägen auf. Ungenutzt wird er wirklich gelöscht.
- **Zusammenführen** hängt alle Einträge auf das Ziel um und löscht die Quelle.
- Eine frische Installation startet mit Ibuprofen und Paracetamol (mg, ohne Mindestabstand) und den Symptomen Fieber, Kopfschmerzen, Bauchweh, Übelkeit, Erbrechen, Durchfall, Schwindel, Husten, Schnupfen, Halsschmerzen, Ohrenschmerzen und Ausschlag. Diese Einträge lassen sich wie alle anderen bearbeiten und löschen.

## Folgen

- Die Auswertung kann sauber über IDs zählen.
- Wer einen Saft in ml statt in mg erfassen will, legt dafür ein eigenes Medikament an. Die Auswertung zählt es dann getrennt.
