import QtQuick

// A round button with an icon. It repeats while it is held down.
Rectangle {
	id: root

	property string icon
	signal stepped()

	width: 56
	height: width
	radius: width / 2
	color: area.pressed ? Qt.tint(c.brandDark, Qt.alpha(c.text, 0.18)) : c.brandDark
	opacity: enabled ? 1 : 0.35

	Colors { id: c }

	Icon {
		anchors.centerIn: parent
		name: root.icon
		size: Math.round(root.width * 0.46)
		color: c.brandText
	}

	Timer {
		id: repeater

		interval: 450
		repeat: true
		running: area.pressed && root.enabled
		onRunningChanged: if (running) interval = 450
		onTriggered: {
			interval = 120
			root.stepped()
		}
	}

	MouseArea {
		id: area

		anchors.fill: parent
		anchors.margins: -5
		preventStealing: true
		onPressed: root.stepped()
	}
}
