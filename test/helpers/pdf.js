function criarPdf(paginas, { imagem = false } = {}) {
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let imagemId;
  if (imagem) {
    objetos.push('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length 7 >>\nstream\n000000>\nendstream');
    imagemId = objetos.length;
  }
  const referencias = [];
  for (const texto of paginas) {
    const paginaId = objetos.length + 1;
    const conteudoId = paginaId + 1;
    referencias.push(paginaId + ' 0 R');
    objetos.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> ' +
      (imagem ? '/XObject << /Im0 ' + imagemId + ' 0 R >> ' : '') +
      '>> /Contents ' + conteudoId + ' 0 R >>');
    const linhas = texto.split('\n')
      .flatMap(linha => linha.match(/.{1,80}(?:\s|$)|\S+/g) || [''])
      .map(linha => '(' + linha.trimEnd().replace(/[\\()]/g, '\\$&') + ') Tj T*').join('\n');
    const conteudo = 'BT /F1 10 Tf 12 TL 50 750 Td\n' + linhas + '\nET\n' +
      (imagem ? 'q 100 0 0 100 50 50 cm /Im0 Do Q\n' : '');
    objetos.push('<< /Length ' + Buffer.byteLength(conteudo, 'latin1') + ' >>\nstream\n' + conteudo + 'endstream');
  }
  objetos[1] = '<< /Type /Pages /Kids [' + referencias.join(' ') + '] /Count ' + paginas.length + ' >>';
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objetos.forEach((objeto, indice) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += (indice + 1) + ' 0 obj\n' + objeto + '\nendobj\n';
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' +
    offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(pdf, 'latin1');
}

module.exports = { criarPdf };
