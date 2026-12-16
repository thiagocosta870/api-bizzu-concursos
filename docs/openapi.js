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
  403: erro('Administrador inativo, ausente ou sem permissão para o módulo.'),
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
    { name: 'Usuário/IA' },
    { name: 'Usuário/Suporte' },
    { name: 'Admin/Editais' },
    { name: 'Admin/Notificações' },
    { name: 'Admin/Dashboard' },
    { name: 'Admin/Suporte' },
    { name: 'Admin/Administradores' },
    { name: 'Admin/Planos' },
    { name: 'Documentação' },
  ],
  components: {
    securitySchemes: {
      firebaseBearer: {
        type: 'http', scheme: 'bearer', bearerFormat: 'JWT',
        description: 'ID token do Firebase Authentication. Rotas administrativas exigem conta ativa em admins/{email} ou e-mail em ADMIN_EMAILS.',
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
      SuporteAnexo: {
        type: 'object',
        required: ['url', 'storagePath', 'nomeArquivo', 'mimeType', 'tamanhoBytes'],
        properties: {
          url: { type: 'string', format: 'uri', description: 'URL HTTPS válida do Firebase Storage.' },
          storagePath: { type: 'string', description: 'Caminho estritamente sob usuarios/{uid}/suporte/.' },
          nomeArquivo: { type: 'string', maxLength: 255 },
          mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] },
          tamanhoBytes: { type: 'integer', minimum: 1, maximum: 5242880 },
        },
      },
      Plano: {
        type: 'object', required: ['nome', 'precoMensal', 'descricao', 'recursos', 'limites'],
        properties: {
          nome: { type: 'string' }, precoMensal: { type: 'number', minimum: 0 }, descricao: { type: 'string' },
          recursos: { type: 'object', required: ['importarCatalogoEditais', 'cadastrarComIa', 'timerEstudos', 'revisoes', 'dashboardCompleto', 'materiaisEstudo', 'suportePrioritario'],
            properties: Object.fromEntries(['importarCatalogoEditais', 'cadastrarComIa', 'timerEstudos', 'revisoes', 'dashboardCompleto', 'materiaisEstudo', 'suportePrioritario'].map(chave => [chave, { type: 'boolean' }])) },
          limites: { type: 'object', required: ['concursosAtivos', 'iaListarCargosDia', 'iaExtrairCargoDia', 'anexosPorMaterial'],
            properties: { concursosAtivos: { type: 'integer', minimum: -1 }, iaListarCargosDia: { type: 'integer', minimum: -1 },
              iaExtrairCargoDia: { type: 'integer', minimum: -1 }, anexosPorMaterial: { type: 'integer', minimum: 0, maximum: 4 } } },
        },
      },
      ConfigPlanos: { type: 'object', required: ['free', 'pro'], properties: {
        free: ref('Plano'), pro: ref('Plano'), atualizadoEm: { type: 'string', format: 'date-time', nullable: true },
        atualizadoPor: { type: 'string', nullable: true },
      } },
      UsuarioPlano: { type: 'object', required: ['uid', 'nome', 'email', 'plano', 'planoEfetivo'], properties: {
        uid: { type: 'string' }, nome: { type: 'string' }, email: { type: 'string' },
        plano: { type: 'string', enum: ['free', 'pro'] }, planoEfetivo: { type: 'string', enum: ['free', 'pro'] },
        planoStatus: { type: 'string' }, planoOrigem: { type: 'string', nullable: true },
        planoExpiraEm: { type: 'string', format: 'date-time', nullable: true },
        planoAtualizadoEm: { type: 'string', format: 'date-time', nullable: true },
        planoAtualizadoPor: { type: 'string', nullable: true }, planoObservacao: { type: 'string' },
        criadoEm: { type: 'string', format: 'date-time', nullable: true },
      } },
      SuporteChamado: {
        type: 'object',
        required: ['id', 'uid', 'usuarioNome', 'usuarioEmail', 'categoria', 'assunto', 'status', 'ultimaMensagem', 'totalAnexos', 'naoLidoUsuario', 'naoLidoAdmin', 'criadoEm', 'atualizadoEm'],
        properties: {
          id: { type: 'string' },
          uid: { type: 'string' },
          usuarioNome: { type: 'string' },
          usuarioEmail: { type: 'string' },
          categoria: { type: 'string', enum: ['duvida', 'bug', 'sugestao', 'edital', 'privacidade'] },
          assunto: { type: 'string', minLength: 3, maxLength: 120 },
          status: { type: 'string', enum: ['aberto', 'respondido', 'resolvido'] },
          ultimaMensagem: { type: 'string', maxLength: 160 },
          totalAnexos: { type: 'integer', minimum: 0 },
          prioritario: { type: 'boolean' },
          planoUsuario: { type: 'string', enum: ['free', 'pro'] },
          naoLidoUsuario: { type: 'boolean' },
          naoLidoAdmin: { type: 'boolean' },
          plataforma: { type: 'string' },
          versaoApp: { type: 'string' },
          criadoEm: { type: 'string', format: 'date-time', nullable: true },
          atualizadoEm: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      AdminPermissoes: {
        type: 'object', required: ['dashboard', 'concursos', 'editais_ia', 'disciplinas', 'usuarios', 'notificacoes', 'suporte', 'planos', 'admins'],
        properties: Object.fromEntries(['dashboard', 'concursos', 'editais_ia', 'disciplinas', 'usuarios', 'notificacoes', 'suporte', 'planos', 'admins'].map(chave => [chave, { type: 'boolean' }])),
      },
      Administrador: {
        type: 'object',
        required: ['email', 'nome', 'perfil', 'ativo', 'ehDono', 'permissoes'],
        properties: {
          email: { type: 'string', format: 'email' }, nome: { type: 'string' },
          perfil: { type: 'string', enum: ['super_admin', 'conteudo', 'suporte', 'personalizado'] },
          ativo: { type: 'boolean' }, ehDono: { type: 'boolean' }, permissoes: ref('AdminPermissoes'),
          usaSenha: { type: 'boolean' }, uid: { type: 'string', nullable: true },
          criadoPor: { type: 'string', nullable: true },
          criadoEm: { type: 'string', nullable: true }, atualizadoEm: { type: 'string', nullable: true },
        },
      },
      EntradaAdmin: {
        type: 'object', required: ['nome', 'email', 'perfil', 'permissoes'],
        properties: {
          nome: { type: 'string', minLength: 2 }, email: { type: 'string', format: 'email' },
          perfil: { type: 'string', enum: ['super_admin', 'conteudo', 'suporte', 'personalizado'] },
          permissoes: ref('AdminPermissoes'), criarAcessoSenha: { type: 'boolean' },
          senhaInicial: { type: 'string', minLength: 6, writeOnly: true },
        },
      },
      SuporteMensagem: {
        type: 'object',
        required: ['id', 'autorTipo', 'autorNome', 'autorEmail', 'texto', 'anexos', 'criadoEm'],
        properties: {
          id: { type: 'string' },
          autorTipo: { type: 'string', enum: ['usuario', 'admin'] },
          autorNome: { type: 'string' },
          autorEmail: { type: 'string' },
          texto: { type: 'string', maxLength: 10000 },
          anexos: { type: 'array', maxItems: 4, items: ref('SuporteAnexo') },
          criadoEm: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      SuporteResumoAdmin: {
        type: 'object',
        required: ['total', 'abertos', 'respondidos', 'resolvidos', 'naoLidos'],
        properties: {
          total: { type: 'integer' },
          abertos: { type: 'integer' },
          respondidos: { type: 'integer' },
          resolvidos: { type: 'integer' },
          naoLidos: { type: 'integer' },
        },
      },
      EntradaCriarChamado: {
        type: 'object',
        required: ['categoria', 'assunto'],
        properties: {
          categoria: { type: 'string', enum: ['duvida', 'bug', 'sugestao', 'edital', 'privacidade'] },
          assunto: { type: 'string', minLength: 3, maxLength: 120 },
          mensagem: { type: 'string', maxLength: 10000, description: 'Obrigatória (2 a 10000 caracteres) quando não houver anexos. Aceita também texto.' },
          texto: { type: 'string', maxLength: 10000 },
          anexos: { type: 'array', maxItems: 4, items: ref('SuporteAnexo') },
          plataforma: { type: 'string' },
          versaoApp: { type: 'string' },
        },
      },
      EntradaMensagemSuporte: {
        type: 'object',
        properties: {
          texto: { type: 'string', maxLength: 10000, description: 'Obrigatório (2 a 10000 caracteres) quando não houver anexos. Aceita também mensagem.' },
          mensagem: { type: 'string', maxLength: 10000 },
          anexos: { type: 'array', maxItems: 4, items: ref('SuporteAnexo') },
        },
      },
      EntradaResponderSuporte: {
        type: 'object',
        properties: {
          texto: { type: 'string', maxLength: 10000, description: 'Aceita também mensagem. Exige 2 caracteres quando não houver anexos.' },
          mensagem: { type: 'string', maxLength: 10000 },
          anexos: { type: 'array', maxItems: 4, items: ref('SuporteAnexo') },
          status: { type: 'string', enum: ['respondido', 'resolvido'], default: 'respondido' },
          notificarPush: { type: 'boolean', default: true },
        },
      },
      EntradaStatusSuporte: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['aberto', 'respondido', 'resolvido'] },
        },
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
      description: 'Qualquer usuário autenticado. Limite diário iaListarCargosDia do plano efetivo, configurado em configuracoes/planos. Administradores ativos têm bypass.',
      requestBody: { required: true, content: { 'application/json': { schema: ref('EntradaCargos'),
        examples: { texto: { value: { texto: 'Edital do órgão: conteúdo integral...', fileName: 'edital.pdf' } },
          pdf: { value: { pdfBase64: 'JVBERi0xLjQK...', fileName: 'edital.pdf' } } } } } },
      responses: { ...errosExtracao,
        429: erro('Cota diária por UID (codigo USER_AI_DAILY_LIMIT, limite e retryAfterSegundos) ou cota Gemini excedida; Retry-After informa espera.'),
        200: json('Cargos e metadados. dataProva é YYYY-MM-DD ou vazio quando ausente/ambígua.', {
          allOf: [ref('CargosExtraidos'), { type: 'object', required: ['dataProva'], properties: { dataProva: { type: 'string' } } }],
          example: { orgao: 'Prefeitura', dataProva: '2027-03-21', cargos: [{ nome: 'Analista', nivel: 'Superior' }],
            meta: { modelo: 'gemini-3.8-flash', totalCargos: 1, origemExtracao: 'texto', cargosIgnoradosSemConteudo: [] } },
        }) },
    } },
    '/usuarios/editais/ia/extrair-cargo': { post: {
      tags: ['Usuário/IA'], summary: 'Etapa 2: extrai exatamente um cargo sem persistir o edital', security: segurancaAdmin,
      description: 'Requer cadastrarComIa e aplica iaExtrairCargoDia do plano efetivo. Envie novamente o documento e uma única string cargoAlvo. Não grava o edital.',
      requestBody: { required: true, content: { 'application/json': { schema: ref('EntradaEdital'),
        example: { texto: 'Conteúdo integral do edital...', cargoAlvo: 'Analista', fileName: 'edital.pdf' } } } },
      responses: { ...errosExtracao,
        429: erro('Cota diária por UID ou cota Gemini excedida; Retry-After informa espera.'),
        200: json('Estrutura normalizada de um cargo.', ref('EditalExtraido')) },
    } },
    '/admin/planos/config': {
      get: { tags: ['Admin/Planos'], summary: 'Obtém configuração efetiva dos planos', security: segurancaAdmin,
        responses: { 200: json('Configuração atual ou padrão.', ref('ConfigPlanos')), ...errosAdmin } },
      put: { tags: ['Admin/Planos'], summary: 'Atualiza recursos, limites e preços', security: segurancaAdmin,
        requestBody: bodyJson(ref('ConfigPlanos')),
        responses: { 200: json('Configuração salva.', ref('ConfigPlanos')), ...errosAdmin, 400: erro('Configuração inválida.') } },
    },
    '/admin/planos/usuarios': { get: { tags: ['Admin/Planos'], summary: 'Lista assinaturas e resumo financeiro', security: segurancaAdmin,
      responses: { 200: json('Assinaturas e métricas.', { type: 'object', properties: {
        resumo: { type: 'object', properties: Object.fromEntries(['totalUsuarios', 'totalProAtivos', 'totalFree', 'totalExpirados', 'vencendoEm7Dias', 'receitaMensalEstimada'].map(chave => [chave, { type: 'number' }])) },
        usuarios: { type: 'array', items: ref('UsuarioPlano') },
      } }), ...errosAdmin } } },
    '/admin/planos/usuarios/{uid}': { patch: { tags: ['Admin/Planos'], summary: 'Altera o plano de um usuário', security: segurancaAdmin,
      parameters: [{ name: 'uid', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: bodyJson({ type: 'object', required: ['plano'], properties: {
        plano: { type: 'string', enum: ['free', 'pro'] }, planoStatus: { type: 'string', enum: ['ativo', 'cancelado'] },
        planoOrigem: { type: 'string', enum: ['manual_admin', 'pix', 'cortesia', 'google_play'] },
        planoExpiraEm: { type: 'string', format: 'date-time', nullable: true }, planoObservacao: { type: 'string' },
      } }),
      responses: { 200: json('Plano atualizado.', { type: 'object', properties: { usuario: ref('UsuarioPlano') } }),
        ...errosAdmin, 400: erro('Alteração inválida.'), 404: erro('Usuário não encontrado.') } } },
    '/admin/me': { get: { tags: ['Admin/Administradores'], summary: 'Perfil e permissões do administrador autenticado', security: segurancaAdmin,
      responses: { 200: json('Perfil atual.', ref('Administrador')), ...errosAdmin },
    } },
    '/admin/admins': {
      get: { tags: ['Admin/Administradores'], summary: 'Lista administradores e contas Donas', security: segurancaAdmin,
        responses: { 200: json('Administradores.', { type: 'object', properties: { admins: { type: 'array', items: ref('Administrador') } } }), ...errosAdmin },
      },
      post: { tags: ['Admin/Administradores'], summary: 'Cria acesso administrativo por Google ou E-mail/Senha', security: segurancaAdmin,
        requestBody: bodyJson(ref('EntradaAdmin')),
        responses: { 201: json('Administrador criado.', { type: 'object', properties: { admin: ref('Administrador') } }), ...errosAdmin,
          400: erro('Dados inválidos.'), 409: erro('Administrador já cadastrado.') },
      },
    },
    '/admin/admins/{email}': {
      patch: { tags: ['Admin/Administradores'], summary: 'Atualiza administrador', security: segurancaAdmin,
        parameters: [{ name: 'email', in: 'path', required: true, schema: { type: 'string', format: 'email' } }],
        requestBody: bodyJson({ type: 'object', properties: { nome: { type: 'string' }, perfil: { type: 'string' },
          permissoes: ref('AdminPermissoes'), ativo: { type: 'boolean' }, novaSenha: { type: 'string', minLength: 6, writeOnly: true } } }),
        responses: { 200: json('Administrador atualizado.', { type: 'object', properties: { admin: ref('Administrador') } }),
          ...errosAdmin, 400: erro('Dados inválidos.'), 404: erro('Administrador não encontrado.') },
      },
      delete: { tags: ['Admin/Administradores'], summary: 'Revoga acesso administrativo sem excluir conta Firebase Auth', security: segurancaAdmin,
        parameters: [{ name: 'email', in: 'path', required: true, schema: { type: 'string', format: 'email' } }],
        responses: { 200: json('Acesso revogado.', { type: 'object', properties: { excluido: { type: 'boolean' }, email: { type: 'string' } } }),
          ...errosAdmin, 404: erro('Administrador não encontrado.') },
      },
    },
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
    '/usuarios/suporte/chamados': {
      get: {
        tags: ['Usuário/Suporte'], summary: 'Lista os chamados do usuário autenticado', security: segurancaAdmin,
        responses: {
          200: json('Chamados do usuário ordenados por atualizadoEm decrescente.', {
            type: 'object', required: ['chamados'],
            properties: { chamados: { type: 'array', items: ref('SuporteChamado') } },
          }),
          401: erro('Token ausente, inválido ou expirado.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
      post: {
        tags: ['Usuário/Suporte'], summary: 'Abre um novo chamado de suporte com até 4 anexos de imagem', security: segurancaAdmin,
        requestBody: bodyJson(ref('EntradaCriarChamado')),
        responses: {
          201: json('Chamado criado e primeira mensagem registrada.', {
            type: 'object', required: ['chamado', 'mensagem'],
            properties: { chamado: ref('SuporteChamado'), mensagem: ref('SuporteMensagem') },
          }),
          400: erro('Dados ou anexos inválidos.'),
          401: erro('Token ausente, inválido ou expirado.'),
          429: erro('Limite máximo de 5 chamados em aberto atingido.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
    },
    '/usuarios/suporte/chamados/{id}': {
      get: {
        tags: ['Usuário/Suporte'], summary: 'Obtém detalhes e mensagens de um chamado do usuário e marca como lido', security: segurancaAdmin,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: json('Chamado e mensagens em ordem cronológica.', {
            type: 'object', required: ['chamado', 'mensagens'],
            properties: { chamado: ref('SuporteChamado'), mensagens: { type: 'array', items: ref('SuporteMensagem') } },
          }),
          401: erro('Token ausente, inválido ou expirado.'),
          403: erro('Chamado pertence a outro usuário.'),
          404: erro('Chamado não encontrado.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
    },
    '/usuarios/suporte/chamados/{id}/mensagens': {
      post: {
        tags: ['Usuário/Suporte'], summary: 'Adiciona uma nova mensagem do usuário ao chamado', security: segurancaAdmin,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: bodyJson(ref('EntradaMensagemSuporte')),
        responses: {
          201: json('Mensagem adicionada e chamado atualizado.', {
            type: 'object', required: ['chamado', 'mensagem'],
            properties: { chamado: ref('SuporteChamado'), mensagem: ref('SuporteMensagem') },
          }),
          400: erro('Texto ou anexos inválidos.'),
          401: erro('Token ausente, inválido ou expirado.'),
          403: erro('Chamado pertence a outro usuário.'),
          404: erro('Chamado não encontrado.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
    },
    '/admin/suporte/chamados': {
      get: {
        tags: ['Admin/Suporte'], summary: 'Lista chamados de suporte com resumo e filtros', security: segurancaAdmin,
        parameters: [
          { name: 'status', in: 'query', required: false, schema: { type: 'string', enum: ['aberto', 'respondido', 'resolvido'] } },
          { name: 'categoria', in: 'query', required: false, schema: { type: 'string', enum: ['duvida', 'bug', 'sugestao', 'edital', 'privacidade'] } },
          { name: 'busca', in: 'query', required: false, schema: { type: 'string' } },
        ],
        responses: {
          200: json('Resumo geral e lista filtrada de chamados.', {
            type: 'object', required: ['resumo', 'chamados'],
            properties: { resumo: ref('SuporteResumoAdmin'), chamados: { type: 'array', items: ref('SuporteChamado') } },
          }),
          ...errosAdmin,
          400: erro('Filtro inválido.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
    },
    '/admin/suporte/chamados/{id}': {
      get: {
        tags: ['Admin/Suporte'], summary: 'Obtém chamado e mensagens no painel admin e marca como lido', security: segurancaAdmin,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: json('Chamado e mensagens.', {
            type: 'object', required: ['chamado', 'mensagens'],
            properties: { chamado: ref('SuporteChamado'), mensagens: { type: 'array', items: ref('SuporteMensagem') } },
          }),
          ...errosAdmin,
          404: erro('Chamado não encontrado.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
    },
    '/admin/suporte/chamados/{id}/responder': {
      post: {
        tags: ['Admin/Suporte'], summary: 'Responde a um chamado e envia notificação/push opcional', security: segurancaAdmin,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: bodyJson(ref('EntradaResponderSuporte')),
        responses: {
          200: json('Resposta gravada e status de envio de push.', {
            type: 'object', required: ['chamado', 'mensagem', 'pushEnviado'],
            properties: { chamado: ref('SuporteChamado'), mensagem: ref('SuporteMensagem'), pushEnviado: { type: 'boolean' } },
          }),
          ...errosAdmin,
          400: erro('Dados da resposta inválidos.'),
          404: erro('Chamado não encontrado.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
    },
    '/admin/suporte/chamados/{id}/status': {
      patch: {
        tags: ['Admin/Suporte'], summary: 'Atualiza o status de um chamado', security: segurancaAdmin,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: bodyJson(ref('EntradaStatusSuporte')),
        responses: {
          200: json('Chamado atualizado.', {
            type: 'object', required: ['chamado'],
            properties: { chamado: ref('SuporteChamado') },
          }),
          ...errosAdmin,
          400: erro('Status inválido.'),
          404: erro('Chamado não encontrado.'),
          500: erro('Falha ao processar o chamado de suporte.'),
        },
      },
    },
    '/api-docs': { get: { tags: ['Documentação'], summary: 'Interface Swagger UI',
      responses: { 200: { description: 'Página HTML da documentação.', content: { 'text/html': { schema: { type: 'string' } } } } },
    } },
    '/api-docs.json': { get: { tags: ['Documentação'], summary: 'Especificação OpenAPI 3.0',
      responses: { 200: json('Documento OpenAPI desta API.', { type: 'object' }) },
    } },
  },
};
