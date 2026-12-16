const express = require('express');
const openapi = require('./docs/openapi');
const { listarEditais, buscarEdital, listarMaterias } = require('./editais');
const { verificarAdmin } = require('./verificarAdmin');
const { obterMe, listarAdmins, criarAdmin, atualizarAdmin, excluirAdmin } = require('./adminManagementService');
const { obterConfigPlanos, salvarConfigPlanos, listarUsuariosPlanos, atualizarPlanoUsuario } = require('./planosService');
const { verificarUsuario, verificarAcessoIa, criarVerificadorAcessoIa, estornarCotaIa } = require('./usuarioIa');
const { extrairEdital, extrairCargos, extrairEditaisLote } = require('./geminiService');
const { previewDestinatarios, enviarNotificacao, listarNotificacoes } = require('./notificationService');
const { obterMetricas } = require('./dashboardService');
const {
  listarChamadosUsuario,
  criarChamadoUsuario,
  obterChamadoUsuario,
  adicionarMensagemUsuario,
  listarChamadosAdmin,
  obterChamadoAdmin,
  responderChamadoAdmin,
  atualizarStatusChamadoAdmin,
} = require('./suporteService');
const app = express();


app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.get('/api-docs.json', (req, res) => res.json(openapi));
const swaggerUiCdn = 'https://unpkg.com/swagger-ui-dist@5.11.0';
const swaggerHtml = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>API Bizzu Concursos - Swagger UI</title>
  <link rel="stylesheet" href="${swaggerUiCdn}/swagger-ui.css">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${swaggerUiCdn}/swagger-ui-bundle.js" defer></script>
  <script src="${swaggerUiCdn}/swagger-ui-standalone-preset.js" defer></script>
  <script>
    window.addEventListener('load', function () {
      SwaggerUIBundle({
        url: '/api-docs.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: 'StandaloneLayout'
      });
    });
  </script>
</body>
</html>`;
app.get(['/api-docs', '/api-docs/'], (req, res) => res.type('html').send(swaggerHtml));


app.get('/', (req, res) => {
  res.send('API do Bizzu Concursos está online!');
});

app.get('/materias', async (req, res) => {
  res.status(200).json(await listarMaterias());
});

app.get('/editais', async (req, res) => {
  res.status(200).json(await listarEditais());
});

app.get('/editais/:id', async (req, res) => {
  const editalEncontrado = await buscarEdital(req.params.id);
  if (editalEncontrado) {
    res.status(200).json(editalEncontrado);
  } else {
    res.status(404).json({ erro: 'Edital não encontrado' });
  }
});

function opcoesModeloUsuario(etapa) {
  const principal = process.env.USER_AI_GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const fallbackConfig = process.env.USER_AI_GEMINI_FALLBACK_MODEL?.trim();
  const fallback = /^(?:none|off)$/i.test(fallbackConfig || '')
    ? ''
    : (fallbackConfig || 'gemini-3.8-flash');
  return {
    modeloPrincipal: principal,
    modeloFallback: fallback,
    etapa,
    timeoutTotalMs: 45000,
    timeoutTentativaMs: 25000,
  };
}

app.post('/usuarios/editais/ia/cargos', verificarUsuario, express.json({ limit: '4.5mb' }), criarVerificadorAcessoIa('cargos'), async (req, res) => {
  try {
    res.json(await extrairCargos(req.body, { incluirDataProva: true, ...opcoesModeloUsuario('usuario-cargos') }));
  } catch (error) {
    await estornarCotaIa(req);
    throw error;
  }
});

app.post('/usuarios/editais/ia/extrair-cargo', verificarUsuario, express.json({ limit: '4.5mb' }), verificarAcessoIa, async (req, res) => {
  try {
    res.json(await extrairEdital(req.body, opcoesModeloUsuario('usuario-extrair-cargo')));
  } catch (error) {
    await estornarCotaIa(req);
    throw error;
  }
});

app.get('/usuarios/suporte/chamados', verificarUsuario, async (req, res) => {
  res.json(await listarChamadosUsuario(req.user));
});

app.post('/usuarios/suporte/chamados', verificarUsuario, express.json({ limit: '1mb' }), async (req, res) => {
  res.status(201).json(await criarChamadoUsuario(req.user, { ...req.body, mensagem: req.body?.mensagem ?? req.body?.texto ?? '' }));
});

app.get('/usuarios/suporte/chamados/:id', verificarUsuario, async (req, res) => {
  res.json(await obterChamadoUsuario(req.user, req.params.id));
});

app.post('/usuarios/suporte/chamados/:id/mensagens', verificarUsuario, express.json({ limit: '1mb' }), async (req, res) => {
  res.status(201).json(await adicionarMensagemUsuario(req.user, req.params.id, { ...req.body, mensagem: req.body?.mensagem ?? req.body?.texto ?? '' }));
});

app.get('/admin/me', verificarAdmin(), (req, res) => res.json(obterMe(req.admin)));
app.get('/admin/admins', verificarAdmin('admins'), async (req, res) => res.json(await listarAdmins()));
app.post('/admin/admins', verificarAdmin('admins'), express.json({ limit: '1mb' }), async (req, res) => {
  res.status(201).json(await criarAdmin(req.body, req.admin));
});
app.patch('/admin/admins/:email', verificarAdmin('admins'), express.json({ limit: '1mb' }), async (req, res) => {
  res.json(await atualizarAdmin(req.params.email, req.body, req.admin));
});
app.delete('/admin/admins/:email', verificarAdmin('admins'), async (req, res) => {
  res.json(await excluirAdmin(req.params.email, req.admin));
});

app.get('/admin/planos/config', verificarAdmin('planos'), async (req, res) => res.json(await obterConfigPlanos()));
app.put('/admin/planos/config', verificarAdmin('planos'), express.json({ limit: '1mb' }), async (req, res) => {
  res.json(await salvarConfigPlanos(req.body, req.admin.email));
});
app.get('/admin/planos/usuarios', verificarAdmin('planos'), async (req, res) => res.json(await listarUsuariosPlanos()));
app.patch('/admin/planos/usuarios/:uid', verificarAdmin('planos'), express.json({ limit: '1mb' }), async (req, res) => {
  res.json(await atualizarPlanoUsuario(req.params.uid, req.body, req.admin.email));
});

app.get('/admin/suporte/chamados', verificarAdmin('suporte'), async (req, res) => {
  res.json(await listarChamadosAdmin(req.query));
});

app.get('/admin/suporte/chamados/:id', verificarAdmin('suporte'), async (req, res) => {
  res.json(await obterChamadoAdmin(req.params.id));
});

app.post('/admin/suporte/chamados/:id/responder', verificarAdmin('suporte'), express.json({ limit: '1mb' }), async (req, res) => {
  res.json(await responderChamadoAdmin(req.admin, req.params.id, { ...req.body, mensagem: req.body?.mensagem ?? req.body?.texto ?? '' }));
});

app.patch('/admin/suporte/chamados/:id/status', verificarAdmin('suporte'), express.json({ limit: '1mb' }), async (req, res) => {
  res.json(await atualizarStatusChamadoAdmin(req.params.id, req.body));
});

app.post('/admin/extrair-edital', verificarAdmin('editais_ia'), express.json({ limit: '4.5mb' }), async (req, res) => {
  res.json(await extrairEdital(req.body));
});

app.post('/admin/extrair-cargos', verificarAdmin('editais_ia'), express.json({ limit: '4.5mb' }), async (req, res) => {
  res.json(await extrairCargos(req.body));
});

app.post('/admin/extrair-editais-lote', verificarAdmin('editais_ia'), express.json({ limit: '4.5mb' }), async (req, res) => {
  res.json(await extrairEditaisLote(req.body));
});

app.get('/admin/notificacoes', verificarAdmin('notificacoes'), async (req, res) => {
  res.json(await listarNotificacoes());
});

app.get('/admin/dashboard/metricas', verificarAdmin('dashboard'), async (req, res) => {
  res.json(await obterMetricas(req.query.dias));
});

app.post('/admin/notificacoes/preview-destinatarios', verificarAdmin('notificacoes'), express.json({ limit: '4.5mb' }), async (req, res) => {
  res.json(await previewDestinatarios(req.body));
});

app.post('/admin/notificacoes/enviar', verificarAdmin('notificacoes'), express.json({ limit: '4.5mb' }), async (req, res) => {
  res.json(await enviarNotificacao(req.body, req.admin.email));
});

function ocultarCredenciais(valor) {
  if (typeof valor !== 'string') return valor;
  let texto = valor;
  for (const segredo of [
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim(),
    process.env.FIREBASE_PRIVATE_KEY,
    process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    process.env.GEMINI_API_KEY?.trim(),
    process.env.GEMINI_API_KEY ? encodeURIComponent(process.env.GEMINI_API_KEY.trim()) : '',
  ]) {
    if (segredo) texto = texto.replaceAll(segredo, '[CREDENCIAL OMITIDA]');
  }
  return texto.replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA )?PRIVATE KEY-----/g,
    '[CHAVE PRIVADA OMITIDA]');
}

app.use((error, req, res, next) => {
  if (req.route?.path.startsWith('/usuarios/suporte/') || req.route?.path.startsWith('/admin/suporte/')) {
    if (res.headersSent) return next(error);
    console.error('Falha no módulo de suporte:', { name: error?.name, code: error?.code });
    if (error.type === 'entity.too.large') {
      const msg = 'O JSON excede o limite de 1 MB.';
      return res.status(413).json({ erro: msg, message: msg });
    }
    if (error.type === 'entity.parse.failed') {
      const msg = 'O corpo da requisição deve conter JSON válido.';
      return res.status(400).json({ erro: msg, message: msg });
    }
    const status = error.status || 500;
    const mensagem = error.mensagemPublica || 'Falha ao processar o chamado de suporte.';
    return res.status(status).json({
      erro: mensagem,
      message: mensagem,
      ...(error.code ? { codigo: error.code } : {}),
    });
  }
  if (req.route?.path.startsWith('/usuarios/editais/ia/')) {
    if (res.headersSent) return next(error);
    console.error('Falha na extração do usuário:', { name: error?.name, code: error?.code });
    if (error.type === 'entity.too.large') return res.status(413).json({ erro: 'O JSON excede o limite de 4.5 MB.' });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ erro: 'O corpo da requisição deve conter JSON válido.' });
    if (error.code === 'GEMINI_COTA_EXCEDIDA' || error.code === 'GEMINI_503' || error.status === 429 || error.status === 503) {
      const mensagem = 'O serviço de IA está temporariamente ocupado. Aguarde alguns segundos e tente novamente.';
      return res.status(503).json({
        erro: mensagem,
        message: mensagem,
        codigo: 'GEMINI_INDISPONIVEL',
      });
    }
    if (error.retryAfterSegundos != null) res.set('Retry-After', String(Math.ceil(error.retryAfterSegundos)));
    const status = error.status || 500;
    const mensagem = error.mensagemPublica || 'Falha ao processar a extração. Tente novamente.';
    return res.status(status).json({
      erro: mensagem,
      message: mensagem,
      ...(error.code ? { codigo: error.code } : {}),
      ...(error.cargosDisponiveis ? { cargosDisponiveis: error.cargosDisponiveis } : {}),
      ...(error.retryAfterSegundos != null ? { retryAfterSegundos: error.retryAfterSegundos } : {}),
    });
  }
  if (req.route?.path === '/admin/dashboard/metricas') {
    console.error('Falha nas métricas do dashboard:', { name: error?.name, code: error?.code });
    if (res.headersSent) return next(error);
    return res.status(error.status || 500).json({
      erro: error.mensagemPublica || 'Falha ao carregar as métricas do dashboard.',
    });
  }
  if (req.route?.path.startsWith('/admin/notificacoes')) {
    console.error('Falha nas notificações admin:', { name: error?.name, code: error?.code });
    if (res.headersSent) return next(error);
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ erro: 'O JSON excede o limite de 4.5 MB.' });
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ erro: 'O corpo da requisição deve conter JSON válido.' });
    }
    return res.status(error.status || 500).json({
      erro: error.mensagemPublica || 'Falha ao processar as notificações.',
    });
  }
  if (req.route?.path === '/admin/admins' || req.route?.path === '/admin/admins/:email') {
    if (res.headersSent) return next(error);
    return res.status(error.status || 500).json({ erro: error.mensagemPublica || 'Falha ao gerenciar administradores.' });
  }
  if (req.route?.path.startsWith('/admin/planos/')) {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.too.large') return res.status(413).json({ erro: 'O JSON excede o limite de 1 MB.' });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ erro: 'O corpo da requisição deve conter JSON válido.' });
    return res.status(error.status || 500).json({ erro: error.mensagemPublica || 'Falha ao processar os planos.' });
  }
  const rotaLote = req.route?.path === '/admin/extrair-editais-lote';
  const rotaCargos = req.route?.path === '/admin/extrair-cargos';
  const rotaAdmin = req.route?.path === '/admin/extrair-edital' ||
    rotaLote || rotaCargos;
  console.error(rotaCargos ? 'Falha ao detectar os cargos:' : rotaAdmin ? 'Falha ao extrair o edital:' : 'Falha ao carregar os editais:', {
    name: ocultarCredenciais(error?.name),
    code: ocultarCredenciais(error?.code),
    message: ocultarCredenciais(error?.message),
    stack: ocultarCredenciais(error?.stack),
    ...(error?.detalhes ? { detalhes: ocultarCredenciais(JSON.stringify(error.detalhes)) } : {}),
  });
  if (res.headersSent) return next(error);
  if (rotaAdmin) {
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ erro: 'O JSON excede o limite de 4.5 MB. Reduza o texto ou PDF em base64.',
        ...(rotaLote ? { codigo: 'PAYLOAD_MUITO_GRANDE' } : {}) });
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ erro: 'O corpo da requisição deve conter JSON válido.',
        ...(rotaLote ? { codigo: 'JSON_REQUISICAO_INVALIDO' } : {}) });
    }
    if (error.code === 'GEMINI_COTA_EXCEDIDA') {
      const retryAfterSegundos = Number.isFinite(error.retryAfterSegundos) && error.retryAfterSegundos >= 0
        ? Math.ceil(error.retryAfterSegundos) : 60;
      res.set('Retry-After', String(retryAfterSegundos));
      return res.status(429).json({
        erro: error.mensagemPublica,
        codigo: 'GEMINI_COTA_EXCEDIDA',
        retryAfterSegundos,
      });
    }
    if (['CARGO_NAO_ENCONTRADO', 'CONTEUDO_PROGRAMATICO_NAO_ENCONTRADO'].includes(error.code)) {
      return res.status(422).json({
        erro: error.mensagemPublica,
        codigo: error.code,
        cargosDisponiveis: Array.from(new Set((error.cargosDisponiveis || []).filter(cargo => typeof cargo === 'string' && cargo.trim()))),
      });
    }
    return res.status(rotaLote && error.code === 'GEMINI_JSON_INVALIDO' ? 422 : error.status || 500).json({
      erro: error.mensagemPublica || 'Falha ao extrair o edital. Tente novamente.',
      ...(rotaLote ? { codigo: error.code || 'ERRO_EXTRACAO_LOTE' } : {}),
    });
  }
  if (error.status) return next(error);
  res.status(500).json({ erro: 'Falha ao carregar os editais' });
});

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
  });
}
