/* ==========================================================================
   Chang Royale — Ultra-Detailed Three.js r170 PBR Articulated Melee & Siege Models
   8 handcrafted hero rigs:
     knight, colossus, skeletons, automaton, valkyrie, runner, grand_chang, chang_cannon
   Coordinate contract:
     +Y = UP (feet / hooves / wheels planted at y = 0)
     +Z = FORWARD (facing direction)
     +X = character LEFT, -X = character RIGHT
   ========================================================================== */

import * as _THREE from '../vendor/three.module.min.js';
import { batchHeroRig, wrapLowPolyTHREE } from './optimize3d.js';
const THREE = wrapLowPolyTHREE(_THREE);

export const MELEE_IDS = [
  'knight',
  'colossus',
  'skeletons',
  'automaton',
  'valkyrie',
  'runner',
  'grand_chang',
  'chang_cannon',
];

// ============================================================================
// Shared Geometry Cache (GPU vertex buffer reuse across unit instances)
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

function makeExtrude(shape, depth, bevelSize = 0.014, bevelThickness = 0.014, bevelSegments = 2, centerZ = true) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelSize,
    bevelThickness,
    bevelSegments,
    curveSegments: 14,
  });
  if (centerZ) g.translate(0, 0, -depth * 0.5);
  g.computeVertexNormals();
  return g;
}

function makeLathe(pts, segments = 16) {
  const v2 = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const g = new THREE.LatheGeometry(v2, segments);
  g.computeVertexNormals();
  return g;
}

function makeTube(pts, radius, tubularSegments = 16, radialSegments = 8, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)), closed);
  const g = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
  g.computeVertexNormals();
  return g;
}

function makeTaperedTube(pts, rStart, rEnd, tubularSegments = 16, radialSegments = 8) {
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

// ============================================================================
// Per-Rig PBR Material Palette & Zero-Allocation Hit Flash Controller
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
    cloth: mat({
      color: isPlayer ? 0x2563eb : 0xdc2626,
      metalness: 0.05,
      roughness: 0.72,
    }),
    clothDeep: mat({
      color: isPlayer ? 0x1d4ed8 : 0xb91c1c,
      metalness: 0.06,
      roughness: 0.78,
    }),
    clothBright: mat({
      color: isPlayer ? 0x3b82f6 : 0xef4444,
      metalness: 0.06,
      roughness: 0.65,
    }),
    clothTrim: mat({
      color: 0xf4efe4,
      metalness: 0.04,
      roughness: 0.80,
    }),
    furWhite: mat({
      color: 0xf7f3ea,
      metalness: 0.02,
      roughness: 0.92,
    }),
    steel: mat({
      color: 0xcbd5e1,
      metalness: 0.82,
      roughness: 0.24,
    }),
    brightSteel: mat({
      color: 0xeaf0f7,
      metalness: 0.90,
      roughness: 0.16,
    }),
    darkSteel: mat({
      color: 0x323a48,
      metalness: 0.82,
      roughness: 0.28,
    }),
    obsidian: mat({
      color: 0x1c202c,
      metalness: 0.80,
      roughness: 0.22,
    }),
    gold: mat({
      color: 0xf0b83a,
      metalness: 0.88,
      roughness: 0.22,
    }),
    goldBright: mat({
      color: 0xffd25a,
      metalness: 0.90,
      roughness: 0.18,
      emissive: 0x6b4200,
      emissiveIntensity: 0.15,
    }),
    bronze: mat({
      color: 0xb87638,
      metalness: 0.80,
      roughness: 0.30,
    }),
    skin: mat({
      color: 0xeab992,
      metalness: 0.02,
      roughness: 0.72,
    }),
    skinNose: mat({
      color: 0xdca07c,
      metalness: 0.02,
      roughness: 0.74,
    }),
    skinBronze: mat({
      color: 0x9c6240,
      metalness: 0.03,
      roughness: 0.68,
    }),
    leather: mat({
      color: 0x623b24,
      metalness: 0.06,
      roughness: 0.78,
    }),
    darkLeather: mat({
      color: 0x382115,
      metalness: 0.08,
      roughness: 0.82,
    }),
    wood: mat({
      color: 0x7e4f29,
      metalness: 0.04,
      roughness: 0.78,
    }),
    darkWood: mat({
      color: 0x4b2d17,
      metalness: 0.04,
      roughness: 0.84,
    }),
    bone: mat({
      color: 0xf0e9d7,
      metalness: 0.04,
      roughness: 0.64,
    }),
    boneShadow: mat({
      color: 0xc8beaa,
      metalness: 0.04,
      roughness: 0.74,
    }),
    socketDark: mat({
      color: 0x11131a,
      metalness: 0.08,
      roughness: 0.90,
    }),
    hairBrown: mat({
      color: 0x4e2f1d,
      metalness: 0.04,
      roughness: 0.82,
    }),
    hairGinger: mat({
      color: 0xd94b18,
      metalness: 0.06,
      roughness: 0.66,
    }),
    hairBlack: mat({
      color: 0x18181f,
      metalness: 0.06,
      roughness: 0.80,
    }),
    boarHide: mat({
      color: 0x6a4936,
      metalness: 0.04,
      roughness: 0.84,
    }),
    boarDark: mat({
      color: 0x3c271c,
      metalness: 0.05,
      roughness: 0.88,
    }),
    boarSnout: mat({
      color: 0xb97c6b,
      metalness: 0.03,
      roughness: 0.72,
    }),
    eyeWhite: mat({
      color: 0xf8fafc,
      metalness: 0.0,
      roughness: 0.25,
    }),
    pupil: mat({
      color: 0x10131a,
      metalness: 0.10,
      roughness: 0.20,
    }),
    goggleLens: mat({
      color: isPlayer ? 0x93c5fd : 0xfca5a5,
      metalness: 0.25,
      roughness: 0.12,
      emissive: isPlayer ? 0x2563eb : 0xdc2626,
      emissiveIntensity: 0.45,
    }),
    glow: mat({
      color: isPlayer ? 0x7dd3fc : 0xfdba74,
      metalness: 0.15,
      roughness: 0.18,
      emissive: isPlayer ? 0x22d3ee : 0xff6a00,
      emissiveIntensity: 2.1,
    }),
    gem: mat({
      color: isPlayer ? 0x60a5fa : 0xfb7185,
      metalness: 0.20,
      roughness: 0.14,
      emissive: isPlayer ? 0x2563eb : 0xe11d48,
      emissiveIntensity: 1.0,
    }),
  };

  let flashing = false;

  pal.isFlashing = () => flashing;

  pal.setHitFlash = (active) => {
    const on = !!active;
    if (on === flashing) return;
    flashing = on;
    for (let i = 0; i < flashEntries.length; i++) {
      const e = flashEntries[i];
      if (on) {
        e.mat.emissive.setHex(0xffffff);
        e.mat.emissiveIntensity = Math.max(e.origIntensity, 0.78);
      } else {
        e.mat.emissive.copy(e.origColor);
        e.mat.emissiveIntensity = e.origIntensity;
      }
    }
  };

  // Allow dynamic emissive modulation (e.g. Grand Chang charge glow) without fighting hitFlash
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
// Scene Graph & Sculpting Helpers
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

function addEyePair(parent, pal, y, z, sep, r = 0.032, browMat = null, browTilt = 0.18) {
  const eyeGeo = cachedGeo('sph_12', () => new THREE.SphereGeometry(1, 12, 10));
  const browGeo = cachedGeo('cap_brow', () => new THREE.CapsuleGeometry(0.015, 0.055, 4, 8));
  for (let side = -1; side <= 1; side += 2) {
    const ex = side * sep;
    addMesh(parent, eyeGeo, pal.eyeWhite, ex, y, z, 0, 0, 0, r, r * 0.92, r * 0.72);
    addMesh(parent, eyeGeo, pal.pupil, ex, y - r * 0.05, z + r * 0.56, 0, 0, 0, r * 0.54, r * 0.54, r * 0.42);
    if (browMat) {
      // side=+1 (char left), inner corner is toward x=0 -> tilt inner corner down for fierce look
      addMesh(
        parent,
        browGeo,
        browMat,
        ex,
        y + r * 1.25,
        z + r * 0.35,
        0,
        0,
        Math.PI * 0.5 + side * browTilt,
        r / 0.032,
        r / 0.032,
        r / 0.032
      );
    }
  }
}

// Cubic easing helpers for silky, non-janky animations
function smoothCubic(t) {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function easeInOutCubic(t) {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) * 0.5;
}

// Smooth cubic melee attack curve on engine's swingAnim (1 -> 0):
//   1.00 -> 0.72: crisp wind-up anticipation
//   0.72 -> 0.42: explosive snapped strike
//   0.42 -> 0.00: smooth follow-through recovery
function swingPhases(swingAnim) {
  const s = swingAnim > 0 ? Math.min(1, swingAnim) : 0;
  if (s <= 0.0001) return { p: 0, wind: 0, strike: 0 };
  const p = 1 - s;
  let wind = 0;
  let strike = 0;
  if (s >= 0.72) {
    // Wind-up anticipation [1.0 -> 0.72]
    const t = (1.0 - s) / 0.28;
    wind = smoothCubic(t);
    strike = 0;
  } else if (s >= 0.42) {
    // Explosive snapped strike [0.72 -> 0.42]
    const t = (0.72 - s) / 0.30;
    const e = easeInOutCubic(t);
    wind = 1 - e;
    strike = e;
  } else {
    // Smooth follow-through recovery [0.42 -> 0.0]
    const t = (0.42 - s) / 0.42;
    wind = 0;
    strike = 1 - smoothCubic(t);
  }
  return { p, wind, strike };
}

// Smoothly ramps stride/bob/arm swing from idle (0) to full stride (1) using u.moveBlend
// (falls back cleanly when u.moveBlend is omitted, with zero abrupt snapping on stop!)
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

// Elastic volume-preserving landing squash-and-stretch spring applied to inner body group
// (preserves rig.root.scale owned by renderer3d.js!)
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

// Reusable sculpted geometries
function getUnitSphere() {
  return cachedGeo('sph_16', () => new THREE.SphereGeometry(1, 16, 12));
}
function getSmoothSphere() {
  return cachedGeo('sph_20', () => new THREE.SphereGeometry(1, 20, 16));
}
function getUnitCyl() {
  return cachedGeo('cyl_14', () => new THREE.CylinderGeometry(1, 1, 1, 14));
}
function getUnitCone() {
  return cachedGeo('cone_14', () => new THREE.ConeGeometry(1, 1, 14));
}
function getBootGeo() {
  return cachedGeo('boot_lathe', () =>
    makeLathe(
      [
        [0.095, 0.0],
        [0.105, 0.05],
        [0.088, 0.14],
        [0.098, 0.27],
        [0.112, 0.34],
        [0.092, 0.36],
      ],
      14
    )
  );
}

// ============================================================================
// 1. KNIGHT — Armored Medieval Knight (~1.88 units tall)
// ============================================================================
function buildKnight(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const body = addGroup(root, 0, 0, 0);

  const sph = getUnitSphere();
  const smoothSph = getSmoothSphere();
  const cyl = getUnitCyl();

  // --- Articulated Legs (hip at y = 0.68, soles at y = 0) ---
  const greaveGeo = cachedGeo('knight_greave', () =>
    makeLathe(
      [
        [0.082, 0.0],
        [0.092, 0.08],
        [0.086, 0.18],
        [0.102, 0.31],
        [0.114, 0.37],
      ],
      14
    )
  );
  const thighGeo = cachedGeo('knight_thigh', () => new THREE.CapsuleGeometry(0.105, 0.20, 6, 12));

  function makeLeg(side) {
    const hip = addGroup(body, side * 0.175, 0.68, 0);
    // Quilted breeches thigh
    addMesh(hip, thighGeo, pal.clothDeep, 0, -0.14, 0);
    // Steel cuisse thigh plate
    addMesh(hip, sph, pal.steel, 0, -0.13, 0.04, 0, 0, 0, 0.105, 0.145, 0.088);
    const knee = addGroup(hip, 0, -0.32, 0);
    // Sculpted steel knee cop with gold rivet
    addMesh(knee, sph, pal.steel, 0, 0, 0.075, 0, 0, 0, 0.085, 0.088, 0.075);
    addMesh(knee, sph, pal.gold, 0, 0, 0.135, 0, 0, 0, 0.025, 0.025, 0.02);
    // Tapered steel greave
    addMesh(knee, greaveGeo, pal.steel, 0, -0.33, 0);
    // Armored sabaton foot planted at y = 0 (knee at 0.36, sole at -0.36)
    addMesh(knee, sph, pal.darkLeather, 0, -0.32, 0.055, 0, 0, 0, 0.095, 0.045, 0.165);
    addMesh(knee, sph, pal.steel, 0, -0.295, 0.08, 0, 0, 0, 0.088, 0.058, 0.145);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Torso (waist at y = 0.72) ---
  const torso = addGroup(body, 0, 0.72, 0);

  // Quilted royal team surcoat skirt & tabards
  const tabardGeo = cachedGeo('knight_tabard', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.14, 0);
    s.lineTo(0.14, 0);
    s.lineTo(0.17, -0.36);
    s.lineTo(0, -0.42);
    s.lineTo(-0.17, -0.36);
    s.closePath();
    return makeExtrude(s, 0.036, 0.012, 0.012, 2);
  });
  addMesh(torso, tabardGeo, pal.cloth, 0, 0.02, 0.185, -0.06, 0, 0);
  addMesh(torso, tabardGeo, pal.clothDeep, 0, 0.02, -0.185, 0.06, 0, 0);
  // Side hip tassets
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, sph, pal.clothDeep, side * 0.22, -0.07, 0, 0, 0, side * 0.22, 0.08, 0.17, 0.18);
  }
  // Quilted under-tunic torso core
  addMesh(torso, cyl, pal.cloth, 0, 0.24, 0, 0, 0, 0, 0.24, 0.44, 0.20);

  // Sculpted steel breastplate cuirass
  const cuirassGeo = cachedGeo('knight_cuirass', () =>
    makeLathe(
      [
        [0.21, 0.0],
        [0.245, 0.09],
        [0.285, 0.24],
        [0.295, 0.37],
        [0.24, 0.46],
        [0.16, 0.50],
      ],
      18
    )
  );
  addMesh(torso, cuirassGeo, pal.steel, 0, 0.03, 0.01, 0, 0, 0, 1.0, 1.0, 0.86);
  // Central chest keel ridge + gold heraldic cross on breastplate
  addMesh(torso, sph, pal.brightSteel, 0, 0.28, 0.22, 0, 0, 0, 0.055, 0.18, 0.055);
  addMesh(torso, cyl, pal.gold, 0, 0.30, 0.255, 0, 0, 0, 0.022, 0.20, 0.016);
  addMesh(torso, cyl, pal.gold, 0, 0.34, 0.255, 0, 0, Math.PI * 0.5, 0.022, 0.15, 0.016);
  // Gold gorget collar
  const gorgetGeo = cachedGeo('knight_gorget', () => new THREE.TorusGeometry(0.165, 0.034, 10, 20));
  addMesh(torso, gorgetGeo, pal.gold, 0, 0.50, 0.0, Math.PI * 0.5, 0, 0);

  // Heavy leather sword belt + burnished gold buckle
  const beltGeo = cachedGeo('knight_belt', () => new THREE.TorusGeometry(0.245, 0.042, 10, 22));
  addMesh(torso, beltGeo, pal.leather, 0, 0.03, 0, Math.PI * 0.5, 0, 0, 1.02, 0.88, 1.0);
  const buckleGeo = cachedGeo('knight_buckle', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.065, -0.055);
    s.lineTo(0.065, -0.055);
    s.lineTo(0.065, 0.055);
    s.lineTo(-0.065, 0.055);
    s.closePath();
    return makeExtrude(s, 0.03, 0.01, 0.01, 2);
  });
  addMesh(torso, buckleGeo, pal.gold, 0, 0.03, 0.245);
  addMesh(torso, sph, pal.darkLeather, 0, 0.03, 0.262, 0, 0, 0, 0.028, 0.024, 0.015);
  // Scabbard on left hip
  addMesh(torso, cyl, pal.darkLeather, 0.27, -0.08, -0.10, 0.45, 0, -0.25, 0.036, 0.48, 0.024);
  addMesh(torso, sph, pal.gold, 0.29, 0.08, -0.01, 0, 0, 0, 0.042, 0.03, 0.03);

  // --- Head & Open-Face Steel Helmet with Curved Crest Plume ---
  const head = addGroup(torso, 0, 0.56, 0.01);
  // Neck
  addMesh(head, cyl, pal.skin, 0, 0.04, 0, 0, 0, 0, 0.095, 0.12, 0.095);
  // Sculpted head
  addMesh(head, smoothSph, pal.skin, 0, 0.20, 0.01, 0, 0, 0, 0.175, 0.195, 0.185);
  // Expressive eyes & angled brows
  addEyePair(head, pal, 0.215, 0.165, 0.068, 0.030, pal.hairBrown, 0.20);
  // Sculpted nose
  addMesh(head, sph, pal.skinNose, 0, 0.175, 0.195, 0, 0, 0, 0.032, 0.036, 0.042);
  // Sculpted heroic brown mustache & short beard
  const stacheGeo = cachedGeo('knight_stache', () => new THREE.CapsuleGeometry(0.028, 0.06, 5, 10));
  addMesh(head, stacheGeo, pal.hairBrown, 0.055, 0.128, 0.172, 0.1, -0.35, 1.32);
  addMesh(head, stacheGeo, pal.hairBrown, -0.055, 0.128, 0.172, 0.1, 0.35, -1.32);
  addMesh(head, sph, pal.hairBrown, 0, 0.078, 0.145, 0, 0, 0, 0.115, 0.078, 0.095);
  addMesh(head, sph, pal.hairBrown, 0, 0.065, 0.04, 0, 0, 0, 0.155, 0.075, 0.145);

  // Brushed steel open-face helmet dome (LatheGeometry)
  const helmDomeGeo = cachedGeo('knight_helm', () =>
    makeLathe(
      [
        [0.215, 0.0],
        [0.218, 0.08],
        [0.205, 0.16],
        [0.165, 0.23],
        [0.095, 0.275],
        [0.015, 0.29],
      ],
      18
    )
  );
  addMesh(head, helmDomeGeo, pal.steel, 0, 0.20, -0.015);
  // Gold brow rim band
  const helmRimGeo = cachedGeo('knight_helm_rim', () => new THREE.TorusGeometry(0.208, 0.022, 8, 22));
  addMesh(head, helmRimGeo, pal.gold, 0, 0.23, -0.005, Math.PI * 0.52, 0, 0);
  // Sculpted steel cheek guards & neck guard
  const cheekGeo = cachedGeo('knight_cheek', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.10);
    s.lineTo(0.11, 0.07);
    s.lineTo(0.09, -0.09);
    s.lineTo(0.02, -0.11);
    s.lineTo(-0.04, -0.04);
    s.closePath();
    return makeExtrude(s, 0.026, 0.008, 0.008, 2);
  });
  addMesh(head, cheekGeo, pal.steel, 0.175, 0.17, 0.045, 0, Math.PI * 0.42, 0);
  addMesh(head, cheekGeo, pal.steel, -0.175, 0.17, 0.045, 0, -Math.PI * 0.42, 0, -1, 1, 1);
  // Back neck lobster-tail plate
  addMesh(head, sph, pal.steel, 0, 0.13, -0.175, -0.25, 0, 0, 0.17, 0.10, 0.07);
  // Gold crest holder + sweeping curved team-colored plume
  addMesh(head, cyl, pal.gold, 0, 0.49, 0.0, 0, 0, 0, 0.042, 0.07, 0.055);
  const plumeGeo = cachedGeo('knight_plume', () =>
    makeTaperedTube(
      [
        [0, 0.50, 0.04],
        [0, 0.62, -0.02],
        [0, 0.64, -0.16],
        [0, 0.52, -0.28],
        [0, 0.34, -0.34],
      ],
      0.068,
      0.022,
      16,
      10
    )
  );
  addMesh(head, plumeGeo, pal.clothBright, 0, 0, 0);

  // --- Rounded Pauldrons & Articulated Arms ---
  const pauldronGeo = cachedGeo('knight_pauldron', () =>
    new THREE.SphereGeometry(0.155, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)
  );
  const armSegGeo = cachedGeo('knight_arm', () => new THREE.CapsuleGeometry(0.072, 0.18, 6, 10));

  // LEFT ARM (+X): Bearing Beveled Heraldic Kite Shield
  const armL = addGroup(torso, 0.34, 0.44, 0.02);
  addMesh(armL, pauldronGeo, pal.steel, 0.03, 0.02, 0, 0, 0, -0.38);
  addMesh(armL, cachedGeo('knight_p_trim', () => new THREE.TorusGeometry(0.145, 0.016, 8, 18)), pal.gold, 0.04, -0.02, 0, Math.PI * 0.5, 0.38, 0);
  addMesh(armL, armSegGeo, pal.clothDeep, 0.02, -0.14, 0);
  const elbowL = addGroup(armL, 0.02, -0.27, 0);
  addMesh(elbowL, sph, pal.steel, 0, 0, 0, 0, 0, 0, 0.078, 0.078, 0.078);
  addMesh(elbowL, armSegGeo, pal.steel, 0, -0.13, 0.03, -0.2, 0, 0);
  addMesh(elbowL, sph, pal.darkSteel, 0, -0.26, 0.06, 0, 0, 0, 0.072, 0.072, 0.072);

  // Heraldic Kite Shield (beveled ExtrudeGeometry)
  const shieldPivot = addGroup(elbowL, 0.09, -0.14, 0.14, 0, 0.32, 0);
  const shieldFaceGeo = cachedGeo('knight_shield_face', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.34);
    s.quadraticCurveTo(0.24, 0.33, 0.25, 0.20);
    s.quadraticCurveTo(0.25, -0.08, 0, -0.36);
    s.quadraticCurveTo(-0.25, -0.08, -0.25, 0.20);
    s.quadraticCurveTo(-0.24, 0.33, 0, 0.34);
    return makeExtrude(s, 0.048, 0.018, 0.018, 2);
  });
  const shieldRimGeo = cachedGeo('knight_shield_rim', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.375);
    s.quadraticCurveTo(0.275, 0.36, 0.285, 0.21);
    s.quadraticCurveTo(0.285, -0.09, 0, -0.40);
    s.quadraticCurveTo(-0.285, -0.09, -0.285, 0.21);
    s.quadraticCurveTo(-0.275, 0.36, 0, 0.375);
    return makeExtrude(s, 0.032, 0.014, 0.014, 2);
  });
  addMesh(shieldPivot, shieldRimGeo, pal.steel, 0, 0, -0.012);
  addMesh(shieldPivot, shieldFaceGeo, pal.cloth, 0, 0, 0.008);
  // Gold cross & raised gold boss
  addMesh(shieldPivot, cyl, pal.gold, 0, 0.02, 0.048, 0, 0, 0, 0.026, 0.56, 0.014);
  addMesh(shieldPivot, cyl, pal.gold, 0, 0.11, 0.048, 0, 0, Math.PI * 0.5, 0.026, 0.40, 0.014);
  addMesh(shieldPivot, sph, pal.goldBright, 0, 0.11, 0.06, 0, 0, 0, 0.078, 0.078, 0.048);

  // RIGHT ARM (-X): Gripping Realistic Cross-Guarded Broadsword
  const armR = addGroup(torso, -0.34, 0.44, 0.02);
  addMesh(armR, pauldronGeo, pal.steel, -0.03, 0.02, 0, 0, 0, 0.38);
  addMesh(armR, cachedGeo('knight_p_trim', () => new THREE.TorusGeometry(0.145, 0.016, 8, 18)), pal.gold, -0.04, -0.02, 0, Math.PI * 0.5, -0.38, 0);
  addMesh(armR, armSegGeo, pal.clothDeep, -0.02, -0.14, 0);
  const elbowR = addGroup(armR, -0.02, -0.27, 0);
  addMesh(elbowR, sph, pal.steel, 0, 0, 0, 0, 0, 0, 0.078, 0.078, 0.078);
  addMesh(elbowR, armSegGeo, pal.steel, 0, -0.13, 0.02, -0.15, 0, 0);
  const handR = addGroup(elbowR, 0, -0.26, 0.05);
  addMesh(handR, sph, pal.darkSteel, 0, 0, 0, 0, 0, 0, 0.074, 0.074, 0.074);

  // Cross-guarded Broadsword pointing along +Z/+Y
  const sword = addGroup(handR, 0, -0.01, 0.04, Math.PI * 0.36, 0, 0);
  // Leather grip & gold pommel
  addMesh(sword, cyl, pal.darkLeather, 0, -0.06, 0, 0, 0, 0, 0.032, 0.24, 0.032);
  addMesh(sword, sph, pal.gold, 0, -0.20, 0, 0, 0, 0, 0.055, 0.055, 0.055);
  // Crossguard with flared finials
  const guardGeo = cachedGeo('knight_guard', () => new THREE.CapsuleGeometry(0.026, 0.28, 6, 10));
  addMesh(sword, guardGeo, pal.gold, 0, 0.08, 0, 0, 0, Math.PI * 0.5);
  addMesh(sword, sph, pal.goldBright, 0.16, 0.08, 0, 0, 0, 0, 0.038, 0.038, 0.038);
  addMesh(sword, sph, pal.goldBright, -0.16, 0.08, 0, 0, 0, 0, 0.038, 0.038, 0.038);
  // Tapered beveled broadsword blade
  const bladeGeo = cachedGeo('knight_blade', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.062, 0);
    s.lineTo(0.062, 0);
    s.lineTo(0.046, 0.72);
    s.lineTo(0, 0.90);
    s.lineTo(-0.046, 0.72);
    s.closePath();
    return makeExtrude(s, 0.018, 0.012, 0.012, 1);
  });
  addMesh(sword, bladeGeo, pal.brightSteel, 0, 0.10, 0);
  // Fuller groove strip
  addMesh(sword, cyl, pal.darkSteel, 0, 0.42, 0, 0, 0, 0, 0.015, 0.54, 0.022);

  // Heroic default rest pose (great for portraits too)
  const BASE_SCALE = 1.15;
  body.scale.setScalar(BASE_SCALE);
  armL.rotation.set(-0.36, 0.25, 0.14);
  elbowL.rotation.set(-0.55, 0, 0);
  armR.rotation.set(-0.42, -0.10, -0.16);
  elbowR.rotation.set(-0.48, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 2.38,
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
      const breath = Math.sin(t * 2.8 + (u.id || 0)) * (0.016 + 0.012 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Legs march smoothly from idle stance into full stride
      legL.hip.rotation.x = -stride * 0.58;
      legR.hip.rotation.x = stride * 0.58;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.55) + 0.08 * idle;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.55) + 0.08 * idle;

      // Torso bob, athletic lean & cubic attack twist
      body.position.y = Math.abs(Math.sin(wp)) * 0.068 * move + breath;
      torso.rotation.x = 0.08 * move - wind * 0.24 + strike * 0.30;
      torso.rotation.y = stride * 0.14 - wind * 0.44 + strike * 0.54;
      head.rotation.y = -torso.rotation.y * 0.55;
      head.rotation.x = -torso.rotation.x * 0.4 + Math.sin(t * 2.1 + (u.id || 0)) * 0.035;

      // Left shield arm braces out during swing & breathes gently when idle
      armL.rotation.x = -0.36 + stride * 0.24 + breath * 1.4 - wind * 0.18 + strike * 0.22;
      armL.rotation.y = 0.25 + strike * 0.35;
      armL.rotation.z = 0.14 + strike * 0.22;
      elbowL.rotation.x = -0.55 - strike * 0.20;

      // Right sword arm: crisp cubic anticipation overhead then explosive diagonal slash!
      armR.rotation.x = -0.42 - stride * 0.32 - breath * 1.2 - wind * 2.10 + strike * 1.22;
      armR.rotation.y = -0.10 - wind * 0.26 + strike * 0.48;
      armR.rotation.z = -0.16 - wind * 0.36 + strike * 0.26;
      elbowR.rotation.x = -0.48 - wind * 0.36 + strike * 0.40;
    },
  };
}

// ============================================================================
// 2. COLOSSUS — Towering Heavy Medieval Giant (~2.68 units tall)
// ============================================================================
function buildColossus(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const body = addGroup(root, 0, 0, 0);

  const sph = getUnitSphere();
  const smoothSph = getSmoothSphere();
  const cyl = getUnitCyl();

  // --- Stout Tree-Trunk Legs (hip at y = 0.96, boot soles at y = 0) ---
  const thighGeo = cachedGeo('colossus_thigh', () => new THREE.CapsuleGeometry(0.185, 0.26, 6, 12));
  const bootGeo = cachedGeo('colossus_boot', () =>
    makeLathe(
      [
        [0.165, 0.0],
        [0.18, 0.08],
        [0.158, 0.22],
        [0.178, 0.40],
        [0.205, 0.46],
        [0.175, 0.49],
      ],
      14
    )
  );

  function makeLeg(side) {
    const hip = addGroup(body, side * 0.27, 0.96, 0);
    addMesh(hip, thighGeo, pal.darkLeather, 0, -0.20, 0);
    const knee = addGroup(hip, 0, -0.45, 0);
    // Iron knee strap
    addMesh(knee, sph, pal.darkSteel, 0, 0.02, 0.08, 0, 0, 0, 0.13, 0.10, 0.11);
    // Heavy cuffed leather boot reaching y = -0.51 (0.96 - 0.45 - 0.51 = 0)
    addMesh(knee, bootGeo, pal.leather, 0, -0.51, 0);
    // Thick toe cap & sole
    addMesh(knee, sph, pal.darkLeather, 0, -0.44, 0.11, 0, 0, 0, 0.16, 0.075, 0.23);
    addMesh(knee, sph, pal.leather, 0, -0.41, 0.14, 0, 0, 0, 0.145, 0.09, 0.19);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Massive Barrel Torso (waist at y = 1.00) ---
  const torso = addGroup(body, 0, 1.00, 0);

  // Broad team-colored tunic skirt & barrel chest
  const tunicGeo = cachedGeo('colossus_tunic', () =>
    makeLathe(
      [
        [0.44, -0.24],
        [0.42, 0.02],
        [0.49, 0.34],
        [0.56, 0.68],
        [0.52, 0.88],
        [0.34, 0.98],
      ],
      18
    )
  );
  addMesh(torso, tunicGeo, pal.cloth, 0, 0, 0, 0, 0, 0, 1.06, 1.0, 0.86);

  // Leather-strapped armored vest over tunic
  addMesh(torso, smoothSph, pal.leather, 0, 0.54, 0.02, 0, 0, 0, 0.55, 0.46, 0.44);
  // Sculpted pectoral armor pads
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, sph, pal.darkLeather, side * 0.21, 0.60, 0.31, 0, side * 0.25, 0, 0.23, 0.20, 0.14);
  }
  // Heavy X-crossed leather chest straps with iron rivets
  const strapGeo = cachedGeo('colossus_strap', () => new THREE.CapsuleGeometry(0.048, 0.92, 6, 10));
  addMesh(torso, strapGeo, pal.darkLeather, 0, 0.50, 0.40, 0.12, 0, 0.62);
  addMesh(torso, strapGeo, pal.darkLeather, 0, 0.50, 0.40, 0.12, 0, -0.62);
  addMesh(torso, strapGeo, pal.darkLeather, 0, 0.50, -0.37, -0.10, 0, 0.62);
  addMesh(torso, strapGeo, pal.darkLeather, 0, 0.50, -0.37, -0.10, 0, -0.62);
  // Center chest iron medallion where straps cross
  addMesh(torso, cyl, pal.darkSteel, 0, 0.52, 0.44, Math.PI * 0.5, 0, 0, 0.11, 0.04, 0.11);
  addMesh(torso, sph, pal.gold, 0, 0.52, 0.465, 0, 0, 0, 0.055, 0.055, 0.03);
  // Shoulder strap buckles
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, cyl, pal.bronze, side * 0.34, 0.88, 0.18, 0.5, 0, side * 0.3, 0.07, 0.04, 0.07);
  }

  // Huge studded waist belt & oversized gold buckle
  const giantBeltGeo = cachedGeo('colossus_belt', () => new THREE.TorusGeometry(0.45, 0.075, 10, 22));
  addMesh(torso, giantBeltGeo, pal.darkLeather, 0, 0.06, 0, Math.PI * 0.5, 0, 0, 1.04, 0.86, 1.0);
  const giantBuckleGeo = cachedGeo('colossus_buckle', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.13, -0.10);
    s.lineTo(0.13, -0.10);
    s.lineTo(0.13, 0.10);
    s.lineTo(-0.13, 0.10);
    s.closePath();
    return makeExtrude(s, 0.05, 0.018, 0.018, 2);
  });
  addMesh(torso, giantBuckleGeo, pal.gold, 0, 0.06, 0.42);
  addMesh(torso, sph, pal.darkSteel, 0, 0.06, 0.45, 0, 0, 0, 0.055, 0.045, 0.025);

  // --- Broad Sculpted Bearded Head (y = 1.98 -> top ~2.64) ---
  const head = addGroup(torso, 0, 0.96, 0.08);
  // Thick neck/traps
  addMesh(head, smoothSph, pal.skin, 0, 0.06, -0.02, 0, 0, 0, 0.25, 0.16, 0.22);
  // Heavy jawed cranium
  addMesh(head, smoothSph, pal.skin, 0, 0.34, 0.02, 0, 0, 0, 0.27, 0.30, 0.27);
  // Broad heavy jawline
  addMesh(head, smoothSph, pal.skin, 0, 0.20, 0.08, 0, 0, 0, 0.25, 0.17, 0.23);
  // Ears
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.skinNose, side * 0.27, 0.33, 0.0, 0, 0, 0, 0.055, 0.085, 0.055);
  }
  // Fierce heavy eyebrows & expressive eyes
  addEyePair(head, pal, 0.37, 0.255, 0.098, 0.042, pal.hairGinger, 0.26);
  // Big bulbous sculpted nose
  addMesh(head, smoothSph, pal.skinNose, 0, 0.31, 0.295, 0, 0, 0, 0.068, 0.058, 0.072);
  // Cropped side & crown hair
  addMesh(head, smoothSph, pal.hairGinger, 0, 0.48, -0.03, 0, 0, 0, 0.27, 0.16, 0.26);
  // Thick sculpted mutton-chop & full beard + heavy mustache
  addMesh(head, smoothSph, pal.hairGinger, 0, 0.14, 0.17, 0, 0, 0, 0.24, 0.19, 0.20);
  addMesh(head, smoothSph, pal.hairGinger, 0.14, 0.18, 0.13, 0, 0, 0, 0.14, 0.17, 0.15);
  addMesh(head, smoothSph, pal.hairGinger, -0.14, 0.18, 0.13, 0, 0, 0, 0.14, 0.17, 0.15);
  const bigStacheGeo = cachedGeo('colossus_stache', () => new THREE.CapsuleGeometry(0.05, 0.11, 6, 10));
  addMesh(head, bigStacheGeo, pal.hairGinger, 0.09, 0.24, 0.26, 0.1, -0.3, 1.25);
  addMesh(head, bigStacheGeo, pal.hairGinger, -0.09, 0.24, 0.26, 0.1, 0.3, -1.25);

  // --- Colossal Muscular Arms with Iron Bracers & Huge Fists ---
  const upperArmGeo = cachedGeo('colossus_uarm', () => new THREE.CapsuleGeometry(0.165, 0.30, 6, 12));
  const forearmGeo = cachedGeo('colossus_farm', () =>
    makeLathe(
      [
        [0.145, -0.38],
        [0.185, -0.22],
        [0.195, -0.08],
        [0.16, 0.04],
      ],
      14
    )
  );
  const bracerGeo = cachedGeo('colossus_bracer', () =>
    makeLathe(
      [
        [0.172, -0.34],
        [0.208, -0.18],
        [0.198, -0.06],
      ],
      14
    )
  );

  function makeArm(side) {
    const sh = addGroup(torso, side * 0.64, 0.78, 0.04);
    // Massive rounded deltoid shoulder + team cloth sleeve cuff
    addMesh(sh, smoothSph, pal.clothDeep, 0, 0.02, 0, 0, 0, 0, 0.22, 0.21, 0.21);
    addMesh(sh, upperArmGeo, pal.skin, side * 0.04, -0.24, 0, 0, 0, side * 0.08);
    const el = addGroup(sh, side * 0.06, -0.45, 0);
    addMesh(el, sph, pal.skin, 0, 0, 0, 0, 0, 0, 0.155, 0.155, 0.155);
    addMesh(el, forearmGeo, pal.skin, 0, 0, 0);
    // Riveted iron bracer
    addMesh(el, bracerGeo, pal.darkSteel, 0, 0, 0);
    for (let r = 0; r < 6; r++) {
      const a = (r / 6) * Math.PI * 2;
      addMesh(el, sph, pal.gold, Math.cos(a) * 0.20, -0.20, Math.sin(a) * 0.20, 0, 0, 0, 0.026, 0.026, 0.026);
    }
    // Colossal sculpted fist (palm + knuckle ridge + thumb)
    const fist = addGroup(el, 0, -0.45, 0.03);
    addMesh(fist, smoothSph, pal.skin, 0, 0, 0, 0, 0, 0, 0.185, 0.175, 0.185);
    addMesh(fist, sph, pal.skinNose, 0, -0.02, 0.14, 0, 0, 0, 0.165, 0.09, 0.085);
    addMesh(fist, sph, pal.skin, -side * 0.14, 0.04, 0.10, 0, 0, 0, 0.075, 0.09, 0.09);
    return { sh, el };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Heroic default stance
  const BASE_SCALE = 1.06;
  body.scale.setScalar(BASE_SCALE);
  armL.sh.rotation.set(-0.22, 0, 0.14);
  armL.el.rotation.set(-0.42, 0, 0);
  armR.sh.rotation.set(-0.22, 0, -0.14);
  armR.el.rotation.set(-0.42, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 3.04,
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
      const breath = Math.sin(t * 2.0 + (u.id || 0)) * (0.022 + 0.016 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Heavy earth-shaking stomp smoothly easing into idle breathing
      legL.hip.rotation.x = -stride * 0.48;
      legR.hip.rotation.x = stride * 0.48;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.48) + 0.06;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.48) + 0.06;

      body.position.y = Math.abs(Math.sin(wp)) * 0.088 * move + breath;
      // Heavy lumbering shoulder sway + violent two-fist cubic slam torso crunch
      torso.rotation.z = stride * 0.085;
      torso.rotation.y = stride * 0.16;
      torso.rotation.x = 0.07 * move - wind * 0.36 + strike * 0.50;
      head.rotation.x = -torso.rotation.x * 0.45 + Math.sin(t * 1.8 + (u.id || 0)) * 0.032;

      // Both colossal fists raise high overhead on windup and slam down together violently!
      const slamX = -wind * 2.38 + strike * 1.28;
      armL.sh.rotation.x = -0.22 + stride * 0.48 + breath * 1.2 + slamX;
      armR.sh.rotation.x = -0.22 - stride * 0.48 + breath * 1.2 + slamX;
      armL.sh.rotation.z = 0.14 + wind * 0.28 - strike * 0.26;
      armR.sh.rotation.z = -0.14 - wind * 0.28 + strike * 0.26;
      armL.el.rotation.x = -0.42 - wind * 0.35 + strike * 0.28;
      armR.el.rotation.x = -0.42 - wind * 0.35 + strike * 0.28;
    },
  };
}

// ============================================================================
// 3. SKELETONS — Detailed Anatomical 3D Skeleton (~1.26 units tall)
// ============================================================================
function buildSkeleton(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const body = addGroup(root, 0, 0, 0);

  const sph = getUnitSphere();
  const smoothSph = getSmoothSphere();
  const cyl = getUnitCyl();

  const boneGeo = cachedGeo('skel_bone', () => new THREE.CapsuleGeometry(0.026, 0.16, 4, 8));
  const armBoneGeo = cachedGeo('skel_armbone', () => new THREE.CapsuleGeometry(0.022, 0.13, 4, 8));

  // --- Bony Legs (hip at y = 0.47, feet at y = 0) ---
  function makeLeg(side) {
    const hip = addGroup(body, side * 0.105, 0.47, 0);
    addMesh(hip, sph, pal.bone, 0, 0, 0, 0, 0, 0, 0.04, 0.04, 0.04);
    addMesh(hip, boneGeo, pal.bone, 0, -0.11, 0);
    const knee = addGroup(hip, 0, -0.23, 0);
    addMesh(knee, sph, pal.boneShadow, 0, 0, 0.01, 0, 0, 0, 0.036, 0.036, 0.036);
    addMesh(knee, boneGeo, pal.bone, 0, -0.11, 0);
    // Skeletal foot at y = -0.24 (0.47 - 0.23 - 0.24 = 0)
    addMesh(knee, sph, pal.bone, 0, -0.22, 0.045, 0, 0, 0, 0.042, 0.022, 0.095);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Pelvis, Team Waist Sash, Spine & Curved Ribcage (y = 0.48) ---
  const torso = addGroup(body, 0, 0.48, 0);

  // Iliac pelvis bowl
  addMesh(torso, sph, pal.bone, 0, 0.01, 0, 0, 0, 0, 0.145, 0.075, 0.105);
  // Ragged team-colored waist sash + side knot tail
  const sashGeo = cachedGeo('skel_sash', () => new THREE.TorusGeometry(0.145, 0.036, 8, 18));
  addMesh(torso, sashGeo, pal.cloth, 0, 0.045, 0, Math.PI * 0.5, 0, 0, 1.0, 0.80, 1.0);
  const sashTailGeo = cachedGeo('skel_sash_tail', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.06, 0);
    s.lineTo(0.06, 0);
    s.lineTo(0.085, -0.22);
    s.lineTo(0.02, -0.18);
    s.lineTo(-0.04, -0.25);
    s.lineTo(-0.08, -0.16);
    s.closePath();
    return makeExtrude(s, 0.022, 0.006, 0.006, 1);
  });
  addMesh(torso, sashTailGeo, pal.clothBright, 0, 0.03, 0.115, -0.08, 0, 0);
  addMesh(torso, sashTailGeo, pal.clothDeep, 0, 0.03, -0.115, 0.10, Math.PI, 0);

  // Segmented vertebral spine column
  for (let v = 0; v < 5; v++) {
    addMesh(torso, sph, pal.boneShadow, 0, 0.09 + v * 0.065, -0.04, 0, 0, 0, 0.038, 0.034, 0.044);
  }
  // Curved anatomical ribcage (4 arched rib rings + sternum + collarbones)
  const ribGeo = cachedGeo('skel_rib', () => new THREE.TorusGeometry(0.125, 0.017, 6, 16, Math.PI * 1.65));
  for (let r = 0; r < 4; r++) {
    const scale = 0.82 + r * 0.095 - (r === 3 ? 0.06 : 0);
    addMesh(
      torso,
      ribGeo,
      pal.bone,
      0,
      0.16 + r * 0.056,
      0.015,
      Math.PI * 0.52,
      0,
      Math.PI * 0.68,
      scale,
      scale * 0.84,
      1.0
    );
  }
  // Sternum plate
  addMesh(torso, sph, pal.bone, 0, 0.26, 0.115, 0, 0, 0, 0.042, 0.11, 0.022);
  // Clavicles (collarbones)
  const clavGeo = cachedGeo('skel_clav', () => new THREE.CapsuleGeometry(0.018, 0.15, 4, 8));
  addMesh(torso, clavGeo, pal.bone, 0.095, 0.365, 0.03, 0, 0, Math.PI * 0.45);
  addMesh(torso, clavGeo, pal.bone, -0.095, 0.365, 0.03, 0, 0, -Math.PI * 0.45);

  // --- Expressive Oversized Sculpted Skull & Hinged Jaw (y = 0.89 -> top ~1.28) ---
  const head = addGroup(torso, 0, 0.41, 0.01);
  // Neck vertebrae
  addMesh(head, cyl, pal.boneShadow, 0, 0.03, -0.01, 0, 0, 0, 0.032, 0.08, 0.032);
  // Rounded ivory cranium
  addMesh(head, smoothSph, pal.bone, 0, 0.21, -0.01, 0, 0, 0, 0.185, 0.185, 0.195);
  // Sculpted cheekbones & brow ridge
  addMesh(head, sph, pal.bone, 0.09, 0.145, 0.145, 0, 0, 0, 0.068, 0.052, 0.062);
  addMesh(head, sph, pal.bone, -0.09, 0.145, 0.145, 0, 0, 0, 0.068, 0.052, 0.062);
  addMesh(head, sph, pal.bone, 0, 0.235, 0.155, 0, 0, 0, 0.145, 0.045, 0.062);
  // Deep dark hollowed eye sockets
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.socketDark, side * 0.072, 0.19, 0.165, 0, side * 0.2, 0, 0.052, 0.056, 0.038);
    // Tiny eerie team-tinted glint inside socket
    addMesh(head, sph, pal.glow, side * 0.072, 0.19, 0.185, 0, 0, 0, 0.016, 0.016, 0.016);
  }
  // Dark nasal cavity
  addMesh(head, sph, pal.socketDark, 0, 0.138, 0.188, 0, 0, 0, 0.025, 0.034, 0.022);
  // Upper maxilla + teeth
  addMesh(head, sph, pal.bone, 0, 0.095, 0.145, 0, 0, 0, 0.095, 0.042, 0.075);
  for (let ti = -2; ti <= 2; ti++) {
    addMesh(head, cyl, pal.boneShadow, ti * 0.028, 0.068, 0.185 - Math.abs(ti) * 0.01, 0, 0, 0, 0.011, 0.034, 0.012);
  }
  // Hinged mandible jawbone (chatters on swing!)
  const jaw = addGroup(head, 0, 0.08, 0.06);
  addMesh(jaw, sph, pal.bone, 0, -0.035, 0.08, 0, 0, 0, 0.092, 0.038, 0.095);
  addMesh(jaw, sph, pal.socketDark, 0, -0.01, 0.085, 0, 0, 0, 0.068, 0.022, 0.065);

  // --- Bony Arms & Curved Steel Scimitar ---
  function makeArm(side) {
    const sh = addGroup(torso, side * 0.19, 0.35, 0);
    addMesh(sh, sph, pal.bone, 0, 0, 0, 0, 0, 0, 0.038, 0.038, 0.038);
    addMesh(sh, armBoneGeo, pal.bone, 0, -0.09, 0);
    const el = addGroup(sh, 0, -0.18, 0);
    addMesh(el, sph, pal.boneShadow, 0, 0, 0, 0, 0, 0, 0.032, 0.032, 0.032);
    addMesh(el, armBoneGeo, pal.bone, 0, -0.09, 0.01);
    const hand = addGroup(el, 0, -0.18, 0.02);
    addMesh(hand, sph, pal.bone, 0, 0, 0, 0, 0, 0, 0.036, 0.034, 0.042);
    return { sh, el, hand };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Curved Steel Scimitar in right hand
  const scim = addGroup(armR.hand, 0, 0, 0.02, Math.PI * 0.38, 0, 0);
  addMesh(scim, cyl, pal.leather, 0, -0.04, 0, 0, 0, 0, 0.020, 0.14, 0.020);
  addMesh(scim, sph, pal.bronze, 0, -0.115, 0, 0, 0, 0, 0.032, 0.032, 0.032);
  addMesh(scim, cachedGeo('skel_guard', () => new THREE.CapsuleGeometry(0.016, 0.14, 4, 8)), pal.bronze, 0, 0.04, 0, 0, 0, Math.PI * 0.5);
  const scimBladeGeo = cachedGeo('skel_scimitar', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.026, 0);
    s.lineTo(0.026, 0);
    s.quadraticCurveTo(0.055, 0.24, 0.125, 0.48);
    s.quadraticCurveTo(0.05, 0.58, -0.04, 0.54);
    s.quadraticCurveTo(0.01, 0.30, -0.026, 0);
    return makeExtrude(s, 0.012, 0.006, 0.006, 1);
  });
  addMesh(scim, scimBladeGeo, pal.brightSteel, 0, 0.05, 0, 0, Math.PI * 0.5, 0);

  // Rest pose
  const BASE_SCALE = 1.18;
  body.scale.setScalar(BASE_SCALE);
  armL.sh.rotation.set(-0.35, 0, 0.22);
  armL.el.rotation.set(-0.55, 0, 0);
  armR.sh.rotation.set(-0.45, 0, -0.20);
  armR.el.rotation.set(-0.55, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 1.72,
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
      const phaseOffset = (u.id || 0) * 1.37;
      const breath = Math.sin(t * 3.4 + phaseOffset) * (0.012 + 0.010 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Rapid jaunty skeletal sprint smoothly settling to combat stance
      legL.hip.rotation.x = -stride * 0.72;
      legR.hip.rotation.x = stride * 0.72;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.75) + 0.06 * idle;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.75) + 0.06 * idle;

      body.position.y = Math.abs(Math.sin(wp)) * 0.078 * move + breath;
      torso.rotation.x = 0.16 * move - wind * 0.22 + strike * 0.34;
      torso.rotation.y = stride * 0.22 - wind * 0.38 + strike * 0.48;
      head.rotation.z = Math.sin(wp * 0.5 + phaseOffset) * 0.10 * move + Math.sin(t * 4.5 + phaseOffset) * 0.04;
      // Jaw chatters during sprint and snaps open on attack!
      jaw.rotation.x = 0.08 + Math.abs(Math.sin(t * 8.0 + phaseOffset)) * 0.08 * move + (wind + strike) * 0.35;

      // Left arm flails jauntily when running, poised when idle
      armL.sh.rotation.x = -0.35 + stride * 0.65 + breath * 1.5;
      armL.el.rotation.x = -0.55;

      // Right scimitar rapid cubic hack!
      armR.sh.rotation.x = -0.45 - stride * 0.55 - wind * 2.02 + strike * 1.30;
      armR.sh.rotation.z = -0.20 - wind * 0.26 + strike * 0.16;
      armR.el.rotation.x = -0.55 - wind * 0.36 + strike * 0.42;
    },
  };
}

// ============================================================================
// 4. AUTOMATON (Mini P.E.K.K.A) — Dark Gunmetal Armored Duelist (~1.88 tall)
// ============================================================================
function buildAutomaton(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const body = addGroup(root, 0, 0, 0);

  const sph = getUnitSphere();
  const cyl = getUnitCyl();

  // --- Faceted Gunmetal Legs (hip at y = 0.66, soles at y = 0) ---
  const hexGreaveGeo = cachedGeo('auto_greave', () => new THREE.CylinderGeometry(0.112, 0.095, 0.34, 6));
  const hexThighGeo = cachedGeo('auto_thigh', () => new THREE.CylinderGeometry(0.115, 0.102, 0.28, 6));

  function makeLeg(side) {
    const hip = addGroup(body, side * 0.19, 0.66, 0);
    addMesh(hip, hexThighGeo, pal.darkSteel, 0, -0.15, 0);
    const knee = addGroup(hip, 0, -0.31, 0);
    // Riveted knee guard plate
    addMesh(knee, sph, pal.steel, 0, 0.01, 0.085, 0, 0, 0, 0.09, 0.085, 0.065);
    addMesh(knee, hexGreaveGeo, pal.darkSteel, 0, -0.18, 0);
    // Team trim stripe on shin
    addMesh(knee, cyl, pal.cloth, 0, -0.18, 0.09, 0, 0, 0, 0.032, 0.24, 0.02);
    // Heavy chunky armored boot at y = -0.35 (0.66 - 0.31 - 0.35 = 0)
    addMesh(knee, sph, pal.obsidian, 0, -0.30, 0.06, 0, 0, 0, 0.115, 0.055, 0.175);
    addMesh(knee, sph, pal.darkSteel, 0, -0.27, 0.08, 0, 0, 0, 0.102, 0.065, 0.15);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Faceted Dark-Steel Chestplate & Team Energy Core (y = 0.68) ---
  const torso = addGroup(body, 0, 0.68, 0);

  const chestGeo = cachedGeo('auto_chest', () =>
    makeLathe(
      [
        [0.24, 0.0],
        [0.31, 0.14],
        [0.355, 0.34],
        [0.33, 0.50],
        [0.22, 0.58],
      ],
      8
    )
  );
  addMesh(torso, chestGeo, pal.darkSteel, 0, 0.02, 0, 0, Math.PI / 8, 0, 1.05, 1.0, 0.88);
  // Layered chest steel plates & rivets
  addMesh(torso, cyl, pal.obsidian, 0, 0.03, 0, 0, 0, 0, 0.26, 0.10, 0.23);
  // Team-colored armored groin tasset
  const tassetGeo = cachedGeo('auto_tasset', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.13, 0);
    s.lineTo(0.13, 0);
    s.lineTo(0.09, -0.24);
    s.lineTo(0, -0.29);
    s.lineTo(-0.09, -0.24);
    s.closePath();
    return makeExtrude(s, 0.04, 0.012, 0.012, 2);
  });
  addMesh(torso, tassetGeo, pal.cloth, 0, 0.02, 0.21, -0.06, 0, 0);
  addMesh(torso, tassetGeo, pal.darkSteel, 0, 0.02, -0.21, 0.06, 0, 0);

  // Recessed Glowing Team Energy Core on Chest
  const coreRingGeo = cachedGeo('auto_core_ring', () => new THREE.TorusGeometry(0.105, 0.024, 8, 12));
  addMesh(torso, coreRingGeo, pal.steel, 0, 0.33, 0.295);
  const coreCrystal = addMesh(torso, cachedGeo('auto_core', () => new THREE.OctahedronGeometry(0.088, 1)), pal.glow, 0, 0.33, 0.29, 0, 0, 0, 1.0, 1.0, 0.55);
  // Rivets around chest
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, sph, pal.steel, side * 0.20, 0.44, 0.24, 0, 0, 0, 0.026, 0.026, 0.026);
    addMesh(torso, sph, pal.steel, side * 0.18, 0.18, 0.25, 0, 0, 0, 0.024, 0.024, 0.024);
  }
  // Armored back exhaust vents
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, cyl, pal.obsidian, side * 0.13, 0.36, -0.27, -0.28, 0, side * 0.18, 0.055, 0.22, 0.055);
    addMesh(torso, cyl, pal.glow, side * 0.13, 0.46, -0.30, -0.28, 0, side * 0.18, 0.036, 0.04, 0.036);
  }

  // --- Iconic Visored Helmet with Glowing Visor Slit & Twin Curved Horns ---
  const head = addGroup(torso, 0, 0.58, 0.01);
  const autoHelmGeo = cachedGeo('auto_helm', () =>
    makeLathe(
      [
        [0.21, 0.0],
        [0.24, 0.06],
        [0.245, 0.24],
        [0.225, 0.36],
        [0.14, 0.44],
        [0.01, 0.46],
      ],
      10
    )
  );
  addMesh(head, autoHelmGeo, pal.darkSteel, 0, 0.01, 0, 0, Math.PI / 10, 0);
  // Central helmet crest ridge (team-colored stripe!)
  addMesh(head, sph, pal.clothBright, 0, 0.36, 0.01, 0, 0, 0, 0.048, 0.13, 0.245);
  // Deep recessed visor bay
  addMesh(head, cyl, pal.obsidian, 0, 0.21, 0.06, 0, 0, 0, 0.215, 0.095, 0.205);
  // Single Iconic Glowing Visor Eye Slit (cyan for player, amber for enemy!)
  const visorGeo = cachedGeo('auto_visor', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.145, -0.024);
    s.quadraticCurveTo(0, -0.042, 0.145, -0.024);
    s.lineTo(0.165, 0.018);
    s.quadraticCurveTo(0, 0.032, -0.165, 0.018);
    s.closePath();
    return makeExtrude(s, 0.045, 0.008, 0.008, 1);
  });
  addMesh(head, visorGeo, pal.glow, 0, 0.215, 0.235);
  // Heavy jaw grille brow overhang
  addMesh(head, sph, pal.steel, 0, 0.285, 0.14, 0, 0, 0, 0.205, 0.048, 0.15);
  addMesh(head, sph, pal.steel, 0, 0.11, 0.15, 0, 0, 0, 0.175, 0.065, 0.12);

  // Twin Curved Sweeping Steel Horns
  const hornGeoL = cachedGeo('auto_horn_l', () =>
    makeTaperedTube(
      [
        [0.19, 0.32, 0.02],
        [0.34, 0.38, 0.05],
        [0.44, 0.50, 0.09],
        [0.41, 0.65, 0.14],
      ],
      0.062,
      0.012,
      14,
      10
    )
  );
  const hornGeoR = cachedGeo('auto_horn_r', () =>
    makeTaperedTube(
      [
        [-0.19, 0.32, 0.02],
        [-0.34, 0.38, 0.05],
        [-0.44, 0.50, 0.09],
        [-0.41, 0.65, 0.14],
      ],
      0.062,
      0.012,
      14,
      10
    )
  );
  addMesh(head, hornGeoL, pal.brightSteel);
  addMesh(head, hornGeoR, pal.brightSteel);
  // Team-colored horn collars
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, cyl, pal.cloth, side * 0.23, 0.335, 0.025, 0, 0, -side * 1.1, 0.072, 0.06, 0.072);
  }

  // --- Oversized Riveted Pauldrons & Thick Armored Gauntlets ---
  const bigPauldronGeo = cachedGeo('auto_pauldron', () =>
    new THREE.SphereGeometry(0.225, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62)
  );
  const armCylGeo = cachedGeo('auto_arm', () => new THREE.CylinderGeometry(0.088, 0.082, 0.24, 8));

  function makeArm(side) {
    const sh = addGroup(torso, side * 0.42, 0.48, 0.02);
    // Oversized riveted pauldron with team stripe & metal studs
    addMesh(sh, bigPauldronGeo, pal.darkSteel, side * 0.05, 0.02, 0, 0, 0, -side * 0.42);
    addMesh(sh, cachedGeo('auto_p_rim', () => new THREE.TorusGeometry(0.205, 0.024, 8, 16)), pal.steel, side * 0.07, -0.04, 0, Math.PI * 0.5, side * 0.42, 0);
    addMesh(sh, sph, pal.clothBright, side * 0.08, 0.16, 0, 0, 0, -side * 0.4, 0.065, 0.075, 0.19);
    for (let r = -1; r <= 1; r++) {
      addMesh(sh, sph, pal.steel, side * 0.22, 0.02, r * 0.10, 0, 0, 0, 0.026, 0.026, 0.026);
    }
    addMesh(sh, armCylGeo, pal.obsidian, side * 0.04, -0.16, 0);
    const el = addGroup(sh, side * 0.04, -0.29, 0);
    addMesh(el, sph, pal.steel, 0, 0, 0, 0, 0, 0, 0.095, 0.095, 0.095);
    addMesh(el, armCylGeo, pal.darkSteel, 0, -0.14, 0.02, -0.1, 0, 0);
    const hand = addGroup(el, 0, -0.28, 0.04);
    addMesh(hand, sph, pal.steel, 0, 0, 0, 0, 0, 0, 0.105, 0.10, 0.105);
    return { sh, el, hand };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Massive Gleaming Broad-Cleaver Blade in Right Gauntlet
  const cleaver = addGroup(armR.hand, 0, -0.02, 0.05, Math.PI * 0.34, 0, 0);
  addMesh(cleaver, cyl, pal.obsidian, 0, -0.06, 0, 0, 0, 0, 0.042, 0.26, 0.042);
  addMesh(cleaver, sph, pal.steel, 0, -0.21, 0, 0, 0, 0, 0.068, 0.068, 0.068);
  addMesh(cleaver, cachedGeo('auto_guard', () => new THREE.CapsuleGeometry(0.036, 0.30, 6, 10)), pal.darkSteel, 0, 0.09, 0, 0, 0, Math.PI * 0.5);
  const cleaverBladeGeo = cachedGeo('auto_cleaver', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.085, 0);
    s.lineTo(0.085, 0);
    s.lineTo(0.115, 0.72);
    s.lineTo(0.04, 0.96);
    s.lineTo(-0.09, 0.88);
    s.closePath();
    return makeExtrude(s, 0.026, 0.014, 0.014, 2);
  });
  addMesh(cleaver, cleaverBladeGeo, pal.brightSteel, 0, 0.11, 0);
  // Dark spine + glowing energy conduit along blade center
  addMesh(cleaver, cyl, pal.darkSteel, -0.055, 0.52, 0, 0, 0, 0, 0.024, 0.78, 0.032);
  addMesh(cleaver, cyl, pal.glow, 0.015, 0.48, 0, 0, 0, 0, 0.015, 0.62, 0.030);

  // Ready combat stance
  const BASE_SCALE = 1.12;
  body.scale.setScalar(BASE_SCALE);
  armL.sh.rotation.set(-0.28, 0, 0.16);
  armL.el.rotation.set(-0.46, 0, 0);
  armR.sh.rotation.set(-0.46, 0, -0.18);
  armR.el.rotation.set(-0.52, 0, 0);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 2.38,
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
      const breath = Math.sin(t * 2.6 + (u.id || 0)) * (0.014 + 0.010 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Subtle robotic energy pulse
      pal.setDynamicGlow(pal.glow, 1.9 + Math.sin(t * 4.5 + (u.id || 0)) * 0.45 + (wind + strike) * 1.1);
      coreCrystal.rotation.z = t * 1.6;

      // Crisp heavy mechanical stride
      legL.hip.rotation.x = -stride * 0.62;
      legR.hip.rotation.x = stride * 0.62;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.58) + 0.08 * idle;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.58) + 0.08 * idle;

      body.position.y = Math.abs(Math.sin(wp)) * 0.072 * move + breath;
      torso.rotation.x = 0.12 * move - wind * 0.32 + strike * 0.44;
      torso.rotation.y = stride * 0.12 - wind * 0.38 + strike * 0.36;
      head.rotation.y = -torso.rotation.y * 0.5;

      armL.sh.rotation.x = -0.28 + stride * 0.45 + breath * 1.2 + strike * 0.35;
      armL.el.rotation.x = -0.46;

      // Massive devastating cubic overhead broad-cleaver chop!
      armR.sh.rotation.x = -0.46 - stride * 0.38 - wind * 2.28 + strike * 1.48;
      armR.sh.rotation.z = -0.18 - wind * 0.24 + strike * 0.18;
      armR.el.rotation.x = -0.52 - wind * 0.42 + strike * 0.45;
    },
  };
}

// ============================================================================
// 5. VALKYRIE (Whirl Blade) — Fierce Norse Warrior with 360° Spin (~1.86 tall)
// ============================================================================
function buildValkyrie(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const spinGroup = addGroup(root, 0, 0, 0);
  const body = addGroup(spinGroup, 0, 0, 0);
  body.scale.setScalar(1.10);

  const sph = getUnitSphere();
  const smoothSph = getSmoothSphere();
  const cyl = getUnitCyl();

  // --- Sculpted Leather Boots & Athletic Legs (hip at y = 0.68, soles at y = 0) ---
  const thighGeo = cachedGeo('valk_thigh', () => new THREE.CapsuleGeometry(0.092, 0.21, 6, 12));
  const bootGeo = cachedGeo('valk_boot', () =>
    makeLathe(
      [
        [0.076, 0.0],
        [0.086, 0.07],
        [0.078, 0.18],
        [0.095, 0.31],
        [0.108, 0.36],
      ],
      14
    )
  );

  function makeLeg(side) {
    const hip = addGroup(body, side * 0.15, 0.68, 0);
    addMesh(hip, thighGeo, pal.darkLeather, 0, -0.14, 0);
    const knee = addGroup(hip, 0, -0.32, 0);
    addMesh(knee, bootGeo, pal.leather, 0, -0.36, 0);
    // Fur boot cuff at knee
    addMesh(knee, cachedGeo('valk_bcuff', () => new THREE.TorusGeometry(0.098, 0.032, 8, 14)), pal.furWhite, 0, -0.01, 0, Math.PI * 0.5, 0, 0);
    // Sculpted boot toe planted at y = -0.36 (0.68 - 0.32 - 0.36 = 0)
    addMesh(knee, sph, pal.darkLeather, 0, -0.325, 0.055, 0, 0, 0, 0.085, 0.036, 0.15);
    addMesh(knee, sph, pal.leather, 0, -0.30, 0.07, 0, 0, 0, 0.078, 0.052, 0.13);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Fitted Team War-Tunic, Brass Belt & White Fur Shoulder Trim ---
  const torso = addGroup(body, 0, 0.70, 0);

  // Flared pleated team war-skirt
  const skirtGeo = cachedGeo('valk_skirt', () =>
    makeLathe(
      [
        [0.30, -0.26],
        [0.25, -0.12],
        [0.195, 0.04],
        [0.205, 0.22],
        [0.245, 0.42],
        [0.16, 0.50],
      ],
      18
    )
  );
  addMesh(torso, skirtGeo, pal.cloth, 0, 0, 0, 0, 0, 0, 1.0, 1.0, 0.85);
  // Leather corset armor plates & brass studs
  addMesh(torso, cyl, pal.leather, 0, 0.18, 0, 0, 0, 0, 0.205, 0.24, 0.18);
  addMesh(torso, sph, pal.steel, 0, 0.34, 0.13, 0, 0, 0, 0.18, 0.12, 0.09);
  // Wide brass-buckled Norse war-belt
  addMesh(torso, cachedGeo('valk_belt', () => new THREE.TorusGeometry(0.205, 0.038, 8, 20)), pal.darkLeather, 0, 0.04, 0, Math.PI * 0.5, 0, 0, 1.04, 0.88, 1.0);
  addMesh(torso, cyl, pal.gold, 0, 0.04, 0.205, Math.PI * 0.5, 0, 0, 0.072, 0.032, 0.072);
  addMesh(torso, sph, pal.clothBright, 0, 0.04, 0.22, 0, 0, 0, 0.036, 0.036, 0.02);

  // Lush White Fur Shoulder Mantle wrapping collarbone & shoulders
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const fx = Math.cos(a) * 0.23;
    const fz = Math.sin(a) * 0.16;
    const r = 0.088 + (i % 2) * 0.018;
    addMesh(torso, smoothSph, pal.furWhite, fx, 0.45, fz, 0, 0, 0, r * 1.15, r * 0.9, r);
  }

  // --- Expressive Sculpted Face & Flowing Fiery Braided Ginger Hair ---
  const head = addGroup(torso, 0, 0.54, 0.01);
  addMesh(head, cyl, pal.skin, 0, 0.04, 0, 0, 0, 0, 0.078, 0.11, 0.078);
  addMesh(head, smoothSph, pal.skin, 0, 0.20, 0.01, 0, 0, 0, 0.168, 0.188, 0.175);
  // Fierce eyes & ginger brows
  addEyePair(head, pal, 0.215, 0.158, 0.064, 0.031, pal.hairGinger, 0.24);
  // Sculpted nose & determined lips
  addMesh(head, sph, pal.skinNose, 0, 0.172, 0.182, 0, 0, 0, 0.024, 0.028, 0.032);
  addMesh(head, sph, pal.skinNose, 0, 0.125, 0.165, 0, 0, 0, 0.042, 0.015, 0.022);

  // Fiery ginger hair crown, swept bangs & brass headband
  addMesh(head, smoothSph, pal.hairGinger, 0, 0.25, -0.035, 0, 0, 0, 0.195, 0.185, 0.195);
  addMesh(head, smoothSph, pal.hairGinger, 0.09, 0.30, 0.11, 0, 0, -0.45, 0.11, 0.065, 0.085);
  addMesh(head, smoothSph, pal.hairGinger, -0.09, 0.30, 0.11, 0, 0, 0.45, 0.11, 0.065, 0.085);
  // Norse brass brow circlet
  addMesh(head, cachedGeo('valk_circlet', () => new THREE.TorusGeometry(0.176, 0.016, 8, 22)), pal.gold, 0, 0.285, 0.0, Math.PI * 0.48, 0, 0);

  // Articulated Flowing Ginger Braids down her back (flare out during 360° spin!)
  const hairPivot = addGroup(head, 0, 0.16, -0.15);
  const braidLGeo = cachedGeo('valk_braid_l', () =>
    makeTaperedTube(
      [
        [0.08, 0.04, 0.0],
        [0.14, -0.14, -0.08],
        [0.18, -0.34, -0.12],
        [0.15, -0.52, -0.10],
      ],
      0.068,
      0.024,
      14,
      8
    )
  );
  const braidRGeo = cachedGeo('valk_braid_r', () =>
    makeTaperedTube(
      [
        [-0.08, 0.04, 0.0],
        [-0.14, -0.14, -0.08],
        [-0.18, -0.34, -0.12],
        [-0.15, -0.52, -0.10],
      ],
      0.068,
      0.024,
      14,
      8
    )
  );
  const braidCGeo = cachedGeo('valk_braid_c', () =>
    makeTaperedTube(
      [
        [0, 0.02, -0.02],
        [0, -0.18, -0.12],
        [0, -0.40, -0.16],
        [0, -0.58, -0.12],
      ],
      0.075,
      0.026,
      14,
      8
    )
  );
  addMesh(hairPivot, braidLGeo, pal.hairGinger);
  addMesh(hairPivot, braidRGeo, pal.hairGinger);
  addMesh(hairPivot, braidCGeo, pal.hairGinger);
  // Gold hair ties
  addMesh(hairPivot, cyl, pal.gold, 0.165, -0.44, -0.11, 0.1, 0, 0.1, 0.036, 0.035, 0.036);
  addMesh(hairPivot, cyl, pal.gold, -0.165, -0.44, -0.11, 0.1, 0, -0.1, 0.036, 0.035, 0.036);
  addMesh(hairPivot, cyl, pal.gold, 0, -0.49, -0.14, 0.2, 0, 0, 0.040, 0.038, 0.040);

  // --- Articulated Arms & Twin-Crescent Battle-Axe Rig ---
  const armGeo = cachedGeo('valk_arm', () => new THREE.CapsuleGeometry(0.060, 0.19, 6, 10));
  const axeAssembly = addGroup(torso, 0, 0.24, 0.26);

  // Both arms positioned to hold the long axe shaft across her torso
  const armL = addGroup(torso, 0.28, 0.42, 0.02);
  addMesh(armL, armGeo, pal.skin, 0.01, -0.12, 0.03);
  const elL = addGroup(armL, 0.01, -0.24, 0.05);
  addMesh(elL, armGeo, pal.leather, -0.02, -0.11, 0.06, -0.4, 0, -0.2);
  addMesh(elL, sph, pal.gold, -0.04, -0.18, 0.10, 0, 0, 0, 0.068, 0.05, 0.068);
  addMesh(elL, sph, pal.skin, -0.05, -0.23, 0.12, 0, 0, 0, 0.062, 0.062, 0.062);

  const armR = addGroup(torso, -0.28, 0.42, 0.02);
  addMesh(armR, armGeo, pal.skin, -0.01, -0.12, 0.03);
  const elR = addGroup(armR, -0.01, -0.24, 0.05);
  addMesh(elR, armGeo, pal.leather, 0.02, -0.11, 0.06, -0.4, 0, 0.2);
  addMesh(elR, sph, pal.gold, 0.04, -0.18, 0.10, 0, 0, 0, 0.068, 0.05, 0.068);
  addMesh(elR, sph, pal.skin, 0.05, -0.23, 0.12, 0, 0, 0, 0.062, 0.062, 0.062);

  // Massive Twin-Crescent Battle-Axe (held diagonally in guard, sweeps horizontally during 360° spin!)
  // Shaft runs along +X / -X inside axeAssembly, axe head on -X (right) side extending outward
  addMesh(axeAssembly, cyl, pal.wood, -0.15, 0, 0, 0, 0, Math.PI * 0.5, 0.034, 1.38, 0.034);
  // Steel shaft bands & pommel cap
  addMesh(axeAssembly, cyl, pal.steel, 0.46, 0, 0, 0, 0, Math.PI * 0.5, 0.044, 0.10, 0.044);
  addMesh(axeAssembly, sph, pal.gold, 0.55, 0, 0, 0, 0, 0, 0.052, 0.052, 0.052);
  addMesh(axeAssembly, cyl, pal.steel, -0.48, 0, 0, 0, 0, Math.PI * 0.5, 0.046, 0.12, 0.046);
  // Central forged axe collar & top spear spike
  const axeHead = addGroup(axeAssembly, -0.76, 0, 0);
  addMesh(axeHead, cyl, pal.darkSteel, 0, 0, 0, 0, 0, Math.PI * 0.5, 0.072, 0.24, 0.072);
  addMesh(axeHead, cyl, pal.gold, 0, 0, 0, 0, 0, Math.PI * 0.5, 0.080, 0.06, 0.080);
  addMesh(axeHead, getUnitCone(), pal.brightSteel, -0.21, 0, 0, 0, 0, Math.PI * 0.5, 0.058, 0.24, 0.058);

  // Huge Twin Curved Crescent Battle-Axe Blades (beveled ExtrudeGeometry)
  const axeBladeGeo = cachedGeo('valk_axe_blade', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.07, 0.05);
    s.quadraticCurveTo(-0.14, 0.26, -0.26, 0.36);
    s.quadraticCurveTo(0.0, 0.48, 0.26, 0.36);
    s.quadraticCurveTo(0.14, 0.26, 0.07, 0.05);
    s.closePath();
    return makeExtrude(s, 0.022, 0.012, 0.012, 2);
  });
  // Twin blades flaring in +Z and -Z (horizontal cutting plane when spinning!)
  addMesh(axeHead, axeBladeGeo, pal.brightSteel, 0, 0, 0, Math.PI * 0.5, 0, 0);
  addMesh(axeHead, axeBladeGeo, pal.brightSteel, 0, 0, 0, -Math.PI * 0.5, 0, 0);
  // Gold boss rivets on axe head
  addMesh(axeHead, sph, pal.goldBright, 0, 0.06, 0, 0, 0, 0, 0.052, 0.03, 0.052);
  addMesh(axeHead, sph, pal.goldBright, 0, -0.06, 0, 0, 0, 0, 0.052, 0.03, 0.052);

  // Default battle-ready pose
  const BASE_SCALE = 1.15;
  body.scale.setScalar(BASE_SCALE);
  axeAssembly.rotation.set(0.12, -0.24, -0.22);
  armL.rotation.set(-0.55, 0.28, 0.15);
  armR.rotation.set(-0.55, -0.28, -0.15);

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 2.20,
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
      const breath = Math.sin(t * 2.9 + (u.id || 0)) * (0.014 + 0.010 * idle);
      const s = u.swingAnim > 0 ? Math.min(1, u.swingAnim) : 0;

      // Full dramatic 360-degree cubic whirl on u.swingAnim (1 -> 0):
      //   1.0 -> 0.72: coiled counter-twist anticipation
      //   0.72 -> 0.24: explosive cubic 360° whip
      //   0.24 -> 0.00: smooth deceleration follow-through
      let spinAngle = 0;
      let spinIntensity = 0;
      if (s > 0.0001) {
        if (s >= 0.72) {
          const wt = smoothCubic((1.0 - s) / 0.28);
          spinAngle = wt * 0.42;
          spinIntensity = wt * 0.45;
        } else if (s >= 0.24) {
          const st = easeInOutCubic((0.72 - s) / 0.48);
          spinAngle = 0.42 - st * (Math.PI * 2 + 0.42);
          spinIntensity = 0.45 + Math.sin(((0.72 - s) / 0.48) * Math.PI) * 0.55;
        } else {
          const rt = smoothCubic((0.24 - s) / 0.24);
          spinAngle = -Math.PI * 2;
          spinIntensity = (1 - rt) * 0.45;
        }
      }

      spinGroup.rotation.y = spinAngle;

      // Legs march cleanly (plant wide during spin!)
      legL.hip.rotation.x = -stride * 0.56 * (1 - spinIntensity * 0.7);
      legR.hip.rotation.x = stride * 0.56 * (1 - spinIntensity * 0.7);
      legL.knee.rotation.x = Math.max(0, strideCos * 0.55) + 0.06 * idle + spinIntensity * 0.25;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.55) + 0.06 * idle + spinIntensity * 0.25;

      body.position.y = Math.abs(Math.sin(wp)) * 0.068 * move + breath - spinIntensity * 0.06;
      torso.rotation.x = 0.10 * move + spinIntensity * 0.22;
      torso.rotation.y = stride * 0.16;

      // Ginger braids sway while running and whip centrifugally outward during spin!
      hairPivot.rotation.x = 0.12 + 0.18 * move + spinIntensity * 0.88 + Math.sin(t * 3.5 + (u.id || 0)) * 0.04;
      hairPivot.rotation.z = stride * 0.18 + spinIntensity * 0.35;

      // Battle-axe levels out horizontally at full sweeping extension during 360° spin!
      axeAssembly.position.z = 0.26 + spinIntensity * 0.22;
      axeAssembly.position.y = 0.24 + breath * 0.8 - spinIntensity * 0.04;
      axeAssembly.rotation.set(
        0.12 * (1 - spinIntensity),
        -0.24 * (1 - spinIntensity),
        -0.22 * (1 - spinIntensity)
      );
      armL.rotation.x = -0.55 - spinIntensity * 0.45 + stride * 0.15;
      armR.rotation.x = -0.55 - spinIntensity * 0.45 - stride * 0.15;
      armL.rotation.z = 0.15 + spinIntensity * 0.22;
      armR.rotation.z = -0.15 - spinIntensity * 0.22;
    },
  };
}

// ============================================================================
// 6. RUNNER (Bridge Runner / Hog Rider) — Sculpted War-Boar + Warrior (~2.16 tall)
// ============================================================================
function buildRunner(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.08;
  const squashRoot = addGroup(root, 0, 0, 0);
  squashRoot.scale.setScalar(BASE_SCALE);
  // Whole boar+rider assembly pitches smoothly during river jump!
  const mountPivot = addGroup(squashRoot, 0, 0.56, 0);

  const sph = getUnitSphere();
  const smoothSph = getSmoothSphere();
  const cyl = getUnitCyl();

  // ==================== WAR-BOAR MOUNT ====================
  const boarBody = addGroup(mountPivot, 0, 0, 0);

  // Muscular barrel-shaped boar torso, heavy shoulders & hindquarters
  addMesh(boarBody, smoothSph, pal.boarHide, 0, 0.08, 0.02, 0, 0, 0, 0.40, 0.36, 0.62);
  addMesh(boarBody, smoothSph, pal.boarHide, 0, 0.13, 0.26, 0, 0, 0, 0.38, 0.34, 0.36);
  addMesh(boarBody, smoothSph, pal.boarHide, 0, 0.06, -0.30, 0, 0, 0, 0.35, 0.32, 0.34);

  // Bristled dark mane ridge running down boar neck & back
  for (let i = 0; i < 6; i++) {
    const mz = 0.44 - i * 0.15;
    const my = 0.43 - i * 0.02;
    const mh = 0.13 - i * 0.01;
    addMesh(boarBody, getUnitCone(), pal.boarDark, 0, my, mz, -0.35, 0, 0, 0.075, mh, 0.10);
  }
  // Curly boar tail
  const tailGeo = cachedGeo('boar_tail', () =>
    makeTaperedTube(
      [
        [0, 0.16, -0.58],
        [0.05, 0.22, -0.68],
        [-0.02, 0.26, -0.71],
        [-0.05, 0.21, -0.67],
      ],
      0.032,
      0.012,
      10,
      6
    )
  );
  addMesh(boarBody, tailGeo, pal.boarDark);

  // Expressive Sculpted Boar Head
  const boarHead = addGroup(boarBody, 0, 0.14, 0.56);
  addMesh(boarHead, smoothSph, pal.boarHide, 0, 0.04, 0.06, 0, 0, 0, 0.28, 0.26, 0.28);
  // Broad pig snout + flat nasal disk + nostrils
  addMesh(boarHead, cyl, pal.boarHide, 0, -0.02, 0.27, Math.PI * 0.52, 0, 0, 0.135, 0.24, 0.125);
  addMesh(boarHead, cyl, pal.boarSnout, 0, -0.025, 0.39, Math.PI * 0.5, 0, 0, 0.138, 0.05, 0.105);
  addMesh(boarHead, sph, pal.boarDark, 0.05, -0.02, 0.415, 0, 0, 0, 0.026, 0.034, 0.018);
  addMesh(boarHead, sph, pal.boarDark, -0.05, -0.02, 0.415, 0, 0, 0, 0.026, 0.034, 0.018);
  // Expressive boar eyes + heavy brow
  addEyePair(boarHead, pal, 0.11, 0.22, 0.14, 0.040, pal.boarDark, 0.30);
  // Floppy pointed boar ears
  for (let side = -1; side <= 1; side += 2) {
    addMesh(boarHead, sph, pal.boarHide, side * 0.23, 0.21, 0.0, 0.15, side * 0.3, -side * 0.55, 0.11, 0.045, 0.09);
    addMesh(boarHead, sph, pal.boarSnout, side * 0.23, 0.195, 0.02, 0.15, side * 0.3, -side * 0.55, 0.075, 0.025, 0.06);
  }
  // Twin Curved Ivory Tusks!
  const tuskLGeo = cachedGeo('boar_tusk_l', () =>
    makeTaperedTube(
      [
        [0.11, -0.09, 0.26],
        [0.20, -0.06, 0.35],
        [0.23, 0.06, 0.42],
        [0.18, 0.17, 0.43],
      ],
      0.040,
      0.008,
      12,
      8
    )
  );
  const tuskRGeo = cachedGeo('boar_tusk_r', () =>
    makeTaperedTube(
      [
        [-0.11, -0.09, 0.26],
        [-0.20, -0.06, 0.35],
        [-0.23, 0.06, 0.42],
        [-0.18, 0.17, 0.43],
      ],
      0.040,
      0.008,
      12,
      8
    )
  );
  addMesh(boarHead, tuskLGeo, pal.bone);
  addMesh(boarHead, tuskRGeo, pal.bone);

  // Leather Harness & Royal Team Saddlecloth
  const saddleClothGeo = cachedGeo('boar_saddlecloth', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.28, -0.26);
    s.lineTo(0.28, -0.26);
    s.lineTo(0.28, 0.26);
    s.lineTo(-0.28, 0.26);
    s.closePath();
    return makeExtrude(s, 0.04, 0.015, 0.015, 2);
  });
  addMesh(boarBody, cachedGeo('boar_girth', () => new THREE.TorusGeometry(0.39, 0.036, 8, 22)), pal.darkLeather, 0, 0.09, 0.04, 0, 0, 0, 1.05, 0.96, 1.0);
  addMesh(boarBody, cachedGeo('boar_collar', () => new THREE.TorusGeometry(0.33, 0.034, 8, 20)), pal.leather, 0, 0.12, 0.38, 0.18, 0, 0);
  // Team saddlecloth draped over sides
  addMesh(boarBody, saddleClothGeo, pal.cloth, 0.38, 0.08, -0.02, 0, Math.PI * 0.5, 0.18);
  addMesh(boarBody, saddleClothGeo, pal.cloth, -0.38, 0.08, -0.02, 0, -Math.PI * 0.5, -0.18);
  addMesh(boarBody, sph, pal.leather, 0, 0.39, -0.02, 0, 0, 0, 0.32, 0.09, 0.34);
  // Brass harness rings
  for (let side = -1; side <= 1; side += 2) {
    addMesh(boarBody, cachedGeo('boar_ring', () => new THREE.TorusGeometry(0.052, 0.012, 6, 12)), pal.gold, side * 0.35, 0.12, 0.38, 0, Math.PI * 0.5, 0);
  }

  // 4 Articulated Galloping Boar Legs (mountPivot at y=0.56; hip at local y=-0.06 -> world y=0.50; hoof bottom at local y=-0.50 -> world y=0)
  const boarLegGeo = cachedGeo('boar_leg', () => new THREE.CapsuleGeometry(0.072, 0.24, 5, 10));
  function makeBoarLeg(side, zPos) {
    const leg = addGroup(boarBody, side * 0.24, -0.06, zPos);
    addMesh(leg, sph, pal.boarHide, 0, -0.04, 0, 0, 0, 0, 0.115, 0.14, 0.125);
    addMesh(leg, boarLegGeo, pal.boarHide, 0, -0.24, 0);
    // Cloven dark hoof planted cleanly at local y = -0.50 (world y = 0!)
    addMesh(leg, cyl, pal.boarDark, 0, -0.44, 0.02, 0, 0, 0, 0.068, 0.12, 0.085);
    return leg;
  }

  const bLegFL = makeBoarLeg(1, 0.34);
  const bLegFR = makeBoarLeg(-1, 0.34);
  const bLegBL = makeBoarLeg(1, -0.34);
  const bLegBR = makeBoarLeg(-1, -0.34);

  // ==================== WARRIOR RIDER (mounted at y = 0.42 -> world y = 0.98) ====================
  const rider = addGroup(boarBody, 0, 0.40, -0.02);

  // Rider legs gripping boar flanks
  const riderLegGeo = cachedGeo('runner_rleg', () => new THREE.CapsuleGeometry(0.082, 0.26, 6, 10));
  for (let side = -1; side <= 1; side += 2) {
    addMesh(rider, riderLegGeo, pal.skinBronze, side * 0.29, -0.10, 0.06, -0.32, 0, side * 0.32);
    addMesh(rider, sph, pal.darkLeather, side * 0.34, -0.28, 0.16, 0, 0, 0, 0.085, 0.075, 0.13);
  }
  // Leather loincloth + belt with gold buckle
  addMesh(rider, cyl, pal.darkLeather, 0, 0.06, 0, 0, 0, 0, 0.21, 0.16, 0.18);
  addMesh(rider, cyl, pal.gold, 0, 0.12, 0.185, Math.PI * 0.5, 0, 0, 0.065, 0.03, 0.065);

  // Muscular Bare-Chested Warrior Torso
  const riderTorso = addGroup(rider, 0, 0.14, 0);
  addMesh(riderTorso, smoothSph, pal.skinBronze, 0, 0.25, 0.01, 0, 0, 0, 0.26, 0.28, 0.21);
  // Sculpted pectoral muscles & diagonal team shoulder sash
  for (let side = -1; side <= 1; side += 2) {
    addMesh(riderTorso, sph, pal.skinBronze, side * 0.11, 0.31, 0.15, 0, 0, 0, 0.115, 0.095, 0.08);
  }
  addMesh(riderTorso, cachedGeo('runner_sash', () => new THREE.CapsuleGeometry(0.038, 0.44, 5, 8)), pal.clothBright, 0, 0.26, 0.16, 0.08, 0, 0.65);

  // Expressive Mohawked Warrior Head (world y ~1.55 -> top of mohawk ~2.16)
  const riderHead = addGroup(riderTorso, 0, 0.50, 0.02);
  addMesh(riderHead, cyl, pal.skinBronze, 0, 0.04, 0, 0, 0, 0, 0.085, 0.10, 0.085);
  addMesh(riderHead, smoothSph, pal.skinBronze, 0, 0.20, 0.01, 0, 0, 0, 0.172, 0.19, 0.18);
  // Intense wide eyes & brows
  addEyePair(riderHead, pal, 0.22, 0.165, 0.068, 0.033, pal.hairBlack, 0.28);
  // Sculpted nose
  addMesh(riderHead, sph, pal.skinBronze, 0, 0.178, 0.195, 0, 0, 0, 0.034, 0.034, 0.042);
  // Iconic Thick Dark Goatee & Mustache
  addMesh(riderHead, sph, pal.hairBlack, 0, 0.085, 0.15, 0, 0, 0, 0.105, 0.088, 0.095);
  addMesh(riderHead, cachedGeo('runner_stache', () => new THREE.CapsuleGeometry(0.025, 0.08, 4, 8)), pal.hairBlack, 0, 0.132, 0.175, 0, 0, Math.PI * 0.5);
  // Tall Sculpted Black Mohawk Crest running front-to-back!
  const mohawkGeo = cachedGeo('runner_mohawk', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.04, 0.0);
    s.lineTo(0.16, 0.02);
    s.quadraticCurveTo(0.24, 0.18, 0.12, 0.26);
    s.quadraticCurveTo(-0.04, 0.28, -0.18, 0.20);
    s.quadraticCurveTo(-0.24, 0.08, -0.17, -0.06);
    s.lineTo(-0.04, 0.0);
    return makeExtrude(s, 0.072, 0.018, 0.018, 2);
  });
  addMesh(riderHead, mohawkGeo, pal.hairBlack, 0, 0.31, 0.0, 0, Math.PI * 0.5, 0);
  // Gold ear hoop accents
  for (let side = -1; side <= 1; side += 2) {
    addMesh(riderHead, cachedGeo('runner_earring', () => new THREE.TorusGeometry(0.03, 0.008, 6, 12)), pal.gold, side * 0.178, 0.17, 0.0, 0, Math.PI * 0.5, 0);
  }

  // Rider Left Arm (gripping reins/harness)
  const rArmGeo = cachedGeo('runner_arm', () => new THREE.CapsuleGeometry(0.068, 0.18, 6, 10));
  const rArmL = addGroup(riderTorso, 0.29, 0.40, 0.02);
  addMesh(rArmL, sph, pal.skinBronze, 0, 0, 0, 0, 0, 0, 0.095, 0.095, 0.095);
  addMesh(rArmL, rArmGeo, pal.skinBronze, 0, -0.14, 0.04, -0.25, 0, 0);
  // Gold wristband
  addMesh(rArmL, cyl, pal.gold, 0, -0.25, 0.09, -0.35, 0, 0, 0.072, 0.065, 0.072);
  addMesh(rArmL, sph, pal.skinBronze, 0, -0.32, 0.12, 0, 0, 0, 0.072, 0.072, 0.072);

  // Rider Right Arm (gripping Massive Iron-Headed Warhammer!)
  const rArmR = addGroup(riderTorso, -0.29, 0.40, 0.02);
  addMesh(rArmR, sph, pal.skinBronze, 0, 0, 0, 0, 0, 0, 0.095, 0.095, 0.095);
  addMesh(rArmR, rArmGeo, pal.skinBronze, 0, -0.13, 0.02);
  // Brass bicep band
  addMesh(rArmR, cyl, pal.gold, 0, -0.12, 0.02, 0, 0, 0, 0.076, 0.045, 0.076);
  const rElR = addGroup(rArmR, 0, -0.24, 0.02);
  addMesh(rElR, rArmGeo, pal.skinBronze, 0, -0.11, 0.02);
  // Gleaming Gold Wristband
  addMesh(rElR, cyl, pal.goldBright, 0, -0.18, 0.03, 0, 0, 0, 0.075, 0.07, 0.075);
  const rHandR = addGroup(rElR, 0, -0.25, 0.04);
  addMesh(rHandR, sph, pal.skinBronze, 0, 0, 0, 0, 0, 0, 0.075, 0.075, 0.075);

  // Massive Iron-Headed Warhammer
  const hammer = addGroup(rHandR, 0, 0, 0.02, Math.PI * 0.36, 0, 0);
  addMesh(hammer, cyl, pal.wood, 0, 0.22, 0, 0, 0, 0, 0.035, 0.72, 0.035);
  addMesh(hammer, sph, pal.gold, 0, -0.15, 0, 0, 0, 0, 0.048, 0.048, 0.048);
  // Forged chamfered iron hammer head (LatheGeometry cylinder with beveled strike faces)
  const hammerHeadGeo = cachedGeo('runner_hammer_head', () =>
    makeLathe(
      [
        [0.105, -0.22],
        [0.145, -0.17],
        [0.142, 0.0],
        [0.145, 0.17],
        [0.105, 0.22],
      ],
      8
    )
  );
  addMesh(hammer, hammerHeadGeo, pal.darkSteel, 0, 0.56, 0, Math.PI * 0.5, 0, 0);
  // Iron collar & gold top stud
  addMesh(hammer, cyl, pal.steel, 0, 0.56, 0, 0, 0, 0, 0.088, 0.18, 0.16);
  addMesh(hammer, getUnitCone(), pal.gold, 0, 0.72, 0, 0, 0, 0, 0.052, 0.12, 0.052);

  // Default heroic pose
  rArmL.rotation.set(-0.72, 0.15, 0.12);
  rArmR.rotation.set(-0.95, 0, -0.24);
  rElR.rotation.set(-0.55, 0, 0);

  const motion = makeMotionTracker();
  let jumpBlend = 0;

  return {
    root,
    headHeight: 2.52,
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

      const targetJump = u.jumping ? 1 : 0;
      jumpBlend += (targetJump - jumpBlend) * Math.min(1, safeDt * 16);

      // Bounding War-Boar Gallop Cycle
      const gFront = Math.sin(wp) * move;
      const gBack = Math.sin(wp + 2.35) * move;
      const runFL = -gFront * 0.78;
      const runFR = -Math.sin(wp + 0.45) * move * 0.78;
      const runBL = -gBack * 0.78;
      const runBR = -Math.sin(wp + 2.80) * move * 0.78;

      const jp = Math.max(0, Math.min(1, u.jumpProgress || 0));
      const jumpPitch = -Math.cos(jp * Math.PI) * 0.62;
      const jumpLift = Math.sin(jp * Math.PI) * 0.16;

      bLegFL.rotation.x = runFL * (1 - jumpBlend) + -0.85 * jumpBlend;
      bLegFR.rotation.x = runFR * (1 - jumpBlend) + -0.75 * jumpBlend;
      bLegBL.rotation.x = runBL * (1 - jumpBlend) + 0.88 * jumpBlend;
      bLegBR.rotation.x = runBR * (1 - jumpBlend) + 0.78 * jumpBlend;

      const breath = Math.sin(t * 3.0 + (u.id || 0)) * (0.014 + 0.010 * idle);
      const runY = 0.56 + Math.abs(Math.sin(wp)) * 0.11 * move + breath;
      const runPitch = Math.cos(wp) * 0.10 * move;
      mountPivot.position.y = runY * (1 - jumpBlend) + (0.56 + jumpLift) * jumpBlend;
      mountPivot.rotation.x = runPitch * (1 - jumpBlend) + jumpPitch * jumpBlend;
      boarHead.rotation.x = (-Math.cos(wp) * 0.08 * move + Math.sin(t * 4.0 + (u.id || 0)) * 0.03) * (1 - jumpBlend) + -0.18 * jumpBlend;

      // Rider bounces in saddle and smashes warhammer overhead!
      rider.position.y = 0.40 + Math.abs(Math.cos(wp)) * 0.05 * move * (1 - jumpBlend);
      riderTorso.rotation.x = (0.12 * move - wind * 0.30 + strike * 0.48) * (1 - jumpBlend) + 0.15 * jumpBlend;
      riderTorso.rotation.y = (-wind * 0.32 + strike * 0.36) * (1 - jumpBlend);
      rArmL.rotation.x = -0.72 + Math.cos(wp) * 0.10 * move * (1 - jumpBlend);

      // Overhead cubic warhammer smash (or raised skyward mid-leap!)
      const runArmR = -0.95 - Math.sin(wp) * 0.18 * move - wind * 1.68 + strike * 1.58;
      const runArmRZ = -0.24 - wind * 0.24 + strike * 0.22;
      const runElR = -0.55 - wind * 0.32 + strike * 0.46;
      rArmR.rotation.x = runArmR * (1 - jumpBlend) + -2.45 * jumpBlend;
      rArmR.rotation.z = runArmRZ * (1 - jumpBlend) + -0.35 * jumpBlend;
      rElR.rotation.x = runElR * (1 - jumpBlend) + -0.30 * jumpBlend;
    },
  };
}

// ============================================================================
// 7. GRAND CHANG (★ Signature Champion) — Obsidian & Gold Imperial Paladin (~2.76 tall)
// ============================================================================
function buildGrandChang(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const body = addGroup(root, 0, 0, 0);
  body.scale.setScalar(0.96);

  const sph = getUnitSphere();
  const smoothSph = getSmoothSphere();
  const cyl = getUnitCyl();

  // --- Tall Sculpted Obsidian-and-Gold Plate Legs (hip at y = 0.96, sabatons at y = 0) ---
  const thighGeo = cachedGeo('gc_thigh', () => new THREE.CapsuleGeometry(0.145, 0.28, 6, 12));
  const greaveGeo = cachedGeo('gc_greave', () =>
    makeLathe(
      [
        [0.115, 0.0],
        [0.13, 0.10],
        [0.125, 0.24],
        [0.148, 0.42],
        [0.162, 0.49],
      ],
      16
    )
  );

  function makeLeg(side) {
    const hip = addGroup(body, side * 0.23, 0.96, 0);
    addMesh(hip, thighGeo, pal.obsidian, 0, -0.20, 0);
    addMesh(hip, sph, pal.gold, 0, -0.18, 0.11, 0, 0, 0, 0.07, 0.16, 0.055);
    const knee = addGroup(hip, 0, -0.46, 0);
    // Lion-trimmed gilded knee cop
    addMesh(knee, smoothSph, pal.gold, 0, 0.01, 0.105, 0, 0, 0, 0.115, 0.12, 0.095);
    addMesh(knee, sph, pal.obsidian, 0, 0.01, 0.17, 0, 0, 0, 0.045, 0.045, 0.035);
    // Obsidian greave + gold shin ridge
    addMesh(knee, greaveGeo, pal.obsidian, 0, -0.48, 0);
    addMesh(knee, cyl, pal.gold, 0, -0.24, 0.135, 0, 0, 0, 0.028, 0.36, 0.022);
    // Articulated imperial sabaton planted at y = -0.50 (0.96 - 0.46 - 0.50 = 0)
    addMesh(knee, sph, pal.obsidian, 0, -0.44, 0.08, 0, 0, 0, 0.125, 0.06, 0.22);
    addMesh(knee, sph, pal.gold, 0, -0.41, 0.13, 0, 0, 0, 0.105, 0.065, 0.175);
    return { hip, knee };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // --- Commanding Obsidian & Burnished-Gold Full Plate Torso (y = 1.00) ---
  const torso = addGroup(body, 0, 1.00, 0);

  // Royal team imperial tabard front & back with gold hem trim
  const imperialTabardGeo = cachedGeo('gc_tabard', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.20, 0);
    s.lineTo(0.20, 0);
    s.lineTo(0.24, -0.56);
    s.lineTo(0, -0.66);
    s.lineTo(-0.24, -0.56);
    s.closePath();
    return makeExtrude(s, 0.042, 0.012, 0.012, 2);
  });
  addMesh(torso, imperialTabardGeo, pal.cloth, 0, 0.02, 0.24, -0.05, 0, 0);
  addMesh(torso, cyl, pal.gold, 0, -0.28, 0.27, -0.05, 0, 0, 0.024, 0.54, 0.014);
  // Hip armored tassets lined with royal gold
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, sph, pal.obsidian, side * 0.30, -0.08, 0.02, 0, 0, side * 0.26, 0.11, 0.24, 0.23);
    addMesh(torso, sph, pal.gold, side * 0.34, -0.10, 0.02, 0, 0, side * 0.26, 0.04, 0.20, 0.19);
  }

  // Sculpted obsidian-and-gold imperial cuirass
  const gcCuirassGeo = cachedGeo('gc_cuirass', () =>
    makeLathe(
      [
        [0.28, 0.0],
        [0.34, 0.14],
        [0.42, 0.42],
        [0.44, 0.62],
        [0.35, 0.74],
        [0.22, 0.80],
      ],
      18
    )
  );
  addMesh(torso, gcCuirassGeo, pal.obsidian, 0, 0.02, 0, 0, 0, 0, 1.05, 1.0, 0.86);
  // Intricate burnished-gold chest filigree & imperial sun-crest
  addMesh(torso, sph, pal.goldBright, 0, 0.46, 0.34, 0, 0, 0, 0.125, 0.14, 0.065);
  addMesh(torso, cachedGeo('gc_chest_gem', () => new THREE.OctahedronGeometry(0.065, 0)), pal.gem, 0, 0.46, 0.39);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(torso, cachedGeo('gc_filigree', () => new THREE.CapsuleGeometry(0.026, 0.24, 4, 8)), pal.gold, side * 0.18, 0.48, 0.31, 0, side * 0.35, side * 0.78);
    addMesh(torso, cachedGeo('gc_filigree2', () => new THREE.CapsuleGeometry(0.022, 0.22, 4, 8)), pal.gold, side * 0.16, 0.28, 0.30, 0, side * 0.3, -side * 0.62);
  }
  // High gilded gorget collar
  addMesh(torso, cachedGeo('gc_gorget', () => new THREE.TorusGeometry(0.24, 0.052, 10, 22)), pal.gold, 0, 0.76, 0.0, Math.PI * 0.5, 0, 0);
  // Ornate belt with glowing gem buckle
  addMesh(torso, cachedGeo('gc_belt', () => new THREE.TorusGeometry(0.32, 0.055, 10, 22)), pal.gold, 0, 0.05, 0, Math.PI * 0.5, 0, 0, 1.04, 0.88, 1.0);
  addMesh(torso, cachedGeo('gc_belt_gem', () => new THREE.OctahedronGeometry(0.072, 0)), pal.gem, 0, 0.05, 0.33);

  // --- Articulated 3-Segment Billowing Royal Team Cape (ripples behind him!) ---
  function makeCapeSegment(topW, botW, segH) {
    return cachedGeo(`gc_cape_${topW}_${botW}_${segH}`, () => {
      const s = new THREE.Shape();
      s.moveTo(-topW, 0);
      s.lineTo(topW, 0);
      s.lineTo(botW, -segH);
      s.lineTo(-botW, -segH);
      s.closePath();
      return makeExtrude(s, 0.032, 0.012, 0.012, 1);
    });
  }
  const cape1 = addGroup(torso, 0, 0.74, -0.26, 0.24, 0, 0);
  addMesh(cape1, makeCapeSegment(0.34, 0.42, 0.44), pal.cloth, 0, 0, 0);
  // Gold mantle clasps
  for (let side = -1; side <= 1; side += 2) {
    addMesh(cape1, sph, pal.goldBright, side * 0.28, -0.02, 0.04, 0, 0, 0, 0.065, 0.065, 0.05);
  }
  const cape2 = addGroup(cape1, 0, -0.42, 0, 0.14, 0, 0);
  addMesh(cape2, makeCapeSegment(0.42, 0.50, 0.46), pal.clothDeep, 0, 0, 0);
  const cape3 = addGroup(cape2, 0, -0.44, 0, 0.14, 0, 0);
  addMesh(cape3, makeCapeSegment(0.50, 0.58, 0.46), pal.cloth, 0, 0, 0);
  // Gold embroidered hem trim on bottom cape segment
  addMesh(cape3, cyl, pal.gold, 0, -0.45, 0, 0, 0, Math.PI * 0.5, 0.026, 1.14, 0.036);

  // --- Visored Knightly Obsidian Helm & Jeweled 3D Multi-Spike Gold Chang Crown ---
  const head = addGroup(torso, 0, 0.80, 0.02);
  const gcHelmGeo = cachedGeo('gc_helm', () =>
    makeLathe(
      [
        [0.18, 0.0],
        [0.235, 0.08],
        [0.245, 0.24],
        [0.225, 0.36],
        [0.155, 0.44],
        [0.02, 0.47],
      ],
      16
    )
  );
  addMesh(head, gcHelmGeo, pal.obsidian, 0, 0.02, 0);
  // Sculpted angular knightly visor faceplate with gold trim
  const gcVisorPlateGeo = cachedGeo('gc_visor_plate', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.18, 0.14);
    s.lineTo(0.18, 0.14);
    s.lineTo(0.14, -0.10);
    s.lineTo(0, -0.16);
    s.lineTo(-0.14, -0.10);
    s.closePath();
    return makeExtrude(s, 0.09, 0.016, 0.016, 2);
  });
  addMesh(head, gcVisorPlateGeo, pal.obsidian, 0, 0.18, 0.18);
  addMesh(head, cyl, pal.gold, 0, 0.17, 0.245, 0, 0, 0, 0.022, 0.28, 0.022);
  // Glowing Visor Eye Slits (flare brighter when charging!)
  for (let side = -1; side <= 1; side += 2) {
    addMesh(head, sph, pal.glow, side * 0.075, 0.235, 0.235, 0, side * 0.28, -side * 0.16, 0.058, 0.020, 0.025);
  }

  // Gleaming Jeweled 3D Multi-Spike Gold Chang Crown!
  const crown = addGroup(head, 0, 0.36, 0);
  addMesh(crown, cachedGeo('gc_crown_band', () => new THREE.TorusGeometry(0.228, 0.036, 10, 24)), pal.goldBright, 0, 0.02, 0, Math.PI * 0.5, 0, 0);
  // 5 Tall Beveled Imperial Spikes around the crown (front center spike tallest!)
  const spikeGeo = cachedGeo('gc_crown_spike', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.055, 0);
    s.lineTo(0.055, 0);
    s.lineTo(0.024, 0.18);
    s.lineTo(0, 0.28);
    s.lineTo(-0.024, 0.18);
    s.closePath();
    return makeExtrude(s, 0.028, 0.010, 0.010, 2);
  });
  const spikeAngles = [0, 0.68, -0.68, 1.55, -1.55, Math.PI];
  for (let i = 0; i < spikeAngles.length; i++) {
    const a = spikeAngles[i];
    const isCenter = i === 0;
    const sc = isCenter ? 1.38 : i <= 2 ? 1.05 : 0.85;
    const sx = Math.sin(a) * 0.225;
    const sz = Math.cos(a) * 0.225;
    addMesh(crown, spikeGeo, pal.goldBright, sx, 0.03, sz, -0.15 * Math.cos(a), a, 0.15 * Math.sin(a), sc, sc, sc);
    // Gold orb finial atop each spike
    addMesh(crown, sph, pal.goldBright, sx * 1.12, 0.03 + 0.28 * sc, sz * 1.12, 0, 0, 0, 0.032 * sc, 0.032 * sc, 0.032 * sc);
  }
  // Royal jeweled front emblem on crown
  addMesh(crown, cachedGeo('gc_crown_gem', () => new THREE.OctahedronGeometry(0.055, 0)), pal.gem, 0, 0.04, 0.265);
  addMesh(crown, cachedGeo('gc_crown_gem_s', () => new THREE.OctahedronGeometry(0.036, 0)), pal.glow, 0.15, 0.04, 0.21);
  addMesh(crown, cachedGeo('gc_crown_gem_s', () => new THREE.OctahedronGeometry(0.036, 0)), pal.glow, -0.15, 0.04, 0.21);

  // --- Massive Gilded Lion-Crested Pauldrons & Articulated Arms ---
  const lionPauldronGeo = cachedGeo('gc_pauldron', () =>
    new THREE.SphereGeometry(0.27, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)
  );
  const gcArmGeo = cachedGeo('gc_arm', () => new THREE.CapsuleGeometry(0.098, 0.25, 6, 12));

  function makeLionPauldron(parent, side) {
    const p = addGroup(parent, side * 0.06, 0.04, 0, 0, 0, -side * 0.42);
    addMesh(p, lionPauldronGeo, pal.obsidian, 0, 0, 0);
    addMesh(p, cachedGeo('gc_p_rim', () => new THREE.TorusGeometry(0.25, 0.032, 8, 20)), pal.gold, 0, -0.05, 0, Math.PI * 0.5, 0, 0);
    // Sculpted 3D Golden Lion-Head Relief on outer shoulder!
    const lion = addGroup(p, side * 0.15, 0.10, 0.05, 0, side * 1.15, 0);
    // Lion mane sunburst ring
    for (let m = 0; m < 8; m++) {
      const a = (m / 8) * Math.PI * 2;
      addMesh(lion, getUnitCone(), pal.gold, Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.01, 0, 0, a - Math.PI * 0.5, 0.042, 0.095, 0.032);
    }
    // Lion face & snout
    addMesh(lion, smoothSph, pal.goldBright, 0, 0, 0.05, 0, 0, 0, 0.095, 0.095, 0.085);
    addMesh(lion, sph, pal.gold, 0, -0.03, 0.12, 0, 0, 0, 0.052, 0.042, 0.052);
    addMesh(lion, sph, pal.glow, 0.038, 0.025, 0.12, 0, 0, 0, 0.018, 0.018, 0.016);
    addMesh(lion, sph, pal.glow, -0.038, 0.025, 0.12, 0, 0, 0, 0.018, 0.018, 0.016);
  }

  // LEFT ARM (+X): Armored Obsidian-and-Gold Gauntlet
  const armL = addGroup(torso, 0.50, 0.66, 0.02);
  makeLionPauldron(armL, 1);
  addMesh(armL, gcArmGeo, pal.obsidian, 0.04, -0.20, 0);
  const elL = addGroup(armL, 0.04, -0.37, 0);
  addMesh(elL, sph, pal.gold, 0, 0, 0, 0, 0, 0, 0.11, 0.11, 0.11);
  addMesh(elL, gcArmGeo, pal.obsidian, 0, -0.18, 0.02);
  addMesh(elL, cyl, pal.gold, 0, -0.28, 0.03, 0, 0, 0, 0.115, 0.08, 0.115);
  // Armored clawed gauntlet fist
  addMesh(elL, smoothSph, pal.goldBright, 0, -0.37, 0.05, 0, 0, 0, 0.115, 0.115, 0.12);

  // RIGHT ARM (-X): Massive Gilded Imperial Greatsword!
  const armR = addGroup(torso, -0.50, 0.66, 0.02);
  makeLionPauldron(armR, -1);
  addMesh(armR, gcArmGeo, pal.obsidian, -0.04, -0.20, 0);
  const elR = addGroup(armR, -0.04, -0.37, 0);
  addMesh(elR, sph, pal.gold, 0, 0, 0, 0, 0, 0, 0.11, 0.11, 0.11);
  addMesh(elR, gcArmGeo, pal.obsidian, 0, -0.18, 0.02);
  addMesh(elR, cyl, pal.gold, 0, -0.28, 0.03, 0, 0, 0, 0.115, 0.08, 0.115);
  const handR = addGroup(elR, 0, -0.37, 0.05);
  addMesh(handR, smoothSph, pal.goldBright, 0, 0, 0, 0, 0, 0, 0.115, 0.115, 0.12);

  // Colossal Gilded Greatsword (~2.05 units long with fuller groove & winged crossguard!)
  const greatsword = addGroup(handR, 0, -0.02, 0.06, Math.PI * 0.35, 0, 0);
  // Two-handed wrapped leather grip & jeweled gold pommel
  addMesh(greatsword, cyl, pal.darkLeather, 0, -0.14, 0, 0, 0, 0, 0.042, 0.42, 0.042);
  addMesh(greatsword, sph, pal.goldBright, 0, -0.38, 0, 0, 0, 0, 0.085, 0.085, 0.085);
  addMesh(greatsword, cachedGeo('gc_pommel_gem', () => new THREE.OctahedronGeometry(0.05, 0)), pal.gem, 0, -0.45, 0);
  // Swept Winged Imperial Gold Crossguard
  const wingGuardGeo = cachedGeo('gc_wing_guard', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.34, 0.07);
    s.quadraticCurveTo(-0.18, -0.02, 0, -0.04);
    s.quadraticCurveTo(0.18, -0.02, 0.34, 0.07);
    s.lineTo(0.28, 0.16);
    s.quadraticCurveTo(0.12, 0.06, 0, 0.09);
    s.quadraticCurveTo(-0.12, 0.06, -0.28, 0.16);
    s.closePath();
    return makeExtrude(s, 0.062, 0.016, 0.016, 2);
  });
  addMesh(greatsword, wingGuardGeo, pal.goldBright, 0, 0.10, 0);
  addMesh(greatsword, cachedGeo('gc_guard_gem', () => new THREE.OctahedronGeometry(0.058, 0)), pal.gem, 0, 0.11, 0.045);
  // Colossal Beveled Greatsword Blade + Dark Obsidian Fuller Groove + Gold Ricasso
  const gsBladeGeo = cachedGeo('gc_gs_blade', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.115, 0);
    s.lineTo(0.115, 0);
    s.lineTo(0.095, 1.32);
    s.lineTo(0, 1.62);
    s.lineTo(-0.095, 1.32);
    s.closePath();
    return makeExtrude(s, 0.026, 0.018, 0.018, 2);
  });
  addMesh(greatsword, gsBladeGeo, pal.brightSteel, 0, 0.15, 0);
  // Central fuller groove (recessed obsidian-and-gold inlay)
  addMesh(greatsword, cyl, pal.obsidian, 0, 0.72, 0, 0, 0, 0, 0.032, 1.05, 0.034);
  addMesh(greatsword, cyl, pal.goldBright, 0, 0.34, 0, 0, 0, 0, 0.045, 0.32, 0.038);

  // Regal default stance
  const BASE_SCALE = 1.04;
  body.scale.setScalar(BASE_SCALE);
  armL.rotation.set(-0.26, 0.12, 0.18);
  elL.rotation.set(-0.42, 0, 0);
  armR.rotation.set(-0.42, -0.10, -0.22);
  elR.rotation.set(-0.45, 0, 0);

  const motion = makeMotionTracker();
  let chargeBlend = 0;

  return {
    root,
    headHeight: 3.16,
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
      const breath = Math.sin(t * 2.2 + (u.id || 0)) * (0.020 + 0.014 * idle);
      const { wind, strike } = swingPhases(u.swingAnim);

      // Smoothly blend into aggressive Charging Lance Stance when u.charging is true!
      const targetCharge = u.charging ? 1 : 0;
      chargeBlend += (targetCharge - chargeBlend) * Math.min(1, safeDt * 10);

      // Golden crest & visor glow intensely brighter during charge!
      pal.setDynamicGlow(pal.goldBright, 0.16 + chargeBlend * 1.35 + strike * 0.6);
      pal.setDynamicGlow(pal.glow, 2.0 + chargeBlend * 2.2 + strike * 1.0);
      pal.setDynamicGlow(pal.gem, 0.95 + chargeBlend * 1.4);

      // Heroic stride (longer, more driven while charging)
      const strideAmp = 0.52 + chargeBlend * 0.30;
      legL.hip.rotation.x = -stride * strideAmp;
      legR.hip.rotation.x = stride * strideAmp;
      legL.knee.rotation.x = Math.max(0, strideCos * 0.55) + 0.08 + chargeBlend * 0.14;
      legR.knee.rotation.x = Math.max(0, -strideCos * 0.55) + 0.08 + chargeBlend * 0.14;

      body.position.y = Math.abs(Math.sin(wp)) * (0.07 + chargeBlend * 0.05) * move + breath;

      // Torso: leans aggressively forward during charge, unleashes massive horizontal cleave on swing!
      torso.rotation.x = 0.08 * move + chargeBlend * 0.34 - wind * 0.16 + strike * 0.24;
      torso.rotation.y = stride * 0.14 - chargeBlend * 0.24 - wind * 0.88 + strike * 1.18;
      head.rotation.y = -torso.rotation.y * 0.65;
      head.rotation.x = -torso.rotation.x * 0.55;

      // Dynamic 3-segment billowing royal cape (ripples smoothly, streams dramatically when charging!)
      const capeSpeed = 4.2 + move * 4.5 + chargeBlend * 8.5;
      const capeLift = 0.24 + move * 0.24 + chargeBlend * 0.78 + strike * 0.35;
      cape1.rotation.x = capeLift + Math.sin(t * capeSpeed) * (0.08 + chargeBlend * 0.10);
      cape2.rotation.x = 0.14 + chargeBlend * 0.22 + Math.sin(t * capeSpeed - 1.05) * (0.12 + chargeBlend * 0.14);
      cape3.rotation.x = 0.14 + chargeBlend * 0.18 + Math.sin(t * capeSpeed - 2.1) * (0.16 + chargeBlend * 0.16);
      cape1.rotation.z = -torso.rotation.y * 0.18;

      // Left armored gauntlet balances charge & sweeping cleave
      armL.rotation.x = -0.26 + stride * 0.32 + breath * 1.1 + chargeBlend * 0.55 + strike * 0.45;
      armL.rotation.z = 0.18 + chargeBlend * 0.25 + strike * 0.35;
      elL.rotation.x = -0.42 - chargeBlend * 0.30;

      // Right Greatsword Arm:
      //  - During CHARGE: lowers Greatsword straight forward like an unstoppable charging lance!
      //  - During ATTACK: sweeps horizontally across a huge 140° royal cleave!
      const lanceArmX = -1.22;
      const lanceElX = -0.18;
      const lanceSwordX = Math.PI * 0.48;

      const baseArmX = -0.42 - stride * 0.26;
      const cArmX = baseArmX * (1 - chargeBlend) + lanceArmX * chargeBlend;
      const cElX = -0.45 * (1 - chargeBlend) + lanceElX * chargeBlend;

      // Horizontal cubic cleave swing
      armR.rotation.x = cArmX - wind * 0.88 - strike * 0.34;
      armR.rotation.y = -0.10 - wind * 0.78 + strike * 1.28;
      armR.rotation.z = -0.22 + chargeBlend * 0.14 - wind * 0.78 + strike * 0.68;
      elR.rotation.x = cElX + wind * 0.15 + strike * 0.20;
      greatsword.rotation.x = Math.PI * 0.35 * (1 - chargeBlend) + lanceSwordX * chargeBlend + strike * 0.22;
      greatsword.rotation.z = (wind + strike) * 0.65;
    },
  };
}

// ============================================================================
// 8. CHANG CANNON (★ Signature Siege) — Rolling Brass Mortar Carriage + Engineer (~1.96 tall)
// ============================================================================
function buildChangCannon(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();
  const BASE_SCALE = 1.08;
  const squashRoot = addGroup(root, 0, 0, 0);
  squashRoot.scale.setScalar(BASE_SCALE);

  const sph = getUnitSphere();
  const smoothSph = getSmoothSphere();
  const cyl = getUnitCyl();

  // Carriage assembly (jolts slightly backward on firing recoil)
  const carriage = addGroup(squashRoot, 0, 0, 0.18);

  // --- TWO Large Detailed Spoked 3D Wooden Wheels (radius = 0.48, hub at y = 0.48 -> rim at y = 0!) ---
  const wheelR = 0.48;
  const wheelTireGeo = cachedGeo('cc_wheel_tire', () => new THREE.TorusGeometry(wheelR - 0.032, 0.036, 10, 26));
  const wheelWoodGeo = cachedGeo('cc_wheel_wood', () => new THREE.TorusGeometry(wheelR - 0.078, 0.038, 8, 24));
  const spokeGeo = cachedGeo('cc_wheel_spoke', () => new THREE.CylinderGeometry(0.022, 0.028, (wheelR - 0.08) * 2, 8));

  function makeWheel(side) {
    const w = addGroup(carriage, side * 0.56, wheelR, 0.05);
    // Outer iron tire rim + inner wooden felloe ring
    addMesh(w, wheelTireGeo, pal.darkSteel, 0, 0, 0, 0, Math.PI * 0.5, 0);
    addMesh(w, wheelWoodGeo, pal.wood, 0, 0, 0, 0, Math.PI * 0.5, 0);
    // 8 radial wooden spokes
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      addMesh(w, spokeGeo, pal.wood, 0, 0, 0, a, 0, 0);
    }
    // Iron rivets around outer rim
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addMesh(w, sph, pal.gold, side * 0.03, Math.cos(a) * (wheelR - 0.045), Math.sin(a) * (wheelR - 0.045), 0, 0, 0, 0.020, 0.020, 0.020);
    }
    // Central wooden nave hub + gleaming burnished-gold hubcap
    addMesh(w, cyl, pal.darkWood, 0, 0, 0, 0, 0, Math.PI * 0.5, 0.11, 0.14, 0.11);
    addMesh(w, smoothSph, pal.goldBright, side * 0.085, 0, 0, 0, 0, 0, 0.075, 0.095, 0.095);
    addMesh(w, sph, pal.gold, side * 0.15, 0, 0, 0, 0, 0, 0.038, 0.038, 0.038);
    return w;
  }

  const wheelL = makeWheel(1);
  const wheelRMesh = makeWheel(-1);

  // --- Heavy Timber Artillery Chassis Frame & Push Handles ---
  // Heavy iron-bound wooden axle beam
  addMesh(carriage, cyl, pal.darkWood, 0, wheelR, 0.05, 0, 0, Math.PI * 0.5, 0.068, 1.16, 0.068);
  // Twin side cheek carriage beams extending forward and backward into push handles
  const cheekGeo = cachedGeo('cc_cheek', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.78, 0.04);
    s.lineTo(-0.56, 0.10);
    s.lineTo(0.42, 0.24);
    s.lineTo(0.48, -0.06);
    s.lineTo(-0.48, -0.10);
    s.lineTo(-0.78, -0.04);
    s.closePath();
    return makeExtrude(s, 0.085, 0.014, 0.014, 2);
  });
  for (let side = -1; side <= 1; side += 2) {
    addMesh(carriage, cheekGeo, pal.wood, side * 0.34, 0.58, 0.02, 0, Math.PI * 0.5, 0);
    // Iron reinforcement brackets & gold bolts
    addMesh(carriage, cyl, pal.darkSteel, side * 0.35, 0.70, 0.06, 0, 0, Math.PI * 0.5, 0.09, 0.11, 0.09);
    addMesh(carriage, sph, pal.gold, side * 0.39, 0.62, 0.32, 0, 0, 0, 0.032, 0.032, 0.032);
    addMesh(carriage, sph, pal.gold, side * 0.39, 0.58, -0.30, 0, 0, 0, 0.032, 0.032, 0.032);
    // Wooden push-handle grips extending toward Engineer (-Z)
    addMesh(carriage, cyl, pal.leather, side * 0.32, 0.64, -0.78, Math.PI * 0.45, 0, 0, 0.038, 0.28, 0.038);
    addMesh(carriage, sph, pal.bronze, side * 0.32, 0.66, -0.92, 0, 0, 0, 0.045, 0.045, 0.045);
  }
  // Crossbed planks & ammunition crate on rear deck
  addMesh(carriage, cyl, pal.darkWood, 0, 0.52, -0.18, 0, 0, Math.PI * 0.5, 0.055, 0.68, 0.16);
  addMesh(carriage, cyl, pal.darkWood, 0, 0.54, 0.24, 0, 0, Math.PI * 0.5, 0.055, 0.68, 0.16);
  // Spare stacked iron cannonballs on carriage deck!
  for (let b = 0; b < 3; b++) {
    addMesh(carriage, smoothSph, pal.darkSteel, (b - 1) * 0.13, 0.62, -0.22, 0, 0, 0, 0.068, 0.068, 0.068);
  }

  // --- Curved Riveted Front Blast Shield in Team Colors with Golden Emblem ---
  const shieldGroup = addGroup(carriage, 0, 0.78, 0.46, -0.14, 0, 0);
  // Curved shield arc using CylinderGeometry open-ended arc segment
  const blastArcGeo = cachedGeo('cc_blast_arc', () =>
    new THREE.CylinderGeometry(0.68, 0.72, 0.88, 18, 1, true, -Math.PI * 0.36, Math.PI * 0.72)
  );
  // Solid thick curved blast shield built from layered curved outer + inner shell + top/bottom iron rims
  const blastPlate = addMesh(shieldGroup, blastArcGeo, pal.cloth, 0, 0, -0.58);
  blastPlate.material.side = THREE.DoubleSide;
  // Iron border framing bars
  const shieldRimTop = cachedGeo('cc_shield_rim', () =>
    new THREE.TorusGeometry(0.69, 0.036, 8, 22, Math.PI * 0.74)
  );
  addMesh(shieldGroup, shieldRimTop, pal.darkSteel, 0, 0.43, -0.58, Math.PI * 0.5, 0, Math.PI * 0.13);
  addMesh(shieldGroup, shieldRimTop, pal.darkSteel, 0, -0.43, -0.58, Math.PI * 0.5, 0, Math.PI * 0.13);
  for (let side = -1; side <= 1; side += 2) {
    const a = side * Math.PI * 0.36;
    addMesh(shieldGroup, cyl, pal.darkSteel, Math.sin(a) * 0.69, 0, -0.58 + Math.cos(a) * 0.69, 0, 0, 0, 0.036, 0.90, 0.036);
    // Rivets along shield sides
    for (let r = -2; r <= 2; r++) {
      addMesh(shieldGroup, sph, pal.gold, Math.sin(a * 0.82) * 0.705, r * 0.16, -0.58 + Math.cos(a * 0.82) * 0.705, 0, 0, 0, 0.024, 0.024, 0.024);
    }
  }
  // Raised Golden Chang Crown Emblem on Lower Front of Blast Shield!
  const emblemGeo = cachedGeo('cc_emblem', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.18, -0.09);
    s.lineTo(0.18, -0.09);
    s.lineTo(0.22, 0.10);
    s.lineTo(0.10, 0.02);
    s.lineTo(0, 0.16);
    s.lineTo(-0.10, 0.02);
    s.lineTo(-0.22, 0.10);
    s.closePath();
    return makeExtrude(s, 0.045, 0.012, 0.012, 2);
  });
  addMesh(shieldGroup, emblemGeo, pal.goldBright, 0, -0.18, 0.14);

  // --- Massive Stepped Bronze-and-Iron Mortar Barrel (recoils on u.recoil!) ---
  const barrelPivot = addGroup(carriage, 0, 0.88, 0.10);
  const barrelSlide = addGroup(barrelPivot, 0, 0, 0);

  // Sculpted LatheGeometry stepped bronze-and-iron mortar barrel pointing along +Z
  const mortarBodyGeo = cachedGeo('cc_mortar_barrel', () =>
    makeLathe(
      [
        [0.01, -0.52],
        [0.10, -0.49],  // breech cascabel knob
        [0.07, -0.43],
        [0.24, -0.38],  // breech ring
        [0.275, -0.32],
        [0.255, -0.08],
        [0.265, -0.04], // mid reinforcement band
        [0.235, 0.02],
        [0.22, 0.38],
        [0.255, 0.44],  // stepped muzzle collar
        [0.27, 0.56],   // flared mortar lip
        [0.235, 0.62],
        [0.17, 0.62],   // inner bore rim
        [0.16, 0.46],
      ],
      20
    )
  );
  // Rotate LatheGeometry so +Y becomes +Z (facing forward!)
  addMesh(barrelSlide, mortarBodyGeo, pal.bronze, 0, 0, 0.18, Math.PI * 0.5, 0, 0);
  // Heavy dark-iron reinforcement bands & muzzle ring
  addMesh(barrelSlide, cachedGeo('cc_band1', () => new THREE.TorusGeometry(0.252, 0.030, 8, 22)), pal.darkSteel, 0, 0, -0.14);
  addMesh(barrelSlide, cachedGeo('cc_band2', () => new THREE.TorusGeometry(0.236, 0.028, 8, 22)), pal.darkSteel, 0, 0, 0.18);
  addMesh(barrelSlide, cachedGeo('cc_band3', () => new THREE.TorusGeometry(0.262, 0.032, 8, 22)), pal.gold, 0, 0, 0.68);
  // Deep dark recessed mortar bore cavity
  addMesh(barrelSlide, cyl, pal.socketDark, 0, 0, 0.72, Math.PI * 0.5, 0, 0, 0.165, 0.18, 0.165);
  // Brass trunnions mounting barrel to carriage
  addMesh(barrelPivot, cyl, pal.gold, 0, -0.08, 0.0, 0, 0, Math.PI * 0.5, 0.068, 0.80, 0.068);
  // Slight upward mortar elevation
  barrelPivot.rotation.x = -0.14;

  // --- Sculpted 3D Royal Engineer Crewman Pushing Behind Carriage (z = -0.96, feet at y = 0) ---
  const eng = addGroup(squashRoot, 0, 0, -0.84);
  const engThighGeo = cachedGeo('cc_ethigh', () => new THREE.CapsuleGeometry(0.078, 0.16, 5, 10));

  function makeEngLeg(side) {
    const hip = addGroup(eng, side * 0.135, 0.52, 0);
    addMesh(hip, engThighGeo, pal.darkLeather, 0, -0.12, 0);
    const knee = addGroup(hip, 0, -0.25, 0);
    addMesh(knee, engThighGeo, pal.leather, 0, -0.12, 0);
    // Sturdy engineer boot planted cleanly at y = -0.27 (0.52 - 0.25 - 0.27 = 0)
    addMesh(knee, sph, pal.darkLeather, 0, -0.24, 0.045, 0, 0, 0, 0.082, 0.038, 0.135);
    return { hip, knee };
  }

  const eLegL = makeEngLeg(1);
  const eLegR = makeEngLeg(-1);

  const engTorso = addGroup(eng, 0, 0.54, 0);
  // Royal team engineer coat + heavy leather workshop apron & tool belt
  addMesh(engTorso, cyl, pal.cloth, 0, 0.20, 0, 0, 0, 0, 0.205, 0.42, 0.175);
  addMesh(engTorso, sph, pal.leather, 0, 0.14, 0.115, 0, 0, 0, 0.18, 0.22, 0.09);
  addMesh(engTorso, cachedGeo('cc_ebelt', () => new THREE.TorusGeometry(0.20, 0.034, 8, 18)), pal.darkLeather, 0, 0.04, 0, Math.PI * 0.5, 0, 0, 1.0, 0.88, 1.0);
  addMesh(engTorso, sph, pal.gold, 0, 0.04, 0.20, 0, 0, 0, 0.045, 0.042, 0.025);
  // Brass wrench tucked into belt on side
  addMesh(engTorso, cyl, pal.steel, 0.21, 0.02, -0.02, 0.3, 0, 0.15, 0.018, 0.22, 0.018);

  // Engineer Head with Sculpted Mustache, Brass Helmet & Goggles (top ~1.48, carriage shield/barrel/engineer overall iconic silhouette)
  const engHead = addGroup(engTorso, 0, 0.44, 0.02);
  addMesh(engHead, smoothSph, pal.skin, 0, 0.16, 0.01, 0, 0, 0, 0.155, 0.168, 0.16);
  // Eyes & sculpted nose + proud engineer mustache
  addEyePair(engHead, pal, 0.175, 0.145, 0.058, 0.026, pal.hairBrown, 0.14);
  addMesh(engHead, sph, pal.skinNose, 0, 0.14, 0.175, 0, 0, 0, 0.032, 0.032, 0.038);
  const engStacheGeo = cachedGeo('cc_estache', () => new THREE.CapsuleGeometry(0.026, 0.06, 4, 8));
  addMesh(engHead, engStacheGeo, pal.hairBrown, 0.052, 0.105, 0.155, 0.1, -0.3, 1.25);
  addMesh(engHead, engStacheGeo, pal.hairBrown, -0.052, 0.105, 0.155, 0.1, 0.3, -1.25);

  // Rounded Brass-and-Iron Engineer Helmet
  const engHelmGeo = cachedGeo('cc_ehelm', () =>
    makeLathe(
      [
        [0.195, 0.0],
        [0.185, 0.05],
        [0.172, 0.14],
        [0.125, 0.21],
        [0.02, 0.24],
      ],
      16
    )
  );
  addMesh(engHead, engHelmGeo, pal.bronze, 0, 0.20, 0);
  addMesh(engHead, sph, pal.gold, 0, 0.44, 0, 0, 0, 0, 0.035, 0.035, 0.035);
  // Iconic Brass Goggles perched on helmet brow!
  addMesh(engHead, cachedGeo('cc_gstrap', () => new THREE.TorusGeometry(0.178, 0.018, 6, 20)), pal.darkLeather, 0, 0.25, 0, Math.PI * 0.5, 0, 0);
  for (let side = -1; side <= 1; side += 2) {
    addMesh(engHead, cyl, pal.goldBright, side * 0.072, 0.25, 0.168, Math.PI * 0.5, side * 0.22, 0, 0.055, 0.055, 0.055);
    addMesh(engHead, sph, pal.goggleLens, side * 0.075, 0.25, 0.195, 0, 0, 0, 0.042, 0.042, 0.022);
  }

  // Engineer Arms reaching forward to grip the wooden carriage push-handles!
  const engArmGeo = cachedGeo('cc_earm', () => new THREE.CapsuleGeometry(0.054, 0.24, 5, 10));
  const eArmL = addGroup(engTorso, 0.24, 0.34, 0.04, -1.18, -0.14, 0);
  addMesh(eArmL, engArmGeo, pal.clothDeep, 0, -0.16, 0);
  addMesh(eArmL, sph, pal.darkLeather, 0, -0.32, 0, 0, 0, 0, 0.062, 0.062, 0.062);

  const eArmR = addGroup(engTorso, -0.24, 0.34, 0.04, -1.18, 0.14, 0);
  addMesh(eArmR, engArmGeo, pal.clothDeep, 0, -0.16, 0);
  addMesh(eArmR, sph, pal.darkLeather, 0, -0.32, 0, 0, 0, 0, 0.062, 0.062, 0.062);

  // Add subtle golden imperial banner mast on rear-left of carriage so siege rig reads tall & heroic (~1.95 units!)
  const mast = addGroup(carriage, 0.40, 0.66, -0.28);
  addMesh(mast, cyl, pal.gold, 0, 0.62, 0, 0, 0, 0, 0.024, 1.24, 0.024);
  addMesh(mast, sph, pal.goldBright, 0, 1.26, 0, 0, 0, 0, 0.052, 0.052, 0.052);
  const pennantGeo = cachedGeo('cc_pennant', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(-0.46, -0.10);
    s.lineTo(-0.34, -0.17);
    s.lineTo(-0.46, -0.24);
    s.lineTo(0, -0.32);
    s.closePath();
    return makeExtrude(s, 0.016, 0.004, 0.004, 1);
  });
  const pennant = addMesh(mast, pennantGeo, pal.clothBright, 0, 1.20, 0, 0, Math.PI * 0.5, 0);
  pennant.userData.dynamic = true;

  // Slight forward pushing lean in default pose
  engTorso.rotation.x = 0.22;

  const motion = makeMotionTracker();

  return {
    root,
    headHeight: 2.35,
    setHitFlash: pal.setHitFlash,
    animate(u, dt, animT) {
      applySpawnSquash(squashRoot, u, BASE_SCALE);
      if (u && u.frozenTimer > 0) return;

      const t = animT || 0;
      const wp = u.walkPhase || 0;
      const move = motion.update(u, wp, dt);
      const stride = Math.sin(wp) * move;
      const strideCos = Math.cos(wp) * move;
      const idle = 1 - move;
      const breath = Math.sin(t * 2.6 + (u.id || 0)) * (0.010 + 0.008 * idle);
      const rec = u.recoil > 0 ? Math.min(1, u.recoil) : 0;
      const recKick = rec > 0.0001 ? smoothCubic(rec) * Math.pow(rec, 0.5) : 0;

      // Spoked wooden wheels rotate smoothly with u.wheelRot!
      const wRot = (u.wheelRot || 0) - recKick * 0.22;
      wheelL.rotation.x = wRot;
      wheelRMesh.rotation.x = wRot;

      // Mortar barrel recoil kickback + muzzle kick upward + whole carriage jolt!
      barrelSlide.position.z = -recKick * 0.28;
      barrelPivot.rotation.x = -0.14 - recKick * 0.22;
      carriage.position.z = 0.18 - recKick * 0.11;
      carriage.position.y = Math.abs(Math.sin(wRot * 2)) * 0.015 * move + recKick * 0.03;

      // Pennant flutters in the wind and snaps on shot recoil
      pennant.rotation.y = Math.PI * 0.5 + Math.sin(t * 6.5 + (u.id || 0)) * (0.14 + move * 0.12) + recKick * 0.35;

      // Royal Engineer marches behind carriage pushing handles, braces on recoil!
      eLegL.hip.rotation.x = -stride * 0.58;
      eLegR.hip.rotation.x = stride * 0.58;
      eLegL.knee.rotation.x = Math.max(0, strideCos * 0.55) + 0.12;
      eLegR.knee.rotation.x = Math.max(0, -strideCos * 0.55) + 0.12;

      eng.position.y = Math.abs(Math.sin(wp)) * 0.05 * move + breath;
      eng.position.z = -0.84 - recKick * 0.08;
      engTorso.rotation.x = 0.20 + move * 0.12 - recKick * 0.26;
      engHead.rotation.x = -engTorso.rotation.x * 0.65;
      eArmL.rotation.x = -1.18 + recKick * 0.25;
      eArmR.rotation.x = -1.18 + recKick * 0.25;
    },
  };
}

// ============================================================================
// Public Factory API
// ============================================================================
const BUILDERS = {
  knight: buildKnight,
  colossus: buildColossus,
  skeletons: buildSkeleton,
  automaton: buildAutomaton,
  valkyrie: buildValkyrie,
  runner: buildRunner,
  grand_chang: buildGrandChang,
  chang_cannon: buildChangCannon,
};

export function buildMeleeRig(cardId, team = 'player') {
  const fn = BUILDERS[cardId] || buildKnight;
  const rig = fn(team);
  const origFlash = rig.setHitFlash;
  const opt = batchHeroRig(rig.root);
  rig.setHitFlash = (active) => {
    opt.setHitFlash(active);
    if (origFlash) origFlash(active);
  };
  return rig;
}
