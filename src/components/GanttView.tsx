import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useStore, newId } from "../state/store";
import { useOrgOptional } from "../state/org";
import { OrgAvatar } from "./OrgAvatar";
import { useIsCompact } from "../utils/useIsCompact";
import type { ScheduledTask } from "../utils/scheduling";
import { computeSchedule, rearrangeProjectTasks } from "../utils/scheduling";
import { TimematorImportModal } from "./TimematorImportModal";
import {
  IconChevronRight, IconChevronDown, IconCheck, IconX, IconPlus,
  IconMore, IconGrip, IconDiamond, IconCalendar, IconAlert,
  IconUpload, IconDownload, IconWand, IconZap, IconPencil,
} from "./Icons";
import {
  addDays,
  diffDays,
  fromISO,
  isoWeekLabel,
  isWorkingDay,
  startOfWeek,
  toISO,
  todayISO,
} from "../utils/dates";
import type { DependencyType, ID, Person, Project, Task } from "../types";
import { usePersistentState, usePersistentSet, useScrollPersistence } from "../utils/persist";

// ── Constants ───────────────────────────────────────────────
const ROW_H = 28;

const ZOOM_PRESETS = [
  { id: "day", label: "Day", dayPx: 40, minor: "day" as const },
  { id: "week", label: "Week", dayPx: 20, minor: "day" as const },
  { id: "month", label: "Month", dayPx: 12, minor: "week" as const },
  { id: "quarter", label: "Quarter", dayPx: 8, minor: "week" as const },
];

const STATUS_OPTIONS: { v: Task["status"]; label: string; dot: string; icon: string }[] = [
  { v: "not_started", label: "Not started", dot: "var(--text-4)", icon: "○" },
  { v: "in_progress", label: "In progress", dot: "var(--accent)", icon: "◐" },
  { v: "done", label: "Done", dot: "var(--ok)", icon: "✓" },
  { v: "blocked", label: "Blocked", dot: "var(--critical)", icon: "✕" },
];

const COLUMNS: { key: string; label: string; w: number }[] = [
  { key: "wbs", label: "WBS", w: 38 },
  { key: "name", label: "Task", w: 200 },
  { key: "start", label: "Start", w: 96 },
  { key: "end", label: "End", w: 96 },
  { key: "dur", label: "Days", w: 50 },
  { key: "status", label: "St.", w: 36 },
  { key: "eff", label: "Eff.", w: 64 },
  { key: "deps", label: "Deps", w: 64 },
  { key: "progress", label: "Progr.", w: 70 },
  { key: "owner", label: "Owner", w: 76 },
  { key: "actions", label: "", w: 28 },
];

const MAX_TASK_DEPTH = 2; // root task = 0, sub = 1, sub-sub = 2 (deepest allowed)

const HANDLE_W = 18;
const TOGGLE_W = 18;
const SIDEBAR_W = HANDLE_W + TOGGLE_W + COLUMNS.reduce((a, c) => a + c.w, 0);

interface Row {
  kind: "project" | "task" | "addtask";
  key: string;
  project: Project;
  task?: Task;
  sched?: ScheduledTask;
  level: number;
  wbs: string;
  isAggregate: boolean;
  isCollapsed: boolean;
  hasChildren: boolean;
  aggStart?: string;
  aggEnd?: string;
  aggCritical?: boolean;
  aggPct?: number;
  aggStatus?: Task["status"];
  aggOwners?: ID[];
}

// Roll up status from a set of leaf tasks.
function rollupStatus(leaves: Task[]): Task["status"] {
  if (leaves.length === 0) return "not_started";
  if (leaves.some((t) => t.status === "blocked")) return "blocked";
  if (leaves.every((t) => t.status === "done")) return "done";
  if (leaves.some((t) => t.status === "in_progress" || t.status === "done")) return "in_progress";
  return "not_started";
}

// Weighted progress (by scheduled duration in days; falls back to 1 day each).
function rollupProgress(
  leaves: Task[],
  durationOf: (id: ID) => number,
): number {
  let totalDur = 0;
  let weighted = 0;
  for (const t of leaves) {
    const d = Math.max(durationOf(t.id), 1);
    totalDur += d;
    weighted += d * (t.progressPct || 0);
  }
  return totalDur > 0 ? Math.round(weighted / totalDur) : 0;
}

// ── Helpers ─────────────────────────────────────────────────
function parseDeps(value: string): Task["dependencies"] {
  if (!value.trim()) return [];
  return value
    .split(/[,;]/)
    .map((part) => {
      const m = part.trim().match(/^([\d.]+)(?:\s*(FS|SS|FF|SF))?(?:\s*([+-]\d+))?$/i);
      if (!m) return null;
      const [, wbs, type, lag] = m;
      return {
        predecessorWbs: wbs,
        type: ((type?.toUpperCase() as DependencyType) || "FS"),
        lagDays: lag ? Number(lag) : 0,
      };
    })
    .filter(Boolean) as Task["dependencies"];
}

function depsToString(deps: Task["dependencies"]): string {
  return deps
    .map((d) => {
      const t = d.type !== "FS" ? d.type : "";
      const l = d.lagDays ? (d.lagDays > 0 ? `+${d.lagDays}` : `${d.lagDays}`) : "";
      return `${d.predecessorWbs}${t ? " " + t : ""}${l ? " " + l : ""}`;
    })
    .join(", ");
}

function statusColor(status: Task["status"] | undefined): string {
  switch (status) {
    case "in_progress": return "var(--accent)";
    case "done":        return "var(--ok)";
    case "blocked":     return "var(--critical)";
    default:            return "var(--text-3, var(--muted))";
  }
}

function formatFullDate(iso: string) {
  // "2026-05-12" -> "12/05/2026"
  const d = fromISO(iso);
  return d.toLocaleDateString("it-IT");
}

function formatShortDate(iso: string) {
  // "2026-05-12" -> "12/05/26"
  const d = fromISO(iso);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

// Parse a typed date string ("12/05/26", "12-05-2026", "12/5") back to ISO.
// Returns null if unparseable. Year defaults to current ISO year, 2-digit yy is 20xx.
function parseTypedDate(input: string, fallbackIso: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?$/);
  if (!m) return null;
  const dd = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  let yy: number;
  if (m[3]) {
    yy = parseInt(m[3], 10);
    if (yy < 100) yy += 2000;
  } else {
    yy = fromISO(fallbackIso).getFullYear();
  }
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return null;
  const d = new Date(yy, mm - 1, dd);
  if (d.getDate() !== dd || d.getMonth() !== mm - 1) return null;
  return toISO(d);
}

// ────────────────────────────────────────────────────────────
//  Component
// ────────────────────────────────────────────────────────────
export function GanttView() {
  const { state, dispatch } = useStore();
  const { settings } = state;
  const orgCtx = useOrgOptional();
  const orgName = orgCtx?.activeOrg?.name ?? null;
  const orgLogoUrl = orgCtx?.activeOrg?.logoUrl ?? null;

  const [zoomId, setZoomId] = usePersistentState<string>("gantt:zoom", "week");
  const zoom = ZOOM_PRESETS.find((z) => z.id === zoomId)!;
  const DAY_PX = zoom.dayPx;

  const [collapsed, setCollapsed] = usePersistentSet("gantt:collapsed");
  const [projectFilter, setProjectFilter] = usePersistentState<string>("gantt:projectFilter", "all");
  const [assigneeFilter, setAssigneeFilter] = usePersistentState<string>("gantt:assigneeFilter", "all");
  const [sidebarPinned, setSidebarPinned] = usePersistentState<boolean>("gantt:sidebarPinned", true);
  const compact = useIsCompact(900);
  const tightZoom = useIsCompact(820);
  const hidePin = useIsCompact(1100);
  const effectivePinned = sidebarPinned && !compact;
  const [ctxMenu, setCtxMenu] = useState<
    | null
    | { x: number; y: number; kind: "task"; taskId: ID }
    | { x: number; y: number; kind: "dep"; successorTaskId: ID; predecessorWbs: string }
  >(null);
  // Task currently being renamed inline. Activated via the context menu's
  // "Rename" item; cleared on commit/cancel/blur.
  const [renameTaskId, setRenameTaskId] = useState<ID | null>(null);
  const [importCsv, setImportCsv] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportCsv(typeof reader.result === "string" ? reader.result : "");
      if (importInputRef.current) importInputRef.current.value = "";
    };
    reader.readAsText(f);
  }

  const startISO = useMemo(
    () => startOfWeek(settings.projectStartDate, settings.weekStart),
    [settings.projectStartDate, settings.weekStart],
  );
  const totalDays = settings.weeksVisible * 7;
  const timelineWidth = totalDays * DAY_PX;
  const today = todayISO();

  const personMap = useMemo(
    () => new Map<ID, Person>(state.people.map((p) => [p.id, p])),
    [state.people],
  );

  // Build rows
  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    const projects = state.projects.filter(
      (p) => projectFilter === "all" || p.id === projectFilter,
    );
    for (const project of projects) {
      const ptasks = state.tasks.filter((t) => t.projectId === project.id);
      if (ptasks.length === 0) {
        // Empty project: still render a header row so the user can add tasks.
        out.push({
          kind: "project",
          key: `proj-${project.id}`,
          project,
          level: 0,
          wbs: "",
          isAggregate: true,
          isCollapsed: false,
          hasChildren: false,
        });
        out.push({
          kind: "addtask",
          key: `add-${project.id}`,
          project,
          level: 1,
          wbs: "",
          isAggregate: false,
          isCollapsed: false,
          hasChildren: false,
        });
        continue;
      }
      const schedule = computeSchedule(ptasks, settings);
      const all = [...schedule.byId.values()];
      if (all.length === 0) continue;

      // Helpers for rollups.
      const childrenByParent = new Map<ID | null, Task[]>();
      for (const t of ptasks) {
        const arr = childrenByParent.get(t.parentId) ?? [];
        arr.push(t);
        childrenByParent.set(t.parentId, arr);
      }
      const isLeaf = (id: ID) => !(childrenByParent.get(id) && childrenByParent.get(id)!.length > 0);
      const collectLeaves = (id: ID | null): Task[] => {
        const direct = childrenByParent.get(id) ?? [];
        const out: Task[] = [];
        for (const c of direct) {
          if (isLeaf(c.id)) out.push(c);
          else out.push(...collectLeaves(c.id));
        }
        return out;
      };
      const durationOf = (id: ID) => schedule.byId.get(id)?.durationDays ?? 1;

      const aggStart = all.reduce(
        (acc, s) => (diffDays(acc, s.startDate) < 0 ? s.startDate : acc),
        all[0].startDate,
      );
      const aggEnd = all.reduce(
        (acc, s) => (diffDays(acc, s.endDate) > 0 ? s.endDate : acc),
        all[0].endDate,
      );
      const projectLeaves = collectLeaves(null);
      const aggPct = rollupProgress(projectLeaves, durationOf);
      const aggStatus = rollupStatus(projectLeaves);
      const collectOwners = (leaves: Task[]): ID[] => {
        const set = new Set<ID>();
        for (const l of leaves) for (const a of l.assigneeIds) set.add(a);
        return [...set];
      };
      const projectAggOwners = collectOwners(projectLeaves);

      const projKey = `proj-${project.id}`;
      const isProjCollapsed = collapsed.has(projKey);
      out.push({
        kind: "project",
        key: projKey,
        project,
        level: 0,
        wbs: "",
        isAggregate: true,
        isCollapsed: isProjCollapsed,
        hasChildren: true,
        aggStart,
        aggEnd,
        aggCritical: all.some((s) => s.isCritical),
        aggPct,
        aggStatus,
        aggOwners: projectAggOwners,
      });
      if (isProjCollapsed) continue;

      for (const node of schedule.ordered) {
        if (
          assigneeFilter !== "all" &&
          node.children.length === 0 &&
          !node.task.assigneeIds.includes(assigneeFilter)
        ) continue;

        let cur = node.task.parentId;
        let hidden = false;
        while (cur) {
          if (collapsed.has(cur)) { hidden = true; break; }
          cur = ptasks.find((t) => t.id === cur)?.parentId ?? null;
        }
        if (hidden) continue;

        const sched = schedule.byId.get(node.task.id);
        if (!sched) continue;
        const hasChildren = node.children.length > 0;
        let rowAggPct: number | undefined;
        let rowAggStatus: Task["status"] | undefined;
        let rowAggOwners: ID[] | undefined;
        if (hasChildren) {
          const leaves = collectLeaves(node.task.id);
          rowAggPct = rollupProgress(leaves, durationOf);
          rowAggStatus = rollupStatus(leaves);
          rowAggOwners = collectOwners(leaves);
        }
        out.push({
          kind: "task",
          key: node.task.id,
          project,
          task: node.task,
          sched,
          level: node.level + 1,
          wbs: node.wbs,
          isAggregate: hasChildren,
          isCollapsed: collapsed.has(node.task.id),
          hasChildren,
          aggPct: rowAggPct,
          aggStatus: rowAggStatus,
          aggOwners: rowAggOwners,
        });
      }
      // "+" add-task row at the end of this project (only if expanded)
      out.push({
        kind: "addtask",
        key: `add-${project.id}`,
        project,
        level: 1,
        wbs: "",
        isAggregate: false,
        isCollapsed: false,
        hasChildren: false,
      });
    }
    return out;
  }, [state.tasks, state.projects, settings, projectFilter, assigneeFilter, collapsed]);

  // Scroll sync
  const headerScrollRef = useRef<HTMLDivElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const leftInnerRef = useRef<HTMLDivElement>(null); // unused after refactor; kept to limit diff
  const workloadScrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // Persist horizontal/vertical scroll across reloads.
  useScrollPersistence(bodyScrollRef, "gantt:body");

  // Link-drag (drag from right dot of one bar onto left dot of another) ──
  const [linkDrag, setLinkDrag] = useState<{
    fromTaskId: ID;
    fromX: number;   // canvas-space (px)
    fromY: number;
    toX: number;
    toY: number;
    overTaskId: ID | null;
  } | null>(null);
  const linkDragRef = useRef<typeof linkDrag>(null);
  linkDragRef.current = linkDrag;
  useEffect(() => {
    const h = headerScrollRef.current;
    const b = bodyScrollRef.current;
    if (!h || !b) return;
    const onBody = () => {
      h.scrollLeft = b.scrollLeft;
      const w = workloadScrollRef.current;
      if (w) w.scrollLeft = b.scrollLeft;
    };
    b.addEventListener("scroll", onBody);
    return () => b.removeEventListener("scroll", onBody);
  }, []);

  // Auto-scroll once to today
  useEffect(() => {
    const b = bodyScrollRef.current;
    if (!b) return;
    const offset = SIDEBAR_W + diffDays(startISO, today) * DAY_PX;
    if (offset > 0) b.scrollLeft = Math.max(0, offset - b.clientWidth / 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function getX(iso: string): number {
    return diffDays(startISO, iso) * DAY_PX;
  }

  function toggleCollapse(key: string) {
    setCollapsed((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key); else n.add(key);
      return n;
    });
  }

  function scrollToToday() {
    const b = bodyScrollRef.current;
    if (!b) return;
    const offset = SIDEBAR_W + diffDays(startISO, today) * DAY_PX;
    b.scrollTo({ left: Math.max(0, offset - b.clientWidth / 3), behavior: "smooth" });
  }

  // Rearrange: push tasks to the right so all dependencies are satisfied.
  // Never moves tasks earlier and never shortens durations. Respects the
  // current project filter (rearranges only the visible projects).
  function rearrangeTasks() {
    const projects = state.projects.filter(
      (p) => projectFilter === "all" || p.id === projectFilter,
    );
    let totalMoved = 0;
    for (const project of projects) {
      const ptasks = state.tasks.filter((t) => t.projectId === project.id);
      const moves = rearrangeProjectTasks(ptasks, settings);
      for (const [id, startDate] of moves) {
        dispatch({
          type: "UPDATE_TASK",
          id,
          patch: { startDate, autoSchedule: false },
        });
        totalMoved++;
      }
    }
    if (totalMoved === 0) {
      console.info("Rearrange: nothing to move; all dependencies are satisfied.");
    }
  }

  function exportFiltered() {
    // Export only what's currently visible given project/assignee filters.
    const projects = state.projects.filter(
      (p) => projectFilter === "all" || p.id === projectFilter,
    );
    const projectIds = new Set(projects.map((p) => p.id));
    let tasks = state.tasks.filter((t) => projectIds.has(t.projectId));
    if (assigneeFilter !== "all") {
      // Keep tasks assigned to this person, plus all their ancestors so the
      // hierarchy stays consistent.
      const taskById = new Map(tasks.map((t) => [t.id, t]));
      const keep = new Set<string>();
      for (const t of tasks) {
        if (t.assigneeIds.includes(assigneeFilter)) {
          keep.add(t.id);
          let cur = t.parentId;
          while (cur) {
            if (keep.has(cur)) break;
            keep.add(cur);
            cur = taskById.get(cur)?.parentId ?? null;
          }
        }
      }
      tasks = tasks.filter((t) => keep.has(t.id));
    }
    const clientIds = new Set(projects.map((p) => p.clientId));
    const clients = state.clients.filter((c) => clientIds.has(c.id));
    const peopleIds = new Set<string>();
    for (const t of tasks) for (const a of t.assigneeIds) peopleIds.add(a);
    const people =
      assigneeFilter !== "all"
        ? state.people.filter((p) => p.id === assigneeFilter || peopleIds.has(p.id))
        : state.people;

    const payload = {
      ...state,
      clients,
      projects,
      tasks,
      people,
      _exportMeta: {
        exportedAt: new Date().toISOString(),
        filters: {
          project: projectFilter === "all" ? null : projects[0]?.name ?? projectFilter,
          assignee: assigneeFilter === "all" ? null : state.people.find((p) => p.id === assigneeFilter)?.name ?? assigneeFilter,
        },
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = projectFilter === "all" ? "all" : (projects[0]?.name ?? "filtered").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    a.href = url;
    a.download = `gantt-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── Header segments ─────────────────────────────────────────
  const months: { label: string; left: number; width: number }[] = [];
  {
    let i = 0;
    while (i < totalDays) {
      const d = fromISO(addDays(startISO, i));
      const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const remain = daysInMonth - d.getDate() + 1;
      const span = Math.min(remain, totalDays - i);
      months.push({
        label: d.toLocaleString(undefined, { month: "long", year: "numeric" }),
        left: i * DAY_PX,
        width: span * DAY_PX,
      });
      i += span;
    }
  }

  const minorTicks: { label: string; left: number; width: number; isToday: boolean; isWeekend: boolean; isFirstOfWeek: boolean }[] = [];
  const midTicks: { label: string; left: number; width: number }[] = [];
  if (zoom.minor === "day") {
    for (let i = 0; i < totalDays; i++) {
      const iso = addDays(startISO, i);
      const d = fromISO(iso);
      const dow = d.getDay(); // 0=Sun..6=Sat
      const wkdIdx = dow === 0 ? 6 : dow - 1;
      minorTicks.push({
        label: String(d.getDate()),
        left: i * DAY_PX,
        width: DAY_PX,
        isToday: iso === today,
        isWeekend: !settings.workingWeekdays[wkdIdx],
        isFirstOfWeek: dow === settings.weekStart,
      });
    }
    for (let i = 0; i < totalDays; i += 7) {
      const iso = addDays(startISO, i);
      const span = Math.min(7, totalDays - i);
      midTicks.push({
        label: isoWeekLabel(iso),
        left: i * DAY_PX,
        width: span * DAY_PX,
      });
    }
  } else {
    for (let i = 0; i < totalDays; i += 7) {
      const iso = addDays(startISO, i);
      minorTicks.push({
        label: isoWeekLabel(iso),
        left: i * DAY_PX,
        width: 7 * DAY_PX,
        isToday: false,
        isWeekend: false,
        isFirstOfWeek: true,
      });
    }
  }
  const hasMid = midTicks.length > 0;

  // ── Bar color helpers ────────────────────────────────────────
  function colorFor(row: Row): string {
    if (!row.task) return row.project.color;
    if (row.task.color) return row.task.color;
    switch (settings.barColorBy) {
      case "project": return row.project.color;
      case "status": {
        const st = STATUS_OPTIONS.find((s) => s.v === row.task!.status);
        return st?.dot || "var(--accent)";
      }
      case "assignee": {
        const a = row.task.assigneeIds[0];
        return (a && personMap.get(a)?.color) || row.project.color;
      }
      default: return "var(--accent)";
    }
  }

  // ── Dependency arrows ────────────────────────────────────────
  const rowIndex = new Map(rows.map((r, i) => [r.key, i]));
  const arrows: {
    d: string;
    critical: boolean;
    violation: boolean;
    warnX?: number;
    warnY?: number;
    successorTaskId: ID;
    predecessorWbs: string;
  }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.kind !== "task" || !r.task || !r.sched) continue;
    for (const dep of r.task.dependencies) {
      const pred = rows.find(
        (rr) => rr.kind === "task" && rr.project.id === r.project.id && rr.wbs === dep.predecessorWbs,
      );
      if (!pred || !pred.sched) continue;
      const predIdx = rowIndex.get(pred.key);
      if (predIdx === undefined) continue;

      // Detect a logical violation: the successor is placed earlier than this
      // dependency would allow (calendar-day approximation, ignores working
      // days but catches all overt overlaps such as drag-to-overlap).
      const lag = dep.lagDays || 0;
      let violation = false;
      switch (dep.type) {
        case "FS":
          violation = diffDays(pred.sched.endDate, r.sched.startDate) <= lag;
          break;
        case "SS":
          violation = diffDays(pred.sched.startDate, r.sched.startDate) < lag;
          break;
        case "FF":
          violation = diffDays(pred.sched.endDate, r.sched.endDate) < lag;
          break;
        case "SF":
          violation = diffDays(pred.sched.startDate, r.sched.endDate) < lag;
          break;
      }

      const rawFromX = (dep.type === "SS" || dep.type === "SF")
        ? getX(pred.sched.startDate)
        : getX(pred.sched.endDate) + DAY_PX;
      const rawToX = (dep.type === "FF" || dep.type === "SF")
        ? getX(r.sched.endDate) + DAY_PX
        : getX(r.sched.startDate);
      // Stop a few pixels short of the target so the arrowhead has a
      // clean horizontal stub before the bar instead of overlapping it.
      const headStub = 6;
      const incomingFromRight = (dep.type === "FF" || dep.type === "SF");
      const fromX = rawFromX;
      const toX = incomingFromRight ? rawToX + headStub : rawToX - headStub;
      const y1 = predIdx * ROW_H + ROW_H / 2;
      const y2 = i * ROW_H + ROW_H / 2;
      const stub = 10;
      const backAnchor = 14;

      // Always approach the target horizontally (so the arrowhead enters straight).
      // For forward deps (toX >= fromX+stub) a simple right-angle elbow works.
      // For backward deps (toX < fromX+stub) route via an anchor a bit before the
      // target's entry side, so the path leaves the source going right, comes back
      // around, then enters the target from the correct side going horizontally.
      let path: string;
      // For backward deps, route the horizontal traversal lane just above the
      // target bar (yLane = y2 - ROW_H/2) instead of just below the source.
      const yLane = y2 - ROW_H / 2;
      // Use the over-target lane also when the target starts on (or near) the
      // same day as the source ends — i.e. there isn't enough horizontal room
      // for a clean forward elbow.
      const minForward = stub + backAnchor; // need room to drop straight in
      if (!incomingFromRight) {
        // Entering target from its left side, going right.
        if (toX >= fromX + minForward) {
          path =
            `M ${fromX} ${y1} ` +
            `L ${fromX + stub} ${y1} ` +
            `L ${fromX + stub} ${y2} ` +
            `L ${toX} ${y2}`;
        } else {
          const ax = toX - backAnchor;
          path =
            `M ${fromX} ${y1} ` +
            `L ${fromX + stub} ${y1} ` +
            `L ${fromX + stub} ${yLane} ` +
            `L ${ax} ${yLane} ` +
            `L ${ax} ${y2} ` +
            `L ${toX} ${y2}`;
        }
      } else {
        // Entering target from its right side, going left.
        if (toX <= fromX - minForward) {
          path =
            `M ${fromX} ${y1} ` +
            `L ${fromX - stub} ${y1} ` +
            `L ${fromX - stub} ${y2} ` +
            `L ${toX} ${y2}`;
        } else {
          const ax = toX + backAnchor;
          path =
            `M ${fromX} ${y1} ` +
            `L ${fromX - stub} ${y1} ` +
            `L ${fromX - stub} ${yLane} ` +
            `L ${ax} ${yLane} ` +
            `L ${ax} ${y2} ` +
            `L ${toX} ${y2}`;
        }
      }
      arrows.push({
        d: path,
        critical: pred.sched.isCritical && r.sched.isCritical,
        violation,
        warnX: violation ? toX : undefined,
        warnY: violation ? y2 : undefined,
        successorTaskId: r.task.id,
        predecessorWbs: dep.predecessorWbs,
      });
    }
  }

  // ── Drag bars to move/resize ─────────────────────────────────
  const dragRef = useRef<{
    taskId: ID;
    mode: "move" | "resize-r" | "resize-l";
    startX: number;
    origStart: string;
    origDuration: number;
  } | null>(null);

  function startDrag(
    e: React.MouseEvent,
    task: Task,
    mode: "move" | "resize-r" | "resize-l",
    schedStart?: string,
  ) {
    e.stopPropagation();
    e.preventDefault();
    // Use the scheduled (visible) startDate as origin so the bar doesn't jump
    // when the task was being auto-scheduled by a dependency.
    const origin = schedStart ?? task.startDate;
    dragRef.current = {
      taskId: task.id,
      mode,
      startX: e.clientX,
      origStart: origin,
      origDuration: task.durationDays,
    };
    const onMove = (ev: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const deltaDays = Math.round((ev.clientX - d.startX) / DAY_PX);
      if (d.mode === "move") {
        dispatch({
          type: "UPDATE_TASK", id: d.taskId,
          patch: { startDate: addDays(d.origStart, deltaDays), autoSchedule: false },
        });
      } else if (d.mode === "resize-r") {
        dispatch({
          type: "UPDATE_TASK", id: d.taskId,
          patch: { durationDays: Math.max(1, d.origDuration + deltaDays), autoSchedule: false },
        });
      } else if (d.mode === "resize-l") {
        const newDur = Math.max(1, d.origDuration - deltaDays);
        const newStart = addDays(d.origStart, d.origDuration - newDur);
        dispatch({
          type: "UPDATE_TASK", id: d.taskId,
          patch: { startDate: newStart, durationDays: newDur, autoSchedule: false },
        });
      }
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // Drag from a bar's right dot to another bar's left dot to create a
  // Finish-to-Start dependency. Coordinates are kept in canvas-space.
  function startLinkDrag(
    e: React.MouseEvent,
    fromTaskId: ID,
    fromX: number,
    fromY: number,
  ) {
    e.stopPropagation();
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    setLinkDrag({ fromTaskId, fromX, fromY, toX: fromX, toY: fromY, overTaskId: null });

    const onMove = (ev: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      // Detect hover on a left-link dot.
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const target = el?.closest("[data-link-target]") as HTMLElement | null;
      const overTaskId = target?.dataset.linkTarget ?? null;
      setLinkDrag((cur) => cur ? { ...cur, toX: x, toY: y, overTaskId: overTaskId as ID | null } : cur);
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const target = el?.closest("[data-link-target]") as HTMLElement | null;
      const targetId = target?.dataset.linkTarget as ID | undefined;
      const drag = linkDragRef.current;
      setLinkDrag(null);
      if (!drag || !targetId || targetId === drag.fromTaskId) return;
      const src = state.tasks.find((tt) => tt.id === drag.fromTaskId);
      const dst = state.tasks.find((tt) => tt.id === targetId);
      if (!src || !dst) return;
      if (src.projectId !== dst.projectId) return; // cross-project not supported
      const srcWbs = wbsByTaskId.get(src.id);
      if (!srcWbs) return;
      // Avoid duplicate dependency
      if (dst.dependencies.some((d) => d.predecessorWbs === srcWbs)) return;
      dispatch({
        type: "UPDATE_TASK",
        id: dst.id,
        patch: {
          dependencies: [...dst.dependencies, { predecessorWbs: srcWbs, type: "FS", lagDays: 0 }],
          autoSchedule: true,
        },
      });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // ── CRUD helpers ────────────────────────────────────────────
  // Resolve task wbs (by walking the project's task tree to find this task's path).
  const wbsByTaskId = useMemo(() => {
    const map = new Map<ID, string>();
    for (const project of state.projects) {
      const ptasks = state.tasks.filter((t) => t.projectId === project.id);
      const sched = computeSchedule(ptasks, settings);
      for (const node of sched.ordered) map.set(node.task.id, node.wbs);
    }
    return map;
  }, [state.tasks, state.projects, settings]);

  function update(id: ID, patch: Partial<Task>) {
    const t = state.tasks.find((tt) => tt.id === id);
    if (t) {
      // Smart-sync between status "done" and progress 100%
      if (patch.status === "done" && patch.progressPct === undefined) {
        patch = { ...patch, progressPct: 100 };
      } else if (patch.progressPct === 100 && patch.status === undefined && t.status !== "done") {
        patch = { ...patch, status: "done" };
      } else if (
        patch.progressPct !== undefined &&
        patch.progressPct < 100 &&
        patch.status === undefined &&
        t.status === "done"
      ) {
        patch = { ...patch, status: "in_progress" };
      } else if (
        patch.status &&
        patch.status !== "done" &&
        patch.progressPct === undefined &&
        t.status === "done" &&
        t.progressPct === 100
      ) {
        patch = { ...patch, progressPct: 99 };
      }
      // Prevent self-dependency
      if (patch.dependencies) {
        const myWbs = wbsByTaskId.get(id);
        if (myWbs) {
          patch.dependencies = patch.dependencies.filter((d) => d.predecessorWbs !== myWbs);
        }
      }
    }
    dispatch({ type: "UPDATE_TASK", id, patch });
  }
  function addRootTask(projectId: ID) {
    const order = state.tasks.filter((t) => t.projectId === projectId && !t.parentId).length;
    const task: Task = {
      id: newId(), projectId, parentId: null, order,
      name: "New task",
      startDate: todayISO(),
      durationDays: 3, effortPct: 100, assigneeIds: [],
      dependencies: [], autoSchedule: false,
      status: "not_started", progressPct: 0, isMilestone: false,
    };
    dispatch({ type: "ADD_TASK", task });
  }
  function depthOf(taskId: ID | null): number {
    let depth = -1;
    let cur: ID | null = taskId;
    const byId = new Map(state.tasks.map((t) => [t.id, t]));
    while (cur) {
      depth++;
      cur = byId.get(cur)?.parentId ?? null;
      if (depth > 50) break; // safety
    }
    return depth; // -1 for null/no task
  }

  function addChildTask(parent: Task) {
    if (depthOf(parent.id) >= MAX_TASK_DEPTH) {
      return;
    }
    const order = state.tasks.filter((t) => t.parentId === parent.id).length;
    const task: Task = {
      id: newId(), projectId: parent.projectId, parentId: parent.id, order,
      name: "New subtask",
      startDate: todayISO(),
      durationDays: 3, effortPct: 100, assigneeIds: [],
      dependencies: [], autoSchedule: false,
      status: "not_started", progressPct: 0, isMilestone: false,
    };
    dispatch({ type: "ADD_TASK", task });
  }
  function deleteTask(t: Task) {
    if (confirm(`Delete "${t.name}" and its subtasks?`)) {
      dispatch({ type: "DELETE_TASK", id: t.id });
    }
  }
  function toggleAssignee(t: Task, personId: ID) {
    const has = t.assigneeIds.includes(personId);
    update(t.id, {
      assigneeIds: has ? t.assigneeIds.filter((a) => a !== personId) : [...t.assigneeIds, personId],
    });
  }

  // ── Row drag&drop (reorder / indent / outdent) ──────────────
  const dragRowRef = useRef<{ key: string; startX: number; projectId?: ID } | null>(null);
  const [dropHint, setDropHint] = useState<{ key: string; pos: "above" | "below" | "child" } | null>(null);

  function onRowDragStart(e: React.DragEvent, row: Row) {
    if (row.kind === "project") {
      dragRowRef.current = { key: row.key, startX: e.clientX, projectId: row.project.id };
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", row.key); } catch { /* noop */ }
      return;
    }
    if (row.kind !== "task" || !row.task) { e.preventDefault(); return; }
    dragRowRef.current = { key: row.key, startX: e.clientX };
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", row.key); } catch { /* noop */ }
  }
  function onRowDragOver(e: React.DragEvent, row: Row) {
    if (!dragRowRef.current) return;
    if (dragRowRef.current.key === row.key) return;
    // Dragging a whole project: only project rows are valid targets.
    if (dragRowRef.current.projectId) {
      if (row.kind !== "project") return;
      e.preventDefault();
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const pos = e.clientY - rect.top < rect.height / 2 ? "above" : "below";
      setDropHint({ key: row.key, pos });
      return;
    }
    e.preventDefault();
    const dx = e.clientX - dragRowRef.current.startX;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const localY = e.clientY - rect.top;
    let pos: "above" | "below" | "child" = localY < rect.height / 2 ? "above" : "below";
    if (dx > 30 && row.kind === "task") pos = "child";
    setDropHint({ key: row.key, pos });
  }
  function onRowDragLeave(_e: React.DragEvent, row: Row) {
    if (dropHint?.key === row.key) setDropHint(null);
  }
  function onRowDrop(e: React.DragEvent, target: Row) {
    if (!dragRowRef.current) return;
    e.preventDefault();
    const dragKey = dragRowRef.current.key;
    const startX = dragRowRef.current.startX;
    const dragProjectId = dragRowRef.current.projectId;
    dragRowRef.current = null;
    setDropHint(null);
    if (target.key === dragKey) return;

    // Reorder whole projects: drop above/below another project row.
    if (dragProjectId) {
      if (target.kind !== "project" || target.project.id === dragProjectId) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const above = e.clientY - rect.top < rect.height / 2;
      const others = state.projects.filter((p) => p.id !== dragProjectId);
      const idx = others.findIndex((p) => p.id === target.project.id);
      if (idx < 0) return;
      dispatch({ type: "REORDER_PROJECT", id: dragProjectId, order: above ? idx : idx + 1 });
      return;
    }

    const dragTask = state.tasks.find((t) => t.id === dragKey);
    if (!dragTask) return;
    const dx = e.clientX - startX;

    if (dx < -30 && dragTask.parentId) {
      const parent = state.tasks.find((t) => t.id === dragTask.parentId);
      const newParentId = parent?.parentId ?? null;
      const newOrder = state.tasks.filter(
        (t) => t.projectId === dragTask.projectId && t.parentId === newParentId,
      ).length;
      dispatch({ type: "REORDER_TASK", id: dragKey, parentId: newParentId, order: newOrder });
      return;
    }

    if (target.kind === "project") {
      const newOrder = state.tasks.filter((t) => t.projectId === target.project.id && !t.parentId).length;
      dispatch({ type: "REORDER_TASK", id: dragKey, parentId: null, order: newOrder });
      return;
    }
    if (!target.task) return;
    const targetTask = target.task;

    if (dx > 30) {
      if (depthOf(targetTask.id) >= MAX_TASK_DEPTH) return;
      const newOrder = state.tasks.filter((t) => t.parentId === targetTask.id).length;
      dispatch({ type: "REORDER_TASK", id: dragKey, parentId: targetTask.id, order: newOrder });
      return;
    }

    // Standard midpoint logic for above/below.
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const above = e.clientY - rect.top < rect.height / 2;
    const siblings = state.tasks
      .filter((t) =>
        t.projectId === targetTask.projectId &&
        t.parentId === targetTask.parentId &&
        t.id !== dragKey,
      )
      .sort((a, b) => a.order - b.order);
    const idx = siblings.findIndex((s) => s.id === targetTask.id);
    const newOrder = above ? Math.max(0, idx) : idx + 1;
    dispatch({ type: "REORDER_TASK", id: dragKey, parentId: targetTask.parentId, order: newOrder });
  }

  // ── Date range label ─────────────────────────────────────────
  const endISO = addDays(startISO, totalDays - 1);
  const rangeLabel = `${formatFullDate(startISO)} – ${formatFullDate(endISO)}`;

  // ── Weekly workload per person ───────────────────────────────
  const weeksCount = Math.ceil(totalDays / 7);
  const weekStarts = useMemo(() => {
    const arr: string[] = [];
    for (let w = 0; w < weeksCount; w++) arr.push(addDays(startISO, w * 7));
    return arr;
  }, [startISO, weeksCount]);

  const workloadMatrix = useMemo(() => {
    const out = new Map<ID, number[]>();
    for (const p of state.people) out.set(p.id, weekStarts.map(() => 0));
    for (const project of state.projects) {
      const ptasks = state.tasks.filter((t) => t.projectId === project.id);
      if (!ptasks.length) continue;
      const sched = computeSchedule(ptasks, settings);
      for (const t of ptasks) {
        if (t.assigneeIds.length === 0) continue;
        const s = sched.byId.get(t.id);
        if (!s || s.isAggregate || t.isMilestone) continue;
        const effort = (t.effortPct || 0) / 100;
        if (effort <= 0) continue;
        const perPerson = effort / t.assigneeIds.length;
        let cur = s.startDate;
        const end = s.endDate;
        while (diffDays(cur, end) >= 0) {
          if (isWorkingDay(cur, settings.workingWeekdays, settings.holidays)) {
            const idx = Math.floor(diffDays(startISO, cur) / 7);
            if (idx >= 0 && idx < weekStarts.length) {
              for (const aid of t.assigneeIds) {
                const arr = out.get(aid);
                if (arr) arr[idx] += perPerson;
              }
            }
          }
          cur = addDays(cur, 1);
        }
      }
    }
    return out;
  }, [state.tasks, state.projects, state.people, settings, startISO, weekStarts]);

  const peopleWithLoad = state.people.filter(
    (p) => assigneeFilter === "all" || p.id === assigneeFilter,
  );

  // ────────────────────────────────────────────────────────────
  // RENDER
  // ────────────────────────────────────────────────────────────
  return (
    <div className="hf-gantt">
      {/* ── Top bar ──────────────────────────── */}
      <div className="hf-topbar">
        <div className="hf-topbar-left">
          {orgName && (
            <>
              <span className="hf-crumb-soft hf-crumb-org">
                <OrgAvatar name={orgName} logoUrl={orgLogoUrl} size={18} />
                <span className="hf-crumb-org-name">{orgName}</span>
              </span>
              <span className="hf-crumb-sep">/</span>
            </>
          )}
          <span className="hf-crumb">
            {projectFilter === "all"
              ? "All projects"
              : state.projects.find((p) => p.id === projectFilter)?.name ?? "—"}
          </span>
        </div>
        <div className="hf-topbar-right">
          <button
            className="hf-btn primary"
            onClick={() => {
              const pid = projectFilter !== "all" ? projectFilter : state.projects[0]?.id;
              if (pid) addRootTask(pid);
            }}
            disabled={state.projects.length === 0}
          >+ New task</button>
        </div>
      </div>

      {/* ── Toolbar ──────────────────────────── */}
      <div className="hf-toolbar">
        {!hidePin && (
          <button
            className={`hf-iconbtn pin-btn ${sidebarPinned ? "active" : ""}`}
            onClick={() => setSidebarPinned((v) => !v)}
            title={sidebarPinned ? "Unpin task panel (scrolls with timeline)" : "Pin task panel (stays in view)"}
            aria-pressed={sidebarPinned}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M9.5 1.5l5 5-2.4.6-2.6 2.6L10 13l-1 1-3-3-3.5 3.5-1-1L5 10l-3-3 1-1 3.3.5L8.9 3.9l.6-2.4z"
                fill="currentColor"
                transform="rotate(45 8 8)"
              />
            </svg>
          </button>
        )}

        <div className="g-segmented">
          {ZOOM_PRESETS.map((z) => (
            <button
              key={z.id}
              className={zoomId === z.id ? "active" : ""}
              onClick={() => setZoomId(z.id)}
              title={z.label}
            >{tightZoom ? z.label.charAt(0) : z.label}</button>
          ))}
        </div>
        <span className="hf-toolbar-sep" />
        {!compact && <span className="hf-range">{rangeLabel}</span>}
        <button className="hf-btn ghost sm" onClick={scrollToToday}>Today</button>

        <div className="hf-toolbar-right">
          <select
            className="hf-select"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="all">All projects</option>
            {state.projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select
            className="hf-select"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
          >
            <option value="all">Anyone</option>
            {state.people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <button
            className={`hf-btn ghost sm icon-only ${settings.showCriticalPath ? "active" : ""}`}
            onClick={() =>
              dispatch({ type: "UPDATE_SETTINGS", patch: { showCriticalPath: !settings.showCriticalPath } })
            }
            title={settings.showCriticalPath ? "Hide critical path" : "Show critical path — highlight the longest dependency chain"}
            aria-label="Toggle critical path"
            aria-pressed={settings.showCriticalPath}
          >
            <IconZap size={14} />
          </button>
          <span className="hf-count">
            {rows.filter((r) => r.kind === "task").length} tasks
          </span>
          <button
            className="hf-btn ghost sm icon-only"
            onClick={rearrangeTasks}
            title="Rearrange — push tasks forward so all dependencies are satisfied (never moves earlier, never shortens)."
            aria-label="Rearrange"
          >
            <IconWand size={14} />
          </button>
          <button
            className="hf-btn ghost sm icon-only"
            onClick={() => importInputRef.current?.click()}
            title="Import — load a Timemator CSV export and turn time entries into tasks."
            aria-label="Import"
          >
            <IconUpload size={14} />
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            onChange={handleImportFile}
          />
          <button
            className="hf-btn ghost sm icon-only"
            onClick={exportFiltered}
            title="Export current view (filtered) as JSON"
            aria-label="Export"
          >
            <IconDownload size={14} />
          </button>
        </div>
      </div>

      {/* ── Header strip ──────────────────────── */}
      <div className="g-header">
        <div className="g-header-right" ref={headerScrollRef}>
          <div className="g-section-stack" style={{ width: SIDEBAR_W + timelineWidth }}>
            <div className={`g-header-left ${effectivePinned ? "is-sticky" : ""}`} style={{ width: SIDEBAR_W }}>
              <div className="g-cell c-handle" />
              <div className="g-cell c-toggle" />
              {COLUMNS.map((c) => (
                <div key={c.key} className={`g-cell c-${c.key}`} style={{ width: c.w }}>{c.label}</div>
              ))}
            </div>
            <div className="g-header-canvas" style={{ width: timelineWidth }}>
              <div className="g-row-major">
                {months.map((m, i) => (
                  <div key={i} className="g-major-cell" style={{ left: m.left, width: m.width }}>
                    {m.label}
                  </div>
                ))}
              </div>
              {hasMid && (
                <div className="g-row-mid">
                  {midTicks.map((t, i) => (
                    <div key={i} className="g-mid-cell" style={{ left: t.left, width: t.width }}>
                      {t.label}
                    </div>
                  ))}
                </div>
              )}
              <div className={`g-row-minor ${hasMid ? "" : "no-mid"}`}>
                {minorTicks.map((t, i) => (
                  <div
                    key={i}
                    className={`g-minor-cell ${t.isWeekend ? "weekend" : ""} ${t.isToday ? "today" : ""}`}
                    style={{ left: t.left, width: t.width }}
                  >
                    {t.label}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Body ─────────────────────────────── */}
      <div className="g-body">
        <div className="g-body-right" ref={bodyScrollRef}>
          <div className="g-section-stack" style={{ width: SIDEBAR_W + timelineWidth, height: rows.length * ROW_H }}>
            <div
              className={`g-body-left ${effectivePinned ? "is-sticky" : ""}`}
              style={{ width: SIDEBAR_W, height: rows.length * ROW_H }}
            >
              <div className="g-left-inner" ref={leftInnerRef} style={{ height: rows.length * ROW_H }}>
                {rows.map((row, i) => (
                  <SidebarRow
                    key={row.key}
                    row={row}
                    i={i}
                    personMap={personMap}
                    state={state}
                    dropHint={dropHint}
                    onDragStart={onRowDragStart}
                    onDragOver={onRowDragOver}
                    onDragLeave={onRowDragLeave}
                    onDrop={onRowDrop}
                    onToggleCollapse={toggleCollapse}
                    onUpdate={update}
                    onAddChild={addChildTask}
                    onAddRoot={addRootTask}
                    onDelete={deleteTask}
                    onToggleAssignee={toggleAssignee}
                    onContextMenuTask={(taskId, x, y) =>
                      setCtxMenu({ kind: "task", taskId, x, y })
                    }
                    renameTaskId={renameTaskId}
                    onCommitRename={() => setRenameTaskId(null)}
                  />
                ))}
              </div>
            </div>

        <div className="g-canvas" ref={canvasRef} style={{ width: timelineWidth, height: rows.length * ROW_H }}>
            {/* Weekend stripes (only when minor=day) */}
            {zoom.minor === "day" && minorTicks.map((t, i) =>
              t.isWeekend ? (
                <div key={`we-${i}`} className="g-weekend-stripe" style={{ left: t.left, width: t.width }} />
              ) : null,
            )}
            {/* Week grid lines */}
            {Array.from({ length: Math.ceil(totalDays / 7) }).map((_, w) => (
              <div key={`wk-${w}`} className="g-week-line" style={{ left: w * 7 * DAY_PX }} />
            ))}

            {/* Today line */}
            {(() => {
              const tx = getX(today);
              if (tx < 0 || tx > timelineWidth) return null;
              return <div className="g-today-line" style={{ left: tx + DAY_PX / 2 }} />;
            })()}

            {/* Row backgrounds (project highlight + hover) */}
            {rows.map((row, i) => (
              <div
                key={`bg-${row.key}`}
                className={`g-row-bg ${row.kind === "project" ? "project" : i % 2 === 1 ? "odd" : ""}`}
                style={{ top: i * ROW_H, height: ROW_H }}
              />
            ))}

            {/* Bars + milestones + summaries */}
            {rows.map((row, i) => {
              if (row.kind === "addtask") return null;
              if (row.kind === "project") {
                if (!row.aggStart || !row.aggEnd) return null;
                const left = getX(row.aggStart);
                const width = (diffDays(row.aggStart, row.aggEnd) + 1) * DAY_PX;
                const projCrit = row.aggCritical && settings.showCriticalPath;
                const sumColor = projCrit ? "var(--critical)" : statusColor(row.aggStatus);
                return (
                  <div key={`bar-${row.key}`} className="g-summary-wrap" style={{ top: i * ROW_H + (ROW_H - 8) / 2, left, width }}>
                    <div
                      className={`g-summary ${projCrit ? "critical" : ""}`}
                      style={{ ['--summary-color' as string]: sumColor }}
                    />
                    <span className="g-summary-meta">
                      {(diffDays(row.aggStart, row.aggEnd) + 1)}d · {row.aggPct ?? 0}%
                    </span>
                  </div>
                );
              }

              const t = row.task!;
              const s = row.sched!;
              const left = getX(s.startDate);
              const isCrit = settings.showCriticalPath && s.isCritical;
              const color = colorFor(row);

              if (t.isMilestone) {
                return (
                  <div
                    key={`bar-${row.key}`}
                    className="g-milestone-wrap"
                    style={{ top: i * ROW_H + (ROW_H - 14) / 2, left: left + DAY_PX / 2 - 7 }}
                    title={`${t.name}\n${s.startDate}`}
                    onMouseDown={(e) => startDrag(e, t, "move", s.startDate)}
                  >
                    <span className={`g-milestone ${isCrit ? "critical" : ""}`} />
                    <span className={`g-milestone-label ${isCrit ? "critical" : ""}`}>{t.name}</span>
                    <div
                      className="g-link-dot left"
                      data-link-target={t.id}
                      title="Drop here to link as predecessor"
                    />
                    <div
                      className="g-link-dot right"
                      title="Drag to link as predecessor"
                      onMouseDown={(e) =>
                        startLinkDrag(
                          e,
                          t.id,
                          left + DAY_PX / 2 + 7,
                          i * ROW_H + ROW_H / 2,
                        )
                      }
                    />
                  </div>
                );
              }

              const width = Math.max((diffDays(s.startDate, s.endDate) + 1) * DAY_PX - 2, 16);

              if (row.isAggregate) {
                const sumColor = isCrit ? "var(--critical)" : statusColor(row.aggStatus);
                return (
                  <div
                    key={`bar-${row.key}`}
                    className={`g-summary ${isCrit ? "critical" : ""}`}
                    style={{ top: i * ROW_H + (ROW_H - 8) / 2, left, width, ['--summary-color' as string]: sumColor }}
                    title={`${t.name}\n${s.startDate} → ${s.endDate}`}
                  />
                );
              }

              return (
                <div
                  key={`bar-${row.key}`}
                  className={`g-bar ${isCrit ? "critical" : ""} status-${t.status} ${
                    t.status !== "done" && diffDays(today, s.endDate) < 0 ? "overdue" : ""
                  }`}
                  style={{ top: i * ROW_H + (ROW_H - 18) / 2, left, width }}
                  title={`${t.name}\n${s.startDate} → ${s.endDate}\n${s.workDays} work-days · float ${s.totalFloat}d${
                    t.status !== "done" && diffDays(today, s.endDate) < 0 ? "\n⚠ Overdue" : ""
                  }`}
                  onMouseDown={(e) => startDrag(e, t, "move", s.startDate)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY, kind: "task", taskId: t.id });
                  }}
                >
                  <div
                    className="g-progress"
                    style={{ width: `${t.progressPct}%`, background: isCrit ? undefined : color }}
                  />
                  <span className="g-bar-label">
                    {t.status !== "done" && diffDays(today, s.endDate) < 0 && (
                      <span className="g-bar-warn" title="Overdue">
                        <IconAlert size={12} />
                      </span>
                    )}
                    <span className="g-bar-name">{t.name}</span>
                    {t.assigneeIds.length > 0 && (
                      <span className="g-bar-avatars">
                        {t.assigneeIds.slice(0, 3).map((aid) => {
                          const p = personMap.get(aid);
                          if (!p) return null;
                          return (
                            <span
                              key={aid}
                              className="g-avatar g-bar-avatar"
                              style={{ background: p.color }}
                              title={p.name}
                            >{p.initials.slice(0, 2)}</span>
                          );
                        })}
                        {t.assigneeIds.length > 3 && (
                          <span
                            className="g-avatar g-bar-avatar more"
                            title={`+${t.assigneeIds.length - 3} more`}
                          >+{t.assigneeIds.length - 3}</span>
                        )}
                      </span>
                    )}
                  </span>
                  <div className="g-resize g-resize-l" onMouseDown={(e) => startDrag(e, t, "resize-l", s.startDate)} />
                  <div className="g-resize g-resize-r" onMouseDown={(e) => startDrag(e, t, "resize-r", s.startDate)} />
                  <div
                    className="g-link-dot left"
                    data-link-target={t.id}
                    title="Drop here to link as predecessor"
                  />
                  <div
                    className="g-link-dot right"
                    title="Drag to link as predecessor"
                    onMouseDown={(e) =>
                      startLinkDrag(
                        e,
                        t.id,
                        left + width,
                        i * ROW_H + ROW_H / 2,
                      )
                    }
                  />
                </div>
              );
            })}

            {/* Dependency arrows */}
            <svg className="g-arrows" width={timelineWidth} height={rows.length * ROW_H}>
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,0 L10,5 L0,10 Z" fill="var(--text-4)" />
                </marker>
                <marker id="arrow-crit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,0 L10,5 L0,10 Z" fill="var(--critical)" />
                </marker>
                <marker id="arrow-warn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,0 L10,5 L0,10 Z" fill="var(--warn, #d49b00)" />
                </marker>
              </defs>
              {arrows.map((a, i) => {
                const stroke = a.violation
                  ? "var(--warn, #d49b00)"
                  : a.critical ? "var(--critical)" : "var(--text-4)";
                const marker = a.violation
                  ? "url(#arrow-warn)"
                  : a.critical ? "url(#arrow-crit)" : "url(#arrow)";
                const onCtx = (ev: React.MouseEvent) => {
                  ev.preventDefault();
                  ev.stopPropagation();
                  setCtxMenu({
                    x: ev.clientX,
                    y: ev.clientY,
                    kind: "dep",
                    successorTaskId: a.successorTaskId,
                    predecessorWbs: a.predecessorWbs,
                  });
                };
                return (
                  <g key={i} className="g-arrow-group" onContextMenu={onCtx}>
                    {/* Wide invisible hit-area to make clicking easy */}
                    <path
                      d={a.d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={10}
                      style={{ cursor: "pointer" }}
                    />
                    <path
                      d={a.d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={a.violation || a.critical ? 1.5 : 1}
                      strokeDasharray={a.violation ? "4 3" : undefined}
                      markerEnd={marker}
                      style={{ pointerEvents: "none" }}
                    />
                    {a.violation && a.warnX !== undefined && a.warnY !== undefined && (
                      <g
                        transform={`translate(${a.warnX - 8}, ${a.warnY - 16})`}
                        className="g-arrow-warn"
                      >
                        <title>Dependency violation: successor overlaps predecessor</title>
                        <circle cx="6" cy="6" r="6" fill="var(--warn, #d49b00)" />
                        <text x="6" y="9" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff">!</text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Temp link line while drag-creating a dependency */}
              {linkDrag && (
                <line
                  x1={linkDrag.fromX}
                  y1={linkDrag.fromY}
                  x2={linkDrag.toX}
                  y2={linkDrag.toY}
                  className={`g-link-temp ${linkDrag.overTaskId ? "valid" : ""}`}
                  strokeDasharray="4 3"
                />
              )}
            </svg>
          </div>
          </div>
        </div>
      </div>

      {/* ── Workload footer ──────────────────── */}
      <div className="hf-workload">
        <div className="hf-workload-right" ref={workloadScrollRef}>
          <div className="g-section-stack" style={{ width: SIDEBAR_W + timelineWidth }}>
            <div className={`hf-workload-left ${effectivePinned ? "is-sticky" : ""}`} style={{ width: SIDEBAR_W }}>
              <div className="hf-workload-title">
                <span>Workload</span>
                <span className="hf-workload-sub">
                  {(settings.workloadUnit ?? "days") === "hours"
                    ? "person-hours / week"
                    : "person-days / week"}
                </span>
              </div>
              <div className="hf-workload-people">
                {peopleWithLoad.map((p) => {
                  const unit = settings.workloadUnit ?? "days";
                  const hpd = settings.hoursPerDay ?? 8;
                  const capLabel = unit === "hours"
                    ? `${(p.weeklyCapacityDays * hpd).toFixed(0)}h`
                    : `${p.weeklyCapacityDays}d`;
                  return (
                    <div className="hf-workload-person" key={p.id}>
                      <span className="g-avatar" style={{ background: p.color }}>{p.initials.slice(0, 2)}</span>
                      <span className="hf-workload-pname">{p.name}</span>
                      <span className="hf-workload-cap">{capLabel}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="hf-workload-canvas" style={{ width: timelineWidth }}>
              {peopleWithLoad.map((p) => {
                const arr = workloadMatrix.get(p.id) ?? [];
                const unit = settings.workloadUnit ?? "days";
                const hpd = settings.hoursPerDay ?? 8;
                const factor = unit === "hours" ? hpd : 1;
                const unitSuffix = unit === "hours" ? "h" : "d";
                return (
                  <div className="hf-workload-row" key={p.id}>
                    {weekStarts.map((ws, i) => {
                      const loadDays = arr[i] ?? 0;
                      const cap = Math.max(p.weeklyCapacityDays, 0.1);
                      const pct = (loadDays / cap) * 100;
                      const cls =
                        pct > 100 ? "over" : pct > settings.overloadThresholdPct ? "warn" : loadDays > 0 ? "ok" : "empty";
                      const loadDisplay = loadDays * factor;
                      const capDisplay = p.weeklyCapacityDays * factor;
                      const decimals = unit === "hours" ? 0 : 1;
                      return (
                        <div
                          key={ws}
                          className={`hf-workload-cell ${cls}`}
                          style={{ left: i * 7 * DAY_PX, width: 7 * DAY_PX }}
                          title={`${p.name} · ${ws}\n${loadDisplay.toFixed(decimals)} / ${capDisplay.toFixed(decimals)}${unitSuffix} (${pct.toFixed(0)}%)`}
                        >
                          <div
                            className="hf-workload-fill"
                            style={{ width: `${Math.min(pct, 100)}%` }}
                          />
                          {loadDays > 0 && (
                            <span className="hf-workload-num">{loadDisplay.toFixed(decimals)}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              {peopleWithLoad.length === 0 && (
                <div className="hf-workload-empty">No people</div>
              )}
            </div>
          </div>
        </div>
      </div>
      {ctxMenu && (
        <>
          <div
            className="g-ctx-overlay"
            onClick={() => setCtxMenu(null)}
            onContextMenu={(e) => { e.preventDefault(); setCtxMenu(null); }}
          />
          <div
            className="g-ctx-menu"
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            {ctxMenu.kind === "task" && (
              <button
                className="g-ctx-item"
                onClick={() => {
                  setRenameTaskId(ctxMenu.taskId);
                  setCtxMenu(null);
                }}
              >
                <IconPencil size={12} /> Rename
              </button>
            )}
            <button
              className="g-ctx-item danger"
              onClick={() => {
                if (ctxMenu.kind === "task") {
                  const t = state.tasks.find((tt) => tt.id === ctxMenu.taskId);
                  if (t) deleteTask(t);
                } else {
                  const succ = state.tasks.find((tt) => tt.id === ctxMenu.successorTaskId);
                  if (succ) {
                    dispatch({
                      type: "UPDATE_TASK",
                      id: succ.id,
                      patch: {
                        dependencies: succ.dependencies.filter(
                          (d) => d.predecessorWbs !== ctxMenu.predecessorWbs,
                        ),
                      },
                    });
                  }
                }
                setCtxMenu(null);
              }}
            >
              <IconX size={12} /> {ctxMenu.kind === "task" ? "Delete task" : "Delete dependency"}
            </button>
          </div>
        </>
      )}
      {importCsv !== null && (
        <TimematorImportModal csvText={importCsv} onClose={() => setImportCsv(null)} />
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────
//  Sidebar Row
// ────────────────────────────────────────────────────────────
interface SidebarRowProps {
  row: Row;
  i: number;
  personMap: Map<ID, Person>;
  state: ReturnType<typeof useStore>["state"];
  dropHint: { key: string; pos: "above" | "below" | "child" } | null;
  onDragStart: (e: React.DragEvent, row: Row) => void;
  onDragOver: (e: React.DragEvent, row: Row) => void;
  onDragLeave: (e: React.DragEvent, row: Row) => void;
  onDrop: (e: React.DragEvent, row: Row) => void;
  onToggleCollapse: (key: string) => void;
  onUpdate: (id: ID, patch: Partial<Task>) => void;
  onAddChild: (parent: Task) => void;
  onAddRoot: (projectId: ID) => void;
  onDelete: (t: Task) => void;
  onToggleAssignee: (t: Task, personId: ID) => void;
  onContextMenuTask: (taskId: ID, x: number, y: number) => void;
  renameTaskId: ID | null;
  onCommitRename: () => void;
}

function SidebarRow({
  row, i, personMap, state, dropHint,
  onDragStart, onDragOver, onDragLeave, onDrop,
  onToggleCollapse, onUpdate, onAddChild, onAddRoot, onDelete, onToggleAssignee,
  onContextMenuTask, renameTaskId, onCommitRename,
}: SidebarRowProps) {
  const isProject = row.kind === "project";
  // Only enable HTML5 drag when the user mouses-down on the grip handle.
  // This prevents the row from being dragged when the user click-drags to
  // select text inside an <input> (Task name, dates, etc.).
  const [dragArmed, setDragArmed] = useState(false);
  if (row.kind === "addtask") {
    return (
      <div
        className="g-name-row g-addtask-row"
        style={{ height: ROW_H, top: i * ROW_H }}
      >
        <div className="g-cell c-handle" />
        <div className="g-cell c-toggle" />
        <div className="g-cell c-wbs" style={{ width: 38 }} />
        <div className="g-cell c-name" style={{ width: 200 }}>
          <button
            type="button"
            className="g-addtask-btn"
            onClick={() => onAddRoot(row.project.id)}
            title="Add new task"
          >
            <span className="g-addtask-plus"><IconPlus size={14} /></span>
            <span className="g-addtask-text">Add task</span>
          </button>
        </div>
      </div>
    );
  }
  const t = row.task;
  const indent = (row.level) * 12;
  const dropCls = dropHint?.key === row.key ? `drop-${dropHint.pos}` : "";
  const isDone = t?.status === "done";
  const pct = isProject ? (row.aggPct ?? 0) : (t?.progressPct ?? 0);
  const isMilestone = !isProject && t?.isMilestone === true;

  return (
    <div
      className={`g-name-row ${isProject ? "project" : ""} ${row.isAggregate ? "aggregate" : ""} ${!isProject && i % 2 === 1 ? "odd" : ""} ${dropCls}`}
      style={{ height: ROW_H, top: i * ROW_H }}
      draggable={dragArmed}
      onDragStart={(e) => onDragStart(e, row)}
      onDragEnd={() => setDragArmed(false)}
      onDragOver={(e) => onDragOver(e, row)}
      onDragLeave={(e) => onDragLeave(e, row)}
      onDrop={(e) => onDrop(e, row)}
    >
      <div
        className="g-cell c-handle"
        onMouseDown={() => setDragArmed(true)}
        onMouseUp={() => setDragArmed(false)}
      >
        <span className="g-grip"><IconGrip size={14} /></span>
      </div>
      <div className="g-cell c-toggle">
        {row.hasChildren ? (
          <button className="g-chev" onClick={() => onToggleCollapse(row.key)}>
            {row.isCollapsed ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />}
          </button>
        ) : t?.isMilestone ? (
          <span className="g-chev"><span className="g-mini-diamond" /></span>
        ) : (
          <span className="g-chev" />
        )}
      </div>
      <div className="g-cell c-wbs" style={{ width: 38 }}>
        {isProject ? (
          <span className="g-swatch" style={{ background: row.project.color }} />
        ) : (
          <span className="g-mono">{row.wbs}</span>
        )}
      </div>

      <div
        className="g-cell c-name"
        style={{ width: 200, paddingLeft: 8 + indent }}
        onContextMenu={
          isProject
            ? undefined
            : (e) => {
                e.preventDefault();
                onContextMenuTask(t!.id, e.clientX, e.clientY);
              }
        }
      >
        {isProject ? (
          <span className="g-name strong" title={row.project.name}>{row.project.name}</span>
        ) : renameTaskId === t!.id ? (
          <RenameInput
            initial={t!.name}
            className={`g-input g-input-name ${isDone ? "done" : ""}`}
            onCommit={(name) => {
              if (name !== t!.name) onUpdate(t!.id, { name });
              onCommitRename();
            }}
            onCancel={onCommitRename}
          />
        ) : (
          <>
            {t && row.sched && t.status !== "done" && diffDays(todayISO(), row.sched.endDate) < 0 && (
              <span className="g-name-warn" title="Overdue">
                <IconAlert size={12} />
              </span>
            )}
            <span
              className={`g-name-display ${isDone ? "done" : ""}`}
              title={t!.name}
            >
              {t!.name}
            </span>
          </>
        )}
      </div>

      <div className="g-cell c-start" style={{ width: 96 }}>
        {!isProject && !row.isAggregate && (
          <DateInput
            value={t!.startDate}
            onCommit={(iso) => onUpdate(t!.id, { startDate: iso, autoSchedule: false })}
          />
        )}
        {row.isAggregate && row.sched && (
          <span className="g-readonly">{formatShortDate(row.sched.startDate)}</span>
        )}
        {isProject && row.aggStart && (
          <span className="g-readonly">{formatShortDate(row.aggStart)}</span>
        )}
      </div>
      <div className="g-cell c-end" style={{ width: 96 }}>
        {!isProject && !row.isAggregate && !isMilestone && (
          <DateInput
            value={row.sched ? row.sched.endDate : t!.startDate}
            onCommit={(iso) => {
              const newDur = Math.max(0, diffDays(t!.startDate, iso) + 1);
              onUpdate(t!.id, { durationDays: newDur, autoSchedule: false });
            }}
          />
        )}
        {row.isAggregate && row.sched && (
          <span className="g-readonly">{formatShortDate(row.sched.endDate)}</span>
        )}
        {isProject && row.aggEnd && (
          <span className="g-readonly">{formatShortDate(row.aggEnd)}</span>
        )}
      </div>
      <div className="g-cell c-dur" style={{ width: 50 }}>
        {!isProject && !row.isAggregate && !isMilestone && (
          <input
            className="g-input g-num"
            type="text"
            inputMode="numeric"
            value={`${t!.durationDays}d`}
            onChange={(e) => {
              const n = Math.max(0, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0);
              onUpdate(t!.id, { durationDays: n });
            }}
            onKeyDown={blurOnEnter}
          />
        )}
        {row.isAggregate && row.sched && (
          <span className="g-readonly g-num-readonly">{row.sched.durationDays}d</span>
        )}
        {isProject && row.aggStart && row.aggEnd && (
          <span className="g-readonly g-num-readonly">{diffDays(row.aggStart, row.aggEnd) + 1}d</span>
        )}
      </div>
      <div className="g-cell c-status" style={{ width: 36 }}>
        {!isProject && !row.isAggregate && !isMilestone && (
          <StatusChip
            status={t!.status}
            onChange={(s) => onUpdate(t!.id, { status: s })}
          />
        )}
        {!isProject && row.isAggregate && row.aggStatus && (
          <span
            className={`g-status-chip g-status-chip-icon-only status-${row.aggStatus} readonly`}
            title={STATUS_OPTIONS.find((o) => o.v === row.aggStatus)?.label}
          >
            <span className="g-status-chip-icon">
              {STATUS_OPTIONS.find((o) => o.v === row.aggStatus)?.icon}
            </span>
          </span>
        )}
        {isProject && row.aggStatus && (
          <span
            className={`g-status-chip g-status-chip-icon-only status-${row.aggStatus} readonly`}
            title={STATUS_OPTIONS.find((o) => o.v === row.aggStatus)?.label}
          >
            <span className="g-status-chip-icon">
              {STATUS_OPTIONS.find((o) => o.v === row.aggStatus)?.icon}
            </span>
          </span>
        )}
      </div>
      <div className="g-cell c-eff" style={{ width: 64 }}>
        {!isProject && !row.isAggregate && !isMilestone && (
          <input
            className="g-input g-num"
            type="text"
            inputMode="numeric"
            value={`${t!.effortPct}%`}
            onChange={(e) => {
              const n = Math.max(0, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0);
              onUpdate(t!.id, { effortPct: n });
            }}
            onKeyDown={blurOnEnter}
          />
        )}
      </div>
      <div className="g-cell c-deps" style={{ width: 64 }}>
        {!isProject && !row.isAggregate && (
          <input
            key={`deps-${t!.id}-${depsToString(t!.dependencies)}`}
            className="g-input"
            type="text"
            title="Predecessors. Format: <WBS>[ FS|SS|FF|SF][ ±lag]. Multiple separated by comma. Example: 1.2 FS+1, 1.3 SS-2"
            defaultValue={depsToString(t!.dependencies)}
            onBlur={(e) => onUpdate(t!.id, { dependencies: parseDeps(e.target.value), autoSchedule: true })}
            onKeyDown={blurOnEnter}
          />
        )}
      </div>

      <div className="g-cell c-progress" style={{ width: 70 }}>
        {!isProject && !row.isAggregate && !isMilestone && (
          <input
            className="g-input g-num"
            type="text"
            inputMode="numeric"
            value={`${t!.progressPct}%`}
            onChange={(e) => {
              const n = Math.min(100, Math.max(0, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0));
              onUpdate(t!.id, { progressPct: n });
            }}
            onKeyDown={blurOnEnter}
          />
        )}
        {!isProject && row.isAggregate && (
          <span className="g-readonly g-num-readonly">{row.aggPct ?? 0}%</span>
        )}
        {isProject && (
          <span className="g-readonly g-num-readonly">{pct}%</span>
        )}
      </div>

      <div className="g-cell c-owner" style={{ width: 76 }}>
        {!isProject && !row.isAggregate && !isMilestone && (
          <AssigneePicker
            people={state.people}
            personMap={personMap}
            assigneeIds={t!.assigneeIds}
            onToggle={(pid) => onToggleAssignee(t!, pid)}
          />
        )}
        {((!isProject && row.isAggregate) || isProject) && row.aggOwners && (
          <span className="g-avatars readonly" title={row.aggOwners.map((id) => personMap.get(id)?.name).filter(Boolean).join(", ")}>
            {row.aggOwners.length === 0 && <span className="g-assn-empty-readonly">—</span>}
            {row.aggOwners.slice(0, 3).map((aid, idx) => {
              const p = personMap.get(aid);
              if (!p) return null;
              return (
                <span
                  key={aid}
                  className="g-avatar"
                  style={{ background: p.color, marginLeft: idx === 0 ? 0 : -5, zIndex: 3 - idx }}
                >{p.initials.slice(0, 2)}</span>
              );
            })}
            {row.aggOwners.length > 3 && (
              <span className="g-avatar more" style={{ marginLeft: -5 }}>+{row.aggOwners.length - 3}</span>
            )}
          </span>
        )}
      </div>

      <div className="g-cell c-actions" style={{ width: 28 }}>
        {isProject ? (
          <button className="g-iconbtn" title="Add task" onClick={() => onAddRoot(row.project.id)}>+</button>
        ) : (
          <RowKebab
            task={t!}
            canAddChild={row.level < 3}
            onAddChild={onAddChild}
            onUpdate={onUpdate}
            onDelete={onDelete}
          />
        )}
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────
//  Assignee picker (portal popover)
// ────────────────────────────────────────────────────────────
function AssigneePicker({
  people,
  personMap,
  assigneeIds,
  onToggle,
}: {
  people: Person[];
  personMap: Map<ID, Person>;
  assigneeIds: ID[];
  onToggle: (personId: ID) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  function toggle() {
    if (open) { setOpen(false); return; }
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const menuW = 220;
      const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, r.right - menuW));
      setPos({ top: r.bottom + 4, left });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!(e.target instanceof Node)) return;
      if (btnRef.current?.contains(e.target)) return;
      const menu = document.querySelector(".g-assn-popover.portal");
      if (menu && menu.contains(e.target)) return;
      setOpen(false);
    };
    const onScroll = () => setOpen(false);
    window.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="g-assn-trigger"
        onClick={(e) => { e.stopPropagation(); toggle(); }}
        title="Assignees"
      >
        {assigneeIds.length === 0 ? (
          <span className="g-assn-empty">+</span>
        ) : (
          <span className="g-avatars">
            {assigneeIds.slice(0, 3).map((aid, idx) => {
              const p = personMap.get(aid);
              if (!p) return null;
              return (
                <span
                  key={aid}
                  className="g-avatar"
                  style={{ background: p.color, marginLeft: idx === 0 ? 0 : -5, zIndex: 3 - idx }}
                  title={p.name}
                >{p.initials.slice(0, 2)}</span>
              );
            })}
            {assigneeIds.length > 3 && (
              <span className="g-avatar more" style={{ marginLeft: -5 }}>+{assigneeIds.length - 3}</span>
            )}
          </span>
        )}
      </button>
      {open && pos && createPortal(
        <div
          className="g-assn-popover portal"
          style={{ position: "fixed", top: pos.top, left: pos.left, width: 220 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {people.map((p) => (
            <label key={p.id} className="g-assn-item">
              <input
                type="checkbox"
                checked={assigneeIds.includes(p.id)}
                onChange={() => onToggle(p.id)}
              />
              <span className="g-avatar" style={{ background: p.color }}>{p.initials.slice(0, 2)}</span>
              <span>{p.name}</span>
            </label>
          ))}
          {people.length === 0 && (
            <div className="g-assn-empty-msg">No people. Add some in People view.</div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

// ────────────────────────────────────────────────────────────
//  Status chip (custom dropdown, chip-styled menu)
// ────────────────────────────────────────────────────────────
function StatusChip({
  status,
  onChange,
}: {
  status: Task["status"];
  onChange: (s: Task["status"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const cur = STATUS_OPTIONS.find((s) => s.v === status) ?? STATUS_OPTIONS[0];

  function toggle() {
    if (open) { setOpen(false); return; }
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 140) });
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!(e.target instanceof Node)) return;
      if (btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onScroll = () => setOpen(false);
    window.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`g-status-chip g-status-chip-icon-only status-${status}`}
        title={cur.label}
        onClick={(e) => { e.stopPropagation(); toggle(); }}
      >
        <span className="g-status-chip-icon">{cur.icon}</span>
      </button>
      {open && pos && createPortal(
        <div
          className="g-status-menu"
          style={{ position: "fixed", top: pos.top, left: pos.left, minWidth: pos.width }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.v}
              type="button"
              className={`g-status-chip status-${opt.v} ${opt.v === status ? "selected" : ""}`}
              onClick={() => { onChange(opt.v); setOpen(false); }}
            >
              <span className="g-status-chip-label">{opt.label}</span>
              {opt.v === status && <span className="g-status-chip-check"><IconCheck size={12} /></span>}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

// ────────────────────────────────────────────────────────────
//  Row kebab menu
// ────────────────────────────────────────────────────────────
function RowKebab({
  task,
  canAddChild,
  onAddChild,
  onUpdate,
  onDelete,
}: {
  task: Task;
  canAddChild: boolean;
  onAddChild: (parent: Task) => void;
  onUpdate: (id: ID, patch: Partial<Task>) => void;
  onDelete: (t: Task) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!(e.target instanceof Node)) return;
      if (btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    window.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", () => setOpen(false), true);
    return () => {
      window.removeEventListener("mousedown", onDoc);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        className="g-iconbtn g-kebab-btn"
        title="Actions"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
      ><IconMore size={14} /></button>
      {open && pos && createPortal(
        <div
          className="g-kebab-menu"
          style={{ position: "fixed", top: pos.top, right: pos.right }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {canAddChild && (
            <button
              onClick={() => { onAddChild(task); setOpen(false); }}
            ><IconPlus size={12} /> Add subtask</button>
          )}
          <button
            onClick={() => {
              onUpdate(task.id, {
                isMilestone: !task.isMilestone,
                durationDays: !task.isMilestone ? 0 : 1,
              });
              setOpen(false);
            }}
          >{task.isMilestone
            ? (<><IconDiamond size={12} /> Unset milestone</>)
            : (<><IconDiamond size={12} /> Mark milestone</>)}</button>
          <button
            className="danger"
            onClick={() => { onDelete(task); setOpen(false); }}
          ><IconX size={12} /> Delete</button>
        </div>,
        document.body,
      )}
    </>
  );
}

function blurOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key === "Enter") {
    e.preventDefault();
    (e.currentTarget as HTMLInputElement).blur();
  }
}

/** Auto-focusing single-line input used by the Gantt sidebar to rename a
 *  task. Commits on Enter or blur, cancels on Escape. */
function RenameInput({
  initial,
  className,
  onCommit,
  onCancel,
}: {
  initial: string;
  className?: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const [val, setVal] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);
  return (
    <input
      ref={ref}
      className={className}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancelledRef.current = true;
          onCancel();
        }
      }}
      onBlur={() => {
        if (cancelledRef.current) return;
        onCommit(val);
      }}
    />
  );
}

// Compact dd/mm/yy text input that maps to/from ISO. Uses a hidden native
// date picker triggered via a small calendar button.
function DateInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (iso: string) => void;
}) {
  const [text, setText] = useState(formatShortDate(value));
  const lastIso = useRef(value);
  const dateRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (value !== lastIso.current) {
      lastIso.current = value;
      setText(formatShortDate(value));
    }
  }, [value]);

  function commit() {
    const parsed = parseTypedDate(text, value);
    if (parsed) {
      lastIso.current = parsed;
      setText(formatShortDate(parsed));
      if (parsed !== value) onCommit(parsed);
    } else {
      // revert to current value
      setText(formatShortDate(value));
    }
  }

  function openPicker() {
    const el = dateRef.current;
    if (!el) return;
    el.value = value;
    // showPicker is supported in modern Chromium-based browsers
    const withPicker = el as HTMLInputElement & { showPicker?: () => void };
    if (typeof withPicker.showPicker === "function") {
      withPicker.showPicker();
    } else {
      el.focus();
      el.click();
    }
  }

  return (
    <span className="g-date-wrap">
      <input
        className="g-input g-input-date"
        type="text"
        inputMode="numeric"
        value={text}
        placeholder="dd/mm/aa"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setText(formatShortDate(value));
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
      />
      <button
        type="button"
        className="g-date-picker-btn"
        title="Pick date"
        onClick={openPicker}
        tabIndex={-1}
      >
        <IconCalendar size={12} />
      </button>
      <input
        ref={dateRef}
        className="g-date-hidden"
        type="date"
        defaultValue={value}
        onChange={(e) => {
          const iso = e.target.value;
          if (iso) {
            lastIso.current = iso;
            setText(formatShortDate(iso));
            onCommit(iso);
          }
        }}
        tabIndex={-1}
        aria-hidden="true"
      />
    </span>
  );
}
