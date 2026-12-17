const { test } = require('node:test');
const assert = require('node:assert/strict');
const { avaliarResultado } = require('../scripts/testeCarga');

const base = { p95: 500, taxaFalhas: 1, requisicoes: 1, errosExecucao: 0 };

test('avaliação aprova exatamente os quatro limites de aceitação', () => {
  const resultado = avaliarResultado(base);
  assert.equal(resultado.aprovado, true);
  assert.equal(resultado.status, 'APROVADO');
  assert.equal(resultado.criterios.length, 4);
  assert.ok(resultado.criterios.every(item => item.aprovado));
});

test('avaliação reprova cada critério ultrapassado e lista as falhas', () => {
  const alteracoes = [
    { p95: 500.01 },
    { taxaFalhas: 1.01 },
    { requisicoes: 0 },
    { errosExecucao: 1 },
  ];
  for (let i = 0; i < alteracoes.length; i++) {
    const resultado = avaliarResultado({ ...base, ...alteracoes[i] });
    assert.equal(resultado.aprovado, false);
    assert.equal(resultado.status, 'REPROVADO');
    assert.deepEqual(resultado.criterios.map(item => item.aprovado),
      [0, 1, 2, 3].map(indice => indice !== i));
  }
  const todos = avaliarResultado({ p95: null, taxaFalhas: 2,
    requisicoes: 0, errosExecucao: 2 });
  assert.equal(todos.criterios.filter(item => !item.aprovado).length, 4);
});
