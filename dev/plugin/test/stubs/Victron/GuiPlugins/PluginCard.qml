import QtQuick

// As gui-v2's ControlCard at 5 inch: icon and title, status, then the content in a column.
FocusScope {
	id: root
	property string title
	property string status
	property url iconSource
	readonly property real contentMargin: 16
	default property alias content: column.data
	implicitWidth: 368
	implicitHeight: 408
	Rectangle { anchors.fill: parent; radius: 8; color: PluginPalette.color_background_secondary }
	Image { x: 16; y: 16; width: 24; height: 24; sourceSize.width: 24; sourceSize.height: 24; source: root.iconSource }
	PluginLabel { x: 46; y: 18; text: root.title; fontSize: 16 }
	PluginLabel { id: statusLabel; x: 16; y: 46; text: root.status; fontSize: 22 }
	Column { id: column; y: 46 + 28 + 28; width: parent.width }
}
