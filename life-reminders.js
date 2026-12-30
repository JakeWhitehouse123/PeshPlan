/* Preview recurring goals without writing days merely to display reminders. */
const alertPref='peshplan-device-alerts-v1',alertHistory='peshplan-sent-v1';
let alertList=[],alertDraft=null,alertBusy=false;
function alertDay(date){
 const d=dbClone(days[date]||{goals:[],items:[]});
 populateGoals(date,d);
 return d;
}
function alertEntries(date){
 const d=alertDay(date),plans=sharedMealPlans(date,date),rows=[];
 for(const g of d.goals){
  if(g.done||plans.some(p=>p.legacyGoalId===g.id))continue;
  rows.push({kind:'goal',date,id:g.id,name:g.name,time:g.time||'',mins:g.plannedMins,linked:!!(g.routineItem!=null||g.groupInstance!=null||g.aiActionKey||d.items.some(r=>r.goalId===g.id))});
 }
 for(const r of d.items)if(!r.done&&['Activity','Exercise'].includes(r.kind)&&!d.goals.some(g=>!g.done&&matches(r,g.link))){
  rows.push({kind:'activity',date,id:r.id,name:r.name,time:r.time||'',mins:r.mins,linked:true});
 }
 for(const p of plans)if(!plannedDone(p))rows.push({kind:'meal',date,id:p.id,name:sharedMealTitle(p),time:p.time||'',slot:p.slot});
 return rows.sort((a,b)=>(a.time||'99:99').localeCompare(b.time||'99:99'));
}
function alertNow(){const d=new Date();return d.getHours()*60+d.getMinutes()}
function alertMissed(row,date,now){return row.date<date||row.date===date&&minuteOf(row.time)!=null&&minuteOf(row.time)<now}
function alertBills(date){return finOccurrences(date,date).filter(x=>!x.paid)}
function alertCount(){
 const date=dbDate(),now=alertNow();
 return alertEntries(date).filter(r=>alertMissed(r,date,now)).length+alertBills(date).length+hubAttention().length;
}
function alertBadge(){
 const n=alertCount();
 return n?'<span class="alert-count">'+(n>9?'9+':n)+'</span>':'';
}
function alertBell(){
 return '<button class="iconbtn alert-bell" aria-label="Notifications" title="Notifications" onclick="go(\'notifications\')"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3zM10 21h4"/></svg><span id="alertBadge">'+alertBadge()+'</span></button>';
}
function briefing(date,rows,bills,now){
 const next=rows.find(r=>minuteOf(r.time)!=null&&minuteOf(r.time)>=now);
 const late=rows.filter(r=>alertMissed(r,date,now)).length;
 const greeting=now<720?'Good morning':now<1080?'Good afternoon':'Good evening';
 const summary=[next?'Next at '+next.time+' · '+next.name:rows.length?'No more timed plans today':'No outstanding plans today'];
 if(late)summary.push(late+' past due');
 if(bills.length)summary.push(bills.length+' scheduled payments to review');
 return '<button class="alert-brief" onclick="go(\'notifications\')">'+ic('calendar')+'<span><b>'+greeting+'</b><small>'+esc(summary.join(' · '))+'</small></span>'+ic('right')+'</button>';
}
function dailyBriefing(){const date=dbDate();if(selected!==date)return '';
 const events=organiser.filter(x=>x.kind==='Calendar'&&hubDue(x,date,date).length);
 return briefing(date,[...alertEntries(date),...events].sort((a,b)=>(a.time||'99').localeCompare(b.time||'99')),alertBills(date),alertNow())}
function showAlertDay(i){
 const r=alertList[i];if(!r)return;
 selected=r.date;
 if(r.kind==='meal'){nutritionTab='planner';go('nutrition')}else go('today');
}
function alertRow(r){
 const i=alertList.push(r)-1;
 const detail=[r.date!==dbDate()?fmt(r.date,{day:'numeric',month:'short'}):'',r.time||r.slot||'Any time',r.kind==='meal'?'Meal':r.kind==='goal'?'Goal':'Activity'].filter(Boolean).join(' · ');
 return '<div class="alert-row"><button class="alert-open" onclick="showAlertDay('+i+')"><b>'+esc(r.name)+'</b><small>'+esc(detail)+'</small></button>'+
 (r.kind==='meal'?button('Meal planner','showAlertDay('+i+')','','secondary'):button('Reschedule','alertMove('+i+')','','secondary'))+'</div>';
}
function alertPanel(title,sub,rows){return rows.length?lifePanel(title,sub,rows.map(alertRow).join('')):''}
function notificationsPage(){
 const date=dbDate(),now=alertNow(),rows=alertEntries(date),missed=rows.filter(r=>alertMissed(r,date,now)),upcoming=rows.filter(r=>!missed.includes(r));
 const older=[];
 for(let n=1;n<=7;n++){
  const key=add(date,-n);
  if(days[key]?.goals?.length)older.push(...alertEntries(key).filter(r=>r.kind==='goal'&&!r.linked));
 }
 alertList=[];
 const bills=alertBills(date);
 return heading('Notifications',titleDate(date),button('Today',"selected=dbDate();go('today')",'calendar','secondary'))+
 '<div class="stack">'+hubNotices()+alertPanel('Past due','Unfinished plans from today',missed)+
 (bills.length?lifePanel('Due today','Bills and income waiting to be recorded',finDueRows(date,date)):'')+
 alertPanel('Still to do','Today’s remaining plans',upcoming)+
 (!rows.length&&!bills.length&&!hubAttention().length?lifePanel('All clear','No outstanding plans or payments today.',''):'')+
 alertPanel('Earlier goals','Unfinished standalone goals from the past seven days',older)+
 lifePanel('Device reminders','While PeshPlan is running, get a briefing at 08:00 and alerts five minutes before and at each timed plan. Alerts may pause when the app is closed or asleep. Times follow this device.', '<div id="alertSettings">'+alertControls()+'</div>')+'</div>';
}
function alertFree(date,row){
 const d=alertDay(date);
 return [...organiser.filter(x=>x.time&&hubDue(x,date,date).length),...d.goals.map(g=>({kind:'goal',id:g.id,time:g.time,mins:g.plannedMins})),...d.items.map(r=>({...r,kind:'activity'})),...sharedMealPlans(date,date).map(p=>({...p,kind:'meal'}))]
 .filter(x=>!(date===row.date&&x.kind===row.kind&&x.id===row.id)&&minuteOf(x.time)!=null);
}
function alertDuration(n){return Math.max(1,Number(n)||30)}
function alertFits(start,length,events){
 return start+length<=1440&&events.every(x=>minuteOf(x.time)>=start+length||minuteOf(x.time)+alertDuration(x.mins)<=start);
}
function alertSuggest(){
 const date=$('moveDate').value,row=alertDraft;
 if(!aiValidDate(date))return;
 const occupied=alertFree(date,row),duration=alertDuration(row.mins);
 let start=date===dbDate()?Math.max(480,Math.ceil((alertNow()+1)/15)*15):480;
 while(start+duration<=1320&&!alertFits(start,duration,occupied))start+=15;
 $('moveTime').value=start+duration<=1320?minuteClock(start):'';
 $('moveHint').textContent=$('moveTime').value?'Suggested free time based on your plans.':'No free slot before 22:00. Choose another time or day.';
}
function alertMove(i){
 const r=alertList[i];if(!r||r.kind==='meal')return;
 alertDraft={...r};
 modalFrame('Reschedule','<form onsubmit="event.preventDefault();alertSaveMove()"><h3>'+esc(r.name)+'</h3><p class="small">'+esc(r.date+' '+r.time)+(r.linked?' · Only this occurrence can change time.':'')+'</p>'+
 lfInput('moveDate','New date',dbDate(),'date','required min="'+dbDate()+'" onchange="alertSuggest()" '+(r.linked?'disabled':''))+
 lfInput('moveTime','New time','','time','required')+'<p class="small" id="moveHint" role="status"></p><p class="small">Allowing '+alertDuration(r.mins)+' minutes. Plans without a duration use 30 minutes.</p><button class="primary">Save new time</button></form>');
 alertSuggest();
}
function alertSaveMove(){
 const row=alertDraft,date=$('moveDate').value,time=$('moveTime').value,start=minuteOf(time);
 const warn=s=>$('moveHint').textContent=s;
 if(!row||!aiValidDate(date)||date<dbDate()||start==null||date===dbDate()&&start<=alertNow()||row.linked&&date!==row.date)return warn('Choose a future time on a valid day.');
 const current=alertEntries(row.date).find(x=>x.kind===row.kind&&x.id===row.id);
 if(!current||!equal(current,row)||dbConflict)return warn('This plan changed. Close and refresh before moving it.');
 if(!alertFits(start,alertDuration(row.mins),alertFree(date,row)))return warn('That time overlaps another plan or extends past midnight. Choose a different time.');
 const key=row.kind==='goal'?'goals':'items';
 const dest=alertDay(date);
 if(date!==row.date&&(dest[key].some(x=>x.id===row.id)||dest.items.some(r=>r.done&&matches(r,alertDay(row.date).goals.find(g=>g.id===row.id)?.link))))return warn('This day already has a matching record. Choose another day.');
 syncGoals(row.date);
 const source=days[row.date][key],record=source.find(x=>x.id===row.id);
 if(!record||record.done)return warn('This plan is no longer available.');
 if(date!==row.date){source.splice(source.indexOf(record),1);dailyFor(date)[key].push(record)}
 record.time=time;
 if(record.routineItem!=null)record.occurrenceTime=time;
 selected=date;alertDraft=null;closeModal();go('today');toast('Rescheduled for '+date+' at '+time);
}
function alertEnabled(){return dbRead(alertPref,false)===true&&window.Notification?.permission==='granted'}
function alertControls(){
 if(!window.Notification||!navigator.serviceWorker||!window.ServiceWorkerRegistration?.prototype.showNotification)return '<p class="small">Device alerts unavailable here. You can still check this list.</p>';
 if(Notification.permission==='denied')return '<p class="small">Notifications are blocked. Allow them in your browser settings to enable device alerts.</p>';
 return button(alertEnabled()?'Turn off reminders':'Enable reminders','alertToggle()','','secondary')+'<p class="small">Only on this device. Lock screen alerts omit names and amounts.</p>';
}
async function alertToggle(){
 try{
  const enable=!alertEnabled();
  if(enable&&await Notification.requestPermission()!=='granted'){toast('Notification permission was not granted.');return}
  localStorage.setItem(alertPref,JSON.stringify(enable));
  toast(enable?'Reminders enabled on this device':'Reminders off');
  if(enable)alertTick();
 }catch{toast('Unable to update reminders on this device.')}
 finally{if($('alertSettings'))$('alertSettings').innerHTML=alertControls()}
}
function alertEvents(date,now){
 const out=[];
 if(now===480)out.push({key:date+'-brief',body:'Your morning briefing is ready.'});
 for(const offset of [0,5]){
  const target=now+offset,dayKey=target>=1440?add(date,1):date,time=minuteClock(target%1440);
  for(const item of organiser)if(item.time===time&&hubDue(item,dayKey,dayKey).length)out.push({key:[dayKey,'event',item.id,time,offset].join('-'),body:offset?'An event starts in five minutes.':'An event starts now.'});
  for(const row of alertEntries(dayKey))if(row.time===time)out.push({key:[dayKey,row.kind,row.id,time,offset].join('-'),body:offset?'A plan starts in five minutes.':'A plan starts now.'});
 }
 return out;
}
async function alertTick(){
 if(!dbReady||$('app').hidden||alertBusy)return;
 const badge=$('alertBadge');if(badge)badge.innerHTML=alertBadge();
 if(hubMode()!=='Normal'||!alertEnabled()||!navigator.serviceWorker)return;
 alertBusy=true;
 try{
  const date=dbDate(),now=alertNow(),events=alertEvents(date,now);
  if(!events.length)return;
  const reg=await navigator.serviceWorker.getRegistration();
  if(!reg?.active||!dbReady||!alertEnabled())return;
  const stored=dbRead(alertHistory,{}),sent=stored.date===date&&Array.isArray(stored.sent)?stored.sent:[];
  const pending=events.filter(x=>!sent.includes(x.key));
  if(!pending.length)return;
  const body=[...new Set(pending.map(x=>x.body))].join(' ');
  await reg.showNotification('PeshPlan',{body,tag:'peshplan-'+date+'-'+now,icon:'./cat-icon-192.webp',data:{notifications:true}});
  localStorage.setItem(alertHistory,JSON.stringify({date,sent:sent.concat(pending.map(x=>x.key))}));
 }catch{toast('Could not show device alerts. Check notification settings.')}
 finally{alertBusy=false}
}
function alertRefresh(){
 if(!dbReady||$('app').hidden)return;
 if($('modalback').hidden){
  if(page==='notifications')render();
  else if(page==='today'&&$('briefing'))$('briefing').innerHTML=dailyBriefing();
 }
 alertTick();
}
setInterval(alertRefresh,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)alertRefresh()});
navigator.serviceWorker?.addEventListener('message',e=>{
 if(e.data?.openAlerts&&dbReady&&$('modalback').hidden)go('notifications');
});
