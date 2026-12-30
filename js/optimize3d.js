/* ==========================================================================
   Chang Royale — WebGL 3D Geometry Batcher & Low-HD Performance Optimizer
   Collapses hundreds of static stadium/castle/bone meshes into minimal draw
   calls while preserving animations, textures, UVs, shadows & hit-flashes.
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nMat = new THREE.Matrix3();
const _col = new THREE.Color();

function mergeGeometryList(entries, withVertexColors, withUV) {
  let totalVerts = 0;
  for (let i = 0; i < entries.length; i++) {
    const g = entries[i].geo;
    const pos = g.attributes.position;
    if (!pos) continue;
    totalVerts += g.index ? g.index.count : pos.count;
  }
  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = withUV ? new Float32Array(totalVerts * 2) : null;
  const colors = withVertexColors ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (let i = 0; i < entries.length; i++) {
    const { geo, matrix, color, metallicBoost } = entries[i];
    const posAttr = geo.attributes.position;
    if (!posAttr) continue;
    let normAttr = geo.attributes.normal;
    if (!normAttr) {
      geo.computeVertexNormals();
      normAttr = geo.attributes.normal;
    }
    const uvAttr = withUV ? geo.attributes.uv : null;
    const idx = geo.index;
    const count = idx ? idx.count : posAttr.count;

    _nMat.getNormalMatrix(matrix);
    const det = matrix.determinant();
    const flip = det < 0;

    if (withVertexColors && color) {
      _col.copy(color);
      // Slight crisp brightness boost for metallic gold/steel so Lambert reads punchy
      if (metallicBoost) {
        _col.multiplyScalar(1.0 + metallicBoost * 0.22);
      }
    }

    for (let k = 0; k < count; k += 3) {
      // Handle winding flip for negatively-scaled mirrored limbs
      const i0 = idx ? idx.getX(k) : k;
      const i1 = idx ? idx.getX(flip ? k + 2 : k + 1) : (flip ? k + 2 : k + 1);
      const i2 = idx ? idx.getX(flip ? k + 1 : k + 2) : (flip ? k + 1 : k + 2);
      const tri = [i0, i1, i2];

      for (let t = 0; t < 3; t++) {
        const vi = tri[t];
        _v.fromBufferAttribute(posAttr, vi).applyMatrix4(matrix);
        const o3 = offset * 3;
        positions[o3] = _v.x;
        positions[o3 + 1] = _v.y;
        positions[o3 + 2] = _v.z;

        _n.fromBufferAttribute(normAttr, vi).applyMatrix3(_nMat).normalize();
        normals[o3] = _n.x;
        normals[o3 + 1] = _n.y;
        normals[o3 + 2] = _n.z;

        if (uvs) {
          const o2 = offset * 2;
          if (uvAttr) {
            uvs[o2] = uvAttr.getX(vi);
            uvs[o2 + 1] = uvAttr.getY(vi);
          } else {
            uvs[o2] = 0;
            uvs[o2 + 1] = 0;
          }
        }

        if (colors) {
          colors[o3] = _col.r;
          colors[o3 + 1] = _col.g;
          colors[o3 + 2] = _col.b;
        }

        offset++;
      }
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Merges all static descendant meshes under `root` (skipping any subtree in `skipSet`)
 * grouped by exact Material + shadow flags. Preserves all textures, UVs, and hierarchy
 * transforms, turning ~1000 stadium meshes into ~15 draw calls.
 */
export function batchStaticByMaterial(root, skipSet) {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const toRemove = [];

  function walk(obj) {
    if (skipSet && skipSet.has(obj)) return;
    if (obj.userData && obj.userData.dynamic) return;

    if (obj.isMesh && obj.geometry && obj.material && !Array.isArray(obj.material)) {
      const mat = obj.material;
      const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: mat,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          hasUV: Boolean(obj.geometry.attributes.uv),
          entries: [],
        };
        buckets.set(key, bucket);
      }
      const relMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
      bucket.entries.push({ geo: obj.geometry, matrix: relMatrix });
      toRemove.push(obj);
      return;
    }

    const kids = obj.children;
    for (let i = 0; i < kids.length; i++) {
      walk(kids[i]);
    }
  }

  walk(root);

  // Only replace buckets with 2+ meshes (leaving single meshes untouched)
  const removeSet = new Set();
  for (const bucket of buckets.values()) {
    if (bucket.entries.length < 2) continue;
    const mergedGeo = mergeGeometryList(bucket.entries, false, bucket.hasUV);
    if (!mergedGeo) continue;
    const mesh = new THREE.Mesh(mergedGeo, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    root.add(mesh);
    for (let i = 0; i < bucket.entries.length; i++) {
      // Find original mesh references matched below
    }
    bucket._merged = true;
  }

  // Remove merged originals cleanly
  for (let i = 0; i < toRemove.length; i++) {
    const obj = toRemove[i];
    const mat = obj.material;
    const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    const b = buckets.get(key);
    if (b && b._merged && obj.parent) {
      obj.parent.remove(obj);
    }
  }
}

/**
 * Merges static direct child meshes inside EVERY animated bone Group of a 3D hero rig
 * into 1 single vertex-colored MeshLambertMaterial mesh per bone!
 * Reduces 60-109 draw calls per hero down to ~6-10 draw calls while keeping 100% of
 * skeletal walk/attack/wing/wheel animations and hit-flashes working identically.
 */
export function batchHeroRig(root, extraDynamicMeshes) {
  const skip = new Set(extraDynamicMeshes || []);
  const sharedVertexMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });

  const rigMaterials = [sharedVertexMat];
  const matOriginals = new Map();
  matOriginals.set(sharedVertexMat, {
    emissive: sharedVertexMat.emissive.clone(),
    intensity: 0,
  });

  function isStaticMergeable(mesh) {
    if (!mesh.isMesh || !mesh.geometry || !mesh.material || Array.isArray(mesh.material)) return false;
    if (skip.has(mesh)) return false;
    if (mesh.userData && mesh.userData.dynamic) return false;
    const mat = mesh.material;
    if (mat.map || mat.transparent || mat.opacity < 0.99) return false;
    if (mat.emissive && mat.emissive.getHex() !== 0 && mat.emissiveIntensity > 0.08) return false;
    if (mat.side === THREE.DoubleSide) return false;
    return true;
  }

  function processGroup(group) {
    const directMeshes = [];
    const childGroups = [];
    for (let i = 0; i < group.children.length; i++) {
      const ch = group.children[i];
      if (ch.isMesh) {
        if (isStaticMergeable(ch)) {
          directMeshes.push(ch);
        } else {
          // Keep dynamic/emissive mesh, turn off receiveShadow to save GPU cost
          ch.receiveShadow = false;
          if (ch.material && !Array.isArray(ch.material) && ch.material.emissive && !matOriginals.has(ch.material)) {
            rigMaterials.push(ch.material);
            matOriginals.set(ch.material, {
              emissive: ch.material.emissive.clone(),
              intensity: ch.material.emissiveIntensity || 0,
            });
          }
        }
      } else {
        childGroups.push(ch);
      }
    }

    if (directMeshes.length >= 1) {
      const entries = [];
      let anyCast = false;
      for (let i = 0; i < directMeshes.length; i++) {
        const m = directMeshes[i];
        m.updateMatrix();
        if (m.castShadow) anyCast = true;
        entries.push({
          geo: m.geometry,
          matrix: m.matrix.clone(),
          color: m.material.color || new THREE.Color(0xffffff),
          metallicBoost: m.material.metalness || 0,
        });
      }
      const mergedGeo = mergeGeometryList(entries, true, false);
      if (mergedGeo) {
        for (let i = 0; i < directMeshes.length; i++) {
          group.remove(directMeshes[i]);
        }
        const mergedMesh = new THREE.Mesh(mergedGeo, sharedVertexMat);
        mergedMesh.castShadow = anyCast;
        mergedMesh.receiveShadow = false; // Huge GPU win: heroes cast shadows onto turf, don't self-sample shadowmap!
        group.add(mergedMesh);
      }
    }

    for (let i = 0; i < childGroups.length; i++) {
      processGroup(childGroups[i]);
    }
  }

  processGroup(root);

  let isFlashing = false;
  function setHitFlash(active) {
    const next = Boolean(active);
    if (next === isFlashing) return;
    isFlashing = next;
    for (let i = 0; i < rigMaterials.length; i++) {
      const mat = rigMaterials[i];
      if (!mat.emissive) continue;
      if (next) {
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 0.85;
      } else {
        const orig = matOriginals.get(mat);
        if (orig) {
          mat.emissive.copy(orig.emissive);
          mat.emissiveIntensity = orig.intensity;
        }
      }
    }
  }

  return { sharedVertexMat, setHitFlash };
}
