import QtQuick
import QtQuick.Layouts
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore

PlasmoidItem {
    id: root
    width: 310; height: 330
    Layout.minimumWidth: 150; Layout.minimumHeight: 150
    Plasmoid.backgroundHints: PlasmaCore.Types.NoBackground
    preferredRepresentation: fullRepresentation
    DataReader { id: reader }
    readonly property var projectData: reader.snapshot
    readonly property string view: Plasmoid.configuration.view
    readonly property var project: {
        if (!projectData) return null;
        for (var i = 0; i < projectData.projects.length; i++) if (projectData.projects[i].id === Plasmoid.configuration.projectId) return projectData.projects[i];
        return null;
    }
    readonly property color accent: Plasmoid.configuration.workspaceColors && projectData ? projectData.colors.accent : Plasmoid.configuration.accentColor
    readonly property color background: Plasmoid.configuration.workspaceColors && projectData ? projectData.colors.background : Plasmoid.configuration.backgroundColor
    function brightness(channel) { return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4); }
    readonly property color ink: Plasmoid.configuration.workspaceColors && projectData && projectData.colors.text ? projectData.colors.text : (0.2126 * brightness(background.r) + 0.7152 * brightness(background.g) + 0.0722 * brightness(background.b)) > 0.179 ? "#000000" : "#ffffff"
    readonly property color muted: Plasmoid.configuration.workspaceColors && projectData && projectData.colors.muted ? projectData.colors.muted : ink
    readonly property real progress: view === "project" ? (project && project.progress !== null ? project.progress : -1) : (projectData && projectData.overall !== null ? projectData.overall : -1)
    property date now: new Date()
    Timer { interval: 1000; running: root.view === "clock"; repeat: true; onTriggered: root.now = new Date() }

    fullRepresentation: Rectangle {
        id: card
        radius: 2
        color: Qt.rgba(root.background.r, root.background.g, root.background.b, Plasmoid.configuration.backgroundOpacity / 100)
        border.width: 1; border.color: Qt.rgba(root.ink.r, root.ink.g, root.ink.b, 0.12)
        implicitWidth: 310; implicitHeight: 330
        ColumnLayout {
            anchors.fill: parent; anchors.margins: Math.min(24, Math.max(12, card.width * 0.06)); spacing: 12
            Text {
                text: "dashP / " + ({overall:"OVERALL PROGRESS", project:"PROJECT PROGRESS", projects:"PROJECTS", next:"NEXT STEPS", clock:"LOCAL TIME"}[root.view] || "PROJECTS")
                textFormat: Text.PlainText; color: root.muted; font.pixelSize: 10; font.letterSpacing: 1.1
                Layout.fillWidth: true; wrapMode: Text.Wrap
            }
            Item {
                id: contentArea
                Layout.fillWidth: true; Layout.fillHeight: true
                Text { visible: !root.projectData && root.view !== "clock"; anchors.centerIn: parent; width: parent.width; text: reader.error || "Loading saved project progress…"; textFormat: Text.PlainText; wrapMode: Text.Wrap; color: root.muted; font.pixelSize: 12 }
                Column {
                    visible: root.view === "clock"; anchors.centerIn: parent; width: parent.width; spacing: 10
                    Text { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: Qt.formatTime(root.now, "HH:mm:ss"); textFormat: Text.PlainText; color: root.ink; font.pixelSize: Math.max(18, Math.min(70, parent.width / 5, card.height / 4)); font.weight: Font.DemiBold }
                    Text { visible: card.height > 210; width: parent.width; horizontalAlignment: Text.AlignHCenter; text: Qt.formatDate(root.now, "ddd, MMM d"); textFormat: Text.PlainText; color: root.muted; font.pixelSize: 12 }
                }
                Column {
                    visible: !!root.projectData && (root.view === "overall" || root.view === "project"); anchors.centerIn: parent; width: parent.width; spacing: Math.min(16, contentArea.height / 15)
                    Text { visible: root.view === "project"; width: parent.width; text: root.project ? root.project.name : "Choose a project in widget settings"; textFormat: Text.PlainText; wrapMode: Text.Wrap; color: root.ink; horizontalAlignment: Text.AlignHCenter; font.pixelSize: 13; maximumLineCount: Math.max(1, Math.floor(card.height / 100)); elide: Text.ElideRight }
                    Text { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: root.progress < 0 ? "—" : Math.round(root.progress) + "%"; textFormat: Text.PlainText; color: root.ink; font.pixelSize: Math.max(24, Math.min(74, card.width / 4, card.height / 4)); font.weight: Font.DemiBold }
                    Rectangle { width: parent.width; height: 5; radius: 3; color: Qt.rgba(root.ink.r, root.ink.g, root.ink.b, 0.13); Rectangle { height: parent.height; radius: 3; width: parent.width * Math.max(0, root.progress) / 100; color: root.accent } }
                    Text { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: root.view === "project" && root.project ? (root.project.missing ? "Folder missing" : root.project.status) : root.progress < 0 ? "No tasks yet" : "Your recorded progress"; textFormat: Text.PlainText; color: root.muted; font.pixelSize: 11 }
                    Text { visible: root.view === "project" && root.project !== null && card.height > 280; width: parent.width; text: root.project ? root.project.nextStep || "No next step" : ""; textFormat: Text.PlainText; color: root.muted; wrapMode: Text.Wrap; font.pixelSize: 12; maximumLineCount: Math.max(1, Math.floor(card.height / 100) - 1); elide: Text.ElideRight }
                }
                ListView {
                    id: list
                    anchors.fill: parent; clip: true; spacing: 14
                    visible: !!root.projectData && (root.view === "projects" || root.view === "next")
                    model: root.projectData ? (root.view === "next" ? root.projectData.projects.filter(function(p) { return p.status === "Active" && !p.missing && p.nextStep; }) : root.projectData.projects) : []
                    boundsBehavior: Flickable.StopAtBounds
                    delegate: Column {
                        required property var modelData
                        width: list.width; spacing: 6
                        Text { width: parent.width; text: modelData.name; textFormat: Text.PlainText; wrapMode: Text.Wrap; color: root.ink; font.pixelSize: 13; font.weight: Font.DemiBold }
                        Text { width: parent.width; text: root.view === "next" ? modelData.nextStep : (modelData.missing ? "Missing" : modelData.status) + " · " + (modelData.progress === null ? "No tasks yet" : Math.round(modelData.progress) + "%"); textFormat: Text.PlainText; wrapMode: Text.Wrap; color: root.muted; font.pixelSize: 11 }
                        Rectangle { visible: root.view === "projects"; width: parent.width; height: 4; radius: 2; color: Qt.rgba(root.ink.r, root.ink.g, root.ink.b, 0.13); Rectangle { width: parent.width * (modelData.progress || 0) / 100; height: parent.height; radius: 2; color: root.accent } }
                        Text { visible: root.view === "projects" && card.height > 300; width: parent.width; text: modelData.nextStep || ""; textFormat: Text.PlainText; wrapMode: Text.Wrap; color: root.muted; font.pixelSize: 11 }
                    }
                    Text { visible: list.count === 0; anchors.centerIn: parent; width: parent.width; text: root.view === "next" ? "No next steps in Active projects." : "No projects yet."; textFormat: Text.PlainText; wrapMode: Text.Wrap; color: root.muted; font.pixelSize: 12 }
                }
            }
            Text {
                Layout.fillWidth: true; visible: card.height > 230
                text: reader.error || "Saved locally · stays after dashP closes"
                textFormat: Text.PlainText; color: root.muted; wrapMode: Text.Wrap; font.pixelSize: 10
            }
        }
    }
}
