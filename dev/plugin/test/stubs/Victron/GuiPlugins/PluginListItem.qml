import QtQuick

// As gui-v2's guiplugins/PluginListItem.qml.
FocusScope {
	property bool preferredVisible: true
	width: parent ? parent.width : 0
	height: 56
	visible: preferredVisible
}
