# API Bizzu Concursos

API Node.js/Express 5 que fornece editais e disciplinas ao aplicativo Flutter e serviços de administração, IA, suporte, planos, notificações e métricas ao painel React. Usa Firebase Admin SDK, Google Gemini e OpenAPI/Swagger. A execução em produção é definida para Vercel em `vercel.json`.

## Estrutura do projeto

```text
├── index.js                    Rotas Express, CORS e tratamento de erros.
├── editais.js                  Leitura e normalização de editais e disciplinas.
├── firebaseAdmin.js            Inicialização do Firebase Admin SDK.
├── adminAccess.js              Perfis e chaves de permissão RBAC.
├── verificarAdmin.js           Autenticação e autorização administrativa.
├── usuarioIa.js                Autenticação do usuário e cota de IA por plano.
├── adminManagementService.js   Gestão das contas administrativas.
├── planosService.js            Configuração de planos e assinaturas de usuários.
├── geminiService.js            Extração de editais e cargos com Gemini.
├── pdfExtractor.js             Extração local de texto de PDFs.
├── suporteService.js           Chamados e mensagens de suporte.
├── notificationService.js      Prévia, envio e histórico de notificações.
├── dashboardService.js         Métricas do Firestore e Google Analytics 4.
├── docs/                       Especificação OpenAPI e relatório consolidado.
├── scripts/                    Teste de carga e gerador do relatório.
├── test/                       Suítes Node.js e auxiliares de teste.
└── reports/                    Resultados JSON e cobertura gerada localmente.
```

## Configuração e execução local

Use Node.js 24 e npm. O repositório não fixa a versão em `package.json`; Node.js 24 é a versão registrada na execução dos testes. Instale as dependências, copie o exemplo de configuração e inicie a API:

```powershell
npm install
Copy-Item .env.example .env
node index.js
```

Por padrão, a API escuta na porta 3000; `PORT` permite alterá-la. O arquivo `.env` é carregado fora de produção e deve conter credenciais válidas para rotas que acessam Firebase ou Gemini.

| Variável em `.env.example` | Obrigatoriedade | Função |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Obrigatória **ou** o trio abaixo | JSON da conta de serviço Firebase; tem prioridade sobre as variáveis separadas. |
| `FIREBASE_PROJECT_ID` | Obrigatória se não houver JSON | ID do projeto Firebase. |
| `FIREBASE_CLIENT_EMAIL` | Obrigatória se não houver JSON | E-mail da conta de serviço. |
| `FIREBASE_PRIVATE_KEY` | Obrigatória se não houver JSON | Chave privada da conta de serviço; aceita quebras de linha escapadas. |
| `ADMIN_EMAILS` | Obrigatória para configurar contas Donas | E-mails separados por vírgula; essas contas recebem todas as permissões. |
| `GEMINI_API_KEY` | Obrigatória para as rotas de IA | Chave usada pelo servidor para chamar o Gemini. |
| `GEMINI_MODEL` | Opcional | Modelo principal das rotas de extração administrativa; padrão `gemini-3.8-flash`. |
| `GEMINI_FALLBACK_MODEL` | Opcional | Modelo alternativo administrativo; padrão `gemini-3.5-flash-lite`; `none` desativa. |
| `USER_AI_GEMINI_MODEL` | Opcional | Modelo principal das rotas de IA do usuário; padrão `gemini-3.5-flash-lite`. |
| `USER_AI_GEMINI_FALLBACK_MODEL` | Opcional | Modelo alternativo da IA do usuário; padrão `gemini-3.8-flash`; `none` desativa. |
| `USER_AI_DAILY_LIMIT` | Opcional; sem efeito no código atual | Consta no exemplo, mas não é lida pela API. Os limites são configurados nos planos via `PUT /admin/planos/config`. |
| `GA4_PROPERTY_ID` | Opcional | ID numérico da propriedade GA4; sem ele, o dashboard mantém os dados do Firestore. |

## Documentação OpenAPI / Swagger e mapa de rotas

`GET /api-docs` abre a interface Swagger UI; `GET /api-docs.json` retorna a especificação OpenAPI definida em `docs/openapi.js`. As rotas protegidas exigem `Authorization: Bearer <ID token Firebase>`. Nas rotas administrativas, o e-mail deve estar em `ADMIN_EMAILS` ou em um documento ativo de `admins`; as permissões abaixo são chaves RBAC verificadas por `verificarAdmin.js`. Contas Donas têm todas as permissões e não podem ser desativadas ou excluídas pela API.

| Módulo | Método | Rota | Autenticação / permissão | Descrição curta |
|---|---|---|---|---|
| Públicas | GET | `/` | Nenhuma | Verifica disponibilidade. |
| Públicas | GET | `/editais` | Nenhuma | Lista resumos de editais ativos. |
| Públicas | GET | `/editais/:id` | Nenhuma | Consulta um edital; retorna 404 se ausente. |
| Públicas | GET | `/materias` | Nenhuma | Lista disciplinas do catálogo. |
| Documentação | GET | `/api-docs` | Nenhuma | Abre Swagger UI; `/api-docs/` também é aceito. |
| Documentação | GET | `/api-docs.json` | Nenhuma | Retorna OpenAPI em JSON. |
| Usuário / IA | POST | `/usuarios/editais/ia/cargos` | Token de usuário; cota do plano | Identifica os cargos do edital. |
| Usuário / IA | POST | `/usuarios/editais/ia/extrair-cargo` | Token de usuário; recurso e cota do plano | Extrai matérias do cargo escolhido. |
| Usuário / Suporte | GET | `/usuarios/suporte/chamados` | Token de usuário | Lista os próprios chamados. |
| Usuário / Suporte | POST | `/usuarios/suporte/chamados` | Token de usuário | Abre um chamado. |
| Usuário / Suporte | GET | `/usuarios/suporte/chamados/:id` | Token de usuário | Consulta o próprio chamado e suas mensagens. |
| Usuário / Suporte | POST | `/usuarios/suporte/chamados/:id/mensagens` | Token de usuário | Adiciona mensagem ao próprio chamado. |
| Admin / RBAC | GET | `/admin/me` | Token de administrador | Retorna perfil e permissões efetivas. |
| Admin / Equipe | GET | `/admin/admins` | Admin: `admins` | Lista administradores. |
| Admin / Equipe | POST | `/admin/admins` | Admin: `admins` | Cria administrador. |
| Admin / Equipe | PATCH | `/admin/admins/:email` | Admin: `admins` | Atualiza administrador. |
| Admin / Equipe | DELETE | `/admin/admins/:email` | Admin: `admins` | Exclui administrador. |
| Admin / Planos | GET | `/admin/planos/config` | Admin: `planos` | Consulta configuração de planos. |
| Admin / Planos | PUT | `/admin/planos/config` | Admin: `planos` | Atualiza recursos e limites dos planos. |
| Admin / Planos | GET | `/admin/planos/usuarios` | Admin: `planos` | Lista usuários e planos. |
| Admin / Planos | PATCH | `/admin/planos/usuarios/:uid` | Admin: `planos` | Atualiza o plano de um usuário. |
| Admin / Editais IA | POST | `/admin/extrair-edital` | Admin: `editais_ia` | Extrai dados de um cargo do edital. |
| Admin / Editais IA | POST | `/admin/extrair-cargos` | Admin: `editais_ia` | Detecta cargos de um edital. |
| Admin / Editais IA | POST | `/admin/extrair-editais-lote` | Admin: `editais_ia` | Extrai vários cargos em lote. |
| Admin / Notificações | GET | `/admin/notificacoes` | Admin: `notificacoes` | Consulta histórico de notificações. |
| Admin / Notificações | POST | `/admin/notificacoes/preview-destinatarios` | Admin: `notificacoes` | Calcula destinatários antes do envio. |
| Admin / Notificações | POST | `/admin/notificacoes/enviar` | Admin: `notificacoes` | Envia notificações e registra o resultado. |
| Admin / Suporte | GET | `/admin/suporte/chamados` | Admin: `suporte` | Lista chamados. |
| Admin / Suporte | GET | `/admin/suporte/chamados/:id` | Admin: `suporte` | Consulta um chamado. |
| Admin / Suporte | POST | `/admin/suporte/chamados/:id/responder` | Admin: `suporte` | Responde ao chamado. |
| Admin / Suporte | PATCH | `/admin/suporte/chamados/:id/status` | Admin: `suporte` | Atualiza o status do chamado. |
| Admin / Dashboard | GET | `/admin/dashboard/metricas` | Admin: `dashboard` | Agrega métricas do Firestore e GA4. |

O middleware CORS responde a `OPTIONS` em qualquer caminho com HTTP 200. Requisições de extração de PDF usam JSON com `pdfBase64`; não há upload multipart.

## Testes e qualidade

| Camada | Comando | O que verifica |
|---|---|---|
| **Testes unitários e de serviços** | `npm test` | Serviços, regras de negócio, RBAC, suporte e planos com dependências simuladas; inclui testes HTTP e da avaliação da carga. |
| **Funcional — caixa-preta** | `npm run test:funcional` | Requisições HTTP reais à instância local; contratos, partição de equivalência, valor-limite e segurança nos casos `CT-01` a `CT-26`. |
| **Estrutural — caixa-branca / cobertura** | `npm run test:estrutural` | Executa toda a suíte sob `c8` e mede linhas, branches e funções. Abra `reports/coverage/index.html` após executar. |
| **Carga — desempenho** | `npm run test:carga` | `autocannon` com 10, 50 e 100 conexões em Express local e Firebase em memória, sem consumo de cotas reais do Firestore ou Gemini. |

O teste de carga aprova cada cenário somente se os **quatro critérios** de `avaliarResultado` forem atendidos:

1. `p95 <= 500` ms.
2. `taxaFalhas <= 1`%, ou no máximo 1% de falhas.
3. `requisicoes >= 1`, pelo menos uma requisição executada.
4. `errosExecucao === 0`, nenhum erro de execução identificado.

Depois das suítes, execute `npm run test:relatorio` para regenerar `docs/RELATORIO_TESTES.md` a partir dos resultados gravados. O relatório registra os seguintes valores da última execução:

| Suíte / cenário | Resultado registrado |
|---|---|
| Funcional | 26/26 casos aprovados. |
| Estrutural | 95,87% de linhas, 83,71% de branches e 96,08% de funções. |

Resumo dos três cenários de carga, conforme `reports/carga-resultado.json`:

| Conexões | Requisições | RPS | Falhas | Falhas/s | p95 | Resultado |
|---:|---:|---:|---:|---:|---:|---|
| 10 | 81.050 | 8.106,6 | 0 (0%) | 0 | 1,63 ms | **APROVADO** |
| 50 | 79.150 | 7.916 | 0 (0%) | 0 | 7,21 ms | **APROVADO** |
| 100 | 31.175 | 3.117,6 | 0 (0%) | 0 | 43,36 ms | **APROVADO** |

- **ms:** milissegundos, unidade de latência.
- **RPS:** requisições concluídas por segundo, em média.
- **p95:** 95% das respostas têm latência igual ou inferior ao valor indicado.
- **p99:** 99% das respostas têm latência igual ou inferior ao valor indicado.

O detalhamento de `CT-01` a `CT-26`, a cobertura por arquivo e o glossário estendido estão no [relatório consolidado em Markdown](./docs/RELATORIO_TESTES.md) e no [Relatório Consolidado de Testes (PDF)](./docs/Relat%C3%B3rio%20Consolidado%20de%20Testes%20%E2%80%94%20API%20Bizzu%20Concursos%20%282%29.pdf). Dados: [resultado funcional](./reports/funcional-resultado.json) e [resultado de carga](./reports/carga-resultado.json). A cobertura HTML é gerada localmente e fica fora do Git.

## Deploy (Vercel)

`vercel.json` encaminha todas as requisições para `index.js` como função `@vercel/node`, com duração máxima configurada de 120 segundos. Configure a branch `main` como branch de produção no projeto Vercel ao conectar este repositório. Cadastre na Vercel as variáveis necessárias de Firebase, Gemini e administração; `.env` é usado apenas na execução local. Publique as alterações na `main` para acionar o deploy conforme a integração Git configurada no projeto Vercel.
