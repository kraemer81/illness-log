# Krankenbuch

PWA for logging medication doses, symptoms and body temperatures of several people (typically children) and seeing at a glance when something was last given (Svelte 5, TypeScript, Vite, Dexie). Sibling project of ChargeLog; it follows the same structure and conventions.

## Language

- **English** for all code, identifiers, code comments, commit messages and agent-facing docs (`CLAUDE.md`, `GLOSSARY.md`, `docs/agents/`).
- **German** for human-facing documentation (`README.md`, `docs/adr/`) and for all user-facing UI text (the app is German-only, no i18n layer).
- Issues may be in either language; specs meant for agents are written in English.

## Architecture rules

- UI code talks only to the store (`src/lib/store/store.ts`), never to Dexie directly.
- All data stays on the device (ADR 0001). Every record has a UUID `id` plus `createdAt`/`updatedAt`.
- Entry dates and times are local strings, the time is optional (ADR 0002).
- The app never suggests doses or medical limits (ADR 0005).
- Store tests run against `fake-indexeddb` with a fresh database per test; Svelte components are not unit-tested.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in `kraemer81/illness-log` (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`. ADRs are written in German.
