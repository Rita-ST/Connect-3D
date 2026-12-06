import * as THREE from 'three';
import { buildWorld } from './world.js';
import { buildLife } from './life.js';
import { makeAvatar, animateAvatar } from './avatar.js';
import { Sound } from './audio.js';
import { Hearts, Ripples } from './fx.js';
import { buildActivities, ITEMS } from './activities.js';
import { buildVillagers } from './villagers.js';
import { height, WATER_Y, LAKE, CAMPFIRE, EDGE, labelSprite, clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
const mobile = touch || innerWidth < 700;
if (touch) {
  document.body.classList.add('touch');
  $('keysLine').textContent = 'Left thumb to walk · drag right side to look · tap the prompt to interact';
}

// ---- Renderer, scene, camera ------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.3 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
$('app').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 6000);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const sound = new Sound();
let world, life, hearts, ripples, me, acts, villagers;
const player = {
  pos: new THREE.Vector3(0, 0, 13), vel: new THREE.Vector3(), vy: 0, yaw: Math.PI, speed: 0,
  swimming: false, inside: false, onGround: true, seat: null, headTop: null,
};
const cam = { yaw: 0, pitch: 0.3, dist: 7.5, curPitch: 0.3, curDist: 7.5, target: new THREE.Vector3(0, 1.5, 13) };
let started = false;
let mode = 'calm';

// ---- UI helpers ---------------------------------------------------------------------
function toast(msg) {
  const box = $('toasts');
  const el = document.createElement('div');
  el.className = 'toast glass';
  el.textContent = msg;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), 4800);
}
function showCard(title, text, color) {
  $('cardTitle').textContent = title;
  $('cardText').textContent = text;
  $('card').style.setProperty('--room', color);
  $('card').hidden = false;
  $('cardClose').focus();
}
const closeCard = () => { $('card').hidden = true; };
$('cardClose').addEventListener('click', closeCard);
$('card').addEventListener('click', (e) => { if (e.target.id === 'card') closeCard(); });

let sitToasted = false;
function sit(seat) {
  player.seat = seat;
  player.pos.set(seat.x, seat.y - 0.8, seat.z);
  player.yaw = seat.face;
  player.vel.set(0, 0, 0);
  if (!sitToasted) { toast('Move to stand up.'); sitToasted = true; }
}
function standUp() {
  const s = player.seat;
  player.seat = null;
  player.pos.x += Math.sin(s.face) * 0.9;
  player.pos.z += Math.cos(s.face) * 0.9;
  player.pos.y = s.y - 0.5;
}

function setMode(m) {
  mode = m;
  document.body.dataset.mode = m;
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  world.setMode(m);
  life.setMode(m);
  sound.setMode(m);
}
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('soundBtn').addEventListener('click', () => {
  const muted = sound.toggleMute();
  const b = $('soundBtn');
  b.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  b.setAttribute('aria-pressed', String(!muted));
  b.querySelectorAll('path')[1].style.display = muted ? 'none' : '';
  b.style.opacity = muted ? '0.6' : '1';
});

const PLACES = [
  { name: 'Lumen Plaza', sub: 'Fountain and room entrances', x: 0, z: 10, yaw: Math.PI },
  { name: 'Your home', sub: 'Fireplace, sofa, books', x: 0, z: 33, yaw: Math.PI },
  { name: 'Blossom Garden', sub: 'For couples: pink blossoms, heart arch, loveseat', x: -60, z: -22, yaw: -2.2 },
  { name: 'Campfire', sub: 'Light it and sit on a log', x: CAMPFIRE.x + 5, z: CAMPFIRE.z - 5, yaw: -0.8 },
  { name: 'Lake shore', sub: 'Ducks, swimming, fireflies', x: 58, z: -28, yaw: 2.3 },
  { name: 'Forest trail', sub: 'Deer, rabbits and foxes', x: 30, z: 100, yaw: -1.2 },
];
$('places').innerHTML = PLACES.map((p, i) => `<button data-i="${i}">${p.name}<small>${p.sub}</small></button>`).join('');
$('placesBtn').addEventListener('click', () => {
  const open = $('places').hidden;
  $('places').hidden = !open;
  $('placesBtn').setAttribute('aria-expanded', String(open));
});
$('places').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const p = PLACES[+b.dataset.i];
  player.seat = null;
  player.pos.set(p.x, height(p.x, p.z), p.z);
  player.yaw = p.yaw;
  cam.yaw = p.yaw + Math.PI;
  cam.target.set(p.x, player.pos.y + 1.5, p.z);
  $('places').hidden = true;
  $('placesBtn').setAttribute('aria-expanded', 'false');
});

// ---- Input -------------------------------------------------------------------------
const keys = new Set();
const joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 };
let look = null;
let jumpQueued = false;
addEventListener('keydown', (e) => {
  if (!started) return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === ' ') { jumpQueued = true; e.preventDefault(); }
  if (k === 'e' && $('card').hidden) doAct();
  if (k === 'escape') { closeCard(); closePanel(); $('places').hidden = true; exitPhoto(); }
  if (k.startsWith('arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
const canvas = renderer.domElement;
let tap = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!started) return;
  $('places').hidden = true;
  tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && joy.id === null) {
    joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.y = 0;
    const kb = $('knobBase');
    kb.style.display = 'block';
    kb.style.left = e.clientX - 60 + 'px';
    kb.style.top = e.clientY - 60 + 'px';
  } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === joy.id) {
    const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
    const d = Math.min(50, Math.hypot(dx, dy)) || 1;
    const a = Math.atan2(dy, dx);
    joy.x = (Math.cos(a) * d) / 50;
    joy.y = (Math.sin(a) * d) / 50;
    $('knob').style.transform = `translate(${joy.x * 40}px, ${joy.y * 40}px)`;
  } else if (look && e.pointerId === look.id) {
    cam.yaw -= (e.clientX - look.x) * 0.006;
    cam.pitch = clamp(cam.pitch + (e.clientY - look.y) * 0.004, -0.05, 1.25);
    look.x = e.clientX; look.y = e.clientY;
  }
});
const endPointer = (e) => {
  if (tap && tap.id === e.pointerId && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && performance.now() - tap.t < 450) {
    tapToWalk(e.clientX, e.clientY);
  }
  if (tap && tap.id === e.pointerId) tap = null;
  if (e.pointerId === joy.id) {
    joy.id = null; joy.x = joy.y = 0;
    $('knobBase').style.display = 'none';
    $('knob').style.transform = '';
  }
  if (look && e.pointerId === look.id) look = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => { cam.dist = clamp(cam.dist + e.deltaY * 0.01, 3, 18); e.preventDefault(); }, { passive: false });
$('jumpBtn').addEventListener('click', () => { jumpQueued = true; });

// See-through control bar: hold an arrow to walk, tap Run to toggle running
const held = { left: false, up: false, down: false, right: false };
let runToggle = false;
document.querySelectorAll('#nav [data-dir]').forEach((b) => {
  const set = (on) => { held[b.dataset.dir] = on; b.classList.toggle('held', on); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => b.addEventListener(ev, () => set(false)));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
});
$('runBtn').addEventListener('click', () => {
  runToggle = !runToggle;
  $('runBtn').setAttribute('aria-pressed', String(runToggle));
});
const setNav = (on) => {
  document.body.classList.toggle('nav-off', !on);
  $('navBtn').setAttribute('aria-pressed', String(on));
  try { localStorage.setItem('lumen-nav', on ? '1' : '0'); } catch (e) { /* storage may be blocked */ }
};
$('navBtn').addEventListener('click', () => setNav(document.body.classList.contains('nav-off')));
try { if (localStorage.getItem('lumen-nav') === '0') setNav(false); } catch (e) { /* ignore */ }

// Click or tap the ground to walk there
let walkTarget = null, stuckT = 0;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let marker = null;
function tapToWalk(cx, cy) {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(world.ground, false)[0];
  if (!hit || hit.distance > 160) return;
  stopRelax();
  walkTarget = hit.point.clone();
  stuckT = 0;
  marker.position.set(hit.point.x, hit.point.y + 0.06, hit.point.z);
  marker.visible = true;
  marker.userData.t = 0;
}
$('prompt').addEventListener('click', () => doAct());

// ---- Interactions ---------------------------------------------------------------------
let current = null;
function findInteraction() {
  if (acts.busy()) return acts.findInteraction();
  if (player.seat) return { label: () => 'Stand up', act: standUp };
  let best = null, bd = Infinity;
  for (const it of world.interact) {
    const d = Math.hypot(it.x - player.pos.x, it.z - player.pos.z);
    if (d < it.r && d < bd) { bd = d; best = it; }
  }
  if (!player.swimming || true) {
    const a = life.nearestAnimal(player.pos, 2.8);
    if (a) {
      const d = Math.hypot(a.pos.x - player.pos.x, a.pos.z - player.pos.z);
      if (d < bd) { bd = d; best = { label: () => (a.petName ? `Pet ${a.petName}` : `Pet the ${a.name}`), act: () => life.pet(a) }; }
    }
  }
  const more = acts.findInteraction();
  if (more && (more.d < bd || !best)) best = more;
  return best;
}
function doAct() { if (current) current.act(); }

// ---- Movement + collisions --------------------------------------------------------
function collide(p) {
  const r = 0.4;
  for (const c of world.colliders.circles) {
    const dx = p.x - c.x, dz = p.z - c.z;
    if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
    const rr = c.r + r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x = c.x + (dx / d) * rr;
      p.z = c.z + (dz / d) * rr;
    }
  }
  for (const b of world.colliders.boxes) {
    if (p.x > b.minX - r && p.x < b.maxX + r && p.z > b.minZ - r && p.z < b.maxZ + r) {
      const l = p.x - (b.minX - r), rt = b.maxX + r - p.x, f = p.z - (b.minZ - r), bk = b.maxZ + r - p.z;
      const m = Math.min(l, rt, f, bk);
      if (m === l) p.x = b.minX - r; else if (m === rt) p.x = b.maxX + r; else if (m === f) p.z = b.minZ - r; else p.z = b.maxZ + r;
    }
  }
  const rr = Math.hypot(p.x, p.z);
  if (rr > EDGE) { p.x *= EDGE / rr; p.z *= EDGE / rr; }
}

let rippleT = 0, wasSwimming = false;
function movePlayer(dt) {
  let ix = 0, iz = 0;
  if (keys.has('w') || keys.has('arrowup')) iz += 1;
  if (keys.has('s') || keys.has('arrowdown')) iz -= 1;
  if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1;
  ix += joy.x; iz -= joy.y;
  ix += (held.right ? 1 : 0) - (held.left ? 1 : 0);
  iz += (held.up ? 1 : 0) - (held.down ? 1 : 0);
  const len = Math.hypot(ix, iz);
  if (len > 1) { ix /= len; iz /= len; }
  if (len > 0.05) { walkTarget = null; stopRelax(); }
  const run = keys.has('shift') || runToggle || Math.hypot(joy.x, joy.y) > 0.95;
  // walking to a clicked spot
  let tx = 0, tz = 0;
  if (walkTarget) {
    const dx = walkTarget.x - player.pos.x, dz = walkTarget.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.5) walkTarget = null;
    else {
      tx = dx / d; tz = dz / d;
      if (player.speed < 0.3) stuckT += dt; else stuckT = 0;
      if (stuckT > 0.8) walkTarget = null;
    }
  }

  if (acts.busy()) {
    if (len > 0.2 || walkTarget || jumpQueued) acts.cancel();
    else { jumpQueued = false; player.speed = 0; player.vel.set(0, 0, 0); return 'fish'; }
  }
  if (player.seat) {
    if (len > 0.2 || jumpQueued || walkTarget) standUp();
    else { jumpQueued = false; player.speed = 0; return 'sit'; }
  }
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  const mx = fx * iz + rx * ix + tx, mz = fz * iz + rz * ix + tz;
  const maxSp = player.swimming ? 2.6 : run ? 8 : 4.2;
  const k = Math.min(1, dt * 9);
  player.vel.x += (mx * maxSp - player.vel.x) * k;
  player.vel.z += (mz * maxSp - player.vel.z) * k;
  player.speed = Math.hypot(player.vel.x, player.vel.z);
  const p = player.pos;
  p.x += player.vel.x * dt;
  p.z += player.vel.z * dt;
  collide(p);
  if (Math.hypot(mx, mz) > 0.1) {
    let diff = Math.atan2(mx, mz) - player.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    player.yaw += diff * Math.min(1, dt * 10);
  }

  player.inside = world.insideHome(p.x, p.z);
  const gy = player.inside ? 0.21 : height(p.x, p.z);
  player.swimming = !player.inside && WATER_Y - gy > 1.15;
  if (player.swimming) {
    p.y += (WATER_Y - 0.35 - p.y) * Math.min(1, dt * 6);
    player.vy = 0;
    player.onGround = false;
    if (!wasSwimming) { sound.splash(); ripples.add(p.x, p.z); }
    rippleT -= dt;
    if (rippleT <= 0 && player.speed > 0.5) { ripples.add(p.x, p.z); rippleT = 0.45; }
  } else {
    if (jumpQueued && player.onGround) { player.vy = 6.2; player.onGround = false; }
    player.vy -= 18 * dt;
    p.y += player.vy * dt;
    if (p.y <= gy || (player.onGround && p.y - gy < 0.35)) { p.y = gy; player.vy = 0; player.onGround = true; }
  }
  wasSwimming = player.swimming;
  jumpQueued = false;
  if (player.swimming) return 'swim';
  if (!player.onGround) return 'air';
  return player.speed > 0.4 ? 'walk' : 'idle';
}

function updateCamera(dt, t) {
  if (!started) {
    const a = t * 0.04 + 0.6;
    camera.position.set(Math.sin(a) * 46, 15, -4 + Math.cos(a) * 46);
    camera.lookAt(0, 4, -8);
    return;
  }
  const inside = player.inside;
  if (relax.on && !look) cam.yaw += dt * 0.035;
  const pitchT = inside ? 1.05 : cam.pitch, distT = inside ? 9 : cam.dist;
  cam.curPitch += (pitchT - cam.curPitch) * Math.min(1, dt * 4);
  cam.curDist += (distT - cam.curDist) * Math.min(1, dt * 4);
  const desired = new THREE.Vector3(player.pos.x, player.pos.y + (player.swimming ? 0.5 : player.seat ? 1.1 : 1.5), player.pos.z);
  cam.target.lerp(desired, Math.min(1, dt * 10));
  const cp = Math.cos(cam.curPitch), sp = Math.sin(cam.curPitch);
  camera.position.set(
    cam.target.x + Math.sin(cam.yaw) * cp * cam.curDist,
    cam.target.y + sp * cam.curDist,
    cam.target.z + Math.cos(cam.yaw) * cp * cam.curDist,
  );
  const floor = Math.max(height(camera.position.x, camera.position.z), WATER_Y) + 0.5;
  if (camera.position.y < floor) camera.position.y = floor;
  camera.lookAt(cam.target);
}

// ---- Start ----------------------------------------------------------------------------
function init() {
  hearts = new Hearts(scene);
  ripples = new Ripples(scene, WATER_Y);
  const hooks = {
    toast, card: showCard, sit, audio: sound, hearts: (p) => hearts.burst(p),
    event: (n, a) => acts?.event(n, a), ripple: (x, z) => ripples.add(x, z),
    openDecor: () => openDecor(), onInventory: () => refreshSide(), onTasks: () => refreshSide(),
    snapshot: (eye, face) => {
      const pos = camera.position.clone(), q = camera.quaternion.clone();
      camera.position.set(eye.x, eye.y, eye.z);
      camera.lookAt(eye.x + Math.sin(face) * 20, eye.y - 1.2, eye.z + Math.cos(face) * 20);
      const vis = me.root.visible;
      me.root.visible = false;
      renderer.render(scene, camera);
      const c = document.createElement('canvas');
      c.width = renderer.domElement.width; c.height = renderer.domElement.height;
      c.getContext('2d').drawImage(renderer.domElement, 0, 0);
      me.root.visible = vis;
      camera.position.copy(pos); camera.quaternion.copy(q);
      return c;
    },
    showPainting: (url, onHang) => {
      openPanel('Your painting', `<img class="shot" src="${url}" alt="Your painting"><p class="row"><button id="hangBtn">Hang it in my home</button><a class="save" href="${url}" download="lumen-painting.jpg">Save image</a></p>`);
      $('hangBtn').addEventListener('click', () => { onHang(); closePanel(); });
    },
  };
  world = buildWorld(scene, renderer, { mobile, hooks });
  life = buildLife(scene, world, { mobile, hooks });
  me = makeAvatar({ shirt: '#e07a5f', pants: '#3d405b', hair: '#3b2a20' });
  const tag = labelSprite('You', 0.8);
  tag.position.y = 2.6;
  me.root.add(tag);
  scene.add(me.root);
  player.headTop = me.headTop;
  acts = buildActivities({ scene, world, hooks, player, avatar: me, mobile });
  villagers = buildVillagers(scene, world);
  refreshSide();
  marker = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0.9, depthWrite: false }));
  marker.visible = false;
  scene.add(marker);
  world.setMode('calm');
  life.setMode('calm');
  document.querySelectorAll('.choice').forEach((b) => {
    b.disabled = false;
    b.addEventListener('click', () => begin(b.dataset.mode));
  });
  $('loadNote').textContent = 'Prototype. The people you meet are villagers run by the game, not real players. Your progress is saved in this browser.';
  renderer.setAnimationLoop(loop);
  window.__lumen = { player, cam, setMode: (m) => setMode(m), begin: (m) => begin(m), acts, life, startRelax, openPanel: (k) => (k === 'bag' ? openBag() : k === 'today' ? openToday() : openDecor()) };
}

function begin(m) {
  if (started) return;
  started = true;
  sound.start(m);
  setMode(m);
  $('start').classList.add('gone');
  $('hud').hidden = false;
  setTimeout(() => toast('Welcome to Lumen. Open Today for 3 calm tasks, or press Relax and just watch.'), 600);
}

const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  let state = 'idle';
  if (started) relaxStep(dt);
  if (started && $('card').hidden && $('panel').hidden) state = movePlayer(dt);
  else player.speed = 0;
  if (state === 'fish' && !acts.fishing()) state = 'idle';
  me.root.position.copy(player.pos);
  me.root.rotation.y = player.yaw;
  animateAvatar(me, dt, t, state, player.speed);
  world.update(t, dt, player.pos);
  life.update(t, dt, player);
  villagers.update(t, dt, mode);
  acts.update(t, dt, { seat: player.seat, campfireLit: world.campfire.isLit(), mode });
  hearts.update(dt);
  if (marker.visible) {
    marker.userData.t += dt;
    const pulse = 1 + Math.sin(marker.userData.t * 6) * 0.12;
    marker.scale.setScalar(pulse);
    if (!walkTarget) marker.material.opacity -= dt * 3;
    else marker.material.opacity = 0.9;
    if (marker.material.opacity <= 0) { marker.visible = false; marker.material.opacity = 0.9; }
  }
  ripples.update(dt);
  updateCamera(dt, t);

  if (started) {
    current = findInteraction();
    const pr = $('prompt');
    if (current && $('card').hidden && $('panel').hidden && !document.body.classList.contains('photo-mode')) {
      $('promptText').textContent = current.label();
      pr.classList.toggle('urgent', !!current.urgent);
      pr.hidden = false;
    } else pr.hidden = true;
    const dc = Math.hypot(player.pos.x - CAMPFIRE.x, player.pos.z - CAMPFIRE.z);
    const fire = Math.max(world.campfire.isLit() ? clamp(1 - dc / 14, 0, 1) : 0, player.inside ? 0.6 : 0);
    const dl = Math.hypot(player.pos.x - LAKE.x, player.pos.z - LAKE.z);
    sound.setAmbience(fire, clamp(1 - (dl - LAKE.r * 0.7) / 25, 0, 1));
  }
  renderer.render(scene, camera);
}

// ---- Panels: Today, Bag, Decorate ------------------------------------------------------
function openPanel(title, html) {
  $('panelTitle').textContent = title;
  $('panelBody').innerHTML = html;
  $('panel').hidden = false;
  $('panelClose').focus();
}
function closePanel() { $('panel').hidden = true; }
$('panelClose').addEventListener('click', closePanel);
$('panel').addEventListener('click', (e) => {
  if (e.target.id === 'panel') closePanel();
  const b = e.target.closest('[data-craft]');
  if (b && acts.craft(b.dataset.craft)) openDecor();
});
const dot = (c) => `<span class="dot" style="background:${c}"></span>`;
function openBag() {
  const rows = Object.entries(ITEMS).map(([k, it]) => `<li>${dot(it.color)}<span>${it.name}</span><b>${acts.inv[k]}</b></li>`).join('');
  openPanel('Your bag', `<ul class="bag">${rows}</ul><p class="sub">Pick flowers in meadows, shells on the lake shore and wood in the forest. Fish at the lake and grow food in the garden beside your home. Turn it all into decorations with the chest inside your home.</p>`);
}
function openToday() {
  const s = acts.taskSummary();
  const rows = s.list.map((t) => {
    const done = t.have >= t.n;
    return `<li class="${done ? 'done' : ''}"><span class="check">${done ? '&#10003;' : ''}</span><span>${t.text}</span><b>${Math.min(t.have, t.n)}/${t.n}</b></li>`;
  }).join('');
  openPanel('Today', `<ul class="tasks">${rows}</ul><p class="sub">Stars earned: ${s.stars}. Three new calm tasks every day.</p>`);
}
function openDecor() {
  const rows = acts.recipes().map((r) => {
    const cost = Object.entries(r.cost).map(([k, n]) => `${n} ${n === 1 ? ITEMS[k].one : ITEMS[k].name.toLowerCase()}`).join(' + ');
    const btn = r.done ? '<span class="placed">Placed</span>' : `<button data-craft="${r.id}" ${r.can ? '' : 'disabled'}>Make</button>`;
    return `<li><span><b>${r.name}</b><small>${cost}</small></span>${btn}</li>`;
  }).join('');
  openPanel('Decorate your home', `<ul class="recipes">${rows}</ul><p class="sub">Each decoration appears in your home right away.</p>`);
}
function refreshSide() {
  if (!acts) return;
  const s = acts.taskSummary();
  $('todayCount').textContent = `${s.done}/3`;
}
$('todayBtn').addEventListener('click', openToday);
$('bagBtn').addEventListener('click', openBag);

// ---- Photo mode ------------------------------------------------------------------------
function enterPhoto() { stopRelax(); document.body.classList.add('photo-mode'); }
function exitPhoto() { document.body.classList.remove('photo-mode'); }
$('photoBtn').addEventListener('click', enterPhoto);
$('photoExit').addEventListener('click', exitPhoto);
$('photoTake').addEventListener('click', () => {
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/jpeg', 0.92);
  $('flash').classList.remove('go');
  void $('flash').offsetWidth;
  $('flash').classList.add('go');
  acts.event('photo');
  exitPhoto();
  openPanel('Your photo', `<img class="shot" src="${url}" alt="Photo from Lumen"><p><a class="save" href="${url}" download="lumen-photo.jpg">Save photo</a></p>`);
});

// ---- Relax mode: your character does things on its own -------------------------------
const relax = { on: false, goal: null, phase: 'idle', wait: 0, detour: null, stuck: 0, pullIn: 0, last: '' };
function stopRelax() {
  if (!relax.on) return;
  relax.on = false;
  relax.goal = null;
  walkTarget = null;
  if (acts.busy()) acts.cancel();
  $('relaxBtn').setAttribute('aria-pressed', 'false');
  $('relaxLabel').textContent = 'Relax';
}
function startRelax() {
  if (relax.on) return stopRelax();
  relax.on = true;
  relax.phase = 'pick';
  $('relaxBtn').setAttribute('aria-pressed', 'true');
  $('relaxLabel').textContent = 'Stop';
  toast('Relax mode: your character wanders, sits, fishes and pets animals by itself. Move to take over.');
}
$('relaxBtn').addEventListener('click', startRelax);
function pickGoal() {
  const seats = world.interact.filter((it) => it.r > 0 && /^Sit/.test(it.label()));
  const opts = [];
  seats.forEach((it) => opts.push({ kind: 'sit', x: it.x, z: it.z, it, name: it.label() }));
  opts.push({ kind: 'fish', x: acts.fishSpot.x, z: acts.fishSpot.z, name: 'fish' });
  [[30, 100], [-30, 92], [40, 60], [-48, 62], [60, -10]].forEach(([x, z]) => opts.push({ kind: 'wander', x, z, name: 'wander' + x }));
  const a = life.nearestAnimal(player.pos, 45);
  if (a && a.kind !== 'duck') opts.push({ kind: 'animal', a, x: a.pos.x, z: a.pos.z, name: 'animal' });
  // prefer somewhere not too far, and not the same as last time
  const near = opts.filter((o) => o.name !== relax.last && Math.hypot(o.x - player.pos.x, o.z - player.pos.z) < 110);
  const g = near[Math.floor(Math.random() * near.length)] || opts[0];
  relax.last = g.name;
  relax.goal = g;
  relax.phase = 'go';
  relax.detour = null;
  relax.stuck = 0;
}
function relaxStep(dt) {
  if (!relax.on) return;
  if (relax.phase === 'pick') pickGoal();
  const g = relax.goal;
  if (relax.phase === 'go') {
    if (g.kind === 'animal') { g.x = g.a.pos.x; g.z = g.a.pos.z; }
    const d = Math.hypot(g.x - player.pos.x, g.z - player.pos.z);
    const reach = g.kind === 'sit' ? 1.0 : g.kind === 'animal' ? 2.2 : 1.4;
    if (d < reach) { arrive(g); return; }
    const tgt = relax.detour || g;
    if (relax.detour && Math.hypot(tgt.x - player.pos.x, tgt.z - player.pos.z) < 1) relax.detour = null;
    if (!walkTarget) {
      relax.stuck++;
      if (relax.stuck > 1) {
        const side = Math.random() < 0.5 ? 1 : -1, dx = g.x - player.pos.x, dz = g.z - player.pos.z, dd = Math.hypot(dx, dz) || 1;
        relax.detour = { x: player.pos.x - (dz / dd) * 5 * side - (dx / dd) * 2, z: player.pos.z + (dx / dd) * 5 * side - (dz / dd) * 2 };
      }
      if (relax.stuck > 8) { relax.phase = 'pick'; return; }
    }
    walkTarget = new THREE.Vector3((relax.detour || g).x, 0, (relax.detour || g).z);
    if (player.speed > 1) relax.stuck = Math.max(0, relax.stuck - dt);
  } else if (relax.phase === 'stay') {
    relax.wait -= dt;
    if (acts.biting()) { relax.pullIn -= dt; if (relax.pullIn <= 0) { acts.pull(); relax.pullIn = 0.3 + Math.random() * 0.5; } }
    else relax.pullIn = 0.3 + Math.random() * 0.5;
    if (relax.wait <= 0) {
      if (acts.busy()) acts.cancel();
      if (player.seat) standUp();
      relax.phase = 'pick';
    }
  }
}
function arrive(g) {
  walkTarget = null;
  relax.phase = 'stay';
  if (g.kind === 'sit') {
    if (Math.hypot(g.x - CAMPFIRE.x, g.z - CAMPFIRE.z) < 6) world.campfire.light();
    g.it.act();
    relax.wait = 25 + Math.random() * 20;
  } else if (g.kind === 'fish') {
    if (!acts.tryFish()) {
      // step a little closer to the water and try again
      g.x += (LAKE.x - g.x) * 0.08; g.z += (LAKE.z - g.z) * 0.08;
      relax.phase = 'go';
      return;
    }
    relax.wait = 30 + Math.random() * 20;
  } else if (g.kind === 'animal') {
    life.pet(g.a);
    relax.wait = 6;
  } else relax.wait = 5 + Math.random() * 5;
}

requestAnimationFrame(() => setTimeout(init, 30));
