/* ==========================================================================
   Chang Royale — 3D PBR WebGL Renderer, Tactical Overlay, 2D HUD Projection
   & Non-Blocking Offscreen 3D Card Portrait Studio (Three.js r170, 50 Cards)
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';
import { createTextures } from './textures3d.js';
import { createEnvironmentLighting, createArenaWorld } from './arena3d.js';
import { MELEE_IDS, buildMeleeRig } from './models_melee.js';
import { RANGED_IDS, buildRangedRig, buildSpellProp } from './models_ranged.js';
import { EXTRA_MELEE_IDS, buildExtraMeleeRig } from './models_extra_melee.js';
import { EXTRA_RANGED_IDS, EXTRA_SPELL_IDS, buildExtraRangedRig, buildExtraSpellProp } from './models_extra_ranged.js';
import { VFXManager } from './vfx3d.js';

const GRID_COLS = 18;
const GRID_ROWS = 32;
const GRID_HALF_W = 9.0;
const GRID_HALF_H = 16.0;
const HEIGHT_SCALE = 1.55;

const MELEE_SET = new Set(MELEE_IDS);
const EXTRA_MELEE_SET = new Set(EXTRA_MELEE_IDS);
const RANGED_SET = new Set(RANGED_IDS);
const EXTRA_RANGED_SET = new Set(EXTRA_RANGED_IDS);

const BASE_SPELL_IDS = ['arrows', 'fireball', 'ink_stamp'];
const BASE_SPELL_SET = new Set(BASE_SPELL_IDS);
const EXTRA_SPELL_SET = new Set(EXTRA_SPELL_IDS);
const ALL_SPELL_SET = new Set([...BASE_SPELL_IDS, ...EXTRA_SPELL_IDS]);

const ALL_CARD_IDS = [
  ...new Set([
    ...MELEE_IDS,
    ...EXTRA_MELEE_IDS,
    ...RANGED_IDS,
    ...EXTRA_RANGED_IDS,
    ...BASE_SPELL_IDS,
    ...EXTRA_SPELL_IDS,
  ]),
];

const DEFAULT_PRIORITY_IDS = [
  'knight',
  'archers',
  'colossus',
  'skeletons',
  'musketeer',
  'valkyrie',
  'fireball',
  'grand_chang',
];

const BUILDING_IDS = new Set([
  'cannon',
  'inferno',
  'tesla',
  'mortar',
  'xbow',
  'tombstone',
]);

const TINY_HERO_IDS = new Set([
  'skeletons',
  'goblin_gang',
  'ice_spirit',
  'fire_spirits',
  'lava_pup',
  'minions',
  'guards',
]);

const AIR_PORTRAIT_IDS = new Set([
  'drake',
  'minions',
  'balloon',
  'lava_hound',
  'lava_pup',
  'mega_minion',
]);

const CHARGE_AURA_IDS = new Set([
  'grand_chang',
  'prince',
  'dark_prince',
  'bandit',
]);

const _projVec = new THREE.Vector3();
const _hitVec = new THREE.Vector3();
const _ndcVec = new THREE.Vector2();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function shortestAngleDiff(current, target) {
  let d = (target - current) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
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
   Procedural Canvas Textures for Tactical 3D Placement Overlays & Studio
   ========================================================================== */
function createForbiddenHatchTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(248, 113, 113, 0.46)';
  ctx.lineWidth = 6;
  for (let i = -128; i < 256; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 4);
  return tex;
}

function createStudioBackdropTexture(innerHex, midHex, outerHex, isSignature) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const cx = 128;
  const cy = 116;

  const grad = ctx.createRadialGradient(cx, cy, 14, cx, cy, 178);
  grad.addColorStop(0.0, innerHex);
  grad.addColorStop(0.54, midHex);
  grad.addColorStop(1.0, outerHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle architectural radial burst rays
  ctx.save();
  ctx.translate(cx, cy);
  const rays = isSignature ? 16 : 12;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    ctx.rotate(a);
    ctx.fillStyle = isSignature ? 'rgba(250, 204, 21, 0.085)' : 'rgba(255, 255, 255, 0.042)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-10, -180);
    ctx.lineTo(10, -180);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-a);
  }
  ctx.restore();

  // Subtle dark bottom floor grounding gradient
  const floorGrad = ctx.createLinearGradient(0, 175, 0, 256);
  floorGrad.addColorStop(0, 'rgba(6, 9, 18, 0)');
  floorGrad.addColorStop(1, 'rgba(6, 9, 18, 0.62)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 175, 256, 81);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function formationOffsets(count, radius) {
  if (count <= 1) return [[0, 0]];
  if (count === 2) return [[-0.65, 0], [0.65, 0]];
  if (count === 3) return [[0, -0.55], [-0.62, 0.42], [0.62, 0.42]];
  if (count === 4) return [[-0.58, -0.45], [0.58, -0.45], [-0.58, 0.45], [0.58, 0.45]];
  if (count === 5) return [[0, -0.72], [-0.72, -0.15], [0.72, -0.15], [-0.46, 0.62], [0.46, 0.62]];
  const out = [];
  const ringR = Math.max(0.85, (radius || 0.25) * 3.2);
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const r = i % 2 === 0 ? ringR : ringR * 0.56;
    out.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }
  return out;
}

function makeFlatBorderRect(width, length, thickness, mat, centerZ = 0) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(width, thickness), mat);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, 0, centerZ - length * 0.5 + thickness * 0.5);

  const bottom = new THREE.Mesh(new THREE.PlaneGeometry(width, thickness), mat);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.set(0, 0, centerZ + length * 0.5 - thickness * 0.5);

  const left = new THREE.Mesh(new THREE.PlaneGeometry(thickness, Math.max(0.05, length - thickness * 2)), mat);
  left.rotation.x = -Math.PI / 2;
  left.position.set(-width * 0.5 + thickness * 0.5, 0, centerZ);

  const right = new THREE.Mesh(new THREE.PlaneGeometry(thickness, Math.max(0.05, length - thickness * 2)), mat);
  right.rotation.x = -Math.PI / 2;
  right.position.set(width * 0.5 - thickness * 0.5, 0, centerZ);

  g.add(top, bottom, left, right);
  return g;
}

function makeChevronMesh(mat) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.62);
  shape.lineTo(0.88, -0.22);
  shape.lineTo(0.58, -0.46);
  shape.lineTo(0, 0.14);
  shape.lineTo(-0.58, -0.46);
  shape.lineTo(-0.88, -0.22);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

/* ==========================================================================
   ArenaRenderer3D — 3D WebGL Renderer + 2D HUD + Non-Blocking Portrait Studio
   ========================================================================== */
export class ArenaRenderer3D {
  constructor(webglCanvas, hudCanvas) {
    this.webglCanvas = webglCanvas;
    this.hudCanvas = hudCanvas || null;
    this.hudCtx = this.hudCanvas ? this.hudCanvas.getContext('2d') : null;

    this.cssW = 480;
    this.cssH = 640;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.themeMode = 'day';
    this.lastRenderTime = 0;
    this.animT = 0;
    this.lastEngineRef = null;

    // Three.js WebGL Renderer — Smooth Crisp HD (antialias: true, fast DPR <= 1.5, zero expensive shadowMap double-pass!)
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.webglCanvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = false;

    // Main Arena Scene & Camera
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.5, 160);
    this.baseCamPos = new THREE.Vector3(0, 32, 20.8);
    this.baseLookAt = new THREE.Vector3(0, 0.22, 0.45);

    // Raycaster onto y = 0 ground plane for exact 3D grid picking
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // Procedural Pixelated Textures, Atmosphere Lighting, 3D Castle Arena & Boiling VFX
    this.textures = createTextures();
    this.lighting = createEnvironmentLighting(this.scene, this.renderer);
    this.world = createArenaWorld(this.scene, this.textures);
    this.vfx = new VFXManager(this.scene, this.textures);

    // Live 3D Units container, active registry & zero-GC rig pool
    this.unitsGroup = new THREE.Group();
    this.unitsGroup.name = 'UnitsRoot';
    this.scene.add(this.unitsGroup);
    this.unitRigs = new Map();
    this.rigPool = new Map(); // `${cardId}:${team}` -> array of recycled rig wrappers

    // Lazy Non-Blocking 3D Card Portrait Studio state
    this._portraitCache = {};
    this._portraitQueue = [];
    this._portraitQueuedSet = new Set();
    this._portraitListeners = new Set();
    this._portraitRafId = null;
    this._studio = null;

    // Shared geometries for unit markers & status visuals
    this._unitGeo = {
      teamRing: new THREE.RingGeometry(0.72, 1.0, 24),
      shadowDisc: new THREE.CircleGeometry(0.86, 20),
      chargeRing: new THREE.RingGeometry(1.02, 1.24, 28),
      rageRing: new THREE.RingGeometry(0.94, 1.32, 28),
      slowRing: new THREE.RingGeometry(0.82, 1.12, 24),
      stunRing: new THREE.TorusGeometry(0.55, 0.045, 6, 20),
      frostPrism: new THREE.CylinderGeometry(0.62, 0.86, 1.0, 6),
    };
    this._unitGeo.teamRing.rotateX(-Math.PI / 2);
    this._unitGeo.shadowDisc.rotateX(-Math.PI / 2);
    this._unitGeo.chargeRing.rotateX(-Math.PI / 2);
    this._unitGeo.rageRing.rotateX(-Math.PI / 2);
    this._unitGeo.slowRing.rotateX(-Math.PI / 2);
    this._unitGeo.stunRing.rotateX(Math.PI / 2);

    this._unitMat = {
      ringPlayer: new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.64,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      ringEnemy: new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.64,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      ringSignature: new THREE.MeshBasicMaterial({
        color: 0xf5c542,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      shadowBlob: new THREE.MeshBasicMaterial({
        color: 0x090d16,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
      chargeGold: new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      rageAura: new THREE.MeshBasicMaterial({
        color: 0xd946ef,
        transparent: true,
        opacity: 0.74,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      slowFrost: new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.76,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      stunViolet: new THREE.MeshBasicMaterial({
        color: 0xd8b4fe,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      frostPrism: new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.45,
        roughness: 0.14,
        metalness: 0.12,
        flatShading: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    };
    for (const k of Object.keys(this._unitMat)) {
      this._unitMat[k].userData.shared = true;
    }

    this._initPlacementOverlays();
    this.resize();
  }

  /* ------------------------------------------------------------------------
     Tactical 3D Placement Overlay Meshes (Forbidden Territory, Tile Snap,
     Log Rolling Lane, Spell Crosshair & Enemy Target Highlight Pool)
     ------------------------------------------------------------------------ */
  _initPlacementOverlays() {
    this.previewGroup = new THREE.Group();
    this.previewGroup.name = 'PlacementOverlay';
    this.previewGroup.visible = false;
    this.scene.add(this.previewGroup);

    this.forbidTex = createForbiddenHatchTexture();
    const makeForbidPlane = (w, h, cx, cz) => {
      const tex = this.forbidTex.clone();
      tex.needsUpdate = true;
      tex.repeat.set(Math.max(1, w / 3.2), Math.max(1, h / 3.2));
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cx, 0.055, cz);
      this.previewGroup.add(mesh);
      return mesh;
    };

    // Enemy deep half: gy [0..11.2] -> z [-16..-4.8], height 11.2, center z = -10.4
    this.forbidDeep = makeForbidPlane(18.0, 11.2, 0, -10.4);
    // Enemy left pocket: gx [0..9], gy [11.2..15.0] -> x [-9..0], z [-4.8..-1.0]
    this.forbidLeftPocket = makeForbidPlane(9.0, 3.8, -4.5, -2.9);
    // Enemy right pocket: gx [9..18], gy [11.2..15.0] -> x [0..9], z [-4.8..-1.0]
    this.forbidRightPocket = makeForbidPlane(9.0, 3.8, 4.5, -2.9);
    // River strip: gx [0..18], gy [15.0..17.0] -> z [-1.0..+1.0]
    this.forbidRiver = makeForbidPlane(18.0, 2.0, 0, 0);

    // Glowing cobalt frontline boundary outline (dynamic vertex buffer for pocket steps)
    const boundaryGeo = new THREE.BufferGeometry();
    const boundaryPos = new Float32Array(8 * 3);
    boundaryGeo.setAttribute('position', new THREE.BufferAttribute(boundaryPos, 3));
    const boundaryMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.95,
    });
    this.boundaryLine = new THREE.Line(boundaryGeo, boundaryMat);
    this.boundaryLine.position.y = 0.08;
    this.previewGroup.add(this.boundaryLine);

    // Cursor indicator group (moves to clamped targetGx, targetGy)
    this.cursorGroup = new THREE.Group();
    this.previewGroup.add(this.cursorGroup);

    const discGeo = new THREE.CircleGeometry(1, 40);
    discGeo.rotateX(-Math.PI / 2);
    const ringGeo = new THREE.RingGeometry(0.9, 1.0, 44);
    ringGeo.rotateX(-Math.PI / 2);
    const rangeRingGeo = new THREE.RingGeometry(0.955, 1.0, 52);
    rangeRingGeo.rotateX(-Math.PI / 2);

    this.cursorFillMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.cursorRingMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.cursorRangeMat = new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.cursorMinRangeMat = new THREE.MeshBasicMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.cursorFill = new THREE.Mesh(discGeo, this.cursorFillMat);
    this.cursorFill.position.y = 0.07;
    this.cursorRing = new THREE.Mesh(ringGeo, this.cursorRingMat);
    this.cursorRing.position.y = 0.086;
    this.cursorRange = new THREE.Mesh(rangeRingGeo, this.cursorRangeMat);
    this.cursorRange.position.y = 0.065;
    this.cursorMinRange = new THREE.Mesh(rangeRingGeo, this.cursorMinRangeMat);
    this.cursorMinRange.position.y = 0.066;
    this.cursorMinRange.visible = false;
    this.cursorGroup.add(this.cursorFill, this.cursorRing, this.cursorRange, this.cursorMinRange);

    // Crisp glowing 1x1 tile-snap square under drop point (Troops & Buildings)
    this.tileSnapGroup = new THREE.Group();
    this.tileSnapFillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
    });
    this.tileSnapBorderMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const tileFill = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), this.tileSnapFillMat);
    tileFill.rotation.x = -Math.PI / 2;
    tileFill.position.y = 0.076;
    const tileBorder = makeFlatBorderRect(1.04, 1.04, 0.075, this.tileSnapBorderMat, 0);
    tileBorder.position.y = 0.092;
    this.tileSnapGroup.add(tileFill, tileBorder);
    this.tileSnapGroup.visible = false;
    this.cursorGroup.add(this.tileSnapGroup);

    // Crisp 3D Spell Crosshair (center of circular blast reticle)
    this.cursorCrosshair = new THREE.Group();
    this.crosshairMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const chBarH = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.085), this.crosshairMat);
    chBarH.rotation.x = -Math.PI / 2;
    const chBarV = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 1.6), this.crosshairMat);
    chBarV.rotation.x = -Math.PI / 2;
    const chCenter = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.31, 24), this.crosshairMat);
    chCenter.rotation.x = -Math.PI / 2;
    this.cursorCrosshair.add(chBarH, chBarV, chCenter);
    this.cursorCrosshair.position.y = 0.095;
    this.cursorCrosshair.visible = false;
    this.cursorGroup.add(this.cursorCrosshair);

    // The Log directional rolling lane rectangle (width 4.0 x length 9.5 extending -Z up-lane)
    this.logLaneGroup = new THREE.Group();
    this.logLaneFillMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.logLaneBorderMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.logLaneChevMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const logFill = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 9.5), this.logLaneFillMat);
    logFill.rotation.x = -Math.PI / 2;
    logFill.position.set(0, 0.072, -4.75);
    const logBorder = makeFlatBorderRect(4.0, 9.5, 0.11, this.logLaneBorderMat, -4.75);
    logBorder.position.y = 0.09;
    const logOriginBar = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 0.18), this.logLaneBorderMat);
    logOriginBar.rotation.x = -Math.PI / 2;
    logOriginBar.position.set(0, 0.095, 0);

    this.logChevrons = [];
    for (let i = 0; i < 3; i++) {
      const ch = makeChevronMesh(this.logLaneChevMat);
      ch.position.set(0, 0.094, -1.5 - i * 3.0);
      this.logLaneGroup.add(ch);
      this.logChevrons.push(ch);
    }
    this.logLaneGroup.add(logFill, logBorder, logOriginBar);
    this.logLaneGroup.visible = false;
    this.cursorGroup.add(this.logLaneGroup);

    // Formation sub-unit preview pips (up to 10 for swarms!)
    this.cursorPips = [];
    const pipGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.14, 14);
    for (let i = 0; i < 10; i++) {
      const pip = new THREE.Mesh(pipGeo, this.cursorRingMat);
      pip.position.y = 0.11;
      pip.visible = false;
      this.cursorGroup.add(pip);
      this.cursorPips.push(pip);
    }

    // Pooled glowing highlight rings under enemies/towers inside spell blast radius or Log lane
    this.spellHighlightRings = [];
    const hiGeo = new THREE.RingGeometry(0.76, 1.04, 24);
    hiGeo.rotateX(-Math.PI / 2);
    this.spellHighlightMat = new THREE.MeshBasicMaterial({
      color: 0xff2e43,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 32; i++) {
      const m = new THREE.Mesh(hiGeo, this.spellHighlightMat);
      m.position.y = 0.1;
      m.visible = false;
      this.previewGroup.add(m);
      this.spellHighlightRings.push(m);
    }
  }

  /* ------------------------------------------------------------------------
     Theme Switching ('paper'/'day' -> Sunlit Royal Day, 'ink'/'night' -> Night)
     ------------------------------------------------------------------------ */
  setTheme(theme) {
    const mode = theme === 'ink' || theme === 'night' ? 'night' : 'day';
    this.themeMode = mode;
    if (this.lighting && typeof this.lighting.applyTheme === 'function') {
      this.lighting.applyTheme(mode);
    }
    this.renderer.toneMappingExposure = mode === 'night' ? 1.05 : 1.12;
  }

  /* ------------------------------------------------------------------------
     Responsive Viewport & Closer Heroic Mathematical Camera Framing (~6% closer)
     ------------------------------------------------------------------------ */
  resize() {
    const host = this.webglCanvas.parentElement || this.webglCanvas;
    const rect = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || this.webglCanvas.clientWidth || 440));
    const h = Math.max(1, Math.round(rect.height || this.webglCanvas.clientHeight || 620));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);

    if (this.hudCanvas) {
      this.hudCanvas.width = Math.round(w * dpr);
      this.hudCanvas.height = Math.round(h * dpr);
    }

    const aspect = w / h;
    const fov = aspect < 0.62 ? 36.0 : aspect > 1.05 ? 32.0 : 34.0;
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Heroic Clash Royale 3/4 pitch (~56.5 deg elevation)
    const pitch = (56.5 * Math.PI) / 180;
    const sinP = Math.sin(pitch);
    const cosP = Math.cos(pitch);
    const tanHalfV = Math.tan((fov * Math.PI) / 360);
    const tanHalfH = tanHalfV * aspect;

    this.baseLookAt.set(0, 0.22, 0.45);

    // Tightened camera framing (~6% closer) so 3D arena & heroes fill viewport boldly
    const bounds = [
      [-9.35, 0.0, -15.0],
      [9.35, 0.0, -15.0],
      [0.0, 5.15, -13.3], // Enemy King crown & HP bar
      [-9.35, 0.0, 15.5],
      [9.35, 0.0, 15.5],
      [0.0, 0.2, 16.0],   // Player King base edge
      [-9.65, 0.4, 0.0],
      [9.65, 0.4, 0.0],
    ];

    let reqD = 29.5;
    for (let i = 0; i < bounds.length; i++) {
      const rx = bounds[i][0] - this.baseLookAt.x;
      const ry = bounds[i][1] - this.baseLookAt.y;
      const rz = bounds[i][2] - this.baseLookAt.z;

      const along = ry * sinP + rz * cosP;
      const vOff = Math.abs(ry * cosP - rz * sinP);
      const hOff = Math.abs(rx);

      const dVert = along + vOff / (tanHalfV * 0.94);
      const dHoriz = along + hOff / (tanHalfH * 0.955);
      if (dVert > reqD) reqD = dVert;
      if (dHoriz > reqD) reqD = dHoriz;
    }

    reqD = Math.max(27.0, reqD * 0.965);

    this.baseCamPos.set(
      this.baseLookAt.x,
      this.baseLookAt.y + reqD * sinP,
      this.baseLookAt.z + reqD * cosP
    );

    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseLookAt);
    this.camera.updateMatrixWorld(true);
  }

  /* ------------------------------------------------------------------------
     Exact 3D Raycast Screen -> Arena Grid Coordinate Mapping
     ------------------------------------------------------------------------ */
  screenToGrid(clientX, clientY) {
    const rect = this.webglCanvas.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { gx: 9, gy: 16, inside: false };
    }

    const inRect =
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom;

    _ndcVec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndcVec.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(_ndcVec, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, _hitVec);
    if (!hit) {
      return { gx: 9, gy: 16, inside: false };
    }

    const gx = hit.x + GRID_HALF_W;
    const gy = hit.z + GRID_HALF_H;
    const inside = inRect && gx >= 0 && gx <= GRID_COLS && gy >= 0 && gy <= GRID_ROWS;
    return { gx, gy, inside };
  }

  /* ------------------------------------------------------------------------
     Main Render Frame (World + 3D Units + Tactical Preview + VFX + 2D HUD)
     ------------------------------------------------------------------------ */
  render(engine, preview, timeNow) {
    const now = typeof timeNow === 'number' ? timeNow : performance.now();
    const dt = this.lastRenderTime > 0 ? Math.min(0.05, Math.max(0.001, (now - this.lastRenderTime) / 1000)) : 0.016;
    this.lastRenderTime = now;
    this.animT += dt;

    // Detect fresh match engine instance and purge stale rigs / scorch marks
    if (engine && engine !== this.lastEngineRef) {
      this._clearUnits();
      this.vfx.clear();
      this.lastEngineRef = engine;
    }

    // 1. Update 3D Arena World (river, torches, banners, towers, princesses, king cannon)
    if (this.world && typeof this.world.update === 'function') {
      this.world.update(engine, dt, this.animT);
    }

    // 2. Sync 3D Units & Rigs (heroic scale + silky-smooth 60 FPS interpolation + status FX)
    this._syncUnits(engine, dt, this.animT);

    // 3. Update Tactical 3D Placement Overlay (clamped legal tiles, Log lane, spell target highlights)
    this._updatePlacementOverlay(engine, preview, this.animT);

    // 4. Update 3D VFX (projectiles, spells, rolling waves, zones, bombs, boiling particles)
    this.vfx.update(engine, dt, this.animT);

    // 5. Camera framing: gentle idle breathing on paused title backdrop + battle shake
    const isIdleBackdrop = !engine || (engine.paused && engine.time === 0);
    let camX = this.baseCamPos.x;
    let camY = this.baseCamPos.y;
    let camZ = this.baseCamPos.z;
    let lookX = this.baseLookAt.x;
    let lookY = this.baseLookAt.y;
    let lookZ = this.baseLookAt.z;

    if (isIdleBackdrop) {
      camX += Math.sin(this.animT * 0.42) * 0.65;
      camY += Math.cos(this.animT * 0.31) * 0.28;
    } else if (engine && engine.shake > 0.05) {
      const mag = Math.min(0.75, engine.shake * 0.042);
      const sx = (Math.random() - 0.5) * 2 * mag;
      const sz = (Math.random() - 0.5) * 2 * mag;
      camX += sx;
      camZ += sz;
      lookX += sx * 0.5;
      lookZ += sz * 0.5;
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lookX, lookY, lookZ);
    this.camera.updateMatrixWorld();

    // 6. Render WebGL 3D Scene
    this.renderer.render(this.scene, this.camera);

    // 7. Render Crisp 2D HUD Overlay Pass (HP bars, shield bars, Sparky pips, banners)
    this._renderHudOverlay(engine, this.animT);
  }

  /* ------------------------------------------------------------------------
     All-50-Card Model Routing & Heroic Scale Factors
     ------------------------------------------------------------------------ */
  _heroScaleForCard(cardId, isBuilding) {
    if (isBuilding || BUILDING_IDS.has(cardId)) return 1.12;
    if (TINY_HERO_IDS.has(cardId)) return 1.35;
    return 1.28;
  }

  _buildRigForCard(cardId, team) {
    if (MELEE_SET.has(cardId)) {
      return buildMeleeRig(cardId, team);
    }
    if (EXTRA_MELEE_SET.has(cardId)) {
      return buildExtraMeleeRig(cardId, team);
    }
    if (RANGED_SET.has(cardId)) {
      return buildRangedRig(cardId, team);
    }
    if (EXTRA_RANGED_SET.has(cardId)) {
      return buildExtraRangedRig(cardId, team);
    }
    return buildMeleeRig('knight', team);
  }

  _buildSpellPropForCard(cardId, team) {
    if (EXTRA_SPELL_SET.has(cardId)) {
      return buildExtraSpellProp(cardId, team);
    }
    if (BASE_SPELL_SET.has(cardId)) {
      return buildSpellProp(cardId, team);
    }
    return buildSpellProp('fireball', team);
  }

  /* ------------------------------------------------------------------------
     3D Unit Rig Synchronization (Silky Interpolation + Status Visuals)
     ------------------------------------------------------------------------ */
  _syncUnits(engine, dt, animT) {
    if (!engine || !engine.units) {
      if (this.unitRigs.size > 0) this._clearUnits();
      return;
    }

    const units = engine.units;
    const activeIds = new Set();
    const lerpFactor = Math.min(1, dt * 18);

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;
      activeIds.add(u.id);

      const wx = toWX(u.x);
      const wy = toWY(u.z || 0);
      const wz = toWZ(u.y);
      const targetRotY = Math.PI * 0.5 - (typeof u.facing === 'number' ? u.facing : 0);

      let rec = this.unitRigs.get(u.id);
      let freshlySpawned = false;

      if (!rec) {
        freshlySpawned = true;
        const poolKey = `${u.cardId}:${u.team}`;
        const bucket = this.rigPool.get(poolKey);
        const heroScale = this._heroScaleForCard(u.cardId, u.isBuilding);

        if (bucket && bucket.length > 0) {
          rec = bucket.pop();
          rec.heroScale = heroScale;
          rec.renderX = wx;
          rec.renderY = wy;
          rec.renderZ = wz;
          rec.rotY = targetRotY;
          rec.hiddenBlend = u.hidden ? 1 : 0;
          rec.wrapper.position.set(wx, 0, wz);
          rec.scaleGroup.position.y = wy;
          rec.scaleGroup.rotation.y = targetRotY;
          rec.scaleGroup.scale.setScalar(heroScale);
          rec.rig.root.scale.setScalar(1);
          if (typeof rec.rig.setHitFlash === 'function') rec.rig.setHitFlash(false);
          rec.stunRing.visible = false;
          rec.rageRing.visible = false;
          rec.slowRing.visible = false;
          rec.frostPrism.visible = false;
          rec.groundRing.visible = true;
          if (rec.chargeRing) rec.chargeRing.visible = false;
          this.unitsGroup.add(rec.wrapper);
        } else {
          const rig = this._buildRigForCard(u.cardId, u.team);
          const wrapper = new THREE.Group();
          const scaleGroup = new THREE.Group();
          scaleGroup.add(rig.root);

          // Ground shadow blob + crisp team ring pinned to turf height
          const baseMarker = new THREE.Group();
          const rRad = Math.max(0.46, (u.radius || 0.5) * 1.24);

          const shadowBlob = new THREE.Mesh(this._unitGeo.shadowDisc, this._unitMat.shadowBlob);
          shadowBlob.scale.setScalar(rRad * 1.12);
          shadowBlob.position.y = 0.025;

          const ringMat = u.card && u.card.signature
            ? this._unitMat.ringSignature
            : u.team === 'player'
              ? this._unitMat.ringPlayer
              : this._unitMat.ringEnemy;
          const groundRing = new THREE.Mesh(this._unitGeo.teamRing, ringMat);
          groundRing.scale.setScalar(rRad * 1.06);
          groundRing.position.y = 0.036;
          baseMarker.add(shadowBlob, groundRing);

          // Optional golden charge / dash aura ring (Grand Chang, Prince, Dark Prince, Bandit)
          let chargeRing = null;
          if (
            CHARGE_AURA_IDS.has(u.cardId) ||
            (u.card && (u.card.chargeDist > 0 || u.card.dashMax > 0))
          ) {
            chargeRing = new THREE.Mesh(this._unitGeo.chargeRing, this._unitMat.chargeGold);
            chargeRing.scale.setScalar(rRad * 1.18);
            chargeRing.position.y = 0.048;
            chargeRing.visible = false;
            baseMarker.add(chargeRing);
          }

          // Pulsing magenta-purple Rage aura ring around unit feet
          const rageRing = new THREE.Mesh(this._unitGeo.rageRing, this._unitMat.rageAura);
          rageRing.scale.setScalar(rRad * 1.15);
          rageRing.position.y = 0.044;
          rageRing.visible = false;
          baseMarker.add(rageRing);

          // Crisp icy-blue Slow ring around unit feet
          const slowRing = new THREE.Mesh(this._unitGeo.slowRing, this._unitMat.slowFrost);
          slowRing.scale.setScalar(rRad * 1.1);
          slowRing.position.y = 0.041;
          slowRing.visible = false;
          baseMarker.add(slowRing);

          // Translucent crystalline light-blue Frost Prism encasing unit when frozen
          const frostPrism = new THREE.Mesh(this._unitGeo.frostPrism, this._unitMat.frostPrism);
          frostPrism.visible = false;

          // Stun halo ring hovering near head when stunned
          const stunRing = new THREE.Mesh(this._unitGeo.stunRing, this._unitMat.stunViolet);
          stunRing.visible = false;

          wrapper.add(baseMarker, scaleGroup, frostPrism, stunRing);
          wrapper.position.set(wx, 0, wz);
          scaleGroup.position.y = wy;
          scaleGroup.rotation.y = targetRotY;
          scaleGroup.scale.setScalar(heroScale);
          this.unitsGroup.add(wrapper);

          rec = {
            poolKey,
            wrapper,
            scaleGroup,
            baseMarker,
            groundRing,
            rig,
            chargeRing,
            rageRing,
            slowRing,
            frostPrism,
            stunRing,
            heroScale,
            rRad,
            renderX: wx,
            renderY: wy,
            renderZ: wz,
            rotY: targetRotY,
            hiddenBlend: u.hidden ? 1 : 0,
          };
        }
        this.unitRigs.set(u.id, rec);
      }

      // Silky-smooth position interpolation (eliminates 20Hz guest jitter & single-frame snaps!)
      if (!freshlySpawned) {
        const dx = wx - rec.renderX;
        const dz = wz - rec.renderZ;
        if (dx * dx + dz * dz > 20.25) {
          rec.renderX = wx;
          rec.renderY = wy;
          rec.renderZ = wz;
        } else {
          rec.renderX += dx * lerpFactor;
          rec.renderY += (wy - rec.renderY) * lerpFactor;
          rec.renderZ += dz * lerpFactor;
        }
      }

      rec.wrapper.position.set(rec.renderX, 0, rec.renderZ);
      rec.scaleGroup.position.y = rec.renderY;

      // Smooth yaw interpolation toward engine facing angle
      const dAng = shortestAngleDiff(rec.rotY, targetRotY);
      rec.rotY += dAng * Math.min(1, dt * 16);
      rec.scaleGroup.rotation.y = rec.rotY;

      // Crisp spawn pop-in scale layered cleanly onto heroic unit scale
      if (u.deployTimer > 0 && u.deployMax > 0) {
        const dp = 1 - u.deployTimer / u.deployMax;
        const pop = 0.72 + 0.28 * Math.min(1, dp * 1.8);
        rec.scaleGroup.scale.setScalar(rec.heroScale * pop);
      } else {
        rec.scaleGroup.scale.setScalar(rec.heroScale);
      }

      // Hidden Tesla smooth hide blend (used for stealth ring + smoothly sinking HUD bar)
      const targetHidden = u.hidden ? 1 : 0;
      rec.hiddenBlend += (targetHidden - rec.hiddenBlend) * Math.min(1, dt * 10);
      if (u.hidden !== undefined) {
        rec.groundRing.visible = rec.hiddenBlend < 0.7;
      }

      const scaledHeadH = (rec.rig.headHeight || 1.7) * rec.heroScale;
      const baseFootR = rec.rRad || Math.max(0.46, (u.radius || 0.5) * 1.24);

      // Charge / Dash golden aura ring
      if (rec.chargeRing) {
        const activeCharge = Boolean(u.charging || u.dashing);
        rec.chargeRing.visible = activeCharge;
        if (activeCharge) {
          const p = 1.06 + 0.14 * Math.sin(animT * 18);
          rec.chargeRing.scale.setScalar(baseFootR * 1.25 * p);
          rec.chargeRing.rotation.z = animT * 4.2;
        }
      }

      // Rage pulsing magenta-purple ring around unit feet
      const isRaged = (u.rageTimer || 0) > 0;
      rec.rageRing.visible = isRaged;
      if (isRaged) {
        const rp = 1.12 + 0.14 * Math.sin(animT * 14);
        rec.rageRing.scale.setScalar(baseFootR * rp);
        rec.rageRing.rotation.z = -animT * 3.4;
      }

      // Slow crisp icy-blue ring around unit feet
      const isSlowed = (u.slowTimer || 0) > 0;
      rec.slowRing.visible = isSlowed;
      if (isSlowed) {
        const sp = 1.06 + 0.08 * Math.sin(animT * 8);
        rec.slowRing.scale.setScalar(baseFootR * sp);
        rec.slowRing.rotation.z = animT * 1.4;
      }

      // Frozen translucent crystalline light-blue frost prism encasing the unit
      const isFrozen = (u.frozenTimer || 0) > 0;
      rec.frostPrism.visible = isFrozen;
      if (isFrozen) {
        const prismH = Math.max(1.2, scaledHeadH * 1.08);
        const prismR = Math.max(0.62, baseFootR * 1.18);
        rec.frostPrism.position.y = rec.renderY + prismH * 0.5;
        rec.frostPrism.scale.set(prismR, prismH, prismR);
        rec.frostPrism.rotation.y = Math.sin(animT * 2.4 + (u.id || 0)) * 0.08;
      }

      // Stun halo animation above scaled head height
      if ((u.stunTimer || 0) > 0) {
        rec.stunRing.visible = true;
        rec.stunRing.position.y = rec.renderY + scaledHeadH + 0.18;
        rec.stunRing.rotation.z = animT * 9;
        const s = 0.88 + 0.18 * Math.sin(animT * 24);
        rec.stunRing.scale.setScalar(s);
      } else {
        rec.stunRing.visible = false;
      }

      // Animate articulated skeletal rig & hit flash
      if (typeof rec.rig.animate === 'function') {
        rec.rig.animate(u, dt, animT);
      }
      if (typeof rec.rig.setHitFlash === 'function') {
        rec.rig.setHitFlash(u.hitFlash > 0);
      }
    }

    // Recycle dead units into pool for instant zero-lag reuse!
    for (const [id, rec] of this.unitRigs) {
      if (!activeIds.has(id)) {
        this.unitsGroup.remove(rec.wrapper);
        const bucket = this.rigPool.get(rec.poolKey) || [];
        if (bucket.length < 10) {
          bucket.push(rec);
          this.rigPool.set(rec.poolKey, bucket);
        } else {
          this._disposeRigObject(rec.rig.root);
        }
        this.unitRigs.delete(id);
      }
    }
  }

  _clearUnits() {
    for (const [, rec] of this.unitRigs) {
      this.unitsGroup.remove(rec.wrapper);
      const bucket = this.rigPool.get(rec.poolKey) || [];
      if (bucket.length < 10) {
        bucket.push(rec);
        this.rigPool.set(rec.poolKey, bucket);
      } else {
        this._disposeRigObject(rec.rig.root);
      }
    }
    this.unitRigs.clear();
  }

  _disposeRigObject(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child.isMesh) {
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (let i = 0; i < mats.length; i++) {
            if (mats[i] && typeof mats[i].dispose === 'function' && !mats[i].userData?.shared) {
              mats[i].dispose();
            }
          }
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Authentic Clash Royale Placement Preview (Clamped Legal Border +
     1x1 Tile Snap + The Log Rolling Lane + Spell Crosshair & Enemy Highlights)
     ------------------------------------------------------------------------ */
  _fallbackClampPlacement(engine, card, gx, gy, leftOpen, rightOpen) {
    const cGx = clamp(gx, 0.6, GRID_COLS - 0.6);
    if (card.type === 'spell') {
      return { gx: cGx, gy: clamp(gy, 0.6, GRID_ROWS - 0.6), valid: true };
    }
    const clampedGx = clamp(gx, 0.85, GRID_COLS - 0.85);
    const inLeft = clampedGx < 9.0;
    const pocketOpen = inLeft ? leftOpen : rightOpen;
    const minGy = pocketOpen ? 11.4 : card.flying ? 15.2 : 17.25;
    const clampedGy = clamp(gy, minGy, GRID_ROWS - 1.0);
    const valid =
      typeof engine.canPlaceCard === 'function'
        ? engine.canPlaceCard('player', card.id, clampedGx, clampedGy)
        : true;
    return { gx: clampedGx, gy: clampedGy, valid };
  }

  _hideSpellHighlights() {
    for (let i = 0; i < this.spellHighlightRings.length; i++) {
      this.spellHighlightRings[i].visible = false;
    }
  }

  _updateSpellHighlights(engine, card, targetGx, targetGy, animT, isRollingLog) {
    this._hideSpellHighlights();
    if (!engine) return;

    const isBuff = Boolean(card.isBuffZone || card.id === 'rage');
    const groundOnly = card.targets === 'ground' || isRollingLog;
    const r = card.spellRadius || 2.5;
    const halfW = isRollingLog ? Math.max(2.0, r) : r;
    const rollLen = card.rollDistance || 9.5;

    this.spellHighlightMat.color.setHex(isBuff ? 0xe879f9 : 0xff2e43);
    const targetPulse = 1.0 + 0.1 * Math.sin(animT * 14);
    let idx = 0;

    const checkPoint = (x, y, rad) => {
      if (isRollingLog) {
        return (
          Math.abs(x - targetGx) <= halfW + rad &&
          y <= targetGy + rad &&
          y >= targetGy - rollLen - rad
        );
      }
      const dx = x - targetGx;
      const dy = y - targetGy;
      const hitR = r + rad;
      return dx * dx + dy * dy <= hitR * hitR;
    };

    const units = engine.units || [];
    for (let i = 0; i < units.length && idx < this.spellHighlightRings.length; i++) {
      const u = units[i];
      if (!u.alive || u.hidden) continue;
      if (isBuff) {
        if (u.team !== 'player') continue;
      } else {
        if (u.team !== 'enemy') continue;
      }
      if (groundOnly && (u.flying || (u.card && u.card.flying))) continue;

      const rad = u.radius || 0.45;
      if (!checkPoint(u.x, u.y, rad)) continue;

      const rec = this.unitRigs.get(u.id);
      const wx = rec ? rec.renderX : toWX(u.x);
      const wz = rec ? rec.renderZ : toWZ(u.y);
      const ring = this.spellHighlightRings[idx++];
      ring.visible = true;
      ring.position.set(wx, 0.105, wz);
      ring.scale.setScalar(Math.max(0.58, rad * 1.45) * targetPulse);
    }

    if (!isBuff) {
      const towers = engine.towers || [];
      for (let i = 0; i < towers.length && idx < this.spellHighlightRings.length; i++) {
        const t = towers[i];
        if (!t.alive || t.team !== 'enemy') continue;
        const rad = t.radius || (t.kind === 'king' ? 1.8 : 1.35);
        if (!checkPoint(t.x, t.y, rad)) continue;

        const ring = this.spellHighlightRings[idx++];
        ring.visible = true;
        ring.position.set(toWX(t.x), 0.105, toWZ(t.y));
        ring.scale.setScalar((rad * 1.18) * targetPulse);
      }
    }
  }

  _updatePlacementOverlay(engine, preview, animT) {
    if (!engine || !preview || !preview.card) {
      this.previewGroup.visible = false;
      this._hideSpellHighlights();
      return;
    }

    this.previewGroup.visible = true;
    const card = preview.card;
    const isSpell = card.type === 'spell';
    const isRollingLog = isSpell && (card.id === 'the_log' || card.spellKind === 'rolling');
    const leftOpen = typeof engine.isPocketOpen === 'function' ? engine.isPocketOpen('player', 'left') : false;
    const rightOpen = typeof engine.isPocketOpen === 'function' ? engine.isPocketOpen('player', 'right') : false;

    // Detect whether territory restriction applies (always for troops/buildings; also for The Log if engine restricts it)
    let restrictTerritory = !isSpell;
    if (isRollingLog && typeof engine.canPlaceCard === 'function') {
      restrictTerritory = !engine.canPlaceCard('player', card.id, 9.0, 5.0);
    }

    // 1. Forbidden territory planes (crimson diagonal hatch over enemy territory)
    this.forbidDeep.visible = restrictTerritory;
    this.forbidLeftPocket.visible = restrictTerritory && !leftOpen;
    this.forbidRightPocket.visible = restrictTerritory && !rightOpen;
    this.forbidRiver.visible = restrictTerritory && !card.flying;

    // 2. Glowing cobalt deployment frontline boundary
    this.boundaryLine.visible = restrictTerritory;
    if (restrictTerritory) {
      const baseZ = card.flying ? -1.0 : 1.05;
      const pocketZ = -4.8; // gy = 11.2
      const posAttr = this.boundaryLine.geometry.getAttribute('position');
      const pts = [];

      if (leftOpen && rightOpen) {
        pts.push([-8.9, 0, pocketZ], [8.9, 0, pocketZ]);
      } else if (leftOpen) {
        pts.push([-8.9, 0, pocketZ], [0, 0, pocketZ], [0, 0, baseZ], [8.9, 0, baseZ]);
      } else if (rightOpen) {
        pts.push([-8.9, 0, baseZ], [0, 0, baseZ], [0, 0, pocketZ], [8.9, 0, pocketZ]);
      } else {
        pts.push([-8.9, 0, baseZ], [8.9, 0, baseZ]);
      }

      for (let i = 0; i < 8; i++) {
        const p = pts[Math.min(i, pts.length - 1)];
        posAttr.setXYZ(i, p[0], p[1], p[2]);
      }
      posAttr.needsUpdate = true;
      this.boundaryLine.material.opacity = 0.74 + 0.24 * Math.sin(animT * 7);
    }

    // 3. Live clamped cursor reticle
    if (!preview.hasCursor) {
      this.cursorGroup.visible = false;
      this._hideSpellHighlights();
      return;
    }

    this.cursorGroup.visible = true;
    const affordable = preview.affordable !== false;

    let targetGx = preview.gx;
    let targetGy = preview.gy;
    let valid = true;

    if (typeof engine.clampPlacement === 'function') {
      const clamped = engine.clampPlacement('player', card.id, preview.gx, preview.gy);
      if (clamped) {
        targetGx = clamped.gx;
        targetGy = clamped.gy;
        valid = clamped.valid !== false;
      }
    } else {
      const fb = this._fallbackClampPlacement(engine, card, preview.gx, preview.gy, leftOpen, rightOpen);
      targetGx = fb.gx;
      targetGy = fb.gy;
      valid = fb.valid;
    }

    const wx = toWX(targetGx);
    const wz = toWZ(targetGy);
    this.cursorGroup.position.set(wx, 0, wz);

    const pulse = 1 + 0.04 * Math.sin(animT * 10);

    if (isRollingLog) {
      // Crisp directional rolling lane rectangle (width 4.0 x length 9.5 straight up-lane!)
      this.cursorFill.visible = false;
      this.cursorRing.visible = false;
      this.cursorRange.visible = false;
      this.cursorMinRange.visible = false;
      this.tileSnapGroup.visible = false;
      this.cursorCrosshair.visible = false;
      for (let i = 0; i < this.cursorPips.length; i++) this.cursorPips[i].visible = false;

      this.logLaneGroup.visible = true;
      const laneW = Math.max(4.0, (card.spellRadius || 2.0) * 2.0);
      const laneL = card.rollDistance || 9.5;
      this.logLaneGroup.scale.set(laneW / 4.0, 1, laneL / 9.5);

      const laneCol = !affordable ? 0xf59e0b : 0xfbbf24;
      this.logLaneFillMat.color.setHex(laneCol);
      this.logLaneFillMat.opacity = 0.22 + 0.06 * Math.sin(animT * 9);
      this.logLaneBorderMat.color.setHex(!affordable ? 0xfcd34d : 0xfef08a);

      // Animate chevrons rolling forward (-Z up-lane)
      for (let i = 0; i < this.logChevrons.length; i++) {
        const phase = ((animT * 1.45 + i / this.logChevrons.length) % 1);
        this.logChevrons[i].position.z = -0.7 - phase * 8.1;
      }

      this._updateSpellHighlights(engine, card, targetGx, targetGy, animT, true);
    } else if (isSpell) {
      // Circular spell blast radius + crisp 3D crosshair + glowing target highlight rings
      this.logLaneGroup.visible = false;
      this.tileSnapGroup.visible = false;
      this.cursorRange.visible = false;
      this.cursorMinRange.visible = false;
      this.cursorFill.visible = true;
      this.cursorRing.visible = true;
      this.cursorCrosshair.visible = true;

      const r = card.spellRadius || 2.5;
      const colorHex = !affordable
        ? 0xf59e0b
        : card.id === 'fireball'
          ? 0xff7722
          : card.id === 'rocket'
            ? 0xef4444
            : card.id === 'ink_stamp'
              ? 0xc084fc
              : card.id === 'zap'
                ? 0x22d3ee
                : card.id === 'freeze'
                  ? 0x7dd3fc
                  : card.id === 'poison'
                    ? 0x4ade80
                    : card.id === 'rage'
                      ? 0xe879f9
                      : card.id === 'goblin_barrel'
                        ? 0xfbbf24
                        : 0x38bdf8;

      this.cursorFillMat.color.setHex(colorHex);
      this.cursorFillMat.opacity = 0.22 + 0.06 * Math.sin(animT * 8);
      this.cursorRingMat.color.setHex(colorHex);
      this.cursorRingMat.opacity = 0.96;
      this.crosshairMat.color.setHex(0xffffff);
      this.crosshairMat.opacity = 0.85 + 0.12 * Math.sin(animT * 10);

      this.cursorFill.scale.setScalar(r);
      this.cursorRing.scale.setScalar(r * pulse);

      const chScale = clamp(r * 0.42, 0.72, 1.35);
      this.cursorCrosshair.scale.setScalar(chScale);
      this.cursorCrosshair.rotation.y = Math.sin(animT * 2.5) * 0.08;

      // Show 3 landing pips for Goblin Barrel
      if (card.id === 'goblin_barrel') {
        const offs = formationOffsets(3, 0.35);
        for (let i = 0; i < this.cursorPips.length; i++) {
          const pip = this.cursorPips[i];
          if (i < offs.length) {
            pip.visible = true;
            pip.position.set(offs[i][0], 0.12, -offs[i][1]);
          } else {
            pip.visible = false;
          }
        }
      } else {
        for (let i = 0; i < this.cursorPips.length; i++) this.cursorPips[i].visible = false;
      }

      this._updateSpellHighlights(engine, card, targetGx, targetGy, animT, false);
    } else {
      // Troop / Building placement: clamped legal tile + crisp glowing 1x1 tile-snap square + formation circles + range ring
      this.logLaneGroup.visible = false;
      this.cursorCrosshair.visible = false;
      this.cursorFill.visible = true;
      this.cursorRing.visible = true;
      this.tileSnapGroup.visible = true;
      this._hideSpellHighlights();

      const colorHex = !valid ? 0xef4444 : !affordable ? 0xf59e0b : card.signature ? 0xf5c542 : 0x38bdf8;
      this.cursorFillMat.color.setHex(colorHex);
      this.cursorFillMat.opacity = valid ? 0.22 : 0.34;
      this.cursorRingMat.color.setHex(colorHex);
      this.cursorRingMat.opacity = 0.95;

      this.tileSnapFillMat.color.setHex(colorHex);
      this.tileSnapFillMat.opacity = (valid ? 0.26 : 0.36) + 0.07 * Math.sin(animT * 10);
      this.tileSnapBorderMat.color.setHex(!valid ? 0xfca5a5 : card.signature ? 0xfef08a : 0xe0f2fe);
      this.tileSnapGroup.scale.setScalar(0.98 + 0.03 * Math.sin(animT * 10));

      const baseR = Math.max(0.75, (card.radius || 0.5) * 1.48);
      this.cursorFill.scale.setScalar(baseR);
      this.cursorRing.scale.setScalar(baseR * pulse);

      // Show attack range ring for buildings & long-range units
      const showRange = valid && (card.type === 'building' || (card.range && card.range >= 3.5));
      this.cursorRange.visible = showRange;
      if (showRange) {
        this.cursorRange.scale.setScalar(card.range);
        this.cursorRangeMat.color.setHex(card.signature ? 0xfde047 : 0x93c5fd);
      }

      // Show Mortar inner blind-spot ring when card.minRange > 0
      const showMinRange = showRange && card.minRange && card.minRange > 0;
      this.cursorMinRange.visible = Boolean(showMinRange);
      if (showMinRange) {
        this.cursorMinRange.scale.setScalar(card.minRange);
      }

      // Formation dots for single or multi-unit spawns
      const offs = formationOffsets(card.count || 1, card.radius || 0.4);
      for (let i = 0; i < this.cursorPips.length; i++) {
        const pip = this.cursorPips[i];
        if (i < offs.length) {
          pip.visible = true;
          pip.position.set(offs[i][0], 0.12, -offs[i][1]);
        } else {
          pip.visible = false;
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
     Crisp 2D HUD Overlay Pass (Projected HP Bars, Shield Bars, Sparky Pips,
     Hidden Tesla Fade, Deploy Arcs, Banners)
     ------------------------------------------------------------------------ */
  _projectToScreen(wx, wy, wz) {
    _projVec.set(wx, wy, wz).project(this.camera);
    if (_projVec.z < -1 || _projVec.z > 1) return null;
    return {
      x: (_projVec.x * 0.5 + 0.5) * this.cssW,
      y: (-_projVec.y * 0.5 + 0.5) * this.cssH,
    };
  }

  _drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  _drawTinyShieldIcon(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.85, cy - r * 0.45);
    ctx.lineTo(cx + r * 0.72, cy + r * 0.35);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.72, cy + r * 0.35);
    ctx.lineTo(cx - r * 0.85, cy - r * 0.45);
    ctx.closePath();
    ctx.fillStyle = '#7dd3fc';
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = '#082f49';
    ctx.stroke();
  }

  _renderHudOverlay(engine, animT) {
    if (!this.hudCanvas || !this.hudCtx) return;
    const ctx = this.hudCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    if (!engine) return;
    if (engine.paused && engine.time === 0) return;

    // 1. Tower HP Bars
    const towers = engine.towers || [];
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      if (!t.alive) continue;

      let wx = toWX(t.x);
      let wz = toWZ(t.y);
      let wy = t.kind === 'king' ? 4.85 : 3.95;
      if (this.world && typeof this.world.getTowerTopWorldPos === 'function') {
        const top = this.world.getTowerTopWorldPos(t);
        if (top) {
          wx = top.x;
          wy = top.y + (t.kind === 'king' ? 0.52 : 0.45);
          wz = top.z;
        }
      }

      const pt = this._projectToScreen(wx, wy, wz);
      if (!pt) continue;

      const isKing = t.kind === 'king';
      const isPlayer = t.team === 'player';
      const ratio = clamp(t.hp / Math.max(1, t.maxHp), 0, 1);

      // Sleeping undamaged King shows a compact royal dormant crest pill
      if (isKing && !t.awake && ratio >= 0.999) {
        this._drawSleepingKingBadge(ctx, pt.x, pt.y, isPlayer, Math.ceil(t.hp));
        continue;
      }

      const bw = isKing ? 64 : 52;
      const bh = isKing ? 10 : 8;
      const bx = Math.round(pt.x - bw * 0.5);
      const by = Math.round(pt.y - bh * 0.5);

      ctx.save();
      this._drawRoundedRect(ctx, bx - 2, by - 2, bw + 4, bh + 4, 5);
      ctx.fillStyle = 'rgba(10, 14, 26, 0.86)';
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle =
        t.hitFlash > 0
          ? '#ffffff'
          : (t.frozenTimer || 0) > 0
            ? '#7dd3fc'
            : (t.rageTimer || 0) > 0
              ? '#e879f9'
              : isKing
                ? '#f5c542'
                : 'rgba(255,255,255,0.28)';
      ctx.stroke();

      if (ratio > 0) {
        const fw = Math.max(2, bw * ratio);
        const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
        if (isPlayer) {
          grad.addColorStop(0, '#60a5fa');
          grad.addColorStop(1, '#1d4ed8');
        } else {
          grad.addColorStop(0, '#f87171');
          grad.addColorStop(1, '#b91c1c');
        }
        this._drawRoundedRect(ctx, bx, by, fw, bh, 3);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(bx + 1, by + 1, Math.max(0, fw - 2), bh * 0.35);
      }

      ctx.font = `700 ${isKing ? 10.5 : 9.5}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8, 12, 22, 0.92)';
      const hpText = String(Math.ceil(t.hp));
      ctx.strokeText(hpText, pt.x, by - 3);
      ctx.fillStyle = (t.frozenTimer || 0) > 0 ? '#bae6fd' : isKing ? '#fef08a' : '#f8fafc';
      ctx.fillText(hpText, pt.x, by - 3);

      // Status badges on tower (frozen / stunned)
      if ((t.frozenTimer || 0) > 0) {
        ctx.fillStyle = '#bae6fd';
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.fillText('❄', pt.x + bw * 0.5 + 9, by + bh + 1);
      } else if ((t.stunTimer || 0) > 0) {
        ctx.fillStyle = '#e9d5ff';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.fillText('⚡', pt.x + bw * 0.5 + 8, by + bh);
      }
      ctx.restore();
    }

    // 2. Unit HP Bars, Shield Bars, Sparky Charge Pips, Deploy Arcs & Status Badges
    const units = engine.units || [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;

      const rec = this.unitRigs.get(u.id);
      const hiddenAlpha = rec ? clamp(1 - rec.hiddenBlend, 0, 1) : u.hidden ? 0 : 1;
      if (hiddenAlpha <= 0.04) continue;

      const heroScale = rec ? rec.heroScale : this._heroScaleForCard(u.cardId, u.isBuilding);
      const headH = (rec && rec.rig && rec.rig.headHeight ? rec.rig.headHeight : 1.75) * heroScale;
      const wx = rec ? rec.renderX : toWX(u.x);
      const wy = (rec ? rec.renderY : toWY(u.z || 0)) + headH + 0.42;
      const wz = rec ? rec.renderZ : toWZ(u.y);
      const pt = this._projectToScreen(wx, wy, wz);
      if (!pt) continue;

      const isPlayer = u.team === 'player';
      const ratio = clamp(u.hp / Math.max(1, u.maxHp), 0, 1);

      // Deploy countdown circular arc
      if (u.deployTimer > 0 && u.deployMax > 0) {
        const prog = clamp(1 - u.deployTimer / u.deployMax, 0, 1);
        const r = 10;
        ctx.save();
        ctx.globalAlpha = hiddenAlpha;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(10, 14, 26, 0.72)';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
        ctx.strokeStyle = u.card && u.card.signature ? '#f5c542' : isPlayer ? '#60a5fa' : '#f87171';
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 8px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(u.deployTimer.toFixed(1), pt.x, pt.y + 0.5);
        ctx.restore();
        continue;
      }

      const hasShield = (u.maxShield || 0) > 0 && (u.shield || 0) > 0;
      const isSparky = u.cardId === 'sparky' || Boolean(u.card && u.card.isSparky);
      const showBar =
        ratio < 0.999 ||
        hasShield ||
        isSparky ||
        u.isBuilding ||
        (u.card && u.card.signature) ||
        u.maxHp >= 1200;

      // Smoothly sink Hidden Tesla HUD bar as it submerges
      const sinkOffset = (1 - hiddenAlpha) * 10;
      let topBadgeY = pt.y - 7 + sinkOffset;

      if (showBar) {
        const bw = u.maxHp >= 1400 ? 44 : u.isBuilding || isSparky ? 38 : u.maxHp <= 140 ? 24 : 32;
        const bh = u.maxHp >= 1400 ? 6 : 5;
        const bx = Math.round(pt.x - bw * 0.5);
        const by = Math.round(pt.y - bh * 0.5 + sinkOffset);

        ctx.save();
        ctx.globalAlpha = hiddenAlpha;

        // Main HP Bar plate
        this._drawRoundedRect(ctx, bx - 1.5, by - 1.5, bw + 3, bh + 3, 3);
        ctx.fillStyle = 'rgba(8, 12, 22, 0.86)';
        ctx.fill();
        if (u.hitFlash > 0 || (u.frozenTimer || 0) > 0 || (u.card && u.card.signature)) {
          ctx.lineWidth = 1;
          ctx.strokeStyle =
            u.hitFlash > 0
              ? '#ffffff'
              : (u.frozenTimer || 0) > 0
                ? '#7dd3fc'
                : 'rgba(245, 197, 66, 0.85)';
          ctx.stroke();
        }

        if (ratio > 0) {
          this._drawRoundedRect(ctx, bx, by, Math.max(1.5, bw * ratio), bh, 2);
          ctx.fillStyle = isPlayer ? '#3b82f6' : '#ef4444';
          ctx.fill();
        }

        topBadgeY = by - 5;

        // Metallic Sky-Cyan Shield HP Bar right above HP bar with tiny shield pip
        if (hasShield) {
          const sRatio = clamp(u.shield / Math.max(1, u.maxShield), 0, 1);
          const sbh = 4.5;
          const sby = by - sbh - 3;

          this._drawRoundedRect(ctx, bx - 1.5, sby - 1.2, bw + 3, sbh + 2.4, 2.5);
          ctx.fillStyle = 'rgba(8, 16, 30, 0.9)';
          ctx.fill();
          ctx.lineWidth = 0.9;
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
          ctx.stroke();

          if (sRatio > 0) {
            const sGrad = ctx.createLinearGradient(bx, sby, bx, sby + sbh);
            sGrad.addColorStop(0, '#e0f2fe');
            sGrad.addColorStop(0.45, '#38bdf8');
            sGrad.addColorStop(1, '#0284c7');
            this._drawRoundedRect(ctx, bx, sby, Math.max(2, bw * sRatio), sbh, 1.8);
            ctx.fillStyle = sGrad;
            ctx.fill();
          }

          // Tiny crisp metallic shield pip on left edge
          this._drawTinyShieldIcon(ctx, bx - 4.5, sby + sbh * 0.5, 4.2);
          topBadgeY = sby - 5;
        }

        // Sparky 3-bar glowing cyan charge indicator (0% - 100%)
        if (isSparky) {
          const rawCharge = typeof u.sparkyCharge === 'number' ? u.sparkyCharge : 0;
          const charge = clamp(rawCharge > 1.05 ? rawCharge / 4.0 : rawCharge, 0, 1);
          const gap = 2;
          const segW = (bw - gap * 2) / 3;
          const segH = 3.8;
          const segY = by - segH - 3.5;
          const fullReady = charge >= 0.99;

          for (let p = 0; p < 3; p++) {
            const sx = bx + p * (segW + gap);
            const segFill = clamp(charge * 3 - p, 0, 1);

            ctx.fillStyle = 'rgba(6, 16, 28, 0.9)';
            ctx.fillRect(sx - 0.8, segY - 0.8, segW + 1.6, segH + 1.6);

            if (segFill > 0) {
              if (fullReady) {
                const pulseGlow = 0.72 + 0.28 * Math.sin(animT * 18);
                ctx.fillStyle = pulseGlow > 0.85 ? '#f0f9ff' : '#22d3ee';
              } else {
                ctx.fillStyle = segFill >= 0.99 ? '#38bdf8' : '#06b6d4';
              }
              ctx.fillRect(sx, segY, segW * segFill, segH);
            } else {
              ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
              ctx.fillRect(sx, segY, segW, segH);
            }
          }
          topBadgeY = segY - 5;
        }

        // Building lifetime bar underneath HP
        if (u.isBuilding && u.maxLifetime > 0) {
          const lifeRatio = clamp(u.lifetime / u.maxLifetime, 0, 1);
          ctx.fillStyle = 'rgba(8, 12, 22, 0.78)';
          ctx.fillRect(bx, by + bh + 2, bw, 2.5);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(bx, by + bh + 2, bw * lifeRatio, 2.5);
        }

        // Inferno Spire thermal tier pips
        if (u.card && u.card.attackType === 'beam' && u.beamTargetId) {
          const tier = u.beamTier || 0;
          for (let p = 0; p < 3; p++) {
            ctx.beginPath();
            ctx.arc(pt.x - 7 + p * 7, by - 6, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = p <= tier ? (tier === 2 ? '#fef08a' : '#fb923c') : 'rgba(255,255,255,0.22)';
            ctx.fill();
          }
          topBadgeY = by - 12;
        }

        ctx.restore();
      }

      // Charge / Dash indicator (Grand Chang, Prince, Dark Prince, Bandit)
      if (u.charging || u.dashing) {
        const bob = Math.sin(animT * 14) * 2;
        const label = u.dashing ? '⚡ DASH' : '★ 2× CHARGE';
        ctx.save();
        ctx.globalAlpha = hiddenAlpha;
        ctx.font = '800 9.5px "JetBrains Mono", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 10, 4, 0.9)';
        ctx.strokeText(label, pt.x, topBadgeY + bob);
        ctx.fillStyle = u.dashing ? '#c084fc' : '#fde047';
        ctx.fillText(label, pt.x, topBadgeY + bob);
        ctx.restore();
      }

      // Frozen / Stun status badge
      if ((u.frozenTimer || 0) > 0) {
        ctx.save();
        ctx.globalAlpha = hiddenAlpha;
        ctx.font = '800 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#bae6fd';
        ctx.fillText('❄', pt.x, topBadgeY - 1);
        ctx.restore();
      } else if ((u.stunTimer || 0) > 0) {
        ctx.save();
        ctx.globalAlpha = hiddenAlpha;
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#e9d5ff';
        ctx.fillText('⚡', pt.x, topBadgeY - 1);
        ctx.restore();
      }
    }

    // 3. Centered Royal Event Banners (2× ELIXIR, SUDDEN DEATH, TOWER CAPTURED...)
    const banners = engine.banners || [];
    if (banners.length > 0) {
      const b = banners[banners.length - 1];
      this._drawEventBanner(ctx, b);
    }
  }

  _drawSleepingKingBadge(ctx, cx, cy, isPlayer, hpNum) {
    ctx.save();
    const w = 48;
    const h = 15;
    this._drawRoundedRect(ctx, cx - w * 0.5, cy - h * 0.5, w, h, 7);
    ctx.fillStyle = 'rgba(11, 16, 32, 0.78)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = isPlayer ? 'rgba(96, 165, 250, 0.7)' : 'rgba(248, 113, 113, 0.7)';
    ctx.stroke();

    ctx.font = '700 9px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`♛ ${hpNum}`, cx, cy + 0.5);
    ctx.restore();
  }

  _drawEventBanner(ctx, b) {
    const t = clamp(b.age / Math.max(0.1, b.dur), 0, 1);
    const enter = Math.min(1, t / 0.14);
    const exit = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
    const alpha = clamp(enter * exit, 0, 1);
    if (alpha <= 0.01) return;

    const scale = 0.84 + 0.16 * (1 - Math.pow(1 - enter, 3));
    const cx = this.cssW * 0.5;
    const cy = this.cssH * 0.34;
    const accent =
      b.tone === 'danger' ? '#ef4444' : b.tone === 'accent' ? '#f5c542' : '#60a5fa';

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    const bw = Math.min(this.cssW - 36, 268);
    const bh = b.subtext ? 54 : 40;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    this._drawRoundedRect(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 12);
    const bgGrad = ctx.createLinearGradient(0, -bh * 0.5, 0, bh * 0.5);
    bgGrad.addColorStop(0, 'rgba(22, 30, 54, 0.95)');
    bgGrad.addColorStop(1, 'rgba(10, 14, 28, 0.96)');
    ctx.fillStyle = bgGrad;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.fillRect(-bw * 0.38, -bh * 0.5 + 3, bw * 0.76, 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 17px "Space Grotesk", system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.text || '', 0, b.subtext ? -7 : 1);

    if (b.subtext) {
      ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = accent;
      ctx.fillText(b.subtext, 0, 13);
    }

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     Fast Non-Blocking 3D Card Portrait Studio (All 50 Cards, Lazy 4-Card Batches)
     ------------------------------------------------------------------------ */
  getPortraitCache() {
    return this._portraitCache;
  }

  _portraitMoodFor(id) {
    if (id === 'grand_chang' || id === 'chang_cannon') {
      return ['#4a3412', '#1d1828', '#0a0d18', true];
    }
    if (
      id === 'ink_stamp' ||
      id === 'witch' ||
      id === 'pekka' ||
      id === 'dark_prince' ||
      id === 'bandit' ||
      id === 'mega_knight' ||
      id === 'rage'
    ) {
      return ['#4c1d95', '#1c1433', '#0a0c18', id === 'ink_stamp'];
    }
    if (
      id === 'fireball' ||
      id === 'inferno' ||
      id === 'drake' ||
      id === 'lava_hound' ||
      id === 'lava_pup' ||
      id === 'fire_spirits' ||
      id === 'rocket' ||
      id === 'balloon'
    ) {
      return ['#6b2410', '#24141d', '#0b0c16', false];
    }
    if (id === 'ice_wizard' || id === 'ice_spirit' || id === 'freeze') {
      return ['#0e4a6b', '#102238', '#070d1a', false];
    }
    if (id === 'zap' || id === 'electro_wizard' || id === 'sparky' || id === 'tesla') {
      return ['#0d4a5e', '#0e1e36', '#070c18', false];
    }
    if (
      id === 'poison' ||
      id === 'goblin_gang' ||
      id === 'goblin_barrel' ||
      id === 'magic_archer' ||
      id === 'the_log'
    ) {
      return ['#144d32', '#102620', '#070f0e', false];
    }
    if (
      id === 'skeletons' ||
      id === 'automaton' ||
      id === 'golem' ||
      id === 'golemite' ||
      id === 'giant_skeleton' ||
      id === 'guards' ||
      id === 'tombstone' ||
      id === 'bowler' ||
      id === 'mortar' ||
      id === 'mega_minion'
    ) {
      return ['#1d354d', '#131d2e', '#080c16', false];
    }
    if (id === 'wizard') {
      return ['#2e2464', '#161733', '#090d1a', false];
    }
    return ['#1f3a6e', '#131e38', '#090e1c', false];
  }

  _ensureStudio() {
    if (this._studio) return this._studio;

    const captureSize = 160;
    const outputSize = 144;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outputSize;
    outCanvas.height = outputSize;
    const outCtx = outCanvas.getContext('2d');
    outCtx.imageSmoothingEnabled = true;

    const studioScene = new THREE.Scene();
    if (this.scene.environment) {
      studioScene.environment = this.scene.environment;
    }

    const hemi = new THREE.HemisphereLight(0xcbe0ff, 0x2a1f36, 1.08);
    const key = new THREE.DirectionalLight(0xfff1d6, 2.75);
    key.position.set(4.5, 6.2, 6.5);
    const fill = new THREE.DirectionalLight(0x7cb8ff, 1.25);
    fill.position.set(-5.0, 3.0, 4.0);
    const rim = new THREE.DirectionalLight(0xffd97d, 2.4);
    rim.position.set(-3.2, 5.2, -5.5);
    studioScene.add(hemi, key, fill, rim);

    const studioCam = new THREE.PerspectiveCamera(32, 1, 0.1, 60);

    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.22,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.18, 24), pedestalMat);
    pedestal.position.y = -0.09;
    studioScene.add(pedestal);

    const subjectHolder = new THREE.Group();
    studioScene.add(subjectHolder);

    const backdropCache = new Map();
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    this._studio = {
      captureSize,
      outputSize,
      outCanvas,
      outCtx,
      studioScene,
      studioCam,
      pedestal,
      subjectHolder,
      backdropCache,
      box,
      size,
      center,
    };
    return this._studio;
  }

  _getStudioBackdrop(cardId) {
    const studio = this._ensureStudio();
    const [c1, c2, c3, sig] = this._portraitMoodFor(cardId);
    const k = `${c1}|${c2}|${c3}|${sig}`;
    if (!studio.backdropCache.has(k)) {
      studio.backdropCache.set(k, createStudioBackdropTexture(c1, c2, c3, sig));
    }
    return studio.backdropCache.get(k);
  }

  _renderSinglePortraitIntoStudio(cardId) {
    const studio = this._ensureStudio();
    const {
      captureSize,
      outputSize,
      outCanvas,
      outCtx,
      studioScene,
      studioCam,
      pedestal,
      subjectHolder,
      box,
      size,
      center,
    } = studio;

    const sampleU = {
      walkPhase: 0.45,
      moveBlend: 0.35,
      swingAnim: 0,
      recoil: 0,
      charging: false,
      dashing: false,
      leaping: false,
      jumping: false,
      jumpProgress: 0,
      wheelRot: 0.4,
      wingPhase: 0.85,
      beamTier: 2,
      deployTimer: 0,
      spawnSquash: 0,
      shield: 200,
      maxShield: 200,
      sparkyCharge: 0.85,
      hidden: false,
      frozenTimer: 0,
      stunTimer: 0,
      id: 1,
    };

    try {
      while (subjectHolder.children.length > 0) {
        const ch = subjectHolder.children[0];
        subjectHolder.remove(ch);
        this._disposeRigObject(ch);
      }

      studioScene.background = this._getStudioBackdrop(cardId);
      const isSpell = ALL_SPELL_SET.has(cardId);
      const isAir = AIR_PORTRAIT_IDS.has(cardId);
      pedestal.visible = !isSpell && !isAir;

      if (isSpell) {
        const prop = this._buildSpellPropForCard(cardId, 'player');
        if (prop && prop.root) {
          prop.root.rotation.y = 0.38;
          subjectHolder.add(prop.root);
        }
      } else if (cardId === 'archers') {
        const r1 = this._buildRigForCard('archers', 'player');
        const r2 = this._buildRigForCard('archers', 'player');
        r1.root.position.set(-0.42, 0, 0.16);
        r1.root.rotation.y = 0.25;
        r2.root.position.set(0.46, 0, -0.18);
        r2.root.rotation.y = 0.55;
        if (r1.animate) r1.animate(sampleU, 0.016, 1.2);
        if (r2.animate) r2.animate(sampleU, 0.016, 2.0);
        subjectHolder.add(r1.root, r2.root);
      } else if (cardId === 'skeletons') {
        const coords = [[0, 0, 0.28, 0.28], [-0.52, 0, -0.22, 0.52], [0.52, 0, -0.18, 0.05]];
        for (let k = 0; k < coords.length; k++) {
          const sk = this._buildRigForCard('skeletons', 'player');
          sk.root.position.set(coords[k][0], coords[k][1], coords[k][2]);
          sk.root.rotation.y = coords[k][3];
          if (sk.animate) sk.animate({ ...sampleU, walkPhase: k * 1.1 }, 0.016, 1.0 + k);
          subjectHolder.add(sk.root);
        }
      } else if (cardId === 'minions') {
        const coords = [[0, 0.25, 0.25, 0.32], [-0.62, 0.52, -0.24, 0.5], [0.62, 0.45, -0.2, 0.15]];
        for (let k = 0; k < coords.length; k++) {
          const mn = this._buildRigForCard('minions', 'player');
          mn.root.position.set(coords[k][0], coords[k][1], coords[k][2]);
          mn.root.rotation.y = coords[k][3];
          if (mn.animate) mn.animate({ ...sampleU, wingPhase: 0.6 + k * 0.9 }, 0.016, 1.2 + k);
          subjectHolder.add(mn.root);
        }
      } else if (cardId === 'barbarians') {
        const b1 = this._buildRigForCard('barbarians', 'player');
        const b2 = this._buildRigForCard('barbarians', 'player');
        b1.root.position.set(-0.48, 0, 0.16);
        b1.root.rotation.y = 0.22;
        b2.root.position.set(0.5, 0, -0.18);
        b2.root.rotation.y = 0.54;
        if (b1.animate) b1.animate(sampleU, 0.016, 1.1);
        if (b2.animate) b2.animate({ ...sampleU, walkPhase: 1.5 }, 0.016, 1.9);
        subjectHolder.add(b1.root, b2.root);
      } else if (cardId === 'guards') {
        const coords = [[0, 0, 0.32, 0.25], [-0.58, 0, -0.22, 0.52], [0.58, 0, -0.2, 0.06]];
        for (let k = 0; k < coords.length; k++) {
          const gd = this._buildRigForCard('guards', 'player');
          gd.root.position.set(coords[k][0], coords[k][1], coords[k][2]);
          gd.root.rotation.y = coords[k][3];
          if (gd.animate) gd.animate({ ...sampleU, walkPhase: k * 0.9 }, 0.016, 1.0 + k);
          subjectHolder.add(gd.root);
        }
      } else if (cardId === 'goblin_gang') {
        const coords = [[0, 0, 0.3, 0.28], [-0.52, 0, -0.2, 0.55], [0.52, 0, -0.16, 0.04]];
        for (let k = 0; k < coords.length; k++) {
          const gb = this._buildRigForCard('goblin_gang', 'player');
          gb.root.position.set(coords[k][0], coords[k][1], coords[k][2]);
          gb.root.rotation.y = coords[k][3];
          if (gb.animate) gb.animate({ ...sampleU, walkPhase: k * 1.2 }, 0.016, 1.1 + k);
          subjectHolder.add(gb.root);
        }
      } else if (cardId === 'fire_spirits') {
        const f1 = this._buildRigForCard('fire_spirits', 'player');
        const f2 = this._buildRigForCard('fire_spirits', 'player');
        f1.root.position.set(-0.36, 0.04, 0.14);
        f1.root.rotation.y = 0.24;
        f2.root.position.set(0.38, 0.18, -0.14);
        f2.root.rotation.y = 0.52;
        if (f1.animate) f1.animate(sampleU, 0.016, 0.9);
        if (f2.animate) f2.animate({ ...sampleU, walkPhase: 1.8 }, 0.016, 1.7);
        subjectHolder.add(f1.root, f2.root);
      } else {
        const rig = this._buildRigForCard(cardId, 'player');
        rig.root.rotation.y =
          cardId === 'chang_cannon' ||
          cardId === 'cannon' ||
          cardId === 'mortar' ||
          cardId === 'xbow' ||
          cardId === 'sparky'
            ? 0.58
            : 0.38;
        if (rig.animate) {
          rig.animate(sampleU, 0.016, 1.6);
        }
        subjectHolder.add(rig.root);
      }

      // Auto-frame hero cleanly via bounding box
      subjectHolder.updateMatrixWorld(true);
      box.setFromObject(subjectHolder);
      if (box.isEmpty()) {
        box.set(new THREE.Vector3(-0.8, 0, -0.8), new THREE.Vector3(0.8, 1.8, 0.8));
      }
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y * 1.04, size.z * 0.72, 0.9);
      const halfFovRad = (studioCam.fov * Math.PI) / 360;
      const dist = (maxDim * 0.62) / Math.tan(halfFovRad) + size.z * 0.35;

      const targetY = center.y + size.y * 0.04;
      studioCam.position.set(center.x + dist * 0.08, targetY + dist * 0.22, center.z + dist);
      studioCam.lookAt(center.x, targetY, center.z);
      studioCam.updateMatrixWorld(true);

      this.renderer.render(studioScene, studioCam);

      outCtx.clearRect(0, 0, outputSize, outputSize);
      outCtx.drawImage(this.webglCanvas, 0, 0, captureSize, captureSize, 0, 0, outputSize, outputSize);

      // Subtle studio vignette for collectible card polish
      const vig = outCtx.createRadialGradient(
        outputSize * 0.5,
        outputSize * 0.46,
        outputSize * 0.34,
        outputSize * 0.5,
        outputSize * 0.5,
        outputSize * 0.72
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(4, 7, 16, 0.42)');
      outCtx.fillStyle = vig;
      outCtx.fillRect(0, 0, outputSize, outputSize);

      this._portraitCache[cardId] = outCanvas.toDataURL('image/png');
    } catch (err) {
      console.warn(`[ArenaRenderer3D] Portrait render failed for ${cardId}:`, err);
    } finally {
      while (subjectHolder.children.length > 0) {
        const ch = subjectHolder.children[0];
        subjectHolder.remove(ch);
        this._disposeRigObject(ch);
      }
    }
  }

  _renderPortraitBatchSync(cardIds) {
    const todo = [];
    for (let i = 0; i < cardIds.length; i++) {
      const id = cardIds[i];
      if (id && !this._portraitCache[id]) {
        todo.push(id);
      }
    }
    if (todo.length === 0) return false;

    const studio = this._ensureStudio();

    // Save current WebGL renderer state cleanly
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevExposure = this.renderer.toneMappingExposure;
    const prevShadow = this.renderer.shadowMap.enabled;

    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(studio.captureSize, studio.captureSize, false);
    this.renderer.toneMappingExposure = 1.18;

    for (let i = 0; i < todo.length; i++) {
      this._renderSinglePortraitIntoStudio(todo[i]);
    }

    // Restore main WebGL viewport & immediately repaint arena scene (zero flash!)
    this.renderer.shadowMap.enabled = prevShadow;
    this.renderer.toneMappingExposure = prevExposure;
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.setSize(prevSize.x || this.cssW, prevSize.y || this.cssH, false);
    this.renderer.render(this.scene, this.camera);

    return true;
  }

  _notifyPortraitListeners() {
    for (const cb of this._portraitListeners) {
      try {
        cb(this._portraitCache);
      } catch (err) {
        console.warn('[ArenaRenderer3D] Portrait listener error:', err);
      }
    }
  }

  _schedulePortraitPump() {
    if (this._portraitRafId !== null || this._portraitQueue.length === 0) return;

    const scheduleFrame =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 16);

    const step = () => {
      this._portraitRafId = null;
      if (this._portraitQueue.length === 0) {
        this._portraitListeners.clear();
        return;
      }

      // Render a tiny 4-card slice per animation frame -> zero UI freeze!
      const batch = [];
      while (batch.length < 4 && this._portraitQueue.length > 0) {
        const nextId = this._portraitQueue.shift();
        this._portraitQueuedSet.delete(nextId);
        if (nextId && !this._portraitCache[nextId]) {
          batch.push(nextId);
        }
      }

      if (batch.length > 0) {
        this._renderPortraitBatchSync(batch);
        this._notifyPortraitListeners();
      }

      if (this._portraitQueue.length > 0) {
        this._schedulePortraitPump();
      } else {
        this._portraitListeners.clear();
      }
    };

    this._portraitRafId = scheduleFrame(step);
  }

  /**
   * Synchronously renders priorityIds (e.g. active 8-card deck on boot in <100ms)
   * and returns the internal portrait cache map immediately.
   */
  renderCardPortraits(priorityIds, onBatchReady) {
    const hasExplicitPriority = Array.isArray(priorityIds) && priorityIds.length > 0;
    const immediateIds = hasExplicitPriority ? priorityIds : DEFAULT_PRIORITY_IDS;

    this._renderPortraitBatchSync(immediateIds);

    if (typeof onBatchReady === 'function') {
      try {
        onBatchReady(this._portraitCache);
      } catch (err) {
        console.warn('[ArenaRenderer3D] onBatchReady callback error:', err);
      }
    }

    // If called with no explicit priority list, lazily stream the rest of the 50-card roster
    if (!hasExplicitPriority) {
      this.ensurePortraits(ALL_CARD_IDS, onBatchReady);
    }

    return this._portraitCache;
  }

  /**
   * Lazily renders any uncached card portraits in tiny 4-card animation-frame batches
   * (zero UI freeze when opening Deck Builder or Draft Mode) and calls onUpdate(cache) per batch.
   */
  ensurePortraits(cardIds, onUpdate) {
    const list = Array.isArray(cardIds) && cardIds.length > 0 ? cardIds : ALL_CARD_IDS;
    let added = 0;

    for (let i = 0; i < list.length; i++) {
      const id = list[i];
      if (!id || this._portraitCache[id] || this._portraitQueuedSet.has(id)) continue;
      this._portraitQueuedSet.add(id);
      this._portraitQueue.push(id);
      added++;
    }

    if (typeof onUpdate === 'function') {
      if (added === 0 && this._portraitQueue.length === 0) {
        try {
          onUpdate(this._portraitCache);
        } catch (err) {
          console.warn('[ArenaRenderer3D] ensurePortraits callback error:', err);
        }
        return this._portraitCache;
      }
      this._portraitListeners.add(onUpdate);
    }

    if (this._portraitQueue.length > 0) {
      this._schedulePortraitPump();
    }

    return this._portraitCache;
  }
}
