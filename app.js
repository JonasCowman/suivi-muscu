// Interface. Données stockées uniquement sur l'appareil (localStorage).
const KEY = 'muscu-v1';
// profile = { prenom, sexe: 'h' | 'f', taille, start, trackedZones } ; program = programme suivi (null seulement avant la création du profil)
// profile.equipment, profile.refused : réponses du générateur ; prev = { program, start } : programme remplacé, pour y revenir
// next : nouveau cycle accepté, appliqué à sa date de début (applyNext)
// oldEx : exercices déjà faits, sortis du programme : { id: { n, muscles } }
// saved : date du dernier export, absente si aucun (backupDue)
// logs et fatigue : rangés par lundi de la semaine ("2026-11-23|lundi") ; shifts : lundis où le programme a été décalé
const blank = () => ({ v: 2, logs: {}, daily: {}, fatigue: {}, mesures: [], shifts: [], profile: null, program: null, oldEx: {}, prev: null, next: null, notes: {}, foods: {}, foodLogs: {}, macroGoal: null, mealSplit: null });
const today = () => new Date().toLocaleDateString('sv-SE');
let db = blank();
// Séance d'essai en cours : vraies données mises de côté. db est alors un carnet jetable, jamais enregistré
let trial = null;
const raw = localStorage.getItem(KEY);
if (raw) {
  let old = null;
  try { old = JSON.parse(raw); } catch {}
  // Copie de sécurité de l'ancien format (ou d'un fichier illisible) avant toute réécriture
  if ((!old || old.v !== 2) && !localStorage.getItem(KEY + '-copie')) localStorage.setItem(KEY + '-copie', raw);
  let d = null;
  try { d = migrate(old, DEFAULT_PROGRAM, today(), LIBRARY); } catch {}
  // Données présentes mais illisibles : gardées de côté, jamais écrasées par un nouveau profil ou une restauration
  if (d) db = d; else if (!localStorage.getItem(KEY + '-secours')) localStorage.setItem(KEY + '-secours', raw);
}
// Mémoire du téléphone pleine : les photos des aliments partent, jamais les séances ni le journal.
// imgUrl (vignette distante d'un résultat) n'est jamais écrit
const stored = () => JSON.stringify(db, (k, v) => (k === 'imgUrl' ? undefined : v));
const save = () => {
  if (trial) return;
  try { localStorage.setItem(KEY, stored()); } catch (e) {
    const foods = Object.values(db.foods || {});
    if (!foods.some(f => f.img)) throw e;
    foods.forEach(f => { delete f.img; });
    localStorage.setItem(KEY, stored());
    alert('Mémoire du téléphone pleine : photos des aliments retirées. Tes données sont gardées.');
  }
};
if (raw && db.program && !JSON.parse(raw).program) save(); // programme figé par migrate() : enregistré avant toute mise à jour de l'appli
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
// Sans profil : programme neutre du générateur. DEFAULT_PROGRAM (31 semaines) ne sert qu'aux profils existants, voir migrate()
function neutralProgram(sexe, start = nextMonday()) { return generateProgram({ equipment: Object.keys(EQUIPMENT), start, sexe }, LIBRARY).program; }
function baseProgram() { return db.program || (db.profile ? DEFAULT_PROGRAM : neutralProgram(ui.setup.sexe)); }
// P = programme enregistré, plus la séance facultative du genou. Déjà commencée quand le suivi s'arrête : elle reste affichée jusqu'à sa fin
function applyProgram() {
  const p = withKneeSession(baseProgram(), rehabFor(db.rehab, baseProgram()), LIBRARY), l = db.logs[trainingMonday(db, today()) + '|' + KNEE_SID];
  const left = l?.start && !l.done && l.recorded && !p.sessions.some(s => s.id === KNEE_SID);
  setProgram(left ? { ...p, sessions: [...p.sessions, l.recorded] } : p, db.profile && db.profile.start);
  if (ui.sid && !P.sessions.some(s => s.id === ui.sid)) Object.assign(ui, { sid: null, open: null, focus: false });
}

const ui = { tab: 'dash', body: { k: 'poids', per: 'all' }, sid: null, open: null, focus: false, chartEx: null, err: {}, rest: null, restEnd: 0, progErr: [], setup: {}, profDraft: null, zone: { label: '', tags: [] }, nutri: { day: today(), q: '', food: null, grams: '', meal: null, form: null, msg: '', remote: null, searchMsg: '', seed: null, mealView: null, adding: null, edit: null, lib: false, lq: '', recipe: null, recipePick: false } };
applyProgram();  // après ui : le programme neutre suit le sexe choisi au premier lancement
const sex = () => (db.profile && db.profile.sexe) || 'h';
const frDate = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shiftCount = () => db.shifts.filter(s => s >= mondayOf(P.start)).length;
function nextMonday() { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); return d.toLocaleDateString('sv-SE'); }
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const wk = () => trainingMonday(db,today());
const progWeek = key => weekOf(key, db.shifts);
const week = () => progWeek(wk());
const prevFatigue = key => (db.fatigue[addDays(key, -7)] || {}).count || 0;
const light = key => isLight(progWeek(key), prevFatigue(key));
const fmt = n => (Math.round(n * 10) / 10).toString().replace('.', ',');
const shortDate = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const exById = id => P.sessions.flatMap(s => s.ex).find(e => e.id === id);
// Série i, en créant les précédentes si besoin (sinon la sauvegarde contient des trous)
function setAt(arr, i) { while (arr.length <= i) arr.push({}); return arr[i]; }

function logFor(key, sid) {
  const k = key + '|' + sid;
  return db.logs[k] || (db.logs[k] = { ex: {} });
}

// Alerte des zones suivies sur un exercice, pour la séance en cours
// Étiquettes de morphologie et d'antécédents du profil : consignes des variantes et variantes interdites
const profTags = () => (db.profile && db.profile.morpho ? morphoTags(db.profile.morpho, MORPHO) : []);
// Exercices d'une séance du programme p avec les remplacements du jour (log.swap) et le suivi des genoux (e.rehab, e.plan)
// Séance commencée : réglages figés, inutile de relire l'état du suivi
const exsOf = (s, log, p = P) => { const r = log?.start || log?.done ? db.rehab : kneesOf(p); return kneeExs(s, log, r, LIBRARY, profTags(), kneeSids(p, r)); };
const guardOf = (e, sid, key = wk()) => guard(db.logs, kneeZones(db.profile.trackedZones || [], e), e, sid, key, Date.now(), plannedSets, exsOf);

// Objectif de l'exercice pour la semaine key (par défaut la semaine en cours ; semaine prochaine dans l'aperçu)
function hintFor(e, sid, key = wk()) {
  const hint = hintOne(e, sid, key), others = e.plan && hint.rise ? exsOf(P.sessions.find(s => s.id === sid), db.logs[key + '|' + sid]).filter(x => x.plan && x.id !== e.id) : [];
  if (others.some(x => hintOne(x, sid, key).rise)) hint.text += ' Un seul exercice à la fois.';
  return hint;
}
// Fourchette du jour d'une séance passée ; jours où l'exercice a été fait avant la séance k, semaines allégées comprises
const rangeThen = (t, e) => { const r = String(db.logs[t.k].trendMeta?.[e.id]?.range || '').split('-').map(Number); return r.length === 2 && r.every(Number.isFinite) ? r : rangeFor(progWeek(t.key), e); };
function seenDays(id, k) {
  const now = db.logs[k]?.start || Infinity;
  return [...new Set(Object.entries(db.logs).filter(([x, l]) => x !== k && x.slice(0, 10) <= k.slice(0, 10) && !(l.start > now) && doneSets(l.ex[id]).length).map(([x, l]) => calendarDate(l) || x.slice(0, 10)))].sort();
}
const inPair = (sid, id) => { const ex = P.sessions.find(s => s.id === sid)?.ex || [], i = ex.findIndex(x => x.id === id); return i >= 0 && !!(ex[i].pair || ex[i - 1]?.pair); };
// Changements de place d'un exercice : un par séance de keys (comparée à la précédente), puis un pour le programme actuel. Une même séance du programme seulement
function placeShifts(keys, id, sid) {
  const at = k => (db.logs[k].recorded || P.sessions.find(s => s.id === k.split('|')[1]))?.ex || [], all = keys.filter(k => k.endsWith('|' + sid)), now = P.sessions.find(s => s.id === sid)?.ex || [];
  return [...keys.map(k => { const i = all.indexOf(k); return i > 0 && movedIn(at(all[i - 1]), at(k), id); }), !!all.length && movedIn(at(all.at(-1)), now, id)];
}
function hintOne(e, sid, key) {
  const found = pastTimes(db.logs, e, sid, key, Date.now()), kept = kneePast(found, db.logs, e, sid, db.rehab, key, Date.now(), db.daily), all = kept.filter(t=>{
    if (!e.big || e.noFail || e.plan) return true;
    const now=progWeek(key), then=progWeek(t.key);
    if (![now,then].some(w=>mesoOf(w).adapt?.kind==='force')) return true;
    const range=db.logs[t.k].trendMeta?.[e.id]?.range || rangeFor(then,e).join('-');
    return range===rangeFor(now,e).join('-');
  });
  // Séance suivie : effort jugé sur le RIR visé ce jour-là, qui a pu changer avec la phase
  const target = t => (db.logs[t.k].knees?.adj && db.logs[t.k].trendMeta?.[e.id]?.target) || rirFor(progWeek(t.key), e, prevFatigue(t.key));
  const { past, efforts, guard: alert } = applyGuard(all, all.map(t => effortOf(t.sets, target(t))), guardOf(e, sid, key));
  const last = past[past.length - 1];
  const aid = isAid(e.id), hint = (aid ? aidHint : progressionHint)(last && last.sets, { range: rangeFor(progWeek(key), e), need: last ? setsFor(progWeek(last.key), e, prevFatigue(last.key)) : e.s, inc: incFor(e), light: light(key), past: past.map(t => t.sets), efforts, guard: alert, n: plannedSets(key, e), unit: e.unit, stopped: last?.stopped });
  if (found.length && !kept.length && !e.unit) {
    const kg = Math.max(...found.at(-1).sets.map(s => s.kg));
    hint.text = `Charge à trouver, légère et contrôlée. Avant l'adaptation : ${kg ? fmt(kg) + ' kg' : 'poids du corps'}.`;
  }
  if (!last && e.formatChanged && !e.unit && !e.rehab && alert.state==='ok') {
    const old = lastReference(Object.fromEntries(Object.entries(db.logs).filter(([k])=>k.endsWith('|'+sid) && k.slice(0,10)<e.since)),e.id);
    const kg = old?.sets.at(-1)?.kg;
    if (Number.isFinite(kg)) {
      hint.kg=kg;
      hint.text='Nouveau format : repère '+fmt(kg)+' kg.';
      hint.say=['C’est ta dernière charge. Fais une séance complète, et je te donne un objectif précis la prochaine fois.'];
    }
  }
  const m=mesoOf(progWeek(key)), ease=m.adapt?.kind==='ease' && m.from===progWeek(key);
  if (ease && !light(key) && alert.state==='ok' && !alert.exit && !e.unit) {
    hint.kg=last?.sets[0]?.kg ?? null;
    hint.target=null;
    hint.text='Reprise progressive. Ajuste la charge au RIR cible, sans hausse.';
    hint.say=['On remonte en douceur : des reps propres, et la progression suivra.'];
  }
  hint.blockAdvice = ease || light(key) || alert.state !== 'ok' || alert.exit;
  // Hausse, échec, recul, arrêt ou nouvelle fourchette (choix de l'utilisateur, 31/12/2026). Jamais sur un exercice suivi pour les genoux
  const log = db.logs[key + '|' + sid];
  if (last && !hint.blockAdvice && last.stopped === undefined && !e.unit && !e.jump && !e.rehab && !e.plan) {
    const moved = placeShifts(past.map(t => t.k), e.orig || e.id, sid), move = (aid ? aidMove : nextMove)(past.map((t, i) => ({ date: calendarDate(db.logs[t.k]) || t.key, sets: t.sets, range: rangeThen(t, e), target: db.logs[t.k].trendMeta?.[e.id]?.target || target(t), effort: efforts[i], move: db.logs[t.k].move?.[e.id], moved: moved[i] })),
      { range: rangeFor(progWeek(key), e), n: plannedSets(key, e), inc: incFor(e), moved: moved.at(-1), rise: aid ? !!hint.up : hint.kg > Math.max(...last.sets.map(s => s.kg)), choice: log?.volume?.[e.id] === 'load' ? { a: 'up', code: 'jump' } : log?.move?.[e.id],
        phase: practicePhase(db.profile.since, today())?.key, pause: inPair(sid, e.id) ? undefined : e.rest,
        today: (log && sessionStartDay(log)) || (key > wk() ? key : today()), seen: seenDays(e.id, key + '|' + sid) });
    if (move) { hint.move = move; if (move.text) Object.assign(hint, { kg: move.kg, target: move.target, text: move.text, noRir: false }); }
  }
  // Suivi des genoux, en dernier : objectif retenu si une règle plus prudente ne le retient pas déjà. Aucune série ajoutée ni étalonnage
  if (e.rehab) {
    const p = planOn(), knee = strictest(kneeVerdict(db.logs, db.rehab, e, sid, key, Date.now(), db.daily), p && !p.pause && planNow()), only = !hint.blockAdvice;
    // Semaine allégée ou reprise progressive : leur charge ne lit pas last.stopped
    if ((e.plan || p) && hint.kg > last?.stopped) Object.assign(hint, { kg: last.stopped, target: null, text: `Pas plus de ${kneeKg(last.stopped)}, charge de ta dernière séance arrêtée ou douloureuse. Aucune hausse.` });
    if (aid) { delete hint.move; return { ...hint, ...(last && { kg: Math.max(hint.kg, ...last.sets.map(s => s.kg || 0)), target: null, noRir: false, text: 'Même aide que la dernière fois, mêmes reps, sans la baisser.' }), knee, kneeOnly: only, blockAdvice: true }; }
    const step = e.plan && (e.jump || (only && knee.state !== 'review')) && planHint(e, last, db.logs[last?.k]);
    return { ...(step || (only ? capHint(hint, knee, last, plannedSets(key, e), e.unit) : hint)), ...(e.rehab.hold && last && { kg: Math.max(...last.sets.map(s => s.kg || 0)) }), knee, kneeOnly: only, blockAdvice: true };
  }
  const choice=db.logs[key+'|'+sid]?.plateau?.[e.id];
  if (choice?.action==='ease' && !hint.blockAdvice) {
    delete hint.move;
    hint.kg=choice.target;
    hint.text='Décharge du jour : '+String(choice.target).replace('.',',')+' kg (−10 %).';
    hint.say=['Tu lèves le pied pour mieux repartir : soigne chaque rep. Saisis la charge réellement utilisée.'];
    hint.target=null;
    hint.blockAdvice=true;
  }
  // Série ajoutée dans cette séance (choix de l'utilisateur, 20/12/2026) : même charge, haut de fourchette puis bas sur la nouvelle
  if (db.logs[key+'|'+sid]?.volume?.[e.id]==='add' && last && !hint.blockAdvice) {
    const kg=last.sets[0]?.kg;
    hint.kg=kg; hint.cut=false; delete hint.move;
    hint.target=addedSetTarget(rangeFor(progWeek(key),e),plannedSets(key,e));
    hint.text='Série bonus : '+hint.target.join('-')+(kg?' à '+fmt(kg)+' kg.':' au poids du corps.');
    hint.say=['Une série de plus à la même charge. Ton défi : garder la même qualité jusqu’à la dernière.'];
  }
  // Série retirée dans cette séance : un palier de plus, on repart en bas de fourchette comme après une hausse de charge
  if (db.logs[key+'|'+sid]?.volume?.[e.id]==='cut' && last && !hint.blockAdvice) {
    const kg=last.sets[0]?.kg;
    hint.kg=+(kg+incFor(e)).toFixed(2); hint.cut=false; hint.target=null; delete hint.move;
    hint.text='Série retirée : '+plannedSets(key,e)+' séries à '+fmt(hint.kg)+' kg'+(kg?'':' de lest')+', repars à '+rangeFor(progWeek(key),e)[0]+' reps.';
    hint.say=['Moins de séries, mais plus lourdes : mets toute ton attention sur chacune.'];
  }
  return hint;
}

// Changer le nombre de séries : exercice du programme à n séries, bilan de fatigue récent à 0 ou 1 signal, sans protection,
// semaine normale, pas de modification prévue, dernière séance sans « Arrêt »
const volumeFits = hint => !hint.blockAdvice && !MOVE_FIRST.includes(hint.move?.code);
function volumeReady(e, s, log, key, n) {
  const f = db.fatigue[key] || db.fatigue[addDays(key, -7)];
  return !isAid(e.id) && s.ex.some(x => x.id === e.id) && e.s === n && plannedSets(key, e) === n && !!f && f.count <= 1 && !light(key) &&
    !db.pendingEdit && !log.plateau?.[e.id] && (!log.move?.[e.id] || log.move[e.id].a === 'follow') && volumeFits(hintFor(e, s.id, key)) &&
    pastTimes(db.logs, e, s.id, key, Date.now()).at(-1)?.stopped === undefined; // séance arrêtée : ni série de plus, ni séries plus lourdes
}

// Retour en arrière : 4 à 3 séries plus lourdes (choix de l'utilisateur, 20/12/2026). null : rien à proposer
function cutFor(e, s, log, key = wk()) {
  const phase = practicePhase(db.profile.since, today());
  if (!phase || !volumeReady(e, s, log, key, 4)) return null;
  return cutOffer({ list: s.ex, i: s.ex.findIndex(x => x.id === e.id), n: 4, rows: pastTimes(db.logs, e, s.id, key, Date.now()), phase, ready: true, inc: incFor(e) });
}

// Série de plus proposée au haut de la fourchette (choix de l'utilisateur, 20/12/2026). null : rien à proposer
function volumeFor(e, s, log, key = wk()) {
  const i = s.ex.findIndex(x => x.id === e.id), phase = practicePhase(db.profile.since, today());
  if (!phase || !volumeReady(e, s, log, key, 3)) return null;
  const ready = exsOf(s, log).every(x => x.unit === 's' || (guardOf(x, s.id, key).state === 'ok' && trendFor(x, s.id, key).state !== 'down'));
  if (!ready) return null;
  const rows = pastTimes(db.logs, e, s.id, key, Date.now()).map(t => ({ sets: t.sets, target: rirFor(progWeek(t.key), e, prevFatigue(t.key)),
    range: (db.logs[t.k].trendMeta?.[e.id]?.range || rangeFor(progWeek(t.key), e).join('-')).split('-').map(Number) }));
  return volumeOffer({ list: s.ex, i, n: 3, range: rangeFor(progWeek(key), e), rows, phase, ready, lastAdd: lastVolumeAdd(s.id), today: today(), inc: incFor(e) });
}

// Date du dernier ajout de série dans la séance sid, semaine en cours comprise (null : aucun)
function lastVolumeAdd(sid) {
  let last = null;
  for (const [k, l] of Object.entries(db.logs)) {
    if (!k.endsWith('|' + sid) || !Object.values(l.volume || {}).includes('add')) continue;
    const d = calendarDate(l) || k.slice(0, 10);
    if (!last || d > last) last = d;
  }
  return last;
}

// Nombre de séries de l'exercice dans la séance sid, et dans toutes ses séances s'il est à progression commune
function setVolume(sid, id, sets) {
  const p = JSON.parse(JSON.stringify(db.program)), all = p.linked?.includes(id);
  for (const s of p.sessions) if (all || s.id === sid) for (const x of s.ex) if (x.id === id) x.s = sets;
  // Programme invalide : il serait illisible au prochain lancement, rien n'est enregistré
  if (validateProgram(p).length) { alert('Changement impossible : le programme obtenu ne serait pas valide.'); return false; }
  db.program = p;
  return true;
}

// Séries avant et après un choix qui modifie le programme
const VOLUME_SETS = { add: [3, 4], cut: [4, 3] };
const VOLUME_DONE = {
  add: 'Série ajoutée à ton programme : une série de plus à la même charge.', load: 'Hausse de charge choisie pour cette séance.',
  cut: 'Série retirée de ton programme : 3 séries plus lourdes.', keep: '4 séries gardées pour cette séance.'
};
// Panneau de la série de plus ou de moins : proposé avant la 1re série, annulable tant qu'aucune série n'est validée
function volumeActions(e, s, log) {
  const choice = log.volume?.[e.id], busy = log.done || doneSets(log.ex[e.id]).length > 0;
  const undo = busy ? '' : `<button data-a="volume" data-v="undo" data-ex="${e.id}">Annuler le choix</button>`;
  if (choice) return `<div class="banner info">${VOLUME_DONE[choice]}${undo}</div>`;
  const c = busy ? null : cutFor(e, s, log);
  if (c) return `<div class="banner info"><b>Ta dernière série chute nettement depuis 3 séances, alors que tu es en forme.</b><br>Tu peux passer à 3 séries plus lourdes.</div>
    <div class="pe-tools"><button data-a="volume" data-v="cut" data-ex="${e.id}">Passer à 3 séries · ${fmt(c.up)} kg${c.kg ? '' : ' de lest'}</button><button data-a="volume" data-v="keep" data-ex="${e.id}">Garder 4 séries</button></div>`;
  const o = busy ? null : volumeFor(e, s, log);
  if (!o) return '';
  return `<div class="banner info"><b>Haut de fourchette atteint, avec de la réserve sur 3 séances.</b><br>Tu peux ajouter une série à la même charge plutôt que monter.</div>
    <div class="pe-tools"><button data-a="volume" data-v="add" data-ex="${e.id}">Ajouter une 4e série · ${o.kg ? fmt(o.kg) + ' kg' : 'poids du corps'}</button><button data-a="volume" data-v="load" data-ex="${e.id}">Monter à ${fmt(o.up)} kg${o.kg ? '' : ' de lest'}</button></div>`;
}

function bestByWeek(exId) {
  const out = {};
  if (isAid(exId)) return out;
  for (const [k, log] of Object.entries(db.logs)) {
    const key = k.split('|')[0];
    for (const s of doneSets(log.ex[exId])) if (s.kg > 0 && s.reps > 0) out[key] = Math.max(out[key] || 0, e1rm(s.kg, s.reps));
  }
  return out;
}

const skipped = (key, sid) => isSkipped(P.sessions, db.logs, key, sid);
function sessionDone(key, sid) { return !!(db.logs[key + '|' + sid] || {}).done; }

function plannedSets(key, ex) { return setsFor(progWeek(key), ex, prevFatigue(key)); }

// ---------- Dashboard ----------
// Aperçu de la semaine suivante
function viewNextWeek() {
  const back = `<button class="ghost" style="width:100%;min-height:44px" data-a="peek" data-v="0">‹ Semaine en cours</button>`;
  const key = addDays(wk(), 7), from = key < mondayOf(P.start) ? mondayOf(P.start) : key;
  if (db.next && db.next.start <= addDays(key, 6)) return `${back}<h1>Semaine prochaine</h1><div class="banner info">Ton nouveau cycle « ${esc(db.next.name)} » commence le ${esc(frDate(db.next.start))}, en semaine 1.</div>`;
  if (cycleState(from, db.shifts) === 'over') return `${back}<h1>Semaine prochaine</h1><div class="banner info">Le programme sera terminé. ${P.generated ? 'Prépare un nouveau cycle depuis l\'Accueil.' : ''}</div>`;
  const w = progWeek(from), m = mesoOf(w), f = prevFatigue(from);
  let h = `${back}<h1>Semaine ${w} · ${esc(m.name)}</h1><div class="mut" style="margin-bottom:12px">Du ${esc(frDate(from))} au ${esc(frDate(addDays(from, 6)))}. Aperçu : rien ne s'enregistre ici.</div>`;
  if (m.deload) h += `<div class="banner info">Semaine allégée : suis les séries indiquées et ajuste la charge au RIR cible de ${esc(lightTarget(w))}.</div>`;
  else if (f >= 3) h += `<div class="banner high">Semaine allégée anticipée (bilan fatigue : ${f} signaux) : suis les séries indiquées et ajuste la charge au RIR cible.</div>`;
  else if (f === 2) h += `<div class="banner mid">Bilan fatigue : 2 signaux. Séries bonus retirées, RIR 2 au moins.</div>`;
  else if (!db.fatigue[wk()] && key > mondayOf(P.start)) h += `<div class="banner info">Bilan de fatigue pas encore fait : la semaine peut encore devenir allégée.</div>`;
  // Charges : connues seulement quand la même séance de cette semaine est faite (choix de l'utilisateur)
  const started = wk() >= mondayOf(P.start);
  if (canAdvanceWeek(db,today())) {
    if (!db.fatigue[wk()]) h += '<button class="ghost" data-a="go-fatigue">Faire le bilan de fatigue avant de commencer</button>';
    h += `<button class="primary" style="width:100%;min-height:44px;margin:12px 0" data-a="advance-week" data-key="${key}">Commencer cette semaine aujourd’hui</button>`;
  }
  if (db.pendingEdit) h += '<div class="banner info">Si tu commences en avance, les modifications prévues lundi s’appliqueront immédiatement et les objectifs seront recalculés.</div>';
  const saved = db.pendingEdit?.program || baseProgram();
  for (const s of withKneeSession(saved, kneesOf(saved), LIBRARY).sessions) {
    const known = !db.pendingEdit && (!started || sessionDone(wk(), s.id));
    h += `<h2>${esc(s.name)}</h2><div class="card">${known ? '' : '<div class="mut" style="padding-bottom:4px">Charges connues après ta séance de cette semaine.</div>'}${exsOf(s, {}, db.pendingEdit?.program).map(e => { if (e.rehab?.off) return `<div class="row" style="padding:5px 0"><span>${esc(e.n)}</span><span class="mut">Mis de côté</span></div>`; const rr = rangeFor(w, e); return `<div style="padding:5px 0"><div class="row"><span>${esc(e.n)}</span><span class="mut" style="white-space:nowrap">${setsFor(w, e, f)} × ${rangeTxt(rr)}${e.unit === 's' ? ' s' : e.jump ? '' : ` · RIR ${esc(rirFor(w, e, f))}`}</span></div>${known ? `<div class="mut">${esc(hintFor(e, s.id, from).text)}</div>` : ''}</div>`; }).join('')}</div>`;
  }
  return h + back;
}

function viewDash() {
  if (ui.peek) return viewNextWeek();
  const key = wk(), w = week(), m = mesoOf(w), f = prevFatigue(key), t = today();
  const adv = fatigueAdvice(f,w), nd = nextDeload(w);
  const notStarted = t < P.start;
  const isSunday = new Date().getDay() === 0 && !notStarted && key<=t;
  const hello = db.profile.prenom ? `${esc(db.profile.prenom)} · ` : '';
  let h = `<div class="row"><div><div class="mut">${hello}${esc(m.phase || '')}${m.kcal ? ' · ' + esc(m.kcal) : ''}</div><h1>${esc(m.name)} · Semaine ${w}</h1></div><span class="pill">RIR ${esc(rirFor(w, { big: true }, f))}</span></div>`;
  if (notStarted) h += `<div class="banner info">Le programme démarre le ${esc(frDate(P.start))}.</div>`;
  if (key>t) h += `<div class="banner info">Semaine commencée en avance. Les séances seront conservées lundi. La semaine suivante commencera le ${esc(frDate(addDays(key,7)))}.
    ${canUndoAdvance(db,t)?'<button class="ghost" style="width:100%;min-height:44px" data-a="undo-advance">Annuler le démarrage anticipé</button>':''}</div>`;
  h += `<div class="mut" style="margin-bottom:14px">Semaine ${w} sur ${P.weeks}${shiftCount() ? ` · calendrier décalé de ${shiftCount()} sem.` : ''}</div>`;
  h += viewKneeCard() + viewPlanHome() + viewIso();
  if (!notStarted) {
    const choice=pendingBlock(db,t);
    if (m.adapt && (m.adapt.kind!=='ease' || w===m.from) && !light(key)) h+='<div class="banner info">'+esc(adaptLabel(m.adapt,m))+'</div>';
    if (choice)
      h+='<button class="cal-shortcut" data-a="adapt-open" data-from="'+choice.from+'">Bilan et adaptation du prochain bloc <span>›</span></button>';
  }
  const late = backupDue(db, t);
  if (late) h += `<button class="banner info row rowbtn" data-a="export"><span>${late.days === null ? 'Aucune sauvegarde notée' : `Dernière sauvegarde il y a ${late.days} jours`}<br>Toucher pour exporter</span><span class="chev" aria-hidden="true">›</span></button>`;
  { const nd = nutriDay(t); h += `<div class="card"><div class="row"><h2 style="margin:0">Nutrition du jour${nd.goal && nd.base.kcal ? ` · ${nd.day.light ? 'semaine allégée' : nd.day.training ? 'jour ON' : 'jour OFF'}` : ''}</h2><button class="ghost" style="min-height:44px" data-tab="nutri">Ouvrir ›</button></div>${renderMacroRings(nd.t, nd.g)}</div>`; }
  if (m.deload) h += `<div class="banner info">Semaine allégée : suis les séries indiquées et ajuste la charge au RIR cible de ${esc(lightTarget(w))}.</div>`;
  const end = (P.generated || P.manual) ? cycleState(key, db.shifts) : null;
  if (db.next) h += `<div class="banner info"><b>${esc(db.next.name)}</b> · début le ${esc(frDate(db.next.start))}.<button class="ghost" style="width:100%;min-height:44px;margin-top:8px" data-a="next-cancel">Annuler ce nouveau cycle</button></div>`;
  else if (end) h += `<div class="banner info">${end === 'last' ? 'Dernière semaine du programme.' : 'Programme terminé. Les séances restent allégées jusqu\'au nouveau cycle.'}<button class="primary" style="width:100%;min-height:44px;margin-top:8px" data-a="gen-open" data-cycle="1">Préparer un nouveau cycle</button></div>`;
  if (!m.deload && f >= 2) h += `<div class="banner ${adv.level}">Bilan de la semaine dernière : ${f} signaux. ${esc(adv.text)}</div>`;
  if (isSunday && !db.fatigue[key]) h += `<button class="banner info row rowbtn" data-a="go-fatigue"><span>C'est dimanche : fais ton bilan de fatigue</span><span class="chev" aria-hidden="true">›</span></button>`;
  if (P.daily) {
    const done = !!(db.daily[t] || {}).oiseau;
    h += `<h2>Priorité quotidienne</h2><div class="card row"><div><div>${esc(P.daily.n)}</div>${P.daily.detail ? `<div class="mut">${esc(P.daily.detail)}</div>` : ''}</div><button class="check ${done ? 'on' : ''}" data-a="oiseau" aria-label="Fait aujourd'hui">${done ? '✓' : ''}</button></div>`;
  }
  const next = notStarted ? null : nextSession(P.sessions, db.logs, key, t);
  h += `<h2>Cette semaine</h2><div class="card week">${P.sessions.map(s => {
    const log = db.logs[key + '|' + s.id] || {};
    return s === next ? viewNext(s, key, t) : `<button class="weekrow" data-a="open-session" data-sid="${s.id}"><span class="dot ${skipped(key, s.id) ? 'skip' : log.done ? 'done' : ''}"></span><span>${esc(s.name)}</span><span class="mut">${skipped(key, s.id) ? 'Non faite' : log.done ? 'Faite' : log.start ? 'Commencée' : esc(s.focus || '')}</span><span class="chev" aria-hidden="true">›</span></button>`;
  }).join('')}</div>`;
  h += `<button style="width:100%;min-height:44px;margin-top:12px" data-a="peek" data-v="1">Voir la semaine prochaine ›</button>`;
  h += `<div class="mut" style="margin-top:12px">${nd ? `Prochaine semaine allégée : S${nd}` : `${P.mesos.some(m => m.deload) ? 'Plus de semaine allégée prévue' : 'Semaine allégée seulement si le bilan de fatigue le demande'} · fin du programme en S${P.weeks}.`}</div>`;
  return h;
}

// ---------- Workout ----------
// Temps écoulé depuis start : « 24 min », « 1 h 05 »
const sinceTxt = start => { const m = Math.max(0, Math.floor((Date.now() - start) / 60000)); return m < 60 ? m + ' min' : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
// Accueil : prochaine séance ouverte dans la semaine, avec son bouton
function viewNext(s, key, t) {
  const log = db.logs[key + '|' + s.id] || { ex: {} }, { exs, total, done } = sessionCount(key, s, log), many = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
  const day = log.start && sessionStartDay(log), rank = d => (d + 6) % 7, now = rank(new Date(t + 'T12:00:00').getDay());
  // Jour annoncé s'il reste à venir dans la semaine en cours
  const later = s.dow !== undefined && key <= t && rank(s.dow) > now ? ' · ' + new Date(addDays(mondayOf(t), rank(s.dow)) + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long' }) : '';
  const label = day === t ? `Séance en cours · <span id="since" data-start="${log.start}">${sinceTxt(log.start)}</span>` : day ? 'Commencée le ' + dayMonth(day) : s.dow !== undefined && rank(s.dow) === now ? 'Séance du jour' : 'Prochaine séance' + later;
  const tips = day ? [] : (P.advice || []).filter(a => !a.s || a.s.includes(s.id));
  return `<div class="weeknext" role="group" aria-label="${esc(s.name)}"><div class="mut">${label}</div><div class="disp">${esc(s.name)}</div><div class="mut">${day ? `${many(done, 'série')} sur ${total}` : exs.length ? `${many(exs.length, 'exercice')} · ${many(total, 'série')}` : 'Aucun exercice prévu cette semaine'}</div>
    ${day ? `<div class="bar"><div style="width:${total ? Math.round(done / total * 100) : 0}%"></div></div>` : ''}${tips.map(a => `<div class="tip">${esc(a.t)}</div>`).join('')}<button class="primary" data-a="dash-go" data-sid="${s.id}">${day ? 'Reprendre' : 'Démarrer'}</button></div>`;
}

// Même séance proposée que sur l'Accueil. Semaine finie : la première
function defaultSid() {
  return (nextSession(P.sessions, db.logs, wk(), today()) || P.sessions.find(s => !sessionDone(wk(), s.id) && !skipped(wk(), s.id)) || P.sessions[0])?.id ?? null;
}

// Pages : un exercice, ou un superset de deux (pagesOf). exs = exercices du jour à au moins une série, dans l'ordre. total et done : séries de travail
function sessionCount(key, s, log) {
  const pages = pagesOf(exsOf(s, log), e => plannedSets(key, e)), exs = pages.flat();
  let total = 0, done = 0;
  for (const e of exs) { const n = plannedSets(key, e); total += n; done += doneSets((log.ex[e.id] || []).slice(0, n)).length; }
  return { pages, exs, total, done };
}

function sessionState() {
  const key = wk(), w = week();
  const sid = ui.sid || (ui.sid = defaultSid());
  const s = P.sessions.find(x => x.id === sid);
  const log = logFor(key, sid);
  const { pages, exs, total, done } = sessionCount(key, s, log);
  if (!ui.open || !exs.some(e => e.id === ui.open)) ui.open = (exs.find(e => doneSets(log.ex[e.id]).length < plannedSets(key, e)) || exs[0])?.id ?? null;
  return { key, w, f: prevFatigue(key), sid, s, log, exs, pages, total, done, pct: total ? Math.round(done / total * 100) : 0 };
}

// Séries non faites : accord demandé avant de clore la séance (échauffement non compté)
const okToFinish = ({ sid, log, total, done }) => total === done || (sid !== KNEE_SID && !hasSets(log) ? confirm('Aucune série validée. Marquer cette séance comme non faite ? Tu pourras la rajouter plus tard.') : confirm(`Il reste ${total - done} ${total - done > 1 ? 'séries' : 'série'} sur ${total}. Terminer quand même ?`));

// ---------- Lexique ----------
// Mots de l'appli expliqués en deux phrases (choix de l'utilisateur, 30/12/2026). Le mot touché s'ouvre, les autres restent repliés
const LEXIQUE = {
  rir: ['RIR', 'Répétitions en réserve : combien tu aurais encore pu en faire, proprement, à la fin de la série. RIR 2 : il en restait deux. Celui de la dernière série décide de la suite.'],
  rm: ['1RM et e1RM', 'La charge la plus lourde que tu pourrais soulever une seule fois. L\'appli l\'estime (e1RM) avec ta charge et tes répétitions, sans test.'],
  meso: ['Mésocycle', 'Une étape de ton programme, de quelques semaines, avec ses répétitions et son RIR visé. Les étapes se suivent pour varier le travail.'],
  pdc: ['PDC', 'Poids du corps : la série est faite sans charge ajoutée.'],
  stop: ['Arrêt', 'Série interrompue : douleur, crampe ou imprévu. Ses répétitions sont gardées, mais elle ne fait pas monter ton objectif, et la fois suivante l\'appli ne propose pas plus lourd.']
};
const lex = (k, label, cls = '') => `<button type="button" class="lex ${cls}" data-a="lex" data-v="${k}" aria-haspopup="dialog" aria-label="${esc(label)}, explication">${esc(label)}</button>`;
function openLex(k) {
  const dlg = document.createElement('dialog'), [name, text] = LEXIQUE[k];
  dlg.className = 'hist-dialog'; dlg.setAttribute('aria-labelledby', 'lex-title');
  dlg.innerHTML = `<div class="row"><h1 id="lex-title">${name}</h1><button class="ghost" data-cancel>Fermer</button></div><p>${text}</p>${Object.entries(LEXIQUE).filter(([x]) => x !== k).map(([, [n, t]]) => `<details class="more"><summary>${n}</summary><p style="margin:0 0 8px">${t}</p></details>`).join('')}`;
  dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
  dlg.onclose = () => dlg.remove();
  document.body.appendChild(dlg); dlg.showModal();
}

const rangeTxt = r => [...new Set(r)].join('-'); // fourchette, ou un seul nombre si les deux bornes sont égales
const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// Check-in articulaire d'une séance terminée, pour les zones suivies du profil
// État d'une zone avant la séance ouverte : 'ok', 'watch' ou 'protect'
const zoneState = z => guard(db.logs, [z], { joints: z.tags.filter(t => t.startsWith('joint:')).map(t => t.slice(6)), patterns: z.tags.filter(t => t.startsWith('pattern:')).map(t => t.slice(8)) }, ui.sid, wk(), Date.now(), plannedSets, exsOf).state;
const allAnswered = log => (db.profile.trackedZones || []).every(z => (log.checkin || {})[z.id] !== undefined);

function viewJoints(log) {
  const v = log.checkin || {};
  // Les zones en protection d'abord, pour penser à les valider
  const all = (db.profile.trackedZones || []).map(z => ({ ...z, hot: zoneState(z) === 'protect' })), zones = [...all.filter(z => z.hot), ...all.filter(z => !z.hot)];
  if (!log.done || !zones.length) return '';
  return `<div class="card" id="joints" style="margin-top:12px"><div class="disp">Check-in articulaire</div><div class="mut">Facultatif. Enregistré dès que tu touches.</div>${zones.map(z => `<div class="${z.hot ? 'banner high' : ''}" style="margin:12px 0 0">${esc(z.label)}${z.hot ? ' : en protection, pense à la noter' : ''}</div><div class="lvls" role="group" aria-label="${esc(z.label)}">${['Rien', 'Gêne', 'Douleur'].map((l, n) => `<button class="lvl${n} ${v[z.id] === n ? 'on' : ''}" data-a="checkin" data-z="${z.id}" data-v="${n}" aria-pressed="${v[z.id] === n}">${v[z.id] === n ? '✓ ' : ''}${l}</button>`).join('')}</div>`).join('')}</div>`;
}

const oddOf = (w, log, exs) => oddSets(exs.map(e => ({ e, range: rangeFor(w, e), sets: log.ex[e.id] })));

// Vue d'ensemble de la séance : un exercice par ligne, on touche pour ouvrir la page séance
const TREND_NAMES = { up: 'Progression', build: 'Consolidation', steady: 'Maintien', plateau: 'Plateau potentiel', down: 'Régression', protect: 'Protection', pause: 'Comparaison en pause', none: 'Historique insuffisant' };
function captureTrendMeta({s, log, exs, key, w, f}) {
  if (s.id === KNEE_SID) log.recorded ||= { ...s, ex: exsOf(s, log) }; // terminée sans avoir commencé
  log.plannedCount=baseProgram().sessions.length;
  log.trendMeta = Object.fromEntries(exs.map(e => [e.id, {
    n: plannedSets(key,e), range: rangeFor(w,e).join('-'), target: rirFor(w,e,f)
  }]));
}

function trendFor(e, sid, key = wk(), logs = db.logs) {
  if (hasAdj(e.rehab)) return { ...exerciseTrend([]), state: 'pause', reason: 'Exercice adapté par le suivi des genoux. Comparaison en pause.' };
  const fatigue = Math.max(prevFatigue(key), db.fatigue[key]?.count || 0);
  // Inclure le bilan articulaire du jour, même après la dernière séance terminée.
  const g = guard(logs, kneeZones(db.profile.trackedZones || [], e), e, sid, addDays(key,7), Date.now(), plannedSets, exsOf), history = [];
  const shared = sharedExercise(P,e);
  let place;
  for (const k of g.order) {
    const [day, id] = k.split('|'), log = logs[k];
    if (!Object.values(log.ex).some(a => doneSets(a).length)) continue; // séance sans aucune série : rien à comparer, l'historique continue
    if (g.before[k] !== 'ok') { history.length = 0; continue; }
    if (log.plateau?.[e.id]?.action==='ease' || hasAdj(log.knees?.adj?.[e.orig || e.id]) || !referenceAllowed(P,e,sid,id,day,log)) continue;
    if ((!shared && id !== sid && id !== e.resumeSid) || log.light || (day === key && !log.done)) continue;
    const session = log.recorded || P.sessions.find(x => x.id === id);
    if (!session) continue;
    const item = exsOf(session, log).find(x => x.id === e.id);
    if (!item && !log.ex[e.id] && !log.swap?.[e.orig || e.id]) continue;
    const w = progWeek(day), f = prevFatigue(day);
    if (!item || !log.done || !log.ex[e.id]) {
      if (log.done || log.start || doneSets(log.ex[e.id]).length) history.push(null);
      continue;
    }
    // Place changée dans la séance : la comparaison repart de zéro
    if (id === sid) { if (place && movedIn(place, session.ex, e.orig || e.id)) history.length = 0; place = session.ex; }
    const meta = log.trendMeta?.[e.id];
    const range = rangeFor(w,item), n = plannedSets(day,item);
    if (e.big && !e.noFail && [w,progWeek(key)].some(i=>mesoOf(i).adapt?.kind==='force') &&
        (meta?.range || range.join('-'))!==rangeFor(progWeek(key),e).join('-')) continue;
    const savedRange = typeof meta?.range === 'string' ? meta.range.split('-').map(Number) : null;
    const row = trendRow(log.ex[e.id], Number.isInteger(meta?.n) ? meta.n : n,
      savedRange?.length === 2 && savedRange.every(Number.isFinite) ? savedRange : range,
      typeof meta?.target === 'string' ? meta.target : rirFor(w,item,f), day, isAid(e.id));
    // Jour réel affiché : une semaine démarrée en avance range la séance sous le lundi suivant
    history.push(row && {...row, date:calendarDate(log) || day});
  }
  if (place && movedIn(place, P.sessions.find(x => x.id === sid)?.ex || [], e.orig || e.id)) history.length = 0;
  const trend = exerciseTrend(history, { protection: g.state, fatigue, light: light(key) });
  const last = trend.rows.at(-1);
  if (g.state === 'ok' && last && !light(key) && (last.n !== plannedSets(key,e) || last.range !== rangeFor(progWeek(key),e).join('-'))) return exerciseTrend([]);
  return trend;
}

// Repos ajouté ou retour en bas de fourchette suivi : noté dès la 1re série validée, oublié si plus aucune ne l'est
function rememberMove(log, e, sid) {
  if (log.done || !e) return;
  const old = log.move?.[e.id];
  if (!doneSets(log.ex[e.id]).length) { if (old?.a === 'follow') delete log.move[e.id]; return; }
  const code = old ? '' : hintFor(e, sid).move?.code;
  if (code === 'rest' || code === 'low') (log.move ||= {})[e.id] = { a: 'follow', code };
}

// Une entrée par exercice dans le journal de séance. Aucun conseil inventé à la relecture.
function rememberStart(log, e, sid) {
  if (log.done || !e || e.unit === 's') return;
  const sets = log.ex[e.id] || [];
  if (sets.slice(1).some(x => x?.done)) return;
  if (!sets[0]?.done) { if (log.decisions) delete log.decisions[e.id]; return; }
  const hint = hintFor(e,sid), alert = guardOf(e,sid);
  log.decisions ||= {};
  const key = wk(), w = progWeek(key), n = plannedSets(key,e);
  const goal = `${n} × ${rangeFor(w,e).join('–')} rép.${e.jump ? '' : ` · RIR ${rirFor(w,e,prevFatigue(key))} à la dernière série.`} ${hint.text}`;
  const entry = log.decisions[e.id] ||= { goal, session:P.sessions.find(s=>s.id===sid)?.name };
  if (alert.state !== 'ok') entry.warning = (alert.state === 'watch' ? 'Surveillance' : 'Protection')+' · '+alert.labels.join(', ');
  else if (hint.knee?.state === 'review') entry.warning = 'Charge à revoir · '+hint.knee.text;
  entry.advice = n > 1 ? adviceText(e,sets,hint) : '';
}

function finishJournal({log, exs, sid, key}) {
  if (!log.done) return;
  log.decisions ||= {};
  for (const e of exs) {
    if (e.unit === 's' || !doneSets(log.ex[e.id]).length) continue;
    const entry = log.decisions[e.id] ||= {};
    const t = trendFor(e,sid,key);
    const tags = exTags(e);
    entry.joints = (db.profile.trackedZones || []).filter(z => z.tags.some(tag=>tags.includes(tag)) && log.checkin?.[z.id] > 0)
      .map(z => z.label+' · '+(log.checkin[z.id] === 2 ? 'Douleur' : 'Gêne')).join(', ');
    entry.state = t.state;
    entry.reason = t.reason;
    if (log.plateau?.[e.id]?.action==='ease' && t.state!=='protect') {
      entry.state='light'; entry.reason='Décharge ponctuelle. Volume conservé, hors progression.';
    }
    if (log.light && t.state !== 'protect') {
      entry.state = 'light'; entry.reason = 'Séance exclue de la comparaison.';
    }
  }
}

function decisionJournal(id) {
  if (!id) return '';
  const all = Object.entries(db.logs).filter(([,l])=>l.done)
    .sort(([a,x],[b,y])=>a.slice(0,10).localeCompare(b.slice(0,10)) || (x.start || Date.parse(x.date) || 0)-(y.start || Date.parse(y.date) || 0));
  const items = [];
  for (let i=all.length-1; i>=0; i--) {
    const [k,l] = all[i], [key,sid] = k.split('|');
    if (!doneSets(l.ex[id]).length) continue;
    const s = l.recorded || P.sessions.find(x=>x.id===sid), entry = l.decisions?.[id] || {};
    const saved = typeof entry.reason === 'string';
    let {state, reason} = entry;
    if (!saved) {
      const e = s && exsOf(s,l).find(x=>x.id===id);
      if (!e) { state = 'none'; reason = 'Paramètres de cet ancien exercice indisponibles.'; }
      else {
        const past = Object.fromEntries(all.slice(0,i+1));
        for (const [name,other] of Object.entries(db.logs)) if (!other.done && name.split('|')[0]<key) past[name]=other;
        ({state,reason} = trendFor(e,sid,key,past));
        if (l.light && state !== 'protect') { state='light'; reason='Séance exclue de la comparaison.'; }
      }
    }
    const label = state === 'light' && l.plateau?.[id]?.action==='ease' ? 'Décharge ponctuelle' : state === 'light' ? 'Semaine allégée' : Object.hasOwn(TREND_NAMES,state) ? TREND_NAMES[state] : TREND_NAMES.none;
    const field = (title,value) => value ? `<div style="margin-top:6px"><b>${title}</b> · ${esc(value)}</div>` : '';
    const date = isDate(l.date) ? frDate(l.date) : 'Semaine du '+frDate(key);
    items.push(`<details class="more"><summary><span>${esc(date)} · ${Object.hasOwn(TREND_NAMES,state) ? trendSign(state)+' ' : ''}${label}${saved ? '' : ' · Reconstitué'}</span></summary>
      <div class="mut">${esc(entry.session || s?.name || sid)}${stepOf(l,id) && ' · étape '+stepOf(l,id)}${l.corrected?.[id] && saved ? ' · Conseil d’origine, avant correction' : ''}</div>
      ${field('Objectif de départ',entry.goal)}${field('Alerte au départ',entry.warning)}
      ${field('Après la première série',entry.advice || (entry.goal ? 'Aucun ajustement proposé.' : ''))}
      ${field('Bilan articulaire',entry.joints)}${field('Fin de séance',reason)}</details>`);
  }
  return '<h2>Journal des décisions</h2><div class="card">'+(items.join('') || '<div class="mut">Le journal apparaîtra après ta première séance terminée.</div>')+'</div>';
}

// Signe coloré, toujours suivi du nom : la couleur n'est jamais le seul repère. Consolidation : flèche inclinée par le style
const TREND_SIGNS = { up: '↑', build: '↑', steady: '=', plateau: '!', down: '↓', protect: '+', pause: '–', none: '?' };
const trendSign = state => `<i class="tsign t-${state}" aria-hidden="true">${TREND_SIGNS[state]}</i>`;
function trendBadge(t) {
  return `<span class="trend t-${t.state}">${trendSign(t.state)}${TREND_NAMES[t.state]}</span>`;
}

function plateauActions(e,s,log,w,t) {
  const choice=log.plateau?.[e.id], busy=log.done || doneSets(log.ex[e.id]).length>0;
  if (choice) {
    if (!busy && (guardOf(e,s.id).state!=='ok' || light(wk()))) return '<button data-a="plateau" data-v="undo" data-ex="'+e.id+'">Annuler le choix suspendu</button>';
    const label=choice.action==='ease'?'Décharge pour cette séance. Volume conservé, progression calculée hors décharge.':'Objectif maintenu pour cette séance.';
    return '<div class="banner info">'+label+(busy?'':'<button data-a="plateau" data-v="undo" data-ex="'+e.id+'">Annuler le choix</button>')+'</div>';
  }
  // Nombre de séries changé pour cette séance : pas de décharge en plus
  if(t.state!=='plateau' || VOLUME_SETS[log.volume?.[e.id]]) return '';
  const options=plateauOptions(t,!volumeFits(hintFor(e,s.id)),busy); // plateau vu par nextMove() : choix dans l'encadré du coach
  if(!options) return '';
  const button=(v,label)=>'<button data-a="plateau" data-ex="'+e.id+'" data-v="'+v+'">'+esc(label)+'</button>';
  const variants=swapOptions(e,s,log,w);
  return '<div class="pe-tools">'+button('keep','Garder mon objectif')+
    (options.target?button('ease','Décharge ponctuelle · −10 % ('+String(options.target).replace('.',',')+' kg)'):'')+
    (variants?.length?button('swap','Voir les variantes compatibles'):'')+
    '</div><p class="mut">Aucune charge saisie ne sera modifiée. La décharge exclut cet exercice des références de progression pour cette séance.</p>';
}

function trendCard(e, s, log, w) {
  if (e.unit === 's') return '';
  const t = trendFor(e,s.id), rows = t.rows;
  const num = v => v == null ? '—' : fmt(v);
  const actions=plateauActions(e,s,log,w,t);
  // Choix de plateau : badge, raison et choix visibles, tableau replié (les séries restent près du haut)
  let h = actions ? `<div class="more">${trendBadge(t)}<p style="margin:6px 0">${esc(t.reason)}</p><details class="more"><summary>Voir les séances comparées ›</summary>`
    : `<details class="more"><summary>${trendBadge(t)}</summary><p>${esc(t.reason)}</p>`;
  if (rows.length) {
    const line = (label,fn) => `<tr><th style="text-align:left">${label}</th>${rows.map(r => '<td>'+esc(fn(r))+'</td>').join('')}</tr>`;
    h += '<table style="width:100%;font-size:13px;text-align:right"><caption>Séances terminées</caption>' +
      line('Date', r => shortDate(r.date)) +
      line(isAid(e.id) ? 'Aide (kg)' : 'Charge (kg)', r => r.kg === null ? 'Mixte' : r.kg ? num(r.kg) : 'Corps') +
      line('Répétitions', r => r.reps) + line('RIR moyen', r => num(r.rir)) + line('RIR min.', r => num(r.min)) +
      line('RIR cible', r => r.target || '—') + (isAid(e.id) ? '' : line('Volume (kg)', r => num(r.volume || null)) +
      line(lex('rm','1RM estimé'), r => num(r.best || null))) + line('Dernière série vs 1re (rép.)', r => r.gap === null ? '—' : r.gap > 0 ? '+'+r.gap : r.gap) + '</table>';
    if (rows.some(r => r.rir === null)) h += '<p>RIR incomplet : pour les séances concernées, seules les charges et les répétitions sont comparées.</p>';
    if (rows.some(r => r.calibrated)) h += '<p>Pour comparer les séances, ce tableau s’arrête au point d’estimation de chaque étalonnage. L’historique inclut toutes les répétitions.</p>';
  }
  return h + '</details>' + (actions ? actions + '</div>' : '');
}

// Tendance de chaque exercice du programme ; une seule fois s'il est commun à plusieurs séances
function programTrends() {
  const out = [], seen = new Set();
  for (const s of P.sessions) for (const e of exsOf(s, db.logs[wk()+'|'+s.id] || {ex:{}})) {
    const id = (sharedExercise(P,e) ? '' : s.id+'|') + e.id;
    if (seen.has(id) || e.unit === 's' || !plannedSets(wk(),e)) continue;
    seen.add(id);
    out.push({ e, s, trend: trendFor(e,s.id) });
  }
  return out;
}
function trendSummary() {
  const groups = {};
  for (const { e, s, trend } of programTrends()) (groups[trend.state] ||= []).push(e.n+' · '+s.name);
  const count = groups.down?.length || 0, f = db.fatigue[wk()] || db.fatigue[addDays(wk(),-7)];
  const note = !count ? '' : !f ? 'Pense à compléter ton bilan de fatigue.' : count > 1 && f.count >= 2 ? 'Plusieurs exercices en baisse. Consulte les conseils de récupération du bilan de fatigue.' : 'Vérifie la charge, l’exécution et les gênes sur les exercices en baisse.';
  return '<h2>Tendances par exercice</h2><div class="card">' + Object.keys(TREND_NAMES).filter(k => groups[k]).map(k =>
    `<details class="more"><summary>${trendBadge({state:k})}<span>&nbsp;· ${groups[k].length}</span></summary>${groups[k].map(n=>'<div class="mut">'+esc(n)+'</div>').join('')}</details>`).join('') + (note ? '<p>'+note+'</p>' : '') + '</div>';
}

function showSessionEnd(current) {
  const {log,exs,sid,key}=current;
  if (skipped(key,sid)) { render(); return window.scrollTo(0,0); } // rien à fêter
  const typo=oddOf(week(),log,exs).length;
  if (!typo && allAnswered(log)) return celebrate(log);
  render();
  if (typo) window.scrollTo(0,0);
  else $('#joints').scrollIntoView({block:'center'});
}

// À lire ou à remplir avant de commencer : programme guidé et notes de genou, séance trop proche. Vide sans suivi des genoux
function beforeWork(key, s, log) {
  const knee = !log.start && kneeToday(s, log).plan, soon = knee && kneeSoon(db.logs, Date.now(), knee.role === 'jump', key + '|' + s.id);
  return viewPlanNote(s.id) + (kneeSids(P, db.rehab).includes(s.id) ? viewIso() : '') + viewKneePre(s, log) + (soon ? `<div class="banner mid"><b>⚠ Séance genou trop proche</b><br>${esc(soon)}</div>` : '');
}

// Séance terminée : prochains objectifs, repliés pour garder un écran court. Rien si la semaine suivante n'est pas connue
function viewNextGoals(key, exs, sid, log) {
  const next = addDays(key, 7);
  if (key !== wk() || db.pendingEdit || db.next || next < mondayOf(P.start) || cycleState(next, db.shifts) === 'over') return '';
  const list = exs.filter(e => e.unit !== 's' && !e.jump && doneSets(log.ex[e.id]).length && plannedSets(next, e)).map(e => ({ e, hint: hintFor(e, sid, next) }));
  if (!list.length) return '';
  return `<details class="more card"><summary>Prochains objectifs</summary>${list.map(({ e, hint }) => `<div style="padding:8px 0;border-top:1px solid var(--line)"><b>${esc(e.n)}</b><div>${esc(hint.text)}</div></div>`).join('')}<p class="mut">Peut encore changer selon ton bilan de fatigue.</p></details>`;
}
function viewWork() {
  if (ui.focus) return viewFocus();
  const { key, w, f, sid, s, log, exs, pages, pct } = sessionState();
  let h = `<div class="chips">${P.sessions.map(x => `<button class="${x.id === sid ? 'on' : ''}" data-a="pick" data-sid="${x.id}">${esc(x.name.split(' — ')[0])}${skipped(key, x.id) ? ' · non faite' : sessionDone(key, x.id) ? ' ✓' : ''}</button>`).join('')}</div>`;
  h += `<h1>${esc(s.name)}</h1><div class="row mut" style="margin:4px 0 6px"><span>Semaine ${w} · ${esc(mesoOf(w).name)}</span><span id="elapsed">${skipped(key, sid) ? 'Non faite' : log.start ? '' : 'Pas commencée'}</span></div>`;
  if (skipped(key, sid)) h += `<div class="banner info">Séance non faite : tes tendances ne changent pas. ${log.done ? 'Rouvre-la en bas de page pour la faire' : 'Tu peux encore la faire'}, ou note-la après coup dans Progrès › Calendrier, au jour où tu l'as faite.</div>`;
  h += `<div class="bar" style="margin-bottom:14px"><div style="width:${pct}%"></div></div>`;
  const odd = log.done ? oddOf(w, log, exs) : [];
  if (odd.length) h += `<div class="banner mid" role="status">Faute de frappe ? ${odd.map(x => `${esc(x.e.n)}, série ${x.i + 1} : ${x.reps}${x.e.unit === 's' ? ' s' : x.reps > 1 ? ' reps' : ' rep'}`).join(' · ')}. Touche l'exercice pour corriger.</div>`;
  if (!exs.length) h += `<div class="banner info">Aucun exercice prévu sur cette séance cette semaine.</div>`;
  if (f === 2 && !mesoOf(w).deload) h += `<div class="banner mid">Séries bonus retirées et RIR 2 minimum cette semaine (bilan fatigue : 2 signaux).</div>`;
  if (f >= 3 && !mesoOf(w).deload) h += `<div class="banner high">Semaine allégée anticipée, RIR ${esc(lightTarget(w))} (bilan fatigue : ${f} signaux).</div>`;
  if (!log.done) h += beforeWork(key, s, log);
  if (!log.done) h += `<button class="primary" style="width:100%;margin-bottom:12px" data-a="start">${log.start ? 'Reprendre la séance' : 'Démarrer la séance'}</button>`;
  const line = (e, cls, tag) => {
    const n = plannedSets(key, e), r = rangeFor(w, e), nDone = doneSets((log.ex[e.id] || []).slice(0, n)).length;
    return `<button class="${cls} row rowbtn" data-a="focus-ex" data-ex="${e.id}"><span class="dot ${nDone >= n ? 'done' : ''}"></span>${tag ? `<span class="ssb ssb-${tag.toLowerCase()}" aria-hidden="true">${tag}</span>` : ''}<div style="flex:1">${esc(e.n)}${e.unit === "s" ? "" : trendBadge(trendFor(e,sid))}</div><span class="mut">${nDone}/${n} · ${n} x ${rangeTxt(r)}${e.unit === 's' ? ' s' : ''}</span></button>`;
  };
  for (const pg of pages) h += pg.length === 2 ? `<div class="card ssbox" role="group" aria-label="Superset : ${esc(pg[0].n)} et ${esc(pg[1].n)}"><div class="sslab">Superset</div>${line(pg[0], 'ssline', 'A')}${line(pg[1], 'ssline', 'B')}</div>` : line(pg[0], 'card');
  if (log.done) h += viewNextGoals(key, exs, sid, log);
  h += `<button class="${log.done ? '' : 'ghost'}" style="width:100%;margin-top:8px" data-a="finish">${log.done && skipped(key, sid) ? 'Rouvrir la séance' : log.done ? 'Séance terminée ✓' : 'Terminer la séance'}</button>`;
  if (log.start && !log.done) h += `<button class="ghost" style="width:100%;min-height:44px;margin-top:8px;color:var(--danger)" data-a="cancel-session">Annuler la séance</button>`;
  return h + viewJoints(log);
}

// Page séance : un exercice, ou un superset (A et B, séries alternées)
function viewFocus() {
  const { key, w, f, sid, s, log, exs, pages, pct } = sessionState();
  const pi = pages.findIndex(p => p.some(e => e.id === ui.open)), page = pages[pi];
  // Séance vide (exercices à 0 série cette semaine) : rien à afficher
  if (!page) return `<div class="banner info">Aucun exercice prévu sur cette séance cette semaine.</div><button class="ghost" style="width:100%;min-height:44px" data-a="back">‹ Retour à la séance</button>`;
  const two = page.length === 2;
  const info = page.map((e, k) => ({ e, tag: two ? 'AB'[k] : '', n: plannedSets(key, e), r: rangeFor(w, e), sets: log.ex[e.id] || [], hint: hintFor(e, sid) }));
  const order = two ? ssOrder(info[0].n, info[1].n) : [...Array(info[0].n).keys()].map(i => [0, i]);
  const cur = order.find(([k, i]) => !(info[k].sets[i] || {}).done);
  let h = `<div class="row" style="margin-bottom:8px"><button class="ghost" data-a="back" aria-label="Retour à la séance" style="min-width:44px;padding:4px 10px;font-size:22px">‹</button><div class="disp" style="flex:1;font-weight:700;font-size:21px">${esc(s.name)}</div><span class="mut">${pi + 1} / ${pages.length}</span></div>`;
  h += `<div class="mut" id="elapsed">${log.start ? '' : 'Pas commencée'}</div><div class="bar" style="margin:6px 0 14px"><div style="width:${pct}%"></div></div>`;
  h += `<div class="card">`;
  if (two) h += `<div class="sslab">Superset · enchaîne sans pause, repos après ${esc(info[1].e.n)}</div>`;
  const ssr = two ? ssRest(info[0].e, info[1].e) : 0;
  for (const x of info) h += exHead(x, { s, log, w, f, sid, two, ssr });
  for (const x of info) h += warmTable(x, exs, log);
  for (const { e } of info) if (e.plan && !e.jump && !log.done && tempoSteps(e.tempo, 1).length) h += `<button class="ghost swapbtn" data-a="tempo" data-ex="${e.id}" aria-haspopup="dialog">Guide de tempo</button>`;
  if (!two) h += info[0].e.unit === 's' ? `<div class="sethead t" aria-hidden="true"><span></span><span style="text-align:center">secondes</span><span></span><span></span><span></span></div>` : info[0].e.jump ? `<div class="sethead j" aria-hidden="true"><span></span><span style="text-align:center">reps</span><span></span><span></span></div>` : `<div class="sethead" aria-hidden="true"><span></span><span style="text-align:center">${isAid(info[0].e.id) ? 'aide kg' : 'kg'}</span><span></span><span style="text-align:center">reps</span><span style="text-align:center">RIR</span><span></span></div>`;
  for (const [k, i] of order) {
    const x = info[k];
    if (i === 1 && !log.done) h += `<div role="status" data-advice="${esc(x.e.id)}">${seriesAdvice(x.e, x.sets, x.hint)}</div>`;
    h += setRow(x, i, !!cur && cur[0] === k && cur[1] === i, two);
    const calibration=x.sets[i]?.calibration;
    if (calibration || (i===x.n-1 && calibrationReady(x.e,x.sets,x.n,x.hint,log,f))) {
      h+=`<button class="rir-wide rir-test" data-a="calibrate" data-ex="${x.e.id}" data-i="${i}">${calibration
        ? 'Étalonnage · '+calibrationGap(calibration.guess,x.sets[i].reps-calibration.mark)+' Voir le bilan ›'
        : 'Étalonner la dernière série'+(two?' · '+esc(x.e.n):'')+' ›'}</button>`;
    }
  }
  h += `<div id="holdsr" class="sr" aria-live="polite"></div>`;
  for (const x of info) {
    const st = setStats(x.sets.slice(0, x.n), x.e.unit);
    h += `${ui.err[x.e.id] ? `<div class="err">${x.tag ? x.tag + ' · ' : ''}${esc(ui.err[x.e.id])}</div>` : ''}${x.e.unit === 's' || x.e.jump || isAid(x.e.id) ? '' : `<div class="exsum">${x.tag ? `<span class="ssb ssb-${x.tag.toLowerCase()}" aria-hidden="true">${x.tag}</span> ` : ''}Volume total : <b>${fmt(st.volume)} kg</b> · ${lex('rm', 'e1RM')} max : <b>${st.best ? fmt(st.best) + ' kg' : '—'}</b></div>`}`;
  }
  for (const x of info) h += exFoot(x, { s, log, w, two });
  // Muscles de la page : le plus fort coefficient de chaque muscle
  const em = {};
  for (const x of info) for (const [m, k] of Object.entries(x.e.muscles || exMuscles(x.e.id))) em[m] = Math.max(em[m] || 0, k);
  h += `<div class="row" style="margin-top:10px;border-top:1px solid var(--line);padding-top:10px"><div style="display:flex;gap:4px">${bodySvg(sex(), 'front', em, null, 46)}${bodySvg(sex(), 'back', em, null, 46)}</div><div style="flex:1"><div class="mut">Muscles travaillés</div>${Object.entries(em).map(([m, k]) => `<div${k < 1 ? ' class="mut"' : ''}>${esc(MUSCLES[m])}${k < 1 ? ' (secondaire)' : ''}</div>`).join('')}</div></div></div>`;
  const last = pi === pages.length - 1;
  h += `<div class="bottom"><button class="${cur ? 'primary' : ''}" data-a="next-set" style="flex:1">${cur ? 'Terminer la série' : two ? 'Superset terminé ✓' : 'Exercice terminé ✓'}</button><button class="${cur ? '' : 'primary'}" data-a="next-ex" style="flex:1">${last ? 'Terminer la séance' : 'Suivant'}</button></div><div id="restRoom"></div>`;
  return h;
}

// En-tête d'un exercice de la page : nom, consignes, alertes, objectif. Le reste est dans exFoot(), sous les séries.
// Superset : badge A/B, note repliée. Historique et journal : dans Progrès seulement, pour rester sur la séance
function exHead({ e, tag, n, r, hint }, { s, log, w, f, sid, two, ssr }) {
  const sec = e.unit === 's';
  let h = `<div class="${two ? 'ssh ss-' + tag.toLowerCase() : ''}"><div class="disp">${two ? `<span class="ssb ssb-${tag.toLowerCase()}">${tag}</span> ` : ''}${esc(e.n)}</div>`;
  if (e.orig && !e.rehab?.hold) h += `<div class="mut">Remplace « ${esc(s.ex.find(x => x.id === e.orig).n)} » pour cette séance.</div>`;
  if (e.note) h += `<div class="warnchip">⚠ ${esc(e.note)}</div>`;
  const al = guardOf(e, sid), names = esc(al.labels.join(', '));
  if (al.state === 'protect') h += `<div class="banner high" style="margin:10px 0 0"><b>Mode Protection${hint.cut ? ' (-10 %)' : ''} : amplitude contrôlée / variante sécurisée</b><br>Zone : ${names}. Sortie : « Rien » au check-in d'une séance complète, sans arrêt.</div>`;
  if (al.state === 'watch') h += `<div class="banner mid" style="margin:10px 0 0">Gêne signalée à la dernière séance : ${names}. Charge maintenue.</div>`;
  h += `<div><span class="tag c">${n} x ${rangeTxt(r)}${sec ? ' s' : ''}</span>${sec || e.jump ? '' : lex('rir', `RIR visé ${rirFor(w, e, f)} · dernière série`, 'tag c')}${e.tempo ? `<span class="tag">Tempo ${esc(e.tempo)}</span>` : ''}${e.plan ? `<span class="tag">Rééducation · étape ${stepId(e.level, e.step)}</span>` : ''}${two && tag === 'A' ? '<span class="tag">Sans repos</span>' : `<span class="tag">Repos ${mmss(two ? ssr : e.rest + (hint.move?.rest || 0))}</span>`}</div>`;
  if (hint.knee && !log.done) h += `<div class="banner ${PLAN_STATES[hint.knee.state][0]}" style="margin:10px 0 0"><b>${PLAN_STATES[hint.knee.state][1]}</b><br>${esc(hint.knee.text)}</div>`;
  const volume = sec ? '' : volumeActions(e, s, log);
  h += coachBox(e, log, hint, volume);
  if (hint.noRir && !hint.blockAdvice && !log.done && !isRir((log.ex[e.id] || [])[n - 1]?.rir)) h += `<div class="banner mid" style="margin:10px 0 0"><b>⚠ ${isAid(e.id) ? 'Baisse de l’aide' : 'Hausse de charge'} en attente</b><br>Tu as atteint le haut de la fourchette, il manque juste le RIR de la dernière série. Refais l’objectif et note-le aujourd’hui : la ${isAid(e.id) ? 'baisse' : 'hausse'} sera proposée si l’effort est dans la cible.</div>`;
  if (!log.done && hint.kg === null && !hint.blockAdvice && !sec && !e.jump && !e.rehab && !e.plan && !isAid(e.id) && !doneSets(log.ex[e.id]).length) h += viewStart(e, log, r);
  h += volume;
  if (plateauTop(e, s, log, w)) h += trendCard(e, s, log, w);
  return h + `</div>`;
}

// Première fois : charge de départ estimée à partir d'une série connue, jamais d'un test maximal. Remplit la 1re série, modifiable
function viewStart(e, log, r) {
  const sets = doneSets(lastReference(db.logs, e.id)?.sets).filter(s => s.kg > 0 && isRir(s.rir)), known = sets[0] || {}, got = ui.start?.id === e.id && log.ex[e.id]?.[0]?.kg === ui.start.kg;
  return `<details class="more" data-start${got ? ' open' : ''}><summary>Estimer ma charge de départ</summary>${got ? `<div class="banner info">Départ estimé : ${kgNum(ui.start.kg)} kg pour ${r[0]} reps. Ajuste dès la 1re série.</div>` : ''}<p class="mut" style="margin:6px 0">Seulement si tu connais déjà une série de cet exercice. Ne fais pas de test maximal. Pas pour un exercice au poids du corps ou lesté.</p>
    <div class="grid2"><label class="mut">Charge (kg)<input type="number" inputmode="decimal" min="0" step="any" data-sl="kg" value="${esc(known.kg ?? '')}"></label><label class="mut">Reps faites<input type="number" inputmode="numeric" min="1" max="20" data-sl="reps" value="${esc(known.reps ?? '')}"></label></div>
    <label class="mut" style="display:block;margin-top:8px">Reps encore possibles<select data-sl="rir" style="width:100%;min-height:44px;font:inherit;color:var(--txt);background:var(--bg);border:1px solid var(--field);border-radius:8px;padding:8px">${[0, 1, 2, 3, 4].map(v => `<option${known.rir === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <p class="err" role="alert"></p><div class="pe-tools"><button data-a="start-load" data-ex="${esc(e.id)}">Calculer et remplir la 1re série</button></div></details>`;
}

const kgNum = v => String(v).replace('.', ',');
// Avancée dans le palier : reps de la dernière séance, du bas au haut de la fourchette à cette charge
function tierBar(t) {
  if (!t || t.max <= t.min) return '';
  const pct = Math.max(0, Math.min(100, Math.round(100 * (t.reps - t.min) / (t.max - t.min))));
  return `<div class="tier"><div class="row"><span>Palier ${t.aid ? aidName(t.kg) : t.kg ? 'à ' + kgNum(t.kg) + ' kg' : 'au poids du corps'}</span><b>${t.reps} / ${t.max} reps</b></div><div class="bar" aria-hidden="true"><div style="width:${pct}%"></div></div></div>`;
}

// Encadré du coach repliable (choix de l'utilisateur, 01/01/2027) : replié, seul l'objectif en gras reste. Choix gardé sur l'appareil pour tous les exercices, hors sauvegarde
const COACH_KEY = KEY + '-coach';
let coachOpen = true;
try { coachOpen = localStorage.getItem(COACH_KEY) !== '0'; } catch {}
function foldCoach(open) {
  if (open === coachOpen) return;
  coachOpen = open;
  try { localStorage.setItem(COACH_KEY, open ? '1' : '0'); } catch {}
  document.querySelectorAll('details.coach').forEach(d => { d.open = open; });
}
// Texte d'un conseil : objectif et charge jamais coupés en fin de ligne
const coachTxt = t => esc(t).replace(/(\d) (kg|s|reps?)(?![\wÀ-ÿ])/g, '$1\u00a0$2').replace(/ · /g, '\u00a0· ').replace(/\d+(?:-\d+)+/g, '<span class="nb">$&</span>');
// Objectif du jour en gras, puis raison, défi et autres choix. Exercice suivi pour les genoux : objectif seul, sans défi
function coachBox(e, log, hint, volume) {
  const goal = `<span class="g">${coachTxt(hint.text.replace(/\.$/, ''))}</span>`, body = log.done ? '' : hint.move ? moveWhy(e, log, hint, volume) : e.rehab || e.plan ? '' : (hint.say || []).map(t => `<p>${coachTxt(t)}</p>`).join('');
  return body ? `<details class="coach"${coachOpen ? ' open' : ''}><summary>${goal}</summary>${body}</details>` : `<div class="coach">${goal}</div>`;
}
// Raison de l'objectif, et autre choix tant qu'aucune série n'est validée. Un seul bloc de choix : la série de plus ou de moins passe devant
function moveWhy(e, log, hint, volume) {
  const m = hint.move;
  const chosen = log.move?.[e.id]?.a !== 'follow' && log.move?.[e.id], free = !doneSets(log.ex[e.id]).length && !volume, btn = (v, label, code = '', a = 'move') => `<button data-a="${a}" data-v="${v}" data-code="${code}" data-ex="${esc(e.id)}">${esc(label)}</button>`;
  let order = '', opts = !free ? '' : chosen ? btn('undo', 'Reprendre la proposition') : m.options.map(o => btn(o.a, o.label, o.code)).join('');
  // Plateau : décharge d'une séance et variantes, comme avant
  if (free && !chosen && MOVE_STALL.includes(m.code)) {
    const { target } = plateauOptions({ state: 'plateau', rows: [{ kg: m.tier?.kg }] }, false, false), { s, w } = sessionState();
    if (target) opts += btn('ease', `Décharge ponctuelle · −10 % (${kgNum(target)} kg)`, '', 'plateau');
    if (swapOptions(e, s, log, w)?.length) opts += btn('swap', 'Voir les variantes compatibles', '', 'plateau');
    // Bloqué depuis 6 semaines : changer l'ordre, jamais tout seul. Pas pour un débutant
    const o = m.code === 'review' && !e.orig && practicePhase(db.profile.since, today())?.key !== 'debutant' && orderStep(s.ex, e.id);
    if (o) {
      order = o.pair ? 'Cet exercice est en superset : sépare-le d’abord dans « Modifier le programme » si tu veux le changer de place.'
        : `${o.to === 'last' ? 'Tu fais cet exercice en premier : tu peux l’essayer en fin de séance.' : `Tu fais cet exercice en position ${o.at} : tu peux l’essayer en premier, quand tu es frais.`} Garde le nouvel ordre 3 semaines avant de juger.`;
      if (!o.pair) opts += btn(o.to, 'Changer l’ordre', '', 'order');
    }
  }
  return `${chosen ? '<p>Tu as modifié la proposition pour cette séance.</p>' : ''}${m.why.map(t => `<p>${coachTxt(t)}</p>`).join('')}${order && `<p>${esc(order)}</p>`}${tierBar(m.tier)}${opts ? `<div class="pe-tools">${opts}</div>` : ''}`;
}

// Tendance avec un choix de plateau : gardée au-dessus des séries, il se fait avant la 1re
const plateauTop = (e, s, log, w) => e.unit !== 's' && !!plateauActions(e, s, log, w, trendFor(e, s.id));

// Sous les séries : remplacement, tendance, note perso
function exFoot({ e, tag }, { s, log, w, two }) {
  let h = `<div class="${two ? 'ssh ss-' + tag.toLowerCase() : ''}"${two ? ' style="margin-top:12px"' : ''}>${two ? `<div class="sslab"><span class="ssb ssb-${tag.toLowerCase()}">${tag}</span>${esc(e.n)}</div>` : ''}`;
  h += viewKneePeak(e, log) + viewSwap(e, s, log, w);
  if (!plateauTop(e, s, log, w)) h += trendCard(e, s, log, w);
  const note = db.notes[e.id] || '';
  h += `<details class="more"${note && !two ? ' open' : ''}><summary>Note perso${two ? '' : ' (réglages, banc, poulie)'}</summary><textarea data-note="${e.id}" maxlength="300" rows="2" aria-label="Note perso pour ${esc(e.n)}">${esc(note)}</textarea></details>`;
  return h + `</div>`;
}

// Séries W d'un exercice de la page (superset : repérées A ou B)
function warmTable({ e, tag, sets, hint }, exs, log) {
  if (e.unit==='s' || e.jump || isAid(e.id)) return '';
  const warm = warmupFor(exs, exs.indexOf(e),log), wDone = log.warm?.[e.id] || [], wKg = sets[0]?.kg ?? hint.kg;
  const name = `Échauffement${tag ? ` · ${tag} ${esc(e.n)}` : ''}`;
  const add = !log.done && warm.length<6 ? `<button class="ghost warm-add" data-a="warm-edit" data-ex="${e.id}" aria-label="Ajouter une série d’échauffement · ${esc(e.n)}">+ ${warm.length?'Ajouter':name}</button>` : '';
  let keep='';
  if (!log.done && log.warmPlan?.[e.id]) {
    const same=Array.isArray(e.warm) && e.warm.length===warm.length && e.warm.every((x,i)=>
      x.reps===Number(warm[i].reps) && x.pct===warm[i].pct && x.rest===warm[i].rest);
    if (e.orig || e.plan) keep=`<p class="mut">${e.plan?'Exercice du programme guidé':'Remplacement temporaire'} · échauffement limité à cette séance.</p>`;
    else if (same) keep='<p class="mut" role="status">✓ Échauffement enregistré dans le programme</p>';
    else keep=`<button class="ghost warm-add" data-a="warm-save" data-ex="${e.id}">Enregistrer dans mon programme</button>`;
  }
  if (!warm.length) return add+keep;
  let h = `<table class="sets${tag ? ' ss-' + tag.toLowerCase() : ''}"><caption class="mut"><div class="row"><span>${name}</span>${add}</div></caption><tr><th>Série</th><th>Reps</th><th>Charge</th><th>Repos</th><th></th></tr>`;
  warm.forEach((x, i) => {
    const label=tag+'W'+(i+1);
    const edit=log.done?label:`<button class="ghost warm-edit" data-a="warm-edit" data-ex="${e.id}" data-w="${i}" aria-label="Modifier ou supprimer ${label}">${label} ✎</button>`;
    h += `<tr><td>${edit}</td><td>${x.reps}</td><td data-wpct="${x.pct}" data-ex="${e.id}">${warmLoad(e, wKg, x.pct)}</td><td>${mmss(x.rest)}</td><td><button class="check ${wDone[i] ? 'on' : ''}" data-a="warm" data-ex="${e.id}" data-w="${i}" aria-pressed="${!!wDone[i]}" aria-label="Série d'échauffement ${i + 1} faite${tag ? ', ' + esc(e.n) : ''}">${wDone[i] ? '✓' : ''}</button></td></tr>`;
  });
  return h + `</table>` + keep;
}

// Une ligne de série. Superset : légende autonome au-dessus (A · S1, nom, unités), car A et B peuvent avoir des unités différentes
function adviceText(e, sets, hint) {
  const target = rirFor(progWeek(wk()), e, prevFatigue(wk()));
  const advice = firstSetAdvice(e, sets, target, hint.blockAdvice && !hint.kneeOnly);
  if (!advice) return '';
  return `RIR ${rirLabel(sets[0])} dès la 1re série, pour une cible de ${target} à la dernière. Tu peux ${isAid(e.id) ? 'ajouter un cran d’aide' : 'réduire la charge de 5 à 10 %'}.`;
}
function seriesAdvice(e, sets, hint) {
  const text = adviceText(e,sets,hint);
  return text ? `<div class="banner mid"><b>${esc(e.n)} · Série 2</b><br>${esc(text)}</div>` : '';
}

function rirLabel(s) {
  return s.stop ? 'Arrêt' : s.rirUnknown ? '?' : s.rirPlus ? '4+' : s.rir===5 ? '5+' : isRir(s.rir) ? String(s.rir) : '—';
}

function calibrationGap(guess,extra) {
  const d=extra-guess;
  return d===0 ? 'Ton estimation était juste.' : Math.abs(d)+' répétition'+(Math.abs(d)>1?'s':'')+(d>0?' de plus':' de moins')+' que prévu.';
}

function calibrationReady(e,sets,n,hint,log,f) {
  return ['legext','legcurlassis','legcurlallonge','legcurldebout','pecfly','oiseaumachine','adducteurs','abducteurs','curlpoulie','triceps'].includes(e.id)
    && !e.unit && !e.noFail && !e.big && !log.done && !log.light && !hint.blockAdvice && f<2
    && !sets[n-1]?.done && doneSets(sets.slice(0,n-1)).length===n-1 && !sets.slice(0,n).some(s=>s.stop);
}

function showRir(id,i,startTest=false,after) {
  const {key,log,exs,sid,f,w}=sessionState(), e=exs.find(x=>x.id===id);
  if (!e || e.unit==='s') return;
  const sets=log.ex[id] || (log.ex[id]=[]), x=setAt(sets,i), n=plannedSets(key,e);
  const ready=i===n-1 && calibrationReady(e,sets,n,hintFor(e,sid),log,f);
  const field=name=>document.querySelector(`[data-ex="${id}"][data-i="${i}"][data-in="${name}"]`);
  const kg=field('kg'), reps=field('reps');
  const dlg=document.createElement('dialog');
  dlg.className='hist-dialog rir-dialog';
  dlg.setAttribute('aria-labelledby','rir-title');
  dlg.onclose=()=>{ dlg.remove(); after?.(); };
  const button=(action,text,cls='')=>`<button type="button" class="${cls}" data-rir="${action}">${text}</button>`;
  const title=text=>`<div class="row"><span class="rir-caption">${esc(e.n)} · Série ${i+1}</span>${button('close','Fermer','ghost mut')}</div><h1 id="rir-title">${text}</h1>`;
  function screen(html) {
    dlg.innerHTML=html;
    dlg.scrollTop=0;
    if (dlg.open) dlg.querySelector('button').focus({preventScroll:true});
  }
  function picker() {
    const choices=[
      'La prochaine rep ne passerait pas sans changer de technique.',
      'La dernière rep a demandé un effort presque maximal.',
      'La montée ralentit malgré ton effort pour accélérer.',
      'L’effort est net, le mouvement reste maîtrisé.',
      'Le mouvement reste fluide et le rythme régulier.'
    ];
    // Garder 5+ accessible si le programme le demande ou pour retoucher une ancienne valeur.
    if (String(rirFor(w,e,f)).includes('5') || x.rir===5) {
      choices.push('La série reste facile.');
    }
    const last=lastCalibration(db.logs,id);
    const count=reps.value || (/^\d+$/.test(reps.placeholder)?reps.placeholder:'');
    let html=title('Combien de répétitions propres pouvais-tu encore faire ?')+
      (!x.done && kg.value && count ? `<div class="tag c">Ton choix valide ${esc(kg.value)} kg × ${esc(count)} reps</div>` : '')+
      '<p class="mut">Même charge, même amplitude, sans pause. Ces sensations varient selon la personne et l’exercice.</p>'+
      '<p class="mut">'+(i===n-1?'Dernière série : RIR visé '+esc(rirFor(w,e,f))+'.':'RIR visé '+esc(rirFor(w,e,f))+' à la dernière série. Cette série peut garder plus de réserve.')+'</p>';
    if (i===n-1 && !e.rehab && !e.plan && !e.jump) html+=`<label class="cfgchk"><input type="checkbox" data-tech${x.tech===false?' checked':''}><span>Technique dégradée sur cette série</span></label>`;
    for (let v=choices.length-1; v>=0; v--) {
      const value=v===choices.length-1?v+'+':String(v);
      html+=button(value,`<b>${value}</b><span>${choices[v]}</span>`,'rir-choice rir-'+v+(rirLabel(x)===value?' selected':''));
    }
    html+='<div class="row">'+button('?','Je ne sais pas','ghost')+button('stop','Série interrompue','ghost')+'</div>';
    if (last) html+=`<div class="rir-memory"><div class="rir-caption">Dernier étalonnage · ${shortDate(last.date)}/${last.date.slice(0,4)}</div>
      <div class="row"><span>RIR estimé <b>${last.guess}</b></span><span>RIR observé <b>${last.extra}</b></span></div>
      <div class="mut">${calibrationGap(last.guess,last.extra)}</div></div>`;
    if (ready) html+=button('prep','Étalonner cette série','rir-wide');
    html+='<details class="more"><summary>Brûlure ou échec musculaire ?</summary>La brûlure peut apparaître bien avant la dernière répétition possible. En cas de douleur ou de crampe, choisis « Série interrompue ».</details>';
    if (rirLabel(x)!=='—') html+=button('clear','Effacer le RIR','ghost rir-wide');
    screen(html);
  }
  function testForm() {
    const c=x.calibration;
    const count=(name,label,min,value)=>`<div class="rir-count"><label for="rir-${name}">${label}</label>${button('minus','−')}<input id="rir-${name}" name="${name}" type="number" inputmode="numeric" min="${min}" step="1" required value="${esc(value)}">${button('plus','+')}</div>`;
    screen(title('Qu’as-tu observé ?')+`<form>
      <label>Charge (kg)<input name="load" required type="number" inputmode="decimal" step="any" min="0" value="${esc(kg.value)}"></label>
      ${count('mark','Reps au point d’arrêt',1,c?.mark??reps.value)}
      ${count('guess','RIR estimé à cet instant',0,c?.guess??'')}
      ${count('extra','Reps propres en plus',0,c?x.reps-c.mark:'')}
      <p class="mut" role="status"></p><button class="primary rir-wide">Enregistrer et voir mon écart</button>
      ${c?'':button('interrupt','Série interrompue · ignorer le test','ghost rir-wide')}
      </form>`);
    const form=dlg.querySelector('form'), {load,mark,guess,extra}=form.elements;
    for (const input of [mark,guess,extra]) {
      input.previousElementSibling.setAttribute('aria-label','Réduire · '+input.labels[0].textContent);
      input.nextElementSibling.setAttribute('aria-label','Augmenter · '+input.labels[0].textContent);
    }
    form.oninput=()=>{
      const total=mark.valueAsNumber+extra.valueAsNumber;
      form.querySelector('[role=status]').textContent=Number.isSafeInteger(total)?'Total de la série · '+total+' reps':'Compte uniquement les répétitions complètes sans pause ni aide.';
    };
    form.oninput();
    form.onsubmit=ev=>{
      ev.preventDefault();
      const total=mark.valueAsNumber+extra.valueAsNumber;
      if (!Number.isSafeInteger(total) || !Number.isSafeInteger(guess.valueAsNumber)) {
        form.querySelector('[role=status]').textContent='Vérifie les nombres de répétitions.'; return;
      }
      kg.value=load.value; reps.value=total;
      commit('0',{mark:mark.valueAsNumber,guess:guess.valueAsNumber});
      report();
    };
  }
  function report() {
    const {mark,guess}=x.calibration, extra=x.reps-mark;
    screen(title(calibrationGap(guess,extra))+`<div class="rir-memory"><div class="row"><span>RIR estimé <b>${guess}</b></span><span>RIR observé <b>${extra}</b></span></div></div>
      <p>Après ${mark} répétitions, tu pensais pouvoir en faire encore ${guess}. Tu en as fait ${extra} de plus.</p>
      <div class="mut">Série complète · ${x.reps} reps à ${fmt(x.kg)} kg · RIR final 0. Pour la progression, on retient ${mark} reps avec ${extra} en réserve.</div>`+
      button('close','Retour à la séance','primary rir-wide')+button('test','Corriger les valeurs','ghost rir-wide'));
  }
  function commit(value,calibration,why) {
    const tech=dlg.querySelector('[data-tech]');
    delete x.stop; delete x.why; delete x.rir; delete x.rirPlus; delete x.rirUnknown; delete x.calibration; delete x.tech;
    if (tech?.checked && value!=='clear' && value!=='stop') x.tech=false;
    if (calibration) x.calibration=calibration;
    if (value==='stop') { x.stop=true; if (why) x.why=why; }
    else if (value==='?') x.rirUnknown=true;
    else if (value!=='clear') {
      x.rir=parseInt(value,10);
      if (value==='4+') x.rirPlus=true;
    }
    if (!x.done && value!=='clear') {
      toggleSet(id,i);
      if (!x.done) save(); // Choix conservé même si la charge ou les reps restent à saisir.
    } else {
      if (calibration) { x.kg=kg.valueAsNumber; x.reps=reps.valueAsNumber; }
      if (i===0 && x.done) rememberStart(log,e,sid);
      save(); render();
    }
  }
  function prep() {
    screen(title('Vérifie ton estimation')+
      '<p>1. À ton point d’arrêt habituel, retiens le nombre de répétitions et ton RIR estimé.</p><p>2. Sans pause, compte les répétitions propres supplémentaires jusqu’à ta limite technique.</p><p>3. Saisis tes chiffres après la série.</p><p class="mut">Uniquement si tu peux t’arrêter en sécurité. En cas de douleur ou de fatigue inhabituelle, passe le test.</p>'+
      button('test','Saisir le résultat','primary rir-wide')+button('picker','Série classique','ghost rir-wide'));
  }
  dlg.onclick=ev=>{
    const b=ev.target.closest('[data-rir]');
    if (!b) return;
    const a=b.dataset.rir;
    if (a==='close') return dlg.close();
    if (a==='picker') return picker();
    if (a==='prep' && ready) return prep();
    if (a==='test' && (ready || x.calibration)) return testForm();
    if (a==='plus' || a==='minus') {
      const input=b.parentElement.querySelector('input');
      if (a==='plus') input.stepUp(); else input.stepDown();
      input.form.oninput(); return;
    }
    if (a==='stop' || a==='interrupt') {
      const form=b.form;
      const total=form && form.elements.mark.valueAsNumber+form.elements.extra.valueAsNumber;
      const load=form?form.elements.load.value:kg.value;
      screen(title('Série interrompue')+`<p class="mut">Douleur, crampe ou interruption. Seules les répétitions réalisées seront comptées, sans RIR ni étalonnage.</p>
        <form><label>Charge (kg)<input name="load" type="number" min="0" step="any" inputmode="decimal" required value="${esc(load)}"></label>
        <label>Répétitions réalisées<input name="actual" type="number" min="1" required inputmode="numeric" value="${esc(total>0?total:reps.value)}"></label>
        ${e.rehab?`<label>Motif de l’arrêt<select name="why" required><option value="">Choisir</option>${Object.entries(STOP_WHY).map(([v,l])=>`<option value="${v}"${x.why===v?' selected':''}>${l}</option>`).join('')}</select></label>`:''}
        <button class="primary rir-wide">Valider sans RIR</button></form>`);
      dlg.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const fields=event.target.elements;
        kg.value=fields.load.value; reps.value=fields.actual.value;
        x.kg=kg.valueAsNumber; x.reps=reps.valueAsNumber;
        commit('stop',null,fields.why?.value); dlg.close();
      };
      return;
    }
    if (['0','1','2','3','4','4+','5+','?','clear'].includes(a)) { commit(a); dlg.close(); }
  };
  if (x.calibration) report(); else if (startTest && ready) prep(); else picker();
  document.body.appendChild(dlg); dlg.showModal();
}

// Charge et reps attendues pour la série i : saisies, sinon charge de la série d'avant et objectif
const setKg = (sets, hint, i) => sets[i]?.kg ?? sets.slice(0, i).reverse().find(p => p && p.kg != null)?.kg ?? hint.kg ?? '';
const setGoal = (hint, r, i) => hint.target?.[i] ?? rangeTxt(r);
function setRow({ e, tag, r, sets, hint }, i, isCur, two) {
  const x = sets[i] || {}, sec = e.unit === 's', who = two ? `, ${esc(e.n)}` : '';
  let h = `<div class="set-row${sec ? ' t' : e.jump ? ' j' : ''}${isCur ? ' cur' : ''}${two ? ' ss-' + tag.toLowerCase() : ''}">`;
  if (two) h += `<div class="sr-cap" aria-hidden="true"><span class="ssb ssb-${tag.toLowerCase()}">${tag}</span> S${i + 1} · ${esc(e.n)} · ${sec ? 'secondes' : (isAid(e.id) ? 'aide' : 'kg') + ' × reps · RIR'}</div>`;
  h += `<div class="sr-top"><span class="sr-n">${two ? tag + (i + 1) : 'S' + (i + 1)}</span>`;
  const ph = setGoal(hint, r, i);
  // Durée, ou saut (e.jump) : ni charge ni RIR
  if (sec || e.jump) {
    const on = !!ui.hold && ui.hold.ex === e.id && ui.hold.i === i;
    h += `<input type="number" inputmode="numeric" min="0" max="600" placeholder="${ph}" value="${esc(x.reps ?? '')}" data-in="reps" data-ex="${e.id}" data-i="${i}" aria-label="${sec ? 'Durée tenue en secondes' : 'Reps'}, série ${i + 1}${who}">`;
    if (sec) h += `<button class="hold ${on ? 'on' : ''}" data-a="hold" data-ex="${e.id}" data-i="${i}" ${x.done ? 'disabled' : ''} aria-label="${on ? 'Arrêter' : 'Démarrer'} le chronomètre, série ${i + 1}${who}">${on ? '■' : '▶'}</button>`;
    h += `<select data-in="rir" data-ex="${e.id}" data-i="${i}" aria-label="Série arrêtée exprès, série ${i + 1}${who}"><option value=""${x.stop ? '' : ' selected'}>–</option>${e.rehab ? Object.entries(STOP_WHY).map(([v, l]) => `<option value="stop:${v}"${x.stop && x.why === v ? ' selected' : ''}>Arrêt · ${l.toLowerCase()}</option>`).join('') : `<option value="stop"${x.stop ? ' selected' : ''}>Arrêt</option>`}</select>`;
    h += `<button class="check ${x.done ? 'on' : ''}" data-a="set" data-ex="${e.id}" data-i="${i}" aria-pressed="${!!x.done}" aria-label="Valider la série ${i + 1}${who}">${x.done ? '✓' : ''}</button></div>`;
    if (e.rehab?.hold) h += `<label class="row mut" style="margin-top:6px"><span>Charge en kg, facultatif</span><input type="number" inputmode="decimal" step="0.5" min="0" style="width:96px" value="${esc(x.kg || sets.slice(0, i).reverse().find(p => p?.kg)?.kg || (x.done ? '' : hint.kg) || '')}" data-in="kg" data-ex="${e.id}" data-i="${i}" aria-label="Charge en kg, facultatif, série ${i + 1}${who}"></label>`;
    if (on) h += `<div class="holdbig" aria-hidden="true" id="holdT">${mmss(holdSec())}</div>`;
    return h + `</div>`;
  }
  const kg = setKg(sets, hint, i);
  h += `<input ${x.calibration?'readonly':''} type="number" inputmode="decimal" step="0.5" min="0" value="${esc(kg)}" data-in="kg" data-ex="${e.id}" data-i="${i}" aria-label="${isAid(e.id) ? 'Aide' : 'Charge'} en kg, série ${i + 1}${who}"><span class="x" aria-hidden="true">×</span><input ${x.calibration?'readonly':''} type="number" inputmode="numeric" min="0" placeholder="${ph}" value="${esc(x.reps ?? '')}" data-in="reps" data-ex="${e.id}" data-i="${i}" aria-label="Reps, série ${i + 1}${who}"><button class="rir-pick${isRir(x.rir)?' rir-'+x.rir:''}" data-a="rir" data-ex="${e.id}" data-i="${i}" aria-label="RIR série ${i+1}${who} · ${rirLabel(x)}" aria-haspopup="dialog">${rirLabel(x)}</button><button class="check ${x.done ? 'on' : ''}" data-a="set" data-ex="${e.id}" data-i="${i}" aria-pressed="${!!x.done}" aria-label="Valider la série ${i + 1}${who}">${x.done ? '✓' : ''}</button></div>`;
  return h + `</div>`;
}

// Remplacer l'exercice ouvert : remplaçants validés du catalogue, pour cette séance ou toujours.
// Bloqué dès qu'une série de l'exercice affiché est validée (l'objectif de la séance suivante en dépend)
function swapOptions(e, s, log, w) {
  const origId = e.orig || e.id;
  return variantsFor(origId, [...s.ex, ...exsOf(s, log)].map(x => x.id), { equipment: db.profile.equipment, refused: db.profile.refused || [], tags: profTags() }, w, LIBRARY, s.ex.find(x => x.id === origId).unit);
}
function viewSwap(e, s, log, w) {
  if (e.rehab?.hold || e.plan) return '';
  const open = ui.swap === e.id, busy = doneSets(log.ex[e.id]).length > 0;
  let h = `<button class="ghost swapbtn" data-a="swap-open" data-ex="${e.id}" aria-expanded="${open}">⇄ Remplacer l'exercice</button>`;
  if (!open) return h;
  h += `<div class="swapbox">`;
  if (busy) return h + `<div class="mut">Une série est déjà validée : remplacement impossible pour cette séance.</div></div>`;
  const origId = e.orig || e.id, eq = db.profile.equipment;
  if (e.orig) h += `<button class="swapback" data-a="swap-back">Revenir à l'exercice prévu : ${esc(s.ex.find(x => x.id === origId).n)}</button>`;
  // Exclus : exercices prévus et exercices du jour (un exercice remplacé aujourd'hui reste dans le programme)
  const list = swapOptions(e,s,log,w);
  if (!list) return h + `<div class="mut">Aucune variante connue pour cet exercice.</div></div>`;
  if (!list.length) return h + `<div class="mut">Aucune variante compatible avec ton matériel, tes refus et tes antécédents.</div></div>`;
  h += `<div class="mut" id="swapl">Choisis une variante :</div><div role="group" aria-labelledby="swapl">${list.map(c => {
    const need = c.equipment.find(a => !eq || a.every(q => eq.includes(q))) || c.equipment[0];
    return `<button class="swapopt ${ui.swapPick === c.id ? 'on' : ''}" data-a="swap-pick" data-v="${c.id}" aria-pressed="${ui.swapPick === c.id}">${ui.swapPick === c.id ? '✓ ' : ''}${esc(c.n)}<span class="mut">${need.length ? need.map(q => esc(EQUIPMENT[q])).join(' + ') : 'Sans matériel'}</span></button>`;
  }).join('')}</div>`;
  if (list.some(c => c.id === ui.swapPick)) h += `<div class="row" style="gap:8px;margin-top:8px"><button class="primary" style="flex:1" data-a="swap-do" data-v="once">Cette séance seulement</button><button style="flex:1" data-a="swap-do" data-v="always">Toujours</button></div>`;
  return h + `</div>`;
}

// Applique le remplacement choisi. log.swap reste indexé sur l'exercice d'origine du programme (A → B → C : { A: C })
function doSwap(always) {
  if (always && db.pendingEdit) return alert('Une modification est prévue lundi. Choisis un remplacement pour aujourd’hui ou modifie le programme prévu.');
  const { s, log, exs } = sessionState(), e = exs.find(x => x.id === ui.swap), c = CATALOGUE.find(x => x.id === ui.swapPick);
  const origId = e && (e.orig || e.id), orig = e && s.ex.find(x => x.id === origId);
  if (!e || !c || doneSets(log.ex[e.id]).length || [...s.ex, ...exs].some(x => x.id === c.id)) return render();
  if (always) {
    if (!confirm(`Remplacer « ${orig.n} » par « ${c.n} » dans ton programme, pour toutes les semaines suivantes ? Tes séances enregistrées sont conservées.`)) return;
    const p = JSON.parse(JSON.stringify(db.program)), ps = p.sessions.find(x => x.id === s.id);
    ps.ex[ps.ex.findIndex(x => x.id === origId)] = swapEx(orig, c, profTags());
    if (p.keyLifts) p.keyLifts = [...new Set(p.keyLifts.map(k => (k === origId ? c.id : k)))];
    cleanLinked(p); // exercice resté seul ou réglages devenus différents : plus de progression commune
    // Programme invalide : il serait illisible au prochain lancement, rien n'est enregistré
    if (validateProgram(p).length) return alert('Remplacement impossible : le programme obtenu ne serait pas valide.');
    db.oldEx = { ...db.oldEx, ...oldExFrom(db.logs, P, p) };
    const same = !planStale() && db.rehab?.ids.includes(origId);
    db.program = p;
    kneeSwap(db.rehab, log, s.id, origId, c.id, p.sessions.some(x => x.ex.some(y => y.id === origId)));
    if (same && planOn()) planOn().quads = quadParts(p, db.rehab.ids); // exercice suivi : le suivi a déjà changé d'exercice, rien à revoir
    setSwap(log, origId, null);
  } else {
    setSwap(log, origId, c.id);
    // Variante hors programme : nom et muscles gardés pour les courbes et la carte
    if (!baseProgram().sessions.some(x => x.ex.some(y => y.id === c.id))) db.oldEx[c.id] = { n: c.n, muscles: c.muscles };
  }
  if (log.plateau) delete log.plateau[e.id];
  ui.open = c.id; ui.swap = null; ui.swapPick = null;
  save(); applyProgram(); render();
}

function undoSwap() {
  const { log, exs } = sessionState(), e = exs.find(x => x.id === ui.swap);
  if (!e || !e.orig || doneSets(log.ex[e.id]).length) return render();
  setSwap(log, e.orig, null);
  ui.open = e.orig; ui.swap = null; ui.swapPick = null;
  save(); render();
}

// e1RM d'une série en cours de saisie (charge et reps connues)

// Chronomètre de série : calculé depuis l'heure de départ (juste même appli cachée), 600 s au plus
const holdSec = () => (ui.hold ? Math.min(600, Math.floor((Date.now() - ui.hold.start) / 1000)) : 0);
const sayHold = txt => setTimeout(() => { const el = $('#holdsr'); if (el) el.textContent = txt; }, 50);
function startHold(exId, i) {
  const x = (logFor(wk(), ui.sid).ex[exId] || [])[i] || {};
  if (x.done) return;
  stopHold();
  ui.rest = null; // le chrono de série coupe le repos en cours
  ui.hold = { ex: exId, i, start: Date.now(), sid: ui.sid };
  render(); sayHold(`Chronomètre démarré, série ${i + 1}`);
}
// Arrête le chronomètre et range la durée dans la série (et dans le champ affiché). 0 s n'écrase pas une durée déjà notée
function stopHold() {
  const h = ui.hold;
  if (!h) return null;
  const sec = holdSec(), log = logFor(wk(), h.sid), x = setAt(log.ex[h.ex] || (log.ex[h.ex] = []), h.i);
  ui.hold = null;
  if (sec > 0 || x.reps == null) { x.reps = sec; x.kg = x.kg > 0 && isHold(h.ex) ? x.kg : 0; }
  const inp = document.querySelector(`[data-in="reps"][data-ex="${h.ex}"][data-i="${h.i}"]`);
  if (inp) inp.value = x.reps;
  save();
  return { sec: x.reps, i: h.i };
}

// Charge d'une série W : kg et pourcentage, ou pourcentage seul si la charge n'est pas connue
function warmLoad(e, kg, pct) {
  const v = warmKg(kg, pct, incFor(e)), p = Math.round(pct * 100) + ' %';
  return v === null ? p : `${String(v).replace('.', ',')} kg <span class="mut">${p}</span>`;
}

// Enregistrement explicite de la liste complète, sans les coches de la séance.
function saveWarmProgram(id) {
  const {s,sid,log,exs}=sessionState(), e=exs.find(x=>x.id===id), rows=log.warmPlan?.[id];
  if (!e || e.orig || e.plan || e.unit==='s' || log.done || !rows) return;
  const pending=db.pendingEdit;
  const find=p=>p?.sessions.find(x=>x.id===sid)?.ex.findIndex(x=>x.id===id && x.unit!=='s') ?? -1;
  const current=find(baseProgram()), future=find(pending?.program);
  if (current<0) return;
  const dlg=document.createElement('dialog');
  dlg.className='hist-dialog warm-dialog';
  dlg.setAttribute('aria-labelledby','warm-save-title');
  dlg.innerHTML=`<form>
    <h1 id="warm-save-title">Enregistrer l’échauffement</h1>
    <p>${esc(s.name)} · ${esc(e.n)}</p>
    <p class="mut">${rows.length?'Les prochaines séances reprendront ces séries.':'Cet exercice n’aura plus de série d’échauffement dans cette séance.'} Les autres séances restent inchangées.</p>
    ${rows.map((x,i)=>`<label>W${i+1} · ${Math.round(x.pct*100)} % · ${mmss(x.rest)} ${x.reps==='10-12'
      ? '<select aria-label="Répétitions W'+(i+1)+'"><option value="10">10 reps</option><option value="11">11 reps</option><option value="12">12 reps</option></select>'
      : '<span>'+x.reps+' reps</span>'}</label>`).join('')}
    ${pending?`<p class="mut">${future>=0?'Cet échauffement remplacera aussi celui prévu':'Cet exercice ne figure plus dans cette séance du programme prévu'} le ${shortDate(pending.date)}.</p>`:''}
    <p role="alert"></p>
    <div class="row"><button type="button" class="ghost">Annuler</button><button class="primary">Enregistrer</button></div>
  </form>`;
  const form=dlg.querySelector('form'), err=form.querySelector('[role=alert]');
  form.querySelector('button').onclick=()=>dlg.close();
  form.onsubmit=ev=>{
    ev.preventDefault();
    const inputs=form.querySelectorAll('label');
    const warm=rows.map((x,i)=>({...x,reps:Number(inputs[i].querySelector('select')?.value ?? x.reps)}));
    const program=editEx(baseProgram(),sid,current,{warm});
    const planned=future>=0 ? editEx(pending.program,sid,future,{warm}) : null;
    if (validateProgram(program).length || (planned && validateProgram(planned).length)) {
      err.textContent='Échauffement incompatible avec le programme. Tes réglages du jour sont conservés.';
      return;
    }
    const previous=db.program, previousPlan=pending?.program;
    db.program=program;
    if (planned) pending.program=planned;
    log.warmPlan[id]=warm.map(x=>({...x,reps:String(x.reps)}));
    try { save(); } catch {
      db.program=previous;
      if (planned) pending.program=previousPlan;
      log.warmPlan[id]=rows;
      err.textContent='Enregistrement impossible. Vérifie l’espace libre.';
      return;
    }
    applyProgram(); dlg.close(); render();
  };
  dlg.onclose=()=>dlg.remove();
  document.body.appendChild(dlg); dlg.showModal();
}

// Toute modification reste locale à la séance jusqu’à l’enregistrement explicite.
function editSessionWarm(id,index) {
  const {log,exs}=sessionState(), idx=exs.findIndex(e=>e.id===id);
  if (log.done || idx<0 || exs[idx].unit==='s') return;
  const rows=warmupFor(exs,idx,log).slice(), add=index===undefined, i=add?rows.length:Number(index);
  if (add ? i>=6 : !rows[i]) return;
  const x=rows[i] || rows.at(-1) || {reps:'10',pct:0.5,rest:60};
  const range=!add && x.reps==='10-12';
  const dlg=document.createElement('dialog');
  dlg.className='hist-dialog warm-dialog';
  dlg.setAttribute('aria-labelledby','warm-title');
  dlg.innerHTML=`<form><h1 id="warm-title">Échauffement · W${i+1}</h1>
    <p class="mut">${esc(exs[idx].n)} · ${exs[idx].orig || exs[idx].plan?'Cette séance uniquement':'Tu pourras ensuite enregistrer l’échauffement dans ton programme.'}</p>
    <label>Répétitions<input name="reps" type="number" inputmode="numeric" min="1" max="30" ${range?'placeholder="10-12"':'required value="'+parseInt(x.reps,10)+'"'}></label>
    <label>Charge de travail (%)<input name="pct" type="number" inputmode="numeric" min="10" max="95" required value="${Math.round(x.pct*100)}"></label>
    <label>Repos (s)<input name="rest" type="number" inputmode="numeric" min="0" max="600" required value="${x.rest}"></label>
    <div class="row"><button type="button" class="ghost" data-cancel>Annuler</button><button class="primary">${add?'Ajouter':'Enregistrer'}</button></div>
    ${add?'':'<button type="button" class="ghost" data-remove>Supprimer cette série</button>'}</form>`;
  const form=dlg.querySelector('form');
  function apply() {
    log.warmPlan ||= {};
    log.warmPlan[id]=rows;
    save(); dlg.close(); render();
  }
  form.onsubmit=ev=>{
    ev.preventDefault();
    const {reps,pct,rest}=form.elements;
    rows[i]={reps:reps.value?String(reps.valueAsNumber):'10-12',pct:pct.valueAsNumber/100,rest:rest.valueAsNumber};
    apply();
  };
  if (!add) dlg.querySelector('[data-remove]').onclick=()=>{
    const checks=log.warm?.[id];
    if (checks?.[i] && !confirm('Supprimer cette série d’échauffement déjà validée ?')) return;
    rows.splice(i,1);
    checks?.splice(i,1);
    apply();
  };
  dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
  dlg.onclose=()=>dlg.remove();
  document.body.appendChild(dlg); dlg.showModal();
}

// Les séries W sont rangées dans log.warm, jamais avec les vraies séries : elles ne comptent dans aucune statistique
function toggleWarm(id, i) {
  const { log, exs } = sessionState(), idx = exs.findIndex(e => e.id === id);
  if (idx < 0) return;
  const all = log.warm || (log.warm = {}), arr = all[id] || (all[id] = []);
  while (arr.length <= i) arr.push(false);
  arr[i] = !arr[i];
  if (arr[i]) {
    if (!log.start) beginLog(log);
    const rest=warmupFor(exs,idx,log)[i].rest;
    if (rest) startRest(rest);
    else ui.rest=null;
  }
  save(); render(); clearRest();
}

// Range un champ de la ligne de série. « Arrêt » n'est pas un nombre : il va dans stop, pas dans rir
function setField(x, inp) {
  const v = inp.value;
  if (inp.dataset.in === 'rir') { const [st, why] = v.split(':'); x.stop = st === 'stop' || undefined; x.why = why; }
  x[inp.dataset.in] = v === '' || v.startsWith('stop') ? undefined : +v;
}

// Démarrage de la séance ouverte : suivi des genoux figé, nom et muscles des exercices hors programme gardés pour le calendrier et la carte
function beginLog(log) {
  const s = P.sessions.find(x => x.id === ui.sid);
  // Avant log.start : une séance commencée sans réglages figés est lue comme non suivie
  kneeStart(log, db.rehab, s.id, s.ex.map(e => e.id), kneeToday(s, log));
  log.start = Date.now();
  // Absente du programme enregistré : gardée avec son journal, pour rester lisible après l'arrêt
  if (s.id === KNEE_SID) log.recorded = { ...s, ex: exsOf(s, log) };
  for (const e of sessionState().exs) if (isHold(e.id) || e.plan) db.oldEx[e.id] = { n: e.n, muscles: e.muscles };
}

function toggleSet(exId, i) {
  const key = wk(), log = logFor(key, ui.sid);
  if (ui.hold && ui.hold.ex === exId && ui.hold.i === i) stopHold();
  const sets = log.ex[exId] || (log.ex[exId] = []), { unit, jump } = sessionState().exs.find(e => e.id === exId) || {}, sec = unit === 's';
  const row = document.querySelectorAll(`[data-ex="${exId}"][data-i="${i}"]`);
  const x = setAt(sets, i);
  if (x.done && x.calibration) {
    if (!confirm('Annuler cette série et son étalonnage ? Les répétitions resteront saisies.')) return;
    delete x.calibration; delete x.rir;
  }
  row.forEach(inp => { if (inp.dataset.in) setField(x, inp); });
  // Reps vides : l'objectif affiché (placeholder entier) est pris comme reps faites
  const repsIn = [...row].find(inp => inp.dataset.in === 'reps');
  if (!x.done && x.reps == null && repsIn && /^\d+$/.test(repsIn.placeholder)) x.reps = +repsIn.placeholder;
  if (sec || jump) x.kg = x.kg > 0 && isHold(exId) ? x.kg : 0;
  if (!x.done && !(x.kg >= 0 && x.reps > 0)) { ui.err[exId] = sec ? 'Saisis la durée tenue avant de valider.' : jump ? 'Saisis les reps avant de valider.' : 'Saisis la charge et les reps avant de valider.'; return render(); }
  if (sec && x.reps > 600) { ui.err[exId] = 'Durée de 600 s au plus.'; return render(); }
  delete ui.err[exId];
  x.done = !x.done;
  rememberMove(log, sessionState().exs.find(e => e.id === exId), ui.sid);
  if (i === 0) rememberStart(log,sessionState().exs.find(e=>e.id===exId),ui.sid);
  if (x.done) {
    if (!log.start) beginLog(log);
    log.light = light(key);
    // Superset : pas de repos après A tant que la même série de B reste à faire
    const { pages } = sessionState(), pg = pages.find(p => p.some(e => e.id === exId)), isA = pg.length === 2 && pg[0].id === exId;
    // Repos du superset = celui de B, même si A est validée après B ; A seule (B sans cette série) : son propre repos
    const nB = isA ? plannedSets(key, pg[1]) : 0;
    // Repos du superset : pairRest de A, sinon celui de B (ssRest) ; A seule (B sans cette série) : son propre repos
    if (!(isA && ssNoRest(true, i, nB, log.ex[pg[1].id]))) startRest(pg.length === 2 && (!isA || i < nB) ? ssRest(pg[0], pg[1]) : pg[0].rest + (hintFor(pg[0], ui.sid).move?.rest || 0));
  }
  save(); render(); clearRest();
  if (x.done) askLastRir(exId, i);
}
// Dernière série validée sans RIR : la fenêtre s'ouvre seule, un toucher suffit (choix de l'utilisateur, 31/12/2026). Fermer = plus tard.
// Superset : demandé après B, pour A puis B. Pas en semaine allégée, où le RIR ne change pas la suite
function askLastRir(exId, i) {
  const { key, log, pages } = sessionState(), page = pages.find(p => p.some(e => e.id === exId)) || [];
  if (log.done || log.light || i !== plannedSets(key, page.find(e => e.id === exId)) - 1) return;
  const last = page.map(e => ({ e, i: plannedSets(key, e) - 1 })).filter(({ e, i }) => e.unit !== 's' && !e.jump && i >= 0);
  if (last.some(({ e, i }) => !log.ex[e.id]?.[i]?.done)) return;
  const ask = list => {
    const next = list.find(({ e, i }) => { const x = log.ex[e.id][i]; return x.done && !x.stop && !x.rirUnknown && !isRir(x.rir); });
    if (next) showRir(next.e.id, next.i, false, () => ask(list.slice(list.indexOf(next) + 1)));
  };
  ask(last);
}

// ---------- Suivi des genoux ----------
const KNEE_SIDES = { l: 'Gauche', r: 'Droit' };
const KNEE_STATES = { review: ['high', '⚠ Charge à revoir'], missing: ['mid', '… Bilan incomplet'], ok: ['info', '✓ Séance tolérée'] };
// Deux listes gauche / droit. « – » = pas de réponse : un curseur partirait de 0 et ferait passer un oubli pour une absence de douleur
// sides : le genou suivi par le programme guidé, les deux sans programme
const kneePair = (v, attrs, what, sides = kneeSidesOf(planOn())) => `<div class="grid2 knee">${sides.map(([k]) => [k, KNEE_SIDES[k]]).map(([k, l]) => `<label class="mut">${l}<select ${attrs} data-side="${k}" aria-label="Genou ${l.toLowerCase()}, ${what}, de 0 à 10"><option value="">–</option>${[...Array(11).keys()].map(n => `<option value="${n}"${v[k] === n ? ' selected' : ''}>${n}${n === 0 ? ' · aucune' : n === 10 ? ' · maximale' : ''}</option>`).join('')}</select></label>`).join('')}</div>`;

const kneeToday = (s, log) => { const r = kneesOf(); return kneeDay(s.id, log, r, LIBRARY, kneeSids(P, r)); };
// Séance de sauts : liste sans réponse d'avance, comme les notes
const kneeAsk = (label, attrs, list, v) => `<label class="mut knee" style="display:block;margin-top:10px">${label}<select ${attrs}><option value="">–</option>${list.map(([k, l]) => `<option value="${k}"${String(v) === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
const askSport = (attrs, v) => kneeAsk('Autre sport avec impacts depuis ta dernière séance&nbsp;?', attrs, [['no', 'Non'], ['recent', 'Oui, hier ou aujourd\'hui'], ['old', 'Oui, avant']], v);
const askLand = (attrs, v) => kneeAsk('Réceptions propres sur toutes les séries&nbsp;?', attrs, [['true', 'Oui'], ['false', 'Non']], v);
const sportAdvice = v => (v === 'recent' ? '<div class="banner mid" style="margin:10px 0 0"><b>⚠ Reporte les sauts</b><br>Laisse deux jours pleins après un sport avec impacts.</div>' : '');
// Avant la séance : note du geste de référence. Rien au niveau 0 : la carte du jour la demande
function viewKneePre(s, log) {
  if (!db.rehab || kneeToday(s, log).iso || !exsOf(s, log).some(e => e.rehab)) return '';
  const pre = log.knees?.pre || {};
  return `<div class="card"><div class="disp">Tes genoux avant la séance</div><div class="row"><span>Geste : <b>${esc(pre.ref || db.rehab.ref)}</b></span><button class="ghost" data-a="knee-ref">Modifier</button></div>${kneePair(pre, 'data-knee="pre"', 'douleur avant la séance')}${kneeToday(s, log).plan?.role === 'jump' ? askSport('data-knee="sport"', log.knees?.sport) + `<div role="status" id="kneeSport">${sportAdvice(log.knees?.sport)}</div>` : ''}<div class="mut" style="margin-top:6px">Facultatif. Enregistré dès que tu choisis.</div></div>`;
}

// Pendant : pic de douleur sur un exercice suivi, sous ses séries
function viewKneePeak(e, log) {
  if (!e.rehab) return '';
  const id = e.orig || e.id, v = log.knees?.ex?.[id] || {}, at = `data-knee="ex" data-kx="${id}"`;
  return `<div class="exsum"><div>Genoux · pic de douleur pendant l'exercice</div>${kneePair(v, at, 'pic pendant ' + esc(e.n))}${e.jump ? askLand(at + ' data-f="ok"', v.ok) : ''}<details class="more"${v.amp || v.note ? ' open' : ''}><summary>Amplitude et note</summary><div class="knee"><select ${at} data-f="amp" aria-label="Amplitude, ${esc(e.n)}">${[['', 'Amplitude : –'], ['full', 'Amplitude complète'], ['partial', 'Amplitude réduite']].map(([k, l]) => `<option value="${k}"${(v.amp || '') === k ? ' selected' : ''}>${l}</option>`).join('')}</select><textarea ${at} data-f="note" maxlength="300" rows="2" style="margin-top:8px" aria-label="Note sur les genoux, ${esc(e.n)}">${esc(v.note || '')}</textarea></div></details></div>`;
}

// Question du lendemain au même geste. k = clé de la séance, ou jour des prises (niveau 0)
function askMorrow(k, { pre, plan }, what) {
  // Séance ou programme guidé : genoux notés avant, sinon ceux suivis aujourd'hui
  const noted = plan || planOn() ? kneeSidesOf().filter(([s]) => pre?.[s] !== undefined) : [];
  return `<div style="margin-top:6px">Même geste : <b>${esc(pre?.ref || db.rehab.ref)}</b></div>${kneePair({}, `data-post="${esc(k)}"`, what, noted.length ? noted : undefined)}<div class="err" role="alert" id="err-${isDate(k) ? 'iso' : 'knee'}"></div><div class="row" style="margin-top:10px"><button class="primary" style="flex:1" data-a="knee-post" data-k="${esc(k)}">Enregistrer</button><button style="flex:1" data-a="knee-skip" data-k="${esc(k)}">Geste non refait</button></div>`;
}
// Après : relevé du lendemain, attaché à sa séance même en cas de retard
function viewKneeCard() {
  const k = db.rehab?.on && kneePending(db.logs, Date.now());
  if (!k) return '';
  const { knees } = db.logs[k], { end } = knees;
  const h = Math.round((Date.now() - end) / 3600e3), when = h < 48 ? h + ' h' : Math.round(h / 24) + ' jours';
  return `<div class="card" id="kneePost"><div class="disp">Comment vont tes genoux ?</div><div class="mut">${esc(calendarName(k))} · terminée il y a ${when}</div>${askMorrow(k, knees, 'douleur après la séance')}</div>`;
}

// ---- Isométrie du jour (niveau 0) : même carte et mêmes données sur l'accueil et en haut des séances jambes ----
// ui.iso = { day, s, sec } : formulaire d'une prise ouvert. data-day : jour affiché, où va la saisie même si minuit est passé
const isoDose = ({ s, sec, n }) => `${s} × ${sec} s, ${n} fois par jour`;
function viewIso() {
  const p = planOn(), t = today(), day = p && isoPending(db.daily, t), dose = p?.dose[0]?.[0], card = (html, title = 'Isométrie du jour') => `<div class="card knee" id="iso"><div class="disp">${title}</div>${html}</div>`;
  if (!p || (!day && (p.pause || p.level))) return '';
  // Lendemain d'abord, encore demandé pendant une pause et après le passage au niveau 1
  if (day) return card(`<div class="mut">Tes prises du ${esc(frDate(day))}.${p.level || p.pause ? '' : ' À noter avant ta prochaine prise.'}</div>${askMorrow(day, db.daily[day].iso, 'douleur après les prises')}`, 'Comment vont tes genoux ?');
  if (!dose) return card(`<div style="margin-top:6px">Règle ta dose : séries, secondes et prises par jour.</div>${wideBtn('kp-open', 'Ouvrir le programme guidé ›')}`);
  const { max = db.rehab.max, pre = {}, peak = {}, takes = [] } = db.daily[t]?.iso || {}, e = planDef(dose.id, LIBRARY), n = takes.length, f = ui.iso?.day === t ? ui.iso : null;
  const num = (k, label, top) => `<label class="mut">${label}<input type="number" inputmode="numeric" min="1" max="${top}" data-iso="${k}" value="${esc(f[k] ?? '')}"></label>`;
  let h = `<div class="mut" id="isoDay"></div><div style="margin-top:6px"><b>${esc(e.n)}</b> · ${isoDose(dose)}</div><div class="mut">${esc(e.cue)}. Repos repère : ${e.rest / 60} min.</div>
    <div class="row" style="margin-top:10px"><b id="isoDone">${!n ? `Aucune prise faite sur ${dose.n}` : n > dose.n ? `${n} prises faites, ${dose.n} prévue${dose.n > 1 ? 's' : ''}` : `Prise ${n} sur ${dose.n} faite`}</b><span aria-hidden="true" style="letter-spacing:4px">${'✓'.repeat(Math.min(n, dose.n))}${'○'.repeat(Math.max(0, dose.n - n))}</span></div>`;
  if (!n) h += `<div style="margin-top:10px">Douleur avant la première prise · geste : <b>${esc(pre.ref || db.rehab.ref)}</b></div>${kneePair(pre, `data-iso="pre" data-day="${t}"`, 'douleur avant la première prise')}`;
  if (f) h += `<fieldset id="isoForm"><legend>Nouvelle prise</legend><div class="grid2">${num('s', 'Séries', 10)}${num('sec', 'Secondes tenues', 600)}</div><button class="ghost swapbtn" data-a="iso-guide" aria-haspopup="dialog">Compte à rebours</button><div class="err" role="alert" id="err-iso"></div><div class="row" style="margin-top:10px"><button class="primary" style="flex:1" data-a="iso-save">Enregistrer la prise</button><button class="ghost" data-a="iso-cancel">Annuler</button></div></fieldset>`;
  else h += n < ISO_MAX ? `<button class="${n < dose.n ? 'primary' : ''}" style="width:100%;margin-top:10px" data-a="iso-add" aria-describedby="isoDone">Noter une prise</button>` : `<div class="mut">${ISO_MAX} prises au plus par jour.</div>`;
  if (n) h += `<div style="margin-top:12px">Pic de douleur pendant les prises du jour</div>${kneePair(peak, `data-iso="peak" data-day="${t}"`, 'pic pendant les prises du jour')}${kneeSidesOf(p).some(([k]) => peak[k] > max) ? `<div class="err" role="alert">⚠ Au-dessus de ton seuil (${max}/10).</div>` : ''}${f ? '' : `<button class="ghost" style="width:100%;margin-top:8px" data-a="iso-del" data-day="${t}">Retirer la dernière prise</button>`}`;
  return card(h);
}
// Prises et notes d'une journée, contrôlées avant d'être gardées
function isoPut(day, v) {
  const d = db.daily[day] || (db.daily[day] = {}), iso = cleanIso(v);
  if (iso) d.iso = iso; else delete d.iso;
  save();
}
// Après un rendu : bouton demandé, sinon titre de la carte, sinon titre de la page
function isoShow(sel) { render(); const el = $(sel) || $('#iso .disp') || $('#view h1'); if (el) { if (el.tabIndex < 0) el.tabIndex = -1; el.focus({ preventScroll: true }); } }
// Note choisie, ou champ du formulaire
function isoSet(i) {
  const { iso: k, side, day } = i.dataset, v = i.value === '' ? undefined : +i.value, old = db.daily[day]?.iso;
  if (!side) { ui.iso[k] = v; return; }
  isoPut(day, { ...old, [k]: { ...(k === 'pre' && { ref: db.rehab.ref }), ...old?.[k], [side]: v } });
  if (day === today()) render(); else isoShow('#iso .disp');
}
function isoClick(a, t) {
  const dose = planOn()?.dose[0]?.[0], f = ui.iso, day = a === 'iso-del' ? t.dataset.day : f?.day, old = db.daily[day]?.iso || {}, takes = old.takes || [], last = takes.at(-1);
  ui.err.iso = '';
  // Rien n'est encore noté : le jour du toucher. S'il a changé, la question de la veille passe avant le formulaire
  if (a === 'iso-add') { ui.iso = { day: today(), s: dose.s, sec: dose.sec }; return isoShow('#isoForm'); }
  if (a === 'iso-save' || a === 'iso-guide') {
    const [top, min, max, what] = a === 'iso-save' ? [10, 1, 600, ''] : [5, 5, 120, ' pour le compte à rebours'];
    const bad = !isInt(f.s, 1, top) ? ['s', `Séries : un nombre entier de 1 à ${top}${what}.`] : !isInt(f.sec, min, max) && ['sec', `Secondes tenues : un nombre entier de ${min} à ${max}${what}.`];
    ui.err.iso = bad ? bad[1] : ''; showErr('iso');
    if (bad) return $(`[data-iso="${bad[0]}"]`)?.focus();
    if (what) return openGuide(planDef(dose.id, LIBRARY), f);
    isoPut(day, { max: db.rehab.max, ...old, takes: [...takes, { at: Date.now(), id: dose.id, s: f.s, sec: f.sec }] });
  }
  if (a === 'iso-del') {
    if (!last) return render();
    const only = takes.length < 2;
    if (!confirm(`Retirer la dernière prise, ${last.s} × ${last.sec} s ?${only && old.peak ? ' Le pic de douleur du jour sera retiré aussi.' : ''}`)) return;
    isoPut(day, only ? { pre: old.pre } : { ...old, takes: takes.slice(0, -1) });
  }
  ui.iso = null; isoShow('[data-a="iso-add"]');
}
// Appli rouverte un autre jour (ui.drawn = jour du dernier rendu) : les écrans qui portent la carte sont redessinés, sauf pendant une saisie
function newDay() {
  const typing = ui.iso?.day === ui.drawn || document.activeElement?.matches('input,textarea') || [...document.querySelectorAll('#view [data-post]')].some(s => s.value !== '');
  if (!document.hidden && planOn() && ui.drawn !== today() && (ui.tab === 'dash' || (ui.tab === 'work' && !ui.focus)) && !typing) render();
}

// Note choisie pendant la séance : une valeur vide retire la note
function kneeSet(i) {
  const log = logFor(wk(), ui.sid), k = { ...log.knees }, { knee, side, f, kx } = i.dataset, name = side || f || knee;
  // Conseil écrit sans redessiner : la liste garde le focus
  if (knee === 'sport') { const box = $('#kneeSport'); if (box) box.innerHTML = sportAdvice(i.value); }
  const o = knee === 'sport' ? k : knee === 'pre' ? (k.pre = { ref: db.rehab.ref, ...k.pre }) : ((k.ex = { ...k.ex })[kx] = { ...k.ex[kx] });
  if (i.value === '') delete o[name]; else o[name] = side ? +i.value : f === 'ok' ? i.value === 'true' : i.value;
  const clean = cleanKnees(k);
  if (clean) log.knees = clean; else delete log.knees;
  save();
}

// ---- Progrès : courbes gauche et droite, tableau avant / lendemain, correction ----
// Couleurs contrôlées sur fond #1c1e24 (daltonisme compris) ; trait plein et ronds à gauche, pointillé et carrés à droite
const KNEE_LOOK = { l: ['#d97706', '', 'G'], r: ['#0d9488', '6 4', 'D'] };
const kneeMark = (s, x, y) => (s === 'l' ? `<circle cx="${x}" cy="${y}" r="4.5" fill="${KNEE_LOOK.l[0]}" stroke="#1c1e24" stroke-width="1.5"/>` : `<rect x="${x - 5.5}" y="${y - 5.5}" width="11" height="11" fill="none" stroke="${KNEE_LOOK.r[0]}" stroke-width="2.5"/>`);
// rows = séances de la période, get(row) = { l, r }. Une note absente coupe la courbe
function kneeChart(rows, get, from, limit) {
  const W = 320, H = 168, L = 22, R = 26, T = 10, B = 24, days = dayDiff(from, today()) || 1;
  const X = d => +(L + (W - L - R) * Math.max(0, dayDiff(from, d)) / days).toFixed(1), Y = v => +(T + (H - T - B) * (1 - v / 10)).toFixed(1);
  let g = [0, 5, 10].map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2e323c"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  if (limit !== undefined) g += `<line x1="${L}" x2="${W - R}" y1="${Y(limit)}" y2="${Y(limit)}" stroke="#9ca3af" stroke-width="1.5" stroke-dasharray="2 4"/>`;
  g += [from, addDays(from, Math.round(days / 2)), today()].map((d, i) => `<text x="${X(d)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][i]}">${shortDate(d)}</text>`).join('');
  const last = {};
  for (const s of ['l', 'r']) {
    let run = [];
    const flush = () => { if (run.length > 1) g += `<polyline points="${run.join(' ')}" fill="none" stroke="${KNEE_LOOK[s][0]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${KNEE_LOOK[s][1]}"/>`; run = []; };
    for (const r of rows) { const v = get(r)[s]; if (v === undefined) flush(); else { run.push(X(r.date) + ',' + Y(v)); last[s] = [X(r.date), v]; } }
    flush();
  }
  for (const r of rows) for (const s of ['r', 'l']) if (get(r)[s] !== undefined) g += kneeMark(s, X(r.date), Y(get(r)[s]));
  const both = last.l && last.r && last.l[1] === last.r[1] && last.l[0] === last.r[0];
  g += both ? `<text class="end" x="${last.l[0] + 9}" y="${Y(last.l[1]) + 4}">G D</text>` : ['l', 'r'].filter(s => last[s]).map(s => `<text class="end" x="${last[s][0] + 9}" y="${Y(last[s][1]) + 4}">${KNEE_LOOK[s][2]}</text>`).join('');
  const val = (r, s) => get(r)[s] ?? 'non noté';
  g += rows.map(r => `<rect class="hit" x="${X(r.date) - 12}" y="0" width="24" height="${H - B}" fill="transparent" tabindex="0" role="button" data-a="knee-pt" data-k="${esc(r.k)}" aria-label="${esc(frDate(r.date))}, gauche ${val(r, 'l')}, droit ${val(r, 'r')}"${ui.kneePt === r.k ? ' stroke="#9ca3af"' : ''}/>`).join('');
  return `<svg class="kneechart" viewBox="0 0 ${W} ${H}" role="group" aria-label="Douleur de chaque genou, de 0 à 10">${g}</svg>`;
}
function viewKneeStats() {
  const all = kneeRows(db.logs, db.daily);
  if (!all.length && !db.rehab?.on) return db.rehab?.hist?.length ? `<h2 id="knees">Genoux</h2><div class="card knee">${viewPlanHist()}</div>` : '';
  const weeks = ui.kneeW || 4, from = addDays(today(), -7 * weeks), rows = all.filter(r => r.date >= from), when = ui.kneeM || 'post';
  const chips = (k, list, cur) => `<div class="chips">${list.map(([v, l]) => `<button class="${v === cur ? 'on' : ''}" data-a="knee-view" data-f="${k}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
  const moves = [...new Map(all.flatMap(r => [r.pre.ref, r.post.ref]).filter(Boolean).map(m => [normName(m), m])).values()], latest = all.map(r => r.pre.ref || r.post.ref).filter(Boolean).at(-1), move = moves.find(m => m === ui.kneeRef) || moves.find(m => sameMove(m, latest));
  const exs = [...new Set(all.flatMap(r => Object.keys(r.ex)))], ex = exs.includes(ui.kneeEx) ? ui.kneeEx : exs[0], name = id => exById(id)?.n || db.oldEx[id]?.n || planName(id, LIBRARY);
  const get = r => (when === 'ex' ? r.ex[ex] || {} : normName(r[when].ref || move || '') === normName(move || '') ? r[when] : {});
  const pick = (f, list, cur, label) => (list.length > 1 ? `<select data-kf="${f}" aria-label="${label}">${list.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : '');
  let h = `<h2 id="knees">Genoux</h2><div class="card knee">${chips('kneeW', [[4, '4 semaines'], [12, '12 semaines']], weeks)}${chips('kneeM', [['pre', 'Avant'], ['ex', 'Pic'], ['post', 'Lendemain']], when)}`;
  h += when === 'ex' ? pick('kneeEx', exs.map(id => [id, name(id)]), ex, 'Exercice') : pick('kneeRef', moves.map(m => [m, m]), move, 'Geste de référence');
  if (!rows.length) return h + `<p class="mut">${all.length ? 'Aucun relevé sur cette période.' : 'Tes relevés apparaîtront après ta première séance suivie.'}</p>${viewPlanHist()}</div>`;
  h += `<div class="mut" style="margin-top:8px">Douleur de 0 à 10 · ${esc(when === 'ex' ? 'pic · ' + (ex ? name(ex) : 'aucun exercice noté') : `${when === 'pre' ? 'avant la séance' : 'le lendemain'} · ${move || 'aucun geste noté'}`)}</div>
    <div class="kneekey">${when === 'ex' && db.rehab ? `<span class="mut" style="order:1"><svg width="24" height="14" aria-hidden="true"><line x1="0" x2="24" y1="7" y2="7" stroke="#9ca3af" stroke-width="1.5" stroke-dasharray="2 4"/></svg>Seuil actuel ${db.rehab.max}</span>` : ''}${Object.entries(KNEE_SIDES).map(([s, l]) => `<span><svg width="30" height="14" aria-hidden="true"><line x1="0" x2="30" y1="7" y2="7" stroke="${KNEE_LOOK[s][0]}" stroke-width="2" stroke-dasharray="${KNEE_LOOK[s][1]}"/>${kneeMark(s, 15, 7)}</svg>${l}</span>`).join('')}</div>${kneeChart(rows, get, from, when === 'ex' ? db.rehab?.max : undefined)}`;
  const pt = rows.find(r => r.k === ui.kneePt);
  h += `<div role="status" class="mut">${pt ? `<b style="color:var(--txt)">${esc(frDate(pt.date))}</b> · gauche ${get(pt).l ?? 'non noté'}, droit ${get(pt).r ?? 'non noté'}` : 'Touche une séance pour lire ses notes. Une note absente laisse un trou.'}</div>`;
  const gap = v => (v === null ? '–' : v > 0 ? '+' + v : String(v)), line = (r, s) => { const o = when === 'ex' ? [get(r)[s] ?? '–'] : [r.pre[s] ?? '–', r.post[s] ?? '–', gap(kneeGap(r, s))]; return `<td class="s">${KNEE_SIDES[s]}</td>${o.map(v => `<td>${v}</td>`).join('')}`; };
  h += `<table class="kneetab"><thead><tr><th>${rows.some(r => r.iso) ? 'Jour' : 'Séance'}</th><th>Genou</th>${(when === 'ex' ? ['Pic'] : ['Avant', 'Lendemain', 'Écart']).map(t => `<th>${t}</th>`).join('')}</tr></thead>${rows.slice().reverse().map(r => `<tbody><tr><th rowspan="2"><button class="ghost" data-a="knee-edit" data-k="${esc(r.k)}" aria-label="Corriger le relevé du ${esc(frDate(r.date))}">${shortDate(r.date)} ✎</button>${r.iso ? '<div>Isométrie</div>' : r.adapted ? `<div>Adaptée</div>${stepOf(db.logs[r.k]) && `<div>Étape ${stepOf(db.logs[r.k])}</div>`}` : ''}</th>${line(r, 'l')}</tr><tr>${line(r, 'r')}</tr></tbody>`).join('')}</table>`;
  if (when !== 'ex' && rows.some(r => !sameMove(r.pre.ref, r.post.ref))) h += '<p class="mut">Pas d\'écart quand le geste du lendemain est différent.</p>';
  return h + viewPlanHist() + '</div>';
}
// Corriger ou supprimer un relevé, séance ou journée de prises (k = le jour). Le verdict des séances suivantes est recalculé
function editKnees(k) {
  const iso = isDate(k) && db.daily[k]?.iso, log = iso ? isoLog(iso) : db.logs[k], n = log?.knees;
  if (!n?.adj) return;
  const ids = Object.keys(n.adj).filter(id => n.ex?.[id] || Object.keys(log.ex).some(x => x === id || x === id + HOLD || x === log.swap?.[id])), name = id => exById(id)?.n || db.oldEx[id]?.n || planName(id, LIBRARY);
  const block = (key, title, v, ref, more = '') => `<fieldset data-block="${esc(key)}"><legend>${esc(title)}</legend>${ref === undefined ? '' : `<label class="mut">Geste<input type="text" maxlength="40" name="ref" value="${esc(ref)}"></label>`}${kneePair(v, '', esc(title), kneeSidesOf())}${more}</fieldset>`;
  // Lendemain pas encore arrivé : ni note ni réponse vide, sinon la question ne viendrait jamais. Suivi libre : comme avant
  const early = iso ? k >= today() : !!planOn() && Date.now() - n.end < KNEE_WAIT;
  const dlg = document.createElement('dialog');
  dlg.className = 'hist-dialog knee';
  dlg.setAttribute('aria-labelledby', 'knee-title');
  dlg.innerHTML = `<form><h2 id="knee-title">Corriger le relevé</h2><b>${iso ? 'Isométrie du jour' : esc(calendarName(k))}</b><div class="mut">${esc(frDate(calendarDate(log) || k.slice(0, 10)))}</div>
    ${block('pre', iso ? 'Avant la première prise' : 'Avant la séance', n.pre || {}, n.pre?.ref || db.rehab?.ref || '', n.plan?.role === 'jump' ? askSport('name="sport"', n.sport) : '')}${ids.map(id => block('ex:' + id, 'Pic · ' + name(id), n.ex?.[id] || {}, undefined, isJump(id) ? askLand('name="ok"', n.ex?.[id]?.ok) : '')).join('')}${early ? '<div class="mut" style="margin-top:12px">La note du lendemain te sera demandée plus tard.</div>' : block('post', 'Le lendemain', n.post || {}, n.post?.ref || n.pre?.ref || db.rehab?.ref || '')}
    ${n.post && n.end ? `<div class="mut">Relevé noté ${Math.round((n.post.at - n.end) / 3600e3)} h après la séance.</div>` : ''}<p role="alert" class="err"></p>
    <div class="row"><button type="button" class="ghost" data-cancel>Annuler</button><button class="primary">Enregistrer</button></div><button type="button" class="ghost" style="width:100%;margin-top:8px;color:var(--danger)" data-del>Supprimer ce relevé</button></form>`;
  const put = knees => {
    const previous = iso || log.knees, set = v => { if (iso) db.daily[k].iso = v; else log.knees = v; };
    set(iso ? cleanIso({ ...iso, pre: knees.pre, peak: Object.values(knees.ex || {})[0], post: knees.post }) : cleanKnees(knees));
    try { save(); } catch { set(previous); dlg.querySelector('[role=alert]').textContent = 'Enregistrement impossible. Le relevé initial est conservé.'; return; }
    dlg.close(); render();
  };
  dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
  // Réponse vide gardée : la carte du lendemain ne revient pas pour un relevé supprimé
  dlg.querySelector('[data-del]').onclick = () => { if (confirm(`Supprimer toutes les notes de genoux de cette ${iso ? 'journée ? Les prises' : 'séance ? Les séries'} sont conservées.`)) put({ phase: n.phase, adj: n.adj, plan: n.plan, end: n.end, ...(!early && { post: { at: Date.now() } }) }); };
  dlg.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const out = { ...n, ex: { ...n.ex } };
    dlg.querySelectorAll('[data-block]').forEach(b => {
      const key = b.dataset.block, v = Object.fromEntries([...b.querySelectorAll('[data-side]')].filter(s => s.value !== '').map(s => [s.dataset.side, +s.value])), ref = b.querySelector('[name=ref]')?.value;
      // Réponse vide : retirée par cleanKnees()
      const sport = b.querySelector('[name=sport]'), land = b.querySelector('[name=ok]');
      if (sport) out.sport = sport.value;
      if (key === 'pre') out.pre = { ref, ...v };
      else if (key === 'post') { if (hasAdj(v)) out.post = { ref, ...v, at: n.post?.at || Date.now() }; else if (n.post) out.post = { at: n.post.at }; }
      else { const { l, r, ...rest } = n.ex?.[key.slice(3)] || {}; out.ex[key.slice(3)] = { ...rest, ...v, ...(land && { ok: land.value ? land.value === 'true' : undefined }) }; }
    });
    put(out);
  };
  dlg.onclose = () => dlg.remove();
  document.body.appendChild(dlg); dlg.showModal();
}

// Réglages : brouillon ui.kn, enregistré par « Activer » ou « Enregistrer »
// Programme enregistré, ici et dans les adaptations : la séance facultative ne se règle pas par phase
const progExs = () => baseProgram().sessions.flatMap(s => s.ex).filter((e, i, a) => a.findIndex(x => x.id === e.id) === i);
const kneeList = () => { const all = progExs(), knee = all.filter(e => (e.joints || []).includes('genoux')); return knee.length ? knee : all; };
function kneeDraft() {
  return ui.kn ||= db.rehab ? structuredClone(db.rehab) : { on: false, ref: '', max: null, ids: kneeList().map(e => e.id).filter(id => ['legext', 'hack', 'presse', 'split'].includes(id)), phase: 0, phases: ['Trouver une charge tolérée', 'Réintroduire le mouvement', 'Renforcer', 'Revenir aux gestes visés'].map(n => ({ n, adj: {} })) };
}
// Phase en cours : changée à la main seulement
function viewKneePhase() {
  const r = db.rehab, days = r.phaseAt ? dayDiff(r.phaseAt, today()) : 0;
  return `<h2>Phase en cours</h2><div class="card knee"><b>Phase ${r.phase + 1} sur ${r.phases.length} · ${esc(r.phases[r.phase].n)}</b><div class="mut">${days < 1 ? 'Depuis aujourd\'hui' : `Depuis ${days} jour${days > 1 ? 's' : ''}`}. Tu changes de phase toi-même.</div>
    <label style="display:block;margin-top:10px">Changer ou recommencer<select id="kneePhase">${r.phases.map((p, i) => `<option value="${i}"${i === r.phase ? ' selected' : ''}>${i + 1} · ${esc(p.n)}</option>`).join('')}</select></label><button style="width:100%;margin-top:8px" data-a="knee-phase">Passer à cette phase</button></div>`;
}
// Adaptations d'une phase : une ligne par exercice suivi de chaque séance
const KNEE_MODES = { plan: 'Comme prévu', adj: 'Adapté', off: 'Mis de côté', hold: 'Isométrie (secondes)' };
const kneeMode = a => (!hasAdj(a) ? 'plan' : a.off ? 'off' : a.hold ? 'hold' : 'adj');
function viewKneeAdj(d) {
  const i = d.edit ?? d.phase, p = d.phases[i], w = week();
  const num = (k, f, v, label, max) => `<label class="mut">${label}<input type="number" inputmode="numeric" min="1" max="${max}" data-kn="${f}" data-kk="${k}" value="${esc(v ?? '')}"></label>`;
  let h = `<h2>Adaptations</h2><div class="card knee"><label>Phase à régler<select data-kn="edit">${d.phases.map((x, j) => `<option value="${j}"${j === i ? ' selected' : ''}>${j + 1} · ${esc(x.n)}</option>`).join('')}</select></label>
    <label style="display:block;margin-top:10px">Nom<input type="text" maxlength="60" data-kn="name" value="${esc(p.n)}"></label><div class="mut" style="margin-top:8px">Les dosages sont à fixer avec ton kiné. Ton programme n'est pas modifié : l'appli garde toujours la consigne la plus prudente entre le programme et la phase.</div>`;
  for (const s of baseProgram().sessions) {
    const list = s.ex.filter(e => d.ids.includes(e.id));
    if (!list.length) continue;
    h += `<h2>${esc(s.name)}</h2>`;
    for (const e of list) {
      const k = s.id + '|' + e.id, a = p.adj[k], mode = kneeMode(a), r = rangeFor(w, e);
      h += `<div style="border-top:1px solid var(--line);padding:10px 0"><div class="row"><b>${esc(e.n)}</b><span class="mut">Prévu ${setsFor(w, e)} × ${rangeTxt(r)}${e.unit === 's' ? ' s' : ''}</span></div><select data-kn="mode" data-kk="${k}" aria-label="Réglage de ${esc(e.n)}, ${esc(s.name)}" style="margin-top:6px">${Object.entries(KNEE_MODES).filter(([m]) => m !== 'hold' || e.unit !== 's').map(([m, l]) => `<option value="${m}"${m === mode ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
      if (mode === 'adj') h += `<div class="grid2" style="margin-top:8px">${num(k, 's', a.s, 'Séries', 10)}<label class="mut">RIR minimum<select data-kn="rir" data-kk="${k}"><option value="">Celui du bloc</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${a.rir === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>${num(k, 'a', a.r?.[0], e.unit === 's' ? 'Secondes, bas' : 'Reps, bas', 100)}${num(k, 'b', a.r?.[1], e.unit === 's' ? 'Secondes, haut' : 'Reps, haut', 100)}</div>`;
      if (mode === 'hold') h += `<div class="grid2" style="margin-top:8px">${num(k, 's', a.s, 'Séries', 10)}${num(k, 'sec', a.r?.[0], 'Secondes tenues', 600)}</div>`;
      h += `</div>`;
    }
  }
  return h + `</div>`;
}
// Avant de désactiver : ce qui attend chaque exercice suivi, sans adaptation. exs(séance) = exercices à décrire
function kneeAfter(exs = s => s.ex.filter(e => db.rehab.ids.includes(e.id))) {
  return baseProgram().sessions.flatMap(s => exs(s).map(e => {
    if (e.rehab?.off) return `• ${e.n} (${s.name}) : mis de côté par la phase du suivi libre.`;
    const key = sessionDone(wk(), s.id) ? addDays(wk(), 7) : wk(), w = progWeek(key), r = rangeFor(w, e);
    return `• ${e.n} (${s.name}) : ${plannedSets(key, e)} × ${rangeTxt(r)}${e.unit === 's' ? ' s' : `, RIR ${rirFor(w, e, prevFatigue(key))}`}. ${hintFor(e, s.id, key).text}`;
  })).join('\n');
}
function viewKneeFree() {
  const d = kneeDraft(), on = !!db.rehab?.on, zones = (db.profile.trackedZones || []).filter(z => z.tags.includes('joint:genoux'));
  let h = `<div class="card"><p style="margin-top:0">Note la douleur de chaque genou avant, pendant et le lendemain des séances. ${on ? '<b>Suivi activé.</b>' : 'Désactivé pour l\'instant.'}</p>
    <div class="mut">Ce suivi ne pose aucun diagnostic et ne remplace pas un avis médical. Douleur très intense, fièvre, genou rouge, chaud et très gonflé : consulte dans la journée. Tes notes sont des données de santé : elles restent sur ce téléphone et dans tes fichiers exportés.</div></div>`;
  if (on) h += viewKneePhase();
  h += `<h2>Réglages</h2><div class="card knee"><label>Geste de référence, habituel et toléré<input type="text" maxlength="40" data-kn="ref" value="${esc(d.ref)}" placeholder="Marche, escalier…"></label>
    <label style="display:block;margin-top:12px">Seuil de douleur pendant l'exercice<select data-kn="max" aria-describedby="kneeMax"><option value="">À choisir</option>${[...Array(11).keys()].map(n => `<option value="${n}"${d.max === n ? ' selected' : ''}>${n} / 10</option>`).join('')}</select></label><div class="mut" id="kneeMax">Au-dessus, aucune hausse n'est proposée. À fixer avec ton kiné ou ton médecin.</div>
    <fieldset style="border:0;margin:12px 0 0;padding:0"><legend style="padding:0">Exercices suivis</legend>${kneeList().map(e => `<label class="cfgchk"><input type="checkbox" data-kn="id" value="${e.id}"${d.ids.includes(e.id) ? ' checked' : ''}><span>${esc(e.n)}</span></label>`).join('')}</fieldset>
    ${zones.length ? `<div class="mut">Sur ces exercices, tes notes remplacent le check-in « ${zones.map(z => esc(z.label)).join(', ')} ». Il reste actif pour les autres.</div>` : ''}</div>`;
  if (db.rehab) h += viewKneeAdj(d);
  return h + `<div class="err" role="alert" id="err-knee">${esc(ui.err.knee || '')}</div><button class="primary" style="width:100%;margin-top:10px" data-a="knee-save">${on ? 'Enregistrer' : db.rehab ? 'Réactiver le suivi' : 'Activer le suivi'}</button>${on ? '<button class="ghost" style="width:100%;margin-top:8px" data-a="knee-off">Désactiver le suivi</button>' : ''}`;
}
// Champ des réglages : brouillon mis à jour sans redessiner
function kneeInput(i) {
  const d = kneeDraft(), k = i.dataset.kn, kk = i.dataset.kk, p = d.phases[d.edit ?? d.phase], v = i.value === '' ? undefined : +i.value;
  if (k === 'id') { d.ids = i.checked ? [...d.ids, i.value] : d.ids.filter(x => x !== i.value); if (db.rehab) render(); }
  else if (k === 'edit') { d.edit = +i.value; render(); }
  else if (k === 'name') p.n = i.value;
  else if (k === 'mode') {
    const [sid, id] = kk.split('|'), e = P.sessions.find(s => s.id === sid).ex.find(x => x.id === id);
    if (i.value === 'plan') delete p.adj[kk];
    else p.adj[kk] = i.value === 'off' ? { off: true } : i.value === 'hold' ? { hold: true } : { s: setsFor(week(), e), r: [...rangeFor(week(), e)] };
    render();
  }
  else if (kk) {
    const a = p.adj[kk];
    if (k === 'a' || k === 'b' || k === 'sec') { const r = k === 'sec' ? [v, v] : k === 'a' ? [v, a.r?.[1]] : [a.r?.[0], v]; if (r.every(x => x === undefined)) delete a.r; else a.r = r; }
    else if (v === undefined) delete a[k]; else a[k] = v;
  }
  else if (k === 'max') d.max = i.value === '' ? null : +i.value;
  else if (k === 'ref') d.ref = i.value;
}
function kneeSave() {
  const d = kneeDraft();
  // Réglage incomplet ou refusé : phase et exercice nommés, rien n'est enregistré
  const bad = d.phases.flatMap((p, i) => Object.entries(p.adj).filter(([k, a]) => d.ids.includes(k.split('|')[1]) && !adjOk(a)).map(([k]) => `Phase ${i + 1}, ${exById(k.split('|')[1])?.n || k} : vérifie les séries (1 à 10) et les ${kneeMode(d.phases[i].adj[k]) === 'hold' ? 'secondes (1 à 600)' : 'répétitions (bas, puis haut)'}.`))[0];
  ui.err.knee = !d.ref.trim() ? 'Indique un geste de référence.' : d.max === null ? 'Choisis le seuil de douleur.' : !d.ids.length ? 'Coche au moins un exercice.' : d.phases.some(p => !p.n.trim()) ? 'Donne un nom à chaque phase.' : bad || '';
  if (ui.err.knee) return showErr('knee');
  db.rehab = cleanRehab({ ...d, on: true, since: d.since || today(), phaseAt: d.phaseAt || today() });
  ui.kn = null; save(); applyProgram(); render(); window.scrollTo(0, 0);
}
function kneeClick(a, t) {
  if (a === 'knee-view') { ui[t.dataset.f] = t.dataset.f === 'kneeW' ? +t.dataset.v : t.dataset.v; return render(); }
  if (a === 'knee-pt') { ui.kneePt = ui.kneePt === t.dataset.k ? null : t.dataset.k; return render(); }
  if (a === 'knee-edit') return editKnees(t.dataset.k);
  if (a === 'knee-save') return kneeSave();
  if (a === 'knee-off') {
    if (!confirm('Désactiver le suivi des genoux ? Tes relevés et tes séances sont conservés. Une séance déjà commencée garde ses adaptations.\n\nEnsuite :\n' + kneeAfter())) return;
    db.rehab.on = false; ui.kn = null; save(); applyProgram(); render(); return window.scrollTo(0, 0);
  }
  if (a === 'knee-phase') {
    const n = +$('#kneePhase').value, r = db.rehab;
    if (!confirm(`${n === r.phase ? 'Recommencer' : 'Passer à'} la phase ${n + 1}, « ${r.phases[n].n} » ? Une séance déjà commencée garde ses adaptations.`)) return;
    for (const o of [r, ui.kn]) if (o) Object.assign(o, { phase: n, phaseAt: today() });
    if (ui.kn) delete ui.kn.edit;
    save(); return render();
  }
  if (a === 'knee-ref') {
    const v = (prompt('Geste habituel et toléré, à refaire le lendemain (marche, escalier…)', db.rehab.ref) || '').trim().slice(0, 40), pre = logFor(wk(), ui.sid).knees?.pre;
    if (!v) return;
    db.rehab.ref = v; if (pre) pre.ref = v;
    save(); return render();
  }
  // Relevé du lendemain, d'une séance ou d'une journée de prises
  const { k } = t.dataset, day = isDate(k), note = day ? db.daily[k].iso : db.logs[k].knees, err = day ? 'iso' : 'knee', post = { ref: note.pre?.ref || db.rehab.ref, at: Date.now() };
  if (a === 'knee-skip') delete post.ref;
  else {
    document.querySelectorAll(`#view [data-post="${k}"]`).forEach(s => { if (s.value !== '') post[s.dataset.side] = +s.value; });
    if (post.l === undefined && post.r === undefined) { ui.err[err] = 'Note au moins un genou, ou touche « Geste non refait ».'; return showErr(err); }
  }
  note.post = post; ui.err[err] = ''; save();
  if (day) isoShow('#iso .disp'); else render();
}

// ---------- Programme guidé (tendon rotulien) ----------
// ui.kneeMode = 'free' ou 'plan', ui.kneeSign = rang du signe touché dans KNEE_CARE.
// ui.kp = brouillon des réglages, rien n'est enregistré avant « Confirmer » : { level, to: changement de niveau, sides, ref, max, ids, ex: [{ id, s }] (niveau 0 : sec et n en plus), slots, dow, jumps, delay, tol,
// force: dose de force au niveau 3, comme ex, test: { l, r, force: { n, target, got }, land }, view: aperçu ouvert }. ui.kneeAlert = signe touché avant tout programme
function planOn() { return db.rehab?.on && db.rehab.plan?.on ? db.rehab.plan : null; }
// Suivi des genoux tel qu'il s'applique au programme p : réglages à revoir, ou reprise à confirmer avant les sauts
function kneesOf(p = P) { const plan = planOn(); return rehabFor(db.rehab, p, plan?.level === 3 && planGap(plan)); }
const planStale = () => !!kneesOf(baseProgram())?.plan?.stale;
// Bilan affiché. Réglages à revoir : rien n'est proposé, un signal connu reste
const planNow = () => { const st = planCheck(); return planStale() && st.state !== 'review' ? { state: 'missing', text: 'Réglages à revoir.', todo: ['réglages à confirmer'], next: null } : st; };
const planCheck = () => planState(db.logs, db.rehab, Date.now(), { light: light(wk()), fatigue: Math.max(prevFatigue(wk()), db.fatigue[wk()]?.count || 0), lib: LIBRARY, daily: db.daily });
// Jours d'interruption, prises du niveau 0 comprises
function planGap(p) { return kneeBreak(db.logs, p, Date.now(), db.daily) || (p.level === 3 ? jumpBreak(db.logs, p, Date.now()) : 0); }
const stepId = (level, step) => LIBRARY.KNEE_PLAN.levels[level]?.steps[step]?.id || '';
const PLAN_STATES = { ...KNEE_STATES, hold: ['info', '= Maintenir'], go: ['info', '↑ Progression possible'] };
const PLAN_LEFT = { review: 'Il manque aussi :', missing: 'Il manque :', hold: 'Il reste :', go: 'À vérifier au test :' };
const PLAN_ROLES = { level: 'Renforcement', jump: 'Sauts', force: 'Force' };
const WEEK_DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const SIGNS = 'signes d’alerte', PRO = 'À valider avec un professionnel de santé.';
// Textes de l'Assurance Maladie (V3 § 1), à garder tels quels
const KNEE_CARE = [
  ['Traumatisme grave ou impossibilité de prendre appui et de marcher', 'Appeler sans tarder le 15 ou le 112.'],
  ['Douleur très intense, fièvre associée, genou très gonflé, rouge et chaud, ou genou gonflé avec un traitement anticoagulant ou un trouble de la coagulation', 'Consulter dans la journée.'],
  ['Aggravation progressive, genou instable, blocage, raideur, déformation, gonflement sans fièvre, ou douleur encore présente après 3 jours d’automédication', 'Consulter dans les jours qui viennent.']
];
const outLink = ({ t, url }) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const bullets = list => (list.length ? `<ul>${list.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
const wideBtn = (a, label, v, cls = '') => `<button class="${cls}" style="width:100%;margin-top:8px" data-a="${a}"${v === undefined ? '' : ` data-v="${v}"`}>${label}</button>`;
const capital = t => t.replace(/^./, c => c.toUpperCase());
const stepText = (level, step) => { const { r, tempo, tip } = LIBRARY.KNEE_PLAN.levels[level].steps[step]; return [r && `${r.join(' à ')} répétitions`, tempo && 'tempo ' + tempo, tip && tip.toLowerCase()].filter(Boolean).join(', '); };
// Champs de la dose d'un exercice : [libellé, minimum, maximum]
const doseFields = level => (level ? { s: ['Séries par séance', 1, 5] } : { s: ['Séries par prise', 1, 5], sec: ['Secondes tenues', 5, 120], n: ['Prises par jour', 1, 5] });
const doseLine = x => planName(x.id, LIBRARY) + (x.sec ? ' ' + isoDose(x) : ' × ' + x.s);
const doseText = (level, step, dose = []) => dose.map(({ id, s, sec, n }) => { if (!level) return `${planName(id, LIBRARY)} : ${isoDose({ s, sec, n })}`; const e = planEx(id, LIBRARY, { level, step, s }); return `${e.n} : ${s} × ${rangeTxt(e.r)}${e.unit === 's' ? ' s' : ''}`; });
// Exercices en place, force gardée comprise au niveau 3
const planDoses = p => bullets([...doseText(p.level, p.step, p.dose[p.level]), ...(p.level === 3 && p.force ? doseText(2, p.force.step, p.force.dose).map(t => 'Force · ' + t) : [])]);
// Textes de l'historique : réglage complet, puis différences entre deux suivis a et b
const planText = p => [p.level && `${p.slots} séance${p.slots > 1 ? 's' : ''} par semaine${p.dow === undefined ? '' : `, dont une ajoutée le ${WEEK_DAYS[p.dow].toLowerCase()}`}${p.level === 3 ? `, ${p.jumps} de sauts` : ''}`, ...(p.dose[p.level] || []).map(doseLine)].filter(Boolean).join(' · ');
function planDiff(a, b) {
  const [x, y] = [a.plan, b.plan], put = (label, u, v) => u !== v && `${label} ${u} → ${v}`, less = (l, m) => l.filter(e => !m.includes(e));
  const side = p => ({ l: 'gauche', r: 'droit', b: 'les deux' })[p.sides], day = p => (p.dow === undefined ? 'aucun' : WEEK_DAYS[p.dow].toLowerCase()), name = id => progExs().find(e => e.id === id)?.n || planName(id, LIBRARY);
  const doses = (was = [], now = [], tag = '') => { const old = id => was.find(e => e.id === id); return [...now.filter(e => !old(e.id)).map(e => 'Ajouté : ' + doseLine(e)), ...was.filter(e => !now.some(z => z.id === e.id)).map(e => 'Retiré : ' + planName(e.id, LIBRARY)),
    ...now.filter(e => old(e.id) && doseLine(old(e.id)) !== doseLine(e)).map(e => e.sec ? `${doseLine(old(e.id))} → ${isoDose(e)}` : `${planName(e.id, LIBRARY)} ${old(e.id).s} → ${e.s} séries`)].map(t => tag + t); };
  return [put('Genou suivi', side(x), side(y)), put('Geste', a.ref, b.ref), put('Seuil', a.max, b.max),
    ...less(b.ids, a.ids).map(id => 'Remplacé en plus : ' + name(id)), ...less(a.ids, b.ids).map(id => 'Plus remplacé : ' + name(id)),
    ...doses(x.dose[x.level], y.dose[y.level]), ...doses(x.force?.dose, y.force?.dose, 'Force · '),
    put('Séances genou', x.slots, y.slots), put('Jour ajouté', day(x), day(y)), put('Séances de sauts', x.jumps, y.jumps), put('Pause du tempo X', x.delay + ' s', y.delay + ' s')].filter(Boolean).map(t => t + '.');
}
const planHist = (r, h) => ({ ...r, hist: cleanHist([...(r.hist || []), { at: today(), ...h }]) });
// « Garder la séance actuelle » : suggestion fermée pour la journée
const planKept = r => (r.hist || []).some(x => x.at === today() && x.what === 'maintien' && x.from === stepId(r.plan.level, r.plan.step));
// Pause pour signe d'alerte : dernière pause ou reprise de l'historique, même si d'autres décisions suivent
const signOf = r => { const h = r.plan?.pause && r.hist?.findLast(x => ['pause', 'fin de pause', SIGNS].includes(x.what)); return h?.what === SIGNS ? h : null; };
// Exercices de quadriceps du programme enregistré, à remplacer. Aucun reconnu : liste du suivi libre
const planQuads = () => { const ids = quadsOf(baseProgram()).map(e => e.id); return ids.length ? progExs().filter(e => ids.includes(e.id)) : kneeList(); };

function viewKnees() {
  const p = planOn(), mode = ui.kneeMode || (p || db.rehab?.planError ? 'plan' : 'free');
  const tabs = `<div class="row" role="group" aria-label="Type de suivi" style="align-items:stretch;margin-bottom:10px">${[['free', 'Suivi libre'], ['plan', 'Programme guidé']].map(([v, l]) => `<button style="flex:1" class="${v === mode ? 'on-sel' : ''}" data-a="kp-mode" data-v="${v}" aria-pressed="${v === mode}">${v === mode ? '✓ ' : ''}${l}</button>`).join('')}</div>`;
  if (mode === 'free') return tabs + (p ? '<div class="banner info">Le programme guidé est en cours. Le suivi libre et ses phases reprendront à son arrêt. Le geste et le seuil se règlent dans le programme guidé.</div>' : viewKneeFree());
  return tabs + (ui.kp ? (ui.kp.view && viewPlanPreview(ui.kp)) || viewPlanForm(ui.kp) : p ? viewPlanLevel() : viewPlanEntry());
}

// Motifs de consultation. Signe touché : son message est mis en avant à sa place
function planCare() {
  return `${KNEE_CARE.map(([t, m], i) => (i === ui.kneeSign ? `<div class="banner high" role="alert" id="kneeSign" tabindex="-1"><b>⚠ ${m}</b><br>${t}</div>` : `<div style="border-top:1px solid var(--line);padding:10px 0"><div>${t}</div><b>${m}</b>${wideBtn('kp-sign', 'J\'ai un de ces signes', i)}</div>`)).join('')}
    <div class="mut">Liste indicative. Source :</div>${outLink({ t: 'Assurance Maladie, douleurs du genou', url: 'https://www.ameli.fr/assure/sante/themes/gonalgie/que-faire-cas-faut-consulter' })}`;
}
const planSources = () => `<div class="mut">Repères de la vidéo et des études. ${PRO}</div>${[LIBRARY.KNEE_PLAN.source, ...LIBRARY.KNEE_PLAN.refs].map(outLink).join('')}`;
const planBroken = () => '<div class="banner high"><b>⚠ Le programme guidé n\'a pas pu être lu.</b><br>Il est arrêté. Rien d\'autre n\'est perdu : ton programme, tes séances, tes notes et le suivi libre sont gardés.</div>';

function viewPlanEntry() {
  const broken = db.rehab?.planError;
  return `${broken ? planBroken() + wideBtn('kp-forget', 'Continuer sans programme guidé') : ''}<div class="card" style="margin-top:10px"><p style="margin-top:0">Pour une <b>tendinopathie rotulienne déjà diagnostiquée</b>. L'endroit de la douleur ne suffit pas à en connaître la cause.</p><p>Quatre niveaux, de l'isométrie aux sauts, placés dans tes séances jambes. Tu choisis ta dose et tu confirmes chaque changement.</p><div class="mut">L'appli ne pose aucun diagnostic et n'autorise pas la reprise du sport.</div></div>
    <h2>Quand consulter</h2><div class="card knee">${planCare()}</div><h2>Sources</h2><div class="card knee">${planSources()}</div>${wideBtn('kp-start', broken ? 'Régler à nouveau' : 'Régler le programme', undefined, 'primary')}`;
}

// ---- Réglages : une page, puis un aperçu ----
function planDraft(to) {
  const r = db.rehab, p = planOn(), level = to ?? p?.level, own = planQuads().map(e => e.id);
  const d = { level, to: to !== undefined, sides: p?.sides, ref: r?.ref || '', max: r?.max ?? null, ids: p ? r.ids.filter(id => own.includes(id)) : [], ex: structuredClone(p?.dose[level] || []),
    // Programme changé : nombre de séances et jour à choisir à nouveau
    ...(!planStale() && { slots: p?.level ? p.slots : undefined, dow: p?.dow }), ...(to === undefined && p?.level === 3 && { force: structuredClone(p.force?.dose || []) }), jumps: p?.level === 3 ? p.jumps : undefined, delay: p?.delay ?? 2, test: { force: {} } };
  // En montant, rien n'est coché d'avance. En descendant, la dose connue, sans exercice déconseillé ou masqué
  if (to > p?.level) d.ex = [];
  return planDrop(d);
}
// Exercices du niveau selon planChoices(), ou de la force gardée au niveau 3 (force). can : à cocher. Celui en place reste modifiable, même déconseillé depuis
function planPicks(d, force) {
  const prof = db.profile, p = planOn(), kept = d.to ? [] : ((force ? p.force?.dose : p?.dose[d.level]) || []).map(x => x.id);
  return planChoices(force ? 2 : d.level, LIBRARY, { tags: profTags(), equipment: prof.equipment, refused: prof.refused || [], seen: kneeSeen(db.logs, { ...db.rehab, plan: { sides: d.sides || 'b' } }, db.daily) })
    .map(c => { const off = ['out', 'hidden'].includes(c.group), can = !off || kept.includes(c.id); return { ...c, can, group: off && can ? 'out' : c.group }; });
}
// Retire un exercice devenu impossible à cocher (refusé dans « Mon corps », autre genou suivi)
function planDrop(d) {
  for (const k of ['ex', 'force']) if (d[k]?.length) { const ok = planPicks(d, k === 'force').filter(c => c.can).map(c => c.id); d[k] = d[k].filter(x => ok.includes(x.id)); }
  return d;
}
// Nombres de séances genou possibles. own = séances du programme qui ont un exercice remplacé. Une de plus si withKneeSession() peut la placer ;
// dès 3 au programme, 2 ou 3 au choix : les autres gardent leurs exercices (kneeSids)
function planSlots(d) {
  const p = baseProgram(), own = kneeOwn(p, d).length, some = level => [{ id: LIBRARY.KNEE_PLAN.levels[level].ids[0], s: 1 }];
  const more = own && own < 3 && d.level && withKneeSession(p, { on: true, ids: d.ids, plan: { on: true, level: d.level, step: 0, slots: own + 1, jumps: 1, dose: { [d.level]: some(d.level) }, force: { step: 0, dose: some(2) } } }, LIBRARY) !== p;
  return { own, list: more ? [own, own + 1] : own > 2 && d.level ? [2, 3] : [Math.min(3, own)] };
}
const planCount = d => { const { list } = planSlots(d); return list.length < 2 ? list[0] : list.find(n => n === d.slots); };
// Séance ajoutée à un programme qui a des jours : jour choisi, sinon jour proposé. undefined : aucun jour à enregistrer
const planExtra = d => planCount(d) > planSlots(d).own;
const hasDays = () => baseProgram().sessions.some(s => s.dow !== undefined);
const planDow = d => (planExtra(d) && hasDays() ? d.dow ?? bestDow(baseProgram(), { ids: d.ids, plan: { level: d.level, jumps: d.jumps || 1 } }) ?? undefined : undefined);

// Exercices du niveau, par groupe. force : ceux de la force gardée au niveau 3
function planExList(d, force) {
  const level = force ? 2 : d.level, kp = force ? 'f' : '', all = planPicks(d, force), answers = Object.keys(db.profile.morpho || {}).length, count = list => { const n = {}; for (const c of list) { const w = c.why.split(' · ')[0]; n[w] = (n[w] || 0) + 1; } return Object.entries(n).map(([w, x]) => `${w.toLowerCase()} (${x})`).join(', '); };
  const body = `<button class="ghost" style="width:100%;margin-top:8px" data-a="gen-open" data-keep="1">Ouvrir « Mon corps » et « Ma salle » ›</button>`;
  if (!all.some(c => c.can)) return `<div class="banner mid">Aucun exercice possible à ce niveau : ${count(all)}. Garde le suivi libre, ou change ce filtre.</div>${body}`;
  const row = c => {
    const x = (force ? d.force : d.ex).find(y => y.id === c.id), why = [isHold(c.id) && rangeTxt(planDef(c.id, LIBRARY).r) + ' s', c.why].filter(Boolean).join(' · '), text = `<span>${esc(c.n)}${why ? `<span class="mut" style="display:block">${esc(why)}</span>` : ''}</span>`;
    if (!c.can) return `<div style="padding:8px 0">${text}</div>`;
    return `<label class="cfgchk"><input type="${level ? 'checkbox' : 'radio'}" name="kp-${kp}ex" data-kp="${kp}ex" data-v="${c.id}"${x ? ' checked' : ''}>${text}</label>${x ? Object.entries(doseFields(level)).map(([f, [label, min, max]]) => `<label class="mut" style="display:block;margin:0 0 10px 34px">${label}, de ${min} à ${max}<input type="number" inputmode="numeric" min="${min}" max="${max}" data-kp="${kp + f}" data-v="${c.id}" value="${esc(x[f] ?? '')}" aria-label="${label}, de ${min} à ${max}, ${esc(c.n)}"></label>`).join('') + (level ? '' : `<div class="mut" style="margin:0 0 10px 34px">Repère : ${LIBRARY.KNEE_PLAN.levels[0].ref}, ${rangeTxt(planDef(c.id, LIBRARY).r)} s.</div>`) : ''}`;
  };
  let h = [['seen', 'Bien tolérés'], ['best', 'Conseillés pour toi'], ['ok', 'Possibles'], ['out', 'Déconseillés']].map(([g, l]) => {
    const list = all.filter(c => c.group === g);
    return list.length ? `<div role="group" aria-label="${l}"><b style="display:block;margin-top:12px">${l}</b>${list.map(row).join('')}</div>` : '';
  }).join('');
  const hid = all.filter(c => c.group === 'hidden');
  if (hid.length) h += `<div class="mut" style="margin-top:8px">${hid.length} exercice${hid.length > 1 ? 's' : ''} masqué${hid.length > 1 ? 's' : ''} : ${count(hid)}.</div>`;
  // Morphologie : niveaux 1 et 2 seulement (V3 § 3)
  return h + (answers || !LIBRARY.KNEE_PLAN.levels[level].steps[0].tempo ? '' : `<div class="mut" style="margin-top:8px">Liste neutre : « Mon corps » n'a pas de réponse.</div>${body}`);
}

function viewPlanForm(d) {
  const p = planOn(), K = LIBRARY.KNEE_PLAN, lv = K.levels[d.level], up = d.to && d.level > p.level, step = p && !d.to ? p.step : 0;
  const pick = (k, label, opts, cur, note = '') => `<fieldset><legend>${label}</legend>${note && `<div class="mut">${note}</div>`}<div class="seg">${opts.map(([v, l]) => `<label><input type="radio" name="kp-${k}" data-kp="${k}" data-v="${v}" value="${v}"${v === cur ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`;
  const num = (v, label, val) => `<label class="mut">${label}<input type="number" inputmode="decimal" min="0" step="any" data-kp="force" data-v="${v}" value="${esc(val ?? '')}"></label>`;
  let h = `<h2>${d.to ? `Passer au niveau ${d.level} · ${lv.n}` : p ? 'Modifier les réglages' : 'Régler le programme'}</h2><div class="card knee">`;
  if (up) {
    h += `<fieldset><legend>Squat sur une jambe, aujourd'hui</legend><div class="mut">Note la douleur : ${Math.min(3, db.rehab.max)}/10 au plus. Test inadapté ou non fait : laisse vide.</div>${kneePair(d.test, 'data-kp="test"', 'squat sur une jambe')}</fieldset>`;
    if (p.level === 2) h += `<fieldset><legend>Critère de force</legend><div class="mut">Test et cible à fixer avec ton professionnel. Si les deux genoux sont touchés, l'autre jambe ne sert pas de seul repère.</div><label class="mut">Test choisi<input type="text" maxlength="60" data-kp="force" data-v="n" value="${esc(d.test.force.n || '')}" placeholder="Presse sur une jambe…"></label><div class="grid2" style="margin-top:8px">${num('target', 'Cible', d.test.force.target)}${num('got', 'Résultat', d.test.force.got)}</div></fieldset>`
      + pick('land', 'Réception évaluée avec un professionnel', [['oui', 'Oui'], ['non', 'Non']], d.test.land === undefined ? '' : d.test.land ? 'oui' : 'non');
  }
  if (!d.to) {
    h += pick('sides', 'Genou suivi', [['l', 'Gauche'], ['r', 'Droit'], ['b', 'Les deux']], d.sides);
    h += `<label style="display:block;margin-top:12px">Geste de référence, habituel et toléré<input type="text" maxlength="40" data-kp="ref" value="${esc(d.ref)}" placeholder="Marche, escalier…"></label>
      <label style="display:block;margin-top:12px">Seuil de douleur pendant l'exercice<select data-kp="max" aria-describedby="kpMax"><option value="">À choisir</option>${[...Array(11).keys()].map(n => `<option value="${n}"${d.max === n ? ' selected' : ''}>${n} / 10</option>`).join('')}</select></label><div class="mut" id="kpMax">À fixer avec ton professionnel de santé. Geste et seuil servent aussi au suivi libre.</div>`;
    if (!p) h += pick('level', 'Niveau de départ', [0, 1].map(n => [n, `${n} · ${K.levels[n].n}`]), d.level);
    h += `<fieldset><legend>Exercices remplacés</legend><div class="mut">Ils laissent leur place aux exercices du niveau. Les autres exercices ne bougent pas.</div>${planQuads().map(e => `<label class="cfgchk"><input type="checkbox" data-kp="id" data-v="${e.id}"${d.ids.includes(e.id) ? ' checked' : ''}><span>${esc(e.n)}</span></label>`).join('')}<button class="ghost" style="width:100%" data-a="kp-all">Tout cocher</button></fieldset>`;
  }
  if (lv) {
    h += `<fieldset><legend>Exercices du niveau ${d.level}</legend><div class="mut">${d.level ? 'Un ou deux exercices' : 'Un seul exercice'}.${d.level ? ` Étape ${lv.steps[step].id} : ${stepText(d.level, step)}.` : ''}</div><div class="mut" style="margin-top:6px">Repère : ${lv.ref}. ${PRO}</div>${outLink(K.source)}${planExList(d)}</fieldset>`;
    if (d.force) h += `<fieldset><legend>Exercices de la séance de force</legend><div class="mut">Un ou deux exercices. Étape ${stepId(2, p.force?.step || 0)} : ${stepText(2, p.force?.step || 0)}.</div><div class="mut" style="margin-top:6px">Repère : ${K.levels[2].ref}. ${PRO}</div>${planExList(d, true)}</fieldset>`;
    if (d.level) {
      const { own, list } = planSlots(d), n = planCount(d), label = x => `${x}, ${x === own ? 'comme aujourd\'hui' : x > own ? 'une séance ajoutée' : own - x > 1 ? 'les autres gardent ton programme' : 'une séance garde ton programme'}`;
      h += !own ? '<div class="mut" style="margin-top:12px">Coche les exercices remplacés pour voir tes séances genou.</div>'
        : list.length > 1 ? pick('slots', 'Séances genou par semaine', list.map(x => [x, label(x)]), n, own < 3 ? 'La séance ajoutée est facultative.' : '')
          : `<div style="margin-top:12px">Séances genou par semaine : <b>${n}</b></div>`;
      if (planExtra(d)) h += hasDays() ? `<label style="display:block;margin-top:12px">Jour de la séance ajoutée<select data-kp="dow">${planDow(d) === undefined ? '<option value="">À choisir</option>' : ''}${[1, 2, 3, 4, 5, 6, 0].map(x => { const s = baseProgram().sessions.find(y => y.dow === x); return `<option value="${x}"${x === planDow(d) ? ' selected' : ''}>${WEEK_DAYS[x]}${s ? ' (déjà une séance)' : ''}</option>`; }).join('')}</select></label>` : '<div class="mut" style="margin-top:8px">Ton programme n\'a pas de jours. Laisse un jour plein entre deux séances genou, deux entre deux séances de sauts.</div>';
      if (d.level === 3 && n) h += n === 3 ? pick('jumps', 'Séances de sauts par semaine', [[1, '1'], [2, '2']], d.jumps, 'Une séance de force est toujours gardée.') : `<div class="mut" style="margin-top:8px">${n === 2 ? 'Une séance de sauts, une séance de force.' : 'Une seule séance : des sauts, sans séance de force.'}</div>`;
    }
    if (d.level >= 2) h += `<label style="display:block;margin-top:12px">Montée rapide (X) : pause avant la répétition suivante<select data-kp="delay">${[1, 2, 3, 4].map(n => `<option value="${n}"${n === d.delay ? ' selected' : ''}>${n} s</option>`).join('')}</select></label>`;
  }
  return h + `</div><div class="err" role="alert" id="err-knee">${esc(ui.err.knee || '')}</div>${wideBtn('kp-view', 'Voir l\'aperçu', undefined, 'primary')}${wideBtn('kp-cancel', 'Annuler', undefined, 'ghost')}`;
}
// Premier réglage manquant : [message, champ, exercice]. undefined : tout y est
function planMiss(d) {
  planDrop(d);
  const n = planCount(d), wrong = (list, level, kp = '') => list.flatMap(x => Object.entries(doseFields(level)).filter(([f, [, min, max]]) => !isInt(x[f], min, max)).map(([f, [label, min, max]]) => [`Indique les ${label.toLowerCase()} de « ${planName(x.id, LIBRARY)} », de ${min} à ${max}.`, kp + f, x.id]))[0], bad = wrong(d.ex, d.level);
  if (!d.to) {
    if (!d.sides) return ['Choisis le genou suivi : gauche, droit ou les deux.', 'sides'];
    if (!d.ref.trim()) return ['Indique un geste de référence.', 'ref'];
    if (d.max === null) return ['Choisis le seuil de douleur.', 'max'];
    if (d.level === undefined) return ['Choisis le niveau de départ.', 'level'];
    if (!d.ids.length) return ['Coche au moins un exercice remplacé.', 'id'];
  }
  if (!d.ex.length) return ['Choisis un exercice du niveau.', 'ex'];
  if (d.ex.length > (d.level ? 2 : 1)) return [d.level ? 'Deux exercices au plus : décoche-en un.' : 'Un seul exercice à ce niveau.', 'ex', d.ex.at(-1).id];
  if (bad) return bad;
  if (d.force && !d.force.length) return ['Choisis un exercice de force.', 'fex'];
  if (d.force?.length > 2) return ['Deux exercices de force au plus : décoche-en un.', 'fex', d.force.at(-1).id];
  if (d.force && wrong(d.force, 2, 'f')) return wrong(d.force, 2, 'f');
  if (d.level && !n) return ['Choisis le nombre de séances genou par semaine.', 'slots'];
  if (planExtra(d) && hasDays() && planDow(d) === undefined) return ['Choisis le jour de la séance ajoutée.', 'dow'];
  if (d.level === 3 && n === 3 && !d.jumps) return ['Choisis le nombre de séances de sauts.', 'jumps'];
}
// Erreur écrite près du champ, qui reçoit le focus. La saisie reste en place
function planErr([msg, k, v]) {
  ui.err.knee = msg;
  const box = $('#err-knee'), f = $(`#view [data-kp="${k}"]${v ? `[data-v="${v}"]` : ''}`), at = f?.closest(['radio', 'checkbox'].includes(f.type) ? 'fieldset' : 'label');
  if (at) (at.querySelector('legend') || at).after(box);
  if (box) box.textContent = msg;
  f?.focus();
}
// Ce qui retient la montée dans le bilan de l'étape
const planHold = st => [...new Set([st.state === 'review' && 'charge à revoir', planGap(planOn()) && 'reprise à confirmer', ...st.todo, st.open && 'séance complète à cette étape'].filter(Boolean))];
// Critères qui manquent pour monter, ou pour augmenter un réglage, relus à chaque affichage et à la confirmation. Réduire ou redescendre : aucun
function planLack(d) {
  const p = planOn();
  if (!p) return [];
  if (!d.to || d.level < p.level) {
    const next = planNext(d), up = next ? planUps(next) : [];
    return up.length ? [...planHold(planCheck()), ...(up.length > 1 ? [`une seule hausse à la fois : ${up.join(', ')}`] : [])] : [];
  }
  const st = planNow(), steps = LIBRARY.KNEE_PLAN.levels[p.level].steps, end = p.level === 2 ? 2 : steps.length - 1;
  const step = st.next?.level === d.level ? [] : [p.step < end && `étape ${steps[end].id} tolérée`, ...planHold(st)].filter(Boolean);
  return [...new Set([...step, ...levelCheck(db.rehab, d.test, planCount(d))])];
}
const planUps = next => planRises(db.rehab, next, planQuads().map(e => e.id));
const lackWhy = lack => `Critères manquants : ${lack.join(', ')}.`;
// Confirmation d'une montée sans tous les critères, étape ou niveau
const lackAsk = lack => `Critères manquants :\n${lack.map(x => '• ' + capital(x)).join('\n')}\n\nChanger quand même ? Ce sera noté comme un choix manuel.`;
// Résultats du test, pour l'historique : avant les critères manquants, qui peuvent être longs
function planTest({ l, r, force: { n, target, got }, land }) {
  const notes = [['gauche', l], ['droit', r]].filter(x => x[1] !== undefined).map(([k, v]) => `${k} ${v}/10`), num = v => (v === undefined ? '?' : String(v).replace('.', ','));
  return [notes.length && `Squat sur une jambe : ${notes.join(', ')}.`, n?.trim() && `Force : ${n.trim()}, ${num(got)} pour ${num(target)} visés.`, land !== undefined && `Réception évaluée : ${land ? 'oui' : 'non'}.`];
}
// Suivi obtenu si le brouillon est confirmé, pour l'aperçu et l'enregistrement. lack = critères manquants acceptés. null : réglages refusés
function planNext(d, lack = []) {
  const r = db.rehab || kneeDraft(), p = planOn(), level = d.level, n = planCount(d) || 1, dose = d.ex.map(({ id, s, sec, n: times }) => ({ id, s, ...(!level && { sec, n: times }) })), down = d.to && level < p.level;
  const set = { slots: n, jumps: level === 3 && n === 3 ? d.jumps : 1, dow: planDow(d), delay: d.delay }, tol = d.tol !== undefined && `Semaine jugée tolérable : ${d.tol} série${d.tol > 1 ? 's' : ''}.`, text = list => list.filter(Boolean).join(' ');
  if (d.to) {
    const from = { ...r, plan: { ...p, ...set } }, why = text([...planTest(d.test), lack.length && lackWhy(lack), down && 'Retour choisi.', tol, `Réglage : ${planText({ ...from.plan, level, dose: { [level]: dose } })}.`]);
    const out = planMove(from, { level }, { today: today(), why, manual: lack.length > 0 || down, dose, lib: LIBRARY });
    return out === from ? null : out;
  }
  // free : suivi libre actif avant le programme, pour le retrouver à l'arrêt. Nouveau départ : un programme précédent n'est ni une interruption ni une référence
  const plan = { free: r.on === true, level, step: 0, at: today(), stepAt: today(), ...(p || { resumeAt: today(), newAt: Date.now() }), on: true, sides: d.sides, ...set, quads: quadParts(baseProgram(), d.ids), dose: { ...p?.dose, [level]: dose },
    ...(d.force && { force: { step: p.force?.step || 0, dose: d.force.map(({ id, s }) => ({ id, s })) } }) };
  const next = { ...r, on: true, since: r.since || today(), phaseAt: r.phaseAt || today(), ref: d.ref.trim(), max: d.max, ids: d.ids, plan }, why = text([lack.length && lackWhy(lack), ...(p ? planDiff(r, next) : []), p && planStale() && 'Programme changé, réglages confirmés.', tol]);
  if (p && planUps(next).length) plan.newAt = Date.now(); // hausse : une nouvelle séance avant toute autre
  // Réglages confirmés sans rien changer : rien à noter
  const out = cleanRehab(p && !why ? next : planHist(next, { what: p ? 'réglages' : 'début', ...(!p && { to: planText(plan) }), why, ...(lack.length && { manual: true }) }), LIBRARY);
  return out?.plan ? out : null;
}

function viewPlanPreview(d) {
  const R = planNext(d), base = baseProgram(), p = planOn();
  if (!R) return '';
  const sids = kneeSids(base, R), list = withKneeSession(base, R, LIBRARY).sessions.filter(s => sids.includes(s.id)), role = sid => kneeRole(R.plan, sids, sid), rest = kneeOwn(base, R).filter(s => !sids.includes(s.id)), name = sid => [...list, ...rest].find(s => s.id === sid).name;
  const vol = planVolume(base, R, LIBRARY), last = quadsDone(db.logs, addDays(wk(), -7), db.oldEx, LIBRARY), lack = planLack(d), kept = planQuads().filter(e => !R.ids.includes(e.id)).map(e => e.n);
  const near = R.plan.level ? dayGaps([...list, ...rest].map(s => ({ sid: s.id, dow: s.dow, jump: role(s.id) === 'jump' }))) : [], sets = n => `${n} série${n > 1 ? 's' : ''}`, line = (l, v) => `<div class="row" style="padding:6px 0"><span>${l}</span><b style="text-align:right">${v}</b></div>`;
  const [iso] = R.plan.level ? [] : R.plan.dose[0], aside = planQuads().filter(e => R.ids.includes(e.id)).map(e => esc(e.n));
  let h = `<h2>Aperçu · niveau ${R.plan.level}, étape ${stepId(R.plan.level, R.plan.step)}</h2><div class="card knee">${planDoses(R.plan)}
    ${iso ? `<h2>Isométrie</h2>${line('Tenues par jour', `${iso.s * iso.n} × ${iso.sec} s`)}${line('Temps tenu par jour', `${iso.s * iso.n * iso.sec} s`)}` : `<h2>Quadriceps par semaine</h2>${line('Programme enregistré', sets(vol.before))}${p ? line('Réglage actuel', sets(planVolume(base, kneesOf(base), LIBRARY).after)) : ''}${line('Avec ce réglage', sets(vol.after))}${R.plan.level === 3 ? line('Réceptions de saut, au plus', vol.landings) : ''}
    ${last === null ? line('Semaine dernière, faites', 'inconnu') + '<div class="mut">Volume de référence inconnu : fixe ta dose avec ton professionnel de santé.</div>' : line('Semaine dernière, faites', sets(last))}
    <label class="row" style="padding:6px 0"><span>Semaine que tu juges tolérable (séries), facultatif</span><input type="number" inputmode="numeric" min="0" max="99" style="width:84px;flex:none" data-kp="tol" value="${esc(d.tol ?? '')}"></label><div class="mut">Exercice sur une jambe : séries comptées par jambe. Tenues et sauts ne sont pas des séries.</div>`}
    <h2>${iso ? 'Séances jambes' : 'Séances genou'}</h2>${iso ? `<div>Aucune séance ajoutée. Exercices mis de côté : ${aside.join(', ')}.</div>` : ''}${list.map(s => line(esc(s.name), [s.dow !== undefined && WEEK_DAYS[s.dow], R.plan.level ? PLAN_ROLES[role(s.id)] : 'Quadriceps de côté'].filter(Boolean).join(' · '))).join('')}${rest.length ? `<div class="mut">Garde${rest.length > 1 ? 'nt' : ''} ton programme : ${rest.map(s => esc(s.name)).join(', ')}.</div>` : ''}
    ${near.map(g => `<div class="banner mid"><b>⚠ Séances trop proches</b><br>${esc(name(g.a))} et ${esc(name(g.b))} : laisse ${g.need === 3 ? 'deux jours pleins entre deux séances de sauts' : 'un jour plein entre les deux'}.</div>`).join('')}
    <h2>Ce qui ne change pas</h2><div>Tes autres exercices, ton programme enregistré, tes cibles de nutrition et une séance déjà commencée.${kept.length ? ` Quadriceps gardés : ${kept.map(esc).join(', ')}.` : ''}</div></div>`;
  if (lack.length) h += `<div class="banner mid knee"><b>⚠ Critères manquants</b>${bullets(lack.map(capital))}<div style="margin-top:6px">Ce changement n'est pas conseillé. Il sera noté comme un choix manuel.</div></div>`;
  return h + `<div class="err" role="alert" id="err-knee">${esc(ui.err.knee || '')}</div>${lack.length ? wideBtn('kp-ok', 'Changer quand même', 'manual') : wideBtn('kp-ok', 'Confirmer', 'ok', 'primary')}${wideBtn('kp-fix', '‹ Revenir aux réglages')}${wideBtn('kp-cancel', 'Annuler', undefined, 'ghost')}`;
}

// ---- Carte du niveau ----
// État du programme : pause, réglages à revoir, interruption, puis bilan. Même bloc dans le profil et sur l'accueil
const planBox = (cls, title, text, status) => `<div class="banner ${cls}" style="margin:10px 0 0"${status ? ' role="status"' : ''}><b>${title}</b>${text && '<br>' + text}</div>`;
const staleBox = () => (planStale() ? planBox('mid', '⚠ Réglages à revoir', 'Tes séances jambes ou tes exercices de quadriceps ont changé. Tous les quadriceps restent de côté et rien n\'est proposé tant que tu n\'as pas confirmé tes réglages.') : '');
const gapBox = p => { const n = planGap(p); return n ? planBox('mid', '↻ Reprise à réévaluer', `${n} jours sans ${p.level ? 'séance du programme' : 'prise'}. Refais le point sur tes genoux, les exercices et la dose.${p.level === 3 ? ' Les sauts sont retirés de tes séances jusqu\'à ta confirmation.' : ''}`) : ''; };
// En haut des séances du programme : ce qui attend une confirmation
function viewPlanNote(sid) {
  const p = planOn(), html = p && kneeSids(P, kneesOf()).includes(sid) && (staleBox() || (!p.pause && gapBox(p)));
  return html ? `<div class="card">${html}${wideBtn('kp-open', 'Ouvrir le programme guidé ›')}</div>` : '';
}
function planStatus(p) {
  const r = db.rehab, sign = signOf(r), box = planBox, stale = staleBox();
  if (sign) return box('high', `⚠ En pause · ${esc(sign.to)}`, `${esc(sign.why)}.<br>Les exercices du niveau sont suspendus. Tes notes et ton journal restent accessibles.`, true) + stale;
  if (p.pause) return stale + box('mid', '‖ En pause', p.pause === 'orig' ? 'Tes séances suivent ton programme d\'origine.' : 'Les exercices remplacés restent de côté.');
  const st = planNow(), gap = gapBox(p), left = st.next?.level ? levelCheck(r, undefined, kneeSids(P, r).length) : st.todo;
  return stale + gap + ((gap && st.state === 'hold') || (stale && st.state !== 'review') ? '' : box(...PLAN_STATES[st.state], (st.state === 'missing' && left.length ? '' : esc(st.text) + '<br>') + (left.length ? PLAN_LEFT[st.state] + bullets(left.map(capital)) : '') + (st.open && (left.length || st.state === 'review') ? `<div>${LEFT_OPEN}</div>` : '')))
    + (st.ask ? `<button style="width:100%;margin-top:8px" data-a="knee-edit" data-k="${esc(st.ask)}">Compléter le relevé</button>` : '');
}
// Accueil : seulement si une action est attendue. Jamais pour « Maintenir », pour une séance qui reste à faire ni pour des notes que la carte du lendemain demande déjà
function viewPlanHome() {
  const p = planOn(), open = wideBtn('kp-open', 'Ouvrir le programme guidé ›');
  if (db.rehab?.planError) return `<div class="card">${planBroken()}${open}</div>`;
  if (!p) return '';
  const r = db.rehab, st = planNow(), asked = [kneePending(db.logs, Date.now()), isoPending(db.daily, today())];
  const due = planStale() || (p.pause ? signOf(r) : planGap(p) || st.state === 'review' || (st.ask && !asked.includes(st.ask)) || (st.next && !planKept(r)));
  return !due ? '' : `<div class="card knee"><div class="disp">Rééducation · étape ${stepId(p.level, p.step)}</div>${planStatus(p)}${open}</div>`;
}
// Une hausse de charge est aussi proposée sur un exercice du niveau (capHint)
const planRise = () => kneeSids(P, db.rehab).some(sid => exsOf(P.sessions.find(s => s.id === sid), {}).some(e => e.plan && hintFor(e, sid, sessionDone(wk(), sid) ? addDays(wk(), 7) : wk()).rise));

function viewPlanLevel() {
  const r = db.rehab, p = planOn(), levels = LIBRARY.KNEE_PLAN.levels, lv = levels[p.level], id = stepId(p.level, p.step), stale = planStale(), live = !p.pause && !stale, next = live && planNow().next;
  const since = d => { const n = dayDiff(d, today()); return n < 1 ? 'depuis aujourd\'hui' : `depuis ${n} jour${n > 1 ? 's' : ''}`; }, more = (title, html) => `<details class="more"><summary>${title} ›</summary>${html}</details>`;
  let h = `<div class="card knee"><div class="disp">Niveau ${p.level} · ${lv.n}</div><div class="mut">Étape ${id} ${since(p.stepAt)}, niveau ${since(p.at)}. Tu confirmes chaque étape et chaque niveau.</div>${planDoses(p)}${planStatus(p)}`;
  if (p.pause) h += wideBtn('kp-back', 'Reprendre le programme', undefined, signOf(r) ? '' : 'primary');
  if (live && planGap(p)) h += wideBtn('kp-resume', 'Confirmer la reprise', undefined, 'primary');
  if (next && planKept(r)) h += '<div class="mut" style="margin-top:8px">Suggestion fermée pour aujourd\'hui.</div>';
  else if (next) {
    if (next.level === undefined) h += `<div style="margin-top:10px">Étape ${stepId(p.level, next.step)} : ${stepText(p.level, next.step)}.${p.level < 3 ? ' La charge reste la même.' : ''}</div>`;
    if (planRise()) h += '<div class="mut">Une hausse de charge est aussi possible. Change une seule chose à la fois.</div>';
    h += (next.level === undefined ? wideBtn('kp-next', 'Confirmer', next.step, 'primary') : wideBtn('kp-level', `Faire le test du niveau ${next.level}`, next.level, 'primary')) + wideBtn('kp-keep', p.level ? 'Garder la séance actuelle' : 'Garder les réglages actuels');
  }
  h += `<div class="err" role="alert" id="err-knee">${esc(ui.err.knee || '')}</div>${stale ? wideBtn('kp-edit', 'Revoir les réglages', undefined, 'primary') : p.pause ? '' : wideBtn('kp-edit', 'Modifier les réglages')}</div><div class="card knee">`;
  // Vers le haut : une étape ou un niveau à la fois
  if (live) h += more('Changer d\'étape ou de niveau', lv.steps.map((s, n) => (n === p.step || n > p.step + 1 ? '' : wideBtn('kp-step', `Étape ${s.id} · ${stepText(p.level, n)}`, n))).join('') + levels.map((l, n) => (n === p.level || n > p.level + 1 ? '' : wideBtn('kp-level', `Niveau ${n} · ${l.n}`, n))).join(''));
  h += more('Pause ou arrêt', (p.pause ? '' : `<div class="mut">Pendant la pause, tes séances jambes montrent :</div>${wideBtn('kp-pause', 'Le programme d\'origine', 'orig')}${wideBtn('kp-pause', 'Les autres exercices, quadriceps de côté', 'aside')}`) + wideBtn('kp-stop', 'Arrêter le programme guidé', undefined, 'ghost'));
  h += `<details class="more"${ui.kneeSign === null || ui.kneeSign === undefined ? '' : ' open'}><summary>Quand consulter ›</summary>${planCare()}</details>` + more('Sources et repères', `<div class="mut">Repère du niveau : ${lv.ref}.</div>${planSources()}`);
  return h + (viewPlanHist() || '<div class="mut">Aucune décision.</div>') + '</div>';
}
// Décisions, repliées. Aussi dans Progrès, même après l'arrêt
function viewPlanHist() {
  const list = db.rehab?.hist || [];
  return list.length ? `<details class="more"><summary>Historique des décisions · ${list.length} ›</summary>${list.slice().reverse().map(x => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${esc(frDate(x.at))}</b><div>${esc(x.what)}${x.from || x.to ? ' · ' + esc([x.from, x.to].filter(Boolean).join(' → ')) : ''}${x.manual ? ' · choix manuel' : ''}</div>${x.why ? `<div class="mut">${esc(x.why)}</div>` : ''}</div>`).join('')}</details>` : '';
}

// Champ du brouillon. Page redessinée seulement quand un choix en change le contenu
function planInput(i) {
  const d = ui.kp, { kp: k, v: id, side } = i.dataset, v = i.value === '' ? undefined : +i.value;
  if (!d) return;
  ui.err.knee = ''; const box = $('#err-knee'); if (box) box.textContent = '';
  if (k === 'id') d.ids = i.checked ? [...new Set([...d.ids, id])] : d.ids.filter(x => x !== id);
  else if (k === 'ex') d.ex = !d.level ? [{ id }] : i.checked ? [...d.ex, { id }] : d.ex.filter(x => x.id !== id);
  else if (k === 'fex') d.force = i.checked ? [...d.force, { id }] : d.force.filter(x => x.id !== id);
  else if (k === 'fs') d.force.find(x => x.id === id).s = v;
  else if (['s', 'sec', 'n'].includes(k)) d.ex.find(x => x.id === id)[k] = v;
  else if (k === 'test') d.test[side] = v;
  else if (k === 'force') d.test.force[id] = id === 'n' ? i.value : v;
  else if (k === 'land') d.test.land = i.value === 'oui';
  else if (k === 'max') d.max = v ?? null;
  else d[k] = ['ref', 'sides'].includes(k) ? i.value : v;
  if (k === 'level') d.ex = [];
  if (['id', 'ex', 'fex', 'level', 'sides', 'slots', 'jumps'].includes(k)) render();
}
// Haut de page. Bouton touché disparu : le focus va au titre
function planShow() { render(); window.scrollTo(0, 0); if (document.activeElement === document.body) $('#view h1')?.focus({ preventScroll: true }); }
// Enregistre un suivi modifié. Une séance déjà commencée garde ses réglages
function planSet(rehab) {
  db.rehab = rehab; ui.kn = ui.kp = ui.kneeSign = ui.iso = null; ui.err.knee = '';
  save(); applyProgram(); planShow();
}
function planClick(a, t) {
  const v = t.dataset.v, d = ui.kp, r = db.rehab, p = planOn(), go = () => { ui.err.knee = ''; planShow(); }, fail = msg => { ui.err.knee = msg; planShow(); $('#err-knee')?.scrollIntoView({ block: 'center' }); };
  if (a === 'kp-mode') { Object.assign(ui, { kneeMode: v, kn: null, kp: null, kneeSign: null }); return go(); }
  if (a === 'kp-open') { Object.assign(ui, { tab: 'prof', profSec: 'knees', kneeMode: 'plan', kn: null, kp: null, kneeSign: null }); return go(); }
  if (a === 'kp-start' && ui.kneeAlert !== undefined) {
    if (!confirm(`${KNEE_CARE[ui.kneeAlert][1]}\n\nTu as signalé un de ces signes. As-tu pris l'avis d'un professionnel de santé avant de régler ce programme ?`)) return;
    delete ui.kneeAlert;
  }
  if (a === 'kp-start' || a === 'kp-edit') { ui.kp = planDraft(); return go(); }
  if (a === 'kp-level') { ui.kp = planDraft(+v); return go(); }
  if (a === 'kp-cancel') { ui.kp = null; return go(); }
  if (a === 'kp-fix') { d.view = false; return go(); }
  if (a === 'kp-all') { d.ids = planQuads().map(e => e.id); return render(); }
  if (a === 'kp-view') { const bad = planMiss(d); if (bad) return planErr(bad); d.view = true; return go(); }
  if (a === 'kp-ok') {
    const lack = planLack(d);
    if (d.tol !== undefined && !isInt(d.tol, 0, 99)) return planErr(['Semaine tolérable : un nombre entier de 0 à 99, ou laisse vide.', 'tol']);
    if (!!lack.length !== (v === 'manual')) return fail('Le bilan a changé. Relis l\'aperçu avant de confirmer.');
    if (lack.length && !confirm(lackAsk(lack))) return;
    const next = planNext(d, lack);
    if (!next) return fail('Réglages refusés. Reviens aux réglages et vérifie-les.');
    ui.kneeMode = null; return planSet(next);
  }
  if (a === 'kp-next' || a === 'kp-step') {
    // Bilan relu maintenant : une note corrigée depuis l'affichage compte
    // Sans manque et sans être l'étape proposée : 2d, facultative
    const n = +v, st = planNow(), ready = st.next?.step === n, back = n < p.step, lack = back ? [] : planHold(st), extra = p.level === 2 && n === 3;
    if (a === 'kp-next' && !ready) return fail('Le bilan a changé. Aucune étape n\'a été modifiée.');
    if (a === 'kp-step' && !confirm(`Passer à l'étape ${stepId(p.level, n)} : ${stepText(p.level, n)} ?${extra ? '\nÉtape facultative. ' + PRO : ''}${lack.length ? '\n\n' + lackAsk(lack) : ''}`)) return;
    return planSet(planMove(r, { step: n }, { today: today(), why: back ? 'Retour choisi.' : lack.length ? lackWhy(lack) : extra ? 'Étape facultative choisie, critères réunis.' : 'Séance tolérée, objectif atteint.', manual: back || lack.length > 0, lib: LIBRARY }));
  }
  if (a === 'kp-keep') return planSet(planHist(r, { what: 'maintien', from: stepId(p.level, p.step) }));
  if (a === 'kp-resume') return planSet(planResume(r, today()));
  if (a === 'kp-pause') return confirm(`Mettre le programme en pause ? ${v === 'orig' ? 'Tes séances reprennent les exercices d\'origine : ajuste les charges.' : 'Les exercices remplacés restent de côté.'}`) && planSet(planHist({ ...r, plan: { ...p, pause: v } }, { what: 'pause', to: v === 'orig' ? 'programme d\'origine' : 'quadriceps de côté' }));
  if (a === 'kp-sign') {
    const [why, to] = KNEE_CARE[+v]; ui.kneeSign = +v; if (!p) ui.kneeAlert = +v; render(); $('#kneeSign')?.focus();
    return p && confirm(`${to}\n\nMettre le programme guidé en pause ? Les exercices du niveau seront suspendus. Tes notes restent accessibles.`) && planSet(planHist({ ...r, plan: { ...p, pause: 'aside' } }, { what: SIGNS, to, why }));
  }
  if (a === 'kp-back') {
    if (!confirm((signOf(r) ? `${signOf(r).to}\n\nAs-tu pris l'avis d'un professionnel de santé ? Reprendre remet les exercices du niveau dans tes séances.` : 'Reprendre le programme guidé ? Les exercices du niveau reviennent dans tes séances.') + '\n\nRefais le point sur tes genoux, les exercices et la dose. Les délais repartent de zéro et les charges sont à retrouver.')) return;
    return planSet(planResume(r, today(), Date.now()));
  }
  if (a === 'kp-forget') { const { planError, ...rest } = r; ui.kneeMode = null; return planSet(rest); }
  if (a === 'kp-stop') {
    // Retour décrit avec le suivi sans plan, puis remis en place si l'utilisateur refuse
    const { plan, ...rest } = r, free = { ...rest, on: plan.free !== false }; let after;
    db.rehab = free; try { after = free.on ? kneeAfter(s => exsOf(s, {}, baseProgram()).filter(e => e.rehab)) : kneeAfter(); } finally { db.rehab = r; }
    if (!confirm(`Arrêter le programme guidé ? Ton programme redevient celui d'avant. ${free.on ? 'Le suivi libre reprend, avec sa phase.' : 'Le suivi libre reste désactivé, comme avant.'} Séances, notes et décisions sont conservées.\n\nEnsuite :\n${after}`)) return;
    ui.kneeMode = null; planSet(planHist(free, { what: 'arrêt', from: stepId(p.level, p.step) }));
  }
}

// ---------- Minuteur de repos ----------
// Repos lu par le lecteur d'écran, dans une zone hors de #view (jamais redessinée)
const sayRest = txt => { $('#restSr').textContent = txt; };
function startRest(sec) { ui.rest = { end: Date.now() + sec * 1000, total: sec, sid: ui.sid }; ui.restEnd = 0; ui.rest.next = restNext(); sayRest(ui.rest.next); tick(); }
// « Ensuite : série 2 · 25 kg × 9 ». Calculé au départ du repos, à chaque rendu et à chaque saisie, jamais dans tick(). '' : autre séance affichée
function restNext() {
  if (!ui.rest || ui.rest.sid !== ui.sid || !db.logs[wk() + '|' + ui.sid]?.start) return '';
  const { key, w, log, exs, pages } = sessionState(), up = nextUp(pages, e => plannedSets(key, e), e => warmupFor(exs, exs.indexOf(e), log), log, ui.open);
  if (!up) return 'Ensuite : fin de la séance';
  if (up.page) return 'Ensuite : ' + up.page.map(e => e.n).join(' + ');
  const { e, i, tag } = up, sets = log.ex[e.id] || [], hint = hintFor(e, ui.sid), load = (kg, n, unit) => kg > 0 ? `${String(kg).replace('.', ',')}\u00a0kg\u00a0×\u00a0${n}${unit === 's' ? '\u00a0s' : ''}` : `${n}\u00a0${unit === 's' ? 's' : +n === 1 ? 'rep' : 'reps'}`;
  if (up.w !== undefined) { const x = warmupFor(exs, exs.indexOf(e), log)[up.w]; return `Ensuite : ${tag}W${up.w + 1} · ${load(warmKg(sets[0]?.kg ?? hint.kg, x.pct, incFor(e)), x.reps)}`; }
  return `Ensuite : ${tag ? tag + (i + 1) : 'série ' + (i + 1)} · ${load(e.unit === 's' && !e.rehab?.hold || e.jump ? 0 : setKg(sets, hint, i), sets[i]?.reps ?? setGoal(hint, rangeFor(w, e), i), e.unit)}`;
}
function tick() {
  const el = $('#rest'), since = $('#since');
  if (since && since.textContent !== sinceTxt(+since.dataset.start)) since.textContent = sinceTxt(+since.dataset.start);
  if (ui.tab === 'work' && ui.sid) {
    const log = db.logs[wk() + '|' + ui.sid];
    const e = $('#elapsed');
    if (e && log && log.start && !log.done) { const s = Math.floor((Date.now() - log.start) / 1000); e.textContent = `Séance en cours · ${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
  }
  if (ui.hold) { const t = $('#holdT'); if (t) t.textContent = mmss(holdSec()); if (holdSec() >= 600) { stopHold(); render(); } }
  // Carte du niveau 0 restée ouverte après minuit : elle porte encore sur le jour où elle a été dessinée
  const iso = $('#isoDay');
  if (iso) iso.textContent = ui.drawn === today() ? '' : 'Prises du ' + new Date(ui.drawn + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  const left = ui.rest ? Math.max(0, Math.round((ui.rest.pausedMs ?? (ui.rest.end - Date.now())) / 1000)) : 0;
  if (ui.rest && restWarn(left, ui.rest.total, ui.rest.warned)) { ui.rest.warned = true; if (navigator.vibrate) navigator.vibrate(150); beep(660, [0]); sayRest('Encore 10 secondes'); }
  if (ui.rest && left === 0) { ui.rest = null; ui.restEnd = Date.now(); if (navigator.vibrate) navigator.vibrate([300, 150, 300]); beep(); sayRest('C\'est reparti'); }
  // Page exercice (#restRoom) : grand panneau, « GO » affiché 15 s à la fin. Ailleurs : bandeau compact, pendant le repos seulement
  const room = $('#restRoom'), over = !!room && !ui.rest && Date.now() - ui.restEnd < 15000, show = !!ui.rest || over;
  el.style.display = show ? 'flex' : 'none';
  if (show) {
    el.classList.toggle('big', !!room); el.classList.toggle('over', over);
    el.style.bottom = room ? $('.bottom').offsetHeight + 'px' : ''; // barre du bas plus haute sur écran étroit
    $('#restT').textContent = over ? 'GO' : (ui.rest.pausedMs ? 'Ⅱ ' : '') + mmss(left);
    $('#restL').textContent = over ? 'C\'est reparti' : ui.rest.next || 'Repos';
    $('#restBar').style.width = (over ? 100 : Math.min(100, 100 * left / ui.rest.total)).toFixed(1) + '%';
  }
  // Place sous la page : tout reste atteignable en défilant derrière le panneau
  if (room) room.style.height = show ? el.offsetHeight + 'px' : '0';
}
// Série validée : la série suivante ne reste pas cachée derrière le panneau
function clearRest() {
  const row = $('.set-row.cur'), el = $('#rest');
  if (!ui.rest || !row || !$('#restRoom')) return;
  const hid = row.getBoundingClientRect().bottom + 12 - el.getBoundingClientRect().top;
  if (hid > 0) window.scrollBy(0, hid);
}
// iPhone : pas de vibration, et le son ne part que s'il a été débloqué par un toucher
let ac = null;
function unlockAudio() { try { ac = ac || new AudioContext(); if (ac.state !== 'running') ac.resume(); } catch {} }
function beep(hz = 880, at = [0, 0.35, 0.7]) {
  if (!ac) return;
  try { at.forEach(d => { const o = ac.createOscillator(); o.frequency.value = hz; o.connect(ac.destination); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.2); }); } catch {}
}
// Écran allumé sur la page séance : écran verrouillé, le téléphone met l'appli en pause et l'alerte ne part pas
let lock = null, lockBusy = false;
const awake = () => (document.body.classList.contains('focus') || !!ui.guide?.open) && !!db.profile && document.visibilityState === 'visible';
async function keepAwake() {
  const want = awake();
  if (!('wakeLock' in navigator) || lockBusy || want === !!lock) return;
  lockBusy = true;
  try {
    if (want) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    else await lock.release();
  } catch {} finally {
    lockBusy = false;
    // État changé pendant la demande (onglet caché puis revenu) : on rejoue
    if (awake() !== want) keepAwake();
  }
}

// ---------- Guide de tempo ----------
// Plein écran, sans les mains : tempo de l'exercice e, ou tenues du niveau 0 (hold = { s, sec }). N'enregistre aucune série.
// Phase : mot affiché et son, du grave (descente) à l'aigu (montée)
const GUIDE = { down: ['Descends', 440], hold: ['Tiens', 660], up: ['Monte', 990], top: ['Tiens en haut', 660], fast: ['Monte vite', 990] };
function openGuide(e, hold) {
  ui.guide?.close();
  ui.rest = null; // comme le chrono de série : le repos en cours est coupé
  if (stopHold()) render(); else tick();
  const reps = '.set-row.cur [data-in="reps"]', opener = `[data-a="${hold ? 'iso-guide' : 'tempo'}"]`;
  const dlg = document.createElement('dialog'), el = q => dlg.querySelector(q);
  let delay = db.rehab?.plan?.delay ?? 2, set = 1, steps, start, phase;
  dlg.className = 'guide';
  dlg.setAttribute('aria-labelledby', 'guide-title');
  dlg.innerHTML = `<h1 id="guide-title">${hold ? 'Compte à rebours' : 'Guide de tempo'}</h1><div class="mut">${esc(e.n)}<br>${hold ? `${hold.s} × ${hold.sec} s` : `Tempo ${esc(e.tempo)} · ${esc($(reps)?.placeholder || rangeTxt(rangeFor(week(), e)))} reps`}</div>
    <div class="g-now"><b class="g-word"></b><b class="g-left"></b><div class="disp" role="status"></div></div><div class="bar" aria-hidden="true"><div></div></div>
    ${hold ? '<button class="primary g-next" hidden>Série suivante</button><button class="g-stop" autofocus>Fermer</button>' : '<button class="primary g-end" autofocus>Fini, noter mes reps</button><button class="g-stop">Arrêter</button>'}
    <label class="cfgchk"><input type="checkbox" name="sound"${ui.mute ? '' : ' checked'}>Sons</label>
    ${/X/.test(e.tempo) ? `<label class="row"><span>Pause avant la répétition suivante</span><select name="delay">${[1, 2, 3, 4].map(n => `<option value="${n}"${n === delay ? ' selected' : ''}>${n} s</option>`).join('')}</select></label><div class="mut">Monte aussi vite que possible : la montée n'a pas de durée imposée.</div>` : ''}`;
  const paint = () => {
    const sec = (performance.now() - start) / 1000, g = sec < 0 ? { rep: 0, left: Math.ceil(-sec) } : guideAt(steps, sec), done = !!hold && g.rep > 1;
    const [word, hz] = done ? ['Terminé'] : g.rep ? GUIDE[g.fast ? 'fast' : g.k] : ['Prépare-toi'], now = done ? word : g.rep + word;
    el('.g-word').textContent = word; el('.g-left').textContent = done ? '✓' : g.left;
    if (now === phase) return;
    phase = now;
    // Lu à voix haute : départ, numéro de répétition et fin seulement
    const head = hold ? `Série ${set} sur ${hold.s}` : `Répétition ${g.rep}`, say = done ? head + ' terminée' : g.rep ? head : hold ? head + ', départ dans un instant' : 'Départ dans un instant';
    if (el('[role=status]').textContent !== say) el('[role=status]').textContent = say;
    if (g.rep && !ui.mute && ac?.state === 'running') { if (done) beep(); else beep(hz, [0]); }
    if (done) { el('.g-next').hidden = set === hold.s; if (set < hold.s) el('.g-next').focus(); return; }
    const total = g.rep ? steps.find(x => x.k === g.k).sec : 3;
    el('.bar>div').animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: total * 1000, fill: 'both' }).currentTime = (total - g.left) * 1000;
  };
  const begin = () => { steps = hold ? [{ k: 'hold', sec: hold.sec }] : tempoSteps(e.tempo, delay); start = performance.now() + 3000; phase = ''; paint(); };
  const leave = to => { dlg.close(); ($(to) || $(opener))?.focus(); };
  el('.g-stop').onclick = () => leave(opener);
  if (hold) el('.g-next').onclick = () => { set++; el('.g-next').hidden = true; begin(); el('.g-stop').focus(); };
  else el('.g-end').onclick = () => leave(reps);
  el('[name=sound]').onchange = ev => { ui.mute = !ev.target.checked; };
  if (el('[name=delay]')) el('[name=delay]').onchange = ev => {
    const v = +ev.target.value;
    if (!isInt(v, 1, 4)) return;
    delay = v; begin();
    if (db.rehab?.plan) { db.rehab.plan.delay = v; save(); }
  };
  document.body.appendChild(dlg); dlg.showModal();
  begin();
  const timer = setInterval(paint, 100);
  // Bouton, retour du téléphone, série validée ou page redessinée : tout passe par ici
  dlg.onclose = () => { clearInterval(timer); dlg.remove(); keepAwake(); syncNav(); };
  ui.guide = dlg;
  keepAwake(); syncNav();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopScan(); newDay(); tick(); keepAwake(); });
setInterval(tick, 500);

// ---------- Nutrition ----------
// Journal alimentaire, rangé par date. Aliments : base intégrée + aliments du téléphone (scannés ou créés à la main).
// Aliments du téléphone en premier (ordre de la recherche à égalité), leur version gagne sur la table
const allFoods = () => ({ ...db.foods, ...BASE_FOODS, ...db.foods });
const FIELD = 'width:100%;min-height:44px;font:inherit;font-size:17px;color:var(--txt);background:var(--card2);border:1px solid var(--field);border-radius:12px;padding:8px';
const macroLine = x => `P ${fmt(x.p)} · G ${fmt(x.c)} · L ${fmt(x.f)}`;
// Sucres, fibres, graisses saturées, sel connus d'un aliment ou d'une portion ; vide si aucun
const extraLine = x => EXTRA.filter(k => typeof x[k] === 'number').map(k => `${EXTRA_LABELS[k]} ${fmt(x[k])} g`).join(' · ');
// Total d'un repas ou d'une journée : « au moins » si des aliments n'ont pas la valeur
const extraTotal = (t, k, n) => !n ? '—' : t.miss[k] === n ? 'inconnu' : `${t.miss[k] ? 'au moins ' : ''}${fmt(t[k])} g`;
const missNote = (t, k) => t.miss[k] ? `<div class="mut" style="font-size:14px">${t.miss[k]} aliment${t.miss[k] > 1 ? 's' : ''} sans cette valeur</div>` : '';

// Quatre anneaux : calories, protéines, glucides, lipides, par rapport à la cible du jour (sans cible : valeur seule)
function renderMacroRings(t, g) {
  const C = 2 * Math.PI * 32;
  return `<div class="rings">${[['kcal', 'Calories', '#f59e0b', ''], ['p', 'Protéines', '#10b981', ' g'], ['c', 'Glucides', '#f59e0b', ' g'], ['f', 'Lipides', '#2dd4bf', ' g']].map(([k, l, col, u]) => {
    const v = t[k], goal = g[k], off = goal ? C * (1 - Math.min(1, v / goal)) : C;
    return `<div class="mring" role="img" aria-label="${l} : ${fmt(v)}${u}${goal ? ` sur ${goal}${u}` : ''}${k === 'kcal' ? ' kcal' : ''}"><div class="rw"><svg viewBox="0 0 74 74" aria-hidden="true"><circle cx="37" cy="37" r="32" fill="none" stroke="#2e323c" stroke-width="6"/><circle cx="37" cy="37" r="32" fill="none" stroke="${col}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 37 37)"/></svg><div class="rv"><b>${k === 'kcal' ? v : fmt(v) + 'g'}</b>${goal ? `<span>/ ${goal}${u}</span>` : ''}</div></div><div class="rl">${l}</div></div>`;
  }).join('')}</div>`;
}

// Heure de la séance : réglée pour ce jour, sinon celle du profil, sinon le soir
const profTime = () => db.profile.trainTime || 'soir';
const dayTime = date => { const v = (db.daily[date] || {}).trainTime; return Object.hasOwn(TRAIN_TIMES, v) ? v : profTime(); };

// Totaux, cible du jour (cyclage ON / OFF compris) et budget des repas
function nutriDay(date) {
  const t = dayNutrition(db.foodLogs[date] || []), base = db.macroGoal || {}, goal = db.profile.nutriGoal, day = dayMode(date), trainTime = dayTime(date);
  const g = dailyTargets(base, { isTraining: day.training, goal, sessions: baseProgram().sessions.length, light: day.light });
  return { t, base, goal, day, trainTime, g, budgets: mealBudgets(g, db.mealSplit, { isTraining: day.training, light: day.light, trainTime }) };
}

// Illustration du repas (images de app/img, fond de la couleur des cartes), décorative : le nom est écrit à côté
const mealIcon = (m, size = 52) => `<img class="mimg" src="img/repas-${m}.webp" alt="" width="${size}" height="${size}">`;
const hbar = (v, goal, col = 'var(--acc)') => `<div class="hbar"><div style="width:${goal ? Math.min(100, Math.round(v / goal * 100)) : 0}%;background:${col}"></div></div>`;
// Unité d'un aliment, d'une entrée ou d'un ingrédient : ml si liquide (13/12/2026), sinon g
const unitOf = x => x && x.liq ? 'ml' : 'g';
// Photo d'un aliment : copie gardée, sinon vignette Open Food Facts des résultats (adresse déjà contrôlée par offImgUrl)
const pic = (f, px) => { const src = f.img || f.imgUrl; return src ? `<img src="${esc(src)}" alt="" width="${px}" height="${px}" loading="lazy" onerror="this.remove()" style="float:right;object-fit:contain;border-radius:6px;background:#fff;margin-left:8px">` : ''; };
const qtyText = e => `${e.por ? `${fmt(e.por)} portion${e.por > 1 ? 's' : ''} · ` : ''}${fmt(e.grams)} ${unitOf(e)}`;
const entryRow = e => `<div class="row" style="border-top:1px solid var(--line);margin-top:8px;padding-top:4px"><button class="ghost" style="flex:1;text-align:left;border:none;padding:6px 0;min-height:44px" data-a="entry-edit" data-id="${e.id}" aria-label="Modifier ${esc(e.name)}, ${e.quick ? 'ajout rapide' : qtyText(e)}"><span style="display:block">${esc(e.name)}${e.quick ? ' <span class="tag">rapide</span>' : ''}</span><span class="mut" style="display:block">${e.quick ? '' : qtyText(e) + ' · '}${e.kcal} kcal · ${macroLine(e)} ›</span></button><button class="ghost" style="min-width:44px;min-height:44px" data-a="entry-del" data-id="${e.id}" aria-label="Retirer ${esc(e.name)}">×</button></div>`;

// Onglet Nutrition sur deux niveaux : la journée (résumé + 4 repas), puis un repas ; écran d'ajout réglé sur un repas
function viewNutri() {
  const n = ui.nutri;
  if (n.shareIn) return viewShareIn();
  if (n.recipe) return n.recipePick ? `<div class="row" style="justify-content:flex-start;margin-bottom:10px"><button class="ghost" style="min-width:44px;min-height:44px;font-size:20px" data-a="ing-back" aria-label="Retour">←</button><h1 style="margin:0">Ajouter un ingrédient</h1></div><div class="card">${n.food ? viewFoodSheet() : n.form ? viewFoodForm() : viewFoodAdd()}</div>` : viewRecipe();
  if (n.lib) return n.form ? `<div class="row" style="justify-content:flex-start;margin-bottom:10px"><button class="ghost" style="min-width:44px;min-height:44px;font-size:20px" data-a="food-cancel" aria-label="Retour">←</button><h1 style="margin:0">Corriger l\'aliment</h1></div><div class="card">${viewFoodForm()}</div>` : viewLib();
  if (n.adding) return viewNutriAdd();
  if (n.edit) return `<div class="row" style="justify-content:flex-start;margin-bottom:10px"><button class="ghost" style="min-width:44px;min-height:44px;font-size:20px" data-a="edit-cancel" aria-label="Retour">←</button><h1 style="margin:0">Modifier${n.edit.quick ? '' : ' · ' + mealSelect(n.meal || n.edit.meal)}</h1></div><div class="card">${n.edit.quick ? viewQuick() : viewFoodSheet()}</div>`;
  if (n.mealView) return viewMeal(n.mealView);
  const seg = `<div class="seg unit" role="group" aria-label="Période">${[['', 'Jour'], ['1', 'Semaine']].map(([v, l]) => `<button${!!v === !!n.week ? ' class="on-sel" aria-pressed="true"' : ' aria-pressed="false"'} data-a="nweek" data-v="${v}">${l}</button>`).join('')}</div>`;
  if (n.week) return `<h1>Nutrition</h1>${seg}${viewNutriWeek()}`;
  const { t, base, goal, day, trainTime, g, budgets } = nutriDay(n.day);
  let h = `<h1>Nutrition</h1>${seg}<div class="row" style="margin:6px 0 10px"><button class="ghost" style="min-height:44px;min-width:44px" data-a="nday" data-d="-1" aria-label="Jour précédent">‹</button><b style="text-align:center">${n.day === today() ? 'Aujourd\'hui' : esc(frDate(n.day))}</b><button class="ghost" style="min-height:44px;min-width:44px" data-a="nday" data-d="1" aria-label="Jour suivant">›</button></div>`;
  if (n.day !== today()) h += `<button class="ghost" style="width:100%;min-height:44px;margin-bottom:10px" data-a="nday" data-d="0">Revenir à aujourd'hui</button>`;
  const cyc = goal && base.kcal;
  // Réglage de la diète : seulement dans Profil › Nutrition, sans lien depuis cet onglet (choix de l'utilisateur, 13/12/2026)
  if (cyc) h += `<div class="row" style="margin-bottom:10px"><button class="${day.training && !day.light ? 'on-sel' : ''}" style="min-height:44px" data-a="train-toggle" aria-pressed="${day.training}">${day.training ? 'Jour ON' : 'Jour OFF'}${day.manual ? ' · à la main' : ''}</button>${day.training && !day.light && !db.mealSplit ? `<button style="min-height:44px" data-a="time-cycle" aria-label="Heure de la séance : ${TRAIN_TIMES[trainTime]}. Toucher pour changer">Séance · ${TRAIN_TIMES[trainTime]}</button>` : ''}</div>`;
  // Résumé : arc des calories restantes, mangées à gauche, séance (cyclage) à droite
  const left = g.kcal ? g.kcal - t.kcal : null, L = Math.PI * 80, pct = g.kcal ? Math.min(1, t.kcal / g.kcal) : 0;
  const seance = !cyc ? '—' : day.light ? `Allégée${g.delta ? ` · ${g.delta} kcal` : ''}` : day.training ? `+${g.delta} kcal` : `Repos · ${g.delta} kcal`;
  h += `<div class="card"><div class="arcrow"><div class="side"><b>${t.kcal}</b><span>Mangées</span></div><div class="arc"><svg viewBox="0 0 200 110" aria-hidden="true"><path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#2e323c" stroke-width="12" stroke-linecap="round"/><path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="${left !== null && left < 0 ? 'var(--danger)' : 'var(--acc)'}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${L.toFixed(1)}" stroke-dashoffset="${(L * (1 - pct)).toFixed(1)}"/></svg><div class="arcv" role="img" aria-label="${left === null ? `${t.kcal} kcal mangées, pas de cible` : left >= 0 ? `${left} kcal restantes sur ${g.kcal}` : `${-left} kcal de trop sur ${g.kcal}`}"><b${left !== null && left < 0 ? ' style="color:var(--danger)"' : ''}>${left === null ? '—' : Math.abs(left)}</b><span>${left === null ? 'pas de cible' : left >= 0 ? 'Restantes' : 'En trop'}</span></div></div><div class="side"><b style="font-size:15px">${seance}</b><span>Séance</span></div></div>`;
  h += `<div class="grid3">${[['c', 'Glucides', 'var(--acc)'], ['p', 'Protéines', 'var(--ok)'], ['f', 'Lipides', 'var(--macro-f)']].map(([k, l, col]) => `<div><div class="mut">${l}</div>${hbar(t[k], g[k], col)}<div style="font-size:14px;margin-top:4px">${fmt(t[k])}${g[k] ? ` / ${g[k]}` : ''} g</div></div>`).join('')}</div></div>`;
  h += viewDayExtras(t, g);
  // Alimentation : 4 repas, la ligne ouvre le repas, + ajoute directement à ce repas
  h += `<h2>Alimentation</h2><div class="card" style="padding:4px 14px">${Object.entries(MEALS).map(([m, l], i) => `<div class="mealrow"${i ? ' style="border-top:1px solid var(--line)"' : ''}>${mealIcon(m)}<button class="ghost mopen" data-a="meal-open" data-m="${m}"><b>${l} →</b><span class="mut">${t.meals[m].kcal}${budgets[m].kcal ? ` / ${budgets[m].kcal}` : ''} kcal</span></button><button class="madd" data-a="meal-add" data-m="${m}" aria-label="Ajouter : ${l}">+</button></div>`).join('')}</div>`;
  h += `<button style="width:100%;min-height:44px;margin-top:4px" data-a="lib-open">Mes aliments et recettes ›</button>`;
  h += `<div class="mut" style="margin:16px 0 8px;font-size:13px">Données nutritionnelles : Open Food Facts (ODbL). Ton journal reste sur ce téléphone ; seuls le code-barres ou les mots que tu cherches partent chez Open Food Facts.</div>`;
  return h;
}

// Moyenne de la semaine (choix de l'utilisateur, 30/12/2026) : seuls les jours notés comptent. Toucher un jour l'ouvre
function viewNutriWeek() {
  const mon = mondayOf(ui.nutri.day), cur = mondayOf(today()), { days, n, mean, goal } = weekNutrition(db.foodLogs, mon, d => nutriDay(d).g), now = days.some(d => d.date === today() && d.noted);
  let h = `<div class="row" style="margin:6px 0 10px"><button class="ghost" style="min-height:44px;min-width:44px" data-a="nday" data-d="-7" aria-label="Semaine précédente">‹</button><b style="text-align:center">${mon === cur ? 'Cette semaine' : `Du ${dayMonth(mon)} au ${dayMonth(addDays(mon, 6))}`}</b><button class="ghost" style="min-height:44px;min-width:44px" data-a="nday" data-d="7" aria-label="Semaine suivante" ${mon >= cur ? 'disabled' : ''}>›</button></div><div class="card">`;
  if (!n) h += '<div class="mut">Aucun aliment noté cette semaine.</div>';
  else {
    h += `<div class="mut">Moyenne par jour · ${n} jour${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''} sur 7</div><div class="bodyval">${Math.round(mean.kcal)} <small>${goal.kcal ? `/ ${Math.round(goal.kcal)} ` : ''}kcal</small></div>${hbar(mean.kcal, goal.kcal)}`;
    h += `<div class="grid3" style="margin-top:12px">${[['p', 'Protéines', 'var(--ok)'], ['c', 'Glucides', 'var(--acc)'], ['f', 'Lipides', 'var(--macro-f)']].map(([k, l, col]) => `<div><div class="mut">${l}</div>${hbar(mean[k], goal[k], col)}<div style="font-size:14px;margin-top:4px">${Math.round(mean[k])}${goal[k] ? ` / ${Math.round(goal[k])}` : ''} g</div></div>`).join('')}</div>`;
    h += `<div class="mut" style="margin-top:12px">Les jours sans aliment noté ne comptent pas.${now ? ' Aujourd\'hui est compris, même si la journée n\'est pas finie.' : ''}</div>`;
  }
  h += `</div><h2>Jour par jour</h2><div class="card" style="padding:4px 14px">${days.map((d, i) => { const name = new Date(d.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' }), later = d.date > today(); return `<button class="ghost row nwday"${i ? ' style="border-top:1px solid var(--line)"' : ''} data-a="nweek" data-day="${d.date}" ${later ? 'disabled' : ''}><span>${name[0].toUpperCase() + name.slice(1)}</span><span class="mut">${d.noted ? `${d.t.kcal} kcal · P ${Math.round(d.t.p)} g` : later ? '' : 'Rien de noté'}</span></button>`; }).join('')}</div>`;
  return h;
}

// Objectifs : calcul depuis le profil, cibles de base, répartition par repas
function viewNutriGoals(base, goal) {
  const sp = db.mealSplit || MEAL_SPLIT;
  let h = viewNutriCalc() + `<div style="margin-top:12px"><div class="mut">${goal ? 'Tes cibles de base (moyenne de la semaine), modifiables à la main.' : 'Tes cibles par jour, laisse vide pour aucune.'}</div><div class="grid2" style="margin-top:8px">${[['kcal', 'Calories (kcal)'], ['p', 'Protéines (g)'], ['c', 'Glucides (g)'], ['f', 'Lipides (g)']].map(([k, l]) => `<label class="mut">${l}<input type="number" inputmode="numeric" min="0" data-goal="${k}" value="${base[k] ?? ''}"></label>`).join('')}</div>`;
  h += `<div class="mut" style="margin-top:12px">${db.mealSplit ? 'Répartition à la main : chaque repas reçoit la même part des calories et de chaque macro, tous les jours.' : 'Répartition automatique : glucides, protéines et lipides répartis selon l\'heure de ta séance un jour ON, ou selon le jour de repos. Changer les parts ci-dessous passe en répartition à la main.'}</div>${db.mealSplit ? '<button style="width:100%;min-height:44px;margin-top:8px" data-a="split-auto">Revenir au timing automatique</button>' : ''}<div class="mut" style="margin-top:12px">Part de chaque repas (%), total 100. Par défaut 30 / 35 / 25 / 10.</div><div class="grid2" style="margin-top:8px">${Object.entries(MEALS).map(([m, l]) => `<label class="mut">${l}<input type="number" inputmode="numeric" min="0" max="100" data-split="${m}" value="${sp[m]}"></label>`).join('')}</div>`;
  return h + `<div class="err" id="err-goals" role="alert">${esc(ui.err.goals || '')}</div><button class="primary" style="width:100%;min-height:44px;margin-top:10px" data-a="goal-save">Enregistrer les objectifs</button></div>`;
}

// Un repas : totaux, valeurs par rapport à son budget, aliments, bouton d'ajout
// Journée : sucres, fibres, graisses saturées, sel face aux repères (Anses, sel OMS), repliable
function viewDayExtras(t, g) {
  const n = ui.nutri, open = !!n.extras, ref = nutriRefs(g.kcal), count = (db.foodLogs[n.day] || []).length;
  let h = `<button class="ghost" style="width:100%;min-height:44px;margin:4px 0 10px;text-align:left" data-a="extras-toggle" aria-expanded="${open}">${open ? '▾' : '▸'} Sucres, fibres, graisses saturées, sel</button>`;
  if (!open) return h;
  h += `<div class="card">${EXTRA.map(k => {
    const r = ref[k], lim = r.max || r.goal, over = r.max && t[k] > r.max, done = r.goal && t[k] >= r.goal;
    const col = over ? 'var(--danger)' : r.goal ? 'var(--ok)' : 'var(--acc)';
    const what = r.max ? `Repère : ${r.max} g au plus` : `Repère : ${r.goal} g, au moins ${r.min} g`;
    return `<div style="margin-bottom:12px"><div class="row"><span>${EXTRA_LABELS[k]}</span><span${over ? ' style="color:var(--danger)"' : done ? ' style="color:var(--ok)"' : ''}>${extraTotal(t, k, count)}</span></div>${hbar(t[k], lim, col)}<div class="mut" style="font-size:14px;margin-top:2px">${what}${t.miss[k] ? ` · ${t.miss[k]} aliment${t.miss[k] > 1 ? 's' : ''} sans valeur` : ''}</div></div>`;
  }).join('')}<div class="mut" style="font-size:14px">Repères adulte : Anses (sucres, fibres, graisses saturées), OMS (sel). Graisses saturées : 12 % de ${ref.assumed ? '2000 kcal (pas de cible fixée)' : `ta cible du jour (${ref.kcal} kcal)`}. Le repère des sucres exclut ceux du lait, que les étiquettes comptent.</div></div>`;
  return h;
}

function viewMeal(m) {
  const n = ui.nutri, { t, budgets } = nutriDay(n.day), meal = t.meals[m], bud = budgets[m];
  let h = `<div class="row" style="justify-content:flex-start;margin-bottom:8px"><button class="ghost" style="min-width:44px;min-height:44px;font-size:20px" data-a="nutri-back" aria-label="Retour à la journée">←</button><h1 style="margin:0;flex:1">${MEALS[m]}</h1>${mealIcon(m, 96)}</div><div class="mut" style="margin-bottom:10px">${n.day === today() ? 'Aujourd\'hui' : esc(frDate(n.day))}</div>`;
  h += `<div class="card q4"><div><b>${meal.kcal} kcal</b><span>Calories</span></div><div><b>${fmt(meal.c)} g</b><span>Glucides</span></div><div><b>${fmt(meal.p)} g</b><span>Protéines</span></div><div><b>${fmt(meal.f)} g</b><span>Lipides</span></div></div>`;
  h += `<h2>Valeurs nutritives</h2><div class="card">${[['kcal', 'Calories', ' kcal', 'var(--acc)'], ['c', 'Glucides', ' g', 'var(--acc)'], ['p', 'Protéines', ' g', 'var(--ok)'], ['f', 'Lipides', ' g', 'var(--macro-f)']].map(([k, l, u, col]) => `<div style="margin-bottom:10px"><div class="row"><span>${l}</span><span class="mut">${fmt(meal[k])}${bud[k] ? ` / ${bud[k]}` : ''}${u}</span></div>${hbar(meal[k], bud[k], col)}</div>`).join('')}`;
  // Sucres, fibres, graisses saturées, sel dans la même carte, montrés sur demande (choix gardé jusqu'à la fermeture de l'appli)
  if (n.mealDet) h += `<div id="mdet" style="border-top:1px solid var(--line);padding-top:10px">${EXTRA.map(k => `<div style="margin-bottom:8px"><div class="row"><span>${EXTRA_LABELS[k]}</span><span class="mut">${extraTotal(meal, k, meal.entries.length)}</span></div>${missNote(meal, k)}</div>`).join('')}</div>`;
  h += `<button class="ghost" style="width:100%;min-height:44px" data-a="mdet-toggle" aria-expanded="${!!n.mealDet}"${n.mealDet ? ' aria-controls="mdet"' : ''}>${n.mealDet ? '− de détails' : '+ de détails'}</button></div>`;
  h += `<h2>Aliments</h2><div class="card">${meal.entries.length ? meal.entries.map(entryRow).join('') : '<div class="mut">Rien de noté dans ce repas.</div>'}</div>`;
  h += `<div class="addbar"><button class="primary" style="width:100%;min-height:48px" data-a="meal-add" data-m="${m}">+ Ajouter</button></div>`;
  return h;
}

// Partage reçu : coller le message (iPhone : un lien ouvre Safari, pas l'appli installée), puis aperçu avant l'ajout
function viewPaste() {
  const n = ui.nutri, msg = `<div class="mut" role="status" style="margin-top:6px">${esc(n.libMsg || '')}</div>`
    + (n.shareOut ? `<label class="mut" style="display:block;margin-top:6px">Message à copier et envoyer<textarea readonly rows="4" data-sout style="${FIELD};resize:vertical">${esc(n.shareOut)}</textarea></label>` : '');
  if (!n.paste) return `<button style="width:100%;min-height:44px;margin-top:8px" data-a="paste-open">Coller un partage reçu</button>` + msg;
  return `<label class="mut" style="display:block;margin-top:12px">Message ou lien reçu<textarea data-paste rows="3" style="${FIELD};resize:vertical"></textarea></label><div class="err" id="err-paste" role="alert">${esc(ui.err.paste || '')}</div><div class="row" style="margin-top:6px"><button class="ghost" style="flex:1;min-height:44px" data-a="paste-cancel">Annuler</button><button class="primary" style="flex:1;min-height:44px" data-a="paste-read">Lire</button></div>`;
}
function viewShareIn() {
  const f = ui.nutri.shareIn, same = Object.values(db.foods).some(x => x.name.toLowerCase() === f.name.toLowerCase());
  let h = `<h1>${f.recipe ? 'Recette reçue' : 'Aliment reçu'}</h1><div class="card"><div class="disp">${esc(f.name)}</div>${f.brand ? `<div class="mut">${esc(f.brand)}</div>` : ''}<div style="margin-top:6px">${f.kcal} kcal / 100 ${unitOf(f)} · ${macroLine(f)}</div>`;
  if (f.serving) h += `<div class="mut">Portion : ${f.serving} ${unitOf(f)}</div>`;
  if (f.recipe) h += `<div class="mut" style="margin-top:10px">Ingrédients${f.recipe.portions ? ` · ${f.recipe.portions} portion${f.recipe.portions > 1 ? 's' : ''}` : ''}</div><ul style="margin:4px 0 0;padding-left:20px">${f.recipe.items.map(i => `<li>${esc(i.name)} · ${fmt(i.grams)} ${unitOf(i)}</li>`).join('')}</ul>`;
  if (same) h += `<div class="mut" style="margin-top:10px">Tu as déjà un aliment de ce nom : celui-ci sera ajouté à côté, sans le remplacer.</div>`;
  return h + `<div class="row" style="margin-top:12px"><button class="ghost" style="flex:1;min-height:44px" data-a="share-cancel">Annuler</button><button class="primary" style="flex:1;min-height:44px" data-a="share-add">Ajouter à mes aliments</button></div></div>`;
}
// Mes aliments et recettes : aliments gardés sur le téléphone, à corriger (toucher), partager ou supprimer (×)
function viewLib() {
  return `<div class="row" style="justify-content:flex-start;margin-bottom:10px"><button class="ghost" style="min-width:44px;min-height:44px;font-size:20px" data-a="lib-close" aria-label="Retour">←</button><h1 style="margin:0">Mes aliments</h1></div><button class="primary" style="width:100%;min-height:44px" data-a="recipe-new">+ Nouvelle recette</button>${viewPaste()}<label class="mut" style="display:block;margin-top:12px">Chercher dans mes aliments<input type="search" data-lq value="${esc(ui.nutri.lq)}" autocomplete="off" style="${FIELD}"></label><div id="lres">${libList()}</div>`;
}
function libList() {
  const q = ui.nutri.lq.trim(), all = q ? searchFoods(db.foods, q, 300) : Object.values(db.foods).sort((x, y) => !!y.recipe - !!x.recipe || x.name.localeCompare(y.name, 'fr'));
  if (!all.length) return `<div class="mut" style="margin-top:10px">${q ? 'Aucun aliment trouvé.' : 'Aucun aliment en mémoire : ils arrivent ici quand tu en scannes, en cherches ou en crées.'}</div>`;
  return `<div class="card" style="margin-top:10px;padding:4px 14px">${all.slice(0, 300).map((f, i) => `<div class="row"${i ? ' style="border-top:1px solid var(--line)"' : ''}><button class="ghost" style="flex:1;text-align:left;border:none;padding:6px 0;min-height:44px" data-a="lib-edit" data-id="${f.id}" aria-label="${f.recipe ? 'Modifier la recette' : 'Corriger'} ${esc(f.name)}">${pic(f, 40)}<span style="display:block">${esc(f.name)}${f.brand ? ` <span class="mut">${esc(f.brand)}</span>` : ''}</span><span class="mut">${f.kcal} kcal / 100 ${unitOf(f)} · ${macroLine(f)}</span> ${f.recipe ? '<span class="tag c">Recette</span>' : ''}</button><button class="ghost" style="min-width:44px;min-height:44px" data-a="lib-share" data-id="${f.id}" aria-label="Partager ${esc(f.name)}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/></svg></button><button class="ghost" style="min-width:44px;min-height:44px" data-a="lib-del" data-id="${f.id}" aria-label="Supprimer ${esc(f.name)}">×</button></div>`).join('')}</div>`;
}

// Recette : nom, ingrédients (valeurs figées), poids cuit et portions facultatifs ; valeurs pour 100 g calculées
function viewRecipe() {
  const r = ui.nutri.recipe;
  let h = `<div class="row" style="justify-content:flex-start;margin-bottom:10px"><button class="ghost" style="min-width:44px;min-height:44px;font-size:20px" data-a="recipe-cancel" aria-label="Retour">←</button><h1 style="margin:0">${r.id ? 'Modifier la recette' : 'Nouvelle recette'}</h1></div>`;
  h += `<div class="card"><label class="mut" style="display:block">Nom<input type="text" maxlength="80" data-rn value="${esc(r.name)}" style="${FIELD}"></label></div>`;
  h += `<h2>Ingrédients</h2><div class="card">${r.items.length ? r.items.map((x, i) => `<div class="row"${i ? ' style="border-top:1px solid var(--line)"' : ''}><div style="flex:1;padding:6px 0"><div>${esc(x.name)}</div><div class="mut">${fmt(x.grams)} ${unitOf(x)} · ${x.kcal} kcal · ${macroLine(x)}</div></div><button class="ghost" style="min-width:44px;min-height:44px" data-a="ing-del" data-i="${i}" aria-label="Retirer ${esc(x.name)}">×</button></div>`).join('') : '<div class="mut">Aucun ingrédient pour l\'instant.</div>'}<button style="width:100%;min-height:44px;margin-top:10px" data-a="ing-pick">+ Ajouter un ingrédient</button></div>`;
  h += `<div class="card"><div class="grid2"><label class="mut">Poids cuit (g, facultatif)<input type="number" inputmode="decimal" min="1" data-rw value="${r.weight ?? ''}"></label><label class="mut">Portions (facultatif)<input type="number" inputmode="numeric" min="1" max="50" data-rp value="${r.portions ?? ''}"></label></div><div class="mut" style="margin-top:6px">Sans poids cuit : somme des ingrédients.</div><div id="rsum" style="margin-top:10px" aria-live="polite">${recipeSummary()}</div></div>`;
  h += `<div class="err" id="err-recipe" role="alert">${esc(ui.err.recipe || '')}</div><div class="row" style="margin-top:6px"><button class="ghost" style="flex:1;min-height:44px" data-a="recipe-cancel">Annuler</button><button class="primary" style="flex:1;min-height:44px" data-a="recipe-save">Enregistrer la recette</button></div>`;
  return h;
}
function recipeSummary() {
  const r = ui.nutri.recipe;
  if (!r.items.length) return '<span class="mut">Ajoute au moins un ingrédient.</span>';
  const raw = r.items.reduce((t, x) => t + x.grams, 0), f = recipeFood('apercu', r.name.trim() || 'Recette', r);
  if (!f) return '<span class="err">Valeurs hors bornes : vérifie le poids cuit.</span>';
  const tot = r.items.reduce((t, x) => t + x.kcal, 0);
  return `<b>${f.kcal} kcal / 100 g</b> · ${macroLine(f)}<div class="mut">Total ${tot} kcal pour ${fmt(r.weight >= 1 ? r.weight : raw)} g${f.serving ? ` · portion ${f.serving} g = ${scaleMacros(f, f.serving).kcal} kcal` : ''}</div>`;
}

// Écran d'ajout, réglé sur un repas : recherche, scan, aliment manuel, puis fiche
function viewNutriAdd() {
  const n = ui.nutri;
  return `<div class="row" style="justify-content:flex-start;margin-bottom:10px"><button class="ghost" style="min-width:44px;min-height:44px;font-size:20px" data-a="add-back" aria-label="Retour">←</button><h1 style="margin:0">Ajouter · ${mealSelect(n.adding)}</h1></div>${n.food || n.form ? '' : addTabs()}<div class="card">${n.food ? viewFoodSheet() : n.form ? viewFoodForm() : { scan: viewNoScan, recipes: viewRecipes, quick: viewQuick }[n.atab]?.() ?? viewFoodAdd()}</div>`;
}

// Onglets de l'écran d'ajout : icône + mot ; Scan ouvre la caméra, ou grisé si le navigateur ne lit pas les codes-barres
const ADD_TABS = [['search', 'Recherche', '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>'], ['scan', 'Scan', '<path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M7 8v8M10 8v8M12.5 8v8M15 8v8M17 8v8"/>'], ['recipes', 'Recettes', '<path d="M4 11h16a8 8 0 0 1-16 0ZM9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3"/>'], ['quick', 'Rapide', '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6Z"/>']];
const canScan = () => 'BarcodeDetector' in window;
function addTabs() {
  const cur = ui.nutri.atab || 'search';
  return `<div class="addtabs" role="group" aria-label="Façon d'ajouter">${ADD_TABS.map(([k, l, d]) => `<button class="${k === cur ? 'on' : ''}${k === 'scan' && !canScan() ? ' off' : ''}" data-a="atab" data-t="${k}" aria-pressed="${k === cur}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${l}</button>`).join('')}</div>`;
}
const viewNoScan = () => `<div class="banner info" role="status" style="margin:0">Ce navigateur ne sait pas lire les codes-barres. Tape les chiffres du code dans l'onglet Recherche.</div>`;

// Recettes créées : toucher = fiche (grammes ou portions) pour l'ajouter au repas
function viewRecipes() {
  const list = Object.values(db.foods).filter(f => f.recipe).sort((x, y) => x.name.localeCompare(y.name, 'fr'));
  return (list.length ? list.map(f => `<button style="width:100%;min-height:44px;margin-top:6px;text-align:left" data-a="food-pick" data-id="${f.id}">${esc(f.name)}<br><span class="mut">${f.kcal} kcal / 100 g${f.recipe.portions ? ` · ${f.recipe.portions} portion${f.recipe.portions > 1 ? 's' : ''}` : ''}</span></button>`).join('') : '<div class="mut">Aucune recette pour l\'instant.</div>')
    + `<button class="primary" style="width:100%;min-height:44px;margin-top:10px" data-a="recipe-new">+ Nouvelle recette</button>`;
}

// Ajout rapide : totaux de la portion, notés une seule fois (pas gardés dans Mes aliments) ; macro vide = 0
function viewQuick() {
  const n = ui.nutri, q = n.quick || {}, meal = n.edit ? n.edit.meal : n.adding, num = (k, l) => `<label class="mut" style="display:block">${l}<input type="number" inputmode="decimal" min="0" step="0.1" data-qk="${k}" value="${esc(q[k] ?? '')}"></label>`;
  let h = `<label class="mut" style="display:block">Nom<input type="text" maxlength="80" data-qk="name" value="${esc(q.name || '')}" style="${FIELD}"></label><div style="margin-top:8px">${num('kcal', 'Calories (kcal)')}</div>`;
  h += `<div class="grid2" style="margin-top:8px">${num('c', 'Glucides (g)')}${num('p', 'Protéines (g)')}${num('f', 'Lipides (g)')}</div>`;
  h += `<div class="mut" style="margin-top:8px">Valeurs de ce que tu as mangé. Noté dans ce repas seulement, pas gardé dans Mes aliments.</div>`;
  return h + `<div class="err" id="err-quick" role="alert">${esc(ui.err.quick || '')}</div><button class="primary" style="width:100%;min-height:44px;margin-top:10px" data-a="quick-save">${n.edit ? 'Enregistrer' : `Ajouter · ${MEALS[meal]}`}</button>`;
}

// Jour ON / OFF : séance du jour (ou jour prévu), sauf choix à la main ; semaine allégée
function dayMode(date) {
  const auto = isTrainingDay(date, db.logs, baseProgram().sessions), ov = (db.daily[date] || {}).trainingOverride, manual = typeof ov === 'boolean';
  return { auto, manual, training: manual ? ov : auto, light: light(trainingMonday(db,date)) };
}

// Calcul des cibles depuis le profil (chiffres choisis par l'utilisateur, métabolisme de base : Mifflin-St Jeor)
function viewNutriCalc() {
  const pr = db.profile, n = ui.nutri, nb = baseProgram().sessions.length, sel = (k, list, v) => `<select data-np="${k}" style="${FIELD}"><option value="">–</option>${Object.entries(list).map(([x, l]) => `<option value="${x}"${x === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  let h = `<div style="margin-top:12px;border-top:1px solid var(--line);padding-top:12px"><div class="disp">Calculer mes cibles</div><div class="mut">D'après ton sexe, ta taille, ton poids moyen sur 7 jours (Progrès › Suivi), ton âge et tes ${nb} séances/semaine.</div>`;
  h += `<label class="mut" style="display:block;margin-top:8px">Objectif${sel('goal', NUTRI_GOALS, pr.nutriGoal)}</label><div class="grid2" style="margin-top:8px"><label class="mut">Activité hors muscu${sel('activity', ACTIVITY, pr.activity)}</label><label class="mut">Âge<input type="number" inputmode="numeric" min="14" max="100" data-np="age" value="${pr.age ?? ''}"></label></div><label class="mut" style="display:block;margin-top:8px">Heure habituelle de la séance<select data-np="trainTime" style="${FIELD}">${Object.entries(TRAIN_TIMES).map(([x, l]) => `<option value="${x}"${x === (pr.trainTime || 'soir') ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  h += `<div class="err" id="err-calc" role="alert">${esc(ui.err.calc || '')}</div><button style="width:100%;min-height:44px;margin-top:8px" data-a="nutri-calc">Calculer mes cibles</button>`;
  if (n.calc) {
    const c = n.calc, d = on => { const x = dailyTargets(c, { isTraining: on, goal: pr.nutriGoal, sessions: nb }); return `${x.kcal} kcal · ${macroLine(x)}`; };
    h += `<div class="metric" style="margin-top:10px" aria-live="polite"><div class="mut">Métabolisme de base ${c.bmr} kcal · dépense du jour ${c.tdee} kcal</div><div style="margin-top:4px"><b style="display:inline">${c.kcal} kcal</b> · ${macroLine(c)}</div><div class="mut" style="margin-top:4px">${nb} séances/semaine</div><div class="mut" style="margin-top:4px">Jour ON : ${d(true)}</div><div class="mut" style="margin-top:4px">Jour OFF : ${d(false)}</div></div><button class="primary" style="width:100%;min-height:44px;margin-top:8px" data-a="nutri-apply">Appliquer ces cibles</button>`;
  }
  return h + `</div>`;
}

function viewFoodAdd() {
  const n = ui.nutri;
  let h = n.recipe ? `<div class="disp">Chercher un aliment</div>` : '';
  if (n.msg) h += `<div class="banner info" role="status" style="margin:10px 0 0">${esc(n.msg)}</div>`;
  if (n.seed && n.seed.code) h += `<button class="primary" style="width:100%;min-height:44px;margin-top:8px" data-a="food-new">Créer cet aliment manuellement (code ${esc(n.seed.code)})</button>`;
  if (n.recipe && canScan()) h += `<button class="primary" style="width:100%;min-height:44px;margin-top:10px" data-a="scan">Scanner un code-barres</button>`;
  h += `<label class="mut" style="display:block;margin-top:10px" for="nq">Nom d'aliment ou code-barres</label><div class="row" style="margin-top:4px"><input type="search" id="nq" data-nq value="${esc(n.q)}" autocomplete="off" enterkeyhint="search" style="${FIELD};flex:1"><button style="min-height:44px" data-a="food-search">Rechercher</button></div><div id="nres">${nutriResults()}</div>`;
  h += `<button style="width:100%;min-height:44px;margin-top:10px" data-a="food-new">+ Aliment manuel</button>`;
  // Mention exigée par la licence CC-BY de la table
  h += `<div class="mut" style="margin-top:10px">Aliments « Ciqual » : table Ciqual 2025 de l'Anses, licence CC-BY 4.0. Adaptée : valeurs arrondies, traces comptées 0, aliments sans kcal ou macros retirés, sucres, fibres, gras saturés et sel parfois inconnus.</div>`;
  return h;
}

// Résultats de recherche, redessinés seuls pendant la saisie (le champ garde le clavier)
// Aliments du téléphone pendant la frappe ; Open Food Facts seulement sur « Rechercher » ou Entrée (10 recherches par minute au plus)
function nutriResults() {
  const n = ui.nutri, q = n.q.trim(), empty = !q && !n.remote && !n.seed, list = empty ? recentFoods(db.foodLogs, allFoods()) : searchFoods(allFoods(), q);
  const item = (f, attrs, badge) => `<button style="width:100%;min-height:44px;margin-top:6px;text-align:left" ${attrs}>${pic(f, 40)}${esc(f.name)}${f.brand ? ` <span class="mut">${esc(f.brand)}</span>` : ''}<br><span class="mut">${f.kcal} kcal / 100 ${unitOf(f)}</span> ${badge}</button>`;
  const past = empty && n.adding && !n.recipe ? pastMeals(db.foodLogs, n.day, n.adding) : [];
  let h = past.length ? `<h2>Reprendre un repas</h2>${past.map(x => `<button style="width:100%;min-height:44px;margin-top:6px;text-align:left" data-a="meal-copy" data-d="${x.date}">${MEALS[n.adding]} ${x.date === addDays(n.day, -1) ? 'de la veille' : 'du ' + esc(frDate(x.date))}<br><span class="mut">${x.entries.length} aliment${x.entries.length > 1 ? 's' : ''} · ${x.kcal} kcal</span></button>`).join('')}` : '';
  if (empty && list.length) h += '<h2>Récents</h2>';
  // Filtre marque : puces tirées des résultats affichés (téléphone, Ciqual, Open Food Facts), sans nouvelle recherche
  const remote = (n.remote || []).filter(f => !allFoods()[f.id]), brands = empty ? [] : brandsOf([...list, ...remote]);
  const b = brands.find(x => normName(x) === normName(n.brand || '')) || null;
  if (brands.length) h += `<div class="chips" role="group" aria-label="Filtrer par marque">${[null, ...brands].map(x => `<button style="min-height:44px"${x === b ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'} data-a="brand" data-b="${esc(x || '')}">${x ? esc(x) : 'Toutes'}</button>`).join('')}</div>`;
  h += byBrand(list, b).map(f => item(f, `data-a="food-pick" data-id="${f.id}"`, f.recipe ? '<span class="tag c">Recette</span>' : db.foods[f.id] ? '<span class="tag ok">En mémoire</span>' : '<span class="tag">Ciqual</span>')).join('');
  h += byBrand(remote, b).map(f => item(f, `data-a="food-pick-off" data-id="${f.id}"`, '<span class="tag">Open Food Facts</span>')).join('');
  if (n.searchMsg) h += `<div class="mut" role="status" style="margin-top:6px">${esc(n.searchMsg)}</div>`;
  if (n.seed && n.seed.name) h += `<button class="primary" style="width:100%;min-height:44px;margin-top:6px" data-a="food-new">Créer « ${esc(n.seed.name)} » manuellement</button>`;
  else if (q && !list.length && !n.remote) h += `<div class="mut" style="margin-top:6px">Rien en mémoire. Touche « Rechercher » pour Open Food Facts, ou « + Aliment manuel ».</div>`;
  return h;
}

// Recherche par mots : la précédente encore en cours est annulée ; rien n'est gardé avant que tu choisisses un produit
let searchAbort = null;
// Appel à Open Food Facts : 4 s au plus ; échec si réseau, délai, erreur du serveur (500 et plus) ou réponse illisible.
// outer : annulation par une recherche plus récente
async function offJson(url, outer) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4000), stop = () => ctl.abort();
  if (outer) outer.addEventListener('abort', stop);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (r.status >= 500) throw new Error(r.status);
    return { status: r.status, json: await r.json() };
  } finally { clearTimeout(timer); if (outer) outer.removeEventListener('abort', stop); }
}

// Recherche par mots en cascade : fr.openfoodfacts.org, puis le moteur search.openfoodfacts.org (autre serveur)
// si le premier échoue ou ne trouve rien ; sinon, création à la main pré-remplie avec les mots cherchés
async function searchOpenFoodFacts(q) {
  const n = ui.nutri, show = () => { const el = $('#nres'); if (el) el.innerHTML = nutriResults(); };
  if (searchAbort) searchAbort.abort();
  const ctl = searchAbort = new AbortController();
  Object.assign(n, { remote: null, seed: null, searchMsg: 'Recherche en cours…' }); show();
  const urls = [`https://fr.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=15&fields=code,product_name,brands,nutriments,serving_quantity,product_quantity_unit,quantity,image_front_thumb_url`,
    `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=15`];
  let list = [];
  for (const url of urls) {
    try { const r = await offJson(url, ctl.signal); if (r.status < 400) list = parseOffSearch(r.json); } catch {}
    if (ctl !== searchAbort) return;
    if (list.length) break;
  }
  Object.assign(n, list.length ? { remote: list, searchMsg: '' } : { remote: null, searchMsg: 'Hors ligne ou produit introuvable sur Open Food Facts.', seed: { name: q.slice(0, 80) } });
  searchAbort = null; show();
}

function viewFoodForm() {
  const n = ui.nutri, f = n.form;
  let h = `<div class="disp">${f.editId ? 'Corriger l\'aliment' : 'Nouvel aliment'}</div><div class="mut">Valeurs pour 100 g (100 ml pour un liquide), lues sur l'emballage. Sucres, fibres, gras saturés, sel et portion : facultatifs.${f.code ? ` Code-barres ${esc(f.code)}.` : ''}${f.editId ? ' Les aliments déjà notés avec cet aliment seront recalculés.' : ''}</div>`;
  h += `<label class="mut" style="display:block;margin-top:8px">Nom<input type="text" maxlength="80" data-ff="name" value="${esc(f.name || '')}" style="${FIELD}"></label><label class="mut" style="display:block;margin-top:8px">Marque (facultatif)<input type="text" maxlength="80" data-ff="brand" value="${esc(f.brand || '')}" style="${FIELD}"></label><label class="chk" style="margin-top:8px;min-height:44px"><span>Liquide : valeurs pour 100 ml, quantités en ml</span><input type="checkbox" data-ff="liq"${f.liq ? ' checked' : ''}></label>`;
  h += `<div class="grid2" style="margin-top:8px">${[['kcal', 'Calories (kcal)'], ['p', 'Protéines (g)'], ['c', 'Glucides (g)'], ['f', 'Lipides (g)'], ['su', 'Sucres (g)'], ['fi', 'Fibres (g)'], ['ag', 'Gras saturés (g)'], ['sel', 'Sel (g)'], ['serving', 'Portion (g ou ml)']].map(([k, l]) => `<label class="mut">${l}<input type="number" inputmode="decimal" min="0" step="0.1" data-ff="${k}" value="${esc(f[k] ?? '')}"></label>`).join('')}</div>`;
  h += `<div class="err" id="err-food" role="alert">${esc(ui.err.food || '')}</div><div class="row" style="margin-top:10px"><button class="ghost" style="flex:1;min-height:44px" data-a="food-cancel">Annuler</button><button class="primary" style="flex:1;min-height:44px" data-a="food-save">Enregistrer</button></div>`;
  return h;
}

function viewFoodSheet() {
  const n = ui.nutri, f = n.food, meal = n.meal || n.adding || (n.edit && n.edit.meal) || 'matin';
  // Crayon : renommer pendant l'ajout (aliment du téléphone, recette ou Ciqual, copié alors dans Mes aliments)
  const canRename = !!(db.foods[f.id] || BASE_FOODS[f.id]);
  let h = n.rename === f.id ? `<label class="mut" style="display:block">Nouveau nom${BASE_FOODS[f.id] && !db.foods[f.id] ? ' (copie gardée dans Mes aliments)' : ''}<input type="text" maxlength="80" data-rn value="${esc(f.name)}" style="${FIELD}"></label><div class="err" id="err-rename" role="alert">${esc(ui.err.rename || '')}</div><div class="row" style="margin-top:6px"><button class="ghost" style="flex:1;min-height:44px" data-a="rename-cancel">Annuler</button><button class="primary" style="flex:1;min-height:44px" data-a="rename-ok">OK</button></div>`
    : `<div class="row" style="align-items:flex-start"><div class="disp" style="flex:1">${esc(f.name)}</div>${canRename ? `<button class="ghost" style="min-width:44px;min-height:44px;flex:none" data-a="rename" aria-label="Renommer ${esc(f.name)}">✎</button>` : ''}</div>`;
  const ing = n.recipe && n.recipePick;
  if (f.brand) h += `<div class="mut">${esc(f.brand)}</div>`;
  if (f.img || f.imgUrl) h += `<div style="overflow:hidden">${pic(f, 96)}</div>`;
  // Valeurs pour le poids saisi seulement (repas choisi dans le titre)
  h += `<div id="npv">${foodPreview()}</div><div id="npvsr" class="sr" aria-live="polite"></div>`;
  // Portions : choix g | portion si l'aliment en a une, sinon « Définir une portion » (pas pour une recette : portions dans la recette)
  const sv = f.serving, pm = !!(n.por && sv), v = +n.grams;
  if (sv) h += `<div class="seg unit" role="group" aria-label="Unité">${[['g', f.liq ? 'Millilitres' : 'Grammes'], ['por', `Portion · ${sv} ${unitOf(f)}`]].map(([u, l]) => `<button${(u === 'por') === pm ? ' class="on-sel" aria-pressed="true"' : ' aria-pressed="false"'} data-a="unit" data-u="${u}">${l}</button>`).join('')}</div>`;
  h += `<label class="qty"><input type="number" inputmode="decimal" min="${pm ? 0.1 : 1}" max="5000" step="any" data-ng value="${esc(n.grams)}" aria-label="${pm ? 'Nombre de portions' : f.liq ? 'Quantité en millilitres' : 'Quantité en grammes'}"><span id="nunit" aria-hidden="true">${pm ? (v > 1 ? 'portions' : 'portion') : unitOf(f)}</span></label><div id="ngh" class="mut" aria-live="polite">${gramsHint()}</div>`;
  const on = g => +n.grams === +g ? ' class="on-sel" aria-pressed="true"' : ' aria-pressed="false"';
  h += `<div class="seg gsc">${(pm ? [[0.5, '½'], [1, '1'], [2, '2'], [3, '3']] : (f.liq ? [100, 250, 330, 500] : [50, 100, 150, 200]).map(g => [g, `${g} ${unitOf(f)}`])).map(([g, l]) => `<button${on(g)} data-a="grams" data-g="${g}"${pm ? ` aria-label="${g === 0.5 ? 'Une demi-portion' : `${l} portion${g > 1 ? 's' : ''}`}"` : ''}>${l}</button>`).join('')}</div>`;
  if (!sv && !f.recipe && (db.foods[f.id] || BASE_FOODS[f.id])) h += n.setSv === f.id
    ? `<label class="mut" style="display:block;margin-top:10px">${f.liq ? 'Millilitres' : 'Grammes'} d'une portion${BASE_FOODS[f.id] && !db.foods[f.id] ? ' (copie gardée dans Mes aliments)' : ''}<input type="number" inputmode="numeric" min="1" max="2000" step="1" data-sv style="${FIELD}"></label><div class="err" id="err-sv" role="alert">${esc(ui.err.sv || '')}</div><div class="row" style="margin-top:6px"><button class="ghost" style="flex:1;min-height:44px" data-a="sv-cancel">Annuler</button><button class="primary" style="flex:1;min-height:44px" data-a="sv-ok">OK</button></div>`
    : `<button class="ghost" style="width:100%;min-height:44px;margin-top:8px" data-a="sv-def">+ Définir une portion</button>`;
  h += `<div class="err" id="err-grams" role="alert">${esc(ui.err.grams || '')}</div><div class="row" style="margin-top:10px"><button class="ghost" style="flex:1;min-height:44px" data-a="${n.edit ? 'edit-cancel' : 'food-close'}">Annuler</button><button class="primary" style="flex:1;min-height:44px" data-a="${ing ? 'ing-add' : n.edit ? 'entry-save' : 'food-add'}" data-meal="${meal}">${ing ? 'Ajouter à la recette' : n.edit ? 'Enregistrer' : 'Ajouter au journal'}</button></div>`;
  return h;
}

const gramsOk = g => g >= 1 && g <= 5000;
// Grammes de la quantité saisie (en portions : nombre × portion de l'aliment) ; null si invalide
const qtyGrams = () => { const n = ui.nutri, v = +n.grams; return n.por && n.food.serving ? portionGrams(n.food.serving, v) : gramsOk(v) ? v : null; };
// Calcul affiché sous le champ ; l'erreur va seulement dans #err-grams (sinon le message s'affichait deux fois)
const gramsHint = () => {
  const n = ui.nutri, g = qtyGrams();
  return g !== null && n.por && n.food.serving ? `${fmt(+n.grams)} × ${n.food.serving} ${unitOf(n.food)} = ${fmt(g)} ${unitOf(n.food)}` : '';
};
const gramsErr = () => qtyGrams() !== null ? '' : ui.nutri.por && ui.nutri.food.serving ? `Indique un nombre de portions (1 à 5000 ${unitOf(ui.nutri.food)} en tout).` : ui.nutri.food.liq ? 'Indique un volume entre 1 et 5000 ml.' : 'Indique un poids entre 1 et 5000 g.';
function foodPreview() {
  const g = qtyGrams();
  // Poids invalide : cartes gardées avec « - », pour que rien ne bouge sous le doigt
  const x = g ? scaleMacros(ui.nutri.food, g) : {}, b = k => `<b data-k="${k}" data-v="${x[k] ?? ''}">${showVal(k, x[k])}</b>`;
  const cards = [['kcal', 'kcal', 'var(--txt)'], ['p', 'Protéines', 'var(--ok)'], ['c', 'Glucides', 'var(--acc)'], ['f', 'Lipides', 'var(--macro-f)']];
  // Inconnu = « - », jamais 0 (choix de l'utilisateur)
  const pills = [['su', 'Sucres', 'var(--warn)'], ['sel', 'Sel', 'var(--danger)'], ['fi', 'Fibres', 'var(--ok)'], ['ag', 'Graisses sat.', 'var(--macro-f)']];
  return `<div class="mcards">${cards.map(([k, l, col]) => `<div class="mc${k === 'kcal' ? ' kc' : ''}" style="--mc:${col}">${b(k)}<span>${l}</span></div>`).join('')}</div>`
    + `<div class="xpills">${pills.map(([k, l, col]) => `<div><i style="background:${col}" aria-hidden="true"></i><span>${l}</span>${b(k)}</div>`).join('')}</div>`;
}
const showVal = (k, v) => typeof v !== 'number' ? '-' : k === 'kcal' ? String(Math.round(v)) : fmt(v) + ' g';
// Valeurs qui comptent jusqu'au nouveau total en 0,3 s, lent au début et à la fin (rythme de Yazio, choix de l'utilisateur) ;
// repart de la valeur affichée si on tape pendant le comptage ; sans comptage si le téléphone réduit les animations
let tweenRaf = 0;
function tweenPreview() {
  cancelAnimationFrame(tweenRaf);
  const g = qtyGrams(), x = g ? scaleMacros(ui.nutri.food, g) : {}, els = [...document.querySelectorAll('#npv [data-k]')];
  const from = els.map(el => el.dataset.v === '' ? null : +el.dataset.v), t0 = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step = now => {
    const t = still ? 1 : Math.min(1, (now - t0) / 300), e = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    els.forEach((el, i) => { const to = x[el.dataset.k], v = typeof to !== 'number' ? null : from[i] == null ? to : from[i] + (to - from[i]) * e; el.dataset.v = v ?? ''; el.textContent = showVal(el.dataset.k, v); });
    if (t < 1) tweenRaf = requestAnimationFrame(step);
    else if ($('#npvsr')) $('#npvsr').textContent = g ? `${x.kcal} kcal, protéines ${showVal('p', x.p)}, glucides ${showVal('c', x.c)}, lipides ${showVal('f', x.f)}` : '';
  };
  tweenRaf = requestAnimationFrame(step);
}
// Quantité changée sans redessiner la page (focus gardé dans le champ)
function gramsChanged(v) {
  ui.nutri.grams = v; tweenPreview(); $('#ngh').textContent = gramsHint();
  ui.err.grams = gramsErr(); const e = $('#err-grams'); if (e.textContent !== ui.err.grams) e.textContent = ui.err.grams;
  if (ui.nutri.por && ui.nutri.food.serving) $('#nunit').textContent = +v > 1 ? 'portions' : 'portion';
  document.querySelectorAll('[data-a=grams]').forEach(b => { const on = +b.dataset.g === +v; b.classList.toggle('on-sel', on); b.setAttribute('aria-pressed', on); });
}
const mealSelect = cur => `<span class="hselw"><select class="hsel" data-nm aria-label="Repas">${Object.entries(MEALS).map(([m, l]) => `<option value="${m}"${m === cur ? ' selected' : ''}>${l}</option>`).join('')}</select></span>`;

function openFood(f) { if (searchAbort) { searchAbort.abort(); searchAbort = null; } Object.assign(ui.nutri, { rename: null, setSv: null, por: !!f.serving, grams: f.serving ? 1 : 100, food: f, form: null, q: '', brand: null, msg: '', remote: null, searchMsg: '', seed: null }); delete ui.err.grams; render(); }

// Code-barres : aliment du téléphone d'abord (hors ligne), sinon Open Food Facts (seul appel réseau de l'appli), gardé ensuite
// Photo choisie : petite copie (vignette 100 px, 14 Ko au plus) gardée avec l'aliment, pour l'afficher hors ligne.
// Échec (hors ligne, trop grosse, refus du serveur) : l'aliment reste sans photo, l'ajout n'attend jamais
async function keepPhoto(f) {
  // imgUrl gardé pendant le téléchargement : la fiche affiche la vignette si elle est redessinée entre-temps
  const url = f.imgUrl;
  if (!url || f.img) { delete f.imgUrl; return; }
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(url, { signal: ctl.signal }), b = r.ok ? await r.blob() : null;
    if (!b || b.size > 14000) return;
    const d = await new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = ko; fr.readAsDataURL(b); });
    if (isImg(d) && db.foods[f.id]) { db.foods[f.id].img = d; save(); }
  } catch {} finally { clearTimeout(timer); delete f.imgUrl; }
}

async function lookupBarcode(code) {
  const n = ui.nutri, known = allFoods()[code];
  if (known) return openFood(known);
  Object.assign(n, { msg: 'Recherche du produit…', seed: null }); render();
  // fr.openfoodfacts.org, puis world si le premier ne répond pas (même base de produits)
  for (const host of ['fr', 'world']) {
    let r;
    try { r = await offJson(`https://${host}.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,brands,nutriments,serving_quantity,product_quantity_unit,quantity,image_front_thumb_url`); } catch { continue; }
    const food = r.status < 400 || r.status === 404 ? parseOffProduct(code, r.json) : null;
    if (food) { db.foods[code] = food; save(); openFood(food); return keepPhoto(food); }
    if (r.status < 400 || r.status === 404) { Object.assign(n, { msg: 'Produit introuvable ou sans valeurs nutritionnelles : crée-le à la main, il sera reconnu au prochain scan.', form: { code } }); return render(); }
  }
  Object.assign(n, { msg: 'Hors ligne ou produit introuvable sur Open Food Facts.', seed: { code } }); render();
}

// Scanner : lecteur intégré au navigateur (Chrome Android). Absent (iPhone) : le bouton n'est pas affiché, code à taper
let scan = null;
async function startScan() {
  try {
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const box = document.createElement('div');
    box.id = 'scanner';
    box.innerHTML = `<video playsinline muted aria-label="Image de la caméra"></video><div>Vise le code-barres.</div><button data-a="scan-stop">Annuler</button>`;
    document.body.append(box);
    scan = { stream, box, timer: null };
    const v = box.querySelector('video');
    v.srcObject = stream; await v.play();
    const loop = async () => {
      if (!scan) return;
      try {
        const code = ((await det.detect(v))[0] || {}).rawValue;
        if (/^\d{8,14}$/.test(code || '')) { beep(); stopScan(); return lookupBarcode(code); }
      } catch {}
      if (scan) scan.timer = setTimeout(loop, 250);
    };
    loop();
  } catch {
    stopScan(); ui.nutri.msg = 'Caméra indisponible ou refusée : tape le code-barres.'; render();
  }
}
function stopScan() {
  if (!scan) return;
  clearTimeout(scan.timer); scan.stream.getTracks().forEach(t => t.stop()); scan.box.remove(); scan = null;
}

// ---------- Analytics ----------
const historyDate = r => (r.dated ? '' : 'Semaine du ') + frDate(r.date);
const loadLabel = (kg, id = '') => isAid(id) ? aidName(kg) : kg === 0 ? 'PDC' : String(kg).replace('.',',')+' kg';
// Saut : ni charge ni RIR. Étape du programme guidé ce jour-là, '' hors du programme
const isJump = id => !!planDef(id, LIBRARY)?.jump;
const stepOf = ({ knees }, id) => (knees?.plan && (!id || knees.plan.ids.includes(id)) ? stepId(knees.plan.level, knees.plan.step) : '');
function performanceCard(r, prev) {
  const jump = isJump(r.id), step = stepOf(db.logs[r.k], r.id);
  const session = db.logs[r.k].decisions?.[r.id]?.session || db.logs[r.k].recorded?.name || P.sessions.find(s=>s.id===r.sid)?.name || r.sid;
  const comparable = comparablePerformance(db.logs,P.linked,r,prev);
  const delta = comparable ? r.reps - prev.reps : 0;
  const change = !comparable ? '' : !delta ? ' · Stable' : ` · ${delta>0?'+':''}${delta} rép.`;
  return `<div class="card" data-history="${esc(r.k)}">
    <div class="row"><div><b>${esc(historyDate(r))}</b><div class="mut">${esc(session)}${db.logs[r.k].plateau?.[r.id]?.action==='ease'?' · Décharge ponctuelle':''}${r.light?' · Allégée':''}${r.adapted?' · Adaptée':''}${r.adapted && step?' · étape '+step:''}${r.edited?' · Corrigée':''}</div></div>
    </div><div class="pe-tools"><button class="ghost" data-a="date-edit" data-k="${esc(r.k)}">Modifier la date</button><button class="ghost" data-a="history-edit" data-k="${esc(r.k)}">Modifier les séries</button></div>
    <div class="hist-sets">${r.sets.map((s,i)=>`<div class="hist-set"><small>Série ${i+1}</small><strong>${esc(s.reps)}</strong>${jump?'':s.kg===0 && !isAid(r.id)?lex('pdc','PDC'):esc(loadLabel(s.kg,r.id))}<small>${s.stop?lex('stop','Arrêt'):jump?'rép.':'RIR '+rirLabel(s)}</small></div>`).join('')}</div>
    ${r.sets.filter(s=>s.calibration).map(s=>`<p class="mut">Étalonnage après ${s.calibration.mark} reps · RIR estimé ${s.calibration.guess} · observé ${s.reps-s.calibration.mark}</p>`).join('')}
    <div class="row"><b>${esc(r.reps)} rép.${change}</b><span class="mut">${r.volume ? fmt(r.volume)+' kg au total':jump || isAid(r.id)?'':'Poids du corps'}</span></div></div>`;
}

// Écart entre la première et la dernière séance normale (ni allégée ni adaptée) : charge d'abord, répétitions à charge et séries égales. rows : de la plus récente à la plus ancienne
function performanceChange(rows) {
  const normal = rows.filter(r => !r.light && !r.adapted), b = normal[0], a = normal[normal.length - 1];
  if (!b || a === b) return 'Le premier écart s\'affichera à la prochaine séance.';
  const kg = b.kg - a.kg, reps = b.sets.length === a.sets.length ? b.reps - a.reps : 0, n = kg || reps, sign = n > 0 ? '+' : '−', aid = isAid(b.id);
  return `${!n ? 'Stable' : kg ? `${sign}${fmt(Math.abs(kg))} kg${aid ? ' d’aide' : ''}` : `${sign}${Math.abs(reps)} répétition${Math.abs(reps) > 1 ? 's' : ''}`} depuis le ${dayMonth(a.date)}${b === rows[0] ? '' : ', sans la dernière séance'}`;
}
// Deux étages aux mêmes dates : charge en courbe, répétitions en barres. Une colonne par séance, qui mène à sa carte
function performanceChart(rows) {
  const jump = isJump(rows[0].id), last = rows[0], R = [...rows].reverse(), C = 54, W = R.length * C, X = i => i * C + C / 2, num = v => fmt(v), grey = r => r.light || r.adapted, loaded = !jump && R.some(r => r.kg > 0), aid = isAid(last.id);
  const at = jump ? '' : aid && last.low === last.kg ? aidName(last.kg) : !last.kg ? 'au poids du corps' : last.low === last.kg ? `à ${num(last.kg)} kg` : `de ${num(last.low)} à ${num(last.kg)} kg`;
  let h = `<div class="mut" style="margin-top:12px">Dernière séance · ${dayMonth(last.date)}${last.light ? ' · allégée' : last.adapted ? ' · adaptée' : ''}</div><div class="perfval">${last.sets.map(s => esc(s.reps)).join(', ')}${at && ` <small>${at}</small>`}</div><div>${performanceChange(rows)}</div><div class="perf"><div style="width:${W}px">`;
  if (loaded) {
    const kg = R.map(r => r.kg), lo = Math.min(...kg), hi = Math.max(...kg), Y = v => 62 - 34 * (hi === lo ? .5 : (v - lo) / (hi - lo));
    h += `<div class="perflab">${aid ? 'Aide (kg) : plus bas = plus difficile' : R.some(r => r.low !== r.kg) ? 'Charge la plus lourde (kg)' : 'Charge (kg)'}</div><svg width="${W}" height="74" aria-hidden="true"><polyline points="${R.map((r, i) => X(i) + ',' + Y(r.kg).toFixed(1)).join(' ')}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linejoin="round"/>${R.map((r, i) => `<circle cx="${X(i)}" cy="${Y(r.kg).toFixed(1)}" r="5" fill="${grey(r) ? '#9ca3af' : '#f59e0b'}" stroke="#1c1e24" stroke-width="2"/>${!i || i === R.length - 1 || r.kg !== R[i - 1].kg ? `<text class="v" x="${X(i)}" y="${(Y(r.kg) - 10).toFixed(1)}" text-anchor="middle">${num(r.kg)}</text>` : ''}`).join('')}</svg>`;
  }
  const max = Math.max(1, ...R.map(r => r.reps)), H = r => Math.round(62 * r.reps / max);
  h += `<div class="perflab">Répétitions (total)</div><svg width="${W}" height="104" aria-hidden="true">${R.map((r, i) => `<rect x="${X(i) - 13}" y="${82 - H(r)}" width="26" height="${H(r)}" rx="4" fill="${grey(r) ? '#9ca3af' : '#f59e0b'}" opacity="${grey(r) ? 1 : .6}"/><text class="v" x="${X(i)}" y="${76 - H(r)}" text-anchor="middle">${num(r.reps)}</text><text x="${X(i)}" y="98" text-anchor="middle">${shortDate(r.date)}</text>`).join('')}</svg>`;
  h += R.map((r, i) => `<button data-a="history-jump" data-k="${esc(r.k)}" style="left:${i * C}px;width:${C}px" aria-label="${esc(historyDate(r))}, ${num(r.reps)} répétitions${loaded ? ', ' + esc(loadLabel(r.kg, r.id)) : ''}"></button>`).join('');
  return h + `</div></div><div class="mut">Touche une séance pour la voir en détail.${R.some(grey) ? ' En gris, les séances allégées ou adaptées.' : ''}</div>`;
}

function jumpToHistory(k) {
  Array.from(document.querySelectorAll('[data-history]')).find(el=>el.dataset.history===k)?.scrollIntoView({block:'center'});
}

function calendarName(k) {
  const l=db.logs[k],sid=k.split('|')[1];
  // Nom actuel d'abord (choix de l'utilisateur, 23/12/2026) ; nom d'époque si la séance n'est plus au programme
  return P.sessions.find(s=>s.id===sid)?.name || l.recorded?.name || Object.values(l.decisions || {}).find(d=>d.session)?.session || sid;
}

function calendarDetail(row) {
  const {k,sid,warning,done}=row, l=db.logs[k];
  const s=l.recorded || P.sessions.find(x=>x.id===sid);
  const title=calendarName(k);
  const exercises=Object.entries(l.ex).filter(([,a])=>doneSets(a).length);
  const late=l.late?`<button class="ghost" style="color:var(--danger)" data-a="cal-late-del" data-k="${esc(k)}">Supprimer cette séance ajoutée</button>`:'';
  let h=`<article class="card cal-detail" style="--tone:${calendarColor(sid)}">
    <h2>${esc(title)}</h2><p class="mut">${done?'Terminée':'En cours'}${l.late?' · Ajoutée après coup':''} · ${exercises.length} exercice(s) · ${exercises.reduce((n,[,a])=>n+doneSets(a).length,0)} séries validées</p>
    ${warning?'<p class="cal-alert">⚠ Début enregistré le '+esc(frDate(sessionStartDay(l)))+'</p>':''}
    <button data-a="cal-move" data-k="${esc(k)}">Déplacer la séance</button>`;
  for(const [id,a] of exercises) {
    const e=s?.ex.find(x=>x.id===id) || exById(id) || db.oldEx[id];
    const text=doneSets(a).map(x=>isHold(id)?x.reps+' s'+(x.kg?' · '+loadLabel(x.kg):''):e?.unit==='s'?x.reps+' s':isJump(id)?x.reps+' rép.':x.reps+' × '+loadLabel(x.kg,id)).join('  ·  ');
    h+=`<button class="cal-ex" data-a="cal-edit" data-k="${esc(k)}" data-ex="${esc(id)}"><span><b>${esc(e?.n || id)}</b><span class="mut">${esc(text)}</span></span><span>Modifier ›</span></button>`;
  }
  return h+late+'</article>';
}

// Séance oubliée (choix de l'utilisateur, 30/12/2026) : prévue la semaine de ce jour, jamais commencée. Boutons sous le jour choisi
const viewLate = day => { const list = lateSessions(db,day,today()); return list.length ? `<div class="card"><b>Séance oubliée ?</b><p class="mut">Note une séance faite ce jour-là, prévue cette semaine-là.</p>${list.map(s=>`<button style="width:100%;min-height:44px;margin-top:8px" data-a="cal-late" data-sid="${esc(s.id)}" data-v="${day}">+ ${esc(s.name)}</button>`).join('')}</div>` : ''; };
// Exercices suivis pour les genoux laissés de côté : sans notes de douleur, ils fausseraient le suivi
function lateDialog(sid, day) {
  // Séance en cours : son objectif changerait sous les yeux
  if (Object.values(db.logs).some(l => l.start && !l.done && sessionStartDay(l) === today())) return alert('Termine d\'abord ta séance en cours.');
  const key = trainingMonday(db,day), s = P.sessions.find(x => x.id === sid), w = progWeek(key), all = exsOf(s,{}), exs = all.filter(e => !e.rehab && !e.plan && plannedSets(key,e) > 0);
  if (!exs.length) return alert('Les exercices de cette séance sont suivis pour tes genoux : ils ne se notent pas après coup.');
  const dlg = document.createElement('dialog'), kind = e => ({ timed: e.unit === 's', noLoad: e.unit === 's' || !!e.jump });
  dlg.className = 'hist-dialog late-dialog'; dlg.setAttribute('aria-labelledby','late-title');
  dlg.innerHTML = `<form novalidate><h2 id="late-title">${esc(s.name)}</h2><p>${esc(frDate(day))}</p><p class="mut">Laisse vides les séries pas faites. Charge vide : la même qu'à la série d'avant. Sans RIR à la dernière série, la charge ne montera pas.${all.some(e => e.rehab || e.plan) ? ' Les exercices suivis pour tes genoux ne se notent pas après coup.' : ''}</p>
    ${exs.map(e => { const { timed, noLoad } = kind(e), r = rangeFor(w,e); return `<fieldset data-late="${esc(e.id)}"><legend>${esc(e.n)}</legend>${[...Array(plannedSets(key,e)).keys()].map(i => `<div class="late-row${noLoad ? ' one' : ''}"><span class="mut">S${i+1}</span>${noLoad ? '' : `<input name="kg" type="number" inputmode="decimal" min="0" step="any" placeholder="kg" aria-label="Charge en kg, série ${i+1}, ${esc(e.n)}">`}<input name="reps" type="number" inputmode="numeric" min="1" placeholder="${rangeTxt(r)}${timed ? ' s' : ''}" aria-label="${timed ? 'Secondes' : 'Répétitions'}, série ${i+1}, ${esc(e.n)}">${noLoad ? '' : `<select name="rir" aria-label="RIR, série ${i+1}, ${esc(e.n)}"><option value="">RIR</option>${['0','1','2','3','4+'].map(v => `<option>${v}</option>`).join('')}<option value="stop">Arrêt</option></select>`}</div>`).join('')}</fieldset>`; }).join('')}
    <p role="alert" class="err"></p><div class="row"><button type="button" class="ghost" data-cancel>Annuler</button><button class="primary">Ajouter la séance</button></div></form>`;
  const err = dlg.querySelector('[role=alert]');
  dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
  dlg.onclose = () => dlg.remove();
  dlg.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const ex = {};
    for (const e of exs) {
      const { timed, noLoad } = kind(e), box = dlg.querySelector(`[data-late="${e.id}"]`);
      const { sets, error } = lateSets([...box.querySelectorAll('.late-row')].map(r => ({ kg: r.querySelector('[name=kg]')?.value, reps: r.querySelector('[name=reps]').value, rir: r.querySelector('[name=rir]')?.value })), noLoad, timed);
      if (error) { err.textContent = `${e.n} : ${error}.`; box.scrollIntoView({ block: 'center' }); return; }
      if (sets.length) ex[e.id] = sets;
    }
    if (!Object.keys(ex).length) { err.textContent = 'Saisis au moins une série.'; return; }
    const old = db.logs[key+'|'+sid];
    addLate(s, day, key, ex, exs);
    try { save(); } catch { if (old) db.logs[key+'|'+sid] = old; else delete db.logs[key+'|'+sid]; err.textContent = 'Enregistrement impossible. Rien n\'a changé.'; return; }
    dlg.close(); ui.calDay = day; ui.dateMessage = 'Séance ajoutée au '+frDate(day)+'.'; render(); $('#calSelection')?.scrollIntoView({ block: 'start' });
  };
  document.body.appendChild(dlg); dlg.showModal();
}
// Heure inconnue : midi, ou maintenant si midi n'est pas passé. Conseils des autres séances déjà enregistrés : inchangés
function addLate(s, day, key, ex, exs) {
  const { checkin, knees } = db.logs[key+'|'+s.id] || {}; // séance terminée sans série : ses notes restent
  const log = db.logs[key+'|'+s.id] = { ...(checkin && { checkin }), ...(knees && { knees }), start: Math.min(Date.now(), Date.parse(day+'T12:00:00')), date: day, done: true, late: true, light: light(key), ex };
  const state = { s, log, exs, sid: s.id, key, w: progWeek(key), f: prevFatigue(key) };
  captureTrendMeta(state); finishJournal(state);
}

const shortDay = d => new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
function blockDates(block,weeks) {
  const span=weeks.filter(x=>x.w>=block.from && x.w<=block.to);
  return span.length ? shortDay(span[0].start)+' – '+shortDay(span.at(-1).end) : '';
}

function viewCalendar() {
  const now=today(), month=ui.calMonth || now.slice(0,7), first=month+'-01';
  const weeks=programCalendar(db.shifts), end=weeks.at(-1).end.slice(0,7);
  const days=calendarDays(db.logs,month,now), events=Object.values(days).flat();
  const next=adjacentMonth(month,1), move=ui.calMove && db.logs[ui.calMove];
  const label=new Date(first+'T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  const initials=calendarInitials({...Object.fromEntries(P.sessions.map(s=>[s.id,s.name])),...Object.fromEntries(events.map(x=>[x.sid,calendarName(x.k)]))});
  const badge=x=>`<span class="cal-badge ${x.done?'':'ongoing'}" style="--tone:${calendarColor(x.sid)}">${esc(initials[x.sid])}</span>`;
  let h=`<section class="card cal" aria-label="Calendrier des séances">
    <div class="row"><b>Séances · ${events.length}</b><button class="ghost" data-a="cal-today">Aujourd’hui</button></div>
    <div class="row"><button data-a="cal-prev" aria-label="Mois précédent">‹</button><h2 aria-live="polite">${esc(label)}</h2><button data-a="cal-next" aria-label="Mois suivant" ${next>now.slice(0,7) && (move || next>end)?'disabled':''}>›</button></div>`;
  if(move) h+=`<div class="banner info"><b>${esc(calendarName(ui.calMove))}</b> · ${esc(frDate(calendarDate(move)))}<p>Choisis le nouveau jour dans le calendrier.</p><button data-a="cal-cancel">Annuler le déplacement</button></div>`;
  h+='<div class="cal-grid">'+['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(d=>'<span class="mut">'+d+'</span>').join('');

  for(let d=first;d<next+'-01';d=addDays(d,1)) {
    if(d===first || d===mondayOf(d)) {
      const row=weeks.find(x=>x.end===addDays(mondayOf(d),6) && x.start<next+'-01');
      if(row) {
        const {m,w,start,end}=row;
        const title=m ? 'S'+w+' · '+m.name+(m.phase?' · '+m.phase:'') : 'Pause du programme';
        h+='<div class="cal-week '+(m?.deload?'easy':now>=start && now<=end?'current':'')+'">'+esc(title)+'</div>';
      }
      if(d===first) h+='<span></span>'.repeat(dayDiff(mondayOf(first),first));
    }
    const list=days[d] || [], warning=list.some(x=>x.warning);
    const enabled=move?d<=now && d!==calendarDate(move):list.length>0 || lateSessions(db,d,now).length>0;
    const desc=[frDate(d),...list.map(x=>calendarName(x.k)+(x.done?'':' en cours')),warning?'Date à vérifier':''].join(' ');
    h+=`<button class="cal-day" data-a="cal-day" data-v="${d}" aria-label="${esc(desc)}" ${enabled?'':'disabled'} ${now===d?'aria-current="date"':''} aria-pressed="${ui.calDay===d}">
      <span>${Number(d.slice(8))}${warning?'<b class="cal-alert">⚠</b>':''}</span>
      <span class="cal-marks">${list.slice(0,2).map(badge).join('')}${list.length>2?'<small>+'+(list.length-2)+'</small>':''}</span></button>`;
  }
  const legend=[...new Map(events.map(x=>[x.sid,x])).values()];
  h+='</div><div class="cal-key">'+legend.map(x=>'<span>'+badge({...x,done:true})+' '+esc(calendarName(x.k))+'</span>').join('')+'</div>';
  if(!events.length && !move && month<=now.slice(0,7)) h+='<p class="mut">Aucune séance enregistrée ce mois-ci.</p>';
  if(events.some(x=>!x.done)) h+='<p class="mut">Contour coloré · séance en cours</p>';
  if(events.some(x=>x.warning)) h+='<p class="cal-alert">⚠ Date à vérifier</p>';
  h+='</section>';
  if(!move && ui.calDay?.startsWith(month) && (days[ui.calDay] || lateSessions(db,ui.calDay,now).length)) h+='<section id="calSelection"><h2>'+esc(frDate(ui.calDay))+'</h2>'+(days[ui.calDay] || []).map(calendarDetail).join('')+viewLate(ui.calDay)+'</section>';
  return h;
}

function calendarClick(action,t) {
  const now=today(),month=ui.calMonth || now.slice(0,7);
  const k=t.dataset.k, day=t.dataset.v;
  if(action==='cal-day') {
    if(ui.calMove) return editSessionDate(ui.calMove,false,day);
    ui.calDay=ui.calDay===day?null:day;
  } else if(action==='cal-late') return lateDialog(t.dataset.sid,day);
  else if(action==='cal-late-del') {
    const old=db.logs[k];
    if(!old?.late || !confirm('Supprimer cette séance ajoutée après coup ? Cette action est définitive.')) return;
    delete db.logs[k];
    try { save(); } catch { db.logs[k]=old; return alert('Suppression impossible.'); }
    ui.dateMessage='Séance supprimée.'; return render();
  } else if(action==='cal-edit') return editHistory(k,t.dataset.ex,true);
  else if(action==='cal-move') ui.calMove=k;
  else if(action==='cal-cancel') {
    ui.calDay=calendarDate(db.logs[ui.calMove]); ui.calMonth=ui.calDay.slice(0,7); ui.calMove=null;
  } else {
    ui.calMonth=action==='cal-today'?now.slice(0,7):adjacentMonth(month,action==='cal-prev'?-1:1);
    ui.calDay=action==='cal-today'?now:null;
  }
  ui.dateMessage='';
  render();
  if (action==='cal-day' && ui.calDay) $('#calSelection')?.scrollIntoView({block:'start'});
  else window.scrollTo(0,0);
}

function dateReview() {
  const issues=sessionDateIssues(db.logs,today());
  if (!issues.length) return '';
  return `<details class="more" id="dateReview" ${ui.reviewDates?'open':''}><summary>Dates à vérifier · ${issues.length}</summary>
    <p class="mut">Le début et la date enregistrée diffèrent. Vérifie chaque séance avant de choisir sa date.</p>
    ${issues.map(({k,day})=>{
      const l=db.logs[k],name=calendarName(k);
      return `<div class="card"><b>${esc(name)}</b>${l.done?'':' · Non terminée'}
        <p>Début · ${esc(frDate(day))}<br>Enregistrée · ${isDate(l.date)?esc(frDate(l.date)):'inconnue'}</p>
        <button data-a="date-review" data-k="${esc(k)}" style="min-height:44px">Vérifier la date</button></div>`;
    }).join('')}</details>`;
}

function editSessionDate(k,review,destination) {
  const l=db.logs[k];
  if (!l) return;
  const day=sessionStartDay(l), date=isDate(l.date)?l.date:'';
  const dlg=document.createElement('dialog');
  dlg.className='hist-dialog';
  dlg.setAttribute('aria-labelledby','session-date-title');
  dlg.innerHTML=`<form><h2 id="session-date-title">Date de la séance</h2>
    <p><b>${esc(calendarName(k))}</b></p>
    <p>Enregistrée · ${date?esc(frDate(date)):day?esc(frDate(day)):'inconnue'}</p>
    ${destination?'<p class="mut">Jour sélectionné · '+esc(frDate(destination))+'</p>':''}
    ${day && day!==date && day<=today()?`<button type="button" data-start>Utiliser le début · ${esc(frDate(day))}</button>`:''}
    <p><label>Date à conserver<input type="date" required style="width:100%;min-height:44px" max="${today()}" value="${destination || date || day || ''}"></label></p>
    <p class="mut">Tous les exercices de cette séance prendront cette date. La semaine du programme, les séries et le statut restent inchangés.</p>
    <p role="alert"></p><div class="row"><button type="button" data-cancel>Annuler</button><button type="submit" class="primary">Confirmer</button></div></form>`;
  const field=dlg.querySelector('input'), start=dlg.querySelector('[data-start]'), error=dlg.querySelector('[role=alert]');
  if(start) start.onclick=()=>{field.value=day;};
  dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
  dlg.onclose=()=>dlg.remove();
  dlg.querySelector('form').onsubmit=ev=>{
    ev.preventDefault();
    const next=withSessionDate(l,field.value,today());
    if(!next) {error.textContent='Choisis une date valide, au plus tard aujourd’hui.';return;}
    db.logs[k]=next;
    try { save(); } catch {
      db.logs[k]=l;error.textContent='Enregistrement impossible. La date initiale est conservée.';return;
    }
    dlg.close();
    ui.reviewDates=review; ui.chartWk=null;
    ui.calMonth=next.date.slice(0,7); ui.calDay=next.date; ui.calMove=null;
    ui.dateMessage='Date confirmée · '+frDate(next.date);
    render();
    if(review || destination) $('#dateResult')?.scrollIntoView({block:'start'});
    else jumpToHistory(k);
  };
  document.body.appendChild(dlg); dlg.showModal();
}

function editHistory(k,id,calendar=false) {
  const log=db.logs[k];
  if (!log || (!calendar && !log.done)) return;
  const sets=doneSets(log.ex[id]);
  if(!sets.length) return;
  const session=log.recorded || P.sessions.find(s=>s.id===k.split('|')[1]);
  const exercise=session?.ex.find(x=>x.id===id) || exById(id) || db.oldEx[id];
  const hold=isHold(id), timed=hold || exercise?.unit==='s', jump=isJump(id), noLoad=jump || (timed && !hold);
  const date=calendarDate(log);
  const row={sets,date:date || k.slice(0,10),dated:!!date};
  const dlg = document.createElement('dialog');
  dlg.className = 'hist-dialog';
  dlg.setAttribute('aria-labelledby','hist-title');
  dlg.innerHTML = `<form><h2 id="hist-title">Corriger les séries</h2><b>${esc(exercise?.n || id)}</b><p class="mut">${esc(historyDate(row))}</p>
    ${row.sets.map((s,i)=>`<div class="hist-edit"><div class="row"><b>Série ${i+1}${s.stop?' · Arrêt':jump?'':' · RIR '+rirLabel(s)}</b>
    <button type="button" ${log.done?'':'hidden'} aria-label="Supprimer la série ${i+1}">Supprimer</button></div>
    <label>${timed?'Secondes':'Répétitions'}<input type="number" inputmode="numeric" min="${s.calibration?.mark??1}" ${timed?'max="600"':''} step="1" required value="${esc(s.reps)}"></label>
    <label ${noLoad?'hidden':''}>${isAid(id)?'Aide':'Charge'} (kg)<input type="number" inputmode="decimal" min="0" step="any" required value="${esc(noLoad?0:s.kg)}"></label></div>`).join('')}
    <p class="mut">${jump?'':'Le RIR reste inchangé. '}${sets.some(s=>s.calibration)?'Pour un étalonnage, le point d’arrêt reste fixe et la réserve observée suit le total corrigé. ':''} Les prochaines séances tiendront compte de tes corrections.</p>
    <p role="alert"></p><div class="row"><button class="ghost" type="button" data-cancel>Annuler</button><button class="primary" type="submit">Enregistrer</button></div></form>`;
  const lines = [...dlg.querySelectorAll('.hist-edit')], err = dlg.querySelector('[role=alert]');
  lines.forEach((line,i)=>{
    const btn = line.querySelector('button');
    btn.onclick = () => {
      const removed = line.classList.toggle('removed');
      line.querySelectorAll('input').forEach(el=>el.disabled=removed);
      btn.textContent = removed ? 'Rétablir' : 'Supprimer';
      btn.setAttribute('aria-label',btn.textContent+' la série '+(i+1));
    };
  });
  dlg.querySelector('[data-cancel]').onclick = ()=>dlg.close();
  dlg.onclose = ()=>dlg.remove();
  dlg.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const edits = lines.map(line=>{
      const [reps,kg] = line.querySelectorAll('input');
      return {remove:reps.disabled,reps:reps.valueAsNumber,kg:kg.valueAsNumber};
    });
    const next = correctedSets(log.ex[id],edits);
    if (!next) { err.textContent = 'Vérifie les répétitions et les charges.'; return; }
    if (JSON.stringify(next) === JSON.stringify(log.ex[id])) return dlg.close();
    const deleted = edits.filter(x=>x.remove).length;
    if (deleted && !confirm(deleted===edits.length ? 'Supprimer toutes les séries de cet exercice pour cette séance ? Les autres exercices seront conservés.' : `Confirmer la suppression de ${deleted} série(s) ?`)) return;
    const previous = db.logs[k];
    db.logs[k] = {...log,ex:{...log.ex,[id]:next},corrected:{...log.corrected,[id]:today()}};
    try { save(); } catch {
      db.logs[k] = previous;
      err.textContent = 'Enregistrement impossible. Les séries initiales sont conservées.'; return;
    }
    dlg.close(); render();
    if (calendar) $('#calSelection')?.scrollIntoView({block:'start'});
    else if (doneSets(next).length) jumpToHistory(k);
    else document.querySelector('[data-in="chart"]')?.scrollIntoView({block:'center'});
  };
  document.body.appendChild(dlg); dlg.showModal();
}

// Séries faites par muscle sur la période (en semaines), comparées au volume prévu par le programme
function muscleStats(period) {
  const cur = wk(), n = periodWeeks(period, db.logs, cur), from = addDays(cur, -7 * (n - 1));
  const sets = {}, direct = {};
  for (const [k, log] of Object.entries(db.logs)) {
    const key = k.split('|')[0];
    if (key < from || key > cur) continue;
    for (const [exId, arr] of Object.entries(log.ex)) {
      const done = doneSets(arr).length;
      const muscles=log.recorded?.ex.find(e=>e.id===exId)?.muscles || exMuscles(exId, db.oldEx);
      for (const [m,f] of Object.entries(muscles)) {
        sets[m]=(sets[m] || 0)+done*f;
        if (f===1) direct[m]=(direct[m] || 0)+done;
      }
    }
  }
  const plan = plannedWeekly(week(),prevFatigue(cur),s=>exsOf(s,{})), fills = {};
  for (const m in MUSCLES) fills[m] = plan[m] ? (sets[m] || 0) / n / plan[m] : 0;
  return { sets, direct, n, plan, fills };
}

function viewMuscleMap() {
  const p = ui.period || 4, st = muscleStats(p), sel = ui.muscle;
  const targets=Object.keys(st.plan).filter(m=>st.plan[m]>0);
  const met=targets.filter(m=>st.fills[m]>=1).length;
  let h = `<h2>Volume par muscle</h2><div class="chips">${[[4, 'Dernier mois'], [13, '3 derniers mois'], ['all', 'Saison']].map(([v, l]) => `<button class="${v === p ? 'on' : ''}" data-a="period" data-p="${v}">${l}</button>`).join('')}</div>`;
  h += `<div class="card"><b>${targets.length ? 'Volume atteint pour '+met+' groupes musculaires sur '+targets.length : 'Aucun volume prévu'}</b>
    <p class="mut">Moyenne sur ${st.n} semaine${st.n>1?'s':''}, semaine en cours comprise, comparée au programme de cette semaine. La carte montre les séries réalisées, pas la prise de muscle.</p><div style="display:flex;justify-content:space-around">${bodySvg(sex(), 'front', st.fills, sel, 140)}${bodySvg(sex(), 'back', st.fills, sel, 140)}</div>`;
  h += `<div class="mut" style="display:flex;justify-content:space-around;margin-top:4px"><span>Face</span><span>Dos</span></div>`;
  if (sel) {
    const per = (st.sets[sel] || 0) / st.n;
    h += `<div class="banner info" style="margin:10px 0 0"><b style="font-size:18px">${esc(MUSCLES[sel])}</b><br>${fmt(st.sets[sel] || 0)} séries sur ${st.n} semaine${st.n > 1 ? 's' : ''} · ${fmt(per)} par semaine (${st.plan[sel] ? `prévu ${fmt(st.plan[sel])}` : 'non prévu'})</div>`;
    const direct=st.direct[sel] || 0;
    h+='<p>Sur la période · '+fmt(direct)+' séries directes et '+fmt((st.sets[sel] || 0)-direct)+' séries indirectes pondérées.</p>';
  } else h += `<div class="mut" style="text-align:center;margin-top:6px">Touche un muscle pour le détail. Une barre pleine indique que le volume prévu est atteint.</div>`;
  h += `</div><details class="more" ${sel?'open':''}><summary>Séries réalisées / prévues par semaine</summary>`;
  for (const m of Object.keys(MUSCLES).filter(m => st.plan[m] || st.sets[m]).sort((a, b) => (st.plan[b] || 0) - (st.plan[a] || 0))) {
    const per = (st.sets[m] || 0) / st.n, plan = st.plan[m], pct = plan ? Math.min(100, Math.round(per / plan * 100)) : 0;
    h += `<button class="rowbtn musbtn" data-a="muscle" data-m="${m}" aria-pressed="${m === sel}"${m === sel ? ' style="color:var(--acc)"' : ''}><div class="row"><span>${esc(MUSCLES[m])}</span><span class="mut">${plan ? `${fmt(per)} / ${fmt(plan)} séries par sem.` : `${fmt(per)} séries par sem. · non prévu`}</span></div>${plan ? `<div class="bar" style="margin-top:4px"><div style="width:${pct}%"></div></div>` : ''}</button>`;
  }
  return h + `<div class="mut" style="margin-top:6px">Un muscle secondaire compte pour une demi-série (ex. triceps au développé).</div></details>`;
}

// Tendance d'un exercice dans le bilan : une alerte articulaire du bloc passe avant sa progression
const reportState = x => x.flagged ? 'protect' : x.state;

// Ligne d'exercice du bilan : sa meilleure série au début du bloc, puis la dernière. sub : séance, sous un titre qui dit déjà la tendance
function reportRow(x, sub='') {
  const state=reportState(x), set=s=>(loadLabel(s.kg)+' × '+s.reps).replaceAll(' ','\u00a0');
  const from=x.start && set(x.start), to=x.now && set(x.now);
  const text=[sub || (state==='up'?'':TREND_NAMES[state]),to && (from===to?to:from+' → '+to),x.ease && x.ease+' décharge'+(x.ease>1?'s':'')].filter(Boolean).join(' · ');
  return `<button class="row rowbtn ssline" data-a="report-ex" data-ex="${esc(x.id)}">${trendSign(state)}<span style="flex:1">${esc(x.name)}${state==='up'?'<span class="sr"> · Progression</span>':''}
    <span class="mut" style="display:block">${esc(text)}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
}

function viewRecommendations(report) {
  if (!report.recommendations.length) return '';
  const find=i=>report.exercises.find(x=>x.sid===i.sid && x.id===i.id);
  return '<h2>À surveiller</h2>'+report.recommendations.map(a=>`<div class="card"><b>${esc(a.title)}</b><p class="mut">${esc(a.text)}</p>
    ${a.items.map(i=>reportRow(find(i),i.session)).join('')}</div>`).join('');
}

function adaptLabel(choice,m) {
  if (choice.kind==='ease') return 'Reprise S'+m.from+' · une série en moins par exercice (minimum une), sans bonus ni hausse de charge, RIR 2 minimum hors semaine allégée.';
  if (choice.kind==='force') return 'Force · alterne 4–6 et '+m.bigR.join('–')+' répétitions chaque semaine sur les mouvements principaux, sauf ceux à réserve imposée.';
  const e=P.sessions.flatMap(s=>s.ex).find(x=>x.id===choice.id);
  return 'Hypertrophie · '+(MUSCLES[e && mainMuscle(e)] || 'muscle prioritaire')+' · '+(e?.n || choice.id)+' · +1 série par semaine de travail si moins de deux signaux.';
}

function viewAdaptation(r) {
  const plan=blockOptions(db,r,today());
  if (!plan) return '';
  const m=mesoOf(plan.from);
  let h='<div class="card"><h2>'+esc(m.name)+' · S'+m.from+'–'+m.to+'</h2><p>Début le '+esc(frDate(plan.start))+'</p>';
  if (plan.applied) return h+'<p>Choix enregistré · '+esc(adaptLabel(plan.applied,m))+'</p><button class="ghost" data-a="adapt-reset">Rétablir le bloc initial</button></div>';
  const early=earlyRestart(db,today());
  if (early && early.from===plan.from) h+='<p>La semaine actuelle est déjà allégée. Reprendre le '+esc(frDate(early.start))+' au lieu du '+esc(frDate(early.original))+' prolonge le prochain bloc d’une semaine. Les dates suivantes restent fixes.</p><button class="ghost" data-a="adapt-early">Regrouper les deux semaines allégées</button>';
  h+='<p>'+esc(plan.reason)+'</p>';
  return h+plan.choices.map((c,i)=>'<button class="ghost" style="width:100%;margin-top:8px;white-space:normal;min-height:44px" data-a="adapt-choose" data-index="'+i+'">'+esc(adaptLabel(c,m))+'</button>').join('')+'</div>';
}

function changeBlock(action,t) {
  const r=cycleReport(db,ui.blockFrom,today()), plan=blockOptions(db,r,today());
  if (!plan) return render();
  const p=structuredClone(baseProgram()), m=p.mesos.find(x=>x.from===plan.from);
  let question;
  if (action==='adapt-early') {
    const early=earlyRestart(db,today());
    if (!early || early.from!==m.from) return render();
    question='Commencer '+m.name+' le '+frDate(early.start)+' au lieu du '+frDate(early.original)+' ? La semaine allégée prévue sera remplacée par une semaine de travail.';
    p.mesos=p.mesos.filter(x=>x.from!==m.from-1);
    m.from--;
    if(m.weekly) m.weekly.unshift([...m.weekly[0]]);
  } else if (action==='adapt-reset' && plan.applied) {
    delete m.adapt;
    question='Rétablir les objectifs initiaux pour '+m.name+' ?';
  } else {
    const choice=plan.choices[Number(t.dataset.index)];
    if (!choice) return render();
    m.adapt=choice;
    question='Appliquer à partir du '+frDate(plan.start)+' ?\n'+adaptLabel(choice,m);
  }
  const errors=validateProgram(p,true);
  if (errors.length) return alert(errors.join('\n'));
  if (!confirm(question)) return;
  const previous=db.program;
  db.program=p;
  try { save(); } catch { db.program=previous; return alert('Enregistrement impossible. Programme conservé.'); }
  applyProgram();
  render();
}

function viewCycleReport() {
  const r=cycleReport(db,ui.blockFrom,today()), b=r.block, all=r.exercises;
  const list=cycleBlocks().filter(x=>x.from<=week());
  const select=list.map(x=>`<option value="${x.from}" ${x.from===b.from?'selected':''}>S${x.from}–${x.to} · ${esc(x.name)}</option>`).join('');
  const metric=(label,v)=>'<div class="row" style="padding:6px 0"><span>'+label+'</span><b>'+v+'</b></div>';
  const count=Object.keys(TREND_NAMES).map(k=>[k,all.filter(x=>reportState(x)===k).length]).filter(([,n])=>n);
  const up=all.filter(x=>reportState(x)==='up').length;
  const sessions=new Map();
  for (const x of all) sessions.set(x.sid,[...(sessions.get(x.sid) || []),x]);
  return `<div class="report"><button class="ghost" data-a="report-close">‹ Progrès</button><h1>Bilan</h1>
    ${list.length>1?`<div class="pe-panel" style="margin-bottom:10px"><label>Étape à consulter<select id="cycleBlock">${select}</select></label></div>`:''}
    <div class="card"><h2 style="margin:0 0 4px">${esc(b.name)} · S${b.from} à S${b.to}</h2>
    <div class="mut">${esc(blockDates(b,programCalendar(db.shifts)))} · ${r.closed?'terminé':today()<P.start?'à venir':'en cours'}</div>
    ${metric('Séances',r.sessions+' / '+r.planned)}<div class="bar"><div style="width:${r.planned?Math.min(100,Math.round(r.sessions/r.planned*100)):0}%"></div></div>
    ${all.some(x=>reportState(x)!=='none')?`<div style="margin-top:18px"><b>${up?`${up} exercice${up>1?'s':''} sur ${all.length} progresse${up>1?'nt':''}`:'Aucun exercice en progression pour le moment'}</b>
      <div class="mut">${up?'Plus de charge ou de répétitions que la fois d’avant.':'Le détail est dans tes séances, plus bas.'}</div></div>
      <div class="bar split" aria-hidden="true">${count.map(([k,n])=>`<div class="t-${k}" style="flex:${n}"></div>`).join('')}</div>
      <div class="legend">${count.map(([k,n])=>`<span class="trend t-${k}">${trendSign(k)}${n} ${TREND_NAMES[k]}</span>`).join('')}</div>`
      :'<p class="mut">Il faut au moins deux séances comparables pour évaluer un exercice.</p>'}</div>
    ${viewRecommendations(r)}
    ${viewAdaptation(r)}
    ${all.length?'<h2>Tes séances</h2>':''}${[...sessions].map(([sid,exs])=>`<details class="card"><summary><span>${esc(P.sessions.find(s=>s.id===sid)?.name || exs[0].session)}</span>
      <span class="trend t-up">${exs.filter(x=>reportState(x)==='up').length} sur ${exs.length} ${trendSign('up')}<span class="sr">en progression</span></span></summary>${exs.map(x=>reportRow(x)).join('')}</details>`).join('')}
    <h2>En plus</h2>
    <details class="card"><summary><span>Volume, fatigue et articulations</span></summary>
    ${metric('Séances allégées',r.light)}${metric('Séries de travail',r.sets)}${metric('Volume soulevé',fmt(r.volume)+' kg')}
    ${P.daily || r.daily?metric('Protocole validé',r.daily+' / '+r.days+' jours'):''}
    ${metric('Bilans articulaires',r.checks)}${r.checks?metric('Gênes · douleurs',r.orange+' · '+r.red):''}
    ${r.fatigue.length?'<p>Signaux de fatigue · '+r.fatigue.map(x=>'S'+x.week+' ('+x.count+')').join(' · ')+'</p>':''}
    </details>
    <details class="card"><summary><span>Comment lire ce bilan ?</span></summary>
    <p>Le bilan porte sur une étape de ton programme (un ${lex('meso','mésocycle')}), semaine allégée comprise. Il se met à jour après chaque séance terminée.</p>
    <p><b>Séances</b> · Le total prévu inclut toute la semaine dès le lundi. Une séance déplacée reste dans sa semaine de programme. ${r.estimated?'Si le nombre prévu manque, on utilise le programme actuel.':''}</p>
    <p><b>Charges</b> · Ta meilleure série au début de l’étape, puis à ta dernière séance comparable. ${lex('pdc','PDC')} : poids du corps. Un exercice fait dans deux séances compte deux fois.</p>
    <p><b>Pastilles</b> · Elles comparent tes dernières séances, hors semaines allégées.</p>
    ${[['up','plus de charge ou de répétitions que la fois d’avant.'],['build','un gain à confirmer à la prochaine séance.'],['steady','pas de changement net, garde ton objectif.'],['plateau','trois séances sans hausse.'],['down','deux baisses de suite.'],['protect','gêne ou douleur signalée pendant l’étape.'],['none','pas assez de séances comparables.']]
      .map(([k,t])=>`<div style="padding:4px 0"><span class="trend t-${k}">${trendSign(k)}${TREND_NAMES[k]}</span><span class="mut">${t}</span></div>`).join('')}
    </details>
    <button class="ghost" style="width:100%;min-height:44px" data-a="report-export">Exporter le bilan JSON</button></div>`;
}

function viewStats() {
  if(ui.report) return viewCycleReport();
  if(ui.fiche) return viewFiche();
  const page=ui.statsPage || 'calendar';
  const tabs=[['calendar','Calendrier'],['ex','Exercices'],['map','Muscles'],['body','Suivi']];
  let h=`<h1>Progrès</h1><div class="progress-nav">${tabs.map(([id,label])=>`<button data-a="stats-page" data-v="${id}" aria-pressed="${page===id}">${label}</button>`).join('')}</div>
    ${ui.dateMessage?'<p role="status" id="dateResult">'+esc(ui.dateMessage)+'</p>':''}`;
  if(page==='calendar') {
    const b=cycleBlocks().find(x=>x.from<=week() && x.to>=week());
    return h+`<button class="cal-shortcut" data-a="report-open"><span>Bilan · ${esc(b.name)}<br><small>${esc(blockDates(b,programCalendar(db.shifts)))} · séances et progression</small></span> ›</button>`+viewCalendar()+dateReview();
  }
  if(page==='map') return h+viewMuscleMap();
  return h+(page==='body'?viewTracking():viewExerciseStats());
}

// Part des séries à RIR 0 sur les 4 dernières semaines. Information seule : aucun objectif ne change
function viewFailShare() {
  const timed = id => isHold(id) || isJump(id) || (exById(id) || Object.values(db.logs).flatMap(l => l.recorded?.ex || []).find(e => e.id === id))?.unit === 's';
  const weeks = [0, 7, 14, 21].map(d => addDays(wk(), -d)).map(key => ({ key, ...failShare(db.logs, key, timed) })).filter(x => x.n);
  if (!weeks.length) return '';
  return `<details class="more"><summary>Séries à l’échec</summary><p class="mut">Part des séries notées RIR 0. Repère : ${FAIL_LIM.max} % au plus par semaine.</p>${weeks.map(x => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><span>Semaine du ${dayMonth(x.key)}<span class="mut" style="display:block">RIR noté sur ${x.noted} séries sur ${x.n}</span></span><b>${x.pct === null ? 'Pas assez de RIR' : x.pct + ' %' + (x.pct > FAIL_LIM.max ? ' · au-dessus' : '')}</b></div>`).join('')}${weeks.some(x => x.pct === null) ? `<p class="mut">Il faut le RIR de ${Math.round(100 * FAIL_LIM.noted)} % des séries pour afficher un résultat.</p>` : ''}</details>`;
}

// Records (choix de l'utilisateur, 30/12/2026) : dans Progrès seulement, jamais en séance
function viewRecords(rows) {
  const r = exRecords(rows), on = x => x.dated ? 'le ' + dayMonth(x.date) : 'semaine du ' + dayMonth(x.date), rep = n => `${n} rép.`;
  if (!r) return '';
  const aid = isAid(rows[0].id), lines = aid ? [['Aide la plus basse', aidName(r.kg), r.first], ['Meilleures reps avec cette aide', rep(r.reps), r.best]] : r.kg > 0 ? [['Charge la plus lourde', loadLabel(r.kg), r.first], ['Meilleures reps à cette charge', rep(r.reps), r.best]] : [[isJump(rows[0].id) ? 'Meilleures reps' : 'Meilleures reps au poids du corps', rep(r.reps), r.best]];
  return `<div class="recs">${lines.map(([l, v, row]) => `<div class="row"><span>${l}<span class="mut" style="display:block">${on(row)}</span></span><b>${v}</b></div>`).join('')}</div>`;
}

// ---------- Fiches d'exercice ----------
// Catalogue, puis exercices du programme qui n'y sont pas (personnels, programme importé)
function ficheList() {
  const items = new Map(CATALOGUE.map(c => [c.id, c]));
  for (const s of baseProgram().sessions) for (const e of s.ex) if (!items.has(e.id)) items.set(e.id, e);
  return [...items.values()].sort((a, b) => a.n.localeCompare(b.n, 'fr'));
}
function ficheResults() {
  const { q, m } = ui.fiche, words = normName(q).split(/\s+/).filter(Boolean);
  return ficheList().filter(e => (!m || e.muscles?.[m]) && words.every(x => normName(e.n).includes(x))).map(e => `<button class="card pe-ses" data-a="fiche-show" data-ex="${esc(e.id)}"><span>${esc(e.n)}</span><span class="mut">${esc(MUSCLES[mainMuscle({ muscles: e.muscles || {} })] || '')}\u00a0›</span></button>`).join('') || '<p class="mut">Aucun exercice trouvé.</p>';
}
function viewFiche() {
  const f = ui.fiche, back = (a, label) => `<button class="ghost" style="min-height:44px" data-a="${a}">‹ ${label}</button>`;
  const e = f.id && ficheList().find(x => x.id === f.id);
  if (!e) return `${back('fiche-close', 'Progrès')}<h1>Exercices</h1><div class="pe-panel"><input id="ficheQuery" type="search" placeholder="Rechercher un exercice" aria-label="Rechercher un exercice" value="${esc(f.q)}"><select id="ficheMuscle" aria-label="Muscle" style="margin:8px 0 12px"><option value="">Tous les muscles</option>${Object.entries(MUSCLES).filter(([m]) => ficheList().some(x => x.muscles?.[m])).map(([m, l]) => `<option value="${m}"${m === f.m ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div><div id="ficheRes">${ficheResults()}</div>`;
  const c = CATALOGUE.find(x => x.id === e.id), tags = profTags(), muscles = e.muscles || exMuscles(e.id), w = week();
  const cues = c ? [c.cue, ...Object.entries(c.conditionalCues || {}).filter(([t]) => tags.includes(t)).map(([, v]) => v)].filter(Boolean) : [e.note].filter(Boolean);
  const used = baseProgram().sessions.flatMap(s => s.ex.filter(x => x.id === e.id).map(x => `${s.name} · ${plannedSets(wk(), x)} x ${rangeTxt(rangeFor(w, x))}${x.unit === 's' ? ' s' : ''}`));
  const swaps = c && variantsFor(c.id, [], { equipment: db.profile.equipment, refused: db.profile.refused || [], tags }, w, LIBRARY) || [], rows = performanceRows(db.logs, e.id), jump = isJump(e.id);
  let h = `${f.direct ? back('fiche-close', 'Progrès') : back('fiche-back', 'Exercices')}<h1>${esc(e.n)}</h1><div class="card"><div class="row"><div style="display:flex;gap:4px">${bodySvg(sex(), 'front', muscles, null, 70)}${bodySvg(sex(), 'back', muscles, null, 70)}</div><div style="flex:1"><div class="mut">Muscles travaillés</div>${Object.entries(muscles).sort((a, b) => b[1] - a[1]).map(([m, k]) => `<div${k < 1 ? ' class="mut"' : ''}>${esc(MUSCLES[m])}${k < 1 ? ' (secondaire)' : ''}</div>`).join('')}</div></div>`;
  if (c) h += `<div style="margin-top:10px">${(c.equipment || []).map(a => `<span class="tag">${esc(a.map(q => EQUIPMENT[q] || q).join(' + '))}</span>`).join('')}${c.rest ? `<span class="tag">Repos ${mmss(c.rest)}</span>` : ''}${c.tempo ? `<span class="tag">Tempo ${esc(c.tempo)}</span>` : ''}</div>`;
  h += `</div><h2>Consigne</h2><div class="card">${cues.length ? cues.map(t => `<div>${esc(t)}</div>`).join('') : '<span class="mut">Aucune consigne pour cet exercice.</span>'}</div>`;
  h += `<h2>Dans ton programme</h2><div class="card">${used.length ? used.map(t => `<div>${esc(t)}</div>`).join('') : '<span class="mut">Pas dans ton programme actuel.</span>'}</div>`;
  if (c) h += `<h2>Remplaçants</h2>${swaps.length ? swaps.map(x => `<button class="card pe-ses" data-a="fiche-show" data-ex="${esc(x.id)}"><span>${esc(x.n)}</span><span class="mut">›</span></button>`).join('') : '<div class="card mut">Aucun remplaçant avec ton matériel et ton profil.</div>'}`;
  h += `<h2>Historique</h2><div class="card">${rows.length ? `<div>${rows.length} séance${rows.length > 1 ? 's' : ''} · dernière ${rows[0].dated ? 'le ' : 'semaine du '}${dayMonth(rows[0].date)}</div><div class="mut">${rows[0].sets.map(s => esc(jump ? s.reps + ' rép.' : `${s.reps} × ${loadLabel(s.kg, e.id)}`)).join(' · ')}</div>${viewRecords(rows)}<button style="width:100%;min-height:44px;margin-top:10px" data-a="report-ex" data-ex="${esc(e.id)}">Voir la progression ›</button>` : `<span class="mut">${e.unit === 's' ? 'Exercice en durée : ses séances se lisent dans le calendrier.' : 'Aucune séance terminée avec cet exercice.'}</span>`}</div>`;
  return h;
}

function viewExerciseStats() {
  // Exercices en durée : pas de courbe de charge
  const opts = P.sessions.flatMap(s => s.ex).filter((e, i, a) => !e.unit && a.findIndex(x => x.id === e.id) === i);
  // Exercices sortis du programme ayant une courbe (nom inconnu si leur programme a été remplacé avant l'ajout de oldEx)
  const olds = [...new Set(Object.values(db.logs).flatMap(l => Object.keys(l.ex)))].filter(id => !exById(id) && performanceRows(db.logs,id).length).map(id => ({ id, n: (db.oldEx[id] || {}).n || id }));
  const option = e => `<option value="${e.id}" ${e.id === ui.chartEx ? 'selected' : ''}>${esc(e.n)}</option>`;
  const scope=olds.length ? ui.chartScope || 'all' : 'all';
  const visible=scope==='old'?[]:opts, archived=scope==='active'?[]:olds;
  if (![...visible,...archived].some(e=>e.id===ui.chartEx)) ui.chartEx = (P.keyLifts || []).find(id=>visible.some(e=>e.id===id)) || visible[0]?.id || archived[0]?.id;
  const filters=olds.length ? `<div class="pe-tools">${[['all','Tous'],['active','Actuels'],['old','Archivés']].map(([k,label])=>`<button data-a="chart-scope" data-v="${k}" aria-pressed="${scope===k}" class="${scope===k?'primary':'ghost'}">${label}</button>`).join('')}</div>` : '';
  const rows = performanceRows(db.logs,ui.chartEx);
  let h = `<button style="width:100%;min-height:44px;margin-bottom:10px" data-a="fiche-open">Toutes les fiches d'exercice ›</button><div class="card">${filters}<select aria-label="Exercice" data-in="chart" style="width:100%;font:inherit;color:var(--txt);background:var(--bg);border:1px solid var(--field);border-radius:8px;padding:8px">${visible.map(option).join('')}${archived.length ? `<optgroup label="Anciens exercices">${archived.map(option).join('')}</optgroup>` : ''}</select>`;
  h += `<button class="ghost" style="width:100%;min-height:44px;margin-top:8px" data-a="fiche-open" data-ex="${esc(ui.chartEx || '')}">Voir la fiche de l'exercice ›</button>${viewRecords(rows)}`;
  const latest = rows[0], session = latest && P.sessions.find(s=>s.id===latest.sid);
  const active = session && exsOf(session,db.logs[latest.k]).find(e=>e.id===ui.chartEx);
  if (active) {
    const trend = trendFor(active,session.id);
    h += `<details class="more"><summary>${trendBadge(trend)}</summary>${esc(trend.reason)}</details>`;
  }
  if (active && active.unit !== 's' && !active.jump) h += tierBar(hintFor(active, session.id, sessionDone(wk(), session.id) ? addDays(wk(), 7) : wk()).move?.tier);
  h += (rows.length ? performanceChart(rows) : '<p class="mut">Aucune séance terminée pour cet exercice.</p>')+'</div>';
  if (rows.length) {
    h += '<h2>Historique des séances</h2>'+rows.map((r,i)=>performanceCard(r,rows[i+1])).join('');
    h += '<details class="more"><summary>Analyse et recommandations</summary><p class="mut">Les conseils enregistrés restent ceux du jour de la séance, même après correction.</p>'+decisionJournal(ui.chartEx)+'</details>';
  }
  h += '<details class="more"><summary>Tendances de tous les exercices</summary>'+trendSummary()+'</details>';
  h += viewFailShare();
  if ((P.keyLifts || []).length) h += `<h2>Objectifs de charge (+7 à 10 %)</h2><div class="card">`;
  for (const id of (P.keyLifts || []).filter(exById)) {
    const d = bestByWeek(id), k = Object.keys(d).sort();
    const ref = k.length ? d[k[0]] : 0, cur = k.length ? d[k[k.length - 1]] : 0, target = ref * 1.1;
    const pct = ref ? Math.max(0, Math.min(100, (cur - ref) / (target - ref) * 100)) : 0;
    h += `<div style="padding:6px 0"><div class="row"><span>${esc(exById(id).n)}</span><span class="mut">${ref ? `${fmt(ref)} → ${fmt(ref * 1.07)}-${fmt(target)} kg` : 'à mesurer'}</span></div><div class="bar" style="margin-top:5px"><div style="width:${pct}%"></div></div></div>`;
  }
  if ((P.keyLifts || []).length) h += `<div class="mut" style="margin-top:6px">Référence = ta première semaine enregistrée.${P.generated ? '' : ' En sèche, l\'objectif est de garder au moins 95 % de tes meilleures charges.'}</div></div>`;

  return h;
}

// ---------- Corps ----------
const BODY = { poids: ['Poids', 'kg'], taille: ['Taille', 'cm'], poitrine: ['Poitrine', 'cm'], hanches: ['Hanches', 'cm'], cuisse: ['Cuisse', 'cm'], bras: ['Bras', 'cm'], cou: ['Cou', 'cm'], gras: ['Masse grasse', '%'] };
const BODY_PERIODS = { m1: ['1 mois', 30], m3: ['3 mois', 91], all: ['Tout', Infinity] };
const BW = 315, BH = 150, BR = 44, BT = 12, BB = 22;  // dessin de la courbe : largeur, hauteur, marges droite, haute, basse
const bodyNum = v => ui.body.k === 'gras' ? String(Math.round(v)) : v.toFixed(1).replace('.', ',');  // masse grasse : estimation, sans décimale
// Formats préparés une fois : la liste des saisies peut compter des centaines de dates
const DAY_FMT = [{}, { year: 'numeric' }].map(y => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', ...y }));
const dayMonth = d => DAY_FMT[+(+d.slice(0, 4) !== new Date().getFullYear())].format(new Date(d + 'T12:00:00')).replace(/^1 /, '1er ');
// rows : mesures de la période ; line : points de la courbe (moyenne sur 7 jours pour le poids)
function bodyData() {
  const { k, per } = ui.body, all = bodyRows(db.mesures, k, db.profile), line = k === 'poids' ? weekMeans(all) : all;
  const i = all.findIndex(r => dayDiff(r.date, today()) < BODY_PERIODS[per][1]);
  const rows = i < 0 ? [] : all.slice(i), last = rows[rows.length - 1]?.date, g = k === 'poids' && last && db.bodyGoal;
  // Poids cible : le dessin dépasse la dernière pesée (moitié de la période, 14 jours au moins, jamais après la date visée) pour montrer où va la ligne
  const ahead = g && addDays(last, Math.max(14, Math.round(dayDiff(rows[0].date, last) / 2))), to = g && g.date > last ? (g.date < ahead ? g.date : ahead) : last;
  const from = g && (g.from.date > rows[0].date ? g.from.date : rows[0].date), until = g && (g.date < to ? g.date : to);
  const plan = g && until > from ? [from, until].map(date => ({ date, v: goalAt(g, date) })) : [];
  return { all, rows, line: i < 0 ? [] : line.slice(i), to, plan };
}
const bodyX = (rows, d, to) => 5 + (BW - 5 - BR) * dayDiff(rows[0].date, d) / (dayDiff(rows[0].date, to) || 1);
function bodyScale(rows, line, plan) {
  const v = [...rows, ...line, ...plan].map(r => r.v);
  let lo = Math.floor(Math.min(...v) * 2) / 2, hi = Math.ceil(Math.max(...v) * 2) / 2;
  if (hi - lo < 1) { lo -= .5; hi += .5; }
  return { lo, hi, Y: x => BT + (BH - BT - BB) * (1 - (x - lo) / (hi - lo)) };
}
function bodyChart(rows, line, to, plan) {
  const { lo, hi, Y } = bodyScale(rows, line, plan), X = d => bodyX(rows, d, to).toFixed(1), end = line[line.length - 1], kg = ui.body.k === 'poids', u = BODY[ui.body.k][1], R = BW - BR;
  let g = [lo, (lo + hi) / 2, hi].map(v => `<line x1="5" x2="${R + 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2e323c"/>${Math.abs(Y(v) - Y(end.v)) < 13 ? '' : `<text x="${R + 12}" y="${Y(v) + 4}">${v.toFixed(1).replace('.', ',')}</text>`}`).join('');
  g += `<text x="5" y="${BH - 5}">${dayMonth(rows[0].date)}</text><text x="${R}" y="${BH - 5}" text-anchor="end">${dayMonth(to)}</text>`;
  if (plan.length) g += `<polyline points="${plan.map(r => X(r.date) + ',' + Y(r.v).toFixed(1)).join(' ')}" fill="none" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="5 5"/>`;
  if (kg) g += rows.map(r => `<circle cx="${X(r.date)}" cy="${Y(r.v).toFixed(1)}" r="${rows.length > 60 ? 2 : 3}" fill="#9ca3af" opacity=".75"/>`).join('');
  g += `<polyline points="${line.map(r => X(r.date) + ',' + Y(r.v).toFixed(1)).join(' ')}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  g += (kg || line.length > 30 ? [end] : line).map(r => `<circle cx="${X(r.date)}" cy="${Y(r.v).toFixed(1)}" r="5" fill="#f59e0b" stroke="#1c1e24" stroke-width="2"/>`).join('');
  g += `<text class="end" x="${R + 10}" y="${Y(end.v) + 5}">${bodyNum(end.v)}</text><circle id="bodySel" r="8" fill="none" stroke="#f3f4f6" stroke-width="1.5" visibility="hidden"/>`;
  return `<svg class="bodychart" data-a="body-pt" viewBox="0 0 ${BW} ${BH}" role="img" aria-label="${BODY[ui.body.k][0]}, de ${bodyNum(line[0].v)} à ${bodyNum(end.v)} ${u}, du ${dayMonth(rows[0].date)} au ${dayMonth(end.date)}">${g}</svg>
    <div class="mut" id="bodyRead" aria-live="polite">${kg ? 'Trait : moyenne sur 7 jours. Points : tes pesées.' + (plan.length ? ' Pointillé : ligne vers ton poids cible.' : '') : 'Touche un point pour lire la mesure.'}</div>`;
}
// Poids cible (choix de l'utilisateur, 30/12/2026) : rythme et écart, un calcul sans conseil. all : toutes les pesées
function viewBodyGoal(all) {
  const g = db.bodyGoal, btn = `<button class="ghost" style="width:100%;min-height:44px;margin-top:8px" data-a="body-goal">${g ? 'Modifier le poids cible' : '+ Poids cible'}</button>`;
  if (!g) return btn;
  const now = weekMeans(all).pop(), { gap, pace } = goalGap(g, now.v, now.date), n = v => Math.abs(v).toFixed(1).replace('.', ','), signed = v => n(v) === '0,0' ? '0' : (v > 0 ? '+' : '−') + n(v);
  return `<div class="banner info" style="margin:12px 0 0"><b>${n(g.poids)} kg le ${dayMonth(g.date)}</b><br>${pace === null ? 'Date passée.' : `${signed(pace)} kg par semaine d'ici là.`} ${n(gap) === '0,0' ? 'Tu es sur la ligne prévue.' : `Écart avec la ligne prévue : ${signed(gap)} kg.`}</div>${btn}`;
}
function goalDialog() {
  const g = db.bodyGoal, now = weekMeans(bodyRows(db.mesures, 'poids')).pop();
  const dlg = bodyDialog('Poids cible', `Départ de la ligne : ton poids moyen actuel, ${now.v.toFixed(1).replace('.', ',')} kg.`,
    `<div class="grid2" style="margin-top:12px"><label class="mut">Poids visé (kg)<input type="number" inputmode="decimal" step="0.1" name="poids" value="${g?.poids ?? ''}"></label><label class="mut">Date visée<input type="date" name="date" min="${addDays(today(), 1)}" value="${g?.date ?? ''}"></label></div>`);
  const store = next => {
    const old = db.bodyGoal;
    if (next) db.bodyGoal = next; else delete db.bodyGoal;
    try { save(); } catch { if (old) db.bodyGoal = old; else delete db.bodyGoal; dlg.querySelector('[role=alert]').textContent = 'Enregistrement impossible. Rien n\'a changé.'; return; }
    dlg.close(); renderBody();
  };
  if (g) {
    const del = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost', textContent: 'Retirer le poids cible' });
    del.style.color = 'var(--danger)'; del.onclick = () => store(null);
    dlg.querySelector('form').append(del);
  }
  dlg.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const { poids, date } = ev.target.elements, next = date.value > today() ? cleanBodyGoal({ poids: +poids.value, date: date.value, from: { date: now.date, poids: Math.round(now.v * 10) / 10 } }) : null;
    if (!next) { dlg.querySelector('[role=alert]').textContent = 'Indique un poids entre 30 et 300 kg et une date à venir.'; return; }
    store(next);
  };
}
function viewBody() {
  const { k, per } = ui.body, [name, u] = BODY[k], kg = k === 'poids', { all, rows, line, to, plan } = bodyData(), end = line[line.length - 1];
  const chips = (list, on, a, cls) => `<div class="chips ${cls}">${list.map(([v, l]) => `<button class="${v === on ? 'on' : ''}" data-a="${a}" data-v="${v}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>`;
  let h = `<h2>Corps</h2>${chips(Object.entries(BODY).map(([v, [l]]) => [v, l]), k, 'body-k', 'bodyk')}<div class="card">`;
  if (!all.length) h += `<div class="mut" style="margin-bottom:12px">${k === 'gras' ? `Pour l'estimer, note le même jour ta taille${sex() === 'f' ? ', tes hanches' : ''} et ton cou.` : 'Aucune mesure pour l\'instant.'}</div>`;
  else {
    const last = all[all.length - 1].date, recent = dayDiff(last, today()) < 7;
    if (end) {
      const d = bodyNum(Math.abs(end.v - line[0].v)), change = /[1-9]/.test(d) ? (end.v > line[0].v ? '+' : '−') + d + ' ' + u : 'Stable', days = dayDiff(line[0].date, end.date), pace = kg && days >= 7 ? (end.v - line[0].v) / days * 7 : 0, slow = bodyNum(Math.abs(pace));
      h += `<div class="mut">${kg ? `Poids moyen · ${recent ? '7 derniers jours' : '7 jours jusqu\'au ' + dayMonth(last)}` : `${name} · ${dayMonth(last)}`}</div><div class="bodyval">${k === 'gras' ? '~' : ''}${bodyNum(end.v)} <small>${u}</small></div>`;
      h += `<div style="margin-top:4px">${rows.length < 2 ? '<span class="mut">Première mesure : la courbe commence à la prochaine.</span>' : `${change} depuis le ${dayMonth(line[0].date)}${/[1-9]/.test(slow) ? `<span class="mut"> · ${pace > 0 ? '+' : '−'}${slow} kg par semaine</span>` : ''}`}</div>`;
    } else h += `<div class="mut">Aucune mesure sur cette période. Dernière : ${dayMonth(last)}.</div>`;
    if (all.length > 1) h += chips(Object.entries(BODY_PERIODS).map(([v, [l]]) => [v, l]), per, 'body-per', '');
    if (rows.length > 1) h += bodyChart(rows, line, to, plan);
    if (kg) h += viewBodyGoal(all);
  }
  h += `<div class="grid2" style="margin-top:12px"><button class="primary" data-a="body-weigh">+ Mon poids</button><button data-a="body-add">+ Mes mesures</button></div></div>`;
  if (db.mesures.length) h += `<details class="card fold"><summary><span>Toutes mes saisies</span><span class="mut">${db.mesures.length}</span><span class="chev" aria-hidden="true">›</span></summary>${db.mesures.map((m, i) => `<div class="row foldrow"><div>${esc(dayMonth(m.date))}<div class="mut">${MESURES.filter(x => m[x]).map(x => `${x === 'poids' ? '' : BODY[x][0].toLowerCase() + ' '}${fmt(m[x])} ${BODY[x][1]}`).join(' · ')}</div></div><button class="ghost" data-a="body-edit" data-i="${i}" aria-label="Modifier la saisie du ${esc(dayMonth(m.date))}">Modifier</button></div>`).reverse().join('')}</details>`;
  return `<section id="corps">${h}<div class="mut">Photos : range-les dans un album dédié de ton téléphone (face, profil, dos), elles ne sont pas stockées dans l'appli.</div></section>`;
}
// Redessine le corps seul : un bilan de fatigue coché mais pas encore enregistré n'est pas effacé
function renderBody() {
  const old = $('#corps'), open = !!old.querySelector('.fold')?.open, x = old.querySelector('.bodyk').scrollLeft;
  old.outerHTML = viewBody();
  if (open && $('#corps .fold')) $('#corps .fold').open = true;
  // Même défilement, sauf si la mesure choisie n'est plus visible
  const c = $('#corps .bodyk'), on = c.querySelector('.on'), left = on.offsetLeft - c.offsetLeft;
  c.scrollLeft = Math.min(Math.max(x, left + on.offsetWidth - c.clientWidth), left);
  keepFocus();
}
// Point le plus proche du doigt : date, valeur et moyenne
function readBody(svg, clientX) {
  const { rows, line, to, plan } = bodyData(), box = svg.getBoundingClientRect(), x = (clientX - box.left) * BW / box.width, u = BODY[ui.body.k][1];
  const i = rows.reduce((b, r, n) => Math.abs(bodyX(rows, r.date, to) - x) < Math.abs(bodyX(rows, rows[b].date, to) - x) ? n : b, 0), sel = $('#bodySel');
  sel.setAttribute('cx', bodyX(rows, rows[i].date, to)); sel.setAttribute('cy', bodyScale(rows, line, plan).Y(rows[i].v)); sel.setAttribute('visibility', 'visible');
  $('#bodyRead').textContent = `${dayMonth(rows[i].date)} : ${bodyNum(rows[i].v)} ${u}${ui.body.k === 'poids' ? ` · moyenne ${bodyNum(line[i].v)}` : ''}`;
}
function bodyDialog(title, sub, body) {
  const dlg = document.createElement('dialog');
  dlg.className = 'hist-dialog body-dialog'; dlg.setAttribute('aria-labelledby', 'body-title');
  dlg.innerHTML = `<form novalidate><div class="disp" id="body-title" role="heading" aria-level="2">${title}</div><div class="mut">${sub}</div>${body}<p role="alert" class="err"></p><button class="primary">Enregistrer</button><button type="button" class="ghost" data-cancel>Annuler</button></form>`;
  dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
  dlg.onclose = () => dlg.remove();
  document.body.appendChild(dlg); dlg.showModal();
  return dlg;
}
// next : nouvelle liste ; k : mesure à montrer ensuite
function storeBody(dlg, next, k) {
  const previous = db.mesures;
  db.mesures = next;
  try { save(); } catch { db.mesures = previous; dlg.querySelector('[role=alert]').textContent = 'Enregistrement impossible. Rien n\'a changé.'; return; }
  if (k) ui.body.k = k;
  dlg.close(); renderBody();
  // Pesée ajoutée ou corrigée : signal de poids recalculé, les autres réponses restent
  const box = $('#fatAuto'), perf = $('[data-fat=perf]')?.checked;
  if (box) { box.innerHTML = viewFatAuto(); $('[data-fat=perf]').checked = perf; }
}
// Date, heure et kilos, sans profil : messages envoyés lors de l'essai réussi sur la vraie balance (30/12/2026)
async function wakeScale(char) {
  const d = new Date();
  for (const p of [[0xF7, 0, 0, 0], [0xFA, 0, 0, 0], [0xFD, d.getFullYear() - 2000, d.getMonth() + 1, d.getDate()], [0xFC, d.getHours(), d.getMinutes(), d.getSeconds()], [0xFE, 6, 1, 0]]) {
    const body = [...p, 0xCC];
    await char.writeValueWithResponse(Uint8Array.from([0xAC, 2, ...body, body.reduce((s, x) => s + x, 0) & 255]));
  }
}
// Lecture de la balance en Bluetooth (Chrome sur Android) : remplit la case, l'utilisateur enregistre lui-même
function scaleButton(dlg, input) {
  const btn = dlg.querySelector('[data-scale]'), info = dlg.querySelector('[data-info]'), ok = dlg.querySelector('.primary');
  let device = null, before = '';
  // Sans poids figé, la case reprend sa valeur : jamais une pesée à moitié faite
  const stop = (text, kg) => {
    if (!device) return;
    const d = device;
    device = null; d.gatt.disconnect();
    input.value = kg ?? before; ok.disabled = false; btn.textContent = 'Lire ma balance'; info.textContent = text;
  };
  dlg.addEventListener('close', () => stop(''));
  btn.onclick = async () => {
    if (device) return stop('Lecture arrêtée.');
    let d;
    try { d = await navigator.bluetooth.requestDevice({ filters: [{ name: 'Balance' }, { services: [0xFFB0] }], optionalServices: [0xFFB0] }); }
    catch (e) { info.textContent = e.name === 'NotFoundError' ? 'Aucune balance choisie. Rallume-la du pied et recommence.' : 'Recherche impossible. Vérifie le Bluetooth et la localisation.'; return; }
    if (!dlg.open) return;
    device = d; before = input.value; ok.disabled = true; btn.textContent = 'Arrêter'; info.textContent = 'Connexion…';
    d.addEventListener('gattserverdisconnected', () => { if (device === d) stop('La balance s\'est éteinte avant la fin. Recommence.'); }, { once: true });
    try {
      const gatt = await d.gatt.connect().catch(e => { if (device !== d) throw e; return d.gatt.connect(); }), service = await gatt.getPrimaryService(0xFFB0);
      const data = await service.getCharacteristic(0xFFB2), conf = await service.getCharacteristic(0xFFB1);
      if (device !== d) return d.gatt.disconnect();
      info.textContent = 'Monte sur la balance.';
      data.addEventListener('characteristicvaluechanged', () => {
        const v = data.value, f = scaleFrame(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
        if (device !== d || !f?.kg) return;
        if (f.done) return stop('Lu sur la balance.', f.kg.toFixed(1));
        input.value = f.kg.toFixed(1); info.textContent = 'Reste dessus, pesée en cours…';
      });
      await data.startNotifications();
      await wakeScale(conf);
    } catch { if (device === d) stop('Connexion impossible. Ferme Fitdays, rallume la balance et recommence.'); }
  };
}
function weighDialog() {
  const last = bodyRows(db.mesures, 'poids').pop(), kg = v => v.toFixed(1).replace('.', ','), done = last && last.date === today();
  const dlg = bodyDialog('Mon poids', esc(frDate(today())), `${navigator.bluetooth ? '<button type="button" class="swapbtn" data-scale>Lire ma balance</button>' : ''}<div class="weigh"><button type="button" data-step="-1" aria-label="Enlever 0,1 kg">−</button><label class="qty"><input type="number" inputmode="decimal" step="0.1" aria-label="Poids en kg" value="${last ? last.v.toFixed(1) : ''}">kg</label><button type="button" data-step="1" aria-label="Ajouter 0,1 kg">+</button></div>
    <div class="mut" style="text-align:center" role="status" data-info>${!last ? 'Ta première pesée.' : done ? 'Déjà noté aujourd\'hui : enregistrer remplace.' : `Dernière pesée : ${kg(last.v)} kg, le ${dayMonth(last.date)}`}</div>`), input = dlg.querySelector('input');
  if (navigator.bluetooth) scaleButton(dlg, input);
  if (!last) input.focus();
  dlg.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { if (input.value !== '') input.value = (Math.round(+input.value * 10 + +b.dataset.step) / 10).toFixed(1); });
  dlg.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const m = { date: today(), poids: +input.value };
    if (checkMeasure(m, today())) { dlg.querySelector('[role=alert]').textContent = 'Indique ton poids en kg (entre 30 et 300).'; return; }
    storeBody(dlg, putMeasure(db.mesures, m), 'poids');
  };
}
// old : saisie à corriger ; sans old, nouvelles mesures
function measureDialog(old) {
  const last = k => bodyRows(db.mesures, k).pop()?.v ?? '';
  const dlg = bodyDialog(old ? 'Modifier la saisie' : 'Mes mesures', old ? 'Vide une case pour retirer la mesure.' : 'Toutes les 4 semaines, le matin à jeun. Laisse vide ce que tu ne mesures pas.',
    `<div class="grid2" style="margin-top:12px"><label class="mut">Date<input type="date" name="date" max="${today()}" value="${old ? old.date : today()}"></label>${MESURES.map(k => `<label class="mut">${k === 'taille' ? 'Taille au nombril' : BODY[k][0]} (${BODY[k][1]})<input type="number" inputmode="decimal" step="0.1" name="${k}" ${old ? `value="${old[k] ?? ''}"` : `placeholder="${last(k)}"`}></label>`).join('')}</div>`);
  if (old) {
    const del = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost', textContent: 'Supprimer cette saisie' });
    del.style.color = 'var(--danger)';
    del.onclick = () => { if (confirm(`Supprimer la saisie du ${dayMonth(old.date)} ? Cette action est définitive.`)) storeBody(dlg, db.mesures.filter(m => m !== old)); };
    dlg.querySelector('form').append(del);
  }
  dlg.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const m = {};
    dlg.querySelectorAll('input').forEach(i => { if (i.value !== '') m[i.name] = i.type === 'date' ? i.value : +i.value; });
    const e = checkMeasure(m, today());
    if (e) { dlg.querySelector('[role=alert]').textContent = e; return; }
    storeBody(dlg, putMeasure(db.mesures, m, old), old || m[ui.body.k] ? null : MESURES.find(k => m[k]));
  };
}

const fatBox = (k, label, on, why = '') => `<label class="chk"><span>${label}${why && `<span class="why ${on ? 'on' : ''}">${why}</span>`}</span><input type="checkbox" data-fat="${k}" ${on ? 'checked' : ''}></label>`;
// Deux signaux déduits des séances et des pesées, cochés d'avance. Bilan enregistré : les réponses données l'emportent
function viewFatAuto() {
  const key = wk(), f = db.fatigue[key] || {}, noted = f.count !== undefined, trends = programTrends(), cut = db.profile.nutriGoal === 'cut', change = weekChange(db.mesures, today());
  // Baisse constatée cette semaine : une ancienne, sans séance depuis, ne compte pas
  const down = [...new Map(trends.filter(x => x.trend.state === 'down' && x.trend.rows.at(-1)?.key === key).map(x => [x.e.id, x.e.n])).values()], more = down.length - 2;
  const names = esc(more > 0 ? down.slice(0, 2).join(', ') : down.join(' et ')) + (more > 0 ? ` et ${more} autre${more > 1 ? 's' : ''}` : ''), auto = autoSignals({ down: down.length, change, cut });
  const perf = down.length > 1 ? names + ' : deux baisses de suite.' : down.length ? `Un seul exercice avec deux baisses de suite : ${names}.` : trends.some(x => !['none', 'pause', 'protect'].includes(x.trend.state)) ? 'Aucun exercice avec deux baisses de suite cette semaine.' : 'Pas assez de séances pour comparer.';
  const kg = !cut ? 'Ton objectif n\'est pas « Sèche » : pas de calcul.' : change === null ? 'Pas assez de pesées pour comparer : à toi de voir.' : change ? `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(1).replace('.', ',')} kg par rapport à la semaine dernière.` : 'Poids stable par rapport à la semaine dernière.';
  return fatBox('perf', 'Performances en baisse', noted ? f.perf : auto.perf, perf) + fatBox('poids', 'Perte de poids de plus de 0,7 kg, en sèche', noted ? f.poids : auto.poids, kg);
}
function viewTracking() {
  const key=wk(), f = db.fatigue[key] || {}, sunday = new Date().getDay() === 0, noted = f.count !== undefined;
  let h = viewBody();
  h += `<h2 id="fatigue">Bilan fatigue</h2><details class="card fold" ${sunday && !noted ? 'open' : ''}><summary><span>Semaine ${week()}</span><span class="mut">${noted ? `${f.count} ${f.count > 1 ? 'signaux' : 'signal'}` : sunday ? 'À faire aujourd\'hui' : 'À faire dimanche'}</span><span class="chev" aria-hidden="true">›</span></summary><div class="fgrp">Calculé par l'appli</div><div id="fatAuto">${viewFatAuto()}</div><div class="fgrp">À toi de répondre</div>${[['motiv', 'Je traîne les pieds pour aller à la salle'], ['sleep', 'Sommeil sous 7 h, ou réveils fatigués 3 nuits ou plus'], ['courb', 'Courbatures encore là après 72 h']].map(([k, l]) => fatBox(k, l, f[k])).join('')}`;
  h += `<div style="padding:10px 0;border-top:1px solid var(--line)"><div class="row"><span>Douleur coudes / genoux</span><b id="painV">${f.pain || 0} / 10</b></div><input type="range" min="0" max="10" step="1" value="${f.pain || 0}" data-fat="pain" aria-label="Douleur coudes et genoux, de 0 à 10"></div>`;
  h += `<button class="primary" style="width:100%" data-a="fat-save">Enregistrer le bilan</button>`;
  if (f.count !== undefined) { const a = fatigueAdvice(f.count,progWeek(addDays(key,7))); h += `<div class="banner ${a.level === 'ok' ? 'info' : a.level}" style="margin:10px 0 0">${f.count} ${f.count > 1 ? 'signaux' : 'signal'} · semaine prochaine : ${esc(a.text)}</div>`; }
  return h + '</details>' + viewKneeStats();
}
// Bilan de fatigue replié : l'ouvrir, puis y aller
function showFatigue() { $('#fatigue').nextElementSibling.open = true; $('#fatigue').scrollIntoView(); }

// ---------- Profil et programme ----------
// Champs du profil (k = préfixe des data-attributs : "p" dans Profile, "s" au premier lancement)
function profileFields(pr, k) {
  pr = pr || {};
  const sx = pr.sexe || '';
  return `<div class="grid2"><label class="mut">Prénom<input type="text" data-${k}="prenom" value="${esc(pr.prenom || '')}" autocomplete="given-name" style="width:100%;font:inherit;font-size:16px;color:var(--txt);background:var(--bg);border:1px solid var(--field);border-radius:8px;padding:8px"></label><label class="mut">Taille (cm)<input type="number" inputmode="numeric" data-${k}="taille" value="${esc(pr.taille || '')}" placeholder="175"></label></div>
  <div class="mut" style="margin-top:10px">Sexe (corps affiché et calcul de la masse grasse)</div>
  <div class="row" style="margin-top:6px"><button style="flex:1" class="${sx === 'h' ? 'on-sel' : ''}" data-a="pick-sex" data-k="${k}" data-v="h">Homme</button><button style="flex:1" class="${sx === 'f' ? 'on-sel' : ''}" data-a="pick-sex" data-k="${k}" data-v="f">Femme</button></div>
  <label class="mut" style="display:block;margin-top:10px">Date de début du programme<input type="date" data-${k}="start" value="${esc(pr.start || '')}"></label>
  <div class="mut" style="font-size:13px">Les semaines vont du lundi au dimanche. Vide = ${esc(frDate(defaultStart(k)))}.</div>${sinceField(pr.since, k)}`;
}

// Ancienneté, facultative : mois de début (« AAAA-MM »), phase calculée par practicePhase()
function sinceField(v, k) {
  const ph = practicePhase(v, today()), y = ph && Math.floor(ph.months / 12);
  return `<label class="mut" style="display:block;margin-top:10px">Depuis quand t'entraînes-tu de façon sérieuse et régulière ? (facultatif)<input type="month" data-${k}="since" value="${esc(v || '')}" min="1950-01" max="${today().slice(0, 7)}" placeholder="2022-09" aria-describedby="sinceHelp" style="min-height:44px"></label>
  <div class="mut" id="sinceHelp" style="font-size:13px">${ph ? `Phase : ${ph.label.toLowerCase()} · ${y ? y + (y > 1 ? ' ans' : ' an') : 'moins d’un an'}` : 'Mois et année. Sert aux conseils adaptés à ton ancienneté.'}</div>`;
}

// Zones suivies au check-in (Profile). Enregistrées aussitôt, sans passer par le brouillon du profil
function viewZones() {
  const f = ui.zone, zones = db.profile.trackedZones || [];
  let h = `<h2>Zones suivies</h2><div class="card"><div class="mut">Facultatif. Demandées après chaque séance. Ce sont des données de santé : elles restent sur ce téléphone et dans tes fichiers exportés.</div>`;
  if (!P.sessions.some(s => s.ex.some(e => exTags(e).length))) h += `<div class="banner mid" style="margin:10px 0 0">Ce programme n'a pas de tags : aucune zone ne peut agir sur ses exercices.</div>`;
  h += zones.map(z => `<div class="row" style="margin-top:10px"><div><div>${esc(z.label)}</div><div class="mut">${z.tags.map(t => TAGS[t]).join(', ')}</div></div><button data-a="zone-del" data-z="${z.id}" aria-label="Supprimer ${esc(z.label)}" style="min-height:44px">Supprimer</button></div>`).join('');
  h += `<label class="mut" style="display:block;margin-top:14px">Nom de la nouvelle zone<input type="text" maxlength="30" data-zl value="${esc(f.label)}" style="width:100%;min-height:44px;font:inherit;font-size:17px;color:var(--txt);background:var(--bg);border:1px solid var(--field);border-radius:8px;padding:8px"></label>`;
  h += `<div class="mut" style="margin-top:10px">Articulations et mouvements concernés</div><div class="zones" role="group" aria-label="Articulations et mouvements concernés">${Object.entries(TAGS).map(([t, l]) => `<button class="${f.tags.includes(t) ? 'on-sel' : ''}" data-a="zone-tag" data-tag="${t}" aria-pressed="${f.tags.includes(t)}">${f.tags.includes(t) ? '✓ ' : ''}${l}</button>`).join('')}</div>`;
  return h + `<div class="err" role="alert">${esc(ui.err.zone || '')}</div><button class="primary" style="width:100%;margin-top:10px" data-a="zone-add">Ajouter la zone</button></div>`;
}

const progStart = () => baseProgram().start;
// Premier lancement : jamais une date passée, sinon on arriverait au milieu du programme
function defaultStart(k) { return k === 's' && progStart() < today() ? nextMonday() : progStart(); }

function readProfile(d, k) {
  const taille = +d.taille, start = d.start || null;
  if (!d.sexe) return { error: 'Choisis Homme ou Femme.' };
  if (!normName(d.prenom)) return { error: 'Indique ton prénom.' };
  if (!(taille >= 120 && taille <= 230)) return { error: 'Indique ta taille en cm (entre 120 et 230).' };
  const since = String(d.since || '').trim();
  if (since && !isSince(since, today())) return { error: 'Indique le mois de début sous la forme AAAA-MM, sans date future (ex. 2022-09).' };
  return { prenom: String(d.prenom || '').trim().slice(0, 40), sexe: d.sexe, taille, start: start || (k === 's' ? defaultStart('s') : null), since: since || undefined };
}

function openCycles(target) {
  const active=target==='active', draft=target==='draft';
  const p=draft?ui.pe.p:active?baseProgram():db.next;
  const groups=cycleGroups(p), shifts=active?db.shifts||[]:[];
  const start=active?P.start:p.start, calendar=active?programCalendar(shifts):[];
  const locked=active?groups.filter(({work})=>{
    const d=calendar.find(x=>x.w===work.from).start;
    return rawWeek(today(),shifts)>work.from || blockStarted(db.logs,d);
  }).length:0;
  const dlg=document.createElement('dialog');
  dlg.className='hist-dialog cycles';
  dlg.setAttribute('aria-label','Mésocycles');
  document.body.append(dlg);
  dlg.onclose=()=>dlg.remove();
  const field=id=>dlg.querySelector('#'+id);
  const btn=(a,label,i='',primary=false)=>'<button type="button" class="'+(primary?'primary':'')+'" data-cycle="'+a+'" data-i="'+i+'">'+label+'</button>';
  function show(title,html) {
    dlg.innerHTML='<div class="pe-panel"><h2 tabindex="-1">'+title+'</h2>'+html+'<div role="alert" class="err" id="cycleError"></div></div>';
    dlg.querySelector('h2').focus();
    dlg.scrollTop=0;
  }
  function error(msg) {
    field('cycleError').textContent=msg;
    field('cycleError').scrollIntoView({block:'nearest'});
  }
  function list() {
    const plan=cyclePlan(p,groups);
    let date=mondayOf(start), cards='';
    for(const [i,g] of groups.entries()) {
      const m=g.work, n=m.to-m.from+1, skip=g.lights.reduce((s,x)=>s+x.to-x.from+1,0);
      while(shifts.includes(date)) date=addDays(date,7);
      const begin=date<start?start:date;
      for(let j=0;j<n+skip;date=addDays(date,7)) if(!shifts.includes(date)) j++;
      cards+='<div class="card"><b>'+esc(m.name)+'</b><div class="mut">'+frDate(begin)+' → '+frDate(addDays(date,-1))+
        '<br>'+n+' sem. de travail'+(skip?' + '+skip+' allégée(s) · −'+(m.cut??50)+' % · RIR '+esc(m.lightRir||p.rirLight||'3-4'):' · sans allègement prévu')+'</div>'+
        '<div>Poly. '+m.bigR.join('–')+' · RIR '+esc(m.rirBig)+'<br>Isolation '+(m.isoR||LIBRARY.BLOCKS[Math.min(Math.floor((sourceWeek(m,m.from)-1)/6),3)].iso).join('–')+' · RIR '+esc(m.rirIso)+'</div>'+
        (m.weekly?'<details><summary>RIR par semaine</summary>'+m.weekly.map((r,j)=>'S'+(j+1)+' · '+esc(r.join(' / '))).join('<br>')+'</details>':'')+
        (m.adapt?'<div class="mut">Adaptation validée conservée</div>':'')+
        (i<locked?'<strong>🔒 Bloc commencé ou passé</strong>':'')+
        '<div class="pe-tools">'+(i<locked?'':btn('edit','Modifier',i)+
        (i>locked?btn('up','↑ Monter',i):'')+(i<groups.length-1?btn('down','↓ Descendre',i):'')+
        (groups.length>1?btn('remove','Retirer',i):''))+btn('copy','Dupliquer',i)+'</div></div>';
    }
    const overlap=active && db.next && date>db.next.start;
    show('Mésocycles · '+plan.weeks+' sem.', '<div>'+esc(p.name)+' · fin le '+frDate(addDays(date,-1))+'</div>'+
      (overlap?'<div class="banner mid">Le programme planifié prendra le relais le '+frDate(db.next.start)+'.</div>':'')+
      cards+btn('add','+ Ajouter un bloc')+'<div class="mut">Les exercices à répétitions fixes gardent leurs objectifs. Les protections et adaptations validées restent prioritaires.</div>'+
      btn('save',draft?'Enregistrer le brouillon':'Enregistrer les mésocycles','',true)+btn('cancel','Annuler'));
  }
  const input=(key,label,value,num=false)=>'<label>'+label+'<input id="'+key+'" '+(num?'type="number" min="1" max="104" inputmode="numeric"':'maxlength="80"')+' value="'+esc(String(value))+'"></label>';
  const pair=(a,b)=>'<div class="cycle-pair">'+a+b+'</div>';
  const check=(id,label,on)=>'<label class="cfgchk"><input type="checkbox" id="'+id+'" '+(on?'checked':'')+'>'+label+'</label>';
  function edit(i) {
    const g=groups[i]||cycleGroups({mesos:standardMesos([LIBRARY.BLOCKS[0]])})[0];
    const m=g.work,n=m.to-m.from+1,iso=m.isoR||LIBRARY.BLOCKS[Math.min(Math.floor((sourceWeek(m,m.from)-1)/6),3)].iso;
    const rows=m.weekly||Array.from({length:n},(_,j)=>[(!m.isoR && groups[i] && p.rirWeeks?.[sourceWeek(m,m.from+j)])||m.rirBig,m.rirIso]);
    show(groups[i]?'Modifier le bloc':'Nouveau bloc',
      input('cName','Nom',groups[i]?m.name:'Bloc '+(i+1))+input('cLen','Semaines de travail',n,true)+
      '<div class="mut">RIR = répétitions en réserve. Indique un chiffre de 0 à 5 ou une plage comme 1-2.</div>'+
      [['Polyarticulaires','P',m.bigR,m.rirBig],['Isolation','I',iso,m.rirIso]].map(([label,k,r,rir])=>
        '<div class="card"><b>'+label+'</b>'+pair(input(k+'Min','Rép. min',r[0],true),input(k+'Max','Rép. max',r[1],true))+input(k+'Rir','RIR',rir)+'</div>').join('')+
      check('cAdvanced','Définir les RIR semaine par semaine',m.weekly||rows.some(r=>r[0]!==m.rirBig))+
      '<div id="cRows"></div>'+check('cLight','Semaine allégée en fin de bloc',g.lights.length)+
      '<div id="cRecovery">'+pair(input('cCut','Réduction (%)',m.cut??50,true),input('cRir','RIR allégé',m.lightRir||p.rirLight||'3-4'))+
      '<p class="mut">Séries restantes arrondies au supérieur. Charge ajustée manuellement. Ces réglages valent aussi en cas de fatigue.</p></div>'+
      btn('apply','Valider le bloc',i,true)+btn('back','Retour sans modifier'));
    function refresh() {
      const count=+field('cLen').value, box=field('cRows');
      box.hidden=!field('cAdvanced').checked;
      if(box.hidden || !isInt(count,1,104)) return;
      for(let j=box.children.length;j<count;j++) {
        const r=m.weekly || rows.some(x=>x[0]!==m.rirBig)?rows[j]:null;
        box.insertAdjacentHTML('beforeend',pair(input('p'+j,'S'+(j+1)+' · Poly.',r?.[0]||field('PRir').value),input('i'+j,'Isolation',r?.[1]||field('IRir').value)));
      }
      Array.from(box.children).forEach((el,j)=>el.hidden=j>=count);
    }
    field('cLen').oninput=field('cAdvanced').onchange=refresh;
    refresh();
  }
  function apply(i) {
    const val=k=>field(k).value.trim(), num=k=>+val(k), range=k=>[num(k+'Min'),num(k+'Max')];
    const n=num('cLen'), name=val('cName'), bigR=range('P'),isoR=range('I'),rirBig=val('PRir'),rirIso=val('IRir'),cut=num('cCut'),lightRir=val('cRir');
    if(!name || !isInt(n,1,104)) return error('Donne un nom et une durée entière de 1 à 104 semaines.');
    if(!isRange(bigR)||!isRange(isoR)) return error('Répétitions de 1 à 100, minimum inférieur ou égal au maximum.');
    if(!isInt(cut,1,99)) return error('Réduction entière de 1 à 99 %.');
    const weekly=field('cAdvanced').checked?Array.from({length:n},(_,j)=>[val('p'+j),val('i'+j)]):undefined;
    if(![rirBig,rirIso,lightRir,...(weekly||[]).flat()].every(cycleRir)) return error('Vérifie les RIR de 0 à 5, par exemple 2 ou 1-2.');
    const [base]=standardMesos([LIBRARY.BLOCKS[0]]), light={name:'Semaine allégée',from:base.to+1,to:base.to+1,deload:true,phase:'Récupération'};
    const m=groups[i]?.work||{...base,id:crypto.randomUUID()};
    const work={...m,name,bigR,isoR,rirBig,rirIso,cut,lightRir,weekly,to:m.from+n-1,sourceWeeks:m.sourceWeeks||[m.from,m.to]};
    const prev=groups[i]?.lights;
    groups[i]={work,lights:field('cLight').checked?(prev?.length?prev:[{...light,id:crypto.randomUUID()}]):[]};
    list();
  }
  function persist() {
    const plan=cyclePlan(p,groups);
    if(plan.weeks>104) return error('Maximum 104 semaines, allègements compris.');
    const errors=validateProgram(plan,draft);
    if(errors.length) return error(errors[0]);
    if(draft) {
      ui.pe.p=plan;
      if(!saveManualDraft(ui.pe)) {ui.pe.p=p;return error(ui.pe.err);}
    } else {
      const key=active?'program':'next', old=db[key], pending=active && db.pendingEdit, previous=pending?.program;
      if(pending) pending.program={...previous,mesos:plan.mesos,weeks:plan.weeks,customCycles:true};
      db[key]=plan;
      try {save();} catch {
        db[key]=old;
        if(pending) pending.program=previous;
        return error('Sauvegarde impossible. Vérifie l’espace libre.');
      }
      applyProgram();
      ui.progOk='Mésocycles enregistrés · '+plan.weeks+' semaines.';
    }
    dlg.close();render();
  }
  dlg.onclick=ev=>{
    const t=ev.target.closest('[data-cycle]');
    if(!t) return;
    const a=t.dataset.cycle,i=Number(t.dataset.i);
    if(a==='cancel') return dlg.close();
    if(a==='save') return persist();
    if(a==='back') return list();
    if(a==='add') return edit(groups.length);
    if(a==='copy') {
      const copy=structuredClone(groups[i]);
      copy.work.name+=' (copie)';
      delete copy.work.adapt;
      for(const m of [copy.work,...copy.lights]) m.id=crypto.randomUUID();
      groups.splice(Math.max(locked,i+1),0,copy);
    } else {
      if(i<locked) return;
      if(a==='edit') return edit(i);
      if(a==='apply') return apply(i);
      if(a==='remove') groups.splice(i,1);
      if(a==='up'||a==='down') groups.splice(i+(a==='up'?-1:1),0,...groups.splice(i,1));
    }
    list();
  };
  list();dlg.showModal();
}

function viewProgramCard() {
  const origin = P.manual ? 'créé manuellement' : P.generated ? 'créé dans l\'appli' : JSON.stringify(baseProgram()) === JSON.stringify(DEFAULT_PROGRAM) ? 'par défaut' : 'importé';
  let h = `<h2>Programme</h2><div class="card"><div style="font-weight:600">${esc(P.name)}</div><div class="mut">${P.weeks} semaines · ${baseProgram().sessions.length} séances par semaine · ${P.mesos.filter(m => !m.deload).length} ${lex('meso','mésocycles')} · ${origin}</div>`;
  h += `<div class="row" style="margin-top:10px"><button style="flex:1" data-a="prog-export">Télécharger (modèle)</button><button style="flex:1" data-a="prog-import">Importer</button><input type="file" accept="application/json,.json" id="progFile" hidden></div>`;
  if (db.pendingEdit) h += `<div class="banner info">Modifications prévues le ${esc(frDate(db.pendingEdit.date))}. L’éditeur ouvre cette version.<button data-a="cancel-edit">Annuler les modifications prévues</button></div>`;
  if (db.profile) h += `<button class="primary" style="width:100%;min-height:44px;margin-top:8px" data-a="pe-open">Modifier le programme ›</button>`;
  if(db.profile) {
    h+='<div class="pe-tools"><button data-a="cycles-open" data-v="active">Mésocycles du programme actif</button>'+
      (db.next?'<button data-a="cycles-open" data-v="next">Mésocycles du programme planifié</button>':'')+'</div>';
    if(db.manualDraft) h+=`<div class="banner info"><b>Brouillon · ${esc(db.manualDraft.name)}</b><div class="pe-tools"><button data-a="manual-resume">Reprendre</button><button class="ghost" data-a="manual-discard">Supprimer le brouillon</button></div></div>`;
    h+=`<details class="more"><summary>Créer un programme</summary><div class="pe-panel">
      <button data-a="manual-new" class="primary">${db.manualDraft?'Création manuelle · reprendre le brouillon':'Création manuelle'}</button>
      <button data-a="gen-open">Génération automatique</button>
      <button data-a="prog-import">Importer un programme JSON</button>
    </div></details>`;
  } else h+='<button data-a="gen-open">Adapter à mon corps et ma salle</button>';
  if (db.profile && db.prev) h += `<button class="ghost" style="width:100%;min-height:44px;margin-top:8px" data-a="prog-prev">Revenir au programme précédent : ${esc(db.prev.program.name)}</button>`;
  if (ui.progOk) h += `<div class="banner info" style="margin:10px 0 0">${esc(ui.progOk)}</div>`;
  if (ui.progErr.length) h += `<div class="err">Programme refusé :<ul style="margin:4px 0;padding-left:18px">${ui.progErr.slice(0, 8).map(e => `<li>${esc(e)}</li>`).join('')}</ul>${ui.progErr.length > 8 ? `et ${ui.progErr.length - 8} autre(s) erreur(s).` : ''}</div>`;
  return h + `<div class="mut" style="margin-top:8px;font-size:13px">Pour un programme écrit à la main : télécharge le modèle, modifie-le (voir FORMAT-PROGRAMME.md), puis importe-le.</div></div>`;
}

// ---------- Modifier le programme (hors séance) ----------
// ui.pe = { p : brouillon, orig : programme au départ (JSON), sid : séance ouverte, i : exercice ouvert, pick : voisin choisi pour un superset, msg, err }
// Rien n'est enregistré avant « Enregistrer » (validateProgram) ; l'ancien programme va dans db.prev
const peDirty = () => !!ui.pe && JSON.stringify(ui.pe.p) !== ui.pe.orig;
// Le brouillon reste distinct du programme actif, d'une édition différée et du prochain cycle.
const manualDays=['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
const manualRange=e=>ui.pe?.manual ? (cycleRange(ui.pe.p.mesos[0],e)||e.r) : rangeFor(week(),e);

function saveManualDraft(pe) {
  if (!pe.manual || !peDirty()) return true;
  if (!validManualDraft(pe.p)) { pe.err='Le brouillon contient un réglage invalide.';return false; }
  const old=db.manualDraft, json=JSON.stringify(pe.p);
  db.manualDraft=JSON.parse(json);
  try { save();pe.orig=json;return true; }
  catch { db.manualDraft=old;pe.err='Échec de sauvegarde. Garde cet écran ouvert et vérifie l’espace libre.';return false; }
}

function manualSettings(pe) {
  const p=pe.manual?pe.p:null;
  return `<button class="ghost" data-a="${p?'pe-back':'pe-close'}">‹ Retour</button>
    <div class="mut">1 / 3 · Paramètres</div><h1>Nouveau programme</h1>
    <div class="card">
      <label>Nom du programme<input id="mpName" maxlength="80" placeholder="Nom du programme" value="${esc(p?.name || '')}"></label>
      <label>Début<input type="date" id="mpStart" min="${today()}" value="${p?.start || nextMonday()}"></label>
      <button data-a="pe-today">Commencer aujourd’hui</button>
      <label>Durée<select id="mpWeeks">${(p?.customCycles?[p.weeks]:[6,12,18,24]).map(n=>`<option value="${n}" ${n===(p?.weeks || 24)?'selected':''}>${n} semaines · ${p?.customCycles?p.mesos.filter(m=>!m.deload).length:n/6} bloc(s)</option>`).join('')}</select></label>
      ${p?'<p class="mut">Ajoute ou retire les séances à l’étape suivante.</p>':`<label>Séances par semaine<select id="mpCount">${[1,2,3,4,5,6,7].map(n=>`<option ${n===4?'selected':''}>${n}</option>`).join('')}</select></label>`}
      <div id="mpEnd" class="mut" aria-live="polite"></div>
      <p class="mut">${p?.customCycles?'Durée calculée selon tes blocs.':'Par défaut, blocs de 6 semaines de travail, sans semaine allégée prévue : le bilan de fatigue en déclenche une si besoin. Personnalisation à l’étape suivante.'} La première semaine se termine le dimanche, même si tu démarres en cours de semaine.</p>
    </div><button class="primary" data-a="pe-build">Continuer</button>`;
}

function manualEnd() {
  const start=$('#mpStart')?.value;
  if (!$('#mpEnd')) return;
  $('#mpEnd').textContent=isDate(start) && start.slice(0,4)<'9999'?'Fin prévue le '+frDate(manualSummary({start,weeks:+$('#mpWeeks').value,sessions:[]}).end):'Choisis une date valide.';
}

function manualReview(p) {
  const info=manualSummary(p,db.profile.trackedZones || []), later=p.start>today();
  const conflict=db.pendingEdit && db.pendingEdit.date>=p.start;
  return `<button data-a="pe-back" class="ghost">‹ Revenir aux séances</button>
    <div class="mut">3 / 3 · Vérification</div><h1>${esc(p.name)}</h1>
    <div class="card"><b>${esc(frDate(p.start))} → ${esc(frDate(info.end))}</b>
      <p>${p.weeks} semaines · ${p.sessions.length} séances par semaine · ${p.sessions.length*p.weeks} créneaux théoriques</p>
      ${p.sessions.map(s=>`<details class="more"><summary>${esc(s.name)} · ${manualDays[s.dow] || 'Jour libre'}</summary>${s.ex.map(e=>'<p>'+esc(e.n)+' · '+esc(peSum(e))+'</p>').join('')}</details>`).join('')}
    </div>
    ${volumePreview(p)}
    <details class="more"><summary>Calendrier des ${p.mesos.filter(m=>!m.deload).length} blocs</summary>${p.mesos.map(m=>`<p><b>S${m.from}${m.to!==m.from?'–'+m.to:''} · ${esc(m.name)}</b><br>${esc(frDate(m.from===1?p.start:addDays(mondayOf(p.start),7*(m.from-1))))} · ${m.deload?'RIR '+esc(p.mesos.find(x=>x.to===m.from-1)?.lightRir || p.rirLight || '3-4'): 'RIR poly. '+esc(m.rirBig)+' / isolation '+esc(m.rirIso)}</p>`).join('')}</details>
    ${info.repeated.length?'<div class="banner mid">Plusieurs séances le même jour · '+info.repeated.map(d=>manualDays[d]).join(', ')+'</div>':''}
    ${info.tracked.length?'<div class="banner mid">Zones surveillées · '+info.tracked.map(esc).join(', ')+'</div>':''}
    ${db.next?'<p class="banner mid">Remplacera le cycle planifié « '+esc(db.next.name)+' ».</p>':''}
    ${conflict?'<p class="banner mid">Les modifications différées du programme actuel seront annulées.</p>':''}
    <p class="mut">Les séances passées sont conservées. Le programme précédent reste accessible après le démarrage.</p>
    <button class="primary" data-a="pe-launch">${later?'Programmer le démarrage':'Activer aujourd’hui'}</button>
    <button data-a="pe-close">Garder le brouillon et quitter</button>`;
}

function openPe() { const p = db.pendingEdit?.program || baseProgram(); ui.pe = { p: JSON.parse(JSON.stringify(p)), orig: JSON.stringify(p), sid: null, i: null, pick: null, msg: '', err: '' }; }

function personalList() {
  const candidates=[...ui.pe.p.sessions,...db.program.sessions,...Object.values(db.logs).map(l=>l.recorded).filter(Boolean)];
  const items=new Map();
  for (const s of candidates) for (const e of s.ex) if (e.id.startsWith('perso-') && !items.has(e.id)) {
    const {id,n,s,r,rest,unit,inc,muscles,joints,patterns,iso}=e;
    items.set(id,{id,n,s,r,rest,unit,inc,muscles,joints,patterns,iso,separate:true});
  }
  return [...items.values()];
}
function peCustom() {
  const tags = (id,obj)=>Object.entries(obj).map(([v,n])=>`<label class="cfgchk"><input type="checkbox" name="${id}" value="${v}">${esc(n)}</label>`).join('');
  return `<h1>Exercice personnel</h1><div class="card">
  <label>Nom<input id="pcName" maxlength="80"></label>
  <label>Muscle principal<select id="pcMuscle"><option value="">Choisir</option>${Object.entries(MUSCLES).map(([k,n])=>'<option value="'+k+'">'+esc(n)+'</option>').join('')}</select></label>
  <label>Type<select id="pcKind"><option value="poly">Polyarticulaire</option><option value="iso">Isolation</option></select></label>
  <label>Unité<select id="pcUnit"><option value="rep">Répétitions</option><option value="aid">Répétitions, machine assistée</option><option value="s">Secondes</option></select></label><p class="mut">Machine assistée (tractions, dips) : tu notes les kilos d’aide. Moins de kilos veut dire plus difficile. Choix définitif pour cet exercice.</p>
  ${[['Sets','Séries (1–10)'],['Min','Minimum'],['Max','Maximum'],['Rest','Repos en secondes (10–600)'],['Step','Palier en kg (répétitions uniquement)']].map(([k,n])=>'<label>'+n+'<input type="number" step="any" id="pc'+k+'"></label>').join('')}
  <details><summary>Articulations et mouvements</summary>${tags('pcJoint',JOINTS)}${tags('pcPattern',PATTERNS)}</details>
  <p class="mut">Sélectionne les zones concernées pour relier les alertes. Pas de vérification morphologique automatique pour un exercice personnel.</p>
  <button class="primary" data-a="pe-custom-ok">Ajouter à la séance</button></div>`;
}

function pePanel(pe, s) {
  const close = '<button class="ghost" data-a="pe-back">‹ Retour</button>';
  if (pe.panel==='settings') return manualSettings(pe);
  if (pe.panel==='manual-review') return manualReview(pe.p);
  if (pe.panel === 'custom') return close + peCustom();
  if (pe.panel === 'catalog') {
    const muscles = [...new Set(CATALOGUE.map(mainMuscle))];
    return close + '<h1>Ajouter un exercice</h1><button data-a="pe-custom">+ Créer un exercice personnel</button><div class="card"><input id="peQuery" type="search" placeholder="Rechercher un exercice" aria-label="Rechercher un exercice" style="width:100%">' +
      '<select id="peMuscle" aria-label="Groupe musculaire" style="width:100%;margin-top:10px"><option value="">Tous les muscles</option>' +
      muscles.map(m => '<option value="'+esc(m)+'">'+esc(MUSCLES[m] || m)+'</option>').join('') + '</select></div><div id="peResults">'+peResults(s,'','')+'</div>';
  }
  if (pe.panel === 'add') {
    const c = pe.c, last = lastReference(db.logs,c.id);
    const model = LIBRARY.UPPER_LOWER.sessions.flatMap(x=>x.ex).find(x=>x[0]===c.id);
    const count = last?.meta?.n || c.s || model?.[1] || '';
    return close + '<h1>'+esc(c.n)+'</h1><div class="card"><p>'+esc(c.cue || '')+'</p>' +
      '<label>Séries <input id="peCount" type="number" min="1" max="10" inputmode="numeric" value="'+esc(count)+'"></label>' +
      '<p class="mut">Repos '+mmss(c.rest)+' · Réglages modifiables après l’ajout.</p>' +
      (last ? '<h2>Dernière séance hors semaine allégée</h2><p>'+esc(last.date)+' · '+last.sets.map(x=>esc(x.reps)+' × '+esc(loadLabel(x.kg,c.id))).join(' · ')+'</p>' +
        '<label class="cfgchk"><input type="radio" name="peRef" value="new" checked> Recommencer sans objectif hérité</label>' +
        '<label class="cfgchk"><input type="radio" name="peRef" value="resume"> Reprendre si le format correspond</label>' : '') +
      '<button class="primary" data-a="pe-insert">Ajouter à la séance</button></div>';
  }
  if (pe.panel === 'review') {
    const {started,locked} = editorWeek(db.logs,wk(),db.program,pe.p);
    const date = addDays(wk(),7), conflict = db.next && db.next.start <= date;
    const before = db.program.sessions, after = pe.p.sessions;
    const changes = after.filter((x,i)=>JSON.stringify(x)!==JSON.stringify(before[i])).map(x=>esc(x.name)+' · '+x.ex.length+' exercices')
      .concat(before.filter(x=>!after.some(y=>y.id===x.id)).map(x=>'Retrait de '+esc(x.name)));
    return close + '<h1>Enregistrer les modifications</h1><div class="card">'+changes.map(x=>'<p>'+x+'</p>').join('')+
      '<p class="mut">Les performances et les semaines du cycle sont conservées.</p></div><div class="card"><h2>Quand appliquer ?</h2>' +
      '<label class="cfgchk"><input type="radio" name="peWhen" value="now" '+(locked?'disabled':!started || conflict?'checked':'')+'> Dès maintenant</label>' +
      (locked ? '<p class="mut">Une séance modifiée est déjà commencée ou terminée cette semaine.</p>' : '') +
      '<label class="cfgchk"><input type="radio" name="peWhen" value="later" '+(conflict?'disabled':started?'checked':'')+'> '+esc(frDate(date))+'</label>' +
      (conflict ? '<p>Un nouveau cycle commence avant cette échéance.</p>' : '') +
      '<div id="peVolume">'+volumePreview(pe.p,started && !conflict?7:0)+'</div>' +
      '<button class="primary" data-a="pe-confirm" '+(locked && conflict?'disabled':'')+'>Confirmer</button></div>';
  }
  const action = pe.panel, copy = action==='copy';
  return close + '<h1>'+({copy:'Dupliquer la séance',create:'Nouvelle séance',rename:'Nom et jour'})[action]+'</h1><div class="card">' +
    '<label>Nom<input style="width:100%" maxlength="80" id="peName" value="'+esc(copy ? (s.name+' · copie').slice(0,80) : s?.name || '')+'"></label>' +
    '<label>Jour facultatif<select id="peDay" style="width:100%"><option value="">Sans jour défini</option>' +
    ['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'].map((d,i)=>'<option value="'+i+'" '+(!copy && s?.dow===i?'selected':'')+'>'+d+'</option>').join('') +
    '</select></label>'+(copy?'<p>La copie aura sa propre progression. Les réglages et supersets seront conservés.</p>':'')+
    '<button class="primary" data-a="pe-name-ok">Valider</button></div>';
}

function peResults(s, query, muscle) {
  const norm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const tags = profTags();
  const personal = personalList().filter(c=> !s.ex.some(x=>x.id===c.id) && (!muscle || mainMuscle(c)===muscle) && norm(c.n).includes(norm(query.trim()))).map(c=>'<button class="card pe-ses" data-a="pe-add" data-v="'+esc(c.id)+'">'+esc(c.n)+' · Personnel</button>').join('');
  return personal + CATALOGUE.filter(c => (!muscle || mainMuscle(c)===muscle) && norm(c.n).includes(norm(query.trim()))).map(c=>{
    const why = s.ex.some(x=>x.id===c.id) ? 'Déjà présent' : editorStatus(c,db.profile,tags,ui.pe.manual?1:week());
    const warning = (db.profile.trackedZones || []).some(z=>z.tags.some(t=>exTags(c).includes(t)));
    const note = why || (warning?'Zone surveillée':c.recommendedFor?.some(t=>tags.includes(t))?'Adapté à ton profil':'Compatible');
    return '<button class="card pe-ses" data-a="pe-add" data-v="'+esc(c.id)+'" '+(why?'disabled':'')+'><span>'+esc(c.n)+'</span><span class="mut">'+esc(note)+'</span></button>';
  }).join('') || '<p>Aucun exercice trouvé.</p>';
}

function volumePreview(draft,offset=0) {
  const key=addDays(wk(),offset), manual=!!ui.pe?.manual, w=manual?1:progWeek(key), f=manual?0:prevFatigue(key);
  const a=draftVolume(db.program,w,f,manual), b=draftVolume(draft,w,f,manual);
  const delta=n=>n>0?'+'+fmt(n):n<0?fmt(n):'—';
  const ids=[...new Set([...Object.keys(b.muscles),...Object.keys(a.muscles)])].sort((x,y)=>(b.muscles[y]||0)-(b.muscles[x]||0));
  return `<details class="more"><summary>Volume prévu · S${w} · ${b.total} séries</summary>
    <p class="mut">${!manual && light(key)?'Semaine allégée. ':''}Séries de travail hors échauffement. Chaque exercice du superset compte séparément.</p>
    ${b.sessions.map(s=>'<div class="row"><span>'+esc(s.name)+'</span><b>'+s.count+'</b></div>').join('')}
    <table style="width:100%;text-align:right;font-size:14px"><thead><tr><th style="text-align:left">Muscle</th><th>Séries</th><th>Écart</th><th>Séances</th></tr></thead><tbody>
    ${ids.map(id=>`<tr><td style="text-align:left">${esc(MUSCLES[id] || id)}</td><td>${fmt(b.muscles[id]||0)}</td><td>${delta((b.muscles[id]||0)-(a.muscles[id]||0))}</td><td>${b.frequency[id]||0}</td></tr>`).join('')}
    </tbody></table><p class="mut">Écart avec ton programme actuel pour la même semaine. Les muscles secondaires comptent selon leur coefficient. Les colonnes par muscle ne s’additionnent pas.</p></details>`;
}

function peStructure(pe,s) {
  if (!s) return volumePreview(pe.p,db.pendingEdit?7:0) + pe.p.sessions.map((x,i)=>`<div class="card"><button class="pe-ses" style="width:100%" data-a="pe-ses" data-v="${x.id}"><span>${esc(x.name)}</span><span class="mut">${x.dow!==undefined?manualDays[x.dow]+' · ':''}${x.ex.length?x.ex.length+' exercice(s)':'À compléter'} ›</span></button>
    <div class="pe-tools"><button data-a="pe-order" data-v="${i}" data-d="-1" aria-label="Monter ${esc(x.name)}" ${i?'':'disabled'}>↑</button>
    <button data-a="pe-order" data-v="${i}" data-d="1" aria-label="Descendre ${esc(x.name)}" ${i+1===pe.p.sessions.length?'disabled':''}>↓</button>
    <button data-a="pe-copy" data-v="${x.id}">Dupliquer</button></div></div>`).join('') +
    '<button class="primary" data-a="pe-create">+ Ajouter une séance</button>';
  return '<div class="pe-tools"><button data-a="pe-rename">Nom et jour</button><button class="ghost" data-a="pe-delete">Supprimer</button></div>' +
    s.ex.map((e,k)=>peExRow(pe.p,s,e,k)).join('') +
    '<button class="primary" data-a="pe-catalog">+ Ajouter un exercice</button>';
}

function viewProgEdit() {
  const pe = ui.pe, p = pe.p, s = p.sessions.find(x => x.id === pe.sid), dirty = peDirty();
  if (pe.panel) return '<div class="pe-panel">'+pePanel(pe,s)+'</div><div id="peNote" class="pe-note" role="alert">'+peNote()+'</div>';
  let h = `<div class="row" style="margin-bottom:8px"><button class="ghost" data-a="${s ? 'pe-sessions' : 'pe-close'}" aria-label="${s ? 'Retour aux séances' : 'Fermer sans enregistrer'}" style="min-width:44px;padding:4px 10px;font-size:22px">‹</button><h1 tabindex="-1" style="flex:1;margin:0">${s ? esc(s.name) : pe.manual?esc(p.name):'Modifier le programme'}</h1></div>`;
  if(pe.manual) h+=`<div class="mut">2 / 3 · ${p.sessions.filter(x=>x.ex.length).length}/${p.sessions.length} séances remplies · ${dirty?'Non enregistré':'Brouillon enregistré'}</div>
    ${s?'':'<div class="pe-tools"><button data-a="pe-settings">'+p.weeks+' semaines · '+esc(frDate(p.start))+' · Modifier</button><button data-a="cycles-open" data-v="draft">Personnaliser les mésocycles</button></div>'}`;
  else h += `<div class="mut" style="margin-bottom:10px">${dirty ? 'Changements pas encore enregistrés.' : 'Hors séance : rien ne change avant « Enregistrer ».'}</div>`;
  h += peStructure(pe,s);
  // Messages dans une zone fixe au-dessus des boutons : visibles quel que soit l'endroit de la liste
  h += `<div id="peNote" class="pe-note" aria-live="polite">${peNote()}</div>`;
  if(pe.manual) return h+`<div class="bottom"><button style="flex:1" data-a="pe-close">Garder le brouillon</button><button class="primary" style="flex:1" data-a="pe-save">${s?'Mes séances':'Vérifier'}</button></div>`;
  return h + `<div class="bottom"><button style="flex:1" data-a="pe-close">Annuler</button><button class="primary" style="flex:1" data-a="pe-save"${dirty ? '' : ' disabled'}>Enregistrer</button></div>`;
}

// Une ligne d'exercice : nom et résumé (ouvre la fiche), ↑ ↓
function peExRow(p, s, e, k) {
  const { a } = pairInfo(s.ex, k), open = ui.pe.i === k;
  const tags = [a >= 0 ? `Superset ${a === k ? 'A' : 'B'}` : '', !e.separate && (p.linked || []).includes(e.id) ? 'Progression commune' : '', Array.isArray(e.warm) ? 'Échauffement perso' : ''].filter(Boolean);
  let h = `<div class="card pe-ex${a >= 0 ? ' pe-ss' : ''}"><div class="row" style="gap:6px"><button class="pe-name" data-a="pe-ex" data-v="${k}" aria-expanded="${open}"><b>${esc(e.n)}</b><span class="mut" id="peSum${k}">${peSum(e)}</span>${tags.length ? `<span class="pe-tags">${tags.map(t => `<span class="tag">${t}</span>`).join('')}</span>` : ''}</button>`;
  h += `<button class="pe-mv" data-a="pe-move" data-v="${k}" data-d="-1"${k ? '' : ' disabled'} aria-label="Monter ${esc(e.n)}">↑</button><button class="pe-mv" data-a="pe-move" data-v="${k}" data-d="1"${k < s.ex.length - 1 ? '' : ' disabled'} aria-label="Descendre ${esc(e.n)}">↓</button></div>`;
  return h + (open ? peExForm(p, s, e, k) + '<button class="ghost" data-a="pe-remove">Retirer cet exercice</button>' : '') + `</div>`;
}

const peNote = () => (ui.pe.err ? `<div class="err" role="alert">${esc(ui.pe.err)}</div>` : ui.pe.msg ? `<div class="banner info">${esc(ui.pe.msg)}</div>` : '');
const peSum = e => { const r = fixedRange(e) ? e.r : manualRange(e); return `${e.s} × ${r[0]}-${r[1]}${e.unit === 's' ? ' s' : ''} · repos ${mmss(e.rest)}`; };
const peNum = (k, v, min, max, label, extra = '') => `<label class="pe-f"><span>${label}</span><input type="number" inputmode="numeric" data-pe="${k}" min="${min}" max="${max}" value="${v}"${extra}></label>`;

// Fiche d'un exercice : séries, reps, repos, superset, progression commune, échauffement
function peExForm(p, s, e, k) {
  const sec = e.unit === 's', twins = linkTwins(p, e.id).filter(x => x.id !== s.id), linked = !e.separate && (p.linked || []).includes(e.id);
  let h = `<div class="swapbox"><div class="cfgsec"><div class="row" style="gap:8px">${peNum('s', e.s, 1, 10, 'Séries')}${peNum('rest', e.rest, 10, 600, 'Repos (s)')}</div>`;
  if (e.extra) {
    const weeks=Array.from({length:p.weeks},(_,j)=>j+1).filter(w=>{
      const m=p.mesos.find(x=>x.from<=w && w<=x.to), origin=sourceWeek(m,w);
      return !m.deload && origin>=e.extra.from && origin<=e.extra.to;
    });
    if(weeks.length) h+='<div class="mut">+'+e.extra.s+' série(s) · S'+weeks.join(', S')+'</div>';
  }
  if (fixedRange(e)) h += `<div class="row" style="gap:8px">${peNum('r0', e.r[0], sec ? 5 : 1, sec ? 600 : 100, sec ? 'Secondes min' : 'Reps min')}${peNum('r1', e.r[1], sec ? 5 : 1, sec ? 600 : 100, sec ? 'Secondes max' : 'Reps max')}</div>`;
  else { const r = manualRange(e); h += `<div class="mut">Fourchette selon le mésocycle : ${r[0]}-${r[1]} en ce moment, non modifiable.</div>`; }
  if (!sec && !e.jump) h += `<div class="row" style="gap:8px">${peNum('inc', incFor(e), 0.25, 20, isAid(e.id) ? 'Baisse de l’aide (kg)' : 'Hausse de charge (kg)', ' step="0.25"').replace('inputmode="numeric"', 'inputmode="decimal"')}<span class="mut" style="flex:1">Le plus petit cran de ta salle.</span></div>`;
  if (linked) h += `<div class="mut">Séries, reps et hausse de charge aussi appliquées à ${twins.map(x => `« ${esc(x.name)} »`).join(', ')}.</div>`;
  h += `</div>` + pePair(s, k) + (twins.length ? peLink(p, e, twins) : '') + peWarm(s, e, k);
  return h + `</div>`;
}

// Superset avec un voisin libre (jamais de triset) ; repos après B réglable, B garde le sien (« Séparer » le rend)
function pePair(s, k) {
  const { a, cands } = pairInfo(s.ex, k);
  let h = `<div class="cfgsec"><div class="cfgt">Superset</div>`;
  if (a >= 0) {
    const A = s.ex[a], B = s.ex[a + 1];
    return h + `<div>${esc(A.n)} + ${esc(B.n)}, repos après ${esc(B.n)} : ${mmss(ssRest(A, B))}</div><button data-a="pe-unpair" data-v="${a}">Séparer le superset</button></div>`;
  }
  if (!cands.length) return h + `<div class="mut">Aucun voisin libre : rapproche deux exercices avec ↑ ↓ (hors superset) pour les assembler.</div></div>`;
  h += cands.map(j => `<button class="swapopt ${ui.pe.pick === j ? 'on' : ''}" data-a="pe-pick" data-v="${j}" aria-pressed="${ui.pe.pick === j}">${ui.pe.pick === j ? '✓ ' : ''}Avec ${esc(s.ex[j].n)}<span class="mut">${j < k ? 'juste avant' : 'juste après'}</span></button>`).join('');
  if (cands.includes(ui.pe.pick)) {
    const lo = Math.min(k, ui.pe.pick), B = s.ex[lo + 1];
    h += `<label class="mut" for="peRest">Repos après ${esc(B.n)}, en secondes (sans pause entre les deux)</label><input type="number" id="peRest" inputmode="numeric" min="10" max="600" value="${B.rest}"><button class="primary" data-a="pe-pair" data-v="${lo}">Assembler en superset</button>`;
  }
  return h + `</div>`;
}

// Progression commune, recalculée sur le brouillon
function peLink(p, e, twins) {
  const names = twins.map(x => `« ${esc(x.name)} »`).join(', ');
  let h = `<div class="cfgsec"><div class="cfgt">Progression commune</div>`;
  const copies = p.sessions.flatMap(x=>x.ex.filter(y=>y.id===e.id));
  if (!copies.every(x=>linkSig(x)===linkSig(e))) return h + `<div class="mut">Aussi dans ${names}, avec d'autres séries ou une autre fourchette : progression séparée.</div></div>`;
  return h + `<label class="cfgchk"><input type="checkbox" data-a="pe-link" data-ex="${e.id}"${!e.separate && (p.linked || []).includes(e.id) ? ' checked' : ''}><span>Avec ${names}</span></label><div class="mut">L'objectif part de ta dernière séance de cet exercice, quelle que soit la séance.</div></div>`;
}

// Échauffement : calcul automatique (tes règles) ou liste perso ; jamais pour un exercice en durée
function peWarm(s, e, k) {
  let h = `<div class="cfgsec"><div class="cfgt">Échauffement</div>`;
  if (e.unit === 's') return h + `<div class="mut">Pas d'échauffement pour un exercice en durée.</div></div>`;
  if (isAid(e.id)) return h + `<div class="mut">Pas de calcul sur une machine assistée : échauffe-toi avec plus d’aide.</div></div>`;
  if (!Array.isArray(e.warm)) {
    const auto = warmupFor(s.ex, k);
    return h + `<div class="mut">Calcul automatique : ${auto.length ? auto.map(x => `${x.reps} reps à ${Math.round(x.pct * 100)} %, repos ${mmss(x.rest)}`).join(' · ') : 'aucune série W ici'}.</div><button data-a="pe-warm-own">Personnaliser l'échauffement</button></div>`;
  }
  if (!e.warm.length) h += `<div class="mut">Aucune série d'échauffement.</div>`;
  e.warm.forEach((x, j) => {
    h += `<div class="pe-w" role="group" aria-label="Série d'échauffement ${j + 1}"><span class="sr-n">W${j + 1}</span>${peNum('wr', x.reps, 1, 30, 'Reps', ` data-w="${j}"`)}${peNum('wp', Math.round(x.pct * 100), 10, 95, '% charge', ` data-w="${j}"`)}${peNum('wt', x.rest, 0, 600, 'Repos (s)', ` data-w="${j}"`)}<button class="pe-del" data-a="pe-warm-del" data-w="${j}" aria-label="Supprimer la série d'échauffement ${j + 1}">×</button></div>`;
  });
  if (e.warm.length < 6) h += `<button data-a="pe-warm-add">+ Ajouter une série d'échauffement</button>`;
  return h + `<button class="ghost" data-a="pe-warm-auto">Revenir au calcul automatique</button></div>`;
}

// Brouillon modifié : ui.pe.p remplacé, message effacé
// Message d'information effacé après 5 s (il passe au-dessus de la liste) ; une erreur reste jusqu'à la correction
function peSet(p, msg = '') {
  if (p) { ui.pe.p = p; ui.pe.err = ''; }
  ui.pe.msg = msg; render();
  if (msg) setTimeout(() => { if (ui.pe && ui.pe.msg === msg) { ui.pe.msg = ''; const n = $('#peNote'); if (n) n.innerHTML = peNote(); } }, 5000);
}

// Saisie d'un champ de la fiche (au changement) : bornes de saisie, min ≤ max, sinon message et rien ne change
function peInput(i) {
  const pe = ui.pe, s = pe.p.sessions.find(x => x.id === pe.sid), e = s.ex[pe.i], v = Number(i.value), k = i.dataset.pe, sec = e.unit === 's';
  // Pas de nouveau rendu à la saisie : le toucher sur le champ ou le bouton suivant serait perdu. Valeur refusée : remise, message
  const fail = m => { pe.err = m; pe.msg = ''; i.value = i.defaultValue; $('#peNote').innerHTML = peNote(); };
  const bad = editCheck(k, v, sec);
  if (bad) return fail(bad);
  let ch;
  if (k === 'r0' || k === 'r1') {
    const r = k === 'r0' ? [v, e.r[1]] : [e.r[0], v];
    const badR = editCheck('r', r, sec);
    if (badR) return fail(badR);
    ch = { r };
  } else if (k[0] === 'w') {
    const warm = e.warm.map(x => ({ ...x })), x = warm[+i.dataset.w];
    x[{ wr: 'reps', wp: 'pct', wt: 'rest' }[k]] = k === 'wp' ? v / 100 : v;
    ch = { warm };
  } else ch = { [k]: v };
  // shortcut: textes dépendants des autres séances (progression commune possible ou non) mis à jour au prochain toucher d'un bouton
  pe.p = editEx(pe.p, pe.sid, pe.i, ch); pe.err = ''; pe.msg = ''; i.defaultValue = i.value;
  $('#peNote').innerHTML = '';
  $('#peSum' + pe.i).textContent = peSum(pe.p.sessions.find(x => x.id === pe.sid).ex[pe.i]);
  if (pe.manual) { if(!saveManualDraft(pe)) $('#peNote').innerHTML=peNote(); }
  else $('[data-a=pe-save]').disabled = !peDirty();
}

function peClick(a, t) {
  const pe = ui.pe, s = pe.p.sessions.find(x => x.id === pe.sid), e = s && s.ex[pe.i];
  const page = panel => { Object.assign(pe,{panel,err:'',msg:''}); render(); window.scrollTo(0,0); };
  const changed = () => { pe.i = pe.pick = null; page(null); };
  const fail = msg => { pe.err = msg; $('#peNote').innerHTML = peNote(); };
  if (a==='pe-today') { $('#mpStart').value=today();manualEnd();return; }
  if (a==='pe-settings') return page('settings');
  if (a==='pe-build') {
    const start=$('#mpStart').value, name=$('#mpName').value.trim(), weeks=+$('#mpWeeks').value;
    if (!isDate(start) || start<today() || start.slice(0,4)>='9999') return fail('Choisis aujourd’hui ou une date future valide.');
    const ids=pe.manual ? pe.p.sessions.map(x=>x.id) : Array.from({length:+$('#mpCount').value},()=> 's-'+crypto.randomUUID().slice(0,18));
    const plan=pe.manual && pe.p.customCycles ?
      (name && name.length<=80 ? {...pe.p,name,start} : null) : manualProgram(name,start,weeks,ids,LIBRARY.BLOCKS);
    if (!plan) return fail('Donne un nom au programme et vérifie les paramètres.');
    if (pe.manual) plan.sessions=pe.p.sessions;
    if (pe.manual && pe.p.linked) plan.linked=pe.p.linked;
    pe.manual=true;pe.p=plan;return changed();
  }
  if (pe.manual && ['pe-copy','pe-create'].includes(a) && pe.p.sessions.length>=7) return fail('Sept séances au maximum dans le brouillon.');
  if (pe.manual && a==='pe-save') {
    if (s) {pe.sid=null;return changed();}
    if (!saveManualDraft(pe)) return fail(pe.err);
    const missing=manualSummary(pe.p).empty;
    if (missing.length) return fail('Ajoute un exercice dans chaque séance vide · '+missing.join(', '));
    if (pe.p.start<today()) return page('settings');
    const errors=validateProgram(pe.p);
    if(errors.length) return fail(errors[0]);
    return page('manual-review');
  }
  if (pe.manual && a==='pe-close') {
    if (!saveManualDraft(pe)) return fail(pe.err);
    ui.pe=null;ui.progOk='Brouillon enregistré sur cet appareil.';return render();
  }
  if (pe.manual && a==='pe-launch') {
    const p=pe.p;
    if (p.start===today() && Object.entries(db.logs).some(([k,l])=>k.startsWith(wk()+'|') && l.start && !l.done) && !confirm('Une séance a été commencée cette semaine. Elle restera dans le calendrier mais tu devras revenir au programme précédent pour la terminer. Continuer ?')) return;
    if (p.start<today()) return page('settings');
    if (!validManualDraft(p) || validateProgram(p).length) return fail('Vérifie les séances avant de démarrer.');
    const later=p.start>today(), cancelEdit=db.pendingEdit && db.pendingEdit.date>=p.start;
    const message=(later?'Programmer':'Activer')+' « '+p.name+' » le '+frDate(p.start)+' ?'+
      (db.next?' Le cycle planifié « '+db.next.name+' » sera remplacé.':'')+
      (cancelEdit?' Les modifications différées seront annulées.':'');
    if (!confirm(message)) return;
    const old=db;
    try {
      db=JSON.parse(JSON.stringify(old));
      delete db.manualDraft;
      if (cancelEdit) delete db.pendingEdit;
      if(later) { db.next=p;save(); }
      else useProgram(p);
    } catch {
      db=old;applyProgram();return fail('Enregistrement impossible. Le brouillon et le programme sont conservés.');
    }
    ui.pe=null;ui.progErr=[];ui.progOk=later?'Démarrage prévu le '+frDate(p.start)+'.':'Programme activé.';
    ui.tab='dash';ui.peek=false;window.scrollTo(0,0);return render();
  }
  if (a === 'pe-back') { if (pe.panel==='copy') pe.sid=null; return page(['add','custom'].includes(pe.panel)?'catalog':null); }
  if (a === 'pe-order') {
    const i=+t.dataset.v, j=i+Number(t.dataset.d), list=pe.p.sessions;
    if (list[j]) [list[i],list[j]]=[list[j],list[i]];
    return peSet(pe.p);
  }
  if (a === 'pe-copy') pe.sid=t.dataset.v;
  if (['pe-create','pe-copy','pe-rename','pe-catalog'].includes(a)) return page(a.slice(3));
  if (a === 'pe-name-ok') {
    const name=$('#peName').value.trim(), day=$('#peDay').value;
    if (!name || name.length>80) return fail('Donne un nom de 1 à 80 caractères.');
    if (pe.panel==='rename') {
      s.name=name;
      if (day==='') delete s.dow;
      else { s.dow=Number(day); pe.p.customDays=true; }
    } else {
      const id='s-'+crypto.randomUUID().slice(0,18);
      pe.sid=editorSession(pe.p,s,id,name,day).id;
    }
    return changed();
  }
  if (a === 'pe-delete' || a === 'pe-remove') {
    const whole=a==='pe-delete';
    if (whole && pe.p.sessions.length===1) return fail('Garde au moins une séance.');
    if (!confirm('Retirer « '+(whole?s.name:e.n)+' » du programme ? Les performances sont conservées.')) return;
    removePart(pe.p,s,whole?null:pe.i);
    if (whole) pe.sid=null;
    return changed();
  }
  if (a==='pe-custom') return page('custom');
  if (a==='pe-custom-ok') {
    const field=k=>$('#pc'+k).value, checks=k=>Array.from(document.querySelectorAll('input[name="pc'+k+'"]:checked'),x=>x.value);
    const x=personalExercise('perso-'+crypto.randomUUID().slice(0,20)+(field('Unit')==='aid'?AID:''),{
      name:field('Name'),muscle:field('Muscle'),kind:field('Kind'),seconds:field('Unit')==='s',
      sets:+field('Sets'),min:+field('Min'),max:+field('Max'),rest:+field('Rest'),step:+field('Step'),
      joints:checks('Joint'),patterns:checks('Pattern')
    });
    if (!x) return fail('Vérifie le nom, le muscle, les séries, le repos et la fourchette (1–100 reps ou 5–600 s). Palier de plus de 0 à 20 kg en répétitions.');
    s.ex.push(x); pe.i=s.ex.length-1; pe.pick=null; return page(null);
  }
  if (a==='pe-add') {
    pe.c=[...CATALOGUE,...personalList()].find(x=>x.id===t.dataset.v);
    return page('add');
  }
  if (a==='pe-insert') {
    const n=Number($('#peCount').value), c=pe.c;
    if (!isInt(n,1,10)) return fail('Choisis de 1 à 10 séries.');
    if ((!c.id.startsWith('perso-') && editorStatus(c,db.profile,profTags(),pe.manual?1:week())) || s.ex.some(x=>x.id===c.id)) return fail('Exercice indisponible.');
    const x=c.id.startsWith('perso-') ? {...c,s:n} : toProgramEx(c,n,LIBRARY.BLOCKS,profTags()), last=lastReference(db.logs,c.id);
    x.separate=true;
    if (last && $('input[name="peRef"]:checked')?.value==='resume') {
      const range=manualRange(x).join('-');
      if (!canResume(last,n,range))
        return fail('Séries ou fourchette différentes. Ajuste le format ou choisis de recommencer.');
      x.resumeSid=last.sid; x.resumeUntil=last.key;
    } else x.since=wk();
    s.ex.push(x); pe.i=s.ex.length-1; pe.pick=null;
    page(null);
    $('.pe-ex:last-of-type')?.scrollIntoView({block:'center'});
    return;
  }
  if (a==='pe-confirm') {
    const when=$('input[name="peWhen"]:checked')?.value;
    if (!when) return fail('Choisis une date disponible.');
    const date=addDays(wk(),7);
    if (when==='later') {
      if (db.next && db.next.start<=date) return fail('Le nouveau cycle commence avant cette date.');
      db.pendingEdit={date,program:pe.p};
      ui.progOk='Modifications prévues le '+frDate(date)+'.';
    } else {
      if (editorWeek(db.logs,wk(),db.program,pe.p).locked) return fail('Cette séance a déjà commencé.');
      installEdit(db,pe.p,wk());
      ui.sid=ui.open=ui.chartEx=null;
      ui.progOk='Programme modifié. Tes performances sont conservées.';
    }
    ui.pe=null; ui.progErr=[]; save(); applyProgram(); render();
    $('[data-a=pe-open]')?.scrollIntoView({block:'center'});
    return;
  }
  if (a === 'pe-close') { if (!peDirty() || confirm('Quitter sans enregistrer tes changements ?')) { ui.pe = null; render(); } }
  else if (a === 'pe-sessions') { Object.assign(pe, { sid: null, i: null, pick: null, msg: '', err: '' }); render(); }
  else if (a === 'pe-ses') { Object.assign(pe, { sid: t.dataset.v, i: null, pick: null, msg: '', err: '' }); window.scrollTo(0, 0); render(); }
  else if (a === 'pe-ex') { const k = +t.dataset.v; Object.assign(pe, { i: pe.i === k ? null : k, pick: null, msg: '', err: '' }); render(); }
  else if (a === 'pe-move') {
    const k = +t.dataset.v, d = +t.dataset.d, r = moveEx(pe.p, pe.sid, k, d);
    if (!r) return;
    if (pe.i === k) pe.i = k + d; else if (pe.i === k + d) pe.i = k;
    pe.pick = null;
    peSet(r.p, r.split.length ? `Superset séparé : ${r.split.join(', ')}.` : '');
    // Le bouton suit l'exercice déplacé : le focus aussi (clavier, lecteur d'écran)
    const b = document.querySelector(`[data-a=pe-move][data-v="${k + d}"][data-d="${d}"]`) || document.querySelector(`[data-a=pe-ex][data-v="${k + d}"]`);
    if (b) b.focus();
  }
  else if (a === 'pe-pick') { pe.pick = +t.dataset.v; render(); }
  else if (a === 'pe-pair') {
    const rest = Number($('#peRest').value);
    if (!Number.isInteger(rest) || rest < 10 || rest > 600) { pe.err = 'Repos du superset : de 10 à 600 secondes.'; return render(); }
    const q = setPair(pe.p, pe.sid, +t.dataset.v, rest);
    pe.pick = null;
    if (!q) { pe.err = 'Superset impossible : le programme obtenu ne serait pas valide.'; return render(); }
    peSet(q);
  }
  else if (a === 'pe-unpair') peSet(setPair(pe.p, pe.sid, +t.dataset.v, null) || null, 'Superset séparé.');
  else if (a === 'pe-link') {
    const q = JSON.parse(JSON.stringify(pe.p)), list = new Set(q.linked || []);
    if (!t.checked) list.delete(t.dataset.ex);
    else {
      for (const session of q.sessions) for (const item of session.ex) if (item.id===t.dataset.ex) {
        delete item.separate; delete item.resumeSid; delete item.resumeUntil; delete item.since; delete item.formatChanged;
      }
      list.add(t.dataset.ex);
    }
    q.linked = [...list];
    peSet(cleanLinked(q));
  }
  else if (a === 'pe-warm-own') peSet(editEx(pe.p, pe.sid, pe.i, { warm: warmupFor(s.ex, pe.i).map(x => ({ reps: parseInt(x.reps, 10), pct: x.pct, rest: x.rest })) }));
  else if (a === 'pe-warm-add') { const last = e.warm[e.warm.length - 1] || { reps: 10, pct: 0.5, rest: 60 }; peSet(editEx(pe.p, pe.sid, pe.i, { warm: [...e.warm, { ...last }] })); }
  else if (a === 'pe-warm-del') peSet(editEx(pe.p, pe.sid, pe.i, { warm: e.warm.filter((x, j) => j !== +t.dataset.w) }));
  else if (a === 'pe-warm-auto') peSet(editEx(pe.p, pe.sid, pe.i, { warm: null }));
  else if (a === 'pe-save') {
    // Valeur refusée pendant ce même toucher (le champ quitté) : on n'enregistre pas, le message reste visible
    if (!peDirty() || pe.err) return;
    const err = validateProgram(pe.p);
    if (err.length) { pe.err = 'Programme refusé : ' + err[0]; return render(); }
    page('review');
  }
}

// ---------- Créer un programme ----------
// ui.gen = { equipment, refused, morpho, zones, start, res } ; res = aperçu (null : questions). morpho : réponses au questionnaire (MORPHO de catalogue.js). Cases natives, sans nouveau rendu : la position et le focus restent
// cycle : nouveau cycle. Dernière semaine : lundi prochain, pour finir la semaine allégée
function openGen(cycle) {
  const saved = db.profile || ui.genSaved || {};
  const morpho = { ...saved.morpho };
  // Question « Ischios en retard » remplacée par Ischios prioritaires (28/11/2026)
  if (morpho.ischios === 'oui' && !(morpho.prio || []).length) morpho.prio = ['ischios'];
  delete morpho.ischios;
  ui.gen = { equipment: saved.equipment || Object.keys(EQUIPMENT), refused: saved.refused || [], morpho, zones: true, sexe: db.profile ? db.profile.sexe : ui.setup.sexe, start: !db.profile ? ui.setup.start || nextMonday() : cycle && cycleState(wk(), db.shifts) === 'last' ? addDays(wk(), 7) : P.generated && !cycle ? P.start : nextMonday(), res: null };
}

function viewGen() {
  const g = ui.gen;
  if (g.res) return viewGenPreview(g.res);
  const all = Object.keys(EQUIPMENT), chk = (k, v, label, on) => `<label class="chk"><span>${esc(label)}</span><input type="checkbox" data-g="${k}" value="${v}" ${on ? 'checked' : ''}></label>`;
  let h = `<div class="gen"><h1 tabindex="-1">${g.keep ? 'Mes réponses' : db.profile ? 'Créer un programme' : 'Adapter le programme'}</h1><div class="mut">${g.keep ? 'Elles servent à classer les exercices. Ton programme ne change pas.' : 'Upper/Lower : 4 séances par semaine, 24 semaines, prise de muscle, en salle.'}</div>`;
  h += `<h2>Mon corps</h2><div class="card"><div class="mut" style="margin-bottom:8px">Réponds à ce que tu sais. « Je ne sais pas » ne change rien au programme.</div>`;
  MORPHO.cards.forEach((c, ci) => { h += `<details><summary><span>${esc(c.name)}</span><span class="mut" data-gm="${ci}">${answered(c, g.morpho)}</span></summary>${c.q.map(q => viewQuestion(q, g.morpho[q.id])).join('')}${c.q.some(q => q.id === 'trapezes') ? viewPrio(g.morpho) : ''}${ci === MORPHO.cards.length - 1 ? '<div class="mut" style="padding:8px 0">Données de santé : elles restent sur ce téléphone et dans tes sauvegardes.</div>' : ''}</details>`; });
  const miss = all.length - g.equipment.length;
  h += `</div><h2>Ma salle</h2><div class="card"><details><summary><span>Il manque quelque chose dans ma salle</span><span class="mut" data-gq>${miss ? miss + ' manquant' + (miss > 1 ? 's' : '') : ''}</span></summary><div role="group" aria-label="Mon matériel">${chk('all', '', 'Salle complète (tout)', g.equipment.length === all.length)}${all.map(k => chk('eq', k, EQUIPMENT[k], g.equipment.includes(k))).join('')}</div></details></div>`;
  h += `<h2>Exercices refusés</h2><div class="card"><div class="mut" style="margin-bottom:8px">Facultatif. Coche ceux que tu ne veux pas faire.</div>`;
  for (const m of Object.keys(MUSCLES)) {
    const list = CATALOGUE.filter(e => mainMuscle(e) === m), n = list.filter(e => g.refused.includes(e.id)).length;
    if (list.length) h += `<details><summary><span>${esc(MUSCLES[m])}</span><span class="mut" data-gn="${m}">${n ? n + ' refusé' + (n > 1 ? 's' : '') : ''}</span></summary>${list.map(e => chk('ref', e.id, e.n, g.refused.includes(e.id))).join('')}</details>`;
  }
  h += `</div>`;
  if (db.profile && !g.keep) h += `<label class="mut" style="display:block">Date de début<input type="date" data-gs value="${esc(g.start)}" style="min-height:44px"></label>`;
  return h + `<div class="err" role="alert" id="err-gen">${esc(ui.err.gen || '')}</div><button class="primary" style="width:100%;margin-top:10px" data-a="${g.keep ? 'gen-keep">Enregistrer mes réponses' : 'gen-preview">Voir le programme'}</button><button class="ghost" style="width:100%;margin-top:8px" data-a="gen-close">Annuler</button></div>`;
}

// Une question : boutons à choix unique avec « Je ne sais pas », ou cases pour les antécédents
function viewQuestion(q, v) {
  if (q.multi) return `<fieldset class="mq"><legend>${esc(q.label)}</legend><div class="mut">${esc(q.help)}</div>${q.opts.map(([k, l]) => `<label class="chk"><span>${esc(l)}</span><input type="checkbox" data-g="mqm" data-q="${q.id}" value="${k}" ${(v || []).includes(k) ? 'checked' : ''}></label>`).join('')}</fieldset>`;
  return `<fieldset class="mq"><legend>${esc(q.label)}</legend><div class="mut">${esc(q.help)}</div><div class="seg">${[...q.opts, ['', 'Je ne sais pas']].map(([k, l]) => `<label><input type="radio" name="mq-${q.id}" data-g="mq" data-q="${q.id}" value="${k}" ${(v || '') === k ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></fieldset>`;
}
// Muscles prioritaires : cases dans l'ordre du clic, 2 au plus, trapèzes bloqués si « Trapèzes dominants »
function viewPrio(m) {
  const Q = MORPHO.priority, list = m.prio || [];
  return `<fieldset class="mq"><legend>Muscles prioritaires</legend><div class="mut">Facultatif, ${Q.max} au plus. Le premier coché passe en premier.</div>${Object.keys(Q.high).map(k => `<label class="chk"><span>${esc(MUSCLES[k])} <b class="c" data-pn="${k}">${list.includes(k) ? 'n° ' + (list.indexOf(k) + 1) : ''}</b></span><input type="checkbox" data-g="prio" value="${k}" ${list.includes(k) ? 'checked' : prioOff(k, m) ? 'disabled' : ''}></label>`).join('')}<div class="mut" data-pmax aria-live="polite"></div></fieldset>`;
}
// Case désactivée : déjà 2 muscles, ou muscle bloqué par une réponse (trapèzes dominants)
function prioOff(k, m) { const Q = MORPHO.priority; return (m.prio || []).length >= Q.max || (!!Q.blocked[k] && morphoTags(m, MORPHO).includes(Q.blocked[k])); }
// Numéros et cases désactivées, sans nouveau rendu (le focus reste)
function syncPrio() {
  const Q = MORPHO.priority, m = ui.gen.morpho, list = m.prio || [], full = list.length >= Q.max;
  document.querySelectorAll('[data-g=prio]').forEach(b => {
    const k = b.value;
    b.disabled = !b.checked && prioOff(k, m);
    $(`[data-pn=${k}]`).textContent = list.includes(k) ? 'n° ' + (list.indexOf(k) + 1) : '';
  });
  $('[data-pmax]').textContent = full ? `${Q.max} au plus : décoche un muscle pour en choisir un autre.` : '';
}
function answered(c, m) { const n = c.q.filter(q => q.multi ? (m[q.id] || []).length : m[q.id]).length; return n ? n + ' réponse' + (n > 1 ? 's' : '') : ''; }
// Zones à suivre au check-in pour les antécédents cochés, sauf celles déjà suivies (même articulation seule)
function antZones(tags, have = []) {
  return tags.filter(t => MORPHO.zones[t] && !have.some(z => z.tags.length === 1 && z.tags[0] === MORPHO.zones[t][1]))
    .map(t => ({ id: 'z' + Date.now().toString(36) + t.slice(4), label: MORPHO.zones[t][0], tags: [MORPHO.zones[t][1]] }));
}

function viewGenPreview({ program, low, short, why, zones }) {
  let h = `<div class="gen"><h1 tabindex="-1">Aperçu</h1><div class="mut" style="margin-bottom:12px">${esc(program.name)} · début le ${esc(frDate(program.start))}. Reps du premier bloc.</div>`;
  if (short.length) h += `<div class="banner mid" role="status">${short.map(x => `${esc(MUSCLES[x.m])} : ${fmt(x.v)} séries par semaine au lieu de ${fmt(x.high)} (plafond de 22 séries par séance, ou exercice impossible).`).join('<br>')}</div>`;
  if (low.length) h += `<div class="banner mid" role="status">${low.map(x => x.v ? `${esc(MUSCLES[x.m])} : ${fmt(x.v)} séries par semaine au lieu de ${fmt(x.base)}.` : `${esc(MUSCLES[x.m])} : aucun exercice possible avec tes réponses.`).join('<br>')}</div>`;
  h += `<h2>Ce qui change pour toi</h2><div class="card">${why.length ? why.map(w => `<div style="padding:5px 0">${esc(w.txt)}<div class="mut">${w.tags.map(t => esc(MORPHO.labels[t] || t)).join(', ')}</div></div>`).join('') : '<div class="mut">Rien : c\'est le programme de base.</div>'}</div>`;
  if (program.advice) h += `<h2>Conseils</h2><div class="card">${program.advice.map(a => `<div style="padding:5px 0">${esc(a.t)}</div>`).join('')}</div>`;
  for (const s of program.sessions) h += `<h2>${esc(s.name)}</h2><div class="card">${s.ex.map(e => `<div style="padding:5px 0"><div class="row"><span>${esc(e.n)}</span><span class="mut" style="white-space:nowrap">${e.s} × ${(cycleRange(program.mesos[0],e)||e.r).join('-')}</span></div>${e.note ? `<div class="mut">${esc(e.note)}</div>` : ''}${e.extra ? `<div class="mut">+${e.extra.s} série semaines ${e.extra.from} à ${e.extra.to}</div>` : ''}</div>`).join('')}</div>`;
  if (zones.length) h += `<div class="card" style="margin-top:12px"><label class="chk" style="border:0"><span>Suivre ${esc(zones.map(z => z.label.toLowerCase()).join(', '))} au check-in après chaque séance</span><input type="checkbox" data-g="zones" ${ui.gen.zones ? 'checked' : ''}></label></div>`;
  return h + `<div class="mut" style="margin:12px 0">Ce programme ne remplace pas un avis médical. En cas de douleur ou de doute, demande à un professionnel de santé.</div><button class="primary" style="width:100%" data-a="gen-accept">Accepter ce programme</button><button style="width:100%;margin-top:8px" data-a="gen-edit">Modifier mes réponses</button><button class="ghost" style="width:100%;margin-top:8px" data-a="gen-close">Annuler</button></div>`;
}

// Zones des antécédents ajoutées si la case est cochée : { trackedZones } ou rien
function keepZones() {
  const { res, zones } = ui.gen;
  return zones && res.zones.length ? { trackedZones: cleanZones([...((db.profile || {}).trackedZones || []), ...res.zones]) } : {};
}

// Change d'étape : haut de page et focus sur le titre
function showGen() { render(); window.scrollTo(0, 0); $('#view h1').focus(); }

// Premier lancement : création du profil en 5 pages (ui.setup.step), une question par page
const SETUP_STEPS = 5;
const field = 'width:100%;min-height:44px;font:inherit;font-size:17px;color:var(--txt);background:var(--bg);border:1px solid var(--field);border-radius:8px;padding:8px';
function viewSetup() {
  const s = ui.setup, n = s.step || 1;
  const lost = localStorage.getItem(KEY + '-secours') ? `<div class="banner high">Des données enregistrées sur ce téléphone n'ont pas pu être lues. Elles sont gardées de côté, rien ne les efface.<button style="width:100%;min-height:44px;margin-top:8px" data-a="secours">Télécharger ces données</button></div>` : '';
  const err = `<div class="err" role="alert">${esc(ui.err.setup || '')}</div>`;
  const next = `<div class="bottom"><button class="primary" style="flex:1" data-a="setup-next">Suivant</button></div>`;
  let h = `<div class="gen"><div class="row" style="min-height:44px">${n > 1 ? `<button class="ghost" data-a="setup-back" style="min-height:44px">‹ Retour</button>` : '<span></span>'}<span class="mut">Étape ${n} sur ${SETUP_STEPS}</span></div>
  <div class="bar" role="progressbar" aria-label="Progression" aria-valuemin="1" aria-valuemax="${SETUP_STEPS}" aria-valuenow="${n}" style="margin:6px 0 18px"><div style="width:${n / SETUP_STEPS * 100}%"></div></div>`;
  if (n === 1) h += `<h1 tabindex="-1">Faisons connaissance</h1>${lost}<div class="mut" style="margin-bottom:14px">Tes données restent sur ce téléphone.</div>
    <div class="disp" style="margin-bottom:10px">Tu es un homme ou une femme ?</div>
    <div class="mut" style="margin-bottom:10px">Sert au corps affiché et au calcul de la masse grasse.</div>
    <div class="row" role="group" aria-label="Sexe">${[['h', 'Un homme'], ['f', 'Une femme']].map(([v, l]) => `<button style="flex:1;min-height:56px" class="${s.sexe === v ? 'on-sel' : ''}" aria-pressed="${s.sexe === v}" data-a="pick-sex" data-k="s" data-v="${v}">${l}</button>`).join('')}</div>
    ${err}<button class="ghost" style="width:100%;margin-top:28px" data-a="import-btn">J'ai déjà une sauvegarde</button><input type="file" accept="application/json" id="importFile" hidden>
    ${ui.err.imp ? `<div class="err">${esc(ui.err.imp)}</div>` : ''}`;
  else if (n === 2) h += `<h1 tabindex="-1">Comment t'appelles-tu ?</h1><label class="mut" style="display:block">Prénom<input type="text" data-s="prenom" value="${esc(s.prenom || '')}" maxlength="40" autocomplete="given-name" style="${field}"></label>${err}${next}`;
  else if (n === 3) h += `<h1 tabindex="-1">Ta taille et ton poids</h1><div class="grid2"><label class="mut">Taille (cm)<input type="number" inputmode="numeric" data-s="taille" value="${esc(s.taille || '')}" placeholder="175"></label><label class="mut">Poids (kg), facultatif<input type="number" inputmode="decimal" step="0.1" data-s="poids" value="${esc(s.poids || '')}" placeholder="70"></label></div><div class="mut" style="margin-top:8px">Le poids devient ta première mensuration.</div>${sinceField(s.since, 's')}${err}${next}`;
  else if (n === 4) h += `<h1 tabindex="-1">Quand veux-tu commencer ?</h1><label class="mut" style="display:block">Date de début du programme<input type="date" data-s="start" value="${esc(s.start || '')}" style="min-height:44px"></label><div class="mut" style="font-size:13px;margin-top:6px">Les semaines vont du lundi au dimanche.</div>${err}${next}`;
  else h += `<h1 tabindex="-1">Quel programme ?</h1>${viewProgramCard()}${err}<div class="bottom"><button class="primary" style="flex:1" data-a="setup-save">Commencer</button></div>`;
  return h + '</div>';
}
// Change de page : haut de page, focus sur le titre
function showSetup(n) { delete ui.err.setup; ui.setup.step = n; if (n === 4) ui.setup.start = ui.setup.start || defaultStart('s'); showGen(); }

// Prénom refusé : animation en boucle, rien d'autre. Recharger l'appli pour réessayer (choix de l'utilisateur)
// Animation de fin de séance (après le check-in s'il y a des zones suivies), puis Accueil. Un toucher la ferme
const BELL = 'M531 572H575Q631 572 631 628V1302Q631 1358 575 1358H531Q475 1358 475 1302V628Q475 572 531 572ZM1357 572H1401Q1457 572 1457 628V1302Q1457 1358 1401 1358H1357Q1301 1358 1301 1302V628Q1301 572 1357 572ZM354 677H386Q438 677 438 729V1201Q438 1253 386 1253H354Q302 1253 302 1201V729Q302 677 354 677ZM1546 677H1578Q1630 677 1630 729V1201Q1630 1253 1578 1253H1546Q1494 1253 1494 1201V729Q1494 677 1546 677ZM241 886H266V1045H241Q193 1045 193 997V934Q193 886 241 886ZM1666 886H1691Q1739 886 1739 934V997Q1739 1045 1691 1045H1666ZM667 886H1266V1045H667Z';
const FIN_MARK = {
  done: '<path class="m" d="M716 1560l200 190 360-380" pathLength="1"/><g class="s"><circle cx="560" cy="1450" r="34"/><circle cx="1420" cy="1420" r="40"/><circle cx="640" cy="1800" r="26"/><circle cx="1330" cy="1760" r="30"/></g>',
  warn: '<g class="m"><rect x="911" y="1380" width="110" height="290" rx="55"/><circle cx="966" cy="1760" r="60"/></g>',
  pain: '<g transform="rotate(-30 966 1600)"><g class="m"><rect x="716" y="1490" width="500" height="220" rx="110"/><rect x="886" y="1510" width="160" height="180" rx="20" class="p"/></g></g>'
};
function celebrate(l) {
  const current = sessionState();
  const n = finishNote((db.profile.trackedZones || []).map(z => ({ a: (l.checkin || {})[z.id], before: zoneState(z) })), light(wk()));
  const kg = Math.round(sessionTonnage(current.exs, l, e => plannedSets(wk(), e))), cmp = weightCompare(kg);
  const kgTxt = v => v.toLocaleString('fr-FR') + ' kg', cmpTxt = cmp ? '≈ ' + cmp.map(p => `${p.n} ${p.label}`).join(' + ') : '';
  // Compteur visible masqué au lecteur d'écran (il lirait « 0 kg ») : total final dans .sr
  const ton = kg ? `<span class="ton" aria-hidden="true">Tu as soulevé<b data-kg>0 kg</b>${cmp ? `<span class="cmp">${cmp.map((p, i) => `<span class="cp">${i ? '+ ' : '≈ '}<span class="ico">${p.icon}</span> ${p.n} ${p.label}</span>`).join(' ')}</span>` : ''}</span><span class="sr">Tu as soulevé ${kgTxt(kg)} ${cmpTxt}</span>` : '';
  const o = document.createElement('button');
  o.className = 'fin ' + n.kind;
  o.innerHTML = `<svg viewBox="150 250 1632 1650" aria-hidden="true"><path class="bell" d="${BELL}"/>${FIN_MARK[n.kind]}</svg><span class="disp">${n.title}</span>${ton}${n.text.map(t => `<span>${t}</span>`).join('')}<span class="mut">Toucher pour continuer</span>`;
  let raf;
  const close = () => { cancelAnimationFrame(raf); o.remove(); };
  o.addEventListener('click', close);
  setTimeout(close, (n.text.length ? 6000 : 2500) + (kg ? 2500 : 0));
  if (kg) {
    // Part de 0 après le lever de l'haltère (0,8 s), monte en 1,5 s en ralentissant ; direct si animations réduites
    const b = o.querySelector('[data-kg]'), still = matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now() + 800;
    const step = now => { const t = still ? 1 : Math.max(0, Math.min(1, (now - t0) / 1500)); b.textContent = kgTxt(Math.round(kg * (1 - (1 - t) ** 3))); if (t < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }
  ui.tab = 'dash'; ui.focus = false; ui.open = null;
  render(); window.scrollTo(0, 0);
  document.body.append(o); o.focus();
}

function viewBlocked() { return `<div style="min-height:80vh;display:flex;align-items:center;justify-content:center"><img src="icone-doigt.svg" alt="Prénom refusé" style="width:min(80vw,420px);height:auto"></div>`; }

// Partager : menu du téléphone (WhatsApp, SMS, mail…), sinon lien copié
async function shareFood(f) {
  const url = location.origin + location.pathname + '#partage=' + shareCode(f);
  const text = `${f.recipe ? 'Recette' : 'Aliment'} « ${f.name} » pour Suivi muscu. Touche le lien, ou copie tout ce message dans Mes aliments › Coller un partage reçu :`;
  try {
    if (navigator.share) await navigator.share({ title: f.name, text, url });
    else { await navigator.clipboard.writeText(text + ' ' + url); Object.assign(ui.nutri, { libMsg: 'Lien copié : colle-le dans un message.', shareOut: '' }); render(); }
  } catch (e) {
    // Ni menu de partage ni copie (navigateur qui bloque) : message affiché, à copier à la main
    if (e.name !== 'AbortError') { Object.assign(ui.nutri, { libMsg: 'Copie ce message (lien compris) et envoie-le.', shareOut: text + ' ' + url }); render(); $('[data-sout]').select(); }
  }
}
// Ouverture par un lien de partage : aperçu dans Nutrition, puis lien retiré de l'adresse
function openShareLink() {
  if (!location.hash.includes('partage=')) return;
  const f = readShare(location.hash, 'm' + Date.now().toString(36));
  history.replaceState({ d: navDepth }, '', location.pathname + location.search);
  ui.tab = 'nutri'; Object.assign(ui.nutri, f ? { shareIn: f } : { shareIn: null, lib: true, libMsg: 'Ce lien de partage est abîmé : demande à la personne de le renvoyer.' });
}
window.addEventListener('hashchange', () => { if (location.hash.includes('partage=')) { navDepth++; openShareLink(); render(); } });
function downloadJson(obj, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
  const l = document.createElement('a'); l.href = url; l.download = name; l.click(); URL.revokeObjectURL(url);
}

const appVersion = new URL(document.currentScript.src).searchParams.get("v");
function viewProf() {
  const nLogs = Object.values(db.logs).filter(l => l.done).length;
  const pr = db.profile, zones = pr.trackedZones || [], sec = PROF_SECS[ui.profSec];
  if (!sec) return `<div class="row"><h1>Profil</h1><span class="pill">Version ${esc(appVersion)}</span></div><div class="mut" style="margin-bottom:14px">${nLogs} séance${nLogs > 1 ? 's' : ''} terminée${nLogs > 1 ? 's' : ''} · début le ${esc(frDate(P.start))}</div><div class="ptiles">${profTile('me', 'prof-sec', [pr.prenom, pr.taille + ' cm', pr.sexe === 'f' ? 'Femme' : 'Homme'].map(esc).join(' · '))}${profTile('zones', 'prof-sec', zones.length ? zones.map(z => esc(z.label)).join(', ') : 'Aucune zone')}${profTile('knees', 'prof-sec', planOn() ? `Programme guidé · étape ${stepId(planOn().level, planOn().step)}` : db.rehab?.on ? `Phase ${db.rehab.phase + 1} · ${db.rehab.ids.length} exercice${db.rehab.ids.length > 1 ? 's' : ''}` : 'Facultatif, désactivé')}${profTile('prog', 'prof-sec', esc(P.name))}${profTile('cal', 'prof-sec', shiftCount() ? `Décalé de ${shiftCount()} sem.` : 'Décalage des semaines')}${profTile('nutri', 'prof-sec', 'Objectifs nutritionnels')}${profTile('save', 'prof-sec', 'Exporter et importer les données')}${profTile('reset', 'reset', 'Effacer toutes les données')}${profTile('trial', 'trial-start', 'Programme par défaut, rien n\'est enregistré')}</div>`;
  const body = {
    me: () => `<div class="card">${profileFields(ui.profDraft || pr, 'p')}${ui.err.prof ? `<div class="err">${esc(ui.err.prof)}</div>` : ''}<button class="primary" style="width:100%;margin-top:10px" data-a="prof-save">Enregistrer le profil</button></div>`,
    zones: viewZones, knees: viewKnees, prog: viewProgramCard,
    nutri: () => `<div class="card">${viewNutriGoals(db.macroGoal || {}, pr.nutriGoal)}</div>`,
    cal: () => `<div class="card"><div class="row"><span>Décalage</span><b>${shiftCount()} semaine${shiftCount() > 1 ? 's' : ''}</b></div><div class="mut" style="margin:6px 0 10px">Après des séances ratées (fêtes) ou une semaine allégée anticipée, décale d'une semaine : le programme reprend la semaine précédente, tes séances déjà faites ne bougent pas.</div><div class="row"><button data-a="shift" data-d="-1" style="flex:1">Annuler le dernier</button><button data-a="shift" data-d="1" style="flex:1">+ 1 semaine</button></div></div>`,
    save: () => `<div class="card"><div class="mut" style="margin-bottom:10px">Tes données restent sur ce téléphone. Exporte-les chaque semaine : si l'appli est supprimée, elles sont perdues.${db.rehab ? ' Le fichier contient tes notes de douleur, des données de santé : range-le dans un espace personnel.' : ''}</div><div style="margin-bottom:10px">Dernier export : ${db.saved ? esc(frDate(db.saved)) : 'aucun noté'}</div><div class="row"><button data-a="export" style="flex:1">Exporter</button><button style="flex:1" data-a="import-btn">Importer</button><input type="file" accept="application/json" id="importFile" hidden></div>${ui.err.imp ? `<div class="err">${esc(ui.err.imp)}</div>` : ''}</div>`
  }[ui.profSec]();
  // Le titre de la sous-page remplace le <h2> des cartes partagées avec le premier lancement
  return `<div class="row" style="margin-bottom:8px"><button class="ghost" data-a="prof-back" aria-label="Retour au profil" style="padding:4px 10px;font-size:22px;min-width:44px">‹</button><h1 tabindex="-1" style="flex:1;margin:0">${sec.t}</h1></div>${body.replace(/^<h2>[^<]*<\/h2>/, '')}`;
}

// Tuiles de l'onglet Profil : titre et icône (traits 24 × 24, même style que la barre d'onglets)
const PROF_SECS = {
  me: { t: 'Mon profil', i: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>' },
  zones: { t: 'Zones suivies', i: '<circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M6 6l3.5 3.5M18 18l-3.5-3.5"/>' },
  knees: { t: 'Suivi des genoux', i: '<path d="M8 3v6a4 4 0 0 0 1 3l1 1v8M16 3v5a5 5 0 0 1-1 3l-1 2v8"/><circle cx="12" cy="11.5" r="2"/>' },
  prog: { t: 'Programme', i: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4M9 10h6M9 14h6M9 18h3"/>' },
  cal: { t: 'Calendrier', i: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' },
  nutri: { t: 'Nutrition', i: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 8h3"/>' },
  save: { t: 'Sauvegarde', i: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4 4 0 0 1-1 9M12 11v8M9 16l3 3 3-3"/>' }
};
const PROF_LINKS = {
  reset: { t: 'Réinitialiser', i: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>' },
  trial: { t: 'Séance d\'essai', i: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>' }
};
function profTile(k, a, sub) {
  const s = PROF_SECS[k] || PROF_LINKS[k];
  return `<button class="ptile${PROF_LINKS[k] ? ' wide' : ''}${k === 'reset' ? ' danger' : ''}" data-a="${a}" data-v="${k}"><span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${s.i}</svg></span><span class="pt"><b>${s.t}</b><span class="mut">${sub}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
}

// ---------- Séance d'essai ----------
// Programme neutre en semaine 1, avec le profil de l'utilisateur. Un seul écran (Séance) : export, import et réinitialisation hors d'atteinte
function startTrial() {
  const real = db;
  db = { ...blank(), profile: { ...JSON.parse(JSON.stringify(real.profile)), start: null }, program: neutralProgram(sex(), mondayOf(today())) };
  trial = real;
  switchTrial('work');
}
function endTrial() {
  stopHold();  // avant de rendre les vraies données : il écrit dans db
  db = trial; trial = null;
  switchTrial('prof');
}
function switchTrial(tab) {
  applyProgram();
  Object.assign(ui, { tab, sid: null, open: null, focus: false, chartEx: null, err: {}, rest: null, restEnd: 0, swap: null, swapPick: null, profDraft: null });
  sayRest(''); render(); window.scrollTo(0, 0);
}
const trialBar = () => `<div class="banner info row trialbar"><span><b>Séance d'essai</b><br>Rien n'est enregistré</span><button data-a="trial-end">Quitter l'essai</button></div>`;

// ---------- Rendu et événements ----------
// Brouillon du profil : garde la saisie tant qu'elle n'est pas enregistrée
function draft(k) { return k === 's' ? ui.setup : (ui.profDraft = ui.profDraft || { ...db.profile }); }

// Change de programme. Même date de début = même programme retouché : on reste à la même semaine.
function useProgram(p) {
  rememberSessions(db);
  const before = progStart();
  if (db.profile && db.program) db.prev = { program: db.program, start: db.profile.start };
  db.oldEx = { ...db.oldEx, ...oldExFrom(db.logs, P, p) };
  db.program = p; db.next = null; delete db.pendingEdit;
  delete db.earlyStart;
  delete db.earlyEdit;
  if (db.profile && (p.manual || progStart() !== before)) db.profile.start = null;
  save(); applyProgram(); ui.sid = null; ui.open = null; ui.chartEx = null; ui.focus = false;
}

// Nouveau cycle accepté pendant la dernière semaine ou après : remplace le programme le jour de son début, pas pendant une séance ouverte
function applyNext() {
  if (ui.drawn !== today()) applyProgram(); // nouveau jour : une séance facultative terminée ne reste pas affichée sans son programme
  if (ui.pe || ui.focus) return;
  if (db.earlyEdit?.date<=today()) delete db.earlyEdit;
  if (db.pendingEdit && db.pendingEdit.date <= today() && !(db.next && db.next.start <= today())) {
    installEdit(db,db.pendingEdit.program,db.pendingEdit.date);
    ui.sid=ui.open=ui.chartEx=null;
    ui.progOk='Modifications planifiées appliquées.';
    save(); applyProgram();
  }
  if (!db.next || db.next.start > today() || ui.focus) return;
  useProgram(db.next); db.profile.start = null; save(); applyProgram();
}

// Affiche une erreur sans redessiner la page (la saisie reste en place)
function showErr(id) { $('#err-' + id).textContent = ui.err[id]; }

// Exercices de la page ouverte (un, ou les deux d'un superset)
function curPage() { const { pages } = sessionState(); return (pages.find(p => p.some(e => e.id === ui.open)) || []).map(e => e.id); }

function render() {
  if(ui.pe?.manual) saveManualDraft(ui.pe);
  applyNext();
  ui.drawn = today();
  ui.guide?.close(); // série validée, page quittée, séance terminée ou annulée
  if (trial) ui.tab = 'work';
  // Chronomètre de série oublié : arrêté (600 s au plus) dès qu'on quitte l'exercice
  if (ui.hold && (ui.tab !== 'work' || !ui.focus || ui.sid !== ui.hold.sid || !curPage().includes(ui.hold.ex))) stopHold();
  const v = ui.blocked ? viewBlocked() : ui.gen ? viewGen() : !db.profile ? viewSetup() : ui.pe ? viewProgEdit() : { dash: viewDash, work: viewWork, nutri: viewNutri, stats: viewStats, prof: viewProf }[ui.tab]();
  $('#view').innerHTML = (trial ? trialBar() : '') + v;
  document.body.classList.toggle('trial', !!trial);
  if(ui.pe?.panel==='settings') manualEnd();
  document.querySelectorAll('nav button').forEach(b => { const on = b.dataset.tab === ui.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  document.body.classList.toggle('focus', ui.blocked || !db.profile || !!ui.pe || (ui.tab === 'work' && !!ui.focus));
  if (ui.rest) ui.rest.next = restNext();
  tick(); keepAwake();
  keepFocus(); syncNav();
}

// ---------- Focus ----------
// Chaque rendu remplace #view : le focus revient sur le même bouton, ou va au titre si l'écran a changé.
// Jamais sur un champ de saisie : le clavier du téléphone s'ouvrirait.
let lastFocus = null, lastScreen = '';
const focusId = e => e.tagName + JSON.stringify({ ...e.dataset });
$('#view').addEventListener('focusin', ev => { lastFocus = ev.target.matches('button,summary,select,input[type=checkbox],input[type=radio]') && Object.keys(ev.target.dataset).length ? focusId(ev.target) : null; });
function keepFocus() {
  const screen = [ui.tab, ui.open, ...levels()].join(), moved = screen !== lastScreen;
  // Fondu entre deux écrans, jamais au premier affichage ; barre du bas laissée fixe
  if (moved && lastScreen && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    document.querySelectorAll('#view>:not(.bottom,.gen),#view>.gen>:not(.bottom)').forEach(e => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' }));
  lastScreen = screen;
  if (!lastFocus || document.activeElement !== document.body) return;
  let el = moved ? null : [...document.querySelectorAll('#view [data-a],#view [data-g],#view [data-kp],#view [data-iso]')].find(e => focusId(e) === lastFocus);
  if (moved && (el = $(ui.tab === 'work' && ui.focus ? '#view .card .disp' : '#view h1'))) el.tabIndex = -1;
  if (el) el.focus({ preventScroll: true });
}
// Fenêtre fermée après un rendu : son bouton d'origine a été remplacé
document.addEventListener('close', () => setTimeout(keepFocus), true);

// ---------- Retour du téléphone ----------
// Écrans ouverts au-dessus de l'Accueil, du plus bas au plus haut : data-a du bouton qui ferme chacun
function levels() {
  const n = ui.nutri, pe = ui.pe, out = [], add = (on, ...a) => { if (on) out.push(...a); };
  if (ui.blocked) return out;
  if (!db.profile) add(true, ...Array(Math.max(0, (ui.setup.step || 1) - 1)).fill('setup-back'));
  else {
    add(ui.tab !== 'dash', trial ? 'trial-end' : 'home');
    add(ui.tab === 'dash' && ui.peek, 'peek');
    add(ui.tab === 'work' && ui.focus, 'back');
    add(ui.tab === 'stats' && ui.report, 'report-close');
    add(ui.tab === 'stats' && !ui.report && ui.calMove, 'cal-cancel');
    add(ui.tab === 'stats' && !ui.report && ui.fiche, 'fiche-close'); add(ui.tab === 'stats' && !ui.report && ui.fiche?.id && !ui.fiche.direct, 'fiche-back');
    add(ui.tab === 'prof' && ui.profSec, 'prof-back');
    add(ui.tab === 'prof' && ui.profSec === 'knees' && ui.kp, 'kp-cancel', ...(ui.kp?.view ? ['kp-fix'] : []));
    if (ui.tab === 'nutri') {
      add(n.mealView, 'nutri-back'); add(n.adding, 'add-back'); add(n.edit, 'edit-cancel'); add(n.lib, 'lib-close'); add(n.lib && n.paste, 'paste-cancel');
      add(n.recipe, 'recipe-cancel'); add(n.recipe && n.recipePick, 'ing-back');
      add(n.form, 'food-cancel'); add(n.food && !n.edit, 'food-close'); add(n.shareIn, 'share-cancel');
    }
  }
  add(ui.guide?.open, 'guide'); // le retour ferme d'abord la fenêtre, même depuis l'accueil
  if (ui.gen) add(true, 'gen-close', ...(ui.gen.res ? ['gen-edit'] : []));
  else if (pe) {
    add(true, 'pe-close'); add(pe.sid, 'pe-sessions');
    add(pe.panel && (pe.panel !== 'settings' || pe.manual), 'pe-back'); add(['add', 'custom'].includes(pe.panel), 'pe-back');
  }
  return out;
}
// Une entrée d'historique par écran ouvert ({ d: rang }) : le retour ferme le dernier avec son propre bouton, donc avec ses confirmations
let navDepth = history.state?.d || 0, navMoving = false;
history.scrollRestoration = 'manual';
function syncNav() {
  if (navMoving) return;
  const d = levels().length;
  if (d < navDepth) { navMoving = true; const back = d - navDepth; navDepth = d; history.go(back); }
  while (d > navDepth) history.pushState({ d: ++navDepth }, '');
}
window.addEventListener('popstate', ev => {
  if (location.hash.includes('partage=')) return;  // lien de partage : traité par hashchange
  navDepth = ev.state?.d || 0;
  if (navMoving) { navMoving = false; return syncNav(); }  // retour demandé par syncNav()
  const dlg = $('dialog[open]'), fin = $('.fin');
  if (dlg) dlg.close(); else if (scan) stopScan(); else if (fin) fin.click();
  else {
    navMoving = true;
    for (let n = levels().length; n > navDepth; n = levels().length) {
      const a = levels().pop();
      $(a === 'home' ? 'nav [data-tab=dash]' : `#view [data-a="${a}"]`)?.click();
      if (levels().length >= n) break;  // refusé (changements non enregistrés)
    }
    navMoving = false;
  }
  syncNav();
});

// iPhone : sans écouteur tactile, Safari n'applique pas :active aux boutons
document.addEventListener('touchstart', () => {}, { passive: true });

document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-tab],[data-a]');
  unlockAudio();
  if (!t || ui.blocked) return;
  if (t.dataset.tab) { if (peDirty() && !confirm('Quitter sans enregistrer tes changements ?')) return; ui.pe = null; stopScan(); Object.assign(ui.nutri, { adding: null, food: null, form: null, mealView: null, edit: null, lib: false, recipe: null, recipePick: false }); ui.profDraft = null; ui.profSec = null; ui.gen = null; ui.peek = false; ui.calMove=ui.calDay=null; ui.report=false; ui.dateMessage=''; ui.reviewDates=false; ui.tab = t.dataset.tab; window.scrollTo(0, 0); return render(); }
  const a = t.dataset.a, key = wk();
  if (a==='advance-week' || a==='undo-advance') {
    const date=today();
    if (a==='advance-week') {
      if (!canAdvanceWeek(db,date) || t.dataset.key!==addDays(key,7)) return render();
      const remaining=baseProgram().sessions.filter(s=>!sessionDone(key,s.id)).map(s=>s.name);
      const warning=remaining.length?'\nSéances non terminées : '+remaining.join(', ')+'.':'';
      if (!confirm('Commencer la semaine '+progWeek(t.dataset.key)+' aujourd’hui ?\nLa semaine actuelle sera clôturée. Tes données seront conservées.'+warning+(db.pendingEdit?'\nLes modifications de lundi seront appliquées immédiatement.':'')+'\nLes séances faites en avance compteront lundi. Tu peux annuler avant de commencer une séance ou de remplir le nouveau bilan, jusqu’à lundi.')) return;
    }
    const previous=db;
    const draft=JSON.parse(JSON.stringify(db));
    if (!changeAdvance(draft,date,a==='advance-week')) return render();
    db=draft;
    try { save(); } catch { db=previous; return alert('Enregistrement impossible. Semaine inchangée.'); }
    applyProgram();
    ui.peek=false; ui.sid=ui.open=ui.chartEx=null; ui.focus=false; ui.rest=null;
    window.scrollTo(0,0); return render();
  }
  if(a==='stats-page') {
    ui.statsPage=t.dataset.v; ui.calMove=null; ui.dateMessage='';
    window.scrollTo(0,0); return render();
  }
  if (a.startsWith('cal-')) return calendarClick(a,t);
  if (a==='adapt-open') {
    ui.tab='stats';ui.statsPage='calendar';ui.report=true;ui.blockFrom=Number(t.dataset.from);
    window.scrollTo(0,0);return render();
  }
  if (a.startsWith('adapt-')) return changeBlock(a,t);
  if (a==='report-open' || a==='report-close') { ui.calMove=null; ui.report=a==='report-open'; ui.blockFrom=null; window.scrollTo(0,0); return render(); }
  if (a==='report-ex') {
    ui.report=false;ui.fiche=null;ui.statsPage='ex';ui.chartScope='all';ui.chartEx=t.dataset.ex;ui.chartWk=null;
    window.scrollTo(0,0);return render();
  }
  if (a==='report-export') {
    const report=cycleReport(db,ui.blockFrom,today());
    return downloadJson(report,'MorphoTrack-S'+report.block.from+'-S'+report.block.to+'.json');
  }
  if (a === 'fiche-open') { ui.fiche = { q: '', m: '', id: t.dataset.ex || null, direct: !!t.dataset.ex }; window.scrollTo(0,0); return render(); }
  if (a === 'fiche-show') { ui.fiche.id = t.dataset.ex; window.scrollTo(0,0); return render(); }
  if (a === 'fiche-back') { ui.fiche.id = null; window.scrollTo(0,0); return render(); }
  if (a === 'fiche-close') { ui.fiche = null; window.scrollTo(0,0); return render(); }
  if (a === 'chart-scope') {ui.chartScope=t.dataset.v;ui.chartWk=null;return render();}
  if (a==='cycles-open') return openCycles(t.dataset.v);
  if (ui.pe && a.startsWith('pe-')) return peClick(a, t);
  if (a === 'cancel-edit' && confirm('Annuler les modifications prévues ?')) { delete db.pendingEdit; ui.progOk='Modifications annulées.'; save(); return render(); }
  if (a==='manual-discard') {
    if(confirm('Supprimer ce brouillon ? Le programme actif reste inchangé.')) {
      const old=db.manualDraft;delete db.manualDraft;
      try {save();} catch {db.manualDraft=old;return alert('Suppression impossible.');}
      ui.progOk='';render();
    }
    return;
  }
  if(a==='manual-new' || a==='manual-resume') {
    openPe();
    if(db.manualDraft) {
      const orig=JSON.stringify(db.manualDraft);
      Object.assign(ui.pe,{manual:true,p:JSON.parse(orig),orig});
    } else ui.pe.panel='settings';
    ui.progOk='';window.scrollTo(0,0);return render();
  }
  if (a === 'pe-open') { openPe(); window.scrollTo(0, 0); return render(); }
  if (a === 'trial-start') return startTrial();
  if (a === 'trial-end') {
    if (!Object.values(db.logs).some(l => l.start) || confirm('Quitter la séance d\'essai ? Elle sera effacée. Tes vraies données sont intactes.')) endTrial();
    return;
  }
  if (a.startsWith('knee-')) return kneeClick(a, t);
  if (a.startsWith('kp-')) return planClick(a, t);
  if (a.startsWith('iso-')) return isoClick(a, t);
  if (a === 'prof-sec') { ui.kn = ui.kp = ui.kneeMode = ui.kneeSign = null; delete ui.err.knee; ui.profSec = t.dataset.v; window.scrollTo(0, 0); render(); return $('#view h1').focus(); }
  if (a === 'prof-back') { ui.profSec = null; ui.profDraft = null; ui.nutri.calc = null; delete ui.err.prof; delete ui.err.calc; delete ui.err.goals; window.scrollTo(0, 0); return render(); }
  if (a === 'oiseau') { const d = db.daily[today()] || (db.daily[today()] = {}); d.oiseau = !d.oiseau; save(); render(); }
  else if (a === 'open-session' || a === 'pick') { ui.sid = t.dataset.sid; ui.open = null; ui.focus = false; ui.tab = 'work'; window.scrollTo(0, 0); render(); }
  else if (a === 'focus-ex' || a === 'start') { if (t.dataset.ex) ui.open = t.dataset.ex; ui.focus = true; window.scrollTo(0, 0); render(); }
  // Depuis l'Accueil : l'exercice à faire, ou la page de la séance s'il y a une note à remplir avant de commencer
  else if (a === 'dash-go') {
    Object.assign(ui, { sid: t.dataset.sid, open: null, focus: false, tab: 'work' });
    const { key, s, log, exs } = sessionState();
    ui.focus = exs.length > 0 && (!!log.start || !beforeWork(key, s, log));
    window.scrollTo(0, 0); render();
  }
  else if (a === 'back') { ui.focus = false; render(); }
  else if (a==='date-edit' || a==='date-review') editSessionDate(t.dataset.k,a==='date-review');
  else if (a === 'history-edit') editHistory(t.dataset.k,ui.chartEx);
  else if (a === 'history-jump') jumpToHistory(t.dataset.k);
  else if (a === 'nday') { const d = +t.dataset.d; ui.nutri.day = d ? addDays(ui.nutri.day, d) : today(); ui.nutri.meal = null; render(); }
  else if (a === 'nweek') { const n = ui.nutri; n.week = !!t.dataset.v; if (t.dataset.day) n.day = t.dataset.day; else if (n.day > today() || (!n.week && mondayOf(n.day) === mondayOf(today()))) n.day = today(); window.scrollTo(0, 0); render(); }
  else if (a === 'meal-open') { ui.nutri.mealView = t.dataset.m; window.scrollTo(0, 0); render(); }
  else if (a === 'nutri-back') { ui.nutri.mealView = null; window.scrollTo(0, 0); render(); }
  // Modifier un aliment noté : grammes et repas
  else if (a === 'entry-edit') {
    const n = ui.nutri, e = (db.foodLogs[n.day] || []).find(x => x.id === t.dataset.id);
    if (!e) return;
    if (e.quick) { Object.assign(n, { edit: { id: e.id, meal: e.meal, quick: true }, quick: { ...e } }); delete ui.err.quick; window.scrollTo(0, 0); return render(); }
    const food = entryFood(e, allFoods()), pm = !!(e.por && food.serving);
    Object.assign(n, { edit: { id: e.id, meal: e.meal }, food, por: pm, grams: pm ? e.por : e.grams, setSv: null, meal: null }); delete ui.err.grams; window.scrollTo(0, 0); render();
  }
  // Mes aliments et recettes
  else if (a === 'lib-open') { Object.assign(ui.nutri, { lib: true, lq: '', form: null }); window.scrollTo(0, 0); render(); }
  else if (a === 'lib-close') { Object.assign(ui.nutri, { lib: false, paste: false, libMsg: '', shareOut: '' }); window.scrollTo(0, 0); render(); }
  else if (a === 'lib-share') shareFood(db.foods[t.dataset.id]);
  else if (a === 'paste-open') { Object.assign(ui.nutri, { paste: true, libMsg: '', shareOut: '' }); delete ui.err.paste; render(); $('[data-paste]').focus(); }
  else if (a === 'paste-cancel') { ui.nutri.paste = false; render(); }
  else if (a === 'paste-read') {
    const f = readShare($('[data-paste]').value, 'm' + Date.now().toString(36));
    ui.err.paste = f ? '' : 'Je ne trouve pas d’aliment dans ce texte. Colle tout le message reçu, lien compris.';
    if (!f) return showErr('paste');
    Object.assign(ui.nutri, { shareIn: f, paste: false }); window.scrollTo(0, 0); render();
  }
  else if (a === 'share-cancel') { Object.assign(ui.nutri, { shareIn: null, lib: true }); render(); }
  else if (a === 'share-add') {
    const f = ui.nutri.shareIn; db.foods[f.id] = f; save();
    Object.assign(ui.nutri, { shareIn: null, lib: true, lq: '', libMsg: `« ${f.name} » ajouté à tes aliments.` }); window.scrollTo(0, 0); render();
  }
  else if (a === 'lib-del') {
    const f = db.foods[t.dataset.id];
    if (!f || !confirm(`Supprimer « ${f.name} » de tes aliments ? Le journal et les recettes gardent leurs valeurs.`)) return;
    delete db.foods[f.id]; save(); $('#lres').innerHTML = libList();
  }
  else if (a === 'lib-edit') {
    const f = db.foods[t.dataset.id];
    if (!f) return;
    if (f.recipe) ui.nutri.recipe = { id: f.id, name: f.name, items: f.recipe.items.map(x => ({ ...x })), weight: f.recipe.weight, portions: f.recipe.portions, from: 'lib' };
    else ui.nutri.form = { ...f, editId: f.id };
    delete ui.err.food; delete ui.err.recipe; window.scrollTo(0, 0); render();
  }
  else if (a === 'recipe-new') { Object.assign(ui.nutri, { recipe: { name: '', items: [], from: ui.nutri.adding ? 'add' : 'lib' }, recipePick: false, food: null, form: null }); delete ui.err.recipe; window.scrollTo(0, 0); render(); }
  else if (a === 'recipe-cancel') { ui.nutri.recipe = null; window.scrollTo(0, 0); render(); }
  else if (a === 'ing-pick') { stopScan(); Object.assign(ui.nutri, { recipePick: true, food: null, form: null, q: '', msg: '', remote: null, searchMsg: '', seed: null }); window.scrollTo(0, 0); render(); }
  else if (a === 'ing-back') { stopScan(); Object.assign(ui.nutri, { recipePick: false, food: null, form: null }); render(); }
  else if (a === 'ing-add') {
    const n = ui.nutri, g = qtyGrams();
    ui.err.grams = g === null ? gramsErr() : n.food.id === n.recipe.id ? 'Une recette ne peut pas se contenir elle-même.' : '';
    if (ui.err.grams) return showErr('grams');
    n.recipe.items.push({ foodId: n.food.id, name: n.food.name, grams: g, ...scaleMacros(n.food, g) });
    Object.assign(n, { recipePick: false, food: null }); window.scrollTo(0, 0); render();
  }
  else if (a === 'ing-del') { ui.nutri.recipe.items.splice(+t.dataset.i, 1); render(); }
  else if (a === 'recipe-save') {
    const n = ui.nutri, r = n.recipe, id = r.id || 'r' + Date.now().toString(36);
    const bad = !r.name.trim() ? 'Donne un nom à la recette.' : !r.items.length ? 'Ajoute au moins un ingrédient.'
      : r.weight !== undefined && !(r.weight >= 1 && r.weight <= 20000) ? 'Poids cuit : entre 1 et 20 000 g, ou laisse vide.'
      : r.portions !== undefined && !isInt(r.portions, 1, 50) ? 'Portions : un nombre entier de 1 à 50, ou laisse vide.' : '';
    const food = bad ? null : recipeFood(id, r.name, r);
    ui.err.recipe = bad || (!food ? 'Valeurs hors bornes (plus de 1000 kcal pour 100 g) : vérifie le poids cuit.' : '');
    if (ui.err.recipe) return showErr('recipe');
    if (r.id && db.foods[r.id]) {
      const res = correctFood(db.foods, db.foodLogs, food);
      if (res.count && !confirm(`Modifier « ${food.name} » ? ${res.count} aliment${res.count > 1 ? 's' : ''} déjà noté${res.count > 1 ? 's' : ''} dans le journal ser${res.count > 1 ? 'ont' : 'a'} recalculé${res.count > 1 ? 's' : ''}.`)) return;
      Object.assign(db, { foods: res.foods, foodLogs: res.foodLogs });
    } else db.foods[id] = food;
    save(); n.recipe = null;
    if (r.from === 'add' && n.adding) return openFood(food);
    window.scrollTo(0, 0); render();
  }
  else if (a === 'edit-cancel') { Object.assign(ui.nutri, { edit: null, food: null, meal: null, quick: null }); render(); }
  else if (a === 'atab') {
    const k = t.dataset.t;
    if (k === 'scan' && canScan()) { ui.nutri.atab = 'search'; render(); return startScan(); }
    stopScan(); Object.assign(ui.nutri, { atab: k, msg: '' }); delete ui.err.quick; render();
  }
  else if (a === 'quick-save') {
    const n = ui.nutri, v = {};
    document.querySelectorAll('[data-qk]').forEach(i => { v[i.dataset.qk] = i.dataset.qk === 'name' ? i.value : i.value === '' ? (i.dataset.qk === 'kcal' ? NaN : 0) : +i.value; });
    n.quick = v;
    const q = cleanQuick(v);
    ui.err.quick = q ? '' : 'Indique un nom, les calories (0 à 5000) et chaque macro entre 0 et 500 g.';
    if (!q) return showErr('quick');
    if (n.edit) {
      const e = (db.foodLogs[n.day] || []).find(x => x.id === n.edit.id);
      if (e) Object.assign(e, q);
      Object.assign(n, { edit: null, quick: null }); save(); return render();
    }
    const meal = n.adding, list = db.foodLogs[n.day] || (db.foodLogs[n.day] = []);
    list.push({ id: 'e' + Date.now().toString(36), quick: true, meal, ...q });
    Object.assign(n, { quick: null, adding: null, mealView: meal }); save(); render(); window.scrollTo(0, 0);
  }
  else if (a === 'meal-copy') {
    const n = ui.nutri, meal = n.adding, src = (db.foodLogs[t.dataset.d] || []).filter(e => e.meal === meal), stamp = Date.now().toString(36);
    if (!src.length) return;
    const list = db.foodLogs[n.day] || (db.foodLogs[n.day] = []);
    src.forEach((e, i) => list.push({ ...e, id: `e${stamp}${i}`, meal }));
    Object.assign(n, { adding: null, mealView: meal }); save(); render(); window.scrollTo(0, 0);
  }
  else if (a === 'entry-save') {
    const n = ui.nutri, g = qtyGrams(), e = (db.foodLogs[n.day] || []).find(x => x.id === n.edit.id);
    ui.err.grams = gramsErr();
    if (ui.err.grams) return showErr('grams');
    if (e) { const i = db.foodLogs[n.day].indexOf(e), x = { ...rescale(e, n.food, g), meal: t.dataset.meal }; if (n.por && n.food.serving) x.por = +n.grams; else delete x.por; db.foodLogs[n.day][i] = x; }
    Object.assign(n, { edit: null, food: null, meal: null }); save(); render();
  }
  else if (a === 'meal-add') { stopScan(); Object.assign(ui.nutri, { adding: t.dataset.m, atab: 'search', quick: null, meal: null, food: null, form: null, q: '', brand: null, msg: '', remote: null, searchMsg: '', seed: null }); delete ui.err.quick; window.scrollTo(0, 0); render(); }
  else if (a === 'add-back') { stopScan(); Object.assign(ui.nutri, { adding: null, food: null, form: null }); window.scrollTo(0, 0); render(); }
  else if (a === 'train-toggle') {
    const n = ui.nutri, d = db.daily[n.day] || (db.daily[n.day] = {}), m = dayMode(n.day);
    if (!m.training === m.auto) delete d.trainingOverride; else d.trainingOverride = !m.training;
    save(); render();
  }
  else if (a === 'time-cycle') {
    const n = ui.nutri, d = db.daily[n.day] || (db.daily[n.day] = {}), keys = Object.keys(TRAIN_TIMES), next = keys[(keys.indexOf(dayTime(n.day)) + 1) % keys.length];
    if (next === profTime()) delete d.trainTime; else d.trainTime = next;
    save(); render();
  }
  else if (a === 'split-auto') { db.mealSplit = null; save(); render(); }
  else if (a === 'nutri-calc') {
    const pr = db.profile, v = k => $(`[data-np=${k}]`).value, age = +v('age'), kg = bodyWeight(db.mesures);
    if (Object.hasOwn(NUTRI_GOALS, v('goal'))) pr.nutriGoal = v('goal');
    if (Object.hasOwn(ACTIVITY, v('activity'))) pr.activity = v('activity');
    if (isInt(age, 14, 100)) pr.age = age;
    save();
    ui.err.calc = !Object.hasOwn(NUTRI_GOALS, v('goal')) ? 'Choisis ton objectif.' : !Object.hasOwn(ACTIVITY, v('activity')) ? 'Choisis ton activité hors muscu.' : !isInt(age, 14, 100) ? 'Indique ton âge (14 à 100 ans).' : !kg ? 'Ajoute ton poids dans Progrès › Suivi.' : '';
    if (ui.err.calc) { ui.nutri.calc = null; return render(); }
    ui.nutri.calc = calcBaseNutrition({ sexe: pr.sexe, poids: kg, taille: pr.taille, age, activity: pr.activity, goal: pr.nutriGoal, sessions: baseProgram().sessions.length }); render();
  }
  else if (a === 'nutri-apply') { const c = ui.nutri.calc; db.macroGoal = cleanGoal({ kcal: c.kcal, p: c.p, c: c.c, f: c.f, bmr: c.bmr, tdee: c.tdee }); ui.nutri.calc = null; save(); render(); }
  else if (a === 'goal-save') {
    const g = {};
    document.querySelectorAll('[data-goal]').forEach(i => { g[i.dataset.goal] = i.value === '' ? undefined : +i.value; });
    const sp = {};
    document.querySelectorAll('[data-split]').forEach(i => { sp[i.dataset.split] = +i.value; });
    const split = cleanMealSplit(sp);
    ui.err.goals = split ? '' : `Parts des repas : des nombres entiers dont le total fait 100 (actuellement ${Object.values(sp).reduce((x, y) => x + y, 0)}).`;
    if (!split) return showErr('goals');
    db.macroGoal = cleanGoal({ ...g, bmr: (db.macroGoal || {}).bmr, tdee: (db.macroGoal || {}).tdee }); db.mealSplit = Object.keys(MEAL_SPLIT).every(m => split[m] === MEAL_SPLIT[m]) ? null : split; ui.profSec = null; save(); render();
  }
  else if (a === 'scan') startScan();
  else if (a === 'scan-stop') stopScan();
  else if (a === 'food-search') {
    const q = ui.nutri.q.trim();
    if (/^\d{8,14}$/.test(q)) lookupBarcode(q);
    else if (q.length < 3) { ui.nutri.searchMsg = 'Tape au moins 3 lettres.'; $('#nres').innerHTML = nutriResults(); }
    else searchOpenFoodFacts(q);
  }
  else if (a === 'food-pick-off') {
    const f = (ui.nutri.remote || []).find(x => x.id === t.dataset.id);
    if (f) { db.foods[f.id] = f; save(); openFood(f); keepPhoto(f); }
  }
  else if (a === 'food-pick') openFood(allFoods()[t.dataset.id]);
  else if (a === 'brand') { ui.nutri.brand = t.dataset.b || null; $('#nres').innerHTML = nutriResults(); [...document.querySelectorAll('[data-a=brand]')].find(x => x.dataset.b === t.dataset.b)?.focus(); }
  else if (a === 'food-new') { Object.assign(ui.nutri, { form: { ...(ui.nutri.seed || {}) }, msg: '', seed: null }); delete ui.err.food; render(); }
  else if (a === 'food-cancel') { ui.nutri.form = null; ui.nutri.msg = ''; render(); }
  else if (a === 'food-save') {
    const f = {};
    document.querySelectorAll('[data-ff]').forEach(i => { if (i.type === 'checkbox') f[i.dataset.ff] = i.checked; else if (i.value !== '') f[i.dataset.ff] = i.type === 'number' ? +i.value : i.value; });
    const n = ui.nutri, food = cleanFood({ ...f, img: n.form.img }, n.form.editId || n.form.code || 'm' + Date.now().toString(36));
    ui.err.food = !food ? 'Indique le nom, les calories (0 à 1000) et les trois macros (0 à 100 g) pour 100 g.' : '';
    if (!food) return showErr('food');
    if (n.form.editId) {
      const res = correctFood(db.foods, db.foodLogs, food);
      if (res.count && !confirm(`Corriger « ${food.name} » ? ${res.count} aliment${res.count > 1 ? 's' : ''} déjà noté${res.count > 1 ? 's' : ''} dans le journal ser${res.count > 1 ? 'ont' : 'a'} recalculé${res.count > 1 ? 's' : ''}.`)) return;
      Object.assign(db, { foods: res.foods, foodLogs: res.foodLogs }); n.form = null; save(); return render();
    }
    db.foods[food.id] = food; save(); openFood(food);
  }
  else if (a === 'grams') {
    const i = $('[data-ng]'), v = +t.dataset.g;
    i.value = v; gramsChanged(v);
  }
  else if (a === 'rename') { ui.nutri.rename = ui.nutri.food.id; delete ui.err.rename; render(); const i = $('[data-rn]'); if (i) { i.focus(); i.select(); } }
  else if (a === 'rename-cancel') { ui.nutri.rename = null; delete ui.err.rename; render(); }
  else if (a === 'rename-ok') {
    const n = ui.nutri, res = renameFood(db.foods, db.foodLogs, n.food.id, $('[data-rn]').value, BASE_FOODS, 'm' + Date.now().toString(36));
    ui.err.rename = res ? '' : 'Indique un nom.';
    if (!res) return showErr('rename');
    Object.assign(db, { foods: res.foods, foodLogs: res.foodLogs });
    Object.assign(n, { food: res.food, rename: null }); save(); render();
  }
  else if (a === 'unit') {
    // Changer d'unité garde la quantité : grammes ↔ nombre de portions
    const n = ui.nutri, g = qtyGrams(), sv = n.food.serving, toPor = t.dataset.u === 'por';
    if (toPor !== n.por) { n.grams = toPor ? (g ? Math.round(g / sv * 10) / 10 || 1 : 1) : (g ?? 100); n.por = toPor; }
    delete ui.err.grams; render();
  }
  else if (a === 'sv-def') { ui.nutri.setSv = ui.nutri.food.id; delete ui.err.sv; render(); $('[data-sv]').focus(); }
  else if (a === 'sv-cancel') { ui.nutri.setSv = null; delete ui.err.sv; render(); }
  else if (a === 'sv-ok') {
    const n = ui.nutri, res = setServing(db.foods, n.food.id, +$('[data-sv]').value, BASE_FOODS, 'm' + Date.now().toString(36));
    ui.err.sv = res ? '' : `Indique les ${ui.nutri.food.liq ? 'millilitres' : 'grammes'} d'une portion, de 1 à 2000.`;
    if (!res) return showErr('sv');
    db.foods = res.foods; Object.assign(n, { food: res.food, setSv: null, por: true, grams: 1 }); delete ui.err.grams; save(); render();
  }
  else if (a === 'mdet-toggle') { ui.nutri.mealDet = !ui.nutri.mealDet; render(); $('[data-a=mdet-toggle]').focus(); }
  else if (a === 'extras-toggle') { ui.nutri.extras = !ui.nutri.extras; render(); }
  else if (a === 'food-close') { ui.nutri.food = null; render(); }
  else if (a === 'food-add') {
    const n = ui.nutri, g = qtyGrams();
    ui.err.grams = gramsErr();
    if (ui.err.grams) return showErr('grams');
    const list = db.foodLogs[n.day] || (db.foodLogs[n.day] = []);
    list.push({ id: 'e' + Date.now().toString(36), foodId: n.food.id, name: n.food.name, grams: g, ...(n.por && n.food.serving ? { por: +n.grams } : {}), meal: t.dataset.meal, ...scaleMacros(n.food, g) });
    // Toujours la page du repas : « + Ajouter » y est sous la main pour l'aliment suivant
    Object.assign(n, { food: null, meal: null, adding: null, mealView: t.dataset.meal }); save(); render(); window.scrollTo(0, 0);
  }
  else if (a === 'entry-del') {
    const n = ui.nutri, list = db.foodLogs[n.day] || [], e = list.find(x => x.id === t.dataset.id);
    if (!e || !confirm(`Retirer « ${e.name} » du journal ?`)) return;
    db.foodLogs[n.day] = list.filter(x => x !== e);
    if (!db.foodLogs[n.day].length) delete db.foodLogs[n.day];
    save(); render();
  }
  else if (a === 'muscle') { ui.muscle = ui.muscle === t.dataset.m ? null : t.dataset.m; render(); }
  else if (a === 'period') { ui.period = t.dataset.p === 'all' ? 'all' : +t.dataset.p; render(); }
  else if (a === 'next-set') {
    // Prochaine série à faire de la page, dans l'ordre alterné d'un superset
    const { pages, log } = sessionState(), pg = pages.find(p => p.some(e => e.id === ui.open)) || [];
    const ns = pg.map(e => plannedSets(key, e)), order = pg.length === 2 ? ssOrder(ns[0], ns[1]) : [...Array(ns[0] || 0).keys()].map(i => [0, i]);
    const next = order.find(([k, i]) => !((log.ex[pg[k].id] || [])[i] || {}).done);
    if (next) toggleSet(pg[next[0]].id, next[1]);
  }
  else if (a === 'next-ex') {
    // Navigation par pages : un superset compte pour une page, on n'arrive jamais sur B seul
    const { pages, log } = sessionState(), pi = pages.findIndex(p => p.some(e => e.id === ui.open));
    if (pi < pages.length - 1) ui.open = pages[pi + 1][0].id;
    else {
      const current = sessionState();
      if (!log.done && !okToFinish(current)) return;
      captureTrendMeta(current);
      setSessionDone(log,true,today()); finishJournal(current); ui.focus = false; ui.rest = null; save();
      return showSessionEnd(current);
    }
    window.scrollTo(0, 0); render();
  }
  else if (a === 'warm') toggleWarm(t.dataset.ex, +t.dataset.w);
  else if (a === 'warm-edit') editSessionWarm(t.dataset.ex,t.dataset.w);
  else if (a === 'warm-save') saveWarmProgram(t.dataset.ex);
  else if (a==='plateau') {
    const {s,log,exs,w}=sessionState(), e=exs.find(x=>x.id===t.dataset.ex), action=t.dataset.v;
    if(!e || log.done || doneSets(log.ex[e.id]).length) return;
    if(action==='undo') delete log.plateau[e.id];
    else {
      const hint=hintFor(e,s.id), stall=MOVE_STALL.includes(hint.move?.code);
      const options=plateauOptions(stall?{state:'plateau',rows:[{kg:hint.move.tier?.kg}]}:trendFor(e,s.id),!stall && !volumeFits(hint),false);
      if(!options || VOLUME_SETS[log.volume?.[e.id]]) return;
      if(action==='swap') {
        ui.swap=e.id;ui.swapPick=null;render();
        $('.swapbox')?.scrollIntoView({block:'center'});return;
      }
      if(action==='ease' && !options.target) return;
      log.plateau ||= {};
      log.plateau[e.id]=action==='ease'?{action,target:options.target}:{action:'keep'};
    }
    save();render();
  }
  else if (a === 'order') {
    openPe();
    const pe = ui.pe, s = pe.p.sessions.find(x => x.id === ui.sid), i = s ? s.ex.findIndex(x => x.id === t.dataset.ex) : -1;
    if (i < 0) { ui.pe = null; return; }
    Object.assign(pe, { sid: s.id, msg: `Déplace « ${s.ex[i].n} » avec ↑ ↓, ${t.dataset.v === 'last' ? 'vers la fin' : 'vers le début'}, puis enregistre.` });
    render(); document.querySelectorAll('.pe-ex')[i]?.scrollIntoView({ block: 'center' });
  }
  else if (a === 'start-load') {
    const box = t.closest('[data-start]'), { s, log, exs, w } = sessionState(), e = exs.find(x => x.id === t.dataset.ex), v = k => box.querySelector(`[data-sl="${k}"]`).value.replace(',', '.');
    if (!e || log.done || doneSets(log.ex[e.id]).length) return;
    const kg = v('kg') && v('reps') ? startLoad({ kg: +v('kg'), reps: +v('reps'), rir: +v('rir') }, rangeFor(w, e)[0], incFor(e)) : null;
    if (kg === null) { box.querySelector('[role=alert]').textContent = `Note une charge et des reps déjà faites, ${START_LIM.reps} reps au plus avec la réserve.`; return; }
    setAt(logFor(wk(), s.id).ex[e.id] ||= [], 0).kg = kg; ui.start = { id: e.id, kg };
    save(); render();
  }
  else if (a === 'move') {
    const { s, log, exs } = sessionState(), e = exs.find(x => x.id === t.dataset.ex), v = t.dataset.v;
    if (!e || log.done || doneSets(log.ex[e.id]).length) return;
    if (v === 'undo') delete log.move?.[e.id];
    else {
      if (!hintFor(e, s.id).move?.options.some(o => o.a === v && o.code === t.dataset.code)) return;
      (log.move ||= {})[e.id] = { a: v, code: t.dataset.code };
    }
    save(); render();
  }
  else if (a === 'volume') {
    const { s, log, exs } = sessionState(), e = exs.find(x => x.id === t.dataset.ex), v = t.dataset.v, choice = log.volume?.[t.dataset.ex];
    if (!e || log.done || doneSets(log.ex[e.id]).length) return;
    if (v === 'undo') {
      if (!choice || (VOLUME_SETS[choice] && !setVolume(s.id, e.id, VOLUME_SETS[choice][0]))) return;
      delete log.volume[e.id];
    } else {
      const offer = { add: volumeFor, load: volumeFor, cut: cutFor, keep: cutFor }[v];
      if (choice || !offer?.(e, s, log) || (VOLUME_SETS[v] && !setVolume(s.id, e.id, VOLUME_SETS[v][1]))) return;
      (log.volume ||= {})[e.id] = v;
    }
    save(); applyProgram(); render();
  }
  else if (a === 'swap-open') { ui.swap = ui.swap === t.dataset.ex ? null : t.dataset.ex; ui.swapPick = null; render(); }
  else if (a === 'swap-pick') { ui.swapPick = t.dataset.v; render(); }
  else if (a === 'swap-do') doSwap(t.dataset.v === 'always');
  else if (a === 'swap-back') undoSwap();
  else if (a === 'rir' || a === 'calibrate') showRir(t.dataset.ex,+t.dataset.i,a==='calibrate');
  else if (a === 'set') toggleSet(t.dataset.ex, +t.dataset.i);
  else if (a === 'tempo') openGuide(sessionState().exs.find(e => e.id === t.dataset.ex));
  else if (a === 'hold') { if (ui.hold && ui.hold.ex === t.dataset.ex && ui.hold.i === +t.dataset.i) { const r = stopHold(); render(); sayHold(`Chronomètre arrêté : ${r.sec} secondes`); } else startHold(t.dataset.ex, +t.dataset.i); }
  else if (a === 'finish') {
    const current = sessionState(), l = current.log;
    if (!l.done && !okToFinish(current)) return;
    setSessionDone(l,!l.done,today());
    if (l.done) { captureTrendMeta(current); finishJournal(current); }
    save();
    if (l.done) return showSessionEnd(current);
    render();
  }
  else if (a === 'cancel-session') {
    const { s, log } = sessionState(), n = Object.values(log.ex).reduce((t, x) => t + doneSets(x).length, 0);
    if (!log.start || log.done) return;
    if (!confirm(`Annuler la séance « ${s.name} » ? ${n ? n + (n > 1 ? ' séries validées seront effacées' : ' série validée sera effacée') : 'Aucune série validée'}. Toutes les saisies de cette séance seront perdues, sans retour possible.`)) return;
    // Une série ajoutée ou retirée par cette séance a aussi changé le programme
    for (const [id, v] of Object.entries(log.volume || {})) {
      const sets = VOLUME_SETS[v];
      if (sets && db.program?.sessions.find(x => x.id === s.id)?.ex.find(x => x.id === id)?.s === sets[1] && !setVolume(s.id, id, sets[0])) return;
    }
    delete db.logs[key + '|' + s.id];
    ui.rest = null; ui.err = {};
    save(); applyProgram(); render(); tick(); window.scrollTo(0, 0);
  }
  else if ((a === 'rest-add' || a === 'rest-cut') && ui.rest) { shiftRest(ui.rest, a === 'rest-add' ? 30 : -30); sayRest(''); tick(); }
  else if (a === 'rest-skip') { ui.rest = null; sayRest(''); tick(); }
  else if (a === 'peek') { ui.peek = t.dataset.v === '1'; render(); window.scrollTo(0, 0); }
  else if (a === 'go-fatigue') { ui.tab = 'stats'; ui.statsPage='body'; ui.report=false; render(); showFatigue(); }
  else if (a === 'fat-save') {
    const f = { date: today() };
    document.querySelectorAll('[data-fat]').forEach(i => { f[i.dataset.fat] = i.type === 'checkbox' ? i.checked : +i.value; });
    f.count = countSignals(f); db.fatigue[key] = f; save(); render(); showFatigue();
  }
  else if (a === 'body-k') { ui.body.k = t.dataset.v; renderBody(); }
  else if (a === 'body-per') { ui.body.per = t.dataset.v; renderBody(); }
  else if (a === 'body-pt') readBody(t, ev.clientX);
  else if (a === 'body-weigh') weighDialog();
  else if (a === 'body-goal') goalDialog();
  else if (a === 'lex') openLex(t.dataset.v);
  else if (a === 'body-add') measureDialog();
  else if (a === 'body-edit') measureDialog(db.mesures[+t.dataset.i]);
  else if (a === 'shift') {
    if (+t.dataset.d > 0) db.shifts.push(key > mondayOf(P.start) ? key : mondayOf(P.start));
    else if (shiftCount()) { db.shifts.sort(); db.shifts.pop(); }
    save(); render();
  }
  else if (a === 'zone-tag') {
    const f = ui.zone, tag = t.dataset.tag;
    f.tags = f.tags.includes(tag) ? f.tags.filter(x => x !== tag) : [...f.tags, tag];
    // Sans redessiner la page : le défilement reste en place
    const on = f.tags.includes(tag);
    t.classList.toggle('on-sel', on); t.setAttribute('aria-pressed', on); t.textContent = (on ? '✓ ' : '') + TAGS[tag];
  }
  else if (a === 'zone-add') {
    const f = ui.zone;
    ui.err.zone = !f.label.trim() ? 'Donne un nom à la zone.' : !f.tags.length ? 'Choisis au moins une articulation ou un mouvement.' : '';
    if (!ui.err.zone) {
      // Identifiant jamais réutilisé : les anciennes réponses d'une zone supprimée ne passent pas à une autre
      db.profile.trackedZones = cleanZones([...(db.profile.trackedZones || []), { id: 'z' + Date.now().toString(36), label: f.label, tags: f.tags }]);
      ui.zone = { label: '', tags: [] }; save();
    }
    render();
  }
  else if (a === 'zone-del' && confirm('Supprimer cette zone ? Ses anciennes réponses n\'agiront plus sur tes exercices.')) {
    db.profile.trackedZones = db.profile.trackedZones.filter(z => z.id !== t.dataset.z); save(); render();
  }
  else if (a === 'checkin') {
    const l = logFor(key, ui.sid), c = l.checkin || (l.checkin = {}), z = t.dataset.z, v = +t.dataset.v;
    const was = allAnswered(l);
    if (c[z] === v) delete c[z]; else c[z] = v;
    finishJournal(sessionState());
    save();
    if (!was && allAnswered(l)) return celebrate(l);
    render();
  }
  else if (a === 'pick-sex') {
    draft(t.dataset.k).sexe = t.dataset.v;
    if (t.dataset.k === 's') showSetup(2); else render();
  }
  else if (a === 'setup-back') showSetup(ui.setup.step - 1);
  else if (a === 'setup-next') {
    const s = ui.setup, n = s.step || 1;
    if (n === 2) {
      if (!normName(s.prenom)) { ui.err.setup = 'Indique ton prénom.'; return render(); }
      return nameOk(s.prenom).then(ok => { if (ok) showSetup(3); else { ui.blocked = true; render(); } });
    }
    if (n === 3) {
      const e = readProfile(s, 's').error || checkWeight(s.poids).error;
      if (e) { ui.err.setup = e; return render(); }
    }
    showSetup(n + 1);
  }
  else if (a === 'setup-save') {
    const p = readProfile(ui.setup, 's'), w = checkWeight(ui.setup.poids);
    if (p.error || w.error) { ui.err.setup = p.error || w.error; return render(); }
    nameOk(p.prenom).then(ok => {
      if (!ok) { ui.blocked = true; return render(); }
      delete ui.err.setup; db.profile = { ...p, trackedZones: [], ...ui.genSaved }; db.program = db.program || neutralProgram(p.sexe);
      if (w.kg) db.mesures = putMeasure(db.mesures, { date: today(), poids: w.kg });
      ui.setup = {}; ui.genSaved = null; ui.progErr = []; ui.progOk = ''; save(); applyProgram(); ui.tab = 'dash'; render(); window.scrollTo(0, 0);
    });
  }
  else if (a === 'prof-save') {
    const p = readProfile(ui.profDraft || db.profile, 'p');
    if (p.error) { ui.err.prof = p.error; return render(); }
    nameOk(p.prenom).then(ok => {
      if (!ok) { ui.blocked = true; return render(); }
      delete ui.err.prof; db.profile = { ...db.profile, ...p }; ui.profDraft = null; save(); applyProgram(); render();
    });
  }
  else if (a === 'prog-export') downloadJson(baseProgram(), 'programme-modele.json');
  else if (a === 'prog-import') $('#progFile').click();
  else if (a === 'prog-prev' && confirm(`Revenir au programme « ${db.prev.program.name} » ? Tes séances enregistrées sont conservées.`)) {
    const { program, start } = db.prev;
    if (db.pendingEdit && !confirm('Annuler aussi les modifications prévues lundi ?')) return;
    const next = db.next;
    useProgram(program); db.next = next; db.profile.start = start; save(); applyProgram();
    ui.progOk = `Programme « ${P.name} » repris · semaine ${week()}.`; ui.progErr = []; render();
  }
  else if (a === 'next-cancel' && db.next) {
    const plan=db.next, draft=db.manualDraft;
    const message=plan.manual ? (draft?'Un autre brouillon existe déjà. Annuler et supprimer le programme planifié ? Le brouillon existant sera conservé.':'Annuler le démarrage et remettre le programme en brouillon ?') : 'Annuler le nouveau cycle ? Ton programme actuel ne change pas.';
    if(!confirm(message)) return;
    if(!cancelManualPlan(db)) db.next=null;
    try { save(); } catch {db.next=plan;db.manualDraft=draft;return alert('Annulation impossible. Le programme reste planifié.');}
    ui.progOk='';render();
  }
  // Base homme ou femme : le sexe d'abord (premier lancement)
  else if (a === 'gen-open' && !db.profile && !ui.setup.sexe) { ui.err.setup = 'Choisis Homme ou Femme avant d\'adapter le programme : la base n\'est pas la même.'; render(); }
  else if (a === 'gen-open') { delete ui.err.setup; openGen(!!t.dataset.cycle); ui.gen.keep = !!t.dataset.keep; delete ui.err.gen; showGen(); }
  else if (a === 'gen-keep') { const { equipment, refused, morpho } = ui.gen; Object.assign(db.profile, { equipment, refused, morpho }); ui.gen = null; save(); render(); window.scrollTo(0, 0); }
  else if (a === 'gen-close') { ui.gen = null; render(); window.scrollTo(0, 0); }
  else if (a === 'gen-edit') { ui.gen.res = null; showGen(); }
  else if (a === 'gen-preview') {
    const g = ui.gen, tags = morphoTags(g.morpho, MORPHO), res = g.start ? generateProgram({ ...g, tags, prios: g.morpho.prio || [] }, LIBRARY) : null;
    if (res) res.zones = antZones(tags, db.profile ? db.profile.trackedZones : []);
    ui.err.gen = !res ? 'Choisis une date de début.' : !res.program ? 'Aucun exercice possible : coche plus de matériel ou refuse moins d\'exercices.' : '';
    if (ui.err.gen) return showErr('gen');
    g.res = res; showGen();
  }
  else if (a === 'gen-accept' && (P.generated || P.manual) && db.profile && cycleState(wk(), db.shifts) && ui.gen.start > today()) {
    // Garde la semaine allégée en cours : le nouveau cycle attend sa date
    const { res, equipment, refused, morpho, start } = ui.gen;
    if (!confirm(`Commencer ce nouveau cycle le ${frDate(start)} ? Ton programme actuel continue jusque-là.`)) return;
    if (db.pendingEdit && res.program.start <= db.pendingEdit.date) return alert('Annule d’abord la modification prévue dans Profil › Programme.');
    db.next = res.program; Object.assign(db.profile, { equipment, refused, morpho }, keepZones()); ui.gen = null; ui.tab = 'dash'; save(); render(); window.scrollTo(0, 0);
  }
  else if (a === 'gen-accept' && (!db.profile || confirm(`Remplacer ton programme « ${P.name} » ? Tes séances enregistrées sont conservées, et tu pourras revenir à ce programme.`))) {
    const { res, equipment, refused, morpho } = ui.gen, zones = keepZones();
    if (db.pendingEdit && !confirm('Annuler aussi les modifications prévues lundi ?')) return;
    useProgram(res.program); ui.gen = null;
    if (db.profile) { Object.assign(db.profile, { start: null, equipment, refused, morpho }, zones); save(); applyProgram(); } else ui.genSaved = { equipment, refused, morpho, ...zones };
    ui.progOk = `Programme « ${P.name} » créé · début le ${frDate(P.start)}${db.profile ? `, semaine ${week()}` : ''}.`; ui.progErr = []; render(); window.scrollTo(0, 0);
  }
  // Fichier d'abord : si la mémoire du téléphone est pleine, save() échoue mais la sauvegarde est déjà partie
  else if (a === 'export') { db.saved = today(); downloadJson(db, `muscu-${today()}.json`); save(); render(); }
  else if (a === 'secours') { const url = URL.createObjectURL(new Blob([localStorage.getItem(KEY + '-secours')], { type: 'application/json' })), l = document.createElement('a'); l.href = url; l.download = `muscu-secours-${today()}.json`; l.click(); URL.revokeObjectURL(url); }
  else if (a === 'import-btn') $('#importFile').click();
  else if (a === 'reset' && confirm('Effacer ton profil, tes programmes, tes séances, bilans et mesures ? Cette action est définitive. Exporte d\'abord si besoin.')) { db = blank(); save(); applyProgram(); ui.tab = 'dash'; ui.profSec = null; ui.sid = null; ui.focus = false; ui.setup = {}; ui.genSaved = null; ui.progOk = ''; ui.profDraft = null; ui.zone = { label: '', tags: [] }; render(); }
});

document.addEventListener('input', ev => {
  const i = ev.target;
  if(i.id==='mpStart' || i.id==='mpWeeks') return manualEnd();
  if (i.id==='ficheQuery' || i.id==='ficheMuscle') { ui.fiche[i.id==='ficheQuery'?'q':'m']=i.value; $('#ficheRes').innerHTML=ficheResults(); return; }
  if (i.id==='peQuery' || i.id==='peMuscle') {
    const s = ui.pe.p.sessions.find(x=>x.id===ui.pe.sid);
    $('#peResults').innerHTML=peResults(s,$('#peQuery').value,$('#peMuscle').value);
    return;
  }
  if (['kg', 'reps', 'rir'].includes(i.dataset.in)) {
    const log = logFor(wk(), ui.sid), x = setAt(log.ex[i.dataset.ex] || (log.ex[i.dataset.ex] = []), +i.dataset.i);
    setField(x, i);
    if (i.dataset.i === '0' && x.done) {
      const box = document.querySelector(`[data-advice="${i.dataset.ex}"]`);
      const e = sessionState().exs.find(v => v.id === i.dataset.ex);
      rememberStart(log,e,ui.sid);
      if (box && e) box.innerHTML = seriesAdvice(e, log.ex[e.id], hintFor(e, ui.sid));
    }
    save();
    if (ui.rest) ui.rest.next = restNext();
    if (i.dataset.in === 'kg' && i.dataset.i === '0') {
      const e = sessionState().exs.find(v => v.id === i.dataset.ex), kg = x.kg ?? hintFor(e, ui.sid).kg;
      document.querySelectorAll(`[data-wpct][data-ex="${e.id}"]`).forEach(c => { c.innerHTML = warmLoad(e, kg, +c.dataset.wpct); });
    }
  } else if (i.dataset.note) {
    if (i.value.trim()) db.notes[i.dataset.note] = i.value.slice(0, 300); else delete db.notes[i.dataset.note];
    save();
  } else if (i.dataset.knee && i.tagName === 'TEXTAREA') kneeSet(i);
  else if (['ref', 'name', 's', 'a', 'b', 'sec'].includes(i.dataset.kn)) kneeInput(i);
  else if (['ref', 's', 'fs', 'sec', 'n', 'force', 'tol'].includes(i.dataset.kp)) planInput(i);
  else if (['s', 'sec'].includes(i.dataset.iso)) isoSet(i);
  else if ('lq' in i.dataset) { ui.nutri.lq = i.value; $('#lres').innerHTML = libList(); }
  else if ('rn' in i.dataset || 'rw' in i.dataset || 'rp' in i.dataset) {
    const r = ui.nutri.recipe, v = i.value.trim();
    if ('rn' in i.dataset) r.name = i.value; else r['rw' in i.dataset ? 'weight' : 'portions'] = v === '' ? undefined : +v;
    $('#rsum').innerHTML = recipeSummary();
  } else if ('nq' in i.dataset) { Object.assign(ui.nutri, { q: i.value, brand: null, remote: null, searchMsg: '', seed: null }); $('#nres').innerHTML = nutriResults(); }
  else if ('ng' in i.dataset) gramsChanged(i.value);
  else if ('zl' in i.dataset) ui.zone.label = i.value;
  else if (i.dataset.s) draft('s')[i.dataset.s] = i.value;
  else if (i.dataset.p) draft('p')[i.dataset.p] = i.value;
  else if (i.dataset.fat === 'pain') $('#painV').textContent = i.value + ' / 10';
});

// Accueil : Entrée dans un champ = Suivant
document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target.dataset && 'sv' in ev.target.dataset) { ev.preventDefault(); $('[data-a=sv-ok]').click(); }
  if (ev.key === 'Enter' && ev.target.dataset && 'rn' in ev.target.dataset) { ev.preventDefault(); $('[data-a=rename-ok]').click(); }
  if (ev.key === 'Enter' && ev.target.dataset && 'nq' in ev.target.dataset) { ev.preventDefault(); $('[data-a=food-search]').click(); }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.dataset && ['chart-pt', 'knee-pt'].includes(ev.target.dataset.a)) { ev.preventDefault(); ev.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  if (ev.key === 'Enter' && ev.target.dataset.s && $('[data-a=setup-next]')) { ev.preventDefault(); $('[data-a=setup-next]').click(); }
});

// « toggle » ne remonte pas : écouté en capture
document.addEventListener('toggle', ev => { if (ev.target.matches?.('details.coach')) foldCoach(ev.target.open); }, true);
document.addEventListener('change', ev => {
  const i = ev.target;
  if (i.id==='cycleBlock') { ui.blockFrom=Number(i.value); return render(); }
  if (ui.pe && i.name==='peWhen') {
    $('#peVolume').innerHTML=volumePreview(ui.pe.p,i.value==='later'?7:0);
    return;
  }
  if (ui.pe && i.dataset.pe) return peInput(i);
  if (i.dataset.knee && i.tagName === 'SELECT') return kneeSet(i);
  if (i.dataset.kn) return kneeInput(i);
  if (i.dataset.kp) return planInput(i);
  if (i.dataset.iso) return isoSet(i);
  if (i.dataset.kf) { ui[i.dataset.kf] = i.value; return render(); }
  if ('gs' in i.dataset) ui.gen.start = i.value;
  if (i.dataset.g) {
    const g = ui.gen, put = (list, v) => i.checked ? [...list, v] : list.filter(x => x !== v), box = k => [...document.querySelectorAll(`[data-g=${k}]`)];
    const miss = () => { const n = Object.keys(EQUIPMENT).length - g.equipment.length; $('[data-gq]').textContent = n ? n + ' manquant' + (n > 1 ? 's' : '') : ''; };
    const card = () => { const d = i.closest('details'); d.querySelector('[data-gm]').textContent = answered(MORPHO.cards[+d.querySelector('[data-gm]').dataset.gm], g.morpho); };
    if (i.dataset.g === 'all') { g.equipment = i.checked ? Object.keys(EQUIPMENT) : []; box('eq').forEach(b => { b.checked = i.checked; }); miss(); }
    else if (i.dataset.g === 'eq') { g.equipment = put(g.equipment, i.value); box('all')[0].checked = g.equipment.length === Object.keys(EQUIPMENT).length; miss(); }
    else if (i.dataset.g === 'mq') {
      if (i.value) g.morpho[i.dataset.q] = i.value; else delete g.morpho[i.dataset.q];
      // Trapèzes dominants : trapèzes retirés des muscles prioritaires
      if (i.dataset.q === 'trapezes' && i.value === 'oui' && (g.morpho.prio || []).includes('trapezes')) { g.morpho.prio = g.morpho.prio.filter(x => x !== 'trapezes'); $('[data-g=prio][value=trapezes]').checked = false; }
      card(); if ($('[data-g=prio]')) syncPrio();
    }
    else if (i.dataset.g === 'prio') { g.morpho.prio = put(g.morpho.prio || [], i.value); syncPrio(); }
    else if (i.dataset.g === 'mqm') { g.morpho[i.dataset.q] = put(g.morpho[i.dataset.q] || [], i.value); card(); }
    else if (i.dataset.g === 'zones') g.zones = i.checked;
    else {
      g.refused = put(g.refused, i.value);
      const d = i.closest('details'), n = d.querySelectorAll('input:checked').length;
      d.querySelector('[data-gn]').textContent = n ? n + ' refusé' + (n > 1 ? 's' : '') : '';
    }
  }
  // Objectif et activité gardés dès qu'ils sont choisis (le cyclage en dépend), âge aussi
  if (i.dataset.np) {
    const k = i.dataset.np, pr = db.profile, list = { goal: NUTRI_GOALS, activity: ACTIVITY, trainTime: TRAIN_TIMES }[k], key = k === 'goal' ? 'nutriGoal' : k;
    if (list) { if (Object.hasOwn(list, i.value)) pr[key] = i.value; else delete pr[key]; save(); if (k !== 'trainTime') ui.nutri.calc = null; render(); }
    else if (isInt(+i.value, 14, 100)) { pr.age = +i.value; save(); }
  }
  if ('nm' in i.dataset) { const n = ui.nutri; if (n.adding) n.adding = i.value; else n.meal = i.value; render(); $('[data-nm]').focus(); }
  if (i.dataset.in === 'chart') { ui.chartEx = i.value; ui.chartWk = null; render(); }
  if (i.id === 'importFile' && i.files[0]) {
    i.files[0].text().then(txt => {
      const d = migrate(JSON.parse(txt), DEFAULT_PROGRAM, today(), LIBRARY);
      if (!d) throw new Error();
      if (Object.keys(db.logs).length && !confirm('Remplacer toutes les données de ce téléphone par celles de la sauvegarde ?')) return;
      db = d; save(); applyProgram(); delete ui.err.imp; ui.sid = null; ui.profDraft = null; render();
    }).catch(() => { ui.err.imp = 'Ce fichier n\'est pas une sauvegarde valide.'; render(); });
  }
  if (i.id === 'progFile' && i.files[0]) {
    ui.progOk = ''; ui.progErr = [];
    i.files[0].text().then(txt => {
      let p;
      try { p = JSON.parse(txt); } catch { ui.progErr = ['Le fichier n\'est pas un JSON valide (virgule ou guillemet manquant ?).']; return render(); }
      const errs = validateProgram(p);
      if (!errs.length) errs.push(...programTooLong(p));
      if (errs.length) { ui.progErr = errs; return render(); }
      if (Object.keys(db.logs).length && !confirm('Remplacer le programme ? Tes séances déjà enregistrées sont conservées, mais elles peuvent ne plus correspondre aux nouvelles séances.')) return;
      if (db.pendingEdit && !confirm('Annuler aussi les modifications prévues lundi ?')) return;
      useProgram(p);
      ui.progOk = `Programme « ${p.name} » importé · début le ${frDate(P.start)}${db.profile ? `, semaine ${week()}` : ''}.`; render();
    }).catch(() => { ui.progErr = ['Le fichier n\'a pas pu être lu.']; render(); });
    i.value = '';
  }
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');
openShareLink();
render();
