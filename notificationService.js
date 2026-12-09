const { FieldValue, AggregateField } = require('firebase-admin/firestore');
const { obterFirestore, obterMessaging } = require('./firebaseAdmin');

function falha(status, mensagem) {
  return Object.assign(new Error(mensagem), { status, mensagemPublica: mensagem });
}

function texto(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

function normalizar(valor) {
  return texto(valor).normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/\s+/g, ' ');
}

function validarId(valor, campo) {
  const id = typeof valor === 'number' && Number.isSafeInteger(valor) ? String(valor) : texto(valor);
  if (!id || id.includes('/') || /^\.{1,2}$/.test(id)) {
    throw falha(400, 'Informe ' + campo + ' válido para o público selecionado.');
  }
  return id;
}

function validarAlvo(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw falha(400, 'Envie um objeto JSON com tipoAlvo.');
  }
  if (!['todos', 'concurso', 'usuario'].includes(body.tipoAlvo)) {
    throw falha(400, 'tipoAlvo deve ser todos, concurso ou usuario.');
  }
  return {
    tipoAlvo: body.tipoAlvo,
    concursoId: body.tipoAlvo === 'concurso' ? validarId(body.concursoId, 'concursoId') : '',
    usuarioId: body.tipoAlvo === 'usuario' ? validarId(body.usuarioId, 'usuarioId') : '',
  };
}

function validarEnvio(body) {
  const alvo = validarAlvo(body);
  const titulo = texto(body.titulo);
  const mensagem = texto(body.mensagem);
  if (!titulo || Array.from(titulo).length > 100) {
    throw falha(400, 'Informe um título com até 100 caracteres.');
  }
  if (!mensagem || Array.from(mensagem).length > 300) {
    throw falha(400, 'Informe uma mensagem com até 300 caracteres.');
  }
  if (body.rotaApp != null && typeof body.rotaApp !== 'string') {
    throw falha(400, 'rotaApp deve ser uma string.');
  }
  if (body.dadosExtras != null &&
      (typeof body.dadosExtras !== 'object' || Array.isArray(body.dadosExtras))) {
    throw falha(400, 'dadosExtras deve ser um objeto JSON.');
  }
  const dadosExtras = Object.create(null);
  for (const [chave, valor] of Object.entries(body.dadosExtras || {})) {
    if (!chave || /^(?:from|message_type|google.*|gcm.*)$/i.test(chave)) {
      throw falha(400, 'dadosExtras contém uma chave reservada pelo FCM.');
    }
    dadosExtras[chave] = typeof valor === 'string' ? valor : JSON.stringify(valor) ?? '';
  }
  return { ...alvo, titulo, mensagem, rotaApp: texto(body.rotaApp), dadosExtras };
}

function correspondeAoEdital(doc, edital, concursoId) {
  const dados = doc.data();
  if ([doc.id, dados.id, dados.editalId].some(id => id != null && String(id).trim() === concursoId)) return true;
  const nomes = [edital.orgao, edital.nome].map(normalizar).filter(Boolean);
  return nomes.includes(normalizar(dados.nome)) &&
    (!texto(edital.cargo) || normalizar(dados.cargo) === normalizar(edital.cargo));
}

async function resolverDestinatarios(alvo) {
  const db = obterFirestore();
  const usuarios = db.collection('usuarios');
  let documentos;
  const detalhes = {};
  if (alvo.tipoAlvo === 'todos') {
    documentos = (await usuarios.get()).docs;
  } else if (alvo.tipoAlvo === 'usuario') {
    const doc = await usuarios.doc(alvo.usuarioId).get();
    if (!doc.exists) throw falha(404, 'Usuário não encontrado.');
    documentos = [doc];
    detalhes.usuarioNome = texto(doc.data().nome);
    detalhes.usuarioEmail = texto(doc.data().email);
  } else {
    const doc = await db.collection('editais').doc(alvo.concursoId).get();
    if (!doc.exists) throw falha(404, 'Concurso oficial não encontrado.');
    const edital = doc.data();
    detalhes.concursoNome = texto(edital.nome) || texto(edital.orgao);
    const concursos = await db.collectionGroup('concursos').get();
    const uids = new Set();
    for (const concurso of concursos.docs) {
      const pai = concurso.ref.parent.parent;
      if (pai?.parent.path === 'usuarios' && correspondeAoEdital(concurso, edital, alvo.concursoId)) {
        uids.add(pai.id);
      }
    }
    documentos = [];
    const ids = Array.from(uids);
    for (let inicio = 0; inicio < ids.length; inicio += 500) {
      const refs = ids.slice(inicio, inicio + 500).map(uid => usuarios.doc(uid));
      const encontrados = await db.getAll(...refs);
      documentos.push(...encontrados.filter(usuario => usuario.exists));
    }
  }
  const tokens = new Set();
  for (const doc of documentos) {
    const dados = doc.data();
    const candidatos = [dados.fcmToken, ...(Array.isArray(dados.fcmTokens) ? dados.fcmTokens : [])];
    for (const candidato of candidatos) {
      const token = texto(candidato);
      if (token) tokens.add(token);
    }
  }
  return { totalDestinatarios: documentos.length, totalTokens: tokens.size, tokens: Array.from(tokens), ...detalhes };
}

async function previewDestinatarios(body) {
  const { tokens, ...preview } = await resolverDestinatarios(validarAlvo(body));
  return preview;
}

function formatarRegistro(doc) {
  const dados = doc.data();
  return {
    ...dados,
    id: doc.id,
    criadoEm: typeof dados.criadoEm?.toDate === 'function'
      ? dados.criadoEm.toDate().toISOString() : dados.criadoEm ?? null,
  };
}

function contabilizarErro(erros, error, quantidade) {
  const codigo = /^messaging\/[a-z-]+$/.test(error?.code) ? error.code : 'messaging/unknown-error';
  erros[codigo] = (erros[codigo] || 0) + quantidade;
}

async function enviarNotificacao(body, enviadoPor) {
  const entrada = validarEnvio(body);
  const publico = await resolverDestinatarios(entrada);
  if (!publico.totalTokens) {
    throw falha(400, 'Nenhum dispositivo com token FCM ativo foi encontrado para esse público.');
  }
  const messaging = obterMessaging();
  const ref = obterFirestore().collection('notificacoes_admin').doc();
  const registro = {
    titulo: entrada.titulo,
    mensagem: entrada.mensagem,
    tipoAlvo: entrada.tipoAlvo,
    concursoId: entrada.concursoId,
    concursoNome: publico.concursoNome || '',
    usuarioId: entrada.usuarioId,
    usuarioNome: publico.usuarioNome || '',
    usuarioEmail: publico.usuarioEmail || '',
    totalDestinatarios: publico.totalDestinatarios,
    totalTokens: publico.totalTokens,
    sucessos: 0,
    falhas: 0,
    enviadoPor,
    criadoEm: FieldValue.serverTimestamp(),
    status: 'enviando',
  };
  await ref.create(registro);
  let sucessos = 0;
  let falhas = 0;
  const erros = {};
  const data = {
    ...entrada.dadosExtras,
    tipoAlvo: entrada.tipoAlvo,
    concursoId: entrada.concursoId,
    rotaApp: entrada.rotaApp,
    notificacaoId: ref.id,
  };
  try {
    for (let inicio = 0; inicio < publico.tokens.length; inicio += 500) {
      const tokens = publico.tokens.slice(inicio, inicio + 500);
      try {
        const resultado = await messaging.sendEachForMulticast({
          tokens,
          notification: { title: entrada.titulo, body: entrada.mensagem },
          android: { priority: 'high' },
          apns: { payload: { aps: { sound: 'default' } } },
          data,
        });
        sucessos += resultado.successCount;
        falhas += resultado.failureCount;
        for (const resposta of resultado.responses) {
          if (!resposta.success) contabilizarErro(erros, resposta.error, 1);
        }
      } catch (error) {
        falhas += tokens.length;
        contabilizarErro(erros, error, tokens.length);
      }
      await ref.update({ sucessos, falhas });
    }
    await ref.update({ status: 'concluido' });
    const salvo = await ref.get();
    return {
      notificacao: formatarRegistro(salvo),
      resumo: { totalDestinatarios: publico.totalDestinatarios, totalTokens: publico.totalTokens, sucessos, falhas },
    };
  } catch {
    await ref.update({ sucessos, falhas, status: 'interrompido' }).catch(() => {});
    throw falha(500, 'O envio pode ter sido realizado parcialmente. Consulte o histórico da notificação ' + ref.id + ' antes de reenviar.');
  } finally {
    if (Object.keys(erros).length) console.warn('Falhas no envio FCM:', erros);
  }
}

async function resumirNotificacoes() {
  const colecao = obterFirestore().collection('notificacoes_admin');
  const [total, sucessos, falhas] = await Promise.all([
    colecao.count().get(),
    colecao.aggregate({ total: AggregateField.sum('sucessos') }).get(),
    colecao.aggregate({ total: AggregateField.sum('falhas') }).get(),
  ]);
  return {
    totalDisparos: total.data().count,
    sucessos: sucessos.data().total || 0,
    falhas: falhas.data().total || 0,
  };
}

async function listarNotificacoes() {
  const [historico, resumo] = await Promise.all([
    obterFirestore().collection('notificacoes_admin').orderBy('criadoEm', 'desc').limit(50).get(),
    resumirNotificacoes(),
  ]);
  return { notificacoes: historico.docs.map(formatarRegistro), resumo };
}

module.exports = { previewDestinatarios, enviarNotificacao, listarNotificacoes, resumirNotificacoes };
