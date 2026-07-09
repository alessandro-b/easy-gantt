import type { AppState, Client, Person, Project, Task, ID, Dependency } from "../types";
import { newId } from "../state/store";
import { buildTree } from "../utils/wbs";
import { rearrangeProjectTasks } from "../utils/scheduling";
import type { AiOperation } from "./gemini";

const DEFAULT_PROJECT_COLORS = [
  "#4f8cff", "#22b573", "#e36b3a", "#a855f7", "#ec4899", "#14b8a6", "#f59e0b",
];

function pickColor(seed: number): string {
  return DEFAULT_PROJECT_COLORS[seed % DEFAULT_PROJECT_COLORS.length];
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function findClientByName(state: AppState, name: string | undefined): Client | undefined {
  if (!name) return undefined;
  return state.clients.find((c) => c.name.toLowerCase() === name.toLowerCase());
}

function findProjectByName(state: AppState, name: string): Project | undefined {
  return state.projects.find((p) => p.name.toLowerCase() === name.toLowerCase());
}

function findTaskByName(
  state: AppState,
  projectId: ID,
  taskName: string,
  startDate?: string,
): Task | undefined {
  const lc = taskName.toLowerCase();
  const matches = state.tasks.filter(
    (t) => t.projectId === projectId && t.name.toLowerCase() === lc,
  );
  if (matches.length <= 1) return matches[0];
  if (startDate) {
    const exact = matches.find((t) => t.startDate === startDate);
    if (exact) return exact;
  }
  // Ambiguous: signal to caller via thrown error containing candidates.
  const list = matches.map((t) => `${t.name} (${t.startDate})`).join(", ");
  throw new Error(
    `Ambiguous task "${taskName}" — ${matches.length} matches: ${list}. Specify taskStartDate.`,
  );
}

function findPersonByName(state: AppState, name: string): Person | undefined {
  return state.people.find((p) => p.name.toLowerCase() === name.toLowerCase());
}

/** Resolve a predecessor task to its WBS, with optional start-date disambiguation. */
function resolvePredecessorWbs(
  state: AppState,
  projectId: ID,
  predecessorName: string,
  predecessorStartDate?: string,
): string | undefined {
  const lc = predecessorName.toLowerCase();
  const projTasks = state.tasks.filter((t) => t.projectId === projectId);
  const matches = projTasks.filter((t) => t.name.toLowerCase() === lc);
  if (matches.length === 0) return undefined;
  let chosen: Task | undefined;
  if (matches.length === 1) {
    chosen = matches[0];
  } else if (predecessorStartDate) {
    chosen = matches.find((t) => t.startDate === predecessorStartDate);
  }
  if (!chosen) {
    const list = matches.map((t) => `${t.name} (${t.startDate})`).join(", ");
    throw new Error(
      `Ambiguous predecessor "${predecessorName}" — ${matches.length} matches: ${list}. Specify predecessorStartDate.`,
    );
  }
  const tree = buildTree(projTasks);
  return tree.byId.get(chosen.id)?.wbs;
}

export interface ApplyResult {
  state: AppState;
  appliedCount: number;
  errors: string[];
}

/**
 * Apply a list of AI operations to a snapshot of the AppState, returning the
 * new state. Operations are processed sequentially so that later operations
 * can reference entities created by earlier ones.
 */
export function applyAiOperations(initial: AppState, ops: AiOperation[]): ApplyResult {
  let state: AppState = initial;
  const errors: string[] = [];
  let applied = 0;

  for (const op of ops) {
    try {
      state = applyOne(state, op);
      applied++;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  return { state, appliedCount: applied, errors };
}

function applyOne(state: AppState, op: AiOperation): AppState {
  switch (op.type) {
    case "create_project": {
      const existing = findProjectByName(state, op.name);
      if (existing) return state; // idempotent
      let clientId: ID;
      const named = findClientByName(state, op.clientName);
      if (named) {
        clientId = named.id;
      } else if (op.clientName) {
        const client: Client = { id: newId(), name: op.clientName };
        state = { ...state, clients: [...state.clients, client] };
        clientId = client.id;
      } else if (state.clients.length > 0) {
        clientId = state.clients[0].id;
      } else {
        const client: Client = { id: newId(), name: "Default" };
        state = { ...state, clients: [...state.clients, client] };
        clientId = client.id;
      }
      const project: Project = {
        id: newId(),
        clientId,
        name: op.name,
        status: "active",
        priority: 3,
        color: op.color ?? pickColor(state.projects.length),
      };
      return { ...state, projects: [...state.projects, project] };
    }

    case "create_person": {
      if (findPersonByName(state, op.name)) return state;
      const person: Person = {
        id: newId(),
        name: op.name,
        initials: initialsOf(op.name),
        role: op.role,
        color: op.color ?? pickColor(state.people.length),
        weeklyCapacityDays: 5,
        offDays: [],
      };
      return { ...state, people: [...state.people, person] };
    }

    case "create_task": {
      const project = findProjectByName(state, op.projectName);
      if (!project) throw new Error(`Project not found: ${op.projectName}`);

      let parentId: ID | null = null;
      if (op.parentTaskName) {
        const parent = findTaskByName(state, project.id, op.parentTaskName);
        if (!parent) throw new Error(`Parent task not found: ${op.parentTaskName}`);
        parentId = parent.id;
      }

      const siblingsCount = state.tasks.filter(
        (t) => t.projectId === project.id && t.parentId === parentId,
      ).length;

      const assigneeIds: ID[] = [];
      for (const an of op.assigneeNames ?? []) {
        const p = findPersonByName(state, an);
        if (p) assigneeIds.push(p.id);
      }

      // Resolve dependencies (by predecessor task name within project) into
      // proper Dependency entries with WBS strings.
      const projTasks = state.tasks.filter((t) => t.projectId === project.id);
      const tree = buildTree(projTasks);
      const wbsByName = new Map<string, string>();
      for (const node of tree.byId.values()) {
        wbsByName.set(node.task.name.toLowerCase(), node.wbs);
      }

      const deps: Dependency[] = [];
      for (const name of op.dependsOn ?? []) {
        const wbs = wbsByName.get(name.toLowerCase());
        if (wbs) deps.push({ predecessorWbs: wbs, type: "FS", lagDays: 0 });
      }
      for (const d of op.dependencies ?? []) {
        const wbs = wbsByName.get(d.predecessorName.toLowerCase());
        if (wbs) {
          deps.push({
            predecessorWbs: wbs,
            type: d.type ?? "FS",
            lagDays: typeof d.lagDays === "number" ? d.lagDays : 0,
          });
        }
      }

      const isMilestone = op.isMilestone === true || op.durationDays === 0;
      const startDate = op.startDate ?? state.settings.projectStartDate;
      const durationDays = isMilestone ? 0 : Math.max(1, op.durationDays ?? 1);

      const task: Task = {
        id: newId(),
        projectId: project.id,
        parentId,
        order: siblingsCount,
        name: op.name,
        startDate,
        durationDays,
        effortPct: typeof op.effortPct === "number" ? op.effortPct : 100,
        assigneeIds,
        dependencies: deps,
        autoSchedule: deps.length > 0,
        status: op.status ?? "not_started",
        progressPct: typeof op.progressPct === "number" ? op.progressPct : 0,
        isMilestone,
      };
      return { ...state, tasks: [...state.tasks, task] };
    }

    case "update_task": {
      const project = findProjectByName(state, op.projectName);
      if (!project) throw new Error(`Project not found: ${op.projectName}`);
      const task = findTaskByName(state, project.id, op.taskName, op.taskStartDate);
      if (!task) throw new Error(`Task not found: ${op.taskName}`);
      const allowed: (keyof Task)[] = [
        "name", "startDate", "durationDays", "isMilestone",
        "status", "progressPct", "effortPct",
      ];
      const patch: Partial<Task> = {};
      for (const k of allowed) {
        if (k in op.patch) (patch as Record<string, unknown>)[k] = op.patch[k];
      }
      // If the user (via AI) is explicitly setting a date or duration, treat
      // it as a manual override so the scheduler doesn't re-snap the bar to
      // the dependency-driven position.
      if ("startDate" in patch || "durationDays" in patch) {
        patch.autoSchedule = false;
      }

      // Dependency edits: replace, add, or remove predecessors by name.
      // Recognized keys (in patch or top-level on op): dependsOn (FS, lag 0),
      // dependencies (full FS/SS/FF/SF list), addDependsOn, addDependencies,
      // removeDependsOn (predecessor names).
      type DepSpec = { predecessorName: string; predecessorStartDate?: string; type?: "FS"|"SS"|"FF"|"SF"; lagDays?: number };
      const opAny = op as unknown as Record<string, unknown>;
      const patchAny = op.patch as Record<string, unknown>;
      const pickArr = <T,>(k: string): T[] | undefined => {
        const v = (k in patchAny ? patchAny[k] : opAny[k]) as unknown;
        return Array.isArray(v) ? (v as T[]) : undefined;
      };
      const replaceDependsOn = pickArr<string>("dependsOn");
      const replaceDependencies = pickArr<DepSpec>("dependencies");
      const addDependsOn = pickArr<string>("addDependsOn");
      const addDependencies = pickArr<DepSpec>("addDependencies");
      const removeDependsOn = pickArr<string>("removeDependsOn");

      const hasDepEdit =
        replaceDependsOn !== undefined ||
        replaceDependencies !== undefined ||
        addDependsOn !== undefined ||
        addDependencies !== undefined ||
        removeDependsOn !== undefined;

      if (hasDepEdit) {
        const projTasks = state.tasks.filter((t) => t.projectId === project.id);
        const tree = buildTree(projTasks);
        const nameByWbs = new Map<string, string>();
        for (const n of tree.byId.values()) {
          nameByWbs.set(n.wbs, n.task.name.toLowerCase());
        }

        let next: Dependency[] =
          replaceDependsOn !== undefined || replaceDependencies !== undefined
            ? []
            : [...task.dependencies];

        if (replaceDependsOn) {
          for (const nm of replaceDependsOn) {
            const wbs = resolvePredecessorWbs(state, project.id, nm);
            if (wbs) next.push({ predecessorWbs: wbs, type: "FS", lagDays: 0 });
          }
        }
        if (replaceDependencies) {
          for (const d of replaceDependencies) {
            const wbs = resolvePredecessorWbs(state, project.id, d.predecessorName, d.predecessorStartDate);
            if (wbs) next.push({ predecessorWbs: wbs, type: d.type ?? "FS", lagDays: d.lagDays ?? 0 });
          }
        }
        if (addDependsOn) {
          for (const nm of addDependsOn) {
            const wbs = resolvePredecessorWbs(state, project.id, nm);
            if (wbs && !next.some((d) => d.predecessorWbs === wbs && d.type === "FS")) {
              next.push({ predecessorWbs: wbs, type: "FS", lagDays: 0 });
            }
          }
        }
        if (addDependencies) {
          for (const d of addDependencies) {
            const wbs = resolvePredecessorWbs(state, project.id, d.predecessorName, d.predecessorStartDate);
            if (!wbs) continue;
            const t = d.type ?? "FS";
            const lag = d.lagDays ?? 0;
            if (!next.some((x) => x.predecessorWbs === wbs && x.type === t && x.lagDays === lag)) {
              next.push({ predecessorWbs: wbs, type: t, lagDays: lag });
            }
          }
        }
        if (removeDependsOn) {
          const lcs = new Set(removeDependsOn.map((n) => n.toLowerCase()));
          next = next.filter((d) => {
            const nm = nameByWbs.get(d.predecessorWbs);
            return !nm || !lcs.has(nm);
          });
        }

        patch.dependencies = next;
        // When deps are (re)introduced, allow scheduler to honor them.
        if (next.length > 0 && !("startDate" in patch) && !("durationDays" in patch)) {
          patch.autoSchedule = true;
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((t) => (t.id === task.id ? { ...t, ...patch } : t)),
      };
    }

    case "delete_task": {
      const project = findProjectByName(state, op.projectName);
      if (!project) throw new Error(`Project not found: ${op.projectName}`);
      const task = findTaskByName(state, project.id, op.taskName, op.taskStartDate);
      if (!task) throw new Error(`Task not found: ${op.taskName}`);
      const toDelete = new Set<ID>([task.id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const t of state.tasks) {
          if (t.parentId && toDelete.has(t.parentId) && !toDelete.has(t.id)) {
            toDelete.add(t.id);
            changed = true;
          }
        }
      }
      return { ...state, tasks: state.tasks.filter((t) => !toDelete.has(t.id)) };
    }

    case "rearrange": {
      const targetProjects = op.projectName
        ? state.projects.filter((p) => p.name.toLowerCase() === op.projectName!.toLowerCase())
        : state.projects;
      if (op.projectName && targetProjects.length === 0) {
        throw new Error(`Project not found: ${op.projectName}`);
      }
      const allMoves = new Map<ID, string>();
      for (const project of targetProjects) {
        const ptasks = state.tasks.filter((t) => t.projectId === project.id);
        const moves = rearrangeProjectTasks(ptasks, state.settings);
        for (const [id, sd] of moves) allMoves.set(id, sd);
      }
      if (allMoves.size === 0) return state;
      return {
        ...state,
        tasks: state.tasks.map((t) =>
          allMoves.has(t.id)
            ? { ...t, startDate: allMoves.get(t.id)!, autoSchedule: false }
            : t,
        ),
      };
    }

    case "update_settings": {
      const allowed: string[] = ["projectStartDate", "weeksVisible", "overloadThresholdPct"];
      const patch: Partial<AppState["settings"]> = {};
      for (const k of allowed) {
        if (k in op.patch) (patch as Record<string, unknown>)[k] = op.patch[k];
      }
      return { ...state, settings: { ...state.settings, ...patch } };
    }
  }
}

/**
 * Build a compact snapshot of the current state for the model. Avoid sending
 * the whole task list when it's huge — cap it to keep prompts cheap.
 */
export function summarizeStateForPrompt(
  state: AppState,
  todayIso: string,
  currentUser?: { email?: string | null; displayName?: string | null } | null,
): string {
  const personNameById = new Map(state.people.map((p) => [p.id, p.name]));
  const clientNameById = new Map(state.clients.map((c) => [c.id, c.name]));
  // Pre-bucket comments and time logs by task so each project's tasks can
  // carry their conversation history and tracked hours into the prompt.
  const commentsByTask = new Map<ID, typeof state.comments>();
  for (const c of state.comments ?? []) {
    const arr = commentsByTask.get(c.taskId);
    if (arr) arr.push(c);
    else commentsByTask.set(c.taskId, [c]);
  }
  const logsByTask = new Map<ID, { minutes: number; entries: number }>();
  for (const l of state.timeLogs ?? []) {
    const cur = logsByTask.get(l.taskId);
    if (cur) {
      cur.minutes += l.minutes;
      cur.entries += 1;
    } else {
      logsByTask.set(l.taskId, { minutes: l.minutes, entries: 1 });
    }
  }
  const clients = state.clients.map((c) => c.name);
  const projects = state.projects.map((p) => {
    const tasks = state.tasks
      .filter((t) => t.projectId === p.id)
      .slice(0, 120)
      .map((t) => {
        const tComments = (commentsByTask.get(t.id) ?? [])
          .slice(-10) // last 10 comments per task to bound context size
          .map((c) => ({
            by: c.authorName,
            at: new Date(c.createdAt).toISOString().slice(0, 16).replace("T", " "),
            text: c.text,
          }));
        const log = logsByTask.get(t.id);
        return {
          name: t.name,
          parent: t.parentId
            ? state.tasks.find((x) => x.id === t.parentId)?.name ?? null
            : null,
          start: t.startDate,
          days: t.durationDays,
          milestone: t.isMilestone,
          status: t.status,
          progress: t.progressPct,
          effortPct: t.effortPct,
          assignees: t.assigneeIds
            .map((id) => personNameById.get(id))
            .filter((x): x is string => Boolean(x)),
          ...(log ? { trackedHours: +(log.minutes / 60).toFixed(2), trackedEntries: log.entries } : {}),
          ...(tComments.length ? { comments: tComments } : {}),
        };
      });
    return {
      name: p.name,
      client: clientNameById.get(p.clientId) ?? null,
      color: p.color,
      status: p.status,
      tasks,
    };
  });
  const people = state.people.map((p) => ({
    name: p.name,
    role: p.role,
    weeklyCapacityDays: p.weeklyCapacityDays,
  }));
  // Best-effort match between auth user and a Person in the workspace,
  // so the model knows "who is asking".
  let matchedPersonName: string | null = null;
  if (currentUser) {
    const dn = (currentUser.displayName ?? "").trim().toLowerCase();
    const emailLocal = (currentUser.email ?? "").split("@")[0]?.toLowerCase() ?? "";
    for (const p of state.people) {
      const pn = p.name.trim().toLowerCase();
      if (pn && (pn === dn || (emailLocal && pn === emailLocal))) {
        matchedPersonName = p.name;
        break;
      }
    }
  }
  return JSON.stringify({
    today: todayIso,
    currentUser: currentUser
      ? {
          email: currentUser.email ?? null,
          displayName: currentUser.displayName ?? null,
          matchedPersonName,
        }
      : null,
    settings: {
      projectStartDate: state.settings.projectStartDate,
      weeksVisible: state.settings.weeksVisible,
    },
    clients,
    people,
    projects,
  });
}
