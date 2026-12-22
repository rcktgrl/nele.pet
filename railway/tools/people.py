"""Makes the little people: MakeHuman bodies (CC0) morphed, dressed and posed, with sculpted dog heads, paws and tails where needed.
   python people.py LIBRARY OUT [look ...]   LIBRARY holds base.obj, default.mhskel, default_weights.mhw, tg/, sys/ (see README)
   Writes one raw mesh per pose and one texture per look; pack.mjs thins them out and packs them for the page."""
import sys, json, glob, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from skimage import measure
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
LIB, OUT = sys.argv[1], sys.argv[2]; ONLY = sys.argv[3:]; rad = np.radians

# ---- library ----
def obj(path, groups=None):
    V, T, F, FT, g = [], [], [], [], None
    for l in open(path, encoding='utf8', errors='ignore'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': T.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1] if len(p) > 1 else ''
        elif p[0] == 'f' and (groups is None or g in groups):
            q = [[int(y) if y else 0 for y in x.split('/')] for x in p[1:]]
            for i in range(1, len(q) - 1): F.append([q[0][0] - 1, q[i][0] - 1, q[i + 1][0] - 1]); FT.append([(q[j][1] - 1 if len(q[j]) > 1 else 0) for j in (0, i, i + 1)])
    return np.array(V), np.array(T if T else [[0, 0]]), np.array(F), np.array(FT)
BV, BT, BF, BFT = obj(LIB + '/base.obj', {'body'}); NB = len(BV)
SK = json.load(open(LIB + '/default.mhskel')); BONES = SK['bones']; names = list(BONES); idx = {b: i for i, b in enumerate(names)}
W = np.zeros((NB, len(names)))
for b, l in json.load(open(LIB + '/default_weights.mhw'))['weights'].items():
    if b in idx:
        for v, w in l: W[v, idx[b]] = w
W[W.sum(1) == 0, idx['root']] = 1; W /= W.sum(1, keepdims=True)
def target(n, V, w):
    f = f'{LIB}/tg/{n}.target'
    for l in open(f):
        p = l.split()
        if len(p) == 4 and p[0] != '#': V[int(p[0])] += w * np.array([float(x) for x in p[1:]])
def body(g='female', race='caucasian', height=.0, weight=0., muscle=0.):
    V = BV.copy(); target(f'{race}-{g}-young', V, 1); a = abs(weight); target(f'universal-{g}-young-averagemuscle-averageweight', V, 1 - a)
    if a: target(f'universal-{g}-young-averagemuscle-{"max" if weight > 0 else "min"}weight', V, a)
    if os.path.exists(f'{LIB}/tg/mouth-corner-puller.target'): target('mouth-corner-puller', V, .55)
    if height: target(f'{g}-young-averagemuscle-averageweight-{"max" if height > 0 else "min"}height', V, abs(height))
    return V
def fit(path, V):
    """a piece of clothing, hair or eyes, laid onto the morphed body"""
    d = os.path.dirname(path); refs, off, dele, sc, mode, ob = [], [], set(), {}, None, None
    for l in open(path, encoding='utf8', errors='ignore'):
        p = l.split()
        if not p or p[0][0] == '#': continue
        if p[0] == 'obj_file': ob = p[1]
        elif p[0] in ('x_scale', 'y_scale', 'z_scale'): sc[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
        elif p[0] == 'verts': mode = 'v'
        elif p[0] == 'delete_verts': mode = 'd'
        elif p[0] == 'material': mode = None if mode != 'v' else mode
        elif mode == 'v' and p[0].isdigit():
            if len(p) == 1: refs.append(([int(p[0])] * 3, [1, 0, 0])); off.append([0, 0, 0])
            else: refs.append(([int(x) for x in p[:3]], [float(x) for x in p[3:6]])); off.append([float(x) for x in p[6:9]] if len(p) >= 9 else [0, 0, 0])
        elif mode == 'd':
            q = ' '.join(p).replace('-', ' - ').split(); i = 0
            while i < len(q):
                if i + 2 < len(q) and q[i + 1] == '-': dele.update(range(int(q[i]), int(q[i + 2]) + 1)); i += 3
                else: dele.add(int(q[i])); i += 1
    R = np.array([r[0] for r in refs]); w = np.array([r[1] for r in refs]); s = np.array([abs(V[sc[a][0]][k] - V[sc[a][1]][k]) / sc[a][2] if a in sc else 1 for k, a in enumerate('xyz')])
    P = (V[R] * w[:, :, None]).sum(1) + np.array(off) * s; ww = np.clip((W[R] * w[:, :, None]).sum(1), 0, None); ww /= ww.sum(1, keepdims=True)
    _, t, f, ft = obj(os.path.join(d, ob)); return P, t, f, ft, ww, dele

# ---- posing: turns about axes of the resting body, joint by joint ----
def rot(ax, deg): ax = np.array(ax, float); ax /= np.linalg.norm(ax); a = rad(deg); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
def arm(P, side, down=38, fwd=0, bend=12, out=0, twist=0):
    k = 1 if side == 'L' else -1; P['upperarm01.' + side] = rot(X, -fwd) @ rot(Y, k * out) @ rot(Z, -k * down); P['lowerarm01.' + side] = rot((-.72 * k if k > 0 else -.72, -.7 * k, 0), bend); P['lowerarm02.' + side] = rot((k * .72, -.7, 0), twist * k)
    for f in range(2, 6):
        for j in (1, 2, 3): P[f'finger{f}-{j}.{side}'] = rot((0, 0, 1), -k * 9)
def leg(P, side, up=0, knee=0, out=0, foot=0): k = 1 if side == 'L' else -1; P['upperleg01.' + side] = rot(X, -up) @ rot(Z, k * out); P['lowerleg01.' + side] = rot(X, knee); P['foot.' + side] = rot(X, foot)
def pose(kind):
    P = {}
    if kind == 'stand': arm(P, 'L', 42, 2, -12); arm(P, 'R', 40, -4, -4); leg(P, 'L', 2, 3, 1); leg(P, 'R', -3, 4, 3); P['spine03'] = rot(Y, 5); P['head'] = rot(Y, -12) @ rot(X, 4)
    if kind == 'wave': arm(P, 'R', 41, 2, -8); leg(P, 'L', 0, 2, 1); leg(P, 'R', 2, 5, 3); P['upperarm01.L'] = rot(Z, 28); P['lowerarm01.L'] = rot(Z, 78) @ rot(X, -14); P['head'] = rot(Z, -7) @ rot(Y, 6)
    if kind == 'play': arm(P, 'L', 34, 48, 52, -12); arm(P, 'R', 34, 42, 58, 12); leg(P, 'L', 6, 6, 2); leg(P, 'R', -5, 5, 3); P['head'] = rot(X, 14); P['spine02'] = rot(X, 5)
    if kind == 'walk': arm(P, 'L', 41, -24, -6); arm(P, 'R', 41, 24, 12); leg(P, 'L', 24, 12, 0, -6); leg(P, 'R', -20, 26, 0, 14); P['spine03'] = rot(Y, -7); P['head'] = rot(Y, 6)
    if kind == 'phone': arm(P, 'L', 42, 2, -10); arm(P, 'R', 34, 30, 80, 26); leg(P, 'L', 0, 3, 2); leg(P, 'R', 4, 8, 4); P['head'] = rot(X, 20) @ rot(Y, -8)
    if kind in ('sit', 'sitwave', 'drive'):
        leg(P, 'L', 84, 80, -3); leg(P, 'R', 82, 84, -5); arm(P, 'L', 38, 24, 48, -10); arm(P, 'R', 38, 26, 44, 10); P['spine05'] = rot(X, -4); P['head'] = rot(Y, 14)
    if kind == 'sitwave': P['upperarm01.L'] = rot(Z, 26); P['lowerarm01.L'] = rot(Z, 80) @ rot(X, -14); P['head'] = rot(Z, -6)
    if kind == 'drive': arm(P, 'L', 41, 40, 14, -14); arm(P, 'R', 41, 40, 14, 14); P['head'] = rot(Y, -7) @ rot(X, 2); P['spine03'] = rot(X, 4)
    return P
def joints(V): return {k: V[v].mean(0) for k, v in SK['joints'].items()}
def skeleton(V, P):
    J = joints(V); G = {}
    def m(b):
        if b in G: return G[b]
        h = J[BONES[b]['head']]; R = P.get(b, np.eye(3)); M = np.eye(4); M[:3, :3] = R; M[:3, 3] = h - R @ h; p = BONES[b]['parent']; G[b] = (m(p) if p else np.eye(4)) @ M; return G[b]
    return np.array([m(b) for b in names]), J
def bend(P, w, G): M = np.einsum('ij,jkl->ikl', w, G); return np.einsum('ikl,il->ik', M[:, :3, :3], P) + M[:, :3, 3]

# ---- clay: distance functions, joined softly, for everything a human body hasn't got ----
def ell(p, c, r): q = (p - np.array(c)) / np.array(r); k = np.linalg.norm(q, axis=-1); return (k - 1) * min(r)
def cone(p, a, b, ra, rb, flat=(1, 1, 1)): f = np.array(flat, float); a, b = np.array(a) / f, np.array(b) / f; q = p / f; ab = b - a; t = np.clip(((q - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(q - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
def su(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def ss(a, b, k): return -su(-a, b, k)
def mesh(fn, lo, hi, step):
    ax = [np.arange(l, h + step, step) for l, h in zip(lo, hi)]; g = np.stack(np.meshgrid(*ax, indexing='ij'), -1); D = fn(g); v, f, n, _ = measure.marching_cubes(D, 0, spacing=(step,) * 3); v = v + np.array(lo); e = step * .5
    n = np.stack([fn(v + np.eye(3)[k] * e) - fn(v - np.eye(3)[k] * e) for k in range(3)], -1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; return v, f, n
def wob(v, f=30., s=0): return np.sin(v[..., 0] * f + s + 1.7 * np.sin(v[..., 1] * f * .7 + s)) * np.sin(v[..., 1] * f * 1.1 + 2 * s + np.sin(v[..., 2] * f)) * np.sin(v[..., 2] * f * .9 + s * 3)
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
def head(ears, step):
    """a dog's head, in metres, zero at the middle of the skull, looking along +z"""
    s = lambda x: [x * np.array([k, 1, 1]) for k in (-1, 1)]
    def raw(p):
        q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); d = ell(q, (0, .012, -.01), (.083, .088, .098)); d = su(d, ell(q, (0, .036, .05), (.058, .046, .046)), .035); d = su(d, ell(q, (.045, -.036, .022), (.046, .05, .062)), .04); d = su(d, cone(q, (0, -.022, .06), (0, -.03, .158), .043, .027, (1.05, .95, 1)), .034); d = su(d, ell(q, (.016, -.04, .138), (.021, .02, .034)), .014); d = su(d, ell(q, (.034, .043, .078), (.022, .012, .018)), .016)
        jaw = cone(q, (0, -.058, .035), (0, -.066, .132), .032, .0165); gap = np.abs(q[..., 1] + .054 + .10 * np.clip(.1 - q[..., 2], 0, .1) - .004 * np.sin(q[..., 0] * 90)) - .0022; d = su(d, jaw, .009); inside = np.maximum(gap, .062 - q[..., 2]); d = ss(d, inside, .003)
        d = ss(d, ell(q, (.041, .013, .089), (.021, .0165, .02)), .008); d = su(d, cone(q, (0, -.05, -.03), (0, -.17, -.045), .058, .062), .04)
        if ears == 'up': e = cone(q, (.05, .07, -.012), (.082, .182, -.012), .037, .005, (1, 1, .5)); e = ss(e, cone(q, (.052, .072, .012), (.082, .165, .004), .026, .002, (1, 1, .55)), .006); d = su(d, e, .014)
        else: e = su(cone(q, (.06, .066, -.012), (.108, .048, .0), .026, .03, (.8, .55, 1)), cone(q, (.108, .048, 0), (.118, -.055, .016), .031, .034, (.36, 1, 1)), .02); d = su(d, e, .012)
        return d
    return raw
class Look: pass
def parts_dog(L, V, J, step):
    """extra clay parts for one look: [(verts, faces, normals, colour, fur, uvkind, bone)]"""
    out = []; H = J[BONES['head']['head']]; k = 10.; C = H + np.array([0, .95, .12]); sc = L.get('headsize', 1.13)
    a, b, w = hexc(L['fur']), hexc(L['dark']), hexc(L['light']); fn = head(L['ears'], step); v, f, n = mesh(fn, (-.16, -.17, -.13), (.16, .20, .21), step); x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
    sm = lambda t, lo, hi: np.clip((t - lo) / (hi - lo), 0, 1)[:, None] ** 1.2; col = a + (b - a) * np.clip(wob(v, 38, 2) * 1.6 - .25, 0, 1)[:, None] * L.get('spots', .6); mz = np.maximum(sm(z - .5 * np.abs(y + .03), .085, .115), sm(-y - .4 * z, .035, .055) * (z[:, None] > -.02)); col = col + (w - col) * mz; blaze = sm(.013 - x, 0, .006) * sm(z, .04, .06) * L.get('blaze', .8); col = col + (w - col) * blaze
    ear = (y > .085) if L['ears'] == 'up' else (x > .088); eardark = sm(y, .15, .17) if L['ears'] == 'up' else sm(x, .088, .1); col = col + (b - col) * eardark; inner = (n[:, 2] > .55) & (y > .095) & (x > .05) if L['ears'] == 'up' else np.zeros(len(v), bool); col[inner] = hexc('#e7b3bf')
    nose = ell(v, (0, -.009, .182), (.0205, .0155, .0165)) < .002; nd = np.minimum(np.abs(v[:, 1] + .054), 9); lip = (np.abs(v[:, 1] + .054 + .1 * np.clip(.1 - z, 0, .1)) < .004) & (z > .06); col[lip] = hexc('#3a2630'); rim = np.abs(ell(np.stack([x, y, z], 1), (.041, .013, .089), (.0215, .017, .021))) < .0028; col[rim] = hexc('#241a24')
    fur = np.full(len(v), .55); fur[z > .1] = .22; fur[inner | lip | rim] = 0; fur[(y < -.03) & (z < .06)] = 1; out.append((C / k + v * sc, f, n, col, fur, 'white', 'head'))
    v, f, n = mesh(lambda p: su(ell(p, (0, 0, 0), (.021, .0155, .0165)), ell(p, (0, -.012, .002), (.006, .012, .01)), .008), (-.03,) * 3, (.03,) * 3, min(step, .0028)); hole = np.hypot(np.abs(v[:, 0]) - .0085, (v[:, 1] + .001) * 1.1) < .0042; cn = np.tile(hexc('#231c24'), (len(v), 1)); cn[hole] = 0.02; out.append((C / k + (v + [0, -.009, .184]) * sc, f, n, cn, np.zeros(len(v)), 'white', 'head'))
    for s in (-1, 1): # eyes with a painted iris
        u = np.linspace(0, np.pi, 13); t = np.linspace(0, 2 * np.pi, 25); q = np.array([[np.sin(i) * np.cos(j), np.sin(i) * np.sin(j), np.cos(i)] for i in u for j in t]); fc = [[i * 25 + j, (i + 1) * 25 + j, (i + 1) * 25 + j + 1] for i in range(12) for j in range(24)] + [[i * 25 + j, (i + 1) * 25 + j + 1, i * 25 + j + 1] for i in range(12) for j in range(24)]; gaze = rot(Y, s * 9); out.append((C / k + ((q * .0195) @ gaze.T + [s * .0395, .0125, .0735]) * sc, np.array(fc), q @ gaze.T, np.ones((len(q), 3)), np.zeros(len(q)), ('eye', q[:, :2] * .5 + .5), 'head'))
    if L.get('glasses'):
        def gl(p): q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); r = np.hypot(q[..., 0] - .044, q[..., 1] - .011) - .031; ring = np.hypot(r, q[..., 2] - .106) - .0032; br = cone(q, (0, .018, .112), (.014, .015, .107), .0028, .0028); tm = cone(q, (.075, .014, .104), (.097, .02, -.02), .003, .003); return np.minimum(np.minimum(ring, br), tm)
        v, f, n = mesh(gl, (-.11, -.03, -.03), (.11, .05, .12), .0022 if step < .004 else .0032); out.append((C / k + v * sc, f, n, np.tile(hexc('#17141c'), (len(v), 1)), np.zeros(len(v)), 'white', 'head'))
    return out, C
def mane(L, C, sc, step):
    """her hair: a cap, a fringe swept to one side, and locks beside the face"""
    long = L.get('mane') == 'long'; e = -.30 if long else -.115
    def fn(p):
        x = p[..., 0]; q = np.stack([np.abs(x), p[..., 1], p[..., 2]], -1); d = ell(q, (0, .028, -.03), (.096, .088, .098)); d = np.maximum(d, -(.052 - .9 * (q[..., 2] - .045) - q[..., 1]) * 0 + np.minimum(1, (q[..., 2] - .055 - .5 * (q[..., 1] - .05)))) # open at the face
        back = cone(q, (.0, .0, -.075), (.0, e, -.085), .085, .045 if long else .06, (1.15, 1, .62)); d = su(d, back, .03); d = su(d, cone(q, (.083, .035, .008), (.098, e * .55, .012), .026, .024, (.7, 1, 1.15)), .018); d = su(d, cone(q, (.098, e * .55, .012), (.088, e - .02, .03), .024, .004, (.7, 1, 1.15)), .012)
        for a, b, r0, r1 in (((-.01, .098, .035), (.058, .058, .088), .024, .006), ((-.02, .098, .03), (.018, .052, .102), .024, .005), ((-.03, .096, .03), (-.034, .058, .098), .022, .005), ((-.04, .092, .02), (-.072, .045, .07), .022, .006), ((.03, .096, .02), (.082, .04, .055), .022, .006)): d = su(d, cone(p, a, b, r0, r1), .007)
        g = np.arctan2(x, p[..., 2] + .02) * 26 + p[..., 1] * 9; return d + .0021 * np.sin(g) + .0011 * np.sin(g * 2.7 + 1)
    v, f, n = mesh(fn, (-.15, e - .06, -.17), (.15, .15, .12), step); c = hexc(L['hair'][1]) * (.80 + .22 * np.sin(np.arctan2(v[:, 0], v[:, 2] + .02) * 52 + v[:, 1] * 18))[:, None] * (1.05 - .25 * np.clip(-(v[:, 1]) / .3, 0, 1))[:, None]; return (C / 10 + v * sc, f, n, c, np.full(len(v), .16), 'white', 'head')
def horns(C, sc, step):
    def fn(p): q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); a = cone(q, (.04, .075, .03), (.058, .122, .034), .0145, .010); return su(a, cone(q, (.058, .122, .034), (.050, .172, .022), .010, .0025), .006) + .0008 * np.sin(q[..., 1] * 520)
    v, f, n = mesh(fn, (-.09, .05, 0), (.09, .19, .06), .003 if step < .004 else .004); return (C / 10 + v * sc, f, n, hexc('#3a1f4d') + (v[:, 1:2] - .07) * np.array([[1.6, 1., 2.]]), np.zeros(len(v)), 'white', 'head')
def paws(L, V, J, step):
    out = []; w = hexc(L['light'])
    for s in 'LR':
        a = J[BONES['foot.' + s]['head']] / 10; g = V[:13380, 1].min() / 10
        def fn(p): d = su(ell(p, (0, .036, .045), (.045, .034, .085)), cone(p, (0, .05, .0), (0, a[1] - g + .06, -.012), .042, .043), .03); return min_all([d] + [ell(p, (x, .026, zz), (.0175, .023, .03)) for x, zz in ((-.036, .108), (-.0125, .126), (.0125, .126), (.036, .108))], .009)
        v, f, n = mesh(fn, (-.07, -.006, -.07), (.07, .17, .17), step * 1.1); v[:, 1] = np.maximum(v[:, 1], 0); c = np.tile(w, (len(v), 1)); toe = (np.abs(np.abs(v[:, 0]) - .0245) < .0022) & (v[:, 2] > .1) | (np.abs(v[:, 0]) < .0022) & (v[:, 2] > .12); c[toe] *= .55; up = np.clip((v[:, 1] - .1) / .04, 0, 1)[:, None]; c = c + (hexc(L['fur']) - c) * up
        out.append((v + [a[0], g, a[2]], f, n, c, np.where(v[:, 1] > .02, .5, .1), 'white', 'foot.' + s))
    return out
def min_all(l, k):
    d = l[0]
    for e in l[1:]: d = su(d, e, k)
    return d
def tail(L, J, kind, step):
    sit = kind.startswith('sit') or kind == 'drive'; a = (J[BONES['root']['head']] / 10) + np.array([0, .0, -.085]); thin = L['tail'] == 'demon'; P = [(0, 0, 0), (.05, -.03, -.09), (.17, -.02, -.15), (.29, .05, -.12), (.36, .15, -.05)] if sit else [(0, 0, 0), (.02, -.07, -.12), (.07, -.05, -.25), (.13, .07, -.33), (.16, .2, -.31)]
    if thin: P = [(x * 1.35, y * 1.35, z * 1.2) for x, y, z in P]
    P = np.array(P); t = np.linspace(0, 1, 26); from numpy.polynomial import polynomial as pl; Q = np.stack([np.interp(t, np.linspace(0, 1, len(P)), P[:, i]) for i in range(3)], 1)
    for _ in range(6): Q[1:-1] = (Q[:-2] + 2 * Q[1:-1] + Q[2:]) / 4
    R = np.full(26, .0085) if thin else .022 + .033 * np.sin(np.clip(t * 1.08, 0, 1) * np.pi) ** .8
    def fn(p):
        d = np.full(p.shape[:-1], 9.)
        for i in range(25): d = su(d, cone(p, Q[i], Q[i + 1], R[i], R[i + 1]), .006)
        if thin: d = su(d, ell(p, Q[-1] + [.004, .02, .004], (.034, .032, .012)), .008); d = su(d, cone(p, Q[-1] + [0, .03, 0], Q[-1] + [.01, .085, .01], .02, .002, (1, 1, .5)), .01)
        return d
    lo, hi = Q.min(0) - .07, Q.max(0) + (.12 if thin else .07); v, f, n = mesh(fn, lo, hi, step * (1 if thin else 1.5)); u = np.argmin(((v[:, None] - Q[None]) ** 2).sum(-1), 1) / 25.
    c = np.tile(hexc('#2c1a38'), (len(v), 1)) if thin else hexc(L['fur']) + (hexc(L['light']) - hexc(L['fur'])) * np.clip((u - .62) * 8 + wob(v, 60) * .8, 0, 1)[:, None]; return (v + a, f, n, c, np.zeros(len(v)) if thin else np.ones(len(v)), 'white', 'root')

# ---- looks ----
C_ = lambda n: f'{LIB}/sys/clothes/{n}/{n}.mhclo'; H_ = lambda n: f'{LIB}/sys/hair/{n}/{n}.mhclo'
LOOKS = {
 'pumpkin': dict(dog=1, fur='#a58ddb', dark='#6f55b5', light='#ffffff', ears='up', tail='dog', glasses=1, height=-.35, wear=[('female_sportsuit01', 'top', '#1d1a22'), ('female_casualsuit02', 'bottom', '#e4574f')], hair=('bob01', '#8a68d6', None), poses=['drive', 'wave', 'sitwave', 'play'], big=1),
 'kiki': dict(dog=1, fur='#c8935a', dark='#5d3d28', light='#f3e3c8', ears='flop', tail='dog', glasses=1, horns=1, spots=1., height=-.5, wear=[('male_casualsuit02', 'top', '#f0a3bb'), ('female_casualsuit02', 'bottom', '#2b2632')], hair=('long01', '#ecd08a', None), poses=['stand', 'sitwave', 'phone'], big=1, mane='long'),
 'nyx': dict(skin='young_caucasian_female/young_lightskinned_female', horns=1, tail='demon', height=.35, wear=[('female_casualsuit02', 'top', '#f3f0ee'), ('female_casualsuit02', 'bottom', '#1f1c24')], shoes=('shoes03', None), hair=('long01', '#ecd493', '#ef8fc0'), poses=['stand', 'sit'], big=1),
 'catt': dict(skin='young_caucasian_female/young_lightskinned_female', skintint='#6fbf6a', height=-.6, wear=[('female_sportsuit01', None, '#4c7a3a')], hair=('bob02', '#ec8fc4', None), poses=['wave']),
 'anna': dict(skin='young_caucasian_female/young_lightskinned_female', wear=[('female_casualsuit01', 'top', '#2f8579'), ('female_casualsuit01', 'bottom', None)], shoes=('shoes05', None), hair=('ponytail01', None, None), poses=['sit', 'walk', 'play'], big=1),
 'tom': dict(g='male', skin='young_caucasian_male/young_lightskinned_male', wear=[('male_casualsuit05', None, None)], shoes=('shoes01', None), hair=('short02', None, None), poses=['sit', 'walk'], big=1),
 'maya': dict(race='african', skin='young_african_female/young_darkskinned_female', wear=[('female_elegantsuit01', None, None)], shoes=('shoes04', None), hair=('braid01', None, None), poses=['stand', 'phone']),
 'sam': dict(g='male', race='african', skin='young_african_male/young_darkskinned_male', wear=[('male_casualsuit06', 'top', '#e0a93a'), ('male_casualsuit06', 'bottom', None)], shoes=('shoes06', None), hair=('short01', None, None), poses=['stand', 'walk', 'play', 'sit']),
 'otto': dict(g='male', skin='old_caucasian_male/old_lightskinned_male', weight=.5, wear=[('male_elegantsuit01', None, None)], shoes=('shoes04', None), hair=('fedora01', None, None), poses=['stand']),
 'ben': dict(g='male', skin='middleage_caucasian_male/middleage_lightskinned_male', weight=.25, wear=[('male_worksuit01', None, None)], shoes=('shoes02', None), hair=('short04', None, None), poses=['stand', 'walk']),
 'rosa': dict(skin='middleage_caucasian_female/middleage_lightskinned_female', weight=.2, wear=[('female_casualsuit01', 'top', '#b0373d'), ('female_casualsuit01', 'bottom', None)], shoes=('shoes02', None), hair=('bob01', '#a2481f', None), poses=['stand', 'walk', 'phone']),
}
def used(uv, ft, n=1024):
    m = Image.new('L', (n, n)); d = ImageDraw.Draw(m)
    for q in ft: d.polygon([(uv[i][0] * n, (1 - uv[i][1]) * n) for i in q], fill=255)
    return np.asarray(m) > 0
def tint(im, c, tip=None, flat=False, use=None):
    """repaint cloth or hair: keep the folds, change the dye, drop printed logos"""
    a = np.asarray(im.convert('RGBA'), float) / 255; rgb, al = a[..., :3], a[..., 3:]; l = rgb @ [.3, .55, .15]
    ok = (al[..., 0] > .5) if use is None else (al[..., 0] > .5) & use
    if flat: # logos: orange on blue. Fill them from the cloth around them
        warm = (rgb[..., 0] > rgb[..., 2] * .95) if np.median((rgb[..., 2] - rgb[..., 0])[ok]) > .1 else np.zeros(ok.shape, bool); warm = np.asarray(Image.fromarray((warm * 255).astype('uint8')).filter(ImageFilter.MaxFilter(23))) > 0; good = ok & ~warm; bl = lambda x: ndi.gaussian_filter(x, 14); fillv = bl(l * good) / (bl(good * 1.) + 1e-4); l = np.where(warm, fillv, l)
    ref = np.percentile(l[ok], 70) + 1e-3; k = np.clip(l / ref, 0, 1.25) ** (.75 if flat else .85); c1 = np.broadcast_to(hexc(c), rgb.shape).copy()
    if tip: t = np.clip((np.linspace(0, 1, rgb.shape[0]) - .5) * 4, 0, 1)[:, None, None]; c1 = c1 * (1 - t) + hexc(tip) * t
    return Image.fromarray((np.clip(np.concatenate([c1 * k[..., None], al], -1), 0, 1) * 255).astype('uint8'))
def eye_tex(iris):
    n = 256; g = np.stack(np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n)), -1); r = np.hypot(g[..., 0], g[..., 1]); a = np.arctan2(g[..., 1], g[..., 0]); c = np.ones((n, n, 3)) * [.93, .91, .92]; i = r < .62; st = .75 + .25 * np.sin(a * 37 + np.sin(a * 11) * 3); c[i] = (hexc(iris) * (st[..., None] * (1.25 - r[..., None] * .9)))[i]; c[(r > .57) & (r < .65)] = .08; c[r < .3] = .02; c[np.hypot(g[..., 0] + .2, g[..., 1] + .25) < .12] = 1; return Image.fromarray((np.clip(c, 0, 1) * 255).astype('uint8')).convert('RGBA')

def make(name, L):
    big = L.get('big'); S = 1024 if big else 512; at = Image.new('RGBA', (S, S), (255, 255, 255, 255)); half = S // 2; V = body(L.get('g', 'female'), L.get('race', 'caucasian'), L.get('height', 0), L.get('weight', 0)); step = .0035 if big else .005; J = joints(V)
    def cell(im, x, y, w):
        n = int(S * w); at.paste(im.convert('RGBA').resize((n, n), Image.LANCZOS), (int(S * x), int(S * y))); pad = 1.5 / n; return lambda uv: np.stack([x + w * np.clip(uv[:, 0], pad, 1 - pad), y + w * np.clip(1 - uv[:, 1], pad, 1 - pad)], 1)
    white = lambda uv: np.tile([[.985, .985]], (len(uv), 1)); parts = [] # (P, uv, F, Ft, weights, colour, fur, tag)
    dele = set(); wears = []; slot = {0: (.5, 0, .5), 1: (.5, .5, .25)} if len(L['wear']) > 1 else {0: (.5, 0, .5)}
    for i, (cl, part, dye) in enumerate(L['wear']):
        P, t, f, ft, w, d = fit(C_(cl), V); im = Image.open(glob.glob(f'{LIB}/sys/clothes/{cl}/*_diffuse.png')[0]).resize((1024, 1024), Image.LANCZOS); hip = J[BONES['root']['head']][1]
        if part: # split shirt from trousers: connected pieces, by height
            from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as cc
            _, lab = cc(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), shape=(len(P),) * 2)); mid = {l: P[lab == l, 1].mean() for l in np.unique(lab)}; yy = P[:, 1]; cut = hip + (.35 if part == 'top' else .35); keepl = np.array([mid[l] > cut if part == 'top' else mid[l] <= cut for l in lab]); k = keepl[f[:, 0]]; f, ft = f[k], ft[k]; rng = P[np.unique(f)]; lo, hi = rng[:, 1].min(), rng[:, 1].max(); d = {q for q in d if lo + .1 < V[q, 1] < hi - .1}
        if dye: im = tint(im, dye, flat=True, use=used(t, ft))
        m = cell(im, *slot[i]); parts.append((P, m(t), f, ft, w, None, None, cl)); dele |= d
    if L.get('shoes'): P, t, f, ft, w, d = fit(C_(L['shoes'][0]), V); m = cell(Image.open(glob.glob(f"{LIB}/sys/clothes/{L['shoes'][0]}/*_diffuse.png")[0]), .75, .5, .25); parts.append((P, m(t), f, ft, w, None, None, 'shoes')); dele |= d
    hn, dye, tip = L['hair']; hp = H_(hn) if os.path.exists(H_(hn)) else C_(hn); P, t, f, ft, w, d = fit(hp, V); im = Image.open(glob.glob(os.path.dirname(hp) + '/*_diffuse.png')[0]).resize((1024, 1024), Image.LANCZOS); im = tint(im, dye, tip, use=used(t, ft)) if dye else im; m = cell(im, 0, .5, .5); hm = J[BONES['head']['head']] + [0, .95, .12]
    if not L.get('dog'): parts.append((P, m(t), f, ft, w, None, None, 'hair'))
    keep = np.array([v not in dele for v in range(NB)]); k = keep[BF].any(1); hw = W[:, [i for b, i in idx.items() if b == 'head' or b.startswith(('jaw', 'eye', 'orbic', 'oculi', 'levator', 'temporalis', 'zygo', 'risor', 'oris', 'special', 'tongue'))]].sum(1)
    if L.get('dog'):
        k &= (hw[BF].max(1) < .5); k &= ~(V[BF][:, :, 1].min(1) < V[:13380, 1].min() + .85); a, b_, l_ = hexc(L['fur']), hexc(L['dark']), hexc(L['light']); q = V / 10; col = a + (b_ - a) * np.clip(wob(q, 21, 1) * 1.7 - .35, 0, 1)[:, None] * L.get('spots', .6); n0 = q[:, 2] - q[:, 2].mean(); belly = np.clip((q[:, 2] - .03) * 25, 0, 1) * np.clip((.085 - np.abs(q[:, 0])) * 25, 0, 1); col = col + (l_ - col) * belly[:, None]; hand = np.clip((np.abs(q[:, 0]) - .50) * 14, 0, 1)[:, None] if True else 0; col = col + (l_ - col) * hand; parts.append((V, white(BT), BF[k], BFT[k], W, col, np.where(np.abs(q[:, 0]) > .50, .13, .5), 'body'))
    else:
        im = Image.open(f"{LIB}/sys/skins/{L['skin']}_diffuse.png").resize((1024, 1024), Image.LANCZOS)
        if L.get('skintint'): im = tint(im, L['skintint'])
        m = cell(im, 0, 0, .5); parts.append((V, m(BT), BF[k], BFT[k], W, None, None, 'body')); e = f'{LIB}/sys/eyes/low-poly/low-poly.mhclo'; P, t, f, ft, w, _ = fit(e, V); em = cell(Image.open(f'{LIB}/brown_eye.png'), .5, .75, .25); parts.append((P, em(t), f, ft, w, None, None, 'eyes'))
        if 0: bp = f'{LIB}/sys/eyebrows/eyebrow001/eyebrow001.mhclo'; P, t, f, ft, w, _ = fit(bp, V); bt = glob.glob(f'{LIB}/sys/eyebrows/eyebrow001/*.png'); bm = cell(Image.open(bt[0]), .75, .75, .125) if bt else white; bt and parts.append((P, bm(t), f, ft, w, None, None, 'brows'))
    mix = np.random.default_rng(1).dirichlet(np.ones(3), 14); cloth = np.concatenate([np.einsum('kc,fcd->kfd', mix, p[0][np.asarray(p[2])[:, :3]]).reshape(-1, 3) for p in parts if p[7] not in ('hair', 'body', 'eyes', 'brows')] + [p[0][np.unique(p[2])] for p in parts if p[7] not in ('hair', 'body', 'eyes', 'brows')])
    for i, p in enumerate(parts):
        if p[7] != 'body': continue
        near = cKDTree(cloth).query(V, distance_upper_bound=.42)[0]; cov = np.clip((.42 - np.minimum(near, .42)) / .14, 0, 1); fn = np.cross(V[BF[:, 1]] - V[BF[:, 0]], V[BF[:, 2]] - V[BF[:, 0]]); nn = np.zeros_like(V); [np.add.at(nn, BF[:, j], fn) for j in range(3)]; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9; q = list(p); q[0] = V - nn * (cov * .24)[:, None]
        if q[6] is not None: q[6] = q[6] * (1 - cov)
        parts[i] = tuple(q)
    ImageDraw.Draw(at).rectangle([int(S * .96), int(S * .96), S, S], fill=(255, 255, 255, 255)); eyec = cell(eye_tex(L.get('iris', '#8a5fd0' if name == 'pumpkin' else '#4a8ac8')), .875, .75, .0834)
    clay = []; C = hm
    if L.get('dog'): c, C = parts_dog(L, V, J, step); clay += c + paws(L, V, J, step) + [mane(L, C, L.get('headsize', 1.13), step)]
    if L.get('horns'): clay.append(horns(C if L.get('dog') else C + [0, .02, .05], L.get('headsize', 1.13) if L.get('dog') else 1.02, step))
    at.save(f'{OUT}/{name}.png')
    for kind in L['poses']:
        G, _ = skeleton(V, pose(kind)); O = []; cl = clay + ([tail(L, J, kind, step)] if L.get('tail') else [])
        for P, uv, f, ft, w, col, fur, tag in parts:
            p = bend(P, w, G) / 10; key = np.stack([f.ravel(), ft.ravel()], 1); uq, inv = np.unique(key, axis=0, return_inverse=True); nn = np.zeros_like(p); fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); [np.add.at(nn, f[:, i], fn) for i in range(3)]; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
            O.append((p[uq[:, 0]], nn[uq[:, 0]], uv[uq[:, 1]], (np.ones((len(uq), 3)) if col is None else col[uq[:, 0]]), (np.zeros(len(uq)) if fur is None else fur[uq[:, 0]]), inv.reshape(-1, 3), tag))
        for v, f, n, c, fur, kindu, bone in cl:
            M = G[idx[bone]]; p = (v * 10) @ M[:3, :3].T / 10 + M[:3, 3] / 10; uv = white(v) if kindu == 'white' else eyec(kindu[1]); O.append((p, n @ M[:3, :3].T, uv, c, fur, f, 'clay' if len(v) > 700 else 'small'))
        pts = np.concatenate([o[0] for o in O]); sit = kind.startswith('sit') or kind == 'drive'; hipj = (G[idx['root']] @ np.append(J[BONES['root']['head']], 1))[:3] / 10; near = np.abs(pts[:, 2] - hipj[2] - .06) < .12; core = near & (np.abs(pts[:, 0] - hipj[0]) < .2) & (pts[:, 1] < hipj[1] + .05); body0 = np.concatenate([o[0] for o in O if o[6] not in ('clay', 'small', 'hair')]); bn = (np.abs(body0[:, 2] - hipj[2] - .06) < .1) & (np.abs(body0[:, 0] - hipj[0]) < .2) & (body0[:, 1] < hipj[1] + .05) & (body0[:, 1] > hipj[1] - .25); base = body0[bn, 1].min() if sit else pts[:, 1].min(); shift = -np.array([hipj[0], base, hipj[2]])
        with open(f'{OUT}/{name}-{kind}.raw', 'wb') as fo:
            hd = [{'v': len(o[0]), 'f': len(o[5]), 'tag': o[6]} for o in O]; h = json.dumps(hd).encode(); h += b' ' * (-len(h) % 4); fo.write(np.uint32(len(h)).tobytes() + h)
            for p, n, uv, c, fur, f, _t in O: a = np.concatenate([p + shift, n, uv, np.clip(c, 0, 1), fur[:, None]], 1).astype('<f4'); fo.write(a.tobytes() + f.astype('<u4').tobytes())
        print(name, kind, 'tris', sum(len(o[5]) for o in O), 'height', round(float(np.ptp(pts[:, 1])), 2))
def spacedog():
    L = dict(fur='#8a4a35', dark='#5a2c22', light='#f7f3f0', ears='up', headsize=1.2, spots=.5, blaze=1); step = .006; J = {BONES['head']['head']: np.array([0, 5.55, .95])}; out, C = parts_dog(L, None, J, step); ex = lambda p: np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
    def suit(p): q = ex(p); d = cone(q, (0, .2, -.17), (0, .47, .04), .155, .132); d = su(d, cone(q, (0, .47, .04), (0, .57, .06), .10, .088), .04); d = su(d, cone(q, (.075, .43, .09), (.08, .09, .125), .058, .044), .03); d = su(d, ell(q, (.135, .15, -.10), (.075, .125, .15)), .03); d = su(d, cone(q, (.15, .06, -.06), (.155, .05, .08), .05, .042), .03); return d + .0022 * np.sin(q[..., 1] * 95) * (q[..., 1] < .42) * (q[..., 2] > .03) * (q[..., 0] > .03)
    v, f, n = mesh(suit, (-.26, -.01, -.36), (.26, .66, .24), step); c = np.tile(hexc('#eeeaf2'), (len(v), 1)); band = (np.abs(v[:, 1] - .30) < .012) | (np.abs(v[:, 1] - .10) < .008); c[band] = hexc('#8f74dd'); pt = (np.abs(v[:, 0] - .055) < .04) & (np.abs(v[:, 1] - .44) < .026) & (v[:, 2] > .08); c[pt] = hexc('#e8622c'); out.append((v, f, n, c, np.zeros(len(v)), 'white', 'head'))
    v, f, n = mesh(lambda p: np.hypot(np.hypot(p[..., 0], p[..., 2] - .065) - .098, (p[..., 1] - .565) - .25 * (p[..., 2] - .065) * 0) - .021, (-.14, .53, -.07), (.14, .60, .2), step); out.append((v, f, n, np.tile(hexc('#a48cf0'), (len(v), 1)), np.zeros(len(v)), 'white', 'head'))
    for x, z in ((.08, .145), (.155, .10)):
        for s in (-1, 1): v, f, n = mesh(lambda p: min_all([ell(p, (0, .032, 0), (.042, .032, .062))] + [ell(p, (k, .022, .05), (.015, .02, .024)) for k in (-.024, 0, .024)], .008), (-.06, -.01, -.08), (.06, .08, .09), step); v[:, 1] = np.maximum(v[:, 1], 0); out.append((v + [s * x, 0, z], f, n, np.tile(hexc('#ffffff'), (len(v), 1)), np.full(len(v), .3), 'white', 'head'))
    Image.new('RGBA', (512, 512), 'white').save(f'{OUT}/spacedog.png'); at = Image.open(f'{OUT}/spacedog.png'); at.paste(eye_tex('#5b8fd0').resize((128, 128)), (0, 0)); at.save(f'{OUT}/spacedog.png'); O = []
    for v, f, n, c, fur, k, b in out: O.append((v, n, np.tile([[.9, .9]], (len(v), 1)) if k == 'white' else np.clip(np.stack([k[1][:, 0], 1 - k[1][:, 1]], 1), .01, .99) * .25, c, fur, f, 'clay' if len(v) > 700 else 'small'))
    hd = [{'v': len(o[0]), 'f': len(o[5]), 'tag': o[6]} for o in O]; h = json.dumps(hd).encode(); h += b' ' * (-len(h) % 4)
    with open(f'{OUT}/spacedog-sit.raw', 'wb') as fo:
        fo.write(np.uint32(len(h)).tobytes() + h); [fo.write(np.concatenate([p, n, uv, np.clip(c, 0, 1), fur[:, None]], 1).astype('<f4').tobytes() + f.astype('<u4').tobytes()) for p, n, uv, c, fur, f, _ in O]
    print('spacedog')
if not ONLY or 'spacedog' in ONLY: spacedog()
for n, L in LOOKS.items():
    if not ONLY or n in ONLY: make(n, L)
