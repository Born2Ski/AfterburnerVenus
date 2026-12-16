import QtQuick
import QtQuick.Controls
import QtQuick.Shapes      // gui-v2 uses it itself, so it is loaded before any plugin page
import Victron.GuiPlugins

// The New UI around the plugin: status bar, swipe between pages, navigation bar (gui-v2 at 800 x 480).
Rectangle {
	id: root
	property url page
	property url card
	property bool showCard: false
	readonly property Item plugin: pageLoader.item
	readonly property int pageIndex: swipe.currentIndex
	color: PluginPalette.color_background_page
	Shape { visible: false }

	PluginLabel { width: parent.width; height: 56; horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter; text: "15:26"; fontSize: 22 }
	SwipeView {
		id: swipe
		y: 56
		width: parent.width
		height: parent.height - 128
		currentIndex: 1
		visible: !root.showCard
		clip: true
		Item {}
		Loader { id: pageLoader; source: root.page; asynchronous: true }
		Item {}
	}
	Row {
		y: parent.height - 72
		visible: !root.showCard
		Repeater {
			model: ["Brief", "Overview", "Heater", "Notifications", "Settings"]
			PluginLabel { required property string modelData; width: root.width / 5; height: 72; horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter; text: modelData; fontSize: 14
				color: modelData === "Heater" ? PluginPalette.color_brand : PluginPalette.color_font_secondary }
		}
	}
	Loader { x: 24; y: 56; width: 368; height: 408; visible: root.showCard; source: root.card; asynchronous: true }
}
