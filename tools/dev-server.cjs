const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');

const repo = resolve(__dirname, '..');
const user = { id: '00000000-0000-4000-8000-000000000001' };
const token = 'local-fixture-token';
const served = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ...['index.html', 'daybook-v4.html', 'legacy-v19.html'].map(name => ['/' + name, [name, 'text/html; charset=utf-8']]),
  ...['life-sync.js', 'life-finance.js', 'life-nutrition.js', 'life-assistant.js', 'life-reminders.js', 'life-hub.js', 'sw.js'].map(name => ['/' + name, [name, 'text/javascript; charset=utf-8']]),
  ...['cat-icon-192.webp', 'cat-icon-512.webp'].map(name => ['/' + name, [name, 'image/webp']]),
  ['/manifest.json', ['manifest.json', 'application/manifest+json']]
]);

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 5_000_000) throw new Error('Fixture request is too large');
  }
  return JSON.parse(body);
}

function makeFixtureServer({ transformAsset = (file, content) => content, assistantProtocol = 7 } = {}) {
  const daybook = {
    schema: 1, days: {}, activityLibrary: [], exerciseLibrary: [], mealLibrary: [],
    routines: [], longTargets: [], suggestions: [], chat: [], groupTemplates: []
  };
  let state = { revision: 1, payload: { daybook, lifePlanning: {} } };

  return createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const method = request.method;
    try {
      if (method === 'GET' && served.has(url.pathname)) {
        const [file, type] = served.get(url.pathname);
        const content = transformAsset(file, await readFile(resolve(repo, file)));
        response.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': 'no-cache',
          'Content-Security-Policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'"
        });
        return response.end(content);
      }
      if (url.pathname === '/auth/v1/token' && method === 'POST') {
        const input = await readJson(request);
        const grant = url.searchParams.get('grant_type');
        const valid = grant === 'password' && input.email === 'demo@example.test' && input.password === 'local-demo'
          || grant === 'refresh_token' && input.refresh_token === token;
        if (!valid) return sendJson(response, 401, { error: 'Use the synthetic demo account' });
        return sendJson(response, 200, { user, access_token: token, refresh_token: token, expires_in: 3600 });
      }
      if (request.headers.authorization !== 'Bearer ' + token) return sendJson(response, 401, { error: 'Fixture sign-in required' });
      if (url.pathname === '/auth/v1/user' && method === 'GET') return sendJson(response, 200, user);
      if (url.pathname === '/auth/v1/logout' && method === 'POST') return sendJson(response, 200, {});
      if (url.pathname === '/rest/v1/peshplan_state' && url.searchParams.get('user_id') === 'eq.' + user.id) {
        if (method === 'GET') return sendJson(response, 200, [state]);
        if (method === 'PATCH') {
          const next = await readJson(request);
          if (url.searchParams.get('revision') !== 'eq.' + state.revision) return sendJson(response, 200, []);
          if (next.revision !== state.revision + 1 || !next.payload?.daybook) return sendJson(response, 400, { error: 'Invalid state revision' });
          state = { revision: next.revision, payload: next.payload };
          return sendJson(response, 200, [state]);
        }
      }
      if (url.pathname === '/functions/v1/peshplan-assistant' && method === 'POST') {
        const input = await readJson(request);
        const actions = input.requested && input.explicitProposal
          ? [{ type: 'change', entity: 'suggestion', operation: 'create', name: 'Synthetic assistant suggestion', ref: '', date: input.clientDate, changes: { text: 'Synthetic assistant suggestion' } }]
          : [];
        return sendJson(response, 200, { protocol: assistantProtocol, reply: 'Local assistant fixture.', actions });
      }
      if (url.pathname === '/functions/v1/peshplan-receipt' && method === 'POST') {
        await readJson(request);
        return sendJson(response, 200, { merchant: 'Example Shop', category: 'Groceries', currency: 'GBP', totalPence: 425, items: [{ name: 'Example item', amountPence: 425 }] });
      }
      return sendJson(response, 404, { error: 'Unknown local fixture route' });
    } catch {
      if (!response.headersSent) sendJson(response, 400, { error: 'Invalid local request' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PESHPLAN_TEST_PORT || 8000);
  makeFixtureServer().listen(port, '127.0.0.1', () => {
    console.log('PeshPlan synthetic preview at http://127.0.0.1:' + port + '/');
  });
}

module.exports = { makeFixtureServer };
