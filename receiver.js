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
 * Mode démo hors Chromecast : ouvrir index.html?demo puis touches 1 à 9 (ou clic) pour
 * parcourir des états factices ; index.html?demo=N ouvre directement l'écran N.
 */
'use strict';

const NAMESPACE = 'urn:x-cast:com.example.familygames';
const TV_APP = typeof window.FamilyGamesTv !== 'undefined';

let state = { screen: 'idle' };
let deadline = 0;      // performance.now() à laquelle le chrono atteint 0
let frozenMillis = 0;  // temps restant affiché quand le chrono est en pause

// Anciens Chromecast (navigateur intégré ancien) : replaceChildren n'existe qu'à partir de Chrome 86.
if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function (...nodes) {
    while (this.firstChild) this.removeChild(this.firstChild);
    this.append(...nodes);
  };
}

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function setText(root, sel, text) {
  $$(sel, root).forEach(el => emojify(el, text));
}

// ---------------------------------------------------------------------------
// Emojis en images (Twemoji, CC-BY 4.0) : les anciens Chromecast n'ont pas de police emoji
// couleur et affichent des carrés vides. Tout emoji affiché doit figurer dans cette table
// (fichiers dans emoji/) ; les autres restent du texte.
// ---------------------------------------------------------------------------

const EMOJI = {
  '🎭': '1f3ad', '🎨': '1f3a8', '🔄': '1f504', '🎯': '1f3af', '📖': '1f4d6',
  '✅': '2705', '❌': '274c', '⏭': '23ed', '⭐': '2b50', '⏸': '23f8', '⏰': '23f0', '📺': '1f4fa',
  '🥇': '1f947', '🥈': '1f948', '🥉': '1f949', '🏆': '1f3c6', '🤝': '1f91d',
  '🎩': '1f3a9', '🗣': '1f5e3', '☝': '261d'
};

/** Verbe à l'infinitif pour l'annonce du tour (« C'est à Léa de mimer ! »). */
const VERBS = { mime: 'mimer', dessine: 'dessiner', devine: 'faire deviner' };

/** Remplace le contenu de [el] par [text], emojis connus remplacés par des images. */
function emojify(el, text) {
  const nodes = [];
  let buffer = '';
  for (const ch of String(text).replace(/️/g, '')) {
    const code = EMOJI[ch];
    if (!code) { buffer += ch; continue; }
    if (buffer) { nodes.push(document.createTextNode(buffer)); buffer = ''; }
    const img = document.createElement('img');
    img.className = 'emoji';
    img.alt = ch;
    img.src = `emoji/${code}.svg`;
    nodes.push(img);
  }
  if (buffer) nodes.push(document.createTextNode(buffer));
  el.replaceChildren(...nodes);
}

// ---------------------------------------------------------------------------
// Sons (joués par la télé ; le téléphone se tait quand il diffuse) — Web Audio, sans fichier
// ---------------------------------------------------------------------------

let audioCtx = null;

function audio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function tone(freq, at, duration, type, volume) {
  const ctx = audio();
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

const sounds = {
  /** Bip des 5 dernières secondes. */
  beep() { tone(880, 0, 0.15, 'sine', 0.6); },
  /** Alarme de fin de chrono (~0,8 s). */
  timeUp() { [0, 1, 2, 3].forEach(i => tone(i % 2 ? 660 : 990, i * 0.2, 0.18, 'square', 0.3)); }
};

function playSound(name) {
  try { sounds[name](); } catch (e) { /* audio indisponible : on ignore */ }
}

let lastBeep = Infinity; // dernière seconde bipée (décroissante) pendant le tour en cours

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------

function render(next) {
  const previousScreen = state.screen;
  state = Object.assign({ screen: 'idle', scores: [], totals: [] }, next);
  if (previousScreen === 'playing' && state.screen === 'timeUp') playSound('timeUp');
  const screenId = 'screen-' + state.screen;
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === screenId));
  const root = document.getElementById(screenId) || document.getElementById('screen-idle');
  document.documentElement.style.setProperty('--team', state.teamColor || '#5C6BC0');

  // Chrono : resynchronisé à chaque message
  frozenMillis = state.remainingMillis || 0;
  deadline = performance.now() + frozenMillis;

  setText(root, '.game', `${state.emoji || ''} ${state.gameName || ''}`.trim());
  setText(root, '.round', state.roundTitle
    || (state.totalRounds > 1 ? `Manche ${state.round} / ${state.totalRounds}` : ''));
  setText(root, '.team-name', state.teamName || '');
  setText(root, '.counters', counters());
  setText(root, '.session-name', state.sessionName || '');
  const n = state.gamesPlayed || 0;
  setText(root, '.games-played', n > 0 ? `${n} jeu${n > 1 ? 'x' : ''} joué${n > 1 ? 's' : ''}` : '');

  switch (state.screen) {
    case 'idle':
      emojify($('#idle-text'), state.gameName
        ? `${state.emoji} ${state.gameName} — préparation de la partie…`
        : state.sessionName
          ? `« ${state.sessionName} » — choisissez un jeu sur le téléphone`
          : TV_APP
            ? 'Sur le téléphone : ouvrez un jeu puis touchez l\'icône TV 📺'
            : 'En attente de la partie…');
      break;
    case 'ready':
      setText(root, '.performer', state.performerName
        ? `C'est à ${state.performerName} de ${VERBS[state.verb] || 'jouer'} !`
        : 'À vous de jouer !');
      break;
    case 'playing':
      setText(root, '.performer', state.performerName || '');
      // Chapeau ! : consigne de la manche à la place des étoiles
      setText(root, '.level', state.roundTitle || '⭐'.repeat(Math.max(1, Math.min(3, state.level || 1))));
      fillCard($('.card', root), state.card);
      root.classList.toggle('paused', !state.running);
      break;
    case 'timeUp':
      fillCard($('.card', root), state.card, true);
      break;
    case 'results':
      renderResults(root);
      break;
    case 'scoreboard':
      fillRanking($('.totals-ranking', root), ranked(state.totals));
      emojify($('.next-game', root), state.gameName
        ? `Jeu : ${state.emoji} ${state.gameName}`
        : 'Choisissez le prochain jeu sur le téléphone');
      break;
    case 'podium':
      renderPodium(root);
      break;
    case 'question': {
      // Contrario : seul l'intitulé est envoyé par le téléphone (jamais les indices ni la solution)
      const reader = state.performerName;
      emojify($('.reader', root), reader
        ? `📖 ${reader} ${state.card ? 'lit la carte' : 'tire une carte…'}`
        : '📖 Nouvelle carte…');
      setText(root, '.card-count', state.totalCards > 0
        ? `Carte ${state.cardNumber} / ${state.totalCards}`
        : `Carte ${state.cardNumber || 1}`);
      fillCard($('.card', root), state.card);
      break;
    }
  }
  renderScores(root);
  tick();
}

function counters() {
  const f = state.turnFound || 0;
  const m = state.turnMissed || 0;
  const p = state.turnPassed || 0;
  const s = n => (n > 1 ? 's' : '');
  const parts = [`✅ ${f} trouvée${s(f)}`];
  if (state.canMiss) parts.push(`❌ ${m} ratée${s(m)}`);
  // Chapeau ! : pas de « Passer » en manche 1
  if (!(state.roundTitle && state.round === 1)) parts.push(`⏭ ${p} passée${s(p)}`);
  if (state.roundTitle) parts.push(`🎩 ${state.cardsLeft || 0} dans le chapeau`);
  return parts.join(' · ');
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
    pts.textContent = fmt(s.points);
    div.append(name, pts);
    return div;
  }));
}

const MEDALS = ['🥇', '🥈', '🥉'];

function ranked(scores) {
  return [...(scores || [])].sort((a, b) => b.points - a.points);
}

/** 6.5 → « 6,5 » (demi-points : « Passer » coûte 0,5 point). */
function fmt(p) {
  const n = Number(p) || 0;
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}

function points(p) {
  return `${fmt(p)} pt${Math.abs(p) >= 2 ? 's' : ''}`;
}

/** Titre du gagnant (ou égalité) d'un classement déjà trié. */
function winnerTitle(list, label, fallback) {
  const top = list[0];
  if (!top || top.points <= 0) return fallback;
  if (list.length > 1 && list[1].points === top.points) return '🤝 Égalité !';
  return `🏆 ${label} : ${top.name}`;
}

/** Liste classée ; [offset] = rang du premier élément (pour la suite du podium). */
function fillRanking(ol, list, offset = 0) {
  if (!ol) return;
  ol.replaceChildren(...list.map((s, i) => {
    const li = document.createElement('li');
    li.style.setProperty('--c', s.color);
    const name = document.createElement('span');
    emojify(name, `${MEDALS[i + offset] || (i + offset + 1) + '.'} ${s.name}`);
    const pts = document.createElement('span');
    pts.textContent = points(s.points);
    li.append(name, pts);
    return li;
  }));
}

function renderResults(root) {
  const game = ranked(state.scores);
  emojify($('.winner', root), winnerTitle(game, 'Vainqueur', 'Fin du jeu'));
  fillRanking($('.game-ranking', root), game);
  // Classement de la partie : seulement si d'autres jeux ont déjà été joués (sinon identique).
  const showTotals = (state.gamesPlayed || 0) > 0 && (state.totals || []).length > 0;
  $('.totals-column', root).style.display = showTotals ? '' : 'none';
  root.classList.toggle('with-totals', showTotals);
  if (showTotals) fillRanking($('.totals-ranking', root), ranked(state.totals));
}

function renderPodium(root) {
  const list = ranked(state.totals);
  emojify($('.winner', root), winnerTitle(list, 'Grand vainqueur', 'Fin de la partie'));
  // Ordre visuel : 2e, 1er, 3e
  const steps = [1, 0, 2].filter(i => i < list.length);
  $('.podium', root).replaceChildren(...steps.map(i => {
    const s = list[i];
    const step = document.createElement('div');
    step.className = `step place-${i + 1}`;
    step.style.setProperty('--c', s.color);
    const name = document.createElement('div');
    name.className = 'step-name';
    name.textContent = s.name;
    const block = document.createElement('div');
    block.className = 'step-block';
    const medal = document.createElement('div');
    medal.className = 'step-medal';
    emojify(medal, MEDALS[i]);
    const pts = document.createElement('div');
    pts.className = 'step-points';
    pts.textContent = points(s.points);
    block.append(medal, pts);
    step.append(name, block);
    return step;
  }));
  fillRanking($('.rest-ranking', root), list.slice(3), 3);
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

  // Bips des 5 dernières secondes (une fois par seconde, même après une resynchronisation)
  if (state.screen === 'playing' && state.running && seconds >= 1 && seconds <= 5) {
    if (seconds < lastBeep) {
      lastBeep = seconds;
      playSound('beep');
    }
  } else if (state.screen !== 'playing' || seconds > 5) {
    lastBeep = Infinity;
  }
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
  { name: 'Les Bleus', color: '#64B5F6', points: 6.5 },
  { name: 'Les Verts', color: '#81C784', points: 2 }
];
const DEMO_TOTALS = [
  { name: 'Les Rouges', color: '#E57373', points: 14 },
  { name: 'Les Bleus', color: '#64B5F6', points: 17 },
  { name: 'Les Verts', color: '#81C784', points: 9 },
  { name: 'Les Jaunes', color: '#FFD54F', points: 5 }
];
const DEMO_BASE = {
  gameName: 'Mimes', emoji: '🎭', verb: 'mime', teamName: 'Les Bleus', teamColor: '#64B5F6',
  performerName: 'Léa', round: 1, totalRounds: 2, turnSeconds: 60, turnFound: 2, turnPassed: 1,
  turnMissed: 1, canMiss: true,
  scores: DEMO_SCORES, sessionName: 'Soirée jeux', totals: DEMO_TOTALS, gamesPlayed: 2
};
const DEMO_CHAPEAU = Object.assign({}, DEMO_BASE, {
  gameName: 'Chapeau !', emoji: '🎩', verb: 'devine', round: 2, totalRounds: 3, turnSeconds: 30,
  roundTitle: 'Manche 2 / 3 · ☝️ Un seul mot', cardsLeft: 17, turnFound: 3, turnPassed: 1, turnMissed: 0, canMiss: false
});
const DEMO_STATES = [
  { screen: 'idle' },
  Object.assign({}, DEMO_BASE, { screen: 'ready', level: 2 }),
  Object.assign({}, DEMO_BASE, { screen: 'playing', card: 'Avoir un poil dans la main', level: 2, remainingMillis: 42000, running: true }),
  Object.assign({}, DEMO_BASE, { screen: 'playing', card: 'Girafe', level: 1, remainingMillis: 6000, running: true }),
  Object.assign({}, DEMO_BASE, { screen: 'timeUp', card: 'Girafe', level: 1 }),
  Object.assign({}, DEMO_BASE, { screen: 'results' }),
  { screen: 'scoreboard', sessionName: 'Soirée jeux', totals: DEMO_TOTALS, gamesPlayed: 2 },
  { screen: 'question', gameName: 'Contrario', emoji: '🔄', performerName: 'Léa', card: 'La laide en forêt assoupie',
    cardNumber: 3, totalCards: 20, scores: DEMO_SCORES, sessionName: 'Soirée jeux', totals: DEMO_TOTALS, gamesPlayed: 2 },
  { screen: 'question', gameName: 'Contrario', emoji: '🔄', performerName: 'Hugo', card: null,
    cardNumber: 4, totalCards: 0, scores: DEMO_SCORES, sessionName: 'Soirée jeux', totals: DEMO_TOTALS, gamesPlayed: 2 },
  Object.assign({}, DEMO_CHAPEAU, { screen: 'ready', round: 1, roundTitle: 'Manche 1 / 3 · 🗣️ Décrire', cardsLeft: 40 }),
  Object.assign({}, DEMO_CHAPEAU, { screen: 'playing', card: 'Victor Hugo', remainingMillis: 21000, running: true }),
  { screen: 'podium', sessionName: 'Soirée jeux', totals: DEMO_TOTALS, gamesPlayed: 4 }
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
  // index.html?demo=6 : ouvre directement le 6e écran (captures d'écran)
  show((parseInt(new URLSearchParams(location.search).get('demo'), 10) || 1) - 1);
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

// Emojis du HTML statique
$$('[data-emojify]').forEach(el => emojify(el, el.textContent));

// Mode télé : point d'entrée appelé par TvActivity.
window.familyGamesRender = render;

if (TV_APP) {
  render({ screen: 'idle' });
} else if (new URLSearchParams(location.search).has('demo') || typeof cast === 'undefined') {
  startDemo();
} else {
  startCast();
}
