/* ==========================================================================
   Chang Royale — Core Real-Time Arena Simulation Engine
   Authentic Clash Royale 50-card mechanics: 18x32 grid, clamped placement,
   shields, spawn/death effects, death bombs, death splits, Mega Knight leap,
   Bandit invincible dash, rolling waves (Log & Bowler), persistent zones
   (Poison, Rage, Freeze), status effects, Hidden Tesla, piercing Magic
   Archer, split Electro Wizard, Sparky charge, Mortar blind spot, smooth
   animation signals (moveBlend, spawnSquash, events) & Online 1v1 Sync.
   ========================================================================== */

(function (global) {
  'use strict';

  const D = global.CRData;

  function getAudio() {
    return global.CRAudio || null;
  }

  function playSfx(method, a, b) {
    const aud = getAudio();
    if (aud && typeof aud[method] === 'function') {
      try {
        aud[method](a, b);
      } catch (_) {}
    }
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function swapTeam(t) {
    if (t === 'player') return 'enemy';
    if (t === 'enemy') return 'player';
    return t;
  }

  function mirrorTowerId(id) {
    switch (id) {
      case 'e-left': return 'p-right';
      case 'e-right': return 'p-left';
      case 'e-king': return 'p-king';
      case 'p-left': return 'e-right';
      case 'p-right': return 'e-left';
      case 'p-king': return 'e-king';
      default: return id;
    }
  }

  function mirrorLane(lane) {
    if (lane === 'left') return 'right';
    if (lane === 'right') return 'left';
    return lane;
  }

  function mirrorBeamTargetId(btid) {
    if (!btid || typeof btid !== 'string') return null;
    if (btid.startsWith('tower:')) {
      return 'tower:' + mirrorTowerId(btid.slice(6));
    }
    return btid;
  }

  function round2(n) {
    return Math.round((n || 0) * 100) / 100;
  }

  function round3(n) {
    return Math.round((n || 0) * 1000) / 1000;
  }

  class MatchEngine {
    constructor(options) {
      const opts = options || {};
      this.mode = opts.mode || 'standard'; // 'standard' | 'double' | 'draft'
      this.arena = opts.arena || D.ARENAS[0];
      this.aiArchetype = opts.aiArchetype || D.AI_ARCHETYPES[0];
      this.aiSkill = typeof opts.aiSkill === 'number' ? opts.aiSkill : this.arena.aiSkill;

      // Online 1v1 Multiplayer role flags
      this.isMultiplayerHost = Boolean(opts.isMultiplayerHost);
      this.isMultiplayerGuest = Boolean(opts.isMultiplayerGuest);
      this._snapSeq = 0;
      this._lastAppliedSeq = 0;
      this._lastGuestAudioEventId = 0;

      this.time = 0;
      this.regDuration = 180; // 3:00 regulation
      this.otDuration = 120;  // 2:00 sudden death
      this.timeLeft = this.regDuration;
      this.phase = 'regulation'; // 'regulation' | 'overtime' | 'tiebreaker' | 'ended'
      this.elixirMult = this.mode === 'double' ? 2 : 1;
      this.doubleTriggered = this.mode === 'double';
      this.paused = false;
      this.winner = null; // 'player' | 'enemy' | 'draw'
      this.endReason = '';

      this.nextEntityId = 1;
      this.units = [];
      this.projectiles = [];
      this.spells = [];
      this.waves = [];
      this.bombs = [];
      this.zones = [];
      this.effects = [];
      this.rubble = [];
      this.banners = [];
      this.events = [];
      this.lastEventId = 0;
      this.shake = 0;
      this.hitstop = 0;

      // Match telemetry for post-match summary
      this.stats = {
        playerCardsPlayed: 0,
        enemyCardsPlayed: 0,
        playerDamageDealt: 0,
        enemyDamageDealt: 0,
      };

      // Sides (symmetric elixir + 4-card hand + 4-card cycle queue)
      const pDeck = shuffle(opts.playerDeck || D.DEFAULT_DECK);
      const eDeck = shuffle(opts.enemyDeck || this.aiArchetype.deck);

      this.sides = {
        player: {
          elixir: 5.0,
          lastWholeElixir: 5,
          hand: pDeck.slice(0, 4),
          queue: pDeck.slice(4),
          crowns: 0,
        },
        enemy: {
          elixir: 5.0,
          lastWholeElixir: 5,
          hand: eDeck.slice(0, 4),
          queue: eDeck.slice(4),
          crowns: 0,
        },
      };

      this.towers = this._createTowers();

      // AI state
      this.aiThinkTimer = 1.6;
      this.aiPreferredLane = Math.random() < 0.5 ? 'left' : 'right';
      this.aiPushedAt = 0;
    }

    _createTowers() {
      const make = (id, team, kind, lane, x, y) => {
        const isKing = kind === 'king';
        return {
          id,
          team,
          kind,
          lane,
          x,
          y,
          radius: isKing ? 1.72 : 1.32,
          hp: isKing ? 2400 : 1400,
          maxHp: isKing ? 2400 : 1400,
          damage: isKing ? 74 : 58,
          range: isKing ? 7.2 : 7.5,
          hitSpeed: isKing ? 1.0 : 0.82,
          attackCd: 0.4,
          awake: !isKing,
          wakeAnim: isKing ? 0 : 1,
          alive: true,
          hitFlash: 0,
          aimAngle: team === 'player' ? -Math.PI / 2 : Math.PI / 2,
          recoil: 0,
          stunTimer: 0,
          frozenTimer: 0,
          slowTimer: 0,
          slowFactor: 1,
          rageTimer: 0,
          rageBoost: 1,
        };
      };

      return [
        make('e-left', 'enemy', 'wing', 'left', 3.5, 6.5),
        make('e-right', 'enemy', 'wing', 'right', 14.5, 6.5),
        make('e-king', 'enemy', 'king', 'center', 9.0, 2.7),
        make('p-left', 'player', 'wing', 'left', 3.5, 25.5),
        make('p-right', 'player', 'wing', 'right', 14.5, 25.5),
        make('p-king', 'player', 'king', 'center', 9.0, 29.3),
      ];
    }

    _emitEvent(kind, team, x, y, opts) {
      const o = opts || {};
      this.lastEventId++;
      this.events.push({
        id: this.lastEventId,
        kind,
        team: team || 'player',
        x: round2(x),
        y: round2(y),
        z: round2(o.z || 0),
        radius: round2(o.radius || 1),
        color: o.color || '',
        cardId: o.cardId || '',
        heavy: Boolean(o.heavy),
        yaw: round2(o.yaw || 0),
      });
      if (this.events.length > 80) {
        this.events.splice(0, this.events.length - 80);
      }
    }

    getTower(team, kind, lane) {
      for (let i = 0; i < this.towers.length; i++) {
        const t = this.towers[i];
        if (t.team === team && t.kind === kind && (!lane || t.lane === lane)) return t;
      }
      return null;
    }

    isPocketOpen(team, lane) {
      const opp = team === 'player' ? 'enemy' : 'player';
      const wing = this.getTower(opp, 'wing', lane);
      return Boolean(wing && !wing.alive);
    }

    canPlaceCard(team, cardId, gx, gy) {
      const card = D.CARD_MAP[cardId];
      if (!card) return false;
      if (gx < 0.5 || gx > D.GRID_COLS - 0.5 || gy < 0.5 || gy > D.GRID_ROWS - 0.5) return false;

      if (card.type === 'spell') {
        return true;
      }

      // River strip (14.85..17.15) is off-limits for ground/building placement
      if (!card.flying && gy > D.RIVER_TOP - 0.15 && gy < D.RIVER_BOTTOM + 0.15) {
        return false;
      }

      // Check territory + unlocked pockets
      let inZone = false;
      if (team === 'player') {
        if (gy >= D.RIVER_BOTTOM + 0.2 && gy <= D.GRID_ROWS - 0.7) {
          inZone = true;
        } else if (gy >= 11.2 && gy <= D.RIVER_TOP - 0.2) {
          if (gx < 9.0 && this.isPocketOpen('player', 'left')) inZone = true;
          if (gx >= 9.0 && this.isPocketOpen('player', 'right')) inZone = true;
        }
      } else {
        if (gy >= 0.7 && gy <= D.RIVER_TOP - 0.2) {
          inZone = true;
        } else if (gy >= D.RIVER_BOTTOM + 0.2 && gy <= 20.8) {
          if (gx < 9.0 && this.isPocketOpen('enemy', 'left')) inZone = true;
          if (gx >= 9.0 && this.isPocketOpen('enemy', 'right')) inZone = true;
        }
      }

      if (!inZone) return false;

      // Reject direct overlap with standing towers
      for (let i = 0; i < this.towers.length; i++) {
        const t = this.towers[i];
        if (!t.alive) continue;
        const pad = card.type === 'building' ? t.radius + card.radius + 0.15 : t.radius + 0.25;
        if (dist(gx, gy, t.x, t.y) < pad) return false;
      }

      // Buildings cannot overlap other buildings
      if (card.type === 'building') {
        for (let i = 0; i < this.units.length; i++) {
          const u = this.units[i];
          if (u.alive && u.isBuilding && dist(gx, gy, u.x, u.y) < u.radius + card.radius + 0.1) {
            return false;
          }
        }
      }

      return true;
    }

    /**
     * Authentic Clash Royale clamped legal placement helper.
     * Smoothly snaps out-of-bounds, river, enemy-territory, or tower-overlapping
     * coordinates to the nearest valid legal tile for `team` and `cardId`.
     */
    clampPlacement(team, cardId, gx, gy) {
      const card = D.CARD_MAP[cardId];
      if (!card) {
        return {
          gx: clamp(Number(gx) || 9, 0.6, D.GRID_COLS - 0.6),
          gy: clamp(Number(gy) || 16, 0.6, D.GRID_ROWS - 0.6),
          valid: false,
        };
      }

      const rawX = Number.isFinite(gx) ? gx : 9;
      const rawY = Number.isFinite(gy) ? gy : (team === 'player' ? 22 : 10);

      // Spells can be cast anywhere cleanly inside board bounds
      if (card.type === 'spell') {
        const cx = clamp(rawX, 0.6, D.GRID_COLS - 0.6);
        const cy = clamp(rawY, 0.6, D.GRID_ROWS - 0.6);
        return { gx: cx, gy: cy, valid: true };
      }

      // Build list of legal placement rectangles for this team
      const rects = [];
      if (team === 'player') {
        rects.push({ x0: 0.65, x1: D.GRID_COLS - 0.65, y0: D.RIVER_BOTTOM + 0.25, y1: D.GRID_ROWS - 0.75 });
        if (this.isPocketOpen('player', 'left')) {
          rects.push({ x0: 0.65, x1: 8.95, y0: 11.25, y1: D.RIVER_TOP - 0.25 });
        }
        if (this.isPocketOpen('player', 'right')) {
          rects.push({ x0: 9.05, x1: D.GRID_COLS - 0.65, y0: 11.25, y1: D.RIVER_TOP - 0.25 });
        }
      } else {
        rects.push({ x0: 0.65, x1: D.GRID_COLS - 0.65, y0: 0.75, y1: D.RIVER_TOP - 0.25 });
        if (this.isPocketOpen('enemy', 'left')) {
          rects.push({ x0: 0.65, x1: 8.95, y0: D.RIVER_BOTTOM + 0.25, y1: 20.75 });
        }
        if (this.isPocketOpen('enemy', 'right')) {
          rects.push({ x0: 9.05, x1: D.GRID_COLS - 0.65, y0: D.RIVER_BOTTOM + 0.25, y1: 20.75 });
        }
      }

      // Find nearest projected point across legal rectangles
      let bestRect = rects[0];
      let cx = clamp(rawX, bestRect.x0, bestRect.x1);
      let cy = clamp(rawY, bestRect.y0, bestRect.y1);
      let bestD = dist(rawX, rawY, cx, cy);

      for (let i = 1; i < rects.length; i++) {
        const r = rects[i];
        const px = clamp(rawX, r.x0, r.x1);
        const py = clamp(rawY, r.y0, r.y1);
        const d = dist(rawX, rawY, px, py);
        if (d < bestD) {
          bestD = d;
          cx = px;
          cy = py;
          bestRect = r;
        }
      }

      // Push out of standing tower footprints (and other buildings if placing a building)
      const pushOut = (x, y, rect) => {
        let nx = x;
        let ny = y;
        for (let iter = 0; iter < 4; iter++) {
          let moved = false;
          for (let i = 0; i < this.towers.length; i++) {
            const t = this.towers[i];
            if (!t.alive) continue;
            const pad = (card.type === 'building' ? t.radius + card.radius + 0.2 : t.radius + 0.3);
            const dx = nx - t.x;
            const dy = ny - t.y;
            const d = Math.hypot(dx, dy);
            if (d < pad) {
              const ang = d > 0.001 ? Math.atan2(dy, dx) : (team === 'player' ? -Math.PI / 2 : Math.PI / 2);
              nx = t.x + Math.cos(ang) * pad;
              ny = t.y + Math.sin(ang) * pad;
              moved = true;
            }
          }
          if (card.type === 'building') {
            for (let i = 0; i < this.units.length; i++) {
              const u = this.units[i];
              if (!u.alive || !u.isBuilding) continue;
              const pad = u.radius + card.radius + 0.15;
              const dx = nx - u.x;
              const dy = ny - u.y;
              const d = Math.hypot(dx, dy);
              if (d < pad) {
                const ang = d > 0.001 ? Math.atan2(dy, dx) : (team === 'player' ? -Math.PI / 2 : Math.PI / 2);
                nx = u.x + Math.cos(ang) * pad;
                ny = u.y + Math.sin(ang) * pad;
                moved = true;
              }
            }
          }
          nx = clamp(nx, rect.x0, rect.x1);
          ny = clamp(ny, rect.y0, rect.y1);
          if (!moved) break;
        }
        return { x: nx, y: ny };
      };

      const pushed = pushOut(cx, cy, bestRect);
      cx = pushed.x;
      cy = pushed.y;

      if (this.canPlaceCard(team, cardId, cx, cy)) {
        return { gx: cx, gy: cy, valid: true };
      }

      // Spiral fallback search around (cx, cy) for tight obstacle edges
      const radii = [0.45, 0.9, 1.35, 1.85, 2.4];
      for (let ri = 0; ri < radii.length; ri++) {
        const rad = radii[ri];
        let found = null;
        let foundDist = Infinity;
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const tx = clamp(cx + Math.cos(ang) * rad, bestRect.x0, bestRect.x1);
          const ty = clamp(cy + Math.sin(ang) * rad, bestRect.y0, bestRect.y1);
          if (this.canPlaceCard(team, cardId, tx, ty)) {
            const d = dist(rawX, rawY, tx, ty);
            if (d < foundDist) {
              foundDist = d;
              found = { gx: tx, gy: ty, valid: true };
            }
          }
        }
        if (found) return found;
      }

      return { gx: cx, gy: cy, valid: this.canPlaceCard(team, cardId, cx, cy) };
    }

    playCard(team, handIndex, gx, gy) {
      if (this.phase === 'ended' || this.paused) return false;
      const side = this.sides[team];
      if (!side || handIndex < 0 || handIndex >= side.hand.length) return false;
      const cardId = side.hand[handIndex];
      const card = D.CARD_MAP[cardId];
      if (!card) return false;

      if (side.elixir + 1e-6 < card.cost) {
        if (team === 'player') playSfx('playInvalid');
        return false;
      }

      if (!this.canPlaceCard(team, cardId, gx, gy)) {
        if (team === 'player') playSfx('playInvalid');
        return false;
      }

      // Spend elixir & cycle card cleanly
      side.elixir = Math.max(0, side.elixir - card.cost);
      side.lastWholeElixir = Math.floor(side.elixir);
      const nextCard = side.queue.shift();
      side.hand[handIndex] = nextCard;
      side.queue.push(cardId);

      if (team === 'player') this.stats.playerCardsPlayed++;
      else this.stats.enemyCardsPlayed++;

      if (card.type === 'spell') {
        this._castSpell(team, card, gx, gy);
      } else {
        this._spawnFromCard(team, card, gx, gy);
      }

      this._emitEvent('deploy', team, gx, gy, {
        cardId: card.id,
        radius: Math.max(0.9, (card.radius || 0.7) * 1.9),
        heavy: Boolean(card.signature || card.rarity === 'legendary'),
      });

      if (team === 'player') {
        playSfx('playDeploy', card.signature);
      }

      return true;
    }

    _spawnFromCard(team, card, gx, gy, overrideCount, overrideDeployTime) {
      const count = typeof overrideCount === 'number' ? overrideCount : (card.count || 1);
      const offsets = this._formationOffsets(count, card.radius);
      const dirY = team === 'player' ? -1 : 1;
      const deployMax = typeof overrideDeployTime === 'number' ? overrideDeployTime : (card.deployTime || 1.0);
      const spawned = [];

      for (let i = 0; i < count; i++) {
        const ox = offsets[i][0];
        const oy = offsets[i][1] * dirY;
        let x = clamp(gx + ox, 0.7, D.GRID_COLS - 0.7);
        let y = clamp(gy + oy, 0.7, D.GRID_ROWS - 0.7);
        if (!card.flying && y > D.RIVER_TOP - 0.15 && y < D.RIVER_BOTTOM + 0.15) {
          y = team === 'player' ? D.RIVER_BOTTOM + 0.25 : D.RIVER_TOP - 0.25;
        }

        // Keep ground spawns out of standing towers (e.g. Chang Barrel dropped on a tower)
        if (!card.flying && card.type !== 'building') {
          for (let ti = 0; ti < this.towers.length; ti++) {
            const t = this.towers[ti];
            if (!t.alive) continue;
            const d = dist(x, y, t.x, t.y);
            const minD = t.radius + card.radius + 0.18;
            if (d < minD) {
              const ang = d > 0.001 ? Math.atan2(y - t.y, x - t.x) : (i * (Math.PI * 2 / Math.max(1, count)));
              x = clamp(t.x + Math.cos(ang) * minD, 0.7, D.GRID_COLS - 0.7);
              y = clamp(t.y + Math.sin(ang) * minD, 0.7, D.GRID_ROWS - 0.7);
            }
          }
        }

        const u = {
          id: this.nextEntityId++,
          team,
          cardId: card.id,
          card,
          isBuilding: card.type === 'building',
          x,
          y,
          z: card.flying ? 1.15 : 0,
          radius: card.radius,
          hp: card.hp,
          maxHp: card.hp,
          shield: card.shield || 0,
          maxShield: card.shield || 0,
          alive: true,
          deathHandled: false,
          deployTimer: deployMax,
          deployMax,
          spawnDone: false,
          lifetime: card.lifetime || 0,
          maxLifetime: card.lifetime || 0,
          attackCd: 0.15,
          stunTimer: 0,
          frozenTimer: 0,
          slowTimer: 0,
          slowFactor: 1,
          rageTimer: 0,
          rageBoost: 1,
          hidden: false,
          hitFlash: 0,
          swingAnim: 0,
          recoil: 0,
          facing: team === 'player' ? -Math.PI / 2 : Math.PI / 2,
          targetId: null,
          // Movement & special states
          moveDist: 0,
          charging: false,
          chargeTrailTimer: 0,
          jumping: false,
          jumpProgress: 0,
          jumpStartY: 0,
          jumpEndY: 0,
          // Mega Knight / Kamikaze leap
          leaping: false,
          kamikazeLeap: false,
          leapProgress: 0,
          leapDur: 0.55,
          leapStartX: x,
          leapStartY: y,
          leapEndX: x,
          leapEndY: y,
          leapTargetId: null,
          leapTargetType: null,
          // Bandit invincible dash
          dashing: false,
          dashProgress: 0,
          dashDur: 0.34,
          dashStartX: x,
          dashStartY: y,
          dashEndX: x,
          dashEndY: y,
          dashTargetId: null,
          dashTargetType: null,
          dashCd: 0,
          // Sparky charge (0..1)
          sparkyCharge: card.isSparky ? 0.35 : 0,
          // Spawner timer (Witch, Tombstone)
          spawnTimer: card.spawner ? 1.2 : 0,
          // Inferno ramping beam
          beamTargetId: null,
          beamTime: 0,
          beamTier: 0,
          // Smooth animation signals
          moveBlend: 0,
          spawnSquash: 1.0,
          wingPhase: Math.random() * Math.PI * 2,
          walkPhase: Math.random() * Math.PI * 2,
          wheelRot: 0,
        };
        this.units.push(u);
        spawned.push(u);
      }

      // Crisp spawn ring VFX
      this.effects.push({
        kind: 'deploy_ring',
        team,
        x: gx,
        y: gy,
        radius: Math.max(0.9, card.radius * 1.9),
        age: 0,
        dur: 0.45,
        signature: card.signature,
      });

      return spawned;
    }

    _formationOffsets(count, radius) {
      if (count <= 1) return [[0, 0]];
      if (count === 2) return [[-0.65, 0], [0.65, 0]];
      if (count === 3) return [[0, -0.58], [-0.62, 0.42], [0.62, 0.42]];
      if (count === 4) return [[-0.65, -0.55], [0.65, -0.55], [-0.65, 0.55], [0.65, 0.55]];
      // Swarm (e.g. 5 Goblin Gang, 8 Bone Swarm) in a clean tight circular cluster
      const out = [];
      const ringR = Math.max(0.85, radius * 3.1);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const r = i % 2 === 0 ? ringR : ringR * 0.56;
        out.push([Math.cos(ang) * r, Math.sin(ang) * r]);
      }
      return out;
    }

    _castSpell(team, card, gx, gy) {
      const originTower = this.getTower(team, 'king');
      const sx = originTower ? originTower.x : 9.0;
      const sy = originTower ? originTower.y : (team === 'player' ? 29.3 : 2.7);
      this.spells.push({
        id: this.nextEntityId++,
        team,
        card,
        sx,
        sy,
        tx: gx,
        ty: gy,
        age: 0,
        travelTime: card.travelTime || 0.45,
      });
      if (card.id === 'arrows') playSfx('playArrowsVolley');
    }

    _addBanner(text, subtext, tone) {
      this.banners.push({
        text,
        subtext: subtext || '',
        tone: tone || 'ink',
        age: 0,
        dur: 2.1,
      });
    }

    step(dt) {
      if (this.paused || this.phase === 'ended') return;
      const clampedDt = Math.min(Math.max(dt || 0, 0), 0.05);

      // Online Guest mode: Host is authoritative; only run smooth visual decay locally
      if (this.isMultiplayerGuest) {
        this.shake = Math.max(0, this.shake - clampedDt * 24);
        this._updateEffects(clampedDt);
        for (let i = 0; i < this.units.length; i++) {
          const u = this.units[i];
          if (!u.alive) continue;
          if (u.card && u.card.flying && !(u.frozenTimer > 0)) {
            u.wingPhase += clampedDt * 10.5;
          }
          if (u.spawnSquash > 0) {
            u.spawnSquash *= Math.exp(-clampedDt * 6.5);
            if (u.spawnSquash < 0.005) u.spawnSquash = 0;
          }
          if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - clampedDt);
          if (u.swingAnim > 0) u.swingAnim = Math.max(0, u.swingAnim - clampedDt * 2.6);
          if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - clampedDt * 4.2);
        }
        return;
      }

      // Decay screen shake & hitstop
      this.shake = Math.max(0, this.shake - clampedDt * 24);
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - clampedDt);
        this._updateEffects(clampedDt * 0.35);
        return;
      }

      this.time += clampedDt;
      this._updateClockAndElixir(clampedDt);
      if (this.phase === 'ended') return;

      if (!this.isMultiplayerHost) {
        this._updateAI(clampedDt);
      }
      this._updateZones(clampedDt);
      this._updateBombs(clampedDt);
      this._updateWaves(clampedDt);
      this._updateTowers(clampedDt);
      this._updateUnits(clampedDt);
      this._separateUnits(clampedDt);
      this._updateProjectiles(clampedDt);
      this._updateSpells(clampedDt);
      this._updateEffects(clampedDt);

      // Cleanup dead units
      for (let i = this.units.length - 1; i >= 0; i--) {
        if (!this.units[i].alive) this.units.splice(i, 1);
      }
    }

    _updateClockAndElixir(dt) {
      // Regenerate elixir identically for both sides
      const baseRate = 1 / 2.8; // 1 elixir every 2.8s at 1x
      const mult = this.mode === 'double'
        ? (this.phase === 'overtime' || this.timeLeft <= 60 ? 3 : 2)
        : (this.phase === 'overtime' || this.timeLeft <= 60 ? 2 : 1);
      this.elixirMult = mult;

      if (!this.doubleTriggered && this.mode === 'standard' && this.phase === 'regulation' && this.timeLeft <= 60) {
        this.doubleTriggered = true;
        this._addBanner('2× ELIXIR', 'FINAL MINUTE', 'accent');
        playSfx('playDoubleElixir');
      }

      const gain = baseRate * mult * dt;
      ['player', 'enemy'].forEach((team) => {
        const s = this.sides[team];
        s.elixir = Math.min(10, s.elixir + gain);
        const whole = Math.floor(s.elixir);
        if (team === 'player' && whole > s.lastWholeElixir) {
          playSfx('playElixirTick', whole);
        }
        s.lastWholeElixir = whole;
      });

      if (this.phase === 'tiebreaker') {
        // Rapidly drain all standing towers until one collapses
        const drain = 260 * dt;
        for (let i = 0; i < this.towers.length; i++) {
          const t = this.towers[i];
          if (!t.alive) continue;
          t.hp -= drain;
          if (t.hp <= 0) {
            t.hp = 0;
            this._destroyTower(t);
          }
        }
        if (this.sides.player.crowns !== this.sides.enemy.crowns) {
          this._finishMatch(
            this.sides.player.crowns > this.sides.enemy.crowns ? 'player' : 'enemy',
            'Tiebreaker'
          );
        } else if (!this.towers.some((t) => t.alive)) {
          this._finishMatch('draw', 'Tiebreaker Draw');
        }
        return;
      }

      this.timeLeft = Math.max(0, this.timeLeft - dt);

      if (this.timeLeft <= 0) {
        if (this.phase === 'regulation') {
          if (this.sides.player.crowns !== this.sides.enemy.crowns) {
            this._finishMatch(
              this.sides.player.crowns > this.sides.enemy.crowns ? 'player' : 'enemy',
              'Crown Victory'
            );
          } else {
            this.phase = 'overtime';
            this.timeLeft = this.otDuration;
            this._addBanner('SUDDEN DEATH', 'NEXT CROWN WINS', 'danger');
            playSfx('playOvertime');
          }
        } else if (this.phase === 'overtime') {
          // Enter Tiebreaker
          this.phase = 'tiebreaker';
          this._addBanner('TIEBREAKER', 'LOWEST TOWER FALLS', 'danger');
          playSfx('playOvertime');
        }
      }
    }

    _finishMatch(winner, reason) {
      if (this.phase === 'ended') return;
      this.phase = 'ended';
      this.winner = winner;
      this.endReason = reason || '';
      playSfx('playMatchEnd', winner === 'player' ? 'win' : winner === 'enemy' ? 'loss' : 'draw');
    }

    _damageTower(tower, amount, attackerTeam, opts) {
      if (!tower.alive) return;
      const o = opts || {};
      if (amount > 0) {
        tower.hp = Math.max(0, tower.hp - amount);
        tower.hitFlash = 0.14;
        if (attackerTeam === 'player') this.stats.playerDamageDealt += amount;
        else if (attackerTeam === 'enemy') this.stats.enemyDamageDealt += amount;

        // Wake sleeping King Tower on any hit
        if (tower.kind === 'king' && !tower.awake) {
          tower.awake = true;
          this._emitEvent('tower_wake', tower.team, tower.x, tower.y, { radius: tower.radius * 1.6 });
          playSfx('playTowerWake');
        }
      }

      if (o.stunDuration > 0) {
        tower.stunTimer = Math.max(tower.stunTimer, o.stunDuration);
      }
      if (o.freezeDuration > 0) {
        tower.frozenTimer = Math.max(tower.frozenTimer, o.freezeDuration);
      }
      if (o.slowDuration > 0) {
        tower.slowTimer = Math.max(tower.slowTimer, o.slowDuration);
        tower.slowFactor = Math.min(tower.slowFactor || 1, o.slowFactor || 0.65);
      }

      if (tower.hp <= 0) {
        this._destroyTower(tower);
      }
    }

    _destroyTower(tower) {
      if (!tower.alive) return;
      tower.alive = false;
      tower.hp = 0;

      const scoringTeam = tower.team === 'enemy' ? 'player' : 'enemy';
      if (tower.kind === 'king') {
        this.sides[scoringTeam].crowns = 3;
      } else {
        this.sides[scoringTeam].crowns = Math.min(3, this.sides[scoringTeam].crowns + 1);
        // Wake owning side's King Tower when a wing tower falls
        const king = this.getTower(tower.team, 'king');
        if (king && !king.awake) {
          king.awake = true;
          this._emitEvent('tower_wake', king.team, king.x, king.y, { radius: king.radius * 1.6 });
          playSfx('playTowerWake');
        }
      }

      // Architectural rubble scatter + shockwave
      this.shake = Math.max(this.shake, tower.kind === 'king' ? 14 : 9);
      this.hitstop = tower.kind === 'king' ? 0.08 : 0.045;
      playSfx('playTowerFall', tower.team === 'player');

      this._emitEvent('tower_fall', tower.team, tower.x, tower.y, {
        radius: tower.radius * 2.4,
        cardId: 'tower',
        heavy: true,
      });

      this.effects.push({
        kind: 'tower_collapse',
        team: tower.team,
        x: tower.x,
        y: tower.y,
        radius: tower.radius * 2.4,
        age: 0,
        dur: 0.75,
      });

      const pieces = tower.kind === 'king' ? 18 : 12;
      for (let i = 0; i < pieces; i++) {
        const ang = (i / pieces) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const rad = 0.25 + Math.random() * tower.radius * 1.15;
        this.rubble.push({
          x: tower.x + Math.cos(ang) * rad,
          y: tower.y + Math.sin(ang) * rad,
          w: 0.25 + Math.random() * 0.32,
          h: 0.2 + Math.random() * 0.26,
          rot: Math.random() * Math.PI,
          team: tower.team,
        });
      }

      if (tower.kind === 'king') {
        this._finishMatch(scoringTeam, 'Three-Crown Victory');
        return;
      }

      if (this.phase === 'overtime') {
        this._finishMatch(scoringTeam, 'Sudden Death');
        return;
      }

      this._addBanner(
        scoringTeam === 'player' ? 'TOWER CAPTURED' : 'TOWER LOST',
        scoringTeam === 'player' ? 'POCKET OPEN' : 'DEFEND KING',
        scoringTeam === 'player' ? 'accent' : 'danger'
      );
    }

    _damageUnit(unit, amount, attackerTeam, knockDirX, knockDirY, knockDist, stunDur, extraOpts) {
      if (!unit.alive) return;
      // Bandit is invincible during dash; Hidden Tesla is immune underground; kamikaze spirits finish their jump
      if (unit.dashing || unit.hidden || (unit.leaping && unit.kamikazeLeap)) return;

      const opts = extraOpts || {};
      const dmg = Math.max(0, amount || 0);

      if (dmg > 0) {
        unit.hitFlash = 0.12;
        if (attackerTeam === 'player') this.stats.playerDamageDealt += dmg;
        else if (attackerTeam === 'enemy') this.stats.enemyDamageDealt += dmg;

        // Shields absorb damage first; excess overkill from a single hit is completely absorbed!
        if (unit.shield > 0) {
          unit.shield = Math.max(0, unit.shield - dmg);
          if (unit.shield <= 0) {
            this._emitEvent('shield_break', unit.team, unit.x, unit.y, {
              z: unit.z + 0.6,
              radius: unit.radius * 1.5,
              color: '#5ec8ff',
              cardId: unit.cardId,
            });
            this.effects.push({
              kind: 'poof',
              team: unit.team,
              x: unit.x,
              y: unit.y,
              z: unit.z + 0.4,
              radius: unit.radius * 1.3,
              age: 0,
              dur: 0.28,
            });
          }
        } else {
          unit.hp -= dmg;
        }
      }

      if (stunDur && stunDur > 0) {
        unit.stunTimer = Math.max(unit.stunTimer, stunDur);
        unit.charging = false;
        unit.moveDist = 0;
        unit.beamTime = 0;
        unit.beamTier = 0;
        if (unit.card.isSparky) {
          unit.sparkyCharge = 0;
        }
      }

      if (opts.freezeDuration && opts.freezeDuration > 0) {
        unit.frozenTimer = Math.max(unit.frozenTimer, opts.freezeDuration);
        unit.charging = false;
        unit.moveDist = 0;
        unit.beamTime = 0;
        unit.beamTier = 0;
      }

      if (opts.slowDuration && opts.slowDuration > 0) {
        unit.slowTimer = Math.max(unit.slowTimer, opts.slowDuration);
        unit.slowFactor = Math.min(unit.slowFactor || 1, opts.slowFactor || 0.65);
      }

      if (knockDist && knockDist > 0 && !unit.isBuilding && !unit.leaping && !unit.jumping) {
        const isHeavy = Boolean(unit.card.heavy);
        let massMult = 1.0;
        if (opts.forceKnockback) {
          // The Log nudges even heavy units!
          massMult = isHeavy ? 0.55 : 1.0;
        } else if (isHeavy) {
          massMult = unit.cardId === 'grand_chang' ? 0.35 : 0;
        }
        if (massMult > 0) {
          unit.x = clamp(unit.x + knockDirX * knockDist * massMult, 0.7, D.GRID_COLS - 0.7);
          unit.y = clamp(unit.y + knockDirY * knockDist * massMult, 0.7, D.GRID_ROWS - 0.7);
        }
      }

      if (unit.hp <= 0) {
        this._onUnitDeath(unit);
      }
    }

    _onUnitDeath(unit) {
      if (unit.deathHandled) return;
      unit.deathHandled = true;
      unit.alive = false;
      unit.hp = 0;

      const card = unit.card;
      this.effects.push({
        kind: 'poof',
        team: unit.team,
        x: unit.x,
        y: unit.y,
        z: unit.z,
        radius: unit.radius * 1.4,
        age: 0,
        dur: 0.32,
      });

      this._emitEvent('death', unit.team, unit.x, unit.y, {
        z: unit.z,
        radius: unit.radius * 1.4,
        cardId: unit.cardId,
      });

      // Death splash damage (Golem, Golemite)
      if (card.deathDamage > 0) {
        const r = card.deathRadius || 2.2;
        this._applyAreaDamage(unit.team, unit.x, unit.y, r, card.deathDamage, 'both', 0.9, 0, 1.0);
        this.effects.push({
          kind: 'splash_blast',
          team: unit.team,
          x: unit.x,
          y: unit.y,
          radius: r,
          age: 0,
          dur: 0.38,
        });
        this._emitEvent('explosion', unit.team, unit.x, unit.y, {
          radius: r,
          cardId: 'golem_death',
          heavy: card.id === 'golem',
        });
        this.shake = Math.max(this.shake, card.id === 'golem' ? 5.0 : 2.5);
        playSfx('playHit', true);
      }

      // Death ticking bomb (Giant Skeleton, Sky Balloon)
      if (card.deathBomb) {
        this.bombs.push({
          id: this.nextEntityId++,
          team: unit.team,
          cardId: card.id,
          x: unit.x,
          y: unit.y,
          radius: card.deathBomb.radius,
          damage: card.deathBomb.damage,
          crownMult: typeof card.deathBomb.crownMult === 'number' ? card.deathBomb.crownMult : 0.8,
          age: 0,
          delay: card.deathBomb.delay,
        });
      }

      // Death split / spawn (Golem -> 2 Golemites, Lava Hound -> 4 Lava Pups, Tombstone -> 4 Skeletons)
      if (card.deathSpawn) {
        const subCard = D.CARD_MAP[card.deathSpawn.id];
        if (subCard) {
          const spawnDeploy = typeof subCard.deployTime === 'number' ? Math.min(subCard.deployTime, 0.45) : 0.4;
          this._spawnFromCard(unit.team, subCard, unit.x, unit.y, card.deathSpawn.count, spawnDeploy);
        }
      }
    }

    _updateZones(dt) {
      for (let i = this.zones.length - 1; i >= 0; i--) {
        const z = this.zones[i];
        z.age += dt;

        if (z.kind === 'poison') {
          // Continuous slow while inside toxic cloud
          for (let j = 0; j < this.units.length; j++) {
            const u = this.units[j];
            if (!u.alive || u.team === z.team || u.deployTimer > 0 || u.hidden) continue;
            if (dist(z.x, z.y, u.x, u.y) <= z.radius + u.radius) {
              u.slowTimer = Math.max(u.slowTimer, 0.3);
              u.slowFactor = Math.min(u.slowFactor || 1, z.slowFactor || 0.8);
            }
          }
          for (let j = 0; j < this.towers.length; j++) {
            const t = this.towers[j];
            if (!t.alive || t.team === z.team) continue;
            if (dist(z.x, z.y, t.x, t.y) <= z.radius + t.radius) {
              t.slowTimer = Math.max(t.slowTimer, 0.3);
              t.slowFactor = Math.min(t.slowFactor || 1, z.slowFactor || 0.8);
            }
          }

          // Periodic poison DoT ticks every 0.5s
          z.tickAccum += dt;
          if (z.tickAccum >= 0.5) {
            z.tickAccum -= 0.5;
            const tickDmg = z.dps * 0.5;
            this._applyAreaDamage(z.team, z.x, z.y, z.radius, tickDmg, 'both', 0, 0, z.crownMult);
            this._emitEvent('poison', z.team, z.x, z.y, { radius: z.radius, cardId: 'poison' });
          }
        } else if (z.kind === 'rage') {
          // Continuous haste buff to friendly units & towers inside aura
          for (let j = 0; j < this.units.length; j++) {
            const u = this.units[j];
            if (!u.alive || u.team !== z.team) continue;
            if (dist(z.x, z.y, u.x, u.y) <= z.radius + u.radius) {
              u.rageTimer = Math.max(u.rageTimer, 0.35);
              u.rageBoost = Math.max(u.rageBoost || 1, z.rageBoost || 1.35);
            }
          }
          for (let j = 0; j < this.towers.length; j++) {
            const t = this.towers[j];
            if (!t.alive || t.team !== z.team) continue;
            if (dist(z.x, z.y, t.x, t.y) <= z.radius + t.radius) {
              t.rageTimer = Math.max(t.rageTimer, 0.35);
              t.rageBoost = Math.max(t.rageBoost || 1, z.rageBoost || 1.35);
            }
          }
        }

        if (z.age >= z.duration) {
          this.zones.splice(i, 1);
        }
      }
    }

    _updateBombs(dt) {
      for (let i = this.bombs.length - 1; i >= 0; i--) {
        const b = this.bombs[i];
        b.age += dt;
        if (b.age >= b.delay) {
          this._applyAreaDamage(b.team, b.x, b.y, b.radius, b.damage, 'both', 1.45, 0, b.crownMult);
          this.effects.push({
            kind: 'fireball_blast',
            team: b.team,
            x: b.x,
            y: b.y,
            radius: b.radius,
            age: 0,
            dur: 0.56,
          });
          this._emitEvent('explosion', b.team, b.x, b.y, {
            radius: b.radius,
            cardId: 'bomb',
            heavy: true,
          });
          this.shake = Math.max(this.shake, 8.5);
          playSfx('playFireball');
          this.bombs.splice(i, 1);
        }
      }
    }

    _updateWaves(dt) {
      for (let i = this.waves.length - 1; i >= 0; i--) {
        const w = this.waves[i];
        const step = w.speed * dt;
        w.x += w.vx * step;
        w.y += w.vy * step;
        w.distTraveled += step;

        const isLog = w.kind === 'the_log';

        // Hit each living ground enemy unit strictly once
        for (let j = 0; j < this.units.length; j++) {
          const u = this.units[j];
          if (!u.alive || u.team === w.team || u.deployTimer > 0 || u.hidden || u.card.flying) continue;
          const key = 'u:' + u.id;
          if (w.hitIds[key]) continue;

          const hit = isLog
            ? (Math.abs(u.x - w.x) <= w.radius + u.radius * 0.6 && Math.abs(u.y - w.y) <= 0.85 + u.radius)
            : (dist(w.x, w.y, u.x, u.y) <= w.radius + u.radius);

          if (hit) {
            w.hitIds[key] = true;
            this._damageUnit(u, w.damage, w.team, w.vx, w.vy, w.knockback, 0, {
              forceKnockback: isLog,
            });
            this._emitEvent('hit', w.team, u.x, u.y, {
              z: 0.4,
              color: isLog ? '#d98a4a' : '#8e97a8',
              heavy: true,
            });
          }
        }

        // Hit enemy towers strictly once
        for (let j = 0; j < this.towers.length; j++) {
          const t = this.towers[j];
          if (!t.alive || t.team === w.team) continue;
          const key = 't:' + t.id;
          if (w.hitIds[key]) continue;

          const hit = isLog
            ? (Math.abs(t.x - w.x) <= w.radius + t.radius * 0.7 && Math.abs(t.y - w.y) <= 0.9 + t.radius)
            : (dist(w.x, w.y, t.x, t.y) <= w.radius + t.radius);

          if (hit) {
            w.hitIds[key] = true;
            this._damageTower(t, Math.round(w.damage * w.crownMult), w.team);
          }
        }

        // Trail event periodically for The Log
        w.trailAccum = (w.trailAccum || 0) + dt;
        if (w.trailAccum >= 0.24) {
          w.trailAccum = 0;
          this._emitEvent('charge', w.team, w.x, w.y, {
            yaw: w.angle,
            color: isLog ? '#c8834b' : '#8894a8',
            cardId: w.kind,
          });
        }

        if (
          w.distTraveled >= w.maxDist ||
          w.x < 0.35 || w.x > D.GRID_COLS - 0.35 ||
          w.y < 0.35 || w.y > D.GRID_ROWS - 0.35
        ) {
          this.effects.push({
            kind: 'poof',
            team: w.team,
            x: w.x,
            y: w.y,
            z: 0.2,
            radius: w.radius * 0.9,
            age: 0,
            dur: 0.3,
          });
          this.waves.splice(i, 1);
        }
      }
    }

    _updateTowers(dt) {
      for (let i = 0; i < this.towers.length; i++) {
        const t = this.towers[i];
        if (!t.alive) continue;
        if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
        if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 5);
        if (t.awake && t.wakeAnim < 1) {
          t.wakeAnim = Math.min(1, t.wakeAnim + dt * 2.4);
        }

        // Decay tower status effects
        if (t.slowTimer > 0) {
          t.slowTimer = Math.max(0, t.slowTimer - dt);
          if (t.slowTimer <= 0) t.slowFactor = 1;
        }
        if (t.rageTimer > 0) {
          t.rageTimer = Math.max(0, t.rageTimer - dt);
          if (t.rageTimer <= 0) t.rageBoost = 1;
        }
        if (t.frozenTimer > 0) {
          t.frozenTimer = Math.max(0, t.frozenTimer - dt);
          continue;
        }

        if (!t.awake) continue;
        if (t.stunTimer > 0) {
          t.stunTimer = Math.max(0, t.stunTimer - dt);
          continue;
        }

        const effRate = (t.slowTimer > 0 ? t.slowFactor : 1) * (t.rageTimer > 0 ? t.rageBoost : 1);
        if (t.attackCd > 0) {
          t.attackCd -= dt * effRate;
          continue;
        }

        // Find closest living enemy unit within range (skipping hidden Teslas)
        let best = null;
        let bestD = Infinity;
        for (let j = 0; j < this.units.length; j++) {
          const u = this.units[j];
          if (!u.alive || u.team === t.team || u.deployTimer > 0 || u.hidden) continue;
          const d = dist(t.x, t.y, u.x, u.y) - u.radius;
          if (d <= t.range && d < bestD) {
            bestD = d;
            best = u;
          }
        }

        if (best) {
          t.aimAngle = Math.atan2(best.y - t.y, best.x - t.x);
          t.attackCd = t.hitSpeed;
          t.recoil = 1;
          this.projectiles.push({
            id: this.nextEntityId++,
            team: t.team,
            style: t.kind === 'king' ? 'shell' : 'arrow',
            x: t.x + Math.cos(t.aimAngle) * 0.5,
            y: t.y + Math.sin(t.aimAngle) * 0.5,
            z: t.kind === 'king' ? 1.8 : 1.4,
            tx: best.x,
            ty: best.y,
            targetType: 'unit',
            targetId: best.id,
            speed: t.kind === 'king' ? 15.5 : 16.5,
            damage: t.damage,
            splashRadius: 0,
            targets: 'both',
          });
          if (t.kind === 'king') playSfx('playCannon');
          else playSfx('playArrow');
        }
      }
    }

    _findEntityById(type, id) {
      if (type === 'tower') {
        for (let i = 0; i < this.towers.length; i++) {
          if (this.towers[i].id === id && this.towers[i].alive) return this.towers[i];
        }
        return null;
      }
      for (let i = 0; i < this.units.length; i++) {
        if (this.units[i].id === id && this.units[i].alive) return this.units[i];
      }
      return null;
    }

    _canUnitTarget(unit, other) {
      if (!other || !other.alive || other.team === unit.team) return false;
      const mode = unit.card.targets;
      if (other.kind) {
        // Tower
        return true;
      }
      if (other.deployTimer > 0 || other.hidden) return false;
      if (mode === 'buildings') return Boolean(other.isBuilding);
      if (mode === 'ground') return !other.card.flying;
      return true; // 'both'
    }

    _selectTarget(unit) {
      let best = null;
      let bestDist = Infinity;
      const minR = unit.card.minRange || 0;

      // Scan units & buildings inside sight (respecting Mortar minRange blind spot)
      for (let i = 0; i < this.units.length; i++) {
        const o = this.units[i];
        if (!this._canUnitTarget(unit, o)) continue;
        const d = dist(unit.x, unit.y, o.x, o.y) - o.radius - unit.radius;
        if (minR > 0 && d < minR) continue;
        if (d <= unit.card.sight && d < bestDist) {
          bestDist = d;
          best = { type: 'unit', ref: o, dist: d };
        }
      }

      // Scan enemy towers inside sight
      for (let i = 0; i < this.towers.length; i++) {
        const t = this.towers[i];
        if (!t.alive || t.team === unit.team) continue;
        const d = dist(unit.x, unit.y, t.x, t.y) - t.radius - unit.radius;
        if (minR > 0 && d < minR) continue;
        if (d <= unit.card.sight && d < bestDist) {
          bestDist = d;
          best = { type: 'tower', ref: t, dist: d };
        }
      }

      return best;
    }

    _selectMultipleTargets(unit, maxCount, primary) {
      const candidates = [];
      const effRange = unit.card.range;

      for (let i = 0; i < this.units.length; i++) {
        const o = this.units[i];
        if (!this._canUnitTarget(unit, o)) continue;
        const d = dist(unit.x, unit.y, o.x, o.y) - o.radius - unit.radius;
        if (d <= effRange) {
          candidates.push({ type: 'unit', ref: o, dist: d });
        }
      }
      for (let i = 0; i < this.towers.length; i++) {
        const t = this.towers[i];
        if (!t.alive || t.team === unit.team) continue;
        const d = dist(unit.x, unit.y, t.x, t.y) - t.radius - unit.radius;
        if (d <= effRange) {
          candidates.push({ type: 'tower', ref: t, dist: d });
        }
      }

      candidates.sort((a, b) => a.dist - b.dist);
      if (candidates.length === 0 && primary) return [primary];
      return candidates.slice(0, maxCount);
    }

    _marchGoalForUnit(unit) {
      const opp = unit.team === 'player' ? 'enemy' : 'player';
      const lane = unit.x < 9.0 ? 'left' : 'right';
      const laneWing = this.getTower(opp, 'wing', lane);
      const oppKing = this.getTower(opp, 'king');
      const otherWing = this.getTower(opp, 'wing', lane === 'left' ? 'right' : 'left');
      const destTower = (laneWing && laneWing.alive)
        ? laneWing
        : (oppKing && oppKing.alive)
          ? oppKing
          : otherWing;

      if (!destTower) return { x: 9.0, y: opp === 'enemy' ? 3.0 : 29.0 };

      // Flying units & river jumpers head straight for the tower
      if (unit.card.flying || unit.card.canJumpRiver) {
        return { x: destTower.x, y: destTower.y };
      }

      // Ground units need to cross a bridge if they are still on their own bank
      const needsCross =
        (unit.team === 'player' && unit.y > D.RIVER_TOP + 0.1 && destTower.y < D.RIVER_TOP) ||
        (unit.team === 'enemy' && unit.y < D.RIVER_BOTTOM - 0.1 && destTower.y > D.RIVER_BOTTOM);

      if (needsCross) {
        const bx = Math.abs(unit.x - D.LEFT_BRIDGE_X) <= Math.abs(unit.x - D.RIGHT_BRIDGE_X)
          ? D.LEFT_BRIDGE_X
          : D.RIGHT_BRIDGE_X;
        const onBridgeX = Math.abs(unit.x - bx) < 0.95;
        if (!onBridgeX) {
          const entryY = unit.team === 'player' ? D.RIVER_BOTTOM + 0.35 : D.RIVER_TOP - 0.35;
          return { x: bx, y: entryY };
        }
        const exitY = unit.team === 'player' ? D.RIVER_TOP - 0.45 : D.RIVER_BOTTOM + 0.45;
        return { x: bx, y: exitY };
      }

      return { x: destTower.x, y: destTower.y };
    }

    _triggerSpawnEffect(u) {
      const card = u.card;
      u.spawnDone = true;
      u.spawnSquash = 1.0;

      if (!(card.spawnDamage > 0)) return;

      const r = card.spawnRadius || 2.2;
      const mode = card.id === 'mega_knight' ? 'ground' : 'both';
      const knock = card.id === 'mega_knight' ? 1.1 : 0;
      const stun = card.spawnStun || 0;
      const extra = card.slowDuration
        ? { slowDuration: card.slowDuration, slowFactor: card.slowFactor || 0.65 }
        : null;

      this._applyAreaDamage(u.team, u.x, u.y, r, card.spawnDamage, mode, knock, stun, 1.0, extra);

      if (card.id === 'mega_knight') {
        this.effects.push({
          kind: 'charge_cleave',
          team: u.team,
          x: u.x,
          y: u.y,
          angle: u.facing,
          radius: r,
          age: 0,
          dur: 0.42,
        });
        this._emitEvent('explosion', u.team, u.x, u.y, {
          radius: r,
          cardId: 'mega_slam',
          heavy: true,
        });
        this.shake = Math.max(this.shake, 6.5);
        playSfx('playChargeImpact');
      } else if (card.id === 'electro_wizard') {
        this.effects.push({
          kind: 'splash_blast',
          team: u.team,
          x: u.x,
          y: u.y,
          radius: r,
          age: 0,
          dur: 0.35,
        });
        this._emitEvent('electric', u.team, u.x, u.y, {
          radius: r,
          cardId: 'electro_wizard',
          heavy: true,
        });
        playSfx('playInkStamp');
      } else if (card.id === 'ice_wizard') {
        this.effects.push({
          kind: 'splash_blast',
          team: u.team,
          x: u.x,
          y: u.y,
          radius: r,
          age: 0,
          dur: 0.35,
        });
        this._emitEvent('frost', u.team, u.x, u.y, {
          radius: r,
          cardId: 'ice_wizard',
        });
        playSfx('playHit', false);
      }
    }

    _updateUnits(dt) {
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (!u.alive) continue;

        const card = u.card;

        if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
        if (u.swingAnim > 0) u.swingAnim = Math.max(0, u.swingAnim - dt * 2.6);
        if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 4.2);
        if (u.dashCd > 0) u.dashCd = Math.max(0, u.dashCd - dt);
        if (u.spawnSquash > 0) {
          u.spawnSquash *= Math.exp(-dt * 6.5);
          if (u.spawnSquash < 0.005) u.spawnSquash = 0;
        }

        // Decay slow & rage timers
        if (u.slowTimer > 0) {
          u.slowTimer = Math.max(0, u.slowTimer - dt);
          if (u.slowTimer <= 0) u.slowFactor = 1;
        }
        if (u.rageTimer > 0) {
          u.rageTimer = Math.max(0, u.rageTimer - dt);
          if (u.rageTimer <= 0) u.rageBoost = 1;
        }

        const effRate = (u.slowTimer > 0 ? u.slowFactor : 1) * (u.rageTimer > 0 ? u.rageBoost : 1);

        if (card.flying && !(u.frozenTimer > 0)) {
          u.wingPhase += dt * 10.5 * effRate;
        }

        // Deploy clock
        if (u.deployTimer > 0) {
          u.deployTimer = Math.max(0, u.deployTimer - dt);
          u.moveBlend += (0 - u.moveBlend) * Math.min(1, dt * 10);
          if (u.deployTimer <= 0 && !u.spawnDone) {
            this._triggerSpawnEffect(u);
          }
          continue;
        } else if (!u.spawnDone) {
          this._triggerSpawnEffect(u);
        }

        // Building lifetime decay (always ticks even if hidden/frozen)
        if (u.isBuilding && u.maxLifetime > 0) {
          u.lifetime -= dt;
          u.hp -= (u.maxHp / u.maxLifetime) * dt;
          if (u.hp <= 0 || u.lifetime <= 0) {
            this._onUnitDeath(u);
            continue;
          }
        }

        // Freeze lock (freezes movement, attacks, spawners, Sparky charge & animation)
        if (u.frozenTimer > 0) {
          u.frozenTimer = Math.max(0, u.frozenTimer - dt);
          u.beamTargetId = null;
          u.beamTime = 0;
          u.beamTier = 0;
          u.moveBlend += (0 - u.moveBlend) * Math.min(1, dt * 12);
          continue;
        }

        // Stun lock
        if (u.stunTimer > 0) {
          u.stunTimer = Math.max(0, u.stunTimer - dt);
          u.beamTargetId = null;
          u.beamTime = 0;
          u.beamTier = 0;
          if (card.isSparky) u.sparkyCharge = 0;
          u.moveBlend += (0 - u.moveBlend) * Math.min(1, dt * 12);
          continue;
        }

        // Sparky continuous charge (while walking or standing)
        if (card.isSparky && u.sparkyCharge < 1) {
          u.sparkyCharge = Math.min(1, u.sparkyCharge + (dt * effRate) / card.hitSpeed);
        }

        // Periodic Spawners (Shadow Witch, Tombstone)
        if (card.spawner) {
          u.spawnTimer -= dt * effRate;
          if (u.spawnTimer <= 0) {
            u.spawnTimer = card.spawner.interval;
            const subCard = D.CARD_MAP[card.spawner.id];
            if (subCard) {
              const fwdY = u.team === 'player' ? -1.0 : 1.0;
              this._spawnFromCard(u.team, subCard, u.x, clamp(u.y + fwdY, 0.8, D.GRID_ROWS - 0.8), card.spawner.count, 0.45);
            }
          }
        }

        // Mega Knight or Kamikaze Spirit leap arc
        if (u.leaping) {
          u.leapProgress += dt / (u.leapDur || 0.55);
          const p = Math.min(1, u.leapProgress);
          if (u.kamikazeLeap && u.leapTargetId != null) {
            const liveTarget = this._findEntityById(u.leapTargetType, u.leapTargetId);
            if (liveTarget) {
              u.leapEndX = liveTarget.x;
              u.leapEndY = liveTarget.y;
            }
          }
          u.x = clamp(u.leapStartX + (u.leapEndX - u.leapStartX) * p, 0.65, D.GRID_COLS - 0.65);
          u.y = clamp(u.leapStartY + (u.leapEndY - u.leapStartY) * p, 0.65, D.GRID_ROWS - 0.65);
          u.z = Math.sin(p * Math.PI) * (u.kamikazeLeap ? 1.35 : 2.6);
          u.moveBlend += (0 - u.moveBlend) * Math.min(1, dt * 10);

          if (p >= 1) {
            u.leaping = false;
            u.z = 0;
            if (u.kamikazeLeap) {
              const r = card.splashRadius || 1.85;
              const extra = card.freezeDuration ? { freezeDuration: card.freezeDuration } : null;
              this._applyAreaDamage(u.team, u.x, u.y, r, card.damage, 'both', 0.4, 0, 1.0, extra);
              this.effects.push({
                kind: 'splash_blast',
                team: u.team,
                x: u.x,
                y: u.y,
                radius: r,
                age: 0,
                dur: 0.34,
              });
              if (card.freezeDuration) {
                this._emitEvent('frost', u.team, u.x, u.y, { radius: r, cardId: card.id });
              } else {
                this._emitEvent('explosion', u.team, u.x, u.y, { radius: r, cardId: 'fire_spirit' });
              }
              playSfx('playHit', true);
              u.deathHandled = true;
              u.alive = false;
              u.hp = 0;
            } else {
              // Mega Knight landing slam!
              u.spawnSquash = 1.0;
              u.swingAnim = 1.0;
              u.attackCd = card.hitSpeed * 0.75;
              const r = card.spawnRadius || 2.3;
              const dmg = card.damage * (card.leapMult || 2.0);
              this._applyAreaDamage(u.team, u.x, u.y, r, dmg, 'ground', 1.15, 0, 1.0);
              this.effects.push({
                kind: 'charge_cleave',
                team: u.team,
                x: u.x,
                y: u.y,
                angle: u.facing,
                radius: r,
                age: 0,
                dur: 0.42,
              });
              this._emitEvent('explosion', u.team, u.x, u.y, {
                radius: r,
                cardId: 'mega_slam',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 7.0);
              this.hitstop = 0.035;
              playSfx('playChargeImpact');
            }
          }
          continue;
        }

        // Bandit invincible dash
        if (u.dashing) {
          u.dashProgress += dt / (u.dashDur || 0.34);
          const p = Math.min(1, u.dashProgress);
          const liveTarget = this._findEntityById(u.dashTargetType, u.dashTargetId);
          if (liveTarget) {
            const ang = Math.atan2(u.dashStartY - liveTarget.y, u.dashStartX - liveTarget.x);
            const stopDist = (liveTarget.radius || 0.5) + u.radius * 0.9;
            u.dashEndX = liveTarget.x + Math.cos(ang) * stopDist;
            u.dashEndY = liveTarget.y + Math.sin(ang) * stopDist;
          }
          u.x = clamp(u.dashStartX + (u.dashEndX - u.dashStartX) * p, 0.65, D.GRID_COLS - 0.65);
          u.y = clamp(u.dashStartY + (u.dashEndY - u.dashStartY) * p, 0.65, D.GRID_ROWS - 0.65);
          u.z = Math.sin(p * Math.PI) * 0.35;
          u.moveBlend = 1;

          if (p >= 1) {
            u.dashing = false;
            u.z = 0;
            u.dashCd = 1.15;
            u.swingAnim = 1.0;
            u.attackCd = card.hitSpeed;
            if (liveTarget && liveTarget.alive) {
              const dashDmg = card.damage * (card.dashMult || 2.0);
              if (u.dashTargetType === 'tower') {
                this._damageTower(liveTarget, dashDmg, u.team);
              } else {
                this._damageUnit(liveTarget, dashDmg, u.team);
              }
              this.effects.push({
                kind: 'charge_cleave',
                team: u.team,
                x: liveTarget.x,
                y: liveTarget.y,
                angle: u.facing,
                radius: 1.35,
                age: 0,
                dur: 0.28,
              });
              this._emitEvent('charge', u.team, liveTarget.x, liveTarget.y, {
                yaw: u.facing,
                color: '#34d399',
                cardId: 'bandit',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 3.8);
              playSfx('playChargeImpact');
            }
          }
          continue;
        }

        // River jump arc for Bridge Runner
        if (u.jumping) {
          u.jumpProgress += dt / 0.38;
          const p = Math.min(1, u.jumpProgress);
          u.y = u.jumpStartY + (u.jumpEndY - u.jumpStartY) * p;
          u.z = Math.sin(p * Math.PI) * 1.45;
          if (p >= 1) {
            u.jumping = false;
            u.z = 0;
            u.spawnSquash = 0.65;
          }
          continue;
        }

        if (u.attackCd > 0) u.attackCd -= dt * effRate;

        // Pure spawner buildings (Tombstone) do not attack
        if (card.attackType === 'none') {
          u.moveBlend = 0;
          continue;
        }

        // Acquire or validate target
        const target = this._selectTarget(u);
        const effRange = card.range;

        // Hidden Tesla submerges when no target is in attack range
        if (card.hidesWhenIdle) {
          u.hidden = !(target && target.dist <= effRange);
        }

        // Mega Knight leap check
        if (card.leapMin && target && target.dist >= card.leapMin && target.dist <= card.leapMax) {
          // Ensure ground leap doesn't land in the river
          const ty = target.ref.y;
          if (!(ty > D.RIVER_TOP && ty < D.RIVER_BOTTOM)) {
            u.leaping = true;
            u.kamikazeLeap = false;
            u.leapProgress = 0;
            u.leapDur = 0.56;
            u.leapStartX = u.x;
            u.leapStartY = u.y;
            u.leapEndX = target.ref.x;
            u.leapEndY = target.ref.y;
            u.facing = Math.atan2(target.ref.y - u.y, target.ref.x - u.x);
            this._emitEvent('charge', u.team, u.x, u.y, {
              yaw: u.facing,
              color: '#f59e0b',
              cardId: 'mega_knight',
            });
            continue;
          }
        }

        // Bandit invincible dash check
        if (card.dashMin && u.dashCd <= 0 && target && target.dist >= card.dashMin && target.dist <= card.dashMax) {
          u.dashing = true;
          u.dashProgress = 0;
          u.dashDur = 0.34;
          u.dashStartX = u.x;
          u.dashStartY = u.y;
          u.dashEndX = target.ref.x;
          u.dashEndY = target.ref.y;
          u.dashTargetId = target.ref.id;
          u.dashTargetType = target.type;
          u.facing = Math.atan2(target.ref.y - u.y, target.ref.x - u.x);
          this._emitEvent('charge', u.team, u.x, u.y, {
            yaw: u.facing,
            color: '#34d399',
            cardId: 'bandit',
          });
          continue;
        }

        if (target && target.dist <= effRange) {
          // Stop and attack!
          const ref = target.ref;
          u.facing = Math.atan2(ref.y - u.y, ref.x - u.x);
          u.moveBlend += (0 - u.moveBlend) * Math.min(1, dt * 11);

          if (card.kamikaze) {
            // Launch kamikaze spirit leap!
            u.leaping = true;
            u.kamikazeLeap = true;
            u.leapProgress = 0;
            u.leapDur = 0.25;
            u.leapStartX = u.x;
            u.leapStartY = u.y;
            u.leapEndX = ref.x;
            u.leapEndY = ref.y;
            u.leapTargetId = ref.id;
            u.leapTargetType = target.type;
            continue;
          }

          if (card.attackType === 'beam') {
            this._handleBeamAttack(u, target, dt * effRate);
          } else if (card.isSparky) {
            if (u.sparkyCharge >= 1 && u.attackCd <= 0) {
              u.sparkyCharge = 0;
              this._performAttack(u, target);
              u.attackCd = 0.25;
            }
          } else if (u.attackCd <= 0) {
            this._performAttack(u, target);
          }
          continue;
        }

        // Reset beam if out of range
        if (card.attackType === 'beam') {
          u.beamTargetId = null;
          u.beamTime = 0;
          u.beamTier = 0;
        }

        // Buildings don't move
        if (u.isBuilding || card.speed <= 0) {
          u.moveBlend = 0;
          continue;
        }

        // Move toward target if within sight, else march toward lane tower/bridge
        let goalX, goalY;
        if (target) {
          const crossWater =
            !card.flying &&
            !card.canJumpRiver &&
            ((u.y > D.RIVER_BOTTOM && target.ref.y < D.RIVER_TOP) ||
             (u.y < D.RIVER_TOP && target.ref.y > D.RIVER_BOTTOM));
          if (crossWater) {
            const g = this._marchGoalForUnit(u);
            goalX = g.x;
            goalY = g.y;
          } else {
            goalX = target.ref.x;
            goalY = target.ref.y;
          }
        } else {
          const g = this._marchGoalForUnit(u);
          goalX = g.x;
          goalY = g.y;
        }

        const dx = goalX - u.x;
        const dy = goalY - u.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.01) {
          const vx = dx / len;
          const vy = dy / len;
          u.facing = Math.atan2(vy, vx);

          // Charge speed boost (Grand Chang, Prince, Dark Prince)
          const baseSpd = u.charging ? card.speed * (card.chargeSpeedMult || 1.65) : card.speed;
          const spd = baseSpd * effRate;
          const stepLen = Math.min(len, spd * dt);
          let nx = u.x + vx * stepLen;
          let ny = u.y + vy * stepLen;

          // Bridge Runner river jump trigger
          if (card.canJumpRiver) {
            const headingAcross =
              (u.team === 'player' && u.y >= D.RIVER_BOTTOM - 0.1 && ny < D.RIVER_BOTTOM) ||
              (u.team === 'enemy' && u.y <= D.RIVER_TOP + 0.1 && ny > D.RIVER_TOP);
            const onBridge =
              Math.abs(u.x - D.LEFT_BRIDGE_X) <= D.BRIDGE_HALF_W ||
              Math.abs(u.x - D.RIGHT_BRIDGE_X) <= D.BRIDGE_HALF_W;
            if (headingAcross && !onBridge) {
              u.jumping = true;
              u.jumpProgress = 0;
              u.jumpStartY = u.y;
              u.jumpEndY = u.team === 'player' ? D.RIVER_TOP - 0.35 : D.RIVER_BOTTOM + 0.35;
              this._emitEvent('charge', u.team, u.x, u.y, {
                yaw: u.facing,
                color: '#facc15',
                cardId: 'runner',
              });
              continue;
            }
          }

          // Enforce river bank for regular ground units
          if (!card.flying && !card.canJumpRiver) {
            const inBridge =
              Math.abs(nx - D.LEFT_BRIDGE_X) <= D.BRIDGE_HALF_W - 0.15 ||
              Math.abs(nx - D.RIGHT_BRIDGE_X) <= D.BRIDGE_HALF_W - 0.15;
            if (!inBridge && ny > D.RIVER_TOP - 0.1 && ny < D.RIVER_BOTTOM + 0.1) {
              ny = u.y >= 16 ? D.RIVER_BOTTOM + 0.1 : D.RIVER_TOP - 0.1;
            }
          }

          const moved = dist(u.x, u.y, nx, ny);
          u.x = clamp(nx, 0.65, D.GRID_COLS - 0.65);
          u.y = clamp(ny, 0.65, D.GRID_ROWS - 0.65);
          u.wheelRot += moved * 2.8;
          u.walkPhase += moved * (
            u.cardId === 'skeletons' || u.cardId === 'goblin_gang' ? 8.5 :
            card.heavy ? 4.4 : 6.4
          );

          const moveTarget = moved > 0.001 ? 1 : 0;
          u.moveBlend += (moveTarget - u.moveBlend) * Math.min(1, dt * 10);

          if (card.chargeDist) {
            u.moveDist += moved;
            if (!u.charging && u.moveDist >= card.chargeDist) {
              u.charging = true;
            }
            if (u.charging) {
              u.chargeTrailTimer += dt;
              if (u.chargeTrailTimer >= 0.25) {
                u.chargeTrailTimer = 0;
                this._emitEvent('charge', u.team, u.x, u.y, {
                  yaw: u.facing,
                  color: card.signature ? '#f59e0b' : '#38bdf8',
                  cardId: u.cardId,
                });
              }
            }
          }
        } else {
          u.moveBlend += (0 - u.moveBlend) * Math.min(1, dt * 10);
        }
      }
    }

    _handleBeamAttack(u, target, dt) {
      const tid = target.type + ':' + target.ref.id;
      if (u.beamTargetId !== tid) {
        u.beamTargetId = tid;
        u.beamTime = 0;
      }
      u.beamTime += dt;
      u.beamTier = u.beamTime >= 3.8 ? 2 : u.beamTime >= 1.8 ? 1 : 0;

      if (u.attackCd <= 0) {
        u.attackCd = u.card.hitSpeed;
        const dps = u.beamTier === 2
          ? u.card.damageMax
          : u.beamTier === 1
            ? u.card.damageMid
            : u.card.damage;
        const dmg = dps * u.card.hitSpeed;
        if (target.type === 'tower') {
          this._damageTower(target.ref, dmg, u.team);
        } else {
          this._damageUnit(target.ref, dmg, u.team);
        }
      }
    }

    _performAttack(u, target) {
      const card = u.card;
      u.attackCd = card.hitSpeed;
      u.swingAnim = 1;
      u.recoil = 1;

      // Rolling boulder (Stone Bowler)
      if (card.attackType === 'boulder') {
        const vx = Math.cos(u.facing);
        const vy = Math.sin(u.facing);
        this.waves.push({
          id: this.nextEntityId++,
          kind: 'boulder',
          team: u.team,
          x: u.x + vx * (u.radius + 0.35),
          y: u.y + vy * (u.radius + 0.35),
          vx,
          vy,
          speed: 6.2,
          distTraveled: 0,
          maxDist: card.rollDistance || 7.5,
          radius: 1.1,
          width: 2.2,
          damage: card.damage,
          crownMult: 1.0,
          knockback: card.knockback || 1.25,
          hitIds: {},
          angle: u.facing,
          trailAccum: 0,
        });
        playSfx('playCannon');
        return;
      }

      if (card.attackType === 'ranged') {
        // Piercing Magic Archer bolt
        if (card.pierceRange) {
          const vx = Math.cos(u.facing);
          const vy = Math.sin(u.facing);
          const sx = u.x + vx * (u.radius * 0.7);
          const sy = u.y + vy * (u.radius * 0.7);
          this.projectiles.push({
            id: this.nextEntityId++,
            team: u.team,
            style: card.projStyle || 'magic_arrow',
            x: sx,
            y: sy,
            z: u.z + 0.65,
            tx: sx + vx * card.pierceRange,
            ty: sy + vy * card.pierceRange,
            vx,
            vy,
            angle: u.facing,
            pierce: true,
            distTraveled: 0,
            maxDist: card.pierceRange,
            hitIds: {},
            speed: card.projSpeed || 21,
            damage: card.damage,
            splashRadius: 0,
            targets: card.targets,
          });
          playSfx('playArrow');
          return;
        }

        // Split-target lightning (Electro Wizard)
        if (card.splitTargets && card.splitTargets > 1) {
          const targets = this._selectMultipleTargets(u, card.splitTargets, target);
          const perBoltDmg = targets.length === 1 ? card.damage * 2 : card.damage;
          for (let ti = 0; ti < targets.length; ti++) {
            const tObj = targets[ti];
            const ref = tObj.ref;
            this.projectiles.push({
              id: this.nextEntityId++,
              team: u.team,
              style: card.projStyle || 'lightning_bolt',
              x: u.x + Math.cos(u.facing) * (u.radius * 0.7),
              y: u.y + Math.sin(u.facing) * (u.radius * 0.7),
              z: u.z + 0.75,
              tx: ref.x,
              ty: ref.y,
              targetType: tObj.type,
              targetId: ref.id,
              speed: card.projSpeed || 36,
              damage: perBoltDmg,
              splashRadius: 0,
              stunDuration: card.stunDuration || 0,
              targets: card.targets,
            });
            this._emitEvent('electric', u.team, ref.x, ref.y, {
              z: 0.6,
              radius: 1.0,
              cardId: 'electro_wizard',
            });
          }
          playSfx('playArrow');
          return;
        }

        // Standard ranged projectile (including Ice Wizard, Sparky, Mortar, X-Bow, Tesla)
        const ref = target.ref;
        const sx = u.x + Math.cos(u.facing) * (u.radius * 0.7);
        const sy = u.y + Math.sin(u.facing) * (u.radius * 0.7);
        const totalDist = Math.max(0.5, dist(sx, sy, ref.x, ref.y));
        const isMortar = card.projStyle === 'mortar_shell';
        this.projectiles.push({
          id: this.nextEntityId++,
          team: u.team,
          style: card.projStyle || 'arrow',
          sx,
          sy,
          x: sx,
          y: sy,
          z: u.z + 0.55,
          baseZ: u.z + 0.55,
          arcHeight: isMortar ? 4.4 : 0,
          totalDist,
          tx: ref.x,
          ty: ref.y,
          targetType: target.type,
          targetId: ref.id,
          speed: card.projSpeed || 13,
          damage: card.damage,
          splashRadius: card.splashRadius || 0,
          stunDuration: card.stunDuration || 0,
          slowDuration: card.slowDuration || 0,
          slowFactor: card.slowFactor || 1,
          targets: card.targets,
          cardId: card.id,
        });

        if (card.id === 'sparky') {
          this._emitEvent('electric', u.team, sx, sy, {
            z: 0.7,
            radius: 1.6,
            cardId: 'sparky',
            heavy: true,
          });
          this.shake = Math.max(this.shake, 4.5);
          playSfx('playCannon');
        } else if (card.id === 'chang_cannon' || card.id === 'cannon' || card.id === 'mortar') {
          playSfx('playCannon');
        } else {
          playSfx('playArrow');
        }
        return;
      }

      if (card.attackType === 'spin') {
        // 360° melee splash around self (Whirl Blade)
        const r = card.splashRadius || 2.0;
        this.effects.push({
          kind: 'spin_arc',
          team: u.team,
          x: u.x,
          y: u.y,
          radius: r,
          age: 0,
          dur: 0.28,
        });
        this._applyAreaDamage(u.team, u.x, u.y, r, card.damage, 'ground', 0, 0, 1.0);
        this._emitEvent('hit', u.team, u.x, u.y, { radius: r, heavy: true, cardId: card.id });
        playSfx('playHit', true);
        return;
      }

      if (card.attackType === 'cleave') {
        // Grand Chang, Dark Prince, Mega Knight melee splash cleave
        const charged = Boolean(u.charging && card.chargeMult);
        const dmg = charged ? card.damage * (card.chargeMult || 2.0) : card.damage;
        const r = card.splashRadius || 1.65;
        const cx = u.x + Math.cos(u.facing) * 0.85;
        const cy = u.y + Math.sin(u.facing) * 0.85;

        this.effects.push({
          kind: charged ? 'charge_cleave' : 'cleave_arc',
          team: u.team,
          x: cx,
          y: cy,
          angle: u.facing,
          radius: charged ? r * 1.25 : r,
          age: 0,
          dur: charged ? 0.36 : 0.24,
        });

        this._applyAreaDamage(u.team, cx, cy, charged ? r * 1.2 : r, dmg, 'ground', charged ? 0.75 : 0, 0, 1.0);
        if (charged) {
          u.charging = false;
          u.moveDist = 0;
          this.shake = Math.max(this.shake, 5.5);
          this.hitstop = 0.03;
          this._emitEvent('charge', u.team, cx, cy, {
            yaw: u.facing,
            radius: r * 1.2,
            heavy: true,
            cardId: card.id,
          });
          playSfx('playChargeImpact');
        } else {
          this._emitEvent('hit', u.team, cx, cy, { radius: r, heavy: true, cardId: card.id });
          playSfx('playHit', true);
        }
        return;
      }

      // Standard single-target melee hit (including Royal Prince 2× lance charge!)
      const charged = Boolean(u.charging && card.chargeMult);
      const dmg = charged ? card.damage * (card.chargeMult || 2.0) : card.damage;

      if (target.type === 'tower') {
        this._damageTower(target.ref, dmg, u.team);
      } else {
        this._damageUnit(target.ref, dmg, u.team);
      }

      if (charged) {
        u.charging = false;
        u.moveDist = 0;
        this.effects.push({
          kind: 'charge_cleave',
          team: u.team,
          x: target.ref.x,
          y: target.ref.y,
          angle: u.facing,
          radius: 1.5,
          age: 0,
          dur: 0.32,
        });
        this._emitEvent('charge', u.team, target.ref.x, target.ref.y, {
          yaw: u.facing,
          radius: 1.5,
          heavy: true,
          cardId: card.id,
        });
        this.shake = Math.max(this.shake, 4.8);
        this.hitstop = 0.025;
        playSfx('playChargeImpact');
      } else {
        this.effects.push({
          kind: 'slash',
          team: u.team,
          x: target.ref.x,
          y: target.ref.y,
          angle: u.facing,
          age: 0,
          dur: 0.18,
        });
        this._emitEvent('hit', u.team, target.ref.x, target.ref.y, {
          z: target.ref.z || 0.5,
          heavy: dmg >= 150,
          cardId: card.id,
        });
        playSfx('playHit', dmg >= 130);
      }
    }

    _applyAreaDamage(team, cx, cy, radius, damage, targetsMode, knockDist, stunDur, crownMult, extraOpts) {
      const cMult = typeof crownMult === 'number' ? crownMult : 1.0;
      const opts = extraOpts || {};

      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (!u.alive || u.team === team || u.deployTimer > 0 || u.hidden) continue;
        if (targetsMode === 'ground' && u.card.flying) continue;
        const d = dist(cx, cy, u.x, u.y);
        if (d <= radius + u.radius) {
          const kx = d > 0.01 ? (u.x - cx) / d : 0;
          const ky = d > 0.01 ? (u.y - cy) / d : (team === 'player' ? -1 : 1);
          this._damageUnit(u, damage, team, kx, ky, knockDist, stunDur, opts);
        }
      }

      for (let i = 0; i < this.towers.length; i++) {
        const t = this.towers[i];
        if (!t.alive || t.team === team) continue;
        if (dist(cx, cy, t.x, t.y) <= radius + t.radius) {
          this._damageTower(t, Math.round(damage * cMult), team, {
            stunDuration: stunDur || 0,
            freezeDuration: opts.freezeDuration || 0,
            slowDuration: opts.slowDuration || 0,
            slowFactor: opts.slowFactor || 1,
          });
        }
      }
    }

    _separateUnits(dt) {
      const n = this.units.length;
      for (let i = 0; i < n; i++) {
        const a = this.units[i];
        if (!a.alive || a.jumping || a.leaping || a.dashing) continue;

        // Keep ground troops out of standing towers
        if (!a.card.flying && !a.isBuilding) {
          for (let ti = 0; ti < this.towers.length; ti++) {
            const t = this.towers[ti];
            if (!t.alive) continue;
            const dx = a.x - t.x;
            const dy = a.y - t.y;
            const d = Math.hypot(dx, dy);
            const minD = a.radius + t.radius;
            if (d < minD && d > 0.001) {
              const push = minD - d;
              a.x = clamp(a.x + (dx / d) * push, 0.65, D.GRID_COLS - 0.65);
              a.y = clamp(a.y + (dy / d) * push, 0.65, D.GRID_ROWS - 0.65);
            }
          }
        }

        for (let j = i + 1; j < n; j++) {
          const b = this.units[j];
          if (!b.alive || b.jumping || b.leaping || b.dashing) continue;
          // Only push same elevation layer (ground vs ground, air vs air)
          if (Boolean(a.card.flying) !== Boolean(b.card.flying)) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const minD = (a.radius + b.radius) * 0.92;
          if (d < minD) {
            const nx = d > 0.001 ? dx / d : (Math.random() - 0.5);
            const ny = d > 0.001 ? dy / d : (Math.random() - 0.5);
            const overlap = (minD - d) * Math.min(1, dt * 14);
            if (!a.isBuilding && !b.isBuilding) {
              a.x = clamp(a.x - nx * overlap * 0.5, 0.65, D.GRID_COLS - 0.65);
              a.y = clamp(a.y - ny * overlap * 0.5, 0.65, D.GRID_ROWS - 0.65);
              b.x = clamp(b.x + nx * overlap * 0.5, 0.65, D.GRID_COLS - 0.65);
              b.y = clamp(b.y + ny * overlap * 0.5, 0.65, D.GRID_ROWS - 0.65);
            } else if (!a.isBuilding) {
              a.x = clamp(a.x - nx * overlap, 0.65, D.GRID_COLS - 0.65);
              a.y = clamp(a.y - ny * overlap, 0.65, D.GRID_ROWS - 0.65);
            } else if (!b.isBuilding) {
              b.x = clamp(b.x + nx * overlap, 0.65, D.GRID_COLS - 0.65);
              b.y = clamp(b.y + ny * overlap, 0.65, D.GRID_ROWS - 0.65);
            }
          }
        }
      }
    }

    _updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];

        // Piercing linear bolt (Magic Archer)
        if (p.pierce) {
          const step = p.speed * dt;
          p.x += p.vx * step;
          p.y += p.vy * step;
          p.distTraveled += step;

          for (let j = 0; j < this.units.length; j++) {
            const u = this.units[j];
            if (!u.alive || u.team === p.team || u.deployTimer > 0 || u.hidden) continue;
            const key = 'u:' + u.id;
            if (p.hitIds[key]) continue;
            if (dist(p.x, p.y, u.x, u.y) <= u.radius + 0.55) {
              p.hitIds[key] = true;
              this._damageUnit(u, p.damage, p.team);
              this._emitEvent('hit', p.team, u.x, u.y, {
                z: u.z + 0.5,
                color: '#22d3ee',
                cardId: 'magic_archer',
              });
            }
          }
          for (let j = 0; j < this.towers.length; j++) {
            const t = this.towers[j];
            if (!t.alive || t.team === p.team) continue;
            const key = 't:' + t.id;
            if (p.hitIds[key]) continue;
            if (dist(p.x, p.y, t.x, t.y) <= t.radius + 0.45) {
              p.hitIds[key] = true;
              this._damageTower(t, p.damage, p.team);
            }
          }

          if (
            p.distTraveled >= p.maxDist ||
            p.x < 0.2 || p.x > D.GRID_COLS - 0.2 ||
            p.y < 0.2 || p.y > D.GRID_ROWS - 0.2
          ) {
            this.projectiles.splice(i, 1);
          }
          continue;
        }

        const target = this._findEntityById(p.targetType, p.targetId);
        // Mortar shells land on aimed ground tile; other projectiles track moving targets
        if (target && p.style !== 'mortar_shell') {
          p.tx = target.x;
          p.ty = target.y;
        }

        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const d = Math.hypot(dx, dy);
        const step = p.speed * dt;

        if (d <= step + 0.15) {
          // Impact!
          const extra = p.slowDuration
            ? { slowDuration: p.slowDuration, slowFactor: p.slowFactor || 0.65 }
            : null;

          if (p.splashRadius > 0) {
            this._applyAreaDamage(
              p.team,
              p.tx,
              p.ty,
              p.splashRadius,
              p.damage,
              p.targets,
              p.style === 'sparky_blast' ? 0.9 : 0,
              p.stunDuration || 0,
              1.0,
              extra
            );
            this.effects.push({
              kind: (p.style === 'chang_shell' || p.style === 'mortar_shell') ? 'chang_blast' : 'splash_blast',
              team: p.team,
              x: p.tx,
              y: p.ty,
              radius: p.splashRadius,
              age: 0,
              dur: p.style === 'sparky_blast' ? 0.45 : 0.34,
            });
            if (p.style === 'sparky_blast') {
              this._emitEvent('electric', p.team, p.tx, p.ty, {
                radius: p.splashRadius,
                cardId: 'sparky',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 7.2);
              playSfx('playFireball');
            } else if (p.style === 'ice_shard') {
              this._emitEvent('frost', p.team, p.tx, p.ty, {
                radius: p.splashRadius,
                cardId: 'ice_wizard',
              });
            } else if (p.style === 'chang_shell' || p.style === 'mortar_shell') {
              this._emitEvent('explosion', p.team, p.tx, p.ty, {
                radius: p.splashRadius,
                cardId: 'chang_shell',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 3.6);
              playSfx('playHit', true);
            } else {
              this._emitEvent('hit', p.team, p.tx, p.ty, {
                radius: p.splashRadius,
                heavy: true,
                cardId: p.cardId || '',
              });
            }
          } else if (target) {
            if (p.targetType === 'tower') {
              this._damageTower(target, p.damage, p.team, {
                stunDuration: p.stunDuration || 0,
                slowDuration: p.slowDuration || 0,
                slowFactor: p.slowFactor || 1,
              });
            } else {
              this._damageUnit(target, p.damage, p.team, 0, 0, 0, p.stunDuration || 0, extra);
            }
            if (p.style === 'lightning_bolt') {
              this._emitEvent('electric', p.team, target.x, target.y, {
                z: 0.5,
                radius: 0.9,
                cardId: p.cardId || 'tesla',
              });
            }
          }
          this.projectiles.splice(i, 1);
        } else {
          p.x += (dx / d) * step;
          p.y += (dy / d) * step;
          p.angle = Math.atan2(dy, dx);
          if (p.arcHeight > 0 && p.totalDist > 0) {
            const rem = dist(p.x, p.y, p.tx, p.ty);
            const prog = clamp(1 - rem / p.totalDist, 0, 1);
            p.z = (p.baseZ || 0.6) + Math.sin(prog * Math.PI) * p.arcHeight;
          }
        }
      }
    }

    _updateSpells(dt) {
      for (let i = this.spells.length - 1; i >= 0; i--) {
        const sp = this.spells[i];
        sp.age += dt;
        if (sp.age >= sp.travelTime) {
          const card = sp.card;

          if (card.spellKind === 'barrel') {
            // Chang Barrel: bursts into spawned raiders around (tx, ty)
            const subCard = D.CARD_MAP[card.spawnId || 'goblin_gang'];
            if (subCard) {
              this._spawnFromCard(sp.team, subCard, sp.tx, sp.ty, card.spawnCount || 3, 0.45);
            }
            this._emitEvent('barrel_pop', sp.team, sp.tx, sp.ty, {
              radius: card.spellRadius || 1.6,
              cardId: 'goblin_barrel',
              heavy: true,
            });
            playSfx('playDeploy', true);
          } else if (card.spellKind === 'rolling') {
            // The Log: spawns a rolling wave moving straight toward enemy side
            const vy = sp.team === 'player' ? -1 : 1;
            this.waves.push({
              id: this.nextEntityId++,
              kind: 'the_log',
              team: sp.team,
              x: sp.tx,
              y: sp.ty,
              vx: 0,
              vy,
              speed: 6.8,
              distTraveled: 0,
              maxDist: card.rollDistance || 9.5,
              radius: card.spellRadius || 2.0,
              width: (card.spellRadius || 2.0) * 2,
              damage: card.damage,
              crownMult: card.crownMult || 0.3,
              knockback: card.knockback || 1.45,
              hitIds: {},
              angle: vy < 0 ? -Math.PI / 2 : Math.PI / 2,
              trailAccum: 0,
            });
            this._emitEvent('charge', sp.team, sp.tx, sp.ty, {
              yaw: vy < 0 ? -Math.PI / 2 : Math.PI / 2,
              radius: card.spellRadius || 2.0,
              cardId: 'the_log',
            });
            playSfx('playInkStamp');
          } else if (card.spellKind === 'zone') {
            // Persistent Poison or Rage zone
            const kind = card.isBuffZone ? 'rage' : 'poison';
            this.zones.push({
              id: this.nextEntityId++,
              kind,
              team: sp.team,
              x: sp.tx,
              y: sp.ty,
              radius: card.spellRadius,
              age: 0,
              duration: card.zoneDuration || 6.0,
              dps: card.damage ? (card.damage / (card.zoneDuration || 6.0)) : 0,
              crownMult: card.crownMult || 0.32,
              slowFactor: card.slowFactor || 1,
              rageBoost: card.rageBoost || 1.35,
              tickAccum: 0.45, // first poison tick arrives almost immediately
            });
            this._emitEvent(kind, sp.team, sp.tx, sp.ty, {
              radius: card.spellRadius,
              cardId: card.id,
            });
            playSfx('playDeploy', true);
          } else {
            // Instant impact spells: Arrows, Fireball, Ink Stamp, Zap, Freeze, Rocket
            const extra = card.freezeDuration ? { freezeDuration: card.freezeDuration } : null;
            this._applyAreaDamage(
              sp.team,
              sp.tx,
              sp.ty,
              card.spellRadius,
              card.damage,
              card.targets,
              card.knockback || 0,
              card.stunDuration || 0,
              card.crownMult || 0.35,
              extra
            );

            if (card.id === 'rocket') {
              this.effects.push({
                kind: 'fireball_blast',
                team: sp.team,
                x: sp.tx,
                y: sp.ty,
                radius: card.spellRadius * 1.25,
                age: 0,
                dur: 0.65,
              });
              this._emitEvent('explosion', sp.team, sp.tx, sp.ty, {
                radius: card.spellRadius * 1.25,
                cardId: 'rocket',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 11.5);
              this.hitstop = 0.045;
              playSfx('playFireball');
            } else if (card.id === 'fireball') {
              this.effects.push({
                kind: 'fireball_blast',
                team: sp.team,
                x: sp.tx,
                y: sp.ty,
                radius: card.spellRadius,
                age: 0,
                dur: 0.52,
              });
              this._emitEvent('explosion', sp.team, sp.tx, sp.ty, {
                radius: card.spellRadius,
                cardId: 'fireball',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 7.5);
              playSfx('playFireball');
            } else if (card.id === 'ink_stamp') {
              this.effects.push({
                kind: 'ink_stamp',
                team: sp.team,
                x: sp.tx,
                y: sp.ty,
                radius: card.spellRadius,
                age: 0,
                dur: 0.9,
              });
              this._emitEvent('ink_stamp', sp.team, sp.tx, sp.ty, {
                radius: card.spellRadius,
                cardId: 'ink_stamp',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 6.2);
              playSfx('playInkStamp');
            } else if (card.id === 'zap') {
              this.effects.push({
                kind: 'splash_blast',
                team: sp.team,
                x: sp.tx,
                y: sp.ty,
                radius: card.spellRadius,
                age: 0,
                dur: 0.36,
              });
              this._emitEvent('electric', sp.team, sp.tx, sp.ty, {
                radius: card.spellRadius,
                cardId: 'zap',
                heavy: true,
              });
              this.shake = Math.max(this.shake, 4.0);
              playSfx('playInkStamp');
            } else if (card.id === 'freeze') {
              // Visual frost zone lingers for full freezeDuration
              this.zones.push({
                id: this.nextEntityId++,
                kind: 'freeze',
                team: sp.team,
                x: sp.tx,
                y: sp.ty,
                radius: card.spellRadius,
                age: 0,
                duration: card.freezeDuration || 3.5,
                dps: 0,
                crownMult: 0,
                slowFactor: 1,
                rageBoost: 1,
                tickAccum: 0,
              });
              this.effects.push({
                kind: 'splash_blast',
                team: sp.team,
                x: sp.tx,
                y: sp.ty,
                radius: card.spellRadius,
                age: 0,
                dur: 0.55,
              });
              this._emitEvent('frost', sp.team, sp.tx, sp.ty, {
                radius: card.spellRadius,
                cardId: 'freeze',
                heavy: true,
              });
              playSfx('playInkStamp');
            } else {
              this.effects.push({
                kind: 'arrows_impact',
                team: sp.team,
                x: sp.tx,
                y: sp.ty,
                radius: card.spellRadius,
                age: 0,
                dur: 0.45,
              });
              this._emitEvent('arrows', sp.team, sp.tx, sp.ty, {
                radius: card.spellRadius,
                cardId: card.id,
              });
            }
          }

          this.spells.splice(i, 1);
        }
      }
    }

    _updateEffects(dt) {
      for (let i = this.effects.length - 1; i >= 0; i--) {
        this.effects[i].age += dt;
        if (this.effects[i].age >= this.effects[i].dur) {
          this.effects.splice(i, 1);
        }
      }
      for (let i = this.banners.length - 1; i >= 0; i--) {
        this.banners[i].age += dt;
        if (this.banners[i].age >= this.banners[i].dur) {
          this.banners.splice(i, 1);
        }
      }
    }

    /* ======================================================================
       Online 1v1 Multiplayer Sync API (180-degree mirrored Host -> Guest)
       ====================================================================== */
    exportSnapshotForGuest() {
      const W = D.GRID_COLS;
      const H = D.GRID_ROWS;
      const mx = (x) => round2(W - x);
      const my = (y) => round2(H - y);

      const mirrorBanner = (b) => {
        let text = b.text;
        let subtext = b.subtext;
        let tone = b.tone;
        if (text === 'TOWER CAPTURED') {
          text = 'TOWER LOST';
          subtext = 'DEFEND KING';
          tone = 'danger';
        } else if (text === 'TOWER LOST') {
          text = 'TOWER CAPTURED';
          subtext = 'POCKET OPEN';
          tone = 'accent';
        }
        return {
          text,
          subtext,
          tone,
          age: round2(b.age),
          dur: round2(b.dur),
        };
      };

      return {
        seq: ++this._snapSeq,
        time: round2(this.time),
        timeLeft: round2(this.timeLeft),
        phase: this.phase,
        elixirMult: this.elixirMult,
        doubleTriggered: this.doubleTriggered,
        paused: this.paused,
        winner: swapTeam(this.winner),
        endReason: this.endReason,
        shake: round2(this.shake),
        stats: {
          playerCardsPlayed: this.stats.enemyCardsPlayed,
          enemyCardsPlayed: this.stats.playerCardsPlayed,
          playerDamageDealt: Math.round(this.stats.enemyDamageDealt),
          enemyDamageDealt: Math.round(this.stats.playerDamageDealt),
        },
        sides: {
          player: {
            elixir: round3(this.sides.enemy.elixir),
            hand: this.sides.enemy.hand.slice(),
            queue: this.sides.enemy.queue.slice(),
            crowns: this.sides.enemy.crowns,
          },
          enemy: {
            elixir: round3(this.sides.player.elixir),
            hand: this.sides.player.hand.slice(),
            queue: this.sides.player.queue.slice(),
            crowns: this.sides.player.crowns,
          },
        },
        towers: this.towers.map((t) => ({
          id: mirrorTowerId(t.id),
          team: swapTeam(t.team),
          kind: t.kind,
          lane: mirrorLane(t.lane),
          x: mx(t.x),
          y: my(t.y),
          radius: t.radius,
          hp: Math.round(t.hp),
          maxHp: t.maxHp,
          alive: t.alive,
          awake: t.awake,
          wakeAnim: round2(t.wakeAnim),
          hitFlash: round2(t.hitFlash),
          aimAngle: round2(t.aimAngle + Math.PI),
          recoil: round2(t.recoil),
          stunTimer: round2(t.stunTimer),
          frozenTimer: round2(t.frozenTimer),
          slowTimer: round2(t.slowTimer),
          rageTimer: round2(t.rageTimer),
        })),
        units: this.units.map((u) => ({
          id: u.id,
          team: swapTeam(u.team),
          cardId: u.cardId,
          isBuilding: u.isBuilding,
          x: mx(u.x),
          y: my(u.y),
          z: round2(u.z),
          radius: u.radius,
          hp: Math.round(u.hp),
          maxHp: u.maxHp,
          shield: Math.round(u.shield || 0),
          maxShield: u.maxShield || 0,
          alive: u.alive,
          deployTimer: round2(u.deployTimer),
          deployMax: round2(u.deployMax),
          lifetime: round2(u.lifetime),
          maxLifetime: round2(u.maxLifetime),
          stunTimer: round2(u.stunTimer),
          frozenTimer: round2(u.frozenTimer),
          slowTimer: round2(u.slowTimer),
          rageTimer: round2(u.rageTimer),
          hidden: Boolean(u.hidden),
          hitFlash: round2(u.hitFlash),
          swingAnim: round2(u.swingAnim),
          recoil: round2(u.recoil),
          facing: round2(u.facing + Math.PI),
          charging: Boolean(u.charging),
          jumping: Boolean(u.jumping),
          jumpProgress: round2(u.jumpProgress),
          leaping: Boolean(u.leaping),
          leapProgress: round2(u.leapProgress),
          dashing: Boolean(u.dashing),
          dashProgress: round2(u.dashProgress),
          sparkyCharge: round2(u.sparkyCharge || 0),
          beamTargetId: mirrorBeamTargetId(u.beamTargetId),
          beamTime: round2(u.beamTime),
          beamTier: u.beamTier || 0,
          moveBlend: round2(u.moveBlend || 0),
          spawnSquash: round2(u.spawnSquash || 0),
          wingPhase: round2(u.wingPhase),
          walkPhase: round2(u.walkPhase),
          wheelRot: round2(u.wheelRot),
        })),
        projectiles: this.projectiles.map((p) => ({
          id: p.id,
          team: swapTeam(p.team),
          style: p.style,
          x: mx(p.x),
          y: my(p.y),
          z: round2(p.z),
          tx: mx(p.tx),
          ty: my(p.ty),
          angle: round2((p.angle || 0) + Math.PI),
          splashRadius: p.splashRadius || 0,
        })),
        spells: this.spells.map((s) => ({
          id: s.id,
          team: swapTeam(s.team),
          cardId: s.card.id,
          sx: mx(s.sx),
          sy: my(s.sy),
          tx: mx(s.tx),
          ty: my(s.ty),
          age: round2(s.age),
          travelTime: round2(s.travelTime),
        })),
        waves: this.waves.map((w) => ({
          id: w.id,
          kind: w.kind,
          team: swapTeam(w.team),
          x: mx(w.x),
          y: my(w.y),
          vx: round2(-w.vx),
          vy: round2(-w.vy),
          radius: w.radius,
          width: w.width,
          angle: round2(w.angle + Math.PI),
          distTraveled: round2(w.distTraveled),
          maxDist: round2(w.maxDist),
        })),
        bombs: this.bombs.map((b) => ({
          id: b.id,
          team: swapTeam(b.team),
          cardId: b.cardId,
          x: mx(b.x),
          y: my(b.y),
          radius: b.radius,
          age: round2(b.age),
          delay: round2(b.delay),
        })),
        zones: this.zones.map((z) => ({
          id: z.id,
          kind: z.kind,
          team: swapTeam(z.team),
          x: mx(z.x),
          y: my(z.y),
          radius: z.radius,
          age: round2(z.age),
          duration: round2(z.duration),
        })),
        effects: this.effects.map((e) => ({
          kind: e.kind,
          team: swapTeam(e.team),
          x: mx(e.x),
          y: my(e.y),
          z: round2(e.z || 0),
          angle: typeof e.angle === 'number' ? round2(e.angle + Math.PI) : undefined,
          radius: e.radius,
          age: round2(e.age),
          dur: round2(e.dur),
          signature: e.signature,
        })),
        rubble: this.rubble.map((r) => ({
          x: mx(r.x),
          y: my(r.y),
          w: r.w,
          h: r.h,
          rot: round2(r.rot + Math.PI),
          team: swapTeam(r.team),
        })),
        banners: this.banners.map(mirrorBanner),
        events: this.events.map((ev) => ({
          id: ev.id,
          kind: ev.kind,
          team: swapTeam(ev.team),
          x: mx(ev.x),
          y: my(ev.y),
          z: ev.z,
          radius: ev.radius,
          color: ev.color,
          cardId: ev.cardId,
          heavy: ev.heavy,
          yaw: round2((ev.yaw || 0) + Math.PI),
        })),
        lastEventId: this.lastEventId,
      };
    }

    applyGuestSnapshot(snap) {
      if (!snap) return;
      if (snap.seq && snap.seq <= this._lastAppliedSeq) return;
      if (snap.seq) this._lastAppliedSeq = snap.seq;

      const prevPhase = this.phase;
      const prevDouble = this.doubleTriggered;

      this.time = snap.time;
      this.timeLeft = snap.timeLeft;
      this.phase = snap.phase;
      this.elixirMult = snap.elixirMult;
      this.doubleTriggered = Boolean(snap.doubleTriggered);
      this.paused = Boolean(snap.paused);
      this.winner = snap.winner || null;
      this.endReason = snap.endReason || '';
      this.shake = Math.max(this.shake, snap.shake || 0);
      if (snap.stats) {
        this.stats.playerCardsPlayed = snap.stats.playerCardsPlayed || 0;
        this.stats.enemyCardsPlayed = snap.stats.enemyCardsPlayed || 0;
        this.stats.playerDamageDealt = snap.stats.playerDamageDealt || 0;
        this.stats.enemyDamageDealt = snap.stats.enemyDamageDealt || 0;
      }

      // Audio cues on phase transitions
      if (!prevDouble && this.doubleTriggered && this.mode === 'standard') {
        playSfx('playDoubleElixir');
      }
      if (prevPhase !== this.phase) {
        if (this.phase === 'overtime' || this.phase === 'tiebreaker') {
          playSfx('playOvertime');
        } else if (this.phase === 'ended') {
          playSfx('playMatchEnd', this.winner === 'player' ? 'win' : this.winner === 'enemy' ? 'loss' : 'draw');
        }
      }

      // Update sides while preserving lastWholeElixir for crisp Guest elixir tick SFX
      if (snap.sides && snap.sides.player) {
        const prevWhole = this.sides.player.lastWholeElixir;
        const newElixir = snap.sides.player.elixir;
        const newWhole = Math.floor(newElixir);
        if (newWhole > prevWhole) {
          playSfx('playElixirTick', newWhole);
        }
        this.sides.player.elixir = newElixir;
        this.sides.player.lastWholeElixir = newWhole;
        this.sides.player.hand = snap.sides.player.hand.slice();
        this.sides.player.queue = snap.sides.player.queue.slice();
        this.sides.player.crowns = snap.sides.player.crowns;
      }
      if (snap.sides && snap.sides.enemy) {
        this.sides.enemy.elixir = snap.sides.enemy.elixir;
        this.sides.enemy.lastWholeElixir = Math.floor(snap.sides.enemy.elixir);
        if (Array.isArray(snap.sides.enemy.hand)) this.sides.enemy.hand = snap.sides.enemy.hand.slice();
        if (Array.isArray(snap.sides.enemy.queue)) this.sides.enemy.queue = snap.sides.enemy.queue.slice();
        this.sides.enemy.crowns = snap.sides.enemy.crowns;
      }

      // Update towers in-place by id
      if (Array.isArray(snap.towers)) {
        const byId = {};
        for (let i = 0; i < this.towers.length; i++) byId[this.towers[i].id] = this.towers[i];
        for (let i = 0; i < snap.towers.length; i++) {
          const st = snap.towers[i];
          const local = byId[st.id];
          if (local) {
            local.team = st.team;
            local.lane = st.lane;
            local.x = st.x;
            local.y = st.y;
            local.hp = st.hp;
            local.maxHp = st.maxHp;
            local.alive = st.alive;
            local.awake = st.awake;
            local.wakeAnim = st.wakeAnim;
            local.hitFlash = st.hitFlash;
            local.aimAngle = st.aimAngle;
            local.recoil = st.recoil;
            local.stunTimer = st.stunTimer;
            local.frozenTimer = st.frozenTimer || 0;
            local.slowTimer = st.slowTimer || 0;
            local.rageTimer = st.rageTimer || 0;
          }
        }
      }

      // Rehydrate units with live CRData.CARD_MAP reference
      this.units = (snap.units || []).map((su) => ({
        ...su,
        card: D.CARD_MAP[su.cardId] || D.CARD_MAP.knight,
      }));

      this.projectiles = (snap.projectiles || []).slice();
      this.spells = (snap.spells || []).map((ss) => ({
        ...ss,
        card: D.CARD_MAP[ss.cardId] || D.CARD_MAP.arrows,
      }));
      this.waves = (snap.waves || []).slice();
      this.bombs = (snap.bombs || []).slice();
      this.zones = (snap.zones || []).slice();
      this.effects = (snap.effects || []).slice();
      this.rubble = (snap.rubble || []).slice();
      this.banners = (snap.banners || []).slice();

      // Apply discrete events & fire Guest audio for newly arrived events
      if (Array.isArray(snap.events)) {
        for (let i = 0; i < snap.events.length; i++) {
          const ev = snap.events[i];
          if (ev.id > this._lastGuestAudioEventId) {
            this._lastGuestAudioEventId = ev.id;
            this._playGuestEventSfx(ev);
          }
        }
        this.events = snap.events.slice();
      }
      if (typeof snap.lastEventId === 'number') {
        this.lastEventId = snap.lastEventId;
      }
    }

    _playGuestEventSfx(ev) {
      switch (ev.kind) {
        case 'deploy':
          if (ev.team === 'player') playSfx('playDeploy', ev.heavy);
          break;
        case 'explosion':
          if (ev.cardId === 'fireball' || ev.cardId === 'rocket' || ev.cardId === 'bomb') {
            playSfx('playFireball');
          } else {
            playSfx('playChargeImpact');
          }
          break;
        case 'ink_stamp':
        case 'electric':
        case 'frost':
          if (ev.heavy) playSfx('playInkStamp');
          break;
        case 'charge':
          if (ev.heavy) playSfx('playChargeImpact');
          break;
        case 'tower_fall':
          playSfx('playTowerFall', ev.team === 'player');
          break;
        case 'tower_wake':
          playSfx('playTowerWake');
          break;
        case 'arrows':
          playSfx('playArrowsVolley');
          break;
        case 'hit':
          playSfx('playHit', ev.heavy);
          break;
        default:
          break;
      }
    }

    playGuestActionOnHost(handIndex, gx, gy) {
      if (this.phase === 'ended' || this.paused) return false;
      const side = this.sides.enemy;
      if (!side || handIndex < 0 || handIndex >= side.hand.length) return false;
      const cardId = side.hand[handIndex];
      const mirroredX = D.GRID_COLS - gx;
      const mirroredY = D.GRID_ROWS - gy;
      const clamped = this.clampPlacement('enemy', cardId, mirroredX, mirroredY);
      return this.playCard('enemy', handIndex, clamped.gx, clamped.gy);
    }

    /* ======================================================================
       Smart, Fair AI Opponent (supports all 50 cards with real elixir & cycle)
       ====================================================================== */
    _updateAI(dt) {
      this.aiThinkTimer -= dt;
      if (this.aiThinkTimer > 0) return;

      // Reaction cadence scales smoothly with aiSkill (0.65..0.98)
      const baseInterval = 1.25 - this.aiSkill * 0.72; // ~0.55s..0.78s
      this.aiThinkTimer = Math.max(0.35, baseInterval + (Math.random() - 0.5) * 0.25);

      const side = this.sides.enemy;
      const hand = side.hand;
      const elixir = side.elixir;

      const tryPlayClamped = (idx, px, py) => {
        if (idx === -1) return false;
        const cid = hand[idx];
        const pos = this.clampPlacement('enemy', cid, px, py);
        return this.playCard('enemy', idx, pos.gx, pos.gy);
      };

      // 1. Assess incoming player threats in enemy half or approaching river
      const threats = this.units.filter((u) => u.alive && u.team === 'player' && u.y < 19.5 && !u.hidden);
      if (threats.length > 0) {
        threats.sort((a, b) => a.y - b.y);
        const lead = threats[0];
        const laneX = lead.x < 9.0 ? D.LEFT_BRIDGE_X : D.RIGHT_BRIDGE_X;

        // Spell value on clusters (3+ units within 2.9 tiles)
        const cluster = threats.filter((u) => dist(u.x, u.y, lead.x, lead.y) <= 2.9);
        if (cluster.length >= 3) {
          const spellIdx = this._findBestHandCard(hand, elixir, [
            'the_log', 'zap', 'arrows', 'ink_stamp', 'poison', 'fireball', 'rocket',
          ]);
          if (spellIdx !== -1) {
            const spCard = D.CARD_MAP[hand[spellIdx]];
            const cx = cluster.reduce((s, u) => s + u.x, 0) / cluster.length;
            const cy = cluster.reduce((s, u) => s + u.y, 0) / cluster.length;
            const ty = spCard.id === 'the_log' ? Math.max(4.0, cy - 2.4) : Math.max(2.0, cy - 0.4);
            if (tryPlayClamped(spellIdx, cx, ty)) return;
          }
        }

        // Defend building-targeters (Colossus / Golem / Runner / Balloon / Lava Hound)
        if (lead.card.targets === 'buildings') {
          const bIdx = this._findBestHandCard(hand, elixir, ['inferno', 'tesla', 'tombstone', 'cannon']);
          if (bIdx !== -1) {
            const px = lead.x < 9.0 ? 8.2 : 9.8;
            if (tryPlayClamped(bIdx, px, 10.6)) return;
          }
          const killerList = lead.card.flying
            ? ['mega_minion', 'musketeer', 'electro_wizard', 'ice_wizard', 'archers', 'minions', 'wizard', 'magic_archer']
            : ['pekka', 'automaton', 'barbarians', 'skeletons', 'goblin_gang', 'guards', 'prince', 'sparky', 'minions', 'knight'];
          const kIdx = this._findBestHandCard(hand, elixir, killerList);
          if (kIdx !== -1) {
            const c = D.CARD_MAP[hand[kIdx]];
            const dy = c.range > 3.5 ? -3.4 : -1.8;
            if (tryPlayClamped(kIdx, clamp(lead.x, 2.2, 15.8), clamp(lead.y + dy, 4.5, 13.8))) return;
          }
        }

        // Defend air units
        if (lead.card.flying) {
          const aIdx = this._findBestHandCard(hand, elixir, [
            'electro_wizard', 'mega_minion', 'musketeer', 'ice_wizard', 'magic_archer',
            'archers', 'wizard', 'witch', 'minions', 'drake', 'tesla', 'inferno', 'fire_spirits', 'ice_spirit',
          ]);
          if (aIdx !== -1) {
            if (tryPlayClamped(aIdx, clamp(laneX + (lead.x < 9 ? 1.5 : -1.5), 2, 16), clamp(lead.y - 3.6, 5.2, 13.5))) return;
          }
        }

        // Defend ground pushes / swarms with splash or slam
        if (cluster.length >= 2) {
          const spIdx = this._findBestHandCard(hand, elixir, [
            'mega_knight', 'valkyrie', 'bowler', 'dark_prince', 'fire_spirits', 'ice_spirit',
            'wizard', 'witch', 'ice_wizard', 'electro_wizard', 'drake', 'chang_cannon',
            'the_log', 'ink_stamp', 'arrows', 'zap',
          ]);
          if (spIdx !== -1) {
            const c = D.CARD_MAP[hand[spIdx]];
            const py = c.type === 'spell'
              ? (c.id === 'the_log' ? Math.max(4.0, lead.y - 2.4) : lead.y)
              : (c.id === 'mega_knight' ? clamp(lead.y - 0.8, 5.0, 14.0) : clamp(lead.y - (c.range > 3 ? 3.5 : 1.6), 5.0, 14.0));
            if (tryPlayClamped(spIdx, clamp(lead.x, 2.0, 16.0), py)) return;
          }
        }

        // General defensive response
        const defIdx = this._findBestHandCard(hand, elixir, [
          'guards', 'knight', 'valkyrie', 'dark_prince', 'bandit', 'bowler', 'pekka',
          'giant_skeleton', 'automaton', 'barbarians', 'goblin_gang', 'ice_wizard',
          'electro_wizard', 'musketeer', 'magic_archer', 'witch', 'archers', 'skeletons',
          'grand_chang', 'chang_cannon', 'prince', 'sparky', 'mega_minion', 'tesla',
          'tombstone', 'cannon', 'ice_spirit', 'fire_spirits',
        ]);
        if (defIdx !== -1) {
          const c = D.CARD_MAP[hand[defIdx]];
          const dy = c.range > 3.5 ? -3.8 : -1.8;
          const py = clamp(lead.y + dy, 5.2, 14.0);
          const px = clamp(lead.x + (Math.random() - 0.5) * 1.4, 2.0, 16.0);
          if (tryPlayClamped(defIdx, px, py)) return;
        }
      }

      // 2. Finish off a low-HP player tower with a damaging spell!
      const spellFinishIdx = this._findBestHandCard(hand, elixir, [
        'rocket', 'fireball', 'poison', 'arrows', 'the_log', 'ink_stamp', 'zap',
      ]);
      if (spellFinishIdx !== -1) {
        const spCard = D.CARD_MAP[hand[spellFinishIdx]];
        const towerDmg = (spCard.damage || 0) * (spCard.crownMult || 0.32);
        for (let i = 0; i < this.towers.length; i++) {
          const t = this.towers[i];
          if (t.alive && t.team === 'player' && towerDmg > 0 && t.hp <= towerDmg + 12) {
            const ty = spCard.id === 'the_log' ? Math.max(16.0, t.y - 4.5) : t.y;
            if (tryPlayClamped(spellFinishIdx, t.x, ty)) return;
          }
        }
      }

      // 3. Proactive push when elixir is healthy
      const pushThreshold = this.aiArchetype.style === 'cycle' || this.aiArchetype.style === 'bait'
        ? 6.2
        : this.aiArchetype.style === 'beatdown' || this.aiArchetype.style === 'air'
          ? 8.2
          : 7.2;

      if (elixir < pushThreshold && elixir < 9.5) return;

      // Pick weaker player wing lane
      const pLeft = this.getTower('player', 'wing', 'left');
      const pRight = this.getTower('player', 'wing', 'right');
      let lane = this.aiPreferredLane;
      if (pLeft && pLeft.alive && pRight && pRight.alive) {
        lane = pLeft.hp <= pRight.hp ? 'left' : 'right';
      } else if (pLeft && pLeft.alive) {
        lane = 'left';
      } else if (pRight && pRight.alive) {
        lane = 'right';
      }

      const laneX = lane === 'left' ? D.LEFT_BRIDGE_X : D.RIGHT_BRIDGE_X;
      const targetTower = (lane === 'left' ? pLeft : pRight) || this.getTower('player', 'king');

      // Support an existing push (troops, Rage, or Freeze on tower!)
      const ownPush = this.units.find(
        (u) => u.alive && u.team === 'enemy' && !u.isBuilding && u.y >= 11.5
      );
      if (ownPush) {
        // Rage friendly attackers crossing into player half
        if (ownPush.y >= 16.5) {
          const rageIdx = this._findBestHandCard(hand, elixir, ['rage']);
          if (rageIdx !== -1 && tryPlayClamped(rageIdx, ownPush.x, Math.min(28, ownPush.y + 1.5))) return;

          // Freeze player tower + defenders when push is right on top of tower!
          if (targetTower && targetTower.alive && dist(ownPush.x, ownPush.y, targetTower.x, targetTower.y) <= 4.5) {
            const freezeIdx = this._findBestHandCard(hand, elixir, ['freeze']);
            if (freezeIdx !== -1 && tryPlayClamped(freezeIdx, targetTower.x, targetTower.y)) return;
          }
        }

        const supIdx = this._findBestHandCard(hand, elixir, [
          'balloon', 'witch', 'wizard', 'chang_cannon', 'musketeer', 'electro_wizard',
          'ice_wizard', 'magic_archer', 'drake', 'mega_minion', 'archers', 'minions',
          'bandit', 'dark_prince', 'fire_spirits', 'ice_spirit',
        ]);
        if (supIdx !== -1) {
          const sx = clamp(ownPush.x + (Math.random() - 0.5) * 1.4, 2.0, 16.0);
          const sy = clamp(ownPush.y - 2.2, 4.5, 13.8);
          if (tryPlayClamped(supIdx, sx, sy)) return;
        }
      }

      // Launch Chang Barrel directly on player's target tower!
      const barrelIdx = this._findBestHandCard(hand, elixir, ['goblin_barrel']);
      if (barrelIdx !== -1 && targetTower && targetTower.alive) {
        if (tryPlayClamped(barrelIdx, targetTower.x, targetTower.y)) return;
      }

      // Siege buildings (Mortar / X-Bow) right behind the river!
      const siegeIdx = this._findBestHandCard(hand, elixir, ['xbow', 'mortar']);
      if (siegeIdx !== -1) {
        if (tryPlayClamped(siegeIdx, laneX, 13.6)) return;
      }

      // Otherwise start a fresh push from the full 50-card pool
      const openerIdx = this._findBestHandCard(hand, elixir, [
        'golem', 'lava_hound', 'pekka', 'mega_knight', 'grand_chang', 'colossus',
        'giant_skeleton', 'sparky', 'prince', 'dark_prince', 'runner', 'balloon',
        'bowler', 'witch', 'chang_cannon', 'knight', 'valkyrie', 'bandit', 'drake',
        'barbarians', 'musketeer', 'magic_archer', 'archers', 'goblin_gang', 'guards',
        'mega_minion', 'tombstone', 'ice_spirit', 'fire_spirits', 'skeletons',
      ]);
      if (openerIdx !== -1) {
        const c = D.CARD_MAP[hand[openerIdx]];
        let px = laneX + (Math.random() - 0.5) * 0.8;
        let py = 13.4;
        if (c.heavy || c.id === 'sparky' || c.id === 'witch') {
          py = 4.6; // Build heavy push from behind King Tower
          px = lane === 'left' ? 6.8 : 11.2;
        } else if (c.id === 'runner' || c.id === 'balloon') {
          py = 14.1; // Right at the river edge!
          px = lane === 'left' ? 2.2 : 15.8;
        } else if (c.id === 'tombstone') {
          py = 10.6;
          px = lane === 'left' ? 8.0 : 10.0;
        } else if (c.range > 4.5) {
          py = 9.8;
        }
        tryPlayClamped(openerIdx, clamp(px, 1.8, 16.2), py);
        return;
      }

      // Final fallback at max elixir: play any affordable non-reactive card so AI never stalls
      if (elixir >= 9.6) {
        for (let i = 0; i < hand.length; i++) {
          const c = D.CARD_MAP[hand[i]];
          if (!c || c.cost > elixir) continue;
          const px = c.type === 'spell' && targetTower ? targetTower.x : laneX;
          const py = c.type === 'spell' && targetTower ? targetTower.y : 12.5;
          if (tryPlayClamped(i, px, py)) return;
        }
      }
    }

    _findBestHandCard(hand, elixir, preferredIds) {
      for (let p = 0; p < preferredIds.length; p++) {
        const id = preferredIds[p];
        const idx = hand.indexOf(id);
        if (idx !== -1 && D.CARD_MAP[id] && D.CARD_MAP[id].cost <= elixir) {
          return idx;
        }
      }
      return -1;
    }
  }

  global.CREngine = {
    MatchEngine,
  };
})(typeof window !== 'undefined' ? window : globalThis);
