import QtQuick
import Victron.GuiPlugins

// The page's colors, all made from the GUI's own, so they follow light and dark mode and branding.
QtObject {
	readonly property color text: PluginPalette.color_font_primary
	readonly property color dim: PluginPalette.color_font_secondary
	readonly property color off: PluginPalette.color_font_disabled
	readonly property color page: PluginPalette.color_background_primary
	readonly property color card: PluginPalette.color_background_secondary
	readonly property color box: Qt.tint(card, Qt.alpha(text, 0.11))
	readonly property color track: Qt.tint(page, Qt.alpha(text, 0.17))
	readonly property color line: Qt.tint(page, Qt.alpha(text, 0.15))
	readonly property color brand: PluginPalette.color_brand
	readonly property color brandDark: Qt.tint(page, Qt.alpha(brand, 0.3))
	readonly property color brandText: Qt.tint(brand, Qt.alpha(text, 0.5))
	readonly property color hot: PluginPalette.color_warning
	readonly property color hotDark: Qt.tint(page, Qt.alpha(hot, 0.3))
	readonly property color critical: PluginPalette.color_critical
}
