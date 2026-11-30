# Relatório de testes e segurança — Hidroponia ESP32

Tudo abaixo foi executado de verdade: o firmware foi **compilado no computador** (o `.ino` inteiro, com
ArduinoJson) e testado com componentes simulados; a API e o painel foram testados com banco e navegador
simulados. **Nada disso substitui o teste na placa real.**

## Resultado final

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
- Em modo DESLIGADO o relé nunca recebe energia (testado em 20 mil operações aleatórias e no boot).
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

## O que NÃO foi possível verificar
- Compilação no Arduino IDE com o seu núcleo ESP32 (o código compila nos dois estilos de API, antigo e 3.x).
  Se o watchdog der erro de compilação, troque `HW_WATCHDOG_ENABLED` para `0`.
- Certificado TLS do `HydroSecrets.h` e o Wi-Fi da escola.
- O efeito elétrico do relé/bomba sobre a alimentação (queda de tensão). O software só consegue registrar.
- O contato físico do relé: o painel mostra o estado lido no pino, não o contato.

## Pontos conhecidos, aceitos
- `/teste` e `/ping` da página local respondem sem login (só informam que a placa está viva).
- A página local usa HTTP (rede interna): a senha trafega sem criptografia dentro da rede da escola.
- O Bluetooth não é criptografado: a senha dos comandos pode ser capturada por quem tiver um sniffer BLE
  perto no momento em que você enviar um comando. É bem mais difícil do que antes, mas não é perfeito.
