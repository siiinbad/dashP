import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Project, Task } from "../../shared/types";
import { useApp } from "../app/context";
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const d = ref.current!;
    const previous = document.activeElement as HTMLElement;
    d.showModal();
    return () => {
      d.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "modal wide" : "modal"}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        closeRef.current();
      }}
      onClick={(e) => {
        if (e.target === ref.current) closeRef.current();
      }}
    >
      <div className="modal-top">
        <h2>{title}</h2>
        <button
          className="icon-button"
          onClick={close}
          aria-label="Close dialog"
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function StatusChip({ project }: { project: Project }) {
  return (
    <span className={`status-chip status-${project.status.toLowerCase()}`}>
      {project.status}
    </span>
  );
}
export function ProgressBar({ value }: { value: number | null }) {
  return (
    <div
      className="progress-track"
      role={value === null ? undefined : "progressbar"}
      aria-valuenow={value ?? undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Project progress"
    >
      <span style={{ width: `${value ?? 0}%` }} />
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty-state">{children}</p>;
}
export function TaskToggle({ task }: { task: Task }) {
  const { run } = useApp();
  const [checked, setChecked] = useState(task.done);
  const [pending, setPending] = useState(false);
  useEffect(() => setChecked(task.done), [task.done]);
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={pending}
      aria-label={`Complete ${task.title}`}
      onChange={(e) => {
        const value = e.target.checked;
        setChecked(value);
        setPending(true);
        void run(() => window.dashp.updateTask(task.id, { done: value }))
          .then((ok) => {
            if (!ok) setChecked(task.done);
          })
          .finally(() => setPending(false));
      }}
    />
  );
}
export function relativeTime(value: string) {
  const seconds = Math.max(0, (Date.now() - Date.parse(value)) / 1000);
  return seconds < 60
    ? "Just now"
    : seconds < 3600
      ? `${Math.floor(seconds / 60)}m ago`
      : seconds < 86400
        ? `${Math.floor(seconds / 3600)}h ago`
        : new Date(value).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          });
}
