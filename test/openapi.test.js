const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('../index');

test('OpenAPI e Swagger UI respondem sem autenticação, com CDN e CORS', async t => {
  const server = app.listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const [ui, uiWithSlash, specResponse, preflight, root, admin] = await Promise.all([
    fetch(base + '/api-docs'),
    fetch(base + '/api-docs/'),
    fetch(base + '/api-docs.json'),
    fetch(base + '/api-docs', { method: 'OPTIONS' }),
    fetch(base + '/'),
    fetch(base + '/admin/notificacoes'),
  ]);

  assert.equal(ui.status, 200);
  assert.equal(uiWithSlash.status, 200);
  assert.match(ui.headers.get('content-type'), /text\/html/);
  const html = await ui.text();
  assert.equal(await uiWithSlash.text(), html);
  assert.match(html, /https:\/\/unpkg\.com\/swagger-ui-dist@5\.11\.0\/swagger-ui\.css/);
  assert.match(html, /https:\/\/unpkg\.com\/swagger-ui-dist@5\.11\.0\/swagger-ui-bundle\.js/);
  assert.match(html, /https:\/\/unpkg\.com\/swagger-ui-dist@5\.11\.0\/swagger-ui-standalone-preset\.js/);
  assert.match(html, /url: '\/api-docs\.json'/);
  assert.doesNotMatch(html, /(?:src|href)="\.\//);
  assert.equal(specResponse.status, 200);
  assert.match(specResponse.headers.get('content-type'), /application\/json/);
  assert.equal(preflight.status, 200);
  assert.equal(root.status, 200);
  assert.equal(admin.status, 401);
  assert.equal(ui.headers.get('access-control-allow-origin'), '*');
  assert.equal(specResponse.headers.get('access-control-allow-origin'), '*');

  const spec = await specResponse.json();
  assert.equal(spec.openapi, '3.0.3');
  assert.equal(spec.servers[0].url, '/');
  assert.equal(spec.security, undefined);
  assert.equal(spec.paths['/editais'].get.security, undefined);
  assert.deepEqual(spec.paths['/admin/extrair-edital'].post.security, [{ firebaseBearer: [] }]);
  const operations = Object.values(spec.paths).flatMap(path =>
    Object.entries(path).filter(([method]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method)));
  assert.equal(operations.length, 15);
  for (const path of ['/usuarios/editais/ia/cargos', '/usuarios/editais/ia/extrair-cargo']) {
    assert.deepEqual(spec.paths[path].post.security, [{ firebaseBearer: [] }]);
    assert.equal(spec.paths[path].post.responses[403], undefined);
  }
  const references = [];
  const walk = value => {
    if (!value || typeof value !== 'object') return;
    if (value.$ref) references.push(value.$ref);
    for (const child of Object.values(value)) walk(child);
  };
  walk(spec);
  for (const reference of references) {
    assert.ok(spec.components.schemas[reference.split('/').at(-1)], reference);
  }
});
