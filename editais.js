const { obterFirestore } = require('./firebaseAdmin');

function normalizarId(valor) {
  const texto = String(valor ?? '').trim();
  const numero = Number(texto);
  return texto !== '' && Number.isSafeInteger(numero) ? numero : texto;
}

function formatarEdital(doc) {
  const dados = doc.data() ?? {};
  let dataProva = dados.dataProva;
  if (typeof dataProva?.toDate === 'function') {
    const data = dataProva.toDate();
    dataProva = Number.isFinite(data.getTime()) ? data.toISOString().slice(0, 10) : '';
  }

  return {
    id: normalizarId(String(dados.id ?? '').trim() || doc.id),
    orgao: typeof dados.orgao === 'string' ? dados.orgao : '',
    cargo: typeof dados.cargo === 'string' ? dados.cargo : '',
    nivel: typeof dados.nivel === 'string' ? dados.nivel : '',
    dataProva: typeof dataProva === 'string' ? dataProva : '',
    materias: (Array.isArray(dados.materias) ? dados.materias : [])
      .filter(materia => materia && typeof materia.nome === 'string')
      .map(materia => ({
        nome: materia.nome,
        assuntos: (Array.isArray(materia.assuntos) ? materia.assuntos : [])
          .filter(assunto => typeof assunto === 'string'),
      })),
  };
}

async function listarEditais() {
  const snapshot = await obterFirestore().collection('editais').get();
  return snapshot.docs.map(formatarEdital).sort((a, b) => {
    if (typeof a.id === 'number' && typeof b.id === 'number') {
      return Number(a.id) - Number(b.id);
    }
    if (typeof a.id === 'number') return -1;
    if (typeof b.id === 'number') return 1;
    return String(a.id).localeCompare(String(b.id));
  });
}

async function buscarEdital(id) {
  const idNormalizado = normalizarId(id);
  if (idNormalizado === '') return null;
  const editais = await listarEditais();
  return editais.find(edital => edital.id === idNormalizado) ?? null;
}

module.exports = { listarEditais, buscarEdital };
