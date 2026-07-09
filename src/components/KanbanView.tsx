import { useMemo, useState } from "react";
import { useStore } from "../state/store";
import { usePersistentState } from "../utils/persist";
import type { ID, Task, TaskStatus } from "../types";

const COLUMNS: { status: TaskStatus; label: string; dot: string }[] = [
  { status: "not_started", label: "Not started", dot: "var(--text-4)" },
  { status: "in_progress", label: "In progress", dot: "var(--accent)" },
  { status: "blocked",     label: "Blocked",     dot: "var(--critical)" },
  { status: "done",        label: "Done",        dot: "var(--ok)" },
];

function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function KanbanView() {
  const { state, dispatch, readOnly } = useStore();
  const [projectId, setProjectId] = usePersistentState<ID>(
    "kanban:projectId",
    state.projects[0]?.id ?? "",
  );
  const [draggingId, setDraggingId] = useState<ID | null>(null);
  const [overCol, setOverCol] = useState<TaskStatus | null>(null);

  const activeProjectId =
    state.projects.find((p) => p.id === projectId)?.id ??
    state.projects[0]?.id ??
    "";

  const tasks = useMemo(
    () => state.tasks.filter((t) => t.projectId === activeProjectId),
    [state.tasks, activeProjectId],
  );

  // Hide summary tasks (those that have at least one child) — leaf tasks only on the board.
  const leafTasks = useMemo(() => {
    const hasChild = new Set<ID>();
    for (const t of tasks) if (t.parentId) hasChild.add(t.parentId);
    return tasks.filter((t) => !hasChild.has(t.id));
  }, [tasks]);

  const byStatus = useMemo(() => {
    const m = new Map<TaskStatus, Task[]>();
    for (const c of COLUMNS) m.set(c.status, []);
    for (const t of leafTasks) {
      const arr = m.get(t.status) ?? [];
      arr.push(t);
      m.set(t.status, arr);
    }
    // Sort each column by startDate, then name
    for (const [k, arr] of m) {
      arr.sort((a, b) => {
        const da = a.startDate || "";
        const db = b.startDate || "";
        if (da !== db) return da < db ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      m.set(k, arr);
    }
    return m;
  }, [leafTasks]);

  const peopleById = useMemo(
    () => new Map(state.people.map((p) => [p.id, p])),
    [state.people],
  );

  function onCardDragStart(e: React.DragEvent, t: Task) {
    if (readOnly) return;
    setDraggingId(t.id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", t.id);
  }
  function onCardDragEnd() {
    setDraggingId(null);
    setOverCol(null);
  }
  function onColDragOver(e: React.DragEvent, status: TaskStatus) {
    if (readOnly) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (overCol !== status) setOverCol(status);
  }
  function onColDrop(e: React.DragEvent, status: TaskStatus) {
    if (readOnly) return;
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || draggingId;
    setDraggingId(null);
    setOverCol(null);
    if (!id) return;
    const t = state.tasks.find((x) => x.id === id);
    if (!t || t.status === status) return;
    const patch: Partial<Task> = { status };
    if (status === "done") patch.progressPct = 100;
    else if (status === "not_started") patch.progressPct = 0;
    dispatch({ type: "UPDATE_TASK", id, patch });
  }

  if (state.projects.length === 0) {
    return <div className="empty">Create a project first in the Clients view.</div>;
  }

  return (
    <div className="kanban-page">
      <div className="toolbar">
        <label>Project</label>
        <select value={activeProjectId} onChange={(e) => setProjectId(e.target.value)}>
          {state.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div className="kanban-board">
        {COLUMNS.map((col) => {
          const items = byStatus.get(col.status) ?? [];
          return (
            <div
              key={col.status}
              className={`kanban-col ${overCol === col.status ? "drag-over" : ""}`}
              onDragOver={(e) => onColDragOver(e, col.status)}
              onDragLeave={() => setOverCol((s) => (s === col.status ? null : s))}
              onDrop={(e) => onColDrop(e, col.status)}
            >
              <header className="kanban-col-head">
                <span className="kanban-col-dot" style={{ background: col.dot }} />
                <span className="kanban-col-title">{col.label}</span>
                <span className="kanban-col-count">{items.length}</span>
              </header>
              <div className="kanban-col-body">
                {items.map((t) => {
                  const owners = (t.assigneeIds || [])
                    .map((id) => peopleById.get(id))
                    .filter(Boolean);
                  return (
                    <div
                      key={t.id}
                      className={`kanban-card ${draggingId === t.id ? "dragging" : ""}`}
                      draggable={!readOnly}
                      onDragStart={(e) => onCardDragStart(e, t)}
                      onDragEnd={onCardDragEnd}
                      title={t.name}
                    >
                      <div className="kanban-card-title">{t.name}</div>
                      <div className="kanban-card-meta">
                        <span className="kanban-card-dates">
                          {formatDate(t.startDate)}
                          {t.durationDays > 0 && (
                            <>
                              {" → "}
                              {formatDate(
                                new Date(
                                  new Date(t.startDate + "T00:00:00").getTime() +
                                    t.durationDays * 86400000,
                                )
                                  .toISOString()
                                  .slice(0, 10),
                              )}
                            </>
                          )}
                        </span>
                        {owners.length > 0 && (
                          <span className="kanban-card-owners">
                            {owners.slice(0, 3).map((p) => (
                              <span
                                key={p!.id}
                                className="kanban-card-avatar"
                                style={{ background: p!.color }}
                                title={p!.name}
                              >
                                {p!.initials.slice(0, 2)}
                              </span>
                            ))}
                            {owners.length > 3 && (
                              <span className="kanban-card-avatar more">+{owners.length - 3}</span>
                            )}
                          </span>
                        )}
                      </div>
                      {t.status !== "done" && t.progressPct > 0 && (
                        <div className="kanban-card-progress">
                          <div
                            className="kanban-card-progress-bar"
                            style={{ width: `${Math.min(100, t.progressPct)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
                {items.length === 0 && <div className="kanban-col-empty">—</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
