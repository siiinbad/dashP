import { useState } from "react";
import { MonitorUp } from "lucide-react";
import { useApp } from "../app/context";
import { useTileState } from "../tiles/state";
export function PlasmaWidgetControls() {
  const { run } = useApp();
  const { state } = useTileState();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  if (window.dashp.platform !== "linux") return null;
  return (
    <section className="form-stack">
      <h3>On your desktop wallpaper</h3>
      <p className="muted">
        A native Plasma widget that stays after dashP quits and returns at
        login.
      </p>
      <button
        className="primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void run(async () => {
            const result = await window.dashp.addPlasmaWidget();
            setMessage(result.message);
          }).finally(() => setBusy(false));
        }}
      >
        <MonitorUp size={16} />
        {busy ? "Adding…" : "Add to desktop"}
      </button>
      {message && (
        <p className="banner" role="status">
          {message}
        </p>
      )}
      {state?.notices.map((notice) => (
        <p className="banner warning" key={notice}>
          {notice}
        </p>
      ))}
      <p className="muted">
        Right-click to choose a project, view, and colors. Use desktop Edit Mode
        to move or resize it.
      </p>
      <small>
        Add manually: desktop → Add Widgets → “dashP Projects”. Run dashP to
        refresh saved progress.
      </small>
    </section>
  );
}
