# API Bizzu Concursos

API Express em CommonJS para Node 24, com leitura da coleção `editais` do Cloud Firestore e extração de editais pelo Google Gemini.

## Configuração

Execute `npm install`, copie `.env.example` para `.env` e preencha as variáveis. Para iniciar localmente, execute `node index.js`. A porta padrão é 3000, configurável por `PORT`.

Na Vercel, cadastre as mesmas variáveis nas configurações do projeto e faça um novo deploy.

Execute `npm test` para verificar o extrator de PDF real e os fluxos HTTP com Firebase/Gemini simulados no Node 24.

| Variável | Uso |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON completo da conta de serviço Firebase. Tem prioridade sobre as variáveis separadas. |
| `FIREBASE_PROJECT_ID` | ID do projeto, para configuração por variáveis separadas. |
| `FIREBASE_CLIENT_EMAIL` | E-mail da conta de serviço, para configuração por variáveis separadas. |
| `FIREBASE_PRIVATE_KEY` | Chave privada, para configuração por variáveis separadas. Aceita quebras de linha escapadas como `\n`. |
| `ADMIN_EMAILS` | E-mails das contas Donas, separados por vírgula. Sempre têm todas as permissões e não podem ser alterados pela API. A comparação ignora maiúsculas e espaços. |
| `GEMINI_API_KEY` | Chave da API do Gemini, usada somente no servidor. |
| `GEMINI_MODEL` | Modelo do Gemini. O padrão é `gemini-2.5-flash`. |

## Rotas

| Método | Caminho | Resposta |
| --- | --- | --- |
| GET | `/` | Mensagem de disponibilidade. |
| GET | `/editais` | Array de `{ id, orgao, cargo, nivel, dataProva }` (todos string; `id` = ID do documento). Ignora apenas `ativo === false`. Legados com `id` numérico primeiro, em ordem crescente. |
| GET | `/editais/:id` | Busca por ID do documento ou pelo campo `id` legado (numérico). Retorna o resumo + `materias: [{ nome, assuntos: string[] }]`, com `dataProva` em `YYYY-MM-DD` ou `""`. 404 `{ "erro": "Edital não encontrado" }`. |
| GET | `/materias` | `string[]` com os `nome` da coleção `disciplinas`, sem duplicatas e em ordem alfabética (pt-BR). |
| POST | `/admin/extrair-edital` | Dados extraídos e normalizados, com metadados. |
| OPTIONS | Todos os caminhos | Preflight CORS com status 200. |

O CORS permite origem `*`, métodos GET, POST, PUT, DELETE e OPTIONS, e headers `Content-Type` e `Authorization`. Isso atende ao painel em `https://painel-adm-bizzu-concursos.vercel.app` e ao desenvolvimento em `http://localhost:5173`.

## Extração de edital

O painel deve obter um ID token do Firebase Authentication do mesmo projeto e enviar os headers `Authorization: Bearer <idToken>` e `Content-Type: application/json`. O usuário precisa ter o e-mail em `ADMIN_EMAILS` ou um documento ativo em `admins/{emailNormalizado}` com a permissão `editais_ia`.

O corpo JSON aceita os campos abaixo.

| Campo | Tipo | Uso |
| --- | --- | --- |
| `texto` | string opcional | Texto do edital ou conteúdo programático. |
| `pdfBase64` | string opcional | PDF em base64, sem o prefixo `data:application/pdf;base64,`. |
| `fileName` | string opcional | Nome do arquivo para contexto. |
| `cargoAlvo` | string obrigatória | Cargo específico cujas matérias e assuntos serão extraídos. |

Pelo menos `texto` ou `pdfBase64` deve estar preenchido. Ambos podem ser enviados juntos. `cargoAlvo` é obrigatório e recebe `trim()` antes da extração. Sua ausência ou um valor vazio retorna HTTP 400 com `{"erro":"Informe o cargo específico do edital antes de processar."}`.

O prompt orienta a selecionar os Conhecimentos Gerais do nível/grupo do cargo solicitado e seus Conhecimentos Específicos. O Gemini retorna os cargos disponíveis para conferência pelo serviço. O prompt e a normalização em Node removem códigos numéricos e prefixos de tabela, ajustam as iniciais e os espaços, e usam `Cargo/Especialidade` quando houver especialidade, ou somente `Cargo` quando não houver. A lista é deduplicada e ordenada alfabeticamente.

Diferenças de maiúsculas/minúsculas, acentos, plural simples e hífen no lugar de barra são aceitas quando identificam um único cargo. Entradas genéricas que correspondem a várias especialidades são rejeitadas. O campo `cargo` da resposta de sucesso contém o nome padronizado do cargo selecionado.

Se o cargo não for encontrado ou for ambíguo, a API retorna HTTP 422 com a estrutura abaixo. Quando nenhum cargo puder ser identificado no documento, `cargosDisponiveis` será `[]`.

~~~json
{
  "erro": "O cargo informado não foi encontrado de forma exata neste edital.",
  "codigo": "CARGO_NAO_ENCONTRADO",
  "cargosDisponiveis": [
    "Analista Legislativo/Produtor Multimídia",
    "Técnico Legislativo/Administrativa"
  ]
}
~~~

Subitens mantêm o tópico pai como prefixo, por exemplo `Fotografia - Composição`. As instruções orientam a preservar essa hierarquia ao remover a numeração e a usar ` - ` como separador.

~~~json
{
  "texto": "Órgão Municipal. Cargo Analista. Ensino Superior. Prova em 20/12/2027. Língua Portuguesa: interpretação de textos.",
  "cargoAlvo": "Analista"
}
~~~

A resposta 200 segue o exemplo.

~~~json
{
  "orgao": "Órgão Municipal",
  "cargo": "Analista",
  "nivel": "Superior",
  "dataProva": "2027-12-20",
  "materias": [
    {
      "nome": "Língua Portuguesa",
      "assuntos": ["Interpretação de textos"]
    }
  ],
  "meta": {
    "modelo": "gemini-2.5-flash",
    "totalMaterias": 1,
    "totalAssuntos": 1,
    "origemExtracao": "texto"
  }
}
~~~

O serviço consulta as matérias existentes no Firestore para orientar o Gemini a reutilizar os nomes do catálogo. Normaliza strings, datas e níveis, reúne matérias repetidas e remove assuntos duplicados. Datas ausentes ou inválidas resultam em `""`, e matérias podem ter `assuntos: []`.

O painel pode enviar o PDF inteiro. O servidor extrai o texto de todas as páginas com `unpdf`, carregado por `import()` dinâmico no projeto CommonJS. A extração de texto usa o build serverless do PDF.js incluído na biblioteca.

Após limpar espaços, quebras excessivas e cabeçalhos/rodapés repetidos nas bordas, o serviço usa o texto quando houver pelo menos 500 caracteres alfanuméricos. Em caso de erro ou texto insuficiente, envia automaticamente o PDF binário ao Gemini. O campo `meta.origemExtracao` e os logs identificam `pdf-texto`, `pdf-binario` ou `texto`.

Acima de 45.000 caracteres, o recorte exige títulos identificáveis de cronograma e conteúdo programático/objetos de avaliação. Preserva as primeiras cinco páginas e todo o texto desde o primeiro bloco crítico até o fim, incluindo anexos. A identificação anterior de cargos, vagas, escolaridade ou provas antecipa o início desse trecho para preservar suas continuações. Quando os títulos forem incertos, envia o texto limpo completo.

O prompt organiza todos os tópicos como checklist, preservando as matérias, assuntos, leis, artigos e subitens do cargo. Em `RECITATION`, faz uma única nova tentativa com temperatura `0.35` e instruções para normalizar a redação mantendo o conteúdo integral. Se o bloqueio persistir, retorna HTTP 502 com `"O filtro anti-cópia (RECITATION) do Gemini bloqueou a resposta literal deste edital. Tente novamente ou teste com o modelo principal."`.

O painel pode revisar os dados extraídos e atribuir um `id` inteiro ao salvar os seis campos do edital na coleção `editais`. `meta` serve à conferência da extração. A rota realiza a leitura do catálogo e retorna os dados para revisão.

O parser aceita JSON de até `4.5mb`. O base64 aumenta o tamanho do PDF em aproximadamente um terço, e o limite da infraestrutura da Vercel também se aplica ao corpo completo. A chamada ao Gemini tem timeout de 55 segundos, sujeita ao tempo máximo configurado na função Vercel.

Os erros retornam JSON no formato `{"erro":"mensagem em português"}`.

| HTTP | Situação |
| --- | --- |
| 400 | Entrada vazia, tipos incorretos, JSON/base64/PDF inválido ou conteúdo recusado pelo Gemini. |
| 401 | Token ausente, inválido ou expirado. |
| 403 | Administrador ausente, inativo ou sem permissão para o módulo. |
| 413 | Corpo JSON ou conteúdo para o Gemini muito grande. |
| 422 | Cargo não encontrado ou ambíguo, com `codigo` e `cargosDisponiveis` estruturados, ou documento bloqueado pelo Gemini. |
| 429 | Cota do Gemini excedida. |
| 500 | Configuração ausente/inválida ou falha interna. |
| 502 | Falha de comunicação, indisponibilidade ou resposta inválida/incompleta do Gemini. |
| 504 | Timeout da chamada ao Gemini. |

Os logs de erro incluem nome, código, mensagem e stack, com ocultação das credenciais configuradas.

A implementação usa a API REST `generateContent`, saída estruturada e PDF inline conforme a documentação oficial. [Referência generateContent](https://ai.google.dev/api/generate-content), [saída estruturada](https://ai.google.dev/gemini-api/docs/structured-output), [PDFs](https://ai.google.dev/gemini-api/docs/document-processing).

## Administradores e permissões

`GET /admin/me` retorna o perfil e as permissões da conta autenticada. `GET /admin/admins`, `POST /admin/admins`, `PATCH /admin/admins/:email` e `DELETE /admin/admins/:email` exigem a permissão `admins`. Os documentos ficam em `admins/{emailNormalizado}`. Os perfis `super_admin`, `conteudo` e `suporte` têm conjuntos fixos de permissões; `personalizado` permite escolher cada uma das chaves `dashboard`, `concursos`, `editais_ia`, `disciplinas`, `usuarios`, `notificacoes`, `suporte`, `planos` e `admins`.

Na criação, envie `nome`, `email`, `perfil` e o objeto completo `permissoes`. Sem `criarAcessoSenha`, o acesso funciona com uma conta Firebase Auth já existente ou após login Google. Com `criarAcessoSenha: true`, envie `senhaInicial` de pelo menos seis caracteres; uma conta Auth existente recebe a senha sem perder o acesso Google. `PATCH` aceita `nome`, `perfil`, `permissoes`, `ativo` e `novaSenha`. `DELETE` revoga apenas o acesso administrativo; a conta Firebase Auth permanece. Contas Donas de `ADMIN_EMAILS` e a própria permissão `admins` do administrador logado são protegidas.

As rotas administrativas de extração exigem `editais_ia`, as de notificações exigem `notificacoes`, as de suporte exigem `suporte` e as métricas exigem `dashboard`. Administradores ativos também não consomem a cota diária de IA do usuário.

## Suporte

As rotas de abertura, réplica e resposta aceitam `mensagem` ou `texto`. Sem anexos, o texto deve ter entre 2 e 10.000 caracteres; com ao menos um anexo válido, pode estar vazio. A resposta do administrador pode incluir anexos do caminho de suporte do usuário do chamado.

## Planos e assinaturas

`configuracoes/planos` guarda recursos, limites e preços dos planos Grátis e Bizzu Pro. Na ausência do documento, a API usa os valores padrão definidos em `planosService.js` (Pro: R$ 29,99/mês). A leitura usa cache local de até 10 segundos, invalidado ao salvar a configuração. Administradores com permissão `planos` usam `GET` e `PUT /admin/planos/config` para consultar e alterar a configuração, `GET /admin/planos/usuarios` para ver assinaturas e receita mensal estimada e `PATCH /admin/planos/usuarios/:uid` para atualizar uma assinatura.

O plano Pro só é efetivo quando `planoStatus` é `ativo` e a data `planoExpiraEm` ainda não passou. A listagem de cargos por IA usa `iaListarCargosDia` do plano efetivo. A extração de um cargo exige `cadastrarComIa` e usa `iaExtrairCargoDia`. O valor `-1` representa cota ilimitada; `0` bloqueia o recurso. Chamados de Suporte registram `planoUsuario` e `prioritario` no momento da abertura.

## Notificações push de administrador

As três rotas abaixo usam o mesmo token Bearer Firebase e exigem a permissão `notificacoes`.

| Método | Caminho | Resposta 200 |
| --- | --- | --- |
| GET | `/admin/notificacoes` | `{ notificacoes: [...], resumo: { totalDisparos, sucessos, falhas } }`. Os últimos 50 registros aparecem por `criadoEm` decrescente. O resumo considera todo o histórico. |
| POST | `/admin/notificacoes/preview-destinatarios` | `{ totalDestinatarios, totalTokens, concursoNome?, usuarioNome?, usuarioEmail? }`. |
| POST | `/admin/notificacoes/enviar` | `{ notificacao: {...}, resumo: { totalDestinatarios, totalTokens, sucessos, falhas } }`. |

A prévia recebe `{ tipoAlvo, concursoId?, usuarioId? }`. `tipoAlvo` aceita `todos`, `concurso` ou `usuario`. `concursoId` é obrigatório para concurso, e `usuarioId` é obrigatório para usuário. IDs numéricos de concursos são convertidos para strings ao acessar os documentos.

O envio recebe os mesmos campos de público, além de `titulo` obrigatório com até 100 caracteres, `mensagem` obrigatória com até 300 caracteres, `rotaApp` opcional e `dadosExtras` como objeto JSON opcional.

~~~json
{
  "titulo": "Novo conteúdo disponível",
  "mensagem": "Confira as atualizações do seu concurso.",
  "tipoAlvo": "concurso",
  "concursoId": "14",
  "rotaApp": "/editais/14",
  "dadosExtras": { "origem": "painel-admin" }
}
~~~

O público usa a coleção raiz `usuarios`. Para concursos, o serviço carrega o edital oficial em `editais/{concursoId}` e consulta `collectionGroup("concursos").get()`. Aceita correspondência por ID do documento, `id` ou `editalId`, ou pelo nome do concurso do usuário comparado a `orgao`/`nome` e pelo cargo do edital quando preenchido. A comparação de nomes e cargos ignora caixa, acentos e espaços extras.

`totalDestinatarios` conta os usuários encontrados, incluindo os que estão sem token. `totalTokens` conta os tokens únicos extraídos de `fcmToken` e do array opcional `fcmTokens`. A prévia pode retornar zero tokens. O envio nesse caso retorna HTTP 400 com `{"erro":"Nenhum dispositivo com token FCM ativo foi encontrado para esse público."}`. Usuário ou edital oficial ausente retorna 404.

O serviço usa `sendEachForMulticast` em lotes de até 500 tokens. `data` contém `tipoAlvo`, `concursoId`, `rotaApp` e `notificacaoId`, com todos os valores em string. Os dados extras também são convertidos para strings, com objetos/arrays serializados em JSON. Os quatro campos de controle prevalecem sobre dados extras de mesmo nome. Chaves reservadas do FCM são rejeitadas com 400.

O histórico em `notificacoes_admin` guarda os dados do disparo, os contadores e o e-mail autenticado em `enviadoPor`. O registro é criado antes do primeiro lote e atualizado após cada lote. `status` assume `enviando`, `concluido` ou `interrompido`. `criadoEm` usa timestamp do servidor no Firestore e é retornado como data ISO na API. `sucessos` contabiliza aceitação pelo FCM. Falhas são agregadas por código nos logs.

Se uma falha de persistência interromper um envio parcial, a API retorna 500 com o ID do registro para conferência no histórico antes de reenviar. Os testes de notificações rodam com `npm test` usando Firestore e FCM simulados.

## Métricas do dashboard

`GET /admin/dashboard/metricas?dias=28` usa `verificarAdmin` e aceita `dias=7`, `28` ou `90`, com padrão `28`. Valores inválidos retornam HTTP 400.

Configure `GA4_PROPERTY_ID` com o ID numérico da propriedade GA4 vinculada ao Firebase. A autenticação OAuth2 reutiliza `client_email` e `private_key` do mesmo parser de conta de serviço do Firebase, incluindo a configuração por JSON completo ou por variáveis separadas. O cliente JWT de `google-auth-library` usa o escopo `https://www.googleapis.com/auth/analytics.readonly`.

Ative a Google Analytics Data API no projeto e conceda ao e-mail da conta de serviço acesso de leitor à propriedade GA4. As instruções oficiais descrevem a ativação da API e a concessão de acesso à propriedade. [Configuração da Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart-client-libraries).

A resposta tem os blocos abaixo.

| Campo | Conteúdo |
| --- | --- |
| `periodo` | `dias`, `inicio`, `fim` e `fusoHorario`. Inclui o dia atual. As agregações do Firestore usam `America/Fortaleza`. |
| `analytics` | `disponivel`, `configurado` e os relatórios. Na indisponibilidade, inclui `motivo`. |
| `firestore` | Resumos e séries agregadas do Firestore. |

Quando disponível, `analytics.usuariosPorDia` contém `data`, `active1DayUsers`, `active7DayUsers`, `active28DayUsers` e `newUsers`. `analytics.versoesApp` contém até seis itens com `versao` e `usuariosAtivos`.

`analytics.tempoReal` contém `usuariosAtivosUltimos30Minutos`, `porMinuto` com os 30 itens `{ minutesAgo, usuariosAtivos }` de 0 a 29, e até cinco `paises` com `{ pais, usuariosAtivos }`. O total de usuários vem da agregação TOTAL do GA4. As consultas diárias e de versões usam o intervalo informado, e as consultas de tempo real usam os últimos 30 minutos.

| Campo de `firestore` | Conteúdo |
| --- | --- |
| `resumoUsuarios` | `total`, `comPushAtivo` com `fcmToken` string preenchida e `novosNoPeriodo`. |
| `cadastrosPorDia` | Itens `{ data, total }` baseados em `criadoEm`. |
| `estudosPorDia` | Itens `{ data, minutos, sessoes }` baseados em `historico_estudos`. |
| `topMateriasEstudadas` | Até seis itens `{ materia, minutos }` somados no período. |
| `topConcursosEstudados` | Até seis itens `{ nome, cargo, alunosAtivos }`. Conta alunos existentes com vínculos atuais em `usuarios/{uid}/concursos`, agrupados por nome e cargo normalizados. Cada aluno conta uma vez por grupo. |
| `resumoPush` | `totalDisparos`, `sucessos` e `falhas` de todo o histórico, usando as mesmas agregações do serviço de notificações. |

As séries diárias preenchem com zero os dias sem registros. As sessões usam `data` e, quando ausente ou inválida, `timestampLocal`. São aceitos Timestamp do Firestore, Date, epoch em segundos/milissegundos e datas em ISO ou `DD/MM/YYYY`. Datas locais mantêm seu dia, e instantes com fuso são convertidos para `America/Fortaleza`. Sessões com duração inválida ou negativa são desconsideradas.

O cache em memória dura dois minutos para relatórios e agregações do Firestore, e 30 segundos para tempo real. Consultas simultâneas compartilham a mesma carga. As chaves distinguem período, propriedade GA4 e dia atual. O cache é local a cada instância serverless.

Se a propriedade estiver ausente, sem permissão, com cota excedida ou indisponível, a rota retorna HTTP 200 com os dados do Firestore e `analytics: { disponivel: false, motivo, configurado }`. Os logs registram status e códigos de diagnóstico. Uma falha de leitura do Firestore retorna HTTP 500 com `{"erro":"Falha ao carregar as métricas do dashboard."}`.

`npm test` inclui agregações simuladas, relatórios GA4, fallback, autenticação admin e expiração dos dois caches.
