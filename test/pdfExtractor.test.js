const { test } = require('node:test');
const assert = require('node:assert/strict');
const { extrairTextoPdf, limparPaginas, selecionarPaginas } = require('../pdfExtractor');
const { criarPdf } = require('./helpers/pdf');

test('CommonJS carrega unpdf ESM e extrai todas as páginas de um PDF válido', async () => {
  const paginas = [
    'ORGAO PUBLICO\nCargo Delegado\n' + 'Conteudo para plano de estudos com leis e conceitos importantes. '.repeat(15),
    'ANEXO II - CONTEUDO PROGRAMATICO\nFotografia - Composicao\n' + 'Assuntos adicionais da segunda pagina. '.repeat(15),
  ];
  const buffer = criarPdf(paginas);
  const resultado = await extrairTextoPdf(buffer);
  assert.equal(resultado.origemExtracao, 'pdf-texto');
  assert.equal(resultado.totalPaginas, 2);
  assert.equal(resultado.paginasEnviadas, 2);
  assert.match(resultado.texto, /ORGAO PUBLICO/);
  assert.match(resultado.texto, /Fotografia - Composicao/);
  assert.ok(buffer.subarray(0, 5).equals(Buffer.from('%PDF-')));
});

test('PDF somente com imagem usa o fallback binário', async () => {
  const resultado = await extrairTextoPdf(criarPdf([''], { imagem: true }));
  assert.equal(resultado.origemExtracao, 'pdf-binario');
  assert.equal(resultado.motivoFallback, 'texto-insuficiente');
});

test('texto insuficiente e buffer inválido usam fallback', async () => {
  assert.equal((await extrairTextoPdf(criarPdf(['Texto curto']))).origemExtracao, 'pdf-binario');
  const resultado = await extrairTextoPdf(Buffer.from('buffer invalido'));
  assert.equal(resultado.origemExtracao, 'pdf-binario');
  assert.equal(resultado.motivoFallback, 'falha-na-extracao');
});

test('limpeza remove repetições nas bordas e conserva conteúdo central e primeira ocorrência', () => {
  const paginas = Array.from({ length: 5 }, (_, indice) =>
    'CABECALHO IDENTICO\nLinha superior ' + indice + '\nSegunda linha ' + indice +
    '\nConteudo   importante\nLei 123\nLinha inferior ' + indice + '\nRODAPE IDENTICO\nPagina ' + (indice + 1));
  const limpas = limparPaginas(paginas);
  assert.equal(limpas.filter(pagina => pagina.includes('CABECALHO IDENTICO')).length, 1);
  assert.equal(limpas.filter(pagina => pagina.includes('RODAPE IDENTICO')).length, 1);
  assert.ok(limpas.every(pagina => pagina.includes('Conteudo importante')));
  assert.ok(limpas.every(pagina => pagina.includes('Lei 123')));
  assert.ok(limpas.every(pagina => !/Pagina \d/.test(pagina)));
});

test('recorte de 90 páginas preserva introdução, cronograma e todos os anexos até o fim', () => {
  const paginas = Array.from({ length: 90 }, (_, indice) => 'Regras administrativas da etapa ' + indice + '\n' + 'Procedimentos de atendimento. '.repeat(30));
  paginas[65] = 'ANEXO I - CRONOGRAMA\nData da prova 20/12/2027';
  paginas[70] = 'ANEXO II - CONTEUDO PROGRAMATICO\nPrimeira disciplina';
  paginas[89] = 'Ultimo assunto do ultimo anexo';
  const selecionadas = selecionarPaginas(paginas);
  for (let indice = 0; indice < 5; indice++) assert.ok(selecionadas.includes(indice));
  assert.ok(selecionadas.includes(65));
  for (let indice = 70; indice < 90; indice++) assert.ok(selecionadas.includes(indice));
  assert.ok(selecionadas.length < 90);

  paginas[20] = 'CARGOS E DISTRIBUICAO DE PROVAS\nEscolaridade e vagas';
  const comTabela = selecionarPaginas(paginas);
  for (let indice = 19; indice <= 22; indice++) assert.ok(comTabela.includes(indice));
  for (let indice = 70; indice < 90; indice++) assert.ok(comTabela.includes(indice));
  assert.ok(!comTabela.includes(30));
});

test('extrator real processa PDF de 90 páginas e conserva o último assunto', async () => {
  const paginas = Array.from({ length: 90 }, (_, indice) =>
    Array.from({ length: 20 }, (_, linha) =>
      'Procedimento administrativo da etapa ' + indice + ' e orientacao ' + linha + '.').join('\n'));
  paginas[0] = 'ORGAO PCPE\nCARGOS: Delegado\n' + paginas[0];
  paginas[60] = 'ANEXO I - CRONOGRAMA\nData da prova 20/12/2027\n' + paginas[60];
  paginas[70] = 'ANEXO II - CONTEUDO PROGRAMATICO\n' + paginas[70];
  paginas[86] = 'Ultimo assunto de Direito Penal\n' + paginas[86];
  paginas[87] = 'ATUALIDADES (SOMENTE PARA A PROVA DISCURSIVA)\n' +
    'Temas contemporaneos (economia, politica e sociedade)\n' + paginas[87];
  paginas[88] = 'Medidas (posicao, dispersao, assimetria e curtose)\n' +
    'Redacao oficial (conforme Manual de Redacao da Presidencia da Republica)\n' +
    'Lei 14.133/2021 (arts. 1 a 5 e 11, incisos I a IV)\nANEXO III - FORMULARIOS\n' + paginas[88];
  paginas[89] = 'ASSINATURAS\nAutoridade responsavel\n' + paginas[89];
  const resultado = await extrairTextoPdf(criarPdf(paginas));
  assert.equal(resultado.origemExtracao, 'pdf-texto');
  assert.equal(resultado.totalPaginas, 90);
  assert.ok(resultado.caracteresOriginais > 45000);
  assert.ok(resultado.paginasEnviadas < 90);
  assert.match(resultado.texto, /CARGOS: Delegado/);
  assert.match(resultado.texto, /Data da prova 20\/12\/2027/);
  assert.match(resultado.texto, /Ultimo assunto de Direito Penal/);
  assert.match(resultado.texto, /ATUALIDADES \(SOMENTE PARA A PROVA DISCURSIVA\)/);
  assert.match(resultado.texto, /Temas contemporaneos \(economia, politica e sociedade\)/);
  assert.match(resultado.texto, /Medidas \(posicao, dispersao, assimetria e curtose\)/);
  assert.match(resultado.texto, /Redacao oficial \(conforme Manual de Redacao da Presidencia da Republica\)/);
  assert.match(resultado.texto, /Lei 14.133\/2021 \(arts. 1 a 5 e 11, incisos I a IV\)/);
  assert.match(resultado.texto, /ANEXO III - FORMULARIOS/);
  assert.match(resultado.texto, /ASSINATURAS/);
  assert.match(resultado.texto, /\[Página 90\]/);
});

test('sem conteúdo identificável preserva texto completo; sumário não vira cronograma', () => {
  const paginas = Array.from({ length: 60 }, () => 'Texto administrativo. '.repeat(100));
  assert.equal(selecionarPaginas(paginas).length, 60);
  paginas[40] = 'ANEXO II - CONTEUDO PROGRAMATICO';
  const selecionadas = selecionarPaginas(paginas);
  assert.ok(selecionadas.length < 60);
  for (let i = 40; i < 60; i++) assert.ok(selecionadas.includes(i));
  paginas[10] = 'CRONOGRAMA ........ 50';
  assert.deepEqual(selecionarPaginas(paginas), selecionadas);
  assert.deepEqual(selecionarPaginas(['Conteudo curto']), [0]);
});


test('texto completo preserva páginas intermediárias para retry e sinaliza PDF misto', async () => {
  const paginas = Array.from({ length: 60 }, (_, i) => 'Pagina administrativa ' + i + '\n' + 'Orientacoes administrativas. '.repeat(45));
  paginas[0] = 'EDITAL PM CBM\n' + paginas[0];
  paginas[50] = 'CRONOGRAMA\n' + paginas[50];
  paginas[55] = 'CONTEUDO PROGRAMATICO\n' + paginas[55];
  const resultado = await extrairTextoPdf(criarPdf(paginas));
  assert.match(resultado.textoCompleto, /Pagina administrativa 20/);
  assert.match(resultado.textoCompleto, /\[Página 60\]/);
  assert.ok(resultado.textoCompleto.length > resultado.texto.length);
  const misto = await extrairTextoPdf(criarPdf(['Conteudo textual '.repeat(60), ''], { imagem: true }));
  assert.equal(misto.textoPossivelmenteIncompleto, true);
});


test('reduz acima de 25000 caracteres e reconhece objetos de avaliação e conhecimentos específicos', () => {
  for (const titulo of ['ANEXO II - OBJETOS DE AVALIAÇÃO - POLÍCIA MILITAR',
    'CONHECIMENTOS BÁSICOS E ESPECÍFICOS', 'CONHECIMENTOS ESPECÍFICOS PARA O CARGO DE SOLDADO']) {
    const paginas = Array.from({ length: 20 }, (_, i) => 'Etapa ' + i + '\n' + 'Regras de inscricao e exames. '.repeat(50));
    paginas[15] = titulo + '\n' + paginas[15];
    const tamanho = paginas.join('\n').length;
    assert.ok(tamanho > 25000 && tamanho < 45000);
    const selecionadas = selecionarPaginas(paginas);
    assert.ok(selecionadas.length < 20, titulo);
    for (let i = 15; i < 20; i++) assert.ok(selecionadas.includes(i));
  }
});
