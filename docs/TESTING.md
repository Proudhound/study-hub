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

## WI-003 Lokale IndexedDB-Persistenz

Auf dem akzeptierten WI-004-Datenvertrag baut `packages/local-persistence/` auf: ein stabiler Standard-DB-Name `study-hub` je Origin/Profil, typisierte Record-Stores und deklarative atomare Schreib-Batches mit zusätzlicher synchroner Integritätsprüfung über alle registrierten Record-Stores. Schema- und Record-Validierung werden beim Öffnen/Migrieren vor dem Commit im akzeptierten Vertragsmechanismus ausgeführt. Die Schreibschicht verwendet ausschließlich sequenziell ausgelöste native Requests, meldet erst nach erfolgreichem Transaktionsabschluss Erfolg und erhält die native Fehlerursache. Update/Delete setzen die erwartete Revision voraus. Kein roher Verbindungszugriff für App-Aufrufer; keine externe Warteoperation in einer Transaktion. Validatoren sind vertrauenswürdiger synchroner Anwendungscode, kein Schutz gegen fremden Same-Origin-Code. Der derzeitige vollständige Snapshot aller registrierten Stores zur Validierung ist nur für kleine technische Daten ausgelegt; Fachschemas benötigen später gezielte Integritäts-/Performanceprüfungen.

Die neutrale technische App-Shell erzeugt ausschließlich nach expliziter Aktion die getrennte `study-hub-synthetic-diagnostics`-DB, mit zwei synthetischen Teststores, keine produktiven Fachdatensätze oder produktive DB. Der Statusbereich zeigt Fehler, Abbruch, gesonderte Zustimmung je Quell-/Zielversion, Wiederholungsversuch und Persistenzhinweis. Bei blockierten nativen Requests kann eine erneute Probe auf Tab-Schluss warten; der Nutzer kann abbrechen, eine neue Zustimmung ist erforderlich. Schema-Migration ist getrennt von PWA-Update; bereits erfolgreich abgeschlossene Migrationen sind nicht durch Wechsel des App-Builds rückgängig zu machen. Keine stillen Resets, keine Daten im Netz, Cache oder localStorage. Persistenz ist keine Datensicherung, kein Verschlüsselungsversprechen. Keine echten Studiendaten vor getestetem Restore.

Reproduktion (Node 22.16+, isoliertes Chromium mit Python Playwright, siehe WI-002):

```sh
npm ci
npm run check
python tests/browser/local_persistence.py
python tests/browser/data_contract.py
python tests/browser/pwa_smoke.py
```

Die neue Suite führt eine echte PWA mit temporärem persistierendem Profil aus: synthetische Metadaten/Payload nach Offline-Reload und vollständigem Browserneustart identisch, kein erzeugter Datensatz im App-Shell-Cache, keine Netzübertragung bei CRUD, kein localStorage-Fallback. Separater nativer Vite-Testharness prüft mehrere Stores und atomaren Rollback, Revision/Duplikate, mehrere Tabs, Consent/Blocked/Abbruch, zukünftige Version, echte Chromium-Quota und simulierten StorageUnavailable. Persistenzanfrage nativ im Browser; granted/denied/unsupported/error zusätzlich mit deterministischen Test-Doubles in Node. Browser-Matrix/CI bleiben gesonderte Nachweise (#48), kein Deployment oder echte Daten. Testharness-Dateien sind nicht Bestandteil des PWA-Builds; der technische Diagnosebereich nutzt ausschließlich fest vorgegebene synthetische Daten.

## WI-005 Modul-Shell und appweite Modulschalter

Technische Registry in `packages/module-shell/`, getrennt von der bestehenden Dashboard-Prototyp-Registry. Verfügbarkeit ist nicht gleich Release-Ziel. Nur der immer aktive Kern und ein als synthetisch gekennzeichneter optionaler read-only Testbereich sind verfügbar; geplante Fachmodule werden nicht als implementiert angezeigt. Keine maßnahmenspezifischen Overrides oder dynamischen Plugins.

Die bestehende isolierte Testdatenbank erhält mit **Schema-Version 3** einen eigenen `moduleFlags`-Store (UUID, unveränderte Erstellung, Zeitstempel, Revision, eindeutiger `moduleId`-Index). Bestehende v1/v2-Daten und Relationen bleiben bei genehmigter Migration erhalten; Zustimmung vor höherer Version; Ablehnung/Abbruch/Fehler bewahren die alte Version, ältere App-Builds blockieren neuere DBs. Die bestehende Verbindungsführung wird geteilt. Ein fehlender gültiger Flag-Datensatz bedeutet im neu initialisierten synthetischen Testmodul „aktiv“; unbekannte gültige Flags bleiben gespeichert, haben aber keine Wirkung auf verfügbare Module. Fehlerhafte Daten werden abgelehnt, nicht als leere DB behandelt. Nur bekannte verfügbare optionale IDs sind schaltbar. Änderungen erfolgen als einzelnes Add/Update mit eindeutiger Modul-ID bzw. erwarteter Revision, ohne Löschung, Replay oder automatisches Konflikt-Retry; Anzeige erst nach Commit. Der technische Kern kann weiterhin die bestehenden synthetischen Diagnosen ausführen; das optionale Modul liest die Testdaten nur nach konsistenter validierter Status-/Datenprüfung. Andere Tabs werden über eine lokale BroadcastChannel-Invalidierung ohne Nutzdaten auf veraltete Anzeige hingewiesen; bei erneuter Sichtbarkeit oder fehlgeschlagener Aktion muss der Status bewusst neu geprüft werden. Auch ohne BroadcastChannel wird der tatsächliche Zustand bei optionalen Leseaktionen und revisionsbasierten Schaltvorgängen geprüft; keine ACL-/Same-Origin-Sicherheitsgrenze.

```sh
npm run check
python tests/browser/module_shell.py
python tests/browser/local_persistence.py
python tests/browser/data_contract.py
python tests/browser/pwa_smoke.py
```

QA-WI005-01: Ein Speicherfehler in der Kerndiagnose invalidiert den Modulstatus einschließlich laufender Leseergebnisse. Der Kern bleibt nutzbar; eine erfolgreiche Kernaktion oder ein erneutes Öffnen der Datenbank allein aktiviert das Modul nicht erneut. Erst eine ausdrückliche erfolgreiche Modulstatusprüfung gibt die optionalen Aktionen wieder frei. Die Browserregression erzwingt einen nativen Quota-Fehler im Kern und prüft unveränderten Bestand, gesperrte Aktionen und kontrollierte Wiederfreigabe.

Die neue Suite testet echtes v1/v2→v3 mit Ablehnung, Blockade, fehlerhafter Migration und bewahrtem Datenbestand; tatsächliches Deaktivieren/Reaktivieren nach Offline-Reload und vollständigem Chromium-Neustart; exakte IDs, Metadaten, Relationen; unbekannte und Kern-IDs, direkte inaktive Aktion, Duplikate/Mehrtab-Revisionskonflikte, ungültige Flags und Quota; keine Übertragung/Cache-Payload/localStorage. Bestehende WI-003-UI-Tests laufen auf der neuen Zielversion, isolierte WI-003/WI-004-Vertragstests behalten ihre bisherigen Versionen und Prüfungen. Zielbrowser-Matrix und GitHub-CI bleiben getrennt (#48). Kein Backup/Restore oder produktiver Fachstore; offene R-WI003-01/02 müssen vor realen Studiendaten behoben werden. Die neue Snapshot-Lesemethode nutzt dieselbe vorhandene synchrone Validierung, kein neuer Schreibpfad.

## WI-006 – wiederholbare Offline-Prüfung

Bei Push auf `work/sh-tech-ci-001-offline-tests` laufen zwei unabhängige Jobs
auf Ubuntu 24.04 (je 20 Minuten). Beide benutzen den Teststarter aus dem
Workflow-Commit. Ein Job prüft diesen Stand, der zweite den unveränderten
WI-005-Stand `8ddebd7b719f7a834c2182613955bac1f9927fdd`.
Beim PR wird der von GitHub bereitgestellte Merge-Stand geprüft, bei main
der aktuelle Push. Die SHA beider Checkouts wird vor Ausführung verglichen.
Die folgenden Befehle gelten ab dem WI-006-Stand mit Node 22.16 und Python
3.12 in einer frischen virtuellen Umgebung. Für die Basisprüfung im
WI-005-Checkout die requirements und beide Python-Starter aus dem separaten
WI-006-Checkout aufrufen. Das Arbeitsverzeichnis bleibt der Prüfling.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
python -B scripts/test_check_browser.py
python -m pip install --only-binary=:all: -r tests/browser/requirements.txt
python -m playwright install --with-deps chromium
python scripts/check_browser.py
```

Mit `ALLOW_SYSTEM_CHROME=1` (CI) wird bei Startfehler des mitgelieferten
Browsers einmal ein installiertes google-chrome mit Sandbox versucht.
Die Browserauswahl und Version stehen im Laufprotokoll. Ein expliziter
CHROMIUM_EXECUTABLE-Pfad hat Vorrang.
Der Starter prüft Chromium vorab, führt alle vier oben beschriebenen
Browser-Suiten separat aus und protokolliert Laufzeiten und Ergebnisse.
Exit 0 für vier PASS, 1 für mindestens einen Fehler oder Timeout (240 s pro
Suite), 2 für fehlgeschlagene Vorprüfung (NOT RUN). Ein Fehler beim Setup
oder Build lässt den Job fehlschlagen. Simulierte Startertests prüfen nur
die Meldelogik. Echte Browsernachweise müssen pro SHA vorliegen.
Bei QA-WI005-01 zusätzlich auf die PASS-Zeile zur Kerndiagnose achten.
Nur synthetische, temporäre Daten verwenden. Keine Profile oder privaten
Logs hochladen. Es gibt keinen Deployment-Schritt.

Testwerkzeuge aus PyPI, Versionen in requirements.txt gemäß lokaler
Paketmetadaten: Microsoft Playwright (Apache-2.0), pyee (MIT), greenlet
(MIT und PSF-2.0), typing-extensions (PSF-2.0). Keine neuen App-Abhängigkeiten.
GitHub Actions checkout, setup-node und setup-python aus den offiziellen
MIT-Repositories sind per Commit gebunden. Updates separat prüfen und den
passenden Browser neu installieren. Bei CI-Problemen Änderungen am
Arbeitsbranch prüfen und nötigenfalls zurücknehmen. Kein Datenbankreset.

### Manuelle Plattformprüfung je Prüfling

Für Edge, Chrome, Firefox und Safari jeweils Desktop und verfügbare
Mobilgeräte getrennt protokollieren (OS, Version, SHA, Ergebnis).
Erstaufruf online, installierbare Oberfläche prüfen, installieren, schließen,
offline starten, Daten nach Neustart vergleichen und Update kontrolliert
übernehmen. Nicht unterstützte Funktionen begründen, fehlende Geräte als
NOT RUN melden. Chromium allein belegt diese Matrix nicht. Unabhängige QA,
Architektur-/Sicherheitsreview und menschliche Abnahme bleiben separat.
