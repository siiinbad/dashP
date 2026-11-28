import QtQuick
import QtQuick.Controls as Controls
import QtQuick.Layouts
import QtQuick.Dialogs
import org.kde.kirigami as Kirigami

Kirigami.FormLayout {
    id: page
    property string cfg_view
    property string cfg_projectId
    property bool cfg_workspaceColors
    property color cfg_accentColor
    property color cfg_backgroundColor
    property int cfg_backgroundOpacity
    DataReader { id: reader }
    readonly property var views: ["overall", "project", "projects", "next", "clock"]
    Controls.ComboBox {
        Kirigami.FormData.label: "Show:"
        model: ["Overall progress", "One project", "Project list", "Next steps", "Clock"]
        currentIndex: Math.max(0, page.views.indexOf(page.cfg_view))
        onActivated: page.cfg_view = page.views[currentIndex]
    }
    Controls.ComboBox {
        Kirigami.FormData.label: "Project:"
        visible: page.cfg_view === "project"
        model: reader.snapshot ? reader.snapshot.projects : []
        textRole: "name"; valueRole: "id"
        currentIndex: {
            for (var i = 0; i < count; i++) if (model[i].id === page.cfg_projectId) return i;
            return -1;
        }
        onActivated: page.cfg_projectId = currentValue
        implicitWidth: 250
    }
    Controls.CheckBox { text: "Use dashP workspace colors"; checked: page.cfg_workspaceColors; onToggled: page.cfg_workspaceColors = checked }
    Controls.Button {
        Kirigami.FormData.label: "Accent:"; text: page.cfg_accentColor.toString(); enabled: !page.cfg_workspaceColors
        onClicked: accent.open()
        ColorDialog { id: accent; title: "Tile accent"; selectedColor: page.cfg_accentColor; onAccepted: page.cfg_accentColor = selectedColor }
    }
    Controls.Button {
        Kirigami.FormData.label: "Background:"; text: page.cfg_backgroundColor.toString(); enabled: !page.cfg_workspaceColors
        onClicked: background.open()
        ColorDialog { id: background; title: "Tile background"; selectedColor: page.cfg_backgroundColor; onAccepted: page.cfg_backgroundColor = selectedColor }
    }
    Controls.Slider { Kirigami.FormData.label: "Background opacity:"; from: 0; to: 100; stepSize: 1; value: page.cfg_backgroundOpacity; onMoved: page.cfg_backgroundOpacity = Math.round(value) }
    Controls.Label { Layout.maximumWidth: 360; text: "Right-click your desktop → Enter Edit Mode to move and resize this widget. Plasma saves its position and restores it at login."; textFormat: Text.PlainText; wrapMode: Text.Wrap }
}
