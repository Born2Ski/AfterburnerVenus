"""Taps through the compiled Heater tab (Afterburner.json) against the built flow and the pretend heater, and checks
what reaches the heater. Run from dev/:  <python with PySide6> plugin/test/test_plugin.py [screenshot folder]
Needs flows/afterburner.json (flows/build_flows.py) and plugin/Afterburner.json (plugin/build_plugin.py).
"""
import json
import math
import os
import re
import sys
from xml.etree import ElementTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rig  # noqa: E402

SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
results = []


def check(name, ok):
    results.append((name, bool(ok)))
    print(("ok    " if ok else "FAIL  ") + name)
    if not ok:
        print("      on the screen:", r.texts() if "r" in globals() else "")


def page(x, y):
    """A point on the page (800 x 352) on the screen: below the status bar."""
    return x, y + 56


r = rig.Rig(TICK=400)


def shot(name):
    if SHOTS:
        r.shot(os.path.join(SHOTS, name + ".png"))


def sends(ms=1600):
    r.wait(ms)
    return r.sent()


def digits(text):
    """Screen position of a clock's digits, leftmost first."""
    return sorted([(x, y) for t, x, y in r.labels() if t == text])


check("the tab finds the flow and shows the stopped heater", r.until(lambda: r.has("^Stopped$")))
r.wait(1500)
r.sent()
check("home: target 20.0 °C, Start, three tiles", r.has("^20.0$") and r.has("^Start$") and r.has("^Delayed start$")
      and r.has("^Schedule$") and r.has("^Frost$"))
check("home: the next timer start is shown", r.has("^Next start (Mon|Tue|Wed|Thu|Fri) 07:00$"))
check("home: no readings while stopped and cold", not r.has("^Heater body$"))
check("home: the cabin temperature under the target, also while stopped", r.has(r"^Cabin \d+\.\d °C$"))
shot("01-home")

# The Pi 3's touchscreen does not show QtQuick.Shapes with the curve renderer (v1.7~1: no ring, no icons, empty + and -).
SOURCE = os.path.join(rig.DEV, "plugin", "Afterburner")
check("nothing is drawn with QtQuick.Shapes", not any("import QtQuick.Shapes" in open(os.path.join(SOURCE, f), encoding="utf-8").read()
      for f in os.listdir(SOURCE) if f.endswith(".qml")))


def pixels(*points):
    im = r.view.grabWindow()
    k = im.width() / 800
    return [im.pixelColor(int((x + 0.5) * k), int((y + 0.5) * k)).getRgb()[:3] for x, y in points]


def apart(a, b):
    return sum(abs(i - j) for i, j in zip(a, b)) > 120


m_ink, m_back, p_ink, p_up, p_back = pixels(page(150, 296), page(150, 306), page(230, 296), page(230, 290), page(240, 306))
check("the - and + are visible on their buttons", apart(m_ink, m_back) and apart(p_ink, p_back) and apart(p_up, p_back))
cold, hot, rest, inside = pixels(page(50, 172), page(190, 32), page(330, 172), page(190, 72))
check("the ring: blue, orange, and grey past the setpoint", cold[2] > cold[0] and hot[0] > hot[2] + 60 and 20 < max(rest) < 90 and max(inside) < 20)
flat = pixels(*[page(400 + i, 254) for i in range(0, 32)])
check("the tile icon is visible", any(apart(x, flat[0]) for x in flat))

# The setpoint: + and -, held quick taps, and a drag on the ring.
PLUS, MINUS = page(230, 296), page(150, 296)
r.tap_at(*PLUS)
check("+ sends one setpoint, 20.5", sends() == ["cmd/TempDesired 20.5"] and r.has("^20.5$"))
for p in (PLUS, PLUS, MINUS):
    r.tap_at(*p)
    r.wait(120)
m = sends(2000)
check("quick + + -: one command, the last value (21)", m == ["cmd/TempDesired 21"])
r.wait(2500)
check("quick + + -: the screen stays on 21", r.has("^21.0$"))
f = (21 - 8) / 17
a = math.radians(135 + 270 * f)
r.drag(*page(20 + 170 + 140 * math.cos(a), 172 + 140 * math.sin(a)), *page(190, 32))
check("dragging the ring to the top sends 16.5 °C", sends(2000)[-1:] == ["cmd/TempDesired 16.5"])
r.wait(2500)

# Start
r.tap("^Start$")
check("Start sends Run 1", sends(600) == ["cmd/Run 1"])
check("starting: the steps and the Stop button", r.until(lambda: r.has("^Glow plug heating$"), 3000) and r.has("^Glow$") and r.has("^Stop$"))
shot("02-starting")
check("running: state, readings and the cabin temperature",
      r.until(lambda: r.texts().count("Running") == 2, 15000)          # the state, and the last step
      and r.has("^Heater body$") and r.has("^Fan$") and r.until(lambda: r.has(r"^Cabin \d+\.\d °C$"), 3000))
r.wait(800)
shot("03-running")

# Switches pane card
r.view.rootObject().setProperty("showCard", True)
r.wait(500)
check("card: Afterburner, running, target and Stop", r.has("^Afterburner$") and r.has("^Running$") and r.has("^16.5 °C$") and r.has("^Stop$"))
shot("04-card")
r.view.rootObject().setProperty("showCard", False)
r.wait(300)

# Delayed stop
r.tap("^Delayed stop$")
r.wait(300)
r.tap("^45 min$")
check("delayed stop 45 min sends Snooze 45", sends(1200) == ['JSONin {"Snooze":45}'])
check("delay page: countdown and Cancel", r.until(lambda: r.has("^4[45] min$") and r.has("^Cancel$")) and r.has(r"^Stops \d\d:\d\d$"))
shot("05-delay")
r.tap("^Cancel$")
check("Cancel sends Snooze 0", sends(1200) == ['JSONin {"Snooze":0}'])
r.tap_at(*page(36, 24))                                              # back
r.wait(300)
r.tap("^Stop$")
check("Stop sends Run 0", sends(600) == ["cmd/Run 0"])
check("stopping: the cool-down steps", r.until(lambda: r.has("^Shut down$"), 4000))
check("stopped again", r.until(lambda: r.has("^Stopped$"), 20000))

# Schedule
r.tap("^Schedule$")
check("schedule: the heater's two timers and its clock", r.until(lambda: r.has("^07:00–08:30$")) and r.has("^17:00–22:00$")
      and r.has(r"^Heater clock \d\d:\d\d$") and r.has("^Add timer$"))
shot("06-schedule")
r.tap("^Sync with GX$")
m = sends(1200)
check("Sync with GX sets the heater's clock", len(m) == 1 and m[0].startswith('JSONin {"DateTime":'))
r.tap("^07:00–08:30$")
check("timer 1 opens with its values", r.until(lambda: r.has("^Timer 1$") and r.has("^Mon–Fri$") and len(digits("07")) == 1))
(hx, hy) = digits("07")[0]
r.tap_at(hx, hy - 49)                                                # start: one hour later
(hx, hy) = digits("08")[-1]
r.tap_at(hx, hy - 49)                                                # stop: one hour later
r.tap_at(*page(738, 308))                                            # temperature +
r.wait(200)
check("timer edits: shown, nothing sent yet", r.has("^08$") and r.has("^09$") and r.has("^18 °C$") and r.sent() == [])
shot("07-timer")
r.tap("^Save$")
check("Save goes back to the list", r.until(lambda: r.has("^08:00–09:30$"), 10000))
m = r.sent()
check("Save sends the whole timer once, as the heater's web page does", len(m) == 1 and m[0] ==
      'JSONin {"TimerStart":"1 8:0","TimerStop":"1 9:30","TimerRepeat":"1 1","TimerDays":"1 Mon,Tue,Wed,Thu,Fri",'
      '"TimerTemp":"1 18","TimerMode":"1 0","TimerConflict":1,"NVsave":8861}')
r.tap("^Add timer$")
check("add timer: timer 3, every day 07:00-08:00", r.until(lambda: r.has("^Timer 3$") and r.has("^07$") and r.has("^08$")))
r.tap("^Save$")
check("the new timer is listed", r.until(lambda: r.has("^07:00–08:00$"), 10000))
m = r.sent()
check("the new timer is sent", len(m) == 1 and '"TimerDays":"3 Sun,Mon,Tue,Wed,Thu,Fri,Sat"' in m[0] and '"TimerStart":"3 7:0"' in m[0])
r.tap("^Add timer$")
r.until(lambda: r.has("^Timer 4$") and r.has("^Mon–Fri$"))
r.tap("^Mon–Fri$")
r.tap("^Save$")
check("an overlap: the heater switches the timer off and the page says why",
      r.until(lambda: r.has("^Overlaps timer 3, so the heater switched it off$"), 10000))
shot("08-overlap")
r.sent()
r.tap_at(*page(36, 24))
check("back after a refused save asks first: the heater does not have these times",
      r.until(lambda: r.has("^Save the changes to timer 4\\?$"), 2000))
r.tap("^Discard$")
r.wait(300)
check("the refused timer is not listed", r.has("^Add timer$") and r.texts().count("07:00–08:00") == 1)
r.tap("^17:00–22:00$")
r.until(lambda: r.has("^Timer 2$") and r.has("^Sat–Sun$"))
r.tap("^Start only$")
r.tap("^Once$")
r.tap_at(*page(36, 24))
check("back with changes asks first", r.until(lambda: r.has("^Save the changes to timer 2\\?$"), 2000))
shot("09-ask")
r.tap("^Discard$")
check("Discard sends nothing", r.until(lambda: r.has("^Schedule$"), 2000) and sends(800) == [])
r.tap_at(*page(36, 24))
r.wait(300)

# Frost
r.tap("^Frost$")
check("frost: the heater's settings (start 4 °C, target 8 °C, 15 min)", r.until(lambda: r.has("^4 °C$") and r.has("^8 °C$") and r.has("^15 min$")))
r.tap("^Off$")
check("frost on: the FrostCommand wrapper", sends(1200) == ['JSONin {"FrostCommand":1,"FrostEnable":1}', 'JSONin {"FrostCommand":0}'])
X = lambda t: 56 + t / 25 * 346                                      # noqa: E731
r.drag(*page(X(8), 152), *page(X(14), 152))
check("dragging the target to 14 °C sends a rise of 10", sends(2500)[1:2] == ['JSONin {"FrostRise":10,"NVsave":8861}'])
r.drag(*page(X(4), 152), *page(X(7), 152))
check("dragging the start to 7 °C sends FrostOn 7, the target moves along",
      sends(2500)[1:2] == ['JSONin {"FrostOn":7,"NVsave":8861}'] and r.has("^17 °C$"))
r.tap("^Hold 17 °C$")
check("Hold the target sends a negative rise", sends(1200)[1:2] == ['JSONin {"FrostRise":-10,"NVsave":8861}'])
SOAK_PLUS, SOAK_MINUS = page(738, 184), page(580, 184)
for p in (SOAK_PLUS, SOAK_PLUS, SOAK_MINUS):
    r.tap_at(*p)
    r.wait(120)
m = sends(2500)
check("soak + + -: one change, 20 min", [x for x in m if "FrostSoak" in x] == ['JSONin {"FrostSoak":1200000,"NVsave":8861}'])
r.drag(*page(462 + 300 * 0.75, 110), *page(462 + 300 * 0.55, 110))
check("max power 60 %", sends(2500)[1:2] == ['JSONin {"FrostMaxHz":24,"NVsave":8861}'] and r.has("^60 %$"))
r.tap("^Set hours$")
check("Set hours: 22:00 until 10:00", sends(1200)[1:2] == ['JSONin {"FrostStart":"22:00","FrostStop":"10:00","NVsave":8861}'])
r.until(lambda: r.has("^10:00$"))
r.tap("^10:00$")
r.wait(200)
(hx, hy) = digits("10")[0]
r.tap_at(hx, hy + 49)
shot("10-pick")
r.tap("^OK$")
check("until one hour earlier: 09:00", sends(1200)[1:2] == ['JSONin {"FrostStart":"22:00","FrostStop":"09:00","NVsave":8861}'])
r.tap("^Hold the usual")
check("Hold the usual setpoint sends a rise of 0", sends(1200)[1:2] == ['JSONin {"FrostRise":0,"NVsave":8861}'])
r.wait(800)
shot("11-frost")
r.tap_at(*page(36, 24))
r.wait(300)
check("home: the Frost tile shows it is on", r.has("^Below 7 °C$"))

# Fixed power, an error, light mode, offline
r.bus.send({"json": {"Thermostat": 0}})
check("fixed power mode: the dial shows the power", r.until(lambda: r.has("^Heat power$")))
r.tap_at(*PLUS)
m = sends(2000)
check("+ in fixed power mode sends a higher demand", len(m) == 1 and m[0].startswith("cmd/TempDesired "))
shot("12-power")
r.bus.send({"json": {"Thermostat": 1}})
r.until(lambda: r.has("^Target$"))
r.tap("^Start$")
r.until(lambda: r.has("^Running$"), 15000)
r.bus.send({"sim": "fault"})
check("an error is shown, with what to do", r.until(lambda: r.has("^E-08 Flame out$")) and r.has("^Press Start to clear the error and try again$"))
check("an error: the button offers Start", r.until(lambda: r.has("^Start$"), 3000))
r.bus.set_dark(False)
r.wait(500)
shot("13-light")
r.tap("^Frost$")
r.wait(500)
shot("14-light-frost")
r.bus.set_dark(True)
r.bus.send({"sim": "offline"})
check("offline: the tab says so and goes back to the start", r.until(lambda: r.has("^Heater offline$"), 3000) and not r.has("^Frost protection$"))
shot("15-offline")
r.bus.send({"sim": "online"})
check("online again", r.until(lambda: r.has("^Start$"), 5000))
check("nothing was sent on its own at any time", r.sent() == [] or all("Refresh" in x for x in r.sent()))
r.close()

none = rig.Rig(start=False)
check("no flow: the tab says the flow is not found", none.until(lambda: none.has("^Afterburner flow not found$"), 3000))
none.close()

# Dutch: every page, and no English word of the tab left. (State and error texts come from the flow, here the English one.)
def texts_of(lang):
    tree = ElementTree.parse(os.path.join(SOURCE, "Afterburner_%s.ts" % lang))
    return {m.get("id"): m.findtext("translation") for m in tree.iter("message")}


english, dutch = texts_of("en"), texts_of("nl")
left = [re.escape(t).replace("%1", ".+").replace("%2", ".+") for i, t in english.items() if t != dutch[i] and t not in dutch.values()]
before, r = r, rig.Rig(lang="nl", TICK=400)                        # the first rig stays: Qt still uses its plugin data
seen = set()


def dutch_page(name, *texts):
    ok = r.until(lambda: all(r.has("^" + t + "$") for t in texts))
    seen.update(t for t, x, y in r.labels() if y < 408)               # without the rig's own navigation bar
    check("Dutch: " + name, ok)


dutch_page("home", "Ingesteld", r"Binnen \d+\.\d °C", "Later starten", "Schema", "Vorst", "Uit")
r.tap("^Later starten$")
dutch_page("delayed start", "Later starten", "Niet ingesteld", "1 u 30", r"Kachel starten over…")
r.tap_at(*page(36, 24))
r.wait(300)
r.tap("^Schema$")
dutch_page("schedule", r"Kachelklok \d\d:\d\d", "Gelijkzetten met GX", "Timer toevoegen")
r.tap("^07:00–08:30$")
dutch_page("timer", "Timer 1", "Opslaan", "Alleen start", "Ma–vr", "Temperatuur")
r.tap_at(*page(36, 24))
r.wait(300)
r.tap_at(*page(36, 24))
r.wait(300)
r.tap("^Vorst$")
dutch_page("frost", "Vorstbeveiliging", "Max. vermogen", "Nadraaitijd", "Verwarmen tot 8 °C, dan stoppen", "Altijd")
r.tap_at(*page(36, 24))
r.wait(300)
r.tap("^Start$")
dutch_page("starting", "Gloeien", "Ontsteken", "Ventilator", "tpm", "Later stoppen")
r.bus.send({"sim": "offline"})
dutch_page("offline", "Kachel offline")
seen -= {"Running"}                                                  # the flow's state
wrong = sorted(t for t in seen if any(re.fullmatch(e, t) for e in left))
check("Dutch: no English word of the tab left" + (": " + ", ".join(wrong) if wrong else ""), not wrong)
r.close()

with open(os.path.join(rig.DEV, "..", "version"), encoding="utf-8") as f:
    VERSION = f.readline().strip()
rigs = [r]                                                          # they stay, as above
for lang, word in (("en", "Version"), ("nl", "Versie")):
    r = rig.Rig(start=False, lang=lang, settings=True)
    rigs.append(r)
    check("settings page (%s): %s %s" % (lang, word, VERSION),
          r.until(lambda: r.has("^%s$" % word) and r.has("^%s$" % re.escape(VERSION)), 3000))
    shot("16-settings-" + lang)
    r.close()

check("the name in the navigation bar is translated", [i for i in r.plugin["integrations"] if i["type"] == 3][0]["title"] == "afterburner_heater" and dutch["afterburner_heater"] == "Kachel")
check("no QML warnings or errors", not rig.problems)
failed = [n for n, ok in results if not ok]
print("\n%d checks, %s" % (len(results), "%d FAILED" % len(failed) if failed else "ALL PASSED"))
sys.stdout.flush()
os._exit(1 if failed else 0)                 # no teardown: Qt would print about values that are gone
