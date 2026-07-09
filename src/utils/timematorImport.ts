import type { AppState, Project, Task, ID, Person, TimeLog } from "../types";
import { diffDays } from "./dates";

export interface TimematorRow {
  date: string; // ISO yyyy-mm-dd
  folder: string;
  task: string;
  notes: string;
  /** Minutes of tracked time for this row (0 when unknown). */
  durationMinutes: number;
}

/**
 * Parse a Timemator CSV export. Format:
 *   - Separator: `;`
 *   - String fields wrapped in `"..."`. Empty fields appear as `""`.
 *   - Header row required.
 */
export function parseTimematorCsv(text: string): TimematorRow[] {
  const lines = splitCsvLines(text);
  if (lines.length === 0) return [];
  const header = parseCsvLine(lines[0]);
  const idx = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const iDate = idx("date");
  const iFolder = idx("folder");
  const iTask = idx("task");
  const iNotes = idx("notes");
  const iDuration =
    idx("duration") >= 0 ? idx("duration") :
    idx("tracked") >= 0 ? idx("tracked") :
    idx("time") >= 0 ? idx("time") : -1;
  const iStart = idx("start") >= 0 ? idx("start") : idx("from");
  const iEnd = idx("end") >= 0 ? idx("end") : idx("to");
  if (iDate < 0 || iFolder < 0 || iTask < 0) {
    throw new Error(
      "Invalid Timemator CSV: required columns 'date', 'folder', 'task' not found.",
    );
  }
  const rows: TimematorRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cols = parseCsvLine(line);
    const date = (cols[iDate] || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    let minutes = 0;
    if (iDuration >= 0) {
      minutes = parseDurationToMinutes((cols[iDuration] || "").trim());
    }
    if (minutes === 0 && iStart >= 0 && iEnd >= 0) {
      const s = (cols[iStart] || "").trim();
      const e = (cols[iEnd] || "").trim();
      minutes = diffTimeOfDayMinutes(s, e);
    }
    rows.push({
      date,
      folder: (cols[iFolder] || "").trim(),
      task: (cols[iTask] || "").trim(),
      notes: iNotes >= 0 ? (cols[iNotes] || "").trim() : "",
      durationMinutes: Math.max(0, Math.round(minutes)),
    });
  }
  return rows;
}

/** Parse "HH:MM:SS", "H:MM", a bare seconds number (e.g. "1800"), or "1h30m". */
function parseDurationToMinutes(raw: string): number {
  if (!raw) return 0;
  const v = raw.trim();
  const colon = v.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (colon) {
    const h = Number(colon[1]);
    const m = Number(colon[2]);
    const s = colon[3] ? Number(colon[3]) : 0;
    return h * 60 + m + s / 60;
  }
  const hm = v.match(/^(\d+)\s*h\s*(\d+)\s*m?$/i);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const onlyH = v.match(/^(\d+(?:[.,]\d+)?)\s*h$/i);
  if (onlyH) return Number(onlyH[1].replace(",", ".")) * 60;
  const onlyM = v.match(/^(\d+)\s*m$/i);
  if (onlyM) return Number(onlyM[1]);
  const num = Number(v.replace(",", "."));
  if (Number.isFinite(num)) {
    // Heuristic: bare numbers > 100 are seconds, smaller are hours.
    if (num > 100) return num / 60;
    return num * 60;
  }
  return 0;
}

/** Difference between two "HH:MM[:SS]" times of day, in minutes (handles wrap-around). */
function diffTimeOfDayMinutes(start: string, end: string): number {
  const toMin = (t: string): number | null => {
    const m = t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / 60 : 0);
  };
  const s = toMin(start);
  const e = toMin(end);
  if (s == null || e == null) return 0;
  let d = e - s;
  if (d < 0) d += 24 * 60;
  return d;
}

function splitCsvLines(text: string): string[] {
  // Handle \r\n and quoted newlines (rare in Timemator exports but safe).
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      inQuotes = !inQuotes;
      cur += c;
    } else if ((c === "\n" || c === "\r") && !inQuotes) {
      if (cur.length > 0) out.push(cur);
      cur = "";
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else {
      cur += c;
    }
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += c;
      }
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ";") {
        out.push(cur);
        cur = "";
      } else cur += c;
    }
  }
  out.push(cur);
  return out;
}

export interface TaskGroup {
  /** Folder name from CSV (or "" for empty folder). */
  folder: string;
  /** Task name from CSV. */
  task: string;
  startDate: string;
  endDate: string;
  /** Concatenated unique notes, for prefilling task notes. */
  notes: string[];
}

/** Group rows by (folder, task), computing min/max date over each group. */
export function groupTimematorRows(rows: TimematorRow[]): TaskGroup[] {
  const map = new Map<string, TaskGroup>();
  for (const r of rows) {
    if (!r.task) continue;
    const key = `${r.folder}\x00${r.task}`;
    const cur = map.get(key);
    if (!cur) {
      map.set(key, {
        folder: r.folder,
        task: r.task,
        startDate: r.date,
        endDate: r.date,
        notes: r.notes ? [r.notes] : [],
      });
    } else {
      if (r.date < cur.startDate) cur.startDate = r.date;
      if (r.date > cur.endDate) cur.endDate = r.date;
      if (r.notes && !cur.notes.includes(r.notes)) cur.notes.push(r.notes);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.folder !== b.folder) return a.folder.localeCompare(b.folder);
    return a.startDate.localeCompare(b.startDate);
  });
}

/** Distinct folder names appearing in groups (preserves first-seen order). */
export function uniqueFolders(groups: TaskGroup[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of groups) {
    if (!seen.has(g.folder)) {
      seen.add(g.folder);
      out.push(g.folder);
    }
  }
  return out;
}

/** Mapping from CSV folder name → existing project id OR a new project name. */
export interface FolderMapping {
  /** CSV folder name (possibly ""). */
  folder: string;
  /** Resolved project id, or null when we should create a new project. */
  projectId: ID | null;
  /** Used when projectId is null: the name for the new project. */
  newProjectName?: string;
}

export interface ImportPlanItem {
  group: TaskGroup;
  /** Resolved project the task will live under. */
  projectId: ID | null;
  newProjectName?: string;
  /** Existing task id when extending an already-imported task. */
  existingTaskId: ID | null;
  /** Final start/end after merge with existing task (if any). */
  finalStartDate: string;
  finalEndDate: string;
  action: "create" | "extend" | "noop";
}

/** Build a preview plan describing what will be created or extended. */
export function buildImportPlan(
  state: AppState,
  groups: TaskGroup[],
  mappings: FolderMapping[],
): ImportPlanItem[] {
  const mapByFolder = new Map<string, FolderMapping>();
  for (const m of mappings) mapByFolder.set(m.folder, m);
  const out: ImportPlanItem[] = [];
  for (const g of groups) {
    const m = mapByFolder.get(g.folder);
    if (!m) continue; // unmapped → skipped
    const projectId = m.projectId;
    let existing: Task | null = null;
    if (projectId) {
      existing =
        state.tasks.find(
          (t) =>
            t.projectId === projectId &&
            t.name.toLowerCase() === g.task.toLowerCase() &&
            t.parentId === null,
        ) ?? null;
    }
    if (existing) {
      const existingEnd = addDaysIso(existing.startDate, Math.max(existing.durationDays - 1, 0));
      const finalStart = g.startDate < existing.startDate ? g.startDate : existing.startDate;
      const finalEnd = g.endDate > existingEnd ? g.endDate : existingEnd;
      const changed = finalStart !== existing.startDate || finalEnd !== existingEnd;
      out.push({
        group: g,
        projectId,
        newProjectName: m.newProjectName,
        existingTaskId: existing.id,
        finalStartDate: finalStart,
        finalEndDate: finalEnd,
        action: changed ? "extend" : "noop",
      });
    } else {
      out.push({
        group: g,
        projectId,
        newProjectName: m.newProjectName,
        existingTaskId: null,
        finalStartDate: g.startDate,
        finalEndDate: g.endDate,
        action: "create",
      });
    }
  }
  return out;
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Apply the import plan, returning a new AppState. Creates projects when
 * requested, creates new tasks, and extends existing tasks' date ranges.
 *
 * @param assigneePersonId If provided, new tasks will be assigned to this person.
 */
export function applyImportPlan(
  state: AppState,
  plan: ImportPlanItem[],
  newId: () => ID,
  pickProjectColor: (seed: number) => string,
  assigneePersonId?: ID | null,
  rowsByGroupFolder?: Map<string, TimematorRow[]>,
): {
  state: AppState;
  created: number;
  extended: number;
  timeLogsAdded: number;
  newProjects: Project[];
  newClients: { id: ID; name: string }[];
  newTasks: Task[];
  taskUpdates: { id: ID; patch: Partial<Task> }[];
  newTimeLogs: TimeLog[];
} {
  let next = state;
  let created = 0;
  let extended = 0;
  const newProjects: Project[] = [];
  const newClients: { id: ID; name: string }[] = [];
  const newTasks: Task[] = [];
  const taskUpdates: { id: ID; patch: Partial<Task> }[] = [];

  // Pass 1: ensure all required new projects exist; remap items to the resolved id.
  const newProjectByName = new Map<string, ID>();
  for (const item of plan) {
    if (item.projectId) continue;
    const name = item.newProjectName?.trim();
    if (!name) continue;
    if (newProjectByName.has(name.toLowerCase())) continue;
    // Reuse an existing project with matching name (case-insensitive) if any.
    const existing = next.projects.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      newProjectByName.set(name.toLowerCase(), existing.id);
      continue;
    }
    let clientId: ID;
    if (next.clients.length > 0) {
      clientId = next.clients[0].id;
    } else {
      const c = { id: newId(), name: "Default" };
      next = { ...next, clients: [...next.clients, c] };
      newClients.push(c);
      clientId = c.id;
    }
    const p: Project = {
      id: newId(),
      clientId,
      name,
      status: "active",
      priority: 3,
      color: pickProjectColor(next.projects.length),
    };
    next = { ...next, projects: [...next.projects, p] };
    newProjects.push(p);
    newProjectByName.set(name.toLowerCase(), p.id);
  }

  // Pass 2: create or extend tasks. Track the resolved taskId per group so we
  // can attach time logs in pass 3.
  const tasksOut = [...next.tasks];
  const taskIdByGroupFolder = new Map<string, ID>();
  for (const item of plan) {
    let projectId = item.projectId;
    if (!projectId) {
      const name = item.newProjectName?.trim();
      if (name) projectId = newProjectByName.get(name.toLowerCase()) ?? null;
    }
    if (!projectId) continue;

    if ((item.action === "extend" || item.action === "noop") && item.existingTaskId) {
      taskIdByGroupFolder.set(item.group.folder, item.existingTaskId);
      if (item.action === "extend") {
        const idx = tasksOut.findIndex((t) => t.id === item.existingTaskId);
        if (idx < 0) continue;
        const dur = diffDays(item.finalStartDate, item.finalEndDate) + 1;
        const patch: Partial<Task> = {
          startDate: item.finalStartDate,
          durationDays: Math.max(dur, 1),
          autoSchedule: false,
        };
        tasksOut[idx] = { ...tasksOut[idx], ...patch };
        taskUpdates.push({ id: item.existingTaskId, patch });
        extended++;
      }
    } else if (item.action === "create") {
      const siblingsCount = tasksOut.filter(
        (t) => t.projectId === projectId && t.parentId === null,
      ).length;
      const dur = diffDays(item.finalStartDate, item.finalEndDate) + 1;
      const notesStr = item.group.notes.join(" • ");
      const taskId = newId();
      const task: Task = {
        id: taskId,
        projectId,
        parentId: null,
        order: siblingsCount,
        name: item.group.task,
        startDate: item.finalStartDate,
        durationDays: Math.max(dur, 1),
        effortPct: 100,
        assigneeIds: assigneePersonId ? [assigneePersonId] : [],
        dependencies: [],
        autoSchedule: false,
        status: "in_progress",
        progressPct: 0,
        isMilestone: false,
        ...(notesStr ? { notes: notesStr } : {}),
      };
      tasksOut.push(task);
      newTasks.push(task);
      taskIdByGroupFolder.set(item.group.folder, taskId);
      created++;
    }
  }

  // Pass 3: emit time logs for each raw row.
  const existingLogs = next.timeLogs ?? [];
  const existingKeys = new Set(
    existingLogs.map((l) => l.externalKey).filter((k): k is string => Boolean(k)),
  );
  const newLogs: TimeLog[] = [];
  if (rowsByGroupFolder) {
    for (const item of plan) {
      const taskId = taskIdByGroupFolder.get(item.group.folder);
      if (!taskId) continue;
      const rows = rowsByGroupFolder.get(item.group.folder) ?? [];
      for (const row of rows) {
        const key = `${row.date}|${row.folder}|${row.task}`;
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        // Firestore rejects fields explicitly set to `undefined`, so we
        // build the log conditionally and omit empty optional fields.
        const log: TimeLog = {
          id: newId(),
          taskId,
          date: row.date,
          minutes: row.durationMinutes,
          source: "timemator",
          externalKey: key,
        };
        if (row.notes) log.notes = row.notes;
        if (assigneePersonId) log.personId = assigneePersonId;
        newLogs.push(log);
      }
    }
  }

  return {
    state: { ...next, tasks: tasksOut, timeLogs: [...existingLogs, ...newLogs] },
    created,
    extended,
    timeLogsAdded: newLogs.length,
    newProjects,
    newClients,
    newTasks,
    taskUpdates,
    newTimeLogs: newLogs,
  };
}

/** Best-effort match of the current authenticated user to a Person in the workspace. */
export function findCurrentPerson(
  people: Person[],
  user: { displayName?: string | null; email?: string | null } | null,
): Person | null {
  if (!user) return null;
  const display = (user.displayName || "").toLowerCase().trim();
  const local = (user.email || "").split("@")[0].toLowerCase().trim();
  for (const p of people) {
    const n = p.name.toLowerCase().trim();
    if (display && n === display) return p;
    if (local && n === local) return p;
  }
  return null;
}
