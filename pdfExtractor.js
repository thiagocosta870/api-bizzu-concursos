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
  if (paginas.join('\n').length <= 25000) return paginas.map((_, indice) => indice);
  const chaves = paginas.map(chaveTexto);
  // Títulos isolados evitam confundir citações e sumários pontilhados com a seção real.
  const prefixo = '(?:\\d+(?:\\.\\d+)*[.)]?\\s*[-–—:]?\\s*|anexo\\s+[\\divxlcdm]+\\s*[-–—:]?\\s*)?';
  const conteudo = new RegExp('^\\s*' + prefixo +
    '(?:conteudos? programaticos?|objetos de avaliacao|programa das disciplinas|' +
    'conhecimentos (?:basicos|gerais|especificos)(?: e (?:basicos|gerais|especificos))?)' +
    '(?:[ \\t]*[-–—:/](?![ \\t]*\\d)[ \\t]*[^\\n.]{1,160}|[ \\t]+(?:d[oa]s?|para)[ \\t]+[^\\n.]{1,160})?[ \\t]*[:.]?[ \\t]*$', 'm');
  const inicioProgramatico = chaves.findIndex(texto => conteudo.test(texto));
  const inicioAnexoII = chaves.findIndex(texto => /^\s*anexo\s+ii\s*$/m.test(texto));
  const inicioConteudo = inicioProgramatico < 0 ? inicioAnexoII : inicioAnexoII < 0
    ? inicioProgramatico : Math.min(inicioProgramatico, inicioAnexoII);
  // Sem identificar o início com segurança, não arriscar eliminar o conteúdo.
  if (inicioConteudo < 0) return paginas.map((_, indice) => indice);

  const manter = new Set();
  const adicionarTrecho = (inicio, fim) => {
    for (let i = Math.max(0, inicio); i <= Math.min(fim, paginas.length - 1); i++) manter.add(i);
  };
  adicionarTrecho(0, 4);
  // Preservar TODA a cauda, inclusive o último anexo de outro órgão e continuações.
  adicionarTrecho(inicioConteudo - 1, paginas.length - 1);
  const quadro = new RegExp('^\\s*' + prefixo +
    '(?:cronograma\\b|(?:quadro|distribuicao|estrutura) (?:d[aeo]s? )?(?:vagas|cargos|provas)\\b|' +
    'cargos(?:\\s+e\\s+distribuicao\\s+de\\s+provas)?\\s*[:.]?\\s*$|' +
    '(?:d[oa]s? )?(?:cargos e vagas|escolaridade|niveis de escolaridade)\\b)', 'm');
  const dataProva = /\b(?:(?:data|aplicacao|realizacao)\s+(?:d[aeo]s?\s+)?provas?\b|provas?\s+(?:objetivas?|discursivas?)\s*[:–-]?\s*\d{1,2}[/.]\d{1,2})/;
  for (let i = 5; i < inicioConteudo; i++) {
    if (/\.{3,}/.test(chaves[i]) && !dataProva.test(chaves[i])) {
      // Não preservar uma página apenas porque ela referencia o cronograma no sumário.
      const semIndice = chaves[i].split('\n').filter(linha => !/\.{3,}/.test(linha)).join('\n');
      if (!quadro.test(semIndice)) continue;
    } else if (!quadro.test(chaves[i]) && !dataProva.test(chaves[i])) continue;
    // Quadros e cronogramas têm contexto próprio; não promover todo o miolo a anexo.
    adicionarTrecho(i - 1, i + 2);
  }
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
