const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const firebase = require('../firebaseAdmin');
const obterFirestoreOriginal = firebase.obterFirestore;
const errorOriginal = console.error;

function timestamp(iso) {
  return { toDate: () => new Date(iso) };
}

function criarBanco(colecoes) {
  const docs = nome => Object.entries(colecoes[nome] || {}).map(([id, dados]) => ({
    id, exists: true, data: () => dados,
  }));
  return {
    falhar: false,
    collection(nome) {
      const banco = this;
      return {
        async get() {
          if (banco.falhar) throw new Error('Firestore indisponível');
          return { docs: docs(nome) };
        },
        doc(id) {
          return {
            async get() {
              if (banco.falhar) throw new Error('Firestore indisponível');
              const dados = (colecoes[nome] || {})[id];
              return { id, exists: dados !== undefined, data: () => dados };
            },
          };
        },
      };
    },
  };
}

let db;
let server;
let base;

beforeEach(async () => {
  console.error = () => {};
  db = criarBanco({
    editais: {
      // Documento real do bizzu-admin: ID automático, data em DD/MM/YYYY, assuntos mistos.
      AbC123xyz: {
        orgao: '  Polícia Federal ',
        cargo: 'Agente',
        nivel: 'Superior',
        dataProva: '21/02/2027',
        materias: [
          { nome: ' Língua Portuguesa ', assuntos: ['Crase', { nome: '  Regência  ' }, null, '', { nome: '' }, 42] },
          { nome: 'Direito Penal' },
          { assuntos: ['sem nome'] },
          'Informática',
        ],
      },
      // Registro legado com id numérico no campo `id`.
      legadoDoc: {
        id: 14, orgao: 'TJ-SP', cargo: 'Escrevente', nivel: 'Médio',
        dataProva: timestamp('2026-08-10T03:00:00Z'),
        materias: [{ nome: 'Direito', assuntos: ['Constitucional'] }],
      },
      isoDoc: { orgao: 'INSS', cargo: 'Técnico', nivel: 'Médio', dataProva: '2026-05-03', ativo: true },
      invalidoDoc: { orgao: 123, cargo: null, dataProva: '31/02/2027', materias: 'não é array' },
      inativoDoc: { orgao: 'Oculto', cargo: 'X', nivel: 'Y', dataProva: '01/01/2027', ativo: false },
    },
    disciplinas: {
      d1: { nome: 'Matemática' },
      d2: { nome: '  Direito Constitucional ' },
      d3: { nome: 'Ética' },
      d4: { nome: 'matemática' },
      d5: { nome: 'Administração' },
      d6: { nome: '' },
      d7: { descricao: 'sem nome' },
      d8: { nome: 'Zoologia' },
    },
  });
  firebase.obterFirestore = () => db;
  delete require.cache[require.resolve('../editais')];
  delete require.cache[require.resolve('../index')];
  server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});

afterEach(async () => {
  firebase.obterFirestore = obterFirestoreOriginal;
  console.error = errorOriginal;
  await new Promise(resolve => server.close(resolve));
});

async function get(caminho) {
  const res = await fetch(base + caminho);
  return { status: res.status, body: await res.json() };
}

test('GET /editais retorna array de resumos com id string e ignora ativo === false', async () => {
  const { status, body } = await get('/editais');
  assert.equal(status, 200);
  assert.ok(Array.isArray(body));
  assert.deepEqual(body, [
    { id: 'legadoDoc', orgao: 'TJ-SP', cargo: 'Escrevente', nivel: 'Médio', dataProva: '2026-08-10' },
    { id: 'AbC123xyz', orgao: 'Polícia Federal', cargo: 'Agente', nivel: 'Superior', dataProva: '2027-02-21' },
    { id: 'invalidoDoc', orgao: '123', cargo: '', nivel: '', dataProva: '' },
    { id: 'isoDoc', orgao: 'INSS', cargo: 'Técnico', nivel: 'Médio', dataProva: '2026-05-03' },
  ]);
  for (const item of body) {
    assert.deepEqual(Object.keys(item), ['id', 'orgao', 'cargo', 'nivel', 'dataProva']);
    for (const valor of Object.values(item)) assert.equal(typeof valor, 'string');
  }
});

test('GET /editais/:id busca por ID do Firestore, converte dataProva e normaliza materias', async () => {
  const { status, body } = await get('/editais/AbC123xyz');
  assert.equal(status, 200);
  assert.deepEqual(body, {
    id: 'AbC123xyz',
    orgao: 'Polícia Federal',
    cargo: 'Agente',
    nivel: 'Superior',
    dataProva: '2027-02-21',
    materias: [
      { nome: 'Língua Portuguesa', assuntos: ['Crase', 'Regência', '42'] },
      { nome: 'Direito Penal', assuntos: [] },
      { nome: 'Informática', assuntos: [] },
    ],
  });
});

test('GET /editais/:id encontra registro legado pelo id numérico', async () => {
  const { status, body } = await get('/editais/14');
  assert.equal(status, 200);
  assert.equal(body.id, 'legadoDoc');
  assert.equal(body.dataProva, '2026-08-10');
  assert.deepEqual(body.materias, [{ nome: 'Direito', assuntos: ['Constitucional'] }]);
});

test('GET /editais/:id mantém YYYY-MM-DD e devolve "" para data inválida', async () => {
  assert.equal((await get('/editais/isoDoc')).body.dataProva, '2026-05-03');
  const invalido = await get('/editais/invalidoDoc');
  assert.equal(invalido.status, 200);
  assert.equal(invalido.body.dataProva, '');
  assert.deepEqual(invalido.body.materias, []);
});

test('GET /editais/:id retorna 404 com mensagem padronizada', async () => {
  const { status, body } = await get('/editais/nao-existe');
  assert.equal(status, 404);
  assert.deepEqual(body, { erro: 'Edital não encontrado' });
  assert.equal((await get('/editais/999')).status, 404);
});

test('GET /materias lê disciplinas, deduplica e ordena alfabeticamente', async () => {
  const { status, body } = await get('/materias');
  assert.equal(status, 200);
  assert.deepEqual(body, ['Administração', 'Direito Constitucional', 'Ética', 'Matemática', 'Zoologia']);
});

test('falha do Firestore nas rotas públicas retorna 500 JSON', async () => {
  db.falhar = true;
  for (const rota of ['/editais', '/editais/AbC123xyz', '/materias']) {
    const { status, body } = await get(rota);
    assert.equal(status, 500);
    assert.deepEqual(body, { erro: 'Falha ao carregar os editais' });
  }
});

test('normalizarDataProva cobre todos os formatos aceitos', () => {
  const { normalizarDataProva } = require('../editais');
  assert.equal(normalizarDataProva('21/02/2027'), '2027-02-21');
  assert.equal(normalizarDataProva('1/2/2027'), '2027-02-01');
  assert.equal(normalizarDataProva('2027-02-21'), '2027-02-21');
  assert.equal(normalizarDataProva('2027-02-21T10:00:00.000Z'), '2027-02-21');
  assert.equal(normalizarDataProva(timestamp('2027-02-21T00:00:00Z')), '2027-02-21');
  assert.equal(normalizarDataProva({ _seconds: Date.UTC(2027, 1, 21) / 1000 }), '2027-02-21');
  assert.equal(normalizarDataProva(new Date('invalid')), '');
  assert.equal(normalizarDataProva('31/02/2027'), '');
  assert.equal(normalizarDataProva('a definir'), '');
  assert.equal(normalizarDataProva(''), '');
  assert.equal(normalizarDataProva(null), '');
});
