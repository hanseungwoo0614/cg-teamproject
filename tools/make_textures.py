"""
텍스처 이미지 생성 스크립트 / Procedural texture generator

외부 이미지 저작권 문제를 피하기 위해 프로젝트에서 쓰는 텍스처를 직접 생성한다.
표준 라이브러리(zlib, struct)만 사용하므로 별도 설치가 필요 없다.

실행:  py tools/make_textures.py      (텀프로젝트 폴더에서)
결과:  textures/*.png  (256x256, 2의 거듭제곱 → mipmap 사용 가능)

ground / camo / metal 은 이음새 없이 반복(tileable)되도록
노이즈 격자를 주기적으로(wrap) 만들어 REPEAT 래핑에 사용한다.
"""

import math
import os
import random
import struct
import zlib

SIZE = 256
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "textures")


# ---------------------------------------------------------------------------
# PNG 저장 (RGB 8bit)
# ---------------------------------------------------------------------------
def save_png(path, pixels, w=SIZE, h=SIZE):
    raw = bytearray()
    for y in range(h):
        raw.append(0)  # filter: none
        for x in range(w):
            r, g, b = pixels[y * w + x]
            raw += bytes((clamp8(r), clamp8(g), clamp8(b)))

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)
    print("saved", os.path.normpath(path))


def clamp8(v):
    return max(0, min(255, int(v)))


def lerp(a, b, t):
    return a + (b - a) * t


def mix(c1, c2, t):
    return tuple(lerp(c1[i], c2[i], t) for i in range(3))


# ---------------------------------------------------------------------------
# 주기적(tileable) value noise
# ---------------------------------------------------------------------------
class TileNoise:
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.cache = {}

    def lattice(self, period):
        if period not in self.cache:
            self.cache[period] = [[self.rng.random() for _ in range(period)] for _ in range(period)]
        return self.cache[period]

    def value(self, u, v, period):
        """u, v in [0,1). period = 격자 칸 수. 경계에서 wrap 되어 이음새가 없다."""
        g = self.lattice(period)
        x, y = u * period, v * period
        x0, y0 = int(x) % period, int(y) % period
        x1, y1 = (x0 + 1) % period, (y0 + 1) % period
        fx, fy = x - int(x), y - int(y)
        sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)  # smoothstep
        top = lerp(g[y0][x0], g[y0][x1], sx)
        bot = lerp(g[y1][x0], g[y1][x1], sx)
        return lerp(top, bot, sy)

    def fbm(self, u, v, base=4, octaves=4):
        total, amp, norm = 0.0, 1.0, 0.0
        period = base
        for _ in range(octaves):
            total += self.value(u, v, period) * amp
            norm += amp
            amp *= 0.5
            period *= 2
        return total / norm


# ---------------------------------------------------------------------------
# 개별 텍스처
# ---------------------------------------------------------------------------
def make_ground():
    """풀과 흙이 섞인 바닥 (tileable)"""
    n = TileNoise(1)
    grass_dark, grass_light = (58, 86, 38), (96, 124, 56)
    dirt_dark, dirt_light = (92, 74, 50), (134, 112, 80)
    px = []
    for y in range(SIZE):
        for x in range(SIZE):
            u, v = x / SIZE, y / SIZE
            patch = n.fbm(u, v, base=4, octaves=3)          # 풀/흙 영역
            detail = n.fbm(u, v, base=32, octaves=3)        # 잔 디테일
            grass = mix(grass_dark, grass_light, detail)
            dirt = mix(dirt_dark, dirt_light, detail)
            t = max(0.0, min(1.0, (patch - 0.45) * 5))
            px.append(mix(grass, dirt, t))
    return px


def make_camo():
    """4색 위장 무늬 (tileable)"""
    n = TileNoise(7)
    n2 = TileNoise(13)
    colors = [(62, 70, 40), (96, 100, 60), (110, 92, 64), (40, 40, 32)]
    px = []
    for y in range(SIZE):
        for x in range(SIZE):
            u, v = x / SIZE, y / SIZE
            a = n.fbm(u, v, base=3, octaves=3)
            b = n2.fbm(u, v, base=4, octaves=3)
            if a > 0.56:
                c = colors[2]
            elif b > 0.58:
                c = colors[3]
            elif a < 0.42:
                c = colors[1]
            else:
                c = colors[0]
            grain = (n.value(u, v, 64) - 0.5) * 14
            px.append(tuple(ch + grain for ch in c))
    return px


def make_metal():
    """가로로 결이 있는 브러시드 금속 (tileable)"""
    n = TileNoise(21)
    px = []
    for y in range(SIZE):
        streak = n.value(0.0, y / SIZE, 128) * 0.6 + n.value(0.5, y / SIZE, 32) * 0.4
        for x in range(SIZE):
            u = x / SIZE
            spot = n.fbm(u, y / SIZE, base=8, octaves=2)
            base = 70 + streak * 40 + spot * 20
            px.append((base, base + 3, base + 6))
    return px


def make_target():
    """사격 표적 (반복 안 함)"""
    px = []
    c = SIZE / 2
    for y in range(SIZE):
        for x in range(SIZE):
            d = math.hypot(x + 0.5 - c, y + 0.5 - c) / c   # 0(중심) ~ 1(가장자리)
            if d > 0.98:
                col = (40, 40, 40)
            elif d < 0.12:
                col = (20, 20, 20)
            else:
                ring = int(d * 8)
                col = (200, 40, 35) if ring % 2 == 0 else (235, 230, 215)
            px.append(col)
    return px


def make_wood():
    """나무 상자 판자"""
    n = TileNoise(33)
    px = []
    planks = 4
    for y in range(SIZE):
        for x in range(SIZE):
            u, v = x / SIZE, y / SIZE
            plank = int(v * planks)
            local_v = v * planks - plank
            grain = math.sin((u * 6 + n.fbm(u, v, base=4, octaves=3) * 3 + plank) * math.pi * 2)
            base = mix((120, 84, 48), (160, 116, 70), grain * 0.5 + 0.5)
            edge = local_v < 0.04 or local_v > 0.96 or u < 0.03 or u > 0.97
            if edge:
                base = mix(base, (50, 34, 20), 0.7)
            px.append(base)
    return px


def write_texture_data_js(names):
    """
    PNG 를 base64 data URI 로 바꿔 src/texture-data.js 에 저장한다.

    index.html 을 더블클릭(file://)으로 열면 브라우저가 로컬 PNG 를 cross-origin 으로 취급해
    WebGL 이 텍스처 업로드를 거부한다. data URI 는 이 제한을 받지 않으므로
    서버 없이 열어도 텍스처가 정상적으로 보인다.
    """
    import base64

    lines = [
        "'use strict';",
        "",
        "// 자동 생성 파일 (tools/make_textures.py) - 직접 수정하지 마세요.",
        "// textures/*.png 를 data URI 로 담아 file:// 로 열어도 텍스처가 로드되게 한다.",
        "const TEXTURE_DATA = {",
    ]
    for name in names:
        with open(os.path.join(OUT_DIR, name + ".png"), "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")
        lines.append(f"  {name}: 'data:image/png;base64,{b64}',")
    lines.append("};")
    lines.append("")

    path = os.path.join(OUT_DIR, "..", "src", "texture-data.js")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print("saved", os.path.normpath(path))


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    textures = [
        ("ground", make_ground),
        ("camo", make_camo),
        ("metal", make_metal),
        ("target", make_target),
        ("wood", make_wood),
    ]
    for name, fn in textures:
        save_png(os.path.join(OUT_DIR, name + ".png"), fn())
    write_texture_data_js([name for name, _ in textures])
