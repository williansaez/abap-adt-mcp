# Console

O console é uma página no navegador onde você adiciona, edita e testa seus sistemas SAP sem escrever o `systems.json` à mão. Ele roda no seu próprio computador e edita `~/.abap-adt-mcp/systems.json`, o mesmo arquivo que o servidor lê.

## Abrir

- **Pedindo ao agente:** "abra o console do abap-adt-mcp". A ferramenta `openConsole` abre a página no navegador. O agente nunca vê o endereço da página.
- **No terminal:** `npx abap-adt-mcp ui`. Mantenha a janela aberta enquanto usa a página; Ctrl+C a fecha.

## O que ele faz

- Lista todos os sistemas do arquivo, com um botão **Testar conexão** em cada um. O teste confere se o endereço responde por HTTPS com um certificado válido; não envia credenciais nem faz login.
- Adiciona, edita, renomeia e exclui sistemas, com todos os campos do `systems.json` e todos os tipos de login (SSO pelo navegador, `sso2`, usuário e senha, OAuth). Digite uma senha ou token e o console o guarda no cofre do sistema (Keychain no Mac, armazenamento protegido no Windows); o arquivo guarda só uma referência. Sem cofre, escreva uma referência `${env:VAR}`. Política e TLS só mudam num console que você mesmo abriu.
- Importa sistemas do SAP Logon (SAP GUI), mostra o log de auditoria e o trace do ADT e exporta um log para o suporte só com metadados.
- Salva com segurança: o arquivo mantém o modo 0600, a versão anterior fica em `systems.json.bak`, e uma alteração feita nesse meio-tempo num editor nunca é sobrescrita (o console pede para recarregar).

## As alterações valem sem reiniciar

O servidor em execução verifica o arquivo a cada poucos segundos. Quando ele muda e é válido, o servidor passa a usar os sistemas novos; um sistema alterado ou removido é fechado depois que terminam as chamadas em andamento nele, e os outros mantêm suas sessões. Um arquivo inválido não é aplicado: o servidor mantém a configuração anterior e registra o motivo.

A política é a exceção, em um sentido. Uma restrição que você adiciona vale na hora. Uma restrição que o arquivo retira (somente leitura, ferramenta ou tabela negada, lista de pacotes ou de ordens permitidas, acesso a dados fechado) continua valendo até o servidor reiniciar, ou até você salvar em um console aberto por você; no aplicativo, é a janela do console. Assim, nada que consiga gravar o arquivo afrouxa a política de um servidor em execução. O `listSystems` mostra a diferença em `policyPending`.

Servidores iniciados antes desta versão ainda precisam reiniciar o servidor MCP depois que o arquivo muda.

## Segurança

- A página escuta só em `127.0.0.1`, numa porta escolhida na inicialização.
- Cada requisição precisa de um token criado na inicialização, e requisições para outro nome de host são recusadas.
- Quando é o agente que abre o console (`openConsole`), a política fica somente leitura na página, para que um agente não amplie os próprios limites. Abra o console você mesmo com `npx abap-adt-mcp ui` para mudá-la.
- Quando a configuração vem das variáveis de ambiente `SAP_SYSTEMS` ou `SAP_URL`, o console só a exibe.

## Logs

O servidor grava uma trilha de auditoria por padrão em `~/.abap-adt-mcp/audit.jsonl` (`MCP_AUDIT_FILE=off` a desliga). O console lê essa trilha e o trace do ADT (`MCP_ADT_TRACE_FILE`), e exporta uma versão para o suporte só com metadados: sem argumentos, cabeçalhos nem corpos, com usuários SAP e hosts ocultos. Limpar um log só funciona num console que você mesmo abriu.

## Executável autônomo

Um comando baixa o executável da última versão, confere o arquivo com o `SHA256SUMS`, cria os atalhos e abre o console. Execute o comando de novo para atualizar.

Mac (Terminal):

```sh
curl -fsSL https://raw.githubusercontent.com/williansaez/abap-adt-mcp/main/install.sh | sh
```

Windows: baixe e execute o [programa de instalação](https://github.com/williansaez/abap-adt-mcp/releases/latest/download/abap-adt-mcp-setup-win-x64.exe). Ou, no PowerShell:

```powershell
irm https://raw.githubusercontent.com/williansaez/abap-adt-mcp/main/install.ps1 | iex
```

Se a sua empresa bloqueia esses comandos, baixe o arquivo manualmente, como descrito abaixo.

Se você não tem o Node instalado, baixe o executável do seu sistema na [última versão](https://github.com/williansaez/abap-adt-mcp/releases/latest) (`abap-adt-mcp-mac-arm64.dmg`, `abap-adt-mcp-mac-x64.dmg` ou `abap-adt-mcp-setup-win-x64.exe`; o `SHA256SUMS` lista os checksums). Ele traz o próprio Node, não exige direitos de administrador e também funciona como servidor MCP. O transporte `rfc` não está incluído; para ele, use o pacote npm.

- **Mac:** abra a imagem de disco, arraste **ABAP ADT MCP** para Aplicativos e abra. O aplicativo é assinado e notarizado pela Apple, então o Gatekeeper o abre sem aviso.
- **Windows:** execute o programa de instalação. Ele ainda não é assinado: o SmartScreen mostra "O Windows protegeu o computador": clique em **Mais informações** e depois em **Executar assim mesmo**.
- `abap-adt-mcp install` copia o executável para `~/.abap-adt-mcp/bin/` e cria os atalhos "ABAP ADT MCP", que abrem o console.
- `abap-adt-mcp uninstall` remove esses atalhos.

## Conectar suas ferramentas

Abra **Configurações** no console. Em **Ferramentas conectadas** há um interruptor para Claude Desktop, Claude Code e Codex, cada um exibido quando está neste computador. Ligue um e depois feche e abra essa ferramenta. Ela passa a usar o servidor MCP que o aplicativo mantém em execução, então o servidor inicia e se atualiza junto com o aplicativo. Desligar o interruptor devolve o que a ferramenta tinha antes. No Claude Code e no Codex ele também instala a skill `abap-adt-mcp`, que ensina o agente a usar as ferramentas.

## Próximos passos

Os segredos ficam no cofre do sistema ou em variáveis de ambiente, nunca como texto no arquivo. Veja [CONFIGURATION.md](../CONFIGURATION.md#keychainname-references-the-system-secret-store).
