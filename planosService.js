const { FieldValue } = require('firebase-admin/firestore');
const firebase = require('./firebaseAdmin');

const RECURSOS = ['importarCatalogoEditais', 'cadastrarComIa', 'timerEstudos', 'revisoes', 'dashboardCompleto', 'materiaisEstudo', 'suportePrioritario'];
const LIMITES = ['concursosAtivos', 'iaListarCargosDia', 'iaExtrairCargoDia', 'anexosPorMaterial'];
const PADRAO = {
  free: {
    nome: 'Grátis', precoMensal: 0, descricao: 'Para começar a organizar seus estudos',
    recursos: { importarCatalogoEditais: true, cadastrarComIa: false, timerEstudos: true, revisoes: true,
      dashboardCompleto: false, materiaisEstudo: true, suportePrioritario: false },
    limites: { concursosAtivos: 1, iaListarCargosDia: 2, iaExtrairCargoDia: 0, anexosPorMaterial: 1 },
  },
  pro: {
    nome: 'Bizzu Pro', precoMensal: 29.99, descricao: 'Acesso completo para acelerar sua aprovação',
    recursos: { importarCatalogoEditais: true, cadastrarComIa: true, timerEstudos: true, revisoes: true,
      dashboardCompleto: true, materiaisEstudo: true, suportePrioritario: true },
    limites: { concursosAtivos: -1, iaListarCargosDia: 20, iaExtrairCargoDia: 5, anexosPorMaterial: 4 },
  },
};

function falha(status, mensagem) { return Object.assign(new Error(mensagem), { status, mensagemPublica: mensagem }); }
function dataIso(valor) {
  if (!valor) return null;
  if (typeof valor.toDate === 'function') return valor.toDate().toISOString();
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === 'string') return valor;
  if (typeof valor.seconds === 'number') return new Date(valor.seconds * 1000).toISOString();
  return null;
}
function mesclarPlano(dados, padrao) {
  const base = dados && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};
  return {
    nome: typeof base.nome === 'string' && base.nome.trim() ? base.nome.trim() : padrao.nome,
    precoMensal: typeof base.precoMensal === 'number' && Number.isFinite(base.precoMensal) && base.precoMensal >= 0 ? base.precoMensal : padrao.precoMensal,
    descricao: typeof base.descricao === 'string' ? base.descricao : padrao.descricao,
    recursos: Object.fromEntries(RECURSOS.map(chave => [chave, typeof base.recursos?.[chave] === 'boolean' ? base.recursos[chave] : padrao.recursos[chave]])),
    limites: Object.fromEntries(LIMITES.map(chave => {
      const valor = base.limites?.[chave];
      return [chave, Number.isSafeInteger(valor) && valor >= -1 && (chave !== 'anexosPorMaterial' || valor >= 0 && valor <= 4)
        ? valor : padrao.limites[chave]];
    })),
  };
}
function mesclarConfig(dados) {
  return { free: mesclarPlano(dados?.free, PADRAO.free), pro: mesclarPlano(dados?.pro, PADRAO.pro),
    atualizadoEm: dataIso(dados?.atualizadoEm), atualizadoPor: typeof dados?.atualizadoPor === 'string' ? dados.atualizadoPor : null };
}
let cache = null;
let geracao = 0;
function invalidarCachePlanos() { cache = null; geracao++; }
async function obterConfigPlanos() {
  if (cache && cache.expira > Date.now()) return cache.valor;
  const geracaoAtual = geracao;
  const snap = await firebase.obterFirestore().collection('configuracoes').doc('planos').get();
  const valor = mesclarConfig(snap.exists ? snap.data() : null);
  if (geracaoAtual === geracao) cache = { valor, expira: Date.now() + 10000 };
  return valor;
}
function resolverPlanoEfetivoUsuario(dadosUsuario = {}, agora = new Date()) {
  const expiracao = dataIso(dadosUsuario?.planoExpiraEm);
  const expiraMs = expiracao ? Date.parse(expiracao) : NaN;
  const expirado = dadosUsuario?.plano === 'pro' && Number.isFinite(expiraMs) && expiraMs <= agora.getTime();
  const prazoValido = !dadosUsuario?.planoExpiraEm || Number.isFinite(expiraMs) && expiraMs > agora.getTime();
  const planoEfetivo = dadosUsuario?.plano === 'pro' && dadosUsuario?.planoStatus === 'ativo' && prazoValido ? 'pro' : 'free';
  return { planoEfetivo, expirado };
}
function validarPlanoConfig(nome, valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor) ||
      typeof valor.nome !== 'string' || !valor.nome.trim() ||
      typeof valor.descricao !== 'string' ||
      typeof valor.precoMensal !== 'number' || !Number.isFinite(valor.precoMensal) || valor.precoMensal < 0) {
    throw falha(400, `Configuração do plano ${nome} inválida.`);
  }
  if (!valor.recursos || typeof valor.recursos !== 'object' || Array.isArray(valor.recursos) ||
      RECURSOS.some(chave => typeof valor.recursos[chave] !== 'boolean') ||
      Object.keys(valor.recursos).some(chave => !RECURSOS.includes(chave))) throw falha(400, `Recursos do plano ${nome} inválidos.`);
  if (!valor.limites || typeof valor.limites !== 'object' || Array.isArray(valor.limites) ||
      LIMITES.some(chave => !Number.isSafeInteger(valor.limites[chave]) || valor.limites[chave] < (chave === 'anexosPorMaterial' ? 0 : -1) ||
        (chave === 'anexosPorMaterial' && valor.limites[chave] > 4)) ||
      Object.keys(valor.limites).some(chave => !LIMITES.includes(chave))) throw falha(400, `Limites do plano ${nome} inválidos.`);
  return { nome: valor.nome.trim(), descricao: valor.descricao, precoMensal: valor.precoMensal,
    recursos: Object.fromEntries(RECURSOS.map(chave => [chave, valor.recursos[chave]])),
    limites: Object.fromEntries(LIMITES.map(chave => [chave, valor.limites[chave]])) };
}
async function salvarConfigPlanos(body, emailAdmin) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw falha(400, 'Envie a configuração dos planos.');
  const dados = { free: validarPlanoConfig('free', body.free), pro: validarPlanoConfig('pro', body.pro),
    atualizadoEm: FieldValue.serverTimestamp(), atualizadoPor: emailAdmin };
  const ref = firebase.obterFirestore().collection('configuracoes').doc('planos');
  await ref.set(dados);
  invalidarCachePlanos();
  return mesclarConfig((await ref.get()).data() || dados);
}
function normalizarUsuario(doc, agora = new Date()) {
  const dados = doc.data() || {};
  const { planoEfetivo } = resolverPlanoEfetivoUsuario(dados, agora);
  return { uid: doc.id, nome: typeof dados.nome === 'string' ? dados.nome : '',
    email: typeof dados.email === 'string' ? dados.email : '', plano: dados.plano === 'pro' ? 'pro' : 'free',
    planoEfetivo, planoStatus: dados.planoStatus || 'ativo', planoOrigem: dados.planoOrigem || null,
    planoExpiraEm: dataIso(dados.planoExpiraEm), planoAtualizadoEm: dataIso(dados.planoAtualizadoEm),
    planoAtualizadoPor: dados.planoAtualizadoPor || null, planoObservacao: dados.planoObservacao || '',
    criadoEm: dataIso(dados.criadoEm) };
}
async function listarUsuariosPlanos() {
  const [config, snap] = await Promise.all([obterConfigPlanos(), firebase.obterFirestore().collection('usuarios').get()]);
  const agora = new Date();
  const usuarios = snap.docs.map(doc => normalizarUsuario(doc, agora));
  const totalProAtivos = usuarios.filter(u => u.planoEfetivo === 'pro').length;
  const totalExpirados = snap.docs.filter(doc => resolverPlanoEfetivoUsuario(doc.data() || {}, agora).expirado).length;
  const vencendoEm7Dias = usuarios.filter(u => u.planoEfetivo === 'pro' && u.planoExpiraEm &&
    Date.parse(u.planoExpiraEm) <= agora.getTime() + 7 * 86400000).length;
  return { resumo: { totalUsuarios: usuarios.length, totalProAtivos, totalFree: usuarios.length - totalProAtivos,
    totalExpirados, vencendoEm7Dias, receitaMensalEstimada: Number((totalProAtivos * config.pro.precoMensal).toFixed(2)) }, usuarios };
}
function validarUid(uid) {
  if (typeof uid !== 'string' || !uid.trim() || uid.includes('/') || /^\.{1,2}$/.test(uid)) throw falha(400, 'UID inválido.');
  return uid.trim();
}
function validarExpiracao(valor) {
  if (valor === null) return null;
  const partes = typeof valor === 'string' && valor.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-](\d{2}):(\d{2}))$/);
  const [ano, mes, dia, hora, minuto, segundo, fusoHora, fusoMinuto] = partes ? partes.slice(1).map(Number) : [];
  if (!partes || mes < 1 || mes > 12 || dia < 1 || dia > new Date(Date.UTC(ano, mes, 0)).getUTCDate() ||
      hora > 23 || minuto > 59 || segundo > 59 || (fusoHora !== undefined && (fusoHora > 23 || fusoMinuto > 59)) ||
      !Number.isFinite(Date.parse(valor))) {
    throw falha(400, 'planoExpiraEm deve ser uma data ISO válida ou null.');
  }
  return new Date(valor).toISOString();
}
async function atualizarPlanoUsuario(uidParam, body, emailAdmin) {
  const uid = validarUid(uidParam);
  if (!body || typeof body !== 'object' || Array.isArray(body) || !['free', 'pro'].includes(body.plano)) throw falha(400, 'Informe plano free ou pro.');
  if (body.planoStatus !== undefined && !['ativo', 'cancelado'].includes(body.planoStatus)) throw falha(400, 'planoStatus inválido.');
  if (body.planoOrigem !== undefined && !['manual_admin', 'pix', 'cortesia', 'google_play'].includes(body.planoOrigem)) throw falha(400, 'planoOrigem inválida.');
  if (body.planoObservacao !== undefined && (typeof body.planoObservacao !== 'string' || body.planoObservacao.length > 1000)) throw falha(400, 'planoObservacao inválida.');
  const expiraEm = body.planoExpiraEm === undefined ? undefined : validarExpiracao(body.planoExpiraEm);
  const ref = firebase.obterFirestore().collection('usuarios').doc(uid);
  const snap = await ref.get();
  if (!snap.exists) throw falha(404, 'Usuário não encontrado.');
  const patch = { plano: body.plano, planoStatus: body.plano === 'free' ? 'ativo' : body.planoStatus ?? 'ativo',
    planoExpiraEm: body.plano === 'free' ? null : expiraEm === undefined ? snap.data()?.planoExpiraEm ?? null : expiraEm,
    planoAtualizadoEm: FieldValue.serverTimestamp(), planoAtualizadoPor: emailAdmin };
  if (body.planoOrigem !== undefined) patch.planoOrigem = body.planoOrigem;
  if (body.planoObservacao !== undefined) patch.planoObservacao = body.planoObservacao;
  await ref.set(patch, { merge: true });
  return { usuario: normalizarUsuario(await ref.get()) };
}

module.exports = { PADRAO, obterConfigPlanos, invalidarCachePlanos, resolverPlanoEfetivoUsuario,
  salvarConfigPlanos, listarUsuariosPlanos, atualizarPlanoUsuario };
