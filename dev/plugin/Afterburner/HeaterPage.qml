import QtQuick
import Victron.GuiPlugins

// The Heater tab in the navigation bar. It is drawn for 800 x 352 (a 5-inch GX touchscreen without the status
// bar and the navigation bar) and scaled to the size it gets.
PluginPage {
	id: root

	property string view: "home"
	property int timerNumber
	property bool timerFresh

	title: "Heater"
	focusPolicy: Qt.NoFocus                     // no key navigation yet

	HeaterData { id: heater }

	readonly property bool ready: heater.online && !heater.tooOld
	onReadyChanged: if (!ready) view = "home"

	Colors { id: c }

	Item {
		id: canvas

		width: 800
		height: 352
		scale: Math.min(root.width / width, root.height / height)
		anchors.centerIn: parent

		Loader {
			anchors.fill: parent
			active: root.ready
			sourceComponent: root.view === "delay" ? delayView : root.view === "schedule" ? scheduleView
				: root.view === "timer" ? timerView : root.view === "frost" ? frostView : homeView
		}

		Column {
			anchors.centerIn: parent
			spacing: 8
			visible: !root.ready

			Icon {
				anchors.horizontalCenter: parent.horizontalCenter
				name: "offline"
				size: 64
				color: c.dim
			}
			PluginLabel {
				anchors.horizontalCenter: parent.horizontalCenter
				text: !heater.found ? "Afterburner flow not found" : heater.tooOld ? "Afterburner flow too old" : "Heater offline"
				fontSize: 26
			}
			PluginLabel {
				anchors.horizontalCenter: parent.horizontalCenter
				text: !heater.found ? "Check that Node-RED is on and the Afterburner flow is installed"
					: heater.tooOld ? "This page needs the flow that came with it" : "Check its power and its Wi-Fi connection"
				fontSize: 17
				color: c.dim
			}
		}
	}

	Component { id: homeView; HomeView { data_: heater; onOpen: function(view) { root.view = view } } }
	Component { id: delayView; DelayView { data_: heater; onBack: root.view = "home" } }
	Component {
		id: scheduleView

		ScheduleView {
			data_: heater
			onBack: root.view = "home"
			onEdit: function(number, fresh) {
				root.timerNumber = number
				root.timerFresh = fresh
				root.view = "timer"
			}
		}
	}
	Component { id: timerView; TimerView { data_: heater; number: root.timerNumber; fresh: root.timerFresh; onBack: root.view = "schedule" } }
	Component { id: frostView; FrostView { data_: heater; onBack: root.view = "home" } }
}
