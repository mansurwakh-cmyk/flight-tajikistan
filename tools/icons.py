#!/usr/bin/env python3
"""Builds the app icons and launch images in assets/ and web/img/ from art/icon.png and art/splash.png."""
import os, shutil, sys
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
out = sys.argv[1] if len(sys.argv) > 1 else 'assets'
shutil.rmtree(out, ignore_errors=True)
os.makedirs(out)
NAVY = (10, 26, 54)

art = Image.open('art/icon.png').convert('RGB')
W = art.width
# the artwork has its own rounded gold frame on black: make the black corners transparent
mask = Image.new('L', (W * 4, W * 4), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, W * 4 - 1, W * 4 - 1], radius=int(W * 4 * 0.168), fill=255)
framed = art.convert('RGBA')
framed.putalpha(mask.resize((W, W), Image.LANCZOS))

def layer(canvas, scale, background=None, circle=False):
    c = Image.new('RGBA', (canvas * 4, canvas * 4), (0, 0, 0, 0))
    d = ImageDraw.Draw(c)
    if background:
        box = [0, 0, canvas * 4 - 1, canvas * 4 - 1]
        d.ellipse(box, fill=background) if circle else d.rectangle(box, fill=background)
    s = round(canvas * 4 * scale)
    a = framed.resize((s, s), Image.LANCZOS)
    c.alpha_composite(a, ((canvas * 4 - s) // 2,) * 2)
    return c.resize((canvas, canvas), Image.LANCZOS)

# iOS masks the icon itself and allows no transparency; 96% keeps the gold frame inside its corners
layer(1024, 0.96, NAVY + (255,)).convert('RGB').save(f'{out}/icon-1024.png', optimize=True)
for dpi, s in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    layer(s, 1.0).save(f'{out}/ic_launcher-{dpi}.png', optimize=True)
    layer(s, 0.8, NAVY + (255,), True).save(f'{out}/ic_round-{dpi}.png', optimize=True)
    layer(round(s * 2.25), 60 / 108).save(f'{out}/ic_foreground-{dpi}.png', optimize=True)  # adaptive icon safe zone

pic = Image.open('art/splash.png').convert('RGB')

def cover(w, h):
    k = max(w / pic.width, h / pic.height)
    im = pic.resize((round(pic.width * k), round(pic.height * k)), Image.LANCZOS)
    return im.crop(((im.width - w) // 2, (im.height - h) // 2, (im.width - w) // 2 + w, (im.height - h) // 2 + h))

def framed_splash(w, h, pw):
    """The whole picture, pw pixels wide, over a blurred copy of itself (nothing important gets cropped)."""
    bg = ImageEnhance.Brightness(cover(w, h).filter(ImageFilter.GaussianBlur(w // 60))).enhance(0.45)
    ph = round(pw * pic.height / pic.width)
    bg.paste(pic.resize((pw, ph), Image.LANCZOS), ((w - pw) // 2, (h - ph) // 2))
    return bg

# iOS shows the square aspect-filled, so on a wide phone only the middle band is visible
framed_splash(2732, 2732, 2160).save(f'{out}/splash-ios.jpg', quality=86, optimize=True)
framed_splash(2160, 1080, 1920).save(f'{out}/splash-android.jpg', quality=86, optimize=True)

os.makedirs('web/img', exist_ok=True)
pic.save('web/img/loading.jpg', quality=86, optimize=True, progressive=True)
layer(256, 1.0).save('web/img/icon.png', optimize=True)
print(f'{out}/ ready: {len(os.listdir(out))} files')
