import math, sys
from PIL import Image, ImageDraw, ImageFilter

S = 4  # supersample
W = 1200 * S

def hexrgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def gradient(c1, c2):
    a, b = hexrgb(c1), hexrgb(c2)
    small = Image.new('RGB', (256, 256))
    px = small.load()
    for y in range(256):
        for x in range(256):
            t = (x + y) / 510
            px[x, y] = tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
    return small.resize((W, W), Image.BICUBIC).convert('RGBA')

def star(cx, cy, r, inner=0.30, steps=120):
    # four-point star with softly curved sides
    pts = []
    for k in range(4):
        ang = -math.pi / 2 + k * math.pi / 2
        nxt = ang + math.pi / 2
        for s in range(steps):
            t = s / steps
            a = ang + (nxt - ang) * t
            # radius dips toward the middle of each side
            m = math.sin(math.pi * t)
            rad = r * (1 - m) + r * inner * m
            rad = r * ((1 - m) ** 2.2) + r * inner * (1 - (1 - m) ** 2.2)
            pts.append((cx + rad * math.cos(a), cy + rad * math.sin(a)))
    return pts

def make(bg1, bg2, block, block_soft, accent, out, shadow=(0, 0, 0, 70)):
    img = gradient(bg1, bg2)
    layer = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    u = S
    bw = 680 * u                      # stack width
    x0 = (W - bw) // 2 - 28 * u
    gap = 48 * u
    h1, h2, h3 = 195 * u, 138 * u, 138 * u
    total = h1 + h2 + h3 + 2 * gap
    y0 = (W - total) // 2 + 20 * u
    rad = 36 * u
    cx, cy, r = x0 + bw + 6 * u, y0 - 4 * u, 170 * u
    # cut an even gap around the star out of the blocks so it reads cleanly
    from PIL import ImageChops
    mask = Image.new('L', (W, W), 0)
    ImageDraw.Draw(mask).polygon(star(cx, cy, r), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(14 * u)).point(lambda v: 255 if v > 6 else 0)
    # soft drop shadow
    sh = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle([x0, y0 + 24 * u, x0 + bw, y0 + total + 24 * u], radius=rad, fill=shadow)
    sh = sh.filter(ImageFilter.GaussianBlur(40 * u))
    sh.putalpha(ImageChops.subtract(sh.getchannel('A'), mask))
    img = Image.alpha_composite(img, sh)
    # section 1: hero
    d.rounded_rectangle([x0, y0, x0 + bw, y0 + h1], radius=rad, fill=block)
    # section 2: two tiles
    y = y0 + h1 + gap
    half = (bw - gap) // 2
    d.rounded_rectangle([x0, y, x0 + half, y + h2], radius=rad, fill=block_soft)
    d.rounded_rectangle([x0 + half + gap, y, x0 + bw, y + h2], radius=rad, fill=block_soft)
    # section 3: wide strip
    y = y + h2 + gap
    d.rounded_rectangle([x0, y, x0 + bw, y + h3], radius=rad, fill=block_soft)
    alpha = layer.getchannel('A')
    layer.putalpha(ImageChops.subtract(alpha, mask))
    img = Image.alpha_composite(img, layer)
    st = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(st).polygon(star(cx, cy, r), fill=accent)
    img = Image.alpha_composite(img, st)
    final = img.convert('RGB').resize((1200, 1200), Image.LANCZOS)
    final.save(out, 'PNG', optimize=True)

variants = {
    'sectionova-icon-indigo': ('#2E1F8F', '#7C3AED', (255, 255, 255, 255), (255, 255, 255, 190), (251, 191, 36, 255)),
    'sectionova-icon-midnight': ('#0B1222', '#1E2A4A', (255, 255, 255, 255), (255, 255, 255, 200), (163, 230, 53, 255)),
    'sectionova-icon-coral': ('#E11D48', '#FB923C', (255, 255, 255, 255), (255, 255, 255, 195), (30, 27, 75, 255)),
}
outdir = sys.argv[1]
for name, v in variants.items():
    make(*v, out=f'{outdir}/{name}.png')
print('ok')
