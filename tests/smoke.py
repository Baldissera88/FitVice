"""Browser smoke test: onboarding, a full session, photos, analysis and every tab.

Run with: python3 tests/smoke.py
"""
import json
import re
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
import zlib
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "tests" / "shots"
API = "https://api.anthropic.com/v1/messages"
ANALYSIS = {
    "summary": "Et solidt udgangspunkt med god grundform. Billederne er taget i ensartet lys.",
    "strengths": ["Gode ben i forhold til overkroppen", "Jævn udvikling i højre og venstre side"],
    "focus": [
        {"muscle": "back", "reason": "Mere bredde i ryggen vil give en tydeligere V-form."},
        {"muscle": "shoulders", "reason": "Sideskuldrene kan bygges op."},
    ],
    "posture": ["Skuldrene falder let fremad set fra siden."],
    "bodyFatRange": {"low": 18, "high": 23},
    "changeSinceLast": None,
    "actions": ["Træk før pres på overkropsdage", "Spis protein til hvert måltid", "Tag nyt tjek om 4 uger"],
}
# The first analysis, made during setup, points somewhere else than the later one.
ANALYSIS_START = dict(ANALYSIS, summary="Et godt startbillede at måle ud fra.", focus=[
    {"muscle": "glutes", "reason": "Baglår og balder kan følge bedre med forsiden."},
    {"muscle": "chest", "reason": "Øvre bryst kan fyldes ud."},
])


def png(path, shade, width=900, height=1600):
    """Writes a synthetic 'body' picture without any image library."""
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        ny = y / height
        half = 0.09 if ny < 0.2 else 0.24 if ny < 0.55 else 0.15
        for x in range(width):
            body = 0.1 < ny < 0.95 and abs(x / width - 0.5) < half
            rows += bytes((shade, shade * 3 // 4, shade // 2) if body else (60, 70, 96))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(bytes(rows), 6)) + chunk(b"IEND", b""))


def serve():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(ROOT / "www")],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://127.0.0.1:{port}/"
    for _ in range(100):
        try:
            urllib.request.urlopen(url, timeout=1)
            return server, url
        except OSError:
            time.sleep(0.1)
    server.kill()
    raise RuntimeError("server did not start")


def launch(p):
    try:
        return p.chromium.launch()
    except Exception:
        return p.chromium.launch(channel="chromium", args=["--no-sandbox"])


def no_overflow(page, where):
    wide = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert wide <= 0, f"horizontal overflow of {wide}px on {where}"


def shot(page, name, full=True):
    no_overflow(page, name)
    page.wait_for_timeout(250)
    if full:
        # Grow the viewport so the fixed tab bar sits under the content, not across it.
        size = page.viewport_size
        height = page.evaluate("document.documentElement.scrollHeight")
        page.set_viewport_size({"width": size["width"], "height": max(size["height"], height)})
        page.screenshot(path=str(SHOTS / f"{name}.png"))
        page.set_viewport_size(size)
    else:
        page.screenshot(path=str(SHOTS / f"{name}.png"))


def tab(page, route):
    page.goto(page.url.split("#")[0] + f"#{route}")
    page.wait_for_function("r => document.body.dataset.route === r", arg=route)


def onboarding(page, pictures, requests):
    expect(page.get_by_role("heading", name="Velkommen til FitVice")).to_be_visible()
    nxt = page.get_by_role("button", name="Næste")
    nxt.click()  # validation: no name yet
    expect(page.locator("#toast")).to_have_text("Skriv dit navn.")
    page.get_by_label("Navn").fill("Alex")
    shot(page, "onboarding-1")
    nxt.click()
    page.get_by_label("Fødselsår").fill("1985")
    page.get_by_label("Højde i cm").fill("182")
    page.get_by_label("Vægt i dag (kg)").fill("88,5")
    nxt.click()
    shot(page, "onboarding-goal")
    nxt.click()
    nxt.click()  # experience
    page.get_by_role("button", name="Flere dage").click()
    shot(page, "onboarding-week")
    nxt.click()
    for place in ("Fitnesscenter", "Hjemme med udstyr", "Hjemme med kropsvægt", "Løb/udendørs"):
        page.get_by_label(place).check()
    nxt.click()
    page.get_by_label("Håndvægte").check()
    page.get_by_label("Træningselastikker").check()
    nxt.click()
    page.get_by_label("Målvægt i kg").fill("83")
    nxt.click()
    # Start photo: validation first, then a stubbed analysis that shapes the program.
    expect(page.get_by_role("heading", name="Dit startbillede")).to_be_visible()
    start = page.get_by_role("button", name="Analysér og byg mit program")
    start.click()
    expect(page.locator("#toast")).to_have_text("Tag eller vælg mindst ét billede først.")
    page.locator('input[data-pose="front"][data-source="gallery"]').set_input_files(str(pictures[0]))
    expect(page.get_by_alt_text("Valgt billede, Forfra")).to_be_visible()
    start.click()
    expect(page.locator("#toast")).to_have_text("Indtast din API-nøgle, eller spring over.")
    expect(page.locator("form")).to_contain_text("sendes billederne og dine tal til Anthropic")
    page.get_by_label("API-nøgle til analysen").fill("sk-ant-test")
    shot(page, "onboarding-photo")
    start.click()
    expect(page.get_by_role("heading", name="Dit fokus")).to_be_visible()
    start_request = requests[-1]
    assert sum(1 for b in start_request["messages"][0]["content"] if b["type"] == "image") == 1
    assert "88.5" in json.dumps(start_request), "the weight must be part of the analysis"
    state = page.evaluate("""() => new Promise((res) => { const r = indexedDB.open('fitvice'); r.onsuccess = () => {
        const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(g.result); }; })""")
    assert state["program"]["priority"] == {"glutes": 3, "chest": 2}, state["program"]["priority"]
    expect(page.locator(".changes li").first).to_contain_text("sæt om ugen")
    assert len(state["checkins"]) == 1 and state["checkins"][0]["analysis"]
    shot(page, "onboarding-focus")
    page.get_by_role("button", name="Se mit program").click()
    expect(page.get_by_role("button", name="Start træning")).to_be_visible()


def session(page):
    page.get_by_role("button", name="Start træning").click()
    page.get_by_role("button", name="Fitnesscenter").click()
    page.wait_for_function("document.body.dataset.route === 'session'")
    expect(page.locator(".target-text")).to_contain_text("2 i reserve")
    page.get_by_role("button", name="Sæt 1 gennemført").click()
    expect(page.locator("#toast")).to_have_text("Skriv vægten først.")
    page.get_by_label("Sæt 1 kg", exact=True).fill("60")
    page.get_by_label("Sæt 1 kg", exact=True).press("Tab")
    expect(page.get_by_label("Sæt 2 kg", exact=True)).to_have_value("60")
    page.get_by_role("button", name="Sæt 1 gennemført").click()
    expect(page.locator("#rest")).to_be_visible()
    page.wait_for_timeout(3300)  # let the toast leave before the picture
    shot(page, "session", full=False)

    # An unfinished session survives a restart.
    page.reload()
    page.wait_for_function("document.body.dataset.route === 'session'")
    expect(page.get_by_role("button", name="Sæt 1 gennemført")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#rest")).to_be_visible()
    page.get_by_role("button", name="Spring over", exact=True).click()
    expect(page.locator("#rest")).to_be_hidden()

    before = page.locator("h1.ex-name").inner_text()
    page.get_by_role("button", name="Tilføj sæt").click()
    for n in range(2, page.locator("button.tick").count() + 1):
        page.get_by_role("button", name=f"Sæt {n} gennemført").click()
        expect(page.get_by_role("button", name=f"Sæt {n} gennemført")).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Næste øvelse").click()
    expect(page.locator("h1.ex-name")).not_to_have_text(before)
    second = page.locator("h1.ex-name").inner_text()
    page.get_by_role("button", name="Byt øvelse").click()
    page.locator("dialog .stack button").first.click()
    expect(page.locator("h1.ex-name")).not_to_have_text(second)
    page.get_by_role("button", name="Spring øvelse over").click()
    counter = page.locator(".session .row.between .numbers")
    expect(counter).to_have_text(re.compile(r"^3 af"))
    index, total = (int(n) for n in re.findall(r"\d+", counter.inner_text()))
    for n in range(index + 1, total + 1):
        page.get_by_role("button", name="Næste øvelse").click()
        expect(counter).to_have_text(f"{n} af {total}")
    if page.get_by_label("Distance i km").count():
        page.get_by_label("Distance i km").fill("2,5")
        page.get_by_label("Tid i minutter").fill("14")
    page.get_by_role("button", name="Afslut træning").click()
    page.get_by_role("button", name="Afslut", exact=True).click()
    expect(page.get_by_role("heading", name="Godt arbejde")).to_be_visible()
    shot(page, "summary")
    page.get_by_role("button", name="Færdig").click()
    expect(page.locator(".eyebrow").first).to_contain_text("Næste pas · 2 af")


def photos(page, pictures):
    tab(page, "photos")
    for check in range(2):
        for pose, label in (("front", "Forfra"), ("side", "Fra siden"), ("back", "Bagfra")):
            source = "camera" if check == 0 else "gallery"
            page.locator(f'input[data-pose="{pose}"][data-source="{source}"]').set_input_files(str(pictures[check]))
            expect(page.get_by_alt_text(f"Valgt billede, {label}")).to_be_visible()
        page.get_by_label("Vægt i dag (valgfri)").fill("88" if check == 0 else "87,4")
        page.get_by_role("button", name="Gem tjek").click()
        expect(page.locator(".checkin")).to_have_count(check + 2)
    longest = page.evaluate("""async () => {
        const { allPhotos } = await import('./js/store.js');
        const sizes = [];
        for (const p of await allPhotos()) {
            const b = await createImageBitmap(p.blob);
            sizes.push([Math.max(b.width, b.height), p.blob.type]);
        }
        return sizes;
    }""")
    assert len(longest) == 7 and all(size == [1280, "image/jpeg"] for size in longest), longest

    handle = page.get_by_role("slider")
    handle.focus()
    handle.press("ArrowRight")
    expect(handle).to_have_attribute("aria-valuenow", "55")
    tab(page, "settings")
    page.get_by_role("button", name="Slet nøgle").click()
    tab(page, "photos")
    expect(page.get_by_role("button", name="Analysér", exact=True).first).to_be_disabled()


def analyse(page, requests):
    tab(page, "settings")
    key = page.get_by_label("API-nøgle", exact=True)
    expect(key).to_have_attribute("type", "password")
    key.fill("test-key-not-real")
    key.press("Tab")
    page.get_by_role("button", name="Test nøgle").click()
    expect(page.locator("#toast")).to_have_text("Nøglen virker.")

    tab(page, "photos")
    sent = len(requests)
    page.get_by_role("button", name="Analysér", exact=True).first.click()
    expect(page.locator(".analysis")).to_contain_text("Et solidt udgangspunkt")
    assert len(requests) == sent + 1
    body = requests[-1]
    types = [block["type"] for block in body["messages"][0]["content"]]
    assert types.count("image") == 3, types
    assert "Alex" not in json.dumps(body), "the name must not be sent"
    shot(page, "photos")
    page.get_by_role("button", name="Brug i mit program").click()
    expect(page.locator("dialog")).to_contain_text("Programmet er opdateret")
    expect(page.locator("dialog .changes li").first).to_contain_text("sæt om ugen")
    shot(page, "analysis-applied", full=False)
    page.get_by_role("button", name="Se programmet").click()
    expect(page.get_by_role("button", name=re.compile("Fjern prioritet på Ryg"))).to_be_visible()


def food_and_goal(page):
    tab(page, "food")
    page.get_by_role("button", name="+30 g protein").click()
    expect(page.locator(".ring-text strong").first).to_have_text("30 g")
    page.get_by_role("button", name=re.compile("Skyr")).click()
    expect(page.locator(".ring-text strong").first).to_have_text("52 g")
    page.get_by_label("Kalorier").fill("650")
    page.get_by_role("button", name="Læg kcal til").click()
    expect(page.locator(".ring-text strong").first).to_have_text("52 g")
    expect(page.locator(".ring-text strong").nth(1)).to_have_text("780")
    tab(page, "goal")
    expect(page.locator("svg.chart")).to_have_count(1)
    expect(page.get_by_text("Hvad skal der til")).to_be_visible()


def seed_history(page):
    """Six weeks of weigh-ins and logged protein, so charts and trend have data."""
    page.evaluate("""async () => {
        const { loadState, saveState } = await import('./js/store.js');
        const { addDays, isoDate } = await import('./js/nutrition.js');
        const s = await loadState();
        const today = isoDate();
        const past = [];
        for (let d = 42; d > 0; d -= 3) past.push({ date: addDays(today, -d), kg: Math.round((87.6 + d * 0.045 + (d % 2) * 0.3) * 10) / 10 });
        s.weights = past.concat(s.weights);
        for (let d = 6; d > 0; d--) s.food.days[addDays(today, -d)] = { proteinG: 110 + d * 9, kcal: 2300 };
        const real = s.sessions.find((x) => x.finishedAt);
        for (const d of [21, 14, 7]) {
            const at = `${addDays(today, -d)}T17:00:00.000Z`;
            s.sessions.unshift({ ...real, id: `seed-${d}`, startedAt: at, finishedAt: at,
                sets: real.sets.map((x) => ({ ...x, kg: x.kg ? x.kg - d / 3.5 : x.kg })) });
        }
        await saveState(s);
    }""")
    page.reload()


def backup_and_delete(page, folder):
    tab(page, "settings")
    with page.expect_download() as info:
        page.get_by_role("button", name="Eksportér backup").click()
    target = folder / "backup.json"
    info.value.save_as(target)
    assert re.match(r"fitvice-backup-\d{4}-\d{2}-\d{2}\.json", info.value.suggested_filename)
    data = json.loads(target.read_text())
    assert "apiKey" not in data["state"]["settings"] and "test-key-not-real" not in target.read_text()
    assert len(data["photos"]) == 7

    page.get_by_role("button", name="Slet alle data").click()
    confirm = page.get_by_role("button", name="Slet alt")
    expect(confirm).to_be_disabled()
    page.get_by_label("Skriv SLET for at bekræfte").fill("SLET")
    confirm.click()
    expect(page.get_by_role("heading", name="Velkommen til FitVice")).to_be_visible()

    # Restore from the file: first run offers no settings, so finish a minimal setup.
    page.evaluate("""async (text) => {
        const { readBackup, applyBackup } = await import('./js/backup.js');
        await applyBackup(readBackup(text));
    }""", target.read_text())
    page.reload()
    tab(page, "photos")
    expect(page.locator(".checkin")).to_have_count(3)


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    errors, requests = [], []
    server, url = serve()
    try:
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
            folder = Path(tmp)
            pictures = [folder / "before.png", folder / "after.png"]
            png(pictures[0], 200)
            png(pictures[1], 240)
            browser = launch(p)
            context = browser.new_context(viewport={"width": 390, "height": 844}, locale="da-DK",
                                          color_scheme="light", accept_downloads=True)
            page = context.new_page()
            page.on("console", lambda m: m.type in ("error", "warning") and errors.append(f"console: {m.text}"))
            page.on("pageerror", lambda e: errors.append(f"page: {e}"))

            def api(route):
                body = json.loads(route.request.post_data or "{}")
                requests.append(body)
                first = sum("system" in r for r in requests) == 1
                text = "ok" if "system" not in body else "```json\n" + json.dumps(ANALYSIS_START if first else ANALYSIS) + "\n```"
                route.fulfill(status=200, content_type="application/json",
                              headers={"access-control-allow-origin": "*"},
                              body=json.dumps({"content": [{"type": "text", "text": text}], "stop_reason": "end_turn"}))

            page.route(API, api)
            page.goto(url)
            onboarding(page, pictures, requests)
            shot(page, "today-first")
            session(page)
            photos(page, pictures)
            analyse(page, requests)
            food_and_goal(page)
            seed_history(page)
            for scheme in ("light", "dark"):
                page.emulate_media(color_scheme=scheme)
                for route in ("today", "program", "photos", "food", "goal", "settings"):
                    tab(page, route)
                    page.wait_for_timeout(3300 if route == "today" else 150)
                    shot(page, f"{route}-{scheme}")
            # Narrow phones must not scroll sideways either.
            page.set_viewport_size({"width": 320, "height": 700})
            for route in ("today", "program", "photos", "food", "goal", "settings"):
                tab(page, route)
                no_overflow(page, f"{route} at 320px")
            tab(page, "today")
            page.get_by_role("button", name="Start træning").click()
            page.get_by_role("button", name="Kun kropsvægt").click()
            page.wait_for_function("document.body.dataset.route === 'session'")
            no_overflow(page, "session at 320px")
            tab(page, "today")
            page.get_by_role("button", name="Fortsæt træning").click()
            page.get_by_role("button", name="Kassér").click()
            page.locator("dialog").get_by_role("button", name="Kassér").click()
            expect(page.get_by_role("button", name="Start træning")).to_be_visible()
            page.set_viewport_size({"width": 390, "height": 844})
            backup_and_delete(page, folder)
            browser.close()
    finally:
        server.kill()

    if errors:
        print("FAILED, browser errors:\n" + "\n".join(errors))
        sys.exit(1)
    print(f"OK: smoke test passed, {len(list(SHOTS.glob('*.png')))} screenshots in {SHOTS}, {len(requests)} stubbed API calls, no console errors")


if __name__ == "__main__":
    main()
