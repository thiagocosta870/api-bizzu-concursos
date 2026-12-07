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
      if (materia.nome.trim()) nomesDasMaterias.add(materia.nome);
    });
  });

  const listaOrganizada = Array.from(nomesDasMaterias).sort();
  res.json(listaOrganizada);
});

app.get('/editais', async (req, res) => {
  res.json(await listarEditais());
});

app.get('/editais/:id', async (req, res) => {
  const editalEncontrado = await buscarEdital(req.params.id);
  if (editalEncontrado) {
    res.json(editalEncontrado); 
  } else {
    res.status(404).json({ erro: 'Concurso não encontrado' });
  }
});

function ocultarCredenciais(valor) {
  if (typeof valor !== 'string') return valor;
  let texto = valor;
  for (const segredo of [
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim(),
    process.env.FIREBASE_PRIVATE_KEY,
    process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  ]) {
    if (segredo) texto = texto.replaceAll(segredo, '[CREDENCIAL OMITIDA]');
  }
  return texto.replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA )?PRIVATE KEY-----/g,
    '[CHAVE PRIVADA OMITIDA]');
}

app.use((error, req, res, next) => {
  console.error('Falha ao carregar os editais:', {
    name: ocultarCredenciais(error?.name),
    code: ocultarCredenciais(error?.code),
    message: ocultarCredenciais(error?.message),
    stack: ocultarCredenciais(error?.stack),
  });
  if (res.headersSent || error.status) return next(error);
  res.status(500).json({ erro: 'Falha ao carregar os editais' });
});

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
  });
}
