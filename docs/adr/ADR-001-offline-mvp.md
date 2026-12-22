# ADR-001 – Lokales Offline-Fundament des MVP

- Status: PO-Grundsatzentscheidung bestätigt; PO-Technikentscheidungen für WI-002 bestätigt; Umsetzung auf Entwicklungsbranch, Human Acceptance offen.
- Quelle: [#43 – AP0 Architekturentscheidung](https://github.com/Proudhound/study-hub/issues/43#issuecomment-6947265103), [#28 – MVP-Backlog](https://github.com/Proudhound/study-hub/issues/28#issuecomment-6946499057).
- Arbeitseinheit: #45 (WI-002); Baseline #44.

## Kontext und beschlossener Rahmen

Study Hub startet als installierbare PWA für unterstützte Desktop-, Tablet- und Smartphone-Browser. Alle MVP-Kernfunktionen arbeiten nach erfolgreicher Ersteinrichtung ohne Netz; private Fachdatensätze werden lokal in IndexedDB gehalten. Ein Browserprofil ist der lokale Nutzungsbereich; kein eigenes Login, kein Multiuser-Backend, kein Sync und keine externen Pflichtdienste im MVP. Stabile IDs und Zeitstempel sowie ein versioniertes Datenmodell mit kontrollierten Migrationen bereiten spätere Erweiterbarkeit vor. Ein vollständiges manuelles Backup mit geprüfter Wiederherstellung ist Pflicht, jedoch ein Folgearbeitspaket. Optionale Funktionen werden modular aktiviert/deaktiviert, ohne deren Daten zu entfernen.

## Abgrenzung zu älteren Dokumenten

Die jüngere PO-Entscheidung ersetzt für den lokalen MVP die Server-/PostgreSQL-/Auth-Annahmen in README und planning/ (einschließlich automatischer Offsite-Backups). Diese bleiben allenfalls spätere Optionen, nicht Sprint-1-Abhängigkeiten. Die alte Registry-Einstufung (Roadmap MVP, Prüfungen später) und die Credit-/Lernstatus-Semantik sind vor fachlicher Nutzung zu prüfen. Der statische Designprototyp ist keine Produktions-App und bleibt unverändert. Die bestehenden Entscheidungs- und Review-Gates gelten weiter.

## Konsequenzen und Risiken

- Ein stabiler HTTPS-Origin (localhost für Entwicklung) und klar abgegrenzter Service-Worker-Scope sind erforderlich. Offline nach vorheriger erfolgreicher Bereitstellung, nicht beim allerersten Aufruf ohne Netz.
- IndexedDB ist keine garantierte Datensicherung; Profilwechsel, Browserdatenlöschung, Quoten und Speicherbereinigung sind zu berücksichtigen. Keine Behauptung einer eingebauten Verschlüsselung oder eines Zugriffsschutzes gegen andere Nutzer desselben entsperrten Profils.
- App-Cache und Fachdatenspeicher bleiben getrennt. Kein stiller Datenreset bei Updates, Fehlern oder Migrationen. Datenintegrität, Mehrtab-Verhalten und XSS-/Abhängigkeitsschutz sind eigene Prüfpunkte.
- Keine realen persönlichen Daten im öffentlichen Repo, in Issue-Kommentaren, Testfixtures, Logs oder CI-Artefakten. Nur synthetische Daten bis ein geprüftes Restore bereitsteht.

## Technische Entscheidungen und verbleibende Folgefragen

1. PO bestätigt React/TypeScript/Vite; exakte Versionen im Lockfile.
2. PO bestätigt Heimserver-Vorbereitung, kontrollierte Updates und Edge/Chrome/Firefox/Safari inkl. Mobilplattformen soweit unterstützt. Technische Umsetzung: eigener HTTPS-Origin am Root-Pfad, CSP-Beispiel, statische generierte Cache-Allowlist, wartender Worker und explizite Übernahme; weiterer Tab blockiert erzwungene Aktivierung. Vorherigen Build für Rollback behalten. Tatsächlicher Host und TLS bleiben vor Deployment zu prüfen.
3. Konkrete IndexedDB-API, Datensatz-/Migrationstechniken und Mehrtab-Konfliktverhalten (#46, #47).
4. Vollständiges Backupformat, Passwortschutz und Restore-Strategie (Folgepaket #43/#11).
5. Granularität optionaler Module: technischer Mindestumfang WI-005 #43; Fachmodule nicht vorwegnehmen.

## Implementierungsplan WI-002

- `apps/web/`: eigenständige minimale App-Shell, lokale statische Assets, Manifest und Service Worker; kein Eingriff in `prototypes/dashboard/`.
- Root-Paket/Lockfile: nur nach Build-or-Reuse-, Versions-, Lizenz- und Security-Prüfung erweitern.
- `packages/storage/` (Vorschlag): lokale Persistenz und technische Datenverträge in separaten Work Items.
- `tests/` / CI: bestehende Checks erhalten, Typecheck/Build und Browsertests im WI-006 #48. Kein automatisches Deployment.
- README und betroffene Planungsdokumente: MVP-vs.-spätere Optionen im zugehörigen Work Item abgleichen; keine stille Umdeutung alter Fachbeschlüsse.

WI-002 ist zur isolierten Implementierung freigegeben, keine Freigabe für PR/Merge oder weitere Fachfeatures. Human Acceptance bleibt Hard Stop.
