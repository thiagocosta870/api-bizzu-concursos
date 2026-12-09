const { obterAuth } = require('./firebaseAdmin');

async function verificarAdmin(req, res, next) {
  const bearer = req.get('Authorization')?.match(/^Bearer\s+(\S+)$/i);
  if (!bearer) {
    return res.status(401).json({ erro: 'Envie um token Bearer do Firebase Authentication.' });
  }

  const auth = obterAuth();
  let usuario;
  try {
    usuario = await auth.verifyIdToken(bearer[1]);
  } catch {
    return res.status(401).json({ erro: 'Token inválido ou expirado.' });
  }

  const emailsAdmin = (process.env.ADMIN_EMAILS || '')
    .toLowerCase().replace(/\s/g, '').split(',').filter(Boolean);
  const email = typeof usuario.email === 'string' ? usuario.email.trim().toLowerCase() : '';
  if (!email || !emailsAdmin.includes(email)) {
    return res.status(403).json({ erro: 'Acesso permitido apenas para administradores.' });
  }
  req.admin = { uid: usuario.uid || '', email };
  next();
}

module.exports = { verificarAdmin };
