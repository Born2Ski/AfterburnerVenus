import QtQuick
import Victron.GuiPlugins

// A question over the page, with two buttons. What is declared inside it stands between them and the title.
Rectangle {
	id: root

	property string title
	property string noText: w.cancel_
	property string yesText: w.ok_
	default property alias content: middle.data
	signal yes()
	signal no()

	anchors.fill: parent
	color: Qt.alpha("#000000", 0.66)

	Colors { id: c }
	Words { id: w }

	MouseArea { anchors.fill: parent }          // nothing behind the question can be touched

	Rectangle {
		anchors.centerIn: parent
		width: 360
		height: column.height + 40
		radius: 16
		color: c.card
		border.width: 1
		border.color: c.line

		Column {
			id: column

			x: 22
			y: 20
			width: parent.width - 44
			spacing: 14

			PluginLabel {
				width: parent.width
				horizontalAlignment: Text.AlignHCenter
				wrapMode: Text.Wrap
				text: root.title
				fontSize: 19
			}
			Column {
				id: middle

				anchors.horizontalCenter: parent.horizontalCenter
				visible: children.length > 0
			}
			Row {
				spacing: 10

				Pill { width: 153; boxed: true; text: root.noText; onClicked: root.no() }
				Pill { width: 153; look: "on"; text: root.yesText; onClicked: root.yes() }
			}
		}
	}
}
