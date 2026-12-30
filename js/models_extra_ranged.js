/* ==========================================================================
   Chang Royale — Extra 3D Ranged, Flying, Spirit, Building & Spell Models
   15 Sculpted Animated Rigs + 7 Studio 3D Spell Diorama Props
   Coordinate contract: +Y UP (base/feet at y = 0), +Z FORWARD
   ========================================================================== */

import * as _THREE from '../vendor/three.module.min.js';
import { batchHeroRig, wrapLowPolyTHREE } from './optimize3d.js';
const THREE = wrapLowPolyTHREE(_THREE);

export const EXTRA_RANGED_IDS = [
  'ice_wizard',
  'electro_wizard',
  'witch',
  'magic_archer',
  'sparky',
  'ice_spirit',
  'fire_spirits',
  'balloon',
  'lava_hound',
  'lava_pup',
  'mega_minion',
  'tesla',
  'mortar',
  'xbow',
  'tombstone',
];

export const EXTRA_SPELL_IDS = [
  'goblin_barrel',
  'the_log',
  'zap',
  'freeze',
  'poison',
  'rage',
  'rocket',
];

// Reusable color constants (zero per-frame allocations)
const COLOR_FLASH = new THREE.Color(0xffffff);
const COLOR_ICE_IDLE = new THREE.Color(0x38bdf8);
const COLOR_ICE_FLARE = new THREE.Color(0xe0f2fe);
const COLOR_ELEC_IDLE = new THREE.Color(0x22d3ee);
const COLOR_ELEC_FLARE = new THREE.Color(0xffffff);
const COLOR_ARCANE_IDLE = new THREE.Color(0xa855f7);
const COLOR_ARCANE_FLARE = new THREE.Color(0xf5d0fe);
const COLOR_BOW_IDLE = new THREE.Color(0x06b6d4);
const COLOR_BOW_FLARE = new THREE.Color(0xcffafe);
const COLOR_SPARKY_OFF = new THREE.Color(0x164e63);
const COLOR_SPARKY_ON = new THREE.Color(0x38bdf8);
const COLOR_SPARKY_MAX = new THREE.Color(0xe0f7ff);
const COLOR_FIRE_LOW = new THREE.Color(0xea580c);
const COLOR_FIRE_HIGH = new THREE.Color(0xfff099);
const COLOR_LAVA_LOW = new THREE.Color(0xdc2626);
const COLOR_LAVA_HIGH = new THREE.Color(0xffcc00);
const COLOR_MIST_IDLE = new THREE.Color(0x14b8a6);
const COLOR_MIST_SURGE = new THREE.Color(0x99f6e4);
const TEMP_COLOR = new THREE.Color();

/* --------------------------------------------------------------------------
   Palette, Material & Geometry Helpers
   -------------------------------------------------------------------------- */

function createPalette(team) {
  const isPlayer = team !== 'enemy';
  return {
    isPlayer,
    teamMain: isPlayer ? 0x1d4ed8 : 0xdc2626,
    teamBright: isPlayer ? 0x2563eb : 0xef4444,
    teamDark: isPlayer ? 0x172554 : 0x7f1d1d,
    teamAccent: isPlayer ? 0x60a5fa : 0xfca5a5,
    skin: 0xf0c29e,
    frostSkin: 0xdbeafe,
    paleSkin: 0xe5d8e8,
    goblinGreen: 0x4d9e36,
    goblinDark: 0x2f6b21,
    steel: 0xb8c4d0,
    bluedSteel: 0x394859,
    darkIron: 0x2a303a,
    obsidian: 0x1a1921,
    basalt: 0x2c2529,
    gold: 0xe5b339,
    brass: 0xc99438,
    copper: 0xc86b3c,
    wood: 0x7a4b2a,
    darkWood: 0x4b2d18,
    wicker: 0xb8864b,
    leather: 0x5c361e,
    darkLeather: 0x331e12,
    stone: 0x7d828a,
    stoneDark: 0x555b64,
    moss: 0x4d7c47,
    ivory: 0xf2ebd9,
    white: 0xf8fafc,
    emerald: isPlayer ? 0x059669 : 0x991b1b,
    emeraldDark: isPlayer ? 0x064e3b : 0x5c1414,
    purpleDark: 0x2e1065,
    purpleMid: 0x5b21b6,
    iceBlue: 0x7dd3fc,
    iceDeep: 0x0284c7,
    cyanBright: 0x22d3ee,
    rageMagenta: 0xd946ef,
    poisonGreen: 0x22c55e,
    rocketRed: isPlayer ? 0xdc2626 : 0xb91c1c,
  };
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.62,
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
  m.castShadow = !(opts && opts.noShadow);
  m.receiveShadow = !(opts && opts.noShadow);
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
    if (opts.dynamic) {
      m.userData.dynamic = true;
    }
  }
  parent.add(m);
  return m;
}

function makeLathe(pts, segments = 12) {
  const v2 = [];
  for (let i = 0; i < pts.length; i++) {
    v2.push(new THREE.Vector2(pts[i][0], pts[i][1]));
  }
  return new THREE.LatheGeometry(v2, segments);
}

function makeTube(pts, radius, tubularSegments = 14, radialSegments = 7, closed = false) {
  const v3 = [];
  for (let i = 0; i < pts.length; i++) {
    v3.push(new THREE.Vector3(pts[i][0], pts[i][1], pts[i][2]));
  }
  const curve = new THREE.CatmullRomCurve3(v3, closed);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
}

function makeBeveledShape(pts, depth = 0.04, bevel = 0.01) {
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
    bevelSegments: 1,
    curveSegments: 5,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/**
 * Wraps a rig with an internal scaleRoot (immune to external root.scale resets),
 * zero-allocation setHitFlash + setDynEmissive sync, and silky animation blending
 * (moveBlend, frozenTimer pause, eased recoil/wingPhase/wheelRot, elastic spawnSquash).
 */
function finalizeRig(root, headHeight, animateFn, opts = {}) {
  const baseScale = opts.baseScale || 1.0;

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

  let initialized = false;
  let localT = 0;
  let animSpeed = 1;
  let smoothWalk = 0;
  let lastRawWalk = 0;
  let smoothMove = 0;
  let smoothWing = 0;
  let lastRawWing = 0;
  let smoothWheel = 0;
  let lastRawWheel = 0;
  let smoothRec = 0;
  let curSquash = 0;

  const ctx = {
    dt: 0.016,
    effDt: 0.016,
    animT: 0,
    walkPhase: 0,
    moveBlend: 0,
    wingPhase: 0,
    wheelRot: 0,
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
    const hasWheel = Number.isFinite(state.wheelRot);
    const rawWheel = hasWheel ? state.wheelRot : rawWalk * 1.4;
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
      smoothWheel = rawWheel;
      lastRawWheel = rawWheel;
      smoothMove = hasMoveBlend ? clamp01(state.moveBlend) : rawWalk !== 0 ? 0.35 : 0;
      smoothRec = rawRec;
      curSquash = rawSquash;
    } else {
      animSpeed += (targetSpeed - animSpeed) * Math.min(1, safeDt * 14);
      if (animSpeed < 0.002 && isFrozen) animSpeed = 0;

      const effDt = safeDt * animSpeed;
      localT += effDt;

      const dWalk = rawWalk - lastRawWalk;
      lastRawWalk = rawWalk;
      if (Math.abs(dWalk) > 2.5) {
        smoothWalk = rawWalk;
      } else {
        smoothWalk += dWalk * animSpeed;
      }

      const targetMove = hasMoveBlend
        ? clamp01(state.moveBlend)
        : Math.abs(dWalk) > 0.0005 && Math.abs(dWalk) < 2.5
          ? 1
          : 0;
      smoothMove += (targetMove - smoothMove) * Math.min(1, safeDt * (targetMove > smoothMove ? 12 : 9) * (0.2 + 0.8 * animSpeed));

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

      const dWheel = rawWheel - lastRawWheel;
      lastRawWheel = rawWheel;
      if (Math.abs(dWheel) > 3.5) {
        smoothWheel = rawWheel;
      } else {
        smoothWheel += dWheel * animSpeed;
      }

      if (animSpeed > 0.01) {
        const recRate = rawRec > smoothRec ? 28 : 14;
        smoothRec += (rawRec - smoothRec) * Math.min(1, effDt * recRate);
      }

      const sqRate = rawSquash > curSquash ? 28 : 16;
      curSquash += (rawSquash - curSquash) * Math.min(1, safeDt * sqRate);
    }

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
    ctx.wheelRot = smoothWheel;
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

/* ==========================================================================
   1. ICE WIZARD (~1.95u)
   Frost-blue collared royal coat, spiky glowing ice-blue hair & mustache,
   crystalline glowing frost orbs floating around both outstretched hands!
   ========================================================================== */

function buildIceWizardRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const coatMat = makeMat(pal.isPlayer ? 0x1d6fb8 : 0xb8324a, { roughness: 0.62, metalness: 0.1 });
  const coatFrostMat = makeMat(pal.isPlayer ? 0x0c4a6e : 0x6b1d30, { roughness: 0.72, metalness: 0.08 });
  const furMat = makeMat(0xe2f3ff, { roughness: 0.82, metalness: 0.04 });
  const silverMat = makeMat(pal.steel, { roughness: 0.22, metalness: 0.88 });
  const leatherMat = makeMat(pal.darkLeather, { roughness: 0.78, metalness: 0.1 });
  const skinMat = makeMat(pal.frostSkin, { roughness: 0.65, metalness: 0.04 });
  const iceHairMat = makeMat(0x7dd3fc, {
    roughness: 0.22,
    metalness: 0.18,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.75,
    flatShading: true,
  });
  const eyeGlowMat = makeMat(0xe0f2fe, {
    roughness: 0.12,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.75,
  });
  const orbCoreMat = makeMat(0xe0f2fe, {
    roughness: 0.1,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.0,
    flatShading: true,
  });
  const orbHaloMat = makeMat(0x38bdf8, {
    roughness: 0.18,
    emissive: 0x0284c7,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: 0.52,
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  function makeBoot(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.15, 0.58, 0);
    addMesh(leg, new THREE.CapsuleGeometry(0.078, 0.22, 4, 8), coatFrostMat, { pos: [0, -0.14, 0] });
    addMesh(leg, new THREE.CylinderGeometry(0.084, 0.07, 0.3, 8), leatherMat, { pos: [0, -0.39, 0.01] });
    addMesh(leg, new THREE.TorusGeometry(0.082, 0.025, 6, 10), furMat, {
      pos: [0, -0.25, 0.01],
      rot: [Math.PI * 0.5, 0, 0],
    });
    addMesh(leg, new THREE.CapsuleGeometry(0.062, 0.12, 4, 8), leatherMat, {
      pos: [0, -0.52, 0.055],
      rot: [Math.PI * 0.5, 0, 0],
      scale: [1.05, 1.0, 0.85],
    });
    bodyPivot.add(leg);
    return leg;
  }
  const leftLeg = makeBoot(1);
  const rightLeg = makeBoot(-1);

  const torso = new THREE.Group();
  torso.position.set(0, 0.56, 0);
  bodyPivot.add(torso);

  // Flared royal frost-blue coat
  const coatGeo = makeLathe(
    [
      [0.33, -0.24],
      [0.29, -0.05],
      [0.2, 0.14],
      [0.24, 0.38],
      [0.27, 0.56],
      [0.16, 0.66],
      [0.1, 0.7],
    ],
    12
  );
  addMesh(torso, coatGeo, coatMat, { scale: [1.06, 1.0, 0.88] });

  // Fur trim at coat hem & front royal lapel
  addMesh(torso, new THREE.TorusGeometry(0.325, 0.032, 6, 12), furMat, {
    pos: [0, -0.22, 0],
    rot: [Math.PI * 0.5, 0, 0],
    scale: [1.06, 0.88, 1.0],
  });
  // Dramatic high upturned royal frost collar framing neck
  const collarGeo = makeLathe(
    [
      [0.16, 0.6],
      [0.24, 0.72],
      [0.3, 0.86],
      [0.26, 0.89],
      [0.2, 0.75],
    ],
    10
  );
  addMesh(torso, collarGeo, coatFrostMat, { pos: [0, 0, -0.05], scale: [1.08, 1.0, 0.9] });
  addMesh(torso, new THREE.TorusGeometry(0.28, 0.03, 6, 12), furMat, {
    pos: [0, 0.86, -0.05],
    rot: [Math.PI * 0.5 - 0.15, 0, 0],
  });

  // Silver belt & ice-crystal buckle
  addMesh(torso, new THREE.CylinderGeometry(0.215, 0.225, 0.09, 10), leatherMat, {
    pos: [0, 0.14, 0],
    scale: [1.06, 1.0, 0.88],
  });
  addMesh(torso, new THREE.OctahedronGeometry(0.062, 0), orbCoreMat, {
    pos: [0, 0.14, 0.21],
    scale: [0.95, 1.25, 0.6],
    noShadow: true,
  });

  // Sculpted head + spiky glowing ice-blue hair & sweeping mustache
  const head = new THREE.Group();
  head.position.set(0, 0.72, 0.02);
  torso.add(head);

  addMesh(head, new THREE.SphereGeometry(0.21, 10, 8), skinMat, {
    pos: [0, 0.2, 0.01],
    scale: [0.98, 1.04, 0.96],
  });
  addMesh(head, new THREE.ConeGeometry(0.032, 0.075, 6), skinMat, {
    pos: [0, 0.18, 0.215],
    rot: [Math.PI * 0.45, 0, 0],
  });
  for (const s of [-1, 1]) {
    // Glowing frost eyes
    addMesh(head, new THREE.SphereGeometry(0.04, 8, 6), eyeGlowMat, {
      pos: [s * 0.076, 0.22, 0.18],
      scale: [1.1, 0.85, 0.65],
      noShadow: true,
    });
    // Spiky icy brows
    addMesh(head, new THREE.ConeGeometry(0.028, 0.12, 5), iceHairMat, {
      pos: [s * 0.09, 0.275, 0.195],
      rot: [0.1, 0, -s * 1.15],
      noShadow: true,
    });
    // Iconic wild swept-up glowing ice-blue handlebar mustache!
    const stache = makeTube(
      [
        [0, 0.13, 0.21],
        [s * 0.1, 0.11, 0.22],
        [s * 0.21, 0.14, 0.19],
        [s * 0.27, 0.21, 0.15],
      ],
      0.032,
      10,
      6
    );
    addMesh(head, stache, iceHairMat, { noShadow: true });
  }
  // Sharp pointed frost goatee
  addMesh(head, new THREE.ConeGeometry(0.055, 0.16, 6), iceHairMat, {
    pos: [0, 0.03, 0.17],
    rot: [Math.PI - 0.18, 0, 0],
    noShadow: true,
  });

  // Wild spiky glacier-crystal hair crown!
  const hairSpikes = [
    [0.0, 0.46, 0.02, -0.1, 0, 0.0, 0.09, 0.34],
    [0.14, 0.42, 0.03, -0.05, 0, -0.45, 0.08, 0.3],
    [-0.14, 0.42, 0.03, -0.05, 0, 0.45, 0.08, 0.3],
    [0.21, 0.33, -0.04, -0.25, 0, -0.88, 0.072, 0.26],
    [-0.21, 0.33, -0.04, -0.25, 0, 0.88, 0.072, 0.26],
    [0.0, 0.38, -0.14, -0.68, 0, 0.0, 0.09, 0.32],
    [0.12, 0.34, -0.14, -0.62, 0, -0.38, 0.075, 0.26],
    [-0.12, 0.34, -0.14, -0.62, 0, 0.38, 0.075, 0.26],
  ];
  for (let i = 0; i < hairSpikes.length; i++) {
    const sp = hairSpikes[i];
    addMesh(head, new THREE.ConeGeometry(sp[6], sp[7], 5), iceHairMat, {
      pos: [sp[0], sp[1], sp[2]],
      rot: [sp[3], sp[4], sp[5]],
      noShadow: true,
    });
  }

  // Outstretched casting arms + hovering crystalline frost orbs
  function makeFrostArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.27, 0.54, 0.04);
    torso.add(arm);

    addMesh(arm, new THREE.SphereGeometry(0.085, 8, 6), furMat);
    addMesh(arm, new THREE.CapsuleGeometry(0.062, 0.36, 4, 8), coatMat, {
      pos: [side * 0.05, -0.04, 0.22],
      rot: [Math.PI * 0.48, side * 0.14, 0],
    });
    addMesh(arm, new THREE.TorusGeometry(0.068, 0.022, 6, 10), silverMat, {
      pos: [side * 0.09, -0.05, 0.38],
      rot: [0.06, side * 0.14, 0],
    });
    addMesh(arm, new THREE.SphereGeometry(0.055, 8, 6), skinMat, {
      pos: [side * 0.11, -0.05, 0.46],
    });

    // Floating crystalline frost orb + orbiting crystal shards
    const orbGroup = new THREE.Group();
    orbGroup.position.set(side * 0.13, 0.08, 0.58);
    arm.add(orbGroup);

    addMesh(orbGroup, new THREE.OctahedronGeometry(0.11, 0), orbCoreMat, {
      scale: [0.9, 1.35, 0.9],
      noShadow: true,
    });
    addMesh(orbGroup, new THREE.IcosahedronGeometry(0.16, 0), orbHaloMat, { noShadow: true });

    const shardOrbit = new THREE.Group();
    orbGroup.add(shardOrbit);
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3;
      addMesh(shardOrbit, new THREE.OctahedronGeometry(0.042, 0), orbCoreMat, {
        pos: [Math.cos(a) * 0.22, Math.sin(a) * 0.06, Math.sin(a) * 0.22],
        scale: [0.65, 1.5, 0.65],
        noShadow: true,
      });
    }

    return { arm, orbGroup, shardOrbit };
  }
  const leftCast = makeFrostArm(1);
  const rightCast = makeFrostArm(-1);

  return finalizeRig(
    root,
    1.95,
    (_u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const flare = smoothstep01(ctx.recoil) * ctx.recoil;
      const stride = Math.sin(wp);
      const bounce = Math.abs(Math.cos(wp));

      leftLeg.rotation.x = stride * 0.52 * mb - 0.06 * (1 - mb);
      rightLeg.rotation.x = -stride * 0.52 * mb + 0.06 * (1 - mb);
      bodyPivot.position.y = bounce * 0.04 * mb + Math.sin(animT * 2.4) * 0.012 * (1 - mb);
      torso.rotation.z = Math.sin(wp) * 0.04 * mb;

      leftCast.arm.rotation.x = -0.12 - flare * 0.45 + Math.sin(animT * 2.8) * 0.05;
      rightCast.arm.rotation.x = -0.12 - flare * 0.45 + Math.cos(animT * 2.8) * 0.05;
      leftCast.arm.rotation.y = -flare * 0.25;
      rightCast.arm.rotation.y = flare * 0.25;

      const orbScale = 1.0 + Math.sin(animT * 6.0) * 0.09 + flare * 0.48;
      leftCast.orbGroup.scale.setScalar(orbScale);
      rightCast.orbGroup.scale.setScalar(orbScale);
      leftCast.orbGroup.position.set(0.13 - flare * 0.05, 0.08 + Math.sin(animT * 4.2) * 0.04, 0.58 + flare * 0.25);
      rightCast.orbGroup.position.set(-0.13 + flare * 0.05, 0.08 + Math.cos(animT * 4.2) * 0.04, 0.58 + flare * 0.25);
      leftCast.shardOrbit.rotation.y = animT * 3.4;
      leftCast.shardOrbit.rotation.z = animT * 1.4;
      rightCast.shardOrbit.rotation.y = -animT * 3.4;
      rightCast.shardOrbit.rotation.z = -animT * 1.4;

      TEMP_COLOR.lerpColors(COLOR_ICE_IDLE, COLOR_ICE_FLARE, flare);
      ctx.setDynEmissive(orbCoreMat, TEMP_COLOR, 1.9 + flare * 1.8);
      head.rotation.x = -flare * 0.09 + Math.sin(animT * 2.0) * 0.025;
    },
    { baseScale: 1.02 }
  );
}

/* ==========================================================================
   2. ELECTRO WIZARD (~1.98u)
   Wild twin-spiked electric hair, dark-blue lightning coat, both hands raised
   crackling with glowing cyan-white electric spark spheres!
   ========================================================================== */

function buildElectroWizardRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const coatMat = makeMat(pal.isPlayer ? 0x1e3a8a : 0x991b1b, { roughness: 0.58, metalness: 0.12 });
  const coatDarkMat = makeMat(0x0f172a, { roughness: 0.7, metalness: 0.16 });
  const goldMat = makeMat(pal.gold, { roughness: 0.22, metalness: 0.88 });
  const leatherMat = makeMat(pal.darkLeather, { roughness: 0.76, metalness: 0.12 });
  const skinMat = makeMat(pal.skin, { roughness: 0.66, metalness: 0.04 });
  const hairMat = makeMat(0x2d1b14, { roughness: 0.55, metalness: 0.08, flatShading: true });
  const sparkCoreMat = makeMat(0xffffff, {
    roughness: 0.1,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.3,
  });
  const sparkArcMat = makeMat(0x67e8f9, {
    roughness: 0.15,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.8,
  });
  const sparkHaloMat = makeMat(0x22d3ee, {
    roughness: 0.2,
    emissive: 0x0891b2,
    emissiveIntensity: 1.3,
    transparent: true,
    opacity: 0.45,
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  function makeLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.15, 0.58, 0);
    addMesh(leg, new THREE.CapsuleGeometry(0.078, 0.22, 4, 8), coatDarkMat, { pos: [0, -0.14, 0] });
    addMesh(leg, new THREE.CylinderGeometry(0.082, 0.068, 0.3, 8), leatherMat, { pos: [0, -0.39, 0.01] });
    addMesh(leg, new THREE.TorusGeometry(0.084, 0.02, 6, 10), goldMat, {
      pos: [0, -0.25, 0.01],
      rot: [Math.PI * 0.5, 0, 0],
    });
    addMesh(leg, new THREE.CapsuleGeometry(0.062, 0.12, 4, 8), leatherMat, {
      pos: [0, -0.52, 0.055],
      rot: [Math.PI * 0.5, 0, 0],
      scale: [1.05, 1.0, 0.85],
    });
    bodyPivot.add(leg);
    return leg;
  }
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);

  const torso = new THREE.Group();
  torso.position.set(0, 0.56, 0);
  bodyPivot.add(torso);

  const tunicGeo = makeLathe(
    [
      [0.3, -0.22],
      [0.25, -0.02],
      [0.19, 0.15],
      [0.23, 0.38],
      [0.26, 0.55],
      [0.15, 0.65],
      [0.1, 0.68],
    ],
    12
  );
  addMesh(torso, tunicGeo, coatMat, { scale: [1.06, 1.0, 0.86] });

  // Gold lightning-bolt chest emblem + copper insulated shoulder pads
  const boltGeo = makeBeveledShape(
    [
      [0.04, 0.16],
      [-0.06, 0.01],
      [0.01, 0.01],
      [-0.05, -0.15],
      [0.07, 0.02],
      [0.0, 0.02],
    ],
    0.03,
    0.008
  );
  addMesh(torso, boltGeo, goldMat, { pos: [0, 0.38, 0.22] });
  addMesh(torso, new THREE.CylinderGeometry(0.21, 0.22, 0.088, 10), leatherMat, {
    pos: [0, 0.15, 0],
    scale: [1.06, 1.0, 0.88],
  });
  addMesh(torso, new THREE.TorusGeometry(0.052, 0.016, 6, 8), goldMat, { pos: [0, 0.15, 0.195] });

  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.SphereGeometry(0.095, 8, 6), coatDarkMat, {
      pos: [s * 0.27, 0.54, 0],
      scale: [1.1, 0.72, 1.0],
    });
    addMesh(torso, new THREE.TorusGeometry(0.082, 0.018, 6, 10), goldMat, {
      pos: [s * 0.27, 0.54, 0],
      rot: [Math.PI * 0.5, s * 0.35, 0],
    });
  }

  // Sculpted energetic head + wild twin-spiked electric hair!
  const head = new THREE.Group();
  head.position.set(0, 0.7, 0.02);
  torso.add(head);

  addMesh(head, new THREE.SphereGeometry(0.21, 10, 8), skinMat, {
    pos: [0, 0.2, 0.01],
    scale: [0.96, 1.04, 0.96],
  });
  addMesh(head, new THREE.SphereGeometry(0.04, 8, 6), skinMat, {
    pos: [0, 0.185, 0.21],
    scale: [0.85, 0.85, 1.15],
  });
  // Glowing cyan electric eyes + wild thick eyebrows + goatee
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.SphereGeometry(0.042, 8, 6), sparkCoreMat, {
      pos: [s * 0.075, 0.22, 0.178],
      scale: [1.15, 0.85, 0.65],
      noShadow: true,
    });
    addMesh(head, new THREE.CapsuleGeometry(0.024, 0.08, 4, 6), hairMat, {
      pos: [s * 0.082, 0.275, 0.195],
      rot: [0, 0, Math.PI * 0.5 - s * 0.3],
    });
    addMesh(head, new THREE.CapsuleGeometry(0.028, 0.085, 4, 6), hairMat, {
      pos: [s * 0.068, 0.125, 0.19],
      rot: [0, 0, Math.PI * 0.5 + s * 0.22],
    });
    // Iconic wild twin-spiked electric hair flaring outward like twin lightning wings!
    addMesh(head, new THREE.ConeGeometry(0.115, 0.42, 6), hairMat, {
      pos: [s * 0.27, 0.32, -0.02],
      rot: [-0.15, 0, -s * 1.08],
    });
    addMesh(head, new THREE.ConeGeometry(0.088, 0.34, 6), hairMat, {
      pos: [s * 0.22, 0.44, -0.04],
      rot: [-0.22, 0, -s * 0.68],
    });
    addMesh(head, new THREE.ConeGeometry(0.072, 0.26, 6), hairMat, {
      pos: [s * 0.28, 0.2, -0.05],
      rot: [-0.18, 0, -s * 1.42],
    });
    // Static spark crackle tip on hair horn
    addMesh(head, new THREE.OctahedronGeometry(0.04, 0), sparkArcMat, {
      pos: [s * 0.44, 0.42, -0.06],
      noShadow: true,
    });
  }
  addMesh(head, new THREE.ConeGeometry(0.07, 0.17, 6), hairMat, {
    pos: [0, 0.04, 0.16],
    rot: [Math.PI - 0.18, 0, 0],
  });
  addMesh(head, new THREE.SphereGeometry(0.195, 8, 6), hairMat, {
    pos: [0, 0.26, -0.06],
    scale: [1.05, 0.88, 0.9],
  });

  // Both hands raised crackling with glowing cyan-white electric spark spheres!
  function makeZapArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.29, 0.54, 0.04);
    torso.add(arm);

    addMesh(arm, new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), coatMat, {
      pos: [side * 0.1, 0.06, 0.22],
      rot: [Math.PI * 0.36, side * 0.28, -side * 0.22],
    });
    addMesh(arm, new THREE.TorusGeometry(0.065, 0.02, 6, 8), goldMat, {
      pos: [side * 0.18, 0.12, 0.38],
      rot: [0.3, side * 0.28, 0],
    });
    addMesh(arm, new THREE.SphereGeometry(0.056, 8, 6), skinMat, {
      pos: [side * 0.21, 0.15, 0.46],
    });

    const sparkGroup = new THREE.Group();
    sparkGroup.position.set(side * 0.24, 0.23, 0.56);
    arm.add(sparkGroup);

    addMesh(sparkGroup, new THREE.IcosahedronGeometry(0.1, 0), sparkCoreMat, { noShadow: true });
    addMesh(sparkGroup, new THREE.SphereGeometry(0.165, 8, 6), sparkHaloMat, { noShadow: true });
    const arcRing1 = addMesh(sparkGroup, new THREE.TorusGeometry(0.21, 0.016, 5, 10), sparkArcMat, {
      rot: [0.8, side * 0.6, 0],
      noShadow: true,
      dynamic: true,
    });
    const arcRing2 = addMesh(sparkGroup, new THREE.TorusGeometry(0.18, 0.014, 5, 10), sparkCoreMat, {
      rot: [-0.9, -side * 0.5, 0.7],
      noShadow: true,
      dynamic: true,
    });
    const zig = addMesh(
      sparkGroup,
      makeTube(
        [
          [-0.18, 0.08, 0],
          [-0.04, -0.06, 0.12],
          [0.06, 0.08, -0.08],
          [0.18, -0.06, 0.05],
        ],
        0.016,
        8,
        5
      ),
      sparkCoreMat,
      { noShadow: true, dynamic: true }
    );

    return { arm, sparkGroup, arcRing1, arcRing2, zig };
  }
  const leftZap = makeZapArm(1);
  const rightZap = makeZapArm(-1);

  return finalizeRig(
    root,
    1.98,
    (_u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const flare = smoothstep01(ctx.recoil) * ctx.recoil;
      const stride = Math.sin(wp);
      const bounce = Math.abs(Math.cos(wp));

      leftLeg.rotation.x = stride * 0.56 * mb - 0.07 * (1 - mb);
      rightLeg.rotation.x = -stride * 0.56 * mb + 0.07 * (1 - mb);
      bodyPivot.position.y = bounce * 0.042 * mb + Math.sin(animT * 3.0) * 0.014 * (1 - mb);
      torso.rotation.y = Math.cos(wp) * 0.07 * mb;

      // Double-hand zap thrust!
      leftZap.arm.rotation.x = -0.08 - flare * 0.48 + Math.sin(animT * 4.5) * 0.05;
      rightZap.arm.rotation.x = -0.08 - flare * 0.48 + Math.cos(animT * 4.5) * 0.05;
      leftZap.arm.rotation.y = -flare * 0.28;
      rightZap.arm.rotation.y = flare * 0.28;

      const sPulse = 1.0 + Math.sin(animT * 14.0) * 0.12 + flare * 0.65;
      leftZap.sparkGroup.scale.setScalar(sPulse);
      rightZap.sparkGroup.scale.setScalar(sPulse);

      leftZap.arcRing1.rotation.x = animT * 6.5;
      leftZap.arcRing1.rotation.y = animT * 4.8;
      leftZap.arcRing2.rotation.z = -animT * 7.2;
      leftZap.zig.rotation.y = animT * 12.0;

      rightZap.arcRing1.rotation.x = -animT * 6.5;
      rightZap.arcRing1.rotation.y = -animT * 4.8;
      rightZap.arcRing2.rotation.z = animT * 7.2;
      rightZap.zig.rotation.y = -animT * 12.0;

      TEMP_COLOR.lerpColors(COLOR_ELEC_IDLE, COLOR_ELEC_FLARE, flare);
      ctx.setDynEmissive(sparkCoreMat, TEMP_COLOR, 2.2 + flare * 2.2);
      head.rotation.x = -flare * 0.12 + Math.sin(animT * 2.5) * 0.03;
    },
    { baseScale: 1.03 }
  );
}

/* ==========================================================================
   3. WITCH (~2.05u)
   Dark hooded necromancer cloak with purple/team trim, glowing violet eyes,
   tall ornate skull-topped staff held forward with swirling arcane orb!
   ========================================================================== */

function buildWitchRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const cloakMat = makeMat(pal.purpleDark, { roughness: 0.72, metalness: 0.08 });
  const trimMat = makeMat(pal.isPlayer ? 0x6d28d9 : 0xbe123c, { roughness: 0.62, metalness: 0.14 });
  const teamTrimMat = makeMat(pal.teamMain, { roughness: 0.6, metalness: 0.12 });
  const goldMat = makeMat(pal.gold, { roughness: 0.22, metalness: 0.9 });
  const woodMat = makeMat(pal.darkWood, { roughness: 0.74, metalness: 0.1 });
  const skullMat = makeMat(pal.ivory, { roughness: 0.45, metalness: 0.06 });
  const darkSocketMat = makeMat(0x0b0812, { roughness: 0.9 });
  const skinMat = makeMat(pal.paleSkin, { roughness: 0.66, metalness: 0.04 });
  const eyeGlowMat = makeMat(0xf5d0fe, {
    roughness: 0.12,
    emissive: 0xc026d3,
    emissiveIntensity: 2.0,
  });
  const orbMat = makeMat(0xe879f9, {
    roughness: 0.12,
    emissive: 0xa855f7,
    emissiveIntensity: 2.1,
  });
  const orbHaloMat = makeMat(0x9333ea, {
    roughness: 0.2,
    emissive: 0x7e22ce,
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0.48,
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0);
  bodyPivot.add(torso);

  // Flowing floor-length dark necromancer robe
  const robeGeo = makeLathe(
    [
      [0.42, 0.0],
      [0.37, 0.16],
      [0.29, 0.44],
      [0.21, 0.74],
      [0.24, 0.98],
      [0.26, 1.14],
      [0.14, 1.25],
      [0.09, 1.28],
    ],
    12
  );
  addMesh(torso, robeGeo, cloakMat, { scale: [1.02, 1.0, 0.9] });
  addMesh(torso, new THREE.TorusGeometry(0.415, 0.025, 6, 12), trimMat, {
    pos: [0, 0.03, 0],
    rot: [Math.PI * 0.5, 0, 0],
    scale: [1.02, 0.9, 1.0],
  });
  // Team-colored front stole & shoulder mantle
  addMesh(
    torso,
    makeBeveledShape(
      [
        [-0.075, 0.02],
        [0.075, 0.02],
        [0.055, 0.76],
        [-0.055, 0.76],
      ],
      0.028,
      0.008
    ),
    teamTrimMat,
    { pos: [0, 0.04, 0.27], rot: [-0.2, 0, 0] }
  );
  addMesh(torso, new THREE.TorusGeometry(0.24, 0.03, 6, 12), goldMat, {
    pos: [0, 0.76, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(torso, new THREE.OctahedronGeometry(0.055, 0), orbMat, {
    pos: [0, 1.14, 0.22],
    noShadow: true,
  });

  // Flowing back cape
  const cloakBack = new THREE.Group();
  cloakBack.position.set(0, 1.18, -0.14);
  torso.add(cloakBack);
  addMesh(
    cloakBack,
    makeBeveledShape(
      [
        [-0.24, 0],
        [0.24, 0],
        [0.38, -1.05],
        [0.0, -1.16],
        [-0.38, -1.05],
      ],
      0.034,
      0.01
    ),
    trimMat,
    { pos: [0, 0, -0.05], rot: [0.2, 0, 0] }
  );

  // Hooded Necromancer Head + Glowing Violet Eyes
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0.02);
  torso.add(head);

  addMesh(head, new THREE.SphereGeometry(0.185, 10, 8), skinMat, {
    pos: [0, 0.18, 0.02],
    scale: [0.94, 1.04, 0.94],
  });
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.SphereGeometry(0.036, 8, 6), eyeGlowMat, {
      pos: [s * 0.068, 0.205, 0.168],
      scale: [1.15, 0.78, 0.65],
      noShadow: true,
    });
  }
  // Deep hooded cowl with gold trim & pointed tail
  addMesh(
    head,
    new THREE.SphereGeometry(0.245, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.74),
    cloakMat,
    { pos: [0, 0.21, -0.03], rot: [-0.44, 0, 0], scale: [1.06, 1.12, 1.16] }
  );
  addMesh(head, new THREE.TorusGeometry(0.225, 0.036, 6, 12, Math.PI * 1.35), teamTrimMat, {
    pos: [0, 0.2, 0.09],
    rot: [0.16, 0, -Math.PI * 0.18],
  });
  addMesh(head, new THREE.ConeGeometry(0.145, 0.38, 8), cloakMat, {
    pos: [0, 0.28, -0.27],
    rot: [-1.12, 0, 0],
  });

  // Right Arm holding tall ornate SKULL-TOPPED NECROMANCER STAFF!
  const staffArm = new THREE.Group();
  staffArm.position.set(-0.27, 1.06, 0.04);
  torso.add(staffArm);

  addMesh(staffArm, new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), cloakMat, {
    pos: [-0.04, -0.06, 0.2],
    rot: [Math.PI * 0.44, -0.15, 0],
  });
  addMesh(staffArm, new THREE.SphereGeometry(0.052, 8, 6), skinMat, {
    pos: [-0.08, -0.08, 0.4],
  });

  const staffGroup = new THREE.Group();
  staffGroup.position.set(-0.09, -0.06, 0.45);
  staffGroup.rotation.x = 0.22;
  staffArm.add(staffGroup);

  // Gnarled tall staff shaft
  addMesh(staffGroup, new THREE.CylinderGeometry(0.032, 0.026, 1.85, 8), woodMat, {
    pos: [0, 0.05, 0],
  });
  addMesh(staffGroup, new THREE.TorusGeometry(0.05, 0.018, 6, 10), goldMat, {
    pos: [0, 0.85, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Golden cradle prongs holding the sculpted skull
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    addMesh(staffGroup, new THREE.ConeGeometry(0.024, 0.22, 5), goldMat, {
      pos: [Math.cos(a) * 0.09, 0.96, Math.sin(a) * 0.09],
      rot: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35],
    });
  }
  // Ornate Sculpted Ivory Skull atop staff!
  addMesh(staffGroup, new THREE.SphereGeometry(0.135, 10, 8), skullMat, {
    pos: [0, 1.06, 0],
    scale: [0.95, 1.04, 1.06],
  });
  addMesh(staffGroup, new THREE.BoxGeometry(0.13, 0.09, 0.12), skullMat, {
    pos: [0, 0.94, 0.055],
  });
  for (const s of [-1, 1]) {
    addMesh(staffGroup, new THREE.SphereGeometry(0.036, 6, 6), darkSocketMat, {
      pos: [s * 0.048, 1.05, 0.115],
    });
    addMesh(staffGroup, new THREE.SphereGeometry(0.02, 6, 6), eyeGlowMat, {
      pos: [s * 0.048, 1.05, 0.135],
      noShadow: true,
    });
  }
  // Swirling Arcane Orb crowning the skull staff!
  const staffOrb = new THREE.Group();
  staffOrb.position.set(0, 1.32, 0.02);
  staffGroup.add(staffOrb);
  addMesh(staffOrb, new THREE.OctahedronGeometry(0.115, 0), orbMat, { noShadow: true });
  addMesh(staffOrb, new THREE.SphereGeometry(0.18, 8, 6), orbHaloMat, { noShadow: true });
  const orbRing = addMesh(staffOrb, new THREE.TorusGeometry(0.24, 0.018, 5, 12), eyeGlowMat, {
    rot: [0.9, 0.4, 0],
    noShadow: true,
    dynamic: true,
  });

  // Left casting hand with swirling violet arcane wisp
  const leftArm = new THREE.Group();
  leftArm.position.set(0.27, 1.06, 0.04);
  torso.add(leftArm);
  addMesh(leftArm, new THREE.CapsuleGeometry(0.058, 0.34, 4, 8), cloakMat, {
    pos: [0.05, -0.05, 0.2],
    rot: [Math.PI * 0.45, 0.2, 0],
  });
  addMesh(leftArm, new THREE.SphereGeometry(0.052, 8, 6), skinMat, { pos: [0.1, -0.05, 0.4] });
  const handWisp = addMesh(leftArm, new THREE.OctahedronGeometry(0.075, 0), orbMat, {
    pos: [0.12, 0.05, 0.48],
    noShadow: true,
    dynamic: true,
  });

  return finalizeRig(
    root,
    2.05,
    (_u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const flare = smoothstep01(ctx.recoil) * ctx.recoil;

      // Eerie floating/gliding necromancer locomotion
      bodyPivot.position.y = 0.04 + Math.sin(animT * 2.8) * 0.035 + Math.abs(Math.cos(wp)) * 0.025 * mb;
      torso.rotation.x = 0.06 * mb - flare * 0.08;
      torso.rotation.z = Math.sin(wp) * 0.04 * mb;
      cloakBack.rotation.x = 0.14 + 0.2 * mb + Math.sin(animT * 3.4) * 0.06;

      // Staff thrust & arcane surge on recoil
      staffArm.rotation.x = -flare * 0.46 + Math.sin(animT * 2.6) * 0.04;
      leftArm.rotation.x = -flare * 0.42 + Math.cos(animT * 2.6) * 0.05;

      const pulse = 1.0 + Math.sin(animT * 6.5) * 0.1 + flare * 0.55;
      staffOrb.scale.setScalar(pulse);
      orbRing.rotation.x = animT * 3.2;
      orbRing.rotation.y = animT * 2.4;
      handWisp.rotation.y = animT * 4.5;
      handWisp.scale.setScalar(0.95 + flare * 0.55);

      TEMP_COLOR.lerpColors(COLOR_ARCANE_IDLE, COLOR_ARCANE_FLARE, flare);
      ctx.setDynEmissive(orbMat, TEMP_COLOR, 2.0 + flare * 2.0);
      head.rotation.x = Math.sin(animT * 2.0) * 0.03;
    },
    { baseScale: 1.0 }
  );
}

/* ==========================================================================
   4. MAGIC ARCHER (~1.98u)
   Sleek hooded emerald-and-gold elven ranger with white hair, holding a
   glowing crystalline arcane recurve bow with luminous cyan energy arrow!
   ========================================================================== */

function buildMagicArcherRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const emeraldMat = makeMat(pal.emerald, { roughness: 0.62, metalness: 0.08 });
  const emeraldDarkMat = makeMat(pal.emeraldDark, { roughness: 0.72, metalness: 0.06 });
  const teamAccentMat = makeMat(pal.teamMain, { roughness: 0.62, metalness: 0.08 });
  const goldMat = makeMat(pal.gold, { roughness: 0.2, metalness: 0.9 });
  const leatherMat = makeMat(pal.darkLeather, { roughness: 0.76, metalness: 0.1 });
  const skinMat = makeMat(pal.skin, { roughness: 0.68, metalness: 0.03 });
  const whiteHairMat = makeMat(0xf1f5f9, { roughness: 0.48, metalness: 0.06 });
  const crystalMat = makeMat(0x67e8f9, {
    roughness: 0.14,
    metalness: 0.25,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.85,
    flatShading: true,
  });
  const energyMat = makeMat(0xecfeff, {
    roughness: 0.1,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.35,
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  function makeBootLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.14, 0.66, 0);
    addMesh(leg, new THREE.CapsuleGeometry(0.072, 0.24, 4, 8), emeraldDarkMat, { pos: [0, -0.15, 0] });
    addMesh(leg, new THREE.CylinderGeometry(0.078, 0.064, 0.34, 8), leatherMat, { pos: [0, -0.44, 0.01] });
    addMesh(leg, new THREE.TorusGeometry(0.078, 0.018, 6, 10), goldMat, {
      pos: [0, -0.28, 0.01],
      rot: [Math.PI * 0.5, 0, 0],
    });
    addMesh(leg, new THREE.CapsuleGeometry(0.058, 0.12, 4, 8), leatherMat, {
      pos: [0, -0.6, 0.055],
      rot: [Math.PI * 0.5, 0, 0],
      scale: [1.05, 1.0, 0.85],
    });
    bodyPivot.add(leg);
    return leg;
  }
  const leftLeg = makeBootLeg(1);
  const rightLeg = makeBootLeg(-1);

  const torso = new THREE.Group();
  torso.position.set(0, 0.66, 0);
  bodyPivot.add(torso);

  // Sleek tapered elven ranger tunic
  const tunicGeo = makeLathe(
    [
      [0.25, -0.18],
      [0.22, -0.02],
      [0.16, 0.12],
      [0.2, 0.34],
      [0.22, 0.48],
      [0.14, 0.58],
      [0.09, 0.61],
    ],
    12
  );
  addMesh(torso, tunicGeo, emeraldMat, { scale: [1.06, 1.0, 0.82] });
  addMesh(torso, new THREE.TorusGeometry(0.245, 0.018, 6, 12), goldMat, {
    pos: [0, -0.16, 0],
    rot: [Math.PI * 0.5, 0, 0],
    scale: [1.06, 0.82, 1.0],
  });
  addMesh(torso, new THREE.CylinderGeometry(0.178, 0.188, 0.075, 10), leatherMat, {
    pos: [0, 0.11, 0],
    scale: [1.06, 1.0, 0.86],
  });
  addMesh(torso, new THREE.OctahedronGeometry(0.044, 0), crystalMat, {
    pos: [0, 0.11, 0.17],
    noShadow: true,
  });

  // Gold-trimmed shoulder pauldrons & flowing back ranger cape
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.SphereGeometry(0.088, 8, 6), goldMat, {
      pos: [s * 0.23, 0.49, 0],
      scale: [1.15, 0.65, 1.0],
    });
  }
  const cloakBack = new THREE.Group();
  cloakBack.position.set(0, 0.52, -0.14);
  torso.add(cloakBack);
  addMesh(
    cloakBack,
    makeBeveledShape(
      [
        [-0.2, 0],
        [0.2, 0],
        [0.3, -0.88],
        [0.0, -1.0],
        [-0.3, -0.88],
      ],
      0.03,
      0.008
    ),
    teamAccentMat,
    { pos: [0, 0, -0.04], rot: [0.22, 0, 0] }
  );

  // Hooded Elven Head + Flowing White Hair + Glowing Cyan Eyes
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0.02);
  torso.add(head);

  addMesh(head, new THREE.SphereGeometry(0.185, 10, 8), skinMat, {
    pos: [0, 0.19, 0.01],
    scale: [0.95, 1.04, 0.96],
  });
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.SphereGeometry(0.034, 8, 6), energyMat, {
      pos: [s * 0.068, 0.21, 0.165],
      scale: [1.15, 0.78, 0.6],
      noShadow: true,
    });
    // Flowing white elven hair locks framing face
    addMesh(
      head,
      makeTube(
        [
          [s * 0.12, 0.28, 0.08],
          [s * 0.18, 0.17, 0.09],
          [s * 0.19, 0.02, 0.04],
        ],
        0.042,
        10,
        6
      ),
      whiteHairMat
    );
  }
  // Sweeping white bangs
  addMesh(
    head,
    makeTube(
      [
        [-0.12, 0.3, 0.11],
        [0.0, 0.31, 0.18],
        [0.14, 0.24, 0.16],
      ],
      0.038,
      10,
      6
    ),
    whiteHairMat
  );
  // Pointed emerald-and-gold elven hood
  addMesh(
    head,
    new THREE.SphereGeometry(0.235, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.72),
    emeraldMat,
    { pos: [0, 0.22, -0.03], rot: [-0.42, 0, 0], scale: [1.05, 1.1, 1.14] }
  );
  addMesh(head, new THREE.TorusGeometry(0.215, 0.03, 6, 12, Math.PI * 1.32), goldMat, {
    pos: [0, 0.21, 0.08],
    rot: [0.14, 0, -Math.PI * 0.16],
  });
  addMesh(head, new THREE.ConeGeometry(0.135, 0.34, 8), emeraldMat, {
    pos: [0, 0.26, -0.26],
    rot: [-1.16, 0, 0],
  });

  // Left Arm holding Glowing Crystalline Arcane Recurve Bow!
  const leftArm = new THREE.Group();
  leftArm.position.set(0.23, 0.48, 0.04);
  torso.add(leftArm);

  addMesh(leftArm, new THREE.CapsuleGeometry(0.052, 0.36, 4, 8), emeraldMat, {
    pos: [-0.04, -0.04, 0.22],
    rot: [Math.PI * 0.48, 0, 0.18],
  });
  addMesh(leftArm, new THREE.SphereGeometry(0.046, 8, 6), skinMat, { pos: [-0.1, -0.05, 0.45] });

  const bowGroup = new THREE.Group();
  bowGroup.position.set(-0.1, -0.04, 0.5);
  bowGroup.rotation.z = -0.14;
  leftArm.add(bowGroup);

  // Golden bow grip + twin glowing crystalline recurve limbs
  addMesh(bowGroup, new THREE.CylinderGeometry(0.036, 0.036, 0.18, 8), goldMat, { pos: [0, 0, 0.05] });
  const bowLimbGeo = makeTube(
    [
      [0, 0.66, -0.16],
      [0, 0.48, -0.01],
      [0, 0.26, 0.1],
      [0, 0.0, 0.05],
      [0, -0.26, 0.1],
      [0, -0.48, -0.01],
      [0, -0.66, -0.16],
    ],
    0.028,
    18,
    6
  );
  addMesh(bowGroup, bowLimbGeo, crystalMat, { noShadow: true });
  for (const s of [-1, 1]) {
    addMesh(bowGroup, new THREE.OctahedronGeometry(0.05, 0), goldMat, {
      pos: [0, s * 0.66, -0.16],
      scale: [0.7, 1.4, 0.8],
    });
  }

  // Luminous 2-segment cyan energy bowstring
  const topString = addMesh(bowGroup, new THREE.CylinderGeometry(0.008, 0.008, 1.0, 6), energyMat, {
    noShadow: true,
    dynamic: true,
  });
  const botString = addMesh(bowGroup, new THREE.CylinderGeometry(0.008, 0.008, 1.0, 6), energyMat, {
    noShadow: true,
    dynamic: true,
  });

  // Luminous Cyan Energy Arrow!
  const energyArrow = new THREE.Group();
  bowGroup.add(energyArrow);
  addMesh(energyArrow, new THREE.CylinderGeometry(0.016, 0.016, 0.96, 6), energyMat, {
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });
  addMesh(energyArrow, new THREE.ConeGeometry(0.052, 0.2, 4), energyMat, {
    pos: [0, 0, 0.56],
    rot: [Math.PI * 0.5, Math.PI * 0.25, 0],
    noShadow: true,
  });
  addMesh(energyArrow, new THREE.OctahedronGeometry(0.048, 0), crystalMat, {
    pos: [0, 0, -0.44],
    scale: [0.7, 1.4, 1.3],
    noShadow: true,
  });

  function updateBow(drawZ) {
    const tipY = 0.64;
    const tipZ = -0.16;
    const dz = drawZ - tipZ;
    const len = Math.sqrt(tipY * tipY + dz * dz);
    const angle = Math.atan2(dz, tipY);

    topString.position.set(0, tipY * 0.5, (tipZ + drawZ) * 0.5);
    topString.scale.set(1, len, 1);
    topString.rotation.x = -angle;

    botString.position.set(0, -tipY * 0.5, (tipZ + drawZ) * 0.5);
    botString.scale.set(1, len, 1);
    botString.rotation.x = angle;

    energyArrow.position.set(0, 0, drawZ + 0.44);
  }
  updateBow(-0.38);

  // Right draw arm
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.23, 0.48, 0.02);
  torso.add(rightArm);
  addMesh(rightArm, new THREE.CapsuleGeometry(0.05, 0.26, 4, 8), emeraldMat, {
    pos: [-0.04, -0.02, 0.12],
    rot: [Math.PI * 0.45, 0, 0.34],
  });
  addMesh(rightArm, new THREE.CapsuleGeometry(0.045, 0.22, 4, 8), leatherMat, {
    pos: [0.04, -0.02, 0.22],
    rot: [0, 0, Math.PI * 0.48],
  });
  addMesh(rightArm, new THREE.SphereGeometry(0.044, 8, 6), skinMat, { pos: [0.16, -0.02, 0.24] });

  torso.rotation.y = -0.2;
  head.rotation.y = 0.2;
  leftArm.rotation.y = 0.18;

  let curDrawZ = -0.38;
  let curRightY = 0.08;
  let curLeftX = 0;

  return finalizeRig(
    root,
    1.98,
    (_u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const effDt = ctx.effDt;
      const rec = ctx.recoil;
      const stride = Math.sin(wp);
      const bounce = Math.abs(Math.cos(wp));

      leftLeg.rotation.x = stride * 0.6 * mb - 0.08 * (1 - mb);
      rightLeg.rotation.x = -stride * 0.6 * mb + 0.08 * (1 - mb);
      bodyPivot.position.y = bounce * 0.045 * mb + Math.sin(animT * 2.2) * 0.012 * (1 - mb);
      cloakBack.rotation.x = 0.14 + bounce * 0.18 * mb + Math.sin(animT * 3.6) * 0.045;

      let targetDrawZ = -0.38 - Math.sin(animT * 2.4) * 0.016;
      let targetRightY = 0.08;
      let targetLeftX = 0;
      let flare = 0;

      if (rec > 0.015) {
        if (rec > 0.65) {
          const snap = (rec - 0.65) / 0.35;
          flare = smoothstep01(snap);
          targetDrawZ = -0.16 + Math.sin(snap * Math.PI * 2.0) * 0.03 * snap;
          energyArrow.visible = false;
          targetRightY = -0.26 * flare;
          targetLeftX = -0.18 * flare;
        } else {
          const drawT = 1.0 - rec / 0.65;
          const ease = smoothstep01(drawT);
          energyArrow.visible = true;
          targetDrawZ = -0.18 - ease * 0.22;
          targetRightY = 0.12 * ease;
          targetLeftX = -0.04 * (1 - ease);
          flare = ease * 0.35;
        }
      } else {
        energyArrow.visible = true;
      }

      const blend = effDt > 0 ? Math.min(1, effDt * 22) : 0;
      curDrawZ += (targetDrawZ - curDrawZ) * blend;
      curRightY += (targetRightY - curRightY) * blend;
      curLeftX += (targetLeftX - curLeftX) * blend;

      updateBow(curDrawZ);
      rightArm.rotation.y = curRightY;
      leftArm.rotation.x = curLeftX;

      TEMP_COLOR.lerpColors(COLOR_BOW_IDLE, COLOR_BOW_FLARE, flare);
      ctx.setDynEmissive(energyMat, TEMP_COLOR, 2.2 + flare * 1.8);

      torso.rotation.y = -0.2 + Math.cos(wp) * 0.08 * mb;
      head.rotation.y = 0.2 - Math.cos(wp) * 0.06 * mb;
    },
    { baseScale: 1.06 }
  );
}

/* ==========================================================================
   5. SPARKY (~2.15u)
   Heavy armored wooden-and-brass wheeled Tesla Siege Tank with spoked
   rotating wheels (u.wheelRot), twin glowing copper Tesla coils wrapping its
   front cannon that light up progressively in 3 glowing rings as u.sparkyCharge -> 1!
   ========================================================================== */

function buildSparkyRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const woodMat = makeMat(pal.wood, { roughness: 0.74, metalness: 0.08 });
  const darkWoodMat = makeMat(pal.darkWood, { roughness: 0.82, metalness: 0.08 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.32, metalness: 0.86 });
  const brassMat = makeMat(pal.brass, { roughness: 0.22, metalness: 0.9 });
  const copperMat = makeMat(pal.copper, { roughness: 0.28, metalness: 0.86 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.48, metalness: 0.28 });

  // 3 Progressive charge ring materials + muzzle core
  const ringMats = [
    makeMat(0x38bdf8, { roughness: 0.16, emissive: 0x164e63, emissiveIntensity: 0.35 }),
    makeMat(0x38bdf8, { roughness: 0.16, emissive: 0x164e63, emissiveIntensity: 0.35 }),
    makeMat(0x67e8f9, { roughness: 0.14, emissive: 0x164e63, emissiveIntensity: 0.35 }),
  ];
  const muzzleCoreMat = makeMat(0xe0f2fe, {
    roughness: 0.1,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
  });

  const chassis = new THREE.Group();
  chassis.position.set(0, 0.46, 0);
  root.add(chassis);

  // Heavy Reinforced Timber & Iron Tank Hull
  addMesh(chassis, new THREE.BoxGeometry(1.16, 0.42, 1.48), woodMat, { pos: [0, 0.22, -0.05] });
  addMesh(chassis, new THREE.BoxGeometry(1.22, 0.12, 1.54), ironMat, { pos: [0, 0.04, -0.05] });
  addMesh(chassis, new THREE.BoxGeometry(1.22, 0.1, 1.52), brassMat, { pos: [0, 0.44, -0.05] });

  // Sloped armored front plow & team-colored heraldic side shields
  addMesh(chassis, new THREE.BoxGeometry(1.1, 0.36, 0.18), ironMat, {
    pos: [0, 0.2, 0.72],
    rot: [-0.32, 0, 0],
  });
  for (const s of [-1, 1]) {
    addMesh(chassis, new THREE.BoxGeometry(0.08, 0.3, 1.05), teamMat, {
      pos: [s * 0.61, 0.25, -0.04],
    });
    addMesh(chassis, new THREE.SphereGeometry(0.042, 6, 6), brassMat, {
      pos: [s * 0.65, 0.25, 0.32],
    });
    addMesh(chassis, new THREE.SphereGeometry(0.042, 6, 6), brassMat, {
      pos: [s * 0.65, 0.25, -0.4],
    });
  }

  // Rear heavy generator capacitor housing
  addMesh(chassis, new THREE.BoxGeometry(0.84, 0.56, 0.58), darkWoodMat, { pos: [0, 0.66, -0.46] });
  addMesh(chassis, new THREE.CylinderGeometry(0.18, 0.2, 0.48, 10), copperMat, {
    pos: [-0.24, 0.88, -0.5],
  });
  addMesh(chassis, new THREE.CylinderGeometry(0.18, 0.2, 0.48, 10), copperMat, {
    pos: [0.24, 0.88, -0.5],
  });
  addMesh(chassis, new THREE.SphereGeometry(0.12, 8, 6), brassMat, { pos: [-0.24, 1.16, -0.5] });
  addMesh(chassis, new THREE.SphereGeometry(0.12, 8, 6), brassMat, { pos: [0.24, 1.16, -0.5] });

  // Heavy Axles + 4 Spoked Iron-Rimmed Siege Wheels (bottom flush at y = 0)
  addMesh(chassis, new THREE.CylinderGeometry(0.055, 0.055, 1.56, 8), ironMat, {
    pos: [0, -0.04, 0.46],
    rot: [0, 0, Math.PI * 0.5],
  });
  addMesh(chassis, new THREE.CylinderGeometry(0.055, 0.055, 1.56, 8), ironMat, {
    pos: [0, -0.04, -0.48],
    rot: [0, 0, Math.PI * 0.5],
  });

  const wheels = [];
  function makeTankWheel(x, z, radius) {
    const w = new THREE.Group();
    w.position.set(x, -0.46 + radius, z);
    chassis.add(w);
    addMesh(w, new THREE.TorusGeometry(radius - 0.04, 0.048, 6, 12), ironMat, {
      rot: [0, Math.PI * 0.5, 0],
    });
    addMesh(w, new THREE.TorusGeometry(radius - 0.09, 0.04, 6, 10), darkWoodMat, {
      rot: [0, Math.PI * 0.5, 0],
    });
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      addMesh(w, new THREE.CylinderGeometry(0.022, 0.026, (radius - 0.08) * 1.9, 6), woodMat, {
        rot: [a, 0, 0],
      });
    }
    addMesh(w, new THREE.CylinderGeometry(0.1, 0.11, 0.14, 8), brassMat, {
      rot: [0, 0, Math.PI * 0.5],
    });
    wheels.push(w);
    return w;
  }
  makeTankWheel(0.74, 0.46, 0.44);
  makeTankWheel(-0.74, 0.46, 0.44);
  makeTankWheel(0.74, -0.48, 0.48);
  makeTankWheel(-0.74, -0.48, 0.48);

  // Massive Front Tesla Cannon Assembly (recoils cleanly on blast!)
  const cannonGroup = new THREE.Group();
  cannonGroup.position.set(0, 0.78, 0.18);
  chassis.add(cannonGroup);

  // Main bronze/iron siege cannon core
  const barrelGeo = makeLathe(
    [
      [0.0, -0.42],
      [0.32, -0.4],
      [0.34, -0.1],
      [0.27, 0.35],
      [0.23, 0.85],
      [0.28, 0.96],
      [0.18, 0.96],
      [0.15, 0.72],
      [0.0, 0.72],
    ],
    12
  );
  addMesh(cannonGroup, barrelGeo, ironMat, { rot: [Math.PI * 0.5, 0, 0] });

  // Twin Glowing Copper Tesla Coils flanking & wrapping the front cannon!
  for (const s of [-1, 1]) {
    const coilPost = new THREE.Group();
    coilPost.position.set(s * 0.42, 0.12, 0.25);
    coilPost.rotation.set(0.32, 0, -s * 0.26);
    cannonGroup.add(coilPost);

    addMesh(coilPost, new THREE.CylinderGeometry(0.08, 0.11, 0.72, 8), ironMat);
    for (let c = 0; c < 4; c++) {
      addMesh(coilPost, new THREE.TorusGeometry(0.125 - c * 0.008, 0.026, 6, 10), copperMat, {
        pos: [0, -0.16 + c * 0.12, 0],
        rot: [Math.PI * 0.5, 0, 0],
      });
    }
    addMesh(coilPost, new THREE.SphereGeometry(0.11, 8, 6), brassMat, { pos: [0, 0.42, 0] });
    // Copper conduit arc wrapping into cannon
    addMesh(
      cannonGroup,
      makeTube(
        [
          [s * 0.42, 0.48, 0.36],
          [s * 0.32, 0.44, 0.58],
          [s * 0.22, 0.2, 0.74],
        ],
        0.028,
        8,
        6
      ),
      copperMat
    );
  }

  // 3 Progressive Glowing Tesla Charge Rings wrapping the cannon barrel!
  const chargeRings = [];
  const ringZs = [0.06, 0.42, 0.76];
  const ringRads = [0.36, 0.33, 0.31];
  for (let i = 0; i < 3; i++) {
    const rMesh = addMesh(
      cannonGroup,
      new THREE.TorusGeometry(ringRads[i], 0.044, 6, 12),
      ringMats[i],
      { pos: [0, 0, ringZs[i]], noShadow: true, dynamic: true }
    );
    chargeRings.push(rMesh);
  }

  // Central Muzzle Plasma Core + Spinning Charge Arc Ring!
  const muzzleOrb = addMesh(cannonGroup, new THREE.IcosahedronGeometry(0.16, 0), muzzleCoreMat, {
    pos: [0, 0, 0.96],
    noShadow: true,
    dynamic: true,
  });
  const muzzleArc = addMesh(cannonGroup, new THREE.TorusGeometry(0.26, 0.022, 5, 12), ringMats[2], {
    pos: [0, 0, 0.98],
    noShadow: true,
    dynamic: true,
  });

  let smoothCharge = 0.65;

  return finalizeRig(
    root,
    2.15,
    (u, ctx) => {
      const animT = ctx.animT;
      const effDt = ctx.effDt;
      const mb = ctx.moveBlend;
      const kick = smoothstep01(ctx.recoil) * ctx.recoil;

      // Rotating spoked siege wheels via u.wheelRot!
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].rotation.x = ctx.wheelRot;
      }

      // Smoothly track u.sparkyCharge (default 0.72 for heroic portrait glow)
      const targetCharge = Number.isFinite(u.sparkyCharge) ? clamp01(u.sparkyCharge) : 0.72;
      smoothCharge += (targetCharge - smoothCharge) * Math.min(1, effDt * 10 || 1);

      // 3 progressive glowing charge rings light up sequentially!
      for (let i = 0; i < 3; i++) {
        const ringT = clamp01((smoothCharge - i * 0.31) / 0.34);
        const pulse = ringT > 0.1 ? Math.sin(animT * (6 + i * 3)) * 0.06 * ringT : 0;
        chargeRings[i].scale.setScalar(1.0 + ringT * 0.12 + pulse);
        TEMP_COLOR.lerpColors(COLOR_SPARKY_OFF, i === 2 ? COLOR_SPARKY_MAX : COLOR_SPARKY_ON, ringT);
        ctx.setDynEmissive(ringMats[i], TEMP_COLOR, 0.25 + ringT * (2.1 + i * 0.35));
      }

      // Muzzle plasma core & high-charge tremble
      const overcharge = clamp01((smoothCharge - 0.65) / 0.35);
      const buzz = overcharge > 0.1 ? Math.sin(animT * 38) * 0.014 * overcharge : 0;
      muzzleOrb.scale.setScalar(0.45 + smoothCharge * 0.85 + Math.sin(animT * 10) * 0.07 * smoothCharge);
      muzzleArc.visible = smoothCharge > 0.25;
      muzzleArc.rotation.z = animT * (3.0 + smoothCharge * 8.0);
      muzzleArc.scale.setScalar(0.75 + smoothCharge * 0.55);
      TEMP_COLOR.lerpColors(COLOR_SPARKY_ON, COLOR_SPARKY_MAX, overcharge);
      ctx.setDynEmissive(muzzleCoreMat, TEMP_COLOR, 0.4 + smoothCharge * 2.8);

      // Heavy cannon recoil slam + chassis roll/rumble
      cannonGroup.position.set(buzz, 0.78 + kick * 0.05, 0.18 - kick * 0.34);
      cannonGroup.rotation.x = -kick * 0.22;
      chassis.position.y = 0.46 + Math.sin(ctx.wheelRot * 2.0) * 0.02 * mb;
      chassis.rotation.x = -kick * 0.12 + 0.03 * mb;
    },
    { baseScale: 1.08 }
  );
}

/* ==========================================================================
   6. ICE SPIRIT (~1.05u)
   Adorable bouncy faceted crystalline ice-cube/blob creature with big dark
   eyes, icy crown spikes, hopping smoothly & tilting forward on leap!
   ========================================================================== */

function buildIceSpiritRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const iceBodyMat = makeMat(pal.isPlayer ? 0x93c5fd : 0xbae6fd, {
    roughness: 0.18,
    metalness: 0.12,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    flatShading: true,
  });
  const iceShellMat = makeMat(0xe0f2fe, {
    roughness: 0.12,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.42,
    flatShading: true,
  });
  const crownMat = makeMat(0x7dd3fc, {
    roughness: 0.15,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.25,
    flatShading: true,
  });
  const teamBandMat = makeMat(pal.teamBright, { roughness: 0.42, metalness: 0.15 });
  const eyeMat = makeMat(0x090d16, { roughness: 0.12, metalness: 0.2 });
  const glintMat = makeMat(0xffffff, {
    roughness: 0.1,
    emissive: 0xffffff,
    emissiveIntensity: 1.6,
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Cute stubby frost feet
  const leftFoot = new THREE.Group();
  leftFoot.position.set(0.16, 0.12, 0.04);
  bodyPivot.add(leftFoot);
  addMesh(leftFoot, new THREE.SphereGeometry(0.105, 8, 6), iceBodyMat, {
    scale: [1.0, 0.72, 1.3],
  });

  const rightFoot = new THREE.Group();
  rightFoot.position.set(-0.16, 0.12, 0.04);
  bodyPivot.add(rightFoot);
  addMesh(rightFoot, new THREE.SphereGeometry(0.105, 8, 6), iceBodyMat, {
    scale: [1.0, 0.72, 1.3],
  });

  // Plump faceted crystalline ice-cube/blob body
  const torso = new THREE.Group();
  torso.position.set(0, 0.44, 0);
  bodyPivot.add(torso);

  addMesh(torso, new THREE.IcosahedronGeometry(0.38, 1), iceBodyMat, {
    scale: [1.08, 0.96, 1.0],
  });
  addMesh(torso, new THREE.BoxGeometry(0.56, 0.52, 0.52), iceShellMat, {
    rot: [0.15, 0.35, 0.1],
    noShadow: true,
  });
  // Team-colored frost collar scarf for instant team readability
  addMesh(torso, new THREE.TorusGeometry(0.33, 0.045, 6, 10), teamBandMat, {
    pos: [0, -0.22, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Big adorable glossy dark eyes with sparkle highlights & cheerful smile!
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.SphereGeometry(0.088, 8, 8), eyeMat, {
      pos: [s * 0.14, 0.06, 0.33],
      scale: [1.0, 1.15, 0.65],
    });
    addMesh(torso, new THREE.SphereGeometry(0.028, 6, 6), glintMat, {
      pos: [s * 0.115, 0.1, 0.38],
      noShadow: true,
    });
    // Tiny cute frost arms
    addMesh(torso, new THREE.CapsuleGeometry(0.062, 0.14, 4, 6), iceBodyMat, {
      pos: [s * 0.4, -0.02, 0.1],
      rot: [0.4, 0, -s * 0.75],
    });
  }
  addMesh(torso, new THREE.TorusGeometry(0.075, 0.02, 5, 8, Math.PI), eyeMat, {
    pos: [0, -0.06, 0.35],
    rot: [0, 0, Math.PI],
  });

  // Jagged icy crystal crown spikes atop head!
  const spikes = [
    [0, 0.48, 0, 0, 0, 0, 0.11, 0.32],
    [0.19, 0.4, 0.02, 0.1, 0, -0.45, 0.088, 0.26],
    [-0.19, 0.4, 0.02, 0.1, 0, 0.45, 0.088, 0.26],
    [0.08, 0.41, -0.15, -0.45, 0, -0.2, 0.082, 0.24],
    [-0.08, 0.41, -0.15, -0.45, 0, 0.2, 0.082, 0.24],
  ];
  for (let i = 0; i < spikes.length; i++) {
    const sp = spikes[i];
    addMesh(torso, new THREE.ConeGeometry(sp[6], sp[7], 5), crownMat, {
      pos: [sp[0], sp[1], sp[2]],
      rot: [sp[3], sp[4], sp[5]],
      noShadow: true,
    });
  }

  return finalizeRig(
    root,
    1.05,
    (u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const leap = Math.max(smoothstep01(ctx.recoil), u.leaping ? 1 : 0, clamp01(((u.z || 0) - 0.15) * 1.4));

      // Playful bouncy hop!
      const hopWave = Math.abs(Math.sin(wp * 1.35));
      const idleHop = Math.abs(Math.sin(animT * 3.8)) * 0.06;
      bodyPivot.position.y = hopWave * 0.28 * mb + idleHop * (1 - mb);

      // Squash at landing, stretch at apex & tilt boldly forward on kamikaze leap!
      const stretch = 1.0 + (hopWave - 0.42) * 0.24 * mb + leap * 0.18;
      const squashXZ = 1.0 / Math.sqrt(Math.max(0.7, stretch));
      torso.scale.set(squashXZ, stretch, squashXZ);
      torso.rotation.x = 0.18 * mb + leap * 0.72;
      torso.rotation.z = Math.cos(wp * 1.35) * 0.14 * mb;

      leftFoot.rotation.x = Math.sin(wp * 1.35) * 0.65 * mb + leap * 0.6;
      rightFoot.rotation.x = -Math.sin(wp * 1.35) * 0.65 * mb + leap * 0.6;
    },
    { baseScale: 1.05 }
  );
}

/* ==========================================================================
   7. FIRE SPIRITS (~1.05u)
   Glowing fiery molten coal-sprite with blazing flame crown, bright eyes,
   and playful bouncy hop!
   ========================================================================== */

function buildFireSpiritsRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const coalMat = makeMat(0x2b1512, {
    roughness: 0.78,
    metalness: 0.12,
    emissive: 0x9a3412,
    emissiveIntensity: 0.5,
    flatShading: true,
  });
  const magmaMat = makeMat(0xff8c00, {
    roughness: 0.2,
    emissive: 0xff5500,
    emissiveIntensity: 1.9,
  });
  const flameOuterMat = makeMat(0xff4500, {
    roughness: 0.22,
    emissive: 0xff3300,
    emissiveIntensity: 1.65,
    flatShading: true,
  });
  const flameTipMat = makeMat(0xffe066, {
    roughness: 0.15,
    emissive: 0xffae00,
    emissiveIntensity: 2.2,
    flatShading: true,
  });
  const eyeMat = makeMat(0xfffbeb, {
    roughness: 0.1,
    emissive: 0xfef08a,
    emissiveIntensity: 2.4,
  });
  const teamGlowMat = makeMat(pal.teamBright, {
    roughness: 0.35,
    emissive: pal.teamMain,
    emissiveIntensity: 0.7,
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const leftFoot = new THREE.Group();
  leftFoot.position.set(0.15, 0.12, 0.04);
  bodyPivot.add(leftFoot);
  addMesh(leftFoot, new THREE.SphereGeometry(0.1, 8, 6), coalMat, { scale: [1.0, 0.72, 1.3] });

  const rightFoot = new THREE.Group();
  rightFoot.position.set(-0.15, 0.12, 0.04);
  bodyPivot.add(rightFoot);
  addMesh(rightFoot, new THREE.SphereGeometry(0.1, 8, 6), coalMat, { scale: [1.0, 0.72, 1.3] });

  const torso = new THREE.Group();
  torso.position.set(0, 0.42, 0);
  bodyPivot.add(torso);

  // Glowing molten core + charred coal shell facets
  addMesh(torso, new THREE.IcosahedronGeometry(0.36, 1), magmaMat, {
    scale: [1.06, 0.94, 1.0],
    noShadow: true,
  });
  addMesh(torso, new THREE.DodecahedronGeometry(0.35, 0), coalMat, {
    pos: [0, -0.06, -0.04],
    scale: [1.08, 0.88, 0.96],
  });
  addMesh(torso, new THREE.TorusGeometry(0.32, 0.042, 6, 10), teamGlowMat, {
    pos: [0, -0.22, 0],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });

  // Bright expressive eyes & fiery grin
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.SphereGeometry(0.082, 8, 6), eyeMat, {
      pos: [s * 0.135, 0.06, 0.32],
      scale: [1.05, 1.15, 0.6],
      noShadow: true,
    });
    addMesh(torso, new THREE.CapsuleGeometry(0.056, 0.14, 4, 6), coalMat, {
      pos: [s * 0.38, -0.02, 0.1],
      rot: [0.4, 0, -s * 0.75],
    });
  }

  // Blazing animated flame crown!
  const flameCrown = new THREE.Group();
  flameCrown.position.set(0, 0.3, 0);
  torso.add(flameCrown);

  addMesh(flameCrown, new THREE.ConeGeometry(0.24, 0.46, 6), flameOuterMat, {
    pos: [0, 0.2, 0],
    noShadow: true,
  });
  addMesh(flameCrown, new THREE.ConeGeometry(0.15, 0.38, 6), flameTipMat, {
    pos: [0, 0.24, 0.04],
    noShadow: true,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(flameCrown, new THREE.ConeGeometry(0.13, 0.34, 5), i % 2 === 0 ? flameOuterMat : flameTipMat, {
      pos: [Math.cos(a) * 0.18, 0.14, Math.sin(a) * 0.18],
      rot: [Math.sin(a) * 0.38, 0, -Math.cos(a) * 0.38],
      noShadow: true,
    });
  }

  return finalizeRig(
    root,
    1.05,
    (u, ctx) => {
      const wp = ctx.walkPhase;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const leap = Math.max(smoothstep01(ctx.recoil), u.leaping ? 1 : 0, clamp01(((u.z || 0) - 0.15) * 1.4));

      const hopWave = Math.abs(Math.sin(wp * 1.45));
      const idleHop = Math.abs(Math.sin(animT * 4.2)) * 0.065;
      bodyPivot.position.y = hopWave * 0.3 * mb + idleHop * (1 - mb);

      const stretch = 1.0 + (hopWave - 0.42) * 0.26 * mb + leap * 0.2;
      const squashXZ = 1.0 / Math.sqrt(Math.max(0.7, stretch));
      torso.scale.set(squashXZ, stretch, squashXZ);
      torso.rotation.x = 0.2 * mb + leap * 0.76;
      torso.rotation.z = Math.cos(wp * 1.45) * 0.16 * mb;

      // Flickering flame crown!
      const flick = 0.5 + 0.5 * Math.sin(animT * 11.0);
      flameCrown.scale.set(1.0 + flick * 0.1, 0.92 + flick * 0.24 + leap * 0.2, 1.0 + flick * 0.1);
      flameCrown.rotation.y = animT * 2.4;
      TEMP_COLOR.lerpColors(COLOR_FIRE_LOW, COLOR_FIRE_HIGH, flick * 0.65 + leap * 0.35);
      ctx.setDynEmissive(magmaMat, TEMP_COLOR, 1.8 + flick * 0.7 + leap * 0.9);

      leftFoot.rotation.x = Math.sin(wp * 1.45) * 0.65 * mb + leap * 0.6;
      rightFoot.rotation.x = -Math.sin(wp * 1.45) * 0.65 * mb + leap * 0.6;
    },
    { baseScale: 1.05 }
  );
}

/* ==========================================================================
   8. BALLOON (Flying, tall ~2.65u)
   Iconic stitched team-colored striped Hot-Air War Balloon with woven wicker
   gondola basket, skeletal aviator goggles cap peeking out, brass burner
   flame, and dangling iron bombs swaying gently!
   ========================================================================== */

function buildBalloonRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const teamMat = makeMat(pal.teamBright, { roughness: 0.58, metalness: 0.06 });
  const teamDarkMat = makeMat(pal.teamDark, { roughness: 0.66, metalness: 0.06 });
  const creamMat = makeMat(pal.ivory, { roughness: 0.64, metalness: 0.04 });
  const wickerMat = makeMat(pal.wicker, { roughness: 0.86, metalness: 0.04 });
  const woodMat = makeMat(pal.wood, { roughness: 0.78, metalness: 0.06 });
  const leatherMat = makeMat(pal.leather, { roughness: 0.72, metalness: 0.08 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.32, metalness: 0.85 });
  const brassMat = makeMat(pal.brass, { roughness: 0.24, metalness: 0.9 });
  const skullMat = makeMat(pal.ivory, { roughness: 0.45, metalness: 0.05 });
  const goggleMat = makeMat(0x38bdf8, {
    roughness: 0.14,
    metalness: 0.4,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.6,
  });
  const flameMat = makeMat(0xffd166, {
    roughness: 0.15,
    emissive: 0xff6b00,
    emissiveIntensity: 2.2,
  });
  const ropeMat = makeMat(0x8d6e4c, { roughness: 0.88, metalness: 0.02 });

  const airship = new THREE.Group();
  airship.position.set(0, 0.25, 0);
  root.add(airship);

  // Plump Stitched Team-Colored Striped Hot-Air Balloon Envelope (y = 1.15 .. 2.55)
  const balloonBody = new THREE.Group();
  balloonBody.position.set(0, 1.12, 0);
  airship.add(balloonBody);

  const envGeo = makeLathe(
    [
      [0.2, 0.0],
      [0.26, 0.14],
      [0.44, 0.38],
      [0.64, 0.68],
      [0.72, 0.95],
      [0.64, 1.2],
      [0.42, 1.38],
      [0.16, 1.46],
      [0.0, 1.48],
    ],
    12
  );
  addMesh(balloonBody, envGeo, teamMat);

  // 8 Alternating Vertical Cream & Team-Dark Stitched Gore Ribs!
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const ribWrap = new THREE.Group();
    ribWrap.rotation.y = a;
    balloonBody.add(ribWrap);
    const ribGeo = makeTube(
      [
        [0, 0.08, 0.24],
        [0, 0.42, 0.48],
        [0, 0.92, 0.74],
        [0, 1.34, 0.44],
        [0, 1.47, 0.06],
      ],
      i % 2 === 0 ? 0.085 : 0.036,
      10,
      6
    );
    addMesh(ribWrap, ribGeo, i % 2 === 0 ? creamMat : teamDarkMat);
  }
  // Leather equator harness belt & brass crown valve
  addMesh(balloonBody, new THREE.TorusGeometry(0.73, 0.045, 6, 14), leatherMat, {
    pos: [0, 0.9, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(balloonBody, new THREE.CylinderGeometry(0.18, 0.2, 0.09, 10), brassMat, {
    pos: [0, 1.48, 0],
  });
  addMesh(balloonBody, new THREE.TorusGeometry(0.22, 0.036, 6, 12), brassMat, {
    pos: [0, 0.02, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Glowing Brass Burner Flame inside balloon throat!
  const burnerFlame = addMesh(balloonBody, new THREE.ConeGeometry(0.14, 0.3, 6), flameMat, {
    pos: [0, 0.06, 0],
    noShadow: true,
    dynamic: true,
  });

  // 4 Taut Rigging Ropes connecting balloon to wicker gondola
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const rx = Math.cos(a);
    const rz = Math.sin(a);
    addMesh(
      airship,
      makeTube(
        [
          [rx * 0.25, 1.14, rz * 0.25],
          [rx * 0.34, 0.62, rz * 0.34],
        ],
        0.018,
        6,
        5
      ),
      ropeMat
    );
  }

  // Woven Wicker Gondola Basket (pivots gently like a pendulum!)
  const gondola = new THREE.Group();
  gondola.position.set(0, 1.08, 0);
  airship.add(gondola);

  // Basket body centered at y = -0.68 relative to pivot (so bottom is ~y = 0.20 in world)
  addMesh(gondola, new THREE.CylinderGeometry(0.38, 0.31, 0.44, 10), wickerMat, { pos: [0, -0.68, 0] });
  addMesh(gondola, new THREE.TorusGeometry(0.38, 0.04, 6, 12), woodMat, {
    pos: [0, -0.46, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(gondola, new THREE.TorusGeometry(0.34, 0.03, 6, 12), leatherMat, {
    pos: [0, -0.68, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Skeletal Aviator with Leather Cap & Brass Goggles peeking over the basket rim!
  const pilot = new THREE.Group();
  pilot.position.set(0, -0.34, 0.08);
  gondola.add(pilot);
  addMesh(pilot, new THREE.SphereGeometry(0.16, 10, 8), skullMat, { scale: [0.96, 1.02, 1.0] });
  addMesh(pilot, new THREE.BoxGeometry(0.15, 0.09, 0.13), skullMat, { pos: [0, -0.1, 0.05] });
  // Leather aviator helmet + ear flaps
  addMesh(
    pilot,
    new THREE.SphereGeometry(0.175, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    leatherMat,
    { pos: [0, 0.03, -0.01] }
  );
  // Twin brass aviator goggles
  for (const s of [-1, 1]) {
    addMesh(pilot, new THREE.TorusGeometry(0.052, 0.016, 6, 10), brassMat, {
      pos: [s * 0.065, 0.03, 0.15],
    });
    addMesh(pilot, new THREE.SphereGeometry(0.042, 6, 6), goggleMat, {
      pos: [s * 0.065, 0.03, 0.155],
      scale: [1, 1, 0.45],
      noShadow: true,
    });
  }

  // Two Dangling Cast-Iron Bombs hanging from the basket sides!
  const bombs = [];
  for (const s of [-1, 1]) {
    const bPivot = new THREE.Group();
    bPivot.position.set(s * 0.42, -0.52, 0.12);
    gondola.add(bPivot);

    addMesh(bPivot, new THREE.CylinderGeometry(0.014, 0.014, 0.22, 5), ropeMat, { pos: [0, -0.11, 0] });
    addMesh(bPivot, new THREE.SphereGeometry(0.165, 10, 8), ironMat, { pos: [0, -0.32, 0] });
    addMesh(bPivot, new THREE.CylinderGeometry(0.052, 0.064, 0.07, 8), brassMat, { pos: [0, -0.16, 0] });
    // Sparkling bomb fuse tip
    addMesh(bPivot, new THREE.OctahedronGeometry(0.048, 0), flameMat, {
      pos: [s * 0.05, -0.1, 0.03],
      noShadow: true,
    });
    bombs.push(bPivot);
  }

  return finalizeRig(
    root,
    2.65,
    (_u, ctx) => {
      const animT = ctx.animT;
      const wp = ctx.wingPhase * 0.45;
      const mb = ctx.moveBlend;
      const rec = smoothstep01(ctx.recoil);

      // Gentle buoyant hot-air balloon float & pitch
      airship.position.y = 0.25 + Math.sin(wp) * 0.14 + rec * 0.16;
      airship.rotation.x = 0.1 * mb + Math.sin(wp * 0.7) * 0.04 - rec * 0.14;
      airship.rotation.z = Math.cos(wp * 0.65) * 0.06;

      // Gondola & dangling iron bombs sway gently like pendulums!
      gondola.rotation.x = -0.08 * mb - Math.sin(wp * 0.7 - 0.5) * 0.08 + rec * 0.22;
      gondola.rotation.z = -Math.cos(wp * 0.65 - 0.4) * 0.09;

      bombs[0].rotation.z = 0.1 + Math.sin(animT * 3.4) * 0.16 + rec * 0.25;
      bombs[0].rotation.x = Math.cos(animT * 2.8) * 0.14;
      bombs[1].rotation.z = -0.1 - Math.sin(animT * 3.4 + 0.8) * 0.16 - rec * 0.25;
      bombs[1].rotation.x = Math.sin(animT * 2.8) * 0.14;

      // Flickering burner flame
      const flk = 0.85 + Math.sin(animT * 14.0) * 0.2 + rec * 0.35;
      burnerFlame.scale.set(1.0, flk, 1.0);
    },
    { baseScale: 1.0 }
  );
}

/* ==========================================================================
   9. LAVA HOUND (Flying, massive ~2.55u)
   Fearsome molten dark-basalt flying Lava Beast with glowing magma belly &
   spine cracks, horned volcanic head, and broad obsidian-and-lava wings
   flapping powerfully via u.wingPhase!
   ========================================================================== */

function buildLavaHoundRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const basaltMat = makeMat(pal.basalt, { roughness: 0.86, metalness: 0.14, flatShading: true });
  const obsidianMat = makeMat(pal.obsidian, { roughness: 0.48, metalness: 0.36, flatShading: true });
  const teamPlateMat = makeMat(pal.teamDark, { roughness: 0.56, metalness: 0.25, flatShading: true });
  const magmaMat = makeMat(0xff6b00, {
    roughness: 0.18,
    emissive: 0xff4500,
    emissiveIntensity: 1.85,
  });
  const magmaBrightMat = makeMat(0xffe066, {
    roughness: 0.12,
    emissive: 0xffaa00,
    emissiveIntensity: 2.2,
  });
  const wingMemMat = makeMat(pal.isPlayer ? 0xea580c : 0xdc2626, {
    roughness: 0.35,
    emissive: 0xb91c1c,
    emissiveIntensity: 0.9,
    doubleSided: true,
    flatShading: true,
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 1.18, 0);
  root.add(bodyGroup);

  // Massive Glowing Magma Core Belly + Craggy Basalt Armor Plates
  addMesh(bodyGroup, new THREE.IcosahedronGeometry(0.66, 1), magmaMat, {
    scale: [1.05, 0.92, 1.24],
    noShadow: true,
  });
  // Craggy dark basalt dorsal & flank armor boulders exposing glowing magma seams!
  addMesh(bodyGroup, new THREE.DodecahedronGeometry(0.64, 0), basaltMat, {
    pos: [0, 0.18, 0.08],
    scale: [1.08, 0.82, 1.18],
  });
  addMesh(bodyGroup, new THREE.DodecahedronGeometry(0.46, 0), obsidianMat, {
    pos: [0, 0.16, -0.45],
    scale: [0.95, 0.85, 1.05],
  });
  for (const s of [-1, 1]) {
    addMesh(bodyGroup, new THREE.DodecahedronGeometry(0.32, 0), teamPlateMat, {
      pos: [s * 0.54, 0.18, 0.25],
      scale: [0.85, 0.9, 1.05],
    });
  }

  // Jagged Glowing Volcanic Spine Ridges along back
  for (let i = 0; i < 4; i++) {
    addMesh(bodyGroup, new THREE.ConeGeometry(0.12 - i * 0.015, 0.34 - i * 0.03, 5), i % 2 === 0 ? obsidianMat : magmaMat, {
      pos: [0, 0.68 - i * 0.04, 0.32 - i * 0.32],
      rot: [-0.28, 0, 0],
    });
  }

  // Muscular Hanging Volcanic Limbs with glowing magma joints
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.45, -0.32, 0.12);
    bodyGroup.add(leg);
    addMesh(leg, new THREE.DodecahedronGeometry(0.22, 0), basaltMat, { pos: [0, -0.14, 0] });
    addMesh(leg, new THREE.ConeGeometry(0.1, 0.26, 5), obsidianMat, {
      pos: [0, -0.38, 0.05],
      rot: [Math.PI - 0.25, 0, 0],
    });
    legs.push(leg);
  }

  // Broad Fierce Horned Volcanic Head + Articulated Magma Jaw!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.22, 0.78);
  bodyGroup.add(headGroup);

  addMesh(headGroup, new THREE.DodecahedronGeometry(0.42, 0), basaltMat, {
    scale: [1.14, 0.92, 1.08],
  });
  addMesh(headGroup, new THREE.BoxGeometry(0.56, 0.26, 0.46), obsidianMat, {
    pos: [0, -0.02, 0.24],
  });
  for (const s of [-1, 1]) {
    // Blazing molten eyes
    addMesh(headGroup, new THREE.SphereGeometry(0.085, 8, 6), magmaBrightMat, {
      pos: [s * 0.2, 0.08, 0.32],
      scale: [1.1, 0.7, 0.6],
      noShadow: true,
    });
    // Massive curved volcanic horns!
    const hornGeo = makeTube(
      [
        [s * 0.22, 0.24, 0.02],
        [s * 0.42, 0.46, -0.12],
        [s * 0.48, 0.66, -0.34],
        [s * 0.38, 0.82, -0.46],
      ],
      0.085,
      10,
      6
    );
    addMesh(headGroup, hornGeo, obsidianMat);
    addMesh(headGroup, new THREE.ConeGeometry(0.068, 0.22, 5), magmaMat, {
      pos: [s * 0.36, 0.88, -0.5],
      rot: [-0.55, 0, s * 0.3],
      noShadow: true,
    });
  }
  // Glowing inner magma throat + articulated snapping rocky jaw
  addMesh(headGroup, new THREE.SphereGeometry(0.22, 8, 6), magmaBrightMat, {
    pos: [0, -0.12, 0.22],
    scale: [1.0, 0.55, 1.0],
    noShadow: true,
  });
  const lowerJaw = new THREE.Group();
  lowerJaw.position.set(0, -0.16, 0.06);
  headGroup.add(lowerJaw);
  addMesh(lowerJaw, new THREE.BoxGeometry(0.46, 0.14, 0.42), basaltMat, { pos: [0, -0.05, 0.22] });
  for (const s of [-1, 1]) {
    addMesh(lowerJaw, new THREE.ConeGeometry(0.045, 0.14, 5), magmaBrightMat, {
      pos: [s * 0.15, 0.06, 0.36],
      noShadow: true,
    });
  }
  lowerJaw.rotation.x = 0.26;

  // Broad Articulated Obsidian-and-Lava Wings!
  function makeLavaWing(side) {
    const inner = new THREE.Group();
    inner.position.set(side * 0.56, 0.28, 0.1);
    bodyGroup.add(inner);

    addMesh(inner, new THREE.CapsuleGeometry(0.11, 0.56, 4, 7), obsidianMat, {
      pos: [side * 0.32, 0.16, -0.06],
      rot: [0.1, 0, -side * 1.1],
    });
    const innerMem = makeBeveledShape(
      [
        [0, 0.06],
        [side * 0.64, 0.3],
        [side * 0.56, -0.44],
        [0, -0.46],
      ],
      0.032,
      0.008
    );
    addMesh(inner, innerMem, wingMemMat, { pos: [0, 0.02, -0.08], rot: [0.18, 0, 0] });

    const outer = new THREE.Group();
    outer.position.set(side * 0.62, 0.3, -0.1);
    inner.add(outer);

    addMesh(outer, new THREE.ConeGeometry(0.065, 0.24, 5), obsidianMat, {
      pos: [side * 0.04, 0.12, 0.08],
      rot: [0.5, 0, -side * 0.25],
    });
    addMesh(
      outer,
      makeTube(
        [
          [0, 0, 0],
          [side * 0.55, 0.18, -0.12],
          [side * 0.92, 0.04, -0.26],
        ],
        0.056,
        8,
        6
      ),
      obsidianMat
    );
    const outerMem = makeBeveledShape(
      [
        [0, 0.04],
        [side * 0.9, 0.06],
        [side * 0.72, -0.48],
        [side * 0.38, -0.36],
        [side * 0.22, -0.6],
        [0, -0.48],
      ],
      0.028,
      0.008
    );
    addMesh(outer, outerMem, wingMemMat, { pos: [0, 0, -0.14], rot: [0.22, -side * 0.14, 0] });

    inner.rotation.z = side * 0.28;
    outer.rotation.z = -side * 0.22;
    return { inner, outer };
  }
  const leftWing = makeLavaWing(1);
  const rightWing = makeLavaWing(-1);

  return finalizeRig(
    root,
    2.55,
    (_u, ctx) => {
      const wp = ctx.wingPhase * 0.72;
      const mb = ctx.moveBlend;
      const animT = ctx.animT;
      const rec = smoothstep01(ctx.recoil);
      const flap = Math.sin(wp);
      const flapLag = Math.sin(wp - 0.7);

      // Powerful heavy volcanic wingbeats!
      leftWing.inner.rotation.z = 0.14 + flap * 0.62;
      leftWing.inner.rotation.y = -0.12 + Math.cos(wp) * 0.18;
      leftWing.outer.rotation.z = -0.18 + flapLag * 0.48;

      rightWing.inner.rotation.z = -0.14 - flap * 0.62;
      rightWing.inner.rotation.y = 0.12 - Math.cos(wp) * 0.18;
      rightWing.outer.rotation.z = 0.18 - flapLag * 0.48;

      bodyGroup.position.y = 1.18 - flap * 0.14;
      bodyGroup.rotation.x = 0.06 + 0.1 * mb + Math.cos(wp) * 0.07 - rec * 0.2;
      legs[0].rotation.x = 0.14 + flap * 0.16;
      legs[1].rotation.x = 0.14 + flap * 0.16;

      headGroup.rotation.x = -rec * 0.22;
      lowerJaw.rotation.x = 0.2 + rec * 0.68 + Math.max(0, Math.sin(animT * 2.5)) * 0.08;

      const glow = 0.5 + 0.5 * Math.sin(animT * 4.5);
      TEMP_COLOR.lerpColors(COLOR_LAVA_LOW, COLOR_LAVA_HIGH, glow * 0.45 + rec * 0.55);
      ctx.setDynEmissive(magmaMat, TEMP_COLOR, 1.7 + glow * 0.5 + rec * 1.3);
    },
    { baseScale: 1.0 }
  );
}

/* ==========================================================================
   10. LAVA PUP (Flying, ~1.10u)
   Fierce miniature glowing magma imp with fast fluttering flame wings!
   ========================================================================== */

function buildLavaPupRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const basaltMat = makeMat(pal.basalt, { roughness: 0.82, metalness: 0.14, flatShading: true });
  const teamPlateMat = makeMat(pal.teamMain, { roughness: 0.52, metalness: 0.22, flatShading: true });
  const magmaMat = makeMat(0xff7700, {
    roughness: 0.18,
    emissive: 0xff4500,
    emissiveIntensity: 2.0,
  });
  const flameWingMat = makeMat(0xffae00, {
    roughness: 0.2,
    emissive: 0xff5500,
    emissiveIntensity: 1.75,
    doubleSided: true,
    flatShading: true,
  });
  const eyeMat = makeMat(0xfffbeb, {
    roughness: 0.1,
    emissive: 0xfef08a,
    emissiveIntensity: 2.3,
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.54, 0);
  root.add(bodyGroup);

  // Compact glowing basalt-and-magma body
  addMesh(bodyGroup, new THREE.IcosahedronGeometry(0.24, 0), magmaMat, {
    scale: [1.0, 0.95, 1.15],
    noShadow: true,
  });
  addMesh(bodyGroup, new THREE.DodecahedronGeometry(0.22, 0), basaltMat, {
    pos: [0, 0.08, -0.02],
    scale: [1.05, 0.78, 1.05],
  });
  addMesh(bodyGroup, new THREE.TorusGeometry(0.18, 0.032, 5, 10), teamPlateMat, {
    pos: [0, -0.08, 0.05],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Fierce tiny horned volcanic head
  const head = new THREE.Group();
  head.position.set(0, 0.18, 0.22);
  bodyGroup.add(head);
  addMesh(head, new THREE.DodecahedronGeometry(0.18, 0), basaltMat);
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.SphereGeometry(0.044, 6, 6), eyeMat, {
      pos: [s * 0.08, 0.04, 0.14],
      noShadow: true,
    });
    addMesh(head, new THREE.ConeGeometry(0.042, 0.18, 5), basaltMat, {
      pos: [s * 0.13, 0.16, -0.04],
      rot: [-0.45, 0, -s * 0.45],
    });
  }

  // Fiery stinger tail
  const tail = new THREE.Group();
  tail.position.set(0, -0.04, -0.24);
  bodyGroup.add(tail);
  addMesh(tail, new THREE.ConeGeometry(0.07, 0.28, 5), flameWingMat, {
    pos: [0, 0.02, -0.14],
    rot: [-Math.PI * 0.5, 0, 0],
    noShadow: true,
  });

  // Fast fluttering flame wings!
  function makePupWing(side) {
    const w = new THREE.Group();
    w.position.set(side * 0.18, 0.14, -0.04);
    bodyGroup.add(w);
    const wingGeo = makeBeveledShape(
      [
        [0, 0.04],
        [side * 0.34, 0.24],
        [side * 0.5, 0.08],
        [side * 0.34, -0.14],
        [side * 0.16, -0.06],
        [0, -0.18],
      ],
      0.018,
      0.005
    );
    addMesh(w, wingGeo, flameWingMat, { pos: [0, 0, -0.04], rot: [0.16, -side * 0.16, 0], noShadow: true });
    return w;
  }
  const leftWing = makePupWing(1);
  const rightWing = makePupWing(-1);

  return finalizeRig(
    root,
    1.1,
    (_u, ctx) => {
      const wp = ctx.wingPhase * 1.75;
      const mb = ctx.moveBlend;
      const rec = smoothstep01(ctx.recoil);
      const flap = Math.sin(wp);

      leftWing.rotation.z = 0.15 + flap * 0.82;
      rightWing.rotation.z = -0.15 - flap * 0.82;
      bodyGroup.position.y = 0.54 - flap * 0.075;
      bodyGroup.rotation.x = 0.12 + 0.16 * mb - rec * 0.36;
      tail.rotation.x = flap * 0.32;
    },
    { baseScale: 1.16 }
  );
}

/* ==========================================================================
   11. MEGA MINION (Flying, ~1.95u)
   Heavily armored dark-iron plated flying gargoyle with visored iron helmet,
   shoulder plates, metallic claws, and strong armored wings!
   ========================================================================== */

function buildMegaMinionRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const ironMat = makeMat(pal.darkIron, { roughness: 0.28, metalness: 0.88 });
  const steelMat = makeMat(pal.steel, { roughness: 0.2, metalness: 0.92 });
  const skinMat = makeMat(pal.isPlayer ? 0x1e3a8a : 0x7f1d1d, { roughness: 0.52, metalness: 0.18 });
  const teamPlateMat = makeMat(pal.teamMain, { roughness: 0.42, metalness: 0.45 });
  const wingMemMat = makeMat(pal.isPlayer ? 0x2563eb : 0xdc2626, {
    roughness: 0.42,
    metalness: 0.24,
    doubleSided: true,
  });
  const eyeGlowMat = makeMat(0x7dd3fc, {
    roughness: 0.1,
    emissive: pal.isPlayer ? 0x38bdf8 : 0xfacc15,
    emissiveIntensity: 2.0,
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.92, 0);
  root.add(bodyGroup);

  // Broad muscular armored torso + riveted dark-iron breastplate
  addMesh(bodyGroup, new THREE.SphereGeometry(0.36, 10, 8), skinMat, {
    pos: [0, 0.04, 0],
    scale: [1.14, 1.0, 0.92],
  });
  addMesh(bodyGroup, new THREE.CylinderGeometry(0.38, 0.28, 0.48, 8), ironMat, {
    pos: [0, 0.04, 0.04],
    scale: [1.08, 1.0, 0.9],
  });
  addMesh(bodyGroup, new THREE.BoxGeometry(0.24, 0.34, 0.08), teamPlateMat, {
    pos: [0, 0.04, 0.35],
  });
  addMesh(bodyGroup, new THREE.TorusGeometry(0.28, 0.04, 6, 10), steelMat, {
    pos: [0, -0.2, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Armored Greave Legs with iron talons
  for (const s of [-1, 1]) {
    addMesh(bodyGroup, new THREE.CapsuleGeometry(0.088, 0.26, 4, 8), ironMat, {
      pos: [s * 0.18, -0.44, -0.04],
      rot: [0.36, 0, s * 0.1],
    });
    for (let c = -1; c <= 1; c++) {
      addMesh(bodyGroup, new THREE.ConeGeometry(0.028, 0.13, 5), steelMat, {
        pos: [s * 0.18 + c * 0.04, -0.6, 0.06],
        rot: [1.15, 0, 0],
      });
    }
    // Massive Spiked Iron Shoulder Pauldrons!
    addMesh(bodyGroup, new THREE.SphereGeometry(0.21, 8, 6), ironMat, {
      pos: [s * 0.44, 0.24, 0.02],
      scale: [1.15, 0.85, 1.05],
    });
    addMesh(bodyGroup, new THREE.TorusGeometry(0.18, 0.028, 5, 10), teamPlateMat, {
      pos: [s * 0.44, 0.22, 0.02],
      rot: [Math.PI * 0.5, s * 0.4, 0],
    });
    addMesh(bodyGroup, new THREE.ConeGeometry(0.055, 0.2, 5), steelMat, {
      pos: [s * 0.54, 0.36, 0.02],
      rot: [0, 0, -s * 0.65],
    });
  }

  // Iconic Visored Dark-Iron Knight Helmet + Glowing Eyes + Twin Heavy Horns!
  const head = new THREE.Group();
  head.position.set(0, 0.48, 0.08);
  bodyGroup.add(head);

  addMesh(head, new THREE.CylinderGeometry(0.25, 0.27, 0.44, 8), ironMat, { pos: [0, 0.06, 0] });
  addMesh(head, new THREE.SphereGeometry(0.255, 10, 8), ironMat, {
    pos: [0, 0.22, 0],
    scale: [1.02, 0.72, 1.04],
  });
  // Visor brow crest + glowing eyes peering through visor slit
  addMesh(head, new THREE.BoxGeometry(0.46, 0.08, 0.14), steelMat, { pos: [0, 0.13, 0.22] });
  addMesh(head, new THREE.BoxGeometry(0.36, 0.1, 0.08), makeMat(0x090b10, { roughness: 0.95 }), {
    pos: [0, 0.04, 0.24],
  });
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.SphereGeometry(0.05, 6, 6), eyeGlowMat, {
      pos: [s * 0.095, 0.045, 0.275],
      scale: [1.3, 0.65, 0.5],
      noShadow: true,
    });
    // Heavy curved iron helmet horns
    addMesh(
      head,
      makeTube(
        [
          [s * 0.2, 0.22, 0.0],
          [s * 0.38, 0.36, 0.06],
          [s * 0.42, 0.54, 0.14],
        ],
        0.056,
        8,
        6
      ),
      steelMat
    );
  }

  // Oversized Armored Gauntlets with Gleaming Metallic Steel Claws!
  function makeArmoredArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.44, 0.14, 0.08);
    bodyGroup.add(arm);

    addMesh(arm, new THREE.CapsuleGeometry(0.095, 0.32, 4, 8), ironMat, {
      pos: [side * 0.04, -0.1, 0.18],
      rot: [1.05, 0, -side * 0.14],
    });
    // Heavy armored gauntlet cuff
    addMesh(arm, new THREE.CylinderGeometry(0.115, 0.1, 0.2, 8), teamPlateMat, {
      pos: [side * 0.04, -0.18, 0.34],
      rot: [Math.PI * 0.45, 0, 0],
    });
    // 3 Razor Metallic Claws
    for (let c = -1; c <= 1; c++) {
      addMesh(arm, new THREE.ConeGeometry(0.032, 0.22, 4), steelMat, {
        pos: [side * 0.04 + c * 0.058, -0.2, 0.5],
        rot: [Math.PI * 0.54, 0, c * 0.14],
      });
    }
    return arm;
  }
  const leftArm = makeArmoredArm(1);
  const rightArm = makeArmoredArm(-1);

  // Strong Armored Wings (iron leading struts + angular wing membranes)
  function makeArmoredWing(side) {
    const w = new THREE.Group();
    w.position.set(side * 0.32, 0.22, -0.22);
    bodyGroup.add(w);

    addMesh(
      w,
      makeTube(
        [
          [0, 0, 0],
          [side * 0.48, 0.34, -0.1],
          [side * 0.96, 0.2, -0.22],
        ],
        0.046,
        10,
        6
      ),
      ironMat
    );
    addMesh(w, new THREE.ConeGeometry(0.048, 0.2, 5), steelMat, {
      pos: [side * 0.48, 0.44, -0.06],
      rot: [0.3, 0, -side * 0.25],
    });
    const memGeo = makeBeveledShape(
      [
        [0, 0.04],
        [side * 0.48, 0.34],
        [side * 0.96, 0.2],
        [side * 0.78, -0.26],
        [side * 0.48, -0.16],
        [side * 0.32, -0.42],
        [0, -0.34],
      ],
      0.022,
      0.006
    );
    addMesh(w, memGeo, wingMemMat, { pos: [0, 0, -0.08], rot: [0.18, -side * 0.18, 0] });
    w.rotation.y = -side * 0.2;
    return w;
  }
  const leftWing = makeArmoredWing(1);
  const rightWing = makeArmoredWing(-1);

  return finalizeRig(
    root,
    1.95,
    (_u, ctx) => {
      const wp = ctx.wingPhase * 1.05;
      const mb = ctx.moveBlend;
      const rec = smoothstep01(ctx.recoil);
      const flap = Math.sin(wp);

      leftWing.rotation.z = 0.14 + flap * 0.72;
      leftWing.rotation.y = -0.2 + Math.cos(wp) * 0.2;
      rightWing.rotation.z = -0.14 - flap * 0.72;
      rightWing.rotation.y = 0.2 - Math.cos(wp) * 0.2;

      bodyGroup.position.y = 0.92 - flap * 0.11;
      bodyGroup.rotation.x = 0.12 + 0.14 * mb - rec * 0.3;

      // Heavy metallic claw swipe on recoil
      leftArm.rotation.x = -0.12 - rec * 0.8 + flap * 0.08;
      rightArm.rotation.x = -0.12 - rec * 0.8 - flap * 0.08;
      leftArm.rotation.y = -rec * 0.25;
      rightArm.rotation.y = rec * 0.25;
    },
    { baseScale: 1.02 }
  );
}

/* ==========================================================================
   12. TESLA (Building, ~2.35u)
   Octagonal timber trapdoor hatch + telescoping copper-and-iron Tesla Coil
   Spire with glowing electric sphere at the apex — smoothly slides DOWN
   underground inside the closed wooden hatch when u.hidden === true and pops
   UP crackling when u.hidden === false!
   ========================================================================== */

function buildTeslaRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const stoneMat = makeMat(pal.stoneDark, { roughness: 0.9, metalness: 0.05, flatShading: true });
  const woodMat = makeMat(pal.wood, { roughness: 0.76, metalness: 0.06 });
  const darkWoodMat = makeMat(pal.darkWood, { roughness: 0.84, metalness: 0.06 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.3, metalness: 0.88 });
  const copperMat = makeMat(pal.copper, { roughness: 0.24, metalness: 0.9 });
  const brassMat = makeMat(pal.brass, { roughness: 0.22, metalness: 0.9 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.48, metalness: 0.28 });
  const orbMat = makeMat(0xe0f7ff, {
    roughness: 0.1,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.1,
  });
  const arcMat = makeMat(0x67e8f9, {
    roughness: 0.15,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.75,
  });

  // Octagonal Stone & Timber Pit Rim (flush at y = 0)
  addMesh(root, new THREE.CylinderGeometry(0.96, 1.08, 0.22, 8), stoneMat, {
    pos: [0, 0.11, 0],
    rot: [0, Math.PI / 8, 0],
  });
  addMesh(root, new THREE.TorusGeometry(0.76, 0.1, 6, 8), darkWoodMat, {
    pos: [0, 0.24, 0],
    rot: [Math.PI * 0.5, 0, Math.PI / 8],
  });
  // Dark pit well interior
  addMesh(root, new THREE.CylinderGeometry(0.68, 0.68, 0.08, 8), makeMat(0x0c0e14, { roughness: 0.95 }), {
    pos: [0, 0.18, 0],
  });
  // 4 Team heraldic corner studs around rim
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(root, new THREE.BoxGeometry(0.18, 0.16, 0.18), teamMat, {
      pos: [Math.cos(a) * 0.82, 0.26, Math.sin(a) * 0.82],
      rot: [0, a, 0],
    });
  }

  // Twin Hinged Wooden Trapdoor Shutter Leaves (open cleanly when deployed, shut tight when hidden!)
  function makeDoorLeaf(side) {
    const hinge = new THREE.Group();
    hinge.position.set(side * 0.68, 0.26, 0);
    root.add(hinge);
    addMesh(hinge, new THREE.BoxGeometry(0.66, 0.08, 1.24), woodMat, {
      pos: [-side * 0.33, 0, 0],
    });
    // Iron hinge straps & rivets
    addMesh(hinge, new THREE.BoxGeometry(0.62, 0.1, 0.12), ironMat, {
      pos: [-side * 0.33, 0.01, 0.36],
    });
    addMesh(hinge, new THREE.BoxGeometry(0.62, 0.1, 0.12), ironMat, {
      pos: [-side * 0.33, 0.01, -0.36],
    });
    return hinge;
  }
  const leftDoor = makeDoorLeaf(1);
  const rightDoor = makeDoorLeaf(-1);

  // Telescoping Copper-and-Iron Tesla Coil Spire!
  const spire = new THREE.Group();
  spire.position.set(0, 0.22, 0);
  root.add(spire);

  // Heavy lower iron pedestal & tapered central core
  addMesh(spire, new THREE.CylinderGeometry(0.36, 0.48, 0.46, 8), ironMat, { pos: [0, 0.23, 0] });
  addMesh(spire, new THREE.CylinderGeometry(0.18, 0.3, 1.18, 10), darkWoodMat, { pos: [0, 0.96, 0] });
  // 4 Team-colored insulator fins
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const fin = new THREE.Group();
    fin.rotation.y = a;
    spire.add(fin);
    addMesh(fin, new THREE.BoxGeometry(0.08, 0.78, 0.22), teamMat, { pos: [0, 0.72, 0.28] });
  }
  // 4 Stacked Wound-Copper Coil Toroids
  for (let c = 0; c < 4; c++) {
    addMesh(spire, new THREE.TorusGeometry(0.35 - c * 0.035, 0.055, 6, 12), copperMat, {
      pos: [0, 0.62 + c * 0.24, 0],
      rot: [Math.PI * 0.5, 0, 0],
    });
  }
  // Brass emitter collar & Glowing Apex Electric Sphere!
  addMesh(spire, new THREE.TorusGeometry(0.24, 0.04, 6, 12), brassMat, {
    pos: [0, 1.62, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  const apexOrb = addMesh(spire, new THREE.IcosahedronGeometry(0.24, 1), orbMat, {
    pos: [0, 1.88, 0],
    noShadow: true,
    dynamic: true,
  });
  const arcRing1 = addMesh(spire, new THREE.TorusGeometry(0.38, 0.022, 5, 12), arcMat, {
    pos: [0, 1.88, 0],
    rot: [0.85, 0.4, 0],
    noShadow: true,
    dynamic: true,
  });
  const arcRing2 = addMesh(spire, new THREE.TorusGeometry(0.34, 0.018, 5, 12), orbMat, {
    pos: [0, 1.88, 0],
    rot: [-0.85, -0.5, 0.6],
    noShadow: true,
    dynamic: true,
  });

  // Start deployed by default so portraits show full crackling Tesla spire
  let smoothReveal = 1.0;

  return finalizeRig(
    root,
    2.35,
    (u, ctx) => {
      const animT = ctx.animT;
      const effDt = ctx.effDt;
      const flare = smoothstep01(ctx.recoil) * ctx.recoil;

      const targetReveal = u.hidden ? 0.0 : 1.0;
      const rate = effDt > 0 ? Math.min(1, effDt * 10.5) : 0;
      smoothReveal += (targetReveal - smoothReveal) * rate;
      const r = smoothstep01(smoothReveal);

      // Trapdoors swing smoothly open (first half of reveal) and close tightly when hidden!
      const doorOpen = smoothstep01(r * 1.45);
      leftDoor.rotation.z = -doorOpen * 1.92;
      rightDoor.rotation.z = doorOpen * 1.92;

      // Spire telescopes smoothly up out of pit (second half of reveal) & scales cleanly underground!
      const pop = smoothstep01((r - 0.12) / 0.88);
      spire.visible = pop > 0.02;
      spire.position.y = 0.22 - (1 - pop) * 1.55;
      spire.scale.set(0.35 + pop * 0.65, Math.max(0.05, pop), 0.35 + pop * 0.65);

      // Crackling electric apex sphere & spinning arc rings
      const orbPulse = (1.0 + Math.sin(animT * 11.0) * 0.08 + flare * 0.45) * Math.max(0.01, pop);
      apexOrb.scale.setScalar(orbPulse);
      arcRing1.visible = pop > 0.55;
      arcRing2.visible = pop > 0.55;
      arcRing1.rotation.x = animT * 4.6;
      arcRing1.rotation.y = animT * 3.4;
      arcRing2.rotation.z = -animT * 5.2;
      arcRing2.rotation.x = -animT * 3.1;

      TEMP_COLOR.lerpColors(COLOR_ELEC_IDLE, COLOR_ELEC_FLARE, flare);
      ctx.setDynEmissive(orbMat, TEMP_COLOR, (1.8 + flare * 2.4) * pop);
    },
    { baseScale: 1.0 }
  );
}

/* ==========================================================================
   13. MORTAR (Building, ~1.95u)
   Reinforced stone-and-timber gun pit holding a chunky angled cast-iron
   Siege Mortar Tube with brass band & stacked iron shells that recoils
   heavily on u.recoil!
   ========================================================================== */

function buildMortarRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const stoneMat = makeMat(pal.stone, { roughness: 0.88, metalness: 0.05, flatShading: true });
  const stoneDarkMat = makeMat(pal.stoneDark, { roughness: 0.92, metalness: 0.05, flatShading: true });
  const woodMat = makeMat(pal.wood, { roughness: 0.78, metalness: 0.06 });
  const darkWoodMat = makeMat(pal.darkWood, { roughness: 0.84, metalness: 0.06 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.3, metalness: 0.88 });
  const brassMat = makeMat(pal.brass, { roughness: 0.22, metalness: 0.9 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.5, metalness: 0.26 });

  // Reinforced Octagonal Stone & Timber Gun Pit (flush at y = 0)
  addMesh(root, new THREE.CylinderGeometry(1.02, 1.14, 0.26, 8), stoneDarkMat, {
    pos: [0, 0.13, 0],
    rot: [0, Math.PI / 8, 0],
  });
  addMesh(root, new THREE.CylinderGeometry(0.92, 0.98, 0.18, 8), stoneMat, {
    pos: [0, 0.32, 0],
    rot: [0, Math.PI / 8, 0],
  });
  addMesh(root, new THREE.CylinderGeometry(0.84, 0.86, 0.08, 12), woodMat, {
    pos: [0, 0.42, 0],
  });

  // 8 Timber Palisade Bollards & Team Heraldic Shield Plaques
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    addMesh(root, new THREE.CylinderGeometry(0.085, 0.1, 0.32, 6), darkWoodMat, {
      pos: [Math.cos(a) * 0.9, 0.48, Math.sin(a) * 0.9],
    });
  }
  for (const s of [-1, 1]) {
    addMesh(root, new THREE.BoxGeometry(0.1, 0.32, 0.44), teamMat, {
      pos: [s * 0.96, 0.46, 0],
    });
  }

  // Stacked Pyramid of Heavy Cast-Iron Mortar Shells beside the pit!
  addMesh(root, new THREE.SphereGeometry(0.13, 8, 6), ironMat, { pos: [-0.56, 0.55, -0.34] });
  addMesh(root, new THREE.SphereGeometry(0.13, 8, 6), ironMat, { pos: [-0.34, 0.55, -0.46] });
  addMesh(root, new THREE.SphereGeometry(0.13, 8, 6), ironMat, { pos: [-0.56, 0.55, -0.58] });
  addMesh(root, new THREE.SphereGeometry(0.13, 8, 6), ironMat, { pos: [-0.48, 0.75, -0.46] });

  // Heavy Timber Mortar Bed & Trunnion Cradle
  const cradle = new THREE.Group();
  cradle.position.set(0, 0.46, 0);
  root.add(cradle);

  addMesh(cradle, new THREE.BoxGeometry(0.82, 0.22, 0.98), darkWoodMat, { pos: [0, 0.11, 0.02] });
  for (const s of [-1, 1]) {
    addMesh(cradle, new THREE.BoxGeometry(0.14, 0.42, 0.68), woodMat, { pos: [s * 0.36, 0.34, 0.02] });
    addMesh(cradle, new THREE.CylinderGeometry(0.075, 0.075, 0.18, 8), ironMat, {
      pos: [s * 0.42, 0.48, 0.02],
      rot: [0, 0, Math.PI * 0.5],
    });
  }

  // Chunky Steep-Angled Cast-Iron Siege Mortar Tube!
  const tubePivot = new THREE.Group();
  tubePivot.position.set(0, 0.48, 0.02);
  tubePivot.rotation.x = 0.68; // Steep artillery lob elevation toward +Z
  cradle.add(tubePivot);

  const tubeSlide = new THREE.Group();
  tubePivot.add(tubeSlide);

  const mortarGeo = makeLathe(
    [
      [0.0, -0.22],
      [0.36, -0.2],
      [0.44, -0.05],
      [0.44, 0.22],
      [0.4, 0.62],
      [0.47, 0.78],
      [0.47, 0.94],
      [0.38, 0.98],
      [0.29, 0.96],
      [0.27, 0.5],
      [0.0, 0.5],
    ],
    14
  );
  addMesh(tubeSlide, mortarGeo, ironMat);

  // Gleaming Brass Muzzle Band, Breech Collar & Team Ring!
  addMesh(tubeSlide, new THREE.TorusGeometry(0.465, 0.048, 6, 14), brassMat, {
    pos: [0, 0.85, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(tubeSlide, new THREE.TorusGeometry(0.435, 0.036, 6, 14), brassMat, {
    pos: [0, 0.08, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(tubeSlide, new THREE.CylinderGeometry(0.425, 0.435, 0.2, 12), teamMat, {
    pos: [0, 0.38, 0],
  });

  return finalizeRig(
    root,
    1.95,
    (_u, ctx) => {
      const animT = ctx.animT;
      const kick = smoothstep01(ctx.recoil) * ctx.recoil;

      // Heavy recoil slam down along barrel axis + timber cradle compression!
      tubeSlide.position.y = -kick * 0.36;
      tubePivot.rotation.x = 0.68 - kick * 0.22 + Math.sin(animT * 1.6) * 0.015;
      cradle.position.y = 0.46 - kick * 0.07;
      cradle.scale.set(1.0 + kick * 0.08, 1.0 - kick * 0.1, 1.0 + kick * 0.08);
    },
    { baseScale: 1.0 }
  );
}

/* ==========================================================================
   14. X-BOW (Building, ~2.05u)
   Heavy oak-and-stone turntable platform mounting a massive Royal Rapid-Fire
   Siege Crossbow with huge recurve steel prods, glowing bolt track, and
   rapid oscillating bowstring recoil!
   ========================================================================== */

function buildXbowRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const stoneMat = makeMat(pal.stoneDark, { roughness: 0.9, metalness: 0.05, flatShading: true });
  const woodMat = makeMat(pal.wood, { roughness: 0.74, metalness: 0.08 });
  const darkWoodMat = makeMat(pal.darkWood, { roughness: 0.82, metalness: 0.08 });
  const steelMat = makeMat(pal.steel, { roughness: 0.2, metalness: 0.92 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.3, metalness: 0.88 });
  const brassMat = makeMat(pal.brass, { roughness: 0.22, metalness: 0.9 });
  const goldMat = makeMat(pal.gold, { roughness: 0.2, metalness: 0.92 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.48, metalness: 0.26 });
  const trackGlowMat = makeMat(pal.isPlayer ? 0x60a5fa : 0xfca5a5, {
    roughness: 0.18,
    emissive: pal.teamBright,
    emissiveIntensity: 1.35,
  });
  const stringMat = makeMat(pal.ivory, { roughness: 0.45, metalness: 0.1 });

  // Heavy Oak-and-Stone Turntable Platform (flush at y = 0)
  addMesh(root, new THREE.CylinderGeometry(1.0, 1.12, 0.24, 8), stoneMat, {
    pos: [0, 0.12, 0],
    rot: [0, Math.PI / 8, 0],
  });
  addMesh(root, new THREE.CylinderGeometry(0.88, 0.92, 0.16, 12), darkWoodMat, {
    pos: [0, 0.32, 0],
  });
  addMesh(root, new THREE.TorusGeometry(0.82, 0.048, 6, 14), ironMat, {
    pos: [0, 0.41, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Team heraldic deck panels
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(root, new THREE.BoxGeometry(0.28, 0.22, 0.12), teamMat, {
      pos: [Math.cos(a) * 0.88, 0.3, Math.sin(a) * 0.88],
      rot: [0, a, 0],
    });
  }

  // Swiveling Siege Crossbow Carriage
  const turret = new THREE.Group();
  turret.position.set(0, 0.44, 0);
  root.add(turret);

  // Heavy oak riser pedestal
  addMesh(turret, new THREE.CylinderGeometry(0.32, 0.42, 0.56, 8), woodMat, { pos: [0, 0.28, 0] });
  addMesh(turret, new THREE.TorusGeometry(0.36, 0.036, 6, 10), brassMat, {
    pos: [0, 0.54, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Main Crossbow Stock & Glowing Bolt Track
  const bowBody = new THREE.Group();
  bowBody.position.set(0, 0.72, 0.05);
  turret.add(bowBody);

  addMesh(bowBody, new THREE.BoxGeometry(0.34, 0.24, 1.54), darkWoodMat, { pos: [0, 0, 0.06] });
  addMesh(bowBody, new THREE.BoxGeometry(0.38, 0.14, 0.42), teamMat, { pos: [0, 0.04, -0.45] });
  // Glowing bolt track rail running down the spine
  addMesh(bowBody, new THREE.BoxGeometry(0.11, 0.06, 1.32), trackGlowMat, {
    pos: [0, 0.135, 0.16],
    noShadow: true,
  });
  // Top rapid-fire bolt hopper magazine & crank wheel
  addMesh(bowBody, new THREE.BoxGeometry(0.28, 0.28, 0.38), woodMat, { pos: [0, 0.26, -0.25] });
  addMesh(bowBody, new THREE.TorusGeometry(0.18, 0.028, 6, 10), goldMat, {
    pos: [0.22, 0.08, -0.42],
    rot: [0, Math.PI * 0.5, 0],
  });
  // Front iron stirrup & brass nose guard
  addMesh(bowBody, new THREE.TorusGeometry(0.18, 0.032, 6, 10), ironMat, {
    pos: [0, 0.02, 0.86],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Huge Recurve Steel Prods (Left & Right animated spring limbs!)
  function makeProd(side) {
    const prod = new THREE.Group();
    prod.position.set(side * 0.18, 0.06, 0.68);
    bowBody.add(prod);

    const limbGeo = makeTube(
      [
        [0, 0, 0],
        [side * 0.38, 0.02, -0.02],
        [side * 0.72, 0.02, -0.18],
        [side * 0.94, 0.02, -0.42],
      ],
      0.056,
      10,
      6
    );
    addMesh(prod, limbGeo, steelMat);
    addMesh(prod, new THREE.SphereGeometry(0.072, 8, 6), goldMat, {
      pos: [side * 0.94, 0.02, -0.42],
    });
    return prod;
  }
  const leftProd = makeProd(1);
  const rightProd = makeProd(-1);

  // Taut 2-Segment Rapid-Fire Bowstring + Gleaming Siege Bolt
  const leftString = addMesh(bowBody, new THREE.CylinderGeometry(0.014, 0.014, 1.0, 5), stringMat, {
    noShadow: true,
    dynamic: true,
  });
  const rightString = addMesh(bowBody, new THREE.CylinderGeometry(0.014, 0.014, 1.0, 5), stringMat, {
    noShadow: true,
    dynamic: true,
  });

  const bolt = new THREE.Group();
  bowBody.add(bolt);
  addMesh(bolt, new THREE.CylinderGeometry(0.026, 0.026, 0.88, 6), woodMat, {
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(bolt, new THREE.ConeGeometry(0.065, 0.22, 4), steelMat, {
    pos: [0, 0, 0.52],
    rot: [Math.PI * 0.5, Math.PI * 0.25, 0],
  });

  function updateXbowString(drawZ) {
    const tipX = 1.08;
    const tipZ = 0.26;
    const dz = drawZ - tipZ;
    const len = Math.sqrt(tipX * tipX + dz * dz);
    const angle = Math.atan2(dz, tipX);

    leftString.position.set(tipX * 0.5, 0.14, (tipZ + drawZ) * 0.5);
    leftString.scale.set(1, len, 1);
    leftString.rotation.set(0, -angle, Math.PI * 0.5);

    rightString.position.set(-tipX * 0.5, 0.14, (tipZ + drawZ) * 0.5);
    rightString.scale.set(1, len, 1);
    rightString.rotation.set(0, angle, Math.PI * 0.5);

    bolt.position.set(0, 0.18, drawZ + 0.44);
  }
  updateXbowString(-0.26);

  return finalizeRig(
    root,
    2.05,
    (_u, ctx) => {
      const animT = ctx.animT;
      const rec = smoothstep01(ctx.recoil);

      // Rapid-fire oscillating bowstring snap & steel prod flex!
      const snapWave = rec > 0.02 ? Math.sin(rec * Math.PI * 3.0) * 0.24 * rec : 0;
      const drawZ = -0.26 + rec * 0.34 + snapWave;
      updateXbowString(drawZ);

      const prodFlex = (drawZ + 0.26) * 0.28;
      leftProd.rotation.y = -prodFlex;
      rightProd.rotation.y = prodFlex;

      bowBody.position.z = 0.05 - rec * 0.11;
      bowBody.rotation.x = -rec * 0.06 + Math.sin(animT * 2.2) * 0.01;
    },
    { baseScale: 1.16 }
  );
}

/* ==========================================================================
   15. TOMBSTONE (Building, ~2.00u)
   Weathered mossy gothic gravestone monument with carved skull crest,
   cracked earth mound, and eerie glowing teal mist rings!
   ========================================================================== */

function buildTombstoneRig(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const earthMat = makeMat(0x3a2e25, { roughness: 0.94, metalness: 0.02, flatShading: true });
  const stoneMat = makeMat(pal.stone, { roughness: 0.88, metalness: 0.04, flatShading: true });
  const stoneDarkMat = makeMat(pal.stoneDark, { roughness: 0.92, metalness: 0.04, flatShading: true });
  const mossMat = makeMat(pal.moss, { roughness: 0.86, metalness: 0.02, flatShading: true });
  const boneMat = makeMat(pal.ivory, { roughness: 0.55, metalness: 0.04 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.56, metalness: 0.2 });
  const mistMat = makeMat(0x5eead4, {
    roughness: 0.2,
    emissive: 0x14b8a6,
    emissiveIntensity: 1.55,
    transparent: true,
    opacity: 0.62,
  });

  // Cracked Earth Mound & Mossy Stone Base (flush at y = 0)
  addMesh(root, new THREE.CylinderGeometry(0.84, 1.06, 0.28, 8), earthMat, { pos: [0, 0.14, 0] });
  addMesh(root, new THREE.BoxGeometry(1.18, 0.22, 0.72), stoneDarkMat, { pos: [0, 0.28, -0.06] });

  // Scattered mossy cobbles & spooky skeletal bones poking from the mound
  addMesh(root, new THREE.DodecahedronGeometry(0.22, 0), stoneDarkMat, {
    pos: [-0.62, 0.2, 0.36],
    scale: [1.2, 0.7, 1.0],
  });
  addMesh(root, new THREE.DodecahedronGeometry(0.18, 0), mossMat, {
    pos: [0.58, 0.22, 0.34],
    scale: [1.1, 0.65, 1.0],
  });
  addMesh(root, new THREE.CapsuleGeometry(0.032, 0.22, 4, 6), boneMat, {
    pos: [0.36, 0.26, 0.48],
    rot: [0.5, 0.2, -0.45],
  });

  // Weathered Gothic Gravestone Monument (subtly trembles on skeleton spawn!)
  const stoneGroup = new THREE.Group();
  stoneGroup.position.set(0, 0.34, -0.08);
  root.add(stoneGroup);

  const slabGeo = makeBeveledShape(
    [
      [-0.48, 0.0],
      [0.48, 0.0],
      [0.46, 0.96],
      [0.32, 1.32],
      [0.0, 1.54],
      [-0.32, 1.32],
      [-0.46, 0.96],
    ],
    0.26,
    0.035
  );
  addMesh(stoneGroup, slabGeo, stoneMat);

  // Team heraldic recessed rune border & mossy patches
  addMesh(stoneGroup, new THREE.BoxGeometry(0.68, 0.14, 0.3), teamMat, { pos: [0, 0.18, 0.01] });
  addMesh(stoneGroup, new THREE.DodecahedronGeometry(0.16, 0), mossMat, {
    pos: [-0.36, 0.94, 0.12],
    scale: [0.9, 1.2, 0.5],
  });
  addMesh(stoneGroup, new THREE.DodecahedronGeometry(0.13, 0), mossMat, {
    pos: [0.34, 0.48, 0.13],
    scale: [0.9, 0.85, 0.5],
  });

  // Carved 3D Skull Crest & Crossbones in relief on front face!
  addMesh(stoneGroup, new THREE.SphereGeometry(0.2, 10, 8), boneMat, {
    pos: [0, 0.92, 0.16],
    scale: [0.95, 1.04, 0.55],
  });
  addMesh(stoneGroup, new THREE.BoxGeometry(0.2, 0.12, 0.1), boneMat, { pos: [0, 0.74, 0.17] });
  for (const s of [-1, 1]) {
    addMesh(stoneGroup, new THREE.SphereGeometry(0.052, 6, 6), stoneDarkMat, {
      pos: [s * 0.072, 0.92, 0.24],
    });
    addMesh(stoneGroup, new THREE.CapsuleGeometry(0.028, 0.36, 4, 6), boneMat, {
      pos: [0, 0.56, 0.17],
      rot: [0, 0, s * 1.15],
    });
  }

  // Eerie Glowing Teal Mist Rings spiraling upward around the gravestone!
  const mistRing1 = addMesh(root, new THREE.TorusGeometry(0.74, 0.055, 6, 14), mistMat, {
    pos: [0, 0.42, 0.06],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
    dynamic: true,
  });
  const mistRing2 = addMesh(root, new THREE.TorusGeometry(0.58, 0.045, 6, 12), mistMat, {
    pos: [0, 0.82, 0.06],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
    dynamic: true,
  });

  return finalizeRig(
    root,
    2.0,
    (_u, ctx) => {
      const animT = ctx.animT;
      const surge = smoothstep01(ctx.recoil);

      // Eerie floating & slowly spiraling teal mist rings!
      const wave1 = (animT * 0.45) % 1.0;
      const wave2 = (animT * 0.45 + 0.5) % 1.0;

      mistRing1.position.y = 0.28 + wave1 * 1.15;
      mistRing1.scale.setScalar(1.0 + Math.sin(wave1 * Math.PI) * 0.22 + surge * 0.24);
      mistRing1.rotation.z = animT * 1.2;

      mistRing2.position.y = 0.28 + wave2 * 1.15;
      mistRing2.scale.setScalar(0.85 + Math.sin(wave2 * Math.PI) * 0.22 + surge * 0.24);
      mistRing2.rotation.z = -animT * 1.4;

      // Subtle spectral gravestone shudder on skeleton spawn
      stoneGroup.rotation.z = surge > 0.02 ? Math.sin(animT * 36) * 0.06 * surge : Math.sin(animT * 1.4) * 0.01;
      TEMP_COLOR.lerpColors(COLOR_MIST_IDLE, COLOR_MIST_SURGE, surge);
      ctx.setDynEmissive(mistMat, TEMP_COLOR, 1.35 + surge * 1.5);
    },
    { baseScale: 1.0 }
  );
}

/* ==========================================================================
   Public Extra Unit/Building Rig Factory (batched via batchHeroRig!)
   ========================================================================== */

export function buildExtraRangedRig(cardId, team = 'player') {
  let rig;
  switch (cardId) {
    case 'ice_wizard':
      rig = buildIceWizardRig(team);
      break;
    case 'electro_wizard':
      rig = buildElectroWizardRig(team);
      break;
    case 'witch':
      rig = buildWitchRig(team);
      break;
    case 'magic_archer':
      rig = buildMagicArcherRig(team);
      break;
    case 'sparky':
      rig = buildSparkyRig(team);
      break;
    case 'ice_spirit':
      rig = buildIceSpiritRig(team);
      break;
    case 'fire_spirits':
      rig = buildFireSpiritsRig(team);
      break;
    case 'balloon':
      rig = buildBalloonRig(team);
      break;
    case 'lava_hound':
      rig = buildLavaHoundRig(team);
      break;
    case 'lava_pup':
      rig = buildLavaPupRig(team);
      break;
    case 'mega_minion':
      rig = buildMegaMinionRig(team);
      break;
    case 'tesla':
      rig = buildTeslaRig(team);
      break;
    case 'mortar':
      rig = buildMortarRig(team);
      break;
    case 'xbow':
      rig = buildXbowRig(team);
      break;
    case 'tombstone':
      rig = buildTombstoneRig(team);
      break;
    default:
      rig = buildIceWizardRig(team);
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

/* ==========================================================================
   7 NEW 3D SPELL PORTRAIT DIORAMAS (buildExtraSpellProp)
   ========================================================================== */

function buildGoblinBarrelSpellProp(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const woodMat = makeMat(pal.wood, { roughness: 0.72, metalness: 0.08 });
  const darkWoodMat = makeMat(pal.darkWood, { roughness: 0.82, metalness: 0.06 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.28, metalness: 0.88 });
  const teamMat = makeMat(pal.teamBright, { roughness: 0.5, metalness: 0.2 });
  const goblinMat = makeMat(pal.goblinGreen, { roughness: 0.56, metalness: 0.06 });
  const goblinDarkMat = makeMat(pal.goblinDark, { roughness: 0.65, metalness: 0.06 });
  const eyeMat = makeMat(0xfef08a, {
    roughness: 0.15,
    emissive: 0xfacc15,
    emissiveIntensity: 1.5,
  });
  const sparkMat = makeMat(0xfffbeb, {
    roughness: 0.1,
    emissive: 0xff8800,
    emissiveIntensity: 2.4,
  });

  const barrel = new THREE.Group();
  barrel.position.set(0, 0.88, 0);
  barrel.rotation.set(0.28, -0.25, -0.22);
  root.add(barrel);

  // Plump lathed oak-stave war barrel
  const barrelGeo = makeLathe(
    [
      [0.0, -0.52],
      [0.36, -0.52],
      [0.44, -0.26],
      [0.48, 0.0],
      [0.44, 0.28],
      [0.36, 0.5],
      [0.32, 0.5],
      [0.32, 0.42],
      [0.0, 0.42],
    ],
    14
  );
  addMesh(barrel, barrelGeo, woodMat);
  // 3 Riveted Iron Barrel Hoops + Team Stripe
  addMesh(barrel, new THREE.TorusGeometry(0.42, 0.036, 6, 14), ironMat, {
    pos: [0, -0.34, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(barrel, new THREE.TorusGeometry(0.485, 0.04, 6, 14), teamMat, {
    pos: [0, 0.0, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(barrel, new THREE.TorusGeometry(0.42, 0.036, 6, 14), ironMat, {
    pos: [0, 0.34, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });

  // Popped wooden lid tilted ajar
  addMesh(barrel, new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10), darkWoodMat, {
    pos: [-0.22, 0.58, -0.14],
    rot: [-0.35, 0, 0.58],
  });

  // Mischievous Green Goblin Face peeking out!
  const gob = new THREE.Group();
  gob.position.set(0.05, 0.54, 0.08);
  barrel.add(gob);
  addMesh(gob, new THREE.SphereGeometry(0.22, 10, 8), goblinMat, { scale: [1.05, 0.94, 1.0] });
  addMesh(gob, new THREE.ConeGeometry(0.065, 0.16, 6), goblinDarkMat, {
    pos: [0, -0.02, 0.24],
    rot: [Math.PI * 0.52, 0, 0],
  });
  for (const s of [-1, 1]) {
    // Pointed goblin ears
    addMesh(gob, new THREE.ConeGeometry(0.072, 0.28, 5), goblinMat, {
      pos: [s * 0.28, 0.04, -0.02],
      rot: [0, 0, -s * 1.25],
    });
    // Gleaming mischievous yellow eyes
    addMesh(gob, new THREE.SphereGeometry(0.052, 8, 6), eyeMat, {
      pos: [s * 0.085, 0.05, 0.18],
      noShadow: true,
    });
  }

  // Coiled fuse & sparkling fiery star!
  addMesh(
    barrel,
    makeTube(
      [
        [0.24, 0.44, 0.16],
        [0.36, 0.62, 0.2],
        [0.44, 0.78, 0.14],
      ],
      0.024,
      8,
      5
    ),
    darkWoodMat
  );
  addMesh(barrel, new THREE.OctahedronGeometry(0.11, 0), sparkMat, {
    pos: [0.46, 0.82, 0.13],
    noShadow: true,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    addMesh(barrel, new THREE.OctahedronGeometry(0.042, 0), sparkMat, {
      pos: [0.46 + Math.cos(a) * 0.18, 0.84 + Math.sin(a) * 0.16, 0.16],
      noShadow: true,
    });
  }

  return { root };
}

function buildTheLogSpellProp() {
  const root = new THREE.Group();

  const barkMat = makeMat(0x5c361d, { roughness: 0.88, metalness: 0.04, flatShading: true });
  const woodCoreMat = makeMat(0xc49562, { roughness: 0.76, metalness: 0.04 });
  const steelMat = makeMat(0xd1d8e0, { roughness: 0.18, metalness: 0.92 });
  const ironMat = makeMat(0x2d343e, { roughness: 0.32, metalness: 0.86 });
  const trailMat = makeMat(0xf59e0b, {
    roughness: 0.2,
    emissive: 0xd97706,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: 0.62,
  });

  const logGroup = new THREE.Group();
  logGroup.position.set(0, 0.82, 0);
  logGroup.rotation.set(0.24, 0.42, -0.18);
  root.add(logGroup);

  // Heavy gnarled oak trunk
  addMesh(logGroup, new THREE.CylinderGeometry(0.36, 0.4, 1.56, 10), barkMat, {
    rot: [0, 0, Math.PI * 0.5],
  });
  // Cut wood-ring end caps
  for (const s of [-1, 1]) {
    addMesh(logGroup, new THREE.CylinderGeometry(0.32, 0.32, 0.04, 10), woodCoreMat, {
      pos: [s * 0.78, 0, 0],
      rot: [0, 0, Math.PI * 0.5],
    });
  }
  // Gnarled broken side branch stub
  addMesh(logGroup, new THREE.CylinderGeometry(0.11, 0.15, 0.34, 7), barkMat, {
    pos: [-0.26, 0.36, 0.12],
    rot: [0.35, 0, 0.45],
  });
  // 2 Riveted Iron Reinforcing Straps
  for (const x of [-0.46, 0.46]) {
    addMesh(logGroup, new THREE.TorusGeometry(0.385, 0.032, 6, 12), ironMat, {
      pos: [x, 0, 0],
      rot: [0, Math.PI * 0.5, 0],
    });
  }
  // Studded with 14 Gleaming Forged Steel Spikes!
  for (let i = 0; i < 14; i++) {
    const x = -0.6 + (i / 13) * 1.2;
    const a = i * 1.75;
    const spikeWrap = new THREE.Group();
    spikeWrap.position.set(x, 0, 0);
    spikeWrap.rotation.x = a;
    logGroup.add(spikeWrap);
    addMesh(spikeWrap, new THREE.CylinderGeometry(0.068, 0.078, 0.06, 6), ironMat, {
      pos: [0, 0.38, 0],
    });
    addMesh(spikeWrap, new THREE.ConeGeometry(0.064, 0.24, 5), steelMat, {
      pos: [0, 0.52, 0],
    });
  }

  // Dynamic kinetic rolling swooshes around the log
  for (let s = 0; s < 2; s++) {
    const arcGeo = makeTube(
      [
        [-0.65 + s * 0.2, -0.42, -0.45],
        [0.0, -0.46, -0.05],
        [0.65, -0.34, 0.45],
      ],
      0.028,
      10,
      6
    );
    addMesh(logGroup, arcGeo, trailMat, { noShadow: true });
  }

  return { root };
}

function buildZapSpellProp() {
  const root = new THREE.Group();

  const coreMat = makeMat(0xffffff, {
    roughness: 0.1,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.5,
  });
  const glowMat = makeMat(0x22d3ee, {
    roughness: 0.15,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.75,
    transparent: true,
    opacity: 0.58,
  });
  const ringMat = makeMat(0x67e8f9, {
    roughness: 0.15,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.9,
  });

  // Glowing electric shockwave rings at impact point
  addMesh(root, new THREE.TorusGeometry(0.72, 0.044, 6, 18), ringMat, {
    pos: [0, 0.18, 0],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });
  addMesh(root, new THREE.TorusGeometry(0.46, 0.032, 6, 14), coreMat, {
    pos: [0, 0.2, 0],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });
  addMesh(root, new THREE.IcosahedronGeometry(0.2, 0), coreMat, {
    pos: [0, 0.26, 0],
    noShadow: true,
  });

  // Dramatic Forked Cyan-White 3D Lightning Bolt striking downward!
  const mainPts = [
    [0.32, 1.76, -0.14],
    [-0.12, 1.32, 0.08],
    [0.24, 0.96, -0.04],
    [-0.14, 0.6, 0.06],
    [0.0, 0.22, 0.0],
  ];
  addMesh(root, makeTube(mainPts, 0.085, 12, 6), coreMat, { noShadow: true });
  addMesh(root, makeTube(mainPts, 0.145, 12, 6), glowMat, { noShadow: true });

  // Crackling side forks
  addMesh(
    root,
    makeTube(
      [
        [0.24, 0.96, -0.04],
        [0.54, 0.72, 0.14],
        [0.64, 0.42, 0.08],
      ],
      0.042,
      8,
      5
    ),
    ringMat,
    { noShadow: true }
  );
  addMesh(
    root,
    makeTube(
      [
        [-0.12, 1.32, 0.08],
        [-0.48, 1.06, -0.1],
        [-0.58, 0.74, 0.04],
      ],
      0.042,
      8,
      5
    ),
    ringMat,
    { noShadow: true }
  );

  // Hovering spark octahedrons
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    addMesh(root, new THREE.OctahedronGeometry(0.068, 0), coreMat, {
      pos: [Math.cos(a) * 0.66, 0.32 + (i % 3) * 0.24, Math.sin(a) * 0.56],
      noShadow: true,
    });
  }

  return { root };
}

function buildFreezeSpellProp() {
  const root = new THREE.Group();

  const crystalCoreMat = makeMat(0xe0f2fe, {
    roughness: 0.1,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.8,
    flatShading: true,
  });
  const crystalMat = makeMat(0x7dd3fc, {
    roughness: 0.12,
    metalness: 0.18,
    emissive: 0x0284c7,
    emissiveIntensity: 1.05,
    transparent: true,
    opacity: 0.78,
    flatShading: true,
  });
  const ringMat = makeMat(0xbae6fd, {
    roughness: 0.14,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.45,
  });

  // Frozen 6-pointed snowflake ring base
  addMesh(root, new THREE.TorusGeometry(0.76, 0.038, 6, 18), ringMat, {
    pos: [0, 0.22, 0],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    addMesh(root, new THREE.BoxGeometry(0.06, 0.04, 1.48), ringMat, {
      pos: [0, 0.22, 0],
      rot: [0, a, 0],
      noShadow: true,
    });
  }

  // Dramatic Jagged Translucent-Blue Cluster of 3D Frost Crystals!
  const shards = [
    [0.0, 0.94, 0.0, 0.05, 0.1, -0.06, 0.28, 1.42, crystalCoreMat],
    [-0.3, 0.72, 0.14, 0.24, 0.2, 0.34, 0.2, 1.04, crystalMat],
    [0.32, 0.74, 0.1, 0.18, -0.2, -0.36, 0.21, 1.08, crystalMat],
    [0.06, 0.68, -0.28, -0.32, 0.1, -0.1, 0.2, 0.98, crystalMat],
    [-0.24, 0.56, -0.22, -0.26, 0.3, 0.44, 0.16, 0.82, crystalMat],
    [0.28, 0.54, -0.2, -0.22, -0.3, -0.46, 0.16, 0.78, crystalMat],
    [0.02, 0.56, 0.32, 0.42, 0.0, 0.05, 0.17, 0.82, crystalMat],
  ];
  for (let i = 0; i < shards.length; i++) {
    const s = shards[i];
    addMesh(root, new THREE.OctahedronGeometry(s[6], 0), s[8], {
      pos: [s[0], s[1], s[2]],
      rot: [s[3], s[4], s[5]],
      scale: [0.78, s[7] / (s[6] * 2), 0.78],
      noShadow: true,
    });
  }

  return { root };
}

function buildPoisonSpellProp() {
  const root = new THREE.Group();

  const ironMat = makeMat(0x252a34, { roughness: 0.36, metalness: 0.84 });
  const brewMat = makeMat(0x4ade80, {
    roughness: 0.16,
    emissive: 0x16a34a,
    emissiveIntensity: 1.9,
  });
  const cloudMat = makeMat(0x22c55e, {
    roughness: 0.25,
    emissive: 0x15803d,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.58,
  });
  const bubbleMat = makeMat(0xbbf7d0, {
    roughness: 0.1,
    emissive: 0x22c55e,
    emissiveIntensity: 2.1,
    transparent: true,
    opacity: 0.82,
  });

  // Heavy Cast-Iron Alchemical Cauldron
  const pot = new THREE.Group();
  pot.position.set(0, 0.2, 0);
  root.add(pot);

  const potGeo = makeLathe(
    [
      [0.0, 0.0],
      [0.36, 0.02],
      [0.54, 0.22],
      [0.58, 0.48],
      [0.48, 0.72],
      [0.56, 0.82],
      [0.46, 0.84],
      [0.44, 0.68],
      [0.0, 0.68],
    ],
    14
  );
  addMesh(pot, potGeo, ironMat);
  // Glowing bubbling toxic green surface
  addMesh(pot, new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), brewMat, {
    pos: [0, 0.72, 0],
    noShadow: true,
  });

  // Swirling emerald toxic cloud & floating glowing poison spheres!
  addMesh(root, new THREE.TorusGeometry(0.68, 0.055, 6, 16), cloudMat, {
    pos: [0, 0.34, 0],
    rot: [Math.PI * 0.5, 0, 0],
    noShadow: true,
  });

  const bubbles = [
    [0.0, 1.14, 0.0, 0.24, cloudMat],
    [-0.24, 1.28, 0.12, 0.17, bubbleMat],
    [0.24, 1.24, 0.08, 0.19, cloudMat],
    [0.04, 1.48, -0.04, 0.14, bubbleMat],
    [-0.36, 1.06, -0.1, 0.12, bubbleMat],
    [0.38, 1.04, 0.14, 0.11, bubbleMat],
    [-0.12, 1.62, 0.08, 0.09, bubbleMat],
    [0.18, 1.56, -0.08, 0.08, bubbleMat],
  ];
  for (let i = 0; i < bubbles.length; i++) {
    const b = bubbles[i];
    addMesh(root, new THREE.SphereGeometry(b[3], 10, 8), b[4], {
      pos: [b[0], b[1], b[2]],
      noShadow: true,
    });
  }

  return { root };
}

function buildRageSpellProp() {
  const root = new THREE.Group();

  const glassMat = makeMat(0xf5d0fe, {
    roughness: 0.1,
    metalness: 0.15,
    transparent: true,
    opacity: 0.38,
  });
  const elixirMat = makeMat(0xe879f9, {
    roughness: 0.14,
    emissive: 0xc026d3,
    emissiveIntensity: 2.1,
  });
  const corkMat = makeMat(0x9c6644, { roughness: 0.86, metalness: 0.02 });
  const goldMat = makeMat(0xe5b339, { roughness: 0.2, metalness: 0.92 });
  const ringMat = makeMat(0xf0abfc, {
    roughness: 0.14,
    emissive: 0xd946ef,
    emissiveIntensity: 1.9,
  });

  // Swirling magenta-purple rage vortex rings orbiting the potion bottle!
  addMesh(root, new THREE.TorusGeometry(0.76, 0.042, 6, 18), ringMat, {
    pos: [0, 0.38, 0],
    rot: [Math.PI * 0.5 + 0.18, 0.1, 0],
    noShadow: true,
  });
  addMesh(root, new THREE.TorusGeometry(0.62, 0.036, 6, 16), elixirMat, {
    pos: [0, 0.84, 0],
    rot: [Math.PI * 0.5 - 0.22, -0.15, 0],
    noShadow: true,
  });
  addMesh(root, new THREE.TorusGeometry(0.48, 0.028, 6, 14), ringMat, {
    pos: [0, 1.32, 0],
    rot: [Math.PI * 0.5 + 0.16, 0.2, 0],
    noShadow: true,
  });

  // Iconic Round Glowing Rage Potion Bottle (tilted heroically!)
  const bottle = new THREE.Group();
  bottle.position.set(0, 0.86, 0);
  bottle.rotation.set(0.18, -0.2, -0.24);
  root.add(bottle);

  // Glowing inner magenta elixir core
  addMesh(bottle, new THREE.SphereGeometry(0.4, 12, 10), elixirMat, {
    pos: [0, -0.1, 0],
    noShadow: true,
  });
  // Translucent glossy round glass flask + neck
  addMesh(bottle, new THREE.SphereGeometry(0.46, 12, 10), glassMat, {
    pos: [0, -0.1, 0],
    noShadow: true,
  });
  addMesh(bottle, new THREE.CylinderGeometry(0.16, 0.18, 0.34, 10), glassMat, {
    pos: [0, 0.44, 0],
    noShadow: true,
  });
  addMesh(bottle, new THREE.TorusGeometry(0.19, 0.036, 6, 12), goldMat, {
    pos: [0, 0.58, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(bottle, new THREE.TorusGeometry(0.17, 0.028, 6, 12), goldMat, {
    pos: [0, 0.34, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Cork stopper
  addMesh(bottle, new THREE.CylinderGeometry(0.13, 0.11, 0.2, 8), corkMat, {
    pos: [0, 0.68, 0],
  });

  return { root };
}

function buildRocketSpellProp(team) {
  const pal = createPalette(team);
  const root = new THREE.Group();

  const redMat = makeMat(pal.rocketRed, { roughness: 0.36, metalness: 0.26 });
  const steelMat = makeMat(pal.steel, { roughness: 0.2, metalness: 0.9 });
  const ironMat = makeMat(pal.darkIron, { roughness: 0.3, metalness: 0.86 });
  const brassMat = makeMat(pal.brass, { roughness: 0.22, metalness: 0.92 });
  const teamMat = makeMat(pal.teamMain, { roughness: 0.42, metalness: 0.3 });
  const flameCoreMat = makeMat(0xfffbeb, {
    roughness: 0.1,
    emissive: 0xffb703,
    emissiveIntensity: 2.4,
  });
  const flameOuterMat = makeMat(0xff5500, {
    roughness: 0.2,
    emissive: 0xff3300,
    emissiveIntensity: 1.75,
    transparent: true,
    opacity: 0.72,
  });

  const rocket = new THREE.Group();
  rocket.position.set(0, 1.12, 0);
  rocket.rotation.set(0.28, 0.28, -0.46);
  rocket.scale.setScalar(0.84);
  root.add(rocket);

  // Sleek Brushed-Steel Fuselage + Red Conical Warhead Nose
  addMesh(rocket, new THREE.CylinderGeometry(0.26, 0.28, 0.92, 12), steelMat, { pos: [0, 0.0, 0] });
  addMesh(rocket, new THREE.ConeGeometry(0.28, 0.62, 12), redMat, { pos: [0, 0.76, 0] });
  addMesh(rocket, new THREE.ConeGeometry(0.08, 0.18, 8), steelMat, { pos: [0, 1.12, 0] });

  // Riveted Iron Seam Rings & Team Band
  addMesh(rocket, new THREE.TorusGeometry(0.275, 0.032, 6, 12), ironMat, {
    pos: [0, 0.44, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  addMesh(rocket, new THREE.CylinderGeometry(0.274, 0.278, 0.22, 12), teamMat, { pos: [0, 0.06, 0] });
  addMesh(rocket, new THREE.TorusGeometry(0.285, 0.034, 6, 12), brassMat, {
    pos: [0, -0.42, 0],
    rot: [Math.PI * 0.5, 0, 0],
  });
  // Exhaust nozzle bell
  addMesh(rocket, new THREE.CylinderGeometry(0.24, 0.3, 0.2, 10), ironMat, { pos: [0, -0.54, 0] });

  // 4 Swept Brass Stabilizing Tail Fins
  const finGeo = makeBeveledShape(
    [
      [0.24, 0.0],
      [0.54, -0.26],
      [0.48, -0.48],
      [0.24, -0.34],
    ],
    0.045,
    0.01
  );
  for (let i = 0; i < 4; i++) {
    const fw = new THREE.Group();
    fw.rotation.y = (i * Math.PI) / 2;
    addMesh(fw, finGeo, brassMat, { pos: [0, -0.14, 0] });
    rocket.add(fw);
  }

  // Blazing Exhaust Tail Cone & Trailing Embers!
  addMesh(rocket, new THREE.ConeGeometry(0.22, 0.58, 8), flameCoreMat, {
    pos: [0, -0.88, 0],
    rot: [Math.PI, 0, 0],
    noShadow: true,
  });
  addMesh(rocket, new THREE.ConeGeometry(0.32, 0.74, 8), flameOuterMat, {
    pos: [0, -0.94, 0],
    rot: [Math.PI, 0, 0],
    noShadow: true,
  });
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    addMesh(rocket, new THREE.OctahedronGeometry(0.065, 0), flameCoreMat, {
      pos: [Math.cos(a) * 0.24, -0.82 - (i % 3) * 0.14, Math.sin(a) * 0.24],
      noShadow: true,
    });
  }

  return { root };
}

export function buildExtraSpellProp(cardId, team = 'player') {
  switch (cardId) {
    case 'goblin_barrel':
      return buildGoblinBarrelSpellProp(team);
    case 'the_log':
      return buildTheLogSpellProp();
    case 'zap':
      return buildZapSpellProp();
    case 'freeze':
      return buildFreezeSpellProp();
    case 'poison':
      return buildPoisonSpellProp();
    case 'rage':
      return buildRageSpellProp();
    case 'rocket':
      return buildRocketSpellProp(team);
    default:
      return buildZapSpellProp();
  }
}
