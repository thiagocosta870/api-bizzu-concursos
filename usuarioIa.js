const firebase = require('./firebaseAdmin');

function ehEmailAdmin(email) {
  const normalizado = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizado) return false;
  const admins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(normalizado);
}

async function verificarUsuario(req, res, next) {
  const bearer = req.get('Authorization')?.match(/^Bearer\s+(\S+)$/i);
  if (!bearer) return res.status(401).json({ erro: 'Envie um token Bearer do Firebase Authentication.' });
  let usuario;
  try {
    usuario = await firebase.obterAuth().verifyIdToken(bearer[1], true);
  } catch {
    return res.status(401).json({ erro: 'Token inválido, expirado ou revogado.' });
  }
  if (!usuario.uid) return res.status(401).json({ erro: 'Token sem UID válido.' });
  const email = typeof usuario.email === 'string' ? usuario.email.trim().toLowerCase() : '';
  const nome = typeof usuario.name === 'string' ? usuario.name.trim() : '';
  req.user = { uid: usuario.uid, email, nome, isAdmin: ehEmailAdmin(email) };
  next();
}

// Ponto único para validar assinatura Pro futuramente. Cota compartilhada entre
// as duas etapas, por dia UTC; reserva atomicamente para evitar corrida e estorna
// automaticamente em falhas internas ou da IA (422, 502, 503, 504, etc.).
async function verificarAcessoIa(req, res, next) {
  if (req.user?.isAdmin || ehEmailAdmin(req.user?.email)) return next();
  const configurado = Number(process.env.USER_AI_DAILY_LIMIT ?? 5);
  if (!Number.isSafeInteger(configurado) || configurado < 0) {
    return res.status(503).json({ erro: 'Limite de IA configurado incorretamente.' });
  }
  const agora = new Date();
  const dia = agora.toISOString().slice(0, 10);
  const db = firebase.obterFirestore();
  // Coleção interna: não contém PDFs, prompts, e-mails ou resultados extraídos.
  const ref = db.collection('user_ai_usage').doc(req.user.uid).collection('dias').doc(dia);
  const permitido = await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    const total = snapshot.exists ? snapshot.data().total : 0;
    if (!Number.isSafeInteger(total) || total < 0) throw new Error('Contador de IA inválido.');
    if (total >= configurado) return false;
    transaction.set(ref, { total: total + 1 });
    return true;
  });
  if (!permitido) {
    const retryAfterSegundos = Math.ceil((Date.parse(dia + 'T00:00:00Z') + 86400000 - agora.getTime()) / 1000);
    res.set('Retry-After', String(retryAfterSegundos));
    return res.status(429).json({ erro: 'Limite diário de extrações atingido. Tente novamente no próximo dia UTC.',
      codigo: 'USER_AI_DAILY_LIMIT', limite: configurado, retryAfterSegundos });
  }
  req.cotaIaReservada = { db, ref };
  next();
}

async function estornarCotaIa(req) {
  const reserva = req?.cotaIaReservada;
  if (!reserva) return;
  req.cotaIaReservada = null;
  try {
    await reserva.db.runTransaction(async transaction => {
      const snapshot = await transaction.get(reserva.ref);
      const total = snapshot.exists ? snapshot.data().total : 0;
      if (!Number.isSafeInteger(total) || total <= 0) return;
      transaction.set(reserva.ref, { total: total - 1 });
    });
  } catch (error) {
    console.error('Falha ao estornar cota diária de IA:', { name: error?.name });
  }
}

module.exports = { verificarUsuario, verificarAcessoIa, estornarCotaIa };
