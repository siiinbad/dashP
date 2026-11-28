import { useEffect, useState } from "react";
import type { TileProjects, TileState } from "../../shared/tiles";
export function useTileState() {
  const [state, setState] = useState<TileState | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const off = window.tiles.onState((value) => {
      if (live) setState(value);
    });
    void window.tiles
      .state()
      .then((value) => {
        if (live) setState(value);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
      off();
    };
  }, []);
  return { state, error, setError };
}
export function useTileProjects() {
  const [data, setData] = useState<TileProjects>({
    overall: null,
    projects: [],
  });
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const refresh = () => {
      void window.tiles
        .projects()
        .then((value) => {
          if (live) {
            setData(value);
            setError("");
          }
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
    };
    const off = window.tiles.onProjects(refresh);
    refresh();
    return () => {
      live = false;
      off();
    };
  }, []);
  return { data, error };
}
