# Relatório de testes e segurança — Hidroponia ESP32

Os números da seção **Resultados históricos** abaixo pertencem à auditoria registrada em 30/11/2026; eles não são resultados desta revisão e não foram reexecutados nesta rodada. Nesta rodada, os testes e seus resultados serão registrados na seção **Revisão de 01/12/2026**. Testes em computador ou simulações não substituem a verificação na placa real.

## Resultados históricos (30/11/2026)

| Parte | Testes | Falhas |
|---|---|---|
| Firmware (estados, fila, relé, BLE, nuvem, página local, Wi-Fi, reinício, fuzz de 20 mil operações) | 212 | 0 |
| API (login, sessão, comandos, telemetria, fila do dispositivo) | 107 | 0 |
| Painel (XSS, relé, botões, histórico, agenda, Bluetooth, desligar placa) | 104 | 0 |
| Cruzado: comandos reais do painel → firmware | 9 | 0 |
| Cruzado: telemetria real do firmware → API e → painel | incluído | 0 |
| Fuzz do firmware (130 mil entradas hostis, com detector de erros de memória) | — | 0 violações |
| Fuzz da API (30 mil requisições hostis) | — | 0 exceções |
| Fuzz do painel (220 estados aleatórios/hostis) | — | 0 exceções, 0 injeções |

Também foi feito **teste de mutação**: 14 proteções foram quebradas de propósito e os testes detectaram todas.

## Problemas encontrados e corrigidos nesta rodada

**Bluetooth (queda, demora, "GATT error unknown")**
- Cada clique gravava ~5 vezes na memória flash no instante em que o relé comuta; agora as gravações são
  adiadas (≈3 s; ao desligar, ≈0,3 s) e o comando é confirmado antes.
- O status BLE mudava a cada segundo enquanto o painel o lia em pedaços; agora só muda quando algo importante
  muda, e a hora/temperatura/umidade vão numa característica curta ("live") de leitura atômica.
- O painel lê só o "live" a cada 3 s e relê o status completo quando a revisão muda; erros isolados são
  repetidos em silêncio; se o Bluetooth cair, reconecta sozinho (4 tentativas).
- Notificações BLE só são enviadas se algum app assinou; Wi-Fi em modem-sleep (necessário para conviver com BLE).
- Restaurada a fila de operações Bluetooth que eu havia apagado por engano (pego pelos testes).

**Relé**
- Em modo DESLIGADO o firmware mantém a bobina do relé desativada por sinal ativo em LOW: GPIO 23 fica em HIGH (aprox. 3,3 V) e o contato normalmente aberto deve ficar aberto. O GPIO continua emitindo nível lógico; ele não alimenta a bomba.
- Ao ligar a placa, o pino do relé recebe o nível inativo ANTES de virar saída (sem pulso).
- Vigia do relé: se o pino sair do estado pedido, é corrigido e registrado.
- Mensagem do relé no painel e na página local: ATIVADO / DESATIVADO / divergência / sem comunicação.

**Novo: Desligar a placa** — botão com confirmação (nuvem e Bluetooth) e na página local. Para a bomba,
desativa e RETÉM o relé e coloca a ESP32 em modo economia. Só volta com EN/RESET ou desligando a energia.
Ligar dentro de 5 s cancela.

**Diagnóstico** — cada reinício é registrado em "Eventos do dispositivo" (ex.: "Reinicio: QUEDA DE TENSAO
(brownout)"), para saber se o relé está derrubando a alimentação.

**Segurança**
- Bluetooth: comandos exigem a senha do painel local (com bloqueio de 1 min após 5 erros); antes, qualquer
  pessoa ao alcance podia ligar/desligar a bomba.
- Login local e cookie: comparação em tempo constante e igualdade exata; bloqueio após 5 erros.
- API: bloqueio por IP após 8 logins errados, checagem de origem (anti-CSRF), validação e limite da telemetria,
  `off` só aceita `{halt:true}`, cabeçalhos extras (HSTS, X-Frame-Options, COOP).
- Painel: dados da placa/nuvem são normalizados; tipos errados não quebram a tela e nada vira HTML.
- Nuvem: confirmações de comando são reenviadas se a rede falhar (antes, o painel ficava "aguardando").
- Fila: Ligar/Desligar/Automático não apagam mais uma agenda pendente; comandos "recebidos" que não
  terminam expiram.
- Buffers do JSON dos 34 horários com margem para bibliotecas mais antigas.
- Watchdog de hardware (30 s): se o programa travar, a placa reinicia com o relé desligado.

## Auditoria local — 30/11/2026
- Firmware compilado com Arduino CLI 1.5.1, ESP32 core 3.3.11, flash 4 MB e partição Huge APP: 1.907.267 bytes de flash (60%) e 67.628 bytes de RAM global (20%).
- Sintaxe JavaScript validada em 14 arquivos; smoke tests de sessão, status, comandos de dispositivo e configuração passaram.
- Corrigida a repetição de configuração Wi-Fi durante estados de conexão: as tentativas agora usam `WiFi.reconnect()`.
- Leituras BLE ao vivo agora são mostradas como atuais mesmo quando o heartbeat na nuvem está antigo.
- Buffers de formatação de horários ampliados para evitar truncamento se houver dado corrompido na flash.
- Removidos dois arquivos auxiliares duplicados e sem referências (`cloud/api.js` e `cloud/api/app.js`); o helper único continua em `cloud/lib/api.js`.

## Auditoria local — 01/12/2026

Escopo desta revisão: checkout local, testes simulados com dependências substituídas e parsers extraídos para harness. Não houve chamada à Vercel/Supabase, teste em rede real, deploy, gravação ou teste com a placa.

### Arquitetura e entradas
- `TomadaHidroponia.ino` é firmware Arduino C++ para ESP32, não um executável C++ de computador. Ele oferece HTTP local com `WebServer`, uma interface HTML/JS embutida e BLE GATT; sincroniza com a API Vercel por HTTPS. O painel remoto está em `cloud/index.html` e `cloud/app.js`; rotas serverless em `cloud/api/`; acesso ao Supabase PostgREST em `cloud/lib/api.js`.
- Entradas no firmware: usuário/senha e formulário de controle/agenda HTTP; texto JSON recebido pela característica BLE; respostas HTTPS da API; valores persistidos em Preferences/NVS. Não há argumentos de linha de comando nem leitura de arquivos de caminho fornecido pelo cliente. As credenciais Wi-Fi/TLS são mantidas em `HydroSecrets.h`, que está ignorado pelo Git e não foi aberto.
- Dependências locais identificadas: Arduino-ESP32 3.3.12, ArduinoJson 7.4.3, Adafruit DHT 1.4.7 e bibliotecas integradas ESP32/Arduino. `cloud/package.json` não declara dependências npm e não há lockfile, portanto `npm audit` não tem inventário para auditar; a tentativa offline terminou com `ENOLOCK`.

### Problemas encontrados e correções locais
- **Média — vazamento de erro interno das APIs.** As rotas de comando, status, ack e telemetria retornavam mensagem de erro do Supabase. Agora devolvem mensagens genéricas em `cloud/api/{command,commands,status}.js`, `cloud/api/device/{ack,commands,telemetry}.js` e `cloud/lib/api.js`.
- **Média — validação de agenda/telemetria incompleta.** Alguns campos eram passados direto a regex ou convertidos com `String()`, e propriedades extras eram aceitas. Objetos malformados podiam gerar erro 500 ou conversões inesperadas. Os endpoints agora verificam tipo, formato e propriedades aceitas em `cloud/api/command.js` e `cloud/api/device/telemetry.js`.
- **Baixa — entradas sem limite razoável.** `cloud/lib/api.js` agora rejeita cabeçalho de sessão acima de 1024 caracteres e Authorization do dispositivo acima de 300. Login local rejeita campos muito grandes em `TomadaHidroponia.ino`.
- **Baixa — token local curto.** O token de sessão da interface local passou de 64 para 128 bits aleatórios em `TomadaHidroponia.ino`.
- **Baixa — diagnóstico público revelava rede/IP.** `/teste` agora responde apenas que o servidor está ativo, sem publicar estado Wi-Fi ou IP.
- **Baixa — flags BLE ambíguas.** O parser da agenda BLE agora só aceita flags de período usado/ativo com valores válidos.

### Segurança C++ e teste controlado
- A busca manual não encontrou cópias perigosas óbvias com `strcpy`, `sprintf`, `sscanf`, `malloc/free` ou format string controlada pelo usuário. Os usos localizados de buffers têm tamanhos fixos e/ou checagem de comprimento. Não encontrei leitura de caminho de arquivo controlável pelo cliente nem servidor de upload/`serveStatic()` no sketch.
- Os parsers reais `parseHHMM` e `parseCompactSchedule` foram isolados do `.ino`, compilados com ASan/UBSan e submetidos a casos-limite e 50.000 entradas aleatórias; não houve erro de memória/UB no harness. Isso não equivale a fuzzing do firmware completo.
- Testes simulados de API: horários com tipos errados e propriedades extras retornaram 400; objetos hostis em campos de histórico foram normalizados sem 500; erros Supabase simulados retornaram resposta genérica sem mensagem sentinela; endpoints sem sessão/token e cabeçalhos grandes foram recusados; origem cruzada foi recusada. Mais 2.000 corpos de telemetria malformados não causaram 500. O `fetch` do banco foi mockado: nenhum banco real foi consultado.
- `node --check` passou nos arquivos `.js` de `cloud/`; `git diff --check` passou. Varredura de padrões de segredos nos arquivos rastreados não encontrou correspondências; `HydroSecrets.h` não foi lido nem incluído.

### Dependências e advisories
- O Arduino-ESP32 local está em 3.3.12. Advisories oficiais publicados para versões até 3.3.11 incluem bypass de autenticação e path traversal em `serveStatic()`; a versão identificada está acima do intervalo afetado. O sketch não usa o autenticador embutido nem `serveStatic()`. A falha crítica de parser multipart foi corrigida upstream a partir de 3.3.8 e o sketch também não registra upload multipart. Referências: [bypass de autenticação](https://github.com/espressif/arduino-esp32/security/advisories/GHSA-w887-pg2w-mfj2), [path traversal](https://github.com/espressif/arduino-esp32/security/advisories/GHSA-vqp8-ppw3-8mc7) e [overflow multipart](https://github.com/espressif/arduino-esp32/security/advisories/GHSA-8cmm-3887-r32j).
- ArduinoJson 7.4.3 inclui correção upstream para overflow em conversão numérica `as<T>()`; a versão local é essa. [Registro da versão 7.4.3](https://github.com/bblanchon/ArduinoJson/releases/tag/v7.4.3).
- Não apareceu advisory de segurança para Adafruit DHT 1.4.7 na consulta feita, mas isso não substitui uma varredura completa de SBOM/CVE. O `npm audit` não foi possível sem lockfile e sem dependências declaradas.

### Riscos que permanecem
- A interface HTTP local não usa TLS: alguém na mesma rede pode observar credenciais/cookies. BLE também não cifra a senha do comando. Use rede isolada e evite operar em Wi-Fi público; eliminar esse risco pede uma decisão de arquitetura.
- O limite de tentativas de login da API usa memória da instância serverless; não é global e pode ser contornado com instâncias paralelas. Rate limit persistente exigiria serviço/infraestrutura adicional.
- O `WebServer` do Arduino pode consumir recursos ao receber pedidos HTTP lentos ou grandes antes de chegar aos validadores da aplicação; os testes simulados não medem esse comportamento na placa.
- Não foi possível concluir a compilação completa do `.ino`: o Arduino CLI bundled (1.5.1) iniciou o build com ESP32 core 3.3.12, mas ficou mais de três minutos sem saída útil e foi interrompido. Não houve gravação da placa.

### Não executado
- `cppcheck` não está instalado. `clang-tidy`, MSan/TSan e análise estática completa do projeto embarcado não foram executados. ASan/UBSan cobriram apenas o harness dos parsers.
- Não testados: browser real, HTTPS com os segredos locais, login BLE por sniffer, rede da escola, banco/deploy, reinício por queda de energia, relé físico, bomba e sensores. O teste de força bruta não foi feito contra serviço real; a API foi simulada localmente.

## O que NÃO foi possível verificar
- O funcionamento físico do módulo/contato do relé, bomba, sensores, Bluetooth com o navegador do usuário e Wi-Fi da escola.
- Certificado TLS do `HydroSecrets.h`.
- Certificado TLS do `HydroSecrets.h` e o Wi-Fi da escola.
- O efeito elétrico do relé/bomba sobre a alimentação (queda de tensão). O software só consegue registrar.
- O contato físico do relé: o painel mostra o estado lido no pino, não o contato.

## Pontos conhecidos, aceitos
- `/teste` e `/ping` da página local respondem sem login (só informam que a placa está viva).
- A página local usa HTTP (rede interna): a senha trafega sem criptografia dentro da rede da escola.
- O Bluetooth não é criptografado: a senha dos comandos pode ser capturada por quem tiver um sniffer BLE
  perto no momento em que você enviar um comando. É bem mais difícil do que antes, mas não é perfeito.

## Auditoria de produção — Supabase + Vercel — 01/12/2026

### Backup anterior à auditoria
- Cópia completa criada antes das consultas, fora do OneDrive: `C:\Users\gusta\AppData\Local\TomadaHidroponia_BACKUPS\TomadaHidroponia_20261201_191120`.
- Inclui `.git`, código, arquivos locais ignorados e `HydroSecrets.h`; 122 arquivos / 1.858.300 bytes. O arquivo de segredos está somente no backup local e não foi exibido.

### Supabase (somente leitura)
- Projeto `hidroponia-adib`, estado ativo. O catálogo e o Security Advisor mostram RLS ligado em `public.commands` e `public.device_state`, sem policies. Sem policy, o acesso por `anon`/`authenticated` não recebe linhas; isso combina com o desenho local de deixar o acesso somente às Vercel Functions. Advisor: `RLS Enabled No Policy` (informativo, 2 tabelas), sem alteração aplicada.
- Tentativa REST `GET` com chave pública nas duas tabelas retornou `404 PGRST205` (tabela não encontrada no schema cache da API); nenhum conteúdo de linha foi retornado. Portanto, essa chamada não prova sozinha o comportamento de uma policy por linha; a evidência é o catálogo + Advisor, que mostram RLS habilitado e nenhuma policy.
- Storage: zero buckets. Edge Functions: nenhuma. Não há bucket público nem função para revisar.
- Auth: endpoint somente leitura informa provedor de e-mail ativo, `disable_signup=false` e confirmação de e-mail exigida (`mailer_autoconfirm=false`); consulta agregada retornou 0 usuários Auth. Não tentei signup, pois criaria registro de produção. Se o painel deve aceitar somente o login próprio da Vercel, é recomendado desativar cadastro no Supabase Auth se esse provedor não for usado.
- Chave `SUPABASE_SERVICE_ROLE_KEY` existe no ambiente Vercel como `Secret`, escopo Production, valor não descriptografado. Não aparece nos arquivos frontend locais ou no JS servido. Busca de padrões em 93 blobs Git não encontrou segredo service-role; `HydroSecrets.h` não está rastreado.

### Vercel (GET e chamadas recusadas antes de escrita)
- Projeto `adib-hidroponia`; domínio de produção responde. Deploy pronto atual: commit `c094eab7adbb9794f653a9a46ece727cd6ef9e4a`. Não havia branch Supabase nem deployment Preview.
- Cabeçalhos observados na resposta de produção: CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), HSTS de 2 anos, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Permissions-Policy`. A resposta não publicou `Access-Control-Allow-Origin` para a origem de teste; chamada cross-origin a `/api/command` foi recusada com 403.
- JavaScript público `/app.js`: 200, sem padrão de `service_role` ou `sb_secret_`, sem comentário de source map. `/app.js.map`, `/index.html.map` e `/styles.css.map` responderam 404.
- Rotas GET `/api/session`, `/api/status`, `/api/commands` e `/api/device/commands` sem sessão retornaram 401. Com cookie de sessão inválido, status permaneceu 401. POST de comando sem sessão retornou 401; origem externa retornou 403; POST de telemetria/ack sem token e GET de comandos do dispositivo com token inválido retornaram 401. Pela ordem do código, esses pedidos foram recusados antes de qualquer consulta/mutação no Supabase.
- **Achado médio — erro interno exposto no deploy atual.** O commit de produção usa `error.message` em `cloud/api/command.js`, `cloud/api/commands.js`, `cloud/api/status.js`, `cloud/api/device/commands.js` e `cloud/api/device/telemetry.js`. Se o Supabase responder erro a uma solicitação autenticada, detalhes internos podem voltar ao painel/dispositivo. O checkout local já troca essas respostas por mensagens genéricas; essa correção ainda não está no deploy. Não provoquei erro autenticado no banco real porque isso exige sessão válida e poderia alcançar operações com dados.
- **Achado baixo/médio — rate limit não é global.** Login usa `Map` em memória da Function (8 falhas / 10 min por instância). Reinícios/instâncias paralelas não compartilham o contador. Recomenda-se limite centralizado com armazenamento atômico e expiração; não configurei serviço adicional.
- Logs de execução não puderam ser auditados: o plano Hobby respondeu que não retém logs para a janela solicitada. Isso significa “sem evidência disponível”, não “logs sem vazamento”.

### Testes de escrita não realizados
- Não existe branch de staging Supabase nem Preview Vercel listado. Não executei signup, inserts, updates, deletes, telemetria autenticada, ack autenticado ou payload malformado autenticado em produção. Esses testes exigem ambiente isolado ou aprovação específica.
- Testes de autenticação e origem realizados foram recusados antes de acessar o banco. Token expirado assinado não foi fabricado, pois isso exigiria o segredo de sessão; cookie inválido foi testado e o código valida assinatura e `exp`.
- Nenhuma policy, variável, configuração de Auth ou deploy foi alterado remotamente.

### Ações necessárias
1. Se o Supabase Auth não for usado pelo projeto, desligar o cadastro público (`disable_signup=true`) no painel Supabase; não foi alterado para evitar interromper um fluxo de cadastro que você talvez queira.
2. Publicar o checkout local com os erros genéricos somente depois da sua autorização explícita para commit/push/deploy.
3. Se quiser validar signup e payload autenticado, criar/autorizar um staging isolado ou aprovar nominalmente o teste de escrita em produção; sem isso, manter os testes sem escrita.
4. Para fechar análise de logs, habilitar retenção/acesso adequado ou revisar manualmente no Vercel quando os logs estiverem disponíveis.

## Decisão prévia — HTTPS da página local (01/12/2026)

Antes de alterar o firmware, mapeei a página local atual (`WebServer` na porta 80):

| Rota | Dados recebidos/enviados | Classificação |
|---|---|---|
| `GET /login` | HTML estático do login | Não contém segredo por si só |
| `POST /api/login` | Usuário e senha em `application/x-www-form-urlencoded`; devolve cookie `HIDROSESSID` | **Sensível**: credenciais e token de sessão trafegam sem TLS |
| `GET /` | Cookie de sessão; devolve painel | **Sensível**: token/cookie autenticador |
| `GET /api/status` | Cookie; responde sensores, estado, agenda, IP e histórico | Operacional, contém dado privado do sistema |
| `POST /api/control` | Cookie e ação (ligar/desligar/automático/desligar placa) | **Sensível**: comando de atuador |
| `POST /api/schedules` | Cookie e horários/flags dos 34 períodos | Dado operacional; alteração autenticada |
| `POST /api/logout` | Cookie de sessão | **Sensível**: token de sessão |
| `GET /ping`, `GET /teste` | Sem autenticação; só resposta `pong`/servidor ativo | Não sensível |

Não há endpoint local para configurar Wi-Fi; SSID/senha não trafegam por esse painel. O login, cookie e comandos trafegam em HTTP claro. **Decisão tomada antes da implementação: migrar o servidor local para HTTPS com `esp_https_server`; manter a porta 80 apenas para redirecionar navegação GET e rejeitar POST, sem servir login nem aceitar comandos por HTTP.** O certificado será local e terá SAN para o IP padrão do AP e hostname mDNS. Navegadores precisarão confiar no certificado local; sem essa confiança, HTTPS protege o tráfego contra leitura passiva, mas o navegador exibirá aviso e alguns recursos (incluindo Web Bluetooth) podem não considerar a origem segura.
