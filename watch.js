'use strict';

// Le lecteur Android ne distingue pas la montre des autres télécommandes.
function watchContext() {
  const w = ui.watch;
  return w && ui.tab === 'work' && ui.focus && w.sid === ui.sid && w.key === wk()
    && !db.logs[w.key+'|'+w.sid]?.done && !ui.blocked && !ui.gen && !ui.pe;
}

function watchResumeRest() {
  if (!ui.rest?.pausedMs) return;
  ui.rest.end = Date.now() + ui.rest.pausedMs;
  delete ui.rest.pausedMs;
}

function stopWatch() {
  const w = ui.watch;
  if (!w) return;
  ui.watch = null;
  watchResumeRest();
  for (const action of w.handlers) navigator.mediaSession.setActionHandler(action,null);
  navigator.mediaSession.metadata = null;
  navigator.mediaSession.playbackState = 'none';
  w.audio.pause();
  w.audio.removeAttribute('src');
  w.audio.load();
  URL.revokeObjectURL(w.url);
}

function stopWatchAndRender(message = '') {
  stopWatch();
  ui.watchError = message;
  render();
}

function watchDisplay() {
  const w = ui.watch, status = $('#watch-status');
  if (!w || !status) return;
  const row = $('.set-row.cur'), btn = row?.querySelector('[data-a="set"]');
  if (w.page !== ui.open) { w.page = ui.open; w.undo = null; w.note = ''; }
  const id = btn?.dataset.ex, i = Number(btn?.dataset.i);
  const name = id ? (exById(id)?.n || CATALOGUE.find(x=>x.id===id)?.n || id) : '';
  const next = btn ? 'S'+(i+1)+' · '+name : 'Exercice terminé';
  const phase = w.audio.paused ? 'En pause · Lecture pour reprendre' : ui.rest ? 'Repos' : next;
  const text = (w.note || phase) + (w.note ? ' · '+phase : '');
  if (status.textContent !== text) status.textContent = text;
  const title = w.note || phase;
  if (window.MediaMetadata && w.title !== title+'|'+next) {
    w.title = title+'|'+next;
    navigator.mediaSession.metadata = new MediaMetadata({title,artist:'MorphoTrack · '+next,album:'Musculation'});
  }
}

function watchNotice(text) {
  const w = ui.watch;
  if (!w) return;
  w.note = text;
  watchDisplay();
  setTimeout(()=>{if(ui.watch === w && w.note === text){w.note='';watchDisplay();}},3000);
}

function watchCommand(w,action) {
  if (ui.watch !== w) return;
  if (!watchContext() || !$('#watch-status')) return stopWatchAndRender();
  const now = Date.now();
  if (action === 'pause') {
    if (ui.rest && !ui.rest.pausedMs && ui.rest.end > now) ui.rest.pausedMs = Math.max(1000,ui.rest.end-now);
    w.audio.pause();
    navigator.mediaSession.playbackState='paused';
    w.note=''; tick(); return;
  }
  if (action === 'play') {
    w.audio.play().catch(()=>{if (ui.watch===w) stopWatchAndRender('Lecture impossible. Réactive la montre.');});
    return;
  }
  // Guide de tempo ouvert : la série peut être validée, ce qui le ferme
  if (w.audio.paused || w.busy || ui.swap || ui.hold || document.querySelector('dialog[open]:not(.guide)')) return;
  if (now - w.last < 1000) return;
  const log = db.logs[w.key+'|'+w.sid];
  if (!log) return;
  if (action === 'previoustrack') {
    const u = w.undo;
    if (!u || u.page !== ui.open || !log.ex[u.id]?.[u.i]?.done || !curPage().includes(u.id)) return watchNotice('Aucune série à annuler');
    w.last = now; w.undo = null;
    if (ui.rest === u.rest) ui.rest = null;
    ui.restEnd = 0;
    toggleSet(u.id,u.i,true);
    watchNotice('Série annulée'); return;
  }
  if (action !== 'nexttrack') return;
  if (ui.rest && ui.rest.end > now) return watchNotice('Repos en cours');
  const row = $('.set-row.cur'), btn = row?.querySelector('[data-a="set"]');
  if (!btn) return watchNotice('Exercice terminé');
  const id = btn.dataset.ex, i = Number(btn.dataset.i);
  if (log.ex[id]?.[i]?.done || !curPage().includes(id)) return;
  const kg = row.querySelector('[data-in="kg"]'), reps = row.querySelector('[data-in="reps"]');
  if (!kg) return watchNotice('Chrono manuel sur le téléphone');
  const value = reps.value || (/^\d+$/.test(reps.placeholder) ? reps.placeholder : '');
  if (!(kg.valueAsNumber >= 0) || !Number.isInteger(+value) || +value < 1 || reps.validity.badInput) {
    watchNotice('Saisis charge et répétitions'); beep(330,[0,0.25]); return;
  }
  w.last = now;
  toggleSet(id,i,true);
  if (log.ex[id]?.[i]?.done) {
    w.undo = {id,i,page:ui.open,rest:ui.rest};
    watchNotice('Série '+(i+1)+' validée');
    beep(740,[0]);
  }
}

async function startWatch() {
  if (ui.watch || !$('#watch-status')) return;
  ui.watchError = '';
  const w = ui.watch = {audio:new Audio(),url:makeWatchTrack(),handlers:[],sid:ui.sid,key:wk(),last:0,busy:true};
  const media = navigator.mediaSession;
  try {
    w.audio.loop = true; w.audio.src = w.url;
    for (const action of ['nexttrack','previoustrack','pause','play']) {
      media.setActionHandler(action,()=>watchCommand(w,action));
      w.handlers.push(action);
    }
    w.audio.onplaying = ()=>{
      if(ui.watch !== w) return;
      watchResumeRest(); media.playbackState='playing'; w.busy=false; tick();
    };
    w.audio.onpause = ()=>{
      if(ui.watch !== w || !w.audio.paused) return;
      media.playbackState='paused'; watchDisplay();
    };
    const playing = w.audio.play();
    render(); await playing;
  } catch {
    if (ui.watch === w) stopWatchAndRender('Commandes indisponibles. Vérifie la lecture audio dans Chrome.');
  }
}
window.addEventListener('pagehide',()=>{ if (ui.watch) stopWatchAndRender(); });

// Source locale de plus de cinq secondes pour la session multimédia Android.
function makeWatchTrack() {
  const rate = 8000, size = 12*rate, bytes = new Uint8Array(44+size);
  const view = new DataView(bytes.buffer);
  const word = (offset,text) => [...text].forEach((ch,i)=>bytes[offset+i]=ch.charCodeAt(0));
  word(0,'RIFF'); view.setUint32(4,size+36,true); word(8,'WAVEfmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate,true);
  view.setUint16(32,1,true); view.setUint16(34,8,true);
  word(36,'data'); view.setUint32(40,size,true); bytes.fill(128,44);
  for(let i=0;i<1200;i++) bytes[44+i]=128+Math.round(9*Math.sin(Math.PI*i/1200)*Math.sin(2*Math.PI*440*i/rate));
  return URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
}
