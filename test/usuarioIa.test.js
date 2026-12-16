const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const planos = require('../planosService');

function configTeste(limiteExtrair = 1) {
  return { free: planos.PADRAO.free, pro: { ...planos.PADRAO.pro,
    limites: { ...planos.PADRAO.pro.limites, iaExtrairCargoDia: limiteExtrair } } };
}

test('IA do usuário: autenticação, cota persistente, isolamento e contrato real', async t => {
  const firebase = require('../firebaseAdmin');
  const originalAuth = firebase.obterAuth;
  const originalDb = firebase.obterFirestore;
  const originalFetch = global.fetch;
  const ambiente = { ...process.env };
  const contadores = new Map();
  let chamadas = 0;
  let resultado;
  let transacoes = Promise.resolve();
  let config = configTeste(2);
  planos.invalidarCachePlanos();
  firebase.obterAuth = () => ({ verifyIdToken: async (token, revoked) => {
    assert.ok(revoked === true || revoked === undefined);
    if (token === 'invalido') throw new Error('inválido');
    return { uid: token, email: token + '@example.com' };
  } });
  firebase.obterFirestore = () => ({
    collection: nome => {
      if (nome === 'admins') return { doc: () => ({ get: async () => ({ exists: false }) }) };
      if (nome === 'usuarios') return { doc: () => ({ get: async () => ({ exists: true, data: () => ({ plano: 'pro', planoStatus: 'ativo' }) }) }) };
      if (nome === 'configuracoes') return { doc: () => ({ get: async () => ({ exists: true, data: () => config }) }) };
      assert.equal(nome, 'user_ai_usage', 'Nunca acessar catálogo ou dados pessoais');
      return { doc: uid => ({ collection: nome => {
        assert.equal(nome, 'dias');
        return { doc: dia => uid + '/' + dia };
      } }) };
    },
    runTransaction: fn => {
      const execucao = transacoes.then(() => fn({
        get: async ref => ({ exists: contadores.has(ref), data: () => ({ total: contadores.get(ref) }) }),
        set: (ref, dados) => contadores.set(ref, dados.total),
      }));
      transacoes = execucao.catch(() => {});
      return execucao;
    },
  });
  global.fetch = async () => {
    chamadas++;
    return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP',
      content: { parts: [{ text: JSON.stringify(resultado) }] } }] }) };
  };
  const originalWarn = console.warn;
  const avisos = [];
  console.warn = (...args) => avisos.push(args);
  process.env.GEMINI_API_KEY = 'teste';
  process.env.ADMIN_EMAILS = 'admin@example.com';
  process.env.USER_AI_DAILY_LIMIT = '2';
  delete process.env.USER_AI_CARGOS_DAILY_LIMIT;
  const app = require('../index');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    firebase.obterAuth = originalAuth;
    firebase.obterFirestore = originalDb;
    global.fetch = originalFetch;
    console.warn = originalWarn;
    for (const key of ['GEMINI_API_KEY', 'ADMIN_EMAILS', 'USER_AI_DAILY_LIMIT', 'USER_AI_CARGOS_DAILY_LIMIT']) {
      if (ambiente[key] === undefined) delete process.env[key]; else process.env[key] = ambiente[key];
    }
  });
  const enviar = (rota, token, body = { texto: 'Edital público com conteúdo programático' }) => originalFetch(
    `http://127.0.0.1:${server.address().port}${rota}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
  const cargos = '/usuarios/editais/ia/cargos';
  const extrair = '/usuarios/editais/ia/extrair-cargo';
  assert.equal((await enviar(cargos)).status, 401);
  assert.equal((await enviar(extrair, 'invalido')).status, 401);
  assert.equal(chamadas, 0);
  // /cargos usa cota separada (padrão 20/dia) e NÃO consome USER_AI_DAILY_LIMIT.
  resultado = { orgao: 'Prefeitura', dataProva: '2027-03-21', cargos: [{ nome: 'Analista', nivel: 'Superior' }] };
  const primeira = await enviar(cargos, 'aluno');
  assert.equal(primeira.status, 200);
  assert.equal((await primeira.json()).dataProva, '2027-03-21');
  // Com USER_AI_DAILY_LIMIT=2, o aluno ainda consegue 2 extrações completas em /extrair-cargo.
  resultado = { cargoEncontrado: true, cargosDisponiveis: ['Analista'], orgao: 'Prefeitura', cargo: 'Analista',
    nivel: 'Superior', dataProva: '2027-03-21', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }] };
  const segunda = await enviar(extrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(segunda.status, 200);
  const dados = await segunda.json();
  assert.equal(dados.cargo, 'Analista');
  assert.deepEqual(dados.materias, resultado.materias);
  assert.equal((await enviar(extrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 200);
  const bloqueada = await enviar(extrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(bloqueada.status, 429);
  assert.equal((await bloqueada.json()).codigo, 'USER_AI_DAILY_LIMIT');
  assert.ok(Number(bloqueada.headers.get('Retry-After')) > 0);
  assert.ok(avisos.some(([, detalhe]) =>
    detalhe?.uid === 'aluno' && detalhe?.etapa === 'extrair-cargo' &&
    detalhe?.limite === 2 && detalhe?.usado === 2 && detalhe?.adminBypass === false));
  assert.equal(chamadas, 3);
  // Mesmo com /extrair-cargo bloqueado, /cargos segue disponível na sua cota separada (20/dia).
  resultado = { orgao: 'Prefeitura', dataProva: '2027-03-21', cargos: [{ nome: 'Analista', nivel: 'Superior' }] };
  assert.equal((await enviar(cargos, 'aluno')).status, 200);
  // Testando teto separado de /cargos (padrão 20/dia): ao atingir 20 chamadas, a 21ª retorna 429.
  for (let i = 0; i < 18; i++) assert.equal((await enviar(cargos, 'aluno')).status, 200);
  const cargosBloqueado = await enviar(cargos, 'aluno');
  assert.equal(cargosBloqueado.status, 429);
  assert.equal((await cargosBloqueado.json()).limite, 20);
  assert.ok(avisos.some(([, detalhe]) =>
    detalhe?.uid === 'aluno' && detalhe?.etapa === 'cargos' &&
    detalhe?.limite === 20 && detalhe?.usado === 20 && detalhe?.adminBypass === false));
  resultado = { cargoEncontrado: true, cargosDisponiveis: ['Analista'], orgao: 'Prefeitura', cargo: 'Analista',
    nivel: 'Superior', dataProva: '2027-03-21', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }] };
  assert.equal((await enviar(extrair, 'outro', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 200);
  process.env.USER_AI_DAILY_LIMIT = '0';
  process.env.USER_AI_CARGOS_DAILY_LIMIT = '0';
  assert.equal((await enviar(extrair, 'admin', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 200);
  assert.equal((await enviar('/admin/extrair-edital', 'aluno')).status, 403);
  process.env.USER_AI_DAILY_LIMIT = '1';
  config = configTeste(1);
  planos.invalidarCachePlanos();
  const concorrentes = await Promise.all([enviar(extrair, 'concorrente', { texto: 'Edital', cargoAlvo: 'Analista' }),
    enviar(extrair, 'concorrente', { texto: 'Edital', cargoAlvo: 'Analista' })]);
  assert.deepEqual(concorrentes.map(r => r.status).sort(), [200, 429]);
  assert.equal((await enviar(extrair, 'array', { texto: 'Edital', cargoAlvo: ['Analista', 'Técnico'] })).status, 400);
});

test('IA do usuário: falhas 422/502/503/504 não descontam cota diária e 422 retorna mensagem clara', async t => {
  const { criarPdf } = require('./helpers/pdf');
  const firebase = require('../firebaseAdmin');
  const originalAuth = firebase.obterAuth;
  const originalDb = firebase.obterFirestore;
  const originalFetch = global.fetch;
  const ambiente = { ...process.env };
  const contadores = new Map();
  planos.invalidarCachePlanos();
  let respostas = [];
  let chamadas = [];
  firebase.obterAuth = () => ({ verifyIdToken: async token => ({ uid: token, email: token + '@example.com' }) });
  firebase.obterFirestore = () => ({
    collection: nome => nome === 'admins'
      ? { doc: () => ({ get: async () => ({ exists: false }) }) }
      : nome === 'usuarios' ? { doc: () => ({ get: async () => ({ exists: true, data: () => ({ plano: 'pro', planoStatus: 'ativo' }) }) }) }
      : nome === 'configuracoes' ? { doc: () => ({ get: async () => ({ exists: true, data: () => configTeste(1) }) }) }
      : { doc: uid => ({ collection: () => ({ doc: dia => uid + '/' + dia }) }) },
    runTransaction: async fn => fn({
      get: async ref => ({ exists: contadores.has(ref), data: () => ({ total: contadores.get(ref) }) }),
      set: (ref, dados) => contadores.set(ref, dados.total),
    }),
  });
  global.fetch = async (url, opcoes) => {
    chamadas.push({ modelo: url.match(/\/models\/([^:]+):/)?.[1], conteudo: JSON.parse(opcoes.body) });
    const item = respostas.shift();
    if (item instanceof Error) throw item;
    return {
      ok: item.status === 200,
      status: item.status,
      headers: new Headers(),
      json: async () => item.corpo,
    };
  };
  process.env.GEMINI_API_KEY = 'teste';
  process.env.GEMINI_MODEL = 'gemini-3.8-flash';
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
  process.env.USER_AI_DAILY_LIMIT = '1';
  const app = require('../index');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    firebase.obterAuth = originalAuth;
    firebase.obterFirestore = originalDb;
    global.fetch = originalFetch;
    for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_MODEL', 'USER_AI_DAILY_LIMIT']) {
      if (ambiente[key] === undefined) delete process.env[key]; else process.env[key] = ambiente[key];
    }
  });
  const enviar = (body, uid = 'aluno-cota') => originalFetch(
    `http://127.0.0.1:${server.address().port}/usuarios/editais/ia/extrair-cargo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + uid },
      body: JSON.stringify(body),
    });
  const resp = payload => ({
    status: 200,
    corpo: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(payload) }] } }] },
  });

  // 1) Falha 422 (cargo não encontrado) estorna cota e devolve erro/message amigáveis.
  respostas = [resp({ cargoEncontrado: false, cargosDisponiveis: ['Delegado'], orgao: 'PM', cargo: '', nivel: '', dataProva: '', materias: [] })];
  const r422 = await enviar({ texto: 'Edital PM', cargoAlvo: 'Médico' });
  assert.equal(r422.status, 422);
  const b422 = await r422.json();
  assert.equal(b422.codigo, 'CARGO_NAO_ENCONTRADO');
  assert.ok(b422.erro && b422.erro === b422.message);
  assert.equal(Array.from(contadores.values())[0], 0);

  // 2) Falha 502 (JSON inválido em ambos os modelos) estorna cota.
  respostas = [
    { status: 200, corpo: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{invalido' }] } }] } },
    { status: 200, corpo: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{invalido' }] } }] } },
  ];
  assert.equal((await enviar({ texto: 'Edital PM', cargoAlvo: 'Delegado' })).status, 502);
  assert.equal(Array.from(contadores.values())[0], 0);

  // 3) Falha 503 (ambos os modelos sobrecarregados) retorna 503 GEMINI_INDISPONIVEL e estorna cota.
  respostas = [
    { status: 503, corpo: { error: { message: 'Overloaded' } } },
    { status: 503, corpo: { error: { message: 'Overloaded' } } },
    { status: 503, corpo: { error: { message: 'Overloaded' } } },
    { status: 503, corpo: { error: { message: 'Overloaded' } } },
  ];
  const r503 = await enviar({ texto: 'Edital PM', cargoAlvo: 'Delegado' });
  assert.equal(r503.status, 503);
  const b503 = await r503.json();
  assert.equal(b503.codigo, 'GEMINI_INDISPONIVEL');
  assert.equal(b503.erro, 'O serviço de IA está temporariamente ocupado. Aguarde alguns segundos e tente novamente.');
  assert.equal(b503.message, b503.erro);
  assert.equal(Array.from(contadores.values())[0], 0);

  // 4) Falha 504 (timeout) estorna cota.
  const timeout = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
  respostas = [timeout];
  assert.equal((await enviar({ texto: 'Edital PM', cargoAlvo: 'Delegado' })).status, 504);
  assert.equal(Array.from(contadores.values())[0], 0);

  // 5) Após todas as falhas acima, o usuário ainda possui sua cota intacta e extrai via pdfBase64 com sucesso (200).
  chamadas = [];
  const pdfBase64 = criarPdf([
    'EDITAL PMPE QOM\n2º Tenente (Oficial da Polícia Militar QOM) Clínica Geral\n' +
    'CONTEÚDO PROGRAMÁTICO: Clínica Médica, Cardiologia, Pneumologia, Nefrologia, Endocrinologia. '.repeat(15),
  ]).toString('base64');
  respostas = [resp({
    cargoEncontrado: true,
    cargosDisponiveis: ['2° Tenente da PMPE/QOM/Clínica Geral', '2° Tenente da PMPE/QOM/Cirurgia Geral'],
    orgao: 'PMPE',
    cargo: '2° Tenente da PMPE/QOM/Clínica Geral',
    nivel: 'Superior',
    dataProva: '2027-02-21',
    materias: [{ nome: 'Clínica Médica', assuntos: ['Cardiologia', 'Pneumologia'] }],
  })];
  const sucesso = await enviar({ pdfBase64, cargoAlvo: '2º Tenente (Oficial da Polícia Militar QOM) Clínica Geral' });
  assert.equal(sucesso.status, 200);
  const dadosSucesso = await sucesso.json();
  assert.equal(dadosSucesso.meta.origemExtracao, 'pdf-texto');
  assert.equal(dadosSucesso.materias.length, 1);
  assert.equal(chamadas[0].conteudo.contents[0].parts.length, 1, 'PDF legível deve priorizar texto local sem inlineData');
  assert.equal(Array.from(contadores.values())[0], 1);

  // 6) Agora sim, tendo concluído 1 extração com sucesso (limite 1), a próxima é bloqueada com 429.
  assert.equal((await enviar({ texto: 'Edital PM', cargoAlvo: 'Delegado' })).status, 429);
});

test('IA do usuário: padrão 3.5-flash-lite -> 3.8-flash, 429 do Gemini vira 503 sem gastar cota e bypass admin case-insensitive', async t => {
  const firebase = require('../firebaseAdmin');
  const originalAuth = firebase.obterAuth;
  const originalDb = firebase.obterFirestore;
  const originalFetch = global.fetch;
  const originalWarn = console.warn;
  const originalError = console.error;
  const ambiente = { ...process.env };
  const contadores = new Map();
  planos.invalidarCachePlanos();
  let respostas = [];
  let chamadas = [];

  console.warn = () => {};
  console.error = () => {};
  firebase.obterAuth = () => ({
    verifyIdToken: async token => {
      if (token === 'admin-maiusculo') return { uid: 'adm-1', email: '  ADMIN@Example.COM ', email_verified: false };
      return { uid: token, email: token + '@example.com' };
    },
  });
  firebase.obterFirestore = () => ({
    collection: nome => nome === 'admins'
      ? { doc: () => ({ get: async () => ({ exists: false }) }) }
      : nome === 'usuarios' ? { doc: () => ({ get: async () => ({ exists: true, data: () => ({ plano: 'pro', planoStatus: 'ativo' }) }) }) }
      : nome === 'configuracoes' ? { doc: () => ({ get: async () => ({ exists: true, data: () => configTeste(1) }) }) }
      : { doc: uid => ({ collection: () => ({ doc: dia => uid + '/' + dia }) }) },
    runTransaction: async fn => fn({
      get: async ref => ({ exists: contadores.has(ref), data: () => ({ total: contadores.get(ref) }) }),
      set: (ref, dados) => contadores.set(ref, dados.total),
    }),
  });
  global.fetch = async (url, opcoes) => {
    chamadas.push({ modelo: url.match(/\/models\/([^:]+):/)?.[1], conteudo: JSON.parse(opcoes.body) });
    const item = respostas.shift();
    return {
      ok: item.status === 200,
      status: item.status,
      headers: new Headers(),
      json: async () => item.corpo,
    };
  };

  process.env.GEMINI_API_KEY = 'teste';
  delete process.env.USER_AI_GEMINI_MODEL;
  delete process.env.USER_AI_GEMINI_FALLBACK_MODEL;
  process.env.ADMIN_EMAILS = '  outro@example.com ,  admin@example.com  ';
  process.env.USER_AI_DAILY_LIMIT = '1';

  const app = require('../index');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    firebase.obterAuth = originalAuth;
    firebase.obterFirestore = originalDb;
    global.fetch = originalFetch;
    console.warn = originalWarn;
    console.error = originalError;
    for (const key of ['GEMINI_API_KEY', 'USER_AI_GEMINI_MODEL', 'USER_AI_GEMINI_FALLBACK_MODEL', 'ADMIN_EMAILS', 'USER_AI_DAILY_LIMIT', 'USER_AI_CARGOS_DAILY_LIMIT']) {
      if (ambiente[key] === undefined) delete process.env[key]; else process.env[key] = ambiente[key];
    }
  });

  const enviar = (rota, token, body) => originalFetch(
    `http://127.0.0.1:${server.address().port}${rota}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
  const resp = payload => ({
    status: 200,
    corpo: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(payload) }] } }] },
  });

  // 1) 429 do Google Gemini em ambos os modelos vira HTTP 503 GEMINI_INDISPONIVEL e estorna a cota.
  respostas = [
    { status: 429, corpo: { error: { message: 'Quota exceeded' } } },
    { status: 429, corpo: { error: { message: 'Quota exceeded' } } },
  ];
  const rGemini429 = await enviar('/usuarios/editais/ia/cargos', 'aluno-1', { texto: 'Edital público' });
  assert.equal(rGemini429.status, 503);
  const bGemini429 = await rGemini429.json();
  assert.equal(bGemini429.codigo, 'GEMINI_INDISPONIVEL');
  assert.equal(bGemini429.erro, 'O serviço de IA está temporariamente ocupado. Aguarde alguns segundos e tente novamente.');
  assert.equal(bGemini429.message, bGemini429.erro);
  assert.deepEqual(chamadas.map(c => c.modelo), ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  assert.equal(Array.from(contadores.values())[0], 0);

  // 2) Fallback 3.5-flash-lite (429) -> 3.8-flash (200) recupera com sucesso na rota extrair-cargo.
  chamadas = [];
  respostas = [
    { status: 429, corpo: { error: { message: 'Rate limit' } } },
    resp({
      cargoEncontrado: true, cargosDisponiveis: ['Analista'], orgao: 'Prefeitura', cargo: 'Analista',
      nivel: 'Superior', dataProva: '2027-03-21', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }],
    }),
  ];
  const ok = await enviar('/usuarios/editais/ia/extrair-cargo', 'aluno-1', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(ok.status, 200);
  const bOk = await ok.json();
  assert.equal(bOk.meta.modelo, 'gemini-3.8-flash');
  assert.deepEqual(chamadas.map(c => c.modelo), ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  const chaveExtracao = Array.from(contadores.keys()).find(k => !k.endsWith('_cargos'));
  assert.equal(contadores.get(chaveExtracao), 1);

  // 3) Bypass de admin case-insensitive e independente de email_verified, em /cargos e /extrair-cargo mesmo com limites 0.
  process.env.USER_AI_DAILY_LIMIT = '0';
  process.env.USER_AI_CARGOS_DAILY_LIMIT = '0';
  chamadas = [];
  respostas = [
    resp({ orgao: 'Prefeitura', dataProva: '', cargos: [{ nome: 'Analista', nivel: 'Superior' }] }),
    resp({
      cargoEncontrado: true, cargosDisponiveis: ['Analista'], orgao: 'Prefeitura', cargo: 'Analista',
      nivel: 'Superior', dataProva: '', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }],
    }),
  ];
  const okAdminCargos = await enviar('/usuarios/editais/ia/cargos', 'admin-maiusculo', { texto: 'Edital público' });
  assert.equal(okAdminCargos.status, 200);
  const okAdminExtrair = await enviar('/usuarios/editais/ia/extrair-cargo', 'admin-maiusculo', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(okAdminExtrair.status, 200);
  assert.deepEqual(chamadas.map(c => c.modelo), ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
});
