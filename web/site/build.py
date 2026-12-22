"""Builds ptype.app's pages into web/public: the words in site/pages, in the
layout in this folder. Edit those, run this, and commit what it wrote.

    python3 web/site/build.py
"""
import base64, html, json, re, shutil, subprocess
from pathlib import Path

SRC = Path(__file__).resolve().parent
OLD, OUT = SRC / "pages", SRC.parent / "public"
# The newest release, whose zip is in public/downloads.
VERSION = "0.9.3"
ZIP = f"/downloads/jet-{VERSION}-macos-universal.zip"

NAME = re.compile(r"\bWhir\b(?!\.app)")
COMMAND = re.compile(r"(?<![\w./\-$])whir(?=(?: (?:[a-z<\[\-]| ))|`|’s|'s|</code>)")


def renamed(doc):
    """The live pages still say Whir until Jet is released; these say Jet."""
    doc = re.sub(r"/downloads/whir-[0-9.]+-macos-universal\.zip", ZIP, doc)
    doc = re.sub(r"(?<![\w-])/whir/", "/jet/", doc).replace("ptype.app/whir/", "ptype.app/jet/")
    doc = doc.replace("WHIR_", "JET_")
    return COMMAND.sub("jet", NAME.sub("Jet", doc))


def read(path):
    return (OLD / path).read_text()


def main_of(page):
    return re.search(r"<main[^>]*>(.*)</main>", page, re.S).group(1)


SITE = "https://ptype.app"
# The pictures a shared link shows, drawn by og.swift.
PREVIEWS = {
    "jet": ("og-jet.png", "Jet on a MacBook Pro: your agents, cleared for takeoff."),
    "ptype": ("og-ptype.png", "ptype: AI that never leaves the room."),
}
# Where a title says more than the live page's own.
TITLES = {"jet/index.html": "Jet: a Mac terminal your agents can drive"}


def address(path):
    return f"{SITE}/{path.removesuffix('index.html')}"


def structured(path, title, description):
    """What the page is about, in the words search engines read."""
    ptype = {"@type": "Organization", "name": "ptype", "url": f"{SITE}/", "logo": f"{SITE}/assets/icon.png",
             "email": "hello@ptype.app"}
    if path == "index.html":
        data = [ptype | {"@context": "https://schema.org"},
                {"@context": "https://schema.org", "@type": "WebSite", "name": "ptype", "url": f"{SITE}/"}]
    elif path == "jet/index.html":
        data = {"@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Jet",
                "alternateName": "Whir", "description": description, "url": address(path),
                "applicationCategory": "DeveloperApplication", "operatingSystem": "macOS 14 or later",
                "softwareVersion": VERSION, "downloadUrl": SITE + ZIP, "image": f"{SITE}/media/og-jet.png",
                "license": "https://fsl.software", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
                "publisher": ptype}
    else:
        data = {"@context": "https://schema.org", "@type": "WebPage", "name": title, "description": description,
                "url": address(path), "isPartOf": {"@type": "WebSite", "name": "ptype", "url": f"{SITE}/"}}
    return '<script type="application/ld+json">' + json.dumps(data).replace("</", "<\\/").replace('"Whir"', '"\\u0057hir"') + "</script>"


def head_of(path, source):
    """Title, search and link-preview tags, and icons. The words are the live
    page's own wherever it has them."""
    def found(pattern):
        match = re.search(pattern, source, re.S)
        return html.unescape(match.group(1)).strip() if match else ""

    title = TITLES.get(path) or found(r"<title>(.*?)</title>")
    description = found(r'<meta\s+name="description"\s+content="([^"]*)"') or found(r'<p class="lede">(.*?)</p>')
    assert title and description, path
    t, d = html.escape(title), html.escape(description)
    tags = ['<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">',
            f"<title>{t}</title>", f'<meta name="description" content="{d}">']
    if path == "404.html":
        tags.append('<meta name="robots" content="noindex">')
    else:
        image, alt = PREVIEWS["ptype" if path == "index.html" else "jet"]
        image, alt = f"{SITE}/media/{image}", html.escape(alt)
        tags += [
            '<meta name="robots" content="index, follow, max-image-preview:large">',
            f'<link rel="canonical" href="{address(path)}">',
            '<meta property="og:type" content="website">', '<meta property="og:site_name" content="ptype">',
            '<meta property="og:locale" content="en_US">',
            f'<meta property="og:title" content="{t}">', f'<meta property="og:description" content="{d}">',
            f'<meta property="og:url" content="{address(path)}">',
            f'<meta property="og:image" content="{image}">', '<meta property="og:image:type" content="image/png">',
            '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
            f'<meta property="og:image:alt" content="{alt}">',
            '<meta name="twitter:card" content="summary_large_image">',
            f'<meta name="twitter:title" content="{t}">', f'<meta name="twitter:description" content="{d}">',
            f'<meta name="twitter:image" content="{image}">', f'<meta name="twitter:image:alt" content="{alt}">',
            structured(path, title, description),
        ]
    tags += ['<meta name="theme-color" content="#141414" media="(prefers-color-scheme: dark)">',
             '<meta name="theme-color" content="#f5f5f4" media="(prefers-color-scheme: light)">',
             '<link rel="icon" href="/icon.svg" type="image/svg+xml">', '<link rel="icon" href="/favicon.ico" sizes="any">',
             '<link rel="apple-touch-icon" href="/apple-icon.png">', '<link rel="manifest" href="/manifest.webmanifest">']
    return "\n".join(tags)


def ptype_logo():
    return re.search(r'<svg class="mark".*?</svg>', read("index.html"), re.S).group(0).replace(' class="mark"', "")


def index_list(items):
    if not items:
        return ""
    rows = "".join(f'<li><a href="#{i}"><span>[{n}]</span>{label}</a></li>' for n, (i, label) in enumerate(items, 1))
    return f'<ul class="index">{rows}</ul>'


def page(path, source, hero, body, items=(), current="", mark="whir", download=True, extra="", top="", bare=False):
    wordmark = "jet" if mark == "whir" else ptype_logo()
    home = "/whir/" if mark == "whir" else "/"
    links = [("ptype", "/"), ("Whir", "/whir/"), ("Features", "/features/"), ("Docs", "/docs/"),
             ("Source", "https://github.com/rohanhariharan/whir"), ("Contact", "mailto:hello@ptype.app")]
    if path == "index.html":
        links = links[1:]
    nav = "".join(f'<a href="{u}"{" aria-current=page" if n == current else ""}>{n}</a>' for n, u in links)
    get = f'''<a class="get" id="get-whir" href="{ZIP}" aria-label="Download Jet for macOS">
  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v13M4.5 10.5 10 16l5.5-5.5"/></svg>
  <span>Download Jet {VERSION}</span>
</a>''' if download else ""
    content = f'<div class="wrap body">{index_list(items)}<div>{body}</div></div>' if items else f'<div class="wrap body plain"><div>{body}</div></div>'
    doc = f'''<!doctype html>
<html lang="en">
<head>
{head_of(path, source)}
<link rel="stylesheet" href="/site.css">
</head>
<body>
<header>{top or f'<a class="mark {mark}" href="{home}" aria-label="{"ptype" if mark == "ptype" else "jet"} home">{wordmark}</a>'}</header>
{"" if bare else f'<nav class="top" aria-label="Primary">{nav}</nav>'}
<main>
<div class="wrap hero">{hero}</div>
{content}
</main>
<footer class="wrap">{f'<nav class="top" aria-label="Primary">{nav}</nav>' if bare else ""}ptype · Whir’s source is available under the Functional Source License</footer>
{get}
<script src="/site.js"></script>
{extra}
</body>
</html>
'''
    target = OUT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(renamed(doc))


def title(words):
    """A headline from the left edge, with a terminal's cursor after it."""
    return f'<h1>{words}<i class="cursor" aria-hidden="true"></i></h1>'


def icons():
    """Jet's icon, as macOS draws it, wherever the site shows one."""
    drawn = SRC / "icon.png"
    for name, size in [("assets/icon-64.png", 64), ("assets/icon-180.png", 180), ("assets/icon.png", 512), ("apple-icon.png", 180), ("favicon.ico", 64)]:
        subprocess.run(["sips", "-s", "format", "png", "-Z", str(size), str(drawn), "--out", str(OUT / name)], check=True, capture_output=True)
    small = base64.b64encode((OUT / "assets/icon.png").read_bytes()).decode()
    (OUT / "icon.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image width="512" height="512" href="data:image/png;base64,{small}"/></svg>\n')


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"<[^>]+>", "", text).lower()).strip("-")


def rows(body):
    """Each section with its heading in the left column."""
    items, out = [], []
    for attrs, inner in re.findall(r"<section([^>]*)>(.*?)</section>", body, re.S):
        found = re.search(r"<h2[^>]*>(.*?)</h2>", inner, re.S)
        title = found.group(1).strip() if found else ""
        if found:
            inner = inner[: found.start()] + inner[found.end():]
        had = re.search(r'id="([^"]+)"', attrs)
        ident = had.group(1) if had else slug(title or "about")
        items.append((ident, title or "About"))
        out.append(f'<section class="sec row" id="{ident}"><h2>{title}</h2><div>{inner}</div></section>')
    return "".join(out), items


def home():
    source = read("index.html")
    main = main_of(source)
    lede = re.search(r'<p class="lede">(.*?)</p>', main, re.S).group(1)
    main, gone = re.subn(r'<section class="part">\s*<h2>How we\'re getting there</h2>.*?</section>', "", main, flags=re.S)
    assert gone == 1
    body, items = rows(main)
    steps = iter(["01", "02"])
    body = re.sub(r'<li class="step">\s*<div>', lambda m: f"<li><i>{next(steps)}</i><div>", body)
    body = re.sub(r'<div class="what">(.*?)</div>\s*</div>\s*<div>', r'<p><strong>\1</strong></p>', body, flags=re.S)
    body = body.replace('<div class="actions">', '<div class="actions" style="justify-content:flex-start;margin-top:14px">')
    hero = title("AI that never leaves the <em>room.</em>") + f'<div class="under"><p>{lede}</p></div>'
    page("index.html", source, hero, body, items, current="ptype", mark="ptype", download=False)


# The jet and its cursor from the app icon, in one colour.
LOGO = """<svg viewBox="234 190 556 652" aria-hidden="true"><polygon points="512,196 556,290 560,412 790,588 790,626 560,566 552,646 512,630 472,646 464,566 234,626 234,588 464,412 468,290" fill="currentColor" stroke="currentColor" stroke-width="12" stroke-linejoin="round"/><rect x="468" y="696" width="88" height="140" rx="12" fill="currentColor"/></svg>"""


def picture(name, width, height, alt, ext="webp", kind=""):
    return (f'<picture class="shot{kind}"><source srcset="/shots/{name}-dark.{ext}" media="(prefers-color-scheme: dark)">'
            f'<img src="/shots/{name}-light.{ext}" width="{width}" height="{height}" alt="{html.escape(alt)}" loading="lazy"></picture>')


FEATURES = [
    ("See who needs you", "Every agent shows whether it is working, done or waiting for an answer.",
     "agents", 1240, 860, "webp", " small"),
    ("Answer in the diff", "Comment on any line of a change and send it to the agent.",
     "review", 2360, 1460, "webp", ""),
    ("A computer for each agent", "A box is a small Linux VM with one project folder in it and nothing else from your home folder. Needs Apple silicon and macOS 26.",
     "window", 2480, 1560, "png", ""),
    ("Agents use a browser", "They open a page beside you, read it and click through it.",
     "browser", 2360, 1460, "webp", ""),
    ("Long jobs, out of sight", "Servers and tests run in the background, and you see how each one ended.",
     "tasks", 1240, 860, "webp", " small"),
    ("Other computers", "Open panes over ssh, and keep programs running there if the connection drops.",
     "computers", 1900, 1150, "webp", ""),
]


def support():
    """The terminal support table from the features page, drawn anew: what Jet
    does in two panes side by side, what it doesn't named underneath."""
    section = re.search(r'<section id="support">.*?</section>', read("features/index.html"), re.S).group(0)
    rows = re.findall(r'<tr><th scope="row">(.*?)</th><td>(.*?)</td><td class="(yes|no)">', section, re.S)
    assert len(rows) > 20
    yes = [(name, note) for name, note, has in rows if has == "yes"]
    no = [name for name, _, has in rows if has == "no"]
    tick = '<svg viewBox="0 0 16 16" role="img" aria-label="Yes"><path d="M3.5 8.4 6.6 11.4 12.5 5"/></svg>'

    def table(part):
        body = "".join(
            f'<tr><td class="has">{tick}</td><th scope="row">{name}' + (f"<span>{note}</span>" if note else "") + "</th></tr>"
            for name, note in part
        )
        return f"<table><tbody>{body}</tbody></table>"

    half = (len(yes) + 1) // 2
    missing = ", ".join(no[:-1]) + " and " + no[-1]
    return (f'<section class="feature more"><h2>Even more features</h2>'
            f'<div class="support">{table(yes[:half])}{table(yes[half:])}</div>'
            f'<p class="not-yet">Not yet: {missing}.</p></section>')


def whir():
    source = read("whir/index.html")
    top = f'<a class="brand" href="/jet/">{LOGO}<span>jet</span></a>'
    hero = """<h1 class="hidden">Jet, a Mac terminal for your agents</h1>
<div class="story"><div class="stage">
<p class="line left">Your <br>agents,</p>
<div class="shot mac"><picture><source srcset="/shots/mac-dark.webp" media="(prefers-color-scheme: dark)">
<img src="/shots/mac-light.webp" width="2400" height="1521" alt="Jet on a MacBook Pro."></picture>
<video class="screen" src="/video/jet.mp4" poster="/video/jet-done.webp" muted loop playsinline preload="auto" tabindex="0"
  aria-label="A recording of OpenCode in Jet fixing a bug: it is asked, works, and the changes appear beside it. Press to pause or play."></video></div>
<p class="line right">cleared for <br><em>takeoff.</em></p>
</div></div>"""
    body = "".join(
        f'<section class="feature"><h2>{title}</h2><p>{words}</p>{picture(name, w, h, title, ext, kind)}</section>'
        for title, words, name, w, h, ext, kind in FEATURES
    )
    body += support()
    body += f'<div class="get-jet" id="download"><a class="button" href="{ZIP}">{LOGO}<span>Download Jet</span></a></div>'
    page("jet/index.html", source, hero, body, current="Whir", top=top, download=False, bare=True,
         extra='<script src="/jet.js"></script>')


def features():
    source = read("features/index.html")
    main = main_of(source)
    script = re.search(r"<script>.*?</script>", main, re.S).group(0)
    main = main.replace(script, "")
    top = main[: main.index('<div class="glass short list"')]
    lede = re.search(r"<p>(.*?)</p>", top, re.S).group(1)
    actions = re.search(r'<div class="actions">.*?</div>', top, re.S).group(0)
    hero = title("A Mac terminal your <em>agents</em> can drive") + f'<div class="under"><p>{lede}</p>{actions}</div>'
    body = main[len(top):].replace('class="glass short list"', 'class="short"').replace('class="glass panes three"', 'class="three"')
    body = body.replace('<div class="glass">', "<div>")
    items = []

    def section(match):
        attrs, inner = match.groups()
        title = re.search(r"<h2[^>]*>(.*?)</h2>", inner, re.S).group(1)
        had = re.search(r'id="([^"]+)"', attrs)
        ident = had.group(1) if had else slug(title)
        items.append((ident, title))
        kind = re.search(r'class="([^"]*)"', attrs)
        inside = f'<div class="{kind.group(1)}">{inner}</div>' if kind else inner
        return f'<section class="sec" id="{ident}">{inside}</section>'

    body = re.sub(r"<section([^>]*)>(.*?)</section>", section, body, flags=re.S)
    body = body.replace('style="margin-top: 40px"', 'style="margin-top:40px"')
    body = retaken(body)
    page("features/index.html", source, hero, body, items, current="Features", extra=script)


SHOTS = {
    # name: (width, height, alt)
    "window": (2360, 1460, "Whir with tests passing in one pane, the project beside it as a tree with the changes to total.js open, and three agents in the sidebar."),
    "agents": (1240, 860, "The list of agents: Claude Code asks Run the migration, Codex has finished, and OpenCode is reading the tests."),
    "review": (2360, 1460, "A comment under a changed line in total.js, with buttons that send it to Claude Code or Codex."),
    "browser": (2360, 1460, "An agent's commands on the left: whir browser open, snapshot and click. On the right, the shop page they control shows two ferns for $36."),
    "tasks": (1240, 860, "The list of background tasks: the dev server is running, the tests passed, and types failed with exit 2."),
    "computers": (1900, 1150, "A list of computers to connect to: build-box, mac-mini and staging."),
    "terminal": (1960, 960, "A photo of a lavender field shown in the terminal, above the output of two commands."),
    "start": (2360, 1460, "Whir with every pane closed, with the word whir in the middle."),
}


def retaken(body):
    """The new pictures, without a backdrop, in place of the old ones."""
    def figure(match):
        block = match.group(0)
        name = re.search(r"/media/glass/(\w+)-", block).group(1)
        width, height, alt = SHOTS[name]
        block = re.sub(r"/media/glass/(\w+)-(light|dark)\.webp", r"/shots/\1-\2.webp", block)
        block = re.sub(r'width="\d+" height="\d+"', f'width="{width}" height="{height}"', block)
        return re.sub(r'alt="[^"]*"', f'alt="{html.escape(alt)}"', block)

    body = re.sub(r"<figure.*?</figure>", figure, body, flags=re.S)
    assert "/media/glass/" not in body
    return body


def docs():
    source = read("docs/index.html")
    main = main_of(source)
    nav = re.search(r'<nav class="contents".*?</nav>', main, re.S).group(0)
    items = re.findall(r'<a href="#([^"]+)">(.*?)</a>', nav)
    body, _ = rows(main.replace(nav, ""))
    page("docs/index.html", source, title("How to use <em>Whir</em>"), body, items, current="Docs")


def agents():
    source = read("foragents/index.html")
    main = main_of(source)
    lede = re.search(r'<p class="lede">(.*?)</p>', main, re.S).group(1)
    body, items = rows(main)
    page("foragents/index.html", source, title('For <em>agents</em>') + f'<div class="under"><p>{lede}</p></div>', body, items, mark="whir")


def missing():
    source = read("404.html")
    main = main_of(source)
    lede = re.search(r'<p class="lede">(.*?)</p>', main, re.S).group(1)
    actions = re.search(r'<div class="actions">.*?</div>', main, re.S).group(0)
    hero = title('Not <em>found</em>') + f'<div class="under"><p>{lede}</p>{actions}</div>'
    page("404.html", source, hero, "", mark="ptype", download=False)


OUT.mkdir(exist_ok=True)
shutil.copytree(SRC / "video", OUT / "video", dirs_exist_ok=True)
(OUT / "shots").mkdir(exist_ok=True)
for shot in (SRC / "shots").iterdir():
    shutil.copy(shot, OUT / "shots" / shot.name)
shutil.copy(SRC / "fira.ttf", OUT / "fonts/fira.ttf")
for name in ["site.css", "site.js", "jet.js"]:
    shutil.copy(SRC / name, OUT / name)
for build in (home, whir, features, docs, agents, missing):
    build()
icons()
for name in ["llms.txt", "foragents.txt"]:
    (OUT / name).write_text(renamed(read(name)))
# Link previews, and what search engines ask for.
for name, _ in PREVIEWS.values():
    shutil.copy(SRC / "og" / name, OUT / "media" / name)
listed = ["index.html", "jet/index.html", "features/index.html", "docs/index.html", "foragents/index.html"]
(OUT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                 + "".join(f"  <url><loc>{address(p)}</loc></url>\n" for p in listed) + "</urlset>\n")
(OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n")
manifest = json.loads(read("manifest.webmanifest"))
manifest.update(description="ptype makes Jet, a Mac terminal your agents can drive.", background_color="#141414", theme_color="#141414",
                icons=[{"src": "/assets/icon.png", "sizes": "512x512", "type": "image/png"},
                       {"src": "/assets/icon-180.png", "sizes": "180x180", "type": "image/png"}])
(OUT / "manifest.webmanifest").write_text(json.dumps(manifest, indent=2) + "\n")
# Old links to the page keep working.
(OUT / "whir").mkdir(exist_ok=True)
(OUT / "whir/index.html").write_text('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/jet/"><link rel="canonical" href="https://ptype.app/jet/"><title>Jet</title><a href="/jet/">Whir is now Jet</a>\n')
print("built", *sorted(str(p.relative_to(OUT)) for p in OUT.rglob("*.html")))
