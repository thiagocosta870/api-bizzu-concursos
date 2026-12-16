const firebase = require('./firebaseAdmin');
const { normalizarEmail, emailsDonos } = require('./adminAccess');

function ehEmailAdmin(email) {
  const normalizado = normalizarEmail(email);
  if (!normalizado) return false;
  return emailsDonos().includes(normalizado);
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

// Ponto único para validar assinatura Pro futuramente.
// - etapa 'extrair-cargo': consome USER_AI_DAILY_LIMIT (padrão 5/dia UTC).
// - etapa 'cargos': usa limite anti-abuso separado USER_AI_CARGOS_DAILY_LIMIT (padrão 20/dia UTC).
// Reserva atomicamente para evitar corrida e estorna em falhas internas/da IA.
function criarVerificadorAcessoIa(etapa = 'extrair-cargo') {
  const ehCargos = etapa === 'cargos';
  return async function verificarAcessoIaEtapa(req, res, next) {
    if (req.user?.isAdmin || ehEmailAdmin(req.user?.email)) return next();
    if (req.user?.email) {
      const adminSnap = await firebase.obterFirestore().collection('admins').doc(req.user.email).get();
      if (adminSnap.exists && adminSnap.data()?.ativo === true) return next();
    }
    const envVar = ehCargos ? process.env.USER_AI_CARGOS_DAILY_LIMIT : process.env.USER_AI_DAILY_LIMIT;
    const padrao = ehCargos ? 20 : 5;
    const configurado = Number(envVar ?? padrao);
    if (!Number.isSafeInteger(configurado) || configurado < 0) {
      return res.status(503).json({ erro: 'Limite de IA configurado incorretamente.' });
    }
    const agora = new Date();
    const dia = agora.toISOString().slice(0, 10);
    const chaveDia = ehCargos ? `${dia}_cargos` : dia;
    const db = firebase.obterFirestore();
    // Coleção interna: não contém PDFs, prompts, e-mails ou resultados extraídos.
    const ref = db.collection('user_ai_usage').doc(req.user.uid).collection('dias').doc(chaveDia);
    const resultado = await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const total = snapshot.exists ? snapshot.data().total : 0;
      if (!Number.isSafeInteger(total) || total < 0) throw new Error('Contador de IA inválido.');
      if (total >= configurado) return { permitido: false, usado: total };
      transaction.set(ref, { total: total + 1 });
      return { permitido: true, usado: total + 1 };
    });
    if (!resultado.permitido) {
      const retryAfterSegundos = Math.ceil((Date.parse(dia + 'T00:00:00Z') + 86400000 - agora.getTime()) / 1000);
      console.warn('Limite diário de IA atingido:', {
        uid: req.user.uid,
        etapa,
        limite: configurado,
        usado: resultado.usado,
        adminBypass: false,
      });
      res.set('Retry-After', String(retryAfterSegundos));
      const erro = ehCargos
        ? 'Limite diário de análises de editais atingido. Tente novamente no próximo dia UTC.'
        : 'Limite diário de extrações atingido. Tente novamente no próximo dia UTC.';
      return res.status(429).json({
        erro,
        message: erro,
        codigo: 'USER_AI_DAILY_LIMIT',
        limite: configurado,
        retryAfterSegundos,
      });
    }
    req.cotaIaReservada = { db, ref };
    next();
  };
}

const verificarAcessoIa = criarVerificadorAcessoIa('extrair-cargo');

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

module.exports = { verificarUsuario, verificarAcessoIa, criarVerificadorAcessoIa, estornarCotaIa };
