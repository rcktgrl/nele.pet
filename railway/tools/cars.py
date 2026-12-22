"""Car bodies from their real silhouettes: side view, plan view and cross-sections joined into one smooth shell, details painted on in the shell's own coordinates.
   python cars.py OUT   writes car-*.raw (for pack.mjs), car-*.png (colours, alpha = where the paint colour goes) and car-*-m.png (R gloss, G lamp, B hole)"""
import sys, json
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator as PI
OUT = sys.argv[1]; cv = lambda *p: PI(*zip(*p))
CARS = {
 'tesla': dict(L=4.75, wb=2.89, fx=.90, R=.355, W=.96, zr=.60, top=cv((0,.56),(.05,.70),(.3,.86),(.8,.985),(1.22,1.07),(1.7,1.345),(2.2,1.555),(2.7,1.62),(3.3,1.575),(3.9,1.40),(4.38,1.19),(4.56,1.135),(4.68,.98),(4.75,.78)), belt=cv((0,.54),(.1,.67),(.5,.86),(1.2,.965),(2.5,1.0),(3.8,1.06),(4.45,1.07),(4.65,.95),(4.75,.77)), bot=cv((0,.36),(.25,.21),(4.3,.21),(4.75,.42)), wid=cv((0,.60),(.06,.72),(.22,.83),(.6,.92),(1.2,.95),(2.5,.96),(4.0,.945),(4.45,.88),(4.68,.77),(4.75,.66)),
   screen=(1.27,2.06), roof=(2.12,3.42), rear=(3.5,4.42), side=(1.52,4.06), pillars=(2.68,3.62), doors=(1.36,2.70,3.72), clad=.33, front='tesla'),
 'golf': dict(L=4.25, wb=2.62, fx=.86, R=.315, W=.89, zr=.60, top=cv((0,.58),(.05,.76),(.3,.86),(.9,.965),(1.12,1.0),(1.75,1.37),(2.05,1.455),(2.6,1.47),(3.5,1.425),(3.72,1.37),(4.02,1.02),(4.2,.9),(4.25,.72)), belt=cv((0,.56),(.08,.72),(.5,.83),(1.1,.92),(2.5,.94),(3.7,.98),(4.05,.95),(4.25,.71)), bot=cv((0,.32),(.2,.19),(3.9,.19),(4.25,.36)), wid=cv((0,.66),(.06,.76),(.25,.84),(.7,.875),(2.2,.89),(3.6,.875),(4.05,.82),(4.2,.76),(4.25,.7)),
   screen=(1.17,1.78), roof=None, rear=(3.74,4.0), side=(1.38,3.62), pillars=(2.28,3.18), doors=(1.22,2.30,3.24), clad=.27, front='golf'),
 'miata': dict(L=3.96, wb=2.265, fx=.80, R=.29, W=.8375, zr=.70, top=cv((0,.44),(.05,.55),(.3,.685),(.8,.785),(1.3,.845),(1.6,.855),(2.6,.85),(3.2,.835),(3.7,.765),(3.9,.65),(3.96,.52)), belt=cv((0,.42),(.08,.535),(.5,.665),(1.2,.765),(2.4,.80),(3.2,.79),(3.75,.70),(3.96,.50)), bot=cv((0,.30),(.2,.17),(3.7,.17),(3.96,.32)), wid=cv((0,.48),(.05,.6),(.2,.72),(.5,.80),(.9,.83),(2.0,.8375),(3.1,.835),(3.6,.76),(3.88,.62),(3.96,.5)),
   screen=None, roof=None, rear=None, side=None, pillars=(), doors=(1.43,2.42), clad=.0, front='miata', open=(1.5,2.62)) }
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
def section(c, x):
    """control points of the half section (z, y) at x: under the floor, sill, belly, belt, window, roof edge, middle"""
    t, b, o, w = c['top'](x), c['belt'](x), c['bot'](x), c['wid'](x); b = np.minimum(b, t - .012); cab = np.clip((t - b) / .5, 0, 1) ** .7; zr = w * .86 * (1 - cab) + np.minimum(c['zr'], w * .8) * cab; e = t - .018 - .05 * cab; m = lambda a, d, k: a + (d - a) * k
    return np.stack([np.stack(p, -1) for p in [(0 * w, o), (w * .55, o), (w * .88, o + .005), (w * .965, o + .06), (w * .99, m(o, b, .38)), (w, m(o, b, .68)), (w * .985, m(o, b, .90)), (w * .955, b), (m(w * .955, zr, .52) + .022 * cab, m(b, e, .52)), (zr, e), (zr * .82, m(e, t, .72)), (zr * .45, m(e, t, .96)), (0 * w, t)]], -2)
KN = np.array([0, .07, .13, .17, .26, .36, .44, .49, .61, .73, .79, .89, 1.]); BELT, EDGE = .49, .73
def surf(c, x, v): return PI(KN, section(c, np.atleast_1d(x)), axis=1)(v)  # (stations, v, 2)
def bake(n, c):
    L = c['L']; e = np.array([0, .004, .015, .035, .065, .11]); xs = np.r_[e, np.linspace(.17, L - .17, 84), L - e[::-1]]; vs = np.unique(np.r_[np.linspace(0, 1, 45), KN]); G = surf(c, xs, vs); nx, nv = len(xs), len(vs); P = np.zeros((nx, nv, 3)); P[..., 0] = L / 2 - xs[:, None]; P[..., 1] = G[..., 1]; P[..., 2] = G[..., 0]
    T = 1024; U = (np.arange(T) + .5) / T; X = U * L; tex = surf(c, X, U); Z, YY = tex[..., 0].T, tex[..., 1].T; XX = np.broadcast_to(X, (T, T)); VV = np.broadcast_to(U[:, None], (T, T)); col = np.ones((T, T, 4)); mk = np.zeros((T, T, 3)); mk[..., 0] = .85
    def put(m, h, gloss=.5, lamp=0): col[m, :3] = hexc(h); col[m, 3] = 0; mk[m, 0] = gloss; mk[m, 1] = lamp
    def seam(m): col[m, :3] *= .22; mk[m, 0] = .2
    side = (VV > .13) & (VV < BELT); up = VV > EDGE; win = (VV > BELT + .012) & (VV < EDGE - .022); sl = (YY - .95) # pillars lean
    if c['clad']: put((YY < c['clad']) | (np.abs(np.hypot(XX - c['fx'], YY - c['R']) - c['R'] - .045) < .03) & side & (n == 'tesla'), '#17171b', .25)
    put(VV < .12, '#121215', .1); seam(np.abs(YY - c['belt'](XX) + .16 + .03 * (XX / L)) < .0035 * (side & (XX > .9) & (XX < L - .5)))
    if c['side']:
        a, b = c['side']; put(win & (XX > a + 1.05 * sl) & (XX < b - .95 * sl), '#0d1116', 1.)
        for p in c['pillars']: put(win & (np.abs(XX - p - .12 * sl) < .034), '#121216', .7)
        put((np.abs(VV - BELT - .006) < .005) & (XX > a - .15) & (XX < b + .1), '#1b1b20' if n == 'tesla' else '#101014', .8)
    if c['screen']: a, b = c['screen']; put((VV > EDGE + .006) & (XX > a + .05 * (1 - VV) / .27) & (XX < b), '#0b0f14', 1.); put((VV > EDGE + .02) & (XX > a - .07) & (XX < a + .012), '#141418', .2)
    if c['roof']: a, b = c['roof']; put((VV > EDGE + .012) & (XX > a) & (XX < b), '#0b0d13', 1.)
    if c['rear']: a, b = c['rear']; put((VV > EDGE + .012) & (XX > a) & (XX < b), '#0b0f14', 1.)
    for i, d in enumerate(c['doors']):
        lean = -.10 * np.clip(YY - .8, 0, 1) if i == 0 else .10 * np.clip(YY - .9, 0, 1) - .22 * np.clip(.62 - YY, 0, 1) * (i == len(c['doors']) - 1) * (n != 'miata'); seam(side & (YY > c['bot'](XX) + .13) & (np.abs(XX - d - lean) < .0045))
        if i < len(c['doors']) - 1 or n == 'miata' and i == 0: hx = c['doors'][i + 1] - .17; hy = c['belt'](hx) - .115; put(side & (np.abs(XX - hx) < .085) & (np.abs(YY - hy) < .011), '#c9ccd2' if n != 'golf' else '#26262b', .9)
    seam(side & (np.abs(YY - c['bot'](XX) - .13) < .0035) & (XX > c['doors'][0] - .1) & (XX < c['doors'][-1])); bon = (.22, c['screen'][0] - .08 if c['screen'] else 1.36); seam((np.abs(Z - c['wid'](XX) * .80) < .0045) & (VV > .5) & (XX > bon[0]) & (XX < bon[1]) | (np.abs(XX - bon[0]) < .004) & (Z < c['wid'](XX) * .8) & (VV > .5)); tl = c['rear'][1] + .06 if c['rear'] else 3.0; seam((np.abs(XX - tl) < .004) & up)
    f = c['front']; k = Z; m = None
    if f == 'tesla':
        h = (XX < .52) & (YY > .665 + .24 * XX) & (YY < .725 + .23 * XX) & (k > .47); put(h, '#23282f', 1.); put(h & (np.abs(YY - .695 - .235 * XX) < .014), '#eef4fa', 1., .5); put((XX < .2) & (YY > .40) & (YY < .47) & (k < .5), '#0d0d10', .2); t = (XX > 4.22) & (YY > .93) & (YY < 1.0) & (k > .33); put(t, '#a5121b', 1., .5); put(t & (np.abs(YY - .965) < .008), '#ff5a55', 1., 1.); put((XX > 4.4) & (YY < .56), '#17171b', .25)
    if f == 'golf':
        h = (XX < .42) & (YY > .60) & (YY < .725 + .1 * XX) & (k > .42); put(h, '#cfd6dc', 1., .35); put(h & (np.hypot((k - .57), YY - .665) > .05) & (XX < .2), '#4b5158', 1.); put((XX < .16) & (YY > .62) & (YY < .69) & (k < .42), '#121216', .4); put((XX < .2) & (YY > .36) & (YY < .46) & (k < .62), '#0e0e11', .2); put((XX < .3) & (np.abs(YY - .54) < .012), '#1a1a1e', .3); t = (XX > 3.93) & (YY > .70) & (YY < .90) & (k > .56); put(t, '#9c1018', 1., .55); put(t & (YY < .77) & (k > .62), '#e6dcd2', 1.); put((XX > 3.95) & (np.abs(YY - .52) < .012), '#1a1a1e', .3)
    if f == 'miata':
        put((XX < .25) & (((k / .43) ** 2 + ((YY - .375) / .065) ** 2) < 1), '#0b0b0d', .1); o = (XX < .4) & (np.abs(YY - .475 - .1 * XX) < .028) & (k > .47); put(o, '#f0a23a', 1., .15); put(o & (k < .60), '#e9e9e4', 1., .2); u = (XX > .30) & (XX < .62) & (np.abs(k - .555) < .135) & (VV > .5); ed = u & ~((XX > .306) & (XX < .614) & (np.abs(k - .555) < .129)); seam(ed); t = (XX > 3.72) & (((k - .50) / .17) ** 2 + ((YY - .60) / .062) ** 2 < 1); put(t, '#b0141c', 1., .55); put(t & (((k - .44) / .055) ** 2 + ((YY - .60) / .036) ** 2 < 1), '#efe6da', 1.); a, b = c['open']; r = .1; hole = (XX > a) & (XX < b) & (k < .60 + .0 * XX) & (VV > .5); mk[hole, 2] = 1; put((XX > a - .025) & (XX < b + .03) & (k < .625) & (VV > .5) & ~hole, '#141417', .3); put((XX > b + .03) & (XX < b + .36) & (k < .60) & (VV > .5), '#1c1a1c', .05); put((np.abs(XX - 3.45) < 0), '#000000')
    for q, ph in ((XX < .1, .50 if f != 'miata' else .30), (XX > L - .1, .62 if f == 'tesla' else .60 if f == 'golf' else .44)): put(q & (np.abs(YY - ph) < .055) & (k < .26), '#f2f2ee', .5); put(q & (np.abs(YY - ph) < .028) & (k < .2) & (np.sin(k * 150) > -.1), '#17171b', .4)
    for wx in (c['fx'], c['fx'] + c['wb']): d = np.hypot(XX - wx, YY - c['R']); s = (VV > .02) & (VV < BELT); mk[s & (d < c['R'] + .055), 2] = 1; col[s & (d >= c['R'] + .055) & (d < c['R'] + .066), :3] *= .45
    s = .5 + .5 * np.clip((YY - .15) / .35, 0, 1); col[..., :3] *= (.75 + .25 * s)[..., None]; img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')); img(col).save(f'{OUT}/car-{n}.png'); img(mk).save(f'{OUT}/car-{n}-m.png')
    V, UV, F = [], [], []
    for sgn in (1, -1):
        b = len(V) * nx * nv; q = P * [1, 1, sgn]; V.append(q.reshape(-1, 3)); UV.append(np.stack(np.broadcast_arrays(xs[:, None] / L, vs[None]), -1).reshape(-1, 2)); i, j = np.meshgrid(np.arange(nx - 1), np.arange(nv - 1), indexing='ij'); a = (i * nv + j).ravel() + b; quad = np.concatenate([np.stack([a, a + nv, a + nv + 1], 1), np.stack([a, a + nv + 1, a + 1], 1)]); F.append(quad if sgn < 0 else quad[:, ::-1])
    V, UV, F = np.concatenate(V), np.concatenate(UV), np.concatenate(F); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); key = np.round(V * 5000).astype(int); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); N = np.zeros((inv.max() + 1, 3)); [np.add.at(N, inv[F[:, i]], fn) for i in range(3)]; N = N[inv]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; ctr = V - [0, .6, 0]
    if (np.sum(N * ctr, 1) < 0).mean() > .5: F = F[:, ::-1]; N = -N
    for x in (0, nx - 1): # nose and tail are closed with a flat lid
        for sgn, off in ((1, 0), (-1, nx * nv)): r = np.arange(nv) + x * nv + off; lid = np.array([[r[i], r[i + 1], r[0]] for i in range(1, nv - 1)]); cr = np.cross(V[lid[:, 1]] - V[lid[:, 0]], V[lid[:, 2]] - V[lid[:, 0]])[:, 0].sum(); want = 1 if x == 0 else -1; F = np.concatenate([F, lid if cr * want > 0 else lid[:, ::-1]])
    a = np.concatenate([V, N, UV, np.ones((len(V), 3)), np.zeros((len(V), 1))], 1).astype('<f4'); h = json.dumps([{'v': len(V), 'f': len(F), 'tag': 'car'}]).encode(); h += b' ' * (-len(h) % 4); open(f'{OUT}/car-{n}.raw', 'wb').write(np.uint32(len(h)).tobytes() + h + a.tobytes() + F.astype('<u4').tobytes()); print(n, len(F))
for n, c in CARS.items(): bake(n, c)
