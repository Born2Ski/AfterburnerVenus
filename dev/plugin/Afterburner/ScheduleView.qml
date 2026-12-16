import QtQuick
import Victron.GuiPlugins

// The heater's timers that are in use, and its clock.
Item {
	id: root

	required property HeaterData data_
	readonly property HeaterData h: data_
	signal back()
	signal edit(int number, bool fresh)

	// [index, action, start, stop, days, temperature, days of the week] of the timers that are not off
	readonly property var used: {
		const list = []
		for (let i = 0; i < h.info.t.length; ++i) {
			if (h.info.t[i] && h.info.t[i][3] !== 0) {
				list.push([i].concat(h.info.t[i]))
			}
		}
		return list
	}
	readonly property int free: {
		for (let i = 0; i < h.info.t.length; ++i) {
			if (h.info.t[i] && h.info.t[i][3] === 0) {
				return i
			}
		}
		return -1
	}
	readonly property bool reading: h.info.t.length < 14 || h.info.t.indexOf(null) >= 0

	width: 800
	height: 352

	Colors { id: c }

	Header {
		title: "Schedule"
		onBack: root.back()

		PluginLabel {
			height: 48
			verticalAlignment: Text.AlignVCenter
			text: "Heater clock " + (root.h.info.clock !== "" ? root.h.info.clock : "--:--")
			fontSize: 16
			color: c.dim
		}
		Pill {
			readonly property bool synced: root.h.clockSync.value === 1

			icon: "sync"
			text: synced ? "Synced with GX" : "Sync with GX"
			look: synced ? "lit" : ""
			onClicked: root.h.clockSync.stage(synced ? 0 : 1, 0)
		}
	}

	ListView {
		x: 24
		y: 54
		width: 752
		height: 290
		clip: true
		spacing: 8
		model: root.used
		boundsBehavior: Flickable.StopAtBounds

		delegate: Rectangle {
			id: row

			required property var modelData
			readonly property int action: modelData[1]
			readonly property int start: modelData[2]
			readonly property int stop: modelData[3]
			readonly property bool point: action === 1 || action === 2          // stop only, start only
			readonly property int first: action === 1 ? stop : start

			width: 752
			height: 64
			radius: 12
			color: rowArea.pressed ? c.box : c.card

			Row {
				x: 18
				anchors.verticalCenter: parent.verticalCenter
				spacing: 6

				PluginLabel {
					anchors.baseline: times.baseline
					visible: row.point || row.action === 3
					text: row.action === 1 ? "Stop" : row.action === 2 ? "Start" : "Set"
					fontSize: 15
					color: c.dim
				}
				PluginLabel {
					id: times

					text: row.point ? root.h.clock(row.first) : root.h.clock(row.start) + "–" + root.h.clock(row.stop)
					fontSize: 22
				}
			}
			Rectangle {                                     // the day, with the hours the timer covers
				id: day

				x: 206
				width: row.modelData[5] !== 0 ? 226 : 280
				height: 10
				radius: 5
				anchors.verticalCenter: parent.verticalCenter
				color: c.track

				Rectangle {
					x: row.first / 1440 * day.width
					width: Math.max(5, row.point ? 5 : ((row.stop > row.start ? row.stop : 1440) - row.start) / 1440 * day.width)
					height: 10
					radius: 5
					color: c.hot
				}
				Rectangle {
					visible: !row.point && row.stop <= row.start
					width: row.stop / 1440 * day.width
					height: 10
					radius: 5
					color: c.hot
				}
			}
			PluginLabel {
				x: 444
				width: 50
				horizontalAlignment: Text.AlignHCenter
				anchors.verticalCenter: parent.verticalCenter
				visible: row.modelData[5] !== 0
				text: row.modelData[5] > 0 ? row.modelData[5] + " °C" : "Power"
				fontSize: 15
				color: c.dim
			}
			Row {
				x: 506
				anchors.verticalCenter: parent.verticalCenter
				spacing: 4
				visible: row.modelData[4] !== 1

				Repeater {
					model: ["M", "T", "W", "T", "F", "S", "S"]

					Rectangle {
						required property int index
						required property string modelData
						readonly property bool chosen: row.modelData[6].indexOf(index) >= 0

						width: 25
						height: 25
						radius: 12.5
						color: chosen ? c.brandDark : "transparent"

						PluginLabel {
							anchors.centerIn: parent
							text: parent.modelData
							fontSize: 13
							color: parent.chosen ? c.brandText : c.off
						}
					}
				}
			}
			PluginLabel {
				x: 506
				width: 199
				horizontalAlignment: Text.AlignHCenter
				anchors.verticalCenter: parent.verticalCenter
				visible: row.modelData[4] === 1
				text: "Once"
				fontSize: 16
				color: c.dim
			}
			Icon {
				x: 718
				anchors.verticalCenter: parent.verticalCenter
				name: "next"
				size: 22
				color: c.dim
			}
			MouseArea {
				id: rowArea

				anchors.fill: parent
				onClicked: root.edit(row.modelData[0], false)
			}
		}

		footer: Item {
			width: 752
			height: 72

			Rectangle {
				y: 8
				width: parent.width
				height: 64
				radius: 12
				visible: !root.reading && root.free >= 0
				color: addArea.pressed ? c.card : "transparent"
				border.width: 2
				border.color: c.track

				Row {
					anchors.centerIn: parent
					spacing: 10

					Icon { name: "plus"; size: 24; color: c.brandText }
					PluginLabel {
						anchors.verticalCenter: parent.verticalCenter
						text: "Add timer"
						fontSize: 17
						color: c.brandText
					}
				}
				MouseArea {
					id: addArea

					anchors.fill: parent
					onClicked: root.edit(root.free, true)
				}
			}
			PluginLabel {
				anchors.centerIn: parent
				visible: root.reading
				text: "Reading the timers from the heater…"
				fontSize: 16
				color: c.dim
			}
		}
	}
}
