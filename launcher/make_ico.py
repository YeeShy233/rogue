"""把 icon.png 打包成老派 BMP 格式的 ico（不要 PNG 压缩的那种）。

Windows 资源管理器对 16/32/48/64/128 这些尺寸的 PNG 压缩图标支持很差，
经常直接显示成白纸，所以这里手写 BMP 条目。
"""
import os
import struct
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, "icon.png")
DST = os.path.join(ROOT, "icon.ico")
SIZES = [256, 128, 64, 48, 32, 16]


def bmp_entry(img: Image.Image) -> bytes:
    """返回一整个 BMP 图像条目：BITMAPINFOHEADER + 像素 + AND 掩码。"""
    w, h = img.size
    px = img.convert("RGBA")
    raw = px.tobytes()  # RGBA, top-down

    # BGRA, bottom-up
    rows = []
    for y in range(h - 1, -1, -1):
        row = raw[y * w * 4:(y + 1) * w * 4]
        bgra = bytearray()
        for x in range(w):
            r, g, b, a = row[x * 4:x * 4 + 4]
            bgra += bytes((b, g, r, a))
        rows.append(bytes(bgra))
    pixels = b"".join(rows)

    mask_row = ((w + 31) // 32) * 4
    mask = bytes(mask_row * h)

    header = struct.pack(
        "<IiiHHIIiiII",
        40, w, h * 2, 1, 32, 0, len(pixels) + len(mask), 0, 0, 0, 0,
    )
    return header + pixels + mask


def main() -> int:
    src = Image.open(SRC).convert("RGBA")
    entries = []
    for size in SIZES:
        img = src.resize((size, size), Image.LANCZOS)
        entries.append((size, bmp_entry(img)))

    header = struct.pack("<HHH", 0, 1, len(entries))
    offset = 6 + 16 * len(entries)
    dirs = b""
    blobs = b""
    for size, data in entries:
        dim = 0 if size >= 256 else size
        dirs += struct.pack(
            "<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset,
        )
        offset += len(data)
        blobs += data

    with open(DST, "wb") as f:
        f.write(header + dirs + blobs)
    print("wrote", DST, os.path.getsize(DST), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
