import QtQuick
import Victron.GuiPlugins

// One of the heater's 14 timers. The page edits a copy: nothing is sent before Save.
// Save goes through the flow's own timer controls, and checks each step in the flow's exact values
// (HeaterData.info), so a slow GX cannot mix up two timers. The flow reads the timer from the heater when it is
// chosen, and that answer puts back the heater's values: so the values are written again until the flow has them.
Item {
	id: root

	required property HeaterData data_
	readonly property HeaterData h: data_
	required property int number            // 0 = timer 1
	required property bool fresh            // an unused timer: start with a useful proposal
	signal back()

	property int action: 0                  // 0 start and stop, 1 stop only, 2 start only, 3 set temperature
	property int start: 0
	property int stop: 0
	property int days: 0                    // the index in the flow's list: off, once, every day, Mon-Fri, Sat-Sun, other
	property int temp: 0                    // 0 = the usual setpoint, below 0 = a fixed power set on the heater
	property var was: null                  // as the heater has it
	readonly property bool changed: was !== null && (action !== was[0] || start !== was[1] || stop !== was[2]
			|| days !== was[3] || temp !== was[4])

	property string phase                   // while saving: "select", "fill", "save", "check"
	property string problem
	property bool asking

	function load() {
		const t = h.info.t[number]
		if (was !== null || !t) {
			return
		}
		was = t
		action = t[0]; start = t[1]; stop = t[2]; days = t[3]; temp = t[4]
		if (fresh) {
			days = 2
			if (start === stop) {
				start = 420
				stop = 480
			}
		}
	}
	Component.onCompleted: load()
	Connections {
		target: root.h
		function onInfoChanged() { root.load() }
	}

	function leave() {
		if (changed && phase === "") {
			asking = true
		} else {
			back()
		}
	}

	// --- saving ------------------------------------------------------------------------------------
	// The index of a value in the flow's lists, or -1 for a value only the heater's own menu can set.
	function quarter(min) { return min % 15 === 0 ? min / 15 : -1 }
	function tempIndex(t) { return t === 0 ? 0 : t >= 8 && t <= 25 ? t - 7 : -1 }

	// The controls show the flow's draft d (so a value written now is seen as a change).
	function settled(d) {
		const pairs = [[h.timerAction, d[0]], [h.timerStart, quarter(d[1])], [h.timerStop, quarter(d[2])],
			[h.timerDays, d[3]], [h.timerTemp, tempIndex(d[4])]]
		return pairs.every(function(p) { return p[1] < 0 || p[0].live === p[1] })
	}
	function same(d) { return d[0] === action && d[1] === start && d[2] === stop && d[3] === days && d[4] === temp }
	function save() {
		problem = ""
		asking = false
		phase = "select"
		saver.polls = 0
		saver.written = -99
		saver.restart()
		if (h.info.sel !== number) {
			h.timer.write(number)
		}
	}
	Timer {
		id: saver

		property int polls
		property int written: -99

		interval: 120
		repeat: true
		onTriggered: {
			const info = root.h.info
			const d = info.d
			if (++polls > 85) {                             // about 10 s
				stop()
				root.phase = ""
				root.problem = "Not saved: no answer from the heater"
				return
			}
			if (root.phase === "select" && info.sel === root.number && d !== null && root.settled(d)) {
				root.phase = "fill"
			}
			if (root.phase === "fill" && polls - written >= 5 && info.sel === root.number && d !== null && !root.same(d)) {
				written = polls
				if (d[0] !== root.action) { root.h.timerAction.write(root.action) }
				if (d[1] !== root.start) { root.h.timerStart.write(root.quarter(root.start)) }
				if (d[2] !== root.stop) { root.h.timerStop.write(root.quarter(root.stop)) }
				if (d[3] !== root.days) { root.h.timerDays.write(root.days) }
				if (d[4] !== root.temp) { root.h.timerTemp.write(root.tempIndex(root.temp)) }
			} else if (root.phase === "fill" && info.sel === root.number && d !== null && root.same(d)) {
				root.phase = "save"
				root.h.timerSave.press()
			} else if (root.phase === "save" && info.st !== 1) {
				root.phase = "check"                          // the flow took it and reads the timer back
			} else if (root.phase === "check" && info.st !== 3 && info.t[root.number]) {
				stop()
				root.phase = ""
				if (info.st > 3) {
					root.problem = "Overlaps timer " + (info.st - 3) + ", so the heater switched it off"
					root.was = info.t[root.number]
				} else {
					root.back()
				}
			}
		}
	}

	width: 800
	height: 352

	Colors { id: c }

	Header {
		title: "Timer " + (root.number + 1)
		onBack: root.leave()

		PluginLabel {
			height: 48
			verticalAlignment: Text.AlignVCenter
			text: root.problem
			fontSize: 15
			color: c.critical
		}
		Pill {
			text: root.phase !== "" ? "Saving…" : "Save"
			look: "on"
			enabled: root.changed && root.phase === ""
			onClicked: root.save()
		}
	}

	PluginLabel {
		anchors.centerIn: parent
		visible: root.was === null
		text: "Reading the timer from the heater…"
		fontSize: 18
		color: c.dim
	}

	Item {
		anchors.fill: parent
		visible: root.was !== null
		enabled: root.phase === ""

		Row {
			x: 24
			y: 54
			spacing: 8

			Repeater {
				model: [[0, "Start and stop", "both"], [2, "Start only", "start"], [1, "Stop only", "stop"], [3, "Set temperature", "temperature"]]

				Pill {
					required property var modelData

					width: 182
					text: modelData[1]
					icon: modelData[2]
					look: root.action === modelData[0] ? "lit" : ""
					onClicked: root.action = modelData[0]
				}
			}
		}

		component TimeBox: Rectangle {
			id: timeBox

			property string title
			property int minutes
			signal picked(int minutes)

			height: 232
			radius: 14
			color: bc.card

			Colors { id: bc }
			PluginLabel {
				y: 12
				width: parent.width
				horizontalAlignment: Text.AlignHCenter
				text: timeBox.title
				fontSize: 15
				color: bc.dim
			}
			ClockPicker {
				anchors.centerIn: parent
				anchors.verticalCenterOffset: 10
				minutes: timeBox.minutes
				onPicked: function(m) { timeBox.picked(m) }
			}
		}

		Row {
			x: 24
			y: 112
			spacing: 10

			TimeBox {
				width: root.action === 2 ? 372 : 181
				visible: root.action !== 1
				title: "Start"
				minutes: root.start
				onPicked: function(m) { root.start = m }
			}
			TimeBox {
				width: root.action === 1 ? 372 : 181
				visible: root.action !== 2
				title: "Stop"
				minutes: root.stop
				onPicked: function(m) { root.stop = m }
			}
		}

		Rectangle {
			x: 410
			y: 112
			width: 366
			height: 150
			radius: 14
			color: c.card

			PluginLabel {
				x: 14
				y: 11
				text: "Days"
				fontSize: 15
				color: c.dim
			}
			Flow {
				x: 14
				y: 38
				width: 342
				spacing: 8

				Repeater {
					model: root.days === 5 || (root.was !== null && root.was[3] === 5)
							? [[1, "Once"], [2, "Every day"], [3, "Mon–Fri"], [4, "Sat–Sun"], [5, "As set"], [0, "Off"]]
							: [[1, "Once"], [2, "Every day"], [3, "Mon–Fri"], [4, "Sat–Sun"], [0, "Off"]]

					Pill {
						required property var modelData

						height: 46
						boxed: true
						text: modelData[1]
						look: root.days === modelData[0] ? "on" : ""
						onClicked: root.days = modelData[0]
					}
				}
			}
		}

		Rectangle {
			x: 410
			y: 272
			width: 366
			height: 72
			radius: 14
			color: c.card

			PluginLabel {
				x: 14
				anchors.verticalCenter: parent.verticalCenter
				text: "Temperature"
				fontSize: 15
				color: c.dim
			}
			RoundButton {
				x: 138
				y: 12
				width: 48
				icon: "minus"
				enabled: root.temp !== 0
				onStepped: root.temp = root.temp > 8 && root.temp <= 25 ? root.temp - 1 : 0
			}
			PluginLabel {
				x: 190
				width: 110
				anchors.verticalCenter: parent.verticalCenter
				horizontalAlignment: Text.AlignHCenter
				text: root.temp === 0 ? "Usual" : root.temp > 0 ? root.temp + " °C" : "Power"
				fontSize: 20
			}
			RoundButton {
				x: 304
				y: 12
				width: 48
				icon: "plus"
				enabled: root.temp < 25
				onStepped: root.temp = root.temp <= 0 ? 18 : Math.min(25, root.temp + 1)
			}
		}
	}

	Ask {
		visible: root.asking
		title: "Save the changes to timer " + (root.number + 1) + "?"
		noText: "Discard"
		yesText: "Save"
		onNo: root.back()
		onYes: root.save()
	}
}
