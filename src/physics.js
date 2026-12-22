// Falling keys, without a physics library. Every body is a triangle of three points held at fixed distances
// (position-based dynamics), so it can't blow up, and its pose is read straight off the three points.
import { Vector3, Matrix4, Quaternion } from 'three';

export function createWorld({ floor, wall, front, gravity }) {
  let p = [], q = [], v = [], bodies = [], links = [], ropes = [], dots = [], near = [], still = 0;
  const A = new Vector3(), B = new Vector3(), C = new Vector3(), Z = new Vector3();

  // tri: three world points; spots: contact spheres as [w0, w1, w2, radius], weights over the triangle's corners
  function add(tri, vel, spin, spots, owner) {
    const i = p.length / 3, mid = A.copy(tri[0]).add(tri[1]).add(tri[2]).divideScalar(3).clone(), b = { i, owner, hit: 0, touch: 0, speed: 0 };
    for (const t of tri) { const w = B.copy(spin).cross(C.copy(t).sub(mid)).add(vel); p.push(t.x, t.y, t.z); q.push(t.x, t.y, t.z); v.push(w.x, w.y, w.z); }
    for (const [a, c] of [[0, 1], [1, 2], [2, 0]]) links.push([i + a, i + c, tri[a].distanceTo(tri[c])]);
    for (const s of spots) dots.push({ b, w: s, r: s[3], x: 0, y: 0, z: 0 });
    bodies.push(b); still = 0; return b;
  }
  const rope = (a, wa, b, wb, len) => ropes.push([a, wa, b, wb, len]);
  const at = (b, w, k) => p[b.i * 3 + k] * w[0] + p[b.i * 3 + 3 + k] * w[1] + p[b.i * 3 + 6 + k] * w[2];
  const push = (b, w, x, y, z, s) => { for (let j = 0; j < 3; j++) { const i = (b.i + j) * 3, f = w[j] * s; p[i] += x * f; p[i + 1] += y * f; p[i + 2] += z * f; } };
  const mass = w => w[0] * w[0] + w[1] * w[1] + w[2] * w[2];

  function keepApart(a, wa, b, wb, len, atMost) { // hold two spots at a distance: exactly len apart at most, or at least
    const x = at(a, wa, 0) - at(b, wb, 0), y = at(a, wa, 1) - at(b, wb, 1), z = at(a, wa, 2) - at(b, wb, 2), d = Math.hypot(x, y, z) || 1e-6;
    if (atMost ? d <= len : d >= len) return false;
    const s = (len - d) / d / (mass(wa) + mass(wb)); push(a, wa, x, y, z, s); push(b, wb, x, y, z, -s); return true;
  }

  function findNear() { // broad phase once a step: a grid of cells a bit wider than two contacts
    const S = .34, grid = new Map(); near = []; const cell = (x, y, z) => ((x + 2048) * 4096 + y + 2048) * 4096 + z + 2048;
    for (const d of dots) { d.x = at(d.b, d.w, 0); d.y = at(d.b, d.w, 1); d.z = at(d.b, d.w, 2); }
    for (const d of dots) { // each dot looks only at the dots already in the grid, so no pair comes up twice
      const cx = Math.floor(d.x / S), cy = Math.floor(d.y / S), cz = Math.floor(d.z / S);
      for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) { const list = grid.get(cell(x, y, z)); if (list) for (const o of list) if (o.b.owner !== d.b.owner) { const r = d.r + o.r + .1, X = d.x - o.x, Y = d.y - o.y, W = d.z - o.z; if (X * X + Y * Y + W * W < r * r) near.push([d, o]); } }
      const k = cell(cx, cy, cz), own = grid.get(k); own ? own.push(d) : grid.set(k, [d]);
    }
  }

  function step(dt) {
    if (!bodies.length || dt <= 0 || still > 45) return; findNear(); const n = 5, h = dt / n;
    for (const b of bodies) b.was = b.speed;
    for (let s = 0; s < n; s++) {
      for (let i = 0; i < p.length; i += 3) { v[i + 1] += gravity * h; for (let k = 0; k < 3; k++) { q[i + k] = p[i + k]; p[i + k] += v[i + k] * h; } }
      for (const b of bodies) b.touch *= .5;
      for (let it = 0; it < 2; it++) {
        for (const [a, b, len] of links) { const i = a * 3, j = b * 3, x = p[i] - p[j], y = p[i + 1] - p[j + 1], z = p[i + 2] - p[j + 2], d = Math.hypot(x, y, z) || 1e-6, f = (len - d) / d / 2; p[i] += x * f; p[i + 1] += y * f; p[i + 2] += z * f; p[j] -= x * f; p[j + 1] -= y * f; p[j + 2] -= z * f; }
        for (const [a, wa, b, wb, len] of ropes) keepApart(a, wa, b, wb, len, true);
      }
      for (const [a, b] of near) if (keepApart(a.b, a.w, b.b, b.w, a.r + b.r, false)) { a.b.touch = Math.min(1, a.b.touch + .3); b.b.touch = Math.min(1, b.b.touch + .3); }
      for (const d of dots) {
        const y = at(d.b, d.w, 1) - floor - d.r, z = at(d.b, d.w, 2);
        if (y < 0) { push(d.b, d.w, 0, 1, 0, -y / mass(d.w)); d.b.touch = 1; d.b.ground = true; }
        if (z < wall + d.r) push(d.b, d.w, 0, 0, 1, (wall + d.r - z) / mass(d.w)); else if (z > front) push(d.b, d.w, 0, 0, 1, (front - z) / mass(d.w));
      }
      for (const b of bodies) { const slide = b.ground ? Math.exp(-9 * h) : 1, calm = Math.exp(-(.25 + b.touch * 3.2) * h); b.ground = false;
        for (let j = 0; j < 3; j++) { const i = (b.i + j) * 3; for (let k = 0; k < 3; k++) { const old = v[i + k]; let now = (p[i + k] - q[i + k]) / h * calm; if (k !== 1) now *= slide; else if (old < -3 && now > old * .4) now = -old * .24; v[i + k] = Math.max(-40, Math.min(40, now)); } } }
    }
    for (const b of bodies) { const i = b.i * 3; b.speed = Math.hypot(v[i] + v[i + 3] + v[i + 6], v[i + 1] + v[i + 4] + v[i + 7], v[i + 2] + v[i + 5] + v[i + 8]) / 3; b.hit = b.was - b.speed; }
    still = bodies.every(b => b.speed < .06) ? still + 1 : 0; if (still > 45) for (const b of bodies) b.hit = 0; // everything has come to rest
  }

  // corners 0 and 1 give the x axis, corner 2 is "down"
  function pose(b, up, pos, quat, M = new Matrix4()) { // up: distance from the midpoint of corners 0 and 1 to the body's origin
    const i = b.i * 3; A.set(p[i], p[i + 1], p[i + 2]); B.set(p[i + 3], p[i + 4], p[i + 5]); C.set(p[i + 6], p[i + 7], p[i + 8]);
    pos.copy(A).add(B).multiplyScalar(.5); B.sub(A).normalize(); C.subVectors(pos, C); C.addScaledVector(B, -C.dot(B)).normalize(); Z.crossVectors(B, C);
    quat.setFromRotationMatrix(M.makeBasis(B, C, Z)); pos.addScaledVector(C, up);
  }
  return { add, rope, step, pose, asleep: () => !bodies.length || still > 45 };
}
