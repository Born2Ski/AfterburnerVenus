#!/usr/bin/env python3
"""Builds Afterburner.json, the Heater tab for the Venus OS New UI (gui-v2 v1.4.6 = Venus OS v3.90-beta19).

usage: python3 build_plugin.py <gui-v2 source directory> <Qt tools>

The gui-v2 source (https://github.com/victronenergy/gui-v2) brings tools/gui-v2-plugin-compiler.py; take the
version the plugin is for. <Qt tools> is a directory with rcc, lupdate and lrelease, or the PySide6 folder of the
PySide6-Essentials Python package (site-packages/PySide6), which has them in other places.
From gui-v2 v1.4.7 on a plugin's name needs an app ID ("MyApp.PluginName") and other options: not built here yet.
"""
import hashlib
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "Afterburner"
MIN_GUI = "v1.4.6"                  # the first gui-v2 with navigation pages and cards from plugins


def rows():
    """ROW_IDS of the flow: the plugin finds each row by its place in this list."""
    with open(os.path.join(HERE, "..", "flows", "build_flows.py"), encoding="utf-8") as f:
        src = re.search(r"^ROW_IDS = (\[.*?\])", f.read(), re.M | re.S).group(1)
    return re.findall(r'"([a-z0-9]+)"', src)


def qt_tools(given, target):
    """A directory with rcc, lupdate and lrelease side by side, as the compiler looks for them."""
    given = os.path.abspath(given)
    if not os.path.isfile(os.path.join(given, "Qt", "libexec", "rcc")):
        return given
    os.makedirs(target)
    for name, path in (("rcc", "Qt/libexec/rcc"), ("lupdate", "lupdate"), ("lrelease", "lrelease")):
        with open(os.path.join(target, name), "w") as f:
            f.write('#!/bin/sh\nexec "%s" "$@"\n' % os.path.join(given, path))
        os.chmod(os.path.join(target, name), 0o755)
    return target


def sources(target):
    """Copies the plugin to target, with the flow's row list filled in."""
    shutil.copytree(os.path.join(HERE, NAME), target, ignore=shutil.ignore_patterns(".*"))
    path = os.path.join(target, "HeaterData.qml")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    line = "readonly property var rowIds: [%s] // @rows" % ", ".join('"%s"' % r for r in rows())
    text, n = re.subn(r"readonly property var rowIds: \[.*\] // @rows", line, text)
    assert n == 1, "the @rows line is missing in HeaterData.qml"
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def file_time(folder):
    """The time rcc stores for every file, made from the contents: the same source always gives the same plugin, and
    any change gives another time. Qt keeps compiled pages on disk and knows them by this time only: with one fixed
    time an updated plugin would still show its old pages."""
    h = hashlib.sha256()
    for name in sorted(os.listdir(folder)):
        with open(os.path.join(folder, name), "rb") as f:
            h.update(name.encode() + b"\0" + f.read() + b"\0")
    return 1735689600 + int(h.hexdigest(), 16) % (365 * 24 * 3600)      # somewhere in 2025


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    compiler = os.path.join(os.path.abspath(sys.argv[1]), "tools", "gui-v2-plugin-compiler.py")
    with open(os.path.join(HERE, "..", "..", "version"), encoding="utf-8") as f:
        version = f.readline().strip().lstrip("v")
    with tempfile.TemporaryDirectory(dir=HERE, prefix=".build-") as tmp:
        work = os.path.join(tmp, NAME)
        sources(work)
        env = dict(os.environ, SOURCE_DATE_EPOCH=str(file_time(work)),
                   PATH=qt_tools(sys.argv[2], os.path.join(tmp, "bin")) + os.pathsep + os.environ["PATH"])
        subprocess.run([sys.executable, compiler, "--version", version, "--min-required-version", MIN_GUI,
                        "--navigation", "HeaterPage.qml", "flame.svg", "Heater", "BeforeNotifications",
                        "--card", "HeaterCard.qml", "2"], cwd=work, env=env, check=True)
        shutil.copy(os.path.join(work, NAME + ".json"), os.path.join(HERE, NAME + ".json"))
    print("built", os.path.join(HERE, NAME + ".json"))
