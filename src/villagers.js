import * as THREE from 'three';
import { height, WATER_Y, LAKE, CAMPFIRE, GARDEN, PLAZA, labelSprite } from './util.js';
import { makeAvatar, animateAvatar } from './avatar.js';

// Villagers run by the game (not real players) who keep the valley lively and cozy.
const m = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
export const FIELD = { x: -15, z: 46 };

export function buildVillagers(scene, world) {
  const list = [];
  const add = (name, colors, setup) => {
    const a = makeAvatar(colors);
    const tag = labelSprite(name, 0.8);
    tag.position.y = 2.6;
    a.root.add(tag);
    scene.add(a.root);
    Object.assign(a, setup);
    list.push(a);
    return a;
  };
  const inHand = (a, obj, arm = 1) => { obj.position.y = -0.56; a.arms[arm].add(obj); };
  const place = (a, x, z, face, yOff = 0) => { a.root.position.set(x, height(x, z) + yOff, z); a.root.rotation.y = face; };

  // ---- The farm field (crops + scarecrow) ----------------------------------------
  const field = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.BoxGeometry(13, 0.12, 10), m('#6b4a2e', { roughness: 1 }));
  soil.position.set(FIELD.x, 0.06, FIELD.z);
  soil.receiveShadow = true;
  field.add(soil);
  const wheat = m('#d9b44a'), cabbage = new THREE.MeshStandardMaterial({ color: '#6fae4a', flatShading: true });
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 11; c++) {
      const x = FIELD.x - 5.5 + c * 1.1, z = FIELD.z - 4 + r * 2;
      const crop = r % 2
        ? new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), cabbage)
        : new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 5).translate(0, 0.45, 0), wheat);
      crop.position.set(x + (Math.random() - 0.5) * 0.2, 0.12 + (r % 2 ? 0.15 : 0), z);
      crop.castShadow = true;
      field.add(crop);
    }
  const scare = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(0, 1.2, 0), m('#6b4a33'));
  const arms = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), m('#6b4a33'));
  arms.rotation.z = Math.PI / 2; arms.position.y = 1.7;
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.25), m('#c0504d'));
  shirt.position.y = 1.55;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), m('#e8d29a'));
  head.position.y = 2.15;
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.3, 12), m('#c9a24a'));
  hat.position.y = 2.42;
  scare.add(pole, arms, shirt, head, hat);
  scare.position.set(FIELD.x + 7.5, 0, FIELD.z - 3);
  scare.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  field.add(scare);
  scene.add(field);
  world.colliders.circles.push({ x: FIELD.x + 7.5, z: FIELD.z - 3, r: 0.4 });

  // ---- Farmer: walks the rows and tends the crops --------------------------------
  const farmer = add('Ada · farmer', { shirt: '#6b8f4e', pants: '#4a3b2a', hair: '#7a4a2a', skin: '#e8b98f' }, {
    route: [], i: 0, wait: 2, speed: 1.2,
  });
  for (let r = 0; r < 5; r++) {
    const z = FIELD.z - 3 + r * 2;
    const xs = [FIELD.x - 5, FIELD.x - 1, FIELD.x + 3];
    (r % 2 ? xs.reverse() : xs).forEach((x) => farmer.route.push({ x, z, act: 'work', time: 3 + Math.random() * 3 }));
  }
  const hoe = new THREE.Group();
  const hs = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6), m('#7a5034'));
  hs.position.y = -0.35;
  const hb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.14), m('#8f8f8f', { metalness: 0.6 }));
  hb.position.set(0, -1.0, 0.06);
  hoe.add(hs, hb);
  inHand(farmer, hoe);
  place(farmer, farmer.route[0].x, farmer.route[0].z, 0);

  // ---- Gardener: waters the cherry trees in the Blossom Garden --------------------
  const gardener = add('Lily · gardener', { shirt: '#e98aa9', pants: '#5a5470', hair: '#2b1d16', skin: '#c98e65' }, {
    route: [], i: 0, wait: 1, speed: 1,
  });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    gardener.route.push({ x: GARDEN.x + Math.cos(a) * 8.5, z: GARDEN.z + Math.sin(a) * 8.5, act: 'work', time: 4 });
  }
  const can = new THREE.Group();
  const cbody = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.24, 10), m('#5f8fb0', { metalness: 0.4 }));
  cbody.position.y = -0.1;
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 6), m('#5f8fb0'));
  spout.rotation.x = 1.1; spout.position.set(0, -0.05, 0.18);
  can.add(cbody, spout);
  inHand(gardener, can);
  place(gardener, gardener.route[0].x, gardener.route[0].z, 0);

  // ---- Fisher: sits on the lake shore with a rod ----------------------------------
  let fx = 60, fz = -30;
  { // walk from a point near the path toward the lake until we reach the shore
    const dx = LAKE.x - 58, dz = LAKE.z + 30, d = Math.hypot(dx, dz);
    for (let s = 0; s < 40; s++) {
      const x = 58 + (dx / d) * s * 0.5, z = -30 + (dz / d) * s * 0.5;
      if (height(x, z) < WATER_Y + 0.35) break;
      fx = x; fz = z;
    }
  }
  const faceLake = Math.atan2(LAKE.x - fx, LAKE.z - fz);
  const fisher = add('Tom · fisher', { shirt: '#3f6e8c', pants: '#2e2a26', hair: '#9a9a9a', skin: '#f0c9a6' }, { pose: 'fishsit' });
  const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.45, 10), m('#7a5034'));
  stool.position.set(fx, height(fx, fz) + 0.22, fz);
  stool.castShadow = true;
  scene.add(stool);
  place(fisher, fx, fz, faceLake, 0.45 + 0.1 - 0.8);
  const frod = new THREE.Group();
  const fr = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 2.2, 6).translate(0, 1.1, 0), m('#6b4a33'));
  frod.add(fr);
  frod.rotation.x = -2.1;
  inHand(fisher, frod);
  const fbob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), m('#e2453c'));
  const bx = fx + Math.sin(faceLake) * 5.5, bz = fz + Math.cos(faceLake) * 5.5;
  scene.add(fbob);
  world.colliders.circles.push({ x: fx, z: fz, r: 0.5 });

  // ---- A couple strolling around the plaza ---------------------------------------
  const c1 = add('Mia', { shirt: '#b56576', pants: '#355070', hair: '#d9b26f', skin: '#f3d1b5' }, { orbit: 15.2, offset: 0 });
  const c2 = add('Leo', { shirt: '#e2b04a', pants: '#2f3e46', hair: '#1f1a17', skin: '#8d5a3b' }, { orbit: 16.6, offset: 0 });

  // ---- Reader on a plaza bench ------------------------------------------------------
  const ba = Math.PI / 4 + Math.PI;
  const rbx = PLAZA.x + Math.cos(ba) * 8.5, rbz = PLAZA.z + Math.sin(ba) * 8.5;
  const reader = add('Noor · reading', { shirt: '#7b6ca8', pants: '#3a3a48', hair: '#2a1a14', skin: '#b07a55' }, { pose: 'read' });
  place(reader, rbx, rbz, Math.atan2(PLAZA.x - rbx, PLAZA.z - rbz), 0.55 - 0.8);
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.22), m('#a94438'));
  book.position.set(-0.17, -0.5, 0.12);
  reader.arms[0].add(book);
  world.interact.forEach((it) => { if (Math.hypot(it.x - rbx, it.z - rbz) < 0.5) it.r = 0; });

  // ---- Someone resting by the campfire ----------------------------------------------
  const seatA = 0.4 + Math.PI / 2;
  const sx = CAMPFIRE.x + Math.cos(seatA) * 3.3, sz = CAMPFIRE.z + Math.sin(seatA) * 3.3;
  const camper = add('Sam · resting', { shirt: '#6a8caf', pants: '#40362e', hair: '#6b3e26', skin: '#c98e65' }, { pose: 'sit' });
  place(camper, sx, sz, Math.atan2(CAMPFIRE.x - sx, CAMPFIRE.z - sz), 0.62 - 0.8 + (height(CAMPFIRE.x, CAMPFIRE.z) - height(sx, sz)));

  // ---- Musician by the fountain: plays in calm, dances in energy ----------------------
  const musician = add('Kai · music', { shirt: '#d1495b', pants: '#2b2d42', hair: '#edae49', skin: '#e0ac85' }, { pose: 'strum' });
  place(musician, 7.5, 6.5, Math.atan2(PLAZA.x - 7.5, PLAZA.z - 6.5));
  const guitar = new THREE.Group();
  const gb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m('#b5651d'));
  gb.scale.set(1, 1.2, 0.35);
  const gn = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.04), m('#5a3825'));
  gn.position.set(0, 0.42, 0);
  guitar.add(gb, gn);
  guitar.position.set(0.05, 0.3, 0.24);
  guitar.rotation.z = 1.0;
  musician.hips.add(guitar);
  world.colliders.circles.push({ x: 7.5, z: 6.5, r: 0.5 });

  list.forEach((a) => a.root.traverse((o) => { if (o.isMesh) o.castShadow = true; }));

  function walkRoute(a, dt, t) {
    const w = a.route[a.i];
    const p = a.root.position;
    const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
    if (d > 0.2) {
      const step = Math.min(d, a.speed * dt);
      p.x += (dx / d) * step; p.z += (dz / d) * step;
      p.y = height(p.x, p.z);
      let diff = Math.atan2(dx, dz) - a.root.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      a.root.rotation.y += diff * Math.min(1, dt * 6);
      animateAvatar(a, dt, t, 'walk', a.speed);
      a.wait = w.time;
    } else {
      animateAvatar(a, dt, t, w.act, 0);
      a.wait -= dt;
      if (a.wait <= 0) a.i = (a.i + 1) % a.route.length;
    }
  }

  function update(t, dt, mode) {
    walkRoute(farmer, dt, t);
    walkRoute(gardener, dt, t);
    // couple stroll
    const ang = t * 0.07;
    [c1, c2].forEach((a) => {
      const x = PLAZA.x + Math.cos(ang) * a.orbit, z = PLAZA.z + Math.sin(ang) * a.orbit;
      a.root.position.set(x, 0, z);
      a.root.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang));
      animateAvatar(a, dt, t, 'walk', 1.1);
    });
    animateAvatar(fisher, dt, t, 'fishsit', 0);
    fbob.position.set(bx, WATER_Y + Math.sin(t * 2) * 0.03 - (Math.sin(t * 0.21) > 0.97 ? 0.1 : 0), bz);
    animateAvatar(reader, dt, t, 'read', 0);
    animateAvatar(camper, dt, t, 'sit', 0);
    animateAvatar(musician, dt, t, mode === 'energy' ? 'dance' : 'strum', 0);
  }

  return { update, list };
}
