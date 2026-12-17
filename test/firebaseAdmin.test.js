const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lerContaDeServico } = require('../firebaseAdmin');

test('configuração Firebase rejeita JSON inválido ou credenciais incompletas', t => {
  const chaves = ['FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'];
  const anterior = Object.fromEntries(chaves.map(chave => [chave, process.env[chave]]));
  t.after(() => {
    for (const chave of chaves) {
      if (anterior[chave] === undefined) delete process.env[chave]; else process.env[chave] = anterior[chave];
    }
  });
  for (const chave of chaves) delete process.env[chave];
  assert.throws(() => lerContaDeServico(), /incompleta/);
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{inválido';
  assert.throws(() => lerContaDeServico(), /JSON inválido/);
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'projeto' });
  assert.throws(() => lerContaDeServico(), /incompleta/);
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: ' projeto ', client_email: ' conta@teste.local ', private_key: 'linha1\\nlinha2',
  });
  assert.deepEqual(lerContaDeServico(), {
    projectId: 'projeto', clientEmail: 'conta@teste.local', privateKey: 'linha1\nlinha2',
  });
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  process.env.FIREBASE_PROJECT_ID = 'projeto-ambiente';
  process.env.FIREBASE_CLIENT_EMAIL = 'conta@teste.local';
  process.env.FIREBASE_PRIVATE_KEY = 'chave-ficticia';
  assert.equal(lerContaDeServico().projectId, 'projeto-ambiente');
});
