const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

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
  firebase.obterAuth = () => ({ verifyIdToken: async (token, revoked) => {
    assert.ok(revoked === true || revoked === undefined);
    if (token === 'invalido') throw new Error('inválido');
    return { uid: token, email: token + '@example.com' };
  } });
  firebase.obterFirestore = () => ({
    collection: nome => {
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
  process.env.GEMINI_API_KEY = 'teste';
  process.env.ADMIN_EMAILS = 'admin@example.com';
  process.env.USER_AI_DAILY_LIMIT = '2';
  const app = require('../index');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    firebase.obterAuth = originalAuth;
    firebase.obterFirestore = originalDb;
    global.fetch = originalFetch;
    for (const key of ['GEMINI_API_KEY', 'ADMIN_EMAILS', 'USER_AI_DAILY_LIMIT']) {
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
  resultado = { orgao: 'Prefeitura', dataProva: '2027-03-21', cargos: [{ nome: 'Analista', nivel: 'Superior' }] };
  const primeira = await enviar(cargos, 'aluno');
  assert.equal(primeira.status, 200);
  assert.equal((await primeira.json()).dataProva, '2027-03-21');
  resultado = { cargoEncontrado: true, cargosDisponiveis: ['Analista'], orgao: 'Prefeitura', cargo: 'Analista',
    nivel: 'Superior', dataProva: '2027-03-21', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }] };
  const segunda = await enviar(extrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(segunda.status, 200);
  const dados = await segunda.json();
  assert.equal(dados.cargo, 'Analista');
  assert.deepEqual(dados.materias, resultado.materias);
  const bloqueada = await enviar(extrair, 'aluno', { texto: 'Edital público', cargoAlvo: 'Analista' });
  assert.equal(bloqueada.status, 429);
  assert.equal((await bloqueada.json()).codigo, 'USER_AI_DAILY_LIMIT');
  assert.ok(Number(bloqueada.headers.get('Retry-After')) > 0);
  assert.equal(chamadas, 2);
  assert.equal((await enviar(extrair, 'outro', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 200);
  process.env.USER_AI_DAILY_LIMIT = '0';
  assert.equal((await enviar(extrair, 'admin', { texto: 'Edital público', cargoAlvo: 'Analista' })).status, 200);
  assert.equal((await enviar('/admin/extrair-edital', 'aluno')).status, 403);
  process.env.USER_AI_DAILY_LIMIT = '1';
  const concorrentes = await Promise.all([enviar(extrair, 'concorrente', { texto: 'Edital', cargoAlvo: 'Analista' }),
    enviar(extrair, 'concorrente', { texto: 'Edital', cargoAlvo: 'Analista' })]);
  assert.deepEqual(concorrentes.map(r => r.status).sort(), [200, 429]);
  assert.equal((await enviar(extrair, 'array', { texto: 'Edital', cargoAlvo: ['Analista', 'Técnico'] })).status, 400);
});
