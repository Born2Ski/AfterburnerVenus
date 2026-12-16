import QtQuick

// A part of a ring around (0, 0), in degrees, clockwise from the right. It is made of small turned boxes, as Shapes
// does not show on every GX (see Icon.qml). Colors must be solid: the boxes overlap a little.
Item {
	id: root

	property real radius            // of the middle of the ring
	property real thick
	property real startAngle
	property real sweep
	property color color
	property var colorAt: null      // instead of color: a function from the place on the arc (0-1) to a color
	property bool round: true       // round ends

	readonly property int count: Math.ceil(sweep / 3)
	readonly property real step: count > 0 ? sweep / count : 0

	component End: Rectangle {
		property real at

		x: root.radius * Math.cos(at * Math.PI / 180) - width / 2
		y: root.radius * Math.sin(at * Math.PI / 180) - height / 2
		width: root.thick
		height: width
		radius: width / 2
		visible: root.round && root.sweep > 0 && root.sweep < 360
	}
	End { at: root.startAngle; color: root.colorAt ? root.colorAt(0) : root.color }
	End { at: root.startAngle + root.sweep; color: root.colorAt ? root.colorAt(1) : root.color }

	Repeater {
		model: root.count

		Rectangle {
			required property int index
			readonly property real at: root.startAngle + (index + 0.5) * root.step

			x: root.radius * Math.cos(at * Math.PI / 180) - width / 2
			y: root.radius * Math.sin(at * Math.PI / 180) - height / 2
			width: 2 * (root.radius + root.thick / 2) * Math.tan(root.step * Math.PI / 360) + 1
			height: root.thick
			rotation: at + 90
			antialiasing: true
			color: root.colorAt ? root.colorAt((index + 0.5) / root.count) : root.color
		}
	}
}
