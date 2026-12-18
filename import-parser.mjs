// КХЛ PDF -> RPC payload; port of import_khl.py, with explicit validation.
const MONTHS='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
const KEYS={'Ш':'goals','А':'assists','О':'points','+/-':'plus_minus','У':'penalties','Штр':'penalty_minutes','Всего':'toi','См':'shifts','1(См)':'p1','2(См)':'p2','3(См)':'p3','ОТ(См)':'ot','ВВА':'attack_time','Б':'attempts','Бс':'shots','Бм':'missed','БлБ':'blocks','СПр':'hits','Отб':'takeaways','ПХТ':'interceptions','Вбр':'faceoffs','ВВбр':'faceoffs_won','Вбр%':'faceoff_pct'};
const PAIR='(\\d+)\\s*[-–−]\\s*(\\d+)', TIME='\\d{1,3}:\\d{2}';
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
const secs=s=>{const [m,v]=s.split(':').map(Number);ensure(Number.isInteger(m)&&v>=0&&v<60,'Некорректное время: '+s);return m*60+v};
const roundedPct=(sa,ga)=>{if(!sa)return null;const numerator=10000*(sa-ga),q=Math.floor(numerator/sa),r=numerator%sa;return (q+(2*r>sa||(2*r===sa&&q%2===1)?1:0))/100};
const sum=(arr,k)=>arr.reduce((a,r)=>a+(r[k]??0),0);
const num=s=>{ensure(/^-?\d+$/.test(s),'Ожидалось число: '+s);return Number(s)};
const center=w=>w.x+w.width/2;
const txt=r=>r.map(w=>w.s).join(' ');
const whole=r=>r.map(w=>w.s).join('  ');
const pairs=(s,face=false)=>[...s.matchAll(new RegExp(PAIR+(face?'\\s*/\\s*(\\d+)%':''),'g'))].map(m=>m.slice(1).map(Number));
const segment=(rows,start,end)=>{const a=rows.findIndex(r=>txt(r).startsWith(start));ensure(a>=0,'Не найден раздел: '+start);const b=end?rows.findIndex((r,i)=>i>a&&txt(r).startsWith(end)):rows.length;ensure(b>a,'Не найден конец раздела: '+end);return rows.slice(a+1,b)};
const rowtext=rs=>rs.map(whole).join('\n');
export function groupRows(items){
 const rows=[];
 for(const i of items.filter(i=>i.str?.trim()).map(i=>({s:i.str.trim().replace(/\s+/g,' '),x:i.transform[4],y:i.transform[5],width:i.width})).sort((a,b)=>b.y-a.y||a.x-b.x)){
  const r=rows.at(-1);if(!r||Math.abs(r[0].y-i.y)>1.7)rows.push([i]);else r.push(i);
 }
 return rows.map(r=>r.sort((a,b)=>a.x-b.x));
}
const rosterHeader=r=>r.some(w=>w.s==='Штр')&&r.some(w=>w.s==='Вбр%');
// A printed roster can span a second page; repeated headers are not players.
function mergeRosterPages(first,continuation){
 const headIndexes=rows=>rows.map((r,i)=>rosterHeader(r)?i:-1).filter(i=>i>=0);
 const h1=headIndexes(first),h2=headIndexes(continuation);
 ensure(h1.length>=1&&h1.length<=2&&h2.length>=1&&h2.length<=2,'Не удалось определить продолжение таблицы игроков');
 ensure(continuation.some(r=>txt(r)==='СТАТИСТИКА ИГРОКОВ'),'На дополнительной странице нет таблицы игроков');
 const all=[...first,...continuation];
 const h=headIndexes(all);
 if(h.length===2)return all;
 ensure(h.length===3&&h1.length===2&&h2.length===1,'Неизвестная разбивка таблиц игроков на страницы');
 const previous=h1.at(-1), repeated=h2[0];
 // Continuation is accepted only when the two-level heading is the same,
 // including horizontal positions used for decoding individual cells.
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((w,i)=>w.s===b[i].s&&Math.abs(center(w)-center(b[i]))<1.0);
 ensure(same(first[previous],continuation[repeated])&&same(first[previous+1],continuation[repeated+1]),'Повторный заголовок состава не совпадает');
 ensure(!first.slice(previous+2).some(r=>txt(r).startsWith('ВСЕГО')),'Продолжение после уже законченной таблицы игроков');
 ensure(continuation.slice(repeated+2).some(r=>txt(r).startsWith('ВСЕГО')),'Не найден итог продолженной таблицы игроков');
 return [...first,...continuation.slice(0,repeated),...continuation.slice(repeated+2)];
}
function parseRoster(rows,teams,legacy){
 const out=[];const headers=rows.map((r,i)=>r.some(w=>w.s==='Штр')&&r.some(w=>w.s==='Вбр%')?i:-1).filter(i=>i>=0);
 ensure(headers.length===2,'Не найдены две таблицы игроков');
 headers.forEach((h,j)=>{
  const cols=rows.slice(h,h+2).flat().filter(w=>Object.hasOwn(KEYS,w.s)).map(w=>({x:center(w),key:KEYS[w.s]})).sort((a,b)=>a.x-b.x);
  ensure(['goals','shots','toi','faceoffs_won'].every(k=>cols.some(c=>c.key===k)),'Неизвестный формат столбцов игроков');
  const team=rows[h].filter(w=>center(w)<cols[0].x-6).map(w=>w.s).join(' ');
  ensure(team===teams[j],'Команда в составе не совпадает: '+team);
  for(const r of rows.slice(h+2)){
   if(txt(r).startsWith('ВСЕГО'))break;
   if(!/^\d+$/.test(r[0]?.s)||!(/^[знв](?: |$)/.test(r[1]?.s)))continue;
   const name=[r[1].s.slice(1).trim(),...r.slice(2).filter(w=>center(w)<cols[0].x-6).map(w=>w.s)].filter(Boolean).join(' ');
   ensure(name,'Не удалось прочитать имя игрока');
   const cells={};
   for(const w of r.slice(2).filter(w=>center(w)>=cols[0].x-6)){
    const c=cols.reduce((a,b)=>Math.abs(a.x-center(w))<=Math.abs(b.x-center(w))?a:b);
    (cells[c.key]??=[]).push(w.s);
   }
   const player={team,number:num(r[0].s),position:r[1].s[0],name};
   for(const {key:k} of cols){
    const v=(cells[k]||[]).join(' ');
    if(['p1','p2','p3','ot'].includes(k)){
     const m=v.match(new RegExp('^('+TIME+')\\s*(?:\\((\\d+)\\))?$'));
     ensure(!v||m,'Неизвестное время периода: '+name+' '+v);
     player[k+'_seconds']=m?secs(m[1]):null;player[k+'_shifts']=m?.[2]?Number(m[2]):null;
    }else if(['toi','attack_time'].includes(k)){
     ensure(!v||new RegExp('^'+TIME+'$').test(v),'Неизвестное время: '+name+' '+v);
     player[k+'_seconds']=v?secs(v):null;
    }else{
     ensure(!v||/^-?\d+$/.test(v),'Неизвестная ячейка: '+name+' '+k+' '+v);
     player[k]=v?num(v):k==='faceoff_pct'?null:0;
    }
   }
   player.played=!!player.toi_seconds;
   if(legacy)for(const k of ['blocks','hits','takeaways','interceptions'])if(!player[k])player[k]=null;
   out.push(player);
  }
 });
 ensure(out.length>=20&&out.length<=100,'Неполный состав');
 return out;
}
export async function readPDF(file,pdfjs){
 const data=new Uint8Array(await file.arrayBuffer());
 const job=pdfjs.getDocument({data,isEvalSupported:false,enableXfa:false,disableFontFace:true});
 try{
  const d=await job.promise;ensure(d.numPages===2||d.numPages===3,'Поддерживаются 2- и 3-страничные статистические отчёты; найдено страниц: '+d.numPages);
  const rows=[];for(let i=1;i<=d.numPages;i++){const p=await d.getPage(i);rows.push(groupRows((await p.getTextContent()).items));}
  return rows;
 }finally{await job.destroy()}
}
// The server stores the input percentage as faceoff_pct_reported on INSERT.
// Preview derives the exact same normalized percentage without modifying the RPC payload.
export function faceoffPreview(row){
 const w=row.faceoffs_won,t=row.faceoffs,raw=row.faceoff_pct??null;
 const valid=Number.isInteger(w)&&Number.isInteger(t)&&t>0&&w>=0&&w<=t;
 const pct=valid?Math.floor((10000*w+t/2)/t)/100:null;
 const anomaly=raw!==null&&(raw<0||raw>100||(valid&&Math.abs(raw-100*w/t)>0.500000001));
 return {...row,faceoff_pct:pct,faceoff_pct_reported:raw,faceoff_pct_anomaly:anomaly};
}
export function faceoffWarnings(payload){
 const list=[];
 for(const [kind,rows] of [['Матч',payload.teams],['Период',payload.periods],['Игрок',payload.players]]){
  for(const row of rows){
   const p=faceoffPreview(row);
   if(!p.faceoff_pct_anomaly)continue;
   const label=kind==='Период'?(row.period===4?'ОТ (все овертаймы)':row.period+' период'):kind==='Игрок'?row.name:'Итого';
   list.push('Вбрасывания · '+row.team+' · '+label+': исходный '+p.faceoff_pct_reported+'%, расчёт '+(p.faceoff_pct===null?'не определён':p.faceoff_pct.toFixed(2)+'%')+' ('+row.faceoffs_won+'/'+row.faceoffs+').');
  }
 }
 return list;
}
export function parseRows(pages,filename,stage,{requireCska=true}={}){
 ensure(Array.isArray(pages)&&[2,3].includes(pages.length),'Неизвестное число страниц протокола');
 let [a,b]=pages;
 if(pages.length===3){
  const [first,continuation,last]=pages;
  ensure(txt(last[0]||[])==='ГОЛЫ'&&!first.some(r=>txt(r)==='ГОЛЫ')&&!continuation.some(r=>txt(r)==='ГОЛЫ'),'Неизвестная разбивка трёхстраничного протокола');
  a=mergeRosterPages(first,continuation);b=last;
 }
 ensure(['regular','playoff'].includes(stage),'Выберите этап чемпионата');
 const header=txt(a.flat()).match(new RegExp('(\\d{1,2}) ('+MONTHS.join('|')+') (\\d{4}) г\\.'));
 ensure(header,'Не найдена дата матча');
 const date=header[3]+'-'+String(MONTHS.indexOf(header[2])+1).padStart(2,'0')+'-'+header[1].padStart(2,'0');
 ensure(new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date,'Некорректная дата');
 const year=Number(header[3])-(Number(date.slice(5,7))<7?1:0),season=year+'/'+String(year+1).slice(-2);
 const legacy=year<=2008;
 const gi=a.findIndex(r=>/^Игра №\s*\d+/.test(txt(r)));ensure(gi>=0,'Нет номера игры');
 const game_number=Number(txt(a[gi]).match(/Игра №\s*(\d+)/)[1]);const mode=txt(a[gi+1]);
 ensure(/^(Основное время|Овертайм|Буллиты)$/.test(mode),'Неизвестный тип матча: '+mode);
 const shot=segment(a,'БРОСКИ (','ВБРАСЫВАНИЯ (');
 // Teams separated by the half-page gap, not by spaces within a team name.
 const nameRow=shot[0], split=nameRow.reduce((best,w,i)=>i>0&&w.x-(nameRow[i-1].x+nameRow[i-1].width)>best.gap?{i,gap:w.x-(nameRow[i-1].x+nameRow[i-1].width)}:best,{i:0,gap:0}).i;
 const teams=[txt(nameRow.slice(0,split)),txt(nameRow.slice(split))];
 ensure(teams.every(Boolean)&&teams[0]!==teams[1],'Не удалось прочитать две разные команды');
 if(requireCska)ensure(teams.filter(t=>t==='ЦСКА').length===1,'В протоколе должна быть ровно одна команда ЦСКА');
 const sp=pairs(rowtext(shot.slice(1))), n=(sp.length-2)/2;
 ensure(Number.isInteger(n)&&n>=3&&n<=4,'Неизвестный формат периодов (поддерживаются 3 или 4)');
 const fo=pairs(rowtext(segment(a,'ВБРАСЫВАНИЯ (','СТАТИСТИКА ИГРОКОВ')),true);
 ensure(fo.length===sp.length,'Не совпадает число периодов вбрасываний');
 const sc=a.slice(0,gi).flat().filter(w=>/^\d+$/.test(w.s)).map(w=>Number(w.s));
 ensure(sc.length===2,'Не удалось однозначно прочитать итоговый счёт');
 const numbers=[...rowtext(a.slice(gi, a.indexOf(shot[0]))).matchAll(/Игра (\d+) (?:Домашняя|Гостевая) игра (\d+)/g)];
 ensure(numbers.length===2,'Не найден номер матча команды');
 const players=parseRoster(a,teams,legacy);
 const ppt=[...rowtext(b).matchAll(new RegExp('Большинство \\(Голы-Попытки/Время\\)\\s*'+PAIR+'(?:\\s*/\\s*('+TIME+'))?','g'))];
 ensure(ppt.length===2,'Не удалось прочитать большинство');
 const cm=segment(b,'КОМАНДНЫЕ ПОКАЗАТЕЛИ','СТАТИСТИКА ВРАТАРЕЙ').map(txt).find(s=>new RegExp('^\\d+ \\d+ '+TIME).test(s))?.split(' ');
 ensure(cm?.length===12,'Неизвестный формат командных показателей');
 const pr=segment(b,'ПЕРИОДЫ','БОЛЬШИНСТВО (Голы)').map(r=>txt(r).split(' ')).filter(v=>v.length===10&&['1','2','3','ОТ'].includes(v[0])&&v[5]===v[0]);
 ensure(pr.length===n,'Не совпадают строки статистики по периодам');
 const payload={match:{match_id:season+':'+stage+':'+game_number,season,stage,game_number,match_date:date,mode,source_file:filename,source_url:null,raw_goals:rowtext(segment(b,'ГОЛЫ','УДАЛЕНИЯ')),raw_penalties:rowtext(segment(b,'УДАЛЕНИЯ','ПЕРИОДЫ'))},teams:[],periods:[],players,goalies:[],goalie_periods:[]};
 const warnings=[];
 if(pages.length===3)warnings.push('Трёхстраничный отчёт: продолжение таблицы игроков прочитано.');
 if(legacy)warnings.push('Исторический формат: отсутствующие расширенные показатели оставлены пустыми; проверьте по оригиналу.');
 if(ppt.some(p=>!p[3]))warnings.push('Время большинства в отчёте отсутствует.');
 teams.forEach((team,j)=>{
  const [goals,shots]=sp[sp.length-2+j], [faceoffs_won,faceoffs,faceoff_pct]=fo[fo.length-2+j], c=cm.slice(j*6,j*6+6), pg=ppt[j], pl=players.filter(p=>p.team===team);
  for(let i=0;i<n;i++){
   const [g,s]=sp[j*n+i], [fw,ft,fp]=fo[j*n+i], row=pr[i].slice(j*5,j*5+5);
   ensure(g===num(row[1])&&s===num(row[2]),'Расхождение в статистике периодов: '+team);
   payload.periods.push({team,period:i+1,goals:g,shots:s,faceoffs_won:fw,faceoffs:ft,faceoff_pct:fp,penalties:num(row[3]),penalty_minutes:num(row[4])});
  }
  const periods=payload.periods.filter(p=>p.team===team);
  const historicalEmpty=legacy&&c.every(v=>v==='0'||v==='00:00');
  if(historicalEmpty)for(const p of pl)p.attack_time_seconds=null;
  payload.teams.push({team,home:j===0,team_game:num(numbers[j][1]),score:sc[j],goals,shots,attempts:sum(pl,'attempts'),missed:sum(pl,'missed'),faceoffs_won,faceoffs,faceoff_pct,blocks:historicalEmpty?null:num(c[0]),hits:historicalEmpty?null:num(c[1]),attack_seconds:historicalEmpty?null:secs(c[2]),takeaways:historicalEmpty?null:num(c[3]),interceptions:historicalEmpty?null:num(c[4]),losses:historicalEmpty?null:num(c[5]),pp_goals:num(pg[1]),pp_attempts:num(pg[2]),pp_seconds:pg[3]?secs(pg[3]):null,penalties:sum(periods,'penalties'),penalty_minutes:sum(periods,'penalty_minutes')});
 });
 const gh=b.map((r,i)=>txt(r).startsWith('СТАТИСТИКА ВРАТАРЕЙ')?i:-1).filter(i=>i>=0);
 ensure(gh.length===2,'Не найдены две таблицы вратарей');
 gh.forEach((h,j)=>{
  const rows=b.slice(h+1,gh[j+1]??b.length),team=teams[j];
  ensure(rows.some(r=>txt(r)===team),'Команда в таблице вратарей не совпадает');
  for(const r of rows){
   if(!/^\d+$/.test(r[0]?.s)||r[1]?.s!=='вр')continue;
   const str=txt(r.slice(2)), stats=pairs(str), times=[...str.matchAll(new RegExp(TIME,'g'))].map(x=>x[0]);
   ensure(stats.length===n+1,'Неполная статистика вратаря');
   const name=r.slice(2).filter(w=>!new RegExp(TIME+'|'+PAIR).test(w.s)).map(w=>w.s).join(' ');
   const [ga,sa]=stats.at(-1),number=num(r[0].s);
   payload.goalies.push({team,number,name,toi_seconds:times.length?secs(times.at(-1)):null,goals_against:ga,shots_against:sa,saves:sa-ga,save_pct:roundedPct(sa,ga)});
   stats.slice(0,-1).forEach(([goals_against,shots_against],i)=>payload.goalie_periods.push({team,number,period:i+1,goals_against,shots_against}));
  }
 });
 validatePayload(payload);
 warnings.push(...faceoffWarnings(payload));
 return {payload,warnings};
}
export function validatePayload(p){
 const fail=(s,t)=>ensure(s,t);
 fail(p.teams.length===2&&p.teams[0].home&&!p.teams[1].home,'Неизвестные хозяева и гости');
 fail(p.players.length>=20&&p.players.length<=100&&p.goalies.length>=2&&p.goalies.length<=10,'Неверное количество игроков или вратарей');
 for(const t of p.teams){
  const team=t.team, pl=p.players.filter(r=>r.team===team), pr=p.periods.filter(r=>r.team===team), gs=p.goalies.filter(r=>r.team===team);
  fail(new Set(pl.map(x=>x.number)).size===pl.length&&new Set(gs.map(x=>x.number)).size===gs.length,'Повтор номера: '+team);
  fail(pl.filter(x=>x.played).length>=6,'Неполный состав: '+team);
  for(const k of ['shots','goals','faceoffs_won'])fail(sum(pl,k)===t[k],'Сумма игроков не совпадает: '+team+' / '+k);
  for(const k of ['shots','goals','faceoffs_won','faceoffs','penalties','penalty_minutes'])fail(sum(pr,k)===t[k],'Сумма периодов не совпадает: '+team+' / '+k);
  fail(t.score>=t.goals&&t.score-t.goals<=1&&t.shots>=t.goals&&t.faceoffs>=t.faceoffs_won,'Некорректный итог: '+team);
  fail(pr.length>=3&&pr.every((r,i)=>r.period===i+1&&r.shots>=r.goals&&r.faceoffs>=r.faceoffs_won),'Некорректные периоды: '+team);
  fail(gs.some(g=>g.toi_seconds>0),'Не найден игравший вратарь: '+team);
  for(const g of gs){
   const gp=p.goalie_periods.filter(r=>r.team===team&&r.number===g.number);
   fail(pl.some(x=>x.number===g.number&&x.position==='в'&&x.name===g.name),'Вратарь отсутствует в составе: '+g.name);
   fail(gp.length===pr.length&&sum(gp,'goals_against')===g.goals_against&&sum(gp,'shots_against')===g.shots_against&&gp.every(r=>r.shots_against>=r.goals_against)&&g.saves>=0,'Статистика вратаря не сходится: '+g.name);
  }
  const opp=p.teams.find(r=>r.team!==team);
  fail(sum(gs,'shots_against')<=opp.shots&&sum(gs,'goals_against')<=opp.goals,'Броски по вратарям превышают броски соперника: '+team);
 }
 return true;
}
export function duplicateState(payload,existing,batch=[]){
 const m=payload.match;
 const same=existing.find(x=>x.match_id===m.match_id);
 if(same)return same.match_date===m.match_date?'duplicate':'collision';
 if(existing.some(x=>x.match_date===m.match_date))return 'date_collision';
 const prior=batch.find(x=>x.match_id===m.match_id||x.match_date===m.match_date);
 if(prior)return prior.match_id===m.match_id&&prior.match_date===m.match_date?'batch_duplicate':'batch_collision';
 return 'ready';
}
