/* ==========================================================================
   Chang Royale — Ultra-Detailed 3D Ranged, Flying, Building & Spell Models
   Three.js r170 PBR articulated character/turret rigs + 3D spell dioramas
   Coordinate contract: +Y UP (base/feet at y = 0), +Z FORWARD
   ========================================================================== */

import * as _THREE from '../vendor/three.module.min.js';
import { batchHeroRig, wrapLowPolyTHREE } from './optimize3d.js';
const THREE = wrapLowPolyTHREE(_THREE);

export const RANGED_IDS = [
  'archers',
  'musketeer',
  'drake',
  'minions',
  'wizard',
  'cannon',
  'inferno',
];

// Shared reusable color constants (zero per-frame allocations)
const COLOR_FLASH = new THREE.Color(0xffffff);
const COLOR_INFERNO_0 = new THREE.Color(0xff5500);
const COLOR_INFERNO_1 = new THREE.Color(0xffaa11);
const COLOR_INFERNO_2 = new THREE.Color(0xfff6c4);
const COLOR_LAVA_0 = new THREE.Color(0xe63900);
const COLOR_LAVA_2 = new THREE.Color(0xffc300);
const COLOR_FIRE_IDLE = new THREE.Color(0xff6b00);
const COLOR_FIRE_FLARE = new THREE.Color(0xfff2a6);
const TEMP_COLOR = new THREE.Color();

/* --------------------------------------------------------------------------
   Team PBR Palette & Rig Builder Helpers
   -------------------------------------------------------------------------- */

function createPalette(team) {
  const isPlayer = team !== 'enemy';
  return {
    isPlayer,
    teamMain: isPlayer ? 0x1d4ed8 : 0xdc2626,
    teamBright: isPlayer ? 0x2563eb : 0xef4444,
    teamDark: isPlayer ? 0x172554 : 0x7f1d1d,
    teamAccent: isPlayer ? 0x60a5fa : 0xfca5a5,
    // Drake & Minion distinctive team-harmonized creature skins
    drakeScale: isPlayer ? 0x0f766e : 0xb91c1c,
    drakeScaleDark: isPlayer ? 0x115e59 : 0x7f1d1d,
    drakeWing: isPlayer ? 0x2563eb : 0xea580c,
    drakeBelly: 0xf3d9a4,
    impSkin: isPlayer ? 0x1e3a8a : 0x991b1b,
    impWing: isPlayer ? 0x3b82f6 : 0xf97316,
    // Standard realistic PBR tones
    skin: 0xf0c29e,
    skinBlush: 0xe3a884,
    steel: 0xb8c4d0,
    bluedSteel: 0x394859,
    darkIron: 0x2c323b,
    obsidian: 0x1b1d24,
    gold: 0xe5b339,
    brass: 0xc99438,
    wood: 0x7a4b2a,
    darkWood: 0x4b2d18,
    leather: 0x5c361e,
    darkLeather: 0x331e12,
    stone: 0x7d828a,
    stoneDark: 0x575c64,
    ivory: 0xf2ebd9,
    featherWhite: 0xf8fafc,
    pinkHair: isPlayer ? 0xe86ca8 : 0xf08c55,
    chestnutHair: isPlayer ? 0x4a2c20 : 0x2b1b17,
    beardWhite: 0xd8dce3,
    eyeGold: 0xffc824,
    eyeGlow: isPlayer ? 0x38bdf8 : 0xfbbf24,
  };
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.65,
    metalness: opts.metalness !== undefined ? opts.metalness : 0.08,
    emissive: opts.emissive !== undefined ? opts.emissive : 0x000000,
    emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0,
    flatShading: Boolean(opts.flatShading),
    side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    transparent: Boolean(opts.transparent),
    opacity: opts.opacity !== undefined ? opts.opacity : 1,
  });
}

function addMesh(parent, geo, mat, opts) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  if (opts) {
    if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (opts.scale) {
      if (typeof opts.scale === 'number') {
        m.scale.setScalar(opts.scale);
      } else {
        m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
      }
    }
  }
  parent.add(m);
  return m;
}

function makeLathe(pts, segments = 16) {
  const v2 = [];
  for (let i = 0; i < pts.length; i++) {
    v2.push(new THREE.Vector2(pts[i][0], pts[i][1]));
  }
  return new THREE.LatheGeometry(v2, segments);
}

function makeTube(pts, radius, tubularSegments = 16, radialSegments = 8, closed = false) {
  const v3 = [];
  for (let i = 0; i < pts.length; i++) {
    v3.push(new THREE.Vector3(pts[i][0], pts[i][1], pts[i][2]));
  }
  const curve = new THREE.CatmullRomCurve3(v3, closed);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
}

function makeBeveledShape(pts, depth = 0.04, bevel = 0.012) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function addSculptedEye(parent, x, y, z, radius, irisMat, scleraMat, pupilMat, browMat) {
  // Eye socket sclera
  addMesh(parent, new THREE.SphereGeometry(radius, 10, 8), scleraMat, {
    pos: [x, y, z],
    scale: [1.0, 1.05, 0.72],
  });
  // Iris
  addMesh(parent, new THREE.SphereGeometry(radius * 0.66, 8, 8), irisMat, {
    pos: [x * 1.01, y, z + radius * 0.45],
    scale: [1.0, 1.0, 0.55],
  });
  // Pupil
  addMesh(parent, new THREE.SphereGeometry(radius * 0.38, 8, 6), pupilMat, {
    pos: [x * 1.01, y, z + radius * 0.68],
    scale: [1.0, 1.0, 0.4],
  });
  // Expressive brow
  if (browMat) {
    const tilt = x < 0 ? -0.18 : 0.18;
    addMesh(parent, new THREE.CapsuleGeometry(radius * 0.24, radius * 1.25, 4, 6), browMat, {
      pos: [x, y + radius * 1.15, z + radius * 0.22],
      rot: [0, 0, Math.PI * 0.5 + tilt],
    });
  }
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/**
 * Wraps a rig with cached original emissive values so setHitFlash(active)
 * performs zero allocations per call, while letting dynamic glowing materials
 * stay synchronized via setDynamicEmissive(), and provides silky-smooth
 * animation blending (moveBlend, frozenTimer pause, eased recoil, elastic spawnSquash).
 */
function finalizeRig(root, headHeight, animateFn, opts = {}) {
  const baseScale = opts.baseScale || 1.0;

  // Move all built geometry under an internal scaleRoot so baseScale and
  // elastic spawnSquash are never overwritten by external root.scale updates.
  const scaleRoot = new THREE.Group();
  while (root.children.length > 0) {
    scaleRoot.add(root.children[0]);
  }
  scaleRoot.scale.setScalar(baseScale);
  root.add(scaleRoot);

  const seen = new Set();
  const hitEntries = [];
  const matToEntry = new Map();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m || seen.has(m) || !m.emissive) continue;
      seen.add(m);
      const entry = {
        mat: m,
        origColor: m.emissive.clone(),
        origIntensity: m.emissiveIntensity || 0,
      };
      hitEntries.push(entry);
      matToEntry.set(m, entry);
    }
  });

  let flashed = false;

  const setHitFlash = (active) => {
    const want = Boolean(active);
    if (want === flashed) return;
    flashed = want;
    for (let i = 0; i < hitEntries.length; i++) {
      const e = hitEntries[i];
      if (want) {
        e.mat.emissive.copy(COLOR_FLASH);
        e.mat.emissiveIntensity = Math.max(0.75, e.origIntensity + 0.55);
      } else {
        e.mat.emissive.copy(e.origColor);
        e.mat.emissiveIntensity = e.origIntensity;
      }
    }
  };

  const setDynamicEmissive = (mat, color, intensity) => {
    const entry = matToEntry.get(mat);
    if (entry) {
      entry.origColor.copy(color);
      entry.origIntensity = intensity;
    }
    if (!flashed) {
      mat.emissive.copy(color);
      mat.emissiveIntensity = intensity;
    }
  };

  // Persistent per-rig animation smoothing state (zero per-frame allocations)
  let initialized = false;
  let localT = 0;
  let animSpeed = 1;
  let smoothWalk = 0;
  let lastRawWalk = 0;
  let smoothMove = 0;
  let smoothWing = 0;
  let lastRawWing = 0;
  let smoothRec = 0;
  let curSquash = 0;

  const ctx = {
    dt: 0.016,
    effDt: 0.016,
    animT: 0,
    walkPhase: 0,
    moveBlend: 0,
    wingPhase: 0,
    recoil: 0,
    rawRecoil: 0,
    frozen: 0,
    setDynEmissive: setDynamicEmissive,
  };

  const safeAnimate = (u, dt, animT) => {
    const state = u || {};
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    const safeT = Number.isFinite(animT) ? animT : 0;

    const isFrozen = (state.frozenTimer || 0) > 0;
    const targetSpeed = isFrozen ? 0 : 1;

    const rawWalk = Number.isFinite(state.walkPhase) ? state.walkPhase : 0;
    const hasWing = Number.isFinite(state.wingPhase);
    const rawWing = hasWing ? state.wingPhase : safeT * 10.0;
    const rawRec = clamp01(Number.isFinite(state.recoil) ? state.recoil : 0);
    const hasMoveBlend = Number.isFinite(state.moveBlend);
    const rawSquash = clamp01(Number.isFinite(state.spawnSquash) ? state.spawnSquash : 0);

    if (!initialized) {
      initialized = true;
      localT = safeT;
      animSpeed = targetSpeed;
      smoothWalk = rawWalk;
      lastRawWalk = rawWalk;
      smoothWing = rawWing;
      lastRawWing = rawWing;
      smoothMove = hasMoveBlend ? clamp01(state.moveBlend) : rawWalk !== 0 ? 0.35 : 0;
      smoothRec = rawRec;
      curSquash = rawSquash;
    } else {
      // Smooth freeze/thaw rate so units decelerate into ice and thaw without snapping
      animSpeed += (targetSpeed - animSpeed) * Math.min(1, safeDt * 14);
      if (animSpeed < 0.002 && isFrozen) animSpeed = 0;

      const effDt = safeDt * animSpeed;
      localT += effDt;

      // Walk phase tracking (detect pool resets cleanly)
      const dWalk = rawWalk - lastRawWalk;
      lastRawWalk = rawWalk;
      if (Math.abs(dWalk) > 2.5) {
        smoothWalk = rawWalk;
      } else {
        smoothWalk += dWalk * animSpeed;
      }

      // Smooth movement blend (prefers engine u.moveBlend, falls back to walkPhase delta)
      const targetMove = hasMoveBlend
        ? clamp01(state.moveBlend)
        : Math.abs(dWalk) > 0.0005 && Math.abs(dWalk) < 2.5
          ? 1
          : 0;
      smoothMove += (targetMove - smoothMove) * Math.min(1, safeDt * (targetMove > smoothMove ? 12 : 9) * (0.2 + 0.8 * animSpeed));

      // Wing phase tracking (smoothly pauses when frozen, resumes with zero jump)
      const dWing = rawWing - lastRawWing;
      lastRawWing = rawWing;
      if (hasWing) {
        if (Math.abs(dWing) > 3.5) {
          smoothWing = rawWing;
        } else {
          smoothWing += dWing * animSpeed;
        }
      } else {
        smoothWing += effDt * 10.0;
      }

      // Smooth recoil easing (snappy attack onset, silky recovery, paused cleanly when frozen)
      if (animSpeed > 0.01) {
        const recRate = rawRec > smoothRec ? 28 : 14;
        smoothRec += (rawRec - smoothRec) * Math.min(1, effDt * recRate);
      }

      // Smooth elastic landing squash/stretch
      const sqRate = rawSquash > curSquash ? 28 : 16;
      curSquash += (rawSquash - curSquash) * Math.min(1, safeDt * sqRate);
    }

    // Apply gentle volume-preserving elastic landing bounce on internal scaleRoot
    if (curSquash > 0.002) {
      const bounce = -Math.cos((1 - curSquash) * Math.PI * 2.2) * curSquash * 0.2;
      const sy = 1 + bounce;
      const sxz = 1 / Math.sqrt(Math.max(0.6, sy));
      scaleRoot.scale.set(baseScale * sxz, baseScale * sy, baseScale * sxz);
    } else {
      scaleRoot.scale.setScalar(baseScale);
    }

    ctx.dt = safeDt;
    ctx.effDt = safeDt * animSpeed;
    ctx.animT = localT;
    ctx.walkPhase = smoothWalk;
    ctx.moveBlend = smoothMove;
    ctx.wingPhase = smoothWing;
    ctx.recoil = smoothRec;
    ctx.rawRecoil = rawRec;
    ctx.frozen = 1 - animSpeed;

    animateFn(state, ctx);
  };

  return {
    root,
    headHeight,
    setHitFlash,
    animate: safeAnimate,
  };
}

/* --------------------------------------------------------------------------
   Shared Sub-Props: Detailed 3D Feathered Arrow
   -------------------------------------------------------------------------- */

function buildArrowMesh(shaftMat, steelMat, brassMat, fletchMat, length = 0.78, radius = 0.014) {
  const g = new THREE.Group();
  // Shaft centered along +Z from -length*0.5 to +length*0.5
  addMesh(g, new THREE.CylinderGeometry(radius, radius * 0.95, length, 8), shaftMat, {
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Brass ferrule collar behind tip
  addMesh(g, new THREE.CylinderGeometry(radius * 1.45, radius * 1.25, 0.04, 8), brassMat, {
    pos: [0, 0, length * 0.48],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Faceted broadhead steel tip
  addMesh(g, new THREE.ConeGeometry(radius * 2.9, 0.13, 4), steelMat, {
    pos: [0, 0, length * 0.5 + 0.06],
    rot: [Math.PI * 0.5, Math.PI * 0.25, 0],
    scale: [1.0, 1.0, 0.55],
  });
  // 3 swept feather fletching vanes at rear
  const vaneGeo = makeBeveledShape(
    [
      [0, 0],
      [0.058, 0.018],
      [0.045, 0.14],
      [0, 0.11],
    ],
    0.008,
    0.003
  );
  for (let i = 0; i < 3; i++) {
    const vaneWrap = new THREE.Group();
    vaneWrap.position.set(0, 0, -length * 0.47);
    vaneWrap.rotation.z = (i * Math.PI * 2) / 3;
    addMesh(vaneWrap, vaneGeo, fletchMat, {
      rot: [Math.PI * 0.5, 0, 0],
    });
    g.add(vaneWrap);
  }
  return g;
}

/* --------------------------------------------------------------------------
   1. ARCHERS — Graceful Hooded 3D Ranger
   -------------------------------------------------------------------------- */

function buildArchersRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const clothMat = makeMat(pal.teamMain, { roughness: 0.72, metalness: 0.05 });
  const cloakMat = makeMat(pal.teamBright, { roughness: 0.76, metalness: 0.04, doubleSided: true });
  const darkClothMat = makeMat(pal.teamDark, { roughness: 0.8, metalness: 0.04 });
  const skinMat = makeMat(pal.skin, { roughness: 0.7, metalness: 0.02 });
  const leatherMat = makeMat(pal.leather, { roughness: 0.78, metalness: 0.08 });
  const darkLeatherMat = makeMat(pal.darkLeather, { roughness: 0.82, metalness: 0.08 });
  const goldMat = makeMat(pal.gold, { roughness: 0.24, metalness: 0.88 });
  const brassMat = makeMat(pal.brass, { roughness: 0.28, metalness: 0.82 });
  const woodMat = makeMat(pal.wood, { roughness: 0.68, metalness: 0.06 });
  const steelMat = makeMat(pal.steel, { roughness: 0.22, metalness: 0.86 });
  const hairMat = makeMat(pal.pinkHair, { roughness: 0.55, metalness: 0.06 });
  const stringMat = makeMat(pal.ivory, { roughness: 0.6, metalness: 0.05 });
  const fletchMat = makeMat(pal.featherWhite, { roughness: 0.62, metalness: 0.04 });
  const scleraMat = makeMat(0xffffff, { roughness: 0.35 });
  const irisMat = makeMat(pal.isPlayer ? 0x10b981 : 0xf59e0b, { roughness: 0.25 });
  const pupilMat = makeMat(0x111827, { roughness: 0.2 });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Legs & Ranger Boots (hips at y = 0.60, soles flush at y = 0)
  function makeBootLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.13, 0.6, 0);
    // Thigh & knee
    addMesh(leg, new THREE.CapsuleGeometry(0.072, 0.22, 6, 10), darkClothMat, {
      pos: [0, -0.14, 0],
    });
    // Cuffed leather boot shaft
    addMesh(leg, new THREE.CylinderGeometry(0.076, 0.065, 0.3, 10), leatherMat, {
      pos: [0, -0.4, 0.01],
    });
    // Folded boot cuff
    addMesh(leg, new THREE.TorusGeometry(0.075, 0.024, 8, 12), darkLeatherMat, {
      pos: [0, -0.26, 0.01],
      rot: [Math.PI * 0.5, 0, 0],
    });
    // Sculpted boot foot
    addMesh(leg, new THREE.CapsuleGeometry(0.06, 0.11, 6, 10), darkLeatherMat, {
      pos: [0, -0.54, 0.055],
      rot: [Math.PI * 0.5, 0, 0],
      scale: [1.05, 1.0, 0.85],
    });
    bodyPivot.add(leg);
    return leg;
  }

  const leftLeg = makeBootLeg(1);
  const rightLeg = makeBootLeg(-1);

  // Torso + Flared Ranger Tunic
  const torso = new THREE.Group();
  torso.position.set(0, 0.6, 0);
  bodyPivot.add(torso);

  const tunicGeo = makeLathe(
    [
      [0.24, -0.14],
      [0.22, -0.02],
      [0.16, 0.1],
      [0.19, 0.28],
      [0.21, 0.42],
      [0.14, 0.5],
      [0.09, 0.53],
    ],
    16
  );
  addMesh(torso, tunicGeo, clothMat, { scale: [1.05, 1.0, 0.82] });

  // Gold bottom trim on tunic
  addMesh(torso, new THREE.TorusGeometry(0.23, 0.015, 6, 18), goldMat, {
    pos: [0, -0.12, 0],
    rot: [Math.PI * 0.5, 0, 0],
    scale: [1.05, 0.82, 1.0],
  });

  // Leather belt & gold buckle + hip pouch
  addMesh(torso, new THREE.CylinderGeometry(0.175, 0.185, 0.075, 14), darkLeatherMat, {
    pos: [0, 0.09, 0],
    scale: [1.06, 1.0, 0.86],
  });
  addMesh(torso, new THREE.TorusGeometry(0.036, 0.012, 6, 8), goldMat, {
    pos: [0, 0.09, 0.155],
    scale: [1.2, 0.9, 0.7],
  });
  // Hip utility pouch
  addMesh(torso, new THREE.SphereGeometry(0.068, 10, 8), leatherMat, {
    pos: [-0.18, 0.05, 0.04],
    scale: [0.72, 1.05, 0.9],
  });

  // Diagonal chest quiver strap
  addMesh(torso, new THREE.TorusGeometry(0.22, 0.018, 6, 16), leatherMat, {
    pos: [0, 0.3, 0],
    rot: [0.25, 0.2, 0.75],
    scale: [1.0, 1.15, 0.85],
  });

  // Draped shoulder mantle & flowing hooded cloak
  const mantleGeo = makeLathe(
    [
      [0.29, 0.32],
      [0.27, 0.41],
      [0.21, 0.49],
      [0.12, 0.53],
    ],
    16
  );
  addMesh(torso, mantleGeo, cloakMat, { scale: [1.08, 1.0, 0.92] });
  // Gold cloak clasp at collarbone
  addMesh(torso, new THREE.OctahedronGeometry(0.042, 0), goldMat, {
    pos: [0, 0.44, 0.19],
    scale: [1.0, 1.1, 0.5],
  });

  // Flowing back cloak panel (pivots gently during stride)
  const cloakBack = new THREE.Group();
  cloakBack.position.set(0, 0.46, -0.14);
  torso.add(cloakBack);
  const cloakPanelGeo = makeBeveledShape(
    [
      [-0.2, 0],
      [0.2, 0],
      [0.3, -0.78],
      [0.0, -0.88],
      [-0.3, -0.78],
    ],
    0.032,
    0.01
  );
  addMesh(cloakBack, cloakPanelGeo, cloakMat, {
    pos: [0, 0, -0.04],
    rot: [0.22, 0, 0],
  });

  // Leather Quiver strapped diagonally across back with 4 feathered arrows!
  const quiverGroup = new THREE.Group();
  quiverGroup.position.set(-0.08, 0.34, -0.22);
  quiverGroup.rotation.set(-0.18, 0.1, -0.45);
  torso.add(quiverGroup);

  addMesh(quiverGroup, new THREE.CylinderGeometry(0.082, 0.058, 0.46, 12), leatherMat, {
    pos: [0, 0, 0],
  });
  addMesh(quiverGroup, new THREE.TorusGeometry(0.082, 0.015, 6, 12), brassMat, {
    pos: [0, 0.21, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(quiverGroup, new THREE.TorusGeometry(0.068, 0.012, 6, 12), brassMat, {
    pos: [0, -0.06, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // 4 visible feathered arrows poking out of the quiver
  const quiverOffsets = [
    [-0.028, 0.022, 0.08, -0.05],
    [0.028, 0.018, -0.07, 0.06],
    [0.0, -0.026, 0.04, 0.09],
    [-0.012, 0.0, -0.06, -0.08],
  ];
  for (let i = 0; i < 4; i++) {
    const q = quiverOffsets[i];
    const qa = new THREE.Group();
    qa.position.set(q[0], 0.24, q[1]);
    qa.rotation.set(q[2], 0, q[3]);
    addMesh(qa, new THREE.CylinderGeometry(0.011, 0.011, 0.22, 6), woodMat, { pos: [0, 0.08, 0] });
    for (let v = 0; v < 3; v++) {
      const f = new THREE.Group();
      f.position.set(0, 0.16, 0);
      f.rotation.y = (v * Math.PI * 2) / 3;
      addMesh(f, new THREE.ConeGeometry(0.036, 0.09, 3), i % 2 === 0 ? fletchMat : cloakMat, {
        pos: [0.015, 0, 0],
        rot: [0, 0, -0.25],
        scale: [0.35, 1.0, 0.8],
      });
      qa.add(f);
    }
    quiverGroup.add(qa);
  }

  // Sculpted Head + Expressive Face + Bangs + Pointed Ranger Hood
  const head = new THREE.Group();
  head.position.set(0, 0.58, 0.02);
  torso.add(head);

  // Neck
  addMesh(head, new THREE.CylinderGeometry(0.068, 0.078, 0.1, 10), skinMat, { pos: [0, 0.02, 0] });
  // Head oval
  addMesh(head, new THREE.SphereGeometry(0.185, 16, 14), skinMat, {
    pos: [0, 0.19, 0.01],
    scale: [0.96, 1.04, 0.96],
  });
  // Delicate nose
  addMesh(head, new THREE.ConeGeometry(0.026, 0.055, 6), skinMat, {
    pos: [0, 0.175, 0.195],
    rot: [Math.PI * 0.45, 0, 0],
  });
  // Expressive eyes
  addSculptedEye(head, 0.068, 0.205, 0.162, 0.034, irisMat, scleraMat, pupilMat, hairMat);
  addSculptedEye(head, -0.068, 0.205, 0.162, 0.034, irisMat, scleraMat, pupilMat, hairMat);

  // Sweeping ranger bangs & side hair locks peeking from hood
  const bang1 = makeTube(
    [
      [-0.14, 0.29, 0.11],
      [-0.04, 0.31, 0.19],
      [0.08, 0.27, 0.195],
      [0.16, 0.18, 0.15],
    ],
    0.042,
    12,
    8
  );
  addMesh(head, bang1, hairMat);
  const bang2 = makeTube(
    [
      [0.12, 0.3, 0.1],
      [0.02, 0.32, 0.19],
      [-0.1, 0.26, 0.19],
      [-0.17, 0.16, 0.13],
    ],
    0.036,
    12,
    8
  );
  addMesh(head, bang2, hairMat);

  // Sculpted Hood framing head
  addMesh(
    head,
    new THREE.SphereGeometry(0.232, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.72),
    cloakMat,
    {
      pos: [0, 0.21, -0.03],
      rot: [-0.42, 0, 0],
      scale: [1.04, 1.08, 1.12],
    }
  );
  // Hood cowl rim framing the face
  addMesh(head, new THREE.TorusGeometry(0.21, 0.038, 8, 16, Math.PI * 1.32), cloakMat, {
    pos: [0, 0.2, 0.08],
    rot: [0.14, 0, -Math.PI * 0.16],
  });
  // Pointed drooping hood tail behind head
  addMesh(head, new THREE.ConeGeometry(0.14, 0.32, 10), cloakMat, {
    pos: [0, 0.25, -0.25],
    rot: [-1.18, 0, 0],
  });

  // Left Arm (Bow Arm — extended forward holding sleek curved recurve bow)
  const leftArm = new THREE.Group();
  leftArm.position.set(0.22, 0.42, 0.03);
  torso.add(leftArm);

  addMesh(leftArm, new THREE.SphereGeometry(0.072, 10, 8), leatherMat, { pos: [0, 0, 0] });
  addMesh(leftArm, new THREE.CapsuleGeometry(0.052, 0.34, 6, 8), clothMat, {
    pos: [-0.04, -0.04, 0.22],
    rot: [Math.PI * 0.48, 0, 0.18],
  });
  // Leather archer bracer & hand
  addMesh(leftArm, new THREE.CylinderGeometry(0.054, 0.046, 0.14, 8), leatherMat, {
    pos: [-0.08, -0.05, 0.36],
    rot: [Math.PI * 0.5, 0, 0.12],
  });
  addMesh(leftArm, new THREE.SphereGeometry(0.046, 8, 8), skinMat, {
    pos: [-0.1, -0.05, 0.45],
  });

  // Sleek Curved Wooden Recurve Bow mounted in left hand
  const bowGroup = new THREE.Group();
  bowGroup.position.set(-0.1, -0.04, 0.48);
  bowGroup.rotation.z = -0.14; // Slight heroic ranger cant
  leftArm.add(bowGroup);

  const bowCurveGeo = makeTube(
    [
      [0, 0.56, -0.14],
      [0, 0.44, -0.02],
      [0, 0.24, 0.08],
      [0, 0.0, 0.04],
      [0, -0.24, 0.08],
      [0, -0.44, -0.02],
      [0, -0.56, -0.14],
    ],
    0.022,
    24,
    8
  );
  addMesh(bowGroup, bowCurveGeo, woodMat);
  // Wrapped leather grip & brass nock tips
  addMesh(bowGroup, new THREE.CylinderGeometry(0.032, 0.032, 0.14, 8), darkLeatherMat, {
    pos: [0, 0, 0.04],
  });
  addMesh(bowGroup, new THREE.ConeGeometry(0.026, 0.07, 8), brassMat, {
    pos: [0, 0.57, -0.155],
    rot: [-0.7, 0, 0],
  });
  addMesh(bowGroup, new THREE.ConeGeometry(0.026, 0.07, 8), brassMat, {
    pos: [0, -0.57, -0.155],
    rot: [Math.PI + 0.7, 0, 0],
  });

  // Dynamic 2-segment taut bowstring (connects tips to draw nock point)
  const topString = addMesh(
    bowGroup,
    new THREE.CylinderGeometry(0.006, 0.006, 1.0, 6),
    stringMat,
    { noShadow: true }
  );
  topString.userData.dynamic = true;
  const botString = addMesh(
    bowGroup,
    new THREE.CylinderGeometry(0.006, 0.006, 1.0, 6),
    stringMat,
    { noShadow: true }
  );
  botString.userData.dynamic = true;

  // Nocked steel-tipped arrow ready on bowstring!
  const nockedArrow = buildArrowMesh(woodMat, steelMat, brassMat, fletchMat, 0.76, 0.013);
  bowGroup.add(nockedArrow);

  // Helper to position the 2 bowstring halves for a given drawZ (negative = drawn back)
  function updateBowString(drawZ) {
    const tipY = 0.55;
    const tipZ = -0.14;
    const dz = drawZ - tipZ;
    const len = Math.sqrt(tipY * tipY + dz * dz);
    const angle = Math.atan2(dz, tipY);

    topString.position.set(0, tipY * 0.5, (tipZ + drawZ) * 0.5);
    topString.scale.set(1, len, 1);
    topString.rotation.x = -angle;

    botString.position.set(0, -tipY * 0.5, (tipZ + drawZ) * 0.5);
    botString.scale.set(1, len, 1);
    botString.rotation.x = angle;

    nockedArrow.position.set(0, 0, drawZ + 0.36);
  }
  // Default heroic taut drawn pose for portrait & ready stance!
  updateBowString(-0.34);

  // Right Arm (Drawing Arm pulling bowstring toward cheek)
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.22, 0.42, 0.02);
  torso.add(rightArm);

  addMesh(rightArm, new THREE.SphereGeometry(0.072, 10, 8), leatherMat, { pos: [0, 0, 0] });
  addMesh(rightArm, new THREE.CapsuleGeometry(0.05, 0.24, 6, 8), clothMat, {
    pos: [-0.04, -0.02, 0.1],
    rot: [Math.PI * 0.45, 0, 0.35],
  });
  const rightForearm = new THREE.Group();
  rightForearm.position.set(-0.07, -0.03, 0.18);
  rightArm.add(rightForearm);
  addMesh(rightForearm, new THREE.CapsuleGeometry(0.046, 0.2, 6, 8), leatherMat, {
    pos: [0.1, 0.0, 0.04],
    rot: [0, 0, Math.PI * 0.48],
  });
  addMesh(rightForearm, new THREE.SphereGeometry(0.044, 8, 8), skinMat, {
    pos: [0.22, 0.0, 0.05],
  });

  // Heroic slight stance twist for archers
  torso.rotation.y = -0.18;
  head.rotation.y = 0.18;
  leftArm.rotation.y = 0.16;

  let curDrawZ = -0.34;
  let curRightArmY = 0.08;
  let curRightArmX = 0;
  let curLeftArmX = 0;

  return finalizeRig(
    root,
    2.03,
    (_u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const effDt = ctx.effDt;
      const rec = ctx.recoil;
      const stride = Math.sin(wp);
      const bounce = Math.abs(Math.cos(wp));

      // Silky leg stride blending cleanly into steady planted ranger stance when aiming
      leftLeg.rotation.x = stride * 0.62 * mb - 0.08 * (1 - mb);
      rightLeg.rotation.x = -stride * 0.62 * mb + 0.08 * (1 - mb);
      bodyPivot.position.y = bounce * 0.045 * mb + Math.sin(animT * 2.2) * 0.012 * (1 - mb);

      // Cloak flutter & gentle idle breathing
      cloakBack.rotation.x = 0.12 + bounce * 0.16 * mb + Math.sin(animT * 3.5) * (0.035 + 0.035 * mb);
      head.rotation.x = Math.sin(animT * 2.2) * 0.03;

      // Smooth bowstring draw & arrow release cycle driven by eased recoil
      let targetDrawZ = -0.34 - Math.sin(animT * 2.4) * 0.015;
      let targetRightArmY = 0.08;
      let targetRightArmX = 0;
      let targetLeftArmX = 0;

      if (rec > 0.015) {
        if (rec > 0.66) {
          // Crisp release with soft damped bowstring oscillation
          const snap = (rec - 0.66) / 0.34;
          const snapEase = smoothstep01(snap);
          targetDrawZ = -0.14 + Math.sin(snap * Math.PI * 2.0) * 0.032 * snap;
          nockedArrow.visible = false;
          targetRightArmY = -0.24 * snapEase;
          targetRightArmX = -0.12 * snapEase;
          targetLeftArmX = -0.16 * snapEase;
        } else {
          // Smooth re-nock and taut draw back to cheek
          const drawT = 1.0 - rec / 0.66;
          const ease = smoothstep01(drawT);
          nockedArrow.visible = true;
          targetDrawZ = -0.15 - ease * 0.2;
          targetRightArmY = 0.12 * ease;
          targetRightArmX = -0.05 * ease;
          targetLeftArmX = -0.04 * (1 - ease);
        }
      } else {
        nockedArrow.visible = true;
      }

      const armBlend = effDt > 0 ? Math.min(1, effDt * 22) : 0;
      curDrawZ += (targetDrawZ - curDrawZ) * armBlend;
      curRightArmY += (targetRightArmY - curRightArmY) * armBlend;
      curRightArmX += (targetRightArmX - curRightArmX) * armBlend;
      curLeftArmX += (targetLeftArmX - curLeftArmX) * armBlend;

      updateBowString(curDrawZ);
      rightArm.rotation.y = curRightArmY;
      rightArm.rotation.x = curRightArmX;
      leftArm.rotation.x = curLeftArmX;

      torso.rotation.y = -0.18 + Math.cos(wp) * 0.08 * mb;
      head.rotation.y = 0.18 - Math.cos(wp) * 0.06 * mb;
    },
    { baseScale: 1.18 }
  );
}

/* --------------------------------------------------------------------------
   2. MUSKETEER — Iconic 3D Royal Sharpshooter
   -------------------------------------------------------------------------- */

function buildMusketeerRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const coatMat = makeMat(pal.teamMain, { roughness: 0.66, metalness: 0.06 });
  const coatDarkMat = makeMat(pal.teamDark, { roughness: 0.74, metalness: 0.05 });
  const scarfMat = makeMat(pal.teamAccent, { roughness: 0.72, metalness: 0.04 });
  const hatMat = makeMat(pal.isPlayer ? 0x1e293b : 0x450a0a, { roughness: 0.72, metalness: 0.08 });
  const plumeGoldMat = makeMat(pal.gold, { roughness: 0.35, metalness: 0.45 });
  const plumeWhiteMat = makeMat(pal.featherWhite, { roughness: 0.55, metalness: 0.05 });
  const skinMat = makeMat(pal.skin, { roughness: 0.68, metalness: 0.02 });
  const hairMat = makeMat(pal.chestnutHair, { roughness: 0.6, metalness: 0.06 });
  const leatherMat = makeMat(pal.darkLeather, { roughness: 0.72, metalness: 0.12 });
  const brassMat = makeMat(pal.brass, { roughness: 0.24, metalness: 0.88 });
  const goldMat = makeMat(pal.gold, { roughness: 0.2, metalness: 0.9 });
  const woodMat = makeMat(pal.wood, { roughness: 0.62, metalness: 0.08 });
  const bluedSteelMat = makeMat(pal.bluedSteel, { roughness: 0.24, metalness: 0.88 });
  const scleraMat = makeMat(0xffffff, { roughness: 0.35 });
  const irisMat = makeMat(pal.isPlayer ? 0x2563eb : 0xdc2626, { roughness: 0.25 });
  const pupilMat = makeMat(0x0f172a, { roughness: 0.2 });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Knee-high Leather Boots & Legs (hip y = 0.68, soles at y = 0)
  function makeMusketeerLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.145, 0.68, 0);
    // Upper leg
    addMesh(leg, new THREE.CapsuleGeometry(0.082, 0.2, 6, 10), coatDarkMat, {
      pos: [0, -0.14, 0],
    });
    // Tall knee-high riding boot
    addMesh(leg, new THREE.CylinderGeometry(0.088, 0.068, 0.4, 12), leatherMat, {
      pos: [0, -0.43, 0.01],
    });
    // Boot knee cuff + brass buckle
    addMesh(leg, new THREE.TorusGeometry(0.088, 0.024, 8, 12), leatherMat, {
      pos: [0, -0.24, 0.01],
      rot: [Math.PI * 0.5, 0, 0],
    });
    addMesh(leg, new THREE.SphereGeometry(0.022, 6, 6), brassMat, {
      pos: [side * 0.085, -0.24, 0.03],
    });
    // Sculpted boot toe & heel
    addMesh(leg, new THREE.CapsuleGeometry(0.064, 0.13, 6, 10), leatherMat, {
      pos: [0, -0.616, 0.06],
      rot: [Math.PI * 0.5, 0, 0],
      scale: [1.05, 1.0, 0.85],
    });
    bodyPivot.add(leg);
    return leg;
  }

  const leftLeg = makeMusketeerLeg(1);
  const rightLeg = makeMusketeerLeg(-1);

  // Tailored Royal Coat & Brass Buttons
  const torso = new THREE.Group();
  torso.position.set(0, 0.68, 0);
  bodyPivot.add(torso);

  const coatGeo = makeLathe(
    [
      [0.27, -0.2],
      [0.24, -0.04],
      [0.17, 0.12],
      [0.21, 0.34],
      [0.24, 0.48],
      [0.15, 0.57],
      [0.1, 0.6],
    ],
    18
  );
  addMesh(torso, coatGeo, coatMat, { scale: [1.06, 1.0, 0.84] });

  // Gold coat hem trim
  addMesh(torso, new THREE.TorusGeometry(0.265, 0.016, 6, 18), goldMat, {
    pos: [0, -0.18, 0],
    rot: [Math.PI * 0.5, 0, 0],
    scale: [1.06, 0.84, 1.0],
  });

  // Double-breasted brass buttons & chest frogs
  for (let row = 0; row < 3; row++) {
    const by = 0.24 + row * 0.09;
    addMesh(torso, new THREE.SphereGeometry(0.022, 8, 6), goldMat, { pos: [0.065, by, 0.185] });
    addMesh(torso, new THREE.SphereGeometry(0.022, 8, 6), goldMat, { pos: [-0.065, by, 0.185] });
    addMesh(torso, new THREE.CapsuleGeometry(0.008, 0.11, 4, 6), goldMat, {
      pos: [0, by, 0.19],
      rot: [0, 0, Math.PI * 0.5],
    });
  }

  // Wide Leather Belt + Gold Buckle + Royal Shoulder Epaulets
  addMesh(torso, new THREE.CylinderGeometry(0.185, 0.198, 0.088, 16), leatherMat, {
    pos: [0, 0.11, 0],
    scale: [1.08, 1.0, 0.86],
  });
  addMesh(torso, new THREE.TorusGeometry(0.044, 0.014, 6, 8), goldMat, {
    pos: [0, 0.11, 0.165],
    scale: [1.25, 0.9, 0.7],
  });
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.SphereGeometry(0.092, 10, 8), coatDarkMat, {
      pos: [s * 0.24, 0.49, 0],
      scale: [1.1, 0.65, 1.0],
    });
    addMesh(torso, new THREE.TorusGeometry(0.082, 0.016, 6, 12), goldMat, {
      pos: [s * 0.24, 0.48, 0],
      rot: [Math.PI * 0.5, s * 0.22, 0],
    });
  }

  // Royal Neck Scarf
  addMesh(torso, new THREE.TorusGeometry(0.125, 0.044, 8, 14), scarfMat, {
    pos: [0, 0.56, 0.01],
    rot: [Math.PI * 0.5, 0, 0],
  });
  const scarfTail = addMesh(
    torso,
    makeBeveledShape(
      [
        [-0.055, 0],
        [0.055, 0],
        [0.075, -0.26],
        [0, -0.32],
        [-0.075, -0.26],
      ],
      0.022,
      0.008
    ),
    scarfMat,
    { pos: [0.05, 0.54, -0.13], rot: [0.28, 0, -0.14] }
  );
  scarfTail.userData.dynamic = true;

  // Sculpted Head + Wide-Brimmed Cavalier Hat + Sweeping Plume
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0.02);
  torso.add(head);

  addMesh(head, new THREE.CylinderGeometry(0.072, 0.082, 0.1, 10), skinMat, { pos: [0, 0.02, 0] });
  addMesh(head, new THREE.SphereGeometry(0.19, 16, 14), skinMat, {
    pos: [0, 0.19, 0.01],
    scale: [0.95, 1.04, 0.96],
  });
  addMesh(head, new THREE.ConeGeometry(0.026, 0.058, 6), skinMat, {
    pos: [0, 0.18, 0.2],
    rot: [Math.PI * 0.45, 0, 0],
  });
  addSculptedEye(head, 0.07, 0.21, 0.168, 0.034, irisMat, scleraMat, pupilMat, hairMat);
  addSculptedEye(head, -0.07, 0.21, 0.168, 0.034, irisMat, scleraMat, pupilMat, hairMat);

  // Flowing wavy hair framing sides & nape
  for (const s of [-1, 1]) {
    addMesh(
      head,
      makeTube(
        [
          [s * 0.15, 0.27, 0.05],
          [s * 0.19, 0.17, 0.02],
          [s * 0.18, 0.06, -0.04],
        ],
        0.048,
        10,
        8
      ),
      hairMat
    );
  }
  addMesh(head, new THREE.SphereGeometry(0.195, 12, 10), hairMat, {
    pos: [0, 0.18, -0.07],
    scale: [1.02, 1.08, 0.85],
  });

  // Wide-brimmed Cavalier Hat (jauntily tilted!)
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.31, -0.01);
  hatGroup.rotation.set(-0.08, 0.05, 0.12);
  head.add(hatGroup);

  // Sculpted wide curved brim
  const brimGeo = makeLathe(
    [
      [0.16, 0.02],
      [0.24, 0.0],
      [0.34, 0.015],
      [0.42, 0.055],
      [0.43, 0.075],
      [0.34, 0.04],
      [0.2, 0.035],
    ],
    24
  );
  addMesh(hatGroup, brimGeo, hatMat, { scale: [1.06, 1.0, 0.96] });
  // Tapered cavalier hat crown
  const crownGeo = makeLathe(
    [
      [0.19, 0.02],
      [0.18, 0.16],
      [0.16, 0.28],
      [0.11, 0.33],
      [0.0, 0.34],
    ],
    18
  );
  addMesh(hatGroup, crownGeo, hatMat);
  // Gold hatband & side buckle clasp
  addMesh(hatGroup, new THREE.CylinderGeometry(0.196, 0.198, 0.055, 18), goldMat, {
    pos: [0, 0.06, 0],
  });
  addMesh(hatGroup, new THREE.OctahedronGeometry(0.05, 0), goldMat, {
    pos: [0.2, 0.08, 0.06],
    scale: [0.55, 1.0, 1.0],
  });

  // Sweeping Gold & White Feather Plume
  const plumeGroup = new THREE.Group();
  plumeGroup.position.set(0.19, 0.1, 0.04);
  hatGroup.add(plumeGroup);
  const plumeSpine = makeTube(
    [
      [0, 0, 0],
      [0.14, 0.18, -0.06],
      [0.12, 0.34, -0.22],
      [0.02, 0.36, -0.4],
      [-0.08, 0.25, -0.52],
    ],
    0.045,
    18,
    8
  );
  addMesh(plumeGroup, plumeSpine, plumeWhiteMat, { scale: [0.7, 1.0, 1.0] });
  const plumeAccent = makeTube(
    [
      [0, 0.02, 0.01],
      [0.11, 0.17, -0.04],
      [0.1, 0.29, -0.18],
      [0.02, 0.29, -0.32],
    ],
    0.032,
    14,
    8
  );
  addMesh(plumeGroup, plumeAccent, plumeGoldMat, { scale: [0.75, 1.0, 1.0] });

  // Articulated Arms & Long Flintlock Musket with Flared Brass Bell Muzzle
  const aimRig = new THREE.Group();
  aimRig.position.set(0, 0.44, 0.04);
  torso.add(aimRig);

  // Right arm (trigger hand & shoulder stock support)
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.22, 0, 0);
  aimRig.add(rightArm);
  addMesh(rightArm, new THREE.CapsuleGeometry(0.056, 0.28, 6, 8), coatMat, {
    pos: [0.04, -0.06, 0.16],
    rot: [Math.PI * 0.42, 0, -0.22],
  });
  addMesh(rightArm, new THREE.SphereGeometry(0.05, 8, 8), leatherMat, {
    pos: [0.09, -0.09, 0.32],
  });

  // Left arm (forestock cradle reaching forward)
  const leftArm = new THREE.Group();
  leftArm.position.set(0.22, 0, 0);
  aimRig.add(leftArm);
  addMesh(leftArm, new THREE.CapsuleGeometry(0.056, 0.38, 6, 8), coatMat, {
    pos: [-0.14, -0.07, 0.28],
    rot: [Math.PI * 0.46, 0, 0.42],
  });
  addMesh(leftArm, new THREE.SphereGeometry(0.05, 8, 8), leatherMat, {
    pos: [-0.29, -0.09, 0.52],
  });

  // Long Polished Wood-and-Blued-Steel Flintlock Musket
  const musket = new THREE.Group();
  musket.position.set(-0.11, -0.06, 0.12);
  aimRig.add(musket);

  // Buttstock (curved hardwood resting at shoulder)
  const stockGeo = makeBeveledShape(
    [
      [-0.24, -0.09],
      [-0.24, 0.04],
      [-0.02, 0.03],
      [0.14, 0.035],
      [0.62, 0.025],
      [0.62, -0.035],
      [0.1, -0.045],
      [-0.04, -0.055],
    ],
    0.052,
    0.012
  );
  addMesh(musket, stockGeo, woodMat, {
    pos: [0, 0, 0.05],
    rot: [0, -Math.PI * 0.5, 0],
  });
  // Brass buttplate & trigger guard
  addMesh(musket, new THREE.CapsuleGeometry(0.028, 0.11, 6, 8), brassMat, {
    pos: [0, -0.025, -0.195],
  });
  addMesh(musket, new THREE.TorusGeometry(0.036, 0.008, 6, 10, Math.PI), brassMat, {
    pos: [0, -0.055, 0.12],
    rot: [Math.PI, Math.PI * 0.5, 0],
  });

  // Long Blued-Steel Barrel
  addMesh(musket, new THREE.CylinderGeometry(0.032, 0.038, 1.05, 10), bluedSteelMat, {
    pos: [0, 0.032, 0.58],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Under-barrel ramrod
  addMesh(musket, new THREE.CylinderGeometry(0.01, 0.01, 0.72, 6), brassMat, {
    pos: [0, -0.018, 0.62],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Twin brass barrel bands
  addMesh(musket, new THREE.CylinderGeometry(0.044, 0.044, 0.045, 10), brassMat, {
    pos: [0, 0.018, 0.42],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(musket, new THREE.CylinderGeometry(0.042, 0.042, 0.045, 10), brassMat, {
    pos: [0, 0.02, 0.68],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Flintlock hammer & brass lockplate on right side
  addMesh(musket, new THREE.SphereGeometry(0.03, 8, 6), brassMat, {
    pos: [-0.036, 0.02, 0.16],
    scale: [0.5, 0.85, 1.6],
  });
  addMesh(musket, new THREE.TorusGeometry(0.028, 0.008, 6, 8, Math.PI * 1.2), bluedSteelMat, {
    pos: [-0.044, 0.06, 0.16],
    rot: [0, Math.PI * 0.5, 0.3],
  });

  // Iconic Flared Brass Bell Muzzle!
  const bellGeo = makeLathe(
    [
      [0.032, 0.0],
      [0.038, 0.05],
      [0.055, 0.11],
      [0.088, 0.17],
      [0.095, 0.19],
      [0.072, 0.195],
      [0.044, 0.14],
      [0.022, 0.08],
    ],
    14
  );
  addMesh(musket, bellGeo, brassMat, {
    pos: [0, 0.032, 1.07],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Dark bore interior inside muzzle
  addMesh(musket, new THREE.CircleGeometry(0.065, 12), makeMat(0x090b10, { roughness: 0.95 }), {
    pos: [0, 0.032, 1.245],
    noShadow: true,
  });

  return finalizeRig(
    root,
    2.53,
    (_u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const rec = ctx.recoil;
      const stride = Math.sin(wp);
      const bounce = Math.abs(Math.cos(wp));

      // Smooth transition between brisk march and steady braced shooting stance
      leftLeg.rotation.x = stride * 0.56 * mb - 0.06 * (1 - mb);
      rightLeg.rotation.x = -stride * 0.56 * mb + 0.08 * (1 - mb);
      bodyPivot.position.y = bounce * 0.042 * mb + Math.sin(animT * 2.0) * 0.01 * (1 - mb);

      // Punchy sharpshooter recoil kickback & muzzle flip with silky recovery
      const kick = smoothstep01(rec) * rec;
      musket.position.z = 0.12 - kick * 0.24;
      aimRig.rotation.x = -kick * 0.36 + Math.sin(animT * 2.0) * 0.015 * (1 - mb);
      torso.rotation.x = -kick * 0.14 + 0.04 * mb;
      torso.rotation.y = Math.cos(wp) * 0.07 * mb;

      // Feather plume & scarf lively physics
      plumeGroup.rotation.x = -kick * 0.32 + Math.sin(animT * 3.8) * 0.055 + bounce * 0.08 * mb;
      scarfTail.rotation.x = 0.24 + bounce * 0.18 * mb + Math.sin(animT * 4.2) * (0.04 + 0.04 * mb);
      head.rotation.x = -kick * 0.1 + Math.sin(animT * 2.0) * 0.025;
    },
    { baseScale: 1.14 }
  );
}

/* --------------------------------------------------------------------------
   3. DRAKE (Paper Drake / Baby Dragon) — Full Sculpted 3D Flying Dragon
   -------------------------------------------------------------------------- */

function buildDrakeRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const scaleMat = makeMat(pal.drakeScale, { roughness: 0.38, metalness: 0.18 });
  const scaleDarkMat = makeMat(pal.drakeScaleDark, { roughness: 0.45, metalness: 0.15 });
  const bellyMat = makeMat(pal.drakeBelly, { roughness: 0.58, metalness: 0.08 });
  const wingMemMat = makeMat(pal.drakeWing, {
    roughness: 0.46,
    metalness: 0.12,
    doubleSided: true,
  });
  const spineMat = makeMat(pal.gold, { roughness: 0.32, metalness: 0.45 });
  const hornMat = makeMat(pal.ivory, { roughness: 0.48, metalness: 0.1 });
  const eyeGlowMat = makeMat(pal.eyeGold, {
    roughness: 0.2,
    metalness: 0.1,
    emissive: 0xffa600,
    emissiveIntensity: 0.95,
  });
  const pupilMat = makeMat(0x0b0f19, { roughness: 0.2 });
  const throatMat = makeMat(0xff5500, {
    roughness: 0.4,
    emissive: 0xff4500,
    emissiveIntensity: 1.1,
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.82, 0);
  root.add(bodyGroup);

  // Plump armored reptilian torso
  addMesh(bodyGroup, new THREE.SphereGeometry(0.44, 18, 14), scaleMat, {
    scale: [0.95, 0.9, 1.24],
  });
  // Muscular chest swell
  addMesh(bodyGroup, new THREE.SphereGeometry(0.36, 14, 12), scaleMat, {
    pos: [0, 0.02, 0.26],
    scale: [0.95, 0.88, 0.95],
  });

  // 5 Overlapping Cream Segmented Belly Plates
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const z = 0.34 - t * 0.64;
    const y = -0.3 + Math.abs(t - 0.45) * 0.12;
    const w = 0.28 - Math.abs(t - 0.4) * 0.12;
    addMesh(bodyGroup, new THREE.SphereGeometry(w, 12, 8), bellyMat, {
      pos: [0, y, z],
      scale: [1.15, 0.34, 0.62],
      rot: [0.18 - t * 0.32, 0, 0],
    });
  }

  // Ridged Dorsal Spines marching down the back
  const spineGeo = makeBeveledShape(
    [
      [-0.02, 0],
      [0.09, 0],
      [0.01, 0.17],
    ],
    0.036,
    0.008
  );
  for (let i = 0; i < 5; i++) {
    const z = 0.26 - i * 0.18;
    const y = 0.34 - Math.abs(i - 1.5) * 0.035;
    const s = 1.0 - i * 0.08;
    addMesh(bodyGroup, spineGeo, spineMat, {
      pos: [0, y, z],
      rot: [0, Math.PI * 0.5, 0],
      scale: [s, s, s],
    });
  }

  // Tucked Muscular Hind Legs + 3 Ivory Talons each
  const feet = [];
  for (const side of [-1, 1]) {
    const foot = new THREE.Group();
    foot.position.set(side * 0.28, -0.24, -0.14);
    bodyGroup.add(foot);
    addMesh(foot, new THREE.SphereGeometry(0.14, 10, 8), scaleDarkMat, {
      scale: [0.85, 1.1, 1.05],
    });
    addMesh(foot, new THREE.CapsuleGeometry(0.068, 0.16, 6, 8), scaleMat, {
      pos: [0, -0.14, 0.04],
      rot: [0.35, 0, 0],
    });
    // 3 curved claws
    for (let c = -1; c <= 1; c++) {
      addMesh(foot, new THREE.ConeGeometry(0.026, 0.11, 6), hornMat, {
        pos: [c * 0.042, -0.24, 0.11],
        rot: [1.15, 0, c * 0.15],
      });
    }
    feet.push(foot);
  }

  // Expressive Horned Reptilian Head on Curved Neck
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.16, 0.42);
  bodyGroup.add(neckGroup);

  addMesh(neckGroup, new THREE.CapsuleGeometry(0.19, 0.22, 8, 12), scaleMat, {
    pos: [0, 0.1, 0.08],
    rot: [0.58, 0, 0],
  });
  addMesh(neckGroup, new THREE.SphereGeometry(0.14, 10, 8), bellyMat, {
    pos: [0, 0.01, 0.15],
    scale: [0.95, 0.85, 0.65],
  });

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.24, 0.22);
  neckGroup.add(headGroup);

  // Cranium + broad upper snout
  addMesh(headGroup, new THREE.SphereGeometry(0.26, 16, 14), scaleMat, {
    scale: [1.04, 0.94, 1.08],
  });
  addMesh(headGroup, new THREE.SphereGeometry(0.21, 14, 12), scaleMat, {
    pos: [0, -0.02, 0.24],
    scale: [0.95, 0.68, 1.15],
  });
  // Flared nostril ridges
  for (const s of [-1, 1]) {
    addMesh(headGroup, new THREE.SphereGeometry(0.055, 8, 8), scaleDarkMat, {
      pos: [s * 0.085, 0.04, 0.39],
      scale: [0.9, 0.8, 1.1],
    });
    // Brow ridge & glowing golden dragon eye
    addMesh(headGroup, new THREE.CapsuleGeometry(0.036, 0.11, 4, 6), scaleDarkMat, {
      pos: [s * 0.17, 0.12, 0.14],
      rot: [0.25, s * 0.4, s * 0.25],
    });
    addMesh(headGroup, new THREE.SphereGeometry(0.068, 10, 8), eyeGlowMat, {
      pos: [s * 0.165, 0.065, 0.16],
      scale: [0.75, 1.0, 0.95],
    });
    // Vertical reptilian slit pupil
    addMesh(headGroup, new THREE.CapsuleGeometry(0.015, 0.065, 4, 6), pupilMat, {
      pos: [s * 0.21, 0.065, 0.19],
      rot: [0, s * 0.35, 0],
    });
    // Curved sweeping ivory horn
    const hornGeo = makeTube(
      [
        [s * 0.12, 0.17, -0.02],
        [s * 0.22, 0.29, -0.15],
        [s * 0.25, 0.39, -0.32],
        [s * 0.21, 0.48, -0.42],
      ],
      0.042,
      14,
      8
    );
    addMesh(headGroup, hornGeo, hornMat);
    // Cheek ear-spike
    addMesh(headGroup, new THREE.ConeGeometry(0.036, 0.14, 6), hornMat, {
      pos: [s * 0.24, -0.03, -0.06],
      rot: [-0.9, s * 0.6, 0],
    });
  }

  // Glowing inner magma mouth
  addMesh(headGroup, new THREE.SphereGeometry(0.13, 10, 8), throatMat, {
    pos: [0, -0.08, 0.18],
    scale: [0.9, 0.55, 1.0],
  });

  // Articulated Snapping Lower Jaw with ivory fangs!
  const lowerJaw = new THREE.Group();
  lowerJaw.position.set(0, -0.09, 0.06);
  headGroup.add(lowerJaw);

  addMesh(lowerJaw, new THREE.SphereGeometry(0.18, 12, 10), bellyMat, {
    pos: [0, -0.03, 0.18],
    scale: [0.9, 0.44, 1.15],
  });
  for (const s of [-1, 1]) {
    addMesh(lowerJaw, new THREE.ConeGeometry(0.022, 0.072, 6), hornMat, {
      pos: [s * 0.095, 0.03, 0.31],
    });
    addMesh(lowerJaw, new THREE.ConeGeometry(0.018, 0.055, 6), hornMat, {
      pos: [s * 0.11, 0.025, 0.21],
    });
  }
  lowerJaw.rotation.x = 0.24; // Fierce slightly-open default grin

  // Multi-Segment Undulating Scaly Tail with Beveled Spade Tip
  const tail1 = new THREE.Group();
  tail1.position.set(0, -0.04, -0.48);
  bodyGroup.add(tail1);
  addMesh(tail1, new THREE.CapsuleGeometry(0.16, 0.24, 8, 10), scaleMat, {
    pos: [0, 0, -0.14],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(tail1, spineGeo, spineMat, {
    pos: [0, 0.14, -0.14],
    rot: [0, Math.PI * 0.5, 0],
    scale: 0.72,
  });

  const tail2 = new THREE.Group();
  tail2.position.set(0, 0.01, -0.32);
  tail1.add(tail2);
  addMesh(tail2, new THREE.CapsuleGeometry(0.11, 0.24, 8, 10), scaleMat, {
    pos: [0, 0, -0.14],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(tail2, spineGeo, spineMat, {
    pos: [0, 0.1, -0.14],
    rot: [0, Math.PI * 0.5, 0],
    scale: 0.55,
  });

  const tail3 = new THREE.Group();
  tail3.position.set(0, 0.01, -0.3);
  tail2.add(tail3);
  addMesh(tail3, new THREE.CapsuleGeometry(0.068, 0.22, 6, 8), scaleDarkMat, {
    pos: [0, 0, -0.12],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Beveled spade tail fin
  const spadeGeo = makeBeveledShape(
    [
      [0, 0.12],
      [0.18, 0.02],
      [0.09, -0.22],
      [0, -0.3],
      [-0.09, -0.22],
      [-0.18, 0.02],
    ],
    0.028,
    0.01
  );
  addMesh(tail3, spadeGeo, wingMemMat, {
    pos: [0, 0, -0.32],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Two Huge Articulated Wings (Inner Shoulder + Outer Wrist Joint + Webbed Membranes!)
  function makeDrakeWing(side) {
    const wingInner = new THREE.Group();
    wingInner.position.set(side * 0.36, 0.2, 0.08);
    bodyGroup.add(wingInner);

    // Upper wing bone (humerus)
    addMesh(wingInner, new THREE.CapsuleGeometry(0.062, 0.44, 6, 8), scaleDarkMat, {
      pos: [side * 0.24, 0.12, -0.05],
      rot: [0.1, 0, -side * 1.12],
    });
    // Inner scalloped webbed membrane panel
    const innerMemGeo = makeBeveledShape(
      [
        [0, 0.05],
        [side * 0.52, 0.24],
        [side * 0.46, -0.32],
        [side * 0.24, -0.22],
        [0, -0.36],
      ],
      0.018,
      0.006
    );
    addMesh(wingInner, innerMemGeo, wingMemMat, {
      pos: [0, 0.02, -0.06],
      rot: [0.18, 0, 0],
    });

    // Outer Wing (Wrist joint + thumb claw + 3 fanned finger spars + huge outer membrane)
    const wingOuter = new THREE.Group();
    wingOuter.position.set(side * 0.48, 0.23, -0.08);
    wingInner.add(wingOuter);

    // Wrist thumb claw
    addMesh(wingOuter, new THREE.ConeGeometry(0.032, 0.14, 6), hornMat, {
      pos: [side * 0.02, 0.08, 0.08],
      rot: [0.6, 0, -side * 0.2],
    });
    // 3 Fanned finger spars
    const spars = [
      [
        [0, 0, 0],
        [side * 0.42, 0.14, -0.09],
        [side * 0.68, 0.04, -0.22],
      ],
      [
        [0, 0, 0],
        [side * 0.36, -0.14, -0.1],
        [side * 0.56, -0.36, -0.24],
      ],
      [
        [0, 0, 0],
        [side * 0.2, -0.28, -0.1],
        [side * 0.28, -0.48, -0.18],
      ],
    ];
    for (let i = 0; i < spars.length; i++) {
      addMesh(wingOuter, makeTube(spars[i], 0.032 - i * 0.006, 10, 6), scaleDarkMat);
    }

    // Swept outer bat-dragon membrane
    const outerMemGeo = makeBeveledShape(
      [
        [0, 0.02],
        [side * 0.67, 0.05],
        [side * 0.58, -0.18],
        [side * 0.54, -0.36],
        [side * 0.36, -0.32],
        [side * 0.27, -0.47],
        [side * 0.08, -0.34],
        [-side * 0.04, -0.46],
      ],
      0.016,
      0.005
    );
    addMesh(wingOuter, outerMemGeo, wingMemMat, {
      pos: [0, 0, -0.12],
      rot: [0.22, -side * 0.14, 0],
    });

    // Dramatic poised default wing angle for portrait
    wingInner.rotation.z = side * 0.32;
    wingOuter.rotation.z = -side * 0.22;

    return { inner: wingInner, outer: wingOuter };
  }

  const leftWing = makeDrakeWing(1);
  const rightWing = makeDrakeWing(-1);

  return finalizeRig(
    root,
    1.87,
    (_u, ctx) => {
      const wp = ctx.wingPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const rec = smoothstep01(ctx.recoil);
      const flapAmp = 0.9 + 0.14 * mb;
      const flap = Math.sin(wp) * flapAmp;
      const flapLag = Math.sin(wp - 0.65) * flapAmp;

      // Powerful 3D wingbeat with outer-wing aerodynamic lag
      leftWing.inner.rotation.z = 0.18 + flap * 0.66;
      leftWing.inner.rotation.y = -0.12 + Math.cos(wp) * 0.19 * flapAmp;
      leftWing.outer.rotation.z = -0.18 + flapLag * 0.44;

      rightWing.inner.rotation.z = -0.18 - flap * 0.66;
      rightWing.inner.rotation.y = 0.12 - Math.cos(wp) * 0.19 * flapAmp;
      rightWing.outer.rotation.z = 0.18 - flapLag * 0.44;

      // Body bobs smoothly on downstroke & pitches forward cleanly while flying
      bodyGroup.position.y = 0.82 - flap * 0.105;
      bodyGroup.rotation.x = 0.04 + 0.11 * mb + Math.cos(wp) * 0.075 - rec * 0.22;

      // Multi-segment undulating tail wave
      tail1.rotation.y = Math.sin(wp * 0.55) * 0.22;
      tail1.rotation.x = -0.06 + flap * 0.1;
      tail2.rotation.y = Math.sin(wp * 0.55 - 0.8) * 0.28;
      tail3.rotation.y = Math.sin(wp * 0.55 - 1.6) * 0.34;

      // Tucked claws sway
      feet[0].rotation.x = 0.12 + flap * 0.12;
      feet[1].rotation.x = 0.12 + flap * 0.12;

      // Fire-breath jaw snap & neck lunge on eased recoil
      neckGroup.rotation.x = -rec * 0.25;
      headGroup.rotation.x = -rec * 0.18;
      lowerJaw.rotation.x = 0.18 + rec * 0.72 + Math.max(0, Math.sin(animT * 3.0)) * 0.08;
    },
    { baseScale: 1.05 }
  );
}

/* --------------------------------------------------------------------------
   4. MINIONS (Sky Minions) — Agile Sculpted 3D Winged Gargoyle-Imps
   -------------------------------------------------------------------------- */

function buildMinionsRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const skinMat = makeMat(pal.impSkin, { roughness: 0.48, metalness: 0.16 });
  const skinDarkMat = makeMat(pal.teamDark, { roughness: 0.56, metalness: 0.14 });
  const wingMat = makeMat(pal.impWing, {
    roughness: 0.46,
    metalness: 0.15,
    doubleSided: true,
  });
  const hornMat = makeMat(pal.ivory, { roughness: 0.42, metalness: 0.12 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.35, metalness: 0.8 });
  const eyeMat = makeMat(0xfef08a, {
    roughness: 0.15,
    emissive: 0xfacc15,
    emissiveIntensity: 1.5,
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.64, 0);
  root.add(bodyGroup);

  // Muscular compact gargoyle-imp torso (V-tapered chest)
  addMesh(bodyGroup, new THREE.SphereGeometry(0.24, 14, 12), skinMat, {
    pos: [0, 0.06, 0.02],
    scale: [1.08, 0.95, 0.88],
  });
  addMesh(bodyGroup, new THREE.CapsuleGeometry(0.14, 0.16, 6, 10), skinDarkMat, {
    pos: [0, -0.14, -0.02],
  });
  // Dark iron belt/loin strap
  addMesh(bodyGroup, new THREE.TorusGeometry(0.15, 0.026, 6, 12), ironMat, {
    pos: [0, -0.16, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Crouched imp legs with clawed feet
  for (const s of [-1, 1]) {
    addMesh(bodyGroup, new THREE.CapsuleGeometry(0.056, 0.18, 6, 8), skinDarkMat, {
      pos: [s * 0.12, -0.32, -0.04],
      rot: [0.42, 0, s * 0.12],
    });
    for (let c = -1; c <= 1; c++) {
      addMesh(bodyGroup, new THREE.ConeGeometry(0.018, 0.085, 5), hornMat, {
        pos: [s * 0.12 + c * 0.026, -0.43, 0.04],
        rot: [1.2, 0, 0],
      });
    }
  }

  // Tiny Spiked Imp Tail
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, -0.18, -0.15);
  bodyGroup.add(tailGroup);
  addMesh(
    tailGroup,
    makeTube(
      [
        [0, 0, 0],
        [0, -0.08, -0.14],
        [0, -0.04, -0.28],
        [0, 0.08, -0.36],
      ],
      0.028,
      10,
      6
    ),
    skinDarkMat
  );
  addMesh(tailGroup, new THREE.ConeGeometry(0.06, 0.14, 4), hornMat, {
    pos: [0, 0.12, -0.4],
    rot: [-1.0, 0, 0],
    scale: [1.0, 1.0, 0.45],
  });

  // Fierce Gargoyle-Imp Head + Curled Ivory Horns + Glowing Yellow Eyes
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.32, 0.08);
  bodyGroup.add(headGroup);

  addMesh(headGroup, new THREE.SphereGeometry(0.21, 14, 12), skinMat, {
    scale: [1.05, 0.96, 1.02],
  });
  // Pronounced heavy brow + fanged imp jaw
  addMesh(headGroup, new THREE.SphereGeometry(0.14, 10, 8), skinDarkMat, {
    pos: [0, -0.08, 0.12],
    scale: [1.1, 0.65, 0.95],
  });
  for (const s of [-1, 1]) {
    // Glowing fierce yellow eyes
    addMesh(headGroup, new THREE.SphereGeometry(0.052, 8, 8), eyeMat, {
      pos: [s * 0.082, 0.03, 0.175],
      scale: [1.15, 0.72, 0.65],
      rot: [0, 0, -s * 0.28],
    });
    // Pointed gargoyle ears
    addMesh(headGroup, new THREE.ConeGeometry(0.046, 0.16, 5), skinDarkMat, {
      pos: [s * 0.22, 0.04, -0.02],
      rot: [0, 0, -s * 1.25],
    });
    // Curled ivory ram/imp horns!
    const hornGeo = makeTube(
      [
        [s * 0.1, 0.14, 0.02],
        [s * 0.22, 0.26, -0.02],
        [s * 0.28, 0.24, -0.14],
        [s * 0.22, 0.34, -0.2],
      ],
      0.038,
      12,
      8
    );
    addMesh(headGroup, hornGeo, hornMat);
    // Tiny sharp fangs
    addMesh(headGroup, new THREE.ConeGeometry(0.018, 0.058, 5), hornMat, {
      pos: [s * 0.06, -0.08, 0.22],
      rot: [Math.PI, 0, 0],
    });
  }

  // Clawed Arms Reaching Forward
  function makeImpArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.24, 0.12, 0.05);
    bodyGroup.add(arm);
    addMesh(arm, new THREE.CapsuleGeometry(0.058, 0.24, 6, 8), skinMat, {
      pos: [side * 0.02, -0.05, 0.14],
      rot: [1.15, 0, -side * 0.18],
    });
    // Iron wrist shackle
    addMesh(arm, new THREE.TorusGeometry(0.058, 0.018, 6, 10), ironMat, {
      pos: [side * 0.02, -0.1, 0.24],
      rot: [Math.PI * 0.4, 0, 0],
    });
    // Hand + 3 razor claws
    addMesh(arm, new THREE.SphereGeometry(0.058, 8, 8), skinDarkMat, {
      pos: [side * 0.02, -0.11, 0.31],
    });
    for (let c = -1; c <= 1; c++) {
      addMesh(arm, new THREE.ConeGeometry(0.018, 0.1, 5), hornMat, {
        pos: [side * 0.02 + c * 0.034, -0.12, 0.39],
        rot: [Math.PI * 0.55, 0, c * 0.15],
      });
    }
    return arm;
  }

  const leftArm = makeImpArm(1);
  const rightArm = makeImpArm(-1);

  // Two Rapid-Flapping Angular Bat Wings
  function makeBatWing(side) {
    const w = new THREE.Group();
    w.position.set(side * 0.18, 0.14, -0.14);
    bodyGroup.add(w);

    // Leading angular bone strut
    addMesh(
      w,
      makeTube(
        [
          [0, 0, 0],
          [side * 0.32, 0.26, -0.08],
          [side * 0.68, 0.18, -0.16],
        ],
        0.026,
        10,
        6
      ),
      skinDarkMat
    );
    // Angular jagged bat wing membrane
    const memGeo = makeBeveledShape(
      [
        [0, 0.02],
        [side * 0.32, 0.26],
        [side * 0.68, 0.18],
        [side * 0.54, -0.14],
        [side * 0.36, -0.06],
        [side * 0.26, -0.26],
        [side * 0.1, -0.12],
        [0, -0.22],
      ],
      0.014,
      0.004
    );
    addMesh(w, memGeo, wingMat, {
      pos: [0, 0, -0.06],
      rot: [0.16, -side * 0.18, 0],
    });
    w.rotation.y = -side * 0.2;
    return w;
  }

  const leftWing = makeBatWing(1);
  const rightWing = makeBatWing(-1);

  return finalizeRig(
    root,
    1.58,
    (_u, ctx) => {
      const wp = ctx.wingPhase * 1.45;
      const mb = ctx.moveBlend;
      const rec = smoothstep01(ctx.recoil);
      const flap = Math.sin(wp);

      leftWing.rotation.z = 0.12 + flap * 0.76;
      leftWing.rotation.y = -0.22 + Math.cos(wp) * 0.22;
      rightWing.rotation.z = -0.12 - flap * 0.76;
      rightWing.rotation.y = 0.22 - Math.cos(wp) * 0.22;

      bodyGroup.position.y = 0.64 - flap * 0.082;
      bodyGroup.rotation.x = 0.1 + 0.14 * mb - rec * 0.32;

      // Aggressive forward claw dart-hurl on eased recoil
      leftArm.rotation.x = -0.15 - rec * 0.65 + flap * 0.1;
      rightArm.rotation.x = -0.15 - rec * 0.65 - flap * 0.1;
      tailGroup.rotation.x = flap * 0.25;
    },
    { baseScale: 1.2 }
  );
}

/* --------------------------------------------------------------------------
   5. WIZARD (Ink Mage) — Expressive 3D Battle Mage with Twin Blazing Fire Orbs
   -------------------------------------------------------------------------- */

function buildWizardRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const robeMat = makeMat(pal.teamMain, { roughness: 0.7, metalness: 0.06 });
  const robeDarkMat = makeMat(pal.teamDark, { roughness: 0.78, metalness: 0.05 });
  const goldMat = makeMat(pal.gold, { roughness: 0.22, metalness: 0.9 });
  const leatherMat = makeMat(pal.darkLeather, { roughness: 0.76, metalness: 0.1 });
  const skinMat = makeMat(pal.skin, { roughness: 0.7, metalness: 0.02 });
  const beardMat = makeMat(pal.beardWhite, { roughness: 0.72, metalness: 0.04 });
  const eyeGlowMat = makeMat(0xfff3b0, {
    roughness: 0.15,
    emissive: 0xff9e00,
    emissiveIntensity: 1.5,
  });
  const gemMat = makeMat(pal.isPlayer ? 0x38bdf8 : 0xf97316, {
    roughness: 0.18,
    metalness: 0.2,
    emissive: pal.isPlayer ? 0x0ea5e9 : 0xea580c,
    emissiveIntensity: 1.1,
  });
  const orbCoreMat = makeMat(0xfff9db, {
    roughness: 0.1,
    emissive: 0xffaa00,
    emissiveIntensity: 2.2,
  });
  const orbShellMat = makeMat(0xff6b00, {
    roughness: 0.2,
    emissive: 0xff4500,
    emissiveIntensity: 1.4,
    transparent: true,
    opacity: 0.62,
  });
  const orbRingMat = makeMat(0xffd166, {
    roughness: 0.2,
    metalness: 0.5,
    emissive: 0xff8800,
    emissiveIntensity: 1.25,
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Peeking dark leather boots beneath flared robe (soles at y = 0)
  function makeWizardFoot(side) {
    const f = new THREE.Group();
    f.position.set(side * 0.15, 0.22, 0);
    addMesh(f, new THREE.CapsuleGeometry(0.068, 0.12, 6, 8), leatherMat, {
      pos: [0, -0.15, 0.05],
      rot: [Math.PI * 0.5, 0, 0],
      scale: [1.05, 1.0, 0.85],
    });
    bodyPivot.add(f);
    return f;
  }
  const leftFoot = makeWizardFoot(1);
  const rightFoot = makeWizardFoot(-1);

  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0);
  bodyPivot.add(torso);

  // Layered Flared Floor-Length Wizard Robe (LatheGeometry)
  const robeGeo = makeLathe(
    [
      [0.42, 0.0],
      [0.38, 0.14],
      [0.31, 0.36],
      [0.24, 0.62],
      [0.22, 0.78],
      [0.26, 0.98],
      [0.28, 1.14],
      [0.16, 1.24],
      [0.11, 1.28],
    ],
    20
  );
  addMesh(torso, robeGeo, robeMat, { scale: [1.04, 1.0, 0.92] });

  // Inner darker robe front tabard panel
  addMesh(
    torso,
    makeBeveledShape(
      [
        [-0.08, 0.02],
        [0.08, 0.02],
        [0.055, 0.76],
        [-0.055, 0.76],
      ],
      0.03,
      0.008
    ),
    robeDarkMat,
    { pos: [0, 0.04, 0.28], rot: [-0.21, 0, 0] }
  );

  // Gold embroidered hem trim & collar trim
  addMesh(torso, new THREE.TorusGeometry(0.415, 0.024, 8, 22), goldMat, {
    pos: [0, 0.03, 0],
    rot: [Math.PI * 0.5, 0, 0],
    scale: [1.04, 0.92, 1.0],
  });

  // Layered shoulder mantle with gold trim
  const mantleGeo = makeLathe(
    [
      [0.37, 0.96],
      [0.35, 1.08],
      [0.27, 1.19],
      [0.14, 1.26],
    ],
    18
  );
  addMesh(torso, mantleGeo, robeDarkMat, { scale: [1.08, 1.0, 0.94] });
  addMesh(torso, new THREE.TorusGeometry(0.365, 0.018, 6, 20), goldMat, {
    pos: [0, 0.97, 0],
    rot: [Math.PI * 0.5, 0, 0],
    scale: [1.08, 0.94, 1.0],
  });

  // Runic Leather & Gold Belt + Arcane Gem Buckle
  addMesh(torso, new THREE.CylinderGeometry(0.245, 0.258, 0.1, 18), leatherMat, {
    pos: [0, 0.76, 0],
    scale: [1.06, 1.0, 0.94],
  });
  addMesh(torso, new THREE.TorusGeometry(0.062, 0.018, 6, 10), goldMat, {
    pos: [0, 0.76, 0.235],
    scale: [1.2, 0.95, 0.7],
  });
  addMesh(torso, new THREE.OctahedronGeometry(0.046, 0), gemMat, {
    pos: [0, 0.76, 0.255],
    scale: [0.9, 1.1, 0.65],
  });

  // Sculpted Bearded Face + Glowing Eyes + Tall Tilted Pointed Wizard Hat
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0.02);
  torso.add(head);

  addMesh(head, new THREE.SphereGeometry(0.205, 16, 14), skinMat, {
    pos: [0, 0.18, 0.01],
    scale: [0.96, 1.02, 0.96],
  });
  // Prominent wizard nose
  addMesh(head, new THREE.SphereGeometry(0.042, 8, 8), skinMat, {
    pos: [0, 0.165, 0.205],
    scale: [0.85, 0.85, 1.2],
  });
  // Fierce glowing wizard eyes + bushy sculpted eyebrows
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.SphereGeometry(0.038, 8, 8), eyeGlowMat, {
      pos: [s * 0.072, 0.205, 0.175],
      scale: [1.1, 0.85, 0.7],
    });
    addMesh(head, new THREE.CapsuleGeometry(0.026, 0.085, 4, 6), beardMat, {
      pos: [s * 0.078, 0.255, 0.195],
      rot: [0, 0, Math.PI * 0.5 - s * 0.26],
    });
  }
  // Full sculpted wizard beard & sweeping mustache
  addMesh(head, new THREE.ConeGeometry(0.165, 0.34, 12), beardMat, {
    pos: [0, -0.02, 0.11],
    rot: [Math.PI - 0.16, 0, 0],
    scale: [1.0, 1.0, 0.72],
  });
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.CapsuleGeometry(0.032, 0.09, 6, 8), beardMat, {
      pos: [s * 0.068, 0.11, 0.19],
      rot: [0, 0, Math.PI * 0.5 + s * 0.28],
    });
  }

  // Tall Sculpted Slightly-Tilted Pointed Wizard Hat with Gold Buckle Band!
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.31, -0.01);
  hatGroup.rotation.set(-0.08, 0.04, 0.06);
  head.add(hatGroup);

  // Rolled wide wizard brim
  const hatBrimGeo = makeLathe(
    [
      [0.18, 0.02],
      [0.28, -0.01],
      [0.42, 0.01],
      [0.47, 0.045],
      [0.45, 0.07],
      [0.32, 0.04],
      [0.19, 0.04],
    ],
    24
  );
  addMesh(hatGroup, hatBrimGeo, robeDarkMat);
  // Gold rim stitching on hat brim
  addMesh(hatGroup, new THREE.TorusGeometry(0.45, 0.014, 6, 24), goldMat, {
    pos: [0, 0.055, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Leather hatband + gleaming gold buckle
  addMesh(hatGroup, new THREE.CylinderGeometry(0.205, 0.22, 0.075, 18), leatherMat, {
    pos: [0, 0.068, 0],
  });
  addMesh(hatGroup, new THREE.TorusGeometry(0.052, 0.016, 6, 8), goldMat, {
    pos: [0, 0.072, 0.212],
    scale: [1.15, 0.9, 0.65],
  });
  // Sculpted slightly-drooping curved pointed wizard spire
  const spireLower = addMesh(hatGroup, new THREE.ConeGeometry(0.21, 0.42, 16), robeMat, {
    pos: [0, 0.29, -0.02],
    rot: [-0.14, 0, -0.06],
  });
  // Curved upper spire tip drooping dramatically
  const spireTip = makeTube(
    [
      [0, 0.42, -0.06],
      [-0.04, 0.58, -0.14],
      [-0.12, 0.69, -0.24],
      [-0.19, 0.66, -0.34],
    ],
    0.058,
    12,
    8
  );
  addMesh(hatGroup, spireTip, robeMat);
  addMesh(hatGroup, new THREE.ConeGeometry(0.058, 0.16, 8), robeMat, {
    pos: [-0.21, 0.63, -0.38],
    rot: [-1.85, 0.35, 0.3],
  });
  // Keep spireLower referenced cleanly
  void spireLower;

  // Outstretched Draped Wizard Sleeves + Twin Hovering Blazing Fire-Orbs!
  function makeMageArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.29, 1.08, 0.02);
    torso.add(arm);

    // Wide bell-draped wizard sleeve (LatheGeometry)
    const sleeveGeo = makeLathe(
      [
        [0.085, 0.0],
        [0.095, 0.16],
        [0.13, 0.32],
        [0.165, 0.42],
        [0.12, 0.42],
      ],
      14
    );
    addMesh(arm, sleeveGeo, robeMat, {
      pos: [side * 0.02, -0.04, 0.04],
      rot: [Math.PI * 0.46, side * 0.18, 0],
    });
    // Gold sleeve cuff trim
    addMesh(arm, new THREE.TorusGeometry(0.155, 0.015, 6, 14), goldMat, {
      pos: [side * 0.09, -0.06, 0.44],
      rot: [0.06, side * 0.18, 0],
    });
    // Open casting hand
    addMesh(arm, new THREE.SphereGeometry(0.058, 8, 8), skinMat, {
      pos: [side * 0.1, -0.06, 0.47],
      scale: [1.1, 0.72, 1.15],
    });

    // Hovering Blazing Energy Fire-Orb floating right off his open palm!
    const orbGroup = new THREE.Group();
    orbGroup.position.set(side * 0.13, 0.08, 0.56);
    arm.add(orbGroup);

    addMesh(orbGroup, new THREE.IcosahedronGeometry(0.105, 1), orbCoreMat, { noShadow: true });
    addMesh(orbGroup, new THREE.SphereGeometry(0.155, 12, 10), orbShellMat, { noShadow: true });
    const ring = addMesh(orbGroup, new THREE.TorusGeometry(0.2, 0.015, 6, 18), orbRingMat, {
      rot: [0.9, side * 0.5, 0],
      noShadow: true,
    });
    ring.userData.dynamic = true;
    // Orbiting spark ember
    const spark = addMesh(orbGroup, new THREE.OctahedronGeometry(0.036, 0), orbCoreMat, {
      pos: [0.21, 0.04, 0],
      noShadow: true,
    });
    spark.userData.dynamic = true;

    return { arm, orbGroup, ring, spark };
  }

  const leftMage = makeMageArm(1);
  const rightMage = makeMageArm(-1);

  return finalizeRig(
    root,
    2.56,
    (_u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const rec = ctx.recoil;
      const stride = Math.sin(wp);
      const bounce = Math.abs(Math.cos(wp));

      leftFoot.position.z = stride * 0.14 * mb;
      rightFoot.position.z = -stride * 0.14 * mb;
      bodyPivot.position.y = bounce * 0.038 * mb + Math.sin(animT * 2.1) * 0.01 * (1 - mb);
      torso.rotation.z = Math.sin(wp) * 0.045 * mb;

      // Dramatic double-handed fire-orb casting thrust on eased recoil
      const flare = smoothstep01(rec) * rec;
      leftMage.arm.rotation.x = -0.1 - flare * 0.42 + Math.sin(animT * 3.0) * 0.05;
      rightMage.arm.rotation.x = -0.1 - flare * 0.42 + Math.cos(animT * 3.0) * 0.05;
      leftMage.arm.rotation.y = -flare * 0.28;
      rightMage.arm.rotation.y = flare * 0.28;

      // Orbiting, pulsing blazing energy fire-orbs
      const pulse = 1.0 + Math.sin(animT * 7.5) * 0.1 + flare * 0.55;
      leftMage.orbGroup.scale.setScalar(pulse);
      rightMage.orbGroup.scale.setScalar(pulse);
      leftMage.orbGroup.position.set(
        0.13 - flare * 0.06,
        0.08 + Math.sin(animT * 4.5) * 0.04,
        0.56 + flare * 0.26
      );
      rightMage.orbGroup.position.set(
        -0.13 + flare * 0.06,
        0.08 + Math.cos(animT * 4.5) * 0.04,
        0.56 + flare * 0.26
      );
      leftMage.ring.rotation.x = animT * 3.2;
      leftMage.ring.rotation.y = animT * 2.1;
      rightMage.ring.rotation.x = -animT * 3.2;
      rightMage.ring.rotation.y = -animT * 2.1;

      leftMage.spark.position.set(
        Math.cos(animT * 5.2) * 0.21,
        Math.sin(animT * 5.2) * 0.12,
        Math.sin(animT * 5.2) * 0.18
      );
      rightMage.spark.position.set(
        -Math.cos(animT * 5.2) * 0.21,
        Math.sin(animT * 5.2) * 0.12,
        Math.sin(animT * 5.2) * 0.18
      );

      // Shift orb glow brighter on cast
      TEMP_COLOR.lerpColors(COLOR_FIRE_IDLE, COLOR_FIRE_FLARE, flare);
      ctx.setDynEmissive(orbCoreMat, TEMP_COLOR, 2.1 + flare * 1.9);

      head.rotation.x = -flare * 0.1 + Math.sin(animT * 2.1) * 0.03;
    },
    { baseScale: 1.04 }
  );
}

/* --------------------------------------------------------------------------
   6. CANNON (Cannon Turret) — Realistic 3D Defensive Artillery Bastion
   -------------------------------------------------------------------------- */

function buildCannonRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const stoneMat = makeMat(pal.stone, { roughness: 0.88, metalness: 0.04, flatShading: true });
  const stoneDarkMat = makeMat(pal.stoneDark, { roughness: 0.92, metalness: 0.04, flatShading: true });
  const woodMat = makeMat(pal.wood, { roughness: 0.78, metalness: 0.06 });
  const darkWoodMat = makeMat(pal.darkWood, { roughness: 0.84, metalness: 0.06 });
  const castIronMat = makeMat(pal.darkIron, { roughness: 0.32, metalness: 0.86 });
  const brassMat = makeMat(pal.brass, { roughness: 0.22, metalness: 0.9 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.52, metalness: 0.28 });
  const teamDarkMat = makeMat(pal.teamDark, { roughness: 0.62, metalness: 0.2 });

  // Octagonal Bevel-Edged Stone Masonry Foundation Platform (base at y = 0)
  addMesh(root, new THREE.CylinderGeometry(0.96, 1.06, 0.22, 8), stoneDarkMat, {
    pos: [0, 0.11, 0],
    rot: [0, Math.PI / 8, 0],
  });
  addMesh(root, new THREE.CylinderGeometry(0.88, 0.94, 0.16, 8), stoneMat, {
    pos: [0, 0.28, 0],
    rot: [0, Math.PI / 8, 0],
  });

  // 8 Carved Stone Corner Bollards around octagonal parapet
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    addMesh(root, new THREE.CylinderGeometry(0.085, 0.105, 0.22, 6), stoneMat, {
      pos: [Math.cos(a) * 0.86, 0.38, Math.sin(a) * 0.86],
    });
  }

  // Timber Deck inlaid atop masonry + iron turntable ring
  addMesh(root, new THREE.CylinderGeometry(0.79, 0.8, 0.07, 16), woodMat, {
    pos: [0, 0.37, 0],
  });
  addMesh(root, new THREE.TorusGeometry(0.68, 0.036, 8, 24), castIronMat, {
    pos: [0, 0.41, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Small decorative pile of 3 cast-iron cannonballs on deck
  addMesh(root, new THREE.SphereGeometry(0.095, 10, 8), castIronMat, { pos: [-0.52, 0.49, -0.34] });
  addMesh(root, new THREE.SphereGeometry(0.095, 10, 8), castIronMat, { pos: [-0.36, 0.49, -0.44] });
  addMesh(root, new THREE.SphereGeometry(0.095, 10, 8), castIronMat, { pos: [-0.44, 0.62, -0.39] });

  // Heavy Oak Gun Carriage + Spoked Iron-Rimmed Wheels
  const carriageGroup = new THREE.Group();
  carriageGroup.position.set(0, 0.41, 0);
  root.add(carriageGroup);

  // Twin stepped sculpted oak side cheeks (ExtrudeGeometry)
  const cheekGeo = makeBeveledShape(
    [
      [-0.56, 0.02],
      [0.44, 0.02],
      [0.46, 0.36],
      [0.14, 0.52],
      [-0.12, 0.5],
      [-0.22, 0.36],
      [-0.4, 0.34],
      [-0.56, 0.22],
    ],
    0.095,
    0.016
  );
  for (const s of [-1, 1]) {
    addMesh(carriageGroup, cheekGeo, woodMat, {
      pos: [s * 0.28, 0.06, 0.02],
      rot: [0, -Math.PI * 0.5, 0],
    });
    // Team-colored heraldic cheek armor plate with brass rivets
    addMesh(
      carriageGroup,
      makeBeveledShape(
        [
          [-0.22, 0.1],
          [0.24, 0.1],
          [0.2, 0.32],
          [-0.18, 0.3],
        ],
        0.025,
        0.008
      ),
      teamMat,
      { pos: [s * 0.335, 0.08, 0.04], rot: [0, -Math.PI * 0.5, 0] }
    );
  }
  // Cross-beam transom & heavy iron axle
  addMesh(carriageGroup, new THREE.CylinderGeometry(0.065, 0.065, 0.62, 8), darkWoodMat, {
    pos: [0, 0.16, 0.26],
    rot: [0, 0, Math.PI * 0.5],
  });
  addMesh(carriageGroup, new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8), darkWoodMat, {
    pos: [0, 0.14, -0.34],
    rot: [0, 0, Math.PI * 0.5],
  });
  addMesh(carriageGroup, new THREE.CylinderGeometry(0.045, 0.045, 0.94, 10), castIronMat, {
    pos: [0, 0.26, 0.12],
    rot: [0, 0, Math.PI * 0.5],
  });

  // Two Detailed Spoked Iron-Rimmed Artillery Wheels
  function makeSpokedWheel(side) {
    const wheel = new THREE.Group();
    wheel.position.set(side * 0.42, 0.27, 0.12);
    carriageGroup.add(wheel);
    // Outer iron rim tire
    addMesh(wheel, new THREE.TorusGeometry(0.26, 0.036, 8, 20), castIronMat, {
      rot: [0, Math.PI * 0.5, 0],
    });
    // Inner oak felloe ring
    addMesh(wheel, new THREE.TorusGeometry(0.225, 0.032, 8, 18), darkWoodMat, {
      rot: [0, Math.PI * 0.5, 0],
    });
    // 8 Wooden spokes
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      addMesh(wheel, new THREE.CylinderGeometry(0.018, 0.022, 0.42, 6), woodMat, {
        rot: [a, 0, 0],
      });
    }
    // Turned brass hubcap & axle nut
    addMesh(wheel, new THREE.CylinderGeometry(0.072, 0.082, 0.11, 12), brassMat, {
      rot: [0, 0, Math.PI * 0.5],
    });
    addMesh(wheel, new THREE.SphereGeometry(0.048, 8, 8), castIronMat, {
      pos: [side * 0.06, 0, 0],
    });
    return wheel;
  }
  const leftWheel = makeSpokedWheel(1);
  const rightWheel = makeSpokedWheel(-1);

  // Realistic LatheGeometry Tapered Cast-Iron Cannon Barrel!
  const barrelPivot = new THREE.Group();
  barrelPivot.position.set(0, 0.56, 0.06);
  carriageGroup.add(barrelPivot);

  const barrelProfile = [
    [0.0, -0.66], // Cascabel tip
    [0.08, -0.64], // Cascabel knob
    [0.09, -0.58],
    [0.055, -0.53], // Cascabel neck
    [0.24, -0.49], // Breech face
    [0.275, -0.43], // Breech ring
    [0.255, -0.35],
    [0.245, -0.05], // First reinforce
    [0.22, 0.18], // Second reinforce
    [0.195, 0.55], // Tapered chase
    [0.185, 0.72], // Neck
    [0.245, 0.8], // Flared tulip muzzle swell
    [0.255, 0.86], // Muzzle lip
    [0.225, 0.89],
    [0.155, 0.89], // Inner bore rim
    [0.145, 0.55], // Recessed hollow bore
    [0.0, 0.55],
  ];
  const barrelGeo = makeLathe(barrelProfile, 22);
  addMesh(barrelPivot, barrelGeo, castIronMat, {
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Burnished Brass Reinforcement Bands & Team Heraldic Stripe
  addMesh(barrelPivot, new THREE.TorusGeometry(0.268, 0.026, 8, 22), brassMat, {
    pos: [0, 0, -0.42],
  });
  addMesh(barrelPivot, new THREE.TorusGeometry(0.236, 0.024, 8, 22), brassMat, {
    pos: [0, 0, 0.06],
  });
  addMesh(barrelPivot, new THREE.TorusGeometry(0.246, 0.022, 8, 22), brassMat, {
    pos: [0, 0, 0.82],
  });
  // Team-painted collar band near breech
  addMesh(barrelPivot, new THREE.CylinderGeometry(0.246, 0.256, 0.16, 20), teamMat, {
    pos: [0, 0, -0.22],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Brass sight bead & trunnion pins
  addMesh(barrelPivot, new THREE.ConeGeometry(0.024, 0.075, 6), brassMat, {
    pos: [0, 0.26, 0.82],
  });
  addMesh(barrelPivot, new THREE.CylinderGeometry(0.056, 0.056, 0.72, 10), teamDarkMat, {
    pos: [0, -0.04, 0.0],
    rot: [0, 0, Math.PI * 0.5],
  });

  // Slight heroic upward artillery angle
  barrelPivot.rotation.x = -0.1;

  return finalizeRig(
    root,
    1.82,
    (_u, ctx) => {
      const rec = ctx.recoil;
      const animT = ctx.animT;
      const kick = smoothstep01(rec) * rec;

      // Realistic heavy cannon recoil slide-back + muzzle pitch-up + carriage rock!
      barrelPivot.position.z = 0.06 - kick * 0.34;
      barrelPivot.rotation.x = -0.1 - kick * 0.28 + Math.sin(animT * 1.8) * 0.015;
      carriageGroup.position.z = -kick * 0.1;
      leftWheel.rotation.x = -kick * 0.35;
      rightWheel.rotation.x = -kick * 0.35;
    },
    { baseScale: 1.04 }
  );
}

/* --------------------------------------------------------------------------
   7. INFERNO (Inferno Spire) — Dramatic 3D Gothic Thermal Defense Tower
   Crystal centered cleanly at y = 2.40 to align with vfx3d.js Inferno Beam!
   -------------------------------------------------------------------------- */

function buildInfernoRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const stoneMat = makeMat(pal.stoneDark, { roughness: 0.9, metalness: 0.06, flatShading: true });
  const obsidianMat = makeMat(pal.obsidian, { roughness: 0.42, metalness: 0.45, flatShading: true });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.32, metalness: 0.84 });
  const brassMat = makeMat(pal.brass, { roughness: 0.22, metalness: 0.9 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.46, metalness: 0.34 });
  const lavaMat = makeMat(0xff5500, {
    roughness: 0.25,
    emissive: 0xe63900,
    emissiveIntensity: 1.35,
  });
  const crystalMat = makeMat(0xff8800, {
    roughness: 0.12,
    metalness: 0.15,
    emissive: 0xff5500,
    emissiveIntensity: 1.65,
    flatShading: true,
  });
  const crystalHaloMat = makeMat(0xffaa22, {
    roughness: 0.2,
    emissive: 0xff7700,
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0.38,
  });

  // Stepped Stone & Dark-Obsidian Foundation (base flush at y = 0)
  addMesh(root, new THREE.CylinderGeometry(0.95, 1.08, 0.24, 8), stoneMat, {
    pos: [0, 0.12, 0],
    rot: [0, Math.PI / 8, 0],
  });
  // Glowing lava moat seam peeking between foundation tiers
  addMesh(root, new THREE.TorusGeometry(0.84, 0.048, 6, 16), lavaMat, {
    pos: [0, 0.25, 0],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });
  addMesh(root, new THREE.CylinderGeometry(0.76, 0.88, 0.26, 8), obsidianMat, {
    pos: [0, 0.36, 0],
    rot: [0, Math.PI / 8, 0],
  });

  // Tapered Gothic Obsidian Tower Shaft (LatheGeometry, y = 0.46..1.84)
  const shaftGeo = makeLathe(
    [
      [0.68, 0.44],
      [0.54, 0.64],
      [0.44, 1.15],
      [0.39, 1.64],
      [0.52, 1.84],
      [0.44, 1.9],
    ],
    8
  );
  addMesh(root, shaftGeo, obsidianMat, { rot: [0, Math.PI / 8, 0] });

  // 4 Stepped Gothic Stone Buttresses & 4 Jagged Glowing Molten Lava Cracks!
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const buttressWrap = new THREE.Group();
    buttressWrap.rotation.y = a + Math.PI / 4;
    root.add(buttressWrap);

    const buttGeo = makeBeveledShape(
      [
        [0.42, 0.22],
        [0.86, 0.22],
        [0.72, 0.62],
        [0.58, 1.25],
        [0.46, 1.68],
        [0.36, 1.68],
      ],
      0.16,
      0.02
    );
    addMesh(buttressWrap, buttGeo, ironMat);

    // Jagged molten lava fissure climbing each cardinal face
    const fissureWrap = new THREE.Group();
    fissureWrap.rotation.y = a;
    root.add(fissureWrap);

    const crackGeo = makeTube(
      [
        [0.0, 0.48, 0.56],
        [0.06, 0.78, 0.49],
        [-0.05, 1.08, 0.45],
        [0.04, 1.38, 0.42],
        [0.0, 1.68, 0.4],
      ],
      0.032,
      14,
      6
    );
    addMesh(fissureWrap, crackGeo, lavaMat, { noShadow: true });
  }

  // Team-Colored Heraldic Iron Collar (y = 1.68..1.98)
  addMesh(root, new THREE.CylinderGeometry(0.56, 0.46, 0.26, 8), teamMat, {
    pos: [0, 1.82, 0],
    rot: [0, Math.PI / 8, 0],
  });
  addMesh(root, new THREE.TorusGeometry(0.53, 0.038, 8, 16), ironMat, {
    pos: [0, 1.94, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(root, new THREE.TorusGeometry(0.45, 0.032, 8, 16), brassMat, {
    pos: [0, 1.69, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // 4 Team heraldic shield crests with gold studs on the collar
  const shieldGeo = makeBeveledShape(
    [
      [-0.14, 0.14],
      [0.14, 0.14],
      [0.12, -0.06],
      [0, -0.18],
      [-0.12, -0.06],
    ],
    0.04,
    0.01
  );
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const sw = new THREE.Group();
    sw.rotation.y = a;
    addMesh(sw, shieldGeo, teamMat, { pos: [0, 1.82, 0.54] });
    addMesh(sw, new THREE.OctahedronGeometry(0.042, 0), brassMat, { pos: [0, 1.84, 0.58] });
    root.add(sw);
  }

  // 4 Curved Gothic Iron Cage Prongs cradling the levitating crystal at y = 2.40!
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const prongWrap = new THREE.Group();
    prongWrap.rotation.y = a;
    root.add(prongWrap);

    const prongGeo = makeTube(
      [
        [0, 1.88, 0.48],
        [0, 2.15, 0.64],
        [0, 2.46, 0.56],
        [0, 2.7, 0.32],
      ],
      0.048,
      14,
      8
    );
    addMesh(prongWrap, prongGeo, ironMat);
    // Sharp gilded gothic spike tip
    addMesh(prongWrap, new THREE.ConeGeometry(0.048, 0.18, 6), brassMat, {
      pos: [0, 2.76, 0.25],
      rot: [-0.72, 0, 0],
    });
  }

  // Levitating Molten Core Crystal + 2 Counter-Rotating Gyroscopic Brass Rings at y = 2.40!
  const corePivot = new THREE.Group();
  corePivot.position.set(0, 2.4, 0);
  root.add(corePivot);

  const crystalGroup = new THREE.Group();
  corePivot.add(crystalGroup);
  // Faceted bipyramid molten crystal core
  addMesh(crystalGroup, new THREE.OctahedronGeometry(0.24, 0), crystalMat, {
    scale: [0.85, 1.48, 0.85],
    noShadow: true,
  });
  // Secondary offset inner crystal facets for richer sparkle
  addMesh(crystalGroup, new THREE.OctahedronGeometry(0.18, 0), crystalMat, {
    rot: [0, Math.PI / 4, 0],
    scale: [1.05, 1.12, 1.05],
    noShadow: true,
  });
  // Translucent thermal plasma halo
  const haloMesh = addMesh(crystalGroup, new THREE.SphereGeometry(0.32, 12, 10), crystalHaloMat, {
    noShadow: true,
  });
  haloMesh.userData.dynamic = true;

  // Outer Gyroscopic Brass Ring
  const gyroOuter = new THREE.Group();
  corePivot.add(gyroOuter);
  addMesh(gyroOuter, new THREE.TorusGeometry(0.42, 0.028, 8, 24), brassMat);
  for (let n = 0; n < 4; n++) {
    const a = (n * Math.PI) / 2;
    addMesh(gyroOuter, new THREE.OctahedronGeometry(0.048, 0), brassMat, {
      pos: [Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0],
    });
  }
  gyroOuter.rotation.set(0.55, 0.3, 0);

  // Inner Counter-Rotating Gyroscopic Brass Ring
  const gyroInner = new THREE.Group();
  corePivot.add(gyroInner);
  addMesh(gyroInner, new THREE.TorusGeometry(0.33, 0.022, 8, 22), brassMat);
  for (let n = 0; n < 2; n++) {
    const a = n * Math.PI;
    addMesh(gyroInner, new THREE.SphereGeometry(0.04, 8, 6), lavaMat, {
      pos: [Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0],
      noShadow: true,
    });
  }
  gyroInner.rotation.set(-0.6, 0.8, 0.4);

  let smoothHeat = 0;
  let spinAccum = 0;

  return finalizeRig(
    root,
    2.85,
    (u, ctx) => {
      const effDt = ctx.effDt;
      const animT = ctx.animT;
      const tier = u.beamTier === 2 ? 2 : u.beamTier === 1 ? 1 : 0;
      const targetHeat = tier * 0.5; // 0.0 -> 0.5 -> 1.0
      smoothHeat += (targetHeat - smoothHeat) * Math.min(1, effDt * 6.5);

      // Spin speed accelerates dramatically across beamTier 0 -> 1 -> 2, pauses cleanly when frozen
      const spinRate = 1.4 + smoothHeat * 6.8;
      spinAccum += effDt * spinRate;

      gyroOuter.rotation.x = 0.55 + spinAccum * 0.9;
      gyroOuter.rotation.y = 0.3 + spinAccum * 1.15;
      gyroInner.rotation.x = -0.6 - spinAccum * 1.35;
      gyroInner.rotation.z = 0.4 + spinAccum * 1.05;

      // Crystal levitation, scale ramp & high-tier thermal tremor
      const tremor = smoothHeat > 0.6 ? Math.sin(animT * 42) * 0.02 * smoothHeat : 0;
      corePivot.position.y = 2.4 + Math.sin(animT * 3.2) * 0.055 + tremor;
      const cScale = 1.0 + smoothHeat * 0.36 + Math.sin(animT * (5 + smoothHeat * 12)) * 0.04;
      crystalGroup.scale.setScalar(cScale);
      crystalGroup.rotation.y = spinAccum * 0.85;
      haloMesh.scale.setScalar(1.0 + smoothHeat * 0.35);

      // Shift crystal color: molten orange (0) -> blazing gold (1) -> white-gold (2)
      if (smoothHeat <= 0.5) {
        TEMP_COLOR.lerpColors(COLOR_INFERNO_0, COLOR_INFERNO_1, smoothHeat * 2.0);
      } else {
        TEMP_COLOR.lerpColors(COLOR_INFERNO_1, COLOR_INFERNO_2, (smoothHeat - 0.5) * 2.0);
      }
      ctx.setDynEmissive(crystalMat, TEMP_COLOR, 1.55 + smoothHeat * 2.45);
      ctx.setDynEmissive(crystalHaloMat, TEMP_COLOR, 1.1 + smoothHeat * 1.8);

      // Lava veins pulse brighter with heat
      TEMP_COLOR.lerpColors(COLOR_LAVA_0, COLOR_LAVA_2, smoothHeat);
      ctx.setDynEmissive(lavaMat, TEMP_COLOR, 1.2 + smoothHeat * 1.6 + Math.sin(animT * 4.5) * 0.2);
    },
    { baseScale: 1.0 }
  );
}

/* --------------------------------------------------------------------------
   Public Unit/Building Rig Factory
   -------------------------------------------------------------------------- */

export function buildRangedRig(cardId, team = 'player') {
  let rig;
  switch (cardId) {
    case 'archers':
      rig = buildArchersRig(team);
      break;
    case 'musketeer':
      rig = buildMusketeerRig(team);
      break;
    case 'drake':
      rig = buildDrakeRig(team);
      break;
    case 'minions':
      rig = buildMinionsRig(team);
      break;
    case 'wizard':
      rig = buildWizardRig(team);
      break;
    case 'cannon':
      rig = buildCannonRig(team);
      break;
    case 'inferno':
      rig = buildInfernoRig(team);
      break;
    default:
      rig = buildArchersRig(team);
      break;
  }
  const origFlash = rig.setHitFlash;
  const opt = batchHeroRig(rig.root);
  rig.setHitFlash = (active) => {
    opt.setHitFlash(active);
    if (origFlash) origFlash(active);
  };
  return rig;
}

/* --------------------------------------------------------------------------
   3 Dramatic 3D Spell Diorama Props (for Offscreen 3D Card Portraits!)
   -------------------------------------------------------------------------- */

function buildArrowsSpellProp(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const woodMat = makeMat(pal.wood, { roughness: 0.62, metalness: 0.08 });
  const steelMat = makeMat(pal.steel, { roughness: 0.18, metalness: 0.92 });
  const brassMat = makeMat(pal.gold, { roughness: 0.22, metalness: 0.9 });
  const fletchPrimary = makeMat(pal.teamBright, { roughness: 0.54, metalness: 0.06 });
  const fletchWhite = makeMat(pal.featherWhite, { roughness: 0.58, metalness: 0.04 });
  const streakMat = makeMat(pal.teamAccent, {
    roughness: 0.2,
    emissive: pal.teamBright,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.65,
  });

  // Dramatic sheaf of 7 gleaming 3D war arrows diving diagonally across the frame!
  const sheaf = new THREE.Group();
  sheaf.position.set(0, 0.92, 0);
  sheaf.rotation.set(0.55, 0.35, -0.42);
  root.add(sheaf);

  const offsets = [
    [0.0, 0.0, 0.18, 1.35],
    [-0.19, 0.16, -0.04, 1.24],
    [0.2, 0.14, 0.02, 1.26],
    [-0.22, -0.14, 0.08, 1.22],
    [0.21, -0.16, -0.06, 1.2],
    [0.02, 0.28, -0.12, 1.18],
    [-0.03, -0.27, 0.12, 1.18],
  ];

  for (let i = 0; i < offsets.length; i++) {
    const o = offsets[i];
    const arrow = buildArrowMesh(
      woodMat,
      steelMat,
      brassMat,
      i % 2 === 0 ? fletchPrimary : fletchWhite,
      o[3],
      0.022
    );
    arrow.position.set(o[0], o[1], o[2]);
    // Slight heroic fanning spread
    arrow.rotation.set(o[1] * 0.18, -o[0] * 0.18, i * 0.6);
    sheaf.add(arrow);
  }

  // Dynamic glowing wind-streak arcs sweeping around the arrow volley
  for (let s = 0; s < 3; s++) {
    const a = (s * Math.PI * 2) / 3 + 0.4;
    const r = 0.38;
    const arcGeo = makeTube(
      [
        [Math.cos(a) * r, Math.sin(a) * r, -0.68],
        [Math.cos(a + 0.25) * (r * 0.9), Math.sin(a + 0.25) * (r * 0.9), -0.05],
        [Math.cos(a + 0.45) * (r * 0.8), Math.sin(a + 0.45) * (r * 0.8), 0.52],
      ],
      0.014,
      12,
      6
    );
    addMesh(sheaf, arcGeo, streakMat, { noShadow: true });
  }

  return { root };
}

function buildFireballSpellProp() {
  const root = new THREE.Group();

  const magmaMat = makeMat(0xfff1a8, {
    roughness: 0.15,
    emissive: 0xff7b00,
    emissiveIntensity: 2.3,
  });
  const crustMat = makeMat(0x2a1410, {
    roughness: 0.82,
    metalness: 0.18,
    emissive: 0x991b1b,
    emissiveIntensity: 0.45,
    flatShading: true,
  });
  const flameOuterMat = makeMat(0xff4500, {
    roughness: 0.25,
    emissive: 0xff3300,
    emissiveIntensity: 1.55,
    transparent: true,
    opacity: 0.72,
  });
  const flameTipMat = makeMat(0xffb703, {
    roughness: 0.2,
    emissive: 0xff9e00,
    emissiveIntensity: 1.85,
  });
  const emberMat = makeMat(0xfff3b0, {
    roughness: 0.15,
    emissive: 0xffaa00,
    emissiveIntensity: 2.2,
  });

  const meteor = new THREE.Group();
  meteor.position.set(0, 0.95, 0);
  root.add(meteor);

  // Blazing incandescent molten core
  addMesh(meteor, new THREE.IcosahedronGeometry(0.42, 2), magmaMat, { noShadow: true });

  // Cracked volcanic obsidian crust plates floating slightly over magma fissures
  const plateDirs = [
    [0.8, 0.4, 0.5],
    [-0.7, 0.5, 0.55],
    [0.2, -0.75, 0.65],
    [-0.4, -0.5, 0.78],
    [0.65, -0.25, -0.65],
    [-0.6, 0.3, -0.7],
    [0.05, 0.85, 0.35],
  ];
  for (let i = 0; i < plateDirs.length; i++) {
    const d = plateDirs[i];
    const v = new THREE.Vector3(d[0], d[1], d[2]).normalize().multiplyScalar(0.39);
    addMesh(meteor, new THREE.DodecahedronGeometry(0.17, 0), crustMat, {
      pos: [v.x, v.y, v.z],
      rot: [i * 0.9, i * 1.3, 0],
      scale: [1.15, 0.72, 1.0],
    });
  }

  // Translucent blazing fire corona shell
  addMesh(meteor, new THREE.SphereGeometry(0.51, 16, 14), flameOuterMat, { noShadow: true });

  // Sweeping sculpted 3D flame tongues & swirling vortex ribbons
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    const ribbonGeo = makeTube(
      [
        [Math.cos(a) * 0.36, Math.sin(a) * 0.36 - 0.1, 0.2],
        [Math.cos(a + 0.65) * 0.56, Math.sin(a + 0.65) * 0.48 + 0.15, -0.15],
        [Math.cos(a + 1.35) * 0.42, Math.sin(a + 1.35) * 0.35 + 0.48, -0.42],
        [Math.cos(a + 1.85) * 0.18, 0.78, -0.55],
      ],
      0.068 - (i % 2) * 0.015,
      14,
      7
    );
    addMesh(meteor, ribbonGeo, i % 2 === 0 ? flameOuterMat : flameTipMat, { noShadow: true });
  }

  // 10 Floating incandescent ember shards orbiting dramatically around the fireball
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI * 2) / 10 + 0.2;
    const r = 0.62 + (i % 3) * 0.13;
    const y = -0.35 + (i / 9) * 0.95;
    addMesh(meteor, new THREE.OctahedronGeometry(0.055 + (i % 2) * 0.024, 0), emberMat, {
      pos: [Math.cos(a) * r, y, Math.sin(a) * r * 0.75],
      rot: [i * 0.7, i * 1.1, 0.4],
      noShadow: true,
    });
  }

  return { root };
}

function buildInkStampSpellProp(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const ebonyMat = makeMat(0x161822, { roughness: 0.28, metalness: 0.32 });
  const goldMat = makeMat(pal.gold, { roughness: 0.2, metalness: 0.92 });
  const teamWaxMat = makeMat(pal.isPlayer ? 0x6d28d9 : 0xbe123c, {
    roughness: 0.34,
    metalness: 0.22,
    emissive: pal.isPlayer ? 0x7c3aed : 0xe11d48,
    emissiveIntensity: 0.65,
  });
  const runeGlowMat = makeMat(0xd8b4fe, {
    roughness: 0.15,
    emissive: 0xa855f7,
    emissiveIntensity: 2.0,
  });
  const goldGlowMat = makeMat(0xfef08a, {
    roughness: 0.2,
    metalness: 0.7,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.25,
  });

  // Glowing Violet Arcane Rune Ring & Wax Seal Base at bottom (y = 0.12)
  const runeBase = new THREE.Group();
  runeBase.position.set(0, 0.14, 0);
  root.add(runeBase);

  addMesh(runeBase, new THREE.TorusGeometry(0.76, 0.036, 8, 32), runeGlowMat, {
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });
  addMesh(runeBase, new THREE.TorusGeometry(0.6, 0.022, 6, 24), goldGlowMat, {
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });
  // 8 Glowing violet arcane rune crystal shards hovering around the ring
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    addMesh(runeBase, new THREE.OctahedronGeometry(0.068, 0), i % 2 === 0 ? runeGlowMat : goldGlowMat, {
      pos: [Math.cos(a) * 0.76, 0.06 + (i % 2) * 0.08, Math.sin(a) * 0.76],
      scale: [0.75, 1.45, 0.75],
      noShadow: true,
    });
  }

  // Ornate Gold-and-Ebony Royal Chang Wax Seal Stamp (poised heroically tilted toward camera!)
  const stamp = new THREE.Group();
  stamp.position.set(0, 0.88, 0.05);
  stamp.rotation.set(0.32, -0.22, -0.18);
  root.add(stamp);

  // Heavy Flared Burnished-Gold Royal Stamp Plinth (LatheGeometry)
  const plinthGeo = makeLathe(
    [
      [0.0, -0.44],
      [0.48, -0.44],
      [0.52, -0.39],
      [0.49, -0.31],
      [0.36, -0.24],
      [0.24, -0.14],
      [0.18, -0.02],
    ],
    24
  );
  addMesh(stamp, plinthGeo, goldMat);

  // Royal Violet/Crimson Wax Seal Pad underneath base with raised gold 'C' crest!
  addMesh(stamp, new THREE.CylinderGeometry(0.45, 0.46, 0.07, 24), teamWaxMat, {
    pos: [0, -0.47, 0],
  });
  // Ornate beveled collar ring & 8 gold studs around stamp base
  addMesh(stamp, new THREE.TorusGeometry(0.51, 0.032, 8, 24), goldMat, {
    pos: [0, -0.36, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Raised gleaming golden 'C' Royal Chang Emblem on front face of stamp base!
  addMesh(stamp, new THREE.TorusGeometry(0.115, 0.028, 8, 18, Math.PI * 1.45), goldGlowMat, {
    pos: [0, -0.32, 0.46],
    rot: [0.15, 0, Math.PI * 0.28],
    noShadow: true,
  });

  // Sculpted Turned Ebony Ergonomic Stamp Handle (LatheGeometry)
  const handleGeo = makeLathe(
    [
      [0.17, -0.03],
      [0.12, 0.08],
      [0.135, 0.24],
      [0.22, 0.44],
      [0.23, 0.56],
      [0.17, 0.67],
      [0.08, 0.72],
      [0.0, 0.73],
    ],
    20
  );
  addMesh(stamp, handleGeo, ebonyMat);

  // Burnished Gold Handle Neck Collar & Multi-Spike Royal Chang Crown Finial!
  addMesh(stamp, new THREE.TorusGeometry(0.145, 0.028, 8, 16), goldMat, {
    pos: [0, 0.02, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(stamp, new THREE.TorusGeometry(0.165, 0.024, 8, 16), goldMat, {
    pos: [0, 0.67, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // 5-Spike Golden Crown Finial atop handle
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    addMesh(stamp, new THREE.ConeGeometry(0.048, 0.19, 6), goldMat, {
      pos: [Math.cos(a) * 0.14, 0.77, Math.sin(a) * 0.14],
      rot: [Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24],
    });
  }
  addMesh(stamp, new THREE.OctahedronGeometry(0.085, 0), runeGlowMat, {
    pos: [0, 0.79, 0],
    noShadow: true,
  });

  return { root };
}

export function buildSpellProp(cardId, team = 'player') {
  switch (cardId) {
    case 'arrows':
      return buildArrowsSpellProp(team);
    case 'fireball':
      return buildFireballSpellProp();
    case 'ink_stamp':
      return buildInkStampSpellProp(team);
    default:
      return buildFireballSpellProp();
  }
}
