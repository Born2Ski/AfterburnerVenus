import QtQuick
import QtQuick.Shapes
import Victron.GuiPlugins

// The setpoint on a ring: drag the ring to change it. marker is the cabin temperature (NaN = not shown).
Item {
	id: root

	property real from: 8
	property real to: 25
	property real value: 20
	property real marker: NaN
	property string caption
	property string valueText
	property string unit
	property string detail
	signal moved(real value)

	readonly property real fraction: position(value)
	readonly property real ring: 140                // radius of the middle of the ring
	readonly property real thick: 20

	function position(v) { return isNaN(v) || to <= from ? 0 : Math.max(0, Math.min(1, (v - from) / (to - from))) }
	function angle(f) { return (135 + 270 * f) * Math.PI / 180 }

	implicitWidth: 340
	implicitHeight: 348

	Colors { id: c }

	Shape {
		x: 170
		y: 172
		preferredRendererType: Shape.CurveRenderer

		ShapePath {
			strokeColor: c.track
			strokeWidth: root.thick
			fillColor: "transparent"
			capStyle: ShapePath.RoundCap

			PathAngleArc { radiusX: root.ring; radiusY: root.ring; startAngle: 135; sweepAngle: 270 }
		}
		// The filled part. The gradient runs against the clock from the bottom, the ring with the clock.
		ShapePath {
			strokeColor: "transparent"
			strokeWidth: 0
			fillGradient: ConicalGradient {
				centerX: 0
				centerY: 0
				angle: -90

				GradientStop { position: 0.125; color: c.critical }
				GradientStop { position: 0.425; color: c.hot }
				GradientStop { position: 0.875; color: c.brand }
			}

			PathAngleArc {
				radiusX: root.ring + root.thick / 2
				radiusY: radiusX
				startAngle: 135
				sweepAngle: 270 * root.fraction
			}
			PathAngleArc {
				moveToStart: false
				radiusX: root.ring - root.thick / 2
				radiusY: radiusX
				startAngle: 135 + 270 * root.fraction
				sweepAngle: -270 * root.fraction
			}
		}
	}
	Rectangle {                                         // the round start of the filled part
		x: 170 + root.ring * Math.cos(root.angle(0)) - width / 2
		y: 172 + root.ring * Math.sin(root.angle(0)) - height / 2
		width: root.thick
		height: width
		radius: width / 2
		color: c.brand
		visible: root.fraction > 0
	}
	Rectangle {                                         // the cabin temperature, inside the ring
		readonly property real a: root.angle(root.position(root.marker))

		visible: !isNaN(root.marker)
		x: 170 + 119 * Math.cos(a) - width / 2
		y: 172 + 119 * Math.sin(a) - height / 2
		width: 11
		height: 11
		radius: 5.5
		color: c.text
	}
	Rectangle {
		x: 170 + root.ring * Math.cos(root.angle(root.fraction)) - width / 2
		y: 172 + root.ring * Math.sin(root.angle(root.fraction)) - height / 2
		width: 38
		height: 38
		radius: 19
		color: "#ffffff"
		border.width: 5
		border.color: root.fraction < 0.35 ? c.brand : root.fraction < 0.85 ? c.hot : c.critical
	}

	Column {
		y: 92
		width: parent.width

		PluginLabel {
			width: parent.width
			horizontalAlignment: Text.AlignHCenter
			text: root.caption
			fontSize: 16
			color: c.dim
		}
		Row {
			anchors.horizontalCenter: parent.horizontalCenter
			spacing: 3

			PluginLabel {
				id: number

				text: root.valueText
				fontSize: 66
			}
			PluginLabel {
				y: 10
				text: root.unit
				fontSize: 28
				color: c.dim
			}
		}
		PluginLabel {
			width: parent.width
			horizontalAlignment: Text.AlignHCenter
			text: root.detail
			fontSize: 17
		}
	}

	MouseArea {
		anchors.fill: parent
		preventStealing: true

		function follow(mouse) {
			let a = Math.atan2(mouse.y - 172, mouse.x - 170) * 180 / Math.PI
			if (a < 90) {
				a += 360
			}
			root.moved(root.from + Math.max(0, Math.min(1, (a - 135) / 270)) * (root.to - root.from))
		}

		onPressed: function(mouse) {
			const r = Math.hypot(mouse.x - 170, mouse.y - 172)
			const a = Math.atan2(mouse.y - 172, mouse.x - 170) * 180 / Math.PI
			// Only the ring itself, not the open part at the bottom: elsewhere a swipe changes the page.
			if (r < 108 || r > 176 || (a > 50 && a < 130)) {
				mouse.accepted = false
				return
			}
			follow(mouse)
		}
		onPositionChanged: function(mouse) { follow(mouse) }
	}
}
