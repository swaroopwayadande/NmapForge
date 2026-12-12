#!/usr/bin/env python3
"""Generate the NmapForge application icon (256x256 PNG)."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SIZE = 1024
OUTPUT = Path(__file__).resolve().parent.parent / "assets" / "nmapforge.png"


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def main() -> None:
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    # Deep navy panel with a subtle diagonal gradient.
    panel = Image.new("RGBA", (SIZE, SIZE))
    pixels = panel.load()
    for y in range(SIZE):
        for x in range(SIZE):
            t = (x + y) / (2 * SIZE)
            pixels[x, y] = (
                int(15 + 8 * t),
                int(23 + 12 * t),
                int(42 + 18 * t),
                255,
            )
    image.paste(panel, (0, 0), rounded_mask(SIZE, 220))

    draw = ImageDraw.Draw(image)
    center = SIZE // 2

    # Radar rings and crosshair.
    for radius, alpha, width in ((410, 110, 10), (300, 150, 9), (190, 190, 8)):
        draw.ellipse(
            (center - radius, center - radius, center + radius, center + radius),
            outline=(245, 158, 11, alpha),
            width=width,
        )
    draw.line((center - 450, center, center + 450, center), fill=(245, 158, 11, 70), width=6)
    draw.line((center, center - 450, center, center + 450), fill=(245, 158, 11, 70), width=6)

    # Signal sweep.
    sweep = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sweep_draw = ImageDraw.Draw(sweep)
    sweep_draw.pieslice(
        (center - 410, center - 410, center + 410, center + 410),
        start=-110,
        end=-25,
        fill=(245, 158, 11, 55),
    )
    image.alpha_composite(sweep)

    # Bold N monogram.
    n_points = [
        (350, 704),
        (350, 320),
        (674, 704),
        (674, 320),
    ]
    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(glow).line(n_points, fill=(245, 158, 11, 220), width=92, joint="curve")
    glow = glow.filter(ImageFilter.GaussianBlur(28))
    image.alpha_composite(glow)
    draw = ImageDraw.Draw(image)
    draw.line(n_points, fill=(241, 245, 249, 255), width=62, joint="curve")
    draw.line(n_points, fill=(255, 255, 255, 60), width=24, joint="curve")

    # Accent node where the diagonal meets the ring.
    draw.ellipse((center - 30, center - 30, center + 30, center + 30), fill=(251, 191, 36, 255))
    draw.ellipse((center - 12, center - 12, center + 12, center + 12), fill=(15, 23, 42, 255))

    image = image.resize((256, 256), Image.Resampling.LANCZOS)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    image.save(OUTPUT)
    print(f"Wrote {OUTPUT}")


if __name__ == "__main__":
    main()
