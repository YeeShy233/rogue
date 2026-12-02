# 画一个桌面图标：紫皮独眼小怪，跟游戏里的小兵一个样
from PIL import Image, ImageDraw

S = 256
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# 底：深紫圆角方块 + 黑描边
d.rounded_rectangle([6, 6, S - 6, S - 6], radius=46, fill=(20, 14, 34, 255), outline=(11, 11, 20, 255), width=10)
# 外圈黄线
d.rounded_rectangle([22, 22, S - 22, S - 22], radius=34, outline=(255, 233, 77, 255), width=7)

# 身体
body = (123, 44, 191, 255)
edge = (11, 11, 20, 255)
d.ellipse([58, 74, S - 58, 210], fill=body, outline=edge, width=9)

# 角
for sx in (-1, 1):
    cx = 128 + sx * 78
    d.polygon([(cx - sx * 26, 96), (cx + sx * 14, 40), (cx + sx * 6, 96)], fill=body, outline=edge)
    d.line([(cx - sx * 26, 96), (cx + sx * 14, 40), (cx + sx * 6, 96)], fill=edge, width=8, joint="curve")

# 眼睛
for sx in (-1, 1):
    ex = 128 + sx * 30
    d.ellipse([ex - 22, 118, ex + 22, 164], fill=(255, 255, 255, 255), outline=edge, width=6)
    d.ellipse([ex - 8, 132, ex + 8, 152], fill=(255, 77, 109, 255))

# 嘴
d.arc([92, 158, 164, 196], start=15, end=165, fill=edge, width=9)

img.save("../icon.png")
img.save("../icon.ico", sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
print("icon ok")
