const { obterFirestore } = require('./firebaseAdmin');

function formatarEdital(doc) {
  const dados = doc.data();
  const valorId = dados.id ?? doc.id;
  const id = Number(valorId);
  const { orgao, cargo, nivel, materias } = dados;
  const dataProva = typeof dados.dataProva?.toDate === 'function'
    ? dados.dataProva.toDate().toISOString().slice(0, 10)
    : dados.dataProva;

  if (!Number.isSafeInteger(id) || String(id) !== String(valorId) ||
      ![orgao, cargo, nivel, dataProva].every(valor => typeof valor === 'string') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dataProva) || !Array.isArray(materias)) {
    throw new Error('Edital com campos incompatíveis.');
  }

  return {
    id, orgao, cargo, nivel, dataProva,
    materias: materias.map(materia => {
      if (typeof materia?.nome !== 'string' || !Array.isArray(materia.assuntos) ||
          !materia.assuntos.every(assunto => typeof assunto === 'string')) {
        throw new Error('Matéria com campos incompatíveis.');
      }
      return { nome: materia.nome, assuntos: materia.assuntos };
    }),
  };
}

async function listarEditais() {
  const snapshot = await obterFirestore().collection('editais').get();
  return snapshot.docs.map(formatarEdital).sort((a, b) => a.id - b.id);
}

async function buscarEdital(id) {
  if (!Number.isSafeInteger(id)) return null;
  const colecao = obterFirestore().collection('editais');
  const resultado = await colecao.where('id', 'in', [id, String(id)]).limit(1).get();
  if (!resultado.empty) return formatarEdital(resultado.docs[0]);

  // O nome do documento também pode guardar o ID quando o campo id está ausente.
  const doc = await colecao.doc(String(id)).get();
  return doc.exists && doc.get('id') == null ? formatarEdital(doc) : null;
}

module.exports = { listarEditais, buscarEdital };
