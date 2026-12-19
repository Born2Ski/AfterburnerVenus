import QtQuick

// As gui-v2's guiplugins/PluginListText.qml: a label, and read-only text on the right.
PluginListItem {
	id: root
	property string text
	property string secondaryText
	PluginLabel { x: 24; anchors.verticalCenter: parent.verticalCenter; text: root.text; fontSize: 20 }
	PluginLabel { x: root.width - width - 24; anchors.verticalCenter: parent.verticalCenter; text: root.secondaryText; fontSize: 20 }
}
