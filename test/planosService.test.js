const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const firebase = require('../firebaseAdmin');
const planos = require('../planosService');

test('planos: defaults, configuração, assinaturas, receita e acesso dinâmico à IA', async t => {
  const authOriginal = firebase.obterAuth;
  const dbOriginal = firebase.obterFirestore;
  const fetchOriginal = global.fetch;
  const emailsOriginal = process.env.ADMIN_EMAILS;
  const apiKeyOriginal = process.env.GEMINI_API_KEY;
  process.env.ADMIN_EMAILS = 'dona@bizzu.com';
  process.env.GEMINI_API_KEY = 'teste';
  planos.invalidarCachePlanos();
  const colecoes = new Map([['usuarios', new Map()]]);
  const contadores = new Map();
  const obterColecao = nome => {
    if (!colecoes.has(nome)) colecoes.set(nome, new Map());
    return colecoes.get(nome);
  };
  const refDoc = (nome, id) => ({
    id,
    async get() { const dados = obterColecao(nome).get(id); return { id, exists: !!dados, data: () => dados }; },
    async set(dados, opcoes) { obterColecao(nome).set(id, opcoes?.merge ? { ...obterColecao(nome).get(id), ...dados } : dados); },
    collection(sub) { return { doc: dia => `${nome}/${id}/${sub}/${dia}` }; },
  });
  const db = {
    collection: nome => ({
      doc: id => refDoc(nome, id),
      get: async () => ({ docs: [...obterColecao(nome)].map(([id, dados]) => ({ id, data: () => dados })) }),
    }),
    runTransaction: async fn => fn({
      get: async ref => ({ exists: contadores.has(ref), data: () => ({ total: contadores.get(ref) }) }),
      set: (ref, dados) => contadores.set(ref, dados.total),
    }),
  };
  firebase.obterFirestore = () => db;
  firebase.obterAuth = () => ({ verifyIdToken: async token => ({ uid: token, email: token === 'dona' ? 'dona@bizzu.com' : `${token}@bizzu.com` }) });
  let chamadasGemini = 0;
  let resultadoGemini = { orgao: 'Prefeitura', dataProva: '', cargos: [{ nome: 'Analista', nivel: 'Superior' }] };
  global.fetch = async () => {
    chamadasGemini++;
    return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP',
      content: { parts: [{ text: JSON.stringify(resultadoGemini) }] } }] }) };
  };
  const server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    firebase.obterAuth = authOriginal;
    firebase.obterFirestore = dbOriginal;
    global.fetch = fetchOriginal;
    planos.invalidarCachePlanos();
    if (emailsOriginal === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = emailsOriginal;
    if (apiKeyOriginal === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = apiKeyOriginal;
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function req(metodo, rota, token, body) {
    const resposta = await fetchOriginal(base + rota, { method: metodo,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: resposta.status, body: await resposta.json(), headers: resposta.headers };
  }
  const configInicial = await req('GET', '/admin/planos/config', 'dona');
  assert.equal(configInicial.status, 200);
  assert.deepEqual(configInicial.body.free, planos.PADRAO.free);
  assert.deepEqual(configInicial.body.pro, planos.PADRAO.pro);
  assert.equal(configInicial.body.atualizadoEm, null);
  assert.equal((await req('GET', '/admin/planos/config', 'aluno')).status, 403);
  assert.equal((await req('PUT', '/admin/planos/config', 'dona', { free: { ...planos.PADRAO.free, precoMensal: -1 }, pro: planos.PADRAO.pro })).status, 400);
  assert.equal((await req('PUT', '/admin/planos/config', 'dona', { free: planos.PADRAO.free,
    pro: { ...planos.PADRAO.pro, limites: { ...planos.PADRAO.pro.limites, anexosPorMaterial: 5 } } })).status, 400);
  const configEditada = { free: { ...planos.PADRAO.free, limites: { ...planos.PADRAO.free.limites, iaListarCargosDia: 1 } },
    pro: { ...planos.PADRAO.pro, precoMensal: 31.5, limites: { ...planos.PADRAO.pro.limites, iaListarCargosDia: 1, iaExtrairCargoDia: 1 } } };
  assert.equal((await req('PUT', '/admin/planos/config', 'dona', configEditada)).status, 200);
  assert.equal((await req('GET', '/admin/planos/config', 'dona')).body.pro.precoMensal, 31.5);
  assert.equal(obterColecao('configuracoes').get('planos').atualizadoPor, 'dona@bizzu.com');
  const futuro = new Date(Date.now() + 3 * 86400000).toISOString();
  const passado = new Date(Date.now() - 86400000).toISOString();
  obterColecao('usuarios').set('aluno', { nome: 'Aluno', email: 'aluno@bizzu.com' });
  obterColecao('usuarios').set('pro2', { nome: 'Pro 2', email: 'pro2@bizzu.com', plano: 'pro', planoStatus: 'ativo' });
  obterColecao('usuarios').set('expirado', { nome: 'Expirado', plano: 'pro', planoStatus: 'ativo', planoExpiraEm: passado });
  assert.deepEqual(planos.resolverPlanoEfetivoUsuario(obterColecao('usuarios').get('expirado')),
    { planoEfetivo: 'free', expirado: true });
  assert.equal((await req('PATCH', '/admin/planos/usuarios/ausente', 'dona', { plano: 'pro' })).status, 404);
  assert.equal((await req('PATCH', '/admin/planos/usuarios/aluno', 'dona', { plano: 'pro', planoExpiraEm: '2026-99-99' })).status, 400);
  assert.equal((await req('PATCH', '/admin/planos/usuarios/aluno', 'dona', { plano: 'pro', planoExpiraEm: '2026-02-30T10:00:00Z' })).status, 400);
  const atualizado = await req('PATCH', '/admin/planos/usuarios/aluno', 'dona', {
    plano: 'pro', planoStatus: 'ativo', planoOrigem: 'pix', planoExpiraEm: futuro, planoObservacao: 'Pagamento manual',
  });
  assert.equal(atualizado.status, 200);
  assert.equal(atualizado.body.usuario.planoEfetivo, 'pro');
  assert.equal(atualizado.body.usuario.planoAtualizadoPor, 'dona@bizzu.com');
  const lista = await req('GET', '/admin/planos/usuarios', 'dona');
  assert.deepEqual(lista.body.resumo, { totalUsuarios: 3, totalProAtivos: 2, totalFree: 1,
    totalExpirados: 1, vencendoEm7Dias: 1, receitaMensalEstimada: 63 });
  const rotaCargos = '/usuarios/editais/ia/cargos';
  const rotaExtrair = '/usuarios/editais/ia/extrair-cargo';
  assert.equal((await req('POST', rotaCargos, 'expirado', { texto: 'Edital público' })).status, 200);
  const limiteFree = await req('POST', rotaCargos, 'expirado', { texto: 'Edital público' });
  assert.equal(limiteFree.status, 429);
  assert.equal(limiteFree.body.limite, 1);
  const bloqueado = await req('POST', rotaExtrair, 'expirado', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(bloqueado.status, 403);
  assert.equal(bloqueado.body.codigo, 'PLANO_RECURSO_BLOQUEADO');
  assert.equal(bloqueado.body.planoAtual, 'free');
  assert.equal((await req('POST', rotaCargos, 'aluno', { texto: 'Edital público' })).status, 200);
  assert.equal((await req('POST', rotaCargos, 'aluno', { texto: 'Edital público' })).status, 429);
  resultadoGemini = { cargoEncontrado: true, cargosDisponiveis: ['Analista'], orgao: 'Prefeitura',
    cargo: 'Analista', nivel: 'Superior', dataProva: '', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }] };
  assert.equal((await req('POST', rotaExtrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 200);
  const limitePro = await req('POST', rotaExtrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(limitePro.status, 429);
  assert.equal(limitePro.body.limite, 1);
  const ilimitado = { ...configEditada, pro: { ...configEditada.pro, limites: { ...configEditada.pro.limites, iaExtrairCargoDia: -1 } } };
  assert.equal((await req('PUT', '/admin/planos/config', 'dona', ilimitado)).status, 200);
  assert.equal((await req('POST', rotaExtrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 200);
  assert.equal(chamadasGemini, 4);
  const free = await req('PATCH', '/admin/planos/usuarios/aluno', 'dona', { plano: 'free' });
  assert.equal(free.status, 200);
  assert.equal(free.body.usuario.planoStatus, 'ativo');
  assert.equal(free.body.usuario.planoExpiraEm, null);
  assert.equal((await req('POST', rotaExtrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 403);
});
