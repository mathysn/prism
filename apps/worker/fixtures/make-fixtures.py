"""Regenerates the photo fixtures of the worker tests (US-13).

    python3 -m venv .venv && .venv/bin/pip install pillow pillow-heif
    .venv/bin/python apps/worker/fixtures/make-fixtures.py

Each image is two flat halves, red then blue, so a test can tell from a
pixel whether the orientation was applied. Flat colours keep the files small.
"""

from pathlib import Path

import pillow_heif
from PIL import Image, ImageDraw
from PIL.ExifTags import GPS, IFD, Base

HERE = Path(__file__).parent
RED = (220, 30, 40)
BLUE = (30, 60, 220)


def halves(width: int, height: int, split: str) -> Image.Image:
    """Red then blue: left/right halves (split="x") or top/bottom (split="y")."""
    image = Image.new("RGB", (width, height), BLUE)
    draw = ImageDraw.Draw(image)
    box = (0, 0, width // 2, height) if split == "x" else (0, 0, width, height // 2)
    draw.rectangle(box, fill=RED)
    return image


def rotated_jpeg() -> None:
    # Stored 3000 x 2000, red on the left. Orientation 6 = rotate 90 degrees
    # clockwise to display: 2000 x 3000, red on top.
    image = halves(3000, 2000, "x")
    exif = Image.Exif()
    exif[Base.Make] = "Canon"
    exif[Base.Model] = "EOS R6"
    exif[Base.Orientation] = 6
    exif[Base.DateTime] = "2025:01:02 10:00:00"
    ifd = exif.get_ifd(IFD.Exif)
    ifd[Base.DateTimeOriginal] = "2024:07:14 18:32:05"
    ifd[Base.OffsetTimeOriginal] = "+02:00"
    ifd[Base.SubsecTimeOriginal] = "25"
    ifd[Base.FNumber] = 2.8
    ifd[Base.ExposureTime] = 0.004
    ifd[Base.ISOSpeedRatings] = 200
    ifd[Base.FocalLength] = 35.0
    ifd[Base.LensModel] = "RF35mm F1.8 MACRO IS STM"
    gps = exif.get_ifd(IFD.GPSInfo)
    gps[GPS.GPSLatitudeRef] = "N"
    gps[GPS.GPSLatitude] = (48.0, 51.0, 30.24)
    gps[GPS.GPSLongitudeRef] = "E"
    gps[GPS.GPSLongitude] = (2.0, 17.0, 40.2)
    image.save(HERE / "rotated.jpg", quality=80, exif=exif)


def png_without_exif() -> None:
    halves(800, 500, "x").save(HERE / "no-exif.png", optimize=True)


def heic() -> None:
    # 1200 x 900, red on top, local date without offset.
    image = halves(1200, 900, "y")
    exif = Image.Exif()
    exif[Base.Make] = "Apple"
    exif[Base.Model] = "iPhone 15"
    exif.get_ifd(IFD.Exif)[Base.DateTimeOriginal] = "2025:03:02 09:15:00"
    heif = pillow_heif.from_pillow(image)
    heif.save(HERE / "photo.heic", quality=60, exif=exif.tobytes())


if __name__ == "__main__":
    rotated_jpeg()
    png_without_exif()
    heic()
