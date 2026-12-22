# ADR-002 – Lokaler Datensatz-, IndexedDB- und Migrationsvertrag

- Status: PO-Architekturentscheidung bestätigt (22.12.2026, 1A/2A/3A); versionierter Dokumentationsstand zur Umsetzungsvorbereitung. Keine Implementierungs-, PR-, Merge- oder Human-Acceptance-Freigabe.
- Quelle: [DEC-001 #49](https://github.com/Proudhound/study-hub/issues/49), [WI-004 #47](https://github.com/Proudhound/study-hub/issues/47), [WI-003 #46](https://github.com/Proudhound/study-hub/issues/46).
- Ergänzt [ADR-001](ADR-001-offline-mvp.md) und klärt dessen Punkt 3 zu Datensatz-/Migrationstechniken und Mehrtab-Konfliktverhalten. Der lokale Einzelbenutzer-/Offline-Rahmen bleibt unverändert.

## 1. Bestätigte Entscheidung: stabile Identität mit optimistischer Konfliktprüfung (1A)

Jeder Fachdatensatz besitzt eine dauerhaft stabile, lokal erzeugte UUID v4, unveränderliches `createdAt`, `updatedAt` in UTC und eine ganzzahlige `revision`. Mehrere Tabs dürfen gleichzeitig arbeiten, dürfen aber keinen veralteten Datensatz still überschreiben. Ein Update mit nicht mehr passender erwarteter Revision wird abgewiesen; der Nutzer kann den aktuellen Stand bewusst neu laden. Vergleich und Schreiben erfolgen gemeinsam in derselben readwrite-Transaktion. IDs und Revisionen sind kein späteres Synchronisationsprotokoll.

Technische Planungsdefaults:
- `crypto.randomUUID()`, UTC ISO-8601, initiale Revision 1; danach +1 je erfolgreicher Änderung. Kein Zeitstempel zur Konfliktentscheidung verwenden. Lokale Systemuhren können abweichen; Revisionen bestimmen Reihenfolge, nicht `updatedAt`.
- Neue Datensätze mit eindeutiger ID anlegen, Duplicate-Key-Fehler sichtbar machen; Updates bewahren ID/createdAt. Lösch-Operationen mit erwarteter Revision prüfen, damit auch veraltete Löschkontexte keine neueren Änderungen entfernen. Keine vorgezogene fachliche Lösch-/Kaskadenregel.
- Erfolgreiche fachliche Änderung erst nach Transaktionsabschluss bestätigen. Fehlgeschlagene oder abgebrochene Transaktionen verändern keinen bestätigten Bestand. Referenzen explizit validieren; bei mehreren beteiligten Stores gemeinsame atomare Transaktion vorsehen. Keine neue Fach-CRUD-Oberfläche in diesen Work Items.

## 2. Bestätigte Entscheidung: eine DB, getrennte typisierte Stores (2A)

Pro Study-Hub-Origin und Browserprofil gibt es eine lokale IndexedDB mit einem stabilen Namen (vorgeschlagen `study-hub`). Je tatsächlich benötigtem Fachdatentyp einen typisierten Object Store; gemeinsame Transaktionen über betroffene Stores. Keine Datenbank pro Modul, keine generische Gesamtsammlung aller Fachobjekte und keine Kopie eines Datensatzes pro Verknüpfung. Modul-Deaktivierung löscht keine Daten.

Im technischen Fundament nur erforderliche Kern-/Metadatenspeicher und isolierte synthetische Teststores. Bildungsmaßnahmen, Module, Lernstatus, Prüfungen und Aufgaben erhalten ihre Fachschemas erst in nachfolgenden freigegebenen Work Items. Vorgeschlagene Implementierung: `packages/storage/`, native IndexedDB über kleine typisierte Promise-/Transaktionsschicht ohne zusätzliche Runtime-Abhängigkeit, sofern Build-or-Reuse-Prüfung dies trägt. Generische Test-DB-Namen sind getrennt von der späteren produktiven DB.

## 3. Bestätigte Entscheidung: gesonderte Zustimmung vor Schema-Upgrade (3A)

Initiale leere DB darf automatisch erstellt werden. Jede Migration einer bestehenden DB auf eine höhere, ganzzahlige Schema-Version erfordert eine **separate ausdrückliche Nutzerbestätigung vor dem Öffnen mit der höheren Version**. Ein bestätigtes App-Shell-/Service-Worker-Update ist keine Schema-Migrationsfreigabe. Schema-Version, App-Build und späteres Backupformat sind getrennte Verträge.

Geplanter Zustandsablauf:
1. Vor normalem Fachzugriff aktuellen Datenbankzustand und Version feststellen, ohne vorhandene Daten oder Schema zu verändern. Eine nicht existierende DB initialisieren; niemals Fehler als Beweis einer leeren DB behandeln.
2. Gleiche Version: Zugriff nach Validierung. Neuere unbekannte DB: sicher blockieren (kein Schreiben, kein Downgrade). Ältere bestehende DB: Upgrade-Hinweis mit Quell-/Zielversion, erwarteten Folgen und ausdrücklicher Bestätigung. Bei Ablehnung/Abbruch keine Migration; neue App darf inkompatible Daten nicht normal lesen oder schreiben.
3. Zustimmung nur für die konkret angezeigte Quell-/Zielversion verwenden; bei geändertem Ausgangszustand erneut prüfen und nötigenfalls erneut bestätigen. Vor Anforderung der höheren Version eigene alte Verbindungen schließen; andere Tabs müssen Schreibzugriff bei `versionchange` beenden, Verbindungen koordiniert schließen und verständlichen Hinweis erhalten. `blocked` ist kein Erfolg; ausstehende Requests dürfen keine zuvor abgelehnte Migration nachträglich auslösen. Keine Dialogwartezeit innerhalb einer aktiven Upgrade-Transaktion.
4. Migrationen strikt aufsteigend, lückenlos und in einer gemeinsamen exklusiven IndexedDB-Upgrade-Transaktion (`versionchange`); Daten-/Referenzvalidierung vor Commit. Fehler, unerwartete Quellversion oder fehlender Migrationsschritt: abbrechen, alte Daten und Version erhalten, Rückmeldung und kontrollierter erneuter Versuch mit neuer Bestätigung.
5. Erfolg erst nach abgeschlossenem Upgrade und validiertem Öffnen. Andere Tabs müssen den neuen Stand neu laden; alter App-Build darf eine neuere DB nicht beschreiben. Rückwechsel auf vorherigen App-Build allein macht eine erfolgreich abgeschlossene Schema-Migration nicht rückgängig. Keine automatische DB-Löschung, kein destruktives Downgrade. Wiederherstellung aus einer Sicherung ist separates Arbeitspaket und setzt geprüften Restore voraus.

Quellen zur technischen Semantik: [IndexedDB-Spezifikation](https://www.w3.org/TR/IndexedDB/), [IDBFactory.open](https://developer.mozilla.org/en-US/docs/Web/API/IDBFactory/open), [IDBTransaction](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction). Zielbrowser-Verhalten muss durch Tests bestätigt werden.

## 4. Sicherheit, Fehlergrenzen, Abgrenzung

Offline und privacy-first: kein Backend, Login, externer Dienst, Sync, localStorage-Fallback für Fachdatensätze oder private Daten im App-Shell-Cache, Netz, Telemetrie oder Logs. Quoten-, Storage-, Blocked-, Versions-, Konflikt- und Integritätsfehler unterscheidbar und ohne stillen Reset. Storage-Persistenz anfragen soweit unterstützt; keine Garantie gegen Datenverlust/Profilwechsel. Ausschließlich synthetische Fixtures und isolierte Testdatenbanken bis vollständiges manuelles Backup/Restore verifiziert ist. Backupformat/Passwortschutz und fachliche Lösch- oder Archivierregeln bleiben separate Entscheidungen.

## 5. Umsetzungs- und Verifikationsgrenzen

- Zuerst WI-004 #47: Vertrag, ID-/Revisionsregeln, Migrationsmechanismus/-Gate und synthetischer Testvertrag. Danach WI-003 #46: typisierte CRUD-/Transaktionsschicht darauf aufbauend. Gemeinsame Browser-Tests mit #48.
- Vorab geplante Nachweise: ID/createdAt stabil und Konflikt zweier Schreibvorgänge; atomarer Abbruch mehrerer Stores; v1→v2 sowie übersprungene Versionen mit erhaltenen Referenzen; keine Migration bei Ablehnung; ungültige Daten/fehlender Schritt/zu neue DB; blockierte Migration und Alt-Tab-/App-Rollback; echte Offline-Neustarts, Persistenz-/Quota-Fehler, Cache-/Netz-Review. Bestehende Akzeptanzkriterien der Issues bleiben unverändert und werden nicht als bereits bestanden markiert.
- Entwicklungsbasis ist der geprüfte WI-002-Head `c68f7a5627498821f0e7a1261740bf119591db5a`; WI-002 ist nicht abschließend abgenommen. Der vorliegende ADR ist ausschließlich Dokumentation auf eigenem WI-004-Branch. Scope-/AC- und Implementierungsfreigabe separat; unabhängige QA, Review und Human Acceptance bleiben Pflicht.
