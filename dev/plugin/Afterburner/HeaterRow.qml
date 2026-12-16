import QtQuick
import Victron.GuiPlugins

// One row of the Afterburner flow: a virtual switch or a virtual indicator of Node-RED.
QtObject {
	id: row

	property string uid             // the device, "" until it is found
	property bool indicator         // a virtual indicator (read only), otherwise a virtual switch
	property bool dimming           // the switch's value is its Dimming (slider, list), otherwise its State

	readonly property string base: indicator ? "/GenericInput/0/" : "/SwitchableOutput/output_1/"
	readonly property bool valid: item.valid
	readonly property real live: item.valid ? Number(item.value) : NaN
	// What the page shows: a change is shown at once and for a moment after it is sent, as the flow first puts
	// the heater's old value back until the heater reports the new one.
	readonly property real value: pending === undefined ? live : pending
	readonly property bool shown: show.valid && Number(show.value) !== 0
	readonly property var labels: {
		let v = names.valid ? names.value : []
		if (typeof v === "string") {
			try { v = JSON.parse(v) } catch (e) { v = [] }
		}
		const list = []
		for (let i = 0; v && i < v.length; ++i) {
			list.push(String(v[i]))
		}
		return list
	}
	readonly property string text: labels[value] === undefined ? "" : labels[value]
	property var pending: undefined

	property PluginDataItem item: PluginDataItem {
		uid: row.uid === "" ? "" : row.uid + row.base + (row.indicator ? "Value" : row.dimming ? "Dimming" : "State")
	}
	property PluginDataItem show: PluginDataItem {
		uid: row.uid === "" ? "" : row.uid + row.base + (row.indicator ? "Settings/ShowUIInput" : "Settings/ShowUIControl")
	}
	property PluginDataItem names: PluginDataItem {
		uid: row.uid === "" ? "" : row.uid + row.base + "Settings/Labels"
	}

	property Timer sendTimer: Timer {
		onTriggered: {
			row.item.setValue(row.pending)
			row.settle.restart()
		}
	}
	property Timer settle: Timer {
		interval: 2000
		onTriggered: row.pending = undefined
	}

	function write(v) { item.setValue(v) }

	// A momentary switch (Save): pressed, and let go 0.4 s later. If it was left pressed (the GX restarted in
	// between), it is let go first, as a press needs a change from 0 to 1.
	function press() {
		if (live === 1) {
			item.setValue(0)
			pressLater.restart()
		} else {
			item.setValue(1)
			letGo.restart()
		}
	}
	property Timer pressLater: Timer {
		interval: 300
		onTriggered: {
			row.item.setValue(1)
			row.letGo.restart()
		}
	}
	property Timer letGo: Timer {
		interval: 400
		onTriggered: row.item.setValue(0)
	}

	// Shows v now, and sends it once nothing has changed for delay ms.
	function stage(v, delay) {
		settle.stop()
		pending = v
		sendTimer.interval = delay
		sendTimer.restart()
	}

	// On leaving a page: send what is still waiting.
	function flush() {
		if (sendTimer.running) {
			sendTimer.stop()
			item.setValue(pending)
			settle.restart()
		}
	}
}
