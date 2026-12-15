const { test, before, beforeEach, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { criarPdf } = require('./helpers/pdf');

const fetchOriginal = global.fetch;
const infoOriginal = console.info;
const errorOriginal = console.error;
const variaveis = ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_MODEL', 'ADMIN_EMAILS'];
const ambienteOriginal = Object.fromEntries(variaveis.map(nome => [nome, process.env[nome]]));
const dados = {
  cargoEncontrado: true,
  cargosDisponiveis: ['01 - DELEGADO'],
  orgao: 'PC-PE',
  cargo: 'Delegado',
  nivel: 'Superior',
  dataProva: '',
  materias: [{ nome: 'Direito Penal', assuntos: ['Crimes - Conceitos', 'Crimes - Classificacao'] }],
};
let server;
let respostas;
let chamadas;
let logs;

function resposta(finishReason = 'STOP', resultado = dados) {
  return {
    status: 200,
    corpo: {
      usageMetadata: { promptTokenCount: 10000, candidatesTokenCount: 5000, thoughtsTokenCount: 1024 },
      candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(resultado) }] } }],
    },
  };
}

function conferirRegrasFidelidade(prompt) {
  for (const trecho of [
    '100% das disciplinas listadas no conteúdo programático do cargoAlvo',
    'prova discursiva, redação ou etapa complementar',
    'Atualidades (somente para a prova discursiva)',
    'Preserve integralmente o conteúdo entre parênteses',
    'especificações técnicas, subconceitos, manuais, normas, leis, artigos, enumerações técnicas e listas de exemplos',
    '(posição, dispersão, assimetria e curtose)',
    '(conforme Manual de Redação da Presidência da República)',
    'números de leis, artigos e incisos',
    'Ajuste apenas conectivos e pontuação ou quebre blocos longos em itens objetivos',
    'Nunca resuma, omita matérias, funda tópicos perdendo termos ou apague detalhamentos entre parênteses',
    'datas diferentes por cargo',
    'dataProva estritamente a data correspondente ao cargoAlvo',
    'sem aproveitar a data de outro cargo',
  ]) {
    assert.ok(prompt.includes(trecho), 'Instrução de fidelidade ausente no prompt: ' + trecho);
  }
}

async function enviar(sequencia, body = { texto: 'Edital publico', cargoAlvo: 'Delegado' }) {
  respostas = sequencia;
  const res = await fetchOriginal('http://127.0.0.1:' + server.address().port + '/admin/extrair-edital', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin' },
    body: JSON.stringify(body),
  });
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  return { status: res.status, body: await res.json() };
}

before(async () => {
  process.env.GEMINI_API_KEY = 'CHAVE_SECRETA_DE_TESTE';
  process.env.GEMINI_MODEL = 'gemini-3.8-flash';
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';
  process.env.ADMIN_EMAILS = 'admin@example.com';
  const firebase = require('../firebaseAdmin');
  firebase.obterAuth = () => ({ verifyIdToken: async () => ({ email: 'admin@example.com' }) });
  firebase.obterFirestore = () => ({ collection: () => ({ get: async () => ({ docs: [] }) }) });
  console.info = (...args) => logs.push(args);
  console.error = (...args) => logs.push(args);
  global.fetch = async (url, opcoes) => {
    assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
    chamadas.push({ modelo: url.match(/\/models\/([^:]+):/)?.[1], conteudo: JSON.parse(opcoes.body), signal: opcoes.signal });
    const item = respostas.shift();
    assert.ok(item, 'Chamada adicional inesperada ao Gemini');
    return { ok: item.status === 200, status: item.status, headers: new Headers(item.headers), json: async () => item.corpo };
  };
  server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
});

beforeEach(() => {
  respostas = [];
  chamadas = [];
  logs = [];
});

afterEach(() => {
  assert.equal(respostas.length, 0);
  assert.ok(!JSON.stringify(logs).includes('CHAVE_SECRETA_DE_TESTE'));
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
  for (const nome of variaveis) {
    if (ambienteOriginal[nome] === undefined) delete process.env[nome];
    else process.env[nome] = ambienteOriginal[nome];
  }
  if (server) await new Promise(resolve => server.close(resolve));
});

test('texto retorna o contrato de sucesso com origemExtracao e checklist completo', async () => {
  const resultado = await enviar([resposta()]);
  assert.equal(resultado.status, 200);
  assert.deepEqual(Object.keys(resultado.body), ['orgao', 'cargo', 'nivel', 'dataProva', 'materias', 'avisosCompletude', 'meta']);
  assert.deepEqual(resultado.body.meta, {
    modelo: 'gemini-3.8-flash', totalMaterias: 1, totalAssuntos: 2, origemExtracao: 'texto',
  });
  assert.deepEqual(resultado.body.materias, dados.materias);
  const config = chamadas[0].conteudo.generationConfig;
  assert.equal(config.maxOutputTokens, 32768);
  assert.ok(!Object.hasOwn(config, 'temperature'));
  assert.equal(config.responseMimeType, 'application/json');
  assert.ok(config.responseSchema);
  assert.equal(config.thinkingConfig.thinkingBudget, 1024);
  assert.match(chamadas[0].conteudo.systemInstruction.parts[0].text, /cobertura integral/);
  conferirRegrasFidelidade(chamadas[0].conteudo.systemInstruction.parts[0].text);
  assert.ok(logs.some(([, detalhe]) => detalhe?.origemExtracao === 'texto'));
});

test('modelo padrão 3.8 usa 3.5 Flash-Lite após 404 e registra o modelo que respondeu', async () => {
  const anterior = process.env.GEMINI_MODEL;
  const fallbackAnterior = process.env.GEMINI_FALLBACK_MODEL;
  delete process.env.GEMINI_MODEL;
  delete process.env.GEMINI_FALLBACK_MODEL;
  try {
    const resultado = await enviar([{ status: 404, corpo: { error: { message: 'Model not found' } } }, resposta()]);
    assert.equal(resultado.status, 200);
    assert.deepEqual(chamadas.map(chamada => chamada.modelo), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.equal(resultado.body.meta.modelo, 'gemini-3.5-flash-lite');
    assert.ok(logs.some(entrada => entrada[0] === 'Gemini: modelo que respondeu.' &&
      entrada[1]?.modelo === 'gemini-3.5-flash-lite'));
  } finally {
    process.env.GEMINI_MODEL = anterior;
    process.env.GEMINI_FALLBACK_MODEL = fallbackAnterior;
  }
});

test('fallback configurado cobre cota e não é usado para erro de conteúdo', async () => {
  process.env.GEMINI_MODEL = 'modelo-principal';
  process.env.GEMINI_FALLBACK_MODEL = 'modelo-reserva';
  try {
    const sucesso = await enviar([{ status: 429, corpo: { error: { message: 'Quota exceeded' } } }, resposta()]);
    assert.equal(sucesso.status, 200);
    assert.deepEqual(chamadas.map(chamada => chamada.modelo), ['modelo-principal', 'modelo-reserva']);
    assert.equal(sucesso.body.meta.modelo, 'modelo-reserva');
    chamadas = [];
    const erro = await enviar([{ status: 400, corpo: { error: { message: 'Bad content' } } }]);
    assert.equal(erro.status, 400);
    assert.deepEqual(chamadas.map(chamada => chamada.modelo), ['modelo-principal']);
  } finally {
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';
  }
});

test('503 persistente no 3.8 aciona 3.5 Flash-Lite após o retry existente', async () => {
  process.env.GEMINI_MODEL = 'gemini-3.8-flash';
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
  try {
    const resultado = await enviar([
      { status: 503, corpo: { error: { message: 'Overloaded' } } },
      { status: 503, corpo: { error: { message: 'Overloaded' } } },
      resposta(),
    ]);
    assert.equal(resultado.status, 200);
    assert.deepEqual(chamadas.map(chamada => chamada.modelo),
      ['gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.equal(resultado.body.meta.modelo, 'gemini-3.5-flash-lite');
  } finally {
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';
  }
});

test('solicitarComFallback faz retry 503 no principal e no fallback com backoff injetável e log estruturado', async () => {
  const { extrairEdital } = require('../geminiService');
  const avisos = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => avisos.push(args);
  const esperas = [];
  const aguardarFake = async ms => { esperas.push(ms); };
  try {
    respostas = [
      { status: 503, corpo: { error: { message: 'Overloaded 1' } } },
      { status: 503, corpo: { error: { message: 'Overloaded 2' } } },
      { status: 503, corpo: { error: { message: 'Overloaded fallback 1' } } },
      resposta(),
    ];
    const resultado = await extrairEdital(
      { texto: 'Edital PM', cargoAlvo: 'Delegado' },
      {
        modeloPrincipal: 'gemini-3.5-flash-lite',
        modeloFallback: 'gemini-3.8-flash',
        aguardar: aguardarFake,
        etapa: 'usuario-extrair-cargo',
      },
    );
    assert.equal(resultado.meta.modelo, 'gemini-3.8-flash');
    assert.deepEqual(chamadas.map(c => c.modelo), [
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-3.8-flash',
    ]);
    assert.deepEqual(esperas, [2000, 2500]);
    assert.ok(avisos.some(([, d]) => d?.etapa === 'usuario-extrair-cargo' && d?.statusGemini === 503 && d?.proximoPasso === 'retry_mesmo_modelo'));
    assert.ok(avisos.some(([, d]) => d?.etapa === 'usuario-extrair-cargo' && d?.statusGemini === 503 && d?.proximoPasso === 'fallback:gemini-3.8-flash'));
    assert.ok(avisos.some(([, d]) => d?.etapa === 'usuario-extrair-cargo' && d?.statusGemini === 503 && d?.proximoPasso === 'retry_fallback'));
  } finally {
    console.warn = warnOriginal;
  }
});

test('divide blocos longos e listas de leis sem separar artigos da mesma norma', async () => {
  const textoLongo = 'Princípios gerais do processo administrativo e sua aplicação aos atos da Administração Pública. ' +
    'Competência administrativa, delegação e avocação em diferentes órgãos e entidades. ' +
    'Motivação, finalidade e forma dos atos administrativos no exercício da função pública. ' +
    'Controle interno e externo dos atos administrativos em cada etapa do procedimento.';
  const resultado = await enviar([resposta('STOP', { ...dados, materias: [{
    nome: 'Direito Administrativo', assuntos: [
      textoLongo,
      'Lei nº 14.133/2021 - Nova Lei de Licitações; Decreto nº 10.024/2019 - Pregão eletrônico; Lei nº 8.112/1990 (arts. 1º; 2º e incisos I a IV)',
      '1.', 'Página 3 de 20',
    ],
  }] })]);
  assert.equal(resultado.status, 200);
  const assuntos = resultado.body.materias[0].assuntos;
  assert.equal(assuntos.length, 7);
  assert.equal(assuntos[0], 'Princípios gerais do processo administrativo e sua aplicação aos atos da Administração Pública.');
  assert.ok(assuntos.includes('Lei nº 14.133/2021 - Nova Lei de Licitações'));
  assert.ok(assuntos.includes('Lei nº 8.112/1990 (arts. 1º; 2º e incisos I a IV)'));
  assert.equal(resultado.body.meta.totalAssuntos, 7);
});

test('PDF textual inteiro é extraído no Node e combinado ao texto colado', async () => {
  const pdf = criarPdf([
    'ORGAO PCPE\n' + 'Conteudo relevante para o plano de estudos. '.repeat(20),
    'ANEXO II - CONTEUDO PROGRAMATICO\nUltima disciplina\n' + 'Assuntos especificos. '.repeat(20),
  ]);
  const resultado = await enviar([resposta('RECITATION'), resposta()], {
    texto: 'Contexto adicional do admin', pdfBase64: pdf.toString('base64'), cargoAlvo: 'Delegado',
  });
  assert.equal(resultado.status, 200);
  assert.equal(resultado.body.meta.origemExtracao, 'pdf-texto');
  const parts = chamadas[0].conteudo.contents[0].parts;
  assert.equal(parts.length, 1);
  assert.deepEqual(chamadas[1].conteudo.contents, chamadas[0].conteudo.contents);
  const texto = JSON.parse(parts[0].text).texto;
  assert.match(texto, /Contexto adicional do admin/);
  assert.match(texto, /ORGAO PCPE/);
  assert.match(texto, /Ultima disciplina/);
  assert.ok(logs.some(([, detalhe]) => detalhe?.origemExtracao === 'pdf-texto'));
});

test('PDF com imagem e PDF corrompido mantêm envio inlineData', async () => {
  for (const pdf of [criarPdf([''], { imagem: true }), Buffer.from('%PDF-1.7\narquivo corrompido')]) {
    const pdfBase64 = pdf.toString('base64');
    const resultado = await enviar([resposta()], { pdfBase64, cargoAlvo: 'Delegado' });
    assert.equal(resultado.status, 200);
    assert.equal(resultado.body.meta.origemExtracao, 'pdf-binario');
    assert.deepEqual(chamadas.at(-1).conteudo.contents[0].parts[1], {
      inlineData: { mimeType: 'application/pdf', data: pdfBase64 },
    });
  }
});

test('RECITATION repete sem temperatura e com instrução de normalização e mesmo documento', async () => {
  const resultado = await enviar([resposta('RECITATION'), resposta()]);
  assert.equal(resultado.status, 200);
  assert.equal(chamadas.length, 2);
  const [primeira, segunda] = chamadas;
  assert.ok(!Object.hasOwn(primeira.conteudo.generationConfig, 'temperature'));
  assert.ok(!Object.hasOwn(segunda.conteudo.generationConfig, 'temperature'));
  assert.equal(segunda.conteudo.generationConfig.maxOutputTokens, 32768);
  assert.equal(primeira.signal, segunda.signal);
  assert.deepEqual(segunda.conteudo.contents, primeira.conteudo.contents);
  assert.equal(segunda.conteudo.systemInstruction.parts.length, 2);
  assert.match(segunda.conteudo.systemInstruction.parts[1].text, /documento público fornecido pelo usuário/);
  assert.match(segunda.conteudo.systemInstruction.parts[1].text, /nomes de leis, artigos, conceitos e subitens/);
  conferirRegrasFidelidade(primeira.conteudo.systemInstruction.parts[0].text);
  conferirRegrasFidelidade(segunda.conteudo.systemInstruction.parts[1].text);
});

test('sucesso direto e retry conservam disciplinas discursivas, parênteses e data do cargo', async () => {
  const resultadoModelo = {
    ...dados,
    dataProva: '2027-12-20',
    materias: [
      { nome: 'Estatística', assuntos: ['Medidas (posição, dispersão, assimetria e curtose)'] },
      {
        nome: 'Língua Portuguesa',
        assuntos: ['Redação oficial (conforme Manual de Redação da Presidência da República)'],
      },
      {
        nome: 'Atualidades (somente para a prova discursiva)',
        assuntos: ['Contexto nacional (economia, política e sociedade)'],
      },
      {
        nome: 'Legislação',
        assuntos: ['Lei nº 14.133/2021 (arts. 1º a 5º e 11, incisos I a IV)'],
      },
    ],
  };
  for (const retry of [false, true]) {
    const sequencia = retry
      ? [resposta('RECITATION'), resposta('STOP', resultadoModelo)]
      : [resposta('STOP', resultadoModelo)];
    const resultado = await enviar(sequencia, {
      cargoAlvo: 'Delegado',
      texto: 'Cronograma. Delegado: prova em 20/12/2027. Escrivão: prova em 21/12/2027.\n' +
        resultadoModelo.materias.map(materia => materia.nome + '\n' + materia.assuntos.join('\n')).join('\n'),
    });
    assert.equal(resultado.status, 200);
    assert.deepEqual(Object.keys(resultado.body), ['orgao', 'cargo', 'nivel', 'dataProva', 'materias', 'avisosCompletude', 'meta']);
    assert.deepEqual(resultado.body.materias, resultadoModelo.materias);
    assert.equal(resultado.body.dataProva, '2027-12-20');
    assert.deepEqual(resultado.body.meta, {
      modelo: 'gemini-3.8-flash', totalMaterias: 4, totalAssuntos: 4, origemExtracao: 'texto',
    });
  }
});

test('RECITATION repetido retorna a mensagem específica e diagnósticos', async () => {
  const resultado = await enviar([resposta('RECITATION'), resposta('RECITATION')]);
  assert.deepEqual(resultado, {
    status: 502,
    body: { erro: 'O filtro anti-cópia (RECITATION) do Gemini bloqueou a resposta literal deste edital. Tente novamente ou teste com o modelo principal.' },
  });
  assert.equal(chamadas.length, 2);
  const erro = logs.find(([, detalhe]) => detalhe?.code === 'RECITATION');
  const diagnostico = JSON.parse(erro[1].detalhes);
  assert.equal(diagnostico.finishReason, 'RECITATION');
  assert.equal(diagnostico.origemExtracao, 'texto');
  assert.equal(diagnostico.usageMetadata.thoughtsTokenCount, 1024);
});

test('fallback thinkingConfig e retry RECITATION compõem no máximo três chamadas', async () => {
  const resultado = await enviar([
    { status: 400, corpo: { error: { message: 'thinkingConfig is not supported' } } },
    resposta('RECITATION'),
    resposta(),
  ]);
  assert.equal(resultado.status, 200);
  assert.equal(chamadas.length, 3);
  assert.ok(!Object.hasOwn(chamadas[1].conteudo.generationConfig, 'thinkingConfig'));
  assert.ok(!Object.hasOwn(chamadas[2].conteudo.generationConfig, 'thinkingConfig'));
  assert.ok(!Object.hasOwn(chamadas[2].conteudo.generationConfig, 'temperature'));
  assert.equal(chamadas[0].signal, chamadas[2].signal);
});

test('retry mantém PDF binário quando a extração local é insuficiente', async () => {
  const pdfBase64 = criarPdf([''], { imagem: true }).toString('base64');
  const resultado = await enviar([resposta('RECITATION'), resposta()], { pdfBase64, cargoAlvo: 'Delegado' });
  assert.equal(resultado.status, 200);
  assert.equal(resultado.body.meta.origemExtracao, 'pdf-binario');
  assert.deepEqual(chamadas[0].conteudo.contents, chamadas[1].conteudo.contents);
  assert.equal(chamadas[1].conteudo.contents[0].parts[1].inlineData.data, pdfBase64);
});

test('cargo ausente mantém exatamente o erro estruturado existente', async () => {
  const resultado = await enviar([resposta('STOP', {
    ...dados, cargoEncontrado: false, cargosDisponiveis: ['02 - PROCURADOR', '01 - DELEGADO'],
  })], { texto: 'Edital', cargoAlvo: 'Medico' });
  assert.deepEqual(resultado, {
    status: 422,
    body: {
      erro: 'O cargo informado não foi encontrado de forma exata neste edital.',
      codigo: 'CARGO_NAO_ENCONTRADO', cargosDisponiveis: ['Delegado', 'Procurador'],
    },
  });
});

test('RECITATION seguido de cota excedida retorna erro de cota', async () => {
  const resultado = await enviar([
    resposta('RECITATION'), { status: 429, corpo: { error: { message: 'Quota exceeded' } } },
  ]);
  assert.equal(resultado.status, 429);
  assert.equal(resultado.body.codigo, 'GEMINI_COTA_EXCEDIDA');
  assert.equal(resultado.body.retryAfterSegundos, 60);
  assert.equal(chamadas.length, 2);
});

test('outros motivos de interrupção não acionam o retry RECITATION', async () => {
  for (const [motivo, status] of [['MAX_TOKENS', 502], ['SAFETY', 422], ['OTHER', 502]]) {
    const inicio = chamadas.length;
    const resultado = await enviar([resposta(motivo)]);
    assert.equal(resultado.status, status);
    assert.equal(chamadas.length, inicio + 1);
  }
});

test('bloqueio do prompt e JSON inválido preservam os erros sem retry', async () => {
  const bloqueio = resposta('RECITATION');
  bloqueio.corpo.promptFeedback = { blockReason: 'SAFETY' };
  assert.equal((await enviar([bloqueio])).status, 422);
  const invalido = resposta();
  invalido.corpo.candidates[0].content.parts[0].text = '{"orgao":';
  assert.equal((await enviar([invalido])).status, 502);
  assert.equal(chamadas.length, 2);
});


test('extrairCargos envia configuração simples, parts preenchidos e normaliza níveis ausentes', async () => {
  respostas = [resposta('STOP', {
    orgao: 'Orgao publico',
    cargos: [
      { nome: 'Cargo A', nivel: null },
      { nome: 'Cargo B' },
      { nome: 'Cargo C', nivel: 'Não informado' },
      { nome: 'Cargo D', nivel: 'Superior' },
      { nome: 'Cargo E', nivel: '' },
    ],
  })];
  const resultado = await require('../geminiService').extrairCargos({ textoEdital: 'Edital com cargos A, B, C, D e E.' });
  const pedido = chamadas[0].conteudo;
  assert.deepEqual(pedido.generationConfig, {
    responseMimeType: 'application/json', maxOutputTokens: 8192,
  });
  assert.ok(!Object.hasOwn(pedido.generationConfig, 'responseSchema'));
  assert.ok(!Object.hasOwn(pedido.generationConfig, 'thinkingConfig'));
  assert.equal(pedido.contents[0].role, 'user');
  assert.ok(pedido.systemInstruction.parts.every(part => part.text.trim()));
  assert.ok(pedido.contents[0].parts.every(part => part.text?.trim() || part.inlineData?.data));
  assert.deepEqual(resultado.cargos.map(item => item.nivel), ['', '', '', 'Superior', '']);
  assert.deepEqual(Object.keys(resultado), ['orgao', 'cargos', 'meta']);
  assert.deepEqual(resultado.meta, { modelo: 'gemini-3.8-flash', totalCargos: 5, origemExtracao: 'texto', cargosIgnoradosSemConteudo: [] });
});


test('extrairCargos aceita JSON normal e cercas markdown e deduplica cargos', async () => {
  const dadosCargos = {
    orgao: 'PCPE', cargos: [{ nome: 'Delegado', nivel: null }, { nome: ' delegado ', nivel: 'Superior' }],
  };
  const cerca = String.fromCharCode(96).repeat(3);
  for (const textoResposta of [JSON.stringify(dadosCargos), cerca + 'json\n' + JSON.stringify(dadosCargos) + '\n' + cerca]) {
    const item = resposta('STOP', dadosCargos);
    item.corpo.candidates[0].content.parts[0].text = textoResposta;
    respostas = [item];
    const resultado = await require('../geminiService').extrairCargos({ textoEdital: 'PCPE - Delegado' });
    assert.deepEqual(resultado.cargos, [{ nome: 'Delegado', nivel: 'Superior' }]);
  }
});

test('PDF com data URI e quebras de linha usa base64 limpo nas duas extrações', async () => {
  const pdf = criarPdf([''], { imagem: true }).toString('base64');
  const pdfBase64 = '  data:application/pdf;base64,\n' + pdf.match(/.{1,60}/g).join(' \r\n') + '  ';
  respostas = [resposta('STOP', { orgao: 'PCPE', cargos: [{ nome: 'Delegado', nivel: '' }] })];
  await require('../geminiService').extrairCargos({ pdfBase64 });
  const parts = chamadas[0].conteudo.contents[0].parts;
  assert.equal(parts[1].inlineData.data, pdf);
  assert.equal(parts[1].inlineData.mimeType, 'application/pdf');
  assert.ok(JSON.parse(parts[0].text).texto.trim());
  assert.ok(parts.every(part => part.text?.trim() || part.inlineData?.data));
  const resultado = await enviar([resposta()], { pdfBase64, cargoAlvo: 'Delegado' });
  assert.equal(resultado.status, 200);
  assert.equal(chamadas[1].conteudo.contents[0].parts[1].inlineData.data, pdf);
});

test('erro 400 registra somente metadados seguros da requisição de cargos', async () => {
  respostas = [{ status: 400, corpo: { error: { status: 'INVALID_ARGUMENT', message: 'DOCUMENTO_PRIVADO_TESTE' } } }];
  await assert.rejects(require('../geminiService').extrairCargos({ textoEdital: 'DOCUMENTO_PRIVADO_TESTE' }), error => error.status === 400);
  const log = logs.find(([mensagem]) => mensagem === 'Requisição de cargos rejeitada pelo Gemini:');
  assert.ok(log);
  assert.deepEqual(Object.keys(log[1]), [
    'modelo', 'origemExtracao', 'totalParts', 'tiposParts', 'tamanhosParts', 'generationConfigKeys', 'statusGemini',
  ]);
  assert.equal(log[1].statusGemini, 400);
  assert.deepEqual(log[1].tiposParts, ['text']);
  assert.ok(log[1].tamanhosParts[0] > 0);
  assert.ok(!JSON.stringify(logs).includes('DOCUMENTO_PRIVADO_TESTE'));
});


test('extrairCargos deduplica caixa, acentos e espaços sem fundir corporações ou especialidades', async () => {
  respostas = [resposta('STOP', {
    orgao: 'PM e CBM',
    cargos: [
      { nome: 'Soldado da Polícia Militar', nivel: 'Médio' },
      { nome: ' soldado  da policia militar ', nivel: 'Médio' },
      { nome: 'Soldado do Corpo de Bombeiros Militar', nivel: 'Médio' },
      { nome: '2º Tenente/Cirurgia Geral', nivel: 'Superior' },
      { nome: '2º Tenente/Oficial da Polícia Militar QOPM', nivel: 'Superior' },
    ],
  })];
  const resultado = await require('../geminiService').extrairCargos({ textoEdital: 'Edital conjunto PM e CBM' });
  assert.equal(resultado.cargos.length, 4);
  assert.equal(resultado.meta.totalCargos, 4);
  assert.match(chamadas[0].conteudo.systemInstruction.parts[0].text, /denominação completa e inequívoca/);
  assert.match(chamadas[0].conteudo.systemInstruction.parts[0].text, /É proibido devolver apenas títulos genéricos/);
});

test('cargo genérico ambíguo devolve 422 com lista estruturada limpa e deduplicada', async () => {
  const cargos = ['2º Tenente/Oficial da Polícia Militar QOPM', '2º Tenente/Cirurgia Geral',
    '2º Tenente do Corpo de Bombeiros Militar', ' 2º TENENTE/CIRURGIA GERAL '];
  const resultado = await enviar([resposta('STOP', {
    ...dados, cargoEncontrado: false, cargosDisponiveis: cargos, cargo: '', materias: [],
  })], { texto: 'Edital conjunto', cargoAlvo: '2º Tenente' });
  assert.equal(resultado.status, 422);
  assert.equal(resultado.body.codigo, 'CARGO_NAO_ENCONTRADO');
  assert.equal(resultado.body.cargosDisponiveis.length, 3);
  assert.ok(resultado.body.cargosDisponiveis.every(cargo => cargo.trim()));
  assert.equal(chamadas.length, 1);
});

test('sinônimos de Soldado/Praça Bombeiro são aceitos apenas com uma correspondência inequívoca', async () => {
  for (const cargo of ['Soldado Bombeiro Militar', 'Praça do Corpo de Bombeiros Militar']) {
    const resultado = await enviar([resposta('STOP', { ...dados, cargo, cargosDisponiveis: [cargo] })], {
      texto: 'Edital CBM', cargoAlvo: 'Soldado do Corpo de Bombeiros Militar',
    });
    assert.equal(resultado.status, 200);
  }
  const resultado = await enviar([resposta('STOP', {
    ...dados, cargo: '', cargoEncontrado: false,
    cargosDisponiveis: ['Praça do Corpo de Bombeiros Militar/Combatente', 'Soldado Bombeiro Militar/Músico'],
  })], { texto: 'Edital CBM', cargoAlvo: 'Soldado do Corpo de Bombeiros Militar' });
  assert.equal(resultado.status, 422);
  assert.equal(resultado.body.cargosDisponiveis.length, 2);
});

test('extrairEdital faz um retry para zero matérias ou todas sem assuntos e mantém o mesmo prazo', async () => {
  for (const materias of [[], [{ nome: 'Direito Penal', assuntos: [] }], [{ nome: 'Direito Penal', assuntos: ['  ', '1.'] }]]) {
    const inicio = chamadas.length;
    const resultado = await enviar([resposta('STOP', { ...dados, materias }), resposta()]);
    assert.equal(resultado.status, 200);
    assert.equal(resultado.body.meta.totalMaterias, 1);
    assert.equal(chamadas.length, inicio + 2);
    assert.equal(chamadas[inicio].signal, chamadas[inicio + 1].signal);
    assert.match(chamadas[inicio + 1].conteudo.systemInstruction.parts.at(-1).text, /TODOS os anexos até a última página/);
  }
});

test('conteúdo vazio persistente retorna 422 com código e cargos disponíveis', async () => {
  const vazio = { ...dados, materias: [] };
  const resultado = await enviar([resposta('STOP', vazio), resposta('STOP', vazio)]);
  assert.equal(resultado.status, 422);
  assert.equal(resultado.body.codigo, 'CONTEUDO_PROGRAMATICO_NAO_ENCONTRADO');
  assert.deepEqual(resultado.body.cargosDisponiveis, ['Delegado']);
  assert.match(resultado.body.erro, /Não encontramos o conteúdo programático/);
  assert.equal(chamadas.length, 2);
});

test('retry envia texto completo de PDF grande e preserva anexos de ambos os órgãos até o final', async () => {
  const paginas = Array.from({ length: 80 }, (_, i) => 'Procedimento administrativo ' + i + '\n' + 'Orientacao administrativa. '.repeat(50));
  paginas[0] = 'EDITAL CONJUNTO PM E CBM\nCARGOS: Delegado\n' + paginas[0];
  paginas[55] = 'CRONOGRAMA\n' + paginas[55];
  paginas[60] = 'CONTEUDO PROGRAMATICO\nORGAO PM\n' + paginas[60];
  paginas[79] = 'ANEXO FINAL CBM\nCONTEUDO PROGRAMATICO\nCONTEUDO_EXCLUSIVO_FINAL\n' + paginas[79];
  const resultado = await enviar([resposta('STOP', { ...dados, materias: [] }), resposta()], {
    pdfBase64: criarPdf(paginas).toString('base64'), cargoAlvo: 'Delegado',
  });
  assert.equal(resultado.status, 200);
  const inicial = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  const completo = JSON.parse(chamadas[1].conteudo.contents[0].parts[0].text).texto;
  assert.ok(completo.length > inicial.length);
  assert.match(completo, /CONTEUDO_EXCLUSIVO_FINAL/);
  assert.match(completo, /Procedimento administrativo 10/);
  assert.match(inicial, /CONTEUDO_EXCLUSIVO_FINAL/);
});

test('retry de PDF misto ou escaneado usa inlineData para conteúdo ausente', async () => {
  for (const pdf of [
    criarPdf(['CARGO Delegado\n' + 'Texto identificavel. '.repeat(40), ''], { imagem: true }),
    criarPdf([''], { imagem: true }),
  ]) {
    const inicio = chamadas.length;
    const resultado = await enviar([resposta('STOP', { ...dados, materias: [] }), resposta()], {
      pdfBase64: pdf.toString('base64'), cargoAlvo: 'Delegado',
    });
    assert.equal(resultado.status, 200);
    assert.equal(resultado.body.meta.origemExtracao, 'pdf-binario');
    assert.equal(chamadas[inicio + 1].conteudo.contents[0].parts[1].inlineData.data, pdf.toString('base64'));
  }
});

test('recorte de cargos inclui cabeçalhos de especialidades presentes no último anexo', async () => {
  const paginas = Array.from({ length: 70 }, (_, i) => 'Procedimento ' + i + '\n' + 'Orientacoes administrativas. '.repeat(50));
  paginas[0] = 'EDITAL CONJUNTO\nSOLDADO DA POLICIA MILITAR\n' + paginas[0];
  paginas[69] = 'ANEXO FINAL CBM\n2º Tenente/Cirurgia Geral\nSoldado do Corpo de Bombeiros Militar\n' + paginas[69];
  respostas = [resposta('STOP', { orgao: 'PM e CBM', cargos: [{ nome: '2º Tenente/Cirurgia Geral', nivel: 'Superior' }] })];
  await require('../geminiService').extrairCargos({ pdfBase64: criarPdf(paginas).toString('base64') });
  const recorte = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  assert.match(recorte, /ANEXO FINAL CBM/);
  assert.match(recorte, /Tenente\/Cirurgia Geral/);
  assert.match(recorte, /Soldado do Corpo de Bombeiros Militar/);
});


test('cargos equivalentes ignoram pontuação e descrições redundantes sem perder quadro e especialidade', async () => {
  const cargos = ['2º Tenente da Polícia Militar/Qopm', 'Soldado da Polícia Militar/Qpmg',
    '2º Tenente da Polícia Militar/Qom/Clínica Geral', '2º Tenente da Polícia Militar/Qom/Cirurgia Geral',
    'Soldado do Corpo de Bombeiros Militar'];
  const casos = [
    ['2º Tenente (Oficial da Polícia Militar QOPM)', cargos[0]],
    ['Soldado (Praça da Polícia Militar QPMG)', cargos[1]],
    ['2º Tenente (Oficial da Polícia Militar QOM) Clínica Geral', cargos[2]],
    ['Cargo de Soldado - PM, QPMG', cargos[1]],
  ];
  for (const [cargoAlvo, cargo] of casos) {
    const resultado = await enviar([resposta('STOP', { ...dados, cargo, cargosDisponiveis: cargos })], {
      texto: 'Edital conjunto', cargoAlvo,
    });
    assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
    assert.equal(resultado.body.meta.totalMaterias, 1);
  }
  for (const cargoAlvo of ['2º Tenente', '2º Tenente da Polícia Militar/Qom',
    'Soldado da Polícia Militar/QOPM', '2º Tenente do Corpo de Bombeiros Militar/Qopm']) {
    const resultado = await enviar([resposta('STOP', { ...dados, cargo: '', cargoEncontrado: false, cargosDisponiveis: cargos })], {
      texto: 'Edital conjunto', cargoAlvo,
    });
    assert.equal(resultado.status, 422);
    assert.equal(resultado.body.codigo, 'CARGO_NAO_ENCONTRADO');
  }
});

test('grafias duplicadas semanticamente não criam ambiguidade entre cargos idênticos', async () => {
  const cargo = '2º Tenente da Polícia Militar/Qopm';
  const resultado = await enviar([resposta('STOP', {
    ...dados, cargo, cargosDisponiveis: [cargo, '2º Tenente (Oficial da Polícia Militar QOPM)'],
  })], { texto: 'Edital PM', cargoAlvo: '2º Tenente (Oficial da Polícia Militar QOPM)' });
  assert.equal(resultado.status, 200);
});

test('primeira chamada reduz PDF longo sem perder cabeçalho, data ou conteúdo até o último anexo', async () => {
  const paginas = Array.from({ length: 80 }, (_, i) =>
    'Etapa administrativa ' + i + '\n' +
    Array.from({ length: 12 }, (_, j) => 'Inscricao, isencao de taxa, recursos e regras para provas, TAF, exames medicos e curso de formacao ' + j).join('\n'));
  paginas[0] = 'CABECALHO_ORGAO\nCargo Delegado\n' + paginas[0];
  paginas[18] = 'QUADRO DE PROVAS\nConhecimentos Gerais: 40 questoes\n' + paginas[18];
  paginas[45] = 'CRONOGRAMA\nData da prova 20/12/2027\n' + paginas[45];
  paginas[60] = 'ANEXO II - CONTEUDO PROGRAMATICO\nCONTEUDO_PRIMEIRO_ORGAO\n' + paginas[60];
  paginas[79] = 'ANEXO FINAL CBM\nCONTEUDO_SEGUNDO_ORGAO_FINAL\n' + paginas[79];
  const resultado = await enviar([resposta()], { pdfBase64: criarPdf(paginas).toString('base64'), cargoAlvo: 'Delegado' });
  assert.equal(resultado.status, 200);
  assert.equal(chamadas.length, 1);
  const texto = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  assert.match(texto, /CABECALHO_ORGAO/);
  assert.match(texto, /Conhecimentos Gerais: 40 questoes/);
  assert.match(texto, /Data da prova 20\/12\/2027/);
  assert.match(texto, /CONTEUDO_PRIMEIRO_ORGAO/);
  assert.match(texto, /CONTEUDO_SEGUNDO_ORGAO_FINAL/);
  assert.doesNotMatch(texto, /Etapa administrativa 30\b/);
  assert.ok(texto.length < paginas.join('\n\n').length * 0.6);
  for (let i = 60; i < 80; i++) assert.match(texto, new RegExp('\\[Página ' + (i + 1) + '\\]'));
});

test('503 faz um único retry após dois segundos e reutiliza payload e prazo', async () => {
  const inicio = Date.now();
  const resultado = await enviar([{ status: 503, corpo: { error: { message: 'Overloaded' } } }, resposta()]);
  assert.equal(resultado.status, 200);
  assert.equal(chamadas.length, 2);
  assert.ok(Date.now() - inicio >= 2000);
  assert.deepEqual(chamadas[0].conteudo, chamadas[1].conteudo);
  assert.equal(chamadas[0].signal, chamadas[1].signal);
});

test('503 persistente na detecção de cargos não dispara um terceiro pedido', async () => {
  respostas = Array.from({ length: 2 }, () => ({ status: 503, corpo: { error: { message: 'Unavailable' } } }));
  const res = await fetchOriginal('http://127.0.0.1:' + server.address().port + '/admin/extrair-cargos', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin' },
    body: JSON.stringify({ textoEdital: 'Edital público' }),
  });
  assert.equal(res.status, 503);
  assert.match((await res.json()).erro, /sobrecarregado/);
  assert.equal(chamadas.length, 2);
});

test('429 retorna código e Retry-After estruturados nas duas rotas, sem repetir chamadas', async () => {
  for (const rota of ['extrair-edital', 'extrair-cargos']) {
    for (const [retryAfter, esperado] of [[undefined, 60], ['17', 17], ['invalido', 60]]) {
      const inicio = chamadas.length;
      respostas = [{ status: 429, headers: retryAfter ? { 'Retry-After': retryAfter } : {},
        corpo: { error: { message: 'Quota exceeded' } } }];
      const res = await fetchOriginal('http://127.0.0.1:' + server.address().port + '/admin/' + rota, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin' },
        body: JSON.stringify({ texto: 'Edital público', cargoAlvo: 'Delegado' }),
      });
      assert.equal(res.status, 429);
      const body = await res.json();
      assert.match(body.erro, /Cota do Gemini excedida/);
      assert.equal(body.codigo, 'GEMINI_COTA_EXCEDIDA');
      assert.equal(body.retryAfterSegundos, esperado);
      assert.equal(res.headers.get('retry-after'), String(esperado));
      assert.equal(chamadas.length, inicio + 1);
    }
  }
});


test('detecção instrui cópia literal das barras e siglas originais sem inventar parênteses', async () => {
  const nome = '2º Tenente da Polícia Militar/Qopm';
  respostas = [resposta('STOP', { orgao: 'PM', cargos: [{ nome, nivel: 'Superior' }] })];
  const resultado = await require('../geminiService').extrairCargos({ textoEdital: nome });
  assert.equal(resultado.cargos[0].nome, nome);
  const prompt = chamadas[0].conteudo.systemInstruction.parts[0].text;
  assert.match(prompt, /literalmente como escrita no edital/);
  assert.match(prompt, /Copie as barras \/ e siglas originais/);
  assert.match(prompt, /Não reescreva a denominação nem acrescente parênteses/);
});

test('Retry-After em data HTTP retorna segundos restantes sem retry no servidor', async () => {
  const instante = Date.now();
  const retryAfter = new Date(instante + 90000).toUTCString();
  const resultado = await enviar([{ status: 429, headers: { 'Retry-After': retryAfter }, corpo: {} }]);
  assert.equal(resultado.status, 429);
  assert.equal(resultado.body.codigo, 'GEMINI_COTA_EXCEDIDA');
  assert.ok(resultado.body.retryAfterSegundos > 85 && resultado.body.retryAfterSegundos <= 90);
  assert.equal(chamadas.length, 1);
});


async function enviarLote(sequencia, body, token = 'admin') {
  respostas = sequencia;
  const res = await fetchOriginal('http://127.0.0.1:' + server.address().port + '/admin/extrair-editais-lote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

test('lote extrai dois cargos em uma chamada com matérias e datas independentes', async () => {
  const solicitado = ['2º Tenente (Oficial da Polícia Militar QOPM)', 'Soldado do Corpo de Bombeiros Militar'];
  const resultado = await enviarLote([resposta('STOP', { editais: [
    { cargoSolicitado: solicitado[1], orgao: 'CBM', cargo: 'Soldado Bombeiro Militar', nivel: 'Médio',
      dataProva: '20/12/2027', materias: [{ nome: 'Português', assuntos: ['Interpretação'] }] },
    { cargoSolicitado: solicitado[0], orgao: 'PM', cargo: '2º Tenente da Polícia Militar/Qopm', nivel: 'Superior',
      dataProva: '21/12/2027', materias: [{ nome: 'Direito', assuntos: ['Constituição'] }] },
  ] })], { textoEdital: 'Edital conjunto', cargos: solicitado });
  assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
  assert.equal(chamadas.length, 1);
  assert.deepEqual(resultado.body.editais.map(edital => edital.cargoSolicitado), solicitado);
  assert.deepEqual(resultado.body.editais.map(edital => edital.dataProva), ['2027-12-21', '2027-12-20']);
  assert.deepEqual(resultado.body.editais.map(edital => edital.meta.totalAssuntos), [1, 1]);
  const payload = chamadas[0].conteudo;
  assert.deepEqual(JSON.parse(payload.contents[0].parts[0].text).cargos, solicitado);
  assert.equal(payload.generationConfig.responseMimeType, 'application/json');
});

test('lote valida quantidade, tipos e duplicatas antes de consultar Gemini', async () => {
  for (const cargos of [[], Array(6).fill('Cargo'), [''], ['Delegado', ' delegado '], 'Delegado']) {
    const resultado = await enviarLote([], { textoEdital: 'Edital', cargos });
    assert.equal(resultado.status, 400);
    assert.equal(chamadas.length, 0);
  }
});

test('lote exige autenticação administrativa', async () => {
  respostas = [];
  const res = await fetchOriginal('http://127.0.0.1:' + server.address().port + '/admin/extrair-editais-lote', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ textoEdital: 'Edital', cargos: ['Delegado'] }),
  });
  assert.equal(res.status, 401);
  assert.equal(chamadas.length, 0);
});

test('lote envia PDF completo até 180 mil caracteres e inclui o anexo final do segundo órgão', async () => {
  const paginas = Array.from({ length: 60 }, (_, i) =>
    'Página administrativa ' + i + '\n' + 'Regra de inscrição. '.repeat(45));
  paginas[0] = 'EDITAL PM E CBM\n' + paginas[0];
  paginas[55] = 'CONTEUDO PROGRAMATICO PM\n' + paginas[55];
  paginas[59] = 'ANEXO FINAL CBM\nASSUNTO_BOMBEIRO_FINAL\n' + paginas[59];
  const resultado = await enviarLote([resposta('STOP', { editais: [{
    cargoSolicitado: 'Soldado CBM', orgao: 'CBM', cargo: 'Soldado CBM', nivel: 'Médio',
    dataProva: '', materias: [{ nome: 'Incêndios', assuntos: ['Combate'] }],
  }] })], { pdfBase64: criarPdf(paginas).toString('base64'), cargos: ['Soldado CBM'] });
  assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
  const texto = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  assert.match(texto, /Página administrativa 30/);
  assert.match(texto, /ASSUNTO_BOMBEIRO_FINAL/);
  assert.equal(chamadas.length, 1);
});

test('lote isola um cargo sem matérias e preserva os outros dois para revisão', async () => {
  const cargos = ['Oficial PM', 'Praça CBMPE/QBMG', 'Oficial CBMPE/QOC'];
  const editais = [
    { cargoSolicitado: cargos[0], orgao: 'PM', cargo: 'Oficial da Polícia Militar', nivel: 'Superior',
      dataProva: '', materias: [{ nome: 'Direito', assuntos: ['Constituição'] }] },
    { cargoSolicitado: cargos[1], orgao: 'CBMPE', cargo: 'Praça CBMPE/QBMG', nivel: 'Médio',
      dataProva: '', materias: [] },
    { cargoSolicitado: cargos[2], orgao: 'CBMPE', cargo: 'Oficial CBMPE/QOC', nivel: 'Superior',
      dataProva: '', materias: [{ nome: 'Português', assuntos: ['Interpretação'] }] },
  ];
  const resultado = await enviarLote([resposta('STOP', { editais })], { textoEdital: 'Edital', cargos });
  assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
  assert.equal(chamadas.length, 1);
  assert.deepEqual(resultado.body.editais.map(edital => edital.materias.length), [1, 0, 1]);
  assert.equal(resultado.body.editais[1].aviso, 'Conteúdo programático não encontrado no PDF para este cargo.');
  assert.equal(resultado.body.editais[0].aviso, undefined);
  assert.equal(resultado.body.editais[2].aviso, undefined);
  const log = logs.find(([mensagem]) => mensagem === 'Extração em lote concluída:');
  assert.deepEqual(log[1].resumoPorCargo.map(item => item.qtdMaterias), [1, 0, 1]);
  const prompt = chamadas[0].conteudo.systemInstruction.parts[0].text;
  assert.match(prompt, /CBMPE, QBMG, QOC, Praça e Oficial/);
  assert.match(prompt, /matérias comuns, básicas ou compartilhadas/);
});

test('cargo ausente no JSON do Gemini recebe aviso individual e lote responde 200', async () => {
  const resultado = await enviarLote([resposta('STOP', { editais: [{
    cargoSolicitado: 'Delegado', orgao: 'PC', cargo: 'Delegado', nivel: 'Superior', dataProva: '',
    materias: [{ nome: 'Direito', assuntos: ['Constituição'] }],
  }] })], { textoEdital: 'Edital', cargos: ['Delegado', 'Soldado CBM'] });
  assert.equal(resultado.status, 200);
  assert.deepEqual(resultado.body.editais[1].materias, []);
  assert.equal(resultado.body.editais[1].aviso, 'Conteúdo programático não encontrado no PDF para este cargo.');
  assert.equal(chamadas.length, 1);
});

test('429 do lote mantém resposta estruturada e não repete chamada', async () => {
  const resultado = await enviarLote([{ status: 429, corpo: { error: { message: 'Quota exceeded' } } }], {
    textoEdital: 'Edital', cargos: ['Delegado'],
  });
  assert.equal(resultado.status, 429);
  assert.equal(resultado.body.codigo, 'GEMINI_COTA_EXCEDIDA');
  assert.equal(resultado.body.retryAfterSegundos, 60);
  assert.equal(chamadas.length, 1);
});


test('detecção só anuncia cargos com conteúdo e normaliza os ignorados sem alterar cargos', async () => {
  respostas = [resposta('STOP', {
    orgao: 'PM e CBM', cargos: [
      { nome: 'Soldado da Polícia Militar/QPMG', nivel: 'Médio' },
      { nome: 'Oficial da Polícia Militar/QOPM', nivel: 'Superior' },
    ],
    cargosIgnoradosSemConteudo: [
      '  Soldado  do Corpo de Bombeiros Militar  ',
      'soldado do corpo de bombeiros militar',
      ' SOLDADO DA POLICIA MILITAR/QPMG ',
      'Oficial da Polícia Militar/QOPM',
    ],
  })];
  const resultado = await require('../geminiService').extrairCargos({ textoEdital: 'Edital PM e CBM com anexos' });
  assert.deepEqual(resultado.cargos, [
    { nome: 'Soldado da Polícia Militar/QPMG', nivel: 'Médio' },
    { nome: 'Oficial da Polícia Militar/QOPM', nivel: 'Superior' },
  ]);
  assert.deepEqual(resultado.meta.cargosIgnoradosSemConteudo,
    ['Soldado do Corpo de Bombeiros Militar']);
  assert.equal(resultado.meta.totalCargos, 2);
  const prompt = chamadas[0].conteudo.systemInstruction.parts[0].text;
  assert.match(prompt, /SOMENTE cargos cujas disciplinas ou matérias da prova estejam efetivamente presentes/);
  assert.match(prompt, /IGNORE e NÃO inclua em cargos quem aparece só em portaria/);
  assert.match(prompt, /Conhecimentos Comuns para todos os cargos/);
  assert.match(prompt, /cargosIgnoradosSemConteudo/);
  assert.deepEqual(logs.find(([mensagem]) => mensagem === 'Detecção de cargos concluída:')[1].cargosIgnoradosSemConteudo,
    resultado.meta.cargosIgnoradosSemConteudo);
});

test('recorte longo de cargos preserva cabeçalhos de conteúdo e quadro de provas até a última página', async () => {
  const linhas = Array.from({ length: 800 }, (_, indice) =>
    'Rotina administrativa ' + indice + ': inscricao, pagamento, recursos e etapas burocraticas.');
  assert.ok(linhas.join('\n').length > 45000);
  linhas[30] = 'QUADRO DE PROVAS - SOLDADO DA POLICIA MILITAR';
  linhas[180] = 'Conteúdo Programático - Polícia Militar';
  linhas[300] = 'Conhecimentos Básicos e Específicos - QOPM';
  linhas[430] = 'Objetos de Avaliação - Corpo de Bombeiros Militar';
  linhas[790] = 'CONHECIMENTOS COMUNS PARA TODOS OS CARGOS';
  respostas = [resposta('STOP', { orgao: 'PM e CBM', cargos: [] })];
  await require('../geminiService').extrairCargos({ textoEdital: linhas.join('\n') });
  const recorte = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  assert.ok(recorte.length < linhas.join('\n').length);
  for (const titulo of [linhas[30], linhas[180], linhas[300], linhas[430], linhas[790]]) {
    assert.ok(recorte.includes(titulo), titulo);
  }
});


const editalLoteJson = {
  cargoSolicitado: 'Delegado', orgao: 'PC', cargo: 'Delegado', nivel: 'Superior', dataProva: '',
  materias: [{ nome: 'Português', assuntos: ["Funções do 'que' e do 'se'"] }],
};

test('lote aceita cercas markdown, texto externo e vírgulas finais sem alterar strings', async () => {
  const cerca = String.fromCharCode(96).repeat(3);
  const raw = 'Aqui está o resultado:\n' + cerca + 'json\n' +
    '{"editais":[{"cargoSolicitado":"Delegado","orgao":"PC","cargo":"Delegado",' +
    '"nivel":"Superior","dataProva":"","materias":[{"nome":"Português",' +
    '"assuntos":["Funções do \'que\' e do \'se\'", "Pontuação ,} em exemplos",],},],},],}\n' +
    cerca + '\nFim da resposta.';
  const item = resposta();
  item.corpo.candidates[0].content.parts[0].text = raw;
  const resultado = await enviarLote([item], { textoEdital: 'Edital', cargos: ['Delegado'] });
  assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
  assert.deepEqual(resultado.body.editais[0].materias[0].assuntos,
    ["Funções do 'que' e do 'se'", 'Pontuação ,} em exemplos']);
  assert.match(chamadas[0].conteudo.systemInstruction.parts[0].text, /Funções do 'que' e do 'se'/);
  assert.equal(chamadas[0].conteudo.generationConfig.maxOutputTokens, 32768);
});

test('lote aceita array direto e objeto único como raiz', async () => {
  for (const raw of [JSON.stringify([editalLoteJson]), JSON.stringify(editalLoteJson)]) {
    const item = resposta();
    item.corpo.candidates[0].content.parts[0].text = raw;
    const resultado = await enviarLote([item], { textoEdital: 'Edital', cargos: ['Delegado'] });
    assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
    assert.deepEqual(resultado.body.editais[0].materias[0].assuntos, editalLoteJson.materias[0].assuntos);
  }
});

test('JSON truncado por MAX_TOKENS gera 422 com código e diagnóstico do trecho retornado', async () => {
  const raw = '{"editais":[{"cargoSolicitado":"Delegado","materias":[';
  const item = resposta('MAX_TOKENS');
  item.corpo.candidates[0].content.parts[0].text = raw;
  respostas = [item];
  await assert.rejects(require('../geminiService').extrairEditaisLote({ textoEdital: 'Edital', cargos: ['Delegado'] }), error => {
    assert.equal(error.status, 422);
    assert.equal(error.code, 'GEMINI_JSON_INVALIDO');
    assert.equal(error.detalhes.finishReason, 'MAX_TOKENS');
    assert.equal(error.detalhes.qtdCargosNoLote, 1);
    assert.equal(error.detalhes.tamanhoRespostaChars, raw.length);
    assert.equal(error.detalhes.trechoInicio, raw);
    assert.equal(error.detalhes.trechoFim, raw);
    assert.match(error.detalhes.parseError, /limite de tokens/);
    return true;
  });
  assert.equal(logs.find(([mensagem]) => mensagem === 'JSON do lote inválido:')[1].finishReason, 'MAX_TOKENS');
  const apiItem = resposta('MAX_TOKENS');
  apiItem.corpo.candidates[0].content.parts[0].text = raw;
  const resultado = await enviarLote([apiItem], { textoEdital: 'Edital', cargos: ['Delegado'] });
  assert.equal(resultado.status, 422);
  assert.equal(resultado.body.codigo, 'GEMINI_JSON_INVALIDO');
});

test('JSON ainda inválido retorna 422 e erro sintático no diagnóstico', async () => {
  const item = resposta();
  item.corpo.candidates[0].content.parts[0].text = 'prefixo {"editais":[} sufixo';
  const resultado = await enviarLote([item], { textoEdital: 'Edital', cargos: ['Delegado'] });
  assert.equal(resultado.status, 422);
  assert.equal(resultado.body.codigo, 'GEMINI_JSON_INVALIDO');
  const log = logs.find(([mensagem]) => mensagem === 'JSON do lote inválido:');
  assert.equal(log[1].finishReason, 'STOP');
  assert.equal(log[1].qtdCargosNoLote, 1);
  assert.match(log[1].parseError, /Unexpected|Expected/);
});


test('quadro de provas acusa matérias ausentes e assuntos vazios sem nova chamada', async () => {
  const resultado = await enviar([resposta('STOP', {
    ...dados,
    disciplinasQuadroProvas: ['Direito Penal', 'Conhecimentos Específicos', 'Língua Estrangeira'],
    materias: [{ nome: 'Direito Penal', assuntos: ['Crimes'] },
      { nome: 'Conhecimentos Específicos', assuntos: [] }],
  })]);
  assert.equal(resultado.status, 200);
  assert.deepEqual(resultado.body.avisosCompletude, [
    'Matéria prevista no quadro de provas não extraída: Conhecimentos Específicos',
    'Matéria prevista no quadro de provas não extraída: Língua Estrangeira',
  ]);
  assert.equal(chamadas.length, 1);
  const prompt = chamadas[0].conteudo.systemInstruction.parts[0].text;
  assert.match(prompt, /Protocolo obrigatório, passo 1/);
  assert.match(prompt, /Protocolo obrigatório, passo 2/);
  assert.match(prompt, /2° TENETE/);
});

test('lote exige ambos os idiomas e combina conhecimentos comuns e específicos na auditoria', async () => {
  const base = { cargoSolicitado: 'Oficial', orgao: 'PM', cargo: 'Oficial', nivel: 'Superior', dataProva: '' };
  const quadro = ['Língua Estrangeira (inglês ou espanhol)', 'Conhecimentos Específicos', 'Português'];
  const materias = [
    { nome: 'Língua Estrangeira - Inglês', assuntos: ['Reading'] },
    { nome: 'Língua Estrangeira - Espanhol', assuntos: ['Lectura'] },
    { nome: 'Conhecimentos Específicos', assuntos: ['Legislação militar'] },
    { nome: 'Língua Portuguesa', assuntos: ['Interpretação'] },
  ];
  const completo = await enviarLote([resposta('STOP', { editais: [{
    ...base, disciplinasQuadroProvas: quadro, materias,
  }] })], { textoEdital: 'Quadro de provas e Anexo II', cargos: ['Oficial'] });
  assert.equal(completo.status, 200);
  assert.deepEqual(completo.body.editais[0].avisosCompletude, []);
  assert.equal(chamadas.length, 1);
  const incompleto = await enviarLote([resposta('STOP', { editais: [{
    ...base, disciplinasQuadroProvas: quadro, materias: materias.filter(item => !item.nome.includes('Espanhol')),
  }] })], { textoEdital: 'Quadro de provas e Anexo II', cargos: ['Oficial'] });
  assert.equal(incompleto.status, 200);
  assert.deepEqual(incompleto.body.editais[0].avisosCompletude,
    ['Matéria prevista no quadro de provas não extraída: Língua Estrangeira (inglês ou espanhol)']);
  const prompt = chamadas[1].conteudo.systemInstruction.parts[0].text;
  assert.match(prompt, /Protocolo obrigatório, passo 1/);
  assert.match(prompt, /Protocolo obrigatório, passo 2/);
});

test('nomes regionais e escopos específicos permanecem fiéis ao edital', async () => {
  const materias = [
    { nome: 'História de Pernambuco', assuntos: ['Período colonial'] },
    { nome: 'Direitos Humanos e Legislação Extravagante', assuntos: ['Tratados'] },
  ];
  const resultado = await enviar([resposta('STOP', {
    ...dados, disciplinasQuadroProvas: materias.map(item => item.nome), materias,
  })]);
  assert.equal(resultado.status, 200);
  assert.deepEqual(resultado.body.materias, materias);
  assert.deepEqual(resultado.body.avisosCompletude, []);
  const prompt = chamadas[0].conteudo.systemInstruction.parts[0].text;
  assert.match(prompt, /Nunca substitua História de Pernambuco/);
  assert.doesNotMatch(prompt, /Catálogo de matérias existentes/);
});

test('PDF longo conserva início e fim do Anexo II mesmo com anexo de formulários depois', async () => {
  const paginas = Array.from({ length: 65 }, (_, i) =>
    'Página administrativa ' + i + '\n' + 'Inscrição e recursos. '.repeat(45));
  paginas[2] = 'QUADRO DE PROVAS\nLíngua Estrangeira\nConhecimentos Específicos\n' + paginas[2];
  paginas[42] = 'ANEXO II\nCONTEÚDO PROGRAMÁTICO\nLÍNGUA ESTRANGEIRA - INGLÊS\n' + paginas[42];
  paginas[60] = 'CONHECIMENTOS ESPECÍFICOS DO ÚLTIMO CARGO\n' + paginas[60];
  paginas[61] = 'MATÉRIA FINAL DO ANEXO II\n' + paginas[61];
  paginas[62] = 'ANEXO III - MODELOS DE ATESTADO\n' + paginas[62];
  const pdfBase64 = criarPdf(paginas).toString('base64');
  const lote = await enviarLote([resposta('STOP', { editais: [{
    cargoSolicitado: 'Oficial', orgao: 'PM', cargo: 'Oficial', nivel: 'Superior', dataProva: '',
    disciplinasQuadroProvas: ['Conhecimentos Específicos'],
    materias: [{ nome: 'Conhecimentos Específicos', assuntos: ['Matéria final'] }],
  }] })], { pdfBase64, cargos: ['Oficial'] });
  assert.equal(lote.status, 200, JSON.stringify(lote.body));
  const textoLote = JSON.parse(chamadas[0].conteudo.contents[0].parts[0].text).texto;
  assert.match(textoLote, /MATÉRIA FINAL DO ANEXO II/);
  assert.match(textoLote, /ANEXO III - MODELOS DE ATESTADO/);
  const individual = await enviar([resposta('STOP', { ...dados, disciplinasQuadroProvas: ['Direito Penal'] })],
    { pdfBase64, cargoAlvo: 'Delegado' });
  assert.equal(individual.status, 200);
  const textoIndividual = JSON.parse(chamadas[1].conteudo.contents[0].parts[0].text).texto;
  assert.match(textoIndividual, /MATÉRIA FINAL DO ANEXO II/);
  assert.match(textoIndividual, /ANEXO III - MODELOS DE ATESTADO/);
});

test('cargoAlvo com parênteses, sigla QOM/PMPE, grau ° e OCR sem º corresponde sem 422', async () => {
  const cargoAlvo = '2º Tenente (Oficial da Polícia Militar QOM) Clínica Geral';
  const variacoes = [
    { cargo: '2° Tenente da PMPE/QOM/Clínica Geral', lista: ['2° Tenente da PMPE/QOM/Clínica Geral', '2° Tenente da PMPE/QOM/Cirurgia Geral'] },
    { cargo: '2 Tenente/QOM/Clínica Geral', lista: ['2 Tenente/QOM/Clínica Geral', '2 Tenente/QOM/Ortopedia'] },
    { cargo: '2º Tenente Médico (QOM) - Clínica Geral', lista: ['2º Tenente Médico (QOM) - Clínica Geral', '2º Tenente Médico (QOM) - Cirurgia Geral'] },
    // Gemini encontrou o cargo e extraiu matérias, mas omitiu a especialidade de cargosDisponiveis.
    { cargo: '2º Tenente da Polícia Militar/Qom/Clínica Geral', lista: ['2º Tenente da Polícia Militar/Qopm', 'Soldado da Polícia Militar/Qpmg'] },
  ];
  for (const { cargo, lista } of variacoes) {
    const resultado = await enviar([resposta('STOP', { ...dados, cargo, cargosDisponiveis: lista })], {
      texto: 'Edital PMPE QOM', cargoAlvo,
    });
    assert.equal(resultado.status, 200, JSON.stringify({ cargo, body: resultado.body }));
    assert.equal(resultado.body.meta.totalMaterias, 1);
  }
});

test('JSON inválido, truncado ou matérias vazias acionam fallback para gemini-3.5-flash-lite', async () => {
  process.env.GEMINI_MODEL = 'gemini-3.8-flash';
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
  try {
    // 1) JSON inválido no modelo principal -> fallback para gemini-3.5-flash-lite.
    const jsonQuebrado = resposta();
    jsonQuebrado.corpo.candidates[0].content.parts[0].text = '{"orgao":';
    let resultado = await enviar([jsonQuebrado, resposta()]);
    assert.equal(resultado.status, 200);
    assert.deepEqual(chamadas.map(c => c.modelo), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.equal(resultado.body.meta.modelo, 'gemini-3.5-flash-lite');

    // 2) MAX_TOKENS (JSON truncado) no modelo principal -> fallback para gemini-3.5-flash-lite.
    chamadas = [];
    resultado = await enviar([resposta('MAX_TOKENS'), resposta()]);
    assert.equal(resultado.status, 200);
    assert.deepEqual(chamadas.map(c => c.modelo), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.equal(resultado.body.meta.modelo, 'gemini-3.5-flash-lite');

    // 3) Matérias vazias persistentes param após 1 confirmação e retornam 422 sem cascata lenta para o modelo fallback.
    chamadas = [];
    const vazio = { ...dados, materias: [] };
    resultado = await enviar([resposta('STOP', vazio), resposta('STOP', vazio)]);
    assert.equal(resultado.status, 422);
    assert.equal(resultado.body.codigo, 'CONTEUDO_PROGRAMATICO_NAO_ENCONTRADO');
    assert.equal(resultado.body.erro, 'Não encontramos o conteúdo programático (matérias e assuntos) deste cargo no PDF enviado. Verifique se o anexo de matérias está incluso no arquivo.');
    assert.deepEqual(chamadas.map(c => c.modelo), ['gemini-3.8-flash', 'gemini-3.8-flash']);
  } finally {
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';
  }
});

test('2º Tenente do Corpo de Bombeiros Militar não é marcado como ambíguo com cargos da PM (QOPM/QOM/QOD)', async () => {
  const cargos = [
    '2º Tenente (Oficial da Polícia Militar QOPM)',
    '2º Tenente (Oficial da Polícia Militar QOM) Clínica Geral',
    '2º Tenente (Oficial da Polícia Militar QOD)',
    '2º Tenente do Corpo de Bombeiros Militar',
  ];
  const resultado = await enviar([resposta('STOP', {
    ...dados,
    cargo: '2º Tenente do Corpo de Bombeiros Militar',
    cargosDisponiveis: cargos,
  })], { texto: 'Edital conjunto PM e CBM', cargoAlvo: '2º Tenente do Corpo de Bombeiros Militar' });
  assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
  assert.equal(resultado.body.cargo, '2º Tenente do Corpo de Bombeiros Militar');
  assert.equal(chamadas.length, 1);

  // Mesmo se o CBM não constar na lista da PM, jamais deve ser marcado como ambíguo com cargos da PM.
  const somentePm = cargos.slice(0, 3);
  const ausente = await enviar([resposta('STOP', {
    ...dados, cargoEncontrado: false, cargo: '', cargosDisponiveis: somentePm, materias: [],
  })], { texto: 'Edital apenas PM', cargoAlvo: '2º Tenente do Corpo de Bombeiros Militar' });
  assert.equal(ausente.status, 422);
  assert.equal(ausente.body.codigo, 'CARGO_NAO_ENCONTRADO');
  assert.doesNotMatch(ausente.body.erro, /ambíguo/i);
});

test('orçamento de tempo curto impede cascata de retries aninhados e retorna 422 rápido em conteúdo ausente', async () => {
  const { extrairEdital } = require('../geminiService');
  const vazio = { ...dados, materias: [] };
  respostas = [resposta('STOP', vazio)];
  await assert.rejects(
    extrairEdital(
      { texto: 'Edital sem anexo de matérias', cargoAlvo: 'Delegado' },
      {
        modeloPrincipal: 'gemini-3.5-flash-lite',
        modeloFallback: 'gemini-3.8-flash',
        timeoutTotalMs: 2000,
        timeoutTentativaMs: 1500,
        etapa: 'usuario-extrair-cargo',
      },
    ),
    error => {
      assert.equal(error.status, 422);
      assert.equal(error.code, 'CONTEUDO_PROGRAMATICO_NAO_ENCONTRADO');
      assert.equal(error.mensagemPublica, 'Não encontramos o conteúdo programático (matérias e assuntos) deste cargo no PDF enviado. Verifique se o anexo de matérias está incluso no arquivo.');
      return true;
    },
  );
  // Sem orçamento suficiente (<4s restantes), não dispara retry nem fallback em cascata.
  assert.equal(chamadas.length, 1);
});
