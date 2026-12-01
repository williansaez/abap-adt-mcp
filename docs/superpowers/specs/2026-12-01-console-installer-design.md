# Consola e instalador do abap-adt-mcp: desenho

Data: 2026-12-01. Estado: aprovado pelo Willian em 2026-12-01.

## Intenção

Muita gente não consegue pôr o abap-adt-mcp a funcionar ou fica com dúvidas a meio. Os casos reais:

- **Não há Node na máquina.** Hoje o plugin arranca o servidor com `npx -y abap-adt-mcp@<versão>` e o skill de configuração começa com `node -v`. Sem Node, o servidor nem arranca. Os instaladores oficiais do Node (`.msi`, `.pkg`) pedem administrador, e o público não o tem.
- **O `systems.json` é escrito à mão** ou por um agente: URL final em https, client, tipo de autenticação, host DEV vs CUSTOMIZING. O funcional conhece só as entradas do SAP Logon.
- **Qualquer mudança obriga a reiniciar o servidor** (`/reload-plugins`), e quem não é técnico não sabe fazê-lo.
- **Os logs** (`~/.abap-adt-mcp/audit.jsonl`, `trace.jsonl`) existem, mas ninguém os consegue ler para pedir ajuda.

Público: consultores ABAP e funcionais, em Windows e Mac, sem administrador, muitos sem Node e sem hábito de terminal.

Sucesso: um funcional descarrega um ficheiro, abre-o, escolhe as entradas do SAP GUI, testa a ligação e fica com o Claude ligado ao SAP sem tocar em JSON nem no terminal.

## Objetivos

1. Uma **consola local** (página no navegador) com:
   - assistente da primeira configuração;
   - gestão visual das entradas SAP (criar, editar, apagar, duplicar, testar ligação);
   - importação das entradas do SAP GUI (SAP Logon);
   - leitura dos logs com filtro, e exportação para pedir ajuda;
   - "aplicar sem reiniciar": o servidor em execução relê a configuração e larga as ligações antigas;
   - registo do servidor no host (Claude Code tab e Cowork), escrevendo a configuração ou mostrando-a para copiar.
2. **Três canais de entrega para a mesma consola:**
   - `npx abap-adt-mcp ui` (quem já tem Node);
   - **executável único** por sistema, com o Node embutido, nas Releases do GitHub;
   - **script numa linha** que descarrega esse executável para a pasta do utilizador e o abre.
3. Binários do Mac assinados com Developer ID e notarizados pela Apple (conta do Willian), para o Gatekeeper os abrir sem aviso. O Windows fica sem assinatura nesta fase: documentar o "Executar mesmo assim" do SmartScreen.

## Não-objetivos

- **Captura das comunicações do Eclipse por proxy.** Está a ser feita na sessão "Análise de issues" (`notes-local/adt-capture`, mitmproxy). A consola só reserva o lugar para um separador "Captura", que fica escondido até esse trabalho estar pronto.
- Certificado de assinatura para Windows. Fica para depois; o Mac é assinado (ver Executável).
- Aplicação nativa (Electron/Tauri) e pacote `.mcpb`.
- Linux como alvo do executável nesta fase (quem usa Linux tem Node).
- Transporte RFC dentro do executável na primeira versão (ver Restrições).

## Anti-objetivos (falha mesmo que funcione)

- A consola aceita pedidos de outra origem que não `127.0.0.1` com o token certo. Qualquer página aberta no navegador poderia então reescrever a configuração.
- Senhas passam a ficar guardadas no `systems.json` ou nos logs exportados.
- O caminho atual (plugin + `npx`) deixa de funcionar ou muda de comportamento para quem já o usa.
- O funcional precisa de abrir o terminal no caminho principal.
- A consola grava uma configuração que o servidor depois recusa (a validação tem de ser a mesma de `src/lib/systems.ts`).

## Restrições

- Sem administrador: tudo vive em `~/.abap-adt-mcp/` (Windows: `%USERPROFILE%\.abap-adt-mcp\`). O executável fica em `~/.abap-adt-mcp/bin/`.
- Sem dependências novas de execução. Os pacotes atuais (`@modelcontextprotocol/sdk`, `abap-adt-api`, `axios`, `diff`, `dotenv`, `puppeteer-core`) chegam. A página é HTML, CSS e JS simples, servidos com o `http` do Node.
- Node 22.12+ (o mínimo atual). O executável usa o recurso de executável único do Node (Single Executable Applications), sem `pkg` nem `bun`.
- O SSO usa `puppeteer-core` com um navegador já instalado (Edge vem com o Windows, Chrome/Edge/Safari no Mac). Isto não muda.
- O transporte RFC carrega o SAP NW RFC SDK, que o utilizador descarrega por conta própria e não se pode redistribuir. **Minha decisão:** a primeira versão do executável não suporta `"transport": "rfc"`. A consola avisa que essa entrada precisa da instalação via npm, e a documentação diz o mesmo. Rever depois de medir o que o SEA permite carregar do disco.
- Documentação nos três idiomas do repositório (en, pt-BR, de). A consola começa em en e pt-BR, com os textos em ficheiros separados para acrescentar o de.
- Prosa sem travessão (—) e sem anglicismos no pt-BR.

## Formas de construir consideradas

| | Como | Troca | Decisão |
|---|---|---|---|
| A | Executável único com Node embutido; abre a consola com duplo clique; é também o servidor MCP | 4 binários por versão (~70–100 MB cada); Mac assinado e notarizado, Windows com aviso SmartScreen | **Escolhida** |
| B | Script numa linha | Corporativos bloqueiam `iex`; mais barato | **Escolhida, mas descarrega o executável de A** em vez do Node portátil, para haver um só artefacto |
| C | Electron/Tauri | Binários grandes, a mesma questão de assinatura, outra pilha | Descartada |
| D | `.mcpb` do Claude Desktop | Só campos simples, não cobre várias entradas nem SSO, não é o host do público | Descartada |
| E | Só `npx abap-adt-mcp ui` | Não resolve quem não tem Node | Mantida como canal para quem tem Node |

O Willian escolheu A + B. A consola é a mesma nos três canais.

## Como funciona (decidido)

### Modos de arranque

O mesmo ponto de entrada (`dist/index.js`, ou o executável) decide o modo assim:

| Situação | Modo |
|---|---|
| `--version`, `--check` | como hoje |
| argumento `ui` | consola |
| sem argumentos e `stdin` é um terminal (duplo clique abre uma janela de terminal no Windows e no Mac) | consola |
| sem argumentos e `stdin` não é terminal (o host lança com pipes) | servidor MCP por stdio, **como hoje** |

Isto mantém o comportamento atual para todos os hosts e para o `npx`.

### Consola

- Servidor HTTP em `127.0.0.1`, porta livre escolhida pelo sistema, com um token aleatório por arranque. O URL com o token abre-se no navegador predefinido.
- Todos os pedidos que alteram algo exigem o token num cabeçalho (não só na URL). Recusa pedidos cujo `Host` não seja `127.0.0.1:<porta>` ou `localhost:<porta>` (proteção contra DNS rebinding). Sem CORS.
- Escreve o `systems.json` em modo `0600`, de forma atómica (ficheiro temporário + rename), e guarda uma cópia `.bak` antes de cada gravação.
- Valida com o mesmo código de `src/lib/systems.ts` antes de gravar.
- O "testar ligação" reutiliza as verificações do `--check` (HTTPS, TLS, navegador para SSO), sem enviar credenciais. Um botão opcional "entrar" faz o login SSO real com o fluxo existente.

Esboço da página:

```
┌ abap-adt-mcp ─────────────────────────────── [pt-BR ▾] ┐
│ Sistemas │ Importar SAP GUI │ Logs │ Ligar ao Claude    │
├──────────────────────────────────────────────────────────┤
│ ● DEV  https://dev.exemplo:44300  client 100  SSO  [Testar] [Editar] │
│ ○ QAS  https://qas.exemplo:44300  client 200  SSO  [Testar] [Editar] │
│ [+ Novo sistema]                     [Aplicar sem reiniciar] │
└──────────────────────────────────────────────────────────┘
```

### Abrir a consola a partir do servidor em execução

Nova ferramenta MCP `openConsole`: o servidor que está a correr (lançado pelo host) arranca a mesma consola no seu próprio processo e devolve o URL. O utilizador pede ao agente "abre a consola do SAP". Neste caso, "Aplicar sem reiniciar" atua diretamente sobre esse processo.

### Aplicar sem reiniciar

- O servidor vigia o ficheiro `SAP_SYSTEMS_FILE` (`fs.watch` com debounce) e, quando ele muda e é válido, relê os destinos e larga as ligações e sessões dos destinos alterados ou removidos (o mesmo `dropConnections` usado hoje após suspensão).
- Se o ficheiro novo for inválido, mantém a configuração anterior e regista o erro no log. A consola mostra-o.
- Assim, gravar na consola a partir do executável em modo consola chega ao servidor que o host lançou, sem sinais entre processos.
- O aviso "reinicie o servidor (/reload-plugins)" do `NoSystemsConfiguredError` passa a dizer que basta gravar o ficheiro.

### Importação do SAP GUI

- Windows: lê `%APPDATA%\SAP\Common\SAPUILandscape.xml` e as paisagens globais que ele referencie por caminho de ficheiro. Lê também `saplogon.ini` se existir.
- Mac (SAP GUI for Java): lê o ficheiro de ligações do SAP GUI for Java. A localização exata fica para o construtor confirmar.
- Mostra uma lista com caixas de escolha. Para cada entrada propõe `https://<host do servidor de aplicação>:443<sysnr>`, o client e um nome. O utilizador confirma ou corrige a URL, e o "testar" verifica-a.
- Entradas com servidor de mensagens (grupo de logon) não têm o host do servidor de aplicação. Ficam marcadas como "precisa da URL" e o utilizador escreve-a.
- O SAP GUI não dá a porta HTTPS do ICM. A consola nunca assume que a URL proposta está certa sem o teste passar.

### Logs

- Lê `audit.jsonl` e `trace.jsonl` em `~/.abap-adt-mcp/`, do mais recente para o mais antigo, com filtro por destino, ferramenta, erro e período.
- "Exportar para pedir ajuda" gera um ficheiro com os cabeçalhos já redigidos (`redactHeaders` existente) e sem cookies, tokens nem senhas.
- "Limpar logs" pede confirmação.

### Ligar ao Claude

- Mostra a configuração MCP certa para o canal em uso:
  - executável: `command` = caminho absoluto do executável;
  - npx: `command` = caminho absoluto do `npx` encontrado, para evitar `spawn npx ENOENT` no Mac.
- Botão "copiar". Escrita automática só para hosts cujo ficheiro de configuração seja conhecido e estável (ver "Fica para o construtor").
- Texto host-neutro: não nomeia o Claude nas frases que o utilizador cola noutro agente.

### Executável

- CI (`.github/workflows`) gera, a cada release: `win-x64`, `mac-arm64`, `mac-x64` (e `win-arm64` se o SEA o suportar sem esforço). Anexa os binários e um `SHA256SUMS` ao GitHub Release.
- **Mac: assinado e notarizado** com a conta Apple Developer do Willian.
  - Passos no CI (runner macOS): retirar a assinatura do binário `node` (`codesign --remove-signature`), injetar o blob do SEA (`postject`, com o segmento `NODE_SEA`), assinar com o certificado "Developer ID Application", runtime reforçado (`--options runtime`) e as permissões que o V8 precisa (`com.apple.security.cs.allow-jit`, `allow-unsigned-executable-memory`), e depois `xcrun notarytool submit --wait`.
  - Um binário solto não aceita `stapler`: o Gatekeeper confirma a notarização online na primeira abertura. Se for preciso abrir sem rede, distribuir dentro de um `.zip` com o binário ou de um `.dmg` agrafado; a escolha fica para o construtor.
  - Segredos no GitHub Actions: certificado `.p12` em base64 e a sua senha, chave de API do App Store Connect (key id, issuer id, `.p8`) e o Team ID. O Willian cria-os e regista-os. Nunca entram no repositório.
- **Windows: sem assinatura.** A documentação explica, com capturas de ecrã: SmartScreen "O Windows protegeu o seu PC", depois "Mais informações", depois "Executar mesmo assim". Não pede administrador.
- Por cautela, a documentação do Mac mantém uma nota curta sobre "Definições do Sistema, Privacidade e Segurança, Abrir mesmo assim", para versões antigas ou compilações locais sem notarização.
- O executável descarregado guarda-se em `~/.abap-adt-mcp/bin/` (a consola oferece-se para se copiar para lá se for aberto a partir de Transferências), para que o caminho no host não mude.

### Atalhos e menus (pedido do Willian, 2026-12-01)

O utilizador não decora endereços: a consola abre-se sempre a partir de um atalho com nome fixo, **"ABAP ADT MCP"** (nome a confirmar), que se encontra pela pesquisa do sistema.

- **Windows:** atalho `.lnk` no Ambiente de Trabalho (caminho real via `[Environment]::GetFolderPath('Desktop')`, que pode estar redirecionado para o OneDrive) e no Menu Iniciar do utilizador (`%APPDATA%\Microsoft\Windows\Start Menu\Programs`), criados por PowerShell (`WScript.Shell`), sem administrador. A pesquisa do Iniciar encontra-o por "abap" ou "mcp". Entrada em Definições, Aplicações, com desinstalação, registada em `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall` (sem administrador).
- **Mac:** um `.app` mínimo em `~/Applications` (Info.plist com `CFBundleName`/`CFBundleDisplayName`, ícone `.icns`, um script que chama o executável assinado com `ui`) e um alias no Ambiente de Trabalho. Criado na própria máquina, não leva marca de quarentena. O Spotlight e o Launchpad encontram-no.
- **Quando se criam:** pelo script de instalação, na primeira execução do executável, e por um botão "Criar atalho" na consola. A via `npx` não cria atalhos (depende do Node e da cache do npx).
- **Ao clicar:**
  - abre a consola numa janela própria (modo app do Edge/Chrome, `--app=<url>`, com recurso ao navegador normal), sem janela de terminal visível (no Windows o processo corre escondido);
  - um segundo clique reutiliza a consola em execução (ficheiro de bloqueio com a porta em `~/.abap-adt-mcp/console.lock`) em vez de abrir outra;
  - o processo termina sozinho alguns segundos depois de a janela fechar (sinal de vida da página).
- Entra no passo 3 (executável).

### Script numa linha

- `install.ps1` (Windows) e `install.sh` (Mac), servidos a partir do repositório.
- Detetam o sistema e a arquitetura, descarregam o executável da última Release para `~/.abap-adt-mcp/bin/`, verificam o `SHA256SUMS` e abrem a consola. No Mac não é preciso mexer na quarentena, porque o binário é notarizado.
- A documentação mostra também o caminho manual (descarregar do Release), para quando o `iex` estiver bloqueado.

### Documentação

- README: um parágrafo e um link, conforme a regra de "README sem catálogos".
- `docs/CONSOLE.md` (en, pt-BR, de): os três canais, o "Abrir mesmo assim" e a importação do SAP GUI.
- `docs/TROUBLESHOOTING.md`: entradas para "Node não instalado" e "SmartScreen/Gatekeeper".
- O skill `abap-adt-mcp-setup` passa a sugerir a consola quando falta Node ou quando o utilizador prefere uma interface.

## Ordem de entrega

1. Modos de arranque + consola no pacote npm (`npx abap-adt-mcp ui`) + recarga a quente + `openConsole`. Utilizável já por quem tem Node.
2. Importação do SAP GUI e logs na consola.
3. Executável no CI, assinatura e notarização do Mac, e documentação do "Executar mesmo assim" do Windows.
4. Scripts numa linha.
5. (Mais tarde) cofre do sistema para senhas `basic` e segredos OAuth.

Cada passo é um PR próprio.

## Decisões depois da revisão

- **Segredos.** A primeira versão da consola cria e edita só entradas SSO (a preferência do Willian; cobre o on-prem com navegador e o Public Cloud). As entradas `basic` e `oauth` aparecem na lista, testam-se, mas editam-se à mão como hoje, e a consola diz como. O cofre do sistema (Keychain via `security` no Mac, Credential Manager/DPAPI via PowerShell no Windows, com referências do tipo `${keychain:DEV}` no `systems.json`) fica para um passo 5, com desenho próprio.

- **Ficheiro único.** A consola gere sempre `~/.abap-adt-mcp/systems.json`, o mesmo que o plugin já usa (`SAP_SYSTEMS_FILE`). O executável em modo servidor usa esse caminho quando a variável não está definida (o caminho relativo a `dist` não faz sentido dentro do SEA). Se o servidor em execução tiver a configuração vinda de `SAP_SYSTEMS` ou `SAP_URL`, a consola mostra-a só para leitura e explica que a recarga a quente não se aplica.
- **Políticas e `openConsole`.** `openConsole` abre ele próprio o navegador e **não devolve o URL com o token** ao agente; devolve só "consola aberta". Os campos de política (`dataAccess`, só leitura, conjuntos de ferramentas) aparecem só para leitura quando a consola é aberta por `openConsole`, e só se editam na consola aberta pelo utilizador (duplo clique ou `npx abap-adt-mcp ui`). Assim, um agente não consegue alargar os seus próprios limites.
- **Exportação para pedir ajuda.** Leva só metadados: data, destino, ferramenta, estado, duração, tipo e texto do erro. Sem corpos de pedido nem de resposta (código-fonte, dados de tabelas). Os nomes de utilizador SAP são substituídos por `<user>`. A consola mostra o conteúdo antes de gravar o ficheiro. Testes unitários cobrem a redação.
- **Atualização do executável.** Ao abrir, a consola consulta a última Release e, se houver versão nova, oferece-se para atualizar: descarrega para um ficheiro temporário, verifica o `SHA256SUMS`, renomeia o executável atual para `.old` (o Windows deixa renomear um executável em execução, mas não sobrescrevê-lo) e põe o novo no mesmo caminho. O `.old` apaga-se no arranque seguinte. A versão nova só entra em vigor quando o host relança o servidor; a consola diz como. Correr o script de novo também atualiza.
- **Recarga com trabalho em curso.** Os pedidos já em curso num destino alterado terminam primeiro; depois as ligações desse destino são largadas. Uma sessão de depurador aberta num destino alterado é terminada, com um aviso no log. Os destinos que não mudaram não são tocados. O servidor envia `tools/list_changed` quando a lista de ferramentas muda (por exemplo, ao sair do modo de configuração inicial). Para hosts que ignorem essa notificação, a documentação mantém o `/reload-plugins` como alternativa.

## Fica para o construtor

- A localização exata do ficheiro de ligações do SAP GUI for Java no Mac e o formato dele.
- Como o Code tab e o Cowork registam servidores MCP fora do plugin, e se esse ficheiro pode ser escrito com o host aberto. Se não houver forma segura, fica só o "copiar".
- Como o plugin (`.claude-plugin/plugin.json`, `command: npx`) convive com o executável. Não se podem registar os dois com o mesmo nome. A consola deve detetar o plugin instalado e avisar.
- Se `fs.watch` é fiável no Windows para o ficheiro (pastas sincronizadas pelo OneDrive). Se não for, usar sondagem pelo `mtime` a cada poucos segundos.
- Tamanho final do executável e se o `puppeteer-core` entra no SEA sem ajustes.
