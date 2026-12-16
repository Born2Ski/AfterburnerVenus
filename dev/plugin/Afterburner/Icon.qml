import QtQuick
import QtQuick.Shapes
import Victron.GuiPlugins

// A line icon on a 24 x 24 grid, drawn in any color and size.
Item {
	id: root

	property string name
	property real size: 24
	property color color: PluginPalette.color_font_primary

	function shape(n) {
		switch (n) {
		case "flame": return "M12 3c.6 3.4 5.5 5.6 5.5 11a5.5 5.5 0 0 1-11 0c0-2 .9-3.5 2-4.7.3 1.5 1 2.2 1.8 2.5C10 8.6 10.5 5.5 12 3z"
		case "power": return "M12 3.5v8M7 6.8a7.5 7.5 0 1 0 10 0"
		case "snow": return "M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.800 4.5L12 6.700l2.2-2.2M9.800 19.5L12 17.300l2.2 2.200M4.2 11l3-.8l-.8-3M19.8 13l-3 .8l.8 3M19.8 11l-3-.8l.8-3M4.2 13l3 .8l-.8 3"
		case "timer": return "M4.5 13.5a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0-15 0M12 9.5v4l2.5 1.7M9.5 3h5"
		case "calendar": return "M6.5 5.5h11a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18V8a2.5 2.5 0 0 1 2.5-2.500zM4 10h16M8.500 3v4M15.500 3v4M8 14h2.500M13.500 14H16M8 17.300h2.500"
		case "sync": return "M19.500 9A8 8 0 0 0 5 8M4.500 15A8 8 0 0 0 19 16M5 3.800V8h4.200M19 20.200V16h-4.200"
		case "minus": return "M5.500 12h13"
		case "plus": return "M5.500 12h13M12 5.500v13"
		case "back": return "M14.500 5.500L8 12l6.500 6.500"
		case "next": return "M9.500 5.500L16 12l-6.500 6.500"
		case "up": return "M6 14.500l6-6l6 6"
		case "down": return "M6 9.500l6 6l6-6"
		case "both": return "M4 12h16M4 8v8M20 8v8"
		case "start": return "M8 5.500v13l10-6.500z"
		case "stop": return "M7.500 6.500h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"
		case "temperature": return "M14.500 14V5.500a2.500 2.500 0 0 0-5 0V14a4.200 4.200 0 1 0 5 0z"
		case "offline": return "M4 4l16 16M6.500 13a7.800 7.800 0 0 1 4.300-2.200M3.500 9.500a12 12 0 0 1 4-2.600M12 6a12 12 0 0 1 8.500 3.500M14.600 11.200a7.800 7.800 0 0 1 2.900 1.800M11.400 18a.6.6 0 1 0 1.200 0a.6.6 0 1 0-1.200 0"
		}
		return ""
	}

	implicitWidth: size
	implicitHeight: size

	Shape {
		width: 24
		height: 24
		scale: root.size / 24
		transformOrigin: Item.TopLeft
		preferredRendererType: Shape.CurveRenderer

		ShapePath {
			strokeColor: root.color
			strokeWidth: 1.8
			fillColor: "transparent"
			capStyle: ShapePath.RoundCap
			joinStyle: ShapePath.RoundJoin

			PathSvg { path: root.shape(root.name) }
		}
	}
}
