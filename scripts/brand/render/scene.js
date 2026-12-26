// The models behind the pictures. Runs in a browser; see draw.mjs.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WebGLPathTracer } from 'three-gpu-pathtracer';

const { sin, cos, PI, abs, min, max, sqrt, exp } = Math;
const BLUE = '#0b4fae', NAVY = '#0a2a5c', RED = '#c9151f', GOLD = '#d9a441', DARK = '#16191e', WHITE = '#f1f3f5';
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const V = (x, y, z = 0) => new T.Vector3(x, y, z);
const mat = (color, roughness = .5, metalness = 0, more = {}) => new T.MeshPhysicalMaterial({ color, roughness, metalness, side: T.DoubleSide, ...more });
const gloss = c => mat(c, .35, 0, { clearcoat: 1, clearcoatRoughness: .08 });
const steel = (r = .28) => mat('#c9ced4', r, 1);
const canvas = (w, h, draw, colour = true) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; if (colour) t.colorSpace = T.SRGBColorSpace; return t; };
/** Woven cloth, as a normal map. */
const weave = (n = 60) => { const t = canvas(64, 64, (g, w) => { const d = g.createImageData(w, w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, a = x / w * 4 * PI, b = y / w * 4 * PI; d.data.set([128 + 46 * cos(a) * abs(sin(b)), 128 + 46 * cos(b) * abs(sin(a)), 235, 255], i); } g.putImageData(d, 0, 0); }, false); t.repeat.set(n, n); return t; };
const cloth = (c, n = 40) => mat(c, .85, 0, { normalMap: weave(n), normalScale: new T.Vector2(.28, .28), sheen: .4, sheenRoughness: .6, sheenColor: new T.Color(c).lerp(new T.Color('#fff'), .3) });

function surf(fn, m, nu = 80, nv = 40) {
  const p = [], uv = [], ix = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...fn(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  return new T.Mesh(g, m);
}
const at = (o, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
const box = (w, h, d, r, m, bend) => { const g = new RoundedBoxGeometry(w, h, d, 14, r); if (bend) { const p = g.attributes.position, v = V(0, 0); for (let i = 0; i < p.count; i++) { bend(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); } return new T.Mesh(g, m); };
const tube = (pts, r, m, closed = false, n = 120) => new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V(...p)), closed), n, r, 14, closed), m);
const lathe = (pts, m, n = 120) => { const g = new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), n); g.computeVertexNormals(); return new T.Mesh(g, m); };
/** Rounds the corners of a lathe outline. */
const round = (pts, r = .04, n = 5) => pts.flatMap((p, i) => { if (!i || i === pts.length - 1) return [p]; const a = pts[i - 1], b = pts[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = min(r, la / 2.2, lb / 2.2), A = [p[0] + (a[0] - p[0]) * k / la, p[1] + (a[1] - p[1]) * k / la], B = [p[0] + (b[0] - p[0]) * k / lb, p[1] + (b[1] - p[1]) * k / lb]; return Array.from({ length: n + 1 }, (_, j) => { const t = j / n; return [0, 1].map(c => (1 - t) ** 2 * A[c] + 2 * t * (1 - t) * p[c] + t * t * B[c]); }); });
const extrude = (shape, depth, bevel, m) => { const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 8, curveSegments: 48 }); g.translate(0, 0, -depth / 2); return new T.Mesh(g, m); };
const poly = pts => { const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); s.closePath(); return s; };
const group = (...o) => { const g = new T.Group(); g.add(...o.flat()); return g; };

/** One loop of a bow: a strip that leaves the knot and comes back to it. */
const loop = (dir, long, high, wide, m, lift = 0) => surf((u, v) => { const x = long * sin(PI * u) ** .9, y = high * sin(2 * PI * u) * .7 + lift * sin(PI * u) + high * .25 * sin(PI * u), w = wide * (.5 + .9 * sin(PI * u) ** .7) * (v - .5); return [dir[0] * x - dir[1] * w, y + .012 * sin(v * 9), dir[1] * x + dir[0] * w]; }, m, 80, 10);
const tail = (dir, long, wide, m) => surf((u, v) => { const x = long * u, w = wide * (.5 + .5 * u) * (v - .5), y = .1 * sin(PI * u) + .02 - (u > .9 ? 0 : 0); return [dir[0] * x - dir[1] * w, y, dir[1] * x + dir[0] * w]; }, m, 40, 8);
function present(paper, ribbon, w = 1.6, h = 1.15, d = 1.6, bow = 1, face = .49) {
  const lid = .36, g = group(at(box(w, h, d, .04, paper), 0, h / 2), at(box(w * 1.07, lid, d * 1.07, .045, paper), 0, h + lid / 2 - .06));
  const top = h + lid - .06, rw = .3 * w / 1.6;
  for (const [a, b] of [[rw, d], [w, rw]]) g.add(at(box(a === rw ? rw : w + .03, h, a === rw ? d + .03 : rw, .008, ribbon), 0, h / 2 + .005), at(box(a === rw ? rw : w * 1.07 + .03, lid + .03, a === rw ? d * 1.07 + .03 : rw, .012, ribbon), 0, h + lid / 2 - .06));
  const k = bow * w / 1.6, bowG = group([[face - .5, .8], [face + .42, .86], [face + PI - .42, .86], [face + PI + .5, .8]].map(([a, l], i) => loop([cos(a), sin(a)], l * k, .62 * k, .34 * k, ribbon, i % 2 ? .2 * k : .08 * k)), [face + 1.05, face + 2.1].map(a => tail([cos(a), sin(a)], .82 * k, .26 * k, ribbon)), at(box(.24 * k, .2 * k, .24 * k, .08 * k, ribbon), 0, .1 * k));
  g.add(at(bowG, 0, top + .01)); return g;
}
const logo = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/** A closed coil: every turn of the strip shows as a line on its side. */
function coil(R, hole, wide, m) {
  const pts = [], n = 260; const jit = Array.from({ length: n + 1 }, () => (rnd() - .5) * .022);
  for (let i = 0; i <= n; i++) { const r = hole + (R - hole) * i / n; pts.push([r, wide / 2 + jit[i]], [r + (R - hole) / n * .82, wide / 2 + jit[i]]); }
  for (let i = 0; i <= 60; i++) pts.push([R + .004 * sin(i * 2.1), wide / 2 - wide * i / 60]);
  for (let i = n; i >= 0; i--) pts.push([hole + (R - hole) * i / n, -wide / 2]);
  pts.push([hole, wide / 2 + jit[0]]);
  const g = lathe(pts, m, 200); g.rotation.x = PI / 2; return group(g);
}
/** A wide sheet of steel in flight, with fine rolling lines along it. */
const sheet = (path, m, lines = 46, deep = .012) => { const tone = Array.from({ length: 400 }, rnd); return surf((u, v) => { const [x, y, z, dy, dz] = path(u, v), k = v * lines, f = (tone[Math.floor(k) % 400] - .5) * deep; return [x, y + f + (dy ?? 0), z + (dz ?? 0)]; }, m, 260, 460); };

const MODELS = {
  gift: () => ({ o: present(gloss(RED), mat(GOLD, .26, .85)), view: [-28, 22] }),
  boxes: () => { const kraft = mat('#c99a55', .6), r = mat(GOLD, .24, .9); const a = present(kraft, r, 1.5, 1.15, 1.5, .8, .34), b = present(kraft, r, 1.15, .85, 1.15, .85, .64), c = present(kraft, r, 1.05, .8, 1.05, .9, -.21); return { o: group(at(a, 0, 0, -.35, 0, .2), at(b, -1.05, 0, .75, 0, .5), at(c, .95, 0, .85, 0, -.35)), view: [-8, 18] }; },
  chocolate: async () => {
    const mark = await logo('/apps/web/public/brand/ars-green-steel-white.svg');
    const map = canvas(1800, 900, (g, w, h) => { const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#0a3f9e'); l.addColorStop(.5, '#0c48b4'); l.addColorStop(1, '#083487'); g.fillStyle = l; g.fillRect(0, 0, w, h); const H = 360, W = H * mark.width / mark.height; g.drawImage(mark, (w - W) / 2, 165, W, H); g.fillStyle = '#fff'; g.font = '150px Script'; g.textAlign = 'center'; g.fillText('Chocolate', w / 2, 705); });
    const foil = mat('#fff', .3, .25, { map, clearcoat: .8, clearcoatRoughness: .15 });
    const side = s => surf((u, v) => { const x = (u - .5) * 3.5, e = min(1, (1.75 - abs(x)) / .42), body = max(0, min(1, (e - .32) / .68)), y0 = (v - .5) * 1.62 * (1 - .04 * body) , saw = abs(x) > 1.7 ? .05 * abs(((v * 16) % 1) - .5) * 2 : 0, dome = (1 - abs(2 * v - 1) ** 5) * body ** .45 * .24; const crimp = body < .02 ? .014 * sin(x * 95) : 0, wr = body * .012 * sin(x * 7 + y0 * 9) * sin(y0 * 5 + 1) + .02 * exp(-(((body - .25) / .2) ** 2)) * sin(v * 48); return [x - Math.sign(x) * saw, y0, s * (dome + wr * (body > 0 ? 1 : 0) + .006) + crimp]; }, foil, 500, 160);
    const back = side(-1); back.material = mat('#0a3f9e', .3, .25);
    return { o: at(group(side(1), back), 0, 0, 0, -.12, .28, .1), view: [0, 6] };
  },
  bag: () => {
    const c = cloth('#c2331f', 26), d = cloth('#1b1e24', 30), z = mat('#101216', .4), pull = steel(.3);
    const taper = v => { if (v.y > 0) v.x *= 1 - .16 * (v.y / 1.1) ** 2; v.z *= 1 - .16 * max(0, v.y); };
    const arc = (w, y0, y1, zz) => Array.from({ length: 13 }, (_, i) => { const a = PI * i / 12; return [-w * cos(a), y0 + (y1 - y0) * sin(a) ** .7, zz - .1 * sin(a) ** 3]; });
    return { o: group(box(1.62, 2.2, .95, .38, c, taper), at(box(1.24, .98, .42, .19, c), 0, -.46, .5), at(box(1.05, .05, .02, .01, z), 0, -.13, .7), tube(arc(.68, -.1, .93, .43), .024, z), tube(arc(.66, -.1, .9, .47), .012, d), at(box(.05, .2, .03, .012, pull), -.42, -.24, .73), at(box(.05, .18, .03, .012, pull), .52, .42, .47, 0, 0, .3), at(box(.3, .82, .62, .13, d), .78, -.55, .02), at(box(.3, .82, .62, .13, d), -.78, -.55, .02),
      tube([[-.24, 1.02, -.12], [-.2, 1.3, -.12], [0, 1.36, -.12], [.2, 1.3, -.12], [.24, 1.02, -.12]], .06, d), [1, -1].map(s => surf((u, v) => { const a = u * PI; return [s * (.42 + .5 * sin(a) + .02 * v), .95 - 1.8 * u, -.42 - .55 * sin(a) * 1.05 + 0 * v + (v - .5) * .06 + s * (v - .5) * 0].map((q, i) => i === 0 ? q + (v - .5) * .26 : q); }, d, 60, 6)), at(box(.34, .13, .02, .01, mat('#23272e', .6)), 0, -.62, .715)), view: [-26, 10] };
  },
  bottle: () => {
    const s = mat('#cdd2d7', .22, 1), b = lathe(round([[0, -1.6], [.52, -1.6], [.52, .45], [.3, .98], [.3, 1.18], [0, 1.18]], .16, 10), s);
    const lid = lathe(round([[0, 1.72], [.33, 1.72], [.35, 1.2], [0, 1.2]], .11, 8), gloss(BLUE)), k = mat(DARK, .55);
    return { o: at(group(b, lathe(round([[.523, -1.36], [.53, -1.36], [.53, -1.34], [.523, -1.34]], .004), steel(.5)), lid, at(new T.Mesh(new T.TorusGeometry(.335, .045, 14, 80), k), 0, 1.16, 0, PI / 2), tube([[.33, 1.16, 0], [.52, 1.12, .02], [.66, .9, .05], [.62, .66, .08], [.5, .72, .08], [.44, .95, .05], [.36, 1.12, 0]], .042, k)), 0, 0, 0, 0, 0, -.2), view: [0, 8] };
  },
  cap: () => {
    const c = cloth(BLUE, 34), line = mat('#f4f6f8', .7), dome = (th, ph, k = 1) => { const f = max(0, cos(ph)); return [k * 1.0 * sin(th) * sin(ph), k * (1.02 + .06 * f) * cos(th) ** .92, k * 1.13 * sin(th) * cos(ph)]; };
    const crown = surf((u, v) => { const ph = u * 2 * PI, th = v * PI / 2, q = ((ph / (PI / 3) + .5) % 1) - .5; return dome(max(th, .001), ph, 1 - .016 * exp(-((q / .025) ** 2)) + .008 * abs(sin(3 * ph)) * sin(th)); }, c, 480, 90);
    const visor = (v, a) => { const r = .84 * cos(a * .82) ** .7 * v, [x, , z] = dome(PI / 2, a); return [x * (1 + .1 * v), .01 - .2 * v - .34 * x * x * v + .05, z + r]; };
    const slab = (m, k, t, off) => surf((u, v) => { const w = 2 * v, e = min(w, 2 - w), p = visor(e * k, (u - .5) * 2.75); p[1] += (w > 1 ? -t : 0) + off + (e > .985 ? -t / 2 * (w > 1 ? -1 : 1) : 0); return p; }, m, 120, 60);
    const holes = [0, 1, 2, 3, 4, 5].map(i => { const [x, y, z] = dome(.62, i * PI / 3 + PI / 6); const h = new T.Mesh(new T.TorusGeometry(.035, .012, 8, 24), mat('#0a3f92', .8)); h.position.set(x, y, z); h.lookAt(x * 3, y * 3, z * 3); return h; });
    return { o: group(crown, slab(c, 1, .05, 0), slab(line, 1.012, .02, -.015), at(new T.Mesh(new T.SphereGeometry(.085, 24, 12), c), 0, 1.04, 0, 0, 0, 0), holes), view: [38, 17] };
  },
  mug: () => {
    const w = gloss('#f0ab14'), b = gloss(WHITE), outer = lathe(round([[0, -1], [.78, -1], [.82, .98], [.79, 1], [.755, .98]], .05, 6), w), inner = lathe(round([[.757, .985], [.72, -.9], [0, -.9]], .1, 6), b);
    return { o: at(group(outer, inner, tube([[.76, .62, 0], [1.05, .72, 0], [1.34, .5, 0], [1.38, .05, 0], [1.2, -.42, 0], [.96, -.58, 0], [.76, -.55, 0]], .1, w)), 0, 0, 0, 0, .45, -.1), view: [4, 20] };
  },
  polo: () => {
    const c = cloth('#0d4aa6', 40), n = cloth('#0a2f70', 40), white = gloss('#eef1f4');
    const slab = (w, h, d, dz, k) => at(box(w, h, d, d / 2.05, c, v => { v.z += .02 * sin(v.x * 4 + k) * cos(v.y * 2.4 + k) + (v.z > 0 ? .06 * (1 - (v.x / w * 2) ** 2) : 0); v.x += .012 * sin(v.y * 6 + k); }), 0, 0, dz);
    const flap = s => { const m = extrude(poly([[0, .06], [s * .62, .3], [s * .74, .02], [s * .34, -.46]]), .03, .035, c); return at(m, 0, 1.0, .33, -.18, s * -.1, 0); };
    return { o: at(group(slab(1.9, 2.25, .24, -.14, 0), slab(1.86, 2.2, .24, .1, 2), at(new T.Mesh(new T.TorusGeometry(.46, .1, 16, 60, PI), n), 0, 1.08, .1, -.35, 0, 0), flap(1), flap(-1), at(box(.2, .95, .04, .018, c), 0, .62, .325, -.02), [.86, .6, .34].map(y => at(new T.Mesh(new T.CylinderGeometry(.042, .042, .022, 28), white), 0, y, .355, PI / 2)), at(box(.42, .035, .02, .009, mat(RED, .7)), .55, -.62, .3), at(box(.42, .035, .02, .009, mat('#f2f4f6', .7)), .55, -.68, .3)), 0, 0, 0, -.55, .3, .12), view: [0, 6] };
  },
  tape: () => {
    const b = gloss('#0c51b8'), k = mat('#22262c', .7), y = gloss('#f3b81a');
    const s = (o, t = 0) => { const p = new T.Shape(); p.moveTo(-1 + o, -.9 + o + t); p.lineTo(.62 - o, -.9 + o + t); p.quadraticCurveTo(1 - o, -.9 + o, 1 - o, -.45); p.lineTo(1 - o, 0); p.absarc(.08, .02, .92 - o, 0, 2.55, false); p.lineTo(-1 + o, .18); p.closePath(); return p; };
    const rub = extrude(s(-.05), .62, .05, k), body = extrude(s(.05), .8, .07, b), disc = r => at(new T.Mesh(new T.CylinderGeometry(r, r, .06, 80), 0), 0, 0);
    const ring = at(new T.Mesh(new T.CylinderGeometry(.62, .62, 1.0, 90), k), .1, .02, 0, PI / 2), face = at(lathe(round([[0, .04], [.5, .04], [.54, 0], [.5, -.04], [0, -.04]], .02), mat('#30353c', .45)), .1, .02, .5, PI / 2);
    const ticks = canvas(1024, 256, (g, w, h) => { g.fillStyle = '#f6c21c'; g.fillRect(0, 0, w, h); g.fillStyle = '#181818'; for (let i = 0; i < 64; i++) g.fillRect(i * 16, 0, 3, i % 5 ? 60 : 120); g.font = 'bold 90px sans-serif'; for (let i = 1; i < 13; i++) g.fillText(i, i * 80 - 25, 215); });
    const strip = surf((u, v) => { const w = (v - .5) * .52; return [-1 - 1.05 * u, -.7 + .5 * w * w - .04 * u, w]; }, mat('#fff', .35, 0, { map: ticks, clearcoat: .6 }), 30, 14);
    return { o: group(rub, body, ring, face, strip, at(box(.03, .34, .5, .012, steel(.3)), -2.06, -.84, 0), at(box(.34, .52, .52, .1, k), -.78, .42, 0, 0, 0, .75), [0, 1, 2, 3].map(i => at(box(.06, .06, .46, .025, mat('#3a4048', .6)), -.98 + i * .1, .4 + i * .1, 0, 0, 0, .75))), view: [-30, 14] };
  },
  toolbox: () => {
    const b = mat('#0d3f8f', .42, 0, { clearcoat: .4, clearcoatRoughness: .3 }), r = gloss(RED), k = mat('#1d2127', .6);
    const handle = tube([[-.62, .78, 0], [-.6, 1.12, 0], [-.42, 1.24, 0], [0, 1.25, 0], [.42, 1.24, 0], [.6, 1.12, 0], [.62, .78, 0]], .085, r);
    return { o: group(at(box(2.5, 1.12, 1.25, .1, b, v => { v.x *= 1 + .04 * v.y; v.z *= 1 + .06 * v.y; }), 0, -.4), at(box(2.68, .16, 1.44, .06, b), 0, .2), at(box(2.62, .42, 1.38, .13, b, v => { if (v.y > 0) { v.x *= .95; v.z *= .9; } }), 0, .47), at(box(1.6, .06, .5, .03, k), 0, .69), [-.62, .62].map(x => at(box(.26, .2, .3, .05, k), x, .76)), handle, at(tube([[-.4, 0, 0], [.4, 0, 0]], .11, k), 0, 1.25), [-.72, .72].flatMap(x => [at(box(.36, .56, .1, .04, r), x, .16, .71), at(box(.2, .16, .06, .025, mat('#a01018', .4)), x, .08, .77)]), [-1.12, -.36, .36, 1.12].map(x => at(box(.07, .98, .06, .025, b), x, -.42, .63)), at(box(.7, .3, .03, .012, steel(.35)), 0, -.38, .655)), view: [-26, 18] };
  },
  umbrella: () => {
    const cols = [cloth('#0d4db0', 30), cloth('#e9eef4', 30)], g = group();
    for (let i = 0; i < 8; i++) g.add(surf((u, v) => { const s = 2 * u - 1, a = (i + u) * PI / 4, th = max(.002, v * 1.12 * (1 - .07 * (1 - s * s) * v)), r = 1.6 * (1 - .05 * (1 - s * s) * sin(th)); return [r * sin(th) * cos(a), 1.25 * r * cos(th) * .8, r * sin(th) * sin(a)]; }, cols[i % 2], 40, 60));
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; g.add(tube([.1, .5, .8, 1.12].map(t => [1.585 * sin(t) * cos(a), 1.25 * 1.585 * cos(t) * .8, 1.585 * sin(t) * sin(a)]), .012, steel(.3))); const [x, y] = [1.6 * sin(1.12), 1.6 * cos(1.12)]; g.add(at(new T.Mesh(new T.SphereGeometry(.03, 12, 8), steel()), x * cos(a), y, x * sin(a))); g.add(tube([[.03 * cos(a), .55, .03 * sin(a)], [.85 * cos(a), 1.2, .85 * sin(a)]], .01, steel(.3))); }
    g.add(tube([[0, 1.9, 0], [0, -1.2, 0]], .035, steel(.2)), at(new T.Mesh(new T.CylinderGeometry(.06, .06, .16, 24), steel()), 0, .55), tube([[0, -1.1, 0], [0, -1.6, 0], [.06, -1.86, 0], [.26, -1.98, 0], [.46, -1.86, 0], [.5, -1.66, 0]], .075, gloss(NAVY)));
    return { o: at(g, 0, 0, 0, .55, 0, -.55), view: [0, -4] };
  },
  podium: () => {
    const m = mat('#aeb9c6', .24, 1), glow = new T.MeshStandardMaterial({ color: '#000', emissive: '#ffd08a', emissiveIntensity: 7 });
    const step = (r, y, h) => [lathe(round([[0, y + h], [r - .04, y + h], [r, y + h - .04], [r, y + .05], [r - .05, y], [0, y]], .025), m, 260), at(new T.Mesh(new T.TorusGeometry(r - .03, .012, 10, 260), glow), 0, y + h - .008, 0, PI / 2)];
    return { o: group(step(2.9, 0, .42), step(2.35, .42, .36)), view: [0, 9], size: [1200, 460], fit: 1.02 };
  },
};

/** Big soft lights around the model, as in a photo studio. */
function studio(blue) {
  const w = 512, h = 256, d = new Float32Array(w * h * 4), soft = (x, a, b, e) => { const s = t => { t = max(0, min(1, t)); return t * t * (3 - 2 * t); }; return s((x - a) / e) * s((b - x) / e); };
  const lamps = blue ? [[.02, .3, .08, .4, 3.2, [.55, .8, 1.3]], [.42, .5, .12, .62, 4.5, [.6, .9, 1.4]], [.62, .92, .04, .3, 3, [.45, .7, 1.2]], [.56, .74, .36, .6, 1.5, [.5, .75, 1.2]], [.12, .24, .5, .56, 2.6, [1.5, .85, .45]]] : [[.02, .22, .06, .4, 4.5, [1, .99, .97]], [.4, .5, .12, .62, 3.6, [.93, .97, 1.06]], [.6, .8, .06, .4, 3.4, [1, 1, 1]], [.87, .93, .15, .62, 3.4, [1, 1, 1]]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = y / h, u = x / w, i = (y * w + x) * 4, base = blue ? [.05 + .1 * (1 - v), .1 + .18 * (1 - v), .24 + .36 * (1 - v)] : Array(3).fill(.1 + .16 * (1 - v)); for (let c = 0; c < 3; c++) d[i + c] = base[c] + lamps.reduce((s, [a, b, p, q, k, t]) => s + k * t[c] * soft(u, a, b, .025) * soft(v, p, q, .03), 0); d[i + 3] = 1; }
  // Rows run from the bottom.
  const f = new Float32Array(d.length); for (let y = 0; y < h; y++) f.set(d.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
  const t = new T.DataTexture(f, w, h, T.RGBAFormat, T.FloatType); t.mapping = T.EquirectangularReflectionMapping; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = T.RepeatWrapping; t.needsUpdate = true; return t;
}

const PLATES = {
  // Coils at the left, sheets at the right and bottom.
  steel(tall) {
    const m = mat('#a9bdd6', .3, 1), g = group(), a = tall ? .52 : 1;
    const c1 = at(coil(1.12, .45, 1.5, m), -4.25, -1.55, .2, 0, .5, 0), c2 = at(coil(.76, .29, 1.3, m), -2.75, -1.95, -.75, 0, .5, 0);
    if (tall) { c1.scale.setScalar(.62); c1.position.set(-1.02, -2.45, .2); c2.scale.setScalar(.62); c2.position.set(-.16, -2.85, -.5); }
    const low = tall ? -1.75 : 0;
    g.add(c1, c2,
      // In front, along the whole bottom; it goes on below the picture.
      sheet((u, v) => { const x = -6 + 12 * u; return [x * a, low - 2.45 + .34 * sin(x * .75 + 2.3) + .05 * x * v - 1.1 * v, 1.6 + 1.5 * v]; }, m, 70, .02),
      sheet((u, v) => { const x = 7 * u + .2; return [x * a, low - 2.75 + 2.35 * u ** 1.7 + .22 * sin(u * 7.2) - 1.5 * v * u ** .6 - .1, -.4 + 1.3 * v * u ** .5]; }, m, 60, .016),
      sheet((u, v) => { const x = 9 * u - .6; return [x * a, low - 2.95 + 5.6 * u ** 1.9 - .8 * v * u ** 1.1, -1.5 + .7 * v * u]; }, m, 30, .012));
    return g;
  },
  // Towers, tanks, pipes and lit windows, far away.
  plant() {
    const g = group(), m = mat('#39577f', .7, .2), d = mat('#2a4468', .8), lamp = new T.MeshStandardMaterial({ color: '#000', emissive: '#ffb566', emissiveIntensity: 5 }), win = new T.MeshStandardMaterial({ color: '#000', emissive: '#ffa94d', emissiveIntensity: 2.2 });
    const cyl = (x, z, r, h, mm = m) => at(new T.Mesh(new T.CylinderGeometry(r * .92, r, h, 28), mm), x, h / 2, z), light = (x, y, z, s = .018) => at(new T.Mesh(new T.SphereGeometry(s, 8, 6), lamp), x, y, z);
    const tower = (x, z, r, h) => { g.add(cyl(x, z, r, h)); for (let y = .35; y < h; y += .38 + rnd() * .12) { g.add(at(new T.Mesh(new T.CylinderGeometry(r * 1.7, r * 1.7, .03, 24), d), x, y, z), at(new T.Mesh(new T.TorusGeometry(r * 1.7, .008, 6, 30), d), x, y + .11, z, PI / 2)); if (rnd() > .25) g.add(light(x + r * 1.6 * (rnd() > .5 ? 1 : -1), y + .08, z + r)); } for (const s of [-1, 1]) g.add(at(new T.Mesh(new T.CylinderGeometry(.018, .018, h * .92, 8), d), x + s * r * 1.35, h * .46, z + r * .5)); g.add(light(x, h + .06, z, .024)); };
    const hall = (x, z, w, h, dd) => { g.add(at(box(w, h, dd, .01, m), x, h / 2, z), at(box(w * 1.03, .05, dd * 1.03, .01, d), x, h, z)); for (let i = 0; i < w / .16 - 1; i++) for (const y of [.18, h * .62]) if (rnd() > .42) g.add(at(new T.Mesh(new T.PlaneGeometry(.085, .07), win), x - w / 2 + .14 + i * .16, y, z + dd / 2 + .012)); for (let i = 0; i < 3; i++) g.add(cyl(x - w / 3 + i * w / 3, z, .05, h + .25 + rnd() * .2, d)); };
    tower(-2.9, 0, .13, 2.0); tower(-2.45, -.3, .1, 1.5); tower(-.55, -.2, .17, 2.9); tower(-.12, .1, .11, 2.2); tower(1.35, -.1, .13, 2.35); tower(2.6, 0, .1, 1.6); tower(3.5, -.2, .13, 2.1);
    hall(-1.7, .1, 1.5, .8, .8); hall(.55, .2, 1.25, 1.05, .8); hall(2.05, 0, 1.1, .62, .7); hall(3.1, .3, 1, .9, .7); hall(-3.6, .2, 1, .6, .7);
    for (const [x, r, h] of [[-2.2, .28, .7], [1.55, .3, .6], [-.95, .22, .9]]) g.add(cyl(x, .7, r, h), at(new T.Mesh(new T.SphereGeometry(r, 24, 12, 0, 7, 0, PI / 2), m), x, h - .01, .7));
    for (const y of [.95, 1.02, .5]) g.add(tube([[-3.8, y, .45], [4, y, .45]], .022, d)); for (let x = -3.6; x < 4; x += .45) g.add(at(box(.035, 1, .035, .005, d), x, .5, .45), rnd() > .5 ? light(x, 1.07, .47) : group());
    return g;
  },
};

window.draw = async (name, samples) => {
  seed = 7;
  const plate = { 'steel-wide': [1920, 1080], 'steel-tall': [900, 1760], plant: [1400, 700] }[name], { o, view = [0, 0], size = plate ?? [880, 880], fit = 1.04 } = plate ? { o: name === 'plant' ? PLATES.plant() : PLATES.steel(name === 'steel-tall') } : await MODELS[name]();
  const [w, h] = size, renderer = new T.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true }); renderer.setSize(w, h, false); renderer.setClearColor(0, 0); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = plate ? 1 : 1.02; document.body.replaceChildren(renderer.domElement);
  const scene = new T.Scene(); scene.environment = studio(!!plate); scene.add(o); scene.updateMatrixWorld(true);
  const cam = new T.PerspectiveCamera(plate ? 32 : 20, w / h, .1, 100);
  if (plate) { cam.position.set(0, name === 'plant' ? .9 : .2, name === 'plant' ? 8 : 10.4); cam.lookAt(0, name === 'plant' ? 1.35 : -.35, 0); if (name === 'plant') cam.fov = 22; if (name === 'steel-tall') { cam.fov = 40; cam.lookAt(0, .2, 0); } cam.updateProjectionMatrix(); }
  else {
    const b = new T.Box3().setFromObject(o, true), c = b.getCenter(V(0, 0)), [ay, ax] = view.map(q => q * PI / 180), dir = V(sin(ay) * cos(ax), sin(ax), cos(ay) * cos(ax)); let D = 30; const p = V(0, 0);
    // Moves closer until the model just fits.
    for (let k = 0; k < 24; k++) { cam.position.copy(c).addScaledVector(dir, D); cam.lookAt(c); cam.updateMatrixWorld(); let e = 0; o.traverse(q => { const a = q.geometry?.attributes.position; if (a) for (let i = 0; i < a.count; i += 7) { p.fromBufferAttribute(a, i).applyMatrix4(q.matrixWorld).project(cam); e = max(e, abs(p.x), abs(p.y)); } }); D *= .4 + .6 * e * fit; }
    cam.updateProjectionMatrix();
  }
  const pt = new WebGLPathTracer(renderer); pt.renderScale = 1; pt.bounces = 5; pt.filterGlossyFactor = .3; pt.tiles.set(...(plate ? [5, 5] : [3, 3])); pt.minSamples = 0; pt.renderDelay = 0; pt.fadeDuration = 0; pt.rasterizeScene = false; pt.dynamicLowRes = false;
  pt.setScene(scene, cam);
  while (pt.samples < samples) { pt.renderSample(); await new Promise(r => setTimeout(r)); }
  return renderer.domElement.toDataURL('image/png');
};
