import * as THREE from 'three';
import { glowTexture } from './util.js';

const GLOW = glowTexture();

// Flickering fire made of glowing particles + a warm light
export class Fire {
  constructor(parent, pos, { scale = 1, count = 70, light = true, intensity = 14 } = {}) {
    this.scale = scale;
    this.on = true;
    this.base = pos.clone();
    this.n = count;
    const g = new THREE.BufferGeometry();
    this.p = new Float32Array(count * 3);
    this.c = new Float32Array(count * 3);
    this.v = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.c, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.55 * scale, map: GLOW, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    this.points.frustumCulled = false;
    parent.add(this.points);
    this.intensity = intensity;
    if (light) {
      this.light = new THREE.PointLight(0xff9a4a, intensity, 14 * scale + 6, 1.6);
      this.light.position.copy(pos).add(new THREE.Vector3(0, 0.6 * scale, 0));
      parent.add(this.light);
    }
    for (let i = 0; i < count; i++) this.life[i] = -Math.random();
  }
  update(dt, t) {
    const s = this.scale;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        if (!this.on) { this.c[k] = this.c[k + 1] = this.c[k + 2] = 0; continue; }
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.32 * s;
        this.p[k] = this.base.x + Math.cos(a) * r;
        this.p[k + 1] = this.base.y + Math.random() * 0.1;
        this.p[k + 2] = this.base.z + Math.sin(a) * r;
        this.v[k] = (Math.random() - 0.5) * 0.25 * s;
        this.v[k + 1] = (0.9 + Math.random() * 1.2) * s;
        this.v[k + 2] = (Math.random() - 0.5) * 0.25 * s;
        this.max[i] = this.life[i] = 0.45 + Math.random() * 0.7;
      }
      const f = this.life[i] / this.max[i]; // 1 → 0
      this.p[k] += (this.v[k] + Math.sin(t * 7 + i) * 0.15 * s) * dt;
      this.p[k + 1] += this.v[k + 1] * dt;
      this.p[k + 2] += this.v[k + 2] * dt;
      // pull flames toward the centre so they form a tongue
      this.p[k] += (this.base.x - this.p[k]) * dt * 1.6;
      this.p[k + 2] += (this.base.z - this.p[k + 2]) * dt * 1.6;
      const b = Math.min(1, f * 1.6);
      this.c[k] = 1.0 * b;
      this.c[k + 1] = (0.25 + 0.6 * f * f) * b;
      this.c[k + 2] = 0.08 * f * b;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    if (this.light) {
      const target = this.on ? this.intensity * (0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3)) : 0;
      this.light.intensity += (target - this.light.intensity) * Math.min(1, dt * 6);
    }
  }
}

// Soft rising smoke puffs (chimneys and campfire)
export class Smoke {
  constructor(parent, pos, { count = 7, color = 0xd8d0c8, size = 1.2, rise = 1.1 } = {}) {
    this.base = pos.clone();
    this.on = true;
    this.size = size;
    this.rise = rise;
    this.puffs = [];
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, opacity: 0, depthWrite: false }));
      s.userData.age = (i / count) * 4;
      parent.add(s);
      this.puffs.push(s);
    }
  }
  update(dt, t) {
    for (const s of this.puffs) {
      s.userData.age += dt;
      if (s.userData.age > 4) s.userData.age = 0;
      const a = s.userData.age;
      s.position.set(this.base.x + Math.sin(a * 0.9 + t * 0.2) * 0.3 * a, this.base.y + a * this.rise, this.base.z + a * 0.25);
      const sc = this.size * (0.6 + a * 0.55);
      s.scale.set(sc, sc, 1);
      s.material.opacity = this.on ? Math.min(1, a * 2) * (1 - a / 4) * 0.35 : Math.max(0, s.material.opacity - dt);
    }
  }
}

// Little hearts that float up when you pet an animal
export class Hearts {
  constructor(scene) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#ff6b8a';
    g.beginPath();
    g.moveTo(32, 54);
    g.bezierCurveTo(4, 34, 10, 8, 32, 20);
    g.bezierCurveTo(54, 8, 60, 34, 32, 54);
    g.fill();
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.scene = scene;
    this.list = [];
  }
  burst(pos, n = 4) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false }));
      s.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.3, (Math.random() - 0.5) * 0.6));
      s.scale.setScalar(0.35);
      s.userData = { age: -i * 0.12, vx: (Math.random() - 0.5) * 0.4 };
      this.scene.add(s);
      this.list.push(s);
    }
  }
  update(dt) {
    this.list = this.list.filter((s) => {
      s.userData.age += dt;
      const a = Math.max(0, s.userData.age);
      s.position.y += dt * 0.9 * (s.userData.age > 0 ? 1 : 0);
      s.position.x += s.userData.vx * dt;
      s.material.opacity = s.userData.age < 0 ? 0 : 1 - a / 1.6;
      if (a > 1.6) { this.scene.remove(s); s.material.dispose(); return false; }
      return true;
    });
  }
}

// Expanding rings on the water when you swim
export class Ripples {
  constructor(scene, y) {
    this.scene = scene;
    this.y = y;
    this.list = [];
    this.geo = new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2);
  }
  add(x, z) {
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
    m.position.set(x, this.y + 0.04, z);
    m.scale.setScalar(0.3);
    m.userData.age = 0;
    this.scene.add(m);
    this.list.push(m);
  }
  update(dt) {
    this.list = this.list.filter((m) => {
      m.userData.age += dt;
      const a = m.userData.age;
      m.scale.setScalar(0.3 + a * 1.6);
      m.material.opacity = 0.45 * (1 - a / 1.5);
      if (a > 1.5) { this.scene.remove(m); m.material.dispose(); return false; }
      return true;
    });
  }
}
