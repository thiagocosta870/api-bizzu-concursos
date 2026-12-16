const CHAVES_PERMISSOES = ['dashboard', 'concursos', 'editais_ia', 'disciplinas', 'usuarios', 'notificacoes', 'suporte', 'planos', 'admins'];
const PERFIS = {
  super_admin: CHAVES_PERMISSOES,
  conteudo: ['dashboard', 'concursos', 'editais_ia', 'disciplinas'],
  suporte: ['dashboard', 'usuarios', 'notificacoes', 'suporte'],
};

const normalizarEmail = valor => typeof valor === 'string' ? valor.trim().toLowerCase() : '';
const emailsDonos = () => [...new Set((process.env.ADMIN_EMAILS || '').split(',').map(normalizarEmail).filter(Boolean))];
const permissoesPerfil = perfil => Object.fromEntries(CHAVES_PERMISSOES.map(chave => [chave, (PERFIS[perfil] || []).includes(chave)]));
const permissoesDocumento = dados => Object.fromEntries(CHAVES_PERMISSOES.map(chave => [chave, dados?.permissoes?.[chave] === true]));

module.exports = { CHAVES_PERMISSOES, PERFIS, normalizarEmail, emailsDonos, permissoesPerfil, permissoesDocumento };
