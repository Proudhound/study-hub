# Technische Architektur (Entwurf)

> **Historisches Zielbild / Referenz (Stand vor MVP-Neuschnitt).** Für den aktuellen Offline-First-Einzelgerät-MVP ist ausschließlich der [MVP Execution Plan](MVP_EXECUTION_PLAN.md) für Umfang und Reihenfolge maßgeblich. Server-, Auth-, PostgreSQL-, Sync- und sonstige ältere MVP-Aussagen sind keine Umsetzungsvorgaben für den aktuellen MVP. Akzeptierte Entscheidungen/ADRs und bestehende Freigaben bleiben gültig.

Status: **Architecture Proposal – noch nicht implementiert**. Grundlage ist eine selbst hostbare, wartbare Web-App mit geringer Zahl an laufenden Diensten.

## Systemübersicht

```mermaid
flowchart TD
    B[Browser / PWA] -->|HTTPS| P[Reverse Proxy]
    P --> W[React / TypeScript Frontend]
    P --> A[Fastify / TypeScript API]
    A --> D[(PostgreSQL)]
    A --> F[Privates Datei-Volume]
    A -. optionale ausdrückliche Freigabe .-> AI[Lokales oder externes LLM]
    J[Backup-Job] --> D
    J --> F
```

## Komponenten

- **Web:** React + Vite + TypeScript. Client-Routing, Formulare, responsive Komponenten; keine Secrets im Browser-Bundle.
- **API:** Fastify + TypeScript; JSON-Schemas mit Zod und konsequenter serverseitiger Validierung. Öffentliche API-Routen sind versioniert (`/api/v1`).
- **Domain:** gemeinsame, testbare Kernlogik für Credits, Abschlussstatus, Wahlregeln, Zulassung und Wiederholungspläne. Keine Regeln ausschließlich im Frontend.
- **Persistenz:** PostgreSQL über Drizzle ORM und versionierte Migrationen. Keine direkte Datenbankverbindung aus dem Browser.
- **Dateien:** Uploads in eigenem privaten Volume; nur Metadaten/Dateireferenzen in der DB. Uploads optional für den MVP.
- **Infrastruktur:** Docker Compose auf einer Linux-VM oder einem anderen Docker-fähigen Host; vorgeschalteter Reverse Proxy mit TLS. Keine feste Domain oder feste Hardware voraussetzen.

## Sicherheit

- Anmeldungen mit robustem Passwort-Hashing (z. B. Argon2id), serverseitigen Sessions und sicheren `HttpOnly`-Cookies.
- `Secure`/`SameSite`-Cookies über HTTPS; CSRF-Schutz für zustandsändernde Requests und Rate Limits für Auth-Endpunkte.
- Jede Datenabfrage wird auf die autorisierte Nutzeridentität eingeschränkt. Objektberechtigungen werden im Backend getestet.
- Geheimnisse nur via Umgebungsvariablen/Secret-Store zur Laufzeit; `.env.example` darf ausschließlich Platzhalter enthalten.
- API-Logging ohne sensible Inhalte, Passwörter, Uploadtexte oder Tokens; sichere Fehlerantworten.
- Kein offener PostgreSQL-Port zum Internet; Container-Netze und minimale Rechte.
- Abhängigkeits-/Image-Scans sowie Tests vor Releases.

## Datensicherung und Wiederherstellung

- Regelmäßige PostgreSQL-Sicherungen und, sofern verwendet, Upload-Volume-Sicherungen.
- Verschlüsselte, zugriffsbeschränkte Ablage **außerhalb des Git-Repositories**.
- Wiederherstellung auf separater Testinstanz prüfen.
- DB-Migrationen, Versionen und Backup-Kompatibilität dokumentieren; Rollback-Strategie definieren.
- **Zwei getrennte verschlüsselte Backup-Ziele (lokal und offsite), Restore-Tests und Monitoring** als verbindliche Betriebsanforderung. Details: [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md).
- Backups sind derzeit **nur geplant**, nicht produktiv aktiviert.

## Themes und modulare Oberfläche

Semantische CSS-Tokens für Hell/Dunkel; Einstellung Hell/Dunkel/System samt persistierter Nutzerpräferenz. Dashboard-Widgets werden über eine geprüfte Registry ein-/ausgeschaltet und per nutzerbezogenem Layout konfiguriert. Das erste Theme-Schema und die Registry sind als testbare Kernbausteine in `packages/` abgelegt. Details: [DASHBOARD_MODULES.md](DASHBOARD_MODULES.md).

## Optionaler KI-Pfad

KI ist eine austauschbare, deaktivierte Erweiterung und darf den MVP nicht blockieren. Ein Adapter kann später lokal gehostete oder externe Anbieter ansprechen. Jeder Datentransfer wird dem Nutzer angezeigt und erfordert eine explizite Freigabe; API-Schlüssel bleiben serverseitig. Ergebnisse werden als generiert gekennzeichnet und sind nicht automatisch prüfungsrechtlich verbindlich.

## Entwicklungs- und Qualitätsprozess

- Änderungen über Pull Requests mit Review. Derzeit ist **eine echte GitHub-Actions-Unit-Testpipeline** verfügbar; Integrations-/E2E-Tests kommen mit API und UI hinzu. [Teststatus](../docs/TESTING.md).
- Lokale Testdaten werden mit einem **synthetischen** Seed erzeugt.
- Builds sollen reproduzierbar sein (Lockfiles, gepinnte Container-Versionen, CI).
- Entwicklungs- und Produktionsumgebung klar trennen.
- Ressourcenbedarf erst mit einem lauffähigen Prototyp unter dokumentierter Last messen; keine unbelegten Hardware-Mindestwerte veröffentlichen.

## Designentscheidungen (offen)

- Konkrete Auth-/Session-Bibliothek
- Single-User-Modus im MVP gegenüber voll mandantenfähiger Datenhaltung
- Storage/Import-Formate und Upload-Limits
- Exakte Versionen und Lizenzprüfung der Abhängigkeiten
- Lizenz ist für das öffentliche Repository als **MIT** gesetzt.
