import QtQuick
import Victron.GuiPlugins

// A line icon (icon_<name>.svg) in one of the page's colors: ink is the name of a color in Colors.qml, or "white".
// Images, as the GUI's own icons: the touchscreen of a Raspberry Pi 3 does not show QtQuick.Shapes with the curve
// renderer (seen on a 3B+, v1.7~1), so this plugin draws nothing with Shapes.
Item {
	id: root

	property string name
	property real size: 24
	property string ink: "text"

	readonly property url file: name === "" ? "" : Qt.resolvedUrl("icon_" + name + ".svg")

	implicitWidth: size
	implicitHeight: size

	Item {                                              // drawn at twice the size: sharp when the page is scaled up
		width: 2 * root.width
		height: 2 * root.height
		scale: 0.5
		transformOrigin: Item.TopLeft

		PluginIconImage {
			anchors.fill: parent
			visible: root.ink !== "white"
			source: root.file
			tint: root.ink === "dim" ? PluginIconImage.SecondaryText : root.ink === "off" ? PluginIconImage.Disabled
				: root.ink === "hot" ? PluginIconImage.Warning : root.ink === "brandText" ? PluginIconImage.Brand
				: PluginIconImage.Text
		}
		PluginIconImage {                               // brandText: the brand color with half the text color over it
			anchors.fill: parent
			visible: root.ink === "brandText"
			opacity: 0.5
			source: root.file
		}
		Image {
			anchors.fill: parent
			visible: root.ink === "white"
			source: root.file
			sourceSize.width: width
			sourceSize.height: height
		}
	}
}
