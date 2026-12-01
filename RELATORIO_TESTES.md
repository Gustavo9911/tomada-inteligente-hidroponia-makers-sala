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

## Revisão de 01/12/2026

- Compilação completa do `TomadaHidroponia.ino` com Arduino CLI 1.5.1 e perfil ESP32 Dev Module / flash 4 MB / Huge APP: **passou**, 1.910.767 bytes de flash e 67.948 bytes de RAM global.
- Sintaxe JavaScript: `node --check` passou nos 12 arquivos `.js` da pasta `cloud/`.
- `git diff --check`: passou.
- Modelo isolado da regra da agenda: passaram 9 verificações para início inclusivo, fim exclusivo, minuto anterior ao fim, virada da meia-noite, janelas seguidas, slot 34 e relógio sem sincronização. **Isso é simulação da regra; não é execução do firmware nem teste na placa.**
- Correção de BLE e de sincronização do relógio foi compilada/verificada estaticamente, mas ainda não foi exercitada com navegador e ESP32 físicos.
- Não foram testados nesta rodada: gravação USB, comportamento do relé físico, bomba, sensores reais, Bluetooth/Web Bluetooth, Wi-Fi da escola ou implantação de produção. Esses itens dependem da etapa na placa real.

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
