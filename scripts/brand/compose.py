"""Makes the pictures of the website from the 3D drawings: python scripts/brand/compose.py <folder with the PNG files>"""
import sys, numpy as np
from pathlib import Path
from PIL import Image, ImageFilter
SRC, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[2] / 'apps/web/public/brand'
rng = np.random.default_rng(3)
def cut(name, size, pad=.02):
    im = Image.open(SRC / f'{name}.png').convert('RGBA'); a = np.asarray(im)[..., 3]; ys, xs = np.where(a > 8)
    im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)); im = im.filter(ImageFilter.GaussianBlur(.5)); im.thumbnail((round(size * (1 - 2 * pad)),) * 2, Image.LANCZOS); return im
def square(name, size, folder='gifts'):
    im = cut(name, size); c = Image.new('RGBA', (size, size)); c.paste(im, ((size - im.width) // 2, (size - im.height) // 2)); return c
def clouds(w, h):
    r = h / w * 3.2
    f = np.zeros((h, w))
    for k in range(2, 7):
        n = Image.fromarray(rng.random((max(2, round(2**k * r)) + 2, 2**k + 2)).astype('float32')).resize((w, h), Image.BICUBIC); f += np.asarray(n) / 2**(k * .75)
    f = (f - f.min()) / (f.max() - f.min()); return f
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def scene(w, h, steel, plant_w, plant_x, ground):
    y, x = np.mgrid[0:h, 0:w]; v, u = y / h, x / w; g = ground / h
    top, mid, low = (np.array(c, float) for c in ((3, 22, 62), (10, 62, 140), (28, 92, 168)))
    t = smooth(v, 0, g)[..., None]; im = top * (1 - t) + mid * t
    # Last daylight behind the plant.
    cx = (plant_x + plant_w * .42) / w; d = np.exp(-(((u - cx) * w / h) / .5)**2 - ((v - g) / .2)**2)[..., None]
    im = im * (1 - d * .85) + np.array((236, 176, 146)) * d * .85
    c = (clouds(w, h) * np.exp(-(((u - cx) * w / h) / .75)**2 - ((v - g + .16) / .2)**2))[..., None]; im += (np.array((225, 200, 205)) - im) * np.clip(c * 1.5 - .35, 0, 1) * .7
    # A broad band of light, as in polished steel.
    band = smooth(u * w / h * .8 + v, .15, .9) * (1 - smooth(u * w / h * .8 + v, .95, 1.35)); im += (np.array((20, 96, 200)) - im) * (band * .22)[..., None]
    ground_c = np.array((6, 38, 92)) * (1 - smooth(v, g, 1))[..., None] + np.array((2, 18, 54)) * smooth(v, g, 1)[..., None]
    im = np.where((v > g)[..., None], ground_c, im)
    im = Image.fromarray(np.clip(im, 0, 255).astype('uint8')).convert('RGBA')
    p = Image.open(SRC / 'plant.png').convert('RGBA'); a = np.asarray(p)[..., 3]; ys = np.where(a.max(1) > 8)[0]; p = p.crop((0, ys.min(), p.width, ys.max() + 1)); p = p.resize((plant_w, round(p.height * plant_w / p.width)), Image.LANCZOS)
    q = np.asarray(p).astype(float).copy(); lum = q[..., :3].max(-1); lit = smooth(q[..., 0], 120, 200)[..., None]; q[..., :3] = q[..., :3] * (1 - lit) + np.array((226, 160, 92)) * lit
    # Haze: far things take the colour of the air.
    fog = np.array((46, 92, 158)); depth = np.linspace(.35, .7, q.shape[0])[:, None, None]; q[..., :3] = q[..., :3] * (1 - depth * (1 - lit)) + fog * depth * (1 - lit)
    e = np.linspace(0, 1, plant_w); q[..., 3] *= 1 - smooth(e, .72, 1); 
    p = Image.fromarray(np.clip(q, 0, 255).astype('uint8'), 'RGBA'); glow = q.copy(); glow[..., 3] *= lit[..., 0]; glow = Image.fromarray(np.clip(glow, 0, 255).astype('uint8'), 'RGBA')
    y0 = ground - p.height; im.alpha_composite(p, (max(0, plant_x), y0), (max(0, -plant_x), 0))
    lay = Image.new('RGBA', (w, h)); lay.alpha_composite(glow, (max(0, plant_x), y0), (max(0, -plant_x), 0)); l = np.asarray(lay).astype(float); l = np.dstack([l[..., :3] * l[..., 3:] / 255, l[..., 3]])
    l = np.asarray(Image.fromarray(np.clip(l[..., :3], 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(w / 260))).astype(float)
    im = np.clip(np.asarray(im.convert('RGB')).astype(float) + l * .8, 0, 255)
    # Mist over the ground.
    m = np.exp(-((v - g) / .035)**2)[..., None] * .5; im = im * (1 - m) + np.array((60, 112, 180)) * m
    s = np.asarray(Image.open(SRC / f'{steel}.png').convert('RGBA').filter(ImageFilter.GaussianBlur(.6)).resize((w, h), Image.LANCZOS)).astype(float); a = s[..., 3:] / 255; s = s[..., :3]
    grey = s.mean(-1, keepdims=True); s = s * .62 + grey * np.array((.88, 1, 1.18)) * .38
    s = 255 * (s / 255)**1.45 * (.92 - .3 * smooth(v, .75, 1)[..., None]) * (.62 + .38 * np.abs(u - .5)[..., None] * 2) 
    im = im * (1 - a) + (s + np.array((0, 8, 26))) * a
    im += rng.normal(0, 1.1, (h, w, 1))
    return Image.fromarray(np.clip(im, 0, 255).astype('uint8'))
if __name__ == '__main__':
    (OUT / 'gifts').mkdir(parents=True, exist_ok=True)
    wide = scene(1920, 1080, 'steel-wide', 1080, -190, 640); tall = scene(900, 1760, 'steel-tall', 1000, -330, 1120)
    wide.save(OUT / 'scene-wide.webp', quality=74, method=6); tall.resize((780, 1525), Image.LANCZOS).save(OUT / 'scene-tall.webp', quality=70, method=6)
    for n in 'chocolate boxes bag bottle cap mug polo tape toolbox umbrella'.split():
        if (SRC / f'{n}.png').exists(): square(n, 480).save(OUT / f'gifts/{n}.webp', quality=84, method=6)
    square('gift', 480).save(OUT / 'gift.webp', quality=84, method=6)
    cut('podium', 1100, 0).save(OUT / 'podium.webp', quality=82, method=6)
    # The gifts together, for posters and link previews.
    row = Image.new('RGBA', (1300, 470)); base = 452
    for n, size, x in (('umbrella', 400, 20), ('bottle', 330, 1090), ('bag', 330, 300), ('polo', 300, 860), ('toolbox', 290, 165), ('cap', 250, 960), ('boxes', 330, 520), ('mug', 190, 455), ('tape', 210, 790), ('chocolate', 250, 20)):
        im = cut(n, size, 0); row.alpha_composite(im, (x, base - im.height))
    row.save(OUT / 'poster-gifts.webp', quality=82, method=6)
    # The foot of the admin menu: rolled steel that fades into navy.
    w = np.asarray(wide.crop((1130, 480, 1610, 1080))).astype(float); f = smooth(np.linspace(0, 1, w.shape[0]), .15, .95)[:, None, None] * .55
    Image.fromarray((w * f + np.array((4, 23, 63)) * (1 - f)).astype('uint8')).save(OUT / 'side.webp', quality=72, method=6)
    for f in sorted(OUT.rglob('*.webp')): print(f.relative_to(OUT), Image.open(f).size, f'{f.stat().st_size // 1024} KB')
