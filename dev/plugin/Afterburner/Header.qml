import QtQuick
import Victron.GuiPlugins

// The top line of a page inside the tab: back button, title, and what is declared inside it on the right.
Item {
	id: root

	property string title
	default property alias actions: actionRow.data
	signal back()

	width: parent ? parent.width : 0
	height: 54

	Colors { id: c }

	Rectangle {
		id: backButton

		x: 10
		width: 52
		height: 48
		radius: 12
		color: backArea.pressed ? c.brandDark : "transparent"

		Icon {
			anchors.centerIn: parent
			name: "back"
			size: 28
			color: c.brandText
		}
		MouseArea {
			id: backArea

			anchors.fill: parent
			anchors.rightMargin: -titleLabel.implicitWidth - 12
			onClicked: root.back()
		}
	}
	PluginLabel {
		id: titleLabel

		x: 72
		height: 48
		text: root.title
		fontSize: 20
		verticalAlignment: Text.AlignVCenter
	}
	Row {
		id: actionRow

		anchors {
			right: parent.right
			rightMargin: 24
		}
		height: 48
		spacing: 12
	}
}
