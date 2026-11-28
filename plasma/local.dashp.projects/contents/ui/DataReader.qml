import QtQuick
import org.kde.plasma.plasma5support as Plasma5Support
Item {
    id: reader
    property var snapshot: null
    property string error: ""
    property bool busy: false
    // Fixed read-only command; never execute strings from project data or settings.
    readonly property string command: 'head -c 16777216 -- "${XDG_CONFIG_HOME:-$HOME/.config}/dashP/plasma-data.json"'
    function refresh() { if (!busy) { busy = true; source.connectSource(command); } }
    Plasma5Support.DataSource {
        id: source
        engine: "executable"
        connectedSources: []
        onNewData: function(sourceName, data) {
            disconnectSource(sourceName); reader.busy = false;
            if (data["exit code"] !== 0) { reader.error = "Open dashP once to save your project progress."; return; }
            try {
                var value = JSON.parse(data.stdout);
                if (value.version !== 1 || !Array.isArray(value.projects) || value.projects.length > 100000 || !value.colors) throw new Error("Unsupported data");
                if (!/^#[0-9a-f]{6}$/i.test(value.colors.accent) || !/^#[0-9a-f]{6}$/i.test(value.colors.background)) throw new Error("Invalid colors");
                if (value.overall !== null && (typeof value.overall !== "number" || value.overall < 0 || value.overall > 100)) throw new Error("Invalid progress");
                for (var i = 0; i < value.projects.length; i++) {
                    var p = value.projects[i];
                    if (typeof p.id !== "string" || typeof p.name !== "string" || typeof p.status !== "string" || (p.nextStep !== null && typeof p.nextStep !== "string") || (p.progress !== null && (typeof p.progress !== "number" || p.progress < 0 || p.progress > 100))) throw new Error("Invalid project");
                }
                reader.snapshot = value; reader.error = "";
            } catch (e) { reader.error = "Saved progress could not be read. Open dashP to refresh it."; }
        }
    }
    Timer { interval: 5000; running: true; repeat: true; triggeredOnStart: true; onTriggered: reader.refresh() }
}
