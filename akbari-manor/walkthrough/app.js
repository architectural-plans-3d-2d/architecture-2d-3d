import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = id => document.getElementById(id);
const MODEL = JSON.parse($('model').textContent);
const DATA = JSON.parse($('rooms').textContent);
const ROOMS = DATA.rooms;
const OX = 65, OY = 25;
const LV = { b: 0, g: 1, f: 2, r: 3 };
const LVNAME = { b: 'Basement', g: 'Ground floor', f: 'First floor', r: 'Roof / mumty' };
const KIND = {
  feature: 'White frame + slat tiles', strip: 'Plain gypsum + one slat band', plain: 'Plain gypsum',
  kitchen: 'Plain moisture-resistant gypsum', wash: 'PVC / moisture-proof false ceiling', stair: 'Stair well (open)'
};
const ftin = f => { let ft = Math.floor(f + 1e-6), i = Math.round((f - ft) * 12); if (i === 12) { ft++; i = 0; } return `${ft}'-${i}"`; };
const band = z => z < 1.9 ? 0 : z < 10.4 ? 1 : z < 20.4 ? 2 : 3;

// ---------------- renderer / scene ----------------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
const mobile = matchMedia('(pointer:coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
camera.rotation.order = 'YXZ';
const hemi = new THREE.HemisphereLight(0xe3edf6, 0xe6ddcf, 1.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.2); sun.position.set(60, 90, 70); scene.add(sun);

// ---------------- materials ----------------
const woodTex = (() => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#c38c55'; g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 46; i++) { g.strokeStyle = `rgba(${95 + Math.random() * 40},${58 + Math.random() * 22},28,${.12 + Math.random() * .2})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const x = Math.random() * 64; g.moveTo(x, 0); for (let y = 0; y <= 256; y += 16) g.lineTo(x + Math.sin(y / 40 + i) * 2.5, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o });
const MAT = {
  wall_ext: std('#ece5d9'), wall_int: std('#f3efe8'), stairbox: std('#ece5d9'), stairbox_front: std('#ece5d9'), boundary: std('#d8d1c4'),
  retain: std('#b8b1a5'), parapet: std('#e6dfd2'), slab: std('#d9d4cc'), floor_int: std('#ebe5da', { roughness: .3 }),
  floor_out: std('#d9d1c4', { roughness: .6 }), stair_in: std('#e8e2d6', { roughness: .3 }), stair_out: std('#cfc7ba'),
  column: std('#e6e0d5'), pergola: std('#8a6a4a'), lawn: std('#7f9c5c'), pave: std('#c9c1b3'), concrete: std('#bdb7ad'),
  court: std('#c7bfb1'), pool_deck: std('#d5cec1'), pool_shell: std('#3b6d84'), water: std('#64aac9', { transparent: true, opacity: .7, roughness: .1 }),
  pit: std('#55524d'), chimney: std('#ece5d9'), ground: std('#86a062'),
  glass: new THREE.MeshStandardMaterial({ color: '#a9cbe0', transparent: true, opacity: .22, roughness: .05, metalness: .1, depthWrite: false, side: THREE.DoubleSide }),
  marble: std('#e4d8c6', { roughness: .22 }), washfloor: std('#c7cfd2', { roughness: .3 }), washwall: std('#dfe4e6', { roughness: .25 }),
  gyp: std('#fbfaf7', { roughness: .92, side: THREE.DoubleSide }), back: std('#1d1b19', { roughness: .95, side: THREE.DoubleSide }),
  slat: new THREE.MeshStandardMaterial({ map: woodTex, roughness: .6 }), pvc: std('#f1f3f4', { roughness: .45, side: THREE.DoubleSide }),
  trim: std('#ffffff', { roughness: .4, metalness: .1 }), grille: std('#b9bdc0', { roughness: .5 }),
  lens: new THREE.MeshBasicMaterial({ color: '#efece4' }), led: new THREE.MeshBasicMaterial({ color: '#efe7d2' }),
  cone: new THREE.MeshBasicMaterial({ color: '#ffe2a6', transparent: true, opacity: .06, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  fanbody: std('#6b5a4a', { roughness: .5, metalness: .3 }), fanblade: std('#8a6c4e', { roughness: .55 }),
  brass: std('#c9a35a', { roughness: .3, metalness: .8 }), bulb: new THREE.MeshBasicMaterial({ color: '#fff2cc' }),
  crystal: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .05, metalness: .2, transparent: true, opacity: .55 }),
};

// ---------------- geometry buckets ----------------
const buckets = new Map();     // key -> {mat, geos[], band, cls}
function add(geo, mat, z0, cls = 'build') {
  const b = cls === 'ceil' ? 'c' : band(z0);
  const key = mat + '|' + b + '|' + cls;
  if (!buckets.has(key)) buckets.set(key, { mat, geos: [], band: b, cls });
  buckets.get(key).geos.push(geo.index ? geo.toNonIndexed() : geo);
}
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), Yax = new THREE.Vector3(0, 1, 0);
function boxGeo(cx, cy, cz, sx, sz, sy, rot = 0) {   // model coords: centre (x,y,z), size along wall, height, thickness
  const g = new THREE.BoxGeometry(sx, sz, sy);
  tmpQ.setFromAxisAngle(Yax, rot); tmpM.compose(tmpP.set(cx - OX, cz, cy - OY), tmpQ, tmpS.set(1, 1, 1));
  return g.applyMatrix4(tmpM);
}
function shapeOf(pts, flip) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => { const X = x - OX, Y = flip ? (OY - y) : (y - OY); i ? s.lineTo(X, Y) : s.moveTo(X, Y); }); return s; }
function prismGeo(pts, holes, z0, z1) {
  const s = shapeOf(pts, true); (holes || []).forEach(h => s.holes.push(shapeOf(h, true)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(z1 - z0, .01), bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, z0, 0); return g;
}
function flatGeo(pts, holes, z, down) {   // horizontal face; down=true faces downwards (ceilings)
  const s = shapeOf(pts, !down); (holes || []).forEach(h => s.holes.push(shapeOf(h, !down)));
  const g = new THREE.ShapeGeometry(s); g.rotateX(down ? Math.PI / 2 : -Math.PI / 2); g.translate(0, z, 0); return g;
}

// ---------------- walls with openings ----------------
const CUTS = [1.95, 10.45, 20.45, 30.45];
function wallBox(w, s0, s1, z0, z1, mat) {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L;
  if (s0 <= 1e-6) s0 = -w.th / 2; if (s1 >= L - 1e-6) s1 = L + w.th / 2;
  const zs = [z0, ...CUTS.filter(c => c > z0 + .01 && c < z1 - .01), z1];
  for (let i = 0; i < zs.length - 1; i++) {
    const sm = (s0 + s1) / 2, zm = (zs[i] + zs[i + 1]) / 2;
    add(boxGeo(w.a[0] + ux * sm, w.a[1] + uy * sm, zm, s1 - s0, zs[i + 1] - zs[i], w.th, -Math.atan2(uy, ux)), mat, zs[i], mat === 'glass' ? 'glass' : 'wall');
  }
}
for (const w of MODEL.walls) {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); if (L < .05) continue;
  const mat = MAT[w.m] ? w.m : (w.kind === 'int' ? 'wall_int' : 'wall_ext');
  const ops = [...(w.ops || [])].sort((a, b) => a.s - b.s);
  let cur = 0;
  for (const o of ops) {
    if (o.s > cur + .01) wallBox(w, cur, o.s, w.z0, w.z1, mat);
    const oz0 = Math.max(o.z0, w.z0), oz1 = Math.min(o.z1, w.z1);
    if (oz0 > w.z0 + .02) wallBox(w, o.s, o.e, w.z0, oz0, mat);
    if (w.z1 > oz1 + .02) wallBox(w, o.s, o.e, oz1, w.z1, mat);
    if (['win', 'slide', 'vent', 'bay'].includes(o.k)) {
      const L2 = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L2, uy = (w.b[1] - w.a[1]) / L2, sm = (o.s + o.e) / 2;
      add(boxGeo(w.a[0] + ux * sm, w.a[1] + uy * sm, (oz0 + oz1) / 2, o.e - o.s, oz1 - oz0, .05, -Math.atan2(uy, ux)), 'glass', oz0, 'glass');
    }
    cur = Math.max(cur, o.e);
  }
  if (L > cur + .01) wallBox(w, cur, L, w.z0, w.z1, mat);
}
// ---------------- elements ----------------
for (const e of MODEL.elems) {
  const mat = MAT[e.m] ? e.m : 'slab';
  const walk = ['floor_int', 'floor_out', 'slab', 'stair_in', 'stair_out', 'court', 'pave', 'concrete', 'lawn', 'pool_deck', 'pit'].includes(e.m);
  const cls = walk ? 'walk' : (['column', 'parapet', 'chimney'].includes(e.m) ? 'wall' : 'build');
  if (e.t === 'box') add(boxGeo((e.x0 + e.x1) / 2, (e.y0 + e.y1) / 2, (e.z0 + e.z1) / 2, e.x1 - e.x0, e.z1 - e.z0, e.y1 - e.y0), mat, e.z0, cls);
  else if (e.t === 'prism' && e.pts.length > 2) add(prismGeo(e.pts, e.holes, e.z0, e.z1), mat, e.z0, cls);
}
add(prismGeo(DATA.extra.gfslab, [], 0, .48), 'slab', 0, 'walk');
// ground around the house, with the sunken basement plot cut out
{
  const outer = [[-140, -120], [260, -120], [260, 200], [-140, 200]];
  const sunk = [[0, 0], [29.83, 0], [29.83, 39.6], [22.7, 48.7], [0, 35.52]];
  add(flatGeo(outer, [sunk.slice().reverse()], -.03, false), 'ground', -.03, 'walk');
  add(flatGeo([[-60, -40], [0, -40], [0, 60], [-60, 60]], [], -7.6, false), 'ground', -7.6, 'walk');
}

// ---------------- rooms: floors, wash tiles, ceilings ----------------
const SL = { slat: 5.25 / 12, back: 3.75 / 12, frame: 10.25 / 12 };
const downlights = [], fixtures = [], ledGeos = [];
const roomByLv = { b: [], g: [], f: [], r: [] };
const slatMats = [];
for (const r of ROOMS) {
  if (r.id === 'R1') r.slab = 30.5;
  roomByLv[r.lv].push(r);
  const S = r.slab, F0 = r.floor;
  const fl = r.kind === 'wash' ? 'washfloor' : 'marble';
  if (r.id !== 'GS' && r.id !== 'FS') add(flatGeo(r.poly, [], F0 + .006, false), fl, F0, 'walk');
  if (r.kind === 'wash') {   // tiled walls to 9'
    const top = Math.min(F0 + 9, S - .5);
    r.poly.forEach((p, i) => { const q = r.poly[(i + 1) % r.poly.length]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < .1) return;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, nx = -uy, ny = ux;  // inward normal guess, corrected below
      const cx = (p[0] + q[0]) / 2, cy = (p[1] + q[1]) / 2; const inside = pip([cx + nx * .3, cy + ny * .3], r.poly) ? 1 : -1;
      add(boxGeo(cx + nx * .02 * inside, cy + ny * .02 * inside, (F0 + top) / 2, L, top - F0, .02, -Math.atan2(uy, ux)), 'washwall', F0, 'build'); });
    r.ceilZ = top;
    add(flatGeo(r.poly, [], top, true), 'pvc', top, 'ceil');
    const xs = r.poly.map(p => p[0]), ys = r.poly.map(p => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let x = x0 + .5; x < x1 - .2; x += .5) add(boxGeo(x, (y0 + y1) / 2, top - .006, .015, .01, y1 - y0), 'grille', top, 'ceil');
    add(boxGeo(r.exh[0], r.exh[1], top - .02, .8, .03, .8), 'grille', top, 'ceil');
    r.dl.forEach(([x, y]) => downlights.push({ x, y, z: top, r }));
    r.lv0 = LV[r.lv]; continue;
  }
  if (r.kind === 'stair') { r.ceilZ = r.slab; continue; }   // open stair well: no ceiling, lit from the mumty
  if (r.kind === 'plain' || r.kind === 'kitchen') {
    const z = r.kind === 'stair' ? S : S - .5; r.ceilZ = z;
    add(flatGeo(r.poly, [], z, true), 'gyp', z, 'ceil');
    r.dl.forEach(([x, y]) => downlights.push({ x, y, z, r }));
    continue;
  }
  // feature / strip
  const fz = S - SL.frame, sz = S - SL.slat, bz = S - SL.back; r.ceilZ = fz;
  add(flatGeo(r.poly, r.field.map(f => f.slice().reverse()), fz, true), 'gyp', fz, 'ceil');
  for (const ring of r.field) {
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      add(boxGeo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (fz + sz) / 2, L, sz - fz, .03, -Math.atan2(uy, ux)), 'gyp', fz, 'ceil');
      // LED strip tucked in the step, just outside the slat field edge
      const nx = -uy, ny = ux, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; const out = pip([mx + nx * .3, my + ny * .3], ring) ? -1 : 1;
      ledGeos.push(boxGeo(mx + nx * .07 * out, my + ny * .07 * out, sz - .07, L, .035, .05, -Math.atan2(uy, ux))); });
  }
  add(flatGeo(r.field[0], [], bz, true), 'back', bz, 'ceil');
  for (let k = 1; k < r.field.length; k++) add(flatGeo(r.field[k], [], bz, true), 'back', bz, 'ceil');
  for (const [px, py] of r.plain) add(boxGeo(px + 1, py + 1, bz - .02, 1.99, .04, 1.99), 'gyp', bz, 'ceil');
  for (const [cx, cy] of r.cells) for (let i = 0; i < 8; i++) {
    const o = (1.5 + 3 * i) / 12;
    slatMats.push(r.dir === 'x' ? [cx + 1, cy + o, sz + .75 / 12, 2, 2 / 12] : [cx + o, cy + 1, sz + .75 / 12, 2 / 12, 2]);
  }
  r.dl.forEach(([x, y]) => downlights.push({ x, y, z: fz, r }));
  r.fix.forEach(f => fixtures.push({ ...f, z: bz - .04, r }));
}
function pip([x, y], poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; }

// merge buckets into meshes
const groups = { wall: [], walk: [], build: [], glass: [], ceil: [] };
const meshes = [];
for (const [, b] of buckets) {
  const g = mergeGeometries(b.geos, false); if (!g) continue;
  const m = new THREE.Mesh(g, MAT[b.mat]); m.userData = { band: b.band, cls: b.cls };
  if (b.cls === 'glass') m.renderOrder = 2;
  scene.add(m); meshes.push(m); groups[b.cls].push(m);
}
// slats (one instanced mesh for the whole house)
{
  const g = new THREE.BoxGeometry(1, 1.5 / 12, 1);
  const inst = new THREE.InstancedMesh(g, MAT.slat, slatMats.length); const m4 = new THREE.Matrix4();
  slatMats.forEach(([x, y, z, sx, sy], i) => { m4.compose(tmpP.set(x - OX, z, y - OY), new THREE.Quaternion(), tmpS.set(sx, 1, sy)); inst.setMatrixAt(i, m4); });
  inst.userData = { band: 'c', cls: 'ceil' }; scene.add(inst); meshes.push(inst); groups.ceil.push(inst);
}
// LED strips
const ledMesh = new THREE.Mesh(mergeGeometries(ledGeos.map(g => g.toNonIndexed())), MAT.led); ledMesh.userData = { band: 'c', cls: 'ceil' }; scene.add(ledMesh); meshes.push(ledMesh); groups.ceil.push(ledMesh);
// downlights: trim ring + lens + light cone
const trimI = new THREE.InstancedMesh(new THREE.CylinderGeometry(.3, .3, .04, 28), MAT.trim, downlights.length);
const lensI = new THREE.InstancedMesh(new THREE.CylinderGeometry(.21, .21, .045, 28), MAT.lens, downlights.length);
const coneI = new THREE.InstancedMesh(new THREE.CylinderGeometry(.22, 2.1, 3.4, 24, 1, true), MAT.cone, downlights.length);
downlights.forEach((d, i) => {
  const m4 = new THREE.Matrix4();
  m4.makeTranslation(d.x - OX, d.z - .01, d.y - OY); trimI.setMatrixAt(i, m4);
  m4.makeTranslation(d.x - OX, d.z - .02, d.y - OY); lensI.setMatrixAt(i, m4);
  m4.makeTranslation(d.x - OX, d.z - 1.72, d.y - OY); coneI.setMatrixAt(i, m4);
});
for (const m of [trimI, lensI, coneI]) { m.userData = { band: 'c', cls: 'ceil' }; scene.add(m); meshes.push(m); groups.ceil.push(m); }
coneI.visible = false;
// fans and chandeliers
const fanRotors = [];
for (const f of fixtures) {
  const g = new THREE.Group(); g.position.set(f.x - OX, f.z, f.y - OY);
  if (f.t === 'fan') {
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(.28, .32, .2, 24), MAT.fanbody); canopy.position.y = -.1; g.add(canopy);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 1.0, 10), MAT.fanbody); rod.position.y = -.7; g.add(rod);
    const rotor = new THREE.Group(); rotor.position.y = -1.3; g.add(rotor);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(.42, .36, .32, 28), MAT.fanbody); rotor.add(motor);
    for (let i = 0; i < 3; i++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(2.05, .03, .44), MAT.fanblade); bl.position.x = 1.25; const arm = new THREE.Group(); arm.rotation.y = i * Math.PI * 2 / 3; bl.rotation.x = .12; arm.add(bl); rotor.add(arm); }
    fanRotors.push(rotor);
  } else {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 1.4, 10), MAT.brass); rod.position.y = -.7; g.add(rod);
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, .1, 20), MAT.brass); canopy.position.y = -.05; g.add(canopy);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, .05, 10, 48), MAT.brass); ring.rotation.x = Math.PI / 2; ring.position.y = -1.6; g.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(.6, .04, 10, 40), MAT.brass); ring2.rotation.x = Math.PI / 2; ring2.position.y = -2.1; g.add(ring2);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const b = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), MAT.bulb); b.position.set(Math.cos(a) * 1.0, -1.48, Math.sin(a) * 1.0); g.add(b);
      const c = new THREE.Mesh(new THREE.ConeGeometry(.05, .3, 6), MAT.crystal); c.rotation.x = Math.PI; c.position.set(Math.cos(a) * 1.0, -1.82, Math.sin(a) * 1.0); g.add(c); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const b = new THREE.Mesh(new THREE.SphereGeometry(.08, 12, 8), MAT.bulb); b.position.set(Math.cos(a) * .6, -1.98, Math.sin(a) * .6); g.add(b); }
  }
  g.userData = { band: 'c', cls: 'ceil', lv: f.r.lv }; scene.add(g); meshes.push(g); groups.ceil.push(g);
}
// tag every ceiling object with its level (for the cutaway)
for (const m of groups.ceil) if (!m.userData.lv) m.userData.lv = 'all';

// ---------------- room lights (only the room you are in is lit, to stay smooth on a phone) ----------------
const pool = []; for (let i = 0; i < 10; i++) { const l = new THREE.PointLight(0xffe0b0, 0, 16, 2); scene.add(l); pool.push(l); }
let night = false, fansOn = true, curRoom = null;
function lightRoom(r) {
  pool.forEach(l => l.intensity = 0);
  if (!r) return;
  let i = 0;
  const put = (x, y, z, k) => { if (i >= pool.length) return; const l = pool[i++]; l.position.set(x - OX, z, y - OY); l.intensity = k; };
  const nk = night ? 1 : .22;
  const nd = Math.min(r.dl.length, 6), stepD = r.dl.length / Math.max(nd, 1);
  for (let k = 0; k < nd; k++) { const [x, y] = r.dl[Math.floor(k * stepD)]; put(x, y, (r.ceilZ || r.slab) - .9, (10 * r.dl.length / nd) * nk); }
  if (r.field) for (const ring of r.field) { const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]); put((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, r.ceilZ - .4, 9 * nk); }
  for (const f of r.fix) if (f.t === 'chandelier') put(f.x, f.y, f.z - 1.7, 26 * nk);
}
function setNight(on) {
  night = on;
  scene.background = new THREE.Color(on ? '#0b1016' : '#cddbe6');
  hemi.intensity = on ? .06 : 1.2; sun.intensity = on ? 0 : 2.2;
  renderer.toneMappingExposure = on ? 1.25 : 1.0;
  for (const k in MAT) { const m = MAT[k]; if (m.isMeshStandardMaterial) m.envMapIntensity = on ? .08 : 1; }
  MAT.lens.color.set(on ? '#fff6dc' : '#efece4'); MAT.led.color.set(on ? '#ffd56e' : '#efe7d2'); MAT.bulb.color.set(on ? '#fff3c8' : '#f5efe0');
  coneI.visible = on && mode === 'walk';
  lightRoom(curRoom);
  $('night').setAttribute('aria-pressed', on);
}

// ---------------- modes ----------------
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enableDamping = true; orbit.maxPolarAngle = Math.PI * .49; orbit.minDistance = 15; orbit.maxDistance = 300;
let mode = 'doll', cut = 1;
function applyVisibility() {
  for (const m of meshes) m.visible = true;
  if (mode === 'doll') coneI.visible = false;
}
// dollhouse: a horizontal cut just under the chosen floor's ceiling, everything above it is hidden
const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
const CUTZ = [0.7, 8.7, 19.2, 999];
function setCut(c) {
  cut = c;
  for (const b of document.querySelectorAll('[data-cut]')) b.setAttribute('aria-pressed', Number(b.dataset.cut) === c);
  clipPlane.constant = CUTZ[c];
  const clip = mode === 'doll' && c < 3 ? [clipPlane] : [];
  for (const k in MAT) MAT[k].clippingPlanes = clip;
  renderer.localClippingEnabled = clip.length > 0;
  applyVisibility();
}
function setMode(m) {
  mode = m;
  $('modeDoll').setAttribute('aria-pressed', m === 'doll'); $('modeWalk').setAttribute('aria-pressed', m === 'walk');
  document.body.classList.toggle('walking', m === 'walk');
  orbit.enabled = m === 'doll';
  if (m === 'doll') { const k = camera.aspect < .8 ? 1.9 : 1; camera.up.set(0, 1, 0); camera.position.set(-4 - 18 * k, [-7.5, .5, 11, 6][cut] + 58 * k, -4 + 62 * k); orbit.target.set(-4, [-7.5, .5, 11, 6][cut], -4); orbit.update(); }
  setCut(cut); setNight(night);
}

// ---------------- walking ----------------
const EYE = 5.3;
const me = { p: new THREE.Vector3(), yaw: 0, pitch: .45, vy: 0 };
const ray = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
function groundAt(x, z, fromY) {
  ray.set(tmpP.set(x, fromY, z), down); ray.far = 40;
  const hits = ray.intersectObjects(groups.walk, false);
  return hits.length ? hits[0].point.y : null;
}
function blocked(from, dir, dist) {
  for (const h of [1.0, 4.0]) {
    ray.set(tmpP.set(from.x, from.y + h, from.z), dir); ray.far = dist + .75;
    if (ray.intersectObjects([...groups.wall, ...groups.glass], false).length) return true;
  }
  return false;
}
function enterRoom(r, face) {
  setMode('walk');
  const z = r.id === 'FS' ? 11 : r.floor;
  me.p.set(r.spawn[0] - OX, z, r.spawn[1] - OY);
  const g = groundAt(me.p.x, me.p.z, z + 3); if (g !== null) me.p.y = g;
  // stand a quarter of the way in, clear of the fans, facing the middle of the room
  const dx = r.target[0] - r.spawn[0], dz = r.target[1] - r.spawn[1];
  me.yaw = (Math.abs(dx) + Math.abs(dz) > .2) ? Math.atan2(-dx, -dz) : 0;
  me.pitch = face === 'level' ? 0 : .5;
  updateRoom(true);
}
const keys = {};
addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
const joy = { on: false, id: null, x0: 0, y0: 0, dx: 0, dy: 0 };
const look = { on: false, id: null, x: 0, y: 0, moved: 0 };
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  if (mode !== 'walk') { look.on = true; look.x = e.clientX; look.y = e.clientY; look.moved = 0; return; }
  const rect = cv.getBoundingClientRect();
  if (e.pointerType !== 'mouse' && e.clientX - rect.left < rect.width * .42 && e.clientY - rect.top > rect.height * .45 && !joy.on) {
    joy.on = true; joy.id = e.pointerId; joy.x0 = e.clientX; joy.y0 = e.clientY; joy.dx = joy.dy = 0; showJoy(e.clientX, e.clientY);
  } else if (!look.on) { look.on = true; look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; look.moved = 0; }
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (joy.on && e.pointerId === joy.id) { joy.dx = Math.max(-1, Math.min(1, (e.clientX - joy.x0) / 55)); joy.dy = Math.max(-1, Math.min(1, (e.clientY - joy.y0) / 55)); moveKnob(); return; }
  if (look.on && (mode !== 'walk' || e.pointerId === look.id)) {
    const dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; look.moved += Math.abs(dx) + Math.abs(dy);
    if (mode === 'walk') { me.yaw -= dx * .0045; me.pitch = Math.max(-1.2, Math.min(1.35, me.pitch - dy * .0045)); }
  }
});
const endPtr = e => {
  if (joy.on && e.pointerId === joy.id) { joy.on = false; joy.dx = joy.dy = 0; $('joy').hidden = true; }
  if (look.on && (mode !== 'walk' || e.pointerId === look.id)) {
    if (mode === 'doll' && look.moved < 6) pickRoom(e);
    look.on = false;
  }
};
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
function showJoy(x, y) { const j = $('joy'); j.hidden = false; j.style.left = (x - 55) + 'px'; j.style.top = (y - 55) + 'px'; moveKnob(); }
function moveKnob() { $('knob').style.transform = `translate(${joy.dx * 34}px,${joy.dy * 34}px)`; }
function pickRoom(e) {
  const rect = cv.getBoundingClientRect();
  const v = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(v, camera); ray.far = 2000;
  const hit = ray.intersectObjects(groups.walk.filter(m => m.visible), false)[0]; if (!hit) return;
  const x = hit.point.x + OX, y = hit.point.z + OY, z = hit.point.y;
  const r = ROOMS.find(r => Math.abs(r.floor - z) < 1.5 && pip([x, y], r.poly));
  if (r) enterRoom(r);
}
function walkStep(dt) {
  let f = 0, s = 0;
  if (keys['w'] || keys['arrowup']) f += 1; if (keys['s'] || keys['arrowdown']) f -= 1;
  if (keys['a']) s -= 1; if (keys['d']) s += 1;
  if (keys['arrowleft']) me.yaw += 1.8 * dt; if (keys['arrowright']) me.yaw -= 1.8 * dt;
  if (joy.on) { f -= joy.dy; s += joy.dx; }
  const speed = (keys['shift'] ? 9 : 5) * dt;
  const fw = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)), rt = new THREE.Vector3(Math.cos(me.yaw), 0, -Math.sin(me.yaw));
  const mv = fw.multiplyScalar(f).add(rt.multiplyScalar(s));
  if (mv.lengthSq() > 1e-6) {
    const len = Math.min(mv.length(), 1) * speed; mv.normalize();
    for (const ax of [new THREE.Vector3(mv.x, 0, 0), new THREE.Vector3(0, 0, mv.z)]) {
      const d = ax.length() * len; if (d < 1e-5) continue; ax.normalize();
      if (!blocked(me.p, ax, d)) {
        const nx = me.p.x + ax.x * d, nz = me.p.z + ax.z * d; const g = groundAt(nx, nz, me.p.y + 1.6);
        if (g !== null && g > me.p.y - 3.5) { me.p.x = nx; me.p.z = nz; }
      }
    }
  }
  const g = groundAt(me.p.x, me.p.z, me.p.y + 1.6);
  if (g !== null) { if (g >= me.p.y) { me.p.y += (g - me.p.y) * Math.min(1, dt * 14); me.vy = 0; } else { me.vy -= 32 * dt; me.p.y = Math.max(g, me.p.y + me.vy * dt); } }
  camera.position.set(me.p.x, me.p.y + EYE, me.p.z); camera.rotation.set(me.pitch, me.yaw, 0);
}
let lastRoomId = null;
function updateRoom(force) {
  const x = me.p.x + OX, y = me.p.z + OY, z = me.p.y;
  const r = ROOMS.find(r => z > r.floor - 1.2 && z < r.slab - 1 && pip([x, y], r.poly)) || null;
  if (!force && (r ? r.id : null) === lastRoomId) return;
  lastRoomId = r ? r.id : null; curRoom = r; lightRoom(r); showSpec(r);
}

// ---------------- spec card + room picker ----------------
function showSpec(r) {
  const el = $('spec');
  if (!r) { el.innerHTML = `<p class="rk">${mode === 'walk' ? 'Outside / passage' : 'Tap a room to walk in'}</p>`; return; }
  const rows = [['Ceiling area', `${Math.round(r.area)} sq ft`]];
  if (r.tiles) rows.push(['Slat tiles 2×2 ft', r.tiles], ['White frame', `${Math.round(r.frame)} sq ft`], ['LED strip', `${Math.round(r.ledlen)} rft`]);
  rows.push(['Downlights', r.dl.length]);
  const fans = r.fix.filter(f => f.t === 'fan').length, ch = r.fix.filter(f => f.t === 'chandelier').length;
  if (fans) rows.push(['Ceiling fan', fans]); if (ch) rows.push(['Chandelier', ch]);
  if (r.kind === 'wash') rows.push(['Exhaust grille', 1]);
  const h = (r.ceilZ || r.slab) - r.floor; rows.push(['Height to ceiling', ftin(h)]);
  el.innerHTML = `<p class="rk">${KIND[r.kind]}</p><p class="rn"></p><p class="rl">${LVNAME[r.lv]}</p><dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
  el.querySelector('.rn').textContent = `${r.id}  ${r.name}`;
}
{
  const sel = $('room');
  const grp = {}; for (const r of ROOMS) (grp[r.lv] ||= []).push(r);
  sel.innerHTML = '<option value="">Go to a room…</option>' + ['b', 'g', 'f', 'r'].map(l => `<optgroup label="${LVNAME[l]}">${(grp[l] || []).map(r => `<option value="${r.id}">${r.id} ${r.name.replace(/</g, '&lt;')}</option>`).join('')}</optgroup>`).join('');
  sel.onchange = () => { const r = ROOMS.find(r => r.id === sel.value); if (r) enterRoom(r); sel.value = ''; };
}
$('modeDoll').onclick = () => { setMode('doll'); showSpec(null); };
$('modeWalk').onclick = () => enterRoom(ROOMS.find(r => r.id === (cut === 0 ? 'B5' : cut === 2 ? 'F10' : 'G12')));
for (const b of document.querySelectorAll('[data-cut]')) b.onclick = () => { setCut(Number(b.dataset.cut)); if (mode === 'doll') { orbit.target.y = [-7.5, .5, 11, 6][cut]; } };
$('night').onclick = () => setNight(!night);
if (matchMedia('(max-width:700px)').matches) $('card').classList.add('min');
$('card').onclick = () => $('card').classList.toggle('min');
$('fans').onclick = () => { fansOn = !fansOn; $('fans').setAttribute('aria-pressed', fansOn); };
$('look').onclick = () => { me.pitch = me.pitch > .3 ? 0 : .55; };

// ---------------- loop ----------------
function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(stage); resize();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05);
  if (mode === 'walk') { walkStep(dt); updateRoom(false); } else orbit.update();
  if (fansOn) for (const r of fanRotors) r.rotation.y += dt * 9;
  renderer.render(scene, camera);
});
setMode('doll'); setCut(1); setNight(false); showSpec(null);
$('loading').remove();

// ---------------- save picture ----------------
const msg = t => { const m = $('msg'); m.textContent = t; m.hidden = !t; clearTimeout(msg.t); msg.t = setTimeout(() => m.hidden = true, 2600); };
(window.claude && claude.use ? claude.use('downloads') : Promise.resolve(null)).then(dl => {
  if (!dl) return;
  const b = $('save'); b.hidden = false;
  b.onclick = () => {
    renderer.render(scene, camera);
    cv.toBlob(async blob => {
      const name = curRoom && mode === 'walk' ? `${curRoom.id}-${curRoom.name}` : 'house';
      try { await dl.save({ filename: `Akbari-${name.replace(/[^A-Za-z0-9]+/g, '-')}.png`, data: blob }); msg('Saved'); }
      catch (e) { msg(e && e.code === 'declined' ? 'Not saved' : 'Saving is not available here'); }
    }, 'image/png');
  };
});
window.__h = { ROOMS, enterRoom, setMode, setCut, setNight, me, camera, walkStep, keys, joy };
