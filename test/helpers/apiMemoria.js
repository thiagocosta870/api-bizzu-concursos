const { once } = require('node:events');

function criarBanco() {
  const colecoes = new Map();
  const contadores = new Map();
  let sequencia = 0;
  const mapa = nome => {
    if (!colecoes.has(nome)) colecoes.set(nome, new Map());
    return colecoes.get(nome);
  };
  function collection(nome) {
    return {
      doc(id) {
        const chave = id || `doc-${++sequencia}`;
        const ref = {
          id: chave,
          caminho: `${nome}/${chave}`,
          async get() {
            const dados = mapa(nome).get(chave);
            return { id: chave, exists: dados !== undefined, data: () => dados };
          },
          async set(dados, opcoes) {
            mapa(nome).set(chave, opcoes?.merge ? { ...mapa(nome).get(chave), ...dados } : dados);
          },
          async update(dados) { mapa(nome).set(chave, { ...mapa(nome).get(chave), ...dados }); },
          async delete() { mapa(nome).delete(chave); },
          collection(sub) { return collection(`${nome}/${chave}/${sub}`); },
        };
        return ref;
      },
      async get() {
        return { docs: [...mapa(nome)].map(([id, dados]) => ({ id, exists: true, data: () => dados })) };
      },
      where(campo, operador, valor) {
        if (operador !== '==') throw new Error('Operador não simulado');
        return { get: async () => ({ docs: [...mapa(nome)]
          .filter(([, dados]) => dados[campo] === valor)
          .map(([id, dados]) => ({ id, exists: true, data: () => dados })) }) };
      },
    };
  }
  return {
    collection, mapa,
    async runTransaction(fn) {
      return fn({
        get: async ref => ({ exists: contadores.has(ref.caminho), data: () => ({ total: contadores.get(ref.caminho) }) }),
        set: (ref, dados) => contadores.set(ref.caminho, dados.total),
      });
    },
  };
}

async function iniciarApiMemoria({ simularGemini = false } = {}) {
  const firebase = require('../../firebaseAdmin');
  const planos = require('../../planosService');
  const anteriores = {
    auth: firebase.obterAuth, firestore: firebase.obterFirestore,
    fetch: global.fetch, adminEmails: process.env.ADMIN_EMAILS,
    geminiKey: process.env.GEMINI_API_KEY,
  };
  const banco = criarBanco();
  banco.mapa('editais').set('edital-1', { orgao: 'Prefeitura', cargo: 'Analista', nivel: 'Superior', dataProva: '21/02/2027', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }] });
  banco.mapa('disciplinas').set('disc-1', { nome: 'Português' });
  banco.mapa('usuarios').set('aluno', { nome: 'Aluno', email: 'aluno@exemplo.com' });
  banco.mapa('usuarios').set('pro', { nome: 'Pro', email: 'pro@exemplo.com', plano: 'pro', planoStatus: 'ativo' });
  banco.mapa('admins').set('admin@bizzu.com', { nome: 'Admin', ativo: true, perfil: 'personalizado', permissoes: { planos: true } });
  firebase.obterFirestore = () => banco;
  firebase.obterAuth = () => ({ verifyIdToken: async token => {
    if (token === 'invalido') throw new Error('Token inválido');
    const email = token === 'dona' ? 'dona@bizzu.com' : token === 'admin' ? 'admin@bizzu.com' : `${token}@exemplo.com`;
    return { uid: token, email, name: token };
  } });
  process.env.ADMIN_EMAILS = 'dona@bizzu.com';
  if (simularGemini) {
    process.env.GEMINI_API_KEY = 'teste-local';
    global.fetch = async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
        cargoEncontrado: true, cargosDisponiveis: ['Analista'], orgao: 'Prefeitura', cargo: 'Analista',
        nivel: 'Superior', dataProva: '', materias: [{ nome: 'Português', assuntos: ['Sintaxe'] }],
      }) }] } }],
    }) });
  }
  planos.invalidarCachePlanos();
  const server = require('../../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    banco, base: `http://127.0.0.1:${server.address().port}`,
    fetchHttp: anteriores.fetch,
    async fechar() {
      await new Promise(resolve => server.close(resolve));
      firebase.obterAuth = anteriores.auth;
      firebase.obterFirestore = anteriores.firestore;
      global.fetch = anteriores.fetch;
      planos.invalidarCachePlanos();
      for (const [key, valor] of [['ADMIN_EMAILS', anteriores.adminEmails], ['GEMINI_API_KEY', anteriores.geminiKey]]) {
        if (valor === undefined) delete process.env[key]; else process.env[key] = valor;
      }
    },
  };
}

module.exports = { iniciarApiMemoria };
