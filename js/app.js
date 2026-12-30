/* ==========================================================================
   Chang Royale — Application Controller, Input Handling, Deck Builder & Draft
   ========================================================================== */

(function (global) {
  'use strict';

  const D = global.CRData;
  const Audio = global.CRAudio;
  const { MatchEngine } = global.CREngine;
  const { ArenaRenderer } = global.CRRenderer;

  // DOM References
  const el = {
    canvas: document.getElementById('arenaCanvas'),
    titleBar: document.getElementById('titleBar'),
    battleHud: document.getElementById('battleHud'),
    battleDock: document.getElementById('battleDock'),
    titleOverlay: document.getElementById('titleOverlay'),
    draftOverlay: document.getElementById('draftOverlay'),
    deckOverlay: document.getElementById('deckOverlay'),
    pauseOverlay: document.getElementById('pauseOverlay'),
    resultOverlay: document.getElementById('resultOverlay'),

    arenaRank: document.getElementById('arenaRank'),
    arenaName: document.getElementById('arenaName'),
    trophyCount: document.getElementById('trophyCount'),
    titleAvgElixir: document.getElementById('titleAvgElixir'),

    btnBattle: document.getElementById('btnBattle'),
    btnDeck: document.getElementById('btnDeck'),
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
    clockBadge: document.getElementById('clockBadge'),
    phaseBadge: document.getElementById('phaseBadge'),

    elixirValue: document.getElementById('elixirValue'),
    elixirFill: document.getElementById('elixirFill'),
    elixirRate: document.getElementById('elixirRate'),
    nextCardBox: document.getElementById('nextCardBox'),
    handCards: document.getElementById('handCards'),
    dragGhost: document.getElementById('dragGhost'),

    deckAvgElixir: document.getElementById('deckAvgElixir'),
    deckActiveGrid: document.getElementById('deckActiveGrid'),
    deckCollectionGrid: document.getElementById('deckCollectionGrid'),
    swapHint: document.getElementById('swapHint'),
    inspName: document.getElementById('inspName'),
    inspRole: document.getElementById('inspRole'),
    inspDesc: document.getElementById('inspDesc'),
    inspStats: document.getElementById('inspStats'),
    aiTierStrip: document.getElementById('aiTierStrip'),

    draftHeading: document.getElementById('draftHeading'),
    draftChoices: document.getElementById('draftChoices'),

    resultKicker: document.getElementById('resultKicker'),
    resultTitle: document.getElementById('resultTitle'),
    resPlayerCrowns: document.getElementById('resPlayerCrowns'),
    resEnemyCrowns: document.getElementById('resEnemyCrowns'),
    resultTrophy: document.getElementById('resultTrophy'),
    resultStats: document.getElementById('resultStats'),
  };

  let save = D.loadSave();
  const renderer = new ArenaRenderer(el.canvas);

  // App state
  let screen = 'title'; // 'title' | 'deck' | 'draft' | 'battle' | 'result'
  let engine = null;
  let resultRecorded = false;

  // Battle interaction state
  let selectedHandIdx = -1;
  let dragState = {
    active: false,
    handIdx: -1,
    pointerId: null,
    startX: 0,
    startY: 0,
    moved: false,
    hasCursor: false,
    gx: 9,
    gy: 22,
  };
  let hoverGrid = { hasCursor: false, gx: 9, gy: 22 };

  // Deck builder selection state
  let deckSelectedId = save.deck[0];
  let pendingSwapSource = null; // { zone: 'deck'|'collection', cardId }

  // Draft session state
  let draftSession = null;

  // Hand card DOM cache to avoid tearing down DOM 60fps
  let handCardEls = [];
  let lastHandSignature = '';
  let lastNextCardId = '';

  function svgIcon(card, cls) {
    return `<svg class="${cls || 'card-svg'}" viewBox="0 0 24 24" aria-hidden="true">${card.icon}</svg>`;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  /* ========================================================================
     Theme & Audio Sync
     ======================================================================== */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', save.theme);
    renderer.setTheme(save.theme);
    const isInk = save.theme === 'ink';
    [el.btnThemeTitle, el.btnThemeHud].forEach((btn) => {
      if (!btn) return;
      const moonIco = btn.querySelector('.ico-theme-ink');
      const sunIco = btn.querySelector('.ico-theme-paper');
      if (moonIco) moonIco.hidden = isInk;
      if (sunIco) sunIco.hidden = !isInk;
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
    save.theme = save.theme === 'paper' ? 'ink' : 'paper';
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
     Title Screen & Backdrop Arena
     ======================================================================== */
  function createBackdropEngine() {
    const arena = D.getArenaForTrophies(save.trophies);
    const e = new MatchEngine({
      mode: 'standard',
      arena,
      playerDeck: save.deck,
      enemyDeck: D.AI_ARCHETYPES[0].deck,
    });
    e.paused = true; // Calm architectural arena preview behind title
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

  function showTitle() {
    screen = 'title';
    selectedHandIdx = -1;
    cancelDrag();
    engine = createBackdropEngine();

    el.titleBar.hidden = false;
    el.battleHud.hidden = true;
    el.battleDock.hidden = true;
    el.deckOverlay.hidden = true;
    el.draftOverlay.hidden = true;
    el.pauseOverlay.hidden = true;
    el.resultOverlay.hidden = true;
    el.titleOverlay.hidden = false;

    refreshTitleUI();
    requestAnimationFrame(() => renderer.resize());
  }

  /* ========================================================================
     Deck Builder
     ======================================================================== */
  function openDeckBuilder() {
    Audio.unlock();
    Audio.playSelect();
    screen = 'deck';
    pendingSwapSource = null;
    if (!D.CARD_MAP[deckSelectedId]) deckSelectedId = save.deck[0];

    el.titleOverlay.hidden = true;
    el.deckOverlay.hidden = false;
    renderDeckBuilder();
  }

  function closeDeckBuilder() {
    Audio.playSelect();
    D.writeSave(save);
    showTitle();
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
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'deck-card';
      if (id === deckSelectedId) btn.classList.add('selected');
      if (pendingSwapSource && pendingSwapSource.zone === 'collection') btn.classList.add('swap-target');
      btn.innerHTML = `
        <span class="cost-pip">${card.cost}</span>
        ${card.signature ? '<span class="sig-mark">C</span>' : ''}
        ${svgIcon(card)}
        <span class="card-title">${card.name}</span>
      `;
      btn.addEventListener('click', () => handleDeckCardTap('deck', id));
      el.deckActiveGrid.appendChild(btn);
    });

    // Collection (remaining 10 cards)
    el.deckCollectionGrid.innerHTML = '';
    const inDeck = new Set(save.deck);
    D.CARDS.forEach((card) => {
      if (inDeck.has(card.id)) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'deck-card';
      if (card.id === deckSelectedId) btn.classList.add('selected');
      if (pendingSwapSource && pendingSwapSource.zone === 'deck') btn.classList.add('swap-target');
      btn.innerHTML = `
        <span class="cost-pip">${card.cost}</span>
        ${card.signature ? '<span class="sig-mark">C</span>' : ''}
        ${svgIcon(card)}
        <span class="card-title">${card.name}</span>
      `;
      btn.addEventListener('click', () => handleDeckCardTap('collection', card.id));
      el.deckCollectionGrid.appendChild(btn);
    });

    // Inspector readout
    const insp = D.CARD_MAP[deckSelectedId] || D.CARDS[0];
    el.inspName.textContent = insp.name + (insp.signature ? ' · CHANG' : '');
    el.inspRole.textContent = `${insp.role} · ${insp.cost} Elixir`;
    el.inspDesc.textContent = insp.desc;
    const stats = [];
    if (insp.hp) stats.push(`HP ${insp.hp}`);
    if (insp.damage) stats.push(`DMG ${insp.damage}${insp.attackType === 'beam' ? '–' + insp.damageMax : ''}`);
    if (insp.range) stats.push(`RNG ${insp.range}`);
    if (insp.spellRadius) stats.push(`RAD ${insp.spellRadius}`);
    if (insp.count > 1) stats.push(`×${insp.count}`);
    if (insp.targets) stats.push(insp.targets.toUpperCase());
    if (insp.flying) stats.push('AIR');
    el.inspStats.innerHTML = stats.map((s) => `<span>${s}</span>`).join('');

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
      // Switch selection within same zone
      pendingSwapSource = pendingSwapSource.cardId === cardId ? null : { zone, cardId };
    } else {
      // Swap between deck and collection!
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
    const pool = D.CARDS.map((c) => c.id);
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
     Draft Mode (4 Quick 1-of-2 Picks -> Authentic 8-card Draft Decks)
     ======================================================================== */
  function startDraftFlow() {
    Audio.unlock();
    Audio.playSelect();
    screen = 'draft';

    // Pick 16 unique cards: 4 pairs for player choice, 4 pairs for AI hidden choice
    const pool = D.CARDS.map((c) => c.id);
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

    // AI picks 4 from its own 4 pairs and passes the other 4 to the player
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
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'draft-pick-card';
      btn.innerHTML = `
        <span class="cost-pip">${card.cost}</span>
        ${svgIcon(card)}
        <div class="pick-name">${card.name}</div>
        <div class="pick-role">${card.role}${card.signature ? ' · CHANG' : ''}</div>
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
     Match Lifecycle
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

  function launchMatch(custom) {
    const arena = D.getArenaForTrophies(save.trophies);
    const aiArch = D.AI_ARCHETYPES[Math.floor(Math.random() * D.AI_ARCHETYPES.length)];
    const skill = resolveAiSkill(arena);

    engine = new MatchEngine({
      mode: save.mode,
      arena,
      aiArchetype: aiArch,
      aiSkill: skill,
      playerDeck: custom.playerDeck || save.deck,
      enemyDeck: custom.enemyDeck || aiArch.deck,
    });

    screen = 'battle';
    resultRecorded = false;
    selectedHandIdx = -1;
    lastHandSignature = '';
    lastNextCardId = '';
    cancelDrag();

    el.titleBar.hidden = true;
    el.titleOverlay.hidden = true;
    el.deckOverlay.hidden = true;
    el.draftOverlay.hidden = true;
    el.pauseOverlay.hidden = true;
    el.resultOverlay.hidden = true;
    el.battleHud.hidden = false;
    el.battleDock.hidden = false;

    el.enemyDeckLabel.textContent = (custom.opponentLabel || aiArch.name).toUpperCase();
    buildHandSlots();
    syncBattleHUD();

    // Recompute canvas sizing after HUD & dock become visible
    requestAnimationFrame(() => renderer.resize());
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

    // Elixir bar
    const whole = Math.floor(p.elixir);
    el.elixirValue.textContent = String(whole);
    el.elixirFill.style.width = `${(p.elixir / 10) * 100}%`;
    el.elixirRate.textContent = `${engine.elixirMult}×`;
    el.elixirRate.classList.toggle('boosted', engine.elixirMult >= 2);

    // Next card preview
    const nextId = p.queue[0];
    if (nextId !== lastNextCardId) {
      lastNextCardId = nextId;
      const nc = D.CARD_MAP[nextId];
      if (nc) {
        el.nextCardBox.innerHTML = `${svgIcon(nc)}<span class="next-cost">${nc.cost}</span>`;
      }
    }

    // 4 Hand cards
    const sig = p.hand.join(',');
    const rebuild = sig !== lastHandSignature;
    if (rebuild) lastHandSignature = sig;

    for (let i = 0; i < 4; i++) {
      const card = D.CARD_MAP[p.hand[i]];
      const cardEl = handCardEls[i];
      if (!card || !cardEl) continue;

      if (rebuild) {
        cardEl.innerHTML = `
          <div class="ready-fill"></div>
          <span class="cost-pip">${card.cost}</span>
          <span class="hotkey-pip">${i + 1}</span>
          ${card.signature ? '<span class="sig-dot" aria-hidden="true"></span>' : ''}
          ${svgIcon(card)}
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
    cancelDrag();

    const pCrowns = engine.sides.player.crowns;
    const eCrowns = engine.sides.enemy.crowns;
    const win = engine.winner === 'player';
    const draw = engine.winner === 'draw';

    el.resultKicker.textContent = (engine.endReason || 'MATCH COMPLETE').toUpperCase();
    el.resultTitle.textContent = win ? 'VICTORY' : draw ? 'DRAW' : 'DEFEAT';
    el.resPlayerCrowns.textContent = String(pCrowns);
    el.resEnemyCrowns.textContent = String(eCrowns);

    // Trophy accounting (Standard mode awards trophies; 2x/Draft are arcade modes)
    let deltaText = '';
    if (save.mode === 'standard') {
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

    el.pauseOverlay.hidden = true;
    el.resultOverlay.hidden = false;
  }

  /* ========================================================================
     Card Drag-and-Drop & Tap-to-Place Input
     ======================================================================== */
  function cancelDrag() {
    dragState.active = false;
    dragState.handIdx = -1;
    dragState.pointerId = null;
    dragState.moved = false;
    dragState.hasCursor = false;
    el.dragGhost.hidden = true;
  }

  function onHandPointerDown(ev, idx) {
    if (screen !== 'battle' || !engine || engine.paused || engine.phase === 'ended') return;
    Audio.unlock();
    ev.preventDefault();

    const cardId = engine.sides.player.hand[idx];
    const card = D.CARD_MAP[cardId];
    if (!card) return;

    dragState.active = true;
    dragState.handIdx = idx;
    dragState.pointerId = ev.pointerId;
    dragState.startX = ev.clientX;
    dragState.startY = ev.clientY;
    dragState.moved = false;
    dragState.hasCursor = false;

    // Select card immediately for instant tap-to-place feedback
    selectedHandIdx = selectedHandIdx === idx ? -1 : idx;
    Audio.playSelect();
    syncBattleHUD();
  }

  function onGlobalPointerMove(ev) {
    if (screen !== 'battle' || !engine || engine.paused) return;

    if (dragState.active && ev.pointerId === dragState.pointerId) {
      const movedDist = Math.hypot(ev.clientX - dragState.startX, ev.clientY - dragState.startY);
      if (movedDist > 10) {
        dragState.moved = true;
        selectedHandIdx = dragState.handIdx;
      }

      if (dragState.moved) {
        const pt = renderer.screenToGrid(ev.clientX, ev.clientY);
        dragState.hasCursor = pt.inside;
        dragState.gx = pt.gx;
        dragState.gy = pt.gy;

        const cardId = engine.sides.player.hand[dragState.handIdx];
        const card = D.CARD_MAP[cardId];
        if (card) {
          el.dragGhost.hidden = pt.inside; // Once over arena, canvas ghost takes over!
          if (!pt.inside) {
            el.dragGhost.style.left = `${ev.clientX}px`;
            el.dragGhost.style.top = `${ev.clientY}px`;
            el.dragGhost.innerHTML = `${svgIcon(card)}<span>${card.cost}</span>`;
          }
        }
      }
      return;
    }

    // Desktop hover preview when a card is selected via tap or hotkey 1-4
    if (selectedHandIdx !== -1) {
      const pt = renderer.screenToGrid(ev.clientX, ev.clientY);
      hoverGrid.hasCursor = pt.inside;
      hoverGrid.gx = pt.gx;
      hoverGrid.gy = pt.gy;
    } else {
      hoverGrid.hasCursor = false;
    }
  }

  function onGlobalPointerUp(ev) {
    if (!dragState.active || ev.pointerId !== dragState.pointerId) return;

    const wasMoved = dragState.moved;
    const hIdx = dragState.handIdx;
    cancelDrag();

    if (wasMoved && screen === 'battle' && engine && !engine.paused) {
      const pt = renderer.screenToGrid(ev.clientX, ev.clientY);
      if (pt.inside) {
        if (engine.playCard('player', hIdx, pt.gx, pt.gy)) {
          selectedHandIdx = -1;
          hoverGrid.hasCursor = false;
          syncBattleHUD();
        }
      }
    }
  }

  function onCanvasPointerDown(ev) {
    if (screen !== 'battle' || !engine || engine.paused || engine.phase === 'ended') return;
    Audio.unlock();
    if (selectedHandIdx === -1) return;

    const pt = renderer.screenToGrid(ev.clientX, ev.clientY);
    if (!pt.inside) return;

    if (engine.playCard('player', selectedHandIdx, pt.gx, pt.gy)) {
      selectedHandIdx = -1;
      hoverGrid.hasCursor = false;
      syncBattleHUD();
    }
  }

  function onKeyDown(ev) {
    if (screen !== 'battle' || !engine) return;
    if (ev.key >= '1' && ev.key <= '4') {
      const idx = Number(ev.key) - 1;
      Audio.unlock();
      selectedHandIdx = selectedHandIdx === idx ? -1 : idx;
      Audio.playSelect();
      syncBattleHUD();
    } else if (ev.key === 'Escape') {
      selectedHandIdx = -1;
      cancelDrag();
      syncBattleHUD();
    } else if (ev.code === 'Space') {
      ev.preventDefault();
      togglePause();
    }
  }

  function togglePause() {
    if (screen !== 'battle' || !engine || engine.phase === 'ended') return;
    engine.paused = !engine.paused;
    el.pauseOverlay.hidden = !engine.paused;
    Audio.playSelect();
  }

  /* ========================================================================
     Main Render & Simulation Loop
     ======================================================================== */
  let lastFrameAt = performance.now();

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

    // Build placement preview descriptor
    let preview = null;
    if (screen === 'battle' && engine && !engine.paused && selectedHandIdx !== -1) {
      const cardId = engine.sides.player.hand[selectedHandIdx];
      const card = D.CARD_MAP[cardId];
      if (card) {
        const src = dragState.active && dragState.moved ? dragState : hoverGrid;
        preview = {
          card,
          hasCursor: src.hasCursor,
          gx: src.gx,
          gy: src.gy,
          affordable: engine.sides.player.elixir + 1e-6 >= card.cost,
        };
      }
    }

    renderer.render(engine, preview, now);
    requestAnimationFrame(frame);
  }

  /* ========================================================================
     Event Wiring & Boot
     ======================================================================== */
  function bindEvents() {
    global.addEventListener('resize', () => renderer.resize());
    global.addEventListener('pointermove', onGlobalPointerMove);
    global.addEventListener('pointerup', onGlobalPointerUp);
    global.addEventListener('pointercancel', cancelDrag);
    global.addEventListener('keydown', onKeyDown);

    el.canvas.addEventListener('pointerdown', onCanvasPointerDown);

    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        Audio.unlock();
        Audio.playSelect();
        save.mode = btn.dataset.mode;
        D.writeSave(save);
        refreshTitleUI();
      });
    });

    el.aiTierStrip.querySelectorAll('.tier-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        Audio.unlock();
        Audio.playSelect();
        save.aiTier = btn.dataset.tier;
        D.writeSave(save);
        renderDeckBuilder();
      });
    });

    el.btnBattle.addEventListener('click', startBattleFromMenu);
    el.btnDeck.addEventListener('click', openDeckBuilder);
    el.btnDeckDone.addEventListener('click', closeDeckBuilder);
    el.btnRandomDeck.addEventListener('click', randomizeDeck);
    el.btnDraftCancel.addEventListener('click', showTitle);

    el.btnPause.addEventListener('click', togglePause);
    el.btnResume.addEventListener('click', togglePause);
    el.btnForfeit.addEventListener('click', showTitle);

    el.btnRematch.addEventListener('click', startBattleFromMenu);
    el.btnResultMenu.addEventListener('click', showTitle);

    el.btnThemeTitle.addEventListener('click', toggleTheme);
    el.btnThemeHud.addEventListener('click', toggleTheme);
    el.btnMuteTitle.addEventListener('click', toggleMute);
    el.btnMuteHud.addEventListener('click', toggleMute);
  }

  function boot() {
    applyTheme();
    applyMute();
    bindEvents();
    showTitle();
    requestAnimationFrame((t) => {
      lastFrameAt = t;
      renderer.resize();
      requestAnimationFrame(frame);
    });
  }

  // Expose lightweight debug handle for automated QA
  global.__CR = {
    getEngine: () => engine,
    getSave: () => save,
    getScreen: () => screen,
    forceEnd: (winner) => {
      if (engine) engine._finishMatch(winner || 'player', 'Three-Crown Victory');
    },
  };

  boot();
})(window);
