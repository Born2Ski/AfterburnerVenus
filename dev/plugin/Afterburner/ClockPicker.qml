import QtQuick
import Victron.GuiPlugins

// A time of day with arrows above and below the hours and the minutes.
Row {
	id: root

	property int minutes
	signal picked(int minutes)

	function step(by) {
		// Always on a quarter hour: the heater's times are set in quarters here (a time such as 07:10,
		// set on the heater itself, moves to the nearest quarter).
		const next = Math.abs(by) === 60 ? Math.round((minutes + by) / 15) * 15
			: by > 0 ? (Math.floor(minutes / 15) + 1) * 15 : (Math.ceil(minutes / 15) - 1) * 15
		picked((next + 1440) % 1440)
	}

	component Arrow: Item {
		id: arrow

		property string icon
		signal stepped()

		width: 74
		height: 48

		Colors { id: c }
		Icon {
			anchors.centerIn: parent
			name: arrow.icon
			size: 30
			color: arrowArea.pressed ? c.text : c.brandText
		}
		Timer {
			interval: 450
			repeat: true
			running: arrowArea.pressed
			onRunningChanged: if (running) interval = 450
			onTriggered: {
				interval = 120
				arrow.stepped()
			}
		}
		MouseArea {
			id: arrowArea

			anchors.fill: parent
			preventStealing: true
			onPressed: arrow.stepped()
		}
	}

	component Digits: PluginLabel {
		width: 74
		height: 50
		fontSize: 44
		horizontalAlignment: Text.AlignHCenter
		verticalAlignment: Text.AlignVCenter
	}

	Column {
		Arrow { icon: "up"; onStepped: root.step(60) }
		Digits { text: String(Math.floor(root.minutes / 60)).padStart(2, "0") }
		Arrow { icon: "down"; onStepped: root.step(-60) }
	}
	PluginLabel {
		anchors.verticalCenter: parent.verticalCenter
		text: ":"
		fontSize: 40
	}
	Column {
		Arrow { icon: "up"; onStepped: root.step(15) }
		Digits { text: String(root.minutes % 60).padStart(2, "0") }
		Arrow { icon: "down"; onStepped: root.step(-15) }
	}
}
