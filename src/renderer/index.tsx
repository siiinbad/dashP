import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { DesktopWidget } from "./desktop/DesktopWidget";
import { TileView } from "./tiles/TileView";
import { TilePicker } from "./tiles/TilePicker";
import "./tiles/tiles.css";
const query = new URLSearchParams(location.search);
if (query.has("tile") || query.has("tileGhost"))
  document.documentElement.classList.add("tile-page");
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: string }
> {
  state = { error: "" };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    return this.state.error ? (
      <main className="welcome">
        <h1>Something interrupted this view.</h1>
        <p>Your saved data is still on this device.</p>
        <pre>{this.state.error}</pre>
        <button onClick={() => location.reload()}>Reload dashP</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    {query.has("tileGhost") ? (
      <div className="tile-ghost" />
    ) : query.has("tile") ? (
      <TileView id={query.get("tile")!} />
    ) : query.has("tilePicker") ? (
      <TilePicker id={query.get("tilePicker")!} />
    ) : new URLSearchParams(location.search).get("desktopWidget") ? (
      <DesktopWidget
        id={new URLSearchParams(location.search).get("desktopWidget")!}
      />
    ) : (
      <App />
    )}
  </ErrorBoundary>,
);
