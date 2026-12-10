#!/usr/bin/env node
'use strict';

// Проверка критичных правил обновления 2026-11-23.1 без браузера.
// Запуск: node tests/t14_interactions.js
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>\n([\s\S]*?)<\/script>/)[1].split('/* ============ start ============ */')[0];
const empty = { addEventListener(){}, appendChild(){}, remove(){}, classList:{add(){},remove(){},toggle(){}}, style:{}, querySelector(){ return empty; }, querySelectorAll(){ return []; } };
const document = {
  documentElement:{outerHTML:'<html></html>'}, body:empty,
  getElementById(id){ return id === 'seed' ? {textContent:'{"v":1,"settings":{},"weeks":{},"events":[]}'} : empty; },
  querySelector(){ return empty; }, querySelectorAll(){ return []; }, addEventListener(){}, createElement(){ return Object.assign({}, empty); },
  elementFromPoint(){ return null; }
};
const context = {
  console, document, window:null, navigator:{userAgent:'',platform:'',maxTouchPoints:0}, location:{protocol:'file:'},
  localStorage:{getItem(){return null;},setItem(){},removeItem(){}}, sessionStorage:{getItem(){return null;},setItem(){},removeItem(){}},
  matchMedia(){ return {matches:false}; }, scrollTo(){}, addEventListener(){}, setTimeout(){ return 1; }, clearTimeout(){}, setInterval(){}, clearInterval(){},
  confirm(){ return false; }, alert(){}, Date, Math, JSON, String, Number, Object, Array, Set, Map, RegExp, Error, Promise,
  Uint8Array, ArrayBuffer, TextDecoder, TextEncoder, Blob:class {}, URL:{createObjectURL(){return '';},revokeObjectURL(){}}
};
context.window = context;
vm.runInNewContext(script + '\nglobalThis.__appTest={toast,nextSessionIndex,updateHomeClock,parseEntry,compile,dayFormula,calcWeek,slotMovePlan,ghFetch,kidMovePlan,openKidMove,openSend,openKid,renderWeek,renderMonth,renderYear,openDayInfo,birthdaysBetween,renderStats,renderHome,freeSlots,freeMove,openFreeMove,mergeData,localPayload,initStamp,V,setState:x=>{S=x;dirty();}};', context, {filename:'index.html'});
const app = context.__appTest;

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('✓ ' + name); };

test('курс и имя ребёнка распознаются одинаково', () => {
  assert.equal(app.parseEntry('Мирон (1/5)').key, 'мирон');
  assert.equal(app.parseEntry('1/5 Мирон').key, 'мирон');
  assert.equal(app.parseEntry('Мирон 1/5 Мирон').suffix, '1/5');
});
test('дневная формула поддерживает ставку и поправку', () => {
  assert.equal(app.dayFormula('2600*N+1000', 3), 8800);
  assert.equal(app.dayFormula('2600*(N-1)', 3), 5200);
});
test('недельный расчёт учитывает будни и субботу', () => {
  const w = {d:{0:{'09:00':'Аня'},5:{'10:00':'Боря'}},calc:[{name:'Будни',f:'100*N'},{name:'Суббота',f:'200*SB'},{name:'Итог',f:'A+B'}]};
  app.setState({settings:{template:w.calc},weeks:{},events:[]});
  const out = app.calcWeek(w);
  assert.equal(out[0].v, 100); assert.equal(out[1].v, 200); assert.equal(out[2].v, 300);
});
test('перенос не допускает потери или перезаписи занятого слота', () => {
  const w = {d:{0:{'09:00':'Аня','10:00':'Боря'},1:{'11:00':'Вера'}}};
  assert.equal(app.slotMovePlan(w,0,'09:00',0,'10:00').state, 'occupied');
  assert.equal(app.slotMovePlan(w,0,'09:00',1,'10:00').state, 'ready');
  assert.equal(app.slotMovePlan(w,0,'09:00',0,'09:00').state, 'same');
  assert.equal(app.slotMovePlan(w,0,'08:00',0,'10:00').state, 'missing');
});
test('разметка содержит прямое редактирование, кнопку карточки и перенос удержанием', () => {
  assert.ok(!/value="\$\{esc\(val\(i,t\)\)\}" autocomplete="off"\$\{val\(i,t\) \? ' readonly'/.test(html));
  assert.ok(html.includes('data-card')); assert.ok(html.includes('function bindTimeMove')); assert.ok(html.includes('const DRAG_CFG'));
  assert.ok(html.includes('homeDay')); assert.ok(html.includes('На сегодня занятия уже закончились'));
});
test('свайп удаления не отключается ожиданием долгого нажатия', () => {
  assert.ok(!html.includes('if (row._dragPointer) return;'));
  assert.ok(html.includes('if (row._dragActive){ st = null; return; }'));
});

test('выбор одного или двух дней сохраняет исходную неделю и продолжает курс', () => {
  const state = {settings:{days:6},weeks:{'2026-11-23':{d:{0:{'09:00':'Аня 3/10'},2:{'10:00':'Аня 4/10'},4:{'11:00':'Аня 5/10'}}},'2026-11-30':{d:{2:{'10:00':'Боря'},4:{'11:00':'Аня 6/10'}}}},events:[]};
  const before = JSON.stringify(state); app.setState(state);
  const one = app.kidMovePlan('аня','2026-11-23',true,new Set([0]));
  assert.equal(one.rows.length,1); assert.equal(one.rows[0].txt,'Аня 6/10');
  const two = app.kidMovePlan('аня','2026-11-23',true,new Set([0,2]));
  assert.equal(two.rows.length,2); assert.equal(two.rows[1].txt,'Аня 7/10'); assert.equal(two.rows[1].st,'conflict');
  assert.equal(app.kidMovePlan('аня','2026-11-23',true,new Set()).rows.length,0);
  assert.equal(app.kidMovePlan('аня','2026-11-23',false,new Set([0])).rows[0].txt,'Аня');
  assert.equal(JSON.stringify(state),before);
});

// Лёгкий DOM для проверки содержимого окон и их обработчиков без Safari.
const nodes = new Map();
const node = key => {
  if (!nodes.has(key)) {
    const n = {innerHTML:'',value:'',style:{},dataset:{},classList:{add(){},remove(){},toggle(){}},events:{},attributes:{},setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k];},contains(){return false;},addEventListener(k,fn){this.events[k]=fn;},removeEventListener(){},appendChild(){},remove(){},focus(){},closest(){return null;},querySelector:node,querySelectorAll(){return [];}};
    n.querySelectorAll = selector => selector==='[data-kmday]' ? [...node('#kmBox').innerHTML.matchAll(/data-kmday="(\d+)"\s*(checked)?/g)].map(m=>{const cb=node('day'+m[1]);cb.dataset.kmday=m[1];cb.checked=!!m[2];return cb;}) : [];
    n.firstElementChild=n; nodes.set(key,n);
  }
  return nodes.get(key);
};
document.querySelector=node; document.createElement=()=>node('dialog'); document.removeEventListener=()=>{};
const fixture = () => ({settings:{days:6,from:9,to:12,template:[]},events:[],weeks:{'2026-11-23':{d:{0:{'09:00':'Аня'},2:{'10:00':'Аня'},4:{'11:00':'Аня'},5:{'09:00':'Боря'}},calc:[]},'2026-11-30':{d:{0:{'09:00':'Вера'}},calc:[]}}});
test('общие итоги и графики исключают субботу, а личные счётчики её учитывают', () => {
  const RealDate = context.Date;
  context.Date = class extends Date { constructor(...args){ super(...(args.length ? args : [2026, 11, 5, 12])); } };
  try {
    const state = fixture();
    state.weeks['2026-11-23'].d[5]['10:00'] = 'Аня';
    state.weeks['2026-10-12'] = {d:{5:{'08:00':'Аня'}},calc:[]};
    app.setState(state); app.V.period = 'all';
    app.renderStats();
    const stats = node('#main').innerHTML;
    assert.ok(stats.includes('Всего занятий</div><div class="val">4</div><div class="s">2 разных детей'));
    assert.ok(stats.includes('В среднем в неделю</div><div class="val">2,0</div><div class="s">за 2 нед.'));
    assert.ok(stats.includes('В среднем в день</div><div class="val">1,0</div><div class="s">за 4 раб. дн.'));
    assert.ok(!node('#chM').innerHTML.includes('окт'));
    assert.ok(!node('#chW').innerHTML.includes('12.10'));
    assert.match(stats, /data-kid="аня"[^]*?<td class="n"><b>5<\/b><\/td><td class="n">4<\/td>/);
    assert.match(stats, /data-kid="боря"[^]*?<td class="n"><b>1<\/b><\/td><td class="n">1<\/td>/);
    app.openKid('аня','2026-11-23');
    assert.ok(node('dialog').innerHTML.includes('<b>4</b><span>за 30 дней</span></div><div><b>5</b><span>за 12 месяцев</span></div><div><b>5</b><span>всего</span>'));
    node('dialog').events.click({target:{closest:()=>true}});
    state.weeks = {'2026-11-23':{d:{5:{'09:00':'Боря'}},calc:[]}};
    app.setState(state); app.renderStats();
    assert.ok(node('#main').innerHTML.includes('Всего занятий</div><div class="val">0</div>'));
    assert.ok(node('#main').innerHTML.includes('data-kid="боря"'));
    assert.ok(node('#chM').innerHTML.includes('Нет данных') && node('#chW').innerHTML.includes('Нет данных'));
  } finally { context.Date = RealDate; }
});
test('отправка предлагает детей только выбранной недели и сбрасывает устаревший выбор', () => {
  app.setState(fixture()); app.openSend({mode:'kid',week:'2026-11-23',kid:'вера'});
  assert.ok(node('#sOpts').innerHTML.includes('Аня')); assert.ok(node('#sOpts').innerHTML.includes('Боря')); assert.ok(!node('#sOpts').innerHTML.includes('Вера'));
  assert.equal(node('#sKid').value,'аня');
  node('#sNext').onclick(); assert.equal(node('#sKid').value,'вера'); assert.ok(!node('#sOpts').innerHTML.includes('Аня'));
  node('#sNext').onclick(); assert.equal(node('#sCp').disabled,true); assert.ok(node('#sOpts').innerHTML.includes('занятий нет'));
});
test('в карточке счётчики и частые действия выше свёрнутых разделов', () => {
  document.body.style.overflow='auto';
  app.setState(fixture()); app.openKid('аня','2026-11-23');
  const h=node('dialog').innerHTML;
  assert.ok(h.indexOf('class="kstats"')<h.indexOf('id="kActions"')); assert.ok(h.indexOf('class="kstats"')<h.indexOf('id="kProf"'));
  assert.ok(h.indexOf('id="dobToggle"')<h.indexOf('id="kActions"'));
  assert.ok(node('#kActions').innerHTML.includes('id="kMove"')); assert.ok(node('#kActions').innerHTML.includes('id="kSend"'));
  assert.ok(node('dialog').className.includes('kid-sheet')); assert.equal(document.body.style.overflow,'hidden');
  node('dialog').events.click({target:{closest:()=>true}}); assert.equal(document.body.style.overflow,'auto');
});
test('отметка совместного ведения сохраняется, видна в карточке и списке, синхронизируется', () => {
  const state=fixture(); app.setState(state); app.initStamp();
  app.V.view='stats'; app.openKid('аня','2026-11-23');
  assert.match(node('dialog').innerHTML, /id="kpOt"[^>]*>/);
  assert.ok(!node('dialog').innerHTML.includes('id="kpOt" checked'));
  node('#kpOt').onchange({target:{checked:true}});
  assert.equal(state.kids.аня.ot,'yes');
  assert.ok(state.kids.аня.ut.ot>0);
  assert.match(node('#kLine').innerHTML,/ot-badge/);
  assert.match(node('#main').innerHTML,/С эрготерапевтом/);
  const local=JSON.parse(JSON.stringify(app.localPayload()));
  const old={...local,kids:{аня:{goal:'Цель',ut:{goal:1}}}};
  assert.equal(app.mergeData(local,old).kids.аня.ot,'yes');
  const remote={...old,kids:{аня:{ot:'',ut:{ot:local.kids.аня.ut.ot+1}}}};
  assert.equal(app.mergeData(local,remote).kids.аня.ot,'');
  node('dialog').events.click({target:{closest:()=>true}});
  app.openKid('аня','2026-11-23');
  assert.ok(node('dialog').innerHTML.includes('id="kpOt" checked'));
  node('#kpOt').onchange({target:{checked:false}});
  assert.equal(state.kids.аня.ot,'');
  assert.ok(!node('#kLine').innerHTML.includes('ot-badge'));
  node('dialog').events.click({target:{closest:()=>true}});
});
test('ЭТ виден в расписании и фильтры списков сохраняют общую статистику', () => {
  const RealDate=context.Date;
  context.Date=class extends Date {constructor(...a){super(...(a.length?a:[2026,10,28,12]));}};
  try {
    const state=fixture();state.kids={аня:{ot:'yes',dob:'2020-01-01'}};app.setState(state);
    Object.assign(app.V,{week:'2026-11-23',day:0,view:'week',otFilter:'all'});
    app.renderWeek();
    assert.match(node('#main').innerHTML,/id="age-list-0-09:00"[^]*?ot-badge/);
    assert.ok(node('#main').innerHTML.includes('class="daylist compact"'));
    node('#wCompact').onclick(); assert.equal(state.settings.compactSchedule,false);
    assert.ok(node('#main').innerHTML.includes('class="daylist" id="dayList"'));
    assert.ok(!node('#main').innerHTML.includes('placeholder="Свободно"'));
    app.V.homeDay='2026-11-23';app.renderHome();assert.match(node('#main').innerHTML,/data-kid="аня"[^]*?ot-badge/);
    app.V.period='all';app.V.otFilter='ot';app.renderStats();
    assert.ok(node('#main').innerHTML.includes('data-kid="аня"'));assert.ok(!node('#main').innerHTML.includes('data-kid="боря"'));
    const summary=node('#main').innerHTML.match(/Всего занятий<\/div><div class="val">[^<]+/)[0];
    app.V.otFilter='solo';app.renderStats();assert.ok(!node('#main').innerHTML.includes('data-kid="аня"'));assert.ok(node('#main').innerHTML.includes('data-kid="боря"'));
    assert.ok(node('#main').innerHTML.includes(summary));
  }finally{context.Date=RealDate;app.V.otFilter='all';app.V.homeDay=null;}
});
test('свободные интервалы пропускают занятые и выходные, переносят между неделями только после выбора', () => {
  const RealDate=context.Date;context.Date=class extends Date{constructor(...a){super(...(a.length?a:[2026,10,27,12]));}};
  try {
    const w='2026-11-23',n='2026-11-30',state={settings:{days:5,from:9,to:12,template:[]},events:[{id:'off',from:n,to:n,off:true}],weeks:{[w]:{d:{4:{'12:00':'Аня 3/10'}},calc:[]},[n]:{d:{1:{'09:00':'Боря'}},calc:[]}}};app.setState(state);app.initStamp();
    const options=app.freeSlots(w,4,'12:00');assert.equal(options[0].week,n);assert.equal(options[0].i,1);assert.equal(options[0].t,'10:00');
    const target=options[0];const before=JSON.stringify(state);assert.equal(app.freeMove(w,4,'12:00','Не та запись',target),false);assert.equal(JSON.stringify(state),before);
    state.weeks[n].d[1]['10:00']='Вера';assert.equal(app.freeMove(w,4,'12:00','Аня 3/10',target),false);delete state.weeks[n].d[1]['10:00'];
    assert.equal(app.freeMove(w,4,'12:00','Аня 3/10',target),true);assert.equal(state.weeks[n].d[1]['10:00'],'Аня 3/10');assert.ok(!state.weeks[w]?.d[4]?.['12:00']);
    assert.equal(app.freeMove(w,4,'12:00','Аня 3/10',target),false);
    node('.toast-action').onclick();assert.equal(state.weeks[w].d[4]['12:00'],'Аня 3/10');assert.ok(!state.weeks[n].d[1]['10:00']);assert.equal(state.weeks[n].d[1]['09:00'],'Боря');
  }finally{context.Date=RealDate;}
});
test('три колёсика сохраняют только подтверждённую дату и корректируют дни високосного года', () => {
  const state=fixture(); state.kids={аня:{dob:'2020-02-29'}};
  app.setState(state);
  const editor=node('#dobEditor');
  const wheels=Array.from({length:3}, () => ({
    events:{}, children:[], scrollTop:0, setAttribute(){},
    addEventListener(name,fn){this.events[name]=fn;},
    set innerHTML(html){this.children=Array.from(html.matchAll(/id="(dob-[^"]+)"/g),m=>({id:m[1],setAttribute(){}}));}
  }));
  const originalQuery=editor.querySelectorAll;
  const fixedDate=context.Date;
  context.Date=class extends Date { constructor(...args){ super(...(args.length?args:[2026,11,8])); } };
  context.getComputedStyle=()=>({getPropertyValue:()=> '44px'});
  editor.hidden=true; editor.querySelectorAll=()=>wheels;
  app.openKid('аня','2026-11-23');
  const select=(index,value)=>wheels[index].events.click({target:{closest:()=>({dataset:{value}})}});
  try {
    node('#dobToggle').onclick();
    assert.equal(wheels[0].children.length,29);
    select(2,2021);
    assert.equal(wheels[0].children.length,28);
    assert.equal(state.kids.аня.dob,'2020-02-29');
    node('#dobCancel').onclick();
    node('#dobToggle').onclick();
    assert.equal(wheels[0].children.length,29);
    select(2,2021);
    wheels[1].scrollTop=3*44;
    wheels[1].events.scroll();
    assert.equal(wheels[0].children.length,30);
    node('#dobDone').onclick();
    assert.equal(state.kids.аня.dob,'2021-04-28');
    assert.equal(node('#dobValue').textContent,'28 апреля 2021');
    node('#dobToggle').onclick();
    select(2,2026); select(1,12); select(0,31);
    assert.equal(node('#dobDone').disabled,true);
    node('#dobDone').onclick();
    assert.equal(state.kids.аня.dob,'2021-04-28');
    node('#dobClear').onclick();
    assert.equal(state.kids.аня.dob,'');
    assert.equal(node('#dobValue').textContent,'Указать');
  } finally {
    context.Date=fixedDate; editor.querySelectorAll=originalQuery;
    node('dialog').events.click({target:{closest:()=>true}});
  }
});
test('суббота сворачивается на телефоне без удаления записей', () => {
  const s=fixture(); app.setState(s); Object.assign(app.V,{view:'week',week:'2026-11-23',day:0,satOpen:false});
  const before=JSON.stringify(s);
  app.renderWeek(); assert.ok(!node('#main').innerHTML.includes('data-i="5"')); assert.ok(!node('#main').innerHTML.includes('data-day="5"')); assert.ok(!node('#main').innerHTML.includes('id="wDay"')); assert.ok(!node('#main').innerHTML.includes('data-dm='));
  context.matchMedia=q=>({matches:q==='(max-width:760px)'}); app.V.day=2;
  node('#wSaturday').onclick(); assert.equal(app.V.day,5); assert.ok(node('#main').innerHTML.includes('data-i="5"')); assert.ok(node('#main').innerHTML.includes('aria-expanded="true"'));
  node('#wSaturday').onclick(); assert.equal(app.V.day,2); assert.ok(!node('#main').innerHTML.includes('data-i="5"')); assert.ok(!node('#main').innerHTML.includes('data-day="5"'));
  app.renderWeek(); assert.equal(app.V.satOpen,false);
  for (let i=0;i<10;i++) node('#wSaturday').onclick();
  assert.equal(app.V.satOpen,false); assert.equal(JSON.stringify(s),before);
  context.matchMedia=()=>({matches:false});
  node('#wSaturday').onclick(); assert.equal(app.V.day,2); assert.ok(node('#main').innerHTML.includes('data-day="5"'));
  node('#wSaturday').onclick(); assert.ok(!node('#main').innerHTML.includes('data-day="5"'));
});
test('неделя показывает возраст на дату занятия, календарь — дни рождения из профиля', () => {
  const state=fixture();
  state.kids={аня:{dob:'2020-11-25'},боря:{dob:'2020-11-29'},вера:{dob:'2020-02-29'},архив:{dob:'2005-01-01'},ошибка:{dob:'2021-02-29'}};
  app.setState(state); Object.assign(app.V,{view:'week',week:'2026-11-23',day:2,calMonth:'2026-11',calYear:2026});
  app.renderWeek();
  let html=node('#main').innerHTML;
  assert.match(html,/id="age-grid-0-09:00"><span class="age-text">5 лет 11 мес\./);
  assert.match(html,/id="age-list-2-10:00"><span class="age-text">6 лет/);
  assert.ok(html.includes('День рождения · Боря, 6 лет'));
  app.renderMonth();
  html=node('#main').innerHTML;
  assert.match(html,/data-ds="2026-11-25"[^]*?class="ev birthday" title="День рождения · Аня, 6 лет"/);
  context.requestAnimationFrame=()=>1;
  app.renderYear();
  assert.match(node('#main').innerHTML,/data-ds="2026-11-25" title="День рождения · Аня, 6 лет"[^]*?class="birthday-mark"/);
  app.openDayInfo('2026-11-29');
  assert.ok(node('dialog').innerHTML.includes('День рождения · Боря, 6 лет'));
  assert.ok(node('dialog').innerHTML.includes('Занятий нет'));
  assert.equal(app.birthdaysBetween('2027-02-28','2027-03-01').length,0);
  assert.equal(app.birthdaysBetween('2028-02-29','2028-02-29')[0].name,'Вера');
  assert.equal(app.birthdaysBetween('2019-11-25','2019-11-29').length,0);
  assert.equal(app.birthdaysBetween('2026-12-28','2027-01-03')[0].date,'2027-01-01');
  assert.equal(state.events.length,0);
});
test('снятие галочки переносит только выбранные дни и сохраняет результат', () => {
  const s=fixture(), saved=new Map(); app.setState(s); context.scrollTo=()=>{}; context.localStorage.setItem=(k,v)=>saved.set(k,v);
  app.openKidMove('аня','2026-11-23'); const cb=node('day2'); cb.checked=false; cb.onchange();
  assert.ok(node('#kmSum').innerHTML.includes('<b>1</b>'));
  node('#kmGo').onclick();
  assert.equal(s.weeks['2026-11-30'].d[0]['09:00'],'Вера'); // занятое время не заменяется
  assert.equal(s.weeks['2026-11-30'].d[4]['11:00'],'Аня');
  assert.ok(!s.weeks['2026-11-30'].d[2]); assert.equal(s.weeks['2026-11-23'].d[2]['10:00'],'Аня');
  const restored=JSON.parse(saved.get('kirill-schedule-app-v1')); assert.equal(restored.weeks['2026-11-30'].d[4]['11:00'],'Аня');
});
test('предпросмотр показывает исходную запись и сохраняет занятой слот до подтверждения', () => {
  const s=fixture(), before=JSON.stringify(s); app.setState(s); app.openKidMove('аня','2026-11-23');
  const h=node('#kmBox').innerHTML;
  assert.ok(h.includes('Сейчас · Пн')); assert.ok(h.includes('Следующая неделя')); assert.ok(h.includes('Занято — оставляем Вера'));
  assert.equal(JSON.stringify(s),before);
});
test('линия времени выбирает ближайшее занятие на границах времени', () => {
  assert.equal(app.nextSessionIndex(['09:00','10:00','11:00'],'08:59'),0);
  assert.equal(app.nextSessionIndex(['09:00','10:00','11:00'],'10:00'),1);
  assert.equal(app.nextSessionIndex(['09:00','10:00','11:00'],'10:01'),2);
  assert.equal(app.nextSessionIndex(['09:00','10:00','11:00'],'11:01'),-1);
  assert.equal(app.nextSessionIndex([],'10:00'),-1);
});
test('линия Сейчас перемещается к следующей записи и скрывается на другом дне', () => {
  const RealDate=context.Date;
  context.Date=class extends Date {constructor(...args){super(...(args.length?args:['2026-11-25T10:30:00']));}};
  const list=node('.hlist[data-date]'), marker=node('#homeNow'); list.dataset.date='2026-11-25';
  const rows=['09:00','11:00'].map(time=>({dataset:{time},classList:{toggle(c,v){this.selected=v;},remove(){this.selected=false;}}}));
  list.querySelectorAll=()=>rows; list.insertBefore=(el,ref)=>{list.markerBefore=ref;};
  app.updateHomeClock(); assert.equal(marker.hidden,false); assert.ok(marker.textContent.includes('10:30')); assert.equal(list.markerBefore,rows[1]); assert.equal(rows[1].classList.selected,true);
  list.dataset.date='2026-11-26'; app.updateHomeClock(); assert.equal(marker.hidden,true); assert.equal(rows[1].classList.selected,false);
  context.Date=RealDate;
});
test('отмена доступна отдельной кнопкой и срабатывает только один раз', () => {
  let count=0; app.toast('Перенесено: 1',{label:'Отменить',fn:()=>count++});
  assert.ok(node('#toast').innerHTML.includes('<button')); assert.equal(node('#toast').onclick,null);
  const undo=node('.toast-action'); undo.onclick(); undo.onclick(); assert.equal(count,1);
});

(async () => {
  let abort, timer, cleared=false;
  context.AbortController=class {constructor(){this.signal={};} abort(){abort();}};
  context.setTimeout=(fn,ms)=>{assert.equal(ms,20000);timer=fn;return 42;};
  context.clearTimeout=id=>{assert.equal(id,42);cleared=true;};
  context.fetch=()=>new Promise((resolve,reject)=>{abort=()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'}));});
  const pending=app.ghFetch('https://example.invalid',{}); timer();
  await assert.rejects(pending,/20 секунд/); assert.ok(cleared);
  passed++; console.log('✓ зависший сетевой запрос завершается и освобождает таймер');
  context.fetch=async()=>({ok:true,status:200,text:async()=>'{"ok":true}'});
  const response=await app.ghFetch('https://example.invalid',{}); assert.equal((await response.json()).ok,true);
  passed++; console.log('✓ успешная синхронизация читает ответ полностью');
  console.log(`\n${passed} проверок пройдено`);
})().catch(e=>{console.error(e);process.exitCode=1;});
