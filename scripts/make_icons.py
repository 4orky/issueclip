from PIL import Image, ImageDraw
import os
os.makedirs("public/icons", exist_ok=True)
INK = (23, 23, 23, 255)
PAPER = (250, 249, 247, 255)
for size in (16, 32, 48, 128):
    S = size * 8  # supersample
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = S * 0.22
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=PAPER, outline=(214, 211, 204, 255), width=max(1, S // 64))
    w = max(2, int(S * 0.075))
    top, bot = S * 0.27, S * 0.73
    # left bracket
    lx, arm = S * 0.30, S * 0.10
    d.line([(lx + arm, top), (lx, top), (lx, bot), (lx + arm, bot)], fill=INK, width=w, joint="curve")
    # right bracket
    rx = S * 0.70
    d.line([(rx - arm, top), (rx, top), (rx, bot), (rx - arm, bot)], fill=INK, width=w, joint="curve")
    # clipped lines
    lw = max(2, int(S * 0.06))
    for i, (y, x2) in enumerate([(0.40, 0.60), (0.50, 0.60), (0.60, 0.53)]):
        d.line([(S * 0.41, S * y), (S * x2, S * y)], fill=INK, width=lw)
    im = im.resize((size, size), Image.LANCZOS)
    im.save(f"public/icons/icon{size}.png", optimize=True)
print("icons ok")
