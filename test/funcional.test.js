const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { iniciarApiMemoria } = require('./helpers/apiMemoria');
const { PADRAO } = require('../planosService');

const saida = path.join(__dirname, '../reports/funcional-resultado.json');

test('Suíte funcional HTTP — caixa-preta', async t => {
  const ambiente = await iniciarApiMemoria({ simularGemini: true });
  const casos = [];
  let chamadoId;
  const anexo = {
    url: 'https://firebasestorage.googleapis.com/v0/b/teste/o/img.png?alt=media',
    storagePath: 'usuarios/aluno/suporte/img.png', nomeArquivo: 'img.png', mimeType: 'image/png', tamanhoBytes: 100,
  };
  const corpoChamado = mensagem => ({ categoria: 'duvida', assunto: 'Teste funcional', mensagem });
  const ia = { texto: 'Edital público para Analista', cargoAlvo: 'Analista' };
  const configuracao = limite => ({
    free: PADRAO.free,
    pro: { ...PADRAO.pro, limites: { ...PADRAO.pro.limites, iaExtrairCargoDia: limite } },
  });
  async function requisitar(metodo, endpoint, token, body) {
    const resposta = await ambiente.fetchHttp(ambiente.base + endpoint, {
      method: metodo,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const texto = await resposta.text();
    let dados;
    try { dados = JSON.parse(texto); } catch { dados = texto; }
    return { status: resposta.status, dados };
  }
  async function caso(id, modulo, endpoint, tecnica, entrada, esperado, metodo = 'GET', token, body, validar) {
    await t.test(`${id} ${modulo}: ${entrada}`, async () => {
      const inicio = performance.now();
      let obtido = 'sem resposta';
      let status = 'falhou';
      try {
        const resposta = await requisitar(metodo, endpoint, token, body);
        obtido = resposta.status;
        assert.ok(Array.isArray(esperado) ? esperado.includes(obtido) : esperado === obtido);
        if (validar) await validar(resposta);
        status = 'passou';
      } finally {
        casos.push({ id, modulo, endpoint: `${metodo} ${endpoint}`, tecnica, entrada, esperado,
          obtido, status, duracaoMs: Number((performance.now() - inicio).toFixed(2)) });
      }
    });
  }
  const eq = 'Partição de Equivalência';
  const limite = 'Análise de Valor-Limite';
  const acesso = 'Segurança/Controle de Acesso';
  try {
    await caso('CT-01', 'Rotas públicas', '/', eq, 'Raiz', 200, 'GET', undefined, undefined,
      r => assert.match(r.dados, /API do Bizzu Concursos/));
    await caso('CT-02', 'Editais', '/editais', eq, 'Lista disponível', 200, 'GET', undefined, undefined,
      r => assert.equal(r.dados[0].id, 'edital-1'));
    await caso('CT-03', 'Editais', '/editais/edital-1', eq, 'ID existente', 200, 'GET', undefined, undefined,
      r => assert.equal(r.dados.cargo, 'Analista'));
    await caso('CT-04', 'Editais', '/editais/ausente', eq, 'ID inexistente', 404);
    await caso('CT-05', 'Matérias', '/materias', eq, 'Lista disponível', 200, 'GET', undefined, undefined,
      r => assert.deepEqual(r.dados, ['Português']));
    await caso('CT-06', 'Documentação', '/api-docs.json', eq, 'OpenAPI público', 200, 'GET', undefined, undefined,
      r => assert.ok(r.dados.openapi));
    await caso('CT-07', 'Autenticação', '/admin/me', acesso, 'Sem token', 401);
    await caso('CT-08', 'Autenticação', '/admin/me', acesso, 'Token inválido', 401, 'GET', 'invalido');
    await caso('CT-09', 'RBAC', '/admin/me', acesso, 'Usuário comum', 403, 'GET', 'aluno');
    await caso('CT-10', 'RBAC', '/admin/admins', acesso, 'Admin sem permissão admins', 403, 'GET', 'admin');
    await caso('CT-11', 'RBAC', '/admin/planos/config', acesso, 'Admin com permissão planos', 200, 'GET', 'admin');
    await caso('CT-12', 'Conta Dona', '/admin/admins/dona@bizzu.com', acesso, 'Desativação proibida', 403,
      'PATCH', 'dona', { ativo: false });
    await caso('CT-13', 'Conta Dona', '/admin/admins/dona@bizzu.com', acesso, 'Exclusão proibida', 403,
      'DELETE', 'dona');
    await caso('CT-14', 'Suporte', '/usuarios/suporte/chamados', limite, 'Mensagem de 1 caractere', 400,
      'POST', 'aluno', corpoChamado('a'));
    await caso('CT-15', 'Suporte', '/usuarios/suporte/chamados', limite, 'Mensagem de 2 caracteres', 201,
      'POST', 'aluno', corpoChamado('ab'), r => { chamadoId = r.dados.chamado.id; assert.equal(r.dados.mensagem.texto, 'ab'); });
    await caso('CT-16', 'Suporte', `/usuarios/suporte/chamados/${chamadoId}/mensagens`, limite,
      'Mensagem de 10.000 caracteres', 201, 'POST', 'aluno', { mensagem: 'a'.repeat(10000) },
      r => assert.equal(r.dados.mensagem.texto.length, 10000));
    await caso('CT-17', 'Suporte', `/usuarios/suporte/chamados/${chamadoId}/mensagens`, limite,
      'Mensagem de 10.001 caracteres', 400, 'POST', 'aluno', { mensagem: 'a'.repeat(10001) });
    await caso('CT-18', 'Suporte', `/usuarios/suporte/chamados/${chamadoId}/mensagens`, limite,
      'Mensagem vazia com anexo válido', 201, 'POST', 'aluno', { mensagem: '', anexos: [anexo] },
      r => assert.equal(r.dados.mensagem.anexos.length, 1));
    await caso('CT-19', 'Suporte', `/usuarios/suporte/chamados/${chamadoId}/mensagens`, eq,
      'Campo legado texto', 201, 'POST', 'aluno', { texto: 'texto legado' },
      r => assert.equal(r.dados.mensagem.texto, 'texto legado'));
    await caso('CT-20', 'Suporte', `/usuarios/suporte/chamados/${chamadoId}/mensagens`, eq,
      'Campo mensagem', 201, 'POST', 'aluno', { mensagem: 'texto atual' },
      r => assert.equal(r.dados.mensagem.texto, 'texto atual'));
    await caso('CT-21', 'Planos e IA', '/usuarios/editais/ia/extrair-cargo', acesso,
      'Plano Grátis bloqueado', 403, 'POST', 'aluno', ia,
      r => assert.equal(r.dados.codigo, 'PLANO_RECURSO_BLOQUEADO'));
    await caso('CT-22', 'Planos e IA', '/admin/planos/config', eq,
      'Limite Pro atualizado para 1', 200, 'PUT', 'admin', configuracao(1),
      r => assert.equal(r.dados.pro.limites.iaExtrairCargoDia, 1));
    await caso('CT-23', 'Planos e IA', '/usuarios/editais/ia/extrair-cargo', eq,
      'Plano Pro liberado', 200, 'POST', 'pro', ia);
    await caso('CT-24', 'Planos e IA', '/usuarios/editais/ia/extrair-cargo', limite,
      'Cota diária excedida', 429, 'POST', 'pro', ia,
      r => assert.equal(r.dados.codigo, 'USER_AI_DAILY_LIMIT'));
    await caso('CT-25', 'Planos e IA', '/admin/planos/config', eq,
      'Limite Pro atualizado para ilimitado', 200, 'PUT', 'admin', configuracao(-1));
    await caso('CT-26', 'Planos e IA', '/usuarios/editais/ia/extrair-cargo', eq,
      'Liberação dinâmica após PUT', 200, 'POST', 'pro', ia);
  } finally {
    await ambiente.fechar();
    fs.mkdirSync(path.dirname(saida), { recursive: true });
    fs.writeFileSync(saida, JSON.stringify({ executadoEm: new Date().toISOString(), total: casos.length,
      passou: casos.filter(c => c.status === 'passou').length, falhou: casos.filter(c => c.status === 'falhou').length,
      casos }, null, 2) + '\n');
  }
});
