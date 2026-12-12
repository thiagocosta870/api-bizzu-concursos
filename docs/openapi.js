// Contratos HTTP observados em index.js e nos serviços chamados por cada rota.
// Os PDFs são enviados como JSON/base64; a API não recebe multipart/form-data.
const ref = nome => ({ $ref: `#/components/schemas/${nome}` });
const json = (descricao, schema, headers) => ({
  description: descricao,
  ...(schema ? { content: { 'application/json': { schema } } } : {}),
  ...(headers ? { headers } : {}),
});
const erro = descricao => json(descricao, ref('Erro'));
const errosAdmin = {
  401: erro('ID token Firebase ausente, inválido ou expirado.'),
  403: erro('E-mail autenticado não consta em ADMIN_EMAILS.'),
};
const errosExtracao = {
  ...errosAdmin,
  400: erro('JSON, conteúdo ou PDF inválido.'),
  413: erro('JSON ou conteúdo excede o limite aceito.'),
  422: json('Cargo ou conteúdo não localizado, bloqueio do Gemini ou resposta inválida do lote.', ref('ErroExtracao')),
  429: json('Cota do Gemini excedida.', ref('ErroCota'), {
    'Retry-After': { description: 'Segundos sugeridos até nova tentativa.', schema: { type: 'integer' } },
  }),
  500: erro('Configuração ausente ou falha interna.'),
  502: erro('Falha de comunicação ou resposta incompleta/inválida do Gemini.'),
  503: erro('Gemini sobrecarregado.'),
  504: erro('Tempo limite da chamada ao Gemini.'),
};
const bodyJson = schema => ({
  required: true,
  content: { 'application/json': { schema } },
});
const segurancaAdmin = [{ firebaseBearer: [] }];

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'API Bizzu Concursos',
    version: '1.0.0',
    description: 'Contratos da implementação atual. PDFs são enviados em JSON como base64, sem upload multipart. A API responde OPTIONS 200 para preflight CORS em todos os caminhos.',
  },
  servers: [{ url: '/', description: 'Mesma origem da documentação (local ou produção).' }],
  tags: [
    { name: 'Público' },
    { name: 'Admin/Editais' },
    { name: 'Admin/Notificações' },
    { name: 'Admin/Dashboard' },
    { name: 'Documentação' },
  ],
  components: {
    securitySchemes: {
      firebaseBearer: {
        type: 'http', scheme: 'bearer', bearerFormat: 'JWT',
        description: 'ID token do Firebase Authentication. Apenas rotas administrativas exigem e-mail em ADMIN_EMAILS.',
      },
    },
    schemas: {
      Erro: {
        type: 'object', required: ['erro'],
        properties: { erro: { type: 'string' } },
      },
      ErroExtracao: {
        allOf: [ref('Erro'), {
          type: 'object', properties: {
            codigo: { type: 'string', description: 'Presente em erros estruturados; na rota de lote, também em outros erros.' },
            cargosDisponiveis: { type: 'array', items: { type: 'string' }, description: 'Presente nos erros de cargo/conteúdo não localizado.' },
          },
        }],
      },
      ErroCota: {
        allOf: [ref('Erro'), {
          type: 'object', required: ['codigo', 'retryAfterSegundos'],
          properties: {
            codigo: { type: 'string', enum: ['GEMINI_COTA_EXCEDIDA'] },
            retryAfterSegundos: { type: 'integer', minimum: 0 },
          },
        }],
      },
      Materia: {
        type: 'object', required: ['nome', 'assuntos'],
        properties: { nome: { type: 'string' }, assuntos: { type: 'array', items: { type: 'string' } } },
      },
      EditalResumo: {
        type: 'object', required: ['id', 'orgao', 'cargo', 'nivel', 'dataProva'],
        properties: {
          id: { type: 'string', description: 'ID do documento Firestore.' },
          orgao: { type: 'string' }, cargo: { type: 'string' }, nivel: { type: 'string' },
          dataProva: { type: 'string', description: 'YYYY-MM-DD ou string vazia.' },
        },
      },
      EditalDetalhe: {
        allOf: [ref('EditalResumo'), {
          type: 'object', required: ['materias'],
          properties: { materias: { type: 'array', items: ref('Materia') } },
        }],
      },
      EntradaEdital: {
        type: 'object', required: ['cargoAlvo'],
        anyOf: [{ required: ['texto'] }, { required: ['pdfBase64'] }],
        description: 'Informe conteúdo não vazio em texto ou pdfBase64. Ambos podem ser enviados. Limite do JSON: 4,5 MB.',
        properties: {
          texto: { type: 'string', description: 'Texto do edital ou conteúdo programático.' },
          pdfBase64: { type: 'string', description: 'PDF codificado em base64; o prefixo data:...;base64, é aceito.' },
          fileName: { type: 'string' }, cargoAlvo: { type: 'string', minLength: 1 },
        },
      },
      EntradaCargos: {
        type: 'object',
        anyOf: [{ required: ['textoEdital'] }, { required: ['texto'] }, { required: ['pdfBase64'] }],
        description: 'Informe textoEdital (ou texto) ou pdfBase64. Texto/PDF até 3 MB; JSON até 4,5 MB.',
        properties: {
          textoEdital: { type: 'string' }, texto: { type: 'string', description: 'Alternativa a textoEdital.' },
          pdfBase64: { type: 'string', description: 'PDF em base64, opcionalmente com prefixo data:...;base64,.' },
          fileName: { type: 'string' },
        },
      },
      EntradaLote: {
        allOf: [ref('EntradaCargos'), {
          type: 'object', required: ['cargos'],
          properties: {
            cargos: { type: 'array', minItems: 1, maxItems: 5, uniqueItems: true, items: { type: 'string', minLength: 1 } },
          },
        }],
      },
      MetaExtracao: {
        type: 'object', required: ['modelo', 'totalMaterias', 'totalAssuntos', 'origemExtracao'],
        properties: {
          modelo: { type: 'string' }, totalMaterias: { type: 'integer' }, totalAssuntos: { type: 'integer' },
          origemExtracao: { type: 'string', enum: ['texto', 'pdf-texto', 'pdf-binario'] },
        },
      },
      EditalExtraido: {
        type: 'object', required: ['orgao', 'cargo', 'nivel', 'dataProva', 'materias', 'avisosCompletude', 'meta'],
        properties: {
          orgao: { type: 'string' }, cargo: { type: 'string' }, nivel: { type: 'string' },
          dataProva: { type: 'string', description: 'YYYY-MM-DD ou string vazia.' },
          materias: { type: 'array', items: ref('Materia') },
          avisosCompletude: { type: 'array', items: { type: 'string' } },
          meta: ref('MetaExtracao'),
        },
      },
      CargosExtraidos: {
        type: 'object', required: ['orgao', 'cargos', 'meta'],
        properties: {
          orgao: { type: 'string' },
          cargos: { type: 'array', items: {
            type: 'object', required: ['nome', 'nivel'],
            properties: { nome: { type: 'string' }, nivel: { type: 'string', description: 'Vazio quando não identificado.' } },
          } },
          meta: { type: 'object', required: ['modelo', 'totalCargos', 'origemExtracao', 'cargosIgnoradosSemConteudo'],
            properties: {
              modelo: { type: 'string' }, totalCargos: { type: 'integer' }, origemExtracao: { type: 'string' },
              cargosIgnoradosSemConteudo: { type: 'array', items: { type: 'string' } },
            } },
        },
      },
      EditalLote: {
        allOf: [ref('EditalExtraido'), {
          type: 'object', required: ['cargoSolicitado'],
          properties: { cargoSolicitado: { type: 'string' }, aviso: { type: 'string', description: 'Presente se não houver cargo ou matérias.' } },
        }],
      },
      AlvoNotificacao: {
        type: 'object', required: ['tipoAlvo'],
        description: 'concursoId é obrigatório para tipoAlvo=concurso; usuarioId para tipoAlvo=usuario.',
        properties: {
          tipoAlvo: { type: 'string', enum: ['todos', 'concurso', 'usuario'] },
          concursoId: { oneOf: [{ type: 'string' }, { type: 'integer' }] },
          usuarioId: { oneOf: [{ type: 'string' }, { type: 'integer' }] },
        },
      },
      EnvioNotificacao: {
        allOf: [ref('AlvoNotificacao'), {
          type: 'object', required: ['titulo', 'mensagem'],
          properties: {
            titulo: { type: 'string', minLength: 1, maxLength: 100 },
            mensagem: { type: 'string', minLength: 1, maxLength: 300 },
            rotaApp: { type: 'string' },
            dadosExtras: { type: 'object', additionalProperties: true, description: 'Valores são convertidos para strings nos dados do FCM.' },
          },
        }],
      },
      PreviewNotificacao: {
        type: 'object', required: ['totalDestinatarios', 'totalTokens'],
        properties: {
          totalDestinatarios: { type: 'integer' }, totalTokens: { type: 'integer' },
          concursoNome: { type: 'string' }, usuarioNome: { type: 'string' }, usuarioEmail: { type: 'string' },
        },
      },
      ResumoPush: {
        type: 'object', required: ['totalDisparos', 'sucessos', 'falhas'],
        properties: { totalDisparos: { type: 'integer' }, sucessos: { type: 'integer' }, falhas: { type: 'integer' } },
      },
      RegistroNotificacao: {
        type: 'object', additionalProperties: true,
        required: ['id', 'titulo', 'mensagem', 'tipoAlvo', 'totalDestinatarios', 'totalTokens', 'sucessos', 'falhas', 'enviadoPor', 'criadoEm', 'status'],
        properties: {
          id: { type: 'string' }, titulo: { type: 'string' }, mensagem: { type: 'string' },
          tipoAlvo: { type: 'string', enum: ['todos', 'concurso', 'usuario'] },
          concursoId: { type: 'string' }, concursoNome: { type: 'string' },
          usuarioId: { type: 'string' }, usuarioNome: { type: 'string' }, usuarioEmail: { type: 'string' },
          totalDestinatarios: { type: 'integer' }, totalTokens: { type: 'integer' },
          sucessos: { type: 'integer' }, falhas: { type: 'integer' }, enviadoPor: { type: 'string' },
          criadoEm: { type: 'string', format: 'date-time', nullable: true },
          status: { type: 'string', enum: ['enviando', 'concluido', 'interrompido'] },
        },
      },
      PeriodoMetricas: {
        type: 'object', required: ['dias', 'inicio', 'fim', 'fusoHorario'],
        properties: {
          dias: { type: 'integer', enum: [7, 28, 90] }, inicio: { type: 'string', format: 'date' },
          fim: { type: 'string', format: 'date' }, fusoHorario: { type: 'string' },
        },
      },
      AnalyticsMetricas: {
        type: 'object', required: ['disponivel', 'configurado'],
        description: 'Quando indisponível, traz motivo; os relatórios só aparecem quando disponível.',
        properties: {
          disponivel: { type: 'boolean' }, configurado: { type: 'boolean' }, motivo: { type: 'string' },
          usuariosPorDia: { type: 'array', items: { type: 'object',
            properties: {
              data: { type: 'string', format: 'date' }, active1DayUsers: { type: 'number' },
              active7DayUsers: { type: 'number' }, active28DayUsers: { type: 'number' }, newUsers: { type: 'number' },
            } } },
          versoesApp: { type: 'array', items: { type: 'object',
            properties: { versao: { type: 'string' }, usuariosAtivos: { type: 'number' } } } },
          tempoReal: { type: 'object', properties: {
            usuariosAtivosUltimos30Minutos: { type: 'number' },
            porMinuto: { type: 'array', items: { type: 'object',
              properties: { minutesAgo: { type: 'integer' }, usuariosAtivos: { type: 'number' } } } },
            paises: { type: 'array', items: { type: 'object',
              properties: { pais: { type: 'string' }, usuariosAtivos: { type: 'number' } } } },
          } },
        },
      },
      FirestoreMetricas: {
        type: 'object', required: ['resumoUsuarios', 'cadastrosPorDia', 'estudosPorDia', 'topMateriasEstudadas', 'topConcursosEstudados', 'resumoPush'],
        properties: {
          resumoUsuarios: { type: 'object', properties: {
            total: { type: 'integer' }, comPushAtivo: { type: 'integer' }, novosNoPeriodo: { type: 'integer' },
          } },
          cadastrosPorDia: { type: 'array', items: { type: 'object',
            properties: { data: { type: 'string', format: 'date' }, total: { type: 'integer' } } } },
          estudosPorDia: { type: 'array', items: { type: 'object',
            properties: { data: { type: 'string', format: 'date' }, minutos: { type: 'number' }, sessoes: { type: 'integer' } } } },
          topMateriasEstudadas: { type: 'array', items: { type: 'object',
            properties: { materia: { type: 'string' }, minutos: { type: 'number' } } } },
          topConcursosEstudados: { type: 'array', items: { type: 'object',
            properties: { nome: { type: 'string' }, cargo: { type: 'string' }, alunosAtivos: { type: 'integer' } } } },
          resumoPush: ref('ResumoPush'),
        },
      },
      Metricas: {
        type: 'object', required: ['periodo', 'analytics', 'firestore'],
        properties: { periodo: ref('PeriodoMetricas'), analytics: ref('AnalyticsMetricas'), firestore: ref('FirestoreMetricas') },
      },
    },
  },
  paths: {
    '/': { get: { tags: ['Público'], summary: 'Disponibilidade da API',
      responses: { 200: { description: 'Mensagem de disponibilidade.', content: { 'text/html': { schema: { type: 'string' } } } } },
    } },
    '/materias': { get: { tags: ['Público'], summary: 'Lista nomes de disciplinas ativas',
      responses: { 200: json('Nomes únicos ordenados em pt-BR.', { type: 'array', items: { type: 'string' } }), 500: erro('Falha ao carregar os editais.') },
    } },
    '/editais': { get: { tags: ['Público'], summary: 'Lista resumos de editais ativos',
      responses: { 200: json('Documentos com ativo diferente de false.', { type: 'array', items: ref('EditalResumo') }), 500: erro('Falha ao carregar os editais.') },
    } },
    '/editais/{id}': { get: { tags: ['Público'], summary: 'Busca edital por ID do documento ou campo id legado',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: json('Resumo e matérias do edital.', ref('EditalDetalhe')), 404: erro('Edital não encontrado.'), 500: erro('Falha ao carregar os editais.') },
    } },
    '/usuarios/editais/ia/cargos': { post: {
      tags: ['Usuário/IA'], summary: 'Etapa 1: identifica órgão, data da prova e cargos', security: segurancaAdmin,
      description: 'Qualquer usuário autenticado. Não grava no catálogo. As duas etapas compartilham USER_AI_DAILY_LIMIT chamadas por UID/dia UTC (padrão 5), inclusive tentativas com falha. Admins têm bypass.',
      requestBody: { required: true, content: { 'application/json': { schema: ref('EntradaCargos'),
        examples: { texto: { value: { texto: 'Edital do órgão: conteúdo integral...', fileName: 'edital.pdf' } },
          pdf: { value: { pdfBase64: 'JVBERi0xLjQK...', fileName: 'edital.pdf' } } } } } },
      responses: { ...Object.fromEntries(Object.entries(errosExtracao).filter(([code]) => code !== '403')),
        429: erro('Cota diária por UID (codigo USER_AI_DAILY_LIMIT, limite e retryAfterSegundos) ou cota Gemini excedida; Retry-After informa espera.'),
        200: json('Cargos e metadados. dataProva é YYYY-MM-DD ou vazio quando ausente/ambígua.', {
          allOf: [ref('CargosExtraidos'), { type: 'object', required: ['dataProva'], properties: { dataProva: { type: 'string' } } }],
          example: { orgao: 'Prefeitura', dataProva: '2027-03-21', cargos: [{ nome: 'Analista', nivel: 'Superior' }],
            meta: { modelo: 'gemini-3.8-flash', totalCargos: 1, origemExtracao: 'texto', cargosIgnoradosSemConteudo: [] } },
        }) },
    } },
    '/usuarios/editais/ia/extrair-cargo': { post: {
      tags: ['Usuário/IA'], summary: 'Etapa 2: extrai exatamente um cargo sem persistir o edital', security: segurancaAdmin,
      description: 'Mesma cota compartilhada da etapa 1. Envie novamente o documento e uma única string cargoAlvo. Não grava em editais nem nas coleções do usuário.',
      requestBody: { required: true, content: { 'application/json': { schema: ref('EntradaEdital'),
        example: { texto: 'Conteúdo integral do edital...', cargoAlvo: 'Analista', fileName: 'edital.pdf' } } } },
      responses: { ...Object.fromEntries(Object.entries(errosExtracao).filter(([code]) => code !== '403')),
        429: erro('Cota diária por UID ou cota Gemini excedida; Retry-After informa espera.'),
        200: json('Estrutura normalizada de um cargo.', ref('EditalExtraido')) },
    } },
    '/admin/extrair-edital': { post: { tags: ['Admin/Editais'], summary: 'Extrai dados de um cargo do edital', security: segurancaAdmin,
      requestBody: bodyJson(ref('EntradaEdital')),
      responses: { 200: json('Dados normalizados do cargo.', ref('EditalExtraido')), ...errosExtracao },
    } },
    '/admin/extrair-cargos': { post: { tags: ['Admin/Editais'], summary: 'Detecta cargos com conteúdo programático no edital', security: segurancaAdmin,
      requestBody: bodyJson(ref('EntradaCargos')),
      responses: { 200: json('Cargos detectados e metadados.', ref('CargosExtraidos')), ...errosExtracao },
    } },
    '/admin/extrair-editais-lote': { post: { tags: ['Admin/Editais'], summary: 'Extrai dados de 1 a 5 cargos em uma chamada', security: segurancaAdmin,
      requestBody: bodyJson(ref('EntradaLote')),
      responses: { 200: json('Um resultado por cargo solicitado.', { type: 'object', required: ['editais'], properties: {
        editais: { type: 'array', items: ref('EditalLote') },
      } }), ...errosExtracao },
    } },
    '/admin/notificacoes': { get: { tags: ['Admin/Notificações'], summary: 'Lista últimos 50 disparos e resumo total', security: segurancaAdmin,
      responses: { 200: json('Histórico de disparos.', { type: 'object', required: ['notificacoes', 'resumo'], properties: {
        notificacoes: { type: 'array', items: ref('RegistroNotificacao') }, resumo: ref('ResumoPush'),
      } }), ...errosAdmin, 500: erro('Falha ao processar as notificações.') },
    } },
    '/admin/notificacoes/preview-destinatarios': { post: { tags: ['Admin/Notificações'], summary: 'Conta destinatários e tokens de um público', security: segurancaAdmin,
      requestBody: bodyJson(ref('AlvoNotificacao')),
      responses: { 200: json('Contagem sem expor tokens.', ref('PreviewNotificacao')),
        ...errosAdmin, 400: erro('Público ou ID inválido.'), 404: erro('Usuário ou concurso não encontrado.'),
        413: erro('JSON excede 4,5 MB.'), 500: erro('Falha ao processar as notificações.') },
    } },
    '/admin/notificacoes/enviar': { post: { tags: ['Admin/Notificações'], summary: 'Envia push por FCM e registra o disparo', security: segurancaAdmin,
      requestBody: bodyJson(ref('EnvioNotificacao')),
      responses: { 200: json('Registro e contagens do envio.', { type: 'object', required: ['notificacao', 'resumo'], properties: {
        notificacao: ref('RegistroNotificacao'),
        resumo: { type: 'object', required: ['totalDestinatarios', 'totalTokens', 'sucessos', 'falhas'], properties: {
          totalDestinatarios: { type: 'integer' }, totalTokens: { type: 'integer' },
          sucessos: { type: 'integer' }, falhas: { type: 'integer' },
        } },
      } }), ...errosAdmin, 400: erro('Público, conteúdo, dados extras ou tokens inválidos.'),
      404: erro('Usuário ou concurso não encontrado.'), 413: erro('JSON excede 4,5 MB.'),
      500: erro('Falha no envio ou na persistência; um envio parcial pode exigir conferência no histórico.') },
    } },
    '/admin/dashboard/metricas': { get: { tags: ['Admin/Dashboard'], summary: 'Métricas do Firestore e GA4', security: segurancaAdmin,
      parameters: [{ name: 'dias', in: 'query', required: false, schema: { type: 'integer', enum: [7, 28, 90], default: 28 } }],
      responses: { 200: json('Retorna dados do Firestore mesmo quando Analytics está indisponível.', ref('Metricas')),
        ...errosAdmin, 400: erro('dias deve ser 7, 28 ou 90.'), 500: erro('Falha ao carregar as métricas do dashboard.') },
    } },
    '/api-docs': { get: { tags: ['Documentação'], summary: 'Interface Swagger UI',
      responses: { 200: { description: 'Página HTML da documentação.', content: { 'text/html': { schema: { type: 'string' } } } } },
    } },
    '/api-docs.json': { get: { tags: ['Documentação'], summary: 'Especificação OpenAPI 3.0',
      responses: { 200: json('Documento OpenAPI desta API.', { type: 'object' }) },
    } },
  },
};
