import QtQuick
import Victron.GuiPlugins

// A button with a text and an optional icon. look: "" = plain, "lit" = chosen, "on" = strong.
Rectangle {
	id: root

	property string text
	property string icon
	property string look
	property bool boxed             // on a card: a lighter background
	property int fontSize: 16
	signal clicked()

	readonly property color ink: !enabled ? c.off : look === "on" ? "#ffffff" : look === "lit" ? c.brandText : c.text

	implicitWidth: content.implicitWidth + (boxed ? 26 : 32)
	implicitHeight: 48
	radius: 12
	color: {
		const base = look === "on" && enabled ? c.brand : look === "lit" ? c.brandDark : boxed ? c.box : c.card
		return area.pressed ? Qt.tint(base, Qt.alpha(c.text, 0.18)) : base
	}

	Colors { id: c }

	Row {
		id: content

		anchors.centerIn: parent
		spacing: 8

		Icon {
			anchors.verticalCenter: parent.verticalCenter
			visible: root.icon !== ""
			name: root.icon
			size: 22
			ink: !root.enabled ? "off" : root.look === "on" ? "white" : root.look === "lit" ? "brandText" : "text"
		}
		PluginLabel {
			anchors.verticalCenter: parent.verticalCenter
			text: root.text
			fontSize: root.fontSize
			color: root.ink
		}
	}

	MouseArea {
		id: area

		anchors.fill: parent
		onClicked: root.clicked()
	}
}
