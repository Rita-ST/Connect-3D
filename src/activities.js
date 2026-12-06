import * as THREE from 'three';
import { height, WATER_Y, LAKE, CAMPFIRE, GARDEN, TOWN_R, rng, pathDist, glowTexture, store } from './util.js';

// Everything the player can *do*: collect, fish, grow, decorate, and daily calm tasks.
// Progress is saved in this browser (localStorage).

export const ITEMS = {
  flower: { name: 'Flowers', one: 'flower', color: '#f49ac1' },
  shell: { name: 'Shells', one: 'shell', color: '#f1dfc4' },
  wood: { name: 'Wood', one: 'wood', color: '#8a5a3b' },
  fish: { name: 'Fish', one: 'fish', color: '#7fb3d5' },
  goldfish: { name: 'Golden carp', one: 'golden carp', color: '#f2b632' },
  boot: { name: 'Old boots', one: 'old boot', color: '#5a4a3a' },
  pumpkin: { name: 'Pumpkins', one: 'pumpkin', color: '#e8862a' },
  carrot: { name: 'Carrots', one: 'carrot', color: '#f07f2a' },
  sunflower: { name: 'Sunflowers', one: 'sunflower', color: '#f2c230' },
};

const TASKS = [
  { id: 'fire', text: 'Light the campfire', ev: 'campfire', n: 1 },
  { id: 'pet', text: 'Pet 3 animals', ev: 'pet', n: 3 },
  { id: 'fish', text: 'Catch a fish', ev: 'fish', n: 1 },
  { id: 'flowers', text: 'Pick 5 flowers', ev: 'flower', n: 5 },
  { id: 'shells', text: 'Find 3 shells on the lake shore', ev: 'shell', n: 3 },
  { id: 'wood', text: 'Collect 4 pieces of wood in the forest', ev: 'wood', n: 4 },
  { id: 'water', text: 'Water your garden', ev: 'water', n: 1 },
  { id: 'harvest', text: 'Harvest something you grew', ev: 'harvest', n: 1 },
  { id: 'photo', text: 'Take a photo', ev: 'photo', n: 1 },
  { id: 'firesit', text: 'Sit by a fire for 30 seconds', ev: 'firesit', n: 30 },
  { id: 'swim', text: 'Go for a swim in the lake', ev: 'swim', n: 1 },
  { id: 'blossom', text: 'Visit the Blossom Garden', ev: 'blossom', n: 1 },
  { id: 'sunset', text: 'Watch the sunset from a seat (Calm, 20 s)', ev: 'sunset', n: 20 },
  { id: 'decorate', text: 'Add a decoration to your home', ev: 'decorate', n: 1 },
  { id: 'friend', text: 'Make a new animal friend', ev: 'friend', n: 1 },
  { id: 'paint', text: 'Paint a picture at an easel', ev: 'paint', n: 1 },
];

const RECIPES = [
  { id: 'vase', name: 'Flower vase', cost: { flower: 3 } },
  { id: 'shellbowl', name: 'Shell bowl', cost: { shell: 3 } },
  { id: 'stool', name: 'Wooden stool', cost: { wood: 4 } },
  { id: 'trophy', name: 'Fish on the wall', cost: { fish: 2 } },
  { id: 'goldtrophy', name: 'Golden carp trophy', cost: { goldfish: 1 } },
  { id: 'lantern', name: 'Pumpkin lantern', cost: { pumpkin: 1 } },
  { id: 'sunpot', name: 'Sunflower pot', cost: { sunflower: 1 } },
  { id: 'basket', name: 'Carrot basket', cost: { carrot: 2 } },
  { id: 'bootplant', name: 'Boot planter', cost: { boot: 1, flower: 1 } },
];

const m = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export function buildActivities({ scene, world, hooks, player, avatar, mobile }) {
  const R = rng(77);
  const GLOW = glowTexture();
  const inv = Object.assign(Object.fromEntries(Object.keys(ITEMS).map((k) => [k, 0])), store.get('inv', {}));
  const saveInv = () => store.set('inv', inv);
  const give = (k, n = 1) => { inv[k] += n; saveInv(); hooks.onInventory?.(); };

  // ---- Daily calm tasks ------------------------------------------------------------
  let daily = store.get('daily', null);
  if (!daily || daily.date !== today()) {
    const seed = rng([...today()].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7) >>> 0);
    const pool = [...TASKS];
    const pick = [];
    while (pick.length < 3) pick.push(pool.splice(Math.floor(seed() * pool.length), 1)[0].id);
    daily = { date: today(), ids: pick, prog: {}, done: false, stars: daily?.stars || 0 };
    store.set('daily', daily);
  }
  const tasksToday = () => daily.ids.map((id) => TASKS.find((t) => t.id === id));
  function event(ev, n = 1) {
    let changed = false;
    for (const t of tasksToday()) {
      if (t.ev !== ev) continue;
      const before = daily.prog[t.id] || 0;
      if (before >= t.n) continue;
      daily.prog[t.id] = Math.min(t.n, before + n);
      changed = true;
      if (daily.prog[t.id] >= t.n) { hooks.toast(`Task done: ${t.text}`); hooks.audio?.chime(); }
    }
    if (!changed) return;
    if (!daily.done && tasksToday().every((t) => (daily.prog[t.id] || 0) >= t.n)) {
      daily.done = true;
      daily.stars += 1;
      setTimeout(() => hooks.toast(`All of today's calm tasks are done. You earned a star (${daily.stars} total).`), 1200);
    }
    store.set('daily', daily);
    hooks.onTasks?.();
  }
  const taskSummary = () => {
    const list = tasksToday();
    return { list: list.map((t) => ({ ...t, have: Math.floor(daily.prog[t.id] || 0) })), done: list.filter((t) => (daily.prog[t.id] || 0) >= t.n).length, stars: daily.stars };
  };

  // ---- Collectibles: flowers, shells, wood ------------------------------------------
  const collectibles = [];
  const sparkleMat = new THREE.SpriteMaterial({ map: GLOW, color: '#fff3c4', transparent: true, depthWrite: false, opacity: 0.8 });
  const makeFlower = () => {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 5).translate(0, 0.2, 0), m('#4f8a3a'));
    g.add(stem);
    const col = ['#f49ac1', '#f7d34a', '#b7a2f2', '#ffffff', '#e45a5a'][Math.floor(R() * 5)];
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), m(col));
      const a = (i / 5) * Math.PI * 2;
      p.position.set(Math.cos(a) * 0.08, 0.42, Math.sin(a) * 0.08);
      p.scale.y = 0.5;
      g.add(p);
    }
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), m('#f2b632'));
    c.position.y = 0.44;
    g.add(c);
    return g;
  };
  const makeShell = () => {
    const g = new THREE.Group();
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m(['#f6e3cf', '#f3c7c0', '#efe6d8'][Math.floor(R() * 3)], { roughness: 0.4 }));
    s.scale.set(1, 0.5, 1.2);
    g.add(s);
    return g;
  };
  const makeWood = () => {
    const g = new THREE.Group();
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.8, 7), m('#7a5034'));
    l.rotation.z = Math.PI / 2;
    l.position.y = 0.09;
    const l2 = l.clone();
    l2.position.set(0.05, 0.2, 0.08);
    l2.rotation.y = 0.5;
    g.add(l, l2);
    return g;
  };
  const spot = {
    flower: () => {
      for (let i = 0; i < 80; i++) {
        const x = (R() - 0.5) * 280, z = (R() - 0.5) * 280, r = Math.hypot(x, z);
        if (r < 30 || r > 150 || pathDist(x, z) < 2 || height(x, z) < WATER_Y + 0.5 || height(x, z) > 14) continue;
        if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 2) continue;
        return { x, z };
      }
      return { x: 40, z: 40 };
    },
    shell: () => {
      for (let i = 0; i < 80; i++) {
        const a = R() * Math.PI * 2, rr = LAKE.r * (0.82 + R() * 0.2);
        const x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr, y = height(x, z);
        if (y > WATER_Y + 0.05 && y < WATER_Y + 1) return { x, z };
      }
      return { x: LAKE.x - LAKE.r * 0.9, z: LAKE.z };
    },
    wood: () => {
      for (let i = 0; i < 80; i++) {
        const t = world.trees[Math.floor(R() * world.trees.length)];
        if (!t || Math.hypot(t.x, t.z) > 150) continue;
        const a = R() * Math.PI * 2;
        return { x: t.x + Math.cos(a) * 1.6, z: t.z + Math.sin(a) * 1.6 };
      }
      return { x: -40, z: 80 };
    },
  };
  const placeCollectible = (c) => {
    const p = spot[c.kind]();
    c.x = p.x; c.z = p.z;
    c.g.position.set(p.x, height(p.x, p.z), p.z);
    c.g.rotation.y = R() * 6.28;
    c.g.visible = true;
    c.respawn = 0;
  };
  [['flower', mobile ? 26 : 40], ['shell', 16], ['wood', 26]].forEach(([kind, n]) => {
    for (let i = 0; i < n; i++) {
      const g = kind === 'flower' ? makeFlower() : kind === 'shell' ? makeShell() : makeWood();
      const sp = new THREE.Sprite(sparkleMat);
      sp.scale.setScalar(0.55);
      sp.position.y = 0.6;
      g.add(sp);
      g.userData.sparkle = sp;
      scene.add(g);
      const c = { kind, g };
      placeCollectible(c);
      collectibles.push(c);
    }
  });
  const pickLines = { flower: 'You picked a flower.', shell: 'You found a shell.', wood: 'You collected some wood.' };

  // ---- Fishing ------------------------------------------------------------------------
  const rod = new THREE.Group();
  const rodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 2.2, 6).translate(0, 1.1, 0), m('#6b4a33'));
  rod.add(rodMesh);
  const rodTip = new THREE.Object3D();
  rodTip.position.y = 2.2;
  rod.add(rodTip);
  rod.position.set(0, -0.56, 0.04);
  rod.rotation.x = -2.1;
  rod.visible = false;
  avatar.arms[1].add(rod);
  const bobber = new THREE.Group();
  const bTop = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), m('#e2453c'));
  const bBot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m('#ffffff'));
  bobber.add(bTop, bBot);
  bobber.visible = false;
  scene.add(bobber);
  const linePts = new Float32Array(12 * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePts, 3));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#f5f1e8', transparent: true, opacity: 0.8 }));
  line.frustumCulled = false;
  line.visible = false;
  scene.add(line);
  const fishing = { on: false, state: 'idle', t: 0, wait: 0, target: new THREE.Vector3(), from: new THREE.Vector3() };
  const tipV = new THREE.Vector3();

  function canFishHere() {
    if (player.swimming || player.inside) return false;
    const dx = LAKE.x - player.pos.x, dz = LAKE.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d > LAKE.r + 6) return false;
    const ax = player.pos.x + (dx / d) * 3.5, az = player.pos.z + (dz / d) * 3.5;
    return height(ax, az) < WATER_Y - 0.05 && height(player.pos.x, player.pos.z) > WATER_Y - 0.3;
  }
  // a good fishing spot on the shore, used by Relax mode
  const FISH_SPOT = (() => {
    const sx = 50, sz = -40, dx = LAKE.x - sx, dz = LAKE.z - sz, d = Math.hypot(dx, dz);
    let best = { x: sx, z: sz };
    for (let s = 0; s < 80; s++) {
      const x = sx + (dx / d) * s * 0.5, z = sz + (dz / d) * s * 0.5;
      if (height(x, z) < WATER_Y + 0.25) break;
      best = { x, z };
    }
    return best;
  })();
  function startFishing() {
    const dx = LAKE.x - player.pos.x, dz = LAKE.z - player.pos.z, d = Math.hypot(dx, dz);
    player.yaw = Math.atan2(dx, dz);
    fishing.on = true;
    fishing.state = 'cast';
    fishing.t = 0;
    rod.visible = line.visible = bobber.visible = true;
    rodTip.getWorldPosition(fishing.from);
    fishing.target.set(player.pos.x + (dx / d) * 6.5, WATER_Y + 0.02, player.pos.z + (dz / d) * 6.5);
    hooks.toast('You cast your line. Wait for a bite, then pull.');
  }
  function stopFishing(msg) {
    fishing.on = false;
    fishing.state = 'idle';
    rod.visible = line.visible = bobber.visible = false;
    if (msg) hooks.toast(msg);
  }
  function pull() {
    if (fishing.state !== 'bite') {
      fishing.state = 'wait';
      fishing.wait = 2 + Math.random() * 4;
      hooks.toast('Too early. Wait for the bobber to dip.');
      return;
    }
    const r = Math.random();
    let msg;
    if (r < 0.5) { give('fish'); msg = 'You caught a sunny perch.'; event('fish'); }
    else if (r < 0.8) { give('fish'); msg = 'You caught a silver trout.'; event('fish'); }
    else if (r < 0.92) { give('boot'); msg = 'You fished out an old boot. Maybe it can hold flowers?'; }
    else { give('goldfish'); msg = 'A golden carp! Very rare.'; event('fish'); }
    hooks.audio?.splash();
    hooks.toast(msg);
    hooks.ripple?.(fishing.target.x, fishing.target.z);
    fishing.state = 'wait';
    fishing.wait = 3 + Math.random() * 5;
  }

  // ---- Vegetable garden beside your home ------------------------------------------
  const KINDS = ['pumpkin', 'carrot', 'sunflower'];
  const PLOTS = [[9.4, 31.4], [11.8, 31.4], [9.4, 33.8], [11.8, 33.8], [9.4, 36.2], [11.8, 36.2]];
  const savedPlots = store.get('plots', null);
  const lastSeen = store.get('plotsSeen', Date.now());
  const offline = Math.min(3, (Date.now() - lastSeen) / 90000);
  const plots = PLOTS.map(([x, z], i) => {
    const s = savedPlots?.[i] || {};
    return { x, z, kind: s.kind || null, p: s.kind ? Math.min(1, (s.p || 0) + offline) : 0, water: 0 };
  });
  const bedGroup = new THREE.Group();
  scene.add(bedGroup);
  const fence = m('#c9a77c');
  const border = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.25, 7.6), m('#7a5236'));
  border.position.set(10.6, 0.12, 33.8);
  bedGroup.add(border);
  for (const [fx, fz, w, d] of [[10.6, 29.8, 5.8, 0.1], [10.6, 37.8, 5.8, 0.1], [13.4, 33.8, 0.1, 8]]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), fence);
    rail.position.set(fx, 0.6, fz);
    bedGroup.add(rail);
  }
  for (let i = 0; i < 6; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.1), fence);
    post.position.set(7.7 + (i % 3) * 2.9, 0.4, i < 3 ? 29.8 : 37.8);
    bedGroup.add(post);
  }
  const soilDry = new THREE.Color('#5c3d26'), soilWet = new THREE.Color('#3a2516');
  plots.forEach((pl) => {
    const soil = new THREE.Mesh(new THREE.BoxGeometry(2, 0.22, 2), m('#5c3d26', { roughness: 1 }));
    soil.position.set(pl.x, 0.28, pl.z);
    bedGroup.add(soil);
    pl.soil = soil;
    pl.plant = new THREE.Group();
    pl.plant.position.set(pl.x, 0.39, pl.z);
    bedGroup.add(pl.plant);
    pl.built = null;
  });
  const sign = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#7a5236'; g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#fff3df'; g.font = '600 30px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('My garden', 128, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshStandardMaterial({ map: t }));
    s.position.set(10.6, 1, 29.72);
    s.rotation.y = Math.PI;
    return s;
  })();
  bedGroup.add(sign);
  bedGroup.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const savePlots = () => {
    store.set('plots', plots.map((p) => ({ kind: p.kind, p: p.p })));
    store.set('plotsSeen', Date.now());
  };
  function buildPlant(pl) {
    const stage = !pl.kind ? -1 : pl.p >= 1 ? 3 : pl.p >= 0.5 ? 2 : pl.p >= 0.15 ? 1 : 0;
    if (pl.built === stage) return;
    pl.built = stage;
    pl.plant.clear();
    if (stage < 0) return;
    const leaf = m('#5f9a3c');
    if (stage === 0) {
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 5), leaf);
        s.position.set((i - 1) * 0.45, 0.16, 0);
        pl.plant.add(s);
      }
      return;
    }
    const sc = stage === 1 ? 0.45 : 0.8;
    if (pl.kind === 'sunflower') {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.6 * sc, 6).translate(0, 0.8 * sc, 0), leaf);
      pl.plant.add(stem);
      if (stage === 3) {
        const head = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16), m('#f2c230'));
        head.position.set(0, 1.35, 0.05); head.rotation.x = 1.2;
        const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12), m('#5a3a1e'));
        mid.position.set(0, 1.36, 0.08); mid.rotation.x = 1.2;
        pl.plant.add(head, mid);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 * sc + 0.08, 0), new THREE.MeshStandardMaterial({ color: '#5f9a3c', flatShading: true }));
        l.position.set(Math.cos(i * 1.6) * 0.3 * sc, 0.2 * sc + 0.05, Math.sin(i * 1.6) * 0.3 * sc);
        pl.plant.add(l);
      }
      if (stage === 3 && pl.kind === 'pumpkin') {
        const pk = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), m('#e8862a'));
        pk.scale.y = 0.72; pk.position.set(0.15, 0.25, 0.2);
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 6), m('#5d7a2e'));
        st.position.set(0.15, 0.55, 0.2);
        pl.plant.add(pk, st);
      }
      if (stage === 3 && pl.kind === 'carrot') {
        for (let i = 0; i < 3; i++) {
          const ct = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 8), m('#f07f2a'));
          ct.rotation.x = Math.PI; ct.position.set((i - 1) * 0.35, 0.06, 0.25);
          pl.plant.add(ct);
        }
      }
    }
    pl.plant.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  plots.forEach(buildPlant);

  // ---- Decorating your home -------------------------------------------------------------
  const decorDone = new Set(store.get('decor', []));
  const decorGroup = new THREE.Group();
  scene.add(decorGroup);
  const DECOR = {
    vase: () => {
      const g = new THREE.Group();
      const v = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.28, 12), m('#5b86b5', { roughness: 0.3 }));
      v.position.y = 0.14;
      g.add(v);
      ['#f49ac1', '#f7d34a', '#ffffff'].forEach((c, i) => {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), m(c));
        f.position.set((i - 1) * 0.08, 0.38 + (i % 2) * 0.05, 0);
        g.add(f);
      });
      g.position.set(-0.3, 0.88, 35.1);
      return g;
    },
    shellbowl: () => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m('#d7c4a5', { side: THREE.DoubleSide }));
      b.position.y = 0.16;
      g.add(b);
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), m('#f3c7c0'));
        s.position.set((i - 1) * 0.09, 0.16, 0); s.scale.y = 0.5;
        g.add(s);
      }
      g.position.set(1.05, 2.54, 37.6);
      return g;
    },
    stool: () => {
      const g = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16), m('#8a5a3b'));
      top.position.y = 0.5;
      g.add(top);
      for (let i = 0; i < 3; i++) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.5, 6), m('#6b4a33'));
        const a = (i / 3) * Math.PI * 2;
        l.position.set(Math.cos(a) * 0.2, 0.25, Math.sin(a) * 0.2);
        g.add(l);
      }
      g.position.set(3.1, 0.21, 34.6);
      return g;
    },
    trophy: () => fishPlaque('#7fb3d5', 33.2),
    goldtrophy: () => fishPlaque('#f2b632', 35.4),
    lantern: () => {
      const g = new THREE.Group();
      const pk = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), new THREE.MeshStandardMaterial({ color: '#e8862a', emissive: '#ff8a2a', emissiveIntensity: 0.7 }));
      pk.scale.y = 0.75; pk.position.y = 0.23;
      const l = new THREE.PointLight(0xffa040, 3, 5, 2);
      l.position.y = 0.4;
      g.add(pk, l);
      g.position.set(-2.4, 0.21, 30.5);
      return g;
    },
    sunpot: () => {
      const g = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.35, 12), m('#b5603c'));
      pot.position.y = 0.17;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), m('#5f9a3c'));
      stem.position.y = 0.85;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 14), m('#f2c230'));
      head.position.set(0, 1.42, 0.05); head.rotation.x = 1.2;
      g.add(pot, stem, head);
      g.position.set(5.1, 0.21, 37.4);
      return g;
    },
    basket: () => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.25, 12), m('#c9a06a'));
      b.position.y = 0.12;
      g.add(b);
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.25, 6), m('#f07f2a'));
        c.position.set((i - 1.5) * 0.1, 0.3, 0); c.rotation.z = (i - 1.5) * 0.3;
        g.add(c);
      }
      g.position.set(-2.3, 0.21, 37.3);
      return g;
    },
    bootplant: () => {
      const g = new THREE.Group();
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.36, 0.2), m('#5a4a3a'));
      boot.position.y = 0.18;
      const toe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.18), m('#5a4a3a'));
      toe.position.set(0, 0.07, 0.17);
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), m('#f49ac1'));
      fl.position.y = 0.45;
      g.add(boot, toe, fl);
      g.position.set(-5.2, 0.21, 37.2);
      return g;
    },
  };
  function fishPlaque(color, z) {
    const g = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.9), m('#6b4a33'));
    const fish = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), m(color, { roughness: 0.4, metalness: color === '#f2b632' ? 0.5 : 0 }));
    fish.scale.set(0.4, 0.8, 2);
    fish.position.x = -0.08;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.2, 4), m(color));
    tail.rotation.x = Math.PI / 2; tail.position.set(-0.08, 0, -0.4);
    g.add(board, fish, tail);
    g.position.set(5.66, 2.3, z);
    return g;
  }
  const placeDecor = (id) => {
    const obj = DECOR[id]();
    obj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    decorGroup.add(obj);
  };
  decorDone.forEach((id) => DECOR[id] && placeDecor(id));
  function craft(id) {
    const r = RECIPES.find((x) => x.id === id);
    if (!r || decorDone.has(id)) return false;
    if (!Object.entries(r.cost).every(([k, n]) => inv[k] >= n)) return false;
    Object.entries(r.cost).forEach(([k, n]) => (inv[k] -= n));
    saveInv();
    decorDone.add(id);
    store.set('decor', [...decorDone]);
    placeDecor(id);
    hooks.audio?.chime();
    hooks.toast(`${r.name} added to your home.`);
    event('decorate');
    return true;
  }
  const recipes = () => RECIPES.map((r) => ({ ...r, done: decorDone.has(r.id), can: Object.entries(r.cost).every(([k, n]) => inv[k] >= n) }));

  // Decor chest inside your home (by the door)
  const chest = new THREE.Group();
  const cb = new THREE.Mesh(new THREE.BoxGeometry(1, 0.55, 0.6), m('#8a5a3b'));
  cb.position.y = 0.28;
  const cl = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 0.64), m('#6b4a33'));
  cl.position.y = 0.6;
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.04), m('#d8b55a', { metalness: 0.7, roughness: 0.3 }));
  clasp.position.set(0, 0.48, -0.31);
  chest.add(cb, cl, clasp);
  chest.position.set(-4.3, 0.21, 30.4);
  chest.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(chest);
  world.colliders.boxes.push({ minX: -4.85, maxX: -3.75, minZ: 30.05, maxZ: 30.75 });

  // ---- Painting: easels with a view --------------------------------------------------------
  const easels = [];
  const makeEasel = (x, z, face) => {
    const g = new THREE.Group();
    const wood = m('#8a5a3b');
    [[-0.35, 0.15], [0.35, 0.15], [0, -0.4]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.9, 6), wood);
      leg.position.set(lx * 0.8, 0.9, lz * 0.8);
      leg.rotation.set(lz * 0.35, 0, -lx * 0.25);
      g.add(leg);
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.04), m('#fbf7ef'));
    board.position.set(0, 1.35, 0.12);
    board.rotation.x = -0.12;
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.12), wood);
    tray.position.set(0, 0.98, 0.16);
    const blobs = ['#e45a5a', '#f2c230', '#5b86b5', '#5f9a3c'].map((c, i) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), m(c));
      b.position.set(-0.3 + i * 0.2, 1.02, 0.17);
      return b;
    });
    g.add(board, tray, ...blobs);
    g.position.set(x, height(x, z), z);
    g.rotation.y = face + Math.PI; // board faces the painter, who looks at the view
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(g);
    world.colliders.circles.push({ x, z, r: 0.45 });
    // painter stands behind the easel, looking past it at the view
    easels.push({ x, z, face, sx: x - Math.sin(face) * 1.1, sz: z - Math.cos(face) * 1.1, board });
  };
  makeEasel(FISH_SPOT.x - 9, FISH_SPOT.z - 3, Math.atan2(LAKE.x - (FISH_SPOT.x - 9), LAKE.z - (FISH_SPOT.z - 3)));
  makeEasel(GARDEN.x + 3, GARDEN.z + 5, Math.atan2(-3, -5));
  makeEasel(-14, 16, Math.atan2(14, -22));
  const homeFrame = new THREE.Group();
  const frameBox = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 1.7), m('#5a3825'));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }));
  pic.rotation.y = Math.PI / 2;
  pic.position.x = 0.05;
  homeFrame.add(frameBox, pic);
  homeFrame.position.set(-5.68, 2.05, 35.6);
  homeFrame.visible = false;
  scene.add(homeFrame);
  const hang = (url) => {
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      pic.material.map = tex;
      pic.material.needsUpdate = true;
      homeFrame.visible = true;
    };
    img.src = url;
  };
  const savedPainting = store.get('painting', null);
  if (savedPainting) hang(savedPainting);
  function paintAt(e) {
    player.yaw = e.face;
    hooks.audio?.pop();
    const shot = hooks.snapshot({ x: e.sx, y: height(e.sx, e.sz) + 1.7, z: e.sz }, e.face);
    // turn the photo into a soft painting with thousands of brush strokes
    const W = 480, H = 320;
    const src = document.createElement('canvas');
    src.width = W; src.height = H;
    const sg = src.getContext('2d');
    sg.drawImage(shot, 0, 0, W, H);
    const data = sg.getImageData(0, 0, W, H).data;
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const g = out.getContext('2d');
    g.fillStyle = '#f6efe2';
    g.fillRect(0, 0, W, H);
    g.filter = 'blur(6px)';
    g.drawImage(src, 0, 0);
    g.filter = 'none';
    for (let i = 0; i < 7000; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      const k = ((y | 0) * W + (x | 0)) * 4;
      g.fillStyle = `rgba(${data[k]},${data[k + 1]},${data[k + 2]},0.75)`;
      g.save();
      g.translate(x, y);
      g.rotate(Math.sin(x * 0.02) * 0.6 + Math.cos(y * 0.03) * 0.6);
      g.beginPath();
      g.ellipse(0, 0, 4 + Math.random() * 6, 1.6 + Math.random() * 1.8, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    const url = out.toDataURL('image/jpeg', 0.85);
    e.board.material = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(out), roughness: 0.9 });
    e.board.material.map.colorSpace = THREE.SRGBColorSpace;
    event('paint');
    hooks.showPainting(url, () => { store.set('painting', url); hang(url); hooks.toast('Your painting now hangs in your home.'); });
  }

  // ---- Interactions offered to the player ------------------------------------------------
  function findInteraction() {
    if (fishing.on) {
      return fishing.state === 'bite'
        ? { d: 0, label: () => 'Pull now!', act: pull, urgent: true }
        : { d: 0, label: () => (fishing.state === 'cast' ? 'Casting…' : 'Pull the line (wait for a dip)'), act: pull };
    }
    let best = null, bd = Infinity;
    const p = player.pos;
    for (const c of collectibles) {
      if (!c.g.visible) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < 1.9 && d < bd) {
        bd = d;
        best = { d, label: () => `Pick up ${c.kind === 'flower' ? 'the flower' : c.kind === 'shell' ? 'the shell' : 'the wood'}`, act: () => {
          c.g.visible = false; c.respawn = 90;
          give(c.kind); event(c.kind); hooks.audio?.pop(); hooks.toast(pickLines[c.kind]);
        } };
      }
    }
    for (const pl of plots) {
      const d = Math.hypot(pl.x - p.x, pl.z - p.z);
      if (d > 1.6 || d >= bd) continue;
      bd = d;
      if (!pl.kind) best = { d, label: () => 'Plant seeds', act: () => {
        pl.kind = KINDS[Math.floor(Math.random() * 3)]; pl.p = 0; pl.built = null; buildPlant(pl); savePlots();
        hooks.audio?.pop(); hooks.toast(`You planted ${pl.kind} seeds. Water them to grow faster.`);
      } };
      else if (pl.p >= 1) best = { d, label: () => `Harvest the ${pl.kind}`, act: () => {
        give(pl.kind); event('harvest'); hooks.audio?.chime(); hooks.toast(`You harvested a ${pl.kind}.`);
        pl.kind = null; pl.p = 0; pl.built = null; buildPlant(pl); savePlots();
      } };
      else if (pl.water <= 0) best = { d, label: () => 'Water the plant', act: () => {
        plots.forEach((q) => { if (q.kind && q.p < 1) q.water = 60; });
        event('water'); hooks.audio?.splash(); hooks.toast('You watered the garden. It grows twice as fast for a minute.');
      } };
      else best = { d, label: () => `Growing: ${Math.floor(pl.p * 100)}%`, act: () => hooks.toast('Still growing. Come back soon.') };
    }
    for (const e of easels) {
      const d = Math.hypot(e.sx - p.x, e.sz - p.z);
      if (d < 1.6 && d < bd) { bd = d; best = { d, label: () => 'Paint the view', act: () => paintAt(e) }; }
    }
    const dch = Math.hypot(-4.3 - p.x, 30.4 - p.z);
    if (dch < 1.8 && dch < bd) { bd = dch; best = { d: dch, label: () => 'Open the decor chest', act: () => hooks.openDecor() }; }
    if (!best && canFishHere()) best = { d: 1.5, label: () => 'Go fishing', act: startFishing };
    return best;
  }

  // ---- Per-frame update ----------------------------------------------------------------------
  let saveT = 0, swimT = 0, blossomDone = false;
  function update(t, dt, ctx) {
    for (const c of collectibles) {
      if (!c.g.visible) { c.respawn -= dt; if (c.respawn <= 0) placeCollectible(c); continue; }
      const s = c.g.userData.sparkle;
      s.material.opacity = 0.45 + 0.35 * Math.sin(t * 3 + c.x);
      s.position.y = 0.6 + Math.sin(t * 2 + c.z) * 0.08;
    }
    // garden growth
    plots.forEach((pl) => {
      if (pl.water > 0) pl.water -= dt;
      pl.soil.material.color.copy(pl.water > 0 ? soilWet : soilDry);
      if (pl.kind && pl.p < 1) {
        pl.p = Math.min(1, pl.p + (dt / 90) * (pl.water > 0 ? 2 : 1));
        buildPlant(pl);
      }
    });
    saveT -= dt;
    if (saveT <= 0) { savePlots(); saveT = 5; }
    // fishing
    if (fishing.on) {
      rodTip.getWorldPosition(tipV);
      fishing.t += dt;
      if (fishing.state === 'cast') {
        const k = Math.min(1, fishing.t / 0.7);
        bobber.position.lerpVectors(fishing.from, fishing.target, k);
        bobber.position.y += Math.sin(k * Math.PI) * 2.2;
        if (k >= 1) { fishing.state = 'wait'; fishing.wait = 2.5 + Math.random() * 4.5; hooks.ripple?.(fishing.target.x, fishing.target.z); }
      } else if (fishing.state === 'wait') {
        fishing.wait -= dt;
        bobber.position.copy(fishing.target);
        bobber.position.y = WATER_Y + Math.sin(t * 2) * 0.03;
        if (fishing.wait <= 0) { fishing.state = 'bite'; fishing.t = 0; hooks.audio?.pop(); hooks.ripple?.(fishing.target.x, fishing.target.z); }
      } else if (fishing.state === 'bite') {
        bobber.position.y = WATER_Y - 0.12 + Math.sin(t * 22) * 0.07;
        if (fishing.t > 1.6) { fishing.state = 'wait'; fishing.wait = 2 + Math.random() * 4; hooks.toast('It got away. Pull faster next time.'); }
      }
      for (let i = 0; i < 12; i++) {
        const k = i / 11;
        linePts[i * 3] = tipV.x + (bobber.position.x - tipV.x) * k;
        linePts[i * 3 + 1] = tipV.y + (bobber.position.y + 0.08 - tipV.y) * k - Math.sin(k * Math.PI) * 0.6;
        linePts[i * 3 + 2] = tipV.z + (bobber.position.z - tipV.z) * k;
      }
      lineGeo.attributes.position.needsUpdate = true;
    }
    // timed calm tasks
    if (ctx.seat) {
      const nearFire = (Math.hypot(player.pos.x - CAMPFIRE.x, player.pos.z - CAMPFIRE.z) < 5 && ctx.campfireLit) || player.inside;
      if (nearFire) event('firesit', dt);
      if (ctx.mode === 'calm') event('sunset', dt);
    }
    if (player.swimming) { swimT += dt; if (swimT > 3) { event('swim'); swimT = -1e9; } }
    if (!blossomDone && Math.hypot(player.pos.x - GARDEN.x, player.pos.z - GARDEN.z) < 14) { blossomDone = true; event('blossom'); }
  }

  return {
    update, findInteraction, event, inv, taskSummary, recipes, craft,
    busy: () => fishing.on,
    biting: () => fishing.on && fishing.state === 'bite',
    pull,
    fishSpot: FISH_SPOT,
    tryFish: () => { if (!canFishHere()) return false; startFishing(); return true; },
    cancel: () => stopFishing('You put your rod away.'),
    fishing: () => fishing.on,
  };
}
