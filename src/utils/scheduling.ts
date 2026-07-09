import type { Task, ID, Settings, Dependency } from "../types";
import { addDays, addWorkingDays, diffDays, networkDays } from "./dates";
import { buildTree, type TaskNode } from "./wbs";

export interface ScheduledTask {
  id: ID;
  wbs: string;
  startDate: string;
  endDate: string; // inclusive last day; equals start for milestones
  durationDays: number;
  workDays: number;
  earlyStart: string;
  earlyFinish: string;
  lateStart: string;
  lateFinish: string;
  totalFloat: number;
  isCritical: boolean;
  isAggregate: boolean;
}

export interface ProjectSchedule {
  byId: Map<ID, ScheduledTask>;
  byWbs: Map<string, ScheduledTask>;
  /** Display-order task nodes (with WBS). */
  ordered: TaskNode[];
  cycle: boolean;
}

function endFromStart(start: string, durationDays: number): string {
  // duration in calendar days. End is inclusive last covered day.
  if (durationDays <= 0) return start;
  return addDays(start, durationDays - 1);
}

export function applyDependency(
  predEnd: string,
  predStart: string,
  dep: Dependency,
  taskDuration: number,
  settings: Settings,
): string {
  // Returns earliest start date for the successor based on this dependency.
  const lag = dep.lagDays || 0;
  const ww = settings.workingWeekdays;
  const hh = settings.holidays;
  const dur = Math.max(taskDuration, 1);
  switch (dep.type) {
    case "FS":
      // succ.start = (lag+1) working days forward from predEnd. With lag=0 this
      // gives the next working day after predEnd, correctly skipping weekends/holidays.
      return addWorkingDays(predEnd, lag + 1, ww, hh);
    case "SS":
      return addWorkingDays(predStart, lag, ww, hh);
    case "FF": {
      // succ.finish = predEnd + lag working days; succ.start = finish - duration + 1 cal.
      const sucFinish = addWorkingDays(predEnd, lag, ww, hh);
      return addDays(sucFinish, -(dur - 1));
    }
    case "SF": {
      const sucFinish = addWorkingDays(predStart, lag, ww, hh);
      return addDays(sucFinish, -(dur - 1));
    }
  }
}

/** Compute schedule (forward pass + backward pass + critical path) for one project. */
export function computeSchedule(
  tasksOfProject: Task[],
  settings: Settings,
): ProjectSchedule {
  const tree = buildTree(tasksOfProject);
  const ordered: TaskNode[] = [];
  (function walk(nodes: TaskNode[]) {
    for (const n of nodes) {
      ordered.push(n);
      walk(n.children);
    }
  })(tree.roots);

  const leafNodes = ordered.filter((n) => n.children.length === 0);
  const byId = new Map<ID, ScheduledTask>();
  const byWbs = new Map<string, ScheduledTask>();

  // Topological sort of leaves by dependencies.
  const indeg = new Map<ID, number>();
  const succs = new Map<ID, ID[]>();
  for (const n of leafNodes) {
    indeg.set(n.task.id, 0);
    succs.set(n.task.id, []);
  }
  let cycle = false;
  // Build dependency edges. When a dep references a parent WBS, treat every
  // descendant leaf as a predecessor — this keeps topo correct; the binding
  // leaf for each dep is decided at apply time (max-finish for FS/FF,
  // min-start for SS/SF).
  for (const n of leafNodes) {
    for (const dep of n.task.dependencies) {
      const pred = tree.byWbs.get(dep.predecessorWbs);
      if (!pred) continue;
      const predLeaves = leavesOf(pred);
      for (const pl of predLeaves) {
        if (pl.task.id === n.task.id) continue;
        indeg.set(n.task.id, (indeg.get(n.task.id) ?? 0) + 1);
        succs.get(pl.task.id)!.push(n.task.id);
      }
    }
  }

  const queue: TaskNode[] = leafNodes.filter((n) => (indeg.get(n.task.id) ?? 0) === 0);
  const topo: TaskNode[] = [];
  const leafById = new Map(leafNodes.map((n) => [n.task.id, n]));
  while (queue.length) {
    const n = queue.shift()!;
    topo.push(n);
    for (const sId of succs.get(n.task.id) ?? []) {
      indeg.set(sId, (indeg.get(sId) ?? 0) - 1);
      if (indeg.get(sId) === 0) queue.push(leafById.get(sId)!);
    }
  }
  if (topo.length !== leafNodes.length) {
    cycle = true;
    // Fall back: schedule remaining without dependencies.
    for (const n of leafNodes) if (!topo.includes(n)) topo.push(n);
  }

  // Forward pass: compute earlyStart/Finish for leaves.
  for (const n of topo) {
    const t = n.task;
    let start = t.startDate;
    if (t.autoSchedule && t.dependencies.length > 0) {
      let earliest: string | null = null;
      for (const dep of t.dependencies) {
        const pred = tree.byWbs.get(dep.predecessorWbs);
        if (!pred) continue;
        const predLeaves = leavesOf(pred).filter((pl) => pl.task.id !== t.id);
        if (predLeaves.length === 0) continue;
        // Aggregate already-scheduled leaves: max finish, min start.
        let predEnd: string | null = null;
        let predStart: string | null = null;
        for (const pl of predLeaves) {
          const ps = byId.get(pl.task.id);
          if (!ps) continue;
          if (predEnd === null || diffDays(predEnd, ps.endDate) > 0) predEnd = ps.endDate;
          if (predStart === null || diffDays(ps.startDate, predStart) > 0) predStart = ps.startDate;
        }
        if (!predEnd || !predStart) continue;
        const candidate = applyDependency(
          predEnd,
          predStart,
          dep,
          Math.max(t.durationDays, 1),
          settings,
        );
        if (earliest === null || diffDays(earliest, candidate) > 0) earliest = candidate;
      }
      if (earliest) start = earliest;
    }
    const end = endFromStart(start, Math.max(t.durationDays, t.isMilestone ? 0 : 1));
    const wd = t.isMilestone
      ? 0
      : networkDays(start, end, settings.workingWeekdays, settings.holidays);
    byId.set(t.id, {
      id: t.id,
      wbs: n.wbs,
      startDate: start,
      endDate: end,
      durationDays: Math.max(t.durationDays, t.isMilestone ? 0 : 1),
      workDays: wd,
      earlyStart: start,
      earlyFinish: end,
      lateStart: start,
      lateFinish: end,
      totalFloat: 0,
      isCritical: false,
      isAggregate: false,
    });
  }

  // Aggregate parents bottom-up.
  const computeAggregate = (n: TaskNode): ScheduledTask => {
    if (n.children.length === 0) return byId.get(n.task.id)!;
    const childScheds = n.children.map(computeAggregate);
    // Earliest start across children.
    const start = childScheds.reduce(
      (acc, c) => (diffDays(acc, c.startDate) < 0 ? c.startDate : acc),
      childScheds[0].startDate,
    );
    // Latest end across children.
    const end = childScheds.reduce(
      (acc, c) => (diffDays(acc, c.endDate) > 0 ? c.endDate : acc),
      childScheds[0].endDate,
    );
    const dur = diffDays(start, end) + 1;
    const wd = childScheds.reduce((s, c) => s + c.workDays, 0);
    const sched: ScheduledTask = {
      id: n.task.id,
      wbs: n.wbs,
      startDate: start,
      endDate: end,
      durationDays: dur,
      workDays: wd,
      earlyStart: start,
      earlyFinish: end,
      lateStart: start,
      lateFinish: end,
      totalFloat: 0,
      isCritical: false,
      isAggregate: true,
    };
    byId.set(n.task.id, sched);
    return sched;
  };
  tree.roots.forEach(computeAggregate);

  // Backward pass on leaves for critical path.
  const projectFinish = leafNodes.reduce((acc, n) => {
    const s = byId.get(n.task.id);
    if (!s) return acc;
    return diffDays(acc, s.endDate) > 0 ? s.endDate : acc;
  }, leafNodes[0] ? byId.get(leafNodes[0].task.id)!.endDate : "1970-01-01");

  const reverseTopo = [...topo].reverse();
  for (const n of reverseTopo) {
    const s = byId.get(n.task.id)!;
    let lateFinish = projectFinish;
    const successors = succs.get(n.task.id) ?? [];
    for (const sId of successors) {
      const succLeaf = leafById.get(sId);
      if (!succLeaf) continue;
      const succSched = byId.get(sId);
      if (!succSched) continue;
      // For each dep of successor that resolves (directly or via parent) to this task,
      // derive the constraint — but only if this leaf is the binding one for that dep.
      for (const dep of succLeaf.task.dependencies) {
        const pred = tree.byWbs.get(dep.predecessorWbs);
        if (!pred) continue;
        const predLeaves = leavesOf(pred).filter((pl) => pl.task.id !== succLeaf.task.id);
        if (!predLeaves.some((pl) => pl.task.id === n.task.id)) continue;
        // Binding test: only the leaf with the relevant extreme date is constrained.
        // FS/FF: latest finish among predLeaves binds. SS/SF: earliest start binds.
        let binding = true;
        if (dep.type === "FS" || dep.type === "FF") {
          let maxEnd = s.endDate;
          for (const pl of predLeaves) {
            const ps = byId.get(pl.task.id);
            if (!ps) continue;
            if (diffDays(maxEnd, ps.endDate) > 0) maxEnd = ps.endDate;
          }
          if (diffDays(s.endDate, maxEnd) !== 0) binding = false;
        } else {
          let minStart = s.startDate;
          for (const pl of predLeaves) {
            const ps = byId.get(pl.task.id);
            if (!ps) continue;
            if (diffDays(ps.startDate, minStart) > 0) minStart = ps.startDate;
          }
          if (diffDays(s.startDate, minStart) !== 0) binding = false;
        }
        if (!binding) continue;
        const lag = dep.lagDays || 0;
        let constraint: string = lateFinish;
        switch (dep.type) {
          case "FS":
            // Inverse of forward FS: pred.lateFinish = succ.lateStart walked back (lag+1) working days.
            constraint = addWorkingDays(
              succSched.lateStart,
              -(lag + 1),
              settings.workingWeekdays,
              settings.holidays,
            );
            break;
          case "SS": {
            // pred.lateStart = succ.lateStart - lag working; pred.lateFinish = pred.lateStart + dur - 1 cal.
            const predLateStart = addWorkingDays(
              succSched.lateStart,
              -lag,
              settings.workingWeekdays,
              settings.holidays,
            );
            constraint = addDays(predLateStart, s.durationDays - 1);
            break;
          }
          case "FF":
            constraint = addWorkingDays(
              succSched.lateFinish,
              -lag,
              settings.workingWeekdays,
              settings.holidays,
            );
            break;
          case "SF": {
            const predLateStart = addWorkingDays(
              succSched.lateFinish,
              -lag,
              settings.workingWeekdays,
              settings.holidays,
            );
            constraint = addDays(predLateStart, s.durationDays - 1);
            break;
          }
        }
        if (diffDays(constraint, lateFinish) > 0) lateFinish = constraint;
      }
    }
    s.lateFinish = lateFinish;
    s.lateStart = addDays(lateFinish, -(s.durationDays - 1));
    s.totalFloat = diffDays(s.endDate, s.lateFinish);
    s.isCritical = s.totalFloat <= 0;
  }

  // Propagate criticality backwards along dependency chains.
  // Rationale: a manually-placed bar may sit before its successor with a gap,
  // producing positive float on the predecessor under strict CPM. Visually we
  // still want the whole logical chain leading to the project finish to be
  // highlighted, so any leaf whose successor is critical is also marked.
  {
    const critical = new Set<ID>();
    for (const n of leafNodes) {
      const s = byId.get(n.task.id);
      if (s?.isCritical) critical.add(n.task.id);
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of leafNodes) {
        for (const dep of n.task.dependencies) {
          const pred = tree.byWbs.get(dep.predecessorWbs);
          if (!pred) continue;
          if (!critical.has(n.task.id)) continue;
          for (const pl of leavesOf(pred)) {
            if (pl.task.id === n.task.id) continue;
            if (!critical.has(pl.task.id)) {
              critical.add(pl.task.id);
              const ps = byId.get(pl.task.id);
              if (ps) ps.isCritical = true;
              changed = true;
            }
          }
        }
      }
    }
  }

  // Mark aggregates critical if any child is critical.
  const markAgg = (n: TaskNode): boolean => {
    if (n.children.length === 0) return byId.get(n.task.id)?.isCritical ?? false;
    let crit = false;
    for (const c of n.children) if (markAgg(c)) crit = true;
    const s = byId.get(n.task.id);
    if (s) s.isCritical = crit;
    return crit;
  };
  tree.roots.forEach(markAgg);

  for (const s of byId.values()) byWbs.set(s.wbs, s);

  return { byId, byWbs, ordered, cycle };
}

function leavesOf(n: TaskNode): TaskNode[] {
  if (n.children.length === 0) return [n];
  const out: TaskNode[] = [];
  for (const c of n.children) out.push(...leavesOf(c));
  return out;
}

/**
 * Push tasks forward until all dependencies are satisfied. Never moves
 * tasks earlier and never shortens durations. Returns a Map of task id ->
 * new startDate for tasks that need to move.
 */
export function rearrangeProjectTasks(
  ptasks: Task[],
  settings: Settings,
): Map<ID, string> {
  const moves = new Map<ID, string>();
  if (ptasks.length === 0) return moves;
  const work = new Map<ID, Task>();
  for (const t of ptasks) work.set(t.id, { ...t });
  const MAX_PASSES = 50;
  let pass = 0;
  let movedAny = true;
  while (movedAny && pass < MAX_PASSES) {
    movedAny = false;
    pass++;
    const sched = computeSchedule(Array.from(work.values()), settings);
    const byWbs = new Map<string, ScheduledTask>();
    for (const [, s] of sched.byId) byWbs.set(s.wbs, s);
    for (const t of work.values()) {
      const s = sched.byId.get(t.id);
      if (!s) continue;
      for (const dep of t.dependencies) {
        const pred = byWbs.get(dep.predecessorWbs);
        if (!pred) continue;
        const lag = dep.lagDays || 0;
        let needs = false;
        switch (dep.type) {
          case "FS": needs = diffDays(pred.endDate, s.startDate) <= lag; break;
          case "SS": needs = diffDays(pred.startDate, s.startDate) < lag; break;
          case "FF": needs = diffDays(pred.endDate, s.endDate) < lag; break;
          case "SF": needs = diffDays(pred.startDate, s.endDate) < lag; break;
        }
        if (!needs) continue;
        const required = applyDependency(
          pred.endDate,
          pred.startDate,
          dep,
          Math.max(t.durationDays, 1),
          settings,
        );
        if (diffDays(t.startDate, required) > 0) {
          const next = work.get(t.id)!;
          work.set(t.id, { ...next, startDate: required });
          movedAny = true;
        }
      }
    }
  }
  for (const orig of ptasks) {
    const w = work.get(orig.id);
    if (!w) continue;
    if (diffDays(orig.startDate, w.startDate) > 0) {
      moves.set(orig.id, w.startDate);
    }
  }
  return moves;
}
