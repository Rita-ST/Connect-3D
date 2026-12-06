import * as THREE from 'three';

const m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });

// A simple, friendly stylised character. Forward is +z.
export function makeAvatar({ shirt = '#e07a5f', pants = '#3d405b', skin = '#f1c7a1', hair = '#3b2a20', shoes = '#2b2420' } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hips = new THREE.Group();
  hips.position.y = 0.9;
  body.add(hips);

  const legs = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.13, 0, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.55, 4, 8), m(pants));
    leg.position.y = -0.4;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.28), m(shoes));
    shoe.position.set(0, -0.82, 0.05);
    pivot.add(leg, shoe);
    hips.add(pivot);
    return pivot;
  });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.42, 4, 10), m(shirt));
  torso.position.y = 0.42;
  torso.scale.set(1.08, 1, 0.78);
  hips.add(torso);

  const arms = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 0.7, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 4, 8), m(shirt));
    arm.position.y = -0.27;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), m(skin));
    hand.position.y = -0.56;
    pivot.add(arm, hand);
    pivot.rotation.z = side * 0.08;
    hips.add(pivot);
    return pivot;
  });

  const head = new THREE.Group();
  head.position.y = 1.18;
  hips.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.23, 18, 14), m(skin));
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.245, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), m(hair));
  hairCap.position.set(0, 0.03, -0.02);
  hairCap.rotation.x = -0.25;
  const eyeM = m('#2a1f1a');
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eyeM);
    e.position.set(s * 0.08, 0.02, 0.205);
    return e;
  });
  const cheekM = new THREE.MeshStandardMaterial({ color: '#f08a7a', roughness: 1, transparent: true, opacity: 0.55 });
  const cheeks = [-1, 1].map((s) => {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), cheekM);
    c.position.set(s * 0.13, -0.05, 0.18);
    c.scale.z = 0.4;
    return c;
  });
  head.add(skull, hairCap, ...eyes, ...cheeks);
  const headTop = new THREE.Object3D();
  headTop.position.y = 0.25;
  head.add(headTop);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  return { root, body, hips, legs, arms, head, headTop, phase: 0, torso };
}

const ease = (cur, target, k) => cur + (target - cur) * k;

// state: 'idle' | 'walk' | 'swim' | 'sit' | 'air'
export function animateAvatar(a, dt, t, state, speed = 0) {
  const k = Math.min(1, dt * 10);
  let legX = [0, 0], armX = [0, 0], tilt = 0, bob = 0, armZ = 0.08;
  if (state === 'walk') {
    a.phase += dt * (2.2 + speed * 1.15);
    const s = Math.sin(a.phase), amp = Math.min(0.85, 0.35 + speed * 0.08);
    legX = [s * amp, -s * amp];
    armX = [-s * amp * 0.8, s * amp * 0.8];
    bob = Math.abs(Math.cos(a.phase)) * 0.06;
    tilt = Math.min(0.18, speed * 0.02);
  } else if (state === 'swim') {
    a.phase += dt * 3.2;
    tilt = 1.2;
    const s = Math.sin(a.phase);
    armX = [-Math.PI + a.phase % (Math.PI * 2), -a.phase % (Math.PI * 2)];
    legX = [s * 0.35, -s * 0.35];
  } else if (state === 'sit') {
    legX = [-1.45, -1.45];
    armX = [-0.55, -0.55];
    bob = Math.sin(t * 1.6) * 0.01;
  } else if (state === 'air') {
    legX = [-0.5, 0.3];
    armX = [-0.9, -0.9];
    armZ = 0.5;
  } else if (state === 'fish') {
    armX = [-0.35, -0.95 + Math.sin(t * 1.3) * 0.04];
    bob = Math.sin(t * 1.8) * 0.01;
  } else if (state === 'fishsit') {
    legX = [-1.45, -1.45];
    armX = [-0.35, -0.95 + Math.sin(t * 1.3) * 0.04];
  } else if (state === 'work') {
    const s = Math.sin(t * 3);
    tilt = 0.35 + s * 0.08;
    armX = [-0.9 - s * 0.35, -0.9 - s * 0.35];
  } else if (state === 'read') {
    legX = [-1.45, -1.45];
    armX = [-1.1, -1.1];
    armZ = 0.25;
  } else if (state === 'strum') {
    armX = [-1.0, -0.6 + Math.sin(t * 9) * 0.15];
    bob = Math.abs(Math.sin(t * 2.2)) * 0.03;
  } else if (state === 'dance') {
    const s = Math.sin(t * 6);
    armX = [-2.6 + s * 0.4, -2.6 - s * 0.4];
    armZ = 0.4;
    bob = Math.abs(s) * 0.12;
    legX = [s * 0.25, -s * 0.25];
  } else {
    bob = Math.sin(t * 1.8) * 0.012;
    armX = [Math.sin(t * 1.8) * 0.04, -Math.sin(t * 1.8) * 0.04];
  }
  a.legs.forEach((l, i) => (l.rotation.x = state === 'swim' ? legX[i] : ease(l.rotation.x, legX[i], k)));
  a.arms.forEach((p, i) => {
    p.rotation.x = state === 'swim' ? armX[i] : ease(p.rotation.x, armX[i], k);
    p.rotation.z = ease(p.rotation.z, (i ? 1 : -1) * -armZ * -1, k);
  });
  a.body.rotation.x = ease(a.body.rotation.x, tilt, Math.min(1, dt * 6));
  a.body.position.y = ease(a.body.position.y, bob, k);
}
