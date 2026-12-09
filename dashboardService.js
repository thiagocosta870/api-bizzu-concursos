const { JWT } = require('google-auth-library');
const { obterFirestore, lerContaDeServico } = require('./firebaseAdmin');
const { resumirNotificacoes } = require('./notificationService');

const FUSO = 'America/Fortaleza';
const formatadorDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
});
const cache = new Map();
let authAnalytics;

function emCache(chave, ttl, carregar) {
  const agora = Date.now();
  for (const [id, entrada] of cache) {
    if (entrada.expiraEm <= agora) cache.delete(id);
  }
  if (cache.has(chave)) return cache.get(chave).valor;
  const entrada = { expiraEm: Infinity };
  entrada.valor = Promise.resolve().then(carregar).then(valor => {
    entrada.expiraEm = Date.now() + ttl;
    return valor;
  }).catch(error => {
    if (cache.get(chave) === entrada) cache.delete(chave);
    throw error;
  });
  cache.set(chave, entrada);
  return entrada.valor;
}

function criarPeriodo(valor) {
  const dias = valor === undefined ? 28 : Number(valor);
  if ((valor !== undefined && !['number', 'string'].includes(typeof valor)) || ![7, 28, 90].includes(dias)) {
    throw Object.assign(new Error('dias deve ser 7, 28 ou 90.'), {
      status: 400, mensagemPublica: 'dias deve ser 7, 28 ou 90.',
    });
  }
  const fim = formatadorDia.format(new Date());
  const data = new Date(fim + 'T12:00:00Z');
  data.setUTCDate(data.getUTCDate() - dias + 1);
  const datas = Array.from({ length: dias }, (_, indice) =>
    new Date(data.getTime() + indice * 86400000).toISOString().slice(0, 10));
  return { dias, inicio: datas[0], fim, fusoHorario: FUSO, datas };
}

function diaValido(dia) {
  const data = new Date(dia + 'T12:00:00Z');
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === dia ? dia : null;
}

function dataDocumento(valor) {
  if (valor == null || valor === '') return null;
  if (typeof valor.toDate === 'function') valor = valor.toDate();
  if (typeof valor === 'object' && !(valor instanceof Date) && typeof valor.seconds === 'number') {
    valor = new Date(valor.seconds * 1000);
  }
  if (typeof valor === 'string') {
    const brasileira = valor.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (brasileira) return diaValido(brasileira[3] + '-' + brasileira[2] + '-' + brasileira[1]);
    if (/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(valor)) {
      return diaValido(valor.slice(0, 10));
    }
    if (/^\d{10,13}$/.test(valor)) valor = Number(valor);
    else if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(valor)) return null;
  }
  if (typeof valor === 'number') valor = new Date(Math.abs(valor) < 100000000000 ? valor * 1000 : valor);
  const data = valor instanceof Date ? valor : new Date(valor);
  return Number.isFinite(data.getTime()) ? formatadorDia.format(data) : null;
}

function texto(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

function normalizar(valor) {
  return texto(valor).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ');
}

function uidDaSubcolecao(doc) {
  const pai = doc.ref.parent.parent;
  return pai?.parent?.path === 'usuarios' ? pai.id : null;
}

async function metricasFirestore(periodo) {
  const db = obterFirestore();
  const [usuarios, estudos, concursos, resumoPush] = await Promise.all([
    db.collection('usuarios').get(),
    db.collectionGroup('historico_estudos').get(),
    db.collectionGroup('concursos').get(),
    resumirNotificacoes(),
  ]);
  const cadastros = new Map(periodo.datas.map(data => [data, { data, total: 0 }]));
  const sessoes = new Map(periodo.datas.map(data => [data, { data, minutos: 0, sessoes: 0 }]));
  const resumoUsuarios = { total: usuarios.docs.length, comPushAtivo: 0, novosNoPeriodo: 0 };
  const uids = new Set(usuarios.docs.map(doc => doc.id));
  for (const doc of usuarios.docs) {
    const usuario = doc.data();
    if (texto(usuario.fcmToken)) resumoUsuarios.comPushAtivo++;
    const dia = dataDocumento(usuario.criadoEm);
    if (cadastros.has(dia)) {
      cadastros.get(dia).total++;
      resumoUsuarios.novosNoPeriodo++;
    }
  }
  const materias = new Map();
  for (const doc of estudos.docs) {
    if (!uidDaSubcolecao(doc)) continue;
    const estudo = doc.data();
    const dia = dataDocumento(estudo.data) || dataDocumento(estudo.timestampLocal);
    const minutos = Number(estudo.minutos);
    if (!sessoes.has(dia) || !['number', 'string'].includes(typeof estudo.minutos) ||
        (typeof estudo.minutos === 'string' && !estudo.minutos.trim()) ||
        !Number.isFinite(minutos) || minutos < 0) continue;
    const total = sessoes.get(dia);
    total.minutos += minutos;
    total.sessoes++;
    const materia = texto(estudo.materia);
    if (!materia) continue;
    const chave = normalizar(materia);
    const item = materias.get(chave) || { materia, minutos: 0 };
    item.minutos += minutos;
    materias.set(chave, item);
  }
  const concursosPorNome = new Map();
  for (const doc of concursos.docs) {
    const uid = uidDaSubcolecao(doc);
    if (!uids.has(uid)) continue;
    const dados = doc.data();
    const nome = texto(dados.nome);
    const cargo = texto(dados.cargo);
    if (!nome) continue;
    const chave = JSON.stringify([normalizar(nome), normalizar(cargo)]);
    const item = concursosPorNome.get(chave) || { nome, cargo, uids: new Set() };
    item.uids.add(uid);
    concursosPorNome.set(chave, item);
  }
  return {
    resumoUsuarios,
    cadastrosPorDia: Array.from(cadastros.values()),
    estudosPorDia: Array.from(sessoes.values()),
    topMateriasEstudadas: Array.from(materias.values())
      .sort((a, b) => b.minutos - a.minutos || a.materia.localeCompare(b.materia, 'pt-BR')).slice(0, 6),
    topConcursosEstudados: Array.from(concursosPorNome.values(), item => ({
      nome: item.nome, cargo: item.cargo, alunosAtivos: item.uids.size,
    })).sort((a, b) => b.alunosAtivos - a.alunosAtivos ||
      a.nome.localeCompare(b.nome, 'pt-BR') || a.cargo.localeCompare(b.cargo, 'pt-BR')).slice(0, 6),
    resumoPush,
  };
}

function obterAuthAnalytics() {
  if (!authAnalytics) {
    const conta = lerContaDeServico();
    authAnalytics = new JWT({
      email: conta.clientEmail,
      key: conta.privateKey,
      scopes: ['https://www.googleapis.com/auth/analytics.readonly'],
      transporterOptions: { timeout: 15000 },
    });
  }
  return authAnalytics;
}

async function tokenAnalytics() {
  const { token } = await obterAuthAnalytics().getAccessToken();
  if (!token) throw new Error('Token OAuth2 indisponível.');
  return token;
}

async function consultarGa4(propertyId, metodo, body, token) {
  const res = await fetch('https://analyticsdata.googleapis.com/v1beta/properties/' + propertyId + ':' + metodo, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const dados = await res.json().catch(error => {
    if (error instanceof SyntaxError) return null;
    throw error;
  });
  if (!res.ok || !dados || dados.error) {
    throw Object.assign(new Error('Falha na consulta ao GA4.'), {
      status: res.status, code: dados?.error?.status, metodo,
    });
  }
  return dados;
}

function metrica(linha, indice = 0) {
  const valor = Number(linha?.metricValues?.[indice]?.value);
  return Number.isFinite(valor) && valor >= 0 ? valor : 0;
}

async function relatoriosAnalytics(propertyId, periodo) {
  const token = await tokenAnalytics();
  const dateRanges = [{ startDate: periodo.inicio, endDate: periodo.fim }];
  const [diario, versoes] = await Promise.all([
    consultarGa4(propertyId, 'runReport', {
      dateRanges, dimensions: [{ name: 'date' }],
      metrics: ['active1DayUsers', 'active7DayUsers', 'active28DayUsers', 'newUsers'].map(name => ({ name })),
      orderBys: [{ dimension: { dimensionName: 'date' }, desc: false }],
      limit: '90',
    }, token),
    consultarGa4(propertyId, 'runReport', {
      dateRanges, dimensions: [{ name: 'appVersion' }], metrics: [{ name: 'activeUsers' }],
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }], limit: '6',
    }, token),
  ]);
  const porDia = new Map((diario.rows || []).map(linha => [linha.dimensionValues[0].value, linha]));
  return {
    usuariosPorDia: periodo.datas.map(data => {
      const linha = porDia.get(data.replaceAll('-', ''));
      return {
        data, active1DayUsers: metrica(linha), active7DayUsers: metrica(linha, 1),
        active28DayUsers: metrica(linha, 2), newUsers: metrica(linha, 3),
      };
    }),
    versoesApp: (versoes.rows || []).slice(0, 6).map(linha => ({
      versao: linha.dimensionValues[0].value, usuariosAtivos: metrica(linha),
    })),
  };
}

async function tempoRealAnalytics(propertyId) {
  const token = await tokenAnalytics();
  const comum = { metrics: [{ name: 'activeUsers' }], minuteRanges: [{ startMinutesAgo: 29, endMinutesAgo: 0 }] };
  const [minutos, paises] = await Promise.all([
    consultarGa4(propertyId, 'runRealtimeReport', {
      ...comum, dimensions: [{ name: 'minutesAgo' }], metricAggregations: ['TOTAL'],
      orderBys: [{ dimension: { dimensionName: 'minutesAgo', orderType: 'NUMERIC' }, desc: false }], limit: '30',
    }, token),
    consultarGa4(propertyId, 'runRealtimeReport', {
      ...comum, dimensions: [{ name: 'country' }],
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }], limit: '5',
    }, token),
  ]);
  const linhas = minutos.rows || [];
  const total = minutos.totals?.[0] || linhas.find(linha => linha.dimensionValues[0].value === 'RESERVED_TOTAL');
  const porMinuto = new Map(linhas.map(linha => [Number(linha.dimensionValues[0].value), metrica(linha)]));
  return {
    usuariosAtivosUltimos30Minutos: metrica(total),
    porMinuto: Array.from({ length: 30 }, (_, minutesAgo) => ({ minutesAgo, usuariosAtivos: porMinuto.get(minutesAgo) || 0 })),
    paises: (paises.rows || []).slice(0, 5).map(linha => ({
      pais: linha.dimensionValues[0].value, usuariosAtivos: metrica(linha),
    })),
  };
}

async function capturarAnalytics(carregar) {
  try {
    return { disponivel: true, dados: await carregar() };
  } catch (error) {
    const status = Number(error?.status || error?.response?.status) || null;
    let motivo = 'Não foi possível consultar o Firebase Analytics (GA4).';
    if (status === 403) motivo = 'Sem permissão no GA4. Verifique o acesso da conta de serviço à propriedade e a ativação da Google Analytics Data API.';
    if (status === 429) motivo = 'Cota de consultas do GA4 excedida. Tente novamente em instantes.';
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') motivo = 'O GA4 demorou demais para responder.';
    const codigos = ['PERMISSION_DENIED', 'UNAUTHENTICATED', 'RESOURCE_EXHAUSTED', 'INVALID_ARGUMENT',
      'NOT_FOUND', 'INTERNAL', 'UNAVAILABLE', 'DEADLINE_EXCEEDED', 'SERVICE_DISABLED', 'ENOTFOUND', 'ECONNRESET'];
    const codigo = codigos.includes(error?.code) ? error.code : 'GA4_INDISPONIVEL';
    console.warn('Analytics indisponível:', { status, codigo, metodo: error?.metodo, motivo });
    return { disponivel: false, motivo };
  }
}

async function metricasAnalytics(periodo) {
  const propertyId = texto(process.env.GA4_PROPERTY_ID);
  if (!/^\d+$/.test(propertyId)) {
    return emCache('ga4-config:' + propertyId, 120000, () => {
      const motivo = propertyId ? 'GA4_PROPERTY_ID deve conter o ID numérico da propriedade.' : 'GA4_PROPERTY_ID não está configurada.';
      console.warn('Analytics indisponível:', { codigo: 'GA4_CONFIGURACAO', motivo });
      return { disponivel: false, motivo, configurado: Boolean(propertyId) };
    });
  }
  const [relatorios, tempoReal] = await Promise.all([
    emCache('ga4-report:' + propertyId + ':' + periodo.inicio + ':' + periodo.fim, 120000,
      () => capturarAnalytics(() => relatoriosAnalytics(propertyId, periodo))),
    emCache('ga4-realtime:' + propertyId, 30000,
      () => capturarAnalytics(() => tempoRealAnalytics(propertyId))),
  ]);
  if (!relatorios.disponivel || !tempoReal.disponivel) {
    return { disponivel: false, motivo: relatorios.motivo || tempoReal.motivo, configurado: true };
  }
  return { disponivel: true, configurado: true, ...relatorios.dados, tempoReal: tempoReal.dados };
}

async function obterMetricas(dias) {
  const periodo = criarPeriodo(dias);
  const [firestore, analytics] = await Promise.all([
    emCache('firestore:' + periodo.inicio + ':' + periodo.fim, 120000, () => metricasFirestore(periodo)),
    metricasAnalytics(periodo),
  ]);
  const { datas, ...intervalo } = periodo;
  return { periodo: intervalo, analytics, firestore };
}

module.exports = { obterMetricas };
