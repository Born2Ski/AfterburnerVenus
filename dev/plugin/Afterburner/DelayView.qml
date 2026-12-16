import QtQuick
import QtQuick.Shapes
import Victron.GuiPlugins

// Delayed start (heater stopped) or delayed stop (heater on): one tap on a time, the heater counts down itself.
Item {
	id: root

	required property HeaterData data_
	readonly property HeaterData h: data_
	signal back()

	readonly property bool isStart: h.delayIsStart
	readonly property int remaining: h.info.left
	readonly property var minutes: [0, 15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480]
	readonly property int total: Math.max(remaining, minutes[h.delay.value] === undefined ? 0 : minutes[h.delay.value])

	width: 800
	height: 352

	Colors { id: c }

	Header {
		title: root.isStart ? "Delayed start" : "Delayed stop"
		onBack: root.back()
	}

	Shape {
		x: 34
		y: 58
		width: 210
		height: 210
		preferredRendererType: Shape.CurveRenderer

		ShapePath {
			strokeColor: c.track
			strokeWidth: 14
			fillColor: "transparent"
			PathAngleArc { centerX: 105; centerY: 105; radiusX: 92; radiusY: 92; startAngle: 0; sweepAngle: 360 }
		}
		ShapePath {
			strokeColor: root.remaining > 0 ? c.brand : "transparent"
			strokeWidth: 14
			fillColor: "transparent"
			capStyle: ShapePath.RoundCap
			PathAngleArc {
				centerX: 105; centerY: 105; radiusX: 92; radiusY: 92
				startAngle: -90
				sweepAngle: root.total > 0 ? 360 * root.remaining / root.total : 0
			}
		}
	}
	Column {
		x: 34
		y: root.remaining > 0 ? 134 : 148
		width: 210
		spacing: 4

		PluginLabel {
			width: parent.width
			horizontalAlignment: Text.AlignHCenter
			text: root.remaining > 0 ? root.h.duration(root.remaining) : "Not set"
			fontSize: root.remaining > 0 ? 28 : 24
		}
		PluginLabel {
			width: parent.width
			horizontalAlignment: Text.AlignHCenter
			visible: root.remaining > 0
			text: {
				const t = new Date()
				return (root.isStart ? "Starts " : "Stops ") + root.h.clock(t.getHours() * 60 + t.getMinutes() + root.remaining)
			}
			fontSize: 16
			color: c.dim
		}
	}
	Pill {
		x: 34 + (210 - width) / 2
		y: 284
		visible: root.remaining > 0
		text: "Cancel"
		look: "lit"
		onClicked: root.h.delay.write(0)
	}
	PluginLabel {
		x: 34
		y: 290
		width: 210
		horizontalAlignment: Text.AlignHCenter
		visible: root.remaining <= 0
		text: root.isStart ? "Start the heater in…" : "Stop the heater in…"
		fontSize: 16
		color: c.dim
	}

	Grid {
		x: 274
		y: 62
		columns: 4
		spacing: 10

		Repeater {
			model: 14

			Pill {
				required property int index

				width: 118
				height: 58
				text: root.h.duration(root.minutes[index + 1]).replace(/ h (\d+) min/, " h $1")
				look: root.remaining > 0 && root.h.delay.value === index + 1 ? "on" : ""
				onClicked: root.h.delay.write(index + 1)
			}
		}
	}
}
