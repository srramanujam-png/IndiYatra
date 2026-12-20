"""Makes one permanent link to the Today page, with its own WhatsApp preview card:
public/today/index.html and card.jpg  ->  https://path.indiyatra.in/today/

For broadcast lists that get the link once: WhatsApp builds the preview when the message is
sent and never refreshes it, so this card is about the series (same every day), not one day.
The page sends people on to /#/today, which always shows the quiz that is open today.

Run from the repo root:  python3 tools/share/make_today_page.py   (needs Pillow)
If you change the card after the link was posted, bump CARD_VERSION.
"""
import html, os
from PIL import Image, ImageDraw
from make_share_pages import HERE, ROOT, W, H, PIC_W, SAFFRON, BLUE, GREEN, font, picture

CARD_VERSION = 1
PICTURE = "book-cover.jpg"   # copy of public/welcome.jpg (the book cover, also on onboarding screen 1)
CROP_Y = 0.12
SITE = "https://path.indiyatra.in"
OG_TITLE = "Mahabharata Quiz Series · Today's quiz"
HOOK = "A new quiz opens every morning at 6 AM. Tap to play today's quiz."


def card(logo):
    img = Image.new("RGB", (W, H), "white")
    img.paste(picture(PICTURE, CROP_Y), (0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([PIC_W, 0, PIC_W + 7, H], fill=SAFFRON)
    cx = PIC_W + 7 + (W - PIC_W - 7) // 2
    lw = 330; lh = round(logo.height * lw / logo.width)
    lg = logo.resize((lw, lh), Image.LANCZOS)
    img.paste(lg, (cx - lw // 2, 48), lg)

    def centre(text, f, y, fill):
        bb = d.textbbox((0, 0), text, font=f)
        d.text((cx - (bb[2] - bb[0]) // 2 - bb[0], y - bb[1]), text, font=f, fill=fill)

    centre("TODAY'S", font("AlumniSans", 96, "Bold"), 190, GREEN)
    centre("QUIZ", font("AlumniSans", 190, "Bold"), 300, BLUE)
    centre("new every day", font("SourceSans3", 46, "Medium"), 490, GREEN)
    centre("at 6 AM", font("SourceSans3", 46, "Medium"), 548, GREEN)
    return img


PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t} · IndiYatra</title>
<meta name="description" content="{hook}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="IndiYatra">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{hook}">
<meta property="og:image" content="{img}">
<meta property="og:image:secure_url" content="{img}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{t}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{hook}">
<meta name="twitter:image" content="{img}">
<script>location.replace("/" + location.search + "#/today");</script>
<style>body{{font-family:system-ui,sans-serif;background:#fff;color:#00509E;text-align:center;padding:48px 16px}}a{{color:#00924A}}</style>
</head>
<body>
<p>Opening today's quiz&hellip;</p>
<p><a href="/#/today">Tap here if it does not open</a></p>
</body>
</html>
"""


def main():
    logo = Image.open(os.path.join(HERE, "logo.png")).convert("RGBA")
    logo = logo.crop(logo.getbbox())
    folder = os.path.join(ROOT, "public", "today")
    os.makedirs(folder, exist_ok=True)
    name = "card.jpg" if CARD_VERSION == 1 else f"card-v{CARD_VERSION}.jpg"
    path = os.path.join(folder, name)
    card(logo).save(path, quality=84, optimize=True, progressive=True)
    url = f"{SITE}/today/"
    e = html.escape
    with open(os.path.join(folder, "index.html"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(PAGE.format(t=e(OG_TITLE), hook=e(HOOK), url=url, img=url + name))
    print(f"{os.path.getsize(path)//1024} KB  {url}")


if __name__ == "__main__":
    main()
