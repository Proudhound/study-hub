# Testpipeline

**Status:** Kernlogik-/Prototyp-Checks plus Typecheck und Build des isolierten React-PWA-Grundgerüsts. Keine API oder produktive Fachdatenspeicherung.

## Lokaler Einstieg

Voraussetzung: Node.js >= 22.16, npm und Git.

1. npm ci
2. npm run check:public
3. npm run check:source
4. npm test

Die bestehenden Tests verwenden Node-Bordmittel; `npm ci` installiert die gepinnten Frontend- und Build-Abhängigkeiten. `npm run check` ergänzt Typecheck und PWA-Build. Node 22 nutzt für die kleinen TypeScript-Prototypen das experimentelle Strip-Types-Feature. Das PWA-Scaffold enthält jetzt TypeScript-Compiler und Build samt Lockfile.

## CI auf GitHub Actions

Die Datei .github/workflows/ci.yml startet bei jedem Pull Request, Push auf main und manuell:

- Auschecken mit minimalen Rechten (kein persistierter Credential-Token).
- Node.js 22 und npm ci mit Lockfile.
- Schutzkontrolle des öffentlichen Repositories gegen verbotene Dateitypen, typische Key-Signaturen und geheime Laufzeitdateien.
- Syntaxkontrolle der vorhandenen .ts-Quelldateien.
- Node-Test-Suite für Credit-Aggregation, Anerkennung ohne Doppelzählung, ungewählte Wahloptionen, Nullpunkt und Obergrenze, Theme-Auswahl und Widget-Registry.
- Syntax- und Kontrakttests für die statische Dashboard-Vorschau: Navigation, Demo-Daten, Themes, Widget-Sichtbarkeit/Reihenfolge und sichere Layout-Normalisierung.

Die CI hat nur contents: read und benötigt **keine Secrets**. Sie lädt keine persönlichen Studieninformationen hoch.

## Was diese Pipeline noch NICHT leistet

- Der statische UX-Prototyp unter `prototypes/dashboard/` hat JS-Syntax- und Kernkontrakttests; das neue React-Grundgerüst liegt separat unter `apps/web/`; React-Komponententests folgen.
- Manueller Chromium-/Mobildesign-Check ist vor dem Human-Review separat festzuhalten; CI führt aktuell keinen echten Browser-E2E-Test aus.
- Weder API-/PostgreSQL-Integrationstests noch Docker-Compose-Deploymentchecks (Dienste noch nicht implementiert).
- Die PWA besitzt einen separaten `tsc`-Lauf. Die älteren TS-Kernbausteine nutzen weiterhin strip-types.
- Kein echter Backup/Restore-Test, bevor lokale Datenspeicherung und das manuelle Backup-/Restore-Paket implementiert sind.
- Kein vollständiger Secret-Scan: der Repo-Guard ist eine präventive Zusatzprüfung, kein Ersatz für GitHub Secret Scanning und manuelle Reviews.

Diese Lücken sind in der Entwicklungs-Roadmap erfasst und werden geschlossen, sobald der jeweilige Anwendungsteil existiert.

## Bei späteren PRs erweitern

- Frontend: typecheck, ESLint, Vitest/React Testing Library, Vite-Build, Playwright E2E.
- Backend: Fastify-Tests, Datenbankmigrationen, PostgreSQL im CI-Service und isolierte Berechtigungstests.
- Infrastruktur: Compose-Validierung, Image-Scan, Dependency Audit, Backup-/Restore-Smoke-Test.
- Accessibility: Tastaturnavigation, Farbkontrast, Light/Dark und mobil.
- Kein Deployment nach CI ohne getrennt eingerichtete, geschützte Umgebung und explizite Freigabe.

## WI-002 Browser-Verifikation

`npm run build && npm run preview` starten, in frischem Browserprofil unter localhost öffnen, bis „Offline-Start bereit“ angezeigt wird. In DevTools offline schalten, neu laden und erneut starten. Für Updates einen neuen Build bereitstellen, „Nach Updates suchen“ wählen, auf den Update-Hinweis warten und erst nach Klick auf „Update übernehmen“ aktivieren. Mehrere Tabs müssen das erzwungene Update blockieren. Fehlerhaften Build (fehlendes Precache-Asset) separat mit synthetischen Testdaten prüfen. In Cache Storage darf ausschließlich der App-Shell-Allowlist-Cache entstehen; fremde Cache-Namen bleiben bestehen. Browserinstallation auf Edge, Chrome, Firefox und Safari einschließlich unterstützter mobiler Plattformen manuell prüfen; Plattformgrenzen und NOT RUN separat dokumentieren. Browser-E2E-Suite in WI-006.

Optionaler wiederholbarer Chromium-Smoke-Test (synthetische Daten, temporärer Server/Browserprofil): `npm run build`, Python mit Playwright in separater Testumgebung installieren und `python -m playwright install chromium` ausführen; dann `python tests/browser/pwa_smoke.py`. Optional `CHROMIUM_EXECUTABLE` auf einen vorhandenen Chromium-Pfad setzen. Nur in einem isolierten Testcontainer ohne Sandbox-Unterstützung `PWA_TEST_ISOLATED_NO_SANDBOX=1` verwenden. Der Test ersetzt keine native Installation auf Hardware oder unabhängige QA.

## WI-004 Datenvertrag und Migrationen

`npm run check` prüft zusätzlich die Metadaten-/Revisionsregeln und den TypeScript-Vertrag. Der Browser-Test verwendet echte IndexedDB mit getrennten synthetischen Testdatenbanken, keine produktive App oder echte Studiendaten. Er ist separat ausführbar:

```sh
npm ci
python -m playwright install chromium
python tests/browser/data_contract.py
```

Python mit Playwright in separater Testumgebung installieren; optional `CHROMIUM_EXECUTABLE` setzen. `PWA_TEST_ISOLATED_NO_SANDBOX=1` ausschließlich im isolierten Testcontainer ohne Sandbox-Unterstützung verwenden. Das Skript startet einen temporären lokalen Vite-Testserver, öffnet zwei Tabs im selben frischen Browserkontext und prüft stabile IDs, konkurrierende und veraltete Änderungen, Duplikate, Zustimmung, v1→v2/v1→v3, Referenzen, fehlende Schritte, atomaren Abbruch, zukünftige Version, Versionsrennen und blockierte/abgebrochene Mehrtab-Migrationen. Es verwendet ausschließlich `tests/browser/data_contract*`; die Dateien werden nicht in die PWA gebaut. Chromium-Verifikation ist keine unabhängige QA oder vollständige Edge/Firefox/Safari-/Mobil-Matrix. Die UI-Integration und Persistenz-/Backup-Tests sind nachgelagert.

**Regressionen QA-01 / R-01 / R-02:** Der gleiche Browserlauf prüft zusätzlich vollständige Validierung und unveränderte Daten/Version bei abgelehnten Migrationen mit mehreren Requests, ungültige Daten beim normalen Öffnen, positive v1→v2/v3-Pfade, native Request-Fehler, ungültige Request-Typen, fehlgeschlagene initiale Erstellung und Cursor-Fortsetzung. Die Fehlerfälle sind mit ausschließlich synthetischen Testdaten reproduzierbar.

Die native Fehlerklassifikation (QA-02) wird zusätzlich durch einen echten ConstraintError und eine isolierte, begrenzte Origin-Quota (Chromium-CDP) geprüft; in beiden Fällen müssen Daten und Schema-Version unverändert bleiben.
