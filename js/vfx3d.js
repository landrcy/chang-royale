/* ==========================================================================
   Chang Royale — 3D Visual Effects Engine (Three.js r170)
   Manages 3D projectiles, in-flight spells (Fireball meteor, Arrow volley,
   Royal Chang Ink Stamp), ramping Inferno beams, melee slashes, Whirl Blade
   360° arcs, Grand Chang golden charge-cleaves, tower collapses & particles.
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';

const GRID_HALF_W = 9.0;
const GRID_HALF_H = 16.0;
const HEIGHT_SCALE = 1.55;
const MAX_PARTICLES = 220;

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _tmpQuat = new THREE.Quaternion();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function toWX(gx) {
  return gx - GRID_HALF_W;
}

function toWZ(gy) {
  return gy - GRID_HALF_H;
}

function toWY(gz) {
  return (gz || 0) * HEIGHT_SCALE;
}

/* ==========================================================================
   Procedural Canvas Textures for Scorch Marks, Rune Seals & Soft Glows
   ========================================================================== */
function createScorchTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const cx = 128;
  const cy = 128;

  // Charred dark soot core + ragged fiery ember ring
  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
  grad.addColorStop(0.0, 'rgba(14, 10, 8, 0.92)');
  grad.addColorStop(0.45, 'rgba(26, 17, 12, 0.78)');
  grad.addColorStop(0.72, 'rgba(72, 32, 14, 0.36)');
  grad.addColorStop(1.0, 'rgba(20, 12, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle radial blast streaks
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.12;
    const len = 72 + ((i * 37) % 44);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(12, 8, 6, 0.32)';
    ctx.beginPath();
    ctx.moveTo(16, -4);
    ctx.lineTo(len, 0);
    ctx.lineTo(16, 4);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-a);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSealImprintTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const cx = 128;
  const cy = 128;

  // Soft violet-gold aura glow
  const glow = ctx.createRadialGradient(cx, cy, 24, cx, cy, 124);
  glow.addColorStop(0.0, 'rgba(139, 92, 246, 0.55)');
  glow.addColorStop(0.55, 'rgba(109, 40, 217, 0.34)');
  glow.addColorStop(0.82, 'rgba(245, 197, 66, 0.28)');
  glow.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);

  // Ornate octagonal royal seal border
  ctx.strokeStyle = 'rgba(250, 212, 92, 0.95)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(196, 181, 253, 0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 7]);
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp gold royal 'C' crest in the center
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx + 4, cy, 38, Math.PI * 0.24, Math.PI * 1.76, false);
  ctx.stroke();

  // Four cardinal seal notches
  ctx.fillStyle = '#fde047';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 94, cy + Math.sin(a) * 94);
    ctx.rotate(a + Math.PI / 4);
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrescentGeometry(innerR, outerR, arcAngle, height) {
  const shape = new THREE.Shape();
  const segs = 22;
  const half = arcAngle * 0.5;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = -half + t * arcAngle;
    const taper = Math.sin(t * Math.PI);
    const r = lerp(innerR, outerR, 0.22 + 0.78 * taper);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const t = i / segs;
    const a = -half + t * arcAngle;
    const r = innerR + (outerR - innerR) * 0.08 * (1 - Math.sin(t * Math.PI));
    shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 12,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height * 0.5, 0);
  return geo;
}

/* ==========================================================================
   VFXManager — All 3D Projectiles, Spells, Beams, Bursts & Particles
   ========================================================================== */
export class VFXManager {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures || {};
    this.group = new THREE.Group();
    this.group.name = 'VFXRoot';
    this.scene.add(this.group);

    this.projectileMap = new Map(); // id -> { mesh, sx, sy, sz, totalDist, smokeTimer, style }
    this.spellMap = new Map();      // id -> { type, group, data }
    this.beamMap = new Map();       // unitId -> { group, core, sheath, tipGlow, hitGlow, sparkTimer }
    this.seenEffects = new WeakSet();
    this.particles = [];
    this.transients = [];

    // Fixed pool of 3 reusable dynamic PointLights (zero shader recompiles!)
    this.lightPool = [];
    this.lightRequests = [];
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xff8822, 0, 14, 1.7);
      pl.position.set(0, -30, 0);
      this.group.add(pl);
      this.lightPool.push(pl);
    }

    this._initSharedAssets();
  }

  _initSharedAssets() {
    this.scorchTex = createScorchTexture();
    this.sealTex = createSealImprintTexture();

    this.geo = {
      sphereLow: new THREE.SphereGeometry(1, 10, 8),
      sphereMed: new THREE.SphereGeometry(1, 16, 12),
      dodeca: new THREE.DodecahedronGeometry(1, 0),
      boxRubble: new THREE.BoxGeometry(1, 0.72, 0.85),
      ringThin: new THREE.RingGeometry(0.76, 1.0, 32),
      ringWide: new THREE.RingGeometry(0.45, 1.0, 32),
      disc: new THREE.CircleGeometry(1, 28),
      torusRing: new THREE.TorusGeometry(1, 0.085, 8, 32),
      cylOpen: new THREE.CylinderGeometry(1, 1, 1, 16, 1, true),
      beamCyl: new THREE.CylinderGeometry(1, 1, 1, 12, 1, false),
      coneFlame: new THREE.ConeGeometry(1, 2.4, 10, 1, true),
      // Arrow components (oriented along +Z!)
      arrowShaft: new THREE.CylinderGeometry(0.024, 0.024, 0.82, 6),
      arrowHead: new THREE.ConeGeometry(0.068, 0.22, 5),
      arrowFletch: new THREE.PlaneGeometry(0.14, 0.22),
      // Slug / Needle tracer
      tracerCore: new THREE.CylinderGeometry(0.032, 0.055, 0.65, 6),
      // Crescent arcs
      slashArc: createCrescentGeometry(0.55, 1.15, Math.PI * 0.72, 0.07),
      cleaveArc: createCrescentGeometry(0.45, 1.15, Math.PI * 0.96, 0.11),
      spinArc: createCrescentGeometry(0.58, 1.04, Math.PI * 1.78, 0.08),
    };

    this.geo.ringThin.rotateX(-Math.PI / 2);
    this.geo.ringWide.rotateX(-Math.PI / 2);
    this.geo.disc.rotateX(-Math.PI / 2);
    this.geo.torusRing.rotateX(Math.PI / 2);
    this.geo.arrowShaft.rotateX(Math.PI / 2);
    this.geo.arrowHead.rotateX(Math.PI / 2);
    this.geo.arrowHead.translate(0, 0, 0.48);
    this.geo.tracerCore.rotateX(Math.PI / 2);
    this.geo.coneFlame.rotateX(-Math.PI / 2);

    this.mat = {
      woodShaft: new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.78, metalness: 0.05 }),
      steelTip: new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.25, metalness: 0.86 }),
      fletchBlue: new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.6, side: THREE.DoubleSide }),
      fletchRed: new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6, side: THREE.DoubleSide }),
      fletchGold: new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.45, side: THREE.DoubleSide }),
      ironShell: new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.35, metalness: 0.82, emissive: 0x3a1406, emissiveIntensity: 0.35 }),
      brassShell: new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.24, metalness: 0.88, emissive: 0xff6b12, emissiveIntensity: 0.45 }),
      lavaCore: new THREE.MeshBasicMaterial({ color: 0xfff3c4 }),
      fireOuter: new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false }),
      emberGlow: new THREE.MeshBasicMaterial({ color: 0xffa428, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      orbBlue: new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      orbRed: new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      slugGold: new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      obsidian: new THREE.MeshStandardMaterial({ color: 0x161724, roughness: 0.28, metalness: 0.55 }),
      goldTrim: new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.22, metalness: 0.9, emissive: 0x5c3c05, emissiveIntensity: 0.3 }),
      sealRune: new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      stoneRubble: new THREE.MeshStandardMaterial({
        color: 0x8f8a82,
        map: this.textures.stoneMap || null,
        roughness: 0.88,
        metalness: 0.05,
      }),
    };
  }

  /* ------------------------------------------------------------------------
     Dynamic Light Pool Request (consumed & applied once per frame)
     ------------------------------------------------------------------------ */
  _requestLight(x, y, z, colorHex, intensity, distance, priority) {
    if (intensity <= 0.05) return;
    this.lightRequests.push({ x, y, z, colorHex, intensity, distance: distance || 12, priority: priority || 1 });
  }

  _flushLights() {
    this.lightRequests.sort((a, b) => b.priority - a.priority || b.intensity - a.intensity);
    for (let i = 0; i < this.lightPool.length; i++) {
      const pl = this.lightPool[i];
      const req = this.lightRequests[i];
      if (req) {
        pl.position.set(req.x, req.y, req.z);
        pl.color.setHex(req.colorHex);
        pl.intensity = req.intensity;
        pl.distance = req.distance;
      } else {
        pl.intensity = 0;
      }
    }
    this.lightRequests.length = 0;
  }

  /* ------------------------------------------------------------------------
     Reusable 3D Props Builders (Arrows, Shells, Royal Chang Seal)
     ------------------------------------------------------------------------ */
  _buildArrowMesh(team, scale = 1.0) {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(this.geo.arrowShaft, this.mat.woodShaft);
    const head = new THREE.Mesh(this.geo.arrowHead, this.mat.steelTip);
    const fMat = team === 'player' ? this.mat.fletchBlue : team === 'enemy' ? this.mat.fletchRed : this.mat.fletchGold;

    const f1 = new THREE.Mesh(this.geo.arrowFletch, fMat);
    f1.position.set(0, 0, -0.32);
    f1.rotation.y = Math.PI / 2;

    const f2 = new THREE.Mesh(this.geo.arrowFletch, fMat);
    f2.position.set(0, 0, -0.32);
    f2.rotation.x = Math.PI / 2;
    f2.rotation.z = Math.PI / 2;

    g.add(shaft, head, f1, f2);
    if (scale !== 1.0) g.scale.setScalar(scale);
    return g;
  }

  _buildRoyalSealGroup() {
    const g = new THREE.Group();

    // Heavy stepped ebony base block
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.16, 0.42, 8), this.mat.obsidian);
    base.position.y = 0.21;
    base.castShadow = true;
    g.add(base);

    // Burnished gold collar plate
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.05, 0.14, 8), this.mat.goldTrim);
    collar.position.y = 0.48;
    collar.castShadow = true;
    g.add(collar);

    // Tapered obsidian grip waist
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 0.72, 12), this.mat.obsidian);
    neck.position.y = 0.90;
    neck.castShadow = true;
    g.add(neck);

    // Gold decorative ring on waist
    const waistBand = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 20), this.mat.goldTrim);
    waistBand.rotation.x = Math.PI / 2;
    waistBand.position.y = 0.92;
    g.add(waistBand);

    // Crowned royal gold pommel knob
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), this.mat.goldTrim);
    pommel.position.y = 1.45;
    pommel.scale.set(1, 0.88, 1);
    pommel.castShadow = true;
    g.add(pommel);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.36, 6), this.mat.goldTrim);
    finial.position.y = 1.92;
    g.add(finial);

    // Glowing violet-gold rune ring under the stamp face
    const runeDisc = new THREE.Mesh(this.geo.disc, this.mat.sealRune);
    runeDisc.position.y = 0.02;
    runeDisc.scale.setScalar(1.18);
    g.add(runeDisc);

    return g;
  }

  _buildProjectileMesh(p) {
    const g = new THREE.Group();
    const style = p.style || 'arrow';

    if (style === 'arrow') {
      const arrow = this._buildArrowMesh(p.team, 1.12);
      g.add(arrow);
      // Subtle translucent wind trail
      const trailMat = new THREE.MeshBasicMaterial({
        color: p.team === 'player' ? 0x93c5fd : 0xfca5a5,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const trail = new THREE.Mesh(this.geo.tracerCore, trailMat);
      trail.scale.set(0.42, 0.42, 1.25);
      trail.position.z = -0.58;
      g.add(trail);
    } else if (style === 'slug') {
      const core = new THREE.Mesh(this.geo.tracerCore, this.mat.slugGold);
      core.scale.set(1.1, 1.1, 1.35);
      const tip = new THREE.Mesh(this.geo.sphereLow, this.mat.lavaCore);
      tip.scale.setScalar(0.09);
      tip.position.z = 0.36;
      g.add(core, tip);
    } else if (style === 'shell') {
      const ball = new THREE.Mesh(this.geo.sphereMed, this.mat.ironShell);
      ball.scale.setScalar(0.24);
      ball.castShadow = true;
      const halo = new THREE.Mesh(this.geo.sphereLow, this.mat.fireOuter);
      halo.scale.setScalar(0.29);
      g.add(ball, halo);
    } else if (style === 'chang_shell') {
      // Heavy gilded Chang Cannon mortar shell with glowing brass band
      const body = new THREE.Mesh(this.geo.sphereMed, this.mat.brassShell);
      body.scale.set(0.32, 0.32, 0.44);
      body.castShadow = true;
      const band = new THREE.Mesh(this.geo.torusRing, this.mat.lavaCore);
      band.rotation.x = 0;
      band.scale.setScalar(0.34);
      const tail = new THREE.Mesh(this.geo.coneFlame, this.mat.fireOuter);
      tail.scale.set(0.26, 0.26, 0.42);
      tail.position.z = -0.52;
      g.add(body, band, tail);
    } else if (style === 'ember') {
      const core = new THREE.Mesh(this.geo.sphereLow, this.mat.lavaCore);
      core.scale.setScalar(0.18);
      const flame = new THREE.Mesh(this.geo.sphereMed, this.mat.fireOuter);
      flame.scale.set(0.32, 0.32, 0.44);
      const tail = new THREE.Mesh(this.geo.coneFlame, this.mat.emberGlow);
      tail.scale.set(0.24, 0.24, 0.35);
      tail.position.z = -0.35;
      g.add(core, flame, tail);
    } else if (style === 'orb') {
      const core = new THREE.Mesh(this.geo.sphereLow, this.mat.lavaCore);
      core.scale.setScalar(0.21);
      const aura = new THREE.Mesh(this.geo.sphereMed, p.team === 'player' ? this.mat.orbBlue : this.mat.orbRed);
      aura.scale.setScalar(0.36);
      const ring = new THREE.Mesh(this.geo.torusRing, this.mat.emberGlow);
      ring.scale.setScalar(0.38);
      ring.userData.spinRing = true;
      g.add(core, aura, ring);
    } else {
      // 'needle' (Sky Minions) or fallback arcane bolt
      const boltMat = p.team === 'player' ? this.mat.orbBlue : this.mat.orbRed;
      const dart = new THREE.Mesh(this.geo.tracerCore, boltMat);
      dart.scale.set(1.05, 1.05, 1.0);
      const tip = new THREE.Mesh(this.geo.sphereLow, this.mat.lavaCore);
      tip.scale.setScalar(0.08);
      tip.position.z = 0.26;
      g.add(dart, tip);
    }

    return g;
  }

  /* ------------------------------------------------------------------------
     Particle Spawner (Embers, Smoke, Sparks, Masonry Rubble, Motes)
     ------------------------------------------------------------------------ */
  _spawnParticle(opts) {
    if (this.particles.length >= MAX_PARTICLES) return;

    const kind = opts.kind || 'ember';
    let geo = this.geo.sphereLow;
    let mat;

    if (kind === 'rubble') {
      geo = this.geo.boxRubble;
      mat = this.mat.stoneRubble;
    } else if (kind === 'smoke') {
      geo = this.geo.dodeca;
      mat = new THREE.MeshLambertMaterial({
        color: opts.color !== undefined ? opts.color : 0x3b383c,
        transparent: true,
        opacity: opts.opacity !== undefined ? opts.opacity : 0.72,
        depthWrite: false,
      });
    } else {
      // Additive glowing spark / ember / mote
      geo = kind === 'spark' ? this.geo.dodeca : this.geo.sphereLow;
      mat = new THREE.MeshBasicMaterial({
        color: opts.color !== undefined ? opts.color : 0xff9b28,
        transparent: true,
        opacity: opts.opacity !== undefined ? opts.opacity : 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(opts.x, opts.y, opts.z);
    const s0 = opts.scale0 !== undefined ? opts.scale0 : 0.16;
    mesh.scale.setScalar(s0);
    if (kind === 'rubble') {
      mesh.castShadow = true;
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    }
    this.group.add(mesh);

    this.particles.push({
      mesh,
      ownsMaterial: kind !== 'rubble',
      kind,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      vz: opts.vz || 0,
      gravity: opts.gravity !== undefined ? opts.gravity : -9.8,
      drag: opts.drag !== undefined ? opts.drag : 0.96,
      bounce: opts.bounce || 0,
      scale0: s0,
      scale1: opts.scale1 !== undefined ? opts.scale1 : 0.01,
      opacity0: opts.opacity !== undefined ? opts.opacity : 0.9,
      spinX: (Math.random() - 0.5) * (kind === 'rubble' ? 9 : 4),
      spinY: (Math.random() - 0.5) * (kind === 'rubble' ? 9 : 4),
      age: 0,
      dur: opts.dur || 0.55,
    });
  }

  _addTransient(mesh, dur, updateFn, ownsMaterials = true) {
    this.group.add(mesh);
    this.transients.push({
      mesh,
      age: 0,
      dur,
      updateFn,
      ownsMaterials,
    });
  }

  _disposeObjectMaterials(obj) {
    obj.traverse((child) => {
      if (child.isMesh && child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!this._isSharedMaterial(m)) {
            m.dispose();
          }
        }
      }
    });
  }

  _isSharedMaterial(m) {
    for (const key in this.mat) {
      if (this.mat[key] === m) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------------
     Main Frame Sync Entry Point
     ------------------------------------------------------------------------ */
  update(engine, dt, animT) {
    if (!engine) {
      this._updateParticlesAndTransients(dt, animT);
      this._flushLights();
      return;
    }

    this._syncProjectiles(engine, dt, animT);
    this._syncSpells(engine, dt, animT);
    this._syncInfernoBeams(engine, dt, animT);
    this._syncEngineEffects(engine);
    this._updateParticlesAndTransients(dt, animT);
    this._flushLights();
  }

  /* ------------------------------------------------------------------------
     1. Projectiles Sync
     ------------------------------------------------------------------------ */
  _syncProjectiles(engine, dt, animT) {
    const projs = engine.projectiles || [];
    const activeIds = new Set();

    for (let i = 0; i < projs.length; i++) {
      const p = projs[i];
      activeIds.add(p.id);

      let rec = this.projectileMap.get(p.id);
      const wx = toWX(p.x);
      const wz = toWZ(p.y);
      const baseWY = Math.max(0.45, toWY(p.z || 0.5));

      if (!rec) {
        const mesh = this._buildProjectileMesh(p);
        mesh.position.set(wx, baseWY, wz);
        this.group.add(mesh);

        const totalDist = Math.max(0.5, Math.hypot(p.tx - p.x, p.ty - p.y));
        rec = {
          mesh,
          style: p.style || 'arrow',
          team: p.team,
          startY: baseWY,
          endY: p.targetType === 'tower' ? 1.8 : 0.72,
          totalDist,
          prevX: wx,
          prevY: baseWY,
          prevZ: wz,
          smokeTimer: 0,
        };
        this.projectileMap.set(p.id, rec);
      }

      // Compute realistic parabolic arc height
      const remDist = Math.hypot(p.tx - p.x, p.ty - p.y);
      const prog = clamp(1 - remDist / rec.totalDist, 0, 1);
      const arcBoost =
        rec.style === 'chang_shell' ? Math.min(3.4, rec.totalDist * 0.42)
        : rec.style === 'shell' ? Math.min(1.6, rec.totalDist * 0.22)
        : rec.style === 'arrow' ? Math.min(1.8, rec.totalDist * 0.25)
        : rec.style === 'orb' || rec.style === 'ember' ? Math.min(0.95, rec.totalDist * 0.14)
        : 0.25;

      const wy = lerp(rec.startY, rec.endY, prog) + Math.sin(prog * Math.PI) * arcBoost;

      rec.mesh.position.set(wx, wy, wz);

      // Orient cleanly along true 3D flight velocity
      const dx = wx - rec.prevX;
      const dy = wy - rec.prevY;
      const dz = wz - rec.prevZ;
      if (dx * dx + dy * dy + dz * dz > 1e-6) {
        _tmpV1.set(wx + dx, wy + dy, wz + dz);
        rec.mesh.lookAt(_tmpV1);
      } else if (typeof p.angle === 'number') {
        rec.mesh.rotation.set(0, Math.PI * 0.5 - p.angle, 0);
      }

      // Spin magic orb rings or mortar shells
      if (rec.style === 'orb') {
        rec.mesh.children.forEach((ch) => {
          if (ch.userData.spinRing) {
            ch.rotation.x = animT * 9;
            ch.rotation.y = animT * 6;
          }
        });
      }

      // Spawn trailing smoke/ember particles for heavy shells & fire projectiles
      rec.smokeTimer -= dt;
      if (rec.smokeTimer <= 0) {
        if (rec.style === 'chang_shell') {
          rec.smokeTimer = 0.032;
          this._spawnParticle({
            kind: 'smoke',
            x: wx + (Math.random() - 0.5) * 0.12,
            y: wy + (Math.random() - 0.5) * 0.12,
            z: wz + (Math.random() - 0.5) * 0.12,
            vx: (Math.random() - 0.5) * 0.5,
            vy: 0.8 + Math.random() * 0.6,
            vz: (Math.random() - 0.5) * 0.5,
            gravity: 0.35,
            scale0: 0.16,
            scale1: 0.44,
            color: 0x524b44,
            opacity: 0.58,
            dur: 0.42,
          });
          this._spawnParticle({
            kind: 'ember',
            x: wx,
            y: wy,
            z: wz,
            vx: (Math.random() - 0.5) * 1.4,
            vy: 0.5 + Math.random() * 0.8,
            vz: (Math.random() - 0.5) * 1.4,
            gravity: -3.2,
            scale0: 0.11,
            scale1: 0.01,
            color: 0xffb833,
            dur: 0.28,
          });
        } else if (rec.style === 'shell') {
          rec.smokeTimer = 0.055;
          this._spawnParticle({
            kind: 'smoke',
            x: wx,
            y: wy,
            z: wz,
            vx: (Math.random() - 0.5) * 0.4,
            vy: 0.5,
            vz: (Math.random() - 0.5) * 0.4,
            gravity: 0.2,
            scale0: 0.11,
            scale1: 0.30,
            color: 0x646872,
            opacity: 0.48,
            dur: 0.32,
          });
        } else if (rec.style === 'ember' || rec.style === 'orb') {
          rec.smokeTimer = 0.04;
          this._spawnParticle({
            kind: 'ember',
            x: wx + (Math.random() - 0.5) * 0.12,
            y: wy + (Math.random() - 0.5) * 0.12,
            z: wz + (Math.random() - 0.5) * 0.12,
            vx: (Math.random() - 0.5) * 0.9,
            vy: 0.5 + Math.random() * 0.6,
            vz: (Math.random() - 0.5) * 0.9,
            gravity: -1.5,
            scale0: 0.12,
            scale1: 0.01,
            color: rec.style === 'orb' && rec.team === 'player' ? 0x60a5fa : 0xff7b1c,
            dur: 0.24,
          });
        }
      }

      rec.prevX = wx;
      rec.prevY = wy;
      rec.prevZ = wz;
    }

    // Remove finished projectiles
    for (const [id, rec] of this.projectileMap) {
      if (!activeIds.has(id)) {
        this.group.remove(rec.mesh);
        this._disposeObjectMaterials(rec.mesh);
        this.projectileMap.delete(id);
      }
    }
  }

  /* ------------------------------------------------------------------------
     2. In-Flight Spells Sync (Fireball Meteor, Arrow Volley, Ink Stamp)
     ------------------------------------------------------------------------ */
  _syncSpells(engine, dt, animT) {
    const spells = engine.spells || [];
    const activeIds = new Set();

    for (let i = 0; i < spells.length; i++) {
      const sp = spells[i];
      activeIds.add(sp.id);

      const cardId = sp.card ? sp.card.id : 'arrows';
      const t = clamp(sp.age / Math.max(0.05, sp.travelTime), 0, 1);
      const sx = toWX(sp.sx);
      const sz = toWZ(sp.sy);
      const tx = toWX(sp.tx);
      const tz = toWZ(sp.ty);
      const rad = (sp.card && sp.card.spellRadius) || 2.5;

      let rec = this.spellMap.get(sp.id);
      if (!rec) {
        rec = this._createInFlightSpell(sp, cardId, sx, sz, tx, tz, rad);
        this.spellMap.set(sp.id, rec);
      }

      if (cardId === 'fireball') {
        const mx = lerp(sx, tx, t);
        const mz = lerp(sz, tz, t);
        const my = lerp(3.8, 0.55, t) + Math.sin(t * Math.PI) * 9.8;

        rec.meteor.position.set(mx, my, mz);
        // Orient meteor along tangent
        const nextT = Math.min(1, t + 0.04);
        const nx = lerp(sx, tx, nextT);
        const nz = lerp(sz, tz, nextT);
        const ny = lerp(3.8, 0.55, nextT) + Math.sin(nextT * Math.PI) * 9.8;
        _tmpV1.set(nx, ny, nz);
        rec.meteor.lookAt(_tmpV1);
        rec.meteor.rotation.z = animT * 8;

        // Pulsing ground target warning ring
        if (rec.groundRing) {
          const pulse = 0.85 + 0.15 * Math.sin(animT * 24);
          rec.groundRing.scale.setScalar(rad * (0.45 + 0.55 * t));
          rec.groundRing.material.opacity = 0.35 + 0.38 * t * pulse;
        }

        // Dynamic fiery PointLight tracking the flying meteor!
        this._requestLight(mx, my, mz, 0xff7718, 9.5, 16, 3);

        // Rich molten ember & dark smoke wake
        rec.emitTimer -= dt;
        if (rec.emitTimer <= 0) {
          rec.emitTimer = 0.018;
          this._spawnParticle({
            kind: 'ember',
            x: mx + (Math.random() - 0.5) * 0.45,
            y: my + (Math.random() - 0.5) * 0.45,
            z: mz + (Math.random() - 0.5) * 0.45,
            vx: (Math.random() - 0.5) * 2.4,
            vy: (Math.random() - 0.3) * 1.8,
            vz: (Math.random() - 0.5) * 2.4,
            gravity: -4.0,
            scale0: 0.24,
            scale1: 0.02,
            color: Math.random() < 0.5 ? 0xffe066 : 0xff5a12,
            dur: 0.36,
          });
          if (Math.random() < 0.65) {
            this._spawnParticle({
              kind: 'smoke',
              x: mx + (Math.random() - 0.5) * 0.35,
              y: my + (Math.random() - 0.5) * 0.35,
              z: mz + (Math.random() - 0.5) * 0.35,
              vx: (Math.random() - 0.5) * 0.9,
              vy: 1.0 + Math.random() * 0.7,
              vz: (Math.random() - 0.5) * 0.9,
              gravity: 0.4,
              scale0: 0.26,
              scale1: 0.72,
              color: 0x2f2522,
              opacity: 0.52,
              dur: 0.5,
            });
          }
        }
      } else if (cardId === 'arrows') {
        // Animate 20 staggered 3D feathered arrows raining diagonally from the sky!
        const dirSign = sp.team === 'player' ? 1 : -1;
        for (let k = 0; k < rec.arrows.length; k++) {
          const item = rec.arrows[k];
          const lt = clamp((t - item.delay) / (1 - item.delay), 0, 1);
          const ax = lerp(item.startX, item.endX, lt);
          const az = lerp(item.startZ, item.endZ, lt);
          const ay = lerp(13.5 + item.altJitter, 0.16, lt * lt * 0.35 + lt * 0.65) + Math.sin(lt * Math.PI) * 1.4;
          item.mesh.position.set(ax, ay, az);
          item.mesh.visible = lt > 0.01;
          // Aim downward along steep diagonal flight vector
          _tmpV1.set(item.endX, 0.0, item.endZ - dirSign * 0.6);
          item.mesh.lookAt(_tmpV1);
        }
        if (rec.groundRing) {
          rec.groundRing.material.opacity = 0.25 + 0.32 * Math.sin(t * Math.PI);
        }
      } else if (cardId === 'ink_stamp') {
        // Massive 3D Royal Chang Seal slamming down from above!
        const slamEase = t * t * t; // accelerating slam!
        const syPos = lerp(9.2, 0.12, slamEase);
        rec.seal.position.set(tx, syPos, tz);
        rec.seal.rotation.y = lerp(0.55, 0, slamEase);
        const sScale = lerp(0.85, 1.38, slamEase);
        rec.seal.scale.setScalar(sScale);

        if (rec.groundRing) {
          rec.groundRing.scale.setScalar(rad * lerp(0.35, 1.0, t));
          rec.groundRing.material.opacity = 0.4 + 0.48 * t;
          rec.groundRing.rotation.z = animT * 3.5;
        }
        this._requestLight(tx, syPos + 0.5, tz, 0xc084fc, 6.5 * t, 12, 2);
      }
    }

    // Cleanup completed spells
    for (const [id, rec] of this.spellMap) {
      if (!activeIds.has(id)) {
        this.group.remove(rec.group);
        this._disposeObjectMaterials(rec.group);
        this.spellMap.delete(id);
      }
    }
  }

  _createInFlightSpell(sp, cardId, sx, sz, tx, tz, rad) {
    const group = new THREE.Group();
    this.group.add(group);

    if (cardId === 'fireball') {
      const meteor = new THREE.Group();
      const core = new THREE.Mesh(this.geo.sphereMed, this.mat.lavaCore);
      core.scale.setScalar(0.56);
      const midMat = new THREE.MeshBasicMaterial({
        color: 0xff8c1a,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mid = new THREE.Mesh(this.geo.dodeca, midMat);
      mid.scale.set(0.84, 0.84, 0.98);
      const outer = new THREE.Mesh(this.geo.sphereMed, this.mat.fireOuter);
      outer.scale.set(1.06, 1.06, 1.28);
      const tail = new THREE.Mesh(this.geo.coneFlame, this.mat.fireOuter);
      tail.scale.set(0.88, 0.88, 1.25);
      tail.position.z = -1.65;
      meteor.add(core, mid, outer, tail);
      group.add(meteor);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff6a1a,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const groundRing = new THREE.Mesh(this.geo.ringThin, ringMat);
      groundRing.position.set(tx, 0.06, tz);
      group.add(groundRing);

      return { group, meteor, groundRing, emitTimer: 0 };
    }

    if (cardId === 'arrows') {
      const arrows = [];
      const count = 20;
      const dirZ = sp.team === 'player' ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.45;
        const distR = rad * Math.sqrt((i + 0.5) / count) * 0.92;
        const endX = tx + Math.cos(ang) * distR;
        const endZ = tz + Math.sin(ang) * distR;
        const startX = lerp(endX, sx, 0.35) + (Math.random() - 0.5) * 1.1;
        const startZ = endZ + dirZ * (5.2 + Math.random() * 2.2);
        const mesh = this._buildArrowMesh(sp.team, 1.18);
        group.add(mesh);
        arrows.push({
          mesh,
          startX,
          startZ,
          endX,
          endZ,
          delay: (i % 5) * 0.055,
          altJitter: (i % 4) * 0.9,
        });
      }

      const ringMat = new THREE.MeshBasicMaterial({
        color: sp.team === 'player' ? 0x60a5fa : 0xf87171,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const groundRing = new THREE.Mesh(this.geo.ringThin, ringMat);
      groundRing.position.set(tx, 0.06, tz);
      groundRing.scale.setScalar(rad);
      group.add(groundRing);

      return { group, arrows, groundRing };
    }

    // Default: 'ink_stamp' — massive Royal Chang Seal descending from above
    const seal = this._buildRoyalSealGroup();
    seal.position.set(tx, 9.2, tz);
    group.add(seal);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const groundRing = new THREE.Mesh(this.geo.ringThin, ringMat);
    groundRing.position.set(tx, 0.07, tz);
    group.add(groundRing);

    return { group, seal, groundRing };
  }

  /* ------------------------------------------------------------------------
     3. Inferno Spire Ramping Thermal Beams
     ------------------------------------------------------------------------ */
  _syncInfernoBeams(engine, dt, animT) {
    const units = engine.units || [];
    const activeIds = new Set();

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || !u.card || u.card.attackType !== 'beam' || !u.beamTargetId) continue;

      const target = this._resolveBeamTarget(engine, u.beamTargetId);
      if (!target) continue;

      activeIds.add(u.id);
      let rec = this.beamMap.get(u.id);
      if (!rec) {
        rec = this._createInfernoBeam();
        this.beamMap.set(u.id, rec);
      }

      const tier = u.beamTier || 0;
      const sx = toWX(u.x);
      const sy = 2.42; // Inferno Spire crystal tip height
      const sz = toWZ(u.y);

      const tx = toWX(target.x);
      const ty = target.kind ? 2.0 : toWY(target.z || 0) + 0.85;
      const tz = toWZ(target.y);

      _tmpV1.set(sx, sy, sz);
      _tmpV2.set(tx, ty, tz);
      const beamLen = Math.max(0.1, _tmpV1.distanceTo(_tmpV2));

      // Midpoint and orientation
      _tmpV3.copy(_tmpV1).add(_tmpV2).multiplyScalar(0.5);
      rec.beamHolder.position.copy(_tmpV3);
      _tmpV3.copy(_tmpV2).sub(_tmpV1).normalize();
      _tmpQuat.setFromUnitVectors(_upVec, _tmpV3);
      rec.beamHolder.quaternion.copy(_tmpQuat);

      // Pulse thickness & ramp color across tiers 0 -> 1 -> 2
      const pulse = 1 + 0.14 * Math.sin(animT * (22 + tier * 10));
      const coreR = (tier === 2 ? 0.18 : tier === 1 ? 0.11 : 0.062) * pulse;
      const sheathR = (tier === 2 ? 0.38 : tier === 1 ? 0.24 : 0.14) * pulse;

      rec.core.scale.set(coreR, beamLen, coreR);
      rec.sheath.scale.set(sheathR, beamLen, sheathR);

      if (tier === 2) {
        rec.core.material.color.setHex(0xffffff);
        rec.sheath.material.color.setHex(0xffd24c);
        rec.sheath.material.opacity = 0.72;
        rec.hitGlow.material.color.setHex(0xfff4c2);
      } else if (tier === 1) {
        rec.core.material.color.setHex(0xffe680);
        rec.sheath.material.color.setHex(0xff8c1a);
        rec.sheath.material.opacity = 0.62;
        rec.hitGlow.material.color.setHex(0xffb833);
      } else {
        rec.core.material.color.setHex(0xffb347);
        rec.sheath.material.color.setHex(0xff5512);
        rec.sheath.material.opacity = 0.52;
        rec.hitGlow.material.color.setHex(0xff7722);
      }

      rec.tipGlow.position.set(sx, sy, sz);
      rec.tipGlow.scale.setScalar((0.26 + tier * 0.12) * pulse);
      rec.hitGlow.position.set(tx, ty, tz);
      rec.hitGlow.scale.setScalar((0.32 + tier * 0.18) * pulse);

      // Dynamic beam impact PointLight
      this._requestLight(
        tx,
        ty + 0.3,
        tz,
        tier === 2 ? 0xffe488 : 0xff7b1c,
        3.5 + tier * 2.8,
        8 + tier * 3,
        tier + 1
      );

      // Impact spark shower
      rec.sparkTimer -= dt;
      if (rec.sparkTimer <= 0) {
        rec.sparkTimer = tier === 2 ? 0.025 : tier === 1 ? 0.045 : 0.075;
        this._spawnParticle({
          kind: 'spark',
          x: tx + (Math.random() - 0.5) * 0.3,
          y: ty + (Math.random() - 0.5) * 0.3,
          z: tz + (Math.random() - 0.5) * 0.3,
          vx: (Math.random() - 0.5) * (3.2 + tier * 1.4),
          vy: 1.5 + Math.random() * (2.2 + tier),
          vz: (Math.random() - 0.5) * (3.2 + tier * 1.4),
          gravity: -9.5,
          scale0: 0.09 + tier * 0.04,
          scale1: 0.01,
          color: tier === 2 ? 0xffffff : 0xffb833,
          dur: 0.24 + Math.random() * 0.14,
        });
      }
    }

    for (const [id, rec] of this.beamMap) {
      if (!activeIds.has(id)) {
        this.group.remove(rec.group);
        this._disposeObjectMaterials(rec.group);
        this.beamMap.delete(id);
      }
    }
  }

  _resolveBeamTarget(engine, beamTargetId) {
    const idx = beamTargetId.indexOf(':');
    if (idx === -1) return null;
    const type = beamTargetId.slice(0, idx);
    const rawId = beamTargetId.slice(idx + 1);
    if (type === 'tower') {
      const towers = engine.towers || [];
      for (let i = 0; i < towers.length; i++) {
        if (towers[i].id === rawId && towers[i].alive) return towers[i];
      }
      return null;
    }
    const numId = Number(rawId);
    const units = engine.units || [];
    for (let i = 0; i < units.length; i++) {
      if (units[i].id === numId && units[i].alive) return units[i];
    }
    return null;
  }

  _createInfernoBeam() {
    const group = new THREE.Group();
    const beamHolder = new THREE.Group();

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffc864,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sheathMat = new THREE.MeshBasicMaterial({
      color: 0xff5a12,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.geo.beamCyl, coreMat);
    const sheath = new THREE.Mesh(this.geo.beamCyl, sheathMat);
    beamHolder.add(sheath, core);

    const tipGlow = new THREE.Mesh(
      this.geo.sphereLow,
      new THREE.MeshBasicMaterial({
        color: 0xffe488,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const hitGlow = new THREE.Mesh(
      this.geo.sphereLow,
      new THREE.MeshBasicMaterial({
        color: 0xff9422,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    group.add(beamHolder, tipGlow, hitGlow);
    this.group.add(group);
    return { group, beamHolder, core, sheath, tipGlow, hitGlow, sparkTimer: 0 };
  }

  /* ------------------------------------------------------------------------
     4. One-Shot Engine Effects Triggering (Explosions, Slashes, Collapses)
     ------------------------------------------------------------------------ */
  _syncEngineEffects(engine) {
    const effects = engine.effects || [];
    for (let i = 0; i < effects.length; i++) {
      const fx = effects[i];
      if (this.seenEffects.has(fx)) continue;
      this.seenEffects.add(fx);

      const wx = toWX(fx.x);
      const wz = toWZ(fx.y);
      const wy = toWY(fx.z || 0);
      const rad = fx.radius || 1.5;

      switch (fx.kind) {
        case 'fireball_blast':
          this._spawnFireballBlast(wx, wz, rad);
          break;
        case 'arrows_impact':
          this._spawnArrowsImpact(wx, wz, rad, fx.team);
          break;
        case 'ink_stamp':
          this._spawnInkStampImpact(wx, wz, rad);
          break;
        case 'chang_blast':
          this._spawnBlastExplosion(wx, wz, rad, 0xffb833, 0xff5a12, true);
          break;
        case 'splash_blast':
          this._spawnBlastExplosion(
            wx,
            wz,
            rad,
            fx.team === 'player' ? 0x60a5fa : 0xff7b29,
            0xffd066,
            false
          );
          break;
        case 'spin_arc':
          this._spawnSpinArc(wx, wz, rad, fx.team);
          break;
        case 'charge_cleave':
          this._spawnCleaveArc(wx, wz, rad, fx.angle || 0, true);
          break;
        case 'cleave_arc':
          this._spawnCleaveArc(wx, wz, rad, fx.angle || 0, false);
          break;
        case 'slash':
          this._spawnSlashArc(wx, wz, fx.angle || 0, fx.team);
          break;
        case 'deploy_ring':
          this._spawnDeployRing(wx, wz, rad, fx.team, Boolean(fx.signature));
          break;
        case 'poof':
          this._spawnDeathPoof(wx, wy + 0.55, wz, rad, fx.team);
          break;
        case 'tower_collapse':
          this._spawnTowerCollapse(wx, wz, rad, fx.team);
          break;
        default:
          break;
      }
    }
  }

  _spawnFireballBlast(wx, wz, rad) {
    // 1. Multi-layer expanding fireball dome
    const group = new THREE.Group();
    group.position.set(wx, 0.25, wz);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff8d6,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff5a12,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.geo.sphereMed, coreMat);
    const outer = new THREE.Mesh(this.geo.sphereMed, outerMat);
    group.add(outer, core);

    this._addTransient(group, 0.58, (t) => {
      const ease = 1 - Math.pow(1 - t, 3);
      const sOuter = lerp(0.4, rad * 1.08, ease);
      const sCore = lerp(0.3, rad * 0.72, ease);
      outer.scale.set(sOuter, sOuter * 0.82, sOuter);
      core.scale.set(sCore, sCore * 0.75, sCore);
      outerMat.opacity = (1 - t) * 0.85;
      coreMat.opacity = Math.max(0, 1 - t * 1.45);
      this._requestLight(wx, 1.8, wz, 0xff7718, (1 - t) * 14, 18, 4);
    });

    // 2. Fiery expanding ground shockwave torus
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffaa28,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.14, wz);
    this._addTransient(ring, 0.48, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.5);
      ring.scale.set(lerp(0.3, rad * 1.22, ease), 1, lerp(0.3, rad * 1.22, ease));
      ringMat.opacity = (1 - t) * 0.9;
    });

    // 3. Persistent fading charred scorch mark on turf
    const scorchMat = new THREE.MeshBasicMaterial({
      map: this.scorchTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const scorch = new THREE.Mesh(this.geo.disc, scorchMat);
    scorch.position.set(wx, 0.035, wz);
    scorch.scale.setScalar(rad * 1.08);
    scorch.rotation.z = Math.random() * Math.PI * 2;
    this._addTransient(scorch, 4.2, (t) => {
      scorchMat.opacity = t < 0.55 ? 0.85 : lerp(0.85, 0, (t - 0.55) / 0.45);
    });

    // 4. Bursting glowing embers
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * (rad * 2.2);
      this._spawnParticle({
        kind: 'ember',
        x: wx + (Math.random() - 0.5) * 0.4,
        y: 0.35 + Math.random() * 0.5,
        z: wz + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(a) * spd,
        vy: 3.2 + Math.random() * 4.8,
        vz: Math.sin(a) * spd,
        gravity: -10.5,
        scale0: 0.16 + Math.random() * 0.12,
        scale1: 0.01,
        color: i % 3 === 0 ? 0xfff099 : i % 3 === 1 ? 0xff9422 : 0xff4810,
        dur: 0.45 + Math.random() * 0.38,
      });
    }

    // 5. Rising billowing dark smoke puffs
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
      const rOff = Math.random() * rad * 0.55;
      this._spawnParticle({
        kind: 'smoke',
        x: wx + Math.cos(a) * rOff,
        y: 0.3 + Math.random() * 0.4,
        z: wz + Math.sin(a) * rOff,
        vx: Math.cos(a) * (0.7 + Math.random() * 1.1),
        vy: 1.6 + Math.random() * 2.0,
        vz: Math.sin(a) * (0.7 + Math.random() * 1.1),
        gravity: 0.4,
        drag: 0.94,
        scale0: 0.32,
        scale1: 1.15,
        color: i % 2 === 0 ? 0x2c2422 : 0x453b37,
        opacity: 0.68,
        dur: 0.78 + Math.random() * 0.42,
      });
    }
  }

  _spawnArrowsImpact(wx, wz, rad, team) {
    // 1. Crisp impact wind ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: team === 'player' ? 0x93c5fd : 0xfca5a5,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.ringThin, ringMat);
    ring.position.set(wx, 0.07, wz);
    this._addTransient(ring, 0.42, (t) => {
      ring.scale.setScalar(lerp(rad * 0.65, rad * 1.08, t));
      ringMat.opacity = (1 - t) * 0.75;
    });

    // 2. Embedded 3D arrows quivering in the turf then fading/sinking cleanly
    const stuckGroup = new THREE.Group();
    stuckGroup.position.set(wx, 0, wz);
    const dirSign = team === 'player' ? 1 : -1;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.35;
      const distR = rad * Math.sqrt((i + 0.4) / 14) * 0.88;
      const arrow = this._buildArrowMesh(team, 1.05);
      arrow.position.set(Math.cos(a) * distR, 0.24, Math.sin(a) * distR);
      arrow.rotation.set(dirSign * (0.95 + (Math.random() - 0.5) * 0.22), (Math.random() - 0.5) * 0.4, 0);
      stuckGroup.add(arrow);
    }
    this._addTransient(
      stuckGroup,
      1.35,
      (t) => {
        if (t < 0.18) {
          const vib = Math.sin(t * 95) * (1 - t / 0.18) * 0.06;
          stuckGroup.rotation.x = vib;
        } else if (t > 0.7) {
          const sink = (t - 0.7) / 0.3;
          stuckGroup.position.y = -sink * 0.55;
        }
      },
      false
    );

    // 3. Turf dust puffs
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const rOff = Math.random() * rad * 0.85;
      this._spawnParticle({
        kind: 'smoke',
        x: wx + Math.cos(a) * rOff,
        y: 0.14,
        z: wz + Math.sin(a) * rOff,
        vx: Math.cos(a) * 0.8,
        vy: 0.9 + Math.random() * 0.7,
        vz: Math.sin(a) * 0.8,
        gravity: -1.2,
        scale0: 0.15,
        scale1: 0.42,
        color: 0xd6cfc2,
        opacity: 0.48,
        dur: 0.38,
      });
    }
  }

  _spawnInkStampImpact(wx, wz, rad) {
    // 1. Massive 3D Royal Chang Seal resting on impact, pulsing, then lifting away cleanly
    const seal = this._buildRoyalSealGroup();
    seal.position.set(wx, 0.06, wz);
    seal.scale.setScalar(1.38);
    this._addTransient(
      seal,
      0.85,
      (t) => {
        if (t < 0.28) {
          // Impact squash rebound
          const sq = Math.sin((t / 0.28) * Math.PI);
          seal.scale.set(1.38 + sq * 0.16, 1.38 - sq * 0.22, 1.38 + sq * 0.16);
          seal.position.y = 0.05;
        } else {
          // Majestic levitate & shrink vanish
          const lt = (t - 0.28) / 0.72;
          seal.position.y = 0.05 + lt * lt * 3.8;
          seal.rotation.y = lt * 1.4;
          const sc = lerp(1.38, 0.05, lt * lt);
          seal.scale.setScalar(sc);
        }
        this._requestLight(wx, 1.6, wz, 0xc084fc, (1 - t) * 11, 15, 3);
      },
      false
    );

    // 2. Crackling violet-gold ground shockwave ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.14, wz);
    this._addTransient(ring, 0.56, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.6);
      const s = lerp(0.5, rad * 1.18, ease);
      ring.scale.set(s, 1.2, s);
      ringMat.opacity = (1 - t) * 0.95;
    });

    // 3. Secondary violet arcane shockwave
    const vRingMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const vRing = new THREE.Mesh(this.geo.ringWide, vRingMat);
    vRing.position.set(wx, 0.09, wz);
    this._addTransient(vRing, 0.62, (t) => {
      vRing.scale.setScalar(lerp(0.6, rad * 1.25, 1 - Math.pow(1 - t, 2)));
      vRingMat.opacity = (1 - t) * 0.72;
    });

    // 4. Lingering golden-violet Royal Chang Seal imprint on turf
    const imprintMat = new THREE.MeshBasicMaterial({
      map: this.sealTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const imprint = new THREE.Mesh(this.geo.disc, imprintMat);
    imprint.position.set(wx, 0.04, wz);
    imprint.scale.setScalar(rad * 1.02);
    this._addTransient(imprint, 2.6, (t) => {
      imprintMat.opacity = t < 0.5 ? 0.92 : lerp(0.92, 0, (t - 0.5) / 0.5);
    });

    // 5. Violet & burnished-gold crackling stun sparks
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 2.6 + Math.random() * 3.4;
      this._spawnParticle({
        kind: 'spark',
        x: wx + Math.cos(a) * 0.6,
        y: 0.25,
        z: wz + Math.sin(a) * 0.6,
        vx: Math.cos(a) * spd,
        vy: 2.4 + Math.random() * 3.2,
        vz: Math.sin(a) * spd,
        gravity: -7.5,
        scale0: 0.14,
        scale1: 0.01,
        color: i % 2 === 0 ? 0xfde047 : 0xc084fc,
        dur: 0.48 + Math.random() * 0.25,
      });
    }
  }

  _spawnBlastExplosion(wx, wz, rad, primaryHex, secondaryHex, isChangCannon) {
    const domeMat = new THREE.MeshBasicMaterial({
      color: primaryHex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(this.geo.sphereMed, domeMat);
    dome.position.set(wx, 0.25, wz);
    this._addTransient(dome, 0.38, (t) => {
      const s = lerp(0.3, rad * 0.95, 1 - Math.pow(1 - t, 3));
      dome.scale.set(s, s * 0.72, s);
      domeMat.opacity = (1 - t) * 0.85;
      if (isChangCannon) {
        this._requestLight(wx, 1.2, wz, 0xffaa28, (1 - t) * 8, 12, 2);
      }
    });

    const ringMat = new THREE.MeshBasicMaterial({
      color: secondaryHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.12, wz);
    this._addTransient(ring, 0.36, (t) => {
      const s = lerp(0.3, rad * 1.15, 1 - Math.pow(1 - t, 2.2));
      ring.scale.set(s, 1, s);
      ringMat.opacity = (1 - t) * 0.85;
    });

    if (isChangCannon) {
      const scorchMat = new THREE.MeshBasicMaterial({
        map: this.scorchTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const scorch = new THREE.Mesh(this.geo.disc, scorchMat);
      scorch.position.set(wx, 0.032, wz);
      scorch.scale.setScalar(rad * 0.82);
      this._addTransient(scorch, 2.5, (t) => {
        scorchMat.opacity = lerp(0.62, 0, t);
      });
    }

    const count = isChangCannon ? 14 : 9;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * (rad * 2.1);
      this._spawnParticle({
        kind: 'ember',
        x: wx,
        y: 0.35,
        z: wz,
        vx: Math.cos(a) * spd,
        vy: 2.0 + Math.random() * 2.8,
        vz: Math.sin(a) * spd,
        gravity: -8.5,
        scale0: isChangCannon ? 0.14 : 0.11,
        scale1: 0.01,
        color: i % 2 === 0 ? primaryHex : secondaryHex,
        dur: 0.32 + Math.random() * 0.22,
      });
    }
  }

  _spawnSpinArc(wx, wz, rad, team) {
    // Whirl Blade 360° glowing steel whirlwind ring
    const mat = new THREE.MeshBasicMaterial({
      color: team === 'player' ? 0xbae6fd : 0xfecaca,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arc = new THREE.Mesh(this.geo.spinArc, mat);
    arc.position.set(wx, 0.88, wz);
    arc.scale.setScalar(rad * 0.92);
    const startRot = Math.random() * Math.PI * 2;
    this._addTransient(arc, 0.32, (t) => {
      arc.rotation.y = startRot + t * Math.PI * 2.3;
      const s = rad * lerp(0.76, 1.04, t);
      arc.scale.set(s, 1.0, s);
      mat.opacity = Math.sin(t * Math.PI) * 0.92;
    });

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this._spawnParticle({
        kind: 'spark',
        x: wx + Math.cos(a) * rad * 0.82,
        y: 0.85,
        z: wz + Math.sin(a) * rad * 0.82,
        vx: -Math.sin(a) * 3.5,
        vy: 0.8 + Math.random() * 1.1,
        vz: Math.cos(a) * 3.5,
        gravity: -4.0,
        scale0: 0.1,
        scale1: 0.01,
        color: 0xffffff,
        dur: 0.24,
      });
    }
  }

  _spawnCleaveArc(wx, wz, rad, angle, charged) {
    // Grand Chang sweeping cleave / golden charge-cleave shockwave!
    const mat = new THREE.MeshBasicMaterial({
      color: charged ? 0xfde047 : 0xe2e8f0,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arc = new THREE.Mesh(this.geo.cleaveArc, mat);
    arc.position.set(wx, 0.92, wz);
    const baseRotY = -angle;
    arc.rotation.y = baseRotY;

    this._addTransient(arc, charged ? 0.42 : 0.26, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.5);
      const s = rad * lerp(0.62, charged ? 1.24 : 1.02, ease);
      arc.scale.set(s, charged ? 1.5 : 1.0, s);
      arc.rotation.y = baseRotY + lerp(-0.35, 0.35, t);
      mat.opacity = (1 - t) * 0.95;
      if (charged) {
        this._requestLight(wx, 1.3, wz, 0xf5c542, (1 - t) * 10, 14, 3);
      }
    });

    if (charged) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf5c542,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
      ring.position.set(wx, 0.14, wz);
      this._addTransient(ring, 0.45, (t) => {
        const s = lerp(0.35, rad * 1.25, 1 - Math.pow(1 - t, 2.4));
        ring.scale.set(s, 1, s);
        ringMat.opacity = (1 - t) * 0.9;
      });

      for (let i = 0; i < 16; i++) {
        const a = angle + (Math.random() - 0.5) * 1.9;
        const spd = 2.8 + Math.random() * 4.2;
        this._spawnParticle({
          kind: 'spark',
          x: wx,
          y: 0.75,
          z: wz,
          vx: Math.cos(a) * spd,
          vy: 1.8 + Math.random() * 2.8,
          vz: Math.sin(a) * spd,
          gravity: -7.5,
          scale0: 0.15,
          scale1: 0.01,
          color: i % 2 === 0 ? 0xfff3b0 : 0xf59e0b,
          dur: 0.38 + Math.random() * 0.2,
        });
      }
    }
  }

  _spawnSlashArc(wx, wz, angle, team) {
    const mat = new THREE.MeshBasicMaterial({
      color: team === 'player' ? 0xdbeafe : 0xfee2e2,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arc = new THREE.Mesh(this.geo.slashArc, mat);
    arc.position.set(wx, 0.82, wz);
    arc.rotation.y = -angle;
    arc.rotation.z = (Math.random() - 0.5) * 0.65;
    this._addTransient(arc, 0.2, (t) => {
      const s = lerp(0.55, 1.05, t);
      arc.scale.setScalar(s);
      mat.opacity = (1 - t) * 0.88;
    });

    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      this._spawnParticle({
        kind: 'spark',
        x: wx,
        y: 0.8,
        z: wz,
        vx: Math.cos(a) * 2.6,
        vy: 1.4 + Math.random() * 1.4,
        vz: Math.sin(a) * 2.6,
        gravity: -8.5,
        scale0: 0.08,
        scale1: 0.01,
        color: 0xffffff,
        dur: 0.2,
      });
    }
  }

  _spawnDeployRing(wx, wz, rad, team, signature) {
    const colorHex = signature ? 0xf5c542 : team === 'player' ? 0x3b82f6 : 0xef4444;

    // Expanding turf summon ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.ringThin, ringMat);
    ring.position.set(wx, 0.06, wz);
    this._addTransient(ring, 0.52, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.5);
      ring.scale.setScalar(lerp(0.35, rad * 1.25, ease));
      ringMat.opacity = (1 - t) * 0.88;
    });

    // Vertical light shimmer pillar
    const colMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: signature ? 0.52 : 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const col = new THREE.Mesh(this.geo.cylOpen, colMat);
    col.position.set(wx, 1.1, wz);
    this._addTransient(col, 0.48, (t) => {
      const r = lerp(rad * 0.55, rad * 0.95, t);
      col.scale.set(r, lerp(2.2, 3.4, t), r);
      colMat.opacity = (1 - t) * (signature ? 0.52 : 0.34);
    });

    // Rising summon motes
    const motes = signature ? 10 : 6;
    for (let i = 0; i < motes; i++) {
      const a = (i / motes) * Math.PI * 2;
      this._spawnParticle({
        kind: 'ember',
        x: wx + Math.cos(a) * rad * 0.55,
        y: 0.15,
        z: wz + Math.sin(a) * rad * 0.55,
        vx: Math.cos(a) * 0.4,
        vy: 2.2 + Math.random() * 1.6,
        vz: Math.sin(a) * 0.4,
        gravity: 0.2,
        scale0: signature ? 0.12 : 0.09,
        scale1: 0.01,
        color: colorHex,
        dur: 0.48 + Math.random() * 0.2,
      });
    }
  }

  _spawnDeathPoof(wx, wy, wz, rad, team) {
    const tint = team === 'player' ? 0xdbeafe : 0xfee2e2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 0.9 + Math.random() * 1.1;
      this._spawnParticle({
        kind: 'smoke',
        x: wx + Math.cos(a) * 0.2,
        y: wy + (Math.random() - 0.5) * 0.25,
        z: wz + Math.sin(a) * 0.2,
        vx: Math.cos(a) * spd,
        vy: 1.2 + Math.random() * 1.1,
        vz: Math.sin(a) * spd,
        gravity: 0.45,
        drag: 0.92,
        scale0: Math.max(0.18, rad * 0.28),
        scale1: Math.max(0.46, rad * 0.65),
        color: i % 2 === 0 ? 0xf8fafc : tint,
        opacity: 0.72,
        dur: 0.42 + Math.random() * 0.16,
      });
    }
    // Crisp elixir/soul wisp spark
    this._spawnParticle({
      kind: 'ember',
      x: wx,
      y: wy + 0.2,
      z: wz,
      vx: 0,
      vy: 2.6,
      vz: 0,
      gravity: 0,
      scale0: 0.16,
      scale1: 0.01,
      color: 0xe879f9,
      dur: 0.36,
    });
  }

  _spawnTowerCollapse(wx, wz, rad, team) {
    // 1. Massive multi-stage fiery explosion dome
    const group = new THREE.Group();
    group.position.set(wx, 0.8, wz);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff8d6,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff5a12,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.geo.sphereMed, coreMat);
    const outer = new THREE.Mesh(this.geo.sphereMed, outerMat);
    group.add(outer, core);

    this._addTransient(group, 0.85, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.8);
      const s = lerp(0.8, rad * 1.12, ease);
      outer.scale.set(s, s * 0.95, s);
      core.scale.setScalar(s * 0.66);
      outerMat.opacity = (1 - t) * 0.9;
      coreMat.opacity = Math.max(0, 1 - t * 1.5);
      this._requestLight(wx, 2.8, wz, 0xff8022, (1 - t) * 18, 22, 5);
    });

    // 2. Twin golden & fiery ground shockwave rings
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.2, wz);
    this._addTransient(ring, 0.72, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.4);
      const s = lerp(0.6, rad * 1.45, ease);
      ring.scale.set(s, 1.3, s);
      ringMat.opacity = (1 - t) * 0.95;
    });

    // 3. Flying tumbling 3D castle masonry chunks with real gravity & turf bounce!
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 2.0 + Math.random() * 4.4;
      const sz = 0.22 + Math.random() * 0.26;
      this._spawnParticle({
        kind: 'rubble',
        x: wx + Math.cos(a) * (0.4 + Math.random() * 0.8),
        y: 0.8 + Math.random() * 2.2,
        z: wz + Math.sin(a) * (0.4 + Math.random() * 0.8),
        vx: Math.cos(a) * spd,
        vy: 4.5 + Math.random() * 5.2,
        vz: Math.sin(a) * spd,
        gravity: -16.5,
        drag: 0.985,
        bounce: 0.38,
        scale0: sz,
        scale1: sz * 0.25,
        dur: 1.25 + Math.random() * 0.55,
      });
    }

    // 4. Billowing dark smoke column & fiery embers
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const rOff = Math.random() * 1.2;
      this._spawnParticle({
        kind: 'smoke',
        x: wx + Math.cos(a) * rOff,
        y: 0.5 + Math.random() * 1.4,
        z: wz + Math.sin(a) * rOff,
        vx: Math.cos(a) * 1.1,
        vy: 2.2 + Math.random() * 2.4,
        vz: Math.sin(a) * 1.1,
        gravity: 0.35,
        drag: 0.95,
        scale0: 0.45,
        scale1: 1.45,
        color: i % 3 === 0 ? 0x262120 : 0x524b46,
        opacity: 0.72,
        dur: 1.05 + Math.random() * 0.55,
      });
    }

    const crownColor = team === 'enemy' ? 0xf5c542 : 0xff6b35;
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 4.8;
      this._spawnParticle({
        kind: 'ember',
        x: wx,
        y: 1.4,
        z: wz,
        vx: Math.cos(a) * spd,
        vy: 4.0 + Math.random() * 4.5,
        vz: Math.sin(a) * spd,
        gravity: -9.8,
        scale0: 0.2,
        scale1: 0.02,
        color: i % 2 === 0 ? crownColor : 0xff7718,
        dur: 0.65 + Math.random() * 0.4,
      });
    }
  }

  /* ------------------------------------------------------------------------
     5. Particle & Transient Lifecycle Update
     ------------------------------------------------------------------------ */
  _updateParticlesAndTransients(dt, animT) {
    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.dur) {
        this.group.remove(p.mesh);
        if (p.ownsMaterial && p.mesh.material) p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      const t = p.age / p.dur;
      p.vy += p.gravity * dt;
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vz *= damp;

      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      // Ground bounce for flying castle masonry rubble
      if (p.bounce > 0 && p.mesh.position.y < 0.14) {
        p.mesh.position.y = 0.14;
        if (p.vy < -0.5) {
          p.vy = -p.vy * p.bounce;
          p.vx *= 0.68;
          p.vz *= 0.68;
        } else {
          p.vy = 0;
          p.vx *= 0.8;
          p.vz *= 0.8;
        }
      }

      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.y += p.spinY * dt;

      const s = lerp(p.scale0, p.scale1, p.kind === 'rubble' ? Math.max(0, (t - 0.65) / 0.35) : t);
      p.mesh.scale.setScalar(Math.max(0.005, s));

      if (p.ownsMaterial && p.mesh.material) {
        p.mesh.material.opacity = p.opacity0 * (1 - t);
      }
    }

    // Update transients
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const tr = this.transients[i];
      tr.age += dt;
      if (tr.age >= tr.dur) {
        this.group.remove(tr.mesh);
        if (tr.ownsMaterials) {
          this._disposeObjectMaterials(tr.mesh);
        }
        this.transients.splice(i, 1);
        continue;
      }
      const t = tr.age / tr.dur;
      if (tr.updateFn) tr.updateFn(t, dt, animT);
    }
  }

  /* ------------------------------------------------------------------------
     Clear Active VFX (e.g., on Match Restart)
     ------------------------------------------------------------------------ */
  clear() {
    for (const [, rec] of this.projectileMap) {
      this.group.remove(rec.mesh);
      this._disposeObjectMaterials(rec.mesh);
    }
    this.projectileMap.clear();

    for (const [, rec] of this.spellMap) {
      this.group.remove(rec.group);
      this._disposeObjectMaterials(rec.group);
    }
    this.spellMap.clear();

    for (const [, rec] of this.beamMap) {
      this.group.remove(rec.group);
      this._disposeObjectMaterials(rec.group);
    }
    this.beamMap.clear();

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      this.group.remove(p.mesh);
      if (p.ownsMaterial && p.mesh.material) p.mesh.material.dispose();
    }
    this.particles.length = 0;

    for (let i = 0; i < this.transients.length; i++) {
      const tr = this.transients[i];
      this.group.remove(tr.mesh);
      if (tr.ownsMaterials) this._disposeObjectMaterials(tr.mesh);
    }
    this.transients.length = 0;

    for (let i = 0; i < this.lightPool.length; i++) {
      this.lightPool[i].intensity = 0;
    }
    this.lightRequests.length = 0;
    this.seenEffects = new WeakSet();
  }
}
