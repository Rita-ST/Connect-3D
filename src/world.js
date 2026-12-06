import * as THREE from 'three';
import {
  WORLD, WATER_Y, LAKE, CAMPFIRE, GARDEN, TOWN_R, PLAZA, PATHS, height, pathDist, rng, smooth, lerp,
  woodTexture, stoneTexture, textTexture, cloudTexture, labelSprite, mat,
} from './util.js';
import { Fire, Smoke } from './fx.js';

const MODES = {
  calm: {
    sunDir: [0.78, 0.14, 0.3], top: '#4f5f9c', mid: '#ffb47c', bottom: '#e8a173', sunGlow: '#ffc27a',
    sun: '#ffc690', sunI: 3.2, hemiSky: '#ffe2c2', hemiGround: '#5d4a33', hemiI: 1.1,
    fog: '#f3be93', fogNear: 70, fogFar: 420, exposure: 0.9, windows: 1.6, cloud: '#ffc9b0',
  },
  energy: {
    sunDir: [0.3, 0.86, -0.42], top: '#2f78d0', mid: '#cfe5f6', bottom: '#b9d3e8', sunGlow: '#fff3d6',
    sun: '#fff4e2', sunI: 3.4, hemiSky: '#d8ecff', hemiGround: '#6a7b45', hemiI: 1.1,
    fog: '#b4d0e6', fogNear: 80, fogFar: 430, exposure: 0.56, windows: 0.45, cloud: '#ffffff',
  },
};

export function buildWorld(scene, renderer, { mobile = false, hooks }) {
  const R = rng(42);
  const colliders = { boxes: [], circles: [] };
  const interact = [];
  const fx = [];
  const lampMats = [];
  const windowMats = [];
  const energyOnly = [];
  const bulbs = [];
  const trees = [];

  // ---- Sky, sun, environment ------------------------------------------------
  // Art-directed gradient sky with a soft sun glow
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, mid, bottom, sunColor; uniform vec3 sunDir; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = d.y;
        vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h * 1.15, 0.0, 1.0), 0.6)) : mix(mid, bottom, clamp(-h * 5.0, 0.0, 1.0));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        c += sunColor * (pow(s, 900.0) * 6.0 + pow(s, 40.0) * 0.45 + pow(s, 6.0) * 0.25);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(sky.geometry, skyMat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -55; sc.right = sc.top = 55; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3();
  scene.fog = new THREE.Fog(0xffffff, 60, 360);

  // ---- Terrain --------------------------------------------------------------
  const seg = mobile ? 180 : 260;
  const tg = new THREE.PlaneGeometry(WORLD, WORLD, seg, seg).rotateX(-Math.PI / 2);
  const pos = tg.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), tmp = new THREE.Color();
  const C = {
    grass1: new THREE.Color('#5f9140'), grass2: new THREE.Color('#8fb456'), dry: new THREE.Color('#b5ad5e'),
    lawn: new THREE.Color('#79a84a'), path: new THREE.Color('#ad8d63'), sand: new THREE.Color('#d9c89c'),
    blossom: new THREE.Color('#e2a3b8'), bed: new THREE.Color('#1f5a86'), rock: new THREE.Color('#857d72'), snow: new THREE.Color('#f4f3ef'),
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = height(x, z);
    pos.setY(i, y);
    const n = 0.5 + 0.5 * Math.sin(x * 0.09 + Math.sin(z * 0.05) * 2) * Math.cos(z * 0.08);
    c.copy(C.grass1).lerp(C.grass2, n);
    c.lerp(C.dry, smooth(0.75, 1, Math.sin(x * 0.021 + 2) * Math.sin(z * 0.019)) * 0.6);
    const r = Math.hypot(x, z);
    if (r < TOWN_R + 6) c.lerp(C.lawn, smooth(TOWN_R + 6, TOWN_R - 4, r) * 0.7);
    const pd = pathDist(x, z);
    c.lerp(C.path, smooth(2.6, 1.3, pd) * 0.9);
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dl < LAKE.r + 10) {
      c.lerp(C.sand, smooth(WATER_Y + 1.1, WATER_Y + 0.2, y));
      c.lerp(C.bed, smooth(WATER_Y - 0.2, WATER_Y - 1.5, y));
    }
    const dg = Math.hypot(x - GARDEN.x, z - GARDEN.z);
    c.lerp(C.blossom, smooth(15, 5, dg) * 0.5 * (0.7 + 0.3 * n));
    c.lerp(C.rock, smooth(16, 30, y));
    c.lerp(C.snow, smooth(48, 60, y));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ---- Lake -----------------------------------------------------------------
  const wg = new THREE.RingGeometry(0.01, LAKE.r + 2, 72, 22).rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({
    color: '#1f86e0', roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.92, envMapIntensity: 0.45, emissive: '#0b3f78', emissiveIntensity: 0.35,
  }));
  water.position.set(LAKE.x, WATER_Y, LAKE.z);
  water.receiveShadow = true;
  scene.add(water);
  const wBase = Float32Array.from(wg.attributes.position.array);

  // ---- Trees, flowers, rocks ------------------------------------------------
  const okForNature = (x, z, pad = 0) => {
    const r = Math.hypot(x, z);
    if (r < TOWN_R + 6 + pad || r > 190) return false;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 3 + pad) return false;
    if (Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 9 + pad) return false;
    if (Math.hypot(x - GARDEN.x, z - GARDEN.z) < 17 + pad) return false;
    if (pathDist(x, z) < 3.2 + pad) return false;
    return height(x, z) < 26;
  };
  const nTrees = mobile ? 380 : 700;
  const pines = [], rounds = [];
  for (let i = 0; i < nTrees * 3 && pines.length + rounds.length < nTrees; i++) {
    const x = (R() - 0.5) * 380, z = (R() - 0.5) * 380;
    // forests are denser in some areas
    const dense = 0.5 + 0.5 * Math.sin(x * 0.035 + 1) * Math.cos(z * 0.03 - 0.5);
    if (R() > dense * 0.9 + 0.15 || !okForNature(x, z)) continue;
    const t = { x, z, y: height(x, z), s: 0.75 + R() * 0.65, rot: R() * 6.28 };
    (R() < 0.55 ? pines : rounds).push(t);
    trees.push(t);
    colliders.circles.push({ x, z, r: 0.45 * t.s + 0.15 });
  }
  const dummy = new THREE.Object3D();
  const trunkMat = mat('#6b4a33');
  const trunkGeo = new THREE.CylinderGeometry(0.17, 0.27, 2.4, 6).translate(0, 1.2, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trees.forEach((t, i) => {
    dummy.position.set(t.x, t.y - 0.1, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(t.s, t.s * 1.1, t.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  });
  trunks.castShadow = true;
  scene.add(trunks);

  const foliage = (geo, list, parts, colors) => {
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), list.length * parts.length);
    let k = 0;
    list.forEach((t) => {
      const base = new THREE.Color(colors[Math.floor(R() * colors.length)]);
      parts.forEach(([oy, sc, ox = 0, oz = 0]) => {
        dummy.position.set(t.x + ox * t.s, t.y + oy * t.s, t.z + oz * t.s);
        dummy.rotation.set(0, t.rot + oy, 0);
        dummy.scale.setScalar(sc * t.s);
        dummy.updateMatrix();
        im.setMatrixAt(k, dummy.matrix);
        tmp.copy(base).offsetHSL((R() - 0.5) * 0.03, 0, (R() - 0.5) * 0.06);
        im.setColorAt(k++, tmp);
      });
    });
    im.castShadow = true;
    im.receiveShadow = true;
    scene.add(im);
  };
  foliage(new THREE.ConeGeometry(1.7, 3.2, 7).translate(0, 1.6, 0), pines,
    [[1.8, 1], [3.1, 0.78], [4.3, 0.55]], ['#2e5a38', '#34653d', '#2a4f35', '#3b6b40']);
  foliage(new THREE.IcosahedronGeometry(1.75, 1), rounds,
    [[3.5, 1], [4.4, 0.72, 0.6, 0.3], [3.2, 0.7, -0.7, -0.4]],
    ['#5e8f3e', '#6d9b44', '#4f8038', '#c98a3b', '#d6a640', '#b5652f']);

  // Flowers and grass tufts
  const nFlowers = mobile ? 900 : 2000;
  const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), nFlowers);
  const flowerColors = ['#f7d34a', '#ffffff', '#f49ac1', '#e45a5a', '#b7a2f2', '#ffb35c'];
  let fi = 0;
  for (let tries = 0; fi < nFlowers && tries < nFlowers * 6; tries++) {
    const cx = (R() - 0.5) * 340, cz = (R() - 0.5) * 340;
    if (!okForNature(cx, cz, -2) && !(Math.hypot(cx, cz) > 30 && Math.hypot(cx, cz) < TOWN_R && pathDist(cx, cz) > 3)) continue;
    const colr = new THREE.Color(flowerColors[Math.floor(R() * flowerColors.length)]);
    for (let j = 0; j < 9 && fi < nFlowers; j++) {
      const x = cx + (R() - 0.5) * 4, z = cz + (R() - 0.5) * 4;
      dummy.position.set(x, height(x, z) + 0.18, z);
      dummy.scale.setScalar(0.7 + R() * 0.6);
      dummy.updateMatrix();
      fl.setMatrixAt(fi, dummy.matrix);
      fl.setColorAt(fi++, colr);
    }
  }
  fl.count = fi;
  scene.add(fl);

  const nGrass = mobile ? 2500 : 6000;
  const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.07, 0.55, 3).translate(0, 0.27, 0),
    new THREE.MeshStandardMaterial({ roughness: 1 }), nGrass);
  let gi = 0;
  for (let tries = 0; gi < nGrass && tries < nGrass * 3; tries++) {
    const x = (R() - 0.5) * 360, z = (R() - 0.5) * 360;
    const y = height(x, z);
    if (Math.hypot(x, z) < TOWN_R - 4 || y < WATER_Y + 0.3 || y > 20 || pathDist(x, z) < 1.5 || Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 4.5) continue;
    for (let j = 0; j < 3 && gi < nGrass; j++) {
      const gx = x + (R() - 0.5) * 0.5, gz = z + (R() - 0.5) * 0.5;
      dummy.position.set(gx, height(gx, gz), gz);
      dummy.rotation.set((R() - 0.5) * 0.4, R() * 6, (R() - 0.5) * 0.4);
      dummy.scale.set(1, 0.6 + R() * 0.9, 1);
      dummy.updateMatrix();
      grass.setMatrixAt(gi, dummy.matrix);
      grass.setColorAt(gi++, tmp.set('#5e8f3b').offsetHSL(0, 0, (R() - 0.5) * 0.12));
    }
  }
  grass.count = gi;
  scene.add(grass);

  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.8, 0), new THREE.MeshStandardMaterial({ color: '#8f887d', roughness: 0.95, flatShading: true }), 140);
  let ri = 0;
  for (let tries = 0; ri < 140 && tries < 2000; tries++) {
    const nearLake = ri < 40;
    const a = R() * 6.28;
    const x = nearLake ? LAKE.x + Math.cos(a) * (LAKE.r * (0.7 + R() * 0.35)) : (R() - 0.5) * 360;
    const z = nearLake ? LAKE.z + Math.sin(a) * (LAKE.r * (0.7 + R() * 0.35)) : (R() - 0.5) * 360;
    if (!nearLake && !okForNature(x, z)) continue;
    const s = 0.4 + R() * (nearLake ? 1 : 1.6);
    dummy.position.set(x, height(x, z) - 0.15 * s, z);
    dummy.rotation.set(R() * 3, R() * 3, R() * 3);
    dummy.scale.set(s, s * (0.6 + R() * 0.5), s);
    dummy.updateMatrix();
    rocks.setMatrixAt(ri++, dummy.matrix);
    if (s > 0.9) colliders.circles.push({ x, z, r: s * 0.7 });
  }
  rocks.count = ri;
  rocks.castShadow = rocks.receiveShadow = true;
  scene.add(rocks);

  // ---- Town -----------------------------------------------------------------
  const town = new THREE.Group();
  scene.add(town);
  const shadowAll = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });

  const paveTex = stoneTexture('#c9b89b');
  paveTex.repeat.set(9, 9);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(24, 64).rotateX(-Math.PI / 2), mat('#ffffff', { map: paveTex, roughness: 0.95 }));
  plaza.position.set(PLAZA.x, 0.03, PLAZA.z);
  plaza.receiveShadow = true;
  town.add(plaza);
  const walkTex = stoneTexture('#cdbd9f');
  walkTex.repeat.set(2, 8);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(8, 16).rotateX(-Math.PI / 2), mat('#ffffff', { map: walkTex }));
  walk.position.set(0, 0.025, 25);
  walk.receiveShadow = true;
  town.add(walk);

  // Fountain
  const stone = mat('#cbbba0', { map: stoneTexture('#cbbba0') });
  const fountain = new THREE.Group();
  fountain.position.set(PLAZA.x, 0, PLAZA.z);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.7, 40, 1, true), stone);
  basin.position.y = 0.35;
  basin.material.side = THREE.DoubleSide;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.16, 8, 48).rotateX(Math.PI / 2), stone);
  rim.position.y = 0.7;
  const fWater = new THREE.Mesh(new THREE.CircleGeometry(3.15, 40).rotateX(-Math.PI / 2), water.material);
  fWater.position.y = 0.55;
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 2, 12), stone);
  column.position.y = 1;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.4, 0.4, 24), stone);
  bowl.position.y = 2.05;
  fountain.add(basin, rim, fWater, column, bowl);
  shadowAll(fountain);
  town.add(fountain);
  colliders.circles.push({ x: PLAZA.x, z: PLAZA.z, r: 3.4 });
  // water spray
  const sprayN = 90;
  const spray = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#dff3ff', size: 0.12, transparent: true, opacity: 0.8 }));
  const sp = new Float32Array(sprayN * 3), sv = new Float32Array(sprayN * 3);
  spray.geometry.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  spray.frustumCulled = false;
  for (let i = 0; i < sprayN; i++) sp[i * 3 + 1] = -10;
  fountain.add(spray);
  interact.push({
    x: PLAZA.x, z: PLAZA.z, r: 5, label: () => 'Toss a coin and make a wish',
    act: () => { hooks.audio?.chime(); hooks.toast('You tossed a coin into the fountain. Wish made.'); },
  });

  // Lamp posts along the plaza ring
  const lampGeo = new THREE.CylinderGeometry(0.07, 0.1, 3.6, 8).translate(0, 1.8, 0);
  const lampDark = mat('#2f2a26', { roughness: 0.6, metalness: 0.4 });
  const lanternMat = new THREE.MeshStandardMaterial({ color: '#fff1d0', emissive: '#ffb45e', emissiveIntensity: 2 });
  lampMats.push(lanternMat);
  const lampSpots = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const x = PLAZA.x + Math.cos(a) * 25.5, z = PLAZA.z + Math.sin(a) * 25.5;
    if (z < -24) continue; // not inside the mall
    lampSpots.push([x, z]);
  }
  const ringCount = lampSpots.length;
  lampSpots.push([-4.5, 18], [4.5, 18], [-4.5, 26], [4.5, 26]);
  lampSpots.forEach(([x, z], i) => {
    const pole = new THREE.Mesh(lampGeo, lampDark);
    pole.position.set(x, 0, z);
    pole.castShadow = true;
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.45, 0.34), lanternMat);
    lantern.position.set(x, 3.75, z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.25, 4), lampDark);
    cap.position.set(x, 4.1, z);
    cap.rotation.y = Math.PI / 4;
    town.add(pole, lantern, cap);
    colliders.circles.push({ x, z, r: 0.25 });
    if (i % 3 === 0) {
      const l = new THREE.PointLight(0xffb45e, 10, 16, 1.6);
      l.position.set(x, 3.6, z);
      town.add(l);
      lampMats.push({ light: l });
    }
  });

  // String lights around the plaza (warm in calm, colourful in energy)
  const bulbGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const ring = lampSpots.slice(0, ringCount);
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    if (Math.hypot(ax - bx, az - bz) > 30) continue;
    for (let j = 1; j < 10; j++) {
      const t = j / 10;
      const b = new THREE.Mesh(bulbGeo, new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffcf8a', emissiveIntensity: 2.2 }));
      b.position.set(lerp(ax, bx, t), 3.55 - Math.sin(t * Math.PI) * 0.8, lerp(az, bz, t));
      b.userData.i = bulbs.length;
      town.add(b);
      bulbs.push(b);
    }
  }

  // Benches facing the fountain
  const benchWood = mat('#7a5034', { map: woodTexture('#7a5034') });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = PLAZA.x + Math.cos(a) * 8.5, z = PLAZA.z + Math.sin(a) * 8.5;
    const bench = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.6), benchWood);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.1), benchWood);
    back.position.set(0, 0.85, -0.28);
    back.rotation.x = -0.12;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.5), lampDark);
    legL.position.set(-0.95, 0.24, 0);
    const legR = legL.clone();
    legR.position.x = 0.95;
    bench.add(seat, back, legL, legR);
    bench.position.set(x, 0, z);
    const face = Math.atan2(PLAZA.x - x, PLAZA.z - z);
    bench.rotation.y = face;
    shadowAll(bench);
    town.add(bench);
    colliders.circles.push({ x, z, r: 0.5 });
    interact.push({
      x, z, r: 2, label: () => 'Sit on the bench',
      act: () => hooks.sit({ x: x + Math.sin(face) * 0.05, z: z + Math.cos(face) * 0.05, y: 0.55, face }),
    });
  }

  // ---- Lumen Plaza (the mall) ---------------------------------------------------
  const mall = new THREE.Group();
  const MW = 52, MD = 22, MH = 12, MZ = -37;
  mall.position.set(0, 0, MZ);
  const mallStone = mat('#e3d2b6', { map: stoneTexture('#e3d2b6') });
  mallStone.map.repeat.set(10, 3);
  const body = new THREE.Mesh(new THREE.BoxGeometry(MW, MH, MD), mallStone);
  body.position.y = MH / 2;
  const darkWood = mat('#5a3825', { map: woodTexture('#5a3825', 6, 1) });
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(MW + 1.4, 1.3, MD + 1.4), darkWood);
  fascia.position.y = MH + 0.3;
  const roofTop = new THREE.Mesh(new THREE.BoxGeometry(MW + 0.6, 0.4, MD + 0.6), mat('#6f5a48'));
  roofTop.position.y = MH + 1;
  mall.add(body, fascia, roofTop);
  // glowing upper windows
  const glassMat = new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffb866', emissiveIntensity: 1.4, roughness: 0.3 });
  windowMats.push(glassMat);
  for (let i = 0; i < 8; i++) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.2), glassMat);
    w.position.set(-22.75 + i * 6.5, 8.4, MD / 2 + 0.02);
    mall.add(w);
  }
  for (let i = 0; i <= 4; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, MH, 0.6), darkWood);
    p.position.set(-26 + i * 13, MH / 2, MD / 2 + 0.25);
    mall.add(p);
  }
  const ROOMS = [
    { name: 'Talk rooms', color: '#ffb870', text: 'Drop-in conversations about anything, or a topic like music, languages or games. Rooms for 5 to 30 people, public or invite only.' },
    { name: 'Concert hall', color: '#ff70ae', text: 'Live music, DJ sets, talks and watch parties with a big crowd. This is an energy room: loud, bright and busy.' },
    { name: 'Support circles', color: '#8fd6c8', text: 'Small, calm rooms led by a trained host, for talking about hard things. You sign up first and the host lets you in.' },
    { name: 'Hangouts', color: '#ffd46b', text: 'Private rooms for you and friends you invite: sofas, games and a shared screen to watch together.' },
  ];
  ROOMS.forEach((room, i) => {
    const x = -19.5 + i * 13;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.6), new THREE.MeshStandardMaterial({ color: '#2a1e18', emissive: room.color, emissiveIntensity: 0.7 }));
    door.position.set(x, 2.3, MD / 2 + 0.03);
    windowMats.push(door.material);
    const frame = new THREE.Group();
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 0.5), darkWood);
    fl.position.set(-2.3, 2.5, 0);
    const fr = fl.clone();
    fr.position.x = 2.3;
    const ft = new THREE.Mesh(new THREE.BoxGeometry(5, 0.45, 0.5), darkWood);
    ft.position.set(0, 4.85, 0);
    frame.add(fl, fr, ft);
    frame.position.set(x, 0, MD / 2 + 0.2);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.1), new THREE.MeshBasicMaterial({
      map: textTexture(room.name, { font: '600 86px Georgia, serif', glow: room.color }), transparent: true, depthWrite: false,
    }));
    sign.position.set(x, 5.9, MD / 2 + 0.35);
    mall.add(frame, door, sign);
    interact.push({
      x, z: MZ + MD / 2 + 2.4, r: 3.4, label: () => `Enter ${room.name}`,
      act: () => hooks.card(room.name, room.text, room.color),
    });
  });
  // Rooftop sign
  const bigSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 4), new THREE.MeshBasicMaterial({
    map: textTexture('Lumen Plaza', { w: 1024, h: 170, font: '600 120px Georgia, serif' }), transparent: true, depthWrite: false,
  }));
  bigSign.position.set(0, MH + 3.6, MD / 2 - 2);
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(24.5, 4.2, 0.3), darkWood);
  signBoard.position.set(0, MH + 3.6, MD / 2 - 2.2);
  mall.add(signBoard, bigSign);
  // planters
  for (let i = 0; i < 5; i++) {
    const x = -26 + i * 13;
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 1.6), darkWood);
    box.position.set(x, 0.4, MD / 2 + 2);
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), new THREE.MeshStandardMaterial({ color: '#4f7f3a', flatShading: true }));
    bush.position.set(x, 1.2, MD / 2 + 2);
    bush.scale.set(1.3, 0.9, 0.9);
    mall.add(box, bush);
    colliders.circles.push({ x, z: MZ + MD / 2 + 2, r: 1.2 });
  }
  shadowAll(mall);
  town.add(mall);
  colliders.boxes.push({ minX: -MW / 2 - 0.4, maxX: MW / 2 + 0.4, minZ: MZ - MD / 2, maxZ: MZ + MD / 2 + 0.6 });

  // Energy-mode light beams above the mall
  const beams = [];
  ['#ff5fa2', '#5fd0ff', '#ffd25f', '#9b7bff'].forEach((colr, i) => {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 3.4, 60, 16, 1, true).translate(0, 30, 0),
      new THREE.MeshBasicMaterial({ color: colr, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.set(-18 + i * 12, MH + 1, MZ);
    town.add(beam);
    beams.push(beam);
    energyOnly.push(beam);
  });

  // ---- Cozy wooden houses -------------------------------------------------------
  const roofGeo = (w, d, h) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 - 0.6, 0); s.lineTo(w / 2 + 0.6, 0); s.lineTo(0, h); s.lineTo(-w / 2 - 0.6, 0);
    return new THREE.ExtrudeGeometry(s, { depth: d + 1.2, bevelEnabled: false }).translate(0, 0, -(d + 1.2) / 2);
  };
  const windowMat = new THREE.MeshStandardMaterial({ color: '#ffe0a6', emissive: '#ffa850', emissiveIntensity: 1.6, side: THREE.DoubleSide });
  windowMats.push(windowMat);
  const frameMat = mat('#3d2619');
  const addWindow = (parent, x, y, z, ry = 0) => {
    const g = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.1), windowMat);
    const f1 = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 0.1), frameMat);
    f1.position.y = -0.6;
    const f2 = f1.clone(); f2.position.y = 0.6;
    const f3 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.08), frameMat);
    const f4 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.06), frameMat);
    g.add(pane, f1, f2, f3, f4);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
  };
  const wallTones = ['#8a5a3b', '#7b4e33', '#946342', '#6e4630', '#a06c45', '#85573a'];
  const roofTones = ['#5a3328', '#4b3a30', '#6a3a2b', '#3f3530', '#5e4636', '#4a2e25'];
  const chimneys = [];

  const solidHouse = (x, z, i) => {
    const w = 8 + (i % 2) * 1.5, d = 6.5, h = 3.6;
    const g = new THREE.Group();
    const wallMat = mat('#ffffff', { map: woodTexture(wallTones[i % 6], 2, 1.2) });
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    walls.position.y = h / 2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.5, d + 0.3), stone);
    base.position.y = 0.25;
    const roof = new THREE.Mesh(roofGeo(w, d, 2.8), mat(roofTones[i % 6], { flatShading: true }));
    roof.position.y = h;
    roof.material.side = THREE.DoubleSide;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.12), mat('#4a2d1d'));
    door.position.set(0, 1.1, d / 2 + 0.04);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06), mat('#d8b55a', { metalness: 0.8, roughness: 0.3 }));
    knob.position.set(0.4, 1.1, d / 2 + 0.12);
    const porch = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lanternMat);
    porch.position.set(0.95, 2.4, d / 2 + 0.15);
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.6, 0.8), stone);
    chim.position.set(w / 4, h + 1.8, -d / 6);
    g.add(walls, base, roof, door, knob, porch, chim);
    addWindow(g, -w / 4 - 0.6, 1.9, d / 2 + 0.02);
    addWindow(g, w / 4 + 0.4, 1.9, d / 2 + 0.02);
    addWindow(g, w / 2 + 0.02, 1.9, 0, Math.PI / 2);
    addWindow(g, -w / 2 - 0.02, 1.9, 0, -Math.PI / 2);
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(PLAZA.x - x, PLAZA.z - z);
    shadowAll(g);
    town.add(g);
    g.updateMatrixWorld(true);
    chimneys.push(chim.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.4, 0)));
    colliders.circles.push({ x, z, r: Math.max(w, d) / 2 + 0.2 });
    // A little garden fence + flowers in front
    return g;
  };
  [30, 58, 122, 150, 205, 350].forEach((deg, i) => {
    const a = (deg * Math.PI) / 180;
    solidHouse(PLAZA.x + Math.cos(a) * 38, PLAZA.z + Math.sin(a) * 38, i);
  });

  // ---- Your home (walk in) -----------------------------------------------------
  const HX = 0, HZ = 34, HW = 12, HD = 9, HH = 3.4, T = 0.3;
  const home = new THREE.Group();
  home.position.set(HX, 0, HZ);
  const homeWall = mat('#ffffff', { map: woodTexture('#8f5d3c', 3, 1.2) });
  const wall = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), homeWall);
    m.position.set(x, y, z);
    home.add(m);
    colliders.boxes.push({ minX: HX + x - w / 2, maxX: HX + x + w / 2, minZ: HZ + z - d / 2, maxZ: HZ + z + d / 2 });
    return m;
  };
  wall(HW, HH, T, 0, HH / 2, HD / 2 - T / 2);                       // back
  wall(T, HH, HD, -HW / 2 + T / 2, HH / 2, 0);                        // left
  wall(T, HH, HD, HW / 2 - T / 2, HH / 2, 0);                         // right
  wall(HW / 2 - 1.1, HH, T, -(HW / 2 + 1.1) / 2, HH / 2, -HD / 2 + T / 2); // front left
  wall(HW / 2 - 1.1, HH, T, (HW / 2 + 1.1) / 2, HH / 2, -HD / 2 + T / 2);  // front right
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.2, HH - 2.4, T), homeWall);
  lintel.position.set(0, 2.4 + (HH - 2.4) / 2, -HD / 2 + T / 2);
  home.add(lintel);
  const homeBase = new THREE.Mesh(new THREE.BoxGeometry(HW + 0.3, 0.2, HD + 0.3), stone);
  homeBase.position.y = 0.1;
  home.add(homeBase);
  const floorTex = woodTexture('#b58357', 3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HW - 0.6, HD - 0.6).rotateX(-Math.PI / 2), mat('#ffffff', { map: floorTex, roughness: 0.7 }));
  floor.position.y = 0.21;
  home.add(floor);
  const homeRoof = new THREE.Group();
  const hr = new THREE.Mesh(roofGeo(HW, HD, 3.2), mat('#5b3427', { flatShading: true, side: THREE.DoubleSide }));
  const homeChim = new THREE.Mesh(new THREE.BoxGeometry(1, 2.6, 1), stone);
  homeChim.position.set(0, 1.8, HD / 2 - 0.9);
  homeRoof.add(hr, homeChim);
  homeRoof.position.y = HH;
  home.add(homeRoof);
  addWindow(home, -HW / 2 - 0.02, 1.9, -1.5, -Math.PI / 2);
  addWindow(home, -HW / 2 - 0.02, 1.9, 1.8, -Math.PI / 2);
  addWindow(home, HW / 2 + 0.02, 1.9, -1.5, Math.PI / 2);
  addWindow(home, HW / 2 + 0.02, 1.9, 1.8, Math.PI / 2);
  addWindow(home, -3.4, 1.9, -HD / 2 - 0.02, Math.PI);
  addWindow(home, 3.4, 1.9, -HD / 2 - 0.02, Math.PI);
  const homeSign = labelSprite('Your home', 1.3);
  homeSign.position.set(0, HH + 0.5, -HD / 2 - 0.4);
  home.add(homeSign);

  // Inside: fireplace, rug, sofa, armchair, bookshelf, lamp, plant
  const fpz = HD / 2 - T - 0.45;
  const fire = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.3, 0.9), stone);
  fire.position.set(0, 1.15 + 0.2, fpz);
  const fireHole = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1, 0.3), mat('#1b1210'));
  fireHole.position.set(0, 0.75, fpz - 0.32);
  const mantel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 1.1), darkWood);
  mantel.position.set(0, 2.45, fpz - 0.05);
  home.add(fire, fireHole, mantel);
  for (let i = 0; i < 3; i++) {
    const cand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.25 + i * 0.08, 8), mat('#f4ead6'));
    cand.position.set(-1 + i * 0.25, 2.6 + i * 0.04, fpz - 0.1);
    home.add(cand);
  }
  colliders.boxes.push({ minX: HX - 1.4, maxX: HX + 1.4, minZ: HZ + fpz - 0.6, maxZ: HZ + HD / 2 });
  const hearth = new Fire(home, new THREE.Vector3(0, 0.3, fpz - 0.62), { scale: 0.7, count: 50, intensity: 9 });
  fx.push(hearth);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2, 40).rotateX(-Math.PI / 2), mat('#a4533a'));
  rug.position.set(0, 0.23, 1.2);
  rug.scale.x = 1.4;
  const rugIn = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.65, 40).rotateX(-Math.PI / 2), mat('#e6c38f'));
  rugIn.position.set(0, 0.235, 1.2);
  rugIn.scale.x = 1.4;
  home.add(rug, rugIn);
  const sofaMat = mat('#7f9473');
  const sofa = new THREE.Group();
  const sb = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 1), sofaMat); sb.position.y = 0.42;
  const sbk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 0.28), sofaMat); sbk.position.set(0, 0.85, -0.42);
  const sa1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.65, 1), sofaMat); sa1.position.set(-1.4, 0.6, 0);
  const sa2 = sa1.clone(); sa2.position.x = 1.4;
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.15), mat('#e8b24a'));
  pillow.position.set(-0.9, 0.85, -0.25); pillow.rotation.z = 0.2;
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 1.02), mat('#c56b4e'));
  blanket.position.set(0.8, 0.67, 0);
  sofa.add(sb, sbk, sa1, sa2, pillow, blanket);
  sofa.position.set(0, 0.2, -1.2);
  home.add(sofa);
  colliders.boxes.push({ minX: HX - 1.55, maxX: HX + 1.55, minZ: HZ - 1.75, maxZ: HZ - 0.7 });
  interact.push({
    x: HX, z: HZ - 0.2, r: 1.6, label: () => 'Sit on the sofa by the fire',
    act: () => hooks.sit({ x: HX, z: HZ - 1.15, y: 0.88, face: 0 }),
  });
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 24), darkWood);
  table.position.set(0, 0.62, 1.1);
  const tLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.4, 8), darkWood);
  tLeg.position.set(0, 0.4, 1.1);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.16, 12), mat('#f0e6d8'));
  mug.position.set(0.2, 0.74, 1.05);
  home.add(table, tLeg, mug);
  const chair = new THREE.Group();
  const cb = new THREE.Mesh(new THREE.BoxGeometry(1, 0.45, 1), mat('#b9744c')); cb.position.y = 0.42;
  const cbk = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 0.25), mat('#b9744c')); cbk.position.set(0, 0.85, -0.4);
  chair.add(cb, cbk);
  chair.position.set(-3.3, 0.2, 1.4);
  chair.rotation.y = 1.1;
  home.add(chair);
  colliders.circles.push({ x: HX - 3.3, z: HZ + 1.4, r: 0.6 });
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.3, 2.2), darkWood);
  shelf.position.set(-HW / 2 + T + 0.25, 1.35, -2.3);
  home.add(shelf);
  const bookColors = ['#a94438', '#2e5e7e', '#d9a441', '#3f7a4d', '#7b4a8c', '#e0d3b8'];
  for (let row = 0; row < 3; row++)
    for (let b = 0; b < 7; b++) {
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45 + (b % 3) * 0.06, 0.18), mat(bookColors[(b + row * 2) % 6]));
      bk.position.set(-HW / 2 + T + 0.5, 0.65 + row * 0.7, -3.1 + b * 0.27);
      home.add(bk);
    }
  colliders.boxes.push({ minX: HX - HW / 2, maxX: HX - HW / 2 + 0.85, minZ: HZ - 3.4, maxZ: HZ - 1.2 });
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.7, 8), lampDark);
  lampPole.position.set(4.3, 1.05, 2.8);
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#f6dcae', emissive: '#ffb45e', emissiveIntensity: 1.4, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 0.45, 16, 1, true), shadeMat);
  shade.position.set(4.3, 2, 2.8);
  const lampLight = new THREE.PointLight(0xffc27a, 6, 9, 1.8);
  lampLight.position.set(4.3, 2.1, 2.8);
  home.add(lampPole, shade, lampLight);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.6, 12), mat('#b5603c'));
  pot.position.set(4.8, 0.5, -3.3);
  const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), new THREE.MeshStandardMaterial({ color: '#4e8a3f', flatShading: true }));
  plant.position.set(4.8, 1.2, -3.3);
  plant.scale.y = 1.3;
  home.add(pot, plant);
  colliders.circles.push({ x: HX + 4.8, z: HZ - 3.3, r: 0.45 });
  interact.push({
    x: HX, z: HZ + fpz - 1.2, r: 1.3, label: () => 'Add a log to the fire',
    act: () => { hearth.intensity = 16; setTimeout(() => (hearth.intensity = 9), 2500); hooks.audio?.pop(); hooks.toast('The fire crackles and glows brighter.'); },
  });
  shadowAll(home);
  town.add(home);
  chimneys.push(new THREE.Vector3(HX, HH + 3.4, HZ + HD / 2 - 0.9));
  const homeBounds = { minX: HX - HW / 2 + T, maxX: HX + HW / 2 - T, minZ: HZ - HD / 2 + T, maxZ: HZ + HD / 2 - T };
  const insideHome = (x, z) => x > homeBounds.minX && x < homeBounds.maxX && z > homeBounds.minZ - 0.15 && z < homeBounds.maxZ;

  chimneys.forEach((p) => fx.push(new Smoke(scene, p, { count: 6, size: 1.1 })));

  // ---- Campfire clearing --------------------------------------------------------
  const cy = height(CAMPFIRE.x, CAMPFIRE.z);
  const camp = new THREE.Group();
  camp.position.set(CAMPFIRE.x, cy, CAMPFIRE.z);
  const stoneM = new THREE.MeshStandardMaterial({ color: '#7d756b', flatShading: true });
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), stoneM);
    s.position.set(Math.cos(a) * 1.05, 0.12, Math.sin(a) * 1.05);
    s.rotation.set(a, a * 2, 0);
    camp.add(s);
  }
  const logM = mat('#5d3b26', { map: woodTexture('#5d3b26') });
  for (let i = 0; i < 3; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.4, 8), logM);
    l.position.y = 0.25;
    l.rotation.set(1.1, (i / 3) * Math.PI * 2, 0);
    camp.add(l);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 2.3, 10), logM);
    seat.rotation.set(0, -a + Math.PI / 2, Math.PI / 2);
    seat.position.set(Math.cos(a) * 3.3, 0.28, Math.sin(a) * 3.3);
    camp.add(seat);
    const sx = CAMPFIRE.x + Math.cos(a) * 3.3, sz = CAMPFIRE.z + Math.sin(a) * 3.3;
    const face = Math.atan2(CAMPFIRE.x - sx, CAMPFIRE.z - sz);
    if (i !== 1) interact.push({
      x: sx, z: sz, r: 1.7, label: () => 'Sit by the campfire',
      act: () => hooks.sit({ x: sx, z: sz, y: cy + 0.62, face }),
    });
    colliders.circles.push({ x: sx, z: sz, r: 0.35 });
  }
  shadowAll(camp);
  scene.add(camp);
  const campFire = new Fire(scene, new THREE.Vector3(CAMPFIRE.x, cy + 0.2, CAMPFIRE.z), { scale: 1.25, count: 90, intensity: 30 });
  campFire.on = false;
  fx.push(campFire);
  const campSmoke = new Smoke(scene, new THREE.Vector3(CAMPFIRE.x, cy + 1.6, CAMPFIRE.z), { count: 8, size: 1.6, color: 0xbdb6ae });
  campSmoke.on = false;
  fx.push(campSmoke);
  colliders.circles.push({ x: CAMPFIRE.x, z: CAMPFIRE.z, r: 1.3 });
  interact.push({
    x: CAMPFIRE.x, z: CAMPFIRE.z, r: 2.8,
    label: () => (campFire.on ? 'Put out the fire' : 'Light the campfire'),
    act: () => {
      campFire.on = campSmoke.on = !campFire.on;
      if (campFire.on) hooks.event?.('campfire');
      hooks.audio?.pop();
      hooks.toast(campFire.on ? 'The campfire is lit. Sit on a log and listen.' : 'You put out the fire.');
    },
  });

  // ---- Blossom Garden (for couples) ---------------------------------------------
  const gy = height(GARDEN.x, GARDEN.z);
  const garden = new THREE.Group();
  garden.position.set(GARDEN.x, gy, GARDEN.z);
  scene.add(garden);
  const toGarden = Math.atan2(PLAZA.x - GARDEN.x, PLAZA.z - GARDEN.z); // garden "front" faces the town
  garden.rotation.y = toGarden;
  const pinkGlow = new THREE.MeshStandardMaterial({ color: '#ffd6e6', emissive: '#ff6fa8', emissiveIntensity: 1.6 });
  lampMats.push(pinkGlow);
  // cherry blossom trees in a ring
  const blossomCols = ['#f7b6cf', '#f29bbd', '#ffd1e0', '#f6a5c4'];
  const bTrunk = mat('#4a2f2a');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.35;
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.45) continue; // keep the entrance open
    const r = 11 + (i % 2) * 1.5, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 2.6, 7).translate(0, 1.3, 0), bTrunk);
    trunk.rotation.z = (R() - 0.5) * 0.25;
    tree.add(trunk);
    for (let k = 0; k < 5; k++) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1 + R() * 0.6, 1),
        new THREE.MeshStandardMaterial({ color: blossomCols[(i + k) % 4], roughness: 0.8, flatShading: true }));
      blob.position.set((R() - 0.5) * 2.4, 3 + R() * 1.4, (R() - 0.5) * 2.4);
      tree.add(blob);
    }
    tree.position.set(x, 0, z);
    tree.scale.setScalar(1 + R() * 0.25);
    garden.add(tree);
  }
  // glowing heart arch at the entrance
  const heart = (s) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -1.0 * s);
    sh.bezierCurveTo(-1.6 * s, 0.0, -1.0 * s, 1.15 * s, 0, 0.55 * s);
    sh.bezierCurveTo(1.0 * s, 1.15 * s, 1.6 * s, 0.0, 0, -1.0 * s);
    return sh;
  };
  const outer = heart(2.4), inner = heart(1.95);
  outer.holes.push(new THREE.Path(inner.getPoints(40)));
  const arch = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.35, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }), pinkGlow);
  arch.position.set(0, 2.55, 13.2);
  garden.add(arch);
  const gsign = labelSprite('Blossom Garden', 1.4);
  gsign.position.set(0, 5.8, 13.4);
  garden.add(gsign);
  // pink lanterns on low posts
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * 6.5, z = Math.sin(a) * 6.5;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.4, 6).translate(0, 0.7, 0), lampDark);
    post.position.set(x, 0, z);
    const lan = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), pinkGlow);
    lan.position.set(x, 1.55, z);
    garden.add(post, lan);
  }
  const gLight = new THREE.PointLight(0xff7fb4, 10, 18, 1.6);
  gLight.position.set(0, 3, 0);
  garden.add(gLight);
  lampMats.push({ light: gLight });
  // loveseat under a little canopy, facing the arch
  const seatMat = mat('#f4f0ea');
  const cushion = mat('#e98aa9');
  const love = new THREE.Group();
  const lb = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 0.8), cushion); lb.position.y = 0.45;
  const lbk = new THREE.Mesh(new THREE.BoxGeometry(2, 0.7, 0.15), seatMat); lbk.position.set(0, 0.9, -0.38);
  const lh = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 20), pinkGlow); lh.position.set(0, 1.12, -0.3);
  const legs = [-0.9, 0.9].map((x) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.7), seatMat); l.position.set(x, 0.22, 0); return l; });
  love.add(lb, lbk, lh, ...legs);
  const canopyPosts = [[-1.4, -0.7], [1.4, -0.7], [-1.4, 0.7], [1.4, 0.7]].map(([x, z]) => {
    const pp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0), seatMat);
    pp.position.set(x, 0, z);
    return pp;
  });
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.1, 0.9, 4, 1, true), new THREE.MeshStandardMaterial({ color: '#ffd9e6', side: THREE.DoubleSide, roughness: 0.9 }));
  canopy.position.y = 3.05; canopy.rotation.y = Math.PI / 4; canopy.scale.z = 0.6;
  love.add(...canopyPosts, canopy);
  love.position.set(0, 0, -2.5);
  garden.add(love);
  // a small heart-shaped flower bed in the middle
  const bed = new THREE.Mesh(new THREE.ShapeGeometry(heart(1.3)).rotateX(-Math.PI / 2), mat('#d94c7f'));
  bed.position.set(0, 0.05, 3.2);
  garden.add(bed);
  shadowAll(garden);
  garden.updateMatrixWorld(true);
  const gw = (x, z) => garden.localToWorld(new THREE.Vector3(x, 0, z));
  const loveW = gw(0, -2.5), archW = gw(0, 13.2);
  colliders.boxes.push({ minX: loveW.x - 1.1, maxX: loveW.x + 1.1, minZ: loveW.z - 1.1, maxZ: loveW.z + 1.1 });
  garden.children.forEach((ch) => {
    if (ch.isGroup && ch !== love && ch.children.length > 3) {
      const w = ch.getWorldPosition(new THREE.Vector3());
      colliders.circles.push({ x: w.x, z: w.z, r: 0.5 });
    }
  });
  const loveSeat = gw(0, -2.25);
  interact.push({
    x: gw(0, -1.1).x, z: gw(0, -1.1).z, r: 1.8, label: () => 'Sit on the loveseat',
    act: () => hooks.sit({ x: loveSeat.x, z: loveSeat.z, y: gy + 0.68, face: toGarden }),
  });
  interact.push({
    x: archW.x, z: archW.z, r: 2.2, label: () => 'Walk under the heart arch',
    act: () => { hooks.hearts(new THREE.Vector3(archW.x, gy + 2.6, archW.z)); hooks.audio?.chime(); hooks.toast('Hearts float up from the arch.'); },
  });
  // falling petals
  const nPet = mobile ? 120 : 260;
  const petPos = new Float32Array(nPet * 3), petV = [];
  for (let i = 0; i < nPet; i++) {
    const a = R() * Math.PI * 2, r = R() * 14;
    petPos[i * 3] = GARDEN.x + Math.cos(a) * r; petPos[i * 3 + 1] = gy + R() * 6; petPos[i * 3 + 2] = GARDEN.z + Math.sin(a) * r;
    petV.push({ p: R() * 6, s: 0.4 + R() * 0.5 });
  }
  const petGeo = new THREE.BufferGeometry();
  petGeo.setAttribute('position', new THREE.BufferAttribute(petPos, 3));
  const petals = new THREE.Points(petGeo, new THREE.PointsMaterial({ color: '#ffc2d8', size: 0.16, transparent: true, opacity: 0.95 }));
  petals.frustumCulled = false;
  scene.add(petals);

  // ---- Clouds -------------------------------------------------------------------
  const cloudTex = cloudTexture();
  const clouds = [];
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    s.position.set((R() - 0.5) * 600, 85 + R() * 45, (R() - 0.5) * 600);
    const w = 70 + R() * 70;
    s.scale.set(w, w * 0.4, 1);
    scene.add(s);
    clouds.push(s);
  }

  // ---- Mode switching -----------------------------------------------------------
  let mode = 'calm';
  function setMode(m) {
    mode = m;
    const p = MODES[m];
    const u = skyMat.uniforms;
    u.top.value.set(p.top);
    u.mid.value.set(p.mid);
    u.bottom.value.set(p.bottom);
    u.sunColor.value.set(p.sunGlow);
    sunDir.set(...p.sunDir).normalize();
    u.sunDir.value.copy(sunDir);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene);
    scene.environment = envRT.texture;
    scene.environmentIntensity = m === 'calm' ? 0.7 : 0.9;
    sun.color.set(p.sun);
    sun.intensity = p.sunI;
    hemi.color.set(p.hemiSky);
    hemi.groundColor.set(p.hemiGround);
    hemi.intensity = p.hemiI;
    scene.fog.color.set(p.fog);
    scene.fog.near = p.fogNear;
    scene.fog.far = p.fogFar;
    renderer.toneMappingExposure = p.exposure;
    windowMats.forEach((w) => (w.emissiveIntensity = p.windows));
    lampMats.forEach((l) => {
      if (l.light) l.light.intensity = m === 'calm' ? 12 : 0;
      else l.emissiveIntensity = m === 'calm' ? 2.4 : 0.6;
    });
    energyOnly.forEach((o) => (o.visible = m === 'energy'));
    clouds.forEach((s) => s.material.color.set(p.cloud));
  }

  const bulbColors = ['#ff5fa2', '#5fd0ff', '#ffd25f', '#9b7bff', '#5fffb0'].map((h) => new THREE.Color(h));
  const warm = new THREE.Color('#ffcf8a');

  function update(t, dt, playerPos) {
    // sun + shadow camera follow the player
    sun.position.copy(playerPos).addScaledVector(sunDir, 160);
    sun.target.position.copy(playerPos);
    // water waves
    const wp = wg.attributes.position;
    for (let i = 0; i < wp.count; i++) {
      const x = wBase[i * 3], z = wBase[i * 3 + 2];
      wp.setY(i, 0.055 * Math.sin(x * 0.55 + t * 1.3) + 0.045 * Math.cos(z * 0.7 + t * 1.05) + 0.02 * Math.sin((x + z) * 1.7 + t * 2.3));
    }
    wp.needsUpdate = true;
    wg.computeVertexNormals();
    // fountain spray
    for (let i = 0; i < sprayN; i++) {
      const k = i * 3;
      if (sp[k + 1] < 0.55) {
        const a = Math.random() * Math.PI * 2;
        sp[k] = 0; sp[k + 1] = 2.3; sp[k + 2] = 0;
        sv[k] = Math.cos(a) * (0.6 + Math.random() * 0.6); sv[k + 1] = 1.6 + Math.random() * 1.2; sv[k + 2] = Math.sin(a) * (0.6 + Math.random() * 0.6);
      }
      sv[k + 1] -= 9.8 * dt;
      sp[k] += sv[k] * dt; sp[k + 1] += sv[k + 1] * dt; sp[k + 2] += sv[k + 2] * dt;
    }
    spray.geometry.attributes.position.needsUpdate = true;
    fx.forEach((f) => f.update(dt, t));
    clouds.forEach((s, i) => { s.position.x += dt * (1.2 + (i % 3) * 0.4); if (s.position.x > 320) s.position.x = -320; });
    // string lights
    bulbs.forEach((b, i) => {
      if (mode === 'energy') {
        b.material.emissive.copy(bulbColors[(i + Math.floor(t * 4)) % bulbColors.length]);
        b.material.emissiveIntensity = 2.5;
      } else {
        b.material.emissive.copy(warm);
        b.material.emissiveIntensity = 1.8 + 0.4 * Math.sin(t * 1.5 + i);
      }
    });
    if (mode === 'energy') beams.forEach((b, i) => { b.rotation.z = Math.sin(t * 0.8 + i * 1.7) * 0.45; b.rotation.x = Math.cos(t * 0.6 + i) * 0.3; });
    homeRoof.visible = !insideHome(playerPos.x, playerPos.z);
    // petals drift down and loop
    for (let i = 0; i < nPet; i++) {
      const v = petV[i];
      petPos[i * 3 + 1] -= v.s * dt;
      petPos[i * 3] += Math.sin(t * 0.8 + v.p) * dt * 0.4;
      petPos[i * 3 + 2] += Math.cos(t * 0.6 + v.p) * dt * 0.3 + dt * 0.15;
      if (petPos[i * 3 + 1] < gy) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 13;
        petPos[i * 3] = GARDEN.x + Math.cos(a) * r; petPos[i * 3 + 1] = gy + 5 + Math.random() * 2; petPos[i * 3 + 2] = GARDEN.z + Math.sin(a) * r;
      }
    }
    petGeo.attributes.position.needsUpdate = true;
    pinkGlow.emissiveIntensity = (mode === 'calm' ? 1.6 : 0.9) + Math.sin(t * 1.4) * 0.25;
  }

  return {
    colliders, interact, trees, update, setMode, insideHome,
    ground: [terrain, plaza, walk, floor, water],
    campfire: { pos: new THREE.Vector3(CAMPFIRE.x, cy, CAMPFIRE.z), isLit: () => campFire.on, light: () => { if (!campFire.on) { campFire.on = campSmoke.on = true; hooks.event?.('campfire'); } } },
    hearthPos: new THREE.Vector3(HX, 0.5, HZ + fpz),
  };
}
