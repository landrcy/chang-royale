/* ==========================================================================
   Chang Royale — Core Real-Time Arena Simulation Engine
   Authentic Clash Royale mechanics: 18x32 grid, Wing/King wake-up, pocket
   deploy, bridge routing, river jump, air/ground, ramping Inferno, Grand
   Chang charge-cleave, 2x Elixir, Sudden Death OT, Tiebreaker & smart AI.
   ========================================================================== */

(function (global) {
  'use strict';

  const D = global.CRData;
  const Audio = global.CRAudio;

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

  class MatchEngine {
    constructor(options) {
      const opts = options || {};
      this.mode = opts.mode || 'standard'; // 'standard' | 'double' | 'draft'
      this.arena = opts.arena || D.ARENAS[0];
      this.aiArchetype = opts.aiArchetype || D.AI_ARCHETYPES[0];
      this.aiSkill = typeof opts.aiSkill === 'number' ? opts.aiSkill : this.arena.aiSkill;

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
      this.effects = [];
      this.rubble = [];
      this.banners = [];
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

    playCard(team, handIndex, gx, gy) {
      if (this.phase === 'ended' || this.paused) return false;
      const side = this.sides[team];
      if (!side || handIndex < 0 || handIndex >= side.hand.length) return false;
      const cardId = side.hand[handIndex];
      const card = D.CARD_MAP[cardId];
      if (!card) return false;

      if (side.elixir + 1e-6 < card.cost) {
        if (team === 'player') Audio.playInvalid();
        return false;
      }

      if (!this.canPlaceCard(team, cardId, gx, gy)) {
        if (team === 'player') Audio.playInvalid();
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

      if (team === 'player') {
        Audio.playDeploy(card.signature);
      }

      return true;
    }

    _spawnFromCard(team, card, gx, gy) {
      const count = card.count || 1;
      const offsets = this._formationOffsets(count, card.radius);
      const dirY = team === 'player' ? -1 : 1;

      for (let i = 0; i < count; i++) {
        const ox = offsets[i][0];
        const oy = offsets[i][1] * dirY;
        const x = clamp(gx + ox, 0.7, D.GRID_COLS - 0.7);
        let y = clamp(gy + oy, 0.7, D.GRID_ROWS - 0.7);
        if (!card.flying && y > D.RIVER_TOP - 0.15 && y < D.RIVER_BOTTOM + 0.15) {
          y = team === 'player' ? D.RIVER_BOTTOM + 0.25 : D.RIVER_TOP - 0.25;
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
          alive: true,
          deployTimer: card.deployTime || 1.0,
          deployMax: card.deployTime || 1.0,
          lifetime: card.lifetime || 0,
          maxLifetime: card.lifetime || 0,
          attackCd: 0.15,
          stunTimer: 0,
          hitFlash: 0,
          swingAnim: 0,
          recoil: 0,
          facing: team === 'player' ? -Math.PI / 2 : Math.PI / 2,
          targetId: null,
          // Movement & special states
          moveDist: 0,
          charging: false,
          jumping: false,
          jumpProgress: 0,
          jumpStartY: 0,
          jumpEndY: 0,
          // Inferno ramping beam
          beamTargetId: null,
          beamTime: 0,
          beamTier: 0,
          wingPhase: Math.random() * Math.PI * 2,
          walkPhase: Math.random() * Math.PI * 2,
          wheelRot: 0,
        };
        this.units.push(u);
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
    }

    _formationOffsets(count, radius) {
      if (count === 1) return [[0, 0]];
      if (count === 2) return [[-0.65, 0], [0.65, 0]];
      if (count === 3) return [[0, -0.55], [-0.62, 0.42], [0.62, 0.42]];
      // Swarm (e.g. 8 Bone Swarm) in a clean tight circular cluster
      const out = [];
      const ringR = Math.max(0.85, radius * 3.2);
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
      if (card.id === 'arrows') Audio.playArrowsVolley();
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
      const clampedDt = Math.min(dt, 0.05);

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

      this._updateAI(clampedDt);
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
        Audio.playDoubleElixir();
      }

      const gain = baseRate * mult * dt;
      ['player', 'enemy'].forEach((team) => {
        const s = this.sides[team];
        s.elixir = Math.min(10, s.elixir + gain);
        const whole = Math.floor(s.elixir);
        if (team === 'player' && whole > s.lastWholeElixir) {
          Audio.playElixirTick(whole);
        }
        s.lastWholeElixir = whole;
      });

      if (this.phase === 'tiebreaker') {
        // Rapidly drain all standing towers until one collapses
        const drain = 260 * dt;
        let lowest = null;
        for (let i = 0; i < this.towers.length; i++) {
          const t = this.towers[i];
          if (!t.alive) continue;
          t.hp -= drain;
          if (!lowest || t.hp < lowest.hp) lowest = t;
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
            Audio.playOvertime();
          }
        } else if (this.phase === 'overtime') {
          // Enter Tiebreaker
          this.phase = 'tiebreaker';
          this._addBanner('TIEBREAKER', 'LOWEST TOWER FALLS', 'danger');
          Audio.playOvertime();
        }
      }
    }

    _finishMatch(winner, reason) {
      if (this.phase === 'ended') return;
      this.phase = 'ended';
      this.winner = winner;
      this.endReason = reason || '';
      Audio.playMatchEnd(winner === 'player' ? 'win' : winner === 'enemy' ? 'loss' : 'draw');
    }

    _damageTower(tower, amount, attackerTeam) {
      if (!tower.alive || amount <= 0) return;
      tower.hp = Math.max(0, tower.hp - amount);
      tower.hitFlash = 0.14;
      if (attackerTeam === 'player') this.stats.playerDamageDealt += amount;
      else if (attackerTeam === 'enemy') this.stats.enemyDamageDealt += amount;

      // Wake sleeping King Tower on any hit
      if (tower.kind === 'king' && !tower.awake) {
        tower.awake = true;
        Audio.playTowerWake();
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
          Audio.playTowerWake();
        }
      }

      // Architectural rubble scatter + shockwave
      this.shake = Math.max(this.shake, tower.kind === 'king' ? 14 : 9);
      this.hitstop = tower.kind === 'king' ? 0.08 : 0.045;
      Audio.playTowerFall(tower.team === 'player');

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

    _damageUnit(unit, amount, attackerTeam, knockDirX, knockDirY, knockDist, stunDur) {
      if (!unit.alive) return;
      unit.hp -= amount;
      unit.hitFlash = 0.12;
      if (attackerTeam === 'player') this.stats.playerDamageDealt += amount;
      else if (attackerTeam === 'enemy') this.stats.enemyDamageDealt += amount;

      if (stunDur && stunDur > 0) {
        unit.stunTimer = Math.max(unit.stunTimer, stunDur);
        unit.charging = false;
        unit.moveDist = 0;
        unit.beamTime = 0;
        unit.beamTier = 0;
      }

      if (knockDist && knockDist > 0 && !unit.isBuilding && unit.cardId !== 'colossus') {
        const massMult = unit.cardId === 'grand_chang' ? 0.35 : 1.0;
        unit.x = clamp(unit.x + knockDirX * knockDist * massMult, 0.7, D.GRID_COLS - 0.7);
        unit.y = clamp(unit.y + knockDirY * knockDist * massMult, 0.7, D.GRID_ROWS - 0.7);
      }

      if (unit.hp <= 0) {
        unit.alive = false;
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
        if (!t.awake) continue;
        if (t.stunTimer > 0) {
          t.stunTimer = Math.max(0, t.stunTimer - dt);
          continue;
        }
        if (t.attackCd > 0) {
          t.attackCd -= dt;
          continue;
        }

        // Find closest living enemy unit within range
        let best = null;
        let bestD = Infinity;
        for (let j = 0; j < this.units.length; j++) {
          const u = this.units[j];
          if (!u.alive || u.team === t.team || u.deployTimer > 0) continue;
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
          if (t.kind === 'king') Audio.playCannon();
          else Audio.playArrow();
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
      if (other.deployTimer > 0) return false;
      if (mode === 'buildings') return Boolean(other.isBuilding);
      if (mode === 'ground') return !other.card.flying;
      return true; // 'both'
    }

    _selectTarget(unit) {
      let best = null;
      let bestDist = Infinity;

      // Scan units & buildings inside sight
      for (let i = 0; i < this.units.length; i++) {
        const o = this.units[i];
        if (!this._canUnitTarget(unit, o)) continue;
        const d = dist(unit.x, unit.y, o.x, o.y) - o.radius - unit.radius;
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
        if (d <= unit.card.sight && d < bestDist) {
          bestDist = d;
          best = { type: 'tower', ref: t, dist: d };
        }
      }

      return best;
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

    _updateUnits(dt) {
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (!u.alive) continue;

        if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
        if (u.swingAnim > 0) u.swingAnim = Math.max(0, u.swingAnim - dt * 2.6);
        if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 4.2);
        if (u.card.flying) u.wingPhase += dt * 10.5;

        // Deploy clock
        if (u.deployTimer > 0) {
          u.deployTimer = Math.max(0, u.deployTimer - dt);
          continue;
        }

        // Building lifetime decay
        if (u.isBuilding && u.maxLifetime > 0) {
          u.lifetime -= dt;
          u.hp -= (u.maxHp / u.maxLifetime) * dt;
          if (u.hp <= 0 || u.lifetime <= 0) {
            u.alive = false;
            this.effects.push({
              kind: 'poof',
              team: u.team,
              x: u.x,
              y: u.y,
              z: 0,
              radius: u.radius * 1.4,
              age: 0,
              dur: 0.35,
            });
            continue;
          }
        }

        // Stun lock
        if (u.stunTimer > 0) {
          u.stunTimer = Math.max(0, u.stunTimer - dt);
          u.beamTargetId = null;
          u.beamTime = 0;
          u.beamTier = 0;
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
          }
          continue;
        }

        if (u.attackCd > 0) u.attackCd -= dt;

        // Acquire or validate target
        let target = this._selectTarget(u);
        const effRange = u.card.range;

        if (target && target.dist <= effRange) {
          // Stop and attack!
          const ref = target.ref;
          u.facing = Math.atan2(ref.y - u.y, ref.x - u.x);

          if (u.card.attackType === 'beam') {
            this._handleBeamAttack(u, target, dt);
          } else if (u.attackCd <= 0) {
            this._performAttack(u, target);
          }
          continue;
        }

        // Reset beam if out of range
        if (u.card.attackType === 'beam') {
          u.beamTargetId = null;
          u.beamTime = 0;
          u.beamTier = 0;
        }

        // Buildings don't move
        if (u.isBuilding || u.card.speed <= 0) continue;

        // Move toward target if within sight, else march toward lane tower/bridge
        let goalX, goalY;
        if (target) {
          // Ensure ground unit doesn't try to wade through water to chase a target on the other bank
          const crossWater =
            !u.card.flying &&
            !u.card.canJumpRiver &&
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

          // Grand Chang charge build-up
          const spd = u.charging ? u.card.speed * (u.card.chargeSpeedMult || 1.65) : u.card.speed;
          const stepLen = Math.min(len, spd * dt);
          let nx = u.x + vx * stepLen;
          let ny = u.y + vy * stepLen;

          // Bridge Runner river jump trigger
          if (u.card.canJumpRiver) {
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
              continue;
            }
          }

          // Enforce river bank for regular ground units
          if (!u.card.flying && !u.card.canJumpRiver) {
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
          u.walkPhase += moved * (u.cardId === 'skeletons' ? 8.5 : u.cardId === 'colossus' ? 4.4 : 6.4);

          if (u.card.chargeDist) {
            u.moveDist += moved;
            if (!u.charging && u.moveDist >= u.card.chargeDist) {
              u.charging = true;
            }
          }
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

      if (card.attackType === 'ranged') {
        const ref = target.ref;
        this.projectiles.push({
          id: this.nextEntityId++,
          team: u.team,
          style: card.projStyle || 'arrow',
          x: u.x + Math.cos(u.facing) * (u.radius * 0.7),
          y: u.y + Math.sin(u.facing) * (u.radius * 0.7),
          z: u.z + 0.45,
          tx: ref.x,
          ty: ref.y,
          targetType: target.type,
          targetId: ref.id,
          speed: card.projSpeed || 13,
          damage: card.damage,
          splashRadius: card.splashRadius || 0,
          targets: card.targets,
        });
        if (card.id === 'chang_cannon' || card.id === 'cannon') Audio.playCannon();
        else Audio.playArrow();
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
        Audio.playHit(true);
        return;
      }

      if (card.attackType === 'cleave') {
        // Grand Chang cleave (2x damage + shockwave if charged!)
        const charged = u.charging;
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
          Audio.playChargeImpact();
        } else {
          Audio.playHit(true);
        }
        return;
      }

      // Standard single-target melee hit
      if (target.type === 'tower') {
        this._damageTower(target.ref, card.damage, u.team);
      } else {
        this._damageUnit(target.ref, card.damage, u.team);
      }
      this.effects.push({
        kind: 'slash',
        team: u.team,
        x: target.ref.x,
        y: target.ref.y,
        angle: u.facing,
        age: 0,
        dur: 0.18,
      });
      Audio.playHit(card.damage >= 130);
    }

    _applyAreaDamage(team, cx, cy, radius, damage, targetsMode, knockDist, stunDur, crownMult) {
      const cMult = typeof crownMult === 'number' ? crownMult : 1.0;

      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (!u.alive || u.team === team || u.deployTimer > 0) continue;
        if (targetsMode === 'ground' && u.card.flying) continue;
        const d = dist(cx, cy, u.x, u.y);
        if (d <= radius + u.radius) {
          const kx = d > 0.01 ? (u.x - cx) / d : 0;
          const ky = d > 0.01 ? (u.y - cy) / d : (team === 'player' ? -1 : 1);
          this._damageUnit(u, damage, team, kx, ky, knockDist, stunDur);
        }
      }

      for (let i = 0; i < this.towers.length; i++) {
        const t = this.towers[i];
        if (!t.alive || t.team === team) continue;
        if (dist(cx, cy, t.x, t.y) <= radius + t.radius) {
          this._damageTower(t, Math.round(damage * cMult), team);
          if (stunDur > 0) t.stunTimer = Math.max(t.stunTimer, stunDur);
        }
      }
    }

    _separateUnits(dt) {
      const n = this.units.length;
      for (let i = 0; i < n; i++) {
        const a = this.units[i];
        if (!a.alive || a.jumping) continue;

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
          if (!b.alive || b.jumping) continue;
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
        const target = this._findEntityById(p.targetType, p.targetId);
        if (target) {
          p.tx = target.x;
          p.ty = target.y;
        }
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const d = Math.hypot(dx, dy);
        const step = p.speed * dt;
        if (d <= step + 0.15) {
          // Impact!
          if (p.splashRadius > 0) {
            this._applyAreaDamage(p.team, p.tx, p.ty, p.splashRadius, p.damage, p.targets, 0, 0, 1.0);
            this.effects.push({
              kind: p.style === 'chang_shell' ? 'chang_blast' : 'splash_blast',
              team: p.team,
              x: p.tx,
              y: p.ty,
              radius: p.splashRadius,
              age: 0,
              dur: 0.34,
            });
            if (p.style === 'chang_shell') {
              this.shake = Math.max(this.shake, 3.2);
              Audio.playHit(true);
            }
          } else if (target) {
            if (p.targetType === 'tower') {
              this._damageTower(target, p.damage, p.team);
            } else {
              this._damageUnit(target, p.damage, p.team);
            }
          }
          this.projectiles.splice(i, 1);
        } else {
          p.x += (dx / d) * step;
          p.y += (dy / d) * step;
          p.angle = Math.atan2(dy, dx);
        }
      }
    }

    _updateSpells(dt) {
      for (let i = this.spells.length - 1; i >= 0; i--) {
        const sp = this.spells[i];
        sp.age += dt;
        if (sp.age >= sp.travelTime) {
          const card = sp.card;
          this._applyAreaDamage(
            sp.team,
            sp.tx,
            sp.ty,
            card.spellRadius,
            card.damage,
            card.targets,
            card.knockback || 0,
            card.stunDuration || 0,
            card.crownMult || 0.35
          );

          if (card.id === 'fireball') {
            this.effects.push({
              kind: 'fireball_blast',
              team: sp.team,
              x: sp.tx,
              y: sp.ty,
              radius: card.spellRadius,
              age: 0,
              dur: 0.52,
            });
            this.shake = Math.max(this.shake, 7.5);
            Audio.playFireball();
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
            this.shake = Math.max(this.shake, 6.2);
            Audio.playInkStamp();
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
       Smart, Fair AI Opponent (uses real elixir & 4-card hand rotation)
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

      // 1. Assess incoming player threats in enemy half or approaching river
      const threats = this.units.filter((u) => u.alive && u.team === 'player' && u.y < 19.5);
      if (threats.length > 0) {
        // Sort by most urgent (closest to enemy towers)
        threats.sort((a, b) => a.y - b.y);
        const lead = threats[0];
        const laneX = lead.x < 9.0 ? D.LEFT_BRIDGE_X : D.RIGHT_BRIDGE_X;

        // Check for spell value on clusters (3+ units within 2.8 tiles)
        const cluster = threats.filter((u) => dist(u.x, u.y, lead.x, lead.y) <= 2.9);
        if (cluster.length >= 3) {
          const spellIdx = this._findBestHandCard(hand, elixir, ['arrows', 'fireball', 'ink_stamp']);
          if (spellIdx !== -1) {
            const cx = cluster.reduce((s, u) => s + u.x, 0) / cluster.length;
            const cy = cluster.reduce((s, u) => s + u.y, 0) / cluster.length;
            if (this.playCard('enemy', spellIdx, cx, Math.max(2.0, cy - 0.4))) return;
          }
        }

        // Defend building-targeters (Colossus / Bridge Runner) with building pull or tank-buster
        if (lead.card.targets === 'buildings') {
          const bIdx = this._findBestHandCard(hand, elixir, ['inferno', 'cannon']);
          if (bIdx !== -1) {
            const px = lead.x < 9.0 ? 8.2 : 9.8;
            if (this.playCard('enemy', bIdx, px, 10.6)) return;
          }
          const kIdx = this._findBestHandCard(hand, elixir, ['automaton', 'skeletons', 'minions', 'grand_chang', 'knight']);
          if (kIdx !== -1) {
            if (this.playCard('enemy', kIdx, clamp(lead.x, 2.2, 15.8), clamp(lead.y - 2.0, 4.5, 13.8))) return;
          }
        }

        // Defend air units
        if (lead.card.flying) {
          const aIdx = this._findBestHandCard(hand, elixir, ['musketeer', 'archers', 'wizard', 'minions', 'drake', 'inferno']);
          if (aIdx !== -1) {
            if (this.playCard('enemy', aIdx, clamp(laneX + (lead.x < 9 ? 1.5 : -1.5), 2, 16), clamp(lead.y - 3.6, 5.2, 13.5))) return;
          }
        }

        // Defend swarms with splash
        if (cluster.length >= 2) {
          const spIdx = this._findBestHandCard(hand, elixir, ['valkyrie', 'wizard', 'drake', 'chang_cannon', 'ink_stamp', 'arrows']);
          if (spIdx !== -1) {
            const c = D.CARD_MAP[hand[spIdx]];
            const py = c.type === 'spell' ? lead.y : clamp(lead.y - (c.range > 3 ? 3.5 : 1.6), 5.0, 14.0);
            if (this.playCard('enemy', spIdx, clamp(lead.x, 2.0, 16.0), py)) return;
          }
        }

        // General defensive response
        const defIdx = this._findBestHandCard(hand, elixir, ['knight', 'valkyrie', 'automaton', 'musketeer', 'archers', 'skeletons', 'grand_chang', 'chang_cannon', 'cannon']);
        if (defIdx !== -1) {
          const c = D.CARD_MAP[hand[defIdx]];
          const dy = c.range > 3.5 ? -3.8 : -1.8;
          const py = clamp(lead.y + dy, 5.2, 14.0);
          const px = clamp(lead.x + (Math.random() - 0.5) * 1.4, 2.0, 16.0);
          if (this.playCard('enemy', defIdx, px, py)) return;
        }
      }

      // 2. Finish off a low-HP player tower with a spell!
      const spellFinishIdx = this._findBestHandCard(hand, elixir, ['fireball', 'arrows', 'ink_stamp']);
      if (spellFinishIdx !== -1) {
        const spCard = D.CARD_MAP[hand[spellFinishIdx]];
        const towerDmg = spCard.damage * (spCard.crownMult || 0.35);
        for (let i = 0; i < this.towers.length; i++) {
          const t = this.towers[i];
          if (t.alive && t.team === 'player' && t.hp <= towerDmg + 12) {
            if (this.playCard('enemy', spellFinishIdx, t.x, t.y)) return;
          }
        }
      }

      // 3. Proactive push when elixir is healthy
      const pushThreshold = this.aiArchetype.style === 'cycle'
        ? 6.4
        : this.aiArchetype.style === 'beatdown'
          ? 8.3
          : 7.4;

      if (elixir < pushThreshold && elixir < 9.5) return;

      // Pick weaker player wing lane (or alternate occasionally)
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

      // Check if AI already has a tank marching in enemy half -> support it!
      const ownTank = this.units.find(
        (u) => u.alive && u.team === 'enemy' && (u.cardId === 'colossus' || u.cardId === 'grand_chang' || u.cardId === 'knight' || u.cardId === 'valkyrie')
      );
      if (ownTank) {
        const supIdx = this._findBestHandCard(hand, elixir, ['wizard', 'chang_cannon', 'musketeer', 'drake', 'archers', 'minions']);
        if (supIdx !== -1) {
          const sx = clamp(ownTank.x + (Math.random() - 0.5) * 1.4, 2.0, 16.0);
          const sy = clamp(ownTank.y - 2.2, 4.5, 13.8);
          if (this.playCard('enemy', supIdx, sx, sy)) return;
        }
      }

      // Otherwise start a fresh push
      const openerIdx = this._findBestHandCard(hand, elixir, [
        'grand_chang', 'colossus', 'runner', 'chang_cannon', 'knight', 'valkyrie', 'drake', 'musketeer', 'archers',
      ]);
      if (openerIdx !== -1) {
        const c = D.CARD_MAP[hand[openerIdx]];
        let px = laneX + (Math.random() - 0.5) * 0.8;
        let py = 13.4;
        if (c.id === 'colossus' || c.id === 'grand_chang') {
          py = 4.6; // Build push from behind King Tower
          px = lane === 'left' ? 6.8 : 11.2;
        } else if (c.id === 'runner') {
          py = 14.1; // Right at the river edge for bridge jump!
          px = lane === 'left' ? 2.0 : 16.0;
        } else if (c.id === 'chang_cannon' || c.id === 'musketeer' || c.id === 'archers') {
          py = 9.8;
        }
        this.playCard('enemy', openerIdx, clamp(px, 1.8, 16.2), py);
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
})(window);
