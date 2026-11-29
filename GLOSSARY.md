# Glossary

Domain language of Krankenbuch. Code uses the English term; the UI shows the German one.

### Person

Someone whose doses and symptoms are logged, usually a child. Has a name (unique, case-insensitive), a color for quick recognition and an optional birth date. No weight: the app never calculates doses (ADR 0005).
_UI:_ Person. _Avoid:_ patient, profile, user.

### Entry

One logged observation for one person on a date with an optional time, never later than now. It holds at least one of: a dose, one or more symptoms, a temperature. A note is optional and never enough on its own. There are no time spans; a symptom lasting several days is logged as separate entries (ADR 0004).
_UI:_ Eintrag. _Avoid:_ event, record, log item.

### Dose

The medication part of an entry: a medication plus an optional amount in the medication's unit.
_UI:_ Gabe. _Avoid:_ intake, administration.

### Medication

A catalog item that can be given: name, unit, optional minimum interval. One level only; it may be named after an active ingredient ("Ibuprofen") or a product ("Cortison Nasenspray") (ADR 0003).
_UI:_ Medikament. _Avoid:_ drug, product, active ingredient (Wirkstoff).

### Unit

The unit a medication's dose amount is given in: `mg`, `ml`, `spray`, `drop`, `piece`.
_UI:_ mg, ml, Sprühstoß, Tropfen, Stück.

### Minimum interval

Optional number of hours a user may set on a medication in Einstellungen: more than 0, at most 72, decimals allowed. It is only used to show the earliest next dose; nothing is ever blocked or warned about (ADR 0005). Never pre-filled by the app.
_UI:_ Mindestabstand.

### Symptom

A catalog item describing a complaint, e.g. Fieber, Bauchweh, Erbrechen. No severity; details go in the note.
_UI:_ Symptom.

### Temperature

Body temperature in °C with one decimal, a dedicated field of an entry. It does not imply the symptom "Fieber".
_UI:_ Temperatur.

### Catalog

All medications and symptoms. Typing an unknown name while logging creates a catalog item; a name that matches an existing item of the same kind regardless of case reuses it, and for a medication the typed unit must match. Items can be renamed, archived, merged and deleted (ADR 0003). A fresh install is seeded with Ibuprofen and Paracetamol (both mg, no minimum interval) and twelve common symptoms.
_UI:_ Katalog.

### Suggestion

A catalog item offered as a chip when logging for a person. Suggestions are the non-archived items, the ones used most by that person first (medications by number of doses, symptoms by number of entries), then by name. The first few are shown; the rest are reached by search or "weitere…".
_UI:_ Vorschlag.

### Last amount

The amount of a person's most recent dose of a medication, pre-filled when that medication is chosen for that person. It is never taken from another person, and nothing is pre-filled if that dose had no amount. This is not a dose suggestion (ADR 0005): it only repeats what was logged.
_UI:_ Menge (vorbefüllt).

### Archived

A catalog item that is still referenced by entries but no longer offered as a suggestion. Deleting a referenced item archives it; deleting an unreferenced item removes it. An archived item still shows in the history, is restored on request, and is also restored when its exact name is typed while logging or when an item still offered is merged into it.
_UI:_ archiviert.

### Merge

Moving all entries from one catalog item to another of the same kind and deleting the source. Used to clean up duplicates such as "IBU" and "Ibuprofen".
_UI:_ zusammenführen.

### Untimed entry

An entry with a date but no time. Shown at the top of its day as "ganztags"; in the dose status shown as "heute"/"gestern" instead of an elapsed time.
_UI:_ ohne Uhrzeit, ganztags.

### Dose status

On the Erfassen tab, per selected person: for each medication the latest dose within the last 24 hours (untimed doses: dated today or yesterday), with the elapsed time and, if a minimum interval is set and the dose is timed, the earliest next dose (dose time plus minimum interval) while it still lies in the future. "Erneut geben" pre-fills the entry form with that dose's medication, amount and symptoms, given now; it never saves.
_UI:_ zuletzt gegeben, frühestens ab, Erneut geben.

### Overview

Statistics for one person over the last 30 days: medications counted by number of doses, symptoms counted by days on which they occurred.
_UI:_ Übersicht.

### Backup

A JSON file with all data. Restoring replaces everything after confirmation; there is no merge (ADR 0001).
_UI:_ Sicherung, exportieren, wiederherstellen.
