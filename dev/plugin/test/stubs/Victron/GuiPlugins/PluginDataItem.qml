import QtQuick

QtObject {
	id: root
	property string serviceType
	property string path
	property int deviceInstance: -1
	property string uid
	readonly property var value: Bus.revision >= 0 ? Bus.get(uid) : undefined
	readonly property bool valid: value !== undefined && value !== null
	readonly property real min: NaN
	readonly property real max: NaN
	function setValue(value) { Bus.write(uid, value) }
}
