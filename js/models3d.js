/* ==========================================================================
   Chang Royale — 3D Articulated Low-Poly Character & Building Model Engine
   True 3D projected multi-part character rigs (boxes, wedges, pyramids) with
   3-tone directional shading, crisp ink outlines, walk cycles, wing flaps,
   weapon swings, recoil, and live 3D Tower Princesses & Chang King.
   ========================================================================== */

(function (global) {
  'use strict';

  // Camera & lighting constants for 3/4 Clash Royale orthographic projection
  // +X = right, +Y = down-screen (toward viewer), +Z = up into sky
  const Z_PROJ = 0.86;     // vertical screen pixels per unit Z height
  const Y_PROJ = 0.78;     // subtle foreshortening on local character Y depth
  const DEPTH_Y = 0.62;    // painter's algorithm depth weight for Y
  const DEPTH_Z = 0.78;    // painter's algorithm depth weight for Z

  // Directional light from upper-left-front
  const LX = -0.42;
  const LY = 0.36;
  const LZ = 0.83;

  // Color shading helper (hex -> shaded rgb string)
  const hexCache = Object.create(null);

  function parseHex(hex) {
    let c = hexCache[hex];
    if (c) return c;
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3
      ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
      : h, 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    hexCache[hex] = c;
    return c;
  }

  function shadeHex(hex, factor) {
    const rgb = parseHex(hex);
    const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
    const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
    const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
    return `rgb(${r},${g},${b})`;
  }

  // Material palette per team & theme (Paper light vs Ink dark)
  function getMaterials(theme, team, flash) {
    const isInk = theme === 'ink';
    const isPlayer = team === 'player';

    if (flash) {
      return {
        primary: '#ffffff',
        secondary: '#f3f4f6',
        trim: '#ffffff',
        skin: '#ffffff',
        hair: '#ffffff',
        steel: '#ffffff',
        darkSteel: '#e5e7eb',
        wood: '#ffffff',
        gold: '#ffffff',
        bone: '#ffffff',
        cloak: '#ffffff',
        stone: '#ffffff',
        glow: '#ffffff',
        ink: isInk ? '#111318' : '#16171a',
      };
    }

    return {
      primary: isPlayer
        ? (isInk ? '#38bdf8' : '#2563eb')
        : (isInk ? '#f87171' : '#dc2626'),
      secondary: isPlayer
        ? (isInk ? '#0284c7' : '#1d4ed8')
        : (isInk ? '#dc2626' : '#991b1b'),
      cloak: isPlayer
        ? (isInk ? '#0369a1' : '#1e40af')
        : (isInk ? '#b91c1c' : '#991b1b'),
      trim: isInk ? '#e2e8f0' : '#f8f7f2',
      skin: isInk ? '#e8c4a2' : '#f1cfb0',
      hair: isInk ? '#5c4033' : '#4a3228',
      steel: isInk ? '#cbd5e1' : '#b8c0cc',
      darkSteel: isInk ? '#475569' : '#3d4554',
      wood: isInk ? '#9a6b42' : '#8b5e3c',
      gold: isInk ? '#fbbf24' : '#e09f1f',
      bone: isInk ? '#f1efe8' : '#f8f6ee',
      stone: isInk ? '#3b4254' : '#d6d2c5',
      glow: isInk ? '#fde047' : '#f97316',
      ink: isInk ? '#090b0f' : '#16171a',
    };
  }

  // Reusable scratch scene builder for ultra-low GC pressure
  class ModelBuilder {
    constructor() {
      this.faces = [];
      this.yaw = 0;
      this.cosY = 1;
      this.sinY = 0;
      this.cx = 0;
      this.cy = 0;
      this.scale = 20;
      this.inkColor = '#16171a';
    }

    begin(cx, cy, scale, yaw, inkColor) {
      this.faces.length = 0;
      this.cx = cx;
      this.cy = cy;
      this.scale = scale;
      // Rotate so local +Y is unit's facing direction!
      // When yaw = +PI/2 (facing down-screen / +Y world), rot = 0.
      // When yaw = -PI/2 (facing up-screen / -Y world), rot = PI.
      this.yaw = yaw - Math.PI * 0.5;
      this.cosY = Math.cos(this.yaw);
      this.sinY = Math.sin(this.yaw);
      this.inkColor = inkColor || '#16171a';
    }

    // Transform a local point (with optional local part pitch/roll/yaw around pivot) into world + screen coords
    _transformPoint(lx, ly, lz, px, py, pz, rx, ry, rz) {
      // Apply local rotations around origin before translating to pivot (px, py, pz)
      let x = lx;
      let y = ly;
      let z = lz;

      if (rx) {
        const c = Math.cos(rx), s = Math.sin(rx);
        const ny = y * c - z * s;
        const nz = y * s + z * c;
        y = ny; z = nz;
      }
      if (ry) {
        const c = Math.cos(ry), s = Math.sin(ry);
        const nx = x * c + z * s;
        const nz = -x * s + z * c;
        x = nx; z = nz;
      }
      if (rz) {
        const c = Math.cos(rz), s = Math.sin(rz);
        const nx = x * c - y * s;
        const ny = x * s + y * c;
        x = nx; y = ny;
      }

      x += px;
      y += py;
      z += pz;

      // Rotate by character yaw around Z axis
      const wx = x * this.cosY - y * this.sinY;
      const wy = x * this.sinY + y * this.cosY;
      const wz = z;

      return [
        this.cx + wx * this.scale,
        this.cy + (wy * Y_PROJ - wz * Z_PROJ) * this.scale,
        wx,
        wy,
        wz,
      ];
    }

    // Push a 3D box centered at (px, py, pz) with size (sx, sy, sz) and optional local euler angles (rx, ry, rz)
    box(px, py, pz, sx, sy, sz, color, rx = 0, ry = 0, rz = 0, outline = true) {
      const hx = sx * 0.5;
      const hy = sy * 0.5;
      const hz = sz * 0.5;

      // 8 corners
      const v0 = this._transformPoint(-hx, -hy, -hz, px, py, pz, rx, ry, rz);
      const v1 = this._transformPoint( hx, -hy, -hz, px, py, pz, rx, ry, rz);
      const v2 = this._transformPoint( hx,  hy, -hz, px, py, pz, rx, ry, rz);
      const v3 = this._transformPoint(-hx,  hy, -hz, px, py, pz, rx, ry, rz);
      const v4 = this._transformPoint(-hx, -hy,  hz, px, py, pz, rx, ry, rz);
      const v5 = this._transformPoint( hx, -hy,  hz, px, py, pz, rx, ry, rz);
      const v6 = this._transformPoint( hx,  hy,  hz, px, py, pz, rx, ry, rz);
      const v7 = this._transformPoint(-hx,  hy,  hz, px, py, pz, rx, ry, rz);

      // 6 outward CCW faces (when viewed from outside in right-handed coords)
      this._pushQuad(v4, v7, v6, v5, color, outline); // Top (+Z)
      this._pushQuad(v3, v2, v6, v7, color, outline); // Front (+Y local)
      this._pushQuad(v1, v0, v4, v5, color, outline); // Back (-Y local)
      this._pushQuad(v2, v1, v5, v6, color, outline); // Right (+X local)
      this._pushQuad(v0, v3, v7, v4, color, outline); // Left (-X local)
      this._pushQuad(v0, v1, v2, v3, color, outline); // Bottom (-Z)
    }

    // Push a 3D box pivoted around a joint (jx, jy, jz), with box center offset (ox, oy, oz) from joint
    limb(jx, jy, jz, ox, oy, oz, sx, sy, sz, color, rx = 0, ry = 0, rz = 0, outline = true) {
      const hx = sx * 0.5;
      const hy = sy * 0.5;
      const hz = sz * 0.5;

      const v0 = this._transformPoint(ox - hx, oy - hy, oz - hz, jx, jy, jz, rx, ry, rz);
      const v1 = this._transformPoint(ox + hx, oy - hy, oz - hz, jx, jy, jz, rx, ry, rz);
      const v2 = this._transformPoint(ox + hx, oy + hy, oz - hz, jx, jy, jz, rx, ry, rz);
      const v3 = this._transformPoint(ox - hx, oy + hy, oz - hz, jx, jy, jz, rx, ry, rz);
      const v4 = this._transformPoint(ox - hx, oy - hy, oz + hz, jx, jy, jz, rx, ry, rz);
      const v5 = this._transformPoint(ox + hx, oy - hy, oz + hz, jx, jy, jz, rx, ry, rz);
      const v6 = this._transformPoint(ox + hx, oy + hy, oz + hz, jx, jy, jz, rx, ry, rz);
      const v7 = this._transformPoint(ox - hx, oy + hy, oz + hz, jx, jy, jz, rx, ry, rz);

      this._pushQuad(v4, v7, v6, v5, color, outline);
      this._pushQuad(v3, v2, v6, v7, color, outline);
      this._pushQuad(v1, v0, v4, v5, color, outline);
      this._pushQuad(v2, v1, v5, v6, color, outline);
      this._pushQuad(v0, v3, v7, v4, color, outline);
      this._pushQuad(v0, v1, v2, v3, color, outline);
    }

    // 4-sided 3D Pyramid (great for Wizard hats, spires, dragon snouts, horns!)
    pyramid(px, py, pz, bw, bd, h, color, rx = 0, ry = 0, rz = 0, outline = true) {
      const hx = bw * 0.5;
      const hy = bd * 0.5;
      const b0 = this._transformPoint(-hx, -hy, 0, px, py, pz, rx, ry, rz);
      const b1 = this._transformPoint( hx, -hy, 0, px, py, pz, rx, ry, rz);
      const b2 = this._transformPoint( hx,  hy, 0, px, py, pz, rx, ry, rz);
      const b3 = this._transformPoint(-hx,  hy, 0, px, py, pz, rx, ry, rz);
      const tip = this._transformPoint(0, 0, h, px, py, pz, rx, ry, rz);

      this._pushTri(b3, b2, tip, color, outline);
      this._pushTri(b2, b1, tip, color, outline);
      this._pushTri(b1, b0, tip, color, outline);
      this._pushTri(b0, b3, tip, color, outline);
      this._pushQuad(b0, b1, b2, b3, color, outline);
    }

    _pushQuad(a, b, c, d, color, outline) {
      // 2D screen-space backface check (screen Y goes DOWN, so visible outward faces have cross < 0)
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross >= -0.02) return;

      // World-space face normal for clean 3-tone directional lighting
      const ux = b[2] - a[2], uy = b[3] - a[3], uz = b[4] - a[4];
      const vx = c[2] - a[2], vy = c[3] - a[3], vz = c[4] - a[4];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;

      const ndl = nx * LX + ny * LY + nz * LZ;
      // Quantize subtly into crisp architectural 3-tone cel shading
      const shade = ndl > 0.55 ? 1.13 : ndl > 0.12 ? 0.98 : ndl > -0.25 ? 0.84 : 0.7;

      const avgY = (a[3] + b[3] + c[3] + d[3]) * 0.25;
      const avgZ = (a[4] + b[4] + c[4] + d[4]) * 0.25;
      const depth = avgY * DEPTH_Y + avgZ * DEPTH_Z;

      this.faces.push({
        pts: [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]],
        fill: shadeHex(color, shade),
        depth,
        outline,
      });
    }

    _pushTri(a, b, c, color, outline) {
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross >= -0.02) return;

      const ux = b[2] - a[2], uy = b[3] - a[3], uz = b[4] - a[4];
      const vx = c[2] - a[2], vy = c[3] - a[3], vz = c[4] - a[4];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;

      const ndl = nx * LX + ny * LY + nz * LZ;
      const shade = ndl > 0.55 ? 1.13 : ndl > 0.12 ? 0.98 : ndl > -0.25 ? 0.84 : 0.7;

      const avgY = (a[3] + b[3] + c[3]) / 3;
      const avgZ = (a[4] + b[4] + c[4]) / 3;
      const depth = avgY * DEPTH_Y + avgZ * DEPTH_Z;

      this.faces.push({
        pts: [a[0], a[1], b[0], b[1], c[0], c[1]],
        fill: shadeHex(color, shade),
        depth,
        outline,
      });
    }

    flush(ctx, lineWidth) {
      this.faces.sort((a, b) => a.depth - b.depth);
      ctx.strokeStyle = this.inkColor;
      ctx.lineWidth = lineWidth || 1.1;
      ctx.lineJoin = 'round';

      for (let i = 0; i < this.faces.length; i++) {
        const f = this.faces[i];
        const pts = f.pts;
        ctx.fillStyle = f.fill;
        ctx.beginPath();
        ctx.moveTo(pts[0], pts[1]);
        for (let k = 2; k < pts.length; k += 2) {
          ctx.lineTo(pts[k], pts[k + 1]);
        }
        ctx.closePath();
        ctx.fill();
        if (f.outline) ctx.stroke();
      }
    }
  }

  const B = new ModelBuilder();

  /* ========================================================================
     18 Articulated 3D Character & Building Models
     All dimensions are in tile-relative units (1.0 = 1 arena tile)
     ======================================================================== */

  function drawCharacter(ctx, theme, u, cx, cy, tile, animT) {
    const M = getMaterials(theme, u.team, u.hitFlash > 0);
    const id = u.cardId;
    const walk = Math.sin(u.walkPhase || 0);
    const bob = Math.abs(Math.cos(u.walkPhase || 0)) * 0.08;
    const idleBob = Math.sin(animT * 3.5 + u.id) * 0.04;
    const swing = u.swingAnim || 0; // 1 -> 0 on attack
    // Smooth attack chop curve: quick windup -> snap forward -> recover
    const chopAngle = swing > 0.65
      ? -1.1 * ((swing - 0.65) / 0.35)
      : swing > 0
        ? 1.35 * Math.sin((swing / 0.65) * Math.PI)
        : 0;
    const recoil = u.recoil || 0;

    // Spin yaw override for Whirl Blade (Valkyrie) during spin attack!
    let yaw = u.facing;
    if (id === 'valkyrie' && swing > 0) {
      yaw = u.facing + (1 - swing) * Math.PI * 2;
    }

    B.begin(cx, cy, tile, yaw, M.ink);
    const lw = Math.max(0.85, Math.min(1.45, tile * 0.055));

    switch (id) {
      case 'knight':
        _modelKnight(M, walk, bob + idleBob, chopAngle);
        break;
      case 'archers':
        _modelArcher(M, walk, bob + idleBob, recoil);
        break;
      case 'colossus':
        _modelColossus(M, walk, bob * 1.4, chopAngle);
        break;
      case 'skeletons':
        _modelSkeleton(M, walk, bob, chopAngle);
        break;
      case 'musketeer':
        _modelMusketeer(M, walk, bob + idleBob, recoil);
        break;
      case 'automaton':
        _modelAutomaton(M, walk, bob, chopAngle);
        break;
      case 'valkyrie':
        _modelValkyrie(M, walk, bob, swing);
        break;
      case 'runner':
        _modelBridgeRunner(M, walk, u.jumping ? 0.25 : bob, chopAngle, animT);
        break;
      case 'drake':
        _modelPaperDrake(M, u.wingPhase || animT * 10, recoil);
        break;
      case 'minions':
        _modelSkyMinion(M, u.wingPhase || animT * 12, recoil);
        break;
      case 'wizard':
        _modelWizard(M, walk, bob + idleBob, recoil, animT);
        break;
      case 'cannon':
        _modelCannonTurret(M, recoil);
        break;
      case 'inferno':
        _modelInfernoSpire(M, u.beamTier || 0, animT);
        break;
      case 'chang_cannon':
        _modelChangCannon(M, walk, u.wheelRot || 0, recoil);
        break;
      case 'grand_chang':
        _modelGrandChang(M, walk, bob, chopAngle, u.charging, animT);
        break;
      default:
        _modelKnight(M, walk, bob, chopAngle);
        break;
    }

    B.flush(ctx, lw);
  }

  // 1. KNIGHT — Armored Vanguard with Heater Shield & Broadsword
  function _modelKnight(M, walk, bob, chop) {
    const legSwing = walk * 0.55;
    // Legs
    B.limb(-0.18, 0, 0.42 + bob, 0, 0, -0.21, 0.22, 0.22, 0.42, M.darkSteel, legSwing);
    B.limb( 0.18, 0, 0.42 + bob, 0, 0, -0.21, 0.22, 0.22, 0.42, M.darkSteel, -legSwing);
    // Tunic torso + chest plate
    B.box(0, 0, 0.72 + bob, 0.62, 0.42, 0.58, M.primary);
    B.box(0, 0.04, 0.78 + bob, 0.54, 0.40, 0.34, M.steel);
    // Pauldrons
    B.box(-0.38, 0, 0.92 + bob, 0.24, 0.32, 0.24, M.steel);
    B.box( 0.38, 0, 0.92 + bob, 0.24, 0.32, 0.24, M.steel);
    // Left arm + 3D Heater Shield
    B.limb(-0.42, 0.04, 0.85 + bob, 0, 0.12, -0.18, 0.18, 0.22, 0.38, M.primary, -legSwing * 0.5 + 0.35);
    B.limb(-0.46, 0.10, 0.82 + bob, 0, 0.26, -0.14, 0.14, 0.44, 0.56, M.primary, -legSwing * 0.3);
    B.limb(-0.48, 0.10, 0.82 + bob, 0, 0.28, -0.14, 0.16, 0.24, 0.32, M.gold, -legSwing * 0.3);
    // Right arm + Broadsword
    const armPitch = chop !== 0 ? chop : legSwing * 0.5 + 0.25;
    B.limb(0.42, 0.04, 0.85 + bob, 0, 0.10, -0.18, 0.18, 0.22, 0.38, M.primary, armPitch);
    B.limb(0.46, 0.08, 0.84 + bob, 0, 0.42, -0.05, 0.10, 0.72, 0.16, M.steel, armPitch - 0.35);
    B.limb(0.46, 0.08, 0.84 + bob, 0, 0.16, -0.05, 0.24, 0.10, 0.12, M.gold, armPitch - 0.35);
    // Head + Steel Helm + Crest
    B.box(0, 0, 1.24 + bob, 0.46, 0.46, 0.46, M.skin);
    B.box(0, -0.02, 1.34 + bob, 0.52, 0.50, 0.32, M.steel);
    B.box(0, 0.22, 1.26 + bob, 0.34, 0.08, 0.09, M.darkSteel, 0, 0, 0, false); // Visor slit
    B.box(0, -0.04, 1.56 + bob, 0.14, 0.46, 0.16, M.primary); // Helmet plume
  }

  // Tiny crisp facial eyes on front (+Y) of a 3D head for instant personality
  function _faceEyes(x, yFront, z, spread, size, col) {
    B.box(-spread, yFront, z, size, 0.04, size, col, 0, 0, 0, false);
    B.box( spread, yFront, z, size, 0.04, size, col, 0, 0, 0, false);
  }

  // 2. ARCHERS — Hooded 3D Marksman with Cloak & Recurve Bow
  function _modelArcher(M, walk, bob, recoil) {
    const legSwing = walk * 0.55;
    const s = 0.88;
    B.limb(-0.14 * s, 0, 0.38 * s + bob, 0, 0, -0.19 * s, 0.18 * s, 0.18 * s, 0.38 * s, M.wood, legSwing);
    B.limb( 0.14 * s, 0, 0.38 * s + bob, 0, 0, -0.19 * s, 0.18 * s, 0.18 * s, 0.38 * s, M.wood, -legSwing);
    // Tunic & Cape
    B.box(0, 0, 0.66 * s + bob, 0.52 * s, 0.36 * s, 0.52 * s, M.primary);
    B.box(0, -0.22 * s, 0.64 * s + bob, 0.44 * s, 0.14 * s, 0.56 * s, M.cloak, -0.18);
    // Quiver
    B.box(0.16 * s, -0.24 * s, 0.82 * s + bob, 0.16 * s, 0.16 * s, 0.38 * s, M.wood, -0.25);
    // Head + Hood + Eyes
    B.box(0, 0, 1.12 * s + bob, 0.42 * s, 0.42 * s, 0.42 * s, M.skin);
    _faceEyes(0, 0.22 * s, 1.12 * s + bob, 0.10 * s, 0.07 * s, M.ink);
    B.box(0, -0.05 * s, 1.20 * s + bob, 0.48 * s, 0.46 * s, 0.32 * s, M.primary);
    // Arms holding 3D Bow forward
    const draw = recoil * 0.22;
    B.limb(-0.30 * s, 0.12 * s, 0.78 * s + bob, 0, 0.18 * s, 0, 0.15 * s, 0.38 * s, 0.16 * s, M.primary, 0);
    B.limb( 0.28 * s, 0.08 * s, 0.78 * s + bob, 0, 0.10 * s - draw, 0, 0.15 * s, 0.30 * s, 0.16 * s, M.primary, 0);
    // Curved 3D wooden bow
    B.box(-0.24 * s, 0.44 * s, 0.78 * s + bob, 0.10 * s, 0.12 * s, 0.80 * s, M.wood);
    B.box(-0.24 * s, 0.36 * s, 1.14 * s + bob, 0.10 * s, 0.22 * s, 0.10 * s, M.wood);
    B.box(-0.24 * s, 0.36 * s, 0.42 * s + bob, 0.10 * s, 0.22 * s, 0.10 * s, M.wood);
    // Arrow ready on bow
    B.box(-0.14 * s, 0.42 * s - draw, 0.78 * s + bob, 0.06 * s, 0.56 * s, 0.06 * s, M.trim);
  }

  // 3. COLOSSUS — Massive Towering 3D Armored Giant
  function _modelColossus(M, walk, bob, chop) {
    const legSwing = walk * 0.42;
    // Huge stomping boots/legs
    B.limb(-0.30, 0, 0.58 + bob, 0, 0, -0.29, 0.38, 0.40, 0.58, M.wood, legSwing);
    B.limb( 0.30, 0, 0.58 + bob, 0, 0, -0.29, 0.38, 0.40, 0.58, M.wood, -legSwing);
    // Massive barrel chest + leather belt
    B.box(0, 0, 1.10 + bob, 1.12, 0.76, 0.92, M.primary);
    B.box(0, 0, 0.72 + bob, 1.16, 0.80, 0.20, M.wood);
    B.box(0, 0.40, 0.72 + bob, 0.28, 0.10, 0.22, M.gold);
    // Massive iron-braced fists (double slam on attack!)
    const slam = chop !== 0 ? chop * 1.15 : 0;
    B.limb(-0.74, 0.06, 1.36 + bob, 0, 0.10, -0.38, 0.36, 0.38, 0.78, M.skin, slam || -legSwing * 0.7);
    B.limb(-0.74, 0.06, 1.36 + bob, 0, 0.10, -0.62, 0.42, 0.44, 0.30, M.darkSteel, slam || -legSwing * 0.7);
    B.limb( 0.74, 0.06, 1.36 + bob, 0, 0.10, -0.38, 0.36, 0.38, 0.78, M.skin, slam || legSwing * 0.7);
    B.limb( 0.74, 0.06, 1.36 + bob, 0, 0.10, -0.62, 0.42, 0.44, 0.30, M.darkSteel, slam || legSwing * 0.7);
    // Thick shoulder armor
    B.box(-0.62, 0, 1.48 + bob, 0.38, 0.56, 0.32, M.steel);
    B.box( 0.62, 0, 1.48 + bob, 0.38, 0.56, 0.32, M.steel);
    // Bearded Giant Head + Eyes
    B.box(0, 0.06, 1.84 + bob, 0.64, 0.62, 0.60, M.skin);
    _faceEyes(0, 0.38, 1.88 + bob, 0.14, 0.09, M.ink);
    B.box(0, 0.34, 1.66 + bob, 0.58, 0.22, 0.32, M.hair); // Thick beard
    B.box(0, 0.32, 2.00 + bob, 0.60, 0.14, 0.12, M.hair); // Heavy brow
  }

  // 4. BONE SWARM — Agile 3D Skeleton with Skull, Ribcage & Curved Blade
  function _modelSkeleton(M, walk, bob, chop) {
    const legSwing = walk * 0.75;
    const s = 0.70;
    B.limb(-0.14 * s, 0, 0.36 * s + bob, 0, 0, -0.18 * s, 0.13 * s, 0.13 * s, 0.36 * s, M.bone, legSwing);
    B.limb( 0.14 * s, 0, 0.36 * s + bob, 0, 0, -0.18 * s, 0.13 * s, 0.13 * s, 0.36 * s, M.bone, -legSwing);
    // Spine & ribcage
    B.box(0, 0, 0.62 * s + bob, 0.44 * s, 0.28 * s, 0.42 * s, M.bone);
    B.box(0, 0, 0.50 * s + bob, 0.46 * s, 0.30 * s, 0.12 * s, M.primary); // Team sash
    // Skull (slightly oversized so it reads crisply!)
    B.box(0, 0.02 * s, 1.08 * s + bob, 0.50 * s, 0.48 * s, 0.48 * s, M.bone);
    _faceEyes(0, 0.27 * s, 1.10 * s + bob, 0.12 * s, 0.11 * s, M.ink);
    // Tiny sword arm
    const arm = chop !== 0 ? chop : legSwing * 0.6 + 0.3;
    B.limb(0.32 * s, 0.06 * s, 0.72 * s + bob, 0, 0.28 * s, 0, 0.11 * s, 0.56 * s, 0.14 * s, M.steel, arm);
  }

  // 5. MUSKETEER — 3D Plumed Hat Sharpshooter with Long Musket
  function _modelMusketeer(M, walk, bob, recoil) {
    const legSwing = walk * 0.5;
    B.limb(-0.15, 0, 0.40 + bob, 0, 0, -0.20, 0.19, 0.20, 0.40, M.darkSteel, legSwing);
    B.limb( 0.15, 0, 0.40 + bob, 0, 0, -0.20, 0.19, 0.20, 0.40, M.darkSteel, -legSwing);
    // Tailored Royal Coat
    B.box(0, 0, 0.70 + bob, 0.56, 0.38, 0.56, M.primary);
    B.box(0, 0.16, 0.72 + bob, 0.22, 0.10, 0.46, M.trim);
    // Head + Eyes + Wide-brimmed Plumed Hat
    B.box(0, 0, 1.18 + bob, 0.42, 0.42, 0.42, M.skin);
    _faceEyes(0, 0.22, 1.18 + bob, 0.09, 0.07, M.ink);
    B.box(0, 0, 1.38 + bob, 0.76, 0.74, 0.10, M.darkSteel); // Wide brim
    B.box(0, -0.02, 1.54 + bob, 0.44, 0.44, 0.26, M.primary); // Hat crown
    B.box(0.24, -0.10, 1.62 + bob, 0.12, 0.36, 0.18, M.gold, 0.35); // Plume
    // Long Musket Rifle held forward (kicks back with recoil!)
    const kick = recoil * 0.24;
    B.box(0.26, 0.28 - kick, 0.78 + bob, 0.16, 0.42, 0.18, M.wood);
    B.box(0.26, 0.76 - kick, 0.80 + bob, 0.11, 0.88, 0.11, M.darkSteel);
    B.box(0.26, 1.18 - kick, 0.80 + bob, 0.16, 0.14, 0.16, M.gold); // Brass muzzle
  }

  // 6. AUTOMATON (Mini P.E.K.K.A) — Horned Heavy Steel Mech Duelist
  function _modelAutomaton(M, walk, bob, chop) {
    const legSwing = walk * 0.6;
    B.limb(-0.20, 0, 0.42 + bob, 0, 0, -0.21, 0.26, 0.26, 0.42, M.darkSteel, legSwing);
    B.limb( 0.20, 0, 0.42 + bob, 0, 0, -0.21, 0.26, 0.26, 0.42, M.darkSteel, -legSwing);
    // Heavy angular steel chassis
    B.box(0, 0, 0.76 + bob, 0.70, 0.50, 0.62, M.darkSteel);
    B.box(0, 0.04, 0.78 + bob, 0.48, 0.46, 0.34, M.primary);
    // Spiked shoulder armor
    B.box(-0.46, 0, 0.96 + bob, 0.26, 0.38, 0.28, M.steel);
    B.box( 0.46, 0, 0.96 + bob, 0.26, 0.38, 0.28, M.steel);
    // Horned Visor Head with glowing eye slit
    B.box(0, 0, 1.28 + bob, 0.54, 0.50, 0.48, M.darkSteel);
    B.box(0, 0.26, 1.30 + bob, 0.36, 0.06, 0.12, M.glow, 0, 0, 0, false);
    // Dual curved horns
    B.pyramid(-0.34, 0, 1.46 + bob, 0.16, 0.16, 0.38, M.steel, 0, -0.45, 0);
    B.pyramid( 0.34, 0, 1.46 + bob, 0.16, 0.16, 0.38, M.steel, 0,  0.45, 0);
    // Oversized Heavy Cleaver Sword
    const armPitch = chop !== 0 ? chop * 1.25 : legSwing * 0.45 + 0.3;
    B.limb(0.48, 0.06, 0.88 + bob, 0, 0.10, -0.18, 0.22, 0.24, 0.40, M.darkSteel, armPitch);
    B.limb(0.52, 0.08, 0.86 + bob, 0, 0.52, 0.04, 0.12, 0.92, 0.26, M.steel, armPitch - 0.3);
    // Left arm
    B.limb(-0.48, 0.06, 0.88 + bob, 0, 0.06, -0.18, 0.22, 0.24, 0.40, M.darkSteel, -legSwing * 0.5);
  }

  // 7. WHIRL BLADE (Valkyrie) — Spinning Double-Headed Battle Axe Warrior
  function _modelValkyrie(M, walk, bob, swing) {
    const legSwing = swing > 0 ? 0 : walk * 0.55;
    B.limb(-0.18, 0, 0.40 + bob, 0, 0, -0.20, 0.22, 0.22, 0.40, M.wood, legSwing);
    B.limb( 0.18, 0, 0.40 + bob, 0, 0, -0.20, 0.22, 0.22, 0.40, M.wood, -legSwing);
    // Fur-trimmed armored torso
    B.box(0, 0, 0.72 + bob, 0.60, 0.40, 0.58, M.primary);
    B.box(0, 0, 0.96 + bob, 0.66, 0.46, 0.16, M.trim); // Fur collar
    // Head + Eyes + fiery braided hair
    B.box(0, 0, 1.24 + bob, 0.44, 0.44, 0.44, M.skin);
    _faceEyes(0, 0.23, 1.24 + bob, 0.10, 0.07, M.ink);
    B.box(0, -0.08, 1.32 + bob, 0.50, 0.48, 0.34, '#d97706');
    B.box(0, -0.28, 1.04 + bob, 0.22, 0.18, 0.44, '#d97706'); // Braid
    // Huge Double-Headed Battle Axe with gleaming steel crescent blades!
    const axeOut = swing > 0 ? 0.58 : 0.42;
    B.box(0, axeOut, 0.78 + bob, 1.44, 0.11, 0.11, M.wood); // Long shaft
    B.box(0.62, axeOut, 0.78 + bob, 0.26, 0.56, 0.10, M.steel); // Right flat axe blade
    B.box(0.74, axeOut, 0.78 + bob, 0.08, 0.66, 0.08, M.trim);  // Razor edge
    B.box(-0.62, axeOut, 0.78 + bob, 0.26, 0.56, 0.10, M.steel); // Left flat axe blade
    B.box(-0.74, axeOut, 0.78 + bob, 0.08, 0.66, 0.08, M.trim);  // Razor edge
  }

  // 8. BRIDGE RUNNER (Hog Rider) — 3D Tusked Boar Mount + Hammer Rider
  function _modelBridgeRunner(M, walk, bob, chop) {
    const gallop = walk * 0.75;
    // === 3D Boar Mount ===
    B.limb(-0.26,  0.34, 0.34 + bob, 0, 0, -0.17, 0.18, 0.18, 0.34, M.hair, gallop);
    B.limb( 0.26,  0.34, 0.34 + bob, 0, 0, -0.17, 0.18, 0.18, 0.34, M.hair, gallop * 0.8);
    B.limb(-0.26, -0.34, 0.34 + bob, 0, 0, -0.17, 0.18, 0.18, 0.34, M.hair, -gallop);
    B.limb( 0.26, -0.34, 0.34 + bob, 0, 0, -0.17, 0.18, 0.18, 0.34, M.hair, -gallop * 0.8);
    B.box(0, 0, 0.56 + bob, 0.66, 0.98, 0.52, M.wood);
    B.box(0, -0.04, 0.78 + bob, 0.70, 0.46, 0.14, M.primary);
    B.box(0, 0.58, 0.58 + bob, 0.48, 0.36, 0.42, M.wood);
    _faceEyes(0, 0.77, 0.66 + bob, 0.12, 0.07, M.ink);
    B.box(0, 0.78, 0.48 + bob, 0.30, 0.14, 0.18, '#d6a48e');
    B.pyramid(-0.22, 0.74, 0.52 + bob, 0.10, 0.10, 0.28, M.bone, 0.55, -0.25, 0);
    B.pyramid( 0.22, 0.74, 0.52 + bob, 0.10, 0.10, 0.28, M.bone, 0.55,  0.25, 0);
    // === Rider perched on top ===
    B.box(0, -0.06, 1.06 + bob, 0.50, 0.36, 0.48, M.skin);
    B.box(0, -0.06, 0.90 + bob, 0.52, 0.38, 0.16, M.primary);
    B.box(0, -0.04, 1.48 + bob, 0.40, 0.40, 0.38, M.skin);
    _faceEyes(0, 0.17, 1.50 + bob, 0.09, 0.07, M.ink);
    B.box(0, -0.04, 1.72 + bob, 0.14, 0.44, 0.22, M.ink);
    const hammerPitch = chop !== 0 ? chop * 1.2 : 0.4 + Math.abs(walk) * 0.3;
    B.limb(0.36, 0.02, 1.24 + bob, 0, 0.22, 0.12, 0.12, 0.52, 0.12, M.wood, hammerPitch);
    B.limb(0.36, 0.02, 1.24 + bob, 0, 0.48, 0.14, 0.34, 0.26, 0.28, M.darkSteel, hammerPitch);
  }

  // 9. PAPER DRAKE (Baby Dragon) — Articulated 3D Flying Dragon with Flapping Wings
  function _modelPaperDrake(M, wingPhase, recoil) {
    const flap = Math.sin(wingPhase) * 0.78;
    const hover = Math.cos(wingPhase) * 0.12;
    // Dragon body + chest belly
    B.box(0, 0, 0.55 + hover, 0.58, 0.88, 0.48, M.primary);
    B.box(0, 0.04, 0.36 + hover, 0.44, 0.74, 0.18, M.trim);
    // Articulated Tail
    B.box(0, -0.62, 0.50 + hover, 0.28, 0.48, 0.24, M.secondary, 0.15);
    B.pyramid(0, -0.92, 0.56 + hover, 0.22, 0.22, 0.38, M.primary, -1.25);
    // Horned Dragon Head & Jaw
    const snap = recoil * 0.35;
    B.box(0, 0.62, 0.74 + hover, 0.54, 0.58, 0.44, M.primary);
    B.box(0, 0.76, 0.52 + hover, 0.42, 0.42, 0.18, M.secondary, snap); // Lower jaw
    B.pyramid(-0.22, 0.44, 0.94 + hover, 0.14, 0.14, 0.32, M.gold, -0.4, -0.3, 0);
    B.pyramid( 0.22, 0.44, 0.94 + hover, 0.14, 0.14, 0.32, M.gold, -0.4,  0.3, 0);
    // Huge Articulated Left & Right 3D Wings!
    B.limb(-0.28, 0.02, 0.74 + hover, -0.58, -0.06, 0, 1.12, 0.56, 0.09, M.secondary, 0, flap, 0);
    B.limb(-0.28, 0.02, 0.74 + hover, -0.52,  0.22, 0.04, 1.04, 0.12, 0.12, M.trim, 0, flap, 0);
    B.limb( 0.28, 0.02, 0.74 + hover,  0.58, -0.06, 0, 1.12, 0.56, 0.09, M.secondary, 0, -flap, 0);
    B.limb( 0.28, 0.02, 0.74 + hover,  0.52,  0.22, 0.04, 1.04, 0.12, 0.12, M.trim, 0, -flap, 0);
  }

  // 10. SKY MINIONS — Agile 3D Winged Gargoyle Flyer
  function _modelSkyMinion(M, wingPhase, recoil) {
    const flap = Math.sin(wingPhase * 1.2) * 0.85;
    const hover = Math.cos(wingPhase * 1.2) * 0.1;
    const s = 0.74;
    // Compact winged imp torso
    B.box(0, 0, 0.46 * s + hover, 0.44 * s, 0.38 * s, 0.46 * s, M.primary);
    // Horned gargoyle head
    B.box(0, 0.08 * s, 0.86 * s + hover, 0.46 * s, 0.44 * s, 0.40 * s, M.secondary);
    B.pyramid(-0.18 * s, 0.04 * s, 1.04 * s + hover, 0.12 * s, 0.12 * s, 0.26 * s, M.bone, 0, -0.35, 0);
    B.pyramid( 0.18 * s, 0.04 * s, 1.04 * s + hover, 0.12 * s, 0.12 * s, 0.26 * s, M.bone, 0,  0.35, 0);
    // Flapping angular wings
    B.limb(-0.20 * s, -0.10 * s, 0.62 * s + hover, -0.44 * s, 0, 0, 0.82 * s, 0.36 * s, 0.08 * s, M.darkSteel, 0, flap, 0);
    B.limb( 0.20 * s, -0.10 * s, 0.62 * s + hover,  0.44 * s, 0, 0, 0.82 * s, 0.36 * s, 0.08 * s, M.darkSteel, 0, -flap, 0);
    // Claws forward
    const thrust = recoil * 0.2;
    B.box(-0.26 * s, 0.26 * s + thrust, 0.50 * s + hover, 0.16 * s, 0.32 * s, 0.16 * s, M.primary);
    B.box( 0.26 * s, 0.26 * s + thrust, 0.50 * s + hover, 0.16 * s, 0.32 * s, 0.16 * s, M.primary);
  }

  // 11. INK MAGE (Wizard) — Robed 3D Spellcaster with Pointed Hat & Glowing Orb
  function _modelWizard(M, walk, bob, recoil, animT) {
    const legSwing = walk * 0.4;
    // Flowing 3D robe skirt + sash
    B.box(0, 0, 0.44 + bob, 0.62, 0.54, 0.78, M.primary);
    B.box(0, 0.02, 0.64 + bob, 0.66, 0.58, 0.14, M.gold);
    // Shoulders & outstretched spellcasting arms
    const cast = recoil * 0.26;
    B.limb(-0.36, 0.08, 0.82 + bob, 0, 0.18 + cast, 0, 0.18, 0.40, 0.18, M.cloak, -0.2);
    B.limb( 0.36, 0.08, 0.82 + bob, 0, 0.18 + cast, 0, 0.18, 0.40, 0.18, M.cloak, -0.2);
    // Floating glowing energy orb between hands!
    const orbPulse = 0.22 + Math.sin(animT * 7) * 0.04 + recoil * 0.1;
    B.box(0, 0.52 + cast, 0.88 + bob, orbPulse, orbPulse, orbPulse, M.glow, animT * 2, animT * 2.5, 0);
    // Head + Tall Pointed 3D Wizard Hat
    B.box(0, 0, 1.06 + bob, 0.42, 0.42, 0.40, M.skin);
    B.box(0, 0, 1.26 + bob, 0.72, 0.72, 0.10, M.cloak); // Hat brim
    B.pyramid(0, -0.02, 1.30 + bob, 0.48, 0.48, 0.64, M.primary, -0.18); // Tall pointed cone
  }

  // 12. CANNON TURRET — 3D Stone Bastion + Wheeled Rotating Iron Barrel
  function _modelCannonTurret(M, recoil) {
    // Octagonal/stepped stone foundation plinth
    B.box(0, 0, 0.16, 1.44, 1.44, 0.32, M.stone);
    B.box(0, 0, 0.36, 1.18, 1.18, 0.18, M.primary);
    // Wooden artillery carriage + side wheels
    const kick = recoil * 0.24;
    B.box(-0.46, -0.06, 0.64, 0.16, 0.58, 0.52, M.wood);
    B.box( 0.46, -0.06, 0.64, 0.16, 0.58, 0.52, M.wood);
    // Heavy 3D Iron Cannon Barrel
    B.box(0, 0.18 - kick, 0.78, 0.48, 1.24, 0.46, M.darkSteel);
    B.box(0, 0.80 - kick, 0.78, 0.56, 0.16, 0.54, M.steel); // Muzzle ring
    B.box(0, -0.46 - kick, 0.78, 0.26, 0.22, 0.26, M.gold); // Breech knob
  }

  // 13. INFERNO SPIRE — Multi-Tiered 3D Dark-Stone Obelisk + Spinning Thermal Core
  function _modelInfernoSpire(M, beamTier, animT) {
    // Stepped stone foundation
    B.box(0, 0, 0.20, 1.50, 1.50, 0.40, M.stone);
    B.box(0, 0, 0.52, 1.14, 1.14, 0.30, M.darkSteel);
    // Tapered spire shaft + team trim bands
    B.box(0, 0, 1.10, 0.78, 0.78, 0.92, M.darkSteel);
    B.box(0, 0, 0.92, 0.86, 0.86, 0.16, M.primary);
    // 4 Iron Crown Prongs cradling the floating core
    B.box(-0.34, -0.34, 1.72, 0.16, 0.16, 0.52, M.steel);
    B.box( 0.34, -0.34, 1.72, 0.16, 0.16, 0.52, M.steel);
    B.box(-0.34,  0.34, 1.72, 0.16, 0.16, 0.52, M.steel);
    B.box( 0.34,  0.34, 1.72, 0.16, 0.16, 0.52, M.steel);
    // Spinning glowing thermal crystal (scales & speeds up with beam tier!)
    const spin = animT * (2.5 + beamTier * 3.5);
    const sz = 0.36 + beamTier * 0.10;
    const coreCol = beamTier === 2 ? '#fef08a' : beamTier === 1 ? M.glow : M.primary;
    B.box(0, 0, 1.88, sz, sz, sz, coreCol, spin, spin * 0.7, 0);
  }

  // 14. CHANG CANNON (★ Signature) — Rolling 3D Brass Siege Carriage + Crewman
  function _modelChangCannon(M, walk, wheelRot, recoil) {
    const kick = recoil * 0.28;
    const bob = Math.abs(walk) * 0.04;
    // Heavy Oak Carriage Bed
    B.box(0, 0.08, 0.44 + bob, 0.86, 1.12, 0.32, M.wood);
    // Armored Front Blast Shield
    B.box(0, 0.54, 0.76 + bob, 1.06, 0.14, 0.62, M.primary);
    B.box(0, 0.60, 0.76 + bob, 0.88, 0.08, 0.42, M.gold);
    // 2 Large Rolling Spoked 3D Wheels
    B.box(-0.56, 0.10, 0.44, 0.18, 0.74, 0.74, M.wood, wheelRot);
    B.box( 0.56, 0.10, 0.44, 0.18, 0.74, 0.74, M.wood, wheelRot);
    B.box(-0.62, 0.10, 0.44, 0.12, 0.28, 0.28, M.gold, wheelRot);
    B.box( 0.62, 0.10, 0.44, 0.12, 0.28, 0.28, M.gold, wheelRot);
    // Massive Brass-Gold Siege Mortar Barrel
    B.box(0, 0.32 - kick, 0.86 + bob, 0.50, 1.28, 0.48, M.gold, -0.12);
    B.box(0, 0.92 - kick, 0.94 + bob, 0.58, 0.18, 0.56, M.darkSteel, -0.12);
    // Tiny 3D Crew Engineer behind the carriage pushing!
    const crewBob = Math.abs(walk) * 0.07;
    B.box(0, -0.64, 0.52 + crewBob, 0.42, 0.30, 0.48, M.primary);
    B.box(0, -0.62, 0.92 + crewBob, 0.34, 0.34, 0.34, M.skin);
    B.box(0, -0.62, 1.12 + crewBob, 0.42, 0.42, 0.16, M.darkSteel); // Engineer cap
  }

  // 15. GRAND CHANG (★ Signature) — Towering 3D Crowned Champion with Cape & Greatblade
  function _modelGrandChang(M, walk, bob, chop, charging, animT) {
    const legSwing = walk * (charging ? 0.85 : 0.55);
    const lean = charging ? 0.24 : 0;
    // Heavy royal greaves
    B.limb(-0.24, 0, 0.52 + bob, 0, 0, -0.26, 0.30, 0.30, 0.52, M.darkSteel, legSwing);
    B.limb( 0.24, 0, 0.52 + bob, 0, 0, -0.26, 0.30, 0.30, 0.52, M.darkSteel, -legSwing);
    // Broad royal plate cuirass + gold breastplate trim
    B.box(0, 0, 0.96 + bob, 0.86, 0.58, 0.78, M.primary, lean);
    B.box(0, 0.06, 1.02 + bob, 0.62, 0.54, 0.44, M.gold, lean);
    // Flowing Royal Cape billowing behind!
    const capeWave = -0.28 - (charging ? 0.42 : Math.sin(animT * 5) * 0.08);
    B.limb(0, -0.28, 1.24 + bob, 0, -0.06, -0.44, 0.78, 0.12, 0.88, M.cloak, capeWave);
    // Massive gilded shoulder pauldrons
    B.box(-0.56, 0, 1.22 + bob, 0.34, 0.48, 0.34, M.gold, lean);
    B.box( 0.56, 0, 1.22 + bob, 0.34, 0.48, 0.34, M.gold, lean);
    // Armored Head + 3D Spiked Chang Crown!
    B.box(0, 0.04, 1.56 + bob, 0.52, 0.50, 0.48, M.darkSteel, lean);
    B.box(0, 0.29, 1.58 + bob, 0.36, 0.08, 0.10, charging ? M.glow : M.trim, 0, 0, 0, false);
    // Crown base + 3 sharp crown spikes
    B.box(0, 0.04, 1.84 + bob, 0.56, 0.54, 0.14, M.gold);
    B.pyramid(-0.18, 0.22, 1.90 + bob, 0.14, 0.14, 0.24, M.gold);
    B.pyramid( 0.00, 0.24, 1.90 + bob, 0.16, 0.16, 0.30, M.gold);
    B.pyramid( 0.18, 0.22, 1.90 + bob, 0.14, 0.14, 0.24, M.gold);
    // Left arm armored gauntlet
    B.limb(-0.58, 0.06, 1.12 + bob, 0, 0.12, -0.24, 0.24, 0.28, 0.52, M.darkSteel, -legSwing * 0.5 + 0.3);
    // Right arm + Gilded Greatblade (lowers forward into charge lance stance when charging!)
    const bladePitch = chop !== 0
      ? chop * 1.35
      : charging
        ? 1.15
        : legSwing * 0.4 + 0.35;
    B.limb(0.58, 0.08, 1.12 + bob, 0, 0.12, -0.24, 0.24, 0.28, 0.52, M.darkSteel, bladePitch * 0.7);
    B.limb(0.62, 0.10, 1.10 + bob, 0, 0.64, 0.02, 0.14, 1.24, 0.28, M.steel, bladePitch - 0.35);
    B.limb(0.62, 0.10, 1.10 + bob, 0, 0.20, 0.02, 0.36, 0.14, 0.18, M.gold, bladePitch - 0.35);
  }

  /* ========================================================================
     Live 3D Tower Defenders (Princess Archer on Wing Towers & Crowned King)
     ======================================================================== */
  function drawTowerFigure(ctx, theme, tower, cx, cy, tile, animT) {
    const M = getMaterials(theme, tower.team, tower.hitFlash > 0);
    const lw = Math.max(0.85, Math.min(1.35, tile * 0.052));
    const idle = Math.sin(animT * 3.0 + (tower.team === 'player' ? 0 : 2)) * 0.04;

    if (tower.kind === 'king') {
      const yaw = tower.awake ? tower.aimAngle : (tower.team === 'player' ? -Math.PI / 2 : Math.PI / 2);
      B.begin(cx, cy, tile, yaw, M.ink);

      // Crowned 3D Chang King standing on royal battlement!
      const rise = tower.wakeAnim || 0;
      const kingOffY = -rise * 0.44;
      const kingZ = rise * 0.12;
      B.box(0, kingOffY, 0.32 + kingZ + idle, 0.70, 0.48, 0.62, M.primary);
      B.box(0, kingOffY + 0.04, 0.36 + kingZ + idle, 0.28, 0.46, 0.48, M.trim);
      B.box(0, kingOffY, 0.80 + kingZ + idle, 0.48, 0.46, 0.44, M.skin);
      _faceEyes(0, kingOffY + 0.24, 0.84 + kingZ + idle, 0.11, 0.07, M.ink);
      B.box(0, kingOffY + 0.22, 0.68 + kingZ + idle, 0.42, 0.14, 0.20, M.hair);
      // Golden King Crown
      B.box(0, kingOffY, 1.06 + kingZ + idle, 0.54, 0.50, 0.14, M.gold);
      B.pyramid(-0.16, kingOffY + 0.16, 1.13 + kingZ + idle, 0.12, 0.12, 0.20, M.gold);
      B.pyramid( 0.00, kingOffY + 0.18, 1.13 + kingZ + idle, 0.14, 0.14, 0.26, M.gold);
      B.pyramid( 0.16, kingOffY + 0.16, 1.13 + kingZ + idle, 0.12, 0.12, 0.20, M.gold);

      // When awakened, heavy 3D Brass King Cannon rises cleanly in front of the King!
      if (rise > 0.15) {
        const kick = (tower.recoil || 0) * 0.24;
        const cz = 0.18 + rise * 0.28;
        B.box(0, 0.58 - kick, cz, 0.42, 0.96, 0.38, M.darkSteel);
        B.box(0, 1.06 - kick, cz, 0.50, 0.16, 0.46, M.gold);
      }

      B.flush(ctx, lw);
    } else {
      // 3D Princess Archer atop Wing Tower
      B.begin(cx, cy, tile, tower.aimAngle, M.ink);
      const kick = (tower.recoil || 0) * 0.18;
      B.box(0, 0, 0.28 + idle, 0.48, 0.38, 0.52, M.primary);
      B.box(0, 0, 0.72 + idle, 0.40, 0.40, 0.38, M.skin);
      _faceEyes(0, 0.21, 0.73 + idle, 0.09, 0.06, M.ink);
      B.box(0, -0.04, 0.92 + idle, 0.44, 0.44, 0.14, M.gold);
      // Bow aiming cleanly at target
      B.box(0, 0.40 - kick, 0.46 + idle, 0.64, 0.11, 0.11, M.wood);
      B.box(0, 0.44 - kick, 0.46 + idle, 0.08, 0.48, 0.08, M.trim);
      B.flush(ctx, lw);
    }
  }

  global.CRModels3D = {
    drawCharacter,
    drawTowerFigure,
  };
})(window);
