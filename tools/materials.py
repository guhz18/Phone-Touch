"""Bake the surface photographs and their co-registered relief maps, without external assets."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, zoom

OUT = Path(__file__).resolve().parents[1] / 'assets'
N = 1024
Y, X = np.indices((N, N), dtype=np.float32)
pi = np.pi
rng = None


def saturate(x):
    return np.clip(x, 0, 1)


def rgb(*channels):
    return np.stack(np.broadcast_arrays(*channels), axis=-1)


def mul(v, color):
    return v[..., None] * np.array(color, dtype=np.float32)


def noise(scale, stretch=1):
    w, h = max(3, round(N/scale)), max(3, round(N/(scale*stretch)))
    a = rng.standard_normal((h, w), dtype=np.float32)
    return zoom(a, (N/h, N/w), order=3, mode='reflect')


def warp(a, x, y):
    return map_coordinates(a, [y, x], order=1, mode='reflect')


def fbm(start, steps, gain=.58):
    return sum(noise(start/2**i)*gain**i for i in range(steps))


def normal(z):
    dy, dx = np.gradient(z)
    nz = 1/np.sqrt(1+dx**2+dy**2)
    return -dx*nz, -dy*nz, nz


def dot(n, direction):
    d = np.asarray(direction, dtype=np.float32)
    a, b, c = d/np.linalg.norm(d)
    x, y, z = n
    return saturate(x*a+y*b+z*c)


def shade(z, color, roughness, gloss, shadow=.55, light=(-.72, -.9, .6)):
    n = normal(z)
    key = dot(n, light)
    fill = dot(n, (1, .16, .48))
    half = np.asarray(light)/np.linalg.norm(light) + (0, 0, 1)
    spec = dot(n, half)**roughness
    rim = dot(n, (1, -.45, 1))**(roughness*.65)
    occ = np.ones_like(z)
    horizon = np.zeros_like(z)
    for step in (2, 5, 10, 23, 52):
        occ *= saturate(1+shadow*(z-gaussian_filter(z, step*.55))/step)
        horizon = np.maximum(horizon, (warp(z, X+light[0]*step, Y+light[1]*step)-z)/step)
    vis = .18+.82*saturate(1.25-horizon*.86)
    lum = (.30 + .86*key*vis + .24*fill)*occ
    shine = (spec*vis+.36*rim)*gloss*occ
    return color*lum[..., None] + mul(shine, (255, 252, 242))


def basalt():
    # Broken edges, eroded plateaus and small vesicles. All relief is in image pixels.
    x = X + 9*fbm(51, 5, .48)
    y = Y + 9*fbm(54, 5, .48)
    z = warp(fbm(153, 5, .52), x, y)*22
    for scale, amp in [(118, 18), (51, 9), (24, 4), (8, 1.4)]:
        a = warp(noise(scale), x, y)
        z += amp * (np.abs(a)**.64 - .62)
    # Narrow fracture lines dividing sheets of rock.
    for scale in (177, 96):
        seam = warp(noise(scale), x, y)
        z += 12*np.tanh(seam*6)-8*np.exp(-26*np.abs(seam))
    z += 1.65*fbm(9, 4, .69)
    pits = np.maximum(noise(5.6) + noise(2.5)*.32 - 1.12, 0)
    z -= 3.1*np.sqrt(pits)
    z = gaussian_filter(z, .78)
    fine = noise(1)
    albedo = saturate(.66 + fbm(61, 5)*.094 + fine*.068 + z*.002 - pits*.16)
    color = mul(albedo, (144, 149, 156))
    return z, shade(z + fine*.28, color, 10, .38, .7, (-.72, -.84, .55))


def glass_light(z, low, mid, high, phase=0):
    # A curved reflective surface under long rectangular soft boxes.
    nx, ny, nz = normal(z)
    u = 2*nx*nz + .28*X/N
    v = 2*ny*nz + .3*Y/N
    f = .82*u+.65*v
    k = saturate(.47+.40*np.sin(f*4 + phase) + .14*np.sin(5*ny-1.2))
    b = saturate(.36+.38*np.cos(4.6*v+1.4+phase)+.16*u)
    color = mul(1-k, low) + mul(k, mid)
    color = color*(1-b[..., None]) + mul(b, high)
    ref = (.65*np.exp(-((f+.22)*10)**2) + .72*np.exp(-((f-.81)*28)**2)
           + .58*np.exp(-((u-.68+v*.13)*8)**2)*saturate(v+.45)
           + .65*np.exp(-((f-.56)*8)**2)*saturate(.51-u)
           + .19*np.exp(-((f+.31)*38)**2))
    return color + mul(ref, (255, 253, 245))


def ice():
    t = (X*.65+Y)*.012 + 1.35*np.sin(X*.006-.003*Y)
    z = 11*np.sin(t) + 24*np.sin(.56*t+.55) + 6*noise(294)
    return z, glass_light(z, (18, 47, 104), (112, 182, 245), (203, 233, 254), 2.8)


def amber():
    a = fbm(170, 4, .32)
    z = np.tanh(a*.84)*37+6*noise(74)
    # Rounded, partly submerged air bubbles with a bright meniscus.
    for _ in range(138):
        xx, yy = rng.integers(0, N, 2)
        r = rng.uniform(3, 26) if rng.random()<.88 else rng.uniform(29, 70)
        right = int(r*1.6)
        s = np.s_[max(0, yy-right):yy+right, max(0, xx-right):xx+right]
        d = np.hypot(X[s]-xx, Y[s]-yy)/r
        z[s] += r*(.41*saturate(1-d*d)**1.38-.038*np.exp(-((d-1)*7)**2))
    z = gaussian_filter(z, 1.05)
    nx, ny, nz = normal(z)
    color = glass_light(z, (92, 22, 2), (231, 86, 5), (255, 169, 17), .45)
    c = saturate((1-nz)*1.3 + .42*nx+.35*ny)
    color += mul(c, (92, 71, 4))
    return z, color


def velvet():
    u = X*.936 + Y*.353
    v = Y*.936 - X*.353
    fuzz = noise(1.45)
    w = u + 1.8*noise(106) + .42*noise(4) + .63*fuzz
    ridge = (.5-.5*np.cos(2*pi*w/48))**.55
    z = 15*ridge + .28*fbm(4, 3) + .32*fuzz + 3*noise(121)
    nap = warp(noise(1.5, 2), u, v)*.14 + .09*fuzz
    color = mul(.7+.2*ridge+nap, (217, 111, 112))
    return z, shade(gaussian_filter(z, .7), color, 13, .2, .74, (-1, -.2, .68)) + mul(nap, (53, 46, 42))


def weave():
    u = .795*X+.607*Y+noise(80)
    v = .795*Y-.607*X+noise(74)
    w = 48
    a, b = u/w, v/w
    cross = (np.floor(a)+np.floor(b)) % 2 == 0
    s, t = np.where(cross, a, b), np.where(cross, b, a)
    long_axis = np.sin(pi*(s%1))
    bundle = np.sin(pi*(t%1))**.44
    thread = np.cos(2*pi*(t*10+.05*noise(12)))
    z = 6.5*bundle + 5*long_axis + .4*thread + .13*noise(1.2)
    color = mul((.3+.59*cross+.18*thread)*(.6+.4*long_axis), (94, 104, 116))
    return z, shade(gaussian_filter(z, .62), color, 12, .46, .88)


def water():
    x, y = X-435, (Y-460)*1.23
    d = np.sqrt(x*x+y*y+160) + noise(180)*6
    z = 8*np.sin(.059*d)*np.exp(-d/470) + 3*np.cos(d*.077) + 4*noise(216)
    return z, glass_light(z, (4, 62, 83), (10, 159, 164), (147, 240, 218), .36)


def walnut():
    u = .87*X-.49*Y
    v = .49*X+.87*Y
    radial = np.sqrt((u-340)**2 + ((v-621)*.20)**2)
    u = radial + u*.61+noise(145)*6 + noise(36)*1.6
    grain = warp(noise(3, 27), u, v)
    ring = (.5+.5*np.sin(u*.212+grain*.53))**4
    g = warp(noise(1.4, 12), u, v)
    pore = saturate(1.6*(g-1.06))
    z = -.98*pore-.74*ring + .35*grain + 1.5*noise(173)+.27*g
    base = .75 + .106*grain-.22*ring + .055*g-.32*pore+.035*noise(1)
    color = mul(base, (202, 118, 64)) + mul(base**2, (7, 34, 38))
    return z, shade(z, color, 36, .18, .52)


def dots():
    u = (.97*X+.243*Y)/97
    v = (.97*Y-.243*X)/97
    r = np.hypot(u%1-.5, v%1-.5)
    z = 20*saturate(1-(r/.364)**2)**.7
    z = gaussian_filter(z, 2.4)
    color = mul(.83+.001*z+.035*noise(1), (152, 174, 240))
    return z, shade(z+noise(1)*.072, color, 17, .34, .81, (-.8, -.85, .66))


def bake(index, fn):
    global rng
    rng = np.random.default_rng(17+index)
    z, photo = fn()
    low, high = np.percentile(z, [.3, 99.7])
    # Physical relief relative to the tallest specimen. Reflective glass only
    # needs a shallow displacement to produce the same visible soft-box sweep.
    relief = {basalt:1., ice:.08, amber:.95, velvet:.62, weave:.74,
              water:.79, walnut:.36, dots:1.}[fn]
    depth = (255*relief*saturate((z-low)/(high-low))).astype('uint8')
    img = Image.fromarray(np.clip(photo, 0, 255).astype('uint8'))
    side = 912 if fn == basalt else 800
    img = img.resize((side, side), Image.Resampling.LANCZOS)
    img.save(OUT / (fn.__name__ + '.webp'), quality=75, method=5)
    height = Image.fromarray(depth).resize((320, 320), Image.Resampling.LANCZOS)
    height.save(OUT / (fn.__name__ + '.height.webp'), lossless=True, method=5)
    print(fn.__name__, flush=True)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    for i, fn in enumerate([basalt, ice, amber, velvet, weave, water, walnut, dots]):
        if len(sys.argv)==1 or fn.__name__ in sys.argv[1:]:
            bake(i, fn)
