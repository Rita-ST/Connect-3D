import * as THREE from 'three';
import { height, WATER_Y, LAKE, CAMPFIRE, TOWN_R, rng, glowTexture, labelSprite, store } from './util.js';

const m = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
const shadow = (g) => g.traverse((o) => { if (o.isMesh) o.castShadow = true; });

function legPivot(parent, x, y, z, len, mat) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  const l = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, len, 6), mat);
  l.position.y = -len / 2;
  p.add(l);
  parent.add(p);
  return p;
}

// ---- Animal models (forward = +z) ----------------------------------------------
function makeDeer() {
  const g = new THREE.Group();
  const fur = m('#a8703f'), light = m('#efe0c8'), dark = m('#33241b');
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.85, 4, 10), fur);
  body.rotation.x = Math.PI / 2;
  body.position.y = 1.05;
  body.scale.set(0.95, 1, 1.05);
  const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.6, 4, 8), light);
  belly.rotation.x = Math.PI / 2;
  belly.position.set(0, 0.92, 0);
  const legs = [[-0.17, 0.4], [0.17, 0.4], [-0.17, -0.42], [0.17, -0.42]].map(([x, z]) => legPivot(g, x, 0.98, z, 0.95, fur));
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.62, 8), fur);
  neck.position.set(0, 1.42, 0.58);
  neck.rotation.x = 0.55;
  const head = new THREE.Group();
  head.position.set(0, 1.74, 0.78);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), fur);
  skull.scale.set(0.9, 0.9, 1.45);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), dark);
  nose.position.set(0, -0.02, 0.24);
  const ears = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), fur);
    e.position.set(s * 0.13, 0.13, -0.05);
    e.rotation.z = -s * 0.9;
    return e;
  });
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), dark);
    e.position.set(s * 0.1, 0.04, 0.1);
    return e;
  });
  head.add(skull, nose, ...ears, ...eyes);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), light);
  tail.position.set(0, 1.18, -0.62);
  g.add(body, belly, neck, head, tail);
  shadow(g);
  return { g, legs, head, kind: 'deer', name: 'deer', speed: 1.5, stop: 2.4 };
}

function makeRabbit() {
  const g = new THREE.Group();
  const furC = Math.random() < 0.3 ? '#efe9e0' : '#a08a72';
  const fur = m(furC), pink = m('#e8a8a8'), dark = m('#241a16');
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), fur);
  body.scale.set(1, 0.9, 1.3);
  body.position.y = 0.2;
  const head = new THREE.Group();
  head.position.set(0, 0.36, 0.2);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), fur);
  const ears = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.2, 4, 6), fur);
    e.position.set(s * 0.05, 0.19, -0.03);
    e.rotation.set(-0.25, 0, s * 0.15);
    return e;
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), pink);
  nose.position.set(0, -0.01, 0.13);
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), dark);
    e.position.set(s * 0.07, 0.03, 0.09);
    return e;
  });
  head.add(skull, ...ears, nose, ...eyes);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), m('#ffffff'));
  tail.position.set(0, 0.24, -0.26);
  g.add(body, head, tail);
  shadow(g);
  return { g, legs: [], head, kind: 'rabbit', name: 'rabbit', speed: 2.2, stop: 1.4, hop: true };
}

function makeFox() {
  const g = new THREE.Group();
  const fur = m('#d9772f'), white = m('#f5ede2'), dark = m('#2b1f1a');
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.5, 4, 8), fur);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.4;
  const legs = [[-0.09, 0.2], [0.09, 0.2], [-0.09, -0.22], [0.09, -0.22]].map(([x, z]) => legPivot(g, x, 0.38, z, 0.36, dark));
  const head = new THREE.Group();
  head.position.set(0, 0.55, 0.42);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), fur);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 8), white);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.03, 0.16);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), dark);
  nose.position.set(0, -0.03, 0.26);
  const ears = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 4), fur);
    e.position.set(s * 0.08, 0.15, 0);
    return e;
  });
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), dark);
    e.position.set(s * 0.065, 0.04, 0.11);
    return e;
  });
  head.add(skull, snout, nose, ...ears, ...eyes);
  const tail = new THREE.Group();
  tail.position.set(0, 0.45, -0.36);
  tail.rotation.x = -0.9;
  const t1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.35, 4, 8), fur);
  t1.position.y = -0.22;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), white);
  tip.position.y = -0.45;
  tail.add(t1, tip);
  g.add(body, head, tail);
  shadow(g);
  return { g, legs, head, kind: 'fox', name: 'fox', speed: 1.8, stop: 1.8, tail };
}

function makeDuck() {
  const g = new THREE.Group();
  const isWhite = Math.random() < 0.4;
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m(isWhite ? '#f4f1ea' : '#8a6d4f'));
  body.scale.set(1, 0.72, 1.3);
  const head = new THREE.Group();
  head.position.set(0, 0.24, 0.2);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), m(isWhite ? '#f4f1ea' : '#2f6b3a'));
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 6), m('#f0a23a'));
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.02, 0.14);
  head.add(skull, beak);
  g.add(body, head);
  shadow(g);
  return { g, legs: [], head, kind: 'duck', name: 'duck', speed: 0.7, stop: 2 };
}

function makeBird(color = '#2b2b33') {
  const g = new THREE.Group();
  const mat = m(color);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat);
  body.scale.set(0.8, 0.8, 2);
  const wings = [-1, 1].map((s) => {
    const p = new THREE.Group();
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.2), mat);
    w.position.x = s * 0.3;
    p.add(w);
    g.add(p);
    return p;
  });
  g.add(body);
  return { g, wings };
}

function makeRobin() {
  const g = new THREE.Group();
  const brown = m('#6b4a35'), orange = m('#e86d36'), dark = m('#1d1612');
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), brown);
  body.scale.set(1, 1, 1.25);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), orange);
  belly.position.set(0, -0.01, 0.045);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), brown);
  head.position.set(0, 0.07, 0.07);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.05, 6), m('#e0b040'));
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.065, 0.135);
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), dark);
    e.position.set(s * 0.035, 0.085, 0.11);
    return e;
  });
  const wings = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * 0.06, 0.02, 0);
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, 0.11), brown);
    w.position.x = s * 0.07;
    p.add(w);
    g.add(p);
    return p;
  });
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.1), brown);
  tail.position.set(0, 0.02, -0.13);
  tail.rotation.x = 0.4;
  g.add(body, belly, head, beak, ...eyes, tail);
  g.scale.setScalar(1.25);
  return { g, wings };
}

// ---- Life manager -------------------------------------------------------------
export function buildLife(scene, world, { mobile = false, hooks }) {
  const R = rng(9);
  const animals = [];

  const landSpot = (minR = TOWN_R + 8) => {
    for (let i = 0; i < 200; i++) {
      const x = (R() - 0.5) * 300, z = (R() - 0.5) * 300;
      const r = Math.hypot(x, z);
      if (r < minR || r > 150) continue;
      const y = height(x, z);
      if (y < WATER_Y + 0.4 || y > 14) continue;
      return { x, z };
    }
    return { x: 60, z: 60 };
  };

  const spawn = (factory, spot, homeR = 22) => {
    const a = factory();
    a.pos = new THREE.Vector3(spot.x, 0, spot.z);
    a.home = { x: spot.x, z: spot.z, r: homeR };
    a.target = null;
    a.timer = R() * 3;
    a.heading = R() * Math.PI * 2;
    a.phase = R() * 10;
    a.moving = false;
    a.happy = 0;
    scene.add(a.g);
    animals.push(a);
    return a;
  };
  const counts = mobile ? { deer: 5, rabbit: 9, fox: 3, duck: 5 } : { deer: 8, rabbit: 16, fox: 4, duck: 7 };
  for (let i = 0; i < counts.deer; i++) spawn(makeDeer, landSpot(), 26);
  for (let i = 0; i < counts.rabbit; i++) spawn(makeRabbit, i < 5 ? landSpot(TOWN_R - 12) : landSpot(), 14);
  for (let i = 0; i < counts.fox; i++) spawn(makeFox, landSpot(), 24);
  // A friendly pair near the campfire and the lake, so you meet them quickly
  spawn(makeDeer, { x: CAMPFIRE.x + 10, z: CAMPFIRE.z + 6 }, 12);
  spawn(makeRabbit, { x: 30, z: 6 }, 10);
  spawn(makeFox, { x: 50, z: -16 }, 12);
  for (let i = 0; i < counts.duck; i++) {
    const a = R() * Math.PI * 2, r = R() * LAKE.r * 0.55;
    spawn(makeDuck, { x: LAKE.x + Math.cos(a) * r, z: LAKE.z + Math.sin(a) * r }, LAKE.r * 0.55).home = { x: LAKE.x, z: LAKE.z, r: LAKE.r * 0.55 };
  }

  // ---- Flocks of birds overhead -----------------------------------------------
  const flocks = [];
  [[0, 40, 45, 30], [80, -60, 35, 36], [-70, 70, 40, 28]].forEach(([cx, cz, rad, h], fi) => {
    const birds = [];
    for (let i = 0; i < 10; i++) {
      const b = makeBird();
      b.off = { a: (i / 10) * 0.9, r: (R() - 0.5) * 6, h: (R() - 0.5) * 4, flap: R() * 6 };
      scene.add(b.g);
      birds.push(b);
    }
    flocks.push({ cx, cz, rad, h, birds, speed: 0.12 + fi * 0.02, a: fi * 2 });
  });

  // ---- Fireflies (calm mode) ----------------------------------------------------
  const nFF = mobile ? 90 : 180;
  const ffPos = new Float32Array(nFF * 3), ffBase = [];
  for (let i = 0; i < nFF; i++) {
    let x, z;
    const k = i % 3;
    if (k === 0) { const a = R() * 6.28; x = LAKE.x + Math.cos(a) * (LAKE.r + R() * 10); z = LAKE.z + Math.sin(a) * (LAKE.r + R() * 10); }
    else if (k === 1) { x = CAMPFIRE.x + (R() - 0.5) * 30; z = CAMPFIRE.z + (R() - 0.5) * 30; }
    else { x = (R() - 0.5) * 120; z = 40 + R() * 80; }
    ffBase.push({ x, z, y: height(x, z) + 0.6 + R() * 1.8, p: R() * 10 });
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({ color: '#ffe27a', size: 0.35, map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---- The robin that lands on your head --------------------------------------
  const robin = makeRobin();
  robin.g.visible = false;
  scene.add(robin.g);
  const rb = { state: 'away', t: 0, still: 0, moving: 0, cooldown: 8, from: new THREE.Vector3(), ctrl: new THREE.Vector3(), first: true };
  const tmpV = new THREE.Vector3(), headV = new THREE.Vector3();
  const bez = (a, c, b, t, out) => out.set(
    (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
    (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
    (1 - t) * (1 - t) * a.z + 2 * (1 - t) * t * c.z + t * t * b.z);

  // ---- Friends: pet an animal 3 times and it follows you ------------------------
  const NAMES = ['Maple', 'Hazel', 'Pip', 'Clover', 'Willow', 'Biscuit', 'Juniper', 'Pebble', 'Fern', 'Mochi', 'Sunny', 'Olive'];
  const TAG_Y = { deer: 2.35, rabbit: 0.85, fox: 1.0, duck: 0.75 };
  const saved = store.get('friends', {});
  const makeFriend = (a, name, quiet) => {
    a.friend = true;
    a.follow = true;
    a.petName = name;
    a.tag = labelSprite(name, 0.7);
    a.tag.position.y = TAG_Y[a.kind];
    a.g.add(a.tag);
    if (!quiet) {
      const all = store.get('friends', {});
      all[animals.indexOf(a)] = name;
      store.set('friends', all);
    }
  };
  Object.entries(saved).forEach(([i, name]) => { if (animals[+i]) makeFriend(animals[+i], name, true); });
  const friendCount = () => animals.filter((a) => a.friend).length;

  let mode = 'calm';
  function setMode(m) {
    mode = m;
    fireflies.visible = m === 'calm';
  }

  function nearestAnimal(p, maxD) {
    let best = null, bd = maxD;
    for (const a of animals) {
      const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  function pet(a) {
    a.happy = 1.2;
    hooks.hearts(a.g.position.clone().add(new THREE.Vector3(0, a.kind === 'deer' ? 2 : 0.8, 0)));
    hooks.audio?.pop();
    hooks.event?.('pet');
    if (a.friend) {
      a.follow = !a.follow;
      hooks.toast(a.follow ? `${a.petName} follows you again.` : `${a.petName} will wait here. Pet again to call them.`);
      return;
    }
    a.pets = (a.pets || 0) + 1;
    if (a.pets >= 3) {
      const used = new Set(animals.map((x) => x.petName));
      const name = NAMES.find((n) => !used.has(n)) || 'Buddy';
      makeFriend(a, name);
      hooks.toast(`${name} the ${a.kind} is now your friend and will follow you.`);
      hooks.event?.('friend');
      return;
    }
    const lines = {
      deer: 'The deer leans in and lets you stroke its neck.',
      rabbit: 'The rabbit twitches its nose and stays close.',
      fox: 'The fox wags its tail.',
      duck: 'The duck quacks happily.',
    };
    hooks.toast(`${lines[a.kind]} (${a.pets}/3 to become friends)`);
  }

  function update(t, dt, player) {
    // animals
    for (const a of animals) {
      const dx = player.pos.x - a.pos.x, dz = player.pos.z - a.pos.z;
      const dp = Math.hypot(dx, dz);
      a.timer -= dt;
      const following = a.friend && a.follow;
      if (following) {
        // walk to a spot behind the player; wait at the door when the player is home
        const slot = animals.filter((x) => x.friend && x.follow).indexOf(a);
        const back = 1.8 + (slot % 3) * 1.1, side = ((slot % 2) * 2 - 1) * (0.8 + Math.floor(slot / 2) * 0.6);
        const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
        let tx = player.pos.x - fx * back + fz * side, tz = player.pos.z - fz * back - fx * side;
        if (player.inside) { tx = side * 1.2; tz = 27.4 - slot * 0.5; }
        if (Math.hypot(tx - a.pos.x, tz - a.pos.z) > 45 && a.kind !== 'duck') { a.pos.x = tx; a.pos.z = tz; }
        a.target = { x: tx, z: tz };
        a.timer = 0.5;
      }
      const curious = !following && a.kind !== 'duck' && dp < 11 && player.speed < 4.5 && !player.swimming && !player.inside;
      const shy = !a.friend && dp < 6 && player.speed > 6;
      if (shy) {
        a.target = { x: a.pos.x - (dx / dp) * 6, z: a.pos.z - (dz / dp) * 6 };
        a.timer = 2;
      } else if (curious) {
        a.target = dp > a.stop ? { x: player.pos.x - (dx / dp) * a.stop, z: player.pos.z - (dz / dp) * a.stop } : null;
        a.timer = 1.5;
      } else if (!following && a.timer <= 0) {
        if (R() < 0.4) a.target = null;
        else {
          const ang = R() * Math.PI * 2, rr = R() * a.home.r;
          a.target = { x: a.home.x + Math.cos(ang) * rr, z: a.home.z + Math.sin(ang) * rr };
        }
        a.timer = 3 + R() * 6;
      }
      a.moving = false;
      if (a.target) {
        const tx = a.target.x - a.pos.x, tz = a.target.z - a.pos.z;
        const d = Math.hypot(tx, tz);
        if (d > 0.25) {
          const want = Math.atan2(tx, tz);
          let diff = want - a.heading;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          a.heading += diff * Math.min(1, dt * 4);
          const sp = a.speed * (shy ? 2.2 : following ? Math.min(4, 1 + d / 3) : 1) * dt;
          const nx = a.pos.x + Math.sin(a.heading) * sp, nz = a.pos.z + Math.cos(a.heading) * sp;
          const ny = height(nx, nz);
          const ok = a.kind === 'duck'
            ? Math.hypot(nx - LAKE.x, nz - LAKE.z) < LAKE.r * 0.6
            : ny > WATER_Y + 0.3 && (following || Math.hypot(nx, nz) > (a.kind === 'rabbit' ? 22 : 34)) && Math.hypot(nx - CAMPFIRE.x, nz - CAMPFIRE.z) > 2.2;
          if (ok) { a.pos.x = nx; a.pos.z = nz; a.moving = true; } else if (!following) { a.target = null; a.timer = 0.5; }
        } else if (!following) a.target = null;
      }
      if (!a.moving && dp < 9 && a.kind !== 'duck') {
        // look at the player
        let diff = Math.atan2(dx, dz) - a.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        a.heading += diff * Math.min(1, dt * 1.5);
      }
      a.phase += dt * (a.moving ? 9 : 1);
      let y = a.kind === 'duck' ? WATER_Y - 0.06 + Math.sin(t * 2 + a.phase) * 0.03 : height(a.pos.x, a.pos.z);
      if (a.hop && a.moving) y += Math.abs(Math.sin(a.phase * 0.8)) * 0.25;
      if (a.happy > 0) { a.happy -= dt; y += Math.abs(Math.sin(a.happy * 8)) * (a.kind === 'deer' ? 0.15 : 0.2); }
      a.g.position.set(a.pos.x, y, a.pos.z);
      a.g.rotation.y = a.heading;
      a.legs.forEach((l, i) => (l.rotation.x = a.moving ? Math.sin(a.phase + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.5 : 0));
      a.head.rotation.x = a.moving ? 0 : Math.sin(t * 0.7 + a.phase) * 0.12 + (a.kind === 'deer' && !curious ? 0.5 + Math.sin(t * 0.3 + a.phase) * 0.4 : 0);
      if (a.tail) a.tail.rotation.z = Math.sin(t * (a.happy > 0 ? 14 : 2) + a.phase) * 0.3;
    }

    // flocks
    for (const f of flocks) {
      f.a += dt * f.speed * (mode === 'energy' ? 1.6 : 1);
      for (const b of f.birds) {
        const ang = f.a + b.off.a;
        const r = f.rad + b.off.r;
        b.g.position.set(f.cx + Math.cos(ang) * r, f.h + b.off.h + Math.sin(t * 0.5 + b.off.flap) * 1.5, f.cz + Math.sin(ang) * r);
        b.g.rotation.y = -ang;
        b.off.flap += dt * 9;
        const fl = Math.sin(b.off.flap) * 0.7;
        b.wings[0].rotation.z = fl;
        b.wings[1].rotation.z = -fl;
      }
    }

    // fireflies
    if (fireflies.visible) {
      for (let i = 0; i < nFF; i++) {
        const b = ffBase[i];
        ffPos[i * 3] = b.x + Math.sin(t * 0.4 + b.p) * 1.2;
        ffPos[i * 3 + 1] = b.y + Math.sin(t * 0.7 + b.p * 2) * 0.5;
        ffPos[i * 3 + 2] = b.z + Math.cos(t * 0.35 + b.p) * 1.2;
      }
      ffGeo.attributes.position.needsUpdate = true;
      ffMat.opacity = 0.65 + 0.35 * Math.sin(t * 2.3);
    }


    // robin
    rb.cooldown -= dt;
    if (player.speed < 0.3 && !player.swimming && !player.inside) rb.still += dt; else rb.still = 0;
    if (player.speed > 0.6) rb.moving += dt; else rb.moving = 0;
    player.headTop.getWorldPosition(headV);
    if (rb.state === 'away' && rb.still > 2.5 && rb.cooldown <= 0) {
      rb.state = 'arrive';
      rb.t = 0;
      const a = Math.random() * Math.PI * 2;
      rb.from.set(headV.x + Math.cos(a) * 14, headV.y + 7, headV.z + Math.sin(a) * 14);
      robin.g.visible = true;
    }
    if (rb.state === 'arrive') {
      rb.t += dt / 2.6;
      rb.ctrl.copy(rb.from).lerp(headV, 0.5).add(tmpV.set(0, 3, 0));
      const tt = Math.min(1, rb.t);
      bez(rb.from, rb.ctrl, headV, 1 - (1 - tt) * (1 - tt), robin.g.position);
      robin.g.lookAt(headV.x, robin.g.position.y, headV.z);
      const fl = Math.sin(t * 40) * 0.9;
      robin.wings[0].rotation.z = fl; robin.wings[1].rotation.z = -fl;
      if (rb.t >= 1) {
        rb.state = 'perch';
        hooks.audio?.chirp();
        if (rb.first) { hooks.toast('A little robin landed on your head. Stay still and it stays.'); rb.first = false; }
      }
      if (rb.moving > 0.3) { rb.state = 'leave'; rb.t = 0; rb.from.copy(robin.g.position); }
    } else if (rb.state === 'perch') {
      robin.g.position.copy(headV);
      robin.g.rotation.set(0, player.yaw + Math.sin(t * 0.8) * 0.6, 0);
      robin.wings[0].rotation.z = robin.wings[1].rotation.z = 0;
      if (Math.sin(t * 3.1) > 0.97) robin.g.position.y += 0.04;
      if (Math.random() < dt * 0.25) hooks.audio?.chirp();
      if (rb.moving > 0.35 || player.swimming) { rb.state = 'leave'; rb.t = 0; rb.from.copy(headV); }
    } else if (rb.state === 'leave') {
      rb.t += dt / 2.2;
      robin.g.position.copy(rb.from).add(tmpV.set(rb.t * 10, rb.t * 9 + Math.sin(rb.t * 3) * 0.6, rb.t * 6));
      robin.g.rotation.set(0, 1.0, 0);
      const fl = Math.sin(t * 40) * 0.9;
      robin.wings[0].rotation.z = fl; robin.wings[1].rotation.z = -fl;
      if (rb.t > 1) { rb.state = 'away'; robin.g.visible = false; rb.cooldown = 10; }
    }
  }

  return { update, setMode, nearestAnimal, pet, friendCount };
}
