# Painel remoto — Vercel e Supabase

A pasta contém a interface web, as funções de API executadas na Vercel e o esquema do banco Supabase. O painel permite acompanhar a última telemetria e enfileirar comandos autenticados para a ESP32. A placa inicia conexões HTTPS de saída; o serviço em nuvem não se conecta diretamente ao relé.

## Fluxo de dados

- A interface web usa sessão protegida por cookie `HttpOnly`, `Secure` e `SameSite`.
- A API valida a sessão do painel e a credencial do dispositivo antes de aceitar comandos ou telemetria.
- A ESP32 consulta comandos e envia confirmações/telemetria por HTTPS.
- O painel público de configuração fornece apenas o identificador do dispositivo; chaves administrativas e tokens ficam no backend.
- A fila tem validade limitada. A agenda local da ESP32 continua sendo a autoridade para o acionamento e pode operar sem conexão com a nuvem enquanto houver horário válido.

## Rotas principais

| Endpoint | Uso e autenticação |
|---|---|
| `GET /api/config` | Identificador público do dispositivo. |
| `POST /api/login` | Autenticação do painel e criação de sessão. |
| `GET /api/session` | Validação da sessão do painel. |
| `GET /api/status` | Estado mais recente, telemetria e histórico disponíveis. |
| `POST /api/command` | Comando autenticado do painel. |
| `POST /api/logout` | Encerramento da sessão do painel. |
| `POST /api/device/telemetry` | Telemetria autenticada da ESP32. |
| `GET /api/device/commands` | Consulta autenticada da fila pela ESP32. |
| `POST /api/device/ack` | Confirmação de recebimento/execução pela ESP32. |

## Segurança e limites conhecidos

As tabelas de comandos e estado usam Row Level Security sem políticas de acesso público; as operações de backend ocorrem pelas funções server-side. O site envia cabeçalhos de segurança e as rotas privadas recusam requisições sem sessão ou token válido.

O bloqueio de tentativas de login mantido em memória por instância não é um limitador global distribuído. A configuração de Firewall e Security Review da Vercel deve ser revisada no painel da equipe. A placa só confirma a execução depois de receber e processar a solicitação; a API não pode certificar a posição física dos contatos do relé.

A interface local da ESP32 usa HTTP na rede local e o enlace BLE não oferece criptografia de aplicação neste projeto. O acesso remoto usa HTTPS. A chave de serviço Supabase, os tokens, senhas e credenciais Wi-Fi não devem ser incluídos no frontend ou em arquivos públicos.

O funcionamento depende dos planos e limites correntes da Vercel e do Supabase. A telemetria periódica e as consultas da fila consomem requisições. A disponibilidade da nuvem não é necessária para a agenda local, mas é necessária para o monitoramento e controle remoto.
