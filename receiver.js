/*
 * FamilyGames TV — page affichée par la télé.
 *
 * Deux modes :
 *  - receiver Google Cast (CAF v3), hébergé sur GitHub Pages : TvState reçu sur le canal NAMESPACE ;
 *  - Mode télé : page embarquée dans l'APK et ouverte par TvActivity (Android TV), qui appelle
 *    window.familyGamesRender(state) (détecté via l'objet window.FamilyGamesTv injecté par l'appli).
 *
 * Le téléphone envoie un objet TvState (voir app/.../cast/TvProtocol.kt) à chaque changement
 * significatif. Cette page ne fait qu'afficher cet état ; seul le chrono est décompté localement.
 *
 * Mode démo hors Chromecast : ouvrir index.html?demo puis touches 1 à 6 (ou clic) pour
 * parcourir des états factices.
 */
'use strict';

const NAMESPACE = 'urn:x-cast:com.example.familygames';
const TV_APP = typeof window.FamilyGamesTv !== 'undefined';

let state = { screen: 'idle' };
let deadline = 0;      // performance.now() à laquelle le chrono atteint 0
let frozenMillis = 0;  // temps restant affiché quand le chrono est en pause

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function setText(root, sel, text) {
  $$(sel, root).forEach(el => { el.textContent = text; });
}

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------

function render(next) {
  state = Object.assign({ screen: 'idle', scores: [] }, next);
  const screenId = 'screen-' + state.screen;
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === screenId));
  const root = document.getElementById(screenId) || document.getElementById('screen-idle');
  document.documentElement.style.setProperty('--team', state.teamColor || '#5C6BC0');

  // Chrono : resynchronisé à chaque message
  frozenMillis = state.remainingMillis || 0;
  deadline = performance.now() + frozenMillis;

  setText(root, '.game', `${state.emoji || ''} ${state.gameName || ''}`.trim());
  setText(root, '.round', state.totalRounds > 1 ? `Manche ${state.round} / ${state.totalRounds}` : '');
  setText(root, '.team-name', state.teamName || '');
  setText(root, '.counters', counters());

  switch (state.screen) {
    case 'idle':
      $('#idle-text').textContent = state.gameName
        ? `${state.emoji} ${state.gameName} — préparation de la partie…`
        : TV_APP
          ? 'Sur le téléphone : ouvrez Mimes ou Pictionnary puis touchez l\'icône TV 📺'
          : 'En attente de la partie…';
      break;
    case 'ready':
      setText(root, '.performer', state.performerName
        ? `C'est à ${state.performerName} de ${state.verb === 'mime' ? 'mimer' : 'dessiner'} !`
        : 'À vous de jouer !');
      break;
    case 'playing':
      setText(root, '.performer', state.performerName || '');
      setText(root, '.level', '★'.repeat(Math.max(1, Math.min(3, state.level || 1))));
      fillCard($('.card', root), state.card);
      root.classList.toggle('paused', !state.running);
      break;
    case 'timeUp':
      fillCard($('.card', root), state.card, true);
      break;
    case 'results':
      renderResults(root);
      break;
  }
  if (state.screen !== 'results') renderScores(root);
  tick();
}

function counters() {
  const f = state.turnFound || 0;
  const p = state.turnPassed || 0;
  return `✓ ${f} trouvée${f > 1 ? 's' : ''} · ⏭ ${p} passée${p > 1 ? 's' : ''}`;
}

function fillCard(el, text, small) {
  if (!el) return;
  el.textContent = text || '';
  el.style.visibility = text ? 'visible' : 'hidden';
  el.classList.remove('medium', 'long');
  if (!small && text) {
    if (text.length > 40) el.classList.add('long');
    else if (text.length > 18) el.classList.add('medium');
  }
}

function renderScores(root) {
  const footer = $('.scores', root);
  if (!footer) return;
  footer.replaceChildren(...(state.scores || []).map(s => {
    const div = document.createElement('div');
    div.className = 'score' + (s.name === state.teamName ? ' current' : '');
    div.style.setProperty('--c', s.color);
    const name = document.createElement('span');
    name.textContent = s.name;
    const pts = document.createElement('b');
    pts.textContent = s.points;
    div.append(name, pts);
    return div;
  }));
}

function renderResults(root) {
  const ranked = [...(state.scores || [])].sort((a, b) => b.points - a.points);
  const medals = ['🥇', '🥈', '🥉'];
  const top = ranked[0];
  const tie = ranked.length > 1 && top && ranked[1].points === top.points;
  $('.winner', root).textContent = !top || top.points <= 0 ? 'Fin du jeu'
    : tie ? '🤝 Égalité !' : `🏆 ${top.name} gagne !`;
  $('.ranking', root).replaceChildren(...ranked.map((s, i) => {
    const li = document.createElement('li');
    li.style.setProperty('--c', s.color);
    const name = document.createElement('span');
    name.textContent = `${medals[i] || (i + 1) + '.'} ${s.name}`;
    const pts = document.createElement('span');
    pts.textContent = `${s.points} pt${Math.abs(s.points) > 1 ? 's' : ''}`;
    li.append(name, pts);
    return li;
  }));
}

// ---------------------------------------------------------------------------
// Chrono local
// ---------------------------------------------------------------------------

function tick() {
  const timer = $('#screen-playing .timer');
  const ms = state.running ? Math.max(0, deadline - performance.now()) : frozenMillis;
  const seconds = Math.ceil(ms / 1000);
  timer.textContent = seconds;
  timer.classList.toggle('warning', seconds <= 5);
}

function loop() {
  if (state.screen === 'playing' && state.running) tick();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------------------
// Démarrage : Chromecast ou mode démo
// ---------------------------------------------------------------------------

const DEMO_SCORES = [
  { name: 'Les Rouges', color: '#E57373', points: 4 },
  { name: 'Les Bleus', color: '#64B5F6', points: 6 },
  { name: 'Les Verts', color: '#81C784', points: 2 }
];
const DEMO_BASE = {
  gameName: 'Mimes', emoji: '🎭', verb: 'mime', teamName: 'Les Bleus', teamColor: '#64B5F6',
  performerName: 'Léa', round: 1, totalRounds: 2, turnSeconds: 60, turnFound: 2, turnPassed: 1,
  scores: DEMO_SCORES
};
const DEMO_STATES = [
  { screen: 'idle' },
  Object.assign({}, DEMO_BASE, { screen: 'ready', level: 2 }),
  Object.assign({}, DEMO_BASE, { screen: 'playing', card: 'Avoir un poil dans la main', level: 2, remainingMillis: 42000, running: true }),
  Object.assign({}, DEMO_BASE, { screen: 'playing', card: 'Girafe', level: 1, remainingMillis: 6000, running: true }),
  Object.assign({}, DEMO_BASE, { screen: 'timeUp', card: 'Girafe', level: 1 }),
  Object.assign({}, DEMO_BASE, { screen: 'results' })
];

function startDemo() {
  let index = 0;
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  document.body.append(bar);
  const show = i => {
    index = (i + DEMO_STATES.length) % DEMO_STATES.length;
    render(DEMO_STATES[index]);
    bar.textContent = `Démo ${index + 1}/${DEMO_STATES.length} — touches 1-${DEMO_STATES.length}, P = pause, clic = suivant`;
  };
  document.addEventListener('keydown', e => {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= DEMO_STATES.length) show(n - 1);
    if (e.key.toLowerCase() === 'p' && state.screen === 'playing') {
      const remaining = state.running ? Math.max(0, deadline - performance.now()) : frozenMillis;
      render(Object.assign({}, state, { running: !state.running, remainingMillis: remaining }));
    }
  });
  document.addEventListener('click', () => show(index + 1));
  show(0);
}

function startCast() {
  const context = cast.framework.CastReceiverContext.getInstance();
  const options = new cast.framework.CastReceiverOptions();
  options.disableIdleTimeout = true; // pas de média : sans cela le Chromecast ferme l'app au bout de 5 min
  options.customNamespaces = { [NAMESPACE]: cast.framework.system.MessageType.JSON };
  context.addCustomMessageListener(NAMESPACE, event => {
    const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    render(data);
  });
  context.start(options);
}

// Mode télé : point d'entrée appelé par TvActivity.
window.familyGamesRender = render;

if (TV_APP) {
  render({ screen: 'idle' });
} else if (new URLSearchParams(location.search).has('demo') || typeof cast === 'undefined') {
  startDemo();
} else {
  startCast();
}
