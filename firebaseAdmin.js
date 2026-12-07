const admin = require('firebase-admin');

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config({ quiet: true });
}

function lerContaDeServico() {
  let conta;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      conta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON contém JSON inválido.');
    }
  } else {
    conta = {
      project_id: process.env.FIREBASE_PROJECT_ID,
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      private_key: process.env.FIREBASE_PRIVATE_KEY,
    };
  }

  const campos = [conta?.project_id, conta?.client_email, conta?.private_key];
  if (!campos.every(valor => typeof valor === 'string' && valor.trim())) {
    throw new Error('Configuração da conta de serviço do Firebase incompleta.');
  }

  return {
    projectId: conta.project_id,
    clientEmail: conta.client_email,
    privateKey: conta.private_key.replace(/\\n/g, '\n'),
  };
}

function obterFirestore() {
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(lerContaDeServico()) });
  }
  return admin.firestore();
}

module.exports = { obterFirestore };
