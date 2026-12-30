/* ==========================================================================
   Chang Royale — Extra Sculpted 3D Melee, Tank & Champion Models
   12 handcrafted articulated rigs (zero primitive boxes, batched for 60 FPS):
     pekka, mega_knight, prince, dark_prince, golem, golemite,
     giant_skeleton, barbarians, guards, bandit, goblin_gang, bowler
   Coordinate contract:
     +Y = UP (feet / hooves planted at y = 0)
     +Z = FORWARD (facing direction)
     +X = character LEFT, -X = character RIGHT
   ========================================================================== */

import * as _THREE from '../vendor/three.module.min.js';
import { batchHeroRig, wrapLowPolyTHREE } from './optimize3d.js';
const THREE = wrapLowPolyTHREE(_THREE);

export const EXTRA_MELEE_IDS = [
  'pekka',
  'mega_knight',
  'prince',
  'dark_prince',
  'golem',
  'golemite',
  'giant_skeleton',
  'barbarians',
  'guards',
  'bandit',
  'goblin_gang',
  'bowler',
];

// ============================================================================
// Shared Geometry Cache & Sculpting Utilities
// ============================================================================
const geoCache = Object.create(null);

function cachedGeo(key, builder) {
  let g = geoCache[key];
  if (!g) {
    g = builder();
    geoCache[key] = g;
  }
  return g;
}

function makeExtrude(shape, depth, bevelSize = 0.014, bevelThickness = 0.014, bevelSegments = 1, centerZ = true) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelSize,
    bevelThickness,
    bevelSegments,
    curveSegments: 8,
  });
  if (centerZ) g.translate(0, 0, -depth * 0.5);
  g.computeVertexNormals();
  return g;
}

function makeLathe(pts, segments = 12) {
  const v2 = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const g = new THREE.LatheGeometry(v2, segments);
  g.computeVertexNormals();
  return g;
}

function makeTaperedTube(pts, rStart, rEnd, tubularSegments = 12, radialSegments = 7) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const uvs = [];
  const indices = [];
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const V = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);
    const r = rStart + (rEnd - rStart) * t;
    for (let j = 0; j <= radialSegments; j++) {
      const a = (j / radialSegments) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      V.copy(P)
        .addScaledVector(N, cosA * r)
        .addScaledVector(B, sinA * r);
      positions.push(V.x, V.y, V.z);
      uvs.push(j / radialSegments, t);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function getUnitSphere() {
  return cachedGeo('ex_sph', () => new THREE.SphereGeometry(1, 10, 8));
}
function getUnitCyl() {
  return cachedGeo('ex_cyl', () => new THREE.CylinderGeometry(1, 1, 1, 10));
}
function getUnitCone() {
  return cachedGeo('ex_cone', () => new THREE.ConeGeometry(1, 1, 8));
}
function getDodeca() {
  return cachedGeo('ex_dodec', () => new THREE.DodecahedronGeometry(1, 0));
}
function getOcta() {
  return cachedGeo('ex_octa', () => new THREE.OctahedronGeometry(1, 0));
}

// ============================================================================
// Per-Rig PBR Material Palette & Dynamic Emissive / Hit Flash Support
// ============================================================================
function createPalette(team) {
  const isPlayer = team === 'player';
  const flashEntries = [];

  function mat(opts) {
    const m = new THREE.MeshStandardMaterial(opts);
    flashEntries.push({
      mat: m,
      origColor: m.emissive.clone(),
      origIntensity: m.emissiveIntensity !== undefined ? m.emissiveIntensity : 0,
    });
    return m;
  }

  const pal = {
    isPlayer,
    cloth: mat({ color: isPlayer ? 0x2563eb : 0xdc2626, metalness: 0.05, roughness: 0.70 }),
    clothDeep: mat({ color: isPlayer ? 0x1d4ed8 : 0xb91c1c, metalness: 0.06, roughness: 0.78 }),
    clothBright: mat({ color: isPlayer ? 0x3b82f6 : 0xef4444, metalness: 0.06, roughness: 0.64 }),
    emerald: mat({ color: isPlayer ? 0x10b981 : 0xbe123c, metalness: 0.08, roughness: 0.66 }),
    furWhite: mat({ color: 0xf4efe4, metalness: 0.02, roughness: 0.90 }),
    furDark: mat({ color: 0x2a2e38, metalness: 0.04, roughness: 0.88 }),
    steel: mat({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.24 }),
    brightSteel: mat({ color: 0xeaf0f7, metalness: 0.90, roughness: 0.16 }),
    darkSteel: mat({ color: 0x343c4c, metalness: 0.84, roughness: 0.28 }),
    darkIron: mat({ color: 0x232732, metalness: 0.84, roughness: 0.30 }),
    obsidian: mat({ color: 0x171a26, metalness: 0.82, roughness: 0.22 }),
    gold: mat({ color: 0xf2ba38, metalness: 0.88, roughness: 0.22 }),
    goldBright: mat({
      color: 0xffd666,
      metalness: 0.90,
      roughness: 0.18,
      emissive: 0x6b4200,
      emissiveIntensity: 0.14,
    }),
    bronze: mat({ color: 0xb97a3c, metalness: 0.80, roughness: 0.30 }),
    skin: mat({ color: 0xeab992, metalness: 0.02, roughness: 0.72 }),
    skinNose: mat({ color: 0xdca07c, metalness: 0.02, roughness: 0.74 }),
    goblinGreen: mat({ color: 0x4ea832, metalness: 0.03, roughness: 0.68 }),
    goblinLight: mat({ color: 0x6cc948, metalness: 0.03, roughness: 0.64 }),
    bowlerPurple: mat({ color: 0x7647d8, metalness: 0.04, roughness: 0.68 }),
    bowlerLight: mat({ color: 0x956be8, metalness: 0.04, roughness: 0.66 }),
    bowlerBeard: mat({ color: 0x281c46, metalness: 0.05, roughness: 0.84 }),
    leather: mat({ color: 0x643d24, metalness: 0.06, roughness: 0.78 }),
    darkLeather: mat({ color: 0x392115, metalness: 0.08, roughness: 0.82 }),
    wood: mat({ color: 0x82512b, metalness: 0.04, roughness: 0.78 }),
    darkWood: mat({ color: 0x4a2c16, metalness: 0.04, roughness: 0.84 }),
    bone: mat({ color: 0xf1ead8, metalness: 0.04, roughness: 0.64 }),
    boneShadow: mat({ color: 0xc8beaa, metalness: 0.04, roughness: 0.74 }),
    socketDark: mat({ color: 0x10121a, metalness: 0.08, roughness: 0.90 }),
    hairBlond: mat({ color: 0xf5c838, metalness: 0.06, roughness: 0.64 }),
    hairBrown: mat({ color: 0x4f301e, metalness: 0.04, roughness: 0.82 }),
    hairBlack: mat({ color: 0x1a1c24, metalness: 0.06, roughness: 0.80 }),
    hairSilver: mat({ color: 0xe2e8f0, metalness: 0.08, roughness: 0.56 }),
    horseChestnut: mat({ color: 0x7f4c2a, metalness: 0.04, roughness: 0.76 }),
    horseDark: mat({ color: 0x22242e, metalness: 0.08, roughness: 0.74 }),
    horseMane: mat({ color: 0x2c1b12, metalness: 0.04, roughness: 0.86 }),
    granite: mat({ color: 0x6c7584, metalness: 0.06, roughness: 0.88 }),
    graniteDark: mat({ color: 0x454d5b, metalness: 0.08, roughness: 0.92 }),
    graniteLight: mat({ color: 0x8e98a8, metalness: 0.05, roughness: 0.84 }),
    bombIron: mat({ color: 0x1c202a, metalness: 0.72, roughness: 0.34 }),
    rope: mat({ color: 0xd8b478, metalness: 0.02, roughness: 0.92 }),
    eyeWhite: mat({ color: 0xf8fafc, metalness: 0.0, roughness: 0.25 }),
    eyeYellow: mat({
      color: 0xfde047,
      metalness: 0.05,
      roughness: 0.20,
      emissive: 0xeab308,
      emissiveIntensity: 0.95,
    }),
    pupil: mat({ color: 0x10131a, metalness: 0.10, roughness: 0.20 }),
    glow: mat({
      color: isPlayer ? 0x7dd3fc : 0xfda4af,
      metalness: 0.15,
      roughness: 0.18,
      emissive: isPlayer ? 0x22d3ee : 0xff2d55,
      emissiveIntensity: 2.1,
    }),
    crystalGlow: mat({
      color: isPlayer ? 0x67e8f9 : 0xfb7185,
      metalness: 0.22,
      roughness: 0.14,
      emissive: isPlayer ? 0x06b6d4 : 0xe11d48,
      emissiveIntensity: 1.65,
    }),
    fuseSpark: mat({
      color: 0xffedd5,
      metalness: 0.05,
      roughness: 0.15,
      emissive: 0xff6b00,
      emissiveIntensity: 2.6,
    }),
  };

  let flashing = false;
  pal.setHitFlash = (active) => {
    const on = !!active;
    if (on === flashing) return;
    flashing = on;
    for (let i = 0; i < flashEntries.length; i++) {
      const e = flashEntries[i];
      if (on) {
        e.mat.emissive.setHex(0xffffff);
        e.mat.emissiveIntensity = Math.max(e.origIntensity, 0.80);
      } else {
        e.mat.emissive.copy(e.origColor);
        e.mat.emissiveIntensity = e.origIntensity;
      }
    }
  };

  pal.setDynamicGlow = (material, intensity) => {
    for (let i = 0; i < flashEntries.length; i++) {
      const e = flashEntries[i];
      if (e.mat === material) {
        e.origIntensity = intensity;
        if (!flashing) e.mat.emissiveIntensity = intensity;
        return;
      }
    }
  };

  return pal;
}

// ============================================================================
// Scene Graph & Silky Cubic Animation Helpers
// ============================================================================
function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  if (sx !== 1 || sy !== 1 || sz !== 1) m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addGroup(parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (rx || ry || rz) g.rotation.set(rx, ry, rz);
  parent.add(g);
  return g;
}

function addEyePair(parent, pal, y, z, sep, r = 0.034, browMat = null, browTilt = 0.22, eyeMat = null) {
  const sph = getUnitSphere();
  const browGeo = cachedGeo('ex_brow', () => new THREE.CapsuleGeometry(0.016, 0.058, 2, 6));
  const eMat = eyeMat || pal.eyeWhite;
  for (let side = -1; side <= 1; side += 2) {
    const ex = side * sep;
    addMesh(parent, sph, eMat, ex, y, z, 0, 0, 0, r, r * 0.92, r * 0.72);
    addMesh(parent, sph, pal.pupil, ex, y - r * 0.05, z + r * 0.56, 0, 0, 0, r * 0.52, r * 0.52, r * 0.40);
    if (browMat) {
      const sc = r / 0.034;
      addMesh(parent, browGeo, browMat, ex, y + r * 1.25, z + r * 0.35, 0, 0, Math.PI * 0.5 + side * browTilt, sc, sc, sc);
    }
  }
}

function smoothCubic(t) {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function easeInOutCubic(t) {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) * 0.5;
}

// Crisp eased cubic melee attack curve on u.swingAnim (1 -> 0):
//   1.00 -> 0.72: wind-up anticipation
//   0.72 -> 0.42: explosive snapped strike
//   0.42 -> 0.00: smooth follow-through recovery
function swingPhases(swingAnim) {
  const s = swingAnim > 0 ? Math.min(1, swingAnim) : 0;
  if (s <= 0.0001) return { p: 0, wind: 0, strike: 0 };
  const p = 1 - s;
  let wind = 0;
  let strike = 0;
  if (s >= 0.72) {
    wind = smoothCubic((1.0 - s) / 0.28);
    strike = 0;
  } else if (s >= 0.42) {
    const e = easeInOutCubic((0.72 - s) / 0.30);
    wind = 1 - e;
    strike = e;
  } else {
    wind = 0;
    strike = 1 - smoothCubic((0.42 - s) / 0.42);
  }
  return { p, wind, strike };
}

function makeMotionTracker() {
  let lastWalk = null;
  let moveBlend = 0;
  let initialized = false;
  return {
    update(u, walkPhase, dt) {
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
      let target;
      if (u && u.moveBlend !== undefined) {
        target = Math.max(0, Math.min(1, u.moveBlend));
      } else {
        const wp = walkPhase || 0;
        const isFirst = lastWalk === null;
        const delta = isFirst ? 0 : Math.abs(wp - lastWalk);
        lastWalk = wp;
        target = isFirst ? 0.8 : delta > 0.0005 ? 0.8 : 0;
      }
      if (!initialized) {
        moveBlend = target;
        initialized = true;
      } else {
        const rate = u && u.moveBlend !== undefined ? 18 : 12;
        moveBlend += (target - moveBlend) * Math.min(1, safeDt * rate);
      }
      return moveBlend;
    },
  };
}

function applySpawnSquash(target, u, baseScale = 1) {
  const sq = u && u.spawnSquash > 0.0001 ? Math.min(1, u.spawnSquash) : 0;
  if (sq <= 0.0001) {
    target.scale.set(baseScale, baseScale, baseScale);
    return;
  }
  const p = 1 - sq;
  const env = smoothCubic(sq);
  const spring = -Math.cos(p * Math.PI * 2.4) * 0.28 * env;
  const sy = Math.max(0.68, Math.min(1.22, 1 + spring));
  const sxz = 1 / Math.sqrt(sy);
  target.scale.set(baseScale * sxz, baseScale * sy, baseScale * sxz);
}

// ============================================================================
// Shared Warhorse Sculptor (used by Prince & Dark Prince)
// ============================================================================
function buildWarhorse(parent, pal, opts) {
  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  const hideMat = opts.dark ? pal.horseDark : pal.horseChestnut;
  const armorMat = opts.dark ? pal.darkIron : pal.gold;
  const trimMat = opts.dark ? pal.steel : pal.goldBright;
  const maneMat = opts.dark ? pal.obsidian : pal.horseMane;

  const horse = addGroup(parent, 0, 0, 0);

  // Muscular barrel chest, ribs & hindquarters
  addMesh(horse, sph, hideMat, 0, 0.14, 0.04, 0, 0, 0, 0.36, 0.34, 0.72);
  addMesh(horse, sph, hideMat, 0, 0.18, 0.38, 0, 0, 0, 0.34, 0.33, 0.36);
  addMesh(horse, sph, hideMat, 0, 0.15, -0.38, 0, 0, 0, 0.34, 0.33, 0.38);

  // Sculpted Horse Barding Armor & Team Caparison Skirt
  const caparisonGeo = cachedGeo('horse_caparison', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.46, 0.0);
    s.lineTo(0.46, 0.0);
    s.lineTo(0.42, -0.36);
    s.lineTo(0.0, -0.44);
    s.lineTo(-0.42, -0.36);
    s.closePath();
    return makeExtrude(s, 0.04, 0.012, 0.012, 1);
  });
  addMesh(horse, caparisonGeo, pal.cloth, 0.35, 0.14, -0.02, 0, Math.PI * 0.5, 0.14);
  addMesh(horse, caparisonGeo, pal.cloth, -0.35, 0.14, -0.02, 0, -Math.PI * 0.5, -0.14);
  // Armored chest peytral plate
  addMesh(horse, sph, armorMat, 0, 0.16, 0.54, 0, 0, 0, 0.33, 0.27, 0.24);
  addMesh(horse, sph, trimMat, 0, 0.20, 0.72, 0, 0, 0, 0.08, 0.08, 0.06);
  // Armored croup plate & leather saddle
  addMesh(horse, sph, armorMat, 0, 0.22, -0.46, 0, 0, 0, 0.35, 0.25, 0.28);
  addMesh(horse, sph, pal.darkLeather, 0, 0.44, -0.04, 0, 0, 0, 0.30, 0.11, 0.34);

  // Arched Horse Neck, Flowing Mane & Armored Head (Chamfron)
  const neck = addGroup(horse, 0, 0.26, 0.52);
  addMesh(neck, cachedGeo('horse_neck', () => new THREE.CapsuleGeometry(0.16, 0.36, 3, 8)), hideMat, 0, 0.22, 0.12, 0.45, 0, 0);
  // Flowing mane crest along arched neck
  for (let i = 0; i < 5; i++) {
    addMesh(neck, cone, maneMat, 0, 0.10 + i * 0.10, -0.04 + i * 0.055, -0.6, 0, 0, 0.065, 0.16, 0.09);
  }
  const head = addGroup(neck, 0, 0.46, 0.26);
  addMesh(head, sph, hideMat, 0, 0.02, 0.06, 0, 0, 0, 0.16, 0.17, 0.20);
  // Elongated horse muzzle
  addMesh(head, cyl, hideMat, 0, -0.06, 0.26, Math.PI * 0.62, 0, 0, 0.105, 0.34, 0.125);
  addMesh(head, sph, hideMat, 0, -0.14, 0.38, 0, 0, 0, 0.105, 0.095, 0.10);
  // Metallic chamfron faceplate armor on horse forehead
  addMesh(head, cyl, armorMat, 0, 0.04, 0.22, Math.PI * 0.60, 0, 0, 0.085, 0.28, 0.08);
  if (opts.dark) {
    // Spiked chamfron brow horn for Dark Prince's steed
    addMesh(head, cone, pal.steel, 0, 0.12, 0.30, Math.PI * 0.35, 0, 0, 0.038, 0.18, 0.038);
  } else {
    // Golden chamfron crest finial for Royal Prince's steed
    addMesh(head, cone, pal.clothBright, 0, 0.22, 0.08, -0.25, 0, 0, 0.06, 0.18, 0.08);
  }
  // Pointed horse ears & fierce eyes
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, cone, hideMat, side * 0.10, 0.19, 0.0, 0.1, 0, -side * 0.22, 0.042, 0.14, 0.042);
    addMesh(head, sph, opts.dark ? pal.glow : pal.eyeWhite, side * 0.14, 0.04, 0.14, 0, 0, 0, 0.034, 0.034, 0.028);
    if (!opts.dark) {
      addMesh(head, sph, pal.pupil, side * 0.155, 0.04, 0.155, 0, 0, 0, 0.018, 0.018, 0.018);
    }
  }

  // Articulated Flowing Horse Tail
  const tailPivot = addGroup(horse, 0, 0.26, -0.72);
  const tailGeo = cachedGeo('horse_tail', () =>
    makeTaperedTube(
      [
        [0, 0, 0],
        [0, -0.10, -0.18],
        [0, -0.32, -0.28],
        [0, -0.54, -0.24],
      ],
      0.075,
      0.022,
      10,
      6
    )
  );
  addMesh(tailPivot, tailGeo, maneMat);

  // 4 Articulated Galloping Horse Legs
  // mountPivot is at y = 0.84 -> leg hip at local y = -0.04 (world 0.80) -> knee at -0.40 (world 0.40) -> hoof bottom at -0.40 (world 0.00!)
  const upperLegGeo = cachedGeo('horse_uleg', () => new THREE.CapsuleGeometry(0.082, 0.24, 2, 7));
  const lowerLegGeo = cachedGeo('horse_lleg', () => new THREE.CapsuleGeometry(0.058, 0.24, 2, 7));

  function makeHorseLeg(side, zPos) {
    const hip = addGroup(horse, side * 0.23, -0.04, zPos);
    addMesh(hip, sph, hideMat, 0, -0.04, 0, 0, 0, 0, 0.115, 0.14, 0.13);
    addMesh(hip, upperLegGeo, hideMat, 0, -0.20, 0);
    const knee = addGroup(hip, 0, -0.40, 0);
    addMesh(knee, sph, armorMat, 0, 0.01, 0.02, 0, 0, 0, 0.072, 0.072, 0.072);
    addMesh(knee, lowerLegGeo, hideMat, 0, -0.17, 0);
    // Iron-shod hoof planted cleanly at local y = -0.40 (world y = 0!)
    addMesh(knee, cyl, pal.obsidian, 0, -0.34, 0.015, 0, 0, 0, 0.064, 0.12, 0.078);
    return { hip, knee };
  }

  return {
    horse,
    neck,
    head,
    tailPivot,
    fl: makeHorseLeg(1, 0.44),
    fr: makeHorseLeg(-1, 0.44),
    bl: makeHorseLeg(1, -0.44),
    br: makeHorseLeg(-1, -0.44),
  };
}

// ============================================================================
// 1. PEKKA — Colossal Dark-Obsidian Samurai Mech-Knight (~2.85u tall)
// ============================================================================
function buildPekka(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.02;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  // --- Heavy Hexagonal Obsidian Samurai Legs (hip y=0.98, knee y=0.50, sole y=0) ---
  const thighGeo = cachedGeo('pk_thigh', () => new THREE.CylinderGeometry(0.18, 0.155, 0.42, 6));
  const greaveGeo = cachedGeo('pk_greave', () => new THREE.CylinderGeometry(0.165, 0.145, 0.44, 6));

  function makeLeg(side) {
    const hip = addGroup(body, side * 0.28, 0.98, 0);
    addMesh(hip, thighGeo, pal.obsidian, 0, -0.22, 0);
    // Armored samurai thigh tasset plate
    addMesh(hip, sph, pal.darkSteel, side * 0.12, -0.16, 0.06, 0, 0, side * 0.22, 0.11, 0.22, 0.19);
    const knee = addGroup(hip, 0, -0.48, 0);
    addMesh(knee, sph, pal.steel, 0, 0.02, 0.13, 0, 0, 0, 0.125, 0.12, 0.095);
    addMesh(knee, cone, pal.glow, 0, 0.04, 0.21, Math.PI * 0.5, 0, 0, 0.042, 0.09, 0.042);
    addMesh(knee, greaveGeo, pal.obsidian, 0, -0.24, 0);
    addMesh(knee, cyl, pal.clothBright, 0, -0.24, 0.135, 0, 0, 0, 0.042, 0.34, 0.025);
    // Heavy armored sabaton planted at y = -0.50 (0.98 - 0.48 - 0.50 = 0!)
    addMesh(knee, sph, pal.obsidian, 0, -0.43, 0.08, 0, 0, 0, 0.165, 0.072, 0.255);
    addMesh(knee, sph, pal.darkSteel, 0, -0.39, 0.12, 0, 0, 0, 0.145, 0.085, 0.215);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Colossal Layered Samurai-Mech Torso (y = 1.00) ---
  const torso = addGroup(body, 0, 1.00, 0);
  const chestGeo = cachedGeo('pk_chest', () =>
    makeLathe(
      [
        [0.34, 0.0],
        [0.44, 0.20],
        [0.54, 0.52],
        [0.50, 0.74],
        [0.30, 0.86],
      ],
      8
    )
  );
  addMesh(torso, chestGeo, pal.obsidian, 0, 0.02, 0, 0, Math.PI / 8, 0, 1.08, 1.0, 0.86);

  // Layered samurai kusazuri hip skirt plates with team trim
  const skirtPlateGeo = cachedGeo('pk_skirt', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.20, 0);
    s.lineTo(0.20, 0);
    s.lineTo(0.24, -0.36);
    s.lineTo(0, -0.42);
    s.lineTo(-0.24, -0.36);
    s.closePath();
    return makeExtrude(s, 0.048, 0.014, 0.014, 1);
  });
  addMesh(torso, skirtPlateGeo, pal.cloth, 0, 0.02, 0.30, -0.10, 0, 0);
  addMesh(torso, skirtPlateGeo, pal.darkSteel, 0, 0.02, -0.30, 0.10, 0, 0);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, skirtPlateGeo, pal.darkSteel, side * 0.38, 0.04, 0, 0, side * Math.PI * 0.5, side * 0.18, 0.85, 0.88, 1);
  }

  // Glowing chest furnace vents & armored sternum crest
  addMesh(torso, cachedGeo('pk_core_ring', () => new THREE.TorusGeometry(0.145, 0.032, 6, 10)), pal.steel, 0, 0.48, 0.44);
  const coreGem = addMesh(torso, getOcta(), pal.glow, 0, 0.48, 0.44, 0, 0, 0, 0.115, 0.14, 0.07);
  coreGem.userData.dynamic = true;
  // Back dorsal mech-samurai armor fins
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, cone, pal.darkSteel, side * 0.22, 0.68, -0.38, -0.45, 0, -side * 0.25, 0.10, 0.38, 0.14);
    addMesh(torso, cone, pal.glow, side * 0.24, 0.84, -0.46, -0.45, 0, -side * 0.25, 0.045, 0.14, 0.045);
  }

  // --- Iconic Dark-Obsidian Horned Samurai Helm (y = 1.86, horns reach ~2.86!) ---
  const head = addGroup(torso, 0, 0.86, 0.02);
  const helmGeo = cachedGeo('pk_helm', () =>
    makeLathe(
      [
        [0.24, 0.0],
        [0.32, 0.08],
        [0.33, 0.28],
        [0.29, 0.44],
        [0.18, 0.54],
        [0.02, 0.58],
      ],
      10
    )
  );
  addMesh(head, helmGeo, pal.obsidian, 0, 0.02, 0, 0, Math.PI / 10, 0);
  // Samurai kabuto brow visor flange & angular face mask
  addMesh(head, sph, pal.darkSteel, 0, 0.36, 0.18, 0, 0, 0, 0.29, 0.065, 0.22);
  addMesh(head, sph, pal.obsidian, 0, 0.16, 0.21, 0, 0, 0, 0.22, 0.14, 0.14);
  // Twin fierce angled glowing visor eyes!
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.glow, side * 0.105, 0.27, 0.31, 0, side * 0.30, -side * 0.24, 0.085, 0.032, 0.038);
  }
  // Center helmet team crest ridge
  addMesh(head, sph, pal.clothBright, 0, 0.50, 0.02, 0, 0, 0, 0.06, 0.15, 0.31);

  // TWIN GIANT CURVED GLOWING HORNS (unmistakable P.E.K.K.A silhouette!)
  const hornLGeo = cachedGeo('pk_horn_l', () =>
    makeTaperedTube(
      [
        [0.24, 0.38, 0.02],
        [0.48, 0.50, 0.06],
        [0.62, 0.72, 0.12],
        [0.54, 0.98, 0.18],
      ],
      0.092,
      0.016,
      14,
      8
    )
  );
  const hornRGeo = cachedGeo('pk_horn_r', () =>
    makeTaperedTube(
      [
        [-0.24, 0.38, 0.02],
        [-0.48, 0.50, 0.06],
        [-0.62, 0.72, 0.12],
        [-0.54, 0.98, 0.18],
      ],
      0.092,
      0.016,
      14,
      8
    )
  );
  addMesh(head, hornLGeo, pal.darkSteel);
  addMesh(head, hornRGeo, pal.darkSteel);
  // Glowing neon tips & horn base rings
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, cone, pal.glow, side * 0.54, 0.98, 0.18, 0.22, 0, side * 0.32, 0.048, 0.24, 0.048);
    addMesh(head, cyl, pal.glow, side * 0.34, 0.43, 0.04, 0, 0, -side * 1.1, 0.096, 0.06, 0.096);
  }

  // --- Heavy Layered Samurai Shoulder Plates & Massive Armored Arms ---
  const pauldronGeo = cachedGeo('pk_pauldron', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.24, 0.18);
    s.lineTo(0.24, 0.18);
    s.lineTo(0.30, -0.22);
    s.lineTo(-0.30, -0.22);
    s.closePath();
    return makeExtrude(s, 0.075, 0.018, 0.018, 1);
  });
  const armCylGeo = cachedGeo('pk_arm', () => new THREE.CylinderGeometry(0.125, 0.115, 0.34, 6));

  function makeArm(side) {
    const sh = addGroup(torso, side * 0.62, 0.72, 0.02);
    // Double-tiered samurai shoulder plates + spike
    addMesh(sh, pauldronGeo, pal.obsidian, side * 0.10, 0.08, 0, 0, side * Math.PI * 0.5, -side * 0.45);
    addMesh(sh, pauldronGeo, pal.darkSteel, side * 0.16, -0.06, 0, 0, side * Math.PI * 0.5, -side * 0.32, 0.92, 0.72, 0.92);
    addMesh(sh, sph, pal.clothBright, side * 0.06, 0.18, 0, 0, 0, -side * 0.4, 0.09, 0.08, 0.25);
    addMesh(sh, cone, pal.steel, side * 0.18, 0.26, 0, 0, 0, -side * 0.55, 0.06, 0.22, 0.06);

    addMesh(sh, armCylGeo, pal.obsidian, side * 0.04, -0.24, 0);
    const el = addGroup(sh, side * 0.04, -0.44, 0);
    addMesh(el, sph, pal.steel, 0, 0, 0, 0, 0, 0, 0.13, 0.13, 0.13);
    addMesh(el, armCylGeo, pal.darkSteel, 0, -0.20, 0.02, -0.1, 0, 0);
    const hand = addGroup(el, 0, -0.40, 0.05);
    addMesh(hand, sph, pal.steel, 0, 0, 0, 0, 0, 0, 0.145, 0.14, 0.15);
    return { sh, el, hand };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // COLOSSAL P.E.K.K.A BROADSWORD (~1.95u long!)
  const sword = addGroup(armR.hand, 0, -0.02, 0.08, Math.PI * 0.36, 0, 0);
  addMesh(sword, cyl, pal.obsidian, 0, -0.12, 0, 0, 0, 0, 0.055, 0.40, 0.055);
  addMesh(sword, sph, pal.steel, 0, -0.34, 0, 0, 0, 0, 0.095, 0.095, 0.095);
  addMesh(sword, cachedGeo('pk_guard', () => new THREE.CapsuleGeometry(0.048, 0.42, 3, 8)), pal.darkSteel, 0, 0.12, 0, 0, 0, Math.PI * 0.5);
  const bladeGeo = cachedGeo('pk_blade', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.125, 0);
    s.lineTo(0.125, 0);
    s.lineTo(0.155, 1.24);
    s.lineTo(0, 1.62);
    s.lineTo(-0.155, 1.24);
    s.closePath();
    return makeExtrude(s, 0.036, 0.018, 0.018, 1);
  });
  addMesh(sword, bladeGeo, pal.brightSteel, 0, 0.16, 0);
  // Dark obsidian fuller + glowing energy conduit down center of blade!
  addMesh(sword, cyl, pal.obsidian, 0, 0.80, 0, 0, 0, 0, 0.042, 1.16, 0.046);
  addMesh(sword, cyl, pal.glow, 0, 0.78, 0, 0, 0, 0, 0.020, 1.02, 0.050);

  // Ready stance
  armL.sh.rotation.set(-0.24, 0, 0.18);
  armL.el.rotation.set(-0.44, 0, 0);
  armR.sh.rotation.set(-0.44, 0, -0.18);
  armR.el.rotation.set(-0.50, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 3.15,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 1.9 + (u.id || 0)) * (0.018 + 0.012 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      pal.setDynamicGlow(pal.glow, 2.0 + Math.sin(t * 3.8 + (u.id || 0)) * 0.45 + (wind + strike) * 1.4);
      coreGem.rotation.z = t * 1.2;

      // Colossal heavy mechanical stomp
      legL.hip.rotation.x = -stride * 0.46;
      legR.hip.rotation.x = stride * 0.46;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.48) + 0.06;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.48) + 0.06;

      body.position.y = Math.abs(Math.sin(wp)) * 0.075 * move + breath;
      torso.rotation.z = stride * 0.075;
      torso.rotation.x = 0.08 * move - wind * 0.36 + strike * 0.48;
      torso.rotation.y = stride * 0.14 - wind * 0.42 + strike * 0.46;
      head.rotation.y = -torso.rotation.y * 0.52;

      armL.sh.rotation.x = -0.24 + stride * 0.36 + strike * 0.35;
      armL.el.rotation.x = -0.44;

      // Dramatic heavy windup & ground-shaking overhead broadsword chop!
      armR.sh.rotation.x = -0.44 - stride * 0.30 - wind * 2.38 + strike * 1.56;
      armR.sh.rotation.z = -0.18 - wind * 0.28 + strike * 0.22;
      armR.el.rotation.x = -0.50 - wind * 0.45 + strike * 0.48;
    },
  };
}

// ============================================================================
// 2. MEGA KNIGHT — Hulking Spiked-Gauntlet Armored Juggernaut (~2.75u tall)
// ============================================================================
function buildMegaKnight(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.02;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  // --- Hulking Iron Legs (hip y=0.90, knee y=0.46, sole y=0) ---
  const thighGeo = cachedGeo('mk_thigh', () => new THREE.CapsuleGeometry(0.18, 0.24, 3, 8));
  const bootGeo = cachedGeo('mk_boot', () => new THREE.CylinderGeometry(0.17, 0.19, 0.40, 8));

  function makeLeg(side) {
    const hip = addGroup(body, side * 0.30, 0.90, 0);
    addMesh(hip, thighGeo, pal.darkIron, 0, -0.20, 0);
    const knee = addGroup(hip, 0, -0.44, 0);
    addMesh(knee, sph, pal.darkSteel, 0, 0.02, 0.14, 0, 0, 0, 0.135, 0.13, 0.11);
    addMesh(knee, cone, pal.steel, 0, 0.02, 0.24, Math.PI * 0.5, 0, 0, 0.045, 0.12, 0.045);
    addMesh(knee, bootGeo, pal.darkIron, 0, -0.22, 0);
    // Chunky armored sabaton planted at y = -0.46 (0.90 - 0.44 - 0.46 = 0!)
    addMesh(knee, sph, pal.obsidian, 0, -0.39, 0.09, 0, 0, 0, 0.185, 0.072, 0.265);
    addMesh(knee, sph, pal.darkSteel, 0, -0.35, 0.13, 0, 0, 0, 0.16, 0.09, 0.22);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Massive Hunched Juggernaut Torso (y = 0.94) ---
  const torso = addGroup(body, 0, 0.94, 0);
  const mkChestGeo = cachedGeo('mk_chest', () =>
    makeLathe(
      [
        [0.42, 0.0],
        [0.54, 0.26],
        [0.64, 0.60],
        [0.58, 0.84],
        [0.36, 0.96],
      ],
      10
    )
  );
  addMesh(torso, mkChestGeo, pal.darkIron, 0, 0.02, 0, 0, 0, 0, 1.08, 1.0, 0.90);
  // Heavy team-colored diagonal chest sash + belt buckle!
  addMesh(torso, cachedGeo('mk_sash', () => new THREE.CapsuleGeometry(0.11, 0.98, 3, 8)), pal.clothBright, 0, 0.50, 0.48, 0.12, 0, 0.64);
  addMesh(torso, cachedGeo('mk_belt', () => new THREE.TorusGeometry(0.46, 0.075, 6, 14)), pal.darkLeather, 0, 0.08, 0, Math.PI * 0.5, 0, 0, 1.06, 0.90, 1.0);
  addMesh(torso, sph, pal.steel, 0, 0.08, 0.47, 0, 0, 0, 0.13, 0.11, 0.06);
  // Short flared battle cape on back
  const capePivot = addGroup(torso, 0, 0.82, -0.44, 0.26, 0, 0);
  const capeGeo = cachedGeo('mk_cape', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.42, 0);
    s.lineTo(0.42, 0);
    s.lineTo(0.56, -0.84);
    s.lineTo(0, -0.94);
    s.lineTo(-0.56, -0.84);
    s.closePath();
    return makeExtrude(s, 0.036, 0.012, 0.012, 1);
  });
  addMesh(capePivot, capeGeo, pal.clothDeep);

  // --- Horned Bucket-Helm with Glowing Eyes (y = 1.90, top ~2.75) ---
  const head = addGroup(torso, 0, 0.92, 0.08);
  const bucketGeo = cachedGeo('mk_bucket', () =>
    makeLathe(
      [
        [0.29, 0.0],
        [0.31, 0.12],
        [0.30, 0.42],
        [0.26, 0.54],
        [0.02, 0.58],
      ],
      10
    )
  );
  addMesh(head, bucketGeo, pal.darkIron, 0, 0.02, 0);
  // Thick brow visor rim + vertical nasal guard bar
  addMesh(head, cachedGeo('mk_rim', () => new THREE.TorusGeometry(0.305, 0.038, 6, 14)), pal.darkSteel, 0, 0.44, 0, Math.PI * 0.5, 0, 0);
  addMesh(head, cyl, pal.steel, 0, 0.24, 0.30, 0, 0, 0, 0.042, 0.34, 0.042);
  // Dark eye slit + twin glowing eyes
  addMesh(head, cyl, pal.socketDark, 0, 0.32, 0.14, 0, 0, 0, 0.27, 0.09, 0.22);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.glow, side * 0.11, 0.32, 0.30, 0, 0, 0, 0.056, 0.036, 0.032);
  }
  // Curved thick steel bull-horns & team crown crest
  const mkHornL = cachedGeo('mk_horn_l', () =>
    makeTaperedTube(
      [
        [0.26, 0.44, 0.0],
        [0.44, 0.50, 0.08],
        [0.52, 0.68, 0.16],
      ],
      0.082,
      0.018,
      10,
      7
    )
  );
  const mkHornR = cachedGeo('mk_horn_r', () =>
    makeTaperedTube(
      [
        [-0.26, 0.44, 0.0],
        [-0.44, 0.50, 0.08],
        [-0.52, 0.68, 0.16],
      ],
      0.082,
      0.018,
      10,
      7
    )
  );
  addMesh(head, mkHornL, pal.steel);
  addMesh(head, mkHornR, pal.steel);
  addMesh(head, cone, pal.clothBright, 0, 0.68, -0.02, -0.20, 0, 0, 0.10, 0.28, 0.18);

  // --- Spiked Shoulder Pauldrons & HUGE Spiked Iron Gauntlets on BOTH Hands ---
  const mkPauldronGeo = cachedGeo('mk_pauldron', () =>
    new THREE.SphereGeometry(0.32, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65)
  );
  const mkArmGeo = cachedGeo('mk_arm', () => new THREE.CapsuleGeometry(0.14, 0.28, 3, 8));

  function makeArm(side) {
    const sh = addGroup(torso, side * 0.72, 0.78, 0.04);
    addMesh(sh, mkPauldronGeo, pal.darkIron, side * 0.06, 0.04, 0, 0, 0, -side * 0.42);
    addMesh(sh, cachedGeo('mk_prim', () => new THREE.TorusGeometry(0.30, 0.036, 6, 12)), pal.steel, side * 0.08, -0.04, 0, Math.PI * 0.5, side * 0.42, 0);
    // 3 formidable shoulder spikes
    addMesh(sh, cone, pal.brightSteel, side * 0.22, 0.30, 0, 0, 0, -side * 0.55, 0.075, 0.26, 0.075);
    addMesh(sh, cone, pal.brightSteel, side * 0.32, 0.14, 0.12, 0.3, 0, -side * 0.95, 0.062, 0.22, 0.062);
    addMesh(sh, cone, pal.brightSteel, side * 0.32, 0.14, -0.12, -0.3, 0, -side * 0.95, 0.062, 0.22, 0.062);

    addMesh(sh, mkArmGeo, pal.obsidian, side * 0.06, -0.24, 0);
    const el = addGroup(sh, side * 0.06, -0.44, 0);
    addMesh(el, sph, pal.darkSteel, 0, 0, 0, 0, 0, 0, 0.15, 0.15, 0.15);
    addMesh(el, mkArmGeo, pal.darkIron, 0, -0.18, 0.03, -0.15, 0, 0);

    // HUGE SPIKED IRON GAUNTLET (massive iconic mace-fists!)
    const fist = addGroup(el, 0, -0.46, 0.06);
    addMesh(fist, getDodeca(), pal.darkIron, 0, 0, 0, 0, 0, 0, 0.31, 0.30, 0.31);
    addMesh(fist, cachedGeo('mk_cuff', () => new THREE.TorusGeometry(0.24, 0.048, 6, 12)), pal.clothBright, 0, 0.22, 0, Math.PI * 0.5, 0, 0);
    // Ring of razor steel spikes jutting out around the colossal gauntlet!
    const spikeDirs = [
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [1, 0, 0],
      [-1, 0, 0],
      [0.7, -0.7, 0.7],
      [-0.7, -0.7, 0.7],
      [0.7, -0.7, -0.7],
      [-0.7, -0.7, -0.7],
    ];
    for (let i = 0; i < spikeDirs.length; i++) {
      const [dx, dy, dz] = spikeDirs[i];
      const sp = new THREE.Mesh(cone, pal.brightSteel);
      sp.scale.set(0.068, 0.22, 0.068);
      sp.position.set(dx * 0.32, dy * 0.32, dz * 0.32);
      sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
      sp.castShadow = true;
      fist.add(sp);
    }
    return { sh, el, fist };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Ready intimidating pose
  armL.sh.rotation.set(-0.26, 0, 0.20);
  armL.el.rotation.set(-0.46, 0, 0);
  armR.sh.rotation.set(-0.26, 0, -0.20);
  armR.el.rotation.set(-0.46, 0, 0);

  const motion = makeMotionTracker();
  let leapBlend = 0;

  return {
    root,
    headHeight: 2.95,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 2.1 + (u.id || 0)) * (0.022 + 0.014 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      const targetLeap = u.leaping ? 1 : 0;
      leapBlend += (targetLeap - leapBlend) * Math.min(1, safeDt * 14);
      const lp = Math.max(0, Math.min(1, u.leapProgress || 0));

      // Leap pose: curled tight in air [0..0.62], then meteoric double-fist slam downward [0.62..1.0]!
      const leapSlam = lp > 0.58 ? easeInOutCubic((lp - 0.58) / 0.42) : 0;
      const leapArmX = -2.45 * (1 - leapSlam) + 0.95 * leapSlam;
      const leapTorsoX = 0.52 * (1 - leapSlam) + 0.72 * leapSlam;
      const leapLegX = -0.82 * (1 - leapSlam) + 0.20 * leapSlam;

      // Ground stride + simultaneous double-gauntlet slam
      const runHipL = -stride * 0.48;
      const runHipR = stride * 0.48;
      legL.hip.rotation.x = runHipL * (1 - leapBlend) + leapLegX * leapBlend;
      legR.hip.rotation.x = runHipR * (1 - leapBlend) + leapLegX * leapBlend;
      legL.knee.rotation.x = (Math.max(0, strideCos * 0.50) + 0.08) * (1 - leapBlend) + (1.05 * (1 - leapSlam) + 0.25 * leapSlam) * leapBlend;
      legR.knee.rotation.x = (Math.max(0, -strideCos * 0.50) + 0.08) * (1 - leapBlend) + (1.05 * (1 - leapSlam) + 0.25 * leapSlam) * leapBlend;

      body.position.y = Math.abs(Math.sin(wp)) * 0.085 * move * (1 - leapBlend) + breath;
      torso.rotation.z = stride * 0.085 * (1 - leapBlend);
      torso.rotation.x = (0.12 * move - wind * 0.36 + strike * 0.58) * (1 - leapBlend) + leapTorsoX * leapBlend;
      head.rotation.x = -torso.rotation.x * 0.45;

      capePivot.rotation.x = 0.26 + move * 0.24 + leapBlend * 0.85 + Math.sin(t * 4.5 + (u.id || 0)) * 0.08;

      // BOTH colossal spiked gauntlets slam down simultaneously!
      const slamX = -wind * 2.45 + strike * 1.45;
      const runArmL = -0.26 + stride * 0.42 + slamX;
      const runArmR = -0.26 - stride * 0.42 + slamX;
      armL.sh.rotation.x = runArmL * (1 - leapBlend) + leapArmX * leapBlend;
      armR.sh.rotation.x = runArmR * (1 - leapBlend) + leapArmX * leapBlend;
      armL.sh.rotation.z = 0.20 + (wind * 0.32 - strike * 0.30) * (1 - leapBlend) + 0.25 * leapBlend;
      armR.sh.rotation.z = -0.20 - (wind * 0.32 - strike * 0.30) * (1 - leapBlend) - 0.25 * leapBlend;
      armL.el.rotation.x = -0.46 - wind * 0.35 + strike * 0.32;
      armR.el.rotation.x = -0.46 - wind * 0.35 + strike * 0.32;
    },
  };
}

// ============================================================================
// 3. PRINCE — Armored Warhorse + Golden-Armored Plumed Lance Rider (~2.55u tall)
// ============================================================================
function buildPrince(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.04;
  const squashRoot = addGroup(root, 0, 0, 0);
  squashRoot.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  const mountPivot = addGroup(squashRoot, 0, 0.84, 0);
  const steed = buildWarhorse(mountPivot, pal, { dark: false });

  // --- Golden-Armored Royal Prince Rider (seated at local y=0.34 -> world y=1.18) ---
  const rider = addGroup(mountPivot, 0, 0.34, -0.04);
  const rLegGeo = cachedGeo('pr_leg', () => new THREE.CapsuleGeometry(0.088, 0.28, 3, 8));
  for (let side = -1; side <= 1; side += 2) {
    addMesh(rider, rLegGeo, pal.gold, side * 0.28, -0.08, 0.06, -0.28, 0, side * 0.34);
    addMesh(rider, sph, pal.goldBright, side * 0.34, -0.28, 0.16, 0, 0, 0, 0.085, 0.075, 0.14);
  }

  const riderTorso = addGroup(rider, 0, 0.14, 0);
  // Sculpted golden plate cuirass + royal team surcoat
  const prCuirassGeo = cachedGeo('pr_cuirass', () =>
    makeLathe(
      [
        [0.21, 0.0],
        [0.26, 0.18],
        [0.29, 0.38],
        [0.23, 0.48],
        [0.15, 0.52],
      ],
      12
    )
  );
  addMesh(riderTorso, prCuirassGeo, pal.gold, 0, 0, 0, 0, 0, 0, 1.02, 1.0, 0.88);
  addMesh(riderTorso, cyl, pal.clothBright, 0, 0.24, 0.22, 0, 0, 0, 0.11, 0.34, 0.045);
  // Short royal capelet fluttering behind shoulders
  const prCape = addGroup(riderTorso, 0, 0.46, -0.22, 0.28, 0, 0);
  const prCapeGeo = cachedGeo('pr_cape', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.24, 0);
    s.lineTo(0.24, 0);
    s.lineTo(0.32, -0.58);
    s.lineTo(0, -0.66);
    s.lineTo(-0.32, -0.58);
    s.closePath();
    return makeExtrude(s, 0.028, 0.008, 0.008, 1);
  });
  addMesh(prCape, prCapeGeo, pal.cloth);

  // Prince Head with Proud Beard & Tall Plumed Golden Royal Helmet (world top ~2.55u!)
  const riderHead = addGroup(riderTorso, 0, 0.54, 0.02);
  addMesh(riderHead, sph, pal.skin, 0, 0.19, 0.01, 0, 0, 0, 0.165, 0.185, 0.175);
  addEyePair(riderHead, pal, 0.205, 0.16, 0.064, 0.028, pal.hairBrown, 0.22);
  addMesh(riderHead, sph, pal.skinNose, 0, 0.165, 0.185, 0, 0, 0, 0.028, 0.032, 0.036);
  // Trim goatee & royal mustache
  addMesh(riderHead, sph, pal.hairBrown, 0, 0.085, 0.145, 0, 0, 0, 0.085, 0.065, 0.078);
  const prHelmGeo = cachedGeo('pr_helm', () =>
    makeLathe(
      [
        [0.205, 0.0],
        [0.212, 0.12],
        [0.185, 0.24],
        [0.11, 0.30],
        [0.02, 0.32],
      ],
      12
    )
  );
  addMesh(riderHead, prHelmGeo, pal.goldBright, 0, 0.20, -0.01);
  addMesh(riderHead, cachedGeo('pr_hband', () => new THREE.TorusGeometry(0.205, 0.022, 6, 14)), pal.gold, 0, 0.22, -0.01, Math.PI * 0.5, 0, 0);
  // Tall sweeping royal feathered plume!
  const prPlumeGeo = cachedGeo('pr_plume', () =>
    makeTaperedTube(
      [
        [0, 0.50, 0.04],
        [0, 0.68, -0.02],
        [0, 0.72, -0.18],
        [0, 0.56, -0.34],
      ],
      0.076,
      0.020,
      12,
      7
    )
  );
  addMesh(riderHead, prPlumeGeo, pal.clothBright);

  // Rider Left Arm (holding reins)
  const pArmGeo = cachedGeo('pr_arm', () => new THREE.CapsuleGeometry(0.068, 0.20, 3, 8));
  const armL = addGroup(riderTorso, 0.33, 0.44, 0.02);
  addMesh(armL, sph, pal.goldBright, 0.02, 0.02, 0, 0, 0, 0, 0.135, 0.125, 0.135);
  addMesh(armL, pArmGeo, pal.gold, 0.02, -0.16, 0.04, -0.3, 0, 0);
  addMesh(armL, sph, pal.darkLeather, 0.02, -0.32, 0.12, 0, 0, 0, 0.072, 0.072, 0.072);

  // Rider Right Arm + Iconic Long Striped Jousting Lance!
  const armR = addGroup(riderTorso, -0.33, 0.44, 0.02);
  addMesh(armR, sph, pal.goldBright, -0.02, 0.02, 0, 0, 0, 0, 0.135, 0.125, 0.135);
  addMesh(armR, pArmGeo, pal.gold, -0.02, -0.15, 0.02);
  const elR = addGroup(armR, -0.02, -0.28, 0.02);
  addMesh(elR, pArmGeo, pal.gold, 0, -0.13, 0.02);
  const handR = addGroup(elR, 0, -0.28, 0.04);
  addMesh(handR, sph, pal.goldBright, 0, 0, 0, 0, 0, 0, 0.078, 0.078, 0.078);

  // LONG STRIPED JOUSTING LANCE (~2.25u long!)
  const lance = addGroup(handR, 0, 0, 0.04, Math.PI * 0.24, 0, 0);
  // Counterweight butt + grip + conical golden vamplate hand-guard
  addMesh(lance, cyl, pal.darkWood, 0, -0.24, 0, 0, 0, 0, 0.048, 0.48, 0.048);
  addMesh(lance, cone, pal.goldBright, 0, 0.18, 0, Math.PI, 0, 0, 0.16, 0.26, 0.16);
  // Alternating gold & team-color striped tapered lance shaft!
  for (let seg = 0; seg < 6; seg++) {
    const rBot = 0.115 - seg * 0.014;
    const rTop = 0.101 - seg * 0.014;
    const segGeo = cachedGeo(`pr_lseg_${seg}`, () => new THREE.CylinderGeometry(rTop, rBot, 0.26, 8));
    addMesh(lance, segGeo, seg % 2 === 0 ? pal.clothBright : pal.goldBright, 0, 0.40 + seg * 0.25, 0);
  }
  // Gleaming steel lance tip
  addMesh(lance, cone, pal.brightSteel, 0, 1.98, 0, 0, 0, 0, 0.044, 0.34, 0.044);

  // Default noble jousting stance (lance angled proudly up ~40°, lowers dead-horizontal on charge!)
  armL.rotation.set(-0.68, 0.15, 0.10);
  armR.rotation.set(-0.48, 0, -0.14);
  elR.rotation.set(-0.45, 0, 0);

  const motion = makeMotionTracker();
  let chargeBlend = 0;

  return {
    root,
    headHeight: 2.75,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(squashRoot, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const idle = 1 - move;
      const { wind, strike } = swingPhases(u.swingAnim);

      const targetCharge = u.charging ? 1 : 0;
      chargeBlend += (targetCharge - chargeBlend) * Math.min(1, safeDt * 12);

      // Dynamic 4-leg warhorse gallop (stretches longer & faster during charge!)
      const amp = (0.72 + chargeBlend * 0.34) * move;
      const flS = Math.sin(wp);
      const frS = Math.sin(wp + 0.55);
      const blS = Math.sin(wp + 2.45);
      const brS = Math.sin(wp + 3.00);
      steed.fl.hip.rotation.x = -flS * amp;
      steed.fr.hip.rotation.x = -frS * amp;
      steed.bl.hip.rotation.x = -blS * amp;
      steed.br.hip.rotation.x = -brS * amp;
      steed.fl.knee.rotation.x = Math.max(0, Math.cos(wp) * 0.72 * move);
      steed.fr.knee.rotation.x = Math.max(0, Math.cos(wp + 0.55) * 0.72 * move);
      steed.bl.knee.rotation.x = Math.max(0, -Math.cos(wp + 2.45) * 0.65 * move);
      steed.br.knee.rotation.x = Math.max(0, -Math.cos(wp + 3.00) * 0.65 * move);

      const breath = Math.sin(t * 2.6 + (u.id || 0)) * (0.014 + 0.010 * idle);
      mountPivot.position.y = 0.84 + Math.abs(Math.sin(wp)) * (0.10 + chargeBlend * 0.05) * move + breath;
      mountPivot.rotation.x = Math.cos(wp) * (0.09 + chargeBlend * 0.06) * move + chargeBlend * 0.08;
      steed.neck.rotation.x = -Math.cos(wp) * 0.08 * move + chargeBlend * 0.22 + Math.sin(t * 3.0 + (u.id || 0)) * 0.025;
      steed.tailPivot.rotation.x = 0.12 + move * 0.36 + chargeBlend * 0.55 + Math.sin(t * 7.0) * 0.12;

      // Prince leans forward dramatically when charging & thrusts lance on attack!
      rider.position.y = 0.34 + Math.abs(Math.cos(wp)) * 0.045 * move;
      riderTorso.rotation.x = 0.10 * move + chargeBlend * 0.36 - wind * 0.14 + strike * 0.22;
      riderTorso.rotation.y = -wind * 0.28 + strike * 0.32;
      riderHead.rotation.x = -riderTorso.rotation.x * 0.55;
      prCape.rotation.x = 0.28 + move * 0.35 + chargeBlend * 0.78 + Math.sin(t * 7.5 + (u.id || 0)) * 0.12;

      // Jousting lance lowers dead-horizontal (+Z) during charge, and jabs forward cleanly on attack!
      const baseArmX = -0.48 - wind * 0.45 + strike * 0.28;
      const chargeArmX = -1.28;
      armR.rotation.x = baseArmX * (1 - chargeBlend) + chargeArmX * chargeBlend - wind * 0.25 + strike * 0.15;
      armR.position.z = 0.02 - wind * 0.16 + strike * 0.28;
      elR.rotation.x = -0.45 * (1 - chargeBlend) + -0.15 * chargeBlend;
      lance.rotation.x = Math.PI * 0.24 * (1 - chargeBlend) + Math.PI * 0.49 * chargeBlend + strike * 0.26;

      pal.setDynamicGlow(pal.goldBright, 0.14 + chargeBlend * 1.1 + strike * 0.5);
    },
  };
}

// ============================================================================
// 4. DARK PRINCE — Dark Warhorse + Bucket-Helmed Spiked Mace & Shield (~2.50u)
// ============================================================================
function buildDarkPrince(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.03;
  const squashRoot = addGroup(root, 0, 0, 0);
  squashRoot.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  const mountPivot = addGroup(squashRoot, 0, 0.84, 0);
  const steed = buildWarhorse(mountPivot, pal, { dark: true });

  // --- Black-Iron Armored Dark Prince Rider (seated at world y=1.18) ---
  const rider = addGroup(mountPivot, 0, 0.34, -0.04);
  const rLegGeo = cachedGeo('dp_leg', () => new THREE.CapsuleGeometry(0.088, 0.28, 3, 8));
  for (let side = -1; side <= 1; side += 2) {
    addMesh(rider, rLegGeo, pal.darkIron, side * 0.28, -0.08, 0.06, -0.28, 0, side * 0.34);
    addMesh(rider, sph, pal.obsidian, side * 0.34, -0.28, 0.16, 0, 0, 0, 0.088, 0.075, 0.14);
  }

  const riderTorso = addGroup(rider, 0, 0.14, 0);
  const dpCuirassGeo = cachedGeo('dp_cuirass', () =>
    makeLathe(
      [
        [0.22, 0.0],
        [0.28, 0.18],
        [0.31, 0.40],
        [0.24, 0.49],
        [0.16, 0.54],
      ],
      10
    )
  );
  addMesh(riderTorso, dpCuirassGeo, pal.darkIron, 0, 0, 0, 0, 0, 0, 1.04, 1.0, 0.88);
  // Team-colored diagonal battle sash & tattered dark cape
  addMesh(riderTorso, cachedGeo('dp_sash', () => new THREE.CapsuleGeometry(0.048, 0.52, 2, 7)), pal.cloth, 0, 0.26, 0.24, 0.08, 0, 0.62);
  const dpCape = addGroup(riderTorso, 0, 0.46, -0.23, 0.26, 0, 0);
  const dpCapeGeo = cachedGeo('dp_cape', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.24, 0);
    s.lineTo(0.24, 0);
    s.lineTo(0.32, -0.56);
    s.lineTo(0.10, -0.46);
    s.lineTo(0, -0.64);
    s.lineTo(-0.14, -0.48);
    s.lineTo(-0.32, -0.56);
    s.closePath();
    return makeExtrude(s, 0.026, 0.008, 0.008, 1);
  });
  addMesh(dpCape, dpCapeGeo, pal.clothDeep);

  // Iconic Riveted Black-Iron Bucket Helm with T-Visor & Glowing Eyes
  const riderHead = addGroup(riderTorso, 0, 0.54, 0.02);
  const dpBucketGeo = cachedGeo('dp_bucket', () =>
    makeLathe(
      [
        [0.215, 0.0],
        [0.228, 0.14],
        [0.225, 0.36],
        [0.19, 0.44],
        [0.02, 0.46],
      ],
      10
    )
  );
  addMesh(riderHead, dpBucketGeo, pal.darkIron, 0, 0.02, 0);
  addMesh(riderHead, cachedGeo('dp_brim', () => new THREE.TorusGeometry(0.225, 0.026, 6, 12)), pal.steel, 0, 0.38, 0, Math.PI * 0.5, 0, 0);
  // T-slit visor + glowing eyes + side helmet spikes
  addMesh(riderHead, cyl, pal.socketDark, 0, 0.25, 0.12, 0, 0, 0, 0.195, 0.065, 0.16);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(riderHead, sph, pal.glow, side * 0.078, 0.25, 0.23, 0, 0, 0, 0.038, 0.024, 0.022);
    addMesh(riderHead, cone, pal.steel, side * 0.24, 0.36, 0, 0, 0, -side * 1.05, 0.045, 0.16, 0.045);
  }
  addMesh(riderHead, cone, pal.clothBright, 0, 0.54, 0, 0, 0, 0, 0.055, 0.18, 0.055);

  // LEFT ARM (+X): Bearing Visible Beveled Battle Shield (toggles off when u.shield <= 0!)
  const pArmGeo = cachedGeo('dp_arm', () => new THREE.CapsuleGeometry(0.070, 0.20, 3, 8));
  const armL = addGroup(riderTorso, 0.34, 0.44, 0.02);
  addMesh(armL, sph, pal.darkSteel, 0.02, 0.03, 0, 0, 0, 0, 0.145, 0.13, 0.145);
  addMesh(armL, cone, pal.steel, 0.12, 0.14, 0, 0, 0, -0.65, 0.042, 0.14, 0.042);
  addMesh(armL, pArmGeo, pal.darkIron, 0.02, -0.15, 0.04, -0.3, 0, 0);
  const elL = addGroup(armL, 0.02, -0.28, 0.08);
  addMesh(elL, pArmGeo, pal.darkSteel, 0, -0.12, 0.04, -0.3, 0, 0);

  // Dedicated shieldGroup so batchHeroRig batches its parts together AND .visible toggles cleanly!
  const shieldGroup = addGroup(elL, 0.12, -0.12, 0.16, 0, 0.38, 0);
  const dpShieldRimGeo = cachedGeo('dp_shield_rim', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.36);
    s.lineTo(0.28, 0.24);
    s.lineTo(0.25, -0.12);
    s.lineTo(0, -0.38);
    s.lineTo(-0.25, -0.12);
    s.lineTo(-0.28, 0.24);
    s.closePath();
    return makeExtrude(s, 0.044, 0.016, 0.016, 1);
  });
  const dpShieldFaceGeo = cachedGeo('dp_shield_face', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.31);
    s.lineTo(0.23, 0.20);
    s.lineTo(0.20, -0.10);
    s.lineTo(0, -0.32);
    s.lineTo(-0.20, -0.10);
    s.lineTo(-0.23, 0.20);
    s.closePath();
    return makeExtrude(s, 0.052, 0.014, 0.014, 1);
  });
  addMesh(shieldGroup, dpShieldRimGeo, pal.darkSteel, 0, 0, -0.01);
  addMesh(shieldGroup, dpShieldFaceGeo, pal.cloth, 0, 0, 0.01);
  addMesh(shieldGroup, sph, pal.steel, 0, 0.02, 0.055, 0, 0, 0, 0.09, 0.09, 0.05);
  addMesh(shieldGroup, cone, pal.brightSteel, 0, 0.02, 0.12, Math.PI * 0.5, 0, 0, 0.045, 0.14, 0.045);

  // RIGHT ARM (-X): Gripping Heavy Spiked Iron Mace!
  const armR = addGroup(riderTorso, -0.34, 0.44, 0.02);
  addMesh(armR, sph, pal.darkSteel, -0.02, 0.03, 0, 0, 0, 0, 0.145, 0.13, 0.145);
  addMesh(armR, cone, pal.steel, -0.12, 0.14, 0, 0, 0, 0.65, 0.042, 0.14, 0.042);
  addMesh(armR, pArmGeo, pal.darkIron, -0.02, -0.15, 0.02);
  const elR = addGroup(armR, -0.02, -0.28, 0.02);
  addMesh(elR, pArmGeo, pal.darkSteel, 0, -0.12, 0.02);
  const handR = addGroup(elR, 0, -0.26, 0.04);
  addMesh(handR, sph, pal.obsidian, 0, 0, 0, 0, 0, 0, 0.08, 0.08, 0.08);

  // Spiked Iron Mace
  const mace = addGroup(handR, 0, 0, 0.04, Math.PI * 0.34, 0, 0);
  addMesh(mace, cyl, pal.darkWood, 0, 0.30, 0, 0, 0, 0, 0.036, 0.92, 0.036);
  addMesh(mace, sph, pal.steel, 0, -0.18, 0, 0, 0, 0, 0.056, 0.056, 0.056);
  // Morningstar spiked steel head
  const maceHead = addGroup(mace, 0, 0.80, 0);
  addMesh(maceHead, getDodeca(), pal.darkSteel, 0, 0, 0, 0, 0, 0, 0.185, 0.185, 0.185);
  const mSpikes = [
    [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
    [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7],
  ];
  for (let i = 0; i < mSpikes.length; i++) {
    const [dx, dy, dz] = mSpikes[i];
    const sp = new THREE.Mesh(cone, pal.brightSteel);
    sp.scale.set(0.044, 0.16, 0.044);
    sp.position.set(dx * 0.19, dy * 0.19, dz * 0.19);
    sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    sp.castShadow = true;
    maceHead.add(sp);
  }

  // Default stance
  armL.rotation.set(-0.46, 0.25, 0.14);
  elL.rotation.set(-0.45, 0, 0);
  armR.rotation.set(-0.62, 0, -0.22);
  elR.rotation.set(-0.52, 0, 0);

  const motion = makeMotionTracker();
  let chargeBlend = 0;

  return {
    root,
    headHeight: 2.70,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(squashRoot, u, BASE_SCALE);
      // Always reflect shield break cleanly even while frozen!
      shieldGroup.visible = u && u.shield !== undefined ? u.shield > 0 : true;
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const idle = 1 - move;
      const { wind, strike } = swingPhases(u.swingAnim);

      const targetCharge = u.charging ? 1 : 0;
      chargeBlend += (targetCharge - chargeBlend) * Math.min(1, safeDt * 12);

      // Dark warhorse gallop
      const amp = (0.72 + chargeBlend * 0.32) * move;
      steed.fl.hip.rotation.x = -Math.sin(wp) * amp;
      steed.fr.hip.rotation.x = -Math.sin(wp + 0.55) * amp;
      steed.bl.hip.rotation.x = -Math.sin(wp + 2.45) * amp;
      steed.br.hip.rotation.x = -Math.sin(wp + 3.00) * amp;
      steed.fl.knee.rotation.x = Math.max(0, Math.cos(wp) * 0.72 * move);
      steed.fr.knee.rotation.x = Math.max(0, Math.cos(wp + 0.55) * 0.72 * move);
      steed.bl.knee.rotation.x = Math.max(0, -Math.cos(wp + 2.45) * 0.65 * move);
      steed.br.knee.rotation.x = Math.max(0, -Math.cos(wp + 3.00) * 0.65 * move);

      const breath = Math.sin(t * 2.6 + (u.id || 0)) * (0.014 + 0.010 * idle);
      mountPivot.position.y = 0.84 + Math.abs(Math.sin(wp)) * (0.10 + chargeBlend * 0.05) * move + breath;
      mountPivot.rotation.x = Math.cos(wp) * (0.09 + chargeBlend * 0.06) * move + chargeBlend * 0.08;
      steed.neck.rotation.x = -Math.cos(wp) * 0.08 * move + chargeBlend * 0.22;
      steed.tailPivot.rotation.x = 0.14 + move * 0.36 + chargeBlend * 0.55 + Math.sin(t * 7.2) * 0.12;

      rider.position.y = 0.34 + Math.abs(Math.cos(wp)) * 0.045 * move;
      riderTorso.rotation.x = 0.10 * move + chargeBlend * 0.32 - wind * 0.20 + strike * 0.34;
      riderTorso.rotation.y = -wind * 0.65 + strike * 0.95;
      riderHead.rotation.y = -riderTorso.rotation.y * 0.55;
      dpCape.rotation.x = 0.26 + move * 0.35 + chargeBlend * 0.75 + Math.sin(t * 7.5 + (u.id || 0)) * 0.12;

      // Shield braces forward during charge
      armL.rotation.x = -0.46 - chargeBlend * 0.45 + strike * 0.25;
      armL.rotation.y = 0.25 + chargeBlend * 0.38;

      // Spiked mace winds wide & sweeps down in a brutal 360-splash smash (or cocks forward while charging!)
      const cArmX = -0.62 * (1 - chargeBlend) + -1.35 * chargeBlend;
      armR.rotation.x = cArmX - wind * 1.65 + strike * 1.35;
      armR.rotation.y = -wind * 0.55 + strike * 0.85;
      armR.rotation.z = -0.22 - wind * 0.45 + strike * 0.38;
      elR.rotation.x = -0.52 * (1 - chargeBlend) + -0.22 * chargeBlend - wind * 0.30 + strike * 0.35;

      pal.setDynamicGlow(pal.glow, 2.0 + chargeBlend * 1.8 + strike * 0.8);
    },
  };
}

// ============================================================================
// 5. GOLEM — Towering Craggy Faceted Granite Boulder Titan (~2.90u tall)
// ============================================================================
function buildGolem(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.02;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const rock = getDodeca();
  const shard = getOcta();
  const cone = getUnitCone();

  // --- Massive Faceted Granite Legs (hip y=0.90, knee y=0.46, sole y=0) ---
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.36, 0.90, 0);
    addMesh(hip, rock, pal.granite, 0, -0.20, 0, 0.2, side * 0.4, 0, 0.26, 0.28, 0.26);
    const knee = addGroup(hip, 0, -0.44, 0);
    addMesh(knee, rock, pal.graniteDark, 0, 0.02, 0.08, 0.3, 0, 0.2, 0.22, 0.18, 0.20);
    addMesh(knee, rock, pal.granite, 0, -0.22, 0, 0, side * 0.5, 0.1, 0.26, 0.26, 0.26);
    // Flat heavy granite stomper foot at y = -0.46 (0.90 - 0.44 - 0.46 = 0!)
    addMesh(knee, rock, pal.graniteDark, 0, -0.37, 0.08, 0, 0, 0, 0.28, 0.10, 0.34);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Enormous Craggy Mountain-Like Granite Torso (y = 0.94) ---
  const torso = addGroup(body, 0, 0.94, 0);
  addMesh(torso, rock, pal.graniteDark, 0, 0.20, 0, 0.1, 0.3, 0, 0.52, 0.36, 0.46);
  addMesh(torso, rock, pal.granite, 0, 0.68, 0.02, 0.15, 0.2, 0.05, 0.78, 0.64, 0.62);
  // Broad craggy shoulder boulders jutting high
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, rock, pal.graniteLight, side * 0.52, 0.94, -0.04, 0.2, side * 0.5, side * 0.25, 0.42, 0.38, 0.40);
    addMesh(torso, rock, pal.graniteDark, side * 0.34, 0.62, 0.44, 0.1, side * 0.3, 0, 0.28, 0.26, 0.22);
  }
  // Glowing team crystal cluster bursting out of back, shoulders & chest!
  addMesh(torso, cone, pal.crystalGlow, 0, 1.48, -0.18, -0.22, 0, 0, 0.16, 0.64, 0.16);
  addMesh(torso, cone, pal.crystalGlow, 0.32, 1.38, -0.22, -0.30, 0, -0.36, 0.13, 0.54, 0.13);
  addMesh(torso, cone, pal.crystalGlow, -0.32, 1.38, -0.22, -0.30, 0, 0.36, 0.13, 0.54, 0.13);
  addMesh(torso, cone, pal.crystalGlow, 0.54, 1.24, -0.12, -0.18, 0, -0.68, 0.11, 0.42, 0.11);
  addMesh(torso, cone, pal.crystalGlow, -0.54, 1.24, -0.12, -0.18, 0, 0.68, 0.11, 0.42, 0.11);
  // Glowing chest crystal core fissures
  addMesh(torso, shard, pal.crystalGlow, 0, 0.68, 0.56, 0.1, 0.4, 0.2, 0.16, 0.24, 0.11);
  addMesh(torso, shard, pal.crystalGlow, 0.20, 0.52, 0.52, 0, 0, -0.4, 0.09, 0.16, 0.08);
  addMesh(torso, shard, pal.crystalGlow, -0.20, 0.52, 0.52, 0, 0, 0.4, 0.09, 0.16, 0.08);

  // --- Deep-Set Craggy Granite Head with Glowing Eyes ---
  const head = addGroup(torso, 0, 1.06, 0.32);
  addMesh(head, rock, pal.granite, 0, 0.16, 0.06, 0.1, 0.2, 0, 0.34, 0.32, 0.32);
  // Heavy overhanging rocky brow + jutting stone jaw
  addMesh(head, rock, pal.graniteLight, 0, 0.32, 0.18, 0, 0, 0, 0.35, 0.12, 0.24);
  addMesh(head, rock, pal.graniteDark, 0, -0.02, 0.16, 0, 0, 0, 0.28, 0.13, 0.24);
  // Twin glowing crystal eyes
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, shard, pal.crystalGlow, side * 0.125, 0.19, 0.31, 0, side * 0.2, -side * 0.18, 0.072, 0.052, 0.042);
  }

  // --- Colossal Heavy Boulder Arms & Giant Stone Fists ---
  function makeArm(side) {
    const sh = addGroup(torso, side * 0.88, 0.82, 0.04);
    addMesh(sh, rock, pal.granite, side * 0.04, -0.22, 0, 0.2, side * 0.3, 0, 0.28, 0.34, 0.28);
    const el = addGroup(sh, side * 0.06, -0.48, 0.02);
    addMesh(el, rock, pal.graniteDark, 0, -0.18, 0.04, 0.1, side * 0.4, 0, 0.30, 0.32, 0.30);
    // Massive craggy boulder fist with crystal knuckles!
    const fist = addGroup(el, 0, -0.48, 0.08);
    addMesh(fist, rock, pal.graniteLight, 0, 0, 0, 0.3, side * 0.2, 0.2, 0.35, 0.33, 0.35);
    addMesh(fist, shard, pal.crystalGlow, side * 0.14, 0.02, 0.26, 0.3, 0, 0, 0.085, 0.12, 0.085);
    return { sh, el };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);

  armL.sh.rotation.set(-0.20, 0, 0.16);
  armL.el.rotation.set(-0.34, 0, 0);
  armR.sh.rotation.set(-0.20, 0, -0.16);
  armR.el.rotation.set(-0.34, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 3.12,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 1.6 + (u.id || 0)) * (0.024 + 0.016 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      pal.setDynamicGlow(pal.crystalGlow, 1.55 + Math.sin(t * 3.0 + (u.id || 0)) * 0.45 + (wind + strike) * 1.2);

      // Slow seismic boulder stomp
      legL.hip.rotation.x = -stride * 0.40;
      legR.hip.rotation.x = stride * 0.40;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.42) + 0.06;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.42) + 0.06;

      body.position.y = Math.abs(Math.sin(wp)) * 0.08 * move + breath;
      torso.rotation.z = stride * 0.10;
      torso.rotation.x = 0.08 * move - wind * 0.34 + strike * 0.48;
      head.rotation.x = -torso.rotation.x * 0.40;

      // Twin seismic boulder fists raise & crush!
      const slamX = -wind * 2.15 + strike * 1.28;
      armL.sh.rotation.x = -0.20 + stride * 0.38 + slamX;
      armR.sh.rotation.x = -0.20 - stride * 0.38 + slamX;
      armL.sh.rotation.z = 0.16 + wind * 0.25 - strike * 0.22;
      armR.sh.rotation.z = -0.16 - wind * 0.25 + strike * 0.22;
      armL.el.rotation.x = -0.34 - wind * 0.30 + strike * 0.26;
      armR.el.rotation.x = -0.34 - wind * 0.30 + strike * 0.26;
    },
  };
}

// ============================================================================
// 6. GOLEMITE — Chunky Miniature Rocky Crystal Golem Sibling (~1.45u tall)
// ============================================================================
function buildGolemite(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.08;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const rock = getDodeca();
  const shard = getOcta();
  const cone = getUnitCone();

  // Stubby boulder legs (hip y=0.42, sole y=0)
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.20, 0.42, 0);
    addMesh(hip, rock, pal.granite, 0, -0.16, 0, 0.2, side * 0.4, 0, 0.16, 0.18, 0.16);
    addMesh(hip, rock, pal.graniteDark, 0, -0.34, 0.04, 0, 0, 0, 0.18, 0.08, 0.22);
    return hip;
  }
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // Extra-chunky compact boulder body with jutting glowing crystal spikes!
  const torso = addGroup(body, 0, 0.44, 0);
  addMesh(torso, rock, pal.granite, 0, 0.34, 0, 0.15, 0.3, 0.1, 0.46, 0.42, 0.42);
  addMesh(torso, rock, pal.graniteLight, 0, 0.56, 0.12, 0, 0, 0, 0.34, 0.16, 0.28);
  // Glowing crystal back spikes
  addMesh(torso, cone, pal.crystalGlow, 0, 0.80, -0.10, -0.22, 0, 0, 0.11, 0.42, 0.11);
  addMesh(torso, cone, pal.crystalGlow, 0.22, 0.72, -0.12, -0.26, 0, -0.45, 0.085, 0.32, 0.085);
  addMesh(torso, cone, pal.crystalGlow, -0.22, 0.72, -0.12, -0.26, 0, 0.45, 0.085, 0.32, 0.085);
  // Wide glowing eyes recessed directly into front boulder brow!
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, shard, pal.crystalGlow, side * 0.13, 0.44, 0.36, 0, side * 0.2, 0, 0.062, 0.048, 0.036);
  }

  // Chunky stone arms
  function makeArm(side) {
    const sh = addGroup(torso, side * 0.48, 0.44, 0.04);
    addMesh(sh, rock, pal.graniteDark, side * 0.04, -0.16, 0, 0.2, side * 0.3, 0, 0.17, 0.20, 0.17);
    addMesh(sh, rock, pal.graniteLight, side * 0.05, -0.38, 0.06, 0.1, 0, 0.2, 0.22, 0.21, 0.22);
    return sh;
  }
  const armL = makeArm(1);
  const armR = makeArm(-1);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 1.62,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const breath = Math.sin(t * 2.8 + (u.id || 0)) * 0.016;
      const { wind, strike } = swingPhases(u.swingAnim);

      legL.rotation.x = -stride * 0.56;
      legR.rotation.x = stride * 0.56;
      body.position.y = Math.abs(Math.sin(wp)) * 0.065 * move + breath;
      torso.rotation.z = stride * 0.14;
      torso.rotation.x = 0.10 * move - wind * 0.30 + strike * 0.44;

      const slam = -wind * 2.05 + strike * 1.25;
      armL.rotation.x = -0.22 + stride * 0.50 + slam;
      armR.rotation.x = -0.22 - stride * 0.50 + slam;
    },
  };
}

// ============================================================================
// 7. GIANT SKELETON — Towering Hooded Skull Giant Carrying a Massive Bomb (~2.70u)
// ============================================================================
function buildGiantSkeleton(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.02;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();

  const boneLegGeo = cachedGeo('gs_legbone', () => new THREE.CapsuleGeometry(0.065, 0.34, 3, 8));
  const boneArmGeo = cachedGeo('gs_armbone', () => new THREE.CapsuleGeometry(0.058, 0.30, 3, 8));

  // --- Towering Bony Legs (hip y=0.98, knee y=0.50, sole y=0) ---
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.24, 0.98, 0);
    addMesh(hip, sph, pal.bone, 0, 0, 0, 0, 0, 0, 0.095, 0.095, 0.095);
    addMesh(hip, boneLegGeo, pal.bone, 0, -0.23, 0);
    const knee = addGroup(hip, 0, -0.48, 0);
    addMesh(knee, sph, pal.boneShadow, 0, 0, 0.02, 0, 0, 0, 0.085, 0.085, 0.085);
    addMesh(knee, boneLegGeo, pal.bone, 0, -0.23, 0);
    // Heavy tattered leather wrap & giant skeletal foot at y = -0.50 (0.98 - 0.48 - 0.50 = 0!)
    addMesh(knee, sph, pal.bone, 0, -0.45, 0.09, 0, 0, 0, 0.115, 0.052, 0.22);
    return { hip, knee };
  }
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Massive Ribcage Torso & Tattered Bomber Coat (y = 1.00) ---
  const torso = addGroup(body, 0, 1.00, 0);
  addMesh(torso, sph, pal.bone, 0, 0.04, 0, 0, 0, 0, 0.32, 0.16, 0.22);
  // Tattered dark-team bomber coat skirt tails
  const coatTailGeo = cachedGeo('gs_coat', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.34, 0);
    s.lineTo(0.34, 0);
    s.lineTo(0.42, -0.52);
    s.lineTo(0.16, -0.42);
    s.lineTo(0, -0.58);
    s.lineTo(-0.18, -0.44);
    s.lineTo(-0.42, -0.52);
    s.closePath();
    return makeExtrude(s, 0.036, 0.010, 0.010, 1);
  });
  addMesh(torso, coatTailGeo, pal.furDark, 0, 0.06, -0.22, 0.12, 0, 0);
  addMesh(torso, cachedGeo('gs_belt', () => new THREE.TorusGeometry(0.32, 0.062, 6, 14)), pal.cloth, 0, 0.08, 0, Math.PI * 0.5, 0, 0, 1.02, 0.84, 1.0);
  addMesh(torso, sph, pal.gold, 0, 0.08, 0.32, 0, 0, 0, 0.09, 0.085, 0.045);

  // Thick vertebral spine + 5 giant curved ribs
  for (let v = 0; v < 5; v++) {
    addMesh(torso, sph, pal.boneShadow, 0, 0.20 + v * 0.15, -0.10, 0, 0, 0, 0.082, 0.072, 0.095);
  }
  const gsRibGeo = cachedGeo('gs_rib', () => new THREE.TorusGeometry(0.29, 0.038, 6, 12, Math.PI * 1.65));
  for (let r = 0; r < 5; r++) {
    const sc = 0.80 + r * 0.08 - (r === 4 ? 0.08 : 0);
    addMesh(torso, gsRibGeo, pal.bone, 0, 0.26 + r * 0.13, 0.03, Math.PI * 0.52, 0, Math.PI * 0.68, sc, sc * 0.84, 1.0);
  }
  addMesh(torso, sph, pal.bone, 0, 0.56, 0.25, 0, 0, 0, 0.095, 0.26, 0.05);
  // Leather bomb-strap harness across ribcage
  addMesh(torso, cachedGeo('gs_strap', () => new THREE.CapsuleGeometry(0.045, 0.78, 2, 7)), pal.leather, 0, 0.52, 0.28, 0.08, 0, -0.58);

  // --- Giant Ivory Skull with Tattered Dark Ushanka Hood & Chattering Hinged Jaw ---
  const head = addGroup(torso, 0, 0.94, 0.04);
  addMesh(head, cyl, pal.boneShadow, 0, 0.06, -0.02, 0, 0, 0, 0.07, 0.16, 0.07);
  addMesh(head, sph, pal.bone, 0, 0.36, 0.0, 0, 0, 0, 0.31, 0.31, 0.32);
  addMesh(head, sph, pal.bone, 0.16, 0.25, 0.24, 0, 0, 0, 0.115, 0.09, 0.105);
  addMesh(head, sph, pal.bone, -0.16, 0.25, 0.24, 0, 0, 0, 0.115, 0.09, 0.105);
  // Deep dark sockets + eerie team glint
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.socketDark, side * 0.12, 0.33, 0.27, 0, side * 0.2, 0, 0.092, 0.098, 0.06);
    addMesh(head, sph, pal.glow, side * 0.12, 0.33, 0.305, 0, 0, 0, 0.028, 0.028, 0.024);
  }
  addMesh(head, sph, pal.socketDark, 0, 0.23, 0.305, 0, 0, 0, 0.044, 0.062, 0.036);
  // Upper teeth + hinged jawbone
  for (let ti = -2; ti <= 2; ti++) {
    addMesh(head, cyl, pal.boneShadow, ti * 0.05, 0.13, 0.30 - Math.abs(ti) * 0.015, 0, 0, 0, 0.020, 0.06, 0.022);
  }
  const jaw = addGroup(head, 0, 0.14, 0.10);
  addMesh(jaw, sph, pal.bone, 0, -0.06, 0.14, 0, 0, 0, 0.165, 0.068, 0.165);
  addMesh(jaw, sph, pal.socketDark, 0, -0.02, 0.15, 0, 0, 0, 0.12, 0.038, 0.11);

  // Iconic Tattered Dark Hood / Ushanka Cap with Fur Brim & Ear-Flaps!
  const capGeo = cachedGeo('gs_cap', () =>
    makeLathe(
      [
        [0.35, 0.0],
        [0.36, 0.16],
        [0.32, 0.32],
        [0.18, 0.42],
        [0.02, 0.44],
      ],
      12
    )
  );
  addMesh(head, capGeo, pal.furDark, 0, 0.36, -0.02);
  addMesh(head, cachedGeo('gs_caprim', () => new THREE.TorusGeometry(0.34, 0.062, 6, 14)), pal.clothDeep, 0, 0.42, 0.0, Math.PI * 0.52, 0, 0);
  // Hanging ushanka ear-flaps
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.furDark, side * 0.34, 0.24, -0.02, 0, 0, side * 0.14, 0.085, 0.22, 0.14);
  }

  // --- Bony Arms + MASSIVE Black Iron Spherical Bomb with Glowing Sizzling Fuse! ---
  function makeArm(side) {
    const sh = addGroup(torso, side * 0.42, 0.80, 0.02);
    addMesh(sh, sph, pal.bone, 0, 0, 0, 0, 0, 0, 0.09, 0.09, 0.09);
    addMesh(sh, boneArmGeo, pal.bone, side * 0.02, -0.20, 0);
    const el = addGroup(sh, side * 0.02, -0.40, 0);
    addMesh(el, sph, pal.boneShadow, 0, 0, 0, 0, 0, 0, 0.075, 0.075, 0.075);
    addMesh(el, boneArmGeo, pal.bone, 0, -0.20, 0.02);
    const hand = addGroup(el, 0, -0.40, 0.04);
    addMesh(hand, sph, pal.bone, 0, 0, 0, 0, 0, 0, 0.105, 0.095, 0.115);
    return { sh, el, hand };
  }
  const armL = makeArm(1);
  const armR = makeArm(-1);

  // MASSIVE BLACK IRON BOMB cradled up on his right shoulder/arm!
  const bombGroup = addGroup(armR.hand, -0.04, 0.22, 0.12);
  addMesh(bombGroup, sph, pal.bombIron, 0, 0, 0, 0, 0, 0, 0.36, 0.36, 0.36);
  // Iron bomb seam band + brass fuse collar
  addMesh(bombGroup, cachedGeo('gs_bband', () => new THREE.TorusGeometry(0.36, 0.028, 5, 14)), pal.darkSteel, 0, 0, 0, Math.PI * 0.5, 0, 0);
  addMesh(bombGroup, cyl, pal.bronze, 0, 0.36, 0.02, 0.12, 0, 0, 0.105, 0.12, 0.105);
  // Curved braided rope fuse
  const fuseGeo = cachedGeo('gs_fuse', () =>
    makeTaperedTube(
      [
        [0, 0.42, 0.03],
        [0.04, 0.56, 0.08],
        [-0.04, 0.68, 0.14],
        [0.02, 0.78, 0.18],
      ],
      0.028,
      0.018,
      10,
      6
    )
  );
  addMesh(bombGroup, fuseGeo, pal.rope);
  // Sizzling animated glowing orange-gold fuse spark!
  const fuseSpark = addMesh(bombGroup, getOcta(), pal.fuseSpark, 0.02, 0.80, 0.19, 0, 0, 0, 0.105, 0.12, 0.105);
  fuseSpark.userData.dynamic = true;

  // Iconic Bomb-Carrier Rest Pose
  armL.sh.rotation.set(-0.28, 0, 0.18);
  armL.el.rotation.set(-0.48, 0, 0);
  armR.sh.rotation.set(-1.32, 0.10, -0.24);
  armR.el.rotation.set(-1.18, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 2.92,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const phaseOffset = (u.id || 0) * 1.13;
      const breath = Math.sin(t * 2.1 + phaseOffset) * (0.020 + 0.012 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Sizzling bomb spark flickers rapidly!
      const sparkPulse = 0.85 + Math.sin(t * 24.0 + phaseOffset) * 0.35;
      fuseSpark.scale.set(0.10 * sparkPulse, 0.12 * sparkPulse, 0.10 * sparkPulse);
      fuseSpark.rotation.y = t * 9.0;
      pal.setDynamicGlow(pal.fuseSpark, 2.2 + Math.sin(t * 20.0) * 0.8);

      // Heavy lumbering skeletal stride
      legL.hip.rotation.x = -stride * 0.52;
      legR.hip.rotation.x = stride * 0.52;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.52) + 0.06;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.52) + 0.06;

      body.position.y = Math.abs(Math.sin(wp)) * 0.08 * move + breath;
      torso.rotation.z = stride * 0.08;
      torso.rotation.x = 0.08 * move - wind * 0.24 + strike * 0.34;
      torso.rotation.y = stride * 0.14 + wind * 0.42 - strike * 0.56;
      head.rotation.z = Math.sin(wp * 0.5 + phaseOffset) * 0.08 * move;
      jaw.rotation.x = 0.10 + Math.abs(Math.sin(t * 6.0 + phaseOffset)) * 0.10 * move + (wind + strike) * 0.38;

      // Left bony fist delivers massive sweeping punches while right arm steadies & heaves the bomb!
      armL.sh.rotation.x = -0.28 + stride * 0.46 - wind * 2.15 + strike * 1.38;
      armL.sh.rotation.z = 0.18 + wind * 0.30 - strike * 0.24;
      armL.el.rotation.x = -0.48 - wind * 0.35 + strike * 0.35;

      armR.sh.rotation.x = -1.32 - Math.sin(wp) * 0.12 * move - wind * 0.22 + strike * 0.28;
      armR.el.rotation.x = -1.18 + strike * 0.18;
    },
  };
}

// ============================================================================
// 8. BARBARIANS — Fierce Blond Warrior with Handlebar Mustache & Broadsword (~1.90u)
// ============================================================================
function buildBarbarian(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.08;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  // --- Muscular Booted Legs (hip y=0.68, knee y=0.35, sole y=0) ---
  const thighGeo = cachedGeo('barb_thigh', () => new THREE.CapsuleGeometry(0.105, 0.20, 3, 8));
  const bootGeo = cachedGeo('barb_boot', () =>
    makeLathe(
      [
        [0.088, 0.0],
        [0.102, 0.10],
        [0.095, 0.22],
        [0.115, 0.34],
      ],
      10
    )
  );
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.175, 0.68, 0);
    addMesh(hip, thighGeo, pal.skin, 0, -0.14, 0);
    const knee = addGroup(hip, 0, -0.33, 0);
    addMesh(knee, bootGeo, pal.leather, 0, -0.35, 0);
    addMesh(knee, cachedGeo('barb_cuff', () => new THREE.TorusGeometry(0.108, 0.032, 6, 12)), pal.furWhite, 0, -0.02, 0, Math.PI * 0.5, 0, 0);
    // Sole planted at y = -0.35 (0.68 - 0.33 - 0.35 = 0!)
    addMesh(knee, sph, pal.darkLeather, 0, -0.31, 0.06, 0, 0, 0, 0.098, 0.042, 0.16);
    return { hip, knee };
  }
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Broad Muscular Bare-Chested Torso, Leather Harness & Kilt (y = 0.72) ---
  const torso = addGroup(body, 0, 0.72, 0);
  // Leather war-kilt + team waist sash
  const kiltGeo = cachedGeo('barb_kilt', () =>
    makeLathe(
      [
        [0.31, -0.26],
        [0.26, -0.10],
        [0.23, 0.04],
      ],
      12
    )
  );
  addMesh(torso, kiltGeo, pal.cloth, 0, 0, 0, 0, 0, 0, 1.04, 1.0, 0.88);
  addMesh(torso, cachedGeo('barb_belt', () => new THREE.TorusGeometry(0.245, 0.048, 6, 14)), pal.darkLeather, 0, 0.04, 0, Math.PI * 0.5, 0, 0, 1.05, 0.88, 1.0);
  addMesh(torso, cyl, pal.gold, 0, 0.04, 0.24, Math.PI * 0.5, 0, 0, 0.078, 0.036, 0.078);
  // Muscular torso + sculpted pecs + diagonal leather chest harness
  addMesh(torso, sph, pal.skin, 0, 0.30, 0.01, 0, 0, 0, 0.30, 0.30, 0.23);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, sph, pal.skin, side * 0.125, 0.36, 0.17, 0, 0, 0, 0.125, 0.10, 0.085);
  }
  addMesh(torso, cachedGeo('barb_strap', () => new THREE.CapsuleGeometry(0.036, 0.52, 2, 7)), pal.darkLeather, 0, 0.30, 0.19, 0.10, 0, 0.65);
  addMesh(torso, sph, pal.steel, 0, 0.34, 0.23, 0, 0, 0, 0.055, 0.055, 0.032);

  // --- Fierce Blond Head with Sweeping Handlebar Mustache & Horned Fur Headband ---
  const head = addGroup(torso, 0, 0.56, 0.02);
  addMesh(head, cyl, pal.skin, 0, 0.04, 0, 0, 0, 0, 0.095, 0.11, 0.095);
  addMesh(head, sph, pal.skin, 0, 0.21, 0.01, 0, 0, 0, 0.185, 0.20, 0.19);
  addEyePair(head, pal, 0.225, 0.175, 0.072, 0.032, pal.hairBlond, 0.28);
  addMesh(head, sph, pal.skinNose, 0, 0.182, 0.205, 0, 0, 0, 0.038, 0.038, 0.046);

  // ICONIC SWEEPING GOLDEN HANDLEBAR MUSTACHE!
  const stacheL = cachedGeo('barb_stache_l', () =>
    makeTaperedTube(
      [
        [0.02, 0.135, 0.195],
        [0.11, 0.125, 0.195],
        [0.19, 0.075, 0.155],
        [0.21, 0.025, 0.125],
      ],
      0.040,
      0.016,
      10,
      6
    )
  );
  const stacheR = cachedGeo('barb_stache_r', () =>
    makeTaperedTube(
      [
        [-0.02, 0.135, 0.195],
        [-0.11, 0.125, 0.195],
        [-0.19, 0.075, 0.155],
        [-0.21, 0.025, 0.125],
      ],
      0.040,
      0.016,
      10,
      6
    )
  );
  addMesh(head, stacheL, pal.hairBlond);
  addMesh(head, stacheR, pal.hairBlond);

  // Wild spiked blond crown hair + horned fur-trimmed headband!
  addMesh(head, sph, pal.hairBlond, 0, 0.30, -0.02, 0, 0, 0, 0.205, 0.15, 0.205);
  for (let i = -2; i <= 2; i++) {
    addMesh(head, cone, pal.hairBlond, i * 0.07, 0.44, -0.02 - Math.abs(i) * 0.02, -0.25, 0, -i * 0.22, 0.068, 0.20, 0.068);
  }
  addMesh(head, cachedGeo('barb_hband', () => new THREE.TorusGeometry(0.192, 0.030, 6, 14)), pal.clothBright, 0, 0.31, 0, Math.PI * 0.48, 0, 0);
  // Twin curved mini horns on headband
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, cone, pal.bone, side * 0.21, 0.39, 0.04, 0.18, 0, -side * 0.65, 0.044, 0.16, 0.044);
  }

  // --- Muscular Arms with Leather Bracers & Barbarian Broadsword ---
  const bArmGeo = cachedGeo('barb_arm', () => new THREE.CapsuleGeometry(0.078, 0.19, 3, 8));
  function makeArm(side) {
    const sh = addGroup(torso, side * 0.34, 0.46, 0.02);
    addMesh(sh, sph, pal.skin, side * 0.02, 0.02, 0, 0, 0, 0, 0.115, 0.11, 0.11);
    addMesh(sh, bArmGeo, pal.skin, side * 0.02, -0.14, 0);
    const el = addGroup(sh, side * 0.02, -0.27, 0);
    addMesh(el, bArmGeo, pal.skin, 0, -0.12, 0.02);
    addMesh(el, cyl, pal.darkLeather, 0, -0.15, 0.02, 0, 0, 0, 0.086, 0.14, 0.086);
    const hand = addGroup(el, 0, -0.26, 0.04);
    addMesh(hand, sph, pal.skin, 0, 0, 0, 0, 0, 0, 0.082, 0.08, 0.085);
    return { sh, el, hand };
  }
  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Chunky Notched Barbarian Broadsword
  const sword = addGroup(armR.hand, 0, -0.01, 0.04, Math.PI * 0.36, 0, 0);
  addMesh(sword, cyl, pal.darkLeather, 0, -0.06, 0, 0, 0, 0, 0.032, 0.22, 0.032);
  addMesh(sword, sph, pal.steel, 0, -0.18, 0, 0, 0, 0, 0.052, 0.052, 0.052);
  addMesh(sword, cachedGeo('barb_guard', () => new THREE.CapsuleGeometry(0.028, 0.26, 2, 7)), pal.darkSteel, 0, 0.07, 0, 0, 0, Math.PI * 0.5);
  const bBladeGeo = cachedGeo('barb_blade', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.068, 0);
    s.lineTo(0.068, 0);
    s.lineTo(0.082, 0.64);
    s.lineTo(0, 0.84);
    s.lineTo(-0.082, 0.64);
    s.closePath();
    return makeExtrude(s, 0.022, 0.012, 0.012, 1);
  });
  addMesh(sword, bBladeGeo, pal.brightSteel, 0, 0.09, 0);
  addMesh(sword, cyl, pal.darkSteel, 0, 0.42, 0, 0, 0, 0, 0.018, 0.56, 0.026);

  armL.sh.rotation.set(-0.32, 0, 0.22);
  armL.el.rotation.set(-0.56, 0, 0);
  armR.sh.rotation.set(-0.48, 0, -0.22);
  armR.el.rotation.set(-0.50, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 2.12,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 2.9 + (u.id || 0)) * (0.015 + 0.012 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      legL.hip.rotation.x = -stride * 0.64;
      legR.hip.rotation.x = stride * 0.64;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.60) + 0.08 * idle;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.60) + 0.08 * idle;

      body.position.y = Math.abs(Math.sin(wp)) * 0.072 * move + breath;
      torso.rotation.x = 0.14 * move - wind * 0.24 + strike * 0.36;
      torso.rotation.y = stride * 0.18 - wind * 0.48 + strike * 0.58;
      head.rotation.y = -torso.rotation.y * 0.55;

      armL.sh.rotation.x = -0.32 + stride * 0.52 + strike * 0.28;
      armL.el.rotation.x = -0.56;

      // Clean fierce broadsword hack!
      armR.sh.rotation.x = -0.48 - stride * 0.42 - wind * 2.15 + strike * 1.32;
      armR.sh.rotation.z = -0.22 - wind * 0.34 + strike * 0.26;
      armR.el.rotation.x = -0.50 - wind * 0.38 + strike * 0.42;
    },
  };
}

// ============================================================================
// 9. GUARDS — Armored Skeleton Soldier with Spiked Helmet, Spear & Shield (~1.65u)
// ============================================================================
function buildGuard(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.12;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  const boneGeo = cachedGeo('grd_bone', () => new THREE.CapsuleGeometry(0.036, 0.18, 2, 7));

  // --- Armored Skeleton Legs (hip y=0.56, knee y=0.29, sole y=0) ---
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.13, 0.56, 0);
    addMesh(hip, boneGeo, pal.bone, 0, -0.13, 0);
    const knee = addGroup(hip, 0, -0.27, 0);
    addMesh(knee, sph, pal.steel, 0, 0.01, 0.03, 0, 0, 0, 0.062, 0.062, 0.058);
    addMesh(knee, cyl, pal.darkSteel, 0, -0.14, 0, 0, 0, 0, 0.062, 0.24, 0.062);
    // Iron sabaton at y = -0.29 (0.56 - 0.27 - 0.29 = 0!)
    addMesh(knee, sph, pal.darkSteel, 0, -0.255, 0.045, 0, 0, 0, 0.072, 0.036, 0.125);
    return { hip, knee };
  }
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Steel-Armored Skeleton Torso & Team Tabard (y = 0.58) ---
  const torso = addGroup(body, 0, 0.58, 0);
  const grdCuirassGeo = cachedGeo('grd_cuirass', () =>
    makeLathe(
      [
        [0.16, 0.0],
        [0.21, 0.16],
        [0.23, 0.34],
        [0.16, 0.44],
      ],
      10
    )
  );
  addMesh(torso, grdCuirassGeo, pal.steel, 0, 0.02, 0, 0, 0, 0, 1.0, 1.0, 0.86);
  const grdTabardGeo = cachedGeo('grd_tabard', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.11, 0);
    s.lineTo(0.11, 0);
    s.lineTo(0.13, -0.28);
    s.lineTo(0, -0.33);
    s.lineTo(-0.13, -0.28);
    s.closePath();
    return makeExtrude(s, 0.028, 0.008, 0.008, 1);
  });
  addMesh(torso, grdTabardGeo, pal.cloth, 0, 0.02, 0.16, -0.06, 0, 0);
  addMesh(torso, cachedGeo('grd_belt', () => new THREE.TorusGeometry(0.18, 0.032, 6, 12)), pal.darkLeather, 0, 0.04, 0, Math.PI * 0.5, 0, 0);

  // --- Expressive Skull Wearing Spiked Iron Guard Helmet ---
  const head = addGroup(torso, 0, 0.46, 0.01);
  addMesh(head, sph, pal.bone, 0, 0.19, 0.0, 0, 0, 0, 0.175, 0.18, 0.185);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.socketDark, side * 0.068, 0.18, 0.16, 0, 0, 0, 0.048, 0.052, 0.032);
    addMesh(head, sph, pal.glow, side * 0.068, 0.18, 0.18, 0, 0, 0, 0.016, 0.016, 0.014);
  }
  addMesh(head, sph, pal.socketDark, 0, 0.13, 0.18, 0, 0, 0, 0.024, 0.032, 0.020);
  addMesh(head, sph, pal.bone, 0, 0.07, 0.12, 0, 0, 0, 0.09, 0.04, 0.09);

  // Spiked Iron Guard Helmet with Team Crest Band
  const grdHelmGeo = cachedGeo('grd_helm', () =>
    makeLathe(
      [
        [0.215, 0.0],
        [0.205, 0.10],
        [0.185, 0.22],
        [0.11, 0.29],
        [0.02, 0.31],
      ],
      12
    )
  );
  addMesh(head, grdHelmGeo, pal.darkSteel, 0, 0.20, -0.01);
  addMesh(head, cachedGeo('grd_hrim', () => new THREE.TorusGeometry(0.21, 0.022, 6, 14)), pal.clothBright, 0, 0.23, -0.01, Math.PI * 0.5, 0, 0);
  // Prominent top helmet spike!
  addMesh(head, cone, pal.brightSteel, 0, 0.56, -0.01, 0, 0, 0, 0.048, 0.22, 0.048);

  // --- LEFT ARM (+X): Prominent Team-Crested Iron Shield (toggles on u.shield > 0!) ---
  const armL = addGroup(torso, 0.26, 0.38, 0.02);
  addMesh(armL, sph, pal.steel, 0.02, 0.02, 0, 0, 0, 0, 0.095, 0.09, 0.095);
  addMesh(armL, boneGeo, pal.bone, 0.02, -0.12, 0);
  const elL = addGroup(armL, 0.02, -0.22, 0.02);
  addMesh(elL, boneGeo, pal.bone, 0, -0.10, 0.02);

  // Dedicated shieldGroup so shield toggles cleanly when u.shield drops to 0!
  const shieldGroup = addGroup(elL, 0.09, -0.10, 0.14, 0, 0.28, 0);
  const gShieldRimGeo = cachedGeo('grd_srim', () => new THREE.CylinderGeometry(0.30, 0.30, 0.048, 12));
  const gShieldFaceGeo = cachedGeo('grd_sface', () => new THREE.CylinderGeometry(0.25, 0.25, 0.056, 12));
  addMesh(shieldGroup, gShieldRimGeo, pal.darkSteel, 0, 0, 0, Math.PI * 0.5, 0, 0);
  addMesh(shieldGroup, gShieldFaceGeo, pal.cloth, 0, 0, 0.008, Math.PI * 0.5, 0, 0);
  // Gold crest chevron + central iron boss spike
  addMesh(shieldGroup, cyl, pal.gold, 0, 0, 0.036, 0, 0, 0, 0.026, 0.44, 0.016);
  addMesh(shieldGroup, cyl, pal.gold, 0, 0, 0.036, 0, 0, Math.PI * 0.5, 0.026, 0.44, 0.016);
  addMesh(shieldGroup, sph, pal.goldBright, 0, 0, 0.048, 0, 0, 0, 0.082, 0.082, 0.048);
  addMesh(shieldGroup, cone, pal.brightSteel, 0, 0, 0.10, Math.PI * 0.5, 0, 0, 0.036, 0.10, 0.036);

  // --- RIGHT ARM (-X): Gripping Long Tipped Royal Spear ---
  const armR = addGroup(torso, -0.26, 0.38, 0.02);
  addMesh(armR, sph, pal.steel, -0.02, 0.02, 0, 0, 0, 0, 0.095, 0.09, 0.095);
  addMesh(armR, boneGeo, pal.bone, -0.02, -0.12, 0);
  const elR = addGroup(armR, -0.02, -0.22, 0.02);
  addMesh(elR, boneGeo, pal.bone, 0, -0.10, 0.02);
  const handR = addGroup(elR, 0, -0.20, 0.04);
  addMesh(handR, sph, pal.bone, 0, 0, 0, 0, 0, 0, 0.058, 0.058, 0.062);

  // Long Tipped Spear pointing forward along +Z!
  const spear = addGroup(handR, 0, 0, 0.02, Math.PI * 0.44, 0, 0);
  addMesh(spear, cyl, pal.wood, 0, 0.34, 0, 0, 0, 0, 0.024, 1.38, 0.024);
  addMesh(spear, cyl, pal.gold, 0, 1.00, 0, 0, 0, 0, 0.036, 0.08, 0.036);
  const spearTipGeo = cachedGeo('grd_stip', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.068, 0.10);
    s.lineTo(0, 0.38);
    s.lineTo(-0.068, 0.10);
    s.closePath();
    return makeExtrude(s, 0.016, 0.008, 0.008, 1);
  });
  addMesh(spear, spearTipGeo, pal.brightSteel, 0, 1.04, 0);

  // Disciplined Phalanx Guard Stance
  armL.rotation.set(-0.42, 0.25, 0.10);
  elL.rotation.set(-0.48, 0, 0);
  armR.rotation.set(-0.55, 0, -0.12);
  elR.rotation.set(-0.42, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 1.88,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      shieldGroup.visible = u && u.shield !== undefined ? u.shield > 0 : true;
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 3.0 + (u.id || 0)) * (0.012 + 0.010 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      legL.hip.rotation.x = -stride * 0.62;
      legR.hip.rotation.x = stride * 0.62;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.60) + 0.08 * idle;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.60) + 0.08 * idle;

      body.position.y = Math.abs(Math.sin(wp)) * 0.064 * move + breath;
      torso.rotation.x = 0.12 * move - wind * 0.16 + strike * 0.22;
      torso.rotation.y = stride * 0.16 - wind * 0.36 + strike * 0.44;
      head.rotation.y = -torso.rotation.y * 0.55;

      // Shield braces forward cleanly
      armL.rotation.x = -0.42 + stride * 0.18 - strike * 0.18;

      // Crisp snapped spear thrust forward along +Z!
      armR.rotation.x = -0.55 - stride * 0.24 + wind * 0.48 - strike * 0.62;
      armR.position.z = 0.02 - wind * 0.14 + strike * 0.26;
      elR.rotation.x = -0.42 - wind * 0.38 + strike * 0.34;
    },
  };
}

// ============================================================================
// 10. BANDIT — Sleek Dark-Hooded Masked Rogue with Cape & Club (~1.78u tall)
// ============================================================================
function buildBandit(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.12;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();

  // --- Lithe Agile Rogue Legs (hip y=0.66, knee y=0.34, sole y=0) ---
  const thighGeo = cachedGeo('bnd_thigh', () => new THREE.CapsuleGeometry(0.080, 0.20, 3, 8));
  const bootGeo = cachedGeo('bnd_boot', () =>
    makeLathe(
      [
        [0.068, 0.0],
        [0.078, 0.12],
        [0.088, 0.26],
        [0.098, 0.34],
      ],
      10
    )
  );
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.135, 0.66, 0);
    addMesh(hip, thighGeo, pal.obsidian, 0, -0.14, 0);
    const knee = addGroup(hip, 0, -0.32, 0);
    addMesh(knee, bootGeo, pal.darkLeather, 0, -0.34, 0);
    addMesh(knee, sph, pal.obsidian, 0, -0.305, 0.055, 0, 0, 0, 0.076, 0.036, 0.138);
    return { hip, knee };
  }
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Sleek Dark-Hooded Rogue Torso & Articulated Flowing Cape (y = 0.68) ---
  const torso = addGroup(body, 0, 0.68, 0);
  const bndTunicGeo = cachedGeo('bnd_tunic', () =>
    makeLathe(
      [
        [0.24, -0.22],
        [0.18, 0.02],
        [0.20, 0.24],
        [0.22, 0.42],
        [0.15, 0.50],
      ],
      12
    )
  );
  addMesh(torso, bndTunicGeo, pal.darkIron, 0, 0, 0, 0, 0, 0, 1.0, 1.0, 0.85);
  addMesh(torso, cachedGeo('bnd_belt', () => new THREE.TorusGeometry(0.19, 0.034, 6, 14)), pal.leather, 0, 0.04, 0, Math.PI * 0.5, 0, 0);
  addMesh(torso, cachedGeo('bnd_strap', () => new THREE.CapsuleGeometry(0.028, 0.42, 2, 7)), pal.emerald, 0, 0.26, 0.16, 0.06, 0, 0.62);

  // Articulated 2-Segment Flowing Team/Emerald Rogue Cape (streams straight back during dash!)
  const cape1 = addGroup(torso, 0, 0.46, -0.17, 0.26, 0, 0);
  const cape1Geo = cachedGeo('bnd_cape1', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.22, 0);
    s.lineTo(0.22, 0);
    s.lineTo(0.28, -0.40);
    s.lineTo(-0.28, -0.40);
    s.closePath();
    return makeExtrude(s, 0.022, 0.008, 0.008, 1);
  });
  const cape2Geo = cachedGeo('bnd_cape2', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.28, 0);
    s.lineTo(0.28, 0);
    s.lineTo(0.32, -0.42);
    s.lineTo(0, -0.50);
    s.lineTo(-0.32, -0.42);
    s.closePath();
    return makeExtrude(s, 0.020, 0.008, 0.008, 1);
  });
  addMesh(cape1, cape1Geo, pal.cloth);
  const cape2 = addGroup(cape1, 0, -0.38, 0, 0.16, 0, 0);
  addMesh(cape2, cape2Geo, pal.emerald);

  // --- Masked Rogue Face & Sculpted Pointed Dark Hood ---
  const head = addGroup(torso, 0, 0.50, 0.02);
  addMesh(head, sph, pal.skin, 0, 0.18, 0.01, 0, 0, 0, 0.155, 0.175, 0.165);
  // Iconic Dark Bandit Domino Eye-Mask across eyes!
  addMesh(head, cachedGeo('bnd_mask', () => new THREE.CapsuleGeometry(0.036, 0.16, 2, 7)), pal.obsidian, 0, 0.20, 0.145, 0, 0, Math.PI * 0.5, 1.0, 1.0, 0.75);
  addEyePair(head, pal, 0.20, 0.172, 0.058, 0.024, null, 0, pal.glow);
  // Silver-white rogue bangs peeking from hood
  addMesh(head, sph, pal.hairSilver, 0.08, 0.26, 0.13, 0, 0, -0.4, 0.08, 0.045, 0.06);
  // Sleek Pointed Dark Hood with emerald/team collar rim
  const hoodGeo = cachedGeo('bnd_hood', () =>
    makeLathe(
      [
        [0.215, 0.0],
        [0.225, 0.14],
        [0.20, 0.28],
        [0.12, 0.36],
        [0.02, 0.39],
      ],
      12
    )
  );
  addMesh(head, hoodGeo, pal.clothDeep, 0, 0.12, -0.04, -0.14, 0, 0);
  // Swept pointed hood tail behind head
  addMesh(head, getUnitCone(), pal.clothDeep, 0, 0.32, -0.24, -1.25, 0, 0, 0.12, 0.28, 0.12);
  addMesh(head, cachedGeo('bnd_hcollar', () => new THREE.TorusGeometry(0.195, 0.034, 6, 14)), pal.emerald, 0, 0.06, 0, Math.PI * 0.52, 0, 0);

  // --- Agile Arms & Iron-Bound Rogue Club ---
  const bndArmGeo = cachedGeo('bnd_arm', () => new THREE.CapsuleGeometry(0.056, 0.18, 2, 7));
  const armL = addGroup(torso, 0.24, 0.42, 0.02);
  addMesh(armL, bndArmGeo, pal.darkIron, 0.01, -0.12, 0);
  const elL = addGroup(armL, 0.01, -0.23, 0);
  addMesh(elL, bndArmGeo, pal.darkLeather, 0, -0.11, 0.02);
  addMesh(elL, sph, pal.obsidian, 0, -0.22, 0.04, 0, 0, 0, 0.058, 0.058, 0.058);

  const armR = addGroup(torso, -0.24, 0.42, 0.02);
  addMesh(armR, bndArmGeo, pal.darkIron, -0.01, -0.12, 0);
  const elR = addGroup(armR, -0.01, -0.23, 0);
  addMesh(elR, bndArmGeo, pal.darkLeather, 0, -0.11, 0.02);
  const handR = addGroup(elR, 0, -0.22, 0.04);
  addMesh(handR, sph, pal.obsidian, 0, 0, 0, 0, 0, 0, 0.060, 0.060, 0.060);

  // Iron-Bound Wooden Club
  const club = addGroup(handR, 0, 0, 0.04, Math.PI * 0.34, 0, 0);
  const clubGeo = cachedGeo('bnd_club', () =>
    makeLathe(
      [
        [0.026, -0.12],
        [0.030, 0.12],
        [0.052, 0.40],
        [0.072, 0.64],
        [0.062, 0.74],
        [0.015, 0.77],
      ],
      10
    )
  );
  addMesh(club, clubGeo, pal.wood, 0, 0, 0);
  addMesh(club, cachedGeo('bnd_cband1', () => new THREE.TorusGeometry(0.066, 0.016, 5, 10)), pal.darkSteel, 0, 0.60, 0, Math.PI * 0.5, 0, 0);
  addMesh(club, cachedGeo('bnd_cband2', () => new THREE.TorusGeometry(0.056, 0.014, 5, 10)), pal.darkSteel, 0, 0.44, 0, Math.PI * 0.5, 0, 0);

  armL.rotation.set(-0.34, 0.18, 0.18);
  elL.rotation.set(-0.55, 0, 0);
  armR.rotation.set(-0.46, -0.10, -0.18);
  elR.rotation.set(-0.50, 0, 0);

  const motion = makeMotionTracker();
  let dashBlend = 0;

  return {
    root,
    headHeight: 1.98,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 3.2 + (u.id || 0)) * (0.012 + 0.010 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      const targetDash = u.dashing ? 1 : 0;
      dashBlend += (targetDash - dashBlend) * Math.min(1, safeDt * 18);

      // Predatory sprint; during u.dashing leans super low into an aerodynamic blur!
      const legAmp = 0.68 + dashBlend * 0.35;
      legL.hip.rotation.x = -stride * legAmp - dashBlend * 0.25;
      legR.hip.rotation.x = stride * legAmp + dashBlend * 0.45;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.66) + dashBlend * 0.42;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.66) + dashBlend * 0.55;

      body.position.y = Math.abs(Math.sin(wp)) * 0.068 * move + breath - dashBlend * 0.16;
      torso.rotation.x = 0.18 * move + dashBlend * 0.92 - wind * 0.20 + strike * 0.32;
      torso.rotation.y = stride * 0.18 - wind * 0.55 + strike * 0.72;
      head.rotation.x = -torso.rotation.x * 0.72;
      head.rotation.y = -torso.rotation.y * 0.50;

      // Cape whips flat behind her in the wind during dash!
      const capeSpeed = 5.5 + move * 4.5 + dashBlend * 12.0;
      cape1.rotation.x = 0.26 + move * 0.30 + dashBlend * 0.85 + Math.sin(t * capeSpeed) * 0.10;
      cape2.rotation.x = 0.16 + dashBlend * 0.22 + Math.sin(t * capeSpeed - 1.2) * 0.14;

      // Left arm trails aerodynamically back during dash
      armL.rotation.x = (-0.34 + stride * 0.55) * (1 - dashBlend) + 1.05 * dashBlend;
      armL.rotation.z = 0.18 + dashBlend * 0.35;

      // Right club arm trails back ready to strike during dash, snaps explosively on swing!
      const baseArmR = -0.46 - stride * 0.45;
      armR.rotation.x = baseArmR * (1 - dashBlend) + 0.88 * dashBlend - wind * 2.05 + strike * 1.42;
      armR.rotation.z = -0.18 - dashBlend * 0.25 - wind * 0.32 + strike * 0.28;
      elR.rotation.x = -0.50 * (1 - dashBlend) + -0.20 * dashBlend - wind * 0.35 + strike * 0.40;
    },
  };
}

// ============================================================================
// 11. GOBLIN GANG — Mischievous Pointy-Eared Green Goblin Raider (~1.35u tall)
// ============================================================================
function buildGoblin(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.16;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const cone = getUnitCone();

  const gLegGeo = cachedGeo('gob_leg', () => new THREE.CapsuleGeometry(0.052, 0.14, 2, 7));

  // --- Hunched Nimble Goblin Legs (hip y=0.44, knee y=0.23, sole y=0) ---
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.115, 0.44, 0);
    addMesh(hip, gLegGeo, pal.goblinGreen, 0, -0.10, 0);
    const knee = addGroup(hip, 0, -0.21, 0);
    addMesh(knee, gLegGeo, pal.goblinGreen, 0, -0.10, 0);
    // Nimble sandal/goblin foot at y = -0.23 (0.44 - 0.21 - 0.23 = 0!)
    addMesh(knee, sph, pal.leather, 0, -0.20, 0.045, 0, 0, 0, 0.062, 0.030, 0.115);
    return { hip, knee };
  }
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Lean Mischievous Torso in Leather Loincloth/Vest (y = 0.46) ---
  const torso = addGroup(body, 0, 0.46, 0);
  addMesh(torso, sph, pal.goblinGreen, 0, 0.20, 0.01, 0, 0, 0, 0.175, 0.20, 0.145);
  // Leather loincloth + ragged leather vest + team sash
  addMesh(torso, cyl, pal.leather, 0, 0.04, 0, 0, 0, 0, 0.165, 0.14, 0.145);
  addMesh(torso, cachedGeo('gob_vest', () => new THREE.CapsuleGeometry(0.040, 0.30, 2, 7)), pal.darkLeather, 0.08, 0.22, 0.08, 0.1, 0, 0.3);
  addMesh(torso, cachedGeo('gob_vest', () => new THREE.CapsuleGeometry(0.040, 0.30, 2, 7)), pal.darkLeather, -0.08, 0.22, 0.08, 0.1, 0, -0.3);
  addMesh(torso, cachedGeo('gob_belt', () => new THREE.TorusGeometry(0.16, 0.030, 5, 12)), pal.clothBright, 0, 0.06, 0, Math.PI * 0.5, 0, 0);

  // --- Iconic Pointy-Eared Goblin Head with Fierce Yellow Eyes & Grinning Jaw ---
  const head = addGroup(torso, 0, 0.38, 0.03);
  addMesh(head, sph, pal.goblinGreen, 0, 0.19, 0.01, 0, 0, 0, 0.195, 0.185, 0.19);
  // Fierce glowing yellow eyes & mischievous dark brows!
  addEyePair(head, pal, 0.20, 0.175, 0.072, 0.040, pal.darkLeather, 0.34, pal.eyeYellow);
  // Long pointed mischievous goblin nose!
  addMesh(head, cone, pal.goblinLight, 0, 0.16, 0.24, Math.PI * 0.56, 0, 0, 0.048, 0.16, 0.048);
  // Wide toothy mischievous grin
  addMesh(head, sph, pal.socketDark, 0, 0.095, 0.165, 0, 0, 0, 0.095, 0.036, 0.045);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, cone, pal.bone, side * 0.055, 0.095, 0.195, 0, 0, 0, 0.016, 0.036, 0.016);
  }
  // HUGE SWEPT-BACK POINTY GOBLIN EARS!
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, cone, pal.goblinLight, side * 0.27, 0.22, -0.04, -0.25, -side * 0.25, -side * 1.18, 0.068, 0.28, 0.052);
  }
  // Team-colored knotted raider headband!
  addMesh(head, cachedGeo('gob_hband', () => new THREE.TorusGeometry(0.195, 0.028, 5, 14)), pal.clothBright, 0, 0.29, 0, Math.PI * 0.48, 0, 0);

  // --- Arms with Jagged Steel Dagger (Right) & Off-Hand Short-Spear/Poise (Left) ---
  const gArmGeo = cachedGeo('gob_arm', () => new THREE.CapsuleGeometry(0.044, 0.14, 2, 7));
  const armL = addGroup(torso, 0.21, 0.32, 0.02);
  addMesh(armL, gArmGeo, pal.goblinGreen, 0.01, -0.10, 0);
  addMesh(armL, cyl, pal.cloth, 0.01, -0.16, 0.02, 0, 0, 0, 0.052, 0.06, 0.052);
  addMesh(armL, sph, pal.goblinLight, 0.01, -0.22, 0.03, 0, 0, 0, 0.052, 0.05, 0.055);

  const armR = addGroup(torso, -0.21, 0.32, 0.02);
  addMesh(armR, gArmGeo, pal.goblinGreen, -0.01, -0.10, 0);
  addMesh(armR, cyl, pal.cloth, -0.01, -0.16, 0.02, 0, 0, 0, 0.052, 0.06, 0.052);
  const handR = addGroup(armR, -0.01, -0.22, 0.03);
  addMesh(handR, sph, pal.goblinLight, 0, 0, 0, 0, 0, 0, 0.054, 0.052, 0.056);

  // Jagged Forged Goblin Dagger
  const dagger = addGroup(handR, 0, 0, 0.02, Math.PI * 0.40, 0, 0);
  addMesh(dagger, cyl, pal.darkLeather, 0, -0.04, 0, 0, 0, 0, 0.022, 0.14, 0.022);
  const jagGeo = cachedGeo('gob_dagger', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.034, 0);
    s.lineTo(0.038, 0);
    s.lineTo(0.062, 0.18);
    s.lineTo(0.026, 0.24);
    s.lineTo(0.054, 0.34);
    s.lineTo(0, 0.50);
    s.lineTo(-0.045, 0.28);
    s.closePath();
    return makeExtrude(s, 0.014, 0.006, 0.006, 1);
  });
  addMesh(dagger, jagGeo, pal.brightSteel, 0, 0.04, 0);

  armL.rotation.set(-0.40, 0, 0.24);
  armR.rotation.set(-0.52, 0, -0.24);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 1.54,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const phaseOffset = (u.id || 0) * 1.49;
      const breath = Math.sin(t * 3.8 + phaseOffset) * (0.012 + 0.010 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Frantic hunched goblin scamper
      legL.hip.rotation.x = -stride * 0.78;
      legR.hip.rotation.x = stride * 0.78;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.80) + 0.12 * idle;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.80) + 0.12 * idle;

      body.position.y = Math.abs(Math.sin(wp)) * 0.078 * move + breath;
      torso.rotation.x = 0.24 * move - wind * 0.22 + strike * 0.34;
      torso.rotation.y = stride * 0.24 - wind * 0.42 + strike * 0.56;
      head.rotation.z = Math.sin(wp * 0.5 + phaseOffset) * 0.10 * move + Math.sin(t * 5.0 + phaseOffset) * 0.04;

      armL.rotation.x = -0.40 + stride * 0.68;
      armR.rotation.x = -0.52 - stride * 0.56 - wind * 1.98 + strike * 1.38;
      armR.rotation.z = -0.24 - wind * 0.28 + strike * 0.22;
    },
  };
}

// ============================================================================
// 12. BOWLER — Bulky Purple-Skinned Giant Carrying Massive Craggy Boulder (~2.40u)
// ============================================================================
function buildBowler(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.04;
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();
  const rock = getDodeca();

  // --- Wide Stout Purple Giant Legs (hip y=0.74, knee y=0.38, sole y=0) ---
  const bLegGeo = cachedGeo('bwl_leg', () => new THREE.CapsuleGeometry(0.145, 0.14, 3, 8));
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.29, 0.74, 0);
    addMesh(hip, bLegGeo, pal.bowlerPurple, 0, -0.17, 0);
    const knee = addGroup(hip, 0, -0.36, 0);
    addMesh(knee, bLegGeo, pal.bowlerPurple, 0, -0.15, 0);
    // Wide leather sandal & giant purple foot at y = -0.38 (0.74 - 0.36 - 0.38 = 0!)
    addMesh(knee, sph, pal.darkLeather, 0, -0.335, 0.07, 0, 0, 0, 0.175, 0.045, 0.24);
    addMesh(knee, sph, pal.bowlerPurple, 0, -0.295, 0.10, 0, 0, 0, 0.155, 0.068, 0.20);
    return { hip, knee };
  }
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Huge Jovial Round Potbelly Purple Giant Torso (y = 0.76) ---
  const torso = addGroup(body, 0, 0.76, 0);
  // Team-colored giant loincloth kilt
  const bwlKiltGeo = cachedGeo('bwl_kilt', () =>
    makeLathe(
      [
        [0.54, -0.24],
        [0.52, 0.04],
        [0.48, 0.16],
      ],
      12
    )
  );
  addMesh(torso, bwlKiltGeo, pal.cloth, 0, 0, 0, 0, 0, 0, 1.04, 1.0, 0.94);
  addMesh(torso, cachedGeo('bwl_belt', () => new THREE.TorusGeometry(0.51, 0.062, 6, 14)), pal.darkLeather, 0, 0.12, 0, Math.PI * 0.5, 0, 0, 1.04, 0.94, 1.0);
  // Huge jovial potbelly & broad hunched giant shoulders
  addMesh(torso, sph, pal.bowlerPurple, 0, 0.44, 0.08, 0, 0, 0, 0.58, 0.52, 0.52);
  addMesh(torso, sph, pal.bowlerPurple, 0, 0.74, -0.02, 0, 0, 0, 0.52, 0.36, 0.42);
  // Diagonal leather shoulder harness
  addMesh(torso, cachedGeo('bwl_strap', () => new THREE.CapsuleGeometry(0.052, 0.92, 2, 7)), pal.leather, 0, 0.54, 0.38, 0.16, 0, -0.65);

  // --- Big Jovial Purple Head with Big Eyebrows, Bulbous Nose & Braided Beard ---
  const head = addGroup(torso, 0, 0.94, 0.08);
  addMesh(head, sph, pal.bowlerPurple, 0, 0.28, 0.02, 0, 0, 0, 0.30, 0.32, 0.29);
  addMesh(head, sph, pal.bowlerPurple, 0, 0.16, 0.08, 0, 0, 0, 0.28, 0.18, 0.24);
  // Big ears
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.bowlerLight, side * 0.30, 0.28, 0.0, 0, 0, side * 0.2, 0.072, 0.11, 0.068);
  }
  // Prominent thick bushy eyebrows & expressive jolly eyes
  addEyePair(head, pal, 0.32, 0.275, 0.105, 0.044, pal.bowlerBeard, 0.12);
  // Extra-thick jovial brow ridge pads
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.bowlerBeard, side * 0.11, 0.39, 0.29, 0, 0, side * 0.16, 0.095, 0.044, 0.055);
  }
  // Big bulbous rosy-purple nose
  addMesh(head, sph, pal.bowlerLight, 0, 0.25, 0.33, 0, 0, 0, 0.085, 0.072, 0.088);
  // Wide jovial grin + braided beard hanging down!
  addMesh(head, sph, pal.eyeWhite, 0, 0.15, 0.28, 0, 0, 0, 0.11, 0.036, 0.042);
  const beardGeo = cachedGeo('bwl_beard', () =>
    makeTaperedTube(
      [
        [0, 0.10, 0.25],
        [0, -0.06, 0.28],
        [0, -0.22, 0.24],
        [0, -0.34, 0.20],
      ],
      0.115,
      0.038,
      10,
      7
    )
  );
  addMesh(head, beardGeo, pal.bowlerBeard);
  addMesh(head, cyl, pal.gold, 0, -0.24, 0.23, 0.2, 0, 0, 0.068, 0.048, 0.068);
  // Side muttonchops & top hair tuft
  addMesh(head, sph, pal.bowlerBeard, 0.17, 0.14, 0.16, 0, 0, 0, 0.11, 0.12, 0.11);
  addMesh(head, sph, pal.bowlerBeard, -0.17, 0.14, 0.16, 0, 0, 0, 0.11, 0.12, 0.11);
  addMesh(head, getUnitCone(), pal.bowlerBeard, 0, 0.62, -0.02, -0.25, 0, 0, 0.08, 0.16, 0.08);

  // --- Thick Muscular Purple Arms Cradling a MASSIVE Craggy Stone Boulder! ---
  const bArmGeo = cachedGeo('bwl_arm', () => new THREE.CapsuleGeometry(0.145, 0.28, 3, 8));
  function makeArm(side) {
    const sh = addGroup(torso, side * 0.56, 0.72, 0.06);
    addMesh(sh, sph, pal.bowlerPurple, 0, 0.02, 0, 0, 0, 0, 0.19, 0.18, 0.18);
    addMesh(sh, bArmGeo, pal.bowlerPurple, side * 0.04, -0.22, 0.04);
    const el = addGroup(sh, side * 0.04, -0.42, 0.08);
    addMesh(el, bArmGeo, pal.bowlerPurple, 0, -0.18, 0.08, -0.45, 0, 0);
    addMesh(el, cyl, pal.leather, 0, -0.24, 0.12, -0.45, 0, 0, 0.15, 0.12, 0.15);
    addMesh(el, sph, pal.bowlerLight, -side * 0.06, -0.34, 0.20, 0, 0, 0, 0.155, 0.15, 0.155);
    return { sh, el };
  }
  const armL = makeArm(1);
  const armR = makeArm(-1);

  // MASSIVE CRAGGY STONE BOULDER held right in front of his belly (heaved forward on u.swingAnim!)
  const boulderPivot = addGroup(torso, 0, 0.36, 0.78);
  addMesh(boulderPivot, rock, pal.granite, 0, 0, 0, 0.2, 0.4, 0.1, 0.44, 0.42, 0.44);
  addMesh(boulderPivot, rock, pal.graniteLight, 0.14, 0.12, 0.12, 0.5, 0.1, 0.3, 0.24, 0.22, 0.24);
  addMesh(boulderPivot, rock, pal.graniteDark, -0.16, -0.10, 0.14, 0.1, 0.6, 0.2, 0.22, 0.20, 0.22);

  // Default cradling stance
  armL.sh.rotation.set(-0.55, 0.35, 0.14);
  armL.el.rotation.set(-0.55, 0, -0.25);
  armR.sh.rotation.set(-0.55, -0.35, -0.14);
  armR.el.rotation.set(-0.55, 0, 0.25);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 2.62,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(body, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 2.2 + (u.id || 0)) * (0.022 + 0.014 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Heavy jolly waddling stride
      legL.hip.rotation.x = -stride * 0.48;
      legR.hip.rotation.x = stride * 0.48;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.48) + 0.08;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.48) + 0.08;

      body.position.y = Math.abs(Math.sin(wp)) * 0.075 * move + breath;
      torso.rotation.z = stride * 0.09;
      torso.rotation.x = 0.06 * move - wind * 0.30 + strike * 0.46;
      head.rotation.x = -torso.rotation.x * 0.55 + Math.sin(t * 2.0 + (u.id || 0)) * 0.035;

      // Two-handed bowling heave: pulls boulder low & back on windup, heaves straight forward on strike!
      armL.sh.rotation.x = -0.55 + stride * 0.14 + wind * 0.48 - strike * 1.15;
      armR.sh.rotation.x = -0.55 - stride * 0.14 + wind * 0.48 - strike * 1.15;
      armL.sh.rotation.y = 0.35 - strike * 0.25;
      armR.sh.rotation.y = -0.35 + strike * 0.25;
      armL.el.rotation.x = -0.55 - wind * 0.20 + strike * 0.42;
      armR.el.rotation.x = -0.55 - wind * 0.20 + strike * 0.42;

      // Boulder moves back into windup, surges forward on heave, then regrows cleanly into his arms!
      boulderPivot.position.z = 0.78 - wind * 0.26 + strike * 0.52;
      boulderPivot.position.y = 0.36 - wind * 0.16 + strike * 0.08 + Math.abs(Math.sin(wp)) * 0.04 * move;
      boulderPivot.rotation.x = wp * 0.25 + strike * 1.2;
      const bScale = u.swingAnim > 0 && u.swingAnim < 0.46 ? smoothCubic(1 - u.swingAnim / 0.46) : 1;
      boulderPivot.scale.setScalar(Math.max(0.01, bScale));
    },
  };
}

// ============================================================================
// Public Factory API
// ============================================================================
const BUILDERS = {
  pekka: buildPekka,
  mega_knight: buildMegaKnight,
  prince: buildPrince,
  dark_prince: buildDarkPrince,
  golem: buildGolem,
  golemite: buildGolemite,
  giant_skeleton: buildGiantSkeleton,
  barbarians: buildBarbarian,
  guards: buildGuard,
  bandit: buildBandit,
  goblin_gang: buildGoblin,
  bowler: buildBowler,
};

export function buildExtraMeleeRig(cardId, team = 'player') {
  const fn = BUILDERS[cardId] || buildPekka;
  const rig = fn(team);
  const origFlash = rig.setHitFlash;
  const opt = batchHeroRig(rig.root);
  rig.setHitFlash = (active) => {
    opt.setHitFlash(active);
    if (origFlash) origFlash(active);
  };
  return rig;
}
