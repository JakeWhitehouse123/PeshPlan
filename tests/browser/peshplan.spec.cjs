const { test, expect } = require('@playwright/test');
const { makeFixtureServer } = require('../../tools/dev-server.cjs');

async function openFixture(options) {
  const server = makeFixtureServer(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => {
      // A service worker or reconnected browser can still hold a fixture socket open.
      server.close(resolve);
      server.closeAllConnections();
    })
  };
}

async function signIn(page, url) {
  await page.goto(url);
  const form = page.locator('#dbSignIn');
  await expect(form).toBeVisible();
  await form.locator('[name=email]').fill('demo@example.test');
  await form.locator('[name=password]').fill('local-demo');
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#app')).toBeVisible();
  await expect.poll(() => page.evaluate(() => dbStatus)).toBe('Synced');
}

test('sign-in, navigation and offline reload', async ({ page, context }) => {
  const fixture = await openFixture();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await signIn(page, fixture.url);
    await page.getByRole('button', { name: 'Finance', exact: true }).filter({ visible: true }).first().click();
    await expect.poll(() => page.evaluate(() => window.location.origin === PROJECT)).toBe(true);
    await expect.poll(() => page.evaluate(() => page)).toBe('finance');
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false);
    await fixture.close();
  }
});

test('assistant preview, dismiss, approve and replay use synthetic records', async ({ page }) => {
  const fixture = await openFixture();
  try {
    await signIn(page, fixture.url);
    await page.evaluate(() => go('assistant'));
    const question = page.locator('#question').filter({ visible: true });
    const requestProposal = async () => {
      await question.fill('Propose a synthetic suggestion');
      await page.evaluate(() => askCat(-1, true));
      await expect(page.getByRole('heading', { name: 'Review proposed changes' })).toBeVisible();
    };
    await requestProposal();
    await expect.poll(() => page.evaluate(() => suggestions.length)).toBe(0);
    await page.getByRole('button', { name: 'Dismiss proposal' }).click();
    await expect.poll(() => page.evaluate(() => chat.at(-1).aiActionStatus)).toBe('dismissed');
    await expect.poll(() => page.evaluate(() => suggestions.length)).toBe(0);
    await requestProposal();
    const id = await page.evaluate(() => chat.at(-1).id);
    await page.locator('#ai-review-approve').click();
    await expect.poll(() => page.evaluate(() => suggestions.map(s => s.text))).toEqual(['Synthetic assistant suggestion']);
    await expect.poll(() => page.evaluate(() => dbStatus)).toBe('Synced');
    await page.evaluate(id => ai4Approve(id), id);
    await expect.poll(() => page.evaluate(() => suggestions.length)).toBe(1);
  } finally {
    await fixture.close();
  }
});

test('assistant shares no app context when disabled and rejects a protocol mismatch', async ({ page }) => {
  const fixture = await openFixture({ assistantProtocol: 6 });
  try {
    await signIn(page, fixture.url);
    await page.evaluate(() => { go('assistant'); setAiContext(false); });
    const question = page.locator('#question').filter({ visible: true });
    await question.fill('Synthetic context test');
    const outgoing = page.waitForRequest(request => request.url().endsWith('/functions/v1/peshplan-assistant'));
    await page.evaluate(() => askCat(-1, true));
    const body = (await outgoing).postDataJSON();
    expect(body.context).toBeNull();
    expect(body.requested).toBe(false);
    await page.evaluate(() => setAiContext(true));
    await question.fill('Propose a synthetic suggestion');
    await page.evaluate(() => askCat(-1, true));
    await expect.poll(() => page.evaluate(() => chat.at(-1).text)).toContain('Client/backend version mismatch');
    await expect(page.getByRole('heading', { name: 'Review proposed changes' })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => suggestions.length)).toBe(0);
  } finally {
    await fixture.close();
  }
});

test('assistant refuses to apply a proposal whose affected record changed after review', async ({ page }) => {
  const fixture = await openFixture();
  try {
    await signIn(page, fixture.url);
    await page.evaluate(() => go('assistant'));
    await page.locator('#question').filter({ visible: true }).fill('Propose a synthetic suggestion');
    await page.evaluate(() => askCat(-1, true));
    await expect(page.getByRole('heading', { name: 'Review proposed changes' })).toBeVisible();
    await page.evaluate(() => {
      const affectedId = chat.at(-1).aiReview[0].id;
      suggestions.push({ id: affectedId, text: 'Saved after the preview', status: 'New', date: dbDate() });
      render();
    });
    await page.locator('#ai-review-approve').click();
    await expect.poll(() => page.evaluate(() => chat.at(-1).aiActionStatus)).toBe('stale');
    await expect.poll(() => page.evaluate(() => suggestions.map(record => record.text))).toEqual(['Saved after the preview']);
  } finally {
    await fixture.close();
  }
});

test('two clients preserve independent edits after an offline conflict', async ({ browser, page, context }) => {
  const fixture = await openFixture();
  const other = await browser.newContext();
  try {
    await signIn(page, fixture.url);
    await page.evaluate(async () => {
      suggestions.push({ id: 1, text: 'Initial', status: 'New', date: dbDate() });
      render();
      await dbSync();
    });
    const second = await other.newPage();
    await signIn(second, fixture.url);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect.poll(() => second.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.evaluate(() => {
      suggestions[0].text = 'Offline edit';
      suggestions.push({ id: 2, text: 'Offline addition', status: 'New', date: dbDate() });
      render();
    });
    await second.evaluate(async () => {
      suggestions[0].text = 'Online edit';
      suggestions.push({ id: 3, text: 'Online addition', status: 'New', date: dbDate() });
      render();
      await dbSync();
    });
    await context.setOffline(false);
    await expect.poll(() => page.evaluate(() => dbStatus)).toContain('Sync conflict');
    await page.evaluate(() => go('settings'));
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Use cloud', exact: true }).click();
    const expected = ['Offline addition', 'Online addition', 'Online edit'];
    await expect.poll(() => page.evaluate(() => dbStatus)).toBe('Synced');
    await expect.poll(() => page.evaluate(() => suggestions.map(s => s.text).sort())).toEqual(expected);
    await second.evaluate(() => dbSync());
    await expect.poll(() => second.evaluate(() => suggestions.map(s => s.text).sort())).toEqual(expected);
  } finally {
    await other.close();
    await context.setOffline(false);
    await fixture.close();
  }
});

test('review a statement, combine a transfer and attach a receipt without counting it twice', async ({ page }) => {
  const fixture = await openFixture();
  try {
    await signIn(page, fixture.url);
    await page.evaluate(() => {
      life.accounts.push({id: 1, name: 'Current', type: 'current', opening: 50000, start: '2020-01-01'},
        {id: 2, name: 'Savings', type: 'savings', opening: 0, start: '2020-01-01'});
      life.transactions.push({id: 10, date: '2026-01-03', description: 'Example shop', amount: 425, kind: 'expense', account: 1, category: 'Groceries', notes: ''},
        {id: 11, date: '2026-01-04', description: 'From current', amount: 2500, kind: 'income', account: 2, category: 'Other income', notes: ''});
      go('finance');
      financeTab = 'transactions';
      render();
    });
    await page.getByRole('button', { name: 'Import CSV' }).click();
    await page.locator('#fcAccount').selectOption('1');
    await page.locator('#fcFile').setInputFiles({name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from(
      'When;Payee;Out;In\n03/01/2026;EXAMPLE SHOP;4.25;\n04/01/2026;Savings deposit;25.00;\n05/01/2026;Bakery;3.00;\n05/01/2026;Bakery;3.00;\n31/02/2026;Invalid;9.00;\n')});
    await page.getByRole('button', { name: 'Read columns' }).click();
    for (const [id, value] of [['fcDate', '0'], ['fcDescription', '1'], ['fcDebit', '2'], ['fcCredit', '3']]) {
      await page.locator('#' + id).selectOption(value);
    }
    await page.getByRole('button', { name: 'Review transactions', exact: true }).click();
    await expect(page.getByText(/1 invalid rows excluded/)).toBeVisible();
    await expect(page.locator('#frChoice0')).toHaveValue('skip');
    await expect(page.locator('#frChoice3')).toHaveValue('skip');
    await page.locator('#frChoice0').selectOption('0');
    await page.locator('#frChoice1').selectOption('0');
    await expect.poll(() => page.evaluate(() => life.transactions.length)).toBe(2);
    await page.getByRole('button', { name: 'Save reviewed transactions' }).click();
    await expect.poll(() => page.evaluate(() => life.transactions.length)).toBe(3);
    expect(await page.evaluate(() => life.transactions.find(t => t.id === 11))).toMatchObject({kind:'transfer', account:1, to:2, amount:2500});
    await expect.poll(() => page.evaluate(() => dbStatus)).toBe('Synced');

    await page.evaluate(() => finReceiptReview({merchant:'Example shop',date:'2026-01-03',currency:'GBP',totalPence:425,category:'Groceries',items:[{name:'Bread',amountPence:425}]}));
    await page.locator('#rcAccount').selectOption('1');
    await page.getByRole('button', { name: 'Review transaction', exact: true }).click();
    await page.locator('#frChoice0').selectOption('0');
    await page.getByRole('button', { name: 'Save reviewed transactions' }).click();
    await expect.poll(() => page.evaluate(() => life.transactions.find(t => t.id === 10).notes)).toContain('Bread');
    expect(await page.evaluate(() => life.transactions.length)).toBe(3);
  } finally {
    await fixture.close();
  }
});

test('service worker replaces its old cache and can launch offline after update', async ({ page, context }) => {
  let release = 'old';
  const fixture = await openFixture({
    transformAsset(file, bytes) {
      if (file !== 'sw.js') return bytes;
      return bytes.toString().replace(/const cache='[^']+'/, "const cache='peshplan-browser-" + release + "'");
    }
  });
  try {
    await signIn(page, fixture.url);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain('peshplan-browser-old');
    release = 'new';
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update().then(() => {}));
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['peshplan-browser-new']);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
  } finally {
    await context.setOffline(false);
    await fixture.close();
  }
});

test('recent foods, actual planned portions and missing calories share the existing nutrition flow', async ({ page }) => {
  const fixture = await openFixture();
  try {
    await signIn(page, fixture.url);
    await page.evaluate(() => {
      selected = dbDate();
      const food = (id, name, n) => ({ id, name, serving: '1 bowl', ingredients: '', n });
      const oats = food('oats', 'Oats', { kcal: 200, protein: 10 });
      const stew = food('stew', 'Stew', { kcal: 300, protein: 20 });
      const unknown = food('unknown', 'Unlabelled snack', {});
      mealLibrary.push(oats, stew, unknown, food('unused', 'Unused food', {}));
      dailyFor(selected).items.push(makeMeal(oats, 1, '08:00', 'Breakfast', 101), makeMeal(unknown, 1, '10:00', 'Snack', 102));
      life.mealPlans.push({ id: 201, mealId: 'stew', name: 'Stew', portion: 1, date: selected, slot: 'Lunch' });
      render();
      openMeal();
    });
    await expect(page.locator('#mealSelect optgroup[label="Recently logged"] option')).toHaveText(['Unlabelled snack', 'Oats']);
    await expect(page.locator('#mealSelect optgroup[label="Saved foods and recipes"] option')).toHaveText(['Stew', 'Unused food']);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.evaluate(() => mealPlanLog(201));
    await expect(page.getByLabel('Servings actually eaten')).toHaveValue('1');
    await page.getByLabel('Servings actually eaten').fill('1.5');
    await expect(page.locator('#actualMealNutrition')).toHaveText('450 kcal · 30 g protein');
    await page.getByRole('button', { name: 'Log meal', exact: true }).click();
    expect(await page.evaluate(() => ({planned:life.mealPlans[0].portion, actual:sharedMealLog(life.mealPlans[0]).r.portion, totals:mealTotals(mealRecords()).sums.kcal}))).toEqual({planned:1, actual:1.5, totals:650});
    await page.getByText('1 log is missing calories', { exact: true }).click();
    await page.getByRole('button', {name:'Unlabelled snack', exact:true}).click();
    await page.getByLabel('Calories per serving (kcal)').fill('0');
    await page.getByRole('button', {name:'Save changes', exact:true}).click();
    await expect(page.getByText(/log is missing calories/)).toHaveCount(0);
    expect(await page.evaluate(() => ({known:mealTotals(mealRecords()).counts.kcal, template:mealById('unknown').n}))).toEqual({known:3, template:{}});
  } finally {
    await fixture.close();
  }
});

test('finance forecast and weekly shopping shortcuts work together', async ({ page }) => {
  const fixture = await openFixture();
  const action = name => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
  try {
    await signIn(page, fixture.url);
    await page.evaluate(() => { financeTab = 'overview'; go('finance'); });
    await action('Cash forecast').click();
    await page.locator('#includeBudgets').click();
    await expect(page.locator('#includeBudgets')).toBeChecked();
    await expect(page.getByText('Extra budget allowance')).toBeVisible();
    const week = await page.evaluate(() => { nutritionTab = 'planner'; go('nutrition'); return lifeWeek()[0]; });
    await action('Shopping list').click();
    await action('Add item').click();
    await page.locator('#shName').fill('Fixture shopping item');
    const form = page.locator('form:has(#shName)');
    await form.getByText('Save', { exact: true }).click();
    const item = page.locator('.life-listrow').filter({ hasText: 'Fixture shopping item' });
    await item.getByText('Edit', { exact: true }).click();
    page.once('dialog', dialog => dialog.accept());
    await form.getByText('Remove', { exact: true }).click();
    await expect(item).toHaveCount(0);
    await action('Meal planner').click();
    await expect.poll(() => page.evaluate(() => [page, nutritionTab, lifeWeek()[0]])).toEqual(['nutrition', 'planner', week]);
    await action('Shopping list').click();
    await action('Record shopping expense').click();
    await expect(page.locator('#ftCategory')).toHaveValue('Groceries');
    expect(await page.evaluate(() => life.transactions.length)).toBe(0);
  } finally {
    await fixture.close();
  }
});

test('day shortcuts keep the chosen date and weekly review crosses month boundaries', async ({ page }) => {
  const fixture = await openFixture();
  try {
    await signIn(page, fixture.url);
    await page.evaluate(() => {
      selected = '2028-02-01';
      life.recurring.push({id:101, name:'Demo bill', kind:'expense', amount:500, category:'Other', frequency:'once', start:selected});
      life.transactions.push({id:102, description:'Monday', date:'2028-01-31', kind:'expense', amount:600},
        {id:103, description:'Previous week', date:'2028-01-30', kind:'expense', amount:1000},
        {id:104, description:'Move', date:selected, kind:'transfer', amount:700});
      go('today');
    });
    const summary = page.locator('.day-summary'), modal = page.locator('#modal');
    await expect(summary).toContainText('1 to record');
    await summary.getByText('Payments', { exact:true }).click();
    await modal.getByRole('button', { name:'Record', exact:true }).click();
    await expect(page.locator('#ftDate')).toHaveValue('2028-02-01');
    await modal.getByText('Save', { exact:true }).click();
    await expect(summary).toContainText('None due');
    await summary.getByText('Meal plan', { exact:true }).click();
    await expect.poll(() => page.evaluate(() => [page,nutritionTab])).toEqual(['nutrition','planner']);
    await page.getByRole('button', { name:'Quick add', exact:true }).click();
    await modal.getByText('Add expense', { exact:true }).click();
    await expect(page.locator('#ftDate')).toHaveValue('2028-02-01');
    await page.locator('#ftDescription').fill('Demo spend');
    await page.locator('#ftAmount').fill('2.50');
    await modal.getByText('Save', { exact:true }).click();
    await page.evaluate(() => go('today'));
    await summary.getByText('Weekly review').click();
    await expect(modal).toContainText('£13.50 out');
    await modal.getByText('Journal', { exact:true }).click();
    await expect.poll(() => page.evaluate(() => [page,selected])).toEqual(['journal','2028-02-01']);
    expect(await page.evaluate(() => life.transactions.length)).toBe(5);
  } finally {
    await fixture.close();
  }
});

test('notifications move one routine occurrence, preserve its template and reject overlaps', async ({page})=>{
  const fixture=await openFixture();
  try {
    await signIn(page,fixture.url);
    await page.evaluate(()=>{
      alertNow=()=>540;
      selected=dbDate();
      routines.push({name:'Daily test',id:912,start:selected,items:[{id:913,link:firstPlanLink(),time:'08:00',weekdays:[0,1,2,3,4,5,6]}]});
      day().goals.push({id:914,name:'Occupied',time:'09:15',plannedMins:45,done:false});
      render();
    });
    await expect(page.locator('#briefing')).toContainText('Good morning');
    await page.getByRole('button',{name:'Notifications',exact:true}).click();
    await page.locator('.alert-row').filter({hasText:'08:00'}).getByText('Reschedule').click();
    await expect(page.locator('#moveTime')).toHaveValue('10:00');
    await page.locator('#moveTime').fill('09:30');
    await page.getByText('Save new time').click();
    await expect(page.locator('#moveHint')).toContainText('overlaps');
    await page.locator('#moveTime').fill('10:30');
    await page.getByText('Save new time').click();
    await expect(page.locator('#briefing')).toBeVisible();
    expect(await page.evaluate(()=>[alertEntries(dbDate()).map(x=>x.time),alertEntries(add(dbDate(),1)).map(x=>x.time),routines.at(-1).items[0].time])).toEqual([['09:15','10:30'],['08:00'],'08:00']);
  } finally {await fixture.close()}
});

test('reminders respect opt-in, avoid duplicates, handle midnight and skip completed goals',async({page})=>{
  const fixture=await openFixture();
  try {
    await signIn(page,fixture.url);
    const result=await page.evaluate(async()=>{
      const date=dbDate(),sent=[];
      Object.defineProperty(window,'Notification',{configurable:true,value:{permission:'granted'}});
      navigator.serviceWorker.getRegistration=async()=>({active:true,showNotification:async(title,opts)=>sent.push(opts.body)});
      alertNow=()=>600;
      dailyFor(date).goals.push({id:123,name:'Private example',time:'10:05',done:false});
      dailyFor(add(date,1)).goals.push({id:124,name:'Tomorrow',time:'00:03',done:false});
      await alertTick();
      const before=sent.length;
      localStorage.setItem(alertPref,'true');
      await alertTick();await alertTick();
      alertNow=()=>605;
      await alertTick();
      dailyFor(date).goals.find(g=>g.id===123).manualDone=true;
      return [before,sent,alertEvents(date,605).length,alertEvents(date,1438).length,alertEvents(date,480)[0].body];
    });
    expect(result).toEqual([0,['A plan starts in five minutes.','A plan starts now.'],0,1,'Your morning briefing is ready.']);
  } finally {await fixture.close()}
});

async function openSection(page,label){
 const rail=page.locator('.section-rail');
 if(await rail.isVisible())return rail.getByRole('button',{name:label,exact:true}).click();
 const dock=page.locator('#mobileNavDock');
 const name=({'Health & Activities':'Health','Planning':'Plan'})[label]||label;
 if(['Today','Plan','Health','Finance'].includes(name))return dock.getByRole('button',{name,exact:true}).click();
 await dock.getByRole('button',{name:'More'}).click();
 await page.locator('main .tile').getByText(label,{exact:true}).click();
}
test('Home connects projects, stock, outfits, notifications and finance without auto spending',async({page,browser})=>{
 const fixture=await openFixture(),other=await browser.newContext();
 const click=name=>page.getByRole('button',{name,exact:true}).filter({visible:true}).first().click();
 const tab=async name=>{
   if(name==='Insights')return openSection(page,'Insights');
   if(name==='Home')await openSection(page,'Home');
   const group=name==='Outfits'?'Wardrobe sections':'Home sections';
   await page.locator('[aria-label="'+group+'"]').getByText(name==='Home'?'Renovations':name,{exact:true}).click();
 };
 const save=()=>page.locator('#modal').getByText('Save',{exact:true}).click();
 async function entry(k,name){await tab(k);await click('New entry');await page.fill('#hubName',name)}
 try{
  await signIn(page,fixture.url);
  await page.locator('.hub-short').getByText('Calendar').click();
  await click('New event');
  await page.fill('#hubName','Review day');
  await page.fill('#hubtime','10:00');
  await save();
  await expect(page.locator('.hub-event').first()).toBeVisible();
  await entry('Home','Shelves');
  await page.fill('#hubroom','Study');
  await page.fill('#hubcost','42');
  await save();
  await click('Record expense');
  await expect(page.locator('#ftAmount')).toHaveValue('42');
  await click('Close');
  await entry('Inventory','Kitchen rolls');
  await page.fill('#hubqty','0');
  await save();
  await click('Add to shopping list');
  await expect(page.locator('#shName')).toHaveValue('Kitchen rolls');
  await save();
  await entry('Wardrobe','Shirt');
  await page.fill('#hubcost','20');
  await save();
  await entry('Outfits','Casual');
  await page.check('[name=piece]');
  await save();
  await click('Worn today');
  await tab('Wardrobe');
  await expect(page.locator('.hub-card')).toContainText('£20.00 per wear');
  await click('Undo last change');
  await expect(page.locator('.hub-card')).toContainText('0 wears');
  await tab('Insights');
  await expect(page.locator('#hubPay')).toBeVisible();
  await page.evaluate(()=>dbSync());
  await expect.poll(()=>page.evaluate(()=>equal(dbSnapshot(),dbBase))).toBe(true);
  const second=await other.newPage();
  await signIn(second,fixture.url);
  expect(await second.evaluate(()=>[organiser.length,life.shoppingChecks.length,life.transactions.length])).toEqual([5,1,0]);
  await second.getByRole('button',{name:'Notifications',exact:true}).click();
  await expect(second.locator('main')).toContainText('Kitchen rolls');
 } finally{await other.close();await fixture.close()}
});

test('Settings options change the dashboard, export calendar events and pause reminders locally',async({page})=>{
 const fixture=await openFixture();
 try{
  await signIn(page,fixture.url);
  await page.evaluate(()=>{
   organiser.push({id:1001,name:'Test calendar',kind:'Calendar',repeat:'Weekly',date:dbDate(),time:'11:00'});
   hubGo('Options');
  });
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Calendar file'}).click();
  expect((await download).suggestedFilename()).toBe('PeshPlan-events.ics');
  await page.selectOption('#hubMode','Holiday');
  await page.uncheck('#showHub3');
  await page.getByRole('button',{name:'Save preferences'}).click();
  await page.evaluate(()=>go('today'));
  await expect(page.locator('.day-links')).not.toContainText('Journal');
  await expect(page.locator('.hub-short')).toContainText('Holiday');
  expect(await page.evaluate(()=>[organiser.length,hubMode(),alertEvents(dbDate(),655).length])).toEqual([1,'Holiday',1]);
  await page.getByRole('button',{name:'Quick add',exact:true}).click();
  await page.getByText('Voice note',{exact:true}).click();
  await expect(page.locator('#journal-note')).toBeVisible();
 }finally{await fixture.close()}
});

test('busy Planning dates keep each entry separate and views fit the viewport',async({page})=>{
 const fixture=await openFixture();
 try{
  await signIn(page,fixture.url);
  await page.evaluate(()=>{
   selected='2028-02-29';
   for(const [i,time] of ['19:00','08:30','','14:00','08:30','15:00'].entries()){
    organiser.push({id:100+i,kind:'Calendar',type:'Appointment',date:selected,repeat:'Once',name:i===0?'VeryLongTitle'.repeat(9):'Booking '+i,time});
   }
   organiser.push({id:107,kind:'Home',name:'Home appointment',date:selected,repeat:'Once'});
   hubGo('Calendar');
  });
  const agenda=page.locator('.hub-agenda'), entries=agenda.locator('.hub-event');
  const fits=async()=>expect(await page.evaluate(()=>[...document.querySelectorAll('.hub-content,.hub-tabs,.hub-agenda,.hub-line,.hub-grid,.hub-card')].every(x=>x.scrollWidth<=x.clientWidth+2&&x.getBoundingClientRect().right<=innerWidth+2))).toBe(true);
  await expect(entries).toHaveCount(7);
  await expect(agenda.locator('.hub-period h3')).toHaveText(['Any time','Morning','Afternoon','Evening']);
  await expect(agenda.locator('.hub-time')).toHaveText(['Anytime','Anytime','08:30','08:30','14:00','15:00','19:00']);
  await fits();
  await page.getByLabel('Filter calendar').selectOption('Events');
  await expect(entries).toHaveCount(6);
  const view=key=>page.locator('.hub-segments').getByText(key,{exact:true}).click();
  await view('Week');
  await expect(page.locator('.hub-date')).toHaveCount(7);
  await page.locator('.hub-date').first().click();
  await expect(entries).toHaveCount(0);
  await page.locator('.hub-date').nth(1).click();
  await expect(entries).toHaveCount(6);
  await view('Day');
  await fits();
  await expect(page.locator('.hub-content')).toContainText('Booking 1');
  await expect(page.locator('.hub-content').getByText('Booking 1',{exact:true})).toHaveCount(1);
  await view('Year');
  await expect(page.locator('.hub-year button')).toHaveCount(12);
  await fits();
  await openSection(page,'Home');
  await fits();
 }finally{await fixture.close()}
});

test('section navigation keeps calendar, home, finance, settings and insights connected',async({page})=>{
 const fixture=await openFixture();
 const main=page.locator('main');
 const click=name=>main.getByRole('button',{name,exact:true}).first().click();
 const modal=page.locator('#modal');
 const save=()=>modal.getByRole('button',{name:'Save',exact:true}).click();
 try{
  await signIn(page,fixture.url);
  if(await page.locator('.section-rail').isVisible()){
   await page.getByRole('button',{name:'Collapse sidebar'}).click();
   await expect(page.getByRole('button',{name:'Expand sidebar'})).toBeVisible();
   await page.getByRole('button',{name:'Expand sidebar'}).click();
  }else await expect(page.locator('#mobileNavDock button')).toHaveText(['Today','Plan','Health','Finance','More']);
  await openSection(page,'Planning');
  await click('Journal');
  await click('Calendar');
  await expect(main.locator('.hub-agenda')).toBeVisible();
  await openSection(page,'Health & Activities');
  await click('Nutrition');
  await expect.poll(()=>page.evaluate(()=>page)).toBe('nutrition');
  await openSection(page,'Home');
  await click('New project');
  await page.fill('#hubName','Install test shelves');
  await page.fill('#hubroom','Study');
  await page.fill('#hubdate','2028-03-01');
  await page.fill('#hubestimate','125');
  await save();
  await main.locator('.house-rooms button').first().click();
  await click('Project links');
  await modal.getByText('Add supply').click();
  await page.fill('#hubName','Brackets');
  await save();
  await click('Project links');
  await expect(modal).toContainText('Brackets');
  await modal.getByText('Record expense').click();
  await page.fill('#ftAmount','25');
  await save();
  await click('Project links');
  await expect(modal).toContainText('£25.00 linked expenses');
  await modal.getByText('1 Mar 2028').click();
  await expect(main.locator('.hub-agenda')).toContainText('Install test shelves');
  await openSection(page,'Finance');
  await click('Wishlist');
  await click('New entry');
  await page.fill('#hubName','Replacement lamp');
  await save();
  await openSection(page,'Search');
  await page.fill('#hubQuery','lamp');
  await expect(main.locator('#hubResults')).toContainText('Replacement lamp');
  await openSection(page,'Insights');
  await click('Reports');
  await expect.poll(()=>page.evaluate(()=>page)).toBe('reports');
  await openSection(page,'Settings');
  await click('Preferences & tools');
  await expect(page.locator('#hubMode')).toBeVisible();
 }finally{await fixture.close()}
});

test('undo preserves a project with an attached expense and old recurring jobs stay accessible',async({page})=>{
 const fixture=await openFixture();
 try{
  await signIn(page,fixture.url);
  await page.evaluate(()=>{
   organiser.push({id:42,name:'Recurring service',kind:'Home',repeat:'Yearly',date:dbDate()});
   hubGo('Maintenance');
  });
  await expect(page.locator('.hub-card')).toContainText('Recurring service');
  await page.evaluate(()=>{
   hubPut({id:43,kind:'Home',name:'New project',type:'Renovation'});
   life.transactions.push({id:44,projectId:43,kind:'expense',amount:500,date:dbDate(),description:'Materials'});
   hubBack();
  });
  expect(await page.evaluate(()=>[hubFind(43)?.name,life.transactions[0].projectId])).toEqual(['New project',43]);
 }finally{await fixture.close()}
});
