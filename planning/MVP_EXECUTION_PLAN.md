# Study Hub – Verbindlicher MVP Execution Plan

**Status:** MVP-Schnitt gemäß PO-Entscheid vom 17.11.2026; Konsolidierung und Bereinigung durch PO am 02.01.2027 genehmigt. Integration dieser Dokumentation über separaten Review.
**Zweck:** Konsolidierte Produktgrenzen, Guardrails und paketweise Reihenfolge für Menschen und Coding-Agenten. Kein pauschaler Implementierungs-, PR-, Merge- oder Done-Auftrag.

## 1. Verbindliche Produkt- und Architektur-Leitplanken

- **Offline-first, Einzelgerät/Browserprofil:** lokale Web-App/PWA, nach erfolgreicher Erstladung offline nutzbar; kein Pflicht-Backend, Cloud-Sync, Multi-User-Account, Push-Server oder externe SDK-Pflicht. Eine IndexedDB je Origin/Browserprofil, versioniertes Schema; keine Produktivdaten in localStorage oder Service-Worker-Cache.
- **Datenvertrag:** akzeptierte Entscheidungen/ADRs (insbesondere #49, [ADR-002](https://github.com/Proudhound/study-hub/blob/work/sh-tech-db-002-data-contract/docs/adr/ADR-002-local-data-contract.md)) gelten weiter. Stabile UUIDs, UTC-Zeitstempel, Revisionen, transaktionale Validierung, keine stillen Resets oder destruktiven Downgrades; Migration bestehender Daten erst nach ausdrücklicher Nutzerbestätigung der konkreten Quell-/Zielversion. App-Update ist keine Migrationszustimmung.
- **Fachliche Trennung:** persönlicher Lernfortschritt ≠ bestandene Prüfung ≠ anerkannte Credits (ECTS). Keine Doppelzählung durch Tasks, Lerneinheiten oder Prüfungen. Zeitaufwand (Stunden/Minuten) und Credits getrennt halten/visualisieren, keine Umrechnung ohne belegte Regel. ECTS ist optional; Maßnahmen ohne ECTS voll nutzbar. Keine automatische institutionelle Anerkennung.
- **Aufgaben/Fristen:** maximal ein optionales `dueDate` pro persönlicher Aufgabe. Flexible n:m-Verknüpfungen mit Maßnahmen, Modulen, Lerneinheiten oder freistehend; eine stabile Objektidentität ohne Datenkopien. Feste MVP-Vorwarnungen; Gelesen/Snooze verändern niemals die tatsächliche Frist.
- **Modularität:** appweiter Schalter als technischer MVP-Schnitt; Deaktivieren ist nicht Löschen. Abhängigkeiten und erforderliche Leseinformationen geschützt behandeln, keine unzulässigen Bearbeitungsaktionen bei deaktiviertem Modul. Keine nachladbaren Fremdplugins; maßnahmenspezifische Schalter später.
- **Datenschutz:** ausschließlich synthetische Fixtures; keine echten Hochschul-, Prüfungs-, Studierenden- oder Infrastrukturinformationen ins öffentliche Repo. Keine realen Fachdatensätze vor geprüftem Restore und Klärung dokumentierter technischer Restbefunde. Browserpersistenz ist keine Backup-Garantie. Exportdateien können private Daten enthalten; lokale Verarbeitung, keine unaufgeforderte Weitergabe.
- **UI:** Orientierung an `prototypes/dashboard/` und [DASHBOARD_MODULES.md](DASHBOARD_MODULES.md) als Designreferenz; vorhandenen Prototyp und Assets ohne eigene Freigabe nicht ändern. Kein historisches Server-/Account-Zielbild in den MVP übernehmen.

## 2. Scope und Klassifikation

- **MVP-Scope:** #8, #13, #28, #33, #40, #43; technisches Fundament #44–#48; #49 als bestätigte Architekturentscheidung (DEC, kein Implementierungsauftrag); #51 als eigener Backup-/Restore-Slice unter #43.
- **Post-MVP/Discovery:** #9–#12, #14–#19, #21–#27, #30–#32, #34–#39, #41–#42 und sonstige nicht ausdrücklich freigegebene Fachfeatures. #11 ist Katalogimport, #42 erweiterte Aufgabenportabilität, nicht Systembackup.
- **Designreferenzen #6/#20:** vorhandene, separat integrierte Design-/Branding-Artefakte bleiben erhalten. Keine zusätzliche Umsetzung im MVP; eventuell offene Folgearbeit ist außerhalb des MVP. Keine Rücknahme bisheriger Freigaben.
- Labels: `mvp-scope` = Zugehörigkeit, keine Freigabe; `mvp-ready` = konkret ausführbarer, noch nicht implementierter Slice mit erfüllter DoR und ausdrücklicher Implementierungsfreigabe; `post-mvp` = keine weitere MVP-Implementierung, Issue offen lassen. DEC, Epics, abgenommene/implementierte oder blockierte Arbeit sind nicht automatisch Ready. Labels ersetzen weder den kanonischen Issue-Status noch Human Acceptance.

## 3. Execution Loop und Gates

1. Einen Paket-Slice und konkretes freigegebenes Work Item auswählen. Paket-Reihenfolge nach Abhängigkeiten; technisch sinnvolle kleinere Work Items getrennt halten, keine parallele ungefragte Umsetzung.
2. Aktuellen Stand, akzeptierte ADRs, Issue-Body, Scope, AC, Prüfmethode, Abhängigkeiten und Freigabe am konkreten Head prüfen. Historische Discovery-Kommentare (Block 1–10) nicht massenhaft laden. Nur gezielt aktuelle Freigabe-/Abnahmenachweise oder verlinkte Entscheidungen lesen, soweit erforderlich. Unauflösbarer Konflikt → BLOCKED/PO.
3. Bestehende geprüfte Arbeit nicht wiederholen; keine stillen Scope-/AC-Änderungen. Paketkriterien hier sind übergreifende Abnahmebedingungen, keine Aufhebung bestätigter Issue-AC. Fehlende Detail-AC/DoR/Priorität separat festlegen und freigeben lassen.
4. Ein Paket je Session/PR, bei mehreren Work Items getrennte geprüfte Slices/Branches und Human-Gates. Dev Verification → unabhängige QA → unabhängiger Architektur-/Security-Reviewer → **Human Review (Hard Stop)**. Prüfergebnisse am exakten Head dokumentieren; PASS/FAIL/NOT RUN/NOT APPLICABLE getrennt.
5. Ohne ausdrückliche PO-Abnahme kein finaler Merge, kein Done/Issue-Schließen. Übergang zum nächsten Paket nur bei akzeptierter Voraussetzung oder ausdrücklich genehmigter Ausnahme. Kein automatischer Merge.

## 4. Paketweise Abarbeitungsreihenfolge

### Paket 0 – Technisches Fundament, PWA und Datenschema

Referenzen: #44–#49, #43 (WI-005). Ziel: lauffähige Offline-PWA, lokaler Datenvertrag, CI-Checks, Basis-Layout und technisches Modulregister.

- App lokal reproduzierbar starten/builden; nach Erstladung offline reload/start; Manifest und Service Worker mit sicherem Scope/Update-Verhalten. Plattform-Installationsmatrix manuell prüfen.
- Native IndexedDB-Schicht mit expliziter Schema-Version und den Schutzregeln aus #49; synthetische Browser-Tests für Persistenz, Mehrtab-/Abbruch-/Migrationsfehler.
- Grundgerüst für appweite Feature-Toggles; Daten bei Deaktivierung erhalten; keine Fach-CRUDs vorziehen.
- `npm run check` und auf dem geprüften Entwicklungsstand die vereinbarten Lint-/Typecheck-/Build-/Unit-/Browser-Checks fehlerfrei; fehlende Prüfungen nicht als PASS werten.

Interne Abhängigkeiten: WI-001 #44 → WI-002 #45 / ADR-001 → DEC #49 / ADR-002 und WI-004 #47 → WI-003 #46 → WI-005 #43 → WI-006 #48. Prüfe vorhandene Umsetzung und ausdrücklich genehmigte Basis; keine Neuimplementierung wegen offener Issues.

### Paket 1 – Backup, Restore und Datenportabilität

Referenzen: #51 (Kind-Slice von #43), #46/#47/#49. Ziel: vollständige lokale Sicherung und Wiederherstellung.
- Manueller JSON-Export sämtlicher vorhandenen lokalen MVP-Daten (auch deaktivierte Module), inkl. `schemaVersion` und Zeitstempel.
- Manueller JSON-Import mit Schema-/Referenzvalidierung, verständlichen Fehlern, Vorschau und expliziter Bestätigung vor Überschreiben; transaktional, Fehler/Abbruch hinterlassen ursprüngliche Daten. Keine inkompatiblen/destruktiven Downgrades.
- Automatisierter Roundtrip Export → kontrollierter synthetischer Test-Reset → Import ergibt identischen fachlichen Datenstand. Format-/Versionskompatibilität und Schutz sensibler Dateien in DoR konkretisieren.
- Kein Katalogimport #11, kein erweitertes Aufgaben-/Dokumentenarchiv #42, keine automatischen Offsite-Backups.

### Paket 2 – Bildungsmaßnahmen (Portfolio)

Referenzen: #8, #28.
- Mindestens zwei parallele Maßnahmen unterschiedlicher Typen (z. B. Studium + Zertifikatskurs) anlegen, bearbeiten und wechseln; stabile IDs, keine Datenüberschreibung.
- ECTS-Feld optional, ohne ECTS keine Darstellungs-/Berechnungsfehler.
- Stunden und ECTS getrennt; keine fiktive programmübergreifende Credit-Summe. Detailumfang Assistent/Portfolio vor Ready bestätigen.

### Paket 3 – Lernstruktur (Module und Lerneinheiten)

Referenzen: #8, #33.
- Frei benennbare Lernebene (z. B. Modul → Kapitel/Lektion); Lerneinheiten optional, Modul ohne sie nutzbar. Verschachtelungstiefe vor Ready klären.
- Lerneinheitenstatus offen, abgeschlossen, übersprungen; Statusfilter.
- Persönlicher Lernfortschritt ausschließlich aus Lerneinheiten; Nenner/Überspringen/Leerzustand in Detail-AC ausdrücklich festlegen. Keine Prüfungen oder Tasks einrechnen.

### Paket 4 – Prüfungen und Prüfungsergebnisse

Referenzen: #28, #8.
- Prüfungen manuell anlegen mit Datum, Status (geplant, bestanden, nicht bestanden), Note/Ergebnis.
- Wiederholungsversuche ohne Überschreiben der Versuchshistorie.
- Prüfungsbestehen und explizit erfasste anerkannte Credits getrennt vom Lernfortschritt; keine automatische Anerkennung oder Doppelzählung. Detail-AC und konkretes Work Item aus #28 vor Ready.

### Paket 5 – Persönliche Bildungsaufgaben

Referenz: #40.
- Titel, Status, Priorität, maximal ein optionales Fälligkeitsdatum.
- n:m-Verknüpfung zu Bildungsmaßnahmen, Modulen oder Lerneinheiten möglich; freistehende Aufgaben, eine Identität statt Kopien.
- Aufgabenabschluss ändert niemals Lern- oder Prüfungsfortschritt; keine Mehrfachzählung. Dokumentversionierung, formale Abgabeakte und erweiterte Aufgabenportabilität nicht vorziehen.

### Paket 6 – Minimale In-App-Fristen und Erinnerungen

Referenzen: #13, #40, #28.
- Aufgaben- und Prüfungstermine in festen Standard-Vorwarnstufen (z. B. überfällig, heute, nächste 7 Tage; konkrete Grenzen im Work Item festlegen), textlich und nicht nur durch Farbe kenntlich; keine Duplikatflut.
- Gelesen/Snooze möglich; verändert weder Aufgabe noch Prüfungstermin, tatsächliche Fristen bleiben erhalten; negative Tests einschließlich Datum-/Zeitzonenwechsel.
- Keine E-Mail-/Push-Dienste oder Zertifikatsrezertifizierung im MVP.

### Paket 7 – Einstellungen und Modulschalter

Referenz: #43; baut auf dem abgenommenen technischen WI-005 aus Paket 0 auf.
- Optionale fachliche Dashboard-Bereiche (z. B. Prüfungen, Aufgaben, Fristen) im appweiten MVP-Schalter ein-/ausblendbar; fachliche Abhängigkeiten und sichere Degradierung beachten.
- Bestehende Daten bleiben vollständig erhalten, nach Reaktivierung wieder sichtbar; keine Duplikate oder neuen fachlichen Seiteneffekte; abgeschaltete Bearbeitungsaktionen nicht anbieten.
- Keine zweite Modul-Registry, keine erneute Umsetzung von WI-005, kein ungeprüfter maßnahmenspezifischer Schalter.

### Paket 8 – E2E-Abnahme und QA-Check

Referenzen: alle MVP-Pakete.
- Automatisierte Browser-E2E (z. B. bestehender Playwright-Ansatz) für die Kern-Flows aus Paketen 1–7 mit synthetischen Testdaten.
- Offline-Reload bestätigt Persistenz ohne Netzwerk; Fehlerpfade, Wiederherstellung und Wechsel von Bildungsmaßnahmen/Modulen geprüft.
- Alle vereinbarten produktbezogenen Checks (Lint, Typecheck, Unit, Build, E2E) am freizugebenden Head grün; manuelle Plattform-/Installationsprüfungen separat nachweisen; unabhängige QA/Review und ausdrückliche Human Acceptance.

## 5. Vorhandene Fundament-Evidenz (Stand 02.01.2027)

| Work Item | Dokumentierter Stand aus aktuellen Issue-Bodies |
| --- | --- |
| #44 WI-001 | Bestandsaufnahme/24 Baseline-Tests; Human Review offen. |
| #45 WI-002 | Issue-Body führt Discovery; Basis in Folge-WI verwendet, separate Abnahme nicht belegt. |
| #47 WI-004 | Human Accepted auf `7f30adef4220f7f6a34230e5909adafcca4530bb`; nicht gemergt/Done. |
| #46 WI-003 | Human Accepted auf `3e0d186b1b000589548f69dee6dee06838b8cd1d`; nicht gemergt/Done; Restbefunde vor realen Fachdaten. |
| #43 WI-005 | AC-1–4, unabhängige QA PASS, Human Acceptance erteilt für technischen Slice; Issue offen. |
| #48 WI-006 | Automatisierte Prüfungen PASS und Human Acceptance für automatisierten Umfang; manuelle Installation AC-2 NOT RUN. |
| #49 DEC-001 | PO-Beschluss vom 22.12.2026 bestätigt; ADR-002; kein Implementierungsauftrag. |

Diese Übersicht ist kein neuer Abnahmenachweis. Exakte akzeptierte Heads, Ausnahmen und offene Restbefunde bleiben in Issues und gezielt verlinkten Evidenzen maßgeblich; insbesondere #46 R-WI003-01/02 und Restore/Zielbrowsergrenzen. Vor Paketwechsel Integration und noch offene Gates durch den PO abklären. Historische Dokumente und spätere Zielbilder bleiben zur Orientierung erhalten, jedoch ohne MVP-Implementierungsautorität.

Weitere Regeln: [AGENTS.md](../AGENTS.md), [Work Items](../docs/governance/WORK_ITEMS.md), [Development Process](../docs/governance/DEVELOPMENT_PROCESS.md).
