const firebase = require('./firebaseAdmin');

function db() {
  return firebase.obterFirestore();
}

function textoLimpo(valor) {
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  return typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : '';
}

function dataValida(ano, mes, dia) {
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
}

function formatarYmd(ano, mes, dia) {
  if (!dataValida(ano, mes, dia)) return '';
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function dataDeDate(data) {
  if (!(data instanceof Date) || !Number.isFinite(data.getTime())) return '';
  return formatarYmd(data.getUTCFullYear(), data.getUTCMonth() + 1, data.getUTCDate());
}

// Aceita "DD/MM/YYYY", "YYYY-MM-DD" (com ou sem horário), Timestamp do Firestore,
// Date e objetos { seconds | _seconds }. Qualquer outro valor vira "".
function normalizarDataProva(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor?.toDate === 'function') {
    try {
      return dataDeDate(valor.toDate());
    } catch {
      return '';
    }
  }
  if (valor instanceof Date) return dataDeDate(valor);
  if (typeof valor === 'object') {
    const segundos = valor.seconds ?? valor._seconds;
    return typeof segundos === 'number' ? dataDeDate(new Date(segundos * 1000)) : '';
  }
  if (typeof valor !== 'string') return '';
  const texto = valor.trim();
  let m = texto.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return formatarYmd(Number(m[3]), Number(m[2]), Number(m[1]));
  m = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m) return formatarYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  return '';
}

function nomeDe(item) {
  if (typeof item === 'string' || typeof item === 'number') return textoLimpo(item);
  if (item && typeof item === 'object') {
    return textoLimpo(item.nome ?? item.titulo ?? item.descricao ?? item.assunto);
  }
  return '';
}

function normalizarMaterias(materias) {
  if (!Array.isArray(materias)) return [];
  const resultado = [];
  for (const materia of materias) {
    const nome = nomeDe(materia);
    if (!nome) continue;
    const assuntos = Array.isArray(materia?.assuntos) ? materia.assuntos.map(nomeDe).filter(Boolean) : [];
    resultado.push({ nome, assuntos });
  }
  return resultado;
}

function idLegado(dados) {
  const texto = textoLimpo(dados?.id);
  return texto;
}

function formatarResumo(doc) {
  const dados = doc.data() ?? {};
  return {
    id: String(doc.id),
    orgao: textoLimpo(dados.orgao),
    cargo: textoLimpo(dados.cargo),
    nivel: textoLimpo(dados.nivel),
    dataProva: normalizarDataProva(dados.dataProva),
  };
}

function formatarDetalhe(doc) {
  return { ...formatarResumo(doc), materias: normalizarMaterias((doc.data() ?? {}).materias) };
}

function chaveOrdenacao(doc) {
  const legado = idLegado(doc.data() ?? {});
  for (const candidato of [legado, String(doc.id)]) {
    if (/^\d+$/.test(candidato) && Number.isSafeInteger(Number(candidato))) return Number(candidato);
  }
  return null;
}

async function listarEditais() {
  const snapshot = await db().collection('editais').get();
  return snapshot.docs
    .filter(doc => (doc.data() ?? {}).ativo !== false)
    .map(doc => ({ doc, chave: chaveOrdenacao(doc) }))
    .sort((a, b) => {
      if (a.chave !== null && b.chave !== null) return a.chave - b.chave;
      if (a.chave !== null) return -1;
      if (b.chave !== null) return 1;
      return String(a.doc.id).localeCompare(String(b.doc.id));
    })
    .map(({ doc }) => formatarResumo(doc));
}

async function buscarEdital(id) {
  const alvo = String(id ?? '').trim();
  if (!alvo) return null;
  const colecao = db().collection('editais');

  // 1) ID do documento no Firestore (gravado pelo bizzu-admin).
  if (!alvo.includes('/')) {
    const doc = await colecao.doc(alvo).get();
    if (doc.exists) return formatarDetalhe(doc);
  }

  // 2) Registros legados identificados pelo campo `id` (numérico ou string).
  const snapshot = await colecao.get();
  const numero = /^\d+$/.test(alvo) ? Number(alvo) : NaN;
  const encontrado = snapshot.docs.find(doc => {
    const dados = doc.data() ?? {};
    if (String(doc.id) === alvo) return true;
    if (dados.id === undefined || dados.id === null) return false;
    if (typeof dados.id === 'number') return dados.id === numero;
    return idLegado(dados) === alvo;
  });
  return encontrado ? formatarDetalhe(encontrado) : null;
}

async function listarMaterias() {
  const snapshot = await db().collection('disciplinas').get();
  const nomes = new Map();
  for (const doc of snapshot.docs) {
    const dados = doc.data() ?? {};
    if (dados.ativo === false) continue;
    const nome = textoLimpo(dados.nome);
    const chave = nome.toLocaleLowerCase('pt-BR');
    if (nome && !nomes.has(chave)) nomes.set(chave, nome);
  }
  return Array.from(nomes.values())
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) || a.localeCompare(b));
}

module.exports = {
  listarEditais,
  buscarEdital,
  listarMaterias,
  normalizarDataProva,
  normalizarMaterias,
};
