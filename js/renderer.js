/* ==========================================================================
   Chang Royale — 2.5D Architectural Paper & Ink Canvas Renderer
   Dual-theme parity (Paper light / Ink dark), crisp linework, 3-tone
   extruded towers, readable air/ground silhouettes, tactical placement HUD.
   ========================================================================== */

(function (global) {
  'use strict';

  const D = global.CRData;

  const PALETTES = {
    paper: {
      bg: '#f5f4ef',
      board: '#f8f7f2',
      boardAlt: '#f1efe8',
      plinth: '#e7e4da',
      plinthSide: '#d6d2c5',
      grid: 'rgba(22, 23, 26, 0.065)',
      laneLine: 'rgba(22, 23, 26, 0.14)',
      ink: '#16171a',
      inkSoft: 'rgba(22, 23, 26, 0.34)',
      inkFaint: 'rgba(22, 23, 26, 0.12)',
      shadow: 'rgba(20, 22, 26, 0.14)',
      riverFill: '#e3eaf2',
      riverHatch: 'rgba(29, 78, 216, 0.13)',
      bridgeTop: '#efeade',
      bridgeSide: '#d5ceb9',
      player: '#1d4ed8',
      playerLight: '#60a5fa',
      playerDark: '#1e3a8a',
      playerTint: 'rgba(29, 78, 216, 0.14)',
      enemy: '#dc2626',
      enemyLight: '#f87171',
      enemyDark: '#991b1b',
      enemyTint: 'rgba(220, 38, 38, 0.14)',
      accent: '#6d28d9',
      gold: '#b45309',
      goldLight: '#f59e0b',
      dangerZone: 'rgba(220, 38, 38, 0.09)',
      dangerHatch: 'rgba(220, 38, 38, 0.18)',
      validBorder: 'rgba(29, 78, 216, 0.45)',
      bannerBg: '#f8f7f2',
    },
    ink: {
      bg: '#111318',
      board: '#151820',
      boardAlt: '#191d27',
      plinth: '#222735',
      plinthSide: '#181c26',
      grid: 'rgba(229, 231, 235, 0.055)',
      laneLine: 'rgba(229, 231, 235, 0.14)',
      ink: '#e5e7eb',
      inkSoft: 'rgba(229, 231, 235, 0.38)',
      inkFaint: 'rgba(229, 231, 235, 0.12)',
      shadow: 'rgba(0, 0, 0, 0.42)',
      riverFill: '#121c2c',
      riverHatch: 'rgba(56, 189, 248, 0.16)',
      bridgeTop: '#262b38',
      bridgeSide: '#171a24',
      player: '#38bdf8',
      playerLight: '#7dd3fc',
      playerDark: '#0369a1',
      playerTint: 'rgba(56, 189, 248, 0.15)',
      enemy: '#f87171',
      enemyLight: '#fca5a5',
      enemyDark: '#b91c1c',
      enemyTint: 'rgba(248, 113, 113, 0.15)',
      accent: '#a78bfa',
      gold: '#f59e0b',
      goldLight: '#fde68a',
      dangerZone: 'rgba(248, 113, 113, 0.08)',
      dangerHatch: 'rgba(248, 113, 113, 0.18)',
      validBorder: 'rgba(56, 189, 248, 0.48)',
      bannerBg: '#191d27',
    },
  };

  class ArenaRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.theme = 'paper';
      this.dpr = 1;
      this.width = 360;
      this.height = 640;
      this.boardX = 0;
      this.boardY = 0;
      this.boardW = 360;
      this.boardH = 640;
      this.tile = 20;
    }

    setTheme(theme) {
      this.theme = theme === 'ink' ? 'ink' : 'paper';
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(120, rect.width);
      const h = Math.max(180, rect.height);
      const dpr = Math.min(global.devicePixelRatio || 1, 2);

      if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
      }

      this.dpr = dpr;
      this.width = w;
      this.height = h;

      // Fit 18x32 arena cleanly with crisp architectural margin
      const padX = Math.max(6, Math.round(w * 0.025));
      const padY = Math.max(6, Math.round(h * 0.015));
      const availW = w - padX * 2;
      const availH = h - padY * 2;
      const tile = Math.min(availW / D.GRID_COLS, availH / D.GRID_ROWS);

      this.tile = tile;
      this.boardW = tile * D.GRID_COLS;
      this.boardH = tile * D.GRID_ROWS;
      this.boardX = Math.round((w - this.boardW) * 0.5);
      this.boardY = Math.round((h - this.boardH) * 0.5);
    }

    screenToGrid(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      return {
        gx: (lx - this.boardX) / this.tile,
        gy: (ly - this.boardY) / this.tile,
        inside:
          lx >= this.boardX &&
          lx <= this.boardX + this.boardW &&
          ly >= this.boardY &&
          ly <= this.boardY + this.boardH,
      };
    }

    gx(x) {
      return this.boardX + x * this.tile;
    }

    gy(y) {
      return this.boardY + y * this.tile;
    }

    render(engine, preview, timeNow) {
      const ctx = this.ctx;
      const P = PALETTES[this.theme];
      const t = this.tile;
      const animT = (timeNow || performance.now()) * 0.001;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Outer drafting table backdrop
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle screen shake
      if (engine && engine.shake > 0.1) {
        const mag = engine.shake * (t / 24);
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // 1. Arena plinth & grid
      this._drawArena(ctx, P, engine, animT);

      // 2. Placement preview zone overlay (under units so units stay legible)
      if (engine && preview && preview.card) {
        this._drawPlacementZones(ctx, P, engine, preview);
      }

      // 3. Rubble from fallen towers
      if (engine && engine.rubble.length) {
        this._drawRubble(ctx, P, engine.rubble);
      }

      // 4. Ground entities sorted by Y for true 2.5D overlap
      if (engine) {
        const groundItems = [];
        for (let i = 0; i < engine.towers.length; i++) {
          const tw = engine.towers[i];
          if (tw.alive) groundItems.push({ kind: 'tower', y: tw.y, ref: tw });
        }
        for (let i = 0; i < engine.units.length; i++) {
          const u = engine.units[i];
          if (u.alive && !u.card.flying) groundItems.push({ kind: 'unit', y: u.y, ref: u });
        }
        groundItems.sort((a, b) => a.y - b.y);

        for (let i = 0; i < groundItems.length; i++) {
          const item = groundItems[i];
          if (item.kind === 'tower') this._drawTower(ctx, P, item.ref);
          else this._drawUnit(ctx, P, item.ref, engine);
        }

        // 5. Inferno beams (above ground units)
        this._drawBeams(ctx, P, engine);

        // 6. Flying units (hovering above ground with clear shadows!)
        const airUnits = engine.units.filter((u) => u.alive && u.card.flying);
        airUnits.sort((a, b) => a.y - b.y);
        for (let i = 0; i < airUnits.length; i++) {
          this._drawUnit(ctx, P, airUnits[i], engine);
        }

        // 7. Projectiles & in-flight spells
        this._drawProjectiles(ctx, P, engine.projectiles);
        this._drawSpells(ctx, P, engine.spells);

        // 8. Sculptural vector VFX
        this._drawEffects(ctx, P, engine.effects);

        // 9. Cursor placement ghost (on top of everything!)
        if (preview && preview.card && preview.hasCursor) {
          this._drawPlacementCursor(ctx, P, engine, preview);
        }

        // 10. Clean architectural event banners
        if (engine.banners.length) {
          this._drawBanners(ctx, P, engine.banners);
        }
      }

      ctx.restore();
    }

    _drawArena(ctx, P, engine, animT) {
      const x0 = this.boardX;
      const y0 = this.boardY;
      const w = this.boardW;
      const h = this.boardH;
      const t = this.tile;
      const arena = (engine && engine.arena) || D.ARENAS[0];

      // Subtle architectural drop plinth
      ctx.fillStyle = P.shadow;
      ctx.fillRect(x0 + 3, y0 + 3, w, h);

      // Main board sheet
      ctx.fillStyle = P.board;
      ctx.fillRect(x0, y0, w, h);

      // Subtle alternating architectural floor bands (checkerboard strips by arena style)
      ctx.fillStyle = P.boardAlt;
      for (let r = 0; r < D.GRID_ROWS; r++) {
        if (r === D.RIVER_TOP || r === D.RIVER_TOP + 1) continue;
        for (let c = 0; c < D.GRID_COLS; c++) {
          if ((r + c) % 2 === 0) {
            ctx.fillRect(x0 + c * t, y0 + r * t, t, t);
          }
        }
      }

      // Arena-specific architectural markings
      ctx.strokeStyle = P.laneLine;
      ctx.lineWidth = 1;
      if (arena.id === 'ink_court') {
        // Courtyard framed inner squares
        ctx.strokeRect(x0 + t * 1.2, y0 + t * 1.2, w - t * 2.4, t * 12.6);
        ctx.strokeRect(x0 + t * 1.2, y0 + t * 18.2, w - t * 2.4, t * 12.6);
      } else if (arena.id === 'grand_chang') {
        // Double-framed grand court + corner chamfers
        ctx.strokeRect(x0 + t * 0.7, y0 + t * 0.7, w - t * 1.4, h - t * 1.4);
        ctx.strokeRect(x0 + t * 1.15, y0 + t * 1.15, w - t * 2.3, h - t * 2.3);
      }

      // Hairline tile grid
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let c = 1; c < D.GRID_COLS; c++) {
        const px = x0 + c * t;
        ctx.moveTo(px, y0);
        ctx.lineTo(px, y0 + h);
      }
      for (let r = 1; r < D.GRID_ROWS; r++) {
        const py = y0 + r * t;
        ctx.moveTo(x0, py);
        ctx.lineTo(x0 + w, py);
      }
      ctx.stroke();

      // Subtle dashed lane marching guides (King -> Wing -> Bridges)
      ctx.save();
      ctx.strokeStyle = P.laneLine;
      ctx.lineWidth = 1;
      ctx.setLineDash([t * 0.22, t * 0.22]);
      ctx.beginPath();
      // Left & right lanes
      [D.LEFT_BRIDGE_X, D.RIGHT_BRIDGE_X].forEach((lx) => {
        ctx.moveTo(this.gx(lx), this.gy(6.5));
        ctx.lineTo(this.gx(lx), this.gy(25.5));
      });
      // Horizontal king connectors
      ctx.moveTo(this.gx(D.LEFT_BRIDGE_X), this.gy(6.5));
      ctx.lineTo(this.gx(9.0), this.gy(2.7));
      ctx.lineTo(this.gx(D.RIGHT_BRIDGE_X), this.gy(6.5));
      ctx.moveTo(this.gx(D.LEFT_BRIDGE_X), this.gy(25.5));
      ctx.lineTo(this.gx(9.0), this.gy(29.3));
      ctx.lineTo(this.gx(D.RIGHT_BRIDGE_X), this.gy(25.5));
      ctx.stroke();
      ctx.restore();

      // Center architectural compass / watermark stamp
      const cx = this.gx(9.0);
      const cy = this.gy(16.0);
      ctx.save();
      ctx.strokeStyle = P.inkFaint;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, t * 2.15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // River strip (rows 15..17)
      const ry = this.gy(D.RIVER_TOP);
      const rh = t * 2;
      ctx.fillStyle = P.riverFill;
      ctx.fillRect(x0, ry, w, rh);

      // Gentle animated architectural water flow lines
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, ry, w, rh);
      ctx.clip();
      ctx.strokeStyle = P.riverHatch;
      ctx.lineWidth = 1;
      const drift = (animT * t * 0.45) % (t * 2.2);
      for (let rx = x0 - t * 2; rx < x0 + w + t * 2; rx += t * 1.1) {
        ctx.beginPath();
        ctx.moveTo(rx + drift, ry + t * 0.42);
        ctx.lineTo(rx + drift + t * 0.6, ry + t * 0.42);
        ctx.moveTo(rx - drift * 0.7 + t * 0.5, ry + t * 1.0);
        ctx.lineTo(rx - drift * 0.7 + t * 1.25, ry + t * 1.0);
        ctx.moveTo(rx + drift * 0.85, ry + t * 1.58);
        ctx.lineTo(rx + drift * 0.85 + t * 0.55, ry + t * 1.58);
        ctx.stroke();
      }
      ctx.restore();

      // Crisp river embankments (extruded stone edge)
      ctx.fillStyle = P.plinthSide;
      ctx.fillRect(x0, ry, w, t * 0.18);
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(x0, ry);
      ctx.lineTo(x0 + w, ry);
      ctx.moveTo(x0, ry + rh);
      ctx.lineTo(x0 + w, ry + rh);
      ctx.stroke();

      // Center watermark text inside river center
      ctx.save();
      ctx.fillStyle = P.inkSoft;
      ctx.font = `600 ${Math.max(8, Math.round(t * 0.42))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(arena.watermark || 'CHANG ROYALE', cx, cy);
      ctx.restore();

      // Two 2.5D architectural bridges
      this._drawBridge(ctx, P, D.LEFT_BRIDGE_X, arena.bridgeStyle);
      this._drawBridge(ctx, P, D.RIGHT_BRIDGE_X, arena.bridgeStyle);

      // Outer crisp board ink border
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x0, y0, w, h);
    }

    _drawBridge(ctx, P, centerX, style) {
      const t = this.tile;
      const bw = D.BRIDGE_HALF_W * 2 * t;
      const bh = 2.32 * t;
      const bx = this.gx(centerX) - bw * 0.5;
      const by = this.gy(D.RIVER_TOP - 0.16);

      // Cast shadow onto river
      ctx.fillStyle = P.shadow;
      ctx.fillRect(bx + 3, by + 4, bw, bh);

      // Extruded side lip
      ctx.fillStyle = P.bridgeSide;
      ctx.fillRect(bx, by + bh - t * 0.22, bw, t * 0.26);

      // Deck surface
      ctx.fillStyle = P.bridgeTop;
      ctx.fillRect(bx, by, bw, bh - t * 0.16);

      // Bridge plank / arch lines
      ctx.strokeStyle = P.inkSoft;
      ctx.lineWidth = 0.9;
      const steps = style === 'arch' ? 4 : 6;
      for (let i = 1; i < steps; i++) {
        const py = by + ((bh - t * 0.16) * i) / steps;
        ctx.beginPath();
        ctx.moveTo(bx + t * 0.18, py);
        ctx.lineTo(bx + bw - t * 0.18, py);
        ctx.stroke();
      }

      // Crisp handrails on left & right edges
      ctx.fillStyle = P.plinth;
      const railW = Math.max(2.5, t * 0.18);
      ctx.fillRect(bx, by, railW, bh - t * 0.16);
      ctx.fillRect(bx + bw - railW, by, railW, bh - t * 0.16);

      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(bx, by, bw, bh - t * 0.16);
      ctx.strokeRect(bx, by, railW, bh - t * 0.16);
      ctx.strokeRect(bx + bw - railW, by, railW, bh - t * 0.16);
    }

    _drawPlacementZones(ctx, P, engine, preview) {
      const card = preview.card;
      if (card.type === 'spell') return;

      const t = this.tile;
      const x0 = this.boardX;
      const y0 = this.boardY;
      const w = this.boardW;

      const leftOpen = engine.isPocketOpen('player', 'left');
      const rightOpen = engine.isPocketOpen('player', 'right');

      // Shade enemy forbidden zone subtly with crisp diagonal architectural hatching
      ctx.save();
      ctx.beginPath();
      // Top band always forbidden (rows 0..11.2)
      ctx.rect(x0, y0, w, t * 11.2);
      // Left upper pocket if closed (rows 11.2..15)
      if (!leftOpen) ctx.rect(x0, y0 + t * 11.2, w * 0.5, t * 3.8);
      // Right upper pocket if closed (rows 11.2..15)
      if (!rightOpen) ctx.rect(x0 + w * 0.5, y0 + t * 11.2, w * 0.5, t * 3.8);
      // River strip forbidden for ground/buildings
      if (!card.flying) ctx.rect(x0, y0 + t * D.RIVER_TOP, w, t * 2);

      ctx.fillStyle = P.dangerZone;
      ctx.fill();

      ctx.clip();
      ctx.strokeStyle = P.dangerHatch;
      ctx.lineWidth = 1;
      const step = Math.max(9, t * 0.65);
      for (let sx = -hShift(this.boardH); sx < w + this.boardH; sx += step) {
        ctx.beginPath();
        ctx.moveTo(x0 + sx, y0);
        ctx.lineTo(x0 + sx - this.boardH * 0.55, y0 + this.boardH);
        ctx.stroke();
      }
      ctx.restore();

      // Highlight valid player border softly
      ctx.save();
      ctx.strokeStyle = P.validBorder;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(x0 + 2, this.gy(D.RIVER_BOTTOM + 0.15), w - 4, this.boardH - t * (D.RIVER_BOTTOM + 0.25));
      if (leftOpen) {
        ctx.strokeRect(x0 + 2, this.gy(11.2), w * 0.5 - 4, t * 3.65);
      }
      if (rightOpen) {
        ctx.strokeRect(x0 + w * 0.5 + 2, this.gy(11.2), w * 0.5 - 4, t * 3.65);
      }
      ctx.restore();
    }

    _drawPlacementCursor(ctx, P, engine, preview) {
      const card = preview.card;
      const gx = preview.gx;
      const gy = preview.gy;
      const valid = engine.canPlaceCard('player', card.id, gx, gy);
      const ready = preview.affordable !== false;
      const px = this.gx(gx);
      const py = this.gy(gy);
      const t = this.tile;

      ctx.save();
      if (!ready) ctx.globalAlpha = 0.48;
      if (card.type === 'spell') {
        const r = card.spellRadius * t;
        ctx.fillStyle = card.id === 'ink_stamp'
          ? 'rgba(109, 40, 217, 0.12)'
          : 'rgba(29, 78, 216, 0.11)';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = card.id === 'ink_stamp' ? P.accent : P.player;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.stroke();

        // Precision drafting crosshair
        ctx.setLineDash([]);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(px - 8, py);
        ctx.lineTo(px + 8, py);
        ctx.moveTo(px, py - 8);
        ctx.lineTo(px, py + 8);
        ctx.stroke();

        // Highlight enemy targets caught inside blast radius
        ctx.strokeStyle = P.enemy;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < engine.units.length; i++) {
          const u = engine.units[i];
          if (!u.alive || u.team === 'player') continue;
          if (Math.hypot(u.x - gx, u.y - gy) <= card.spellRadius + u.radius) {
            ctx.beginPath();
            ctx.arc(this.gx(u.x), this.gy(u.y) - u.z * t * 0.45, (u.radius + 0.22) * t, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        for (let i = 0; i < engine.towers.length; i++) {
          const tw = engine.towers[i];
          if (!tw.alive || tw.team === 'player') continue;
          if (Math.hypot(tw.x - gx, tw.y - gy) <= card.spellRadius + tw.radius) {
            ctx.beginPath();
            ctx.arc(this.gx(tw.x), this.gy(tw.y), (tw.radius + 0.2) * t, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      } else {
        // Troop or building ghost + range ring
        const col = valid ? P.player : P.enemy;
        if (card.range > 1.8) {
          ctx.strokeStyle = valid ? P.validBorder : P.dangerHatch;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(px, py, card.range * t, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Formation footprints
        const offsets = engine._formationOffsets(card.count || 1, card.radius);
        for (let i = 0; i < offsets.length; i++) {
          const ux = px + offsets[i][0] * t;
          const uy = py - offsets[i][1] * t;
          const ur = Math.max(5, card.radius * t);
          ctx.fillStyle = valid ? P.playerTint : P.enemyTint;
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(ux, uy, ur, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawRubble(ctx, P, rubble) {
      const t = this.tile;
      for (let i = 0; i < rubble.length; i++) {
        const rb = rubble[i];
        ctx.save();
        ctx.translate(this.gx(rb.x), this.gy(rb.y));
        ctx.rotate(rb.rot);
        ctx.fillStyle = P.plinth;
        ctx.strokeStyle = P.inkSoft;
        ctx.lineWidth = 1;
        ctx.fillRect(-rb.w * t * 0.5, -rb.h * t * 0.5, rb.w * t, rb.h * t);
        ctx.strokeRect(-rb.w * t * 0.5, -rb.h * t * 0.5, rb.w * t, rb.h * t);
        ctx.restore();
      }
    }

    _drawTower(ctx, P, tower) {
      const t = this.tile;
      const cx = this.gx(tower.x);
      const cy = this.gy(tower.y);
      const isKing = tower.kind === 'king';
      const w = (isKing ? 3.1 : 2.35) * t;
      const h = (isKing ? 2.85 : 2.2) * t;
      const elev = (isKing ? 0.65 : 0.48) * t;
      const teamCol = tower.team === 'player' ? P.player : P.enemy;
      const teamDark = tower.team === 'player' ? P.playerDark : P.enemyDark;

      const x = cx - w * 0.5;
      const y = cy - h * 0.5;

      // Cast architectural shadow
      ctx.fillStyle = P.shadow;
      ctx.fillRect(x + elev * 0.55, y + elev * 0.48, w, h);

      // Extruded front base wall (2.5D thickness)
      ctx.fillStyle = tower.hitFlash > 0 ? teamCol : P.plinthSide;
      ctx.fillRect(x, y + h - elev * 0.65, w, elev * 0.65);

      // Main roof plinth shifted up by elev * 0.65
      const ry = y - elev * 0.55;
      ctx.fillStyle = tower.hitFlash > 0 ? P.board : P.plinth;
      ctx.fillRect(x, ry, w, h);

      // Team trim band across front parapet
      const bandH = Math.max(4, t * 0.28);
      ctx.fillStyle = teamCol;
      ctx.fillRect(x, ry + h - bandH, w, bandH);

      // Crisp inner roof recess
      const inset = t * 0.28;
      ctx.fillStyle = P.board;
      ctx.fillRect(x + inset, ry + inset, w - inset * 2, h - inset * 2 - bandH * 0.5);

      // Crisp outer ink outline
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, ry, w, h);
      ctx.strokeRect(x, ry + h, w, elev * 0.65);
      ctx.strokeStyle = P.inkSoft;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + inset, ry + inset, w - inset * 2, h - inset * 2 - bandH * 0.5);

      // Corner battlements (4 architectural merlons)
      const merl = t * 0.34;
      ctx.fillStyle = P.plinth;
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 1.1;
      const corners = [
        [x - 1, ry - 1],
        [x + w - merl + 1, ry - 1],
        [x - 1, ry + h - merl - bandH + 1],
        [x + w - merl + 1, ry + h - merl - bandH + 1],
      ];
      for (let i = 0; i < corners.length; i++) {
        ctx.fillRect(corners[i][0], corners[i][1], merl, merl);
        ctx.strokeRect(corners[i][0], corners[i][1], merl, merl);
      }

      // Roof centerpiece: King "C" monogram when sleeping -> rising cannon turret when awake!
      const roofCy = ry + (h - bandH) * 0.5;
      if (isKing) {
        if (!tower.awake || tower.wakeAnim < 0.45) {
          // Minimalist Chang "C" seal embossed on roof
          ctx.fillStyle = teamCol;
          ctx.font = `700 ${Math.round(t * 1.18)}px "Space Grotesk", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('C', cx, roofCy + 1);
        } else {
          // Elevated octagonal King turret
          const rise = (tower.wakeAnim - 0.45) / 0.55;
          const tr = t * 0.68 * (0.65 + 0.35 * rise);
          ctx.save();
          ctx.translate(cx, roofCy - rise * t * 0.14);
          ctx.rotate(tower.aimAngle);
          // Barrel
          const kick = tower.recoil * t * 0.22;
          ctx.fillStyle = teamDark;
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 1.3;
          ctx.fillRect(0 - kick, -t * 0.22, t * 1.18, t * 0.44);
          ctx.strokeRect(0 - kick, -t * 0.22, t * 1.18, t * 0.44);
          // Turret cap
          ctx.fillStyle = teamCol;
          ctx.beginPath();
          ctx.arc(0, 0, tr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Tiny C crown stamp
          ctx.rotate(-tower.aimAngle);
          ctx.fillStyle = P.board;
          ctx.font = `700 ${Math.round(t * 0.68)}px "Space Grotesk", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('C', 0, 0.5);
          ctx.restore();
        }
      } else {
        // Wing Tower rotating diamond/crossbow turret
        ctx.save();
        ctx.translate(cx, roofCy);
        ctx.rotate(tower.aimAngle);
        const kick = tower.recoil * t * 0.15;
        ctx.fillStyle = teamCol;
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(t * 0.72 - kick, 0);
        ctx.lineTo(-t * 0.35 - kick, -t * 0.42);
        ctx.lineTo(-t * 0.18 - kick, 0);
        ctx.lineTo(-t * 0.35 - kick, t * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Structural damage cracks below 55% HP
      const hpRatio = tower.hp / tower.maxHp;
      if (hpRatio < 0.55) {
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.2, ry + h * 0.18);
        ctx.lineTo(x + w * 0.36, ry + h * 0.35);
        ctx.lineTo(x + w * 0.28, ry + h * 0.52);
        if (hpRatio < 0.28) {
          ctx.moveTo(x + w * 0.78, ry + h * 0.24);
          ctx.lineTo(x + w * 0.62, ry + h * 0.46);
        }
        ctx.stroke();
      }

      // Stun ring
      if (tower.stunTimer > 0) {
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, roofCy, w * 0.58, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crisp architectural HP bar + numeric label
      if (tower.awake || hpRatio < 1) {
        const barW = w * 0.96;
        const barH = Math.max(5, t * 0.26);
        const bx = cx - barW * 0.5;
        const by = ry - barH - t * 0.28;

        ctx.fillStyle = P.board;
        ctx.fillRect(bx, by, barW, barH);
        ctx.fillStyle = teamCol;
        ctx.fillRect(bx, by, barW * Math.max(0, hpRatio), barH);
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 1.1;
        ctx.strokeRect(bx, by, barW, barH);

        // Crisp numeric HP
        ctx.fillStyle = P.ink;
        ctx.font = `700 ${Math.max(8, Math.round(t * 0.42))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(String(Math.ceil(tower.hp)), cx, by - 1.5);
      }
    }

    _drawUnit(ctx, P, u, engine) {
      const t = this.tile;
      const gx = this.gx(u.x);
      const gy = this.gy(u.y);
      const lift = u.z * t * 0.55;
      const ux = gx;
      const uy = gy - lift;
      const r = u.radius * t;

      const teamCol = u.team === 'player' ? P.player : P.enemy;
      const teamLight = u.team === 'player' ? P.playerLight : P.enemyLight;
      const teamDark = u.team === 'player' ? P.playerDark : P.enemyDark;

      // Ground cast shadow (clearly separated for flying & leaping units!)
      ctx.fillStyle = P.shadow;
      ctx.beginPath();
      const shScale = u.card.flying ? 0.78 : 1.0;
      ctx.ellipse(
        gx + (u.card.flying ? t * 0.25 : t * 0.12),
        gy + (u.card.flying ? t * 0.28 : t * 0.12),
        r * 0.95 * shScale,
        r * 0.58 * shScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Deploy countdown clock ring
      if (u.deployTimer > 0) {
        const prog = 1 - u.deployTimer / u.deployMax;
        ctx.save();
        ctx.strokeStyle = teamCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(gx, gy, r * 1.35, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Grand Chang charge speed chevrons
      if (u.charging) {
        ctx.save();
        ctx.translate(ux, uy);
        ctx.rotate(u.facing + Math.PI);
        ctx.strokeStyle = P.gold;
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 2; k++) {
          const ox = r * (1.25 + k * 0.55);
          ctx.beginPath();
          ctx.moveTo(ox + t * 0.25, -r * 0.45);
          ctx.lineTo(ox, 0);
          ctx.lineTo(ox + t * 0.25, r * 0.45);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw distinct geometric silhouette per card shape
      ctx.save();
      ctx.translate(ux, uy);
      if (u.deployTimer > 0) ctx.globalAlpha = 0.65;

      const fillCol = u.hitFlash > 0 ? P.board : teamCol;
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = Math.max(1.15, t * 0.068);

      const shape = u.card.shape;
      if (shape === 'monolith') {
        // Colossus — massive 3-tone architectural block
        const w = r * 1.85;
        const h = r * 1.65;
        ctx.fillStyle = u.hitFlash > 0 ? P.board : teamDark;
        ctx.fillRect(-w * 0.5, -h * 0.25, w, h * 0.72);
        ctx.fillStyle = fillCol;
        ctx.fillRect(-w * 0.5, -h * 0.68, w, h * 0.78);
        ctx.strokeRect(-w * 0.5, -h * 0.68, w, h * 1.15);
        // Inner shoulder plates
        ctx.fillStyle = P.board;
        ctx.fillRect(-w * 0.26, -h * 0.48, w * 0.52, h * 0.24);
        ctx.strokeRect(-w * 0.26, -h * 0.48, w * 0.52, h * 0.24);
      } else if (shape === 'champion') {
        // Grand Chang — crowned armored hexagonal Champion with golden crest & cleave blade
        ctx.rotate(u.facing);
        // Cleave blade on side
        const swing = u.swingAnim * 1.1;
        ctx.save();
        ctx.rotate(-0.4 + swing);
        ctx.fillStyle = P.plinth;
        ctx.fillRect(r * 0.3, r * 0.45, r * 1.1, r * 0.28);
        ctx.strokeRect(r * 0.3, r * 0.45, r * 1.1, r * 0.28);
        ctx.restore();
        // Hex body
        this._poly(ctx, 6, r * 1.05);
        ctx.fill();
        ctx.stroke();
        // Golden Chang Crown emblem on top
        ctx.rotate(-u.facing);
        ctx.fillStyle = u.charging ? P.goldLight : P.board;
        ctx.font = `700 ${Math.max(9, Math.round(r * 1.15))}px "Space Grotesk", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('C', 0, 0.5);
      } else if (shape === 'carriage') {
        // Chang Cannon — rolling spoked siege carriage with heavy barrel
        ctx.rotate(u.facing);
        // Side wheels
        ctx.fillStyle = P.plinth;
        ctx.fillRect(-r * 0.65, -r * 1.02, r * 1.1, r * 0.28);
        ctx.strokeRect(-r * 0.65, -r * 1.02, r * 1.1, r * 0.28);
        ctx.fillRect(-r * 0.65, r * 0.74, r * 1.1, r * 0.28);
        ctx.strokeRect(-r * 0.65, r * 0.74, r * 1.1, r * 0.28);
        // Carriage frame
        ctx.fillStyle = fillCol;
        ctx.fillRect(-r * 0.85, -r * 0.68, r * 1.45, r * 1.36);
        ctx.strokeRect(-r * 0.85, -r * 0.68, r * 1.45, r * 1.36);
        // Heavy mortar barrel with recoil
        const kick = u.recoil * r * 0.35;
        ctx.fillStyle = P.goldLight;
        ctx.fillRect(-r * 0.2 - kick, -r * 0.32, r * 1.45, r * 0.64);
        ctx.strokeRect(-r * 0.2 - kick, -r * 0.32, r * 1.45, r * 0.64);
      } else if (shape === 'kite') {
        // Paper Drake — origami folded wings flapping smoothly
        ctx.rotate(u.facing);
        const flap = Math.sin(u.wingPhase) * r * 0.38;
        ctx.fillStyle = fillCol;
        ctx.beginPath();
        ctx.moveTo(r * 1.25, 0);
        ctx.lineTo(-r * 0.15, -r * 1.35 + flap);
        ctx.lineTo(-r * 0.85, -r * 0.25);
        ctx.lineTo(-r * 1.1, 0);
        ctx.lineTo(-r * 0.85, r * 0.25);
        ctx.lineTo(-r * 0.15, r * 1.35 - flap);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Center paper fold spine
        ctx.beginPath();
        ctx.moveTo(r * 1.2, 0);
        ctx.lineTo(-r * 1.0, 0);
        ctx.stroke();
      } else if (shape === 'wing') {
        // Sky Minions — crisp dart flyers
        ctx.rotate(u.facing);
        const flap = Math.sin(u.wingPhase) * r * 0.25;
        ctx.beginPath();
        ctx.moveTo(r * 1.15, 0);
        ctx.lineTo(-r * 0.65, -r * 1.1 + flap);
        ctx.lineTo(-r * 0.25, 0);
        ctx.lineTo(-r * 0.65, r * 1.1 - flap);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (shape === 'turret') {
        // Cannon Turret building
        ctx.fillStyle = P.plinth;
        this._poly(ctx, 8, r * 1.02);
        ctx.fill();
        ctx.stroke();
        ctx.rotate(u.facing);
        const kick = u.recoil * r * 0.25;
        ctx.fillStyle = fillCol;
        ctx.fillRect(-r * 0.25 - kick, -r * 0.28, r * 1.25, r * 0.56);
        ctx.strokeRect(-r * 0.25 - kick, -r * 0.28, r * 1.25, r * 0.56);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (shape === 'spire') {
        // Inferno Spire building
        ctx.fillStyle = P.plinth;
        ctx.fillRect(-r * 0.82, -r * 0.72, r * 1.64, r * 1.44);
        ctx.strokeRect(-r * 0.82, -r * 0.72, r * 1.64, r * 1.44);
        ctx.fillStyle = fillCol;
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.25);
        ctx.lineTo(r * 0.55, r * 0.35);
        ctx.lineTo(-r * 0.55, r * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Thermal lens at apex
        ctx.fillStyle = u.beamTier === 2 ? P.goldLight : u.beamTier === 1 ? P.enemyLight : P.board;
        ctx.beginPath();
        ctx.arc(0, -r * 0.95, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (shape === 'ring') {
        // Whirl Blade — armored disk with sweeping arc edge
        const spin = u.swingAnim * Math.PI * 2;
        ctx.rotate(u.facing + spin);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = P.board;
        ctx.fillRect(r * 0.55, -r * 0.45, r * 0.48, r * 0.9);
        ctx.strokeRect(r * 0.55, -r * 0.45, r * 0.48, r * 0.9);
      } else if (shape === 'hex') {
        // Automaton — sharp horned hexagon
        ctx.rotate(u.facing);
        this._poly(ctx, 6, r * 1.05);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = P.board;
        ctx.fillRect(r * 0.15, -r * 0.16, r * 0.95, r * 0.32);
        ctx.strokeRect(r * 0.15, -r * 0.16, r * 0.95, r * 0.32);
      } else if (shape === 'dart') {
        // Bridge Runner — sleek forward wedge
        ctx.rotate(u.facing);
        ctx.beginPath();
        ctx.moveTo(r * 1.25, 0);
        ctx.lineTo(-r * 0.85, -r * 0.85);
        ctx.lineTo(-r * 0.42, 0);
        ctx.lineTo(-r * 0.85, r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (shape === 'prism') {
        // Ink Mage — diamond + orbiting ink orb
        ctx.rotate(u.facing);
        this._poly(ctx, 4, r * 1.05);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = P.board;
        ctx.beginPath();
        ctx.arc(r * 0.78, 0, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (shape === 'rifle') {
        // Musketeer — crisp circle + long barrel
        ctx.rotate(u.facing);
        ctx.fillStyle = P.plinth;
        ctx.fillRect(0, -r * 0.18, r * 1.45, r * 0.36);
        ctx.strokeRect(0, -r * 0.18, r * 1.45, r * 0.36);
        ctx.fillStyle = fillCol;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (shape === 'chevron') {
        // Archers — clean triangle + bow arc
        ctx.rotate(u.facing);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(r * 0.2, 0, r * 0.95, -0.8, 0.8);
        ctx.stroke();
      } else if (shape === 'dot') {
        // Bone Swarm — crisp tiny inked skull circles
        ctx.fillStyle = u.hitFlash > 0 ? teamLight : P.board;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = teamCol;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        // Knight (shielded vanguard)
        ctx.rotate(u.facing);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Shield bar in front
        ctx.fillStyle = P.board;
        ctx.fillRect(r * 0.48, -r * 0.56, r * 0.36, r * 1.12);
        ctx.strokeRect(r * 0.48, -r * 0.56, r * 0.36, r * 1.12);
      }

      // Stun indicator ring
      if (u.stunTimer > 0) {
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(ux, uy, r * 1.38, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Unit HP bar (show when damaged, building, or big unit)
      if (u.hp < u.maxHp || u.isBuilding || u.maxHp >= 1400) {
        const bw = Math.max(18, r * 2.3);
        const bh = 3.5;
        const bx = ux - bw * 0.5;
        const by = uy - r - 8;
        ctx.fillStyle = P.board;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = teamCol;
        ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), bh);
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 0.85;
        ctx.strokeRect(bx, by, bw, bh);
      }
    }

    _poly(ctx, sides, rad) {
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }

    _drawBeams(ctx, P, engine) {
      const t = this.tile;
      for (let i = 0; i < engine.units.length; i++) {
        const u = engine.units[i];
        if (!u.alive || !u.beamTargetId) continue;
        const parts = u.beamTargetId.split(':');
        const target = engine._findEntityById(parts[0], parts[0] === 'tower' ? parts[1] : Number(parts[1]));
        if (!target) continue;

        const sx = this.gx(u.x);
        const sy = this.gy(u.y) - u.radius * t * 0.95;
        const ex = this.gx(target.x);
        const ey = this.gy(target.y) - (target.z ? target.z * t * 0.55 : 0);
        const w = u.beamTier === 2 ? 5.2 : u.beamTier === 1 ? 3.4 : 2.1;

        ctx.save();
        // High-contrast ink sheath so beam reads razor-sharp on Paper
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = w + 2.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.strokeStyle = u.beamTier === 2 ? P.goldLight : (u.team === 'player' ? P.playerLight : P.enemyLight);
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Impact ring
        ctx.fillStyle = P.goldLight;
        ctx.beginPath();
        ctx.arc(ex, ey, w * 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawProjectiles(ctx, P, projectiles) {
      const t = this.tile;
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        const x = this.gx(p.x);
        const y = this.gy(p.y) - p.z * t * 0.4;
        const col = p.team === 'player' ? P.player : P.enemy;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.angle || 0);

        if (p.style === 'chang_shell') {
          ctx.fillStyle = P.goldLight;
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(4.5, t * 0.24), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (p.style === 'orb' || p.style === 'ember') {
          ctx.fillStyle = col;
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(3.6, t * 0.2), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (p.style === 'shell' || p.style === 'slug') {
          ctx.fillStyle = P.ink;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(2.8, t * 0.14), 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Crisp arrow / needle
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-t * 0.28, 0);
          ctx.lineTo(t * 0.22, 0);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(t * 0.3, 0);
          ctx.lineTo(t * 0.12, -t * 0.1);
          ctx.lineTo(t * 0.12, t * 0.1);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawSpells(ctx, P, spells) {
      const t = this.tile;
      for (let i = 0; i < spells.length; i++) {
        const sp = spells[i];
        const prog = Math.min(1, sp.age / sp.travelTime);
        const col = sp.team === 'player' ? P.player : P.enemy;
        const tx = this.gx(sp.tx);
        const ty = this.gy(sp.ty);

        // Telegraph target ring
        ctx.save();
        ctx.strokeStyle = sp.card.id === 'ink_stamp' ? P.accent : col;
        ctx.lineWidth = 1.25;
        ctx.globalAlpha = 0.55;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(tx, ty, sp.card.spellRadius * t, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        if (sp.card.id === 'fireball') {
          const cx = this.gx(sp.sx + (sp.tx - sp.sx) * prog);
          const cy = this.gy(sp.sy + (sp.ty - sp.sy) * prog) - Math.sin(prog * Math.PI) * t * 3.8;
          ctx.save();
          ctx.fillStyle = P.goldLight;
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx, cy, t * 0.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (sp.card.id === 'arrows') {
          // Crisp volley of parallel arrows streaking down
          const sx = this.gx(sp.sx + (sp.tx - sp.sx) * prog);
          const sy = this.gy(sp.sy + (sp.ty - sp.sy) * prog) - Math.sin(prog * Math.PI) * t * 2.5;
          const ang = Math.atan2(ty - this.gy(sp.sy), tx - this.gx(sp.sx));
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(ang);
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 1.5;
          for (let k = -3; k <= 3; k++) {
            const ox = (k % 2) * t * 0.35;
            const oy = k * t * 0.28;
            ctx.beginPath();
            ctx.moveTo(ox - t * 0.5, oy);
            ctx.lineTo(ox + t * 0.45, oy);
            ctx.stroke();
          }
          ctx.restore();
        } else if (sp.card.id === 'ink_stamp') {
          // Descending architectural stamp seal
          const drop = (1 - prog) * t * 3.6;
          ctx.save();
          ctx.translate(tx, ty - drop);
          ctx.strokeStyle = P.accent;
          ctx.fillStyle = P.board;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, t * 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = P.accent;
          ctx.font = `700 ${Math.round(t * 0.85)}px "Space Grotesk", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('C', 0, 1);
          ctx.restore();
        }
      }
    }

    _drawEffects(ctx, P, effects) {
      const t = this.tile;
      for (let i = 0; i < effects.length; i++) {
        const fx = effects[i];
        const p = Math.min(1, fx.age / fx.dur);
        const inv = 1 - p;
        const x = this.gx(fx.x);
        const y = this.gy(fx.y);
        const col = fx.team === 'player' ? P.player : P.enemy;

        ctx.save();
        ctx.globalAlpha = inv;

        if (fx.kind === 'ink_stamp') {
          // Crisp calligraphic stamp impression on the drafting paper!
          const r = fx.radius * t;
          ctx.strokeStyle = P.accent;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(x, y, r * (0.88 + 0.14 * p), 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = P.accent;
          ctx.font = `700 ${Math.round(r * 0.65)}px "Space Grotesk", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('C', x, y + 1);
        } else if (fx.kind === 'fireball_blast' || fx.kind === 'chang_blast' || fx.kind === 'splash_blast') {
          const r = fx.radius * t * (0.45 + 0.65 * p);
          ctx.fillStyle = fx.kind === 'fireball_blast' ? 'rgba(239, 68, 68, 0.18)' : 'rgba(245, 158, 11, 0.16)';
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 2.0 * inv + 0.6;
          ctx.stroke();
          ctx.strokeStyle = fx.kind === 'fireball_blast' ? P.enemy : P.gold;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'arrows_impact') {
          const r = fx.radius * t;
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, r * (0.65 + 0.35 * p), 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'spin_arc') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(x, y, fx.radius * t * (0.7 + 0.3 * p), p * 4, p * 4 + Math.PI * 1.45);
          ctx.stroke();
        } else if (fx.kind === 'charge_cleave' || fx.kind === 'cleave_arc') {
          ctx.strokeStyle = fx.kind === 'charge_cleave' ? P.gold : P.ink;
          ctx.lineWidth = fx.kind === 'charge_cleave' ? 3.2 : 2;
          ctx.beginPath();
          ctx.arc(x, y, fx.radius * t * (0.6 + 0.45 * p), fx.angle - 1.15, fx.angle + 1.15);
          ctx.stroke();
        } else if (fx.kind === 'slash') {
          ctx.translate(x, y);
          ctx.rotate(fx.angle);
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-t * 0.32, -t * 0.32);
          ctx.lineTo(t * 0.32, t * 0.32);
          ctx.stroke();
        } else if (fx.kind === 'deploy_ring') {
          ctx.strokeStyle = fx.signature ? P.gold : col;
          ctx.lineWidth = fx.signature ? 2.2 : 1.5;
          ctx.beginPath();
          ctx.arc(x, y, fx.radius * t * (0.5 + 0.65 * p), 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'tower_collapse') {
          const r = fx.radius * t * (0.35 + 0.85 * p);
          ctx.strokeStyle = P.ink;
          ctx.lineWidth = 2.6 * inv + 0.6;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'poof') {
          ctx.strokeStyle = P.inkSoft;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x, y - (fx.z || 0) * t * 0.5, fx.radius * t * (0.5 + 0.7 * p), 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.restore();
      }
    }

    _drawBanners(ctx, P, banners) {
      const b = banners[banners.length - 1];
      const p = b.age / b.dur;
      const alpha = p < 0.14 ? p / 0.14 : p > 0.78 ? (1 - p) / 0.22 : 1;
      const cx = this.boardX + this.boardW * 0.5;
      const cy = this.gy(11.4);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const bw = Math.min(this.boardW * 0.78, 224);
      const bh = b.subtext ? 42 : 30;
      const bx = cx - bw * 0.5;
      const by = cy - bh * 0.5;

      // Flat ink shadow
      ctx.fillStyle = P.ink;
      ctx.fillRect(bx + 3, by + 3, bw, bh);

      ctx.fillStyle = P.bannerBg;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = b.tone === 'danger' ? P.enemy : b.tone === 'accent' ? P.accent : P.ink;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.fillStyle = b.tone === 'danger' ? P.enemy : b.tone === 'accent' ? P.accent : P.ink;
      ctx.font = '700 13px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, cx, b.subtext ? cy - 6 : cy);

      if (b.subtext) {
        ctx.fillStyle = P.inkSoft;
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillText(b.subtext, cx, cy + 9);
      }
      ctx.restore();
    }
  }

  function hShift(h) {
    return h * 0.6;
  }

  global.CRRenderer = {
    ArenaRenderer,
    PALETTES,
  };
})(window);
