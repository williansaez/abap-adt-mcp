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

## Standalone executable

One command downloads the executable from the latest release, checks it against `SHA256SUMS`, creates the shortcuts and opens the console. Run it again to update.

Mac (Terminal):

```sh
curl -fsSL https://raw.githubusercontent.com/williansaez/abap-adt-mcp/main/install.sh | sh
```

Windows: download and run the [setup program](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-setup-win-x64.exe). Or, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/williansaez/abap-adt-mcp/main/install.ps1 | iex
```

If your company blocks these commands, download the file by hand as described below.

If Node is not installed, download the executable for your system from the [latest release](https://github.com/williansaez/abap-adt-mcp/releases/latest) (`abap-adt-mcp-mac-arm64.dmg`, `abap-adt-mcp-mac-x64.dmg` or `abap-adt-mcp-setup-win-x64.exe`; `SHA256SUMS` lists the checksums). It carries its own Node, needs no administrator rights and works as the MCP server too. Transport `rfc` is not included; use the npm package for it.

- **Mac:** open the disk image, drag **ABAP ADT MCP** to Applications and open it. The application is signed and notarized by Apple, so Gatekeeper opens it without a warning.
- **Windows:** run the setup program. It is not signed yet: SmartScreen shows "Windows protected your PC": click **More info**, then **Run anyway**.
- `abap-adt-mcp install` copies the executable to `~/.abap-adt-mcp/bin/` and creates the "ABAP ADT MCP" shortcuts that open the console.
- `abap-adt-mcp uninstall` removes those shortcuts.

## Connecting your tools

Open **Settings** in the console. Under **Connected tools** there is a switch for Claude Desktop, Claude Code and Codex, each shown when it is on this computer. Turn one on, then close and reopen that tool. The tool then uses the MCP server the application keeps running, so the server starts and updates with the application. Turning the switch off puts back what the tool had before. For Claude Code and Codex it also installs the `abap-adt-mcp` skill, which tells the agent how to use the tools.

## Next

Secrets live in the system's secret store or in environment variables, never as text in the file. See [CONFIGURATION.md](CONFIGURATION.md#keychainname-references-the-system-secret-store).
