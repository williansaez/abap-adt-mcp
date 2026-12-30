# Console

The console is a page in your browser where you add, edit and test your SAP systems without writing `systems.json` by hand. It runs on your own computer and edits `~/.abap-adt-mcp/systems.json`, the same file the server reads.

## Open it

- **Ask the agent:** "open the abap-adt-mcp console". The `openConsole` tool opens the page in your browser. The agent never sees the address of the page.
- **From a terminal:** `npx abap-adt-mcp ui`. Keep the window open while you use the page; Ctrl+C closes it.

## What it does

- Lists every system in the file, with a **Test connection** button per system. The test checks that the address answers over HTTPS with a valid certificate; it sends no credentials and does not sign in.
- Adds, edits, renames and deletes systems, with every field of `systems.json` and every sign-in type (browser SSO, `sso2`, user and password, OAuth). Type a password or token and the console stores it in the system's secret store (Keychain on a Mac, protected storage on Windows); the file keeps only a reference. Without a store, write a `${env:VAR}` reference. Policy and TLS settings can be changed only in a console you opened yourself.
- Imports systems from SAP Logon (SAP GUI), shows the audit log and the ADT trace, and exports a log for support with metadata only.
- Saves safely: the file keeps mode 0600, the previous version stays in `systems.json.bak`, and a change you made in an editor meanwhile is never overwritten (the console asks you to reload).

## Changes apply without a restart

The running server checks the file every few seconds. When it changes and is valid, the server uses the new systems at once; a system you changed or removed is closed after the calls that are running on it end, and the others keep their sessions. An invalid file is not applied: the server keeps the previous configuration and logs why.

Policy is the exception in one direction. A restriction you add applies at once. A restriction the file drops (read-only, a denied tool or table, an allowed package or transport list, closed data access) stays in force until the server restarts, or until you save in a console you opened yourself; in the application that is the console window. So nothing that can write the file loosens the policy of a running server. `listSystems` reports the difference as `policyPending`.

Servers started before this version still need a restart of the MCP server after the file changes.

## Security

- The page listens on `127.0.0.1` only, on a port chosen at start.
- Every request needs a token created at start, and requests for another host name are refused.
- When the agent opens the console (`openConsole`), the policy settings are read-only on the page, so an agent cannot widen its own limits. Open the console yourself with `npx abap-adt-mcp ui` to change them.
- When the configuration comes from the `SAP_SYSTEMS` or `SAP_URL` environment variables, the console only shows it.

## Logs

The server writes an audit trail by default in `~/.abap-adt-mcp/audit.jsonl` (`MCP_AUDIT_FILE=off` turns it off). The console reads it and the ADT trace (`MCP_ADT_TRACE_FILE`), and exports a version for support with metadata only: no arguments, headers or bodies, SAP users and hosts hidden. Clearing a log works only in a console you opened yourself.

## Developer mode: the Eclipse capture

For people who want to find out what this server still lacks. **Settings > Advanced > Developer mode** adds a **Developer** page between Logs and About. It records the ADT calls that Eclipse makes, so a missing function can be built from the real request; attach the export to an issue to ask for it.

- **How it works.** A proxy on `127.0.0.1:8877` runs inside the application while the switch is on and stops when the console closes. It opens only the connections to SAP hosts (those of your systems file and SAP cloud hosts); every other connection passes through unread.
- **Eclipse is opened from the page**, so that it trusts the certificate of the capture for that run only. Nothing is added to the operating system and no file of Eclipse changes: the trust is a truststore passed on the command line. In Eclipse, set **Network Connections** to Manual with host `127.0.0.1`, port `8877`, and set it back when you finish.
- **What is written.** One text file per call under `~/.abap-adt-mcp/capture/`, request and response. Cookies, `Authorization`, the CSRF token, the SAP passport and the Git login that abapGit sends (the `Username` and `Password` headers, password fields in a body) are removed before writing, and the answer of a logon ticket request is not kept. The files still hold source code and data of your systems: clear them on the page when you are done.
- **Limits.** Projects that connect through SAP GUI (RFC) are not seen. A system behind a company CA is reached with the `tls.ca` of its entry; one that needs `insecureTls` is not captured. Of `hana.ondemand.com` only the ABAP environment hosts are opened. A console opened by the agent sees the list of calls and can neither start the capture nor read or export a recorded call, and with developer mode off the capture answers nothing.
- **Purpose.** The capture reads your own Eclipse session on your own computer to document requests. It is not a way to reach a system or an interface you could not already reach.

## The application

The [latest release](https://github.com/williansaez/abap-adt-mcp/releases/latest) has three downloads; `SHA256SUMS` lists their checksums:

- **Mac:** [`abap-adt-mcp-mac-arm64.dmg`](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-mac-arm64.dmg) for Apple silicon, [`abap-adt-mcp-mac-x64.dmg`](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-mac-x64.dmg) for Intel. Open the disk image, drag **ABAP ADT MCP** to Applications and open it. The application is signed and notarized by Apple, so Gatekeeper opens it without a warning.
- **Windows:** [`abap-adt-mcp-win-x64.zip`](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-win-x64.zip). Extract it and run the setup program inside. It installs for your user, without administrator rights. It carries no code signature: SmartScreen shows "Windows protected your PC": click **More info**, then **Run anyway**.

The application carries its own Node and works as the MCP server too. To update, open **About** and press **Check for updates**, then **Install now**: the application downloads the new version from the GitHub release, checks it against the release's `SHA256SUMS` (on macOS also the Developer ID signature and Gatekeeper), installs it and opens again. With **Update by itself** on (Settings, Application; on unless you turn it off), the application looks for a new version once a day, downloads it in the background and installs it after 30 minutes without use (console not on screen, no call from a host), then starts again in the background. If the application is started before that, it installs then. Installing the newer download over the old one still works. Transport `rfc` is not included; use the npm package for it.

- `abap-adt-mcp install` copies the executable to `~/.abap-adt-mcp/bin/` and creates the "ABAP ADT MCP" shortcuts that open the console.
- `abap-adt-mcp uninstall` removes those shortcuts.

## Connecting your tools

Open **Settings** in the console. Under **Connected tools** there is a switch for Claude Desktop, Claude Code and Codex, each shown when it is on this computer. Turn one on, then close and reopen that tool. The tool then uses the MCP server the application keeps running, so the server starts and updates with the application. Turning the switch off puts back what the tool had before. For Claude Code and Codex it also installs the `abap-adt-mcp` skill, which tells the agent how to use the tools.

## Next

Secrets live in the system's secret store or in environment variables, never as text in the file. See [CONFIGURATION.md](CONFIGURATION.md#keychainname-references-the-system-secret-store).
