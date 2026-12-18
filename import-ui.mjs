import {readPDF,parseRows,duplicateState,validatePayload,faceoffPreview} from './import-parser.mjs?v=082';
const $=id=>document.getElementById(id);
const app=window.cskaApp;
let entries=[],busy=false,epoch=0,activeRun=0,libPromise=null;
const labels={ready:'Готов к импорту',duplicate:'Уже в базе',collision:'Конфликт номера матча',date_collision:'Матч этой даты уже в базе',batch_duplicate:'Повтор в пакете',batch_collision:'Конфликт внутри пакета',error:'Ошибка чтения',inserted:'Сохранён',server_error:'Ошибка сохранения',unchecked:'Не проверен'};
const stageLabel=s=>s==='regular'?'Регулярный чемпионат':'Плей-офф';
function message(s,error=false){$('importStatus').textContent=s;$('importStatus').className=error?'error':'muted'}
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function updateButtons(){
 const allowed=app.ready()&&!busy;
 if(busy)$('reload').disabled=true;else if(app.ready())$('reload').disabled=false;
 for(const id of ['importFiles','importStage','importAnalyze','importClear'])$(id).disabled=!allowed;
 $('importSave').disabled=!allowed||!entries.some(e=>['ready','server_error'].includes(e.state)&&e.selected);
 $('importStop').disabled=!busy;
 $('importFileCount').textContent=($('importFiles').files.length||0)+' PDF выбрано';
}
function duplicateCheck(existing){
 const prior=[];
 for(const e of entries){
  if(!e.payload||e.state==='inserted')continue;
  e.state=duplicateState(e.payload,existing,prior);
  if(e.state==='ready')prior.push(e.payload.match);
  else e.selected=false;
 }
}
function createTable(columns,rows){
 const wrap=el('div',undefined,'tablewrap import-detail-table'),t=el('table'),head=el('thead'),tr=el('tr');
 for(const [k,label] of columns)tr.append(el('th',label));head.append(tr);t.append(head);
 const body=el('tbody');for(const r of rows){const row=el('tr');for(const [k] of columns)row.append(el('td',app.format(k,r[k])));body.append(row)}t.append(body);wrap.append(t);return wrap;
}
function detail(p){
 const d=el('details');d.append(el('summary','Проверить все показатели'));
 d.addEventListener('toggle',()=>{if(!d.open||d.children.length>1)return;
  for(const [label,rows,first] of [['Команды',p.teams,['team','home','score','goals','shots']],['Периоды',p.periods,['team','period','goals','shots']],['Игроки',p.players,['team','number','name','position']],['Вратари',p.goalies,['team','number','name','toi_seconds']],['Вратари по периодам',p.goalie_periods,['team','number','period']]]){
   const display=rows.map(r=>Object.hasOwn(r,'faceoffs')?faceoffPreview(r):r);
   const keys=[...new Set([...first,...display.flatMap(r=>Object.keys(r))])];
   d.append(el('h3',label),createTable(keys.map(k=>[k,app.names[k]||({home:'Дома',faceoff_pct_reported:'Исходный % вбрасываний',faceoff_pct_anomaly:'Расхождение %'}[k])||k]),display));
  }
  for(const [label,raw] of [['Голы (исходный текст)',p.match.raw_goals],['Удаления (исходный текст)',p.match.raw_penalties]]){
   const rawD=el('details');rawD.append(el('summary',label),el('pre',raw,'import-raw'));d.append(rawD);
  }
 });return d;
}
function render(){
 const root=$('importRows');root.replaceChildren();
 const counts={};for(const e of entries)counts[e.state]=(counts[e.state]||0)+1;
 $('importSummary').textContent=entries.length?['Всего: '+entries.length,...Object.entries(counts).map(([k,n])=>labels[k]+': '+n)].join(' · '):'';
 for(const e of entries){
  const tr=el('tr'),select=el('input');select.type='checkbox';select.checked=!!e.selected;select.disabled=busy||!['ready','server_error'].includes(e.state);select.setAttribute('aria-label','Выбрать '+e.filename);select.onchange=()=>{e.selected=select.checked;updateButtons()};const c=el('td');c.append(select);tr.append(c);
  const m=e.payload?.match,t=e.payload?.teams.find(t=>t.team==='ЦСКА'),o=e.payload?.teams.find(t=>t.team!=='ЦСКА');
  for(const v of [e.filename,m?app.format('match_date',m.match_date):'—',m?.season??'—',m?stageLabel(m.stage):'—',m?.game_number??'—',o?.team??'—',t?t.score+' : '+o.score:'—',t?.shots??'—',o?.shots??'—'])tr.append(el('td',String(v)));
  const status=el('td');status.append(el('strong',labels[e.state]||e.state,'import-state '+e.state));
  if(e.error)status.append(el('div',e.error,'muted import-note'));for(const w of e.warnings||[])status.append(el('div',w,'muted import-note'));
  tr.append(status);root.append(tr);
  if(e.payload){const expansion=el('tr'),td=el('td');td.colSpan=11;td.append(detail(e.payload));expansion.append(td);root.append(expansion)}
 }
 $('importPreview').hidden=!entries.length;updateButtons();
}
function reset(){
 epoch++;activeRun=0;busy=false;entries=[];$('importFiles').value='';$('importStage').value='';message('');render();$('importPanel').hidden=true;$('importToggle').textContent='Импорт матчей';
}
function stop(){epoch++;message('Остановка запрошена. Текущий запрос, если он уже отправлен, может завершиться. Перед повтором обновите данные.');}
window.cskaImport={reset,refresh(){if(!busy&&entries.length&&app.ready()){duplicateCheck(app.existing());render()}else updateButtons()}};
$('importToggle').onclick=()=>{$('importPanel').hidden=!$('importPanel').hidden;$('importToggle').textContent=$('importPanel').hidden?'Импорт матчей':'Скрыть импорт';updateButtons()};
$('importFiles').onchange=()=>{entries=[];message('');render()};
$('importStage').onchange=()=>{entries=[];message('');render()};
$('importClear').onclick=()=>{entries=[];$('importFiles').value='';message('');render()};
$('importStop').onclick=stop;
$('importAnalyze').onclick=async()=>{
 if(busy||!app.ready())return;
 const files=[...$('importFiles').files],stage=$('importStage').value;
 if(!stage||!files.length){message('Выберите этап и PDF-файлы.',true);return}
 if(files.length>100){message('Выберите не более 100 PDF за один пакет.',true);return}
 const run=++epoch;activeRun=run;busy=true;entries=[];render();
 try{
  libPromise??=import('./pdf.min.mjs').then(p=>{p.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.mjs',import.meta.url).href;return p}).catch(e=>{libPromise=null;throw e});
  const pdf=await libPromise;
  for(let i=0;i<files.length;i++){
   if(run!==epoch||!app.ready())break;
   const f=files[i];message('Чтение '+(i+1)+' из '+files.length+' · '+f.name);
   let entry={filename:f.name,state:'error',selected:false};
   try{
    if(!/\.pdf$/i.test(f.name)||f.size===0||f.size>15*1024*1024)throw Error('Нужен PDF не более 15 МБ');
    const parsed=parseRows(await readPDF(f,pdf),f.name,stage);
    entry={...entry,...parsed,state:'ready',selected:true};
   }catch(e){entry.error=e.message||String(e)}
   if(run!==epoch||!app.ready())break;
   entries.push(entry);
  }
  if(run===epoch){duplicateCheck(app.existing());message('Предпросмотр готов. Сверьте дату, этап, счёт и броски. Проценты вбрасываний рассчитаны по количеству; исходные значения будут сохранены отдельно. До нажатия «Сохранить» база не изменяется.')}
 }catch(e){if(run===epoch)message('Не удалось запустить обработчик PDF: '+e.message,true)}
 finally{if(activeRun===run){activeRun=0;busy=false;if(app.ready())duplicateCheck(app.existing());render()}}
};
$('importSave').onclick=async()=>{
 if(busy||!app.ready())return;
 const selected=entries.filter(e=>e.selected&&['ready','server_error'].includes(e.state));
 if(!selected.length)return;
 if(app.faceoffMigrationReady&&!app.faceoffMigrationReady()){message('Сначала выполните обновление SQL для процентов вбрасываний и обновите данные.',true);return}
 if(!window.confirm('Сохранить выбранные матчи ('+selected.length+')? Существующие записи не будут перезаписаны.'))return;
 const run=++epoch;activeRun=run;busy=true;render();let inserted=0,errors=0,dupes=0,stopped=false;
 try{
  // Refresh identity list immediately before any write. RPC checks again atomically.
  const latest=await app.readMatches();
  if(run!==epoch||!app.ready()){stopped=true;return}
  duplicateCheck(latest);
  for(let i=0;i<selected.length;i++){
   if(run!==epoch||!app.ready()){stopped=true;break}
   const entry=selected[i];if(entry.state!=='ready'){dupes++;continue}
   message('Сохранение '+(i+1)+' из '+selected.length+' · '+entry.filename);
   try{
    validatePayload(entry.payload);
    const res=await app.save(entry.payload);
    if(run!==epoch||!app.ready()){stopped=true;break}
    if(!['inserted','duplicate'].includes(res?.status)||res.match_id!==entry.payload.match.match_id)throw Error('Неожиданный ответ сервера. Обновите данные перед повтором.');
    entry.state=res.status;entry.selected=false;entry.error=null;
    if(res.status==='inserted')inserted++;else dupes++;
   }catch(e){
    if(run!==epoch||!app.ready()){stopped=true;break}
    entry.state='server_error';entry.error=e.message||String(e);errors++;
    // Authorization or connection failure: do not keep sending the rest.
    if(/jwt|token|auth|permission|row.level|network|fetch|401|403/i.test(entry.error)){stopped=true;break}
   }
   render();
  }
  if(run===epoch&&app.ready()){
   const refreshed=await app.reload();
   if(run!==epoch)return;
   message('Сохранено: '+inserted+' · Пропущено: '+dupes+' · Ошибок: '+errors+(stopped?' · Пакет остановлен.':'')+'. '+(errors?'Проверьте ошибки и повторите только нужные файлы.':(refreshed?'Данные обновлены.':'Не удалось обновить таблицу; нажмите «Обновить данные».')),errors>0);
  }
 }catch(e){if(run===epoch)message('Проверка базы не выполнена. Импорт остановлен: '+e.message,true)}
 finally{if(activeRun===run){activeRun=0;busy=false;render()}}
};
render();
