import QtQuick
import QtQuick.Shapes
import Victron.GuiPlugins

// The heater's own frost protection. A change is sent about a second after the last touch, once.
Item {
	id: root

	required property HeaterData data_
	readonly property HeaterData h: data_
	signal back()

	readonly property bool on: h.frost.value === 1
	readonly property int mode: h.frostMode.value                   // 0 stop at target, 1 hold target, 2 hold the usual setpoint
	readonly property int startAt: h.number(h.frostOn.text)
	// Changing the start keeps the rise, so the target moves along (the flow does the same).
	readonly property int target: h.frostTarget.pending === undefined && h.frostOn.pending !== undefined
			? startAt + h.number(h.frostTarget.labels[h.frostTarget.live]) - h.number(h.frostOn.labels[h.frostOn.live])
			: h.number(h.frostTarget.text)
	readonly property int maxPower: h.number(h.frostMax.text)
	readonly property bool always: h.frostFrom.value === 0
	property HeaterRow picking: null                                // the allowed hour being picked
	property int pickMinutes

	function quarter(label) {
		const m = String(label).match(/(\d+):(\d+)/)
		return m ? Number(m[1]) * 60 + Number(m[2]) : 0
	}
	function pick(row) {
		pickMinutes = quarter(row.text)
		picking = row
	}
	Component.onDestruction: [h.frostOn, h.frostTarget, h.frostMax, h.frostSoak].forEach(function(r) { r.flush() })

	width: 800
	height: 352

	Colors { id: c }

	Header {
		title: "Frost protection"
		onBack: root.back()

		Pill {
			icon: "power"
			text: root.on ? "On" : "Off"
			look: root.on ? "on" : ""
			onClicked: root.h.frost.stage(root.on ? 0 : 1, 0)
		}
	}

	PluginLabel {
		anchors.centerIn: parent
		visible: root.h.info.frost !== 1
		text: "Reading the settings from the heater…"
		fontSize: 18
		color: c.dim
	}

	Item {
		anchors.fill: parent
		visible: root.h.info.frost === 1

		// Start and target on one bar, 0-25 °C
		Rectangle {
			x: 24
			y: 54
			width: 410
			height: 140
			radius: 14
			color: c.card

			PluginLabel {
				x: 14
				y: 11
				text: root.on ? "The heater starts itself when it gets too cold" : "Off: the heater does not start itself"
				fontSize: 15
				color: c.dim
			}

			Item {
				id: bar

				x: 32
				y: 92
				width: 346
				height: 12

				readonly property real startX: root.startAt / 25 * width
				readonly property real targetX: Math.min(25, root.target) / 25 * width

				Rectangle { anchors.fill: parent; radius: 6; color: c.box }
				Rectangle {
					visible: root.mode !== 2
					x: bar.startX
					width: Math.max(0, bar.targetX - bar.startX)
					height: 12
					gradient: Gradient {
						orientation: Gradient.Horizontal
						GradientStop { position: 0; color: c.brand }
						GradientStop { position: 1; color: c.hot }
					}
				}

				component Knob: Item {
					id: knob

					property string value
					property string title
					property color ring
					property real shift              // keeps the two texts apart when the knobs are close

					width: 36
					height: 36
					y: -12

					Colors { id: kc }
					Rectangle {
						anchors.fill: parent
						radius: 18
						color: "#ffffff"
						border.width: 4
						border.color: knob.ring
					}
					Column {
						x: knob.width / 2 - width / 2 + knob.shift
						y: -43
						PluginLabel { anchors.horizontalCenter: parent.horizontalCenter; text: knob.value; fontSize: 20 }
						PluginLabel { anchors.horizontalCenter: parent.horizontalCenter; text: knob.title; fontSize: 13; color: kc.dim }
					}
				}
				readonly property real crowd: root.mode === 2 ? 0 : Math.max(0, 62 - (targetX - startX)) / 2

				Knob { x: bar.startX - 18; value: root.startAt + " °C"; title: "start"; ring: c.brand; shift: -bar.crowd }
				Knob { x: bar.targetX - 18; visible: root.mode !== 2; value: root.target + " °C"; title: "target"; ring: c.hot; shift: bar.crowd }

				MouseArea {
					id: barArea

					property bool onTarget

					x: -32
					y: -52
					width: 410
					height: 96
					preventStealing: true

					function follow(mouseX) {
						const t = Math.round((mouseX - 32) / bar.width * 25)
						if (onTarget) {
							const v = Math.max(root.startAt + 1, Math.min(25, t))
							if (v !== root.target) {
								root.h.frostTarget.stage(v - 2, 900)
							}
						} else {
							const v = Math.max(1, Math.min(15, t))
							if (v !== root.startAt) {
								root.h.frostOn.stage(v - 1, 900)
							}
						}
					}
					// The nearest knob moves once the finger does.
					onPressed: function(mouse) {
						const x = mouse.x - 32
						onTarget = root.mode !== 2 && Math.abs(x - bar.targetX) < Math.abs(x - bar.startX)
					}
					onPositionChanged: function(mouse) { follow(mouse.x) }
					onClicked: function(mouse) { follow(mouse.x) }
				}
			}
		}

		// What the heater does after a frost start
		Row {
			x: 24
			y: 204
			spacing: 8

			component Way: Rectangle {
				id: way

				property string text
				property string path
				property bool chosen
				signal clicked()

				width: 131
				height: 138
				radius: 12
				color: wayArea.pressed ? wc.box : chosen ? wc.brandDark : wc.card

				Colors { id: wc }
				Shape {
					x: 11
					y: 12
					width: 110
					height: 44
					preferredRendererType: Shape.CurveRenderer

					ShapePath {
						strokeColor: way.chosen ? wc.brandText : wc.off
						strokeWidth: 3
						fillColor: "transparent"
						capStyle: ShapePath.RoundCap
						joinStyle: ShapePath.RoundJoin
						PathSvg { path: way.path }
					}
				}
				PluginLabel {
					x: 11
					width: parent.width - 16
					anchors.bottom: parent.bottom
					anchors.bottomMargin: 10
					wrapMode: Text.Wrap
					text: way.text
					fontSize: 14
					color: way.chosen ? wc.text : wc.dim
				}
				MouseArea {
					id: wayArea

					anchors.fill: parent
					onClicked: way.clicked()
				}
			}

			Way {
				chosen: root.mode === 0
				path: "M4 38L46 8h14v30h44"
				text: "Warm to " + (root.mode === 2 ? "the target" : root.target + " °C") + ", then stop"
				onClicked: root.h.frostMode.stage(0, 0)
			}
			Way {
				chosen: root.mode === 1
				path: "M4 38L46 10q7 10 14 0q7-10 14 0q7 10 14 0q7-10 14 0"
				text: "Hold " + (root.mode === 2 ? "the target" : root.target + " °C")
				onClicked: root.h.frostMode.stage(1, 0)
			}
			Way {
				chosen: root.mode === 2
				path: "M4 38L46 8h58"
				text: "Hold the usual " + (root.h.fixedPower ? "power" : root.h.setpointText() + " °C")
				onClicked: root.h.frostMode.stage(2, 0)
			}
		}

		Rectangle {
			x: 448
			y: 54
			width: 328
			height: 84
			radius: 14
			color: c.card

			PluginLabel { x: 14; y: 11; text: "Max power"; fontSize: 15; color: c.dim }
			PluginLabel { anchors.right: parent.right; anchors.rightMargin: 14; y: 11; text: root.maxPower + " %"; fontSize: 15 }
			Row {
				id: blocks

				x: 14
				y: 39
				spacing: 4

				Repeater {
					model: 10

					Rectangle {
						required property int index

						width: 26.4
						height: 34
						radius: 5
						color: root.maxPower >= (index + 1) * 10 - 5 ? c.brand : c.box
					}
				}
			}
			MouseArea {
				anchors.fill: blocks
				preventStealing: true

				function follow(x) {
					const i = Math.max(0, Math.min(9, Math.floor(x / width * 10)))
					if (Math.round(root.maxPower / 10) !== i + 1) {
						root.h.frostMax.stage(i, 900)
					}
				}
				onPressed: function(mouse) { follow(mouse.x) }
				onPositionChanged: function(mouse) { follow(mouse.x) }
			}
		}

		Rectangle {
			x: 448
			y: 148
			width: 328
			height: 72
			radius: 14
			color: c.card

			PluginLabel { x: 14; anchors.verticalCenter: parent.verticalCenter; text: "Soak time"; fontSize: 15; color: c.dim }
			RoundButton {
				x: 108
				y: 12
				width: 48
				icon: "minus"
				onStepped: root.h.frostSoak.stage(Math.max(0, Math.min(24, root.h.frostSoak.value - 1)), 900)
			}
			PluginLabel {
				x: 160
				width: 102
				anchors.verticalCenter: parent.verticalCenter
				horizontalAlignment: Text.AlignHCenter
				text: root.h.frostSoak.text
				fontSize: 18
			}
			RoundButton {
				x: 266
				y: 12
				width: 48
				icon: "plus"
				onStepped: root.h.frostSoak.stage(Math.min(24, root.h.frostSoak.value + 1), 900)
			}
		}

		Rectangle {
			x: 448
			y: 230
			width: 328
			height: 112
			radius: 14
			color: c.card

			PluginLabel { x: 14; y: 11; text: "Allowed hours"; fontSize: 15; color: c.dim }
			Row {
				x: 14
				y: 48
				spacing: 8

				Pill {
					width: root.always ? 146 : 94
					boxed: true
					text: "Always"
					look: root.always ? "lit" : ""
					onClicked: if (!root.always) root.h.frostFrom.stage(0, 0)
				}
				Pill {                                             // 22:00, until 12 h later (the flow's rule)
					width: 146
					visible: root.always
					boxed: true
					text: "Set hours"
					onClicked: root.h.frostFrom.stage(22 * 4 + 1, 0)
				}
				Pill {
					width: 95
					visible: !root.always
					boxed: true
					look: "lit"
					text: root.h.frostFrom.text
					onClicked: root.pick(root.h.frostFrom)
				}
				Pill {
					width: 95
					visible: !root.always
					boxed: true
					look: "lit"
					text: root.h.frostUntil.text
					onClicked: root.pick(root.h.frostUntil)
				}
			}
		}
	}

	Ask {
		visible: root.picking !== null
		title: root.picking === root.h.frostFrom ? "Allowed from" : "Allowed until"
		onNo: root.picking = null
		onYes: {
			if (root.pickMinutes % 15 === 0) {
				root.picking.stage(root.pickMinutes / 15 + (root.picking === root.h.frostFrom ? 1 : 0), 0)
			}
			root.picking = null
		}

		ClockPicker {
			minutes: root.pickMinutes
			onPicked: function(m) { root.pickMinutes = m }
		}
	}
}
