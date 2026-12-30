/* ==========================================================================
   Chang Royale — 3D PBR WebGL Renderer, Tactical Overlay, 2D HUD Projection
   & Offscreen 3D Card Portrait Studio (Three.js r170)
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';
import { createTextures } from './textures3d.js';
import { createEnvironmentLighting, createArenaWorld } from './arena3d.js';
import { MELEE_IDS, buildMeleeRig } from './models_melee.js';
import { RANGED_IDS, buildRangedRig, buildSpellProp } from './models_ranged.js';
import { VFXManager } from './vfx3d.js';

const GRID_COLS = 18;
const GRID_ROWS = 32;
const GRID_HALF_W = 9.0;
const GRID_HALF_H = 16.0;
const HEIGHT_SCALE = 1.55;

const MELEE_SET = new Set(MELEE_IDS);
const RANGED_SET = new Set(RANGED_IDS);
const SPELL_IDS = ['arrows', 'fireball', 'ink_stamp'];
const ALL_CARD_IDS = [...MELEE_IDS, ...RANGED_IDS, ...SPELL_IDS];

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
   Procedural Canvas Textures for Tactical 3D Placement Overlays
   ========================================================================== */
function createForbiddenHatchTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = 'rgba(220, 38, 38, 0.24)';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(248, 113, 113, 0.44)';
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
  const out = [];
  const ringR = Math.max(0.85, (radius || 0.25) * 3.2);
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const r = i % 2 === 0 ? ringR : ringR * 0.56;
    out.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }
  return out;
}

/* ==========================================================================
   ArenaRenderer3D — Drop-in 3D WebGL Renderer + 2D HUD + Portrait Studio
   ========================================================================== */
export class ArenaRenderer3D {
  constructor(webglCanvas, hudCanvas) {
    this.webglCanvas = webglCanvas;
    this.hudCanvas = hudCanvas || null;
    this.hudCtx = this.hudCanvas ? this.hudCanvas.getContext('2d') : null;

    this.cssW = 480;
    this.cssH = 640;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.themeMode = 'day';
    this.lastRenderTime = 0;
    this.animT = 0;
    this.lastEngineRef = null;

    // Three.js WebGL Renderer — Low-HD Pixelated 3D (antialias: false for razor-sharp pixels + huge FPS boost!)
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.webglCanvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;

    // Main Arena Scene & Camera
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.5, 160);
    this.baseCamPos = new THREE.Vector3(0, 34, 22);
    this.baseLookAt = new THREE.Vector3(0, 0.2, 0.45);

    // Raycaster onto y = 0 ground plane for exact 3D grid picking
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // Procedural Pixelated Textures, Atmosphere Lighting, 3D Castle Arena & VFX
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

    // Shared small ring geometries for unit turf markers
    this._unitGeo = {
      teamRing: new THREE.RingGeometry(0.72, 1.0, 24),
      shadowDisc: new THREE.CircleGeometry(0.86, 20),
      chargeRing: new THREE.RingGeometry(1.02, 1.24, 28),
      stunRing: new THREE.TorusGeometry(0.55, 0.045, 6, 20),
    };
    this._unitGeo.teamRing.rotateX(-Math.PI / 2);
    this._unitGeo.shadowDisc.rotateX(-Math.PI / 2);
    this._unitGeo.chargeRing.rotateX(-Math.PI / 2);
    this._unitGeo.stunRing.rotateX(Math.PI / 2);

    this._unitMat = {
      ringPlayer: new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      ringEnemy: new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      ringSignature: new THREE.MeshBasicMaterial({
        color: 0xf5c542,
        transparent: true,
        opacity: 0.78,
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
      stunViolet: new THREE.MeshBasicMaterial({
        color: 0xd8b4fe,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    };

    this._initPlacementOverlays();
    this.resize();
  }

  /* ------------------------------------------------------------------------
     Tactical 3D Placement Overlay Meshes (Forbidden Territory + Cursor Ring)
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

    // Cursor indicator group (moves to preview.gx, preview.gy)
    this.cursorGroup = new THREE.Group();
    this.previewGroup.add(this.cursorGroup);

    const discGeo = new THREE.CircleGeometry(1, 36);
    discGeo.rotateX(-Math.PI / 2);
    const ringGeo = new THREE.RingGeometry(0.88, 1.0, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const rangeRingGeo = new THREE.RingGeometry(0.95, 1.0, 48);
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
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.cursorFill = new THREE.Mesh(discGeo, this.cursorFillMat);
    this.cursorFill.position.y = 0.07;
    this.cursorRing = new THREE.Mesh(ringGeo, this.cursorRingMat);
    this.cursorRing.position.y = 0.085;
    this.cursorRange = new THREE.Mesh(rangeRingGeo, this.cursorRangeMat);
    this.cursorRange.position.y = 0.065;
    this.cursorGroup.add(this.cursorFill, this.cursorRing, this.cursorRange);

    // Formation sub-unit preview pips (up to 8 for Bone Swarm!)
    this.cursorPips = [];
    const pipGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.14, 14);
    for (let i = 0; i < 8; i++) {
      const pip = new THREE.Mesh(pipGeo, this.cursorRingMat);
      pip.position.y = 0.1;
      pip.visible = false;
      this.cursorGroup.add(pip);
      this.cursorPips.push(pip);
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
     Responsive Viewport & Heroic Mathematical Camera Framing
     ------------------------------------------------------------------------ */
  resize() {
    const host = this.webglCanvas.parentElement || this.webglCanvas;
    const rect = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || this.webglCanvas.clientWidth || 440));
    const h = Math.max(1, Math.round(rect.height || this.webglCanvas.clientHeight || 620));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;

    // Crisp Low-HD Pixelated 3D resolution (~220px wide -> retro-HD pixel aesthetic + 12x lower GPU fill-rate!)
    const lowW = Math.max(176, Math.min(240, Math.round(w * 0.46)));
    const lowH = Math.max(176, Math.round(lowW * (h / w)));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(lowW, lowH, false);

    if (this.hudCanvas) {
      this.hudCanvas.width = Math.round(w * dpr);
      this.hudCanvas.height = Math.round(h * dpr);
    }

    const aspect = w / h;
    const fov = aspect < 0.62 ? 36.5 : aspect > 1.05 ? 32.5 : 34.5;
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Heroic Clash Royale 3/4 pitch (~56.5 deg elevation)
    const pitch = (56.5 * Math.PI) / 180;
    const sinP = Math.sin(pitch);
    const cosP = Math.cos(pitch);
    const tanHalfV = Math.tan((fov * Math.PI) / 360);
    const tanHalfH = tanHalfV * aspect;

    this.baseLookAt.set(0, 0.2, 0.55);

    // Solve exact camera distance D so ALL arena lanes + both King Castles fit cleanly
    const bounds = [
      [-9.8, 0.0, -15.4],
      [9.8, 0.0, -15.4],
      [0.0, 5.4, -13.3], // Enemy King crown & HP bar
      [-9.8, 0.0, 15.8],
      [9.8, 0.0, 15.8],
      [0.0, 0.2, 16.5],  // Player King base edge
      [-10.2, 0.4, 0.0],
      [10.2, 0.4, 0.0],
    ];

    let reqD = 32;
    for (let i = 0; i < bounds.length; i++) {
      const rx = bounds[i][0] - this.baseLookAt.x;
      const ry = bounds[i][1] - this.baseLookAt.y;
      const rz = bounds[i][2] - this.baseLookAt.z;

      const along = ry * sinP + rz * cosP;
      const vOff = Math.abs(ry * cosP - rz * sinP);
      const hOff = Math.abs(rx);

      const dVert = along + vOff / (tanHalfV * 0.91);
      const dHoriz = along + hOff / (tanHalfH * 0.93);
      if (dVert > reqD) reqD = dVert;
      if (dHoriz > reqD) reqD = dHoriz;
    }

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

    // 2. Sync 3D Units & Rigs
    this._syncUnits(engine, dt, this.animT);

    // 3. Update Tactical 3D Placement Overlay
    this._updatePlacementOverlay(engine, preview, this.animT);

    // 4. Update 3D VFX (projectiles, spells, inferno beams, bursts, particles)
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

    // 7. Render Crisp 2D HUD Overlay Pass (projected HP bars, deploy rings, banners)
    this._renderHudOverlay(engine, this.animT);
  }

  /* ------------------------------------------------------------------------
     3D Unit Rig Synchronization
     ------------------------------------------------------------------------ */
  _buildRigForCard(cardId, team) {
    if (MELEE_SET.has(cardId)) {
      return buildMeleeRig(cardId, team);
    }
    if (RANGED_SET.has(cardId)) {
      return buildRangedRig(cardId, team);
    }
    return buildMeleeRig('knight', team);
  }

  _syncUnits(engine, dt, animT) {
    if (!engine || !engine.units) {
      if (this.unitRigs.size > 0) this._clearUnits();
      return;
    }

    const units = engine.units;
    const activeIds = new Set();

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;
      activeIds.add(u.id);

      let rec = this.unitRigs.get(u.id);
      const targetRotY = Math.PI * 0.5 - (typeof u.facing === 'number' ? u.facing : 0);

      if (!rec) {
        const poolKey = `${u.cardId}:${u.team}`;
        const bucket = this.rigPool.get(poolKey);
        if (bucket && bucket.length > 0) {
          rec = bucket.pop();
          rec.rotY = targetRotY;
          rec.rig.root.rotation.y = targetRotY;
          rec.rig.root.scale.setScalar(1);
          if (typeof rec.rig.setHitFlash === 'function') rec.rig.setHitFlash(false);
          rec.stunRing.visible = false;
          if (rec.chargeRing) rec.chargeRing.visible = false;
          this.unitsGroup.add(rec.wrapper);
        } else {
          const rig = this._buildRigForCard(u.cardId, u.team);
          const wrapper = new THREE.Group();

          // Ground shadow blob + crisp team ring pinned to turf height
          const baseMarker = new THREE.Group();
          const rRad = Math.max(0.42, (u.radius || 0.5) * 1.18);

          const shadowBlob = new THREE.Mesh(this._unitGeo.shadowDisc, this._unitMat.shadowBlob);
          shadowBlob.scale.setScalar(rRad * 1.05);
          shadowBlob.position.y = 0.025;

          const ringMat = u.card && u.card.signature
            ? this._unitMat.ringSignature
            : u.team === 'player'
              ? this._unitMat.ringPlayer
              : this._unitMat.ringEnemy;
          const groundRing = new THREE.Mesh(this._unitGeo.teamRing, ringMat);
          groundRing.scale.setScalar(rRad);
          groundRing.position.y = 0.036;
          baseMarker.add(shadowBlob, groundRing);

          // Optional Grand Chang golden charge aura ring
          let chargeRing = null;
          if (u.cardId === 'grand_chang') {
            chargeRing = new THREE.Mesh(this._unitGeo.chargeRing, this._unitMat.chargeGold);
            chargeRing.scale.setScalar(rRad * 1.15);
            chargeRing.position.y = 0.048;
            chargeRing.visible = false;
            baseMarker.add(chargeRing);
          }

          // Stun halo ring hovering near head when stunned
          const stunRing = new THREE.Mesh(this._unitGeo.stunRing, this._unitMat.stunViolet);
          stunRing.visible = false;
          stunRing.position.y = (rig.headHeight || 1.7) + 0.15;

          wrapper.add(baseMarker, rig.root, stunRing);
          rig.root.rotation.y = targetRotY;
          this.unitsGroup.add(wrapper);

          rec = {
            poolKey,
            wrapper,
            baseMarker,
            rig,
            chargeRing,
            stunRing,
            rotY: targetRotY,
          };
        }
        this.unitRigs.set(u.id, rec);
      }

      const wx = toWX(u.x);
      const wy = toWY(u.z || 0);
      const wz = toWZ(u.y);

      rec.wrapper.position.set(wx, 0, wz);
      rec.rig.root.position.y = wy;

      // Smooth yaw interpolation toward engine facing angle
      const dAng = shortestAngleDiff(rec.rotY, targetRotY);
      rec.rotY += dAng * Math.min(1, dt * 15);
      rec.rig.root.rotation.y = rec.rotY;

      // Crisp spawn pop-in scale while deploying
      if (u.deployTimer > 0 && u.deployMax > 0) {
        const dp = 1 - u.deployTimer / u.deployMax;
        const sc = 0.72 + 0.28 * Math.min(1, dp * 1.8);
        rec.rig.root.scale.setScalar(sc);
      } else {
        rec.rig.root.scale.setScalar(1);
      }

      // Grand Chang golden charge aura
      if (rec.chargeRing) {
        rec.chargeRing.visible = Boolean(u.charging);
        if (u.charging) {
          const p = 1.05 + 0.14 * Math.sin(animT * 18);
          rec.chargeRing.scale.setScalar((u.radius || 0.66) * 1.32 * p);
          rec.chargeRing.rotation.z = animT * 4;
        }
      }

      // Stun halo animation
      if (u.stunTimer > 0) {
        rec.stunRing.visible = true;
        rec.stunRing.position.y = wy + (rec.rig.headHeight || 1.7) + 0.16;
        rec.stunRing.rotation.z = animT * 9;
        const s = 0.85 + 0.18 * Math.sin(animT * 24);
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
     Tactical 3D Placement Overlay Update
     ------------------------------------------------------------------------ */
  _updatePlacementOverlay(engine, preview, animT) {
    if (!engine || !preview || !preview.card) {
      this.previewGroup.visible = false;
      return;
    }

    this.previewGroup.visible = true;
    const card = preview.card;
    const isSpell = card.type === 'spell';
    const leftOpen = typeof engine.isPocketOpen === 'function' ? engine.isPocketOpen('player', 'left') : false;
    const rightOpen = typeof engine.isPocketOpen === 'function' ? engine.isPocketOpen('player', 'right') : false;

    // 1. Forbidden territory planes (hidden for spells!)
    this.forbidDeep.visible = !isSpell;
    this.forbidLeftPocket.visible = !isSpell && !leftOpen;
    this.forbidRightPocket.visible = !isSpell && !rightOpen;
    this.forbidRiver.visible = !isSpell && !card.flying;

    // 2. Glowing cobalt deployment frontline boundary
    this.boundaryLine.visible = !isSpell;
    if (!isSpell) {
      const baseZ = card.flying ? -1.0 : 1.05; // river top vs river bottom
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

      // Fill fixed 8-vertex line strip cleanly
      for (let i = 0; i < 8; i++) {
        const p = pts[Math.min(i, pts.length - 1)];
        posAttr.setXYZ(i, p[0], p[1], p[2]);
      }
      posAttr.needsUpdate = true;
      this.boundaryLine.material.opacity = 0.72 + 0.25 * Math.sin(animT * 7);
    }

    // 3. Live cursor reticle at (preview.gx, preview.gy)
    if (!preview.hasCursor) {
      this.cursorGroup.visible = false;
      return;
    }

    this.cursorGroup.visible = true;
    const gx = preview.gx;
    const gy = preview.gy;
    const valid = typeof engine.canPlaceCard === 'function' ? engine.canPlaceCard('player', card.id, gx, gy) : true;
    const affordable = preview.affordable !== false;

    const wx = toWX(gx);
    const wz = toWZ(gy);
    this.cursorGroup.position.set(wx, 0, wz);

    const pulse = 1 + 0.04 * Math.sin(animT * 10);

    if (isSpell) {
      const r = card.spellRadius || 2.5;
      const colorHex = !affordable
        ? 0xf59e0b
        : card.id === 'fireball'
          ? 0xff7722
          : card.id === 'ink_stamp'
            ? 0xc084fc
            : 0x38bdf8;
      this.cursorFillMat.color.setHex(colorHex);
      this.cursorFillMat.opacity = 0.22 + 0.06 * Math.sin(animT * 8);
      this.cursorRingMat.color.setHex(colorHex);
      this.cursorRingMat.opacity = 0.94;

      this.cursorFill.scale.setScalar(r);
      this.cursorRing.scale.setScalar(r * pulse);
      this.cursorRange.visible = false;
      for (let i = 0; i < this.cursorPips.length; i++) this.cursorPips[i].visible = false;
    } else {
      const colorHex = !valid ? 0xef4444 : !affordable ? 0xf59e0b : card.signature ? 0xf5c542 : 0x38bdf8;
      this.cursorFillMat.color.setHex(colorHex);
      this.cursorFillMat.opacity = valid ? 0.24 : 0.34;
      this.cursorRingMat.color.setHex(colorHex);
      this.cursorRingMat.opacity = 0.95;

      const baseR = Math.max(0.75, (card.radius || 0.5) * 1.45);
      this.cursorFill.scale.setScalar(baseR);
      this.cursorRing.scale.setScalar(baseR * pulse);

      // Show attack range ring for buildings & long-range units
      const showRange = valid && (card.type === 'building' || (card.range && card.range >= 3.5));
      this.cursorRange.visible = showRange;
      if (showRange) {
        this.cursorRange.scale.setScalar(card.range);
        this.cursorRangeMat.color.setHex(card.signature ? 0xfde047 : 0x93c5fd);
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
     Crisp 2D HUD Overlay Pass (Projected HP Bars, Deploy Arcs, Banners)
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

  _renderHudOverlay(engine, animT) {
    if (!this.hudCanvas || !this.hudCtx) return;
    const ctx = this.hudCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    if (!engine) return;
    // Skip HUD clutter on idle paused title screen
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

      // Outer dark royal plate
      ctx.save();
      this._drawRoundedRect(ctx, bx - 2, by - 2, bw + 4, bh + 4, 5);
      ctx.fillStyle = 'rgba(10, 14, 26, 0.86)';
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = t.hitFlash > 0 ? '#ffffff' : isKing ? '#f5c542' : 'rgba(255,255,255,0.28)';
      ctx.stroke();

      // Inner bar fill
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

        // Top gloss highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(bx + 1, by + 1, Math.max(0, fw - 2), bh * 0.35);
      }

      // Exact numeric Tower HP
      ctx.font = `700 ${isKing ? 10.5 : 9.5}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8, 12, 22, 0.92)';
      const hpText = String(Math.ceil(t.hp));
      ctx.strokeText(hpText, pt.x, by - 3);
      ctx.fillStyle = isKing ? '#fef08a' : '#f8fafc';
      ctx.fillText(hpText, pt.x, by - 3);

      // Stun badge if tower is stunned by Ink Stamp
      if (t.stunTimer > 0) {
        ctx.fillStyle = '#e9d5ff';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.fillText('⚡', pt.x + bw * 0.5 + 8, by + bh);
      }
      ctx.restore();
    }

    // 2. Unit HP Bars, Deploy Countdown Arcs & Special Status Badges
    const units = engine.units || [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;

      const rec = this.unitRigs.get(u.id);
      const headH = rec && rec.rig && rec.rig.headHeight ? rec.rig.headHeight : 1.75;
      const wx = toWX(u.x);
      const wy = toWY(u.z || 0) + headH + 0.42;
      const wz = toWZ(u.y);
      const pt = this._projectToScreen(wx, wy, wz);
      if (!pt) continue;

      const isPlayer = u.team === 'player';
      const ratio = clamp(u.hp / Math.max(1, u.maxHp), 0, 1);

      // Deploy countdown circular arc
      if (u.deployTimer > 0 && u.deployMax > 0) {
        const prog = clamp(1 - u.deployTimer / u.deployMax, 0, 1);
        const r = 10;
        ctx.save();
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

      const showBar =
        ratio < 0.999 ||
        u.isBuilding ||
        (u.card && u.card.signature) ||
        u.maxHp >= 1200;

      if (showBar) {
        const bw = u.maxHp >= 1400 ? 42 : u.isBuilding ? 38 : u.maxHp <= 140 ? 22 : 30;
        const bh = u.maxHp >= 1400 ? 6 : 5;
        const bx = Math.round(pt.x - bw * 0.5);
        const by = Math.round(pt.y - bh * 0.5);

        ctx.save();
        this._drawRoundedRect(ctx, bx - 1.5, by - 1.5, bw + 3, bh + 3, 3);
        ctx.fillStyle = 'rgba(8, 12, 22, 0.85)';
        ctx.fill();
        if (u.hitFlash > 0 || (u.card && u.card.signature)) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = u.hitFlash > 0 ? '#ffffff' : 'rgba(245, 197, 66, 0.85)';
          ctx.stroke();
        }

        if (ratio > 0) {
          this._drawRoundedRect(ctx, bx, by, Math.max(1.5, bw * ratio), bh, 2);
          ctx.fillStyle = isPlayer ? '#3b82f6' : '#ef4444';
          ctx.fill();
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
        }
        ctx.restore();
      }

      // Grand Chang golden charge indicator
      if (u.charging) {
        const bob = Math.sin(animT * 14) * 2;
        ctx.save();
        ctx.font = '800 9.5px "JetBrains Mono", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 10, 4, 0.9)';
        ctx.strokeText('★ 2× CHARGE', pt.x, pt.y - 7 + bob);
        ctx.fillStyle = '#fde047';
        ctx.fillText('★ 2× CHARGE', pt.x, pt.y - 7 + bob);
        ctx.restore();
      }

      // Stun badge
      if (u.stunTimer > 0) {
        ctx.save();
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#e9d5ff';
        ctx.fillText('⚡', pt.x, pt.y - 8);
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

    // Drop shadow + royal slate ribbon body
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

    // Inner hairline gold/accent highlight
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
     Offscreen 3D Card Portrait Studio (All 18 Cards -> { [cardId]: dataURL })
     ------------------------------------------------------------------------ */
  renderCardPortraits() {
    const portraits = {};
    const captureSize = 68;
    const outputSize = 68;

    // Save current renderer state so we restore seamlessly
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevExposure = this.renderer.toneMappingExposure;
    const prevShadow = this.renderer.shadowMap.enabled;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outputSize;
    outCanvas.height = outputSize;
    const outCtx = outCanvas.getContext('2d');
    outCtx.imageSmoothingEnabled = false;

    // Dedicated Studio Scene with dramatic 3-point hero lighting & PMREM reflections
    const studioScene = new THREE.Scene();
    if (this.scene.environment) {
      studioScene.environment = this.scene.environment;
    }

    const hemi = new THREE.HemisphereLight(0xcbe0ff, 0x2a1f36, 1.05);
    const key = new THREE.DirectionalLight(0xfff1d6, 2.75);
    key.position.set(4.5, 6.2, 6.5);
    const fill = new THREE.DirectionalLight(0x7cb8ff, 1.25);
    fill.position.set(-5.0, 3.0, 4.0);
    const rim = new THREE.DirectionalLight(0xffd97d, 2.4);
    rim.position.set(-3.2, 5.2, -5.5);
    studioScene.add(hemi, key, fill, rim);

    const studioCam = new THREE.PerspectiveCamera(32, 1, 0.1, 60);

    // Subtle dark-stone studio pedestal disc under ground units
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.22,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.18, 24), pedestalMat);
    pedestal.position.y = -0.09;
    studioScene.add(pedestal);

    // Per-card studio backdrop moods
    const moodFor = (id) => {
      if (id === 'grand_chang' || id === 'chang_cannon') {
        return ['#4a3412', '#1d1828', '#0a0d18', true];
      }
      if (id === 'ink_stamp') {
        return ['#4c1d95', '#1c1433', '#0a0c18', true];
      }
      if (id === 'fireball' || id === 'inferno' || id === 'drake') {
        return ['#6b2410', '#24141d', '#0b0c16', false];
      }
      if (id === 'wizard') {
        return ['#2e2464', '#161733', '#090d1a', false];
      }
      if (id === 'skeletons' || id === 'automaton') {
        return ['#1d354d', '#131d2e', '#080c16', false];
      }
      return ['#1f3a6e', '#131e38', '#090e1c', false];
    };

    const backdropCache = new Map();
    const getBackdrop = (id) => {
      const [c1, c2, c3, sig] = moodFor(id);
      const k = `${c1}|${c2}|${c3}|${sig}`;
      if (!backdropCache.has(k)) {
        backdropCache.set(k, createStudioBackdropTexture(c1, c2, c3, sig));
      }
      return backdropCache.get(k);
    };

    const subjectHolder = new THREE.Group();
    studioScene.add(subjectHolder);

    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(captureSize, captureSize, false);
    this.renderer.toneMappingExposure = 1.18;

    const sampleU = {
      walkPhase: 0.45,
      swingAnim: 0,
      recoil: 0,
      charging: false,
      jumping: false,
      jumpProgress: 0,
      wheelRot: 0.4,
      wingPhase: 0.85,
      beamTier: 2,
      deployTimer: 0,
      id: 1,
    };

    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    for (let i = 0; i < ALL_CARD_IDS.length; i++) {
      const cardId = ALL_CARD_IDS[i];
      try {
        // Clear previous subject
        while (subjectHolder.children.length > 0) {
          const ch = subjectHolder.children[0];
          subjectHolder.remove(ch);
          this._disposeRigObject(ch);
        }

        studioScene.background = getBackdrop(cardId);
        const isSpell = SPELL_IDS.includes(cardId);
        const isAir = cardId === 'drake' || cardId === 'minions';
        pedestal.visible = !isSpell && !isAir;

        if (isSpell) {
          const prop = buildSpellProp(cardId, 'player');
          if (prop && prop.root) {
            prop.root.rotation.y = 0.35;
            subjectHolder.add(prop.root);
          }
        } else if (cardId === 'archers') {
          const r1 = buildRangedRig('archers', 'player');
          const r2 = buildRangedRig('archers', 'player');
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
            const sk = buildMeleeRig('skeletons', 'player');
            sk.root.position.set(coords[k][0], coords[k][1], coords[k][2]);
            sk.root.rotation.y = coords[k][3];
            if (sk.animate) sk.animate({ ...sampleU, walkPhase: k * 1.1 }, 0.016, 1.0 + k);
            subjectHolder.add(sk.root);
          }
        } else if (cardId === 'minions') {
          const coords = [[0, 0.25, 0.25, 0.32], [-0.62, 0.52, -0.24, 0.5], [0.62, 0.45, -0.2, 0.15]];
          for (let k = 0; k < coords.length; k++) {
            const mn = buildRangedRig('minions', 'player');
            mn.root.position.set(coords[k][0], coords[k][1], coords[k][2]);
            mn.root.rotation.y = coords[k][3];
            if (mn.animate) mn.animate({ ...sampleU, wingPhase: 0.6 + k * 0.9 }, 0.016, 1.2 + k);
            subjectHolder.add(mn.root);
          }
        } else {
          const rig = this._buildRigForCard(cardId, 'player');
          rig.root.rotation.y = cardId === 'chang_cannon' || cardId === 'cannon' ? 0.58 : 0.38;
          if (rig.animate) {
            const uPose = cardId === 'grand_chang' ? { ...sampleU, charging: false } : sampleU;
            rig.animate(uPose, 0.016, 1.6);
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

        // Render with full WebGL MSAA + ACESFilmic + SRGB + PMREM
        this.renderer.render(studioScene, studioCam);

        // Copy & crisp downsample to 160x160 2D portrait canvas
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

        portraits[cardId] = outCanvas.toDataURL('image/png');
      } catch (err) {
        console.warn(`[ArenaRenderer3D] Portrait render failed for ${cardId}:`, err);
      }
    }

    // Cleanup temporary studio resources
    while (subjectHolder.children.length > 0) {
      const ch = subjectHolder.children[0];
      subjectHolder.remove(ch);
      this._disposeRigObject(ch);
    }
    pedestal.geometry.dispose();
    pedestalMat.dispose();
    for (const tex of backdropCache.values()) {
      tex.dispose();
    }

    // Restore main renderer state cleanly
    this.renderer.shadowMap.enabled = prevShadow;
    this.renderer.toneMappingExposure = prevExposure;
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.setSize(prevSize.x || this.cssW, prevSize.y || this.cssH, false);
    this.resize();

    return portraits;
  }
}
