import { useCallback, useEffect, useState } from "react";
import { LayoutDashboard, Pin, Power, X, Settings2 } from "lucide-react";
import type {
  DesktopCapabilities,
  ServerState,
  Snapshot,
  DesktopSize,
} from "../../shared/types";
import { AppContext } from "../app/context";
import { WidgetContent, widgetInfo } from "../dashboard/widgets";
import { useAppearance } from "../app/appearance";
import { DesktopWidgetSettings } from "./WidgetSettings";
import { Logo } from "../components/Logo";

export function DesktopWidget({ id }: { id: string }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [servers, setServers] = useState<ServerState[]>([]);
  const [capabilities, setCapabilities] = useState<DesktopCapabilities | null>(
    null,
  );
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setError("");
      return true;
    } catch (error) {
      setError(
        (error as Error).message.replace(
          /^Error invoking remote method '[^']+': Error: /,
          "",
        ),
      );
      return false;
    }
  }, []);
  useEffect(() => {
    document.documentElement.classList.add("desktop-mode");
    const refresh = () => {
      void run(async () => setData(await window.dashp.snapshot()));
    };
    refresh();
    void run(async () => {
      setServers(await window.dashp.servers());
      setCapabilities(await window.dashp.desktopCapabilities());
    });
    const off = window.dashp.onChanged(refresh);
    const offServers = window.dashp.onServers(setServers);
    return () => {
      off();
      offServers();
    };
  }, [run]);
  const standalone = data?.desktop_widgets.find((widget) => widget.id === id);
  const widget = standalone ?? data?.widgets.find((widget) => widget.id === id);
  useAppearance(data?.settings, widget?.config.colors);
  if (!data || !widget)
    return (
      <main className="desktop-window">
        <p className="empty-state" role="status">
          {error || "Opening widget…"}
        </p>
      </main>
    );
  const keepAbove = Boolean(
    (standalone?.placement.alwaysOnTop ??
      ("desktop" in widget.config && widget.config.desktop?.alwaysOnTop)) &&
    capabilities?.alwaysOnTop,
  );
  const saveConfig = (
    config: Parameters<typeof window.dashp.updateWidgetConfig>[1],
    size?: DesktopSize,
  ) =>
    run(() =>
      standalone
        ? window.dashp.updateDesktopWidget(id, config, size)
        : window.dashp.updateWidgetConfig(id, config),
    );
  return (
    <AppContext.Provider
      value={{
        data,
        servers,
        run,
        openProject: (projectId) => {
          void run(() => window.dashp.showDashboard(projectId));
        },
      }}
    >
      <main className="desktop-window">
        <header className="desktop-titlebar">
          <Logo className="desktop-brand" />
          <h1>
            {standalone && widget.widget_type === "project"
              ? "Project progress"
              : widgetInfo[widget.widget_type][0]}
          </h1>
          <div className="desktop-window-controls">
            <button
              className="icon-button"
              aria-label="Widget settings"
              aria-pressed={editing}
              title="Widget settings and colors"
              onClick={() => setEditing(!editing)}
            >
              <Settings2 size={14} />
            </button>
            <button
              className="icon-button"
              aria-label="Keep widget above other windows"
              aria-pressed={keepAbove}
              disabled={!capabilities?.alwaysOnTop}
              title={
                capabilities?.alwaysOnTop
                  ? "Keep above other windows"
                  : "Window stacking is managed by your desktop"
              }
              onClick={() =>
                void run(() =>
                  window.dashp.setWidgetAlwaysOnTop(id, !keepAbove),
                )
              }
            >
              <Pin size={14} />
            </button>
            <button
              className="icon-button"
              aria-label="Open dashboard"
              title="Open dashP dashboard"
              onClick={() => void run(() => window.dashp.showDashboard())}
            >
              <LayoutDashboard size={15} />
            </button>
            <button
              className="icon-button"
              aria-label="Quit dashP"
              title="Quit dashP and close all widgets"
              onClick={() => void run(() => window.dashp.quit())}
            >
              <Power size={14} />
            </button>
            <button
              className="icon-button"
              aria-label="Remove from desktop"
              title="Remove this widget from the desktop"
              onClick={() => void run(() => window.dashp.unpinWidget(id))}
            >
              <X size={16} />
            </button>
          </div>
        </header>
        {error && (
          <div role="alert" className="desktop-error">
            {error}
            <button
              className="icon-button"
              aria-label="Dismiss error"
              onClick={() => setError("")}
            >
              <X size={13} />
            </button>
          </div>
        )}
        <section className="desktop-widget-body">
          {editing ? (
            <DesktopWidgetSettings
              config={widget.config}
              type={widget.widget_type}
              size={standalone?.placement}
              save={saveConfig}
              close={() => setEditing(false)}
            />
          ) : (
            <WidgetContent
              widget={widget}
              save={(next) => {
                void saveConfig({
                  text: next.config.text ?? "",
                });
              }}
            />
          )}
        </section>
      </main>
    </AppContext.Provider>
  );
}
