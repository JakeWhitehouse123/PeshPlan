const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { makeFixtureServer } = require('../tools/dev-server.cjs');

const read = file => readFileSync(file, 'utf8');
const app = read('index.html');
const sync = read('life-sync.js');
const finance = read('life-finance.js');
const nutrition = read('life-nutrition.js');

function evaluate(context, code) {
  return JSON.parse(JSON.stringify(vm.runInContext(code, context)));
}

test('all active and historical scripts parse and the PWA references existing assets', () => {
  for (const file of ['index.html', 'daybook-v4.html', 'legacy-v19.html']) {
    for (const [, attrs, source] of read(file).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (!/\bsrc\s*=/i.test(attrs)) new vm.Script(source, { filename: file });
    }
  }
  for (const file of ['life-sync.js', 'life-finance.js', 'life-nutrition.js', 'life-assistant.js', 'life-reminders.js', 'life-hub.js', 'sw.js']) {
    new vm.Script(read(file), { filename: file });
  }
  const shell = vm.runInNewContext(read('sw.js').match(/const shell=(\[[^\]]+\])/)[1]);
  const manifest = JSON.parse(read('manifest.json'));
  for (const url of [manifest.start_url, ...manifest.icons.map(icon => icon.src), ...shell]) {
    assert.ok(existsSync(url.split('?')[0]), url);
  }
  for (const [, src] of app.matchAll(/<script src="([^"]+)"/g)) assert.ok(shell.includes(src), src);
});

test('the conflict resolution flow keeps independent records with either choice', () => {
  for (const choice of ['device', 'cloud']) {
    const context = vm.createContext({ confirm: () => true, backupCount: 0, scheduled: 0 });
    const resolve = app.slice(app.indexOf('function dbResolve('), app.indexOf('async function dbSignOut('));
    vm.runInContext(sync + '\n' + resolve + `
      const dbClone = value => JSON.parse(JSON.stringify(value));
      const base = { record: [{ id: 1, name: 'Original' }, { id: 4, name: 'Removed locally' }] };
      const remote = { record: [{ id: 1, name: 'Remote' }, { id: 3, name: 'Remote addition' }, { id: 4, name: 'Removed locally' }] };
      let local = { record: [{ id: 1, name: 'Local' }, { id: 2, name: 'Local addition' }] };
      let dbConflict = { base, cloud: remote }, dbBase = base;
      const dbSnapshot = () => local;
      const dbExport = () => backupCount++;
      const dbApply = value => local = value;
      const dbStore = () => {};
      const render = () => {};
      const dbSchedule = () => scheduled++;
    `, context);
    const result = evaluate(context, `dbResolve(${JSON.stringify(choice)}); ({ local, dbBase, dbConflict, backupCount, scheduled })`);
    assert.deepEqual(result.local.record, [
      { id: 1, name: choice === 'device' ? 'Local' : 'Remote' },
      { id: 2, name: 'Local addition' }, { id: 3, name: 'Remote addition' }
    ]);
    assert.equal(result.dbBase.record[0].name, 'Remote');
    assert.equal(result.dbConflict, null);
    assert.equal(result.backupCount, 1);
    assert.equal(result.scheduled, 1);
  }
});

test('merge preserves a later remote addition and flags an edit versus a deletion', () => {
  const context = vm.createContext();
  vm.runInContext(sync, context);
  assert.deepEqual(evaluate(context, `(() => {
    const base = [{ id: 1, done: false }];
    const remote = [{ id: 1, done: true }, { id: 2, done: false }];
    const conflicts = [];
    return { resolved: threeWay(base, [], remote, '', conflicts, 'cloud'), conflicts };
  })()`), { resolved: [{ id: 1, done: true }, { id: 2, done: false }], conflicts: ['/1'] });
});

function calculations() {
  const context = vm.createContext();
  vm.runInContext(`
    const dayDate = key => new Date(key + 'T12:00:00');
    const add = (key, offset) => {
      const date = dayDate(key);
      date.setDate(date.getDate() + offset);
      return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-');
    };
    const nutrientDefs = [['kcal'], ['protein']];
    const sharedMealPlans = () => [{ mealId: 2, portion: 2 }];
    const plannedDone = () => false;
  ` + finance.slice(0, finance.indexOf('function finAccount('))
    + nutrition.slice(0, nutrition.indexOf('function mealEffective('))
    + nutrition.slice(nutrition.indexOf('function shoppingCalc('), nutrition.indexOf('function shoppingToggle(')), context);
  return context;
}

test('finance handles leap-year recurrence, savings caps, transfers and paid bills', () => {
  const context = calculations();
  assert.deepEqual(evaluate(context, `finDue({ start: '2028-01-31', frequency: 'monthly' }, '2028-02-01', '2028-03-31')`), ['2028-02-29', '2028-03-31']);
  const results = evaluate(context, `
    life.accounts.push({ id: 'a', type: 'current', opening: 10000, start: '2028-01-01' },
      { id: 'b', type: 'savings', opening: 0, start: '2028-01-01' });
    life.moneyGoals.push({ kind: 'saving', monthlyContribution: 1500, target: 2000, progress: 0 });
    life.recurring.push({ id: 'bill', kind: 'expense', amount: 500, frequency: 'once', start: '2028-02-10' });
    life.transactions.push({ kind: 'transfer', account: 'a', to: 'b', amount: 300, date: '2028-02-01' },
      { kind: 'expense', account: 'a', amount: 500, date: '2028-02-01', recurringId: 'bill', dueDate: '2028-02-10' });
    finForecast('2028-02-01').slice(0, 3).map(x => [x.cash, x.expense, x.savings, x.available]);
  `);
  assert.deepEqual(results, [[9500, 0, 1200, 8000], [9500, 0, 800, 7200], [9500, 0, 0, 7200]]);
});

test('recipe and shopping scale servings and round packs without double counting manual quantities', () => {
  const context = calculations();
  const results = evaluate(context, `
    life.ingredients.push({ id: 1, name: 'Example', category: 'Test', pack: 100, price: 201, n: { kcal: 400 } });
    life.pantry.push({ ingredient: 1, qty: 40 });
    life.recipes.push({ mealId: 2, servings: 2, lines: [{ ingredient: 1, qty: 150 }] });
    life.shoppingChecks.push({ ingredient: 1, week: '2028-02-01', manualQty: 120 });
    ({ recipe: recipeCalc(life.recipes[0]), shopping: shoppingCalc('2028-02-01', '2028-02-07').items.map(x => [x.amount, x.stock, x.need, x.packs, x.cost]) });
  `);
  assert.deepEqual(results.recipe, { n: { kcal: 300 }, cost: 302, portionCost: 151, missing: ['protein'] });
  assert.deepEqual(results.shopping, [[150, 40, 120, 2, 402]]);
});

test('local fixture accepts only synthetic sign-in and rejects stale state writes', async t => {
  const server = makeFixtureServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const html = await fetch(origin);
  assert.match(html.headers.get('Content-Security-Policy'), /connect-src 'self'/);
  const tokenUrl = origin + '/auth/v1/token?grant_type=password';
  const login = password => fetch(tokenUrl, { method: 'POST', body: JSON.stringify({ email: 'demo@example.test', password }) });
  assert.equal((await login('wrong')).status, 401);
  const { access_token: token, user } = await (await login('local-demo')).json();
  const stateUrl = origin + '/rest/v1/peshplan_state?user_id=eq.' + user.id;
  assert.equal((await fetch(stateUrl)).status, 401);
  const headers = { authorization: 'Bearer ' + token };
  const [state] = await (await fetch(stateUrl, { headers })).json();
  const update = revision => fetch(stateUrl + '&revision=eq.' + revision, {
    method: 'PATCH', headers, body: JSON.stringify({ revision: revision + 1, payload: state.payload })
  }).then(response => response.json());
  assert.equal((await update(state.revision))[0].revision, 2);
  assert.deepEqual(await update(state.revision), []);
});

test('cash forecast credits active goals and only reserves unused category limits', () => {
  const results = evaluate(calculations(), `
    life.accounts.push({ id: 'a', type: 'current', opening: 10000, start: '2028-01-01' },
      { id: 'b', type: 'savings', opening: 0, start: '2028-01-01' });
    life.moneyGoals.push({ kind: 'saving', monthlyContribution: 500, target: 1000, progress: 1000 },
      { kind: 'saving', monthlyContribution: 1500, target: 3000, progress: 0 });
    life.budgets.push({ category: 'Groceries', amount: 1000 });
    life.recurring.push({ id: 'bill', category: 'Groceries', kind: 'expense', amount: 500, frequency: 'once', start: '2028-02-10' });
    life.transactions.push({ kind: 'transfer', account: 'a', to: 'b', amount: 300, date: '2028-02-01' },
      { kind: 'expense', category: 'Groceries', account: 'a', amount: 200, date: '2028-02-01' });
    [false, true].map(include => {
      const row = finForecast('2028-02-02', include)[0];
      return [row.cash, row.budget, row.savings, row.available];
    });
  `);
  assert.deepEqual(results, [[9300, 0, 1200, 7800], [9000, 300, 1200, 7500]]);
});

test('spend estimate stops before payday, reserves both monthly budgets and excludes future income',()=>{
 const ctx=calculations();
 vm.runInContext(read('life-hub.js'),ctx);
 assert.deepEqual(evaluate(ctx,`
 life.accounts.push({id:1,type:'current',opening:10000,start:'2028-01-01'},{id:2,type:'savings',opening:5000,start:'2028-01-01'});
 life.budgets.push({category:'Food',amount:1000});
 life.moneyGoals.push({kind:'saving',monthlyContribution:500,target:3000,progress:0});
 life.recurring.push({id:4,kind:'expense',frequency:'once',amount:500,start:'2028-02-01',category:'Food'},
 {id:5,kind:'expense',frequency:'once',amount:900,start:'2028-02-03'});
 life.transactions.push({kind:'income',account:1,date:'2028-02-02',amount:10000},{kind:'expense',account:1,date:'2028-01-20',amount:250,category:'Food'});
 hubCash('2028-01-30','2028-02-03')
 `),{opening:9750,left:7000,daysLeft:4,daily:1750,budget:1250,saved:1000});
});
