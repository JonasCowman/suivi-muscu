// Logique du programme. Le programme actif (par défaut ou importé) est chargé avec setProgram().
const MUSCLES = {
  pecs: 'Pectoraux', epaules_avant: 'Deltoïdes antérieurs', epaules_lat: 'Deltoïdes latéraux', epaules_post: 'Deltoïdes postérieurs', dos: 'Dos', trapezes: 'Trapèzes', lombaires: 'Lombaires',
  biceps: 'Biceps', triceps: 'Triceps', avantbras: 'Avant-bras', abdos: 'Abdominaux',
  quadriceps: 'Quadriceps', ischios: 'Ischios', adducteurs: 'Adducteurs', fessiers: 'Fessiers', mollets: 'Mollets',
};

// Tags universels des exercices, pour relier les zones suivies aux exercices
const JOINTS = { epaules: 'Épaules', coudes: 'Coudes', poignets: 'Poignets', lombaires: 'Lombaires', hanches: 'Hanches', genoux: 'Genoux', chevilles: 'Chevilles' };
const PATTERNS = { poussee: 'Poussée', tirage: 'Tirage', quads: 'Quadriceps', ischios: 'Ischios' };
const TAGS = Object.fromEntries([...Object.entries(JOINTS).map(([k, l]) => ['joint:' + k, l]), ...Object.entries(PATTERNS).map(([k, l]) => ['pattern:' + k, l])]);
const exTags = e => [...(e.joints || []).map(k => 'joint:' + k), ...(e.patterns || []).map(k => 'pattern:' + k)];

let P = null; // programme actif ; P.start = date de début effective (profil ou programme)

function setProgram(prog, startOverride) { P = Object.assign({}, prog, { start: startOverride || prog.start }); return P; }

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
// Fourchette [min, max] : reps jusqu'à 100, secondes jusqu'à 600 (exercice en durée)
const isRange = (r, max = 100) => Array.isArray(r) && r.length === 2 && isInt(r[0], 1, max) && isInt(r[1], r[0], max);
const isText = v => typeof v === 'string' && !!v.trim();
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
// Début de la pratique « AAAA-MM », depuis 1950, jamais après le mois de today (« AAAA-MM-JJ »)
const isSince = (v, today) => typeof v === 'string' && /^(19[5-9]\d|20\d\d)-(0[1-9]|1[0-2])$/.test(v) && v <= String(today).slice(0, 7);
// Lettres, chiffres, tirets : les identifiants servent de clés et d'attributs HTML
const isId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) && !(v in {});

const isWarm = x => isObj(x) && isInt(x.reps, 1, 30) && typeof x.pct === 'number' && x.pct >= 0.1 && x.pct <= 0.95 && isInt(x.rest, 0, 600);

// Vérifie un programme importé. Renvoie la liste des erreurs (vide si valide). Ne plante jamais, quel que soit le fichier.

// Édition de la structure. Les identifiants déjà utilisés ne sont jamais renumérotés.
// Machine assistée (choix de l'utilisateur, 01/01/2027) : les kilos notés sont l'aide, donc moins de kilos = plus difficile.
// Marque portée par l'identifiant, comme « _hold » : historique, archives et programmes importés la gardent sans champ en plus
const AID = '_aide', isAid = id => String(id).endsWith(AID);
function personalExercise(id, v) {
  const {name,muscle,sets,min,max,rest,step,seconds,joints,patterns,kind} = v;
  if (!isId(id) || !id.startsWith('perso-') || (seconds && isAid(id)) || !isText(name) || name.length>80 ||
      !Object.hasOwn(MUSCLES,muscle) || !isInt(sets,1,10) || !isRange([min,max],seconds?600:100) ||
      (seconds && min<5) || !isInt(rest,10,600) || (!seconds && !(Number.isFinite(step) && step>0 && step<=20)) ||
      !['poly','iso'].includes(kind) || !Array.isArray(joints) || !Array.isArray(patterns) ||
      !joints.every(x=>Object.hasOwn(JOINTS,x)) || !patterns.every(x=>Object.hasOwn(PATTERNS,x))) return null;
  return {id,n:name.trim(),s:sets,r:[min,max],rest,muscles:{[muscle]:1},joints,patterns,iso:kind==='iso',
    ...(seconds?{unit:'s'}:{inc:step}),separate:true};
}

function editorSession(p, source, id, name, dow) {
  const s = source ? JSON.parse(JSON.stringify(source)) : { ex: [] };
  s.id = id; s.name = name;
  if (dow === '') delete s.dow;
  else { s.dow = Number(dow); p.customDays = true; }
  for (const e of s.ex) {
    delete e.resumeSid; delete e.resumeUntil; delete e.formatChanged; delete e.since;
    e.separate = true;
  }
  p.sessions.push(s);
  return s;
}

function removePart(p, s, index) {
  if (index == null) {
    if (p.sessions.length === 1) return false;
    p.sessions.splice(p.sessions.indexOf(s), 1);
    if (p.advice) p.advice = p.advice.filter(a => {
      if (!a.s) return true;
      a.s = a.s.filter(id => id !== s.id);
      return a.s.length;
    });
  } else {
    if (s.ex[index - 1]?.pair) {
      delete s.ex[index - 1].pair;
      delete s.ex[index - 1].pairRest;
    }
    s.ex.splice(index, 1);
  }
  if (p.keyLifts) p.keyLifts = p.keyLifts.filter(id => p.sessions.some(x => x.ex.some(e => e.id === id)));
  cleanLinked(p);
  return true;
}

function editorStatus(c, profile, tags, w) {
  if (c.incompatibleWith.some(t => tags.includes(t))) return 'Profil incompatible';
  if (profile.refused?.includes(c.id)) return 'Exercice exclu';
  if (profile.equipment && !c.equipment.some(a => a.every(id => profile.equipment.includes(id)))) return 'Matériel absent';
  if (c.fromWeek > w) return 'Disponible en semaine ' + c.fromWeek;
  return '';
}

function lastReference(logs, id) {
  return Object.entries(logs).filter(([,l]) => l.done && !l.light && l.plateau?.[id]?.action!=='ease' && doneSets(l.ex[id]).length)
    .sort(([a,x],[b,y]) => b.slice(0,10).localeCompare(a.slice(0,10)) || (y.start || 0)-(x.start || 0))
    .map(([k,l]) => ({ key:k.slice(0,10), sid:k.split('|')[1], date:l.date || k.slice(0,10), sets:doneSets(l.ex[id]), meta:l.trendMeta?.[id] }))[0];
}

function sessionStarted(l) {
  return !!(l.start || l.done || Object.keys(l.ex).length || Object.keys(l.warm || {}).length || Object.keys(l.swap || {}).length);
}
const hasSets = l => Object.values(l?.ex || {}).some(a => doneSets(a).length);
// Séance sautée (choix de l'utilisateur, 01/01/2027) : terminée sans aucune série, ou jamais commencée alors qu'une séance suivante du programme l'est.
// Calculé, jamais enregistré : la faire ou la noter après coup suffit. Genou facultatif exclu
function isSkipped(sessions, logs, key, sid) {
  const log = s => logs[key + '|' + s.id], i = sessions.findIndex(s => s.id === sid), l = logs[key + '|' + sid];
  if (i < 0 || sid === KNEE_SID || hasSets(l)) return false;
  return !!l?.done || (!l?.start && sessions.slice(i + 1).some(s => s.id !== KNEE_SID && (hasSets(log(s)) || (log(s)?.start && !log(s).done))));
}
function editorWeek(logs, key, original, draft) {
  let started = false, locked = false;
  for (const [k,l] of Object.entries(logs)) {
    if (!k.startsWith(key+'|') || !sessionStarted(l)) continue;
    started = true;
    const sid = k.split('|')[1], find = p => p.sessions.find(s => s.id === sid);
    if (JSON.stringify(find(original)) !== JSON.stringify(find(draft)) ||
        JSON.stringify(original.linked) !== JSON.stringify(draft.linked)) locked = true;
  }
  return { started, locked };
}

// Garder le contexte de chaque séance avant remplacement de son modèle.
function rememberSessions(db) {
  const original = db.program;
  if (!original) return;
  for (const [k,l] of Object.entries(db.logs)) {
    if (l.recorded || !(l.done || l.start || Object.keys(l.ex).length)) continue;
    const s = original.sessions.find(x => x.id === k.split('|')[1]);
    if (s) l.recorded = s;
  }
}
function installEdit(db, p, key) {
  rememberSessions(db);
  const original = db.program;
  for (const s of p.sessions) for (const e of s.ex) {
    const old = original.sessions.find(x => x.id === s.id)?.ex.find(x => x.id === e.id);
    if (old && linkSig(old) !== linkSig(e)) {
      e.since = key;
      e.formatChanged = true;
    }
  }
  db.oldEx = { ...db.oldEx, ...oldExFrom(db.logs, original, p) };
  if (db.earlyEdit?.date!==key) db.prev = { program:original, start:db.profile.start };
  db.program = p;
  delete db.pendingEdit;
}

function canResume(last,n,range) {
  return !!last && last.sets.length === n && !last.sets.some(x=>x.stop) &&
    (last.meta?.n ?? n) === n && (!last.meta?.range || last.meta.range === range);
}

function sharedExercise(p, e) {
  return !!e.plan || (!e.separate && (e.cat === 'postural' || !!p?.linked?.includes(e.id)));
}
function referenceAllowed(p, e, sid, source, day, log) {
  if (e.plan) return true; // exercice d'un niveau : un seul historique, toutes séances comprises
  if (e.since && day < e.since) return false;
  if (e.resumeSid && source !== sid && source === e.resumeSid && e.resumeUntil && day > e.resumeUntil) return false;
  if (source === sid) return true;
  if (e.separate) return source === e.resumeSid;
  const other = (log.recorded || p.sessions.find(s => s.id === source))?.ex.find(x => x.id === e.id);
  return !other?.separate;
}

// Blocs de 6 semaines de travail, sans semaine allégée prévue : seul le bilan de fatigue en déclenche une (choix de l'utilisateur, 20/12/2026)
function standardMesos(blocks) {
  return blocks.map((b, i) =>
    ({ id: 'B' + (i + 1), name: `Bloc ${i + 1} ${b.name}`, from: 6 * i + 1, to: 6 * i + 6, phase: 'Prise de muscle', bigR: [...b.poly], rirBig: b.rirPoly, rirIso: b.rirIso }));
}

function manualProgram(name,start,weeks,ids,blocks) {
  if (!isText(name) || name.trim().length>80 || !isDate(start) || ![6,12,18,24].includes(weeks) ||
      !Array.isArray(ids) || !isInt(ids.length,1,7) || !ids.every(isId) || new Set(ids).size!==ids.length) return null;
  return {format:'suivi-muscu-programme',version:1,manual:true,name:name.trim(),start,weeks,rirLight:'3',
    mesos:standardMesos(blocks.slice(0,weeks/6)),sessions:ids.map((id,i)=>({id,name:'Séance '+(i+1),ex:[]}))};
}

function validManualDraft(p) {
  return isObj(p) && p.manual===true && (p.customCycles===true || [6,12,18,24].includes(p.weeks)) &&
    Array.isArray(p.sessions) && isInt(p.sessions.length,1,7) &&
    !validateProgram(p,true).length && !programTooLong(p).length;
}

function cancelManualPlan(db) {
  if (!validManualDraft(db.next) || db.manualDraft) return false;
  db.manualDraft=db.next;
  db.next=null;
  return true;
}

function manualSummary(p, zones=[]) {
  const days=new Set(), repeated=new Set(), tracked=new Set();
  for(const s of p.sessions) {
    if(s.dow!==undefined) {
      if(days.has(s.dow)) repeated.add(s.dow);
      days.add(s.dow);
    }
    for(const e of s.ex) if(zones.some(z=>z.tags.some(t=>exTags(e).includes(t)))) tracked.add(e.n);
  }
  return {end:addDays(mondayOf(p.start),7*p.weeks-1),repeated:[...repeated],tracked:[...tracked],
    empty:p.sessions.filter(s=>!s.ex.length).map(s=>s.name)};
}

function validateProgram(p, allowEmpty=false) {
  const err = [];
  if (!isObj(p)) return ['Le fichier ne contient pas de programme.'];
  const optText = (o, keys, w) => keys.forEach(k => { if (o[k] !== undefined && typeof o[k] !== 'string') err.push(`${w} : "${k}" doit être un texte.`); });
  if (p.format !== 'suivi-muscu-programme') err.push('Champ "format" : doit valoir "suivi-muscu-programme".');
  if (!isText(p.name)) err.push('Champ "name" : nom du programme manquant.');
  if (!isDate(p.start)) err.push('Champ "start" : date de début au format AAAA-MM-JJ.');
  if (!isInt(p.weeks, 1, 104)) err.push('Champ "weeks" : nombre de semaines entre 1 et 104.');
  const exIds = new Set();
  if (!Array.isArray(p.sessions) || !p.sessions.length) err.push('Champ "sessions" : au moins une séance.');
  else {
    const sIds = new Set();
    p.sessions.forEach((s, i) => {
      if (!isObj(s)) return err.push(`Séance ${i + 1} : contenu invalide.`);
      const where = `Séance ${i + 1}${isText(s.name) ? ` (${s.name})` : ''}`;
      if (!isId(s.id)) err.push(`${where} : "id" manquant ou invalide (lettres sans accent, chiffres, tirets).`);
      if (sIds.has(s.id)) err.push(`${where} : "id" en double (${s.id}).`);
      sIds.add(s.id);
      if (!isText(s.name)) err.push(`${where} : "name" manquant.`);
      optText(s, ['focus'], where);
      if (s.dow !== undefined && !isInt(s.dow, 0, 6)) err.push(`${where} : "dow" = jour de 0 (dimanche) à 6 (samedi).`);
      if (!Array.isArray(s.ex) || (!allowEmpty && !s.ex.length)) return err.push(`${where} : aucun exercice.`);
      const inSession = new Set();
      s.ex.forEach((e, j) => {
        if (!isObj(e)) return err.push(`${where}, exercice ${j + 1} : contenu invalide.`);
        const w = `${where}, exercice ${j + 1}${isText(e.n) ? ` (${e.n})` : ''}`;
        if (!isId(e.id)) err.push(`${w} : "id" manquant ou invalide (lettres sans accent, chiffres, tirets).`);
        if ((e.since !== undefined && !isDate(e.since)) || (e.resumeSid !== undefined && !isId(e.resumeSid)) || (e.resumeUntil !== undefined && !isDate(e.resumeUntil)) || (e.separate !== undefined && e.separate !== true)) err.push(w + ' : référence invalide.');
        if (inSession.has(e.id)) err.push(`${w} : "id" en double dans la séance (${e.id}).`);
        inSession.add(e.id);
        exIds.add(e.id);
        if (!isText(e.n)) err.push(`${w} : nom "n" manquant.`);
        optText(e, ['tempo', 'note'], w);
        if (!isInt(e.s, 1, 10)) err.push(`${w} : "s" = nombre de séries entre 1 et 10.`);
        const top = e.unit === 's' ? 600 : 100;
        if (e.unit !== undefined && e.unit !== 's') err.push(`${w} : "unit" = "s" (durée en secondes) ou supprime le champ.`);
        if (e.unit === 's' && isAid(e.id)) err.push(`${w} : une machine assistée (identifiant en "${AID}") se note en répétitions, sans "unit".`);
        if (!isRange(e.r, top)) err.push(`${w} : "r" = fourchette ${e.unit === 's' ? 'de secondes [min, max], 600 au plus' : 'de reps [min, max]'}.`);
        if (!isInt(e.rest, 10, 600)) err.push(`${w} : "rest" = repos en secondes (10 à 600).`);
        if (e.bonus !== undefined && !isInt(e.bonus, 1, (e.s || 1))) err.push(`${w} : "bonus" doit être inférieur ou égal à "s".`);
        if (e.extra !== undefined && !(isObj(e.extra) && isInt(e.extra.from, 1, 104) && isInt(e.extra.to, e.extra.from, 104) && isInt(e.extra.s, 1, 5))) err.push(`${w} : "extra" = { "from": semaine, "to": semaine, "s": séries en plus (1 à 5) }.`);
        for (const [k, list] of [['joints', JOINTS], ['patterns', PATTERNS]]) if (e[k] !== undefined && !(Array.isArray(e[k]) && e[k].every(x => Object.hasOwn(list, x)))) err.push(`${w} : "${k}" = liste parmi ${Object.keys(list).join(', ')}.`);
        // Superset : pair = lié à l'exercice suivant ; jamais sur le dernier, jamais deux de suite (2 exercices au plus)
        if (e.pair !== undefined && (e.pair !== true || j === s.ex.length - 1 || (s.ex[j + 1] || {}).pair === true)) err.push(`${w} : "pair" = true lie l'exercice au suivant (superset de 2), jamais sur le dernier ni sur deux exercices de suite.`);
        // Échauffement perso : liste de séries W (0 à 6) ; absent = calcul automatique, [] = aucune. Jamais en durée
        if (e.warm !== undefined && !(Array.isArray(e.warm) && e.unit !== 's' && e.warm.length <= 6 && e.warm.every(isWarm))) err.push(`${w} : "warm" = liste de 0 à 6 séries { "reps": 1 à 30, "pct": 0,1 à 0,95, "rest": 0 à 600 s }, jamais avec "unit".`);
        if (e.pairRest !== undefined && !(e.pair === true && isInt(e.pairRest, 10, 600))) err.push(`${w} : "pairRest" = repos après le superset en secondes (10 à 600), seulement avec "pair".`);
        if (e.cat !== undefined && e.cat !== 'postural') err.push(`${w} : "cat" = "postural" ou supprime le champ.`);
        if (e.inc !== undefined && !(typeof e.inc === 'number' && e.inc > 0 && e.inc <= 20)) err.push(`${w} : "inc" = hausse de charge en kg (plus de 0, 20 maximum).`);
        if (!isObj(e.muscles) || !Object.keys(e.muscles).length) err.push(`${w} : "muscles" manquant.`);
        else for (const [m, k] of Object.entries(e.muscles)) {
          if (!Object.hasOwn(MUSCLES, m)) err.push(`${w} : muscle inconnu "${m}" (possibles : ${Object.keys(MUSCLES).join(', ')}).`);
          if (!(typeof k === 'number' && k > 0 && k <= 1)) err.push(`${w} : coefficient du muscle "${m}" entre 0 et 1.`);
        }
        if (e.ranges !== undefined && !(Array.isArray(e.ranges) && e.ranges.every(x => isObj(x) && isInt(x.from, 1, 104) && isRange(x.r, top)))) err.push(`${w} : "ranges" = [{ "from": semaine, "r": [min, max] }].`);
      });
    });
  }
  if (!Array.isArray(p.mesos) || !p.mesos.length) err.push('Champ "mesos" : au moins un mésocycle.');
  else if (!p.mesos.every(m => isObj(m) && isInt(m.from, 1, 104) && isInt(m.to, m.from, 104))) err.push(`Mésocycle ${p.mesos.findIndex(m => !(isObj(m) && isInt(m.from, 1, 104) && isInt(m.to, m.from, 104))) + 1} : "from" et "to" = semaines de début et de fin.`);
  else {
    const sorted = [...p.mesos].sort((a, b) => a.from - b.from);
    let next = 1;
    for (const m of sorted) {
      const w = `Mésocycle "${isText(m.name) ? m.name : 'S' + m.from}"`;
      if (m.from !== next) err.push(`${w} : commence en semaine ${m.from}, attendu ${next} (pas de trou ni de chevauchement).`);
      next = m.to + 1;
      if (!isText(m.name)) err.push(`${w} : "name" manquant.`);
      optText(m, ['phase', 'kcal'], w);
      if ((m.isoR!==undefined && (!isRange(m.isoR) || !cycleRir(m.rirBig) || !cycleRir(m.rirIso))) ||
          (m.cut!==undefined && !isInt(m.cut,1,99)) ||
          (m.lightRir!==undefined && !cycleRir(m.lightRir)) ||
          (m.sourceWeeks!==undefined && !isRange(m.sourceWeeks,104)) ||
          (m.weekly!==undefined && (m.deload || !Array.isArray(m.weekly) || m.weekly.length!==m.to-m.from+1 ||
            !m.weekly.every(row=>Array.isArray(row) && row.length===2 && row.every(cycleRir)))))
        err.push(w+' : vérifie les répétitions, les RIR hebdomadaires et l’allègement.');
      if (m.adapt !== undefined && (m.deload || !isObj(m.adapt) ||
          !['ease','force','volume'].includes(m.adapt.kind) ||
          (m.adapt.kind==='volume' && !isId(m.adapt.id)))) err.push(w+' : adaptation invalide.');
      if (!m.deload && (!isRange(m.bigR) || !isText(m.rirBig) || !isText(m.rirIso))) err.push(`${w} : "bigR", "rirBig" et "rirIso" obligatoires (sauf semaine allégée).`);
    }
    if (isInt(p.weeks, 1, 104) && next !== p.weeks + 1) err.push(`Les mésocycles doivent couvrir les semaines 1 à ${p.weeks}.`);
    if (sorted[0].deload) err.push('Le premier mésocycle ne peut pas être une semaine allégée.');
  }
  if (p.rirLight !== undefined && !isText(p.rirLight)) err.push('Champ "rirLight" : RIR des semaines allégées, entre guillemets.');
  if (p.rirWeeks !== undefined && !(isObj(p.rirWeeks) && Object.values(p.rirWeeks).every(isText))) err.push('Champ "rirWeeks" : { "semaine": "RIR" }, RIR entre guillemets.');
  if (p.daily !== undefined && !(isObj(p.daily) && isText(p.daily.n) && (p.daily.detail === undefined || typeof p.daily.detail === 'string'))) err.push('Champ "daily" : { "n": "nom", "detail": "précision" } ou supprime le champ.');
  if (p.keyLifts !== undefined && !Array.isArray(p.keyLifts)) err.push('Champ "keyLifts" : liste d\'identifiants d\'exercices.');
  const exOk = Array.isArray(p.sessions) && p.sessions.every(s => isObj(s) && Array.isArray(s.ex) && s.ex.every(isObj));
  if (p.linked !== undefined && !(Array.isArray(p.linked) && new Set(p.linked).size === p.linked.length && p.linked.every(id => isId(id) && exOk && linkable(p, id)))) err.push('Champ "linked" : exercices à progression commune, chacun présent dans au moins 2 séances avec les mêmes séries, fourchette, "extra", "bonus" et "unit".');
  for (const id of Array.isArray(p.keyLifts) ? p.keyLifts : []) if (!exIds.has(id)) err.push(`"keyLifts" : exercice "${id}" introuvable dans les séances.`);
  const sids = Array.isArray(p.sessions) ? p.sessions.map(x => isObj(x) && x.id) : [];
  if (p.advice !== undefined && !(Array.isArray(p.advice) && p.advice.length <= 20 && p.advice.every(a => isObj(a) && isText(a.t) && a.t.length <= 200 && (a.s === undefined || (Array.isArray(a.s) && a.s.every(x => sids.includes(x)))))))
    err.push('Champ "advice" : [{ "t": "conseil", "s": [identifiants de séance] }], "s" facultatif.');
  return err;
}

// Programme actif, sinon exercice gardé d'un ancien programme
function exMuscles(id, oldEx = {}) { for (const s of P.sessions) for (const e of s.ex) if (e.id === id) return e.muscles || {}; return (oldEx[id] || {}).muscles || {}; }

// Exercices de « from » déjà faits et absents de « active » : { id: { n, muscles } }, pour garder leur courbe et leurs séries
function oldExFrom(logs, from, active) {
  const ids = new Set(active.sessions.flatMap(s => s.ex.map(e => e.id))), out = {};
  const done = new Set(Object.values(logs).flatMap(l => Object.keys(l.ex).filter(id => doneSets(l.ex[id]).length)));
  for (const s of from.sessions) for (const e of s.ex) if (done.has(e.id) && !ids.has(e.id)) out[e.id] = { n: e.n, muscles: e.muscles };
  return out;
}

// Séries prévues par muscle sur une semaine normale du programme
// Le bloc de travail et sa semaine allégée forment un seul bilan.
// Semaines réelles du programme, sans prolonger le dernier bloc après sa fin.
function programCalendar(shifts=[]) {
  const weeks=[];
  for(let d=mondayOf(P.start); ; d=addDays(d,7)) {
    const w=rawWeek(d,shifts);
    if(w>P.weeks) break;
    const m=shifts.includes(d) || w<1 ? null : mesoOf(w);
    weeks.push({start:d<P.start?P.start:d,end:addDays(d,6),w:m?w:null,m});
  }
  return weeks;
}

function cycleBlocks() {
  const blocks=[];
  for (const m of [...P.mesos].sort((a,b)=>a.from-b.from)) {
    if (m.deload && blocks.length) blocks.at(-1).to=m.to;
    else blocks.push({name:m.name,from:m.from,to:m.to});
  }
  return blocks;
}

function plateauOptions(trend, blocked, busy) {
  if (blocked || busy || trend.state!=='plateau') return null;
  const kg=trend.rows.at(-1)?.kg;
  return {kg, target:kg>0 && !trend.rows.at(-1).aid?Math.round(kg*90)/100:null};
}

function cleanPlateau(v) {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([id,x])=>isId(id) && isObj(x) &&
    (x.action==='keep' || (x.action==='ease' && Number.isFinite(x.target) && x.target>0)))
    .map(([id,x])=>[id,x.action==='ease'?{action:'ease',target:x.target}:{action:'keep'}]));
}

// Exercice j de la séance hors durée et hors superset : les changements de nombre de séries ne concernent que ceux-là
const soloEx = (list, j) => !list[j].unit && !list[j].pair && !(list[j - 1] || {}).pair;

// Série de plus à la place de la hausse de charge (choix de l'utilisateur, 20/12/2026). null : rien à proposer.
// list : exercices de la séance au programme, dans l'ordre ; i : rang de l'exercice ; n : séries prévues cette semaine ;
// range : fourchette de la semaine ; rows : séances passées de l'exercice, la plus récente en dernier, { sets, target, range } ;
// phase : practicePhase() ; ready : conditions vérifiées par l'écran (bilan de fatigue à 0 ou 1 signal, rien en baisse
// ni en protection, semaine normale, pas de modification prévue) ; lastAdd : date du dernier ajout dans cette séance
function volumeOffer({ list, i, n, range, rows, phase, ready, lastAdd, today, inc }) {
  const ex = list[i];
  if (!ex || !ready || !phase || phase.key === 'debutant' || !soloEx(list, i) || ex.s !== 3 || n !== 3) return null;
  // 1er exercice d'abord : ceux à 3 séries placés avant doivent déjà être à 4, et le dernier ajout dater d'au moins 7 jours
  if (list.slice(0, i).some((x, j) => soloEx(list, j) && x.s === 3) || (lastAdd && dayDiff(lastAdd, today) < 7)) return null;
  const recent = rows.slice(-3);
  if (recent.length < 3) return null;
  // Réserve nette sur 3 séances : dernière série au-dessus du haut du RIR visé, 3 séries, même fourchette, sans « Arrêt »
  for (const r of recent) {
    const m = /^\s*(\d)(?:\s*-\s*(\d))?\s*$/.exec(r.target), sets = r.sets || [];
    if (!m || sets.length !== 3 || sets.some(s => s.stop) || r.range[0] !== range[0] || r.range[1] !== range[1]) return null;
    if (!isRir(sets[2].rir) || sets[2].rir <= +(m[2] || m[1])) return null;
  }
  // Dernière séance au haut de la fourchette sur toutes les séries, à une seule charge (là où la hausse serait proposée)
  const last = recent[2].sets, kg = last[0].kg;
  if (!(kg >= 0) || last.some(s => s.kg !== kg || !(s.reps >= range[1]))) return null;
  return { kg, up: +(kg + inc).toFixed(2) };
}

// 1re séance avec la série ajoutée : haut de fourchette sur les séries d'avant, bas sur la nouvelle
const addedSetTarget = (range, n) => [...Array(n - 1).fill(range[1]), range[0]];

// Retour en arrière (choix de l'utilisateur, 20/12/2026) : passer de 4 à 3 séries plus lourdes quand la dernière s'effondre.
// null : rien à proposer. Paramètres comme volumeOffer() ; ready : en forme, sans protection, semaine normale, pas de modification prévue
function cutOffer({ list, i, n, rows, phase, ready, inc }) {
  const ex = list[i];
  if (!ex || !ready || !phase || !['avance', 'expert'].includes(phase.key) || !soloEx(list, i) || ex.s !== 4 || n !== 4) return null;
  // Séance à 4 séries, une seule charge, sans « Arrêt »
  const four = r => r.sets.length === 4 && r.sets.every(s => !s.stop && s.kg >= 0 && s.kg === r.sets[0].kg);
  const spread = sets => Math.max(...sets.map(s => s.reps)) - Math.min(...sets.map(s => s.reps));
  // Chute : 3 premières séries à 1 rep d'écart au plus, dernière à 60 % de leur moyenne au plus (5 x dernière <= somme des 3)
  const fall = r => { const a = r.sets.slice(0, 3); return four(r) && spread(a) <= 1 && 5 * r.sets[3].reps <= a.reduce((t, s) => t + s.reps, 0); };
  const recent = rows.slice(-3);
  if (recent.length < 3 || !recent.every(fall)) return null;
  // Une 4e série récente est normalement plus faible : elle doit avoir déjà rejoint les autres avant la chute
  if (!rows.slice(0, -3).some(r => four(r) && spread(r.sets) <= 1)) return null;
  const kg = recent[2].sets[0].kg;
  return { kg, up: +(kg + inc).toFixed(2) };
}

// Choix enregistré dans la séance, par exercice : 'add' (série ajoutée), 'load' (hausse de charge gardée),
// 'cut' (série retirée) ou 'keep' (4 séries gardées)
function cleanVolume(v) {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([id, x]) => isId(id) && ['add', 'load', 'cut', 'keep'].includes(x)));
}

// Points à surveiller seulement : les autres exercices se lisent dans leur séance, sur le bilan
function blockRecommendations(r) {
  const advice=[];
  const add=(title,text,items=[])=>advice.push({title,text,items:items.map(x=>({id:x.id,sid:x.sid,name:x.name,session:x.session}))});
  if (!r.sessions && !r.sets && !r.red && !r.orange) return advice;
  const flagged=r.exercises.filter(x=>x.flagged);
  if (r.red || r.orange || flagged.length) add('Vérifier les alertes articulaires',
    'Relis les alertes du bloc avant de modifier les objectifs. Le mode protection en séance reste prioritaire.',flagged);
  const last=r.fatigue.at(-1), tired=last?.count>=2;
  if (tired) add('Faire le point sur la récupération',
    'S'+last.week+' · '+last.count+' signaux au dernier bilan renseigné. Vérifie le bilan actuel avant toute hausse.');
  const available=r.exercises.filter(x=>!x.flagged);
  const groups=[
    ['down','Revoir les baisses','Compare les deux dernières baisses avec tes temps de repos et le RIR noté.'],
    ['plateau','Examiner les plateaux',tired?'Réévalue la tendance après le bilan de fatigue.':'Ouvre la fiche en séance pour comparer les options avant la première série.']
  ];
  for(const [state,title,text] of groups) {
    const items=available.filter(x=>x.state===state);
    if(items.length) add(title,text,items);
  }
  if(!available.some(x=>x.state!=='none')) add('Compléter les références','Pas assez de séries comparables pour juger la progression. Valide tes séries et note le RIR si possible.');
  return advice;
}

function cycleReport(db, from, date) {
  const key=trainingMonday(db,date);
  const blocks=cycleBlocks(), shifts=db.shifts || [], current=weekOf(key,shifts);
  const block=blocks.find(b=>b.from===from && b.from<=current) || blocks.find(b=>current>=b.from && current<=b.to);
  const weeks=new Map(), groups=new Map();
  const report={program:P.name,block,asOf:date,closed:rawWeek(key,shifts)>block.to,
    sessions:0,planned:0,estimated:false,volume:0,sets:0,light:0,days:0,daily:0,
    checks:0,orange:0,red:0,fatigue:[],exercises:[]};
  for (let d=mondayOf(P.start); d<=key; d=addDays(d,7)) {
    const w=rawWeek(d,shifts);
    if(w>block.to) break;
    if(w<block.from || shifts.includes(d)) continue;
    weeks.set(d,{w,planned:null});
    for(let i=0;i<7;i++) {
      const day=addDays(d,i);
      if(day<P.start || day>date) continue;
      report.days++;
      if(db.daily?.[day]?.oiseau) report.daily++;
    }
    const count=db.fatigue?.[d]?.count;
    if(Number.isFinite(count)) report.fatigue.push({week:w,count,pain:db.fatigue[d].pain || 0});
  }
  const logs=Object.entries(db.logs).filter(([k,l])=>l.done && weeks.has(k.slice(0,10)))
    .sort(([a,x],[b,y])=>a.slice(0,10).localeCompare(b.slice(0,10)) || (x.start||0)-(y.start||0));
  for (const [k,l] of logs) {
    const [day,sid]=k.split('|'), slot=weeks.get(day);
    if (Number.isInteger(l.plannedCount) && l.plannedCount>0) slot.planned=l.plannedCount;
    // Séance facultative du genou : ni prévue ni faite, seuls ses séries et son volume comptent
    if (sid!==KNEE_SID && hasSets(l)) { report.sessions++; if (l.light) report.light++; }
    const answers=Object.values(l.checkin || {});
    if (answers.length) report.checks++;
    report.red+=answers.filter(v=>v===2).length;
    report.orange+=answers.filter(v=>v===1).length;
    const session=l.recorded || P.sessions.find(s=>s.id===sid);
    for(const [id,sets] of Object.entries(l.ex)) {
      const e=session?.ex.find(x=>x.id===id) || P.sessions.flatMap(s=>s.ex).find(x=>x.id===id);
      const n=doneSets(sets).length;
      if (!n) continue;
      report.sets+=n;
      if(e?.unit==='s' || isHold(id)) continue;
      if (!isAid(id)) report.volume+=setStats(sets).volume;
      if (isAdapted(l,id)) continue; // séance adaptée : volume compté, hors comparaison
      const ref=sid+'|'+id;
      if(!groups.has(ref)) groups.set(ref,{sid,id,name:e?.n || db.oldEx?.[id]?.n || id,session:l.decisions?.[id]?.session || session?.name || sid,history:[],first:null,last:null});
      const g=groups.get(ref), meta=l.trendMeta?.[id];
      const decision=l.decisions?.[id];
      if (decision?.state==='protect' || decision?.warning || decision?.joints) {
        g.history=[]; g.flagged=true; continue;
      }
      if (l.plateau?.[id]?.action==='ease') {g.ease=(g.ease||0)+1; continue;}
      if (l.light) continue;
      const fatigue=db.fatigue?.[addDays(day,-7)]?.count || 0;
      const need=meta?.n || (e && setsFor(slot.w,e,fatigue));
      const range=typeof meta?.range==='string'?meta.range.split('-').map(Number):e && rangeFor(slot.w,e);
      const target=typeof meta?.target==='string'?meta.target:e && rirFor(slot.w,e,fatigue);
      const row=need && isRange(range) && target ? trendRow(sets,need,range,target,day,isAid(id)) : null;
      g.history.push(row);
      if (row && row.best>0) { g.first ??= row.best; g.last=row.best; }
      if (row && !isAid(id)) { g.now=topSet(sets); g.start ??= g.now; }
    }
  }
  for(const slot of weeks.values()) {
    report.planned+=slot.planned || P.sessions.filter(s=>s.id!==KNEE_SID).length;
    if (!slot.planned) report.estimated=true;
  }
  for(const {history,...g} of groups.values()) {
    const {state,reason,rows}=exerciseTrend(history);
    const ready=rows.length===3 && rows.every(x=>x.kg!==null && x.inRange && x.rir!==null && x.effort==='up' && x.target===rows[0].target);
    report.exercises.push({...g,state,reason,ready,comparable:history.filter(r=>r?.best>0 || r?.aid).length});
  }
  report.recommendations=blockRecommendations(report);
  return report;
}

// La consultation de l'onglet Séance crée un journal vide.
function blockStarted(logs,start) {
  return Object.entries(logs).some(([k,l])=>k.slice(0,10)>=start &&
    (sessionStarted(l) || Object.keys(l.checkin || {}).length || Object.keys(l.plateau || {}).length));
}

// Les choix ne concernent que la transition en cours, avant la première séance du bloc.
function blockOptions(db,r,date) {
  date=trainingMonday(db,date);
  const shifts=db.shifts || [], w=rawWeek(date,shifts), b=r.block;
  const start=programCalendar(shifts).find(x=>x.w===b.to+1)?.start;
  if (!start || w<b.to-1 || w>b.to+1 || db.pendingEdit || db.next ||
      blockStarted(db.logs,start)) return null;
  const next=mesoOf(b.to+1);
  const plan={start,from:next.from,choices:[]};
  if (next.adapt) return {...plan,applied:next.adapt};
  const last=r.fatigue.at(-1), current=last && last.week>=Math.min(w,b.to)-1;
  const alert=r.red || r.orange || last?.pain>3 || db.fatigue?.[mondayOf(date)]?.pain>3 ||
    r.exercises.some(x=>x.flagged || x.state==='down');
  if (alert || (current && last.count>=2)) {
    plan.reason=alert?'Alerte ou baisse répétée. Vérifie les mouvements concernés.':'Fatigue élevée au dernier bilan.';
    plan.choices.push({kind:'ease'});
    return plan;
  }
  if (!current || db.fatigue?.[mondayOf(date)]?.count>=2 || !r.sessions || r.sessions<r.planned || w<b.to) {
    plan.reason='Garde le plan actuel. Termine les séances prévues et renseigne un bilan de fatigue récent.';
    return plan;
  }
  const exercises=P.sessions.flatMap(s=>s.ex);
  // Plus d'ajout de série en plateau (choix de l'utilisateur, 20/12/2026) : la série de plus se propose au haut de la fourchette
  // avec de la réserve (volumeOffer). Une adaptation « volume » déjà enregistrée reste lue par setsFor().
  if (next.bigR[0]>=6 && next.to>next.from &&
      r.exercises.some(x=>x.ready && x.state==='up' && exercises.some(e=>e.id===x.id && e.big && !e.noFail)))
    plan.choices.push({kind:'force'});
  plan.reason=plan.choices.length?'Choisis un seul ajustement selon ta priorité. Sans validation, le programme reste identique.':
    'Garde le programme prévu : tes séries comparables et ton RIR ne justifient aucun ajustement.';
  return plan;
}

function earlyRestart(db,date) {
  const shifts=db.shifts || [], key=trainingMonday(db,date), w=rawWeek(key,shifts);
  if (w<1 || w+2>P.weeks || shifts.includes(key) || db.pendingEdit || db.next ||
      mesoOf(w).deload || !mesoOf(w+1).deload || mesoOf(w+2).deload || mesoOf(w+2).adapt ||
      !(db.fatigue?.[addDays(key,-7)]?.count>=3) || !(db.fatigue?.[key]?.count<2) ||
      db.fatigue[key].pain>3) return null;
  const weeks=programCalendar(shifts), start=weeks.find(x=>x.w===w+1).start;
  if (blockStarted(db.logs,start)) return null;
  const report=cycleReport(db,mesoOf(w).from,date);
  if (report.red || report.orange || report.exercises.some(x=>x.flagged || x.state==='down') ||
      !Object.entries(db.logs).some(([k,l])=>k.startsWith(key+'|') && l.done && l.light)) return null;
  return {start,original:weeks.find(x=>x.w===w+2).start,from:w+2};
}

// Bloc dont le bilan propose un choix à faire (raccourci de l'Accueil), sinon null.
function pendingBlock(db,date) {
  const w=rawWeek(trainingMonday(db,date),db.shifts || []);
  return cycleBlocks().find(b=>{
    if (w<b.from || w<b.to-1 || w>b.to+1) return false; // évite un bilan complet à chaque affichage
    const plan=blockOptions(db,cycleReport(db,b.from,date),date);
    return plan && !plan.applied && (plan.choices.length>0 || earlyRestart(db,date)?.from===plan.from);
  }) || null;
}

function draftVolume(program, week, fatigue=0, baseline=false) {
  const muscles={}, frequency={}, sessions=[];
  let total=0;
  for (const s of program.sessions) {
    const seen=new Set();
    let count=0;
    for (const e of s.ex) {
      const n=baseline?e.s:setsFor(week,e,fatigue);
      count+=n;
      for (const [id,weight] of Object.entries(e.muscles)) {
        if (n*weight<=0) continue;
        muscles[id]=(muscles[id]||0)+n*weight;
        seen.add(id);
      }
    }
    for (const id of seen) frequency[id]=(frequency[id]||0)+1;
    sessions.push({name:s.name,count});
    total+=count;
  }
  return {total,muscles,frequency,sessions};
}

function plannedWeekly(week, fatigue=0, exsOf = s => s.ex) {
  const out = {};
  for (const s of P.sessions) for (const e of exsOf(s)) for (const [m, k] of Object.entries(e.muscles || {})) out[m] = (out[m] || 0) + (week ? setsFor(week,e,fatigue) : e.s) * k;
  return out;
}

function dayDiff(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }

// Rappel de sauvegarde sur l'Accueil : null si rien à faire, sinon { days } depuis le dernier export (null : aucun export noté).
// saved = date du dernier export demandé ; le navigateur ne dit pas si le fichier a bien été gardé. 7 jours : choix de l'utilisateur, 30/12/2026
const BACKUP_DAYS = 7;
function backupDue(db, today) {
  if (!db.saved) return Object.values(db.logs).some(l => l.done) ? { days: null } : null;
  const days = dayDiff(db.saved, today);
  return days >= BACKUP_DAYS ? { days } : null;
}

function addDays(d, n) { return new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10); }

// Lundi de la semaine : clé des séances et des bilans, indépendante du programme et du décalage
function mondayOf(d) { return addDays(d, -((new Date(Date.parse(d)).getUTCDay() + 6) % 7)); }

// L'avance expire au lundi suivant, sans déplacer le calendrier du programme.
function trainingMonday(db,date) {
  const monday=mondayOf(date);
  return db.earlyStart>=monday && db.earlyStart<=date ? addDays(monday,7) : monday;
}

function canAdvanceWeek(db,date) {
  const next=addDays(mondayOf(date),7);
  return date>=P.start && trainingMonday(db,date)<next && (!db.pendingEdit || db.pendingEdit.date===next) &&
    !(db.next && db.next.start<=addDays(next,6)) && cycleState(next,db.shifts)!=='over';
}

function canUndoAdvance(db,date) {
  const key=trainingMonday(db,date);
  return key>date && !db.pendingEdit && !blockStarted(db.logs,key) && !db.fatigue?.[key];
}

function changeAdvance(db,date,advance) {
  if (advance ? !canAdvanceWeek(db,date) : !canUndoAdvance(db,date)) return false;
  if (advance) {
    db.earlyStart=date;
    delete db.earlyEdit;
    if (db.pendingEdit) {
      const {program,date:key}=db.pendingEdit, prev=db.prev;
      installEdit(db,program,key);
      db.earlyEdit={date:key,prev};
    }
  } else {
    if (db.earlyEdit?.date===trainingMonday(db,date)) {
      db.pendingEdit={date:db.earlyEdit.date,program:db.program};
      db.program=db.prev.program;
      db.prev=db.earlyEdit.prev;
    }
    delete db.earlyEdit;
    delete db.earlyStart;
  }
  return true;
}

// Rang de la semaine réelle depuis le début du programme (1 = première, 0 ou moins = avant)
function weekIndex(d) { return dayDiff(mondayOf(P.start), mondayOf(d)) / 7 + 1; }

// Semaine du programme. shifts = lundis à partir desquels le programme a été décalé d'une semaine.
function rawWeek(d, shifts) { const from = mondayOf(P.start), m = mondayOf(d); return weekIndex(d) - shifts.filter(s => s >= from && s <= m).length; }
function weekOf(d, shifts = []) { return Math.max(1, Math.min(P.weeks, rawWeek(d, shifts))); }

// 'last' : dernière semaine du programme, 'over' : terminé, sinon null
function cycleState(d, shifts = []) { const w = rawWeek(d, shifts); return w > P.weeks ? 'over' : w === P.weeks ? 'last' : null; }

// Zone du dessin : muscles possibles par priorité. Le premier visé par le programme, sinon le dernier (null = zone neutre)
function zoneMuscle(list, plan) { return list.find(m => plan[m]) ?? list[list.length - 1]; }

// Semaines comptées par une période de la carte : la saison part du début du programme, les mois de la première séance si elle est plus ancienne
function periodWeeks(period, logs, cur) {
  const season = Math.max(1, weekIndex(cur));
  if (period === 'all') return season;
  const first = Object.entries(logs).filter(([, l]) => Object.values(l.ex).some(a => doneSets(a).length)).map(([k]) => k.split('|')[0]).sort()[0] || cur;
  return Math.min(period, Math.max(season, dayDiff(first, cur) / 7 + 1));
}

function mesoOf(week) { return P.mesos.find(m => week >= m.from && week <= m.to); }

function nextDeload(week) { const m = P.mesos.filter(m => m.deload && m.from > week).sort((a, b) => a.from - b.from)[0]; return m ? m.from : null; }

// Dernier mésocycle non allégé (pour les fourchettes d'une semaine allégée)
function workMeso(week) { for (let w = week; w >= 1; w--) { const m = mesoOf(w); if (!m.deload) return m; } return mesoOf(week); }

// Semaine allégée, prévue ou anticipée. fatigue = nb de signaux de la semaine précédente
function isLight(week, fatigue = 0) { return !!mesoOf(week).deload || fatigue >= 3; }

function cycleRir(s) {
  return typeof s==='string' && /^[0-5](-[0-5])?$/.test(s) && s[0]<=s.slice(-1);
}

function cycleGroups(p) {
  const groups=[];
  for(const m of structuredClone(p.mesos).sort((a,b)=>a.from-b.from)) {
    if(m.deload) groups.at(-1).lights.push(m);
    else groups.push({work:m,lights:[]});
  }
  return groups;
}

// Les prescriptions spécifiques restent attachées aux semaines de leur bloc d’origine.
function cyclePlan(p,groups) {
  let first=1;
  const mesos=groups.flatMap(g=>[g.work,...g.lights]).map(m=>{
    const from=first, to=from+m.to-m.from;
    first=to+1;
    return {...m,...(from!==m.from && !m.sourceWeeks?{sourceWeeks:[m.from,m.to]}:{}),from,to};
  });
  return {...p,mesos,weeks:first-1,customCycles:true};
}

function sourceWeek(m,w) {
  return m.sourceWeeks ? Math.min(m.sourceWeeks[1],m.sourceWeeks[0]+w-m.from) : w;
}

function lightTarget(week) {
  return (week && workMeso(week)?.lightRir) || P.rirLight || '3-4';
}

function cycleRange(m,ex) {
  if(ex.big) return m.bigR;
  if(m.isoR && ex.ranges && !ex.tempo && !ex.noFail && ex.unit!=='s' && ex.cat!=='postural') return ex.iso ? m.isoR : m.bigR;
}

// Suivi des genoux (ex.rehab) : dans rirFor(), rangeFor() et setsFor(), le plus prudent l'emporte entre le bloc, la fatigue et la phase
function rirFor(week, ex, fatigue = 0) {
  if (ex.rehab?.rir !== undefined) { const rir = rirFor(week, { ...ex, rehab: {} }, fatigue); return parseFloat(rir) >= ex.rehab.rir ? rir : String(ex.rehab.rir); }
  const m = mesoOf(week);
  if (isLight(week, fatigue)) return lightTarget(week);
  if (ex.noFail) return '2-3';
  const poly=ex.big || !ex.iso;
  const rir = m.weekly?.[week-m.from]?.[poly?0:1] ||
    (poly ? (!m.isoR && P.rirWeeks?.[sourceWeek(m,week)]) || m.rirBig : m.rirIso);
  const easy=(m.adapt?.kind==='ease' && week===m.from) || (m.adapt?.kind==='force' && ex.big && (week-m.from)%2===0);
  return (fatigue===2 || easy) && !(parseFloat(rir)>=2) ? '2' : rir;
}

function rangeFor(week, ex) {
  if (ex.rehab?.r) return ex.rehab.r;
  if (ex.big) {
    const m=workMeso(week);
    return m.adapt?.kind==='force' && !ex.noFail && !ex.rehab && week<=m.to && (week-m.from)%2===0 ? [4,6] : m.bigR;
  }
  const custom=cycleRange(workMeso(week),ex);
  if(custom) return custom;
  week=sourceWeek(mesoOf(week),week);
  const o = (ex.ranges || []).filter(x => week >= x.from).sort((a, b) => b.from - a.from)[0];
  return o ? o.r : ex.r;
}

function setsFor(week, ex, fatigue = 0) {
  const a = ex.rehab;
  if (a?.off) return 0; // avant le minimum d'une série des semaines allégées
  if (a) return Math.min(a.s ?? Infinity, setsFor(week, { ...ex, rehab: undefined, ...(a.hold && { s: a.s, extra: undefined, bonus: undefined }) }, fatigue));
  if (isLight(week, fatigue)) return Math.max(1,Math.ceil(ex.s*(100-(workMeso(week).cut??50))/100));
  const m=mesoOf(week);
  if (m.adapt?.kind==='ease' && week===m.from) return Math.max(1,ex.s-Math.max(1,ex.bonus||0));
  if (m.adapt?.kind==='volume' && ex.id===m.adapt.id && fatigue<2 && !ex.extra && ex.s<10) return ex.s+1;
  week=sourceWeek(m,week);
  if (ex.extra && week >= ex.extra.from && week <= ex.extra.to) return ex.s + ex.extra.s - (fatigue === 2 && ex.bonus ? ex.bonus : 0);
  if (fatigue === 2 && ex.bonus) return ex.s - ex.bonus;
  return ex.s;
}

function fatigueAdvice(count, week) {
  if (week && mesoOf(week)?.deload) return {level:'ok',text:`Semaine allégée prévue. Suis les séries indiquées et ajuste la charge au RIR cible de ${lightTarget(week)}.`};
  if (count >= 3) return { level: 'high', text: `Semaine allégée anticipée : suis les séries indiquées et ajuste la charge pour tenir le RIR ${lightTarget(week)}.` };
  if (count === 2) return { level: 'mid', text: 'Retire les séries bonus et garde au moins 2 répétitions en réserve. Suis la cible de chaque exercice.' };
  return { level: 'ok', text: 'Rien à changer, tu continues.' };
}

// Signaux que l'appli calcule elle-même. down : exercices avec deux baisses de suite cette semaine ; change : weekChange() ; cut : objectif « Sèche »
function autoSignals({ down, change, cut }) {
  return { perf: down >= 2, poids: cut && change !== null && change < -0.7 };
}

function countSignals(f) {
  return ['perf', 'motiv', 'sleep', 'courb', 'poids'].filter(k => f[k]).length + ((f.pain || 0) > 3 ? 1 : 0);
}

// Hausse de charge : champ "inc" de l'exercice, sinon 1 kg en isolation et 2,5 kg ailleurs
function incFor(ex) { return ex.inc || (ex.iso ? 1 : 2.5); }

// Analyse descriptive indépendante des objectifs. Les lignes sont chronologiques.
function trendRow(sets, n, range, target, key, aid) {
  const work = doneSets(sets || []).map(trainingSet);
  if (!n || work.length !== n || work.some(s => s.stop || !Number.isFinite(s.kg) || s.kg < 0 || !Number.isFinite(s.reps) || s.reps <= 0)) return null;
  const kg = work.every(s => s.kg === work[0].kg) ? work[0].kg : null;
  const reps = work.reduce((t,s) => t + s.reps, 0), full = work.every(s => isRir(s.rir));
  const rir = full ? work.reduce((t,s) => t + s.rir, 0) / n : null;
  const min = full ? Math.min(...work.map(s => s.rir)) : null;
  const effort = full ? effortOf(work, target) : null;
  const drop = kg !== null && n > 1 ? 100 * (1 - work[n-1].reps / work[0].reps) : null;
  const gap = drop === null ? null : work[n-1].reps - work[0].reps; // écart en reps affiché ; drop sert au calcul
  return { key, kg, n, reps, rir, min, target, effort, drop, gap, range: range.join('-'),
    minKg: kg === null ? Math[aid ? 'max' : 'min'](...work.map(s => s.kg)) : null, // charge la plus facile
    first: work[0].reps, inRange: work.every(s => s.reps >= range[0] && s.reps <= range[1]),
    ...(sets.some(s=>s?.done && s.calibration) && {calibrated:true}), ...(aid ? { aid: true, volume: 0, best: 0 } : setStats(work)) };
}

function exerciseTrend(history, { protection = 'ok', fatigue = 0, light = false } = {}) {
  let rows = [], count = 0, from = null, state = 'none', reason = 'Historique insuffisant.';
  // Plateau : 21 jours au moins depuis le dernier progrès (choix de l'utilisateur, 31/12/2026). Séances sans date : nombre seul
  const lasts = b => { const d = dayCount((from || b).date || (from || b).key, b.date || b.key); return !Number.isFinite(d) || d >= MOVE_LIM.stall; };
  const result = () => ({ state, reason, rows, count });
  if (protection !== 'ok') {
    state = 'protect';
    reason = protection === 'watch' ? 'Gêne signalée. Aucune hausse proposée.' : 'Progression suspendue pour les exercices liés.';
    return result();
  }
  const same = (a,b) => a.kg === b.kg && a.reps === b.reps;
  const harder = (a,b) => (a.aid ? b.kg < a.kg : b.kg > a.kg); // b plus difficile que a
  const comparableRir = (a,b) => a.rir !== null && b.rir !== null && a.target === b.target;
  const loss = (a,b) => (a.kg === b.kg && b.reps < a.reps) ||
    (harder(b,a) && b.reps <= a.reps) ||
    (same(a,b) && comparableRir(a,b) && a.rir - b.rir >= 1 - 1e-8);
  let reference;
  for (const b of history) {
    if (count <= 1 && reference) from = reference; // dernier progrès, ou première séance comparable
    if (b && b.kg === null && reference?.kg > 0 && b.minKg === reference.kg &&
        b.n === reference.n && b.range === reference.range) {
      rows = [...rows.slice(-2), b];
      count = 0;
      state = 'build';
      reason = b.aid ? 'Aide réduite sur une partie des séries. Nouveau réglage à confirmer.' : 'Charge augmentée sur une partie des séries. Nouvelle charge à confirmer.';
      continue;
    }
    const previous = reference;
    reference = b;
    if (!b || b.kg === null) {
      rows = b ? [b] : []; count = 0; state = 'none';
      reason = b ? 'Charges différentes selon les séries : regarde seulement le volume et le 1RM estimé.' : 'Nouvelle référence nécessaire.';
      continue;
    }
    // Après une hausse partielle, comparer à la dernière séance uniforme.
    const a = previous, p = rows.at(-1)?.kg === null || rows.at(-2)?.kg === null ? null : rows.at(-2);
    if (!a || a.kg === null || a.n !== b.n || a.range !== b.range || (!a.kg !== !b.kg)) {
      rows = [b]; count = 1; state = 'none'; reason = 'Première séance comparable.'; continue;
    }
    rows = [...rows.slice(-2), b];
    count = b.kg === a.kg ? Math.min(3, count + 1) : 1;
    const costly = b.effort === 'hold' || (comparableRir(a,b) && b.rir < a.rir - 1);
    const easier = same(a,b) && comparableRir(a,b) && b.rir - a.rir >= 1 - 1e-8;
    const confirmed = p && same(p,a) && same(a,b) && comparableRir(p,a) && comparableRir(a,b)
      && Math.min(a.rir,b.rir) - p.rir >= 1 - 1e-8;
    if (p && loss(p,a) && loss(a,b)) {
      state = 'down'; reason = 'Deux baisses successives de performance ou de réserve. Vérifie ta récupération.';
    } else if (harder(a,b)) {
      if (b.inRange && b.reps >= a.reps && !costly && b.effort !== 'soft') {
        state = 'up'; reason = b.aid ? 'Moins d’aide et répétitions maintenues dans la fourchette.' : 'Charge supérieure et répétitions maintenues dans la fourchette.';
      } else {
        state = 'build'; reason = (b.aid ? 'Nouvelle aide' : 'Nouvelle charge') + ' à confirmer. Vérifie les répétitions et le RIR cible.';
      }
    } else if (b.kg === a.kg && b.reps > a.reps) {
      state = costly ? 'build' : 'up';
      reason = '+' + (b.reps - a.reps) + ' rép. à charge identique.' + (costly ? ' Effort élevé, à confirmer.' : '');
      count = 1;
    } else if (confirmed || easier) {
      state = 'build'; reason = confirmed ? 'Gain de réserve confirmé sur deux séances.' : 'Plus de réserve à travail égal, à confirmer.';
      if (confirmed) count = 1;
    } else if (same(a,b) && b.first === a.first && b.drop < a.drop && comparableRir(a,b) && b.rir >= a.rir) {
      state = 'build'; reason = 'Moins de répétitions perdues en dernière série à effort comparable.';
    } else if (count === 3 && lasts(b) && !light && fatigue < 3 && b.kg === a.kg &&
      a.best <= p.best && b.best <= a.best && !costly && !loss(a,b)) {
      state = 'plateau'; reason = 'Au moins trois séances et trois semaines sans hausse de charge ni de répétitions, sans gain de réserve confirmé.';
    } else {
      state = 'steady';
      reason = loss(a,b) ? 'Baisse isolée à surveiller.' : b.kg !== a.kg ? (b.aid ? 'Aide augmentée. Nouvelle référence.' : 'Charge réduite. Nouvelle référence.') : 'Poursuis ton objectif actuel.';
    }
  }
  if (state === 'steady' && (light || fatigue >= 3)) reason = 'Analyse du plateau suspendue pendant la récupération.';
  return result();
}

// Conseil éphémère, sans écriture dans les séries ni dans l'historique.
function firstSetAdvice(ex, sets, target, blocked) {
  const first = sets[0];
  if (blocked || ex.unit === 's' || !first?.done || first.stop || first.calibration || !isRir(first.rir)
      || !(first.kg > 0 && first.reps > 0) || sets.slice(1).some(s => s?.done)) return null;
  const m = /^\s*(\d)(?:\s*-\s*(\d))?\s*$/.exec(target);
  if (!m) return null;
  const lo = +m[1], hi = +(m[2] || m[1]);
  if (lo > hi) return null;
  // Plus de conseil de hausse (choix de l'utilisateur, 20/12/2026) : la 1re série garde normalement plus de réserve que la dernière
  return first.rir === 0 && lo >= 2 ? { reduction: true } : null;
}

// Objectif de reps par série (règle de l'utilisateur) : total fait à cette charge +1, réparti également, le reste sur les dernières séries.
// Objectif raté ou consolidation : le même. past = séances, de la plus ancienne à la plus récente ; efforts = effortOf() de chacune.
function repTarget(past, max, efforts = []) {
  const n = past[past.length - 1].length, kg = past[past.length - 1][0].kg;
  let goal = null;
  past.forEach((sets, i) => {
    if (sets.length !== n) return;
    if (!sets.every(s => s.kg === kg)) { goal = null; return; }
    const sum = sets.reduce((t, s) => t + s.reps, 0);
    if (goal === null) goal = efforts[i] === 'hold' ? sum : sum + 1;
    else if (efforts[i] !== 'hold' && sum >= goal) goal = sum + 1;
  });
  const total = Math.min(goal, n * max);
  return Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i >= n - total % n ? 1 : 0));
}

const doneSets = arr => (arr || []).filter(s => s && s.done);

// Les lignes non validées et les attributs d'effort restent intacts.
function correctedSets(sets, edits) {
  if (edits.length !== doneSets(sets).length) return null;
  const result = [];
  let i = 0;
  for (const s of sets) {
    if (!s?.done) { result.push(s); continue; }
    const change = edits[i++];
    if (change.remove) continue;
    const {kg,reps} = change;
    if (!Number.isFinite(kg) || kg < 0 || !Number.isSafeInteger(reps) || reps < 1) return null;
    if (s.calibration && reps < s.calibration.mark) return null;
    result.push({...s, kg, reps});
  }
  return result;
}

// Date civile de la séance, indépendante du lundi de programmation et du chrono.
function sessionStartDay(log) {
  if (!Number.isFinite(log.start) || log.start<=0) return null;
  const day=new Date(log.start).toLocaleDateString('sv-SE');
  return isDate(day)?day:null;
}

function setSessionDone(log,done,today) {
  log.done=done;
  if (done && log.knees?.adj && !log.knees.end) log.knees.end=Date.now(); // point de départ du relevé du lendemain
  if (!done || isDate(log.date)) return;
  const day=sessionStartDay(log);
  log.date=day && day<=today?day:today;
}

// Séance à proposer dans la semaine key : celle commencée aujourd'hui, sinon celle du jour, sinon la première pas faite. Séances sautées exclues. null : semaine finie.
// Rééducation genou facultative : seulement le jour choisi, ou déjà commencée
function nextSession(sessions, logs, key, today) {
  const log = s => logs[key + '|' + s.id] || {}, todo = sessions.filter(s => !log(s).done && !isSkipped(sessions, logs, key, s.id)), dow = new Date(today + 'T12:00:00').getDay();
  return todo.find(s => sessionStartDay(log(s)) === today) || todo.find(s => s.dow === dow) || todo.find(s => s.id !== KNEE_SID) || null;
}

// Le lundi dans la clé identifie la semaine du programme, jamais le jour réel.
function calendarDate(log) {
  return isDate(log.date) ? log.date : sessionStartDay(log);
}

function calendarDays(logs, month, today) {
  const issues = new Set(sessionDateIssues(logs,today).map(x=>x.k));
  const days = {};
  for (const [k,l] of Object.entries(logs)) {
    const date=calendarDate(l);
    if (!date || date.slice(0,7)!==month || (l.done && !hasSets(l)) || !(l.start || Object.values(l.ex).some(a=>doneSets(a).length))) continue;
    (days[date] ||= []).push({k,sid:k.split('|')[1],warning:issues.has(k),done:!!l.done});
  }
  for(const rows of Object.values(days)) rows.sort((a,b)=>(logs[a.k].start||0)-(logs[b.k].start||0));
  return days;
}

function adjacentMonth(month, step) {
  const first=month+'-01';
  return addDays(first,step<0?-1:32).slice(0,7);
}

// Initiale de chaque séance ({ id: nom }) ; même initiale : la dernière lettre s'ajoute si elle distingue (Jambes A → JA)
function calendarInitials(names) {
  const rows=Object.entries(names).map(([sid,name])=>{
    const c=Array.from(name.trim().toUpperCase());
    return {sid,first:c[0] || '•',last:c.length>1 ? c.at(-1) : ''};
  });
  return Object.fromEntries(rows.map(r=>{
    const same=rows.filter(o=>o!==r && o.first===r.first);
    return [r.sid,same.length && same.every(o=>o.last!==r.last) ? r.first+r.last : r.first];
  }));
}

function calendarColor(sid) {
  // Couleurs distinctes pour les modèles fournis, stables même après réorganisation.
  const i=['lundi','mardi','jeudi','vendredi','mercredi','samedi','dimanche','upper-a','lower-a','upper-b','lower-b'].indexOf(sid);
  if(i>=0) return [208,156,274,27,346,180,51,221,136,300,42][i];
  return Array.from(sid).reduce((h,c)=>(h*31+c.charCodeAt(0))%360,0);
}

function sessionDateIssues(logs,today) {
  const issues=[];
  for(const [k,l] of Object.entries(logs)) {
    if (!l.done && !isDate(l.date)) continue;
    const day=sessionStartDay(l);
    if (!day || day>today || l.date===day || (l.confirmedDate===l.date && isDate(l.date))) continue;
    issues.push({k,day});
  }
  return issues.sort((a,b)=>b.day.localeCompare(a.day));
}

function withSessionDate(log,date,today) {
  if (!isDate(date) || date>today) return null;
  return {...log,date,confirmedDate:date};
}

function comparablePerformance(logs, linked, r, prev) {
  const ready = x => !x.light && !x.adapted && x.low === x.kg && !x.sets.some(s=>s.stop || s.calibration)
    && logs[x.k].plateau?.[x.id]?.action !== 'ease';
  return !!prev && (r.sid === prev.sid || linked?.includes(r.id)) && ready(r) && ready(prev)
    && r.kg === prev.kg && r.sets.length === prev.sets.length;
}

function performanceRows(logs,id) {
  const rows = [];
  if (isHold(id)) return rows; // secondes : ni répétitions ni 1RM
  for (const [k,log] of Object.entries(logs)) {
    if (!log.done) continue;
    const sets = doneSets(log.ex[id]);
    if (!sets.length) continue;
    const [day,sid] = k.split('|'), date = isDate(log.date) ? log.date : day;
    rows.push({id,k,sid,date,dated:isDate(log.date),sets,light:!!log.light,adapted:isAdapted(log,id),edited:!!log.corrected?.[id],
      time:log.start || 0, reps:sets.reduce((n,s)=>n+s.reps,0),
      ...(isAid(id) ? {kg:Math.min(...sets.map(s=>s.kg)), low:Math.max(...sets.map(s=>s.kg)), volume:0, best:0}
        : {kg:Math.max(...sets.map(s=>s.kg)), low:Math.min(...sets.map(s=>s.kg)), ...setStats(sets)})}); // kg : série la plus difficile
  }
  return rows.sort((a,b)=>b.date.localeCompare(a.date) || b.time-a.time);
}

// Fautes de frappe probables, signalées en fin de séance (choix de l'utilisateur, 14/12/2026) :
// série validée, sans « Arrêt », sous la moitié du bas de fourchette. rows = [{ e, range, sets }]
const oddSets = rows => rows.flatMap(({ e, range, sets }) => (sets || []).map((s, i) => ({ e, i, s }))
  .filter(({ s }) => s && s.done && !s.stop && s.reps >= 0 && s.reps < range[0] / 2).map(({ e, i, s }) => ({ e, i, reps: s.reps })));

// Séances passées de l'exercice, hors semaines allégées, de la plus ancienne à la plus récente : même séance de préférence.
// Protocole postural (fait à chaque séance) et progression commune (P.linked) : toutes les séances commencées avant celle-ci, même semaine comprise.
function pastTimes(logs, e, sid, curKey, today) {
  const all = sharedExercise(P, e), now = (logs[curKey + '|' + sid] || {}).start || today, out = [];
  for (const [k, log] of Object.entries(logs)) {
    const [key, s] = k.split('|'), sets = doneSets(log.ex[e.id]);
    if (log.plateau?.[e.id]?.action==='ease' || !referenceAllowed(P,e,sid,s,key,log) || log.light || (e.plan && !log.done) || !sets.length || key > curKey || k === curKey + '|' + sid) continue;
    const rank = P.sessions.findIndex(x => x.id === s);
    if (all ? key === curKey && !(log.start < now) : key === curKey) continue;
    out.push({ k, key, same: s === sid, rank, start: log.start || 0, sets: sets.map(trainingSet) });
  }
  out.sort((a, b) => a.key.localeCompare(b.key) || (a.start && b.start ? a.start - b.start : a.rank - b.rank));
  // Exercice d'un niveau : séances du programme guidé. À défaut, les autres ne servent qu'à afficher l'ancienne charge (kneePast les écarte)
  const guided = e.plan ? out.filter(t => planIn(logs[t.k], e)) : [];
  const list = guided.length ? guided : !all && out.some(t => t.same) ? out.filter(t => t.same) : out;
  return e.plan ? list : withoutStops(list); // exercice d'un niveau : arrêts traités étape par étape (planPast)
}
// Une séance avec une série arrêtée (stop) ne fait ni avancer ni reculer l'objectif
function withoutStops(list) {
  const full = list.filter(t => !t.sets.some(s => s.stop)), end = list.at(-1);
  // Arrêt à la dernière séance : sa charge est gardée, pour ne rien proposer de plus lourd ensuite (choix de l'utilisateur, 27/12/2026)
  if (full.length && end.sets.some(s => s.stop)) full.push({ ...full.pop(), stopped: Math.max(...end.sets.map(s => s.kg || 0)) });
  return full.length ? full : list;
}

// Effort d'une séance (choix de l'utilisateur, 20/12/2026) : seule la dernière série de travail compte, les premières gardent
// naturellement plus de réserve. Écart = RIR noté - bas du RIR visé, 0 dans la fourchette ou au-dessus.
// 'up' (écart 0) : hausse permise, 'soft' (-1) : +1 rep seulement, 'hold' (-2 ou moins) : consolidation,
// 'missing' : dernière série sans RIR (vide ou « Je ne sais pas ») ; null : aucune série comptée ou RIR visé illisible
function effortOf(sets, target) {
  const m = /^\s*(\d)(?:\s*-\s*(\d))?\s*$/.exec(target);
  if (!m) return null;
  const last = sets.filter(s => s && !s.stop).at(-1);
  if (!last) return null;
  if (!isRir(last.rir)) return 'missing';
  const d = Math.min(0, last.rir - +m[1]);
  return d === 0 ? 'up' : d === -1 ? 'soft' : 'hold';
}

// ---------- Mode protection (règles de l'utilisateur) ----------
// État d'une zone, déduit des séances : 'ok', 'watch' (orange isolé) ou 'protect'. a = réponse, linked = exercice lié fait, clean = vert valable
function zoneStep(st, { a, light, linked, clean }) {
  if (a === 2) return 'protect'; // le rouge compte même en semaine allégée
  if (light) return st;
  if (a === 1) return st === 'ok' ? 'watch' : 'protect';
  if (st === 'protect') return a === 0 && clean ? 'ok' : st;
  return st === 'watch' && linked ? 'ok' : st;
}

// Fin de séance : animation et texte selon la réponse la plus grave du check-in. zones = [{ a, before }] (réponse 0-2, état de la zone avant la séance)
function finishNote(zones, light) {
  const top = zones.reduce((m, z) => ((z.a || 0) > m.a ? z : m), { a: 0, before: 'ok' });
  if (!top.a) return { kind: 'done', title: 'Séance terminée', text: [] };
  const was = top.before, now = zoneStep(was, { a: top.a, light });
  const next = now !== 'protect' ? (now === 'watch' && was === 'ok' ? 'Prochaine séance : même charge, sans hausse, sur les exercices liés.' : 'Semaine allégée : cette gêne ne change pas tes charges.')
    : was === 'protect' ? 'Prochaine séance : les exercices liés restent en protection, sans hausse.' : 'Prochaine séance : charge baissée de 10 % sur les exercices liés.';
  return top.a === 2 ? { kind: 'pain', title: 'Douleur notée', text: [next, 'Si la douleur dure, demande l\'avis d\'un médecin ou d\'un kiné.'] } : { kind: 'warn', title: 'Gêne notée', text: [next] };
}

// Alerte sur l'exercice e, pour la séance en cours. before[k] = alerte au début de chaque séance passée. need(clé, exercice) = séries prévues
// exsOf(séance, log) : exercices faits ce jour-là (sessionEx, avec les remplacements)
function guard(logs, zones, e, sid, curKey, today, need, exsOf = ses => ses.ex) {
  const tags = exTags(e), mine = zones.filter(z => z.tags.some(t => tags.includes(t)));
  const when = log => log.start || Date.parse(log.date) || 0, now = (logs[curKey + '|' + sid] || {}).start || today;
  const list = Object.entries(logs).map(([k, log]) => ({ k, log, key: k.split('|')[0], s: k.split('|')[1], t: when(log) }))
    .filter(x => (x.key === curKey ? x.s !== sid && x.t && x.t < now : x.key < curKey)).sort((a, b) => a.key.localeCompare(b.key) || a.t - b.t);
  const level = { ok: 0, watch: 1, protect: 2 }, worst = (a, b) => (level[b] > level[a] ? b : a);
  const before = Object.fromEntries(list.map(x => [x.k, 'ok']));
  let state = 'ok';
  const ends = mine.map(z => {
    let st = 'ok';
    for (const { k, key, s, log } of list) {
      before[k] = worst(before[k], st);
      const ses = log.recorded || P.sessions.find(x => x.id === s), hit = x => exTags(x).some(t => z.tags.includes(t));
      const ex = (ses ? exsOf(ses, log) : P.sessions.flatMap(x => x.ex)).filter(hit), sets = x => doneSets(log.ex[x.id]);
      const linked = !!log.done && ex.some(x => sets(x).length);
      const clean = linked && ex.every(x => (ses ? sets(x).length >= (log.trendMeta?.[x.id]?.n || need(key, x)) : true) && !sets(x).some(y => y.stop));
      st = zoneStep(st, { a: (log.checkin || {})[z.id], light: log.light, linked, clean });
    }
    state = worst(state, st);
    return st;
  });
  return { state, labels: state === 'ok' ? [] : mine.filter((z, i) => ends[i] === state).map(z => z.label), before, order: list.map(x => x.k) };
}

// Retire les séances faites en protection et bloque la progression sous alerte, puis une séance à la sortie.
// past = pastTimes(), efforts = effortOf() de chacune
function applyGuard(past, efforts, g) {
  const keep = past.map((t, i) => ({ t, effort: efforts[i] })).filter(x => g.before[x.t.k] !== 'protect');
  // Aucune séance d'avant protection : on garde l'historique tel quel, sans baisse
  const list = keep.length ? keep : past.map((t, i) => ({ t, effort: efforts[i] }));
  const wasProtected = (from, to) => g.order.slice(g.order.indexOf(from) + 1, to ? g.order.indexOf(to) + 1 : undefined).some(k => g.before[k] === 'protect');
  const last = list[list.length - 1], exit = !!last && g.state !== 'protect' && keep.length > 0 && wasProtected(last.t.k);
  // Une séance freinée reprend l'objectif de la précédente : celle-ci ne doit donc pas avoir fait avancer l'objectif
  const out = list.map((x, i) => {
    const next = list[i + 1];
    const held = next ? g.before[next.t.k] !== 'ok' || wasProtected(x.t.k, next.t.k) : g.state !== 'ok' || exit;
    return held ? 'hold' : x.effort;
  });
  return { past: list.map(x => x.t), efforts: out, guard: { state: g.state, exit, cut: keep.length > 0 } };
}

// Charge en protection : -10 % au palier le plus proche (2,5 kg ou 1 kg), au moins un palier de moins, jamais 0
function protectKg(kg, inc) {
  const p = inc >= 2.5 ? 2.5 : 1;
  let v = Math.round(+(kg * 0.9 / p).toFixed(6)) * p;
  if (v >= kg) v = kg - p;
  return v > 0 ? v : kg;
}

// ---------- Suivi des genoux (facultatif, choix de l'utilisateur, 27/12/2026) ----------
// db.rehab = { on, since, ref, max, ids, phase, phaseAt, phases: [{ n, adj: { 'séance|exercice': réglage } }] } ; ids = exercices suivis, max = seuil de douleur
// réglage = { off: true } mis de côté, { hold: true, s, r } isométrie en secondes, ou { s, r, rir } séries, fourchette et RIR minimum, chacun facultatif
// log.knees = { phase, adj: { exercice: réglage }, pre: { ref, l, r }, ex: { exercice: { l, r, amp, note, ok } }, end, post: { ref, l, r, at }, sport }
// Séance de sauts : ok = réceptions propres sur toutes les séries, sport = autre sport avec impacts : 'no', 'recent' (veille ou jour même), 'old'
// adj est figé au démarrage : ses clés sont les exercices suivis ce jour-là. l = gauche, r = droit ; note absente = inconnue, jamais 0
// Niveau 0 du programme guidé : dose { id, s, sec, n } = séries, secondes tenues, prises par jour. Une journée = db.daily[jour].iso = { max, pre: { ref, l, r }, peak: { l, r }, takes: [{ at, id, s, sec }], post: { ref, l, r, at } }
// max = seuil figé à la première prise. log.knees.iso = séance commencée à ce niveau : exercices de côté, aucune note demandée
// log.knees.own = séance au-delà des créneaux du programme guidé : exercices suivis faits comme prévu, notes demandées
// db.rehab.plan = programme guidé : { on, level, step, at, stepAt, sides, slots, jumps, dow, delay, dose: { niveau: [{ id, s }] }, force: { step, dose }, pause: 'aside' | 'orig', resumeAt: dernière reprise, newAt: heure de la dernière reprise après une pause ou de la dernière hausse d'un réglage (une séance commencée avant ne justifie plus rien), quads: quadParts() du programme aux derniers réglages confirmés, free: suivi libre actif avant le programme } ; phases ignorées tant qu'il est actif
// db.rehab.hist = décisions [{ at, what, from, to, why, manual }] ; planError = plan illisible, écarté
// log.knees.plan = { level, step, role, ids, max } : niveau, étape, exercices réellement posés et seuil de douleur ce jour-là, figés avec adj
const isScore = v => isInt(v, 0, 10);
const STOP_WHY = { pain: 'Douleur', cramp: 'Crampe', other: 'Autre raison' };
const KNEE_WAIT = 20 * 3600e3;
const KNEE_BREAK = 14; // jours sans séance ni prise du programme guidé = interruption
const ISO_MAX = 20; // prises gardées par jour
const KNEE_SID = 'reeduc-genou'; // séance facultative : affichée (P), jamais dans db.program
const hasAdj = a => !!a && Object.keys(a).length > 0;
// Exercice fait avec un réglage du suivi dans cette séance, variante du jour comprise
const isAdapted = (log, id) => hasAdj(log.knees?.adj?.[Object.keys(log.swap || {}).find(o => log.swap[o] === id) || id]);
const kneeText = (v, max) => (isText(v) ? v.trim().slice(0, max) : '');

function cleanAdj(a) {
  if (!isObj(a)) return null;
  if (a.off === true) return { off: true };
  const hold = a.hold === true, out = { ...(isInt(a.s, 1, 10) && { s: a.s }), ...(isRange(a.r, hold ? 600 : 100) && { r: [...a.r] }) };
  if (hold) return out.s && out.r ? { hold, ...out } : null;
  return { ...out, ...(isInt(a.rir, 0, 5) && { rir: a.rir }) };
}
const cleanAdjs = (v, ok) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).map(([k, a]) => [k, ok(k) && cleanAdj(a)]).filter(([, a]) => a));

// Programme guidé. null au moindre défaut : aucun plan plutôt qu'un niveau ou une dose devinés. Sans lib : forme seule
function cleanPlan(v, lib) {
  if (!isObj(v)) return null;
  const { level, step, at, stepAt, sides, slots, jumps, dow, delay = 2, dose, force, pause, resumeAt, newAt, quads, free } = v, levels = lib?.KNEE_PLAN.levels;
  const okStep = (l, n) => isInt(n, 0, 9) && (!levels || n < levels[l].steps.length);
  const okDose = (l, a) => Array.isArray(a) && isInt(a.length, 1, +l ? 3 : 1) && new Set(a.map(x => x?.id)).size === a.length
    && a.every(x => isObj(x) && isId(x.id) && isInt(x.s, 1, 10) && (+l || [[x.sec, 5, 120], [x.n, 1, 5]].every(([v, min, max]) => v === undefined || isInt(v, min, max))) && (!levels || levels[l].ids.includes(x.id)));
  if (!isInt(level, 0, 3) || !okStep(level, step) || !isDate(at) || !isDate(stepAt) || !['l', 'r', 'b'].includes(sides) || !isInt(slots, 1, 3) || !isInt(jumps, 1, 2)
    || (dow !== undefined && !isInt(dow, 0, 6)) || !isInt(delay, 1, 4) || !isObj(dose) || !Object.entries(dose).every(([l, a]) => /^[0-3]$/.test(l) && okDose(l, a))
    || (force !== undefined && !(isObj(force) && okStep(2, force.step) && okDose(2, force.dose))) || (pause !== undefined && !['aside', 'orig'].includes(pause)) || (resumeAt !== undefined && !isDate(resumeAt)) || (free !== undefined && typeof free !== 'boolean')) return null;
  const list = a => a.map(({ id, s }) => ({ id, s }));
  // Niveau 0 sans secondes ni prises (version précédente) : dose à régler, le reste du plan est gardé
  const doses = Object.entries(dose).map(([l, a]) => [l, +l ? list(a) : a.filter(x => x.sec && x.n).map(({ id, s, sec, n }) => ({ id, s, sec, n }))]).filter(([, a]) => a.length);
  return { on: v.on === true, level, step, at, stepAt, sides, slots, jumps, ...(dow !== undefined && { dow }), delay, dose: Object.fromEntries(doses),
    ...(force && { force: { step: force.step, dose: list(force.dose) } }), ...(pause && { pause }), ...(resumeAt && { resumeAt }), ...(isTime(newAt) && { newAt }),
    // Liste illisible : vide, donc réglages à revoir
    ...(quads !== undefined && { quads: Array.isArray(quads) && quads.every(isText) ? [...quads] : [] }), ...(free !== undefined && { free }) };
}
// Décisions du programme guidé, les 200 dernières. Limites au-dessus du plus long cas réel : montée au niveau 3, deux exercices, tous les critères manquants
const cleanHist = v => (Array.isArray(v) ? v : []).filter(h => isObj(h) && isDate(h.at) && isText(h.what)).slice(-200)
  .map(h => ({ at: h.at, ...Object.fromEntries([['what', 40], ['from', 200], ['to', 200], ['why', 2000]].filter(([k]) => isText(h[k])).map(([k, max]) => [k, kneeText(h[k], max)])), ...(typeof h.manual === 'boolean' && { manual: h.manual }) }));

// null : suivi jamais réglé, ou réglages illisibles
function cleanRehab(v, lib) {
  if (!isObj(v) || !Array.isArray(v.ids) || !Array.isArray(v.phases) || !isScore(v.max)) return null;
  const ids = cleanIds(v.ids), ref = kneeText(v.ref, 40);
  const pair = k => { const p = k.split('|'); return p.length === 2 && p.every(isId); };
  const phases = v.phases.slice(0, 12).filter(p => isObj(p) && isText(p.n)).map(p => ({ n: kneeText(p.n, 60), adj: cleanAdjs(p.adj, pair) }));
  if (!ids.length || !ref || !phases.length) return null;
  const plan = v.plan !== undefined && cleanPlan(v.plan, lib), hist = cleanHist(v.hist);
  // Plan illisible : le suivi libre reprend son état d'avant, comme à l'arrêt
  return { on: v.on === true && !(plan === null && v.plan?.free === false), ...(isDate(v.since) && { since: v.since }), ref, max: v.max, ids, phase: isInt(v.phase, 0, phases.length - 1) ? v.phase : 0, ...(isDate(v.phaseAt) && { phaseAt: v.phaseAt }), phases,
    ...(plan ? { plan } : (plan === null || v.planError === true) && { planError: true }), ...(hist.length && { hist }) };
}

const isTime = t => Number.isFinite(t) && t > 0;
const cleanPair = x => ({ ...(isScore(x.l) && { l: x.l }), ...(isScore(x.r) && { r: x.r }) });
// Relevé avant et relevé du lendemain. Lendemain sans note : « geste non refait », la réponse est gardée pour ne plus poser la question
function cleanMoves({ pre, post }) {
  const ref = x => (isText(x.ref) ? { ref: kneeText(x.ref, 40) } : {});
  return { ...(isObj(pre) && hasAdj(cleanPair(pre)) && { pre: { ...ref(pre), ...cleanPair(pre) } }), ...(isObj(post) && isTime(post.at) && { post: { ...ref(post), ...cleanPair(post), at: post.at } }) };
}
// Journée de prises du niveau 0. null : rien de lisible
function cleanIso(v) {
  if (!isObj(v)) return null;
  const takes = (Array.isArray(v.takes) ? v.takes : []).filter(t => isObj(t) && isTime(t.at) && isId(t.id) && isInt(t.s, 1, 10) && isInt(t.sec, 1, 600)).slice(0, ISO_MAX).map(({ at, id, s, sec }) => ({ at, id, s, sec }));
  const notes = { ...cleanMoves(v), ...(isObj(v.peak) && hasAdj(cleanPair(v.peak)) && { peak: cleanPair(v.peak) }) };
  return takes.length || hasAdj(notes) ? { ...(isScore(v.max) && { max: v.max }), ...notes, takes } : null;
}

// null : rien à garder
function cleanKnees(v) {
  if (!isObj(v)) return null;
  const out = {}, { pre, post } = cleanMoves(v);
  if (isObj(v.adj)) Object.assign(out, isInt(v.phase, 0, 11) ? { phase: v.phase } : {}, { adj: cleanAdjs(v.adj, isId) });
  const p = v.plan;
  if (out.adj && isObj(p) && isInt(p.level, 1, 3) && isInt(p.step, 0, 9) && ['level', 'jump', 'force'].includes(p.role) && Array.isArray(p.ids) && p.ids.length <= 3 && p.ids.every(isId)) out.plan = { level: p.level, step: p.step, role: p.role, ids: [...p.ids], ...(isScore(p.max) && { max: p.max }) };
  if (out.adj && v.iso === true) out.iso = true;
  if (out.adj && v.own === true) out.own = true;
  if (pre) out.pre = pre;
  const ex = {};
  for (const [id, x] of Object.entries(isObj(v.ex) ? v.ex : {})) {
    if (!isId(id) || !isObj(x)) continue;
    const row = { ...cleanPair(x), ...(['full', 'partial'].includes(x.amp) && { amp: x.amp }), ...(isText(x.note) && { note: x.note.slice(0, 300) }), ...(typeof x.ok === 'boolean' && { ok: x.ok }) };
    if (hasAdj(row)) ex[id] = row;
  }
  if (hasAdj(ex)) out.ex = ex;
  if (isTime(v.end)) out.end = v.end;
  if (['no', 'recent', 'old'].includes(v.sport)) out.sport = v.sport;
  if (post) out.post = post;
  return hasAdj(out) ? out : null;
}

// Réglage de chaque exercice suivi pour la séance sid : figé si elle a commencé, sinon celui de la phase en cours
function adjFor(rehab, sid, log) {
  if (log?.knees?.adj) return log.knees.adj;
  if (!rehab?.on || log?.start || log?.done) return {};
  return Object.fromEntries(rehab.ids.map(id => [id, rehab.phases[rehab.phase].adj[sid + '|' + id] || {}]));
}
// Exercices de quadriceps d'un programme. Programme sans étiquettes : ceux qui chargent les genoux
function quadsOf(program) {
  const all = program.sessions.filter(s => s.id !== KNEE_SID).flatMap(s => s.ex), tagged = all.filter(e => (e.patterns || []).includes('quads'));
  return tagged.length ? tagged : all.filter(e => (e.joints || []).includes('genoux'));
}
// Séances genou et exercices de quadriceps, avec leur jour : « séance|exercice|jour ». Ni l'ordre dans la séance, ni les séries, ni les autres exercices
function quadParts(program, ids) {
  const all = [...quadsOf(program).map(e => e.id), ...ids];
  return undated(program).sessions.filter(s => s.id !== KNEE_SID).flatMap(s => s.ex.map(e => e.id).filter(id => all.includes(id)).sort().map(id => [s.id, id, s.dow ?? ''].join('|')));
}
// Suivi à appliquer au programme donné. gap = interruption à confirmer : sauts retirés (kneeDay). Programme différent de celui des réglages confirmés (stale) :
// tous les quadriceps de côté, aucune séance ajoutée, comme une pause. Pause « programme d'origine » : ils sont faits et suivis. Jamais enregistré
function rehabFor(rehab, program, gap) {
  const p = rehab?.on && rehab.plan;
  if (!p?.on) return rehab;
  if (!p.quads || quadParts(program, rehab.ids).join() === p.quads.join()) return gap ? { ...rehab, plan: { ...p, gap } } : rehab;
  return { ...rehab, ids: [...new Set([...rehab.ids, ...quadsOf(program).map(e => e.id)])], plan: { ...p, stale: true, slots: 7, pause: p.pause || 'aside' } };
}
// Séances du programme qui ont un exercice suivi
const kneeOwn = (program, rehab) => program.sessions.filter(s => s.id !== KNEE_SID && s.ex.some(e => rehab.ids.includes(e.id)));
// Séances du programme guidé : les premières qui ont un exercice suivi, puis la séance facultative s'il manque un créneau. program : enregistré ou affiché
function kneeSids(program, rehab) {
  const p = rehab?.plan;
  if (!p) return [];
  const own = kneeOwn(program, rehab).map(s => s.id), room = own.length && own.length < p.slots && program.sessions.filter(s => s.id !== KNEE_SID).length < 7;
  // En dernier, donc séance de force au niveau 3 (kneeRole). Dose non relue ici : cleanPlan() a déjà écarté tout exercice inconnu, que withKneeSession() n'afficherait pas
  const extra = room && rehab.on && p.on && !p.pause && p.level && (p.level === 3 ? p.force : p.dose[p.level]);
  return [...own.slice(0, p.slots), ...(extra ? [KNEE_SID] : [])];
}
// Programme affiché : avec la séance facultative, placée selon son jour (lundi d'abord). Le même objet s'il n'y a rien à ajouter
function withKneeSession(program, rehab, lib) {
  const sids = kneeSids(program, rehab);
  if (!sids.includes(KNEE_SID) || program.sessions.some(s => s.id === KNEE_SID)) return program;
  const ex = kneeExs({ id: KNEE_SID, ex: [] }, undefined, rehab, lib, [], sids), dow = program.sessions.some(s => s.dow !== undefined) ? rehab.plan.dow : undefined;
  if (!ex.length) return program;
  const rank = d => (d === undefined ? 7 : (d + 6) % 7), i = program.sessions.findIndex(s => rank(s.dow) > rank(dow)), at = i < 0 ? program.sessions.length : i;
  return { ...program, sessions: [...program.sessions.slice(0, at), { id: KNEE_SID, name: 'Rééducation genou', focus: 'Genou', ...(dow !== undefined && { dow }), ex }, ...program.sessions.slice(at)] };
}
// Séances prévues trop proches, semaine en boucle : 2 jours d'écart, 3 entre deux séances de sauts. list = [{ sid, dow, jump }], séance sans jour ignorée
const dowGap = (a, b) => Math.min((b - a + 7) % 7, (a - b + 7) % 7);
function dayGaps(list) {
  const dated = list.filter(s => s.dow !== undefined);
  return dated.flatMap((x, i) => dated.slice(i + 1).map(y => {
    const [a, b] = (y.dow - x.dow + 7) % 7 > 3 ? [y, x] : [x, y];
    return { a: a.sid, b: b.sid, days: dowGap(x.dow, y.dow), need: x.jump && y.jump ? 3 : 2 };
  })).filter(g => g.days < g.need);
}
// Jour de la séance facultative : libre, sans conflit, le plus loin des autres séances genou, à égalité le premier après la dernière. null : aucun
function bestDow(program, rehab) {
  const own = kneeOwn(program, rehab), used = program.sessions.filter(s => s.id !== KNEE_SID).map(s => s.dow).filter(d => d !== undefined);
  if (!own.length || !used.length) return null;
  const sids = [...own.map(s => s.id), KNEE_SID], slot = (sid, dow) => ({ sid, dow, jump: kneeRole(rehab.plan, sids, sid) === 'jump' });
  const list = own.map(s => slot(s.id, s.dow)), knees = own.map(s => s.dow).filter(d => d !== undefined), far = d => Math.min(...knees.map(k => dowGap(k, d)));
  const last = Math.max(0, ...knees.map(d => d || 7)); // dimanche = 7, dernier jour de la semaine
  return [1, 2, 3, 4, 5, 6, 7].map(n => (last + n) % 7).filter(d => !used.includes(d) && !dayGaps([...list, slot(KNEE_SID, d)]).some(g => g.a === KNEE_SID || g.b === KNEE_SID))
    .sort((a, b) => far(b) - far(a))[0] ?? null;
}
// Séance trop proche de la dernière du programme, ou d'une autre où un exercice suivi a été fait, en heures réelles : 48 h, et 72 h entre deux séances de sauts (jump). open : clé de la séance ouverte, ignorée. null : rien à signaler
function kneeSoon(logs, now, jump, open) {
  const since = role => (now - Math.max(...Object.entries(logs).filter(([k, l]) => k !== open && l.start <= now && (l.knees?.plan || Object.keys(l.knees?.adj || {}).some(id => kneeSets(l, id).length)) && (!role || l.knees.plan?.role === role)).map(([, l]) => l.start))) / 3600e3;
  const [near] = [{ what: 'genou', h: since(), need: 48 }, ...(jump ? [{ what: 'de sauts', h: since('jump'), need: 72 }] : [])].filter(x => x.h < x.need).sort((a, b) => b.need - b.h - (a.need - a.h));
  return near ? `Dernière séance ${near.what} il y a ${Math.floor(near.h)} h. Laisse au moins ${near.need} h.` : null;
}
// Séries par semaine dont le quadriceps est le muscle principal, hors sauts et durées. before : programme enregistré, after : séances affichées.
// landings : réceptions de sauts au plus, jamais ajoutées aux séries
function planVolume(program, rehab, lib) {
  const sids = kneeSids(program, rehab), shown = withKneeSession(program, rehab, lib).sessions.flatMap(s => kneeExs(s, undefined, rehab, lib, [], sids)).filter(e => !e.rehab?.off);
  const sets = list => list.filter(e => e.muscles.quadriceps === 1 && !e.jump && e.unit !== 's').reduce((n, e) => n + e.s, 0);
  return { before: sets(program.sessions.flatMap(s => s.ex)), after: sets(shown), landings: shown.filter(e => e.jump).reduce((n, e) => n + e.s * e.r[1], 0) };
}
// Séries de quadriceps faites la semaine key, comptées comme planVolume(). null : aucune série cette semaine-là. old = db.oldEx
function quadsDone(logs, key, old, lib) {
  const rows = Object.entries(logs).filter(([k]) => k.startsWith(key + '|')).flatMap(([, l]) => Object.entries(l.ex).map(([id, a]) => ({ l, id, n: doneSets(a).length }))).filter(x => x.n);
  const def = ({ l, id }) => [...(l.recorded?.ex || []), ...P.sessions.flatMap(s => s.ex)].find(e => e.id === id) || planDef(id, lib) || old[id];
  return rows.length ? rows.reduce((n, x) => { const e = def(x); return n + (e?.muscles?.quadriceps === 1 && !e.jump && e.unit !== 's' && !isHold(x.id) ? x.n : 0); }, 0) : null;
}
// Rôle d'une séance : au niveau 3, les sauts d'abord, et toujours une séance de force dès 2 séances. null : hors du plan
function kneeRole(plan, sids, sid) {
  const i = sids.indexOf(sid);
  return i < 0 ? null : plan.level < 3 ? 'level' : i < (sids.length > 2 ? plan.jumps : 1) ? 'jump' : 'force';
}
// Réglages du jour : figés si la séance a commencé, sinon ceux du programme guidé, sinon ceux de la phase. plan présent = exercices du niveau à poser, iso = niveau 0, own = séance au-delà des créneaux
function kneeDay(sid, log, rehab, lib, sids) {
  const p = rehab?.on && rehab.plan;
  if (!p?.on || log?.start || log?.done || log?.knees?.adj) return { adj: adjFor(rehab, sid, log), plan: log?.knees?.adj && log.knees.plan, iso: log?.knees?.iso };
  const role = kneeRole(p, sids, sid), all = a => Object.fromEntries(rehab.ids.map(id => [id, a]));
  // Séance au-delà des créneaux : suivie sans adaptation, sauf en pause « quadriceps de côté »
  if (!role && p.pause !== 'aside') return { adj: all({}), own: true };
  const adj = all(p.pause === 'orig' ? {} : { off: true });
  const { level, step, dose } = role === 'force' ? { level: 2, ...p.force } : { level: p.level, step: p.step, dose: p.dose[p.level] };
  // Programme d'origine pendant la pause : les exercices suivis sont faits, leurs notes sont demandées
  if (p.pause || !level || !dose || (p.gap && role === 'jump')) return { adj, ...(!level && p.pause !== 'orig' && { iso: true }) };
  const exs = dose.map(d => planEx(d.id, lib, { level, step, s: d.s })).filter(Boolean);
  return { adj: { ...adj, ...Object.fromEntries(exs.map(e => [e.id, e.rehab])) }, plan: { level, step, role, ids: exs.map(e => e.id) } };
}
// Au démarrage d'une séance. ids = exercices de la séance au programme, day = kneeDay()
function kneeStart(log, rehab, sid, ids, { adj, plan, iso, own } = { adj: adjFor(rehab, sid, log) }) {
  const mine = [...ids, ...(plan?.ids || [])].filter(id => adj[id]);
  if (mine.length) log.knees = { ...log.knees, phase: rehab.phase, adj: structuredClone(Object.fromEntries(mine.map(id => [id, adj[id]]))), ...(plan && { plan: { max: rehab.max, ...plan } }), ...(iso && { iso }), ...(own && { own }) };
}
// Séance qui attend le relevé du lendemain : la dernière séance suivie, terminée depuis 20 h ou plus. null : aucune. Niveau 0 : voir isoPending()
function kneePending(logs, now) {
  const [k, l] = Object.entries(logs).filter(([, l]) => l.done && l.knees?.adj && l.knees.end && !l.knees.iso).sort((a, b) => a[1].knees.end - b[1].knees.end).at(-1) || [];
  return k && !l.knees.post && now - l.knees.end >= KNEE_WAIT ? k : null;
}
// Zones du check-in qui agissent sur un exercice : sur un exercice suivi, les notes 0-10 remplacent la zone « genoux »
const kneeZones = (zones, e) => (e.rehab ? zones.filter(z => !z.tags.includes('joint:genoux')) : zones);

// Séries d'un exercice suivi dans une séance, variante du jour comprise. id = exercice du programme
const kneeSets = (log, id) => [id, log.swap?.[id]].filter(Boolean).flatMap(x => [...doneSets(log.ex[x]), ...doneSets(log.ex[x + HOLD])]);

// Genoux à juger : ceux que suit le programme guidé, les deux sans programme
const kneeSidesOf = plan => [['l', 'genou gauche'], ['r', 'genou droit']].filter(([k]) => !plan || ['b', k].includes(plan.sides));
// Un exercice dans une séance : signaux défavorables (why), données absentes (miss), dont une que l'on peut encore noter (ask). name : exercice à citer
// Seuil figé au démarrage d'une séance du programme guidé, sinon le seuil actuel
function kneePain(log, id, sides, rehab, name = '') {
  const peak = log.knees.ex?.[id] || {}, max = log.knees.plan?.max ?? rehab?.max, stops = kneeSets(log, id).filter(s => s.stop), why = [], miss = [], ask = sides.some(([k]) => peak[k] === undefined);
  for (const [k, side] of sides) if (peak[k] > max) why.push(`${name}${side} à ${peak[k]}/10 pendant l'exercice, seuil ${max}`); else if (peak[k] === undefined) miss.push(`${name}pic du ${side}`);
  if (stops.some(s => s.why === 'pain')) why.push(name + 'série arrêtée pour douleur');
  if (stops.some(s => !s.why)) miss.push(name + 'motif de l\'arrêt');
  return { why, miss, ask };
}
// Tolérance constatée, pour planChoices() : { exercice : 'ok' ou 'bad' } d'après la dernière séance suivie où le pic est noté pour chaque genou suivi.
// Une douleur connue compte même si l'autre note manque. Exercice fait en isométrie : ne dit rien du mouvement
// daily = db.daily : exercices tenus du niveau 0, sur la journée
function kneeSeen(logs, rehab, daily) {
  const sides = kneeSidesOf(rehab?.plan), out = {};
  for (const { k, iso } of kneeRows(logs, daily)) {
    const log = iso ? isoLog(daily[k].iso) : logs[k];
    for (const [id, a] of Object.entries(log.knees.adj)) {
      const hurt = kneePain(log, id, sides, rehab).why.length, peak = log.knees.ex?.[id] || {};
      if (!a.hold && (hurt || sides.every(([s]) => isScore(peak[s])))) out[log.swap?.[id] || id] = hurt ? 'bad' : 'ok';
    }
  }
  return out;
}
// Réaction du lendemain, pour la séance entière ou la journée de prises (what). now : seulement pour ask, la note du lendemain se donne après KNEE_WAIT
function kneeMorrow({ knees: { pre = {}, post = {}, end } }, sides, now, what = 'séance') {
  const same = sameMove(pre.ref, post.ref), miss = sides.filter(([k]) => pre[k] === undefined).map(([, side]) => side + ' avant');
  const worse = same ? sides.filter(([k]) => post[k] > pre[k]).map(([k, side]) => `${side} de ${pre[k]} à ${post[k]}/10`) : [];
  if (!same) miss.push('même geste le lendemain (geste différent)');
  else if (post.at && post.l === undefined && post.r === undefined) miss.push('note du lendemain (geste non refait)');
  else for (const [k, side] of sides) if (post[k] === undefined) miss.push(side + ' le lendemain');
  return { why: worse.length ? [`${worse.join(', ')} le lendemain au même geste, pour la dernière ${what} dans son ensemble`] : [], miss,
    ask: sides.some(([k]) => pre[k] === undefined || (same && !(post.at && post.l === undefined && post.r === undefined) && post[k] === undefined && now - end >= KNEE_WAIT)) };
}

// Séances suivies faites avant la séance en cours, de la plus ancienne à la plus récente, sans celles du niveau 0 (aucune note). open : avec celles commencées et pas terminées
function kneeBefore(logs, sid, curKey, now, open) {
  const at = (logs[curKey + '|' + sid] || {}).start || now;
  return Object.entries(logs).map(([k, l]) => ({ l, key: k.split('|')[0], s: k.split('|')[1] }))
    .filter(x => (x.l.done || (open && x.l.start)) && x.l.knees?.adj && !x.l.knees.iso && (x.key === curKey ? x.s !== sid && x.l.start < at : x.key < curKey))
    .sort((a, b) => a.key.localeCompare(b.key) || a.l.start - b.l.start).map(x => x.l);
}

// L'appli ne clôt que la semaine en cours : une ancienne séance ouverte ne peut plus être terminée
const LEFT_OPEN = 'Séance non terminée. Une nouvelle séance complète suffit.';
const missText = (miss, unfinished) => [miss.length && `Il manque : ${miss.join(', ')}.`, unfinished && LEFT_OPEN].filter(Boolean).join(' ');
// Verdict pour la séance en cours, d'après les séances terminées avant elle. Règles de l'utilisateur, dans l'ordre :
// 'review' douleur au-dessus du seuil, arrêt pour douleur, ou aggravation le lendemain au même geste ; 'missing' donnée absente ; 'ok'
// L'exercice est jugé sur sa dernière séance, l'aggravation sur la dernière séance suivie, quelle qu'elle soit (mêmes genoux)
// Programme guidé : une séance commencée depuis et jamais terminée compte aussi (planOpen), comme les dernières prises du niveau 0 (isoWhy, daily = db.daily)
function kneeVerdict(logs, rehab, e, sid, curKey, now, daily) {
  const id = e.orig || e.id, plan = rehab?.plan?.on && rehab.plan, sides = kneeSidesOf(plan), all = kneeBefore(logs, sid, curKey, now, plan);
  const list = all.filter(l => l.done), mine = list.findLast(l => l.knees.adj[id] && kneeSets(l, id).length), any = list.at(-1), open = ref => all.slice(all.indexOf(ref) + 1).filter(l => !l.done);
  const read = [...(mine ? [kneePain(mine, id, sides, rehab)] : []), ...(any ? [kneeMorrow(any, sides)] : [])], why = [...[...read, ...open(mine).map(l => kneePain(l, id, sides, rehab))].flatMap(x => x.why), ...(plan?.level && !plan.pause ? isoWhy(logs, rehab, daily, now) : [])];
  const miss = [...(rehab ? [] : ['seuil de douleur (Profil › Suivi des genoux)']), ...read.flatMap(x => x.miss)], unfinished = open(any).some(l => planOpen(l, now));
  if (why.length) return { state: 'review', text: why.join(' · ').replace(/^./, c => c.toUpperCase()) + '. Revois la charge, l\'amplitude ou le volume.' };
  if (!mine) return { state: 'missing', text: 'Premier relevé sur cet exercice. Hausse différée.' };
  if (miss.length || unfinished) return { state: 'missing', text: missText(miss, unfinished) + ' Hausse différée.' };
  return { state: 'ok', text: 'Seuil respecté, pas d\'aggravation le lendemain.' };
}

// Un seul bilan à l'écran : celui du programme (st = planState()) remplace le verdict d'un exercice quand il est plus prudent.
// st.stay = séance tolérée mais aucune hausse : fatigue ou reprise à confirmer
function strictest(knee, st) {
  const rank = ({ state, stay }) => ({ review: 0, missing: 1, hold: stay ? 2 : 3 })[state] ?? 3;
  return st && rank(st) < rank(knee) ? { state: st.state, text: st.text } : knee;
}

const kneeKg = v => (v ? String(Math.round(v * 100) / 100).replace('.', ',') + ' kg' : 'poids du corps');
// Applique le verdict à l'objectif : il maintient ou freine, il ne relève jamais rien. last = dernière séance de référence (pastTimes), n = séries du jour
function capHint(hint, { state }, last, n, unit) {
  const sets = (last?.sets || []).filter(s => s && s.kg >= 0 && s.reps > 0);
  if (!sets.length) return hint;
  const kg = last.stopped ?? Math.max(...sets.map(s => s.kg));
  if (state === 'ok') return hint.kg > kg ? { ...hint, kg, target: null, rise: true, text: `Hausse possible : ${kneeKg(hint.kg)}, à saisir toi-même. Sinon, même charge (${kneeKg(kg)}), mêmes reps.` } : hint;
  const target = last.stopped === undefined && sets.length === n && !sets.some(s => s.stop) ? sets.map(s => s.reps) : null;
  return { ...hint, kg, target, text: unit === 's' ? 'Mêmes durées que la dernière fois, sans hausse.' : `Même charge (${kneeKg(kg)}), mêmes reps, sans hausse.` };
}

// Niveau et étape de la séance log, si l'exercice e y faisait partie du programme guidé
const planIn = (log, e) => (log?.knees?.plan?.ids.includes(e.id) ? log.knees.plan : null);
// Écart entre l'étape p et celle de l'exercice e : négatif = étape plus légère (niveau d'abord), 0 = la même
const stepGap = (p, e) => (p.level - e.level) * 10 + p.step - e.step;
// Objectif propre au programme guidé : sauts, première séance d'une étape, retour à une étape plus légère (last.back).
// last = dernière séance de référence, log = son journal. null : règle habituelle
function planHint(e, last, log) {
  if (e.jump) return { kg: 0, target: null, blockAdvice: true, text: `${e.r.join(' à ')} répétitions propres. Arrête la série si la réception se dégrade.` };
  const p = last && planIn(log, e);
  if (!p || !(last.back || stepGap(p, e) < 0)) return null;
  const kg = last.stopped ?? Math.max(...last.sets.map(s => s.kg || 0)), goal = `${[...new Set(e.r)].join('-')} ${e.unit === 's' ? 's' : 'reps'}`;
  return { kg, target: null, blockAdvice: true, text: last.back ? `Retour à cette étape : ${kneeKg(kg)}, ${goal}${last.stopped === undefined ? ', comme la dernière fois' : ''}.` : `Nouvelle étape : même charge (${kneeKg(kg)}), ${goal}.` };
}
// Séances de référence d'un exercice du niveau, parmi celles du programme guidé. past = pastTimes()
// Même étape : celles de l'étape. Étape plus lourde : la dernière étape faite. Étape plus légère : celles de cette étape (back), sinon aucune
// Jamais une séance d'avant une interruption, même si la reprise n'a pas été confirmée
function planPast(past, logs, e, sid, rehab, curKey, now, daily) {
  const since = planSince(logs, rehab?.plan, now), own = past.filter(t => planIn(logs[t.k], e) && (calendarDate(logs[t.k]) || t.key) >= since), gap = t => stepGap(planIn(logs[t.k], e), e), lead = own.length ? gap(own.at(-1)) : 0;
  const list = own.filter(t => gap(t) === Math.min(lead, 0)), last = list.at(-1);
  if (!last) return [];
  // Mis de côté depuis cette référence : absent d'une séance de niveau 1 ou 2, ou séance suivie où rien n'est posé (niveau 0, pause). Ni les sauts ni la force du niveau 3
  const aside = Object.entries(logs).some(([k, l]) => {
    const { adj, plan: p } = l.knees || {}, key = k.split('|')[0];
    return l.done && adj && (p ? p.role === 'level' && !p.ids.includes(e.id) : !l.knees.own) && (key > last.key || (key === last.key && (l.start || 0) >= last.start));
  });
  // Prises du niveau 0 depuis cette référence : mis de côté aussi, même sans séance jambes
  const day = isoDays(daily).at(-1);
  if (aside || (day && !afterTakes(calendarDate(logs[last.k]) || last.key, last.start, day, daily))) return [];
  return capPain(withoutStops(list), logs, e, sid, rehab, curKey).map(t => ({ ...t, ...(lead > 0 && { back: true }) }));
}
// Exercice douloureux (arrêt ou pic) dans n'importe quelle séance suivie, terminée ou non : jamais plus lourd que cette charge (stopped),
// jusqu'à une séance de list terminée, notée de chaque côté suivi et sans ce signal. Séries inégales : la charge de la série arrêtée
function capPain(list, logs, e, sid, rehab, curKey) {
  const id = e.orig || e.id, kg = a => a.map(s => s.kg || 0), read = l => kneePain(l, id, kneeSidesOf(rehab?.plan), rehab);
  const from = list.findLast(t => { const l = logs[t.k], x = l.knees?.adj?.[id] && read(l); return x && !x.why.length && !x.miss.length; });
  // Autres séances jusqu'à maintenant, même commencées après celle en cours
  const all = kneeLogs(logs).filter(l => l.k !== curKey + '|' + sid && l.k.slice(0, 10) <= curKey);
  const cap = Math.min(...all.slice(from ? all.findIndex(l => l.k === from.k) : 0).filter(l => l.knees.adj[id] && read(l).why.length).flatMap(l => {
    const sets = doneSets(l.ex[e.id]), pain = sets.filter(s => s.stop && s.why === 'pain');
    return pain.length ? kg(pain) : sets.length ? Math.max(...kg(sets)) : [];
  }));
  return list.map(t => (cap < (t.stopped ?? Math.max(...kg(t.sets))) ? { ...t, stopped: cap } : t));
}

// Séances suivies, terminées ou commencées, de la plus ancienne à la plus récente, sans celles du niveau 0 (aucune note)
const kneeLogs = logs => Object.entries(logs).filter(([, l]) => (l.done || l.start) && l.knees?.adj && !l.knees.iso).map(([k, l]) => ({ ...l, k, date: calendarDate(l) || k.slice(0, 10) }))
  .sort((a, b) => a.date.localeCompare(b.date) || (a.start || 0) - (b.start || 0));
// Séances terminées du programme guidé
const planLogs = logs => kneeLogs(logs).filter(l => l.done && l.knees.plan);
// Séance commencée un jour précédent et laissée sans la terminer, avec au moins une série faite
const planOpen = (l, now) => calendarDate(l) < sessionStartDay({ start: now }) && Object.values(l.ex).some(a => doneSets(a).length);
// Début de la période en cours : premier jour fait après la dernière interruption (aujourd'hui si elle dure encore), ou reprise confirmée
function breakEnd(done, plan, today) {
  const days = [plan?.at, ...done, today], first = days.findLast((d, i) => i && dayDiff(days[i - 1], d) >= KNEE_BREAK) || '';
  return plan?.resumeAt > first ? plan.resumeAt : first;
}
// Jours avec au moins une prise du niveau 0, dans l'ordre, jusqu'à today compris
const isoDays = (daily, today) => Object.keys(daily || {}).filter(d => !(d > today) && daily[d]?.iso?.takes?.length).sort();
// Séance faite après les dernières prises de la journée day. Le même jour : selon l'heure
const afterTakes = (date, start, day, daily) => date > day || (date === day && start > daily[day].iso.takes.at(-1).at);
// Jours faits du programme guidé : séances terminées et journées de prises. Sans daily : séances seules, pour les charges (planPast)
const planDays = (logs, daily, today) => [...planLogs(logs).map(l => l.date), ...isoDays(daily, today)].sort();
const planSince = (logs, plan, now, daily) => { const today = sessionStartDay({ start: now }); return breakEnd(planDays(logs, daily, today), plan, today); };
// Jours sans séance ni prise du programme guidé. 0 : pas d'interruption. Au niveau 0, compté au plus tôt depuis le début du niveau
function kneeBreak(logs, plan, now, daily) {
  const today = sessionStartDay({ start: now }), done = plan.level ? planDays(logs, daily, today) : [plan.at, ...isoDays(daily, today)].sort();
  const last = done.at(-1) || plan.at, n = dayDiff(plan.resumeAt > last ? plan.resumeAt : last, today);
  return n >= KNEE_BREAK ? n : 0;
}
// Niveau 3 : jours de la dernière interruption tant que la reprise n'est pas confirmée, même si une séance de force a été faite depuis. 0 : rien à confirmer
function jumpBreak(logs, plan, now) {
  const days = [plan.at, ...planLogs(logs).map(l => l.date), ...(plan.resumeAt ? [plan.resumeAt] : []), sessionStartDay({ start: now })].sort();
  const i = days.findLastIndex((d, i) => i && dayDiff(days[i - 1], d) >= KNEE_BREAK);
  return i > 0 && days[i] >= plan.at && !(plan.resumeAt >= days[i]) ? dayDiff(days[i - 1], days[i]) : 0;
}
// Signaux et données absentes d'une séance suivie, exercices cités. Hors du programme : tous les exercices suivis
function planRead(log, rehab, lib, now) {
  const { plan: { ids, role } = { ids: Object.keys(log.knees.adj) }, ex, sport } = log.knees, sides = kneeSidesOf(rehab.plan), jump = role === 'jump';
  const read = [...ids.map(id => {
    const name = planName(id, lib) + ' : ', { why, miss, ask } = kneePain(log, id, sides, rehab, name), land = jump && ex?.[id]?.ok === undefined;
    // Exercice non fait : rien à noter, l'objectif manqué suffit
    return !kneeSets(log, id).length ? { why, miss: [] } : { why, miss: land ? [...miss, name + 'réceptions propres, oui ou non'] : miss, ask: ask || land };
  }), kneeMorrow(log, sides, now)];
  const impact = !jump ? [] : !sport ? ['réponse sur un autre sport avec impacts'] : sport === 'recent' ? ['séance de sauts sans autre sport avec impacts la veille ou le jour même'] : [];
  return { why: read.flatMap(x => x.why), miss: [...read.flatMap(x => x.miss), ...impact], ask: read.some(x => x.ask) || (jump && !sport) };
}
// Séances à lire pour juger, la référence all[i] d'abord. Sans référence (i = -1) : la dernière séance du programme terminée, quelle que soit son étape, hors force du niveau 3.
// Puis tout ce qui a été suivi depuis, même hors du programme (pause, au-delà des créneaux), jamais avant son début
function readFrom(all, i, rehab) {
  const start = rehab.hist?.findLast(h => h.what === 'début')?.at || rehab.plan.at;
  return all.slice(Math.max(0, i < 0 ? all.findLastIndex(l => l.done && l.knees.plan && l.knees.plan.role !== 'force') : i)).filter(l => l.knees.plan || l.date >= start);
}
// Leurs signaux (why), données absentes des séances terminées (miss), première séance à compléter (ask). jump : niveau 3
function readAll(list, rehab, lib, now, jump) {
  const read = list.map(l => ({ l, ...planRead(l, rehab, lib, now) })), done = read.filter(x => x.l.done), name = ({ knees: { plan: p } }) => (!p ? 'hors programme, ' : jump && p.role === 'force' ? 'séance de force, ' : '');
  return { why: [...new Set(read.flatMap(({ l, why }) => why.map(t => name(l) + t)))], miss: [...new Set(done.flatMap(({ l, miss }) => miss.map(t => name(l) + t)))], ask: done.find(x => x.ask)?.l.k };
}
const reviewText = why => why.join(' · ').replace(/^./, c => c.toUpperCase()) + '. Suspends les hausses et revois la dernière modification, l\'amplitude ou la dose avec ton professionnel de santé.';
// Journée de prises au format d'une séance, pour les contrôles et les écrans communs. end : toujours assez ancien, la journée jugée est passée
const isoLog = ({ max, pre, peak = {}, takes, post }) => { const { id } = takes.at(-1); return { ex: {}, knees: { adj: { [id]: {} }, plan: { max }, pre, ex: { [id]: peak }, post, end: 0 } }; };
// Pic, puis lendemain d'une journée de prises. ask : note à compléter, sauf un lendemain sans aucune réponse, que la carte du jour demande déjà
const isoRead = (iso, rehab) => { const log = isoLog(iso), sides = kneeSidesOf(rehab.plan); return [kneePain(log, iso.takes.at(-1).id, sides, rehab), kneeMorrow(log, sides, iso.post && KNEE_WAIT, 'journée')]; };
// Signaux de la dernière journée de prises, tant qu'aucune séance du programme n'a été terminée depuis
function isoWhy(logs, rehab, daily, now) {
  const day = isoDays(daily, sessionStartDay({ start: now })).at(-1);
  return !day || planLogs(logs).some(l => afterTakes(l.date, l.start, day, daily)) ? [] : isoRead(daily[day].iso, rehab).flatMap(x => x.why).map(t => 'isométrie, ' + t);
}
// Journée qui attend le relevé du lendemain : la dernière avec une prise avant aujourd'hui, même en retard. null : aucune
function isoPending(daily, today) {
  const day = isoDays(daily, today).findLast(d => d < today);
  return day && !daily[day].iso.post ? day : null;
}
// Bilan du niveau 0, même forme que planState(). Jugé sur la dernière journée de prises avant aujourd'hui ; un pic du jour au-dessus du seuil compte tout de suite.
// ask = journée jugée s'il y manque une note à compléter (isoRead), sinon séance. Séances suivies depuis cette journée (pause) lues aussi, comme dans planState()
function isoState(daily, rehab, today, logs = {}, lib, now) {
  const { plan } = rehab, all = kneeLogs(logs), want = plan.dose[0]?.[0], days = isoDays(daily, today).filter(d => d >= plan.at), pause = kneeBreak({}, plan, Date.parse(today + 'T12:00'), daily);
  const from = [plan.at, (pause ? plan.resumeAt : breakEnd(days, plan, today)) || ''].sort().at(-1), day = days.findLast(d => d < today && d >= from && !(daily[d].iso.takes.at(-1).at < plan.newAt));
  const more = readAll(day ? readFrom(all, 0, rehab).filter(l => l.date >= day) : readFrom(all, -1, rehab), rehab, lib, now);
  // Aucune journée depuis la reprise : les signaux de la dernière restent, comme dans planState()
  const old = day || days.findLast(d => d < today), read = old ? isoRead(daily[old].iso, rehab) : [], why = [...read.flatMap(x => x.why), ...more.why, ...(days.includes(today) ? isoRead(daily[today].iso, rehab)[0].why.map(t => 'aujourd\'hui, ' + t) : [])];
  const miss = [...(want ? [] : ['dose : séries, secondes et prises par jour']), ...(day ? [...new Set([...read.flatMap(x => x.miss), ...more.miss])] : ['première journée de prises'])];
  const ask = day && (read.some(x => x.ask) ? day : more.ask), say = (state, text, todo = [], next = null) => ({ state, text, todo, next, ...(ask && { ask }) });
  if (why.length) return say('review', reviewText(why), day && miss);
  if (miss.length) return say('missing', missText(miss), miss);
  const { takes } = daily[day].iso, todo = [];
  if (takes.some(t => t.id !== want.id)) todo.push('première journée entière avec cet exercice');
  else if (takes.some(t => t.s < want.s || t.sec < want.sec)) todo.push(`${want.s} × ${want.sec} s à chaque prise`);
  if (takes.length < want.n) todo.push(`${want.n} prises dans la journée`);
  if (dayDiff(from, today) < 7) todo.push('7 jours ' + (from > plan.at ? 'depuis la reprise' : 'à ce niveau'));
  if (pause) return say('hold', `Reprise à réévaluer : ${pause} jours sans prise. Refais le point sur tes genoux, l'exercice et la dose.`, ['reprise à confirmer', ...todo]);
  return todo.length ? say('hold', 'Tenues tolérées. Garde les réglages actuels.', todo) : say('go', 'Tenues tolérées, objectif atteint. Niveau suivant possible après le test.', [], { level: 1 });
}
// Bilan de l'étape en cours, premier état vrai : 'review' à revoir, 'missing' incomplet, 'hold' maintenir, 'go' hausse possible.
// Jugé sur la dernière séance terminée à cette étape depuis la dernière reprise (ref), et sur toutes les séances suivies commencées ensuite. Tant qu'il n'y en a pas,
// les signaux de la dernière séance du programme restent. todo = ce qui manque, next = { step } ou { level }, stay = voir strictest(),
// open = séance laissée sans la terminer, ask = clé de la séance où une réponse manque et peut être donnée maintenant. daily = db.daily, pour le niveau 0
function planState(logs, rehab, now, { light, fatigue, lib, daily }) {
  if (!rehab.plan.level) return isoState(daily, rehab, sessionStartDay({ start: now }), logs, lib, now);
  const { level, step, at, stepAt, newAt } = rehab.plan, levels = lib.KNEE_PLAN.levels, jump = level === 3;
  // Interruption en cours : dates du plan, « Reprise à réévaluer » plus bas. Interruption passée : tout repart du retour
  const pause = kneeBreak(logs, rehab.plan, now, daily), since = pause ? '' : planSince(logs, rehab.plan, now, daily), left = l => !l.done && planOpen(l, now);
  const all = kneeLogs(logs), here = ({ date, start, knees: { plan: p } }) => p && date >= stepAt && !(start < newAt) && p.role === (jump ? 'jump' : 'level') && p.level === level && p.step === step;
  const i = all.findLastIndex(l => l.done && here(l) && l.date >= since), ref = all[i];
  // Niveau 3 : la force maintenue doit rester tolérée, jugée sur sa dernière séance
  const isForce = l => jump && l.knees.plan?.role === 'force', force = all.filter(l => isForce(l) && l.date >= at), n = force.findLastIndex(l => l.done);
  const begun = all.slice(i + 1).filter(l => !l.done && here(l)), list = [...new Set([...readFrom(all, i, rehab).filter((l, j) => !j || !isForce(l)), ...begun, ...force.slice(Math.max(0, n))])], { why, miss: lack, ask } = readAll(list, rehab, lib, now, jump);
  const miss = ref ? lack : begun.some(left) ? [] : ['première séance à cette étape'], unfinished = list.some(left);
  const say = (state, text, todo = [], next = null) => ({ state, text, todo, next, ...(unfinished && { open: true }), ...(ref && ask && { ask }), ...((pause || fatigue >= 2) && { stay: true }) });
  why.push(...isoWhy(logs, rehab, daily, now));
  if (why.length) return say('review', reviewText(why), miss);
  if (miss.length || unfinished) return say('missing', missText(miss, unfinished), miss);
  const todo = ref.knees.plan.ids.flatMap(id => {
    const name = planName(id, lib) + ' : ', sets = kneeSets(ref, id), { s, r } = ref.knees.adj[id] || {}, full = sets.length >= s && sets.every(x => x.reps >= r?.[1]);
    const clean = jump ? ref.knees.ex?.[id]?.ok !== false : effortOf(sets, ref.trendMeta?.[id]?.target) === 'up';
    return [sets.some(x => x.stop) ? name + 'séries sans arrêt' : !full && name + 'toutes les séries au haut de la fourchette', !clean && name + (jump ? 'réceptions propres sur toutes les séries' : 'RIR visé à la dernière série')].filter(Boolean);
  });
  const end = step >= (level === 2 ? 2 : levels[level].steps.length - 1); // 2d facultative
  const changed = (dose, l) => dose && l && (dose.length !== l.knees.plan.ids.length || dose.some(x => l.knees.adj[x.id]?.s !== x.s));
  if (changed(rehab.plan.dose[level], ref)) todo.push('première séance avec ces réglages');
  if (changed(rehab.plan.force?.dose, force[n])) todo.push('première séance de force avec ces réglages');
  if (light) todo.push('fin de la semaine allégée');
  if (fatigue >= 2) todo.push('fatigue en baisse');
  const wait = (from, where) => (dayDiff(from > since ? from : since, sessionStartDay({ start: now })) >= 7 ? [] : ['7 jours ' + (since > from ? 'depuis la reprise' : where)]);
  todo.push(...new Set([...wait(stepAt, 'à cette étape'), ...(end && !jump ? wait(at, 'à ce niveau') : [])]));
  if (pause) return say('hold', `Reprise à réévaluer : ${pause} jours sans séance du programme. Refais le point sur tes genoux, les exercices et la dose.`, ['reprise à confirmer', ...todo]);
  if (todo.length) return say('hold', `Séance tolérée.${fatigue >= 2 ? ' Fatigue signalée.' : ''} Garde les réglages actuels.`, todo);
  if (!end) return say('go', `Séance tolérée, objectif atteint. Étape suivante possible : ${levels[level].steps[step + 1].id}.`, [], { step: step + 1 });
  return jump ? say('go', 'Dernière étape du programme tolérée.') : say('go', `Séance tolérée, objectif atteint. Niveau suivant possible après le test : ${levels[level + 1].n}.`, [], { level: level + 1 });
}
// Conditions qui manquent pour monter d'un niveau. test = { l, r, force: { n, target, got }, land }, daté du jour par l'appelant
function levelCheck({ plan, max }, test, slots) {
  const top = Math.min(3, max), out = kneeSidesOf(plan).flatMap(([k, side]) => (!isScore(test?.[k]) ? ['test du ' + side] : test[k] > top ? [`${side} à ${test[k]}/10 au test, ${top} au plus`] : []));
  if (plan.level !== 2) return out;
  const { n, target, got } = test?.force || {};
  if (plan.step < 2) out.push('étape 2c tolérée');
  // Cible à 0 : champ vide converti en nombre
  if (!isText(n) || ![target, got].every(Number.isFinite) || target <= 0) out.push('critère de force : test, cible et résultat');
  else if (got < target) out.push(`critère de force non atteint : ${n.trim()}`);
  if (test?.land !== true) out.push('contrôle de réception évalué avec ton professionnel de santé');
  if (!(slots >= 2)) out.push('deux séances genou par semaine');
  return out;
}
// Hausses d'un réglage a à un réglage b, par nature. quads = exercices de quadriceps du programme : celui qui n'est plus remplacé revient avec son ancienne charge
function planRises(a, b, quads) {
  const [x, y] = [a.plan, b.plan], sum = list => list.reduce((n, e) => n + e.s * (e.sec || 1) * (e.n || 1), 0);
  const more = (was = [], now = []) => x.level === y.level && (sum(now) > sum(was) || now.some(e => { const old = was.find(o => o.id === e.id); return old && ['s', 'sec', 'n'].some(k => e[k] > old[k]); }));
  const kept = id => !a.ids.includes(id) && (!x.quads || x.quads.some(q => q.split('|')[1] === id));
  return [more(x.dose[x.level], y.dose[y.level]) && (y.level ? 'séries' : 'dose des prises'), more(x.force?.dose, y.force?.dose) && 'séries de force', quads.some(id => !b.ids.includes(id) && !kept(id)) && 'exercices du programme repris',
    y.level && y.slots > x.slots && 'séances genou', y.jumps > x.jumps && 'séances de sauts', b.max > a.max && 'seuil de douleur'].filter(Boolean);
}
// Change d'étape, to = { step }, ou de niveau, to = { level, step }. Le même objet est rendu si la cible est invalide ou déjà en cours,
// deux niveaux plus haut, ou sans dose pour les niveaux 1 à 3
function planMove(rehab, to, { today, why, manual, dose, lib }) {
  const p = rehab.plan, level = to?.level ?? p.level, step = to?.step ?? (to?.level === undefined ? -1 : 0), other = level !== p.level;
  const nameOf = (l, n) => lib.KNEE_PLAN.levels[l]?.steps[n]?.id, name = nameOf(level, step), doses = { ...p.dose, ...(other && dose && { [level]: dose }) };
  const plan = name && (other || step !== p.step) && level <= p.level + 1 && (!other || !level || doses[level]) && cleanPlan({ ...p, level, step, stepAt: today, dose: doses,
    ...(other && { at: today }), ...(p.level === 2 && level > 2 && p.dose[2] && { force: { step: p.step, dose: p.dose[2] } }) }, lib);
  if (!plan) return rehab;
  return { ...rehab, plan, hist: cleanHist([...(rehab.hist || []), { at: today, what: other ? 'niveau' : 'étape', from: nameOf(p.level, p.step), to: name, why, ...(manual && { manual }) }]) };
}
// Reprise après une interruption ou une pause : délais remis à zéro, nouvelle séance demandée, anciennes charges écartées par planPast().
// now : fin d'une pause, une séance du même jour commencée avant ne compte pas. Date illisible : le même objet est rendu
function planResume(rehab, today, now) {
  const { pause, ...rest } = rehab.plan, plan = cleanPlan({ ...rest, resumeAt: today, stepAt: today, ...(pause && { newAt: now }) });
  return plan ? { ...rehab, plan, hist: cleanHist([...(rehab.hist || []), { at: today, what: pause ? 'fin de pause' : 'reprise' }]) } : rehab;
}

// Pose le réglage du jour sur un exercice du programme, sans toucher au programme. e.rehab présent = exercice suivi
// Isométrie : identifiant à part, sinon des secondes seraient relues comme des répétitions
const HOLD = '_hold', isHold = id => id.endsWith(HOLD);
const rehabEx = (e, adj) => (!adj ? e : adj.hold ? { ...e, id: e.id + HOLD, n: e.n + ' · isométrie', orig: e.orig || e.id, unit: 's', tempo: undefined, warm: undefined, rehab: adj } : { ...e, rehab: adj });

// Séances servant de référence de charge. Exercice adapté : séances adaptées seulement ; la première part donc sans charge.
// Exercice mis de côté ou passé en isométrie depuis : l'ancienne charge n'est plus une référence
// curKey (semaine de la séance en cours), now : seulement pour un exercice du niveau. daily = db.daily : un exercice remplacé est de côté pendant les prises du niveau 0
function kneePast(past, logs, e, sid, rehab, curKey, now, daily) {
  const id = e.orig || e.id;
  if (e.rehab?.hold) return past;
  if (e.plan) return planPast(past, logs, e, sid, rehab, curKey, now, daily);
  const own = hasAdj(e.rehab) ? past.filter(t => hasAdj(logs[t.k].knees?.adj?.[id])) : past;
  const [key, start] = Object.entries(logs).filter(([k, l]) => { const a = l.knees?.adj?.[id]; return l.done && k.endsWith('|' + sid) && (a?.off || a?.hold); })
    .map(([k, l]) => [k.split('|')[0], l.start || 0]).sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]).at(-1) || [''];
  const day = rehab?.ids.includes(id) && isoDays(daily).at(-1);
  const kept = own.filter(t => (t.key > key || (t.key === key && t.start > start)) && (!day || afterTakes(calendarDate(logs[t.k]) || t.key, t.start, day, daily)));
  return e.rehab && rehab?.on && rehab.plan?.on ? capPain(kept, logs, e, sid, rehab, curKey) : kept;
}

// Relevés des séances suivies, du plus ancien au plus récent, et des journées de prises si daily est donné (iso, k = le jour). Une mesure absente reste absente
function kneeRows(logs, daily) {
  const days = isoDays(daily).map(k => { const { pre = {}, post = {}, ex } = isoLog(daily[k].iso).knees; return { k, date: k, pre, post, ex, iso: true }; });
  return Object.entries(logs).filter(([, l]) => l.done && l.knees?.adj && !l.knees.iso)
    .map(([k, { knees: { pre = {}, post = {}, ex = {}, adj, end }, ...l }]) => ({ k, date: calendarDate(l) || k.slice(0, 10), pre, post, ex, end, adapted: Object.values(adj).some(hasAdj) })).concat(days)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.end || 0) - (b.end || 0));
}
const sameMove = (a, b) => !a || !b || normName(a) === normName(b);
// Écart lendemain - avant d'un genou. null : note absente ou geste différent
const kneeGap = ({ pre, post }, side) => (pre[side] === undefined || post[side] === undefined || !sameMove(pre.ref, post.ref) ? null : post[side] - pre[side]);

// Réglage saisi complet et sans valeur refusée
function adjOk(a) {
  const c = cleanAdj(a);
  return hasAdj(c) && Object.keys(a).every(k => k in c);
}

// « Remplacer → Toujours » : le suivi de l'exercice from passe à to. still = from reste dans une autre séance
function kneeSwap(rehab, log, sid, from, to, still) {
  const move = (o, a, b) => { if (o?.[a]) { o[b] = o[a]; delete o[a]; } };
  move(log.knees?.adj, from, to);
  if (!rehab?.ids.includes(from)) return;
  rehab.ids = [...new Set([...rehab.ids.filter(x => still || x !== from), to])];
  for (const p of rehab.phases) move(p.adj, sid + '|' + from, sid + '|' + to);
}

// Conseil du jour. sets = dernière séance (hors semaine allégée), need = séries prévues ce jour-là, n = séries prévues aujourd'hui,
// past = séances comparables jusqu'à sets compris, efforts = effortOf() de chacune, light = semaine allégée en cours,
// guard = alerte de applyGuard(). target = objectif par série, ou null. stopped = charge d'une séance arrêtée ou douloureuse depuis (pastTimes, planPast)
// unit 's' : exercice en durée, secondes dans reps et kg 0 ; mêmes règles, textes sans charge (choix de l'utilisateur, 06/12/2026)
function progressionHint(sets, { range, need, inc, light, past, n, efforts = [], guard = { state: 'ok' }, unit, stopped }) {
  const done = (sets || []).filter(s => s && s.kg >= 0 && s.reps > 0);
  if (unit === 's') return timeHint(done, { range, need, light, past, n, efforts, guard });
  if (!done.length) return { kg: null, target: null, text: 'Première fois : bas de fourchette, note ta charge.', say: ['On prend tes repères : choisis une charge que tu maîtrises de la première à la dernière rep.', 'Ce que tu notes aujourd’hui sera ta ligne de départ.'] };
  const fr = n => String(Math.round(n * 100) / 100).replace('.', ',');
  const kg = Math.max(...done.map(s => s.kg)), use = guard.state === 'protect' && guard.cut ? protectKg(kg, inc) : kg;
  const sum = l => l.reduce((x, v) => x + v, 0), load = kg ? `${fr(use)} kg` : 'poids du corps', verb = use < kg ? 'Charge réduite' : 'Même charge';
  if (light) return { kg: use, cut: use < kg, target: null, text: `Semaine allégée · repère ${load}. Ajuste la charge au RIR cible.`, say: ['Récupérer fait partie de l’entraînement : reste facile aujourd’hui, tu repartiras plus fort.'] };
  if (done.some(s => s.stop)) return { kg: use, cut: use < kg, target: null, text: `${verb} (${load}), mêmes reps.`, say: ['Ta dernière séance s’est arrêtée avant la fin : avance à ton rythme, sans chercher plus.'] };
  const effort = efforts[efforts.length - 1], hard = effort === 'hold' || effort === 'soft';
  const top = done.length >= need && done.every(s => s.kg === kg && s.reps >= range[1]);
  // RIR manquant en haut de fourchette : pas de hausse et une alerte (choix de l'utilisateur, 27/12/2026)
  const noRir = top && effort === 'missing' && guard.state === 'ok' && !guard.exit;
  const rise = top && !hard && !noRir, up = kg + inc;
  if (stopped !== undefined && (rise ? up : use) > stopped) return { kg: stopped, cut: use < kg, target: null, text: `Dernière séance arrêtée : même charge (${stopped ? fr(stopped) + ' kg' : 'poids du corps'}), mêmes reps, sans hausse.`, say: ['Avance à ton rythme et reste à l’écoute de tes sensations.'] };
  if (rise) {
    return { kg: up, target: null, text: `Palier validé ! Place à ${fr(up)} kg${kg ? '' : ' de lest'} (ou le cran suivant), repars à ${range[0]} reps.` };
  }
  if (past && done.length >= need && done.length === n && done.every(s => s.kg === kg)) {
    const target = top ? Array(n).fill(range[1]) : repTarget(past.map(p => p.filter(s => s && s.kg >= 0 && s.reps > 0)), range[1], efforts);
    const goal = `${target.join('-')} ${kg ? 'à ' + load : 'au poids du corps'}`, more = sum(target) - sum(done.map(s => s.reps));
    if (guard.state !== 'ok' || guard.exit) return { kg: use, cut: use < kg, target, text: `${guard.state === 'ok' ? 'Sortie de protection' : use < kg ? 'On allège' : 'On garde la charge'} : ${goal}, sans hausse.`, say: ['Pas de hausse aujourd’hui : reste à l’écoute de tes sensations.'] };
    if (noRir) return { kg, target, noRir, text: `On confirme : ${goal}, RIR de la dernière série manquant.` };
    if (effort === 'hold') return { kg, target, text: `On consolide : ${goal}.` };
    return { kg, target, text: `${top ? 'On confirme' : more === 1 ? 'Une rep de plus' : 'Cap sur'} : ${goal}.` };
  }
  if (guard.state !== 'ok' || guard.exit) return { kg: use, cut: use < kg, target: null, text: `${verb} (${load}), mêmes reps.`, say: ['Pas de hausse aujourd’hui : reste à l’écoute de tes sensations.'] };
  if (noRir) return { kg, target: null, noRir, text: `Même charge (${load}), mêmes reps : RIR de la dernière série manquant.` };
  if (top || effort === 'hold') return { kg, target: null, text: `Même charge (${load}), mêmes reps : effort au-dessus de la cible.` };
  return { kg, target: null, text: `Même charge (${load}), +1 rep sur une série.` };
}

// ---------- Prochaine étape d'un exercice (choix de l'utilisateur, 31/12/2026) ----------
// Complète progressionHint() dans les cas où la progression ne suit pas son cours. La condition de hausse ne change pas.
// back : séances ratées d'affilée à une charge neuve ; pause, resume : jours entre deux séances ; cut : charge de reprise.
// Les quatre premiers seuils sont validés par l'utilisateur ; les autres sont proposés, à revoir après un bloc.
// stall, tries, block : jours et essais sans meilleur total avant un plateau, puis avant de revoir l'exercice ; rest, restMax : secondes de repos en plus ; spare : RIR au-dessus de la cible.
const MOVE_LIM = { back: 2, pause: 14, resume: 21, cut: 0.9, usual: 1.5, drop: 0.1, slow: 0.05, late: 21, over: 1, refused: 3, stall: 21, tries: 3, block: 42, rest: 15, restMax: 60, spare: 2 };
// follow : proposition suivie, notée à la 1re série validée (repos ajouté, retour en bas de fourchette) ; reset : repos du programme repris
// « tired » (hausse reportée, retirée en V153) : gardé pour relire les séances enregistrées
const MOVE_CHOICES = ['keep', 'up', 'back', 'follow', 'reset', 'ease'], MOVE_STALL = ['rest', 'low', 'light', 'review'], MOVE_CODES = ['resume', 'range', 'back', 'retry', 'ease', 'load', 'jump', 'tired', 'wide', ...MOVE_STALL];
// Conseils qui priment sur la série de plus ou de moins et sur les choix de plateau
const MOVE_FIRST = ['resume', 'pause', 'range', 'back', 'retry', 'ease', 'steady', 'tech', ...MOVE_STALL];
function cleanMove(v) {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([id, x]) => isId(id) && isObj(x) && MOVE_CHOICES.includes(x.a) && MOVE_CODES.includes(x.code)).map(([id, x]) => [id, { a: x.a, code: x.code }]));
}
// Reps possibles à la charge to pour une série qui en permettait cap à la charge kg (même formule que e1rm)
const repsAt = (kg, cap, to) => 30 * (kg * (1 + cap / 30) / to - 1);

// Place d'un exercice dans la séance : autre place à essayer quand il est bloqué. null : rien à changer ; pair : superset, à séparer d'abord
function orderStep(ex, id) {
  const i = ex.findIndex(e => e.id === id), list = ex.filter(e => e.cat !== 'postural'), at = list.findIndex(e => e.id === id);
  if (at < 0 || list.length < 2) return null;
  return { at: at + 1, to: at ? 'first' : 'last', ...((ex[i].pair || ex[i - 1]?.pair) && { pair: true }) };
}
// L'exercice est-il passé avant ou après un autre entre deux versions de la séance ? Un ajout ou un retrait ne compte pas
function movedIn(a, b, id) {
  const ids = l => l.map(e => e.id), A = ids(a), B = ids(b);
  if (!A.includes(id) || !B.includes(id)) return false;
  const before = (x, y) => x.slice(0, x.indexOf(id)).filter(v => y.includes(v)).sort().join();
  return before(A, B) !== before(B, A);
}

// rows : séances de référence, la plus récente en dernier, { date, sets, range, target, effort, move, moved } ; seen : jours où l'exercice a été fait,
// semaines allégées comprises, dans l'ordre ; rise : progressionHint() propose une hausse ; choice : choix fait pour cette séance.
// Renvoie { code, why, options } et, si l'objectif change, { kg, target, text }. null : aucune séance de référence
// La fatigue (2 signaux) ne retient pas la hausse : repartir en bas de fourchette allège la séance (choix de l'utilisateur, 01/01/2027). phase : practicePhase().key ; pause : repos du programme en secondes, absent dans un superset
// moved : l'exercice a changé de place dans la séance (depuis la séance d'avant, ou depuis la dernière pour ctx) : 3 semaines sans juger
function nextMove(rows, ctx) {
  const m = moveOf(rows, { ...ctx, choice: ctx.choice?.a === 'follow' ? undefined : ctx.choice });
  if (!m) return null;
  // Repos ajouté : gardé d'une séance à l'autre jusqu'au retour au repos du programme
  let more = 0;
  for (const t of rows) if (t.move?.code === 'rest') more = t.move.a === 'follow' ? Math.min(MOVE_LIM.restMax, more + MOVE_LIM.rest) : t.move.a === 'reset' ? 0 : more;
  if (ctx.choice?.a === 'reset' || !ctx.pause) more = 0;
  if (m.code === 'rest') more = Math.min(MOVE_LIM.restMax, more + MOVE_LIM.rest);
  else if (more) { m.why = [...m.why, `Ton repos reste allongé de ${more} s : prends-le en entier.`]; m.options = [...m.options, { a: 'reset', code: 'rest', label: 'Reprendre le repos du programme' }]; }
  if (freshOrder(rows, ctx)) m.why = [...m.why, 'Tu as changé l’ordre de la séance : laisse-toi 3 semaines avant de juger cet exercice.'];
  const last = rows.at(-1), kg = last.sets[0].kg, [lo, hi] = ctx.range;
  // Avancée dans le palier : total de la dernière séance, de n × bas à n × haut de fourchette
  const tier = last.sets.length === ctx.n && last.sets.every(s => s.kg === kg) && last.range[0] === lo && last.range[1] === hi && { kg, reps: last.sets.reduce((x, s) => x + s.reps, 0), min: ctx.n * lo, max: ctx.n * hi };
  return { ...m, ...(more && { rest: more }), ...(tier && { tier }) };
}
function freshOrder(rows, { moved, today }) {
  const t = rows.findLast(x => x.moved);
  return !!moved || (!!t && dayCount(t.date, today) < MOVE_LIM.stall);
}
// Arrêt inhabituel : jours depuis la dernière fois, comparés au rythme de l'exercice
function longGap(seen, today) {
  const gaps = seen.slice(-5).map((d, i, a) => (i ? dayCount(a[i - 1], d) : 0)).slice(1).sort((a, b) => a - b), gap = seen.length ? dayCount(seen.at(-1), today) : 0;
  return { gap, away: gap > MOVE_LIM.usual * (gaps.length ? gaps[gaps.length >> 1] : 7) };
}
function moveOf(rows, { range: [lo, hi], n, inc, rise, choice, today, seen = [], phase, pause: planned, moved }) {
  const last = rows.at(-1);
  if (!last || !last.sets.length) return null;
  const fr = v => String(Math.round(v * 100) / 100).replace('.', ','), name = v => (v ? fr(v) + ' kg' : 'poids du corps');
  const all = v => Array(n).fill(v), top = t => Math.max(...t.sets.map(s => s.kg)), tot = t => t.sets.reduce((x, s) => x + s.reps, 0), low = t => Math.min(...t.sets.map(s => s.reps));
  const same = t => t.sets.length === n && t.sets.every(s => s.kg === t.sets[0].kg), sameRange = (a, b) => a[0] === b[0] && a[1] === b[1];
  const rirs = t => { const m = /^\s*(\d)(?:\s*-\s*(\d))?\s*$/.exec(t.target); return m ? [+m[1], +(m[2] || m[1])] : [0, 5]; };
  const rir = t => t.sets.at(-1).rir, cap = t => low(t) + (rir(t) ?? rirs(t)[0]);
  const down = (v, ref) => { const x = Math.max(inc, Math.min(ref - inc, Math.floor(+(v / inc).toFixed(6)) * inc)); return +(x < ref ? x : ref).toFixed(2); };
  const kg = top(last), goal = t => t.join('-'), plural = (v, w) => `${v} ${w}${v > 1 ? 's' : ''}`;
  const out = (code, to, target, text, why, options = []) => ({ code, kg: to, target, text, why, options, ...(choice && { chosen: true }) });
  const keep = (code, label) => ({ a: 'keep', code, label });
  // Une baisse refusée ne revient pas avant quelques séances à la même charge
  const refused = code => (choice?.a === 'keep' && choice.code === code) || rows.slice(-MOVE_LIM.refused).some(t => t.move?.a === 'keep' && t.move.code === code && top(t) === kg);

  // Nouvelle fourchette plus haute que la dernière : charge estimée
  let fit = null;
  if (kg > 0 && same(last) && !sameRange(last.range, [lo, hi]) && tot(last) < n * lo) {
    const [r] = rirs(last), near = cap(last) - r >= lo - 1, to = down(kg * (1 + cap(last) / 30) / (1 + (lo + r) / 30), kg);
    fit = near ? kg : to < kg ? to : null;
  }
  const { gap, away } = longGap(seen, today), fresh = freshOrder(rows, { moved, today });
  const since = `${gap} jours depuis ta dernière séance de cet exercice : on relance la machine en douceur.`;
  if (away && gap >= MOVE_LIM.resume && !refused('resume')) {
    const to = kg ? Math.min(down(kg * MOVE_LIM.cut, kg), fit ?? kg) : 0;
    return out('resume', to, all(lo), `Bon retour : ${name(to)} · ${goal(all(lo))}.`, [since, `${to < kg ? `On descend de ${name(kg)} et on repart` : 'On repart'} en bas de fourchette. Retrouve de bonnes sensations, la progression reprend ensuite.`], [keep('resume', kg ? `Reprendre à ${name(kg)}` : 'Reprendre où j’en étais')]);
  }
  if (fit !== null && !refused('range')) {
    return out('range', fit, all(lo), `Nouveau terrain, ${lo}-${hi} reps : ${name(fit)} · ${goal(all(lo))}.`,
      [`Ta dernière séance visait ${goal(last.range)} reps : ${goal(last.sets.map(s => s.reps))} à ${name(kg)}.`, fit < kg ? 'La charge est estimée pour ce nouveau format : ce n’est pas un recul. Ajuste-la si le RIR ne correspond pas.' : 'Même charge, plus de reps : ta réserve doit suffire. À toi de le montrer.'], fit < kg ? [keep('range', `Garder ${name(kg)}`)] : []);
  }
  const stay = same(last) && sameRange(last.range, [lo, hi]) ? last.sets.map(s => s.reps) : null;
  const pause = away && gap >= MOVE_LIM.pause;
  const held = () => out('pause', kg, stay, `Bon retour : ${name(kg)} · ${stay ? goal(stay) : 'mêmes reps'}, sans hausse.`, [since, 'Ta mission : refaire ta dernière séance. La progression reprend juste après.']);
  if (!same(last)) return pause ? held() : { code: 'base', why: ['Ta dernière séance mélangeait plusieurs charges ou nombres de séries.', 'Ton défi : une séance complète à la même charge, et je te redonne un objectif précis.'], options: [] };

  // Palier en cours : séances d'affilée à la même charge et dans la même fourchette. before : la séance juste avant
  let from = rows.length - 1;
  const lowered = t => t.move?.a === 'follow' && t.move.code === 'low';
  while (from > 0 && !lowered(rows[from]) && same(rows[from - 1]) && top(rows[from - 1]) === kg && sameRange(rows[from - 1].range, last.range)) from--;
  const seg = rows.slice(from), before = from && same(rows[from - 1]) ? rows[from - 1] : null;
  // Objectif de la première séance après une hausse : bas de fourchette, moins si le cran est trop grand pour l'atteindre
  const landing = (t, to, bottom) => (top(t) > 0 ? Math.min(bottom, Math.max(1, Math.floor(repsAt(top(t), cap(t), to) - rirs(t)[0]))) : bottom);
  const missed = (t, b) => tot(t) < n * landing(b, top(t), t.range[0]);
  const risen = before && kg > top(before), old = risen && name(top(before));
  const back = () => {
    const [a, b] = before.range, r = sameRange(before.range, [lo, hi]) ? before.sets.map(s => Math.min(hi, Math.max(lo, s.reps))) : all(top(before) && low(before) >= b ? hi : lo);
    return out('back', top(before), r, `On consolide : ${old} · ${goal(r)}.`, [`${plural(seg.length, 'séance')} sous l’objectif à ${name(kg)} : un pas en arrière pour mieux repartir.`, `Montre que tu maîtrises ${old}, puis on retente ${name(kg)}.`], [keep('back', `Réessayer ${name(kg)}`)]);
  };
  const failed = risen && seg.every(t => missed(t, before));
  if (failed) {
    if (choice?.a === 'back' || (seg.length >= MOVE_LIM.back && !refused('back'))) return back();
    if (pause) return held();
    const r = all(landing(before, kg, lo));
    return out('retry', kg, r, `Deuxième manche : ${name(kg)} · ${goal(r)}.`, [seg.length < MOVE_LIM.back ? `Première séance à ${name(kg)}, sous l’objectif. C’est courant après une hausse, et une seule séance ne suffit pas pour juger.` : `Tu as choisi de réessayer ${name(kg)} : montre ce que tu vaux à cette charge.`], [{ a: 'back', code: 'retry', label: `Revenir à ${old}` }]);
  }
  // Recul : deux baisses de suite, ou baisse durable, à charge égale. Une série gardée loin de l'échec n'est pas un recul
  const best = seg.reduce((m, t, i) => (tot(t) > tot(seg[m]) ? i : m), 0), a = seg.at(-2), b = seg.at(-3), loss = +(1 - tot(last) / tot(seg[best])).toFixed(6);
  const twice = !!b && tot(last) < tot(a) && tot(a) < tot(b), easy = rir(last) > rirs(last)[1];
  const lasting = seg.length - best > 2 && dayCount(seg[best + 1].date, last.date) >= MOVE_LIM.late && loss >= MOVE_LIM.slow;
  if (kg > 0 && !easy && !fresh && ((twice && loss >= MOVE_LIM.drop) || lasting) && !refused('ease')) {
    const to = down(Math.round(+(kg * (loss >= MOVE_LIM.drop ? 0.9 : 0.95) / inc).toFixed(6)) * inc, kg);
    if (to < kg) return out('ease', to, all(lo), `On allège pour rebondir : ${name(to)} · ${goal(all(lo))}.`, [`${tot(seg[best])} puis ${tot(last)} reps au total à ${name(kg)}, soit ${Math.round(loss * 100)} % de moins : on reprend de l’élan.`, 'Soigne ton sommeil et jette un œil à ton bilan de fatigue : la progression se joue aussi là.'], [keep('ease', `Garder ${name(kg)}`)]);
  }
  if (pause) return held();
  if (twice && !easy && !rise && !fresh) return out('steady', kg, stay, `On stabilise : ${name(kg)} · ${goal(stay)}.`, ['Deux baisses de suite : pas de panique, on pose les bases.', 'Ton défi : égaler ta dernière séance avant de viser plus.']);
  // Technique dégradée à la dernière série : on refait la même chose, proprement
  if (last.sets.at(-1).tech === false) {
    const t = last.sets.map(s => Math.min(hi, s.reps));
    return out('tech', kg, t, `Objectif technique : ${name(kg)} · ${goal(t)}.`, ['La technique s’est dégradée à la dernière série la fois d’avant.', 'Ton défi : des reps propres du début à la fin. C’est ce qui débloque la suite.']);
  }
  if (rise) {
    const up = +(kg + inc).toFixed(2), r = landing(last, up, lo), label = `${name(up)}${kg ? '' : ' de lest'}`, dropped = before && top(before) > kg && top(before) <= up && rows.length > 1 && failedAt(rows, from, missed, same, top);
    const over = hi + MOVE_LIM.over, big = r < lo, done = goal(last.sets.map(s => s.reps));
    if (choice?.a === 'keep' && choice.code === 'load') return out('load', kg, all(hi), `On confirme : ${name(kg)} · ${goal(all(hi))}.`, ['Tu as choisi d’attendre avant de monter : valide encore ce palier, la hausse reste à portée.']);
    if (choice?.a !== 'up' && (big || dropped) && low(last) < over) {
      const target = repTarget(seg.map(t => t.sets), over, seg.map(t => t.effort));
      return out('jump', kg, target, `Encore quelques reps : ${goal(target)} ${kg ? 'à ' + name(kg) : 'au poids du corps'}.`, [dropped ? `${label} n’est pas passé la dernière fois : on prend de l’élan.` : `Passer de ${name(kg)} à ${name(up)}, c’est +${Math.round(100 * inc / kg)} % d’un coup : une marche haute, ça se prépare.`, `Ton défi : atteindre ${goal(all(over))} avant ${dropped ? 'de réessayer' : 'la hausse'}.`, ...(big ? ['Si ta salle a des crans plus fins, règle la hausse de charge dans « Modifier le programme ».'] : [])], [{ a: 'up', code: 'jump', label: `Monter à ${label}` }]);
    }
    return out('load', up, all(r), `Palier validé ! Place à ${label} · ${goal(all(r))}.`, [`${done} ${kg ? 'à ' + name(kg) : 'au poids du corps'} avec un effort maîtrisé : cette hausse, tu l’as méritée.`, `Ton défi du jour : ${plural(r, 'rep')} ${r > 1 ? 'propres' : 'propre'} à chaque série. Arrête-toi à ${r}, même si tu en as encore en réserve, pour garder la même charge partout.`, `Pas de ${label} dans ta salle ? Prends le cran suivant.`], [keep('load', kg ? `Rester à ${name(kg)}` : 'Rester au poids du corps')]);
  }
  // Plateau : aucun meilleur total depuis 21 jours et 3 essais, sans réserve gagnée. Un seul changement à la fois, le moins coûteux d'abord
  const ref = seg.reduce((m, t, i) => ((t.move?.a === 'follow' && t.move.code === 'rest') || t.moved ? Math.max(m, i) : m), best), stuck = dayCount(seg[best].date, last.date);
  const eased = rir(last) !== undefined && rir(seg[best]) !== undefined && rir(last) - rir(seg[best]) >= 1;
  if (!eased && !fresh && seg.length - 1 - ref >= MOVE_LIM.tries && dayCount(seg[ref].date, last.date) >= MOVE_LIM.stall) {
    const said = `Tes reps n’ont pas bougé depuis ${stuck} jours ${kg ? 'à ' + name(kg) : 'au poids du corps'}.`, near = tot(last) >= n * (hi - 1), stayOn = code => [keep(code, 'Garder mon objectif')];
    const cutTo = p => (kg ? down(Math.round(+(kg * p / inc).toFixed(6)) * inc, kg) : 0), lighter = cutTo(0.95), again = lowered(seg[0]);
    if ((stuck >= MOVE_LIM.block || again) && !refused('review')) {
      const to = cutTo(0.9);
      if (choice?.a === 'ease') return out('review', to, all(lo), `Nouveau départ : ${name(to)} · ${goal(all(lo))}.`, [said, 'Tu as choisi de repartir plus léger : soigne chaque rep et reprends de l’élan.']);
      return out('review', kg, last.sets.map(s => s.reps), `Il est temps de varier : ${name(kg)} en attendant.`, [said, 'Les petits réglages n’ont pas suffi, on change de stratégie : nouvelle variante ou nouveau départ plus léger, à toi de choisir.'], [...(to < kg ? [{ a: 'ease', code: 'review', label: `Repartir à ${name(to)}` }] : []), ...stayOn('review')]);
    }
    const added = rows.reduce((x, t) => (t.move?.code !== 'rest' ? x : t.move.a === 'follow' ? x + MOVE_LIM.rest : t.move.a === 'reset' ? 0 : x), 0), t = repTarget(seg.map(x => x.sets), hi, seg.map(x => x.effort));
    if (near && phase !== 'debutant' && planned && added < MOVE_LIM.restMax) {
      if (!refused('rest')) return out('rest', kg, t, `Nouveau réglage : +${MOVE_LIM.rest} s de repos · ${goal(t)} ${kg ? 'à ' + name(kg) : 'au poids du corps'}.`, [said, 'Tu es tout près du haut de la fourchette : récupère un peu plus et va chercher les reps qui manquent. Le chrono est déjà réglé.'], [keep('rest', 'Garder mon repos')]);
    } else if (hi > lo && (near || lighter >= kg)) {
      if (!refused('low')) return out('low', kg, all(lo), `On reprend de l’élan : ${goal(all(lo))} ${kg ? 'à ' + name(kg) : 'au poids du corps'}.`, [said, 'Même charge, moins de reps, puis tu remontes marche par marche.'], stayOn('low'));
    } else if (lighter < kg && !refused('light')) {
      return out('light', lighter, all(lo), `On allège pour repartir : ${name(lighter)} · ${goal(all(lo))}.`, [said, 'La charge est sans doute un peu lourde pour l’instant. Un petit pas en arrière, et tu reprends ta montée.'], stayOn('light'));
    }
  }
  // Grande réserve à la dernière série : +2 reps au total, jamais plus d'une par série, jamais juste après une hausse
  const want = tot(last) + 2, two = Array.from({ length: n }, (_, i) => Math.floor(want / n) + (i >= n - want % n ? 1 : 0)), plus = repTarget(seg.map(t => t.sets), hi, seg.map(t => t.effort));
  if (n > 1 && last.effort === 'up' && rir(last) >= rirs(last)[1] + MOVE_LIM.spare && !(risen && seg.length === 1) && want <= n * hi && plus.reduce((x, v) => x + v, 0) === want - 1 && two.every((v, i) => v <= last.sets[i].reps + 1)) {
    const wide = `${goal(last.sets.map(s => s.reps))} la dernière fois, RIR ${rir(last)} pour une cible de ${last.target} : tu en as sous le pied.`;
    if (choice?.code === 'wide') return out('wide', kg, plus, `Une rep de plus : ${goal(plus)} ${kg ? 'à ' + name(kg) : 'au poids du corps'}.`, [wide, 'Tu as choisi une seule rep de plus : va la chercher proprement.']);
    return out('wide', kg, two, `Deux reps de plus : ${goal(two)} ${kg ? 'à ' + name(kg) : 'au poids du corps'}.`, [wide, 'Le défi : deux reps de plus au total, une par série au maximum.'], [keep('wide', '+1 rep seulement')]);
  }
  const [r0, r1] = rirs(last), onTarget = rir(last) >= r0 && rir(last) <= r1, done = `${goal(last.sets.map(s => s.reps))} ${kg ? 'à ' + name(kg) : 'au poids du corps'} la dernière fois`;
  return { code: 'base', why: [rir(last) === undefined ? `${done}, RIR non noté pour une cible de ${last.target}.` : `${done}, RIR ${rir(last)} : ${onTarget ? 'tu es pile dans la cible.' : `la cible était de ${last.target}.`}`,
    last.effort === 'hold' ? 'L’effort a dépassé la cible : maîtrise d’abord cet objectif, la rep de plus viendra ensuite.' : a && tot(last) < tot(a) ? 'Une baisse isolée ne change pas le cap : à toi de reprendre la main.' : last.sets.every(s => s.reps >= hi) ? 'La hausse est à ta portée : il manque un RIR noté et dans la cible à la dernière série.' : 'Ton défi : aller chercher une rep de plus au total, sur la fin de l’exercice.'], options: [] };
}
// Le palier plus lourd juste avant rows[from] avait-il échoué ? (retour après une hausse ratée)
function failedAt(rows, from, missed, same, top) {
  let i = from - 1;
  const kg = top(rows[i]);
  while (i > 0 && same(rows[i - 1]) && top(rows[i - 1]) === kg) i--;
  return i > 0 && same(rows[i - 1]) && top(rows[i - 1]) < kg && rows.slice(i, from).every(t => missed(t, rows[i - 1]));
}
const dayCount = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

const aidName = v => (v ? `${String(Math.round(v * 100) / 100).replace('.', ',')} kg d’aide` : 'sans aide');
// Machine assistée : mêmes conditions que progressionHint(), un cran d'aide en moins au lieu d'un cran de charge en plus. Jamais sous 0.
// up : baisse de l'aide proposée. Protection : un cran d'aide en plus
function aidHint(sets, { range, need, inc, light, past, n, efforts = [], guard = { state: 'ok' }, stopped }) {
  const done = (sets || []).filter(s => s && s.kg >= 0 && s.reps > 0), out = (kg, target, text, more) => ({ kg, target, text, ...more });
  if (!done.length) return out(null, null, 'Première fois : bas de fourchette, note les kilos d’aide affichés par la machine.', { say: ['On prend tes repères : choisis un réglage que tu maîtrises de la première à la dernière rep.'] });
  const kg = Math.max(...done.map(s => s.kg)), more = guard.state === 'protect' && guard.cut, use = more ? kg + inc : Math.max(kg, stopped ?? 0);
  const verb = more ? `Un cran d’aide en plus (${aidName(use)})` : `Même réglage (${aidName(use)})`, calm = guard.state === 'ok' && !guard.exit;
  if (light) return out(use, null, `Semaine allégée · repère ${aidName(use)}. Ajuste l’aide au RIR cible.`, { say: ['Récupérer fait partie de l’entraînement : reste facile aujourd’hui, tu repartiras plus fort.'] });
  if (done.some(s => s.stop) || stopped !== undefined) return out(use, null, `${verb}, mêmes reps.`, { say: ['Avance à ton rythme et reste à l’écoute de tes sensations.'] });
  const effort = efforts.at(-1), same = done.length >= need && done.every(s => s.kg === kg), top = same && done.every(s => s.reps >= range[1]), ok = top && calm && effort !== 'hold' && effort !== 'soft';
  const noRir = ok && effort === 'missing';
  if (ok && !noRir) return kg ? out(Math.max(0, +(kg - inc).toFixed(2)), Array(n).fill(range[0]), `Palier validé ! Place à ${aidName(Math.max(0, +(kg - inc).toFixed(2)))} (ou le cran suivant), repars à ${range[0]} reps.`, { up: true })
    : out(0, Array(n).fill(range[1]), 'Palier validé sans aide ! Tu peux passer à l’exercice au poids du corps.', { say: ['Tu n’as plus besoin de la machine : belle progression. À toi de jouer au poids du corps.'] });
  if (!past || !same || done.length !== n) return out(use, null, `${verb}, mêmes reps${noRir ? ' : RIR de la dernière série manquant' : ''}.`, { noRir });
  const target = top ? Array(n).fill(range[1]) : repTarget(past.map(p => p.filter(s => s && s.kg >= 0 && s.reps > 0)), range[1], efforts);
  return out(use, target, `${effort === 'hold' && calm ? 'On consolide' : calm ? 'Cap sur' : 'On garde le cap'} : ${target.join('-')}, ${aidName(use)}${calm ? '' : ', sans baisse de l’aide'}${noRir ? '. RIR de la dernière série manquant' : ''}.`, { noRir, ...(!calm && { say: ['Reste à l’écoute de tes sensations.'] }) });
}
// Comme nextMove() pour une machine assistée : reprise après un arrêt, baisse d'aide ratée. Ni pourcentage ni charge estimée :
// le poids réellement soulevé n'est pas connu. rows, ctx et réponse : voir nextMove()
function aidMove(rows, { range: [lo, hi], n, inc, rise, choice, today, seen = [] }) {
  const last = rows.at(-1);
  if (!last || !last.sets.length) return null;
  const top = t => Math.max(...t.sets.map(s => s.kg)), same = t => t.sets.length === n && t.sets.every(s => s.kg === t.sets[0].kg), tot = t => t.sets.reduce((x, s) => x + s.reps, 0);
  const kg = top(last), all = v => Array(n).fill(v), picked = choice?.a !== 'follow' && choice, sameRange = last.range[0] === lo && last.range[1] === hi;
  const tier = same(last) && sameRange && { kg, aid: true, reps: tot(last), min: n * lo, max: n * hi };
  const out = (code, to, target, lead, why, options = []) => ({ code, kg: to, target, why, options, text: `${lead} ${aidName(to)} · ${target ? target.join('-') : 'mêmes reps'}.`, ...(picked && { chosen: true }), ...(tier && { tier }) });
  const keep = (code, label) => ({ a: 'keep', code, label }), refused = code => (picked?.a === 'keep' && picked.code === code) || rows.slice(-MOVE_LIM.refused).some(t => t.move?.a === 'keep' && t.move.code === code && top(t) === kg);
  const { gap, away } = longGap(seen, today), since = `${gap} jours depuis ta dernière séance de cet exercice : on relance la machine en douceur.`, stay = same(last) && sameRange ? last.sets.map(s => s.reps) : null;
  if (away && gap >= MOVE_LIM.resume && !refused('resume')) return out('resume', +(kg + inc).toFixed(2), all(lo), 'Bon retour :', [since, 'Un cran d’aide en plus et bas de fourchette : retrouve de bonnes sensations, la progression reprend ensuite.'], [keep('resume', `Reprendre ${kg ? 'avec ' : ''}${aidName(kg)}`)]);
  if (away && gap >= MOVE_LIM.pause) return out('pause', kg, stay, 'Bon retour :', [since, 'Ta mission : refaire ta dernière séance avant de baisser l’aide.']);
  let from = rows.length - 1;
  while (same(last) && from > 0 && same(rows[from - 1]) && top(rows[from - 1]) === kg) from--;
  const seg = rows.slice(from), before = same(last) && from > 0 && same(rows[from - 1]) ? rows[from - 1] : null;
  if (before && top(before) > kg && seg.every(t => tot(t) < n * t.range[0])) {
    const old = aidName(top(before));
    if (picked?.a === 'back' || (seg.length >= MOVE_LIM.back && !refused('back'))) return out('back', top(before), before.sets.map(s => Math.min(hi, Math.max(lo, s.reps))), 'On consolide :', [`${seg.length} séance${seg.length > 1 ? 's' : ''} sous la fourchette, ${aidName(kg)} : un pas en arrière pour mieux repartir.`, 'Montre que tu maîtrises ce réglage, puis on retente.'], [keep('back', `Réessayer ${kg ? 'avec ' : ''}${aidName(kg)}`)]);
    return out('retry', kg, all(lo), 'Deuxième manche :', ['Objectif pas encore atteint avec ce réglage. C’est courant, et une seule séance ne suffit pas pour juger.'], [{ a: 'back', code: 'retry', label: `Revenir à ${old}` }]);
  }
  if (rise) {
    const to = Math.max(0, +(kg - inc).toFixed(2));
    if (picked?.a === 'keep' && picked.code === 'load') return out('load', kg, all(hi), 'On confirme :', ['Tu as choisi d’attendre avant de baisser l’aide : valide encore ce palier.']);
    return out('load', to, all(lo), 'Palier validé ! Place à', ['Haut de fourchette atteint avec un effort maîtrisé : tu as mérité de baisser l’aide.', 'Sur cette machine, moins de kilos veut dire plus difficile : vise des reps propres.'], [keep('load', `Rester à ${aidName(kg)}`)]);
  }
  return { code: 'base', why: ['Sur cette machine, les kilos sont une aide : ton défi est de les faire baisser, rep après rep.'], options: [], ...(tier && { tier }) };
}

// Charge de départ estimée à partir d'une série déjà connue { kg, reps, rir } : lo reps avec START_LIM.spare en réserve, arrondi en dessous.
// Même formule que e1rm(). null : série absente ou trop longue pour une estimation. Jamais de test maximal
const START_LIM = { spare: 5, reps: 20 };
function startLoad({ kg, reps, rir }, lo, inc) {
  if (!(kg > 0 && kg <= 1000) || !isInt(reps, 1, 100) || !isInt(rir, 0, 5) || reps + rir > START_LIM.reps) return null;
  const to = Math.floor(+(e1rm(kg, reps + rir) / (1 + (lo + START_LIM.spare) / 30) / inc).toFixed(6)) * inc;
  return to > 0 ? +to.toFixed(2) : null;
}

// Part des séries menées à RIR 0 dans la semaine du lundi key, parmi les séries au RIR noté. pct null : trop peu de RIR notés.
// Séries « Arrêt » exclues ; skip(id) : durées et sauts, sans RIR
const FAIL_LIM = { noted: 0.7, max: 20 };
function failShare(logs, key, skip = () => false) {
  const sets = Object.entries(logs).filter(([k]) => k.startsWith(key + '|')).flatMap(([, l]) => Object.entries(l.ex).filter(([id]) => !skip(id)).flatMap(([, s]) => doneSets(s).filter(x => !x.stop)));
  const noted = sets.filter(s => isRir(s.rir)).length, fail = sets.filter(s => s.rir === 0).length;
  return { n: sets.length, noted, fail, pct: noted && noted >= FAIL_LIM.noted * sets.length ? Math.round(100 * fail / noted) : null };
}

// Objectif d'un exercice en durée : règle des reps appliquée aux secondes, jamais de charge ni de hausse de charge
function timeHint(done, { range, need, light, past, n, efforts, guard }) {
  if (!done.length) return { kg: 0, target: null, text: `Première fois : bas de fourchette (${range[0]} s), note ta durée.`, say: ['On prend tes repères : tiens une position propre, ce temps sera ta ligne de départ.'] };
  if (light) return { kg: 0, target: null, text: 'Semaine allégée : moins de séries, sans forcer.', say: ['Récupérer fait partie de l’entraînement : tu repartiras plus fort.'] };
  if (done.some(s => s.stop)) return { kg: 0, target: null, text: 'Mêmes durées que la dernière fois.', say: ['Avance à ton rythme et reste à l’écoute de tes sensations.'] };
  const effort = efforts[efforts.length - 1], top = done.length >= need && done.every(s => s.reps >= range[1]);
  if (past && done.length >= need && done.length === n) {
    const target = top ? Array(n).fill(range[1]) : repTarget(past.map(p => p.filter(s => s && s.kg >= 0 && s.reps > 0)), range[1], efforts);
    const goal = `${target.join('-')} s`, more = target.reduce((x, v) => x + v, 0) - done.reduce((x, v) => x + v.reps, 0);
    if (guard.state !== 'ok' || guard.exit) return { kg: 0, target, text: `${guard.exit && guard.state === 'ok' ? 'Sortie de protection' : 'On garde le cap'} : ${goal}, sans hausse.`, say: ['Pas de hausse aujourd’hui : reste à l’écoute de tes sensations.'] };
    if (top) return { kg: 0, target, text: `Palier tenu ! On confirme : ${goal}.`, say: ['Tu es en haut de la fourchette : belle maîtrise. Ton défi : garder une position impeccable jusqu’au bout.'] };
    return { kg: 0, target, text: `${effort === 'hold' ? 'On consolide' : more === 1 ? 'Une seconde de plus' : 'Cap sur'} : ${goal}.`, say: [effort === 'hold' ? 'L’effort a dépassé la cible : maîtrise d’abord ces durées.' : 'Ton défi : tenir la position propre jusqu’à la dernière seconde.'] };
  }
  if (guard.state !== 'ok' || guard.exit || top || effort === 'hold') return { kg: 0, target: null, text: 'Mêmes durées que la dernière fois.' };
  return { kg: 0, target: null, text: 'Mêmes durées, +1 s sur une série.' };
}

// ---------- Générateur de programme ----------
// lib = LIBRARY de catalogue.js. Règles validées par l'utilisateur (séances Upper/Lower, remplacements, ajout de séries).
const mainMuscle = e => Object.keys(e.muscles).find(m => e.muscles[m] === 1);
const isPoly = e => e.category === 'lourd' || e.category === 'second';

// Remplaçant de l'exercice id : used = déjà pris dans la séance, twin = exercices de la séance jumelle. null : aucun
function pickEx(id, byId, allowed, used, twin) {
  if (allowed(id) && !used.has(id)) return id;
  const e = byId[id], m = mainMuscle(e);
  const cand = [...new Set([...e.swapIds, ...Object.keys(byId)])].filter(x => x !== id && !used.has(x) && allowed(x));
  const same = cand.filter(x => mainMuscle(byId[x]) === m), kind = same.filter(x => isPoly(byId[x]) === isPoly(e));
  const fresh = kind.find(x => !twin.has(x));
  if (fresh) return fresh;
  // Il ne reste qu'un doublon : un exercice relié du même type qui travaille le muscle, sinon le doublon
  if (kind.length) return cand.find(x => !twin.has(x) && isPoly(byId[x]) === isPoly(e) && byId[x].muscles[m] >= 0.5 && (e.swapIds.includes(x) || byId[x].swapIds.includes(id))) || kind[0];
  if (same.length) return same.find(x => !twin.has(x)) || same[0];
  // Dernier recours : un exercice relié qui travaille le muscle à 0,5, sans doublon, du même type d'abord
  const link = cand.filter(x => !twin.has(x) && byId[x].muscles[m] >= 0.5 && (e.swapIds.includes(x) || byId[x].swapIds.includes(id)));
  return link.find(x => isPoly(byId[x]) === isPoly(e)) || link[0] || null;
}

function volumeOf(sessions, byId) {
  const v = {};
  for (const s of sessions) for (const x of s.ex) if (x.id) for (const [m, k] of Object.entries(byId[x.id].muscles)) v[m] = (v[m] || 0) + x.s * k;
  return v;
}

// Réponses au questionnaire ({ question: valeur, ant: [valeurs] }) → étiquettes de morphologie. Réponse absente = « Je ne sais pas »
function morphoTags(answers, M) {
  const t = new Set();
  for (const c of M.cards) for (const q of c.q) {
    const a = answers[q.id], vals = q.multi ? (Array.isArray(a) ? a : []) : [a];
    for (const [v, , tag] of q.opts) if (tag && vals.includes(v)) t.add(tag);
  }
  // Buste court : fémurs longs, sauf si le squat à vide a répondu (il l'emporte)
  if (t.delete('buste_court') && !answers.squat) t.add('femurs_longs');
  return [...t];
}

// Applique les règles de morphologie aux séances types. ex : [id, séries, id de base] ; why : règles appliquées
// rules : MORPHO.rules, ou FEMALE.rules pour la base femme. Explication seulement si la règle a changé quelque chose (Femme_valide.xlsx)
function morphoSessions(sessions, tags, M, rules = M.rules) {
  const has = c => c[0] === '!' ? !tags.includes(c.slice(1)) : tags.includes(c);
  const out = sessions.map(x => ({ ...x, ex: x.ex.map(([id, n]) => [id, n, id]) })), by = Object.fromEntries(out.map(x => [x.id, x.ex])), why = [];
  for (const rule of rules) if (rule.if.every(has)) {
    const before = JSON.stringify(out);
    for (const [op, sid, ...a] of rule.ops) {
      const l = by[sid];
      if (op === 'sub') l.forEach(x => { if (x[0] === a[0]) x[0] = a[1]; });
      else if (op === 'sets') l.forEach(x => { if (x[0] === a[0]) x[1] = a[1]; });
      else if (op === 'front') l.sort((x, y) => (x[0] !== a[0]) - (y[0] !== a[0]));
      else if (op === 'drop') l.splice(0, l.length, ...l.filter(x => x[0] !== a[0]));
      else if (op === 'insert') l.splice(a[0], 0, [a[1], a[2], a[1]]);
      else if (op === 'append') l.push([a[0], a[1], a[0]]);
      else if (op === 'before') { const i = l.findIndex(x => x[0] === a[0]); if (i >= 0 && l.some(x => x[0] === a[1])) { const [x] = l.splice(i, 1); l.splice(l.findIndex(y => y[0] === a[1]), 0, x); } }
    }
    if (JSON.stringify(out) !== before) why.push({ txt: rule.txt, tags: rule.if.filter(c => c[0] !== '!') });
  }
  return { sessions: out, why };
}

// Exercice du catalogue au format d'un programme. Fourchettes par bloc de 6 semaines, sauf fourchette fixe (reps). Consignes de morphologie ajoutées à la note
function toProgramEx(e, s, blocks, tags = []) {
  const cues = [...new Set([e.cue, ...Object.entries(e.conditionalCues || {}).filter(([t]) => tags.includes(t)).map(([, c]) => c)].filter(Boolean))];
  const key = isPoly(e) ? 'poly' : 'iso', out = { id: e.id, n: e.n, s, r: e.reps || blocks[0][key], rest: e.rest, inc: e.inc, muscles: e.muscles, joints: e.joints, patterns: e.patterns, note: cues.join(' · ') };
  if (e.category === 'lourd') out.big = true;
  if (!isPoly(e)) out.iso = true;
  if (e.category === 'postural') out.cat = 'postural';
  if (e.noFail) out.noFail = true;
  if (e.tempo) out.tempo = e.tempo;
  if (!e.reps && !out.big) out.ranges = blocks.slice(1).map((b, i) => ({ from: 6 * (i + 1) + 1, r: b[key] }));
  return JSON.parse(JSON.stringify(out));
}

// ---------- Remplacement d'un exercice (machine prise, gêne) ----------
// Remplaçants validés (swapIds) de l'exercice d'origine id, sans matériel absent, refus, antécédent ou morphologie incompatible,
// ni exercice déjà dans la séance (used). prof = { equipment, refused, tags } ; equipment absent = tout le matériel. null : hors catalogue
// unit : unité de l'exercice du programme (sinon celle du catalogue)
function variantsFor(id, used, { equipment, refused = [], tags = [] }, week, lib, unit) {
  const byId = Object.fromEntries(lib.CATALOGUE.map(e => [e.id, e])), c = byId[id];
  if (!c) return null;
  const ok = e => (!equipment || e.equipment.some(a => a.every(q => equipment.includes(q)))) && !refused.includes(e.id) && !e.incompatibleWith.some(t => tags.includes(t)) && !(e.fromWeek > week);
  // Jamais une variante d'une autre unité (reps / secondes)
  return c.swapIds.map(x => byId[x]).filter(e => e && !used.includes(e.id) && ok(e) && (e.unit || null) === ((unit === undefined ? c.unit : unit) || null));
}

// Variante c (catalogue) à la place de l'exercice orig : séries, fourchette, séries en plus (extra) et bonus de l'origine,
// sauf fourchette fixe du catalogue ; consignes selon la morphologie (tags)
function swapEx(orig, c, tags = []) {
  const x = toProgramEx(c, orig.s, [{ poly: orig.r, iso: orig.r }], tags);
  if (!c.reps) { x.r = orig.r; if (orig.ranges) x.ranges = JSON.parse(JSON.stringify(orig.ranges)); }
  if (orig.extra) x.extra = { ...orig.extra };
  if (orig.bonus) x.bonus = orig.bonus;
  if (orig.pair) x.pair = true;
  if (orig.pairRest) x.pairRest = orig.pairRest;
  return x;
}

// ---------- Rééducation du genou : exercices par niveau (KNEE_PLAN de catalogue.js, hors CATALOGUE) ----------
const planDef = (id, lib) => lib.CATALOGUE.find(e => e.id === id) || lib.KNEE_PLAN.ex.find(e => e.id === id);
const planName = (id, lib) => (planDef(id, lib) || P?.sessions.flatMap(s => s.ex).find(e => e.id === id))?.n || id;

// Format d'un programme, sans consigne de morphologie : elle n'impose ni hauteur de cale ni profondeur
function planEx(id, lib, { level, step, s }) {
  const c = planDef(id, lib);
  if (!c) return null;
  const lv = lib.KNEE_PLAN.levels[level], st = lv.steps[step] || {}, r = st.r || c.r;
  const x = toProgramEx(c, s, [{ poly: r, iso: r }]);
  delete x.ranges;
  return { ...x, r: [...r], note: [x.note, st.tip].filter(Boolean).join(' · '), ...(st.tempo && { tempo: st.tempo }), ...(isHold(id) && { unit: 's' }), ...(c.jump && { jump: true }),
    plan: true, rehab: { s, r: [...r], ...(lv.rir !== undefined && { rir: lv.rir }) } };
}

// Exercices d'un niveau dans l'ordre de présentation. seen = { id : 'ok' ou 'bad' }, tolérance constatée
function planChoices(level, lib, { tags = [], equipment, refused = [], seen = {} }) {
  const K = lib.KNEE_PLAN, order = ['seen', 'best', 'ok', 'out', 'hidden'];
  return K.levels[level].ids.map(id => {
    const c = planDef(id, lib), off = editorStatus(c, { equipment, refused }, []), bad = c.incompatibleWith.filter(t => tags.includes(t));
    const fav = tags.filter(t => K.favor[t]?.includes(id)), names = l => l.map(t => lib.MORPHO.labels[t]).join(', ');
    const [group, why] = off ? ['hidden', off === 'Exercice exclu' ? 'Exercice refusé' : off]
      : bad.length ? ['out', names(bad)] : seen[id] === 'bad' ? ['out', 'Mal toléré à la dernière séance']
      : seen[id] === 'ok' ? ['seen', 'Bien toléré jusqu\'ici'] : fav.length ? ['best', names(fav)] : ['ok', ''];
    const pro = level === 2 && id === 'legext' && 'Si retenue avec ton professionnel de santé';
    return { id, n: c.n, group, why: [why, pro].filter(Boolean).join(' · '), fav: group === 'best' ? fav.length : 0 };
  }).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || b.fav - a.fav).map(({ fav, ...x }) => x);
}

// Exercices d'une séance avec les remplacements du jour : log.swap = { id d'origine : id de la variante }. orig = id d'origine
function sessionEx(s, log, lib, tags = []) {
  const sw = (log && log.swap) || {};
  return s.ex.map(e => { const c = sw[e.id] && lib.CATALOGUE.find(x => x.id === sw[e.id]); return c ? { ...swapEx(e, c, tags), orig: e.id } : e; });
}

// Exercices du jour, seul endroit où le suivi des genoux s'applique : exercices du niveau au rang du premier exercice remplacé, puis exercices mis de côté.
// sids = kneeSids(). Le programme n'est jamais modifié
function kneeExs(s, log, rehab, lib, tags, sids) {
  const { adj, plan } = kneeDay(s.id, log, rehab, lib, sids), base = sessionEx(s, log, lib, tags);
  if (!plan) return base.map(e => rehabEx(e, adj[e.orig || e.id]));
  const { level, step, ids } = plan;
  // Étape inconnue de cette version (séance d'une version plus récente) : rien n'est posé
  const added = !lib.KNEE_PLAN.levels[level]?.steps[step] ? [] : ids.filter(id => adj[id]?.s).map(id => planEx(id, lib, { level, step, s: adj[id].s })).filter(Boolean)
    .map(e => ({ ...e, level, step, r: adj[e.id].r || e.r, rehab: adj[e.id] }));
  // Séance facultative : reconstruite en entier, s.ex peut dater d'un autre niveau que la séance commencée
  if (s.id === KNEE_SID) return added;
  const solo = ({ pair, pairRest, ...e }) => e;
  const out = s.ex.map((e, i) => !!adj[e.id]?.off || added.some(x => x.id === e.id || x.id === base[i].id)), at = Math.max(0, out.indexOf(true));
  const kept = base.map((e, i) => !out[i] && rehabEx(e.pair && out[i + 1] ? solo(e) : e, adj[s.ex[i].id]));
  return [...kept.slice(0, at), ...added, ...s.ex.filter(e => adj[e.id]?.off).map(e => rehabEx(solo(e), adj[e.id])), ...kept.slice(at)].filter(Boolean);
}

// Remplacement du jour, toujours indexé sur l'exercice d'origine du programme (A → B → C : { A: C }).
// id absent ou égal à l'origine : retour à l'exercice prévu ; swap vide retiré
function setSwap(log, origId, id) {
  const sw = { ...log.swap };
  if (id && id !== origId) sw[origId] = id; else delete sw[origId];
  if (Object.keys(sw).length) log.swap = sw; else delete log.swap;
}

// ---------- Guide de tempo ----------
// '2/1/X/0' = descente, tenue en bas, montée, tenue en haut, en secondes. X : montée sans durée imposée, puis delay secondes avant la descente suivante. Illisible : []
function tempoSteps(tempo, delay) {
  const t = /^(\d{1,2})\/(\d{1,2})\/(\d{1,2}|X)\/(\d{1,2})$/.exec(tempo) || [];
  return ['down', 'hold', 'up', 'top'].map((k, i) => (t[i + 1] === 'X' ? { k, sec: delay, fast: true } : { k, sec: +t[i + 1] })).filter(x => x.sec);
}
// Phase en cours après sec secondes. Calcul depuis le temps écoulé : juste au retour d'une autre appli
function guideAt(steps, sec) {
  const total = steps.reduce((n, x) => n + x.sec, 0);
  let end = 0;
  const x = steps.find(y => sec % total < (end += y.sec));
  return { rep: Math.floor(sec / total) + 1, k: x.k, left: Math.ceil(end - sec % total), fast: !!x.fast };
}

// ---------- Supersets ----------
// Pages de la séance : A (pair: true) et l'exercice suivant B sur une page ; A ou B à 0 série cette semaine : pages normales.
// exs = exercices du jour dans l'ordre du programme (sessionEx), n(e) = séries prévues
function pagesOf(exs, n) {
  const out = [];
  for (let i = 0; i < exs.length; i++) {
    const a = exs[i], b = exs[i + 1];
    if (a.pair && b && n(a) > 0 && n(b) > 0) { out.push([a, b]); i++; }
    else if (n(a) > 0) out.push([a]);
  }
  return out;
}

// Ordre des séries d'un superset : A1, B1, A2, B2… puis l'exercice qui a le plus de séries continue seul. [indice de l'exercice, série]
function ssOrder(nA, nB) {
  const out = [];
  for (let i = 0; i < Math.max(nA, nB); i++) { if (i < nA) out.push([0, i]); if (i < nB) out.push([1, i]); }
  return out;
}

// Pas de repos après la série i de A tant que la même série de B reste à faire (sans pause, choix de l'utilisateur)
const ssNoRest = (isA, i, nB, bSets) => isA && i < nB && !((bSets || [])[i] || {}).done;
// Repos après B : pairRest de A (réglé à l'assemblage), sinon repos de B. B garde son repos d'origine pour « Séparer »
const ssRest = (a, b) => a.pairRest || b.rest;
// ---------- Poids cible, semaine de nutrition, records, séance oubliée (30/12/2026) ----------
// Poids cible : { poids, date, from: { date, poids } }. from = poids moyen le jour du choix : départ de la ligne prévue
function cleanBodyGoal(g) {
  const kg = v => typeof v === 'number' && v > 0 && !checkWeight(v).error;
  if (!isObj(g) || !isObj(g.from) || !isDate(g.date) || !isDate(g.from.date) || g.date <= g.from.date || !kg(g.poids) || !kg(g.from.poids)) return null;
  return { poids: g.poids, date: g.date, from: { date: g.from.date, poids: g.from.poids } };
}
// Poids prévu le jour d : ligne droite, plate avant le départ et après la date visée
const goalAt = (g, d) => g.from.poids + (g.poids - g.from.poids) * Math.max(0, Math.min(1, dayDiff(g.from.date, d) / dayDiff(g.from.date, g.date)));
// kg = poids moyen au jour d. gap : écart avec la ligne ; pace : kg par semaine d'ici la date, null si elle est passée. Un calcul, jamais un conseil
function goalGap(g, kg, d) {
  const left = dayDiff(d, g.date);
  return { gap: kg - goalAt(g, d), pace: left > 0 ? (g.poids - kg) / left * 7 : null };
}

// Semaine du lundi donné : 7 jours, moyenne des seuls jours notés. target(date) : cibles du jour. mean et goal null si rien à calculer
function weekNutrition(foodLogs, monday, target) {
  const days = [...Array(7).keys()].map(i => {
    const date = addDays(monday, i), list = foodLogs[date] || [];
    return { date, noted: list.length > 0, ...(list.length && { t: dayNutrition(list), g: target(date) }) };
  });
  const noted = days.filter(d => d.noted), mean = (f, needed) => { const v = noted.map(f); return needed && !v.every(x => x > 0) ? null : v.reduce((a, x) => a + x, 0) / v.length; };
  const keys = ['kcal', 'p', 'c', 'f'], all = (key, needed) => Object.fromEntries(keys.map(k => [k, mean(d => d[key][k], needed)]));
  return { days, n: noted.length, mean: noted.length ? all('t', false) : null, goal: noted.length ? all('g', true) : {} };
}

// Records d'un exercice : charge la plus lourde, puis meilleures reps à cette charge, au premier jour où ils sont atteints.
// rows : performanceRows (séances terminées, sans échauffement). Séries interrompues exclues. null : rien à montrer
function exRecords(rows) {
  const sets = [...rows].reverse().flatMap(r => r.sets.filter(s => !s.stop && s.reps > 0).map(s => ({ kg: s.kg || 0, reps: s.reps, row: r })));
  if (!sets.length) return null;
  const kg = Math[isAid(rows[0].id) ? 'min' : 'max'](...sets.map(s => s.kg)), top = sets.filter(s => s.kg === kg), reps = Math.max(...top.map(s => s.reps));
  return { kg, first: top[0].row, reps, best: top.find(s => s.reps === reps).row };
}

// Séries d'une séance notée après coup. rows : [{ kg, reps, rir }] en texte. Ligne sans reps = série pas faite ; charge vide = celle de la série d'avant
// noLoad : saut ou durée. { error } ou { sets }
function lateSets(rows, noLoad, timed) {
  const sets = [];
  let kg = null;
  for (const r of rows) {
    if (r.kg !== '' && r.kg !== undefined) kg = Number(r.kg);
    if (r.reps === '' || r.reps === undefined) continue;
    const reps = Number(r.reps);
    if (!Number.isInteger(reps) || reps < 1 || reps > (timed ? 600 : 200)) return { error: timed ? 'secondes de 1 à 600' : 'répétitions de 1 à 200' };
    if (!noLoad && kg === null) return { error: 'charge manquante, 0 au poids du corps' };
    if (!noLoad && !(kg >= 0 && kg <= 1000)) return { error: 'charge à vérifier' };
    sets.push({ kg: noLoad ? 0 : kg, reps, done: true, ...(r.rir === 'stop' ? { stop: true } : r.rir === '4+' ? { rir: 4, rirPlus: true } : /^[0-3]$/.test(r.rir || '') ? { rir: +r.rir } : {}) });
  }
  return { sets };
}
// Séances prévues la semaine key, jamais commencées ou terminées sans aucune série : on peut encore les noter au jour day. Genou facultatif exclu (notes de douleur manquantes)
function lateSessions(db, day, today) {
  const key = trainingMonday(db, day);
  if (day > today || day < P.start || !programCalendar(db.shifts).some(w => w.m && w.end === addDays(key, 6))) return [];
  return P.sessions.filter(s => { const l = db.logs[key + '|' + s.id] || { ex: {} }; return s.id !== KNEE_SID && (!sessionStarted(l) || (l.done && !hasSets(l))); });
}

// Suite annoncée pendant le repos (choix de l'utilisateur, 30/12/2026). pages : pagesOf ; n(e) : séries prévues ; warm(e) : ses séries W ; open : exercice ouvert
// { e, w, tag } : série W · { e, i, tag } : série de la page · { page } : page suivante à finir, sinon une page passée · null : tout est fait
function nextUp(pages, n, warm, log, open) {
  const at = pages.findIndex(p => p.some(e => e.id === open)), page = pages[at];
  const first = p => ssOrder(n(p[0]), p[1] ? n(p[1]) : 0).find(([k, i]) => !((log.ex[p[k].id] || [])[i] || {}).done);
  const cur = page && first(page), tag = e => page[1] ? 'AB'[page.indexOf(e)] : '';
  if (cur) {
    // Échauffement en cours : la série W après la dernière cochée. Aucune cochée = échauffement passé
    if (!page.some(e => doneSets(log.ex[e.id]).length)) {
      const rows = page.flatMap(e => warm(e).map((x, w) => ({ e, w, on: !!log.warm?.[e.id]?.[w] }))), last = rows.map(x => x.on).lastIndexOf(true);
      if (last >= 0 && rows[last + 1]) return { e: rows[last + 1].e, w: rows[last + 1].w, tag: tag(rows[last + 1].e) };
    }
    return { e: page[cur[0]], i: cur[1], tag: tag(page[cur[0]]) };
  }
  const next = [...pages.slice(at + 1), ...pages.slice(0, Math.max(at, 0))].find(first);
  return next ? { page: next } : null;
}
// Superset de l'exercice i : a = indice de A s'il est déjà en superset (-1 sinon), cands = voisins libres (jamais de triset)
function pairInfo(ex, i) {
  const busy = j => !!(ex[j].pair || (ex[j - 1] || {}).pair);
  if (ex[i].pair) return { a: i, cands: [] };
  if ((ex[i - 1] || {}).pair) return { a: i - 1, cands: [] };
  return { a: -1, cands: [i - 1, i + 1].filter(j => ex[j] && !busy(j)) };
}
// Programme avec le superset de la séance sid qui commence à l'exercice a (rest = repos après B), ou séparé (rest null). null si invalide
function setPair(p, sid, a, rest) {
  const q = JSON.parse(JSON.stringify(p)), ex = (q.sessions.find(s => s.id === sid) || {}).ex, A = ex && ex[a];
  if (!A) return null;
  delete A.pairRest;
  if (rest == null) delete A.pair;
  else { A.pair = true; if (ex[a + 1] && rest !== ex[a + 1].rest) A.pairRest = rest; }
  return validateProgram(q,q.manual===true).length ? null : q;
}

// ---------- Progression commune (program.linked) ----------
// Réglages identiques exigés dans chaque séance : sinon la règle des reps ne donne pas d'objectif (choix de l'utilisateur)
const linkSig = e => JSON.stringify([e.s, e.r, e.ranges, e.extra, e.bonus, e.unit]);
const linkTwins = (p, id) => p.sessions.filter(s => s.ex.some(e => e.id === id));
function linkable(p, id) {
  const occ = p.sessions.flatMap(s => s.ex.filter(e => e.id === id && !e.separate));
  return occ.length >= 2 && occ.every(e => linkSig(e) === linkSig(occ[0]));
}
// Retire les exercices qui ne sont plus liables (après un remplacement « Toujours »). Modifie p
function cleanLinked(p) {
  if (!Array.isArray(p.linked)) return p;
  p.linked = p.linked.filter(id => linkable(p, id));
  if (!p.linked.length) delete p.linked;
  return p;
}

// ---------- Écran « Modifier le programme » (brouillon, validé à l'enregistrement) ----------
// Fourchette modifiable : fixe, ni exercice lourd (bigR du mésocycle) ni fourchettes par semaine (ranges)
const fixedRange = e => !e.big && !e.ranges;
// Bornes de saisie de l'écran (pas des règles d'entraînement) : message, ou null si la valeur passe. 'r' = [min, max]
const EDIT_LIM = { s: [1, 10, 'Séries : de 1 à 10.'], rest: [10, 600, 'Repos : de 10 à 600 secondes.'], reps: [1, 100, 'Reps : de 1 à 100.'], secs: [5, 600, 'Secondes : de 5 à 600.'], inc: [0.25, 20, 'Hausse de charge : de 0,25 à 20 kg, par quart de kilo.'], wr: [1, 30, 'Reps d\'échauffement : de 1 à 30.'], wp: [10, 95, 'Charge d\'échauffement : de 10 à 95 %.'], wt: [0, 600, 'Repos d\'échauffement : de 0 à 600 secondes.'] };
function editCheck(k, v, sec) {
  if (k === 'r') return v[0] > v[1] ? `${sec ? 'Secondes' : 'Reps'} : le minimum doit être inférieur ou égal au maximum.` : null;
  const [lo, hi, msg] = EDIT_LIM[k === 'r0' || k === 'r1' ? (sec ? 'secs' : 'reps') : k];
  return Number.isInteger(k === 'inc' ? v * 4 : v) && v >= lo && v <= hi ? null : msg;
}
// Brouillon avec l'exercice i de la séance sid modifié. ch = { s, r, rest, warm } ; warm null = calcul automatique.
// Exercice lié (linked) : séries, fourchette et hausse de charge (inc) changent dans toutes ses séances, repos et échauffement dans celle-ci seulement. extra gardé
function editEx(p, sid, i, ch) {
  const q = JSON.parse(JSON.stringify(p)), e = q.sessions.find(s => s.id === sid).ex[i];
  const all = !e.separate && (q.linked || []).includes(e.id) ? q.sessions.flatMap(s => s.ex.filter(x => x.id === e.id && !x.separate)) : [e];
  for (const x of all) {
    if ('s' in ch) x.s = ch.s;
    if ('inc' in ch) x.inc = ch.inc;
    if ('r' in ch && fixedRange(x)) x.r = [...ch.r];
  }
  if ('rest' in ch) e.rest = ch.rest;
  if ('warm' in ch) { if (ch.warm === null) delete e.warm; else e.warm = ch.warm.map(w => ({ ...w })); }
  return q;
}
// Déplace l'exercice i de la séance sid de d (-1 ou +1). Un superset touché (i ou sa destination) est d'abord séparé par setPair,
// B retrouve son repos. Renvoie { p, split : noms des supersets séparés } ou null (hors limites, ou séparation refusée)
function moveEx(p, sid, i, d) {
  const n = (p.sessions.find(s => s.id === sid) || { ex: [] }).ex, j = i + d;
  if (!n[i] || !n[j]) return null;
  let q = p;
  const split = [];
  for (const a of [...new Set([i, j].map(k => pairInfo(n, k).a).filter(a => a >= 0))]) {
    split.push(`${n[a].n} + ${n[a + 1].n}`);
    q = setPair(q, sid, a, null);
    if (!q) return null;
  }
  if (q === p) q = JSON.parse(JSON.stringify(p));
  const ex = q.sessions.find(s => s.id === sid).ex;
  [ex[i], ex[j]] = [ex[j], ex[i]];
  return { p: q, split };
}

// Alerte « mets-toi en place » à 10 s de la fin du repos, une fois (de nouveau après +30 s) ; jamais pour un repos de 10 s ou moins
const restWarn = (left, total, warned) => !warned && total > 10 && left > 0 && left <= 10;
// ±30 s. −30 s rattrape une série validée en retard : durée totale inchangée, la ligne avance comme si le repos était parti plus tôt ;
// 30 s ou moins restantes : repos fini. +30 s allonge aussi la durée totale
function shiftRest(r, sec) {
  if (r.pausedMs) r.pausedMs = Math.max(0, r.pausedMs + sec * 1000); else r.end += sec * 1000;
  if (sec > 0) { r.total += sec; r.warned = false; }
  return r;
}

// Remplacements du jour : { id d'origine : id de la variante }, jamais un exercice par lui-même
function cleanSwap(v) {
  const out = {};
  for (const [id, x] of Object.entries(isObj(v) ? v : {})) if (isId(id) && isId(x) && x !== id) out[id] = x;
  return out;
}

// Renvoie { program, low, short, why } : low = muscles sous leur base [{ m, v, base }] ; short = muscles prioritaires sous le haut de leur fourchette [{ m, v, high }] ;
// why = ce qui change [{ txt, tags }]. program null si aucune séance n'est possible. tags : étiquettes de morphologie et d'antécédents (morphoTags) ;
// prios : muscles prioritaires, dans l'ordre (2 au plus, règles MORPHO.priority)
// sexe 'f' : base femme (lib.FEMALE) — séances, base de volume, règles de morphologie, ordre, consigne genou, exercices suivis
function generateProgram({ equipment, refused = [], start, tags = [], prios = [], sexe }, lib) {
  const Q = lib.MORPHO.priority, F = sexe === 'f' ? lib.FEMALE : null, VB = F ? { ...lib.VOLUME_BASE, ...F.base } : lib.VOLUME_BASE;
  prios = prios.filter(m => Object.hasOwn(Q.high, m)).slice(0, Q.max);
  tags = [...new Set([...tags, ...prios.filter(m => Q.tag[m]).map(m => Q.tag[m])])];
  const byId = Object.fromEntries(lib.CATALOGUE.map(e => [e.id, e]));
  const banned = id => byId[id].incompatibleWith.some(t => tags.includes(t));
  const allowed = id => byId[id].equipment.some(a => a.every(q => equipment.includes(q))) && !refused.includes(id) && !(byId[id].fromWeek > 1) && !banned(id);
  const { sessions: base, why } = morphoSessions(F ? F.sessions : lib.UPPER_LOWER.sessions, tags, lib.MORPHO, F ? F.rules : lib.MORPHO.rules), built = [];
  for (const s of base) {
    const prev = built.find(b => b.pair === s.pair), other = base.find(o => o.pair === s.pair && o.id !== s.id);
    const twin = new Set(prev ? prev.ex.map(x => x.id) : other.ex.map(([id]) => id).filter(allowed)), used = new Set();
    const ex = s.ex.map(([id, n, from], i) => {
      const later = s.ex.slice(i + 1).map(([x]) => x).filter(allowed), got = pickEx(id, byId, allowed, new Set([...used, ...later]), twin);
      used.add(got);
      if (got !== id && banned(id)) why.push({ txt: `${byId[id].n} remplacé par ${got ? byId[got].n : 'rien'}`, tags: byId[id].incompatibleWith.filter(t => tags.includes(t)) });
      return { id: got, from, s: n };
    });
    built.push({ ...s, ex });
  }
  // Muscle sous sa base : +1 série sur un exercice qui le vise en premier (4 par exercice, 22 par séance)
  for (const [m, base] of Object.entries(VB)) while ((volumeOf(built, byId)[m] || 0) < base) {
    const list = built.filter(s => s.ex.reduce((t, x) => t + x.s, 0) < 22).flatMap(s => s.ex).filter(x => x.id && mainMuscle(byId[x.id]) === m && x.s < 4);
    if (!list.length) break;
    list.reduce((a, x) => x.s < a.s ? x : a).s++;
  }
  const vol = volumeOf(built, byId), low = Object.entries(VB).map(([m, base]) => ({ m, v: vol[m] || 0, base })).filter(x => x.v < x.base);
  // Muscles prioritaires : haut de la fourchette, par +1 série puis un exercice ciblé (remplaçants du catalogue si besoin)
  for (const s of built) s.ex = s.ex.filter(x => x.id);
  const total = s => s.ex.reduce((t, x) => t + x.s, 0), short = [], high = { ...Q.high };
  if (Q.both.muscles.every(m => prios.includes(m))) for (const m of Q.both.muscles) high[m] = Q.both.high;
  for (const m of prios) {
    const before = vol[m] || 0, add = [];
    while ((volumeOf(built, byId)[m] || 0) < high[m]) {
      const list = built.filter(s => total(s) < Q.maxSession).flatMap(s => s.ex).filter(x => mainMuscle(byId[x.id]) === m && x.s < Q.maxEx);
      if (list.length) { list.reduce((a, x) => x.s < a.s ? x : a).s++; continue; }
      const here = new Set(built.flatMap(s => s.ex.map(x => x.id))), tg = Q.targets[m], iso = e => !isPoly(e);
      const rest = lib.CATALOGUE.filter(e => mainMuscle(e) === m).map((e, i) => [e, i]).sort(([a, i], [b, j]) => (!iso(a) - !iso(b)) || (!a.recommendedFor.some(t => tags.includes(t)) - !b.recommendedFor.some(t => tags.includes(t))) || i - j).map(([e]) => e.id);
      const cand = [...new Set([...(tg ? [tg, ...byId[tg].swapIds] : []), ...rest])].find(x => mainMuscle(byId[x]) === m && allowed(x) && !here.has(x));
      const ses = built.filter(s => s.id.startsWith('upper') === Q.upper.includes(m) && total(s) <= Q.maxSession - 2).map((s, i) => [s, i]).sort(([a, i], [b, j]) => total(a) - total(b) || i - j)[0];
      if (!cand || !ses) break;
      ses[0].ex.push({ id: cand, from: cand, s: 2 }); add.push(byId[cand].n);
    }
    const v = volumeOf(built, byId)[m] || 0;
    if (v < high[m]) short.push({ m, v, high: high[m] });
    why.push({ txt: `${MUSCLES[m]} : ${String(v).replace('.', ',')} séries par semaine au lieu de ${String(before).replace('.', ',')}${add.length ? `, avec ${add.join(', ')}` : ''}. Ses exercices passent en premier`, tags: ['prio'] });
  }
  // Ordre : exercices imposés en tête par la morphologie, puis ceux des muscles prioritaires
  const pin = new Set(Object.entries(Q.pinned).filter(([t]) => tags.includes(t)).flatMap(([, ids]) => ids));
  const rank = x => pin.has(x.id) ? 0 : 1 + (prios.includes(mainMuscle(byId[x.id])) ? prios.indexOf(mainMuscle(byId[x.id])) : prios.length);
  if (prios.length) for (const s of built) s.ex.sort((a, b) => rank(a) - rank(b));
  // Bloc 4 : +1 série sur leurs exercices, tant que la séance reste sous le plafond
  for (const s of built) { let room = Q.maxSession - total(s); for (const x of s.ex) if (prios.includes(mainMuscle(byId[x.id])) && room > 0) { x.extra = true; room--; } }
  // Premier muscle du bas du corps : séances du bas en début de semaine
  // Base femme : bas du corps en premier, sauf muscle du haut en priorité 1
  const lowerFirst = !F && prios.length && !Q.upper.includes(prios[0]), upperFirst = F && prios.length && Q.upper.includes(prios[0]);
  const order = F && (upperFirst ? F.upperFirst : F.sessions.map(s => s.id));
  if (lowerFirst) why.push({ txt: 'Séances du bas du corps en 1re et 3e position', tags: ['prio'] });
  if (upperFirst) why.push({ txt: 'Séances du haut du corps en 1re et 3e position', tags: ['prio'] });
  // Sans jour de la semaine (choix de l'utilisateur) : dow du catalogue ne sert qu'à l'ordre
  const sessions = built.map(({ id, dow, name, focus, ex }) => {
    const d = F ? order.indexOf(id) : lowerFirst ? Q.lowerFirst[id] : dow;
    return { id, dow: d, name: name.split(' — ').pop(), focus, ex: ex.map(x => {
      const e = toProgramEx(byId[x.id], x.s, lib.BLOCKS, tags), mine = prios.includes(mainMuscle(byId[x.id]));
      if (F && F.cue.ids.includes(e.id)) e.note = [e.note, F.cue.t].filter(Boolean).join(' · ');
      if (mine && e.iso) e.rest = Math.min(e.rest, Q.isoRest);
      if (x.extra) e.extra = { from: Q.block4.from, to: Q.block4.to, s: Q.block4.s };
      return e;
    }) };
  }).filter(s => s.ex.length).sort((a, b) => a.dow - b.dow);
  for (const s of sessions) delete s.dow;
  if (!sessions.length) return { program: null, low, short, why };
  // Objectifs de charge : l'exercice de base, ou celui qui le remplace ; retiré par la morphologie : plus d'objectif
  const keyLifts = [...new Set((F ? F.keyLifts : lib.UPPER_LOWER.keyLifts).map(k => (built.flatMap(s => s.ex).find(x => x.from === k) || {}).id).filter(Boolean))];
  const ids = sessions.map(x => x.id), advice = [{ t: SPACING }, ...lib.MORPHO.advice.filter(a => tags.includes(a.tag)).map(({ t, s: on }) => on ? { t, s: on.filter(x => ids.includes(x)) } : { t }).filter(a => !a.s || a.s.length)];
  const mesos = standardMesos(lib.BLOCKS);
  return { program: { format: 'suivi-muscu-programme', version: 1, generated: true, name: lib.UPPER_LOWER.name, start, weeks: 6 * lib.BLOCKS.length, rirLight: '3', keyLifts, mesos, sessions, advice }, low, short, why };
}
// Espacement du tableau validé des séances Upper/Lower (Seances_Upper_Lower_valide.xlsx)
const SPACING = 'Laisse 72 h entre deux séances du même type (Upper ou Lower).';
// Programme créé dans l'appli avant le 28/11/2026 : retire les jours (« Lundi — Upper A » → « Upper A »), ordre et identifiants gardés
function undated(p) {
  if (!p || !p.generated || p.customDays === true || !p.sessions.some(s => s.dow !== undefined)) return p;
  const advice = (p.advice || []).some(a => a.t === SPACING) ? p.advice : [{ t: SPACING }, ...(p.advice || [])];
  return { ...p, advice, sessions: p.sessions.map(({ dow, ...s }) => ({ ...s, name: s.name.split(' — ').pop() })) };
}

// Repos après une série W, selon le pourcentage de la charge de travail (barème fourni par l'utilisateur)
function warmRest(pct, heavy) { return pct <= 0.55 ? 45 : pct <= 0.75 ? 60 : heavy ? 120 : 90; }

// Séries d'échauffement W (PRD) de l'exercice idx. list = exercices de la séance, dans l'ordre
const WARM_HEAVY = [['10', 0.4], ['6', 0.65], ['3', 0.85]], WARM_SECOND = [['10', 0.5], ['5', 0.75]], WARM_ISO = [['10-12', 0.5]];
function warmupFor(list, idx, log) {
  const e = list[idx];
  if (e.unit === 's' || e.jump || isAid(e.id)) return []; // un pourcentage de l'aide n'a pas de sens
  if (log?.warmPlan?.[e.id]) return log.warmPlan[e.id];
  // Liste perso (écran Modifier le programme) : remplace le calcul, [] = aucune série W
  if (Array.isArray(e.warm)) return e.warm.map(x => ({ reps: String(x.reps), pct: x.pct, rest: x.rest }));
  if (e.cat === 'postural') return [];
  let sets = e.big ? WARM_HEAVY : WARM_SECOND;
  if (e.iso && !e.big) {
    // Muscle chaud : déjà travaillé plus tôt dans la séance, en principal ou en secondaire
    const top = Math.max(...Object.values(e.muscles)), hot = m => list.slice(0, idx).some(x => m in x.muscles);
    sets = Object.keys(e.muscles).filter(m => e.muscles[m] === top).every(hot) ? [] : WARM_ISO;
  }
  return sets.map(([reps, pct]) => ({ reps, pct, rest: warmRest(pct, !!e.big) }));
}

// Charge d'une série W, au plus proche palier. null : charge inconnue, poids du corps ou arrondi à 0
function warmKg(kg, pct, inc) {
  if (!(kg > 0)) return null;
  return Math.round((Math.round(+(kg * pct / inc).toFixed(6)) * inc) * 100) / 100 || null;
}

function e1rm(kg, reps) { return kg * (1 + reps / 30); }

// Meilleure série faite : 1RM estimé le plus haut, puis le plus de répétitions (poids du corps)
function topSet(sets) {
  const [s]=doneSets(sets).map(trainingSet).sort((a,b)=>e1rm(b.kg,b.reps)-e1rm(a.kg,a.reps) || b.reps-a.reps);
  return {kg:s.kg,reps:s.reps};
}

// Bas de la carte exercice : volume (kg x reps) et meilleur e1RM des séries faites
function setStats(sets, unit) {
  if (unit === 's') return { volume: 0, best: 0 };
  const ok = doneSets(sets).filter(s => s.kg >= 0 && s.reps > 0);
  return { volume: ok.reduce((t, s) => t + s.kg * s.reps, 0), best: ok.length ? Math.max(...ok.map(s => e1rm(s.kg, s.reps))) : 0 };
}
// Fin de séance : poids total soulevé (somme des volumes des exercices, séries prévues seulement)
function sessionTonnage(exs, log, nOf) { return exs.reduce((t, e) => t + (isAid(e.id) ? 0 : 1) * setStats((log.ex[e.id] || []).slice(0, nOf(e)), e.unit).volume, 0); }
// Comparaison ludique : objet le plus lourd dépassé (nombre entier), plus l'objet le plus proche du reste si celui-ci fait 10 % du total ou plus. Poids moyens, ordres de grandeur
const FIN_OBJ = [[20000, '🚛', 'semi-remorque', 'semi-remorques'], [15000, '🚒', 'camion de pompiers', 'camions de pompiers'], [12000, '🚌', 'bus', 'bus'], [10000, '🚜', 'tracteur', 'tracteurs'], [8000, '🦖', 'T. rex', 'T. rex'], [7000, '🦣', 'mammouth', 'mammouths'], [6000, '🐘', 'éléphant', 'éléphants'], [5000, '🐋', 'orque', 'orques'], [2500, '🚐', 'fourgon', 'fourgons'], [1200, '🚗', 'voiture', 'voitures'], [900, '🦬', 'bison', 'bisons'], [250, '🎹', 'piano', 'pianos'], [200, '🏍️', 'moto', 'motos'], [70, '🧊', 'frigo', 'frigos']];
function weightCompare(kg) {
  const o = FIN_OBJ.find(x => kg >= x[0]);
  if (!o) return null;
  const n = Math.floor(kg / o[0]), rest = kg - n * o[0];
  const part = (x, k) => ({ icon: x[1], n: k, label: k >= 2 ? x[3] : x[2] });
  if (rest < kg * 0.1) return [part(o, n)];
  const r = FIN_OBJ.reduce((a, x) => Math.abs(x[0] - rest) < Math.abs(a[0] - rest) ? x : a);
  // Reste plus proche du même objet : un de plus plutôt que « 1 voiture + 1 voiture »
  return r === o ? [part(o, n + 1)] : [part(o, n), part(r, 1)];
}

// Méthode US Navy. Femme : la formule utilise aussi le tour de hanches.
function navyBodyFat(sex, waist, neck, height, hips) {
  if (!height || !(waist > 0) || !(neck > 0)) return null;
  if (sex === 'f') {
    if (!(waist + hips - neck > 0) || !hips) return null;
    return 495 / (1.29579 - 0.35004 * Math.log10(waist + hips - neck) + 0.221 * Math.log10(height)) - 450;
  }
  if (!(waist > neck)) return null;
  return 495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(height)) - 450;
}

const MESURES = ['poids', 'poitrine', 'taille', 'hanches', 'cuisse', 'bras', 'cou'];

// Poids saisi à l'accueil : vide accepté. 30 à 300 kg : garde-fou contre les fautes de frappe (choix de l'utilisateur, 28/11/2026)
function checkWeight(v) {
  if (v === '' || v == null) return { kg: null };
  const kg = +v;
  return kg >= 30 && kg <= 300 ? { kg } : { error: 'Indique ton poids en kg (entre 30 et 300), ou laisse vide.' };
}

// ---------- Corps : courbes et saisies de db.mesures ----------
// Une valeur par jour, de la plus ancienne à la plus récente. k : clé de MESURES, ou 'gras' (estimée si taille et cou notés le même jour)
function bodyRows(mesures, k, profile) {
  const days = {};
  for (const m of mesures) {
    const v = k === 'gras' ? navyBodyFat(profile.sexe, m.taille, m.cou, profile.taille, m.hanches) : m[k];
    if (v > 0) days[m.date] = v;
  }
  return Object.keys(days).sort().map(date => ({ date, v: days[date] }));
}
// Chaque pesée devient la moyenne des 7 jours qui finissent ce jour-là. Une par jour : les 7 dernières lignes suffisent
const weekMeans = rows => rows.map((r, i) => {
  const near = rows.slice(Math.max(0, i - 6), i + 1).filter(x => dayDiff(x.date, r.date) < 7);
  return { date: r.date, v: near.reduce((s, x) => s + x.v, 0) / near.length };
});
// Poids affiché et poids du calcul des calories (choix de l'utilisateur, 30/12/2026) : moyenne des 7 jours jusqu'à la dernière pesée, null sans pesée
function bodyWeight(mesures) {
  const last = weekMeans(bodyRows(mesures, 'poids').slice(-7)).pop();
  return last ? Math.round(last.v * 10) / 10 : null;
}
// Moyenne des 7 jours finissant à date moins celle des 7 jours d'avant, à 0,1 kg près (choix de l'utilisateur, 30/12/2026). null : une des deux semaines sans pesée
function weekChange(mesures, date) {
  const rows = bodyRows(mesures, 'poids'), mean = from => {
    const r = rows.filter(x => { const d = dayDiff(x.date, date); return d >= from && d < from + 7; });
    return r.length ? r.reduce((s, x) => s + x.v, 0) / r.length : null;
  }, now = mean(0), before = mean(7);
  return now === null || before === null ? null : Math.round((now - before) * 10) / 10;
}
// Une ligne par jour : la nouvelle valeur remplace, les autres mesures du jour restent. old : saisie corrigée, retirée d'abord
function putMeasure(mesures, m, old) {
  const rest = mesures.filter(x => x !== old);
  return [...rest.filter(x => x.date !== m.date), Object.assign({}, ...rest.filter(x => x.date === m.date), m)].sort((x, y) => x.date.localeCompare(y.date));
}
// Message d'une balance Fitdays / Icomon (20 octets) → { kg, done }, done : poids figé sur son écran. null pour tout autre message,
// dont les pesées qu'elle garde en mémoire : elles peuvent être celles d'une autre personne
function scaleFrame(b) {
  if (b.length !== 20 || b[0] !== 0xAC || b[1] !== 0x27 || b[18] !== 0xD5) return null;
  if ((b.slice(2, 19).reduce((s, x) => s + x, 0) & 31) !== (b[19] & 31)) return null;
  return { kg: ((b[3] << 16 | b[4] << 8 | b[5]) & 0x3FFFF) / 1000, done: b[2] >= 0x80 };
}
function checkMeasure(m, today) {
  if (!isDate(m.date)) return 'Indique la date.';
  if (m.date > today) return 'Cette date est dans le futur.';
  const keys = MESURES.filter(k => k in m);
  if (!keys.length) return 'Saisis au moins une mesure.';
  if (!keys.every(k => m[k] > 0)) return 'Une mesure doit être supérieure à 0.';
  return checkWeight(m.poids).error || '';
}

// Prénoms autorisés : empreintes SHA-256 du prénom normalisé, jamais les prénoms en clair (dépôt public).
// shortcut: simple filtre côté téléphone, contournable ; un vrai contrôle demanderait un serveur
const NAME_HASHES = ['731e6ea6f00420135a8021bf75043ee998dca404c86d4898ec6aa35200319160', '2ede0f23715e8fd593020780b43b4708699078d55c97db93b3a974202b282a58', '06b9a6eacd7a77b9361123fd19776455eb16b9c83426a1abbf514a414792b73f'];
// Sans accents, sans majuscules, sans espaces autour
const normName = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
async function nameOk(s, hashes = NAME_HASHES) {
  const n = normName(s);
  if (!n) return false;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(n));
  return hashes.includes([...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''));
}

// RIR réel d'une série (champ "rir", facultatif) : 0 à 5, 5 = « 5 ou plus ». stop: true = série arrêtée exprès (douleur, crampe), sans RIR
const isRir = v => isInt(v, 0, 5);
// La série complète reste dans le journal. Pour les objectifs, comparer au point d'arrêt habituel.
function trainingSet(s) {
  if (!s.calibration) return s;
  const {calibration, ...work} = s;
  return {...work, reps:calibration.mark, rir:Math.min(5,s.reps-calibration.mark)};
}

function lastCalibration(logs, id) {
  let last;
  for (const [k,log] of Object.entries(logs)) {
    const s = doneSets(log.ex[id]).findLast(x=>x.calibration);
    if (!s) continue;
    const date=calendarDate(log) || k.slice(0,10), time=log.start || 0;
    if (!last || date>last.date || (date===last.date && time>=last.time))
      last={date,time,guess:s.calibration.guess,extra:s.reps-s.calibration.mark};
  }
  return last;
}

// Garde la série, sans son RIR ou son arrêt s'ils ne sont pas valides
function cleanSet(s) {
  if (!isObj(s)) return {};
  const { rir, stop, calibration:c, rirUnknown, rirPlus, why, tech, ...others } = s, rest = tech === false && stop !== true ? { ...others, tech } : others;
  if (stop === true) return { ...rest, stop, ...(typeof why === 'string' && Object.hasOwn(STOP_WHY, why) && { why }) };
  if (!isRir(rir)) return rirUnknown===true ? {...rest,rirUnknown} : rest;
  if (rir===4 && rirPlus===true) return {...rest,rir,rirPlus};
  if (rir===0 && s.done===true && isObj(c) && Number.isSafeInteger(s.reps) &&
      isInt(c.mark,1,s.reps) && isInt(c.guess,0,Number.MAX_SAFE_INTEGER))
    return {...rest,rir,calibration:{mark:c.mark,guess:c.guess}};
  return {...rest,rir};
}

// Zones suivies du profil : { id, label, tags }, tags parmi TAGS
function cleanZones(v) {
  const out = [];
  for (const z of Array.isArray(v) ? v : []) {
    if (!isObj(z) || !isId(z.id) || !isText(z.label) || !Array.isArray(z.tags) || out.some(o => o.id === z.id)) continue;
    const tags = Object.keys(TAGS).filter(t => z.tags.includes(t));
    if (tags.length) out.push({ id: z.id, label: z.label.trim().slice(0, 30), tags });
  }
  return out;
}

// Liste d'identifiants (matériel, exercices refusés)
const cleanIds = v => [...new Set(v.filter(isId))];

// Exercices sortis du programme : { id: { n, muscles } }
function cleanOldEx(v) {
  const out = {};
  for (const [id, e] of Object.entries(isObj(v) ? v : {})) if (isId(id) && isObj(e) && isText(e.n)) out[id] = { n: e.n, muscles: Object.fromEntries(Object.entries(isObj(e.muscles) ? e.muscles : {}).filter(([m, k]) => Object.hasOwn(MUSCLES, m) && typeof k === 'number' && k > 0 && k <= 1)) };
  return out;
}

// Check-in d'une séance : { zone: 0 rien, 1 gêne, 2 douleur } ; zone sans réponse : absente
function cleanDecisions(value) {
  const out = {};
  for (const [id, entry] of Object.entries(isObj(value) ? value : {})) {
    if (!isId(id) || !isObj(entry)) continue;
    out[id] = {};
    for (const field of ['session','goal','warning','advice','joints','state','reason']) {
      if (typeof entry[field] === 'string') out[id][field] = entry[field];
    }
  }
  return out;
}

function cleanCheckin(v) {
  const out = {};
  for (const [id, n] of Object.entries(isObj(v) ? v : {})) if (isId(id) && isInt(n, 0, 2)) out[id] = n;
  return out;
}

// Séries W cochées d'une séance : { exercice: [true, false…] }
function cleanWarm(w) {
  const out = {};
  for (const [id, a] of Object.entries(isObj(w) ? w : {})) if (isId(id) && Array.isArray(a)) out[id] = Array.from(a.slice(0, 6), v => v === true);
  return out;
}

function cleanWarmPlan(plan) {
  const out = {};
  for (const [id, rows] of Object.entries(isObj(plan) ? plan : {})) {
    if (!isId(id) || !Array.isArray(rows) || rows.length > 6) continue;
    // La série automatique d’isolation peut conserver sa fourchette après un ajout.
    if (rows.every(x => isObj(x) && typeof x.reps==='string' && isWarm({...x,reps:x.reps==='10-12'?10:Number(x.reps)})))
      out[id]=rows.map(x=>({reps:x.reps==='10-12'?'10-12':String(Number(x.reps)),pct:x.pct,rest:x.rest}));
  }
  return out;
}

// Réponses au questionnaire de morphologie : mots courts seulement (les valeurs inconnues sont ignorées par morphoTags)
const isWord = v => typeof v === 'string' && /^[a-z_]{1,20}$/.test(v);
function cleanMorpho(m) {
  const out = {};
  for (const [k, v] of Object.entries(m)) if (isWord(k) && (isWord(v) || (Array.isArray(v) && v.length <= 10 && v.every(isWord)))) out[k] = Array.isArray(v) ? [...new Set(v)] : v;
  return out;
}

// Programme importé (fichier) : textes trop longs refusés. Jamais dans migrate() : un programme déjà enregistré resterait illisible.
// À appeler sur un programme déjà validé par validateProgram().
function programTooLong(p) {
  const err = [], max = (o, k, n, w) => { if (typeof o[k] === 'string' && o[k].length > n) err.push(`${w} : "${k}" fait plus de ${n} caractères.`); };
  max(p, 'name', 80, 'Programme');
  p.sessions.forEach((s, i) => {
    const where = `Séance ${i + 1}`;
    max(s, 'name', 80, where); max(s, 'focus', 120, where);
    s.ex.forEach((e, j) => { const w = `${where}, exercice ${j + 1}`; max(e, 'n', 80, w); max(e, 'note', 1000, w); max(e, 'tempo', 20, w); });
  });
  return err;
}

// Notes perso par exercice : { id: texte }, 300 caractères au plus, notes vides retirées
function cleanNotes(n) {
  const out = {};
  for (const [id, t] of Object.entries(isObj(n) ? n : {})) if (isId(id) && typeof t === 'string' && t.trim()) out[id] = t.slice(0, 300);
  return out;
}

// ---------- Nutrition ----------
// Aliments de base : table Ciqual 2025 (Anses, CC-BY 4.0) de ciqual.js, chargé avant ce fichier. Même format que cleanFood().
// Identifiant ciqual_<code Ciqual>, jamais changé : le journal et les recettes s'y réfèrent.
// Valeurs en plus des macros (06/12/2026), facultatives : absentes = inconnues, jamais 0. su sucres, fi fibres, ag acides gras saturés, sel
const EXTRA = ['su', 'fi', 'ag', 'sel'];
const EXTRA_LABELS = { su: 'Sucres', fi: 'Fibres', ag: 'Graisses saturées', sel: 'Sel' };
// Repères adulte choisis par l'utilisateur le 06/12/2026 : Anses (sucres totaux 100 g max, fibres 30 g dont 25 g au moins,
// AGS 12 % de l'énergie au plus) et OMS (sel 5 g max). AGS en grammes : kcal x 12 % / 9 kcal par gramme de lipides (UE 1169/2011)
function nutriRefs(kcal) {
  const base = kcal > 0 ? kcal : 2000;
  return { kcal: base, assumed: !(kcal > 0), su: { max: 100 }, fi: { goal: 30, min: 25 }, ag: { max: Math.round(base * 0.12 / 9) }, sel: { max: 5 } };
}
const ciqualFoods = rows => Object.fromEntries(rows.map(([code, name, kcal, p, c, f, ...ex]) => {
  const food = { id: 'ciqual_' + code, name, kcal, p, c, f };
  EXTRA.forEach((k, i) => { if (typeof ex[i] === 'number') food[k] = ex[i]; });
  return ['ciqual_' + code, food];
}));
const BASE_FOODS = ciqualFoods(typeof CIQUAL !== 'undefined' ? CIQUAL : require('./ciqual.js'));
const MEALS = { matin: 'Petit déjeuner', midi: 'Déjeuner', soir: 'Dîner', collation: 'Collation' };
// Part de la cible du jour par repas, en % : défaut choisi par l'utilisateur (29/11/2026), modifiable dans Objectifs
const MEAL_SPLIT = { matin: 30, midi: 35, soir: 25, collation: 10 };

// Répartition saisie : 4 entiers de 0 à 100, total 100. null sinon (le défaut s'applique)
function cleanMealSplit(s) {
  if (!isObj(s) || !Object.keys(MEALS).every(m => isInt(s[m], 0, 100))) return null;
  return Object.keys(MEALS).reduce((t, m) => t + s[m], 0) === 100 ? Object.fromEntries(Object.keys(MEALS).map(m => [m, s[m]])) : null;
}

// Part de chaque macro par repas, en %, selon l'heure de la séance (jour ON) ou un jour de repos : choix de l'utilisateur (13/12/2026, pas de source)
const TRAIN_TIMES = { matin: 'Matin', midi: 'Midi', soir: 'Soir' };
const MACRO_SPLITS = {
  off: { p: { matin: 25, midi: 30, collation: 17, soir: 28 }, c: { matin: 15, midi: 25, collation: 10, soir: 50 }, f: { matin: 35, midi: 30, collation: 20, soir: 15 } },
  matin: { p: { matin: 28, midi: 28, collation: 16, soir: 28 }, c: { matin: 30, midi: 30, collation: 20, soir: 20 }, f: { matin: 15, midi: 35, collation: 10, soir: 40 } },
  midi: { p: { matin: 25, midi: 32, collation: 16, soir: 27 }, c: { matin: 30, midi: 35, collation: 15, soir: 20 }, f: { matin: 15, midi: 20, collation: 25, soir: 40 } },
  soir: { p: { matin: 25, midi: 28, collation: 17, soir: 30 }, c: { matin: 20, midi: 22, collation: 25, soir: 33 }, f: { matin: 30, midi: 30, collation: 10, soir: 30 } },
};

// Partage une valeur entre les repas selon une part en % ; le repas à la plus grosse part absorbe l'arrondi (total exact)
function splitValue(out, k, total, split) {
  const big = Object.keys(MEALS).reduce((a, m) => (split[m] > split[a] ? m : a));
  let rest = total;
  for (const m of Object.keys(MEALS)) if (m !== big) { out[m][k] = Math.round(total * split[m] / 100); rest -= out[m][k]; }
  out[big][k] = rest;
}

// Budget de chaque repas. Part réglée à la main, ou sans contexte du jour ni les 3 macros : même part pour tout (cible x part).
// Sinon (13/12/2026) : chaque macro selon l'heure de la séance (ou jour de repos), kcal des repas = leurs macros, total = cible du jour.
function mealBudgets(targets, customSplit = null, ctx = null) {
  const out = Object.fromEntries(Object.keys(MEALS).map(m => [m, {}]));
  if (customSplit || !ctx || !(targets.p > 0 && targets.c >= 0 && targets.f > 0)) {
    for (const k of ['kcal', 'p', 'c', 'f']) if (targets[k] > 0) splitValue(out, k, targets[k], customSplit || MEAL_SPLIT);
    return out;
  }
  const mode = ctx.isTraining && !ctx.light && Object.hasOwn(MACRO_SPLITS, ctx.trainTime) ? ctx.trainTime : 'off';
  for (const k of ['p', 'c', 'f']) splitValue(out, k, targets[k], MACRO_SPLITS[mode][k]);
  for (const m of Object.keys(MEALS)) out[m].kcal = Math.round(out[m].p * 4 + out[m].c * 4 + out[m].f * 9);
  if (targets.kcal > 0) {
    const big = Object.keys(MEALS).reduce((a, m) => (out[m].kcal > out[a].kcal ? m : a));
    out[big].kcal += targets.kcal - Object.values(out).reduce((t, x) => t + x.kcal, 0);
  }
  return out;
}
const r1 = v => Math.round(v * 10) / 10;
const num = v => (typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : v);
const inRange = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;

// Photo d'un produit Open Food Facts (choix de l'utilisateur, 13/12/2026) : petite copie gardée sur le téléphone (data:image, 20 000 caractères au plus),
// jamais une adresse internet (une sauvegarde ou un partage ne doit rien faire charger)
const IMG_MAX = 20000;
const isImg = v => typeof v === 'string' && v.length <= IMG_MAX && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v);
// Vignette proposée par Open Food Facts (100 px) : https sur images.openfoodfacts.org seulement, sinon rien
const offImgUrl = u => typeof u === 'string' && /^https:\/\/images\.openfoodfacts\.org\/[\w/.-]+\.(jpg|jpeg|png|webp)$/.test(u) ? u : null;

// Aliment, valeurs pour 100 g : { id, name, brand?, kcal, p, c, f, serving?, liq?, img? }. null s'il est incomplet ou hors bornes.
// liq : liquide (13/12/2026), valeurs pour 100 ml et quantités (grams, serving) en ml, sans conversion
function cleanFood(f, id = f && f.id) {
  if (!isObj(f) || !isId(id) || !isText(f.name)) return null;
  const v = { kcal: num(f.kcal), p: num(f.p), c: num(f.c), f: num(f.f) };
  if (!inRange(v.kcal, 0, 1000) || !['p', 'c', 'f'].every(k => inRange(v[k], 0, 100))) return null;
  const out = { id, name: f.name.trim().slice(0, 80), kcal: Math.round(v.kcal), p: r1(v.p), c: r1(v.c), f: r1(v.f) };
  if (isText(f.brand)) out.brand = f.brand.trim().slice(0, 80);
  if (f.liq === true && !f.recipe) out.liq = true;
  if (isImg(f.img) && !f.recipe) out.img = f.img;
  const sv = num(f.serving);
  if (inRange(sv, 1, 2000)) out.serving = Math.round(sv);
  for (const k of EXTRA) { const v = num(f[k]); if (inRange(v, 0, 100)) out[k] = r1(v); }
  const rc = cleanRecipe(f.recipe);
  if (rc) out.recipe = rc;
  return out;
}

// Valeurs en plus d'une entrée ou d'un ingrédient (grammes mangés) : gardées si dans les bornes, sinon inconnues
const cleanExtra = (e, max) => Object.fromEntries(EXTRA.filter(k => inRange(e[k], 0, max)).map(k => [k, e[k]]));

// Recette : ingrédients aux valeurs figées (kcal et macros pour leurs grammes), poids cuit et portions facultatifs
function cleanRecipe(r) {
  if (!isObj(r) || !Array.isArray(r.items) || !r.items.length || r.items.length > 50) return null;
  const items = r.items.filter(i => isObj(i) && isId(i.foodId) && isText(i.name) && inRange(i.grams, 1, 5000) && ['kcal', 'p', 'c', 'f'].every(k => inRange(i[k], 0, 50000)))
    .map(i => ({ foodId: i.foodId, name: i.name.trim().slice(0, 80), grams: i.grams, ...(i.liq === true ? { liq: true } : {}), kcal: i.kcal, p: i.p, c: i.c, f: i.f, ...cleanExtra(i, 50000) }));
  if (!items.length) return null;
  const out = { items };
  if (inRange(r.weight, 1, 20000)) out.weight = r.weight;
  if (isInt(r.portions, 1, 50)) out.portions = r.portions;
  return out;
}

// Aliment tiré d'une recette : valeurs pour 100 g du plat (poids cuit, sinon somme des ingrédients), portion = poids / portions.
// Ingrédient liquide : 1 ml compté comme 1 g dans la somme (choix de l'utilisateur, 13/12/2026)
// null si le nom manque ou si les valeurs sortent des bornes d'un aliment
function recipeFood(id, name, recipe) {
  const rc = cleanRecipe(recipe);
  if (!rc) return null;
  const tot = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const i of rc.items) for (const k in tot) tot[k] += i[k];
  const w = rc.weight || rc.items.reduce((t, i) => t + i.grams, 0), per = k => tot[k] * 100 / w;
  // Valeur en plus connue seulement si chaque ingrédient la donne
  const ex = Object.fromEntries(EXTRA.filter(k => rc.items.every(i => typeof i[k] === 'number')).map(k => [k, rc.items.reduce((t, i) => t + i[k], 0) * 100 / w]));
  return cleanFood({ name, kcal: per('kcal'), p: per('p'), c: per('c'), f: per('f'), ...ex, serving: rc.portions ? w / rc.portions : undefined, recipe: rc }, id);
}

// Correction d'un aliment (choix de l'utilisateur, 29/11/2026) : les recettes qui l'utilisent et les entrées du journal
// de cet aliment ou de ces recettes sont recalculées (mêmes grammes). count = entrées du journal modifiées.
function correctFood(foods, logs, food) {
  const out = { ...foods, [food.id]: food }, changed = new Set([food.id]);
  for (const r of Object.values(out)) {
    if (!r.recipe || r.id === food.id || !r.recipe.items.some(i => i.foodId === food.id)) continue;
    const items = r.recipe.items.map(i => (i.foodId === food.id ? { ...rescale(i, food, i.grams), name: food.name } : i));
    const nr = recipeFood(r.id, r.name, { ...r.recipe, items });
    if (nr) { if (r.brand) nr.brand = r.brand; out[r.id] = nr; changed.add(r.id); }
  }
  let count = 0;
  const foodLogs = {};
  for (const [d, list] of Object.entries(logs)) foodLogs[d] = list.map(e => {
    if (!changed.has(e.foodId)) return e;
    count++;
    return { ...rescale(e, out[e.foodId], e.grams), name: out[e.foodId].name };
  });
  return { foods: out, foodLogs, count };
}

// Renommer un aliment (06/12/2026) : un aliment du téléphone ou une recette change de nom partout (journal, recettes), valeurs inchangées ;
// un aliment Ciqual (base) est copié dans foods sous le nouveau nom (newId), la ligne Ciqual et le journal restent. null si nom vide ou aliment inconnu
function renameFood(foods, logs, id, name, base, newId) {
  if (!isText(name) || !name.trim()) return null;
  const n = name.trim().slice(0, 80);
  if (foods[id]) { const r = correctFood(foods, logs, { ...foods[id], name: n }); return { foods: r.foods, foodLogs: r.foodLogs, food: r.foods[id] }; }
  const copy = base[id] && cleanFood({ ...base[id], name: n }, newId);
  return copy ? { foods: { ...foods, [newId]: copy }, foodLogs: logs, food: copy } : null;
}

// Portions (06/12/2026, choix de l'utilisateur) : grammes pour un nombre de portions, à 0,1 g ; null si nombre ≤ 0 ou poids hors 1 à 5000 g
function portionGrams(serving, count) {
  const g = Math.round(serving * count * 10) / 10;
  return count > 0 && g >= 1 && g <= 5000 ? g : null;
}

// Définir la portion d'un aliment sans portion : aliment du téléphone mis à jour ; aliment Ciqual copié dans foods (newId), comme le renommage.
// Partage d'un aliment ou d'une recette sans serveur : JSON en base64url, mis dans un lien (#partage=…) ou collé tel quel
function shareCode(food) {
  const { id, img, ...f } = food, bytes = new TextEncoder().encode(JSON.stringify({ v: 1, f }));
  let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// Aliment lu dans un lien ou un code collé, avec l'id donné ; recette recalculée depuis ses ingrédients (valeurs reçues jamais crues) ; null si illisible
function readShare(text, id) {
  const m = typeof text === 'string' && text.length <= 30000 && (text.match(/partage=([A-Za-z0-9_-]+)/) || text.trim().match(/^([A-Za-z0-9_-]{8,})$/));
  if (!m) return null;
  try {
    const b = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), o = JSON.parse(new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0))));
    if (!isObj(o) || o.v !== 1 || !isObj(o.f)) return null;
    return o.f.recipe ? recipeFood(id, o.f.name, o.f.recipe) : cleanFood({ ...o.f, recipe: undefined, img: undefined }, id);
  } catch { return null; }
}

// Recette : non (portion = poids / portions de la recette). null si grammes hors 1 à 2000 ou aliment inconnu
function setServing(foods, id, grams, base, newId) {
  if (!inRange(grams, 1, 2000) || (foods[id] && foods[id].recipe)) return null;
  const src = foods[id] || base[id], nid = foods[id] ? id : newId, food = src && cleanFood({ ...src, serving: grams }, nid);
  return food ? { foods: { ...foods, [nid]: food }, food } : null;
}

const cleanFoods = foods => {
  const out = {};
  for (const [id, f] of Object.entries(isObj(foods) ? foods : {})) { const c = cleanFood(f, id); if (c) out[id] = c; }
  return out;
};

// kcal et macros pour un grammage : kcal à l'entier, macros à 0,1 g. Valeurs en plus connues : à 0,01 g
function scaleMacros(food, grams) {
  const k = grams / 100, out = { kcal: Math.round(food.kcal * k), p: r1(food.p * k), c: r1(food.c * k), f: r1(food.f * k), ...(food.liq ? { liq: true } : {}) };
  for (const x of EXTRA) if (typeof food[x] === 'number') out[x] = Math.round(food[x] * k * 100) / 100;
  return out;
}

// Entrée ou ingrédient recalculé : les anciennes valeurs en plus sont retirées avant, pour ne pas garder une valeur que l'aliment n'a plus
function rescale(e, food, grams) {
  const out = { ...e };
  for (const k of [...EXTRA, 'liq']) delete out[k];
  return { ...out, grams, ...scaleMacros(food, grams) };
}

// Journal par date : { "2026-11-29": [{ id, foodId, name, grams, por?, meal, kcal, p, c, f }] } (por : nombre de portions, affiché seulement). Entrées fausses retirées, jours vides aussi.
// Ajout rapide : totaux de la portion mangée, sans aliment ni grammes (choix de l'utilisateur : 0 à 5000 kcal, 0 à 500 g par macro)
function cleanQuick(q) {
  if (!isObj(q) || !isText(q.name) || !q.name.trim() || !inRange(q.kcal, 0, 5000) || !['p', 'c', 'f'].every(k => inRange(q[k], 0, 500))) return null;
  return { name: q.name.trim().slice(0, 80), kcal: Math.round(q.kcal), p: r1(q.p), c: r1(q.c), f: r1(q.f) };
}

function cleanFoodLogs(logs) {
  const out = {};
  for (const [d, list] of Object.entries(isObj(logs) ? logs : {})) {
    if (!isDate(d) || !Array.isArray(list)) continue;
    const quick = e => { const q = isObj(e) && e.quick === true && isId(e.id) && Object.hasOwn(MEALS, e.meal) ? cleanQuick(e) : null; return q && { id: e.id, quick: true, meal: e.meal, ...q }; };
    const ok = list.map(e => (isObj(e) && e.quick === true ? quick(e) : e)).filter(e => e && (e.quick || (isObj(e) && isId(e.id) && isId(e.foodId) && isText(e.name) && Object.hasOwn(MEALS, e.meal) && inRange(e.grams, 1, 5000) && ['kcal', 'p', 'c', 'f'].every(k => inRange(e[k], 0, 50000)))))
      .map(e => e.quick ? e : ({ id: e.id, foodId: e.foodId, name: e.name.trim().slice(0, 80), grams: e.grams, ...(inRange(e.por, 0.01, 5000) ? { por: e.por } : {}), ...(e.liq === true ? { liq: true } : {}), meal: e.meal, kcal: e.kcal, p: e.p, c: e.c, f: e.f, ...cleanExtra(e, 50000) }));
    if (ok.length) out[d] = ok;
  }
  return out;
}

// Entrées notées avant les valeurs en plus (06/12/2026) : complétées depuis l'aliment connu (téléphone ou Ciqual), mêmes grammes.
// Seules les valeurs absentes sont ajoutées, kcal et macros figées ne bougent pas
function fillExtras(logs, foods) {
  for (const list of Object.values(logs)) for (const e of list) {
    const food = !e.quick && (foods[e.foodId] || BASE_FOODS[e.foodId]);
    if (!food) continue;
    const x = scaleMacros(food, e.grams);
    for (const k of EXTRA) if (typeof e[k] !== 'number' && typeof x[k] === 'number') e[k] = x[k];
  }
  return logs;
}

// Objectifs saisis par l'utilisateur (aucun calcul) : { kcal?, p?, c?, f? }, null si aucun
function cleanGoal(g) {
  if (!isObj(g)) return null;
  const out = {};
  for (const k of ['kcal', 'p', 'c', 'f', 'bmr', 'tdee']) { const v = num(g[k]); if (inRange(v, 1, 20000)) out[k] = Math.round(v); }
  return Object.keys(out).length ? out : null;
}

// Aliment d'une entrée du journal, pour la modifier : l'aliment connu, sinon ses valeurs pour 100 g déduites de l'entrée
function entryFood(entry, foods) {
  if (foods[entry.foodId]) return foods[entry.foodId];
  const k = 100 / entry.grams, out = { id: entry.foodId, name: entry.name, kcal: entry.kcal * k, p: entry.p * k, c: entry.c * k, f: entry.f * k, ...(entry.liq ? { liq: true } : {}) };
  for (const x of EXTRA) if (typeof entry[x] === 'number') out[x] = entry[x] * k;
  return out;
}

// Total du jour et entrées rangées par repas
// Récents : derniers aliments ou recettes notés, du plus récent au plus ancien, sans doublon ni aliment supprimé
function recentFoods(logs, foods, max = 10) {
  const out = [], seen = new Set();
  for (const d of Object.keys(logs).sort().reverse()) for (const e of [...logs[d]].reverse()) {
    if (e.quick || seen.has(e.foodId) || !foods[e.foodId]) continue;
    seen.add(e.foodId); out.push(foods[e.foodId]);
    if (out.length >= max) return out;
  }
  return out;
}

// Reprendre un repas : le même repas les `days` jours avant `day`, du plus proche au plus ancien
function pastMeals(logs, day, meal, days = 7) {
  const from = addDays(day, -days);
  return Object.keys(logs).filter(d => d < day && d >= from).sort().reverse()
    .map(d => ({ date: d, entries: logs[d].filter(e => e.meal === meal) })).filter(x => x.entries.length)
    .map(x => ({ ...x, kcal: Math.round(x.entries.reduce((t, e) => t + e.kcal, 0)) }));
}

function dayNutrition(entries) {
  // Valeurs en plus : somme de ce qui est connu ; miss[k] = entrées sans cette valeur (le total est alors un minimum)
  const sum = list => {
    const t = { kcal: 0, p: 0, c: 0, f: 0 }, ex = {}, miss = {};
    for (const e of list) for (const k in t) t[k] += e[k];
    for (const k of EXTRA) { ex[k] = r1(list.reduce((a, e) => a + (typeof e[k] === 'number' ? e[k] : 0), 0)); miss[k] = list.filter(e => typeof e[k] !== 'number').length; }
    return { kcal: Math.round(t.kcal), p: r1(t.p), c: r1(t.c), f: r1(t.f), ...ex, miss };
  };
  const meals = {};
  for (const m of Object.keys(MEALS)) { const list = (entries || []).filter(e => e.meal === m); meals[m] = { entries: list, ...sum(list) }; }
  return { ...sum(entries || []), meals };
}

// Réponse de l'API Open Food Facts → aliment, ou null (introuvable, ou sans kcal, protéines, glucides et lipides).
// kcal absentes : kJ ÷ 4,184 (choix de l'utilisateur, 29/11/2026)
function parseOffProduct(code, json) {
  if (!isObj(json) || json.status !== 1 || !isObj(json.product)) return null;
  const pr = json.product, n = isObj(pr.nutriments) ? pr.nutriments : {}, get = k => { const v = num(n[k]); return typeof v === 'number' && Number.isFinite(v) ? v : undefined; };
  const kj = get('energy-kj_100g') ?? (n.energy_unit === 'kcal' ? undefined : get('energy_100g'));
  const kcal = get('energy-kcal_100g') ?? (kj !== undefined ? kj / 4.184 : undefined);
  const name = isText(pr.product_name) ? pr.product_name : 'Produit ' + code;
  // Marque : texte « A, B » (API) ou liste « xx:a » (moteur search.openfoodfacts.org) ; la première, sans préfixe de langue
  const brand = (Array.isArray(pr.brands) ? pr.brands[0] : typeof pr.brands === 'string' ? pr.brands.split(',')[0] : '');
  // Sel absent : sodium x 2,5 (règlement UE 1169/2011, annexe I)
  const na = get('sodium_100g'), sel = get('salt_100g') ?? (na !== undefined ? na * 2.5 : undefined);
  // Liquide : quantité du produit en ml (Open Food Facts range alors les valeurs de l'étiquette, pour 100 ml, dans les champs _100g)
  const liq = pr.product_quantity_unit === 'ml' || (!pr.product_quantity_unit && typeof pr.quantity === 'string' && /\d\s*(ml|cl|l)\b/i.test(pr.quantity));
  const food = cleanFood({ name, brand: typeof brand === 'string' ? brand.replace(/^[a-z]{2}:/, '') : undefined, liq, kcal, p: get('proteins_100g'), c: get('carbohydrates_100g'), f: get('fat_100g'), su: get('sugars_100g'), fi: get('fiber_100g'), ag: get('saturated-fat_100g'), sel, serving: pr.serving_quantity }, String(code)), url = offImgUrl(pr.image_front_thumb_url);
  // imgUrl : vignette à afficher dans les résultats ; jamais gardée (cleanFood l'ignore), seule la copie img l'est
  if (food && url) food.imgUrl = url;
  return food;
}

// Cibles caloriques (choix de l'utilisateur, 29/11/2026, sauf Mifflin-St Jeor, formule publiée en 1990)
const NUTRI_GOALS = { bulk: 'Prise de masse', cut: 'Sèche', maintain: 'Maintien / Recomp' };
const ACTIVITY = { '1.35': 'Sédentaire', '1.5': 'Modéré', '1.65': 'Actif' }; // étalonnés sur REF_SESSIONS séances par semaine
const CYCLE_ON = { maintain: 0.10, bulk: 0.12, cut: 0.15 }; // hausse des kcal un jour d'entraînement
// Choix de l'utilisateur (13/12/2026, pas de source) : +/- 0,035 au coefficient d'activité par séance d'écart à 4 ;
// lipides cyclés : -12 % au plus un jour ON, +15 % au plus un jour OFF, jamais sous 78 % de la cible ni 40 g
const REF_SESSIONS = 4, SESSION_FACTOR = 0.035;
const FAT_CYCLE = { down: 0.12, up: 0.15, floorRatio: 0.78 };

// Métabolisme de base (Mifflin-St Jeor), dépense du jour (selon les séances par semaine), cible et macros en grammes. null s'il manque une donnée.
function calcBaseNutrition({ sexe, poids, taille, age, activity, goal, sessions = REF_SESSIONS }) {
  if (!(poids > 0 && taille > 0 && age > 0 && Object.hasOwn(ACTIVITY, String(activity)) && Object.hasOwn(NUTRI_GOALS, goal))) return null;
  const s = inRange(sessions, 0, 7) ? sessions : REF_SESSIONS;
  const bmr = 10 * poids + 6.25 * taille - 5 * age + (sexe === 'f' ? -161 : 5), tdee = bmr * (Number(activity) + (s - REF_SESSIONS) * SESSION_FACTOR);
  const p = Math.round((goal === 'cut' ? 2.2 : 2.0) * poids), f = Math.round((goal === 'cut' ? 0.8 : goal === 'bulk' ? 1.0 : 0.9) * poids);
  // Cible jamais sous le plancher de la semaine : calories et macros restent cohérentes (glucides ≥ 50 g)
  const kcal = Math.round(Math.max(goal === 'bulk' ? tdee + 250 : goal === 'cut' ? tdee - 400 : tdee, dayFloor({ bmr, p, f }, goal, true)));
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, p, c: Math.round((kcal - (p * 4 + f * 9)) / 4), f };
}

// Jour d'entraînement : séance commencée ce jour-là, ou séance prévue ce jour de la semaine (programme avec dow)
// Séance facultative du genou ignorée : les cibles restent celles du programme
function isTrainingDay(date, logs, sessions) {
  const dow = new Date(date + 'T12:00:00').getDay();
  return Object.entries(logs).some(([k, l]) => !k.endsWith('|' + KNEE_SID) && (isDate(l.confirmedDate) && l.confirmedDate===l.date ? l.date : sessionStartDay(l)) === date) || sessions.some(s => s.dow === dow);
}

// Plancher d'un jour (choix de l'utilisateur, 06/12/2026) : protéines + lipides + 50 g de glucides ;
// en sèche, aussi 1,1 x métabolisme de base en moyenne de la semaine, 0,95 x pour un jour de repos seul ;
// en prise de masse, un jour de repos jamais sous la dépense du jour (13/12/2026)
function dayFloor({ bmr, tdee, p, f }, goal, weekly = false) {
  const mac = p > 0 && f > 0 ? p * 4 + f * 9 + 50 * 4 : 0;
  if (goal === 'bulk' && !weekly && tdee > 0) return Math.max(tdee, mac);
  return goal === 'cut' && bmr > 0 ? Math.max((weekly ? 1.1 : 0.95) * bmr, mac) : mac;
}

// Cible du jour (choix de l'utilisateur, 29/11, 06/12 puis 13/12/2026) : un jour de repos baisse, sans passer sous le plancher
// ni de plus de 15 % ; la hausse des jours d'entraînement est recalculée pour que la semaine retombe sur la cible.
// Lipides : baisse un jour ON, hausse un jour OFF, semaine à l'équilibre. Protéines fixes, glucides = le reste de l'écart.
// Semaine allégée : sans cyclage, dépense du jour en prise de masse (si connue), sinon la cible.
function dailyTargets(base, { isTraining, goal, sessions, light }) {
  const on = CYCLE_ON[goal], k = base.kcal;
  if (!on || !k) return { ...base, delta: 0 };
  const day = (kcal, f = base.f) => {
    const delta = Math.round(kcal) - k, deltaF = base.f > 0 ? Math.round(f) - base.f : 0, out = { ...base, kcal: k + delta, delta, deltaF };
    if (base.f > 0) out.f = base.f + deltaF;
    if (typeof base.c === 'number') out.c = Math.max(0, Math.round(base.c + (delta - deltaF * 9) / 4));
    return out;
  };
  if (light) return day(goal === 'bulk' && base.tdee ? base.tdee : k);
  if (!(sessions > 0 && sessions < 7)) return day(k);
  const rest = 7 - sessions;
  let fOn = base.f, fOff = base.f;
  if (base.f > 0) {
    const minF = Math.max(40, Math.round(base.f * FAT_CYCLE.floorRatio)), maxDownF = Math.min(base.f * FAT_CYCLE.down, Math.max(0, base.f - minF));
    const upF = Math.min(maxDownF * sessions / rest, base.f * FAT_CYCLE.up);
    fOn = base.f - upF * rest / sessions; fOff = base.f + upF;
  }
  const floorOff = dayFloor({ bmr: base.bmr, tdee: base.tdee, p: base.p, f: fOff }, goal, false);
  const down = Math.min(sessions * k * on / rest, Math.max(0, k - floorOff), k * 0.15);
  return isTraining ? day(k + down * rest / sessions, fOn) : day(k - down, fOff);
}

// Recherche par nom ou marque, sans accents ni majuscules ; code-barres exact aussi.
// Ordre : code exact, début du texte, début d'un mot, texte entier ailleurs, puis chaque mot tapé présent (« riz cuit » → « Riz blanc, cuit »).
function searchFoods(foods, q, max = 20) {
  const w = normName(q), words = w.split(/\s+/);
  if (!w) return [];
  const rank = f => { const t = normName(f.name + ' ' + (f.brand || '')); return f.id === q.trim() ? 0 : t.startsWith(w) ? 1 : (' ' + t).includes(' ' + w) ? 2 : t.includes(w) ? 3 : words.every(x => t.includes(x)) ? 4 : 9; };
  return Object.values(foods).map(f => [rank(f), f]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).slice(0, max).map(([, f]) => f);
}

// Filtre marque (choix de l'utilisateur, 13/12/2026) : marques des résultats affichés, les plus fréquentes d'abord (8 au plus),
// comparées sans accents ni majuscules. Puces montrées s'il y a de quoi trier : deux marques, ou une marque et des aliments sans marque
function brandsOf(foods, max = 8) {
  const count = new Map();
  for (const f of foods) if (f.brand && normName(f.brand)) { const k = normName(f.brand), c = count.get(k); count.set(k, c ? { ...c, n: c.n + 1 } : { name: f.brand, n: 1 }); }
  const list = [...count.values()].sort((a, b) => b.n - a.n).slice(0, max).map(x => x.name);
  return list.length > 1 || (list.length === 1 && foods.some(f => !f.brand)) ? list : [];
}
const byBrand = (foods, b) => b ? foods.filter(f => normName(f.brand || '') === normName(b)) : foods;

// Résultats de la recherche par mots d'Open Food Facts : produits complets seulement (même contrôle que le code-barres), sans doublon.
// products : fr.openfoodfacts.org (cgi/search.pl) ; hits : moteur search.openfoodfacts.org (secours)
function parseOffSearch(json) {
  const list = isObj(json) ? (Array.isArray(json.products) ? json.products : json.hits) : null;
  if (!Array.isArray(list)) return [];
  const out = new Map();
  for (const p of list) {
    const f = isObj(p) && (typeof p.code === 'string' || typeof p.code === 'number') ? parseOffProduct(String(p.code), { status: 1, product: p }) : null;
    if (f && !out.has(f.id)) out.set(f.id, f);
  }
  return [...out.values()];
}

// Phases d'ancienneté (tranches choisies par l'utilisateur, 20/12/2026) : [mois de pratique, borne exclue], clé, libellé
const PHASES = [[24, 'debutant', 'Débutant'], [60, 'intermediaire', 'Intermédiaire'], [180, 'avance', 'Avancé'], [Infinity, 'expert', 'Expert']];
// null : pas de réponse ou réponse invalide (phase inconnue)
function practicePhase(since, today) {
  if (!isSince(since, today)) return null;
  const months = (+today.slice(0, 4) - +since.slice(0, 4)) * 12 + (+today.slice(5, 7) - +since.slice(5, 7));
  const [, key, label] = PHASES.find(([max]) => months < max);
  return { months, key, label };
}

// Met des données enregistrées (ou une sauvegarde) au format actuel sans perdre de séance. null si ce n'est pas une sauvegarde.
// v1 : séances rangées par numéro de semaine ("3|lundi"), mélangées après un décalage. v2 : par lundi ("2026-12-07|lundi").
// lib = LIBRARY, facultatif : contrôle aussi les exercices et étapes du programme guidé
function migrate(d, defaultProgram, today, lib) {
  if (!isObj(d) || !isObj(d.logs)) return null;
  let program = d.program && !validateProgram(d.program).length ? undated(d.program) : null;
  const height = Number(d.height) > 0 ? Number(d.height) : 183;
  let profile = null;
  if (isObj(d.profile)) {
    profile = { prenom: String(d.profile.prenom || ''), sexe: d.profile.sexe === 'f' ? 'f' : 'h', taille: Number(d.profile.taille) || height, start: isDate(d.profile.start) ? d.profile.start : null, trackedZones: cleanZones(d.profile.trackedZones) };
    for (const k of ['equipment', 'refused']) if (Array.isArray(d.profile[k])) profile[k] = cleanIds(d.profile[k]);
    if (isObj(d.profile.morpho)) profile.morpho = cleanMorpho(d.profile.morpho);
    if (Object.hasOwn(NUTRI_GOALS, d.profile.nutriGoal)) profile.nutriGoal = d.profile.nutriGoal;
    if (Object.hasOwn(ACTIVITY, String(d.profile.activity))) profile.activity = String(d.profile.activity);
    if (Object.hasOwn(TRAIN_TIMES, d.profile.trainTime)) profile.trainTime = d.profile.trainTime;
    if (isInt(d.profile.age, 14, 100)) profile.age = d.profile.age;
    if (isSince(d.profile.since, today)) profile.since = d.profile.since;
  } else if (d.height || Object.keys(d.logs).length) profile = { prenom: '', sexe: 'h', taille: height, start: null, trackedZones: [] };
  // Profil sans programme enregistré : copie figée, pour qu'un futur programme par défaut ne remplace jamais le sien
  if (profile && !d.program) program = JSON.parse(JSON.stringify(defaultProgram));
  const start = () => mondayOf((profile && profile.start) || (program || defaultProgram).start);
  const weekKey = n => addDays(start(), 7 * (n - 1));
  let shifts = Array.isArray(d.shifts) ? d.shifts.filter(isDate) : [];
  if (d.v !== 2 && Number.isInteger(d.shift) && d.shift) {
    if (d.shift > 0) shifts = Array(Math.min(d.shift, 104)).fill(mondayOf(today || start()));
    else if (profile) profile.start = addDays(start(), 7 * d.shift);
  }
  const logs = {};
  for (const [k, log] of Object.entries(d.logs)) {
    const [w, sid] = k.split('|');
    if (!isObj(log) || !isId(sid)) continue;
    const ex = {};
    for (const [id, sets] of Object.entries(isObj(log.ex) ? log.ex : {})) if (Array.isArray(sets) && isId(id)) ex[id] = Array.from(sets, cleanSet);
    let key = isDate(w) ? mondayOf(w) : null;
    if (!key) {
      if (!(Number(w) > 0) || (!Object.keys(ex).length && !log.done)) continue;
      key = mondayOf(log.start > 0 ? new Date(log.start).toLocaleDateString('sv-SE') : isDate(log.date) ? log.date : weekKey(+w));
      while (logs[key + '|' + sid]) key = addDays(key, -7);
    }
    const { knees: savedKnees, ...kept } = log, knees = cleanKnees(savedKnees);
    logs[key + '|' + sid] = { ...kept, ex, ...(knees && { knees }), ...('plateau' in log && {plateau:cleanPlateau(log.plateau)}), ...('volume' in log && {volume:cleanVolume(log.volume)}), ...('move' in log && {move:cleanMove(log.move)}), ...('decisions' in log && { decisions: cleanDecisions(log.decisions) }), ...('warm' in log && { warm: cleanWarm(log.warm) }), ...('warmPlan' in log && { warmPlan: cleanWarmPlan(log.warmPlan) }), ...('checkin' in log && { checkin: cleanCheckin(log.checkin) }), ...('swap' in log && { swap: cleanSwap(log.swap) }) };
  }
  const fatigue = {};
  for (const [k, f] of Object.entries(isObj(d.fatigue) ? d.fatigue : {})) {
    if (!isObj(f)) continue;
    const key = isDate(k) ? mondayOf(k) : isDate(f.date) ? mondayOf(f.date) : /^S\d{1,3}$/.test(k) ? weekKey(+k.slice(1)) : null;
    if (key) fatigue[key] = { ...f, count: Number(f.count) || 0, pain: Number(f.pain) || 0 };
  }
  const mesures = (Array.isArray(d.mesures) ? d.mesures : []).filter(m => isObj(m) && isDate(m.date)).map(m => {
    const out = { date: m.date };
    for (const k of MESURES) if (typeof m[k] === 'number' && m[k] > 0) out[k] = m[k];
    return out;
  }).filter(m => Object.keys(m).length > 1);
  const oldEx = { ...oldExFrom(logs, defaultProgram, program || defaultProgram), ...cleanOldEx(d.oldEx) };
  for (const [k,l] of Object.entries(logs)) {
    if (!l.recorded) continue;
    const s = l.recorded;
    if (!program || s.id !== k.split('|')[1] || validateProgram({...program, sessions:[s], keyLifts:[], linked:[], advice:[]}).length) delete l.recorded;
  }
  const pending = d.pendingEdit;
  const pendingEdit = program && profile && isObj(pending) && isDate(pending.date) && mondayOf(pending.date) === pending.date &&
    !validateProgram(pending.program).length ? {date:pending.date, program:pending.program} : null;
  // Programme remplacé, avec la date de début qui était choisie dans le profil
  const previous = p => isObj(p) && !validateProgram(p.program).length ? { program: undated(p.program), start: isDate(p.start) ? p.start : null } : null;
  const prev = previous(d.prev);
  const earlyEdit = prev && program && isDate(d.earlyStart) && d.earlyStart<=today && d.earlyEdit?.date>today &&
    d.earlyEdit.date===addDays(mondayOf(d.earlyStart),7) ? {date:d.earlyEdit.date,prev:previous(d.earlyEdit.prev)} : null;
  // Programme en attente de sa date de début
  const next = profile && d.next && !validateProgram(d.next).length ? undated(d.next) : null;
  const rehab = profile && cleanRehab(d.rehab, lib);
  // Programme guidé réglé avant ce contrôle (V130) : ses réglages valent pour ce programme s'il contient encore tous les exercices remplacés
  if (rehab?.plan && !rehab.plan.quads) { const p = program || defaultProgram, ids = p.sessions.flatMap(s => s.ex.map(e => e.id)); rehab.plan.quads = rehab.ids.every(id => ids.includes(id)) ? quadParts(p, rehab.ids) : []; }
  // Prises illisibles retirées, le reste du jour gardé tel quel
  const daily = Object.fromEntries(Object.entries(isObj(d.daily) ? d.daily : {}).map(([k, v]) => {
    if (!isObj(v) || !('iso' in v)) return [k, v];
    const { iso: saved, ...rest } = v, iso = isDate(k) && cleanIso(saved);
    return [k, { ...rest, ...(iso && { iso }) }];
  }));
  return { v: 2, ...(isDate(d.saved) && d.saved <= today && { saved: d.saved }), ...(rehab && { rehab }), ...(earlyEdit && {earlyEdit}), ...(isDate(d.earlyStart) && d.earlyStart<=today && {earlyStart:d.earlyStart}), logs, daily, fatigue, mesures, shifts, profile, program, oldEx, prev, next, ...(pendingEdit && {pendingEdit}), ...(profile && validManualDraft(d.manualDraft) && {manualDraft:d.manualDraft}), notes: cleanNotes(d.notes), foods: cleanFoods(d.foods), foodLogs: fillExtras(cleanFoodLogs(d.foodLogs), cleanFoods(d.foods)), macroGoal: cleanGoal(d.macroGoal), ...(cleanBodyGoal(d.bodyGoal) && { bodyGoal: cleanBodyGoal(d.bodyGoal) }), mealSplit: cleanMealSplit(d.mealSplit) };
}

if (typeof module !== 'undefined') module.exports = { isSkipped, hasSets, aidHint, aidMove, isAid, orderStep, movedIn, startLoad, failShare, nextMove, cleanMove, MOVE_LIM, shiftRest, cleanBodyGoal, goalAt, goalGap, weekNutrition, exRecords, lateSets, lateSessions, nextUp, autoSignals, weekChange, nextSession, bodyRows, weekMeans, bodyWeight, putMeasure, checkMeasure, scaleFrame, backupDue, KNEE_SID, cleanPlan, cleanRehab, cleanKnees, cleanIso, isoPending, isoState, adjFor, kneeSids, withKneeSession, dayGaps, bestDow, kneeSoon, planVolume, quadsDone, kneeSeen, kneeRole, kneeDay, kneeStart, kneeExs, planHint, planState, levelCheck, planRises, planMove, planResume, kneeBreak, jumpBreak, rehabFor, quadsOf, quadParts, strictest, kneePending, kneeZones, kneeVerdict, capHint, rehabEx, isHold, hasAdj, kneePast, adjOk, kneeSwap, kneeRows, kneeGap, cutOffer, volumeOffer, addedSetTarget, cleanVolume, practicePhase, lastCalibration, correctedSets, changeAdvance, trainingMonday, canAdvanceWeek, canUndoAdvance, cycleGroups, cyclePlan, blockStarted, blockOptions, earlyRestart, pendingBlock, topSet, cancelManualPlan, manualProgram, manualSummary, validManualDraft, programCalendar, calendarDate, calendarDays, adjacentMonth, calendarColor, calendarInitials, comparablePerformance, performanceRows, sessionStartDay, setSessionDone, sessionDateIssues, withSessionDate, plateauOptions, cleanPlateau, blockRecommendations, cycleReport, cycleBlocks, draftVolume, personalExercise, canResume, editorSession, editorWeek, removePart, installEdit, lastReference, editorStatus, referenceAllowed, exerciseTrend, trendRow, firstSetAdvice, MUSCLES, TAGS, exTags, cleanZones, MESURES, checkWeight, NAME_HASHES, normName, nameOk, setProgram, validateProgram, programTooLong, cleanNotes, BASE_FOODS, MEALS, MEAL_SPLIT, EXTRA, EXTRA_LABELS, nutriRefs, fillExtras, rescale, renameFood, portionGrams, setServing, shareCode, readShare, cleanMealSplit, mealBudgets, TRAIN_TIMES, MACRO_SPLITS, cleanFood, cleanFoods, cleanFoodLogs, cleanQuick, recentFoods, pastMeals, cleanGoal, scaleMacros, entryFood, cleanRecipe, recipeFood, correctFood, dayNutrition, parseOffProduct, parseOffSearch, searchFoods, brandsOf, byBrand, isImg, offImgUrl, NUTRI_GOALS, ACTIVITY, calcBaseNutrition, isTrainingDay, dailyTargets, migrate, exMuscles, oldExFrom, zoneMuscle, periodWeeks, plannedWeekly, addDays, mondayOf, weekIndex, weekOf, cycleState, mesoOf, nextDeload, isLight, rirFor, rangeFor, setsFor, incFor, fatigueAdvice, countSignals, progressionHint, doneSets, oddSets, pastTimes, effortOf, guard, finishNote, applyGuard, protectKg, e1rm, setStats, sessionTonnage, weightCompare, generateProgram, pagesOf, ssOrder, ssNoRest, ssRest, pairInfo, setPair, linkable, linkTwins, cleanLinked, fixedRange, editCheck, editEx, moveEx, restWarn, timeHint, variantsFor, swapEx, planEx, planChoices, sessionEx, setSwap, cleanSwap, morphoTags, morphoSessions, warmRest, warmupFor, warmKg, tempoSteps, guideAt, isRir, navyBodyFat, getProgram: () => P };
