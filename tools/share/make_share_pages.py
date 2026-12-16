"""Makes one share page + preview card per quiz day:
public/<series_path>/<NN>/index.html and card.jpg  (e.g. https://path.indiyatra.in/mahabharata/01/).

Why: the app's links use #/quiz/..., and WhatsApp never sees the part after '#', so every link
previews the same index.html. /mahabharata/01/ is a real address with its own og: tags; a script on
the page sends people on to /#/quiz/MB-01. WhatsApp does not run scripts, so it reads this page's tags.

Card layout follows Gopal's Canva template (17 Dec 2026): picture on the left, logo, series name,
"Day x of 18", quiz name and site address on the right. Brand file: Alumni Sans Bold for headlines,
Source Sans 3 Medium for body, Source Sans 3 Black for taglines; Saffron, Heritage Blue, Cultural Green.

Run from the repo root:  python3 tools/share/make_share_pages.py      (needs Pillow)
Edit tools/share/days.json to change titles, hooks, pictures or picture crop.
If you change a card after its link was posted, bump CARD_VERSION so WhatsApp fetches the new one.
"""
import html, json, os
from PIL import Image, ImageDraw, ImageFont, ImageOps

CARD_VERSION = 1
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
W, H, PIC_W = 1200, 630, 628
X0, TEXT_W = 690, 470

SAFFRON, BLUE, GREEN = "#FF8E00", "#00509E", "#00924A"


def font(name, size, weight):
    f = ImageFont.truetype(os.path.join(HERE, "fonts", name + ".ttf"), size)
    f.set_variation_by_name(weight)
    return f


def wrap(d, text, f, width):
    lines, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= width or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
    lines.append(cur)
    return lines


def picture(name, crop_y):
    pic = ImageOps.exif_transpose(Image.open(os.path.join(HERE, "pictures", name))).convert("RGB")
    s = max(PIC_W / pic.width, H / pic.height)
    pic = pic.resize((round(pic.width * s), round(pic.height * s)), Image.LANCZOS)
    x = (pic.width - PIC_W) // 2
    y = round((pic.height - H) * crop_y)
    return pic.crop((x, y, x + PIC_W, y + H))


def text_top(d, xy, text, f, fill):
    """Draw text so its capital letters start at xy[1] (Pillow positions by the font's ascent)."""
    top = d.textbbox((0, 0), "H", font=f)[1]
    d.text((xy[0], xy[1] - top), text, font=f, fill=fill)


def card(day, total, title, pic_name, crop_y, logo):
    img = Image.new("RGB", (W, H), "white")
    img.paste(picture(pic_name, crop_y), (0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([PIC_W, 0, PIC_W + 5, H], fill=SAFFRON)

    lw = 240; lh = round(logo.height * lw / logo.width)
    lg = logo.resize((lw, lh), Image.LANCZOS)
    img.paste(lg, (X0, 62), lg)

    text_top(d, (X0, 192), "Mahabharata Quiz Series", font("SourceSans3", 38, "Black"), GREEN)
    text_top(d, (X0, 298), f"Day {day} of {total}", font("SourceSans3", 36, "Medium"), BLUE)

    # Quiz name: biggest Alumni Sans Bold size that fits in two lines between 380 and 510.
    for size in (96, 88, 80, 72, 64, 58):
        f_t = font("AlumniSans", size, "Bold")
        lines = wrap(d, title, f_t, TEXT_W)
        lh_t = round(size * 0.92)
        if len(lines) <= 2 and len(lines) * lh_t <= 130:
            break
    cap = d.textbbox((0, 0), "H", font=f_t)
    cap_h = cap[3] - cap[1]
    block = (len(lines) - 1) * lh_t + cap_h
    y = 445 - block // 2
    for ln in lines:
        text_top(d, (X0, y), ln, f_t, BLUE)
        y += lh_t

    text_top(d, (X0, 548), "path.indiyatra.in", font("SourceSans3", 34, "Medium"), BLUE)
    return img


PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title_full}</title>
<meta name="description" content="{hook}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="IndiYatra">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{og_title}">
<meta property="og:description" content="{hook}">
<meta property="og:image" content="{img}">
<meta property="og:image:secure_url" content="{img}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{og_title}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{og_title}">
<meta name="twitter:description" content="{hook}">
<meta name="twitter:image" content="{img}">
<script>location.replace("/" + location.search + "#/quiz/{quiz_id}");</script>
<style>body{{font-family:system-ui,sans-serif;background:#fff;color:#00509E;text-align:center;padding:48px 16px}}a{{color:#00924A}}</style>
</head>
<body>
<p>Opening Day {n}: {title}&hellip;</p>
<p><a href="/#/quiz/{quiz_id}">Tap here if it does not open</a></p>
</body>
</html>
"""


def main():
    cfg = json.load(open(os.path.join(HERE, "days.json"), encoding="utf-8"))
    site, days, sp = cfg["site"].rstrip("/"), cfg["days"], cfg["series_path"]
    total = len(days)
    logo = Image.open(os.path.join(HERE, "logo.png")).convert("RGBA")
    logo = logo.crop(logo.getbbox())
    for day in days:
        n = day["n"]; nn = f"{n:02d}"
        folder = os.path.join(ROOT, "public", sp, nn)
        os.makedirs(folder, exist_ok=True)
        name = "card.jpg" if CARD_VERSION == 1 else f"card-v{CARD_VERSION}.jpg"
        path = os.path.join(folder, name)
        card(n, total, day["title"], day["picture"], day.get("crop_y", 0.3), logo).save(
            path, quality=84, optimize=True, progressive=True)
        e = html.escape
        og_title = f"Day {n} of {total}: {day['title']}"
        url = f"{site}/{sp}/{nn}/"
        with open(os.path.join(folder, "index.html"), "w", encoding="utf-8", newline="\n") as fh:
            fh.write(PAGE.format(
                title_full=e(og_title + " · Mahabharata Quiz Series · IndiYatra"), og_title=e(og_title),
                hook=e(day["hook"]), url=url, img=url + name,
                quiz_id=f"MB-{nn}", n=n, title=e(day["title"])))
        print(f"Day {n:2d}  {os.path.getsize(path)//1024:3d} KB  {url}")


if __name__ == "__main__":
    main()
