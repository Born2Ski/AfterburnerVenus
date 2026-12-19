"""The test rig: the compiled plugin (Afterburner.json) on a stand-in of the New UI, wired to the built flow with the
pretend heater (gx.js). Taps and drags are real mouse events on the window.

The stand-in types in stubs/ have exactly the members of Victron's API record (checked here), so anything that is not
in the plugin API fails.
"""
import base64
import json
import os
import re
import sys

from PySide6.QtCore import (QByteArray, QEvent, QEventLoop, QObject, QPoint, QPointF, QProcess, QProcessEnvironment, QResource, Qt, QTimer,
                            QTranslator, QUrl, Property, Signal, Slot, QtMsgType, qInstallMessageHandler)
from PySide6.QtGui import QFont, QFontDatabase, QGuiApplication, QMouseEvent
from PySide6.QtQuick import QQuickItem, QQuickView

os.environ.setdefault("QML_DISABLE_DISK_CACHE", "1")     # always test this build, and write nothing outside this folder

HERE = os.path.dirname(os.path.abspath(__file__))
DEV = os.path.dirname(os.path.dirname(HERE))
problems = []


def on_message(mode, context, message):
    if "font family aliases" in message:            # the test machine's fonts, not the plugin
        return
    if mode != QtMsgType.QtDebugMsg and mode != QtMsgType.QtInfoMsg:
        problems.append(message)
        print("    [qt]", message)


class Bus(QObject):
    devicesChanged = Signal()
    darkChanged = Signal()
    revisionChanged = Signal()

    def __init__(self):
        super().__init__()
        self.values, self.writes, self.mqtt, self._devices, self._dark, self._rev = {}, [], [], {}, True, 0
        self.proc = QProcess(self)
        self.proc.setProcessChannelMode(QProcess.ForwardedErrorChannel)
        self.proc.readyReadStandardOutput.connect(self.read)
        self.rest = b""

    def start(self, **env):
        e = QProcessEnvironment.systemEnvironment()
        for k, v in env.items():
            e.insert(k, str(v))
        self.proc.setProcessEnvironment(e)
        self.proc.start("node", [os.path.join(HERE, "gx.js"), os.path.join(DEV, "flows", "afterburner.json")])

    def send(self, o):
        self.proc.write((json.dumps(o) + "\n").encode())

    def read(self):
        *lines, self.rest = (self.rest + bytes(self.proc.readAllStandardOutput())).split(b"\n")
        for line in lines:
            o = json.loads(line)
            if "mqtt" in o:
                self.mqtt.append(o["mqtt"])
            found = len(self._devices)
            for uid, v in o.get("set", []):
                self.values[uid] = v
                if uid.endswith("/Serial"):
                    self._devices[uid[:-7]] = v
            if len(self._devices) != found:
                self.devicesChanged.emit()
        if lines:
            self._rev += 1
            self.revisionChanged.emit()

    @Slot(str, result="QVariant")
    def get(self, uid):
        return self.values.get(uid)

    @Property(int, notify=revisionChanged)
    def revision(self):
        return self._rev

    @Slot(str, "QVariant")
    def write(self, uid, v):
        if isinstance(v, float) and v == int(v):
            v = int(v)
        self.writes.append((uid, v))
        self.send({"write": [uid, v]})

    @Property(str, notify=devicesChanged)
    def devices(self):
        return json.dumps(sorted(self._devices.items(), key=lambda x: x[1]))

    @Property(bool, notify=darkChanged)
    def dark(self):
        return self._dark

    def set_dark(self, on):
        self._dark = on
        self.darkChanged.emit()


def check_stubs(api_path):
    """The stand-in types may not have a member that Victron's API record does not have."""
    with open(api_path, encoding="utf-8") as f:
        api = {t["name"]: t for t in json.load(f)["types"]}
    folder = os.path.join(HERE, "stubs", "Victron", "GuiPlugins")
    for name in sorted(os.listdir(folder)):
        if name.endswith(".qml"):
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                text = f.read()
            known = {p["name"] for k in ("properties", "methods", "signals") for p in api[name[:-4]].get(k, [])}
            mine = set(re.findall(r"^\t(?:default |readonly )*property \S+ (\w+)", text, re.M)) | set(re.findall(r"^\tfunction (\w+)", text, re.M))
            extra = {m for m in mine - known if not m.startswith("__")} - {"dark", "fill"}
            assert not extra, (name, extra)


class Rig:
    def __init__(self, start=True, lang="en", settings=False, **env):
        self.app = QGuiApplication.instance() or QGuiApplication(sys.argv[:1])
        qInstallMessageHandler(on_message)
        with open(os.path.join(DEV, "plugin", "Afterburner.json"), encoding="utf-8") as f:
            self.plugin = json.load(f)
        self.data = QByteArray(base64.b64decode(self.plugin["resource"]))
        assert QResource.registerResourceData(self.data)
        # as gui-v2: English first, then the chosen language over it
        self.translators = []
        for code in ["en"] + [lang] * (lang != "en"):
            t = QTranslator()
            assert t.load(":/Afterburner/Afterburner_%s.qm" % code), code
            self.app.installTranslator(t)
            self.translators.append(t)
        if os.environ.get("GUI_FONT"):                   # gui-v2's fonts/Roboto-Regular.ttf: to see if the texts fit
            self.app.setFont(QFont(QFontDatabase.applicationFontFamilies(QFontDatabase.addApplicationFont(os.environ["GUI_FONT"]))[0]))
        # GuiPluginLoader's integration types: 1 settings page, 3 navigation page, 5 card
        by_type = {i["type"]: i for i in self.plugin["integrations"]}
        nav, card = by_type[1 if settings else 3], by_type[5]
        self.bus = Bus()
        self.view = QQuickView()
        self.view.setFlags(Qt.Tool | Qt.FramelessWindowHint | Qt.WindowDoesNotAcceptFocus | Qt.WindowStaysOnBottomHint)
        self.view.engine().addImportPath(os.path.join(HERE, "stubs"))
        self.view.rootContext().setContextProperty("Bus", self.bus)
        self.view.setResizeMode(QQuickView.SizeRootObjectToView)
        self.view.setInitialProperties({"page": QUrl(nav["url"]), "card": QUrl(card["url"])})
        self.view.setSource(QUrl.fromLocalFile(os.path.join(HERE, "screen.qml")))
        self.view.resize(800, 480)
        self.view.show()
        if start:
            self.bus.start(**env)

    def wait(self, ms):
        loop = QEventLoop()
        QTimer.singleShot(ms, loop.quit)
        loop.exec()

    def until(self, cond, ms=8000):
        for _ in range(ms // 50):
            if cond():
                return True
            self.wait(50)
        return bool(cond())

    def labels(self):
        """Every text on the screen with its place."""
        found = []

        def walk(item):
            if not item.isVisible() or item.opacity() == 0:
                return
            if item.objectName() == "label" and item.property("text"):
                a = item.mapToScene(QPointF(item.width() / 2, item.height() / 2))
                found.append((item.property("text").replace("\u00a0", " "), a.x(), a.y()))
            for child in item.childItems():
                walk(child)
        walk(self.view.rootObject())
        return found

    def texts(self):
        return [t for t, x, y in self.labels()]

    def has(self, text):
        return any(re.search(text, t) for t in self.texts())

    def mouse(self, kind, x, y):
        buttons = Qt.NoButton if kind == QEvent.MouseButtonRelease else Qt.LeftButton
        button = Qt.NoButton if kind == QEvent.MouseMove else Qt.LeftButton
        p = QPointF(x, y)
        self.app.sendEvent(self.view, QMouseEvent(kind, p, p, button, buttons, Qt.NoModifier))

    def tap_at(self, x, y):
        self.mouse(QEvent.MouseButtonPress, x, y)
        self.wait(50)
        self.mouse(QEvent.MouseButtonRelease, x, y)
        self.wait(80)

    def tap(self, text, nth=0):
        hits = [(x, y) for t, x, y in self.labels() if re.search(text, t)]
        assert len(hits) > nth, "not on the screen: %s in %s" % (text, self.texts())
        self.tap_at(*hits[nth])

    def drag(self, x1, y1, x2, y2, steps=12):
        self.mouse(QEvent.MouseButtonPress, x1, y1)
        for i in range(1, steps + 1):
            self.mouse(QEvent.MouseMove, x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps)
            self.wait(15)
        self.mouse(QEvent.MouseButtonRelease, x2, y2)
        self.wait(80)

    def sent(self):
        m, self.bus.mqtt[:] = list(self.bus.mqtt), []
        return m

    def shot(self, path):
        self.wait(120)
        return self.view.grabWindow().save(path)

    def close(self):
        for t in self.translators:
            self.app.removeTranslator(t)
        self.view.setSource(QUrl())                  # unload the page while the stand-in values still exist
        self.wait(50)
        self.view.hide()
        self.bus.proc.closeWriteChannel()
        self.bus.proc.waitForFinished(2000)
