# Konsole

Die Konsole ist eine Seite im Browser, auf der Sie Ihre SAP-Systeme hinzufügen, bearbeiten und testen, ohne `systems.json` von Hand zu schreiben. Sie läuft auf Ihrem eigenen Rechner und bearbeitet `~/.abap-adt-mcp/systems.json`, dieselbe Datei, die der Server liest.

## Öffnen

- **Den Agenten bitten:** "öffne die abap-adt-mcp-Konsole". Das Werkzeug `openConsole` öffnet die Seite im Browser. Der Agent sieht die Adresse der Seite nie.
- **Im Terminal:** `npx abap-adt-mcp ui`. Lassen Sie das Fenster offen, solange Sie die Seite nutzen; Strg+C schließt es.

## Was sie tut

- Listet alle Systeme der Datei, mit einer Schaltfläche **Verbindung testen** pro System. Der Test prüft, dass die Adresse über HTTPS mit gültigem Zertifikat antwortet; er sendet keine Anmeldedaten und meldet sich nicht an.
- Fügt Systeme hinzu, bearbeitet, benennt und löscht sie, mit jedem Feld von `systems.json` und jeder Anmeldeart (Browser-SSO, `sso2`, Benutzer und Kennwort, OAuth). Geben Sie ein Kennwort oder Token ein, legt die Konsole es im Geheimnisspeicher des Systems ab (Schlüsselbund am Mac, geschützter Speicher unter Windows); die Datei enthält nur einen Verweis. Ohne Speicher schreiben Sie einen `${env:VAR}`-Verweis. Richtlinie und TLS ändern Sie nur in einer Konsole, die Sie selbst geöffnet haben.
- Importiert Systeme aus SAP Logon (SAP GUI), zeigt das Audit-Protokoll und den ADT-Trace und exportiert ein Protokoll für den Support nur mit Metadaten.
- Speichert sicher: Die Datei behält den Modus 0600, die vorige Fassung liegt in `systems.json.bak`, und eine zwischenzeitliche Änderung in einem Editor wird nie überschrieben (die Konsole bittet um Neuladen).

## Änderungen wirken ohne Neustart

Der laufende Server prüft die Datei alle paar Sekunden. Ist sie geändert und gültig, nutzt er sofort die neuen Systeme; ein geändertes oder entferntes System wird geschlossen, sobald die laufenden Aufrufe darauf enden, die anderen behalten ihre Sitzungen. Eine ungültige Datei wird nicht übernommen: Der Server behält die vorige Konfiguration und protokolliert den Grund.

Die Policy ist in einer Richtung die Ausnahme. Eine Einschränkung, die Sie hinzufügen, gilt sofort. Eine Einschränkung, die die Datei entfernt (Nur-Lesen, ein gesperrtes Tool oder eine gesperrte Tabelle, eine Liste erlaubter Pakete oder Transporte, geschlossener Datenzugriff), bleibt in Kraft, bis der Server neu startet oder bis Sie in einer selbst geöffneten Konsole speichern; in der Anwendung ist das das Konsolenfenster. So lockert nichts, was die Datei schreiben kann, die Policy eines laufenden Servers. `listSystems` zeigt den Unterschied als `policyPending`.

Server, die vor dieser Version gestartet wurden, brauchen nach einer Änderung weiterhin einen Neustart des MCP-Servers.

## Sicherheit

- Die Seite lauscht nur auf `127.0.0.1`, auf einem beim Start gewählten Port.
- Jede Anfrage braucht ein beim Start erzeugtes Token, und Anfragen für einen anderen Hostnamen werden abgelehnt.
- Öffnet der Agent die Konsole (`openConsole`), ist die Richtlinie auf der Seite schreibgeschützt, damit ein Agent seine eigenen Grenzen nicht erweitert. Öffnen Sie die Konsole selbst mit `npx abap-adt-mcp ui`, um sie zu ändern.
- Kommt die Konfiguration aus den Umgebungsvariablen `SAP_SYSTEMS` oder `SAP_URL`, zeigt die Konsole sie nur an.

## Protokolle

Der Server schreibt standardmäßig ein Audit-Protokoll in `~/.abap-adt-mcp/audit.jsonl` (`MCP_AUDIT_FILE=off` schaltet es ab). Die Konsole liest es und den ADT-Trace (`MCP_ADT_TRACE_FILE`) und exportiert eine Fassung für den Support nur mit Metadaten: ohne Argumente, Header oder Inhalte, SAP-Benutzer und Hosts verborgen. Leeren geht nur in einer Konsole, die Sie selbst geöffnet haben.

## Die Anwendung

Das [neueste Release](https://github.com/williansaez/abap-adt-mcp/releases/latest) hat drei Downloads; `SHA256SUMS` listet ihre Prüfsummen:

- **Mac:** [`abap-adt-mcp-mac-arm64.dmg`](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-mac-arm64.dmg) für Apple Silicon, [`abap-adt-mcp-mac-x64.dmg`](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-mac-x64.dmg) für Intel. Das Disk-Image öffnen, **ABAP ADT MCP** in den Ordner Programme ziehen und öffnen. Die Anwendung ist von Apple signiert und notarisiert, Gatekeeper öffnet sie ohne Warnung.
- **Windows:** [`abap-adt-mcp-win-x64.zip`](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-win-x64.zip). Entpacken Sie die Datei und führen Sie das Setup-Programm darin aus. Es installiert für Ihren Benutzer, ohne Administratorrechte. Es trägt keine Codesignatur: SmartScreen zeigt "Der Computer wurde durch Windows geschützt": klicken Sie auf **Weitere Informationen** und dann auf **Trotzdem ausführen**.

Die Anwendung bringt ihr eigenes Node mit und arbeitet auch als MCP-Server. Zum Aktualisieren installieren Sie den neueren Download über den alten. Der Transport `rfc` ist nicht enthalten; dafür nutzen Sie das npm-Paket.

- `abap-adt-mcp install` kopiert die Datei nach `~/.abap-adt-mcp/bin/` und legt die Verknüpfungen "ABAP ADT MCP" an, die die Konsole öffnen.
- `abap-adt-mcp uninstall` entfernt diese Verknüpfungen.

## Werkzeuge verbinden

Öffnen Sie in der Konsole **Settings**. Unter **Connected tools** steht je ein Schalter für Claude Desktop, Claude Code und Codex, sofern das Werkzeug auf diesem Computer vorhanden ist. Schalten Sie einen ein und starten Sie das Werkzeug neu. Es nutzt dann den MCP-Server, den die Anwendung laufen lässt; der Server startet und aktualisiert sich mit der Anwendung. Beim Ausschalten wird der frühere Eintrag des Werkzeugs wiederhergestellt. Bei Claude Code und Codex wird auch der Skill `abap-adt-mcp` installiert, der dem Agenten den Umgang mit den Werkzeugen erklärt.

## Als Nächstes

Geheimnisse liegen im Geheimnisspeicher des Systems oder in Umgebungsvariablen, nie als Text in der Datei. Siehe [CONFIGURATION.md](../CONFIGURATION.md#keychainname-references-the-system-secret-store).
