# Relatório consolidado de testes — API Bizzu Concursos

## Identificação do ambiente

- Relatório gerado em: 16/12/2026, 21:38:24 (America/Fortaleza).
- Execuções: funcional 2026-12-16T23:30:21.901Z; estrutural 2026-12-16T23:30:29.453Z; carga 2026-12-17T00:38:13.422Z.
- Node.js: v24.14.1; SO: win32 10.0.26300 (x64).
- Git: branch `main`, commit `5cecc82`.
- Arquitetura: API Node.js/Express em porta local efêmera, Firebase/Auth e Firestore simulados em memória. IA simulada na suíte funcional. Carga sem acesso a Firestore ou Gemini reais.

## Seção 1 — Teste Funcional (Caixa-Preta)

Objetivo: verificar contratos HTTP públicos, autenticação, permissões, limites do suporte e regras de acesso à IA. Técnicas: Partição de Equivalência, Análise de Valor-Limite e Segurança/Controle de Acesso.

Resultado: **26/26 casos aprovados**, 0 reprovados.

| ID | Módulo | Endpoint | Técnica | Entrada resumida | Esperado | Obtido | Status | Duração (ms) |
|---|---|---|---|---|---:|---:|---|---:|
| CT-01 | Rotas públicas | `GET /` | Partição de Equivalência | Raiz | 200 | 200 | passou | 119,65 |
| CT-02 | Editais | `GET /editais` | Partição de Equivalência | Lista disponível | 200 | 200 | passou | 23,75 |
| CT-03 | Editais | `GET /editais/edital-1` | Partição de Equivalência | ID existente | 200 | 200 | passou | 17,89 |
| CT-04 | Editais | `GET /editais/ausente` | Partição de Equivalência | ID inexistente | 404 | 404 | passou | 11,84 |
| CT-05 | Matérias | `GET /materias` | Partição de Equivalência | Lista disponível | 200 | 200 | passou | 9,86 |
| CT-06 | Documentação | `GET /api-docs.json` | Partição de Equivalência | OpenAPI público | 200 | 200 | passou | 10,19 |
| CT-07 | Autenticação | `GET /admin/me` | Segurança/Controle de Acesso | Sem token | 401 | 401 | passou | 15,13 |
| CT-08 | Autenticação | `GET /admin/me` | Segurança/Controle de Acesso | Token inválido | 401 | 401 | passou | 9,74 |
| CT-09 | RBAC | `GET /admin/me` | Segurança/Controle de Acesso | Usuário comum | 403 | 403 | passou | 7,96 |
| CT-10 | RBAC | `GET /admin/admins` | Segurança/Controle de Acesso | Admin sem permissão admins | 403 | 403 | passou | 6,19 |
| CT-11 | RBAC | `GET /admin/planos/config` | Segurança/Controle de Acesso | Admin com permissão planos | 200 | 200 | passou | 16,04 |
| CT-12 | Conta Dona | `PATCH /admin/admins/dona@bizzu.com` | Segurança/Controle de Acesso | Desativação proibida | 403 | 403 | passou | 75,92 |
| CT-13 | Conta Dona | `DELETE /admin/admins/dona@bizzu.com` | Segurança/Controle de Acesso | Exclusão proibida | 403 | 403 | passou | 7,49 |
| CT-14 | Suporte | `POST /usuarios/suporte/chamados` | Análise de Valor-Limite | Mensagem de 1 caractere | 400 | 400 | passou | 9,73 |
| CT-15 | Suporte | `POST /usuarios/suporte/chamados` | Análise de Valor-Limite | Mensagem de 2 caracteres | 201 | 201 | passou | 9,56 |
| CT-16 | Suporte | `POST /usuarios/suporte/chamados/doc-1/mensagens` | Análise de Valor-Limite | Mensagem de 10.000 caracteres | 201 | 201 | passou | 12,05 |
| CT-17 | Suporte | `POST /usuarios/suporte/chamados/doc-1/mensagens` | Análise de Valor-Limite | Mensagem de 10.001 caracteres | 400 | 400 | passou | 9,26 |
| CT-18 | Suporte | `POST /usuarios/suporte/chamados/doc-1/mensagens` | Análise de Valor-Limite | Mensagem vazia com anexo válido | 201 | 201 | passou | 7,87 |
| CT-19 | Suporte | `POST /usuarios/suporte/chamados/doc-1/mensagens` | Partição de Equivalência | Campo legado texto | 201 | 201 | passou | 8,9 |
| CT-20 | Suporte | `POST /usuarios/suporte/chamados/doc-1/mensagens` | Partição de Equivalência | Campo mensagem | 201 | 201 | passou | 5,67 |
| CT-21 | Planos e IA | `POST /usuarios/editais/ia/extrair-cargo` | Segurança/Controle de Acesso | Plano Grátis bloqueado | 403 | 403 | passou | 7,46 |
| CT-22 | Planos e IA | `PUT /admin/planos/config` | Partição de Equivalência | Limite Pro atualizado para 1 | 200 | 200 | passou | 7,18 |
| CT-23 | Planos e IA | `POST /usuarios/editais/ia/extrair-cargo` | Partição de Equivalência | Plano Pro liberado | 200 | 200 | passou | 19,18 |
| CT-24 | Planos e IA | `POST /usuarios/editais/ia/extrair-cargo` | Análise de Valor-Limite | Cota diária excedida | 429 | 429 | passou | 9,51 |
| CT-25 | Planos e IA | `PUT /admin/planos/config` | Partição de Equivalência | Limite Pro atualizado para ilimitado | 200 | 200 | passou | 4,05 |
| CT-26 | Planos e IA | `POST /usuarios/editais/ia/extrair-cargo` | Partição de Equivalência | Liberação dinâmica após PUT | 200 | 200 | passou | 4,76 |

## Seção 2 — Teste Estrutural (Caixa-Branca)

Toda a suíte `node --test` foi executada sob c8, incluindo testes preexistentes e funcionais. A tabela mostra cobertura de arquivos da aplicação; diretórios de teste, scripts, relatórios e dependências foram excluídos.

| Arquivo | Statements / Lines | Branches | Functions |
|---|---:|---:|---:|
| adminAccess.js | 100,00% / 100,00% | 80,00% | 100,00% |
| adminManagementService.js | 93,07% / 93,07% | 71,27% | 100,00% |
| dashboardService.js | 99,32% / 99,32% | 90,96% | 100,00% |
| docs/openapi.js | 100,00% / 100,00% | 90,90% | 100,00% |
| editais.js | 98,10% / 98,10% | 85,04% | 100,00% |
| firebaseAdmin.js | 65,75% / 65,75% | 73,68% | 20,00% |
| geminiService.js | 96,32% / 96,32% | 87,20% | 94,44% |
| index.js | 94,42% / 94,42% | 75,00% | 100,00% |
| notificationService.js | 100,00% / 100,00% | 96,26% | 100,00% |
| pdfExtractor.js | 100,00% / 100,00% | 100,00% | 100,00% |
| planosService.js | 100,00% / 100,00% | 88,15% | 100,00% |
| suporteService.js | 89,20% / 89,20% | 63,21% | 100,00% |
| usuarioIa.js | 98,09% / 98,09% | 83,92% | 100,00% |
| verificarAdmin.js | 91,66% / 91,66% | 90,90% | 100,00% |
| **Total** | 95,87% / 95,87% | 83,71% | 96,08% |

Análise: os testes cobrem rotas HTTP, regras de planos e permissões, normalização de editais e caminhos de erro já presentes na suíte. Nenhum arquivo ficou abaixo de 50% em linhas ou 35% em branches.

Relatório navegável: [reports/coverage/index.html](../reports/coverage/index.html). Dados: [coverage-summary.json](../reports/coverage/coverage-summary.json).

## Seção 3 — Teste de Carga (Desempenho)

Cada cenário durou aproximadamente 10 segundos. As requisições alternaram entre as duas rotas listadas no resultado JSON. Throughput usa MB decimais por segundo. Falhas incluem respostas HTTP 4xx/5xx, erros de conexão, timeouts e anomalias `mismatches`/`resets`; o percentual usa as requisições enviadas como denominador. Erros de execução contam erros de conexão (incluindo timeouts), `mismatches` e `resets`; uma exceção no cenário conta como um erro de execução.

### Critérios formais de aceitação

A função `avaliarResultado(cenario)` aprova um cenário somente quando **todos** os critérios abaixo são atendidos:

1. `p95 <= 500` — latência do percentil 95 de até 500 ms.
2. `taxaFalhas <= 1` — no máximo 1% de falhas.
3. `requisicoes >= 1` — pelo menos uma requisição concluída.
4. `errosExecucao === 0` — nenhum erro de execução, exceção ou timeout.

### Resultados por cenário

| Cenário | Conexões | Método e rotas | Requisições | Falhas (total e %) | RPS | Falhas/s | Tamanho médio (bytes) | Resultado |
|---|---:|---|---:|---:|---:|---:|---:|---|
| Carga Leve (Baseline) | 10 | `GET /editais`<br>`GET /materias` | 81.050 | 0 (0,00%) | 8.106,6 | 0 | 454,51 | **APROVADO** |
| Carga Moderada | 50 | `GET /editais`<br>`GET /editais/edital-1` | 79.150 | 0 (0,00%) | 7.916 | 0 | 527,98 | **APROVADO** |
| Estresse / Pico | 100 | `GET /editais`<br>`GET /api-docs.json` | 31.175 | 0 (0,00%) | 3.117,6 | 0 | 27.117,64 | **APROVADO** |

| Cenário | Mínima (ms) | Mediana/p50 (ms) | Média (ms) | p95 (ms) | p99 (ms) | Máxima (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Carga Leve (Baseline) | 1 | 1 | 1,03 | 1,63 | 2 | 20 |
| Carga Moderada | 5 | 6 | 5,89 | 7,21 | 8 | 27 |
| Estresse / Pico | 21 | 31 | 31,86 | 43,36 | 58 | 89 |

| Cenário | RPS pico | Throughput (MB/s) | 2xx | 4xx | 5xx | Timeouts | Erros de conexão | Erros de execução |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Carga Leve (Baseline) | 8.680 | 3,68 | 81.050 | 0 | 0 | 0 | 0 | 0 |
| Carga Moderada | 8.100 | 4,18 | 79.150 | 0 | 0 | 0 | 0 | 0 |
| Estresse / Pico | 3.347 | 84,54 | 31.175 | 0 | 0 | 0 | 0 | 0 |


### Glossário das métricas

| Métrica | Significado |
|---|---|
| ms | Milissegundos; 1.000 ms equivalem a 1 segundo. |
| Mínima / máxima | Menor e maior latência observadas. |
| Média / average | Soma das latências dividida pelo número de respostas. |
| Mediana / p50 | 50% das respostas tiveram latência igual ou inferior a esse valor. |
| p95 | 95% das respostas tiveram latência igual ou inferior a esse valor. |
| p99 | 99% das respostas tiveram latência igual ou inferior a esse valor. |
| Tamanho médio (bytes) / averageSizeBytes | Total de bytes de resposta dividido pelas requisições concluídas. |
| RPS | Requisições concluídas por segundo, em média; RPS pico é o maior valor amostrado. |
| Falhas/s / failuresPerSec | Total de falhas dividido pela duração do cenário em segundos. |
| Taxa de falhas | Falhas divididas pelas requisições enviadas, em porcentagem. |
| Throughput | Bytes de resposta recebidos por segundo, convertidos para MB decimais. |
| 2xx / 4xx / 5xx | Respostas HTTP de sucesso, erro do cliente e erro do servidor. |
| Erros de execução | Erros de conexão, timeouts, anomalias do autocannon ou exceção. |

Análise: com 100 conexões, a vazão média foi 3.117,6 req/s (0,38× a linha de base), com p95 de 43,36 ms. O cenário de pico inclui a resposta maior de `/api-docs.json`; a variação de vazão combina aumento de conexões e mudança de rota, portanto não é uma curva de escalabilidade isolada. Os resultados medem a camada Express e a serialização das respostas com dados em memória; não representam a capacidade do Firestore/Gemini em produção. Gargalos de rede externa e cotas desses serviços exigem medição separada.

Dados completos: [carga-resultado.json](../reports/carga-resultado.json).

## Como reproduzir

```powershell
npm.cmd install
npm.cmd run test:funcional
npm.cmd run test:estrutural
npm.cmd run test:carga
npm.cmd run test:relatorio
```
