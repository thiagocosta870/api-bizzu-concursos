const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const firebase = require('../firebaseAdmin');
const planos = require('../planosService');
const originalAuth = firebase.obterAuth;
const originalDb = firebase.obterFirestore;
const originalMessaging = firebase.obterMessaging;
const originalError = console.error;
const originalWarn = console.warn;
const originalAdminEmails = process.env.ADMIN_EMAILS;

function criarFirestoreMemoria() {
  let seq = 0;
  let relogio = Date.parse('2026-12-15T12:00:00.000Z');
  const colecoes = new Map();

  const obterMapa = caminho => {
    if (!colecoes.has(caminho)) colecoes.set(caminho, new Map());
    return colecoes.get(caminho);
  };

  const resolverValor = valor => {
    if (valor && typeof valor === 'object' && valor.constructor?.name === 'ServerTimestampTransform') {
      relogio += 1000;
      const d = new Date(relogio);
      return { toDate: () => d };
    }
    return valor;
  };

  const resolverObjeto = obj => {
    const out = {};
    for (const [k, v] of Object.entries(obj || {})) out[k] = resolverValor(v);
    return out;
  };

  const criarDocRef = (caminhoColecao, id) => {
    const mapa = obterMapa(caminhoColecao);
    const caminhoDoc = `${caminhoColecao}/${id}`;
    return {
      id,
      async get() {
        const dados = mapa.get(id);
        return { id, exists: dados !== undefined, data: () => (dados ? { ...dados } : undefined) };
      },
      async set(dados) {
        mapa.set(id, resolverObjeto(dados));
      },
      async update(patch) {
        const atual = mapa.get(id);
        if (!atual) throw new Error('Documento não encontrado');
        mapa.set(id, { ...atual, ...resolverObjeto(patch) });
      },
      collection(sub) {
        return criarCollectionRef(`${caminhoDoc}/${sub}`);
      },
    };
  };

  const criarCollectionRef = caminho => {
    const mapa = obterMapa(caminho);
    return {
      doc(id) {
        return criarDocRef(caminho, id || `doc_${++seq}`);
      },
      async get() {
        return {
          docs: Array.from(mapa.entries()).map(([id, dados]) => ({
            id, exists: true, data: () => ({ ...dados }),
          })),
        };
      },
      where(campo, op, valor) {
        assert.equal(op, '==');
        return {
          async get() {
            return {
              docs: Array.from(mapa.entries())
                .filter(([, dados]) => dados[campo] === valor)
                .map(([id, dados]) => ({ id, exists: true, data: () => ({ ...dados }) })),
            };
          },
        };
      },
    };
  };

  return {
    colecoes,
    collection: nome => criarCollectionRef(nome),
  };
}

function anexoValido(uid, indice = 1, overrides = {}) {
  return {
    url: `https://firebasestorage.googleapis.com/v0/b/bizzu.appspot.com/o/usuarios%2F${uid}%2Fsuporte%2Fimg${indice}.png?alt=media`,
    storagePath: `usuarios/${uid}/suporte/img${indice}.png`,
    nomeArquivo: `img${indice}.png`,
    mimeType: 'image/png',
    tamanhoBytes: 1024 * 200,
    ...overrides,
  };
}

let db;
let server;
let base;
let pushes;
let falharPush;

beforeEach(async () => {
  planos.invalidarCachePlanos();
  console.error = () => {};
  console.warn = () => {};
  process.env.ADMIN_EMAILS = 'admin@bizzu.com';
  db = criarFirestoreMemoria();
  pushes = [];
  falharPush = false;

  await db.collection('usuarios').doc('user-1').set({
    nome: 'Maria Silva',
    email: 'maria@exemplo.com',
    fcmToken: 'fcm-token-maria',
  });
  await db.collection('usuarios').doc('user-2').set({
    nome: 'João Souza',
    email: 'joao@exemplo.com',
  });

  firebase.obterAuth = () => ({
    async verifyIdToken(token) {
      if (token === 'invalido') throw new Error('inválido');
      if (token === 'admin') return { uid: 'admin-1', email: 'admin@bizzu.com', name: 'Suporte Bizzu' };
      return { uid: token, email: `${token}@exemplo.com`, name: `Nome ${token}` };
    },
  });
  firebase.obterFirestore = () => db;
  firebase.obterMessaging = () => ({
    async send(payload) {
      if (falharPush) throw Object.assign(new Error('FCM indisponível'), { code: 'messaging/internal-error' });
      pushes.push(payload);
      return 'msg-fcm-1';
    },
  });

  delete require.cache[require.resolve('../suporteService')];
  delete require.cache[require.resolve('../index')];
  server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  firebase.obterAuth = originalAuth;
  firebase.obterFirestore = originalDb;
  firebase.obterMessaging = originalMessaging;
  console.error = originalError;
  console.warn = originalWarn;
  if (originalAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = originalAdminEmails;
  await new Promise(resolve => server.close(resolve));
});

async function req(method, path, token, body) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json() };
}

test('criação com até 4 imagens, listagem e rejeição de anexos inválidos ou de outro UID', async () => {
  // Sem token -> 401
  assert.equal((await req('GET', '/usuarios/suporte/chamados')).status, 401);

  // 4 imagens válidas (mensagem vazia permitida quando há anexos)
  const anexos4 = [1, 2, 3, 4].map(i => anexoValido('user-1', i));
  const criado = await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'bug',
    assunto: 'Erro ao abrir edital',
    mensagem: '',
    anexos: anexos4,
    plataforma: 'android',
    versaoApp: '2.1.0',
  });
  assert.equal(criado.status, 201);
  assert.equal(criado.body.chamado.uid, 'user-1');
  assert.equal(criado.body.chamado.usuarioNome, 'Maria Silva');
  assert.equal(criado.body.chamado.usuarioEmail, 'maria@exemplo.com');
  assert.equal(criado.body.chamado.status, 'aberto');
  assert.equal(criado.body.chamado.totalAnexos, 4);
  assert.equal(criado.body.chamado.naoLidoAdmin, true);
  assert.equal(criado.body.chamado.naoLidoUsuario, false);
  assert.equal(criado.body.chamado.ultimaMensagem, '[4 imagens anexadas]');
  assert.equal(criado.body.chamado.plataforma, 'android');
  assert.equal(criado.body.mensagem.anexos.length, 4);
  assert.ok(criado.body.chamado.criadoEm.endsWith('Z'));

  // 5 imagens -> 400
  const cinco = await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'bug', assunto: 'Cinco anexos', mensagem: 'Teste',
    anexos: [1, 2, 3, 4, 5].map(i => anexoValido('user-1', i)),
  });
  assert.equal(cinco.status, 400);

  // storagePath de outro UID -> 400
  const outroUid = await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'bug', assunto: 'Caminho indevido', mensagem: 'Teste',
    anexos: [anexoValido('user-2', 1)],
  });
  assert.equal(outroUid.status, 400);

  // Path traversal com .. -> 400
  const traversal = await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'bug', assunto: 'Path traversal', mensagem: 'Teste',
    anexos: [anexoValido('user-1', 1, { storagePath: 'usuarios/user-1/suporte/../segredo.png' })],
  });
  assert.equal(traversal.status, 400);

  // MIME inválido e tamanho > 5MB e URL não Firebase -> 400
  assert.equal((await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'bug', assunto: 'Mime inválido', mensagem: 'Teste',
    anexos: [anexoValido('user-1', 1, { mimeType: 'application/pdf' })],
  })).status, 400);
  assert.equal((await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'bug', assunto: 'Muito grande', mensagem: 'Teste',
    anexos: [anexoValido('user-1', 1, { tamanhoBytes: 5 * 1024 * 1024 + 1 })],
  })).status, 400);
  assert.equal((await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'bug', assunto: 'URL externa', mensagem: 'Teste',
    anexos: [anexoValido('user-1', 1, { url: 'https://evil.example.com/img.png' })],
  })).status, 400);
});

test('limite anti-spam de 5 chamados não resolvidos por usuário', async () => {
  for (let i = 1; i <= 5; i++) {
    const res = await req('POST', '/usuarios/suporte/chamados', 'user-2', {
      categoria: 'duvida', assunto: `Chamado número ${i}`, mensagem: `Detalhes do chamado ${i}`,
    });
    assert.equal(res.status, 201);
  }
  const sexto = await req('POST', '/usuarios/suporte/chamados', 'user-2', {
    categoria: 'duvida', assunto: 'Sexto chamado', mensagem: 'Deve ser bloqueado',
  });
  assert.equal(sexto.status, 429);
  assert.equal(sexto.body.codigo, 'SUPORTE_LIMITE_CHAMADOS');

  // Resolvendo um dos 5 libera abertura de novo chamado.
  const lista = await req('GET', '/usuarios/suporte/chamados', 'user-2');
  assert.equal(lista.body.chamados.length, 5);
  const patch = await req('PATCH', `/admin/suporte/chamados/${lista.body.chamados[0].id}/status`, 'admin', {
    status: 'resolvido',
  });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.chamado.status, 'resolvido');

  const liberado = await req('POST', '/usuarios/suporte/chamados', 'user-2', {
    categoria: 'sugestao', assunto: 'Agora liberado', mensagem: 'Abriu após resolver um',
  });
  assert.equal(liberado.status, 201);
});

test('isolamento por UID (403), fluxo completo de mensagens, resposta admin com push e resiliência de FCM', async () => {
  const criado = await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'edital', assunto: 'Dúvida no edital PMPE', mensagem: 'Faltou uma matéria no cronograma.',
  });
  assert.equal(criado.status, 201);
  const id = criado.body.chamado.id;

  // Outro usuário não pode ver nem enviar mensagem -> 403
  assert.equal((await req('GET', `/usuarios/suporte/chamados/${id}`, 'user-2')).status, 403);
  assert.equal((await req('POST', `/usuarios/suporte/chamados/${id}/mensagens`, 'user-2', {
    texto: 'Tentativa indevida',
  })).status, 403);

  // Usuário comum não acessa rotas admin -> 403
  assert.equal((await req('GET', '/admin/suporte/chamados', 'user-1')).status, 403);

  // Admin lista com resumo e filtros
  const listaAdmin = await req('GET', '/admin/suporte/chamados?status=aberto&categoria=edital&busca=maria', 'admin');
  assert.equal(listaAdmin.status, 200);
  assert.deepEqual(listaAdmin.body.resumo, { total: 1, abertos: 1, respondidos: 0, resolvidos: 0, naoLidos: 1 });
  assert.equal(listaAdmin.body.chamados.length, 1);

  // Admin abre chamado -> marca naoLidoAdmin: false
  const detalheAdmin = await req('GET', `/admin/suporte/chamados/${id}`, 'admin');
  assert.equal(detalheAdmin.status, 200);
  assert.equal(detalheAdmin.body.chamado.naoLidoAdmin, false);
  assert.equal(detalheAdmin.body.mensagens.length, 1);

  // Admin responde com push (padrão notificarPush: true)
  const respAdmin = await req('POST', `/admin/suporte/chamados/${id}/responder`, 'admin', {
    texto: 'Já atualizamos o edital da PMPE, confira no aplicativo!',
  });
  assert.equal(respAdmin.status, 200);
  assert.equal(respAdmin.body.pushEnviado, true);
  assert.equal(respAdmin.body.chamado.status, 'respondido');
  assert.equal(respAdmin.body.chamado.naoLidoUsuario, true);
  assert.equal(respAdmin.body.mensagem.autorTipo, 'admin');
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].token, 'fcm-token-maria');
  assert.equal(pushes[0].data.chamadoId, id);

  // Notificação interna gravada em usuarios/{uid}/notificacoes
  const notifs = await db.collection('usuarios').doc('user-1').collection('notificacoes').get();
  assert.equal(notifs.docs.length, 1);
  assert.equal(notifs.docs[0].data().titulo, 'Resposta no seu suporte');
  assert.equal(notifs.docs[0].data().tipo, 'suporte');
  assert.equal(notifs.docs[0].data().chamadoId, id);
  assert.equal(notifs.docs[0].data().lida, false);

  // Usuário abre o chamado -> marca naoLidoUsuario: false e recebe mensagens em ordem crescente
  const detalheUser = await req('GET', `/usuarios/suporte/chamados/${id}`, 'user-1');
  assert.equal(detalheUser.status, 200);
  assert.equal(detalheUser.body.chamado.naoLidoUsuario, false);
  assert.deepEqual(detalheUser.body.mensagens.map(m => m.autorTipo), ['usuario', 'admin']);

  // Usuário envia nova mensagem com 2 anexos -> reabre chamado e soma totalAnexos
  const novaMsg = await req('POST', `/usuarios/suporte/chamados/${id}/mensagens`, 'user-1', {
    texto: 'Obrigado, seguem os prints.',
    anexos: [anexoValido('user-1', 10), anexoValido('user-1', 11)],
  });
  assert.equal(novaMsg.status, 201);
  assert.equal(novaMsg.body.chamado.status, 'aberto');
  assert.equal(novaMsg.body.chamado.naoLidoAdmin, true);
  assert.equal(novaMsg.body.chamado.totalAnexos, 2);

  // Falha de FCM não quebra a resposta do admin e retorna pushEnviado: false
  falharPush = true;
  const respFalhaPush = await req('POST', `/admin/suporte/chamados/${id}/responder`, 'admin', {
    texto: 'Confirmado, chamado encerrado.',
    status: 'resolvido',
  });
  assert.equal(respFalhaPush.status, 200);
  assert.equal(respFalhaPush.body.pushEnviado, false);
  assert.equal(respFalhaPush.body.chamado.status, 'resolvido');
});

test('suporte aceita mensagem e texto, limite de 10000 e texto vazio com anexo', async () => {
  const caminho = '/usuarios/suporte/chamados';
  const abertura = await req('POST', caminho, 'user-1', {
    categoria: 'duvida', assunto: 'Limite de texto', texto: 'a'.repeat(10000),
  });
  assert.equal(abertura.status, 201);
  assert.equal(abertura.body.mensagem.texto.length, 10000);
  const id = abertura.body.chamado.id;
  const mensagens = `${caminho}/${id}/mensagens`;
  for (const campo of ['mensagem', 'texto']) {
    const resposta = await req('POST', mensagens, 'user-1', { [campo]: 'b'.repeat(10000) });
    assert.equal(resposta.status, 201);
    assert.equal(resposta.body.mensagem.texto.length, 10000);
    const admin = await req('POST', `/admin/suporte/chamados/${id}/responder`, 'admin', { [campo]: 'c'.repeat(10000), notificarPush: false });
    assert.equal(admin.status, 200);
    assert.equal(admin.body.mensagem.texto.length, 10000);
  }
  assert.equal((await req('POST', mensagens, 'user-1', { mensagem: '', anexos: [anexoValido('user-1')] })).status, 201);
  const adminAnexo = await req('POST', `/admin/suporte/chamados/${id}/responder`, 'admin', {
    mensagem: '', anexos: [anexoValido('user-1', 12)], notificarPush: false,
  });
  assert.equal(adminAnexo.status, 200);
  assert.equal(adminAnexo.body.mensagem.anexos.length, 1);
  for (const [rota, token, body] of [
    [caminho, 'user-2', { categoria: 'duvida', assunto: 'Texto longo', mensagem: 'x'.repeat(10001) }],
    [mensagens, 'user-1', { texto: 'x'.repeat(10001) }],
    [`/admin/suporte/chamados/${id}/responder`, 'admin', { mensagem: 'x'.repeat(10001) }],
    [mensagens, 'user-1', { mensagem: '' }],
  ]) {
    const erro = await req('POST', rota, token, body);
    assert.equal(erro.status, 400);
    assert.equal(erro.body.erro, 'A mensagem deve ter entre 2 e 10000 caracteres.');
  }
});

test('chamado registra prioridade conforme plano efetivo', async () => {
  await db.collection('usuarios').doc('user-1').update({ plano: 'pro', planoStatus: 'ativo' });
  const pro = await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'duvida', assunto: 'Prioridade Pro', mensagem: 'Ajuda com o edital',
  });
  assert.equal(pro.status, 201);
  assert.equal(pro.body.chamado.prioritario, true);
  assert.equal(pro.body.chamado.planoUsuario, 'pro');
  await db.collection('usuarios').doc('user-1').update({ planoExpiraEm: '2020-01-01T00:00:00.000Z' });
  const free = await req('POST', '/usuarios/suporte/chamados', 'user-1', {
    categoria: 'duvida', assunto: 'Plano expirado', mensagem: 'Ajuda com o edital',
  });
  assert.equal(free.status, 201);
  assert.equal(free.body.chamado.prioritario, false);
  assert.equal(free.body.chamado.planoUsuario, 'free');
  const lista = await req('GET', '/admin/suporte/chamados', 'admin');
  assert.equal(lista.body.chamados.length, 2);
  assert.equal(lista.body.chamados.filter(item => item.prioritario).length, 1);
});
