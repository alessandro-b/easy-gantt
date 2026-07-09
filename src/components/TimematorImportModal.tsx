import { useMemo, useState } from "react";
import { useStore, newId } from "../state/store";
import { useAuth } from "../auth";
import {
  parseTimematorCsv,
  groupTimematorRows,
  buildImportPlan,
  applyImportPlan,
  findCurrentPerson,
  type FolderMapping,
  type TaskGroup,
  type TimematorRow,
} from "../utils/timematorImport";
import type { ID } from "../types";
import { IconX } from "./Icons";

const DEFAULT_PROJECT_COLORS = [
  "#4f8cff", "#22b573", "#e36b3a", "#a855f7", "#ec4899", "#14b8a6", "#f59e0b",
];
const pickColor = (seed: number) => DEFAULT_PROJECT_COLORS[seed % DEFAULT_PROJECT_COLORS.length];

const NEW_PROJECT_VALUE = "__new__";
const SKIP_VALUE = "__skip__";

/** Synthetic key used as the "folder" field passed to the import utils,
 *  so each (folder, task) combo can be routed to its own project. */
function groupKey(g: TaskGroup): string {
  return `${g.folder}\x00${g.task}`;
}

export function TimematorImportModal({ csvText, onClose }: { csvText: string; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const groups = useMemo(() => {
    try {
      const rows = parseTimematorCsv(csvText);
      return groupTimematorRows(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return [];
    }
  }, [csvText]);

  // Same parse as above, but keep the raw rows so we can emit time logs.
  const rawRows = useMemo<TimematorRow[]>(() => {
    try {
      return parseTimematorCsv(csvText);
    } catch {
      return [];
    }
  }, [csvText]);

  // Default per-task choice:
  //   - existing project whose name matches the folder (case-insensitive), else
  //   - "create new project" using the folder name (or "Personale" if empty).
  const [taskChoice, setTaskChoice] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const g of groups) {
      const byFolder = state.projects.find(
        (p) => p.name.toLowerCase() === g.folder.toLowerCase().trim(),
      );
      if (byFolder) init[groupKey(g)] = byFolder.id;
      else init[groupKey(g)] = NEW_PROJECT_VALUE;
    }
    return init;
  });
  const [taskNewName, setTaskNewName] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const g of groups) init[groupKey(g)] = g.folder.trim() || "Personale";
    return init;
  });

  // Synthetic groups where each (folder,task) combo gets its own unique
  // "folder" value so that the FolderMapping route is per-task.
  const synthGroups = useMemo<TaskGroup[]>(
    () => groups.map((g) => ({ ...g, folder: groupKey(g) })),
    [groups],
  );

  const mappings: FolderMapping[] = useMemo(() => {
    const out: FolderMapping[] = [];
    for (const g of groups) {
      const k = groupKey(g);
      const choice = taskChoice[k] ?? NEW_PROJECT_VALUE;
      if (choice === SKIP_VALUE) continue;
      if (choice === NEW_PROJECT_VALUE) {
        const name = (taskNewName[k] || "").trim();
        if (!name) continue;
        out.push({ folder: k, projectId: null, newProjectName: name });
      } else {
        out.push({ folder: k, projectId: choice as ID });
      }
    }
    return out;
  }, [groups, taskChoice, taskNewName]);

  const plan = useMemo(
    () => buildImportPlan(state, synthGroups, mappings),
    [state, synthGroups, mappings],
  );

  const stats = useMemo(() => {
    let create = 0, extend = 0, noop = 0;
    for (const it of plan) {
      if (it.action === "create") create++;
      else if (it.action === "extend") extend++;
      else noop++;
    }
    return { create, extend, noop, skipped: groups.length - plan.length };
  }, [plan, groups]);

  function setAllToProject(value: string) {
    setTaskChoice(() => {
      const next: Record<string, string> = {};
      for (const g of groups) next[groupKey(g)] = value;
      return next;
    });
  }

  function confirm() {
    try {
      const me = findCurrentPerson(state.people, user);
      // Bucket the raw rows by the synthetic per-task folder key used in the plan.
      const rowsByGroupFolder = new Map<string, TimematorRow[]>();
      for (const r of rawRows) {
        const key = `${r.folder}\x00${r.task}`;
        const list = rowsByGroupFolder.get(key);
        if (list) list.push(r);
        else rowsByGroupFolder.set(key, [r]);
      }
      const out = applyImportPlan(
        state,
        plan,
        newId,
        pickColor,
        me ? me.id : null,
        rowsByGroupFolder,
      );
      // Dispatch granular actions instead of REPLACE_STATE so each change
      // goes through the audit log and the write-back debounce never gets
      // clobbered by an echo snapshot.
      for (const c of out.newClients) {
        dispatch({ type: "ADD_CLIENT", client: c });
      }
      for (const p of out.newProjects) {
        dispatch({ type: "ADD_PROJECT", project: p });
      }
      for (const t of out.newTasks) {
        dispatch({ type: "ADD_TASK", task: t });
      }
      for (const u of out.taskUpdates) {
        dispatch({ type: "UPDATE_TASK", id: u.id, patch: u.patch });
      }
      if (out.newTimeLogs.length > 0) {
        dispatch({ type: "ADD_TIMELOGS", logs: out.newTimeLogs });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (error) {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-head">
            <h3>Import error</h3>
            <button className="g-iconbtn" onClick={onClose}><IconX size={14} /></button>
          </div>
          <div className="modal-body"><div className="ai-chat-error">{error}</div></div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Import Timemator CSV</h3>
          <button className="g-iconbtn" onClick={onClose}><IconX size={14} /></button>
        </div>

        <div className="modal-body">
          <p className="muted small">
            {groups.length} task{groups.length === 1 ? "" : "s"} found.
            Pick a destination project for each task. Existing tasks with the same
            name will be extended; new ones will be created.
          </p>

          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
            <span className="muted small">Set all to:</span>
            <select
              className="tm-select"
              style={{ width: "auto", maxWidth: 280 }}
              value=""
              onChange={(e) => {
                if (e.target.value) setAllToProject(e.target.value);
                e.target.value = "";
              }}
            >
              <option value="">— choose —</option>
              <option value={NEW_PROJECT_VALUE}>＋ Create new (per task)</option>
              <option value={SKIP_VALUE}>↶ Skip all</option>
              {state.projects.length > 0 && (
                <optgroup label="Existing projects">
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <table className="tm-import-table">
            <thead>
              <tr>
                <th>Folder</th>
                <th>Task</th>
                <th>→ Project</th>
                <th>Range</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const k = groupKey(g);
                const choice = taskChoice[k] ?? NEW_PROJECT_VALUE;
                const item = plan.find((it) => it.group.folder === k);
                return (
                  <tr key={k}>
                    <td className="muted small">
                      {g.folder || <em>(empty)</em>}
                    </td>
                    <td>
                      <span className="tm-task-name" title={g.task}>{g.task}</span>
                      <div style={{ marginTop: 2 }}>
                        <span className={`tm-badge tm-${item?.action ?? "skip"}`}>
                          {item?.action === "create" ? "new" :
                           item?.action === "extend" ? "extend" :
                           item?.action === "noop" ? "= no change" : "skip"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <select
                        className="tm-select"
                        value={choice}
                        onChange={(e) => setTaskChoice((p) => ({ ...p, [k]: e.target.value }))}
                      >
                        <option value={NEW_PROJECT_VALUE}>＋ Create new project…</option>
                        <option value={SKIP_VALUE}>↶ Skip this task</option>
                        <optgroup label="Existing projects">
                          {state.projects.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </optgroup>
                      </select>
                      {choice === NEW_PROJECT_VALUE && (
                        <input
                          type="text"
                          className="tm-input"
                          placeholder="New project name"
                          value={taskNewName[k] ?? ""}
                          onChange={(e) => setTaskNewName((p) => ({ ...p, [k]: e.target.value }))}
                        />
                      )}
                    </td>
                    <td className="muted small">
                      {item ? `${item.finalStartDate} → ${item.finalEndDate}` : `${g.startDate} → ${g.endDate}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="modal-foot">
          <span className="muted small">
            {stats.create} new · {stats.extend} extend · {stats.noop} unchanged
            {stats.skipped > 0 && ` · ${stats.skipped} skipped`}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="hf-btn ghost" onClick={onClose}>Cancel</button>
            <button
              className="hf-btn"
              onClick={confirm}
              disabled={stats.create === 0 && stats.extend === 0}
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
