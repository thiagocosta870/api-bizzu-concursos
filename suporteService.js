const { FieldValue } = require('firebase-admin/firestore');
const firebase = require('./firebaseAdmin');
const { obterConfigPlanos, resolverPlanoEfetivoUsuario } = require('./planosService');

const CATEGORIAS = new Set(['duvida', 'bug', 'sugestao', 'edital', 'privacidade']);
const STATUS_CHAMADO = new Set(['aberto', 'respondido', 'resolvido']);
const STATUS_RESPOSTA = new Set(['respondido', 'resolvido']);
const MIME_TYPES_ANEXO = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ANEXOS_MENSAGEM = 4;
const MAX_TAMANHO_ANEXO_BYTES = 5 * 1024 * 1024;
const MAX_CHAMADOS_ABERTOS = 5;

function falha(status, mensagem, code) {
  return Object.assign(new Error(mensagem), {
    status, mensagemPublica: mensagem, ...(code ? { code } : {}),
  });
}

function texto(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

function normalizarBusca(valor) {
  return texto(valor).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ');
}

function resumirMensagem(conteudo, qtdAnexos = 0) {
  const limpo = texto(conteudo).replace(/\s+/g, ' ');
  if (limpo) {
    const chars = Array.from(limpo);
    return chars.length > 160 ? chars.slice(0, 159).join('') + '…' : limpo;
  }
  if (qtdAnexos === 1) return '[Imagem anexada]';
  if (qtdAnexos > 1) return `[${qtdAnexos} imagens anexadas]`;
  return '';
}

function serializarData(valor) {
  if (!valor) return null;
  if (typeof valor.toDate === 'function') {
    const d = valor.toDate();
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }
  if (valor instanceof Date) return Number.isFinite(valor.getTime()) ? valor.toISOString() : null;
  if (typeof valor === 'string') return valor;
  if (typeof valor === 'object') {
    const segundos = valor.seconds ?? valor._seconds;
    if (typeof segundos === 'number') {
      const d = new Date(segundos * 1000);
      return Number.isFinite(d.getTime()) ? d.toISOString() : null;
    }
  }
  return null;
}

function tempoMs(isoOuValor) {
  const iso = serializarData(isoOuValor);
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : 0;
}

function validarId(id) {
  const limpo = texto(id);
  if (!limpo || limpo.includes('/') || /^\.{1,2}$/.test(limpo)) {
    throw falha(400, 'ID de chamado inválido.');
  }
  return limpo;
}

function validarUrlFirebaseStorage(urlTexto) {
  let parsed;
  try {
    parsed = new URL(urlTexto);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  return host === 'firebasestorage.googleapis.com' ||
    host === 'storage.googleapis.com' ||
    host.endsWith('.firebasestorage.app');
}

function validarAnexosUsuario(anexos, uid) {
  if (anexos === undefined || anexos === null) return [];
  if (!Array.isArray(anexos)) {
    throw falha(400, 'O campo anexos deve ser um array de imagens.');
  }
  if (anexos.length > MAX_ANEXOS_MENSAGEM) {
    throw falha(400, `Envie no máximo ${MAX_ANEXOS_MENSAGEM} imagens por mensagem.`);
  }
  const prefixo = `usuarios/${uid}/suporte/`;
  return anexos.map((item, indice) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw falha(400, `Anexo #${indice + 1} inválido.`);
    }
    const url = texto(item.url);
    const storagePath = texto(item.storagePath);
    const nomeArquivo = texto(item.nomeArquivo);
    const mimeType = texto(item.mimeType).toLowerCase();
    const tamanhoBytes = item.tamanhoBytes;

    if (!MIME_TYPES_ANEXO.has(mimeType)) {
      throw falha(400, 'Tipo de imagem não suportado. Use JPEG, PNG ou WebP.');
    }
    if (typeof tamanhoBytes !== 'number' || !Number.isSafeInteger(tamanhoBytes) ||
        tamanhoBytes <= 0 || tamanhoBytes > MAX_TAMANHO_ANEXO_BYTES) {
      throw falha(400, 'Cada imagem deve ter no máximo 5 MB.');
    }
    if (!storagePath.startsWith(prefixo) || storagePath.length <= prefixo.length ||
        storagePath.includes('..') || storagePath.includes('\\') || storagePath.endsWith('/')) {
      throw falha(400, 'Caminho de armazenamento do anexo inválido para este usuário.');
    }
    if (!validarUrlFirebaseStorage(url)) {
      throw falha(400, 'URL do anexo deve ser uma URL HTTPS válida do Firebase Storage.');
    }
    if (!nomeArquivo || Array.from(nomeArquivo).length > 255) {
      throw falha(400, 'Informe um nome de arquivo válido para o anexo.');
    }
    return { url, storagePath, nomeArquivo, mimeType, tamanhoBytes };
  });
}

function validarTextoMensagem(valor, temAnexos) {
  if (valor != null && typeof valor !== 'string') {
    throw falha(400, 'A mensagem deve ser uma string.');
  }
  const limpo = texto(valor);
  const tamanho = Array.from(limpo).length;
  if (tamanho > 10000) {
    throw falha(400, 'A mensagem deve ter entre 2 e 10000 caracteres.');
  }
  if (!temAnexos && tamanho < 2) {
    throw falha(400, 'A mensagem deve ter entre 2 e 10000 caracteres.');
  }
  return limpo;
}

function formatarChamado(doc, fallbackIso) {
  const dados = doc.data() ?? {};
  const criadoEm = serializarData(dados.criadoEm) || fallbackIso || null;
  const atualizadoEm = serializarData(dados.atualizadoEm) || criadoEm;
  return {
    id: doc.id,
    uid: texto(dados.uid),
    usuarioNome: texto(dados.usuarioNome),
    usuarioEmail: texto(dados.usuarioEmail),
    categoria: texto(dados.categoria),
    assunto: texto(dados.assunto),
    status: texto(dados.status) || 'aberto',
    ultimaMensagem: texto(dados.ultimaMensagem),
    totalAnexos: typeof dados.totalAnexos === 'number' && Number.isFinite(dados.totalAnexos) ? dados.totalAnexos : 0,
    prioritario: dados.prioritario === true,
    planoUsuario: dados.planoUsuario === 'pro' ? 'pro' : 'free',
    naoLidoUsuario: Boolean(dados.naoLidoUsuario),
    naoLidoAdmin: Boolean(dados.naoLidoAdmin),
    ...(texto(dados.plataforma) ? { plataforma: texto(dados.plataforma) } : {}),
    ...(texto(dados.versaoApp) ? { versaoApp: texto(dados.versaoApp) } : {}),
    criadoEm,
    atualizadoEm,
  };
}

function formatarMensagem(doc, fallbackIso) {
  const dados = doc.data() ?? {};
  return {
    id: doc.id,
    autorTipo: texto(dados.autorTipo),
    autorNome: texto(dados.autorNome),
    autorEmail: texto(dados.autorEmail),
    texto: texto(dados.texto),
    anexos: Array.isArray(dados.anexos) ? dados.anexos : [],
    criadoEm: serializarData(dados.criadoEm) || fallbackIso || null,
  };
}

async function obterPerfilUsuario(db, user) {
  try {
    const snap = await db.collection('usuarios').doc(user.uid).get();
    if (snap.exists) {
      const dados = snap.data() ?? {};
      return {
        nome: texto(dados.nome) || texto(dados.displayName) || texto(user.nome) || texto(user.email).split('@')[0] || 'Usuário',
        email: texto(dados.email) || texto(user.email),
        dadosUsuario: dados,
      };
    }
  } catch {
    // Fallback para dados do token caso leitura do perfil falhe.
  }
  return {
    nome: texto(user.nome) || texto(user.email).split('@')[0] || 'Usuário',
    email: texto(user.email),
    dadosUsuario: {},
  };
}

async function listarChamadosUsuario(user) {
  const db = firebase.obterFirestore();
  const snapshot = await db.collection('suporte_chamados').where('uid', '==', user.uid).get();
  const chamados = snapshot.docs
    .map(doc => formatarChamado(doc))
    .sort((a, b) => tempoMs(b.atualizadoEm) - tempoMs(a.atualizadoEm));
  return { chamados };
}

async function criarChamadoUsuario(user, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw falha(400, 'Envie um objeto JSON com categoria, assunto e mensagem.');
  }
  const categoria = texto(body.categoria).toLowerCase();
  if (!CATEGORIAS.has(categoria)) {
    throw falha(400, 'Categoria inválida. Use: duvida, bug, sugestao, edital ou privacidade.');
  }
  const assunto = texto(body.assunto);
  const tamanhoAssunto = Array.from(assunto).length;
  if (tamanhoAssunto < 3 || tamanhoAssunto > 120) {
    throw falha(400, 'O assunto deve ter entre 3 e 120 caracteres.');
  }
  const anexos = validarAnexosUsuario(body.anexos, user.uid);
  const textoMensagem = validarTextoMensagem(body.mensagem ?? body.texto ?? '', anexos.length > 0);
  if (body.plataforma != null && typeof body.plataforma !== 'string') {
    throw falha(400, 'plataforma deve ser uma string.');
  }
  if (body.versaoApp != null && typeof body.versaoApp !== 'string') {
    throw falha(400, 'versaoApp deve ser uma string.');
  }
  const plataforma = texto(body.plataforma).slice(0, 40);
  const versaoApp = texto(body.versaoApp).slice(0, 40);

  const db = firebase.obterFirestore();
  const existentes = await db.collection('suporte_chamados').where('uid', '==', user.uid).get();
  const ativos = existentes.docs.filter(doc => (doc.data()?.status || 'aberto') !== 'resolvido').length;
  if (ativos >= MAX_CHAMADOS_ABERTOS) {
    throw falha(429, `Você já possui ${MAX_CHAMADOS_ABERTOS} chamados em aberto. Aguarde a resolução antes de abrir outro.`, 'SUPORTE_LIMITE_CHAMADOS');
  }

  const perfil = await obterPerfilUsuario(db, user);
  const config = await obterConfigPlanos();
  const { planoEfetivo } = resolverPlanoEfetivoUsuario(perfil.dadosUsuario);
  const agoraIso = new Date().toISOString();
  const agoraTs = FieldValue.serverTimestamp();
  const chamadoRef = db.collection('suporte_chamados').doc();
  const mensagemRef = chamadoRef.collection('mensagens').doc();

  const dadosChamado = {
    uid: user.uid,
    usuarioNome: perfil.nome,
    usuarioEmail: perfil.email,
    categoria,
    assunto,
    status: 'aberto',
    ultimaMensagem: resumirMensagem(textoMensagem, anexos.length),
    totalAnexos: anexos.length,
    prioritario: config[planoEfetivo].recursos.suportePrioritario === true,
    planoUsuario: planoEfetivo,
    naoLidoUsuario: false,
    naoLidoAdmin: true,
    ...(plataforma ? { plataforma } : {}),
    ...(versaoApp ? { versaoApp } : {}),
    criadoEm: agoraTs,
    atualizadoEm: agoraTs,
  };
  const dadosMensagem = {
    autorTipo: 'usuario',
    autorNome: perfil.nome,
    autorEmail: perfil.email,
    texto: textoMensagem,
    anexos,
    criadoEm: agoraTs,
  };

  await chamadoRef.set(dadosChamado);
  await mensagemRef.set(dadosMensagem);

  const [chamadoSnap, mensagemSnap] = await Promise.all([chamadoRef.get(), mensagemRef.get()]);
  return {
    chamado: formatarChamado(chamadoSnap, agoraIso),
    mensagem: formatarMensagem(mensagemSnap, agoraIso),
  };
}

async function obterChamadoUsuario(user, id) {
  const chamadoId = validarId(id);
  const db = firebase.obterFirestore();
  const ref = db.collection('suporte_chamados').doc(chamadoId);
  const doc = await ref.get();
  if (!doc.exists) throw falha(404, 'Chamado não encontrado.');
  if (doc.data()?.uid !== user.uid) {
    throw falha(403, 'Você não tem permissão para acessar este chamado.');
  }
  if (doc.data()?.naoLidoUsuario) {
    await ref.update({ naoLidoUsuario: false });
  }
  const [chamadoSnap, mensagensSnap] = await Promise.all([
    doc.data()?.naoLidoUsuario ? ref.get() : Promise.resolve(doc),
    ref.collection('mensagens').get(),
  ]);
  const mensagens = mensagensSnap.docs
    .map(item => formatarMensagem(item))
    .sort((a, b) => tempoMs(a.criadoEm) - tempoMs(b.criadoEm));
  return {
    chamado: { ...formatarChamado(chamadoSnap), naoLidoUsuario: false },
    mensagens,
  };
}

async function adicionarMensagemUsuario(user, id, body) {
  const chamadoId = validarId(id);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw falha(400, 'Envie um objeto JSON com texto ou anexos.');
  }
  const anexos = validarAnexosUsuario(body.anexos, user.uid);
  const textoMensagem = validarTextoMensagem(body.mensagem ?? body.texto ?? '', anexos.length > 0);

  const db = firebase.obterFirestore();
  const ref = db.collection('suporte_chamados').doc(chamadoId);
  const doc = await ref.get();
  if (!doc.exists) throw falha(404, 'Chamado não encontrado.');
  const dados = doc.data() ?? {};
  if (dados.uid !== user.uid) {
    throw falha(403, 'Você não tem permissão para responder a este chamado.');
  }

  const perfil = await obterPerfilUsuario(db, user);
  const agoraIso = new Date().toISOString();
  const agoraTs = FieldValue.serverTimestamp();
  const mensagemRef = ref.collection('mensagens').doc();
  const totalAnexos = (typeof dados.totalAnexos === 'number' ? dados.totalAnexos : 0) + anexos.length;

  await mensagemRef.set({
    autorTipo: 'usuario',
    autorNome: perfil.nome,
    autorEmail: perfil.email,
    texto: textoMensagem,
    anexos,
    criadoEm: agoraTs,
  });
  await ref.update({
    status: 'aberto',
    naoLidoAdmin: true,
    naoLidoUsuario: false,
    totalAnexos,
    ultimaMensagem: resumirMensagem(textoMensagem, anexos.length),
    atualizadoEm: agoraTs,
  });

  const [chamadoSnap, mensagemSnap] = await Promise.all([ref.get(), mensagemRef.get()]);
  return {
    chamado: formatarChamado(chamadoSnap, agoraIso),
    mensagem: formatarMensagem(mensagemSnap, agoraIso),
  };
}

async function listarChamadosAdmin(query = {}) {
  const statusFiltro = texto(query.status).toLowerCase();
  const categoriaFiltro = texto(query.categoria).toLowerCase();
  const buscaFiltro = normalizarBusca(query.busca);

  if (statusFiltro && !STATUS_CHAMADO.has(statusFiltro)) {
    throw falha(400, 'status deve ser aberto, respondido ou resolvido.');
  }
  if (categoriaFiltro && !CATEGORIAS.has(categoriaFiltro)) {
    throw falha(400, 'categoria deve ser duvida, bug, sugestao, edital ou privacidade.');
  }

  const db = firebase.obterFirestore();
  const snapshot = await db.collection('suporte_chamados').get();
  const todos = snapshot.docs.map(doc => formatarChamado(doc));

  const resumo = { total: todos.length, abertos: 0, respondidos: 0, resolvidos: 0, naoLidos: 0 };
  for (const item of todos) {
    if (item.status === 'aberto') resumo.abertos++;
    else if (item.status === 'respondido') resumo.respondidos++;
    else if (item.status === 'resolvido') resumo.resolvidos++;
    if (item.naoLidoAdmin) resumo.naoLidos++;
  }

  const chamados = todos
    .filter(item => {
      if (statusFiltro && item.status !== statusFiltro) return false;
      if (categoriaFiltro && item.categoria !== categoriaFiltro) return false;
      if (buscaFiltro) {
        const alvo = normalizarBusca(`${item.assunto} ${item.usuarioNome} ${item.usuarioEmail}`);
        if (!alvo.includes(buscaFiltro)) return false;
      }
      return true;
    })
    .sort((a, b) => tempoMs(b.atualizadoEm) - tempoMs(a.atualizadoEm));

  return { resumo, chamados };
}

async function obterChamadoAdmin(id) {
  const chamadoId = validarId(id);
  const db = firebase.obterFirestore();
  const ref = db.collection('suporte_chamados').doc(chamadoId);
  const doc = await ref.get();
  if (!doc.exists) throw falha(404, 'Chamado não encontrado.');
  if (doc.data()?.naoLidoAdmin) {
    await ref.update({ naoLidoAdmin: false });
  }
  const [chamadoSnap, mensagensSnap] = await Promise.all([
    doc.data()?.naoLidoAdmin ? ref.get() : Promise.resolve(doc),
    ref.collection('mensagens').get(),
  ]);
  const mensagens = mensagensSnap.docs
    .map(item => formatarMensagem(item))
    .sort((a, b) => tempoMs(a.criadoEm) - tempoMs(b.criadoEm));
  return {
    chamado: { ...formatarChamado(chamadoSnap), naoLidoAdmin: false },
    mensagens,
  };
}

async function enviarNotificacaoResposta(db, uid, chamadoId, resumoTexto) {
  const titulo = 'Resposta no seu suporte';
  try {
    await db.collection('usuarios').doc(uid).collection('notificacoes').doc().set({
      titulo,
      mensagem: resumoTexto,
      lida: false,
      timestamp: FieldValue.serverTimestamp(),
      tipo: 'suporte',
      chamadoId,
    });
  } catch (error) {
    console.warn('Falha ao gravar notificação interna de suporte:', { name: error?.name });
  }

  try {
    const usuarioSnap = await db.collection('usuarios').doc(uid).get();
    if (!usuarioSnap.exists) return false;
    const dadosUsuario = usuarioSnap.data() ?? {};
    const tokens = Array.from(new Set([
      dadosUsuario.fcmToken,
      ...(Array.isArray(dadosUsuario.fcmTokens) ? dadosUsuario.fcmTokens : []),
    ].map(texto).filter(Boolean)));
    if (!tokens.length) return false;

    const messaging = firebase.obterMessaging();
    if (tokens.length === 1 && typeof messaging.send === 'function') {
      await messaging.send({
        token: tokens[0],
        notification: { title: titulo, body: resumoTexto },
        android: { priority: 'high' },
        apns: { payload: { aps: { sound: 'default' } } },
        data: { tipo: 'suporte', chamadoId },
      });
      return true;
    }
    if (typeof messaging.sendEachForMulticast === 'function') {
      const resultado = await messaging.sendEachForMulticast({
        tokens,
        notification: { title: titulo, body: resumoTexto },
        android: { priority: 'high' },
        apns: { payload: { aps: { sound: 'default' } } },
        data: { tipo: 'suporte', chamadoId },
      });
      return resultado.successCount > 0;
    }
    return false;
  } catch (error) {
    console.warn('Falha ao enviar push FCM de suporte:', { name: error?.name, code: error?.code });
    return false;
  }
}

async function responderChamadoAdmin(admin, id, body) {
  const chamadoId = validarId(id);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw falha(400, 'Envie um objeto JSON com texto da resposta.');
  }
  const status = body.status === undefined ? 'respondido' : texto(body.status).toLowerCase();
  if (!STATUS_RESPOSTA.has(status)) {
    throw falha(400, 'status deve ser respondido ou resolvido.');
  }
  if (body.notificarPush !== undefined && typeof body.notificarPush !== 'boolean') {
    throw falha(400, 'notificarPush deve ser um booleano.');
  }
  const notificarPush = body.notificarPush !== false;

  const db = firebase.obterFirestore();
  const ref = db.collection('suporte_chamados').doc(chamadoId);
  const doc = await ref.get();
  if (!doc.exists) throw falha(404, 'Chamado não encontrado.');
  const dados = doc.data() ?? {};
  const anexos = validarAnexosUsuario(body.anexos, texto(dados.uid));
  const textoResposta = validarTextoMensagem(body.mensagem ?? body.texto ?? '', anexos.length > 0);

  const agoraIso = new Date().toISOString();
  const agoraTs = FieldValue.serverTimestamp();
  const mensagemRef = ref.collection('mensagens').doc();
  const resumoTexto = resumirMensagem(textoResposta, anexos.length);

  await mensagemRef.set({
    autorTipo: 'admin',
    autorNome: texto(admin.nome) || 'Equipe Bizzu',
    autorEmail: texto(admin.email),
    texto: textoResposta,
    anexos,
    criadoEm: agoraTs,
  });
  await ref.update({
    status,
    ultimaMensagem: resumoTexto,
    totalAnexos: (typeof dados.totalAnexos === 'number' ? dados.totalAnexos : 0) + anexos.length,
    atualizadoEm: agoraTs,
    naoLidoUsuario: true,
    naoLidoAdmin: false,
  });

  let pushEnviado = false;
  if (notificarPush && texto(dados.uid)) {
    pushEnviado = await enviarNotificacaoResposta(db, texto(dados.uid), chamadoId, resumoTexto);
  }

  const [chamadoSnap, mensagemSnap] = await Promise.all([ref.get(), mensagemRef.get()]);
  return {
    chamado: formatarChamado(chamadoSnap, agoraIso),
    mensagem: formatarMensagem(mensagemSnap, agoraIso),
    pushEnviado,
  };
}

async function atualizarStatusChamadoAdmin(id, body) {
  const chamadoId = validarId(id);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw falha(400, 'Envie um objeto JSON com status.');
  }
  const status = texto(body.status).toLowerCase();
  if (!STATUS_CHAMADO.has(status)) {
    throw falha(400, 'status deve ser aberto, respondido ou resolvido.');
  }

  const db = firebase.obterFirestore();
  const ref = db.collection('suporte_chamados').doc(chamadoId);
  const doc = await ref.get();
  if (!doc.exists) throw falha(404, 'Chamado não encontrado.');

  const agoraIso = new Date().toISOString();
  await ref.update({ status, atualizadoEm: FieldValue.serverTimestamp() });
  const atualizado = await ref.get();
  return { chamado: formatarChamado(atualizado, agoraIso) };
}

module.exports = {
  listarChamadosUsuario,
  criarChamadoUsuario,
  obterChamadoUsuario,
  adicionarMensagemUsuario,
  listarChamadosAdmin,
  obterChamadoAdmin,
  responderChamadoAdmin,
  atualizarStatusChamadoAdmin,
};
