/* ==========================================================================
   Chang Royale — Application Controller, Clash Royale Placement Controls,
   50-Card Deck Builder, In-Battle Emotes & Online 1v1 Multiplayer Loop
   ========================================================================== */

import { ArenaRenderer3D } from './renderer3d.js';
import { ChangRoyaleNet, sanitizeRoomCode } from './net.js';

const D = window.CRData;
const Audio = window.CRAudio;
const { MatchEngine } = window.CREngine;

const PLAYER_NAME_KEY = 'chang_royale_player_name';
const RARITY_ORDER = { common: 0, rare: 1, epic: 2, legendary: 3, chang: 4 };
const RARITY_LABELS = {
  common: 'COMMON',
  rare: 'RARE',
  epic: 'EPIC',
  legendary: 'LEGENDARY',
  chang: 'CHANG',
};

const EMOTE_DEFS = {
  crown: {
    label: 'ROYAL!',
    cls: 'eb-crown',
    svg: '<svg viewBox="0 0 24 24"><path d="M3 18h18l1.2-10.5L17 12l-5-7.5L7 12l-5.2-4.5L3 18z"/><path d="M5 20h14"/></svg>',
  },
  flame: {
    label: 'FIRE!',
    cls: 'eb-flame',
    svg: '<svg viewBox="0 0 24 24"><path d="M12.5 2.5c.8 3.6-2.5 5.3-2.5 8.3 0 1.3.9 2.2 2 2.2 1.5 0 2.3-1.4 2.1-3.1 2.4 1.6 3.9 4 3.9 6.6a6 6 0 1 1-12 0c0-3.5 2.5-6.2 4.5-8.6.9-1.1 1.7-2.6 2-5.4z"/></svg>',
  },
  shield: {
    label: 'DEFEND!',
    cls: 'eb-shield',
    svg: '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v5.5c0 4.6-3 8.2-7 9.8-4-1.6-7-5.2-7-9.8V6l7-3z"/><path d="M12 7.5v8.5M8.8 11.5h6.4"/></svg>',
  },
  thumbs: {
    label: 'GG!',
    cls: 'eb-thumbs',
    svg: '<svg viewBox="0 0 24 24"><path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3zm0 0l3.8-6.6A1.8 1.8 0 0 1 14 5.5V9h4.6a2 2 0 0 1 1.95 2.43l-1.35 6A2 2 0 0 1 17.25 19H7"/></svg>',
  },
};

// DOM References
const el = {
  arenaWrap: document.querySelector('.arena-wrap'),
  canvas: document.getElementById('arenaCanvas'),
  hudCanvas: document.getElementById('hudCanvas'),
  titleBar: document.getElementById('titleBar'),
  battleHud: document.getElementById('battleHud'),
  battleDock: document.getElementById('battleDock'),
  titleOverlay: document.getElementById('titleOverlay'),
  multiplayerOverlay: document.getElementById('multiplayerOverlay'),
  draftOverlay: document.getElementById('draftOverlay'),
  deckOverlay: document.getElementById('deckOverlay'),
  pauseOverlay: document.getElementById('pauseOverlay'),
  resultOverlay: document.getElementById('resultOverlay'),
  resultSheet: document.querySelector('.result-sheet'),

  arenaRank: document.getElementById('arenaRank'),
  arenaName: document.getElementById('arenaName'),
  trophyCount: document.getElementById('trophyCount'),
  titleAvgElixir: document.getElementById('titleAvgElixir'),

  btnBattle: document.getElementById('btnBattle'),
  btnOnline: document.getElementById('btnOnline'),
  btnDeck: document.getElementById('btnDeck'),
  btnEmote: document.getElementById('btnEmote'),
  btnPause: document.getElementById('btnPause'),
  btnResume: document.getElementById('btnResume'),
  btnForfeit: document.getElementById('btnForfeit'),
  btnRematch: document.getElementById('btnRematch'),
  btnResultMenu: document.getElementById('btnResultMenu'),
  btnRandomDeck: document.getElementById('btnRandomDeck'),
  btnDeckDone: document.getElementById('btnDeckDone'),
  btnDraftCancel: document.getElementById('btnDraftCancel'),
  btnThemeTitle: document.getElementById('btnThemeTitle'),
  btnThemeHud: document.getElementById('btnThemeHud'),
  btnMuteTitle: document.getElementById('btnMuteTitle'),
  btnMuteHud: document.getElementById('btnMuteHud'),

  playerCrowns: document.getElementById('playerCrowns'),
  enemyCrowns: document.getElementById('enemyCrowns'),
  enemyDeckLabel: document.getElementById('enemyDeckLabel'),
  netPingBadge: document.getElementById('netPingBadge'),
  netPingVal: document.getElementById('netPingVal'),
  clockBadge: document.getElementById('clockBadge'),
  phaseBadge: document.getElementById('phaseBadge'),

  emoteBar: document.getElementById('emoteBar'),
  emoteBubblePlayer: document.getElementById('emoteBubblePlayer'),
  emoteBubbleEnemy: document.getElementById('emoteBubbleEnemy'),
  battleToast: document.getElementById('battleToast'),

  elixirValue: document.getElementById('elixirValue'),
  elixirFill: document.getElementById('elixirFill'),
  elixirRate: document.getElementById('elixirRate'),
  nextCardBox: document.getElementById('nextCardBox'),
  handCards: document.getElementById('handCards'),
  dragGhost: document.getElementById('dragGhost'),

  deckAvgElixir: document.getElementById('deckAvgElixir'),
  deckActiveGrid: document.getElementById('deckActiveGrid'),
  deckCollectionGrid: document.getElementById('deckCollectionGrid'),
  deckFilterStrip: document.getElementById('deckFilterStrip'),
  btnDeckSort: document.getElementById('btnDeckSort'),
  collectionHeading: document.getElementById('collectionHeading'),
  swapHint: document.getElementById('swapHint'),
  inspPortrait: document.getElementById('inspPortrait'),
  inspName: document.getElementById('inspName'),
  inspRarity: document.getElementById('inspRarity'),
  inspRole: document.getElementById('inspRole'),
  inspDesc: document.getElementById('inspDesc'),
  inspStats: document.getElementById('inspStats'),
  aiTierStrip: document.getElementById('aiTierStrip'),

  draftHeading: document.getElementById('draftHeading'),
  draftChoices: document.getElementById('draftChoices'),

  pauseKicker: document.getElementById('pauseKicker'),
  pauseTitle: document.getElementById('pauseTitle'),

  resultKicker: document.getElementById('resultKicker'),
  resultTitle: document.getElementById('resultTitle'),
  resPlayerCrowns: document.getElementById('resPlayerCrowns'),
  resEnemyCrowns: document.getElementById('resEnemyCrowns'),
  resultTrophy: document.getElementById('resultTrophy'),
  resultStats: document.getElementById('resultStats'),

  mpStatusBadge: document.getElementById('mpStatusBadge'),
  btnMpClose: document.getElementById('btnMpClose'),
  mpNameInput: document.getElementById('mpNameInput'),
  mpLobbyView: document.getElementById('mpLobbyView'),
  mpWaitView: document.getElementById('mpWaitView'),
  btnQuickMatch: document.getElementById('btnQuickMatch'),
  btnCreateRoom: document.getElementById('btnCreateRoom'),
  mpRoomInput: document.getElementById('mpRoomInput'),
  btnJoinRoom: document.getElementById('btnJoinRoom'),
  mpWaitTitle: document.getElementById('mpWaitTitle'),
  mpWaitSub: document.getElementById('mpWaitSub'),
  mpRoomCodeWrap: document.getElementById('mpRoomCodeWrap'),
  mpRoomCodeDisplay: document.getElementById('mpRoomCodeDisplay'),
  btnCopyInvite: document.getElementById('btnCopyInvite'),
  btnMpCancel: document.getElementById('btnMpCancel'),
  mpErrorMsg: document.getElementById('mpErrorMsg'),
};

let save = D.loadSave();
const renderer = new ArenaRenderer3D(el.canvas, el.hudCanvas);
const net = new ChangRoyaleNet();

// Playable card roster helper (excludes hidden spawn-only sub-units)
function getPlayableCards() {
  if (Array.isArray(D.PLAYABLE_CARDS) && D.PLAYABLE_CARDS.length > 0) {
    return D.PLAYABLE_CARDS;
  }
  return D.CARDS.filter((c) => !c.hiddenInCollection);
}

function getCardRarity(card) {
  if (!card) return 'common';
  if (card.rarity && RARITY_LABELS[card.rarity]) return card.rarity;
  return card.signature ? 'chang' : 'common';
}

function rarityClass(card) {
  return `rarity-${getCardRarity(card)}`;
}

function setRarityClass(node, card) {
  if (!node) return;
  node.classList.remove(
    'rarity-common',
    'rarity-rare',
    'rarity-epic',
    'rarity-legendary',
    'rarity-chang',
    'signature'
  );
  const r = getCardRarity(card);
  node.classList.add(`rarity-${r}`);
  if (card && (card.signature || r === 'chang')) {
    node.classList.add('signature');
  }
}

// Studio-rendered 3D portraits (render active 8-card deck immediately on boot; lazy-stream remaining 42)
let cardPortraits = {};
function refreshPortraitImgs(cache) {
  if (cache && typeof cache === 'object') {
    cardPortraits = cache;
  }
  const frames = document.querySelectorAll('[data-portrait-card]');
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const cid = frame.dataset.portraitCard;
    const src = cardPortraits[cid];
    if (!src) continue;
    const existingImg = frame.querySelector('img.card-portrait');
    if (existingImg) continue;
    frame.innerHTML = `<img class="card-portrait" src="${src}" alt="" draggable="false" />`;
  }
}

try {
  if (typeof renderer.ensurePortraits === 'function') {
    cardPortraits = renderer.ensurePortraits(save.deck.slice(), refreshPortraitImgs) || {};
  } else if (typeof renderer.renderCardPortraits === 'function') {
    cardPortraits = renderer.renderCardPortraits(save.deck.slice(), refreshPortraitImgs) || {};
  }
} catch (err) {
  console.warn('[ChangRoyale] 3D portrait studio fallback:', err);
  cardPortraits = {};
}

// App screen & match state
let screen = 'title'; // 'title' | 'deck' | 'draft' | 'multiplayer' | 'battle' | 'result'
let engine = null;
let resultRecorded = false;
let lastDisplayedWholeElixir = -1;

// Online 1v1 match state
let onlineMatch = null; // { active, role, opponentName, opponentTrophies, mode, rematchSent, rematchReceived }
let hostSnapshotTimer = null;
let copyFeedbackTimer = null;
let toastTimer = null;
let playerEmoteTimer = null;
let enemyEmoteTimer = null;

// Battle placement input state (Hold & Drag from Hand + Tap-Select -> Hold & Aim on Arena -> Release)
let selectedHandIdx = -1;
const dragState = {
  active: false,
  handIdx: -1,
  pointerId: null,
  pointerType: 'mouse',
  startX: 0,
  startY: 0,
  prevSelected: -1,
  moved: false,
  hasCursor: false,
  overDock: false,
  gx: 9,
  gy: 22,
};
const arenaAim = {
  active: false,
  handIdx: -1,
  pointerId: null,
  pointerType: 'mouse',
  hasCursor: false,
  overDock: false,
  gx: 9,
  gy: 22,
};
const hoverGrid = { hasCursor: false, gx: 9, gy: 22 };
let lastDragCardId = '';

// Deck builder state
let deckSelectedId = save.deck[0];
let pendingSwapSource = null; // { zone: 'deck'|'collection', cardId }
let deckFilter = 'all'; // 'all' | 'troop' | 'spell' | 'building' | 'chang'
let deckSort = 'elixir'; // 'elixir' | 'rarity'

// Draft session state
let draftSession = null;

// Hand card DOM cache to avoid tearing down DOM at 60fps
let handCardEls = [];
let lastHandSignature = '';
let lastNextCardId = '';

function svgIcon(card, cls) {
  return `<svg class="${cls || 'card-svg'}" viewBox="0 0 24 24" aria-hidden="true">${card.icon || ''}</svg>`;
}

function cardArtHTML(card, svgCls) {
  const src = cardPortraits && cardPortraits[card.id];
  if (src) {
    return `<img class="card-portrait" src="${src}" alt="" draggable="false" />`;
  }
  return svgIcon(card, svgCls);
}

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

/* ========================================================================
   Player Name Persistence & Toast / Emote Helpers
   ======================================================================== */
function loadPlayerName() {
  try {
    const raw = (localStorage.getItem(PLAYER_NAME_KEY) || '').trim();
    if (raw) return raw.slice(0, 14);
  } catch (_) {}
  return 'Challenger';
}

function savePlayerName(raw) {
  const clean = String(raw || '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .slice(0, 14);
  const finalName = clean || 'Challenger';
  try {
    localStorage.setItem(PLAYER_NAME_KEY, finalName);
  } catch (_) {}
  return finalName;
}

function getPlayerName() {
  if (el.mpNameInput) {
    return savePlayerName(el.mpNameInput.value);
  }
  return loadPlayerName();
}

function showBattleToast(msg, durationMs = 2400) {
  if (!el.battleToast) return;
  clearTimeout(toastTimer);
  el.battleToast.textContent = msg;
  el.battleToast.hidden = false;
  toastTimer = setTimeout(() => {
    el.battleToast.hidden = true;
  }, durationMs);
}

function closeEmoteBar() {
  if (el.emoteBar) el.emoteBar.hidden = true;
  if (el.btnEmote) el.btnEmote.classList.remove('active-toggle');
}

function toggleEmoteBar() {
  if (screen !== 'battle' || !el.emoteBar) return;
  Audio.unlock();
  Audio.playSelect();
  const nextHidden = !el.emoteBar.hidden;
  el.emoteBar.hidden = nextHidden;
  if (el.btnEmote) el.btnEmote.classList.toggle('active-toggle', !nextHidden);
}

function showEmoteBubble(side, emoteId) {
  const def = EMOTE_DEFS[emoteId];
  if (!def) return;
  const node = side === 'enemy' ? el.emoteBubbleEnemy : el.emoteBubblePlayer;
  if (!node) return;

  if (side === 'enemy') clearTimeout(enemyEmoteTimer);
  else clearTimeout(playerEmoteTimer);

  node.hidden = true;
  node.innerHTML = `<span class="${def.cls}">${def.svg}</span><span>${def.label}</span>`;
  // Force reflow so keyframe restarts cleanly
  void node.offsetWidth;
  node.hidden = false;

  const timer = setTimeout(() => {
    node.hidden = true;
  }, 2400);
  if (side === 'enemy') enemyEmoteTimer = timer;
  else playerEmoteTimer = timer;
}

function sendPlayerEmote(emoteId) {
  if (!EMOTE_DEFS[emoteId]) return;
  Audio.unlock();
  Audio.playSelect();
  closeEmoteBar();
  showEmoteBubble('player', emoteId);
  if (onlineMatch && onlineMatch.active) {
    net.sendEmote(emoteId);
  }
}

/* ========================================================================
   Theme (Day / Night Royal Stadium) & Audio Sync
   ======================================================================== */
function isNightTheme(theme) {
  return theme === 'ink' || theme === 'night';
}

function applyTheme() {
  const night = isNightTheme(save.theme);
  document.documentElement.setAttribute('data-theme', night ? 'ink' : 'paper');
  renderer.setTheme(save.theme);

  const label = night ? 'Switch to Day Royal Stadium' : 'Switch to Night Royal Stadium';
  [el.btnThemeTitle, el.btnThemeHud].forEach((btn) => {
    if (!btn) return;
    btn.title = night ? 'Night Arena (Switch to Day)' : 'Day Arena (Switch to Night)';
    btn.setAttribute('aria-label', label);
    const moonIco = btn.querySelector('.ico-theme-ink');
    const sunIco = btn.querySelector('.ico-theme-paper');
    if (moonIco) moonIco.hidden = night;
    if (sunIco) sunIco.hidden = !night;
  });
}

function applyMute() {
  Audio.setMuted(save.muted);
  [el.btnMuteTitle, el.btnMuteHud].forEach((btn) => {
    if (!btn) return;
    const onIco = btn.querySelector('.ico-sound-on');
    const offIco = btn.querySelector('.ico-sound-off');
    if (onIco) onIco.hidden = save.muted;
    if (offIco) offIco.hidden = !save.muted;
  });
}

function toggleTheme() {
  Audio.unlock();
  save.theme = isNightTheme(save.theme) ? 'paper' : 'ink';
  D.writeSave(save);
  applyTheme();
  Audio.playSelect();
}

function toggleMute() {
  save.muted = !save.muted;
  D.writeSave(save);
  applyMute();
  if (!save.muted) {
    Audio.unlock();
    Audio.playSelect();
  }
}

/* ========================================================================
   Title Screen & Live 3D Backdrop Arena
   ======================================================================== */
function stopHostSnapshotLoop() {
  if (hostSnapshotTimer != null) {
    clearInterval(hostSnapshotTimer);
    hostSnapshotTimer = null;
  }
}

function teardownOnlineSession(leaveNet = true) {
  stopHostSnapshotLoop();
  onlineMatch = null;
  if (leaveNet && net.state !== 'idle') {
    net.leave();
  }
  if (el.netPingBadge) el.netPingBadge.hidden = true;
  if (el.enemyDeckLabel) el.enemyDeckLabel.classList.remove('is-online');
}

function createBackdropEngine() {
  const arena = D.getArenaForTrophies(save.trophies);
  const e = new MatchEngine({
    mode: 'standard',
    arena,
    playerDeck: save.deck,
    enemyDeck: D.AI_ARCHETYPES[0].deck,
  });
  // Keep simulation paused while 3D river, torches, banners, King & Princesses animate smoothly
  e.paused = true;
  return e;
}

function refreshTitleUI() {
  const arena = D.getArenaForTrophies(save.trophies);
  el.arenaRank.textContent = `ARENA ${arena.roman}`;
  el.arenaName.textContent = arena.name.toUpperCase();
  el.trophyCount.textContent = String(save.trophies);
  el.titleAvgElixir.textContent = D.averageElixir(save.deck);

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === save.mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function showTitle(opts = {}) {
  if (!opts.keepNet) {
    teardownOnlineSession(true);
  }
  screen = 'title';
  selectedHandIdx = -1;
  cancelAllPlacementInput();
  closeEmoteBar();
  engine = createBackdropEngine();

  el.titleBar.hidden = false;
  el.battleHud.hidden = true;
  el.battleDock.hidden = true;
  el.deckOverlay.hidden = true;
  el.draftOverlay.hidden = true;
  el.multiplayerOverlay.hidden = true;
  el.pauseOverlay.hidden = true;
  el.resultOverlay.hidden = true;
  el.titleOverlay.hidden = false;

  refreshTitleUI();
  requestAnimationFrame(() => renderer.resize());
}

/* ========================================================================
   50-Card Deck Builder (Filters, Sort, Rarity Frames, Streaming Portraits)
   ======================================================================== */
function openDeckBuilder() {
  Audio.unlock();
  Audio.playSelect();
  screen = 'deck';
  pendingSwapSource = null;
  if (!D.CARD_MAP[deckSelectedId] || D.CARD_MAP[deckSelectedId].hiddenInCollection) {
    deckSelectedId = save.deck[0];
  }

  el.titleOverlay.hidden = true;
  el.deckOverlay.hidden = false;
  renderDeckBuilder();

  // Lazily stream all 50 real 3D studio portraits in smooth non-blocking batches
  if (typeof renderer.ensurePortraits === 'function') {
    const allIds = getPlayableCards().map((c) => c.id);
    renderer.ensurePortraits(allIds, refreshPortraitImgs);
  }
}

function closeDeckBuilder() {
  Audio.playSelect();
  D.writeSave(save);
  showTitle();
}

function buildDeckCardButton(card, zone) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `deck-card ${rarityClass(card)}`;
  btn.dataset.cardId = card.id;
  if (card.signature || getCardRarity(card) === 'chang') btn.classList.add('signature');
  if (card.id === deckSelectedId) btn.classList.add('selected');
  if (pendingSwapSource && pendingSwapSource.zone !== zone) {
    btn.classList.add('swap-target');
  }
  btn.innerHTML = `
    <div class="portrait-frame" data-portrait-card="${card.id}">${cardArtHTML(card)}</div>
    <span class="cost-pip">${card.cost}</span>
    ${card.signature || getCardRarity(card) === 'chang' ? '<span class="sig-star" aria-hidden="true">★</span>' : ''}
    <span class="card-title">${card.name}</span>
  `;
  btn.addEventListener('click', () => handleDeckCardTap(zone, card.id));
  return btn;
}

function getCardSpecialTags(card) {
  const tags = [];
  if (card.chargeMult && card.chargeDist) tags.push(`CHARGE ${card.chargeMult}×`);
  if (card.leapMult && card.leapMax) tags.push(`LEAP ${card.leapMult}×`);
  if (card.dashMult && card.dashMax) tags.push(`DASH ${card.dashMult}×`);
  if (card.spawnDamage) tags.push(`SPAWN ${card.spawnDamage}`);
  if (card.deathBomb) tags.push(`BOMB ${card.deathBomb.damage}`);
  if (card.deathDamage) tags.push(`DEATH ${card.deathDamage}`);
  if (card.deathSpawn) tags.push(`SPLIT ×${card.deathSpawn.count}`);
  if (card.spawner) tags.push(`SPAWNS ×${card.spawner.count}`);
  if (card.isSparky) tags.push('4S CHARGE');
  if (card.attackType === 'beam') tags.push('RAMP BEAM');
  if (card.attackType === 'boulder' || card.spellKind === 'rolling') tags.push('ROLLING');
  if (card.spellKind === 'barrel') tags.push(`BARREL ×${card.spawnCount || 3}`);
  if (card.isBuffZone || card.rageBoost) tags.push('RAGE +35%');
  if (card.spellKind === 'zone' && !card.isBuffZone) tags.push(`DOT ${card.zoneDuration}S`);
  if (card.pierceRange) tags.push(`PIERCE ${card.pierceRange}`);
  if (card.splitTargets > 1) tags.push(`SPLIT ×${card.splitTargets}`);
  if (card.freezeDuration) tags.push(`FREEZE ${card.freezeDuration}S`);
  if (card.stunDuration || card.spawnStun) tags.push(`STUN ${card.stunDuration || card.spawnStun}S`);
  if (card.slowDuration) tags.push('SLOW');
  if (card.hidesWhenIdle) tags.push('HIDDEN');
  if (card.kamikaze) tags.push('LEAP BLAST');
  if (card.minRange) tags.push(`MIN ${card.minRange}`);
  if (card.splashRadius && !card.spellRadius) tags.push('SPLASH');
  return tags;
}

function matchesDeckFilter(card) {
  if (deckFilter === 'all') return true;
  if (deckFilter === 'chang') return Boolean(card.signature) || getCardRarity(card) === 'chang';
  return card.type === deckFilter;
}

function sortCollectionCards(list) {
  return list.slice().sort((a, b) => {
    if (deckSort === 'rarity') {
      const ra = RARITY_ORDER[getCardRarity(a)] ?? 0;
      const rb = RARITY_ORDER[getCardRarity(b)] ?? 0;
      if (rb !== ra) return rb - ra;
      if (a.cost !== b.cost) return a.cost - b.cost;
      return a.name.localeCompare(b.name);
    }
    if (a.cost !== b.cost) return a.cost - b.cost;
    const ra = RARITY_ORDER[getCardRarity(a)] ?? 0;
    const rb = RARITY_ORDER[getCardRarity(b)] ?? 0;
    if (rb !== ra) return rb - ra;
    return a.name.localeCompare(b.name);
  });
}

function renderDeckBuilder() {
  el.deckAvgElixir.textContent = D.averageElixir(save.deck);
  el.swapHint.textContent = pendingSwapSource
    ? (pendingSwapSource.zone === 'deck' ? 'Tap a collection card to swap in' : 'Tap a deck slot to replace')
    : 'Tap card to inspect or swap';

  // Active 8-card deck
  el.deckActiveGrid.innerHTML = '';
  save.deck.forEach((id) => {
    const card = D.CARD_MAP[id];
    if (!card) return;
    el.deckActiveGrid.appendChild(buildDeckCardButton(card, 'deck'));
  });

  // Filter & Sort buttons
  if (el.deckFilterStrip) {
    el.deckFilterStrip.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === deckFilter);
    });
  }
  if (el.btnDeckSort) {
    el.btnDeckSort.textContent = deckSort === 'elixir' ? 'SORT: ELIXIR' : 'SORT: RARITY';
  }

  // Collection (remaining playable cards matching filter)
  const inDeck = new Set(save.deck);
  const playable = getPlayableCards();
  const filtered = sortCollectionCards(
    playable.filter((card) => !inDeck.has(card.id) && matchesDeckFilter(card))
  );

  if (el.collectionHeading) {
    el.collectionHeading.textContent = `COLLECTION (${filtered.length})`;
  }

  el.deckCollectionGrid.innerHTML = '';
  filtered.forEach((card) => {
    el.deckCollectionGrid.appendChild(buildDeckCardButton(card, 'collection'));
  });

  // Inspector readout with 3D portrait preview, Rarity badge, Shield HP & Special Abilities
  const insp = D.CARD_MAP[deckSelectedId] || playable[0];
  if (insp) {
    const r = getCardRarity(insp);
    if (el.inspPortrait) {
      setRarityClass(el.inspPortrait, insp);
      el.inspPortrait.dataset.portraitCard = insp.id;
      el.inspPortrait.innerHTML = cardArtHTML(insp);
    }
    el.inspName.textContent = insp.name + (insp.signature || r === 'chang' ? ' ★' : '');
    if (el.inspRarity) {
      el.inspRarity.textContent = RARITY_LABELS[r] || 'COMMON';
      el.inspRarity.className = `rarity-badge rarity-${r}`;
    }
    el.inspRole.textContent = `${insp.role} · ${insp.cost} Elixir`;
    el.inspDesc.textContent = insp.desc;

    const pills = [];
    if (insp.shield) pills.push({ text: `SHD ${insp.shield}`, cls: 'stat-shield' });
    if (insp.hp) pills.push({ text: `HP ${insp.hp}`, cls: '' });
    if (insp.damage) {
      const dmgText = insp.attackType === 'beam' && insp.damageMax
        ? `DMG ${insp.damage}–${insp.damageMax}`
        : `DMG ${insp.damage}`;
      pills.push({ text: dmgText, cls: '' });
    }
    if (insp.range) pills.push({ text: `RNG ${insp.range}`, cls: '' });
    if (insp.spellRadius) pills.push({ text: `RAD ${insp.spellRadius}`, cls: '' });
    if (insp.count > 1) pills.push({ text: `×${insp.count}`, cls: '' });
    if (insp.targets) pills.push({ text: insp.targets.toUpperCase(), cls: '' });
    if (insp.flying) pills.push({ text: 'AIR', cls: '' });

    const specials = getCardSpecialTags(insp).slice(0, 3);
    specials.forEach((tag) => pills.push({ text: tag, cls: 'stat-ability' }));

    el.inspStats.innerHTML = pills
      .map((p) => `<span${p.cls ? ` class="${p.cls}"` : ''}>${p.text}</span>`)
      .join('');
  }

  // AI tier toggle strip
  el.aiTierStrip.querySelectorAll('.tier-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tier === save.aiTier);
  });
}

function handleDeckCardTap(zone, cardId) {
  Audio.unlock();
  Audio.playSelect();
  deckSelectedId = cardId;

  if (!pendingSwapSource) {
    pendingSwapSource = { zone, cardId };
  } else if (pendingSwapSource.zone === zone) {
    pendingSwapSource = pendingSwapSource.cardId === cardId ? null : { zone, cardId };
  } else {
    const deckCardId = zone === 'deck' ? cardId : pendingSwapSource.cardId;
    const colCardId = zone === 'collection' ? cardId : pendingSwapSource.cardId;
    const idx = save.deck.indexOf(deckCardId);
    if (idx !== -1) {
      save.deck[idx] = colCardId;
      deckSelectedId = colCardId;
      D.writeSave(save);
    }
    pendingSwapSource = null;
  }

  renderDeckBuilder();
}

function randomizeDeck() {
  Audio.unlock();
  Audio.playSelect();
  const pool = getPlayableCards().map((c) => c.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  save.deck = pool.slice(0, 8);
  deckSelectedId = save.deck[0];
  pendingSwapSource = null;
  D.writeSave(save);
  renderDeckBuilder();
}

/* ========================================================================
   Draft Mode (4 Quick 1-of-2 Picks from 50-Card Pool)
   ======================================================================== */
function startDraftFlow() {
  Audio.unlock();
  Audio.playSelect();
  screen = 'draft';

  const pool = getPlayableCards().map((c) => c.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const playerPairs = [];
  for (let i = 0; i < 4; i++) {
    playerPairs.push([pool[i * 2], pool[i * 2 + 1]]);
  }

  const aiPicked = [];
  const aiPassedToPlayer = [];
  for (let i = 4; i < 8; i++) {
    const a = pool[i * 2];
    const b = pool[i * 2 + 1];
    if (Math.random() < 0.5) {
      aiPicked.push(a);
      aiPassedToPlayer.push(b);
    } else {
      aiPicked.push(b);
      aiPassedToPlayer.push(a);
    }
  }

  draftSession = {
    round: 0,
    pairs: playerPairs,
    playerDeck: aiPassedToPlayer,
    enemyDeck: aiPicked,
  };

  // Pre-stream 3D portraits for the 16 drafted cards
  if (typeof renderer.ensurePortraits === 'function') {
    renderer.ensurePortraits(pool.slice(0, 16), refreshPortraitImgs);
  }

  el.titleOverlay.hidden = true;
  el.draftOverlay.hidden = false;
  renderDraftRound();
}

function renderDraftRound() {
  const r = draftSession.round;
  el.draftHeading.textContent = `PICK ${r + 1} OF 4`;
  const pair = draftSession.pairs[r];
  el.draftChoices.innerHTML = '';

  pair.forEach((id, idx) => {
    const card = D.CARD_MAP[id];
    const otherId = pair[idx === 0 ? 1 : 0];
    const rarity = getCardRarity(card);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `draft-pick-card ${rarityClass(card)}`;
    if (card.signature || rarity === 'chang') btn.classList.add('signature');
    btn.innerHTML = `
      <span class="cost-pip">${card.cost}</span>
      ${card.signature || rarity === 'chang' ? '<span class="sig-star" aria-hidden="true">★</span>' : ''}
      <div class="draft-portrait-stage" data-portrait-card="${card.id}">${cardArtHTML(card)}</div>
      <div class="pick-name">${card.name}</div>
      <div class="pick-role">${RARITY_LABELS[rarity]} · ${card.role}</div>
      <div class="pick-desc">${card.desc}</div>
    `;
    btn.addEventListener('click', () => {
      Audio.playDeploy(card.signature);
      draftSession.playerDeck.push(id);
      draftSession.enemyDeck.push(otherId);
      draftSession.round++;
      if (draftSession.round >= 4) {
        el.draftOverlay.hidden = true;
        launchMatch({
          playerDeck: draftSession.playerDeck,
          enemyDeck: draftSession.enemyDeck,
          opponentLabel: 'DRAFT RIVAL',
        });
      } else {
        renderDraftRound();
      }
    });
    el.draftChoices.appendChild(btn);
  });
}

/* ========================================================================
   Online 1v1 Multiplayer Lobby & Network Wiring
   ======================================================================== */
function buildOnlineProfile() {
  const arena = D.getArenaForTrophies(save.trophies);
  return {
    name: getPlayerName(),
    trophies: save.trophies,
    arenaIndex: arena.index,
    deck: save.deck.slice(),
    mode: save.mode === 'double' ? 'double' : 'standard',
  };
}

function setMpError(msg) {
  if (!el.mpErrorMsg) return;
  if (!msg) {
    el.mpErrorMsg.hidden = true;
    el.mpErrorMsg.textContent = '';
  } else {
    el.mpErrorMsg.textContent = msg;
    el.mpErrorMsg.hidden = false;
  }
}

function setMpView(mode, info = {}) {
  // mode: 'lobby' | 'waiting'
  if (mode === 'lobby') {
    el.mpLobbyView.hidden = false;
    el.mpWaitView.hidden = true;
    el.mpRoomCodeWrap.hidden = true;
  } else {
    el.mpLobbyView.hidden = true;
    el.mpWaitView.hidden = false;
    el.mpWaitTitle.textContent = info.title || 'CONNECTING...';
    el.mpWaitSub.textContent = info.sub || 'Connecting to royal arena relays';
    const hasCode = Boolean(info.roomCode);
    el.mpRoomCodeWrap.hidden = !hasCode;
    if (hasCode) {
      el.mpRoomCodeDisplay.textContent = info.roomCode;
    }
  }
}

function openMultiplayerLobby(opts = {}) {
  Audio.unlock();
  if (!opts.silent) Audio.playSelect();
  screen = 'multiplayer';

  el.mpNameInput.value = loadPlayerName();
  setMpError('');
  setMpView('lobby');

  el.titleOverlay.hidden = true;
  el.deckOverlay.hidden = true;
  el.draftOverlay.hidden = true;
  el.resultOverlay.hidden = true;
  el.multiplayerOverlay.hidden = false;
}

function closeMultiplayerLobby() {
  Audio.playSelect();
  if (net.state !== 'idle') {
    net.leave();
  }
  el.multiplayerOverlay.hidden = true;
  showTitle({ keepNet: false });
}

function startQuickMatchUI() {
  Audio.unlock();
  Audio.playSelect();
  setMpError('');
  const profile = buildOnlineProfile();
  setMpView('waiting', {
    title: 'SEARCHING FOR RIVAL...',
    sub: 'Auto-matching online challengers',
    roomCode: '',
  });
  net.startQuickMatch(profile);
}

function createPrivateRoomUI() {
  Audio.unlock();
  Audio.playSelect();
  setMpError('');
  const profile = buildOnlineProfile();
  const code = net.createPrivateRoom(profile);
  setMpView('waiting', {
    title: 'WAITING FOR CHALLENGER...',
    sub: 'Share this room code or invite link',
    roomCode: code,
  });
}

function joinPrivateRoomUI(rawCode) {
  Audio.unlock();
  const code = sanitizeRoomCode(rawCode != null ? rawCode : el.mpRoomInput.value);
  if (!code || code.length < 4) {
    Audio.playInvalid();
    setMpError('Enter a valid 6-character room code.');
    return;
  }
  Audio.playSelect();
  setMpError('');
  el.mpRoomInput.value = code;
  const profile = buildOnlineProfile();
  setMpView('waiting', {
    title: `JOINING ROOM ${code}...`,
    sub: 'Connecting to room host',
    roomCode: '',
  });
  net.joinPrivateRoom(code, profile);
}

function cancelMultiplayerWait() {
  Audio.playSelect();
  net.leave();
  setMpError('');
  setMpView('lobby');
}

async function copyTextWithFallback(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

async function copyInviteLink() {
  const url = net.getInviteUrl();
  if (!url) return;
  Audio.playSelect();
  await copyTextWithFallback(url);
  clearTimeout(copyFeedbackTimer);
  el.btnCopyInvite.textContent = 'COPIED!';
  el.btnCopyInvite.classList.add('copied');
  copyFeedbackTimer = setTimeout(() => {
    el.btnCopyInvite.textContent = 'COPY INVITE LINK';
    el.btnCopyInvite.classList.remove('copied');
  }, 2000);
}

async function copyRoomCodeOnly() {
  const code = net.roomCode;
  if (!code) return;
  Audio.playSelect();
  await copyTextWithFallback(code);
  showBattleToast(`COPIED CODE ${code}`, 1600);
}

function updatePingUI(pingMs) {
  if (!el.netPingBadge || !el.netPingVal) return;
  if (!onlineMatch || !onlineMatch.active) {
    el.netPingBadge.hidden = true;
    return;
  }
  el.netPingBadge.hidden = false;
  const ms = Number(pingMs) || 0;
  el.netPingVal.textContent = ms > 0 ? `${ms}ms` : 'LIVE';
  el.netPingBadge.classList.toggle('warn', ms >= 120 && ms < 260);
  el.netPingBadge.classList.toggle('bad', ms >= 260);
}

function bindNetCallbacks() {
  net.onStatusChange = (info) => {
    if (!info) return;
    if (el.mpStatusBadge) {
      const isConnecting = info.state === 'searching' || info.state === 'waiting';
      el.mpStatusBadge.classList.toggle('connecting', isConnecting && !info.online);
      el.mpStatusBadge.classList.toggle('online', info.online || info.state === 'idle');
      if (info.state === 'playing' || info.state === 'connected') {
        el.mpStatusBadge.textContent = 'CONNECTED';
      } else if (info.online) {
        el.mpStatusBadge.textContent = 'ONLINE';
      } else if (isConnecting) {
        el.mpStatusBadge.textContent = 'CONNECTING';
      } else {
        el.mpStatusBadge.textContent = 'ONLINE';
      }
    }

    if (screen === 'multiplayer' && !el.mpWaitView.hidden) {
      if (info.statusText) {
        el.mpWaitSub.textContent = info.statusText;
      }
      if (info.roomCode && info.role === 'host' && el.mpRoomCodeWrap.hidden) {
        el.mpRoomCodeWrap.hidden = false;
        el.mpRoomCodeDisplay.textContent = info.roomCode;
      }
    }

    if (onlineMatch && onlineMatch.active) {
      updatePingUI(info.pingMs);
    }
  };

  net.onMatchStart = (config) => {
    launchOnlineMatch(config);
  };

  net.onGuestPlay = ({ handIndex, gx, gy }) => {
    if (!onlineMatch || !onlineMatch.active || onlineMatch.role !== 'host') return;
    if (!engine || engine.phase === 'ended') return;
    if (typeof engine.playGuestActionOnHost === 'function') {
      const ok = engine.playGuestActionOnHost(handIndex, gx, gy);
      if (ok && typeof engine.exportSnapshotForGuest === 'function') {
        net.sendSnapshot(engine.exportSnapshotForGuest());
      }
    }
  };

  net.onHostSnapshot = (snap) => {
    if (!onlineMatch || !onlineMatch.active || onlineMatch.role !== 'guest') return;
    if (!engine || !snap) return;
    if (typeof engine.applyGuestSnapshot === 'function') {
      engine.applyGuestSnapshot(snap);
      syncBattleHUD();
      if (engine.phase === 'ended' && !resultRecorded) {
        showMatchResult();
      }
    }
  };

  net.onEmote = (emoteId) => {
    Audio.playSelect();
    showEmoteBubble('enemy', emoteId);
  };

  net.onRematchRequest = () => {
    if (!onlineMatch || !onlineMatch.active) return;
    onlineMatch.rematchReceived = true;
    showBattleToast('OPPONENT WANTS A REMATCH!', 3000);
    if (screen === 'result' && el.btnRematch && !onlineMatch.rematchSent) {
      el.btnRematch.textContent = 'ACCEPT REMATCH!';
    }
  };

  net.onDisconnect = (reason) => {
    const msg = reason || 'Opponent disconnected';
    stopHostSnapshotLoop();

    if (screen === 'battle') {
      onlineMatch = null;
      showTitle({ keepNet: false });
      showBattleToast(msg.toUpperCase(), 3200);
    } else if (screen === 'result') {
      if (onlineMatch) onlineMatch.active = false;
      if (el.btnRematch) {
        el.btnRematch.disabled = true;
        el.btnRematch.textContent = 'OPPONENT LEFT';
      }
      showBattleToast(msg.toUpperCase(), 3000);
    } else if (screen === 'multiplayer') {
      setMpView('lobby');
      setMpError(msg);
    }
  };
}

function launchOnlineMatch(config) {
  stopHostSnapshotLoop();
  Audio.unlock();
  Audio.playSelect();

  const role = config.role === 'host' ? 'host' : 'guest';
  const arena =
    D.ARENAS.find((a) => a.index === config.arenaIndex) || D.getArenaForTrophies(save.trophies);
  const playerDeck =
    Array.isArray(config.playerDeck) && config.playerDeck.length === 8
      ? config.playerDeck
      : save.deck;
  const enemyDeck =
    Array.isArray(config.enemyDeck) && config.enemyDeck.length === 8
      ? config.enemyDeck
      : D.DEFAULT_DECK;

  onlineMatch = {
    active: true,
    role,
    opponentName: config.opponentName || 'Challenger',
    opponentTrophies: config.opponentTrophies || 0,
    mode: config.mode || 'standard',
    rematchSent: false,
    rematchReceived: false,
  };

  engine = new MatchEngine({
    mode: onlineMatch.mode,
    arena,
    playerDeck,
    enemyDeck,
    isMultiplayerHost: role === 'host',
    isMultiplayerGuest: role === 'guest',
  });

  if (typeof renderer.ensurePortraits === 'function') {
    renderer.ensurePortraits(playerDeck, refreshPortraitImgs);
  }

  enterBattleUI({
    opponentLabel: onlineMatch.opponentName,
    isOnline: true,
  });

  // Host streams authoritative mirrored snapshots to Guest at 20Hz (50ms)
  if (role === 'host' && typeof engine.exportSnapshotForGuest === 'function') {
    net.sendSnapshot(engine.exportSnapshotForGuest());
    hostSnapshotTimer = setInterval(() => {
      if (!onlineMatch || !onlineMatch.active || onlineMatch.role !== 'host' || !engine) {
        stopHostSnapshotLoop();
        return;
      }
      net.sendSnapshot(engine.exportSnapshotForGuest());
    }, 50);
  }
}

/* ========================================================================
   Solo Match Lifecycle & Shared Battle UI Entry
   ======================================================================== */
function resolveAiSkill(arena) {
  if (save.aiTier === 'chill') return 0.58;
  if (save.aiTier === 'tactical') return 0.82;
  if (save.aiTier === 'grand') return 0.98;
  return arena.aiSkill;
}

function startBattleFromMenu() {
  Audio.unlock();
  if (save.mode === 'draft') {
    startDraftFlow();
    return;
  }
  Audio.playSelect();
  launchMatch({});
}

function enterBattleUI({ opponentLabel, isOnline }) {
  screen = 'battle';
  resultRecorded = false;
  selectedHandIdx = -1;
  lastHandSignature = '';
  lastNextCardId = '';
  lastDisplayedWholeElixir = -1;
  cancelAllPlacementInput();
  closeEmoteBar();

  el.titleBar.hidden = true;
  el.titleOverlay.hidden = true;
  el.multiplayerOverlay.hidden = true;
  el.deckOverlay.hidden = true;
  el.draftOverlay.hidden = true;
  el.pauseOverlay.hidden = true;
  el.resultOverlay.hidden = true;
  el.battleHud.hidden = false;
  el.battleDock.hidden = false;

  el.enemyDeckLabel.textContent = (opponentLabel || 'RIVAL').toUpperCase();
  el.enemyDeckLabel.classList.toggle('is-online', Boolean(isOnline));
  updatePingUI(isOnline ? net.pingMs : 0);

  if (el.btnRematch) {
    el.btnRematch.disabled = false;
    el.btnRematch.textContent = 'REMATCH';
  }

  buildHandSlots();
  syncBattleHUD();
  requestAnimationFrame(() => renderer.resize());
}

function launchMatch(custom) {
  teardownOnlineSession(true);
  const arena = D.getArenaForTrophies(save.trophies);
  const aiArch = D.AI_ARCHETYPES[Math.floor(Math.random() * D.AI_ARCHETYPES.length)];
  const skill = resolveAiSkill(arena);
  const playerDeck = custom.playerDeck || save.deck;

  engine = new MatchEngine({
    mode: save.mode,
    arena,
    aiArchetype: aiArch,
    aiSkill: skill,
    playerDeck,
    enemyDeck: custom.enemyDeck || aiArch.deck,
  });

  if (typeof renderer.ensurePortraits === 'function') {
    renderer.ensurePortraits(playerDeck, refreshPortraitImgs);
  }

  enterBattleUI({
    opponentLabel: custom.opponentLabel || aiArch.name,
    isOnline: false,
  });
}

function buildHandSlots() {
  el.handCards.innerHTML = '';
  handCardEls = [];
  for (let i = 0; i < 4; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hand-card';
    btn.dataset.idx = String(i);
    btn.addEventListener('pointerdown', (ev) => onHandPointerDown(ev, i));
    el.handCards.appendChild(btn);
    handCardEls.push(btn);
  }
}

function syncBattleHUD() {
  if (!engine) return;
  const p = engine.sides.player;
  const e = engine.sides.enemy;

  el.playerCrowns.textContent = String(p.crowns);
  el.enemyCrowns.textContent = String(e.crowns);

  if (engine.phase === 'tiebreaker') {
    el.clockBadge.textContent = 'TB';
    el.clockBadge.classList.add('urgent');
  } else {
    el.clockBadge.textContent = formatClock(engine.timeLeft);
    el.clockBadge.classList.toggle('urgent', engine.timeLeft <= 15 || engine.phase === 'overtime');
  }

  if (engine.phase === 'overtime') {
    el.phaseBadge.hidden = false;
    el.phaseBadge.textContent = 'OT';
    el.phaseBadge.classList.add('overtime');
  } else if (engine.phase === 'tiebreaker') {
    el.phaseBadge.hidden = false;
    el.phaseBadge.textContent = 'TIE';
    el.phaseBadge.classList.add('overtime');
  } else if (engine.elixirMult >= 2) {
    el.phaseBadge.hidden = false;
    el.phaseBadge.textContent = `${engine.elixirMult}×`;
    el.phaseBadge.classList.remove('overtime');
  } else {
    el.phaseBadge.hidden = true;
  }

  // Glowing 10-segment Elixir bar with subtle numeric pop on whole-elixir gain
  const whole = Math.floor(p.elixir);
  if (whole !== lastDisplayedWholeElixir) {
    if (lastDisplayedWholeElixir !== -1 && whole > lastDisplayedWholeElixir) {
      el.elixirValue.classList.remove('pop');
      void el.elixirValue.offsetWidth;
      el.elixirValue.classList.add('pop');
    }
    lastDisplayedWholeElixir = whole;
    el.elixirValue.textContent = String(whole);
  }
  el.elixirFill.style.width = `${Math.max(0, Math.min(100, (p.elixir / 10) * 100))}%`;
  el.elixirRate.textContent = `${engine.elixirMult}×`;
  el.elixirRate.classList.toggle('boosted', engine.elixirMult >= 2);

  // Next card preview (with 3D studio portrait + Rarity frame)
  const nextId = p.queue[0];
  if (nextId !== lastNextCardId) {
    lastNextCardId = nextId;
    const nc = D.CARD_MAP[nextId];
    if (nc) {
      setRarityClass(el.nextCardBox, nc);
      el.nextCardBox.innerHTML = `<div class="portrait-frame" data-portrait-card="${nc.id}">${cardArtHTML(nc)}</div><span class="next-cost">${nc.cost}</span>`;
    }
  }

  // 4 Hand cards with Distinct Rarity Frames
  const sig = p.hand.join(',');
  const rebuild = sig !== lastHandSignature;
  if (rebuild) lastHandSignature = sig;

  for (let i = 0; i < 4; i++) {
    const card = D.CARD_MAP[p.hand[i]];
    const cardEl = handCardEls[i];
    if (!card || !cardEl) continue;

    if (rebuild) {
      cardEl.dataset.cardId = card.id;
      setRarityClass(cardEl, card);
      const isChang = Boolean(card.signature) || getCardRarity(card) === 'chang';
      cardEl.innerHTML = `
        <div class="portrait-frame" data-portrait-card="${card.id}">${cardArtHTML(card)}</div>
        <div class="ready-fill"></div>
        <span class="cost-pip">${card.cost}</span>
        <span class="hotkey-pip">${i + 1}</span>
        ${isChang ? '<span class="sig-star" aria-hidden="true">★</span>' : ''}
        <span class="card-name">${card.name}</span>
      `;
    }

    const affordable = p.elixir + 1e-6 >= card.cost;
    cardEl.classList.toggle('unaffordable', !affordable);
    cardEl.classList.toggle('selected', i === selectedHandIdx);

    const fillEl = cardEl.querySelector('.ready-fill');
    if (fillEl) {
      const ratio = affordable ? 0 : Math.min(1, p.elixir / card.cost);
      fillEl.style.height = `${ratio * 100}%`;
    }
  }
}

function showMatchResult() {
  if (resultRecorded || !engine) return;
  resultRecorded = true;
  screen = 'result';
  selectedHandIdx = -1;
  cancelAllPlacementInput();
  closeEmoteBar();

  // Send final terminal snapshot if Online Host
  if (onlineMatch && onlineMatch.active && onlineMatch.role === 'host') {
    if (typeof engine.exportSnapshotForGuest === 'function') {
      net.sendSnapshot(engine.exportSnapshotForGuest());
    }
    stopHostSnapshotLoop();
  }

  const pCrowns = engine.sides.player.crowns;
  const eCrowns = engine.sides.enemy.crowns;
  const win = engine.winner === 'player';
  const draw = engine.winner === 'draw';

  el.resultKicker.textContent = (engine.endReason || 'MATCH COMPLETE').toUpperCase();
  el.resultTitle.textContent = win ? 'VICTORY' : draw ? 'DRAW' : 'DEFEAT';
  if (el.resultSheet) {
    el.resultSheet.classList.toggle('is-defeat', !win && !draw);
    el.resultSheet.classList.toggle('is-draw', draw);
  }
  el.resPlayerCrowns.textContent = String(pCrowns);
  el.resEnemyCrowns.textContent = String(eCrowns);

  // Trophy / mode accounting
  let deltaText = '';
  if (onlineMatch) {
    const opp = onlineMatch.opponentName || 'Rival';
    const delta = win ? 35 : draw ? 0 : -Math.min(save.trophies, 15);
    if (win) save.wins++;
    else if (!draw) save.losses++;
    else save.draws++;
    save.trophies = Math.max(0, save.trophies + delta);
    save.crowns += pCrowns;
    D.writeSave(save);
    deltaText = `ONLINE 1v1 vs ${opp.toUpperCase()} · ${delta >= 0 ? '+' : ''}${delta} TROPHIES`;
  } else if (save.mode === 'standard') {
    const prevArena = D.getArenaForTrophies(save.trophies);
    let delta = 0;
    if (win) {
      delta = 30;
      save.wins++;
    } else if (!draw) {
      delta = -Math.min(save.trophies, 15);
      save.losses++;
    } else {
      save.draws++;
    }
    save.trophies = Math.max(0, save.trophies + delta);
    save.crowns += pCrowns;
    D.writeSave(save);

    const newArena = D.getArenaForTrophies(save.trophies);
    if (newArena.index > prevArena.index) {
      deltaText = `+${delta} TROPHIES · PROMOTED TO ${newArena.name.toUpperCase()}`;
    } else {
      deltaText = `${delta >= 0 ? '+' : ''}${delta} TROPHIES (${save.trophies})`;
    }
  } else {
    save.crowns += pCrowns;
    D.writeSave(save);
    deltaText = save.mode === 'double' ? '2× ELIXIR ARCADE' : 'DRAFT ARCADE';
  }
  el.resultTrophy.textContent = deltaText;

  el.resultStats.innerHTML = `
    <div class="stat-cell"><span>PLAYED</span><strong>${engine.stats.playerCardsPlayed}</strong></div>
    <div class="stat-cell"><span>DAMAGE</span><strong>${Math.round(engine.stats.playerDamageDealt)}</strong></div>
    <div class="stat-cell"><span>TIME</span><strong>${formatClock(engine.time)}</strong></div>
  `;

  if (el.btnRematch) {
    if (onlineMatch && !onlineMatch.active) {
      el.btnRematch.disabled = true;
      el.btnRematch.textContent = 'OPPONENT LEFT';
    } else if (onlineMatch && onlineMatch.rematchReceived) {
      el.btnRematch.disabled = false;
      el.btnRematch.textContent = 'ACCEPT REMATCH!';
    } else {
      el.btnRematch.disabled = false;
      el.btnRematch.textContent = 'REMATCH';
    }
  }

  el.pauseOverlay.hidden = true;
  el.resultOverlay.hidden = false;
}

function handleRematchClick() {
  Audio.unlock();
  Audio.playSelect();
  if (onlineMatch && onlineMatch.active) {
    if (onlineMatch.rematchSent) return;
    onlineMatch.rematchSent = true;
    el.btnRematch.disabled = true;
    el.btnRematch.textContent = 'WAITING FOR RIVAL...';
    net.sendRematch(buildOnlineProfile());
    return;
  }
  startBattleFromMenu();
}

/* ========================================================================
   GOAL 1: Authentic Clash Royale Placement Controls
   1. Hold & Drag directly from Hand Card -> Live 3D preview -> Release to deploy
      (releasing over hand dock or outside arena cleanly CANCELS)
   2. Tap-to-Select -> Hold & Aim on Arena -> Release to deploy
      (ZERO instant-fire on pointerdown! Slide back to dock / Esc / right-click cancels)
   ======================================================================== */
function isPointOverDock(clientX, clientY) {
  if (!el.battleDock || el.battleDock.hidden) return false;
  const r = el.battleDock.getBoundingClientRect();
  return clientY >= r.top - 6 && clientX >= r.left - 8 && clientX <= r.right + 8;
}

function getArenaPoint(ev) {
  const overDock = isPointOverDock(ev.clientX, ev.clientY);
  if (overDock) {
    return { inside: false, overDock: true, gx: 9, gy: 22 };
  }
  // Apply -24px upward touch offset on coarse touch pointers so finger never hides target!
  const yOffset = ev.pointerType === 'touch' ? -24 : 0;
  const pt = renderer.screenToGrid(ev.clientX, ev.clientY + yOffset);
  return {
    inside: Boolean(pt && pt.inside),
    overDock: false,
    gx: pt ? pt.gx : 9,
    gy: pt ? pt.gy : 22,
  };
}

function clampForPlayer(cardId, gx, gy) {
  if (engine && typeof engine.clampPlacement === 'function') {
    return engine.clampPlacement('player', cardId, gx, gy);
  }
  return {
    gx: Math.max(0.6, Math.min(17.4, gx)),
    gy: Math.max(0.6, Math.min(31.4, gy)),
    valid: true,
  };
}

function updateDragGhost(card, clientX, clientY, isCancelZone) {
  if (!card) {
    el.dragGhost.hidden = true;
    return;
  }
  el.dragGhost.hidden = false;
  el.dragGhost.style.left = `${clientX}px`;
  el.dragGhost.style.top = `${clientY}px`;
  el.dragGhost.classList.toggle('cancel-zone', Boolean(isCancelZone));

  if (lastDragCardId !== card.id) {
    lastDragCardId = card.id;
    setRarityClass(el.dragGhost, card);
    el.dragGhost.innerHTML = `
      <div class="portrait-frame" data-portrait-card="${card.id}">${cardArtHTML(card)}</div>
      <span class="cost-pip">${card.cost}</span>
      <span class="ghost-name">${card.name}</span>
    `;
  }
  const nameEl = el.dragGhost.querySelector('.ghost-name');
  if (nameEl) {
    nameEl.textContent = isCancelZone ? 'CANCEL' : card.name;
  }
}

function cancelDrag() {
  dragState.active = false;
  dragState.handIdx = -1;
  dragState.pointerId = null;
  dragState.moved = false;
  dragState.hasCursor = false;
  dragState.overDock = false;
  lastDragCardId = '';
  el.dragGhost.hidden = true;
  el.dragGhost.classList.remove('cancel-zone');
}

function cancelArenaAim() {
  arenaAim.active = false;
  arenaAim.handIdx = -1;
  arenaAim.pointerId = null;
  arenaAim.hasCursor = false;
  arenaAim.overDock = false;
  lastDragCardId = '';
  el.dragGhost.hidden = true;
  el.dragGhost.classList.remove('cancel-zone');
}

function cancelAllPlacementInput() {
  cancelDrag();
  cancelArenaAim();
  hoverGrid.hasCursor = false;
}

function deployPlayerCard(handIdx, rawGx, rawGy) {
  if (screen !== 'battle' || !engine || engine.paused || engine.phase === 'ended') return false;
  const cardId = engine.sides.player.hand[handIdx];
  const card = D.CARD_MAP[cardId];
  if (!card) return false;

  const clamped = clampForPlayer(card.id, rawGx, rawGy);
  if (!clamped.valid) {
    Audio.playInvalid();
    return false;
  }

  // Check affordability before sending over network or executing locally
  if (engine.sides.player.elixir + 1e-6 < card.cost) {
    Audio.playInvalid();
    return false;
  }

  // Online Guest sends reliable play command to Host at the exact clamped tile
  if (onlineMatch && onlineMatch.active && onlineMatch.role === 'guest') {
    net.sendPlay(handIdx, clamped.gx, clamped.gy);
    Audio.playDeploy(card.signature);
    selectedHandIdx = -1;
    hoverGrid.hasCursor = false;
    syncBattleHUD();
    return true;
  }

  // Solo AI or Online Host executes authoritatively
  if (engine.playCard('player', handIdx, clamped.gx, clamped.gy)) {
    selectedHandIdx = -1;
    hoverGrid.hasCursor = false;
    syncBattleHUD();
    if (onlineMatch && onlineMatch.active && onlineMatch.role === 'host') {
      if (typeof engine.exportSnapshotForGuest === 'function') {
        net.sendSnapshot(engine.exportSnapshotForGuest());
      }
    }
    return true;
  }
  return false;
}

function onHandPointerDown(ev, idx) {
  if (screen !== 'battle' || !engine || engine.paused || engine.phase === 'ended') return;
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  Audio.unlock();
  ev.preventDefault();
  closeEmoteBar();
  cancelArenaAim();

  const cardId = engine.sides.player.hand[idx];
  const card = D.CARD_MAP[cardId];
  if (!card) return;

  const prevSelected = selectedHandIdx;
  dragState.active = true;
  dragState.handIdx = idx;
  dragState.pointerId = ev.pointerId;
  dragState.pointerType = ev.pointerType || 'mouse';
  dragState.startX = ev.clientX;
  dragState.startY = ev.clientY;
  dragState.prevSelected = prevSelected;
  dragState.moved = false;
  dragState.hasCursor = false;
  dragState.overDock = true;

  // Highlight card immediately so legal zones illuminate as soon as you hold/tap
  selectedHandIdx = idx;
  Audio.playSelect();
  syncBattleHUD();
}

function onCanvasPointerDown(ev) {
  if (screen !== 'battle' || !engine || engine.paused || engine.phase === 'ended') return;
  Audio.unlock();
  closeEmoteBar();

  // Right-click cleanly cancels any selection
  if (ev.pointerType === 'mouse' && ev.button === 2) {
    ev.preventDefault();
    cancelAllPlacementInput();
    selectedHandIdx = -1;
    syncBattleHUD();
    return;
  }
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  if (selectedHandIdx === -1) return;

  const cardId = engine.sides.player.hand[selectedHandIdx];
  const card = D.CARD_MAP[cardId];
  if (!card) return;

  const pt = getArenaPoint(ev);
  if (!pt.inside || pt.overDock) return;

  // NEVER deploy on pointerdown! Enter Arena-Aim mode so player can hold & refine aim,
  // then release to deploy (or slide back down into dock to cancel).
  ev.preventDefault();
  cancelDrag();
  const clamped = clampForPlayer(card.id, pt.gx, pt.gy);
  arenaAim.active = true;
  arenaAim.handIdx = selectedHandIdx;
  arenaAim.pointerId = ev.pointerId;
  arenaAim.pointerType = ev.pointerType || 'mouse';
  arenaAim.hasCursor = true;
  arenaAim.overDock = false;
  arenaAim.gx = clamped.gx;
  arenaAim.gy = clamped.gy;

  try {
    if (el.canvas.setPointerCapture) {
      el.canvas.setPointerCapture(ev.pointerId);
    }
  } catch (_) {}
}

function onGlobalPointerMove(ev) {
  if (screen !== 'battle' || !engine || engine.paused) return;

  // Case 1: Active Hold & Drag from Hand Card
  if (dragState.active && ev.pointerId === dragState.pointerId) {
    const movedDist = Math.hypot(ev.clientX - dragState.startX, ev.clientY - dragState.startY);
    if (movedDist > 10) {
      dragState.moved = true;
      selectedHandIdx = dragState.handIdx;
    }

    if (dragState.moved) {
      const cardId = engine.sides.player.hand[dragState.handIdx];
      const card = D.CARD_MAP[cardId];
      const pt = getArenaPoint(ev);
      dragState.overDock = pt.overDock;
      dragState.hasCursor = pt.inside && !pt.overDock;

      if (card && dragState.hasCursor) {
        const clamped = clampForPlayer(card.id, pt.gx, pt.gy);
        dragState.gx = clamped.gx;
        dragState.gy = clamped.gy;
        el.dragGhost.hidden = true; // In-world 3D preview takes over cleanly
      } else if (card) {
        updateDragGhost(card, ev.clientX, ev.clientY, pt.overDock);
      }
    }
    return;
  }

  // Case 2: Active Tap-Select -> Hold & Aim on Arena
  if (arenaAim.active && ev.pointerId === arenaAim.pointerId) {
    const cardId = engine.sides.player.hand[arenaAim.handIdx];
    const card = D.CARD_MAP[cardId];
    const pt = getArenaPoint(ev);
    arenaAim.overDock = pt.overDock;
    arenaAim.hasCursor = pt.inside && !pt.overDock;

    if (card && arenaAim.hasCursor) {
      const clamped = clampForPlayer(card.id, pt.gx, pt.gy);
      arenaAim.gx = clamped.gx;
      arenaAim.gy = clamped.gy;
      el.dragGhost.hidden = true;
    } else if (card) {
      updateDragGhost(card, ev.clientX, ev.clientY, true);
    }
    return;
  }

  // Case 3: Desktop hover preview when a card is selected via tap or hotkey 1-4
  if (selectedHandIdx !== -1 && ev.pointerType !== 'touch') {
    const cardId = engine.sides.player.hand[selectedHandIdx];
    const card = D.CARD_MAP[cardId];
    const pt = getArenaPoint(ev);
    if (card && pt.inside && !pt.overDock) {
      const clamped = clampForPlayer(card.id, pt.gx, pt.gy);
      hoverGrid.hasCursor = true;
      hoverGrid.gx = clamped.gx;
      hoverGrid.gy = clamped.gy;
    } else {
      hoverGrid.hasCursor = false;
    }
  } else {
    hoverGrid.hasCursor = false;
  }
}

function onGlobalPointerUp(ev) {
  // Case 1: Finish Hold & Drag from Hand Card
  if (dragState.active && ev.pointerId === dragState.pointerId) {
    const wasMoved = dragState.moved;
    const hIdx = dragState.handIdx;
    const prevSel = dragState.prevSelected;
    cancelDrag();

    if (screen !== 'battle' || !engine || engine.paused) return;

    if (!wasMoved) {
      // Tap on hand card without dragging: toggle selection so player can Hold & Aim on Arena
      selectedHandIdx = prevSel === hIdx ? -1 : hIdx;
      syncBattleHUD();
      return;
    }

    const pt = getArenaPoint(ev);
    if (pt.inside && !pt.overDock) {
      deployPlayerCard(hIdx, pt.gx, pt.gy);
    } else {
      // Released over hand dock or outside arena -> cleanly CANCEL without playing!
      selectedHandIdx = -1;
      hoverGrid.hasCursor = false;
      syncBattleHUD();
    }
    return;
  }

  // Case 2: Finish Hold & Aim on Arena -> Release to Deploy!
  if (arenaAim.active && ev.pointerId === arenaAim.pointerId) {
    const hIdx = arenaAim.handIdx;
    const pt = getArenaPoint(ev);
    try {
      if (el.canvas.releasePointerCapture && el.canvas.hasPointerCapture?.(ev.pointerId)) {
        el.canvas.releasePointerCapture(ev.pointerId);
      }
    } catch (_) {}
    cancelArenaAim();

    if (screen !== 'battle' || !engine || engine.paused) return;

    if (pt.inside && !pt.overDock) {
      deployPlayerCard(hIdx, pt.gx, pt.gy);
    } else {
      // Slid back down into card dock or off-arena -> cleanly CANCEL without spending elixir!
      selectedHandIdx = -1;
      hoverGrid.hasCursor = false;
      syncBattleHUD();
    }
  }
}

function onKeyDown(ev) {
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    if (ev.key === 'Enter' && ev.target === el.mpRoomInput) {
      joinPrivateRoomUI();
    }
    return;
  }

  if (ev.key === 'Escape') {
    if (screen === 'battle') {
      closeEmoteBar();
      selectedHandIdx = -1;
      cancelAllPlacementInput();
      syncBattleHUD();
    } else if (screen === 'multiplayer') {
      closeMultiplayerLobby();
    } else if (screen === 'deck') {
      closeDeckBuilder();
    }
    return;
  }

  if (screen !== 'battle' || !engine) return;

  if (ev.key >= '1' && ev.key <= '4') {
    const idx = Number(ev.key) - 1;
    Audio.unlock();
    cancelDrag();
    cancelArenaAim();
    selectedHandIdx = selectedHandIdx === idx ? -1 : idx;
    Audio.playSelect();
    syncBattleHUD();
  } else if (ev.code === 'Space') {
    ev.preventDefault();
    togglePause();
  }
}

function togglePause() {
  if (screen !== 'battle' || !engine || engine.phase === 'ended') return;
  closeEmoteBar();
  cancelAllPlacementInput();

  const isOnline = Boolean(onlineMatch && onlineMatch.active);
  if (isOnline) {
    // Online matches stay live on the server; Pause button toggles the Match Menu cleanly
    const willOpen = el.pauseOverlay.hidden;
    el.pauseOverlay.hidden = !willOpen;
    if (el.pauseKicker) el.pauseKicker.textContent = 'ONLINE 1v1 LIVE';
    if (el.pauseTitle) el.pauseTitle.textContent = 'MATCH MENU';
    if (el.btnForfeit) el.btnForfeit.textContent = 'LEAVE MATCH';
  } else {
    engine.paused = !engine.paused;
    el.pauseOverlay.hidden = !engine.paused;
    if (el.pauseKicker) el.pauseKicker.textContent = 'MATCH PAUSED';
    if (el.pauseTitle) el.pauseTitle.textContent = 'PAUSED';
    if (el.btnForfeit) el.btnForfeit.textContent = 'EXIT TO MENU';
  }
  Audio.playSelect();
}

/* ========================================================================
   Main 3D Render & Simulation Loop
   ======================================================================== */
let lastFrameAt = performance.now();
let lastMenuRenderAt = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
  lastFrameAt = now;

  if (screen === 'battle' && engine) {
    engine.step(dt);
    syncBattleHUD();
    if (engine.phase === 'ended' && !resultRecorded) {
      showMatchResult();
    }
  }

  // Build tactical 3D placement preview descriptor (from active Arena-Aim, Drag, or Hover)
  let preview = null;
  if (screen === 'battle' && engine && !engine.paused && selectedHandIdx !== -1) {
    const activeIdx = arenaAim.active
      ? arenaAim.handIdx
      : (dragState.active && dragState.moved ? dragState.handIdx : selectedHandIdx);
    const cardId = engine.sides.player.hand[activeIdx];
    const card = D.CARD_MAP[cardId];
    if (card) {
      const src = arenaAim.active
        ? arenaAim
        : (dragState.active && dragState.moved ? dragState : hoverGrid);
      preview = {
        card,
        hasCursor: src.hasCursor,
        gx: src.gx,
        gy: src.gy,
        affordable: engine.sides.player.elixir + 1e-6 >= card.cost,
      };
    }
  }

  if (screen !== 'deck') {
    const isMenuIdle = screen === 'title' || screen === 'multiplayer' || screen === 'draft';
    if (!isMenuIdle || now - lastMenuRenderAt >= 55) {
      lastMenuRenderAt = now;
      renderer.render(engine, preview, now);
    }
  }
  requestAnimationFrame(frame);
}

/* ========================================================================
   Event Wiring & Boot (incl. ?room=XXXXXX Auto-Join)
   ======================================================================== */
function bindEvents() {
  window.addEventListener('resize', () => renderer.resize());
  if (typeof ResizeObserver !== 'undefined' && el.arenaWrap) {
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(el.arenaWrap);
  }
  window.addEventListener('pointermove', onGlobalPointerMove);
  window.addEventListener('pointerup', onGlobalPointerUp);
  window.addEventListener('pointercancel', cancelAllPlacementInput);
  window.addEventListener('keydown', onKeyDown);

  el.canvas.addEventListener('pointerdown', onCanvasPointerDown);
  el.canvas.addEventListener('contextmenu', (ev) => {
    if (screen === 'battle' && (selectedHandIdx !== -1 || arenaAim.active || dragState.active)) {
      ev.preventDefault();
      cancelAllPlacementInput();
      selectedHandIdx = -1;
      syncBattleHUD();
    }
  });

  // Mode selector strip
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      Audio.unlock();
      Audio.playSelect();
      save.mode = btn.dataset.mode;
      D.writeSave(save);
      refreshTitleUI();
    });
  });

  // Deck builder filter & sort
  if (el.deckFilterStrip) {
    el.deckFilterStrip.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        Audio.unlock();
        Audio.playSelect();
        deckFilter = btn.dataset.filter || 'all';
        renderDeckBuilder();
      });
    });
  }

  if (el.btnDeckSort) {
    el.btnDeckSort.addEventListener('click', () => {
      Audio.unlock();
      Audio.playSelect();
      deckSort = deckSort === 'elixir' ? 'rarity' : 'elixir';
      renderDeckBuilder();
    });
  }

  el.aiTierStrip.querySelectorAll('.tier-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      Audio.unlock();
      Audio.playSelect();
      save.aiTier = btn.dataset.tier;
      D.writeSave(save);
      renderDeckBuilder();
    });
  });

  // Emotes
  if (el.btnEmote) {
    el.btnEmote.addEventListener('click', toggleEmoteBar);
  }
  if (el.emoteBar) {
    el.emoteBar.querySelectorAll('.emote-btn').forEach((btn) => {
      btn.addEventListener('click', () => sendPlayerEmote(btn.dataset.emote));
    });
  }

  // Primary navigation
  el.btnBattle.addEventListener('click', startBattleFromMenu);
  el.btnOnline.addEventListener('click', () => openMultiplayerLobby());
  el.btnDeck.addEventListener('click', openDeckBuilder);
  el.btnDeckDone.addEventListener('click', closeDeckBuilder);
  el.btnRandomDeck.addEventListener('click', randomizeDeck);
  el.btnDraftCancel.addEventListener('click', () => showTitle());

  // Online 1v1 Lobby controls
  el.btnMpClose.addEventListener('click', closeMultiplayerLobby);
  el.btnQuickMatch.addEventListener('click', startQuickMatchUI);
  el.btnCreateRoom.addEventListener('click', createPrivateRoomUI);
  el.btnJoinRoom.addEventListener('click', () => joinPrivateRoomUI());
  el.btnMpCancel.addEventListener('click', cancelMultiplayerWait);
  el.btnCopyInvite.addEventListener('click', copyInviteLink);
  el.mpRoomCodeDisplay.addEventListener('click', copyRoomCodeOnly);

  el.mpNameInput.addEventListener('change', () => {
    el.mpNameInput.value = savePlayerName(el.mpNameInput.value);
  });
  el.mpNameInput.addEventListener('blur', () => {
    el.mpNameInput.value = savePlayerName(el.mpNameInput.value);
  });
  el.mpRoomInput.addEventListener('input', () => {
    el.mpRoomInput.value = sanitizeRoomCode(el.mpRoomInput.value);
    setMpError('');
  });

  // Pause & Result actions
  el.btnPause.addEventListener('click', togglePause);
  el.btnResume.addEventListener('click', togglePause);
  el.btnForfeit.addEventListener('click', () => showTitle());

  el.btnRematch.addEventListener('click', handleRematchClick);
  el.btnResultMenu.addEventListener('click', () => showTitle());

  // Theme & Sound toggles
  el.btnThemeTitle.addEventListener('click', toggleTheme);
  el.btnThemeHud.addEventListener('click', toggleTheme);
  el.btnMuteTitle.addEventListener('click', toggleMute);
  el.btnMuteHud.addEventListener('click', toggleMute);
}

function checkAutoJoinRoomFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room');
    if (!rawRoom) return;
    const code = sanitizeRoomCode(rawRoom);
    if (code.length >= 4) {
      openMultiplayerLobby({ silent: true });
      joinPrivateRoomUI(code);
    }
  } catch (_) {}
}

function boot() {
  applyTheme();
  applyMute();
  bindNetCallbacks();
  bindEvents();
  showTitle();

  requestAnimationFrame((t) => {
    lastFrameAt = t;
    renderer.resize();
    renderer.render(engine, null, t);
    setTimeout(checkAutoJoinRoomFromUrl, 50);
    requestAnimationFrame(frame);
  });
}

// Expose debug/QA handle
window.__CR = {
  getEngine: () => engine,
  getSave: () => save,
  getScreen: () => screen,
  getRenderer: () => renderer,
  getNet: () => net,
  getPortraits: () => cardPortraits,
  forceEnd: (winner) => {
    if (engine) engine._finishMatch(winner || 'player', 'Three-Crown Victory');
  },
};

boot();
