import QtQuick

// As gui-v2's guiplugins/PluginItemListView.qml: a list of the items declared inside it.
FocusScope {
	id: root
	default property list<PluginListItem> items
	width: parent ? parent.width : 0
	height: parent ? parent.height : 0
	Column { width: root.width; children: root.items }
}
