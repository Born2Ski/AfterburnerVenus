#!/usr/bin/env python3
"""Builds the Node-RED flow and the Switch pane mockup from one layout.

    layout.json + src/*.js  ->  afterburner.json                    (Pi 2 home test: flow + simulator tab)
                            ->  afterburner-pi5.json                (Pi 5 with the real heater: no simulator)
                            ->  ../design/switch-pane-mockup.html   (open in a browser)

Run from this folder:  python3 -I build_flows.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.join(HERE, "..", "design")

SWITCH_ROLES = ["heater", "target", "power", "mode", "frost"]   # ui_to_heater.js knows these as ab-<role>
REQUIRED_SWITCHES = ["heater", "target", "power"]               # mode and frost are optional on the cards
# Node ID of each row = 100 + its position in this list, wherever the row sits on the cards, so the Pi keeps
# the same device for it. Never reorder or remove entries; add new rows at the END.
ROW_IDS = ["heater", "target", "power", "mode", "room", "status", "body", "supply", "fuelrate", "pump",
           "temp2", "temp3", "glowa", "glowv", "fan", "altitude", "gpin1", "gpin2", "gpout1", "gpout2",
           "analog", "boardtemp", "humidity", "pressure", "glowp", "frost",
           # Options cards (plan §4.3)
           "options", "frostopen", "schedopen", "delayopen", "clocksync", "froston", "frostmode", "frosttarget",
           "frostmax", "frostsoak", "frostfrom", "frostuntil", "tmrsel", "tmraction", "tmrstart", "tmrstop",
           "tmrdays", "tmrtemp", "tmrsave", "tmrstatus", "delaystart", "delaystop", "delayleft"]
RUNTIME_TEXT_KEYS = ["frost_on", "frost_off", "next", "heater_clock", "options_frost", "start_in", "stop_in",
                     "days", "h", "min", "timer_off", "timer_stop", "timer_start"]


def expand_labels(labels):
    """Labels starting with @ are generated: "@times" = 00:00 ... 23:45 in 15-min steps;
    "@range:A:B:STEP:SUFFIX[:PREFIX]" = PREFIX + n + SUFFIX for n = A, A+STEP, ... B."""
    out = []
    for label in labels:
        if label == "@times":
            out += ["%02d:%02d" % (m // 60, m % 60) for m in range(0, 1440, 15)]
        elif label.startswith("@range:"):
            parts = label.split(":")
            a, b, step, suffix = int(parts[1]), int(parts[2]), int(parts[3]), parts[4]
            prefix = parts[5] if len(parts) > 5 else ""
            out += ["%s%d%s" % (prefix, n, suffix) for n in range(a, b + 1, step)]
        else:
            assert not label.startswith("@"), "unknown label generator %r" % label
            out.append(label)
    return out


def is_options(r):
    return r.get("logic") == "options"

BROKER = "ab1broker0000001"
MAIN, SIM = "ab1tabmain000001", "ab1tabsim0000001"


def read(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return f.read()


def resolve_layout(lang=None):
    """Apply a language (layout "i18n") and numbering; return cards -> rows with the names exactly as they will appear."""
    lay = json.loads(read("layout.json"))
    rows = lay["rows"]
    tr = (lay.get("i18n") or {}).get(lang) if lang else None
    if lang:
        assert tr, "no translations for language %s" % lang
    placed = [r for c in lay["cards"] for r in c["rows"]]
    assert len(placed) == len(set(placed)), "a row may be on one card only"
    assert set(placed) <= set(rows), "a card lists a row that is not defined"
    assert set(REQUIRED_SWITCHES) <= set(placed), "switch rows %s must be on a card" % REQUIRED_SWITCHES
    assert set(rows) <= set(ROW_IDS), "add new rows to ROW_IDS (at the end)"
    # Rows defined but not on any card are not built (e.g. 'room' while target_shows_room is on).
    assert set(k for k, r in rows.items() if r["node"] == "switch" and not is_options(r)) <= set(SWITCH_ROLES), \
        "switch rows must be among %s or have \"logic\": \"options\"" % SWITCH_ROLES
    for k, r in rows.items():
        if r["node"] == "indicator" and not is_options(r):
            assert r.get("source"), "indicator row %s needs a 'source'" % k
    assert any(r.get("source") == "status" for r in rows.values()), "one indicator needs source 'status'"
    # Texts the options code writes at runtime (row states, timer summaries), in this language.
    rt = (tr or {}).get("runtime_texts") if lang else lay.get("runtime_texts")
    if any(is_options(rows[r]) for r in placed):
        assert rt and set(RUNTIME_TEXT_KEYS) <= set(rt), "%s: runtime_texts needs %s" % (lang or "en", RUNTIME_TEXT_KEYS)
    lay["_rt"] = rt or {}
    openers = {}
    for card in lay["cards"]:
        if card.get("opened_by"):
            o = card["opened_by"]
            assert o in placed and is_options(rows[o]) and rows[o]["type"] == 1, "opened_by must be an on/off options row: %s" % o
            assert o not in card["rows"], "a card cannot open itself"
            openers[o] = card["group"]
    cards = []
    for ci, card in enumerate(lay["cards"]):
        title = card["group"]
        if tr:
            assert title in tr.get("cards", {}), "%s: card %r has no translation" % (lang, title)
            title = tr["cards"][title]
        group = ("%02d. " % (ci + 1) if lay.get("number_cards") else "") + title
        out_rows, slot, slots = [], 0, {}
        for role in card["rows"]:
            r = dict(rows[role])
            if tr:
                t = tr.get("rows", {}).get(role)
                assert t and t.get("name"), "%s: row %r has no translated name" % (lang, role)
                for k in ("name", "primary", "unit", "labels"):
                    if k in t:
                        r[k] = t[k]
                if r.get("primary") and "primary" not in t:
                    raise AssertionError("%s: row %r has no translated primary label" % (lang, role))
                if rows[role].get("labels") and not str(rows[role]["labels"][0]).startswith("/"):
                    assert len(t.get("labels", [])) == len(rows[role]["labels"]), "%s: row %r needs all %d labels" % (lang, role, len(rows[role]["labels"]))
            if r.get("same_slot_as") in slots:
                n = slots[r["same_slot_as"]]
            else:
                slot += 1
                n = slot
            slots[role] = n
            r["role"] = role
            r["display"] = ("%02d. " % n if lay.get("number_rows") else "") + r["name"]
            if r.get("labels"):
                r["labels"] = expand_labels(r["labels"])
            if r.get("live_label") and not lay.get("live_labels"):
                r["type"] = 1                      # no runtime labels: a plain value (e.g. Time Left in min)
                r.pop("labels", None)
            if r["node"] == "indicator" and r["type"] == 0:
                assert all("," not in label for label in r["labels"]), "labels may not contain commas"
            if r["node"] == "switch" and r["type"] == 6:
                assert r.get("labels"), "dropdown row %s needs labels" % role
            if card.get("opened_by"):              # shown only once its opener is on
                r["hidden_at_start"] = True
            out_rows.append(r)
        if card.get("hidden"):
            assert all(r["node"] == "indicator" for r in out_rows), "only a card of indicators can be hidden"
        cards.append({"group": group, "rows": out_rows, "hidden": bool(card.get("hidden")),
                      "hide_when_stopped": bool(card.get("hide_when_stopped")),
                      "opened_by": card.get("opened_by")})
    return lay, cards


def role_order(cards):
    """Output order of the 'heater -> screen' function: the switches, then every indicator in card order."""
    placed = set(r["role"] for c in cards for r in c["rows"])
    return [s for s in SWITCH_ROLES if s in placed] + \
        [r["role"] for c in cards for r in c["rows"] if r["node"] == "indicator" and not is_options(r)]


def options_order(cards):
    """Output order of the 'options' function: every options row, and every row on a card it opens, in card order."""
    return [r["role"] for c in cards for r in c["rows"] if is_options(r) or c.get("opened_by")]


def options_source(lay, cards):
    """src/options.js with its @build lines filled in from the layout (in the layout's language)."""
    rows = {r["role"]: r for c in cards for r in c["rows"]}
    conf = {
        "cards": [{"opener": c["opened_by"], "rows": [r["role"] for r in c["rows"]]} for c in cards if c.get("opened_by")],
        "rows": {k: {"node": r["node"], "type": r["type"], "name": r["display"],
                     "labels": r.get("labels", []), "options": is_options(r), "setting": bool(r.get("setting"))}
                 for k, r in rows.items() if is_options(r) or k in options_order(cards)},
        "parent": {},                      # opener -> the opener of the card it sits on ('' for the Heating card)
        "delayMin": lay.get("delay_minutes", []),
        "text": lay.get("_rt", {}),
        "liveNames": bool(lay.get("live_names")), "liveLabels": bool(lay.get("live_labels")),
    }
    card_of = {r["role"]: c for c in cards for r in c["rows"]}
    for c in cards:
        if c.get("opened_by"):
            host = card_of[c["opened_by"]]
            conf["parent"][c["opened_by"]] = host.get("opened_by") or ""
    lines = {
        "const ROLES": "const ROLES = %s; // @build" % json.dumps(options_order(cards)),
        "const CONF": "const CONF = %s; // @build" % json.dumps(conf, ensure_ascii=False),
    }
    out = []
    for line in read("src/options.js").split("\n"):
        for start, new in lines.items():
            if line.startswith(start + " =") and "// @build" in line:
                line = new
                lines[start] = None
        out.append(line)
    assert all(v is None for v in lines.values()), "an @build line is missing in src/options.js"
    return "\n".join(out)


def heater_source(lay, cards, allow_sim=True):
    """src/from_heater.js with its four @build lines filled in from the layout."""
    rows = [r for c in cards for r in c["rows"]]
    status = next(r["role"] for r in rows if r.get("source") == "status")
    roles = [("status" if r == status else r) for r in role_order(cards)]
    values = {}
    for r in rows:
        if r["node"] == "indicator" and not is_options(r) and r["source"] != "status":
            values.setdefault(r["source"], []).append([r["role"], r.get("scale", 1)])
    t = next(r for r in rows if r["role"] == "target")
    shown_while = {r["role"]: r["shown_while"] for r in rows if r.get("shown_while")}
    assert all(r["node"] == "indicator" for r in rows if r.get("shown_while")), "shown_while is for indicator rows"
    assert set(shown_while.values()) <= {"running", "not_running"}, "shown_while: running or not_running"
    ui = {"targetMin": t.get("min", 8), "targetMax": t.get("max", 35),
          "targetShowsRoom": bool(lay.get("target_shows_room")), "shownWhile": shown_while,
          "hiddenRows": [r["role"] for c in cards if c.get("hidden") for r in c["rows"]],
          "stoppedHiddenRows": [r["role"] for c in cards if c.get("hide_when_stopped") for r in c["rows"]
                                if r["node"] == "indicator" and r.get("source") != "status"],
          # heater rows on a card the options code opens (Frost Mode): their Show setting is the options code's
          "optionsVis": [r["role"] for c in cards if c.get("opened_by") for r in c["rows"] if not is_options(r)]}
    lines = {
        "const ROLES": "const ROLES = %s; // @build" % json.dumps(roles),
        "const VALUES": "const VALUES = %s; // @build" % json.dumps(values),
        "const UI": "const UI = %s; // @build" % json.dumps(ui),
        "const ALLOW_SIM": "const ALLOW_SIM = %s; // @build" % ("true" if allow_sim else "false"),
    }
    out = []
    for line in read("src/from_heater.js").split("\n"):
        for start, new in lines.items():
            if line.startswith(start + " =") and "// @build" in line:
                line = new
                lines[start] = None
        out.append(line)
    assert all(v is None for v in lines.values()), "an @build line is missing in src/from_heater.js"
    return "\n".join(out)


def build_flow(lay, cards, with_sim, filename):
    nodes = []

    def nid(n):
        return "ab1node%09x" % n

    def add(n, typ, tab, x, y, wires, **kw):
        d = {"id": nid(n), "type": typ, "z": tab, "x": x, "y": y, "wires": wires}
        d.update(kw)
        nodes.append(d)

    def func(n, tab, x, y, name, src, outputs, wires, initialize=""):
        add(n, "function", tab, x, y, wires, name=name, func=src, outputs=outputs,
            timeout=0, noerr=0, initialize=initialize, finalize="", libs=[])

    def targets(t):
        return [nid(x) for x in (t if isinstance(t, list) else [t])]

    def mqtt_in(n, tab, x, y, topic, target):
        add(n, "mqtt in", tab, x, y, [targets(target)], name=topic, topic=topic, qos="0", datatype="auto-detect",
            broker=BROKER, nl=False, rap=True, rh=0, inputs=0)

    def mqtt_out(n, tab, x, y, name):
        add(n, "mqtt out", tab, x, y, [], name=name, topic="", qos="0", retain="", respTopic="", contentType="",
            userProps="", correl="", expiry="", broker=BROKER)

    def inject(n, tab, x, y, name, props, target, repeat="", once=False, delay=1):
        add(n, "inject", tab, x, y, [targets(target)], name=name, props=props, repeat=repeat, crontab="",
            once=once, onceDelay=delay, topic="", payload="", payloadType="date")

    nodes.append({"id": MAIN, "type": "tab", "label": "Afterburner", "disabled": False,
                  "info": "Afterburner diesel heater on the Switch pane. Built from flows/layout.json; see plan.md."
                          + ("" if with_sim else " Real-heater build: no simulator, the AfterburnerSIM prefix is ignored.")})
    if with_sim:
        nodes.append({"id": SIM, "type": "tab", "label": "Afterburner SIMULATOR", "disabled": False,
                      "info": "A pretend heater for testing on the Pi 2. Not included in afterburner-pi5.json."})
    nodes.append({"id": BROKER, "type": "mqtt-broker", "name": "Pi broker", "broker": "localhost", "port": "1883",
                  "clientid": "", "autoConnect": True, "usetls": False, "protocolVersion": "4", "keepalive": "60",
                  "cleansession": True, "autoUnsubscribe": True,
                  "birthTopic": "", "birthQos": "0", "birthRetain": "false", "birthPayload": "", "birthMsg": {},
                  "closeTopic": "", "closeQos": "0", "closeRetain": "false", "closePayload": "", "closeMsg": {},
                  "willTopic": "", "willQos": "0", "willRetain": "false", "willPayload": "", "willMsg": {},
                  "userProps": "", "sessionExpiry": ""})

    # ---- main tab -----------------------------------------------------------------------------------
    HEATER_FN, UI_FN, OUT, OPT_FN = 10, 11, 12, 13
    opt_order = options_order(cards)
    readers = [HEATER_FN, OPT_FN] if opt_order else HEATER_FN       # who gets the heater's messages and the tick
    for k, t in enumerate(["+/status", "+/sts/#", "+/JSONout"]):
        mqtt_in(1 + k, MAIN, 130, 200 + 60 * k, t, readers)
    inject(4, MAIN, 130, 400, "every 15 s", [{"p": "topic", "v": "_tick", "vt": "str"}], readers,
           repeat="15", once=True, delay=1)

    order = role_order(cards)
    widget = {r["role"]: 100 + ROW_IDS.index(r["role"]) for c in cards for r in c["rows"]}
    func(HEATER_FN, MAIN, 420, 300, "heater → screen", heater_source(lay, cards, with_sim), len(order) + 1,
         [[nid(widget[r])] for r in order] + [[nid(OUT)]], initialize="flow.set('ab', undefined); flow.set('absw', undefined);")
    if opt_order:
        func(OPT_FN, MAIN, 420, 700, "options → screen and heater", options_source(lay, cards), len(opt_order) + 1,
             [[nid(widget[r])] for r in opt_order] + [[nid(OUT)]], initialize="flow.set('abo', undefined);")

    for card in cards:
        for r in card["rows"]:
            role = r["role"]
            y = 40 + 50 * ROW_IDS.index(role)   # editor position fixed per row too: a moved row is not "modified"
            if r["node"] == "switch":
                cfg = dict(switch_1_type=r["type"], switch_1_min=r.get("min", 0), switch_1_max=r.get("max", ""),
                           switch_1_initial=r.get("initial", 0), switch_1_label="", switch_1_unit=r.get("unit", ""),
                           switch_1_step=r.get("step", 1), switch_1_customname=r["display"],
                           switch_1_group=card["group"],
                           switch_1_include_measurement=bool(role == "target" and lay.get("target_shows_room")),
                           switch_1_show_ui_input=0 if r.get("hidden_at_start") else 2,
                           switch_1_passthrough_mode="auto_only")
                if r["type"] == 6:
                    cfg["switch_1_label"] = json.dumps(r["labels"], ensure_ascii=False)
                logic = OPT_FN if is_options(r) else UI_FN    # who acts on a touch
                add(widget[role], "victron-virtual-switch", MAIN, 760, y, [[], [nid(logic)]],
                    name="ab-" + role, outputs=2, **cfg)
            else:
                add(widget[role], "victron-virtual-indicator", MAIN, 760, y, [[]], name="ab-" + role,
                    customname=r["display"], group=card["group"], indicator_type=r["type"],
                    unit=r.get("unit", ""), labels=",".join(r.get("labels", [])),
                    primary_label=r.get("primary", ""), range_min="", range_max="",
                    decimals=str(r.get("decimals", "")),
                    # Heater Activity is always shown; value rows start hidden and the flow shows them
                    # once their value has arrived (from_heater.js setRowVis).
                    show_ui_input=2 if (r.get("source") == "status" and not card["hidden"]) else 0)
    func(UI_FN, MAIN, 1040, 160, "screen → heater", read("src/ui_to_heater.js"), 2,
         [[nid(OUT)], [nid(HEATER_FN)]])
    mqtt_out(OUT, MAIN, 1280, 300, "to Afterburner")

    if with_sim:
        # ---- simulator tab ------------------------------------------------------------------------------
        SIM_FN, SIM_OUT = 50, 51
        mqtt_in(40, SIM, 170, 80, "AfterburnerSIM/cmd/#", SIM_FN)
        mqtt_in(41, SIM, 170, 140, "AfterburnerSIM/JSONin", SIM_FN)

        def sim(v):
            return [{"p": "sim", "v": v, "vt": "str"}]

        inject(42, SIM, 150, 220, "every 2 s", sim("tick"), SIM_FN, repeat="2", once=True, delay=3)
        inject(43, SIM, 170, 300, "Power on (online)", sim("online"), SIM_FN, once=True, delay=2)
        inject(44, SIM, 170, 360, "Power loss (offline)", sim("offline"), SIM_FN)
        inject(45, SIM, 170, 440, "Fault: E-08 flame out", sim("fault"), SIM_FN)
        inject(46, SIM, 170, 500, "Low voltage 10.9 V", sim("lowvolt"), SIM_FN)
        inject(47, SIM, 170, 560, "Normal voltage 12.6 V", sim("normalvolt"), SIM_FN)
        inject(48, SIM, 170, 640, "Delay: skip to the last minute", sim("delayend"), SIM_FN)
        func(SIM_FN, SIM, 460, 300, "pretend Afterburner", read("src/simulator.js"), 1, [[nid(SIM_OUT)]],
             initialize="context.set('s', undefined);")
        mqtt_out(SIM_OUT, SIM, 720, 300, "publish as AfterburnerSIM")

    ids = {n["id"] for n in nodes}
    for n in nodes:
        for port in n.get("wires", []):
            for w in port:
                assert w in ids, (n["id"], w)
        if n["type"] == "function":
            assert len(n["wires"]) == n["outputs"], n["name"]
    with open(os.path.join(HERE, filename), "w", encoding="utf-8") as f:
        json.dump(nodes, f, indent=1, ensure_ascii=False)
    return len(nodes)


def build_mockup(lay, cards):
    template_path = os.path.join(DESIGN, "mockup.template.html")
    with open(template_path, encoding="utf-8") as f:
        html = f.read()
    data = {
        "layout": {"cards": cards, "target_shows_room": bool(lay.get("target_shows_room"))},
        "roleOrder": role_order(cards),
        "optOrder": options_order(cards),
        "src": {"fromHeater": heater_source(lay, cards), "uiToHeater": read("src/ui_to_heater.js"),
                "simulator": read("src/simulator.js"),
                "options": options_source(lay, cards) if options_order(cards) else ""},
    }
    blob = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    marker = "/*@DATA@*/null"
    assert html.count(marker) == 1
    html = html.replace(marker, blob)
    with open(os.path.join(DESIGN, "switch-pane-mockup.html"), "w", encoding="utf-8") as f:
        f.write(html)


if __name__ == "__main__":
    layout, resolved = resolve_layout()
    n = build_flow(layout, resolved, True, "afterburner.json")
    n5 = build_flow(layout, resolved, False, "afterburner-pi5.json")
    for lang in sorted(layout.get("i18n") or {}):           # same nodes and IDs, texts in that language
        tlayout, tcards = resolve_layout(lang)              # tlayout carries that language's runtime texts
        build_flow(tlayout, tcards, False, "afterburner-pi5.%s.json" % lang)
        print("%d nodes -> afterburner-pi5.%s.json" % (n5, lang))
        for c in tcards:
            print("  [%s] %s" % (c["group"], " | ".join(r["display"] for r in c["rows"])))
    build_mockup(layout, resolved)
    print("%d nodes -> afterburner.json (Pi 2, with simulator)" % n)
    print("%d nodes -> afterburner-pi5.json (Pi 5, real heater only)" % n5)
    print("mockup -> design/switch-pane-mockup.html")
    for c in resolved:
        print("  [%s] %s" % (c["group"], " | ".join(r["display"] for r in c["rows"])))
