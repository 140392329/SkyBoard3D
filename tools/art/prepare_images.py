"""Prepare compact UI and scene textures from the archived GPT Image PNGs."""

from pathlib import Path

from PIL import Image, ImageChops, ImageOps

OUT = Path(__file__).resolve().parents[2] / "assets" / "generated"
RAW = OUT / "source"


def export_sprite(atlas, bounds, target, size, soften=False):
    image = atlas.crop(bounds)
    if soften:
        width, height = image.size
        edge = 18
        matte = Image.new("L", image.size)
        matte.putdata([
            min(255, 255 * min(x, y, width - 1 - x, height - 1 - y) // edge)
            for y in range(height) for x in range(width)
        ])
        image.putalpha(ImageChops.multiply(image.getchannel("A"), matte))
    else:
        alpha = image.getchannel("A").point(lambda level: 255 if level >= 96 else 0)
        left, top, right, bottom = alpha.getbbox()
        image = image.crop((max(0, left - 6), max(0, top - 6),
                            min(image.width, right + 6), min(image.height, bottom + 6)))
    image.thumbnail((size[0] - 16, size[1] - 16), Image.Resampling.LANCZOS)
    output = Image.new("RGBA", size)
    output.paste(image, ((size[0] - image.width) // 2, (size[1] - image.height) // 2))
    assert output.getchannel("A").getextrema() == (0, 255), target
    target.parent.mkdir(parents=True, exist_ok=True)
    output.save(target, optimize=True)
    print(target.relative_to(OUT), size, "RGBA (0–255)")


with Image.open(RAW / "lobby-hero.png") as hero:
    hero.save(OUT / "lobby-hero.webp", quality=91, method=6)

with Image.open(RAW / "ui-icons-atlas.png") as icons:
    assert icons.mode == "RGBA"
    for name, bounds in {
        "dice": (543, 0, 880, 274),
        "hangar": (880, 0, 1265, 273),
        "chat": (1265, 0, 1620, 273),
        "plane": (543, 274, 880, 499),
        "trophy": (880, 273, 1265, 526),
        "settings": (1265, 273, 1620, 531),
        "weather": (543, 499, 880, 724),
    }.items():
        export_sprite(icons, bounds, OUT / "ui-icons" / (name + ".png"), (192, 192))

with Image.open(RAW / "cloud-sprite.png") as cloud:
    assert cloud.mode == "RGBA"
    cloud.thumbnail((1024, 400), Image.Resampling.LANCZOS)
    assert cloud.getchannel("A").getextrema() == (0, 255)
    cloud.save(OUT / "cloud-sprite.png", optimize=True)

with Image.open(RAW / "grass-texture.png") as grass:
    quarter = grass.convert("RGB").resize((256, 256), Image.Resampling.LANCZOS)
    tile = Image.new("RGB", (512, 512))
    tile.paste(quarter, (0, 0))
    tile.paste(ImageOps.mirror(quarter), (256, 0))
    tile.paste(ImageOps.flip(quarter), (0, 256))
    tile.paste(ImageOps.flip(ImageOps.mirror(quarter)), (256, 256))
    assert tile.crop((0, 0, 1, 512)).tobytes() == tile.crop((511, 0, 512, 512)).tobytes()
    assert tile.crop((0, 0, 512, 1)).tobytes() == tile.crop((0, 511, 512, 512)).tobytes()
    tile.save(OUT / "grass-texture.webp", lossless=True, method=6)

with Image.open(RAW / "effects-atlas.png") as effects:
    assert effects.mode == "RGBA"
    for name, bounds, size in (
        ("trail", (0, 88, 747, 630), (384, 256)),
        ("sparkle", (747, 82, 1417, 630), (256, 256)),
        ("smoke", (1417, 90, 2172, 630), (384, 256)),
    ):
        export_sprite(effects, bounds, OUT / "effects" / (name + ".png"), size, soften=True)
