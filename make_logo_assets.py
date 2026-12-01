from PIL import Image
import os

SRC = r'D:\s\AUDIO DIGITAL!\LOGO!.png'
OUT = r'D:\s\AUDIO DIGITAL!\frontend\assets'
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert('RGBA')
px = im.load()
w, h = im.size

# Убираем белый фон: делаем почти-белые пиксели прозрачными
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        if r > 235 and g > 235 and b > 235:
            px[x, y] = (r, g, b, 0)

# Основной логотип
logo = im.resize((600, 600), Image.LANCZOS)
logo.save(os.path.join(OUT, 'logo.png'), optimize=True)

# Favicon
fav = im.resize((64, 64), Image.LANCZOS)
fav.save(os.path.join(OUT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

print('Готово:', os.path.join(OUT, 'logo.png'), os.path.join(OUT, 'favicon.ico'))
