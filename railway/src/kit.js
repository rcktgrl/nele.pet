// Shared parts: photographed materials (CC0, Poly Haven), and a "sprue" that glues many small parts into few big meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const phone = Math.min(innerWidth, innerHeight) < 560 || (navigator.hardwareConcurrency || 8) <= 4;
let seed = 11; export const setSeed = (n) => { seed = n; };
export const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
export const pick = (l) => l[Math.floor(rnd(l.length))];
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x, a = 0, b = 1) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;
// value noise, enough for hills and foam
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function noise(x, y = 0, z = 0) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), L = lerp;
  return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), u), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1; }
export const fbm = (x, y, z = 0, n = 4) => { let s = 0, a = .5; for (let i = 0; i < n; i++) { s += a * noise(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= .5; } return s; };

export const loading = new THREE.LoadingManager(); const TL = new THREE.TextureLoader(loading), cache = {};
export function tex(name, colour = true) { return (cache[name] ??= (() => { const t = TL.load(`assets/railway/tex/${name}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = phone ? 4 : 12; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; })()); }
const rep = (t, k) => { const c = t.clone(); c.repeat.set(k, k); loading.itemStart(t.uuid + k); const wait = () => { if (t.image?.width) { c.source = t.source; c.needsUpdate = true; loading.itemEnd(t.uuid + k); } else setTimeout(wait, 30); }; wait(); return c; };
/** a photographed material; m = how many metres one picture covers */
export const real = (name, m, o = {}) => { const { n = 1, ...p } = o; return new THREE.MeshStandardMaterial({ map: rep(tex(name), 1 / m), normalMap: rep(tex(name + '_n', false), 1 / m), normalScale: new THREE.Vector2(n, n), roughness: .92, ...p }); };
export const cloth = (name, m, color, o = {}) => new THREE.MeshPhysicalMaterial({ color, normalMap: rep(tex(name + '_n', false), 1 / m), normalScale: new THREE.Vector2(1.3, 1.3), roughness: .95, sheen: .7, sheenRoughness: .55, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .5), ...o });
export const plastic = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .48, metalness: 0, ...o });
export const metal = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .34, metalness: .9, ...o });
export const lit = (color, k = 2) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k, roughness: .6 });

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3();
export class Sprue {
  constructor() { this.guests = []; this.parts = new Map(); this.base = new THREE.Matrix4(); }
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) { this.base.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s)); return this; }
  add(mat, geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); M.compose(P.set(...p), Q.setFromEuler(E.set(...r)), SC.set(...s)).premultiply(this.base); g.applyMatrix4(M); if (!this.parts.has(mat)) this.parts.set(mat, []); this.parts.get(mat).push(g); return this; }
  /** a box standing on y, its picture laid out in metres */
  box(mat, w, h, d, x = 0, y = 0, z = 0, r = [0, 0, 0]) { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < 24; i++) { const [a, b] = dims[i >> 2]; u.setXY(i, u.getX(i) * a + x, u.getY(i) * b + y); } return this.add(mat, g, [x, y + h / 2, z], r); }
  round(mat, w, h, d, x = 0, y = 0, z = 0, k = .1, r = [0, 0, 0]) { return this.add(mat, new RoundedBoxGeometry(w, h, d, 3, Math.min(k, w / 2.01, h / 2.01, d / 2.01)), [x, y + h / 2, z], r); }
  cyl(mat, a, b, h, x = 0, y = 0, z = 0, r = [0, 0, 0], n = 16) { return this.add(mat, new THREE.CylinderGeometry(a, b, h, n), [x, r[0] || r[1] || r[2] ? y : y + h / 2, z], r); } // lying down: y is its middle
  ball(mat, R, x = 0, y = 0, z = 0, s = [1, 1, 1], n = 16) { return this.add(mat, new THREE.SphereGeometry(R, n, Math.ceil(n * .7)), [x, y, z], [0, 0, 0], s); }
  build({ cast = true, receive = true } = {}) { const g = new THREE.Group(); for (const [mat, l] of this.parts) { const m = new THREE.Mesh(mergeGeometries(l), mat); m.castShadow = cast && !mat.transparent; m.receiveShadow = receive; g.add(m); } this.parts.clear(); for (const f of this.guests.splice(0)) f(g); return g; }
}
export function sign(text, w, h, { bg = '#4b1f8f', fg = '#ffffff', glow = 0, sub, rim = true, font = '700 100px "Atkinson Hyperlegible"' } = {}) {
  const k = document.createElement('canvas'), s = Math.min(180, 1400 / w); k.width = w * s; k.height = h * s; const c = k.getContext('2d'), W = k.width, H = k.height; c.fillStyle = bg; c.fillRect(0, 0, W, H); if (rim) { c.strokeStyle = fg; c.lineWidth = H * .035; c.strokeRect(H * .07, H * .07, W - H * .14, H * .86); }
  c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; const put = (t, y, z) => { c.save(); c.font = font; const m = c.measureText(t).width, q = Math.min(H * z / 100, W * .84 / m); c.translate(W / 2, y); c.scale(q, q); c.fillText(t, 0, 0); c.restore(); }; if (sub) { put(text, H * .4, .5); put(sub, H * .76, .2); } else put(text, H * .53, .62);
  const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .35, emissive: glow ? '#ffffff' : '#000000', emissiveMap: glow ? t : null, emissiveIntensity: glow }));
}
