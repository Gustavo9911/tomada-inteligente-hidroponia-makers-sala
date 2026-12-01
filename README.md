# Tomada Inteligente para Hidroponia — Makers Sala

Projeto científico de automação hidropônica da equipe Makers Sala, da Escola Estadual Adib Miguel Haddad. O sistema usa ESP32 para controlar uma bomba de circulação, acompanhar temperatura e umidade e oferecer acesso por painel web, Wi-Fi e Bluetooth LE.

## O que o sistema faz

- Executa localmente uma agenda diária com até 34 períodos programáveis; os horários são persistidos na ESP32 e não dependem de a página estar aberta.
- Oferece os modos Desligado, Ligado e Automático. O modo manual tem limite de 30 minutos enquanto a chave boia não está instalada.
- Mostra estado da bomba, temperatura, umidade, ciclos, duração de funcionamento, agenda e eventos no painel local/remoto.
- Permite acesso local por Wi-Fi/Bluetooth LE e acesso remoto pelo painel hospedado na Vercel, com dados armazenados pelo backend Supabase.
- Continua executando a agenda local quando a conexão com a nuvem cai, desde que o relógio da placa esteja sincronizado.

## Estado atual e limitações

A chave boia está prevista, mas ainda não está instalada. Por isso, o painel mostra “Em breve” e a proteção por nível de água não está ativa na configuração atual. Não considere o sistema protegido contra reservatório vazio até a boia estar instalada e validada.

O relé é comandado pela placa; a indicação no painel representa o sinal lógico lido no GPIO e não confirma a condição física dos contatos. A agenda automática depende de horário válido: a ESP32 sincroniza por NTP e pode receber o horário do celular via Bluetooth LE. Após reinício sem fonte de horário, a agenda fica parada até a sincronização.

O sistema usa DHT22 para temperatura e umidade do ar. A qualidade das leituras depende da instalação e do próprio sensor. O funcionamento real da bomba, do relé e das conexões sem fio deve ser avaliado no equipamento montado; resultados de testes de software não substituem esses testes físicos.

## Arquitetura

```mermaid
flowchart LR
  U[Celular ou computador] -->|Wi-Fi local e HTTP| E[ESP32: controle e agenda]
  U -->|Bluetooth LE| E
  U -->|HTTPS| V[Vercel: painel e API]
  E -->|HTTPS iniciado pela placa| V
  V --> S[Supabase: estado e fila de comandos]
  E --> R[Relé e bomba]
  D[DHT22] --> E
  F[Chave boia planejada; ainda não instalada] -.-> E
```

A ESP32 é responsável pelo estado físico e pela agenda. O painel em nuvem solicita ações e apresenta confirmações recebidas da placa; ele não aciona diretamente o relé.

## Interface e agenda

A programação tem até 34 períodos com horários de ligar e desligar. Cada período pode ser ativado ou desativado. A agenda repete diariamente, não é reordenada automaticamente pelo painel e é executada pela ESP32 quando há hora válida. Horários inválidos ou iguais não formam um período de funcionamento.

O painel mostra o estado atual e o próximo período com base na última comunicação válida. Quando a placa não está comunicando, o painel não pode confirmar qual estado ou horário está efetivamente em execução.

## Segurança

A parte de rede elétrica deve permanecer fechada, isolada e protegida contra umidade. A montagem e a inspeção de 110/220 V devem ser feitas por pessoa habilitada; não use protoboard com tensão de rede. Faça demonstrações com a carga desenergizada até a instalação ser inspecionada.

Credenciais, tokens e arquivos privados não pertencem ao repositório público. A interface local usa HTTP na rede local; o painel remoto usa HTTPS. O relé e a bomba precisam de validação física independente do estado exibido na tela.

## Projeto científico

O estudo compara operação manual e por agenda e registra temperatura, umidade, ciclos, duração do acionamento, eventos e consumo medido. Para uma comparação válida, mantenha semelhantes as condições do cultivo e repita as medições. Como a boia ainda não está instalada, não apresente resultados de proteção contra nível baixo como se já tivessem sido medidos.

**Justificativa:** O cultivo hidropônico depende da circulação de solução nutritiva e de condições ambientais adequadas. Este projeto investiga se uma automação acessível com agenda local e monitoramento ambiental ajuda a organizar o funcionamento da bomba. O registro de ciclos, duração e consumo permite comparar estratégias de manejo com dados observáveis e discutir eficiência e limitações de um sistema IoT de baixo custo.

## Créditos

**Equipe Makers Sala** — Escola Estadual Adib Miguel Haddad.

Os nomes individuais de estudantes e orientadores devem ser informados pela equipe antes da publicação final.

## Arquivos de referência

- `TomadaHidroponia.ino` — firmware do ESP32.
- `cloud/` — painel e API remotos.
- `RELATORIO_TESTES.md` — verificações realizadas e limitações conhecidas.
- `cloud/README.md` — visão geral da integração em nuvem.
