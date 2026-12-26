"""Makes the HEIC files in test/fixtures. Needs: pip install pillow-heif

All pictures are generated here, so they carry no third-party copyright.
"""
from pathlib import Path

import pillow_heif
from PIL import Image, ImageCms

OUT = Path(__file__).resolve().parent.parent / "test" / "fixtures"
RED, GREEN, BLUE, WHITE = (220, 30, 30), (30, 180, 60), (40, 60, 210), (245, 245, 245)


def quadrants(width=128, height=96, mode="RGB"):
    """Red top left, green top right, blue bottom left, white bottom right."""
    image = Image.new("RGB", (width, height), WHITE)
    image.paste(RED, (0, 0, width // 2, height // 2))
    image.paste(GREEN, (width // 2, 0, width, height // 2))
    image.paste(BLUE, (0, height // 2, width // 2, height))
    return image.convert(mode)


def save(name, *images, **options):
    heif = pillow_heif.HeifFile()
    for image in images:
        heif.add_frombytes(image.mode, image.size, image.tobytes())
    heif.save(OUT / name, quality=90, **options)
    print(name, (OUT / name).stat().st_size)


OUT.mkdir(parents=True, exist_ok=True)
save("quadrants.heic", quadrants())

# With an ICC profile. The tests only check that the same bytes arrive in the output.
profiled = quadrants()
profiled.info["icc_profile"] = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
pillow_heif.from_pillow(profiled).save(OUT / "icc.heic", quality=90)
print("icc.heic", (OUT / "icc.heic").stat().st_size)

# Three pictures; the second is the primary one.
save(
    "multi.heic",
    Image.new("RGB", (64, 64), RED),
    Image.new("RGB", (80, 64), GREEN),
    Image.new("RGB", (96, 64), BLUE),
    primary_index=1,
)

# The left half is transparent.
alpha = Image.new("RGBA", (64, 64), (*RED, 255))
alpha.paste((*RED, 0), (0, 0, 32, 64))
save("alpha.heic", alpha)

# Stored sideways (96 x 128) with an "irot" box, as phones do. Shown upright it looks like quadrants.heic.
# pillow-heif turns the pixels for EXIF orientation 6 and also writes the box, so start upside down.
exif = Image.Exif()
exif[0x0112] = 6
rotated = quadrants().rotate(180)
rotated.info["exif"] = exif.tobytes()
pillow_heif.from_pillow(rotated).save(OUT / "rotated.heic", quality=90)
print("rotated.heic", (OUT / "rotated.heic").stat().st_size)
