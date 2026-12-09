const admin = require('firebase-admin');

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config({ quiet: true });
}

function lerContaDeServico() {
  let conta;
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (json) {
    try {
      let texto = json;
      if (texto.startsWith("'") && texto.endsWith("'")) {
        texto = texto.slice(1, -1).trim();
      }
      try {
        conta = JSON.parse(texto);
      } catch {
        if (!texto.startsWith('"') || !texto.endsWith('"')) throw new Error();
        conta = JSON.parse(texto.slice(1, -1).trim());
      }
      if (typeof conta === 'string') conta = JSON.parse(conta.trim());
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
    projectId: conta.project_id.trim(),
    clientEmail: conta.client_email.trim(),
    privateKey: conta.private_key.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').trim(),
  };
}

let firestore;

function inicializarFirebase() {
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(lerContaDeServico()) });
  }
}

function obterAuth() {
  inicializarFirebase();
  return admin.auth();
}

function obterMessaging() {
  inicializarFirebase();
  return admin.messaging();
}

function obterFirestore() {
  if (firestore) return firestore;
  inicializarFirebase();
  const instancia = admin.firestore();
  instancia.settings({ preferRest: true });
  firestore = instancia;
  return firestore;
}

module.exports = { obterFirestore, obterAuth, obterMessaging, lerContaDeServico };
