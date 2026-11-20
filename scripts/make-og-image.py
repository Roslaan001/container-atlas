#!/usr/bin/env python3
# Usage: python3 scripts/make-og-image.py apps/website/public/og.png  (needs Pillow and Liberation Sans)
# Generates the site's link-preview image (1200x630 PNG).
import sys
from PIL import Image, ImageDraw, ImageFont
W, H = 1200, 630
BG, FG, MUTED, ACCENT = (17, 24, 39), (243, 244, 246), (156, 163, 175), (251, 146, 60)
B = "/usr/share/fonts/liberation-sans-fonts/LiberationSans-Bold.ttf"
R = "/usr/share/fonts/liberation-sans-fonts/LiberationSans-Regular.ttf"
img = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(img)
# A row of "containers" as a simple mark.
x = 80
for i, c in enumerate([ACCENT, (96, 165, 250), (52, 211, 153)]):
    d.rounded_rectangle([x + i * 76, 90, x + i * 76 + 60, 150], radius=8, fill=c)
d.text((80, 200), "Container Atlas", font=ImageFont.truetype(B, 96), fill=FG)
d.text((80, 320), "The open-source field guide to", font=ImageFont.truetype(R, 44), fill=FG)
d.text((80, 374), "container engineering on AWS", font=ImageFont.truetype(R, 44), fill=FG)
d.line([80, 470, 1120, 470], fill=(55, 65, 81), width=2)
d.text((80, 500), "Labs  ·  Incidents  ·  Best practices  ·  ECS, EKS, Lambda, Batch, Beanstalk",
       font=ImageFont.truetype(R, 30), fill=MUTED)
d.text((80, 545), "Every command and error on the site comes from something we actually ran.",
       font=ImageFont.truetype(R, 26), fill=MUTED)
img.save(sys.argv[1], optimize=True)
