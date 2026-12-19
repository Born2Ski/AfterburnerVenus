import QtQuick
import Victron.GuiPlugins

// Settings > Integrations > UI plugins > Afterburner: the version of the plugin that the GUI is running.
PluginPage {
	id: root

	readonly property string version: "" // @version

	title: "Afterburner"

	Words { id: w }

	PluginItemListView {
		PluginListText {
			text: w.version_
			secondaryText: root.version
		}
	}
}
