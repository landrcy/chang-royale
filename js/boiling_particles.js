/* ==========================================================================
   Chang Royale — Event-Driven 10-Type GPU-Instanced Boiling Particle System
   Pop-Art Comic-Book Shading + 11–13fps Hand-Drawn Line Boil (Three.js r170)

   STRICT CAUSALITY:
   - Zero random ambient/idle particles! Every particle spawns strictly from
     explicit gameplay events (impacts, deploys, charges, dashes, spells,
     explosions, death bombs, tower collapses, and causal bubble pops).
   - Locked 60 FPS GPU Instancing: ALL 10 particle types run on 10
     THREE.InstancedMesh pools (DynamicDrawUsage, frustumCulled = false,
     castShadow = false, receiveShadow = false) -> only 10 WebGL draw calls
     total for up to 550+ live particles, and 0 draw work when idle!
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();
const _white = new THREE.Color(0xffffff);

const INK_HEX = 0x0d0d14;
const PAPER_HEX = 0xfffdf5;
const CYAN_HEX = 0x00d4ff;
const MAGENTA_HEX = 0xff006e;
const YELLOW_HEX = 0xffe600;
const CRIMSON_HEX = 0xff1e38;
const ORANGE_HEX = 0xff6b1a;
const GOLD_HEX = 0xf5c542;
const VIOLET_HEX = 0xa855f7;
const EMERALD_HEX = 0x22c55e;
const LIME_HEX = 0x84cc16;
const FROST_HEX = 0x7dd3fc;
const TEAM_BLUE_HEX = 0x3b82f6;
const TEAM_RED_HEX = 0xef4444;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function randRange(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

/* ==========================================================================
   Procedural Pure-Geometric Comic Shapes
   ========================================================================== */
function createStarburstGeometry() {
  const shape = new THREE.Shape();
  const points = 10;
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2;
    const r = i % 2 === 0 ? 1.0 : 0.42;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createElectricBoltGeometry() {
  // Crisp jagged 4-segment comic lightning bolt along +Y (0 .. 1.25)
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.0);
  shape.lineTo(-0.15, 0.34);
  shape.lineTo(0.02, 0.36);
  shape.lineTo(-0.19, 0.78);
  shape.lineTo(0.01, 0.80);
  shape.lineTo(-0.08, 1.25);
  shape.lineTo(0.18, 0.72);
  shape.lineTo(0.02, 0.70);
  shape.lineTo(0.20, 0.28);
  shape.lineTo(0.04, 0.26);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.translate(0, -0.62, 0);
  return geo;
}

function createComicSplatGeometry() {
  // Organic 7-lobed comic ink/poison/frost splat polygon on XZ plane
  const shape = new THREE.Shape();
  const lobes = 7;
  const steps = lobes * 6;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const a = t * Math.PI * 2;
    const wave1 = Math.sin(a * lobes) * 0.22;
    const wave2 = Math.cos(a * (lobes - 2) + 0.8) * 0.11;
    const wave3 = Math.sin(a * 3.0 - 0.5) * 0.08;
    const r = 0.74 + wave1 + wave2 + wave3;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createVelocityChevronGeometry() {
  // Bold directional V-ribbon pointing along +Z
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.32);
  shape.lineTo(0.36, -0.18);
  shape.lineTo(0.21, -0.26);
  shape.lineTo(0.0, 0.05);
  shape.lineTo(-0.21, -0.26);
  shape.lineTo(-0.36, -0.18);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.04, 0);
  return geo;
}

/* ==========================================================================
   Custom GLSL Comic & Line-Boil Instanced Shaders (Three.js r170 safe)
   ========================================================================== */
const GLSL_HASH = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}
`;

function createBubbleMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 12.0 },
      uInkColor: { value: new THREE.Color(INK_HEX) },
      uLightDir: { value: new THREE.Vector3(0.45, 0.82, 0.36).normalize() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif

        vec3 instSeed = vec3(0.0);
        #ifdef USE_INSTANCING
          instSeed = floor(instanceMatrix[3].xyz * 3.0);
        #endif

        float frame = floor(uTime * uBoilFps);
        vec3 qPos = floor(position * 6.5 + 0.5);
        vec3 jitter = hash33(qPos + instSeed + vec3(frame * 1.37, frame * 2.13, frame * 0.71));
        vec3 boiled = position + normal * (jitter.x * 0.042) + jitter * 0.022;

        vec4 localPos = vec4(boiled, 1.0);
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * localPos;
          vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 worldPos = modelMatrix * localPos;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
        #endif

        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      uniform vec3 uLightDir;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        float ndl = dot(N, L);
        float cel = smoothstep(-0.08, 0.04, ndl);
        vec3 col = mix(vColor * 0.68, vColor * 1.12, cel);

        // Hard-edged comic glossy bubble highlight dot
        float spec = step(0.62, pow(max(dot(N, H), 0.0), 18.0));
        // Secondary rim glint
        float spec2 = step(0.84, max(dot(N, normalize(vec3(-0.6, 0.5, 0.5) + V)), 0.0)) * 0.45;
        col = mix(col, vec3(1.0, 0.995, 0.96), clamp(spec * 0.92 + spec2, 0.0, 1.0));

        // Thick hand-drawn Fresnel dark ink rim
        float fresnel = 1.0 - max(dot(N, V), 0.0);
        float rim = smoothstep(0.50, 0.64, fresnel);
        col = mix(col, uInkColor, rim);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createPopRingMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 11.0 },
      uInkColor: { value: new THREE.Color(INK_HEX) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying float vRadial;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif

        vec3 instSeed = vec3(0.0);
        #ifdef USE_INSTANCING
          instSeed = floor(instanceMatrix[3].xyz * 2.5);
        #endif

        float frame = floor(uTime * uBoilFps);
        float r = length(position.xz);
        vRadial = clamp((r - 0.72) / 0.28, 0.0, 1.0);

        float ang = atan(position.z, position.x);
        float h = hash31(vec3(floor(ang * 4.0), frame, instSeed.x + instSeed.z)) * 2.0 - 1.0;
        vec3 displaced = position;
        displaced.xz *= (1.0 + h * 0.085);

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      varying vec3 vColor;
      varying float vRadial;
      void main() {
        // Bold ink border on inner & outer edge of the pop ring
        float edgeInk = step(vRadial, 0.19) + step(0.81, vRadial);
        vec3 col = mix(vColor, uInkColor, clamp(edgeInk, 0.0, 1.0));
        gl_FragColor = vec4(col, 0.94);
      }
    `,
  });
}

function createStarburstMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 11.0 },
      uInkColor: { value: new THREE.Color(INK_HEX) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying float vDist;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif

        vec3 instSeed = vec3(0.0);
        #ifdef USE_INSTANCING
          instSeed = floor(instanceMatrix[3].xyz * 2.0);
        #endif

        float frame = floor(uTime * uBoilFps);
        vec3 j = hash33(floor(position * 5.0) + instSeed + vec3(frame));
        vec3 displaced = position;
        displaced.xz += j.xz * 0.055;
        vDist = length(position.xz);

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      varying vec3 vColor;
      varying float vDist;
      void main() {
        // Hot paper-white center -> vibrant fill -> crisp ink rim
        vec3 col = mix(vec3(1.0, 0.99, 0.94), vColor, smoothstep(0.18, 0.42, vDist));
        float rim = smoothstep(0.76, 0.86, vDist);
        col = mix(col, uInkColor, rim);
        gl_FragColor = vec4(col, 0.96);
      }
    `,
  });
}

function createShardMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInkColor: { value: new THREE.Color(INK_HEX) },
      uLightDir: { value: new THREE.Vector3(0.45, 0.82, 0.36).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
        #endif

        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      uniform vec3 uLightDir;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndl = dot(N, normalize(uLightDir));
        float band = step(0.15, ndl) * 0.38 + step(0.72, ndl) * 0.28 + 0.62;
        vec3 col = vColor * band;
        float rim = smoothstep(0.58, 0.72, 1.0 - max(dot(N, V), 0.0));
        col = mix(col, uInkColor, rim * 0.9);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createHalftoneSmokeMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 11.0 },
      uInkColor: { value: new THREE.Color(INK_HEX) },
      uLightDir: { value: new THREE.Vector3(0.45, 0.85, 0.32).normalize() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.85);
        #endif

        vec3 instSeed = vec3(0.0);
        #ifdef USE_INSTANCING
          instSeed = floor(instanceMatrix[3].xyz * 2.5);
        #endif

        float frame = floor(uTime * uBoilFps);
        vec3 j = hash33(floor(position * 5.0) + instSeed + vec3(frame * 1.1));
        vec3 displaced = position + normal * (j.x * 0.045);

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
        #endif

        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      uniform vec3 uLightDir;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndl = dot(N, normalize(uLightDir));

        // 2-band cel shading
        float lit = smoothstep(0.08, 0.16, ndl);
        vec3 col = mix(vColor * 0.56, vColor * 1.06, lit);

        // Rotated screen-space Ben-Day halftone dots inside shadow band
        float c = 0.819;
        float s = 0.573;
        vec2 rotCoord = vec2(gl_FragCoord.x * c - gl_FragCoord.y * s, gl_FragCoord.x * s + gl_FragCoord.y * c);
        vec2 cell = fract(rotCoord / 6.0) - 0.5;
        float dotR = clamp((0.42 - ndl) * 0.52, 0.0, 0.36);
        float isDot = step(length(cell), dotR) * (1.0 - lit);
        col = mix(col, uInkColor, isDot * 0.72);

        // Thick comic ink rim
        float rim = smoothstep(0.54, 0.68, 1.0 - max(dot(N, V), 0.0));
        col = mix(col, uInkColor, rim);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createElectricBoltMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 13.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying float vEdge;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.0, 0.85, 1.0);
        #endif

        vec3 instSeed = vec3(0.0);
        #ifdef USE_INSTANCING
          instSeed = floor(instanceMatrix[3].xyz * 3.0);
        #endif

        float frame = floor(uTime * uBoilFps);
        vec3 j = hash33(floor(position * 8.0) + instSeed + vec3(frame * 1.9));
        vec3 displaced = position;
        displaced.x += j.x * 0.095;
        displaced.z += j.z * 0.065;
        vEdge = clamp(abs(position.x) * 4.5, 0.0, 1.0);

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vEdge;
      void main() {
        vec3 col = mix(vec3(1.0, 1.0, 1.0), vColor, smoothstep(0.2, 0.78, vEdge));
        gl_FragColor = vec4(col, 0.96);
      }
    `,
  });
}

function createSplatMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 11.0 },
      uInkColor: { value: new THREE.Color(INK_HEX) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying float vDist;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.1, 0.1, 0.14);
        #endif

        vec3 instSeed = vec3(0.0);
        #ifdef USE_INSTANCING
          instSeed = floor(instanceMatrix[3].xyz * 2.0);
        #endif

        float frame = floor(uTime * uBoilFps);
        vec3 j = hash33(floor(position * 6.0) + instSeed + vec3(frame));
        vec3 displaced = position;
        displaced.xz += j.xz * 0.04;
        vDist = length(position.xz);

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      varying vec3 vColor;
      varying float vDist;
      void main() {
        float rim = smoothstep(0.68, 0.80, vDist);
        vec3 col = mix(vColor, uInkColor, rim * 0.9);
        gl_FragColor = vec4(col, 0.82);
      }
    `,
  });
}

function createChevronMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 11.0 },
      uInkColor: { value: new THREE.Color(INK_HEX) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.9, 0.0);
        #endif

        float frame = floor(uTime * uBoilFps);
        vec3 j = hash33(floor(position * 8.0) + vec3(frame));
        vec3 displaced = position + j * 0.015;

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
        #endif

        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float rim = smoothstep(0.56, 0.72, 1.0 - abs(dot(N, V)));
        vec3 col = mix(vColor, uInkColor, rim * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createVortexTorusMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uBoilFps: { value: 11.0 },
      uInkColor: { value: new THREE.Color(INK_HEX) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uBoilFps;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_HASH}
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif

        vec3 instSeed = vec3(0.0);
        #ifdef USE_INSTANCING
          instSeed = floor(instanceMatrix[3].xyz * 2.0);
        #endif

        float frame = floor(uTime * uBoilFps);
        vec3 j = hash33(floor(position * 6.0) + instSeed + vec3(frame));
        vec3 displaced = position + normal * (j.x * 0.025);

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
        #endif

        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float rim = smoothstep(0.52, 0.68, 1.0 - max(dot(N, V), 0.0));
        vec3 col = mix(vColor * 1.08, uInkColor, rim);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/* ==========================================================================
   Pool Factory Helper
   ========================================================================== */
function createPool(parent, geometry, material, capacity, name) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  // Prime instanceColor buffer at construction so USE_INSTANCING_COLOR compiles once
  _mat4.makeScale(0, 0, 0);
  for (let i = 0; i < capacity; i++) {
    mesh.setMatrixAt(i, _mat4);
    mesh.setColorAt(i, _white);
  }
  if (mesh.instanceColor) {
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.count = 0;
  parent.add(mesh);

  const items = new Array(capacity);
  for (let i = 0; i < capacity; i++) {
    items[i] = {
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      spinX: 0, spinY: 0, spinZ: 0,
      scale0: 1, scale1: 1,
      sx: 1, sy: 1, sz: 1,
      age: 0, dur: 0.5,
      phase: 0,
      weaveAmp: 0,
      weaveFreq: 0,
      gravity: 0,
      colorHex: 0xffffff,
      popScale: 1,
      dirX: 0, dirY: 1, dirZ: 0,
    };
  }

  return {
    mesh,
    capacity,
    items,
    count: 0,
    prevCount: 0,
  };
}

function allocSlot(pool) {
  if (pool.count < pool.capacity) {
    return pool.items[pool.count++];
  }
  // Recycle oldest slot (index 0) by moving it to the end
  const recycled = pool.items[0];
  pool.items[0] = pool.items[pool.capacity - 1];
  pool.items[pool.capacity - 1] = recycled;
  return recycled;
}

function swapRemove(pool, idx) {
  const last = pool.count - 1;
  if (idx !== last) {
    const tmp = pool.items[idx];
    pool.items[idx] = pool.items[last];
    pool.items[last] = tmp;
  }
  pool.count = last;
}

/* ==========================================================================
   BoilingParticleSystem — 10 GPU-Instanced Event-Driven Pools
   ========================================================================== */
export class BoilingParticleSystem {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'BoilingParticleSystem';
    if (parent) parent.add(this.group);

    this.sharedUniforms = {
      uTime: { value: 0 },
    };

    // --- Build all 10 geometries ---
    const bubbleGeo = new THREE.IcosahedronGeometry(0.28, 1);

    const popRingGeo = new THREE.RingGeometry(0.72, 1.0, 10);
    popRingGeo.rotateX(-Math.PI / 2);

    const starburstGeo = createStarburstGeometry();
    const shardGeo = new THREE.OctahedronGeometry(0.14, 0);
    const smokeGeo = new THREE.DodecahedronGeometry(0.32, 0);
    const speedLineGeo = new THREE.ConeGeometry(0.06, 0.72, 4);
    const boltGeo = createElectricBoltGeometry();
    const splatGeo = createComicSplatGeometry();
    const chevronGeo = createVelocityChevronGeometry();

    const vortexGeo = new THREE.TorusGeometry(0.65, 0.075, 5, 10);
    vortexGeo.rotateX(Math.PI / 2);

    // --- Build all 10 materials ---
    const bubbleMat = createBubbleMaterial(this.sharedUniforms);
    const popRingMat = createPopRingMaterial(this.sharedUniforms);
    const starburstMat = createStarburstMaterial(this.sharedUniforms);
    const shardMat = createShardMaterial();
    const smokeMat = createHalftoneSmokeMaterial(this.sharedUniforms);
    const speedLineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    const boltMat = createElectricBoltMaterial(this.sharedUniforms);
    const splatMat = createSplatMaterial(this.sharedUniforms);
    const chevronMat = createChevronMaterial(this.sharedUniforms);
    const vortexMat = createVortexTorusMaterial(this.sharedUniforms);

    // --- Create all 10 GPU-InstancedMesh pools (total capacity = 560, 10 draw calls max) ---
    this.pools = {
      bubbles: createPool(this.group, bubbleGeo, bubbleMat, 96, 'Pool_BoilingBubbles'),
      popRings: createPool(this.group, popRingGeo, popRingMat, 80, 'Pool_BoilingPopRings'),
      starbursts: createPool(this.group, starburstGeo, starburstMat, 36, 'Pool_Starbursts'),
      shards: createPool(this.group, shardGeo, shardMat, 128, 'Pool_OctahedronShards'),
      smokePuffs: createPool(this.group, smokeGeo, smokeMat, 72, 'Pool_HalftoneSmoke'),
      speedLines: createPool(this.group, speedLineGeo, speedLineMat, 72, 'Pool_SpeedLines'),
      electricBolts: createPool(this.group, boltGeo, boltMat, 48, 'Pool_ElectricBolts'),
      splats: createPool(this.group, splatGeo, splatMat, 40, 'Pool_PlayfieldSplats'),
      chevrons: createPool(this.group, chevronGeo, chevronMat, 48, 'Pool_VelocityChevrons'),
      vortexRings: createPool(this.group, vortexGeo, vortexMat, 40, 'Pool_VortexTorusRings'),
    };

    this.poolList = Object.values(this.pools);
  }

  /* ------------------------------------------------------------------------
     Low-Level Pool Spawners (strictly called by event burst helpers)
     ------------------------------------------------------------------------ */
  spawnBubble(x, y, z, colorHex, scale = 1.0, dur = 0.72, vy = 1.9) {
    const p = allocSlot(this.pools.bubbles);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = randRange(-0.45, 0.45);
    p.vy = vy * randRange(0.8, 1.25);
    p.vz = randRange(-0.45, 0.45);
    p.rx = randRange(0, Math.PI * 2);
    p.ry = randRange(0, Math.PI * 2);
    p.rz = 0;
    p.spinX = randRange(-2.5, 2.5);
    p.spinY = randRange(-2.8, 2.8);
    p.scale0 = scale;
    p.popScale = scale;
    p.age = 0;
    p.dur = dur * randRange(0.82, 1.2);
    p.phase = randRange(0, Math.PI * 2);
    p.weaveAmp = randRange(0.45, 1.15);
    p.weaveFreq = randRange(5.5, 9.0);
    p.colorHex = colorHex;
  }

  spawnPopRing(x, y, z, colorHex, scale0 = 0.25, scale1 = 1.2, dur = 0.28) {
    const p = allocSlot(this.pools.popRings);
    p.x = x;
    p.y = y;
    p.z = z;
    p.rx = 0;
    p.ry = randRange(0, Math.PI * 2);
    p.rz = 0;
    p.scale0 = scale0;
    p.scale1 = scale1;
    p.age = 0;
    p.dur = dur;
    p.colorHex = colorHex;
  }

  spawnStarburst(x, y, z, colorHex, scale = 1.4, dur = 0.16) {
    const p = allocSlot(this.pools.starbursts);
    p.x = x;
    p.y = y;
    p.z = z;
    p.ry = randRange(0, Math.PI * 2);
    p.scale0 = scale;
    p.age = 0;
    p.dur = dur;
    p.colorHex = colorHex;
  }

  spawnShard(x, y, z, vx, vy, vz, colorHex, scale = 1.0, dur = 0.58) {
    const p = allocSlot(this.pools.shards);
    p.x = x;
    p.y = Math.max(0.09, y);
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = randRange(0, Math.PI * 2);
    p.ry = randRange(0, Math.PI * 2);
    p.rz = randRange(0, Math.PI * 2);
    p.spinX = randRange(-11, 11);
    p.spinY = randRange(-11, 11);
    p.spinZ = randRange(-9, 9);
    p.scale0 = scale;
    p.gravity = -18.0;
    p.age = 0;
    p.dur = dur * randRange(0.8, 1.2);
    p.colorHex = colorHex;
  }

  spawnSmokePuff(x, y, z, vx, vy, vz, colorHex, scale = 1.0, dur = 0.65) {
    const p = allocSlot(this.pools.smokePuffs);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = randRange(0, Math.PI * 2);
    p.ry = randRange(0, Math.PI * 2);
    p.rz = randRange(0, Math.PI * 2);
    p.spinX = randRange(-2.4, 2.4);
    p.spinY = randRange(-2.4, 2.4);
    p.scale0 = scale;
    p.age = 0;
    p.dur = dur * randRange(0.85, 1.18);
    p.colorHex = colorHex;
  }

  spawnSpeedLine(x, y, z, dx, dy, dz, speed, colorHex, scale = 1.0, dur = 0.19) {
    const len = Math.hypot(dx, dy, dz) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const nz = dz / len;
    const p = allocSlot(this.pools.speedLines);
    p.x = x;
    p.y = y;
    p.z = z;
    p.dirX = nx;
    p.dirY = ny;
    p.dirZ = nz;
    p.vx = nx * speed;
    p.vy = ny * speed;
    p.vz = nz * speed;
    p.scale0 = scale;
    p.age = 0;
    p.dur = dur * randRange(0.85, 1.15);
    p.colorHex = colorHex;
  }

  spawnElectricBolt(x, y, z, colorHex, scale = 1.0, dur = 0.24, tilt = 0.6) {
    const p = allocSlot(this.pools.electricBolts);
    p.x = x;
    p.y = y;
    p.z = z;
    p.rx = randRange(-tilt, tilt);
    p.ry = randRange(0, Math.PI * 2);
    p.rz = randRange(-tilt, tilt);
    p.scale0 = scale;
    p.age = 0;
    p.dur = dur * randRange(0.85, 1.2);
    p.colorHex = colorHex;
  }

  spawnSplat(x, z, colorHex, scale = 1.2, dur = 1.45) {
    const p = allocSlot(this.pools.splats);
    p.x = x;
    p.y = 0.055;
    p.z = z;
    p.ry = randRange(0, Math.PI * 2);
    p.scale0 = scale;
    p.age = 0;
    p.dur = dur;
    p.colorHex = colorHex;
  }

  spawnChevron(x, y, z, yaw, colorHex, scale = 1.0, speed = 2.8, dur = 0.26) {
    const p = allocSlot(this.pools.chevrons);
    p.x = x;
    p.y = y;
    p.z = z;
    p.ry = yaw;
    // Drift gently backward opposite travel direction for kinetic wake feel
    p.vx = -Math.sin(yaw) * speed;
    p.vy = 0.22;
    p.vz = -Math.cos(yaw) * speed;
    p.scale0 = scale;
    p.age = 0;
    p.dur = dur;
    p.colorHex = colorHex;
  }

  spawnVortexRing(x, y, z, colorHex, scale0 = 0.55, scale1 = 1.45, vy = 2.1, dur = 0.54) {
    const p = allocSlot(this.pools.vortexRings);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vy = vy;
    p.rx = randRange(-0.12, 0.12);
    p.ry = randRange(0, Math.PI * 2);
    p.rz = randRange(-0.12, 0.12);
    p.spinY = randRange(5.0, 8.5) * (Math.random() < 0.5 ? 1 : -1);
    p.scale0 = scale0;
    p.scale1 = scale1;
    p.age = 0;
    p.dur = dur;
    p.colorHex = colorHex;
  }

  /* ------------------------------------------------------------------------
     High-Level Event-Driven Burst Helpers
     ------------------------------------------------------------------------ */
  burstDeploy(x, z, team, isSignature = false) {
    const accent = isSignature ? GOLD_HEX : team === 'enemy' ? TEAM_RED_HEX : TEAM_BLUE_HEX;
    const secondary = isSignature ? VIOLET_HEX : team === 'enemy' ? YELLOW_HEX : CYAN_HEX;

    // Rising 3D Vortex Torus Rings
    this.spawnVortexRing(x, 0.18, z, accent, 0.6, isSignature ? 1.85 : 1.35, 2.3, 0.52);
    if (isSignature) {
      this.spawnVortexRing(x, 0.45, z, secondary, 0.9, 2.15, 2.9, 0.62);
      this.spawnStarburst(x, 0.08, z, GOLD_HEX, 1.85, 0.18);
    }

    // Boiling Ink Pop-Ring(s)
    this.spawnPopRing(x, 0.07, z, INK_HEX, 0.35, isSignature ? 2.1 : 1.45, 0.32);
    this.spawnPopRing(x, 0.08, z, accent, 0.25, isSignature ? 1.75 : 1.2, 0.28);

    // Rising Boiling 3D Bubbles (will auto-pop into pop-rings + droplets!)
    const bCount = isSignature ? 6 : 3;
    for (let i = 0; i < bCount; i++) {
      const a = (i / bCount) * Math.PI * 2 + randRange(-0.25, 0.25);
      const r = randRange(0.25, isSignature ? 0.95 : 0.6);
      this.spawnBubble(
        x + Math.cos(a) * r,
        0.25 + randRange(0, 0.3),
        z + Math.sin(a) * r,
        i % 2 === 0 ? accent : secondary,
        randRange(0.65, isSignature ? 1.15 : 0.9),
        randRange(0.45, 0.72),
        randRange(1.8, 2.9)
      );
    }

    // Snappy radial speed lines & shards
    const sCount = isSignature ? 8 : 4;
    for (let i = 0; i < sCount; i++) {
      const a = (i / sCount) * Math.PI * 2;
      this.spawnSpeedLine(
        x + Math.cos(a) * 0.25,
        0.22,
        z + Math.sin(a) * 0.25,
        Math.cos(a),
        0.55,
        Math.sin(a),
        5.5,
        i % 2 === 0 ? PAPER_HEX : accent,
        isSignature ? 1.15 : 0.85,
        0.18
      );
    }
  }

  burstHit(x, y, z, color = YELLOW_HEX, heavy = false) {
    const colHex = typeof color === 'number' ? color : YELLOW_HEX;
    const hitY = Math.max(0.18, y || 0.75);

    if (heavy) {
      // Crisp 160ms 10-point comic starburst
      this.spawnStarburst(x, 0.08, z, colHex, 1.45, 0.16);
      // Double concentric Boiling Ink Pop-Rings
      this.spawnPopRing(x, 0.075, z, INK_HEX, 0.3, 1.65, 0.28);
      this.spawnPopRing(x, hitY * 0.65, z, colHex, 0.22, 1.25, 0.24);
      // Ground ink splat on heavy chops/slams
      this.spawnSplat(x, z, INK_HEX, 0.92, 1.15);
    } else {
      this.spawnPopRing(x, hitY, z, colHex, 0.14, 0.68, 0.18);
    }

    // Bouncing Octahedron Shards
    const shardCount = heavy ? 8 : 3;
    for (let i = 0; i < shardCount; i++) {
      const a = randRange(0, Math.PI * 2);
      const spd = randRange(heavy ? 2.8 : 1.6, heavy ? 6.2 : 3.6);
      this.spawnShard(
        x,
        hitY,
        z,
        Math.cos(a) * spd,
        randRange(heavy ? 3.2 : 1.8, heavy ? 6.4 : 3.8),
        Math.sin(a) * spd,
        i % 3 === 0 ? PAPER_HEX : colHex,
        randRange(heavy ? 0.85 : 0.55, heavy ? 1.35 : 0.85),
        heavy ? 0.58 : 0.38
      );
    }

    // Radial Impact Speed Lines
    const lineCount = heavy ? 6 : 3;
    for (let i = 0; i < lineCount; i++) {
      const a = (i / lineCount) * Math.PI * 2 + randRange(-0.25, 0.25);
      this.spawnSpeedLine(
        x,
        hitY,
        z,
        Math.cos(a),
        randRange(0.15, 0.65),
        Math.sin(a),
        heavy ? 8.5 : 6.0,
        i % 2 === 0 ? PAPER_HEX : colHex,
        heavy ? 1.15 : 0.72,
        heavy ? 0.18 : 0.13
      );
    }

    // Boiling bubbles on heavy impact
    if (heavy) {
      for (let i = 0; i < 3; i++) {
        this.spawnBubble(
          x + randRange(-0.4, 0.4),
          hitY,
          z + randRange(-0.4, 0.4),
          i === 0 ? YELLOW_HEX : colHex,
          randRange(0.65, 1.05),
          randRange(0.42, 0.62),
          randRange(1.8, 2.8)
        );
      }
    }
  }

  burstExplosion(x, z, radius = 2.4, kind = 'fireball') {
    const rad = Math.max(1.0, radius || 2.4);

    let primary = ORANGE_HEX;
    let secondary = YELLOW_HEX;
    let smokeCol = 0x3b363e;
    let splatCol = INK_HEX;
    let power = 1.0;

    switch (kind) {
      case 'rocket':
        primary = CRIMSON_HEX;
        secondary = YELLOW_HEX;
        smokeCol = 0x2e2a34;
        power = 1.45;
        break;
      case 'tower':
        primary = GOLD_HEX;
        secondary = ORANGE_HEX;
        smokeCol = 0x45404a;
        power = 1.5;
        break;
      case 'bomb':
        primary = CRIMSON_HEX;
        secondary = ORANGE_HEX;
        smokeCol = 0x25232b;
        power = 1.3;
        break;
      case 'chang_shell':
        primary = GOLD_HEX;
        secondary = CRIMSON_HEX;
        smokeCol = 0x4b4440;
        power = 0.95;
        break;
      case 'mega_slam':
        primary = MAGENTA_HEX;
        secondary = YELLOW_HEX;
        smokeCol = 0x525260;
        power = 1.25;
        break;
      default: // 'fireball' & fallback
        primary = ORANGE_HEX;
        secondary = YELLOW_HEX;
        smokeCol = 0x383238;
        power = 1.1;
        break;
    }

    // 1. Punchy 10-point comic starburst(s)
    this.spawnStarburst(x, 0.09, z, secondary, rad * 0.85 * power, 0.17);
    if (power >= 1.25) {
      this.spawnStarburst(x, 0.12, z, primary, rad * 0.62 * power, 0.14);
    }

    // 2. Double concentric Boiling Ink Pop-Rings
    this.spawnPopRing(x, 0.07, z, INK_HEX, rad * 0.25, rad * 1.35, 0.36);
    this.spawnPopRing(x, 0.09, z, primary, rad * 0.18, rad * 1.15, 0.30);

    // 3. Playfield Boiling Ink Splat
    this.spawnSplat(x, z, splatCol, rad * 0.95, kind === 'rocket' || kind === 'tower' ? 2.4 : 1.75);

    // 4. Halftone Smoke Puffs (stepped 6-frame comic decay!)
    const smokeCount = Math.round(7 * power);
    for (let i = 0; i < smokeCount; i++) {
      const a = (i / smokeCount) * Math.PI * 2 + randRange(-0.25, 0.25);
      const rOff = randRange(0.1, rad * 0.55);
      const spd = randRange(1.0, 2.6) * power;
      this.spawnSmokePuff(
        x + Math.cos(a) * rOff,
        0.3 + randRange(0, 0.5),
        z + Math.sin(a) * rOff,
        Math.cos(a) * spd,
        randRange(1.8, 3.8) * power,
        Math.sin(a) * spd,
        i % 3 === 0 ? 0x625c68 : smokeCol,
        randRange(0.95, 1.85) * (0.7 + power * 0.3),
        randRange(0.55, 0.95)
      );
    }

    // 5. Bouncing Octahedron Shards
    const shardCount = Math.round(12 * power);
    for (let i = 0; i < shardCount; i++) {
      const a = randRange(0, Math.PI * 2);
      const spd = randRange(2.4, 6.2) * (0.75 + rad * 0.2);
      this.spawnShard(
        x + randRange(-0.35, 0.35),
        0.35 + randRange(0, 0.5),
        z + randRange(-0.35, 0.35),
        Math.cos(a) * spd,
        randRange(4.0, 8.6) * power,
        Math.sin(a) * spd,
        i % 3 === 0 ? secondary : i % 3 === 1 ? primary : PAPER_HEX,
        randRange(0.8, 1.55),
        randRange(0.55, 0.92)
      );
    }

    // 6. Radial Impact Speed Lines
    const lineCount = Math.round(7 * power);
    for (let i = 0; i < lineCount; i++) {
      const a = (i / lineCount) * Math.PI * 2 + randRange(-0.18, 0.18);
      this.spawnSpeedLine(
        x + Math.cos(a) * 0.35,
        0.45,
        z + Math.sin(a) * 0.35,
        Math.cos(a),
        randRange(0.25, 0.8),
        Math.sin(a),
        9.5 * power,
        i % 2 === 0 ? secondary : PAPER_HEX,
        1.15 * power,
        0.2
      );
    }

    // 7. Rising Boiling 3D Bubbles (auto-popping into pop-rings + droplets!)
    const bubbleCount = Math.round(6 * power);
    for (let i = 0; i < bubbleCount; i++) {
      const a = (i / bubbleCount) * Math.PI * 2 + randRange(-0.3, 0.3);
      const rOff = randRange(0.15, rad * 0.65);
      this.spawnBubble(
        x + Math.cos(a) * rOff,
        0.35 + randRange(0, 0.4),
        z + Math.sin(a) * rOff,
        i % 2 === 0 ? primary : secondary,
        randRange(0.8, 1.45) * Math.min(1.3, power),
        randRange(0.45, 0.85),
        randRange(2.1, 3.6)
      );
    }

    // 8. Rising Vortex Torus Ring(s) on monumental blasts
    if (kind === 'rocket' || kind === 'tower' || kind === 'mega_slam') {
      this.spawnVortexRing(x, 0.25, z, primary, rad * 0.35, rad * 1.35, 2.4, 0.56);
      if (kind === 'tower') {
        this.spawnVortexRing(x, 0.65, z, GOLD_HEX, rad * 0.45, rad * 1.55, 3.2, 0.68);
      }
    }
  }

  burstElectric(x, y, z, radius = 2.0) {
    const rad = Math.max(0.8, radius || 2.0);
    const cy = Math.max(0.2, y || 0.7);

    // 13fps jittering Electric Zig-Zag Bolts
    const boltCount = clamp(Math.round(4 + rad * 1.4), 4, 8);
    for (let i = 0; i < boltCount; i++) {
      const a = (i / boltCount) * Math.PI * 2 + randRange(-0.3, 0.3);
      const rOff = i === 0 ? 0 : randRange(0.15, rad * 0.65);
      this.spawnElectricBolt(
        x + Math.cos(a) * rOff,
        cy + randRange(0.05, 0.85),
        z + Math.sin(a) * rOff,
        i % 3 === 0 ? YELLOW_HEX : CYAN_HEX,
        randRange(0.95, 1.65) * Math.min(1.4, 0.75 + rad * 0.25),
        randRange(0.2, 0.34),
        i === 0 ? 0.25 : 0.65
      );
    }

    // Starburst + Double Electric Pop-Rings
    this.spawnStarburst(x, 0.09, z, CYAN_HEX, rad * 0.65, 0.15);
    this.spawnPopRing(x, 0.08, z, INK_HEX, 0.25, rad * 1.15, 0.26);
    this.spawnPopRing(x, 0.09, z, CYAN_HEX, 0.2, rad * 0.95, 0.22);

    // Sparkling shards + electric bubbles
    for (let i = 0; i < 6; i++) {
      const a = randRange(0, Math.PI * 2);
      const spd = randRange(2.5, 5.5);
      this.spawnShard(
        x,
        cy,
        z,
        Math.cos(a) * spd,
        randRange(2.8, 5.6),
        Math.sin(a) * spd,
        i % 2 === 0 ? CYAN_HEX : YELLOW_HEX,
        randRange(0.7, 1.15),
        0.44
      );
    }
    for (let i = 0; i < 3; i++) {
      this.spawnBubble(
        x + randRange(-rad * 0.35, rad * 0.35),
        cy,
        z + randRange(-rad * 0.35, rad * 0.35),
        CYAN_HEX,
        randRange(0.65, 1.0),
        randRange(0.35, 0.55),
        randRange(1.8, 2.7)
      );
    }
  }

  burstFrost(x, z, radius = 2.6) {
    const rad = Math.max(1.0, radius || 2.6);

    // Playfield Frost Splat + double icy pop-rings
    this.spawnSplat(x, z, FROST_HEX, rad * 0.95, 2.0);
    this.spawnPopRing(x, 0.08, z, INK_HEX, 0.35, rad * 1.2, 0.34);
    this.spawnPopRing(x, 0.095, z, CYAN_HEX, 0.25, rad * 1.05, 0.3);
    this.spawnVortexRing(x, 0.22, z, FROST_HEX, rad * 0.4, rad * 1.15, 1.9, 0.54);

    // Crystalline ice octahedron shards
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + randRange(-0.2, 0.2);
      const spd = randRange(2.0, 5.0);
      this.spawnShard(
        x + Math.cos(a) * rad * 0.35,
        0.35,
        z + Math.sin(a) * rad * 0.35,
        Math.cos(a) * spd,
        randRange(3.2, 6.2),
        Math.sin(a) * spd,
        i % 2 === 0 ? FROST_HEX : PAPER_HEX,
        randRange(0.8, 1.35),
        0.6
      );
    }

    // Frost Boiling Bubbles (pop into icy droplets!)
    for (let i = 0; i < 5; i++) {
      const a = randRange(0, Math.PI * 2);
      const rOff = randRange(0.2, rad * 0.7);
      this.spawnBubble(
        x + Math.cos(a) * rOff,
        0.25,
        z + Math.sin(a) * rOff,
        i % 2 === 0 ? FROST_HEX : CYAN_HEX,
        randRange(0.7, 1.15),
        randRange(0.45, 0.78),
        randRange(1.5, 2.5)
      );
    }

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      this.spawnSpeedLine(
        x + Math.cos(a) * 0.3,
        0.3,
        z + Math.sin(a) * 0.3,
        Math.cos(a),
        0.4,
        Math.sin(a),
        7.5,
        PAPER_HEX,
        1.0,
        0.18
      );
    }
  }

  burstPoisonBubbles(x, z, radius = 3.2) {
    const rad = Math.max(0.9, radius || 3.2);
    // Event-driven toxic boiling bubbles rising & auto-popping across the Poison zone
    const count = 4;
    for (let i = 0; i < count; i++) {
      const a = randRange(0, Math.PI * 2);
      const rOff = Math.sqrt(Math.random()) * rad * 0.85;
      this.spawnBubble(
        x + Math.cos(a) * rOff,
        0.18 + randRange(0, 0.25),
        z + Math.sin(a) * rOff,
        i % 2 === 0 ? EMERALD_HEX : LIME_HEX,
        randRange(0.72, 1.28),
        randRange(0.55, 0.92),
        randRange(1.3, 2.3)
      );
    }
    // Occasional subtle green comic splat refresh
    if (Math.random() < 0.45) {
      const a = randRange(0, Math.PI * 2);
      const rOff = randRange(0, rad * 0.45);
      this.spawnSplat(x + Math.cos(a) * rOff, z + Math.sin(a) * rOff, EMERALD_HEX, randRange(0.65, 1.05), 1.0);
    }
  }

  burstRage(x, z, radius = 3.6) {
    const rad = Math.max(1.0, radius || 3.6);
    // Pulsing magenta-violet 3D Boiling Vortex Torus Rings
    this.spawnVortexRing(x, 0.2, z, MAGENTA_HEX, rad * 0.35, rad * 0.95, 2.2, 0.56);
    this.spawnVortexRing(x, 0.42, z, VIOLET_HEX, rad * 0.55, rad * 1.1, 2.8, 0.62);
    this.spawnPopRing(x, 0.08, z, MAGENTA_HEX, rad * 0.28, rad * 0.92, 0.32);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + randRange(-0.3, 0.3);
      const rOff = randRange(0.25, rad * 0.72);
      this.spawnBubble(
        x + Math.cos(a) * rOff,
        0.24,
        z + Math.sin(a) * rOff,
        i % 2 === 0 ? MAGENTA_HEX : VIOLET_HEX,
        randRange(0.7, 1.15),
        randRange(0.45, 0.74),
        randRange(2.0, 3.2)
      );
      this.spawnSpeedLine(
        x + Math.cos(a) * rOff,
        0.25,
        z + Math.sin(a) * rOff,
        0,
        1.0,
        0,
        6.5,
        MAGENTA_HEX,
        0.9,
        0.2
      );
    }
  }

  burstChargeTrail(x, y, z, yaw = 0, color = GOLD_HEX) {
    const colHex = typeof color === 'number' ? color : GOLD_HEX;
    const cy = Math.max(0.18, y || 0.42);
    // Directional Kinetic Velocity Chevrons firing behind charger/dasher/log
    this.spawnChevron(x, cy, z, yaw, colHex, randRange(0.95, 1.3), 2.8, 0.26);
    this.spawnSpeedLine(
      x + randRange(-0.25, 0.25),
      cy,
      z + randRange(-0.25, 0.25),
      -Math.sin(yaw),
      0.22,
      -Math.cos(yaw),
      5.2,
      PAPER_HEX,
      0.78,
      0.16
    );
    if (Math.random() < 0.4) {
      this.spawnShard(
        x + randRange(-0.2, 0.2),
        0.15,
        z + randRange(-0.2, 0.2),
        -Math.sin(yaw) * 2.2 + randRange(-0.9, 0.9),
        randRange(1.8, 3.2),
        -Math.cos(yaw) * 2.2 + randRange(-0.9, 0.9),
        colHex,
        0.65,
        0.36
      );
    }
  }

  burstInkStamp(x, z, radius = 2.6) {
    const rad = Math.max(1.2, radius || 2.6);
    // Royal Violet + Burnished Gold Ink Stamp Splatter!
    this.spawnSplat(x, z, VIOLET_HEX, rad * 1.15, 2.2);
    this.spawnSplat(x + 0.15, z - 0.1, INK_HEX, rad * 0.78, 1.85);
    this.spawnStarburst(x, 0.1, z, GOLD_HEX, rad * 0.95, 0.18);
    this.spawnPopRing(x, 0.08, z, INK_HEX, 0.4, rad * 1.35, 0.36);
    this.spawnPopRing(x, 0.095, z, GOLD_HEX, 0.3, rad * 1.18, 0.32);
    this.spawnVortexRing(x, 0.22, z, VIOLET_HEX, rad * 0.38, rad * 1.25, 2.5, 0.58);
    this.spawnVortexRing(x, 0.5, z, GOLD_HEX, rad * 0.5, rad * 1.35, 3.0, 0.62);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + randRange(-0.2, 0.2);
      const rOff = randRange(0.25, rad * 0.65);
      this.spawnBubble(
        x + Math.cos(a) * rOff,
        0.3,
        z + Math.sin(a) * rOff,
        i % 2 === 0 ? VIOLET_HEX : GOLD_HEX,
        randRange(0.85, 1.3),
        randRange(0.48, 0.8),
        randRange(2.0, 3.2)
      );
    }

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spd = randRange(3.0, 6.0);
      this.spawnShard(
        x + Math.cos(a) * 0.3,
        0.35,
        z + Math.sin(a) * 0.3,
        Math.cos(a) * spd,
        randRange(3.6, 6.8),
        Math.sin(a) * spd,
        i % 2 === 0 ? GOLD_HEX : VIOLET_HEX,
        randRange(0.85, 1.35),
        0.62
      );
      if (i % 2 === 0) {
        this.spawnSpeedLine(x, 0.4, z, Math.cos(a), 0.35, Math.sin(a), 9.0, GOLD_HEX, 1.15, 0.19);
      }
    }
  }

  burstDeath(x, y, z, team) {
    const cy = Math.max(0.25, y || 0.55);
    const tint = team === 'enemy' ? 0xfca5a5 : 0x93c5fd;

    this.spawnPopRing(x, cy, z, INK_HEX, 0.18, 0.95, 0.24);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + randRange(-0.35, 0.35);
      this.spawnSmokePuff(
        x + Math.cos(a) * 0.18,
        cy,
        z + Math.sin(a) * 0.18,
        Math.cos(a) * 1.1,
        randRange(1.2, 2.2),
        Math.sin(a) * 1.1,
        i % 2 === 0 ? PAPER_HEX : tint,
        randRange(0.65, 1.05),
        0.48
      );
    }
    for (let i = 0; i < 3; i++) {
      this.spawnBubble(
        x + randRange(-0.3, 0.3),
        cy + 0.1,
        z + randRange(-0.3, 0.3),
        i === 0 ? MAGENTA_HEX : tint,
        randRange(0.6, 0.95),
        randRange(0.4, 0.65),
        randRange(1.8, 2.9)
      );
    }
    for (let i = 0; i < 4; i++) {
      const a = randRange(0, Math.PI * 2);
      this.spawnShard(
        x,
        cy,
        z,
        Math.cos(a) * randRange(1.5, 3.2),
        randRange(2.2, 4.2),
        Math.sin(a) * randRange(1.5, 3.2),
        i % 2 === 0 ? MAGENTA_HEX : PAPER_HEX,
        0.65,
        0.42
      );
    }
  }

  burstCrownVictory(x, z, team) {
    const accent = team === 'enemy' ? CRIMSON_HEX : GOLD_HEX;
    this.spawnVortexRing(x, 0.35, z, GOLD_HEX, 0.7, 2.4, 2.8, 0.7);
    this.spawnVortexRing(x, 0.85, z, CYAN_HEX, 0.9, 2.8, 3.4, 0.78);
    this.spawnStarburst(x, 0.12, z, GOLD_HEX, 2.4, 0.2);
    this.spawnPopRing(x, 0.1, z, GOLD_HEX, 0.4, 2.8, 0.38);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.spawnBubble(
        x + Math.cos(a) * 0.9,
        0.5,
        z + Math.sin(a) * 0.9,
        i % 2 === 0 ? GOLD_HEX : accent,
        randRange(0.9, 1.35),
        randRange(0.55, 0.95),
        randRange(2.5, 4.0)
      );
      this.spawnShard(
        x,
        1.0,
        z,
        Math.cos(a) * randRange(2.5, 5.5),
        randRange(5.0, 8.0),
        Math.sin(a) * randRange(2.5, 5.5),
        i % 2 === 0 ? GOLD_HEX : CYAN_HEX,
        1.1,
        0.75
      );
    }
  }

  /* ------------------------------------------------------------------------
     Automatic Causal Bubble Pop -> Pop-Ring + 2–3 Droplet Shards
     ------------------------------------------------------------------------ */
  _onBubblePop(b) {
    const sc = b.popScale || 1.0;
    this.spawnPopRing(b.x, Math.max(0.08, b.y), b.z, b.colorHex, 0.18 * sc, 0.72 * sc, 0.22);
    const droplets = 2 + (Math.random() < 0.55 ? 1 : 0);
    for (let i = 0; i < droplets; i++) {
      const a = (i / droplets) * Math.PI * 2 + randRange(-0.4, 0.4);
      const spd = randRange(1.4, 3.0) * sc;
      this.spawnShard(
        b.x,
        b.y,
        b.z,
        Math.cos(a) * spd,
        randRange(1.6, 3.4),
        Math.sin(a) * spd,
        i === 0 ? PAPER_HEX : b.colorHex,
        0.48 * sc,
        0.34
      );
    }
  }

  /* ------------------------------------------------------------------------
     Frame Update — Steps all 10 pools & packs GPU Instance Buffers
     ------------------------------------------------------------------------ */
  update(dt, animT) {
    const safeDt = Math.min(0.05, Math.max(0, dt || 0));
    this.sharedUniforms.uTime.value = typeof animT === 'number'
      ? animT
      : this.sharedUniforms.uTime.value + safeDt;

    // 1. Boiling 3D Bubbles (elastic grow -> buoyant rise/weave -> pre-pop swell -> AUTO POP!)
    {
      const pool = this.pools.bubbles;
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          this._onBubblePop(p);
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        const weave = Math.sin(p.age * p.weaveFreq + p.phase) * p.weaveAmp;
        const weaveZ = Math.cos(p.age * (p.weaveFreq * 0.85) + p.phase) * p.weaveAmp;
        p.x += (p.vx + weave) * safeDt;
        p.y += p.vy * safeDt;
        p.z += (p.vz + weaveZ) * safeDt;
        p.rx += p.spinX * safeDt;
        p.ry += p.spinY * safeDt;

        // 3-phase comic bubble scale envelope
        let env;
        if (t < 0.18) {
          // Elastic grow overshoot
          const u = t / 0.18;
          env = u < 0.7 ? lerp(0.1, 1.18, u / 0.7) : lerp(1.18, 1.0, (u - 0.7) / 0.3);
        } else if (t < 0.8) {
          // Buoyant simmer
          env = 1.0 + Math.sin((t - 0.18) * 18.0) * 0.06;
        } else {
          // Pre-pop swell!
          const u = (t - 0.8) / 0.2;
          env = lerp(1.0, 1.42, u * u);
        }
        const s = Math.max(0.01, p.scale0 * env);
        const squash = 1.0 + Math.sin(p.age * 16.0 + p.phase) * 0.08;
        p.sx = s * squash;
        p.sy = s / squash;
        p.sz = s * squash;
      }
      this._flushPool(pool, false);
    }

    // 2. Boiling Ink Pop-Rings (stepped 11fps comic scale expansion)
    {
      const pool = this.pools.popRings;
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        // Stepped 11fps comic quantization on expansion
        const steppedT = Math.min(1, Math.floor(t * 5.0) / 4.2);
        const ease = 1 - Math.pow(1 - steppedT, 2.2);
        const s = lerp(p.scale0, p.scale1, ease);
        // Quick snap shrink in final 12%
        const endFade = t > 0.88 ? 1 - (t - 0.88) / 0.12 : 1;
        p.sx = Math.max(0.01, s * endFade);
        p.sy = 1.0;
        p.sz = Math.max(0.01, s * endFade);
      }
      this._flushPool(pool, false);
    }

    // 3. 10-Point Starbursts (brief 160ms comic flash)
    {
      const pool = this.pools.starbursts;
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        const env = t < 0.25 ? lerp(0.55, 1.18, t / 0.25) : lerp(1.18, 0.2, (t - 0.25) / 0.75);
        const s = Math.max(0.01, p.scale0 * env);
        p.sx = s;
        p.sy = 1.0;
        p.sz = s;
      }
      this._flushPool(pool, false);
    }

    // 4. Bouncing Octahedron Shards (gravity -18, turf bounce y=0.08, restitution 0.52)
    {
      const pool = this.pools.shards;
      const airDrag = Math.pow(0.985, safeDt * 60);
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        p.vy += p.gravity * safeDt;
        p.vx *= airDrag;
        p.vz *= airDrag;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;

        if (p.y < 0.08) {
          p.y = 0.08;
          if (p.vy < -0.6) {
            p.vy = -p.vy * 0.52;
            p.vx *= 0.68;
            p.vz *= 0.68;
            p.spinX *= 0.72;
            p.spinY *= 0.72;
          } else {
            p.vy = 0;
            p.vx *= 0.8;
            p.vz *= 0.8;
          }
        }

        p.rx += p.spinX * safeDt;
        p.ry += p.spinY * safeDt;
        p.rz += p.spinZ * safeDt;

        const shrink = t > 0.62 ? 1 - (t - 0.62) / 0.38 : 1.0;
        const s = Math.max(0.01, p.scale0 * shrink);
        p.sx = s;
        p.sy = s;
        p.sz = s;
      }
      this._flushPool(pool, false);
    }

    // 5. Halftone Smoke Puffs (stepped 6-frame comic scale decay)
    {
      const pool = this.pools.smokePuffs;
      const drag = Math.pow(0.93, safeDt * 60);
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * drag + 0.35 * safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
        p.rx += p.spinX * safeDt;
        p.ry += p.spinY * safeDt;

        // Stepped 6-frame comic scale decay (pop big -> hold -> 6 discrete shrink steps!)
        const frameIdx = Math.floor(t * 6.0);
        const stepTable = [0.85, 1.18, 1.05, 0.82, 0.56, 0.30];
        const env = stepTable[clamp(frameIdx, 0, 5)];
        const s = Math.max(0.01, p.scale0 * env);
        p.sx = s;
        p.sy = s;
        p.sz = s;
      }
      this._flushPool(pool, false);
    }

    // 6. Radial Impact Speed Lines (tapered wedges snapping radially outward)
    {
      const pool = this.pools.speedLines;
      const drag = Math.pow(0.88, safeDt * 60);
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        p.vx *= drag;
        p.vy *= drag;
        p.vz *= drag;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;

        const thin = Math.max(0.02, (1 - t) * p.scale0);
        const stretch = lerp(0.8, 1.65, t) * p.scale0;
        p.sx = thin;
        p.sy = stretch;
        p.sz = thin;
      }
      this._flushPool(pool, true);
    }

    // 7. Electric Zig-Zag Bolts (13fps crackling jitter)
    {
      const pool = this.pools.electricBolts;
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        const flicker = Math.floor(p.age * 26.0) % 2 === 0 ? 1.0 : 0.78;
        const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;
        const s = Math.max(0.01, p.scale0 * flicker * fade);
        p.sx = s;
        p.sy = s * 1.15;
        p.sz = s;
      }
      this._flushPool(pool, false);
    }

    // 8. Playfield Boiling Ink/Poison/Frost Splats (stepped comic shrink)
    {
      const pool = this.pools.splats;
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        let env = 1.0;
        if (t < 0.08) {
          env = lerp(0.35, 1.06, t / 0.08);
        } else if (t > 0.55) {
          // Stepped comic frame shrink
          const u = (t - 0.55) / 0.45;
          const step = Math.floor(u * 5.0) / 5.0;
          env = Math.max(0.05, 1.0 - step);
        }
        const s = p.scale0 * env;
        p.sx = s;
        p.sy = 1.0;
        p.sz = s;
      }
      this._flushPool(pool, false);
    }

    // 9. Kinetic Velocity Chevrons (directional V-ribbons)
    {
      const pool = this.pools.chevrons;
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
        const env = t < 0.2 ? lerp(0.5, 1.12, t / 0.2) : lerp(1.12, 0.08, (t - 0.2) / 0.8);
        const s = Math.max(0.01, p.scale0 * env);
        p.sx = s;
        p.sy = s;
        p.sz = s * lerp(1.0, 1.45, t);
      }
      this._flushPool(pool, false);
    }

    // 10. 3D Boiling Vortex Torus Rings (rising, spinning 3D rings)
    {
      const pool = this.pools.vortexRings;
      for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.age += safeDt;
        if (p.age >= p.dur) {
          swapRemove(pool, i);
          continue;
        }
        const t = p.age / p.dur;
        p.y += p.vy * safeDt;
        p.ry += p.spinY * safeDt;

        const radScale = lerp(p.scale0, p.scale1, 1 - Math.pow(1 - t, 2.0));
        const thickFade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1.0;
        p.sx = Math.max(0.01, radScale);
        p.sy = Math.max(0.01, thickFade * 1.1);
        p.sz = Math.max(0.01, radScale);
      }
      this._flushPool(pool, false);
    }
  }

  _flushPool(pool, alignDir) {
    const count = pool.count;
    const mesh = pool.mesh;
    mesh.count = count;

    if (count === 0) {
      pool.prevCount = 0;
      return;
    }

    const items = pool.items;
    for (let i = 0; i < count; i++) {
      const p = items[i];
      _pos.set(p.x, p.y, p.z);
      if (alignDir) {
        _dir.set(p.dirX, p.dirY, p.dirZ);
        if (_dir.lengthSq() > 1e-6) {
          _dir.normalize();
          _quat.setFromUnitVectors(_up, _dir);
        } else {
          _quat.identity();
        }
      } else {
        _euler.set(p.rx, p.ry, p.rz);
        _quat.setFromEuler(_euler);
      }
      _scale.set(p.sx, p.sy, p.sz);
      _mat4.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _mat4);
      _col.setHex(p.colorHex);
      mesh.setColorAt(i, _col);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    pool.prevCount = count;
  }

  getActiveCount() {
    let total = 0;
    for (let i = 0; i < this.poolList.length; i++) {
      total += this.poolList[i].count;
    }
    return total;
  }

  clear() {
    for (let i = 0; i < this.poolList.length; i++) {
      const pool = this.poolList[i];
      pool.count = 0;
      pool.prevCount = 0;
      pool.mesh.count = 0;
    }
  }
}
