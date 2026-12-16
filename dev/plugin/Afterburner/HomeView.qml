import QtQuick
import QtQuick.Shapes
import Victron.GuiPlugins

// The tab's first page: the dial, start and stop, what the heater does, its readings, and the three tiles.
Item {
	id: root

	required property HeaterData data_
	readonly property HeaterData h: data_
	signal open(string view)

	width: 800
	height: 352

	Colors { id: c }

	Dial {
		x: 20
		from: root.h.from
		to: root.h.to
		value: root.h.setpoint.value
		marker: !root.h.fixedPower && root.h.room.shown ? root.h.room.value : NaN
		caption: root.h.fixedPower ? "Heat power" : "Target"
		valueText: root.h.setpointText()
		unit: root.h.fixedPower ? "%" : "°C"
		detail: root.h.room.shown && !isNaN(root.h.room.value) ? "Cabin " + root.h.room.value.toFixed(1) + " °C" : ""
		onMoved: function(v) { root.h.setSetpoint(v) }
	}
	RoundButton {
		x: 122
		y: 268
		icon: "minus"
		onStepped: root.h.stepSetpoint(-1)
	}
	RoundButton {
		x: 202
		y: 268
		icon: "plus"
		onStepped: root.h.stepSetpoint(1)
	}

	Rectangle {
		id: startButton

		x: 388
		y: readings.visible ? 14 : 48
		width: 116
		height: 116
		radius: 58
		scale: startArea.pressed ? 0.96 : 1
		color: root.h.on ? c.hotDark : c.brandDark

		readonly property color ink: root.h.on ? c.hot : c.brandText

		Shape {
			id: ring

			anchors.fill: parent
			preferredRendererType: Shape.CurveRenderer

			ShapePath {
				strokeColor: startButton.ink
				strokeWidth: 4
				fillColor: "transparent"
				capStyle: ShapePath.RoundCap

				PathAngleArc {
					centerX: 58
					centerY: 58
					radiusX: 55
					radiusY: 55
					startAngle: -90
					sweepAngle: root.h.busy ? 90 : 360
				}
			}
			RotationAnimation on rotation {
				running: root.h.busy && root.visible
				loops: Animation.Infinite
				from: 0
				to: 360
				duration: 1600
			}
		}
		Column {
			anchors.centerIn: parent
			spacing: 2

			Icon {
				anchors.horizontalCenter: parent.horizontalCenter
				name: root.h.on ? "flame" : "power"
				size: 38
				color: startButton.ink
			}
			PluginLabel {
				anchors.horizontalCenter: parent.horizontalCenter
				text: root.h.on ? "Stop" : "Start"
				fontSize: 17
				color: startButton.ink
			}
		}
		MouseArea {
			id: startArea

			anchors.fill: parent
			onClicked: root.h.toggle()
		}
	}

	Column {
		anchors.verticalCenter: startButton.verticalCenter
		x: 524
		width: 252
		spacing: 6

		PluginLabel {
			width: parent.width
			text: root.h.status.text
			fontSize: 26
			color: root.h.error ? c.critical : c.text
			wrapMode: Text.Wrap
		}
		PluginLabel {
			width: parent.width
			visible: text !== ""
			text: root.h.note
			fontSize: 16
			color: c.dim
			wrapMode: Text.Wrap
		}
		Row {
			id: steps

			readonly property var list: root.h.starting ? root.h.startSteps : root.h.stopping ? root.h.stopSteps : []
			readonly property int at: root.h.stepOf(list)
			readonly property color fill: root.h.stopping ? c.brand : c.hot

			topPadding: 4
			spacing: 5
			visible: list.length > 0

			Repeater {
				model: steps.list.length

				Column {
					id: step

					required property int index
					readonly property bool now: index === steps.at && root.h.state !== 5
					readonly property bool done: index < steps.at || root.h.state === 5

					width: (252 - 5 * (steps.list.length - 1)) / steps.list.length
					spacing: 4

					Rectangle {
						width: parent.width
						height: 5
						radius: 2.5
						color: step.now || step.done ? steps.fill : c.track

						SequentialAnimation on opacity {
							running: step.now && root.visible
							alwaysRunToEnd: true
							loops: Animation.Infinite
							NumberAnimation { to: 0.35; duration: 700 }
							NumberAnimation { to: 1; duration: 700 }
						}
					}
					PluginLabel {
						text: steps.list[step.index] === undefined ? "" : steps.list[step.index][0]
						fontSize: 13
						color: step.now ? c.text : step.done ? c.dim : c.off
					}
				}
			}
		}
	}

	Item {
		id: readings

		readonly property var list: [
			[root.h.body, "Heater body", "°C"], [root.h.fan, "Fan", "rpm"],
			[root.h.glow, "Glow plug", "W"], [root.h.altitude, "Altitude", "m"]
		].filter(function(r) { return r[0].shown && r[0].valid })

		x: 388
		y: 144
		width: 388
		height: 62
		visible: list.length > 0

		Rectangle { width: parent.width; height: 1; color: c.line }
		Rectangle { y: parent.height; width: parent.width; height: 1; color: c.line }
		Row {
			y: 9

			Repeater {
				model: readings.list

				Column {
					id: reading

					required property var modelData

					width: 388 / Math.max(1, readings.list.length)

					Row {
						spacing: 4

						PluginLabel {
							id: readingValue

							text: isNaN(reading.modelData[0].value) ? "--" : String(Math.round(reading.modelData[0].value))
							fontSize: 20
						}
						PluginLabel {
							y: readingValue.height - height - 2
							text: reading.modelData[2]
							fontSize: 14
							color: c.dim
						}
					}
					PluginLabel {
						text: reading.modelData[1]
						fontSize: 14
						color: c.dim
					}
				}
			}
		}
	}

	component Tile: Rectangle {
		id: tile

		property string icon
		property string title
		property string detail
		property bool lit
		signal clicked()

		width: 122
		height: 118
		radius: 14
		color: tileArea.pressed ? Qt.tint(tc.card, Qt.alpha(tc.text, 0.18)) : lit ? tc.brandDark : tc.card

		Colors { id: tc }

		Icon {
			x: 12
			y: 12
			name: tile.icon
			size: 32
			color: tile.lit ? tc.brandText : tc.dim
		}
		Column {
			x: 12
			anchors.bottom: parent.bottom
			anchors.bottomMargin: 11
			width: parent.width - 18

			PluginLabel {
				width: parent.width
				text: tile.title
				fontSize: 16
				elide: Text.ElideRight
			}
			PluginLabel {
				width: parent.width
				text: tile.detail
				fontSize: 15
				color: tile.lit ? tc.brandText : tc.dim
				elide: Text.ElideRight
			}
		}
		MouseArea {
			id: tileArea

			anchors.fill: parent
			onClicked: tile.clicked()
		}
	}

	Row {
		x: 388
		y: 222
		spacing: 11

		Tile {
			icon: "timer"
			title: root.h.delayIsStart ? "Delayed start" : "Delayed stop"
			detail: root.h.info.left > 0 ? root.h.duration(root.h.info.left) : "Off"
			lit: root.h.info.left > 0
			onClicked: root.open("delay")
		}
		Tile {
			icon: "calendar"
			title: "Schedule"
			detail: root.h.info.next !== "" ? root.h.info.next : "No starts"
			lit: root.h.info.next !== ""
			onClicked: root.open("schedule")
		}
		Tile {
			icon: "snow"
			title: "Frost"
			detail: root.h.frost.value === 1 ? "Below " + root.h.number(root.h.frostOn.text) + " °C" : "Off"
			lit: root.h.frost.value === 1
			onClicked: root.open("frost")
		}
	}
}
