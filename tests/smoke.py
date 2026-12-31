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


ANALYSIS_LOW = dict(ANALYSIS, confidence="low", photoQuality={"ok": False, "issues": ["Forskelligt lys"]},
                    changes=[{"area": "Skuldre", "verdict": "slightly-better", "note": "Lidt rundere."},
                             {"area": "Mave", "verdict": "cannot-tell", "note": "Lyset er anderledes."}])
# Switched on by the test that wants an unsure answer.
modes = []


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
    logging_tools(page)

    before = page.locator("h1.ex-name").inner_text()
    work_sets = page.get_by_role("button", name=re.compile(r"^Sæt \d+ gennemført"))
    planned = work_sets.count()
    page.get_by_role("button", name="Tilføj sæt").click()
    expect(work_sets).to_have_count(planned + 1)
    for n in range(2, planned + 2):
        page.get_by_role("button", name=f"Sæt {n} gennemført").click()
        expect(page.get_by_role("button", name=f"Sæt {n} gennemført")).to_have_attribute("aria-pressed", "true")
    # The effort tap follows the last set and moves on.
    expect(page.locator(".effort")).to_be_visible()
    expect(page.locator("#rest")).to_be_visible()
    no_cover(page, ".effort", "#rest")
    page.evaluate("async () => (await import('./js/ui.js')).toast('Prøve på besked')")
    page.wait_for_timeout(300)
    no_cover(page, ".effort", "#toast")
    # The question survives a restart, and a busy user is never moved on.
    page.reload()
    expect(page.locator(".effort")).to_be_visible()
    page.get_by_label("Sæt 1 reps", exact=True).click()
    page.wait_for_timeout(4500)
    expect(page.locator("h1.ex-name")).to_have_text(before)
    expect(page.locator(".effort")).to_be_visible()
    shot(page, "session-effort", full=False)
    page.get_by_role("button", name="Passende").click()
    expect(page.locator("h1.ex-name")).not_to_have_text(before)
    assert stored(page)["sessions"][0]["plan"][0]["effort"] == "right"
    second = page.locator("h1.ex-name").inner_text()
    page.get_by_role("button", name="Byt øvelse").click()
    page.locator("dialog .stack button").first.click()
    expect(page.locator("h1.ex-name")).not_to_have_text(second)
    page.get_by_role("button", name="Mere", exact=True).click()
    page.get_by_role("button", name="Spring øvelse over").click()
    counter = page.locator(".session .counter")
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
    assert types.count("image") == 6, types  # the earlier photos are sent for comparison
    texts = [block.get("text", "") for block in body["messages"][0]["content"]]
    assert any(t.startswith("Tidligere (") for t in texts) and any(t.startswith("Nu (") for t in texts), texts
    assert "Alex" not in json.dumps(body), "the name must not be sent"
    shot(page, "photos")
    page.get_by_role("button", name="Brug i mit program").click()
    expect(page.locator("dialog")).to_contain_text("Brug fokus i programmet?")
    expect(page.locator("dialog .preview li").first).to_be_visible()
    shot(page, "analysis-applied", full=False)
    page.get_by_role("button", name="Opdatér programmet").click()
    expect(page.locator(".priority")).to_contain_text("Ryg")
    expect(page.get_by_role("button", name=re.compile("Fjern prioritet på Ryg"))).to_be_visible()


def food_and_goal(page):
    tab(page, "food")
    page.get_by_role("button", name="+30 g protein").click()
    expect(page.locator(".ring-text strong").first).to_have_text("30 g")
    page.get_by_role("button", name=re.compile("Skyr")).click()
    expect(page.locator(".ring-text strong").first).to_have_text("52 g")
    page.get_by_label("Kalorier", exact=True).fill("650")
    page.get_by_role("button", name="Læg til", exact=True).click()
    expect(page.locator(".ring-text strong").first).to_have_text("52 g")
    expect(page.locator(".ring-text strong").nth(1)).to_have_text("780")
    # A finished day and a saved meal.
    page.get_by_label("Dagen er færdig").check()
    page.get_by_text("Nyt måltid").click()
    page.get_by_label("Navn på måltid").fill("Havregrød")
    page.get_by_label("Måltidets protein i gram").fill("24")
    page.get_by_label("Måltidets kalorier").fill("420")
    page.get_by_role("button", name="Gem måltid").click()
    page.locator(".meal button").first.click()
    expect(page.locator(".ring-text strong").first).to_have_text("76 g")
    page.get_by_label("Protein i gram", exact=True).fill("7")
    page.get_by_role("button", name="Læg til", exact=True).click()
    expect(page.locator(".ring-text strong").first).to_have_text("83 g")
    days = stored(page)["food"]["days"]
    assert [d["complete"] for d in days.values()] == [True], days
    expect(page.locator(".source")).to_contain_text("indtil der er 10 hele dage")
    # An earlier day can be filled in too.
    select = page.locator('select[name="food-day"]')
    select.select_option(index=3)
    page.get_by_role("button", name="+20 g protein").click()
    expect(page.locator(".ring-text strong").first).to_have_text("20 g")
    select.select_option(index=0)
    expect(page.locator(".ring-text strong").first).to_have_text("83 g")
    tab(page, "goal")
    expect(page.locator(".weight svg.chart")).to_have_count(1)
    # A weight far from the trend is questioned before it is saved.
    before = len(stored(page)["weights"])
    page.get_by_label("Vægt i kg").fill("120")
    page.get_by_role("button", name="Gem vægt").click()
    expect(page.locator("dialog")).to_contain_text("Er vægten rigtig?")
    page.get_by_role("button", name="Annuller").click()
    assert len(stored(page)["weights"]) == before
    page.get_by_label("Talje i cm").fill("92")
    page.get_by_role("button", name="Gem talje").click()
    expect(page.locator(".waist")).to_contain_text("92 cm")
    expect(page.locator(".verdict h2")).to_be_visible()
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


def stored(page):
    return page.evaluate("""() => new Promise((res) => { const r = indexedDB.open('fitvice'); r.onsuccess = () => {
        const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(g.result); }; })""")


def no_cover(page, lower, upper):
    """The floating bar `upper` must sit entirely above `lower`."""
    a = page.locator(lower).bounding_box()
    b = page.locator(upper).bounding_box()
    assert b["y"] + b["height"] <= a["y"] + 1, f"{upper} covers {lower}: {b} {a}"


def fits_one_screen(page, where):
    """Four sets and the tools must be visible above the dock without scrolling."""
    page.evaluate("window.scrollTo(0, 0)")
    tools = page.locator(".tools").bounding_box()
    dock = page.locator(".dock").bounding_box()
    if page.locator("#rest").is_visible():
        no_cover(page, ".sets", "#rest")
    assert tools["y"] + tools["height"] <= dock["y"] + 1, f"{where}: tools end at {tools['y'] + tools['height']}, dock at {dock['y']}"


def logging_tools(page):
    """One-tap sets, warm-up ramp, undo, removing sets and the typo check."""
    second = page.get_by_role("button", name="Sæt 2 gennemført")
    page.get_by_role("button", name="Som planlagt").click()
    expect(second).to_have_attribute("aria-pressed", "true")
    second.click()  # undo
    expect(second).to_have_attribute("aria-pressed", "false")
    expect(page.locator("#rest")).to_be_hidden()
    page.get_by_role("button", name="Sæt 2: valg").click()
    page.get_by_role("button", name="Markér som opvarmning").click()
    expect(page.get_by_role("button", name="Opvarmning 1 gennemført")).to_be_visible()
    page.get_by_role("button", name="Opvarmning 1: valg").click()
    page.get_by_role("button", name="Fjern sæt").click()
    page.get_by_role("button", name="Tilføj opvarmning").click()
    expect(page.get_by_role("button", name="Opvarmning 1 gennemført")).to_be_visible()
    expect(page.get_by_role("button", name="Opvarmning 1: valg")).to_contain_text("Opv.")
    page.get_by_role("button", name="Opvarmning 1 gennemført").click()
    # Typos are caught before they are saved, and nonsense is cleared.
    box = page.get_by_label("Sæt 2 kg", exact=True)
    box.fill("600")
    box.press("Tab")
    expect(page.locator("dialog")).to_contain_text("Mente du 60 kg?")
    shot(page, "session-typo", full=False)
    page.get_by_role("button", name="Ret til 60 kg").click()
    expect(box).to_have_value("60")
    box.fill("abc")
    box.press("Tab")
    expect(page.locator("#toast")).to_have_text("Skriv et tal, fx 60 eller 62,5.")
    expect(box).to_have_value("")
    box.fill("60")
    box.press("Tab")
    # A ticked set edited to zero reps is no longer done.
    reps = page.get_by_label("Sæt 1 reps", exact=True)
    reps.fill("0")
    reps.press("Tab")
    expect(page.get_by_role("button", name="Sæt 1 gennemført")).to_have_attribute("aria-pressed", "false")
    reps = page.get_by_label("Sæt 1 reps", exact=True)
    reps.fill("8")
    reps.press("Tab")
    page.get_by_role("button", name="Sæt 1 gennemført").click()
    expect(page.locator(".plates")).to_contain_text("Skiver pr. side ved 42,5 kg: 10 + 1,25")
    page.get_by_role("button", name="Mere", exact=True).click()
    page.get_by_role("button", name="Note til øvelsen").click()
    page.get_by_label("Note", exact=True).fill("Stativ hul 7")
    page.get_by_role("button", name="Gem note").click()
    expect(page.locator(".ex-note")).to_contain_text("Stativ hul 7")
    page.wait_for_timeout(3300)


def history_and_exercise(page):
    """Edit and delete past sessions; progression and records follow."""
    tab(page, "history")
    cards = page.locator(".history-card")
    expect(cards.first).to_be_visible()
    count = cards.count()
    cards.first.locator(".history-head").click()
    name = cards.first.locator("h4 a").first.inner_text()
    kg = cards.first.locator(".edit-set input").first
    old = float(kg.input_value().replace(",", "."))
    ex_id = cards.first.locator("h4 a").first.get_attribute("href").split("/")[1]
    kg.fill(str(round(old * 1.2)).replace(".", ","))
    kg.press("Tab")
    page.wait_for_function("""async ([id, kg]) => { const { loadState } = await import('./js/store.js');
        const s = await loadState(); return s.exState[id] && s.exState[id].lastKg === kg; }""", arg=[ex_id, round(old * 1.2)])
    shot(page, "history")
    cards.first.locator('button[aria-label^="Slet "]').first.click()
    page.locator("dialog").get_by_role("button", name="Slet", exact=True).click()
    cards.first.get_by_role("button", name="Slet pas").click()
    page.get_by_role("button", name="Slet passet").click()
    expect(cards).to_have_count(count - 1)
    assert stored(page)["exState"][ex_id]["lastKg"] != round(old * 1.2), "deleting must recompute progression"
    # The exercise page, reached by tapping a name.
    cards.first.locator(".history-head").click()
    cards.first.locator("h4 a", has_text=name).first.click()
    page.wait_for_function("document.body.dataset.route === 'exercise'")
    expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()
    expect(page.locator("svg.chart")).to_be_visible()
    expect(page.get_by_text("Rekorder")).to_be_visible()
    shot(page, "exercise")
    page.get_by_label("Vægtspring i kg").fill("1,25")
    page.get_by_label("Vægtspring i kg").press("Tab")
    page.wait_for_timeout(200)
    assert stored(page)["exPrefs"][ex_id]["step"] == 1.25


def program_editing(page):
    """Edits survive a rebuild, and can be reset."""
    tab(page, "program")
    day = page.locator(".card.day").first
    title = day.locator("h2").inner_text()
    day.get_by_role("button", name=f"Rediger {title}").click()
    items = day.locator(".edit-item")
    count = items.count()
    first = items.first.locator("strong").inner_text()
    day.get_by_role("button", name=f"Fjern {first}").click()
    expect(items).to_have_count(count - 1)
    day.get_by_role("button", name="Tilføj øvelse").click()
    page.locator("dialog .stack button", has_text="Mave og core").first.click()
    expect(items).to_have_count(count)
    expect(items.last).to_contain_text("Mave og core")
    added = items.last.locator("strong").inner_text()
    day.get_by_role("button", name=f"Flyt {added} op").click()
    expect(items.nth(count - 2).locator("strong")).to_have_text(added)
    lead = items.first.locator("strong").inner_text()
    day.get_by_role("button", name=f"Byt {lead}").click()
    page.locator("dialog .stack button").first.click()
    expect(items.first.locator("strong")).not_to_have_text(lead)
    swapped = items.first.locator("strong").inner_text()
    count_text = items.first.locator(".count")
    previous = count_text.inner_text()
    day.get_by_role("button", name=f"Flere sæt: {swapped}").click()
    expect(count_text).not_to_have_text(previous)
    wanted = items.locator("strong").all_inner_texts()
    sets = items.first.locator(".count").inner_text()
    shot(page, "program-edit")
    page.get_by_role("button", name="Byg om").click()
    expect(page.locator("#toast")).to_have_text("Programmet er bygget om.")
    assert items.locator("strong").all_inner_texts() == wanted
    assert items.first.locator(".count").inner_text() == sets
    day.get_by_role("button", name="Nulstil dagen").click()
    page.get_by_role("button", name="Nulstil", exact=True).click()
    expect(items.locator("strong", has_text=added)).to_have_count(0)
    day.get_by_role("button", name=f"Færdig med {title}").click()


def import_file(page, path):
    tab(page, "settings")
    page.locator('input[name="import"]').set_input_files(str(path))
    page.get_by_role("button", name="Erstat").click()
    page.wait_for_function("document.body.dataset.route === 'today'")


def seeded_review(page, folder):
    """Four weeks of sessions, weights, waist and food, brought in through the backup import."""
    data = page.evaluate("""async () => {
        const { loadState } = await import('./js/store.js');
        const { buildBackup } = await import('./js/backup.js');
        const { addDays, isoDate } = await import('./js/nutrition.js');
        const { buildProgram, planSession, rebuildExState } = await import('./js/program.js');
        const s = await loadState();
        const today = isoDate();
        s.program = buildProgram(s.profile);
        s.sessions = [];
        for (let n = 0; n < 12; n++) {
            const back = 27 - Math.floor(n * 7 / 3);
            const day = s.program.days[n % s.program.days.length];
            const plan = planSession(day, s.profile, 'gym');
            const at = `${addDays(today, -back)}T16:00:00.000Z`;
            const sets = plan.flatMap((e, i) => Array.from({ length: e.sets }, () => (
                { i, exId: e.exId, kg: 40 + Math.floor(n / 3) * 2.5, reps: 8, done: true })));
            s.sessions.push({ id: `seed-${n}`, dayId: day.id, dayName: day.name, startedAt: at, finishedAt: at.replace('T16', 'T17'),
                place: 'gym', plan, sets, cursor: 0, restUntil: null, run: null });
        }
        s.exState = rebuildExState(s.sessions);
        s.weights = [];
        for (let d = 28; d >= 0; d -= 2) s.weights.push({ date: addDays(today, -d), kg: Math.round((86 + d * 0.02 + (d % 4) * 0.1) * 10) / 10 });
        s.measures = [28, 21, 14, 7, 0].map((d) => ({ date: addDays(today, -d), waistCm: 90 + d * 0.05 }));
        s.food = { meals: s.food.meals, days: {} };
        for (let d = 1; d <= 20; d++) s.food.days[addDays(today, -d)] = { proteinG: 150, kcal: 2400, complete: true };
        s.checkins = [];
        s.changeLog = [{ date: today, text: 'Fokus fra billederne: Ryg +2 sæt' }];
        return JSON.stringify(await buildBackup(s));
    }""")
    path = folder / "seeded.json"
    path.write_text(data)
    import_file(page, path)
    card = page.locator(".review-card")
    expect(card).to_contain_text("Ugen der gik")
    shot(page, "today-seeded")
    card.click()
    page.wait_for_function("document.body.dataset.route === 'review'")
    expect(page.locator(".verdict h2")).to_have_text("Du er på rette vej")
    expect(page.locator(".muscle-table tbody tr").first).to_be_visible()
    expect(page.get_by_text("Det har appen ændret")).to_be_visible()
    expect(page.get_by_text("Fokus fra billederne")).to_be_visible()
    for scheme in ("light", "dark"):
        page.emulate_media(color_scheme=scheme)
        shot(page, f"review-{scheme}")
        for route in ("goal", "food", "program", "history"):
            tab(page, route)
            shot(page, f"seeded-{route}-{scheme}")
        tab(page, "review")
    page.emulate_media(color_scheme="light")
    tab(page, "food")
    expect(page.locator(".source")).to_contain_text("din vægtkurve og 20 hele dage")
    page.set_viewport_size({"width": 320, "height": 700})
    for route in ("review", "goal", "history", "program", "food", "settings", "exercise/back-squat", "exercise/push-up"):
        page.goto(page.url.split("#")[0] + f"#{route}")
        page.wait_for_function("r => document.body.dataset.route === r", arg=route.split("/")[0])
        no_overflow(page, f"{route} at 320px")
    tab(page, "program")
    page.locator(".card.day button").first.click()
    no_overflow(page, "program editor at 320px")
    shot(page, "program-edit-320")
    page.locator(".card.day button").first.click()
    page.set_viewport_size({"width": 390, "height": 844})
    with page.expect_download() as info:
        tab(page, "settings")
        page.get_by_role("button", name="Eksportér pas som CSV").click()
    csv = folder / "sessions.csv"
    info.value.save_as(csv)
    assert csv.read_text(encoding="utf-8-sig").startswith("dato;pas;sted;øvelse;sæt;type;kg;gentagelser")
    # A full session screen: four sets, a record and the timer.
    tab(page, "today")
    page.get_by_label("Træt", exact=True).check()
    page.get_by_label("Som normalt", exact=True).check()
    page.get_by_role("button", name="Start træning").click()
    page.get_by_role("button", name="Fitnesscenter").click()
    page.wait_for_function("document.body.dataset.route === 'session'")
    while page.locator(".sets .set:not(.head)").count() < 4:
        page.get_by_role("button", name="Tilføj sæt").click()
    kg = page.get_by_label("Sæt 1 kg", exact=True)
    kg.fill("55")
    kg.press("Tab")
    page.get_by_role("button", name="Sæt 1 gennemført").click()
    expect(page.locator(".record")).to_contain_text("Ny rekord: 55 kg")
    expect(page.locator(".set-note").nth(1)).to_contain_text("sidst")
    expect(page.locator("#rest")).to_be_visible()
    fits_one_screen(page, "session with four sets")
    page.wait_for_timeout(3300)
    fits_one_screen(page, "session with four sets and timer")
    no_cover(page, ".dock", "#rest")
    for scheme in ("light", "dark"):
        page.emulate_media(color_scheme=scheme)
        shot(page, f"session-full-{scheme}", full=False)
    page.emulate_media(color_scheme="light")
    page.get_by_role("button", name="Mere", exact=True).click()
    page.get_by_role("button", name="Kassér").click()
    page.locator("dialog").get_by_role("button", name="Kassér").click()
    expect(page.get_by_role("button", name="Start træning")).to_be_visible()


def comparison_held_back(page, requests, pictures):
    """A low-confidence comparison is shown but leaves the program alone."""
    modes.append({"unsure": True})
    tab(page, "settings")
    key = page.get_by_label("API-nøgle", exact=True)
    key.fill("test-key-not-real")
    key.press("Tab")
    tab(page, "photos")
    expect(page.locator(".checklist")).to_contain_text("Før første billede")
    for n in range(2):
        page.locator('input[data-pose="front"][data-source="gallery"]').set_input_files(str(pictures[n]))
        expect(page.get_by_alt_text("Valgt billede, Forfra")).to_be_visible()
        page.get_by_role("button", name="Gem tjek").click()
        expect(page.locator(".checkin")).to_have_count(n + 1)
    before = stored(page)["program"]
    page.get_by_role("button", name="Analysér", exact=True).first.click()
    expect(page.locator("dialog")).to_contain_text("Send billeder til analyse?") if page.locator("dialog").count() else None
    if page.get_by_role("button", name="Send og analysér").count():
        page.get_by_role("button", name="Send og analysér").click()
    analysis = page.locator(".analysis")
    expect(analysis).to_contain_text("Sammenlignet med sidst")
    expect(analysis).to_contain_text("Lidt bedre")
    expect(analysis).to_contain_text("Sikkerhed i vurderingen: Lav")
    expect(analysis.locator(".held")).to_contain_text("ikke rørt")
    expect(page.get_by_role("button", name="Brug i mit program")).to_have_count(0)
    expect(page.get_by_role("button", name="Brug alligevel")).to_be_visible()
    assert stored(page)["program"] == before
    shot(page, "analysis-low")


V1_STATE = {
    "v": 1,
    "profile": {"name": "Gammel", "sex": "f", "birthYear": 1990, "heightCm": 170, "goal": "recomp", "experience": "some",
                "daysPerWeek": 2, "minutes": 45, "equipment": {"gym": True}, "homeItems": {}, "targetWeightKg": None},
    "weights": [{"date": "2026-11-01", "kg": 70}],
    "program": {"builtAt": "2026-11-01T10:00:00Z", "priority": {}, "nextIndex": 1, "days": [
        {"id": f"d{i + 1}-{tpl}", "name": f"Dag {tpl}", "focus": "x", "items": [
            {"slot": {"muscle": "chest", "pattern": "push-h", "compound": True}, "exId": "bench-press", "sets": 3,
             "repMin": 6, "repMax": 10, "restSec": 150}]} for i, tpl in enumerate(("fullA", "fullB"))]},
    "sessions": [{"id": "old-1", "dayId": "d1-fullA", "dayName": "Dag fullA", "startedAt": "2026-11-20T17:00:00.000Z",
                  "finishedAt": "2026-11-20T18:00:00.000Z", "place": "gym", "run": None,
                  "plan": [{"slot": {"muscle": "chest", "pattern": "push-h", "compound": True}, "exId": "bench-press", "sets": 1,
                            "repMin": 6, "repMax": 10, "restSec": 150}],
                  "sets": [{"i": 0, "exId": "bench-press", "kg": 42.5, "reps": 8, "rpe": None, "done": True}]}],
    "exState": {"bench-press": {"kg": 42.5, "failStreak": 0, "lastTopHit": False, "deloaded": False, "reps": None}},
    "checkins": [], "food": {"days": {"2026-11-20": {"proteinG": 100, "kcal": 1800}}},
    "settings": {"model": "claude-sonnet-5-6", "theme": "auto", "photoConsent": False},
}


def v1_backup(page, folder):
    path = folder / "v1.json"
    path.write_text(json.dumps({"app": "fitvice", "v": 1, "exportedAt": "2026-11-21T10:00:00Z", "state": V1_STATE, "photos": []}))
    import_file(page, path)
    expect(page.get_by_role("heading", name="Hej Gammel")).to_be_visible()
    state = stored(page)
    assert state["v"] == 2 and state["exState"]["bench-press"]["kg"] == 42.5 and len(state["sessions"]) == 1
    assert state["food"]["days"]["2026-11-20"]["kcal"] == 1800 and state["program"]["nextIndex"] == 1
    tab(page, "history")
    expect(page.locator(".history-card")).to_have_count(1)


NATIVE_STUB = """
window.calls = [];
const log = (name, value) => window.calls.push([name, value ?? null]);
window.Capacitor = { isNativePlatform: () => false, Plugins: {
  LocalNotifications: {
    requestPermissions: async () => { log('permission'); return { display: 'granted' }; },
    schedule: async (x) => log('schedule', x), cancel: async (x) => log('cancel', x),
  },
  KeepAwake: { keepAwake: async () => log('keepAwake'), allowSleep: async () => log('allowSleep') },
  Filesystem: { writeFile: async (x) => { log('write', x.path); return { uri: 'file:///cache/x' }; } },
  Share: { share: async () => { if (window.cancelShare) throw new Error('Share canceled'); log('share'); } },
  App: { addListener: (name, fn) => { window.back = fn; log('listen', name); }, minimizeApp: async () => log('minimize') },
} };
"""


def native_stubs(browser, url, errors):
    """The phone-only plugins are called with sensible arguments."""
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="da-DK")
    context.add_init_script(NATIVE_STUB)
    page = context.new_page()
    page.on("console", lambda m: m.type in ("error", "warning") and errors.append(f"console: {m.text}"))
    page.on("pageerror", lambda e: errors.append(f"page: {e}"))
    page.goto(url)
    page.evaluate("""async (state) => { const { migrate, saveState } = await import('./js/store.js'); await saveState(migrate(state)); }""", V1_STATE)
    page.reload()
    expect(page.get_by_role("heading", name="Hej Gammel")).to_be_visible()
    calls = lambda name: [c for c in page.evaluate("window.calls") if c[0] == name]
    assert calls("listen") == [["listen", "backButton"]] and not calls("permission")
    tab(page, "settings")
    page.get_by_label("Besked når pausen er slut").check()
    page.wait_for_function("window.calls.some(c => c[0] === 'permission')")
    tab(page, "today")
    page.get_by_role("button", name="Start træning").click()
    page.wait_for_function("document.body.dataset.route === 'session'")
    assert calls("keepAwake")
    page.get_by_label("Sæt 1 kg", exact=True).fill("42,5")
    page.get_by_label("Sæt 1 kg", exact=True).press("Tab")
    page.get_by_role("button", name="Som planlagt").click()
    page.wait_for_function("window.calls.some(c => c[0] === 'schedule')")
    notice = calls("schedule")[0][1]["notifications"][0]
    assert notice["title"] == "Pausen er slut" and notice["id"] == 1 and notice["schedule"]["at"]
    cancels = len(calls("cancel"))
    page.get_by_role("button", name="Spring over", exact=True).click()
    page.wait_for_function("n => window.calls.filter(c => c[0] === 'cancel').length > n", arg=cancels)
    # Back closes a dialog first, then walks back, and minimises on Today.
    page.get_by_role("button", name="Mere", exact=True).click()
    expect(page.locator("dialog")).to_be_visible()
    page.evaluate("window.back()")
    expect(page.locator("dialog")).to_have_count(0)
    page.evaluate("window.back()")
    page.wait_for_function("document.body.dataset.route === 'today'")
    page.evaluate("window.back()")
    page.wait_for_function("window.calls.some(c => c[0] === 'minimize')")
    page.get_by_role("button", name="Fortsæt træning").click()
    page.get_by_role("button", name="Afslut træning").click()
    page.get_by_role("button", name="Afslut", exact=True).click()
    expect(page.get_by_role("heading", name="Godt arbejde")).to_be_visible()
    assert calls("allowSleep")
    page.get_by_role("button", name="Færdig").click()
    # A cancelled share sheet is not a backup.
    page.evaluate("window.Capacitor.isNativePlatform = () => true; window.cancelShare = true")
    tab(page, "settings")
    page.get_by_role("button", name="Eksportér backup").click()
    expect(page.locator("#toast")).to_have_text("Backup blev ikke gemt")
    assert stored(page)["settings"]["lastBackupAt"] is None
    expect(page.locator(".last-backup")).to_contain_text("aldrig")
    page.evaluate("window.cancelShare = false")
    page.get_by_role("button", name="Eksportér backup").click()
    expect(page.locator("#toast")).to_have_text("Backup lavet.")
    assert stored(page)["settings"]["lastBackupAt"]
    # A swap made in a session shows in Program and Today.
    tab(page, "today")
    page.get_by_role("button", name="Start træning").click()
    page.wait_for_function("document.body.dataset.route === 'session'")
    old = page.locator("h1.ex-name").inner_text()
    page.get_by_role("button", name="Byt øvelse").click()
    page.locator("dialog .stack button").first.click()
    expect(page.locator("h1.ex-name")).not_to_have_text(old)
    new = page.locator("h1.ex-name").inner_text()
    swapped = stored(page)
    day = next(d for d in swapped["program"]["days"] if d["id"] == swapped["sessions"][-1]["dayId"])
    ids = [i["exId"] for i in day["items"]]
    assert swapped["sessions"][-1]["plan"][0]["exId"] in ids, ids
    tab(page, "program")
    expect(page.locator("main")).to_contain_text(new)
    context.close()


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
                answer = ANALYSIS_START if first else ANALYSIS
                if any(r.get("unsure") for r in modes):
                    answer = ANALYSIS_LOW
                text = "ok" if "system" not in body else "```json\n" + json.dumps(answer) + "\n```"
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
            shot(page, "session-320", full=False)
            page.get_by_role("button", name="Mere", exact=True).click()
            page.get_by_role("button", name="Kassér").click()
            page.locator("dialog").get_by_role("button", name="Kassér").click()
            expect(page.get_by_role("button", name="Start træning")).to_be_visible()
            page.set_viewport_size({"width": 390, "height": 844})
            backup_and_delete(page, folder)
            history_and_exercise(page)
            program_editing(page)
            seeded_review(page, folder)
            comparison_held_back(page, requests, pictures)
            v1_backup(page, folder)
            native_stubs(browser, url, errors)
            browser.close()
    finally:
        server.kill()

    if errors:
        print("FAILED, browser errors:\n" + "\n".join(errors))
        sys.exit(1)
    print(f"OK: smoke test passed, {len(list(SHOTS.glob('*.png')))} screenshots in {SHOTS}, {len(requests)} stubbed API calls, no console errors")


if __name__ == "__main__":
    main()
