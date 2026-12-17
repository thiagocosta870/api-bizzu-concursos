const fs = require('node:fs');
const path = require('node:path');
const autocannon = require('autocannon');
const { iniciarApiMemoria } = require('../test/helpers/apiMemoria');

const saida = path.join(__dirname, '../reports/carga-resultado.json');
const cenarios = [
  { nome: 'Carga Leve (Baseline)', conexoes: 10, rotas: ['/editais', '/materias'] },
  { nome: 'Carga Moderada', conexoes: 50, rotas: ['/editais', '/editais/edital-1'] },
  { nome: 'Estresse / Pico', conexoes: 100, rotas: ['/editais', '/api-docs.json'] },
];

function avaliarResultado(cenario) {
  const p95 = Object.hasOwn(cenario, 'p95') ? cenario.p95 : cenario.latenciaMs?.p95;
  const requisicoes = Object.hasOwn(cenario, 'requisicoes') ? cenario.requisicoes : cenario.totalRequisicoes;
  const criterios = [
    { criterio: 'p95 <= 500 ms', valor: p95, aprovado: Number.isFinite(p95) && p95 <= 500 },
    { criterio: 'taxaFalhas <= 1%', valor: cenario.taxaFalhas,
      aprovado: Number.isFinite(cenario.taxaFalhas) && cenario.taxaFalhas <= 1 },
    { criterio: 'requisicoes >= 1', valor: requisicoes,
      aprovado: Number.isInteger(requisicoes) && requisicoes >= 1 },
    { criterio: 'errosExecucao === 0', valor: cenario.errosExecucao,
      aprovado: cenario.errosExecucao === 0 },
  ];
  const aprovado = criterios.every(item => item.aprovado);
  return { aprovado, status: aprovado ? 'APROVADO' : 'REPROVADO', criterios };
}

function resumir(cenario, bruto, latencias) {
  const totalRequisicoes = bruto.requests.total;
  const errosExecucao = (bruto.errors || 0) + (bruto.mismatches || 0) + (bruto.resets || 0);
  const totalFalhas = (bruto['4xx'] || 0) + (bruto['5xx'] || 0) + errosExecucao;
  const latenciasOrdenadas = latencias.sort((a, b) => a - b);
  const p95 = latenciasOrdenadas.length
    ? latenciasOrdenadas[Math.ceil(latenciasOrdenadas.length * 0.95) - 1]
    : null;
  const resumo = {
    nome: cenario.nome,
    conexoes: cenario.conexoes,
    duracaoSegundos: bruto.duration,
    rotas: cenario.rotas,
    metodosRotas: cenario.rotas.map(rota => ({ metodo: 'GET', rota })),
    totalRequisicoes,
    requisicoes: totalRequisicoes,
    p95,
    requisicoesEnviadas: bruto.requests.sent,
    totalFalhas,
    taxaFalhas: bruto.requests.sent > 0 ? Number((100 * totalFalhas / bruto.requests.sent).toFixed(4)) : 0,
    errosExecucao,
    rps: bruto.requests.average,
    failuresPerSec: bruto.duration > 0 ? Number((totalFalhas / bruto.duration).toFixed(2)) : 0,
    averageSizeBytes: totalRequisicoes > 0 ? Number((bruto.throughput.total / totalRequisicoes).toFixed(2)) : 0,
    requisicoesPorSegundo: { media: bruto.requests.average, pico: bruto.requests.max },
    latenciaMs: {
      min: bruto.latency.min, median: bruto.latency.p50, p50: bruto.latency.p50,
      average: bruto.latency.average, media: bruto.latency.average,
      p95, p99: bruto.latency.p99, max: bruto.latency.max,
    },
    throughputMBps: Number((bruto.throughput.average / 1_000_000).toFixed(3)),
    respostas: { '2xx': bruto['2xx'] || 0, '4xx': bruto['4xx'] || 0, '5xx': bruto['5xx'] || 0 },
    timeouts: bruto.timeouts || 0,
    errosConexao: Math.max(0, (bruto.errors || 0) - (bruto.timeouts || 0)),
    autocannon: bruto,
  };
  resumo.avaliacao = avaliarResultado(resumo);
  return resumo;
}

function salvarResultados(resultados) {
  fs.mkdirSync(path.dirname(saida), { recursive: true });
  fs.writeFileSync(saida, JSON.stringify({
    executadoEm: new Date().toISOString(),
    ambiente: 'Express local, Firebase em memória, sem Gemini',
    definicaoFalhas: 'HTTP 4xx/5xx + erros de conexão/timeout + mismatches/resets; percentual sobre requisições enviadas',
    cenarios: resultados,
  }, null, 2) + '\n');
}

async function executar() {
  const ambiente = await iniciarApiMemoria();
  const resultados = [];
  try {
    for (const cenario of cenarios) {
      let resumo;
      try {
        const latencias = [];
        const instancia = autocannon({
          url: ambiente.base,
          connections: cenario.conexoes,
          duration: 10,
          requests: cenario.rotas.map(rota => ({ method: 'GET', path: rota })),
        });
        instancia.on('response', (_cliente, _status, _bytes, tempoMs) => {
          if (Number.isFinite(tempoMs)) latencias.push(tempoMs);
        });
        resumo = resumir(cenario, await instancia, latencias);
      } catch (error) {
        resumo = {
          nome: cenario.nome, conexoes: cenario.conexoes, rotas: cenario.rotas,
          metodosRotas: cenario.rotas.map(rota => ({ metodo: 'GET', rota })),
          totalRequisicoes: 0, totalFalhas: 1, taxaFalhas: 100, errosExecucao: 1,
          requisicoes: 0, p95: null,
          rps: 0, failuresPerSec: 0, averageSizeBytes: 0,
          latenciaMs: { min: null, median: null, p50: null, average: null, p95: null, p99: null, max: null },
          excecao: { nome: error?.name || 'Error' },
        };
        resumo.avaliacao = avaliarResultado(resumo);
      }
      resultados.push(resumo);
      salvarResultados(resultados);
      console.log(`${cenario.nome}: ${resumo.totalRequisicoes} requisições, falhas ${resumo.taxaFalhas}%, ` +
        `p95 ${resumo.latenciaMs.p95 ?? 'indisponível'} ms, ${resumo.avaliacao.status}; relatório: ${saida}`);
    }
  } finally {
    await ambiente.fechar();
  }
  if (resultados.length !== cenarios.length || resultados.some(r => !r.avaliacao.aprovado)) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  executar().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { avaliarResultado };
