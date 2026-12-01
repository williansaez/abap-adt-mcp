# Konsole

Die Konsole ist eine Seite im Browser, auf der Sie Ihre SAP-Systeme hinzufügen, bearbeiten und testen, ohne `systems.json` von Hand zu schreiben. Sie läuft auf Ihrem eigenen Rechner und bearbeitet `~/.abap-adt-mcp/systems.json`, dieselbe Datei, die der Server liest.

## Öffnen

- **Den Agenten bitten:** "öffne die abap-adt-mcp-Konsole". Das Werkzeug `openConsole` öffnet die Seite im Browser. Der Agent sieht die Adresse der Seite nie.
- **Im Terminal:** `npx abap-adt-mcp ui`. Lassen Sie das Fenster offen, solange Sie die Seite nutzen; Strg+C schließt es.

## Was sie tut

- Listet alle Systeme der Datei, mit einer Schaltfläche **Verbindung testen** pro System. Der Test prüft, dass die Adresse über HTTPS mit gültigem Zertifikat antwortet; er sendet keine Anmeldedaten und meldet sich nicht an.
- Fügt Systeme mit Browser-Anmeldung (SSO) hinzu, bearbeitet, benennt und löscht sie: Name, URL, Mandant, Sprache, Standardsystem und, wenn Sie die Konsole selbst geöffnet haben, die Nur-Lesen-Richtlinie.
- Zeigt `basic`- und `oauth`-Einträge, ohne sie zu ändern. Diese bearbeiten Sie von Hand ([CONFIGURATION.md](../CONFIGURATION.md)); Kennwörter und Client-Secrets gehören in `${env:VAR}`-Verweise, nie in die Datei.
- Speichert sicher: Die Datei behält den Modus 0600, die vorige Fassung liegt in `systems.json.bak`, und eine zwischenzeitliche Änderung in einem Editor wird nie überschrieben (die Konsole bittet um Neuladen).

## Änderungen wirken ohne Neustart

Der laufende Server prüft die Datei alle paar Sekunden. Ist sie geändert und gültig, nutzt er sofort die neuen Systeme; ein geändertes oder entferntes System wird geschlossen, sobald die laufenden Aufrufe darauf enden, die anderen behalten ihre Sitzungen. Eine ungültige Datei wird nicht übernommen: Der Server behält die vorige Konfiguration und protokolliert den Grund.

Server, die vor dieser Version gestartet wurden, brauchen nach einer Änderung weiterhin einen Neustart des MCP-Servers.

## Sicherheit

- Die Seite lauscht nur auf `127.0.0.1`, auf einem beim Start gewählten Port.
- Jede Anfrage braucht ein beim Start erzeugtes Token, und Anfragen für einen anderen Hostnamen werden abgelehnt.
- Öffnet der Agent die Konsole (`openConsole`), ist die Richtlinie auf der Seite schreibgeschützt, damit ein Agent seine eigenen Grenzen nicht erweitert. Öffnen Sie die Konsole selbst mit `npx abap-adt-mcp ui`, um sie zu ändern.
- Kommt die Konfiguration aus den Umgebungsvariablen `SAP_SYSTEMS` oder `SAP_URL`, zeigt die Konsole sie nur an.

## Protokolle

Der Server schreibt standardmäßig ein Audit-Protokoll in `~/.abap-adt-mcp/audit.jsonl` (`MCP_AUDIT_FILE=off` schaltet es ab). Die Konsole liest es und den ADT-Trace (`MCP_ADT_TRACE_FILE`) und exportiert eine Fassung für den Support nur mit Metadaten: ohne Argumente, Header oder Inhalte, SAP-Benutzer und Hosts verborgen. Leeren geht nur in einer Konsole, die Sie selbst geöffnet haben.

## Als Nächstes

Der Import aus SAP Logon (SAP GUI), eine Protokollansicht und eine eigenständige ausführbare Datei ohne Node sind für spätere Versionen geplant.
