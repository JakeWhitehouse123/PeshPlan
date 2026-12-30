/* Extra records travel alongside the daybook. No assistant or account access required. */
let organiser=[],hubTab='Calendar',hubRange='Month',hubUndo=null,hubQuery='',hubDrag=null;
const hubKinds=['Calendar','Home','Inventory','Wardrobe','Outfits','Wishlist','Insights','Search','Options'];
const hubPrefs=()=>dbRead('pesh-hub-view',{})||{};
function hubSet(name,value){try{localStorage.setItem('pesh-hub-view',JSON.stringify({...hubPrefs(),[name]:value}));render()}catch{toast('Device storage unavailable')}}
function hubGo(tab){hubTab=tab;go('hub')}
const hubFind=id=>organiser.find(x=>x.id===id);
const hubList=kind=>organiser.filter(x=>x.kind===kind);
const hubTotal=(xs,k)=>lifeSum(xs,x=>Number(x[k])||0);
const hubLabel=d=>fmt(d,{day:'numeric',month:'short',year:'numeric'});
function hubBtn(label,fn){return button(esc(label),fn,'','secondary')}
function hubCommit(next){
 hubUndo={before:dbClone(organiser),after:dbClone(next)};
 organiser=next;closeModal();render();toast('Saved');
}
function hubBack(){
 if(!hubUndo||!equal(hubUndo.after,organiser))return toast('Records changed. Refresh before editing.');
 organiser=hubUndo.before;hubUndo=null;render();toast('Change undone');
}
function hubPut(x){hubCommit([...organiser.filter(a=>a.id!==x.id),x])}
function hubDelete(id){
 if(organiser.some(x=>x.pieces?.includes(id)))return toast('Remove this item from its outfits first.');
 if(confirm('Delete this entry? Linked transactions stay in Finance.'))hubCommit(organiser.filter(x=>x.id!==id))
}
const hubFields={
 Calendar:['date','time','type','repeat'],Home:['room','status','estimate','cost','date','repeat','measure','colour','url','photo'],
 Inventory:['group','qty','min','unit','date'],Wardrobe:['group','colour','cost','wears','url','photo'],
 Outfits:['pieces','date'],Wishlist:['group','estimate','date','url','photo']
};
const hubDefinitions={
 date:['Date','date'],time:['Time','time'],room:['Room'],measure:['Measurements'],colour:['Colour / paint'],group:['Category'],
 estimate:['Estimated cost (£)','money'],cost:['Actual cost (£)','money'],wears:['Times worn','number'],qty:['In stock','number'],min:['Low stock at','number'],
 url:['Product link','url'],photo:['Photo link','url'],type:['Event',['Appointment','Birthday','Deadline','Chore','Other']],
 repeat:['Repeat',['Once','Daily','Weekly','Monthly','Yearly']],status:['Progress',['Planned','In progress','Completed']],unit:['Unit',['items','packs','g','ml']]
};
function hubEdit(kind,id=null,date=selected){
 const x=hubFind(id)||{kind,date:kind==='Calendar'?date:'',qty:1,min:0,wears:0};
 let fields=lfInput('hubName','Name',x.name||'','text','required maxlength="120"');
 for(const k of hubFields[kind]){
  if(k==='pieces'){
   fields+='<fieldset><legend>Wardrobe items</legend>'+hubList('Wardrobe').map(w=>'<label class="completed-label"><input name="piece" type="checkbox" value="'+w.id+'" '+(x.pieces?.includes(w.id)?'checked':'')+'>'+esc(w.name)+'</label>').join('')+'</fieldset>';continue
  }
  let [label,t='text']=hubDefinitions[k];
  if(k==='date')label=({Home:'Due / maintenance date',Inventory:'Expiry date',Wishlist:'Target date',Outfits:'Plan to wear on'})[kind]||label;
  const v=x[k]??'',number=t==='number'||t==='money';
  fields+=Array.isArray(t)?lfSelect('hub'+k,label,t.map(n=>[n,n]),v):
    lfInput('hub'+k,label,t==='money'&&v!==''?v/100:v,number?'number':t,
      (number?'min="0" max="99999999" step="'+(k==='wears'?'1':'0.01')+'"':'maxlength="600"')+
      (k==='date'&&kind==='Calendar'||['qty','min'].includes(k)?' required':''));
 }
 fields+=lfText('hubNotes','Notes',x.notes||'');
 lfForm(id?'Edit '+esc(kind):'New entry · '+esc(kind),fields,"hubSave('"+kind+"',"+id+")",id?'hubDelete('+id+')':'');
}
function hubSave(kind,id){
 const old=hubFind(id);if(id&&!old)return toast('Entry no longer exists.');
 const x={...old,kind,id:id??lifeId(),name:lfVal('hubName'),notes:lfVal('hubNotes')};
 if(!x.name)return toast('Enter a name.');
 for(const k of hubFields[kind]){
  if(k==='pieces'){x.pieces=[...$('modal').querySelectorAll('[name=piece]:checked')].map(el=>Number(el.value));if(!x.pieces.length)return toast('Choose at least one wardrobe item.');continue}
  let v=lfVal('hub'+k),t=hubDefinitions[k][1];
  if(v&&t==='url'&&!/^https?:\/\//i.test(v))return toast('Use an http or https link.');
  if(v&&k==='date'&&!aiValidDate(v))return toast('Choose a date between 2000 and 2099.');
  if(k==='status'&&v==='Completed'&&x.kind==='Home')x.lastDone=x.lastDone||dbDate();
  x[k]=v!==''&&t==='money'?pence(v):v!==''&&t==='number'?Number(v):v;
 }
 if(kind==='Calendar'&&x.status==='Completed'&&x.date!==old?.date)delete x.status;
 if(x.repeat&&x.repeat!=='Once'&&!x.date)return toast('Set a start date for repeat reminders.');
 if(x.kind==='Inventory'&&x.qty<0)return;
 hubPut(x);
}
function hubDue(x,start,end){
 if(!x.date||x.date>end||x.status==='Completed')return [];
 if(x.repeat==='Daily'){const out=[];for(let d=x.date>start?x.date:start;d<=end;d=add(d,1))out.push(d);return out}
 return finDue({start:x.date,frequency:(x.repeat||'Once').toLowerCase()},start,end);
}
function hubComplete(id){
 const x=hubFind(id);if(!x)return;
 const next=hubDue(x,add(x.date,1),add(x.date,367))[0];
 hubPut(next?{...x,date:next,lastDone:dbDate()}:{...x,status:'Completed',lastDone:dbDate()});
}
function hubWear(id){
 const x=hubFind(id),ids=x.pieces||[id];
 hubCommit(organiser.map(w=>ids.includes(w.id)?{...w,wears:Number(w.wears||0)+1,lastWorn:dbDate()}:w))
}
function hubShopping(id){
 const x=hubFind(id);if(!x)return;
 selected=dbDate();shoppingItemEditor();$('shName').value=x.name;$('shUnit').value=x.unit;$('shQty').value=Math.max(1,Math.ceil(x.min+1-x.qty));
}
function hubExpense(id){
 const x=hubFind(id);if(!x)return;
 if(life.transactions.some(t=>t.description===x.name&&t.kind==='expense'&&t.amount===(x.cost||x.estimate))&&!confirm('A matching expense is already recorded. Open another expense?'))return;
 finTransaction();$('ftDescription').value=x.name;$('ftCategory').value=x.kind==='Wardrobe'?'Clothing':'Home & garden';
 $('ftAmount').value=(x.cost||x.estimate)?(x.cost||x.estimate)/100:'';
}
function hubCard(x){
 const low=x.kind==='Inventory'&&x.qty<=x.min,expiry=x.kind==='Inventory'&&x.date&&x.date<=add(dbDate(),3);
 const bits=[x.room,x.group,x.type,x.status,x.colour,x.measure,x.date&&hubLabel(x.date),x.time,x.repeat!=='Once'&&x.repeat,
 x.kind==='Inventory'&&x.qty+' '+x.unit,low&&'Low stock',expiry&&(x.date<dbDate()?'Expired':'Expires soon'),
 x.kind==='Wardrobe'&&(x.wears||0)+' wears',x.wears>0&&x.cost&&money(Math.round(x.cost/x.wears))+' per wear',
 x.pieces?.map(id=>hubFind(id)?.name).filter(Boolean).join(', '),x.estimate!==''&&x.estimate!=null&&money(x.estimate)+' estimated',
 x.cost!==''&&x.cost!=null&&money(x.cost)+' actual',x.lastDone&&'Last done '+hubLabel(x.lastDone)].filter(Boolean);
 const action=(label,fn)=>hubBtn(label,fn+'('+x.id+')');
 return '<article class="hub-card"><div><h3>'+esc(x.name)+'</h3><p class="small">'+esc(bits.join(' · '))+'</p>'+
 (x.notes?'<p class="small">'+esc(x.notes)+'</p>':'')+'</div><div class="inline">'+
 button('Edit',"hubEdit('"+x.kind+"',"+x.id+")",'','secondary')+
 action(x.star?'Unpin':'Pin','hubPin')+
 (x.kind==='Inventory'?action('Add to shopping list','hubShopping'):'')+
 (['Wardrobe','Outfits'].includes(x.kind)?action('Worn today','hubWear'):'')+
 (['Home','Wardrobe'].includes(x.kind)?action('Record expense','hubExpense'):'')+
 (['Home','Calendar'].includes(x.kind)&&x.date&&x.status!=='Completed'?action('Complete','hubComplete'):'')+
 ['url','photo'].map(k=>/^https?:\/\//i.test(x[k])?'<a target="_blank" rel="noopener noreferrer" href="'+esc(x[k])+'">'+(k==='url'?'Product':'Photo')+'</a>':'').join('')+'</div></article>';
}
function hubPin(id){const x=hubFind(id);hubPut({...x,star:!x.star})}
function hubCollection(k){
 const rows=hubList(k).sort((a,b)=>Number(!!b.star)-Number(!!a.star)||(a.room||a.group||'').localeCompare(b.room||b.group||'')||a.name.localeCompare(b.name));
 const intro={Home:'Projects, room measurements and maintenance. Recording a cost here does not create a bank transaction.',Wardrobe:'Track purchases and cost per wear. Use Outfits to combine pieces.',Outfits:'Plan combinations and log a wear for each piece.',Inventory:'Track household supplies separately from recipe pantry stock.',Wishlist:'Planned purchases are separate from actual spending.'};
 const total=k==='Home'||k==='Wishlist'?money(hubTotal(rows,'estimate'))+' estimated'+(k==='Home'?' · '+money(hubTotal(rows,'cost'))+' actual':''):k==='Inventory'?rows.filter(x=>x.qty<=x.min).length+' low on stock':k==='Wardrobe'?money(hubTotal(rows,'cost'))+' total cost':'';
 return lifePanel(k,intro[k],'<p>'+esc(total)+'</p>'+ (rows.map(hubCard).join('')||'<p class="empty">No entries yet.</p>'),
 k==='Outfits'&&!hubList('Wardrobe').length?hubBtn('Add clothes',"hubGo('Wardrobe')"):button('New entry',"hubEdit('"+k+"')"));
}
function hubDayRows(start,end){
 const map=new Map(),push=(d,x)=>{if(!map.has(d))map.set(d,[]);map.get(d).push(x)};
 for(const x of organiser)for(const d of hubDue(x,start,end))push(d,{name:x.name,kind:x.kind,time:x.time,x});
 for(const {b,date,paid} of finOccurrences(start,end))push(date,{name:b.name+' · '+money(b.amount),kind:paid?'Recorded':'Finance'});
 for(const p of sharedMealPlans(start,end))push(p.date,{name:sharedMealTitle(p),kind:'Meal',time:p.time,done:plannedDone(p)});
 if(hubRange!=='Year')for(let d=start;d<=end;d=add(d,1)){
  const data=alertDay(d);
  for(const g of data.goals)if(!g.aiActionKey||!sharedLegacyGoalPlan(d,g.id))push(d,{name:g.name,time:g.time,kind:'Goal',done:g.done});
  for(const r of data.items)if(r.kind!=='Meal'&&!data.goals.some(g=>g.goalRecordId===r.id))push(d,{name:r.name,time:r.time,kind:r.kind,done:r.done});
 }
 return map;
}
function hubSelect(d){selected=d;hubRange='Day';render()}
function hubShift(n){selected=hubRange==='Year'?lifeMonthAdd(selected,12*n):hubRange==='Month'?lifeMonthAdd(selected,n):add(selected,n*(hubRange==='Week'?7:1));render()}
function hubDrop(e,d){
 e.preventDefault();const x=hubFind(hubDrag);hubDrag=null;
 if(x?.kind==='Calendar'&&x.repeat==='Once'&&x.date!==d&&confirm('Move '+x.name+' to '+hubLabel(d)+'?'))hubPut({...x,date:d});
}
function hubCalendar(){
 const yr=selected.slice(0,4),month=hubRange==='Month',year=hubRange==='Year',week=hubRange==='Week';
 const start=year?yr+'-01-01':month?lifeMonthStart(selected):week?lifeWeek()[0]:selected;
 const end=year?yr+'-12-31':month?lifeMonthEnd(selected):week?add(start,6):start,rows=hubDayRows(start,end);
 const controls='<div class="inline">'+['Day','Week','Month','Year'].map(k=>button(k,"hubRange='"+k+"';render()",'',k===hubRange?'primary':'secondary')).join('')+'</div>';
 const range=year?yr:month?fmt(start,{month:'long',year:'numeric'}):hubLabel(start)+(week?' – '+hubLabel(end):'');
 let body='<div class="inline">'+hubBtn('Previous','hubShift(-1)')+'<b>'+esc(range)+'</b>'+hubBtn('Next','hubShift(1)')+hubBtn('Today','hubSelect(dbDate())')+'</div>';
 if(year){
  body+='<div class="hub-year">'+Array.from({length:12},(_,i)=>{
   const m=lifeMonthAdd(start,i),out=finOccurrences(m,lifeMonthEnd(m)).filter(a=>a.b.kind==='expense');
   const count=organiser.reduce((s,x)=>s+hubDue(x,m,lifeMonthEnd(m)).length,0);
   return hubBtn(fmt(m,{month:'long'})+' · '+count+' entries · '+money(lifeSum(out,a=>a.b.amount)),"selected='"+m+"';hubRange='Month';render()");
  }).join('')+'</div><p class="small">Life entries and scheduled expenses, including paid bills.</p>';
 }else{
  body+='<div class="hub-grid '+(month?'hub-month':'')+'">';
  if(month)body+=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(n=>'<small>'+n+'</small>').join('')+'<span></span>'.repeat((dayDate(start).getDay()+6)%7);
  for(let d=start;d<=end;d=add(d,1)){
   const events=(rows.get(d)||[]).sort((a,b)=>(a.time||'99').localeCompare(b.time||'99'));
   body+='<div class="hub-cell '+(d===dbDate()?'hub-now':'')+'" ondragover="event.preventDefault()" ondrop="hubDrop(event,\''+d+'\')">'+
    '<button class="hub-date" aria-label="'+hubLabel(d)+'" onclick="hubSelect(\''+d+'\')">'+(month?Number(d.slice(-2)):fmt(d,{weekday:'short',day:'numeric',month:'short'}))+'</button>'+
    events.slice(0,month?3:events.length).map(e=>{
     const x=e.x,action=x?"hubEdit('"+x.kind+"',"+x.id+")":"selected='"+d+"';"+(e.kind==='Meal'?"nutritionTab='planner';go('nutrition')":['Recorded','Finance'].includes(e.kind)?"financeTab='recurring';go('finance')":"go('today')");
     const label=(e.done?'✓ ':'')+(e.time?e.time+' ':'')+e.name;
     return '<button class="hub-event" '+(x?.kind==='Calendar'&&x.repeat==='Once'?'draggable="true" ondragstart="hubDrag='+x.id+'" ondragend="hubDrag=null"':'')+' onclick="'+action+'" title="'+esc(label)+'">'+esc(label)+'</button>';
    }).join('')+(month&&events.length>3?'<button class="hub-date" onclick="hubSelect(\''+d+'\')">+'+(events.length-3)+'</button>':'')+
    (!month?hubBtn('Add event',"hubEdit('Calendar',null,'"+d+"')"):'')+'</div>';
  }
  body+='</div>';
 }
 return lifePanel('Calendar','Select a date for details. Drag one-off events between days or edit their date.',controls+body,button('New event',"hubEdit('Calendar')"))+
 (hubRange==='Day'?hubList('Calendar').filter(x=>hubDue(x,start,end).length||x.date===start&&x.status==='Completed').map(hubCard).join(''):'');
}
function hubPayday(now){
 const chosen=hubPrefs().payday;
 if(aiValidDate(chosen)&&chosen>now&&chosen<=add(now,90))return chosen;
 return finOccurrences(add(now,1),add(now,90)).find(x=>x.b.kind==='income'&&x.b.category==='Salary'&&!x.paid)?.date||'';
}
function hubCash(now,payday){
 const end=add(payday,-1),opening=finForecastOpening(now).available;
 const rows=finForecast(now,true,end);
 const left=rows.at(-1).available,daysLeft=Math.round((dayDate(payday)-dayDate(now))/86400000);
 return {left,opening,daily:Math.max(0,Math.floor(left/daysLeft)),daysLeft,budget:hubTotal(rows,'budget'),saved:hubTotal(rows,'savings')};
}
function hubSpend(){
 const now=dbDate(),pay=hubPayday(now),active=life.accounts.some(a=>a.type!=='savings'&&a.type!=='debt'&&a.start<=now);
 const c=pay&&active?hubCash(now,pay):null;
 return lifePanel('Safe to spend','Estimate from recorded balances through the day before payday.',
 (c?'<h3>'+money(c.daily)+' per day · '+c.daysLeft+' days</h3><p>'+money(Math.abs(c.left))+(c.left<0?' shortfall':' remaining')+'</p><p class="small">From '+money(c.opening)+' spendable cash, reserve '+money(c.budget)+' for unused monthly budgets and '+money(c.saved)+' in additional planned savings. Net other outflows '+money(c.opening-c.left-c.budget-c.saved)+'. Full remaining limits apply in each month touched. Future income is excluded.</p>':'<p>'+(active?'Choose your next payday.':'Add a current account with an opening balance to see an estimate.')+'</p>')+
 lfInput('hubPay','Next payday · this device',pay,'date','min="'+add(now,1)+'" max="'+add(now,90)+'" onchange="if(this.validity.valid)hubSet(\'payday\',this.value)"'));
}
function hubInsight(){
 const now=dbDate(),start=add(now,-27),groups=[[],[]],records=[];
 for(let d=start;d<=now;d=add(d,1)){
  const data=days[d];if(!data)continue;
  records.push(data);
  if(data.energy!=null)groups[Number(data.items.some(r=>r.kind==='Exercise'&&r.done))].push(Number(data.energy));
 }
 const avg=a=>a.length?(lifeSum(a,n=>n)/a.length).toFixed(1)+' / 10 ('+a.length+' days)':'No check-ins';
 const goals=records.flatMap(x=>x.goals),meals=sharedMealPlans(start,now);
 const recent=finActual(add(now,-6),now).expense,previous=finActual(add(now,-13),add(now,-7)).expense;
 return hubSuggestions()+lifePanel('Personal insights','Last 28 days · recorded days only. Patterns do not establish cause.',
 overviewLink('fitness','Average energy','Exercise days '+avg(groups[1])+' · other days '+avg(groups[0]),"go('fitness')")+
 overviewLink('calendar','Daily goals',goals.filter(g=>g.done).length+' of '+goals.length+' completed',"go('planning')")+
 overviewLink('food','Planned meals',meals.filter(plannedDone).length+' of '+meals.length+' logged',"nutritionTab='planner';go('nutrition')")+
 overviewLink('journal','Journal',records.filter(r=>journalFilled(r)).length+' days with reflections',"go('journal')")+
 overviewLink('wallet','Recorded spending',money(recent)+' this past week · '+money(previous)+' the week before',"financeTab='overview';go('finance')"))+hubSpend();
}
function hubSearchResults(){
 const q=hubQuery.trim().toLowerCase(),matches=s=>String(s||'').toLowerCase().includes(q);
 const found=organiser.filter(x=>q?matches([x.name,x.room,x.notes,x.group,x.colour].join(' ')):x.star).map(hubCard);
 if(q){
  for(const [date,d] of Object.entries(days))if(aiValidDate(date)&&matches([d.note,...Object.values(d.journal||{}),...d.goals.map(x=>x.name),...d.items.map(x=>x.name)].join(' ')))found.push(hubBtn('Day · '+hubLabel(date),"selected='"+date+"';go('today')"));
  for(const r of mealLibrary)if(matches(r.name))found.push(hubBtn(r.name,"nutritionTab='library';go('nutrition')"));
  for(const r of life.transactions)if(aiValidDate(r.date)&&matches(r.description))found.push(hubBtn(r.description+' · '+money(r.amount),"selected='"+r.date+"';financeTab='transactions';go('finance')"));
 }
 return found.slice(0,60).join('')||'<p class="empty">'+(q?'No results.':'Pin an entry to see it here.')+'</p>';
}
function hubSearch(){
 return lifePanel('Search & favourites','Search Life entries, day records, meals and transactions. Showing up to 60 results.',
 lfInput('hubQuery','Search',hubQuery,'search',"oninput=\"hubQuery=this.value;$('hubResults').innerHTML=hubSearchResults()\"")+
 '<div class="stack" id="hubResults">'+hubSearchResults()+'</div>');
}
function hubPage(){
 return heading('Life','Plan your time, home and spending.',hubUndo&&equal(hubUndo.after,organiser)?hubBtn('Undo last Life change','hubBack()'):'')+
 '<nav class="activity-local-tabs hub-tabs" aria-label="Life sections">'+hubKinds.map(k=>button(k,"hubGo('"+k+"')",'',k===hubTab?'primary':'secondary')).join('')+'</nav><div class="stack hub-content">'+
 (hubTab==='Calendar'?hubCalendar():hubTab==='Insights'?hubInsight():hubTab==='Search'?hubSearch():hubTab==='Options'?hubOptions():hubCollection(hubTab))+'</div>';
}
function hubAttention(){
 const now=dbDate(),soon=add(now,3),rows=organiser.filter(x=>x.status!=='Completed'&&(x.kind==='Inventory'&&(x.qty<=x.min||x.date&&x.date<=soon)||x.date&&(hubDue(x,now,now).length||x.kind==='Home'&&x.date<now)));
 const renewals=life.recurring.filter(x=>x.renewal&&x.renewal>=now&&x.renewal<=add(now,Math.max(14,x.notice||0))&&(!x.end||x.end>=now));
 return rows.map(x=>({label:x.name,detail:x.kind==='Inventory'?x.qty+' '+x.unit+(x.date?' · expiry '+hubLabel(x.date):''):x.kind+' · '+(x.time||'Due'),action:"hubEdit('"+x.kind+"',"+x.id+")"})).concat(renewals.map(x=>({label:x.name,detail:'Renewal · '+hubLabel(x.renewal),action:"financeTab='recurring';go('finance')"})));
}
function hubNotices(){
 const rows=hubAttention();
 return rows.length?lifePanel('Life reminders','Due dates, low stock, expiry dates and renewals','<div class="quickchoices">'+rows.map(x=>overviewLink('calendar',x.label,x.detail,x.action)).join('')+'</div>'):'';
}
function hubToday(){
 const count=hubAttention().length;
 return '<div class="inline hub-short">'+(hubMode()!=='Normal'?hubBtn(hubMode()+' · alerts paused',"hubGo('Options')"):'')+hubBtn('Calendar',"hubGo('Calendar')")+hubBtn('Insights',"hubGo('Insights')")+hubBtn('Search',"hubGo('Search')")+(count?hubBtn(count+' Life reminders',"go('notifications')"):'')+'</div>';
}
function hubMode(){
 const p=hubPrefs();return p.until>=dbDate()&&['Holiday','Sick day'].includes(p.mode)?p.mode:'Normal'
}
function hubOptions(){
 const p=hubPrefs();
 const choices=['Daily goals','Meal plan','Payments','Journal'];
 return lifePanel('Today & reminders','Settings apply to this device. Holiday and sick day modes pause scheduled device alerts through the chosen date. Your records and routine templates stay unchanged.',
 '<form onsubmit="event.preventDefault();hubSaveOptions()">'+lfSelect('hubMode','Reminder mode',['Normal','Holiday','Sick day'].map(n=>[n,n]),hubMode())+
 lfInput('hubUntil','Pause through',hubMode()==='Normal'?dbDate():p.until,'date','min="'+dbDate()+'"')+
 '<fieldset><legend>Show on Today</legend>'+choices.map((n,i)=>'<label class="completed-label"><input type="checkbox" id="showHub'+i+'" '+(p.hide?.includes(i)?'':'checked')+'>'+n+'</label>').join('')+'</fieldset><button class="primary">Save preferences</button></form>')+
 lifePanel('Review your data','Possible issues only. Nothing is changed automatically.',hubChecks())+
 lifePanel('Import & export','Use files or copy your list. No account connections are made.','<div class="inline">'+hubBtn('Calendar file','hubExport()')+hubBtn('Shopping list text','hubCopy()')+hubBtn('Bank statement','finCsv()')+hubBtn('Scan receipt','finReceiptOpen()')+'</div>');
}
function hubSaveOptions(){
 const mode=lfVal('hubMode'),until=lfVal('hubUntil');
 if(mode!=='Normal'&&(!aiValidDate(until)||until<dbDate()))return toast('Choose an end date.');
 const hide=[0,1,2,3].filter(i=>!$('showHub'+i).checked);
 try{localStorage.setItem('pesh-hub-view',JSON.stringify({...hubPrefs(),hide,mode,until}));render();toast('Preferences saved')}catch{toast('Device storage unavailable')}
}
function hubChecks(){
 const seen=new Set();let duplicates=0,unassigned=0;
 for(const t of life.transactions){
  const key=JSON.stringify([t.account,t.date,t.kind,t.amount,t.description,t.to]);
  if(seen.has(key))duplicates++;seen.add(key);if(!t.account)unassigned++;
 }
 const missing=life.mealPlans.filter(p=>p.mealId!=null&&!mealById(p.mealId)).length;
 return '<div class="inline">'+hubBtn(duplicates+' possible duplicate transactions',"financeTab='transactions';go('finance')")+hubBtn(unassigned+' unassigned transactions',"financeTab='transactions';go('finance')")+hubBtn(missing+' missing meal links',"nutritionTab='planner';go('nutrition')")+'</div>';
}
function hubCopy(){
 const ks=lifeWeek(),s=shoppingCalc(ks[0],ks[6]);
 const lines=[...s.items.filter(x=>!life.shoppingChecks.some(c=>c.week===ks[0]&&c.ingredient===x.i.id&&c.checked)).map(x=>x.i.name+' x '+x.packs+' packs'),...s.extras.filter(x=>!x.checked).map(x=>x.manualName+' x '+x.manualQty+' '+x.manualUnit)];
 modalFrame('Shopping list','<p class="small">Week of '+hubLabel(ks[0])+' · unchecked items</p>'+lfText('hubCopyList','Shopping list text',lines.join('\n'))+hubBtn('Copy text','hubClipboard()'));
}
async function hubClipboard(){
 const el=$('hubCopyList');el.select();
 try{await navigator.clipboard.writeText(el.value);toast('Copied')}catch{toast('Copy the selected list using your device.')}
}
function hubExport(){
 const events=hubList('Calendar').filter(x=>x.date&&x.status!=='Completed');
 if(!events.length)return toast('Add a calendar event first.');
 const compact=d=>d.replaceAll('-',''),stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//PeshPlan//Life//EN'];
 for(const x of events){
  const title=x.name.replace(/[\\,;]/g,c=>'\\'+c).replace(/[\r\n]/g,' ');
  lines.push('BEGIN:VEVENT','UID:'+x.id+'@peshplan','DTSTAMP:'+stamp,'SUMMARY:'+title,x.time?'DTSTART:'+compact(x.date)+'T'+x.time.replace(':','')+'00':'DTSTART;VALUE=DATE:'+compact(x.date));
  if(x.repeat!=='Once')lines.push('RRULE:FREQ='+x.repeat.toUpperCase());
  lines.push('END:VEVENT');
 }
 lines.push('END:VCALENDAR','');
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}));
 a.href=url;a.download='PeshPlan-events.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function hubVoice(){
 journalOpen();
 const input=$('journal-note'),Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!input)return;
 const note=document.createElement('p');note.className='small';note.setAttribute('role','status');
 input.before(note);
 if(!Speech){note.textContent='Use your keyboard microphone to dictate a reflection. Review it before saving.';input.focus();return}
 note.textContent='Your browser may send speech to its recognition service. Review your reflection before saving.';
 const start=document.createElement('button');start.type='button';start.className='secondary';start.textContent='Start dictation';input.before(start);
 start.onclick=()=>{
  try{
   const speech=new Speech();speech.lang='en-GB';speech.continuous=false;
   speech.onresult=e=>{if(input.isConnected){input.value=[input.value.trim(),e.results[0][0].transcript].filter(Boolean).join(' ');note.textContent='Review your reflection before saving.'}};
   speech.onend=()=>{start.disabled=false;if(note.textContent==='Listening…')note.textContent='Dictation stopped.'};
   speech.onerror=()=>note.textContent='Dictation unavailable. You can still type or use your keyboard microphone.';
   speech.start();start.disabled=true;note.textContent='Listening…';
   const observer=new MutationObserver(()=>{if(!input.isConnected||$('modalback').hidden){speech.abort();observer.disconnect()}});
   observer.observe($('modalback'),{attributes:true,childList:true,subtree:true});
   speech.addEventListener('end',()=>observer.disconnect(),{once:true});
  }catch{note.textContent='Dictation unavailable. Try your keyboard microphone.'}
 };
}
function hubSuggestions(){
 const now=dbDate(),notices=hubAttention(),rows=[];
 if(notices.length)rows.push(overviewLink('calendar','Review reminders',notices[0].label+' · '+notices[0].detail,"go('notifications')"));
 const week=lifeWeek(now),planned=new Set(sharedMealPlans(now,week[6]).map(x=>x.date)),gap=week.find(d=>d>=now&&!planned.has(d));
 if(gap)rows.push(overviewLink('food','Plan a meal','No meals planned for '+hubLabel(gap),"selected='"+gap+"';nutritionTab='planner';go('nutrition')"));
 const budget=life.budgets.find(b=>lifeSum(life.transactions.filter(t=>t.kind==='expense'&&t.date>=lifeMonthStart(now)&&t.date<=now&&t.category===b.category),t=>t.amount)>b.amount);
 if(budget)rows.push(overviewLink('wallet','Review spending',budget.category+' is over its monthly limit',"selected=dbDate();financeTab='budgets';go('finance')"));
 return rows.length?lifePanel('Suggested next steps','Based on this week’s plans and this month’s records.','<div class="quickchoices">'+rows.join('')+'</div>'):'';
}
