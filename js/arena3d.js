/* ==========================================================================
   Chang Royale — 3D PBR Medieval Royal Battle Arena & Living Castles
   Three.js r170 environment lighting (Day & Night), stadium architecture,
   recessed flowing river & arched timber-stone bridges, surrounding castle
   ramparts/torches/pennants/forest, and 6 animated 3D Towers with live
   Princess Archers, Crowned Chang Kings, rising King Cannons & ruins.
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';
import { batchStaticByMaterial, batchHeroRig } from './optimize3d.js';

const GRID_HALF_X = 9.0;
const GRID_HALF_Z = 16.0;

function gridToWorldX(gx) {
  return gx - GRID_HALF_X;
}

function gridToWorldZ(gy) {
  return gy - GRID_HALF_Z;
}

function angleDiff(target, current) {
  let d = (target - current) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function easeOutCubic(x) {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ==========================================================================
   PART 1: ENVIRONMENT LIGHTING, SKY DOME & PROCEDURAL PMREM
   ========================================================================== */
function buildSkyTexture(mode) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 0, 512);
  if (mode === 'night') {
    g.addColorStop(0.0, '#050916');
    g.addColorStop(0.32, '#0c1630');
    g.addColorStop(0.56, '#1a284e');
    g.addColorStop(0.72, '#28365e');
    g.addColorStop(0.84, '#1b223d');
    g.addColorStop(1.0, '#0c1122');
  } else {
    g.addColorStop(0.0, '#2a6fd1');
    g.addColorStop(0.28, '#539be8');
    g.addColorStop(0.52, '#92c9f7');
    g.addColorStop(0.68, '#dcecfb');
    g.addColorStop(0.78, '#f6e7cb');
    g.addColorStop(1.0, '#8db17c');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  if (mode === 'night') {
    // Soft moon halo & crisp starfield in upper sky
    const halo = ctx.createRadialGradient(148, 128, 8, 148, 128, 92);
    halo.addColorStop(0, 'rgba(225, 238, 255, 0.42)');
    halo.addColorStop(0.35, 'rgba(140, 178, 255, 0.14)');
    halo.addColorStop(1, 'rgba(140, 178, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 512, 260);

    const rand = mulberry32(1904);
    for (let i = 0; i < 160; i++) {
      const sx = rand() * 512;
      const sy = rand() * 250;
      const sr = 0.6 + rand() * 1.4;
      const alpha = 0.25 + rand() * 0.72;
      ctx.fillStyle = `rgba(232, 242, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Warm sunlit horizon glow & soft wispy clouds
    const sunGlow = ctx.createRadialGradient(365, 220, 10, 365, 220, 165);
    sunGlow.addColorStop(0, 'rgba(255, 248, 220, 0.55)');
    sunGlow.addColorStop(0.45, 'rgba(255, 232, 178, 0.18)');
    sunGlow.addColorStop(1, 'rgba(255, 232, 178, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, 512, 400);

    const rand = mulberry32(3108);
    for (let i = 0; i < 16; i++) {
      const cx = rand() * 512;
      const cy = 120 + rand() * 155;
      const rx = 40 + rand() * 68;
      const ry = 8 + rand() * 14;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cg.addColorStop(0, 'rgba(255, 254, 248, 0.22)');
      cg.addColorStop(1, 'rgba(255, 254, 248, 0)');
      ctx.fillStyle = cg;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildProceduralEnvMap(renderer, mode) {
  if (!renderer) return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const isNight = mode === 'night';
  envScene.background = new THREE.Color(isNight ? 0x101a38 : 0x8cc2f2);

  const disposedGeos = [];
  const disposedMats = [];
  const addPanel = (geo, color, pos, rot) => {
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
    disposedGeos.push(geo);
    disposedMats.push(mat);
  };

  // Studio sky dome + key light panel + warm ground bounce + cool rim panel
  addPanel(
    new THREE.SphereGeometry(28, 16, 12),
    isNight ? 0x172448 : 0x9ad0fa,
    [0, 0, 0]
  );
  // Bright overhead sun/moon reflection panel for metallic specular pops
  addPanel(
    new THREE.PlaneGeometry(14, 14),
    isNight ? 0x9fc2ff : 0xfff6dc,
    [10, 15, 8],
    [Math.PI * 0.35, -Math.PI * 0.2, 0]
  );
  // Secondary rim reflection strip
  addPanel(
    new THREE.PlaneGeometry(16, 8),
    isNight ? 0xff9a44 : 0xcce8ff,
    [-12, 7, -10],
    [0, Math.PI * 0.28, 0]
  );
  // Warm turf/torch lower bounce
  addPanel(
    new THREE.PlaneGeometry(36, 36),
    isNight ? 0x2a1f1a : 0x5c8042,
    [0, -10, 0],
    [-Math.PI / 2, 0, 0]
  );

  const rt = pmrem.fromScene(envScene, 0.04);
  for (const g of disposedGeos) g.dispose();
  for (const m of disposedMats) m.dispose();
  pmrem.dispose();
  return rt.texture;
}

export function createEnvironmentLighting(scene, renderer) {
  if (renderer && renderer.shadowMap) {
    renderer.shadowMap.enabled = false;
  }

  const daySkyTex = buildSkyTexture('day');
  const nightSkyTex = buildSkyTexture('night');
  const dayEnvMap = buildProceduralEnvMap(renderer, 'day');
  const nightEnvMap = buildProceduralEnvMap(renderer, 'night');

  // Rich sky dome backdrop
  const skyGeo = new THREE.SphereGeometry(118, 16, 12);
  const skyMat = new THREE.MeshBasicMaterial({
    map: daySkyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'royalSkyDome';
  scene.add(skyDome);

  // Hemisphere ambient fill
  const hemiLight = new THREE.HemisphereLight(0xbbe0ff, 0x4b6e35, 1.05);
  hemiLight.position.set(0, 35, 0);
  scene.add(hemiLight);

  // Primary golden directional sun (no heavy real-time shadowMap double-pass; baked contact shadows ground castles & units!)
  const sunLight = new THREE.DirectionalLight(0xfff1d2, 2.15);
  sunLight.position.set(13, 28, 12);
  sunLight.castShadow = false;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Cool rim directional light for sharp 3D silhouette separation
  const rimLight = new THREE.DirectionalLight(0xa4d2ff, 0.72);
  rimLight.position.set(-16, 16, -18);
  scene.add(rimLight);

  function applyTheme(theme) {
    const isNight = theme === 'night' || theme === 'ink' || theme === 'dark';
    scene.userData.arenaTheme = isNight ? 'night' : 'day';

    if (isNight) {
      skyMat.map = nightSkyTex;
      skyMat.needsUpdate = true;
      scene.background = new THREE.Color(0x0c1328);
      scene.fog = new THREE.FogExp2(0x0d152b, 0.0082);
      if (nightEnvMap) scene.environment = nightEnvMap;
      if ('environmentIntensity' in scene) scene.environmentIntensity = 0.75;

      hemiLight.color.setHex(0x5272b8);
      hemiLight.groundColor.setHex(0x1f2438);
      hemiLight.intensity = 0.62;

      sunLight.color.setHex(0xa8c6ff);
      sunLight.intensity = 1.35;
      sunLight.position.set(-11, 26, -10);

      rimLight.color.setHex(0xffa452);
      rimLight.intensity = 0.78;
      rimLight.position.set(16, 13, 14);
    } else {
      skyMat.map = daySkyTex;
      skyMat.needsUpdate = true;
      scene.background = new THREE.Color(0x98c9f2);
      scene.fog = new THREE.FogExp2(0xc4dff2, 0.0052);
      if (dayEnvMap) scene.environment = dayEnvMap;
      if ('environmentIntensity' in scene) scene.environmentIntensity = 0.95;

      hemiLight.color.setHex(0xbbe0ff);
      hemiLight.groundColor.setHex(0x4b6e35);
      hemiLight.intensity = 0.96;

      sunLight.color.setHex(0xfff1d2);
      sunLight.intensity = 2.25;
      sunLight.position.set(13, 28, 12);

      rimLight.color.setHex(0xa4d2ff);
      rimLight.intensity = 0.72;
      rimLight.position.set(-16, 16, -18);
    }
  }

  applyTheme('day');

  return { sunLight, hemiLight, rimLight, applyTheme };
}

/* ==========================================================================
   PART 2: ARENA WORLD HELPERS (UV MAPPING, BRIDGES, STADIUM, NATURE)
   ========================================================================== */
function makeWorldTiledPlane(width, depth, centerX, centerZ, tileScaleX, tileScaleZ, segX = 1, segZ = 1) {
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wz = pos.getZ(i) + centerZ;
    uv.setXY(i, (wx + GRID_HALF_X) / tileScaleX, (wz + GRID_HALF_Z) / tileScaleZ);
  }
  uv.needsUpdate = true;
  return geo;
}

function setShadow(obj, cast = true, receive = true) {
  obj.castShadow = cast;
  obj.receiveShadow = receive;
  return obj;
}

function buildArchedBridge(centerX, shared) {
  const bridge = new THREE.Group();
  bridge.position.set(centerX, 0, 0);

  const halfW = 1.45;
  const fullW = halfW * 2;
  const spanZ = 2.36;

  // Stone masonry abutments at riverbanks (z = +/-1.12)
  const abutGeo = new THREE.BoxGeometry(fullW + 0.24, 0.96, 0.42);
  for (const sz of [-1.12, 1.12]) {
    const abut = setShadow(new THREE.Mesh(abutGeo, shared.stoneDarkMat));
    abut.position.set(0, -0.46, sz);
    bridge.add(abut);
  }

  // Twin arched stone underside piers resting in the river
  const pierGeo = new THREE.BoxGeometry(0.34, 0.95, 2.26);
  for (const sx of [-halfW + 0.22, halfW - 0.22]) {
    const pier = setShadow(new THREE.Mesh(pierGeo, shared.stoneMat));
    pier.position.set(sx, -0.52, 0);
    bridge.add(pier);
  }

  // Sculpted arched oak deck planks (9 cambered planks with slight seams)
  const plankCount = 9;
  const plankDepth = (spanZ - 0.14) / plankCount;
  const plankGeo = new THREE.BoxGeometry(fullW - 0.12, 0.11, plankDepth - 0.035);
  const rivetGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.04, 6);

  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount; // 0..1
    const z = (t - 0.5) * (spanZ - 0.12);
    const archPhase = (z / 1.18) * (Math.PI * 0.5);
    const y = 0.02 + Math.cos(archPhase) * 0.15;
    const pitch = Math.sin(archPhase) * 0.12;

    const plank = setShadow(new THREE.Mesh(plankGeo, shared.woodMat));
    plank.position.set(0, y, z);
    plank.rotation.x = pitch;
    bridge.add(plank);

    // Forged iron deck rivets on alternating planks
    if (i % 2 === 0) {
      for (const rx of [-halfW + 0.24, halfW - 0.24]) {
        const rivet = new THREE.Mesh(rivetGeo, shared.ironMat);
        rivet.position.set(rx, y + 0.055, z);
        bridge.add(rivet);
      }
    }
  }

  // Heavy side timber stringers + iron corner brackets
  const stringerGeo = new THREE.BoxGeometry(0.18, 0.22, spanZ + 0.14);
  const bracketGeo = new THREE.BoxGeometry(0.22, 0.25, 0.14);
  const postGeo = new THREE.BoxGeometry(0.20, 0.72, 0.20);
  const postCapGeo = new THREE.ConeGeometry(0.14, 0.14, 4);
  const railGeo = new THREE.BoxGeometry(0.10, 0.10, spanZ - 0.16);
  const midPostGeo = new THREE.BoxGeometry(0.14, 0.56, 0.14);
  const studGeo = new THREE.SphereGeometry(0.055, 8, 6);

  for (const side of [-1, 1]) {
    const sx = side * (halfW - 0.04);

    // Side beam
    const stringer = setShadow(new THREE.Mesh(stringerGeo, shared.woodDarkMat));
    stringer.position.set(sx, 0.08, 0);
    bridge.add(stringer);

    // Iron straps wrapping the stringer
    for (const bz of [-0.72, 0, 0.72]) {
      const br = setShadow(new THREE.Mesh(bracketGeo, shared.ironMat));
      br.position.set(sx, 0.08, bz);
      bridge.add(br);
    }

    // End posts with iron finials & gold rivets
    for (const pz of [-1.06, 1.06]) {
      const post = setShadow(new THREE.Mesh(postGeo, shared.woodDarkMat));
      post.position.set(sx, 0.38, pz);
      bridge.add(post);

      const cap = setShadow(new THREE.Mesh(postCapGeo, shared.ironMat));
      cap.position.set(sx, 0.80, pz);
      cap.rotation.y = Math.PI * 0.25;
      bridge.add(cap);

      const band = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.22), shared.ironMat);
      band.position.set(sx, 0.64, pz);
      bridge.add(band);

      const stud = new THREE.Mesh(studGeo, shared.goldMat);
      stud.position.set(sx + side * 0.10, 0.50, pz);
      bridge.add(stud);
    }

    // Center support baluster
    const midPost = setShadow(new THREE.Mesh(midPostGeo, shared.woodDarkMat));
    midPost.position.set(sx, 0.44, 0);
    bridge.add(midPost);

    // Upper & lower handrails
    const topRail = setShadow(new THREE.Mesh(railGeo, shared.woodMat));
    topRail.position.set(sx, 0.66, 0);
    bridge.add(topRail);

    const lowRail = setShadow(new THREE.Mesh(railGeo, shared.woodDarkMat));
    lowRail.position.set(sx, 0.38, 0);
    bridge.add(lowRail);
  }

  return bridge;
}

function buildTorch(shared, phase) {
  const g = new THREE.Group();

  // Iron sconce bracket & shaft
  const bracket = new THREE.Mesh(shared.torchBracketGeo, shared.ironMat);
  bracket.position.set(0, 0, 0);
  g.add(bracket);

  const stick = new THREE.Mesh(shared.torchStickGeo, shared.woodDarkMat);
  stick.position.set(0, 0.18, 0.18);
  stick.rotation.x = 0.26;
  g.add(stick);

  const bowl = new THREE.Mesh(shared.torchBowlGeo, shared.ironMat);
  bowl.position.set(0, 0.44, 0.25);
  g.add(bowl);

  // Outer warm orange flame cone + bright yellow-white inner core
  const flameOuter = new THREE.Mesh(shared.flameOuterGeo, shared.flameOuterMat);
  flameOuter.position.set(0, 0.64, 0.25);
  g.add(flameOuter);

  const flameInner = new THREE.Mesh(shared.flameInnerGeo, shared.flameInnerMat);
  flameInner.position.set(0, 0.58, 0.25);
  g.add(flameInner);

  return { group: g, flameOuter, flameInner, phase };
}

function buildPennant(team, shared, phase) {
  const g = new THREE.Group();

  const pole = setShadow(new THREE.Mesh(shared.pennantPoleGeo, shared.woodDarkMat));
  pole.position.y = 1.35;
  g.add(pole);

  const finial = new THREE.Mesh(shared.pennantFinialGeo, shared.goldMat);
  finial.position.y = 2.75;
  g.add(finial);

  const collar = new THREE.Mesh(shared.pennantCollarGeo, shared.goldMat);
  collar.position.y = 2.55;
  g.add(collar);

  const mat = team === 'player' ? shared.clothBlueMat : shared.clothRedMat;

  // 3-segment hinged pennant ribbon for smooth cloth flutter
  const segs = [];
  let parent = g;
  const segWidths = [0.42, 0.42, 0.36];
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    if (i === 0) {
      pivot.position.set(0.05, 2.34, 0);
    } else {
      pivot.position.set(segWidths[i - 1], 0, 0);
    }
    const mesh = setShadow(new THREE.Mesh(shared.pennantSegGeos[i], mat), true, false);
    mesh.position.x = segWidths[i] * 0.5;
    pivot.add(mesh);
    parent.add(pivot);
    segs.push(pivot);
    parent = pivot;
  }

  return { group: g, segs, phase };
}

function buildPineTree(shared, scale, greenVariant) {
  const g = new THREE.Group();
  const trunk = setShadow(new THREE.Mesh(shared.treeTrunkGeo, shared.barkMat));
  trunk.position.y = 0.55;
  g.add(trunk);

  const leafMat = shared.foliageMats[greenVariant % shared.foliageMats.length];
  const tiers = [
    { y: 1.35, r: 1.05, h: 1.35, rot: 0.1 },
    { y: 2.15, r: 0.84, h: 1.25, rot: 0.6 },
    { y: 2.88, r: 0.62, h: 1.12, rot: 1.2 },
    { y: 3.48, r: 0.38, h: 0.86, rot: 1.9 },
  ];
  for (const t of tiers) {
    const cone = setShadow(new THREE.Mesh(shared.treeConeGeo, leafMat));
    cone.scale.set(t.r, t.h, t.r);
    cone.position.y = t.y;
    cone.rotation.y = t.rot;
    g.add(cone);
  }
  g.scale.setScalar(scale);
  return g;
}

/* ==========================================================================
   PART 3: SCULPTED 3D PRINCESS ARCHER, CROWNED KING & RISING KING CANNON
   ========================================================================== */
function buildPrincessArcher(team, towerMats, shared) {
  const aimPivot = new THREE.Group();
  const body = new THREE.Group();
  aimPivot.add(body);

  const teamMat = team === 'player' ? towerMats.team : towerMats.team;

  // Boots
  for (const sx of [-0.11, 0.11]) {
    const boot = setShadow(new THREE.Mesh(shared.prBootGeo, shared.leatherMat));
    boot.position.set(sx, 0.10, 0);
    body.add(boot);
  }

  // Flared pleated royal skirt + fitted tunic torso
  const skirt = setShadow(new THREE.Mesh(shared.prSkirtGeo, teamMat));
  skirt.position.y = 0.36;
  body.add(skirt);

  const skirtTrim = new THREE.Mesh(shared.prSkirtTrimGeo, towerMats.gold);
  skirtTrim.position.y = 0.16;
  body.add(skirtTrim);

  const torso = setShadow(new THREE.Mesh(shared.prTorsoGeo, teamMat));
  torso.position.y = 0.72;
  body.add(torso);

  const belt = new THREE.Mesh(shared.prBeltGeo, towerMats.gold);
  belt.position.y = 0.56;
  body.add(belt);

  // Flowing royal cloak draped behind back (-Z)
  const cloak = setShadow(new THREE.Mesh(shared.prCloakGeo, teamMat));
  cloak.position.set(0, 0.54, -0.04);
  cloak.rotation.x = 0.16;
  body.add(cloak);

  // Leather quiver strapped across back with 3 feathered arrows
  const quiver = new THREE.Group();
  quiver.position.set(-0.14, 0.76, -0.21);
  quiver.rotation.set(-0.12, 0, -0.34);
  const qTube = setShadow(new THREE.Mesh(shared.quiverGeo, shared.leatherMat));
  quiver.add(qTube);
  for (let i = -1; i <= 1; i++) {
    const shaft = new THREE.Mesh(shared.quiverArrowGeo, shared.woodMat);
    shaft.position.set(i * 0.035, 0.24, (i === 0 ? 0.02 : -0.01));
    quiver.add(shaft);
    const fletch = new THREE.Mesh(shared.quiverFletchGeo, shared.whiteMat);
    fletch.position.set(i * 0.035, 0.33, (i === 0 ? 0.02 : -0.01));
    quiver.add(fletch);
  }
  body.add(quiver);

  // Sculpted head + eyes + hair + golden Princess Tiara
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.06, 0.02);

  const head = setShadow(new THREE.Mesh(shared.prHeadGeo, shared.skinMat));
  headGroup.add(head);

  // Eyes + tiny catchlights facing +Z
  for (const ex of [-0.075, 0.075]) {
    const eye = new THREE.Mesh(shared.eyeGeo, shared.darkEyeMat);
    eye.position.set(ex, 0.02, 0.18);
    headGroup.add(eye);
    const glint = new THREE.Mesh(shared.eyeGlintGeo, shared.whiteMat);
    glint.position.set(ex + 0.015, 0.035, 0.205);
    headGroup.add(glint);
  }

  // Sculpted flowing hair cap + high back bun
  const hairMat = team === 'player' ? shared.hairAuburnMat : shared.hairDarkMat;
  const hairCap = setShadow(new THREE.Mesh(shared.prHairCapGeo, hairMat));
  hairCap.position.set(0, 0.04, -0.04);
  headGroup.add(hairCap);

  const hairBun = setShadow(new THREE.Mesh(shared.prHairBunGeo, hairMat));
  hairBun.position.set(0, 0.05, -0.22);
  headGroup.add(hairBun);

  // Golden Princess Tiara + central gem
  const tiaraBase = new THREE.Mesh(shared.tiaraRingGeo, towerMats.gold);
  tiaraBase.position.set(0, 0.16, 0.01);
  tiaraBase.rotation.x = Math.PI * 0.5 - 0.16;
  headGroup.add(tiaraBase);

  for (let i = -1; i <= 1; i++) {
    const spike = new THREE.Mesh(shared.tiaraSpikeGeo, towerMats.gold);
    spike.position.set(i * 0.075, 0.23 + (i === 0 ? 0.03 : 0), 0.15 - Math.abs(i) * 0.04);
    spike.scale.setScalar(i === 0 ? 1.25 : 0.9);
    headGroup.add(spike);
  }
  const gem = new THREE.Mesh(
    shared.gemGeo,
    team === 'player' ? shared.gemBlueMat : shared.gemRedMat
  );
  gem.position.set(0, 0.22, 0.175);
  headGroup.add(gem);

  body.add(headGroup);

  // Left bow arm holding sculpted curved wooden recurve bow
  const bowArm = new THREE.Group();
  bowArm.position.set(0.20, 0.80, 0.06);

  const lUpper = setShadow(new THREE.Mesh(shared.prArmGeo, teamMat));
  lUpper.rotation.x = Math.PI * 0.48;
  lUpper.position.set(0.02, -0.02, 0.18);
  bowArm.add(lUpper);

  const lHand = new THREE.Mesh(shared.prHandGeo, shared.skinMat);
  lHand.position.set(0.02, -0.02, 0.36);
  bowArm.add(lHand);

  // Curved recurve bow mounted vertically in left hand (arching forward along +Z)
  const bow = new THREE.Group();
  bow.position.set(-0.04, 0.0, 0.42);
  const bowArc = setShadow(new THREE.Mesh(shared.bowArcGeo, shared.woodMat));
  bowArc.position.z = -0.26;
  bow.add(bowArc);

  const bowGrip = new THREE.Mesh(shared.bowGripGeo, towerMats.gold);
  bowGrip.position.z = 0.06;
  bow.add(bowGrip);

  const bowString = new THREE.Mesh(shared.bowStringGeo, shared.whiteMat);
  bowString.position.set(0, 0, -0.22);
  bow.add(bowString);

  // Nocked arrow on bow
  const arrowGroup = new THREE.Group();
  arrowGroup.position.set(0, 0.02, 0.04);
  const arrowShaft = new THREE.Mesh(shared.arrowShaftGeo, shared.woodMat);
  arrowShaft.rotation.x = Math.PI * 0.5;
  arrowGroup.add(arrowShaft);
  const arrowTip = new THREE.Mesh(shared.arrowTipGeo, shared.steelMat);
  arrowTip.rotation.x = Math.PI * 0.5;
  arrowTip.position.z = 0.28;
  arrowGroup.add(arrowTip);
  bow.add(arrowGroup);

  bowArm.add(bow);
  body.add(bowArm);

  // Right draw arm
  const drawArm = new THREE.Group();
  drawArm.position.set(-0.20, 0.80, 0.04);
  const rUpper = setShadow(new THREE.Mesh(shared.prArmGeo, teamMat));
  rUpper.rotation.x = Math.PI * 0.44;
  rUpper.rotation.z = -0.22;
  rUpper.position.set(0.05, -0.02, 0.14);
  drawArm.add(rUpper);
  const rHand = new THREE.Mesh(shared.prHandGeo, shared.skinMat);
  rHand.position.set(0.10, -0.02, 0.26);
  drawArm.add(rHand);
  body.add(drawArm);

  return { aimPivot, body, bowArm, drawArm, arrowGroup, headGroup };
}

function buildCrownedKing(team, towerMats, shared) {
  const aimPivot = new THREE.Group();
  const body = new THREE.Group();
  aimPivot.add(body);

  const teamMat = towerMats.team;

  // Plush wide royal robe skirt + torso
  const robeLower = setShadow(new THREE.Mesh(shared.kingRobeGeo, teamMat));
  robeLower.position.y = 0.46;
  body.add(robeLower);

  const ermineTrim = new THREE.Mesh(shared.kingErmineTrimGeo, shared.ermineMat);
  ermineTrim.position.y = 0.10;
  body.add(ermineTrim);

  // Gold royal sash & belt buckle
  const belt = new THREE.Mesh(shared.kingBeltGeo, shared.leatherMat);
  belt.position.y = 0.56;
  body.add(belt);
  const buckle = new THREE.Mesh(shared.kingBuckleGeo, towerMats.gold);
  buckle.position.set(0, 0.56, 0.40);
  body.add(buckle);

  // Broad royal shoulders + plush white ermine fur collar
  const chest = setShadow(new THREE.Mesh(shared.kingChestGeo, teamMat));
  chest.position.y = 0.86;
  body.add(chest);

  const ermineCollar = setShadow(new THREE.Mesh(shared.kingCollarGeo, shared.ermineMat));
  ermineCollar.position.y = 1.06;
  ermineCollar.rotation.x = Math.PI * 0.5;
  body.add(ermineCollar);

  // Royal cape behind king
  const cape = setShadow(new THREE.Mesh(shared.kingCapeGeo, teamMat));
  cape.position.set(0, 0.62, -0.34);
  cape.rotation.x = 0.16;
  body.add(cape);

  // Articulated left & right royal arms
  const leftArm = new THREE.Group();
  leftArm.position.set(0.42, 0.96, 0.04);
  const lSleeve = setShadow(new THREE.Mesh(shared.kingArmGeo, teamMat));
  lSleeve.position.set(0.06, -0.18, 0.06);
  lSleeve.rotation.z = 0.25;
  leftArm.add(lSleeve);
  const lCuff = new THREE.Mesh(shared.kingCuffGeo, shared.ermineMat);
  lCuff.position.set(0.11, -0.32, 0.10);
  leftArm.add(lCuff);
  const lHand = new THREE.Mesh(shared.kingHandGeo, shared.skinMat);
  lHand.position.set(0.13, -0.40, 0.12);
  leftArm.add(lHand);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.42, 0.96, 0.04);
  const rSleeve = setShadow(new THREE.Mesh(shared.kingArmGeo, teamMat));
  rSleeve.position.set(-0.06, -0.18, 0.06);
  rSleeve.rotation.z = -0.25;
  rightArm.add(rSleeve);
  const rCuff = new THREE.Mesh(shared.kingCuffGeo, shared.ermineMat);
  rCuff.position.set(-0.11, -0.32, 0.10);
  rightArm.add(rCuff);
  const rHand = new THREE.Mesh(shared.kingHandGeo, shared.skinMat);
  rHand.position.set(-0.13, -0.40, 0.12);
  rightArm.add(rHand);
  body.add(rightArm);

  // Sculpted bearded Chang King head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.32, 0.02);

  const head = setShadow(new THREE.Mesh(shared.kingHeadGeo, shared.skinMat));
  headGroup.add(head);

  // Expressive eyes, bushy eyebrows & proud royal nose
  for (const ex of [-0.095, 0.095]) {
    const eye = new THREE.Mesh(shared.kingEyeGeo, shared.darkEyeMat);
    eye.position.set(ex, 0.05, 0.24);
    headGroup.add(eye);
    const glint = new THREE.Mesh(shared.eyeGlintGeo, shared.whiteMat);
    glint.position.set(ex + 0.018, 0.066, 0.275);
    headGroup.add(glint);
    const brow = new THREE.Mesh(shared.kingBrowGeo, shared.beardMat);
    brow.position.set(ex, 0.125, 0.235);
    brow.rotation.z = ex > 0 ? -0.16 : 0.16;
    headGroup.add(brow);
  }

  const nose = new THREE.Mesh(shared.kingNoseGeo, shared.skinWarmMat);
  nose.position.set(0, 0.0, 0.275);
  headGroup.add(nose);

  // Sculpted thick royal beard + handlebar mustache
  const beard = setShadow(new THREE.Mesh(shared.kingBeardGeo, shared.beardMat));
  beard.position.set(0, -0.14, 0.16);
  headGroup.add(beard);

  for (const side of [-1, 1]) {
    const stache = new THREE.Mesh(shared.kingStacheGeo, shared.beardMat);
    stache.position.set(side * 0.11, -0.055, 0.25);
    stache.rotation.z = Math.PI * 0.5 + side * 0.26;
    stache.rotation.y = side * -0.22;
    headGroup.add(stache);
  }

  // Jeweled Golden Chang Crown!
  const crownGroup = new THREE.Group();
  crownGroup.position.set(0, 0.22, 0);

  const crownVelvet = new THREE.Mesh(shared.crownCapGeo, teamMat);
  crownVelvet.position.y = 0.09;
  crownGroup.add(crownVelvet);

  const crownBand = setShadow(new THREE.Mesh(shared.crownBandGeo, towerMats.gold));
  crownBand.position.y = 0.08;
  crownGroup.add(crownBand);

  const spikeCount = 6;
  const gemMat = team === 'player' ? shared.gemBlueMat : shared.gemRedMat;
  for (let i = 0; i < spikeCount; i++) {
    const ang = (i / spikeCount) * Math.PI * 2;
    const sp = new THREE.Mesh(shared.crownSpikeGeo, towerMats.gold);
    sp.position.set(Math.sin(ang) * 0.24, 0.24, Math.cos(ang) * 0.24);
    crownGroup.add(sp);

    const orb = new THREE.Mesh(shared.crownOrbGeo, towerMats.gold);
    orb.position.set(Math.sin(ang) * 0.24, 0.34, Math.cos(ang) * 0.24);
    crownGroup.add(orb);

    if (i % 2 === 0) {
      const jewel = new THREE.Mesh(shared.gemGeo, gemMat);
      jewel.position.set(Math.sin(ang) * 0.265, 0.08, Math.cos(ang) * 0.265);
      crownGroup.add(jewel);
    }
  }
  headGroup.add(crownGroup);
  body.add(headGroup);

  return { aimPivot, body, leftArm, rightArm, headGroup, crownGroup };
}

function buildKingCannon(towerMats, shared) {
  // Hatch doors sit at deck level; cannon lift rises smoothly when awake!
  const hatchGroup = new THREE.Group();

  const hatchFrame = setShadow(new THREE.Mesh(shared.hatchFrameGeo, shared.ironMat));
  hatchGroup.add(hatchFrame);

  // Twin swinging timber-and-iron trapdoor flaps
  const leftDoorPivot = new THREE.Group();
  leftDoorPivot.position.set(-0.56, 0.04, 0);
  const leftDoor = setShadow(new THREE.Mesh(shared.hatchDoorGeo, shared.woodDarkMat));
  leftDoor.position.set(0.28, 0, 0);
  leftDoorPivot.add(leftDoor);
  hatchGroup.add(leftDoorPivot);

  const rightDoorPivot = new THREE.Group();
  rightDoorPivot.position.set(0.56, 0.04, 0);
  const rightDoor = setShadow(new THREE.Mesh(shared.hatchDoorGeo, shared.woodDarkMat));
  rightDoor.position.set(-0.28, 0, 0);
  rightDoorPivot.add(rightDoor);
  hatchGroup.add(rightDoorPivot);

  // Rising geared pedestal + rotating cannon turret
  const liftGroup = new THREE.Group();

  const pedestal = setShadow(new THREE.Mesh(shared.cannonPedestalGeo, shared.bronzeMat));
  pedestal.position.y = -0.35;
  liftGroup.add(pedestal);

  const gearRing = new THREE.Mesh(shared.cannonGearGeo, towerMats.gold);
  gearRing.position.y = -0.02;
  liftGroup.add(gearRing);

  const turretPivot = new THREE.Group();
  turretPivot.position.y = 0.28;

  // Cast-iron cheek plates cradling the trunnions
  for (const sx of [-0.30, 0.30]) {
    const cheek = setShadow(new THREE.Mesh(shared.cannonCheekGeo, shared.ironMat));
    cheek.position.set(sx, -0.06, -0.04);
    turretPivot.add(cheek);
  }

  // Recoil/pitch barrel sub-group (local +Z is muzzle direction!)
  const barrelPivot = new THREE.Group();
  barrelPivot.position.set(0, 0.06, 0);

  const barrel = setShadow(new THREE.Mesh(shared.cannonBarrelGeo, shared.bronzeMat));
  barrel.rotation.x = Math.PI * 0.5;
  barrelPivot.add(barrel);

  // Brass reinforcement bands (TorusGeometry lies in XY plane, wrapping around Z barrel!)
  for (const bz of [-0.36, 0.14, 0.58]) {
    const band = new THREE.Mesh(shared.cannonBandGeo, towerMats.gold);
    band.position.z = bz;
    const s = bz > 0.4 ? 0.92 : bz > 0 ? 0.98 : 1.08;
    band.scale.set(s, s, 1);
    barrelPivot.add(band);
  }

  const bore = new THREE.Mesh(shared.cannonBoreGeo, shared.darkBoreMat);
  bore.rotation.x = Math.PI * 0.5;
  bore.position.z = 0.72;
  barrelPivot.add(bore);

  const cascabel = new THREE.Mesh(shared.cannonKnobGeo, towerMats.gold);
  cascabel.position.z = -0.66;
  barrelPivot.add(cascabel);

  turretPivot.add(barrelPivot);
  liftGroup.add(turretPivot);

  return {
    hatchGroup,
    leftDoorPivot,
    rightDoorPivot,
    liftGroup,
    turretPivot,
    barrelPivot,
  };
}

/* ==========================================================================
   PART 4: SCULPTED 3D CASTLE TOWERS (INTACT + PRE-BUILT RUINS)
   ========================================================================== */
function createTowerMaterials(team, textures, shared) {
  const isPlayer = team === 'player';
  const stone = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    bumpMap: textures.stoneBump,
    bumpScale: 0.09,
    color: isPlayer ? 0xe5e0d4 : 0xd3cfc8,
    roughness: 0.84,
    metalness: 0.05,
  });
  const trim = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    bumpMap: textures.stoneBump,
    bumpScale: 0.05,
    color: isPlayer ? 0xf2ede2 : 0xc2c6cf,
    roughness: 0.78,
    metalness: 0.08,
  });
  const teamMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0x1e52d8 : 0xc81f2a,
    roughness: 0.68,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xf0be3b,
    roughnessMap: textures.metalRoughness,
    roughness: 0.24,
    metalness: 0.88,
    side: THREE.DoubleSide,
  });
  const banner = new THREE.MeshStandardMaterial({
    map: isPlayer ? textures.bannerBlueMap : textures.bannerRedMap,
    roughness: 0.74,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const flashList = [stone, trim, teamMat, gold, banner].map((m) => ({
    mat: m,
    origColor: m.emissive.clone(),
    origIntensity: m.emissiveIntensity,
  }));

  return { stone, trim, team: teamMat, gold, banner, flashList };
}

function buildTower(spec, textures, shared) {
  const isKing = spec.kind === 'king';
  const isPlayer = spec.team === 'player';
  const faceSign = isPlayer ? -1 : 1; // +Z for enemy (facing down), -Z for player (facing up)

  const root = new THREE.Group();
  root.position.set(gridToWorldX(spec.gx), 0, gridToWorldZ(spec.gy));

  const towerMats = createTowerMaterials(spec.team, textures, shared);

  /* ---- A. INTACT CASTLE GROUP ---- */
  const aliveGroup = new THREE.Group();
  root.add(aliveGroup);

  const baseW = isKing ? 3.24 : 2.38;
  const topW = isKing ? 2.86 : 2.10;
  const keepH = isKing ? 2.88 : 2.30;
  const deckY = isKing ? 3.28 : 2.66;

  // 1. Stepped stone foundation plinth
  const plinthH = isKing ? 0.42 : 0.36;
  const plinth = setShadow(
    new THREE.Mesh(new THREE.BoxGeometry(baseW + 0.32, plinthH, baseW + 0.32), towerMats.trim)
  );
  plinth.position.y = plinthH * 0.5;
  aliveGroup.add(plinth);

  // 2. Tapered castle keep body (rotated 4-sided frustum for crisp tapered square walls!)
  const rTop = (topW * Math.SQRT2) * 0.5;
  const rBot = (baseW * Math.SQRT2) * 0.5;
  const keepGeo = new THREE.CylinderGeometry(rTop, rBot, keepH, 4, 1);
  keepGeo.rotateY(Math.PI * 0.25);
  const keep = setShadow(new THREE.Mesh(keepGeo, towerMats.stone));
  keep.position.y = plinthH + keepH * 0.5;
  aliveGroup.add(keep);

  // 3. Four sculpted corner stone buttresses + sloped capstones + iron bands
  const butW = isKing ? 0.56 : 0.44;
  const butH = keepH + 0.08;
  const butOff = baseW * 0.46;
  const butGeo = new THREE.BoxGeometry(butW, butH, butW);
  const butCapGeo = new THREE.ConeGeometry(butW * 0.72, 0.34, 4);
  const butBandGeo = new THREE.BoxGeometry(butW + 0.05, 0.10, butW + 0.05);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const but = setShadow(new THREE.Mesh(butGeo, towerMats.trim));
      but.position.set(sx * butOff, plinthH + butH * 0.5 - 0.02, sz * butOff);
      aliveGroup.add(but);

      const cap = setShadow(new THREE.Mesh(butCapGeo, towerMats.team));
      cap.position.set(sx * butOff, plinthH + butH + 0.15, sz * butOff);
      cap.rotation.y = Math.PI * 0.25;
      aliveGroup.add(cap);

      const band = new THREE.Mesh(butBandGeo, shared.ironMat);
      band.position.set(sx * butOff, plinthH + butH * 0.35, sz * butOff);
      aliveGroup.add(band);
    }
  }

  // 4. Wood-and-iron arched castle door on battle-facing wall
  const doorGroup = new THREE.Group();
  const doorW = isKing ? 1.06 : 0.78;
  const doorH = isKing ? 1.32 : 1.04;
  const doorZ = faceSign * (baseW * 0.5 + 0.01);
  doorGroup.position.set(0, plinthH, doorZ);
  if (faceSign < 0) doorGroup.rotation.y = Math.PI;

  const doorFrame = setShadow(
    new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.26, doorH + 0.14, 0.18), towerMats.trim)
  );
  doorFrame.position.y = doorH * 0.5;
  doorGroup.add(doorFrame);

  const archRing = setShadow(
    new THREE.Mesh(
      new THREE.TorusGeometry(doorW * 0.52, 0.10, 8, 12, Math.PI),
      towerMats.trim
    )
  );
  archRing.position.set(0, doorH - 0.12, 0.02);
  doorGroup.add(archRing);

  const doorSlab = setShadow(
    new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH - 0.06, 0.12), shared.woodDarkMat)
  );
  doorSlab.position.set(0, (doorH - 0.06) * 0.5, 0.05);
  doorGroup.add(doorSlab);

  const doorArchGeo = new THREE.CylinderGeometry(doorW * 0.49, doorW * 0.49, 0.12, 12, 1, false, 0, Math.PI);
  doorArchGeo.rotateX(Math.PI * 0.5);
  doorArchGeo.rotateZ(Math.PI * 0.5);
  const doorArchFill = new THREE.Mesh(doorArchGeo, shared.woodDarkMat);
  doorArchFill.position.set(0, doorH - 0.12, 0.05);
  doorGroup.add(doorArchFill);

  // Forged iron door hinge bars & gold knocker ring
  for (const hy of [0.28, doorH * 0.64]) {
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.06, 0.08, 0.06), shared.ironMat);
    hinge.position.set(0, hy, 0.11);
    doorGroup.add(hinge);
  }
  const knocker = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 6, 10), towerMats.gold);
  knocker.position.set(0, doorH * 0.46, 0.13);
  doorGroup.add(knocker);
  aliveGroup.add(doorGroup);

  // 5. Corbelled stone parapet cornice + timber floor deck + crenellated battlements
  const parapetW = topW + 0.36;
  const cornice = setShadow(
    new THREE.Mesh(new THREE.BoxGeometry(parapetW, 0.26, parapetW), towerMats.trim)
  );
  cornice.position.y = deckY - 0.08;
  aliveGroup.add(cornice);

  // Team-colored royal belt stripe right below cornice
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(topW + 0.14, 0.16, topW + 0.14),
    towerMats.team
  );
  stripe.position.y = deckY - 0.26;
  aliveGroup.add(stripe);

  // Oak plank battlement deck
  const deck = setShadow(
    new THREE.Mesh(new THREE.BoxGeometry(topW - 0.04, 0.08, topW - 0.04), shared.woodMat),
    false,
    true
  );
  deck.position.y = deckY + 0.04;
  aliveGroup.add(deck);

  // Crenellated merlons around all 4 parapet sides
  const merlonsPerSide = isKing ? 4 : 3;
  const merlonW = isKing ? 0.50 : 0.44;
  const merlonH = isKing ? 0.44 : 0.36;
  const merlonD = 0.26;
  const merlonGeo = new THREE.BoxGeometry(merlonW, merlonH, merlonD);
  const merlonCapGeo = new THREE.BoxGeometry(merlonW + 0.05, 0.08, merlonD + 0.05);
  const edge = parapetW * 0.5 - merlonD * 0.5;

  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < merlonsPerSide; i++) {
      const frac = merlonsPerSide === 1 ? 0 : (i / (merlonsPerSide - 1)) * 2 - 1;
      const span = edge - merlonW * 0.45;
      const along = frac * span;
      const m = setShadow(new THREE.Mesh(merlonGeo, towerMats.stone));
      const mc = setShadow(new THREE.Mesh(merlonCapGeo, towerMats.trim));
      const my = deckY + 0.05 + merlonH * 0.5;

      if (side === 0) {
        m.position.set(along, my, edge);
        mc.position.set(along, my + merlonH * 0.5 + 0.03, edge);
      } else if (side === 1) {
        m.position.set(along, my, -edge);
        mc.position.set(along, my + merlonH * 0.5 + 0.03, -edge);
      } else if (side === 2) {
        m.rotation.y = Math.PI * 0.5;
        mc.rotation.y = Math.PI * 0.5;
        m.position.set(edge, my, along);
        mc.position.set(edge, my + merlonH * 0.5 + 0.03, along);
      } else {
        m.rotation.y = Math.PI * 0.5;
        mc.rotation.y = Math.PI * 0.5;
        m.position.set(-edge, my, along);
        mc.position.set(-edge, my + merlonH * 0.5 + 0.03, along);
      }
      aliveGroup.add(m);
      aliveGroup.add(mc);
    }
  }

  // King Tower golden corner spire finials on battlements
  if (isKing) {
    const finGeo = new THREE.SphereGeometry(0.13, 10, 8);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const fin = setShadow(new THREE.Mesh(finGeo, towerMats.gold));
        fin.position.set(sx * edge, deckY + merlonH + 0.20, sz * edge);
        aliveGroup.add(fin);
      }
    }
  }

  // 6. Draped Heraldic Team Cloth Banners ('C' crest on front AND camera-visible rear!)
  const bannerPivots = [];
  const banW = isKing ? 1.48 : 1.06;
  const banH = isKing ? 1.62 : 1.18;
  const banBarGeo = new THREE.CylinderGeometry(0.045, 0.045, banW + 0.26, 8);
  banBarGeo.rotateZ(Math.PI * 0.5);
  const banClothGeo = new THREE.PlaneGeometry(banW, banH, 4, 4);

  // Place banner on front facade (+Z for enemy, -Z for player) and also on +Z rear for player so camera always sees the royal 'C' crest!
  const bannerSides = isPlayer ? [-1, 1] : [1];
  for (const bSign of bannerSides) {
    const zPos = bSign * (parapetW * 0.5 + 0.05);
    const yPos = deckY - 0.14;

    const bar = new THREE.Mesh(banBarGeo, shared.ironMat);
    bar.position.set(0, yPos, zPos);
    aliveGroup.add(bar);

    for (const endX of [-banW * 0.5 - 0.13, banW * 0.5 + 0.13]) {
      const cap = new THREE.Mesh(shared.crownOrbGeo, towerMats.gold);
      cap.position.set(endX, yPos, zPos);
      aliveGroup.add(cap);
    }

    const pivot = new THREE.Group();
    pivot.position.set(0, yPos, zPos);
    const cloth = setShadow(new THREE.Mesh(banClothGeo, towerMats.banner), true, false);
    cloth.position.y = -banH * 0.5;
    if (bSign < 0) cloth.rotation.y = Math.PI;
    pivot.add(cloth);
    aliveGroup.add(pivot);
    bannerPivots.push({ pivot, sign: bSign });
  }

  // 7. Live Defender on Top (Princess Archer OR Crowned Chang King + Rising King Cannon)
  let princess = null;
  let king = null;
  let cannon = null;

  const initialAimRot = isPlayer ? Math.PI : 0;

  if (isKing) {
    // Raised royal velvet carpet dais under the King
    const dais = setShadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.14, 16), towerMats.team)
    );
    dais.position.set(0, deckY + 0.10, -faceSign * 0.36);
    aliveGroup.add(dais);

    king = buildCrownedKing(spec.team, towerMats, shared);
    king.aimPivot.position.set(0, deckY + 0.16, -faceSign * 0.36);
    king.aimPivot.rotation.y = initialAimRot;
    aliveGroup.add(king.aimPivot);

    // Front royal turret hatch + rising bronze-and-iron King Cannon
    cannon = buildKingCannon(towerMats, shared);
    const cannonZ = faceSign * 0.78;
    cannon.hatchGroup.position.set(0, deckY + 0.08, cannonZ);
    cannon.liftGroup.position.set(0, deckY - 0.72, cannonZ);
    cannon.turretPivot.rotation.y = initialAimRot;
    cannon.liftGroup.visible = false;
    aliveGroup.add(cannon.hatchGroup);
    aliveGroup.add(cannon.liftGroup);
  } else {
    princess = buildPrincessArcher(spec.team, towerMats, shared);
    princess.aimPivot.position.set(0, deckY + 0.08, 0);
    princess.aimPivot.rotation.y = initialAimRot;
    aliveGroup.add(princess.aimPivot);
  }

  /* ---- B. PRE-BUILT RUINED STONE FOUNDATION + RUBBLE PILE ---- */
  const ruinedGroup = new THREE.Group();
  ruinedGroup.visible = false;
  root.add(ruinedGroup);

  const rRand = mulberry32(spec.gx * 97 + spec.gy * 31 + (isKing ? 500 : 100));

  // Cracked scorched plinth foundation
  const ruinBase = setShadow(
    new THREE.Mesh(new THREE.BoxGeometry(baseW + 0.28, 0.32, baseW + 0.28), shared.stoneDarkMat)
  );
  ruinBase.position.y = 0.16;
  ruinedGroup.add(ruinBase);

  const charFloor = setShadow(
    new THREE.Mesh(new THREE.CylinderGeometry(baseW * 0.48, baseW * 0.52, 0.12, 10), shared.charMat),
    false,
    true
  );
  charFloor.position.y = 0.31;
  ruinedGroup.add(charFloor);

  // Jagged broken corner masonry walls
  const halfB = baseW * 0.44;
  const cornerDefs = [
    [-halfB, -halfB, 0.86],
    [halfB, -halfB, 0.62],
    [-halfB, halfB, 0.54],
    [halfB, halfB, 1.04],
  ];
  for (const [cx, cz, ch] of cornerDefs) {
    const h = ch * (isKing ? 1.2 : 1.0);
    const seg = setShadow(
      new THREE.Mesh(new THREE.BoxGeometry(0.68, h, 0.68), shared.stoneDarkMat)
    );
    seg.position.set(cx, 0.24 + h * 0.5, cz);
    seg.rotation.y = (rRand() - 0.5) * 0.18;
    seg.rotation.z = (rRand() - 0.5) * 0.14;
    ruinedGroup.add(seg);
  }

  // Scattered tumbled stone blocks & rubble chunks
  const chunkCount = isKing ? 18 : 13;
  for (let i = 0; i < chunkCount; i++) {
    const ang = rRand() * Math.PI * 2;
    const dist = rRand() * (baseW * 0.55);
    const s = 0.22 + rRand() * 0.34;
    const rock = setShadow(new THREE.Mesh(shared.rubbleChunkGeo, i % 3 === 0 ? shared.stoneDarkMat : shared.stoneMat));
    rock.position.set(Math.cos(ang) * dist, 0.26 + rRand() * 0.28, Math.sin(ang) * dist);
    rock.scale.set(s * (0.8 + rRand() * 0.6), s * (0.6 + rRand() * 0.6), s * (0.8 + rRand() * 0.6));
    rock.rotation.set(rRand() * 3, rRand() * 3, rRand() * 3);
    ruinedGroup.add(rock);
  }

  // Splintered charred oak beams jutting out of the ruins
  for (let i = 0; i < 3; i++) {
    const beam = setShadow(new THREE.Mesh(shared.ruinBeamGeo, shared.charMat));
    beam.position.set((rRand() - 0.5) * baseW * 0.5, 0.52, (rRand() - 0.5) * baseW * 0.5);
    beam.rotation.set(0.4 + rRand() * 0.7, rRand() * Math.PI, (rRand() - 0.5) * 0.8);
    ruinedGroup.add(beam);
  }

  // Tilted broken team banner pole in the rubble
  const brokenPole = setShadow(new THREE.Mesh(shared.ruinPoleGeo, shared.woodDarkMat));
  brokenPole.position.set(0.32, 0.56, 0.18);
  brokenPole.rotation.set(0.45, 0.3, -0.52);
  ruinedGroup.add(brokenPole);

  const tornCloth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 0.42),
    isPlayer ? shared.clothBlueMat : shared.clothRedMat
  );
  tornCloth.position.set(0.58, 0.88, 0.42);
  tornCloth.rotation.set(0.35, 0.5, -0.65);
  ruinedGroup.add(tornCloth);

  return {
    id: spec.id,
    team: spec.team,
    kind: spec.kind,
    gx: spec.gx,
    gy: spec.gy,
    deckY,
    root,
    aliveGroup,
    ruinedGroup,
    towerMats,
    bannerPivots,
    princess,
    king,
    cannon,
    currentRotY: initialAimRot,
    wakeProgress: isKing ? 0 : 1,
    wasFlashing: false,
  };
}

/* ==========================================================================
   PART 5: MAIN EXPORT — createArenaWorld(scene, textures)
   ========================================================================== */
export function createArenaWorld(scene, textures) {
  const group = new THREE.Group();
  group.name = 'changRoyaleArenaWorld';
  scene.add(group);

  // Configure water texture repeat for wide river span
  textures.waterMap.repeat.set(8, 1.25);
  textures.waterBump.repeat.set(8, 1.25);

  /* ---- Shared Fast Low-HD Materials & Geometries ---- */
  const shared = {
    turfMat: new THREE.MeshLambertMaterial({
      map: textures.grassMap,
    }),
    outerGrassMat: new THREE.MeshLambertMaterial({
      map: textures.grassMap,
      color: 0x7cb05b,
    }),
    pathMat: new THREE.MeshLambertMaterial({
      map: textures.dirtPathMap,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    stoneMat: new THREE.MeshLambertMaterial({
      map: textures.stoneMap,
      color: 0xd4d0c8,
    }),
    stoneLightMat: new THREE.MeshLambertMaterial({
      map: textures.stoneMap,
      color: 0xe6e1d5,
    }),
    stoneDarkMat: new THREE.MeshLambertMaterial({
      map: textures.stoneMap,
      color: 0x8d939c,
    }),
    woodMat: new THREE.MeshLambertMaterial({
      map: textures.woodMap,
    }),
    woodDarkMat: new THREE.MeshLambertMaterial({
      map: textures.woodMap,
      color: 0x8b6b52,
    }),
    waterMat: new THREE.MeshLambertMaterial({
      map: textures.waterMap,
      transparent: true,
      opacity: 0.90,
    }),
    riverbedMat: new THREE.MeshLambertMaterial({
      color: 0x164458,
    }),
    foamMat: new THREE.MeshStandardMaterial({
      color: 0xdaf6ff,
      emissive: 0x3b8ea8,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.05,
      transparent: true,
      opacity: 0.74,
    }),
    ironMat: new THREE.MeshStandardMaterial({
      color: 0x323844,
      roughnessMap: textures.metalRoughness,
      roughness: 0.36,
      metalness: 0.84,
    }),
    steelMat: new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughnessMap: textures.metalRoughness,
      roughness: 0.24,
      metalness: 0.88,
    }),
    bronzeMat: new THREE.MeshStandardMaterial({
      color: 0x9b6b34,
      roughnessMap: textures.metalRoughness,
      roughness: 0.28,
      metalness: 0.84,
    }),
    goldMat: new THREE.MeshStandardMaterial({
      color: 0xefb937,
      roughnessMap: textures.metalRoughness,
      roughness: 0.22,
      metalness: 0.90,
    }),
    clothBlueMat: new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.74,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
    clothRedMat: new THREE.MeshStandardMaterial({
      color: 0xc81e2b,
      roughness: 0.74,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
    leatherMat: new THREE.MeshStandardMaterial({
      color: 0x5c3820,
      roughness: 0.82,
      metalness: 0.04,
    }),
    skinMat: new THREE.MeshStandardMaterial({
      color: 0xf4c49c,
      roughness: 0.70,
      metalness: 0.02,
    }),
    skinWarmMat: new THREE.MeshStandardMaterial({
      color: 0xe6ac82,
      roughness: 0.72,
      metalness: 0.02,
    }),
    darkEyeMat: new THREE.MeshStandardMaterial({
      color: 0x181c26,
      roughness: 0.2,
      metalness: 0.1,
    }),
    whiteMat: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.55,
      metalness: 0.02,
    }),
    ermineMat: new THREE.MeshStandardMaterial({
      color: 0xf5f2eb,
      roughness: 0.90,
      metalness: 0.0,
    }),
    hairAuburnMat: new THREE.MeshStandardMaterial({
      color: 0x9b421c,
      roughness: 0.68,
      metalness: 0.05,
    }),
    hairDarkMat: new THREE.MeshStandardMaterial({
      color: 0x3b2318,
      roughness: 0.68,
      metalness: 0.05,
    }),
    beardMat: new THREE.MeshStandardMaterial({
      color: 0x4b3122,
      roughness: 0.84,
      metalness: 0.02,
    }),
    gemBlueMat: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.3,
    }),
    gemRedMat: new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xbe123c,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.3,
    }),
    darkBoreMat: new THREE.MeshStandardMaterial({
      color: 0x0c0e12,
      roughness: 0.95,
      metalness: 0.1,
    }),
    charMat: new THREE.MeshStandardMaterial({
      color: 0x2a2726,
      roughness: 0.94,
      metalness: 0.02,
    }),
    barkMat: new THREE.MeshStandardMaterial({
      color: 0x5c3e27,
      roughness: 0.92,
      metalness: 0.0,
    }),
    foliageMats: [
      new THREE.MeshStandardMaterial({ color: 0x2f6b2f, roughness: 0.86, metalness: 0.0 }),
      new THREE.MeshStandardMaterial({ color: 0x3b7d34, roughness: 0.86, metalness: 0.0 }),
      new THREE.MeshStandardMaterial({ color: 0x265929, roughness: 0.88, metalness: 0.0 }),
    ],
    boulderMat: new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.1,
      color: 0x7e8a80,
      roughness: 0.90,
      metalness: 0.04,
    }),
    flameOuterMat: new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.92,
    }),
    flameInnerMat: new THREE.MeshBasicMaterial({
      color: 0xfff3a1,
    }),

    // Shared prop & character geometries
    torchBracketGeo: new THREE.BoxGeometry(0.10, 0.24, 0.18),
    torchStickGeo: new THREE.CylinderGeometry(0.042, 0.032, 0.52, 6),
    torchBowlGeo: new THREE.CylinderGeometry(0.13, 0.07, 0.14, 7),
    flameOuterGeo: new THREE.ConeGeometry(0.13, 0.36, 7),
    flameInnerGeo: new THREE.ConeGeometry(0.07, 0.22, 6),

    pennantPoleGeo: new THREE.CylinderGeometry(0.045, 0.06, 2.7, 7),
    pennantFinialGeo: new THREE.SphereGeometry(0.095, 8, 6),
    pennantCollarGeo: new THREE.CylinderGeometry(0.075, 0.075, 0.08, 8),
    pennantSegGeos: [
      new THREE.PlaneGeometry(0.42, 0.44),
      new THREE.PlaneGeometry(0.42, 0.36),
      new THREE.PlaneGeometry(0.36, 0.24),
    ],

    treeTrunkGeo: new THREE.CylinderGeometry(0.14, 0.26, 1.15, 7),
    treeConeGeo: new THREE.ConeGeometry(1.0, 1.0, 7),
    boulderGeo: new THREE.DodecahedronGeometry(0.65, 0),
    rubbleChunkGeo: new THREE.DodecahedronGeometry(0.5, 0),
    ruinBeamGeo: new THREE.BoxGeometry(0.16, 1.45, 0.16),
    ruinPoleGeo: new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6),

    // Princess Archer geometries
    prBootGeo: new THREE.CylinderGeometry(0.065, 0.075, 0.20, 7),
    prSkirtGeo: new THREE.ConeGeometry(0.31, 0.48, 10),
    prSkirtTrimGeo: new THREE.TorusGeometry(0.28, 0.025, 6, 14),
    prTorsoGeo: new THREE.CylinderGeometry(0.18, 0.15, 0.40, 9),
    prBeltGeo: new THREE.CylinderGeometry(0.175, 0.175, 0.065, 10),
    prCloakGeo: new THREE.ConeGeometry(0.26, 0.66, 8, 1, true, Math.PI * 0.6, Math.PI * 0.8),
    quiverGeo: new THREE.CylinderGeometry(0.075, 0.055, 0.40, 7),
    quiverArrowGeo: new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5),
    quiverFletchGeo: new THREE.ConeGeometry(0.032, 0.07, 4),
    prHeadGeo: new THREE.SphereGeometry(0.21, 14, 12),
    prHairCapGeo: new THREE.SphereGeometry(0.225, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.68),
    prHairBunGeo: new THREE.SphereGeometry(0.11, 9, 8),
    tiaraRingGeo: new THREE.TorusGeometry(0.175, 0.022, 6, 14),
    tiaraSpikeGeo: new THREE.ConeGeometry(0.032, 0.10, 4),
    eyeGeo: new THREE.SphereGeometry(0.028, 7, 6),
    eyeGlintGeo: new THREE.SphereGeometry(0.010, 5, 5),
    gemGeo: new THREE.OctahedronGeometry(0.038, 0),
    prArmGeo: new THREE.CapsuleGeometry(0.052, 0.24, 4, 7),
    prHandGeo: new THREE.SphereGeometry(0.058, 7, 6),
    bowArcGeo: new THREE.TorusGeometry(0.32, 0.026, 6, 14, Math.PI * 0.92),
    bowGripGeo: new THREE.CylinderGeometry(0.034, 0.034, 0.10, 6),
    bowStringGeo: new THREE.CylinderGeometry(0.008, 0.008, 0.60, 4),
    arrowShaftGeo: new THREE.CylinderGeometry(0.012, 0.012, 0.56, 5),
    arrowTipGeo: new THREE.ConeGeometry(0.036, 0.09, 4),

    // Crowned King geometries
    kingRobeGeo: new THREE.CylinderGeometry(0.38, 0.52, 0.86, 12),
    kingErmineTrimGeo: new THREE.TorusGeometry(0.50, 0.065, 7, 16),
    kingBeltGeo: new THREE.CylinderGeometry(0.41, 0.43, 0.12, 12),
    kingBuckleGeo: new THREE.BoxGeometry(0.16, 0.14, 0.06),
    kingChestGeo: new THREE.SphereGeometry(0.40, 12, 10),
    kingCollarGeo: new THREE.TorusGeometry(0.34, 0.095, 8, 16),
    kingCapeGeo: new THREE.BoxGeometry(0.76, 0.92, 0.08),
    kingArmGeo: new THREE.CapsuleGeometry(0.11, 0.24, 5, 8),
    kingCuffGeo: new THREE.TorusGeometry(0.11, 0.04, 6, 10),
    kingHandGeo: new THREE.SphereGeometry(0.095, 8, 7),
    kingHeadGeo: new THREE.SphereGeometry(0.28, 14, 12),
    kingEyeGeo: new THREE.SphereGeometry(0.036, 7, 6),
    kingBrowGeo: new THREE.BoxGeometry(0.11, 0.038, 0.04),
    kingNoseGeo: new THREE.SphereGeometry(0.055, 8, 7),
    kingBeardGeo: new THREE.ConeGeometry(0.24, 0.34, 10),
    kingStacheGeo: new THREE.CapsuleGeometry(0.042, 0.12, 4, 6),
    crownCapGeo: new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    crownBandGeo: new THREE.CylinderGeometry(0.27, 0.23, 0.16, 14, 1, true),
    crownSpikeGeo: new THREE.ConeGeometry(0.055, 0.18, 4),
    crownOrbGeo: new THREE.SphereGeometry(0.045, 7, 6),

    // Rising King Cannon geometries (LatheGeometry stepped bronze mortar barrel!)
    hatchFrameGeo: new THREE.BoxGeometry(1.26, 0.08, 1.18),
    hatchDoorGeo: new THREE.BoxGeometry(0.54, 0.07, 1.06),
    cannonPedestalGeo: new THREE.CylinderGeometry(0.32, 0.38, 0.78, 12),
    cannonGearGeo: new THREE.CylinderGeometry(0.46, 0.46, 0.10, 12),
    cannonCheekGeo: new THREE.BoxGeometry(0.10, 0.38, 0.52),
    cannonBarrelGeo: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, -0.56),
        new THREE.Vector2(0.27, -0.52),
        new THREE.Vector2(0.31, -0.34),
        new THREE.Vector2(0.28, 0.12),
        new THREE.Vector2(0.24, 0.56),
        new THREE.Vector2(0.30, 0.66),
        new THREE.Vector2(0.30, 0.74),
        new THREE.Vector2(0.20, 0.74),
      ],
      16
    ),
    cannonBandGeo: new THREE.TorusGeometry(0.285, 0.036, 7, 16),
    cannonBoreGeo: new THREE.CylinderGeometry(0.19, 0.19, 0.06, 12),
    cannonKnobGeo: new THREE.SphereGeometry(0.11, 10, 8),
  };

  shared.prSkirtTrimGeo.rotateX(Math.PI * 0.5);
  shared.bowArcGeo.rotateZ(-Math.PI * 0.46);
  shared.bowArcGeo.rotateY(-Math.PI * 0.5);
  shared.kingErmineTrimGeo.rotateX(Math.PI * 0.5);
  shared.kingCuffGeo.rotateX(Math.PI * 0.5);
  shared.kingBeardGeo.rotateX(Math.PI);

  /* ---- 1. PLAYABLE MEADOW TURF (EXACT 18x32 CHECKERBOARD) & OUTER VALLEY ---- */
  // Outer lush surrounding ground plane extending deep into the horizon fog
  const outerGround = setShadow(
    new THREE.Mesh(makeWorldTiledPlane(92, 106, 0, 0, 4.0, 4.0), shared.outerGrassMat),
    false,
    true
  );
  outerGround.position.y = -0.44;
  group.add(outerGround);

  // North (enemy) playable turf half: z in [-16.35 .. -1.0]
  const northTurf = setShadow(
    new THREE.Mesh(makeWorldTiledPlane(18.7, 15.35, 0, -8.675, 2.0, 2.0), shared.turfMat),
    false,
    true
  );
  northTurf.position.set(0, 0, -8.675);
  group.add(northTurf);

  // South (player) playable turf half: z in [+1.0 .. +16.35]
  const southTurf = setShadow(
    new THREE.Mesh(makeWorldTiledPlane(18.7, 15.35, 0, 8.675, 2.0, 2.0), shared.turfMat),
    false,
    true
  );
  southTurf.position.set(0, 0, 8.675);
  group.add(southTurf);

  /* ---- 2. CARVED SANDSTONE / COBBLESTONE LANE PATHS ---- */
  function addPathStrip(cx, cz, w, d) {
    const geo = makeWorldTiledPlane(w, d, cx, cz, 2.6, 2.6);
    const mesh = setShadow(new THREE.Mesh(geo, shared.pathMat), false, true);
    mesh.position.set(cx, 0.016, cz);
    group.add(mesh);
  }

  // Vertical left & right main battle lanes (x = -5.5 and +5.5)
  addPathStrip(-5.5, -7.25, 1.92, 12.2);
  addPathStrip(5.5, -7.25, 1.92, 12.2);
  addPathStrip(-5.5, 7.25, 1.92, 12.2);
  addPathStrip(5.5, 7.25, 1.92, 12.2);

  // Royal King-to-Wing back courtyard connector paths
  addPathStrip(0, -13.3, 12.92, 1.92);
  addPathStrip(0, 13.3, 12.92, 1.92);

  // Subtle paved stone courtyard pads beneath all 6 castles
  const padSpecs = [
    [-5.5, -9.5, 2.95],
    [5.5, -9.5, 2.95],
    [0, -13.3, 3.95],
    [-5.5, 9.5, 2.95],
    [5.5, 9.5, 2.95],
    [0, 13.3, 3.95],
  ];
  for (const [px, pz, ps] of padSpecs) {
    const pad = setShadow(
      new THREE.Mesh(new THREE.BoxGeometry(ps, 0.06, ps), shared.stoneLightMat),
      false,
      true
    );
    pad.position.set(px, 0.01, pz);
    group.add(pad);
  }

  /* ---- 3. RECESSED FLOWING RIVER CANYON, FOAM RAPIDS & 2 ARCHED BRIDGES ---- */
  const riverbed = setShadow(
    new THREE.Mesh(new THREE.PlaneGeometry(38, 2.6), shared.riverbedMat),
    false,
    true
  );
  riverbed.rotation.x = -Math.PI / 2;
  riverbed.position.set(0, -0.92, 0);
  group.add(riverbed);

  // Stone masonry riverbanks & pale sandstone coping slabs
  const bankWallGeo = new THREE.BoxGeometry(20.4, 0.96, 0.28);
  const copingGeo = new THREE.BoxGeometry(20.4, 0.10, 0.36);
  for (const side of [-1, 1]) {
    const wall = setShadow(new THREE.Mesh(bankWallGeo, shared.stoneDarkMat));
    wall.position.set(0, -0.49, side * 1.08);
    group.add(wall);

    const coping = setShadow(new THREE.Mesh(copingGeo, shared.stoneLightMat));
    coping.position.set(0, -0.02, side * 1.08);
    group.add(coping);
  }

  // Animated shimmering water surface mesh
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 2.12), shared.waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, -0.34, 0);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Foaming waterfall/rapids strips on left & right culvert edges + whitewater caps
  const foamStrips = [];
  const foamRibbonGeo = new THREE.PlaneGeometry(3.6, 0.42);
  foamRibbonGeo.rotateX(-Math.PI / 2);
  const sprayGeo = new THREE.SphereGeometry(0.18, 7, 6);

  for (const edgeSide of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const strip = new THREE.Mesh(foamRibbonGeo, shared.foamMat);
      strip.position.set(edgeSide * (10.8 + i * 0.55), -0.31, (i - 1) * 0.56);
      group.add(strip);
      foamStrips.push({ mesh: strip, baseX: strip.position.x, phase: i * 2.1 + edgeSide });
    }
    // Churning whitewater spray droplets at water-gate mouth
    for (let j = 0; j < 5; j++) {
      const sp = new THREE.Mesh(sprayGeo, shared.foamMat);
      sp.position.set(edgeSide * (9.55 + j * 0.32), -0.30, ((j % 3) - 1) * 0.52);
      sp.scale.set(1.2, 0.45, 0.9);
      group.add(sp);
      foamStrips.push({ mesh: sp, baseX: sp.position.x, phase: j * 1.3 + edgeSide * 2, isSpray: true });
    }
  }

  // Two detailed 3D timber-and-stone arched bridges at x = -5.5 and +5.5
  group.add(buildArchedBridge(-5.5, shared));
  group.add(buildArchedBridge(5.5, shared));

  /* ---- 4. SURROUNDING MEDIEVAL CASTLE STADIUM WALLS, TIERS, TORCHES & PENNANTS ---- */
  const wallX = 9.85;
  const wallZ = 16.95;

  function addCrenellatedWall(cx, cz, length, height, thickness, alongZ) {
    const wallGroup = new THREE.Group();
    wallGroup.position.set(cx, 0, cz);
    if (alongZ) wallGroup.rotation.y = Math.PI * 0.5;

    const body = setShadow(new THREE.Mesh(new THREE.BoxGeometry(length, height, thickness), shared.stoneMat));
    body.position.y = height * 0.5 - 0.12;
    wallGroup.add(body);

    const ledge = setShadow(
      new THREE.Mesh(new THREE.BoxGeometry(length + 0.1, 0.16, thickness + 0.18), shared.stoneLightMat)
    );
    ledge.position.y = height - 0.08;
    wallGroup.add(ledge);

    const merlonSpacing = 1.42;
    const count = Math.max(2, Math.floor(length / merlonSpacing));
    const mGeo = new THREE.BoxGeometry(0.76, 0.42, thickness * 0.62);
    const mcGeo = new THREE.BoxGeometry(0.84, 0.09, thickness * 0.72);
    for (let i = 0; i < count; i++) {
      const mx = -length * 0.5 + (i + 0.5) * (length / count);
      const m = setShadow(new THREE.Mesh(mGeo, shared.stoneMat));
      m.position.set(mx, height + 0.18, 0);
      wallGroup.add(m);

      const mc = setShadow(new THREE.Mesh(mcGeo, shared.stoneLightMat));
      mc.position.set(mx, height + 0.42, 0);
      wallGroup.add(mc);
    }

    group.add(wallGroup);
  }

  // North & South end castle ramparts
  addCrenellatedWall(0, -wallZ, 20.6, 2.25, 1.15, false);
  addCrenellatedWall(0, wallZ, 20.6, 2.15, 1.15, false);

  // Left & Right side stadium walls (split cleanly around the river water-gate at z in [-1.5..+1.5])
  for (const sx of [-wallX, wallX]) {
    addCrenellatedWall(sx, -9.25, 15.2, 1.85, 1.05, true);
    addCrenellatedWall(sx, 9.25, 15.2, 1.85, 1.05, true);

    // Arched river water-gate bridge & iron portcullis grate at z = 0
    const gateLintel = setShadow(new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.85, 3.3), shared.stoneDarkMat));
    gateLintel.position.set(sx, 1.48, 0);
    group.add(gateLintel);
    const gateTop = setShadow(new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.16, 3.4), shared.stoneLightMat));
    gateTop.position.set(sx, 1.94, 0);
    group.add(gateTop);

    // Iron portcullis bars dipping down into the river
    for (let b = -2; b <= 2; b++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.65, 6), shared.ironMat);
      bar.position.set(sx, 0.25, b * 0.44);
      group.add(bar);
    }
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 2.2), shared.ironMat);
    crossBar.position.set(sx, 0.55, 0);
    group.add(crossBar);
  }

  // 4 Corner Watch-Bastions with team-colored pitched roofs
  const bastionGeo = new THREE.CylinderGeometry(1.45, 1.62, 3.6, 8);
  const bastionCapGeo = new THREE.CylinderGeometry(1.62, 1.62, 0.24, 8);
  const bastionRoofGeo = new THREE.ConeGeometry(1.68, 1.45, 8);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bGroup = new THREE.Group();
      bGroup.position.set(sx * 10.35, 0, sz * 17.35);

      const bBody = setShadow(new THREE.Mesh(bastionGeo, shared.stoneMat));
      bBody.position.y = 1.65;
      bGroup.add(bBody);

      const bCap = setShadow(new THREE.Mesh(bastionCapGeo, shared.stoneLightMat));
      bCap.position.y = 3.52;
      bGroup.add(bCap);

      const roofMat = sz > 0 ? shared.clothBlueMat : shared.clothRedMat;
      const bRoof = setShadow(new THREE.Mesh(bastionRoofGeo, roofMat));
      bRoof.position.y = 4.35;
      bGroup.add(bRoof);

      const spire = new THREE.Mesh(shared.pennantFinialGeo, shared.goldMat);
      spire.position.y = 5.12;
      bGroup.add(spire);

      group.add(bGroup);
    }
  }

  // Tiered Stone Spectator Steps & Royal Viewing Alcoves outside left & right walls
  for (const side of [-1, 1]) {
    for (const halfZ of [-8.8, 8.8]) {
      const tierGroup = new THREE.Group();
      tierGroup.position.set(side * 11.4, 0, halfZ);

      for (let t = 0; t < 3; t++) {
        const step = setShadow(
          new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62 + t * 0.52, 12.6), t === 1 ? shared.stoneLightMat : shared.stoneMat)
        );
        step.position.set(side * (t * 0.92), (0.62 + t * 0.52) * 0.5 - 0.35, 0);
        tierGroup.add(step);
      }

      // Rhythmic spectator alcove pillars + back retaining parapet
      const backWall = setShadow(new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.85, 13.0), shared.stoneDarkMat));
      backWall.position.set(side * 2.55, 1.15, 0);
      tierGroup.add(backWall);

      const colGeo = new THREE.BoxGeometry(0.45, 2.35, 0.45);
      for (let c = -2; c <= 2; c++) {
        const col = setShadow(new THREE.Mesh(colGeo, shared.stoneLightMat));
        col.position.set(side * 2.25, 1.35, c * 2.9);
        tierGroup.add(col);
      }

      // Royal viewing box carpet accent matching side's team
      const boxCarpet = new THREE.Mesh(
        new THREE.BoxGeometry(0.98, 0.06, 3.6),
        halfZ > 0 ? shared.clothBlueMat : shared.clothRedMat
      );
      boxCarpet.position.set(side * 0.92, 0.82, 0);
      tierGroup.add(boxCarpet);

      group.add(tierGroup);
    }
  }

  // Flickering Wall Torches (12 sconces) + 4 Warm Dynamic PointLights
  const torches = [];
  const torchPositions = [
    [-9.26, 1.65, -13.2, Math.PI * 0.5],
    [-9.26, 1.65, -5.8, Math.PI * 0.5],
    [-9.26, 1.65, 5.8, Math.PI * 0.5],
    [-9.26, 1.65, 13.2, Math.PI * 0.5],
    [9.26, 1.65, -13.2, -Math.PI * 0.5],
    [9.26, 1.65, -5.8, -Math.PI * 0.5],
    [9.26, 1.65, 5.8, -Math.PI * 0.5],
    [9.26, 1.65, 13.2, -Math.PI * 0.5],
    [-4.8, 1.95, -16.32, 0],
    [4.8, 1.95, -16.32, 0],
    [-4.8, 1.95, 16.32, Math.PI],
    [4.8, 1.95, 16.32, Math.PI],
  ];

  torchPositions.forEach(([tx, ty, tz, ry], idx) => {
    const torch = buildTorch(shared, idx * 1.37);
    torch.group.position.set(tx, ty, tz);
    torch.group.rotation.y = ry;
    group.add(torch.group);
    torches.push(torch);
  });

  // Keep glowing animated torch flames (zero costly per-pixel PointLights!)
  const torchLights = [];

  // Fluttering Royal Cloth Pennants along stadium walls
  const pennants = [];
  const pennantSpecs = [
    [-9.85, 1.75, -11.5, 'enemy'],
    [9.85, 1.75, -11.5, 'enemy'],
    [-9.85, 1.75, -3.6, 'enemy'],
    [9.85, 1.75, -3.6, 'enemy'],
    [0, 2.15, -16.95, 'enemy'],
    [-9.85, 1.75, 3.6, 'player'],
    [9.85, 1.75, 3.6, 'player'],
    [-9.85, 1.75, 11.5, 'player'],
    [9.85, 1.75, 11.5, 'player'],
    [0, 2.15, 16.95, 'player'],
  ];
  pennantSpecs.forEach(([px, py, pz, team], idx) => {
    const p = buildPennant(team, shared, idx * 0.92);
    p.group.position.set(px, py, pz);
    p.group.rotation.y = px < 0 ? 0.15 : px > 0 ? Math.PI - 0.15 : 0.25;
    group.add(p.group);
    pennants.push(p);
  });

  /* ---- 5. OUTER SCULPTED PINE TREES & MOSSY BOULDERS ---- */
  const envRand = mulberry32(6047);

  // Forest pine clusters framing left, right, north, and south outer ridges
  const treeCoords = [
    // Left forest
    [-15.2, -16.5], [-16.8, -12.0], [-14.8, -7.2], [-17.4, -3.2],
    [-15.5, 3.0], [-17.2, 7.6], [-15.0, 12.2], [-16.6, 16.8],
    [-19.5, -14.2], [-19.8, -6.4], [-19.2, 5.8], [-19.6, 14.5],
    // Right forest
    [15.2, -16.2], [16.9, -11.6], [14.9, -6.8], [17.3, -3.0],
    [15.6, 3.2], [17.1, 8.0], [15.1, 12.6], [16.8, 17.0],
    [19.4, -13.8], [19.9, -5.9], [19.1, 6.2], [19.5, 14.2],
    // North & South outer backdrop groves
    [-7.8, -20.2], [-2.8, -21.0], [3.2, -20.6], [8.2, -20.0],
    [-8.0, 20.4], [-3.0, 21.2], [3.4, 20.8], [8.4, 20.2],
  ];

  treeCoords.forEach(([tx, tz], idx) => {
    const jitterX = (envRand() - 0.5) * 1.1;
    const jitterZ = (envRand() - 0.5) * 1.1;
    const scale = 0.85 + envRand() * 0.52;
    const tree = buildPineTree(shared, scale, idx);
    tree.position.set(tx + jitterX, -0.46, tz + jitterZ);
    tree.rotation.y = envRand() * Math.PI * 2;
    group.add(tree);
  });

  // Sculpted mossy boulders along outer riverbanks & perimeter hills
  const boulderCoords = [
    [-11.8, -1.65], [-13.4, 1.55], [11.9, -1.6], [13.5, 1.6],
    [-14.6, -10.4], [-14.5, 10.2], [14.7, -10.0], [14.6, 10.6],
    [-12.6, -19.0], [12.8, -18.8], [-12.5, 19.2], [12.7, 19.0],
    [-5.8, -19.4], [5.8, -19.4], [-16.2, 0.2], [16.2, -0.2],
  ];
  for (const [bx, bz] of boulderCoords) {
    const b = setShadow(new THREE.Mesh(shared.boulderGeo, shared.boulderMat));
    const sx = 0.75 + envRand() * 0.95;
    const sy = 0.55 + envRand() * 0.65;
    const sz = 0.75 + envRand() * 0.95;
    b.scale.set(sx, sy, sz);
    b.position.set(bx, -0.42 + sy * 0.28, bz);
    b.rotation.set(envRand() * 2, envRand() * 3, envRand() * 2);
    group.add(b);
  }

  /* ---- 6. ALL 6 SCULPTED 3D CASTLE TOWERS ---- */
  const towerSpecs = [
    { id: 'e-left', team: 'enemy', kind: 'wing', gx: 3.5, gy: 6.5 },
    { id: 'e-right', team: 'enemy', kind: 'wing', gx: 14.5, gy: 6.5 },
    { id: 'e-king', team: 'enemy', kind: 'king', gx: 9.0, gy: 2.7 },
    { id: 'p-left', team: 'player', kind: 'wing', gx: 3.5, gy: 25.5 },
    { id: 'p-right', team: 'player', kind: 'wing', gx: 14.5, gy: 25.5 },
    { id: 'p-king', team: 'player', kind: 'king', gx: 9.0, gy: 29.3 },
  ];

  const castleShadowMat = new THREE.MeshBasicMaterial({
    color: 0x09160a,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const towerMap = new Map();
  const towerList = [];
  for (const spec of towerSpecs) {
    const tObj = buildTower(spec, textures, shared);

    // Baked soft ground contact shadow under castle (replaces expensive real-time shadowMap pass!)
    const sw = spec.kind === 'king' ? 4.35 : 3.45;
    const sh = spec.kind === 'king' ? 4.15 : 3.35;
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), castleShadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(-0.36, 0.025, -0.32);
    tObj.aliveGroup.add(shadowPlane);

    // Batch static castle masonry, ruined rubble, AND Princess/King defender sub-meshes!
    const tSkip = new Set();
    tSkip.add(shadowPlane);
    if (tObj.bannerPivots) tObj.bannerPivots.forEach((bp) => tSkip.add(bp));
    if (tObj.princess && tObj.princess.group) {
      tSkip.add(tObj.princess.group);
      batchHeroRig(tObj.princess.group);
    }
    if (tObj.king && tObj.king.group) {
      tSkip.add(tObj.king.group);
      batchHeroRig(tObj.king.group);
    }
    if (tObj.cannon && tObj.cannon.group) tSkip.add(tObj.cannon.group);
    batchStaticByMaterial(tObj.aliveGroup, tSkip);
    batchStaticByMaterial(tObj.ruinedGroup, null);

    group.add(tObj.root);
    towerMap.set(spec.id, tObj);
    towerList.push(tObj);
  }

  // Batch ~1000 static stadium walls, merlons, bridges, trees, boulders & turf into ~14 draw calls!
  const stadiumSkip = new Set();
  stadiumSkip.add(waterMesh);
  for (let i = 0; i < foamStrips.length; i++) stadiumSkip.add(foamStrips[i].mesh);
  for (let i = 0; i < torches.length; i++) stadiumSkip.add(torches[i].group);
  for (let i = 0; i < pennants.length; i++) stadiumSkip.add(pennants[i].group);
  for (let i = 0; i < towerList.length; i++) stadiumSkip.add(towerList[i].root);
  batchStaticByMaterial(group, stadiumSkip);

  /* ---- 7. HELPER: getTowerTopWorldPos(tower) ---- */
  function getTowerTopWorldPos(tower) {
    if (!tower) return new THREE.Vector3(0, 4.0, 0);
    const id = typeof tower === 'string' ? tower : tower.id;
    const ref = id ? towerMap.get(id) : null;

    const gx = typeof tower === 'object' && typeof tower.x === 'number'
      ? tower.x
      : (ref ? ref.gx : 9.0);
    const gy = typeof tower === 'object' && typeof tower.y === 'number'
      ? tower.y
      : (ref ? ref.gy : 16.0);
    const isKing = typeof tower === 'object' && tower.kind
      ? tower.kind === 'king'
      : (ref ? ref.kind === 'king' : false);
    const isAlive = typeof tower === 'object' && typeof tower.alive === 'boolean'
      ? tower.alive
      : true;

    const topY = isAlive ? (isKing ? 4.95 : 4.10) : 1.15;
    return new THREE.Vector3(gridToWorldX(gx), topY, gridToWorldZ(gy));
  }

  /* ---- 8. FRAME UPDATE ANIMATION LOOP ---- */
  const flashColor = new THREE.Color(0xfff4d6);

  function update(engine, dt, animT) {
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0), 0.1);
    const t = Number.isFinite(animT) ? animT : 0;
    const isNight = scene.userData.arenaTheme === 'night';

    // 1. Scroll flowing river water + shimmer ripples
    textures.waterMap.offset.x = (textures.waterMap.offset.x + safeDt * 0.24) % 1;
    textures.waterBump.offset.x = (textures.waterBump.offset.x + safeDt * 0.32) % 1;
    textures.waterBump.offset.y = Math.sin(t * 0.85) * 0.04;

    for (let i = 0; i < foamStrips.length; i++) {
      const f = foamStrips[i];
      if (f.isSpray) {
        const pulse = 0.82 + Math.sin(t * 5.2 + f.phase) * 0.24;
        f.mesh.scale.set(1.2 * pulse, 0.45 * pulse, 0.9 * pulse);
        f.mesh.position.y = -0.31 + Math.sin(t * 4.4 + f.phase) * 0.03;
      } else {
        f.mesh.position.x = f.baseX + Math.sin(t * 2.6 + f.phase) * 0.16;
      }
    }

    // 2. Flicker wall torches & dynamic night-enhanced torchlights
    for (let i = 0; i < torches.length; i++) {
      const tc = torches[i];
      const f1 = Math.sin(t * 11.5 + tc.phase);
      const f2 = Math.cos(t * 17.3 + tc.phase * 1.7);
      const scaleY = (isNight ? 1.18 : 0.95) + f1 * 0.14 + f2 * 0.08;
      const scaleXZ = (isNight ? 1.12 : 0.95) + f2 * 0.08;
      tc.flameOuter.scale.set(scaleXZ, scaleY, scaleXZ);
      tc.flameOuter.rotation.z = f1 * 0.12;
      tc.flameInner.scale.set(scaleXZ * 0.92, scaleY * 0.95, scaleXZ * 0.92);
    }

    const baseLightIntensity = isNight ? 3.8 : 0.85;
    for (let i = 0; i < torchLights.length; i++) {
      const tl = torchLights[i];
      const flicker = Math.sin(t * 9.8 + tl.phase) * 0.35 + Math.cos(t * 16.1 + tl.phase) * 0.2;
      tl.light.intensity = Math.max(0.2, baseLightIntensity + flicker * (isNight ? 0.9 : 0.25));
    }

    // 3. Flutter royal cloth pennants in traveling breeze wave
    for (let i = 0; i < pennants.length; i++) {
      const p = pennants[i];
      for (let s = 0; s < p.segs.length; s++) {
        p.segs[s].rotation.y = Math.sin(t * 3.8 + p.phase - s * 0.85) * (0.14 + s * 0.09);
      }
    }

    // 4. Sync & animate all 6 3D Castle Towers
    const engineTowersById = new Map();
    if (engine && Array.isArray(engine.towers)) {
      for (let i = 0; i < engine.towers.length; i++) {
        const et = engine.towers[i];
        if (et && et.id) engineTowersById.set(et.id, et);
      }
    }

    for (let i = 0; i < towerList.length; i++) {
      const tw = towerList[i];
      const et = engineTowersById.get(tw.id);

      const alive = et ? Boolean(et.alive) : true;
      tw.aliveGroup.visible = alive;
      tw.ruinedGroup.visible = !alive;

      // Subtle breeze sway on draped castle wall banners
      for (let b = 0; b < tw.bannerPivots.length; b++) {
        const bp = tw.bannerPivots[b];
        bp.pivot.rotation.x = bp.sign * (0.04 + Math.sin(t * 2.4 + i * 1.1) * 0.035);
      }

      if (!alive) continue;

      // Hit flash pulse (zero allocations, cached original emissives)
      const hitFlash = et ? (et.hitFlash || 0) : 0;
      if (hitFlash > 0) {
        const intensity = Math.min(1, hitFlash / 0.14) * 0.65;
        for (let m = 0; m < tw.towerMats.flashList.length; m++) {
          const item = tw.towerMats.flashList[m];
          item.mat.emissive.copy(flashColor);
          item.mat.emissiveIntensity = intensity;
        }
        tw.wasFlashing = true;
      } else if (tw.wasFlashing) {
        for (let m = 0; m < tw.towerMats.flashList.length; m++) {
          const item = tw.towerMats.flashList[m];
          item.mat.emissive.copy(item.origColor);
          item.mat.emissiveIntensity = item.origIntensity;
        }
        tw.wasFlashing = false;
      }

      // Compute smooth target facing rotation from engine tower.aimAngle
      const defaultAim = tw.team === 'player' ? -Math.PI * 0.5 : Math.PI * 0.5;
      const aimAngle = et && typeof et.aimAngle === 'number' ? et.aimAngle : defaultAim;
      const targetRotY = Math.PI * 0.5 - aimAngle;
      tw.currentRotY += angleDiff(targetRotY, tw.currentRotY) * Math.min(1, safeDt * 12);

      const recoil = et ? Math.max(0, Math.min(1, et.recoil || 0)) : 0;
      const breath = Math.sin(t * 2.6 + i * 1.4);

      if (tw.kind === 'wing' && tw.princess) {
        const pr = tw.princess;
        pr.aimPivot.rotation.y = tw.currentRotY;
        pr.body.position.y = breath * 0.025;
        pr.body.rotation.x = -recoil * 0.14;
        pr.bowArm.position.z = 0.06 - recoil * 0.08;
        pr.bowArm.rotation.x = -recoil * 0.16;
        pr.drawArm.position.z = 0.04 - (1 - recoil) * 0.06 + recoil * 0.10;
        pr.arrowGroup.visible = recoil < 0.72;
        pr.arrowGroup.position.z = 0.06 - (1 - recoil) * 0.07;
      } else if (tw.kind === 'king' && tw.king && tw.cannon) {
        const kg = tw.king;
        const cn = tw.cannon;
        const awake = et ? Boolean(et.awake) : false;
        const targetWake = et && typeof et.wakeAnim === 'number' ? et.wakeAnim : (awake ? 1 : 0);
        tw.wakeProgress += (targetWake - tw.wakeProgress) * Math.min(1, safeDt * 10);
        const w = easeOutCubic(tw.wakeProgress);

        // Open twin royal turret hatch flaps & smoothly elevate bronze King Cannon
        const doorAngle = w * (Math.PI * 0.58);
        cn.leftDoorPivot.rotation.z = doorAngle;
        cn.rightDoorPivot.rotation.z = -doorAngle;

        cn.liftGroup.visible = w > 0.02;
        cn.liftGroup.position.y = tw.deckY - 0.72 + w * 1.10;
        cn.turretPivot.rotation.y = tw.currentRotY;

        // Cannon barrel punchy recoil kickback & upward muzzle pitch
        cn.barrelPivot.position.z = -recoil * 0.24;
        cn.barrelPivot.rotation.x = -recoil * 0.22;

        // Crowned Chang King animation (calm regal wave while asleep, battle stance when awake!)
        if (w < 0.1) {
          // Asleep: gently faces battlefield, breathes & waves regally
          const idleRot = tw.team === 'player' ? Math.PI : 0;
          kg.aimPivot.rotation.y = idleRot + Math.sin(t * 0.9 + i) * 0.14;
          kg.body.position.y = breath * 0.03;
          kg.body.rotation.x = 0;
          // Periodic regal right-hand wave
          const waveCycle = Math.max(0, Math.sin(t * 1.1 + i * 2.0) - 0.35) / 0.65;
          kg.rightArm.rotation.z = waveCycle * (0.95 + Math.sin(t * 8.0) * 0.24);
          kg.rightArm.rotation.x = -waveCycle * 0.35;
          kg.leftArm.rotation.z = -0.06;
          kg.leftArm.rotation.x = 0;
          kg.headGroup.rotation.x = Math.sin(t * 1.3 + i) * 0.06;
        } else {
          // Awake: tracks targets with the cannon & reacts enthusiastically on shot recoil!
          kg.aimPivot.rotation.y = tw.currentRotY;
          kg.body.position.y = breath * 0.035 + recoil * 0.06;
          kg.body.rotation.x = 0.08 - recoil * 0.12;
          kg.rightArm.rotation.z = 0.28 + recoil * 0.55;
          kg.rightArm.rotation.x = -0.35 - recoil * 0.35;
          kg.leftArm.rotation.z = -0.24 - recoil * 0.35;
          kg.leftArm.rotation.x = -0.22;
          kg.headGroup.rotation.x = -0.04 - recoil * 0.10;
        }
      }
    }
  }

  return {
    group,
    update,
    getTowerTopWorldPos,
  };
}
