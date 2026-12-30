/* ==========================================================================
   Chang Royale — 3D Visual Effects Engine (Three.js r170)
   Manages ALL 50-card 3D projectiles, in-flight spells (Fireball, Arrows,
   Royal Ink Stamp, Rocket, Goblin Barrel, Zap, Freeze, Poison, Rage),
   rolling waves (The Log, Bowler Boulder), ticking Death Bombs, persistent
   Zones (Poison, Rage, Freeze), ramping Inferno beams, melee arcs, tower
   collapses, and the 10-Type GPU-Instanced Boiling Particle System.

   PERFORMANCE INVARIANTS:
   - ZERO dynamic PointLights (emissive additive halos handle VFX glow).
   - ZERO castShadow / receiveShadow on transient VFX meshes.
   - Shared geometries & materials for every repeating VFX prop.
   - Locked 60 FPS GPU-instanced BoilingParticleSystem (10 draw calls max).
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';
import { BoilingParticleSystem } from './boiling_particles.js';

const GRID_HALF_W = 9.0;
const GRID_HALF_H = 16.0;
const HEIGHT_SCALE = 1.55;
const MAX_PARTICLES = 120;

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
  return (gx || 0) - GRID_HALF_W;
}

function toWZ(gy) {
  return (gy || 0) - GRID_HALF_H;
}

function toWY(gz) {
  return (gz || 0) * HEIGHT_SCALE;
}

function parseColorHex(val, fallback) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.length > 0) {
    const clean = val.charAt(0) === '#' ? val.slice(1) : val;
    const parsed = parseInt(clean, 16);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}

function disableShadows(obj) {
  obj.traverse((child) => {
    child.castShadow = false;
    child.receiveShadow = false;
  });
  return obj;
}

/* ==========================================================================
   Procedural Canvas Textures for Scorch Marks & Royal Rune Seals
   (Gracefully returns null in headless Node smoke tests without document)
   ========================================================================== */
function createScorchTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const cx = 128;
  const cy = 128;

  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
  grad.addColorStop(0.0, 'rgba(14, 10, 8, 0.92)');
  grad.addColorStop(0.45, 'rgba(26, 17, 12, 0.78)');
  grad.addColorStop(0.72, 'rgba(72, 32, 14, 0.36)');
  grad.addColorStop(1.0, 'rgba(20, 12, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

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
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const cx = 128;
  const cy = 128;

  const glow = ctx.createRadialGradient(cx, cy, 24, cx, cy, 124);
  glow.addColorStop(0.0, 'rgba(139, 92, 246, 0.55)');
  glow.addColorStop(0.55, 'rgba(109, 40, 217, 0.34)');
  glow.addColorStop(0.82, 'rgba(245, 197, 66, 0.28)');
  glow.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);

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

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx + 4, cy, 38, Math.PI * 0.24, Math.PI * 1.76, false);
  ctx.stroke();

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
   VFXManager — All 3D Projectiles, Spells, Waves, Bombs, Zones, Beams & Boil
   ========================================================================== */
export class VFXManager {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures || {};
    this.group = new THREE.Group();
    this.group.name = 'VFXRoot';
    this.scene.add(this.group);

    // Event-driven 10-type GPU-instanced boiling particle system
    this.boil = new BoilingParticleSystem(this.group);

    this.projectileMap = new Map(); // id -> { mesh, ... }
    this.spellMap = new Map();      // id -> { group, ... }
    this.beamMap = new Map();       // unitId -> { group, ... }
    this.waveMap = new Map();       // waveId -> { group, roller, kind, ... }
    this.bombMap = new Map();       // bombId -> { group, body, ring, fill, fuseTip, ... }
    this.zoneMap = new Map();       // zoneId -> { group, kind, ... }

    this.seenEffects = new WeakSet();
    this.lastProcessedEventId = 0;
    this._recentFx = [];            // brief dedupe between engine.effects and engine.events
    this._unitTrailTimers = new Map();
    this._seenDoubleElixir = false;
    this._seenAwakeKings = new Set();

    this.particles = [];            // reserved primarily for masonry rubble chunks
    this.transients = [];

    // Zero dynamic PointLights for locked 60fps
    this.lightPool = [];
    this.lightRequests = [];

    this._initSharedAssets();
  }

  _initSharedAssets() {
    this.scorchTex = createScorchTexture();
    this.sealTex = createSealImprintTexture();

    this.geo = {
      sphereLow: new THREE.SphereGeometry(1, 10, 8),
      sphereMed: new THREE.SphereGeometry(1, 14, 10),
      octa: new THREE.OctahedronGeometry(1, 0),
      dodeca: new THREE.DodecahedronGeometry(1, 0),
      boxRubble: new THREE.BoxGeometry(1, 0.72, 0.85),
      ringThin: new THREE.RingGeometry(0.76, 1.0, 28),
      ringWide: new THREE.RingGeometry(0.45, 1.0, 28),
      disc: new THREE.CircleGeometry(1, 24),
      torusRing: new THREE.TorusGeometry(1, 0.085, 6, 24),
      cylOpen: new THREE.CylinderGeometry(1, 1, 1, 14, 1, true),
      beamCyl: new THREE.CylinderGeometry(1, 1, 1, 10, 1, false),
      coneFlame: new THREE.ConeGeometry(1, 2.4, 8, 1, true),
      iceSpike: new THREE.ConeGeometry(0.28, 1.45, 5),

      // Arrow & dart components (oriented along +Z)
      arrowShaft: new THREE.CylinderGeometry(0.024, 0.024, 0.82, 6),
      arrowHead: new THREE.ConeGeometry(0.068, 0.22, 5),
      arrowFletch: new THREE.PlaneGeometry(0.14, 0.22),
      tracerCore: new THREE.CylinderGeometry(0.032, 0.055, 0.65, 6),

      // Royal Seal reusable parts
      sealBase: new THREE.CylinderGeometry(1.02, 1.16, 0.42, 8),
      sealCollar: new THREE.CylinderGeometry(0.92, 1.05, 0.14, 8),
      sealNeck: new THREE.CylinderGeometry(0.32, 0.56, 0.72, 10),
      sealWaist: new THREE.TorusGeometry(0.42, 0.055, 6, 16),
      sealPommel: new THREE.SphereGeometry(0.46, 12, 10),
      sealFinial: new THREE.ConeGeometry(0.22, 0.36, 6),

      // Rocket reusable parts (oriented along +Z)
      rocketBody: new THREE.CylinderGeometry(0.34, 0.4, 1.65, 10),
      rocketNose: new THREE.ConeGeometry(0.34, 0.72, 10),
      rocketFin: new THREE.BoxGeometry(0.07, 0.44, 0.52),
      rocketBand: new THREE.TorusGeometry(0.37, 0.045, 6, 14),

      // Goblin Barrel reusable parts
      barrelBody: new THREE.CylinderGeometry(0.38, 0.38, 1.05, 10),
      barrelHoop: new THREE.TorusGeometry(0.4, 0.04, 6, 14),

      // The Log reusable parts (horizontal trunk along X)
      logTrunk: new THREE.CylinderGeometry(0.42, 0.44, 1.0, 10),
      logSpike: new THREE.ConeGeometry(0.09, 0.3, 5),
      logBand: new THREE.TorusGeometry(0.44, 0.045, 6, 14),

      // Death Bomb reusable parts
      bombCollar: new THREE.CylinderGeometry(0.16, 0.19, 0.16, 8),
      bombFuse: new THREE.CylinderGeometry(0.032, 0.032, 0.36, 5),

      // Crescent melee arcs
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
    this.geo.iceSpike.translate(0, 0.72, 0);

    // Rocket aligned with +Z forward
    this.geo.rocketBody.rotateX(Math.PI / 2);
    this.geo.rocketNose.rotateX(Math.PI / 2);
    this.geo.rocketNose.translate(0, 0, 1.18);

    // Log trunk aligned along X so it rolls along Z
    this.geo.logTrunk.rotateZ(Math.PI / 2);
    this.geo.logBand.rotateY(Math.PI / 2);

    this.mat = {
      woodShaft: new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.78, metalness: 0.05 }),
      woodOak: new THREE.MeshStandardMaterial({
        color: 0x7a4c25,
        map: this.textures.woodMap || null,
        roughness: 0.82,
        metalness: 0.05,
      }),
      steelTip: new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.25, metalness: 0.86 }),
      darkIron: new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.36, metalness: 0.82 }),
      fletchBlue: new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.6, side: THREE.DoubleSide }),
      fletchRed: new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6, side: THREE.DoubleSide }),
      fletchGold: new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.45, side: THREE.DoubleSide }),
      ironShell: new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.35, metalness: 0.82, emissive: 0x3a1406, emissiveIntensity: 0.35 }),
      brassShell: new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.24, metalness: 0.88, emissive: 0xff6b12, emissiveIntensity: 0.45 }),
      rocketRed: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.34, metalness: 0.38, emissive: 0x4a0b0b, emissiveIntensity: 0.25 }),
      rocketSteel: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.32, metalness: 0.78 }),
      lavaCore: new THREE.MeshBasicMaterial({ color: 0xfff3c4 }),
      whiteHot: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      fireOuter: new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false }),
      emberGlow: new THREE.MeshBasicMaterial({ color: 0xffa428, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      orbBlue: new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      orbRed: new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      slugGold: new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      cyanCore: new THREE.MeshBasicMaterial({ color: 0xe0faff }),
      cyanGlow: new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false }),
      iceCrystal: new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.42,
        roughness: 0.16,
        metalness: 0.12,
        transparent: true,
        opacity: 0.86,
      }),
      obsidian: new THREE.MeshStandardMaterial({ color: 0x161724, roughness: 0.28, metalness: 0.55 }),
      goldTrim: new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.22, metalness: 0.9, emissive: 0x5c3c05, emissiveIntensity: 0.3 }),
      sealRune: new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      fuseCord: new THREE.MeshStandardMaterial({ color: 0xd4b483, roughness: 0.9 }),
      stoneRubble: new THREE.MeshStandardMaterial({
        color: 0x8f8a82,
        map: this.textures.stoneMap || null,
        roughness: 0.88,
        metalness: 0.05,
      }),
      boulderStone: new THREE.MeshStandardMaterial({
        color: 0x7d8594,
        map: this.textures.stoneMap || null,
        roughness: 0.86,
        metalness: 0.08,
      }),
    };
  }

  /* ------------------------------------------------------------------------
     Deduplication helper so Solo (effects + events) never double-spawns domes
     while Online Guest (events only) still spawns full 3D VFX + boiling bursts
     ------------------------------------------------------------------------ */
  _markFx(tag, wx, wz, animT) {
    this._recentFx.push({ tag, wx, wz, t: animT || 0 });
    if (this._recentFx.length > 40) this._recentFx.shift();
  }

  _hasRecentFx(tag, wx, wz, animT, windowSec = 0.18) {
    const now = animT || 0;
    for (let i = this._recentFx.length - 1; i >= 0; i--) {
      const r = this._recentFx[i];
      if (now - r.t > windowSec) continue;
      if (r.tag === tag && Math.hypot(r.wx - wx, r.wz - wz) < 1.35) {
        return true;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------------------
     Reusable 3D Props Builders (Arrows, Royal Seal, Rocket, Barrel, Log, Bomb)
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
    return disableShadows(g);
  }

  _buildRoyalSealGroup() {
    const g = new THREE.Group();

    const base = new THREE.Mesh(this.geo.sealBase, this.mat.obsidian);
    base.position.y = 0.21;
    g.add(base);

    const collar = new THREE.Mesh(this.geo.sealCollar, this.mat.goldTrim);
    collar.position.y = 0.48;
    g.add(collar);

    const neck = new THREE.Mesh(this.geo.sealNeck, this.mat.obsidian);
    neck.position.y = 0.90;
    g.add(neck);

    const waistBand = new THREE.Mesh(this.geo.sealWaist, this.mat.goldTrim);
    waistBand.rotation.x = Math.PI / 2;
    waistBand.position.y = 0.92;
    g.add(waistBand);

    const pommel = new THREE.Mesh(this.geo.sealPommel, this.mat.goldTrim);
    pommel.position.y = 1.45;
    pommel.scale.set(1, 0.88, 1);
    g.add(pommel);

    const finial = new THREE.Mesh(this.geo.sealFinial, this.mat.goldTrim);
    finial.position.y = 1.92;
    g.add(finial);

    const runeDisc = new THREE.Mesh(this.geo.disc, this.mat.sealRune);
    runeDisc.position.y = 0.02;
    runeDisc.scale.setScalar(1.18);
    g.add(runeDisc);

    return disableShadows(g);
  }

  _buildRocketMesh() {
    const g = new THREE.Group();

    const body = new THREE.Mesh(this.geo.rocketBody, this.mat.rocketSteel);
    const nose = new THREE.Mesh(this.geo.rocketNose, this.mat.rocketRed);
    const collar = new THREE.Mesh(this.geo.rocketBand, this.mat.goldTrim);
    collar.position.z = 0.78;
    const tailBand = new THREE.Mesh(this.geo.rocketBand, this.mat.goldTrim);
    tailBand.position.z = -0.68;
    g.add(body, nose, collar, tailBand);

    // 4 swept red tail fins
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(this.geo.rocketFin, this.mat.rocketRed);
      const a = (i * Math.PI) / 2;
      fin.position.set(Math.cos(a) * 0.44, Math.sin(a) * 0.44, -0.64);
      fin.rotation.z = a + Math.PI / 2;
      g.add(fin);
    }

    // Blazing multi-layer thruster flame cone
    const coreFlame = new THREE.Mesh(this.geo.coneFlame, this.mat.lavaCore);
    coreFlame.scale.set(0.28, 0.28, 0.55);
    coreFlame.position.z = -1.45;
    const outerFlame = new THREE.Mesh(this.geo.coneFlame, this.mat.fireOuter);
    outerFlame.scale.set(0.46, 0.46, 0.92);
    outerFlame.position.z = -1.85;
    g.add(coreFlame, outerFlame);

    return disableShadows(g);
  }

  _buildGoblinBarrelMesh() {
    const g = new THREE.Group();

    const body = new THREE.Mesh(this.geo.barrelBody, this.mat.woodOak);
    const hoopTop = new THREE.Mesh(this.geo.barrelHoop, this.mat.darkIron);
    hoopTop.rotation.x = Math.PI / 2;
    hoopTop.position.y = 0.28;
    const hoopBot = new THREE.Mesh(this.geo.barrelHoop, this.mat.darkIron);
    hoopBot.rotation.x = Math.PI / 2;
    hoopBot.position.y = -0.28;

    const fuse = new THREE.Mesh(this.geo.bombFuse, this.mat.fuseCord);
    fuse.position.y = 0.65;
    const spark = new THREE.Mesh(this.geo.sphereLow, this.mat.emberGlow);
    spark.scale.setScalar(0.16);
    spark.position.y = 0.85;

    g.add(body, hoopTop, hoopBot, fuse, spark);
    return disableShadows(g);
  }

  _buildTheLogMesh(width) {
    const g = new THREE.Group();
    const len = clamp(width || 3.8, 2.2, 4.6);

    const trunk = new THREE.Mesh(this.geo.logTrunk, this.mat.woodOak);
    trunk.scale.set(len, 1, 1);
    g.add(trunk);

    // Iron end-bands
    const bandL = new THREE.Mesh(this.geo.logBand, this.mat.darkIron);
    bandL.position.x = -len * 0.42;
    const bandR = new THREE.Mesh(this.geo.logBand, this.mat.darkIron);
    bandR.position.x = len * 0.42;
    g.add(bandL, bandR);

    // Gleaming iron spikes protruding around the rolling log
    const rows = 5;
    for (let i = 0; i < rows; i++) {
      const lx = lerp(-len * 0.36, len * 0.36, i / (rows - 1));
      for (let j = 0; j < 3; j++) {
        const ang = (j / 3) * Math.PI * 2 + i * 0.7;
        const spike = new THREE.Mesh(this.geo.logSpike, this.mat.steelTip);
        spike.position.set(lx, Math.cos(ang) * 0.46, Math.sin(ang) * 0.46);
        spike.rotation.x = ang;
        g.add(spike);
      }
    }

    return disableShadows(g);
  }

  _buildBoulderMesh() {
    const g = new THREE.Group();
    const rock = new THREE.Mesh(this.geo.dodeca, this.mat.boulderStone);
    rock.scale.set(0.64, 0.58, 0.64);
    const facet = new THREE.Mesh(this.geo.octa, this.mat.darkIron);
    facet.scale.set(0.32, 0.32, 0.32);
    facet.position.set(0.28, 0.22, 0.14);
    g.add(rock, facet);
    return disableShadows(g);
  }

  _buildProjectileMesh(p) {
    const g = new THREE.Group();
    const style = p.style || 'arrow';

    if (style === 'arrow') {
      const arrow = this._buildArrowMesh(p.team, 1.12);
      g.add(arrow);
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
    } else if (style === 'magic_arrow') {
      // Piercing glowing cyan arcane energy arrow (Magic Archer)
      const core = new THREE.Mesh(this.geo.tracerCore, this.mat.cyanCore);
      core.scale.set(0.75, 0.75, 2.2);
      const sheath = new THREE.Mesh(this.geo.tracerCore, this.mat.cyanGlow);
      sheath.scale.set(1.55, 1.55, 2.6);
      sheath.position.z = -0.18;
      const head = new THREE.Mesh(this.geo.arrowHead, this.mat.cyanCore);
      head.scale.set(1.3, 1.3, 1.5);
      head.position.z = 0.28;
      g.add(sheath, core, head);
    } else if (style === 'ice_shard') {
      // Crystalline faceted frost shard (Ice Wizard)
      const crystal = new THREE.Mesh(this.geo.octa, this.mat.iceCrystal);
      crystal.scale.set(0.18, 0.18, 0.44);
      const core = new THREE.Mesh(this.geo.octa, this.mat.cyanCore);
      core.scale.set(0.09, 0.09, 0.24);
      const halo = new THREE.Mesh(this.geo.sphereLow, this.mat.cyanGlow);
      halo.scale.setScalar(0.26);
      g.add(crystal, core, halo);
    } else if (style === 'lightning_bolt') {
      // Crackling electric bolt (Electro Wizard / Tesla)
      const core = new THREE.Mesh(this.geo.tracerCore, this.mat.whiteHot);
      core.scale.set(0.85, 0.85, 1.6);
      const glow = new THREE.Mesh(this.geo.sphereLow, this.mat.cyanGlow);
      glow.scale.setScalar(0.32);
      g.add(core, glow);
    } else if (style === 'sparky_blast') {
      // Massive glowing electric plasma sphere (Tesla Sparky)
      const core = new THREE.Mesh(this.geo.sphereMed, this.mat.whiteHot);
      core.scale.setScalar(0.34);
      const plasma = new THREE.Mesh(this.geo.sphereMed, this.mat.cyanGlow);
      plasma.scale.setScalar(0.62);
      const ringA = new THREE.Mesh(this.geo.torusRing, this.mat.cyanCore);
      ringA.scale.setScalar(0.58);
      ringA.userData.spinRing = true;
      const ringB = new THREE.Mesh(this.geo.torusRing, this.mat.cyanGlow);
      ringB.scale.setScalar(0.74);
      ringB.rotation.z = Math.PI / 2;
      ringB.userData.spinRing = true;
      g.add(core, plasma, ringA, ringB);
    } else if (style === 'mortar_shell') {
      // High-arcing smoking cast-iron siege mortar bomb
      const ball = new THREE.Mesh(this.geo.sphereMed, this.mat.ironShell);
      ball.scale.setScalar(0.34);
      const collar = new THREE.Mesh(this.geo.torusRing, this.mat.goldTrim);
      collar.scale.setScalar(0.35);
      const fuseGlow = new THREE.Mesh(this.geo.sphereLow, this.mat.fireOuter);
      fuseGlow.scale.setScalar(0.24);
      fuseGlow.position.set(0, 0.28, -0.15);
      g.add(ball, collar, fuseGlow);
    } else if (style === 'xbow_bolt') {
      // Rapid golden crossbow dart (Royal X-Bow)
      const shaft = new THREE.Mesh(this.geo.tracerCore, this.mat.slugGold);
      shaft.scale.set(0.78, 0.78, 1.35);
      const head = new THREE.Mesh(this.geo.arrowHead, this.mat.goldTrim);
      head.scale.set(0.95, 0.95, 1.0);
      head.position.z = -0.05;
      g.add(shaft, head);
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
      const halo = new THREE.Mesh(this.geo.sphereLow, this.mat.fireOuter);
      halo.scale.setScalar(0.29);
      g.add(ball, halo);
    } else if (style === 'chang_shell') {
      const body = new THREE.Mesh(this.geo.sphereMed, this.mat.brassShell);
      body.scale.set(0.32, 0.32, 0.44);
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
      const boltMat = p.team === 'player' ? this.mat.orbBlue : this.mat.orbRed;
      const dart = new THREE.Mesh(this.geo.tracerCore, boltMat);
      dart.scale.set(1.05, 1.05, 1.0);
      const tip = new THREE.Mesh(this.geo.sphereLow, this.mat.lavaCore);
      tip.scale.setScalar(0.08);
      tip.position.z = 0.26;
      g.add(dart, tip);
    }

    return disableShadows(g);
  }

  /* ------------------------------------------------------------------------
     Instant 3D Jagged Lightning Arc Mesh (Electro Wizard / Tesla / Zap)
     ------------------------------------------------------------------------ */
  _spawnLightningArc(sx, sy, sz, tx, ty, tz, thickness = 0.11, dur = 0.22, colorHex = 0x38bdf8) {
    const group = new THREE.Group();
    const segs = 5;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 0.42;
      pts.push(
        new THREE.Vector3(
          lerp(sx, tx, u) + (Math.random() - 0.5) * jitter,
          lerp(sy, ty, u) + (Math.random() - 0.5) * jitter * 0.7,
          lerp(sz, tz, u) + (Math.random() - 0.5) * jitter
        )
      );
    }

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const segMeshes = [];
    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.max(0.05, a.distanceTo(b));
      const holder = new THREE.Group();
      holder.position.copy(a).add(b).multiplyScalar(0.5);
      _tmpV3.copy(b).sub(a).normalize();
      _tmpQuat.setFromUnitVectors(_upVec, _tmpV3);
      holder.quaternion.copy(_tmpQuat);

      const core = new THREE.Mesh(this.geo.beamCyl, coreMat);
      core.scale.set(thickness * 0.45, len * 1.04, thickness * 0.45);
      const glow = new THREE.Mesh(this.geo.beamCyl, glowMat);
      glow.scale.set(thickness, len * 1.04, thickness);
      holder.add(glow, core);
      group.add(holder);
      segMeshes.push(holder);
    }

    disableShadows(group);
    this._addTransient(group, dur, (t, _dt, animT) => {
      const stepFlicker = Math.floor((animT || t) * 28) % 2 === 0 ? 1.0 : 0.65;
      coreMat.opacity = (1 - t) * stepFlicker;
      glowMat.opacity = (1 - t) * 0.82 * stepFlicker;
      for (let i = 0; i < segMeshes.length; i++) {
        const j = (Math.sin(t * 70 + i * 3.1) * 0.08) * (1 - t);
        segMeshes[i].position.x += j * 0.15;
      }
    });
  }

  /* ------------------------------------------------------------------------
     Legacy Masonry Rubble & Smoke Particle Spawner (ZERO castShadow!)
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
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.position.set(opts.x, opts.y, opts.z);
    const s0 = opts.scale0 !== undefined ? opts.scale0 : 0.16;
    mesh.scale.setScalar(s0);
    if (kind === 'rubble') {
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
    disableShadows(mesh);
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
    const safeDt = Math.min(0.05, Math.max(0, dt || 0));
    const tNow = typeof animT === 'number' ? animT : 0;

    if (!engine) {
      this._updateParticlesAndTransients(safeDt, tNow);
      this.boil.update(safeDt, tNow);
      return;
    }

    this._syncProjectiles(engine, safeDt, tNow);
    this._syncSpells(engine, safeDt, tNow);
    this._syncWaves(engine, safeDt, tNow);
    this._syncBombs(engine, safeDt, tNow);
    this._syncZones(engine, safeDt, tNow);
    this._syncInfernoBeams(engine, safeDt, tNow);
    this._syncUnitTrails(engine, safeDt);
    this._syncEngineEvents(engine, tNow);
    this._syncEngineEffects(engine, tNow);
    this._syncArenaMilestones(engine);
    this._updateParticlesAndTransients(safeDt, tNow);
    this.boil.update(safeDt, tNow);
  }

  /* ------------------------------------------------------------------------
     1. Projectiles Sync (All Original + 6 New 50-Card Projectiles)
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
        const style = p.style || 'arrow';
        const mesh = this._buildProjectileMesh(p);
        mesh.position.set(wx, baseWY, wz);
        this.group.add(mesh);

        const totalDist = Math.max(0.5, Math.hypot((p.tx ?? p.x) - p.x, (p.ty ?? p.y) - p.y));
        const endY = p.targetType === 'tower' ? 1.8 : 0.78;
        rec = {
          mesh,
          style,
          team: p.team,
          startY: baseWY,
          endY,
          totalDist,
          prevX: wx,
          prevY: baseWY,
          prevZ: wz,
          smokeTimer: 0,
        };
        this.projectileMap.set(p.id, rec);

        // Instant crackling 3D lightning arc on launch for Electro Wizard / Tesla!
        if (style === 'lightning_bolt' && p.tx !== undefined && p.ty !== undefined) {
          const tx = toWX(p.tx);
          const tz = toWZ(p.ty);
          this._spawnLightningArc(wx, baseWY + 0.35, wz, tx, endY, tz, 0.12, 0.2, 0x38bdf8);
          this.boil.burstElectric(tx, endY, tz, 1.0);
        } else if (style === 'sparky_blast') {
          this.boil.burstElectric(wx, baseWY, wz, 1.25);
        }
      }

      const remDist = Math.hypot((p.tx ?? p.x) - p.x, (p.ty ?? p.y) - p.y);
      const prog = clamp(1 - remDist / rec.totalDist, 0, 1);
      const arcBoost =
        rec.style === 'mortar_shell' ? Math.min(5.4, rec.totalDist * 0.56)
        : rec.style === 'chang_shell' ? Math.min(3.4, rec.totalDist * 0.42)
        : rec.style === 'shell' ? Math.min(1.6, rec.totalDist * 0.22)
        : rec.style === 'arrow' ? Math.min(1.8, rec.totalDist * 0.25)
        : rec.style === 'orb' || rec.style === 'ember' ? Math.min(0.95, rec.totalDist * 0.14)
        : rec.style === 'sparky_blast' ? 0.35
        : rec.style === 'ice_shard' ? 0.28
        : rec.style === 'magic_arrow' || rec.style === 'xbow_bolt' || rec.style === 'lightning_bolt' ? 0.08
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

      // Spin magic orb / Sparky plasma rings
      if (rec.style === 'orb' || rec.style === 'sparky_blast') {
        for (let c = 0; c < rec.mesh.children.length; c++) {
          const ch = rec.mesh.children[c];
          if (ch.userData.spinRing) {
            ch.rotation.x = animT * (rec.style === 'sparky_blast' ? 14 : 9);
            ch.rotation.y = animT * (rec.style === 'sparky_blast' ? 10 : 6);
          }
        }
      }

      // Event-driven projectile trails (routed through GPU-instanced boiling system!)
      rec.smokeTimer -= dt;
      if (rec.smokeTimer <= 0) {
        if (rec.style === 'mortar_shell') {
          rec.smokeTimer = 0.04;
          this.boil.spawnSmokePuff(wx, wy, wz, (Math.random() - 0.5) * 0.5, 0.9, (Math.random() - 0.5) * 0.5, 0x45414b, 0.82, 0.42);
          this.boil.spawnShard(wx, wy, wz, (Math.random() - 0.5) * 1.4, 0.8, (Math.random() - 0.5) * 1.4, 0xff7b1c, 0.45, 0.24);
        } else if (rec.style === 'chang_shell') {
          rec.smokeTimer = 0.042;
          this.boil.spawnSmokePuff(wx, wy, wz, (Math.random() - 0.5) * 0.5, 0.8, (Math.random() - 0.5) * 0.5, 0x524b44, 0.72, 0.38);
          this.boil.spawnShard(wx, wy, wz, (Math.random() - 0.5) * 1.2, 0.6, (Math.random() - 0.5) * 1.2, 0xf5c542, 0.48, 0.26);
        } else if (rec.style === 'sparky_blast') {
          rec.smokeTimer = 0.045;
          this.boil.spawnElectricBolt(wx, wy, wz, 0x00d4ff, 0.9, 0.16, 0.7);
          this.boil.spawnBubble(wx, wy, wz, 0x00d4ff, 0.58, 0.32, 1.2);
        } else if (rec.style === 'magic_arrow') {
          rec.smokeTimer = 0.045;
          this.boil.spawnSpeedLine(wx, wy, wz, -dx, -dy, -dz, 3.2, 0x00d4ff, 0.68, 0.12);
        } else if (rec.style === 'ice_shard') {
          rec.smokeTimer = 0.055;
          this.boil.spawnShard(wx, wy, wz, (Math.random() - 0.5) * 0.8, 0.6, (Math.random() - 0.5) * 0.8, 0x7dd3fc, 0.44, 0.24);
        } else if (rec.style === 'shell') {
          rec.smokeTimer = 0.065;
          this.boil.spawnSmokePuff(wx, wy, wz, 0, 0.5, 0, 0x646872, 0.52, 0.28);
        } else if (rec.style === 'ember' || rec.style === 'orb') {
          rec.smokeTimer = 0.05;
          const col = rec.style === 'orb' && rec.team === 'player' ? 0x60a5fa : 0xff7b1c;
          this.boil.spawnShard(wx, wy, wz, (Math.random() - 0.5) * 0.9, 0.5, (Math.random() - 0.5) * 0.9, col, 0.44, 0.22);
        }
      }

      rec.prevX = wx;
      rec.prevY = wy;
      rec.prevZ = wz;
    }

    // Remove finished projectiles
    for (const [id, rec] of this.projectileMap) {
      if (!activeIds.has(id)) {
        if (rec.style === 'sparky_blast') {
          this.boil.burstElectric(rec.prevX, rec.prevY, rec.prevZ, 2.2);
          this.boil.burstExplosion(rec.prevX, rec.prevZ, 2.1, 'chang_shell');
        } else if (rec.style === 'ice_shard') {
          this.boil.burstHit(rec.prevX, rec.prevY, rec.prevZ, 0x7dd3fc, false);
        } else if (rec.style === 'magic_arrow') {
          this.boil.burstHit(rec.prevX, rec.prevY, rec.prevZ, 0x00d4ff, false);
        }
        this.group.remove(rec.mesh);
        this._disposeObjectMaterials(rec.mesh);
        this.projectileMap.delete(id);
      }
    }
  }

  /* ------------------------------------------------------------------------
     2. In-Flight Spells Sync (All Original + Rocket, Barrel, Zap, Freeze, etc.)
     ------------------------------------------------------------------------ */
  _syncSpells(engine, dt, animT) {
    const spells = engine.spells || [];
    const activeIds = new Set();

    for (let i = 0; i < spells.length; i++) {
      const sp = spells[i];
      activeIds.add(sp.id);

      const cardId = (sp.card && sp.card.id) || sp.cardId || 'arrows';
      const t = clamp((sp.age || 0) / Math.max(0.05, sp.travelTime || 0.5), 0, 1);
      const sx = toWX(sp.sx);
      const sz = toWZ(sp.sy);
      const tx = toWX(sp.tx);
      const tz = toWZ(sp.ty);
      const rad = (sp.card && sp.card.spellRadius) || sp.radius || 2.5;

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
        const nextT = Math.min(1, t + 0.04);
        _tmpV1.set(
          lerp(sx, tx, nextT),
          lerp(3.8, 0.55, nextT) + Math.sin(nextT * Math.PI) * 9.8,
          lerp(sz, tz, nextT)
        );
        rec.meteor.lookAt(_tmpV1);
        rec.meteor.rotation.z = animT * 8;

        if (rec.groundRing) {
          const pulse = 0.85 + 0.15 * Math.sin(animT * 24);
          rec.groundRing.scale.setScalar(rad * (0.45 + 0.55 * t));
          rec.groundRing.material.opacity = 0.35 + 0.38 * t * pulse;
        }

        rec.emitTimer -= dt;
        if (rec.emitTimer <= 0) {
          rec.emitTimer = 0.032;
          this.boil.spawnSmokePuff(mx, my, mz, (Math.random() - 0.5) * 0.9, 1.0, (Math.random() - 0.5) * 0.9, 0x352b28, 1.05, 0.45);
          this.boil.spawnShard(mx, my, mz, (Math.random() - 0.5) * 2.2, 0.5, (Math.random() - 0.5) * 2.2, Math.random() < 0.5 ? 0xffe600 : 0xff5a12, 0.72, 0.32);
        }
      } else if (cardId === 'rocket') {
        // Colossal high-arcing Royal War Rocket from King Tower!
        const mx = lerp(sx, tx, t);
        const mz = lerp(sz, tz, t);
        const my = lerp(4.0, 0.55, t) + Math.sin(t * Math.PI) * 12.2;

        rec.rocket.position.set(mx, my, mz);
        const nextT = Math.min(1, t + 0.035);
        const nx = lerp(sx, tx, nextT);
        const nz = lerp(sz, tz, nextT);
        const ny = lerp(4.0, 0.55, nextT) + Math.sin(nextT * Math.PI) * 12.2;
        _tmpV1.set(nx, ny, nz);
        rec.rocket.lookAt(_tmpV1);
        rec.rocket.rotation.z = animT * 3.5;

        if (rec.groundRing) {
          const pulse = 0.8 + 0.2 * Math.sin(animT * 30);
          rec.groundRing.scale.setScalar(rad * (0.4 + 0.6 * t));
          rec.groundRing.material.opacity = 0.42 + 0.45 * t * pulse;
        }

        rec.emitTimer -= dt;
        if (rec.emitTimer <= 0) {
          rec.emitTimer = 0.028;
          this.boil.spawnSmokePuff(mx, my, mz, (Math.random() - 0.5) * 1.1, 0.8, (Math.random() - 0.5) * 1.1, 0x2e2a34, 1.35, 0.56);
          this.boil.spawnShard(mx, my, mz, (Math.random() - 0.5) * 2.5, 0.4, (Math.random() - 0.5) * 2.5, Math.random() < 0.5 ? 0xffe600 : 0xff1e38, 0.85, 0.34);
          if (Math.random() < 0.45) {
            this.boil.spawnBubble(mx, my, mz, 0xff6b1a, 0.78, 0.38, 1.4);
          }
        }
      } else if (cardId === 'goblin_barrel') {
        // Tumbling iron-banded oak barrel sailing across the sky!
        const mx = lerp(sx, tx, t);
        const mz = lerp(sz, tz, t);
        const my = lerp(3.4, 0.42, t) + Math.sin(t * Math.PI) * 10.2;

        rec.barrel.position.set(mx, my, mz);
        rec.barrel.rotation.x = animT * 10.5;
        rec.barrel.rotation.z = animT * 5.8;

        if (rec.groundRing) {
          rec.groundRing.scale.setScalar(rad * lerp(0.5, 1.0, t));
          rec.groundRing.material.opacity = 0.3 + 0.42 * t;
        }

        rec.emitTimer -= dt;
        if (rec.emitTimer <= 0) {
          rec.emitTimer = 0.048;
          this.boil.spawnSmokePuff(mx, my, mz, (Math.random() - 0.5) * 0.6, 0.7, (Math.random() - 0.5) * 0.6, 0xcbd5e1, 0.58, 0.35);
          this.boil.spawnShard(mx, my, mz, (Math.random() - 0.5) * 1.4, 1.0, (Math.random() - 0.5) * 1.4, 0xffe600, 0.45, 0.24);
        }
      } else if (cardId === 'arrows') {
        const dirSign = sp.team === 'player' ? 1 : -1;
        for (let k = 0; k < rec.arrows.length; k++) {
          const item = rec.arrows[k];
          const lt = clamp((t - item.delay) / (1 - item.delay), 0, 1);
          const ax = lerp(item.startX, item.endX, lt);
          const az = lerp(item.startZ, item.endZ, lt);
          const ay = lerp(13.5 + item.altJitter, 0.16, lt * lt * 0.35 + lt * 0.65) + Math.sin(lt * Math.PI) * 1.4;
          item.mesh.position.set(ax, ay, az);
          item.mesh.visible = lt > 0.01;
          _tmpV1.set(item.endX, 0.0, item.endZ - dirSign * 0.6);
          item.mesh.lookAt(_tmpV1);
        }
        if (rec.groundRing) {
          rec.groundRing.material.opacity = 0.25 + 0.32 * Math.sin(t * Math.PI);
        }
      } else if (cardId === 'ink_stamp') {
        const slamEase = t * t * t;
        const syPos = lerp(9.2, 0.12, slamEase);
        rec.seal.position.set(tx, syPos, tz);
        rec.seal.rotation.y = lerp(0.55, 0, slamEase);
        rec.seal.scale.setScalar(lerp(0.85, 1.38, slamEase));

        if (rec.groundRing) {
          rec.groundRing.scale.setScalar(rad * lerp(0.35, 1.0, t));
          rec.groundRing.material.opacity = 0.4 + 0.48 * t;
          rec.groundRing.rotation.z = animT * 3.5;
        }
      } else if (cardId === 'zap') {
        if (rec.groundRing) {
          rec.groundRing.scale.setScalar(rad * lerp(0.35, 1.05, t));
          rec.groundRing.material.opacity = 0.4 + 0.55 * (1 - t);
        }
        if (!rec.struck && t > 0.25) {
          rec.struck = true;
          this._spawnZapStrike(tx, tz, rad);
        }
      } else if (cardId === 'freeze') {
        if (rec.groundRing) {
          rec.groundRing.scale.setScalar(rad * lerp(0.3, 1.0, t));
          rec.groundRing.material.opacity = 0.35 + 0.5 * t;
        }
      } else if (cardId === 'poison' || cardId === 'rage' || cardId === 'the_log') {
        if (rec.groundRing) {
          rec.groundRing.scale.setScalar(rad * lerp(0.4, 1.0, t));
          rec.groundRing.material.opacity = 0.35 + 0.45 * t;
        }
      }
    }

    // Cleanup completed spells (and guarantee impact visuals even on Guest!)
    for (const [id, rec] of this.spellMap) {
      if (!activeIds.has(id)) {
        if (rec.cardId === 'goblin_barrel' && !this._hasRecentFx('barrel', rec.tx, rec.tz, animT, 0.35)) {
          this._spawnBarrelImpact(rec.tx, rec.tz, rec.team, animT);
        } else if (rec.cardId === 'rocket' && !this._hasRecentFx('rocket', rec.tx, rec.tz, animT, 0.35)) {
          this._spawnRocketBlast(rec.tx, rec.tz, rec.rad, animT);
        } else if (rec.cardId === 'zap' && !rec.struck && !this._hasRecentFx('zap', rec.tx, rec.tz, animT, 0.35)) {
          this._spawnZapStrike(rec.tx, rec.tz, rec.rad, animT);
        } else if (rec.cardId === 'freeze' && !this._hasRecentFx('freeze', rec.tx, rec.tz, animT, 0.35)) {
          this._spawnFreezeBurst(rec.tx, rec.tz, rec.rad, animT);
        }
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
      disableShadows(meteor);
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

      return { group, cardId, tx, tz, rad, team: sp.team, meteor, groundRing, emitTimer: 0 };
    }

    if (cardId === 'rocket') {
      const rocket = this._buildRocketMesh();
      rocket.scale.setScalar(1.22);
      rocket.position.set(sx, 4.0, sz);
      group.add(rocket);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff1e38,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const groundRing = new THREE.Mesh(this.geo.ringThin, ringMat);
      groundRing.position.set(tx, 0.065, tz);
      group.add(groundRing);

      return { group, cardId, tx, tz, rad, team: sp.team, rocket, groundRing, emitTimer: 0 };
    }

    if (cardId === 'goblin_barrel') {
      const barrel = this._buildGoblinBarrelMesh();
      barrel.scale.setScalar(1.18);
      barrel.position.set(sx, 3.4, sz);
      group.add(barrel);

      const ringMat = new THREE.MeshBasicMaterial({
        color: sp.team === 'player' ? 0x3b82f6 : 0xef4444,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const groundRing = new THREE.Mesh(this.geo.ringThin, ringMat);
      groundRing.position.set(tx, 0.06, tz);
      group.add(groundRing);

      return { group, cardId, tx, tz, rad, team: sp.team, barrel, groundRing, emitTimer: 0 };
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

      return { group, cardId, tx, tz, rad, team: sp.team, arrows, groundRing };
    }

    if (cardId === 'ink_stamp') {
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

      return { group, cardId, tx, tz, rad, team: sp.team, seal, groundRing };
    }

    // Instant / Zone cast telegraph ring (zap, freeze, poison, rage, the_log)
    const ringHex =
      cardId === 'zap' ? 0x00d4ff
      : cardId === 'freeze' ? 0x7dd3fc
      : cardId === 'poison' ? 0x22c55e
      : cardId === 'rage' ? 0xd946ef
      : 0xd9a05b;
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringHex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const groundRing = new THREE.Mesh(this.geo.ringThin, ringMat);
    groundRing.position.set(tx, 0.07, tz);
    group.add(groundRing);

    return { group, cardId, tx, tz, rad, team: sp.team, groundRing, struck: false };
  }

  /* ------------------------------------------------------------------------
     3. Rolling Waves Sync (`engine.waves`: The Log & Bowler Stone Boulder)
     ------------------------------------------------------------------------ */
  _syncWaves(engine, dt, animT) {
    const waves = engine.waves || [];
    const activeIds = new Set();

    for (let i = 0; i < waves.length; i++) {
      const w = waves[i];
      const id = w.id !== undefined ? w.id : `wave_${i}`;
      activeIds.add(id);

      const wx = toWX(w.x);
      const wz = toWZ(w.y);
      const rawKind = String(w.kind || w.style || w.cardId || 'the_log').toLowerCase();
      const isBoulder = rawKind.includes('boulder') || rawKind.includes('bowler');

      let rec = this.waveMap.get(id);
      if (!rec) {
        const group = new THREE.Group();
        const roller = isBoulder
          ? this._buildBoulderMesh()
          : this._buildTheLogMesh(w.width || (w.radius ? w.radius * 1.9 : 3.8));
        roller.position.y = isBoulder ? 0.58 : 0.44;
        group.add(roller);

        // Subtle glowing kinetic ground wake under the rolling wave
        const wakeMat = new THREE.MeshBasicMaterial({
          color: isBoulder ? 0x94a3b8 : 0xf5c542,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const wake = new THREE.Mesh(this.geo.disc, wakeMat);
        wake.position.y = 0.05;
        wake.scale.set(isBoulder ? 0.85 : (w.width || 3.8) * 0.52, 1, 0.72);
        group.add(wake);

        disableShadows(group);
        group.position.set(wx, 0, wz);
        this.group.add(group);

        rec = {
          group,
          roller,
          isBoulder,
          prevX: wx,
          prevZ: wz,
          trailTimer: 0,
          yaw: w.team === 'enemy' ? 0 : Math.PI,
        };
        this.waveMap.set(id, rec);

        // Initial launch chevron burst
        this.boil.burstChargeTrail(wx, 0.32, wz, rec.yaw, isBoulder ? 0x94a3b8 : 0xf5c542);
      }

      const dx = wx - rec.prevX;
      const dz = wz - rec.prevZ;
      if (dx * dx + dz * dz > 1e-6) {
        rec.yaw = Math.atan2(dx, dz);
      } else if (typeof w.vx === 'number' || typeof w.vy === 'number') {
        if ((w.vx || 0) !== 0 || (w.vy || 0) !== 0) {
          rec.yaw = Math.atan2(w.vx || 0, w.vy || 0);
        }
      } else if (typeof w.dirY === 'number') {
        rec.yaw = w.dirY >= 0 ? 0 : Math.PI;
      }

      rec.group.position.set(wx, 0, wz);
      rec.group.rotation.y = rec.yaw;

      // Physically spin around local X axis as it rolls forward along +Z
      rec.roller.rotation.x += dt * (rec.isBoulder ? 10.5 : 12.5);
      // Slight rocky rumble bounce
      rec.roller.position.y = (rec.isBoulder ? 0.58 : 0.44) + Math.abs(Math.sin(animT * 18)) * 0.05;

      // Rolling boiling chevron + dust wake
      rec.trailTimer -= dt;
      if (rec.trailTimer <= 0) {
        rec.trailTimer = rec.isBoulder ? 0.095 : 0.075;
        this.boil.burstChargeTrail(
          wx - Math.sin(rec.yaw) * 0.45,
          0.26,
          wz - Math.cos(rec.yaw) * 0.45,
          rec.yaw,
          rec.isBoulder ? 0x94a3b8 : 0xd9a05b
        );
        this.boil.spawnSmokePuff(
          wx + (Math.random() - 0.5) * (rec.isBoulder ? 0.5 : 2.2),
          0.2,
          wz,
          (Math.random() - 0.5) * 0.7,
          0.95,
          (Math.random() - 0.5) * 0.7,
          rec.isBoulder ? 0x94a3b8 : 0xd6cfc2,
          0.62,
          0.34
        );
      }

      rec.prevX = wx;
      rec.prevZ = wz;
    }

    // Cleanup ended waves with crisp shatter pop!
    for (const [id, rec] of this.waveMap) {
      if (!activeIds.has(id)) {
        this.boil.burstHit(rec.prevX, 0.42, rec.prevZ, rec.isBoulder ? 0x94a3b8 : 0x8b5a2b, true);
        this.group.remove(rec.group);
        this._disposeObjectMaterials(rec.group);
        this.waveMap.delete(id);
      }
    }
  }

  /* ------------------------------------------------------------------------
     4. Ticking Death Bombs Sync (`engine.bombs`: Giant Skeleton & Balloon)
     ------------------------------------------------------------------------ */
  _syncBombs(engine, dt, animT) {
    const bombs = engine.bombs || [];
    const activeIds = new Set();

    for (let i = 0; i < bombs.length; i++) {
      const b = bombs[i];
      const id = b.id !== undefined ? b.id : `bomb_${i}`;
      activeIds.add(id);

      const wx = toWX(b.x);
      const wz = toWZ(b.y);
      const rad = b.radius || 2.8;
      const maxTime = b.maxTimer || b.delay || 2.5;
      const rem = typeof b.timer === 'number'
        ? b.timer
        : typeof b.remaining === 'number'
        ? b.remaining
        : Math.max(0, maxTime - (b.age || 0));
      const urgency = clamp(1 - rem / Math.max(0.1, maxTime), 0, 1);

      let rec = this.bombMap.get(id);
      if (!rec) {
        const group = new THREE.Group();

        // Sculpted 3D black iron bomb body
        const body = new THREE.Group();
        const sphere = new THREE.Mesh(this.geo.sphereMed, this.mat.darkIron);
        sphere.scale.setScalar(0.48);
        sphere.position.y = 0.48;

        const collar = new THREE.Mesh(this.geo.bombCollar, this.mat.goldTrim);
        collar.position.y = 0.96;

        const fuse = new THREE.Mesh(this.geo.bombFuse, this.mat.fuseCord);
        fuse.position.set(0.05, 1.15, 0);
        fuse.rotation.z = -0.35;

        const fuseTip = new THREE.Mesh(this.geo.sphereLow, this.mat.emberGlow);
        fuseTip.scale.setScalar(0.16);
        fuseTip.position.set(0.12, 1.32, 0);

        body.add(sphere, collar, fuse, fuseTip);
        group.add(body);

        // Pulsing crimson danger blast-radius ring + soft warning disc
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xff1e38,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(this.geo.ringThin, ringMat);
        ring.position.y = 0.065;
        ring.scale.setScalar(rad);

        const fillMat = new THREE.MeshBasicMaterial({
          color: 0xff1e38,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const fill = new THREE.Mesh(this.geo.disc, fillMat);
        fill.position.y = 0.055;
        fill.scale.setScalar(rad);

        group.add(fill, ring);
        disableShadows(group);
        group.position.set(wx, 0, wz);
        this.group.add(group);

        rec = { group, body, ring, fill, fuseTip, wx, wz, rad, sparkTimer: 0 };
        this.bombMap.set(id, rec);
      }

      rec.wx = wx;
      rec.wz = wz;
      rec.rad = rad;
      rec.group.position.set(wx, 0, wz);

      // Accelerate pulse & swell as detonation approaches!
      const pulseFreq = lerp(7.0, 26.0, urgency * urgency);
      const pulse = 0.5 + 0.5 * Math.sin(animT * pulseFreq);
      const throb = 1.0 + urgency * 0.24 * pulse;
      rec.body.scale.set(throb, 1.0 + (throb - 1.0) * 0.85, throb);
      rec.fuseTip.scale.setScalar(0.14 + pulse * 0.11);

      rec.ring.scale.setScalar(rad * (0.95 + 0.06 * pulse));
      rec.ring.material.opacity = lerp(0.45, 0.95, pulse);
      rec.fill.material.opacity = lerp(0.08, 0.28, urgency * pulse);

      // Sizzling boiling fuse sparks
      rec.sparkTimer -= dt;
      if (rec.sparkTimer <= 0) {
        rec.sparkTimer = lerp(0.16, 0.055, urgency);
        this.boil.spawnShard(
          wx + 0.12,
          1.34,
          wz,
          (Math.random() - 0.5) * 2.8,
          2.2 + Math.random() * 2.0,
          (Math.random() - 0.5) * 2.8,
          Math.random() < 0.5 ? 0xffe600 : 0xff4810,
          0.52,
          0.3
        );
        if (Math.random() < 0.5) {
          this.boil.spawnBubble(wx + 0.12, 1.32, wz, 0xff6b1a, 0.45, 0.32, 1.5);
        }
      }
    }

    // Cleanup detonated bombs (ensure explosion VFX fires even if Guest missed an effect!)
    for (const [id, rec] of this.bombMap) {
      if (!activeIds.has(id)) {
        if (!this._hasRecentFx('bomb', rec.wx, rec.wz, animT, 0.35)) {
          this._spawnBombExplosion(rec.wx, rec.wz, rec.rad, animT);
        }
        this.group.remove(rec.group);
        this._disposeObjectMaterials(rec.group);
        this.bombMap.delete(id);
      }
    }
  }

  /* ------------------------------------------------------------------------
     5. Persistent Zones Sync (`engine.zones`: Poison, Rage, Freeze)
     ------------------------------------------------------------------------ */
  _syncZones(engine, dt, animT) {
    const zones = engine.zones || [];
    const activeIds = new Set();

    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const id = z.id !== undefined ? z.id : `zone_${i}`;
      activeIds.add(id);

      const wx = toWX(z.x);
      const wz = toWZ(z.y);
      const rad = z.radius || 3.2;
      const rawKind = String(z.kind || z.type || z.cardId || 'poison').toLowerCase();
      const kind = rawKind.includes('rage') ? 'rage' : rawKind.includes('freeze') ? 'freeze' : 'poison';

      const maxDur = z.duration || z.maxDuration || 6.0;
      const rem = typeof z.timer === 'number'
        ? z.timer
        : typeof z.remaining === 'number'
        ? z.remaining
        : Math.max(0, maxDur - (z.age || 0));
      const fade = clamp(rem / 0.55, 0, 1);

      let rec = this.zoneMap.get(id);
      if (!rec) {
        rec = this._createZoneMesh(kind, wx, wz, rad);
        this.zoneMap.set(id, rec);

        // Initial cast burst
        if (kind === 'poison') this.boil.burstPoisonBubbles(wx, wz, rad);
        else if (kind === 'rage') this.boil.burstRage(wx, wz, rad);
        else if (kind === 'freeze') this.boil.burstFrost(wx, wz, rad);
      }

      rec.group.position.set(wx, 0, wz);
      const pulse = 0.94 + 0.06 * Math.sin(animT * (kind === 'rage' ? 9.0 : 4.5));

      if (rec.outerRing) {
        rec.outerRing.rotation.z = animT * (kind === 'rage' ? 2.4 : 0.9);
        rec.outerRing.scale.setScalar(rad * pulse);
        rec.outerRing.material.opacity = 0.72 * fade;
      }
      if (rec.innerRing) {
        rec.innerRing.rotation.z = -animT * 1.9;
        rec.innerRing.scale.setScalar(rad * 0.72 * (2 - pulse));
        rec.innerRing.material.opacity = 0.52 * fade;
      }
      if (rec.disc) {
        rec.disc.scale.setScalar(rad);
        rec.disc.material.opacity = (kind === 'poison' ? 0.28 : kind === 'rage' ? 0.22 : 0.24) * fade;
      }
      if (rec.dome) {
        rec.dome.scale.set(rad * 0.95, rad * 0.34 * pulse, rad * 0.95);
        rec.dome.material.opacity = 0.14 * fade;
      }
      if (rec.spikes) {
        rec.spikes.scale.setScalar(fade);
      }

      // Continuous event-driven boiling particles for active Poison & Rage zones!
      rec.boilTimer -= dt;
      if (rec.boilTimer <= 0 && fade > 0.2) {
        if (kind === 'poison') {
          rec.boilTimer = 0.28;
          this.boil.burstPoisonBubbles(wx, wz, rad);
        } else if (kind === 'rage') {
          rec.boilTimer = 0.36;
          this.boil.burstRage(wx, wz, rad * 0.9);
        } else if (kind === 'freeze') {
          rec.boilTimer = 0.55;
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * rad * 0.75;
          this.boil.spawnBubble(wx + Math.cos(a) * r, 0.22, wz + Math.sin(a) * r, 0x7dd3fc, 0.65, 0.55, 1.3);
        }
      }
    }

    for (const [id, rec] of this.zoneMap) {
      if (!activeIds.has(id)) {
        this.group.remove(rec.group);
        this._disposeObjectMaterials(rec.group);
        this.zoneMap.delete(id);
      }
    }
  }

  _createZoneMesh(kind, wx, wz, rad) {
    const group = new THREE.Group();
    group.position.set(wx, 0, wz);

    const discColor = kind === 'poison' ? 0x16a34a : kind === 'rage' ? 0xc026d3 : 0x38bdf8;
    const ringColor = kind === 'poison' ? 0x4ade80 : kind === 'rage' ? 0xf0abfc : 0xe0f2fe;

    const discMat = new THREE.MeshBasicMaterial({
      color: discColor,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const disc = new THREE.Mesh(this.geo.disc, discMat);
    disc.position.y = 0.045;
    disc.scale.setScalar(rad);
    group.add(disc);

    const outerMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(this.geo.ringThin, outerMat);
    outerRing.position.y = 0.068;
    outerRing.scale.setScalar(rad);
    group.add(outerRing);

    let innerRing = null;
    let dome = null;
    let spikes = null;

    if (kind === 'poison') {
      const domeMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      dome = new THREE.Mesh(this.geo.sphereMed, domeMat);
      dome.position.y = 0.05;
      group.add(dome);
    } else if (kind === 'rage') {
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xff006e,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      innerRing = new THREE.Mesh(this.geo.ringThin, innerMat);
      innerRing.position.y = 0.075;
      group.add(innerRing);
    } else if (kind === 'freeze') {
      spikes = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const sp = new THREE.Mesh(this.geo.iceSpike, this.mat.iceCrystal);
        sp.position.set(Math.cos(a) * rad * 0.86, 0.02, Math.sin(a) * rad * 0.86);
        sp.scale.setScalar(0.62 + (i % 3) * 0.18);
        sp.rotation.z = -Math.cos(a) * 0.25;
        sp.rotation.x = Math.sin(a) * 0.25;
        spikes.add(sp);
      }
      group.add(spikes);
    }

    disableShadows(group);
    this.group.add(group);
    return { group, kind, disc, outerRing, innerRing, dome, spikes, boilTimer: 0.2 };
  }

  /* ------------------------------------------------------------------------
     6. Inferno Spire Ramping Thermal Beams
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
      const sy = 2.42;
      const sz = toWZ(u.y);

      const tx = toWX(target.x);
      const ty = target.kind ? 2.0 : toWY(target.z || 0) + 0.85;
      const tz = toWZ(target.y);

      _tmpV1.set(sx, sy, sz);
      _tmpV2.set(tx, ty, tz);
      const beamLen = Math.max(0.1, _tmpV1.distanceTo(_tmpV2));

      _tmpV3.copy(_tmpV1).add(_tmpV2).multiplyScalar(0.5);
      rec.beamHolder.position.copy(_tmpV3);
      _tmpV3.copy(_tmpV2).sub(_tmpV1).normalize();
      _tmpQuat.setFromUnitVectors(_upVec, _tmpV3);
      rec.beamHolder.quaternion.copy(_tmpQuat);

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

      // Boiling electric/thermal sparks on beam impact!
      rec.sparkTimer -= dt;
      if (rec.sparkTimer <= 0) {
        rec.sparkTimer = tier === 2 ? 0.045 : tier === 1 ? 0.07 : 0.105;
        this.boil.spawnShard(
          tx,
          ty,
          tz,
          (Math.random() - 0.5) * (3.5 + tier * 1.5),
          2.0 + Math.random() * 2.6,
          (Math.random() - 0.5) * (3.5 + tier * 1.5),
          tier === 2 ? 0xffe600 : 0xff6b1a,
          0.65 + tier * 0.25,
          0.32
        );
        if (tier >= 1) {
          this.boil.spawnElectricBolt(tx, ty, tz, tier === 2 ? 0xffe600 : 0xff8c1a, 0.72 + tier * 0.2, 0.16, 0.7);
        }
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
    const idx = String(beamTargetId).indexOf(':');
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
    disableShadows(group);
    this.group.add(group);
    return { group, beamHolder, core, sheath, tipGlow, hitGlow, sparkTimer: 0 };
  }

  /* ------------------------------------------------------------------------
     7. Causal Unit Action Trails (Charging, Dashing, Leaping, Sparky Charge)
     ------------------------------------------------------------------------ */
  _syncUnitTrails(engine, dt) {
    const units = engine.units || [];
    const seen = new Set();

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;

      const isKinetic = Boolean(u.charging || u.dashing || u.leaping || u.jumping);
      const isChargedSparky = Boolean(u.card && u.card.isSparky && (u.sparkyCharge || 0) > 0.72);
      if (!isKinetic && !isChargedSparky) continue;

      seen.add(u.id);
      let cd = (this._unitTrailTimers.get(u.id) || 0) - dt;
      if (cd <= 0) {
        const wx = toWX(u.x);
        const wz = toWZ(u.y);
        const wy = toWY(u.z || 0);
        const yaw = typeof u.facing === 'number' ? Math.PI * 0.5 - u.facing : (u.team === 'enemy' ? 0 : Math.PI);

        if (u.dashing) {
          cd = 0.065;
          this.boil.burstChargeTrail(wx, wy + 0.52, wz, yaw, 0x00d4ff);
        } else if (u.leaping || u.jumping) {
          cd = 0.08;
          this.boil.burstChargeTrail(wx, wy + 0.55, wz, yaw, 0xff6b1a);
        } else if (u.charging) {
          cd = 0.11;
          const col = (u.card && u.card.id === 'dark_prince') ? 0xa855f7 : 0xf5c542;
          this.boil.burstChargeTrail(wx, wy + 0.48, wz, yaw, col);
        } else if (isChargedSparky) {
          cd = 0.22;
          this.boil.spawnElectricBolt(wx, wy + 0.95, wz, 0x00d4ff, 0.8, 0.18, 0.5);
        }
      }
      this._unitTrailTimers.set(u.id, cd);
    }

    for (const id of this._unitTrailTimers.keys()) {
      if (!seen.has(id)) this._unitTrailTimers.delete(id);
    }
  }

  /* ------------------------------------------------------------------------
     8. One-Shot Engine Effects Sync (`engine.effects`)
     ------------------------------------------------------------------------ */
  _syncEngineEffects(engine, animT) {
    const effects = engine.effects || [];
    const isGuest = Boolean(engine.isMultiplayerGuest);

    for (let i = 0; i < effects.length; i++) {
      const fx = effects[i];
      if (this.seenEffects.has(fx)) continue;
      this.seenEffects.add(fx);

      const wx = toWX(fx.x);
      const wz = toWZ(fx.y);
      const wy = toWY(fx.z || 0);
      const rad = fx.radius || 1.5;

      // On Multiplayer Guest, snapshots deserialize fresh effect objects every 50ms:
      // ignore aged effects & deduplicate spatially against recently spawned bursts!
      if (isGuest && ((fx.age || 0) > 0.14 || this._hasRecentFx(fx.kind, wx, wz, animT, 0.7))) {
        continue;
      }

      switch (fx.kind) {
        case 'fireball_blast':
          if (
            !this._hasRecentFx('fireball', wx, wz, animT, 0.25) &&
            !this._hasRecentFx('rocket', wx, wz, animT, 0.25) &&
            !this._hasRecentFx('bomb', wx, wz, animT, 0.25)
          ) {
            this._spawnFireballBlast(wx, wz, rad, animT);
          }
          break;
        case 'rocket_blast':
        case 'rocket':
          if (!this._hasRecentFx('rocket', wx, wz, animT, 0.25)) {
            this._spawnRocketBlast(wx, wz, rad, animT);
          }
          break;
        case 'bomb_blast':
        case 'death_bomb':
          if (!this._hasRecentFx('bomb', wx, wz, animT, 0.25)) {
            this._spawnBombExplosion(wx, wz, rad, animT);
          }
          break;
        case 'zap':
        case 'zap_blast':
        case 'electric_blast':
        case 'ewiz_spawn':
          if (!this._hasRecentFx('zap', wx, wz, animT, 0.25)) {
            this._spawnZapStrike(wx, wz, rad, animT);
          }
          break;
        case 'freeze':
        case 'freeze_blast':
        case 'frost_nova':
          if (!this._hasRecentFx('freeze', wx, wz, animT, 0.25)) {
            this._spawnFreezeBurst(wx, wz, rad, animT);
          }
          break;
        case 'barrel_impact':
        case 'goblin_barrel':
          if (!this._hasRecentFx('barrel', wx, wz, animT, 0.25)) {
            this._spawnBarrelImpact(wx, wz, fx.team, animT);
          }
          break;
        case 'mega_slam':
        case 'spawn_slam':
        case 'leap_slam':
          if (!this._hasRecentFx('mega_slam', wx, wz, animT, 0.25)) {
            this._spawnMegaSlam(wx, wz, rad, animT);
          }
          break;
        case 'arrows_impact':
          if (!this._hasRecentFx('arrows', wx, wz, animT, 0.25)) {
            this._markFx('arrows', wx, wz, animT);
            this._spawnArrowsImpact(wx, wz, rad, fx.team);
          }
          break;
        case 'ink_stamp':
          if (!this._hasRecentFx('ink_stamp', wx, wz, animT, 0.25)) {
            this._spawnInkStampImpact(wx, wz, rad, animT);
          }
          break;
        case 'chang_blast':
          if (!this._hasRecentFx('blast', wx, wz, animT, 0.25)) {
            this._spawnBlastExplosion(wx, wz, rad, 0xffb833, 0xff5a12, true, animT);
          }
          break;
        case 'splash_blast':
          if (
            !this._hasRecentFx('blast', wx, wz, animT, 0.25) &&
            !this._hasRecentFx('zap', wx, wz, animT, 0.25) &&
            !this._hasRecentFx('freeze', wx, wz, animT, 0.25) &&
            !this._hasRecentFx('mega_slam', wx, wz, animT, 0.25)
          ) {
            this._spawnBlastExplosion(
              wx,
              wz,
              rad,
              fx.team === 'player' ? 0x60a5fa : 0xff7b29,
              0xffd066,
              false,
              animT
            );
          }
          break;
        case 'spin_arc':
          this._markFx('spin_arc', wx, wz, animT);
          this._spawnSpinArc(wx, wz, rad, fx.team);
          break;
        case 'charge_cleave':
          this._markFx('charge_cleave', wx, wz, animT);
          this._spawnCleaveArc(wx, wz, rad, fx.angle || 0, true);
          break;
        case 'cleave_arc':
          this._markFx('cleave_arc', wx, wz, animT);
          this._spawnCleaveArc(wx, wz, rad, fx.angle || 0, false);
          break;
        case 'slash':
          this._markFx('slash', wx, wz, animT);
          this._spawnSlashArc(wx, wz, fx.angle || 0, fx.team);
          break;
        case 'deploy_ring':
          if (!this._hasRecentFx('deploy', wx, wz, animT, 0.25)) {
            this._spawnDeployRing(wx, wz, rad, fx.team, Boolean(fx.signature), animT);
          }
          break;
        case 'poof':
          if (!this._hasRecentFx('death', wx, wz, animT, 0.25)) {
            this._spawnDeathPoof(wx, wy + 0.55, wz, rad, fx.team, animT);
          }
          break;
        case 'tower_collapse':
          if (!this._hasRecentFx('tower', wx, wz, animT, 0.25)) {
            this._spawnTowerCollapse(wx, wz, rad, fx.team, animT);
          }
          break;
        default:
          break;
      }
    }
  }

  /* ------------------------------------------------------------------------
     9. Engine Discrete Events Consumer (`engine.events`, tracks `lastProcessedEventId`)
     Works identically on BOTH Solo Host AND Online Multiplayer Guest clients!
     ------------------------------------------------------------------------ */
  _syncEngineEvents(engine, animT) {
    const events = engine.events;
    if (!Array.isArray(events) || events.length === 0) return;

    // Reset watermark cleanly on new match
    if (engine.time !== undefined && engine.time < 0.6 && this.lastProcessedEventId > 10) {
      let maxId = 0;
      for (let i = 0; i < events.length; i++) {
        if ((events[i].id || 0) > maxId) maxId = events[i].id || 0;
      }
      if (maxId < this.lastProcessedEventId) {
        this.lastProcessedEventId = 0;
      }
    }

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const eid = ev && typeof ev.id === 'number' ? ev.id : 0;
      if (eid <= this.lastProcessedEventId) continue;
      this.lastProcessedEventId = eid;

      const wx = toWX(ev.x);
      const wz = toWZ(ev.y);
      const wy = toWY(ev.z || 0);
      const rad = ev.radius || 2.0;
      const kind = String(ev.kind || '').toLowerCase();
      const cardId = String(ev.cardId || '').toLowerCase();
      const isHeavy = Boolean(ev.heavy);
      const defaultCol = ev.team === 'enemy' ? 0xff6b1a : 0xffe600;
      const colorHex = parseColorHex(ev.color, defaultCol);

      switch (kind) {
        case 'deploy':
        case 'spawn':
        case 'summon':
        case 'deploy_ring':
          if (!this._hasRecentFx('deploy', wx, wz, animT)) {
            this._spawnDeployRing(wx, wz, rad, ev.team, Boolean(ev.signature || ev.isSignature || isHeavy), animT);
          }
          break;

        case 'hit':
        case 'melee':
        case 'impact':
        case 'slash':
          this.boil.burstHit(wx, wy + 0.78, wz, colorHex, isHeavy);
          break;

        case 'heavy_hit':
        case 'charge_hit':
        case 'charge_cleave':
        case 'dash_hit':
        case 'pekka_hit':
          this.boil.burstHit(wx, wy + 0.85, wz, parseColorHex(ev.color, 0xf5c542), true);
          break;

        case 'shield_break':
          this.boil.burstHit(wx, wy + 0.9, wz, parseColorHex(ev.color, 0x5ec8ff), true);
          this.boil.spawnPopRing(wx, wy + 0.9, wz, 0x00d4ff, 0.25, 1.4, 0.26);
          break;

        case 'explosion':
          if (cardId === 'rocket') {
            this._spawnRocketBlast(wx, wz, rad, animT);
          } else if (cardId === 'bomb' || cardId === 'giant_skeleton' || cardId === 'balloon') {
            this._spawnBombExplosion(wx, wz, rad, animT);
          } else if (cardId === 'fireball') {
            this._spawnFireballBlast(wx, wz, rad, animT);
          } else if (cardId === 'mega_slam' || cardId === 'mega_knight' || cardId === 'golem_death') {
            this._spawnMegaSlam(wx, wz, rad, animT);
          } else if (cardId === 'chang_shell' || cardId === 'mortar' || cardId === 'chang_cannon') {
            this._spawnBlastExplosion(wx, wz, rad, 0xffb833, 0xff5a12, true, animT);
          } else {
            this._spawnBlastExplosion(wx, wz, rad, 0xffb833, 0xff5a12, isHeavy, animT);
          }
          break;

        case 'fireball':
        case 'fireball_blast':
          if (!this._hasRecentFx('fireball', wx, wz, animT)) {
            this._spawnFireballBlast(wx, wz, rad, animT);
          }
          break;

        case 'rocket':
        case 'rocket_blast':
          if (!this._hasRecentFx('rocket', wx, wz, animT)) {
            this._spawnRocketBlast(wx, wz, rad, animT);
          }
          break;

        case 'bomb':
        case 'bomb_blast':
        case 'death_bomb':
          if (!this._hasRecentFx('bomb', wx, wz, animT)) {
            this._spawnBombExplosion(wx, wz, rad, animT);
          }
          break;

        case 'mega_slam':
        case 'spawn_slam':
        case 'leap_slam':
        case 'golem_death':
          if (!this._hasRecentFx('mega_slam', wx, wz, animT)) {
            this._spawnMegaSlam(wx, wz, rad, animT);
          }
          break;

        case 'chang_shell':
        case 'chang_blast':
        case 'mortar_blast':
        case 'splash_blast':
          if (!this._hasRecentFx('blast', wx, wz, animT)) {
            this._spawnBlastExplosion(wx, wz, rad, 0xffb833, 0xff5a12, kind !== 'splash_blast', animT);
          }
          break;

        case 'zap':
        case 'zap_blast':
        case 'electric':
        case 'lightning':
        case 'ewiz_spawn':
        case 'tesla_zap':
        case 'sparky_blast':
          if (cardId === 'zap' || cardId === 'electro_wizard' || cardId === 'sparky' || kind === 'zap' || kind === 'ewiz_spawn') {
            if (!this._hasRecentFx('zap', wx, wz, animT)) {
              this._spawnZapStrike(wx, wz, rad, animT);
            }
          } else {
            this.boil.burstElectric(wx, wy + 0.65, wz, rad);
          }
          break;

        case 'freeze':
        case 'frost':
        case 'ice_nova':
        case 'ice_spirit':
        case 'ice_spawn':
          if (cardId === 'freeze' || kind === 'freeze' || isHeavy) {
            if (!this._hasRecentFx('freeze', wx, wz, animT)) {
              this._spawnFreezeBurst(wx, wz, rad, animT);
            }
          } else {
            this._markFx('freeze', wx, wz, animT);
            this.boil.burstFrost(wx, wz, rad);
          }
          break;

        case 'poison':
        case 'poison_cast':
        case 'poison_tick':
          this.boil.burstPoisonBubbles(wx, wz, rad);
          break;

        case 'rage':
        case 'rage_cast':
          this.boil.burstRage(wx, wz, rad);
          break;

        case 'ink_stamp':
          if (!this._hasRecentFx('ink_stamp', wx, wz, animT)) {
            this._spawnInkStampImpact(wx, wz, rad, animT);
          }
          break;

        case 'arrows':
        case 'arrows_impact':
          if (!this._hasRecentFx('arrows', wx, wz, animT)) {
            this._markFx('arrows', wx, wz, animT);
            this._spawnArrowsImpact(wx, wz, rad, ev.team);
          }
          break;

        case 'barrel':
        case 'barrel_pop':
        case 'barrel_impact':
        case 'goblin_barrel':
          if (!this._hasRecentFx('barrel', wx, wz, animT)) {
            this._spawnBarrelImpact(wx, wz, ev.team, animT);
          }
          break;

        case 'charge':
        case 'dash':
        case 'leap':
        case 'log_roll':
        case 'boulder_roll': {
          const ang = typeof ev.yaw === 'number' ? ev.yaw : ev.angle;
          const yaw = typeof ang === 'number' ? Math.PI * 0.5 - ang : (ev.team === 'enemy' ? 0 : Math.PI);
          this.boil.burstChargeTrail(wx, wy + 0.45, wz, yaw, parseColorHex(ev.color, 0xf5c542));
          if (isHeavy) {
            this.boil.burstHit(wx, wy + 0.85, wz, parseColorHex(ev.color, 0xf5c542), true);
          }
          break;
        }

        case 'death':
        case 'poof':
        case 'unit_death':
          if (!this._hasRecentFx('death', wx, wz, animT)) {
            this._spawnDeathPoof(wx, wy + 0.55, wz, rad, ev.team, animT);
          }
          break;

        case 'tower_fall':
        case 'tower_collapse':
        case 'tower_destroyed':
          if (!this._hasRecentFx('tower', wx, wz, animT)) {
            this._spawnTowerCollapse(wx, wz, rad || 2.8, ev.team, animT);
          }
          break;

        case 'tower_wake':
        case 'double_elixir':
        case 'overtime':
        case 'crown':
        case 'victory':
          this.boil.burstCrownVictory(wx, wz, ev.team);
          break;

        default:
          if (ev.x !== undefined && ev.y !== undefined) {
            this.boil.burstHit(wx, wy + 0.65, wz, colorHex, isHeavy);
          }
          break;
      }
    }
  }

  /* ------------------------------------------------------------------------
     10. Match Milestone Triggers (King Tower Wake & 2× Elixir Vortex Rings)
     Strictly causal state-transition detection (0 particles on idle boot!)
     ------------------------------------------------------------------------ */
  _syncArenaMilestones(engine) {
    if ((engine.time || 0) < 0.25) return;

    if (engine.doubleTriggered && !this._seenDoubleElixir && engine.mode !== 'double') {
      this._seenDoubleElixir = true;
      this.boil.burstCrownVictory(0, 0, 'player');
    }

    const towers = engine.towers || [];
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      if (t.kind === 'king' && t.awake && t.alive && !this._seenAwakeKings.has(t.id)) {
        this._seenAwakeKings.add(t.id);
        this.boil.burstCrownVictory(toWX(t.x), toWZ(t.y), t.team);
      }
    }
  }

  /* ------------------------------------------------------------------------
     Rich 3D Impact & Spell Burst Implementations (+ Boiling Particle Triggers)
     ------------------------------------------------------------------------ */
  _spawnFireballBlast(wx, wz, rad, animT) {
    this._markFx('fireball', wx, wz, animT);
    this.boil.burstExplosion(wx, wz, rad, 'fireball');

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

    this._addTransient(group, 0.56, (t) => {
      const ease = 1 - Math.pow(1 - t, 3);
      const sOuter = lerp(0.4, rad * 1.08, ease);
      const sCore = lerp(0.3, rad * 0.72, ease);
      outer.scale.set(sOuter, sOuter * 0.82, sOuter);
      core.scale.set(sCore, sCore * 0.75, sCore);
      outerMat.opacity = (1 - t) * 0.85;
      coreMat.opacity = Math.max(0, 1 - t * 1.45);
    });

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffaa28,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.14, wz);
    this._addTransient(ring, 0.46, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.5);
      const s = lerp(0.3, rad * 1.22, ease);
      ring.scale.set(s, 1, s);
      ringMat.opacity = (1 - t) * 0.9;
    });

    if (this.scorchTex) {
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
      this._addTransient(scorch, 4.0, (t) => {
        scorchMat.opacity = t < 0.55 ? 0.85 : lerp(0.85, 0, (t - 0.55) / 0.45);
      });
    }
  }

  _spawnRocketBlast(wx, wz, rad, animT) {
    this._markFx('rocket', wx, wz, animT);
    const r = Math.max(2.1, rad || 2.3);
    this.boil.burstExplosion(wx, wz, r * 1.15, 'rocket');

    // Colossal 3-layer shock dome
    const group = new THREE.Group();
    group.position.set(wx, 0.35, wz);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const midMat = new THREE.MeshBasicMaterial({
      color: 0xffe600,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff1e38,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.geo.sphereMed, coreMat);
    const mid = new THREE.Mesh(this.geo.sphereMed, midMat);
    const outer = new THREE.Mesh(this.geo.sphereMed, outerMat);
    group.add(outer, mid, core);

    this._addTransient(group, 0.72, (t) => {
      const ease = 1 - Math.pow(1 - t, 3);
      const sO = lerp(0.6, r * 1.38, ease);
      outer.scale.set(sO, sO * 0.95, sO);
      mid.scale.setScalar(sO * 0.76);
      core.scale.setScalar(sO * 0.52);
      outerMat.opacity = (1 - t) * 0.88;
      midMat.opacity = Math.max(0, 1 - t * 1.25);
      coreMat.opacity = Math.max(0, 1 - t * 1.6);
    });

    // Twin expanding shockwave torus rings
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe600,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.16, wz);
    this._addTransient(ring, 0.58, (t) => {
      const s = lerp(0.5, r * 1.65, 1 - Math.pow(1 - t, 2.5));
      ring.scale.set(s, 1.35, s);
      ringMat.opacity = (1 - t) * 0.95;
    });

    if (this.scorchTex) {
      const scorchMat = new THREE.MeshBasicMaterial({
        map: this.scorchTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const scorch = new THREE.Mesh(this.geo.disc, scorchMat);
      scorch.position.set(wx, 0.036, wz);
      scorch.scale.setScalar(r * 1.3);
      scorch.rotation.z = Math.random() * Math.PI * 2;
      this._addTransient(scorch, 4.8, (t) => {
        scorchMat.opacity = t < 0.55 ? 0.92 : lerp(0.92, 0, (t - 0.55) / 0.45);
      });
    }
  }

  _spawnBombExplosion(wx, wz, rad, animT) {
    this._markFx('bomb', wx, wz, animT);
    const r = Math.max(2.2, rad || 2.8);
    this.boil.burstExplosion(wx, wz, r, 'bomb');

    const domeMat = new THREE.MeshBasicMaterial({
      color: 0xff4512,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(this.geo.sphereMed, domeMat);
    dome.position.set(wx, 0.3, wz);
    this._addTransient(dome, 0.58, (t) => {
      const s = lerp(0.5, r * 1.15, 1 - Math.pow(1 - t, 3));
      dome.scale.set(s, s * 0.85, s);
      domeMat.opacity = (1 - t) * 0.9;
    });

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe600,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.14, wz);
    this._addTransient(ring, 0.5, (t) => {
      const s = lerp(0.4, r * 1.32, 1 - Math.pow(1 - t, 2.5));
      ring.scale.set(s, 1.2, s);
      ringMat.opacity = (1 - t) * 0.92;
    });

    if (this.scorchTex) {
      const scorchMat = new THREE.MeshBasicMaterial({
        map: this.scorchTex,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const scorch = new THREE.Mesh(this.geo.disc, scorchMat);
      scorch.position.set(wx, 0.036, wz);
      scorch.scale.setScalar(r * 1.1);
      this._addTransient(scorch, 4.0, (t) => {
        scorchMat.opacity = t < 0.5 ? 0.86 : lerp(0.86, 0, (t - 0.5) / 0.5);
      });
    }
  }

  _spawnMegaSlam(wx, wz, rad, animT) {
    this._markFx('mega_slam', wx, wz, animT);
    const r = Math.max(1.8, rad || 2.4);
    this.boil.burstExplosion(wx, wz, r, 'mega_slam');

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.geo.torusRing, ringMat);
    ring.position.set(wx, 0.14, wz);
    this._addTransient(ring, 0.44, (t) => {
      const s = lerp(0.4, r * 1.25, 1 - Math.pow(1 - t, 2.6));
      ring.scale.set(s, 1.2, s);
      ringMat.opacity = (1 - t) * 0.95;
    });
  }

  _spawnZapStrike(wx, wz, rad, animT) {
    this._markFx('zap', wx, wz, animT);
    const r = Math.max(1.6, rad || 2.5);
    this.boil.burstElectric(wx, 0.65, wz, r);

    // Sky-to-ground forked 3D lightning bolt + 2 angled side branches!
    this._spawnLightningArc(wx + (Math.random() - 0.5) * 1.2, 13.5, wz + (Math.random() - 0.5) * 1.2, wx, 0.12, wz, 0.22, 0.28, 0x00d4ff);
    this._spawnLightningArc(wx + 0.4, 7.2, wz - 0.3, wx + r * 0.52, 0.15, wz + r * 0.32, 0.12, 0.22, 0x7dd3fc);
    this._spawnLightningArc(wx - 0.35, 6.4, wz + 0.4, wx - r * 0.48, 0.15, wz - r * 0.35, 0.12, 0.22, 0x7dd3fc);

    // Ground electric flash disc + expanding ring
    const discMat = new THREE.MeshBasicMaterial({
      color: 0xe0faff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(this.geo.disc, discMat);
    disc.position.set(wx, 0.08, wz);
    this._addTransient(disc, 0.28, (t) => {
      disc.scale.setScalar(lerp(0.5, r * 1.05, 1 - Math.pow(1 - t, 2)));
      discMat.opacity = (1 - t) * 0.85;
    });
  }

  _spawnFreezeBurst(wx, wz, rad, animT) {
    this._markFx('freeze', wx, wz, animT);
    const r = Math.max(1.8, rad || 3.0);
    this.boil.burstFrost(wx, wz, r);

    // Translucent crystalline blue frost dome expanding
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(this.geo.sphereMed, domeMat);
    dome.position.set(wx, 0.08, wz);
    this._addTransient(dome, 0.65, (t) => {
      const ease = 1 - Math.pow(1 - t, 2.8);
      const s = lerp(0.4, r * 1.02, ease);
      dome.scale.set(s, s * 0.55, s);
      domeMat.opacity = (1 - t) * 0.52;
    });

    // Jagged 3D ice spikes bursting up around the blast perimeter!
    const spikesGroup = new THREE.Group();
    spikesGroup.position.set(wx, 0, wz);
    const spikeCount = 9;
    for (let i = 0; i < spikeCount; i++) {
      const a = (i / spikeCount) * Math.PI * 2 + (i % 2) * 0.15;
      const dist = r * (0.45 + (i % 3) * 0.22);
      const sp = new THREE.Mesh(this.geo.iceSpike, this.mat.iceCrystal);
      sp.position.set(Math.cos(a) * dist, 0.02, Math.sin(a) * dist);
      sp.scale.setScalar(0.68 + (i % 3) * 0.24);
      sp.rotation.z = -Math.cos(a) * 0.28;
      sp.rotation.x = Math.sin(a) * 0.28;
      spikesGroup.add(sp);
    }
    this._addTransient(
      spikesGroup,
      1.65,
      (t) => {
        const yScale = t < 0.14 ? lerp(0.05, 1.05, t / 0.14) : t > 0.72 ? lerp(1.0, 0.01, (t - 0.72) / 0.28) : 1.0;
        spikesGroup.scale.set(1, Math.max(0.01, yScale), 1);
      },
      false
    );
  }

  _spawnBarrelImpact(wx, wz, team, animT) {
    this._markFx('barrel', wx, wz, animT);
    this.boil.burstDeploy(wx, wz, team, false);
    this.boil.burstHit(wx, 0.45, wz, 0x8b5a2b, true);

    // Bursting wood stave splinters via boiling shards
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
      this.boil.spawnShard(
        wx,
        0.4,
        wz,
        Math.cos(a) * (2.6 + Math.random() * 2.4),
        3.2 + Math.random() * 3.0,
        Math.sin(a) * (2.6 + Math.random() * 2.4),
        i % 3 === 0 ? 0x334155 : 0x8b5a2b,
        1.1,
        0.55
      );
    }
  }

  _spawnArrowsImpact(wx, wz, rad, team) {
    this.boil.burstHit(wx, 0.3, wz, team === 'player' ? 0x60a5fa : 0xf87171, true);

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
          stuckGroup.rotation.x = Math.sin(t * 95) * (1 - t / 0.18) * 0.06;
        } else if (t > 0.7) {
          stuckGroup.position.y = -((t - 0.7) / 0.3) * 0.55;
        }
      },
      false
    );

    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const rOff = Math.random() * rad * 0.82;
      this.boil.spawnSmokePuff(wx + Math.cos(a) * rOff, 0.18, wz + Math.sin(a) * rOff, Math.cos(a) * 0.7, 1.1, Math.sin(a) * 0.7, 0xd6cfc2, 0.62, 0.36);
    }
  }

  _spawnInkStampImpact(wx, wz, rad, animT) {
    this._markFx('ink_stamp', wx, wz, animT);
    this.boil.burstInkStamp(wx, wz, rad);

    const seal = this._buildRoyalSealGroup();
    seal.position.set(wx, 0.06, wz);
    seal.scale.setScalar(1.38);
    this._addTransient(
      seal,
      0.85,
      (t) => {
        if (t < 0.28) {
          const sq = Math.sin((t / 0.28) * Math.PI);
          seal.scale.set(1.38 + sq * 0.16, 1.38 - sq * 0.22, 1.38 + sq * 0.16);
          seal.position.y = 0.05;
        } else {
          const lt = (t - 0.28) / 0.72;
          seal.position.y = 0.05 + lt * lt * 3.8;
          seal.rotation.y = lt * 1.4;
          seal.scale.setScalar(lerp(1.38, 0.05, lt * lt));
        }
      },
      false
    );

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
      const s = lerp(0.5, rad * 1.18, 1 - Math.pow(1 - t, 2.6));
      ring.scale.set(s, 1.2, s);
      ringMat.opacity = (1 - t) * 0.95;
    });

    if (this.sealTex) {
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
    }
  }

  _spawnBlastExplosion(wx, wz, rad, primaryHex, secondaryHex, isChangCannon, animT) {
    this._markFx('blast', wx, wz, animT);
    this.boil.burstExplosion(wx, wz, rad, isChangCannon ? 'chang_shell' : 'fireball');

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

    if (isChangCannon && this.scorchTex) {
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
  }

  _spawnSpinArc(wx, wz, rad, team) {
    this.boil.burstHit(wx, 0.85, wz, team === 'player' ? 0x38bdf8 : 0xff6b1a, true);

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
  }

  _spawnCleaveArc(wx, wz, rad, angle, charged) {
    this.boil.burstHit(wx, 0.88, wz, charged ? 0xf5c542 : 0xe2e8f0, Boolean(charged));
    if (charged) {
      this.boil.burstChargeTrail(wx, 0.6, wz, Math.PI * 0.5 - angle, 0xfde047);
    }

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
    }
  }

  _spawnSlashArc(wx, wz, angle, team) {
    this.boil.burstHit(wx, 0.8, wz, team === 'player' ? 0x60a5fa : 0xff6b1a, false);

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
      arc.scale.setScalar(lerp(0.55, 1.05, t));
      mat.opacity = (1 - t) * 0.88;
    });
  }

  _spawnDeployRing(wx, wz, rad, team, signature, animT) {
    this._markFx('deploy', wx, wz, animT);
    this.boil.burstDeploy(wx, wz, team, signature);

    const colorHex = signature ? 0xf5c542 : team === 'player' ? 0x3b82f6 : 0xef4444;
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
      ring.scale.setScalar(lerp(0.35, rad * 1.25, 1 - Math.pow(1 - t, 2.5)));
      ringMat.opacity = (1 - t) * 0.88;
    });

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
  }

  _spawnDeathPoof(wx, wy, wz, rad, team, animT) {
    this._markFx('death', wx, wz, animT);
    this.boil.burstDeath(wx, wy, wz, team);
  }

  _spawnTowerCollapse(wx, wz, rad, team, animT) {
    this._markFx('tower', wx, wz, animT);
    this.boil.burstExplosion(wx, wz, rad || 2.8, 'tower');
    this.boil.burstCrownVictory(wx, wz, team);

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
      const s = lerp(0.8, (rad || 2.8) * 1.12, ease);
      outer.scale.set(s, s * 0.95, s);
      core.scale.setScalar(s * 0.66);
      outerMat.opacity = (1 - t) * 0.9;
      coreMat.opacity = Math.max(0, 1 - t * 1.5);
    });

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
      const s = lerp(0.6, (rad || 2.8) * 1.45, 1 - Math.pow(1 - t, 2.4));
      ring.scale.set(s, 1.3, s);
      ringMat.opacity = (1 - t) * 0.95;
    });

    // Flying tumbling 3D castle masonry chunks (shared stone material, ZERO castShadow)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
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
  }

  /* ------------------------------------------------------------------------
     11. Legacy Rubble & Transient Lifecycle Update
     ------------------------------------------------------------------------ */
  _updateParticlesAndTransients(dt, animT) {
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
     Clear All Active VFX (e.g., on Match Restart)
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

    for (const [, rec] of this.waveMap) {
      this.group.remove(rec.group);
      this._disposeObjectMaterials(rec.group);
    }
    this.waveMap.clear();

    for (const [, rec] of this.bombMap) {
      this.group.remove(rec.group);
      this._disposeObjectMaterials(rec.group);
    }
    this.bombMap.clear();

    for (const [, rec] of this.zoneMap) {
      this.group.remove(rec.group);
      this._disposeObjectMaterials(rec.group);
    }
    this.zoneMap.clear();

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

    this.boil.clear();
    this.seenEffects = new WeakSet();
    this.lastProcessedEventId = 0;
    this._recentFx.length = 0;
    this._unitTrailTimers.clear();
    this._seenDoubleElixir = false;
    this._seenAwakeKings.clear();
    this.lightRequests.length = 0;
  }
}
