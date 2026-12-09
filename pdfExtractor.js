function limparPaginas(paginas) {
  const linhasPorPagina = paginas.map(pagina => pagina.replace(/\r\n?/g, '\n')
    .split('\n').map(linha => linha.replace(/[^\S\n]+/g, ' ').trim()));
  const repeticoes = new Map();
  for (const linhas of linhasPorPagina) {
    const bordas = [...linhas.filter(Boolean).slice(0, 3), ...linhas.filter(Boolean).slice(-3)];
    for (const linha of new Set(bordas)) {
      repeticoes.set(linha, (repeticoes.get(linha) || 0) + 1);
    }
  }
  const limite = Math.max(3, Math.ceil(paginas.length * 0.6));
  const repetidas = new Set(Array.from(repeticoes).filter(([, total]) => total >= limite).map(([linha]) => linha));
  const preservadas = new Set();
  return linhasPorPagina.map(linhas => {
    const naoVazias = linhas.map((linha, indice) => linha ? indice : -1).filter(indice => indice >= 0);
    const bordas = new Set([...naoVazias.slice(0, 3), ...naoVazias.slice(-3)]);
    return linhas.filter((linha, indice) => {
      if (!bordas.has(indice)) return true;
      if (/^(?:p[aá]gina\s*)?\d+\s*(?:(?:de|\/)\s*\d+)?$/i.test(linha)) return false;
      if (!repetidas.has(linha)) return true;
      if (preservadas.has(linha)) return false;
      // Uma ocorrência é mantida para preservar nomes e títulos informativos.
      preservadas.add(linha);
      return true;
    }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  });
}

function chaveTexto(texto) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function selecionarPaginas(paginas) {
  if (paginas.join('\n').length <= 45000) return paginas.map((_, indice) => indice);
  const chaves = paginas.map(chaveTexto);
  // Títulos isolados evitam tratar citações no corpo ou índices pontilhados como seções.
  const prefixo = '(?:\\d+(?:\\.\\d+)*[.)]?\\s*[-–—:]?\\s*|anexo\\s+[\\divxlcdm]+\\s*[-–—:]?\\s*)?';
  const conteudo = new RegExp('^\\s*' + prefixo +
    '(?:conteudo programatico|conteudos programaticos|objetos de avaliacao|programa das disciplinas)\\s*[:.]?\\s*$', 'm');
  const cronograma = new RegExp('^\\s*' + prefixo +
    'cronograma(?:\\s+(?:previsto|de atividades|de eventos|das provas|do concurso))?\\s*[:.]?\\s*$', 'm');
  const inicioConteudo = chaves.findIndex(texto => conteudo.test(texto));
  const inicioCronograma = chaves.findIndex(texto => cronograma.test(texto));
  if (inicioConteudo < 0 || inicioCronograma < 0) return paginas.map((_, indice) => indice);

  // Manter toda a cauda inclui anexos e continuações de disciplinas sem inferir seu fim.
  const inicioCauda = Math.min(inicioConteudo, inicioCronograma);
  const manter = new Set();
  for (let indice = 0; indice < Math.min(5, paginas.length); indice++) manter.add(indice);
  const dadosCriticos = /\b(?:cargos?|vagas?|escolaridade|niveis?|nivel|provas?|cronograma|anexos?|conteudos?|avaliacao|disciplinas?|conhecimentos?|direito|lingua|matematica)\b/;
  let inicioPreservado = inicioCauda;
  for (let indice = 5; indice < inicioCauda; indice++) {
    if (!dadosCriticos.test(chaves[indice])) continue;
    // Mantém também todas as continuações de tabelas e blocos de cargos/provas.
    inicioPreservado = Math.max(5, indice - 1);
    break;
  }
  for (let indice = inicioPreservado; indice < paginas.length; indice++) manter.add(indice);
  return Array.from(manter).sort((a, b) => a - b);
}

async function extrairTextoPdf(buffer) {
  try {
    const { extractText } = await import('unpdf');
    const { text: paginas, totalPages } = await extractText({
      data: new Uint8Array(buffer),
      verbosity: 0,
      isEvalSupported: false,
      useSystemFonts: false,
    }, { mergePages: false });
    const limpas = limparPaginas(paginas);
    const textoCompleto = limpas.join('\n\n');
    const caracteresUteis = textoCompleto.replace(/[^\p{L}\p{N}]/gu, '').length;
    if (caracteresUteis < 500) {
      return { origemExtracao: 'pdf-binario', texto: '', totalPaginas: totalPages, motivoFallback: 'texto-insuficiente' };
    }
    const selecionadas = selecionarPaginas(limpas);
    return {
      origemExtracao: 'pdf-texto',
      texto: selecionadas.map(indice => '[Página ' + (indice + 1) + ']\n' + limpas[indice]).join('\n\n'),
      textoCompleto: limpas.map((pagina, indice) => '[Página ' + (indice + 1) + ']\n' + pagina).join('\n\n'),
      textoPossivelmenteIncompleto: limpas.some(pagina => pagina.replace(/[^\p{L}\p{N}]/gu, '').length < 40),
      totalPaginas: totalPages,
      paginasEnviadas: selecionadas.length,
      caracteresOriginais: textoCompleto.length,
    };
  } catch (error) {
    console.error('Falha na extração local do PDF, usando envio binário.', { name: error?.name });
    return { origemExtracao: 'pdf-binario', texto: '', motivoFallback: 'falha-na-extracao' };
  }
}

module.exports = { extrairTextoPdf, limparPaginas, selecionarPaginas };
