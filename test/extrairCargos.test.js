const { test, before, beforeEach, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { criarPdf } = require('./helpers/pdf');
const fetchOriginal = global.fetch;
const infoOriginal = console.info;
const errorOriginal = console.error;
const ambienteOriginal = Object.fromEntries(['GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_MODEL', 'ADMIN_EMAILS'].map(nome => [nome, process.env[nome]]));
let server;
let chamadas;
let respostas;
let logs;
const esperado = { orgao: 'Câmara Municipal', cargos: [{ nome: 'TÉCNICO LEGISLATIVO/ADMINISTRATIVA', nivel: 'Médio' }, { nome: 'Analista/Produção Multimídia', nivel: 'Superior' }] };

function resposta(dados = esperado, finishReason = 'STOP') {
  return { status: 200, corpo: { candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(dados) }] } }] } };
}

async function enviar(body, sequencia = [], token = 'admin') {
  respostas = [...sequencia];
  const res = await fetchOriginal('http://127.0.0.1:' + server.address().port + '/admin/extrair-cargos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

before(async () => {
  process.env.GEMINI_API_KEY = 'SEGREDO_CARGOS_TESTE';
  process.env.GEMINI_MODEL = 'gemini-3.8-flash';
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';
  process.env.ADMIN_EMAILS = 'admin@example.com';
  const firebase = require('../firebaseAdmin');
  firebase.obterAuth = () => ({ verifyIdToken: async token => ({ email: token === 'admin' ? 'admin@example.com' : 'aluno@example.com' }) });
  firebase.obterFirestore = () => ({ collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) }) });
  console.info = (...args) => logs.push(args);
  console.error = (...args) => logs.push(args);
  global.fetch = async (url, opcoes) => {
    chamadas.push({ url, conteudo: JSON.parse(opcoes.body), signal: opcoes.signal });
    const item = respostas.shift();
    assert.ok(item, 'Chamada inesperada ao Gemini');
    if (item.error) throw item.error;
    return { ok: item.status === 200, status: item.status, json: async () => item.corpo };
  };
  server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
});
beforeEach(() => { chamadas = []; respostas = []; logs = []; });
afterEach(() => {
  assert.equal(respostas.length, 0);
  assert.ok(!JSON.stringify(logs).includes('SEGREDO_CARGOS_TESTE'));
  for (const { conteudo } of chamadas) {
    for (const parametro of ['temperature', 'topP', 'topK', 'top_p', 'top_k']) {
      assert.ok(!Object.hasOwn(conteudo.generationConfig, parametro), parametro);
    }
  }
});
after(async () => {
  global.fetch = fetchOriginal;
  console.info = infoOriginal;
  console.error = errorOriginal;
  for (const [nome, valor] of Object.entries(ambienteOriginal)) {
    if (valor === undefined) delete process.env[nome];
    else process.env[nome] = valor;
  }
  if (server) await new Promise(resolve => server.close(resolve));
});

test('rota exige autenticação administrativa antes de consultar Gemini', async () => {
  assert.equal((await enviar({ textoEdital: 'Edital' }, [], null)).status, 401);
  assert.equal((await enviar({ textoEdital: 'Edital' }, [], 'aluno')).status, 403);
  assert.equal(chamadas.length, 0);
});

test('texto curto sem cargoAlvo retorna órgão, cargos com nomes exatos e metadados', async () => {
  const resultado = await enviar({ textoEdital: 'EDITAL Câmara Municipal\nTÉCNICO LEGISLATIVO/ADMINISTRATIVA' }, [resposta()]);
  assert.equal(resultado.status, 200);
  assert.deepEqual(resultado.body, { ...esperado, meta: { modelo: 'gemini-3.8-flash', totalCargos: 2, origemExtracao: 'texto', cargosIgnoradosSemConteudo: [] } });
  const pedido = chamadas[0].conteudo;
  assert.match(chamadas[0].url, /gemini-3\.8-flash:generateContent$/);
  assert.equal(JSON.parse(pedido.contents[0].parts[0].text).texto, 'EDITAL Câmara Municipal\nTÉCNICO LEGISLATIVO/ADMINISTRATIVA');
  assert.equal(pedido.generationConfig.maxOutputTokens, 8192);
  assert.ok(!Object.hasOwn(pedido.generationConfig, 'responseSchema'));
  assert.ok(!Object.hasOwn(pedido.generationConfig, 'thinkingConfig'));
});

test('aceita alias texto e deduplica cargos sem modificar capitalização ou especialidade', async () => {
  const cargos = [...esperado.cargos, { nome: ' técnico legislativo/administrativa ', nivel: 'Médio' }];
  assert.deepEqual((await enviar({ texto: 'Edital' }, [resposta({ ...esperado, cargos })])).body,
    { ...esperado, meta: { modelo: 'gemini-3.8-flash', totalCargos: 2, origemExtracao: 'texto', cargosIgnoradosSemConteudo: [] } });
});

test('valida presença, tipos, base64, assinatura e tamanho antes de chamar Gemini', async () => {
  for (const body of [{}, [], { textoEdital: '  ' }, { textoEdital: 7 }, { pdfBase64: 'invalido' }, { pdfBase64: Buffer.from('nao PDF').toString('base64') }]) {
    assert.equal((await enviar(body)).status, 400);
  }
  assert.equal((await enviar({ textoEdital: 'a'.repeat(3 * 1024 * 1024 + 1) })).status, 413);
  const pdfGrande = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3 * 1024 * 1024)]);
  assert.equal((await enviar({ pdfBase64: pdfGrande.toString('base64') })).status, 413);
  assert.equal(chamadas.length, 0);
});

test('PDF textual usa o extrator local e PDF escaneado mantém inlineData', async () => {
  const pdfTexto = criarPdf(['ORGAO PCPE\nCARGO Delegado\n' + 'Texto de apresentacao e cargos do concurso. '.repeat(30)]);
  assert.equal((await enviar({ pdfBase64: pdfTexto.toString('base64') }, [resposta()])).status, 200);
  assert.equal(chamadas[0].conteudo.contents[0].parts.length, 1);
  assert.match(JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto, /Delegado/);
  const pdfEscaneado = criarPdf([''], { imagem: true }).toString('base64');
  assert.equal((await enviar({ pdfBase64: pdfEscaneado }, [resposta()])).status, 200);
  assert.deepEqual(chamadas[1].conteudo.contents[0].parts[1], { inlineData: { mimeType: 'application/pdf', data: pdfEscaneado } });
});

test('recorte longo preserva introdução, quadro de vagas e cabeçalhos finais', async () => {
  const textoEdital = 'ORGAO INICIAL\n' + 'Regra administrativa sem dados de cargos.\n'.repeat(2000) +
    '\nQUADRO DE VAGAS\nAnalista Legislativo/Multimidia\n' +
    'Procedimento administrativo.\n'.repeat(1000) +
    '\nOBJETOS DE AVALIACAO\nTecnico Legislativo/Administrativa\n';
  assert.equal((await enviar({ textoEdital }, [resposta()])).status, 200);
  const recorte = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  assert.ok(recorte.length < textoEdital.length && recorte.length <= 45000);
  assert.match(recorte, /ORGAO INICIAL/);
  assert.match(recorte, /Analista Legislativo/);
  assert.match(recorte, /Tecnico Legislativo/);
});

test('nível desconhecido é vazio e conteúdo inválido ou truncado não é aceito', async () => {
  assert.deepEqual((await enviar({ textoEdital: 'Edital' }, [resposta({ orgao: '', cargos: [] })])).body,
    { orgao: '', cargos: [], meta: { modelo: 'gemini-3.8-flash', totalCargos: 0, origemExtracao: 'texto', cargosIgnoradosSemConteudo: [] } });
  assert.equal((await enviar({ textoEdital: 'Edital' }, [resposta({ orgao: '', cargos: [{ nome: 'Analista', nivel: '' }] })])).status, 200);
  assert.equal((await enviar({ textoEdital: 'Edital' }, [resposta({ orgao: '', cargos: [{ nome: 'Analista', nivel: 'inventado' }] })])).status, 502);
  assert.equal((await enviar({ textoEdital: 'Edital' }, [resposta(esperado, 'MAX_TOKENS')])).status, 502);
  assert.equal((await enviar({ textoEdital: 'Edital' }, [resposta(esperado, 'SAFETY')])).status, 422);
});

test('reutiliza tratamento de cota e timeout e rejeita 400 sem retry automático', async () => {
  assert.equal((await enviar({ textoEdital: 'Edital' }, [{ status: 429, corpo: { error: { message: 'Quota exceeded' } } }])).status, 429);
  assert.equal((await enviar({ textoEdital: 'Edital' }, [{ error: Object.assign(new Error('timeout'), { name: 'TimeoutError' }) }])).status, 504);
  const inicio = chamadas.length;
  const resultado = await enviar({ textoEdital: 'Edital' }, [{ status: 400, corpo: { error: { message: 'Request contains an invalid argument.' } } }]);
  assert.equal(resultado.status, 400);
  assert.equal(chamadas.length, inicio + 1);
  assert.equal(chamadas.at(-1).conteudo.generationConfig.thinkingConfig, undefined);
});


test('texto em uma única linha também respeita o teto de 45000 caracteres', async () => {
  const resultado = await enviar({ textoEdital: 'EDITAL ' + 'texto continuo '.repeat(10000) }, [resposta()]);
  assert.equal(resultado.status, 200);
  const recorte = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  assert.ok(recorte.length <= 45000);
});

test('JSON inválido e partes malformadas do Gemini retornam erro 502', async () => {
  for (const parts of [[{ text: 'JSON incompleto {' }], { text: 'objeto inesperado' }]) {
    assert.equal((await enviar({ textoEdital: 'Edital' }, [{
      status: 200, corpo: { candidates: [{ finishReason: 'STOP', content: { parts } }] },
    }])).status, 502);
  }
});
