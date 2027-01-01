// node app/logic.test.js
const assert = require('assert');
const L = require('./logic.js');
const DEF = require('./programme-defaut.js');
const clone = o => JSON.parse(JSON.stringify(o));

// Étalonnage : volume réel, réserve au point d'arrêt pour les objectifs, restauration sans perte.
{
  L.setProgram(DEF);
  const key='2026-11-23|mardi', id='legcurlassis', e={id};
  const set={kg:35,reps:17,done:true,rir:0,calibration:{mark:12,guess:2}};
  const logs={[key]:{done:true,ex:{[id]:[set]}}};
  const restored=L.migrate({v:2,logs,program:DEF},DEF,'2026-11-30').logs;
  const sets=restored[key].ex[id];
  assert.deepStrictEqual(sets,[set]);
  assert.strictEqual(L.performanceRows(restored,id)[0].volume,595);
  assert.deepStrictEqual(L.lastCalibration(restored,id),{date:'2026-11-23',time:0,guess:2,extra:5});
  const ref=L.pastTimes(restored,e,'mardi','2026-11-30',1)[0].sets;
  assert.deepStrictEqual(ref,[{kg:35,reps:12,done:true,rir:5}]);
  assert.strictEqual(L.effortOf(ref,'2'),'up');
  assert.strictEqual(L.trendRow(sets,1,[10,15],'2',key).reps,12);
  assert.strictEqual(L.firstSetAdvice(e,sets,'2',false),null);
  assert.strictEqual(L.correctedSets(sets,[{kg:35,reps:11}]),null);
  restored[key].ex[id]=L.correctedSets(sets,[{kg:35,reps:12}]);
  assert.strictEqual(L.lastCalibration(restored,id).extra,0);
  assert.strictEqual(sets[0].reps,17);
  logs[key].ex[id]=[{rir:5},{rir:4},{rir:4,rirPlus:true},{rirUnknown:true},
    {...set,stop:true},{...set,calibration:{mark:18,guess:1}},{...set,calibration:{mark:10,guess:-1}}];
  const clean=L.migrate({v:2,logs,program:DEF},DEF,'2026-11-30').logs;
  assert.deepStrictEqual(clean[key].ex[id].slice(0,4),logs[key].ex[id].slice(0,4));
  assert.strictEqual(L.lastCalibration(clean,id),undefined);
  assert.strictEqual(clean[key].ex[id][4].rir,undefined);
}

{
  const p=clone(DEF), date='2026-02-16', start='2026-02-23';
  p.start='2026-01-05';
  const e=p.sessions[0].ex.find(x=>x.big);
  p.sessions=[{id:'a',name:'A',ex:[e]}];
  delete p.linked; delete p.advice; delete p.keyLifts;
  L.setProgram(p);
  const db={logs:{},fatigue:{[date]:{count:0}},program:p,v:2};
  for(let i=0;i<7;i++) {
    const light=i===6;
    db.logs[L.addDays(p.start,i*7)+'|a']={done:true,light,ex:{[e.id]:
      Array.from({length:light?2:3},()=>({done:true,reps:9,kg:40,rir:2}))}};
  }
  const options=()=>L.blockOptions(db,L.cycleReport(db,1,date),date);
  const m=p.mesos[2];
  // Raccourci « Bilan » de l'Accueil : seulement quand il y a un choix à faire
  const pending=(d=date)=>L.pendingBlock(db,d)?.from;
  assert.match(L.fatigueAdvice(2,7).text,/allégée prévue/);
  db.fatigue[date]={count:1,pain:4};
  assert.deepStrictEqual(options().choices,[{kind:'ease'}]);
  assert.strictEqual(pending(),1);
  assert.strictEqual(pending('2026-02-02'),undefined,'semaine 5 : trop tôt');
  assert.strictEqual(pending(L.addDays(start,7)),undefined,'semaine 9 : trop tard');
  m.adapt={kind:'ease'};
  assert.strictEqual(pending(),undefined,'choix déjà fait');
  delete m.adapt;
  db.logs[start+'|a']={start:1,ex:{}};
  assert.strictEqual(pending(start),undefined,'bloc suivant commencé');
  delete db.logs[start+'|a'];
  db.fatigue[date]={count:0};
  assert.strictEqual(pending(),undefined,'rien à ajuster');
  assert.deepStrictEqual(options().choices,[],'plus d\'ajout de série en plateau (20/12/2026)');
  const last=db.logs['2026-02-09|a'].ex[e.id][0];
  delete last.rir;
  assert.deepStrictEqual(options().choices,[]);
  last.rir=2;
  last.reps=10;
  assert.deepStrictEqual(options().choices,[{kind:'force'}]);
  m.adapt=options().choices[0];
  assert.deepStrictEqual(L.rangeFor(8,e),[4,6]);
  assert.deepStrictEqual(L.rangeFor(9,e),m.bigR);
  assert.deepStrictEqual(L.rangeFor(8,{...e,noFail:true}),m.bigR);
  delete m.adapt;
  last.reps=9;
  assert.deepStrictEqual(options().choices,[]);
  m.adapt={kind:'volume',id:e.id}; // adaptation enregistrée avant le 20/12/2026 : plus proposée, toujours lue
  assert.deepStrictEqual(L.validateProgram(p),[]);
  assert.deepStrictEqual(L.migrate(clone(db),DEF,date).program.mesos[2].adapt,m.adapt);
  assert.strictEqual(L.setsFor(8,e),4);
  assert.strictEqual(L.setsFor(8,e,2),3);
  assert.strictEqual(L.setsFor(8,e,3),2);
  assert.strictEqual(L.setsFor(13,e),2);
  assert.strictEqual(L.setsFor(13,{...e,s:4}),2);
  assert.strictEqual(L.setsFor(14,e),3);
  assert.strictEqual(L.plannedWeekly(8).pecs,4);
  delete m.adapt;
  db.fatigue[date].count=2;
  assert.deepStrictEqual(options().choices,[{kind:'ease'}]);
  m.adapt=options().choices[0];
  assert.strictEqual(L.setsFor(8,e),2);
  assert.strictEqual(L.setsFor(9,e),3);
  assert.strictEqual(L.rirFor(8,{iso:true}),'2');
  delete m.adapt;
  db.logs[start+'|a']={ex:{}};
  assert.ok(options());
  db.logs[start+'|a'].checkin={epaules:1};
  assert.strictEqual(options(),null);
  db.logs[start+'|a']={start:1,ex:{}};
  assert.strictEqual(options(),null);
  delete db.logs[start+'|a'];
  delete db.logs[date+'|a'];
  db.fatigue['2026-02-02']={count:3};
  db.fatigue['2026-02-09']={count:0};
  db.logs['2026-02-09|a'].light=true;
  assert.deepStrictEqual(L.earlyRestart(db,'2026-02-09'),{start:date,original:start,from:8});
  assert.deepStrictEqual(L.blockOptions(db,L.cycleReport(db,1,'2026-02-09'),'2026-02-09').choices,[]);
  assert.strictEqual(pending('2026-02-09'),1,'semaines allégées à regrouper');
  db.fatigue['2026-02-09'].count=2;
  assert.strictEqual(L.earlyRestart(db,'2026-02-09'),null);
  L.setProgram(DEF);
}

{
  const v={name:'Test',muscle:'dos',sets:2,min:8,max:10,rest:60,step:2,kind:'poly',joints:[],patterns:[]};
  const e=L.personalExercise('perso-test',v);
  assert.strictEqual(e.inc,2);
  assert(!L.personalExercise('perso-test',{...v,min:11}));
  assert(!L.personalExercise('perso-test',{...v,joints:['?']}));
  assert.strictEqual(L.personalExercise('perso-test',{...v,seconds:true}).unit,'s');
}
{
  L.setProgram(DEF);
  const plan={sessions:[{name:'A',ex:[{s:3,pair:true,muscles:{dos:1,biceps:.5}},{s:2,muscles:{biceps:1}}]}]};
  const v=L.draftVolume(plan,1);
  assert.strictEqual(v.total,5);
  assert.strictEqual(v.muscles.biceps,3.5);
  assert.strictEqual(v.frequency.biceps,1);
  assert.strictEqual(L.draftVolume(plan,7).total,3);
  assert.strictEqual(L.draftVolume(plan,1,3).total,3);
}
{
  const p=clone(DEF);p.start='2026-01-05';L.setProgram(p);
  assert.strictEqual(L.cycleBlocks()[0].to,7);
  const logs={}, db={logs,daily:{'2026-01-05':{oiseau:true}}};
  for(const [d,kg] of [['2026-01-05',10],['2026-01-12',12],['2026-02-16',30],['2026-02-23',50]]) {
    logs[d+'|test']={done:true,light:kg===30,ex:{demo:[{kg,reps:10,done:true}]},trendMeta:{demo:{n:1,range:'8-12',target:'2'}},checkin:{test:1}};
  }
  const r=L.cycleReport(db,1,'2026-02-23');
  assert(r.closed);assert.strictEqual(r.sessions,3);assert.strictEqual(r.light,1);
  assert.strictEqual(r.daily,1);assert.strictEqual(r.orange,3);assert.strictEqual(r.volume,520);
  assert.strictEqual(r.exercises[0].last,16);
  // Bilan : meilleure série de la première et de la dernière séance, semaine allégée exclue
  assert.deepStrictEqual([r.exercises[0].start,r.exercises[0].now],[{kg:10,reps:10},{kg:12,reps:10}]);
  assert.deepStrictEqual(L.topSet([{done:true,kg:40,reps:8},{done:true,kg:42.5,reps:8},{kg:90,reps:9}]),{kg:42.5,reps:8});
  assert.deepStrictEqual(L.topSet([{done:true,kg:0,reps:8},{done:true,kg:0,reps:11}]),{kg:0,reps:11},'poids du corps : le plus de répétitions');
  logs['2026-01-12|test'].ex.demo[0].reps=9;
  assert.strictEqual(L.cycleReport(db,1,'2026-02-23').volume,508);
  L.setProgram(DEF);
}
{
  const r={sessions:3,red:1,fatigue:[{week:3,count:2}],exercises:[{id:'a',state:'up',flagged:true},{id:'b',state:'plateau'}]};
  const a=L.blockRecommendations(r);
  assert.deepStrictEqual(a.map(x=>x.items.map(y=>y.id)),[['a'],[],['b']]);
  assert.deepStrictEqual(L.blockRecommendations({...r,sessions:0,red:0}),[]);
  assert.strictEqual(L.blockRecommendations({...r,red:0,fatigue:[],exercises:[{state:'none'}]}).length,1);
  assert.deepStrictEqual(L.blockRecommendations({...r,red:0,fatigue:[],exercises:['up','build','steady'].map(state=>({id:state,state}))}),[],
    'rien à surveiller : ces exercices ne figurent que dans leur séance');
}
{
  const t={state:'plateau',rows:[{kg:25}]};
  assert.strictEqual(L.plateauOptions(t,false,false).target,22.5);
  assert(!L.plateauOptions(t,true,false));
  assert(!L.plateauOptions(t,false,true));
  assert(!L.plateauOptions({...t,state:'none'},false,false));
  assert.strictEqual(L.plateauOptions({...t,rows:[{kg:0}]},false,false).target,null);
  assert.deepStrictEqual(L.cleanPlateau({bad:{action:'ease',target:-1},ok:{action:'keep'}}),{ok:{action:'keep'}});
  const s=DEF.sessions[0], e=s.ex[0], logs={};
  for(const key of ['2026-01-05','2026-01-12']) logs[key+'|'+s.id]={done:true,ex:{[e.id]:[{done:true,kg:25,reps:9}]}};
  logs['2026-01-12|'+s.id].plateau={[e.id]:{action:'ease',target:22.5}};
  assert.strictEqual(L.pastTimes(logs,e,s.id,'2026-01-19',1).length,1);
  assert.strictEqual(L.lastReference(logs,e.id).key,'2026-01-05');
  const p=clone(DEF); p.start='2026-01-05'; L.setProgram(p);
  const restored=L.migrate(clone({v:2,logs,program:p,profile:{}}),DEF,'2026-01-12');
  const report=L.cycleReport(restored,1,'2026-01-12');
  assert.strictEqual(report.volume,450);
  assert.strictEqual(report.exercises[0].ease,1);
  assert.strictEqual(L.pastTimes(restored.logs,e,s.id,'2026-01-19',1).length,1);
  L.setProgram(DEF);
}
{
  const monday='2026-03-02', saturday='2026-03-07', k=monday+'|test';
  const l={start:new Date(monday+'T23:45:00').getTime(),ex:{a:[{kg:5,reps:8,done:true}],b:[{kg:7,reps:6,done:true}]}};
  L.setSessionDone(l,true,saturday);
  assert.strictEqual(l.date,monday);
  L.setSessionDone(l,false,saturday);
  assert.strictEqual(l.date,monday);
  L.setSessionDone(l,true,saturday);
  assert.strictEqual(l.date,monday);
  const old={...l,date:saturday}, logs={[k]:old};
  assert.deepStrictEqual(L.sessionDateIssues(logs,saturday),[{k,day:monday}]);
  assert.strictEqual(L.sessionDateIssues({[k]:{...old,done:false}},saturday).length,1);
  assert(!L.withSessionDate(old,'2026-03-08',saturday));
  assert(!L.withSessionDate(old,'2026-02-31',saturday));
  const fixed=L.withSessionDate(old,'2026-03-03',saturday);
  assert.strictEqual(fixed.ex,l.ex);
  assert.strictEqual(fixed.start,l.start);
  assert.strictEqual(old.date,saturday);
  L.setSessionDone(fixed,false,saturday);L.setSessionDone(fixed,true,saturday);
  const restored=L.migrate({v:2,logs:{[k]:fixed}},DEF,saturday);
  assert.deepStrictEqual(L.sessionDateIssues(restored.logs,saturday),[]);
  for(const id of ['a','b']) assert.strictEqual(L.performanceRows(restored.logs,id)[0].date,'2026-03-03');
  assert(L.isTrainingDay('2026-03-03',restored.logs,[]));
  assert(!L.isTrainingDay(monday,restored.logs,[]));
  const empty={};L.setSessionDone(empty,true,saturday);assert.strictEqual(empty.date,saturday);
}
{
  const k='2026-03-02|test', start=new Date('2026-03-02T18:00:00').getTime();
  const logs={[k]:{done:true,start,date:'2026-03-07',ex:{x:[{kg:10,reps:10,done:true}]}},'2026-03-02|sautee':{done:true,date:'2026-03-04',ex:{}},'2026-03-02|copy':{start,ex:{}},'2026-03-02|empty':{ex:{}}};
  const days=L.calendarDays(logs,'2026-03','2026-03-07');
  assert.strictEqual(days['2026-03-07'][0].warning,true);
  assert.strictEqual(days['2026-03-02'][0].done,false);
  assert.strictEqual(Object.keys(days).length,2);
  logs[k]=L.withSessionDate(logs[k],'2026-03-02','2026-03-07');
  const moved=L.calendarDays(logs,'2026-03','2026-03-07');
  assert.strictEqual(moved['2026-03-02'].length,2);
  assert(!moved['2026-03-07']);
  assert(moved['2026-03-02'].every(x=>!x.warning));
  assert.deepStrictEqual(L.calendarDays(logs,'2026-04','2026-04-30'),{});
  assert.strictEqual(L.adjacentMonth('2026-01',-1),'2025-12');
  assert.strictEqual(L.adjacentMonth('2024-02',1),'2024-03');
  assert.notStrictEqual(L.calendarColor('upper-a'),L.calendarColor('lower-a'));
  assert.deepStrictEqual(L.calendarInitials({a:'Pecs / Épaules',b:'Jambes A',c:'Dos / Biceps',d:'Jambes B'}),{a:'P',b:'JA',c:'D',d:'JB'});
  assert.deepStrictEqual(L.calendarInitials({a:'Haut lourd',b:'Haut rapide mais lourd',c:' ',d:'H'}),{a:'H',b:'H',c:'•',d:'H'});
}
{
  const lib=require('./catalogue'), start='2027-01-04';
  const create=(w=24,ids=['a','b'])=>L.manualProgram('Test',start,w,ids,lib.BLOCKS);
  for(const w of [6,12,18,24]) {
    const p=create(w);
    assert(L.validManualDraft(p));assert(L.validateProgram(p).length);
    // Blocs de 6 semaines de travail, aucune semaine allégée prévue (choix de l'utilisateur, 20/12/2026)
    assert.strictEqual(p.mesos.at(-1).to,w);assert(p.mesos.every(m=>!m.deload));assert.strictEqual(p.mesos.length,w/6);
    assert.strictEqual(L.manualSummary(p).empty.length,2);
    const db=L.migrate({v:2,logs:{},profile:{},program:DEF,manualDraft:p},DEF,start);
    assert.deepStrictEqual(db.manualDraft,p);
    assert.notStrictEqual(db.program.name,'Test');
    p.sessions[0].ex=clone(DEF.sessions[0].ex.slice(0,2));
    p.sessions[0].ex.forEach(e=>{delete e.pair;delete e.pairRest;});
    assert(L.setPair(p,'a',0,60));
    p.sessions[1].ex=[clone(p.sessions[0].ex[0])];
    p.sessions.forEach(s=>s.dow=1);
    assert.deepStrictEqual(L.manualSummary(p).repeated,[1]);
    assert.deepStrictEqual(L.validateProgram(p),[]);
  }
  const schedule={next:create(),manualDraft:create(6)};
  assert(!L.cancelManualPlan(schedule));
  assert.strictEqual(schedule.manualDraft.weeks,6);
  delete schedule.manualDraft;
  assert(L.cancelManualPlan(schedule));
  assert(!schedule.next && schedule.manualDraft.weeks===24);
  assert.strictEqual(L.manualSummary(create()).end,'2027-06-20');
  assert.strictEqual(L.manualSummary({...create(),start:'2027-01-06'}).end,'2027-06-20');
  assert(!create(5));assert(!create(6,[]));assert(!create(6,['a','a']));
  assert(!create(6,['a','b','c','d','e','f','g','h']));
  assert(!L.validManualDraft({...create(),sessions:[null]}));
  assert(!L.validManualDraft({...create(),name:''}));
}
{
  const p=L.manualProgram('Cycles','2026-01-05',12,['a'],require('./catalogue.js').BLOCKS);
  const groups=L.cycleGroups(p), a=groups[0].work;
  Object.assign(a,{to:2,isoR:[13,17],weekly:[['3','2'],['1','0-1']],cut:75,lightRir:'4'});
  assert(groups.every(g=>!g.lights.length));
  groups[0].lights=[{id:'A1',name:'Semaine allégée',from:7,to:7,deload:true,phase:'Récupération'}]; // case cochée dans l'écran Mésocycles
  const plan=L.cyclePlan(p,groups);
  assert(L.validManualDraft(plan));
  assert.deepStrictEqual(plan.mesos.map(m=>[m.from,m.to]),[[1,2],[3,3],[4,9]]);
  assert.equal(p.mesos[0].to,6);
  L.setProgram(plan);
  const iso={iso:true,s:4,r:[6,8],ranges:[]};
  assert.deepStrictEqual(L.rangeFor(2,iso),[13,17]);
  assert.deepStrictEqual(L.rangeFor(2,{...iso,ranges:undefined}),[6,8]);
  assert.equal(L.rirFor(2,iso),'0-1');
  assert.equal(L.rirFor(2,iso,2),'2');
  assert.equal(L.rirFor(1,{big:true}),'3');
  assert.equal(L.rirFor(3,iso),'4');
  assert.equal(L.setsFor(3,iso),1);
  assert.equal(L.setsFor(2,iso,3),1);
  assert.equal(L.programCalendar().length,9);
  assert.deepStrictEqual(L.cycleBlocks().map(b=>[b.from,b.to]),[[1,3],[4,9]]);
  const variable={iso:true,s:3,r:[10,12],ranges:[{from:7,r:[8,10]}],extra:{from:7,to:8,s:1}};
  assert.deepStrictEqual(L.rangeFor(4,variable),[8,10]);
  assert.equal(L.setsFor(4,variable),4);
  assert.deepStrictEqual(L.rangeFor(1,{...variable,tempo:'3010'}),[10,12]);
  assert.equal(L.rirFor(2,{...iso,noFail:true}),'2-3');
  assert.equal(L.setsFor(1,{...iso,s:1},3),1);
  assert.equal(L.nextDeload(4),null);
  const moved=L.cyclePlan(plan,L.cycleGroups(plan).reverse());
  L.setProgram(moved);
  assert.deepStrictEqual(L.rangeFor(1,variable),[8,10]);
  assert.equal(L.rirFor(8,iso),'0-1');
  assert.equal(L.rirFor(9,iso),'4');
  L.setProgram(plan);
  assert(!L.blockStarted({'2026-01-05|a':{ex:{}}},p.start));
  assert(L.blockStarted({'2026-01-05|a':{done:true}},p.start));
  for(const bad of [{cut:100},{isoR:[12,8]},{weekly:[]},{lightRir:'6'}]){
    const x=clone(plan);Object.assign(x.mesos[0],bad);assert(!L.validManualDraft(x));
  }
  L.setProgram(DEF);
}

// Éditeur de programmes : historique, indépendance et application différée.
{
  const lib=require('./catalogue.js'), p=clone(DEF), s=p.sessions[0], e=s.ex[0];
  const key='2026-12-07', next='2026-12-14', k=key+'|'+s.id;
  const sets=[{done:true,kg:12,reps:9}], logs={[k]:{done:true,ex:{[e.id]:sets},trendMeta:{[e.id]:{n:1,range:'8-12'}}}};
  const q=clone(p), copy=L.editorSession(q,s,'test-copy','Copie','');
  assert.deepStrictEqual(L.validateProgram(q),[]);
  assert.notStrictEqual(copy.ex[0],e);
  assert.strictEqual(copy.dow,undefined);
  assert.deepStrictEqual(L.editorWeek(logs,key,p,q),{started:true,locked:false});
  L.setProgram(q);
  assert.deepStrictEqual(L.pastTimes(logs,copy.ex[0],copy.id,next,1),[]);
  const ref=L.lastReference(logs,e.id);
  assert(L.canResume(ref,1,'8-12'));
  assert(!L.canResume(ref,2,'8-12'));
  assert(!L.canResume(ref,1,'6-8'));
  copy.ex[0].resumeSid=s.id;copy.ex[0].resumeUntil=key;
  assert.strictEqual(L.pastTimes(logs,copy.ex[0],copy.id,next,1).length,1);
  assert(!L.referenceAllowed(q,copy.ex[0],copy.id,s.id,next,logs[k]));
  q.sessions[0].name='Nouveau nom';
  assert(L.editorWeek(logs,key,p,q).locked);
  q.sessions[0].ex[0].s=e.s===1?2:1;
  const db={v:2,logs,profile:{start:null},program:p,pendingEdit:{date:next,program:q},next:clone(DEF)};
  const back=L.migrate(clone(db),DEF,key);
  assert.strictEqual(back.pendingEdit.date,next);
  L.installEdit(back,back.pendingEdit.program,next);
  assert(!back.pendingEdit && back.next && back.prev);
  assert.strictEqual(back.logs[k].recorded.name,s.name);
  assert.deepStrictEqual(back.logs[k].ex[e.id],sets);
  assert.strictEqual(back.program.sessions[0].ex[0].since,next);
  assert.strictEqual(L.migrate(clone(back),DEF,next).logs[k].recorded.name,s.name);
  const draft=clone(p), first=draft.sessions[0];
  first.ex[0].pair=true;first.ex[0].pairRest=45;
  L.removePart(draft,first,1);
  assert(!first.ex[0].pair && !first.ex[0].pairRest);
  while(draft.sessions.length>1) assert(L.removePart(draft,draft.sessions[0],null));
  assert(!L.removePart(draft,draft.sessions[0],null));
  assert.deepStrictEqual(L.validateProgram(draft),[]);
  assert(L.editorStatus(lib.CATALOGUE[0],{refused:[lib.CATALOGUE[0].id]},[],1));
  assert(L.editorStatus(lib.CATALOGUE[0],{equipment:[]},[],1));
  L.setProgram(DEF);
}

// Télécommande réelle : une commande ne doit jamais cocher deux séries.
{
  const src = require('fs').readFileSync(__dirname+'/watch.js','utf8');
  const log = {ex:{test:[]}}, key = '2026-12-14';
  const w = {key,sid:'A',page:'test',last:0,audio:{paused:false,pause(){this.paused=true;}}};
  const ui = {tab:'work',focus:true,open:'test',sid:'A',watch:w};
  const reps = {value:'',placeholder:'8-12',validity:{}};
  const row = {querySelector:s=>s.includes('kg')?{valueAsNumber:60}:s.includes('reps')?reps:{dataset:{ex:'test',i:'0'}}};
  let calls = 0;
  const ctx = require('vm').createContext({ui,db:{logs:{[key+'|A']:log}},wk:()=>key,
    window:{addEventListener(){}}, document:{querySelector:()=>null}, navigator:{mediaSession:{}},
    $:()=>row,curPage:()=>['test'],beep(){},tick(){},
    toggleSet(id,i){calls++;log.ex[id][i]={done:!log.ex[id][i]?.done};}});
  require('vm').runInContext(src,ctx);
  ctx.watchNotice=()=>{};
  const next=()=>ctx.watchCommand(w,'nexttrack');
  next(); assert.equal(calls,0);
  reps.placeholder='10'; next(); next(); assert.equal(calls,1);
  w.last=0;ctx.watchCommand(w,'previoustrack');assert.equal(calls,2);
  w.last=0;ctx.watchCommand(w,'previoustrack');assert.equal(calls,2);
  // Guide de tempo ouvert : la série se valide quand même. Autre fenêtre : jamais
  const plain=ctx.document.querySelector; log.ex.test=[];
  for (const [cls,n] of [['hist-dialog',2],['guide',3]]) { w.last=0; ctx.document.querySelector=q=>q.startsWith('dialog[open]') && !q.includes(':not(.'+cls+')') ? {} : null; next(); assert.equal(calls,n,cls); }
  ctx.document.querySelector=plain; calls=2;
  ui.rest={end:Date.now()+30000};next();assert.equal(calls,2);
  ctx.watchCommand(w,'pause');assert(ui.rest.pausedMs>0);
  ctx.watchResumeRest();assert(!ui.rest.pausedMs && ui.rest.end>Date.now());
  ui.watch=null;next();assert.equal(calls,2);
}

// Prototype isolé de la montre. Temps fictif, commandes Android simulées.
{
  const html = require('fs').readFileSync(__dirname+'/test-coros.html','utf8');
  const src = html.split('<script>')[1].split('</script>')[0];
  new (require('vm').Script)(src);
  assert(!/localStorage|indexedDB|fetch\(/.test(src));
  const {initial,simulate,remaining} = require('vm').runInNewContext(
    src.slice(src.indexOf('const initial'),src.indexOf('function logEvent'))+';({initial,simulate,remaining})');
  const s = initial();
  simulate(s,'nexttrack',10000);
  simulate(s,'nexttrack',10100);
  assert.equal(s.sets,1);
  assert.equal(remaining(s,11000),29000);
  simulate(s,'pause',15000);
  assert.equal(remaining(s,60000),25000);
  simulate(s,'play',60000);
  assert.equal(remaining(s,85000),0);
  simulate(s,'nexttrack',86000);
  assert.equal(s.sets,2);
  simulate(s,'previoustrack',88000);
  simulate(s,'previoustrack',88100);
  assert.equal(s.sets,1);
  assert.equal(remaining(s,89000),0);
}

// Parcours historique → analyse → vues, sans accès au stockage du téléphone.
{
  const context = require('vm').createContext({ assert, CIQUAL: [], bodySvg:()=>String(), navigator:{}, localStorage:{ getItem:()=>null } });
  const run = code => require('vm').runInContext(code,context);
  for (const name of ['logic','programme-defaut','catalogue','app']) {
    const src = require('fs').readFileSync(__dirname+'/'+name+'.js','utf8');
    run(name === 'app' ? src.slice(0,src.indexOf('document.addEventListener')) +
      src.slice(src.indexOf('// ---------- Analytics'),src.indexOf('function muscleStats')) : src);
  }
  run(`
    db.profile = {start:addDays(wk(),-28),trackedZones:[]};
    db.program = DEFAULT_PROGRAM; applyProgram();
    const s = P.sessions[0], e = s.ex.find(x=>x.big), sid = s.id;
    ui.sid = sid; ui.open = e.id;
    const make = day => db.logs[day+'|'+sid] = {done:true,light:false,
      ex:{[e.id]:Array.from({length:plannedSets(day,e)},()=>({kg:60,reps:10,done:true,rir:3}))}};
    make(addDays(wk(),-28)); // plateau : 21 jours au moins
    const oldest = make(addDays(wk(),-21)), middle = make(addDays(wk(),-14)), recent = make(addDays(wk(),-7));
    sessionState(); const goal = JSON.stringify(hintFor(e,sid)), logs = JSON.stringify(db.logs);
    assert.equal(trendFor(e,sid).state,'plateau');
    assert(trendSummary().includes('Plateau potentiel'));
    assert(viewWork().includes('Plateau potentiel'));
    assert(viewFocus().includes('Plateau potentiel'));
    assert.equal(JSON.stringify(hintFor(e,sid)),goal);
    assert.equal(JSON.stringify(db.logs),logs);
    // Trois séances en 14 jours : pas encore un plateau (31/12/2026)
    delete db.logs[addDays(wk(),-28)+'|'+sid]; assert.equal(trendFor(e,sid).state,'steady');
    const before = recent.ex[e.id], edits = before.map(x=>({kg:x.kg,reps:x.reps,rir:0}));
    edits[0].reps++;
    recent.ex[e.id] = correctedSets(before,edits);
    assert.equal(recent.ex[e.id][0].rir,3);
    assert.equal(before[0].reps,10);
    assert.equal(performanceRows(db.logs,e.id)[0].reps,10*before.length+1);
    assert.equal(trendFor(e,sid).state,'up');
    // Semaine démarrée en avance : le tableau montre le jour réel, pas le lundi de la clé (23/12/2026)
    {
      const kept = recent.date, k = Object.keys(db.logs).find(x=>db.logs[x]===recent), real = addDays(k.slice(0,10),-1);
      recent.date = real;
      const row = trendFor(e,sid).rows.at(-1);
      assert.deepEqual([row.key,row.date],[k.slice(0,10),real]);
      assert(trendCard(e,P.sessions.find(s=>s.id===sid),sessionState().log,week()).includes('<td>'+shortDate(real)+'</td>'));
      if (kept === undefined) delete recent.date; else recent.date = kept;
      // Séance renommée : le calendrier prend le nom actuel, l'ancien reste si elle a quitté le programme
      const old = recent.recorded;
      recent.recorded = {...P.sessions.find(s=>s.id===sid),name:'Lundi — Ancien nom'};
      assert.equal(calendarName(k),P.sessions.find(s=>s.id===sid).name);
      const gone = k.slice(0,10)+'|retiree';
      db.logs[gone] = {ex:{},recorded:{name:'Ancien nom',ex:[]}};
      assert.equal(calendarName(gone),'Ancien nom');
      delete db.logs[gone];
      if (old) recent.recorded = old; else delete recent.recorded;
    }
    assert.notEqual(JSON.stringify(hintFor(e,sid)),goal);
    assert.equal(setStats(recent.ex[e.id]).volume,setStats(before).volume+60);
    edits[0].remove = true;
    recent.ex[e.id] = correctedSets(before,edits);
    assert.equal(recent.ex[e.id].length,before.length-1);
    assert.equal(trendFor(e,sid).state,'none');
    assert.equal(hintFor(e,sid).target,null);
    recent.ex[e.id] = before;
    assert.equal(correctedSets([before[0]],[{kg:-1,reps:2}]),null);
    assert.equal(correctedSets([before[0]],[{kg:2,reps:1.5}]),null);
    assert.equal(correctedSets([before[0]],[{kg:0,reps:0}]),null);
    assert.equal(correctedSets([before[0]],[{remove:true}]).length,0);
    const changed = correctedSets([{...before[0],stop:true},{}],[{kg:22.5,reps:11}]);
    assert.equal(changed[0].kg,22.5);
    assert(changed[0].stop);
    assert.equal(changed.length,2);
    // Chaque état a son signe et garde son nom écrit
    for (const [state,name] of Object.entries(TREND_NAMES)) assert(TREND_SIGNS[state] && trendBadge({state}).endsWith('</i>'+name+'</span>'));
    captureTrendMeta(sessionState());
    assert.equal(sessionState().log.trendMeta[e.id].n,plannedSets(wk(),e));
    // Séance terminée sans aucune série : ignorée, l'historique continue. Exercice seul non fait : nouvelle référence, comme avant (01/01/2027)
    {
      const kept = recent.ex, avant = JSON.stringify(trendFor(e,sid)), k = addDays(wk(),-7)+'|'+sid;
      recent.ex = {}; const vide = JSON.stringify(trendFor(e,sid));
      delete db.logs[k]; assert.equal(vide,JSON.stringify(trendFor(e,sid)));
      assert(trendFor(e,sid).rows.length>1);
      db.logs[k] = recent; recent.ex = {[s.ex.find(x=>x.id!==e.id).id]:[{kg:10,reps:10,done:true}]};
      assert.equal(trendFor(e,sid).reason,'Nouvelle référence nécessaire.');
      recent.ex = kept; assert.equal(JSON.stringify(trendFor(e,sid)),avant);
      // Exercice adapté pour les genoux : ce n'est pas un manque d'historique
      const adapte = trendFor({...e,rehab:{s:2}},sid);
      assert.equal(adapte.state,'pause'); assert(trendBadge(adapte).includes('Comparaison en pause'));
    }
    middle.light = true;
    assert.equal(trendFor(e,sid).count,2);
    middle.light = false; middle.done = false;
    assert.equal(trendFor(e,sid).count,1);
    middle.done = true; recent.ex[e.id][0].reps++;
    assert.equal(trendFor(e,sid).state,'up');
    const current = sessionState(), log = current.log;
    const oldJournal = decisionJournal(e.id);
    assert.equal(oldJournal.split('Reconstitué').length-1,3);
    assert(!oldJournal.includes('Objectif de départ'));
    const first = {kg:60,reps:10,done:true,rir:0};
    log.ex[e.id] = [first];
    rememberStart(log,e,sid);
    const entry = log.decisions[e.id];
    assert(entry.goal.endsWith(hintFor(e,sid).text));
    assert(entry.goal.includes('à la dernière série'));
    assert(entry.advice.includes('réduire la charge'));
    first.rir = 5; rememberStart(log,e,sid);
    assert.equal(entry.advice,'','plus de conseil de hausse avant la 2e série (20/12/2026)');
    first.rir = 0; rememberStart(log,e,sid);
    const advice = entry.advice;
    while(log.ex[e.id].length<plannedSets(wk(),e)) log.ex[e.id].push({...first});
    first.rir = 1; rememberStart(log,e,sid);
    assert.equal(entry.advice,advice);
    log.done = true; log.date = today(); finishJournal(current);
    assert(entry.reason);
    // Historique et journal dans Progrès seulement, jamais pendant la séance (23/12/2026)
    ui.open = e.id;
    const page = viewFocus();
    assert(page.includes('Note perso') && !/Dernières séances|Journal/.test(page));
    assert.equal(decisionJournal(e.id).split('Reconstitué').length-1,3);
    db.profile.trackedZones = [{id:'test',label:'<test>',tags:exTags(e)}];
    log.checkin = {test:2}; finishJournal(current);
    assert.equal(entry.state,'protect');
    assert(decisionJournal(e.id).includes('&lt;test&gt;'));
    assert(!decisionJournal(e.id).includes('<test>'));
    const restored = migrate(JSON.parse(stored()),DEFAULT_PROGRAM,today());
    assert.equal(restored.logs[wk()+'|'+sid].decisions[e.id].advice,advice);
    assert.equal(Object.keys(cleanDecisions({constructor:{}, bad:42})).length,0);
    delete log.checkin.test; finishJournal(current);
    assert.equal(entry.joints,'');
  `);
}

assert.deepStrictEqual(L.validateProgram(DEF), [], 'le programme par défaut doit être valide');
L.setProgram(DEF);
{
  const row = (reps = 10, rir = 2, kg = 60) => L.trendRow([0,1,2].map(() => ({done:true, reps, rir, kg})),3,[8,12],'2');
  const a = row(), trend = (rows, opts) => L.exerciseTrend(rows,opts);
  const check = (rows, state, opts) => assert.strictEqual(trend(rows,opts).state,state);
  assert.strictEqual(a.best,80);
  assert.strictEqual(a.volume,1800);
  assert.strictEqual(a.min,2);
  assert.strictEqual(a.drop,0);
  // Écart affiché en reps : + si la dernière série monte, − si elle baisse, rien si les charges varient (23/12/2026)
  const gap = (...sets) => L.trendRow(sets.map(([reps,kg=5]) => ({done:true,reps,kg})),sets.length,[20,50],'1').gap;
  assert.deepStrictEqual([gap([27],[28]),gap([28],[28]),gap([27],[25]),gap([27],[28,6]),gap([27])],[1,0,-2,null,null]);
  check([a],'none');
  check([a,a],'steady');
  check([a,a,a],'plateau');
  check([a,a,a],'steady',{fatigue:3});
  check([a,a,a],'steady',{light:true});
  for (const protection of ['watch','protect']) check([a,a,a],'protect',{protection});
  check([a,a,row(11)],'up');
  check([a,row(10,2,62.5)],'up');
  check([a,row(9,2,62.5)],'build');
  check([a,row(11,0)],'build');
  check([a,row(9),row(8)],'down');
  check([a,row(10,1),row(10,0)],'down');
  check([a,row(10,2,55),row(10,2,50)],'down');
  check([a,row(9),a],'up');
  check([a,a,row(9)],'steady');
  assert.strictEqual(trend([a,row(10,3),row(10,3)]).count,1);
  check([a,a,null,a],'none');
  check([a,a,{...a,n:4}],'none');
  check([a,a,{...a,range:'6-8'}],'none');
  check([a,a,{...a,kg:null}],'none');
  const mixed = (weights) => L.trendRow(weights.map(kg => ({done:true,kg,reps:10})),3,[8,12],'2');
  const partial = mixed([60,60,65]);
  check([a,a,partial],'build');
  assert.deepStrictEqual(trend([a,a,partial]).rows,[a,a,partial]);
  check([a,partial,mixed([65,65,60])],'build');
  check([a,partial,row(10,2,65)],'up');
  check([a,partial,a,a],'steady');
  check([partial],'none');
  check([a,mixed([60,60,55])],'none');
  check([a,null,partial],'none');
  check([a,partial],'protect',{protection:'watch'});
  check([row(10,2,0),row(11,2,0)],'up');
  check(Array(3).fill(row(10,null)),'plateau');
  const set = {done:true,kg:60,reps:10,rir:2};
  assert.strictEqual(L.trendRow([set],2,[8,12],'2'),null);
  assert.strictEqual(L.trendRow([{...set,stop:true}],1,[8,12],'2'),null);
  assert.strictEqual(L.trendRow([set,{...set,kg:65}],2,[8,12],'2').kg,null);
}
{
  const first = Object.freeze({ done: true, kg: 60, reps: 10, rir: 4 });
  const suggest = (change = {}, target = '2', ex = {}, blocked = false) =>
    L.firstSetAdvice(ex, [{ ...first, ...change }], target, blocked);
  // Plus de conseil de hausse (choix de l'utilisateur, 20/12/2026) : beaucoup de réserve en 1re série est normal
  assert.strictEqual(suggest(), null);
  assert.strictEqual(suggest({}, '2', { inc: 5 }), null);
  assert.strictEqual(suggest({rir: 5}, '2-3', { inc: 1 }), null);
  assert.strictEqual(suggest({}, '2-3'), null);
  assert.deepStrictEqual(suggest({rir: 0}), { reduction: true });
  assert.deepStrictEqual(suggest({rir: 0}, '2-3'), { reduction: true });
  assert.strictEqual(suggest({rir: 0}, '1-2'), null);
  for (const change of [{rir: 1}, {rir: 3}, {rir: null}, {stop: true}, {done: false}, {kg: 0}, {reps: 0}])
    assert.strictEqual(suggest(change), null);
  assert.strictEqual(suggest({}, '?'), null);
  assert.strictEqual(suggest({}, '2', {unit: 's'}), null);
  for (const rir of [0, 4]) assert.strictEqual(suggest({rir}, '2', {}, true), null);
  assert.strictEqual(L.firstSetAdvice({}, [first, first], '2'), null);
}
const ex = id => L.getProgram().sessions.flatMap(s => s.ex).find(e => e.id === id);

assert.strictEqual(L.weekOf('2026-11-23'), 1);
assert.strictEqual(L.weekOf('2026-11-29'), 1);
assert.strictEqual(L.weekOf('2026-11-30'), 2);
assert.strictEqual(L.weekOf('2027-01-04'), 7);
// Décalage : seule la semaine décalée et les suivantes bougent, jamais les semaines passées
assert.strictEqual(L.weekOf('2026-12-14', ['2026-12-14']), 3);
assert.strictEqual(L.weekOf('2026-12-07', ['2026-12-14']), 3);
assert.strictEqual(L.weekOf('2026-12-21', ['2026-12-14']), 4);
assert.strictEqual(L.weekOf('2026-12-14', ['2026-10-05']), 4, 'décalage antérieur au programme ignoré');
assert.strictEqual(L.mondayOf('2026-11-29'), '2026-11-23');
assert.strictEqual(L.mondayOf('2026-11-30'), '2026-11-30');
assert.strictEqual(L.weekOf('2027-06-21'), 31);
assert.strictEqual(L.weekOf('2027-09-01'), 31);

// Fin de séance : animation et conseil selon la réponse la plus grave du check-in
assert.strictEqual(L.finishNote([], false).kind, 'done', 'sans zone : séance terminée');
assert.strictEqual(L.finishNote([{ a: 0, before: 'protect' }], false).kind, 'done');
assert.deepStrictEqual(L.finishNote([{ a: 1, before: 'ok' }], false).text, ['Prochaine séance : même charge, sans hausse, sur les exercices liés.']);
assert.match(L.finishNote([{ a: 1, before: 'watch' }], false).text[0], /10 %/, 'deux gênes de suite : -10 %');
assert.match(L.finishNote([{ a: 1, before: 'ok' }], true).text[0], /Semaine allégée/, 'gêne ignorée en semaine allégée');
assert.match(L.finishNote([{ a: 1, before: 'protect' }], false).text[0], /restent en protection/, 'pas de 2e baisse');
const pain = L.finishNote([{ a: 1, before: 'ok' }, { a: 2, before: 'ok' }], true);
assert.strictEqual(pain.kind, 'pain', 'la plus grave gagne');
assert.match(pain.text[0], /10 %/, 'douleur comptée même en semaine allégée');
assert.match(pain.text[1], /médecin/);
assert.match(L.finishNote([{ a: 2, before: 'protect' }], false).text[0], /restent en protection/);

assert.strictEqual(L.mesoOf(7).deload, true);
assert.strictEqual(L.mesoOf(14).id, 'M3');
assert.strictEqual(L.nextDeload(3), 7);
assert.strictEqual(L.nextDeload(26), null);

assert.deepStrictEqual(L.rangeFor(3, ex('decline')), [8, 12]);
assert.deepStrictEqual(L.rangeFor(9, ex('decline')), [8, 10]);
assert.deepStrictEqual(L.rangeFor(15, ex('hack')), [6, 10]);
assert.deepStrictEqual(L.rangeFor(7, ex('decline')), [8, 12]);
assert.deepStrictEqual(L.rangeFor(13, ex('decline')), [8, 10]);
assert.deepStrictEqual(L.rangeFor(13, ex('ecarte')), [10, 15]);
assert.deepStrictEqual(L.rangeFor(14, ex('ecarte')), [15, 20]);
assert.deepStrictEqual(L.rangeFor(26, ex('pecfly')), [20, 30]);

assert.strictEqual(L.setsFor(3, ex('decline')), 3);
assert.strictEqual(L.setsFor(7, ex('decline')), 2);
assert.strictEqual(L.setsFor(3, ex('triceps'), 2), 2);
assert.strictEqual(L.setsFor(3, ex('legcurlassis'), 2), 0);
assert.strictEqual(L.setsFor(3, ex('decline'), 3), 2);

assert.strictEqual(L.rirFor(1, ex('decline')), '3');
assert.strictEqual(L.rirFor(30, ex('decline')), '1');
assert.strictEqual(L.rirFor(2, ex('decline')), '2');
assert.strictEqual(L.rirFor(7, ex('pecfly')), '3-4');
assert.strictEqual(L.rirFor(3, ex('legext')), '2-3');

assert.strictEqual(L.countSignals({ perf: true, motiv: true, pain: 5 }), 3);
assert.match(L.fatigueAdvice(2).text,/au moins 2/);
for (const rir of ['1','2','3']) {
  L.setProgram({...DEF,rirWeeks:{1:rir}});
  assert.strictEqual(L.rirFor(1,{big:true},2),rir==='1'?'2':rir);
}
L.setProgram(DEF);
assert.strictEqual(L.fatigueAdvice(2).level, 'mid');
assert.strictEqual(L.fatigueAdvice(1).level, 'ok');

// Fatigue : le RIR suit le bilan
assert.strictEqual(L.rirFor(9, ex('decline'), 2), '2');
assert.strictEqual(L.rirFor(9, ex('pecfly'), 2), '2');
assert.strictEqual(L.rirFor(1, ex('decline'), 2), '3', 'ne rend jamais la semaine plus dure');
assert.strictEqual(L.rirFor(3, ex('decline'), 3), '3-4');
assert.strictEqual(L.isLight(3, 3), true);
assert.strictEqual(L.isLight(7, 0), true);
assert.strictEqual(L.isLight(3, 2), false);

const S = (...a) => a.map(([kg, reps]) => ({ kg, reps, done: true }));
const H = (sets, o) => L.progressionHint(sets, Object.assign({ range: [8, 12], need: 3, inc: 2.5 }, o));
assert.strictEqual(H([]).kg, null);
assert.strictEqual(H(S([60, 12], [60, 12], [60, 12])).kg, 62.5);
assert.strictEqual(H(S([60, 12], [60, 10], [60, 10])).kg, 60);
assert.strictEqual(H(S([60, 12])).kg, 60, '1 série sur 3 ne suffit pas');
assert.strictEqual(H(S([60, 12], [40, 12], [40, 12])).kg, 60, 'charges mixtes : pas de hausse');
assert.strictEqual(H(S([5, 20], [5, 20], [5, 20]), { range: [15, 20], inc: 1 }).kg, 6);
assert.strictEqual(H(S([0, 10], [0, 9], [0, 8])).kg, 0, 'poids du corps reconnu');
assert.strictEqual(H(S([60, 12], [60, 12], [60, 12]), { light: true }).kg, 60, 'pas de hausse en semaine allégée');
assert.strictEqual(L.incFor(ex('lathalteres')), 1);
assert.strictEqual(L.incFor(ex('decline')), 2.5);
assert.strictEqual(L.incFor({ iso: true }), 1);
assert.deepStrictEqual(['hack', 'presse', 'sdjt', 'hipthrust', 'split'].map(id => L.incFor(ex(id))), [5, 5, 5, 5, 2.5]);

// Objectif chiffré : total de la dernière fois +1, réparti, le reste sur les dernières séries
const R = (kg, ...reps) => S(...reps.map(r => [kg, r]));
const T = (past, o) => H(past[past.length - 1], { past, n: past[past.length - 1].length, ...o }).target;
assert.deepStrictEqual(T([R(60, 8, 8, 8)]), [8, 8, 9]);
assert.deepStrictEqual(T([R(60, 8, 8, 8), R(60, 8, 8, 9)]), [8, 9, 9]);
assert.deepStrictEqual(T([R(60, 8, 8, 9), R(60, 8, 9, 9)]), [9, 9, 9]);
assert.deepStrictEqual(T([R(5, 17, 16, 15)], { range: [15, 20], inc: 1 }), [16, 16, 17], 'séries inégales');
assert.deepStrictEqual(T([R(60, 8, 8, 8), R(60, 10, 8, 9)]), [9, 9, 10], 'objectif dépassé : total réparti');
assert.deepStrictEqual(T([R(60, 8, 8, 9), R(60, 8, 8, 8)]), [8, 9, 9], 'objectif raté : inchangé');
assert.deepStrictEqual(T([R(60, 14, 12, 10)]), [12, 12, 12], 'plafonné au haut de la fourchette');
assert.strictEqual(H(R(60, 14, 12, 10), { past: [R(60, 14, 12, 10)], n: 3 }).kg, 60, 'pas de hausse si une série manque');
// Cycle : haut de fourchette, hausse, reprise à la nouvelle charge
assert.strictEqual(T([R(60, 12, 12, 11), R(60, 12, 12, 12)]), null);
assert.strictEqual(H(R(60, 12, 12, 12), { past: [R(60, 12, 12, 12)], n: 3 }).kg, 62.5);
assert.deepStrictEqual(T([R(60, 12, 12, 12), R(62.5, 8, 8, 7)]), [8, 8, 8]);
assert.deepStrictEqual(T([R(60, 12, 12, 11), R(62.5, 8, 8, 8), R(60, 9, 9, 9)]), [9, 9, 10], 'charge reprise : le calcul repart');
// Une séance incomplète passée est ignorée ; la dernière, incomplète ou mélangée, ne donne pas d'objectif
assert.deepStrictEqual(T([R(60, 9, 9, 9), R(60, 9, 9), R(60, 8, 8, 8)]), [9, 9, 10]);
assert.strictEqual(T([R(60, 8, 8)]), null);
assert.strictEqual(T([S([60, 8], [55, 8], [55, 8])]), null);
assert.strictEqual(T([R(60, 8, 8, 8)], { n: 2 }), null, 'nombre de séries différent ce jour');
assert.strictEqual(T([R(60, 8, 8, 8)], { light: true }), null);
assert.strictEqual(H(R(0, 8, 8, 8), { past: [R(0, 8, 8, 8)], n: 3 }).text, 'Une rep de plus : 8-8-9 au poids du corps.');
assert.strictEqual(H(R(62.5, 8, 8, 8), { past: [R(62.5, 8, 8, 8)], n: 3 }).text, 'Une rep de plus : 8-8-9 à 62,5 kg.');
assert.deepStrictEqual(T([R(40, 18, 18)], { range: [20, 30], need: 2 }), [18, 19], 'fourchette relevée');
assert.strictEqual(H([], { past: [], n: 3 }).target, null);

// Effort d'une séance (choix de l'utilisateur, 20/12/2026) : seule la dernière série compte, écart au bas du RIR visé.
// À la cible ou au-dessus : hausse ; -1 : +1 rep seulement ; -2 ou moins : consolidation. Remplace la moyenne et le minimum du 24/11/2026.
const E = (rirs, target) => L.effortOf(rirs.map(rir => ({ kg: 60, reps: 8, done: true, ...(rir === 'stop' ? { stop: true } : rir === '?' ? { rirUnknown: true } : rir === null ? {} : { rir }) })), target);
assert.strictEqual(E([3, 2, 2], '2'), 'up', 'baisse normale jusqu\'à la cible');
assert.strictEqual(E([3, 2, 1], '2'), 'soft', 'dernière série à -1');
assert.strictEqual(E([1, 0, 0], '1'), 'soft', 'RIR 1 dès la 1re série, 0 à la dernière : +1 rep');
assert.strictEqual(E([3, 2, 0], '2'), 'hold', 'dernière série à -2');
assert.strictEqual(E([1, 0, 0], '2'), 'hold');
assert.strictEqual(E([0, 0, 2], '2'), 'up', 'seule la dernière série compte');
assert.strictEqual(E([5, 5, 5], '1-2'), 'up', 'au-dessus de la fourchette : hausse');
assert.strictEqual(E([2, 1, 1], '1-2'), 'up', 'dans la fourchette');
assert.strictEqual(E([2, 1, 0], '1-2'), 'soft');
assert.strictEqual(E([0, 0, 0], '0-1'), 'up');
assert.strictEqual(E([4], '2'), 'up', 'une seule série');
assert.strictEqual(E([2, null], '2'), 'missing', 'dernière série sans RIR : effort non vérifié');
assert.strictEqual(E([2, '?'], '2'), 'missing', '« Je ne sais pas » en dernière série : comme un RIR vide');
assert.strictEqual(E([3, 2, 'stop'], '2'), 'up', 'série interrompue ignorée : la précédente compte');
assert.strictEqual(E([], '2'), null);
assert.strictEqual(E([null, 'stop'], '2'), 'missing');
assert.strictEqual(E(['stop'], '2'), null);
assert.strictEqual(E([2, null], 'échec'), null, 'RIR visé illisible : ne bloque jamais');
// RIR manquant (choix de l'utilisateur, 27/12/2026) : pas de hausse en haut de fourchette, sinon +1 rep comme avant
{
  const S = (...reps) => reps.map(r => ({ kg: 60, reps: r, done: true })), top = S(12, 12, 12), opt = { range: [8, 12], need: 3, inc: 2.5, n: 3 };
  const hint = (sets, efforts, o) => L.progressionHint(sets, { ...opt, past: [sets], efforts, ...o });
  const h = hint(top, ['missing']);
  assert.deepStrictEqual([h.kg, h.target, h.noRir], [60, [12, 12, 12], true]);
  assert.ok(/RIR de la dernière série manquant/.test(h.text));
  const twice = L.progressionHint(top, { ...opt, past: [top, top], efforts: ['missing', 'missing'] });
  assert.deepStrictEqual([twice.kg, twice.noRir], [60, true], 'bloqué tant que le RIR manque');
  const more = hint(top, ['missing'], { n: 4 });
  assert.deepStrictEqual([more.kg, more.target, more.noRir], [60, null, true], 'nombre de séries différent : bloqué aussi');
  assert.strictEqual(hint(top, ['up']).kg, 62.5, 'RIR noté à la cible : hausse');
  assert.strictEqual(hint(top, [null]).kg, 62.5, 'RIR visé illisible : hausse comme avant');
  const under = hint(S(10, 10, 9), ['missing']);
  assert.deepStrictEqual([under.target, under.noRir], [[10, 10, 10], undefined], 'sous le haut : +1 rep, sans alerte');
  assert.strictEqual(hint(top, ['missing'], { light: true }).noRir, undefined);
  assert.strictEqual(hint(top, ['hold'], { guard: { state: 'watch' } }).noRir, undefined, 'gêne : son message passe avant');
}
for (const t of ['échec', '', '3 ou 4', undefined]) assert.strictEqual(E([0, 0, 0], t), null, 'RIR visé illisible : ignoré');
// Étalonnage en dernière série : la réserve observée au point d'arrêt décide
{
  const cal = (reps, mark) => L.pastTimes({ '2026-11-16|lundi': { ex: { x: [{ kg: 20, reps: 12, done: true, rir: 3 },
    { kg: 20, reps, done: true, rir: 0, calibration: { mark, guess: 1 } }] } } }, { id: 'x' }, 'lundi', '2026-11-23', 9)[0].sets;
  assert.strictEqual(L.effortOf(cal(15, 11), '1-2'), 'up', 'réserve observée de 4');
  assert.strictEqual(L.effortOf(cal(14, 14), '1-2'), 'soft', 'réserve observée de 0');
}

// Effort et objectif
const X = (past, efforts, o) => H(past[past.length - 1], { past, efforts, n: past[past.length - 1].length, ...o });
const full = R(60, 12, 12, 12);
assert.strictEqual(X([full], ['up']).kg, 62.5);
assert.strictEqual(X([full], [null]).kg, 62.5, 'aucun RIR : comme avant');
for (const ef of ['soft', 'hold']) assert.deepStrictEqual([X([full], [ef]).kg, X([full], [ef]).target], [60, [12, 12, 12]]);
assert.deepStrictEqual(X([R(60, 8, 8, 8)], ['up']).target, [8, 8, 9]);
assert.deepStrictEqual(X([R(60, 8, 8, 8)], ['soft']).target, [8, 8, 9]);
assert.deepStrictEqual(X([R(60, 8, 8, 8)], ['hold']).target, [8, 8, 8], 'première séance : total fait, sans +1');
assert.deepStrictEqual(X([R(60, 8, 8, 8), R(60, 8, 8, 9)], ['up', 'hold']).target, [8, 8, 9], 'même objectif que la séance');
assert.deepStrictEqual(X([R(60, 8, 8, 8), R(60, 10, 9, 9)], ['up', 'hold']).target, [8, 8, 9], 'dépassé en forçant : objectif prévu');
assert.deepStrictEqual(X([R(60, 8, 8, 8), R(60, 8, 8, 8)], ['hold', 'hold']).target, [8, 8, 8], 'objectif de la 2e séance : 24, pas 25');
assert.deepStrictEqual(X([R(60, 8, 8, 8), R(60, 8, 8, 7)], ['hold', 'up']).target, [8, 8, 8], 'objectif maintenu puis raté : inchangé');
assert.deepStrictEqual(X([R(60, 8, 8, 8), R(60, 8, 8, 8)], ['hold', 'up']).target, [8, 8, 9], 'objectif maintenu puis atteint');
assert.deepStrictEqual(X([R(60, 8, 8, 8), R(62.5, 8, 8, 8)], ['up', 'hold']).target, [8, 8, 8], 'nouvelle charge : le calcul repart');
assert.ok(X([R(60, 8, 8, 8)], ['hold']).text.startsWith('On consolide'));
assert.strictEqual(H(R(60, 8, 8), { past: [R(60, 8, 8)], efforts: ['hold'], n: 3 }).text, 'Même charge (60 kg), mêmes reps : effort au-dessus de la cible.');
assert.strictEqual(X([R(60, 8, 8, 8)], ['hold'], { light: true }).target, null);
// Série arrêtée : la séance ne compte pas ; seule au dossier, elle ne donne ni hausse ni objectif
const stopped = full.map((s, i) => (i === 2 ? { ...s, stop: true } : s));
const only = X([stopped], [null]);
assert.deepStrictEqual([only.kg, only.target, only.text], [60, null, 'Même charge (60 kg), mêmes reps.']);
const slogs = { '2026-11-09|lundi': { ex: { x: R(60, 8, 8, 8) } }, '2026-11-16|lundi': { ex: { x: stopped } } };
assert.deepStrictEqual(L.pastTimes(slogs, { id: 'x' }, 'lundi', '2026-11-23', 9).map(t => t.key), ['2026-11-09']);
assert.strictEqual(L.pastTimes({ '2026-11-16|lundi': slogs['2026-11-16|lundi'] }, { id: 'x' }, 'lundi', '2026-11-23', 9).length, 1);
// RIR visé de la séance jugée : semaine 1 (RIR 3) et semaine 2 (RIR 2) ne donnent pas la même classe
assert.deepStrictEqual([1, 2].map(w => E([2, 2, 2], L.rirFor(w, ex('decline')))), ['soft', 'up']);

// Séance comparée : la même la semaine d'avant ; protocole postural : celle juste avant, même semaine comprise
const at = (start, reps, o) => ({ start, ex: { x: R(5, reps) }, ...o });
const plogs = { '2026-11-16|lundi': at(1, 20), '2026-11-16|vendredi': at(2, 21), '2026-11-23|lundi': at(3, 22), '2026-11-23|mardi': at(5, 23, { ex: { x: [{ kg: 5, reps: 9 }] } }), '2026-11-09|vendredi': at(0, 30, { light: true }) };
const pt = (cat, sid, now, logs = plogs) => L.pastTimes(logs, { id: 'x', cat }, sid, '2026-11-23', now).map(t => t.sets[0].reps);
assert.deepStrictEqual(pt(undefined, 'vendredi', 9), [21], 'semaine allégée et autres jours ignorés');
assert.deepStrictEqual(pt(undefined, 'lundi', 9), [20], 'séance en cours exclue');
assert.deepStrictEqual(pt(undefined, 'jeudi', 9), [20, 21], 'jamais faite ce jour-là : les autres séances');
assert.deepStrictEqual(pt('postural', 'mardi', 9), [20, 21, 22]);
const later = { ...plogs, '2026-11-23|jeudi': at(7, 24) };
assert.deepStrictEqual(pt('postural', 'lundi', 9, later), [20, 21], 'séance de la même semaine, validée mais commencée après : ignorée');
assert.deepStrictEqual(pt('postural', 'vendredi', 9, later), [20, 21, 22, 24]);

assert.ok(Math.abs(L.navyBodyFat('h', 80, 38.5, 183) - 11.2) < 0.3);
assert.strictEqual(L.navyBodyFat('h', 30, 38, 183), null);
assert.ok(Math.abs(L.navyBodyFat('f', 70, 33, 165, 96) - 24.8) < 0.3);
assert.strictEqual(L.navyBodyFat('f', 70, 33, 165), null);

const pw = L.plannedWeekly();
assert.strictEqual(pw.pecs, 14);
assert.strictEqual(pw.epaules_lat, 10);
assert.strictEqual(pw.ischios, 11);
assert.deepStrictEqual(L.exMuscles('decline'), { pecs: 1, triceps: 0.5 });

// Date de début du profil
L.setProgram(DEF, '2027-01-04');
assert.strictEqual(L.weekOf('2027-01-04'), 1);
L.setProgram(DEF);

// Validation : programmes invalides
const bad = (mut, part) => { const p = clone(DEF); mut(p); const e = L.validateProgram(p); assert.ok(e.some(x => x.includes(part)), `attendu "${part}", reçu ${JSON.stringify(e)}`); };
bad(p => { p.format = 'x'; }, '"format"');
bad(p => { p.start = '23/11/2026'; }, '"start"');
bad(p => { p.sessions[0].ex[0].muscles = { jambes: 1 }; }, 'muscle inconnu');
bad(p => { p.sessions[0].ex[0].r = [12, 8]; }, '"r"');
bad(p => { p.mesos[1].from = p.mesos[1].to = 8; }, 'pas de trou');
bad(p => { p.weeks = 40; }, 'couvrir les semaines 1 à 40');
bad(p => { p.keyLifts = ['inconnu']; }, 'keyLifts');
bad(p => { p.sessions[1].id = p.sessions[0].id; }, 'en double');
assert.deepStrictEqual(L.validateProgram(null), ['Le fichier ne contient pas de programme.']);

bad(p => { p.sessions[0].ex[0].ranges = { from: 1 }; }, '"ranges"');
bad(p => { p.mesos = [null]; }, 'Mésocycle');
bad(p => { p.mesos = 'x'; }, '"mesos"');
bad(p => { p.sessions = [null]; }, 'Séance 1');
bad(p => { p.sessions[0].ex = [null]; }, 'exercice 1');
bad(p => { p.sessions[0].id = '"><img src=x>'; }, '"id"');
bad(p => { p.sessions[0].ex[0].id = 'constructor'; }, '"id"');
bad(p => { p.sessions[0].ex[0].tempo = { a: 1 }; }, '"tempo"');
bad(p => { p.sessions[0].ex[0].muscles = { constructor: 1 }; }, 'muscle inconnu');
bad(p => { p.sessions[0].ex[1].id = p.sessions[0].ex[0].id; }, 'en double');
bad(p => { p.sessions[0].ex[0].inc = -1; }, '"inc"');
bad(p => { p.rirWeeks = { 1: 3 }; }, '"rirWeeks"');
bad(p => { p.daily = { n: 'x', detail: 3 }; }, '"daily"');
bad(p => { p.sessions[0].ex[0].cat = 'x'; }, '"cat"');
bad(p => { p.sessions[0].ex[0].joints = ['nez']; }, '"joints"');
bad(p => { p.sessions[0].ex[0].joints = 'epaules'; }, '"joints"');
bad(p => { p.sessions[0].ex[0].patterns = ['epaules']; }, '"patterns"');
assert.deepStrictEqual(L.exTags(ex('triceps')), ['joint:coudes', 'pattern:poussee']);
assert.deepStrictEqual(L.exTags({}), [], 'programme sans tags : aucun lien');
for (const s of DEF.sessions) for (const e of s.ex) assert.ok(L.exTags(e).length, e.id + ' sans tag');
for (const id of DEF.sessions.flatMap(s => s.ex.map(e => e.id))) assert.strictEqual(new Set(DEF.sessions.flatMap(s => s.ex).filter(e => e.id === id).map(e => L.exTags(e).join())).size, 1, id + ' : tags différents selon la séance');
for (const v of [0, 'x', [], {}, { sessions: {}, mesos: {}, keyLifts: {} }, { sessions: [1], mesos: [2] }]) assert.ok(L.validateProgram(v).length, 'doit être refusé sans planter');

// Migration des données de la version en ligne (clés « semaine|séance »)
const old = { logs: {
  '1|lundi': { start: Date.parse('2026-11-23T18:00:00'), done: true, date: '2026-11-23', ex: { decline: [null, { kg: 60, reps: 8, done: true }] } },
  '2|lundi': { ex: { decline: [{ kg: 62, reps: 8, done: true }] } },
  '3|mardi': { ex: {} } }, daily: { '2026-11-23': { oiseau: true } }, fatigue: { S1: { count: 2, date: '2026-11-29' }, S2: { count: 1 } },
  mesures: [{ date: '2026-11-23', poids: 82, taille: 80, pecs: null, dos: null }, { date: '2026-11-24', pecs: null }], shift: 0, height: 183 };
const mig = L.migrate(clone(old), DEF);
assert.strictEqual(mig.v, 2);
assert.deepStrictEqual(mig.logs['2026-11-23|lundi'].ex.decline, [{}, { kg: 60, reps: 8, done: true }], 'série manquante réparée');
assert.ok(mig.logs['2026-11-23|lundi'].done);
assert.strictEqual(mig.logs['2026-11-30|lundi'].ex.decline[0].kg, 62);
assert.strictEqual(mig.fatigue['2026-11-23'].count, 2);
assert.strictEqual(mig.fatigue['2026-11-30'].count, 1);
assert.deepStrictEqual(mig.mesures, [{ date: '2026-11-23', poids: 82, taille: 80 }]);
assert.deepStrictEqual(mig.profile, { prenom: '', sexe: 'h', taille: 183, start: null, trackedZones: [] });
assert.deepStrictEqual(mig.daily, old.daily);
assert.deepStrictEqual(L.migrate(clone(mig), DEF), mig, 'migration rejouable sans effet');
// RIR réel : entier de 0 à 5 (5 = « 5 ou plus »), facultatif ; une valeur fausse est retirée sans perdre la série
for (const v of [0, 3, 5]) assert.ok(L.isRir(v));
for (const v of [-1, 6, 1.5, '2', null, undefined, NaN]) assert.ok(!L.isRir(v));
const rirs = L.migrate({ v: 2, logs: { '2026-11-23|lundi': { ex: { a: [{ kg: 1, reps: 1, rir: 0, done: true }, { kg: 2, reps: 1, rir: '<b>', done: true }, { kg: 3, reps: 1, done: true }] } } } }, DEF);
assert.deepStrictEqual(rirs.logs['2026-11-23|lundi'].ex.a, [{ kg: 1, reps: 1, rir: 0, done: true }, { kg: 2, reps: 1, done: true }, { kg: 3, reps: 1, done: true }]);
const stops = L.migrate({ v: 2, logs: { '2026-11-23|lundi': { ex: { a: [{ kg: 1, reps: 1, stop: true, rir: 2 }, { kg: 2, reps: 1, stop: 'oui', rir: 1 }, { kg: 3, reps: 1, stop: false }] } } } }, DEF);
assert.deepStrictEqual(stops.logs['2026-11-23|lundi'].ex.a, [{ kg: 1, reps: 1, stop: true }, { kg: 2, reps: 1, rir: 1 }, { kg: 3, reps: 1 }]);
// Séries W cochées : rangées à part des vraies séries, valeurs fausses retirées
const wm = L.migrate({ v: 2, logs: { '2026-11-23|lundi': { ex: {}, warm: { decline: [true, 'x', null, true], '<b>': [true], hack: 5 } }, '2026-11-24|mardi': { ex: {}, warm: 3 } } }, DEF);
assert.deepStrictEqual(wm.logs['2026-11-23|lundi'].warm, { decline: [true, false, false, true] });
assert.deepStrictEqual(wm.logs['2026-11-23|mardi'].warm, {});
assert.ok(!('warm' in mig.logs['2026-11-23|lundi']), 'ancienne séance inchangée');
{
  const key='2026-11-23|lundi', row={reps:'10-12',pct:0.5,rest:45};
  const log={ex:{},warm:{x:Array(6).fill(true)},warmPlan:{x:Array(6).fill(row),y:[],bad:[{...row,rest:-1}],long:Array(7).fill(row)}};
  const saved=L.migrate({v:2,logs:{[key]:log}},DEF).logs[key];
  assert.deepStrictEqual(saved.warm,log.warm);
  assert.deepStrictEqual(saved.warmPlan,{x:log.warmPlan.x,y:[]});
  const list=[{id:'x',big:true},{id:'y',big:true}];
  assert.deepStrictEqual(L.warmupFor(list,0,saved),log.warmPlan.x);
  assert.deepStrictEqual(L.warmupFor(list,1,saved),[]);
  assert.strictEqual(L.warmupFor(list,1,{}).length,3);
  assert.deepStrictEqual(L.warmupFor([{id:'x',unit:'s'}],0,saved),[]);
}
// Check-in articulaire : zones du profil et réponses contrôlées ; une zone sans réponse n'est pas « Rien » (0)
const pz = trackedZones => L.migrate({ v: 2, logs: {}, profile: { prenom: 'X', sexe: 'f', taille: 170, start: null, trackedZones } }, DEF).profile.trackedZones;
const zA = { id: 'zA', label: 'Zone A', tags: ['joint:chevilles', 'pattern:tirage'] };
assert.deepStrictEqual(pz([zA]), [zA]);
assert.deepStrictEqual(pz([{ id: 'zB', label: '  ' + 'x'.repeat(40), tags: ['joint:nez', 'joint:hanches', 'joint:hanches'] }]), [{ id: 'zB', label: 'x'.repeat(30), tags: ['joint:hanches'] }]);
for (const z of [{ ...zA, id: '<b>' }, { ...zA, label: ' ' }, { ...zA, tags: ['joint:nez'] }, { ...zA, tags: 'joint:chevilles' }, null, 'zA']) assert.deepStrictEqual(pz([z]), []);
assert.deepStrictEqual(pz([zA, { ...zA, label: 'Double' }]), [zA], 'identifiant en double');
for (const v of [undefined, null, 'zA', {}, 3]) assert.deepStrictEqual(pz(v), [], 'ancien profil ou valeur fausse');
const jn = checkin => L.migrate({ v: 2, logs: { '2026-11-23|lundi': { ex: {}, checkin } } }, DEF).logs['2026-11-23|lundi'].checkin;
assert.deepStrictEqual(jn({ zA: 0, zB: 2, zC: 3, zD: '1', zE: null, '<b>': 1 }), { zA: 0, zB: 2 });
for (const v of [null, 5, [], 'x']) assert.deepStrictEqual(jn(v), {});
assert.ok(!('checkin' in mig.logs['2026-11-23|lundi']), 'ancienne séance inchangée');
// Deux anciennes semaines tombant la même semaine réelle : aucune donnée perdue
const coll = L.migrate({ logs: { '1|lundi': { start: Date.parse('2026-11-30T18:00:00'), ex: { a: [{ kg: 1, reps: 1, done: true }] } }, '2|lundi': { start: Date.parse('2026-12-01T18:00:00'), ex: { a: [{ kg: 2, reps: 1, done: true }] } } } }, DEF);
assert.deepStrictEqual(Object.values(coll.logs).map(l => l.ex.a[0].kg).sort(), [1, 2]);
assert.strictEqual(L.migrate({ logs: {}, fatigue: {}, shift: 1, height: 183 }, DEF, '2026-12-14').shifts.length, 1);
assert.strictEqual(L.migrate({ logs: {}, shift: -1, height: 183 }, DEF, '2026-12-14').profile.start, '2026-11-16');
for (const v of [null, 5, [], { logs: null }, { logs: [] }, { logs: 'x' }]) assert.strictEqual(L.migrate(v, DEF), null);
assert.strictEqual(L.migrate({ logs: {}, program: { format: 'x' } }, DEF).program, null);

// Séries d'échauffement W (PRD) : nombre par exercice dans l'ordre de la séance
const wCount = sid => { const l = DEF.sessions.find(s => s.id === sid).ex; return l.map((e, i) => e.id + ':' + L.warmupFor(l, i).length).join(' '); };
assert.strictEqual(wCount('lundi'), 'oiseau:0 pecfly:1 decline:3 chestpress:2 ecarte:0 tirageneutre:2 latpoulie:1 triceps:0');
assert.strictEqual(wCount('mardi'), 'oiseau:0 legcurlallonge:1 legext:1 hack:3 presse:2 legcurlassis:0 mollets:1 crunch:1');
assert.strictEqual(wCount('jeudi'), 'oiseau:0 pullover:1 tractions:2 tirage45:2 pecfly:1 declinehalteres:2 lathalteres:1 marteau:0');
assert.strictEqual(wCount('vendredi'), 'oiseau:0 sdjt:3 legcurldebout:0 hipthrust:2 split:2 latpoulie:1 curlpoulie:1');
const lundi = DEF.sessions[0].ex;
assert.deepStrictEqual(L.warmupFor(lundi, 1), [{ reps: '10-12', pct: 0.5, rest: 45 }]);
assert.deepStrictEqual(L.warmupFor(lundi, 2), [{ reps: '10', pct: 0.4, rest: 45 }, { reps: '6', pct: 0.65, rest: 60 }, { reps: '3', pct: 0.85, rest: 120 }]);
assert.deepStrictEqual(L.warmupFor(lundi, 3), [{ reps: '10', pct: 0.5, rest: 45 }, { reps: '5', pct: 0.75, rest: 60 }]);
const iso = muscles => ({ iso: true, muscles });
assert.strictEqual(L.warmupFor([iso({ dos: 1 }), iso({ dos: 1, biceps: 1 })], 1).length, 1, 'chaud seulement si tous les muscles principaux le sont');
// Repos entre séries W : barème de l'utilisateur, bornes comprises
assert.deepStrictEqual([0.55, 0.56, 0.75, 0.76].map(p => L.warmRest(p, false)), [45, 60, 60, 90]);
assert.strictEqual(L.warmRest(0.85, true), 120);
// Charge W : arrondie au palier de l'exercice ; null si elle n'a pas de sens
assert.strictEqual(L.warmKg(62.5, 0.65, 2.5), 40);
assert.strictEqual(L.warmKg(62.5, 0.5, 2.5), 32.5, 'mi-palier arrondi vers le haut');
assert.strictEqual(L.warmKg(9, 0.5, 2), 4);
for (const kg of [null, undefined, 0, NaN, -5]) assert.strictEqual(L.warmKg(kg, 0.5, 2.5), null);
assert.strictEqual(L.warmKg(2, 0.5, 2.5), null, 'arrondi à 0');

// Mode protection. Exercice fictif « x » relié à la zone A, séance de 3 séries ; « y » sans lien
L.setProgram({ ...clone(DEF), sessions: [
  { id: 'a', name: 'A', ex: [{ id: 'x', n: 'X', s: 3, r: [8, 12], rest: 60, muscles: { dos: 1 }, joints: ['chevilles'] }, { id: 'y', n: 'Y', s: 3, r: [8, 12], rest: 60, muscles: { dos: 1 } }] },
  { id: 'b', name: 'B', ex: [{ id: 'y', n: 'Y', s: 3, r: [8, 12], rest: 60, muscles: { dos: 1 } }] }] });
const eX = { id: 'x', joints: ['chevilles'] }, eY = { id: 'y' };
const zones = [{ id: 'zA', label: 'Zone A', tags: ['joint:chevilles'] }];
const need = () => 3, wkKey = i => L.addDays('2026-11-30', 7 * i);
// Une séance par semaine : [réponse, options]. sid 'a' = liée, 'b' = non liée
const build = list => Object.fromEntries(list.map(([ans, o = {}], i) => { const sid = o.sid || 'a', sets = o.sets || R(60, 8, 8, 8); return [wkKey(i) + '|' + sid, { start: i + 1, done: o.done !== false, light: !!o.light, ex: sid === 'a' ? { x: sets, y: R(40, 8, 8, 8) } : { y: R(40, 8, 8, 8) }, ...(ans === null ? {} : { checkin: { zA: ans } }) }]; }));
const G = (list, e = eX, z = zones) => L.guard(build(list), z, e, 'a', wkKey(list.length), 999, need).state;
const N = null, off = { sid: 'b' }, li = { light: true }, arr = { sets: R(60, 8, 8, 8).map((s, i) => (i ? s : { ...s, stop: true })) };
assert.strictEqual(G([]), 'ok');
assert.strictEqual(G([[1]]), 'watch', 'orange isolé');
assert.strictEqual(G([[1], [1]]), 'protect', '2 oranges de suite');
assert.strictEqual(G([[2]]), 'protect', 'rouge');
assert.strictEqual(G([[1], [0]]), 'ok');
assert.strictEqual(G([[1], [N]]), 'ok', 'orange effacé par une séance liée sans réponse');
assert.strictEqual(G([[1], [N], [1]]), 'watch');
assert.strictEqual(G([[1], [N, off]]), 'watch', 'séance non liée : rien ne change');
assert.strictEqual(G([[1], [N, off], [1]]), 'protect');
assert.strictEqual(G([[1], [0, off]]), 'watch', 'vert sur séance non liée ignoré');
assert.strictEqual(G([[1], [1, off]]), 'protect', 'orange sur séance non liée compté');
assert.strictEqual(G([[1], [N, arr]]), 'ok', 'un arrêt n\'empêche pas l\'orange de s\'effacer');
assert.strictEqual(G([[1], [N, { done: false }]]), 'watch', 'séance non terminée');
assert.strictEqual(G([[2], [N], [N]]), 'protect', 'sans réponse, la protection reste');
assert.strictEqual(G([[2], [1]]), 'protect');
assert.strictEqual(G([[2], [0]]), 'ok', 'vert valable');
assert.strictEqual(G([[2], [0, off]]), 'protect');
assert.strictEqual(G([[2], [0, arr]]), 'protect', 'arrêt : vert non valable');
assert.strictEqual(G([[2], [0, { sets: R(60, 8, 8) }]]), 'protect', 'séries manquantes : vert non valable');
assert.strictEqual(G([[2], [0, { done: false }]]), 'protect');
assert.strictEqual(G([[1], [1, li]]), 'watch', 'semaine allégée : orange ignoré');
assert.strictEqual(G([[2], [0, li]]), 'protect', 'semaine allégée : vert ignoré');
assert.strictEqual(G([[2, li]]), 'protect', 'semaine allégée : rouge compté');
assert.strictEqual(G([[2]], eY), 'ok', 'exercice sans tag');
assert.strictEqual(G([[2]], eX, []), 'ok', 'zone supprimée');
assert.deepStrictEqual(L.guard({ ...build([[1]]), [wkKey(0) + '|b']: { start: 2, done: true, ex: { y: R(1, 8) }, checkin: { zB: 2 } } }, [...zones, { id: 'zB', label: 'Zone B', tags: ['joint:chevilles', 'joint:hanches'] }], eX, 'a', wkKey(1), 999, need).labels, ['Zone B'], 'la zone la plus grave');
assert.strictEqual(L.guard(build([[0], [2]]), zones, eX, 'a', wkKey(1), 999, need).state, 'ok', 'séance en cours exclue');
assert.strictEqual(L.guard({ [wkKey(0) + '|b']: { done: true, date: wkKey(0), ex: {}, checkin: { zA: 2 } } }, zones, eX, 'a', wkKey(0), Date.parse(wkKey(0)) + 1, need).state, 'protect', 'rouge du même jour, séance sans série');

// Baisse de 10 % : palier 2,5 ou 1, au moins un palier, jamais 0
assert.deepStrictEqual([[62.5, 2.5], [62.5, 5], [100, 5], [16, 2], [5, 1], [12.5, 2.5], [10, 2.5], [2.5, 2.5], [1, 1], [0, 1]].map(a => L.protectKg(...a)), [57.5, 57.5, 90, 14, 4, 10, 7.5, 2.5, 1, 0]);

// Cycle complet : conseil du jour après chaque séance
const advise = (list, o) => {
  const logs = build(list), cur = wkKey(list.length), g = L.guard(logs, zones, eX, 'a', cur, 999, need);
  const { past, efforts, guard } = L.applyGuard(L.pastTimes(logs, eX, 'a', cur, 999), list.map(() => null), g);
  const h = L.progressionHint(past.length && past[past.length - 1].sets, { range: [8, 12], need: 3, inc: 2.5, light: false, past: past.map(t => t.sets), n: 3, efforts, guard, ...o });
  return [h.kg, h.target && h.target.join('-'), h.text];
};
const c = [[0, { sets: R(62.5, 8, 8, 8) }], [1, { sets: R(62.5, 8, 8, 9) }]];
assert.deepStrictEqual(advise(c), [62.5, '8-8-9', 'On garde la charge : 8-8-9 à 62,5 kg, sans hausse.']);
c.push([1, { sets: R(62.5, 8, 8, 9) }]);
assert.deepStrictEqual(advise(c), [57.5, '8-8-9', 'On allège : 8-8-9 à 57,5 kg, sans hausse.']);
assert.deepStrictEqual(advise(c, { light: true }), [57.5, null, 'Semaine allégée · repère 57,5 kg. Ajuste la charge au RIR cible.']);
c.push([N, { sets: R(57.5, 8, 8, 9) }]);
assert.strictEqual(advise(c)[0], 57.5, 'une seule baisse, sur la charge d\'avant');
c.push([0, { sets: R(57.5, 12, 12, 12) }]);
assert.deepStrictEqual(advise(c), [62.5, '8-8-9', 'Sortie de protection : 8-8-9 à 62,5 kg, sans hausse.']);
c.push([0, { sets: R(62.5, 8, 8, 9) }]);
assert.deepStrictEqual(advise(c), [62.5, '8-9-9', 'Une rep de plus : 8-9-9 à 62,5 kg.'], 'moteur normal');
// Haut de fourchette : aucune hausse sous alerte
for (const a of [1, 2]) assert.strictEqual(advise([[a, { sets: R(60, 12, 12, 12) }]])[1], '12-12-12');
assert.strictEqual(advise([[2, { sets: R(60, 12, 12, 12) }]])[0], 55, '60 kg : 54, palier 2,5');
assert.deepStrictEqual(advise([[2, { sets: R(0, 8, 8, 8) }]]), [0, '8-8-8', 'On garde la charge : 8-8-8 au poids du corps, sans hausse.']);
assert.deepStrictEqual(advise([[2, { sets: R(60, 8, 8) }]]), [55, null, 'Charge réduite (55 kg), mêmes reps.']);
// Exercice fait pour la première fois sous protection : pas de charge d'avant, donc pas de baisse
assert.strictEqual(advise([[2, off], [N, { sets: R(60, 8, 8, 8) }]])[0], 60);
assert.strictEqual(advise([])[0], null);
// Séance arrêtée (choix de l'utilisateur, 27/12/2026) : aucune hausse au-delà de sa charge à la séance suivante
{
  L.setProgram({ ...clone(DEF), sessions: [{ id: 'a', name: 'A', ex: [eX] }] });
  const stop = (kg, extra) => [N, { sets: [...R(kg, 12, 12), { kg, reps: 5, done: true, stop: true, ...extra }] }];
  const after = (list, o) => {
    const logs = build(list), last = L.pastTimes(logs, eX, 'a', wkKey(list.length), 999), end = last[last.length - 1];
    const h = L.progressionHint(end.sets, { range: [8, 12], need: 3, inc: 2.5, light: false, past: last.map(t => t.sets), n: 3, efforts: last.map(() => 'up'), stopped: end.stopped, ...o });
    return [h.kg, h.text];
  };
  const full = [N, { sets: R(100, 12, 12, 12) }];
  assert.strictEqual(after([full])[0], 102.5, 'sans arrêt : hausse habituelle');
  assert.deepStrictEqual(after([full, stop(100)]), [100, 'Dernière séance arrêtée : même charge (100 kg), mêmes reps, sans hausse.']);
  assert.strictEqual(after([full, stop(90)])[0], 90, 'charge déjà réduite : on repart de la plus basse');
  assert.strictEqual(after([full, stop(102.5)])[0], 102.5, 'arrêt à la charge déjà proposée : objectif inchangé');
  assert.strictEqual(after([full, stop(100), full])[0], 102.5, 'séance complète ensuite : moteur normal');
  assert.strictEqual(after([[N, { sets: R(0, 12, 12, 12) }], stop(0)])[0], 0, 'poids du corps : pas de lest');
  assert.match(after([full, stop(100)], { light: true })[1], /^Semaine allégée/);
}
// Exercice postural (comparé à la séance juste avant), même semaine : rouge en 1re séance, baisse dès la 2e, une seule baisse, sortie
L.setProgram({ ...clone(DEF), sessions: ['l', 'm', 'j', 'v'].map(id => ({ id, name: id, ex: [{ id: 'x', n: 'X', s: 3, r: [8, 12], rest: 60, muscles: { dos: 1 }, cat: 'postural', joints: ['chevilles'] }] })) });
const eP = { id: 'x', cat: 'postural', joints: ['chevilles'] }, W = '2026-11-30';
const postural = done => {
  const logs = Object.fromEntries(done.map(([sid, kg, ans], i) => [W + '|' + sid, { start: i + 1, done: true, ex: { x: R(kg, 8, 8, 8) }, ...(ans === null ? {} : { checkin: { zA: ans } }) }]));
  const sid = ['l', 'm', 'j', 'v'][done.length], all = L.pastTimes(logs, eP, sid, W, 99);
  const { past, efforts, guard } = L.applyGuard(all, all.map(() => null), L.guard(logs, zones, eP, sid, W, 99, need));
  const h = L.progressionHint(past[past.length - 1].sets, { range: [8, 12], need: 3, inc: 2.5, past: past.map(t => t.sets), n: 3, efforts, guard });
  return [h.kg, h.target.join('-')];
};
assert.deepStrictEqual(postural([['l', 60, 2]]), [55, '8-8-8']);
assert.deepStrictEqual(postural([['l', 60, 2], ['m', 55, null]]), [55, '8-8-8'], 'une seule baisse');
assert.deepStrictEqual(postural([['l', 60, 2], ['m', 55, 0]]), [60, '8-8-8'], 'sortie');
assert.deepStrictEqual(postural([['l', 60, 2], ['m', 55, 0], ['j', 60, 0]]), [60, '8-8-9'], 'moteur normal');
L.setProgram(DEF);

// Petit programme valide
const mini = { format: 'suivi-muscu-programme', version: 1, name: 'Test', start: '2027-01-04', weeks: 4, keyLifts: [], mesos: [{ id: 'A', name: 'Bloc', from: 1, to: 4, bigR: [8, 12], rirBig: '2', rirIso: '1' }], sessions: [{ id: 's1', name: 'Full body', ex: [{ id: 'squat', n: 'Squat', s: 3, r: [8, 12], rest: 120, big: true, muscles: { quadriceps: 1 } }] }] };
assert.deepStrictEqual(L.validateProgram(mini), []);
// Programme figé : un profil sans programme enregistré garde une copie du programme par défaut d'aujourd'hui
assert.deepStrictEqual(mig.program, DEF);
assert.notStrictEqual(mig.program, DEF, 'copie, jamais le même objet');
const prof = { prenom: 'X', sexe: 'f', taille: 170, start: '2027-01-04' };
for (const program of [undefined, null]) assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program }, DEF).program, DEF, 'profil ou ancienne sauvegarde sans programme');
assert.deepStrictEqual(L.migrate(L.migrate({ v: 2, logs: {}, profile: prof }, DEF), mini).program, DEF, 'un nouveau programme par défaut ne remplace pas le programme figé');
assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program: mini }, DEF).program, mini, 'programme importé gardé');
assert.strictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program: { format: 'x' } }, DEF).program, null, 'programme illisible : rien de figé');
assert.strictEqual(L.migrate({ v: 2, logs: {} }, DEF).program, null, 'pas de profil : rien à figer');
L.setProgram(DEF);
const imported = L.migrate({ v: 2, logs: { '2026-11-23|lundi': { ex: { decline: [{ kg: 60, reps: 8, done: true }], hack: [{ kg: 9 }], perso: [{ kg: 5, reps: 5, done: true }] } } }, profile: prof, program: mini }, DEF);

// Historique : nom et muscles des exercices déjà faits, sortis du programme actif
assert.deepStrictEqual(imported.oldEx, { decline: { n: ex('decline').n, muscles: ex('decline').muscles } }, 'retrouvé dans le programme par défaut, seulement si une série est faite');
assert.deepStrictEqual(L.migrate(clone(imported), DEF), imported, 'migration rejouable sans effet');
assert.deepStrictEqual(mig.oldEx, {}, 'exercices encore au programme : rien à garder');
assert.deepStrictEqual(L.oldExFrom(imported.logs, DEF, mini), imported.oldEx);
assert.deepStrictEqual(L.oldExFrom(imported.logs, DEF, DEF), {});
const kept = { decline: { n: 'Autre nom', muscles: { dos: 1 } } };
assert.deepStrictEqual(L.migrate({ ...clone(imported), oldEx: kept }, DEF).oldEx, kept, 'la définition enregistrée passe avant celle du programme par défaut');
assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program: mini, oldEx: { '<b>': { n: 'x', muscles: {} }, constructor: { n: 'x' }, a: { n: ' ' }, b: 5, c: { n: 'C', muscles: { nez: 1, dos: 2, pecs: '1', biceps: 0.5 } }, d: { n: 'D', muscles: 'x' } } }, DEF).oldEx, { c: { n: 'C', muscles: { biceps: 0.5 } }, d: { n: 'D', muscles: {} } }, 'sauvegarde importée : valeurs fausses retirées');
for (const v of [null, 5, [], 'x']) assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, oldEx: v }, DEF).oldEx, {});
L.setProgram(mini);
assert.deepStrictEqual(L.exMuscles('decline', imported.oldEx), DEF.sessions[0].ex.find(e => e.id === 'decline').muscles);
assert.deepStrictEqual(L.exMuscles('squat', { squat: { n: 'x', muscles: { dos: 1 } } }), { quadriceps: 1 }, 'le programme actif passe avant');
assert.deepStrictEqual(L.exMuscles('inconnu', imported.oldEx), {});
assert.deepStrictEqual(L.exMuscles('decline'), {});

// Périodes de la carte : mois au calendrier depuis la première séance, saison depuis le début du programme (mini : 04/01/2027)
const wkLog = d => ({ [d + '|s1']: { ex: { a: [{ kg: 1, reps: 1, done: true }] } } });
assert.strictEqual(L.periodWeeks(4, wkLog('2026-11-23'), '2027-01-04'), 4, 'un nouveau programme ne vide pas le dernier mois');
assert.strictEqual(L.periodWeeks(13, wkLog('2026-11-23'), '2027-01-04'), 7);
assert.strictEqual(L.periodWeeks('all', wkLog('2026-11-23'), '2027-01-11'), 2);
assert.strictEqual(L.periodWeeks(4, {}, '2027-01-11'), 2, 'sans séance : depuis le début du programme');
assert.strictEqual(L.periodWeeks(4, wkLog('2027-01-11'), '2027-01-18'), 3, 'première séance après le début du programme : inchangé');
assert.strictEqual(L.periodWeeks(4, { '2026-11-23|s1': { ex: { a: [{ kg: 1 }] } } }, '2027-01-04'), 1, 'séance ouverte sans série faite : ignorée');
assert.strictEqual(L.periodWeeks('all', {}, '2026-12-21'), 1, 'programme pas encore commencé');

// Trapèzes, lombaires, adducteurs, deltoïde avant : acceptés, et montrés seulement si le programme les vise
const four = clone(mini);
four.sessions[0].ex.push({ id: 'shrug', n: 'Shrug', s: 2, r: [10, 12], rest: 90, iso: true, muscles: { trapezes: 1, lombaires: 0.5, adducteurs: 0.5, epaules_avant: 0.5 } });
assert.deepStrictEqual(L.validateProgram(four), []);
L.setProgram(four);
assert.strictEqual(L.plannedWeekly().trapezes, 2);
const TRAP = ['trapezes', 'dos'], ADD = ['adducteurs', null];
assert.strictEqual(L.zoneMuscle(TRAP, L.plannedWeekly()), 'trapezes');
assert.strictEqual(L.zoneMuscle(ADD, L.plannedWeekly()), 'adducteurs');
L.setProgram(DEF);
assert.strictEqual(L.zoneMuscle(TRAP, L.plannedWeekly()), 'dos', 'programme sans trapèzes : zone colorée avec le dos, comme avant');
assert.strictEqual(L.zoneMuscle(ADD, L.plannedWeekly()), null, 'programme sans adducteurs : zone neutre');
assert.strictEqual(L.zoneMuscle(['pecs'], {}), 'pecs');
// Réponses du générateur et programme précédent : facultatifs, contrôlés
L.setProgram(DEF);
const mg = x => L.migrate({ v: 2, logs: {}, profile: { ...prof, ...x.profile }, program: mini, ...x.root }, DEF);
assert.deepStrictEqual(mg({ profile: { equipment: ['halteres', '<b>', 3, 'halteres'], refused: ['hack'] } }).profile, { ...prof, trackedZones: [], equipment: ['halteres'], refused: ['hack'] });
for (const v of [undefined, null, 'x', {}]) assert.ok(!('equipment' in mg({ profile: { equipment: v } }).profile), 'ancien profil inchangé');
assert.deepStrictEqual(mg({ root: { prev: { program: DEF, start: '2026-11-23' } } }).prev, { program: DEF, start: '2026-11-23' });
assert.deepStrictEqual(mg({ root: { prev: { program: DEF, start: '<b>' } } }).prev, { program: DEF, start: null });
for (const prev of [undefined, null, 5, {}, { program: { format: 'x' } }]) assert.strictEqual(mg({ root: { prev } }).prev, null);

// Catalogue : identifiants, muscles, tags et remplaçants valides ; les exercices du programme de 31 semaines gardent leur identifiant
const LIB = require('./catalogue.js'), cat = Object.fromEntries(LIB.CATALOGUE.map(e => [e.id, e]));
assert.strictEqual(Object.keys(cat).length, LIB.CATALOGUE.length, 'identifiant en double');
for (const id of DEF.sessions.flatMap(s => s.ex.map(e => e.id))) assert.ok(cat[id], id + ' absent du catalogue');
for (const e of LIB.CATALOGUE) {
  assert.strictEqual(Object.values(e.muscles).filter(k => k === 1).length, 1, e.id + ' : un seul muscle principal');
  assert.ok(e.swapIds.every(x => cat[x] && x !== e.id), e.id + ' : remplaçant inconnu');
  assert.ok(e.equipment.length && e.equipment.flat().every(q => Object.hasOwn(LIB.EQUIPMENT, q)), e.id + ' : matériel inconnu');
}

// Générateur Upper/Lower
const FULL = Object.keys(LIB.EQUIPMENT), gen = (equipment, refused) => L.generateProgram({ equipment, refused, start: '2027-01-04' }, LIB);
const list = g => Object.fromEntries(g.program.sessions.map(s => [s.id, s.ex.map(e => e.id + e.s).join(' ')]));
const neutral = gen(FULL);
assert.deepStrictEqual(list(neutral), Object.fromEntries(LIB.UPPER_LOWER.sessions.map(s => [s.id, s.ex.map(x => x.join('')).join(' ')])), 'salle complète : séances validées');
assert.deepStrictEqual(neutral.low, []);
// Tableau validé : haltères et banc ; puis avec barre, rack et barre de traction
assert.deepStrictEqual(list(gen(['halteres', 'banc'])), { 'upper-a': 'dchalteres3 rowinghaltere3 ecarte2 pulloverhaltere2 lathalteres2 oiseau2 curlincline3', 'lower-a': 'fentes4 sdjthalteres3 glutebridge2 mollets2 crunchsol2', 'upper-b': 'declinehalteres3 rowinghaltere3 pulloverhaltere2 lathalteres2 oiseau2 barrefront3', 'lower-b': 'sdjthalteres3 fentesbulgares3 mollets2 crunchsol2' });
assert.deepStrictEqual(gen(['halteres', 'banc']).low, [{ m: 'quadriceps', v: 5.5, base: 6 }], 'muscle sous sa base : signalé');
const barre = list(gen(['halteres', 'banc', 'barre', 'traction']));
assert.strictEqual(barre['lower-a'], 'squat3 sdjthalteres3 hipthrust2 mollets2 crunchsol2');
assert.strictEqual(barre['lower-b'], 'sdjt3 frontsquat3 mollets2 crunchsol2', 'pas le même exercice que la séance jumelle');
assert.strictEqual(barre['upper-b'].split(' ')[2], 'tractions2', 'doublon accepté en dernier recours');
assert.ok(!JSON.stringify(gen(FULL, ['hack', 'squat']).program).includes('"hack"'), 'exercice refusé : jamais proposé');
assert.deepStrictEqual(gen(FULL, ['hack']).program.keyLifts, ['dchalteres', 'tractions', 'squat', 'sdjt'], 'objectif de charge : exercice qui remplace');
assert.strictEqual(gen(FULL, LIB.CATALOGUE.map(e => e.id)).program, null, 'tout refusé : pas de programme');
// Toutes les combinaisons de matériel, et chaque refus seul
for (let k = 0; k < 128 + LIB.CATALOGUE.length; k++) {
  const eq = k < 128 ? FULL.filter((_, i) => k >> i & 1) : FULL, ref = k < 128 ? [] : [LIB.CATALOGUE[k - 128].id], g = gen(eq, ref).program;
  assert.deepStrictEqual(L.validateProgram(g), [], 'programme généré valide : ' + eq + ref);
  for (const s of g.sessions) {
    assert.strictEqual(new Set(s.ex.map(e => e.id)).size, s.ex.length, 'doublon dans une séance');
    assert.ok(s.ex.reduce((t, e) => t + e.s, 0) <= 22 && s.ex.every(e => e.s <= 4));
    for (const e of s.ex) assert.ok(cat[e.id].equipment.some(a => a.every(q => eq.includes(q))) && !ref.includes(e.id) && e.id !== 'nordic', e.id + ' impossible');
  }
}
// Blocs donnés par l'utilisateur : reps et RIR de chaque semaine
L.setProgram(neutral.program);
const gx = id => neutral.program.sessions.flatMap(s => s.ex).find(e => e.id === id);
// Aucune semaine allégée prévue : la 6e semaine de chaque bloc est une semaine de travail, allégée seulement après 3 signaux de fatigue (choix de l'utilisateur, 20/12/2026)
assert.ok(neutral.program.mesos.every(m => !m.deload) && neutral.program.mesos.length === 4);
for (let w = 1; w <= 24; w++) {
  const b = LIB.BLOCKS[Math.ceil(w / 6) - 1];
  assert.strictEqual(L.isLight(w), false);
  assert.strictEqual(L.isLight(w, 3), true);
  for (const id of ['dchalteres', 'rowingmachine']) { assert.deepStrictEqual(L.rangeFor(w, gx(id)), b.poly); assert.strictEqual(L.rirFor(w, gx(id)), b.rirPoly); assert.strictEqual(L.rirFor(w, gx(id), 3), '3'); }
  assert.deepStrictEqual(L.rangeFor(w, gx('pecfly')), b.iso); assert.strictEqual(L.rirFor(w, gx('pecfly')), b.rirIso);
  assert.deepStrictEqual([L.rangeFor(w, gx('latpoulie')), L.rangeFor(w, gx('oiseau')), L.rangeFor(w, gx('mollets'))], [[15, 20], [20, 30], [12, 20]]);
}
assert.strictEqual(L.rirFor(1, gx('pecfly'), 3), '3', 'semaine allégée anticipée : même RIR');
assert.strictEqual(neutral.program.sessions.flatMap(s => s.ex).reduce((t, e) => t + L.setsFor(6, e, 3), 0), 31);
assert.ok(L.fatigueAdvice(3).text.includes('RIR 3.'));
assert.deepStrictEqual(neutral.program.sessions[0].ex.map((e, i) => L.warmupFor(neutral.program.sessions[0].ex, i).length), [3, 2, 0, 2, 1, 0, 0], 'séries W selon la catégorie');
L.setProgram(DEF);
assert.strictEqual(L.rirFor(7, ex('decline')), '3-4', 'programme sans rirLight : inchangé');
assert.ok(L.fatigueAdvice(3).text.includes('RIR 3-4.'));
assert.ok(L.validateProgram({ ...clone(mini), rirLight: 3 }).some(e => e.includes('rirLight')));
// Fin de programme : dernière semaine, puis terminé ; les semaines décalées repoussent la fin
L.setProgram(neutral.program);
assert.strictEqual(L.cycleState('2027-06-13'), null, 'semaine 23');
assert.strictEqual(L.cycleState('2027-06-14'), 'last', 'semaine 24');
assert.strictEqual(L.cycleState('2027-06-20'), 'last');
assert.strictEqual(L.cycleState('2027-06-21'), 'over');
assert.strictEqual(L.cycleState('2027-06-21', ['2027-03-01']), 'last', 'décalage : une semaine de plus');
assert.strictEqual(L.cycleState('2026-12-01'), null, 'pas commencé');
// Nouveau cycle en attente : appliqué à sa date de début seulement, contrôlé par migrate()
const nextP = gen(FULL, []).program; nextP.start = '2027-06-21';
assert.strictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program: mini, next: nextP }, DEF).next.start, '2027-06-21');
for (const next of [undefined, null, 5, { format: 'x' }]) assert.strictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program: mini, next }, DEF).next, null);
// Dernier recours : exercice relié qui travaille le muscle à 0,5, sans doublon
const noFentes = gen(['halteres', 'banc'], ['fentes']);
assert.strictEqual(list(noFentes)['lower-b'], 'sdjthalteres3 fentesbulgares3 mollets2 crunchsol2');
assert.deepStrictEqual(noFentes.low.find(x => x.m === 'quadriceps'), { m: 'quadriceps', v: 1.5, base: 6 });
L.setProgram(DEF);
// Morphologie (règles validées le 28/11/2026) : réponses → étiquettes. Réponse absente = « Je ne sais pas »
const M = LIB.MORPHO, tags = a => L.morphoTags(a, M).sort();
assert.deepStrictEqual(tags({}), []);
assert.deepStrictEqual(tags({ cage: 'non', dorsaux: 'haut', bassin: 'plat', ant: ['genou', 'inconnu'] }), ['ant_genou', 'cage_plate', 'dorsaux_courts', 'retroversion']);
assert.deepStrictEqual(tags({ cage: 'oui', dorsaux: 'milieu', bassin: 'normal', ant: 'genou' }), [], 'oui, milieu, normal : rien ; ant doit être une liste');
assert.deepStrictEqual(tags({ buste: 'oui' }), ['femurs_longs'], 'buste court : fémurs longs');
assert.deepStrictEqual(tags({ buste: 'oui', squat: 'non' }), [], 'le squat à vide l\'emporte sur le buste');
assert.deepStrictEqual(tags({ buste: 'non', quadri: 'oui' }), ['femurs_longs']);
const mo = (t, equipment = FULL, refused = []) => L.generateProgram({ equipment, refused, start: '2027-01-04', tags: t }, LIB);
const total = g => g.program.sessions.reduce((n, s) => n + s.ex.reduce((m, e) => m + e.s, 0), 0);
// Totaux du tableau validé : base, profils fictifs A à D, toutes les réponses
assert.deepStrictEqual([[], ['cage_plate', 'bras_longs', 'epaules_enroulees'], ['clavicules_courtes', 'femurs_longs', 'tibias_courts'], ['dorsaux_courts', 'trapezes_dominants', 'biceps_courts'], ['ischios_retard', 'ant_genou', 'ant_lombaire', 'retroversion']].map(t => total(mo(t))), [53, 53, 57, 55, 56]);
const all = mo(['cage_plate', 'bras_longs', 'clavicules_courtes', 'epaules_enroulees', 'trapezes_dominants', 'dorsaux_courts', 'biceps_courts', 'femurs_longs', 'ischios_retard', 'ant_epaule', 'ant_coude', 'ant_genou', 'ant_lombaire', 'retroversion']);
assert.deepStrictEqual(list(all), { 'upper-a': 'oiseau2 decline3 pullover2 tractions3 ecartepoulie2 latpoulie3 marteau4', 'lower-a': 'legcurlassis4 legext2 hack3 hipthrust2 mollets2 crunch2', 'upper-b': 'oiseaumachine2 chestpress3 tirage453 tirageneutre2 lathalteres3 triceps3', 'lower-b': 'legcurlallonge3 presse3 molletsassis2 crunch2 banclombaires2' });
assert.strictEqual(total(all), 62);
// Antécédent hanche : zone suivie proposée seulement, aucun exercice changé (pas de règle validée)
assert.deepStrictEqual(tags({ ant: ['hanche'] }), ['ant_hanche']);
assert.deepStrictEqual(M.zones.ant_hanche, ['Hanche', 'joint:hanches']);
assert.deepStrictEqual(list(mo(['ant_hanche'])), list(mo([])));
assert.deepStrictEqual(mo(['ant_hanche']).why, []);
// Objectifs de charge : l'exercice qui remplace ; soulevé retiré : plus d'objectif
assert.deepStrictEqual(all.program.keyLifts, ['decline', 'tractions', 'hack']);
assert.deepStrictEqual(mo(['ant_lombaire', 'retroversion']).program.keyLifts, ['dchalteres', 'tractions', 'hack', 'legcurlallonge']);
// Consignes de morphologie ajoutées à la note, sans doublon ; sans réponse : note du catalogue
const exOf = (g, id) => g.program.sessions.flatMap(s => s.ex).find(e => e.id === id);
assert.strictEqual(exOf(mo(['cage_plate', 'bras_longs']), 'decline').note, [cat.decline.cue, cat.decline.conditionalCues.cage_plate, cat.decline.conditionalCues.bras_longs].join(' · '));
assert.strictEqual(exOf(neutral, 'dchalteres').note, cat.dchalteres.cue);
// Pourquoi : règle appliquée, exercice interdit par un antécédent
assert.deepStrictEqual(mo(['cage_plate']).why, [{ txt: M.rules[0].txt, tags: ['cage_plate'] }]);
assert.deepStrictEqual(mo(['ant_lombaire']).why, [{ txt: 'Soulevé de terre jambes tendues remplacé par Leg curl allongé', tags: ['ant_lombaire'] }]);
assert.deepStrictEqual(neutral.why, []);
// Conseils écrits : liés à leurs séances, contrôlés à l'import ; sans réponse : espacement seul (tableau validé des séances)
const SP = 'Laisse 72 h entre deux séances du même type (Upper ou Lower).';
assert.deepStrictEqual(mo(['tibias_courts', 'cage_plate']).program.advice, [{ t: SP }, { t: M.advice[0].t }, { t: M.advice[2].t, s: ['lower-a', 'lower-b'] }]);
assert.deepStrictEqual(neutral.program.advice, [{ t: SP }]);
assert.deepStrictEqual(L.validateProgram(mo(['tibias_courts']).program), []);
for (const advice of [[{ t: '' }], [{ t: 'x', s: ['inconnue'] }], 'x', [{ t: 'x'.repeat(201) }]]) assert.strictEqual(L.validateProgram({ ...neutral.program, advice }).length, 1, JSON.stringify(advice));
// Réponses gardées dans le profil : mots courts seulement
assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, profile: { ...prof, morpho: { cage: 'non', ant: ['genou', 'genou'], bad: '<b>', X: 'y', n: 5, liste: [1] } }, program: mini }, DEF).profile.morpho, { cage: 'non', ant: ['genou'] });
assert.ok(!('morpho' in L.migrate({ v: 2, logs: {}, profile: prof, program: mini }, DEF).profile));
// Muscles prioritaires (règles validées le 28/11/2026) : haut de la fourchette, en premier, 2 au plus
const pr = (prios, t = [], equipment = FULL) => L.generateProgram({ equipment, refused: [], start: '2027-01-04', tags: t, prios }, LIB);
const volOf = (g, m) => g.program.sessions.flatMap(s => s.ex).reduce((n, e) => n + e.s * (e.muscles[m] || 0), 0);
const pecs = pr(['pecs']);
assert.strictEqual(volOf(pecs, 'pecs'), 12);
assert.deepStrictEqual(list(pecs)['upper-a'], 'dchalteres4 pecfly4 tractions3 rowingmachine2 latpoulie2 oiseau2 curlincline2', 'pecs en premier');
assert.deepStrictEqual(pecs.program.sessions.map(s => s.id), ['upper-a', 'lower-a', 'upper-b', 'lower-b'], 'haut du corps : ordre inchangé');
assert.ok(pecs.why.some(w => w.tags[0] === 'prio' && w.txt.startsWith('Pectoraux : 12 séries')));
// Premier muscle du bas : Lower en 1re et 3e position, sans jour, identifiants inchangés ; leg extension ajouté, jamais à l'échec
const quad = pr(['quadriceps']);
assert.deepStrictEqual(quad.program.sessions.map(s => [s.id, s.dow, s.name]), [['lower-a', undefined, 'Lower A'], ['upper-a', undefined, 'Upper A'], ['lower-b', undefined, 'Lower B'], ['upper-b', undefined, 'Upper B']]);
assert.deepStrictEqual(L.validateProgram(quad.program), []);
// Programme créé avant le 28/11/2026 (avec jours) : jours retirés à l'ouverture, ordre, identifiants et séances gardés ; programme écrit à la main : inchangé
const days = { 'lower-a': [1, 'Lundi'], 'upper-a': [2, 'Mardi'], 'lower-b': [4, 'Jeudi'], 'upper-b': [5, 'Vendredi'] };
const olddays = { ...quad.program, advice: [], sessions: quad.program.sessions.map(s => ({ ...s, dow: days[s.id][0], name: days[s.id][1] + ' — ' + s.name })) };
const mOld = L.migrate({ v: 2, logs: { '2027-01-04|lower-a': { done: true, ex: {} } }, profile: prof, program: olddays, next: olddays, prev: { program: olddays, start: '2027-01-04' } }, DEF);
for (const q of [mOld.program, mOld.next, mOld.prev.program]) { assert.deepStrictEqual(q.sessions, quad.program.sessions); assert.deepStrictEqual(q.advice, [{ t: SP }]); }
assert.ok(mOld.logs['2027-01-04|lower-a'].done);
assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program: mOld.program }, DEF).program, mOld.program, 'une seule fois');
assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, profile: prof, program: { ...olddays, generated: undefined } }, DEF).program.sessions[0].name, 'Lundi — Lower A');
assert.strictEqual(list(quad)['lower-b'], 'presse4 legext2 sdjt3 molletsassis2 crunch2');
assert.ok(exOf(quad, 'legext').noFail);
// Deltoïdes latéraux et postérieurs ensemble : 6 + 6
const delts = pr(['epaules_lat', 'epaules_post']);
assert.deepStrictEqual([volOf(delts, 'epaules_lat'), volOf(delts, 'epaules_post')], [6, 6]);
// Ischios prioritaires = « Ischios en retard »
assert.deepStrictEqual(list(pr(['ischios'])), list(mo(['ischios_retard'])));
// 2 au plus, muscle inconnu ignoré ; antécédent coude : triceps sous le haut, signalé
assert.deepStrictEqual(list(pr(['pecs', 'dos', 'biceps'])), list(pr(['pecs', 'dos'])));
assert.deepStrictEqual(list(pr(['avantbras'])), list(neutral));
assert.deepStrictEqual(pr(['triceps'], ['ant_coude']).short, [{ m: 'triceps', v: 7, high: 10 }]);
// Exercice ajouté : chaîne de remplacement si le matériel manque
assert.strictEqual(list(pr(['fessiers'], [], FULL.filter(q => q !== 'poulie')))['lower-b'].split(' ')[0], 'kickbackelastique4');
assert.strictEqual(list(pr(['adducteurs'], [], FULL.filter(q => q !== 'machines')))['lower-b'].split(' ')[0], 'sumosquat4');
// Repos de 1 min 30 au plus en isolation ; bloc 4 entier (semaines 19 à 24, choix de l'utilisateur, 20/12/2026) : +1 série (extra), pas en semaine allégée
assert.ok(pecs.program.sessions.flatMap(s => s.ex).filter(e => e.muscles.pecs === 1 && e.iso).every(e => e.rest <= 90));
const fly = exOf(pecs, 'pecfly');
assert.deepStrictEqual(fly.extra, { from: 19, to: 24, s: 1 });
assert.ok(!('extra' in exOf(pecs, 'tractions')));
L.setProgram(pecs.program);
assert.deepStrictEqual([17, 18, 19, 23, 24].map(w => L.setsFor(w, fly)), [4, 4, 5, 5, 5]);
assert.strictEqual(L.setsFor(24, fly, 3), 2, 'semaine allégée par la fatigue : sans la série en plus');
assert.strictEqual(L.setsFor(19, { ...fly, bonus: 1 }, 2), 4, 'fatigue à 2 : séries bonus retirées');
L.setProgram(DEF);
assert.deepStrictEqual(L.validateProgram(pecs.program), []);
for (const extra of [{ from: 19, to: 23 }, { from: 20, to: 19, s: 1 }, { from: 19, to: 23, s: 9 }, 1]) assert.strictEqual(L.validateProgram({ ...pecs.program, keyLifts: [], sessions: [{ ...pecs.program.sessions[0], ex: [{ ...fly, extra }] }] }).length, 1, JSON.stringify(extra));
// Choix gardés dans le profil, dans l'ordre
assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, profile: { ...prof, morpho: { prio: ['quadriceps', 'pecs'] } }, program: mini }, DEF).profile.morpho, { prio: ['quadriceps', 'pecs'] });
// Ancienneté (jalon 2, tranches choisies par l'utilisateur le 20/12/2026) : débutant < 2 ans, intermédiaire < 5, avancé < 15, expert
{
  const P = s => L.practicePhase(s, '2026-12-20');
  assert.deepStrictEqual(P('2025-01'), { months: 23, key: 'debutant', label: 'Débutant' });
  assert.deepStrictEqual([P('2024-12'), P('2022-01'), P('2021-12'), P('2012-01'), P('2011-12'), P('1950-01')].map(p => [p.months, p.key]),
    [[24, 'intermediaire'], [59, 'intermediaire'], [60, 'avance'], [179, 'avance'], [180, 'expert'], [923, 'expert']]);
  assert.strictEqual(P('2026-12').key, 'debutant', 'mois en cours accepté');
  for (const bad of ['2027-01', '2026-13', '2026-00', '1949-12', '2026-1', '', undefined, 2024]) assert.strictEqual(P(bad), null, String(bad));
  const keep = s => L.migrate({ v: 2, logs: {}, profile: { ...prof, since: s }, program: mini }, DEF, '2026-12-20').profile;
  assert.strictEqual(keep('2022-09').since, '2022-09', 'ancienneté gardée par migrate()');
  for (const bad of ['2027-01', 'demain', 42]) { const p = keep(bad); assert.ok(!('since' in p) && p.prenom === 'X', 'valeur fausse retirée, profil gardé'); }
}
// Série de plus au haut de la fourchette (jalon 3, choix de l'utilisateur, 20/12/2026)
{
  const VS = (reps, rir, kg = 40) => reps.map((r, i) => ({ done: true, kg, reps: r, rir: i === reps.length - 1 ? rir : rir + 1 }));
  const row = (reps, rir, o = {}) => ({ sets: VS(reps, rir, o.kg), target: o.target || '1-2', range: o.range || [8, 12] });
  const list = [{ id: 'a', s: 3 }, { id: 'b', s: 3 }, { id: 'c', s: 2 }];
  const rows = [row([10, 10, 11], 3), row([11, 11, 11], 3), row([12, 12, 12], 3)];
  const base = { list, i: 0, n: 3, range: [8, 12], rows, phase: { key: 'intermediaire' }, ready: true, lastAdd: null, today: '2026-12-20', inc: 2.5 };
  const O = o => L.volumeOffer({ ...base, ...o });
  assert.deepStrictEqual(O({}), { kg: 40, up: 42.5 }, '3 séances avec réserve, haut de fourchette atteint');
  assert.strictEqual(O({ phase: { key: 'debutant' } }), null, 'débutant');
  assert.strictEqual(O({ phase: null }), null, 'phase inconnue');
  assert.strictEqual(O({ phase: { key: 'avance' } }).kg, 40, 'avancé');
  assert.strictEqual(O({ ready: false }), null, 'fatigue, baisse, protection, semaine allégée ou modification prévue');
  assert.strictEqual(O({ rows: rows.slice(1) }), null, 'moins de 3 séances');
  assert.strictEqual(O({ rows: [row([10, 10, 11], 2), ...rows.slice(1)] }), null, 'dernière série dans la cible : pas assez de réserve');
  assert.strictEqual(O({ rows: [...rows.slice(0, 2), row([12, 12, 11], 3)] }), null, 'haut de fourchette pas atteint partout');
  assert.strictEqual(O({ rows: [...rows.slice(0, 2), { ...rows[2], sets: [...VS([12, 12], 4), { done: true, kg: 42.5, reps: 12, rir: 3 }] }] }), null, 'charges mélangées');
  assert.strictEqual(O({ rows: [row([10, 10, 11], 3, { range: [10, 15] }), ...rows.slice(1)] }), null, 'autre fourchette');
  assert.strictEqual(O({ rows: [...rows.slice(0, 2), { ...rows[2], sets: rows[2].sets.map((s, i) => i === 1 ? { ...s, stop: true } : s) }] }), null, 'série arrêtée');
  assert.strictEqual(O({ rows: [row([10, 11], 3), ...rows.slice(1)] }), null, 'pas 3 séries');
  assert.strictEqual(O({ n: 4 }), null, 'séries prévues cette semaine différentes de 3');
  assert.strictEqual(O({ i: 2 }), null, 'exercice à 2 séries : jamais (3 à 4 seulement)');
  assert.strictEqual(O({ list: [{ id: 'a', s: 3, pair: true }, ...list.slice(1)] }), null, 'superset');
  assert.strictEqual(O({ list: [{ id: 'a', s: 3, unit: 's' }, ...list.slice(1)] }), null, 'exercice en durée');
  // Ordre : 1er exercice d'abord, puis le suivant 7 jours après l'ajout
  assert.strictEqual(O({ i: 1 }), null, '1er exercice encore à 3 séries');
  const after = [{ id: 'a', s: 4 }, ...list.slice(1)];
  assert.strictEqual(O({ i: 1, list: after, lastAdd: '2026-12-15' }), null, 'ajout il y a 5 jours');
  assert.deepStrictEqual(O({ i: 1, list: after, lastAdd: '2026-12-13' }), { kg: 40, up: 42.5 }, '7 jours après l\'ajout');
  assert.deepStrictEqual(O({ i: 1, list: [{ id: 'x', s: 3, unit: 's' }, { id: 'b', s: 3 }] }), { kg: 40, up: 42.5 }, 'exercice en durée placé avant : ignoré');
  assert.deepStrictEqual(O({ i: 1, list: [{ id: 'x', s: 2 }, { id: 'b', s: 3 }] }), { kg: 40, up: 42.5 }, 'exercice à 2 séries placé avant : ignoré');
  assert.deepStrictEqual(O({ rows: rows.map(r => ({ ...r, sets: r.sets.map(s => ({ ...s, kg: 0 })) })) }), { kg: 0, up: 2.5 }, 'poids du corps : lest');
  // 1re séance : haut, haut, haut, bas ; la suivante reprend « total +1 » sur 4 séries (lissage)
  assert.deepStrictEqual(L.addedSetTarget([8, 12], 4), [12, 12, 12, 8]);
  assert.deepStrictEqual(H(R(40, 12, 12, 12, 8), { past: [R(40, 12, 12, 12, 8)], efforts: ['soft'], n: 4, need: 4 }).target, [11, 11, 11, 12]);
  // Choix enregistré dans la séance, nettoyé par migrate()
  assert.deepStrictEqual(L.cleanVolume({ a: 'add', b: 'load', c: 'x', 'mauvais id': 'add' }), { a: 'add', b: 'load' });
  assert.deepStrictEqual(L.cleanVolume(null), {});
  const mv = L.migrate({ v: 2, logs: { '2026-12-14|a': { ex: {}, volume: { a: 'add', z: 9 } } }, profile: { ...prof }, program: mini }, DEF, '2026-12-20');
  assert.deepStrictEqual(mv.logs['2026-12-14|a'].volume, { a: 'add' });
  // Progression commune : la série est ajoutée dans toutes les séances de l'exercice, sinon le lien serait refusé
  const lk = { ...clone(DEF), linked: ['latpoulie'] };
  for (const s of lk.sessions) for (const x of s.ex) if (x.id === 'latpoulie') x.s = 4;
  assert.deepStrictEqual(L.validateProgram(lk), []);
}
// Retour en arrière (jalon 4, choix de l'utilisateur, 20/12/2026) : 4 à 3 séries quand la dernière s'effondre 3 séances de suite
{
  const row = (...reps) => ({ sets: reps.map(r => ({ done: true, kg: 40, reps: r })) });
  const caught = row(12, 12, 12, 11), fall = row(12, 12, 12, 7);
  const base = { list: [{ id: 'a', s: 4 }, { id: 'b', s: 3 }], i: 0, n: 4, rows: [caught, fall, fall, fall], phase: { key: 'avance' }, ready: true, inc: 2.5 };
  const C = o => L.cutOffer({ ...base, ...o });
  assert.deepStrictEqual(C({}), { kg: 40, up: 42.5 }, '12-12-12 puis 7, trois fois');
  assert.ok(C({ phase: { key: 'expert' } }));
  for (const phase of [{ key: 'intermediaire' }, { key: 'debutant' }, null]) assert.strictEqual(C({ phase }), null, 'avancé ou expert seulement');
  assert.strictEqual(C({ ready: false }), null, 'fatigue, protection, semaine allégée ou modification prévue');
  assert.strictEqual(C({ rows: [caught, fall, fall] }), null, 'deux chutes seulement');
  assert.strictEqual(C({ rows: [caught, fall, caught, fall, fall] }), null, 'chutes pas de suite');
  assert.strictEqual(C({ rows: [caught, fall, fall, row(12, 12, 12, 8)] }), null, '67 % : baisse ordinaire');
  assert.ok(C({ rows: [caught, fall, fall, row(10, 10, 10, 6)] }), '60 % juste');
  assert.strictEqual(C({ rows: [caught, fall, fall, row(12, 10, 9, 5)] }), null, 'premières séries déjà en baisse : fatigue');
  assert.strictEqual(C({ rows: [fall, fall, fall] }), null, 'aucune séance avant la chute');
  assert.strictEqual(C({ rows: [row(12, 12, 12, 8), fall, fall, fall] }), null, '4e série récente, jamais au niveau des autres');
  assert.strictEqual(C({ rows: [row(12, 12, 12), fall, fall, fall] }), null, 'séance à 3 séries : ne prouve rien sur la 4e');
  const edit = f => ({ rows: [caught, fall, fall, { sets: fall.sets.map(f) }] });
  assert.strictEqual(C(edit((s, i) => i === 3 ? { ...s, kg: 42.5 } : s)), null, 'charges mélangées');
  assert.strictEqual(C(edit((s, i) => i === 3 ? { ...s, stop: true } : s)), null, 'série arrêtée');
  assert.strictEqual(C({ i: 1, n: 3 }), null, 'exercice à 3 séries');
  assert.strictEqual(C({ n: 5 }), null, 'séries prévues cette semaine différentes de 4');
  assert.strictEqual(C({ list: [{ id: 'a', s: 4, pair: true }, { id: 'b', s: 4 }] }), null, 'superset, exercice A');
  assert.strictEqual(C({ i: 1, list: [{ id: 'a', s: 4, pair: true }, { id: 'b', s: 4 }] }), null, 'superset, exercice B');
  assert.strictEqual(C({ list: [{ id: 'a', s: 4, unit: 's' }] }), null, 'exercice en durée');
  assert.deepStrictEqual(C({ rows: base.rows.map(r => ({ sets: r.sets.map(s => ({ ...s, kg: 0 })) })) }), { kg: 0, up: 2.5 }, 'poids du corps : lest');
  assert.deepStrictEqual(L.cleanVolume({ a: 'cut', b: 'keep', c: 'drop' }), { a: 'cut', b: 'keep' });
}
// Explication seulement si la règle change quelque chose : leg curl déjà en tête par « ischios en retard »
assert.deepStrictEqual(mo(['ischios_retard', 'ant_genou']).why.map(w => w.txt), [M.rules[8].txt]);

// Profil femme (spécification de l'utilisateur, Femme_valide.xlsx, 28/11/2026)
const fe = (t = [], prios = [], equipment = FULL) => L.generateProgram({ equipment, refused: [], start: '2027-01-04', tags: t, prios, sexe: 'f' }, LIB);
const fb = fe();
assert.deepStrictEqual(list(fb), { 'lower-a': 'hipthrust3 fentesbulgares3 legcurlassis3 abducteurs2 mollets2 crunch2', 'upper-a': 'tractions3 inclinemachine2 rowingmachine2 pecfly2 latpoulie2 oiseau2 curlincline2', 'lower-b': 'sdjt3 presse3 legext2 molletsassis2 crunch2', 'upper-b': 'tiragehorizontal3 chestpress2 tirageneutre2 lathalteres2 oiseaumachine2 triceps4' });
assert.deepStrictEqual(fb.program.sessions.map(s => s.id), ['lower-a', 'upper-a', 'lower-b', 'upper-b'], 'bas du corps en premier');
assert.deepStrictEqual([volOf(fb, 'fessiers'), volOf(fb, 'pecs'), volOf(fb, 'dos'), volOf(fb, 'quadriceps')], [11, 6, 10, 6.5]);
assert.deepStrictEqual([fb.low, fb.why], [[], []]);
assert.deepStrictEqual(fb.program.keyLifts, ['hipthrust', 'sdjt', 'tractions', 'inclinemachine']);
assert.ok(['presse', 'fentesbulgares'].every(id => exOf(fb, id).note.includes('genoux dans l\'axe')) && !exOf(fb, 'hipthrust').note.includes('genoux dans l\'axe'));
assert.deepStrictEqual(L.validateProgram(fb.program), []);
assert.deepStrictEqual(list(L.generateProgram({ equipment: FULL, refused: [], start: '2027-01-04', sexe: 'h' }, LIB)), list(neutral), 'homme : base inchangée');
// Règles propres à la base femme : remplacement là où est l'exercice ; leg extension devant la presse ; règle sans effet masquée
assert.ok(!list(fe(['ant_epaule']))['upper-a'].includes('inclinemachine') && list(fe(['ant_epaule']))['upper-a'].includes('chestpress2'));
assert.deepStrictEqual(fe(['ant_epaule']).program.keyLifts, ['hipthrust', 'sdjt', 'tractions', 'chestpress']);
assert.strictEqual(list(fe(['cage_plate', 'bras_longs']))['upper-a'], 'tractions3 chestpress2 rowingmachine2 ecartepoulie2 latpoulie2 oiseau2 curlincline2');
for (const t of [['trapezes_dominants'], ['trapezes_dominants', 'dorsaux_courts']]) { const u = list(fe(t))['upper-a'] + ' ' + list(fe(t))['upper-b']; assert.ok(!/rowingmachine|tiragehorizontal/.test(u) && u.includes('tirage45'), u); }
assert.deepStrictEqual([list(fe(['femurs_longs']))['lower-b'], list(fe(['femurs_longs']))['lower-a'], fe(['femurs_longs']).why], ['sdjt3 legext2 presse3 molletsassis2 crunch2', list(fb)['lower-a'], [{ txt: 'Leg extension avant la presse', tags: ['femurs_longs'] }]]);
assert.deepStrictEqual([list(fe(['cage_plate'])), fe(['cage_plate']).why], [list(fb), []]);
assert.strictEqual(list(fe(['ischios_retard']))['lower-a'].split(' ')[0], 'legcurlassis4', 'sécurité et posture avant fessiers');
assert.deepStrictEqual(fe(['ant_lombaire']).program.keyLifts, ['hipthrust', 'legcurlallonge', 'tractions', 'inclinemachine']);
// Priorités : haut du corps en priorité 1, séances du haut en premier ; fessiers : abducteurs à 3 séries, 12 par semaine
const fp = fe([], ['pecs']);
assert.deepStrictEqual([fp.program.sessions.map(s => s.id), fp.why.at(-1).txt], [['upper-a', 'lower-a', 'upper-b', 'lower-b'], 'Séances du haut du corps en 1re et 3e position']);
assert.deepStrictEqual(fe([], ['quadriceps']).program.sessions.map(s => s.id), ['lower-a', 'upper-a', 'lower-b', 'upper-b']);
assert.deepStrictEqual([volOf(fe([], ['fessiers']), 'fessiers'), exOf(fe([], ['fessiers']), 'abducteurs').s], [12, 3]);
// Haltères et banc : développé couché en dernier recours, quadriceps signalé sous la base
const fh = fe([], [], ['halteres', 'banc']);
assert.ok(exOf(fh, 'dchalteres') && fh.low.some(x => x.m === 'quadriceps'));

// Poids de l'accueil : vide accepté, 30 à 300 kg
assert.deepStrictEqual(L.checkWeight(''), { kg: null });
assert.deepStrictEqual(L.checkWeight('72.5'), { kg: 72.5 });
assert.deepStrictEqual([L.checkWeight('30').kg, L.checkWeight('300').kg], [30, 300]);
assert.ok(L.checkWeight('29').error && L.checkWeight('301').error && L.checkWeight('abc').error);

// Prénom : sans accents, majuscules ni espaces autour ; comparé par empreinte (prénoms fictifs, jamais les vrais ici)
assert.strictEqual(L.normName('  ÉLodie '), 'elodie');
assert.strictEqual(L.NAME_HASHES.length, 3);
const sha = s => require('crypto').createHash('sha256').update(s).digest('hex');
// Séance vide : un exercice dont toutes les séries sont « bonus » tombe à 0 en fatigue 2 (l'écran Workout doit le supporter)
assert.strictEqual(L.setsFor(3, { s: 2, bonus: 2 }, 2), 0, 'bonus = s : 0 série en fatigue 2');
// Programme importé : textes trop longs refusés, programme par défaut accepté
assert.deepStrictEqual(L.programTooLong(DEF), [], 'programme par défaut dans les longueurs');
{
  const long = clone(DEF); long.name = 'x'.repeat(81); long.sessions[0].ex[0].note = 'y'.repeat(1001); long.sessions[0].ex[0].tempo = 'z'.repeat(21);
  assert.strictEqual(L.programTooLong(long).length, 3, 'nom, note et tempo trop longs signalés');
  assert.deepStrictEqual(L.validateProgram(long), [], 'migrate() garde un programme enregistré trop long');
}
// Notes perso : gardées par migrate(), coupées à 300 caractères, clés invalides et notes vides retirées
{
  const m = L.migrate({ v: 2, logs: {}, notes: { decline: 'Banc cran 3', hack: 'a'.repeat(400), '<b>': 'x', vide: '  ', n: 5 } }, DEF);
  assert.deepStrictEqual(Object.keys(m.notes), ['decline', 'hack']);
  assert.strictEqual(m.notes.hack.length, 300);
  assert.deepStrictEqual(L.migrate({ v: 2, logs: {} }, DEF).notes, {}, 'ancienne sauvegarde sans notes');
}

// ---------- Nutrition (aliments fictifs) ----------
{
  const food = { id: 'm1', name: 'Aliment test', kcal: 350, p: 12.5, c: 60, f: 5 };
  assert.deepStrictEqual(L.cleanFood(food), food);
  assert.deepStrictEqual(L.scaleMacros(food, 150), { kcal: 525, p: 18.8, c: 90, f: 7.5 }, 'kcal à l\'entier, macros à 0,1');
  assert.deepStrictEqual(L.scaleMacros(food, 33), { kcal: 116, p: 4.1, c: 19.8, f: 1.7 });
  assert.strictEqual(L.cleanFood({ ...food, kcal: 1001 }), null, 'kcal au-delà de 1000 refusées');
  assert.strictEqual(L.cleanFood({ ...food, p: 101 }), null, 'macro au-delà de 100 g refusée');
  assert.strictEqual(L.cleanFood({ ...food, f: -1 }), null);
  assert.strictEqual(L.cleanFood({ ...food, name: '  ' }), null, 'nom obligatoire');
  assert.strictEqual(L.cleanFood({ ...food, id: '<b>' }), null);
  assert.strictEqual(L.cleanFood({ ...food, name: 'x'.repeat(100), brand: 'y'.repeat(100) }).brand.length, 80, 'textes coupés à 80');
  assert.strictEqual(L.cleanFood({ ...food, kcal: '350,4' }).kcal, 350, 'nombre en texte avec virgule accepté');
  assert.deepStrictEqual(L.cleanFoods({ m1: food, bad: { name: 'x' }, '<b>': food }), { m1: food });

  // Table Ciqual 2025 (règles de l'utilisateur, 03/12/2026) : chaque aliment passe cleanFood() tel quel (bornes, arrondis),
  // clé = id = ciqual_<code> ; 161 aliments avec une valeur « - » laissés de côté. Noms coupés à 80 sauf s'ils devenaient
  // identiques (gardés entiers, coupés par cleanFood() seulement si l'aliment est copié dans « Mes aliments ») : aucun doublon.
  const base = Object.entries(L.BASE_FOODS);
  assert.strictEqual(base.length, 3323, 'aliments Ciqual gardés');
  for (const [k, f] of base) {
    assert.ok(k === f.id && /^ciqual_\d+$/.test(k), k + ' : identifiant ciqual_<code>');
    assert.deepStrictEqual(L.cleanFood(f), { ...f, name: f.name.slice(0, 80) }, k + ' modifié par cleanFood()');
  }
  assert.strictEqual(new Set(base.map(([, f]) => f.name)).size, base.length, 'noms Ciqual tous différents');
  // Chaque mot tapé, n'importe où (choix de l'utilisateur) : « riz cuit » ne trouvait rien
  assert.ok(L.searchFoods(L.BASE_FOODS, 'riz cuit').some(f => f.id === 'ciqual_9104'), 'riz cuit → Riz blanc, cuit');
  assert.strictEqual(L.searchFoods(L.BASE_FOODS, 'riz').length, 20, '20 résultats au plus');
  // Ligne recopiée du fichier source : kcal UE 1169/2011, protéines N x 6,25 ; « traces » de glucides → 0
  assert.deepStrictEqual(L.BASE_FOODS.ciqual_17270, { id: 'ciqual_17270', name: "Huile d'olive vierge extra", kcal: 899, p: 0.3, c: 0, f: 99.9, su: 0, fi: 0, ag: 15.2, sel: 0 }, 'valeurs en plus lues dans la table');
  assert.strictEqual(L.searchFoods({ m9: { ...food, id: 'm9', name: 'Riz maison' }, ...L.BASE_FOODS }, 'riz')[0].id, 'm9', 'aliment du téléphone avant la table');

  // Filtre marque (13/12/2026) : marques fréquentes d'abord, sans accents ni majuscules, puces seulement s'il y a de quoi trier
  const bf = [{ name: 'a', brand: 'Danone' }, { name: 'b', brand: 'Carrefour' }, { name: 'c', brand: 'DANONE' }, { name: 'd' }];
  assert.deepStrictEqual(L.brandsOf(bf), ['Danone', 'Carrefour'], 'Danone (2) avant Carrefour (1), DANONE = Danone');
  assert.deepStrictEqual(L.brandsOf([bf[0], bf[2]]), [], 'une seule marque, rien à trier');
  assert.deepStrictEqual(L.brandsOf([bf[0], bf[3]]), ['Danone'], 'une marque et un aliment sans marque');
  assert.deepStrictEqual(L.byBrand(bf, 'danone').map(f => f.name), ['a', 'c']);
  assert.strictEqual(L.byBrand(bf, null).length, 4, 'aucune marque choisie : tout');

  // Journal : total, repas, sous-totaux
  const e = (meal, kcal, p) => ({ id: 'e' + kcal, foodId: 'm1', name: 'Aliment test', grams: 100, meal, kcal, p, c: 1, f: 1 });
  const day = L.dayNutrition([e('matin', 300, 10.05), e('matin', 200, 5), e('soir', 450, 30)]);
  assert.strictEqual(day.kcal, 950);
  assert.strictEqual(day.p, 45.1);
  assert.strictEqual(day.meals.matin.kcal, 500);
  assert.strictEqual(day.meals.matin.entries.length, 2);
  assert.strictEqual(day.meals.midi.kcal, 0);
  assert.deepStrictEqual(L.dayNutrition(undefined).kcal, 0, 'jour sans entrée');

  // Sucres, fibres, AGS, sel (06/12/2026) : facultatifs, inconnus jamais comptés comme 0
  const fx = L.cleanFood({ name: 'Skyr test', kcal: 60, p: 10, c: 4, f: 0.2, su: '4,1', fi: 0, ag: 0.1, sel: 101 }, 'mx');
  assert.deepStrictEqual([fx.su, fx.fi, fx.ag, fx.sel], [4.1, 0, 0.1, undefined], 'virgule lue, 0 gardé, hors bornes = inconnu');
  assert.deepStrictEqual(L.scaleMacros(fx, 150), { kcal: 90, p: 15, c: 6, f: 0.3, su: 6.15, fi: 0, ag: 0.15 }, 'valeurs connues seulement');
  const dx = L.dayNutrition([{ ...e('midi', 100, 1), su: 2, sel: 0.5 }, e('midi', 100, 1), { ...e('soir', 100, 1), su: 3 }]);
  assert.strictEqual(dx.su, 5);
  assert.deepStrictEqual(dx.miss, { su: 1, fi: 3, ag: 3, sel: 2 }, 'entrées sans la valeur comptées à part');
  assert.strictEqual(dx.meals.soir.miss.su, 0);
  // Recalcul : une valeur que l'aliment n'a plus disparaît de l'entrée
  assert.strictEqual(L.rescale({ ...e('midi', 100, 1), sel: 9 }, { kcal: 100, p: 1, c: 1, f: 1 }, 200).sel, undefined);
  assert.strictEqual(L.rescale(e('midi', 100, 1), fx, 200).grams, 200);
  // Recette : valeur connue seulement si chaque ingrédient la donne
  const rx = L.recipeFood('rx', 'Bol', { items: [{ foodId: 'a', name: 'A', grams: 100, kcal: 100, p: 1, c: 1, f: 1, su: 5, fi: 2 }, { foodId: 'b', name: 'B', grams: 100, kcal: 100, p: 1, c: 1, f: 1, su: 1 }] });
  assert.deepStrictEqual([rx.su, rx.fi], [3, undefined]);
  // Open Food Facts : sel lu, sinon sodium x 2,5
  const offx = L.parseOffProduct('123', { status: 1, product: { product_name: 'P', nutriments: { 'energy-kcal_100g': 50, proteins_100g: 1, carbohydrates_100g: 2, fat_100g: 3, sugars_100g: 1.5, fiber_100g: 2, 'saturated-fat_100g': 0.4, sodium_100g: 0.2 } } });
  assert.deepStrictEqual([offx.su, offx.fi, offx.ag, offx.sel], [1.5, 2, 0.4, 0.5]);
  // Anciennes entrées complétées par migrate() depuis l'aliment connu, kcal figées inchangées
  const old = L.migrate({ logs: {}, foods: { mx: fx }, foodLogs: { '2026-12-01': [{ id: 'e1', foodId: 'mx', name: 'Skyr test', grams: 200, meal: 'matin', kcal: 999, p: 1, c: 1, f: 1 }, { id: 'e2', foodId: 'ciqual_17270', name: 'Huile', grams: 10, meal: 'midi', kcal: 90, p: 0, c: 0, f: 10 }] } }, DEF);
  const [o1, o2] = old.foodLogs['2026-12-01'];
  assert.deepStrictEqual([o1.kcal, o1.su, o1.sel], [999, 8.2, undefined]);
  assert.strictEqual(o2.ag, 1.52, 'aliment Ciqual retrouvé');
  // Renommer (06/12/2026) : aliment du téléphone renommé partout, valeurs inchangées ; Ciqual copié, journal Ciqual intact
  const nlogs = { '2026-12-01': [{ id: 'e1', foodId: 'mx', name: 'Skyr test', grams: 200, meal: 'matin', kcal: 120, p: 20, c: 8, f: 0.4, su: 8.2 }, { id: 'e2', foodId: 'ciqual_17270', name: 'Huile', grams: 10, meal: 'midi', kcal: 90, p: 0, c: 0, f: 10 }] };
  const ren = L.renameFood({ mx: fx }, nlogs, 'mx', '  Mon skyr  ', L.BASE_FOODS, 'mnew');
  assert.strictEqual(ren.food.name, 'Mon skyr');
  assert.strictEqual(ren.foodLogs['2026-12-01'][0].name, 'Mon skyr', 'repas déjà noté renommé');
  assert.strictEqual(ren.foodLogs['2026-12-01'][0].kcal, 120, 'valeurs inchangées');
  const renC = L.renameFood({}, nlogs, 'ciqual_17270', 'Huile olive', L.BASE_FOODS, 'mnew');
  assert.deepStrictEqual([renC.food.id, renC.food.name, renC.food.kcal, renC.food.ag], ['mnew', 'Huile olive', 899, 15.2], 'copie Ciqual');
  assert.strictEqual(renC.foodLogs, nlogs, 'journal Ciqual inchangé');
  assert.strictEqual(L.BASE_FOODS.ciqual_17270.name, "Huile d'olive vierge extra", 'table Ciqual intacte');
  assert.strictEqual(L.renameFood({ mx: fx }, nlogs, 'mx', '   ', L.BASE_FOODS, 'm2'), null, 'nom vide refusé');
  // Portions : grammes d'un nombre de portions, portion définie, nombre gardé dans le journal
  assert.strictEqual(L.portionGrams(30, 2), 60);
  assert.strictEqual(L.portionGrams(45, 0.5), 22.5);
  assert.strictEqual(L.portionGrams(30, 0), null, '0 portion refusé');
  assert.strictEqual(L.portionGrams(30, 200), null, 'plus de 5000 g refusé');
  const sv = L.setServing({ mx: fx }, 'mx', 40, L.BASE_FOODS, 'mnew');
  assert.strictEqual(sv.foods.mx.serving, 40, 'portion d’un aliment du téléphone');
  const svC = L.setServing({}, 'ciqual_17270', 15, L.BASE_FOODS, 'mnew');
  assert.ok(svC.foods.mnew && svC.foods.mnew.serving === 15 && !L.BASE_FOODS.ciqual_17270.serving, 'Ciqual copié, table intacte');
  assert.strictEqual(L.setServing({ mx: fx }, 'mx', 0, L.BASE_FOODS, 'm2'), null, 'portion de 0 g refusée');
  assert.strictEqual(L.setServing({ r1: { ...fx, id: 'r1', recipe: { items: [] } } }, 'r1', 50, L.BASE_FOODS, 'm2'), null, 'recette refusée');
  // Partage : aller-retour aliment et recette, lien ou code collé, valeurs reçues recalculées, code abîmé refusé
  const shF = { ...fx, id: 'mx', name: 'Galette « maison » é', serving: 40 }, shC = L.shareCode(shF);
  assert.deepStrictEqual(L.readShare(shC, 'mz'), { ...L.cleanFood(shF, 'mz') }, 'aliment partagé relu à l’identique (accents compris)');
  assert.strictEqual(L.readShare('Regarde : https://exemple.test/app/#partage=' + shC + ' bon appétit', 'mz').name, shF.name, 'lien dans un message');
  const shR = L.recipeFood('r9', 'Plat test', { items: [{ foodId: 'mx', name: 'A', grams: 200, kcal: 300, p: 20, c: 30, f: 10 }, { foodId: 'ciqual_17270', name: 'B', grams: 100, kcal: 60, p: 1, c: 2, f: 0 }], portions: 2 });
  const shR2 = L.readShare(L.shareCode({ ...shR, kcal: 999 }), 'mr');
  assert.ok(shR2.id === 'mr' && shR2.recipe.items.length === 2 && shR2.kcal === shR.kcal && shR2.serving === 150, 'recette partagée recalculée depuis ses ingrédients');
  assert.strictEqual(L.readShare(L.shareCode({ ...fx, kcal: 5000 }), 'mz'), null, 'valeurs hors bornes refusées');
  assert.strictEqual(L.readShare(shC.slice(0, 20), 'mz'), null, 'code coupé refusé');
  assert.strictEqual(L.readShare('bonjour', 'mz'), null, 'texte sans partage refusé');
  const porLog = L.cleanFoodLogs({ '2026-12-06': [{ id: 'e1', foodId: 'mx', name: 'X', grams: 60, por: 2, meal: 'matin', kcal: 10, p: 1, c: 1, f: 1 }, { id: 'e2', foodId: 'mx', name: 'X', grams: 60, por: -1, meal: 'matin', kcal: 10, p: 1, c: 1, f: 1 }] })['2026-12-06'];
  assert.strictEqual(porLog[0].por, 2, 'nombre de portions gardé');
  assert.ok(!('por' in porLog[1]) && porLog[1].grams === 60, 'nombre faux retiré, entrée gardée');
  assert.strictEqual(L.renameFood({}, nlogs, 'inconnu', 'X', L.BASE_FOODS, 'm2'), null);

  // Repères : AGS = 12 % des kcal / 9 ; sans cible, 2000 kcal signalées
  assert.deepStrictEqual(L.nutriRefs(2700), { kcal: 2700, assumed: false, su: { max: 100 }, fi: { goal: 30, min: 25 }, ag: { max: 36 }, sel: { max: 5 } });
  assert.strictEqual(L.nutriRefs(undefined).ag.max, 27);
  assert.strictEqual(L.nutriRefs(0).assumed, true);

  // Open Food Facts : produit trouvé, kJ seuls convertis, produit introuvable ou incomplet refusé
  const off = (n, extra = {}) => ({ status: 1, product: { product_name: 'Produit fictif', brands: 'Marque A, Marque B', serving_quantity: '30', nutriments: n, ...extra } });
  assert.deepStrictEqual(L.parseOffProduct('3000000000001', off({ 'energy-kcal_100g': 389, proteins_100g: 13.5, carbohydrates_100g: '58.7', fat_100g: 7 })),
    { id: '3000000000001', name: 'Produit fictif', brand: 'Marque A', kcal: 389, p: 13.5, c: 58.7, f: 7, serving: 30 });
  assert.strictEqual(L.parseOffProduct('3000000000001', off({ 'energy-kj_100g': 1000, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 })).kcal, 239, 'kJ ÷ 4,184');
  assert.strictEqual(L.parseOffProduct('3000000000001', off({ energy_100g: 1000, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 })).kcal, 239, 'energy_100g est en kJ');
  assert.strictEqual(L.parseOffProduct('1', { status: 0 }), null, 'produit introuvable');
  assert.strictEqual(L.parseOffProduct('1', off({ 'energy-kcal_100g': 100, proteins_100g: 1 })), null, 'macros manquantes : refusé');
  assert.strictEqual(L.parseOffProduct('1', 'pas un objet'), null);
  assert.strictEqual(L.parseOffProduct('3000000000001', off({ 'energy-kcal_100g': 50, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 }, { product_name: '' })).name, 'Produit 3000000000001', 'sans nom : code affiché');

  // Liquides (choix de l'utilisateur, 13/12/2026) : valeurs pour 100 ml, quantités en ml, jamais converties
  const lq = { ...food, id: 'm2', name: 'Boisson fictive', kcal: 42, p: 0, c: 10.6, f: 0, liq: true };
  assert.strictEqual(L.cleanFood(lq).liq, true, 'liquide gardé');
  assert.strictEqual('liq' in L.cleanFood({ ...lq, liq: 'oui' }), false, 'seul true compte');
  assert.deepStrictEqual(L.scaleMacros(lq, 330), { kcal: 139, p: 0, c: 35, f: 0, liq: true }, '330 ml : valeurs pour 100 ml × 3,3, sans conversion');
  assert.strictEqual(L.parseOffProduct('3000000000002', off({ 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 }, { product_quantity_unit: 'ml' })).liq, true, 'quantité en ml : liquide');
  assert.strictEqual(L.parseOffProduct('3000000000002', off({ 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 }, { quantity: '33 cl' })).liq, true, 'sans unité, « 33 cl » : liquide');
  assert.strictEqual('liq' in L.parseOffProduct('3000000000002', off({ 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 }, { product_quantity_unit: 'g', quantity: '1 l' })), false, 'unité g : solide');
  const lqe = { id: 'e1', foodId: 'm2', name: 'Boisson fictive', grams: 250, meal: 'matin', ...L.scaleMacros(lq, 250) };
  assert.strictEqual(L.cleanFoodLogs({ '2026-12-13': [lqe] })['2026-12-13'][0].liq, true, 'entrée liquide relue');
  const fixed = L.correctFood({ m2: { ...lq, liq: undefined } }, { '2026-12-13': [{ ...lqe, liq: undefined }] }, L.cleanFood(lq));
  assert.strictEqual(fixed.foodLogs['2026-12-13'][0].liq, true, 'boisson corrigée en liquide : ses entrées passent en ml');
  assert.strictEqual('liq' in L.rescale(lqe, food, 250), false, 'aliment redevenu solide : plus de ml');
  assert.strictEqual(L.entryFood(lqe, {}).liq, true, 'aliment supprimé : reste liquide');
  // Recette : 200 ml comptés comme 200 g dans le poids du plat (choix de l'utilisateur)
  const rl = L.recipeFood('r1', 'Porridge', { items: [{ foodId: 'm2', name: 'Boisson fictive', grams: 200, ...L.scaleMacros(lq, 200) }, { foodId: 'm1', name: 'Aliment test', grams: 50, ...L.scaleMacros(food, 50) }] });
  assert.strictEqual(rl.recipe.items[0].liq, true, 'ingrédient liquide gardé');
  assert.strictEqual(rl.kcal, Math.round((84 + 175) * 100 / 250), 'poids = 200 ml + 50 g = 250 g');

  // Photos (choix de l'utilisateur, 13/12/2026) : copie data:image gardée, jamais une adresse internet ; vignette Open Food Facts contrôlée
  const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  assert.strictEqual(L.cleanFood({ ...food, img }).img, img, 'photo gardée');
  assert.strictEqual('img' in L.cleanFood({ ...food, img: 'https://exemple.test/a.jpg' }), false, 'adresse internet refusée');
  assert.strictEqual('img' in L.cleanFood({ ...food, img: 'data:image/svg+xml;base64,PHN2Zz4=' }), false, 'SVG refusé');
  assert.strictEqual('img' in L.cleanFood({ ...food, img: 'data:image/jpeg;base64,' + 'A'.repeat(20000) }), false, 'trop grosse : refusée');
  const thumb = 'https://images.openfoodfacts.org/images/products/300/000/000/0003/front_fr.3.100.jpg';
  const po = L.parseOffProduct('3000000000003', off({ 'energy-kcal_100g': 50, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 }, { image_front_thumb_url: thumb }));
  assert.strictEqual(po.imgUrl, thumb, 'vignette du résultat');
  assert.strictEqual('imgUrl' in L.cleanFood(po), false, 'la vignette distante n\'est jamais gardée');
  assert.strictEqual(L.offImgUrl('http://images.openfoodfacts.org/a.jpg'), null, 'https seulement');
  assert.strictEqual(L.offImgUrl('https://images.openfoodfacts.org.exemple.test/a.jpg'), null, 'autre serveur refusé');
  assert.strictEqual(L.offImgUrl('https://images.openfoodfacts.org/a.jpg" onerror="x'), null);
  assert.strictEqual('img' in L.readShare(L.shareCode({ ...food, img }), 'm5'), false, 'photo jamais partagée');
  assert.strictEqual('liq' in rl, false, 'une recette reste en grammes');

  // Recherche sans accents, par marque ou par code
  const foods ={ m1: { ...food, name: 'Crème dessert', brand: 'Marque' }, '3000000000001': { ...food, id: '3000000000001', name: 'Autre' } };
  assert.deepStrictEqual(L.searchFoods(foods, 'creme').map(f => f.id), ['m1']);
  assert.deepStrictEqual(L.searchFoods(foods, 'MARQUE').map(f => f.id), ['m1']);
  assert.deepStrictEqual(L.searchFoods(foods, '3000000000001').map(f => f.id), ['3000000000001']);
  assert.deepStrictEqual(L.searchFoods(foods, '  '), []);

  // migrate() : aliments, journal et objectifs gardés et nettoyés ; ancienne sauvegarde sans nutrition lisible
  const m = L.migrate({ v: 2, logs: {}, foods: { m1: food, x: { name: 'x', kcal: 5000 } }, foodLogs: { '2026-11-29': [e('midi', 400, 20), { id: 'z', meal: 'brunch' }], 'pas-une-date': [e('midi', 1, 1)], '2026-11-28': [] }, macroGoal: { kcal: '2500', p: 160, c: -5 } }, DEF);
  assert.deepStrictEqual(Object.keys(m.foods), ['m1']);
  assert.deepStrictEqual(Object.keys(m.foodLogs), ['2026-11-29']);
  assert.strictEqual(m.foodLogs['2026-11-29'].length, 1, 'entrée au repas inconnu retirée');
  assert.deepStrictEqual(m.macroGoal, { kcal: 2500, p: 160 }, 'objectif négatif retiré');
  assert.deepStrictEqual(L.migrate(clone(m), DEF), m, 'migration rejouable');
  const old2 = L.migrate({ v: 2, logs: {} }, DEF);
  assert.deepStrictEqual([old2.foods, old2.foodLogs, old2.macroGoal], [{}, {}, null]);

  // Ajout rapide : totaux sans aliment ni grammes, bornes 0-5000 kcal et 0-500 g ; anciennes lignes inchangées
  const qk = { id: 'q1', quick: true, name: ' Plat resto ', meal: 'midi', kcal: 780.4, p: 35, c: 80, f: 30 };
  assert.deepStrictEqual(L.cleanQuick(qk), { name: 'Plat resto', kcal: 780, p: 35, c: 80, f: 30 });
  assert.strictEqual(L.cleanQuick({ ...qk, kcal: 5001 }), null, 'plus de 5000 kcal refusé');
  assert.strictEqual(L.cleanQuick({ ...qk, f: 501 }), null, 'plus de 500 g refusé');
  assert.strictEqual(L.cleanQuick({ ...qk, name: '  ' }), null, 'nom obligatoire');
  assert.strictEqual(L.cleanQuick({ ...qk, p: '35' }), null, 'texte refusé');
  const ql = L.cleanFoodLogs({ '2026-11-29': [qk, { ...qk, id: 'q2', meal: 'brunch' }, { ...qk, id: 'q3', kcal: -1 }, e('midi', 400, 20)] })['2026-11-29'];
  assert.deepStrictEqual(ql.map(x => x.id), ['q1', 'e400'], 'ligne rapide gardée, fausses retirées, ligne normale gardée');
  assert.deepStrictEqual(ql[0], { id: 'q1', quick: true, meal: 'midi', name: 'Plat resto', kcal: 780, p: 35, c: 80, f: 30 });
  assert.strictEqual(L.dayNutrition(ql).meals.midi.kcal, 1180, 'ligne rapide comptée');
  assert.deepStrictEqual(L.correctFood({ m1: food }, { '2026-11-29': ql }, { ...food, kcal: 100 }).foodLogs['2026-11-29'][0], ql[0], 'correction : ligne rapide intacte');

  // Récents : du plus récent au plus ancien, sans doublon, sans ligne rapide ni aliment supprimé
  const rf = { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c' } }, le = (id, meal = 'midi') => ({ id: 'e' + id, foodId: id, meal, kcal: 100 });
  const rlogs = { '2026-11-28': [le('c'), le('x')], '2026-11-29': [le('a'), le('b'), { id: 'q', quick: true, meal: 'midi', kcal: 50 }, le('a')] };
  assert.deepStrictEqual(L.recentFoods(rlogs, rf).map(f => f.id), ['a', 'b', 'c']);
  assert.deepStrictEqual(L.recentFoods(rlogs, rf, 2).map(f => f.id), ['a', 'b']);
  assert.deepStrictEqual(L.recentFoods({}, rf), []);

  // Reprendre un repas : même repas, 7 jours avant le jour affiché, plus proche d'abord ; jour même et futur exclus
  const pl = { '2026-11-21': [le('a')], '2026-11-22': [le('a'), le('b')], '2026-11-28': [le('c', 'soir')], '2026-11-29': [le('a')], '2026-11-30': [le('b')] };
  assert.deepStrictEqual(L.pastMeals(pl, '2026-11-29', 'midi').map(x => [x.date, x.entries.length, x.kcal]), [['2026-11-22', 2, 200]]);
  assert.deepStrictEqual(L.pastMeals(pl, '2026-11-29', 'soir').map(x => x.date), ['2026-11-28']);
  assert.strictEqual(L.cleanGoal({}), null);
}

// Après une publication, une page neuve avec un ancien app.js du cache cassait l'onglet Nutrition (29/11/2026) :
// chaque script de index.html porte ?v=<numéro de VERSION de sw.js> et figure dans FILES
{
  const fs = require('fs'), html = fs.readFileSync(__dirname + '/index.html', 'utf8'), sw = fs.readFileSync(__dirname + '/sw.js', 'utf8');
  const v = /VERSION = 'muscu-(\d+)'/.exec(sw)[1], scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(scripts.length >= 6, 'scripts trouvés dans index.html');
  for (const src of scripts) {
    assert.strictEqual(src.split('?v=')[1], v, `${src} : ?v=${v} attendu (même numéro que VERSION de sw.js)`);
    assert.ok(sw.includes(`'${src.split('?')[0]}' + V`), `${src} absent de FILES dans sw.js`);
  }
}

// Bug du 13/12/2026 : un ajout lancé par le « + » de la journée renvoyait à la journée au lieu du repas
{
  const app = require('fs').readFileSync(__dirname + '/app.js', 'utf8');
  assert.ok(!app.includes("n.from === 'meal'"), 'après un ajout, toujours la page du repas');
  assert.strictEqual((app.match(/adding: null, mealView: (meal|t\.dataset\.meal) \}/g) || []).length, 3, 'ajout, ajout rapide et reprise de repas ouvrent le repas');
}

// Séance d'essai (27/12/2026) : rien n'est écrit sur l'appareil, le chronomètre s'arrête avant le retour des vraies données
{
  const app = require('fs').readFileSync(__dirname + '/app.js', 'utf8');
  assert.ok(/const save = \(\) => \{\s*if \(trial\) return;/.test(app), 'save() ne fait rien pendant l\'essai');
  assert.ok(!/setItem\(KEY,/.test(app.replace(/const save = [\s\S]*?\n\};/, '')), 'save() seule écrit les données');
  assert.ok(/function endTrial\(\) \{\s*stopHold\(\);[^\n]*\n\s*db = trial; trial = null;/.test(app), 'chronomètre arrêté avant de rendre les données');
}

// ---------- Cibles caloriques (chiffres choisis par l'utilisateur le 29/11/2026, profils fictifs) ----------
{
  const h = { sexe: 'h', poids: 80, taille: 180, age: 30, activity: '1.5' };
  // Mifflin-St Jeor : 10 x 80 + 6,25 x 180 - 5 x 30 + 5 = 1780 ; x 1,5 = 2670
  assert.deepStrictEqual(L.calcBaseNutrition({ ...h, goal: 'maintain' }), { bmr: 1780, tdee: 2670, kcal: 2670, p: 160, c: 346, f: 72 }, 'maintien : 2,0 g/kg de protéines, 0,9 de lipides, glucides = le reste');
  assert.deepStrictEqual(L.calcBaseNutrition({ ...h, goal: 'bulk' }), { bmr: 1780, tdee: 2670, kcal: 2920, p: 160, c: 390, f: 80 }, 'prise de masse : +250 kcal, lipides 1,0 g/kg');
  assert.deepStrictEqual(L.calcBaseNutrition({ ...h, goal: 'cut' }), { bmr: 1780, tdee: 2670, kcal: 2270, p: 176, c: 248, f: 64 }, 'sèche : -400 kcal, protéines 2,2 g/kg, lipides 0,8');
  // Femme : -161 ; sèche limitée à métabolisme de base x 1,1
  assert.strictEqual(L.calcBaseNutrition({ sexe: 'f', poids: 60, taille: 165, age: 40, activity: '1.35', goal: 'cut' }).kcal, 1397, 'plancher de la sèche');
  assert.strictEqual(L.calcBaseNutrition({ sexe: 'f', poids: 150, taille: 150, age: 80, activity: '1.35', goal: 'cut' }).c, 50, 'glucides jamais sous 50 g');
  assert.strictEqual(L.calcBaseNutrition({ ...h, age: undefined, goal: 'cut' }), null, 'âge obligatoire, pas de valeur par défaut');
  assert.strictEqual(L.calcBaseNutrition({ ...h, poids: undefined, goal: 'cut' }), null, 'poids obligatoire');
  assert.strictEqual(L.calcBaseNutrition({ ...h, activity: '2', goal: 'cut' }), null);

  // Cyclage équilibré sur la semaine : jour ON +10 % en maintien, jour OFF calculé, écart sur les glucides
  const base = { kcal: 2670, p: 160, c: 346, f: 72 };
  const on = L.dailyTargets(base, { isTraining: true, goal: 'maintain', sessions: 4 }), off = L.dailyTargets(base, { isTraining: false, goal: 'maintain', sessions: 4 });
  // Lipides (13/12/2026) : 72 - 8,4 = 64 un jour ON, 72 + 11,25 = 83 un jour OFF ; glucides = le reste de l'écart
  assert.deepStrictEqual([on.kcal, on.c, on.p, on.f], [2937, 431, 160, 64]);
  assert.deepStrictEqual([off.kcal, off.c, off.f], [2314, 232, 83]);
  assert.strictEqual(4 * on.kcal + 3 * off.kcal, 7 * base.kcal, 'semaine iso-calorique');
  for (const [goal, n] of [['bulk', 3], ['cut', 5], ['maintain', 2]]) {
    const a = L.dailyTargets(base, { isTraining: true, goal, sessions: n }).kcal, b = L.dailyTargets(base, { isTraining: false, goal, sessions: n }).kcal;
    assert.ok(Math.abs(n * a + (7 - n) * b - 7 * base.kcal) <= 7, `${goal}, ${n} séances : moyenne de la semaine sur la cible`);
  }
  // Baisse du jour de repos limitée à 15 % de la cible : 2670 - 400,5 ; hausse recalculée 400,5 x 3 / 4 (règle du 06/12/2026)
  assert.strictEqual(L.dailyTargets(base, { isTraining: true, goal: 'bulk', sessions: 4 }).kcal, 2970, 'prise de masse : +12 % voulu, baisse limitée à 15 %');
  assert.strictEqual(L.dailyTargets(base, { isTraining: false, goal: 'bulk', sessions: 4 }).kcal, 2270, 'jour de repos : -15 % au plus');
  assert.strictEqual(L.dailyTargets(base, { isTraining: true, goal: 'maintain', sessions: 4, light: true }).kcal, 2670, 'semaine allégée : sans cyclage');
  assert.deepStrictEqual(L.dailyTargets(base, { isTraining: true, goal: undefined, sessions: 4 }), { ...base, delta: 0 }, 'sans objectif : pas de cyclage');
  assert.strictEqual(L.dailyTargets(base, { isTraining: true, goal: 'maintain', sessions: 0 }).kcal, 2670);
  assert.strictEqual(L.dailyTargets({ kcal: 2000 }, { isTraining: true, goal: 'maintain', sessions: 4 }).c, undefined, 'sans cible de glucides : kcal seules');

  // Plan du 06/12/2026 (choix de l'utilisateur) : plancher du jour, cyclage borné, semaine allégée plate
  const cut = L.calcBaseNutrition({ ...h, goal: 'cut' }), cyc = (b, n, goal, light) => [true, false].map(t => L.dailyTargets(b, { isTraining: t, goal, sessions: n, light }));
  const [c4on, c4off] = cyc(cut, 4, 'cut');
  assert.deepStrictEqual([c4on.kcal, c4off.kcal], [2525, 1930], 'sèche 4 séances : repos limité à -15 %, au-dessus de 0,95 x 1780 (13/12/2026)');
  assert.strictEqual(4 * c4on.kcal + 3 * c4off.kcal, 7 * 2270, 'sèche 4 séances : moyenne de la semaine exacte');
  const [c6on, c6off] = cyc(cut, 6, 'cut');
  assert.deepStrictEqual([c6on.kcal, c6off.kcal], [2327, 1930], 'sèche 6 séances : pas de chute du jour de repos');
  assert.ok(Math.abs(6 * c6on.kcal + c6off.kcal - 7 * 2270) <= 3, 'sèche 6 séances : moyenne de la semaine à l\'arrondi près');
  for (const n of [0, 7]) assert.deepStrictEqual(cyc(cut, n, 'cut').map(x => x.kcal), [2270, 2270], `${n} séance(s) : sans cyclage, sans NaN`);
  const fem = L.calcBaseNutrition({ sexe: 'f', poids: 55, taille: 165, age: 30, activity: '1.35', goal: 'cut' });
  assert.strictEqual(fem.kcal, 1397, 'petit gabarit : cible au plancher 1,1 x 1270,25');
  assert.ok(fem.c >= 50 && Math.abs(fem.p * 4 + fem.c * 4 + fem.f * 9 - fem.kcal) <= 2, 'petit gabarit : glucides ≥ 50 g, macros = calories');
  assert.deepStrictEqual(cyc(fem, 4, 'cut').map(x => x.kcal), [1540, 1207], 'petit gabarit : jour de repos jusqu\'à 0,95 x 1270,25, semaine à 1,1 x');
  assert.deepStrictEqual(cyc(fem, 4, 'cut').map(x => x.f), [40, 49], 'petit gabarit : lipides jamais sous 40 g');
  for (const [goal, n] of [['cut', 4], ['bulk', 3], ['maintain', 5], ['cut', 6], ['bulk', 6]]) {
    const b = L.calcBaseNutrition({ ...h, goal });
    for (const d of cyc(b, n, goal)) assert.ok(d.c >= 50 && Math.abs(d.p * 4 + d.c * 4 + d.f * 9 - d.kcal) <= 4, `${goal} ${n} séances : glucides ≥ 50 g, macros = calories`);
  }
  assert.deepStrictEqual(cyc(L.calcBaseNutrition({ ...h, goal: 'bulk' }), 4, 'bulk', true).map(x => x.kcal), [2670, 2670], 'semaine allégée en prise de masse : dépense du jour');
  assert.deepStrictEqual(cyc(cut, 4, 'cut', true).map(x => x.kcal), [2270, 2270], 'semaine allégée en sèche : cible plate');
  assert.deepStrictEqual(cyc({ kcal: 2900, p: 160, c: 380, f: 80 }, 4, 'bulk', true).map(x => x.kcal), [2900, 2900], 'cibles à la main, semaine allégée : cible plate');
  // Moteur du 13/12/2026 (choix de l'utilisateur, pas de source) : profil fictif de référence, 4 séances
  const ref = { sexe: 'h', poids: 83, taille: 183, age: 36, activity: '1.35' }, mac = x => [x.kcal, x.p, x.c, x.f];
  const expRef = { maintain: [[2428, 166, 272, 75], [2671, 166, 351, 67], [2104, 166, 166, 86]], cut: [[2028, 183, 176, 66], [2256, 183, 249, 59], [1724, 183, 78, 76]],
    // Prise de masse : lipides 74 / 95 (hausse du jour OFF plafonnée à 15 % de 83 = 12,45 g), et non 73 / 96 du texte d'origine (confirmé par l'utilisateur le 13/12/2026)
    // jour OFF au plancher de la dépense (2428), hausse du jour ON recalculée : 250 x 3 / 4 (13/12/2026)
    bulk: [[2678, 166, 317, 83], [2866, 166, 384, 74], [2428, 166, 228, 95]] };
  for (const [goal, [b, on1, off1]] of Object.entries(expRef)) {
    const x = L.calcBaseNutrition({ ...ref, goal, sessions: 4 });
    assert.deepStrictEqual([mac(x), ...cyc(x, 4, goal).map(mac)], [b, on1, off1], `profil de référence, ${goal}`);
  }
  for (const goal of ['maintain', 'cut', 'bulk']) for (const n of [2, 3, 4, 5, 6]) {
    const x = L.calcBaseNutrition({ ...ref, goal, sessions: n }), [a, b] = cyc(x, n, goal);
    for (const k of ['kcal', 'p', 'c', 'f']) assert.ok(Math.abs((n * a[k] + (7 - n) * b[k]) / 7 - x[k]) <= 1, `${goal}, ${n} séances : moyenne de la semaine sur la cible (${k})`);
  }
  const td = n => L.calcBaseNutrition({ ...ref, goal: 'maintain', sessions: n }).tdee;
  assert.ok(td(2) < td(4) && td(6) > td(4), 'dépense selon le nombre de séances');
  assert.strictEqual(td(4), L.calcBaseNutrition({ ...ref, goal: 'maintain' }).tdee, '4 séances par défaut');
  assert.strictEqual(td(9), td(4), 'nombre de séances invalide : 4');
  for (const p of [ref, h, { sexe: 'f', poids: 52, taille: 160, age: 28, activity: '1.35' }]) for (const n of [1, 2, 3, 4, 5, 6]) {
    const x = L.calcBaseNutrition({ ...p, goal: 'bulk', sessions: n });
    assert.ok(cyc(x, n, 'bulk')[1].kcal >= x.tdee, `prise de masse, ${n} séances : jour de repos jamais sous la dépense`);
  }
  const lb = L.calcBaseNutrition({ ...ref, goal: 'bulk' });
  for (const x of cyc(lb, 4, 'bulk', true)) assert.deepStrictEqual([x.kcal, x.f, x.deltaF], [lb.tdee, lb.f, 0], 'semaine allégée : pas de cyclage des lipides, dépense en prise de masse');
  assert.strictEqual(L.NUTRI_GOALS.maintain, 'Maintien / Recomp');
  assert.deepStrictEqual(L.cleanGoal({ kcal: 2270, p: 176, c: 248, f: 64, bmr: 1780, tdee: 2670 }), { kcal: 2270, p: 176, c: 248, f: 64, bmr: 1780, tdee: 2670 }, 'métabolisme et dépense gardés avec les cibles');

  // Jour d'entraînement : séance commencée ce jour-là, ou jour prévu par le programme
  const logs = { '2026-11-30|lundi': { ex: {}, start: new Date('2026-12-02T10:00:00').getTime() } };
  assert.strictEqual(L.isTrainingDay('2026-12-02', logs, []), true, 'séance commencée ce jour');
  assert.strictEqual(L.isTrainingDay('2026-12-03', logs, []), false);
  assert.strictEqual(L.isTrainingDay('2026-11-30', {}, [{ dow: 1 }]), true, 'lundi prévu');
  assert.strictEqual(L.isTrainingDay('2026-12-01', {}, [{ dow: 1 }, {}]), false, 'séance sans jour : pas prévue');

  // Profil : objectif, activité et âge gardés par migrate(), valeurs fausses retirées
  const pr = L.migrate({ v: 2, logs: {}, profile: { prenom: 'Test', nutriGoal: 'cut', activity: 1.5, age: 30 } }, DEF).profile;
  assert.deepStrictEqual([pr.nutriGoal, pr.activity, pr.age], ['cut', '1.5', 30]);
  const bad = L.migrate({ v: 2, logs: {}, profile: { prenom: 'Test', nutriGoal: 'x', activity: 3, age: 7 } }, DEF).profile;
  assert.deepStrictEqual([bad.nutriGoal, bad.activity, bad.age], [undefined, undefined, undefined]);
  for (const [v, exp] of [['matin', 'matin'], ['soir', 'soir'], ['nuit', undefined], [3, undefined], ['__proto__', undefined]])
    assert.strictEqual(L.migrate({ v: 2, logs: {}, profile: { prenom: 'Test', trainTime: v } }, DEF).profile.trainTime, exp, `heure de séance ${v}`);
}

// Recherche par mots : pertinence, et résultats d'Open Food Facts (produits fictifs)
{
  const f = (id, name, brand) => ({ id, name, brand, kcal: 100, p: 1, c: 1, f: 1 });
  const foods = { a: f('a', 'Lait de coco'), b: f('b', 'Coco râpée'), c: f('c', 'Biscuit', 'Cocorico'), d: f('d', 'Chocolat') };
  assert.deepStrictEqual(L.searchFoods(foods, 'coco').map(x => x.id), ['b', 'a', 'c'], 'début du nom, puis début de mot, marque comprise');
  assert.deepStrictEqual(L.searchFoods(foods, 'COCÓ').map(x => x.id), ['b', 'a', 'c'], 'sans accents ni majuscules');
  const n = (kcal = 50) => ({ 'energy-kcal_100g': kcal, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 });
  const res = L.parseOffSearch({ products: [
    { code: '3000000000001', product_name: 'Yaourt fictif', brands: 'Marque', nutriments: n() },
    { code: '3000000000001', product_name: 'Doublon', nutriments: n() },
    { code: '3000000000002', product_name: 'Sans macros', nutriments: { 'energy-kcal_100g': 50 } },
    { code: 3000000000003, product_name: 'Code en nombre', nutriments: n(80) },
    { code: '<b>', product_name: 'Code invalide', nutriments: n() },
    'pas un objet', { product_name: 'Sans code', nutriments: n() },
  ] });
  assert.deepStrictEqual(res.map(x => x.id), ['3000000000001', '3000000000003'], 'produits complets, sans doublon');
  assert.strictEqual(res[0].brand, 'Marque');
  assert.deepStrictEqual(L.parseOffSearch({ products: 'x' }), []);
  assert.deepStrictEqual(L.parseOffSearch(null), []);
}

// Bas de la carte exercice : volume et meilleur e1RM des séries faites seulement
{
  const st = L.setStats([{ kg: 50, reps: 10, done: true }, { kg: 60, reps: 6, done: true }, { kg: 100, reps: 10 }, null, { kg: 0, reps: 12, done: true }]);
  assert.strictEqual(st.volume, 50 * 10 + 60 * 6, 'série non validée exclue');
  assert.strictEqual(st.best, Math.max(L.e1rm(50, 10), L.e1rm(60, 6)));
  assert.deepStrictEqual(L.setStats([]), { volume: 0, best: 0 });
}

// Budget par repas : 30 / 35 / 25 / 10 % par défaut (choix de l'utilisateur), total toujours égal à la cible du jour
{
  const b = L.mealBudgets({ kcal: 2643, p: 160, c: 333, f: 71 });
  assert.deepStrictEqual(b.matin, { kcal: 793, p: 48, c: 100, f: 21 });
  assert.deepStrictEqual(b.soir, { kcal: 661, p: 40, c: 83, f: 18 });
  assert.deepStrictEqual(b.collation, { kcal: 264, p: 16, c: 33, f: 7 });
  for (const k of ['kcal', 'p', 'c', 'f']) assert.strictEqual(Object.values(b).reduce((t, m) => t + m[k], 0), { kcal: 2643, p: 160, c: 333, f: 71 }[k], `somme des repas = cible (${k})`);
  assert.deepStrictEqual(L.mealBudgets({ kcal: 2000 }).midi, { kcal: 700 }, 'sans cible de macros : kcal seules');
  assert.deepStrictEqual(L.mealBudgets({}).matin, {}, 'sans cible : pas de budget');
  const own = { matin: 25, midi: 25, soir: 40, collation: 10 };
  assert.strictEqual(L.mealBudgets({ kcal: 2001 }, own).soir.kcal, 2001 - 500 - 500 - 200, 'le plus gros repas absorbe l\'arrondi');
  // Répartition selon l'heure de la séance (choix de l'utilisateur, 13/12/2026)
  const day = { kcal: 2671, p: 166, c: 351, f: 67 }, sum = (b, k) => Object.values(b).reduce((t, x) => t + x[k], 0);
  for (const [ctx, mode] of [[{ isTraining: true, trainTime: 'matin' }, 'matin'], [{ isTraining: true, trainTime: 'midi' }, 'midi'], [{ isTraining: true, trainTime: 'soir' }, 'soir'], [{ isTraining: false, trainTime: 'matin' }, 'off'], [{ isTraining: true, light: true, trainTime: 'matin' }, 'off'], [{ isTraining: true, trainTime: 'nuit' }, 'off']]) {
    const b = L.mealBudgets(day, null, ctx);
    for (const k of ['kcal', 'p', 'c', 'f']) assert.strictEqual(sum(b, k), day[k], `${mode} : total exact (${k})`);
    for (const m of Object.keys(b)) assert.ok(['kcal', 'p', 'c', 'f'].every(k => b[m][k] >= 0), `${mode} : jamais négatif`);
    const most = Object.keys(b).reduce((a, m) => (b[m].c > b[a].c ? m : a));
    assert.strictEqual(most, mode === 'off' ? 'soir' : mode, `${mode} : glucides surtout ${mode === 'off' ? 'au dîner' : 'autour de la séance'}`);
  }
  for (const t of ['matin', 'soir']) assert.strictEqual(L.mealBudgets(day, null, { isTraining: true, trainTime: t }).collation.f, 7, `séance ${t} : collation à 10 % des lipides (67 g)`);
  assert.deepStrictEqual(L.mealBudgets(day, null, { isTraining: true, trainTime: 'matin' }).midi.c, 105, 'séance du matin : glucides lissés, 30 % au déjeuner');
  assert.deepStrictEqual(L.mealBudgets(day, own, { isTraining: true, trainTime: 'matin' }), L.mealBudgets(day, own), 'part réglée à la main : prioritaire');
  assert.deepStrictEqual(L.mealBudgets(day, null, null), L.mealBudgets(day), 'sans contexte : part par défaut');
  assert.deepStrictEqual(L.mealBudgets({ kcal: 2000 }, null, { isTraining: true, trainTime: 'soir' }).midi, { kcal: 700 }, 'sans les 3 macros : part par défaut');
  assert.deepStrictEqual(L.cleanMealSplit(own), own);
  assert.strictEqual(L.cleanMealSplit({ ...own, soir: 41 }), null, 'total différent de 100');
  assert.strictEqual(L.cleanMealSplit({ matin: 50, midi: 50 }), null);
  assert.strictEqual(L.cleanMealSplit({ ...own, midi: 25.5, soir: 39.5 }), null, 'entiers seulement');
  assert.deepStrictEqual(L.migrate({ v: 2, logs: {}, mealSplit: own }, DEF).mealSplit, own);
  assert.strictEqual(L.migrate({ v: 2, logs: {} }, DEF).mealSplit, null);
}

// Moteur de secours search.openfoodfacts.org : résultats dans hits, marques en liste avec préfixe de langue
{
  const n = { 'energy-kcal_100g': 142, proteins_100g: 9, carbohydrates_100g: 4, fat_100g: 10 };
  const res = L.parseOffSearch({ hits: [
    { code: '3000000000011', product_name: 'Yaourt fictif', brands: ['xx:marque-a', 'xx:b'], serving_quantity: 100, nutriments: n },
    { code: '3000000000012', product_name: 'Sans valeurs', brands: ['xx:c'], nutriments: { 'energy-kcal_100g': null } },
  ] });
  assert.deepStrictEqual(res, [{ id: '3000000000011', name: 'Yaourt fictif', brand: 'marque-a', kcal: 142, p: 9, c: 4, f: 10, serving: 100 }]);
  assert.strictEqual(L.parseOffProduct('3000000000013', { status: 1, product: { product_name: 'X', brands: 'Marque A, B', nutriments: n } }).brand, 'Marque A', 'format de l\'API inchangé');
  assert.deepStrictEqual(L.parseOffSearch({ hits: 'x' }), []);
}

// Modifier une entrée du journal : aliment connu, sinon valeurs pour 100 g déduites de l'entrée (aliment fictif)
{
  const food = { id: 'm1', name: 'Aliment test', kcal: 350, p: 12.5, c: 60, f: 5 };
  const e = { id: 'e1', foodId: 'm1', name: 'Aliment test', grams: 150, meal: 'midi', kcal: 525, p: 18.8, c: 90, f: 7.5 };
  assert.strictEqual(L.entryFood(e, { m1: food }), food);
  assert.deepStrictEqual(L.scaleMacros(L.entryFood(e, {}), 300), { kcal: 1050, p: 37.6, c: 180, f: 15 }, 'aliment inconnu : proportion de l\'entrée');
}

// Recettes et correction d'un aliment (aliments fictifs)
{
  const a = { id: 'ma', name: 'Riz fictif', kcal: 350, p: 7, c: 78, f: 1 }, b = { id: 'mb', name: 'Huile fictive', kcal: 900, p: 0, c: 0, f: 100 };
  const items = [{ foodId: 'ma', name: a.name, grams: 200, ...L.scaleMacros(a, 200) }, { foodId: 'mb', name: b.name, grams: 10, ...L.scaleMacros(b, 10) }];
  // Cru : 700 + 90 = 790 kcal pour 210 g ; cuit 500 g en 2 portions : 158 kcal / 100 g, portion 250 g
  assert.deepStrictEqual(L.recipeFood('r1', 'Riz à l\'huile', { items }), { id: 'r1', name: 'Riz à l\'huile', kcal: 376, p: 6.7, c: 74.3, f: 5.7, recipe: { items } });
  const cooked = L.recipeFood('r1', 'Riz à l\'huile', { items, weight: 500, portions: 2 });
  assert.deepStrictEqual([cooked.kcal, cooked.p, cooked.c, cooked.f, cooked.serving], [158, 2.8, 31.2, 2.4, 250], 'poids cuit et portions');
  assert.strictEqual(L.recipeFood('r1', ' ', { items }), null, 'nom obligatoire');
  assert.strictEqual(L.recipeFood('r1', 'Vide', { items: [] }), null, 'au moins un ingrédient');
  assert.strictEqual(L.recipeFood('r1', 'Trop concentré', { items, weight: 10 }), null, 'plus de 1000 kcal pour 100 g : refusé');
  assert.deepStrictEqual(L.cleanFood(cooked), cooked, 'recette gardée par cleanFood (et donc migrate)');
  assert.deepStrictEqual(L.cleanFoods({ r1: { ...cooked, recipe: { items: 'x' } } }).r1.recipe, undefined, 'recette illisible retirée, aliment gardé');

  // Correction : aliment, recette qui l'utilise, et entrées du journal des deux ; les autres entrées ne bougent pas
  const banane = { id: 'mc', name: 'Banane fausse', kcal: 361, p: 4, c: 88, f: 1 };
  const rec = L.recipeFood('r2', 'Porridge', { items: [{ foodId: 'mc', name: banane.name, grams: 100, ...L.scaleMacros(banane, 100) }, items[0]] });
  const logs = { '2026-11-29': [
    { id: 'e1', foodId: 'mc', name: 'Banane fausse', grams: 120, meal: 'matin', ...L.scaleMacros(banane, 120) },
    { id: 'e2', foodId: 'r2', name: 'Porridge', grams: 300, meal: 'matin', ...L.scaleMacros(rec, 300) },
    { id: 'e3', foodId: 'ma', name: 'Riz fictif', grams: 100, meal: 'midi', ...L.scaleMacros(a, 100) },
  ] };
  const fixed = { ...banane, name: 'Banane', kcal: 90, c: 20 };
  const res = L.correctFood({ ma: a, mc: banane, r2: rec }, logs, fixed);
  assert.strictEqual(res.count, 2, 'deux entrées recalculées');
  assert.deepStrictEqual(res.foods.mc, fixed);
  assert.strictEqual(res.foods.r2.recipe.items[0].kcal, 90, 'ingrédient corrigé dans la recette');
  assert.strictEqual(res.foods.r2.kcal, Math.round((90 + 700) * 100 / 300));
  const [e1, e2, e3] = res.foodLogs['2026-11-29'];
  assert.deepStrictEqual([e1.name, e1.grams, e1.kcal, e1.meal], ['Banane', 120, 108, 'matin']);
  assert.strictEqual(e2.kcal, Math.round(res.foods.r2.kcal * 3));
  assert.strictEqual(e3, logs['2026-11-29'][2], 'entrée sans lien inchangée');
  assert.strictEqual(logs['2026-11-29'][0].kcal, 433, 'journal d\'origine non modifié');
}

// Remplacer un exercice : remplaçants validés du catalogue, filtrés (matériel, refus, antécédents, morphologie, déjà en séance)
L.setProgram(DEF);
const ids = l => l.map(e => e.id);
assert.deepStrictEqual(ids(L.variantsFor('chestpress', [], {}, 1, LIB)), cat.chestpress.swapIds, 'sans profil : tous les remplaçants');
assert.ok(!ids(L.variantsFor('chestpress', [], { tags: ['ant_epaule'] }, 1, LIB)).includes('dcbarre'), 'antécédent épaule : développé barre retiré');
assert.ok(!ids(L.variantsFor('hack', [], { tags: ['femurs_longs'] }, 1, LIB)).includes('squat'), 'morphologie : squat retiré');
assert.deepStrictEqual(ids(L.variantsFor('chestpress', ['decline'], { equipment: ['machines'], refused: ['inclinemachine'] }, 1, LIB)), [], 'matériel, refus, déjà en séance : liste vide');
assert.strictEqual(L.variantsFor('inconnu', [], {}, 1, LIB), null, 'hors catalogue');
assert.ok(!ids(L.variantsFor('legcurlallonge', [], {}, 12, LIB)).includes('nordic') && ids(L.variantsFor('legcurlallonge', [], {}, 13, LIB)).includes('nordic'), 'fromWeek respecté');
// Variante : séries, fourchette, extra et bonus de l'origine ; fourchette fixe du catalogue gardée ; consignes de morphologie
const tir = ex('tirageneutre'), v1 = L.swapEx({ ...tir, extra: { s: 1, from: 19, to: 23 } }, cat.tractions, []);
assert.deepStrictEqual([v1.s, v1.r, v1.extra, v1.bonus], [tir.s, tir.r, { s: 1, from: 19, to: 23 }, tir.bonus]);
const v2 = L.swapEx(ex('latpoulie'), cat.lathalteres);
assert.deepStrictEqual(v2.r, [15, 20], 'fourchette fixe du catalogue');
assert.deepStrictEqual([v2.joints, v2.patterns], [cat.lathalteres.joints, cat.lathalteres.patterns], 'articulations gardées : le mode protection agit sur la variante');
assert.match(L.swapEx(ex('decline'), cat.chestpress, ['cage_plate']).note, /2-3 cm/, 'consigne de morphologie');
// log.swap à plat : A → B → C donne { A: C } ; retour à l'origine retire la clé, puis le champ
const lg = { ex: {} }, lundiS = L.getProgram().sessions[0];
L.setSwap(lg, 'chestpress', 'dchalteres');
L.setSwap(lg, 'chestpress', 'inclinemachine');
assert.deepStrictEqual(lg.swap, { chestpress: 'inclinemachine' }, 'A → B → C');
const se = L.sessionEx(lundiS, lg, LIB), got = se.find(e => e.orig === 'chestpress');
assert.deepStrictEqual([got.id, got.s, se.length, se.some(e => e.id === 'chestpress')], ['inclinemachine', ex('chestpress').s, lundiS.ex.length, false]);
L.setSwap(lg, 'chestpress', null);
assert.ok(!('swap' in lg), 'retour à l\'origine : champ retiré');
assert.strictEqual(L.sessionEx(lundiS, { ex: {}, swap: { chestpress: 'inconnu' } }, LIB)[3].id, 'chestpress', 'variante inconnue ignorée');
// migrate : swap gardé et nettoyé, séances sans swap inchangées
const swm = L.migrate({ v: 2, logs: { '2026-11-30|lundi': { ex: {}, swap: { chestpress: 'decline', a: 'a', b: 5, '<x>': 'y' } }, '2026-11-30|mardi': { ex: {} } }, program: DEF, profile: { prenom: 'Test' } }, DEF, '2026-12-01');
assert.deepStrictEqual(swm.logs['2026-11-30|lundi'].swap, { chestpress: 'decline' });
assert.ok(!('swap' in swm.logs['2026-11-30|mardi']));
// Mode protection : la variante du jour compte comme exercice lié (sortie de l'orange par la séance suivante)
L.setProgram({ ...clone(DEF), sessions: [{ id: 'a', name: 'A', ex: [{ id: 'x', n: 'X', s: 3, r: [8, 12], rest: 60, muscles: { dos: 1 }, joints: ['chevilles'] }] }] });
const swLogs = { [wkKey(0) + '|a']: { start: 1, done: true, ex: { x: R(60, 8, 8, 8) }, checkin: { zA: 1 } }, [wkKey(1) + '|a']: { start: 2, done: true, swap: { x: 'z' }, ex: { z: R(60, 8, 8, 8) } } };
const swOf = (ses, log) => ses.ex.map(e => ((log.swap || {})[e.id] ? { id: log.swap[e.id], joints: ['chevilles'] } : e));
assert.strictEqual(L.guard(swLogs, zones, eX, 'a', wkKey(2), 999, need).state, 'watch', 'sans les remplacements, la variante est invisible');
assert.strictEqual(L.guard(swLogs, zones, eX, 'a', wkKey(2), 999, need, swOf).state, 'ok', 'avec : séance liée faite');

// Exercices en durée (unit "s") : secondes dans reps, kg 0, règle des reps appliquée aux secondes
{
  const tp = clone(DEF), g = { id: 'gainage', n: 'Gainage', s: 3, r: [30, 45], rest: 60, iso: true, unit: 's', muscles: { abdos: 1 } };
  tp.sessions[0].ex.push(g);
  assert.deepStrictEqual(L.validateProgram(tp), [], 'unit "s" et fourchette en secondes acceptés');
  assert.ok(L.validateProgram({ ...tp, sessions: [{ ...tp.sessions[0], ex: [{ ...g, r: [30, 700] }] }] }).length, 'plus de 600 s refusé');
  assert.ok(L.validateProgram({ ...tp, sessions: [{ ...tp.sessions[0], ex: [{ ...g, unit: 'min' }] }] }).length, 'unité inconnue refusée');
  assert.ok(L.validateProgram({ ...tp, sessions: [{ ...tp.sessions[0], ex: [{ ...g, unit: undefined, r: [30, 300] }] }] }).length, 'reps au-delà de 100 toujours refusées');
  L.setProgram(tp);
  const S = (...r) => r.map(x => ({ kg: 0, reps: x, done: true })), opt = { range: [30, 45], need: 3, n: 3, unit: 's' };
  // pastTimes garde les séries à 0 kg
  const tl = { '2026-11-23|lundi': { ex: { gainage: S(30, 30, 31) } } };
  assert.deepStrictEqual(L.pastTimes(tl, g, 'lundi', '2026-11-30', 0).map(t => t.sets.map(x => x.reps)), [[30, 30, 31]]);
  assert.strictEqual(L.progressionHint(null, opt).text, 'Première fois : bas de fourchette (30 s), note ta durée.');
  const h1 = L.progressionHint(S(30, 30, 31), { ...opt, past: [S(30, 30, 31)] });
  assert.deepStrictEqual([h1.target, h1.text, h1.kg], [[30, 31, 31], 'Une seconde de plus : 30-31-31 s.', 0], 'total +1 s, sans charge');
  const top = L.progressionHint(S(45, 45, 45), { ...opt, past: [S(45, 45, 45)] });
  assert.deepStrictEqual([top.target, top.text], [[45, 45, 45], 'Palier tenu ! On confirme : 45-45-45 s.'], 'au haut : même haut, aucune hausse de charge');
  assert.ok(!/kg|charge|lest/.test(top.text));
  assert.strictEqual(L.progressionHint(S(40, 40, 40), { ...opt, past: [S(40, 40, 40)], light: true }).text, 'Semaine allégée : moins de séries, sans forcer.', 'allégée : ni RIR ni charge');
  const stop = L.progressionHint([...S(40, 40), { kg: 0, reps: 20, done: true, stop: true }], { ...opt, past: [S(40, 40, 20)] });
  assert.deepStrictEqual([stop.target, stop.text], [null, 'Mêmes durées que la dernière fois.'], '« Arrêt » : pas de +1 s');
  const prot = L.progressionHint(S(40, 40, 40), { ...opt, past: [S(40, 40, 40)], guard: { state: 'protect', cut: true } });
  assert.ok(!/kg|charge|-10/.test(prot.text) && prot.kg === 0, 'protection : pas de baisse de charge');
  assert.deepStrictEqual(L.warmupFor([g], 0), [], 'pas de série W');
  assert.deepStrictEqual(L.setStats(S(40, 40, 40), 's'), { volume: 0, best: 0 }, 'ni volume ni e1RM');
  assert.deepStrictEqual(L.variantsFor('crunch', [], {}, 1, LIB, 's'), [], 'jamais de variante d\'une autre unité');
  assert.ok(L.variantsFor('crunch', [], {}, 1, LIB).length > 0);
  L.setProgram(DEF);
}

// Supersets : pair = lié à l'exercice suivant
{
  const sp = clone(DEF), lun = sp.sessions[0].ex, iA = lun.findIndex(e => e.id === 'chestpress');
  lun[iA].pair = true;
  assert.deepStrictEqual(L.validateProgram(sp), [], 'superset valide');
  const bad = (f, msg) => { const b = clone(sp); f(b.sessions[0].ex); assert.ok(L.validateProgram(b).some(x => /"pair"/.test(x)), msg); };
  bad(ex => { ex[ex.length - 1].pair = true; }, 'jamais sur le dernier exercice');
  bad(ex => { ex[iA + 1].pair = true; }, 'jamais deux pair: true de suite');
  bad(ex => { ex[iA].pair = 'oui'; }, 'pair = true seulement');
  // Pages : A et B ensemble ; A ou B à 0 série : pages normales, jamais A collé à l'exercice d'après
  const A = { id: 'a', pair: true }, B = { id: 'b' }, C = { id: 'c' }, ids = pg => pg.map(p => p.map(e => e.id));
  assert.deepStrictEqual(ids(L.pagesOf([A, B, C], () => 3)), [['a', 'b'], ['c']]);
  assert.deepStrictEqual(ids(L.pagesOf([A, B, C], e => (e.id === 'a' ? 0 : 3))), [['b'], ['c']], 'A à 0 série');
  assert.deepStrictEqual(ids(L.pagesOf([A, B, C], e => (e.id === 'b' ? 0 : 3))), [['a'], ['c']], 'B à 0 série : A seul, pas avec C');
  // Ordre alterné, séries inégales
  assert.deepStrictEqual(L.ssOrder(3, 2), [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]]);
  assert.deepStrictEqual(L.ssOrder(1, 2), [[0, 0], [1, 0], [1, 1]]);
  // Repos : aucun après A si la même série de B reste à faire ; repos si B déjà validée (B puis A) ou si B n'a plus de série
  assert.strictEqual(L.ssNoRest(true, 0, 3, []), true);
  assert.strictEqual(L.ssNoRest(true, 0, 3, [{ done: true }]), false, 'validation hors ordre : B puis A, le repos part');
  assert.strictEqual(L.ssNoRest(true, 2, 2, [{ done: true }, { done: true }]), false, 'B sans 3e série');
  assert.strictEqual(L.ssNoRest(false, 0, 3, []), false, 'après B : repos');
  // Alerte des 10 s du repos
  assert.strictEqual(L.restWarn(10, 90, false), true);
  assert.strictEqual(L.restWarn(11, 90, false), false);
  assert.strictEqual(L.restWarn(8, 90, true), false, 'une seule fois');
  assert.strictEqual(L.restWarn(0, 90, false), false, 'pas en même temps que la fin');
  assert.strictEqual(L.restWarn(10, 10, false), false, "repos de 10 s : pas d'alerte");
  // Remplacement : la variante garde le superset (cette séance et toujours)
  L.setProgram(sp);
  const day = L.sessionEx(L.getProgram().sessions[0], { ex: {}, swap: { chestpress: 'dchalteres' } }, LIB);
  assert.strictEqual(day.find(e => e.orig === 'chestpress').pair, true, 'cette séance seulement : pair gardé');
  assert.strictEqual(L.swapEx(lun[iA], cat.dchalteres).pair, true, 'toujours : pair gardé');
  assert.ok(!('pair' in L.swapEx(lun[iA + 1], cat.dchalteres)), 'B ne devient pas A');
  L.setProgram(DEF);
  // Assemblage depuis l'appli : voisins libres seulement, jamais de triset ; repos après B dans pairRest, repos de B intact
  const X3 = [{ id: 'a' }, { id: 'b', pair: true }, { id: 'c' }, { id: 'd' }];
  assert.deepStrictEqual(L.pairInfo(X3, 0), { a: -1, cands: [] }, 'voisin déjà en superset : refusé');
  assert.deepStrictEqual(L.pairInfo(X3, 2), { a: 1, cands: [] }, 'B : superset existant');
  assert.deepStrictEqual(L.pairInfo(X3, 3), { a: -1, cands: [] });
  assert.deepStrictEqual(L.pairInfo([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 1).cands, [0, 2]);
  const sid = DEF.sessions[0].id, bRest = DEF.sessions[0].ex[iA + 1].rest;
  const on = L.setPair(DEF, sid, iA, 75), onEx = on.sessions[0].ex;
  assert.deepStrictEqual([onEx[iA].pair, onEx[iA].pairRest, onEx[iA + 1].rest], [true, 75, bRest]);
  assert.strictEqual(L.ssRest(onEx[iA], onEx[iA + 1]), 75);
  assert.ok(!('pairRest' in L.setPair(DEF, sid, iA, bRest).sessions[0].ex[iA]), 'repos égal à celui de B : pas de pairRest');
  const off = L.setPair(on, sid, iA, null).sessions[0].ex;
  assert.ok(!('pair' in off[iA]) && !('pairRest' in off[iA]) && off[iA + 1].rest === bRest, 'Séparer : repos de B revenu');
  assert.strictEqual(L.setPair(DEF, sid, DEF.sessions[0].ex.length - 1, 60), null, 'dernier exercice : refusé');
  assert.strictEqual(L.swapEx(onEx[iA], cat.dchalteres).pairRest, 75, 'remplacement : repos du superset gardé');
  assert.ok(L.validateProgram({ ...clone(DEF), sessions: [{ ...DEF.sessions[0], ex: [{ ...DEF.sessions[0].ex[0], pairRest: 60 }, ...DEF.sessions[0].ex.slice(1)] }, ...DEF.sessions.slice(1)] }).some(x => /pairRest/.test(x)), 'pairRest sans pair refusé');
}

// Progression commune : même exercice dans deux séances, objectif d'après la dernière fois, quelle que soit la séance
{
  assert.deepStrictEqual(L.linkTwins(DEF, 'latpoulie').map(s => s.id), ['lundi', 'vendredi']);
  assert.strictEqual(L.linkable(DEF, 'latpoulie'), true);
  assert.strictEqual(L.linkable(DEF, 'decline'), false, 'une seule séance');
  const lk = { ...clone(DEF), linked: ['latpoulie', 'pecfly'] };
  assert.deepStrictEqual(L.validateProgram(lk), []);
  const diff = clone(lk); diff.sessions.find(s => s.id === 'vendredi').ex.find(e => e.id === 'latpoulie').s = 4;
  assert.ok(L.validateProgram(diff).some(x => /"linked"/.test(x)), 'séries différentes : lien refusé');
  assert.ok(L.validateProgram({ ...clone(DEF), linked: ['latpoulie', 'latpoulie'] }).some(x => /"linked"/.test(x)), 'doublon refusé');
  assert.ok(L.validateProgram({ ...clone(DEF), linked: 'latpoulie' }).length, 'pas une liste : refusé');
  // Exemple de l'utilisateur : A 8-8-9, puis B vise 8-9-9 (même semaine), puis A vise 9-9-9 (semaine suivante)
  const S = (...r) => r.map(reps => ({ kg: 40, reps, done: true }));
  const e = { id: 'latpoulie' }, hint = (logs, sid, key, now) => {
    const past = L.pastTimes(logs, e, sid, key, now);
    return L.progressionHint(past[past.length - 1].sets, { range: [6, 12], need: 3, inc: 2.5, light: false, past: past.map(t => t.sets), n: 3 }).target;
  };
  const W1 = '2026-11-30', W2 = '2026-12-07';
  const logs = { [W1 + '|lundi']: { start: 10, ex: { latpoulie: S(8, 8, 9) } } };
  L.setProgram(lk);
  assert.deepStrictEqual(hint(logs, 'vendredi', W1, 20), [8, 9, 9], 'B suit A de la même semaine');
  logs[W1 + '|vendredi'] = { start: 20, ex: { latpoulie: S(8, 9, 9) } };
  assert.deepStrictEqual(hint(logs, 'lundi', W2, 30), [9, 9, 9], 'A suit B');
  // B en cours, déjà commencée : elle ne se lit pas elle-même, ordre réel des séances de la semaine
  assert.deepStrictEqual(L.pastTimes(logs, e, 'vendredi', W1, 25).map(t => t.k), [W1 + '|lundi'], 'séance en cours exclue');
  logs[W1 + '|mardi'] = { start: 15, ex: { latpoulie: S(9, 9, 9) } };
  assert.deepStrictEqual(L.pastTimes(logs, e, 'vendredi', W1, 25).map(t => t.k), [W1 + '|lundi', W1 + '|mardi'], 'ordre chronologique');
  assert.deepStrictEqual(L.pastTimes(logs, e, 'lundi', W2, 30).map(t => t.k), [W1 + '|lundi', W1 + '|mardi', W1 + '|vendredi']);
  // Sans lien : même séance seulement (règle d'origine)
  L.setProgram(DEF);
  assert.deepStrictEqual(L.pastTimes(logs, e, 'lundi', W2, 30).map(t => t.k), [W1 + '|lundi'], 'non lié : inchangé');
  // Remplacement « Toujours » dans une des séances : le lien est retiré, les autres restent
  const sw = clone(lk), ven = sw.sessions.find(s => s.id === 'vendredi').ex, k = ven.findIndex(x => x.id === 'latpoulie');
  ven[k] = L.swapEx(ven[k], cat.lathalteres);
  assert.deepStrictEqual(L.cleanLinked(sw).linked, ['pecfly']);
  assert.deepStrictEqual(L.validateProgram(sw), []);
  // Rechargement : migrate() garde linked et pairRest
  const kept = clone(lk), kEx = kept.sessions[0].ex, kI = kEx.findIndex(x => x.id === 'latpoulie');
  Object.assign(kEx[kI], { pair: true, pairRest: 75 });
  const mig = L.migrate({ v: 2, profile: { prenom: 'T', sexe: 'h', taille: 180 }, program: kept, logs: {} }, DEF).program;
  assert.deepStrictEqual([mig.linked, mig.sessions[0].ex[kI].pairRest], [['latpoulie', 'pecfly'], 75]);
  // Écran « Modifier le programme » : exercice lié, séries et reps dans toutes ses séances, repos dans celle-ci seulement
  const lIdx = sid => lk.sessions.find(s => s.id === sid).ex.findIndex(x => x.id === 'latpoulie');
  const ed = L.editEx(lk, 'lundi', lIdx('lundi'), { s: 4, r: [10, 15], rest: 45 });
  const lp = sid => ed.sessions.find(s => s.id === sid).ex[lIdx(sid)];
  assert.deepStrictEqual([lp('lundi').s, lp('vendredi').s, lp('vendredi').r, lp('lundi').rest, lp('vendredi').rest], [4, 4, [10, 15], 45, lk.sessions.find(s => s.id === 'vendredi').ex[lIdx('vendredi')].rest]);
  assert.strictEqual(L.linkable(ed, 'latpoulie'), true, 'lien gardé');
  assert.deepStrictEqual(L.validateProgram(ed), []);
  assert.strictEqual(lk.sessions[0].ex[lIdx('lundi')].s, 3, 'le programme de départ ne bouge pas (brouillon)');
  const solo = L.editEx(DEF, 'lundi', lIdx('lundi'), { s: 4 });
  assert.deepStrictEqual([solo.sessions[0].ex[lIdx('lundi')].s, solo.sessions.find(s => s.id === 'vendredi').ex[lIdx('vendredi')].s], [4, 3], 'non lié : cette séance seulement');
  const dI = DEF.sessions[0].ex.findIndex(x => x.id === 'decline'), fI = DEF.sessions[0].ex.findIndex(x => x.id === 'pecfly');
  assert.deepStrictEqual(L.editEx(DEF, 'lundi', dI, { r: [3, 5] }).sessions[0].ex[dI].r, DEF.sessions[0].ex[dI].r, 'exercice lourd : fourchette du mésocycle, non modifiable');
  assert.deepStrictEqual(L.editEx(DEF, 'lundi', fI, { r: [3, 5] }).sessions[0].ex[fI].r, DEF.sessions[0].ex[fI].r, 'fourchettes par semaine : non modifiables');
  const xt = { ...clone(DEF) }; xt.sessions[0].ex[lIdx('lundi')].extra = { from: 19, to: 23, s: 1 };
  assert.deepStrictEqual(L.editEx(xt, 'lundi', lIdx('lundi'), { s: 2 }).sessions[0].ex[lIdx('lundi')].extra, { from: 19, to: 23, s: 1 }, 'extra gardé');
  // Bornes de saisie de l'écran
  assert.strictEqual(L.editCheck('s', 10), null);
  assert.match(L.editCheck('s', 11), /1 à 10/);
  assert.match(L.editCheck('s', 2.5), /Séries/, 'entier seulement');
  assert.match(L.editCheck('rest', 5), /10 à 600/);
  assert.strictEqual(L.editCheck('r0', 4, false), null);
  assert.match(L.editCheck('r0', 4, true), /5 à 600/, 'durée : 5 s au moins');
  assert.match(L.editCheck('r', [12, 8], false), /minimum/);
  assert.strictEqual(L.editCheck('r', [8, 8], false), null);
  assert.strictEqual(L.editCheck('wt', 0), null, 'repos W de 0 s permis');
  assert.match(L.editCheck('wp', 96), /95 %/);
  assert.match(L.editCheck('wr', 31), /1 à 30/);
  // Échauffement perso : absent = calcul auto, [] = aucune série W, interdit en durée
  const wl = L.editEx(DEF, 'lundi', dI, { warm: [] }).sessions[0].ex;
  assert.deepStrictEqual(L.warmupFor(wl, dI), [], 'warm vide : 0 série W');
  assert.strictEqual(L.warmupFor(DEF.sessions[0].ex, dI).length, 3, 'sans warm : calcul auto (lourd)');
  const wc = L.editEx(DEF, 'lundi', dI, { warm: [{ reps: 8, pct: 0.5, rest: 0 }] }).sessions[0].ex;
  assert.deepStrictEqual(L.warmupFor(wc, dI), [{ reps: '8', pct: 0.5, rest: 0 }], 'liste perso, repos 0 s permis');
  assert.ok(!('warm' in L.editEx({ sessions: [{ id: 'z', ex: wc }] }, 'z', dI, { warm: null }).sessions[0].ex[dI]), 'retour au calcul auto');
  assert.deepStrictEqual(L.validateProgram({ ...clone(DEF), sessions: [{ ...DEF.sessions[0], ex: wc }, ...DEF.sessions.slice(1)] }), []);
  const badW = w => L.validateProgram({ ...clone(DEF), sessions: [{ ...DEF.sessions[0], ex: wc.map((x, k) => (k === dI ? { ...x, ...w } : x)) }, ...DEF.sessions.slice(1)] }).some(m => /"warm"/.test(m));
  assert.ok(badW({ warm: [{ reps: 31, pct: 0.5, rest: 60 }] }), 'reps W de 1 à 30');
  assert.ok(badW({ warm: [{ reps: 5, pct: 1, rest: 60 }] }), '% de 0,1 à 0,95');
  assert.ok(badW({ warm: Array(7).fill({ reps: 5, pct: 0.5, rest: 60 }) }), '6 séries W au plus');
  assert.ok(badW({ unit: 's', r: [20, 40], warm: [] }), 'jamais avec unit: "s"');
  assert.ok(!('warm' in L.swapEx(wc[dI], cat.chestpress)), 'Remplacer → Toujours : échauffement auto du nouvel exercice');
  // Ordre : un déplacement qui touche un superset le sépare (setPair), B retrouve son repos
  const cI = DEF.sessions[0].ex.findIndex(x => x.id === 'chestpress'), paired = L.setPair(DEF, 'lundi', cI, 30);
  const mv = L.moveEx(paired, 'lundi', cI + 1, 1);
  assert.deepStrictEqual(mv.split, [`${DEF.sessions[0].ex[cI].n} + ${DEF.sessions[0].ex[cI + 1].n}`]);
  assert.ok(!mv.p.sessions[0].ex.some(x => x.pair || x.pairRest), 'superset séparé');
  assert.deepStrictEqual(mv.p.sessions[0].ex.slice(cI, cI + 3).map(x => x.id), [DEF.sessions[0].ex[cI].id, DEF.sessions[0].ex[cI + 2].id, DEF.sessions[0].ex[cI + 1].id]);
  assert.strictEqual(mv.p.sessions[0].ex[cI + 2].rest, DEF.sessions[0].ex[cI + 1].rest, 'repos de B restauré');
  assert.deepStrictEqual(L.validateProgram(mv.p), []);
  assert.strictEqual(L.moveEx(paired, 'lundi', cI - 1, 1).split.length, 1, 'arriver entre A et B : séparé aussi');
  assert.deepStrictEqual(L.moveEx(DEF, 'lundi', 1, -1).split, [], 'sans superset : rien de séparé');
  assert.strictEqual(L.moveEx(DEF, 'lundi', 0, -1), null, 'hors limites');
  assert.strictEqual(DEF.sessions[0].ex[cI].pair, undefined, 'DEF intact');
  const sw2 = L.cleanLinked({ ...clone(sw), linked: ['latpoulie'] });
  assert.ok(!('linked' in sw2), 'liste vide retirée');
}

// Suivi des genoux (choix de l'utilisateur, 27/12/2026). Données fictives
const kneeRehab = o => ({ on: true, since: '2027-01-04', ref: 'Marche', max: 3, ids: ['presse', 'hack'], phase: 0, phaseAt: '2027-01-04', phases: [{ n: 'P1', adj: {} }, { n: 'P2', adj: {} }], ...o });
{
  // Notes de 0 à 10, entières ; une valeur refusée devient absente, jamais 0
  const pre = v => (L.cleanKnees({ adj: {}, pre: { ref: 'Marche', l: v, r: 1 } }).pre || {}).l;
  assert.deepStrictEqual([0, 3, 4, 10].map(pre), [0, 3, 4, 10]);
  assert.deepStrictEqual([-1, 11, 2.5, '3', null, NaN].map(pre), Array(6).fill(undefined));
  assert.strictEqual(L.cleanKnees({}), null);
  assert.strictEqual(L.cleanKnees('x'), null);
  assert.deepStrictEqual(L.cleanKnees({ pre: { ref: 'Marche' }, ex: { presse: {}, 'a b': { l: 1 } } }), null, 'relevés vides retirés');
  const knees = { phase: 1, adj: { presse: { s: 2, r: [12, 12], rir: 4 }, hack: { off: true }, legext: { hold: true, s: 3, r: [30, 30] } }, pre: { ref: 'Marche', l: 2, r: 1 },
    ex: { presse: { l: 3, amp: 'partial', note: 'Descente lente' } }, end: 5, post: { ref: 'Marche', l: 4, r: 1, at: 9 } };
  assert.deepStrictEqual(L.cleanKnees(clone(knees)), knees);
  assert.deepStrictEqual(L.cleanKnees({ ...knees, post: { at: 9 } }).post, { at: 9 }, 'geste non refait : réponse gardée, sans note');
  assert.strictEqual(L.cleanKnees({ ...knees, post: { l: 4 } }).post, undefined, 'relevé sans heure refusé');
  assert.deepStrictEqual(L.cleanKnees({ adj: { a: { s: 0, r: [12, 8], rir: 9 }, b: { hold: true }, c: 1 } }).adj, { a: {} }, 'réglages faux retirés');
  // Motif d'arrêt : seulement avec « Arrêt »
  const why = s => L.migrate({ v: 2, logs: { '2027-01-04|a': { ex: { x: [s] } } }, program: DEF }, DEF, '2027-01-05').logs['2027-01-04|a'].ex.x[0];
  assert.deepStrictEqual(why({ reps: 5, stop: true, why: 'pain' }), { reps: 5, stop: true, why: 'pain' });
  assert.deepStrictEqual(why({ reps: 5, stop: true, why: 'zz' }), { reps: 5, stop: true });
  assert.deepStrictEqual(why({ reps: 5, rir: 2, why: 'pain' }), { reps: 5, rir: 2 });

  // Réglages : contrôlés, sans valeur inventée
  assert.deepStrictEqual(L.cleanRehab(kneeRehab()), kneeRehab());
  for (const bad of [null, {}, kneeRehab({ ref: ' ' }), kneeRehab({ max: null }), kneeRehab({ max: 11 }), kneeRehab({ ids: [] }), kneeRehab({ phases: [] })]) assert.strictEqual(L.cleanRehab(bad), null);
  assert.strictEqual(L.cleanRehab(kneeRehab({ phase: 7 })).phase, 0);
  assert.deepStrictEqual(L.cleanRehab(kneeRehab({ phases: [{ n: 'P', adj: { 'a|presse': { off: true }, presse: { off: true }, 'a|b|c': { off: true } } }] })).phases[0].adj, { 'a|presse': { off: true } });

  // Sauvegarde : aller-retour sans perte, ancienne sauvegarde inchangée
  const old = { v: 2, logs: { '2027-01-04|mardi': { done: true, start: 5, ex: { presse: [{ kg: 80, reps: 12, rir: 2, done: true }] } } }, profile: { prenom: 'Test', sexe: 'h', taille: 175 }, program: DEF };
  const was = L.migrate(clone(old), DEF, '2027-01-10');
  assert.ok(!('rehab' in was) && !('knees' in was.logs['2027-01-04|mardi']));
  const full = clone(was); full.rehab = kneeRehab(); full.logs['2027-01-04|mardi'].knees = knees;
  assert.deepStrictEqual(L.migrate(clone(full), DEF, '2027-01-10'), full);

  // Réglages du jour : phase en cours avant la séance, figés ensuite
  const R1 = kneeRehab({ phases: [{ n: 'P1', adj: { 'a|presse': { s: 2 } } }, { n: 'P2', adj: { 'a|presse': { off: true } } }] });
  assert.deepStrictEqual(L.adjFor(R1, 'a', { ex: {} }), { presse: { s: 2 }, hack: {} });
  assert.deepStrictEqual(L.adjFor(R1, 'b', undefined), { presse: {}, hack: {} }, 'même exercice, autre séance : pas adapté');
  assert.deepStrictEqual(L.adjFor({ ...R1, on: false }, 'a', { ex: {} }), {});
  assert.deepStrictEqual(L.adjFor(undefined, 'a', { ex: {} }), {});
  assert.deepStrictEqual(L.adjFor(R1, 'a', { ex: {}, start: 5 }), {}, 'séance commencée avant l\'activation : non suivie');
  const log = { ex: {}, knees: { pre: { ref: 'Marche', l: 1 } } };
  L.kneeStart(log, R1, 'a', ['presse', 'mollets']); log.start = 10;
  assert.deepStrictEqual(log.knees, { pre: { ref: 'Marche', l: 1 }, phase: 0, adj: { presse: { s: 2 } } }, 'exercices de la séance seulement');
  for (const r of [{ ...R1, phase: 1 }, { ...R1, on: false }, undefined]) assert.deepStrictEqual(L.adjFor(r, 'a', log), { presse: { s: 2 } }, 'changement ou arrêt en cours de séance : rien ne bouge');
  const upper = { ex: {} }; L.kneeStart(upper, R1, 'a', ['mollets']); assert.ok(!upper.knees, 'aucun exercice suivi');

  // Relevé du lendemain : 20 h après la fin, dernière séance suivie seulement, sans limite de retard
  const h = 3600e3, done = (end, o) => ({ done: true, ex: {}, knees: { adj: { presse: {} }, end, ...o } });
  L.setSessionDone(log, true, '2027-01-05'); assert.ok(log.knees.end > 0, 'heure de fin notée');
  const end = log.knees.end; L.setSessionDone(log, false, '2027-01-05'); L.setSessionDone(log, true, '2027-01-05'); assert.strictEqual(log.knees.end, end, 'séance rouverte : heure gardée');
  const plain = {}; L.setSessionDone(plain, true, '2027-01-05'); assert.ok(!plain.knees);
  const one = { 'k|a': done(0 + 1) };
  assert.strictEqual(L.kneePending(one, 19 * h), null);
  assert.strictEqual(L.kneePending(one, 21 * h), 'k|a');
  assert.strictEqual(L.kneePending(one, 200 * h), 'k|a', 'réponse tardive : toujours la bonne séance');
  assert.strictEqual(L.kneePending({ 'k|a': done(1, { post: { at: 5 } }) }, 99 * h), null);
  const twoS = { 'k|a': done(1), 'k|b': done(18 * h) };
  assert.strictEqual(L.kneePending(twoS, 21 * h), null, 'séance plus récente pas encore à 20 h');
  assert.strictEqual(L.kneePending(twoS, 40 * h), 'k|b');
  assert.strictEqual(L.kneePending({ 'k|a': { done: true, ex: {} } }, 99 * h), null);
}
// Verdict : douleur au-dessus du seuil, arrêt pour douleur ou aggravation au même geste, puis donnée manquante, puis séance tolérée
{
  const e = { id: 'presse', rehab: {} }, good = { adj: { presse: {} }, pre: { ref: 'Marche', l: 2, r: 1 }, ex: { presse: { l: 3, r: 1 } }, end: 5, post: { ref: 'marche ', l: 2, r: 0, at: 9 } };
  const R3 = [100, 100, 100].map(kg => ({ kg, reps: 15, rir: 3, done: true })), day = i => L.addDays('2027-01-04', 7 * i);
  const ses = (i, knees, o = {}) => [day(i) + '|' + (o.sid || 'a'), { start: i * 100 + (o.t || 1), done: true, ex: { presse: o.sets || R3 }, knees }];
  const V = (list, o = {}) => L.kneeVerdict(Object.fromEntries(list), kneeRehab({ max: o.max ?? 3 }), o.e || e, 'a', day(9), 1e6);
  const st = (k, o) => V([ses(0, { ...good, ...k })], o).state;
  assert.strictEqual(st({}), 'ok', 'geste comparé sans tenir compte des majuscules ni des espaces');
  // Seuil 3 : 3 passe, 4 bloque ; 0 et 10
  assert.deepStrictEqual([0, 3, 4, 10].map(l => st({ ex: { presse: { l, r: 0 } } })), ['ok', 'ok', 'review', 'review']);
  assert.strictEqual(st({ ex: { presse: { l: 1, r: 0 } } }, { max: 0 }), 'review');
  // Aggravation d'un seul côté : le moins bon décide, chaque genou comparé à lui-même
  const left = V([ses(0, { ...good, post: { ref: 'Marche', l: 4, r: 1, at: 9 } })]);
  assert.strictEqual(left.state, 'review'); assert.match(left.text, /^Genou gauche de 2 à 4\/10/); assert.ok(!/droit/.test(left.text)); assert.match(left.text, /dans son ensemble/);
  assert.strictEqual(st({ pre: { ref: 'Marche', l: 5, r: 1 }, ex: { presse: { l: 3, r: 1 } }, post: { ref: 'Marche', l: 4, r: 1, at: 9 } }), 'ok', 'gauche en baisse, droit stable');
  // Donnée absente : jamais lue comme 0, et champ manquant nommé
  const miss = k => V([ses(0, { ...good, ...k })]);
  assert.match(miss({ ex: { presse: { l: 3 } } }).text, /pic du genou droit/);
  assert.match(miss({ ex: undefined }).text, /pic du genou gauche, pic du genou droit/);
  assert.match(miss({ post: { ref: 'Marche', l: 2, at: 9 } }).text, /genou droit le lendemain/);
  assert.match(miss({ post: undefined }).text, /genou gauche le lendemain, genou droit le lendemain/);
  assert.match(miss({ pre: undefined }).text, /genou gauche avant, genou droit avant/);
  assert.match(miss({ post: { at: 9 } }).text, /geste non refait/);
  assert.match(miss({ post: { ref: 'Escalier', l: 9, r: 9, at: 9 } }).text, /geste différent/);
  for (const k of [{ post: undefined }, { pre: undefined }, { post: { at: 9 } }, { post: { ref: 'Escalier', l: 9, r: 9, at: 9 } }, { ex: undefined }]) assert.strictEqual(miss(k).state, 'missing');
  assert.strictEqual(st({ ex: { presse: { l: 5 } } }), 'review', 'une douleur connue passe avant une note absente');
  // Arrêt : douleur bloque, crampe non, motif absent demandé
  const cut = why => [...R3.slice(0, 2), { kg: 100, reps: 4, done: true, stop: true, ...(why && { why }) }];
  assert.deepStrictEqual(['pain', 'cramp', 'other', null].map(w => V([ses(0, good, { sets: cut(w) })]).state), ['review', 'ok', 'ok', 'missing']);
  // Premier relevé, séance en cours exclue, exercice mis de côté, autre Lower, variante du jour, isométrie
  assert.strictEqual(V([]).state, 'missing'); assert.match(V([]).text, /Premier relevé/);
  assert.strictEqual(L.kneeVerdict(Object.fromEntries([ses(9, { ...good, ex: { presse: { l: 9, r: 9 } } })]), kneeRehab(), e, 'a', day(9), 1e6).text, V([]).text);
  assert.strictEqual(V([ses(0, { ...good, ex: { presse: { l: 9, r: 0 } } }), ses(1, good)]).state, 'ok', 'dernière séance seulement');
  assert.strictEqual(V([ses(0, { ...good, ex: { presse: { l: 9, r: 0 } } }), ses(1, { ...good, adj: { presse: { off: true } }, ex: {} }, { sets: [] })]).state, 'review', 'mis de côté : le dernier essai compte toujours');
  const other = ses(0, { ...good, adj: { split: {} }, ex: {}, post: { ref: 'Marche', l: 5, r: 1, at: 9 } }, { sid: 'b', t: 50 });
  assert.strictEqual(V([ses(0, good), other]).state, 'review', 'aggravation après l\'autre Lower : mêmes genoux');
  assert.strictEqual(V([other]).state, 'review');
  const sw = ses(0, good); sw[1].ex = { hack: cut('pain') }; sw[1].swap = { presse: 'hack' };
  assert.strictEqual(V([sw]).state, 'review', 'variante du jour');
  // Réglages perdus (retour d'une ancienne version) : seuil inconnu, donc jamais « tolérée »
  assert.match(L.kneeVerdict(Object.fromEntries([ses(0, good)]), undefined, e, 'a', day(9), 1e6).text, /seuil de douleur/);
  // Note corrigée : nouveau verdict
  const fix = Object.fromEntries([ses(0, { ...good, post: { ref: 'Marche', l: 4, r: 1, at: 9 } })]), k0 = Object.keys(fix)[0];
  assert.strictEqual(L.kneeVerdict(fix, kneeRehab(), e, 'a', day(9), 1e6).state, 'review');
  fix[k0].knees.post.l = 2; assert.strictEqual(L.kneeVerdict(fix, kneeRehab(), e, 'a', day(9), 1e6).state, 'ok');

  // Effet sur l'objectif : jamais plus que la dernière charge, hausse annoncée seulement si la séance est tolérée
  const up = { kg: 105, target: null, text: 'Haut de fourchette atteint : 105 kg' }, last = { sets: R3 };
  const ok = L.capHint(up, { state: 'ok' }, last, 3); assert.strictEqual(ok.rise, true, 'hausse possible : dite par un champ'); assert.ok(!('rise' in L.capHint(up, { state: 'review' }, last, 3)));
  assert.deepStrictEqual([ok.kg, ok.target], [100, null]); assert.match(ok.text, /Hausse possible : 105 kg/);
  const same = { kg: 100, target: [12, 12, 13], text: 'Objectif' }; assert.deepStrictEqual(L.capHint(same, { state: 'ok' }, last, 3), same, 'pas de hausse de charge : objectif habituel');
  for (const state of ['review', 'missing']) {
    assert.deepStrictEqual(L.capHint(up, { state }, last, 3), { kg: 100, target: [15, 15, 15], text: 'Même charge (100 kg), mêmes reps, sans hausse.' });
    assert.strictEqual(L.capHint(same, { state }, last, 3).target.join(), '15,15,15');
    assert.strictEqual(L.capHint(up, { state }, last, 2).target, null, 'nombre de séries changé : fourchette affichée');
    assert.strictEqual(L.capHint(up, { state }, { sets: R3, stopped: 90 }, 3).kg, 90);
    assert.strictEqual(L.capHint({ kg: null, target: null, text: 'Première fois' }, { state }, undefined, 3).text, 'Première fois');
    assert.strictEqual(L.capHint({ kg: 0, target: [31, 31], text: '' }, { state }, { sets: [{ kg: 0, reps: 30 }, { kg: 0, reps: 30 }] }, 2, 's').text, 'Mêmes durées que la dernière fois, sans hausse.');
  }
  // Check-in des genoux remplacé pour les exercices suivis seulement ; autres zones gardées
  const zs = [{ id: 'g', label: 'G', tags: ['joint:genoux', 'pattern:quads'] }, { id: 'h', label: 'H', tags: ['joint:hanches'] }];
  assert.deepStrictEqual(L.kneeZones(zs, e).map(z => z.id), ['h']);
  assert.deepStrictEqual(L.kneeZones(zs, { id: 'presse' }), zs);
}
// Réglages d'une phase : posés sur l'exercice, jamais sur le programme. Le plus prudent l'emporte entre le bloc, la fatigue et la phase
{
  L.setProgram(clone(DEF));
  const jA = L.getProgram().sessions.find(s => s.id === 'mardi'), base = id => jA.ex.find(e => e.id === id), as = (id, adj) => L.rehabEx(base(id), adj);
  const before = JSON.stringify(L.getProgram());
  assert.strictEqual(L.rehabEx(base('presse'), undefined), base('presse'), 'exercice non suivi : même objet');
  // Mis de côté : 0 série, y compris en semaine allégée (le minimum habituel est 1)
  assert.deepStrictEqual([[3, 0], [7, 0], [3, 3], [3, 2]].map(([w, f]) => L.setsFor(w, as('hack', { off: true }), f)), [0, 0, 0, 0]);
  // Séries : la plus petite valeur. presse = 3 séries, 2 en semaine allégée
  assert.deepStrictEqual([[3, 0], [7, 0]].map(([w, f]) => L.setsFor(w, base('presse'), f)), [3, 2]);
  assert.deepStrictEqual([1, 2, 3, 6].map(s => L.setsFor(3, as('presse', { s }))), [1, 2, 3, 3]);
  assert.strictEqual(L.setsFor(7, as('presse', { s: 3 })), 2, 'semaine allégée gardée');
  for (const w of [1, 3, 7, 20]) for (const f of [0, 2, 3]) for (const id of ['presse', 'hack', 'legext']) {
    assert.strictEqual(L.setsFor(w, as(id, {}), f), L.setsFor(w, base(id), f)); assert.strictEqual(L.rirFor(w, as(id, {}), f), L.rirFor(w, base(id), f)); assert.deepStrictEqual(L.rangeFor(w, as(id, {})), L.rangeFor(w, base(id)));
    assert.ok(parseFloat(L.rirFor(w, as(id, { rir: 4 }), f)) >= 4); assert.strictEqual(L.rirFor(w, as(id, { rir: 0 }), f), L.rirFor(w, base(id), f), 'un RIR plus bas que le bloc ne le baisse jamais');
  }
  assert.deepStrictEqual(L.rangeFor(3, as('hack', { r: [12, 12] })), [12, 12], 'exercice lourd compris');
  // Semaines « force » en 4-6 : jamais sur un exercice suivi
  const force = clone(DEF); force.mesos[0].adapt = { kind: 'force' }; L.setProgram(force);
  assert.deepStrictEqual([L.rangeFor(1, base('hack')), L.rangeFor(1, as('hack', {}))], [[4, 6], force.mesos[0].bigR]);
  L.setProgram(clone(DEF));
  // Isométrie : autre identifiant, en secondes, sans volume ni 1RM ni ligne dans l'historique des reps
  const iso = as('legext', { hold: true, s: 3, r: [30, 30] });
  assert.deepStrictEqual([iso.id, iso.orig, iso.unit, L.setsFor(3, iso), L.setsFor(7, iso), L.rangeFor(3, iso)], ['legext_hold', 'legext', 's', 3, 2, [30, 30]]);
  assert.ok(L.isHold('legext_hold') && !L.isHold('legext'));
  const held = { '2027-01-04|mardi': { done: true, start: 5, ex: { legext_hold: [{ kg: 40, reps: 30, done: true }] }, knees: { adj: { legext: iso.rehab } } } };
  assert.deepStrictEqual(L.performanceRows(held, 'legext_hold'), []);
  assert.strictEqual(L.sessionTonnage([iso], held['2027-01-04|mardi'], () => 3), 0);
  // Volume prévu de la semaine : suit les réglages
  const off = s => s.ex.map(e => (e.id === 'hack' ? L.rehabEx(e, { off: true }) : e));
  assert.strictEqual(L.plannedWeekly(3).quadriceps - L.plannedWeekly(3, 0, off).quadriceps, 3);
  assert.strictEqual(JSON.stringify(L.getProgram()), before, 'programme identique');

  // Séances de référence de la charge
  const S3 = kg => [1, 2].map(() => ({ kg, reps: 12, rir: 4, done: true })), m = i => L.addDays('2027-01-04', 7 * i);
  const log = (i, kg, adj, o = {}) => [m(i) + '|' + (o.sid || 'mardi'), { start: i * 10 + 1, done: true, ex: kg ? { presse: S3(kg) } : {}, ...(adj && { knees: { adj: { presse: adj } } }) }];
  const ref = (list, adj, i = 9) => { const logs = Object.fromEntries(list), e = as('presse', adj); return L.kneePast(L.pastTimes(logs, e, 'mardi', m(i), 1e6), logs, e, 'mardi').map(t => t.sets[0].kg); };
  const A2 = { s: 2, r: [12, 12], rir: 4 };
  assert.deepStrictEqual(ref([log(0, 100), log(1, 105)], undefined), [100, 105], 'sans suivi : inchangé');
  assert.deepStrictEqual(ref([log(0, 100)], {}), [100], 'suivi sans adaptation : inchangé');
  assert.deepStrictEqual(ref([log(0, 100)], A2), [], 'première séance adaptée : aucune charge préremplie');
  assert.deepStrictEqual(ref([log(0, 100), log(1, 40, A2)], A2), [40]);
  assert.deepStrictEqual(ref([log(0, 100), log(1, 40, A2)], { s: 3, r: [10, 10] }), [40], 'phase suivante : la charge tolérée reste la référence');
  assert.deepStrictEqual(ref([log(0, 100), log(1, 40, A2)], undefined).at(-1), 40, 'suivi désactivé : dernière charge faite');
  for (const adj of [undefined, {}]) assert.deepStrictEqual(ref([log(0, 100), log(1, 0, { off: true })], adj), [], 'resté de côté : pas de charge tolérée');
  assert.deepStrictEqual(ref([log(0, 100), log(1, 0, { off: true }), log(2, 50)], undefined), [50]);
  assert.deepStrictEqual(ref([log(0, 100), log(1, 0, { hold: true, s: 3, r: [30, 30] })], A2), [], 'isométrie puis mouvement : charge à trouver');
  assert.deepStrictEqual(ref([log(0, 100), log(1, 0, { off: true }, { sid: 'vendredi' })], undefined), [100], 'mis de côté dans l\'autre séance seulement');
  // Verdict : l'isométrie compte pour l'exercice suivi
  const kh = { '2027-01-04|mardi': { ...held['2027-01-04|mardi'], knees: { adj: { legext: iso.rehab }, pre: { l: 1, r: 1 }, ex: { legext: { l: 6, r: 0 } }, post: { l: 1, r: 1, at: 9 } } } };
  assert.strictEqual(L.kneeVerdict(kh, kneeRehab(), iso, 'mardi', m(9), 1e6).state, 'review');
  assert.strictEqual(L.kneeVerdict(kh, kneeRehab(), as('legext', A2), 'mardi', m(9), 1e6).state, 'review');

  // Saisie des réglages
  assert.deepStrictEqual([{ off: true }, A2, { rir: 3 }, { hold: true, s: 3, r: [30, 30] }].map(L.adjOk), [true, true, true, true]);
  assert.deepStrictEqual([{}, { s: 0 }, { s: '' }, { s: 2, r: [12, ''] }, { r: [12, 8] }, { hold: true, s: 3 }, { hold: true, s: 3, r: [700, 700] }, { rir: 6 }].map(L.adjOk), Array(8).fill(false));

  // « Remplacer → Toujours » : le suivi passe sur le nouvel exercice, réglages et séance en cours compris
  const R4 = kneeRehab({ phases: [{ n: 'P1', adj: { 'mardi|presse': A2, 'vendredi|presse': { s: 1 } } }] }), cur = { knees: { adj: { presse: A2 } } };
  const moved = clone(R4); L.kneeSwap(moved, cur, 'mardi', 'presse', 'squat', false);
  assert.deepStrictEqual([moved.ids, moved.phases[0].adj, cur.knees.adj], [['hack', 'squat'], { 'mardi|squat': A2, 'vendredi|presse': { s: 1 } }, { squat: A2 }]);
  const both = clone(R4); L.kneeSwap(both, { ex: {} }, 'mardi', 'presse', 'squat', true); assert.deepStrictEqual(both.ids, ['presse', 'hack', 'squat'], 'encore présent dans une autre séance');
  const none = clone(R4); L.kneeSwap(none, {}, 'mardi', 'mollets', 'molletsassis', false); assert.deepStrictEqual(none, R4);
  L.kneeSwap(undefined, {}, 'mardi', 'a', 'b', false);
}
// Lignes des courbes : une par séance suivie, dans l'ordre, une mesure absente reste absente
{
  const k = (pre, post, o = {}) => ({ done: true, start: 5, ex: {}, knees: { adj: { presse: {} }, ...(pre && { pre }), ...(post && { post }), end: 7 }, ...o });
  const rows = L.kneeRows({ '2027-01-11|b': k({ ref: 'Marche', l: 1 }, null, { date: '2027-01-15' }), '2027-01-11|a': k(null, { ref: 'Marche', l: 2, r: 0, at: 9 }, { date: '2027-01-12' }), '2027-01-04|a': { done: true, ex: {} }, '2027-01-18|a': k({ l: 1 }, null, { done: false }) });
  assert.deepStrictEqual(rows.map(r => [r.k, r.date, r.pre, r.post.r]), [['2027-01-11|a', '2027-01-12', {}, 0], ['2027-01-11|b', '2027-01-15', { ref: 'Marche', l: 1 }, undefined]]);
  // Écart par côté : seulement au même geste, avec les deux notes
  const gap = (pre, post) => ['l', 'r'].map(s => L.kneeGap({ pre, post }, s));
  assert.deepStrictEqual(gap({ ref: 'Marche', l: 2, r: 1 }, { ref: 'marche', l: 4, r: 1 }), [2, 0]);
  assert.deepStrictEqual(gap({ ref: 'Marche', l: 2, r: 0 }, { ref: 'Marche', l: 0 }), [-2, null]);
  assert.deepStrictEqual(gap({ ref: 'Marche', l: 2, r: 1 }, { ref: 'Escalier', l: 4, r: 1 }), [null, null]);
  // Historique : séance adaptée signalée, jamais comparée à une séance habituelle ; variante du jour comprise
  const set = [{ kg: 40, reps: 12, done: true }], h = { '2027-01-04|a': { done: true, ex: { presse: set } }, '2027-01-11|a': { done: true, ex: { presse: set }, knees: { adj: { presse: { s: 1 } } } }, '2027-01-18|a': { done: true, ex: { hack: set }, swap: { presse: 'hack' }, knees: { adj: { presse: { s: 1 } } } } };
  const pr = L.performanceRows(h, 'presse'); assert.deepStrictEqual(pr.map(r => r.adapted), [true, false]);
  assert.strictEqual(L.comparablePerformance(h, [], pr[0], pr[1]), false);
  assert.strictEqual(L.performanceRows(h, 'hack')[0].adapted, true);
}
// Du suivi à l'objectif affiché, par les fonctions de l'appli : activation, phase, retour au programme
{
  const vm = require('vm'), ctx = vm.createContext({ assert, structuredClone, CIQUAL: [], bodySvg: () => '', navigator: {}, localStorage: { getItem: () => null } });
  for (const name of ['logic', 'programme-defaut', 'catalogue', 'app']) {
    const src = require('fs').readFileSync(__dirname + '/' + name + '.js', 'utf8');
    vm.runInContext(name === 'app' ? src.slice(0, src.indexOf('document.addEventListener')) : src, ctx);
  }
  vm.runInContext(`
    const p0 = JSON.parse(JSON.stringify(DEFAULT_PROGRAM));
    db.profile = { start: addDays(wk(), -21), trackedZones: [{ id: 'g', label: 'Fictive', tags: ['joint:genoux'] }] }; db.program = p0; applyProgram();
    const sid = 'mardi', ses = P.sessions.find(s => s.id === sid), get = id => exsOf(ses, db.logs[wk() + '|' + sid]).find(e => (e.orig || e.id) === id), H = id => hintFor(get(id), sid);
    const past = (weeks, o) => { const key = addDays(wk(), -7 * weeks); db.logs[key + '|' + sid] = { start: Date.parse(key) + 1e8, done: true, light: false, ex: Object.fromEntries(ses.ex.map(e => [e.id, Array.from({ length: 3 }, () => ({ kg: 100, reps: rangeFor(progWeek(key), e)[1], rir: 5, done: true }))])), ...o }; return db.logs[key + '|' + sid]; };
    past(2, { date: addDays(today(), -8) }); // moins de 14 jours : sinon, reprise sans hausse
    const plain = JSON.stringify(ses.ex.map(e => hintFor(e, sid))), planned = JSON.stringify(db.program);
    assert.strictEqual(H('presse').kg, 105); assert.strictEqual(H('presse').knee, undefined);
    // Activé sans adaptation : hausse différée au premier relevé, exercices non suivis inchangés
    db.rehab = { on: true, ref: 'Marche', max: 3, ids: ['presse', 'legext', 'hack'], phase: 0, phases: [{ n: 'A', adj: {} }, { n: 'B', adj: { 'mardi|presse': { s: 2, r: [12, 12], rir: 4 }, 'mardi|hack': { off: true }, 'mardi|legext': { hold: true, s: 3, r: [30, 30] } } }] };
    assert.deepEqual([H('presse').kg, H('presse').knee.state, H('presse').blockAdvice], [100, 'missing', true]);
    assert.strictEqual(JSON.stringify(H('mollets')), JSON.stringify(hintFor(ses.ex.find(e => e.id === 'mollets'), sid)));
    // Phase avec adaptations : charge vide, séries, fourchette et RIR de la phase, exercice mis de côté absent des pages
    db.rehab.phase = 1;
    const e = get('presse');
    assert.deepEqual([H('presse').kg, plannedSets(wk(), e), rangeFor(week(), e), rirFor(week(), e)], [null, 2, [12, 12], '4']);
    assert.match(H('presse').text, /Charge à trouver, légère et contrôlée. Avant l'adaptation : 100 kg/);
    ui.sid = sid; delete db.logs[wk() + '|' + sid];
    assert.deepEqual(sessionState().exs.map(x => x.id).filter(x => /hack|legext/.test(x)), ['legext_hold']);
    assert.match(viewWork(), /Leg extension \\(activation\\) · isométrie/);
    ui.open = 'legext_hold'; assert.match(viewFocus(), /Charge en kg, facultatif/); assert.doesNotMatch(viewFocus(), /Remplacer l'exercice/);
    // Séance commencée sans réglages (retour d'une ancienne version) : les écrans s'ouvrent, la séance garde ses adaptations
    { const keep = db.rehab, l = logFor(wk(), sid); kneeStart(l, keep, sid, ['presse', 'hack', 'legext']); l.start = 5; delete db.rehab;
      assert.doesNotMatch(viewWork(), /Hack squat/); assert.match(viewFocus(), /isométrie/); db.rehab = keep; delete db.logs[wk() + '|' + sid]; }
    // Séance adaptée tolérée : hausse annoncée, jamais préremplie ; douleur au-dessus du seuil : même charge
    const done = past(1, { ex: { presse: [1, 2].map(() => ({ kg: 40, reps: 12, rir: 4, done: true })) }, trendMeta: { presse: { n: 2, range: '12-12', target: '4' } },
      knees: { phase: 1, adj: { presse: { s: 2, r: [12, 12], rir: 4 }, hack: { off: true } }, pre: { ref: 'Marche', l: 1, r: 1 }, ex: { presse: { l: 2, r: 1 } }, end: 5, post: { ref: 'Marche', l: 1, r: 1, at: 9 } } });
    assert.deepEqual([H('presse').knee.state, H('presse').kg], ['ok', 40]); assert.match(H('presse').text, /Hausse possible : 45 kg/);
    done.knees.ex.presse.l = 4; assert.deepEqual([H('presse').knee.state, H('presse').kg, H('presse').target.join()], ['review', 40, '12,12']);
    done.knees.ex.presse.l = 2; done.checkin = { g: 2 };
    assert.strictEqual(guardOf(get('presse'), sid).state, 'ok', 'check-in genoux remplacé'); assert.strictEqual(guardOf(ses.ex.find(x => x.id === 'legcurlallonge'), sid).state, 'protect', 'et gardé pour les autres');
    delete done.checkin;
    // Semaine allégée : séries réduites et texte gardés
    db.fatigue[addDays(wk(), -7)] = { count: 3 }; assert.match(H('presse').text, /^Semaine allégée/); assert.strictEqual(plannedSets(wk(), get('presse')), 2); delete db.fatigue[addDays(wk(), -7)];
    // Désactivé : programme identique, dernière charge faite, exercice resté de côté sans charge
    db.rehab.on = false;
    assert.strictEqual(JSON.stringify(db.program), planned);
    assert.deepEqual([H('presse').kg, H('presse').knee, plannedSets(wk(), get('presse'))], [40, undefined, 3]);
    assert.strictEqual(H('hack').kg, null); assert.match(kneeAfter(), /Hack squat \\(Mardi — Jambes A\\) : 3 × 8-12, RIR .*Charge à trouver/);
    // Relevés effacés avec leur séance : retour exact au calcul d'origine
    delete db.logs[addDays(wk(), -7) + '|' + sid]; assert.strictEqual(JSON.stringify(ses.ex.map(x => hintFor(x, sid))), plain);
  `, ctx);

  // Programme guidé : mêmes écrans, niveau posé puis figé, première séance d'une étape, sauts, arrêt sans trace dans le programme
  vm.runInContext(`{
    localStorage.setItem = () => {}; globalThis.document = { querySelectorAll: () => [], querySelector: () => null };
    render = () => {}; startRest = () => {};
    db.logs = {}; db.oldEx = {}; db.fatigue = {}; ui.open = ui.swap = null; ui.sid = sid;
    const before = JSON.stringify(db.program), plain = JSON.stringify(ses.ex.map(e => hintFor(e, sid)));
    const plan = db.rehab.plan = { on: true, level: 1, step: 0, at: addDays(today(), -60), stepAt: addDays(today(), -60), sides: 'b', slots: 2, jumps: 1, delay: 2, dose: { 1: [{ id: 'gobletsquat', s: 2 }, { id: 'legext', s: 2 }] }, force: { step: 0, dose: [{ id: 'squat', s: 3 }] } };
    db.rehab.on = true; db.rehab.ids = ['presse', 'legext', 'hack', 'split']; // split : séance de vendredi
    const k0 = wk() + '|' + sid, on = () => exsOf(ses, logFor(wk(), sid)), good = { pre: { ref: 'Marche', l: 1, r: 1 }, end: 5, post: { ref: 'Marche', l: 1, r: 1, at: 9 } };
    const sets = (kg, reps) => [1, 2].map(() => ({ kg, reps, rir: 5, done: true }));
    // deepEqual laisse passer n'importe quel nombre ou texte face à null
    const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
    // Séance du plan terminée il y a n semaines
    // Séance du jour déjà commencée. Jamais avant minuit : elle passerait à la veille
    const justNow = () => Math.max(Date.now() - 1e6, new Date().setHours(0, 0, 0, 0));
    const level = (n, id, kg, reps, p, o) => { const k = addDays(wk(), -7 * n) + '|' + (o?.sid || sid);
      db.logs[k] = { start: n ? Date.parse(k.slice(0, 10)) + 1e8 : justNow(), done: true, light: false, ex: { [id]: sets(kg, reps) }, knees: { ...good, ex: { [id]: { l: 1, r: 1 } }, adj: { hack: { off: true }, [id]: { s: 2, r: [reps, reps] } }, plan: { role: 'level', ids: [id], ...p } }, ...o?.log }; return db.logs[k]; };

    // Exercice ajouté : aucun écran ne le cherche dans le programme
    assert.deepEqual(sessionState().exs.map(e => e.id).filter(id => /goblet|legext|hack|presse/.test(id)), ['gobletsquat', 'legext']);
    assert.match(H('gobletsquat').text, /Première fois/);
    for (const id of ['gobletsquat', 'legext']) {
      ui.open = id; const html = viewFocus(), e = get(id);
      assert.doesNotMatch(html, /Remplacer l'exercice|undefined/); assert.strictEqual(viewSwap(e, ses, logFor(wk(), sid), week()), '');
      same([volumeFor(e, ses, { ex: {} }), cutFor(e, ses, { ex: {} }), volumeActions(e, ses, { ex: {} }), plateauActions(e, ses, { ex: {} }, week(), trendFor(e, sid)), trendFor(e, sid).state], [null, null, '', '', 'pause']);
    }
    assert.match(viewWork(), /Goblet squat/); assert.match(viewNextWeek(), /Hack squat<\\/span><span class="mut">Mis de côté/); trendSummary();
    assert.strictEqual(plannedWeekly(week(), 0, s => exsOf(s, {})).quadriceps, 2 * 4, 'volume prévu : exercices du niveau, dans les deux séances');
    // Échauffement du niveau : jamais écrit dans le programme
    logFor(wk(), sid).warmPlan = { legext: [{ reps: '10', pct: 0.5, rest: 60 }] }; ui.open = 'legext';
    assert.doesNotMatch(viewFocus(), /Enregistrer dans mon programme|Remplacement temporaire/); assert.match(viewFocus(), /Exercice du programme guidé · échauffement limité à cette séance\\./); saveWarmProgram('legext'); delete db.logs[k0];

    // Première séance d'une étape : charge gardée, même si l'ancien haut de fourchette est atteint et la séance tolérée
    level(1, 'gobletsquat', 20, 15, { level: 1, step: 0 });
    assert.match(H('gobletsquat').text, /Hausse possible/, 'même étape : règle habituelle');
    plan.step = 1; const hintAfterStep = H('gobletsquat');
    assert.match(hintAfterStep.text, /même charge \\(20 kg\\), 10-12 reps/); assert.strictEqual(hintAfterStep.kg, 20);
    same([hintAfterStep.target, hintAfterStep.blockAdvice, hintAfterStep.knee.state], [null, true, 'missing']);
    // Séance suivante commencée, arrêtée pour douleur, jamais terminée : aucune hausse
    plan.step = 0; const halted = level(1, 'gobletsquat', 18, 5, { level: 1, step: 0 }, { sid: 'vendredi', log: { done: false } }); halted.start++; assert.match(H('gobletsquat').text, /sans hausse/, 'séance à terminer');
    halted.ex.gobletsquat[1] = { kg: 18, reps: 5, done: true, stop: true, why: 'pain' }; same([H('gobletsquat').knee.state, H('gobletsquat').kg], ['review', 18]); assert.match(H('gobletsquat').text, /sans hausse/); delete db.logs[addDays(wk(), -7) + '|vendredi']; plan.step = 1;
    // Règle plus prudente : son texte passe devant
    db.fatigue[addDays(wk(), -7)] = { count: 3 }; assert.match(H('gobletsquat').text, /^Semaine allégée/); db.fatigue = {};
    const l1 = db.logs[addDays(wk(), -7) + '|' + sid]; l1.knees.ex.gobletsquat.l = 9; assert.match(H('gobletsquat').text, /mêmes reps, sans hausse/); l1.knees.ex.gobletsquat.l = 1;
    db.profile.trackedZones.push({ id: 'h', label: 'Hanche', tags: ['joint:hanches'] }); l1.checkin = { h: 2 };
    assert.deepEqual([H('gobletsquat').kg, /Nouvelle étape/.test(H('gobletsquat').text)], [18, false], 'zone en protection'); delete l1.checkin; db.profile.trackedZones.pop();
    // Deuxième séance de l'étape : objectif calculé sur cette étape seulement
    level(2, 'gobletsquat', 20, 15, { level: 1, step: 0 }); level(1, 'gobletsquat', 20, 10, { level: 1, step: 1 });
    assert.deepEqual([H('gobletsquat').target.join(), /Nouvelle étape/.test(H('gobletsquat').text)], ['10,11', false]);
    // Même exercice fait la même semaine dans l'autre séance du plan : l'étape est déjà commencée
    db.logs = {}; level(1, 'gobletsquat', 20, 15, { level: 1, step: 0 }); level(0, 'gobletsquat', 22, 10, { level: 1, step: 1 }, { sid: 'vendredi' });
    assert.deepEqual([H('gobletsquat').kg, /Nouvelle étape/.test(H('gobletsquat').text)], [22, false]);
    // Charge du programme : donnée pour information à la première séance du plan, puis jamais mélangée à la sienne
    for (const step of [0, 1]) { db.logs = {}; plan.step = step; past(1); const first = H('legext'); same([first.kg, first.target], [null, null]); assert.match(first.text, /^Charge à trouver, légère et contrôlée.*100 kg/); }
    ui.open = 'legext'; assert.match(viewFocus(), /value="" data-in="kg"/, 'champ de charge vide');
    past(1, { knees: { ...good, ex: {}, adj: { legext: { s: 2 } } } }); assert.strictEqual(H('legext').kg, null, 'séance du suivi libre : hors du plan aussi');
    db.logs = {}; past(2);
    level(1, 'legext', 40, 12, { level: 1, step: 1 }); past(0, { start: justNow() }); db.logs[wk() + '|vendredi'] = db.logs[k0]; delete db.logs[k0];
    assert.strictEqual(H('legext').kg, 40, 'séance hors plan plus récente et plus lourde : ignorée');
    db.logs[wk() + '|vendredi'].ex.legext[0].stop = true; assert.strictEqual(H('legext').kg, 40, 'même si elle a été arrêtée');
    plan.step = 2; assert.strictEqual(H('legext').text, 'Nouvelle étape : même charge (40 kg), 8-10 reps.'); plan.step = 1;
    // Mis de côté depuis : l'ancienne charge n'est plus une référence, sauf si c'était pour une séance de sauts
    plan.dose[1] = [{ id: 'hack', s: 2 }]; db.logs = {}; past(2); level(1, 'legext', 40, 12, { level: 1, step: 1 }); assert.match(H('hack').text, /^Charge à trouver.*100 kg/);
    level(2, 'hack', 60, 12, { level: 1, step: 0 }); assert.strictEqual(H('hack').kg, null); assert.match(H('hack').text, /^Charge à trouver.*60 kg/);
    db.logs = {}; level(2, 'hack', 60, 12, { level: 1, step: 0 }); level(1, 'snapdown', 0, 8, { level: 3, step: 0, role: 'jump' }); assert.strictEqual(H('hack').kg, 60);
    level(1, 'squat', 80, 5, { level: 2, step: 0, role: 'force' }); assert.strictEqual(H('hack').kg, 60, 'séance de force : non plus');
    // Exercice du niveau absent du programme : une séance suivie où rien n'est posé (niveau 0, pause) l'a mis de côté aussi
    // Autre séance du programme il y a n semaines. active : une par semaine, donc aucune interruption
    const other = n => level(n, 'snapdown', 0, 8, { level: 3, step: 0, role: 'jump' }, { sid: 'vendredi' }), active = () => [4, 3, 2, 1].forEach(other);
    const rest = n => { const l = level(n, 'mollets', 50, 12, {}); delete l.knees.plan; l.knees.adj = { hack: { off: true } }; };
    plan.dose[1] = [{ id: 'gobletsquat', s: 2 }]; db.logs = {}; level(2, 'gobletsquat', 20, 15, { level: 1, step: 0 }); active(); assert.strictEqual(H('gobletsquat').kg, 20);
    rest(1); assert.strictEqual(H('gobletsquat').kg, null); assert.match(H('gobletsquat').text, /^Charge à trouver.*20 kg/);

    // Retour en arrière : charge de la dernière séance faite à cette étape, jamais celle de l'étape plus lourde
    plan.dose[1] = [{ id: 'hack', s: 2 }]; plan.step = 0; ui.open = 'hack';
    const back = (kg, ...list) => { db.logs = {}; active(); list.forEach(f => f()); plan.stepAt = today(); const x = H('hack'); plan.stepAt = plan.at; same([x.kg, x.target, x.blockAdvice], [kg, null, true]); return x.text; }; // étape changée aujourd'hui
    const one = (n, kg, l, step, why) => () => { const x = level(n, 'hack', kg, l === 1 ? 15 : 5, { level: l, step }); if (why) Object.assign(x.ex.hack[1], { stop: true, why }); };
    assert.strictEqual(back(40, one(3, 40, 1, 0), one(1, 100, 2, 1)), 'Retour à cette étape : 40 kg, 12-15 reps, comme la dernière fois.');
    assert.match(viewFocus(), /value="40" data-in="kg"/);
    assert.match(back(40, one(3, 40, 1, 0), one(1, 60, 1, 2)), /^Retour à cette étape : 40 kg/, '1c vers 1a');
    assert.match(back(null, one(1, 100, 2, 1)), /^Charge à trouver, légère et contrôlée.*100 kg/, 'étape jamais faite');
    for (const gone of [() => rest(2), () => level(2, 'legext', 30, 12, { level: 1, step: 0 })]) assert.match(back(null, one(3, 40, 1, 0), gone, one(1, 100, 2, 1)), /^Charge à trouver/, 'absent depuis la charge connue : la règle la plus prudente');
    assert.match(back(45, one(4, 50, 1, 0), one(3, 45, 1, 0, 'pain'), one(1, 100, 2, 1)), /^Retour à cette étape : 45 kg/, 'série arrêtée à cette étape : pas plus que sa charge');
    assert.match(back(45, one(3, 45, 1, 0, 'pain'), one(1, 100, 2, 1)), /^Retour à cette étape : 45 kg/);
    assert.match(back(40, one(3, 40, 1, 0), one(1, 100, 2, 1, 'cramp')), /^Retour à cette étape : 40 kg/, 'arrêt à une étape plus lourde : charge non reprise');
    db.logs = {}; active(); one(3, 40, 1, 0)(); one(1, 100, 2, 1, 'pain')(); same([H('hack').kg, H('hack').knee.state], [40, 'review']); assert.match(H('hack').text, /^Même charge \\(40 kg\\)/);
    db.logs = {}; one(3, 40, 1, 0)(); one(2, 100, 2, 1)(); one(1, 42.5, 1, 0)(); assert.deepEqual([H('hack').kg, /Retour/.test(H('hack').text)], [42.5, false], 'étape reprise : règle habituelle');
    // Exercice douloureux depuis la référence : jamais une charge plus lourde que celle de cette séance, terminée ou non
    db.logs = {}; active(); one(2, 22, 1, 0)(); assert.strictEqual(H('hack').kg, 22);
    const sore = (n, kg, o = {}, l = 1, step = 0) => { const x = level(n, 'hack', kg, 5, { level: l, step }, { sid: 'jeudi', log: { done: false, ...o.log } }); x.start++; if (o.why) Object.assign(x.ex.hack[1], { stop: true, why: o.why }); Object.assign(x.knees.ex.hack, o.peak); if (o.max) x.knees.plan.max = o.max; return x; };
    sore(1, 18, { why: 'pain' }); same([H('hack').kg, H('hack').target, H('hack').text], [18, null, 'Même charge (18 kg), mêmes reps, sans hausse.']); assert.match(viewFocus(), /value="18" data-in="kg"/, 'séance jamais terminée');
    sore(1, 18, { peak: { l: 9 } }); assert.strictEqual(H('hack').kg, 18, 'pic seul');
    for (const [o, sides] of [[{ why: 'cramp' }, 'b'], [{ peak: { l: 4 }, max: 5 }, 'b'], [{ peak: { r: 9 } }, 'l']]) { plan.sides = sides; sore(1, 18, o); assert.strictEqual(H('hack').kg, 22, 'crampe, sous le seuil figé, genou non suivi'); } plan.sides = 'b';
    // Séries inégales : la charge de la série qui a fait mal
    Object.assign(sore(1, 22, { why: 'pain' }).ex.hack[1], { kg: 16 }); assert.strictEqual(H('hack').kg, 16);
    Object.assign(sore(1, 18, { why: 'cramp', peak: { l: 9 } }).ex.hack[1], { kg: 16 }); assert.strictEqual(H('hack').kg, 18, 'crampe sur une série plus légère, pic trop haut : charge de la séance');
    // Plusieurs séances : la plus basse. Séance plus lourde : ne relève rien. Séance en cours ou exercice non fait : sans effet
    sore(2, 16, { why: 'pain' }); sore(1, 18, { why: 'pain' }); assert.strictEqual(H('hack').kg, 16, 'la plus basse'); delete db.logs[addDays(wk(), -14) + '|jeudi'];
    sore(1, 100, { why: 'pain' }, 2, 1); assert.strictEqual(H('hack').kg, 22, 'plus lourde : ne relève rien');
    delete db.logs[addDays(wk(), -7) + '|jeudi']; db.logs[k0] = sore(0, 10, { why: 'pain' }); delete db.logs[wk() + '|jeudi']; assert.strictEqual(H('hack').kg, 22, 'séance en cours'); delete db.logs[k0];
    sore(1, 18, { peak: { l: 9 } }).ex.hack = []; assert.strictEqual(H('hack').kg, 22, 'pic noté sans série : aucune charge connue');
    // Autre étape, ou semaine allégée, terminées
    assert.match(back(18, one(2, 22, 1, 0), one(1, 18, 1, 1, 'pain')), /^Même charge \\(18 kg\\)/, 'autre étape');
    assert.match(back(18, one(2, 22, 1, 0), () => sore(1, 18, { why: 'pain', log: { done: true, light: true } })), /^Même charge \\(18 kg\\)/, 'semaine allégée');
    // Tolérée depuis, mais pas à cette étape : plafond gardé, dans les deux phrases
    assert.strictEqual(back(18, one(3, 22, 1, 0), one(2, 18, 1, 1, 'pain'), one(1, 18, 1, 1)), 'Retour à cette étape : 18 kg, 12-15 reps.');
    plan.step = 1; assert.strictEqual(back(18, one(3, 22, 1, 0), () => sore(2, 18, { why: 'pain', log: { done: true, light: true } }), () => sore(1, 18, { log: { done: true, light: true } })), 'Nouvelle étape : même charge (18 kg), 10-12 reps.'); plan.step = 0;
    // Tolérée à cette étape : fin du plafond. Terminée plus lourd mais douloureuse aussi : il reste
    db.logs = {}; active(); one(3, 22, 1, 0)(); sore(2, 18, { why: 'pain' }); one(1, 18, 1, 0)(); same([H('hack').kg, H('hack').knee.state], [18, 'ok']); assert.match(H('hack').text, /^Hausse possible : 23 kg.*même charge \\(18 kg\\)/);
    one(1, 20, 1, 0)(); assert.strictEqual(H('hack').kg, 20, 'plafond levé'); db.logs[addDays(wk(), -7) + '|' + sid].knees.ex.hack.l = 9; assert.strictEqual(H('hack').kg, 18, 'pas encore tolérée');
    // Terminée sans noter chaque genou suivi : note vide = inconnue, le plafond reste. Séance notée et tolérée ensuite : il tombe
    db.logs = {}; active(); one(4, 22, 1, 0)(); sore(3, 18, { why: 'pain' }); one(2, 22, 1, 0)(); const mute = db.logs[addDays(wk(), -14) + '|' + sid].knees;
    for (const [ex, kg] of [[{}, 18], [{ hack: { l: 1 } }, 18], [{ hack: { l: 1, r: 1 } }, 22]]) { mute.ex = ex; assert.strictEqual(H('hack').kg, kg, JSON.stringify(ex)); }
    mute.ex = { hack: { l: 1 } }; plan.sides = 'l'; assert.strictEqual(H('hack').kg, 22, 'genou non suivi'); plan.sides = 'b';
    mute.ex = {}; one(1, 22, 1, 0)(); assert.strictEqual(H('hack').kg, 22, 'séance suivante notée');
    // Même sans aucune séance notée à cette étape : douleur d'une autre étape comprise
    db.logs = {}; active(); one(3, 18, 1, 1, 'pain')(); one(2, 22, 1, 0)(); assert.strictEqual(H('hack').kg, 22); db.logs[addDays(wk(), -14) + '|' + sid].knees.ex = {}; assert.strictEqual(H('hack').kg, 18);
    db.logs = {}; sore(6, 18, { why: 'pain', log: { done: true } }); one(1, 22, 1, 0)(); db.logs[addDays(wk(), -7) + '|' + sid].knees.ex = {}; assert.strictEqual(H('hack').kg, 18, 'séance sans note : le plafond reste, même après une interruption');
    // Semaine allégée en cours, reprise progressive, zone en protection : même plafond
    db.logs = {}; active(); one(2, 22, 1, 0)(); sore(1, 18, { why: 'pain' }); db.fatigue[addDays(wk(), -7)] = { count: 3 }; assert.strictEqual(H('hack').kg, 18, 'semaine allégée'); assert.doesNotMatch(H('hack').text, /22/); db.fatigue = {};
    const mesos = P.mesos, m0 = mesoOf(week()); P.mesos = [{ ...m0, to: week() - 1 }, { ...m0, from: week(), adapt: { kind: 'ease' } }]; assert.strictEqual(H('hack').kg, 18, 'reprise progressive'); assert.doesNotMatch(H('hack').text, /22/); assert.match(H('hack').text, /18 kg/); P.mesos = mesos;
    db.profile.trackedZones.push({ id: 'h', label: 'Hanche', tags: ['joint:hanches'] }); db.logs = {}; active(); one(3, 22, 1, 0)(); db.logs[addDays(wk(), -21) + '|' + sid].checkin = { h: 2 }; one(2, 20, 1, 0)(); sore(1, 18, { why: 'pain' }); assert.ok(H('hack').kg <= 18, 'séance sous protection retirée : ' + H('hack').kg); db.profile.trackedZones.pop();
    // Absent des séances de niveau 1 ou 2 faites depuis : charge vide, même si l'étape est la même. Exercice hors du programme
    Object.assign(plan, { level: 2, step: 0 }); plan.dose[2] = [{ id: 'squat', s: 2 }]; db.logs = {}; level(4, 'squat', 100, 5, { level: 2, step: 0 }); active(); assert.strictEqual(H('squat').kg, 100);
    for (const n of [3, 2, 1]) level(n, 'gobletsquat', 20, 12, { level: 1, step: 0 });
    same([H('squat').kg, H('squat').target], [null, null]); assert.match(H('squat').text, /^Charge à trouver, légère et contrôlée.*100 kg/);
    // Interruption de 14 jours, puis reprise confirmée : charge vide jusqu'à la première séance, l'ancienne en information
    db.logs = {}; level(3, 'squat', 100, 5, { level: 2, step: 0 }); same([H('squat').kg, H('squat').target], [null, null]); assert.match(H('squat').text, /^Charge à trouver, légère et contrôlée.*100 kg/);
    // Reprise jamais confirmée : une séance de sauts ne rend pas la charge lourde d'avant l'arrêt
    other(1); same([H('squat').kg, H('squat').target], [null, null]); assert.match(H('squat').text, /^Charge à trouver, légère et contrôlée.*100 kg/);
    other(6); assert.strictEqual(H('squat').kg, null, 'deux interruptions : la dernière compte'); delete db.logs[addDays(wk(), -42) + '|vendredi'];
    // La séance de reprise devient la référence. Arrêtée, puis semaine allégée : l'ancienne charge ne revient pas non plus
    const resumed = level(1, 'squat', 60, 5, { level: 2, step: 0 }); assert.strictEqual(H('squat').kg, 60);
    Object.assign(resumed.ex.squat[1], { stop: true, why: 'cramp' }); db.fatigue[addDays(wk(), -7)] = { count: 3 }; assert.strictEqual(H('squat').kg, 60); db.fatigue = {};
    // Sans interruption : charge gardée, puis écartée par une reprise confirmée jusqu'à la première séance
    db.logs = {}; level(3, 'squat', 100, 5, { level: 2, step: 0 }); active(); assert.strictEqual(H('squat').kg, 100); plan.resumeAt = today(); assert.strictEqual(H('squat').kg, null, 'charge antérieure à la reprise');
    level(0, 'squat', 60, 5, { level: 2, step: 0 }, { sid: 'vendredi' }); assert.strictEqual(H('squat').kg, 60, 'séance de reprise : nouvelle référence'); delete plan.resumeAt;
    // Vers l'avant : charge de la dernière séance, même après un aller-retour
    Object.assign(plan, { level: 2, step: 1 }); plan.dose[2] = [{ id: 'hack', s: 2 }];
    assert.strictEqual(back(40, one(1, 40, 1, 0)), 'Nouvelle étape : même charge (40 kg), 3-6 reps.');
    assert.strictEqual(back(50, one(3, 100, 2, 0), one(1, 50, 1, 2)), 'Nouvelle étape : même charge (50 kg), 3-6 reps.');

    // Sauts : ni charge, ni échauffement, ni étalonnage, même en semaine allégée
    Object.assign(plan, { level: 3, step: 0, at: addDays(wk(), -7), stepAt: addDays(wk(), -7) }); plan.dose[3] = [{ id: 'snapdown', s: 3 }]; db.logs = {}; level(1, 'snapdown', 0, 8, { level: 3, step: 0, role: 'jump' });
    const jumpHint = H('snapdown'); same([jumpHint.kg, jumpHint.target, jumpHint.blockAdvice], [0, null, true]); assert.match(jumpHint.text, /^5 à 8 répétitions propres/); assert.doesNotMatch(jumpHint.text, /kg|lest/);
    ui.open = 'snapdown'; const jumpPage = viewFocus(); assert.doesNotMatch(jumpPage, /Échauffement|Étalonner|RIR|data-in="kg"|data-a="rir"|e1RM|Volume total/);
    assert.match(jumpPage, /class="sethead j".*reps/); assert.match(jumpPage, /class="set-row j cur"/); assert.match(jumpPage, /Arrêt · douleur/); assert.match(jumpPage, /aria-label="Reps, série 1"/);
    const nextJump = viewNextWeek().match(/Snap down.*?<\\/div>/)[0]; assert.match(nextJump, /3 × 5-8/); assert.doesNotMatch(nextJump, /RIR/);
    // Répétitions seules : série acceptée, charge 0. Sans répétition : message. Arrêt : motif gardé
    const field = (name, value) => ({ dataset: { in: name }, value, placeholder: '5-8' }), tap = (i, ...f) => { document.querySelectorAll = () => f; toggleSet('snapdown', i); document.querySelectorAll = () => []; return db.logs[k0].ex.snapdown[i]; };
    assert.ok(!tap(0, field('reps', ''), field('rir', '')).done); assert.strictEqual(ui.err.snapdown, 'Saisis les reps avant de valider.');
    same(tap(0, field('reps', '6'), field('rir', '')), { reps: 6, kg: 0, done: true }); assert.strictEqual(ui.err.snapdown, undefined);
    same(tap(1, field('reps', '3'), field('rir', 'stop:pain')), { reps: 3, stop: true, why: 'pain', kg: 0, done: true });
    assert.match(db.logs[k0].decisions.snapdown.goal, /5–8 rép\\. 5 à 8 répétitions propres/); assert.doesNotMatch(JSON.stringify(db.logs[k0].decisions), /RIR/); delete db.logs[k0];
    db.fatigue[addDays(wk(), -7)] = { count: 3 }; assert.strictEqual(H('snapdown').text, jumpHint.text); db.fatigue = {};
    assert.deepEqual(exsOf(P.sessions.find(s => s.id === 'vendredi'), {}).filter(e => e.plan).map(e => [e.id, e.level]), [['squat', 2]], 'force au créneau suivant');

    // Démarrage par la première série, ou par l'échauffement : niveau figé, noms et muscles gardés
    for (const begin of [() => { logFor(wk(), sid).ex.gobletsquat = [{ kg: 20, reps: 12 }]; toggleSet('gobletsquat', 0); }, () => toggleWarm('gobletsquat', 0)]) {
      db.logs = {}; db.oldEx = {}; Object.assign(plan, { level: 1, step: 0 }); plan.dose[1] = [{ id: 'gobletsquat', s: 2 }, { id: 'legext', s: 2 }];
      const was = JSON.stringify(on()); begin(); const log = db.logs[k0];
      assert.deepEqual([log.start > 0, log.knees.plan, log.knees.adj.gobletsquat, log.knees.adj.hack], [true, { level: 1, step: 0, role: 'level', ids: ['gobletsquat', 'legext'], max: 3 }, { s: 2, r: [12, 15] }, { off: true }]);
      assert.deepEqual(db.oldEx.gobletsquat, { n: 'Goblet squat', muscles: { quadriceps: 1, fessiers: 0.5 } });
      plan.step = 2; assert.strictEqual(JSON.stringify(on()), was); plan.on = false; assert.strictEqual(JSON.stringify(on()), was); plan.on = true;
      ui.open = 'gobletsquat'; kneeSet({ dataset: { knee: 'ex', kx: 'gobletsquat', side: 'l' }, value: '2' }); assert.deepEqual(log.knees.plan.ids, ['gobletsquat', 'legext'], 'note saisie : plan gardé');
    }
    // Suivi libre : échauffement coché d'abord, les adaptations de la phase restent, avant et après la première série
    plan.on = false; db.logs = {}; db.oldEx = {}; const free = JSON.stringify(on()), adapted = { s: 2, r: [12, 12], rir: 4 };
    toggleWarm('presse', 0); assert.deepEqual(db.logs[k0].knees.adj, { presse: adapted, legext: { hold: true, s: 3, r: [30, 30] }, hack: { off: true } });
    assert.ok(db.logs[k0].start > 0 && !('plan' in db.logs[k0].knees)); assert.deepEqual(get('presse').rehab, adapted); assert.strictEqual(JSON.stringify(on()), free); assert.ok(db.oldEx.legext_hold);
    db.logs[k0].ex.presse = [{ kg: 40, reps: 12 }]; toggleSet('presse', 0); assert.strictEqual(JSON.stringify(on()), free);
    // Sans suivi : l'échauffement ne note que l'heure
    db.logs = {}; db.oldEx = {}; db.rehab.on = false; toggleWarm('presse', 0); assert.deepEqual([db.logs[k0].start > 0, 'knees' in db.logs[k0], Object.keys(db.oldEx).length], [true, false, 0]);
    // Arrêt : programme et objectifs d'origine
    db.logs = {}; db.rehab.on = false;
    assert.strictEqual(JSON.stringify(db.program), before); assert.strictEqual(JSON.stringify(ses.ex.map(e => hintFor(e, sid))), plain);
  }`, ctx);

  // Séance de rééducation facultative : affichée partout, enregistrée nulle part, lisible après l'arrêt. Reste de l'appli chargé, sans page
  const rest = require('fs').readFileSync(__dirname + '/app.js', 'utf8'), on = {};
  Object.assign(ctx, { on, URL, setInterval() {}, setTimeout() {}, location: { hash: '' }, history: {}, confirm: () => true, window: { scrollTo() {}, addEventListener() {} } });
  Object.assign(ctx.document, { addEventListener: (name, f) => { on[name] = f; }, querySelector: () => ({ addEventListener() {} }), currentScript: { src: 'https://exemple.test/app.js?v=0' } });
  vm.runInContext(rest.slice(rest.indexOf('document.addEventListener'), rest.indexOf("if ('serviceWorker' in navigator")), ctx);
  vm.runInContext(`{
    render = () => {}; document.querySelector = () => null;
    db.logs = {}; db.oldEx = {}; db.fatigue = {}; db.macroGoal = { kcal: 2500, p: 160, c: 285, f: 80, bmr: 1700, tdee: 2600 }; Object.assign(db.profile, { nutriGoal: 'cut', activity: '1.5', age: 40, taille: 175 }); db.mesures = [{ date: today(), poids: 75 }]; ui.open = ui.swap = ui.kn = null; ui.sid = sid;
    db.rehab = { on: false, ref: 'Marche', max: 3, ids: ['presse', 'legext', 'hack', 'split'], phase: 0, phases: [{ n: 'A', adj: {} }] }; applyProgram();
    const before = JSON.stringify(db.program), days = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(wk(), n)), K = KNEE_SID, k = wk() + '|' + K, ids = () => P.sessions.map(s => s.id), clean = p => assert.ok(!/reeduc-genou|"plan":true/.test(JSON.stringify(p) || ''));
    const food = () => { document.querySelector = q => ({ value: { goal: 'cut', activity: '1.5', age: '40' }[/np=(\\w+)/.exec(q)[1]] }); on.click({ target: { closest: () => ({ dataset: { a: 'nutri-calc' } }) } }); document.querySelector = () => null; return JSON.stringify([days.map(d => [nutriDay(d).g, dayMode(d).auto]), viewNutriCalc()]); };
    const foodBefore = food(), listBefore = JSON.stringify(kneeList()), card = viewProgramCard(), afterText = kneeAfter(), same = P.sessions;
    assert.strictEqual(same, db.program.sessions, 'sans plan : les séances du programme'); assert.notStrictEqual(nutriDay(days[1]).g.kcal, nutriDay(days[2]).g.kcal, 'jour ON et jour OFF différents'); assert.ok(ui.nutri.calc.kcal > 0);
    const plan = db.rehab.plan = { on: true, level: 1, step: 0, at: addDays(wk(), -14), stepAt: addDays(wk(), -14), sides: 'b', slots: 3, jumps: 1, dow: 3, delay: 2, dose: { 1: [{ id: 'gobletsquat', s: 3 }, { id: 'legext', s: 3 }] } };
    // Suivi activé, puis désactivé avant toute séance, par l'écran existant
    kneeSave(); assert.deepEqual(ids(), ['lundi', 'mardi', K, 'jeudi', 'vendredi']); ui.sid = K; kneeClick('knee-off', { dataset: {} }); assert.deepEqual([P.sessions, ui.sid], [db.program.sessions, null]);
    Object.assign(db.rehab, { on: true, plan }); applyProgram(); assert.ok(ids().includes(K));
    for (const html of [viewDash(), viewWork(), viewNextWeek()]) assert.match(html, /Rééducation genou/);
    // Graphique d'un exercice : charge et répétitions ensemble, dernière séance et écart en tête
    {
      const row = (n, sets, more = {}) => ({ id: 'dc', k: addDays(wk(), -7 * n) + '|lundi', date: addDays(wk(), -7 * n), dated: true, light: false, adapted: false, sets: sets.map(([kg, reps]) => ({ kg, reps, done: true })), reps: sets.reduce((t, [, r]) => t + r, 0), kg: Math.max(...sets.map(x => x[0])), low: Math.min(...sets.map(x => x[0])), ...more });
      const up = performanceChart([row(0, [[25, 9], [25, 8], [25, 8]]), row(1, [[22.5, 9], [22.5, 9]]), row(2, [[20, 8], [20, 8], [20, 8]])]);
      assert.match(up, /9, 8, 8 <small>à 25 kg/); assert.match(up, /\\+5 kg depuis/); assert.match(up, /Charge \\(kg\\)/); assert.match(up, />22,5</); assert.ok(up.indexOf('>20<') < up.indexOf('>25<'), 'de la plus ancienne à la plus récente'); assert.strictEqual(up.split('data-a="history-jump"').length, 4); assert.doesNotMatch(up, /1RM|Volume|history-metric/);
      assert.match(performanceChart([row(0, [[60, 9], [60, 8]]), row(1, [[60, 8], [60, 8]])]), /\\+1 répétition depuis/); assert.match(performanceChart([row(0, [[60, 9]]), row(1, [[60, 9]])]), /Stable depuis/); assert.match(performanceChart([row(0, [[57.5, 8]]), row(1, [[60, 8]])]), /−2,5 kg depuis/);
      const free = performanceChart([row(0, [[0, 9], [0, 7]]), row(1, [[0, 8], [0, 7]])]); assert.match(free, /9, 7 <small>au poids du corps/); assert.doesNotMatch(free, /Charge/);
      assert.match(performanceChart([row(0, [[20, 10], [25, 8]]), row(1, [[20, 10], [20, 8]])]), /de 20 à 25 kg.*Charge la plus lourde/s);
      // Séance allégée : en gris, jamais prise comme point de comparaison
      const light = performanceChart([row(0, [[15, 8]], { light: true }), row(1, [[25, 8]]), row(2, [[20, 8]])]); assert.match(light, /allégée.*\\+5 kg depuis[^<]*, sans la dernière séance<.*En gris/s); assert.doesNotMatch(up, /sans la dernière/); assert.match(performanceChart([row(0, [[20, 8]])]), /à la prochaine séance/);
    }
    // Bilan de fatigue : signaux calculés cochés avec leur raison ; un bilan enregistré garde les réponses données
    {
      const keep = { fatigue: db.fatigue, mesures: db.mesures, goal: db.profile.nutriGoal }, real = trendFor, box = k => new RegExp('data-fat="' + k + '" checked').test(viewTracking());
      db.fatigue = {}; db.profile.nutriGoal = 'cut'; db.mesures = [{ date: addDays(today(), -8), poids: 80 }, { date: today(), poids: 79 }];
      trendFor = () => ({ state: 'down', rows: [{ key: wk() }] }); assert.deepEqual(['perf', 'poids', 'motiv', 'sleep', 'courb'].map(box), [true, true, false, false, false]); assert.match(viewTracking(), /−1,0 kg par rapport à la semaine dernière/); assert.match(viewTracking(), /autres? : deux baisses de suite/);
      trendFor = () => ({ state: 'down', rows: [{ key: addDays(wk(), -7) }] }); assert.ok(!box('perf'), 'baisse ancienne, pas refaite cette semaine');
      trendFor = () => ({ state: 'none', rows: [] }); assert.match(viewTracking(), /Pas assez de séances pour comparer/);
      db.profile.nutriGoal = 'bulk'; assert.ok(!box('poids')); db.profile.nutriGoal = 'cut'; db.fatigue[wk()] = { count: 1, sleep: true }; assert.deepEqual(['poids', 'sleep'].map(box), [false, true]);
      trendFor = real; db.fatigue = keep.fatigue; db.mesures = keep.mesures; db.profile.nutriGoal = keep.goal;
    }
    // Bouton de l'Accueil : note de genou à remplir, la page de la séance d'abord ; séance commencée ou sans genou, l'exercice à faire
    {
      const keep = { ...ui }, logs = db.logs, leg = kneeSids(P, db.rehab)[0], free = P.sessions.find(s => !kneeSids(P, db.rehab).includes(s.id) && !exsOf(s).some(e => e.rehab)).id;
      const go = s => { on.click({ target: { closest: () => ({ dataset: { a: 'dash-go', sid: s } }) } }); return [ui.sid, ui.tab, ui.focus, !!ui.open]; };
      db.logs = {}; assert.deepEqual(go(leg), [leg, 'work', false, true]); assert.deepEqual(go(free), [free, 'work', true, true]);
      db.logs = { [wk() + '|' + leg]: { start: Date.now(), ex: {} } }; assert.deepEqual(go(leg), [leg, 'work', true, true]); assert.match(viewDash(), /Séance en cours.*?0 min.*?Reprendre/s);
      Object.assign(ui, keep); db.logs = logs;
    }
    assert.match(viewNextWeek(), /<h2>Rééducation genou<\\/h2>.*?Goblet squat.*?3 × 12-15/);
    // Modification prévue lundi : la semaine prochaine montre aussi la séance, le programme prévu reste intact
    db.pendingEdit = { date: addDays(wk(), 7), program: JSON.parse(before) }; assert.match(viewNextWeek(), /<h2>Rééducation genou<\\/h2>.*?Goblet squat/); openPe(); clean(ui.pe.p); clean(db.pendingEdit); delete db.pendingEdit; openPe(); clean(ui.pe.p); ui.pe = null;
    // Réglages du suivi et carte du programme : le programme enregistré seulement
    assert.deepEqual([JSON.stringify(kneeList()), viewProgramCard()], [listBefore, card]); assert.doesNotMatch(viewKneeFree(), /Rééducation genou|Goblet/); assert.doesNotMatch(kneeAfter(), /Rééducation genou|Goblet/);
    assert.strictEqual(food(), foodBefore, 'cibles identiques');

    // Démarrage : séance gardée avec son journal. Deuxième séance à cette étape, au but : ni série de plus, ni variante
    ui.sid = K; ui.open = 'gobletsquat'; db.profile.since = '2015-01'; db.fatigue[wk()] = { count: 0 };
    for (const n of [3, 2, 1]) db.logs[addDays(wk(), -7 * n) + '|' + K] = { start: Date.parse(addDays(wk(), -7 * n)) + 1e8, done: true, light: false, ex: { gobletsquat: [1, 2, 3].map(() => ({ kg: 20, reps: 15, rir: 5, done: true })) }, trendMeta: { gobletsquat: { n: 3, range: '12-15', target: '3' } },
      knees: { adj: { gobletsquat: { s: 3, r: [12, 15] } }, plan: { level: 1, step: 0, role: 'level', ids: ['gobletsquat'], max: 3 }, pre: { ref: 'Marche', l: 1, r: 1 }, ex: { gobletsquat: { l: 1, r: 1 } }, end: 5, post: { ref: 'Marche', l: 1, r: 1, at: 9 } } };
    { const { s, log, exs } = sessionState(), e = exs[0]; assert.deepEqual([volumeFor(e, s, log), cutFor(e, s, log), viewSwap(e, s, log, week()), hintFor(e, K).kg], [null, null, '', 20]); assert.doesNotMatch(viewFocus(), /Remplacer l'exercice|Ajouter une 4e série|undefined/); }
    logFor(wk(), K).ex.gobletsquat = [{ kg: 20, reps: 12, rir: 3 }]; toggleSet('gobletsquat', 0);
    const log = db.logs[k], frozen = JSON.stringify(sessionState().exs); assert.deepEqual([log.recorded.id, log.recorded.name, log.recorded.ex.map(e => e.id)], [K, 'Rééducation genou', ['gobletsquat', 'legext']]);
    { const other = logFor(wk(), sid); ui.sid = sid; beginLog(other); assert.ok(!('recorded' in other), 'séance du programme : comme avant'); delete db.logs[wk() + '|' + sid]; ui.sid = K; }
    // Niveau changé, puis suivi arrêté en cours de séance : elle reste ouverte et figée, sans revenir la semaine prochaine
    plan.dose[2] = [{ id: 'squat', s: 3 }]; plan.level = 2; applyProgram(); assert.strictEqual(JSON.stringify(sessionState().exs), frozen); plan.level = 1;
    db.profile.trackedZones = []; kneeClick('knee-off', { dataset: {} }); assert.strictEqual(ui.sid, K); assert.strictEqual(JSON.stringify(sessionState().exs), frozen); assert.match(viewWork(), /Goblet squat/); assert.doesNotMatch(viewNextWeek(), /Rééducation genou/);
    // Terminée un jour sans séance prévue, puis appli rouverte : séance retirée, cibles identiques, historique lisible
    const only = days[2]; setSessionDone(log, true, only); log.start = Date.parse(only + 'T12:00:00'); captureTrendMeta(sessionState()); finishJournal(sessionState());
    assert.deepEqual([sessionStartDay(log), dayMode(only).auto], [only, false]); assert.strictEqual(food(), foodBefore, 'jour où seule la séance ajoutée est faite');
    db = migrate(JSON.parse(JSON.stringify(db)), DEFAULT_PROGRAM, today(), LIBRARY); applyProgram();
    assert.deepEqual([ids(), ui.sid], [['lundi', 'mardi', 'jeudi', 'vendredi'], null], 'séance ouverte remise à zéro'); viewWork(); ui.sid = null;
    assert.strictEqual(db.logs[k].recorded.name, 'Rééducation genou'); assert.strictEqual(calendarName(k), 'Rééducation genou'); assert.match(calendarDetail({ k, sid: K, done: true }), /Rééducation genou.*?Goblet squat/s);
    ui.calMonth = only.slice(0, 7); assert.match(viewCalendar(), /Rééducation genou/); ui.chartEx = 'gobletsquat'; assert.match(viewExerciseStats(), /Goblet squat.*Rééducation genou/s); db.oldEx = {}; assert.match(calendarDetail({ k, sid: K, done: true }), /Goblet squat/);
    assert.strictEqual(food(), foodBefore); assert.strictEqual(JSON.stringify(db.program), before); assert.strictEqual(kneeAfter(), afterText);
    // Autre programme, puis modification installée, pendant le plan : la séance suit l'affichage, jamais l'enregistrement
    db.logs = {}; db.rehab.on = true; applyProgram(); assert.ok(ids().includes(K)); useProgram({ ...JSON.parse(before), name: 'Autre' }); assert.ok(ids().includes(K)); clean(db.program); clean(db.prev);
    installEdit(db, JSON.parse(before), wk()); applyProgram(); assert.ok(ids().includes(K)); clean(db.program); clean(db.prev); clean(db.next);
    // Variante du jour présente aussi dans la séance ajoutée : son nom reste connu après l'arrêt
    ui.sid = sid; db.oldEx = {}; plan.dose[1] = [{ id: 'fentes', s: 2 }]; db.rehab.plan = plan; applyProgram();
    { const { exs, s, log } = sessionState(), e = exs.find(x => !x.plan && swapOptions(x, s, log, week())?.length), c = swapOptions(e, s, log, week())[0]; P.sessions.find(s => s.id === K).ex.push({ id: c.id, n: c.n, muscles: c.muscles }); ui.swap = e.id; ui.swapPick = c.id; doSwap(false); assert.strictEqual(db.oldEx[c.id].n, c.n); }
    // Séance ajoutée ouverte mais pas commencée, puis plus aucun exercice suivi au programme : retour aux séances du programme, sans erreur
    db.logs = {}; applyProgram(); ui.sid = K; viewWork(); db.program = JSON.parse(before); for (const s of db.program.sessions) s.ex = s.ex.filter(e => !db.rehab.ids.includes(e.id)); applyProgram(); assert.strictEqual(ui.sid, null); assert.doesNotMatch(viewDash() + viewWork() + viewNextWeek(), /Rééducation genou/);

    // Bilan de bloc, 7 semaines : la séance facultative ne compte ni prévue ni faite, ses séries si. Dernière semaine allégée
    const click = data => on.click({ target: { closest: () => ({ dataset: data }) } }), last = addDays(wk(), -42); db.program = JSON.parse(before);
    const bloc = (extra, missed) => { db.logs = {}; db.fatigue = { [wk()]: { count: 0, pain: 0 } }; db.rehab.on = extra !== null; db.profile.start = last; applyProgram();
      for (let n = 0; n < 7; n++) for (const id of [...db.program.sessions.map(s => s.id), ...(extra ? [K] : [])]) { const key = addDays(last, 7 * n), log = { done: true, light: n === 6, ex: { x: [{ kg: 20, reps: 10, rir: 3, done: true }] } }; if (id === missed && n === 2) continue;
        captureTrendMeta({ s: P.sessions.find(s => s.id === id), log, exs: [], key, w: progWeek(key), f: 0 }); db.logs[key + '|' + id] = log; }
      const r = cycleReport(db, 1, today()); return { count: [r.sessions, r.planned, r.light, r.estimated], sets: r.sets, choice: JSON.stringify(blockOptions(db, r, today())) }; };
    const without = bloc(null); assert.deepEqual([without.count, without.sets], [[28, 28, 4, false], 28]); assert.match(without.choice, /Garde le programme prévu/);
    for (const [extra, sets] of [[true, 35], [false, 28]]) assert.deepEqual(bloc(extra), { ...without, sets }, 'séance facultative ' + (extra ? 'faite' : 'jamais faite'));
    // Nombre prévu inconnu : programme actuel, sans elle
    for (const l of Object.values(db.logs)) delete l.plannedCount; assert.deepEqual([cycleReport(db, 1, today()).planned, P.sessions.length], [28, 5]);
    const short = bloc(true, 'jeudi'); assert.deepEqual(short.count, [27, 28, 4, false], 'elle ne remplace pas une séance manquée'); assert.match(short.choice, /Termine les séances prévues/);
    for (const key of Object.keys(db.logs)) if (!key.endsWith(K)) delete db.logs[key]; db.logs[k].checkin = { g: 2 }; const alone = cycleReport(db, 1, today()); assert.deepEqual([alone.sessions, alone.recommendations[0]?.title], [0, 'Vérifier les alertes articulaires'], 'douleur notée après elle seule : alerte gardée');
    for (const key of Object.keys(db.logs)) if (key !== k) delete db.logs[key]; for (const g of [2, 1]) { Object.assign(db.logs[k], { ex: {}, checkin: { g } }); const empty = cycleReport(db, 1, today()); assert.deepEqual([empty.sessions, empty.sets, empty.recommendations[0]?.title], [0, 0, 'Vérifier les alertes articulaires'], 'aucune série validée : alerte gardée aussi'); } db.logs[k].checkin = { g: 0 }; assert.strictEqual(cycleReport(db, 1, today()).recommendations.length, 0, 'bloc vide sans alerte : rien');

    // Terminée sans avoir commencé, par les deux boutons : nom et exercices gardés après l'arrêt
    showSessionEnd = () => {};
    for (const a of ['finish', 'next-ex']) { db.logs = {}; db.rehab.on = true; applyProgram(); ui.sid = K; ui.open = sessionState().exs.at(-1).id; click({ a });
      const l = db.logs[k]; assert.deepEqual([l.done, l.start], [true, undefined]); db.rehab.on = false; applyProgram(); assert.strictEqual(calendarName(k), 'Rééducation genou', a); assert.deepEqual(l.recorded.ex.map(e => e.id), ['fentes']); }
    // Rouverte puis commencée à un autre réglage : c'est la séance commencée qui est gardée
    db.logs[k].done = false; plan.dose[1] = [{ id: 'gobletsquat', s: 2 }]; db.rehab.on = true; applyProgram(); ui.sid = K; beginLog(db.logs[k]); assert.deepEqual(db.logs[k].recorded.ex.map(e => e.id), ['gobletsquat']);

    // Semaine commencée en avance : seules les séances du programme sont dites non terminées
    let asked = ''; confirm = text => { asked = text; return false; }; db.logs = {}; click({ a: 'advance-week', key: addDays(wk(), 7) }); assert.match(asked, /Séances non terminées : .*Jambes A/); assert.doesNotMatch(asked, /Rééducation genou/);
  }`, ctx);

  // Programme guidé : écrans du profil et de l'accueil, sans page. Données fictives
  vm.runInContext(`{
    let asked = '', yes = true; confirm = t => { asked = t; return yes; };
    const reset = () => { db = blank(); db.profile = { prenom: 'Test', sexe: 'h', taille: 175, start: addDays(wk(), -21), trackedZones: [] }; db.program = JSON.parse(JSON.stringify(DEFAULT_PROGRAM)); applyProgram(); Object.assign(ui, { tab: 'prof', profSec: 'knees', kn: null, kp: null, kneeMode: null, kneeSign: null, sid: null, open: null, focus: false, peek: false, gen: null }); ui.err = {}; };
    const tap = (a, v, o) => on.click({ target: { closest: () => ({ dataset: { a, v, ...o } }) } });
    // Case, bouton radio ou liste ; puis champ tapé
    const put = (kp, value, v, checked = true) => on.change({ target: { dataset: { kp, ...(v && { v }) }, value: String(value), checked } }), type = (kp, value, v) => on.input({ target: { dataset: { kp, ...(v && { v }) }, value: String(value) } }), knee = (side, value) => on.change({ target: { dataset: { kp: 'test', side }, value: String(value) } });
    const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b)), sids = () => P.sessions.map(s => s.id), K = KNEE_SID, stored = () => migrate(JSON.parse(JSON.stringify(db)), DEFAULT_PROGRAM, today(), LIBRARY).rehab;
    const answer = () => { put('sides', 'l'); type('ref', 'Marche'); put('max', 3); put('level', 1); tap('kp-all'); put('ex', '', 'gobletsquat'); type('s', 2, 'gobletsquat'); put('slots', 3); };
    reset(); const before = JSON.stringify(db.program);

    // Sans plan : l'écran d'avant sous les deux choix, rien de nouveau ailleurs
    const free = viewKneeFree(); assert.ok(viewKnees().endsWith(free)); assert.match(viewKnees(), /aria-pressed="true">✓ Suivi libre<.*aria-pressed="false">Programme guidé</); assert.strictEqual(viewPlanHome(), '');
    // Entrée : but, consultation, sources. Un signe avant tout plan : le message seulement
    tap('kp-mode', 'plan'); const entry = viewKnees();
    for (const re of [/tendinopathie rotulienne déjà diagnostiquée/i, /Appeler sans tarder le 15 ou le 112\\./, /Consulter dans la journée\\./, /Consulter dans les jours qui viennent\\./, /À valider avec un professionnel de santé/, /ameli\\.fr/, /watch\\?v=QP4auZrrjDM/]) assert.match(entry, re);
    assert.ok(entry.match(/<a /g).length >= 5 && entry.match(/<a /g).length === entry.match(/rel="noopener"/g).length); assert.doesNotMatch(entry, /checked|role="alert"/);
    tap('kp-sign', '1'); assert.match(viewKnees(), /class="banner high" role="alert"[^>]*><b>⚠ Consulter dans la journée/); same([db.rehab, asked], [undefined, '']);

    // Réglages : aucune case cochée, aucune dose ni aucun seuil proposé
    tap('kp-start'); for (const level of [undefined, 0, 1]) { if (level !== undefined) put('level', level); const html = viewKnees(); assert.doesNotMatch(html.replace('value="' + level + '" checked', ''), / checked|value="[1-9]\\d*" data-kp="s"/); }
    assert.match(viewKnees(), /3 à 5 séries, 2 à 3 fois par semaine.*À valider avec un professionnel de santé/s); assert.match(viewKnees(), /12 à 15 répétitions, tempo 2\\/1\\/2\\/0/); assert.doesNotMatch(viewKnees(), /Niveau 2|Niveau 3/, 'départ au niveau 0 ou 1');
    // Confirmation refusée, champ nommé, saisie gardée
    ui.kp = null; tap('kp-start'); const need = re => { tap('kp-view'); assert.match(ui.err.knee, re); assert.ok(!ui.kp.view && !db.rehab); };
    need(/genou suivi/); put('sides', 'l'); need(/geste/); type('ref', 'Marche'); need(/seuil/); put('max', 0); need(/niveau/); put('level', 1); need(/exercice remplacé/); put('id', '', 'presse'); need(/exercice du niveau/); put('ex', '', 'gobletsquat'); need(/séries.*Goblet squat.*1 à 5/);
    for (const bad of [0, 6, 2.5, '']) { type('s', bad, 'gobletsquat'); need(/séries.*Goblet squat/); } type('s', 2, 'gobletsquat'); need(/séances genou/);
    assert.match(viewKnees(), /value="Marche"/); assert.match(viewKnees(), /value="2" data-kp="s"|data-kp="s" data-v="gobletsquat" value="2"/); same([ui.kp.sides, ui.kp.max], ['l', 0]);
    for (const id of ['legext', 'hack']) { put('ex', '', id); type('s', 2, id); } put('slots', 2); need(/Deux exercices au plus/); put('ex', '', 'hack', false); put('ex', '', 'legext', false);
    put('level', 0); same(ui.kp.ex, []); put('ex', '', 'chaise_hold'); put('ex', '', 'spanish_hold'); same(ui.kp.ex, [{ id: 'spanish_hold' }]);
    // Un seul exercice remplacé : une seule séance genou, une de plus possible. Rien de coché : question en attente
    put('level', 1); same(planSlots(ui.kp), { own: 1, list: [1, 2] }); { const all = db.program, extra = n => ({ ...all, sessions: [...all.sessions, ...Array.from({ length: n }, (_, i) => ({ ...all.sessions[1], id: 'j' + i, dow: undefined }))] }); same([2, 3].map(n => { db.program = extra(n); return planSlots(ui.kp); }), [{ own: 3, list: [2, 3] }, { own: 4, list: [2, 3] }], 'trois séances genou ou plus au programme : 2 ou 3'); db.program = all; } put('id', '', 'presse', false); assert.match(viewKnees(), /Coche les exercices remplacés/);

    // Exercices : raison affichée, déconseillés non cochables, masqués résumés, lien vers « Mon corps » sans réponse
    assert.match(viewKnees(), /data-a="gen-open" data-keep="1"/); db.profile.morpho = { squat: 'oui' }; same(profTags(), ['femurs_longs']); db.profile.equipment = ['halteres', 'machines']; db.profile.refused = ['hack', 'presse'];
    db.logs['2027-01-04|x'] = { done: true, start: 5, ex: { fentes: [{ kg: 5, reps: 5, done: true }] }, knees: { adj: { fentes: {} }, ex: { fentes: { l: 9 } }, end: 5 } }; db.rehab = undefined; put('sides', 'l');
    ui.kp.level = 1; db.rehab = { on: false, ref: 'Marche', max: 3, ids: ['presse'], phase: 0, phases: [{ n: 'A', adj: {} }] }; const listed = viewKnees(); assert.doesNotMatch(listed, /data-keep="1"/); assert.match(listed, /Conseillés pour toi.*Goblet squat talons surélevés.*Fémurs longs ou quadriceps courts.*Possibles.*Déconseillés.*Fentes marchées.*Mal toléré à la dernière séance/s); assert.doesNotMatch(listed, /data-kp="ex" data-v="(fentes|hack|presse)"/); assert.match(listed, /2 exercices masqués : exercice refusé/i);
    db.profile.refused = LIBRARY.KNEE_PLAN.levels[1].ids; assert.match(viewKnees(), /Aucun exercice possible.*exercice refusé.*suivi libre/s);
    // « Mon corps » depuis les réglages : réponses gardées sans changer de programme, brouillon intact
    showGen = () => {}; tap('gen-open', undefined, { keep: '1' }); assert.match(viewGen(), /data-a="gen-keep"/); assert.doesNotMatch(viewGen(), /gen-preview|Date de début/); ui.gen.refused = []; tap('gen-keep'); same([ui.gen, db.profile.refused, ui.kp.sides, JSON.stringify(db.program) === before], [null, [], 'l', true]);

    // Aperçu puis activation : troisième séance, cinq en tout, programme intact
    reset(); tap('kp-mode', 'plan'); tap('kp-start'); answer(); tap('kp-view'); let html = viewKnees();
    for (const re of [/Programme enregistré.*?6 séries|Programme enregistré/s, /Volume de référence inconnu/, /Semaine que tu juges tolérable/, /Rééducation genou.*Dimanche/s, /cibles de nutrition/, /data-a="kp-ok" data-v="ok">Confirmer</, />Annuler</]) assert.match(html, re); assert.doesNotMatch(html, /trop proches|undefined|Réceptions de saut/);
    tap('kp-cancel'); same([db.rehab, ui.kp, sids().length], [undefined, null, 4]); tap('kp-start'); answer(); put('dow', 3); type('tol', 10); tap('kp-view'); html = viewKnees(); assert.match(html, /trop proches.*un jour plein/s); tap('kp-fix'); assert.match(viewKnees(), /value="3" selected/); put('dow', 0); tap('kp-view');
    db.logs[addDays(wk(), -7) + '|mardi'] = { done: true, start: 5, ex: { presse: [1, 2, 3].map(() => ({ kg: 50, reps: 10, done: true })) } }; assert.match(viewKnees(), /dernière.*?3 séries/s); db.logs = {}; tap('kp-ok', 'ok');
    const { newAt, ...begun } = db.rehab.plan; assert.ok(newAt <= Date.now()); same([db.rehab.on, begun, ui.kp, ui.kn], [true, { on: true, level: 1, step: 0, at: today(), stepAt: today(), sides: 'l', slots: 3, jumps: 1, dow: 0, delay: 2, dose: { 1: [{ id: 'gobletsquat', s: 2 }] }, resumeAt: today(), quads: ['mardi|hack|2', 'mardi|legext|2', 'mardi|presse|2', 'vendredi|split|5'], free: false }, null, null]); assert.deepEqual(stored(), db.rehab);
    same([sids(), JSON.stringify(db.program) === before], [['lundi', 'mardi', 'jeudi', 'vendredi', K], true]); same(db.rehab.hist.map(x => [x.at, x.what, x.to, x.why]), [[today(), 'début', '3 séances par semaine, dont une ajoutée le dimanche · Goblet squat × 2', 'Semaine jugée tolérable : 10 séries.']]);
    ui.kneeMode = 'free'; assert.match(viewKnees(), /programme guidé est en cours/); assert.doesNotMatch(viewKnees(), /knee-save|knee-off/); ui.kneeMode = null;
    // Carte du niveau, et version courte sur l'accueil. Notes : le genou suivi seulement
    html = viewKnees(); assert.match(html, /Niveau 1 · Renforcement lent.*Étape 1a depuis aujourd'hui.*Goblet squat : 2 × 12-15.*… Bilan incomplet.*Première séance à cette étape/s); assert.doesNotMatch(html, /undefined|kp-next/); assert.strictEqual(viewPlanHome(), '', 'première séance à faire : le planning suffit');
    ui.tab = 'dash'; tap('kp-open'); same([ui.tab, ui.profSec, ui.kneeMode], ['prof', 'knees', 'plan']);

    // Réglages modifiés : ancienneté gardée, avant et après notés, une ligne de volume pour le réglage actuel
    const plan = () => db.rehab.plan; Object.assign(plan(), { at: addDays(today(), -9), stepAt: addDays(today(), -9) }); tap('kp-edit'); assert.match(viewKnees(), /data-v="gobletsquat" value="2"/); assert.doesNotMatch(viewKnees(), /name="kp-level"/); type('s', 3, 'gobletsquat'); put('sides', 'b'); tap('kp-view'); assert.match(viewKnees(), /Réglage actuel/); tap('kp-ok', 'manual');
    same([plan().dose[1], plan().sides, plan().stepAt, db.rehab.hist.at(-1)], [[{ id: 'gobletsquat', s: 3 }], 'b', addDays(today(), -9), { at: today(), what: 'réglages', why: 'Critères manquants : première séance à cette étape. Genou suivi gauche → les deux. Goblet squat 2 → 3 séries.', manual: true }]); delete plan().newAt; delete plan().resumeAt; // séances inventées ensuite, datées d'avant

    // Exercice remplacé retiré : gardé au programme, nombre de séances redemandé, doses des autres niveaux conservées
    { const kept = JSON.stringify(db.rehab); plan().dose[2] = [{ id: 'squat', s: 4 }]; tap('kp-edit'); put('id', '', 'split', false); tap('kp-view'); assert.match(ui.err.knee, /séances genou/); put('slots', 2); tap('kp-view'); assert.match(viewKnees(), /Quadriceps gardés : Split squat/); tap('kp-ok', 'manual');
      same([db.rehab.ids, plan().slots, plan().dose[2]], [['legext', 'hack', 'presse'], 2, [{ id: 'squat', s: 4 }]]); db.rehab = JSON.parse(kept); applyProgram(); }

    // Séance tolérée : une seule proposition. Gardée : fermée pour la journée. Confirmée : recalculée au moment du choix
    const session = (n, step, o, p) => { const day = addDays(today(), -n), id = p?.id || 'gobletsquat', r = p?.r || [12, 15]; return db.logs[mondayOf(day) + '|s' + n] = { done: true, date: day, start: Date.parse(day + 'T12:00:00'), trendMeta: { [id]: { target: '3' } }, ex: { [id]: [1, 2, 3].map(() => ({ kg: 20, reps: r[1], rir: 3, done: true })) }, knees: { adj: { [id]: { s: 3, r } }, plan: { level: p?.level || 1, step, role: 'level', ids: [id], max: 3 }, pre: { ref: 'Marche', l: 1, r: 1 }, ex: { [id]: { l: 1, r: 1 } }, end: 5, post: { ref: 'Marche', l: 1, r: 1, at: 9 }, ...o } }; };
    const good = session(8, 0); html = viewKnees(); assert.match(html, /↑ Progression possible.*Étape 1b : 10 à 12 répétitions, tempo 2\\/1\\/2\\/0\\. La charge reste la même.*une seule chose à la fois.*data-a="kp-next" data-v="1">Confirmer<.*Garder la séance actuelle/s);
    assert.match(viewPlanHome(), /Progression possible/); tap('kp-keep'); assert.match(viewKnees(), /Suggestion fermée/); assert.strictEqual(viewPlanHome(), ''); assert.doesNotMatch(viewKnees(), /kp-next/); same([plan().step, db.rehab.hist.at(-1).what], [0, 'maintien']); db.rehab.hist.at(-1).at = addDays(today(), -1); assert.match(viewKnees(), /kp-next/, 'le lendemain : proposée à nouveau');
    good.knees.ex.gobletsquat.l = 9; tap('kp-next', '1'); same([plan().step, /a changé/.test(ui.err.knee)], [0, true]); assert.match(viewKnees(), /⚠ Charge à revoir.*genou gauche à 9\\/10/is); good.knees.ex.gobletsquat.l = 1; ui.err = {};
    tap('kp-next', '1'); same([plan().step, plan().stepAt, db.rehab.hist.at(-1).manual, db.rehab.hist.at(-1).to], [1, today(), undefined, '1b']);
    // Étape changée à la main : manques dits, choix noté comme manuel
    yes = false; tap('kp-step', '2'); assert.match(asked, /première séance à cette étape/i); assert.strictEqual(plan().step, 1); yes = true; tap('kp-step', '2'); same([plan().step, db.rehab.hist.at(-1).manual], [2, true]); assert.match(db.rehab.hist.at(-1).why, /Critères manquants : première séance/); tap('kp-step', '0'); same([plan().step, db.rehab.hist.at(-1).manual], [0, true]);

    // Niveau supérieur sans critère : liste, confirmation distincte, choix manuel. Le bouton habituel ne passe pas
    tap('kp-level', '2'); html = viewKnees(); assert.match(html, /Passer au niveau 2.*Squat sur une jambe.*data-kp="test" data-side="l".*data-side="r"/s); assert.doesNotMatch(html, /data-kp="ex"[^>]* checked|name="kp-sides"|Réception évaluée/); put('ex', '', 'squat'); type('s', 3, 'squat'); knee('l', 5); tap('kp-view'); html = viewKnees();
    assert.match(html, /Critères manquants.*Étape 1c tolérée.*Genou gauche à 5\\/10.*Test du genou droit.*data-a="kp-ok" data-v="manual">Changer quand même</s); assert.doesNotMatch(html, />Confirmer</); tap('kp-ok', 'ok'); assert.strictEqual(plan().level, 1); yes = false; tap('kp-ok', 'manual'); assert.strictEqual(plan().level, 1); yes = true; tap('kp-ok', 'manual');
    same([plan().level, plan().step, plan().dose[2], db.rehab.hist.at(-1).manual, db.rehab.hist.at(-1).what], [2, 0, [{ id: 'squat', s: 3 }], true, 'niveau']); assert.match(db.rehab.hist.at(-1).why, /^Squat sur une jambe : gauche 5\\/10\\. Critères manquants : .*test du genou droit\\. Réglage : 3 séances/); assert.deepEqual(stored(), db.rehab);
    // Redescendre : dose connue reprise, sans test ni critère ; dose inconnue demandée
    tap('kp-level', '1'); assert.doesNotMatch(viewKnees(), /data-kp="test"/); tap('kp-view'); assert.match(viewKnees(), />Confirmer</); tap('kp-ok', 'ok'); same([plan().level, plan().dose[1], db.rehab.hist.at(-1).manual, db.rehab.hist.at(-1).why], [1, [{ id: 'gobletsquat', s: 3 }], true, 'Retour choisi. Réglage : 3 séances par semaine, dont une ajoutée le dimanche · Goblet squat × 3.']);
    tap('kp-level', '0'); tap('kp-view'); assert.match(ui.err.knee, /exercice du niveau/); put('ex', '', 'chaise_hold'); type('s', 3, 'chaise_hold'); type('sec', 30, 'chaise_hold'); type('n', 2, 'chaise_hold'); tap('kp-view'); tap('kp-ok', 'ok'); same([plan().level, plan().dose[0], sids().length], [0, [{ id: 'chaise_hold', s: 3, sec: 30, n: 2 }], 4]); assert.doesNotMatch(viewKnees() + viewDash(), /undefined/);
    // Niveau supérieur, critères réunis : confirmation simple, test daté dans l'historique
    db.logs = {}; Object.assign(plan(), { level: 1, step: 2, at: addDays(today(), -20), stepAt: addDays(today(), -9) }); session(8, 2, {}, { r: [8, 10] }); html = viewKnees(); assert.match(html, /À vérifier au test.*data-a="kp-level" data-v="2"/s); assert.doesNotMatch(html, /kp-next/);
    tap('kp-level', '2'); knee('l', 2); knee('r', 0); put('ex', '', 'squat'); type('s', 3, 'squat'); tap('kp-view'); assert.doesNotMatch(viewKnees(), /Critères manquants/); tap('kp-ok', 'ok'); same([plan().level, db.rehab.hist.at(-1).manual], [2, undefined]); assert.match(db.rehab.hist.at(-1).why, /gauche 2\\/10, droit 0\\/10/);
    // Niveau 3 : jamais conseillé sans force ni réception évaluées, séances de sauts à choisir, force gardée
    db.logs = {}; Object.assign(plan(), { step: 2, at: addDays(today(), -20), stepAt: addDays(today(), -9) }); session(8, 2, {}, { level: 2, id: 'squat', r: [3, 6] }); assert.match(viewKnees(), /À vérifier au test.*Critère de force.*Contrôle de réception/s); assert.match(viewPlanHome(), /Progression possible/);
    tap('kp-level', '3'); assert.match(viewKnees(), /Réception évaluée avec un professionnel/); knee('l', 1); knee('r', 1); put('ex', '', 'snapdown'); type('s', 3, 'snapdown'); put('slots', 3); tap('kp-view'); assert.match(ui.err.knee, /séances de sauts/); put('jumps', 1); tap('kp-view'); assert.match(viewKnees(), /Critères manquants.*Critère de force.*Changer quand même/s); assert.match(viewKnees(), /Réceptions de saut.*24/s);
    tap('kp-fix'); type('force', 'Presse <b>', 'n'); type('force', 60, 'target'); type('force', 62, 'got'); put('land', 'oui'); tap('kp-view'); assert.doesNotMatch(viewKnees(), /Critères manquants/); tap('kp-ok', 'ok'); same([plan().level, plan().force, plan().jumps, 'manual' in db.rehab.hist.at(-1)], [3, { step: 2, dose: [{ id: 'squat', s: 3 }] }, 1, false]);
    assert.match(db.rehab.hist.at(-1).why, /Presse <b>, 62 pour 60 visés. Réception évaluée : oui/); assert.match(viewKnees(), /Presse &lt;b&gt;/); assert.match(viewKnees(), /Snap down : 3 × 5-8.*Force · Back squat : 3 × 3-6/s);

    // Interruption : bandeau quel que soit l'état, reprise confirmée. Pauses, signes d'alerte
    Object.assign(plan(), { at: addDays(today(), -30), stepAt: addDays(today(), -30) }); db.logs = {}; assert.match(viewKnees(), /↻ Reprise à réévaluer.*30 jours.*data-a="kp-resume"/s); assert.match(viewPlanHome(), /Reprise à réévaluer/); tap('kp-resume'); same([plan().resumeAt, plan().stepAt], [today(), today()]); assert.doesNotMatch(viewKnees(), /Reprise à réévaluer/);
    tap('kp-pause', 'orig'); same([plan().pause, sids().length, viewPlanHome()], ['orig', 4, '']); assert.match(viewKnees(), /En pause/); assert.doesNotMatch(viewKnees(), /kp-edit|kp-level|kp-step/); tap('kp-back'); assert.ok(!plan().pause && sids().length === 5);
    yes = false; tap('kp-sign', '0'); assert.ok(!plan().pause); assert.match(viewKnees(), /Appeler sans tarder/); yes = true; tap('kp-sign', '0'); same([plan().pause, db.rehab.hist.at(-1).what], ['aside', 'signes d’alerte']); for (const h of [viewKnees(), viewDash()]) assert.match(h, /class="banner high"[^>]* role="status"><b>⚠ En pause · Appeler sans tarder le 15 ou le 112/); assert.deepEqual(stored(), db.rehab);
    yes = false; tap('kp-back'); assert.match(asked, /avis/); assert.ok(plan().pause); yes = true; tap('kp-back'); assert.ok(!plan().pause);
    // Séance ancienne jamais terminée : message clair
    Object.assign(plan(), { level: 1, step: 0, at: addDays(today(), -9), stepAt: addDays(today(), -9) }); delete plan().resumeAt; session(8, 0); session(3, 0).done = false; assert.match(viewKnees(), /Séance non terminée\\. Une nouvelle séance complète suffit\\./); db.logs = {};
    // Programme changé, plus aucun exercice suivi : message et lien, aucune erreur
    const kept = db.program; db.program = { ...kept, sessions: kept.sessions.filter(s => !/Jambes/.test(s.name)) }; applyProgram(); assert.match(viewKnees(), /Réglages à revoir.*data-a="kp-edit"/s); assert.doesNotMatch(viewKnees(), /kp-level|kp-step/); assert.match(viewDash(), /Réglages à revoir/); tap('kp-edit'); viewKnees(); ui.kp = null; db.program = kept; applyProgram();

    // Arrêt : retour montré, programme identique, historique, journaux et phases gardés
    plan().free = true; session(8, 0); const n = db.rehab.hist.length; yes = false; db.rehab.phases[0].adj = { 'mardi|hack': { off: true } }; tap('kp-stop'); assert.match(asked, /Presse à 45° \\(Mardi — Jambes A\\) : 3 × .*Hack squat \\(Mardi — Jambes A\\) : mis de côté par la phase|Hack squat \\(Mardi — Jambes A\\) : mis de côté par la phase.*Presse à 45° \\(Mardi — Jambes A\\) : \\d × /s); assert.doesNotMatch(asked, /Goblet|Snap/); assert.ok(plan()); db.rehab.phases[0].adj = {}; yes = true; tap('kp-stop');
    same([JSON.stringify(db.program) === before, sids(), 'plan' in db.rehab, db.rehab.on, db.rehab.hist.length, db.rehab.hist.at(-1).what, db.rehab.phases.length, Object.keys(db.logs).length], [true, ['lundi', 'mardi', 'jeudi', 'vendredi'], false, true, n + 1, 'arrêt', 4, 1]); assert.match(asked, /Le suivi libre reprend/); assert.match(viewKnees(), /✓ Suivi libre/); assert.strictEqual(viewPlanHome(), '');
    // Plan illisible : expliqué, le reste gardé, nouveau réglage possible
    db.rehab = cleanRehab({ ...db.rehab, plan: { level: 9 } }, LIBRARY); assert.match(viewKnees(), /n'a pas pu être lu.*Rien d'autre n'est perdu.*data-a="kp-start"/s); assert.match(viewDash(), /n'a pas pu être lu/); tap('kp-start'); assert.match(viewKnees(), /value="Marche"/, 'geste et seuil déjà connus'); answer(); tap('kp-view'); tap('kp-ok', 'ok'); same([!!plan(), 'planError' in db.rehab], [true, false]);
    db.rehab = cleanRehab({ ...db.rehab, plan: null }, LIBRARY); tap('kp-forget'); same(['planError' in db.rehab, viewPlanHome()], [false, '']);

    // Séance : une étiquette d'étape sur l'exercice du niveau, notes du genou suivi seulement
    const start = o => { reset(); db.rehab = { on: true, ref: 'Marche', max: 3, ids: ['presse', 'legext', 'hack', 'split'], phase: 0, phases: [{ n: 'A', adj: {} }], plan: { on: true, level: 1, step: 1, at: addDays(today(), -9), stepAt: addDays(today(), -9), sides: 'l', slots: 2, jumps: 1, delay: 2, dose: { 1: [{ id: 'gobletsquat', s: 2 }], 3: [{ id: 'snapdown', s: 2 }] }, force: { step: 2, dose: [{ id: 'squat', s: 3 }] }, ...o } }; applyProgram(); ui.tab = 'work'; ui.sid = 'mardi'; };
    const open = id => { ui.open = id; return viewFocus(); }, day = id => { ui.sid = id; return viewWork(); }, pickKnee = (o, value) => on.change({ target: { dataset: o, tagName: 'SELECT', value } }), knees = () => db.logs[wk() + '|mardi'].knees, sport = /Autre sport avec impacts/, propre = /Réceptions propres sur toutes les séries/;
    start(); assert.strictEqual(open('gobletsquat').match(/<span class="tag">Rééducation · étape 1b<\\/span>/g).length, 1); assert.doesNotMatch(open('gobletsquat'), propre); assert.doesNotMatch(open('mollets'), /Rééducation ·/);
    for (const h of [day('mardi'), open('gobletsquat')]) { assert.match(h, /data-side="l"/); assert.doesNotMatch(h, /data-side="r"/); } assert.doesNotMatch(day('mardi'), sport);
        // Lendemain : genoux notés avant cette séance, même si le genou suivi a changé depuis ou si le programme est arrêté. Rien de noté : genou suivi. Suivi libre : les deux
    { const sides = (pre, plan, o) => { start(o); const l = session(2, 1, { end: Date.now() - 30 * 3600e3, post: undefined, pre }); if (!plan) { delete l.knees.plan; delete db.rehab.plan; } if (plan === 'arrêt') delete db.rehab.plan; return [...viewKneeCard().matchAll(/data-side="(.)"/g)].map(m => m[1]).join(''); }, L1 = { ref: 'Marche', l: 1 };
      same([sides(L1, true, { sides: 'b' }), sides({ ...L1, r: 0 }, true, { sides: 'l' }), sides({ ref: 'Marche', r: 0 }, true), sides(undefined, true), sides(L1, 'arrêt'), sides(L1, false)], ['l', 'lr', 'r', 'l', 'l', 'lr']); }
    // Séance genou trop récente : dit avant de commencer, sans bloquer
    start(); db.logs[wk() + '|vendredi'] = { ex: {}, start: Date.now() - 20 * 3600e3, knees: { adj: { gobletsquat: {} }, plan: { level: 1, step: 1, role: 'level', ids: ['gobletsquat'] } } }; assert.match(day('mardi'), /Séance genou trop proche.*20 h.*48 h.*Démarrer la séance/s); assert.doesNotMatch(day('vendredi'), /trop proche/, 'la séance ouverte ne compte pas'); assert.doesNotMatch(day('lundi'), /trop proche/); ui.sid = 'mardi'; beginLog(logFor(wk(), 'mardi')); assert.doesNotMatch(viewWork(), /trop proche/);
    // Séance laissée ouverte : consigne faisable
    start(); session(8, 1); session(5, 1).done = false; assert.match(open('gobletsquat'), /Séance non terminée\\. Une nouvelle séance complète suffit\\. Hausse différée/);

    // Sauts : question avant, réceptions sur l'exercice, vraies valeurs enregistrées
    start({ level: 3, step: 0 }); assert.match(day('mardi'), sport); assert.doesNotMatch(day('vendredi'), sport, 'séance de force'); ui.sid = 'mardi'; assert.doesNotMatch(viewWork(), /Reporte les sauts/);
    pickKnee({ knee: 'sport' }, 'recent'); same(knees(), { sport: 'recent' }); assert.match(viewWork(), /value="recent" selected.*Reporte les sauts/s); pickKnee({ knee: 'sport' }, 'old'); assert.doesNotMatch(viewWork(), /Reporte les sauts/); beginLog(db.logs[wk() + '|mardi']); same([knees().sport, knees().plan.role], ['old', 'jump']);
    assert.match(open('snapdown'), propre); const ok = v => { pickKnee({ knee: 'ex', kx: 'snapdown', f: 'ok' }, v); return knees().ex?.snapdown; }; assert.strictEqual(ok('false').ok, false); assert.match(open('snapdown'), /value="false" selected/); assert.strictEqual(ok('true').ok, true); pickKnee({ knee: 'ex', kx: 'snapdown', side: 'l' }, '2'); same(knees().ex.snapdown, { l: 2, ok: true }); same(ok(''), { l: 2 }); ok('true'); pickKnee({ knee: 'sport' }, ''); assert.ok(!('sport' in knees()));
    same(migrate(JSON.parse(JSON.stringify(db)), DEFAULT_PROGRAM, today(), LIBRARY).logs[wk() + '|mardi'].knees.ex, { snapdown: { l: 2, ok: true } });
    // Progrès et corrections : ni RIR ni charge pour les sauts, étape affichée près de « Adaptée »
    Object.assign(db.logs[wk() + '|mardi'], { done: true, date: today(), ex: { snapdown: [{ kg: 0, reps: 6, done: true }, { kg: 0, reps: 3, done: true, stop: true, why: 'pain' }] } }); db.oldEx.snapdown = { n: 'Snap down', muscles: { quadriceps: 1 } }; ui.chartEx = 'snapdown';
    const perf = performanceCard(performanceRows(db.logs, 'snapdown')[0]) + performanceChart(performanceRows(db.logs, 'snapdown')); assert.doesNotMatch(perf, /RIR|PDC| kg|1RM|Poids du corps|undefined/); assert.match(perf, /Adaptée · étape 3a/); assert.match(perf, /Arrêt/); assert.match(perf, /9 rép\\./); assert.match(perf, />9<\\/text>/); assert.match(viewExerciseStats(), /Snap down/); assert.match(decisionJournal('snapdown'), /étape 3a/); assert.doesNotMatch(calendarDetail({ k: wk() + '|mardi', sid: 'mardi', done: true }), /PDC| kg/);
    ui.kneeM = 'ex'; assert.match(viewKneeStats(), /Seuil actuel 3/); assert.match(viewKneeStats(), /Adaptée<\\/div><div>Étape 3a/); ui.kneeM = undefined;
    // Exercice chargé, et séance sans programme guidé : comme avant
    const load = session(8, 1); load.ex.gobletsquat[0].rir = 2; const was = performanceRows(db.logs, 'gobletsquat'); assert.match(performanceCard(was[0]), /RIR 2.*Adaptée · étape 1b|Adaptée · étape 1b.*RIR 2/s); assert.match(performanceChart(was), /Charge/); delete load.knees.plan; assert.doesNotMatch(performanceCard(performanceRows(db.logs, 'gobletsquat')[0]) + decisionJournal('gobletsquat'), /étape/);
    delete db.rehab; assert.doesNotMatch(day('mardi') + open('presse'), /Rééducation ·|Autre sport|Réceptions propres|trop proche/);

    // Historique : texte entier après une sauvegarde relue. Test d'abord, puis critères manquants
    const last = () => stored().hist.at(-1), prep = (o, r) => { start(o); Object.assign(db.rehab, r); Object.assign(ui, { tab: 'prof', profSec: 'knees', kneeMode: null }); }, two = { level: 2, step: 0, sides: 'b', dose: { 2: [{ id: 'squatcale', s: 3 }, { id: 'fentes', s: 3 }] } };
    { prep(two); const l = session(5, 0, { pre: undefined, post: undefined, ex: {} }, { level: 2, id: 'squatcale', r: [3, 6] }); l.ex.fentes = [{ kg: 5, reps: 6, done: true, stop: true }, { kg: 5, reps: 6, done: true, stop: true }]; l.ex.squatcale[2].stop = true; l.knees.plan.ids.push('fentes'); l.knees.adj.fentes = { s: 3, r: [3, 6] }; session(3, 0, {}, { level: 2, id: 'squatcale', r: [3, 6] }).done = false;
      tap('kp-level', '3'); const name = 'Presse sur une jambe, amplitude complète, tempo lent, assis.'; knee('l', 5); knee('r', 4); type('force', name, 'n'); type('force', 62.5, 'target'); type('force', 40, 'got'); put('land', 'non'); for (const id of ['chutesaut2', 'sautcaisse']) { put('ex', '', id); type('s', 5, id); } put('slots', 3); put('jumps', 2); tap('kp-view'); type('tol', 12);
      const lack = planLack(ui.kp); assert.ok(lack.length > 14 && lack.includes('séance complète à cette étape'), lack.join()); tap('kp-ok', 'manual'); const why = 'Squat sur une jambe : gauche 5/10, droit 4/10. Force : ' + name + ', 40 pour 62,5 visés. Réception évaluée : non. Critères manquants : ' + lack.join(', ') + '. Semaine jugée tolérable : 12 séries. Réglage : 3 séances par semaine, dont une ajoutée le dimanche, 2 de sauts · Chute puis saut, deux jambes × 5 · Saut sur caisse, redescente en marchant × 5.';
      assert.ok(why.length > 700 && why.length < 1500, 'marge sous la limite : ' + why.length); same(last(), { at: today(), what: 'niveau', from: '2a', to: '3a', why, manual: true }); }
    // Réglages : seulement ce qui change
    const edit = (o, r, f) => { prep(o, r); const n = (db.rehab.hist || []).length; tap('kp-edit'); f(); tap('kp-view'); assert.ok(ui.kp.view, ui.err.knee); tap('kp-ok', planLack(ui.kp).length ? 'manual' : 'ok'); return (db.rehab.hist || []).length > n ? last() : null; }, only = why => ({ at: today(), what: 'réglages', why }), more = (why, kinds) => ({ ...only('Critères manquants : première séance à cette étape' + (kinds ? ', une seule hausse à la fois : ' + kinds : '') + '. ' + why), manual: true });
    same(edit({}, {}, () => { put('max', 6); put('sides', 'b'); type('ref', 'Escalier'); }), more('Genou suivi gauche → les deux. Geste Marche → Escalier. Seuil 3 → 6.'));
    same(edit({ dose: { 1: [{ id: 'stepdown', s: 4 }, { id: 'solext', s: 4 }] } }, {}, () => { type('s', 5, 'stepdown'); type('s', 5, 'solext'); }), more('Descente de marche sur une jambe 4 → 5 séries. Leg extension au sol, buste en arrière 4 → 5 séries.'));
    same(edit({}, {}, () => { put('ex', '', 'gobletsquat', false); put('ex', '', 'presse'); type('s', 3, 'presse'); put('id', '', 'legext', false); put('slots', 3); put('dow', 6); }), more('Plus remplacé : Leg extension (activation). Ajouté : Presse à 45° × 3. Retiré : Goblet squat. Séances genou 2 → 3. Jour ajouté aucun → samedi.', 'séries, exercices du programme repris, séances genou'));
    same(edit({ level: 3, step: 0, slots: 3, dow: 0 }, { ids: ['presse', 'split'] }, () => { put('jumps', 2); put('delay', 4); put('dow', 3); put('id', '', 'hack'); }), more('Remplacé en plus : Hack squat. Jour ajouté dimanche → mercredi. Séances de sauts 1 → 2. Pause du tempo X 2 s → 4 s.'));
    same(edit({}, {}, () => { type('ref', ' Marche '); }), null, 'rien de changé : rien de noté'); same(edit({}, {}, () => { tap('kp-view'); type('tol', 9); }), only('Semaine jugée tolérable : 9 séries.'));
    // Étape 2d : facultative, critères réunis ou non. Retour : seulement en reculant
    { const at2 = ready => { prep({ level: 2, step: 2, dose: { 2: [{ id: 'squat', s: 3 }] } }); if (ready) session(8, 2, {}, { level: 2, id: 'squat', r: [3, 6] }); }; at2(true); tap('kp-step', '3'); assert.doesNotMatch(asked, /manquants|manuel/); same(last(), { at: today(), what: 'étape', from: '2c', to: '2d', why: 'Étape facultative choisie, critères réunis.' });
      at2(false); tap('kp-step', '3'); same([last().why, last().manual], ['Critères manquants : première séance à cette étape.', true]); tap('kp-step', '1'); same([last().why, last().manual], ['Retour choisi.', true]);
      // Même texte de confirmation pour une étape et pour un niveau
      at2(false); yes = false; const list = /Critères manquants :\\n• Première séance à cette étape[^]*\\n\\nChanger quand même \\? Ce sera noté comme un choix manuel\\.$/; tap('kp-step', '3'); assert.match(asked, list); tap('kp-level', '3'); put('ex', '', 'snapdown'); type('s', 3, 'snapdown'); put('slots', 2); tap('kp-view'); tap('kp-ok', 'manual'); assert.match(asked, list); yes = true; ui.kp = null; }

    // Changement de niveau : rien de coché en montant. En descendant, dose connue sauf exercice déconseillé ou masqué
    { const mine = () => ui.kp.ex.map(x => x.id), shown = id => new RegExp('data-kp="ex" data-v="' + id + '"').test(viewKnees()), doses = { 1: [{ id: 'legext', s: 3 }, { id: 'gobletsquat', s: 2 }], 2: [{ id: 'squat', s: 4 }] };
      prep({ dose: doses }); tap('kp-level', '2'); same(mine(), []); assert.doesNotMatch(viewKnees(), /data-kp="ex"[^>]* checked/);
      prep({ level: 2, step: 0, dose: doses }); tap('kp-level', '1'); same(mine(), ['legext', 'gobletsquat']); session(3, 0, { ex: { legext: { l: 9 } } }, { id: 'legext' }); tap('kp-level', '1'); same(ui.kp.ex, [{ id: 'gobletsquat', s: 2 }]); assert.ok(!shown('legext')); assert.match(viewKnees(), /Déconseillés.*Leg extension.*Mal toléré/s);
      db.profile.refused = ['gobletsquat']; tap('kp-level', '1'); same(mine(), []); assert.ok(!shown('gobletsquat')); assert.match(viewKnees(), /1 exercice masqué/); assert.strictEqual(doses[1].length, 2);
      // Niveau en cours : l'exercice en place reste modifiable
      prep({ dose: doses }); session(3, 0, { ex: { legext: { l: 9 } } }, { id: 'legext' }); tap('kp-edit'); same(mine(), ['legext', 'gobletsquat']); assert.ok(shown('legext'));
      // Coché, puis refusé dans « Mon corps » : retiré avant l'aperçu
      prep({ dose: doses }); tap('kp-level', '2'); put('ex', '', 'hack'); type('s', 3, 'hack'); tap('gen-open', undefined, { keep: '1' }); ui.gen.refused = ['hack']; tap('gen-keep'); tap('kp-view'); same([ui.kp.view, mine()], [undefined, []]); assert.match(ui.err.knee, /Choisis un exercice/); }

    // Arrêt : le suivi libre retrouve son état d'avant l'activation, actif ou non
    for (const was of [undefined, false, true]) { reset(); if (was !== undefined) db.rehab = { on: was, ref: 'Marche', max: 3, ids: ['presse'], phase: 0, phases: [{ n: 'A', adj: { 'mardi|hack': { off: true } } }] }; tap('kp-mode', 'plan'); tap('kp-start'); answer(); tap('kp-view'); tap('kp-ok', 'ok'); same([db.rehab.on, plan().free, stored().plan.free], [true, !!was, !!was]);
      tap('kp-edit'); put('max', 4); tap('kp-view'); tap('kp-ok', 'manual'); tap('kp-level', '0'); put('ex', '', 'chaise_hold'); type('s', 2, 'chaise_hold'); type('sec', 30, 'chaise_hold'); type('n', 2, 'chaise_hold'); tap('kp-view'); tap('kp-ok', 'ok'); assert.strictEqual(plan().free, !!was, 'gardé par les réglages et les niveaux'); tap('kp-stop'); same([db.rehab.on, 'plan' in db.rehab], [!!was, false]);
      if (was) assert.match(asked, /Le suivi libre reprend.*Hack squat[^•]*mis de côté par la phase/s); else { assert.match(asked, /Le suivi libre reste désactivé/); assert.doesNotMatch(asked, /mis de côté|reprend, /); } assert.match(viewKnees(), was ? /Suivi activé/ : /Réactiver le suivi/); }
    { const r = { on: true, ref: 'Marche', max: 3, ids: ['presse'], phase: 0, phases: [{ n: 'A', adj: {} }] }, p = { on: true, level: 1, step: 0, at: today(), stepAt: today(), sides: 'l', slots: 2, jumps: 1, delay: 2, dose: { 1: [{ id: 'legext', s: 2 }] } }, read = o => cleanRehab({ ...r, plan: { ...p, ...o } }, LIBRARY);
      same([read({ free: 'oui' }).planError, 'free' in read({}).plan, read({ free: false }).plan.free], [true, false, false]); same([read({ free: false, level: 9 }).on, read({ free: true, level: 9 }).on, read({ level: 9 }).on], [false, true, true], 'plan illisible : même retour'); }

    // Accueil : seulement si une action est attendue
    { const home = (o, f, r) => { prep(o, r); f?.(); return viewPlanHome(); }, S = (n, o, p) => session(n, 1, o, { r: [10, 12], ...p }), quiet = { ex: { gobletsquat: { l: 1 } }, pre: { ref: 'Marche', l: 1 }, post: { ref: 'Marche', l: 1, at: 9 } }, dose = { dose: { 1: [{ id: 'gobletsquat', s: 3 }] } };
      for (const [name, h] of [['première séance', home()], ['réglages changés', home({}, () => S(8, quiet))], ['délai', home({ ...dose, stepAt: addDays(today(), -5) }, () => S(3, quiet))], ['pause choisie', home({ ...dose, pause: 'orig' }, () => S(8, { ex: { gobletsquat: { l: 9 } } }))], ['lendemain trop tôt', home(dose, () => S(1, { ...quiet, post: undefined, end: Date.now() - 5 * 3600e3 }))], ['geste non refait', home(dose, () => S(8, { ...quiet, post: { at: 9 } }))], ['lendemain déjà demandé par sa carte', home(dose, () => S(2, { ...quiet, post: undefined, end: Date.now() - 30 * 3600e3 }))], ['séance ouverte', home(dose, () => { S(8, quiet); S(3, quiet).done = false; })], ['dernière étape', home({ level: 3, step: 2, dose: { 3: [{ id: 'snapdown', s: 3 }] } }, () => { session(8, 2, { ...quiet, sport: 'no', ex: { snapdown: { l: 1, ok: true } } }, { level: 3, id: 'snapdown', r: [5, 8] }).knees.plan.role = 'jump'; })]]) assert.strictEqual(h, '', name);
      for (const [re, h] of [[/Charge à revoir/, home(dose, () => S(8, { ...quiet, ex: { gobletsquat: { l: 9 } } }))], [/Progression possible/, home(dose, () => S(8, quiet))], [/pic du genou gauche/, home(dose, () => S(8, { ...quiet, ex: {} }))], [/Reprise à réévaluer/, home({ ...dose, at: addDays(today(), -20) })], [/En pause · Consulter/, home({ ...dose, pause: 'aside' }, null, { hist: [{ at: today(), what: SIGNS, to: 'Consulter dans la journée.', why: 'x' }] })]]) assert.match(h, re);
      // La réponse manquante se donne depuis la carte
      prep(dose); S(8, { ...quiet, ex: {} }); assert.match(viewPlanHome(), new RegExp('data-a="knee-edit" data-k="' + mondayOf(addDays(today(), -8)) + '\\\\|s8">Compléter le relevé')); assert.match(viewKnees(), /Compléter le relevé/); }

    // Trois séances jambes ou plus : 2 ou 3 au choix. Les autres gardent leur programme, dans le volume et dans les écarts
    { const legs = (n, dow) => { prep({ slots: 2 }); const s = db.program.sessions.find(x => x.id === 'mardi'); for (let i = 0; i < n; i++) db.program.sessions.push({ ...s, id: 'plus' + i, name: 'Jambes ' + (i + 3), dow: dow[i] }); applyProgram(); tap('kp-edit'); };
      legs(1, [6]); assert.match(viewKnees(), /name="kp-slots" data-kp="slots" data-v="2" value="2" checked><span>2, une séance garde ton programme<.*data-v="3" value="3"><span>3, comme aujourd'hui</s); assert.doesNotMatch(viewKnees(), /Jour de la séance ajoutée/); tap('kp-view');
      const R = planNext(ui.kp), vol = planVolume(baseProgram(), R, LIBRARY), own = baseProgram().sessions.at(-1).ex.filter(e => e.muscles.quadriceps === 1).reduce((n, e) => n + e.s, 0); assert.strictEqual(vol.after, 2 * 2 + own); let h = viewKnees(); assert.match(h, /Garde ton programme : Jambes 3\\./); assert.match(h, /Vendredi — Jambes B et Jambes 3 : laisse un jour plein/); assert.match(h, new RegExp('Avec ce réglage</span><b[^>]*>' + vol.after + ' séries'));
      tap('kp-fix'); put('slots', 3); tap('kp-view'); h = viewKnees(); assert.doesNotMatch(h, /Garde(nt)? ton programme/); assert.match(h, /Jambes 3<.*Samedi · Renforcement/s); tap('kp-ok', 'manual'); same([plan().slots, last().why], [3, 'Critères manquants : première séance à cette étape. Séances genou 2 → 3.']);
      legs(2, [0, 3]); tap('kp-view'); assert.match(viewKnees(), /Gardent ton programme : Jambes 3, Jambes 4\\./); prep({}); db.program.sessions.push({ ...db.program.sessions[1], id: 'plus', dow: 0 }); delete db.rehab; tap('kp-mode', 'plan'); tap('kp-start'); put('level', 1); tap('kp-all'); assert.doesNotMatch(viewKnees(), /name="kp-slots"[^>]* checked/); same(planCount(ui.kp), undefined); put('level', 0); same([planCount(ui.kp), /name="kp-slots"/.test(viewKnees())], [3, false], 'niveau 0 : aucune question'); }

    // Charge à revoir : premier motif donné pour monter malgré tout
    prep({}); session(8, 1, { ex: { gobletsquat: { l: 9 } } }, { r: [10, 12] }); tap('kp-level', '2'); assert.ok(planLack(ui.kp).includes('charge à revoir')); tap('kp-step', '2'); same([last().why, last().manual], ['Critères manquants : charge à revoir.', true]);
    // Étape décrite : celle en cours dans les réglages, la première en changeant de niveau
    prep({}); tap('kp-edit'); assert.match(viewKnees(), /Étape 1b : 10 à 12 répétitions/); tap('kp-level', '2'); assert.match(viewKnees(), /Étape 2a : 3 à 6 répétitions/);
    // Semaine tolérable : nombre entier de 0 à 99. Jour proposé : pas de ligne vide
    prep({}); tap('kp-edit'); put('slots', 3); assert.match(viewKnees(), /value="0" selected>Dimanche/); assert.doesNotMatch(viewKnees().split('Jour de la séance ajoutée')[1].split('</select>')[0], /À choisir/); tap('kp-view');
    for (const bad of [2.5, 100, -1]) { type('tol', bad); tap('kp-ok', 'ok'); assert.match(ui.err.knee, /nombre entier de 0 à 99/); assert.ok(ui.kp?.view); } type('tol', 0); tap('kp-ok', 'manual'); same([ui.kp, plan().slots], [null, 3]); assert.match(last().why, /tolérable : 0 série\\b/);
    prep({}); db.program.sessions[0].dow = 0; tap('kp-edit'); put('slots', 3); assert.match(viewKnees().split('Jour de la séance ajoutée')[1].split('</select>')[0], /<option value="">À choisir/, 'aucun jour sans conflit'); tap('kp-view'); assert.match(ui.err.knee, /Choisis le jour/);
    // Niveau 0 : dose complète demandée, rien de rempli d'avance. Aperçu en tenues, sans séance ajoutée
    { const T = today(), Y = addDays(T, -1), want = { id: 'chaise_hold', s: 3, sec: 30, n: 2 }, card = () => viewIso(), iso = d => db.daily[d || T]?.iso, pick = (iso, side, value, day = T) => on.change({ target: { dataset: { iso, side, day }, value: String(value) } }), fill = (iso, value) => on.input({ target: { dataset: { iso }, value: String(value) } });
      const zero = (o, r) => { prep({ level: 0, step: 0, sides: 'l', at: addDays(T, -8), stepAt: addDays(T, -8), dose: { 0: [want] }, ...o }, r); db.daily = {}; ui.iso = null; asked = ''; yes = true; }, full = o => ({ max: 3, pre: { ref: 'Marche', l: 1 }, peak: { l: 2 }, takes: [1, 2].map(at => ({ at, id: 'chaise_hold', s: 3, sec: 30 })), post: { ref: 'Marche', l: 1, at: 9 }, ...o });
      showErr = () => {}; zero(); delete db.rehab; assert.strictEqual(card(), '', 'sans programme guidé'); tap('kp-mode', 'plan'); tap('kp-start'); put('sides', 'l'); type('ref', 'Marche'); put('max', 3); put('level', 0); tap('kp-all'); put('ex', '', 'chaise_hold');
      assert.match(viewKnees(), /data-kp="s" data-v="chaise_hold" value="".*data-kp="sec" data-v="chaise_hold" value="".*data-kp="n" data-v="chaise_hold" value="".*Repère : 3 séries, 2 à 3 fois par jour.*10-60 s/s);
      const need = re => { tap('kp-view'); assert.match(ui.err.knee, re); assert.ok(!ui.kp.view); }; need(/séries.*1 à 5/); type('s', 3, 'chaise_hold'); need(/secondes.*5 à 120/); for (const bad of [4, 121, 2.5]) { type('sec', bad, 'chaise_hold'); need(/secondes/); } type('sec', 30, 'chaise_hold'); need(/prises.*1 à 5/); type('n', 6, 'chaise_hold'); need(/prises/); type('n', 2, 'chaise_hold'); tap('kp-view');
      let h = viewKnees(); for (const re of [/Chaise : 3 × 30 s, 2 fois par jour/, /Tenues par jour<.*6 × 30 s/s, /Aucune séance ajoutée/, /mis de côté.*Hack squat/s]) assert.match(h, re); assert.doesNotMatch(h, /Quadriceps par semaine|data-kp="tol"|undefined/); tap('kp-ok', 'ok');
      same([plan().dose[0], sids().length, stored().plan.dose[0], last().to], [[want], 4, [want], 'Chaise 3 × 30 s, 2 fois par jour']); tap('kp-edit'); type('sec', 40, 'chaise_hold'); tap('kp-view'); tap('kp-ok', 'manual'); same([plan().dose[0][0].sec, last().why], [40, 'Critères manquants : première journée de prises. Chaise 3 × 30 s, 2 fois par jour → 3 × 40 s, 2 fois par jour.']);
      // Dose d'une version précédente, sans secondes ni prises : redemandée
      zero({ dose: { 0: [{ id: 'chaise_hold', s: 3 }] } }); db.rehab = stored(); same([plan().level, plan().dose], [0, {}]); assert.match(card(), /Règle ta dose.*data-a="kp-open"/s); assert.doesNotMatch(card(), /iso-add/); assert.doesNotMatch(viewKnees() + viewDash(), /undefined/);

      // Carte : même contenu à l'accueil et en haut d'une séance jambes, jamais ailleurs
      zero(); h = card(); for (const re of [/Isométrie du jour/, /Chaise.*Dos contre le mur/s, /3 × 30 s, 2 fois par jour/, /Repos repère : 2 min/, /Aucune prise faite sur 2/, /Douleur avant la première prise.*Marche.*data-iso="pre"[^>]* data-side="l"/s, /data-a="iso-add"[^>]*>Noter une prise</]) assert.match(h, re); assert.doesNotMatch(h, /data-side="r"|data-iso="peak"|iso-del|selected/);
      const work = sid => { ui.sid = sid; ui.open = null; ui.focus = false; return viewWork(); }; assert.ok(viewDash().includes(h) && work('mardi').includes(h)); assert.ok(!work('lundi').includes('Isométrie du jour')); ui.focus = true; assert.ok(!viewWork().includes('Isométrie du jour'), 'page exercice'); ui.sid = null;
      // Une note avant, une prise notée pendant la séance : la même à l'accueil. Seuil figé à la première
      pick('pre', 'l', 0); same(iso(), { pre: { ref: 'Marche', l: 0 }, takes: [] }); work('mardi'); tap('iso-add'); same(iso().takes, []); assert.match(card(), /<legend>Nouvelle prise<.*value="3".*value="30"/s); for (const [k, v] of [['s', 0], ['s', ''], ['sec', 601]]) { ui.iso = { day: T, s: 3, sec: 30 }; fill(k, v); tap('iso-save'); same(iso().takes, []); assert.ok(ui.err.iso); }
      ui.iso = { day: T, s: 3, sec: 30 }; fill('sec', 20); tap('iso-save'); same([ui.iso, iso().max, iso().takes.map(x => [x.id, x.s, x.sec, x.at > 0])], [null, 3, [['chaise_hold', 3, 20, true]]]); ui.sid = null; h = viewDash(); assert.match(h, /Prise 1 sur 2 faite/); assert.match(h, /data-iso="peak"[^>]* data-side="l"/); assert.doesNotMatch(h, /data-iso="pre"/);
      db.rehab.max = 5; tap('iso-add'); tap('iso-save'); same([iso().max, iso().takes.length], [3, 2]); assert.match(card(), /Prise 2 sur 2 faite/); same(migrate(JSON.parse(JSON.stringify(db)), DEFAULT_PROGRAM, T, LIBRARY).daily, db.daily);
      // Pic au-dessus du seuil du jour : signalé tout de suite, sur la carte et sur le rappel
      assert.strictEqual(viewPlanHome(), ''); pick('peak', 'l', 4); assert.match(card(), /Au-dessus de ton seuil \\(3\\/10\\)/); assert.match(viewPlanHome(), /Charge à revoir.*Aujourd&#39;hui, genou gauche à 4\\/10/s); pick('peak', 'l', ''); same('peak' in iso(), false);
      // Dernière prise retirée après confirmation ; la seule prise emporte le pic, la note avant reste
      yes = false; tap('iso-del', undefined, { day: T }); assert.match(asked, /3 × 30 s/); same(iso().takes.length, 2); yes = true; pick('peak', 'l', 2); tap('iso-del', undefined, { day: T }); same(iso().takes.length, 1); tap('iso-del', undefined, { day: T }); assert.match(asked, /pic/); same(iso(), { pre: { ref: 'Marche', l: 0 }, takes: [] }); db.rehab.max = 3;

      // Lendemain demandé avant la première prise, attaché à sa journée même en retard. Geste non refait : possible
      const D4 = addDays(T, -4); for (const [a, post] of [['knee-post', { ref: 'Escalier', l: 2 }], ['knee-skip', {}]]) { zero(); db.daily[D4] = { oiseau: true, iso: full({ pre: { ref: 'Escalier', l: 1 }, post: undefined }) }; h = card(); assert.ok(h.includes(frDate(D4))); assert.match(h, /À noter avant ta prochaine prise.*Même geste : <b>Escalier</s); assert.doesNotMatch(h, /iso-add|data-iso="pre"/); assert.ok(work('mardi').includes(h)); ui.sid = null;
        const real = document.querySelectorAll; document.querySelectorAll = q => (q.includes(D4) ? [{ value: '2', dataset: { side: 'l' } }] : []); tap(a, undefined, { k: D4 }); document.querySelectorAll = real; const { at, ...got } = iso(D4).post; same([got, at > Date.now() - 1e4, T in db.daily, db.daily[D4].oiseau], [post, true, false, true]); assert.match(card(), /iso-add/); }
      // En pause ou à un autre niveau : aucune prise à noter, mais un lendemain encore attendu reste demandé
      for (const pause of ['aside', 'orig']) { zero({ pause }); assert.strictEqual(card(), ''); db.daily[Y] = { iso: full({ post: undefined }) }; assert.match(card(), /knee-post/); assert.doesNotMatch(card(), /iso-add|prochaine prise/); assert.ok(viewDash().includes(card())); db.daily[Y].iso = full(); assert.strictEqual(card(), ''); }
      zero({ level: 1, dose: { 1: [{ id: 'gobletsquat', s: 3 }] } }); assert.strictEqual(card(), ''); db.daily[Y] = { iso: full({ post: undefined }) }; assert.match(card(), /knee-post/); assert.doesNotMatch(card(), /iso-add|prochaine prise/); db.daily[Y].iso = full(); assert.strictEqual(card(), '');

      // Séance jambes au niveau 0 : aucune note avant ni lendemain, exercices de côté, puis charge à retrouver au niveau 1
      zero(); db.profile.start = addDays(wk(), -21); applyProgram(); assert.doesNotMatch(work('mardi'), /Tes genoux avant la séance/); const log = logFor(wk(), 'mardi'); beginLog(log); assert.doesNotMatch(work('mardi'), /Tes genoux avant la séance/); same([log.knees.iso, log.knees.adj.hack], [true, { off: true }]);
      setSessionDone(log, true, T); log.knees.end = Date.now() - 30 * 3600e3; assert.strictEqual(viewKneeCard(), ''); ui.sid = null; assert.doesNotMatch(viewKneeStats(), /Adaptée/);

      // Au but : carte du niveau, rappel, test, puis niveau 1. Lendemain manquant : la carte du jour le demande, pas de second rappel
      zero(); db.daily[Y] = { iso: full({ post: undefined }) }; assert.strictEqual(viewPlanHome(), ''); assert.match(viewKnees(), /Bilan incomplet.*Genou gauche le lendemain/s); tap('kp-level', '1'); put('ex', '', 'gobletsquat'); type('s', 2, 'gobletsquat'); put('slots', 2); knee('l', 1); tap('kp-view'); assert.match(viewKnees(), /Critères manquants.*Genou gauche le lendemain/s); tap('kp-cancel');
      db.daily[Y].iso = full(); assert.match(viewPlanHome(), /Progression possible/); assert.match(viewKnees(), /À vérifier au test.*Test du genou gauche.*data-a="kp-level" data-v="1">Faire le test du niveau 1<.*Garder les réglages actuels/s); tap('kp-level', '1'); knee('l', 1); put('ex', '', 'gobletsquat'); type('s', 2, 'gobletsquat'); put('slots', 2); tap('kp-view'); assert.doesNotMatch(viewKnees(), /Critères manquants/); tap('kp-ok', 'ok'); same([plan().level, last().manual, plan().dose[0]], [1, undefined, [want]]);
      // Interruption : prises comptées, reprise à confirmer
      zero({ at: addDays(T, -20), stepAt: addDays(T, -20) }); db.daily[addDays(T, -15)] = { iso: full() }; assert.match(viewPlanHome(), /Reprise à réévaluer.*15 jours sans prise/s); tap('kp-resume'); assert.doesNotMatch(viewPlanHome(), /Reprise/);
      // Progrès : la journée a sa ligne, ses noms sont échappés
      zero(); db.daily[Y] = { iso: full({ pre: { ref: '<b>x', l: 1 }, post: undefined }) }; h = viewKneeStats(); assert.match(h, new RegExp('data-a="knee-edit" data-k="' + Y + '".*Isométrie', 's')); assert.ok(!(h + card()).includes('<b>x')); ui.kneeM = 'ex'; assert.match(viewKneeStats(), /Chaise/); ui.kneeM = undefined;

      // Jour changé pendant que la carte est ouverte : tout reste à la journée affichée. tag = data-* du champ ou du bouton dessiné
      const Real = Date, N = addDays(T, 1), clock = t => { const ms = Real.parse(t); Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(ms); } static now() { return ms; } }; };
      const tag = (html, key) => Object.fromEntries([...(html.match(new RegExp('<[^>]*' + key + '[^>]*>')) || [''])[0].matchAll(/data-([a-z]+)="([^"]*)"/g)].map(m => [m[1], m[2]])), hit = (html, a) => tap(a, undefined, tag(html, 'data-a="' + a + '"')), open = o => { zero({ at: addDays(T, -8), stepAt: addDays(T, -8) }); db.daily[T] = { iso: full({ post: undefined, ...o }) }; return card(); };
      try {
        h = open(); clock(N + 'T00:05:00'); on.change({ target: { dataset: tag(h, 'data-iso="peak"'), value: '9' } }); same([iso(T).peak.l, N in db.daily], [9, false]); assert.match(card(), /knee-post/); iso(T).post = { ref: 'Marche', l: 1, at: 9 }; assert.strictEqual(planNow().state, 'review');
        Date = Real; h = open(); clock(N + 'T00:05:00'); hit(h, 'iso-del'); same([iso(T).takes.length, N in db.daily], [1, false]); hit(h, 'iso-del'); same([iso(T).takes, N in db.daily], [[], false]); hit(h, 'iso-del'); same(iso(T).takes, [], 'plus rien à retirer : aucune erreur');
        // Formulaire ouvert avant minuit : sa prise va à la veille, puis la question de la veille
        Date = Real; open(); tap('iso-add'); assert.match(card(), /Nouvelle prise/); clock(N + 'T00:05:00'); tap('iso-save'); same([iso(T).takes.length, N in db.daily, ui.iso], [3, false, null]); assert.match(card(), /knee-post/);
        // Bouton touché après minuit : la veille d'abord, puis le formulaire du nouveau jour
        Date = Real; h = open(); clock(N + 'T00:05:00'); hit(h, 'iso-add'); assert.match(card(), /knee-post/); assert.doesNotMatch(card(), /Nouvelle prise/); tap('knee-skip', undefined, { k: T }); assert.match(card(), /Nouvelle prise/); tap('iso-save'); same([iso(T).takes.length, iso(N).takes.length], [2, 1]);
        // Formulaire de la veille : jamais montré dans la carte du jour
        Date = Real; zero(); tap('iso-add'); clock(N + 'T00:05:00'); assert.doesNotMatch(card(), /Nouvelle prise/);
        // Appli rouverte un autre jour : écran redessiné, sauf saisie en cours, sans programme ou ailleurs
        const drawn = o => { Date = Real; zero(); Object.assign(ui, { tab: 'dash', drawn: T, ...o }); delete document.activeElement; document.hidden = false; clock((o?.same ? T : N) + 'T09:00:00'); let n = 0; const was = render; render = () => { n++; }; tick = keepAwake = stopScan = () => {}; try { o?.also?.(); on.visibilitychange(); } finally { render = was; } return n; };
        same([drawn(), drawn({ tab: 'work', focus: false }), drawn({ same: true }), drawn({ tab: 'stats' }), drawn({ tab: 'work', focus: true }), drawn({ also: () => { ui.iso = { day: T, s: 3, sec: 30 }; } }), drawn({ also: () => { document.activeElement = { matches: () => true }; } }), drawn({ also: () => { document.hidden = true; } }), drawn({ also: () => { delete db.rehab.plan; } })], [1, 1, 0, 0, 0, 0, 0, 0, 0]);
      } finally { Date = Real; delete document.activeElement; document.hidden = false; Object.assign(ui, { tab: 'prof', focus: false, iso: null }); }

      // Une seule réponse sur deux genoux : le genou manquant se complète, comme aux autres niveaux
      zero({ sides: 'b' }); const two = { pre: { ref: 'Marche', l: 1, r: 1 }, peak: { l: 2, r: 1 } }; db.daily[Y] = { iso: full({ ...two, post: { ref: 'Marche', l: 1, at: 9 } }) }; for (const x of [viewPlanHome(), viewKnees()]) assert.match(x, new RegExp('Genou droit le lendemain.*data-a="knee-edit" data-k="' + Y + '">Compléter le relevé', 's')); assert.match(card(), /iso-add/);

      // Niveau 1 juste après : une mauvaise note du lendemain compte jusqu'à la première séance terminée, dans la carte et dans l'exercice
      const one = { level: 1, at: T, stepAt: T, dose: { 1: [{ id: 'gobletsquat', s: 3 }] } }, goblet = () => { const s = P.sessions.find(x => x.id === 'mardi'); return hintFor(exsOf(s, { ex: {} }).find(e => e.id === 'gobletsquat'), 'mardi'); };
      zero(one); db.daily[Y] = { iso: full({ post: { ref: 'Marche', l: 8, at: 9 } }) }; assert.match(viewPlanHome(), /Charge à revoir.*Isométrie, genou gauche de 1 à 8\\/10/s); same(goblet().knee.state, 'review'); assert.match(goblet().knee.text, /^Isométrie, genou gauche de 1 à 8/); session(0, 0); assert.doesNotMatch(viewPlanHome(), /Isométrie, /); assert.notStrictEqual(goblet().knee.state, 'review');
      // Retour rapide 1, 0, 1 sans séance jambes : charge à retrouver, l'ancienne en information
      const quick = daily => { zero(one); session(6, 0); if (daily) db.daily[addDays(T, -3)] = { iso: full() }; return goblet(); }; same(quick(false).kg, 20); same(quick(true).kg, null); assert.match(quick(true).text, /^Charge à trouver.*Avant l'adaptation : 20 kg/);

      // Exercice mal toléré : déconseillé dans la liste. Coches jusqu'à la dose seulement
      zero(); db.daily[Y] = { iso: full({ peak: { l: 9 } }) }; tap('kp-edit'); assert.match(viewKnees(), /Déconseillés.*Chaise<.*Mal toléré/s); ui.kp = null; zero(); db.daily[T] = { iso: full({ post: undefined, takes: [1, 2, 3, 4].map(at => ({ at, id: 'chaise_hold', s: 3, sec: 30 })) }) }; h = card(); assert.match(h, /4 prises faites, 2 prévues/); same(h.match(/✓/g).length, 2);

      // Fenêtre de correction : lendemain masqué tant qu'il n'est pas arrivé, et suppression sans fermer la question
      const box = k => { const parts = {}, d = { setAttribute() {}, querySelector: q => parts[q] ||= {}, querySelectorAll: () => [], close() {}, remove() {}, showModal() {} }; document.createElement = () => d; document.body = { appendChild() {} }; editKnees(k); return { html: d.innerHTML, del: () => parts['[data-del]'].onclick(), save: () => parts.form.onsubmit({ preventDefault() {} }) }; };
      zero(); db.daily[T] = { iso: full({ post: undefined }) }; let w = box(T); assert.doesNotMatch(w.html, /data-block="post"/); assert.match(w.html, /demandée plus tard/); w.save(); same(iso(T).post, undefined); w.del(); same([iso(T).post, iso(T).peak, iso(T).takes.length], [undefined, undefined, 2]);
      db.daily = { [Y]: { iso: full({ post: undefined }) } }; w = box(Y); assert.match(w.html, /data-block="post"/); w.del(); assert.ok(iso(Y).post.at > 9);
      const fresh = (h, o) => { zero(one); const l = session(1, 0, { post: undefined, end: Date.now() - h * 3600e3 }), k = Object.keys(db.logs)[0]; o?.(); const w = box(k), shown = /data-block="post"/.test(w.html); w.del(); return [shown, !!db.logs[k].knees.post]; }; same([fresh(5), fresh(25), fresh(5, () => { db.rehab.plan.on = false; }), fresh(5, () => { delete db.rehab.plan; })], [[false, false], [true, true], [true, true], [true, true]], 'suivi libre : comme avant'); }
  }`, ctx);

  // Guide de tempo : vrai rendu de la page, fenêtre et heure factices. Données fictives
  vm.runInContext(['render', 'tick'].map(f => rest.match(new RegExp('function ' + f + '\\(\\) \\{[^]*?\\n\\}'))[0]).join('\n') + `
  {
    let now = 0, timer = null, focus = '', heard = [], dlg = null, made = 0;
    const same = (a, b, ...m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), ...m), click = (a, o) => on.click({ target: { closest: () => ({ dataset: { a, ...o } }) } });
    const node = (name, o) => ({ textContent: '', hidden: true, style: {}, focus() { focus = name; }, animate: () => ({}), ...o }), cls = { toggle() {}, contains: () => false };
    const page = { '#view': node(), '#rest': node(), '#isoDay': node(), '#err-iso': node(), '[data-a="tempo"]': node('tempo'), '[data-a="iso-guide"]': node('iso-guide'), '.set-row.cur [data-in="reps"]': node('reps', { placeholder: '10-12' }) };
    Object.assign(globalThis, { performance: { now: () => now }, setInterval: f => { timer = f; return 7; }, clearInterval: n => { if (n === 7) timer = null; }, history: { pushState() {}, go() {} }, keepAwake() {}, keepFocus() {}, showErr() {}, startRest() {}, confirm: () => true, beep: (hz = 880) => { heard.push(hz); } });
    Object.assign(document, { visibilityState: 'visible', querySelector: q => page[q] || null, querySelectorAll: () => [], body: { appendChild() {}, classList: cls },
      createElement: () => { const parts = {}; made++; return dlg = { open: false, setAttribute() {}, remove() {}, querySelector: q => parts[q] ||= node(q), showModal() { this.open = true; }, close() { if (this.open) { this.open = false; this.onclose(); } } }; } });
    const at = s => { now = s * 1000; timer?.(); return ['.g-word', '.g-left', '[role=status]'].map(q => String(dlg.querySelector(q).textContent)); }, press = q => dlg.querySelector(q).onclick(), closed = why => same([dlg.open, !!timer, awake()], [false, false, false], why);
    // Séance du mardi au niveau voulu, page d'un exercice ouverte
    const go = (o, open) => { db = blank(); db.profile = { prenom: 'Test', sexe: 'h', taille: 175, start: addDays(wk(), -21), trackedZones: [] }; db.program = JSON.parse(JSON.stringify(DEFAULT_PROGRAM)); db.program.sessions.find(s => s.id === 'mardi').ex.forEach(e => { e.tempo = '2/0/1/0'; });
      if (o) db.rehab = { on: true, ref: 'Marche', max: 3, ids: ['presse', 'legext', 'hack', 'split'], phase: 0, phases: [{ n: 'A', adj: {} }], plan: { on: true, level: 1, step: 0, at: today(), stepAt: today(), sides: 'b', slots: 2, jumps: 1, delay: 2, dose: { 0: [{ id: 'chaise_hold', s: 2, sec: 20, n: 2 }], 1: [{ id: 'gobletsquat', s: 2 }], 2: [{ id: 'squat', s: 3 }], 3: [{ id: 'snapdown', s: 3 }] }, ...o } };
      applyProgram(); Object.assign(ui, { tab: 'work', sid: 'mardi', focus: true, open, rest: null, hold: null, iso: null, pe: null, gen: null, kp: null, mute: false, err: {}, watch: null }); ac = { state: 'running' }; heard = []; now = 0; return viewFocus(); };
    const tempo = ex => { now = 0; click('tempo', { ex }); return dlg; }, has = html => (html.match(/data-a="tempo"/g) || []).length;

    // Bouton : exercice du plan au tempo lisible, séance non terminée
    same([has(go(null, 'presse')), has(go({}, 'mollets')), has(go({}, 'gobletsquat')), has(go({ level: 2 }, 'squat')), has(go({ level: 3 }, 'snapdown'))], [0, 0, 1, 1, 0]);
    { const st = LIBRARY.KNEE_PLAN.levels[1].steps[0], keep = st.tempo; st.tempo = 'lent'; same(has(go({}, 'gobletsquat')), 0, 'tempo illisible'); st.tempo = keep; }
    go({}, 'gobletsquat'); { const log = logFor(wk(), 'mardi'); beginLog(log); same(has(viewFocus()), 1, 'séance commencée'); log.done = true; assert.match(viewFocus(), /Goblet squat/); same(has(viewFocus()), 0, 'séance terminée'); same(made, 0); }

    // Dix répétitions en 50 s après 3 s, sons distincts, rien d'enregistré. Repos et chronomètre coupés
    go({}, 'gobletsquat'); viewFocus(); ui.rest = { end: Date.now() + 6e4, total: 60 }; ui.hold = { ex: 'mollets', i: 0, start: Date.now(), sid: 'mardi' }; const depth = levels().length; tempo('gobletsquat'); same([ui.rest, ui.hold, dlg.open, awake(), levels().length - depth], [null, null, true, true, 1]);
    for (const re of [/Goblet squat/, /Tempo 2\\/1\\/2\\/0 · 10-12 reps/, /Fini, noter mes reps/, /Arrêter/]) assert.match(dlg.innerHTML, re); assert.doesNotMatch(dlg.innerHTML, /name="delay"|Série suivante/);
    const before = JSON.stringify(db); same([at(0), at(2.9)], [['Prépare-toi', '3', 'Départ dans un instant'], ['Prépare-toi', '1', 'Départ dans un instant']]); same(heard, []);
    same([at(3), at(5), at(6), at(8)], [['Descends', '2', 'Répétition 1'], ['Tiens', '1', 'Répétition 1'], ['Monte', '2', 'Répétition 1'], ['Descends', '2', 'Répétition 2']]); same([heard.length, new Set(heard).size, heard[0] < heard[1] && heard[1] < heard[2]], [4, 3, true]);
    same([at(52.9)[2], at(53)[2]], ['Répétition 10', 'Répétition 11']); heard = []; same([at(503)[2], heard.length], ['Répétition 101', 1], 'retour après une longue absence : un seul son');
    press('.g-end'); closed('terminer'); same([focus, JSON.stringify(db) === before], ['reps', true]); tempo('gobletsquat'); press('.g-stop'); closed('arrêter'); same([focus, JSON.stringify(db) === before], ['tempo', true]);
    // Sans son : coupé par l'utilisateur, ou refusé par le navigateur
    tempo('gobletsquat'); heard = []; dlg.querySelector('[name=sound]').onchange({ target: { checked: false } }); same([at(3)[0], heard, ui.mute], ['Descends', [], true]); assert.ok(!JSON.stringify(db).includes('mute')); dlg.close(); ui.mute = false; for (const x of [null, { state: 'suspended' }]) { ac = x; tempo('gobletsquat'); same([at(3)[0], heard], ['Descends', []]); dlg.close(); }
    // Une seule fenêtre ; série validée, page quittée, séance annulée ou terminée : fermée
    go({}, 'gobletsquat'); tempo('gobletsquat'); const first = dlg; tempo('gobletsquat'); same([first.open, dlg.open, typeof timer], [false, true, 'function']);
    logFor(wk(), 'mardi').ex.gobletsquat = [{ kg: 20, reps: 12 }]; toggleSet('gobletsquat', 0); same(db.logs[wk() + '|mardi'].ex.gobletsquat[0].done, true); closed('série validée');
    for (const a of ['back', 'finish', 'cancel-session']) { showSessionEnd = () => render(); tempo('gobletsquat'); same(dlg.open, true); click(a); closed(a); Object.assign(ui, { focus: true, open: 'gobletsquat' }); logFor(wk(), 'mardi').done = false; }

    // Tempo X : enchaîne seul après le délai réglé ici, de 1 à 4 s
    go({ level: 2, step: 1 }, 'squat'); tempo('squat'); assert.match(dlg.innerHTML, /name="delay".*value="2" selected/s); assert.match(dlg.innerHTML, /durée imposée/); same([at(6), at(8)], [['Monte vite', '2', 'Répétition 1'], ['Descends', '2', 'Répétition 2']]);
    const delay = v => dlg.querySelector('[name=delay]').onchange({ target: { value: v } }); for (const bad of ['0', '5', '2.5', '']) { delay(bad); same(db.rehab.plan.delay, 2); }
    delay('4'); same([db.rehab.plan.delay, at(8)[0]], [4, 'Prépare-toi'], 'réglage changé : nouveau départ'); same([at(14), at(18)[2]], [['Monte vite', '4', 'Répétition 1'], 'Répétition 2']); assert.ok(migrate(JSON.parse(JSON.stringify(db)), DEFAULT_PROGRAM, today(), LIBRARY).rehab.plan.delay === 4); dlg.close();
    // Programme arrêté pendant la séance : le guide reste, le délai ne vaut que pour lui
    beginLog(logFor(wk(), 'mardi')); delete db.rehab.plan; assert.strictEqual(has(viewFocus()), 1); tempo('squat'); delay('3'); same([at(6)[1], 'plan' in db.rehab], ['3', false]); dlg.close();

    // Compte à rebours du niveau 0 : valeurs tapées, séries une par une, rien d'enregistré
    go({ level: 0 }); Object.assign(ui, { tab: 'dash', sid: null, focus: false }); click('iso-add'); assert.match(viewIso(), /data-a="iso-guide"[^>]*>Compte à rebours</); const n = made;
    for (const v of [{ s: 6 }, { s: 0 }, { sec: 4 }, { sec: 121 }, { sec: undefined }]) { ui.iso = { day: today(), s: 2, sec: 20, ...v }; click('iso-guide'); assert.match(ui.err.iso, /compte à rebours/); same(made, n); }
    ui.iso = { day: today(), s: 2, sec: 20 }; const was = JSON.stringify([db, ui.iso]); click('iso-guide'); same([made, awake(), ui.err.iso], [n + 1, true, '']); assert.match(dlg.innerHTML, /Chaise.*2 × 20 s.*g-next" hidden/s); assert.match(dlg.innerHTML, /Fermer/); assert.doesNotMatch(dlg.innerHTML, /Terminer la série|name="delay"/); const next = dlg.querySelector('.g-next'); heard = [];
    same([at(1), next.hidden], [['Prépare-toi', '2', 'Série 1 sur 2, départ dans un instant'], true]); same([at(3), at(22.5)], [['Tiens', '20', 'Série 1 sur 2'], ['Tiens', '1', 'Série 1 sur 2']]); same([at(23), next.hidden, focus, heard.length], [['Terminé', '✓', 'Série 1 sur 2 terminée'], false, '.g-next', 2]); same([at(90)[0], heard.length], ['Terminé', 2]);
    press('.g-next'); same([at(90), next.hidden, focus], [['Prépare-toi', '3', 'Série 2 sur 2, départ dans un instant'], true, '.g-stop']); same([at(113)[2], next.hidden], ['Série 2 sur 2 terminée', true]); press('.g-stop'); closed('fermer'); same([focus, JSON.stringify([db, ui.iso]) === was], ['iso-guide', true]);

    // Carte restée ouverte après minuit : son jour est écrit
    ui.drawn = today(); tick(); same(page['#isoDay'].textContent, ''); ui.drawn = '2026-12-27'; tick(); same(page['#isoDay'].textContent, 'Prises du 27 décembre'); assert.match(viewIso(), /id="isoDay"/);
  }`, ctx);
}

// Rééducation genou : tolérance constatée et séries de quadriceps faites. Séances fictives
{
  const sets = (n, o) => Array.from({ length: n }, () => ({ kg: 20, reps: 10, done: true, ...o }));
  // Séance du jour j : ex = pics notés par exercice, o = reste du journal
  const log = (j, ex, o, knees) => ['2027-01-' + j + '|a', { done: true, start: Date.parse('2027-01-' + j), ex: Object.fromEntries(Object.keys(ex).map(id => [id, sets(2)])), knees: { adj: Object.fromEntries(Object.keys(ex).map(id => [id, {}])), ex, end: Date.parse('2027-01-' + j), ...knees }, ...o }];
  const seen = (sides, ...l) => L.kneeSeen(Object.fromEntries(l), kneeRehab(sides && { plan: { sides } })), calm = { l: 1, r: 0 }, sore = { l: 1, r: 9 };
  assert.deepStrictEqual(seen('b', log(10, { hack: calm, presse: sore })), { hack: 'ok', presse: 'bad' });
  assert.deepStrictEqual([seen('b', log(10, { hack: calm }), log(17, { hack: sore })), seen('b', log(17, { hack: calm }), log(10, { hack: sore }))], [{ hack: 'bad' }, { hack: 'ok' }], 'la dernière séance notée');
  assert.deepStrictEqual([seen('l', log(10, { hack: { l: 2 } })), seen('l', log(10, { hack: sore })), seen('b', log(10, { hack: { l: 2 } })), seen(undefined, log(10, { hack: { l: 2 } }))], [{ hack: 'ok' }, { hack: 'ok' }, {}, {}], 'genoux suivis seulement, les deux sans plan');
  assert.deepStrictEqual(seen('b', log(10, { hack: calm }), log(17, { hack: { l: 2 } })), { hack: 'ok' }, 'note incomplète : séance précédente'); assert.deepStrictEqual(seen('b', log(10, { hack: calm }), log(17, { hack: { l: 9 } })), { hack: 'bad' }, 'douleur connue : jamais effacée par une note absente');
  assert.deepStrictEqual(seen('b', log(10, { hack: calm }, { ex: { hack: sets(1, { stop: true, why: 'pain' }) } })), { hack: 'bad' }, 'arrêt pour douleur');
  assert.deepStrictEqual(seen('b', log(10, { hack: calm }, { done: false })), {}, 'séance non terminée'); assert.deepStrictEqual(seen('b', log(10, { hack: { l: 4, r: 4 } }, {}, { plan: { max: 5 } })), { hack: 'ok' }, 'seuil de ce jour-là');
  assert.deepStrictEqual(seen('b', log(10, { hack: calm }, { swap: { hack: 'fentes' } })), { fentes: 'ok' }, 'variante du jour'); assert.deepStrictEqual(seen('b', log(10, { hack: calm }, {}, { adj: { hack: { hold: true, s: 3, r: [30, 30] } } })), {}, 'tenue : ne dit rien du mouvement');
  assert.deepStrictEqual([L.kneeSeen({}, undefined), L.kneeSeen({ '2027-01-04|a': { done: true, ex: {} } }, undefined)], [{}, {}]);

  // Séries de quadriceps faites : muscle principal, ni sauts, ni secondes, séances de cette semaine seulement
  const active = L.getProgram(), ex = (id, m, o) => ({ id, n: id, s: 3, r: [8, 12], muscles: m, ...o }); L.setProgram({ ...DEF, sessions: [{ id: 'a', ex: [ex('perso', { quadriceps: 1 }), ex('gainage', { quadriceps: 1 }, { unit: 's' }), ex('pecfly', { pecs: 1 }), ex('split', { fessiers: 1, quadriceps: 0.5 })] }] });
  const done = (o, key = '2027-01-04') => L.quadsDone({ [key + '|a']: { ex: o } }, '2027-01-04', { parti: { n: 'Parti', muscles: { quadriceps: 1 } } }, LIB);
  assert.strictEqual(done({ perso: [...sets(3), { kg: 20 }], pecfly: sets(3), split: sets(2), gainage: sets(2) }), 3); assert.strictEqual(done({ hack: sets(2), gobletsquat: sets(2), parti: sets(1) }), 5, 'hors du programme : catalogue, puis anciens exercices');
  assert.strictEqual(done({ snapdown: sets(3), chaise_hold: sets(3), legext_hold: sets(1), hack: sets(1) }), 1); assert.strictEqual(done({ pecfly: sets(3) }), 0, 'semaine connue sans quadriceps');
  for (const v of [done({}), done({ perso: [{ kg: 20, reps: 5 }] }), done({ perso: sets(3) }, '2026-12-28')]) assert.strictEqual(v, null, 'semaine vide : volume inconnu'); assert.strictEqual(L.quadsDone({ '2027-01-04|x': { ex: { libre: sets(2) }, recorded: { ex: [ex('libre', { quadriceps: 1 })] } } }, '2027-01-04', {}, LIB), 2, 'séance gardée avec son journal');
  L.setProgram(active);
}

// Rééducation genou : liste à part du catalogue, choix des exercices et format programme
{
const KP = LIB.KNEE_PLAN, best = (lv, o) => L.planChoices(lv, LIB, { tags: [], refused: [], seen: {}, ...o }).filter(c => c.group === 'best').map(c => c.id);
assert.deepStrictEqual(best(1), [], 'sans réponse : liste neutre');
assert.deepStrictEqual(best(1, { tags: ['femurs_longs'] }), ['gobletcale', 'legext', 'presse', 'hack']);
assert.deepStrictEqual(best(2, { tags: ['ant_lombaire'] }), ['hack', 'presse', 'legext']);
assert.strictEqual(L.planChoices(2, LIB, { tags: ['femurs_longs'], refused: [], seen: {} }).find(c => c.id === 'squat').group, 'out');
assert.strictEqual(L.planChoices(1, LIB, { tags: [], refused: ['hack'], seen: {} }).find(c => c.id === 'hack').group, 'hidden');
assert.strictEqual(L.planChoices(1, LIB, { tags: [], refused: [], seen: { fentes: 'ok' } })[0].id, 'fentes', 'tolérance connue en premier');
const g = L.planEx('gobletsquat', LIB, { level: 1, step: 1, s: 2 });
assert.deepStrictEqual([g.s, g.r, g.tempo, g.rehab], [2, [10, 12], '2/1/2/0', { s: 2, r: [10, 12] }]);
assert.strictEqual(L.planEx('squat', LIB, { level: 2, step: 0, s: 3 }).rehab.rir, 2);
for (const lv of KP.levels) for (const id of lv.ids) assert.ok(L.planEx(id, LIB, { level: KP.levels.indexOf(lv), step: 0, s: 2 }).n, id);

assert.ok(Object.keys(KP.ex).length && KP.ex.every(e => !cat[e.id]), 'rien de nouveau dans CATALOGUE');
assert.strictEqual(L.planEx('inconnu', LIB, { level: 0, step: 0, s: 2 }), null);
const h = L.planEx('chaise_hold', LIB, { level: 0, step: 0, s: 3 });
assert.deepStrictEqual([h.unit, h.r, h.iso, h.plan, 'rir' in h.rehab], ['s', [10, 60], true, true, false]);
const d = L.planEx('squat', LIB, { level: 2, step: 3, s: 3 });
assert.strictEqual(d.note, cat.squat.cue + ' · Rebond contrôlé en bas', 'consigne simple, sans morphologie');
assert.deepStrictEqual([d.tempo, d.big, d.ranges], ['2/0/X/0', true, undefined]);
const j = L.planEx('snapdown', LIB, { level: 3, step: 0, s: 3 });
assert.deepStrictEqual([j.jump, j.noFail, j.tempo, j.muscles.fessiers], [true, true, undefined, 0.5]);

// Guide de tempo : phases, puis calcul depuis le seul temps écoulé
const T = L.tempoSteps('2/1/2/0', 2);
assert.deepStrictEqual(T.map(x => [x.k, x.sec]), [['down', 2], ['hold', 1], ['up', 2]]);
assert.deepStrictEqual([L.guideAt(T, 0).rep, L.guideAt(T, 49.9).rep, L.guideAt(T, 50).rep], [1, 10, 11], '10 répétitions = 50 s');
assert.deepStrictEqual(L.guideAt(L.tempoSteps('2/0/X/0', 3), 2.5), { rep: 1, k: 'up', left: 3, fast: true });
assert.deepStrictEqual(L.tempoSteps('2/1/X/0', 4), [{ k: 'down', sec: 2 }, { k: 'hold', sec: 1 }, { k: 'up', sec: 4, fast: true }]);
assert.deepStrictEqual([0, 1.99, 2, 3, 4.99, 5].map(t => { const g = L.guideAt(T, t); return [g.rep, g.k, g.left, g.fast]; }), [[1, 'down', 2, false], [1, 'down', 1, false], [1, 'hold', 1, false], [1, 'up', 2, false], [1, 'up', 1, false], [2, 'down', 2, false]], 'changement de phase à la seconde juste');
assert.deepStrictEqual(L.guideAt(L.tempoSteps('2/0/2/1', 2), 4.2), { rep: 1, k: 'top', left: 1, fast: false }, 'tenue en haut');
assert.deepStrictEqual(L.guideAt(T, 3601.5), { rep: 721, k: 'down', left: 1, fast: false }, 'une heure en arrière-plan');
for (const bad of [undefined, null, '', 'lent', '2/1/2', '2/1/2/0/1', 'X/1/2/0', '2/1/2,5/0', '-2/1/2/0', '0/0/0/0']) assert.deepStrictEqual(L.tempoSteps(bad, 2), [], 'illisible : ' + bad);
for (const lv of KP.levels) for (const st of lv.steps) assert.strictEqual(L.tempoSteps(st.tempo, 2).length > 0, !!st.tempo, 'tempo du plan lisible : ' + st.id);

const all = (lv, o) => L.planChoices(lv, LIB, { tags: [], refused: [], seen: {}, ...o }), one = (lv, id, o) => all(lv, o).find(c => c.id === id);
assert.deepStrictEqual(one(1, 'gobletsquat', { equipment: [] }), { id: 'gobletsquat', n: 'Goblet squat', group: 'hidden', why: 'Matériel absent' });
assert.strictEqual(one(1, 'hack', { refused: ['hack'] }).why, 'Exercice refusé');
assert.deepStrictEqual([one(1, 'fentes', { seen: { fentes: 'bad' } }).group, one(1, 'fentes', { seen: { fentes: 'bad' } }).why], ['out', 'Mal toléré à la dernière séance']);
assert.strictEqual(one(2, 'squat', { tags: ['femurs_longs'] }).why, LIB.MORPHO.labels.femurs_longs);
assert.strictEqual(one(1, 'presse', { seen: { presse: 'ok' } }).why, 'Bien toléré jusqu\'ici');
assert.strictEqual(one(2, 'legext').why, 'Si retenue avec ton professionnel de santé');
assert.deepStrictEqual(best(1, { tags: ['ant_lombaire', 'femurs_longs'] }), ['legext', 'presse', 'hack', 'gobletcale'], 'favorisés par deux réponses d\'abord');
assert.deepStrictEqual(all(1, { refused: ['hack'], seen: { solext: 'ok', fentes: 'bad' }, tags: ['ant_lombaire'] }).map(c => c.group), ['seen', 'best', 'best', 'ok', 'ok', 'ok', 'out', 'hidden']);
assert.deepStrictEqual(best(0, { tags: ['femurs_longs'] }).concat(best(3, { tags: ['femurs_longs'] })), []);
}

// Rééducation genou : niveau posé dans la séance, sans toucher au programme. Séances et doses fictives
{
  const ex = (id, o) => ({ id, n: 'Programme ' + id, s: 3, r: [8, 12], rest: 90, inc: 5, muscles: { quadriceps: 1 }, joints: ['genoux'], ...o });
  const db = { program: { sessions: [
    { id: 'a', ex: [ex('hack'), ex('legext'), ex('legcurlassis')] }, { id: 'b', ex: [ex('presse')] }, { id: 'c', ex: [ex('mollets'), ex('hack')] }, { id: 'haut', ex: [ex('pecfly')] },
    { id: 'pair', ex: [ex('mollets', { pair: true, pairRest: 60 }), ex('hack')] }, { id: 'pair2', ex: [ex('hack', { pair: true }), ex('mollets'), ex('crunch', { pair: true }), ex('triceps')] }] } };
  const before = JSON.stringify(db.program), ses = id => db.program.sessions.find(s => s.id === id);
  const plan = o => ({ on: true, level: 1, step: 0, at: '2027-01-04', stepAt: '2027-01-04', sides: 'l', slots: 2, jumps: 1, delay: 2, dose: { 1: [{ id: 'gobletsquat', s: 2 }, { id: 'legext', s: 2 }] }, ...o });
  const R = (o, r) => kneeRehab({ ids: ['hack', 'legext', 'presse'], plan: plan(o), ...r });
  const on = (sid, o, log = { ex: {} }, sids = [sid]) => L.kneeExs(ses(sid), log, R(o), LIB, [], sids), rows = list => list.map(e => [e.id, e.rehab?.off ? 0 : e.s]);

  // Place des exercices : ceux du niveau au rang du premier exercice remplacé, une seule ligne par exercice
  assert.deepStrictEqual(on('a').map(e => [e.id, e.rehab?.off ? 0 : e.s]), [['gobletsquat', 2], ['legext', 2], ['hack', 0], ['legcurlassis', 3]]);
  assert.strictEqual(on('a').filter(e => e.id === 'legext').length, 1, 'aucun doublon');
  assert.deepStrictEqual(rows(on('c')), [['mollets', 3], ['gobletsquat', 2], ['legext', 2], ['hack', 0]]);
  assert.strictEqual(on('a').at(-1), ses('a').ex[2], 'exercice non suivi : même objet');
  assert.ok(!on('pair').some(e => e.pair), 'superset défait quand son partenaire est remplacé');
  assert.ok(!on('pair').some(e => e.pairRest));
  assert.deepStrictEqual(on('pair2').map(e => [e.id, !!e.pair]), [['gobletsquat', false], ['legext', false], ['hack', false], ['mollets', false], ['crunch', true], ['triceps', false]], 'superset sans exercice suivi : gardé');
  const g = on('a')[0];
  assert.deepStrictEqual([g.plan, g.level, g.step, g.r, g.tempo, g.rehab], [true, 1, 0, [12, 15], '2/1/2/0', { s: 2, r: [12, 15] }]);
  // Variantes du jour : sans effet sur un exercice remplacé, jamais en double avec un exercice du niveau
  assert.deepStrictEqual(rows(on('a', {}, { ex: {}, swap: { hack: 'legext', legcurlassis: 'legcurlallonge' } })), [['gobletsquat', 2], ['legext', 2], ['hack', 0], ['legcurlallonge', 3]]);
  assert.deepStrictEqual(rows(on('a', { dose: { 1: [{ id: 'fentes', s: 2 }] } }, { ex: {}, swap: { legcurlassis: 'fentes' } })), [['fentes', 2], ['hack', 0], ['legext', 0]]);

  // Séances du plan : les premières avec un exercice suivi. Les autres restent au programme, suivies sans adaptation, sauf en pause « de côté »
  assert.deepStrictEqual([1, 2, 3].map(slots => L.kneeSids(db.program, R({ slots }))), [['a'], ['a', 'b'], ['a', 'b', 'c']]);
  assert.deepStrictEqual([L.kneeSids(db.program, undefined), L.kneeSids(db.program, kneeRehab()), L.kneeSids({ sessions: [ses('haut')] }, R())], [[], [], []]);
  assert.deepStrictEqual(L.kneeExs(ses('c'), { ex: {} }, R(), LIB, [], ['a', 'b']), ses('c').ex.map(e => (R().ids.includes(e.id) ? { ...e, rehab: {} } : e)));
  assert.ok(L.kneeExs(ses('c'), { ex: {} }, R({ pause: 'aside' }), LIB, [], ['a', 'b']).some(e => e.rehab?.off));
  // Rôle : sauts d'abord au niveau 3
  assert.deepStrictEqual(['a', 'b', 'c'].map(x => L.kneeRole({ level: 3, jumps: 2, slots: 3 }, ['a', 'b', 'c'], x)), ['jump', 'jump', 'force']);
  assert.deepStrictEqual(['a', 'b'].map(x => L.kneeRole({ level: 3, jumps: 2, slots: 2 }, ['a', 'b'], x)), ['jump', 'force'], 'force toujours présente');
  assert.deepStrictEqual(['a', 'b'].map(x => L.kneeRole({ level: 3, jumps: 2, slots: 3 }, ['a', 'b'], x)), ['jump', 'force'], '3 créneaux demandés, 2 séances seulement');
  assert.deepStrictEqual(['a', 'c'].map(x => L.kneeRole({ level: 1, jumps: 1, slots: 2 }, ['a', 'b'], x)), ['level', null]);
  // Niveau 3 : sauts, puis force avec l'étape et la dose gardées du niveau 2
  const L3 = { level: 3, step: 1, dose: { 3: [{ id: 'snapdown', s: 3 }] }, force: { step: 2, dose: [{ id: 'squat', s: 3 }] } };
  const [jump] = on('a', L3, undefined, ['a', 'b']), [force] = on('b', L3, undefined, ['a', 'b']);
  assert.deepStrictEqual([jump.id, jump.jump, jump.r, L.warmupFor([jump], 0)], ['snapdown', true, [5, 8], []]);
  assert.deepStrictEqual([force.id, force.level, force.step, force.tempo, force.rehab], ['squat', 2, 2, '2/0/X/0', { s: 3, r: [3, 6], rir: 2 }]);
  // Rien à poser : niveau 0, dose ou force absente, pause. Programme d'origine : suivi seulement
  const aside = [['hack', 0], ['legext', 0], ['legcurlassis', 3]];
  for (const o of [{ level: 0 }, { level: 2, step: 0 }, { pause: 'aside' }]) assert.deepStrictEqual(rows(on('a', o)), aside);
  assert.deepStrictEqual(rows(on('b', { ...L3, force: undefined }, undefined, ['a', 'b'])), [['presse', 0]]);
  assert.deepStrictEqual(on('a', { pause: 'orig' }), [{ ...ses('a').ex[0], rehab: {} }, { ...ses('a').ex[1], rehab: {} }, ses('a').ex[2]]);
  // Plan arrêté : suivi libre, phases gardées
  const free = kneeRehab({ ids: ['hack', 'legext', 'presse'], phases: [{ n: 'P1', adj: { 'a|hack': { s: 1 } } }] });
  for (const log of [{ ex: {} }, { ex: {}, swap: { hack: 'presse' } }, { ex: {}, start: 5 }, { ex: {}, start: 5, knees: { adj: { legext: { off: true } } } }]) {
    const was = L.sessionEx(ses('a'), log, LIB, []).map(e => L.rehabEx(e, L.adjFor(free, 'a', log)[e.orig || e.id]));
    for (const r of [free, { ...free, plan: plan({ on: false }) }]) assert.deepStrictEqual(L.kneeExs(ses('a'), log, r, LIB, [], ['a']), was);
  }
  assert.deepStrictEqual(L.kneeExs(ses('a'), { ex: {} }, undefined, LIB, [], []), ses('a').ex);
  assert.deepStrictEqual(L.kneeExs(ses('a'), { ex: {} }, { ...R(), on: false }, LIB, [], ['a']), ses('a').ex);

  // Démarrage : niveau et doses figés, puis plus rien ne bouge
  const begin = (sid, o) => { const log = { ex: {} }; L.kneeStart(log, R(o), sid, ses(sid).ex.map(e => e.id), L.kneeDay(sid, log, R(o), LIB, ['a', 'b'])); log.start = 10; return log; };
  const log = begin('a'), show = (r, l = log, sids = ['a', 'b']) => JSON.stringify(L.kneeExs(ses('a'), l, r, LIB, [], sids));
  assert.deepStrictEqual(log.knees, { phase: 0, adj: { hack: { off: true }, legext: { s: 2, r: [12, 15] }, gobletsquat: { s: 2, r: [12, 15] } }, plan: { level: 1, step: 0, role: 'level', ids: ['gobletsquat', 'legext'], max: 3 } });
  const started = { before: JSON.stringify(on('a')), level2Change: show(R({ level: 2, step: 1, dose: { 2: [{ id: 'squat', s: 3 }] } })) };
  assert.strictEqual(started.level2Change, started.before, 'séance commencée : niveau figé');
  for (const r of [R({ on: false }), R({ pause: 'orig' }), { ...R(), on: false }, undefined]) assert.strictEqual(show(r), started.before);
  assert.strictEqual(show(R(), log, []), started.before);
  assert.strictEqual(show(undefined, { ...JSON.parse(JSON.stringify(log)), knees: L.cleanKnees(log.knees), done: true }), started.before, 'séance rechargée');
  assert.deepStrictEqual(begin('b', L3).knees.plan, { level: 2, step: 2, role: 'force', ids: ['squat'], max: 3 }, 'niveau des exercices faits');
  assert.deepStrictEqual(begin('a', { level: 0 }).knees, { phase: 0, adj: { hack: { off: true }, legext: { off: true } }, iso: true }, 'aucun exercice du niveau : pas de plan dans la séance');
  // Commencée avant l'activation : réglages de ce jour-là
  assert.deepStrictEqual(L.kneeExs(ses('a'), { ex: {}, start: 5 }, R(), LIB, [], ['a']), ses('a').ex);
  assert.deepStrictEqual(rows(L.kneeExs(ses('a'), { ex: {}, start: 5, knees: { adj: { hack: { s: 1 } } } }, R(), LIB, [], ['a'])).map(x => x[0]), ['hack', 'legext', 'legcurlassis']);
  // Étape inconnue de cette version : aucune erreur, les autres exercices restent
  assert.deepStrictEqual(rows(L.kneeExs(ses('a'), { ...log, knees: { ...log.knees, plan: { ...log.knees.plan, step: 8 } } }, R(), LIB, [], ['a'])).map(x => x[0]), ['hack', 'legext', 'legcurlassis']);

  // Sauvegarde : plan contrôlé avec la bibliothèque, écarté au moindre défaut, le reste du suivi gardé
  const save = o => ({ v: 2, logs: { '2027-01-04|mardi': { done: true, ex: {}, knees: log.knees } }, profile: { prenom: 'Test', sexe: 'h', taille: 175 }, program: DEF, rehab: o });
  const load = (o, lib = LIB) => L.migrate(clone(save(R(o))), DEF, '2027-01-10', lib).rehab;
  const full = R({ ...L3, dow: 0, pause: 'orig', slots: 3, jumps: 2 }, { hist: [{ at: '2027-01-04', what: 'step', from: '1a', to: '1b', why: 'critères réunis', manual: false }] });
  const round = L.migrate(clone(save(full)), DEF, '2027-01-10', LIB);
  // Programme guidé d'avant ce contrôle : réglages valables pour ce programme, sauf si un exercice remplacé n'y est plus. Heure de reprise illisible retirée
  const quads = L.quadParts(DEF, full.ids); assert.deepStrictEqual(quads, ['mardi|hack|2', 'mardi|legext|2', 'mardi|presse|2', 'vendredi|split|5']);
  assert.deepStrictEqual([round.rehab, round.logs['2027-01-04|mardi'].knees], [{ ...full, plan: { ...full.plan, quads } }, log.knees], 'aller-retour sans perte');
  assert.deepStrictEqual(L.migrate(clone(save({ ...full, ids: ['hack', 'fentes'] })), DEF, '2027-01-10', LIB).rehab.plan.quads, []); assert.deepStrictEqual([5, [''], ['a|b|']].map(v => load({ quads: v }).plan.quads), [[], [], ['a|b|']]); assert.deepStrictEqual([9, 'x', -1].map(newAt => load({ newAt }).plan.newAt), [9, undefined, undefined]);
  assert.deepStrictEqual(L.migrate(clone(round), DEF, '2027-01-10', LIB), round);
  assert.strictEqual(load({ delay: undefined }).plan.delay, 2);
  const bad = load({ dose: { 1: [{ id: 'inconnu', s: 2 }] } });
  assert.deepStrictEqual([bad.plan, bad.planError, bad.ids], [undefined, true, ['hack', 'legext', 'presse']]);
  assert.strictEqual(L.cleanRehab(clone(bad), LIB).planError, true, 'erreur gardée tant qu\'aucun plan ne la remplace');
  assert.ok(!('planError' in L.cleanRehab({ ...bad, plan: plan() }, LIB)));
  const dose = (id, s) => ({ dose: { 1: [{ id, s }] } });
  for (const o of [{ level: 4 }, { level: -1 }, { level: '1' }, { step: 10 }, { step: 1.5 }, { at: 'hier' }, { stepAt: undefined }, { sides: 'x' }, { slots: 4 }, { jumps: 3 }, { dow: 7 }, { delay: 5 }, { pause: 'zz' }, { dose: [] }, { dose: { 1: [] } }, { dose: { 5: [] } },
    dose('legext', 0), dose('legext', 11), dose('a b', 2), { dose: { 1: [null] } }, { dose: { 1: [{ id: 'hack', s: 2 }, { id: 'hack', s: 3 }] } }, { dose: { 1: ['hack', 'presse', 'legext', 'fentes'].map(id => ({ id, s: 1 })) } }, { force: { step: 0 } }, { force: { step: 10, dose: [{ id: 'squat', s: 3 }] } }])
    for (const lib of [LIB, null]) assert.deepStrictEqual([load(o, lib).plan, load(o, lib).planError, load(o, lib).phases.length], [undefined, true, 2], JSON.stringify(o));
  // Sans bibliothèque : forme seule. Avec : étape du niveau, exercices du niveau
  for (const o of [{ step: 3 }, { step: 9 }, dose('squat', 2), { force: { step: 1, dose: [{ id: 'gobletsquat', s: 3 }] } }]) assert.deepStrictEqual([load(o).planError, load(o, null).planError], [true, undefined], JSON.stringify(o));
  for (const v of [null, 'x', []]) assert.strictEqual(L.cleanRehab({ ...R(), plan: v }, LIB).planError, true);
  // Décisions gardées sans plan, bornées
  const hist = Array.from({ length: 205 }, (_, i) => ({ at: '2027-01-04', what: 'n' + i, why: 'x'.repeat(9000), manual: true })), kept = L.cleanRehab(kneeRehab({ hist: [...hist, { at: 'hier', what: 'x' }, 'x', { at: '2027-01-04' }] })).hist;
  assert.deepStrictEqual([kept.length, kept[0].what, kept[0].why.length, kept[0].manual], [200, 'n5', 2000, true]);
  // Jamais de plan : aucun champ nouveau
  assert.deepStrictEqual(L.cleanRehab(kneeRehab(), LIB), kneeRehab());
  const plain = clone(save(kneeRehab())); delete plain.logs['2027-01-04|mardi'].knees.plan;
  assert.strictEqual(JSON.stringify(L.migrate(clone(plain), DEF, '2027-01-10', LIB)), JSON.stringify(L.migrate(clone(plain), DEF, '2027-01-10')));
  // Relevés : plan figé gardé s'il est lisible
  for (const p of [null, { level: 4, step: 0, role: 'level', ids: [] }, { level: 1, step: 0, role: 'x', ids: [] }, { level: 1, step: 0, role: 'jump', ids: ['a b'] }]) assert.ok(!('plan' in L.cleanKnees({ ...log.knees, plan: p })));

  // Première séance d'une étape
  const last = { k: 'k', sets: [{ kg: 17.5, reps: 15 }, { kg: 20, reps: 15 }] }, at = (level, step, ids = ['gobletsquat']) => ({ knees: { plan: { level, step, role: 'level', ids } } });
  const next = { ...g, step: 1, r: [10, 12] };
  assert.deepStrictEqual(L.planHint(next, last, at(1, 0)), { kg: 20, target: null, blockAdvice: true, text: 'Nouvelle étape : même charge (20 kg), 10-12 reps.' });
  assert.strictEqual(L.planHint(next, last, at(1, 1)), null, 'étape déjà commencée');
  assert.strictEqual(L.planHint(next, undefined, undefined), null, 'aucune charge connue');
  assert.strictEqual(L.planHint({ ...next, level: 2, step: 0, r: [3, 6] }, last, at(1, 2)).text, 'Nouvelle étape : même charge (20 kg), 3-6 reps.', 'niveau suivant');
  for (const l of [at(2, 0), at(1, 2)]) assert.strictEqual(L.planHint(next, last, l), null, 'retour en arrière : jamais la charge plus lourde');
  assert.strictEqual(L.planHint(next, { ...last, back: true }, at(1, 1)).text, 'Retour à cette étape : 20 kg, 10-12 reps, comme la dernière fois.');
  for (const l of [{}, { knees: { adj: { gobletsquat: { s: 2 } } } }, at(1, 0, ['legext'])]) assert.strictEqual(L.planHint(next, last, l), null, 'charge faite hors du plan : jamais reprise');
  assert.strictEqual(L.planHint(next, { sets: [{ kg: 0, reps: 9 }] }, at(1, 0)).text, 'Nouvelle étape : même charge (poids du corps), 10-12 reps.');
  assert.strictEqual(L.planHint({ ...next, unit: 's', r: [45, 45] }, { sets: [{ kg: 0, reps: 40 }] }, at(1, 0)).text, 'Nouvelle étape : même charge (poids du corps), 45 s.');
  const jumpHint = L.planHint(jump, last, {});
  assert.doesNotMatch(jumpHint.text, /kg|lest/);
  assert.deepStrictEqual(jumpHint, { kg: 0, target: null, blockAdvice: true, text: '5 à 8 répétitions propres. Arrête la série si la réception se dégrade.' });

  assert.strictEqual(JSON.stringify(db.program), before, 'programme intact');
}

// Rééducation genou : séance facultative, écarts entre séances et volume. Programmes fictifs
{
  const ex = (id, s = 3, o) => ({ id, n: 'Programme ' + id, s, r: [8, 12], rest: 90, inc: 5, muscles: { quadriceps: 1 }, joints: ['genoux'], ...o }), chest = ex('pecfly', 4, { muscles: { pecs: 1 }, joints: [] }), calf = ex('mollets', 4, { muscles: { mollets: 1 } });
  const ses = (id, dow, ...e) => ({ id, name: 'Séance ' + id, ...(dow !== undefined && { dow }), ex: e }), week = (...sessions) => ({ ...DEF, keyLifts: [], linked: [], advice: [], sessions });
  const prog = week(ses('haut1', 1, chest), ses('a', 2, ex('hack'), ex('presse')), ses('haut2', 4, chest), ses('b', 5, ex('legext', 2), calf)), fourDays = prog, noQuads = week(ses('haut1', 1, chest), ses('b', 5, calf));
  const plan = { on: true, level: 1, step: 0, at: '2027-01-04', stepAt: '2027-01-04', sides: 'b', slots: 3, jumps: 1, delay: 2, dose: { 1: [{ id: 'gobletsquat', s: 2 }, { id: 'legext', s: 2 }], 2: [{ id: 'squat', s: 3 }], 3: [{ id: 'snapdown', s: 3 }] }, force: { step: 2, dose: [{ id: 'hack', s: 3 }] } };
  const R = (o, r) => kneeRehab({ ids: ['hack', 'legext', 'presse'], plan: { ...plan, ...o }, ...r }), rehab = R(), before = JSON.stringify(prog), K = L.KNEE_SID;
  const show = (o, p = prog, r) => L.withKneeSession(p, R(o, r), LIB), order = p => p.sessions.map(s => s.id), extra = p => p.sessions.find(s => s.id === K);

  // Écarts : semaine en boucle, un jour plein entre deux séances genou, deux entre deux séances de sauts
  const D = (...x) => L.dayGaps(x.map(([dow, jump], i) => ({ sid: 's' + i, dow, jump })));
  assert.deepStrictEqual(D([2, true], [5, true], [0]), [], 'mardi sauts, vendredi sauts, dimanche force');
  assert.strictEqual(D([2], [3]).length, 1); assert.strictEqual(D([0], [1]).length, 1, 'dimanche puis lundi');
  assert.strictEqual(D([2, true], [4, true]).length, 1, 'sauts : 2 jours pleins');
  assert.deepStrictEqual(D([2], [4]), []); assert.deepStrictEqual(D([2, true], [4]), [], 'sauts puis force : un jour plein');
  assert.deepStrictEqual(D([1], [0]), [{ a: 's1', b: 's0', days: 1, need: 2 }], 'dans l\'ordre des jours'); assert.deepStrictEqual(D([6, true], [1, true]), [{ a: 's0', b: 's1', days: 2, need: 3 }]);
  assert.deepStrictEqual(D([3], [3]), [{ a: 's0', b: 's1', days: 0, need: 2 }], 'même jour');
  assert.deepStrictEqual(D([2], [undefined], [3]).map(g => [g.a, g.b]), [['s0', 's2']], 'séance sans jour : ignorée');

  // Séance ajoutée : une seule, jamais dans le programme enregistré
  assert.strictEqual(L.withKneeSession(prog, { ...rehab, plan: { ...plan, slots: 2 } }, LIB), prog);
  assert.strictEqual(L.withKneeSession(prog, { ...rehab, plan: { ...plan, slots: 3 } }, LIB).sessions.length, 5); assert.strictEqual(prog.sessions.length, 4);
  for (const [o, r] of [[{ on: false }], [{ pause: 'aside' }], [{ pause: 'orig' }], [{ level: 0 }], [{ level: 0, dose: { 0: [{ id: 'chaise_hold', s: 3 }] } }], [{ level: 2, dose: {} }], [{ level: 3, force: undefined }], [{}, { on: false }], [{}, { ids: ['pullover'] }], [{ dose: { 1: [{ id: 'inconnu', s: 2 }] } }]]) { assert.strictEqual(show(o, prog, r), prog, JSON.stringify([o, r])); if (!o.dose?.[1]) assert.ok(!L.kneeSids(prog, R(o, r)).includes(K), JSON.stringify([o, r])); }
  assert.strictEqual(L.withKneeSession(prog, undefined, LIB), prog); assert.strictEqual(L.withKneeSession(prog, kneeRehab(), LIB), prog, 'suivi libre');
  const full = week(...[1, 2, 3, 4, 5, 6, 0].map(d => ses('j' + d, d, d === 2 ? ex('hack') : chest))); assert.strictEqual(show({}, full), full, '7 séances'); const six = week(...full.sessions.slice(1)), seven = show({}, six); assert.strictEqual(seven.sessions.length, 7); assert.deepStrictEqual([L.kneeSids(six, rehab), L.kneeSids(seven, rehab)], [['j2', K], ['j2', K]]);
  assert.strictEqual(show({}, week(ses('a', 2, ex('hack')), ses('haut', 4, chest))).sessions.length, 3, '3 créneaux, 1 seule séance genou : une de plus, pas deux');
  assert.strictEqual(show({}, show({})).sessions.length, 5, 'déjà ajoutée'); const taken = week(...prog.sessions, ses(K, 0, calf)); assert.strictEqual(show({}, taken), taken, 'identifiant déjà pris');
  assert.deepStrictEqual([L.kneeSids(noQuads, rehab), show({}, noQuads)], [[], noQuads], 'aucun exercice suivi : pas de séance ajoutée');
  const five = show({ dow: 0 }), added = extra(five);
  assert.deepStrictEqual([added.name, added.focus, added.dow, added.ex.map(e => [e.id, e.s, e.r, e.plan, e.level, e.step])], ['Rééducation genou', 'Genou', 0, [['gobletsquat', 2, [12, 15], true, 1, 0], ['legext', 2, [12, 15], true, 1, 0]]]);
  assert.deepStrictEqual(five.sessions.filter(s => s !== added), prog.sessions); assert.ok(five.sessions[0] === prog.sessions[0] && five.mesos === prog.mesos);
  // Place dans la semaine, lundi d'abord. Sans jour choisi, ou programme sans jours : en dernier
  assert.deepStrictEqual([0, 3, 1, 5, undefined].map(dow => order(show({ dow })).indexOf(K)), [4, 2, 1, 4, 4]);
  const undatedProg = week(...prog.sessions.map(({ dow, ...s }) => s)), free = show({ dow: 3 }, undatedProg); assert.deepStrictEqual([order(free).at(-1), 'dow' in extra(free), 'dow' in extra(show({}))], [K, false, false]);

  // Séances genou : même réponse avec le programme enregistré ou affiché. La séance ajoutée en dernier, donc force au niveau 3
  for (const o of [{ dow: 3 }, { dow: 1 }, { slots: 2 }, { level: 3, dow: 3, jumps: 2 }, { on: false }]) assert.deepStrictEqual(L.kneeSids(show(o), R(o)), L.kneeSids(prog, R(o)), JSON.stringify(o));
  assert.deepStrictEqual([2, 3].map(slots => L.kneeSids(prog, R({ slots, dow: 3 }))), [['a', 'b'], ['a', 'b', K]]); assert.deepStrictEqual(L.kneeSids(prog, R({ on: false })), ['a', 'b']);
  const L3 = { level: 3, dow: 3, jumps: 2 }, three = show(L3); assert.deepStrictEqual(['a', 'b', K].map(sid => L.kneeDay(sid, undefined, R(L3), LIB, L.kneeSids(three, R(L3))).plan.role), ['jump', 'jump', 'force']);
  assert.deepStrictEqual(extra(three).ex.map(e => [e.id, e.level, e.step, e.s]), [['hack', 2, 2, 3]], 'étape de force gardée');

  // Exercices du jour : réglages du jour avant la séance, réglages figés ensuite, rien de la séance affichée depuis
  const day = (s, log, r) => L.kneeExs(s, log, r, LIB, [], L.kneeSids(five, r)), log = { ex: {} };
  assert.deepStrictEqual(day(added, log, rehab), added.ex);
  L.kneeStart(log, rehab, K, added.ex.map(e => e.id), L.kneeDay(K, log, rehab, LIB, L.kneeSids(five, rehab))); log.start = 5;
  assert.deepStrictEqual([log.knees.plan.role, Object.keys(log.knees.adj)], ['level', ['gobletsquat', 'legext']]);
  const later = R({ level: 2, dose: { 2: [{ id: 'squat', s: 3 }, { id: 'legext', s: 4 }] } }), shown = extra(L.withKneeSession(prog, later, LIB)); assert.deepStrictEqual(shown.ex.map(e => e.id), ['squat', 'legext']);
  for (const r of [later, R({ on: false }), undefined]) assert.deepStrictEqual(day(shown, log, r), added.ex, 'séance commencée au niveau 1');
  // Séance gardée avec son journal : lisible par validateProgram() à chaque étape, pour tous les exercices
  for (const level of [1, 2]) LIB.KNEE_PLAN.levels[level].steps.forEach((_, step) => LIB.KNEE_PLAN.levels[level].ids.forEach(id => {
    const recorded = extra(show({ level, step, dow: 0, dose: { [level]: [{ id, s: 10 }] } })), k = '2027-01-04|' + K, kept = L.migrate({ v: 2, program: prog, profile: { prenom: 'Test', sexe: 'h', taille: 175 }, logs: { [k]: { done: true, start: 5, ex: {}, recorded: clone(recorded) } } }, DEF, '2027-01-10', LIB).logs[k];
    assert.deepStrictEqual(kept.recorded, clone(recorded), id);
  }));

  // Jour proposé : libre, sans conflit, le plus loin des autres séances genou
  assert.strictEqual(L.bestDow(fourDays, rehab), 0, 'lundi, mardi, jeudi, vendredi : dimanche'); assert.strictEqual(L.bestDow(show({ dow: 0 }), rehab), 0, 'son propre jour reste libre');
  assert.strictEqual(L.bestDow(undatedProg, rehab), null, 'programme sans jours'); assert.strictEqual(L.bestDow(noQuads, rehab), null);
  assert.strictEqual(L.bestDow(week(...prog.sessions, ses('dim', 0, chest)), rehab), null, 'aucun jour sans conflit');
  const legs = (...days) => L.bestDow(week(...days.map(d => ses('j' + d, d, ex('hack')))), rehab); assert.deepStrictEqual([legs(1), legs(4), legs(5), legs(0), legs(1, 4), legs(0, 3)], [4, 0, 1, 3, 6, 5], 'à égalité : le premier jour après la dernière séance genou');
  assert.strictEqual(L.bestDow(week(ses('a', 2, ex('hack')), ses('haut', undefined, chest), ses('b', undefined, ex('presse'))), R(L3)), 5, 'séances sans jour ignorées');

  // Heures réelles depuis la dernière séance du programme guidé
  const h = 3600e3, now = 1e6 * h, at = (ago, role = 'level', o) => ({ start: now - ago * h, done: true, ex: {}, knees: { adj: {}, plan: { level: 1, step: 0, role, ids: [] } }, ...o }), soon = (list, jump) => L.kneeSoon(Object.fromEntries(list.map((l, i) => ['k|' + i, l])), now, jump);
  assert.strictEqual(soon([at(100), at(30.9)]), 'Dernière séance genou il y a 30 h. Laisse au moins 48 h.');
  assert.deepStrictEqual([soon([at(48)]), soon([]), soon([at(60, 'jump')]), soon([at(47.9)])], [null, null, null, 'Dernière séance genou il y a 47 h. Laisse au moins 48 h.']);
  assert.strictEqual(soon([at(60, 'jump')], true), 'Dernière séance de sauts il y a 60 h. Laisse au moins 72 h.'); assert.deepStrictEqual([soon([at(72, 'jump')], true), soon([at(60, 'force')], true)], [null, null]);
  assert.match(soon([at(40, 'jump'), at(30, 'force')], true), /sauts il y a 40 h.*72 h/, 'attente la plus longue'); assert.match(soon([at(70, 'jump'), at(10, 'force')], true), /genou il y a 10 h.*48 h/);
  assert.match(soon([at(20, 'level', { done: false })]), /20 h/, 'commencée et pas terminée : compte aussi'); assert.strictEqual(soon([{ start: now - h, done: true, ex: {} }, { ex: {}, knees: at(1).knees }]), null, 'hors plan ou jamais commencée'); assert.strictEqual(soon([at(-5)]), null, 'horloge changée');
  // Séance ouverte (clé de son journal) : jamais comparée à elle-même
  const opened = (list, jump) => L.kneeSoon(Object.fromEntries(list.map((l, i) => ['k|' + i, l])), now, jump, 'k|0'); assert.deepStrictEqual([opened([at(0)]), opened([at(1, 'jump')], true)], [null, null]);
  assert.match(opened([at(0), at(30)]), /genou il y a 30 h/); assert.match(opened([at(0, 'jump'), at(60, 'jump')], true), /sauts il y a 60 h/);

  // Volume : séries dont le quadriceps est le muscle principal, exercices gardés compris. Réceptions à part
  const V = (o, p = prog) => L.planVolume(p, R(o), LIB), vol = ({ s, ...o }) => V({ dose: { 1: [{ id: 'gobletsquat', s }, { id: 'legext', s }] }, ...o });
  assert.deepStrictEqual([2, 3].map(slots => vol({ s: 2, slots }).after), [8, 12]); assert.strictEqual(vol({ s: 3, slots: 3 }).after, 18);
  assert.deepStrictEqual(vol({ s: 2, slots: 3 }), { before: 8, after: 12, landings: 0 });
  assert.deepStrictEqual(V({ slots: 1 }), { before: 8, after: 6, landings: 0 }, 'séance hors créneaux : programme gardé');
  assert.strictEqual(V({ slots: 2 }, week(...prog.sessions, ses('c', 0, ex('fentes', 3), ex('soulevedeterre', 3, { muscles: { fessiers: 1, quadriceps: 0.5 } }), ex('chaise', 3, { unit: 's' })))).after, 11, 'exercice non suivi : gardé. Muscle secondaire et durée : hors du compte');
  assert.deepStrictEqual(V({ level: 0 }), { before: 8, after: 0, landings: 0 }, 'isométrie : aucune série'); assert.strictEqual(V({ pause: 'orig' }).after, 8); assert.strictEqual(V({ pause: 'aside' }).after, 0);
  assert.deepStrictEqual(V({ level: 3, slots: 3, jumps: 2 }), { before: 8, after: 3, landings: 48 }, '2 séances de sauts, 3 × 8 au plus chacune, et la force'); assert.deepStrictEqual(V({ level: 3, slots: 2 }), { before: 8, after: 3, landings: 24 });
  assert.deepStrictEqual(V({}, noQuads), { before: 0, after: 0, landings: 0 });

  // Nutrition : la séance ajoutée ne fait pas un jour d'entraînement
  const noon = d => Date.parse(d + 'T12:00:00'); assert.deepStrictEqual([K, 'a'].map(sid => L.isTrainingDay('2027-01-06', { ['2027-01-04|' + sid]: { start: noon('2027-01-06'), done: true } }, [])), [false, true]);
  assert.strictEqual(JSON.stringify(prog), before, 'programme intact');
}

// Rééducation genou : bilan en quatre états, passages et interruption. Séances et notes fictives
{
  const start = '2027-01-04', on = d => L.addDays(start, d), noon = d => Date.parse(on(d) + 'T12:00:00');
  const plan = { on: true, level: 1, step: 0, at: start, stepAt: start, sides: 'b', slots: 2, jumps: 1, delay: 2, dose: { 1: [{ id: 'gobletsquat', s: 2 }, { id: 'legext', s: 2 }] } };
  const R = ({ max = 3, hist, ...p } = {}) => kneeRehab({ max, ...(hist && { hist }), plan: { ...plan, ...p } });
  // Séance du programme terminée le jour d, tolérée et au but. post: null = lendemain non noté, stop = motif d'arrêt de la 2e série du 1er exercice
  const ses = (d, { p, r = [12, 15], peak = { l: 1, r: 1 }, pre = {}, post = {}, reps = {}, rir = 3, stop, ok, sport, target = '3', s = 2 } = {}) => {
    const its = { level: 1, step: 0, role: 'level', ids: ['gobletsquat', 'legext'], ...p }, of = f => Object.fromEntries(its.ids.map((id, i) => [id, f(id, i)]));
    return [L.mondayOf(on(d)) + '|s' + d, { done: true, date: on(d), start: noon(d), trendMeta: of(() => ({ n: 2, range: r.join('-'), target })),
      ex: of((id, i) => Array.from({ length: s }, (_, n) => ({ kg: 20, reps: reps[id] ?? r[1], rir, done: true, ...(!i && n && stop !== undefined && { stop: true, ...(stop && { why: stop }) }) }))),
      knees: { adj: of(() => ({ s: 2, r })), plan: its, pre: { ref: 'Marche', l: 1, r: 1, ...pre }, ex: of(() => ({ ...peak, ...(ok !== undefined && { ok }) })), end: 5, ...(post && { post: { ref: 'Marche', l: 1, r: 1, at: 9, ...post } }), ...(sport && { sport }) } }];
  };
  const state = (list, rehab, d = 7, o) => L.planState(Object.fromEntries(list), rehab, noon(d), { fatigue: 0, light: false, lib: LIB, ...o });
  const S = ({ days, light, fatigue, stopAfterSuccess, plan: p, ...o }) => state([ses(0, o), ...(stopAfterSuccess ? [ses(3, { stop: stopAfterSuccess })] : [])], R(p), days, { ...(light && { light }), ...(fatigue && { fatigue }) });

  assert.strictEqual(S({ peak: { l: 5 } }).state, 'review', 'pic gauche au-dessus du seuil, droite absente');
  assert.match(S({ peak: { l: 5 } }).text, /gauche/i); assert.ok(S({ peak: { l: 5 } }).todo.some(t => /droit/i.test(t)));
  assert.strictEqual(S({ post: null }).state, 'missing'); assert.strictEqual(S({ peak: { l: 0, r: 0 } }).state, 'go', 'zéro est une réponse');
  assert.strictEqual(S({ reps: { legext: 13 } }).state, 'hold', 'un seul exercice au but');
  assert.strictEqual(S({ days: 6 }).state, 'hold'); assert.strictEqual(S({ light: true }).state, 'hold');
  assert.deepStrictEqual(S({}).next, { step: 1 });
  assert.strictEqual(S({ stopAfterSuccess: 'pain' }).state, 'review', 'ancienne réussite inutilisable');

  // Charge à revoir : exercice et côté nommés, séance entière pour le lendemain, orientation vers le professionnel
  const END = /Suspends les hausses et revois la dernière modification, l'amplitude ou la dose avec ton professionnel de santé\.$/;
  assert.match(S({ peak: { l: 1, r: 4 } }).text, /^Goblet squat : genou droit à 4\/10 pendant l'exercice, seuil 3/);
  const worse = S({ post: { l: 2 } }); assert.strictEqual(worse.state, 'review'); assert.match(worse.text, /^Genou gauche de 1 à 2\/10 .*dans son ensemble/); assert.deepStrictEqual([worse.todo, worse.next], [[], null]);
  assert.match(S({ stop: 'pain' }).text, /série arrêtée pour douleur/);
  for (const o of [{ peak: { l: 5 } }, { post: { r: 9 } }, { stop: 'pain' }]) assert.match(S(o).text, END);
  assert.strictEqual(S({ peak: { l: 3, r: 3 } }).state, 'go', 'au seuil : toléré');
  assert.strictEqual(S({ peak: { l: 3, r: 3 }, plan: { max: 2 } }).state, 'review', 'seuil personnel');
  // Pic noté sans série faite : le signal reste, la note de l'autre genou n'est pas demandée
  const skipped = ses(0); skipped[1].ex.legext = []; assert.strictEqual(state([skipped], R()).state, 'hold'); assert.ok(state([skipped], R()).todo.some(t => /Leg extension/.test(t)));
  delete skipped[1].knees.ex.legext; assert.strictEqual(state([skipped], R()).state, 'hold', 'exercice non fait : aucun pic à demander');
  skipped[1].knees.ex.legext = { l: 7 }; assert.deepStrictEqual([state([skipped], R()).state, state([skipped], R()).todo], ['review', []]);

  // Bilan incomplet : seulement ce qui manque
  assert.deepStrictEqual(S({ post: { r: undefined } }).todo, ['genou droit le lendemain']);
  for (const [o, re] of [[{ pre: { l: undefined } }, /genou gauche avant/], [{ post: { ref: 'Escalier' } }, /geste différent/], [{ post: { l: undefined, r: undefined } }, /geste non refait/], [{ peak: { l: 1 } }, /Goblet squat : pic du genou droit/], [{ stop: '' }, /motif de l'arrêt/]]) {
    const x = S(o); assert.strictEqual(x.state, 'missing', String(re)); assert.match(x.text, re); assert.strictEqual(x.next, null);
  }
  // Aucune séance à cette étape depuis le changement
  for (const [list, p] of [[[], {}], [[ses(0)], { step: 1 }], [[ses(0)], { stepAt: on(1) }], [[ses(0, { p: { role: 'force' } })], {}]]) { const x = state(list, R(p)); assert.strictEqual(x.state, 'missing'); assert.match(x.text, /première séance à cette étape/i); }
  // Séance commencée et jamais terminée, après la dernière réussite : douleur connue = à revoir, sinon à terminer dès le lendemain
  const open = (d, o, from = ses) => { const x = from(d, { post: null, ...o }); x[1].done = false; return x; }, hurt = { stop: 'pain', peak: { l: 9, r: 1 } };
  const left3 = state([ses(0), open(3, hurt)], R(), 10); assert.deepStrictEqual([left3.state, left3.next, left3.todo, left3.open], ['review', null, [], true]); assert.match(left3.text, /Goblet squat : genou gauche à 9\/10.*série arrêtée pour douleur/);
  assert.strictEqual(state([ses(0), open(3, { stop: 'pain' })], R(), 10).state, 'review', 'arrêt seul'); assert.strictEqual(state([ses(0), open(3, { peak: { r: 4 } })], R(), 10).state, 'review', 'pic seul');
  assert.strictEqual(state([ses(0), open(3, hurt)], R(), 3).state, 'review', 'douleur : dès le jour même');
  const late = state([ses(0), open(3)], R(), 10); assert.deepStrictEqual([late.state, late.next, late.todo, late.open, late.ask], ['missing', null, [], true, undefined]); assert.strictEqual(late.text, 'Séance non terminée. Une nouvelle séance complète suffit.');
  assert.strictEqual(state([ses(0), open(7)], R(), 7).state, 'go', 'séance du jour en cours, sans signal');
  const calm = open(3, { peak: { l: 4, r: 1 } }); calm[1].knees.plan.max = 5; assert.strictEqual(state([ses(0), calm], R(), 10).state, 'missing', 'seuil figé de cette séance');
  assert.strictEqual(state([ses(0), open(3, { peak: { l: 1, r: 9 } })], R({ sides: 'l' }), 10).state, 'missing', 'genou non suivi');
  const idle = open(3, { s: 0, peak: {} }); assert.strictEqual(state([ses(0), idle], R(), 10).state, 'go', 'aucune série faite'); const unstarted = open(3, hurt); delete unstarted[1].start; assert.strictEqual(state([ses(0), unstarted], R(), 10).state, 'go', 'jamais commencée');
  assert.strictEqual(state([ses(0), open(3, hurt), ses(5)], R(), 10).state, 'go', 'nouvelle séance terminée et tolérée depuis');
  assert.deepStrictEqual([state([open(3)], R(), 10).todo, state([open(3)], R(), 10).open], [[], true], 'la terminer en fera la première'); assert.ok(!('open' in state([ses(0)], R())));
  // ask = séance à compléter, seulement si la réponse peut être donnée maintenant
  const askOf = (o, h = 3) => { const x = ses(0, o); x[1].knees.end = noon(0); return L.planState(Object.fromEntries([x]), R(), noon(0) + h * 3600e3, { fatigue: 0, light: false, lib: LIB }).ask === x[0]; };
  for (const [o, h, want] of [[{ post: null }, 3, false], [{ post: null }, 19, false], [{ post: null }, 20, true], [{ post: { r: undefined } }, 25, true], [{ peak: { l: 1 } }, 3, true], [{ pre: { l: undefined } }, 3, true], [{ post: { ref: 'Escalier' } }, 30, false], [{ post: { ref: 'Escalier', r: undefined } }, 30, false], [{ post: { l: undefined, r: undefined } }, 30, false], [{ stop: '' }, 30, false], [{}, 30, false]]) assert.strictEqual(askOf(o, h), want, JSON.stringify([o, h]));
  assert.ok(S({ peak: { l: 9 } }).ask, 'charge à revoir : note de l\'autre genou encore demandée');
  assert.strictEqual(state([ses(0), open(22, hurt)], L.planResume(R(), on(20)), 23).state, 'review', 'douleur juste après une reprise');
  assert.strictEqual(state([ses(0, { post: null }), ses(3)], R()).state, 'go', 'ancien bilan incomplet : ne bloque plus');
  assert.strictEqual(state([ses(0, { peak: { l: 9, r: 9 } }), ses(3)], R()).state, 'go', 'séance révisée puis tolérée');

  // Maintenir : chaque critère restant nommé
  for (const [o, re] of [[{ reps: { legext: 13 } }, /Leg extension.*haut de la fourchette/], [{ s: 1 }, /toutes les séries/], [{ stop: 'cramp' }, /sans arrêt/], [{ stop: 'other' }, /sans arrêt/], [{ rir: 2 }, /RIR/], [{ rir: null }, /RIR/], [{ light: true }, /semaine allégée/], [{ fatigue: 2 }, /fatigue/], [{ days: 6 }, /7 jours/]]) {
    const x = S(o); assert.strictEqual(x.state, 'hold', String(re)); assert.ok(x.todo.some(t => re.test(t)), x.todo.join()); assert.strictEqual(x.next, null);
  }
  assert.strictEqual(S({ reps: { legext: 13 } }).todo.length, 1, 'l\'exercice au but n\'est pas cité');
  const uneven = ses(0); uneven[1].ex.legext[1].reps = 14; assert.strictEqual(state([uneven], R()).state, 'hold', 'une seule série sous le but');
  assert.strictEqual(S({ fatigue: 1 }).state, 'go');
  const noTarget = ses(0); delete noTarget[1].trendMeta; assert.strictEqual(state([noTarget], R()).state, 'hold', 'RIR visé inconnu');
  assert.strictEqual(S({ days: 13 }).state, 'go'); const away = S({ days: 14 }); assert.strictEqual(away.state, 'hold'); assert.match(away.text, /^Reprise à réévaluer/);

  // Un seul genou suivi : l'autre ne compte ni pour bloquer ni pour manquer
  const left = { sides: 'l' };
  assert.strictEqual(S({ plan: left, peak: { l: 1 }, pre: { r: undefined }, post: { r: undefined } }).state, 'go');
  assert.strictEqual(S({ plan: left, peak: { l: 1, r: 9 }, post: { r: 9 } }).state, 'go'); assert.strictEqual(S({ plan: { sides: 'r' }, peak: { l: 1, r: 9 } }).state, 'review');
  assert.strictEqual(L.levelCheck(R(left), { l: 2 }, 2).length, 0); assert.strictEqual(L.levelCheck(R(left), { r: 2 }, 2).length, 1);
  const verdict = o => L.kneeVerdict(Object.fromEntries([ses(0, { peak: { l: 1 }, pre: { r: undefined }, post: { r: undefined } })]), R(o), { id: 'legext', rehab: {} }, 'x', on(7), noon(7)).state;
  assert.deepStrictEqual([left, {}, { ...left, on: false }].map(verdict), ['ok', 'missing', 'missing'], 'suivi libre : les deux genoux');
  // Même lecture pour l'objectif de la séance suivante. Suivi libre : séances terminées seulement
  const next = (list, id = 'gobletsquat', o) => L.kneeVerdict(Object.fromEntries(list), R(o), { id, rehab: {} }, 'x', on(7), noon(7) + 1), pain3 = [ses(0), open(3, hurt)]; pain3[1][1].knees.ex.legext = { l: 1, r: 1 };
  assert.strictEqual(next(pain3).state, 'review'); assert.match(next(pain3).text, /9\/10.*arrêtée pour douleur/);
  assert.strictEqual(next(pain3, 'legext').state, 'missing', 'autre exercice de la même séance : aucune hausse'); assert.strictEqual(next(pain3, 'legext').text, 'Séance non terminée. Une nouvelle séance complète suffit. Hausse différée.');
  assert.deepStrictEqual([next([ses(0), open(3)]).state, next([ses(0), open(7)]).state, next([ses(0), open(3, hurt), ses(5)]).state, next([open(3, hurt)]).state], ['missing', 'ok', 'ok', 'review']);
  assert.strictEqual(next(pain3, 'gobletsquat', { on: false }).state, 'ok', 'suivi libre inchangé');

  // Seuil figé au démarrage : le changer ensuite ne rejuge pas la séance, dans un sens ni dans l'autre
  const limit = (frozen, max, peak = 4) => { const x = ses(0, { peak: { l: peak, r: 1 } }); if (frozen !== undefined) x[1].knees.plan.max = frozen; return [x, R({ max })]; };
  const both = (...a) => { const [x, r] = limit(...a); return [state([x], r).state, L.kneeVerdict(Object.fromEntries([x]), r, { id: 'legext', rehab: {} }, 'x', on(7), noon(7)).state]; };
  assert.deepStrictEqual(both(5, 3), ['go', 'ok'], 'seuil 5 à la séance, abaissé à 3 depuis'); assert.deepStrictEqual(both(3, 5), ['review', 'review'], 'seuil relevé depuis');
  assert.deepStrictEqual([both(undefined, 3), both(undefined, 5)], [['review', 'review'], ['go', 'ok']], 'séance sans seuil figé : seuil actuel'); assert.deepStrictEqual(both(0, 5, 1), ['review', 'review'], 'seuil 0 : une réponse');
  const [strict, loose] = limit(3, 5); assert.match(state([strict], loose).text, /seuil 3/);
  // Écrit au démarrage d'une séance du programme seulement, jamais remplacé, gardé s'il est lisible
  const its = { level: 1, step: 0, role: 'level', ids: ['legext'] }, begun = { ex: {} }, day = plan => ({ adj: { legext: { s: 2 } }, plan });
  L.kneeStart(begun, R({ max: 5 }), 'a', [], day(its)); assert.deepStrictEqual([begun.knees.plan, 'max' in its], [{ ...its, max: 5 }, false]);
  L.kneeStart(begun, R({ max: 3 }), 'a', [], day(begun.knees.plan)); assert.strictEqual(begun.knees.plan.max, 5);
  const loneSes = { ex: {} }; L.kneeStart(loneSes, kneeRehab(), 'a', ['legext'], day()); assert.ok(!('plan' in loneSes.knees), 'suivi libre : rien de figé');
  for (const [max, kept] of [[0, 0], [10, 10], [11, undefined], [2.5, undefined], ['3', undefined], [null, undefined]]) { const p = L.cleanKnees({ ...begun.knees, plan: { ...its, max } }).plan; assert.deepStrictEqual(p, kept === undefined ? its : { ...its, max: kept }); }

  // Étapes et niveaux suivants. 2d facultative, 3c dernière étape
  const step = (level, n, o = {}, d = 7, at = start) => state([ses(0, { p: { level, step: n, ids: ['hack'] }, r: [3, 6], ...o })], R({ level, step: n, at, dose: { [level]: [{ id: 'hack', s: 2 }] } }), d);
  // Dose changée depuis la séance jugée : une séance à ces réglages d'abord, sans perdre l'ancienneté de l'étape ni un signal
  for (const dose of [[{ id: 'gobletsquat', s: 3 }, { id: 'legext', s: 2 }], [{ id: 'gobletsquat', s: 2 }], [{ id: 'gobletsquat', s: 2 }, { id: 'hack', s: 2 }]]) { const x = S({ plan: { dose: { 1: dose } } }); assert.deepStrictEqual([x.state, x.next, x.todo], ['hold', null, ['première séance avec ces réglages']]); assert.strictEqual(S({ plan: { dose: { 1: dose } }, peak: { l: 9, r: 1 } }).state, 'review'); }
  assert.deepStrictEqual([[1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [2, 3]].map(x => step(...x).next), [{ step: 2 }, { level: 2 }, { step: 1 }, { step: 2 }, { level: 3 }, { level: 3 }]);
  const young = step(1, 2, {}, 7, on(1)); assert.deepStrictEqual([young.state, young.next], ['hold', null]); assert.ok(young.todo.some(t => /niveau/.test(t)));
  assert.strictEqual(step(1, 0, {}, 7, on(1)).state, 'go', 'délai du niveau : seulement pour en changer');
  const zero = state([], R({ level: 0 })); assert.deepStrictEqual([zero.state, zero.next], ['missing', null]);

  // Sauts : réceptions propres au lieu du RIR, autre sport renseigné, force maintenue tolérée
  const jump = (n, o) => ses(0, { p: { level: 3, step: n, role: 'jump', ids: ['snapdown'] }, r: [5, 8], rir: null, ok: true, sport: 'no', ...o }), J = (o, more = [], n = 0) => state([jump(n, o), ...more], R({ level: 3, step: n }));
  assert.deepStrictEqual([J().state, J().next, J({ sport: 'old' }).state], ['go', { step: 1 }, 'go']);
  const top = J({}, [], 2); assert.deepStrictEqual([top.state, top.next], ['go', null]); assert.match(top.text, /Dernière étape du programme tolérée/); assert.doesNotMatch(top.text, /guéri|sport|compétition/i);
  assert.strictEqual(J({ sport: 'recent' }).state, 'missing'); assert.strictEqual(J({ sport: undefined }).state, 'missing'); assert.match(J({ sport: undefined }).text, /sport/);
  assert.strictEqual(J({ ok: undefined }).state, 'missing'); assert.match(J({ ok: undefined }).text, /réceptions/i);
  const rough = J({ ok: false }); assert.strictEqual(rough.state, 'hold'); assert.ok(rough.todo.some(t => /réceptions propres/i.test(t)));
  const force = (d, o) => ses(d, { p: { level: 2, step: 2, role: 'force', ids: ['squat'] }, r: [3, 6], ...o });
  const bad = J({}, [force(2, { peak: { l: 6, r: 1 } })]); assert.strictEqual(bad.state, 'review'); assert.match(bad.text, /force.*genou gauche à 6/i); assert.match(bad.text, END);
  assert.strictEqual(J({}, [force(2, { peak: { l: 6, r: 1 } }), force(4)]).state, 'go', 'dernière séance de force seulement'); assert.deepStrictEqual([J({}, [force(2, { post: null })]).state, J({}, [force(2, { post: null })]).todo], ['missing', ['séance de force, genou gauche le lendemain', 'séance de force, genou droit le lendemain']], 'force sans lendemain : aucune hausse des sauts');
  assert.strictEqual(J({}, [force(-7, { peak: { l: 6, r: 1 } })]).state, 'go', 'force d\'un passage précédent au niveau 3');
  const first = state([force(2, { peak: { l: 6, r: 1 } })], R({ level: 3, step: 0 })); assert.strictEqual(first.state, 'review'); assert.ok(first.todo.some(t => /première séance/.test(t)));
  assert.strictEqual(J({}, [open(3, hurt, force)]).state, 'review'); assert.match(J({}, [open(3, hurt, force)]).text, /^Séance de force, .*9\/10/); assert.deepStrictEqual([J({}, [open(3, {}, force)]).todo, J({}, [open(3, {}, force)]).open], [[], true], 'force non terminée'); for (const [o, want] of [[{ sport: undefined }, true], [{ ok: undefined }, true], [{ sport: 'recent' }, false]]) assert.strictEqual(!!J(o).ask, want, JSON.stringify(o));
  assert.deepStrictEqual(state([open(3, {}, force)], R({ level: 3 })).todo, ['première séance à cette étape']); assert.match(state([open(3, {}, force)], R({ level: 3 })).text, /^Il manque : première séance à cette étape\. Séance non terminée\./);

  // Retour après une interruption jamais confirmée : nouvelle séance à cette étape, puis 7 jours depuis le retour
  const twice = (level, n, d) => state([0, 29].map(x => ses(x, { p: { level, step: n, ids: ['hack'] }, r: [3, 6] })), R({ level, step: n, dose: { [level]: [{ id: 'hack', s: 2 }] } }), d);
  const backJump = state([jump(0), force(29)], R({ level: 3, step: 0 }), 30); assert.deepStrictEqual([backJump.state, backJump.next], ['missing', null], 'sauts : la réussite date d\'avant l\'arrêt'); assert.match(backJump.text, /première séance à cette étape/i);
  for (const [level, n] of [[1, 0], [2, 2]]) for (const d of [30, 35]) assert.deepStrictEqual([twice(level, n, d).state, twice(level, n, d).next, twice(level, n, d).todo], ['hold', null, ['7 jours depuis la reprise']], level + ' ' + d);
  assert.deepStrictEqual([twice(1, 0, 36).next, twice(2, 2, 36).next], [{ step: 1 }, { level: 3 }], '7 jours depuis le retour');
  assert.deepStrictEqual([21, 27].map(d => state([ses(20)], R(), d).state), ['hold', 'go'], 'première séance 20 jours après le début du plan');
  assert.match(twice(1, 0, 43).text, /^Reprise à réévaluer : 14 jours/, 'nouvelle interruption en cours');

  // Test avant un niveau supérieur
  assert.ok(L.levelCheck(R({ max: 5 }), { l: 4, r: 1 }, 2).length, 'seuil 5, test à 4 : refusé');
  assert.ok(L.levelCheck(R({ max: 2 }), { l: 3, r: 0 }, 2).length, 'seuil 2, test à 3 : refusé');
  assert.ok(L.levelCheck(R({ level: 2, step: 2 }), { l: 2, r: 2 }, 2).some(t => /force/i.test(t)));
  assert.deepStrictEqual(L.levelCheck(R(), { l: 3, r: 0 }, 1), []);
  for (const v of [undefined, null, '']) assert.deepStrictEqual(L.levelCheck(R(), { l: 1, r: v }, 2), ['test du genou droit'], 'note absente, jamais 0');
  assert.strictEqual(L.levelCheck(R(), undefined, 2).length, 2);
  const full = { l: 2, r: 2, force: { n: 'Presse sur une jambe', target: 60, got: 60 }, land: true }, two = (o, slots = 2, n = 2) => L.levelCheck(R({ level: 2, step: n }), { ...full, ...o }, slots);
  assert.deepStrictEqual([two({}), two({}, 3, 3)], [[], []]);
  for (const [x, re] of [[two({}, 2, 1), /2c/], [two({ force: { ...full.force, got: 59 } }), /force/], [two({ force: { ...full.force, target: null } }), /force/], [two({ force: { ...full.force, n: ' ' } }), /force/], [two({ force: { n: 'x', target: 0, got: 0 } }), /force/], [two({ land: undefined }), /réception/], [two({}, 1), /séances/]]) { assert.strictEqual(x.length, 1, x.join()); assert.match(x[0], re); }

  // Passages : une seule chose change, l'ancien réglage n'est jamais modifié
  const m = L.planMove(R({ step: 0 }), { step: 1 }, { today: '2027-01-12', why: 'critères réunis', lib: LIB });
  assert.deepStrictEqual([m.plan.step, m.plan.stepAt, m.plan.dose, m.hist.length], [1, '2027-01-12', R({}).plan.dose, 1], 'seules les répétitions changent');
  assert.deepStrictEqual(m, { ...R({ step: 1, stepAt: '2027-01-12' }), hist: [{ at: '2027-01-12', what: 'étape', from: '1a', to: '1b', why: 'critères réunis' }] });
  const go = (p, to, o) => { const was = R(p), copy = clone(was), out = L.planMove(was, to, { today: '2027-01-12', why: 'x', lib: LIB, ...o }); assert.deepStrictEqual(was, copy, 'jamais modifié sur place'); return out; };
  const D2 = [{ id: 'hack', s: 3 }], D3 = [{ id: 'snapdown', s: 3 }], up = go({ step: 2 }, { level: 2 }, { dose: D2 });
  assert.deepStrictEqual([up.plan.level, up.plan.step, up.plan.at, up.plan.stepAt, up.plan.dose, 'force' in up.plan], [2, 0, '2027-01-12', '2027-01-12', { ...plan.dose, 2: D2 }, false]);
  assert.deepStrictEqual(up.hist, [{ at: '2027-01-12', what: 'niveau', from: '1c', to: '2a', why: 'x' }]);
  const at2 = { level: 2, step: 2, dose: { ...plan.dose, 2: D2 } }, at3 = go(at2, { level: 3 }, { dose: D3, manual: true });
  assert.deepStrictEqual([at3.plan.force, at3.plan.dose[2], at3.plan.dose[3], at3.hist[0].manual], [{ step: 2, dose: D2 }, D2, D3, true], 'force gardée au niveau 3');
  const down = go({ ...at3.plan }, { level: 1, step: 1 }); assert.deepStrictEqual([down.plan.level, down.plan.step, down.plan.force, down.plan.dose[1]], [1, 1, { step: 2, dose: D2 }, plan.dose[1]], 'redescendre garde la force et la dose connue');
  assert.ok(!('force' in go(at2, { level: 1 }).plan), 'redescendre du niveau 2 : aucune force à garder');
  assert.ok(!('manual' in go({}, { step: 1 }, { manual: false }).hist[0]));
  const same = R({ step: 1 }); for (const to of [null, {}, { step: 1 }, { step: 3 }, { step: -1 }, { step: 0.5 }, { level: 4 }, { level: 1, step: 1 }, { level: 0, step: 1 }]) assert.strictEqual(L.planMove(same, to, { today: '2027-01-12', why: 'x', lib: LIB }), same, JSON.stringify(to));
  assert.strictEqual(L.planMove(same, { level: 2 }, { today: '2027-01-12', why: 'x', lib: LIB, dose: [{ id: 'hack', s: 0 }] }), same, 'dose illisible : rien ne change');
  const doses = { ...plan.dose, 2: D2, 3: D3 }, kept = (p, to, o) => { const r = R(p); return L.planMove(r, to, { today: '2027-01-12', why: 'x', lib: LIB, ...o }) === r; };
  assert.ok(kept({ dose: doses }, { level: 3 }), 'deux niveaux d\'un coup'); assert.ok(kept({ level: 0, dose: doses }, { level: 2 })); assert.strictEqual(go({ level: 3, dose: doses }, { level: 0 }).plan.level, 0, 'redescendre : autant de niveaux que voulu');
  assert.ok(kept({}, { level: 2 }), 'aucune dose pour ce niveau'); assert.ok(kept({ level: 0, dose: {} }, { level: 1 })); assert.ok(kept({ level: 3, dose: { 3: D3 } }, { level: 1 }), 'en descendant aussi');
  assert.strictEqual(go({ dose: doses }, { level: 2 }).plan.dose[2][0].id, 'hack', 'dose gardée d\'un passage précédent'); assert.strictEqual(go({ dose: {} }, { level: 0 }).plan.level, 0, 'niveau 0 : sans dose');
  assert.ok(kept({}, { level: 2 }, { dose: [{ id: 'gobletsquat', s: 2 }] }), 'exercice d\'un autre niveau'); assert.ok(kept({}, { step: 1 }, { today: 'hier' }));
  const long = go({ hist: Array.from({ length: 200 }, (_, i) => ({ at: start, what: 'n' + i })) }, { step: 1 }).hist; assert.deepStrictEqual([long.length, long[0].what, long.at(-1).what], [200, 'n1', 'étape']);
  // Noms d'étapes écrits dans l'historique : ceux du catalogue, toutes les étapes atteignables
  LIB.KNEE_PLAN.levels.forEach((lv, level) => { const from = { level: level === 3 ? 2 : 3, dose: doses }; lv.steps.forEach((st, n) => assert.deepStrictEqual([go(from, { level, step: n }).hist[0].from, go(from, { level, step: n }).hist[0].to], [level === 3 ? '2a' : '3a', st.id])); assert.ok(kept(from, { level, step: lv.steps.length })); });

  // Interruption : 14 jours sans séance du programme
  const logsAt = d => Object.fromEntries([ses(-d)]), now = noon(0);
  assert.strictEqual(L.kneeBreak(logsAt(14), plan, now), 14); assert.strictEqual(L.kneeBreak(logsAt(13), plan, now), 0);
  assert.strictEqual(L.kneeBreak({}, plan, noon(20)), 20, 'aucune séance : depuis le début du plan'); assert.strictEqual(L.kneeBreak({}, plan, noon(13)), 0);
  assert.strictEqual(L.kneeBreak({ ...logsAt(20), ...Object.fromEntries([ses(-3, { p: { level: 2, step: 2, role: 'force', ids: ['squat'] } })]) }, plan, now), 0, 'toute séance du programme compte');
  const free = ses(-3); delete free[1].knees.plan; assert.strictEqual(L.kneeBreak({ ...logsAt(20), ...Object.fromEntries([free]) }, plan, now), 20, 'séance hors programme');
  assert.deepStrictEqual([13, 14].map(d => L.kneeBreak(logsAt(20), { ...plan, resumeAt: start }, noon(d))), [0, 14], 'compté depuis la reprise'); assert.strictEqual(L.kneeBreak(logsAt(14), { ...plan, resumeAt: on(-30) }, now), 14);
  const old = R(), back = L.planResume(old, on(20)); assert.deepStrictEqual(old, R()); for (const v of [undefined, null, 'hier', '2027-02-30']) assert.strictEqual(L.planResume(old, v), old, 'date illisible : rien ne change');
  assert.deepStrictEqual(back, { ...R({ stepAt: on(20), resumeAt: on(20) }), hist: [{ at: on(20), what: 'reprise' }] });
  const again = state([ses(0)], back, 20); assert.strictEqual(again.state, 'missing'); assert.match(again.text, /première séance/i);
  assert.deepStrictEqual(L.cleanRehab(clone(back), LIB), back, 'reprise gardée'); assert.strictEqual(L.cleanPlan({ ...plan, resumeAt: 'hier' }, LIB), null);

  // Relevés : réponses des sauts gardées, valeur inconnue retirée
  const knees = jump(0)[1].knees; assert.deepStrictEqual(L.cleanKnees(clone(knees)), knees); assert.strictEqual(L.cleanKnees({ ...knees, ex: { snapdown: { ok: false } } }).ex.snapdown.ok, false);
  for (const v of ['oui', true, null]) assert.ok(!('sport' in L.cleanKnees({ ...knees, sport: v }))); for (const v of ['oui', 1, null]) assert.ok(!('ok' in L.cleanKnees({ ...knees, ex: { snapdown: { l: 1, ok: v } } }).ex.snapdown));
}

// Rééducation genou, passe finale : enchaînements complets par les boutons et champs de l'appli. Séances, notes et charges fictives
{
  const vm = require('vm'), fs = require('fs'), box = () => ({ addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], style: {}, classList: { toggle() {} }, dataset: {}, matches: () => false, appendChild() {}, focus() {}, scrollIntoView() {}, remove() {}, closest: () => null });
  // Appli entière sauf le démarrage, horloge réglable par at()
  const open = () => {
    const on = {}, ctx = vm.createContext({ assert, on, structuredClone, CIQUAL: [], bodySvg: () => '', navigator: {}, URL, setInterval() {}, setTimeout() {}, location: { hash: '' }, history: {}, localStorage: { getItem: () => null, setItem() {} }, window: { scrollTo() {}, addEventListener() {} },
      document: { ...box(), querySelector: box, body: box(), createElement: box, addEventListener: (n, f) => { on[n] = f; }, currentScript: { src: 'https://exemple.test/app.js?v=0' }, activeElement: null } });
    vm.runInContext('{ const R = Date; let now = 0; Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }; globalThis.at = s => { now = new R(s).getTime(); }; } at("2027-01-04T18:00:00");', ctx);
    for (const name of ['logic', 'programme-defaut', 'catalogue', 'app']) { const src = fs.readFileSync(__dirname + '/' + name + '.js', 'utf8'); vm.runInContext(name === 'app' ? src.slice(0, src.indexOf("if ('serviceWorker' in navigator")) : src, ctx); }
    const TOOLS = `
      let asked = [], yes = true; confirm = t => { asked.push(t); return yes; }; alert = confirm; render = () => { applyNext(); ui.drawn = today(); }; planShow = isoShow = showErr = showSessionEnd = startRest = () => {};
      const strip = h => h.replace(/<option.*?<\\/select>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\\s+/g, ' '), same = (a, b, ...t) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), ...t);
      const tap = (a, v, o) => on.click({ target: { closest: () => ({ dataset: { a, ...(v !== undefined && { v: String(v) }), ...o } }) } });
      const field = (tagName, dataset, value, checked = true) => on[tagName === 'INPUT' ? 'input' : 'change']({ target: { tagName, dataset, value: String(value), checked } });
      const put = (kp, value, v = value) => field('SELECT', { kp, v: String(v) }, value), type = (kp, value, v) => field('INPUT', { kp, ...(v && { v }) }, value), sides = (o, pair) => pair.forEach((n, i) => n !== null && field('SELECT', { ...o, side: 'lr'[i] }, n));
      const start = (program = DEFAULT_PROGRAM) => { db = blank(); db.profile = { prenom: '', sexe: 'h', taille: 175, start: '2026-12-14', trackedZones: [] }; db.program = JSON.parse(JSON.stringify(program)); applyProgram(); };
      const knees = () => { ui.tab = 'prof'; ui.profSec = 'knees'; ui.kneeMode = 'plan'; }, fill = (exs, k = '') => exs.forEach(([id, s, sec, n]) => { put(k + 'ex', '', id); type(k + 's', s, id); if (sec) { type('sec', sec, id); type('n', n, id); } });
      const send = () => { tap('kp-view'); assert.ok(!ui.err.knee, ui.err.knee); const lack = planLack(ui.kp); tap('kp-ok', lack.length ? 'manual' : 'ok'); assert.ok(!ui.kp, ui.err.knee); return lack; };
      const guided = (level, exs, slots) => { knees(); tap('kp-start'); put('sides', 'b'); type('ref', 'Marche'); put('max', 4); put('level', level); tap('kp-all'); fill(exs); if (slots) put('slots', slots); send(); };
      const levelUp = (n, exs, force) => { knees(); tap('kp-level', n); sides({ kp: 'test' }, [1, 1]); if (force) { type('force', 'Presse', 'n'); type('force', 100, 'target'); type('force', 120, 'got'); put('land', 'oui'); } fill(exs); return send(); };
      const edit = f => { knees(); tap('kp-edit'); f(); return send(); };
      // Séance entière. peak : notes de tous les exercices suivis, ou par exercice ; stop : exercice arrêté pour douleur ; done false : jamais terminée
      const session = (day, sid, { pre = [1, 1], peak = [1, 1], kg = {}, stop, sport = 'no', done = true, h = 18 } = {}) => {
        at(day + 'T' + h + ':00:00'); Object.assign(ui, { tab: 'work', sid, open: null, focus: false });
        const { exs, key, log, s } = sessionState(), jump = exs.some(e => e.jump);
        if (exsOf(s, log).some(e => e.rehab)) sides({ knee: 'pre' }, pre); if (jump) field('SELECT', { knee: 'sport' }, sport);
        for (const e of exs) {
          for (let i = 0; i < plannedSets(key, e); i++) { const x = setAt(log.ex[e.id] ||= [], i); Object.assign(x, { kg: kg[e.id] ?? hintFor(e, sid).kg ?? 20, reps: rangeFor(week(), e)[1], ...(!e.jump && { rir: 3 }) }, stop === e.id && { stop: true, why: 'pain', rir: undefined }); toggleSet(e.id, i); }
          const note = Array.isArray(peak) ? peak : peak[e.id] || [1, 1]; if (e.rehab) sides({ knee: 'ex', kx: e.orig || e.id }, note); if (e.jump) field('SELECT', { knee: 'ex', kx: e.id, f: 'ok' }, true);
        }
        at(day + 'T' + (h + 1) + ':00:00'); if (done) tap('finish');
      };
      const nextDay = (day, pair) => { at(day + 'T19:30:00'); const k = kneePending(db.logs, Date.now()); document.querySelectorAll = () => pair.map((value, i) => ({ value: String(value), dataset: { side: 'lr'[i] } })); tap('knee-post', undefined, { k }); document.querySelectorAll = () => []; return k; };
      const exOf = (sid, id) => exsOf(P.sessions.find(s => s.id === sid), db.logs[wk() + '|' + sid]).find(e => e.id === id), hint = (sid, id) => hintFor(exOf(sid, id), sid);
      const page = sid => { Object.assign(ui, { tab: 'work', sid, open: null, focus: false }); return viewWork(); }, card = () => { knees(); return viewKnees(); }, home = () => { ui.tab = 'dash'; return viewKneeCard() + viewPlanHome() + viewIso(); };
      const off = sid => exsOf(P.sessions.find(s => s.id === sid), {}).filter(e => e.rehab?.off).map(e => e.id), shown = sid => exsOf(P.sessions.find(s => s.id === sid), {}).filter(e => !e.rehab?.off).map(e => e.id);
      // Niveau 1, deux exercices, une séance tolérée et au but
      const G = [['gobletsquat', 2], ['legext', 2]], first = (o, morrow = [1, 1]) => { start(); at('2027-01-04T18:00:00'); guided(1, G, 2); session('2027-01-05', 'mardi', { kg: { gobletsquat: 20, legext: 30 }, ...o }); if (morrow) nextDay('2027-01-06', morrow); };
      // Niveau 3, étape 3a : sauts le mardi, force le vendredi
      const third = () => { first(); at('2027-01-07T10:00:00'); levelUp(2, [['squat', 3]]); session('2027-01-08', 'vendredi', { kg: { squat: 80 } }); nextDay('2027-01-09', [1, 1]); at('2027-01-10T10:00:00'); levelUp(3, [['chute1', 3]], true); };
      const plan = () => db.rehab.plan, last = () => db.rehab.hist.at(-1);
    `;
    return code => vm.runInContext(`{ ${TOOLS} ${code} }`, ctx);
  };
  const CASES = {};

  // 1. Reprise après une pause : délais remis à zéro, nouvelle séance demandée, charges à retrouver, signaux de la pause gardés
  CASES['1 pause origine, douleur'] = `first(); tap('kp-pause', 'orig'); session('2027-01-08', 'vendredi', { peak: [9, 9], stop: 'split' }); nextDay('2027-01-09', [8, 8]); at('2027-01-12T10:00:00');
    tap('kp-back'); same([planNow().state, planNow().next, plan().stepAt, plan().resumeAt, last().what], ['review', null, '2027-01-12', '2027-01-12', 'fin de pause']); assert.match(planNow().text, /9\\/10/); assert.match(planNow().text, /de 1 à 8\\/10/); assert.match(home(), /Charge à revoir/);
    tap('kp-next', 1); assert.strictEqual(plan().step, 0); same([hint('mardi', 'gobletsquat').kg, !!hint('mardi', 'gobletsquat').rise], [null, false]);
    // Nouvelle séance tolérée à cette étape : signal levé, puis 7 jours depuis la reprise
    session('2027-01-12', 'mardi', { kg: { gobletsquat: 18, legext: 25 } }); nextDay('2027-01-13', [1, 1]); same([planNow().state, planNow().todo], ['hold', ['7 jours à cette étape']]); at('2027-01-19T10:00:00'); same(planNow().next, { step: 1 });`;
  CASES['1 pause de côté, lendemain pire'] = `first(); tap('kp-pause', 'aside'); session('2027-01-08', 'vendredi'); nextDay('2027-01-09', [8, 8]); at('2027-01-12T10:00:00'); tap('kp-back'); same([planNow().state, planNow().next], ['review', null]); assert.match(home(), /Charge à revoir/);`;
  CASES['1 signe d\'alerte puis reprise'] = `first(); at('2027-01-12T10:00:00'); tap('kp-sign', 2); at('2027-01-14T10:00:00'); tap('kp-back'); same([planNow().state, planNow().next], ['missing', null]); same([hint('vendredi', 'gobletsquat').kg, !!hint('vendredi', 'gobletsquat').rise], [null, false]);
    // Pause et reprise le jour même de la séance : elle ne compte plus comme nouvelle séance
    first({}, null); tap('kp-sign', 2); tap('kp-back'); nextDay('2027-01-06', [1, 1]); at('2027-01-13T10:00:00'); same([planNow().state, planNow().next, !!hint('mardi', 'gobletsquat').rise], ['missing', null, false]);
    session('2027-01-13', 'vendredi', { kg: { gobletsquat: 18, legext: 25 } }); nextDay('2027-01-14', [1, 1]); same(planNow().next, { step: 1 }, 'séance faite après la reprise');`;
  // Pause pour signe d'alerte, programme changé, réglages confirmés : la consigne et la question restent jusqu'à la reprise
  CASES['1 signe d\'alerte et réglages confirmés'] = `first(); tap('kp-sign', 0); assert.match(card(), /le 15 ou le 112/); const p = JSON.parse(JSON.stringify(db.program)), m = p.sessions.find(s => s.id === 'mardi'); m.ex = m.ex.filter(e => e.id !== 'hack'); installEdit(db, p, wk()); applyProgram(); edit(() => put('slots', 2)); same([last().what, plan().pause], ['réglages', 'aside']);
    assert.match(card(), /le 15 ou le 112/); assert.match(home(), /le 15 ou le 112/); asked = []; tap('kp-back'); assert.match(asked[0], /As-tu pris l'avis d'un professionnel de santé/); assert.doesNotMatch(card(), /le 15 ou le 112.*En pause|En pause/);
    // Pause simple après la reprise : l'ancien signe ne revient pas
    tap('kp-pause', 'orig'); asked = []; tap('kp-back'); assert.doesNotMatch(asked[0], /As-tu pris l'avis/);`;
  CASES['1 niveau 0'] = `start(); at('2027-01-04T18:00:00'); guided(0, [['spanish_hold', 3, 45, 1]]); for (let d = 4; d < 12; d++) db.daily['2027-01-' + String(d).padStart(2, '0')] = { iso: { max: 4, pre: { ref: 'Marche', l: 1, r: 1 }, peak: { l: 1, r: 1 }, takes: [{ at: Date.parse('2027-01-' + String(d).padStart(2, '0') + 'T08:00:00'), id: 'spanish_hold', s: 3, sec: 45 }], post: { ref: 'Marche', l: 1, r: 1, at: 9 } } };
    at('2027-01-12T08:00:00'); same(planNow().next, { level: 1 }); tap('kp-pause', 'orig'); session('2027-01-12', 'mardi', { peak: [9, 9] }); nextDay('2027-01-13', [8, 8]); tap('kp-back'); same([planNow().state, planNow().next], ['review', null]); assert.match(planNow().text, /9\\/10/); tap('kp-level', 1); assert.ok(planLack(ui.kp).includes('charge à revoir'));`;

  // 2. Séance jambes au-delà des créneaux : suivie sans adaptation
  CASES['2 au-delà des créneaux'] = `const p3 = JSON.parse(JSON.stringify(DEFAULT_PROGRAM)), ex = (sid, id) => p3.sessions.find(s => s.id === sid).ex.push({ ...p3.sessions.find(s => s.id === 'mardi').ex.find(e => e.id === id) }); ex('jeudi', 'hack'); ex('vendredi', 'presse');
    start(p3); db.logs['2026-12-28|vendredi'] = { start: Date.parse('2027-01-01T18:00:00'), done: true, date: '2027-01-01', ex: { presse: [1, 2, 3].map(() => ({ kg: 200, reps: 15, rir: 3, done: true })) } }; at('2027-01-04T18:00:00'); guided(1, G, 2); same(kneeSids(P, db.rehab), ['mardi', 'jeudi']);
    session('2027-01-05', 'mardi', { kg: { gobletsquat: 20, legext: 30 } }); nextDay('2027-01-06', [1, 1]); assert.match(page('vendredi'), /Tes genoux avant la séance/); same(exOf('vendredi', 'presse').rehab, {});
    session('2027-01-08', 'vendredi', { peak: { presse: [9, 9] }, kg: { presse: 200 } }); assert.strictEqual(nextDay('2027-01-09', [7, 7]), '2027-01-04|vendredi'); at('2027-01-12T18:00:00');
    const h = hint('vendredi', 'presse'); same([h.kg, !!h.rise, h.knee.state], [200, false, 'review']); same([planNow().state, planNow().next], ['review', null], 'suivie hors plan : à revoir aussi pour le programme');
    same([hint('mardi', 'gobletsquat').kg, !!hint('mardi', 'gobletsquat').rise], [20, false], 'séance hors créneaux : pas une mise de côté');
    // Exercice du programme et du niveau : jamais plus lourd que ce qui a fait mal dans l'autre séance
    start(p3); at('2027-01-04T18:00:00'); guided(1, [['presse', 2]], 2); session('2027-01-05', 'mardi', { kg: { presse: 100 } }); nextDay('2027-01-06', [1, 1]); session('2027-01-08', 'vendredi', { peak: { presse: [9, 9] }, kg: { presse: 60 } }); at('2027-01-12T10:00:00'); assert.strictEqual(hint('mardi', 'presse').kg, 60);
    // Séance laissée ouverte, reprise après une autre qui a fait mal plus léger
    first(); session('2027-01-11', 'mardi', { kg: { gobletsquat: 20, legext: 30 }, done: false, h: 10 }); session('2027-01-13', 'vendredi', { kg: { gobletsquat: 12, legext: 30 }, peak: { gobletsquat: [9, 9] } }); at('2027-01-14T10:00:00'); assert.strictEqual(hint('mardi', 'gobletsquat').kg, 12); start(p3); at('2027-01-04T18:00:00'); guided(1, [['presse', 2]], 2);
    // Pause « quadriceps de côté » : dans toutes les séances jambes
    tap('kp-pause', 'aside'); assert.ok(off('vendredi').includes('presse'));`;

  // 3. Longue interruption : sauts retirés jusqu'à la confirmation, bandeau dans chaque séance du programme
  CASES['3 interruption et sauts'] = `third(); session('2027-01-12', 'mardi'); nextDay('2027-01-13', [1, 1]); session('2027-01-15', 'vendredi', { kg: { squat: 60 } }); nextDay('2027-01-16', [1, 1]); assert.ok(shown('mardi').includes('chute1'));
    at('2027-03-16T10:00:00'); assert.ok(!shown('mardi').includes('chute1')); for (const sid of ['mardi', 'vendredi']) assert.match(page(sid), /Reprise à réévaluer.*data-a="kp-open"/s); assert.doesNotMatch(page('lundi'), /Reprise à réévaluer/); assert.match(strip(page('mardi')), /sauts.*retirés/i);
    const knee = hint('vendredi', 'squat').knee; assert.strictEqual(knee.state, 'hold'); assert.match(knee.text, /Reprise à réévaluer/);
    // Une séance de force faite entre-temps ne ramène pas les sauts : il faut confirmer
    session('2027-03-16', 'vendredi', { kg: { squat: 40 } }); nextDay('2027-03-17', [1, 1]); at('2027-03-23T10:00:00'); assert.ok(!shown('mardi').includes('chute1')); assert.match(card(), /data-a="kp-resume"/); assert.match(home(), /Reprise à réévaluer/);
    tap('kp-resume'); assert.ok(shown('mardi').includes('chute1')); assert.doesNotMatch(page('mardi'), /Reprise à réévaluer/);
    // Séance déjà commencée : contenu figé
    session('2027-03-23', 'mardi', { done: false }); at('2027-03-24T10:00:00'); plan().resumeAt = '2026-01-01'; assert.ok(page('mardi') && exOf('mardi', 'chute1'));`;
  CASES['3 interruption aux niveaux 1 et 2'] = `first(); at('2027-01-26T10:00:00'); assert.match(page('mardi'), /Reprise à réévaluer.*data-a="kp-open"/s); assert.doesNotMatch(page('mardi'), /sauts/); same([hint('mardi', 'gobletsquat').knee.state, hint('mardi', 'gobletsquat').kg], ['hold', null]);`;

  // 4. Un seul bilan : aucune hausse sur un exercice du niveau si la carte dit d'attendre
  CASES['4 autre exercice douloureux'] = `first({ peak: { gobletsquat: [8, 8] } }); at('2027-01-08T10:00:00'); const h = hint('vendredi', 'legext'); same([h.kg, h.target, !!h.rise, h.knee.state], [30, [15, 15], false, 'review']); assert.match(h.knee.text, /Goblet squat/);
    third(); session('2027-01-12', 'mardi', { peak: [8, 8] }); nextDay('2027-01-13', [1, 1]); at('2027-01-15T10:00:00'); same([hint('vendredi', 'squat').kg, !!hint('vendredi', 'squat').rise, hint('vendredi', 'squat').knee.state], [80, false, 'review'], 'saut douloureux, force');`;
  CASES['4 note absente ou fatigue'] = `first({ peak: { gobletsquat: [null, null] } }); at('2027-01-08T10:00:00'); same([!!hint('vendredi', 'legext').rise, hint('vendredi', 'legext').knee.state, planRise()], [false, 'missing', false]);
    first(); at('2027-01-08T10:00:00'); assert.ok(hint('vendredi', 'legext').rise); db.fatigue[wk()] = { count: 2 }; same([!!hint('vendredi', 'legext').rise, hint('vendredi', 'legext').kg, hint('vendredi', 'legext').knee.state], [false, 30, 'hold']); assert.match(hint('vendredi', 'legext').knee.text, /[Ff]atigue/); ui.tab = 'work'; ui.sid = 'vendredi'; ui.open = 'legext'; ui.focus = true; assert.match(viewFocus(), /= Maintenir/); ui.focus = false;
    db.fatigue[wk()].count = 1; assert.ok(hint('vendredi', 'legext').rise);`;
  CASES['4 niveau 3, séance de force sans réponse'] = `third(); session('2027-01-12', 'mardi'); nextDay('2027-01-13', [1, 1]); session('2027-01-15', 'vendredi', { kg: { squat: 60 } }); at('2027-01-19T10:00:00'); same([planNow().state, planNow().next, planNow().ask], ['missing', null, '2027-01-11|vendredi']); nextDay('2027-01-19', [1, 1]); same(planNow().next, { step: 1 });`;
  // Séance de force terminée entre-temps : ni la séance de sauts laissée ouverte ni sa douleur ne sont oubliées
  CASES['4 niveau 3, sauts laissés ouverts'] = `third(); session('2027-01-12', 'mardi', { done: false }); session('2027-01-15', 'vendredi', { kg: { squat: 60 } }); nextDay('2027-01-16', [1, 1]); at('2027-01-19T10:00:00'); same([planNow().state, planNow().next, planNow().open], ['missing', null, true]);
    third(); session('2027-01-12', 'mardi', { done: false, peak: [9, 9] }); session('2027-01-15', 'vendredi', { kg: { squat: 60 } }); nextDay('2027-01-16', [1, 1]); at('2027-01-19T10:00:00'); same([planNow().state, !!hint('vendredi', 'squat').rise], ['review', false]);
    third(); session('2027-01-12', 'mardi', { peak: [9, 9] }); nextDay('2027-01-13', [1, 1]); session('2027-01-15', 'vendredi', { kg: { squat: 60 } }); nextDay('2027-01-16', [1, 1]); tap('kp-pause', 'aside'); tap('kp-back'); same([planNow().state, planNow().next], ['review', null]); assert.match(home(), /Charge à revoir.*9\\/10/s);`;

  // 5. Programme remplacé : réglages à revoir, quadriceps de côté, rien d'ajouté ni proposé
  CASES['5 nouveau cycle au niveau 0'] = `const P1 = generateProgram({ equipment: ['machines', 'poulie', 'halteres', 'banc'], start: '2027-01-04', sexe: 'h' }, LIBRARY).program, P2 = generateProgram({ equipment: ['barre', 'banc', 'machines'], refused: ['hack'], start: '2027-01-11', sexe: 'h' }, LIBRARY).program;
    start(P1); at('2027-01-04T18:00:00'); guided(0, [['spanish_hold', 3, 45, 2]]); assert.doesNotMatch(card(), /Réglages à revoir/); db.next = P2; at('2027-01-11T10:00:00'); applyNext(); same(off('lower-a'), ['squat'], 'quadriceps jamais suivi, de côté aussi'); same(off('lower-b'), ['presse']);
    for (const h of [card(), home(), page('lower-a')]) assert.match(h, /Réglages à revoir/); assert.match(page('lower-a'), /Réglages à revoir.*data-a="kp-open"/s); assert.doesNotMatch(card(), /kp-level|kp-step|kp-next/); assert.match(card(), /data-a="kp-edit"/);
    edit(() => tap('kp-all')); assert.doesNotMatch(card() + home() + page('lower-a'), /Réglages à revoir/); same(off('lower-a'), ['squat']); assert.strictEqual(last().what, 'réglages');`;
  CASES['5 deux séances genou, puis une'] = `first(); const was = db.program, less = JSON.parse(JSON.stringify(was)), leg = less.sessions.find(s => s.id === 'vendredi'); leg.ex = leg.ex.filter(e => e.id !== 'split'); at('2027-01-12T10:00:00'); assert.strictEqual(planNow().next.step, 1); useProgram(less);
    assert.ok(!P.sessions.some(s => s.id === KNEE_SID)); assert.strictEqual(P.sessions.length, 4); assert.strictEqual(planNow().next, null); assert.ok(off('mardi').includes('presse') && !shown('mardi').includes('gobletsquat')); tap('kp-next', 1); assert.strictEqual(plan().step, 0);
    // Réglages : nombre de séances à choisir à nouveau, rien d'enregistré sans confirmation
    knees(); tap('kp-edit'); assert.strictEqual(ui.kp.slots, undefined); tap('kp-view'); assert.match(ui.err.knee, /nombre de séances/); ui.err.knee = ''; put('slots', 1); send(); same([P.sessions.length, shown('mardi').includes('gobletsquat')], [4, true]); assert.strictEqual(JSON.stringify(db.program), JSON.stringify(less));`;
  CASES['5 modifications sans effet'] = `first(); const copy = () => JSON.parse(JSON.stringify(db.program)), of = (p, sid) => p.sessions.find(s => s.id === sid), stale = () => /Réglages à revoir/.test(card());
    let p = copy(); of(p, 'lundi').ex.pop(); of(p, 'mardi').ex.find(e => e.id === 'legcurlassis').s = 4; of(p, 'mardi').ex.reverse(); installEdit(db, p, wk()); applyProgram(); assert.ok(!stale() && shown('mardi').includes('gobletsquat'), 'haut du corps, séries et ordre');
    p = copy(); of(p, 'mardi').ex = of(p, 'mardi').ex.filter(e => e.id !== 'hack'); installEdit(db, p, wk()); applyProgram(); assert.ok(stale(), 'exercice retiré'); db.program = db.prev.program; applyProgram(); assert.ok(!stale(), 'programme d\\'avant retrouvé');
    // Sauvegarde relue, avec ou sans l'empreinte des réglages (V130)
    const back = f => { const d = JSON.parse(JSON.stringify(db)); f(d); return migrate(d, DEFAULT_PROGRAM, today(), LIBRARY); }; same(back(() => {}).rehab, JSON.parse(JSON.stringify(db.rehab))); same(back(d => { delete d.rehab.plan.quads; }).rehab, JSON.parse(JSON.stringify(db.rehab)));
    db = back(d => { d.rehab.plan.quads = 5; }); applyProgram(); assert.ok(stale(), 'empreinte illisible');
    // « Remplacer → Toujours » : le suivi passe au nouvel exercice
    start(); at('2027-01-04T18:00:00'); guided(1, G, 2); tap('kp-pause', 'orig'); Object.assign(ui, { tab: 'work', sid: 'mardi', open: 'hack', swap: 'hack', swapPick: 'fentes', focus: true }); doSwap(true); ui.focus = false; assert.ok(db.rehab.ids.includes('fentes')); assert.ok(!stale());`;

  // « Remplacer → Toujours » : un quadriceps qui prend la place d'un exercice non suivi reste à confirmer
  CASES['5 quadriceps non suivi ajouté par « Remplacer »'] = `first(); at('2027-01-12T10:00:00'); assert.strictEqual(planNow().next.step, 1); Object.assign(ui, { tab: 'work', sid: 'vendredi', open: 'hipthrust', swap: 'hipthrust', swapPick: 'fentesbulgares', focus: true }); doSwap(true); ui.focus = false;
    assert.ok(db.program.sessions.find(s => s.id === 'vendredi').ex.some(e => e.id === 'fentesbulgares')); assert.match(card(), /Réglages à revoir/); assert.ok(off('vendredi').includes('fentesbulgares')); assert.strictEqual(planNow().next, null);`;

  // 6. Hausse par les réglages : mêmes critères qu'une montée
  CASES['6 hausse sans critères'] = `first({ peak: { legext: [9, 9] } }, [6, 6]); asked = []; const lack = edit(() => { type('s', 5, 'gobletsquat'); type('s', 5, 'legext'); put('slots', 3); put('max', 9); }); assert.ok(lack.includes('charge à revoir') && lack.some(t => /une seule hausse à la fois/.test(t) && /séries/.test(t) && /séances/.test(t) && /seuil/.test(t)), lack.join());
    assert.strictEqual(asked.length, 1); assert.match(asked[0], /Critères manquants.*Changer quand même/s); same([last().what, last().manual], ['réglages', true]); assert.match(last().why, /^Critères manquants/);
    // Refusée : rien ne change
    first(); yes = false; knees(); tap('kp-edit'); type('s', 3, 'legext'); tap('kp-view'); same(planLack(ui.kp), ['7 jours à cette étape']); assert.match(viewKnees(), /Critères manquants.*Changer quand même/s); tap('kp-ok', 'manual'); same(plan().dose[1].map(x => x.s), [2, 2]); yes = true; ui.kp = null;
    // Tous les critères réunis : confirmation simple, puis nouvelle séance avant toute autre hausse
    at('2027-01-12T10:00:00'); same(edit(() => type('s', 3, 'legext')), []); assert.ok(!('manual' in last())); same([planNow().next, !!hint('mardi', 'gobletsquat').rise], [null, false]); assert.ok(edit(() => put('max', 5)).length);
    // Réduire reste libre, même en « charge à revoir »
    first({ peak: { legext: [9, 9] } }); at('2027-01-08T10:00:00'); delete plan().resumeAt; delete plan().newAt; same(edit(() => { type('s', 1, 'gobletsquat'); put('max', 3); }), []); assert.ok(!('manual' in last())); same(['resumeAt' in plan(), 'newAt' in plan(), plan().stepAt], [false, false, '2027-01-04'], 'réglage baissé : aucun délai remis à zéro');
    // Exercice du programme repris : son ancienne charge revient
    assert.ok(edit(() => field('INPUT', { kp: 'id', v: 'presse' }, '') || on.change({ target: { tagName: 'INPUT', dataset: { kp: 'id', v: 'presse' }, value: 'on', checked: false } })).includes('charge à revoir'));`;

  // 7. Signaux gardés après un changement d'étape ou de niveau
  CASES['7 lendemain noté après le changement'] = `first({}, null); at('2027-01-06T08:00:00'); tap('kp-step', 1); nextDay('2027-01-06', [6, 6]); same([plan().step, planNow().state], [1, 'review']); assert.match(home(), /Charge à revoir/); assert.match(card(), /Charge à revoir.*de 1 à 6\\/10/s);
    tap('kp-level', 2); assert.ok(planLack(ui.kp).includes('charge à revoir')); sides({ kp: 'test' }, [1, 1]); fill([['squat', 3]]); send(); same([plan().level, planNow().state], [2, 'review']); assert.match(home(), /Charge à revoir/);
    session('2027-01-08', 'vendredi', { kg: { squat: 40 } }); nextDay('2027-01-09', [1, 1]); assert.strictEqual(planNow().state, 'hold', 'séance finie au nouveau niveau');
    first({ peak: [9, 9] }); levelUp(0, [['spanish_hold', 3, 45, 1]]); same([plan().level, planNow().state], [0, 'review']);`;

  // 8. Force du niveau 3 réglable
  CASES['8 dose de force'] = `third(); knees(); tap('kp-edit'); assert.match(viewKnees(), /séance de force.*Back squat/s); assert.match(viewKnees(), /data-kp="fs" data-v="squat" value="3"/); type('fs', 7, 'squat'); tap('kp-view'); assert.match(ui.err.knee, /Back squat.*1 à 5/); type('fs', 2, 'squat'); same(send(), []); same(plan().force, { step: 0, dose: [{ id: 'squat', s: 2 }] }); assert.match(last().why, /Back squat 3 → 2 séries/);
    same(plan().dose[3], [{ id: 'chute1', s: 3 }]); assert.ok(edit(() => type('fs', 4, 'squat')).length, 'hausse : critères'); edit(() => { on.change({ target: { tagName: 'INPUT', dataset: { kp: 'fex', v: 'squat' }, value: 'on', checked: false } }); fill([['frontsquat', 2]], 'f'); }); at('2027-01-11T10:00:00'); same(exOf('vendredi', 'frontsquat').rehab.s, 2);
    knees(); tap('kp-edit'); on.change({ target: { tagName: 'INPUT', dataset: { kp: 'fex', v: 'frontsquat' }, value: 'on', checked: false } }); tap('kp-view'); assert.match(ui.err.knee, /exercice de force/); ui.kp = null; ui.err.knee = '';`;

  // 9. Décisions visibles après l'arrêt
  CASES['9 historique après l\'arrêt'] = `start(); at('2027-01-04T18:00:00'); assert.strictEqual(viewKneeStats(), ''); guided(1, G, 2); assert.match(viewKneeStats(), /Historique des décisions/); tap('kp-step', 1); tap('kp-stop'); assert.ok(!db.rehab.plan && !db.rehab.on); assert.match(viewKneeStats(), /<details class="more"><summary>Historique des décisions · 3.*choix manuel.*Critères manquants/s);`;

  // Points mineurs
  CASES['10 séance trop proche'] = `const near = (plan, n = 1) => kneeSoon({ a: { start: Date.now() - 36e5, ex: { presse: Array(n).fill({ kg: 60, reps: 8, done: true }) }, knees: { adj: { presse: {} }, ...(plan && { plan }) } } }, Date.now(), true); assert.match(near(), /genou il y a 1 h/); assert.strictEqual(near(undefined, 0), null); assert.match(near({ role: 'jump' }), /sauts/); start(); at('2027-01-04T18:00:00'); guided(1, G, 2); tap('kp-pause', 'orig'); session('2027-01-08', 'vendredi'); at('2027-01-09T10:00:00'); tap('kp-back'); at('2027-01-10T10:00:00'); assert.match(page('mardi'), /Séance genou trop proche/);`;
  CASES['11 sauvegarde abîmée'] = `first({}, null); const d = JSON.parse(JSON.stringify(db)); d.logs['2027-01-04|mardi'].knees.plan.level = 0; db = migrate(d, DEFAULT_PROGRAM, today(), LIBRARY); applyProgram(); assert.ok(!db.logs['2027-01-04|mardi'].knees.plan); page('mardi'); const p = level => cleanKnees({ adj: {}, plan: { level, step: 0, role: 'level', ids: [] } }).plan; same([0, 1, 3, 4].map(n => !!p(n)), [false, true, true, false]);`;
  CASES['12 signe d\'alerte avant tout programme'] = `start(); at('2027-01-04T18:00:00'); knees(); tap('kp-sign', 1); tap('kp-mode', 'plan'); asked = []; yes = false; tap('kp-start'); assert.ok(!ui.kp); assert.match(asked[0], /Consulter dans la journée.*professionnel de santé/s); yes = true; tap('kp-start'); assert.ok(ui.kp); ui.kp = null; asked = []; tap('kp-start'); assert.strictEqual(asked.length, 0, 'confirmé une fois'); ui.kp = null;`;
  CASES['13 un seul exercice à la fois'] = `first(); at('2027-01-08T10:00:00'); for (const id of ['gobletsquat', 'legext']) assert.match(hint('vendredi', id).text, /^Hausse possible.*Un seul exercice à la fois\\.$/); db.logs['2027-01-04|mardi'].ex.gobletsquat[1].reps = 12; assert.doesNotMatch(hint('vendredi', 'legext').text, /Un seul/);`;
  CASES['14 une seule carte pour le lendemain'] = `first({}, null); at('2027-01-06T19:00:00'); assert.match(home(), /Comment vont tes genoux/); assert.doesNotMatch(home(), /Rééducation · étape/); first({ peak: [8, 8] }, null); at('2027-01-06T19:00:00'); assert.match(home(), /Charge à revoir/, 'un signal connu reste affiché');
    first({ peak: { gobletsquat: [null, 1] } }); assert.match(home(), /Compléter le relevé/, 'carte du lendemain partie');`;
  const css = fs.readFileSync(__dirname + '/index.html', 'utf8'), app = fs.readFileSync(__dirname + '/app.js', 'utf8');
  CASES['15 et 16 guide de tempo'] = () => { assert.match(css, /@media\(max-height:\d+px\) and \(orientation:landscape\)\{\.guide/); assert.match(app, /Fini, noter mes reps/); assert.doesNotMatch(app, /g-end" autofocus>Terminer la série/); };
  for (const code of Object.values(CASES)) if (typeof code === 'function') code(); else open()(code);
}

// Rééducation genou, niveau 0 : journées de prises. Dates, doses et notes fictives
{
  const start = '2027-01-04', on = d => L.addDays(start, d), at = d => Date.parse(on(d) + 'T08:00:00'), want = { id: 'chaise_hold', s: 3, sec: 30, n: 2 };
  const plan = { on: true, level: 0, step: 0, at: start, stepAt: start, sides: 'b', slots: 2, jumps: 1, delay: 2, dose: { 0: [want] } }, R = ({ max = 3, ...p } = {}) => kneeRehab({ max, plan: { ...plan, ...p } });
  // Journée tolérée et au but. takes = nombre de prises, t = ce qui change dans chacune, valeur undefined = absente
  const iso = ({ takes = 2, t, pre, peak, ...o } = {}) => clone({ max: 3, pre: { ref: 'Marche', l: 1, r: 1, ...pre }, peak: { l: 2, r: 1, ...peak }, takes: Array.from({ length: takes }, (_, i) => ({ at: at(0) + i, id: 'chaise_hold', s: 3, sec: 30, ...t })), post: { ref: 'Marche', l: 1, r: 1, at: at(1) }, ...o });
  const days = list => Object.fromEntries(list.map(([n, o]) => [on(n), { oiseau: true, iso: iso(o) }])), state = (list, d = 7, p) => L.isoState(days(list), R(p), on(d)), S = (o, p) => state([[6, o]], 7, p), quiet = { post: undefined };

  // Au but après 7 jours : niveau 1 proposé, jamais avant
  const go = S(); assert.deepStrictEqual([go.state, go.todo, go.next, 'ask' in go], ['go', [], { level: 1 }, false]);
  const six = state([[5]], 6); assert.deepStrictEqual([six.state, six.next, six.todo], ['hold', null, ['7 jours à ce niveau']]);
  assert.strictEqual(S({ peak: { l: 0, r: 0 } }).state, 'go', 'zéro est une réponse'); assert.strictEqual(S({ takes: 3, t: { s: 4, sec: 40 } }).state, 'go', 'plus que convenu');
  // À revoir : côté nommé même si l'autre manque, lendemain rattaché à la journée, pic d'aujourd'hui sans attendre
  const left = S({ peak: { l: 5, r: undefined } }); assert.strictEqual(left.state, 'review'); assert.match(left.text, /^Genou gauche à 5\/10 .*seuil 3.*professionnel de santé\.$/); assert.deepStrictEqual([left.todo, left.next, left.ask], [['pic du genou droit'], null, on(6)]);
  const worse = S({ post: { ref: 'marche', l: 2, r: 1, at: 9 } }); assert.strictEqual(worse.state, 'review'); assert.match(worse.text, /^Genou gauche de 1 à 2\/10 .*dernière journée/);
  const now = state([[6], [7, { ...quiet, peak: { l: 5 } }]]); assert.strictEqual(now.state, 'review'); assert.match(now.text, /^Aujourd'hui, genou gauche à 5\/10/); assert.strictEqual(state([[6], [7, quiet]]).state, 'go', 'journée en cours sans signal');
  assert.strictEqual(state([[7, { ...quiet, peak: { l: 5 } }]]).state, 'review', 'dès le premier jour'); assert.strictEqual(state([[5, { peak: { l: 5 } }], [6]]).state, 'go', 'journée tolérée depuis');
  // Seuil figé à la première prise, sinon le seuil actuel ; genou non suivi ignoré
  assert.deepStrictEqual([S({ max: 5, peak: { l: 5 } }).state, S({ max: 2, peak: { l: 3 } }).state, S({ max: undefined, peak: { l: 4 } }).state, S({ peak: { l: 3, r: 3 } }).state], ['go', 'review', 'review', 'go']);
  assert.strictEqual(S({ pre: { r: undefined }, peak: { r: undefined }, post: { l: 1, at: 9 } }, { sides: 'l' }).state, 'go'); assert.strictEqual(S({ peak: { r: 9 } }, { sides: 'l' }).state, 'go');
  // Incomplet : ce qui manque. ask = journée à compléter, jamais pour le lendemain, déjà demandé par la carte
  for (const [o, re, ask] of [[quiet, /genou gauche le lendemain, genou droit le lendemain/, false], [{ pre: { l: undefined } }, /genou gauche avant/, true], [{ peak: { r: undefined } }, /pic du genou droit/, true], [{ post: { ref: 'Escalier', l: 1, r: 1, at: 9 } }, /geste différent/, false], [{ post: { at: 9 } }, /geste non refait/, false]]) { const x = S(o); assert.deepStrictEqual([x.state, x.next, x.ask], ['missing', null, ask ? on(6) : undefined], String(re)); assert.match(x.text, re); }
  assert.match(state([]).text, /première journée de prises/); assert.match(state([[7, quiet]]).text, /première journée de prises/, 'la journée en cours n\'est pas encore jugée'); assert.match(state([[6]], 7, { dose: {} }).text, /dose/); assert.strictEqual(state([[6]], 7, { at: on(7) }).state, 'missing', 'journée d\'avant ce niveau');
  // À maintenir : prises, durée, séries, exercice
  for (const [o, t] of [[{ takes: 1 }, '2 prises dans la journée'], [{ t: { sec: 29 } }, '3 × 30 s à chaque prise'], [{ t: { s: 2 } }, '3 × 30 s à chaque prise'], [{ t: { id: 'spanish_hold' } }, 'première journée entière avec cet exercice']]) { const x = S(o); assert.deepStrictEqual([x.state, x.todo, x.next], ['hold', [t], null]); }
  // Interruption : 14 jours sans prise, une prise du jour compte ; tout repart du retour, confirmé ou non
  const off = state([[6]], 20); assert.strictEqual(off.state, 'hold'); assert.match(off.text, /^Reprise à réévaluer : 14 jours sans prise/); assert.strictEqual(off.todo[0], 'reprise à confirmer'); assert.strictEqual(state([[6]], 19).state, 'go');
  const back = state([[6], [20], [21]], 22); assert.deepStrictEqual([back.state, back.todo], ['hold', ['7 jours depuis la reprise']]); assert.strictEqual(state([[6], [20, quiet]], 20).state, 'missing', 'jour du retour : ancienne réussite inutilisable'); assert.strictEqual(state([[6], [20], [26]], 27).state, 'go');
  assert.strictEqual(state([[6]], 20, { resumeAt: on(20) }).state, 'missing'); assert.deepStrictEqual(state([[6], [21]], 22, { resumeAt: on(20) }).todo, ['7 jours depuis la reprise']); assert.strictEqual(state([[1], [21], [26]], 27, { at: on(20) }).state, 'go', 'prises d\'un ancien passage au niveau 0 : pas une interruption');
  const brk = (list, p, d) => L.kneeBreak({}, { ...plan, ...p }, at(d), days(list)); assert.deepStrictEqual([brk([], {}, 14), brk([[6]], {}, 14), brk([[6]], {}, 20), brk([[6]], { at: on(20) }, 21)], [14, 0, 14, 0]); assert.strictEqual(L.kneeBreak({ '2027-01-04|a': { done: true, date: on(0), ex: {}, knees: { plan: {} } } }, { ...plan, level: 1, at: on(20) }, at(20), days([[19]])), 0, 'remontée au niveau 1 après des tenues : pas d\'interruption');
  // Une seule réponse sur deux genoux : à compléter, comme aux autres niveaux
  const half = S({ post: { ref: 'Marche', l: 1, at: 9 } }); assert.deepStrictEqual([half.state, half.todo, half.ask], ['missing', ['genou droit le lendemain'], on(6)]);
  // Une seule entrée pour les écrans
  assert.deepStrictEqual(L.planState({}, R(), at(7), { lib: LIB, daily: days([[6]]) }), go);

  // Niveau 1 : la dernière journée de prises compte jusqu'à la première séance terminée depuis. Séance du jour d = tolérée
  const L1 = { level: 1, at: on(7), stepAt: on(7), dose: { 1: [{ id: 'hack', s: 2 }] } }, ses = (d, o) => [L.mondayOf(on(d)) + '|s' + d, { done: true, date: on(d), start: at(d) + 1e6, trendMeta: { hack: { target: '3' } }, ex: { hack: [1, 2].map(() => ({ kg: 60, reps: 15, rir: 3, done: true })) }, knees: { adj: { hack: { s: 2, r: [12, 15] } }, plan: { level: 1, step: 0, role: 'level', ids: ['hack'], max: 3 }, pre: { l: 1, r: 1 }, ex: { hack: { l: 1, r: 1 } }, end: at(d), post: { l: 1, r: 1, at: at(d + 1) } }, ...o }];
  const after = (list, logs, d = 9, p) => { const r = R({ ...L1, ...p }), l = Object.fromEntries(logs), v = L.kneeVerdict(l, r, { id: 'hack', rehab: {} }, 'x', L.mondayOf(on(d + 7)), at(d) + 2e6, days(list)); return [L.planState(l, r, at(d) + 2e6, { fatigue: 0, light: false, lib: LIB, daily: days(list) }), v]; }, bad = { post: { ref: 'Marche', l: 8, r: 1, at: 9 } }, states = (...a) => after(...a).map(x => x.state);
  for (const x of after([[6, bad]], [])) { assert.strictEqual(x.state, 'review'); assert.match(x.text, /^Isométrie, genou gauche de 1 à 8\/10 .*dernière journée/); } assert.deepStrictEqual(states([[6, { peak: { l: 9 } }]], []), ['review', 'review']); assert.deepStrictEqual(states([[6]], []), ['missing', 'missing'], 'journée tolérée : rien de plus');
  assert.deepStrictEqual(states([[6, bad]], [ses(8)]), ['hold', 'ok'], 'première séance terminée'); assert.deepStrictEqual(states([[7, bad]], [ses(7)]), ['hold', 'ok'], 'séance faite le jour des dernières prises'); assert.deepStrictEqual(states([[6, bad]], [ses(8, { done: false })])[0], 'review', 'pas encore terminée'); assert.deepStrictEqual(states([[6, bad]], [ses(1)]), ['review', 'review'], 'séance d\'avant les prises');
  assert.deepStrictEqual(states([[6, bad]], [], 9, { resumeAt: on(8) }), ['review', 'review'], 'reprise confirmée : le signal reste jusqu\'à la première séance'); assert.strictEqual(states([[6, bad]], [], 9, { pause: 'orig' })[1], 'missing', 'programme d\'origine');
  // Prises comptées aussi pour l'ancienneté : 1, 0 pendant trois semaines, puis 1
  const span = Array.from({ length: 19 }, (_, i) => [i + 1]), long = after(span, [ses(0), ses(22)], 27, { at: on(20), stepAt: on(20) })[0]; assert.deepStrictEqual([long.state, long.todo], ['go', []]); assert.deepStrictEqual(after([], [ses(0), ses(22)], 27, { at: on(20), stepAt: on(20) })[0].todo, ['7 jours depuis la reprise'], 'sans prise : interruption');

  // Lendemain : dernière journée de prises avant aujourd'hui, même en retard, jamais une plus ancienne
  const P = (list, d) => L.isoPending(days(list), on(d));
  assert.deepStrictEqual([P([[6, quiet]], 7), P([[6, quiet]], 12), P([[6, quiet], [7, quiet]], 7), P([[6, quiet]], 6), P([[6]], 7), P([[5, quiet], [6]], 7), P([[5, quiet], [6, { ...quiet, takes: 0 }]], 7), P([], 7)], [on(6), on(6), on(6), null, null, null, on(5), null]);
  assert.strictEqual(L.isoPending({ [on(5)]: null, [on(6)]: { oiseau: true } }, on(7)), null);

  // Sauvegardes : rien ne bouge sans prise ; journée illisible retirée, le reste du jour gardé
  const load = daily => L.migrate({ v: 2, logs: {}, daily }, DEF, on(7), LIB).daily, plain = { [on(1)]: { oiseau: true, trainTime: 'soir' }, [on(2)]: { trainingOverride: false }, [on(3)]: null, libre: 4 };
  assert.strictEqual(JSON.stringify(load(clone(plain))), JSON.stringify(plain)); assert.deepStrictEqual(load(days([[6]])), days([[6]]));
  for (const bad of ['x', null, [], 4, {}, { takes: 'x' }, { takes: [{ s: 3 }] }]) assert.deepStrictEqual(load({ [on(1)]: { oiseau: true, iso: bad } }), { [on(1)]: { oiseau: true } }, JSON.stringify(bad)); assert.deepStrictEqual(load({ hier: { iso: iso() } }), { hier: {} });
  const C = o => L.cleanIso(iso(o)); assert.deepStrictEqual([C({ peak: { l: 11, r: '2' } }).peak, C({ pre: { l: 1.5 } }).pre, C({ max: -1 }).max, C({ post: { l: 1 } }).post], [undefined, { ref: 'Marche', r: 1 }, undefined, undefined], 'note refusée = absente, jamais 0');
  assert.strictEqual(C({ takes: 25 }).takes.length, 20); for (const t of [{ s: 0 }, { s: 11 }, { sec: 0 }, { sec: 601 }, { sec: 2.5 }, { id: 'a b' }, { at: 'x' }]) assert.strictEqual(C({ t }).takes.length, 0, JSON.stringify(t)); assert.deepStrictEqual(L.cleanIso({ pre: { l: 2 }, x: 1 }), { pre: { l: 2 }, takes: [] }, 'note avant, sans prise');

  // Dose du niveau 0 : séries, secondes et prises. Absentes = dose à régler, sans perdre le plan ; refusées = plan illisible
  const D = (o, p) => L.cleanPlan({ ...plan, dose: { 0: [{ ...want, ...o }] }, ...p }, LIB); assert.deepStrictEqual(D({ x: 1 }).dose, { 0: [want] });
  for (const o of [{ sec: undefined }, { n: undefined }, { sec: undefined, n: undefined }]) assert.deepStrictEqual(D(o).dose, {}); for (const o of [{ sec: 4 }, { sec: 121 }, { sec: 30.5 }, { n: 0 }, { n: 6 }, { s: 0 }]) assert.strictEqual(D(o), null, JSON.stringify(o));
  assert.strictEqual(L.cleanPlan({ ...plan, dose: { 0: [want, { ...want, id: 'spanish_hold' }] } }, LIB), null, 'un seul exercice'); assert.deepStrictEqual(L.cleanPlan({ ...plan, level: 1, dose: { 1: [{ id: 'hack', s: 2, sec: 30, n: 2 }] } }, LIB).dose[1], [{ id: 'hack', s: 2 }]);
  const up = L.planMove(R(), { level: 1 }, { today: on(7), why: 'x', lib: LIB, dose: [{ id: 'hack', s: 2 }] }).plan; assert.deepStrictEqual([up.level, up.at, up.dose[0]], [1, on(7), [want]]);

  // Séance jambes : exercices de côté, ni note avant ni lendemain ; la charge est à retrouver au niveau 1
  const ex = id => ({ id, n: id, s: 3, r: [8, 12], rest: 90, inc: 5, muscles: { quadriceps: 1 }, joints: ['genoux'] }), log = { ex: {} }, day = L.kneeDay('a', log, R(), LIB, ['a']); assert.strictEqual(day.iso, true); assert.ok(!('plan' in day));
  L.kneeStart(log, R(), 'a', ['hack', 'mollets'], day); assert.deepStrictEqual(log.knees, { phase: 0, adj: { hack: { off: true } }, iso: true }); assert.deepStrictEqual(L.cleanKnees(clone(log.knees)), log.knees);
  Object.assign(log, { done: true, start: at(7), date: on(7) }); log.knees.end = at(7); const free = clone(log); delete free.knees.iso;
  assert.deepStrictEqual([L.kneePending({ '2027-01-11|a': log }, at(9)), L.kneePending({ '2027-01-11|a': free }, at(9))], [null, '2027-01-11|a'], 'suivi libre : comme avant');
  // Retour au suivi libre : la séance du niveau 0 ne demande rien, la dernière séance notée compte
  { const set = [{ kg: 60, reps: 12, rir: 3, done: true }], noted = { done: true, start: at(0), date: on(0), ex: { hack: set }, knees: { adj: { hack: { s: 2 } }, pre: { l: 1, r: 1 }, ex: { hack: { l: 1, r: 1 } }, post: { l: 1, r: 1, at: at(1) } } }; assert.strictEqual(L.kneeVerdict({ '2027-01-04|a': noted, '2027-01-11|a': log }, kneeRehab(), { id: 'hack', rehab: {} }, 'a', '2027-01-18', at(14)).state, 'ok'); }
  assert.ok(!L.kneeDay('a', { ex: {} }, R({ pause: 'orig' }), LIB, ['a']).iso); assert.ok(!L.kneeDay('a', { ex: {} }, R({ level: 1, dose: { 1: [{ id: 'hack', s: 2 }] } }), LIB, ['a']).iso);
  const set = [1, 2].map(() => ({ kg: 60, reps: 15, rir: 3, done: true })), old = { done: true, start: at(0), date: on(0), ex: { hack: set }, knees: { adj: { hack: { s: 2 } }, plan: { level: 1, step: 0, role: 'level', ids: ['hack'], max: 3 }, ex: { hack: { l: 1, r: 1 } } } }, one = R({ level: 1, at: on(8), stepAt: on(8), dose: { 1: [{ id: 'hack', s: 2 }] } });
  const ref = (logs, daily) => { const e = { ...ex('hack'), plan: true, level: 1, step: 0, rehab: { s: 2, r: [12, 15] } }; return L.kneePast(L.pastTimes(logs, e, 'a', '2027-01-18', at(14)), logs, e, 'a', one, '2027-01-18', at(14), daily).length; };
  const near = { ...old, start: at(3), date: on(3) }; assert.deepStrictEqual([ref({ '2027-01-04|a': near }), ref({ '2027-01-04|a': near, '2027-01-11|a': log })], [1, 0]);
  // Prises faites depuis la séance de référence, même sans séance jambes : exercice mis de côté. Le jour même : selon l'heure
  const held = (d, t) => ref({ '2027-01-04|a': near }, days([[d, { t }]])); assert.deepStrictEqual([held(5), held(2), held(3, { at: at(3) + 1 }), held(3, { at: at(3) - 1 })], [0, 1, 0, 1]);
  const back1 = (daily, r) => { const e = { ...ex('hack'), rehab: {} }, logs = { '2027-01-04|a': near }; return L.kneePast(L.pastTimes(logs, e, 'a', '2027-01-18', at(14)), logs, e, 'a', r, '2027-01-18', at(14), daily).length; }; assert.deepStrictEqual([back1(days([[5]]), R()), back1({}, R()), back1(days([[5]]), R({}, {})), back1(days([[5]]), { ...R(), ids: ['presse'] }), back1(days([[5]]), undefined)], [0, 1, 0, 1, 1], 'programme arrêté : exercices remplacés seulement');
  // Tolérance constatée : exercice tenu compris
  const seen = (list, logs = {}) => L.kneeSeen(logs, R(), days(list)); assert.deepStrictEqual([seen([[6]]), seen([[6, { peak: { r: 9 } }]]), seen([[5, { peak: { l: 9 } }], [6]]), seen([[6, { peak: { l: undefined } }]]), seen([[6, { max: 5, peak: { l: 5 } }]]), seen([[6]], Object.fromEntries([ses(5)]))], [{ chaise_hold: 'ok' }, { chaise_hold: 'bad' }, { chaise_hold: 'ok' }, {}, { chaise_hold: 'ok' }, { hack: 'ok', chaise_hold: 'ok' }]);

  // Progrès : une ligne par journée de prises, aucune pour une séance où rien n'était demandé
  const rows = L.kneeRows({ '2027-01-11|a': log, '2027-01-04|a': old }, days([[6], [5, { takes: 0 }]])); assert.deepStrictEqual(rows.map(r => [r.k, r.date, !!r.iso]), [['2027-01-04|a', on(0), false], [on(6), on(6), true]]); assert.deepStrictEqual([rows[1].pre.l, rows[1].ex, rows[1].post.r], [1, { chaise_hold: { l: 2, r: 1 } }, 1]);
}

(async () => {
  const fake = [sha('elodie')];
  assert.strictEqual(await L.nameOk('Élodie', fake), true);
  assert.strictEqual(await L.nameOk('  ELODIE ', fake), true);
  assert.strictEqual(await L.nameOk('Elodi', fake), false);
  assert.strictEqual(await L.nameOk('   ', fake), false, 'prénom vide refusé');
  assert.strictEqual(await L.nameOk('Elodie'), false, 'prénom hors liste refusé');
  // Faute de frappe (bug du 14/12/2026 : 15-15-1 donnait un objectif 10-11-11) : signalée sous la moitié du bas de fourchette
  { const D = (reps, o) => ({ kg: 15, reps, done: true, ...o });
    const odd = L.oddSets([{ e: { id: 'a' }, range: [12, 15], sets: [D(15), D(15), D(1), D(6), D(2, { stop: true }), { kg: 15, reps: 1 }] }]);
    assert.deepStrictEqual(odd.map(x => [x.i, x.reps]), [[2, 1]], '1 rep signalé ; 6 (= moitié de 12), arrêt et série non validée ignorés'); }
  { const log = { ex: { a: [{ kg: 50, reps: 10, done: true }, { kg: 50, reps: 8, done: true, stop: true }, { kg: 50, reps: 10 }, { kg: 99, reps: 9, done: true }], t: [{ kg: 0, reps: 60, done: true }] } };
    assert.strictEqual(L.sessionTonnage([{ id: 'a' }, { id: 't', unit: 's' }, { id: 'x' }], log, () => 3), 900, 'tonnage : séries validées (arrêt compris) ; non validée, hors programme et durée exclues');
    assert.strictEqual(L.weightCompare(69), null, 'sous 70 kg : pas de comparaison');
    const C = kg => L.weightCompare(kg).map(p => `${p.n} ${p.label}`).join(' + ');
    assert.strictEqual(C(6900), '1 éléphant + 1 bison', 'gros objet entier + objet du reste (900 kg)');
    assert.strictEqual(C(9600), '1 T. rex + 1 voiture', 'reste 1 600 kg : voiture (1,2 t) plus proche que fourgon (2,5 t)');
    assert.strictEqual(C(45000), '2 semi-remorques + 1 orque', 'pluriel du gros objet, reste 5 t');
    assert.strictEqual(C(6400), '1 éléphant', 'reste sous 10 % du total : un seul objet');
    assert.strictEqual(C(7400), '1 mammouth', 'mammouth entre éléphant et T. rex');
    assert.strictEqual(C(2300), '2 voitures', 'reste plus proche du même objet : un de plus');
    assert.deepStrictEqual(L.weightCompare(500), [{ icon: '🎹', n: 2, label: 'pianos' }], 'pluriel à partir de 2'); }
  {
    const set = (kg,reps) => ({kg,reps,done:true});
    const log = (...sets) => ({done:true,ex:{x:sets}});
    const key='2026-03-16|a', now=log(set(60,10),set(60,8));
    const logs={[key]:now,'2026-03-09|a':log(set(60,9),set(60,7))};
    const comparable=()=>L.comparablePerformance(logs,[],...L.performanceRows(logs,'x'));
    assert.strictEqual(comparable(),true);
    now.light=true;
    assert.strictEqual(comparable(),false);
    now.light=false;
    now.ex.x[0].stop=true;
    assert.strictEqual(comparable(),false);
    now.ex.x[0].stop=false;
    logs['2026-03-09|a']=log(set(60,11),set(65,10));
    assert.strictEqual(comparable(),false);
  }
  {
    L.setProgram(DEF,'2026-11-23');
    const weeks=L.programCalendar();
    assert.strictEqual(weeks.length,31);
    assert.strictEqual(weeks[5].m.id,'M1');
    assert.strictEqual(weeks[6].m.deload,true);
    assert.strictEqual(weeks[6].end,'2027-01-10');
    assert.strictEqual(weeks[7].m.id,'M2');
    assert.strictEqual(weeks.at(-1).end,'2027-06-27');
    const delayed=L.programCalendar(['2026-12-07']);
    assert.strictEqual(delayed[2].w,null);
    assert.strictEqual(delayed[3].w,3);
    assert.strictEqual(delayed[8].start,'2027-01-18');
    assert.strictEqual(delayed.at(-1).end,'2027-07-04');
  }
  {
    L.setProgram(DEF);
    const sun='2026-12-20', mon='2026-12-21', id=DEF.sessions[0].id;
    const db={v:2,logs:{},shifts:[],fatigue:{'2026-12-14':{count:3}}};
    assert(L.canAdvanceWeek(db,sun));
    assert(!L.canAdvanceWeek({...db,pendingEdit:{}},sun));
    const planned=clone(DEF);
    planned.sessions[0].name='Séance modifiée';
    const edited={...clone(db),profile:{start:null},program:clone(DEF),prev:null,pendingEdit:{date:mon,program:planned}};
    assert(L.changeAdvance(edited,sun,true));
    assert(!edited.pendingEdit);
    assert.equal(edited.program.sessions[0].name,'Séance modifiée');
    const reopened=L.migrate(clone(edited),DEF,sun);
    assert(L.changeAdvance(reopened,sun,false));
    assert.equal(reopened.program.sessions[0].name,DEF.sessions[0].name);
    assert.equal(reopened.pendingEdit.date,mon);
    assert.equal(reopened.pendingEdit.program.sessions[0].name,'Séance modifiée');
    assert(L.changeAdvance(reopened,sun,true));
    const monday=L.migrate(reopened,DEF,mon);
    assert(!monday.pendingEdit && !monday.earlyEdit);
    assert.equal(monday.program.sessions[0].name,'Séance modifiée');
    assert(!L.canAdvanceWeek(db,'2027-06-27'));
    db.earlyStart=sun;
    assert(L.canUndoAdvance(db,sun));
    assert(!L.canAdvanceWeek(db,sun));
    assert.strictEqual(L.trainingMonday(db,'2026-12-19'),'2026-12-14');
    const key=L.trainingMonday(db,sun);
    assert.strictEqual(key,mon);
    const log=db.logs[key+'|'+id]={ex:{}};
    assert(L.canUndoAdvance(db,sun));
    log.start=new Date(sun+'T12:00:00').getTime();
    assert(!L.canUndoAdvance(db,sun));
    L.setSessionDone(log,true,sun);
    assert.strictEqual(L.cycleReport(db,null,sun).sessions,0,'terminée sans série : sautée, pas comptée');
    log.ex.oiseau=[{kg:5,reps:20,done:true}];
    for (const date of [sun,mon]) {
      const saved=L.migrate(clone(db),DEF,date);
      assert.strictEqual(L.trainingMonday(saved,date),mon);
      assert.strictEqual(L.calendarDate(saved.logs[mon+'|'+id]),sun);
      assert.strictEqual(L.cycleReport(saved,null,date).sessions,1);
      assert.strictEqual(saved.fatigue['2026-12-14'].count,3);
    }
    assert(!L.canUndoAdvance(db,mon));
    assert.strictEqual(L.trainingMonday(db,'2026-12-28'),'2026-12-28');
  }
  // Séance annulée : le journal vide recréé à l'affichage ne compte pas comme commencé
  { const p=L.getProgram(); assert.deepStrictEqual(L.editorWeek({['2026-12-21|'+p.sessions[0].id]:{ex:{}}},'2026-12-21',p,p),{started:false,locked:false}); }
  // Rappel de sauvegarde : 7 jours après le dernier export, dès la première séance terminée si aucun export n'est noté
  {
    const done={'2026-12-21|a':{done:true,ex:{}}}, base={v:2,logs:done,program:DEF,profile:{}};
    assert.strictEqual(L.backupDue({logs:{}},'2026-12-30'),null,'rien à sauvegarder');
    assert.strictEqual(L.backupDue({logs:{'2026-12-21|a':{ex:{}}}},'2026-12-30'),null,'séance pas terminée');
    assert.deepStrictEqual(L.backupDue({logs:done},'2026-12-30'),{days:null},'jamais exporté');
    assert.strictEqual(L.backupDue({logs:done,saved:'2026-12-24'},'2026-12-30'),null,'6 jours');
    assert.deepStrictEqual(L.backupDue({logs:done,saved:'2026-12-23'},'2026-12-30'),{days:7},'7 jours, changement de mois compris');
    assert.deepStrictEqual(L.backupDue({logs:done,saved:'2026-12-28'},'2027-01-04'),{days:7},'changement d\'année');
    assert.strictEqual(L.migrate(clone({...base,saved:'2026-12-23'}),DEF,'2026-12-30').saved,'2026-12-23','date gardée au rechargement et à la restauration');
    for (const saved of ['2026-12-31','<b>',12,null]) assert.ok(!('saved' in L.migrate(clone({...base,saved}),DEF,'2026-12-30')),'date future ou illisible retirée');
  }
  // Corps : une valeur par jour, moyenne des pesées sur 7 jours, une ligne par jour à l'enregistrement
  {
    const pr={sexe:'h',taille:180}, near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' au lieu de '+b);
    const M=[{date:'2026-12-01',poids:80,taille:85,cou:38},{date:'2026-12-03',poids:81},{date:'2026-12-03',poids:82},{date:'2026-12-08',poids:79},{date:'2027-01-02',bras:35}];
    const w=L.bodyRows(M,'poids',pr);
    assert.deepStrictEqual(w,[{date:'2026-12-01',v:80},{date:'2026-12-03',v:82},{date:'2026-12-08',v:79}],'deux saisies le même jour : la dernière');
    assert.deepStrictEqual(L.bodyRows(M,'hanches',pr),[]);
    near(L.bodyRows(M,'gras',pr)[0].v,L.navyBodyFat('h',85,38,180)); assert.strictEqual(L.bodyRows(M,'gras',pr).length,1,'pesée seule : pas de masse grasse, l\'ancienne reste');
    const s=L.weekMeans(w); near(s[0].v,80); near(s[1].v,81); near(s[2].v,80.5); // le 1er décembre est à 7 jours du 8 : hors moyenne
    assert.strictEqual(L.bodyWeight(M),80.5,'moyenne des 7 jours jusqu\'à la dernière pesée');
    assert.strictEqual(L.bodyWeight([{date:'2026-12-01',poids:80.04}]),80); assert.strictEqual(L.bodyWeight([{date:'2026-12-01',bras:35}]),null);
    const a=L.putMeasure(M,{date:'2026-12-01',poids:80.4});
    assert.deepStrictEqual(a[0],{date:'2026-12-01',poids:80.4,taille:85,cou:38},'pesée du jour remplacée, autres mesures gardées'); assert.strictEqual(a.length,5); assert.strictEqual(M[0].poids,80,'liste d\'origine intacte');
    const b=L.putMeasure(M,{date:'2026-11-30',poids:79},M[0]);
    assert.deepStrictEqual(b[0],{date:'2026-11-30',poids:79},'correction : ancienne date et champs vidés retirés'); assert.ok(!b.some(m=>m.date==='2026-12-01'));
    assert.strictEqual(L.putMeasure(M,{date:'2026-12-03',poids:81.5}).filter(m=>m.date==='2026-12-03').length,1,'doublons d\'avant réunis');
    // Balance Fitdays : poids fictifs, même forme que les messages de la vraie balance (30/12/2026)
    const frame=(h,z,type,k)=>Uint8Array.from([0xAC,0x27,...h,...Array(z).fill(0),7,type,k]);
    const live=frame([0x06,0x8D,0x1B,0x34],11,0xD5,0x1E);
    assert.deepStrictEqual(L.scaleFrame(live),{kg:72.5,done:false},'pesée en cours');
    assert.deepStrictEqual(L.scaleFrame(frame([0x86,0x8D,0x1B,0x34],11,0xD5,0x1E)),{kg:72.5,done:true},'poids figé');
    assert.deepStrictEqual(L.scaleFrame(frame([0x80,0x8D,0x1B,0x34],11,0xD5,0x18)),{kg:72.5,done:true},'poids figé, autre modèle');
    assert.strictEqual(L.scaleFrame(frame([0x06,0x8D,0x1B,0x35],11,0xD5,0x1E)),null,'somme de contrôle fausse');
    assert.strictEqual(L.scaleFrame(frame([0x01,0,0x10,0x5E],11,0xD6,0x0C)),null,'impédance ignorée');
    assert.strictEqual(L.scaleFrame(live.slice(0,8)),null,'message coupé');
    const err=m=>L.checkMeasure(m,'2026-12-30');
    assert.strictEqual(err({date:'2026-12-30',poids:80}),'');
    for (const m of [{poids:80},{date:'2026-12-31',poids:80},{date:'2026-12-30'},{date:'2026-12-30',bras:0},{date:'2026-12-30',bras:-3},{date:'2026-12-30',poids:800},{date:'2026-12-30',bras:NaN}]) assert.ok(err(m),JSON.stringify(m));
  }
  // Séance mise en avant sur l'Accueil : commencée aujourd'hui, puis celle du jour, puis la première pas faite ; genou facultatif jamais par défaut
  {
    const key='2026-12-28', wed='2026-12-30', at=d=>({start:Date.parse(d+'T18:00:00'),ex:{}}), S=[{id:'a'},{id:'b'},{id:'c'},{id:L.KNEE_SID}], D=[{id:'a',dow:1},{id:'b',dow:3},{id:L.KNEE_SID,dow:4},{id:'c',dow:5}];
    const next=(list,logs,day=wed)=>L.nextSession(list,Object.fromEntries(Object.entries(logs).map(([k,v])=>[key+'|'+k,v])),key,day)?.id ?? null, done={done:true,ex:{x:[{kg:10,reps:10,done:true}]}}, vide={done:true,ex:{}};
    assert.strictEqual(next(S,{}),'a'); assert.strictEqual(next(S,{a:done}),'b');
    assert.strictEqual(next(S,{a:done,c:at(wed)}),'c','commencée aujourd\'hui : avant les autres');
    assert.strictEqual(next(S,{a:done,c:at('2026-12-29')}),'c','c commencée : b est sautée (01/01/2027)');
    assert.strictEqual(next(S,{a:done,b:done,c:done}),null,'il ne reste que le genou facultatif'); assert.strictEqual(next(S,{a:done,b:done,c:done,[L.KNEE_SID]:at(wed)}),L.KNEE_SID,'genou commencé : à reprendre');
    assert.strictEqual(next(D,{}),'b','séance du jour'); assert.strictEqual(next(D,{b:done}),'c','a dépassée par b : sautée (01/01/2027)'); assert.strictEqual(next(D,{a:done,b:done}),'c');
    assert.strictEqual(next(D,{a:done,b:done},'2026-12-31'),L.KNEE_SID,'genou le jour choisi'); assert.strictEqual(next(D,{a:done,b:done,c:done}),null);
    // Séance sautée : suivante commencée ou faite, ou terminée sans série. Jamais le genou facultatif, ni une séance commencée
    const saut=(sid,logs)=>L.isSkipped(S,Object.fromEntries(Object.entries(logs).map(([k,v])=>[key+'|'+k,v])),key,sid);
    assert.deepStrictEqual([saut('b',{a:done}),saut('b',{a:done,c:at(wed)}),saut('b',{a:done,c:done}),saut('b',{c:done,b:{ex:{}}}),saut('b',{b:vide}),saut('c',{a:done,b:done})],[false,true,true,true,true,false]);
    assert.deepStrictEqual([saut('b',{b:done,c:done}),saut('b',{b:at(wed),c:done}),saut('a',{b:vide}),saut('c',{[L.KNEE_SID]:done}),saut(L.KNEE_SID,{[L.KNEE_SID]:vide})],[false,false,false,false,false],'notée après coup, commencée, suivante vide, genou');
    assert.strictEqual(next(S,{a:done,b:vide,c:done}),null);
  }
  // Bilan de fatigue prérempli : moyenne de la semaine contre celle d'avant, seuils existants (plus de 0,7 kg en sèche, 2 exercices)
  {
    const D='2026-12-27', at=(n,poids)=>({date:L.addDays(D,-n),poids}), ch=(...m)=>L.weekChange(m.sort((a,b)=>a.date.localeCompare(b.date)),D);
    assert.strictEqual(ch(at(0,79),at(6,79.2),at(7,80),at(13,80)),-0.9); assert.strictEqual(ch(at(0,80.4),at(8,80)),0.4);
    for (const m of [[],[at(0,80)],[at(8,80)],[at(0,80),at(14,82)]]) assert.strictEqual(ch(...m),null,'une semaine sans pesée');
    assert.strictEqual(L.weekChange([{date:L.addDays(D,1),poids:70},at(0,80),at(7,80)],D)+0,0,'pesée après la date ignorée');
    const sig=(down,change,cut=true)=>L.autoSignals({down,change,cut});
    assert.deepStrictEqual(sig(2,-0.8),{perf:true,poids:true}); assert.deepStrictEqual(sig(1,-0.7),{perf:false,poids:false},'plus de 0,7 kg, pas 0,7 pile');
    assert.deepStrictEqual(sig(0,-2,false),{perf:false,poids:false},'hors sèche'); assert.deepStrictEqual(sig(3,null),{perf:true,poids:false}); assert.strictEqual(sig(0,2).poids,false);
  }
  // Suite annoncée pendant le repos (V142) : série, série W, superset, exercice suivant, fin. Données fictives
  {
    const ok={done:true,reps:8,kg:20}, a={id:'a'}, b={id:'b'}, c={id:'c'}, d={id:'d'}, pages=[[a],[b,c],[d]], N={a:3,b:2,c:3,d:1}, W={a:[1,2],b:[1],c:[1]};
    const up=(open,ex,warm)=>{ const u=L.nextUp(pages,e=>N[e.id],e=>W[e.id]||[],{ex,warm},open); return u && (u.page ? u.page.map(e=>e.id).join('+') : u.tag+u.e.id+(u.w!==undefined?' W'+(u.w+1):' '+(u.i+1))); };
    assert.strictEqual(up('a',{a:[ok]}),'a 2'); assert.strictEqual(up('a',{a:[ok,{},ok]}),'a 2','série sautée');
    assert.strictEqual(up('a',{},{a:[true]}),'a W2'); assert.strictEqual(up('a',{},{a:[false,true]}),'a 1'); assert.strictEqual(up('a',{},{}),'a 1','échauffement passé'); assert.strictEqual(up('a',{a:[ok]},{a:[true]}),'a 2','série de travail faite : plus d\'échauffement');
    assert.strictEqual(up('b',{},{b:[true]}),'Bc W1'); assert.strictEqual(up('b',{b:[ok],c:[ok]}),'Ab 2'); assert.strictEqual(up('c',{b:[ok,ok],c:[ok,ok]}),'Bc 3','B continue seul');
    const A=[ok,ok,ok]; assert.strictEqual(up('a',{a:A}),'b+c'); assert.strictEqual(up('a',{a:A,b:[ok,ok],c:A}),'d','page déjà finie sautée');
    assert.strictEqual(up('d',{d:[ok]}),'a','dernière page : retour à un exercice oublié'); assert.strictEqual(up('d',{a:A,b:[ok,ok],c:A,d:[ok]}),null);
    assert.strictEqual(L.nextUp([],()=>0,()=>[],{ex:{}},null),null,'séance vide');
  }
  // ±30 s de repos (V149) : −30 s garde la durée totale, repos en pause compris
  {
    const r=()=>({end:100000,total:120,warned:true});
    assert.deepStrictEqual(L.shiftRest(r(),-30),{end:70000,total:120,warned:true}); assert.deepStrictEqual(L.shiftRest(r(),30),{end:130000,total:150,warned:false});
    assert.strictEqual(L.shiftRest({...r(),pausedMs:20000},-30).pausedMs,0,'jamais négatif'); assert.strictEqual(L.shiftRest({...r(),pausedMs:20000},30).pausedMs,50000);
  }
  // Poids cible (V144) : ligne droite, rythme, écart. Poids fictifs
  {
    const g={poids:75,date:'2027-03-11',from:{date:'2026-12-31',poids:80}}, near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' au lieu de '+b);
    near(L.goalAt(g,'2026-12-31'),80); near(L.goalAt(g,'2027-02-04'),77.5); near(L.goalAt(g,'2027-05-01'),75); near(L.goalAt(g,'2026-12-01'),80);
    near(L.goalGap(g,78,'2027-02-04').gap,.5); near(L.goalGap(g,78,'2027-02-04').pace,-.6); assert.strictEqual(L.goalGap(g,75,'2027-03-11').pace,null,'date atteinte');
    const base={v:2,logs:{},profile:{taille:180}};
    assert.deepStrictEqual(L.migrate(clone({...base,bodyGoal:{...g,x:1}}),DEF,'2026-12-31').bodyGoal,g,'gardé au rechargement et à la restauration');
    for (const bad of [null,{},{...g,poids:'<b>'},{...g,poids:5},{...g,date:'2026-12-31'},{...g,date:'x'},{...g,from:null},{...g,from:{date:'2026-12-31',poids:900}}]) assert.ok(!('bodyGoal' in L.migrate(clone({...base,bodyGoal:bad}),DEF,'2026-12-31')),JSON.stringify(bad));
  }
  // Nutrition de la semaine (V145) : seuls les jours notés comptent
  {
    const it=(kcal,p)=>({meal:'midi',kcal,p,c:100,f:50}), logs={'2026-12-28':[it(1000,60),it(1000,60)],'2026-12-30':[it(2600,160)],'2026-12-31':[],'2027-01-04':[it(9000,900)]};
    const w=L.weekNutrition(logs,'2026-12-28',d=>({kcal:d==='2026-12-28'?2200:2400,p:150}));
    assert.strictEqual(w.n,2); assert.strictEqual(w.mean.kcal,2300); assert.strictEqual(w.mean.p,140); assert.strictEqual(w.goal.kcal,2300,'cible des seuls jours notés'); assert.strictEqual(w.goal.c,null,'pas de cible'); assert.strictEqual(w.days.length,7);
    const none=L.weekNutrition({},'2026-12-28',()=>({})); assert.strictEqual(none.n,0); assert.strictEqual(none.mean,null);
  }
  // Records (V147) : premier jour atteint, séries interrompues exclues
  {
    const row=(date,...sets)=>({date,sets:sets.map(([kg,reps,stop])=>({kg,reps,stop}))}), r=L.exRecords([row('2026-12-20',[60,9],[70,12,true]),row('2026-12-13',[60,9],[60,8]),row('2026-12-06',[60,6],[50,15])]);
    assert.deepStrictEqual([r.kg,r.reps,r.first.date,r.best.date],[60,9,'2026-12-06','2026-12-13']);
    assert.strictEqual(L.exRecords([]),null); assert.strictEqual(L.exRecords([row('2026-12-06',[60,5,true])]),null); assert.strictEqual(L.exRecords([row('2026-12-06',[0,12])]).reps,12,'poids du corps');
  }
  // Séance oubliée (V146) : saisie, séances proposées
  {
    const r=(kg,reps,rir='')=>({kg,reps,rir});
    assert.deepStrictEqual(L.lateSets([r('20','10'),r('','9','2'),r('','')]).sets,[{kg:20,reps:10,done:true},{kg:20,reps:9,done:true,rir:2}],'charge reprise, série vide ignorée');
    assert.deepStrictEqual(L.lateSets([r('0','8','4+'),r('','5','stop')]).sets,[{kg:0,reps:8,done:true,rir:4,rirPlus:true},{kg:0,reps:5,done:true,stop:true}]);
    assert.deepStrictEqual(L.lateSets([{reps:'45'}],true,true).sets,[{kg:0,reps:45,done:true}]);
    for (const bad of [[r('','8')],[r('20','0')],[r('20','8.5')],[r('-5','8')],[r('2000','8')],[r('x','8')]]) assert.ok(L.lateSets(bad).error,JSON.stringify(bad)); assert.ok(L.lateSets([{reps:'700'}],true,true).error);
    const p=clone(DEF); L.setProgram(p,null); const day=L.addDays(L.mondayOf(p.start),8), key=L.mondayOf(day), ids=(logs,d=day,t=L.addDays(day,3))=>L.lateSessions({logs,shifts:[]},d,t).map(s=>s.id), all=p.sessions.map(s=>s.id);
    assert.deepStrictEqual(ids({}),all); assert.deepStrictEqual(ids({[key+'|'+all[0]]:{done:true,ex:{x:[{kg:10,reps:10,done:true}]}},[key+'|'+all[1]]:{ex:{}},[key+'|'+all[2]]:{done:true,ex:{}}}),all.slice(1),'seulement ouverte, ou terminée sans série : encore proposée');
    assert.deepStrictEqual(ids({},L.addDays(p.start,-1)),[],'avant le programme'); assert.deepStrictEqual(ids({},day,L.addDays(day,-1)),[],'jour à venir');
    assert.deepStrictEqual(L.lateSessions({logs:{},shifts:[key]},day,L.addDays(day,3)),[],'semaine en pause');
  }
  // ---------- Prochaine étape d'un exercice (31/12/2026) : exemples fictifs ----------
  {
    const day0='2027-01-04', at=n=>L.addDays(day0,n), eq=assert.deepStrictEqual;
    // list : [jour, charge, reps, RIR final, plus], next : jour de la séance à venir
    const run=(list,o={},next)=>{
      const c={range:[8,12],n:3,inc:2.5,target:'2',...o};
      const rows=list.map(([d,kg,reps,rir,x={}])=>{
        const sets=reps.map((r,i)=>({kg:Array.isArray(kg)?kg[i]:kg,reps:r,...(i===reps.length-1&&rir!=null&&{rir}),...(i===reps.length-1&&x.tech===false&&{tech:false})}));
        return {date:at(d),sets,range:c.range,target:c.target,...x,effort:x.effort||L.effortOf(sets,x.target||c.target)};
      }), last=rows.at(-1);
      const base=L.progressionHint(last.sets,{range:c.range,need:c.n,n:c.n,inc:c.inc,past:rows.map(r=>r.sets),efforts:rows.map(r=>r.effort)});
      const m=L.nextMove(rows,{range:c.range,n:c.n,inc:c.inc,rise:base.kg>Math.max(...last.sets.map(s=>s.kg)),choice:c.choice,fatigue:c.fatigue,phase:c.phase,pause:c.pause,seen:c.seen||rows.map(r=>r.date),today:at(next??list.at(-1)[0]+7)});
      return {code:m.code,kg:m.text?m.kg:base.kg,target:(m.text?m.target:base.target)?.join('-')??null,m};
    }, got=(...a)=>{const {code,kg,target}=run(...a);return [code,kg,target];};
    // Cours normal : objectif habituel, seulement expliqué
    eq(got([[0,80,[10,10,10],2]]),['base',80,'10-10-11']);
    assert.match(run([[0,80,[10,10,10],2]]).m.why[0],/10-10-10 à 80 kg.*RIR 2 : tu es pile dans la cible/);
    // Hausse : objectif au bas de la fourchette, condition inchangée
    const top=[0,80,[12,12,12],2];
    eq(got([top]),['load',82.5,'8-8-8']);
    eq(got([[0,0,[12,12,12],2]]),['load',2.5,'8-8-8'],'lest');
    eq(got([[0,80,[12,12,12,12],2]],{n:4}),['load',82.5,'8-8-8-8']);
    eq(got([[0,80,[12,12,12]]])[1],80,'RIR manquant : pas de hausse');
    eq(got([[0,80,[12,12,12],1]])[1],80,'effort trop élevé : pas de hausse');
    eq(got([top],{choice:{a:'keep',code:'load'}}),['load',80,'12-12-12'],'attendre avant de monter');
    // Hausse ratée : un nouvel essai, puis retour, puis une rep de plus par série avant de réessayer
    const f1=[7,82.5,[7,7,6],0], f2=[14,82.5,[7,7,7],0];
    eq(got([top,f1]),['retry',82.5,'8-8-8']);
    eq(got([top,f1],{choice:{a:'back',code:'retry'}}),['back',80,'12-12-12']);
    eq(got([top,f1,f2]),['back',80,'12-12-12']);
    eq(got([top,f1,f2],{choice:{a:'keep',code:'back'}}),['retry',82.5,'8-8-8']);
    eq(got([top,f1,[14,82.5,[7,7,7],0,{move:{a:'keep',code:'back'}}],[21,82.5,[7,7,7],0]])[0],'retry','refus gardé 3 séances');
    eq(got([top,f1,[14,82.5,[8,8,8],2]]),['base',82.5,'8-8-9'],'réussie au 2e essai');
    const back=[21,80,[12,12,12],2];
    eq(got([top,f1,f2,back]),['jump',80,'12-12-13']);
    eq(got([top,f1,f2,back],{choice:{a:'up',code:'jump'}}),['load',82.5,'8-8-8']);
    eq(got([top,f1,f2,[21,80,[13,13,13],2]]),['load',82.5,'8-8-8']);
    // Cran trop grand pour la fourchette
    eq(got([[0,10,[15,15,15],2]],{range:[10,15]}),['jump',10,'15-15-16']);
    eq(got([[0,10,[16,16,16],2]],{range:[10,15]}),['load',12.5,'6-6-6']);
    eq(got([[0,10,[16,16,16],2],[7,12.5,[6,6,6],2]],{range:[10,15]})[0],'base','objectif adapté atteint : pas une hausse ratée');
    eq(got([[0,10,[15,15,15],2]],{range:[10,15],inc:0.5}),['load',10.5,'10-10-10']);
    // Recul : baisse isolée ignorée, deux petites baisses stabilisées, 10 % ou baisse durable allégées
    const r0=[0,100,[10,10,10],2];
    eq(got([r0,[7,100,[10,9,9],1]]),['base',100,'10-10-11']);
    eq(got([r0,[7,100,[10,10,9],2],[14,100,[10,9,9],2]]),['steady',100,'10-9-9']);
    const cut=[r0,[7,100,[10,9,9],1],[14,100,[9,9,8],0]];
    eq(got(cut),['ease',90,'8-8-8']);
    eq(got(cut,{choice:{a:'keep',code:'ease'}}),['steady',100,'9-9-8']);
    eq(got([r0,[7,100,[10,9,9],1],[14,100,[9,9,8],4]])[0],'base','série gardée loin de l’échec : pas un recul');
    eq(got([r0,[7,100,[10,9,9],2],[14,100,[10,9,9],2],[21,100,[10,9,9],2],[28,100,[10,9,9],2]]),['ease',95,'8-8-8'],'21 jours sous le meilleur total');
    eq(got([[0,0,[10,10,10],2],[7,0,[10,9,9],1],[14,0,[9,9,8],0]]),['steady',0,'9-9-8'],'poids du corps : pas de baisse de charge');
    // Arrêt : 14 et 21 jours entre deux séances, comparés au rythme habituel
    const p=[[0,70,[10,10,10],2],[7,70,[10,10,11],2]];
    eq(got(p,{},20),['base',70,'10-11-11']);
    eq(got(p,{},21),['pause',70,'10-10-11']);
    eq(got(p,{},27),['pause',70,'10-10-11']);
    eq(got(p,{},28),['resume',62.5,'8-8-8']);
    eq(got(p,{choice:{a:'keep',code:'resume'}},28),['pause',70,'10-10-11']);
    eq(got([top],{},14),['pause',80,'12-12-12'],'pas de hausse juste après un arrêt');
    eq(got([top,f1],{},21),['pause',82.5,'7-7-6']);
    eq(got([[0,70,[10,10,10],2],[15,70,[10,10,11],2]],{},30),['base',70,'10-11-11'],'une séance tous les 15 jours n’est pas un arrêt');
    eq(got(p,{seen:[at(0),at(7),at(14)]},21),['base',70,'10-11-11'],'semaine allégée entre les deux : pas un arrêt');
    eq(got([[0,2.5,[10,10,10],2]],{},21),['resume',2.5,'8-8-8'],'plus petite charge possible');
    eq(got([[0,0,[10,10,10],2]],{},21),['resume',0,'8-8-8']);
    // Fourchette plus haute : charge estimée ; un peu plus haute : même charge ; plus basse : règle habituelle
    const was={range:[10,15]};
    eq(got([[0,10,[12,12,12],2,was]],{range:[15,20],inc:1}),['range',9,'15-15-15']);
    eq(got([[0,10,[12,12,12],2,was]],{range:[15,20],inc:1,choice:{a:'keep',code:'range'}}),['base',10,'12-12-13']);
    eq(got([[0,10,[14,14,14],2,was]],{range:[15,20],inc:1}),['range',10,'15-15-15']);
    eq(got([[0,20,[15,15,15],2,{range:[15,20]}]],{inc:1}),['load',21,'8-8-8']);
    eq(got([[0,10,[12,12,12],2,was]],{range:[15,20],inc:1},21),['resume',9,'15-15-15']);
    // Plateau : 21 jours et 3 essais sans meilleur total, un seul changement à la fois
    const flat=(n,kg,reps,step=7,from=0)=>Array.from({length:n},(_,i)=>[from+i*step,kg,reps,2]), w={pause:120}, near=flat(4,80,[11,11,11]);
    eq(got(near.slice(0,3),w)[0],'base','14 jours : trop tôt');
    eq(got(flat(5,80,[11,11,11],3),w)[0],'base','cinq séances en 12 jours : trop tôt');
    eq(got(near,w),['rest',80,'11-11-12']); assert.strictEqual(run(near,w).m.rest,15);
    eq(got(near,{...w,phase:'debutant'}),['low',80,'8-8-8']);
    eq(got(near),['low',80,'8-8-8'],'superset : repos commun, jamais allongé');
    eq(got(near,{...w,choice:{a:'keep',code:'rest'}}),['base',80,'11-11-12']); assert.strictEqual(run(near,{...w,choice:{a:'keep',code:'rest'}}).m.rest,undefined);
    eq(got([11,12,11,12,11].map((x,i)=>[i*7,80,[11,11,x],2]),w)[0],'rest','total qui oscille : plateau');
    eq(got([...near.slice(0,3),[21,80,[11,11,11],3]],w)[0],'base','réserve gagnée : pas un plateau');
    eq(got(flat(4,60,[9,9,9]),w),['light',57.5,'8-8-8']);
    eq(got(flat(4,0,[9,9,9]),w),['low',0,'8-8-8'],'poids du corps');
    const rested=[...near,[28,80,[11,11,11],2,{move:{a:'follow',code:'rest'}}]];
    eq(got(rested,w)[0],'base','le nouveau repos a trois semaines pour agir'); assert.strictEqual(run(rested,w).m.rest,15);
    eq(got([...rested,...flat(3,80,[11,11,11],7,35)],w)[0],'review');
    eq(got([...rested,...flat(3,80,[11,11,11],7,35)],{...w,choice:{a:'ease',code:'review'}}),['review',72.5,'8-8-8']);
    const won=[...rested.slice(0,4),[28,80,[12,12,12],2,{move:{a:'follow',code:'rest'}}]];
    eq(got(won,w),['load',82.5,'8-8-8']); assert.strictEqual(run(won,w).m.rest,15,'repos gardé s’il marche');
    assert.strictEqual(run(won,{...w,choice:{a:'reset',code:'rest'}}).m.rest,undefined);
    const lowered=[...near,[28,80,[8,8,8],3,{move:{a:'follow',code:'low'}}]];
    eq(got(lowered,w)[1],80); eq(got([...lowered,...flat(3,80,[8,8,8],7,35)],w)[0],'review','déjà reparti du bas');
    // Fatigue, technique, grande réserve
    eq(got([top],{fatigue:2}),['load',82.5,'8-8-8']); eq(got([top],{choice:{a:'up',code:'tired'}}),['load',82.5,'8-8-8']);
    eq(got([top],{fatigue:1})[0],'load');
    eq(got([[0,80,[12,12,12],2,{tech:false}]]),['tech',80,'12-12-12']); eq(got([[0,80,[10,10,11],2,{tech:false}]]),['tech',80,'10-10-11']);
    eq(L.migrate({v:2,profile:{start:day0},program:DEF,logs:{[day0+'|lundi']:{done:true,ex:{squat:[{kg:1,reps:1,rir:2,tech:false},{kg:1,reps:1,rir:2,tech:'x'}]}}}},DEF,at(1)).logs[day0+'|lundi'].ex.squat,[{kg:1,reps:1,rir:2,tech:false},{kg:1,reps:1,rir:2}]);
    eq(got([[0,60,[8,8,8],4]]),['wide',60,'8-9-9']); eq(got([[0,60,[8,8,8],4]],{choice:{a:'keep',code:'wide'}}),['wide',60,'8-8-9']);
    eq(got([[0,60,[8,8,8],3]])[0],'base'); eq(got([top,[7,82.5,[8,8,8],4]]),['base',82.5,'8-8-9'],'jamais juste après une hausse');
    eq(got([[0,60,[11,12,12],4]]),['base',60,'12-12-12']);
    eq(got([[0,60,[9,9,8],4]])[0],'base','jamais deux reps de plus sur la même série');
    eq(run([[0,80,[10,10,11],2]]).m.tier,{kg:80,reps:31,min:24,max:36}); assert.ok(!run([[0,80,[10,10,11],2,{range:[6,9]}]]).m.tier);
    // Séries inégales ou nombre de séries changé : conseil habituel
    eq(got([[0,[80,80,75],[10,10,10],2]])[0],'base');
    eq(got([[0,80,[10,10],2]])[0],'base');
    assert.strictEqual(L.nextMove([],{range:[8,12],n:3,inc:1}),null);
    // Choix enregistrés : nettoyés, conservés, absents des anciennes séances
    eq(L.cleanMove({a:{a:'keep',code:'back',x:1},b:{a:'x',code:'back'},c:{a:'up',code:'x'},'mauvais id':{a:'up',code:'jump'}}),{a:{a:'keep',code:'back'}});
    eq(L.cleanMove(null),{});
    const saved=L.migrate({v:2,profile:{start:day0},program:DEF,logs:{[day0+'|lundi']:{done:true,ex:{},move:{squat:{a:'keep',code:'ease'}}},[at(7)+'|lundi']:{done:true,ex:{}}}},DEF,at(14));
    eq(saved.logs[day0+'|lundi'].move,{squat:{a:'keep',code:'ease'}}); assert.ok(!('move' in saved.logs[at(7)+'|lundi']));
    eq(L.migrate(JSON.parse(JSON.stringify(saved)),DEF,at(14)).logs,saved.logs,'export puis import');
    // Cran modifiable
    for(const v of [0.25,1,1.25,2.5,20]) assert.strictEqual(L.editCheck('inc',v),null);
    for(const v of [0,0.3,21,NaN,-1]) assert.ok(L.editCheck('inc',v));
    const ed=L.editEx(DEF,'lundi',0,{inc:1.25}); assert.strictEqual(L.incFor(ed.sessions[0].ex[0]),1.25); eq(L.validateProgram(ed),[]);
    // Séances fictives au hasard : jamais de hausse sans RIR ni juste après un arrêt, jamais plus d'un cran, toujours une raison
    let R=7; const rnd=n=>(R=R*48271%2147483647)%n;
    for(let i=0;i<4000;i++){
      const range=[[8,12],[10,15],[5,8]][rnd(3)], inc=[0.5,1,2.5,5][rnd(4)], n=2+rnd(3), list=[]; let kg=inc*rnd(30), d=0;
      for(let j=0,m=1+rnd(8);j<m;j++){ if(!rnd(3)) kg=Math.max(0,kg+inc*(rnd(3)-1)); list.push([d,kg,Array.from({length:n},()=>Math.max(1,range[0]-3+rnd(range[1]-range[0]+6))),rnd(4)?rnd(6):null,rnd(5)?rnd(6)?{}:{move:{a:'follow',code:rnd(2)?'rest':'low'}}:{range:[6,9]}]); d+=1+rnd(9); }
      const gap=1+rnd(30), last=list.at(-1), fatigue=rnd(3), {m,kg:to,target}=run(list,{range,inc,n,fatigue,pause:rnd(2)?90:undefined,phase:rnd(2)?'debutant':undefined},last[0]+gap);
      assert.ok(m.why.length && m.why.every(Boolean) && Number.isFinite(to) && to>=0 && !/NaN|undefined|null/.test(JSON.stringify([m.text||'',m.why,m.options.map(o=>o.label)])),JSON.stringify([list,m]));
      if(target) assert.ok(target.split('-').length===n && target.split('-').every(r=>+r>=1));
      if(to>last[1]) assert.ok(m.code==='load' && last[2].length && last[3]>=2 && to<=last[1]+inc+1e-6 && last[2].every(r=>r>=range[1]));
      if(['resume','pause','ease','back'].includes(m.code)) assert.ok(to<=last[1] && (to<last[1] || m.code!=='ease'));
    }
  }
  // Lot P3 : machine assistée, ordre, séries à l'échec, charge de départ
  {
    const aid='perso-tractions_aide', set=(kg,reps,rir=2)=>({kg,reps,rir,done:true}), sets=(kg,reps,rir)=>reps.map(r=>set(kg,r,rir)), eq=assert.deepStrictEqual;
    assert.ok(L.isAid(aid) && !L.isAid('tractions'));
    const v={name:'Tractions',muscle:'dos',sets:3,min:8,max:12,rest:90,step:5,joints:[],patterns:[],kind:'poly'};
    eq(L.personalExercise(aid,v).id,aid); eq(L.personalExercise(aid,{...v,seconds:true,min:10,max:30}),null);
    const H=(list,o={})=>L.aidHint(list.at(-1),{range:[8,12],need:3,inc:5,past:list,n:3,efforts:list.map(()=>'up'),...o});
    eq(L.aidHint([],{range:[8,12]}).kg,null);
    let h=H([sets(20,[12,12,12])]); eq([h.kg,h.up,h.target],[15,true,[8,8,8]]);
    h=H([sets(20,[10,10,10])]); eq([h.kg,h.up,h.target],[20,undefined,[10,10,11]]);
    eq(H([sets(3,[12,12,12])]).kg,0); h=H([sets(0,[12,12,12])]); eq([h.kg,h.up],[0,undefined]); assert.match(h.text,/poids du corps/);
    for(const o of [{efforts:['hold']},{efforts:['soft']},{efforts:['missing']},{guard:{state:'watch'}},{guard:{state:'ok',exit:true}},{stopped:20},{light:true}]) { const x=H([sets(20,[12,12,12])],o); assert.ok(x.kg===20 && !x.up,JSON.stringify(o)); }
    eq(H([sets(20,[12,12,12])],{guard:{state:'protect',cut:true}}).kg,25); eq(H([sets(20,[10,10,10])],{stopped:30}).kg,30);
    const row=(date,kg,reps,o={})=>({date,sets:sets(kg,reps),range:[8,12],target:'2',effort:'up',...o}), M=(rows,o={})=>L.aidMove(rows,{range:[8,12],n:3,inc:5,today:'2026-03-20',seen:rows.map(r=>r.date),...o});
    let m=M([row('2026-03-13',20,[12,12,12])],{rise:true}); eq([m.code,m.kg,m.target],['load',15,[8,8,8]]);
    eq(M([row('2026-03-13',20,[12,12,12])],{rise:true,choice:{a:'keep',code:'load'}}).kg,20); eq(M([row('2026-03-13',20,[12,12,12])],{rise:true,fatigue:2}).kg,15);
    const fail=[row('2026-02-27',20,[12,12,12]),row('2026-03-06',15,[6,6,6]),row('2026-03-13',15,[6,6,6])];
    eq(M(fail.slice(0,2),{today:'2026-03-13'}).code,'retry'); m=M(fail); eq([m.code,m.kg],['back',20]); eq(M(fail,{choice:{a:'keep',code:'back'}}).kg,15);
    eq([M([row('2026-02-20',20,[10,10,10])]).code,M([row('2026-02-20',20,[10,10,10])]).kg],['resume',25]); eq(M([row('2026-03-04',20,[10,10,10])]).code,'pause');
    eq(M([row('2026-03-13',20,[10,10,10])]).tier,{kg:20,aid:true,reps:30,min:24,max:36});
    // Tendance, historique, records, totaux : moins d'aide = progrès, jamais compté comme un poids soulevé
    const tr=(kg,reps,k,a=true)=>L.trendRow(sets(kg,reps),3,[8,12],'2',k,a);
    eq(L.exerciseTrend([tr(20,[10,10,10],'2026-03-02'),tr(15,[10,10,10],'2026-03-09')]).state,'up');
    eq(L.exerciseTrend([tr(20,[10,10,10],'2026-03-02'),tr(15,[10,10,10],'2026-03-09',false)].map(r=>({...r,aid:undefined}))).state,'steady');
    eq(L.exerciseTrend([tr(10,[10,10,10],'2026-03-02'),tr(15,[10,10,10],'2026-03-09'),tr(20,[10,10,10],'2026-03-16')]).state,'down');
    eq([tr(20,[10,10,10],'x').best,tr(20,[10,10,10],'x').volume],[0,0]);
    const logs={'2026-03-02|a':{done:true,ex:{[aid]:sets(20,[10,10,10])}},'2026-03-09|a':{done:true,ex:{[aid]:[set(15,9),set(15,8),set(20,10)]}}}, rows=L.performanceRows(logs,aid), rec=L.exRecords(rows);
    eq([rows[0].kg,rows[0].low,rows[0].volume],[15,20,0]); eq([rec.kg,rec.reps],[15,9]);
    eq(L.sessionTonnage([{id:aid},{id:'presse'}],{ex:{[aid]:sets(20,[10]),presse:sets(50,[10])}},()=>1),500);
    eq(L.warmupFor([{id:aid,muscles:{dos:1}}],0),[]);
    // Ordre : premier, suivant, superset ; un ajout ou un retrait n'est pas un déplacement
    const ex=['a','b','c'].map(id=>({id}));
    eq(L.orderStep(ex,'a'),{at:1,to:'last'}); eq(L.orderStep(ex,'c'),{at:3,to:'first'}); eq(L.orderStep([ex[0]],'a'),null);
    eq(L.orderStep([{id:'a',pair:true},ex[1],ex[2]],'b').pair,true); eq(L.orderStep([{id:'p',cat:'postural'},...ex],'a').to,'last');
    eq([L.movedIn(ex,[ex[2],ex[0],ex[1]],'c'),L.movedIn(ex,[ex[2],ex[0],ex[1]],'a'),L.movedIn(ex,[ex[1],ex[2]],'c'),L.movedIn(ex,[{id:'z'},...ex],'c'),L.movedIn(ex,ex,'b')],[true,true,false,false,false]);
    // Bloqué depuis 6 semaines, puis déplacé : plus de jugement pendant 3 semaines, puis de nouveau
    const wk=i=>new Date(Date.UTC(2026,0,5+7*i)).toISOString().slice(0,10), stuck=(c,at)=>Array.from({length:c},(_,i)=>row(wk(i),50,[10,10,10],{moved:i===at})), N=(rows,o={})=>L.nextMove(rows,{range:[8,12],n:3,inc:2.5,pause:90,today:wk(rows.length),seen:rows.map(r=>r.date),...o});
    eq(N(stuck(7)).code,'review'); m=N(stuck(7),{moved:true}); eq(m.code,'base'); assert.match(m.why.join(),/3 semaines/);
    eq(N(stuck(9,7)).code,'base'); eq(N(stuck(11,7)).code,'review');
    const drop=[[10,10,10],[9,9,9],[8,8,8]].map((r,i)=>row(wk(i),50,r)); eq(N(drop).code,'ease'); drop[1].moved=true; eq(N(drop).code,'base');
    // Séries à RIR 0 : 70 % de RIR notés au moins, séries « Arrêt » exclues
    const S=(rirs,o={})=>({'2026-03-02|a':{ex:{presse:rirs.map(rir=>({kg:50,reps:8,done:true,...(rir!==null&&{rir}),...o}))}}}), F=r=>L.failShare(S(r),'2026-03-02');
    eq(F([0,0,1,2,2,2,2,null,null,null]),{n:10,noted:7,fail:2,pct:29}); eq(F([0,0,1,2,2,2,null,null,null,null]).pct,null);
    eq(L.failShare(S([0],{stop:true}),'2026-03-02').n,0); eq(L.failShare(S([0]),'2026-03-09').pct,null); eq(L.failShare(S([0]),'2026-03-02',()=>true).n,0);
    // Charge de départ : arrondie en dessous, jamais plus lourde que la série connue à reps égales
    eq(L.startLoad({kg:50,reps:10,rir:2},8,2.5),47.5); eq(L.startLoad({kg:50,reps:19,rir:2},8,2.5),null); eq(L.startLoad({kg:0,reps:8,rir:0},8,2.5),null); eq(L.startLoad({kg:1,reps:5,rir:0},8,2.5),null);
    for(let r=1;r<=15;r++) for(const inc of [1,2.5]) { const k=L.startLoad({kg:60,reps:r,rir:0},r,inc); assert.ok(k<60 && Math.abs(k/inc-Math.round(k/inc))<1e-6); }
  }
  // Même règle par les fonctions de l'appli : objectif, encadré du coach, choix, suivi des genoux inchangé
  {
    const vm=require('vm'), ctx=vm.createContext({assert,structuredClone,CIQUAL:[],bodySvg:()=>'',navigator:{},localStorage:{getItem:()=>null}});
    for(const name of ['logic','programme-defaut','catalogue','app']){
      const src=require('fs').readFileSync(__dirname+'/'+name+'.js','utf8');
      vm.runInContext(name==='app'?src.slice(0,src.indexOf('document.addEventListener')):src,ctx);
    }
    vm.runInContext(`{
      db.profile={start:addDays(wk(),-28),trackedZones:[]}; db.program=JSON.parse(JSON.stringify(DEFAULT_PROGRAM)); applyProgram();
      const sid='mardi', ses=P.sessions.find(s=>s.id===sid), e=ses.ex.find(x=>x.id==='presse'), H=()=>hintFor(e,sid), range=rangeFor(week(),e), n=plannedSets(wk(),e);
      const add=(w,ago,kg,reps,o={})=>db.logs[addDays(wk(),-7*w)+'|'+sid]={start:5,date:addDays(today(),-ago),done:true,light:false,trendMeta:{presse:{n,range:range.join('-'),target:'2'}},ex:{presse:Array.from({length:n},()=>({kg,reps,rir:5,done:true}))},...o};
      const same=(a,b)=>assert.strictEqual(JSON.stringify(a),JSON.stringify(b));
      add(1,7,100,range[1]); ui.sid=sid; ui.open='presse';
      same([H().move.code,H().kg,H().target],['load',105,Array(n).fill(range[0])]);
      db.fatigue[addDays(wk(),-7)]={count:2}; same([H().move.code,H().kg],['load',105]); db.fatigue[addDays(wk(),-7)]={count:3}; same(H().move,undefined); db.fatigue={};
      const page=viewFocus(); assert.doesNotMatch(page,/Pourquoi \\?/); assert.match(page,/<details class="coach" open><summary><span class="g">Palier validé ! Place à 105\u00a0kg\u00a0· [^]*Rester à 100 kg<\\/button><\\/div><\\/details>/); assert.match(page,/Rester à 100 kg/); assert.match(page,/Arrête-toi à/);
      logFor(wk(),sid).move={presse:{a:'keep',code:'load'}}; same([H().kg,H().target],[100,Array(n).fill(range[1])]); assert.match(viewFocus(),/Reprendre la proposition/);
      delete db.logs[wk()+'|'+sid].move;
      // Encadré du coach : replié, le choix vaut pour tout ; sans explication, rien à replier ; genoux suivis : ni défi ni encouragement à forcer
      coachOpen=false; assert.match(viewFocus(),/<details class="coach"><summary>/); coachOpen=true;
      assert.strictEqual(coachBox(e,{done:true,ex:{}},{text:'A <b>.'},''),'<div class="coach"><span class="g">A &lt;b&gt;</span></div>');
      assert.doesNotMatch(coachBox({...e,rehab:{}},{ex:{}},{text:'Cap.',say:['Ton défi']},''),/défi|details/);
      assert.match(coachBox(e,{ex:{}},{text:'Cap.',say:['Ton défi']},''),/<details.*Ton défi/);
      // Repos ajouté sur un plateau : dans l'étiquette et le chrono, noté à la 1re série, oublié si elle est annulée
      db.logs={}; for(let i=1;i<=4;i++) add(i,7*i,100,range[1]-1); Object.values(db.logs).forEach(l=>l.ex.presse.forEach(x=>x.rir=2));
      if(H().move.code==='rest'){
        assert.match(viewFocus(),new RegExp('Repos '+mmss(e.rest+15))); assert.match(viewFocus(),/Décharge ponctuelle/);
        const l=logFor(wk(),sid); l.ex.presse=[{kg:100,reps:9,done:true}]; rememberMove(l,e,sid); same(l.move,{presse:{a:'follow',code:'rest'}}); same(H().move.rest,15);
        l.ex.presse[0].done=false; rememberMove(l,e,sid); same(l.move,{}); delete db.logs[wk()+'|'+sid];
      } else assert.fail(JSON.stringify(H().move));
      // Séance terminée : prochains objectifs repliés
      { db.logs={}; add(1,7,100,range[1]); const l=add(0,0,100,range[0]); assert.match(viewNextGoals(wk(),exsOf(ses,l),sid,l),/<details[^>]*><summary>Prochains objectifs/); assert.doesNotMatch(viewNextGoals(wk(),exsOf(ses,l),sid,l),/NaN|undefined/); }
      // Arrêt : semaine allégée comptée comme une séance faite
      db.logs={}; add(4,25,100,range[1]); same([H().move.code,H().kg],['resume',90]); assert.ok(!volumeFits(H()));
      add(2,12,60,8,{light:true}); same(H().move.code,'load');
      // Suivi des genoux : conseil d'avant, sans proposition
      db.logs={}; add(1,7,100,range[1]); db.rehab={on:true,ref:'Marche',max:3,ids:['presse'],phase:0,phases:[{n:'A',adj:{}}]};
      const knee=hintFor(exsOf(ses,{}).find(x=>x.id==='presse'),sid); same([knee.kg,knee.move],[100,undefined]);
      // Dernière série sans RIR : question posée une fois, pas en semaine allégée ni avant la dernière série
      delete db.rehab; const asked=[]; showRir=(id,i)=>asked.push(id+i);
      const log=logFor(wk(),sid); log.start=6; log.ex.presse=Array.from({length:n},()=>({kg:100,reps:8,done:true}));
      askLastRir('presse',0); same(asked,[]); askLastRir('presse',n-1); same(asked,['presse'+(n-1)]);
      log.ex.presse[n-1].rir=2; askLastRir('presse',n-1); delete log.ex.presse[n-1].rir; log.light=true; askLastRir('presse',n-1); same(asked.length,1);
      // Lot P3 dans l'appli : ordre proposé sur un blocage de 6 semaines, machine assistée, charge de départ
      db.logs={}; db.profile.since=''; for(let i=1;i<=7;i++) add(i,7*i,100,range[0]+1); Object.values(db.logs).forEach(l=>l.ex.presse.forEach(x=>x.rir=2));
      same(H().move.code,'review'); assert.match(viewFocus(),/Changer l’ordre/);
      { const old=structuredClone(ses); old.ex=[...old.ex.filter(x=>x.id!=='presse')]; old.ex.splice(ses.ex.findIndex(x=>x.id==='presse')?0:1,0,structuredClone(ses.ex.find(x=>x.id==='presse')));
        for(const l of Object.values(db.logs)) l.recorded=old; same(H().move.code,'base'); assert.match(H().move.why.join(),/3 semaines/); assert.ok(trendFor(e,sid).state!=='plateau'); }
      { db.logs={}; assert.match(viewFocus(),/Estimer ma charge de départ/); assert.doesNotMatch(viewFocus(),/NaN|undefined/); }
    }`,ctx);
  }
  console.log('logic ok');
})().catch(e => { console.error(e); process.exit(1); });
