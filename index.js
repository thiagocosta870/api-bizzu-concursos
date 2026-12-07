const express = require('express');
const { listarEditais, buscarEdital } = require('./editais');
const app = express();


app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});


app.get('/', (req, res) => {
  res.send('API do Bizzu Concursos está online!');
});

app.get('/materias', async (req, res) => {
  const editais = await listarEditais();
  const nomesDasMaterias = new Set([
    "Matemática",
    "Inglês",
    "Estatística"
  ]);
  
  editais.forEach(edital => {
    edital.materias.forEach(materia => {
      nomesDasMaterias.add(materia.nome);
    });
  });

  const listaOrganizada = Array.from(nomesDasMaterias).sort();
  res.json(listaOrganizada);
});

app.get('/editais', async (req, res) => {
  res.json(await listarEditais());
});

app.get('/editais/:id', async (req, res) => {
  const idDoConcurso = parseInt(req.params.id);
  const editalEncontrado = await buscarEdital(idDoConcurso);
  if (editalEncontrado) {
    res.json(editalEncontrado); 
  } else {
    res.status(404).json({ erro: 'Concurso não encontrado' });
  }
});

app.use((err, req, res, next) => {
  if (res.headersSent || err.status) return next(err);
  console.error('Falha ao carregar os editais.', err.code || err.name);
  res.status(500).json({ erro: 'Falha ao carregar os editais' });
});

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
  });
}
