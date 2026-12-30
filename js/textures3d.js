/* ==========================================================================
   Chang Royale — Procedural PBR Canvas Textures (Three.js r170)
   High-res tiled meadow turf, beveled castle masonry, weathered oak,
   seamless flowing river water, sandstone lane pavers, brushed metal,
   and woven royal heraldic 'C' banners.
   ========================================================================== */

import * as THREE from '../vendor/three.module.min.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function finalizeTexture(canvas, { isColor = true, repeat = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  // Crisp NearestFilter for low-HD retro-modern pixelated 3D style & fast GPU bandwidth
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/* --------------------------------------------------------------------------
   1. Mowed Clash Royale Checkerboard Grass (2x2 tiles -> aligns 1:1 to grid)
   -------------------------------------------------------------------------- */
function buildGrassTextures() {
  const size = 512;
  const half = size / 2;
  const colorCanvas = makeCanvas(size, size);
  const cctx = colorCanvas.getContext('2d');
  const bumpCanvas = makeCanvas(size, size);
  const bctx = bumpCanvas.getContext('2d');
  const rand = mulberry32(4109);

  // Base 2x2 mowed checkerboard with rich lush sunlit greens
  const tiles = [
    { x: 0, y: 0, base: '#62ad37', hi: '#73be43', lo: '#4e9329', dir: 1 },
    { x: half, y: 0, base: '#4f962b', hi: '#5da636', lo: '#3f7f20', dir: -1 },
    { x: 0, y: half, base: '#4f962b', hi: '#5da636', lo: '#3f7f20', dir: -1 },
    { x: half, y: half, base: '#62ad37', hi: '#73be43', lo: '#4e9329', dir: 1 },
  ];

  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, size, size);

  for (const t of tiles) {
    const grad = cctx.createLinearGradient(t.x, t.y, t.x + half, t.y + half);
    grad.addColorStop(0, t.hi);
    grad.addColorStop(0.52, t.base);
    grad.addColorStop(1, t.lo);
    cctx.fillStyle = grad;
    cctx.fillRect(t.x, t.y, half, half);

    // Subtle mower-direction sheen bands inside each square
    for (let i = 0; i < 16; i++) {
      const stripY = t.y + (i / 16) * half;
      cctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 220, 0.025)' : 'rgba(15, 50, 10, 0.025)';
      cctx.fillRect(t.x, stripY, half, half / 16);
    }

    // Subtle bump contrast per mowed square
    bctx.fillStyle = t.dir > 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    bctx.fillRect(t.x, t.y, half, half);

    // Soft feathered seam blend on tile edge
    cctx.strokeStyle = 'rgba(25, 65, 16, 0.09)';
    cctx.lineWidth = 2;
    cctx.strokeRect(t.x + 1, t.y + 1, half - 2, half - 2);
  }

  // Organic sun-dappled turf patches (wrapped seamlessly)
  for (let i = 0; i < 140; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = 10 + rand() * 26;
    const warm = rand() > 0.45;
    const col = warm ? 'rgba(162, 214, 72, 0.055)' : 'rgba(32, 92, 26, 0.055)';
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        if (px + ox + r < 0 || px + ox - r > size || py + oy + r < 0 || py + oy - r > size) continue;
        const g = cctx.createRadialGradient(px + ox, py + oy, 1, px + ox, py + oy, r);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        cctx.fillStyle = g;
        cctx.beginPath();
        cctx.arc(px + ox, py + oy, r, 0, Math.PI * 2);
        cctx.fill();
      }
    }
  }

  // Dense directional grass blade strokes (color + bump)
  cctx.lineCap = 'round';
  bctx.lineCap = 'round';
  for (let i = 0; i < 6200; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const inLight = ((gx < half) === (gy < half));
    const lean = (inLight ? 1 : -1) * (1.2 + rand() * 2.2) + (rand() - 0.5) * 1.4;
    const len = 4 + rand() * 7;
    const bright = rand();

    if (bright > 0.64) {
      cctx.strokeStyle = inLight ? 'rgba(156, 219, 88, 0.42)' : 'rgba(126, 194, 68, 0.34)';
      bctx.strokeStyle = 'rgba(225, 225, 225, 0.38)';
    } else if (bright < 0.3) {
      cctx.strokeStyle = inLight ? 'rgba(42, 98, 22, 0.35)' : 'rgba(30, 76, 16, 0.40)';
      bctx.strokeStyle = 'rgba(40, 40, 40, 0.36)';
    } else {
      cctx.strokeStyle = inLight ? 'rgba(104, 174, 54, 0.32)' : 'rgba(78, 146, 40, 0.32)';
      bctx.strokeStyle = 'rgba(145, 145, 145, 0.28)';
    }
    cctx.lineWidth = 0.8 + rand() * 0.9;
    bctx.lineWidth = cctx.lineWidth;

    const drawBlade = (ox, oy) => {
      cctx.beginPath();
      cctx.moveTo(gx + ox, gy + oy);
      cctx.lineTo(gx + ox + lean, gy + oy - len);
      cctx.stroke();

      bctx.beginPath();
      bctx.moveTo(gx + ox, gy + oy);
      bctx.lineTo(gx + ox + lean, gy + oy - len);
      bctx.stroke();
    };

    drawBlade(0, 0);
    if (gx < 10) drawBlade(size, 0);
    else if (gx > size - 10) drawBlade(-size, 0);
    if (gy < 12) drawBlade(0, size);
    else if (gy > size - 12) drawBlade(0, -size);
  }

  // Tiny sunlit clover/wildflower micro-specks for richness
  for (let i = 0; i < 42; i++) {
    const fx = rand() * size;
    const fy = rand() * size;
    cctx.fillStyle = rand() > 0.35 ? 'rgba(248, 244, 206, 0.35)' : 'rgba(255, 224, 102, 0.38)';
    cctx.beginPath();
    cctx.arc(fx, fy, 1.0 + rand() * 1.1, 0, Math.PI * 2);
    cctx.fill();
  }

  return {
    grassMap: finalizeTexture(colorCanvas, { isColor: true, repeat: true, anisotropy: 4 }),
    grassBump: finalizeTexture(bumpCanvas, { isColor: false, repeat: true, anisotropy: 4 }),
  };
}

/* --------------------------------------------------------------------------
   2. Beveled Castle Cobblestone Masonry (seamless ashlar courses + bump)
   -------------------------------------------------------------------------- */
function buildStoneTextures() {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const cctx = colorCanvas.getContext('2d');
  const bumpCanvas = makeCanvas(size, size);
  const bctx = bumpCanvas.getContext('2d');
  const rand = mulberry32(9917);

  // Dark recessed mortar bed
  cctx.fillStyle = '#474c54';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#181818';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const mortar = 5;

  function roundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.3, h * 0.3);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  for (let row = 0; row < rows; row++) {
    const y = row * rowH;
    const count = 4 + (row % 2);
    const widths = [];
    let totalW = 0;
    for (let i = 0; i < count; i++) {
      const w = 0.78 + rand() * 0.44;
      widths.push(w);
      totalW += w;
    }
    const offset = (row % 2) * (size / count) * 0.48;
    let cursor = offset;

    for (let i = 0; i < count; i++) {
      const bw = (widths[i] / totalW) * size;
      const tone = 148 + Math.floor((rand() - 0.5) * 34);
      const warm = Math.floor((rand() - 0.42) * 14);
      const rCol = Math.min(235, Math.max(95, tone + warm));
      const gCol = Math.min(232, Math.max(95, tone + Math.floor(warm * 0.5)));
      const bCol = Math.min(230, Math.max(95, tone - Math.floor(warm * 0.4)));
      const mossTint = rand() < 0.16;

      const drawBlock = (bx) => {
        const rx = bx + mortar * 0.5;
        const ry = y + mortar * 0.5;
        const rw = bw - mortar;
        const rh = rowH - mortar;

        // Stone fill gradient (chiseled lighting top-left -> bottom-right)
        const g = cctx.createLinearGradient(rx, ry, rx, ry + rh);
        g.addColorStop(0, `rgb(${Math.min(255, rCol + 18)},${Math.min(255, gCol + 17)},${Math.min(255, bCol + 15)})`);
        g.addColorStop(0.55, `rgb(${rCol},${gCol},${bCol})`);
        g.addColorStop(1, `rgb(${Math.max(55, rCol - 24)},${Math.max(55, gCol - 23)},${Math.max(55, bCol - 20)})`);

        roundedRect(cctx, rx, ry, rw, rh, 6);
        cctx.fillStyle = g;
        cctx.fill();

        // Chiseled top/left bevel highlight & bottom/right shadow
        cctx.save();
        cctx.clip();
        cctx.strokeStyle = 'rgba(255, 252, 244, 0.34)';
        cctx.lineWidth = 3;
        cctx.beginPath();
        cctx.moveTo(rx + 2, ry + rh - 2);
        cctx.lineTo(rx + 2, ry + 2);
        cctx.lineTo(rx + rw - 2, ry + 2);
        cctx.stroke();

        cctx.strokeStyle = 'rgba(30, 34, 42, 0.36)';
        cctx.lineWidth = 3;
        cctx.beginPath();
        cctx.moveTo(rx + rw - 2, ry + 3);
        cctx.lineTo(rx + rw - 2, ry + rh - 2);
        cctx.lineTo(rx + 3, ry + rh - 2);
        cctx.stroke();

        // Subtle weathering speckles inside block
        for (let s = 0; s < 28; s++) {
          const sx = rx + rand() * rw;
          const sy = ry + rand() * rh;
          cctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(25,28,34,0.10)';
          cctx.fillRect(sx, sy, 2 + rand() * 3, 2 + rand() * 2);
        }

        if (mossTint) {
          const mg = cctx.createRadialGradient(rx + rw * 0.25, ry + rh * 0.85, 2, rx + rw * 0.25, ry + rh * 0.85, rh * 0.6);
          mg.addColorStop(0, 'rgba(78, 118, 56, 0.24)');
          mg.addColorStop(1, 'rgba(78, 118, 56, 0)');
          cctx.fillStyle = mg;
          cctx.fillRect(rx, ry, rw, rh);
        }
        cctx.restore();

        // Matching raised stone bump block
        const bHeight = 185 + Math.floor((rand() - 0.5) * 40);
        roundedRect(bctx, rx, ry, rw, rh, 6);
        bctx.fillStyle = `rgb(${bHeight},${bHeight},${bHeight})`;
        bctx.fill();
        roundedRect(bctx, rx + 3, ry + 3, Math.max(4, rw - 6), Math.max(4, rh - 6), 4);
        const innerH = Math.min(248, bHeight + 26);
        bctx.fillStyle = `rgb(${innerH},${innerH},${innerH})`;
        bctx.fill();
      };

      const startX = cursor % size;
      drawBlock(startX);
      if (startX + bw > size) {
        drawBlock(startX - size);
      }
      cursor += bw;
    }
  }

  // Fine porous rock grain across the whole masonry sheet
  for (let i = 0; i < 3600; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const dark = rand() > 0.5;
    cctx.fillStyle = dark ? 'rgba(20,22,28,0.06)' : 'rgba(255,252,245,0.06)';
    cctx.fillRect(px, py, 2, 2);
    bctx.fillStyle = dark ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)';
    bctx.fillRect(px, py, 2, 2);
  }

  return {
    stoneMap: finalizeTexture(colorCanvas, { isColor: true, repeat: true, anisotropy: 4 }),
    stoneBump: finalizeTexture(bumpCanvas, { isColor: false, repeat: true, anisotropy: 4 }),
  };
}

/* --------------------------------------------------------------------------
   3. Weathered Royal Oak Planks (woodMap + woodBump)
   -------------------------------------------------------------------------- */
function buildWoodTextures() {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const cctx = colorCanvas.getContext('2d');
  const bumpCanvas = makeCanvas(size, size);
  const bctx = bumpCanvas.getContext('2d');
  const rand = mulberry32(2843);

  const planks = 6;
  const plankH = size / planks;

  cctx.fillStyle = '#4a2e1a';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#242424';
  bctx.fillRect(0, 0, size, size);

  for (let p = 0; p < planks; p++) {
    const py = p * plankH;
    const baseR = 132 + Math.floor((rand() - 0.5) * 26);
    const baseG = 86 + Math.floor((rand() - 0.5) * 18);
    const baseB = 49 + Math.floor((rand() - 0.5) * 12);

    const g = cctx.createLinearGradient(0, py, 0, py + plankH);
    g.addColorStop(0, `rgb(${baseR + 14},${baseG + 10},${baseB + 6})`);
    g.addColorStop(0.5, `rgb(${baseR},${baseG},${baseB})`);
    g.addColorStop(1, `rgb(${baseR - 18},${baseG - 13},${baseB - 8})`);
    cctx.fillStyle = g;
    cctx.fillRect(0, py + 2, size, plankH - 4);

    bctx.fillStyle = '#b4b4b4';
    bctx.fillRect(0, py + 3, size, plankH - 6);

    // Periodic warped wood grain lines (seamless horizontally)
    const phase = rand() * Math.PI * 2;
    const freq = 1 + Math.floor(rand() * 2);
    for (let f = 0; f < 34; f++) {
      const fy = py + 5 + (f / 34) * (plankH - 10);
      const amp = 1.2 + rand() * 2.5;
      const isDark = rand() > 0.38;
      cctx.strokeStyle = isDark ? 'rgba(46, 26, 12, 0.22)' : 'rgba(210, 158, 102, 0.14)';
      cctx.lineWidth = 0.9 + rand() * 1.3;
      bctx.strokeStyle = isDark ? 'rgba(65, 65, 65, 0.28)' : 'rgba(220, 220, 220, 0.2)';
      bctx.lineWidth = cctx.lineWidth;

      cctx.beginPath();
      bctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const yOff = Math.sin((x / size) * Math.PI * 2 * freq + phase + f * 0.4) * amp;
        if (x === 0) {
          cctx.moveTo(x, fy + yOff);
          bctx.moveTo(x, fy + yOff);
        } else {
          cctx.lineTo(x, fy + yOff);
          bctx.lineTo(x, fy + yOff);
        }
      }
      cctx.stroke();
      bctx.stroke();
    }

    // Occasional wood knot
    if (rand() < 0.55) {
      const kx = 48 + rand() * (size - 96);
      const ky = py + 18 + rand() * (plankH - 36);
      const krx = 10 + rand() * 10;
      const kry = 4 + rand() * 4;
      cctx.fillStyle = 'rgba(42, 23, 10, 0.45)';
      cctx.beginPath();
      cctx.ellipse(kx, ky, krx, kry, 0, 0, Math.PI * 2);
      cctx.fill();
      cctx.strokeStyle = 'rgba(30, 16, 8, 0.38)';
      cctx.lineWidth = 1.5;
      cctx.beginPath();
      cctx.ellipse(kx, ky, krx * 1.4, kry * 1.4, 0, 0, Math.PI * 2);
      cctx.stroke();
    }

    // Plank seam bevel shadow + highlight
    cctx.fillStyle = 'rgba(26, 14, 6, 0.72)';
    cctx.fillRect(0, py, size, 2.5);
    cctx.fillStyle = 'rgba(225, 178, 124, 0.16)';
    cctx.fillRect(0, py + 2.5, size, 1.5);

    // Subtle vertical end-joint + forged iron nail heads
    const joinX = ((p * 173 + 90) % (size - 64)) + 32;
    cctx.fillStyle = 'rgba(28, 15, 6, 0.65)';
    cctx.fillRect(joinX, py + 2, 2.5, plankH - 4);
    for (const dx of [-8, 10]) {
      for (const dy of [14, plankH - 14]) {
        cctx.fillStyle = '#2c2b2e';
        cctx.beginPath();
        cctx.arc(joinX + dx, py + dy, 2.6, 0, Math.PI * 2);
        cctx.fill();
        cctx.fillStyle = 'rgba(220,220,235,0.35)';
        cctx.beginPath();
        cctx.arc(joinX + dx - 0.7, py + dy - 0.7, 1.0, 0, Math.PI * 2);
        cctx.fill();
      }
    }
  }

  return {
    woodMap: finalizeTexture(colorCanvas, { isColor: true, repeat: true, anisotropy: 4 }),
    woodBump: finalizeTexture(bumpCanvas, { isColor: false, repeat: true, anisotropy: 4 }),
  };
}

/* --------------------------------------------------------------------------
   4. Seamless Sparkling River Water (scrollable via offset.x)
   -------------------------------------------------------------------------- */
function buildWaterTextures() {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const cctx = colorCanvas.getContext('2d');
  const bumpCanvas = makeCanvas(size, size);
  const bctx = bumpCanvas.getContext('2d');

  const cImg = cctx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);
  const cd = cImg.data;
  const bd = bImg.data;

  const TAU = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;

      // Strictly periodic multi-octave flowing river wave field
      const w1 = Math.sin(u * 2 + Math.sin(v * 2) * 0.9 + v * 1);
      const w2 = Math.sin(u * 5 - v * 3 + Math.cos(u * 2 + v * 2) * 0.8);
      const w3 = Math.cos(u * 7 + v * 5 + Math.sin(v * 4) * 0.6);
      const w4 = Math.sin(u * 11 - v * 7);

      const height = 0.5 + 0.22 * w1 + 0.14 * w2 + 0.09 * w3 + 0.05 * w4;
      const caustic = Math.pow(Math.max(0, 1 - Math.abs(w2 + w3 * 0.55)), 4.2);
      const sparkle = Math.pow(Math.max(0, (w1 * 0.4 + w3 * 0.4 + w4 * 0.35 + 0.15)), 5.5);

      // Rich royal cerulean-turquoise palette
      let r = 24 + height * 28 + caustic * 78 + sparkle * 150;
      let g = 112 + height * 58 + caustic * 92 + sparkle * 130;
      let b = 166 + height * 54 + caustic * 56 + sparkle * 90;

      const idx = (y * size + x) * 4;
      cd[idx] = Math.min(255, Math.max(0, r | 0));
      cd[idx + 1] = Math.min(255, Math.max(0, g | 0));
      cd[idx + 2] = Math.min(255, Math.max(0, b | 0));
      cd[idx + 3] = 255;

      const bv = Math.min(255, Math.max(0, Math.floor((height * 0.78 + caustic * 0.22) * 255)));
      bd[idx] = bv;
      bd[idx + 1] = bv;
      bd[idx + 2] = bv;
      bd[idx + 3] = 255;
    }
  }

  cctx.putImageData(cImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);

  // Add subtle horizontal flowing current foam streaks (periodic)
  const rand = mulberry32(7331);
  cctx.lineCap = 'round';
  for (let i = 0; i < 42; i++) {
    const sy = rand() * size;
    const sx = rand() * size;
    const len = 36 + rand() * 72;
    const alpha = 0.08 + rand() * 0.14;
    cctx.strokeStyle = `rgba(218, 250, 255, ${alpha.toFixed(3)})`;
    cctx.lineWidth = 1.5 + rand() * 2.2;
    for (const ox of [0, -size, size]) {
      cctx.beginPath();
      cctx.moveTo(sx + ox, sy);
      cctx.quadraticCurveTo(sx + ox + len * 0.5, sy + (rand() - 0.5) * 6, sx + ox + len, sy);
      cctx.stroke();
    }
  }

  return {
    waterMap: finalizeTexture(colorCanvas, { isColor: true, repeat: true, anisotropy: 4 }),
    waterBump: finalizeTexture(bumpCanvas, { isColor: false, repeat: true, anisotropy: 4 }),
  };
}

/* --------------------------------------------------------------------------
   5. Worn Sandstone / Cobblestone Lane Path Texture (dirtPathMap)
   -------------------------------------------------------------------------- */
function buildDirtPathTexture() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(5521);

  // Warm sandy earthy mortar bed
  ctx.fillStyle = '#9a8666';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const cellH = size / rows;
  const cellW = size / cols;

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const px = c * cellW + stagger + 4;
      const py = r * cellH + 4;
      const pw = cellW - 8;
      const ph = cellH - 8;

      const shade = (rand() - 0.5) * 24;
      const cr = Math.min(238, Math.max(175, Math.floor(214 + shade)));
      const cg = Math.min(224, Math.max(158, Math.floor(194 + shade * 0.9)));
      const cb = Math.min(194, Math.max(124, Math.floor(156 + shade * 0.75)));

      const g = ctx.createLinearGradient(px, py, px + pw, py + ph);
      g.addColorStop(0, `rgb(${Math.min(250, cr + 12)},${Math.min(242, cg + 11)},${Math.min(215, cb + 9)})`);
      g.addColorStop(1, `rgb(${cr - 14},${cg - 14},${cb - 12})`);

      const rad = 8;
      ctx.beginPath();
      ctx.moveTo(px + rad, py);
      ctx.lineTo(px + pw - rad, py);
      ctx.quadraticCurveTo(px + pw, py, px + pw, py + rad);
      ctx.lineTo(px + pw, py + ph - rad);
      ctx.quadraticCurveTo(px + pw, py + ph, px + pw - rad, py + ph);
      ctx.lineTo(px + rad, py + ph);
      ctx.quadraticCurveTo(px, py + ph, px, py + ph - rad);
      ctx.lineTo(px, py + rad);
      ctx.quadraticCurveTo(px, py, px + rad, py);
      ctx.closePath();

      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(115, 96, 70, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Worn sunny highlight rim
      ctx.strokeStyle = 'rgba(255, 248, 228, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + rad, py + 2);
      ctx.lineTo(px + pw - rad, py + 2);
      ctx.stroke();
    }
  }

  // Fine sand & pebble speckle
  for (let i = 0; i < 4200; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 246, 220, 0.14)' : 'rgba(92, 74, 50, 0.12)';
    ctx.fillRect(sx, sy, 2, 2);
  }

  return finalizeTexture(canvas, { isColor: true, repeat: true, anisotropy: 4 });
}

/* --------------------------------------------------------------------------
   6. Brushed Forged Metal Roughness Map (metalRoughness)
   -------------------------------------------------------------------------- */
function buildMetalRoughnessTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(8191);

  ctx.fillStyle = '#929292';
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed metal directional streaks
  for (let i = 0; i < 950; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 24 + rand() * 88;
    const v = 105 + Math.floor(rand() * 85);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.28)`;
    ctx.lineWidth = 0.8 + rand() * 1.4;
    for (const ox of [0, -size, size]) {
      ctx.beginPath();
      ctx.moveTo(x + ox, y);
      ctx.lineTo(x + ox + len, y + (rand() - 0.5) * 1.5);
      ctx.stroke();
    }
  }

  // Subtle hammered patina variations
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 14;
    const v = 120 + Math.floor(rand() * 60);
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, `rgba(${v},${v},${v},0.16)`);
    g.addColorStop(1, 'rgba(145,145,145,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, { isColor: false, repeat: true, anisotropy: 4 });
}

/* --------------------------------------------------------------------------
   7. Woven Royal Heraldic Cloth Banners with Gold 'C' Crest
   -------------------------------------------------------------------------- */
function buildBannerTexture(team) {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const isBlue = team === 'blue';

  const bgGrad = ctx.createLinearGradient(0, 0, 0, size);
  if (isBlue) {
    bgGrad.addColorStop(0, '#2359dc');
    bgGrad.addColorStop(0.55, '#1943b3');
    bgGrad.addColorStop(1, '#102c7c');
  } else {
    bgGrad.addColorStop(0, '#d92832');
    bgGrad.addColorStop(0.55, '#ae1a23');
    bgGrad.addColorStop(1, '#780f16');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical cloth drapery folds
  for (let x = 0; x < size; x += 4) {
    const wave = Math.sin((x / size) * Math.PI * 6);
    ctx.fillStyle = wave > 0
      ? `rgba(255, 255, 255, ${(wave * 0.06).toFixed(3)})`
      : `rgba(0, 0, 0, ${(-wave * 0.09).toFixed(3)})`;
    ctx.fillRect(x, 0, 4, size);
  }

  // Fine woven twill fabric cross-hatch
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Burnished gold woven tapestry border
  const goldGrad = ctx.createLinearGradient(0, 0, size, size);
  goldGrad.addColorStop(0, '#ffe382');
  goldGrad.addColorStop(0.45, '#e8b331');
  goldGrad.addColorStop(0.85, '#c28517');
  goldGrad.addColorStop(1, '#f4cc5e');

  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 18;
  ctx.strokeRect(24, 24, size - 48, size - 48);

  ctx.strokeStyle = 'rgba(255, 240, 175, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, size - 84, size - 84);

  // Corner royal filigree studs
  for (const [cx, cy] of [[42, 42], [size - 42, 42], [42, size - 42], [size - 42, size - 42]]) {
    ctx.fillStyle = '#f8d264';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a4d08';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Centered royal heraldic shield/medallion behind the 'C'
  const midX = size * 0.5;
  const midY = size * 0.49;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;

  ctx.fillStyle = isBlue ? '#0f276e' : '#6b0c12';
  ctx.beginPath();
  ctx.arc(midX, midY, 134, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.restore();

  // Inner dotted gold ring
  ctx.strokeStyle = 'rgba(255, 232, 146, 0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.arc(midX, midY, 114, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Small royal 3-point crown pip above the medallion
  ctx.save();
  ctx.fillStyle = goldGrad;
  ctx.strokeStyle = '#734806';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(midX - 36, 98);
  ctx.lineTo(midX - 44, 62);
  ctx.lineTo(midX - 18, 78);
  ctx.lineTo(midX, 52);
  ctx.lineTo(midX + 18, 78);
  ctx.lineTo(midX + 44, 62);
  ctx.lineTo(midX + 36, 98);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Crisp, bold, sculpted medieval serif 'C' crest
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.font = '900 205px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cGrad = ctx.createLinearGradient(midX, midY - 90, midX, midY + 90);
  cGrad.addColorStop(0, '#fff2ad');
  cGrad.addColorStop(0.35, '#f6c844');
  cGrad.addColorStop(0.7, '#d19216');
  cGrad.addColorStop(1, '#ffe37c');

  ctx.fillStyle = cGrad;
  ctx.fillText('C', midX - 4, midY + 10);

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#6c4205';
  ctx.strokeText('C', midX - 4, midY + 10);

  // Subtle top bevel highlight on the 'C'
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 252, 224, 0.72)';
  ctx.strokeText('C', midX - 5, midY + 8);
  ctx.restore();

  return finalizeTexture(canvas, { isColor: true, repeat: false, anisotropy: 4 });
}

/* --------------------------------------------------------------------------
   Public Export
   -------------------------------------------------------------------------- */
export function createTextures() {
  const { grassMap, grassBump } = buildGrassTextures();
  const { stoneMap, stoneBump } = buildStoneTextures();
  const { woodMap, woodBump } = buildWoodTextures();
  const { waterMap, waterBump } = buildWaterTextures();
  const dirtPathMap = buildDirtPathTexture();
  const metalRoughness = buildMetalRoughnessTexture();
  const bannerBlueMap = buildBannerTexture('blue');
  const bannerRedMap = buildBannerTexture('red');

  return {
    grassMap,
    grassBump,
    stoneMap,
    stoneBump,
    woodMap,
    woodBump,
    waterMap,
    waterBump,
    dirtPathMap,
    metalRoughness,
    bannerBlueMap,
    bannerRedMap,
  };
}
