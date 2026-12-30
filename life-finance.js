
/* Life workspace: additive personal finance and meal planning. */
const lifeKeys=['accounts','transactions','recurring','budgets','moneyGoals','ingredients','recipes','mealPlans','pantry','shoppingChecks'];
function lifeEmpty(){return Object.fromEntries(lifeKeys.map(k=>[k,[]]))}
function lifeNormalize(v){const o=lifeEmpty();for(const k of lifeKeys)if(Array.isArray(v?.[k]))o[k]=v[k];return o}
let life=lifeEmpty(),financeTab='overview',recipeDraft=[],recipeEdit=null;
const money=v=>v==null?'—':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(v/100);
const pence=v=>Math.round(Number(v)*100);
const lifeId=()=>newId();
const lifeDate=k=>/^\d{4}-\d{2}-\d{2}$/.test(k||'');
const lifeMonth=k=>k.slice(0,7);
const lifeMonthStart=k=>lifeMonth(k)+'-01';
function lifeMonthAdd(k,n){let d=dayDate(lifeMonthStart(k));d.setMonth(d.getMonth()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}
function lifeMonthEnd(k){return add(lifeMonthAdd(k,1),-1)}
function lifeWeek(k=selected){let a=add(k,-((dayDate(k).getDay()+6)%7));return Array.from({length:7},(_,i)=>add(a,i))}
const lifeFind=(key,id)=>life[key].find(x=>x.id===id);
const lifeSum=(a,fn)=>a.reduce((n,x)=>n+(Number(fn(x))||0),0);
function lifeUpsert(key,obj){let old=lifeFind(key,obj.id);if(old)Object.assign(old,obj);else life[key].push(obj)}
function lifeRemove(key,id){if(!confirm('Remove this record? Existing logged meals and transactions will not be removed.'))return;if(key==='accounts'&&(life.transactions.some(t=>t.account===id||t.to===id)||life.recurring.some(t=>t.account===id))){toast('This account is linked to transactions or bills. Keep it for historical reporting.');return}if(key==='ingredients'&&(life.recipes.some(r=>r.lines.some(l=>l.ingredient===id))||life.pantry.some(p=>p.ingredient===id))){toast('This ingredient is in a recipe or pantry. Edit it instead.');return}life[key]=life[key].filter(x=>x.id!==id);closeModal();render()}
function lifeSave(key,obj){lifeUpsert(key,obj);closeModal();render();toast('Saved')}
const lifeOptions=(options,value)=>options.map(([v,n])=>'<option value="'+esc(v)+'" '+(String(v)===String(value)?'selected':'')+'>'+esc(n)+'</option>').join('');
function lfInput(id,label,value='',type='text',attrs=''){return '<label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'>'}
function lfSelect(id,label,opts,value='',attrs=''){return '<label for="'+id+'">'+esc(label)+'</label><select id="'+id+'" '+attrs+'>'+lifeOptions(opts,value)+'</select>'}
function lfText(id,label,value=''){return '<label for="'+id+'">'+esc(label)+'</label><textarea id="'+id+'" rows="3">'+esc(value)+'</textarea>'}
function lfForm(title,body,submit,remove=''){modalFrame(title,'<form onsubmit="event.preventDefault();'+submit+'">'+body+'<button class="primary">Save</button>'+(remove?'<button type="button" class="textbtn" onclick="'+remove+'">Remove</button>':'')+'</form>')}
const lfVal=id=>$(id).value.trim();
const lfNum=id=>$(id).value===''?null:Number($(id).value);
const finCats=['Salary','Other income','Housing','Council tax','Utilities','Internet & phone','Insurance','Groceries','Eating out','Subscriptions','Transport','Health & fitness','Pets','Home & garden','Clothing','Leisure','Holidays','Debt repayments','Other'];
const finCategoryOptions=()=>[...new Set([...finCats,...life.transactions.map(t=>t.category),...life.recurring.map(t=>t.category),...life.budgets.map(t=>t.category)].filter(Boolean))].map(x=>[x,x]);
const finAccountOptions=()=>[['','Unassigned'],...life.accounts.map(a=>[a.id,a.name])];
const finAccountName=id=>lifeFind('accounts',id)?.name||'Unassigned';
function finAccountBalance(a,end){if(a.start>end)return 0;return a.opening+lifeSum(life.transactions.filter(t=>t.date>=a.start&&t.date<=end),t=>(t.account===a.id?(t.kind==='income'?t.amount:-t.amount):0)+(t.kind==='transfer'&&t.to===a.id?t.amount:0))}
function finActual(start,end){const ts=life.transactions.filter(t=>t.date>=start&&t.date<=end);return {income:lifeSum(ts.filter(t=>t.kind==='income'),t=>t.amount),expense:lifeSum(ts.filter(t=>t.kind==='expense'),t=>t.amount),rows:ts}}
function finDue(b,start,end){
 if(!b.start||!lifeDate(b.start)||b.start>end||b.end&&b.end<start)return [];
 const dates=[];let k=b.start,n=0,step={monthly:1,quarterly:3,yearly:12}[b.frequency]||0,limit=b.end&&b.end<end?b.end:end;
 if(b.frequency==='once')return k>=start&&k<=limit?[k]:[];
 if(step){let a=dayDate(b.start),s=dayDate(start),diff=(s.getFullYear()-a.getFullYear())*12+s.getMonth()-a.getMonth();n=Math.max(0,Math.floor(diff/step));}
 else n=Math.max(0,Math.floor((dayDate(start)-dayDate(b.start))/86400000/(b.frequency==='fortnightly'?14:7))-1);
 for(let i=0;i<10000;i++,n++){
  if(step){let m=lifeMonthAdd(b.start,n*step);k=lifeMonth(m)+'-'+String(Math.min(Number(b.start.slice(-2)),Number(lifeMonthEnd(m).slice(-2)))).padStart(2,'0')}
  else k=add(b.start,n*(b.frequency==='fortnightly'?14:7));
  if(k>limit)break;if(k>=start)dates.push(k);
 }
 return dates;
}
function finOccurrences(start,end){return life.recurring.flatMap(b=>finDue(b,start,end).map(date=>({b,date,paid:life.transactions.some(t=>t.recurringId===b.id&&t.dueDate===date)}))).sort((a,b)=>a.date.localeCompare(b.date))}
/* Savings are an allocation of cash, not a second expense. Forecast assumptions never write transactions. */
function finForecastOpening(now=dbDate()){
 const cash=lifeSum(life.accounts.filter(a=>a.type!=='debt'),a=>finAccountBalance(a,now));
 const saved=lifeSum(life.accounts.filter(a=>a.type==='savings'),a=>finAccountBalance(a,now));
 return {cash,saved,available:cash-saved};
}
let finIncludeBudgets=false;
function finBudgetRemainder(start,end,scheduled){
 const expenses=life.transactions.filter(t=>t.kind==='expense'&&t.date>=lifeMonthStart(start)&&t.date<=end);
 for(const {b} of scheduled)if(b.kind==='expense')expenses.push(b);
 return lifeSum(life.budgets,b=>Math.max(0,b.amount-lifeSum(expenses.filter(t=>t.category===b.category),t=>t.amount)));
}
function finGoalPlan(g){
 if(g.kind!=='saving')return '';
 const remaining=Math.max(0,g.target-(g.progress||0));
 if(!remaining)return 'Target reached';
 return g.monthlyContribution>0?'Planned '+money(Math.min(remaining,g.monthlyContribution))+' per month':'';
}
function finForecast(now=dbDate(),includeBudgets=false,spendUntil=null){
 const opening=finForecastOpening(now),rows=[],types=new Map(life.accounts.map(a=>[String(a.id),a.type]));
 const type=id=>types.get(String(id)),isSaving=id=>type(id)==='savings',isLiquid=id=>!!type(id)&&type(id)!=='debt';
 const savedTransfer=t=>t.kind!=='transfer'?0:(isSaving(t.to)&&isLiquid(t.account)&&!isSaving(t.account)?t.amount:0)-(isSaving(t.account)&&isLiquid(t.to)&&!isSaving(t.to)?t.amount:0);
 const savingsGoals=life.moneyGoals.filter(g=>g.kind==='saving'&&Number(g.monthlyContribution)>0).map(g=>({monthly:Math.max(0,Math.round(Number(g.monthlyContribution))),remaining:Math.max(0,Math.round((Number(g.target)||0)-(Number(g.progress)||0)))}));
 let cash=opening.cash,saved=opening.saved,reserved=0;
 for(let i=0;i<12;i++){
  const start=i===0?now:lifeMonthAdd(now,i);
  if(spendUntil&&start>spendUntil)break;
  const end=spendUntil&&spendUntil<lifeMonthEnd(start)?spendUntil:lifeMonthEnd(start);
  const rs=finOccurrences(start,end).filter(x=>!x.paid),future=life.transactions.filter(t=>t.date>now&&t.date>=start&&t.date<=end);
  const flows=[...rs.map(x=>x.b),...future].filter(t=>!spendUntil||t.kind!=='income');
  const income=lifeSum(flows.filter(t=>t.kind==='income'),t=>t.amount),expense=lifeSum(flows.filter(t=>t.kind==='expense'),t=>t.amount);
  const transferCash=lifeSum(future.filter(t=>t.kind==='transfer'),t=>(isLiquid(t.to)?t.amount:0)-(isLiquid(t.account)?t.amount:0));
  const budget=includeBudgets?finBudgetRemainder(start,end,rs):0;
  cash+=income-expense-budget+transferCash;
  saved+=lifeSum(flows,t=>t.kind==='transfer'?(isSaving(t.to)?t.amount:0)-(isSaving(t.account)?t.amount:0):isSaving(t.account)?(t.kind==='income'?t.amount:t.kind==='expense'?-t.amount:0):0);
  // Explicit current-to-savings transfers count towards the monthly allowance. Current-month actual transfers are already in opening cash.
  const actualSaved=i===0?Math.max(0,lifeSum(life.transactions.filter(t=>t.date>=lifeMonthStart(now)&&t.date<=now),savedTransfer)):0;
  let credit=actualSaved, futureCredit=Math.max(0,lifeSum(future,savedTransfer)),savings=0;
  for(const g of savingsGoals){
   if(!g.remaining)continue;
   const actual=Math.min(g.monthly,g.remaining,credit);credit-=actual;
   const planned=Math.min(g.remaining,g.monthly-actual);
   const explicit=Math.min(planned,futureCredit);futureCredit-=explicit;
   savings+=planned-explicit;g.remaining-=planned;
  }
  reserved+=savings;
  rows.push({month:lifeMonth(start),income,expense,budget,savings,cash,available:cash-saved-reserved});
 }
 return rows;
}
function finAccount(id=null){let a=lifeFind('accounts',id)||{};lfForm(id?'Edit account':'Add account',lfInput('faName','Account name',a.name,'text','required maxlength="100"')+lfSelect('faType','Type',[['current','Current account'],['savings','Savings'],['cash','Cash'],['debt','Credit card / debt']],a.type||'current')+lfInput('faOpening','Opening balance (£; negative for debt)',a.opening==null?'':a.opening/100,'number','required step=".01"')+lfInput('faDate','Opening balance date',a.start||dbDate(),'date','required')+lfText('faNotes','Balance source / notes',a.notes)+'<p class="small">Opening balance is the balance before any transactions recorded on that date.</p>','finSaveAccount('+(id??'null')+')',id?'lifeRemove(\'accounts\','+id+')':'')}
function finSaveAccount(id){if(!lfVal('faName')||!lifeDate(lfVal('faDate'))||lfNum('faOpening')===null)return;lifeSave('accounts',{id:id??lifeId(),name:lfVal('faName'),type:lfVal('faType'),opening:pence(lfNum('faOpening')),start:lfVal('faDate'),notes:lfVal('faNotes')})}
function finTransaction(id=null,billId=null,due=null){let t=lifeFind('transactions',id)||{},b=lifeFind('recurring',billId);if(b){let existing=life.transactions.find(x=>x.recurringId===billId&&x.dueDate===due);if(existing)return finTransaction(existing.id);t={...b,date:due,description:b.name,recurringId:b.id,dueDate:due}}lfForm(id?'Edit transaction':b?'Record scheduled payment':'New transaction',lfInput('ftDescription','Description',t.description,'text','required maxlength="150"')+lfSelect('ftKind','Type',[['expense','Expense'],['income','Income'],['transfer','Transfer between accounts']],t.kind||'expense','onchange="finTransferFields()"')+lfInput('ftDate','Date',t.date||dbDate(),'date','required')+lfInput('ftAmount','Amount (£)',t.amount==null?'':t.amount/100,'number','min=".01" step=".01" required')+lfSelect('ftAccount','Account / from',finAccountOptions(),t.account||'')+'<div id="ftTransfer">'+lfSelect('ftTo','To account',finAccountOptions(),t.to||'')+'</div>'+lfSelect('ftCategory','Category',finCategoryOptions(),t.category||'Other')+houseLinkField('ftProject',t.projectId)+lfText('ftNotes','Notes (optional)',t.notes),'finSaveTransaction('+(id??'null')+','+(billId??'null')+','+(due?"'"+due+"'":'null')+')',id?'lifeRemove(\'transactions\','+id+')':'');finTransferFields()}
function finTransferFields(){$('ftTransfer').hidden=lfVal('ftKind')!=='transfer'}
function finSaveTransaction(id,billId,due){const old=lifeFind('transactions',id)||{},kind=lfVal('ftKind'),account=Number(lfVal('ftAccount'))||null,to=kind==='transfer'?Number(lfVal('ftTo'))||null:null,amount=pence(lfNum('ftAmount'));if(!lfVal('ftDescription')||!lifeDate(lfVal('ftDate'))||!Number.isFinite(amount)||amount<=0)return;if(kind==='transfer'&&(!account||!to||account===to)){toast('Choose two different accounts.');return}if(billId&&life.transactions.some(t=>t.id!==id&&t.recurringId===billId&&t.dueDate===due)){toast('That payment is already recorded.');return}lifeSave('transactions',{...old,id:id??lifeId(),description:lfVal('ftDescription'),kind,account,to,amount,projectId:kind==='expense'?Number($('ftProject')?.value)||null:null,date:lfVal('ftDate'),category:lfVal('ftCategory'),notes:lfVal('ftNotes'),recurringId:billId??old.recurringId??null,dueDate:due??old.dueDate??null})}
function finRecurring(id=null){let b=lifeFind('recurring',id)||{};lfForm(id?'Edit recurring payment':'Add bill, subscription or income',lfInput('frName','Name / provider',b.name,'text','required maxlength="120"')+lfSelect('frKind','Type',[['expense','Expense'],['income','Income']],b.kind||'expense')+lfInput('frAmount','Expected amount (£)',b.amount==null?'':b.amount/100,'number','required min=".01" step=".01"')+lfSelect('frFrequency','Frequency',[['weekly','Weekly'],['fortnightly','Fortnightly'],['monthly','Monthly'],['quarterly','Quarterly'],['yearly','Yearly'],['once','One-off planned payment']],b.frequency||'monthly')+lfInput('frStart','First scheduled date',b.start||dbDate(),'date','required')+lfInput('frEnd','End date (optional)',b.end,'date')+lfInput('frRenew','Renewal date (optional)',b.renewal,'date')+lfInput('frNotice','Cancellation notice (days)',b.notice??'','number','min="0" step="1"')+lfSelect('frAccount','Account',finAccountOptions(),b.account||'')+lfSelect('frCategory','Category',finCategoryOptions(),b.category||'Subscriptions')+lfText('frNotes','Notes',b.notes),'finSaveRecurring('+(id??'null')+')',id?'lifeRemove(\'recurring\','+id+')':'')}
function finSaveRecurring(id){let start=lfVal('frStart'),end=lfVal('frEnd'),amount=pence(lfNum('frAmount'));if(!lfVal('frName')||!lifeDate(start)||end&&end<start||!Number.isFinite(amount)||amount<=0){toast('Check dates and amount.');return}lifeSave('recurring',{id:id??lifeId(),name:lfVal('frName'),kind:lfVal('frKind'),amount,frequency:lfVal('frFrequency'),start,end,renewal:lfVal('frRenew'),notice:lfNum('frNotice'),account:Number(lfVal('frAccount'))||null,category:lfVal('frCategory'),notes:lfVal('frNotes')})}
function finBudget(id=null){let b=lifeFind('budgets',id)||{};lfForm(id?'Edit budget':'Add budget',lfSelect('fbCategory','Category',finCategoryOptions(),b.category||'Groceries')+lfInput('fbAmount','Monthly limit (£)',b.amount==null?'':b.amount/100,'number','required min=".01" step=".01"'),'finSaveBudget('+(id??'null')+')',id?'lifeRemove(\'budgets\','+id+')':'')}
function finSaveBudget(id){let category=lfVal('fbCategory'),amount=pence(lfNum('fbAmount'));if(!Number.isFinite(amount)||amount<=0)return;if(life.budgets.some(b=>b.category===category&&b.id!==id)){toast('A budget already exists for this category.');return}lifeSave('budgets',{id:id??lifeId(),category,amount})}
function finGoal(id=null){let g=lifeFind('moneyGoals',id)||{};lfForm(id?'Edit financial goal':'Add savings or debt goal',lfInput('fgName','Goal',g.name,'text','required')+lfSelect('fgKind','Type',[['saving','Savings goal'],['debt','Debt repayment']],g.kind||'saving')+lfInput('fgTarget','Target amount / original debt (£)',g.target==null?'':g.target/100,'number','min=".01" step=".01" required')+lfInput('fgProgress','Amount saved / repaid (£)',g.progress==null?'0':g.progress/100,'number','min="0" step=".01" required')+lfInput('fgDate','Target date (optional)',g.date,'date')+lfInput('fgRate','Debt interest rate % (optional)',g.rate??'','number','min="0" step="any"')+lfInput('fgMinimum','Minimum monthly payment (£, optional)',g.minimum==null?'':g.minimum/100,'number','min="0" step=".01"')+lfInput('fgContribution','Intended monthly savings contribution (£, optional)',g.monthlyContribution==null?'':g.monthlyContribution/100,'number','min="0" step=".01"')+lfText('fgNotes','Notes',g.notes),'finSaveGoal('+(id??'null')+')',id?'lifeRemove(\'moneyGoals\','+id+')':'')}
function finSaveGoal(id){let target=pence(lfNum('fgTarget')),progress=pence(lfNum('fgProgress'));if(!lfVal('fgName')||!Number.isFinite(target)||target<=0||!Number.isFinite(progress)||progress<0)return;lifeSave('moneyGoals',{id:id??lifeId(),name:lfVal('fgName'),kind:lfVal('fgKind'),target,progress,date:lfVal('fgDate'),rate:lfNum('fgRate'),minimum:lfNum('fgMinimum')==null?null:pence(lfNum('fgMinimum')),monthlyContribution:lfNum('fgContribution')==null?null:pence(lfNum('fgContribution')),notes:lfVal('fgNotes')})}
function lifePanel(title,sub,body,action=''){return '<section class="panel"><div class="panelhead"><div><h2>'+esc(title)+'</h2><p class="small">'+esc(sub)+'</p></div>'+action+'</div>'+body+'</section>'}
function lifeStat(label,value,sub=''){return '<section class="panel stat"><div class="eyebrow">'+esc(label)+'</div><div class="big life-number">'+esc(value)+'</div><p class="small">'+esc(sub)+'</p></section>'}
function lifeBar(v,max){return '<div class="bar"><i style="width:'+Math.max(0,Math.min(100,max?100*v/max:0))+'%"></i></div>'}
function finDueRows(start,end){return finOccurrences(start,end).filter(x=>!x.paid).map(({b,date})=>'<div class="life-listrow"><div><b>'+esc(b.name)+'</b><p class="small">'+esc(date)+' · '+esc(b.category)+' · '+esc(b.kind)+'</p></div><b>'+money(b.amount)+'</b>'+button('Record','finTransaction(null,'+b.id+',\''+date+'\')','','secondary')+'</div>').join('')||'<p class="empty">No unpaid scheduled payments in this period.</p>'}
function financePage(){
 const start=lifeMonthStart(selected),end=lifeMonthEnd(selected),actual=finActual(start,end),cash=lifeSum(life.accounts.filter(a=>a.type!=='debt'),a=>finAccountBalance(a,dbDate())),owed=lifeSum(life.accounts.filter(a=>a.type==='debt'),a=>Math.max(0,-finAccountBalance(a,dbDate())));
 let content='';
 if(financeTab==='overview'){
  content=finDashboard(start,end,actual,cash,owed);
 }else if(financeTab==='accounts'){
 content=lifePanel('Accounts','Enter opening balances before recording transactions.',life.accounts.map(a=>'<div class="life-listrow"><div><b>'+esc(a.name)+'</b><p class="small">'+esc(a.type)+' · Opening '+money(a.opening)+' on '+esc(a.start)+'</p>'+(a.notes?'<p class="small">'+esc(a.notes)+'</p>':'')+'</div><b>'+money(finAccountBalance(a,dbDate()))+'</b>'+button('Edit','finAccount('+a.id+')','','secondary')+'</div>').join('')||'<p class="empty">No accounts yet.</p>',button('Add account','finAccount()'));
 }else if(financeTab==='transactions'){
 content=lifePanel('Transactions','Recorded cash flow for '+start.slice(0,7),actual.rows.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(t=>'<div class="life-listrow"><div><b>'+esc(t.description)+'</b><p class="small">'+esc(t.date)+' · '+esc(t.category)+' · '+esc(finAccountName(t.account))+(t.kind==='transfer'?' → '+esc(finAccountName(t.to)):'')+'</p></div><b>'+ (t.kind==='expense'?'−':t.kind==='income'?'+':'')+money(t.amount)+'</b>'+button('Edit','finTransaction('+t.id+')','','secondary')+'</div>').join('')||'<p class="empty">No transactions for this month.</p>',button('New transaction','finTransaction()'));
 }else if(financeTab==='recurring'){
 const ended=b=>!!(b.end&&b.end<dbDate()||b.frequency==='once'&&b.start<dbDate());
 const billRows=list=>list.map(b=>'<div class="life-listrow"><div><b>'+esc(b.name)+'</b><p class="small">'+esc(b.frequency)+' · '+esc(b.category)+' · from '+esc(b.start)+(b.end?' · Ends '+esc(b.end):'')+(b.renewal?' · renews '+esc(b.renewal):'')+(b.notice!=null?' · '+b.notice+' days notice':'')+'</p></div><b>'+money(b.amount)+'</b>'+button('Edit','finRecurring('+b.id+')','','secondary')+'</div>').join('');
 const past=life.recurring.filter(ended);
 content=lifePanel('Bills, subscriptions & income','Current and upcoming schedules. Record a payment to count it in cash flow.',
 (billRows(life.recurring.filter(b=>!ended(b)))||'<p class="empty">No active schedules.</p>')+
 (past.length?'<details><summary>Past schedules ('+past.length+')</summary>'+billRows(past)+'</details>':''),button('Add recurring','finRecurring()'))+lifePanel('Payments this month','Record or review unpaid occurrences',finDueRows(start,end));
 }else if(financeTab==='budgets'){
 content=lifePanel('Monthly budgets','Actual expenditure, excluding transfers and meal consumption estimates.',life.budgets.map(b=>{let v=lifeSum(actual.rows.filter(t=>t.kind==='expense'&&t.category===b.category),t=>t.amount);return '<div class="routinecard"><div class="row"><b>'+esc(b.category)+'</b>'+button('Edit','finBudget('+b.id+')','','textbtn')+'</div><div class="row"><span>'+money(v)+' / '+money(b.amount)+'</span><b>'+money(Math.abs(b.amount-v))+(v>b.amount?' over budget':' remaining')+'</b></div>'+lifeBar(v,b.amount)+'</div>'}).join('')||'<p class="empty">No budgets set.</p>',button('Add budget','finBudget()'))+lifePanel('Food planning','Projected costs are estimates; cash spending is recorded separately.',finFoodSummary(start,end));
 }else if(financeTab==='wishlist'){
 content=hubUndoButton()+'<div class="hub-content">'+hubCollection('Wishlist')+'</div>';
 }else if(financeTab==='shopping'){
 content=shoppingPage();
 }else if(financeTab==='goals'){
 content=lifePanel('Outstanding debt','Tracked credit and debt accounts. Balances reflect opening figures and subsequent assigned transactions.',life.accounts.filter(a=>a.type==='debt').map(a=>'<div class="life-listrow"><div><b>'+esc(a.name)+'</b><p class="small">'+esc(a.notes||('Opening balance '+a.start))+'</p></div><b>'+money(Math.max(0,-finAccountBalance(a,dbDate())))+'</b>'+button('Edit balance','finAccount('+a.id+')','','secondary')+'</div>').join('')||'<p class="empty">Add a debt account to track the outstanding balance.</p>',button('Add account','finAccount()'))+lifePanel('Savings & debt goals','Manually update progress against your financial goals; goals do not add to outstanding account balances.',life.moneyGoals.map(g=>'<div class="routinecard"><div class="row"><b>'+esc(g.name)+'</b>'+button('Edit','finGoal('+g.id+')','','textbtn')+'</div><p class="small">'+esc(g.kind==='debt'?'Debt repaid':'Savings')+(g.date?' · Target '+esc(g.date):'')+(g.rate!=null?' · APR '+g.rate+'%':'')+(finGoalPlan(g)?' · '+finGoalPlan(g):'')+'</p><div class="row"><span>'+money(g.progress)+' / '+money(g.target)+'</span><b>'+money(Math.max(0,g.target-g.progress))+' remaining</b></div>'+lifeBar(g.progress,g.target)+'</div>').join('')||'<p class="empty">No financial goals yet.</p>',button('Add goal','finGoal()'));
 }else{
  financeTab='overview';content=finDashboard(start,end,actual,cash,owed);
 }
 return heading('Finance','Manage your money, plan ahead and understand where it goes.','<div class="row" style="flex-wrap:wrap;gap:8px">'+button('Cash forecast',"rptTab='finance';go('reports')",'','secondary')+button('Scan receipt','finReceiptOpen()','camera','secondary')+button('New transaction','finTransaction()')+'</div>')+(financeTab==='wishlist'?'':'<div class="row life-period">'+(financeTab==='shopping'?button('Previous week','setDate(add(selected,-7))','left','secondary')+'<b>'+esc(fmt(lifeWeek()[0],{day:'numeric',month:'short'})+' – '+fmt(lifeWeek()[6],{day:'numeric',month:'short',year:'numeric'}))+'</b>'+button('Next week','setDate(add(selected,7))','right','secondary')+button('This week','setDate(dbDate())','','textbtn'):button('Previous month','setDate(lifeMonthAdd(selected,-1))','left','secondary')+'<b>'+esc(fmt(start,{month:'long',year:'numeric'}))+'</b>'+button('Next month','setDate(lifeMonthAdd(selected,1))','right','secondary')+button('This month','setDate(dbDate())','','textbtn'))+'</div>')+'<nav class="finance-tabs activity-local-tabs" aria-label="Finance sections">'+[['overview','Overview'],['accounts','Accounts'],['transactions','Transactions'],['recurring','Bills & subscriptions'],['budgets','Budgets'],['shopping','Shopping list'],['wishlist','Wishlist'],['goals','Savings & debt']].map(([k,n])=>'<button type="button" class="activity-local-tab'+(financeTab===k?' is-current':'')+'" '+(financeTab===k?'aria-current="page" ':'')+'onclick="financeTab=\''+k+'\';render()">'+esc(n)+'</button>').join('')+'</nav>'+content;
}


/* Receipt capture: no photo is stored or uploaded until the user requests analysis. */
icons.camera='<path d="M4 6h4l2-3h4l2 3h4a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>';
let finReceiptEpoch=0,finReceiptBusy=false;
function finReceiptOpen(){
 const epoch=++finReceiptEpoch;finReceiptBusy=false;
 modalFrame('Scan receipt','<div id="receiptCapture" data-epoch="'+epoch+'"><p class="small">Photograph one receipt or choose an existing photo. The AI reads the merchant, date, total and items; you review everything before saving.</p><p class="small">Pressing Analyse sends the selected image to OpenAI through Supabase. It is not saved as a receipt attachment. AI usage shares your existing daily limit and may incur API charges. Cover unrelated personal or payment details before capture.</p><label for="receiptCamera">Take a photo</label><input id="receiptCamera" type="file" accept="image/*" capture="environment" onchange="finReceiptSelect(this)"><label for="receiptUpload">Or choose an existing image</label><input id="receiptUpload" type="file" accept="image/*" onchange="finReceiptSelect(this)"><p id="receiptStatus" class="small" role="status" aria-live="polite">No photo selected.</p><button id="receiptAnalyse" type="button" class="primary" disabled onclick="finReceiptAnalyse()">Analyse receipt</button><button type="button" class="secondary" onclick="finTransaction()">Enter manually</button></div>');
}
function finReceiptSelect(el){
 if(finReceiptBusy)return;
 const other=$(el.id==='receiptCamera'?'receiptUpload':'receiptCamera');if(other)other.value='';
 const file=el.files?.[0],status=$('receiptStatus'),go=$('receiptAnalyse');
 if(!status||!go)return;
 go.disabled=!file;
 status.textContent=file?'Photo selected. Press Analyse receipt when ready.':'No photo selected.';
}
async function finReceiptCompress(file){
 if(!file||file.size>20*1024*1024||!/^image\/(jpeg|png|webp|heic|heif|avif|bmp)$/i.test(file.type))throw Error('Choose a supported image under 20 MB (JPG, PNG or WebP recommended).');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Could not read that photo. Try a JPG or PNG image.'));img.src=url});
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h||w*h>80000000)throw Error('Photo dimensions are too large.');
  const canvas=document.createElement('canvas'),ratio=Math.min(1,2000/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing unavailable.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let data=canvas.toDataURL('image/jpeg',.88);
  if(data.length>1450000)data=canvas.toDataURL('image/jpeg',.72);
  if(data.length>1450000)data=canvas.toDataURL('image/jpeg',.55);
  if(data.length>1450000||!data.startsWith('data:image/jpeg;base64,'))throw Error('Photo is too large after compression. Try cropping the receipt.');
  canvas.width=1;canvas.height=1;return data;
 }finally{URL.revokeObjectURL(url)}
}
function finReceiptActive(epoch){return finReceiptEpoch===epoch&&!$('modalback').hidden&&$('receiptCapture')?.dataset.epoch===String(epoch)}
async function finReceiptAnalyse(){
 const root=$('receiptCapture'),file=$('receiptCamera')?.files?.[0]||$('receiptUpload')?.files?.[0];
 if(!root||!file||finReceiptBusy)return;
 const epoch=Number(root.dataset.epoch),status=$('receiptStatus'),go=$('receiptAnalyse');
 if(!navigator.onLine){status.textContent='Connect to the internet for AI analysis, or enter the receipt manually.';return}
 finReceiptBusy=true;go.disabled=true;$('receiptCamera').disabled=true;$('receiptUpload').disabled=true;status.textContent='Preparing photo…';
 try{
  const image=await finReceiptCompress(file);if(!finReceiptActive(epoch))return;
  await dbEnsure();if(!finReceiptActive(epoch))return;
  status.textContent='Reading receipt…';
  const res=await fetch(PROJECT+'/functions/v1/peshplan-receipt',{method:'POST',headers:dbHeaders(),body:JSON.stringify({image}),signal:AbortSignal.timeout(60000)});
  const j=await res.json();if(!finReceiptActive(epoch))return;
  if(!res.ok)throw Error(typeof j.error==='string'?j.error:'Receipt analysis failed.');
  if(!j||typeof j.merchant!=='string'||!Array.isArray(j.items))throw Error('Unexpected receipt response.');
  finReceiptReview(j);
 }catch(e){if(finReceiptActive(epoch)){status.textContent=String(e?.message||'Receipt analysis failed.').slice(0,250);go.disabled=false;$('receiptCamera').disabled=false;$('receiptUpload').disabled=false}}
 finally{if(finReceiptEpoch===epoch)finReceiptBusy=false}
}
function finReceiptDate(v){if(!lifeDate(v))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v}
function finReceiptReview(r){
 const cats=finCategoryOptions(),category=cats.some(x=>x[0]===r.category)?r.category:'Other',gbp=r.currency==='GBP',amount=gbp&&Number.isSafeInteger(r.totalPence)&&r.totalPence>0?r.totalPence/100:'';
 const itemText=r.items.slice(0,30).map(i=>String(i.name||'').slice(0,150)+(Number.isSafeInteger(i.amountPence)?' — '+(gbp?money(i.amountPence):(r.currency||'Currency unknown')+' '+(i.amountPence/100).toFixed(2)):'')).join('\n');
 const warning=[r.warning,!gbp?'Currency not confirmed as GBP. Enter the actual GBP amount charged, if appropriate.':null,!finReceiptDate(r.date)?'Purchase date was not clear. Enter it manually.':null,amount===''?'Total requires manual confirmation.':null].filter(Boolean).join(' ');
 modalFrame('Review receipt','<form onsubmit="event.preventDefault();finReceiptSave()"><p class="small">Check the details against your receipt. This saves one expense, not separate expenses for every item. No image will be stored.</p>'+(warning?'<p class="small" role="status"><b>Check:</b> '+esc(warning)+'</p>':'')+lfInput('rcMerchant','Merchant / description',String(r.merchant||'').slice(0,150),'text','required maxlength="150"')+lfInput('rcDate','Purchase date',finReceiptDate(r.date)?r.date:'','date','required max="'+esc(dbDate())+'"')+lfInput('rcAmount','Total paid (£)',amount,'number','required min=".01" max="1000000" step=".01"')+lfSelect('rcAccount','Paid from',finAccountOptions(),'')+lfSelect('rcCategory','Category',cats,category)+lfText('rcItems','Receipt items (editable; recorded in notes)',itemText.slice(0,6000))+ '<p class="small">Choose the payment account if known. Check for an existing transaction before saving; historical payments before an account’s opening date will not change its balance.</p><button id="rcSave" type="submit" class="primary">Review transaction</button><button type="button" class="secondary" onclick="finReceiptOpen()">Scan another photo instead</button></form>');
}
function finReceiptSave(){
 const description=lfVal('rcMerchant'),date=lfVal('rcDate'),amount=pence(lfNum('rcAmount')),account=Number(lfVal('rcAccount'))||null,category=lfVal('rcCategory'),items=lfVal('rcItems').slice(0,6000);
 if(!description||!finReceiptDate(date)||date>dbDate()||!Number.isSafeInteger(amount)||amount<=0||amount>100000000||account&&!lifeFind('accounts',account)||!finCategoryOptions().some(x=>x[0]===category)){toast('Check merchant, date, total and account.');return}
 const t={description,date,amount,account,category,kind:'expense',to:null,recurringId:null,dueDate:null,notes:'Receipt scan (reviewed)'+(items?'\n'+items:'')};
 finReviewOpen([t], 'receipt');
}

let finReviewDraft=null, finCsvFile=null;

function finStatementDate(value){
 const text=value.trim(),uk=/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
 const date=uk?uk[3]+'-'+uk[2].padStart(2,'0')+'-'+uk[1].padStart(2,'0'):text;
 return finReceiptDate(date)?date:null;
}

function finStatementAmount(value){
 let text=value.trim().replace(/^\((.+)\)$/,'-$1').replace('£','').trim();
 if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text))return null;
 const amount=pence(Number(text.replaceAll(',','')));
 return Number.isSafeInteger(amount)&&Math.abs(amount)<=100000000?amount:null;
}

function finStatementRows(rows,columns,account){
 const entries=[];let invalid=0;
 for(const row of rows){
  const read=key=>String(row[columns[key]]??'').trim();
  const date=finStatementDate(read('date')),description=read('description');
  let value=finStatementAmount(read('amount'));
  if(columns.amount===''){
   const debit=read('debit'),credit=read('credit'),out=debit?finStatementAmount(debit):0,into=credit?finStatementAmount(credit):0;
   value=out!==null&&into!==null&&into>=0&&!(out&&into)?into-Math.abs(out):null;
  }
  if(!date||!description||!value){invalid++;continue}
  const kind=value<0?'expense':'income';
  entries.push({date,description,amount:Math.abs(value),kind,account,to:null,category:read('category')||(kind==='expense'?'Other':'Other income'),notes:'CSV import'});
 }
 return {entries,invalid};
}

function finCsv(){
 finCsvFile=null;
 modalFrame('Import bank CSV','<form onsubmit="event.preventDefault();finCsvRead()"><p class="small">Choose a GBP statement and map its columns before reviewing transactions.</p>'+lfSelect('fcAccount','Account',finAccountOptions(),'')+'<label for="fcFile">CSV file</label><input id="fcFile" type="file" accept=".csv,text/csv" required onchange="finCsvFile=null;$(\'fcColumns\').replaceChildren()"><button class="primary">Read columns</button></form><div id="fcColumns" aria-live="polite"></div>');
}

async function finCsvRead(){
 const input=$('fcFile'),file=input?.files?.[0],out=$('fcColumns');
 if(!file||file.size>2000000){toast('Choose a CSV file under 2 MB.');return}
 try{
  const raw=(await file.text()).replace(/^\uFEFF/,'');
  if($('fcFile')!==input||input.files[0]!==file)return;
  let rows=csvRows(raw);
  if(rows[0]?.length===1&&rows[0][0].includes(';'))rows=csvRows(raw,';');
  const headers=rows.shift();
  if(!headers||headers.length<2||!rows.length)throw Error('Choose a statement with a header and at least one transaction.');
  finCsvFile={file,rows};
  const options=[['','Choose a column'],...headers.map((h,i)=>[String(i),(h||'Unnamed column')+' (column '+(i+1)+')'])];
  const choose=(id,label,aliases)=>{const i=headers.findIndex(h=>aliases.includes(h.trim().toLowerCase()));return lfSelect(id,label,options,i<0?'':String(i))};
  out.innerHTML='<form class="routinecard" onsubmit="event.preventDefault();finCsvReview()">'+
   choose('fcDate','Date',['date','transaction date','booking date','posted date'])+choose('fcDescription','Description',['description','merchant','transaction description','reference','name'])+
   choose('fcAmount','Signed amount',['amount','transaction amount','amount (gbp)'])+choose('fcDebit','Money out',['debit','money out','paid out','debit amount'])+
   choose('fcCredit','Money in',['credit','money in','paid in','credit amount'])+choose('fcCategory','Category (optional)',['category'])+
   '<p class="small">Use a signed amount or the money-in and money-out columns. Dates may use YYYY-MM-DD or UK day/month/year.</p><button class="primary">Review transactions</button></form>';
 }catch(e){if($('fcFile')===input&&input.files[0]===file){finCsvFile=null;out.textContent=e.message}}
}

function finCsvReview(){
 if(!finCsvFile||$('fcFile')?.files?.[0]!==finCsvFile.file)return;
 const columns={date:lfVal('fcDate'),description:lfVal('fcDescription'),amount:lfVal('fcAmount'),debit:lfVal('fcDebit'),credit:lfVal('fcCredit'),category:lfVal('fcCategory')};
 const used=[columns.date,columns.description,columns.category,...(columns.amount!==''?[columns.amount]:[columns.debit,columns.credit])].filter(v=>v!=='');
 if(columns.date===''||columns.description===''||(columns.amount===''&&columns.debit===''&&columns.credit==='')||new Set(used).size!==used.length){toast('Choose separate columns for the date, description and amounts.');return}
 const account=Number(lfVal('fcAccount'))||null;
 if(account&&!lifeFind('accounts',account)){toast('Choose an existing account.');return}
 const {entries,invalid}=finStatementRows(finCsvFile.rows,columns,account);
 if(!entries.length){toast('No valid transactions. Check the selected columns and GBP amounts.');return}
 finReviewOpen(entries,'statement',invalid);
}

function finReviewMatches(entry,transactions,allowTransfer){
 const text=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const date=value=>Date.parse(value+'T00:00:00Z');
 const sameAccount=(a,b)=>a==null||b==null||String(a)===String(b);
 const candidates=[];
 for(const old of transactions){
  if(old.amount!==entry.amount||old.id==null)continue;
  const gap=Math.abs(date(old.date)-date(entry.date))/86400000;
  if(!Number.isFinite(gap)||gap>3)continue;
  const merchant=text(old.description),incoming=text(entry.description);
  const similar=merchant&&incoming&&(merchant===incoming||(Math.min(merchant.length,incoming.length)>=4&&(merchant.includes(incoming)||incoming.includes(merchant))));
  const endpoint=entry.kind==='expense'?old.account:old.to;
  if((old.kind===entry.kind&&sameAccount(old.account,entry.account))||(old.kind==='transfer'&&entry.account!=null&&String(endpoint)===String(entry.account))){
   if(!gap||similar||old.kind==='transfer')candidates.push({old,action:'link',score:(similar?8:0)+(gap===0?4:0)-gap});
  }else if(allowTransfer&&['income','expense'].includes(old.kind)&&old.kind!==entry.kind&&old.account!=null&&entry.account!=null&&!sameAccount(old.account,entry.account)&&!old.recurringId){
   candidates.push({old,action:'transfer',score:(similar?2:0)-gap});
  }
 }
 return candidates.sort((a,b)=>b.score-a.score);
}

function finReviewPlan(rows,choices,transactions){
 const result=transactions.slice(),used=new Set();let added=0,linked=0,transfers=0;
 for(let i=0;i<rows.length;i++){
  const row=rows[i],entry=row.entry,choice=choices[i];
  if(choice==='skip')continue;
  if(choice==='add'){result.push({...entry,id:lifeId()});added++;continue}
  const match=row.matches[Number(choice)];
  if(!match||used.has(String(match.old.id)))throw Error('Choose each existing transaction only once.');
  const index=result.findIndex(t=>String(t.id)===String(match.old.id));
  if(index<0||JSON.stringify(result[index])!==JSON.stringify(match.old))throw Error('A suggested match changed. Open the review again.');
  used.add(String(match.old.id));
  const old=result[index],note=entry.notes||'',existingNotes=old.notes||'';
  const notes=note&&!(('\n'+existingNotes+'\n').includes('\n'+note+'\n'))?[existingNotes,note].filter(Boolean).join('\n'):existingNotes;
  if(match.action==='transfer'){
   const debit=entry.kind==='expense'?entry:old,credit=entry.kind==='income'?entry:old;
   result[index]={...old,kind:'transfer',date:debit.date,account:debit.account,to:credit.account,category:'',notes};transfers++;
  }else{
   result[index]={...old,account:old.account??entry.account,notes};linked++;
  }
 }
 return {result,added,linked,transfers};
}

function finReviewOpen(entries,source,invalid=0){
 const baseline=JSON.stringify(life.transactions);
 const amounts=new Map(),seen=new Set();
 for(const transaction of life.transactions){
  if(!amounts.has(transaction.amount))amounts.set(transaction.amount,[]);
  amounts.get(transaction.amount).push(transaction);
 }
 const rows=entries.map(entry=>{
  const key=JSON.stringify([entry.date,entry.account,entry.kind,entry.amount,entry.description.toLowerCase()]);
  const repeated=seen.has(key);seen.add(key);
  return {entry,repeated,matches:finReviewMatches(entry,amounts.get(entry.amount)||[],source==='statement')};
 });
 finReviewDraft={entries,source,invalid,rows,baseline};
 const list=rows.map(({entry,matches,repeated},i)=>{
  const opts=[['add','Add as a separate transaction'],['skip','Skip this entry'],...matches.map(({old,action},j)=>[String(j),(action==='transfer'?'Combine as a transfer · ':'Link to existing · ')+old.date+' · '+old.description+' · '+finAccountName(old.account)])];
  return '<div class="routinecard"><b>'+esc(entry.description)+'</b><p class="small">'+esc(entry.date+' · '+(entry.kind==='expense'?'−':'+')+money(entry.amount)+' · '+finAccountName(entry.account))+'</p>'+(repeated?'<p class="small">An identical row appears earlier in this file. Choose Add if this is a separate transaction.</p>':'')+lfSelect('frChoice'+i,'Decision for entry '+(i+1),opts,matches.length||repeated?'skip':'add')+'</div>';
 }).join('');
 modalFrame('Review transactions','<form onsubmit="event.preventDefault();finReviewCommit()"><p class="small">'+entries.length+' to review'+(invalid?' · '+invalid+' invalid rows excluded':'')+'. Linking keeps one transaction and attaches the import or receipt note. Combining both sides of a transfer keeps it out of income and spending totals.</p><div style="display:grid;gap:8px;max-height:50vh;overflow:auto">'+list+'</div><button class="primary">Save reviewed transactions</button></form>');
}

function finReviewCommit(){
 const draft=finReviewDraft;if(!draft)return;
 if(dbBusy){toast('Wait for sync to finish before saving.');return}
 const choices=draft.rows.map((_,i)=>lfVal('frChoice'+i));
 if(JSON.stringify(life.transactions)!==draft.baseline){finReviewOpen(draft.entries,draft.source,draft.invalid);toast('Transactions changed. Review the refreshed matches.');return}
 if(draft.entries.some((entry,i)=>choices[i]!=='skip'&&entry.account!=null&&!lifeFind('accounts',entry.account))){toast('An account changed. Start the import again.');return}
 try{
  const {result,added,linked,transfers}=finReviewPlan(draft.rows,choices,life.transactions);
  if(result.some((t,i)=>t!==life.transactions[i]&&[t.account,t.to].some(id=>id!=null&&lifeFind('accounts',id)?.start>=t.date))&&!confirm('Some reviewed entries are on or before an account’s opening date. Check that the opening balance does not already include those entries. Save anyway?'))return;
  life.transactions=result;finReviewDraft=null;closeModal();render();toast(added+' added · '+linked+' linked · '+transfers+' transfers');
 }catch(e){toast(e.message)}
}

/* Visual overview uses existing recorded and scheduled data, never synthetic balances. */
function finVisualPct(v,total){return total>0?Math.max(0,Math.min(100,100*v/total)):0}
function finDashboard(start,end,actual,cash,owed){
 const split=Math.max(0,cash)+owed,flow=actual.income+actual.expense;
 const pair=(label,v)=>'<div><span>'+esc(label)+'</span><strong>'+money(v)+'</strong></div>';
 const track=(v,total,cls)=>'<span class="'+cls+'" style="width:'+finVisualPct(v,total)+'%"></span>';
 const position='<section class="panel fin-position"><h2>Financial position</h2><div class="fin-hero-value">'+money(cash-owed)+'</div><p class="small">Net balance across recorded accounts today</p><div class="fin-balance-track" aria-hidden="true">'+track(Math.max(0,cash),split,'fin-cash')+track(owed,split,'fin-debt')+'</div><div class="fin-pair">'+pair('Spendable cash',finForecastOpening().available)+pair('Savings',finForecastOpening().saved)+pair('Outstanding debt',owed)+'</div></section>';
 const movement='<section class="panel fin-flow"><h2>Monthly cash flow</h2><div class="fin-hero-value">'+money(actual.income-actual.expense)+'</div><p class="small">Recorded net flow · '+esc(fmt(start,{month:'long',year:'numeric'}))+'</p><div class="fin-flow-track" aria-hidden="true">'+track(actual.income,flow,'fin-in')+track(actual.expense,flow,'fin-out')+'</div><div class="fin-pair">'+pair('Income',actual.income)+pair('Expenses',actual.expense)+'</div><p class="fin-legend">Transfers excluded. Unrecorded spending is not included.</p></section>';
 const scheduled=finOccurrences(dbDate(),add(dbDate(),30)).filter(x=>!x.paid),byDate=new Map();
 for(const x of scheduled){if(!byDate.has(x.date))byDate.set(x.date,[]);byDate.get(x.date).push(x.b)}
 const upcoming=lifePanel('Payment horizon','Next 30 days · scroll to see upcoming payments',byDate.size?'<div class="fin-strip">'+[...byDate].map(([date,bills])=>'<div class="fin-day"><span>'+esc(fmt(date,{weekday:'short',month:'short'}))+'</span><b>'+esc(date.slice(-2))+'</b>'+bills.map(b=>'<span>'+esc(b.name)+'<br><strong>'+(b.kind==='income'?'+':'−')+money(b.amount)+'</strong></span>'+button('Record','finTransaction(null,'+b.id+',\''+date+'\')','','secondary')).join('')+'</div>').join('')+'</div>':'<p class="empty">No unpaid payments in the next 30 days.</p>',button('All bills',"financeTab='recurring';render()",'','secondary'));
 const colors=['#779d83','#a898c5','#c69076','#679eaa','#c6a662','#8fa1c8','#b385a1','#8eab73'];
 const categories=finCategoryOptions().map(([c])=>({c,v:lifeSum(actual.rows.filter(t=>t.kind==='expense'&&t.category===c),t=>t.amount)})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v);
 const spending=lifePanel('Where your money goes','Share of recorded monthly expenditure',categories.length?'<div class="fin-category-chart">'+categories.map(({c,v},i)=>'<div class="fin-category-line"><span>'+esc(c)+' <small class="small">'+Math.round(finVisualPct(v,actual.expense))+'%</small></span><b>'+money(v)+'</b><div class="fin-cat-track" aria-hidden="true"><i style="width:'+finVisualPct(v,actual.expense)+'%;background:'+colors[i%colors.length]+'"></i></div></div>').join('')+'</div>':'<p class="empty">Record expenses to see your spending mix.</p>',button('Transactions',"financeTab='transactions';render()",'','secondary'));
 const budgets=lifePanel('Budget pulse','Actual spending against your monthly limits',life.budgets.length?'<div class="fin-budget-list">'+life.budgets.map(b=>{const v=lifeSum(actual.rows.filter(t=>t.kind==='expense'&&t.category===b.category),t=>t.amount),pct=b.amount>0?Math.round(100*v/b.amount):0;return '<div class="fin-budget-tile"><div class="fin-budget-dial" style="--dial-color:'+(pct>=100?'#c57969':pct>=80?'#c5a05e':'#6d9f82')+';--dial-fill:'+finVisualPct(v,b.amount)+'%"><span>'+pct+'%</span></div><div><b>'+esc(b.category)+'</b><small>'+money(v)+' of '+money(b.amount)+' · '+money(Math.abs(b.amount-v))+(v>b.amount?' over budget':' left')+'</small></div></div>'}).join('')+'</div>':'<p class="empty">Set budgets to see your progress.</p>',button('Budgets',"financeTab='budgets';render()",'','secondary'));
 const goals=lifePanel('Savings journey','Your targets and recorded progress',life.moneyGoals.length?'<div class="fin-goals">'+life.moneyGoals.map(g=>'<div class="fin-goal-tile"><b>'+esc(g.name)+'</b><strong>'+money(g.progress)+'</strong><small>of '+money(g.target)+'</small>'+lifeBar(g.progress,g.target)+'<small>'+(finGoalPlan(g)?finGoalPlan(g)+' · ':'')+money(Math.max(0,g.target-g.progress))+' remaining</small></div>').join('')+'</div>':'<p class="empty">Add a savings or debt repayment goal.</p>',button('Goals',"financeTab='goals';render()",'','secondary'));
 const accounts=lifePanel('Accounts','Latest tracked balances',life.accounts.map(a=>'<div class="metricline"><span>'+esc(a.name)+'</span><b>'+money(finAccountBalance(a,dbDate()))+'</b></div>').join('')||'<p class="empty">Add an account to see balances.</p>',button('Accounts',"financeTab='accounts';render()",'','secondary'));
 return '<div class="finance-dashboard"><div class="fin-hero-grid">'+position+movement+'</div>'+hubSpend()+upcoming+'<div class="fin-dashboard-grid"><div class="stack">'+spending+lifePanel('Food costs','Meal consumption estimates are separate from cash spending.',finFoodSummary(start,end))+'</div><div class="stack">'+budgets+accounts+'</div></div>'+goals+'</div>';
}


/* Financial reporting lives under Reports; forecast uses the same cash model. */
function finReport(){
 const now=dbDate(),rows=finForecast(now,finIncludeBudgets),opening=finForecastOpening(now),cash=opening.cash,incoming=lifeSum(rows,r=>r.income),outgoing=lifeSum(rows,r=>r.expense+r.budget),allocated=lifeSum(rows,r=>r.savings),last=rows.at(-1)?.cash??cash,available=rows.at(-1)?.available??opening.available;
 const vals=[opening.available,...rows.map(r=>r.available)],totals=[cash,...rows.map(r=>r.cash)],low=Math.min(0,...vals,...totals),high=Math.max(1,...vals,...totals),span=high-low||1,x=i=>48+i*704/Math.max(1,vals.length-1),y=v=>18+(high-v)*148/span,zero=y(0),path=vals.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join(' ');
 const graph='<svg viewBox="0 0 776 210" role="img" aria-label="Projected total cash and spendable cash after savings over 12 months" style="width:100%;height:auto;display:block"><line x1="48" y1="'+zero+'" x2="752" y2="'+zero+'" stroke="var(--line)" stroke-dasharray="4 4"/><path d="'+path+' L752 '+zero+' L48 '+zero+' Z" fill="var(--accent)" opacity=".10"/><path d="'+path+'" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round"/>'+'<path d="'+totals.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join(' ')+'" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 4"/>'+vals.map((v,i)=>'<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3.5" fill="var(--accent)"><title>'+esc((i?rows[i-1].month:'Today')+' '+money(v))+'</title></circle>').join('')+'<text x="48" y="196" font-size="11" fill="var(--muted)">Today</text>'+rows.filter((r,i)=>i%3===2).map((r,i)=>'<text x="'+x((i+1)*3)+'" y="196" text-anchor="end" font-size="11" fill="var(--muted)">'+esc(r.month)+'</text>').join('')+'</svg>';
 const actualMonths=Array.from({length:6},(_,i)=>{const start=lifeMonthAdd(now,i-5),end=i===5?now:lifeMonthEnd(start);return {month:lifeMonth(start),...finActual(start,end)}});
 const max=Math.max(1,...actualMonths.flatMap(r=>[r.income,r.expense]));
 const history=lifePanel('Recorded cash flow','Last six calendar months · current month to date · transfers excluded',actualMonths.map(r=>'<div class="routinecard"><div class="row"><b>'+esc(r.month)+'</b><small class="small">'+r.rows.length+' transactions</small></div><div class="row"><span>Income</span><b>'+money(r.income)+'</b></div><div class="fin-flow-track" style="height:7px;margin:6px 0"><span class="fin-in" style="width:'+finVisualPct(r.income,max)+'%"></span></div><div class="row"><span>Expenses</span><b>'+money(r.expense)+'</b></div><div class="fin-flow-track" style="height:7px;margin:6px 0"><span class="fin-out" style="width:'+finVisualPct(r.expense,max)+'%"></span></div></div>').join('')+'<p class="small">Months without records are not evidence of zero spending.</p>');
 const scenario='<section class="panel"><label class="completed-label"><input type="checkbox" id="includeBudgets" '+(finIncludeBudgets?'checked':'')+' onchange="finIncludeBudgets=this.checked;render()"> Include remaining monthly budgets</label><p class="small">'+(finIncludeBudgets?'Outgoings include unused budget limits after recorded expenses and unpaid scheduled expenses in each category.':'Forecast excludes unspent budgets.')+' This preview does not change your records.</p></section>';
 return '<div class="finance-dashboard">'+scenario+'<div class="stats life-stats">'+lifeStat('Starting spendable cash',money(opening.available),'Excludes savings accounts')+lifeStat('Expected income',money(incoming),'Forecast period')+lifeStat('Expected outgoings',money(outgoing),'Forecast period')+lifeStat('Additional planned savings',money(allocated),'Forecast period; not an expense')+lifeStat('Projected total cash',money(last),'Includes savings')+lifeStat('Projected spendable cash',money(available),'After savings allowances')+'</div>'+lifePanel('Cash outlook','Today through the end of the next 11 calendar months',graph+'<p class="small">Solid line: spendable cash after savings. Dashed line: total cash, including savings. Savings goals use intended monthly contributions, beginning this month, limited to remaining targets; transfers into savings accounts reduce the additional allowance. Existing savings account balances are excluded from spendable cash. Includes unpaid scheduled payments and future recorded transactions; other unplanned spending is excluded.</p>')+lifePanel('12-month cash forecast','Monthly income, outgoings, savings allowance and projected balances','<div class="life-scroll"><table class="life-table"><thead><tr><th>Month</th><th>Income</th><th>Payments</th>'+(finIncludeBudgets?'<th>Extra budget allowance</th>':'')+'<th>Planned savings*</th><th>Total cash</th><th>Spendable cash</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.month)+'</td><td>'+money(r.income)+'</td><td>'+money(r.expense)+'</td>'+(finIncludeBudgets?'<td>'+money(r.budget)+'</td>':'')+'<td>'+money(r.savings)+'</td><td>'+money(r.cash)+'</td><td>'+money(r.available)+'</td></tr>').join('')+'</tbody></table></div><p class="small">*Additional savings allowance after recorded transfers to savings accounts. These are forecast allocations, not transactions. The first month includes only remaining scheduled and future payments, with the monthly savings allowance reduced by recorded transfers this month.</p>')+history+'</div>';
}
