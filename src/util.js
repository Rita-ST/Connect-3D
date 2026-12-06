import * as THREE from 'three';

// ---- World layout -------------------------------------------------------
export const WORLD = 420;               // terrain size (metres)
export const EDGE = 172;                // how far the player may walk from the centre
export const WATER_Y = -0.6;            // lake surface height
export const LAKE = { x: 86, z: -58, r: 40 };
export const CAMPFIRE = { x: -62, z: 58 };
export const TOWN_R = 50;               // flat town radius
export const PLAZA = { x: 0, z: -4 };   // fountain / plaza centre
export const GARDEN = { x: -74, z: -30 }; // Blossom Garden for couples

// Dirt paths from town into nature (polylines)
export const PATHS = [
  [[18, -12], [40, -26], [60, -30]],                 // to the lake
  [[-16, 14], [-36, 34], [-56, 52]],                 // to the campfire
  [[22, 22], [48, 52], [40, 96], [0, 112], [-30, 92]], // forest loop
  [[-30, 92], [-50, 66]],
  [[-24, -2], [-48, -6], [-63, -24]],             // to the Blossom Garden
];

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Seeded random so the world looks the same for everyone
export function rng(seed = 7) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

export function pathDist(x, z) {
  let d = Infinity;
  for (const p of PATHS)
    for (let i = 0; i < p.length - 1; i++)
      d = Math.min(d, segDist(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]));
  return d;
}

function baseHeight(x, z) {
  return (
    2.4 * Math.sin(x * 0.031) * Math.cos(z * 0.027) +
    1.3 * Math.sin(x * 0.071 + 1.3) * Math.sin(z * 0.063 + 0.4) +
    0.45 * Math.sin(x * 0.17 + z * 0.13)
  );
}
const CAMP_Y = baseHeight(CAMPFIRE.x, CAMPFIRE.z) * smooth(TOWN_R, TOWN_R + 30, Math.hypot(CAMPFIRE.x, CAMPFIRE.z));
const GARDEN_Y = baseHeight(GARDEN.x, GARDEN.z) * smooth(TOWN_R, TOWN_R + 30, Math.hypot(GARDEN.x, GARDEN.z));

// Ground height anywhere in the world
export function height(x, z) {
  const r = Math.hypot(x, z);
  let y = baseHeight(x, z);
  y += Math.pow(Math.max(0, r - 135), 1.35) * 0.24;     // mountains around the valley
  y *= smooth(TOWN_R, TOWN_R + 30, r);                   // flat town
  // gentle flat clearing for the campfire
  const dc = Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z);
  y = lerp(CAMP_Y, y, smooth(8, 18, dc));
  const dg = Math.hypot(x - GARDEN.x, z - GARDEN.z);
  y = lerp(GARDEN_Y, y, smooth(15, 26, dg));
  // lake: raise the rim a little, then carve a bowl
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  y = lerp(y, Math.max(y, 0.4), smooth(LAKE.r + 14, LAKE.r, dl));
  y = lerp(y, -4.6, smooth(LAKE.r, LAKE.r * 0.42, dl));
  return y;
}

// ---- Canvas textures ------------------------------------------------------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function glowTexture() {
  return canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
}

export function cloudTexture() {
  return canvasTex(256, 128, (g) => {
    const R = rng(3);
    for (let i = 0; i < 18; i++) {
      const x = 50 + R() * 156, y = 50 + R() * 34, s = 22 + R() * 30;
      const r = g.createRadialGradient(x, y, 0, x, y, s);
      r.addColorStop(0, 'rgba(255,255,255,0.9)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 256, 128);
    }
  });
}

export function woodTexture(base = '#8a5a3b', repeatX = 1, repeatY = 1) {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const R = rng(11);
    const plank = 32;
    for (let y = 0; y < h; y += plank) {
      const shade = (R() - 0.5) * 30;
      g.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 220 : 0},${shade > 0 ? 180 : 0},${Math.abs(shade) / 260})`;
      g.fillRect(0, y, w, plank);
      g.fillStyle = 'rgba(40,20,10,0.55)';
      g.fillRect(0, y + plank - 2, w, 2);
      for (let k = 0; k < 6; k++) {
        g.strokeStyle = `rgba(60,30,15,${0.08 + R() * 0.12})`;
        g.beginPath();
        const yy = y + 4 + R() * (plank - 8);
        g.moveTo(0, yy);
        g.bezierCurveTo(w * 0.3, yy + (R() - 0.5) * 6, w * 0.7, yy + (R() - 0.5) * 6, w, yy);
        g.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  return t;
}

export function stoneTexture(base = '#cfc2ab') {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const R = rng(5);
    for (let y = 0; y < h; y += 32) {
      const off = (y / 32) % 2 ? 24 : 0;
      for (let x = -48; x < w; x += 48) {
        g.fillStyle = `rgba(0,0,0,${0.03 + R() * 0.07})`;
        g.fillRect(x + off + 2, y + 2, 44, 28);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function textTexture(text, { w = 512, h = 128, font = '600 64px Georgia, serif', color = '#fff4e0', bg = null, glow = 'rgba(255,190,110,0.9)' } = {}) {
  return canvasTex(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (glow) { g.shadowColor = glow; g.shadowBlur = 18; }
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2 + 2);
  });
}

export function labelSprite(text, scale = 1) {
  const tex = canvasTex(256, 64, (g) => {
    g.font = '600 30px system-ui, sans-serif';
    const tw = g.measureText(text).width + 28;
    g.fillStyle = 'rgba(20,14,10,0.55)';
    const x = 128 - tw / 2;
    g.beginPath();
    g.roundRect(x, 12, tw, 40, 20);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 128, 33);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(2 * scale, 0.5 * scale, 1);
  return s;
}

export function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });
}

// Small saved-progress helper (this browser only)
export const store = {
  get(k, d) {
    try { const v = localStorage.getItem('lumen-' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  },
  set(k, v) {
    try { localStorage.setItem('lumen-' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ }
  },
};
