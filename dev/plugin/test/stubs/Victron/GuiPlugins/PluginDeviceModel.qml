import QtQuick

// One element for each device that has all requiredPaths, sorted by name as in gui-v2.
ListModel {
	id: root
	property list<string> serviceTypes
	property list<string> requiredPaths
	readonly property list<string> availableServiceTypes: ["switch"]
	function serviceUidAt(i) { return get(i).serviceUid }
	function fill() {
		clear()
		const d = JSON.parse(Bus.devices)
		for (let i = 0; i < d.length; ++i) {
			append({ serviceUid: d[i][0], serviceType: "switch", deviceInstance: 100 + i, name: d[i][1], productId: 0 })
		}
	}
	property Connections __c: Connections {
		target: Bus
		function onDevicesChanged() { root.fill() }
	}
	Component.onCompleted: fill()
}
