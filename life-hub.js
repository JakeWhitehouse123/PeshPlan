/* Extra records travel alongside the daybook. No assistant or account access required. */
let organiser=[],hubRange='Month',hubUndo=null,hubQuery='',hubDrag=null;
const hubPrefs=()=>dbRead('pesh-hub-view',{})||{};
function hubSet(name,value){try{localStorage.setItem('pesh-hub-view',JSON.stringify({...hubPrefs(),[name]:value}));render()}catch{toast('Device storage unavailable')}}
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
 const removed=organiser.filter(x=>x.kind==='Home'&&!hubUndo.before.some(y=>y.id===x.id));
 if(removed.some(job=>life.transactions.some(t=>t.projectId===job.id)))return toast('Unlink the related transactions before undoing this project.');
 organiser=hubUndo.before;hubUndo=null;render();toast('Change undone');
}
function hubPut(x){hubCommit([...organiser.filter(a=>a.id!==x.id),x])}
function hubDelete(id){
 if(organiser.some(x=>x.projectId===id)||life.transactions.some(t=>t.projectId===id))return toast('Unlink the related inventory items and transactions before deleting this project.');
 if(organiser.some(x=>x.pieces?.includes(id)))return toast('Remove this item from its outfits first.');
 if(confirm('Delete this entry? Linked transactions stay in Finance.'))hubCommit(organiser.filter(x=>x.id!==id))
}
const hubFields={
 Calendar:['date','time','type','repeat'],Home:['room','type','status','estimate','cost','date','repeat','measure','colour','url','photo'],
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
  if(k==='type'&&kind==='Home'){fields+=lfSelect('hubtype','Job type',[['Renovation','Renovation'],['Maintenance','Maintenance']],houseMaintenance(x)?'Maintenance':'Renovation');continue}
  if(k==='date')label=({Home:'Due / maintenance date',Inventory:'Expiry date',Wishlist:'Target date',Outfits:'Plan to wear on'})[kind]||label;
  const v=x[k]??'',number=t==='number'||t==='money';
  fields+=Array.isArray(t)?lfSelect('hub'+k,label,t.map(n=>[n,n]),v):
    lfInput('hub'+k,label,t==='money'&&v!==''?v/100:v,number?'number':t,
      (number?'min="0" max="99999999" step="'+(k==='wears'?'1':'0.01')+'"':'maxlength="600"')+
      (k==='date'&&kind==='Calendar'||['qty','min'].includes(k)?' required':''));
 }
 if(kind==='Inventory')fields+=houseLinkField('hubProject',x.projectId);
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
 if(kind==='Home'&&page==='home'&&['Home','Maintenance'].includes(homeTab))homeTab=houseMaintenance(x)?'Maintenance':'Home';
 if(kind==='Home'&&page==='home'&&homeTab==='Rooms'&&roomFilter)roomFilter=houseRoom(x);
 if(x.kind==='Inventory'){if(x.qty<0)return;x.projectId=Number($('hubProject')?.value)||null}
 if(kind==='Calendar'&&page==='calendar'){selected=x.date;hubFilter='All'}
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
 finTransaction();if(x.kind==='Home'&&$('ftProject'))$('ftProject').value=id;$('ftDescription').value=x.name;$('ftCategory').value=x.kind==='Wardrobe'?'Clothing':'Home & garden';
 $('ftAmount').value=(x.cost||x.estimate)?(x.cost||x.estimate)/100:'';
}
function hubCard(x){
 const low=x.kind==='Inventory'&&x.qty<=x.min,expiry=x.kind==='Inventory'&&x.date&&x.date<=add(dbDate(),3);
 const bits=[x.projectId&&hubFind(x.projectId)?.name,x.room,x.group,x.type,x.status,x.colour,x.measure,x.date&&hubLabel(x.date),x.time,x.repeat!=='Once'&&x.repeat,
 x.kind==='Inventory'&&x.qty+' '+x.unit,low&&'Low stock',expiry&&(x.date<dbDate()?'Expired':'Expires soon'),
 x.kind==='Wardrobe'&&(x.wears||0)+' wears',x.wears>0&&x.cost&&money(Math.round(x.cost/x.wears))+' per wear',
 x.pieces?.map(id=>hubFind(id)?.name).filter(Boolean).join(', '),x.estimate!==''&&x.estimate!=null&&money(x.estimate)+' estimated',
 x.cost!==''&&x.cost!=null&&money(x.cost)+' actual',x.lastDone&&'Last done '+hubLabel(x.lastDone)].filter(Boolean);
 const action=(label,fn)=>hubBtn(label,fn+'('+x.id+')');
 return '<article class="hub-card"><div><div class="eyebrow">'+esc((x.star?'★ Pinned · ':'')+x.kind)+'</div><h3>'+esc(x.name)+'</h3><div class="hub-tags">'+bits.map(b=>'<span class="'+(['Low stock','Expired','Expires soon'].includes(b)?'hub-warn':'')+'">'+esc(b)+'</span>').join('')+'</div>'+
 (x.notes?'<details><summary>Notes</summary><p class="small">'+esc(x.notes)+'</p></details>':'')+'</div><div class="inline">'+
 button('Edit',"hubEdit('"+x.kind+"',"+x.id+")",'','secondary')+
 action(x.star?'Unpin':'Pin','hubPin')+
 (x.kind==='Home'?action('Project links','houseLinks'):'')+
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
 return lifePanel(k,intro[k],'<div class="hub-between"><strong>'+rows.length+' '+(rows.length===1?'entry':'entries')+'</strong><span>'+esc(total)+'</span></div>'+
 (rows.length?'<div class="hub-cards">'+rows.map(hubCard).join('')+'</div>':'<p class="empty">'+esc(({Home:'Add your first room project or maintenance task.',Inventory:'Add supplies to track low stock and expiry dates.',Wardrobe:'Add your first piece to start tracking wears.',Outfits:'Combine wardrobe pieces into an outfit.',Wishlist:'Save a purchase with its estimated cost.'})[k])+'</p>'),
 k==='Outfits'&&!hubList('Wardrobe').length?hubBtn('Add clothes',"hubGo('Wardrobe')"):button('New entry',"hubEdit('"+k+"')"));
}
function hubDayRows(start,end){
 const map=new Map(),push=(d,x)=>{if(!map.has(d))map.set(d,[]);map.get(d).push(x)};
 for(const x of organiser)for(const d of hubDue(x,start,end))push(d,{name:x.name,kind:x.kind,time:x.time,x});
 for(const x of hubList('Calendar'))if(x.status==='Completed'&&x.date>=start&&x.date<=end)push(x.date,{name:x.name,kind:x.kind,time:x.time,x,done:true});
 for(const {b,date,paid} of finOccurrences(start,end))push(date,{name:b.name+' · '+money(b.amount),kind:paid?'Recorded':'Finance'});
 for(const p of sharedMealPlans(start,end))push(p.date,{name:sharedMealTitle(p),kind:'Meal',time:p.time,done:plannedDone(p)});
 if(hubRange!=='Year')for(let d=start;d<=end;d=add(d,1)){
  const data=alertDay(d);
  for(const g of data.goals)if(!g.aiActionKey||!sharedLegacyGoalPlan(d,g.id))push(d,{name:g.name,time:g.time,kind:'Goal',done:g.done});
  for(const r of data.items)if(r.kind!=='Meal'&&!data.goals.some(g=>g.goalRecordId===r.id))push(d,{name:r.name,time:r.time,kind:r.kind,done:r.done});
 }
 return map;
}
let hubFilter='All';
function hubSelect(d){
 selected=d;render();
 const cell=document.querySelector('.hub-date[aria-pressed="true"]');
 cell?.focus({preventScroll:true});
}
function hubShift(n){
 if(hubRange==='Month'||hubRange==='Year'){
  const m=lifeMonthAdd(selected,n*(hubRange==='Year'?12:1));
  selected=lifeMonth(m)+'-'+String(Math.min(Number(selected.slice(-2)),Number(lifeMonthEnd(m).slice(-2)))).padStart(2,'0');
 }else selected=add(selected,n*(hubRange==='Week'?7:1));
 render();
}
function hubDrop(e,d){
 e.preventDefault();const x=hubFind(hubDrag);hubDrag=null;
 if(x?.kind==='Calendar'&&x.repeat==='Once'&&x.date!==d&&confirm('Move '+x.name+' to '+hubLabel(d)+'?')){
  selected=d;hubPut({...x,date:d});
 }
}
function hubCategory(e){
 if(e.kind==='Finance'||e.kind==='Recorded')return 'Money';
 if(e.kind==='Meal')return 'Meals';
 return e.x?e.kind==='Calendar'?'Events':'Household':'Activities';
}
function hubAgendaEntry(e){
 const x=e.x,cat=hubCategory(e);
 const action=x?"hubEdit('"+x.kind+"',"+x.id+")":cat==='Meals'?"nutritionTab='planner';go('nutrition')":cat==='Money'?"financeTab='recurring';go('finance')":"go('today')";
 const drag=x?.kind==='Calendar'&&x.repeat==='Once'?' draggable="true" ondragstart="hubDrag='+x.id+'" ondragend="hubDrag=null"':'';
 const type=x?.type||e.kind;
 const meta=[x?.star?'★ Pinned':'',type,x?.room||x?.group,x?.repeat&&x.repeat!=='Once'?x.repeat:'',e.done?'Completed':''].filter(Boolean);
 return '<div class="hub-line" data-hue="'+cat+'">'+
  '<button class="hub-event"'+drag+' onclick="'+action+'"><span class="hub-time">'+esc(e.time||'Anytime')+'</span>'+
  '<span class="hub-detail"><strong>'+esc(e.name)+'</strong><small>'+esc(meta.join(' · '))+'</small></span>'+ic('right')+'</button>'+
  (x?.kind==='Calendar'&&hubRange==='Day'?hubBtn(x.star?'Unpin':'Pin','hubPin('+x.id+')'):'')+
  (x&&['Home','Calendar'].includes(x.kind)&&x.status!=='Completed'&&x.date===selected?'<button class="hub-finish" aria-label="Complete '+esc(e.name)+'" title="Complete" onclick="hubComplete('+x.id+')">'+ic('check')+'</button>':'')+
  '</div>';
}
function hubAgenda(events){
 const groups=[['Any time',[]],['Morning',[]],['Afternoon',[]],['Evening',[]]];
 for(const e of events)groups[!e.time?0:e.time<'12:00'?1:e.time<'18:00'?2:3][1].push(e);
 return '<section class="panel hub-agenda" aria-label="Selected day"><div class="hub-between"><div aria-live="polite"><div class="eyebrow">'+esc(fmt(selected,{weekday:'long'}))+'</div><h2>'+esc(hubLabel(selected))+'</h2></div><span class="hub-sum">'+events.length+' '+(events.length===1?'entry':'entries')+'</span></div>'+
 (events.length?groups.filter(g=>g[1].length).map(([label,items])=>'<section class="hub-period"><h3>'+label+'</h3>'+items.map(hubAgendaEntry).join('')+'</section>').join(''):
 '<p class="empty">'+(hubFilter==='All'?'Nothing planned for this date.':'No matching entries. '+hubBtn('Show all',"hubFilter='All';render()"))+'</p>')+
 '<div class="hub-end">'+hubBtn('Open day',"go('today')")+hubBtn('Add event',"hubEdit('Calendar')")+'</div></section>';
}
function hubCalendar(){
 const yr=selected.slice(0,4),month=hubRange==='Month',year=hubRange==='Year',week=hubRange==='Week';
 const start=year?yr+'-01-01':month?lifeMonthStart(selected):week?lifeWeek()[0]:selected;
 const end=year?yr+'-12-31':month?lifeMonthEnd(selected):week?add(start,6):start;
 const range=year?yr:month?fmt(start,{month:'long',year:'numeric'}):week?fmt(start,{day:'numeric',month:'short'})+' – '+hubLabel(end):hubLabel(start);
 const controls='<div class="hub-toolbar"><div class="hub-segments" role="group" aria-label="Calendar view">'+['Day','Week','Month','Year'].map(k=>'<button aria-pressed="'+(k===hubRange)+'" onclick="hubRange=\''+k+'\';render()">'+k+'</button>').join('')+'</div>'+
 (year?'':'<select aria-label="Filter calendar" onchange="hubFilter=this.value;render()">'+lifeOptions(['All','Events','Activities','Meals','Money','Household'].map(k=>[k,k==='All'?'All entries':k]),hubFilter)+'</select>')+
 button('New event',"hubEdit('Calendar')")+'</div>';
 const bar='<div class="hub-navigation"><button aria-label="Previous '+hubRange.toLowerCase()+'" onclick="hubShift(-1)">'+ic('left')+'</button><h2>'+esc(range)+'</h2><button aria-label="Next '+hubRange.toLowerCase()+'" onclick="hubShift(1)">'+ic('right')+'</button>'+hubBtn('Today','hubSelect(dbDate())')+'</div>';
 if(year){
  return controls+'<section class="panel">'+bar+'<div class="hub-year">'+Array.from({length:12},(_,i)=>{
   const m=lifeMonthAdd(start,i),out=finOccurrences(m,lifeMonthEnd(m)).filter(a=>a.b.kind==='expense');
   const count=organiser.reduce((s,x)=>s+hubDue(x,m,lifeMonthEnd(m)).length,0);
   return '<button onclick="selected=\''+m+'\';hubRange=\'Month\';hubFilter=\'All\';render()"><b>'+fmt(m,{month:'long'})+'</b><small>'+count+' household entries</small><strong>'+money(lifeSum(out,a=>a.b.amount))+'</strong></button>';
  }).join('')+'</div><p class="small">Amounts include all scheduled expenses, including paid bills.</p></section>';
 }
 const rows=hubDayRows(start,end);
 const events=d=>(rows.get(d)||[]).filter(e=>hubFilter==='All'||hubCategory(e)===hubFilter).sort((a,b)=>(a.time||'').localeCompare(b.time||''));
 const agenda=hubAgenda(events(selected));
 if(!month&&!week)return controls+'<div class="hub-day">'+bar+agenda+'</div>';
 let grid='<div class="hub-grid '+(week?'hub-week':'hub-month')+'">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(n=>'<span class="hub-weekday">'+n+'</span>').join('')+'<span></span>'.repeat((dayDate(start).getDay()+6)%7);
 for(let d=start;d<=end;d=add(d,1)){
  const entries=events(d);
  const count=entries.length;
  grid+='<button type="button" class="hub-date" aria-label="'+hubLabel(d)+', '+count+' entries" aria-pressed="'+(selected===d)+'" '+(d===dbDate()?'aria-current="date" ':'')+'onclick="hubSelect(\''+d+'\')" ondragover="event.preventDefault()" ondrop="hubDrop(event,\''+d+'\')">'+
   '<span class="hub-daynum">'+Number(d.slice(-2))+'</span>'+
   (count?'<span class="hub-count">'+count+'</span>':'')+
   '<span class="hub-marks">'+[...new Set(entries.map(hubCategory))].slice(0,3).map(cat=>'<i data-hue="'+cat+'"></i>').join('')+'</span>'+
   (month?entries.slice(0,2).map(e=>'<span class="hub-preview" data-hue="'+hubCategory(e)+'">'+esc((e.time?e.time+' ':'')+e.name)+'</span>').join(''):'')+'</button>';
 }
 return controls+'<div class="hub-layout '+(week?'hub-compact':'')+'"><section class="panel hub-picker">'+bar+grid+'</div>'+
 '<p class="small hub-hint">Select a date for its agenda. Drag a one-off event from the agenda to another date.</p></section>'+agenda+'</div>';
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
 return lifePanel('Search & favourites','Search household entries, day records, meals and transactions. Showing up to 60 results.',
 lfInput('hubQuery','Search',hubQuery,'search',"oninput=\"hubQuery=this.value;$('hubResults').innerHTML=hubSearchResults()\"")+
 '<div class="stack" id="hubResults">'+hubSearchResults()+'</div>');
}
let homeTab='Overview',roomFilter=null;
const houseTabs=[['Overview','Overview'],['Rooms','Rooms'],['Home','Renovations'],['Maintenance','Maintenance'],['Inventory','Inventory'],['Wardrobe','Wardrobe']];
function hubUndoButton(){
 return hubUndo&&equal(hubUndo.after,organiser)?hubBtn('Undo last change','hubBack()'):'';
}
function hubGo(tab){
 hubFilter='All';
 if(tab==='Wishlist'){financeTab='wishlist';go('finance');return}
 if(tab==='Options'||tab==='Search'||tab==='Insights'||tab==='Calendar'){go(tab.toLowerCase());return}
 homeTab=tab;roomFilter=null;go('home');
}
const houseRoom=x=>x.room?.trim()||'Unassigned';
const houseMaintenance=x=>x.type==='Maintenance'||(!x.type&&x.repeat&&x.repeat!=='Once');
function houseRooms(){
 return [...new Set(hubList('Home').map(houseRoom))].sort((a,b)=>a.localeCompare(b));
}
function houseOpenRoom(i){roomFilter=houseRooms()[i]??null;homeTab='Rooms';go('home')}
function houseNew(){
 hubEdit('Home');
 if(roomFilter&&roomFilter!=='Unassigned')$('hubroom').value=roomFilter;
 if(homeTab==='Maintenance')$('hubtype').value='Maintenance';
}
function houseStats(rows){
 const open=rows.filter(x=>x.status!=='Completed'),now=dbDate(),through=add(now,6);
 const due=open.filter(x=>x.date&&x.date<=through);
 return '<div class="house-stats">'+lifeStat('Estimated cost',money(hubTotal(rows,'estimate')),'Across '+rows.length+' jobs')+lifeStat('Actual cost',money(hubTotal(rows,'cost')),'As entered on jobs')+lifeStat('Outstanding',open.length,due.length+' due within 7 days or overdue')+'</div>';
}
function houseProgress(){
 const all=hubList('Home'),done=all.filter(x=>x.status==='Completed').length;
 return lifePanel('Home projects',done+' of '+all.length+' jobs complete',lifeBar(done,all.length)+
 '<p class="small">'+money(hubTotal(all,'cost'))+' actual · '+money(hubTotal(all,'estimate'))+' estimated</p>',hubBtn('View projects',"hubGo('Home')"));
}
function houseRoomGrid(){
 const rooms=houseRooms();
 return lifePanel('Rooms','Grouped by the room on each job.',rooms.length?'<div class="house-rooms">'+rooms.map((room,i)=>{
  const jobs=hubList('Home').filter(x=>houseRoom(x)===room);
  const colours=[...new Set(jobs.map(x=>x.colour).filter(Boolean))];
  return '<button onclick="houseOpenRoom('+i+')">'+ic('home')+'<strong>'+esc(room)+'</strong><span>'+esc(colours.join(' · ')||'No finish specified')+'</span><small>'+jobs.filter(x=>x.status!=='Completed').length+' open · '+money(hubTotal(jobs,'cost'))+' spent</small></button>';
 }).join('')+'</div>':'<p class="empty">Add a project and enter its room to start.</p>',button('New project','houseNew()'));
}
function houseOverview(){
 const jobs=hubList('Home'),next=jobs.filter(x=>x.date&&x.status!=='Completed').sort((a,b)=>a.date.localeCompare(b.date));
 const low=hubList('Inventory').filter(x=>x.qty<=x.min).length;
 return houseStats(jobs)+houseRoomGrid()+'<div class="house-pair">'+lifePanel('Upcoming & overdue','Earliest due dates first',next.length?'<div class="quickchoices">'+next.slice(0,5).map(x=>overviewLink('calendar',x.name,houseRoom(x)+' · '+hubLabel(x.date),"houseDate("+x.id+")")).join('')+'</div>':'<p class="empty">No outstanding jobs with dates.</p>',hubBtn('Calendar',"hubGo('Calendar')"))+
 lifePanel('Household','Supplies, clothing and costs','<div class="quickchoices">'+overviewLink('book','Inventory',low+' low on stock',"hubGo('Inventory')")+overviewLink('library','Wardrobe',hubList('Wardrobe').length+' pieces · '+hubList('Outfits').length+' outfits',"hubGo('Wardrobe')")+overviewLink('wallet','Monthly budgets','Review home and garden spending',"financeTab='budgets';go('finance')")+overviewLink('chart','Progress','Review completed jobs and cost totals',"go('insights')")+'</div>')+'</div>';
}
function houseDate(id){
 const job=hubFind(id);if(!job?.date)return;
 selected=job.date;hubRange='Day';hubGo('Calendar');
}
function housePage(){
 const wear=['Wardrobe','Outfits'].includes(homeTab);
 const tabs=activityLocalTabs(houseTabs,wear?'Wardrobe':homeTab,k=>"hubGo('"+k+"')",'Home sections');
 let body='';
 if(homeTab==='Overview')body=houseOverview();
 else if(homeTab==='Rooms'&&!roomFilter)body=houseRoomGrid();
 else if(['Rooms','Home','Maintenance'].includes(homeTab)){
  const rows=hubList('Home').filter(x=>homeTab==='Rooms'?houseRoom(x)===roomFilter:houseMaintenance(x)===(homeTab==='Maintenance')).sort((a,b)=>Number(!!b.star)-Number(!!a.star)||(a.date||'9999').localeCompare(b.date||'9999'));
  const title=homeTab==='Rooms'?roomFilter:homeTab==='Home'?'Renovations':'Maintenance';
  body=(roomFilter?hubBtn('All rooms',"hubGo('Rooms')"):'')+houseStats(rows)+lifePanel(title,'Project costs are separate from bank transactions.',
   rows.length?'<div class="hub-cards">'+rows.map(hubCard).join('')+'</div>':'<p class="empty">Add a job to track its date, costs and details.</p>',button('New entry','houseNew()'));
 }else body=(wear?activityLocalTabs([['Wardrobe','Clothes'],['Outfits','Outfits']],homeTab,k=>"hubGo('"+k+"')",'Wardrobe sections'):'')+hubCollection(homeTab);
 return heading('Home','Rooms, projects and household essentials.',hubUndoButton())+tabs+'<div class="hub-content">'+body+'</div>';
}
function hubAttention(){
 const now=dbDate(),soon=add(now,3),rows=organiser.filter(x=>x.status!=='Completed'&&(x.kind==='Inventory'&&(x.qty<=x.min||x.date&&x.date<=soon)||x.date&&(hubDue(x,now,now).length||x.kind==='Home'&&x.date<now)));
 const renewals=life.recurring.filter(x=>x.renewal&&x.renewal>=now&&x.renewal<=add(now,Math.max(14,x.notice||0))&&(!x.end||x.end>=now));
 return rows.map(x=>({label:x.name,detail:x.kind==='Inventory'?x.qty+' '+x.unit+(x.date?' · expiry '+hubLabel(x.date):''):x.kind+' · '+(x.time||'Due'),action:"hubEdit('"+x.kind+"',"+x.id+")"})).concat(renewals.map(x=>({label:x.name,detail:'Renewal · '+hubLabel(x.renewal),action:"financeTab='recurring';go('finance')"})));
}
function hubNotices(){
 const rows=hubAttention();
 return rows.length?lifePanel('Household & calendar reminders','Due dates, low stock, expiry dates and renewals','<div class="quickchoices">'+rows.map(x=>overviewLink('calendar',x.label,x.detail,x.action)).join('')+'</div>'):'';
}
function hubToday(){
 const count=hubAttention().length;
 return '<div class="inline hub-short">'+(hubMode()!=='Normal'?hubBtn(hubMode()+' · alerts paused',"hubGo('Options')"):'')+hubBtn('Calendar',"hubGo('Calendar')")+hubBtn('Insights',"hubGo('Insights')")+hubBtn('Search',"hubGo('Search')")+(count?hubBtn(count+' reminders',"go('notifications')"):'')+'</div>';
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

function houseLinkField(id,value){
 const jobs=hubList('Home');
 if(!jobs.length&&!value)return '';
 const options=[['','No linked project'],...jobs.map(x=>[x.id,houseRoom(x)+' · '+x.name])];
 if(value&&!hubFind(value))options.push([value,'Unavailable project']);
 return lfSelect(id,'Home project (optional)',options,value||'');
}
function houseSupply(id){
 if(!hubFind(id))return;
 hubEdit('Inventory');$('hubProject').value=id;
}
function houseLinks(id){
 const job=hubFind(id);if(!job)return;
 const items=hubList('Inventory').filter(x=>x.projectId===id);
 const charges=life.transactions.filter(t=>t.projectId===id&&t.kind==='expense');
 const total=hubTotal(charges,'amount');
 modalFrame(esc(job.name),
 '<p class="small">'+esc(houseRoom(job))+' · '+esc(job.status||'Planned')+'</p>'+
 '<h3>Costs</h3><p>'+money(job.estimate||0)+' estimated · '+money(total)+' linked expenses</p>'+
 '<p class="small">Linked expenses are shown separately from the actual cost entered on the job.</p>'+
 '<div class="inline">'+hubBtn('Record expense','hubExpense('+id+')')+hubBtn('Monthly budgets',"closeModal();financeTab='budgets';go('finance')")+'</div>'+
 '<div class="quickchoices">'+charges.map(t=>overviewLink('wallet',t.description,hubLabel(t.date)+' · '+money(t.amount),'finTransaction('+t.id+')')).join('')+'</div>'+
 '<h3>Supplies</h3><div class="quickchoices">'+items.map(x=>overviewLink('book',x.name,x.qty+' '+x.unit+(x.qty<=x.min?' · Low stock':''),"hubEdit('Inventory',"+x.id+")")).join('')+'</div>'+
 '<div class="inline">'+hubBtn('Add supply','houseSupply('+id+')')+hubBtn('Inventory',"closeModal();hubGo('Inventory')")+'</div>'+
 '<h3>Planning & progress</h3><div class="inline">'+(job.date?hubBtn(hubLabel(job.date),'closeModal();houseDate('+id+')'):hubBtn('Set date',"hubEdit('Home',"+id+")"))+
 hubBtn('Insights',"closeModal();go('insights')")+'</div>');
}
