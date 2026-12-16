import QtQuick
import Victron.GuiPlugins

// The heater in the Switches pane, at hand from every page: state, setpoint, start and stop.
PluginCard {
	id: root

	title: "Afterburner"
	iconSource: Qt.resolvedUrl("flame.svg")
	status: !heater.found ? w.notFound_ : heater.status.text

	HeaterData { id: heater }
	Colors { id: c }
	Words { id: w }

	PluginLabel {
		x: root.contentMargin
		width: root.width - 2 * root.contentMargin
		height: 44
		text: heater.online ? heater.note : ""
		fontSize: 15
		color: c.dim
		wrapMode: Text.Wrap
	}
	Item {
		width: root.width
		height: 112
		visible: heater.online

		PluginLabel {
			width: parent.width
			horizontalAlignment: Text.AlignHCenter
			text: heater.fixedPower ? w.heatPower_ : w.target_
			fontSize: 15
			color: c.dim
		}
		RoundButton {
			x: root.contentMargin
			y: 36
			icon: "minus"
			onStepped: heater.stepSetpoint(-1)
		}
		PluginLabel {
			y: 36
			width: parent.width
			height: 56
			horizontalAlignment: Text.AlignHCenter
			verticalAlignment: Text.AlignVCenter
			text: heater.setpointText() + (heater.fixedPower ? " %" : " °C")
			fontSize: 42
		}
		RoundButton {
			x: root.width - root.contentMargin - width
			y: 36
			icon: "plus"
			onStepped: heater.stepSetpoint(1)
		}
	}
	Rectangle {
		x: root.contentMargin
		width: root.width - 2 * root.contentMargin
		height: 56
		radius: 12
		visible: heater.online
		color: heater.on ? c.hotDark : c.brand
		opacity: area.pressed ? 0.75 : 1

		Row {
			anchors.centerIn: parent
			spacing: 8

			Icon { name: heater.on ? "flame" : "power"; size: 24; ink: heater.on ? "hot" : "white" }
			PluginLabel {
				anchors.verticalCenter: parent.verticalCenter
				text: heater.on ? w.stop_ : w.start_
				fontSize: 18
				color: heater.on ? c.hot : "#ffffff"
			}
		}
		MouseArea {
			id: area

			anchors.fill: parent
			onClicked: heater.toggle()
		}
	}
}
