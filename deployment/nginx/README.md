# Heimserver-Vorbereitung – statische PWA

Dies ist eine neutrale Vorlage, **kein eingerichteter Server**. Ein eigener vertrauenswürdiger HTTPS-Origin mit Root-Pfad `/` ist Voraussetzung: dort liegen Manifest, Service Worker und später IndexedDB. Den Origin (Schema, Host, Port) dauerhaft beibehalten; ein Wechsel kann auf einen anderen lokalen Datenspeicher führen. Kein Unterpfad-Deployment in WI-002.

## Ablauf

1. Auf einem Entwicklungsrechner Node gemäß `package.json` installieren; `npm ci --ignore-scripts` und `npm run check` ausführen.
2. Ausschließlich `apps/web/dist/` in ein neues, unveränderliches Release-Verzeichnis auf dem privaten Host kopieren; niemals den Repository-Root ausliefern.
3. Die Beispielkonfiguration an die eigene Umgebung anpassen. Vertrauenswürdiges TLS-Zertifikat und Namensauflösung lokal betreiberseitig bereitstellen; keine echten Werte im öffentlichen Repo. Dienst nur im vorgesehenen LAN/VPN freigeben, keine Portweiterleitung oder öffentliche Freigabe als Default. Die Vorlage alleine richtet keine Firewall ein.
4. Nginx-Konfiguration mit `nginx -t` prüfen, anschließend bewusst aktivieren. Zugriff, MIME-Typen, CSP sowie `/`, `/sw.js`, Manifest und Icons kontrollieren. Der Service-Worker-Scope bleibt `/` dieses dedizierten Origins. Kein fremder Dienst auf dem Origin.
5. Das Release vollständig bereitstellen, dann den Verweis `current` atomar wechseln. Den vorherigen Build für Rollback aufbewahren. Nicht während der Dateiübertragung umschalten. Browser prüfen auf Update-Hinweis und kontrollierte Übernahme. Bei fehlgeschlagenem Cache-Installationsvorgang bleibt der alte Worker aktiv. Bei Rollback vorherigen Build erneut bereitstellen; keine Browserdaten oder IndexedDB löschen. Spätere Schemamigrationen benötigen eigene Rollback-Strategie.

Die Beispielkonfiguration setzt Sicherheitsheader, verhindert Framing und verwendet erneute Validierung für HTML/Manifest/Service Worker. Sie verarbeitet keine Fachdatensätze und führt keine Authentifizierung durch. Die zukünftigen lokalen Studieninformationen bleiben im jeweiligen Browserprofil, nicht auf dem Heimserver. Geräteübergreifende Synchronisierung ist nicht Bestandteil des MVP. Keine echten Daten einpflegen, bevor Backup/Restore separat verifiziert worden sind.

**Noch zu prüfen:** reale Netzwerk-/TLS-Umgebung, Nginx-Konfigurationstest auf Zielhost, Browser-/Gerätematrix und tatsächliche Installierbarkeit. Keine Serveränderung aus CI.
