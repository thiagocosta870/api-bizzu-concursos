const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const raiz = path.join(__dirname, '..');
const ler = arquivo => JSON.parse(fs.readFileSync(path.join(raiz, arquivo), 'utf8'));
const funcional = ler('reports/funcional-resultado.json');
const cobertura = ler('reports/coverage/coverage-summary.json');
const carga = ler('reports/carga-resultado.json');
if (!Array.isArray(funcional.casos) || funcional.casos.length < 18 || !cobertura.total || carga.cenarios?.length !== 3 ||
    carga.cenarios.some(c => !c.avaliacao || !Array.isArray(c.avaliacao.criterios) || c.avaliacao.criterios.length !== 4)) {
  throw new Error('Resultados incompletos: execute as três suítes antes do relatório.');
}
const git = args => execFileSync('git', args, { cwd: raiz, encoding: 'utf8' }).trim();
const pct = valor => `${valor.toFixed(2).replace('.', ',')}%`;
const numero = valor => typeof valor === 'number' && Number.isFinite(valor)
  ? valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—';
const texto = valor => String(valor).replaceAll('|', '\\|').replaceAll('\n', ' ');
const linhaCobertura = (nome, dados) => `| ${texto(nome)} | ${pct(dados.statements.pct)} / ${pct(dados.lines.pct)} | ${pct(dados.branches.pct)} | ${pct(dados.functions.pct)} |`;
const arquivos = Object.entries(cobertura).filter(([nome]) => nome !== 'total')
  .map(([nome, dados]) => ({ nome: path.relative(raiz, nome).replaceAll('\\', '/'), dados }))
  .sort((a, b) => a.nome.localeCompare(b.nome));
const baixos = arquivos.filter(({ dados }) => dados.lines.pct < 50 || dados.branches.pct < 35)
  .map(({ nome }) => nome);
const cargaTabela = carga.cenarios.map(c =>
  `| ${c.nome} | ${c.conexoes} | ${c.metodosRotas.map(r => `\`${r.metodo} ${r.rota}\``).join('<br>')} | ${numero(c.totalRequisicoes)} | ${numero(c.totalFalhas)} (${pct(c.taxaFalhas)}) | ${numero(c.rps)} | ${numero(c.failuresPerSec)} | ${numero(c.averageSizeBytes)} | **${c.avaliacao.status}** |`);
const latenciaTabela = carga.cenarios.map(c =>
  `| ${c.nome} | ${numero(c.latenciaMs.min)} | ${numero(c.latenciaMs.p50)} | ${numero(c.latenciaMs.average)} | ${numero(c.latenciaMs.p95)} | ${numero(c.latenciaMs.p99)} | ${numero(c.latenciaMs.max)} |`);
const detalhesTabela = carga.cenarios.map(c =>
  `| ${c.nome} | ${numero(c.requisicoesPorSegundo?.pico)} | ${numero(c.throughputMBps)} | ${numero(c.respostas?.['2xx'])} | ${numero(c.respostas?.['4xx'])} | ${numero(c.respostas?.['5xx'])} | ${numero(c.timeouts)} | ${numero(c.errosConexao)} | ${numero(c.errosExecucao)} |`);
const pico = carga.cenarios.at(-1);
const baseline = carga.cenarios[0];
const variacao = baseline.rps > 0
  ? (pico.rps / baseline.rps).toFixed(2).replace('.', ',')
  : 'indisponível';
const linhas = [
  '# Relatório consolidado de testes — API Bizzu Concursos',
  '',
  '## Identificação do ambiente',
  '',
  `- Relatório gerado em: ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })} (America/Fortaleza).`,
  `- Execuções: funcional ${funcional.executadoEm}; estrutural ${fs.statSync(path.join(raiz, 'reports/coverage/coverage-summary.json')).mtime.toISOString()}; carga ${carga.executadoEm}.`,
  `- Node.js: ${process.version}; SO: ${os.platform()} ${os.release()} (${os.arch()}).`,
  `- Git: branch \`${git(['branch', '--show-current'])}\`, commit \`${git(['rev-parse', '--short', 'HEAD'])}\`.`,
  '- Arquitetura: API Node.js/Express em porta local efêmera, Firebase/Auth e Firestore simulados em memória. IA simulada na suíte funcional. Carga sem acesso a Firestore ou Gemini reais.',
  '',
  '## Seção 1 — Teste Funcional (Caixa-Preta)',
  '',
  'Objetivo: verificar contratos HTTP públicos, autenticação, permissões, limites do suporte e regras de acesso à IA. Técnicas: Partição de Equivalência, Análise de Valor-Limite e Segurança/Controle de Acesso.',
  '',
  `Resultado: **${funcional.passou}/${funcional.total} casos aprovados**, ${funcional.falhou} reprovados.`,
  '',
  '| ID | Módulo | Endpoint | Técnica | Entrada resumida | Esperado | Obtido | Status | Duração (ms) |',
  '|---|---|---|---|---|---:|---:|---|---:|',
  ...funcional.casos.map(c => `| ${c.id} | ${texto(c.modulo)} | \`${texto(c.endpoint)}\` | ${texto(c.tecnica)} | ${texto(c.entrada)} | ${texto(c.esperado)} | ${texto(c.obtido)} | ${c.status} | ${numero(c.duracaoMs)} |`),
  '',
  '## Seção 2 — Teste Estrutural (Caixa-Branca)',
  '',
  'Toda a suíte `node --test` foi executada sob c8, incluindo testes preexistentes e funcionais. A tabela mostra cobertura de arquivos da aplicação; diretórios de teste, scripts, relatórios e dependências foram excluídos.',
  '',
  '| Arquivo | Statements / Lines | Branches | Functions |',
  '|---|---:|---:|---:|',
  ...arquivos.map(({ nome, dados }) => linhaCobertura(nome, dados)),
  linhaCobertura('**Total**', cobertura.total),
  '',
  `Análise: os testes cobrem rotas HTTP, regras de planos e permissões, normalização de editais e caminhos de erro já presentes na suíte. ${baixos.length ? `Arquivos com linhas abaixo de 50% ou branches abaixo de 35%: ${baixos.map(x => `\`${x}\``).join(', ')}. Esses pontos merecem testes dirigidos antes de mudanças nessas áreas.` : 'Nenhum arquivo ficou abaixo de 50% em linhas ou 35% em branches.'}`,
  '',
  'Relatório navegável: [reports/coverage/index.html](../reports/coverage/index.html). Dados: [coverage-summary.json](../reports/coverage/coverage-summary.json).',
  '',
  '## Seção 3 — Teste de Carga (Desempenho)',
  '',
  'Cada cenário durou aproximadamente 10 segundos. As requisições alternaram entre as duas rotas listadas no resultado JSON. Throughput usa MB decimais por segundo. Falhas incluem respostas HTTP 4xx/5xx, erros de conexão, timeouts e anomalias `mismatches`/`resets`; o percentual usa as requisições enviadas como denominador. Erros de execução contam erros de conexão (incluindo timeouts), `mismatches` e `resets`; uma exceção no cenário conta como um erro de execução.',
  '',
  '### Critérios formais de aceitação',
  '',
  'A função `avaliarResultado(cenario)` aprova um cenário somente quando **todos** os critérios abaixo são atendidos:',
  '',
  '1. `p95 <= 500` — latência do percentil 95 de até 500 ms.',
  '2. `taxaFalhas <= 1` — no máximo 1% de falhas.',
  '3. `requisicoes >= 1` — pelo menos uma requisição concluída.',
  '4. `errosExecucao === 0` — nenhum erro de execução, exceção ou timeout.',
  '',
  '### Resultados por cenário',
  '',
  '| Cenário | Conexões | Método e rotas | Requisições | Falhas (total e %) | RPS | Falhas/s | Tamanho médio (bytes) | Resultado |',
  '|---|---:|---|---:|---:|---:|---:|---:|---|',
  ...cargaTabela,
  '',
  '| Cenário | Mínima (ms) | Mediana/p50 (ms) | Média (ms) | p95 (ms) | p99 (ms) | Máxima (ms) |',
  '|---|---:|---:|---:|---:|---:|---:|',
  ...latenciaTabela,
  '',
  '| Cenário | RPS pico | Throughput (MB/s) | 2xx | 4xx | 5xx | Timeouts | Erros de conexão | Erros de execução |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...detalhesTabela,
  '',
  ...carga.cenarios.flatMap(c => {
    const falhas = c.avaliacao.criterios.filter(item => !item.aprovado);
    return falhas.length ? [`- **${c.nome} — REPROVADO:** ${falhas.map(item => item.criterio).join('; ')}.`] : [];
  }),
  '',
  '### Glossário das métricas',
  '',
  '| Métrica | Significado |',
  '|---|---|',
  '| ms | Milissegundos; 1.000 ms equivalem a 1 segundo. |',
  '| Mínima / máxima | Menor e maior latência observadas. |',
  '| Média / average | Soma das latências dividida pelo número de respostas. |',
  '| Mediana / p50 | 50% das respostas tiveram latência igual ou inferior a esse valor. |',
  '| p95 | 95% das respostas tiveram latência igual ou inferior a esse valor. |',
  '| p99 | 99% das respostas tiveram latência igual ou inferior a esse valor. |',
  '| Tamanho médio (bytes) / averageSizeBytes | Total de bytes de resposta dividido pelas requisições concluídas. |',
  '| RPS | Requisições concluídas por segundo, em média; RPS pico é o maior valor amostrado. |',
  '| Falhas/s / failuresPerSec | Total de falhas dividido pela duração do cenário em segundos. |',
  '| Taxa de falhas | Falhas divididas pelas requisições enviadas, em porcentagem. |',
  '| Throughput | Bytes de resposta recebidos por segundo, convertidos para MB decimais. |',
  '| 2xx / 4xx / 5xx | Respostas HTTP de sucesso, erro do cliente e erro do servidor. |',
  '| Erros de execução | Erros de conexão, timeouts, anomalias do autocannon ou exceção. |',
  '',
  `Análise: com ${pico.conexoes} conexões, a vazão média foi ${numero(pico.rps)} req/s (${variacao}× a linha de base), com p95 de ${numero(pico.latenciaMs.p95)} ms. O cenário de pico inclui a resposta maior de \`/api-docs.json\`; a variação de vazão combina aumento de conexões e mudança de rota, portanto não é uma curva de escalabilidade isolada. Os resultados medem a camada Express e a serialização das respostas com dados em memória; não representam a capacidade do Firestore/Gemini em produção. Gargalos de rede externa e cotas desses serviços exigem medição separada.`,
  '',
  'Dados completos: [carga-resultado.json](../reports/carga-resultado.json).',
  '',
  '## Como reproduzir',
  '',
  '```powershell',
  'npm.cmd install',
  'npm.cmd run test:funcional',
  'npm.cmd run test:estrutural',
  'npm.cmd run test:carga',
  'npm.cmd run test:relatorio',
  '```',
  '',
];
fs.writeFileSync(path.join(raiz, 'docs/RELATORIO_TESTES.md'), linhas.join('\n'), 'utf8');
console.log('docs/RELATORIO_TESTES.md atualizado a partir dos resultados executados.');
