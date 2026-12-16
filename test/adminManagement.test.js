const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const firebase = require('../firebaseAdmin');
const { permissoesPerfil } = require('../adminAccess');

test('administradores: permissões, CRUD, Google, senha e proteção da conta Dona', async t => {
  const authOriginal = firebase.obterAuth;
  const dbOriginal = firebase.obterFirestore;
  const emailsOriginal = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = ' Dona@Bizzu.com ';
  const documentos = new Map();
  const usuarios = new Map();
  let sequencia = 0;
  const eventosAuth = [];
  const colecao = {
    doc(email) {
      return {
        async get() { return { id: email, exists: documentos.has(email), data: () => documentos.get(email) }; },
        async create(dados) { assert.ok(!documentos.has(email)); documentos.set(email, dados); },
        async update(dados) { documentos.set(email, { ...documentos.get(email), ...dados }); },
        async delete() { documentos.delete(email); },
      };
    },
    async get() { return { docs: [...documentos].map(([id, dados]) => ({ id, data: () => dados })) }; },
  };
  firebase.obterFirestore = () => ({ collection: nome => { assert.equal(nome, 'admins'); return colecao; } });
  firebase.obterAuth = () => ({
    async verifyIdToken(token) {
      if (token === 'invalido') throw new Error('inválido');
      return { uid: `uid-${token}`, email: token === 'dona' ? 'DONA@BIZZU.COM' : `${token}@bizzu.com`, name: token };
    },
    async getUserByEmail(email) {
      if (!usuarios.has(email)) throw Object.assign(new Error('não encontrado'), { code: 'auth/user-not-found' });
      return usuarios.get(email);
    },
    async createUser(dados) {
      eventosAuth.push({ tipo: 'create', dados });
      const usuario = { uid: `novo-${++sequencia}`, email: dados.email };
      usuarios.set(dados.email, usuario);
      return usuario;
    },
    async updateUser(uid, dados) {
      eventosAuth.push({ tipo: 'update', uid, dados });
      return { uid };
    },
  });
  const server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    firebase.obterAuth = authOriginal;
    firebase.obterFirestore = dbOriginal;
    if (emailsOriginal === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = emailsOriginal;
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function requisitar(metodo, rota, token, body) {
    const resposta = await fetch(base + rota, { method: metodo,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: resposta.status, body: await resposta.json() };
  }
  assert.equal((await requisitar('GET', '/admin/me')).status, 401);
  assert.equal((await requisitar('GET', '/admin/me', 'invalido')).status, 401);
  assert.equal((await requisitar('GET', '/admin/me', 'aluno')).status, 403);
  const meDona = await requisitar('GET', '/admin/me', 'dona');
  assert.equal(meDona.status, 200);
  assert.equal(meDona.body.ehDono, true);
  assert.deepEqual(meDona.body.permissoes, permissoesPerfil('super_admin'));
  const listaInicial = await requisitar('GET', '/admin/admins', 'dona');
  assert.equal(listaInicial.body.admins.length, 1);
  assert.equal(listaInicial.body.admins[0].email, 'dona@bizzu.com');
  const baseAdmin = { nome: 'Ana Conteúdo', email: ' ANA@BIZZU.COM ', perfil: 'personalizado',
    permissoes: { ...permissoesPerfil('conteudo'), admins: true } };
  const google = await requisitar('POST', '/admin/admins', 'dona', baseAdmin);
  assert.equal(google.status, 201);
  assert.equal(google.body.admin.uid, null);
  assert.equal(google.body.admin.usaSenha, false);
  assert.equal(eventosAuth.length, 0);
  assert.equal((await requisitar('GET', '/admin/me', 'ana')).status, 200);
  const { criarVerificadorAcessoIa } = require('../usuarioIa');
  let avancou = false;
  await criarVerificadorAcessoIa('cargos')({ user: { uid: 'uid-ana', email: 'ana@bizzu.com' } }, {}, () => { avancou = true; });
  assert.equal(avancou, true, 'admin dinâmico ativo ignora a cota diária de IA');
  assert.equal((await requisitar('GET', '/admin/suporte/chamados', 'ana')).status, 403);
  assert.equal((await requisitar('GET', '/admin/notificacoes', 'ana')).status, 403);
  assert.equal((await requisitar('POST', '/admin/extrair-cargos', 'ana', {})).status, 400);
  const semPermissao = { ...baseAdmin, email: 'beto@bizzu.com', permissoes: permissoesPerfil('suporte') };
  assert.equal((await requisitar('POST', '/admin/admins', 'ana', semPermissao)).status, 201);
  assert.equal((await requisitar('GET', '/admin/admins', 'beto')).status, 403);
  assert.equal((await requisitar('PATCH', '/admin/admins/ana@bizzu.com', 'ana', { ativo: false })).status, 403);
  assert.equal((await requisitar('PATCH', '/admin/admins/ana@bizzu.com', 'ana', { permissoes: permissoesPerfil('conteudo') })).status, 403);
  assert.equal((await requisitar('POST', '/admin/admins', 'dona', { ...baseAdmin, email: 'dona@bizzu.com' })).status, 403);
  assert.equal((await requisitar('PATCH', '/admin/admins/dona@bizzu.com', 'dona', { ativo: false })).status, 403);
  assert.equal((await requisitar('DELETE', '/admin/admins/dona@bizzu.com', 'dona')).status, 403);
  assert.equal((await requisitar('DELETE', '/admin/admins/ana@bizzu.com', 'ana')).status, 403);
  const comSenha = await requisitar('POST', '/admin/admins', 'dona', {
    ...baseAdmin, email: 'carla@bizzu.com', criarAcessoSenha: true, senhaInicial: 'senhaInicial',
  });
  assert.equal(comSenha.status, 201);
  assert.equal(comSenha.body.admin.usaSenha, true);
  assert.equal(eventosAuth[0].tipo, 'create');
  assert.equal(eventosAuth[0].dados.emailVerified, true);
  usuarios.set('existente@bizzu.com', { uid: 'google-uid', email: 'existente@bizzu.com' });
  const existente = await requisitar('POST', '/admin/admins', 'dona', {
    ...baseAdmin, email: 'existente@bizzu.com', criarAcessoSenha: true, senhaInicial: 'novaSenha',
  });
  assert.equal(existente.status, 201);
  assert.equal(existente.body.admin.uid, 'google-uid');
  assert.equal(eventosAuth[1].tipo, 'update');
  usuarios.set('google@bizzu.com', { uid: 'google-only-uid', email: 'google@bizzu.com' });
  const googleExistente = await requisitar('POST', '/admin/admins', 'dona', { ...baseAdmin, email: 'google@bizzu.com' });
  assert.equal(googleExistente.status, 201);
  assert.equal(googleExistente.body.admin.uid, 'google-only-uid');
  assert.equal(eventosAuth.length, 2);
  const alterado = await requisitar('PATCH', '/admin/admins/ana@bizzu.com', 'dona', { novaSenha: 'senhaNova', nome: 'Ana Nova' });
  assert.equal(alterado.status, 200);
  assert.equal(alterado.body.admin.usaSenha, true);
  assert.equal(alterado.body.admin.nome, 'Ana Nova');
  assert.equal((await requisitar('DELETE', '/admin/admins/beto@bizzu.com', 'dona')).status, 200);
  assert.equal((await requisitar('GET', '/admin/me', 'beto')).status, 403);
  assert.equal(usuarios.has('carla@bizzu.com'), true);
});
