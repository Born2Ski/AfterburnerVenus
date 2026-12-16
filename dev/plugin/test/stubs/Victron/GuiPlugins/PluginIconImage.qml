import QtQuick
import QtQuick.Controls.impl as CP

// As gui-v2's: an image in one of the GUI's colors.
Item {
	id: root
	enum Tint { Text, SecondaryText, Warning, Critical, Success, Brand, Disabled }
	property url source
	property int tint: PluginIconImage.Text
	implicitWidth: 24
	implicitHeight: 24
	CP.ColorImage {
		anchors.fill: parent
		source: root.source
		sourceSize.width: width
		sourceSize.height: height
		fillMode: Image.PreserveAspectFit
		color: !root.enabled || root.tint === PluginIconImage.Disabled ? PluginPalette.color_font_disabled
			: root.tint === PluginIconImage.SecondaryText ? PluginPalette.color_font_secondary
			: root.tint === PluginIconImage.Warning ? PluginPalette.color_warning
			: root.tint === PluginIconImage.Critical ? PluginPalette.color_critical
			: root.tint === PluginIconImage.Success ? PluginPalette.color_success
			: root.tint === PluginIconImage.Brand ? PluginPalette.color_brand : PluginPalette.color_font_primary
	}
}
