import { useEffect, useMemo, useRef, useState } from "react";
import { useStore, newId } from "../state/store";
import { useAuth } from "../auth";
import type { Task, ID, TaskComment, TimeLog, Person } from "../types";
import { computeSchedule } from "../utils/scheduling";
import { buildTree, flattenTree } from "../utils/wbs";
import { todayISO, addDays, diffDays } from "../utils/dates";
import { findCurrentPerson } from "../utils/timematorImport";
import { IconChevronRight, IconChevronDown, IconDiamond, IconTrash, IconPlus, IconSparkles, IconPencil, IconCheck, IconX } from "./Icons";
import { InlineEdit } from "./InlineEdit";
import { isAiAvailable, rewriteNotes } from "../ai/gemini";

const STATUS_OPTIONS: { v: Task["status"]; label: string }[] = [
  { v: "not_started", label: "Not started" },
  { v: "in_progress", label: "In progress" },
  { v: "done", label: "Done" },
  { v: "blocked", label: "Blocked" },
];

function formatHours(minutes: number): string {
  if (!minutes) return "0h";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Accept "1.5", "1,5", "1h30", "90m", "1:30", "2h". */
function parseHoursInput(value: string): number | null {
  const v = value.trim();
  if (!v) return null;
  const colon = v.match(/^(\d+):(\d{1,2})$/);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
  const hm = v.match(/^(\d+)\s*h\s*(\d+)\s*m?$/i);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const onlyM = v.match(/^(\d+)\s*m$/i);
  if (onlyM) return Number(onlyM[1]);
  const onlyH = v.match(/^(\d+)\s*h$/i);
  if (onlyH) return Number(onlyH[1]) * 60;
  const dec = Number(v.replace(",", "."));
  if (Number.isFinite(dec) && dec >= 0) return Math.round(dec * 60);
  return null;
}

function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export function TasksView() {
  const { state, dispatch, readOnly } = useStore();
  const { user } = useAuth();
  const [projectId, setProjectId] = useState<ID>(state.projects[0]?.id ?? "");
  const [collapsed, setCollapsed] = useState<Set<ID>>(new Set());
  const [selectedId, setSelectedId] = useState<ID | null>(null);
  const MIN_LIST = 260;
  const MIN_DETAIL = 420;
  const HANDLE_PX = 6;
  const [listWidth, setListWidth] = useState<number>(() => {
    const raw = Number(localStorage.getItem("tasks-list-width"));
    return Number.isFinite(raw) && raw >= MIN_LIST ? raw : 360;
  });
  const [isNarrow, setIsNarrow] = useState<boolean>(
    () => typeof window !== "undefined" && window.innerWidth < 900
  );
  const splitRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    localStorage.setItem("tasks-list-width", String(listWidth));
  }, [listWidth]);
  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth < 900);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  // Clamp listWidth when the container shrinks so the detail pane keeps MIN_DETAIL.
  useEffect(() => {
    const el = splitRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const w = el.getBoundingClientRect().width;
      const maxW = w - MIN_DETAIL - HANDLE_PX;
      if (maxW < MIN_LIST) return; // narrow viewport: CSS collapses to single column
      setListWidth((cur) => Math.min(Math.max(cur, MIN_LIST), maxW));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const onDragStart = (e: React.MouseEvent) => {
    if (isNarrow) return;
    e.preventDefault();
    const container = splitRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const maxW = rect.width - MIN_DETAIL - HANDLE_PX;
    if (maxW < MIN_LIST) return;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(maxW, Math.max(MIN_LIST, ev.clientX - rect.left));
      setListWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  useEffect(() => {
    if (state.projects.length === 0) return;
    if (!state.projects.some((p) => p.id === projectId)) {
      setProjectId(state.projects[0].id);
    }
  }, [state.projects, projectId]);

  const tasksOfProject = useMemo(
    () => state.tasks.filter((t) => t.projectId === projectId),
    [state.tasks, projectId],
  );
  const tree = useMemo(() => buildTree(tasksOfProject), [tasksOfProject]);
  const ordered = useMemo(() => flattenTree(tree.roots, collapsed), [tree.roots, collapsed]);
  const schedule = useMemo(
    () => computeSchedule(tasksOfProject, state.settings),
    [tasksOfProject, state.settings],
  );

  useEffect(() => {
    if (selectedId && tasksOfProject.some((t) => t.id === selectedId)) return;
    setSelectedId(tasksOfProject[0]?.id ?? null);
  }, [tasksOfProject, selectedId]);

  const selected = useMemo(
    () => (selectedId ? state.tasks.find((t) => t.id === selectedId) ?? null : null),
    [state.tasks, selectedId],
  );

  function update(id: ID, patch: Partial<Task>) {
    dispatch({ type: "UPDATE_TASK", id, patch });
  }

  function addTaskAtRoot() {
    const order = tasksOfProject.filter((t) => !t.parentId).length;
    const id = newId();
    const task: Task = {
      id,
      projectId,
      parentId: null,
      order,
      name: "New task",
      startDate: state.settings.projectStartDate,
      durationDays: 1,
      effortPct: 100,
      assigneeIds: [],
      dependencies: [],
      autoSchedule: false,
      status: "not_started",
      progressPct: 0,
      isMilestone: false,
    };
    dispatch({ type: "ADD_TASK", task });
    setSelectedId(id);
  }

  function addChild(parentId: ID) {
    const order = tasksOfProject.filter((t) => t.parentId === parentId).length;
    const parent = tasksOfProject.find((t) => t.id === parentId)!;
    const id = newId();
    const task: Task = {
      id,
      projectId,
      parentId,
      order,
      name: "New subtask",
      startDate: parent.startDate,
      durationDays: 1,
      effortPct: 100,
      assigneeIds: [],
      dependencies: [],
      autoSchedule: false,
      status: "not_started",
      progressPct: 0,
      isMilestone: false,
    };
    dispatch({ type: "ADD_TASK", task });
    setSelectedId(id);
  }

  function toggleCollapse(id: ID) {
    setCollapsed((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  // ── Row drag&drop (reorder / indent / outdent) ──────────────
  const MAX_TASK_DEPTH = 2;
  function depthOf(taskId: ID | null): number {
    let depth = -1;
    let cur: ID | null = taskId;
    const byId = new Map(state.tasks.map((t) => [t.id, t]));
    while (cur) {
      depth++;
      cur = byId.get(cur)?.parentId ?? null;
      if (depth > 50) break;
    }
    return depth;
  }
  function isDescendant(maybeAncestor: ID, candidate: ID): boolean {
    const byId = new Map(state.tasks.map((t) => [t.id, t]));
    let cur: ID | null = byId.get(candidate)?.parentId ?? null;
    let safety = 0;
    while (cur) {
      if (cur === maybeAncestor) return true;
      cur = byId.get(cur)?.parentId ?? null;
      if (++safety > 100) break;
    }
    return false;
  }
  const dragRowRef = useRef<{ id: ID; startX: number } | null>(null);
  const [dropHint, setDropHint] = useState<{ id: ID; pos: "above" | "below" | "child" } | null>(
    null,
  );
  function onRowDragStart(e: React.DragEvent, id: ID) {
    if (readOnly) {
      e.preventDefault();
      return;
    }
    dragRowRef.current = { id, startX: e.clientX };
    e.dataTransfer.effectAllowed = "move";
    try {
      e.dataTransfer.setData("text/plain", id);
    } catch {
      /* noop */
    }
  }
  function onRowDragOver(e: React.DragEvent, targetId: ID) {
    const drag = dragRowRef.current;
    if (!drag) return;
    if (drag.id === targetId) return;
    if (isDescendant(drag.id, targetId)) return; // cannot drop into own subtree
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const dx = e.clientX - drag.startX;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const localY = e.clientY - rect.top;
    const dyAbs = Math.abs(localY - rect.height / 2);
    const horizontalGesture = Math.abs(dx) > dyAbs && Math.abs(dx) > 80;
    let pos: "above" | "below" | "child" = localY < rect.height / 2 ? "above" : "below";
    if (horizontalGesture && dx > 0 && depthOf(targetId) < MAX_TASK_DEPTH) pos = "child";
    if (dropHint?.id !== targetId || dropHint.pos !== pos) {
      setDropHint({ id: targetId, pos });
    }
  }
  function onRowDragLeave(targetId: ID) {
    if (dropHint?.id === targetId) setDropHint(null);
  }
  function onRowDragEnd() {
    dragRowRef.current = null;
    setDropHint(null);
  }
  function onRowDrop(e: React.DragEvent, targetId: ID) {
    const drag = dragRowRef.current;
    if (!drag) return;
    e.preventDefault();
    const dragId = drag.id;
    const startX = drag.startX;
    dragRowRef.current = null;
    setDropHint(null);
    if (targetId === dragId) return;
    if (isDescendant(dragId, targetId)) return;
    const dragTask = state.tasks.find((t) => t.id === dragId);
    const targetTask = state.tasks.find((t) => t.id === targetId);
    if (!dragTask || !targetTask) return;
    const dx = e.clientX - startX;
    const rectForDy = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const dyAbs = Math.abs(e.clientY - (rectForDy.top + rectForDy.height / 2));
    const horizontalGesture = Math.abs(dx) > dyAbs && Math.abs(dx) > 80;

    // Outdent gesture: drag far left and current task has a parent
    if (horizontalGesture && dx < 0 && dragTask.parentId) {
      const parent = state.tasks.find((t) => t.id === dragTask.parentId);
      const newParentId = parent?.parentId ?? null;
      const newOrder = state.tasks.filter(
        (t) => t.projectId === dragTask.projectId && t.parentId === newParentId,
      ).length;
      dispatch({ type: "REORDER_TASK", id: dragId, parentId: newParentId, order: newOrder });
      return;
    }
    // Indent gesture: drag right => drop as child of target
    if (horizontalGesture && dx > 0) {
      if (depthOf(targetId) >= MAX_TASK_DEPTH) return;
      const newOrder = state.tasks.filter((t) => t.parentId === targetId).length;
      dispatch({ type: "REORDER_TASK", id: dragId, parentId: targetId, order: newOrder });
      return;
    }

    // Reorder. Standard midpoint logic: cursor in upper half of target
    // row → drop above, lower half → drop below.
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const above = e.clientY - rect.top < rect.height / 2;
    const siblings = state.tasks
      .filter(
        (t) =>
          t.projectId === targetTask.projectId &&
          t.parentId === targetTask.parentId &&
          t.id !== dragId,
      )
      .sort((a, b) => a.order - b.order);
    const idx = siblings.findIndex((s) => s.id === targetTask.id);
    const newOrder = above ? Math.max(0, idx) : idx + 1;
    dispatch({ type: "REORDER_TASK", id: dragId, parentId: targetTask.parentId, order: newOrder });
  }

  if (state.projects.length === 0) {
    return <div className="empty">Create a project first in the Clients view.</div>;
  }

  return (
    <div className="tasks-page">
      <div className="toolbar">
        <label>Project</label>
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          {state.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="sep" />
        <button onClick={addTaskAtRoot} disabled={readOnly}>
          + Task
        </button>
      </div>

      <div
        className="tasks-split"
        ref={splitRef}
        style={
          isNarrow ? undefined : { gridTemplateColumns: `${listWidth}px 6px 1fr` }
        }
      >
        <div className="tasks-list">
          {ordered.length === 0 && (
            <div className="empty" style={{ padding: 12 }}>
              No tasks yet. Click “+ Task” to create one.
            </div>
          )}
          {ordered.map((node) => {
            const t = node.task;
            const sched = schedule.byId.get(t.id);
            const isAgg = node.children.length > 0;
            const isCollapsed = collapsed.has(t.id);
            const minutes = state.timeLogs
              .filter((l) => l.taskId === t.id)
              .reduce((acc, l) => acc + l.minutes, 0);
            const commentCount = state.comments.filter((c) => c.taskId === t.id).length;
            return (
              <div
                key={t.id}
                className={`tasks-row ${selectedId === t.id ? "active" : ""} ${
                  isAgg ? "is-agg" : ""
                } ${dropHint?.id === t.id ? `drop-${dropHint.pos}` : ""}`}
                onClick={() => setSelectedId(t.id)}
                style={{ paddingLeft: 8 + node.level * 14 }}
                draggable={!readOnly}
                onDragStart={(e) => onRowDragStart(e, t.id)}
                onDragOver={(e) => onRowDragOver(e, t.id)}
                onDragLeave={() => onRowDragLeave(t.id)}
                onDrop={(e) => onRowDrop(e, t.id)}
                onDragEnd={onRowDragEnd}
              >
                <span
                  className="tasks-row-toggle"
                  onClick={(e) => {
                    if (!isAgg) return;
                    e.stopPropagation();
                    toggleCollapse(t.id);
                  }}
                >
                  {isAgg ? (
                    isCollapsed ? (
                      <IconChevronRight size={12} />
                    ) : (
                      <IconChevronDown size={12} />
                    )
                  ) : t.isMilestone ? (
                    <IconDiamond size={10} />
                  ) : (
                    <span style={{ color: "var(--muted)" }}>·</span>
                  )}
                </span>
                <span className="tasks-row-wbs">{node.wbs}</span>
                <span className="tasks-row-name" title={t.name}>
                  {t.name}
                </span>
                <span className={`tasks-row-status status-${t.status}`}>
                  {t.status.replace("_", " ")}
                </span>
                <span className="tasks-row-meta">
                  {minutes > 0 && <span title="Logged time">⏱ {formatHours(minutes)}</span>}
                  {commentCount > 0 && <span title="Comments">💬 {commentCount}</span>}
                  <span className="muted">{sched?.endDate ?? t.startDate}</span>
                </span>
              </div>
            );
          })}
        </div>

        <div
          className="tasks-split-handle"
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize"
          onMouseDown={onDragStart}
          onDoubleClick={() => setListWidth(360)}
        />

        <div className="tasks-detail">
          {!selected ? (
            <div className="empty" style={{ padding: 16 }}>
              Select a task to see details, comments and time logs.
            </div>
          ) : (
            <TaskDetail
              key={selected.id}
              task={selected}
              onUpdate={(patch) => update(selected.id, patch)}
              onDelete={() => {
                if (confirm(`Delete "${selected.name}" and its subtasks?`)) {
                  dispatch({ type: "DELETE_TASK", id: selected.id });
                }
              }}
              onAddChild={() => addChild(selected.id)}
              readOnly={readOnly}
              authorName={
                findCurrentPerson(state.people, user)?.name ||
                user?.displayName ||
                user?.email?.split("@")[0] ||
                "Anonymous"
              }
              authorUid={user?.uid}
            />
          )}
        </div>
      </div>
    </div>
  );
}

interface TaskDetailProps {
  task: Task;
  onUpdate: (patch: Partial<Task>) => void;
  onDelete: () => void;
  onAddChild: () => void;
  readOnly: boolean;
  authorName: string;
  authorUid?: string;
}

function TaskDetail({
  task,
  onUpdate,
  onDelete,
  onAddChild,
  readOnly,
  authorName,
  authorUid,
}: TaskDetailProps) {
  const { state, dispatch } = useStore();
  const comments = useMemo(
    () =>
      state.comments
        .filter((c) => c.taskId === task.id)
        .sort((a, b) => a.createdAt - b.createdAt),
    [state.comments, task.id],
  );
  const logs = useMemo(
    () =>
      state.timeLogs
        .filter((l) => l.taskId === task.id)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    [state.timeLogs, task.id],
  );
  const totalMinutes = logs.reduce((acc, l) => acc + l.minutes, 0);

  const [newComment, setNewComment] = useState("");
  const [logDate, setLogDate] = useState<string>(todayISO());
  const [logHours, setLogHours] = useState("");
  const [logNotes, setLogNotes] = useState("");
  const [logPersonId, setLogPersonId] = useState<ID | "">(
    () =>
      state.people.find((p) => p.name.toLowerCase() === authorName.toLowerCase())?.id ?? "",
  );

  function postComment() {
    const text = newComment.trim();
    if (!text) return;
    const c: TaskComment = {
      id: newId(),
      taskId: task.id,
      authorUid,
      authorName,
      text,
      createdAt: Date.now(),
    };
    dispatch({ type: "ADD_COMMENT", comment: c });
    setNewComment("");
  }

  function postLog() {
    const mins = parseHoursInput(logHours);
    if (mins == null || mins <= 0) return;
    if (!logDate) return;

    // If the entry's date falls outside the task's current [start, end]
    // window, ask the user whether to extend the task to include it.
    const taskStart = task.startDate;
    const taskEnd = addDays(task.startDate, Math.max(task.durationDays - 1, 0));
    let nextStart = taskStart;
    let nextDuration = task.durationDays;
    if (logDate < taskStart || logDate > taskEnd) {
      const where = logDate < taskStart ? "before" : "after";
      const ok = window.confirm(
        `This log (${logDate}) is ${where} the task duration ` +
          `(${taskStart} → ${taskEnd || taskStart}).\n\n` +
          `Extend the task to include it?`,
      );
      if (!ok) return;
      if (logDate < taskStart) {
        nextStart = logDate;
        nextDuration = diffDays(logDate, taskEnd) + 1;
      } else {
        nextDuration = diffDays(taskStart, logDate) + 1;
      }
    }

    const log: TimeLog = {
      id: newId(),
      taskId: task.id,
      date: logDate,
      minutes: mins,
      source: "manual",
    };
    const notesTrim = logNotes.trim();
    if (notesTrim) log.notes = notesTrim;
    if (logPersonId) log.personId = logPersonId;
    dispatch({ type: "ADD_TIMELOG", log });
    if (nextStart !== taskStart || nextDuration !== task.durationDays) {
      onUpdate({
        startDate: nextStart,
        durationDays: Math.max(nextDuration, 1),
        autoSchedule: false,
      });
    }
    setLogHours("");
    setLogNotes("");
  }

  return (
    <div className="task-detail">
      <div className="task-detail-head">
        <InlineEdit
          className="task-detail-title-edit"
          inputClassName="task-detail-title"
          displayClassName="task-detail-title"
          value={task.name}
          placeholder="Task name"
          disabled={readOnly}
          onSubmit={(name) => onUpdate({ name })}
        />
        <div className="task-detail-actions">
          <button onClick={onAddChild} disabled={readOnly} title="Add subtask">
            <IconPlus size={12} /> Subtask
          </button>
          <button className="danger" onClick={onDelete} disabled={readOnly} title="Delete task">
            <IconTrash size={12} />
          </button>
        </div>
      </div>

      <div className="task-detail-grid">
        <label>
          <span>Start</span>
          <input
            type="date"
            value={task.startDate}
            onChange={(e) => onUpdate({ startDate: e.target.value, autoSchedule: false })}
            disabled={readOnly}
          />
        </label>
        <label>
          <span>End</span>
          <input
            type="date"
            value={addDays(task.startDate, Math.max(task.durationDays - 1, 0))}
            min={task.startDate}
            onChange={(e) => {
              const end = e.target.value;
              if (!end) return;
              const d = diffDays(task.startDate, end) + 1;
              onUpdate({ durationDays: Math.max(0, d), autoSchedule: false });
            }}
            disabled={readOnly}
          />
        </label>
        <label>
          <span>Days</span>
          <input
            type="number"
            min={0}
            value={task.durationDays}
            onChange={(e) => onUpdate({ durationDays: Math.max(0, Number(e.target.value)) })}
            disabled={readOnly}
          />
        </label>
        <label>
          <span>Status</span>
          <select
            value={task.status}
            onChange={(e) => onUpdate({ status: e.target.value as Task["status"] })}
            disabled={readOnly}
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s.v} value={s.v}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Progress %</span>
          <input
            type="number"
            min={0}
            max={100}
            value={task.progressPct}
            onChange={(e) =>
              onUpdate({ progressPct: Math.min(100, Math.max(0, Number(e.target.value))) })
            }
            disabled={readOnly}
          />
        </label>
        <label>
          <span>Effort %</span>
          <input
            type="number"
            min={0}
            value={task.effortPct}
            onChange={(e) => onUpdate({ effortPct: Math.max(0, Number(e.target.value)) })}
            disabled={readOnly}
          />
        </label>
        <label className="task-detail-assignees">
          <span>Assignees</span>
          <select
            multiple
            value={task.assigneeIds}
            onChange={(e) =>
              onUpdate({
                assigneeIds: Array.from(e.target.selectedOptions).map((o) => o.value),
              })
            }
            disabled={readOnly}
          >
            {state.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section className="task-detail-section task-detail-description">
        <div className="task-detail-section-head">
          <h4>Description</h4>
          <NotesAiButton
            taskName={task.name}
            notes={task.notes ?? ""}
            disabled={readOnly}
            onApply={(notes) => onUpdate({ notes })}
          />
        </div>
        <DescriptionEditor
          value={task.notes ?? ""}
          disabled={readOnly}
          onSave={(notes) => onUpdate({ notes })}
        />
      </section>

      <section className="task-detail-section">
        <div className="task-detail-section-head">
          <h4>Comments</h4>
          <span className="muted small">{comments.length}</span>
        </div>
        <div className="comments-list">
          {comments.length === 0 && <div className="muted small">No comments yet.</div>}
          {comments.map((c) => (
            <div key={c.id} className="comment-item">
              <div className="comment-head">
                <strong>{c.authorName}</strong>
                <span className="muted small">{formatTimestamp(c.createdAt)}</span>
                {!readOnly && (
                  <button
                    className="g-iconbtn"
                    onClick={() => {
                      if (confirm("Delete this comment?")) {
                        dispatch({ type: "DELETE_COMMENT", id: c.id });
                      }
                    }}
                    title="Delete comment"
                  >
                    <IconTrash size={11} />
                  </button>
                )}
              </div>
              <div className="comment-body">{c.text}</div>
            </div>
          ))}
        </div>
        {!readOnly && (
          <div className="comment-compose">
            <textarea
              rows={2}
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Add a comment… (Ctrl/⌘+Enter to post)"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  postComment();
                }
              }}
            />
            <button onClick={postComment} disabled={!newComment.trim()}>
              Post
            </button>
          </div>
        )}
      </section>

      <section className="task-detail-section">
        <div className="task-detail-section-head">
          <h4>Time logs</h4>
          <span className="muted small">
            {logs.length} entries · {formatHours(totalMinutes)}
          </span>
        </div>
        <div className="timelogs-list">
          {logs.length === 0 && <div className="muted small">No time logged yet.</div>}
          {logs.map((l) => (
            <TimelogRow
              key={l.id}
              log={l}
              people={state.people}
              readOnly={readOnly}
              onUpdate={(patch) => dispatch({ type: "UPDATE_TIMELOG", id: l.id, patch })}
              onDelete={() => dispatch({ type: "DELETE_TIMELOG", id: l.id })}
            />
          ))}
        </div>
        {!readOnly && (
          <div className="timelog-compose">
            <input type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
            <input
              type="text"
              placeholder="Hours (1.5, 1h30, 90m, 1:30)"
              value={logHours}
              onChange={(e) => setLogHours(e.target.value)}
            />
            <select value={logPersonId} onChange={(e) => setLogPersonId(e.target.value)}>
              <option value="">— person —</option>
              {state.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Note (optional)"
              value={logNotes}
              onChange={(e) => setLogNotes(e.target.value)}
            />
            <button onClick={postLog} disabled={!logHours.trim()}>
              Log
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

// ─── AI rewrite button for the Notes field ──────────────────────────
type NotesAiStyle = "polish" | "shorten" | "expand" | "bullets";

function DescriptionEditor({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled?: boolean;
  onSave: (newValue: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const dirty = draft !== value;
  function commit() {
    if (dirty) onSave(draft);
  }
  return (
    <div className="description-compose">
      <textarea
        rows={4}
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="What is this task about? Goals, scope, references… (Ctrl/⌘+Enter to save)"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") {
            setDraft(value);
          }
        }}
      />
      <button onClick={commit} disabled={disabled || !dirty}>
        Save
      </button>
    </div>
  );
}function NotesAiButton({
  taskName,
  notes,
  disabled,
  onApply,
}: {
  taskName: string;
  notes: string;
  disabled?: boolean;
  onApply: (newNotes: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<NotesAiStyle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ style: NotesAiStyle; text: string } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open && !preview) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, preview]);

  if (!isAiAvailable()) return null;

  const hasText = notes.trim().length > 0;

  async function run(style: NotesAiStyle) {
    if (!hasText) return;
    setError(null);
    setBusy(style);
    try {
      const out = await rewriteNotes({ taskName, notes, style });
      setPreview({ style, text: out });
      setOpen(false);
    } catch (e) {
      setError((e as Error).message || "AI request failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="notes-ai" ref={wrapRef}>
      <button
        type="button"
        className="notes-ai-trigger"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled || !hasText || busy !== null}
        title={hasText ? "Rewrite notes with AI" : "Write some notes first"}
        aria-label="Rewrite notes with AI"
      >
        <IconSparkles size={12} />
        <span>AI</span>
      </button>
      {open && (
        <div className="notes-ai-menu" role="menu">
          <button type="button" onClick={() => run("polish")} disabled={busy !== null}>
            Polish
          </button>
          <button type="button" onClick={() => run("shorten")} disabled={busy !== null}>
            Shorten
          </button>
          <button type="button" onClick={() => run("expand")} disabled={busy !== null}>
            Expand
          </button>
          <button type="button" onClick={() => run("bullets")} disabled={busy !== null}>
            Bullets
          </button>
        </div>
      )}
      {busy && <span className="notes-ai-status">Rewriting…</span>}
      {error && <span className="notes-ai-error" title={error}>Error</span>}
      {preview && (
        <div className="notes-ai-preview">
          <div className="notes-ai-preview-head">
            <span>AI suggestion ({preview.style})</span>
          </div>
          <pre className="notes-ai-preview-text">{preview.text}</pre>
          <div className="notes-ai-preview-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                onApply(preview.text);
                setPreview(null);
              }}
            >
              Apply
            </button>
            <button type="button" onClick={() => setPreview(null)}>
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TimelogRow({
  log,
  people,
  readOnly,
  onUpdate,
  onDelete,
}: {
  log: TimeLog;
  people: Person[];
  readOnly?: boolean;
  onUpdate: (patch: Partial<TimeLog>) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(log.date);
  const [hours, setHours] = useState(formatHoursForInput(log.minutes));
  const [personId, setPersonId] = useState<ID | "">(log.personId ?? "");
  const [notes, setNotes] = useState(log.notes ?? "");

  function startEdit() {
    setDate(log.date);
    setHours(formatHoursForInput(log.minutes));
    setPersonId(log.personId ?? "");
    setNotes(log.notes ?? "");
    setEditing(true);
  }
  function cancel() {
    setEditing(false);
  }
  function save() {
    const mins = parseHoursInput(hours);
    if (mins == null || mins <= 0 || !date) return;
    const patch: Partial<TimeLog> = { date, minutes: mins };
    const trimmed = notes.trim();
    if (trimmed) patch.notes = trimmed;
    else if (log.notes) patch.notes = undefined;
    if (personId) patch.personId = personId;
    else if (log.personId) patch.personId = undefined;
    onUpdate(patch);
    setEditing(false);
  }

  if (editing) {
    return (
      <div className="timelog-item timelog-edit">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <input
          type="text"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          placeholder="1.5, 1h30, 90m, 1:30"
          style={{ width: 110 }}
        />
        <select value={personId} onChange={(e) => setPersonId(e.target.value as ID | "")}>
          <option value="">— person —</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes"
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            else if (e.key === "Escape") cancel();
          }}
        />
        <button className="g-iconbtn" onClick={save} title="Save">
          <IconCheck size={11} />
        </button>
        <button className="g-iconbtn" onClick={cancel} title="Cancel">
          <IconX size={11} />
        </button>
      </div>
    );
  }

  const person = log.personId ? people.find((p) => p.id === log.personId) : null;
  return (
    <div className="timelog-item">
      <span className="timelog-date">{log.date}</span>
      <span className="timelog-hours">{formatHours(log.minutes)}</span>
      <span className="timelog-person muted small">{person?.name ?? ""}</span>
      <span className="timelog-notes" title={log.notes}>{log.notes}</span>
      <span className={`timelog-source small ${log.source}`}>{log.source}</span>
      {!readOnly && (
        <>
          <button className="g-iconbtn" onClick={startEdit} title="Edit entry">
            <IconPencil size={11} />
          </button>
          <button className="g-iconbtn" onClick={onDelete} title="Delete entry">
            <IconTrash size={11} />
          </button>
        </>
      )}
    </div>
  );
}

function formatHoursForInput(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h${m}`;
}
