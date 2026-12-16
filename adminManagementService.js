const { FieldValue } = require('firebase-admin/firestore');
const firebase = require('./firebaseAdmin');
const { CHAVES_PERMISSOES, normalizarEmail, emailsDonos, permissoesPerfil, permissoesDocumento } = require('./adminAccess');

function falha(status, mensagem) {
  return Object.assign(new Error(mensagem), { status, mensagemPublica: mensagem });
}
function validarEmail(valor) {
  const email = normalizarEmail(valor);
  if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email) || email.length > 254) throw falha(400, 'Informe um e-mail válido.');
  return email;
}
function validarNome(valor) {
  const nome = typeof valor === 'string' ? valor.trim() : '';
  if (nome.length < 2 || nome.length > 120) throw falha(400, 'Informe um nome entre 2 e 120 caracteres.');
  return nome;
}
function validarPerfil(valor) {
  if (!['super_admin', 'conteudo', 'suporte', 'personalizado'].includes(valor)) throw falha(400, 'Perfil de administrador inválido.');
  return valor;
}
function validarPermissoes(valor, perfil) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor) ||
      Object.keys(valor).some(chave => !CHAVES_PERMISSOES.includes(chave)) ||
      CHAVES_PERMISSOES.some(chave => typeof valor[chave] !== 'boolean')) {
    throw falha(400, 'Informe todas as permissões como booleanos válidos.');
  }
  if (perfil !== 'personalizado') {
    const padrao = permissoesPerfil(perfil);
    if (CHAVES_PERMISSOES.some(chave => valor[chave] !== padrao[chave])) {
      throw falha(400, 'As permissões devem corresponder ao perfil selecionado.');
    }
  }
  return Object.fromEntries(CHAVES_PERMISSOES.map(chave => [chave, valor[chave]]));
}
function validarSenha(valor) {
  if (typeof valor !== 'string' || valor.length < 6) throw falha(400, 'A senha inicial deve ter pelo menos 6 caracteres.');
  return valor;
}
function impedirDono(email) {
  if (emailsDonos().includes(email)) throw falha(403, 'A conta Dona não pode ser alterada.');
}
function serializar(doc) {
  const dados = doc.data();
  return {
    ...dados, email: normalizarEmail(dados.email || doc.id), ehDono: false,
    permissoes: permissoesDocumento(dados),
    criadoEm: dados.criadoEm?.toDate?.().toISOString() ?? dados.criadoEm ?? null,
    atualizadoEm: dados.atualizadoEm?.toDate?.().toISOString() ?? dados.atualizadoEm ?? null,
  };
}
function dono(email) {
  return { email, nome: '', perfil: 'super_admin', ativo: true, ehDono: true,
    permissoes: permissoesPerfil('super_admin'), usaSenha: false, uid: null,
    criadoPor: null, criadoEm: null, atualizadoEm: null };
}
async function buscarAuth(email) {
  try { return await firebase.obterAuth().getUserByEmail(email); }
  catch (error) {
    if (error.code === 'auth/user-not-found') return null;
    throw error;
  }
}
async function vincularSenha(email, nome, senha, existente) {
  if (existente) {
    return firebase.obterAuth().updateUser(existente.uid, { password: senha, displayName: nome, emailVerified: true });
  }
  return firebase.obterAuth().createUser({ email, password: senha, displayName: nome, emailVerified: true });
}

function obterMe(admin) {
  return { email: admin.email, nome: admin.nome, perfil: admin.perfil, ativo: true,
    ehDono: admin.ehDono, permissoes: admin.permissoes };
}
async function listarAdmins() {
  const snap = await firebase.obterFirestore().collection('admins').get();
  const registros = new Map(snap.docs.map(doc => [doc.id, serializar(doc)]));
  for (const email of emailsDonos()) registros.set(email, dono(email));
  return { admins: [...registros.values()].sort((a, b) => a.email.localeCompare(b.email)) };
}
async function criarAdmin(body, admin) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw falha(400, 'Envie um administrador válido.');
  const email = validarEmail(body.email);
  impedirDono(email);
  const nome = validarNome(body.nome);
  const perfil = validarPerfil(body.perfil);
  const permissoes = validarPermissoes(body.permissoes, perfil);
  if (body.criarAcessoSenha !== undefined && typeof body.criarAcessoSenha !== 'boolean') throw falha(400, 'criarAcessoSenha deve ser booleano.');
  const senha = body.criarAcessoSenha === true ? validarSenha(body.senhaInicial) : null;
  const ref = firebase.obterFirestore().collection('admins').doc(email);
  if ((await ref.get()).exists) throw falha(409, 'Administrador já cadastrado.');
  const auth = await buscarAuth(email);
  const usuario = senha ? await vincularSenha(email, nome, senha, auth) : auth;
  await ref.create({ email, nome, perfil, ativo: true, permissoes, usaSenha: !!senha,
    uid: usuario?.uid || null, criadoPor: admin.email,
    criadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() });
  return { admin: serializar(await ref.get()) };
}
async function atualizarAdmin(emailParam, body, adminLogado) {
  const email = validarEmail(emailParam);
  impedirDono(email);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw falha(400, 'Envie alterações válidas.');
  const ref = firebase.obterFirestore().collection('admins').doc(email);
  const snap = await ref.get();
  if (!snap.exists) throw falha(404, 'Administrador não encontrado.');
  const dados = snap.data();
  const nome = body.nome === undefined ? dados.nome : validarNome(body.nome);
  const perfil = body.perfil === undefined ? dados.perfil : validarPerfil(body.perfil);
  const permissoes = body.permissoes === undefined ? permissoesDocumento(dados) : validarPermissoes(body.permissoes, perfil);
  if (body.perfil !== undefined && body.permissoes === undefined) validarPermissoes(permissoes, perfil);
  if (body.ativo !== undefined && typeof body.ativo !== 'boolean') throw falha(400, 'ativo deve ser booleano.');
  const ativo = body.ativo === undefined ? dados.ativo : body.ativo;
  if (email === adminLogado.email && (!ativo || !permissoes.admins)) throw falha(403, 'Você não pode remover o próprio acesso de administrador.');
  const senha = body.novaSenha === undefined ? null : validarSenha(body.novaSenha);
  const auth = senha ? await buscarAuth(email) : null;
  const usuario = senha ? await vincularSenha(email, nome, senha, auth) : null;
  await ref.update({ nome, perfil, permissoes, ativo, ...(senha ? { usaSenha: true, uid: usuario.uid } : {}), atualizadoEm: FieldValue.serverTimestamp() });
  return { admin: serializar(await ref.get()) };
}
async function excluirAdmin(emailParam, adminLogado) {
  const email = validarEmail(emailParam);
  impedirDono(email);
  if (email === adminLogado.email) throw falha(403, 'Você não pode excluir a própria conta.');
  const ref = firebase.obterFirestore().collection('admins').doc(email);
  if (!(await ref.get()).exists) throw falha(404, 'Administrador não encontrado.');
  await ref.delete();
  return { excluido: true, email };
}

module.exports = { obterMe, listarAdmins, criarAdmin, atualizarAdmin, excluirAdmin };
