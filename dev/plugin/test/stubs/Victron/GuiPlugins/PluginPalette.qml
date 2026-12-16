pragma Singleton
import QtQuick

// The values of gui-v2's dark and light themes at 5 inch.
QtObject {
	readonly property bool dark: Bus.dark
	readonly property color color_background_primary: dark ? "#000000" : "#FFFFFF"
	readonly property color color_background_secondary: dark ? "#141414" : "#F0EFEB"
	readonly property color color_background_page: dark ? "#000000" : "#FFFFFF"
	readonly property color color_font_primary: dark ? "#FFFFFF" : "#272622"
	readonly property color color_font_secondary: dark ? "#949494" : "#6B6A66"
	readonly property color color_font_disabled: dark ? "#626262" : "#A9A8A4"
	readonly property color color_brand: "#387DC5"
	readonly property color color_info: "#387DC5"
	readonly property color color_success: "#72B84C"
	readonly property color color_warning: "#F0962E"
	readonly property color color_critical: "#F35C58"
	readonly property string font_family: ""
	readonly property string quantity_font_family: ""
	readonly property int font_size_small: 16
	readonly property int font_size_medium: 18
	readonly property int font_size_large: 22
	readonly property int orientation: Qt.LandscapeOrientation
}
