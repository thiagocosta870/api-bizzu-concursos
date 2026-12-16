const firebase = require('./firebaseAdmin');
const { normalizarEmail, emailsDonos, permissoesPerfil, permissoesDocumento } = require('./adminAccess');

async function verificar(req, res, next, permissaoRequerida) {
  const bearer = req.get('Authorization')?.match(/^Bearer\s+(\S+)$/i);
  if (!bearer) return res.status(401).json({ erro: 'Envie um token Bearer do Firebase Authentication.' });
  let usuario;
  try {
    usuario = await firebase.obterAuth().verifyIdToken(bearer[1]);
  } catch {
    return res.status(401).json({ erro: 'Token inválido ou expirado.' });
  }
  const email = normalizarEmail(usuario.email);
  const ehDono = emailsDonos().includes(email);
  let dados = {};
  if (!ehDono && email) {
    const snap = await firebase.obterFirestore().collection('admins').doc(email).get();
    if (!snap.exists || snap.data()?.ativo !== true) {
      return res.status(403).json({ erro: 'Acesso permitido apenas para administradores.' });
    }
    dados = snap.data();
  } else if (!ehDono) {
    return res.status(403).json({ erro: 'Acesso permitido apenas para administradores.' });
  }
  const permissoes = ehDono ? permissoesPerfil('super_admin') : permissoesDocumento(dados);
  if (permissaoRequerida && permissoes[permissaoRequerida] !== true) {
    return res.status(403).json({ erro: 'Você não tem permissão para acessar este módulo.' });
  }
  req.admin = {
    uid: usuario.uid || '', email,
    nome: ehDono ? (typeof usuario.name === 'string' ? usuario.name.trim() : '') : dados.nome || '',
    perfil: ehDono ? 'super_admin' : dados.perfil,
    permissoes, ehDono,
  };
  next();
}

function verificarAdmin(permissaoOuReq, res, next) {
  if (typeof permissaoOuReq === 'string') {
    return (req, resposta, proximo) => verificar(req, resposta, proximo, permissaoOuReq).catch(proximo);
  }
  if (permissaoOuReq && typeof permissaoOuReq.get === 'function') {
    return verificar(permissaoOuReq, res, next).catch(next);
  }
  return (req, resposta, proximo) => verificar(req, resposta, proximo).catch(proximo);
}

module.exports = { verificarAdmin };
