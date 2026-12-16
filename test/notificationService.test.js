const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { FieldValue, AggregateField } = require('firebase-admin/firestore');

function criarFirestore() {
  const banco = {
    usuarios: new Map(), editais: new Map(), historico: new Map(), concursos: [],
    criacoes: [], atualizacoes: [], grupos: [], leiturasUsuarios: [],
    falharCriacao: false, falharAtualizacaoEm: 0,
  };
  let proximoId = 0;
  function documento(colecao, id) {
    return {
      id,
      path: colecao + '/' + id,
      async get() {
        const dados = colecao === 'notificacoes_admin' ? banco.historico : banco[colecao];
        return { id, exists: dados.has(id), data: () => dados.get(id) };
      },
      async create(dados) {
        banco.criacoes.push({ id, dados });
        if (banco.falharCriacao) throw new Error('Firestore indisponível');
        assert.ok(dados.criadoEm instanceof FieldValue);
        assert.ok(!banco.historico.has(id));
        banco.historico.set(id, {
          ...dados, criadoEm: { toDate: () => new Date('2026-12-08T12:00:00Z') },
        });
      },
      async update(dados) {
        banco.atualizacoes.push({ id, dados });
        if (banco.atualizacoes.length === banco.falharAtualizacaoEm) throw new Error('Falha de escrita');
        banco.historico.set(id, { ...banco.historico.get(id), ...dados });
      },
    };
  }
  banco.collection = nome => {
    if (nome === 'admins') return { doc: id => ({ get: async () => ({ exists: false }) }) };
    assert.ok(['usuarios', 'editais', 'notificacoes_admin'].includes(nome));
    return {
      doc: id => documento(nome, id ?? 'notificacao-' + (++proximoId)),
      get: async () => ({
        docs: Array.from(banco[nome], ([id, dados]) => ({ id, exists: true, data: () => dados })),
      }),
      orderBy(campo, direcao) {
        assert.equal(nome, 'notificacoes_admin');
        assert.equal(campo, 'criadoEm');
        assert.equal(direcao, 'desc');
        return { limit(limite) {
          assert.equal(limite, 50);
          return { get: async () => ({
            docs: Array.from(banco.historico, ([id, dados]) => ({ id, data: () => dados }))
              .sort((a, b) => b.data().criadoEm.toDate() - a.data().criadoEm.toDate()).slice(0, limite),
          }) };
        } };
      },
      count: () => ({ get: async () => ({ data: () => ({ count: banco.historico.size }) }) }),
      aggregate(campos) {
        const campo = campos.total.isEqual(AggregateField.sum('sucessos')) ? 'sucessos' : 'falhas';
        assert.ok(campos.total.isEqual(AggregateField.sum(campo)));
        return { get: async () => ({
          data: () => ({ total: Array.from(banco.historico.values()).reduce((total, item) => total + (item[campo] || 0), 0) }),
        }) };
      },
    };
  };
  banco.collectionGroup = nome => {
    assert.equal(nome, 'concursos');
    banco.grupos.push(nome);
    return { get: async () => ({ docs: banco.concursos }) };
  };
  banco.getAll = async (...refs) => {
    banco.leiturasUsuarios.push(...refs.map(ref => ref.id));
    return Promise.all(refs.map(ref => ref.get()));
  };
  return banco;
}

function concurso(uid, docId, dados, colecaoPai = 'usuarios') {
  return {
    id: docId, data: () => dados,
    ref: { parent: { parent: { id: uid, parent: { path: colecaoPai } } } },
  };
}

let db;
let envios;
let avisos;
let erros;
let simularEnvio;
let server;
const warnOriginal = console.warn;
const errorOriginal = console.error;
const adminEmailsOriginal = process.env.ADMIN_EMAILS;
const firebase = require('../firebaseAdmin');
firebase.obterFirestore = () => db;
firebase.obterMessaging = () => ({
  async sendEachForMulticast(payload) {
    assert.ok(db.historico.size > 0, 'O histórico deve existir antes do envio');
    assert.ok(payload.tokens.length <= 500);
    envios.push(payload);
    return simularEnvio(payload);
  },
});
firebase.obterAuth = () => ({
  async verifyIdToken(token) {
    if (token === 'invalido') throw new Error('Token inválido');
    return { uid: 'admin-uid', email: token === 'admin' ? 'Admin@Example.com' : 'outro@example.com' };
  },
});
const { previewDestinatarios, enviarNotificacao, listarNotificacoes } = require('../notificationService');

before(async () => {
  process.env.ADMIN_EMAILS = ' ADMIN@EXAMPLE.COM ';
  console.warn = (...args) => avisos.push(args);
  console.error = (...args) => erros.push(args);
  server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
});

beforeEach(() => {
  db = criarFirestore();
  envios = [];
  avisos = [];
  erros = [];
  simularEnvio = async ({ tokens }) => ({
    successCount: tokens.length, failureCount: 0,
    responses: tokens.map(() => ({ success: true, messageId: 'fcm-id' })),
  });
});

after(async () => {
  console.warn = warnOriginal;
  console.error = errorOriginal;
  if (adminEmailsOriginal === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = adminEmailsOriginal;
  if (server) await new Promise(resolve => server.close(resolve));
});

const entrada = { tipoAlvo: 'todos', titulo: 'Novo edital', mensagem: 'Confira as novidades.' };

test('validação rejeita dados incorretos antes de escrever histórico ou enviar', async () => {
  for (const body of [
    null, {}, { ...entrada, tipoAlvo: 'grupo' }, { ...entrada, titulo: ' ' },
    { ...entrada, titulo: 'a'.repeat(101) }, { ...entrada, mensagem: '' },
    { ...entrada, mensagem: 'a'.repeat(301) }, { ...entrada, tipoAlvo: 'concurso' },
    { ...entrada, tipoAlvo: 'usuario' }, { ...entrada, tipoAlvo: 'usuario', usuarioId: 'a/b' },
    { ...entrada, tipoAlvo: 'concurso', concursoId: '..' },
    { ...entrada, tipoAlvo: 'concurso', concursoId: {} }, { ...entrada, rotaApp: [] },
    { ...entrada, dadosExtras: [] }, { ...entrada, dadosExtras: 'texto' },
    { ...entrada, dadosExtras: { 'google.reservado': 'valor' } },
  ]) {
    await assert.rejects(enviarNotificacao(body, 'admin@example.com'), error => error.status === 400);
  }
  assert.equal(db.criacoes.length, 0);
  assert.equal(envios.length, 0);
});

test('prévia todos deduplica tokens de fcmToken e fcmTokens e conta usuários sem token', async () => {
  db.usuarios.set('u1', { uid: 'u1', nome: 'Ana', fcmToken: ' token-a ', fcmTokens: ['token-a', 'token-b', '', null, 12] });
  db.usuarios.set('u2', { uid: 'u2', fcmToken: 'token-b', fcmTokens: ['token-c', ' token-c '] });
  db.usuarios.set('u3', { uid: 'u3', fcmToken: null });
  assert.deepEqual(await previewDestinatarios({ tipoAlvo: 'todos' }), { totalDestinatarios: 3, totalTokens: 3 });
  assert.equal(envios.length, 0);
  assert.equal(db.criacoes.length, 0);
});

test('prévia de usuário traz nome/e-mail e 404 quando ausente', async () => {
  db.usuarios.set('u1', { uid: 'u1', nome: ' Ana ', email: 'ana@example.com', fcmToken: 'token-a' });
  assert.deepEqual(await previewDestinatarios({ tipoAlvo: 'usuario', usuarioId: 'u1' }), {
    totalDestinatarios: 1, totalTokens: 1, usuarioNome: 'Ana', usuarioEmail: 'ana@example.com',
  });
  await assert.rejects(previewDestinatarios({ tipoAlvo: 'usuario', usuarioId: 'ausente' }), error => error.status === 404);
});

test('concurso corresponde por doc.id, id numérico, editalId ou nome/órgão e cargo normalizados', async () => {
  db.editais.set('14', { orgao: 'Câmara Municipal de São Paulo', nome: 'Concurso Câmara', cargo: 'Analista Legislativo' });
  for (const uid of ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7']) {
    db.usuarios.set(uid, { uid, fcmToken: 'token-' + uid });
  }
  db.concursos = [
    concurso('u1', '14', { nome: 'Outro nome', cargo: 'Outro cargo' }),
    concurso('u2', 'auto', { id: 14 }),
    concurso('u3', 'auto', { editalId: '14' }),
    concurso('u4', 'auto', { nome: '  CAMARA   MUNICIPAL de SAO PAULO ', cargo: 'analista   LEGISLATIVO' }),
    concurso('u5', 'auto', { nome: 'CONCURSO CAMARA', cargo: 'ANALISTA LEGISLATIVO' }),
    concurso('u4', 'duplicado', { id: '14' }),
    concurso('u6', 'auto', { nome: 'Câmara Municipal de São Paulo', cargo: 'Técnico' }),
    concurso('u7', 'auto', { nome: 'Outra Câmara', cargo: 'Analista Legislativo' }),
    concurso('orfa', 'auto', { id: '14' }),
    concurso('u6', '14', {}, 'grupos'),
    concurso('u7', '14', {}, 'organizacoes/x/usuarios'),
  ];
  assert.deepEqual(await previewDestinatarios({ tipoAlvo: 'concurso', concursoId: 14 }), {
    totalDestinatarios: 5, totalTokens: 5, concursoNome: 'Concurso Câmara',
  });
  assert.deepEqual(db.grupos, ['concursos']);
  assert.deepEqual(db.leiturasUsuarios.sort(), ['orfa', 'u1', 'u2', 'u3', 'u4', 'u5']);
  const envio = await enviarNotificacao({
    ...entrada, tipoAlvo: 'concurso', concursoId: 14, dadosExtras: { concursoId: 'falso' },
  }, 'admin@example.com');
  assert.deepEqual(envios[0].tokens.sort(), ['token-u1', 'token-u2', 'token-u3', 'token-u4', 'token-u5']);
  assert.equal(envios[0].data.concursoId, '14');
  assert.equal(envio.notificacao.concursoId, '14');
  assert.equal(envio.notificacao.concursoNome, 'Concurso Câmara');
});

test('edital sem cargo permite correspondência por nome e edital ausente retorna 404', async () => {
  db.editais.set('1', { orgao: 'Órgão Municipal', cargo: '' });
  db.usuarios.set('u1', { fcmToken: 'token' });
  db.concursos = [concurso('u1', 'auto', { nome: 'orgao municipal', cargo: 'Qualquer cargo' })];
  assert.equal((await previewDestinatarios({ tipoAlvo: 'concurso', concursoId: '1' })).totalDestinatarios, 1);
  await assert.rejects(previewDestinatarios({ tipoAlvo: 'concurso', concursoId: 'ausente' }), error => error.status === 404);
  assert.equal(db.grupos.length, 1);
});

test('público sem tokens tem prévia zero e envio retorna 400 sem histórico', async () => {
  db.usuarios.set('u1', { fcmToken: '   ', fcmTokens: [null, 123, ''] });
  assert.deepEqual(await previewDestinatarios({ tipoAlvo: 'todos' }), { totalDestinatarios: 1, totalTokens: 0 });
  await assert.rejects(enviarNotificacao(entrada, 'admin@example.com'), error =>
    error.status === 400 && /Nenhum dispositivo com token FCM ativo/.test(error.message));
  assert.equal(envios.length, 0);
  assert.equal(db.criacoes.length, 0);
});

test('envia em lotes 500/500/1, agrega falhas e salva todos os campos de histórico', async () => {
  for (let indice = 0; indice < 1001; indice++) {
    db.usuarios.set('u' + indice, { fcmToken: 'token-completo-' + indice + ':secreto' });
  }
  db.usuarios.set('duplicado', { fcmToken: 'token-completo-0:secreto' });
  simularEnvio = async ({ tokens }) => {
    const responses = tokens.map((_, indice) => indice % 10 === 0
      ? { success: false, error: { code: 'messaging/registration-token-not-registered', message: tokens[indice] } }
      : { success: true });
    return {
      successCount: responses.filter(item => item.success).length,
      failureCount: responses.filter(item => !item.success).length, responses,
    };
  };
  const resultado = await enviarNotificacao({
    ...entrada, rotaApp: '/editais/14',
    dadosExtras: { numero: 14, ativo: true, objeto: { a: 1 }, tipoAlvo: 'sobrescrito', notificacaoId: 'falso' },
  }, 'admin@example.com');
  assert.deepEqual(envios.map(envio => envio.tokens.length), [500, 500, 1]);
  assert.deepEqual(resultado.resumo, { totalDestinatarios: 1002, totalTokens: 1001, sucessos: 900, falhas: 101 });
  for (const payload of envios) {
    assert.deepEqual(payload.notification, { title: entrada.titulo, body: entrada.mensagem });
    assert.deepEqual(payload.android, { priority: 'high' });
    assert.deepEqual(payload.apns, { payload: { aps: { sound: 'default' } } });
    assert.equal(payload.data.notificacaoId, resultado.notificacao.id);
    assert.equal(payload.data.tipoAlvo, 'todos');
    assert.equal(payload.data.concursoId, '');
    assert.equal(payload.data.rotaApp, '/editais/14');
    assert.equal(payload.data.numero, '14');
    assert.equal(payload.data.ativo, 'true');
    assert.equal(payload.data.objeto, '{"a":1}');
    assert.ok(Object.values(payload.data).every(valor => typeof valor === 'string'));
  }
  assert.deepEqual(avisos, [['Falhas no envio FCM:', { 'messaging/registration-token-not-registered': 101 }]]);
  assert.ok(!JSON.stringify(avisos).includes('token-completo'));
  const registro = resultado.notificacao;
  assert.equal(registro.enviadoPor, 'admin@example.com');
  assert.equal(registro.criadoEm, '2026-12-08T12:00:00.000Z');
  assert.equal(registro.status, 'concluido');
  for (const campo of ['titulo', 'mensagem', 'tipoAlvo', 'concursoId', 'concursoNome', 'usuarioId',
    'usuarioNome', 'usuarioEmail', 'totalDestinatarios', 'totalTokens', 'sucessos', 'falhas', 'enviadoPor', 'criadoEm']) {
    assert.ok(Object.hasOwn(registro, campo), campo);
  }
  assert.ok(!JSON.stringify(registro).includes('token-completo'));
  assert.equal(db.criacoes.length, 1);
});

test('erro de lote é contabilizado e os lotes seguintes continuam', async () => {
  for (let indice = 0; indice < 501; indice++) db.usuarios.set(String(indice), { fcmToken: 'segredo-' + indice });
  simularEnvio = async ({ tokens }) => {
    if (tokens.length === 500) throw Object.assign(new Error(tokens[0]), { code: 'messaging/internal-error' });
    return { successCount: 1, failureCount: 0, responses: [{ success: true }] };
  };
  const resultado = await enviarNotificacao(entrada, 'admin@example.com');
  assert.equal(resultado.resumo.sucessos, 1);
  assert.equal(resultado.resumo.falhas, 500);
  assert.deepEqual(avisos, [['Falhas no envio FCM:', { 'messaging/internal-error': 500 }]]);
  assert.ok(!JSON.stringify(avisos).includes('segredo'));
});

test('falha ao criar histórico impede envio e falha posterior registra progresso parcial', async () => {
  db.usuarios.set('u1', { fcmToken: 't1' });
  db.falharCriacao = true;
  await assert.rejects(enviarNotificacao(entrada, 'admin@example.com'));
  assert.equal(envios.length, 0);
  db = criarFirestore();
  for (let indice = 0; indice < 501; indice++) db.usuarios.set(String(indice), { fcmToken: 't' + indice });
  db.falharAtualizacaoEm = 1;
  await assert.rejects(enviarNotificacao(entrada, 'admin@example.com'), error =>
    error.status === 500 && /notificacao-1/.test(error.message));
  assert.equal(envios.length, 1);
  assert.equal(db.historico.get('notificacao-1').status, 'interrompido');
  assert.equal(db.historico.get('notificacao-1').sucessos, 500);
});

test('histórico retorna os últimos 50 em ordem e resumo de todos os disparos', async () => {
  for (let indice = 0; indice < 55; indice++) {
    db.historico.set('n' + indice, {
      titulo: 'Envio ' + indice, sucessos: indice, falhas: 2,
      criadoEm: { toDate: () => new Date(Date.UTC(2026, 0, 1, 0, 0, indice)) },
    });
  }
  const resultado = await listarNotificacoes();
  assert.equal(resultado.notificacoes.length, 50);
  assert.equal(resultado.notificacoes[0].id, 'n54');
  assert.equal(resultado.notificacoes.at(-1).id, 'n5');
  assert.deepEqual(resultado.resumo, { totalDisparos: 55, sucessos: 1485, falhas: 110 });
  db.historico.clear();
  assert.deepEqual(await listarNotificacoes(), {
    notificacoes: [], resumo: { totalDisparos: 0, sucessos: 0, falhas: 0 },
  });
});

async function http(caminho, body, token = 'admin', metodo = 'POST', raw = false) {
  const res = await fetch('http://127.0.0.1:' + server.address().port + caminho, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(metodo === 'POST' ? { body: raw ? body : JSON.stringify(body) } : {}),
  });
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  return { status: res.status, body: await res.json() };
}

test('as três rotas exigem token válido e e-mail de administrador', async () => {
  for (const [caminho, metodo] of [
    ['/admin/notificacoes', 'GET'],
    ['/admin/notificacoes/preview-destinatarios', 'POST'],
    ['/admin/notificacoes/enviar', 'POST'],
  ]) {
    assert.equal((await http(caminho, entrada, null, metodo)).status, 401);
    assert.equal((await http(caminho, entrada, 'invalido', metodo)).status, 401);
    assert.equal((await http(caminho, entrada, 'usuario', metodo)).status, 403);
  }
  assert.equal(envios.length, 0);
});

test('rotas retornam prévia, envio, histórico e erros JSON em português', async () => {
  db.usuarios.set('u1', { uid: 'u1', nome: 'Ana', email: 'ana@example.com', fcmToken: 'token' });
  const preview = await http('/admin/notificacoes/preview-destinatarios', { tipoAlvo: 'usuario', usuarioId: 'u1' });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.usuarioNome, 'Ana');
  const envio = await http('/admin/notificacoes/enviar', { ...entrada, tipoAlvo: 'usuario', usuarioId: 'u1' });
  assert.equal(envio.status, 200);
  assert.equal(envio.body.notificacao.enviadoPor, 'admin@example.com');
  assert.equal(envio.body.notificacao.usuarioEmail, 'ana@example.com');
  const historico = await http('/admin/notificacoes', undefined, 'admin', 'GET');
  assert.equal(historico.status, 200);
  assert.equal(historico.body.resumo.totalDisparos, 1);
  const invalido = await http('/admin/notificacoes/enviar', '{invalido', 'admin', 'POST', true);
  assert.equal(invalido.status, 400);
  assert.deepEqual(Object.keys(invalido.body), ['erro']);
  const vazio = await http('/admin/notificacoes/preview-destinatarios', {});
  assert.equal(vazio.status, 400);
});
