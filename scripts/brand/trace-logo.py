"""Redraws the ARS logo picture as vectors: python scripts/brand/trace-logo.py
Reads the original picture and writes the logo, and the emblem (the A with the red blade) as SVG."""
import sys, numpy as np
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'documentation/brand/ars-green-steel-original.png'
OUT = ROOT / 'apps/web/public/brand'
BLUE, RED = '#0053a6', '#d8182d'

def contours(f):
    """Closed lines where the coverage f passes one half (marching squares)."""
    h, w = f.shape; nxt = {}
    cross = lambda a, b: (0.5 - a) / (b - a)
    for y, x in zip(*np.where(sum((f[i:h-1+i, j:w-1+j] > .5).astype(int) for i in (0, 1) for j in (0, 1)) % 4)):
        a, b, c, d = f[y, x], f[y, x+1], f[y+1, x+1], f[y+1, x]
        T, R, B, L = (('h', y, x), ('v', y, x+1), ('h', y+1, x), ('v', y, x))
        k = (a > .5) | (b > .5) << 1 | (c > .5) << 2 | (d > .5) << 3
        for s, e in {1: [(L, T)], 2: [(T, R)], 3: [(L, R)], 4: [(R, B)], 5: [(L, T), (R, B)], 6: [(T, B)], 7: [(L, B)], 8: [(B, L)], 9: [(B, T)], 10: [(T, R), (B, L)], 11: [(B, R)], 12: [(R, L)], 13: [(R, T)], 14: [(T, L)]}[int(k)]:
            nxt[s] = e
    def at(e):
        kind, y, x = e
        return (x + cross(f[y, x], f[y, x+1]), y) if kind == 'h' else (x, y + cross(f[y, x], f[y+1, x]))
    loops = []
    while nxt:
        s = next(iter(nxt)); loop = [s]; e = nxt.pop(s)
        while e != s: loop.append(e); e = nxt.pop(e)
        loops.append(np.array([at(e) for e in loop]))
    return loops

def fit(p, t1, t2, err, depth=0):
    """Schneider's curve fitting: as few cubic curves as keep within err."""
    d = np.linalg.norm(p[-1] - p[0]) / 3
    if len(p) < 3: return [(p[0], p[0] + t1 * d, p[-1] + t2 * d, p[-1])]
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; u /= u[-1]
    for _ in range(6):
        b = [(1-u)**3, 3*u*(1-u)**2, 3*u*u*(1-u), u**3]
        A1, A2 = b[1][:, None] * t1, b[2][:, None] * t2
        r = p - (b[0] + b[1])[:, None] * p[0] - (b[2] + b[3])[:, None] * p[-1]
        C = np.array([[np.sum(A1*A1), np.sum(A1*A2)], [np.sum(A1*A2), np.sum(A2*A2)]]); X = [np.sum(A1*r), np.sum(A2*r)]
        try: a1, a2 = np.linalg.solve(C, X)
        except np.linalg.LinAlgError: a1 = a2 = d
        if not (d * .05 < a1 < d * 4 and d * .05 < a2 < d * 4): a1 = a2 = d
        q = np.array([p[0], p[0] + t1*a1, p[-1] + t2*a2, p[-1]])
        c = sum(b[i][:, None] * q[i] for i in range(4)); e = np.sum((c - p)**2, axis=1)
        if e.max() < err**2: return [tuple(q)]
        d1 = 3 * sum(w[:, None] * (q[i+1] - q[i]) for i, w in enumerate([(1-u)**2, 2*u*(1-u), u*u]))
        d2 = 6 * sum(w[:, None] * (q[i+2] - 2*q[i+1] + q[i]) for i, w in enumerate([1-u, u]))
        den = np.sum(d1*d1, axis=1) + np.sum((c-p)*d2, axis=1); den[den == 0] = 1
        u = np.clip(u - np.sum((c-p)*d1, axis=1) / den, 0, 1)
        if np.any(np.diff(u) <= 0): u = np.linspace(0, 1, len(p))
    k = int(np.clip(np.argmax(e), 2, len(p) - 3)) if len(p) > 5 else len(p) // 2
    t = p[min(k+2, len(p)-1)] - p[max(k-2, 0)]; t = t / (np.linalg.norm(t) or 1)
    return fit(p[:k+1], t1, -t, err, depth+1) + fit(p[k:], t, t2, err, depth+1)

def outline(loop, err=.7):
    """Splits a line at its corners. Straight parts become straight lines, the others curves."""
    n = len(loop); s = 6
    a = np.roll(loop, s, 0) - loop; b = np.roll(loop, -s, 0) - loop
    turn = np.arccos(np.clip(-np.sum(a*b, 1) / np.linalg.norm(a, axis=1) / np.linalg.norm(b, axis=1), -1, 1))
    corners = [i for i in range(n) if turn[i] > .95 and turn[i] == max(turn[(i + j) % n] for j in range(-s, s+1))]
    if not corners: corners = [0]
    lines = []
    for i, c in enumerate(corners):
        e = corners[(i+1) % len(corners)]; m = (e - c) % n or n
        lines.append(loop[[(c + j) % n for j in range(m + 1)]])
    # The picture rounds every corner a little; meet the straight parts beside it instead.
    ends = []
    for i, p in enumerate(lines):
        q = lines[i-1]
        def side(r, start):
            r = r if start else r[::-1]; r = r[3:min(11, max(6, len(r)//2))]
            v = r[-1] - r[0]; return r[0], v / (np.linalg.norm(v) or 1)
        (o1, v1), (o2, v2) = side(q, False), side(p, True)
        M = np.array([v1, -v2]).T; c = p[0]
        if len(corners) > 1 and abs(np.linalg.det(M)) > .2:
            x = o1 + v1 * np.linalg.solve(M, o2 - o1)[0]
            if np.linalg.norm(x - p[0]) < 2.6: c = x
        ends.append(c)
    # Lines that are level or upright in the logo are exactly so here.
    for i in range(len(ends)):
        if len(ends) < 3: break
        a, b = np.array(ends[i], float), np.array(ends[(i+1) % len(ends)], float); v = np.abs(b - a)
        for k in (0, 1):
            if v[k] < 1.3 and v[1-k] > 8 and len(lines[i]) > 8: a[k] = b[k] = (a[k] + b[k]) / 2
        ends[i], ends[(i+1) % len(ends)] = a, b
    f = lambda v: f'{v[0]:.2f} {v[1]:.2f}'
    d = f'M{f(ends[0])}'
    for i, p in enumerate(lines):
        p = np.vstack([ends[i], p[3:-3] if len(p) > 9 else p[1:-1], ends[(i+1) % len(ends)]])
        v = p[-1] - p[0]; L = np.linalg.norm(v)
        if L > 0 and np.max(np.abs((p - p[0]) @ np.array([-v[1], v[0]]) / L)) < .45: d += f'L{f(p[-1])}'; continue
        if len(p) > 14:
            w = np.exp(-np.arange(-6, 7)**2 / 12); w /= w.sum()
            q = np.vstack([2*p[0] - p[6:0:-1], p, 2*p[-1] - p[-2:-8:-1]])
            p = np.array([np.convolve(q[:, c], w, 'valid') for c in (0, 1)]).T
        k = min(7, len(p) - 1); t1 = p[k] - p[0]; t2 = p[-1-k] - p[-1]
        for c in fit(p, t1/np.linalg.norm(t1), t2/np.linalg.norm(t2), err): d += f'C{f(c[1])} {f(c[2])} {f(c[3])}'
    return d + 'Z'

image = np.asarray(Image.open(SOURCE).convert('RGB')).astype(float) / 255
image = np.pad(image, ((3, 3), (3, 3), (0, 0)), constant_values=1)
rgb = lambda h: np.array([int(h[i:i+2], 16) / 255 for i in (1, 3, 5)])
solid = lambda pick: np.median(image[pick], axis=0)
r, g, b = image[..., 0], image[..., 1], image[..., 2]
blue, red = solid((r < .1) & (b > .5)), solid((r > .75) & (g < .25))
print('colours in the picture:', *(('#%02x%02x%02x' % tuple(int(round(v*255)) for v in c)) for c in (blue, red)))
# Each pixel is a mix of white, blue and red.
M = np.array([1 - blue, 1 - red]).T
mix = np.clip(np.linalg.lstsq(M, (1 - image).reshape(-1, 3).T, rcond=None)[0], 0, 1).reshape(2, *image.shape[:2])
size = lambda l: abs(np.sum(l[:, 0] * np.roll(l[:, 1], 1) - l[:, 1] * np.roll(l[:, 0], 1))) / 2
shapes = [[l for l in contours(m) if size(l) > 12] for m in mix]
paths = [[(l, outline(l)) for l in s] for s in shapes]
H, W = image.shape[:2]
svg = lambda box, body, extra='': f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}"{extra}>{body}</svg>\n'
draw = lambda ps, c: f'<path fill="{c}" fill-rule="evenodd" d="{"".join(p for _, p in ps)}"/>'
everything = np.vstack([l for s in shapes for l in s]); x0, y0 = everything.min(0); x1, y1 = everything.max(0)
box = f'{x0:.1f} {y0:.1f} {x1-x0:.1f} {y1-y0:.1f}'
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'ars-green-steel.svg').write_text(svg(box, draw(paths[0], BLUE) + draw(paths[1], RED), f' width="{x1-x0:.0f}" height="{y1-y0:.0f}"'), newline='\n')
# The emblem is what lies under or on the blade: the A in its parts.
blade = max(paths[1], key=lambda s: size(s[0])); bx1 = blade[0][:, 0].max()
top = [s for s in paths[0] if s[0][:, 1].max() < y0 + (y1-y0) * .74]
A = [s for s in top if s[0][:, 0].mean() < bx1 and s[0][:, 0].min() < x0 + (x1-x0) * .3]
print('A parts', len(A), 'blue shapes', len(paths[0]), 'red', len(paths[1]))
e = np.vstack([s[0] for s in A + paths[1]]); ex0, ey0 = e.min(0); ex1, ey1 = e.max(0)
(OUT / 'emblem.svg').write_text(svg(f'{ex0:.1f} {ey0:.1f} {ex1-ex0:.1f} {ey1-ey0:.1f}', draw(A, BLUE) + draw(paths[1], RED)), newline='\n')
# For dark grounds: the letters in white, the blade stays red.
for name in ('ars-green-steel', 'emblem'):
    (OUT / f'{name}-white.svg').write_text((OUT / f'{name}.svg').read_text().replace(BLUE, '#fff'), newline='\n')
