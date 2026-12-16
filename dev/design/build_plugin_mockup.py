#!/usr/bin/env python3
"""Builds plugin-mockup.html (the v3.90 heater tab) from plugin-mockup.template.html.

Takes the layout and the real flow code from switch-pane-mockup.html, so run dev/build.sh first after a change
to the flow. Open plugin-mockup.html in a browser.
"""
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))


def read(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return f.read()


blob = re.search(r"^const DATA = (.*);$", read("switch-pane-mockup.html"), re.M).group(1)
page = read("plugin-mockup.template.html")
marker = "/*@DATA@*/null"
assert page.count(marker) == 1
with open(os.path.join(HERE, "plugin-mockup.html"), "w", encoding="utf-8") as f:
    f.write(page.replace(marker, blob))
print("mockup -> design/plugin-mockup.html")
