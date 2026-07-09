import type { Task, ID } from "../types";

export interface TaskNode {
  task: Task;
  wbs: string;
  level: number;
  children: TaskNode[];
  childrenIds: ID[];
}

/** Build a WBS-numbered tree of tasks for a single project. */
export function buildTree(tasksOfProject: Task[]): {
  roots: TaskNode[];
  byId: Map<ID, TaskNode>;
  byWbs: Map<string, TaskNode>;
} {
  const byParent = new Map<ID | null, Task[]>();
  for (const t of tasksOfProject) {
    const arr = byParent.get(t.parentId) ?? [];
    arr.push(t);
    byParent.set(t.parentId, arr);
  }
  for (const arr of byParent.values()) arr.sort((a, b) => a.order - b.order);

  const byId = new Map<ID, TaskNode>();
  const byWbs = new Map<string, TaskNode>();

  const build = (parentId: ID | null, prefix: string, level: number): TaskNode[] => {
    const list = byParent.get(parentId) ?? [];
    return list.map((t, i) => {
      const wbs = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
      const children = build(t.id, wbs, level + 1);
      const node: TaskNode = {
        task: t,
        wbs,
        level,
        children,
        childrenIds: children.map((c) => c.task.id),
      };
      byId.set(t.id, node);
      byWbs.set(wbs, node);
      return node;
    });
  };

  const roots = build(null, "", 0);
  return { roots, byId, byWbs };
}

/** Flatten tree in display order, optionally honoring collapsed set. */
export function flattenTree(
  roots: TaskNode[],
  collapsed: Set<ID> = new Set(),
): TaskNode[] {
  const out: TaskNode[] = [];
  const walk = (n: TaskNode) => {
    out.push(n);
    if (!collapsed.has(n.task.id)) n.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
}
