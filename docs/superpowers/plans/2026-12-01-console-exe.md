# Plano: passo 3 da consola, executável, atalhos e assinatura do Mac

Desenho: `docs/superpowers/specs/2026-12-01-console-installer-design.md`, secções "Executável" e "Atalhos e menus". Ramo `feat/console-exe`, cortado de `feat/console`.

## Decisões tomadas no arranque

- **Empacotar:** `esbuild` junta `dist/index.js` num ficheiro CJS (`build/sea/main.js`). O Node 26 (LTS) gera o SEA com `node --build-sea`, sem `postject`. `useCodeCache: false` e `useSnapshot: false`. Testado neste Mac: `--version` corre, 150 MB, `puppeteer-core` entra sem ajustes. O Node do Homebrew vem sem SEA; usa-se o Node oficial.
- **Mac:** o binário segue dentro de um `.zip` (o `notarytool` só aceita zip, dmg ou pkg). Assinatura com "Developer ID Application", `--options runtime`, permissões `allow-jit` e `allow-unsigned-executable-memory`. Sem os segredos, o job assina ad hoc e avisa, para o CI produzir binários na mesma.
- **Windows:** sem assinatura. O atalho chama `wscript.exe` com um `.vbs` de uma linha que corre o `.exe` com janela 0, para não aparecer terminal.
- **Segundo clique:** `~/.abap-adt-mcp/console.lock` (modo 0600) com `{pid, port, token}`. O segundo processo confirma que o pid vive, pede `POST /api/launch` (com o token no cabeçalho) e recebe um link de uso único, que abre. O token nunca vai para a linha de comando do navegador.
- **Saída automática:** a página envia `POST /api/alive` a cada 5 s. Com `--exit-when-closed` (os atalhos passam-no), o processo sai 15 s depois do último sinal, e nunca antes do primeiro sinal chegar ou de passarem 120 s.
- **Janela:** Edge ou Chrome (`candidateBrowsers`) com `--app=<link de uso único>`; senão, `openBrowser`.
- **Quando se criam os atalhos:** subcomando `install` (copia o executável para `~/.abap-adt-mcp/bin/` e cria os atalhos) e `uninstall`. Na primeira execução do SEA sem argumentos e fora de `bin`, corre o `install` e abre a consola. O botão "Criar atalho" na consola fica para depois.
- **Fora:** RFC no executável, script numa linha (passo 4), atualização automática.

## Partes (cada uma por um agente mais barato, ficheiros separados)

### A. Build e CI
Ficheiros: `scripts/build-sea.js`, `packaging/macos/entitlements.plist`, `.github/workflows/release.yml` (job novo `binaries` + `release-assets`), `package.json` (script `sea:build`), `.gitignore` (`build/`), `docs/CONSOLE.md` e `docs/TROUBLESHOOTING.md` (SmartScreen, Gatekeeper).

### B. Lançador
Ficheiros: `src/lib/consoleLock.ts`, `src/lib/appWindow.ts`, `src/console/server.ts` (rotas `/api/alive`, `/api/launch`, opção `onAlive`), `src/console/page.ts` (sinal de vida), `src/lib/startupMode.ts` (modos `install`, `uninstall`), `src/index.ts` (ligação), testes.

### C. Atalhos
Ficheiros: `src/lib/shortcuts.ts` e testes. Exporta `installShortcuts(exePath: string): Promise<string[]>` (devolve o que criou) e `uninstallShortcuts(): Promise<string[]>`. Windows: `.lnk` no Ambiente de Trabalho e no Menu Iniciar, `.vbs`, entrada HKCU Uninstall. Mac: `~/Applications/ABAP ADT MCP.app` e alias no Ambiente de Trabalho.

## Feito quando
O CI gera os binários; o job do Mac notariza (ou está pronto e espera só os segredos); os atalhos foram testados neste Mac.
