import QtQuick
import Victron.GuiPlugins

// The Afterburner flow's values. The flow runs in Node-RED and gives every value as a virtual device
// (com.victronenergy.switch) whose serial number is its Node-RED node ID, which the package fixes per row.
QtObject {
	id: root

	// The rows in the order of ROW_IDS in flows/build_flows.py: node 100 is the first. (Checked by build_plugin.py.)
	readonly property var rowIds: ["heater", "target", "power", "mode", "room", "status", "body", "supply", "fuelrate", "pump"] // @rows

	property Words w: Words {}
	property var uids: ({})

	property PluginDeviceModel devices: PluginDeviceModel {
		serviceTypes: ["switch"]
		requiredPaths: ["Serial"]
	}
	property Instantiator finder: Instantiator {
		model: root.devices
		delegate: QtObject {
			id: device

			required property string serviceUid
			property PluginDataItem serial: PluginDataItem { uid: device.serviceUid + "/Serial" }
			readonly property string role: {
				const m = String(serial.value).match(/^ab1node([0-9a-f]{9})$/)
				const name = m ? root.rowIds[parseInt(m[1], 16) - 100] : undefined
				return name === undefined ? "" : name
			}
			onRoleChanged: Qt.callLater(root.refresh)
		}
		onObjectAdded: Qt.callLater(root.refresh)
		onObjectRemoved: Qt.callLater(root.refresh)
	}
	function refresh() {
		const found = {}
		for (let i = 0; i < finder.count; ++i) {
			const d = finder.objectAt(i)
			if (d && d.role !== "") {
				found[d.role] = d.serviceUid
			}
		}
		uids = found
	}
	function uid(role) { return uids[role] === undefined ? "" : uids[role] }

	property HeaterRow heater: HeaterRow { uid: root.uid("heater") }
	property HeaterRow target: HeaterRow { uid: root.uid("target"); dimming: true }
	property HeaterRow power: HeaterRow { uid: root.uid("power"); dimming: true }
	property HeaterRow status: HeaterRow { uid: root.uid("status"); indicator: true }
	property HeaterRow room: HeaterRow { uid: root.uid("room"); indicator: true }
	property HeaterRow body: HeaterRow { uid: root.uid("body"); indicator: true }
	property HeaterRow fan: HeaterRow { uid: root.uid("fan"); indicator: true }
	property HeaterRow glow: HeaterRow { uid: root.uid("glowp"); indicator: true }
	property HeaterRow altitude: HeaterRow { uid: root.uid("altitude"); indicator: true }
	property HeaterRow clockSync: HeaterRow { uid: root.uid("clocksync") }
	property HeaterRow frost: HeaterRow { uid: root.uid("frost") }
	property HeaterRow frostOn: HeaterRow { uid: root.uid("froston"); dimming: true }
	property HeaterRow frostMode: HeaterRow { uid: root.uid("frostmode"); dimming: true }
	property HeaterRow frostTarget: HeaterRow { uid: root.uid("frosttarget"); dimming: true }
	property HeaterRow frostMax: HeaterRow { uid: root.uid("frostmax"); dimming: true }
	property HeaterRow frostSoak: HeaterRow { uid: root.uid("frostsoak"); dimming: true }
	property HeaterRow frostFrom: HeaterRow { uid: root.uid("frostfrom"); dimming: true }
	property HeaterRow frostUntil: HeaterRow { uid: root.uid("frostuntil"); dimming: true }
	property HeaterRow timer: HeaterRow { uid: root.uid("tmrsel"); dimming: true }
	property HeaterRow timerAction: HeaterRow { uid: root.uid("tmraction"); dimming: true }
	property HeaterRow timerStart: HeaterRow { uid: root.uid("tmrstart"); dimming: true }
	property HeaterRow timerStop: HeaterRow { uid: root.uid("tmrstop"); dimming: true }
	property HeaterRow timerDays: HeaterRow { uid: root.uid("tmrdays"); dimming: true }
	property HeaterRow timerTemp: HeaterRow { uid: root.uid("tmrtemp"); dimming: true }
	property HeaterRow timerSave: HeaterRow { uid: root.uid("tmrsave") }
	property HeaterRow timerStatus: HeaterRow { uid: root.uid("tmrstatus"); indicator: true }
	property HeaterRow delayStart: HeaterRow { uid: root.uid("delaystart"); dimming: true }
	property HeaterRow delayStop: HeaterRow { uid: root.uid("delaystop"); dimming: true }

	// The exact values of the Options cards (info() in flows/src/options.js), as JSON.
	property PluginDataItem infoItem: PluginDataItem {
		uid: root.uid("options") === "" ? "" : root.uid("options") + "/SwitchableOutput/output_1/Name"
	}
	readonly property var info: {
		const none = { sel: -1, st: 3, d: null, t: [], next: "", clock: "", left: 0, kind: "", frost: 0 }
		if (!infoItem.valid || String(infoItem.value).charAt(0) !== "{") {
			return none
		}
		try { return JSON.parse(infoItem.value) } catch (e) { return none }
	}
	// The flow in Node-RED: found at all, and new enough for this page.
	readonly property bool found: status.uid !== "" && heater.uid !== ""
	readonly property bool tooOld: online && !(infoItem.valid && String(infoItem.value).charAt(0) === "{")

	// status: 0-12 as the heater's RunState, 13 = offline, 14 and up = an error
	readonly property int state: status.valid ? status.value : 13
	readonly property bool online: found && state !== 13
	readonly property bool error: state > 13
	readonly property bool on: heater.value === 1
	readonly property bool fixedPower: power.shown && !target.shown
	readonly property HeaterRow setpoint: fixedPower ? power : target

	property PluginDataItem minItem: PluginDataItem { uid: root.target.uid === "" ? "" : root.target.uid + "/SwitchableOutput/output_1/Settings/DimmingMin" }
	property PluginDataItem maxItem: PluginDataItem { uid: root.target.uid === "" ? "" : root.target.uid + "/SwitchableOutput/output_1/Settings/DimmingMax" }
	property PluginDataItem stepItem: PluginDataItem { uid: root.target.uid === "" ? "" : root.target.uid + "/SwitchableOutput/output_1/Settings/StepSize" }
	readonly property real from: fixedPower ? 0 : minItem.valid ? Number(minItem.value) : 8
	readonly property real to: fixedPower ? 100 : maxItem.valid ? Number(maxItem.value) : 25
	readonly property real step: fixedPower ? 5 : stepItem.valid && Number(stepItem.value) > 0 ? Number(stepItem.value) : 0.5

	function setSetpoint(v) {
		setpoint.stage(Math.max(from, Math.min(to, Math.round(v / step) * step)), 300)
	}
	function stepSetpoint(direction) {
		if (!isNaN(setpoint.value)) {
			setSetpoint(setpoint.value + direction * step)
		}
	}
	function setpointText() {
		return isNaN(setpoint.value) ? "--" : fixedPower ? String(Math.round(setpoint.value)) : setpoint.value.toFixed(1)
	}
	function toggle() { heater.stage(on ? 0 : 1, 0) }

	// The delay that runs, or the one that can be set now.
	readonly property bool delayIsStart: info.kind !== "" ? info.kind === "Awake" : state === 0 || (error && !on)
	readonly property HeaterRow delay: delayIsStart ? delayStart : delayStop

	function duration(min, brief) {
		return min < 60 ? w.minutes_.arg(min) : min % 60 === 0 ? w.hours_.arg(min / 60)
			: (brief ? w.hoursMinutesShort_ : w.hoursMinutes_).arg(Math.floor(min / 60)).arg(min % 60)
	}
	function clock(min) {
		const m = ((min % 1440) + 1440) % 1440
		return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0")
	}
	function number(label) { return parseInt(label, 10) }

	// The steps of a start and of a stop, by RunState.
	readonly property var startSteps: [[w.stepGlow_, 9], [w.stepIgnite_, 2, 3], [w.stepFlame_, 4], [w.stepRunning_, 5]]
	readonly property var stopSteps: [[w.stepStopping_, 6, 11], [w.stepShutDown_, 7], [w.stepCool_, 8, 12]]
	function stepOf(list) {
		for (let i = 0; i < list.length; ++i) {
			if (list[i].indexOf(state) > 0) {
				return i
			}
		}
		return -1
	}
	readonly property bool starting: stepOf(startSteps) >= 0
	readonly property bool stopping: stepOf(stopSteps) >= 0
	readonly property bool busy: (starting && state !== 5) || stopping
	readonly property string note: error ? w.clearError_
		: info.left > 0 ? (delayIsStart ? w.startsIn_ : w.stopsIn_).arg(duration(info.left))
		: state === 0 && info.next !== "" ? w.nextStart_.arg(info.next) : ""
}
