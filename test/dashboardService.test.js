const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { JWT } = require('google-auth-library');
const { AggregateField } = require('firebase-admin/firestore');

const DateOriginal = Date;
const fetchOriginal = global.fetch;
const warnOriginal = console.warn;
const errorOriginal = console.error;
const tokenOriginal = JWT.prototype.getAccessToken;
const ambienteOriginal = Object.fromEntries(['GA4_PROPERTY_ID', 'ADMIN_EMAILS'].map(nome => [nome, process.env[nome]]));
let agora;
let db;
let chamadas;
let avisos;
let contasLidas;
let tokensGerados;
let responderGa4;
let obterMetricas;

function subdocumento(uid, dados, path = 'usuarios') {
  return { data: () => dados, ref: { parent: { parent: { id: uid, parent: { path } } } } };
}

function timestamp(iso) {
  return { toDate: () => new DateOriginal(iso) };
}

function criarBanco() {
  const banco = { usuarios: [], estudos: [], concursos: [], consultas: 0, falhar: false };
  banco.collection = nome => {
    if (nome === 'admins') return { doc: id => ({ get: async () => ({ exists: false }) }) };
    if (nome === 'usuarios') return { get: async () => {
      banco.consultas++;
      if (banco.falhar) throw new Error('Firestore indisponível');
      return { docs: banco.usuarios.map(usuario => ({ id: usuario.uid, data: () => usuario })) };
    } };
    assert.equal(nome, 'notificacoes_admin');
    return {
      count: () => ({ get: async () => {
        banco.consultas++;
        return { data: () => ({ count: 4 }) };
      } }),
      aggregate: campos => ({ get: async () => {
        banco.consultas++;
        const sucessos = campos.total.isEqual(AggregateField.sum('sucessos'));
        assert.ok(sucessos || campos.total.isEqual(AggregateField.sum('falhas')));
        return { data: () => ({ total: sucessos ? 40 : 3 }) };
      } }),
    };
  };
  banco.collectionGroup = nome => {
    assert.ok(['historico_estudos', 'concursos'].includes(nome));
    return { get: async () => {
      banco.consultas++;
      return { docs: nome === 'historico_estudos' ? banco.estudos : banco.concursos };
    } };
  };
  return banco;
}

function popularBanco() {
  db.usuarios = [
    { uid: 'u1', criadoEm: timestamp('2026-12-08T02:30:00Z'), fcmToken: 'token-1' },
    { uid: 'u2', criadoEm: '2026-12-08', fcmToken: ' token-2 ' },
    { uid: 'u3', criadoEm: '01/12/2026', fcmToken: 123 },
    { uid: 'u4', criadoEm: new DateOriginal('2020-01-01T12:00:00Z'), fcmTokens: ['array-futuro'] },
    { uid: 'u5', criadoEm: 'inválida', fcmToken: 'token-3' },
  ];
  db.estudos = [
    subdocumento('u1', { data: timestamp('2026-12-08T02:30:00Z'), minutos: 30, materia: 'Português' }),
    subdocumento('u2', { data: '2026-12-08', minutos: '45.5', materia: ' PORTUGUES ' }),
    subdocumento('u1', { data: 'inválida', timestampLocal: DateOriginal.UTC(2026, 11, 8, 12), minutos: 15, materia: 'Direito Penal' }),
    subdocumento('u3', { data: '08/12/2026', minutos: 10, materia: 'DIREITO PENAL' }),
    subdocumento('u1', { data: '2026-12-01', minutos: 999, materia: 'Antiga' }),
    subdocumento('u1', { data: '2026-12-09', minutos: 999, materia: 'Futura' }),
    subdocumento('u1', { data: '2026-12-08', minutos: -10, materia: 'Inválida' }),
    subdocumento('u1', { data: '2026-12-08', minutos: ' ', materia: 'Inválida' }),
    subdocumento('u1', { data: '2026-12-08', minutos: [], materia: 'Inválida' }),
    subdocumento('u1', { data: '2026-12-08', minutos: 'abc', materia: 'Inválida' }),
    subdocumento('u1', { data: 'inválida', minutos: 999, materia: 'Sem data' }),
    subdocumento('u1', { data: '2026-12-08', minutos: 500, materia: 'Outro grupo' }, 'organizacoes'),
  ];
  db.concursos = [
    subdocumento('u1', { id: 14, nome: 'Órgão A', cargo: 'Analista' }),
    subdocumento('u1', { id: '14', nome: ' ORGAO  A ', cargo: 'analista' }),
    subdocumento('u2', { id: 14, nome: 'ORGAO A', cargo: 'ANALISTA' }),
    subdocumento('u5', { id: 14, nome: 'Órgão A', cargo: 'Analista' }),
    subdocumento('u3', { id: 15, nome: 'Órgão A', cargo: 'Técnico' }),
    subdocumento('u4', { nome: 'Órgão B', cargo: '' }),
    subdocumento('excluido', { nome: 'Órgão A', cargo: 'Analista' }),
    subdocumento('u1', { nome: 'Outro grupo', cargo: '' }, 'organizacoes'),
  ];
}

function linha(dimensao, valores) {
  return { dimensionValues: [{ value: String(dimensao) }], metricValues: valores.map(value => ({ value: String(value) })) };
}

function relatorio(body) {
  switch (body.dimensions[0].name) {
    case 'date':
      return { rows: [linha('20261208', [12, 40, 90, 3]), linha('20261206', [9, 33, 80, 1])] };
    case 'appVersion':
      return { rows: Array.from({ length: 7 }, (_, indice) => linha('1.' + indice, [100 - indice])) };
    case 'minutesAgo':
      return { rows: [linha(0, [3]), linha(2, [4]), linha(29, [2])], totals: [linha('RESERVED_TOTAL', [5])] };
    case 'country':
      return { rows: ['Brazil', 'Portugal', 'USA', 'Canada', 'Japan', 'Spain'].map(pais => linha(pais, [1])) };
    default:
      throw new Error('Dimensão inesperada');
  }
}

beforeEach(() => {
  agora = DateOriginal.UTC(2026, 11, 8, 12);
  global.Date = class extends DateOriginal {
    constructor(...args) { super(...(args.length ? args : [agora])); }
    static now() { return agora; }
  };
  process.env.GA4_PROPERTY_ID = '123456';
  process.env.ADMIN_EMAILS = 'admin@example.com';
  db = criarBanco();
  chamadas = [];
  avisos = [];
  contasLidas = 0;
  tokensGerados = 0;
  console.warn = (...args) => avisos.push(args);
  console.error = () => {};
  const firebase = require('../firebaseAdmin');
  firebase.obterFirestore = () => db;
  firebase.lerContaDeServico = () => {
    contasLidas++;
    return { projectId: 'projeto-teste', clientEmail: 'service@example.com', privateKey: 'CHAVE_PRIVADA_SECRETA' };
  };
  firebase.obterAuth = () => ({
    async verifyIdToken(token) {
      if (token === 'invalido') throw new Error('Token inválido');
      return { uid: 'admin', email: token === 'admin' ? 'admin@example.com' : 'outro@example.com' };
    },
  });
  JWT.prototype.getAccessToken = async function () {
    tokensGerados++;
    assert.deepEqual(this.scopes, ['https://www.googleapis.com/auth/analytics.readonly']);
    assert.equal(this.email, 'service@example.com');
    assert.equal(this.key, 'CHAVE_PRIVADA_SECRETA');
    return { token: 'OAUTH_TOKEN_SECRETO' };
  };
  responderGa4 = async body => ({ ok: true, status: 200, json: async () => relatorio(body) });
  global.fetch = async (url, opcoes) => {
    assert.match(url, /^https:\/\/analyticsdata.googleapis.com\/v1beta\/properties\/\d+:/);
    assert.equal(opcoes.method, 'POST');
    assert.equal(opcoes.headers.Authorization, 'Bearer OAUTH_TOKEN_SECRETO');
    const body = JSON.parse(opcoes.body);
    chamadas.push({ url, body });
    return responderGa4(body);
  };
  delete require.cache[require.resolve('../dashboardService')];
  ({ obterMetricas } = require('../dashboardService'));
});

afterEach(() => {
  assert.ok(!JSON.stringify(avisos).includes('OAUTH_TOKEN_SECRETO'));
  assert.ok(!JSON.stringify(avisos).includes('CHAVE_PRIVADA_SECRETA'));
  global.Date = DateOriginal;
  global.fetch = fetchOriginal;
  console.warn = warnOriginal;
  console.error = errorOriginal;
  JWT.prototype.getAccessToken = tokenOriginal;
  for (const [nome, valor] of Object.entries(ambienteOriginal)) {
    if (valor === undefined) delete process.env[nome];
    else process.env[nome] = valor;
  }
});

test('resposta completa agrega Firestore e quatro relatórios GA4 reais simulados', async () => {
  popularBanco();
  const resultado = await obterMetricas('7');
  assert.deepEqual(resultado.periodo, { dias: 7, inicio: '2026-12-02', fim: '2026-12-08', fusoHorario: 'America/Fortaleza' });
  assert.deepEqual(resultado.firestore.resumoUsuarios, { total: 5, comPushAtivo: 3, novosNoPeriodo: 2 });
  assert.equal(resultado.firestore.cadastrosPorDia.length, 7);
  assert.equal(resultado.firestore.cadastrosPorDia[5].total, 1);
  assert.equal(resultado.firestore.cadastrosPorDia[6].total, 1);
  assert.deepEqual(resultado.firestore.estudosPorDia[5], { data: '2026-12-07', minutos: 30, sessoes: 1 });
  assert.deepEqual(resultado.firestore.estudosPorDia[6], { data: '2026-12-08', minutos: 70.5, sessoes: 3 });
  assert.deepEqual(resultado.firestore.topMateriasEstudadas, [
    { materia: 'Português', minutos: 75.5 }, { materia: 'Direito Penal', minutos: 25 },
  ]);
  assert.deepEqual(resultado.firestore.topConcursosEstudados, [
    { nome: 'Órgão A', cargo: 'Analista', alunosAtivos: 3 },
    { nome: 'Órgão A', cargo: 'Técnico', alunosAtivos: 1 },
    { nome: 'Órgão B', cargo: '', alunosAtivos: 1 },
  ]);
  assert.deepEqual(resultado.firestore.resumoPush, { totalDisparos: 4, sucessos: 40, falhas: 3 });
  assert.equal(resultado.analytics.disponivel, true);
  assert.equal(resultado.analytics.configurado, true);
  assert.deepEqual(resultado.analytics.usuariosPorDia[6], {
    data: '2026-12-08', active1DayUsers: 12, active7DayUsers: 40, active28DayUsers: 90, newUsers: 3,
  });
  assert.equal(resultado.analytics.usuariosPorDia[0].active1DayUsers, 0);
  assert.equal(resultado.analytics.versoesApp.length, 6);
  const realtime = resultado.analytics.tempoReal;
  assert.equal(realtime.usuariosAtivosUltimos30Minutos, 5);
  assert.equal(realtime.porMinuto.length, 30);
  assert.deepEqual(realtime.porMinuto[1], { minutesAgo: 1, usuariosAtivos: 0 });
  assert.deepEqual(realtime.porMinuto[29], { minutesAgo: 29, usuariosAtivos: 2 });
  assert.equal(realtime.paises.length, 5);
  assert.equal(chamadas.length, 4);
  assert.equal(contasLidas, 1);
  const diario = chamadas.find(item => item.body.dimensions[0].name === 'date').body;
  assert.deepEqual(diario.dateRanges, [{ startDate: '2026-12-02', endDate: '2026-12-08' }]);
  assert.deepEqual(diario.metrics.map(item => item.name), ['active1DayUsers', 'active7DayUsers', 'active28DayUsers', 'newUsers']);
  assert.deepEqual(diario.orderBys, [{ dimension: { dimensionName: 'date' }, desc: false }]);
  for (const chamada of chamadas.filter(item => item.url.endsWith(':runRealtimeReport'))) {
    assert.deepEqual(chamada.body.minuteRanges, [{ startMinutesAgo: 29, endMinutesAgo: 0 }]);
  }
  assert.equal(chamadas.find(item => item.body.dimensions[0].name === 'appVersion').body.limit, '6');
  assert.equal(chamadas.find(item => item.body.dimensions[0].name === 'country').body.limit, '5');
});

test('GA4 ausente mantém Firestore e evita autenticação e chamadas externas', async () => {
  popularBanco();
  delete process.env.GA4_PROPERTY_ID;
  const resultado = await obterMetricas();
  assert.deepEqual(resultado.analytics, {
    disponivel: false, motivo: 'GA4_PROPERTY_ID não está configurada.', configurado: false,
  });
  assert.equal(resultado.firestore.resumoUsuarios.total, 5);
  assert.equal(resultado.periodo.dias, 28);
  assert.equal(chamadas.length, 0);
  assert.equal(contasLidas, 0);
  assert.equal(tokensGerados, 0);
  await obterMetricas();
  assert.equal(avisos.length, 1);
  assert.equal(db.consultas, 6);
});

test('GA4 403 usa fallback claro e registra apenas diagnósticos seguros', async () => {
  popularBanco();
  responderGa4 = async () => ({
    ok: false, status: 403, json: async () => ({ error: { status: 'PERMISSION_DENIED', message: 'Sem acesso' } }),
  });
  const resultado = await obterMetricas(7);
  assert.equal(resultado.analytics.disponivel, false);
  assert.equal(resultado.analytics.configurado, true);
  assert.match(resultado.analytics.motivo, /conta de serviço/);
  assert.equal(resultado.firestore.resumoUsuarios.total, 5);
  assert.ok(avisos.some(([, detalhe]) => detalhe?.status === 403 && detalhe.codigo === 'PERMISSION_DENIED'));
  await obterMetricas(7);
  assert.equal(chamadas.length, 4);
});

test('cache compartilha requisições concorrentes e renova tempo real em 30 segundos e relatórios em 2 minutos', async () => {
  await Promise.all([obterMetricas(7), obterMetricas(7), obterMetricas(7)]);
  assert.equal(db.consultas, 6);
  assert.equal(chamadas.length, 4);
  agora += 31000;
  await obterMetricas(7);
  assert.equal(db.consultas, 6);
  assert.equal(chamadas.length, 6);
  assert.equal(chamadas.filter(item => item.url.endsWith(':runReport')).length, 2);
  agora += 90000;
  await obterMetricas(7);
  assert.equal(db.consultas, 12);
  assert.equal(chamadas.length, 10);
});

test('períodos e propriedades não misturam relatórios e compartilham o tempo real', async () => {
  await obterMetricas(7);
  const periodo28 = await obterMetricas(28);
  const periodo90 = await obterMetricas(90);
  assert.equal(periodo28.firestore.estudosPorDia.length, 28);
  assert.equal(periodo90.firestore.estudosPorDia.length, 90);
  assert.equal(chamadas.length, 8);
  process.env.GA4_PROPERTY_ID = '987654';
  await obterMetricas(7);
  assert.equal(chamadas.length, 12);
  assert.ok(chamadas.slice(-4).every(item => item.url.includes('/987654:')));
  assert.equal(db.consultas, 18);
});

test('virada do dia invalida a chave do período mesmo antes do TTL', async () => {
  agora = DateOriginal.UTC(2026, 11, 9, 2, 59, 59);
  assert.equal((await obterMetricas(7)).periodo.fim, '2026-12-08');
  agora += 2000;
  assert.equal((await obterMetricas(7)).periodo.fim, '2026-12-09');
  assert.equal(db.consultas, 12);
  assert.equal(chamadas.length, 6);
});

test('datas locais, epoch em segundos e Timestamp preservam período e top 6', async () => {
  db.usuarios = [
    { uid: 'u1', criadoEm: { seconds: DateOriginal.UTC(2026, 11, 8, 12) / 1000 } },
    { uid: 'u2', criadoEm: '2026-02-30' },
  ];
  db.estudos = Array.from({ length: 8 }, (_, indice) =>
    subdocumento('u1', {
      data: indice % 2 ? '2026-12-08T10:00:00' : undefined,
      timestampLocal: String(DateOriginal.UTC(2026, 11, 8, 12) / 1000),
      minutos: indice, materia: 'Matéria ' + indice,
    }));
  db.concursos = Array.from({ length: 8 }, (_, indice) =>
    subdocumento('u1', { nome: 'Concurso ' + indice, cargo: 'Analista' }));
  const resultado = await obterMetricas(7);
  assert.equal(resultado.firestore.resumoUsuarios.novosNoPeriodo, 1);
  assert.equal(resultado.firestore.estudosPorDia.at(-1).sessoes, 8);
  assert.equal(resultado.firestore.estudosPorDia.at(-1).minutos, 28);
  assert.equal(resultado.firestore.topMateriasEstudadas.length, 6);
  assert.equal(resultado.firestore.topMateriasEstudadas[0].minutos, 7);
  assert.equal(resultado.firestore.topConcursosEstudados.length, 6);
});

test('dias inválidos são rejeitados antes de ler Firestore ou GA4', async () => {
  for (const dias of ['abc', 8, 0, '', ['7'], { dias: 7 }]) {
    await assert.rejects(obterMetricas(dias), error => error.status === 400);
  }
  assert.equal(db.consultas, 0);
  assert.equal(chamadas.length, 0);
});

test('falha OAuth2 mantém métricas Firestore', async () => {
  JWT.prototype.getAccessToken = async () => { throw new Error('Falha OAuth2'); };
  const resultado = await obterMetricas(7);
  assert.equal(resultado.analytics.disponivel, false);
  assert.equal(resultado.firestore.resumoUsuarios.total, 0);
  assert.equal(chamadas.length, 0);
});

test('timeout ou propriedade inválida preservam o fallback do Analytics', async () => {
  responderGa4 = async () => { throw Object.assign(new Error('Timeout'), { name: 'TimeoutError' }); };
  const resultado = await obterMetricas(7);
  assert.equal(resultado.analytics.disponivel, false);
  assert.match(resultado.analytics.motivo, /demorou demais/);
  process.env.GA4_PROPERTY_ID = 'valor-invalido';
  const invalido = await obterMetricas(7);
  assert.deepEqual(invalido.analytics, {
    disponivel: false, motivo: 'GA4_PROPERTY_ID deve conter o ID numérico da propriedade.', configurado: true,
  });
  assert.equal(chamadas.length, 4);
});

test('falha Firestore não é guardada no cache e permite recuperação', async () => {
  delete process.env.GA4_PROPERTY_ID;
  db.falhar = true;
  await assert.rejects(obterMetricas(7), /Firestore indisponível/);
  db.falhar = false;
  const resultado = await obterMetricas(7);
  assert.equal(resultado.firestore.resumoUsuarios.total, 0);
  assert.equal(db.consultas, 12);
});

test('endpoint exige admin, retorna fallback GA4 com HTTP 200 e valida dias', async t => {
  delete process.env.GA4_PROPERTY_ID;
  popularBanco();
  delete require.cache[require.resolve('../index')];
  const server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function consultar(token, query = '?dias=7') {
    return fetchOriginal('http://127.0.0.1:' + server.address().port + '/admin/dashboard/metricas' + query, {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
  }
  assert.equal((await consultar()).status, 401);
  assert.equal((await consultar('invalido')).status, 401);
  assert.equal((await consultar('usuario')).status, 403);
  const res = await consultar('admin');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const resultado = await res.json();
  assert.equal(resultado.analytics.disponivel, false);
  assert.equal(resultado.firestore.resumoUsuarios.total, 5);
  const invalido = await consultar('admin', '?dias=15');
  assert.equal(invalido.status, 400);
  assert.deepEqual(await invalido.json(), { erro: 'dias deve ser 7, 28 ou 90.' });
});
