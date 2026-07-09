import { useMemo, useState } from "react";
import { useStore } from "../state/store";
import type {
  AuditAction,
  AuditEntityType,
  AuditLogEntry,
} from "../types";

const ENTITY_LABEL: Record<AuditEntityType, string> = {
  client: "Client",
  project: "Project",
  person: "Person",
  task: "Task",
  comment: "Comment",
  timelog: "Time log",
  settings: "Settings",
};

const ACTION_LABEL: Record<AuditAction, string> = {
  create: "Created",
  update: "Updated",
  delete: "Deleted",
  reorder: "Reordered",
};

function formatTs(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleString();
}

function formatValue(v: unknown): string {
  if (v === undefined) return "—";
  if (v === null) return "null";
  if (typeof v === "string") return v.length > 60 ? v.slice(0, 60) + "…" : v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    const s = JSON.stringify(v);
    return s.length > 60 ? s.slice(0, 60) + "…" : s;
  } catch {
    return String(v);
  }
}

function ChangeList({ entry }: { entry: AuditLogEntry }) {
  if (entry.note && (!entry.changes || entry.changes.length === 0)) {
    return <span className="audit-note">{entry.note}</span>;
  }
  if (!entry.changes || entry.changes.length === 0) {
    return <span className="audit-muted">—</span>;
  }
  return (
    <ul className="audit-changes">
      {entry.changes.map((c, i) => (
        <li key={i}>
          <span className="audit-field">{c.field}:</span>{" "}
          <span className="audit-before">{formatValue(c.before)}</span>{" "}
          <span className="audit-arrow">→</span>{" "}
          <span className="audit-after">{formatValue(c.after)}</span>
        </li>
      ))}
    </ul>
  );
}

export function AuditLogView() {
  const { state } = useStore();
  const [entityFilter, setEntityFilter] = useState<AuditEntityType | "all">("all");
  const [actionFilter, setActionFilter] = useState<AuditAction | "all">("all");
  const [actorFilter, setActorFilter] = useState<string>("all");
  const [q, setQ] = useState("");

  // Unique actors that appear in the log, keyed by uid when available
  // (falls back to name). Each option shows the display name.
  const actors = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of state.auditLog) {
      const key = e.actorUid ?? e.actorName ?? "";
      if (!key) continue;
      if (!map.has(key)) map.set(key, e.actorName ?? key);
    }
    return Array.from(map.entries())
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state.auditLog]);

  const entries = useMemo(() => {
    const list = [...state.auditLog].sort((a, b) => b.ts - a.ts);
    const needle = q.trim().toLowerCase();
    return list.filter((e) => {
      if (entityFilter !== "all" && e.entityType !== entityFilter) return false;
      if (actionFilter !== "all" && e.action !== actionFilter) return false;
      if (actorFilter !== "all") {
        const key = e.actorUid ?? e.actorName ?? "";
        if (key !== actorFilter) return false;
      }
      if (needle) {
        const hay = [
          e.entityName ?? "",
          e.actorName ?? "",
          e.note ?? "",
          ...(e.changes ?? []).map((c) => c.field),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [state.auditLog, entityFilter, actionFilter, actorFilter, q]);

  return (
    <div className="audit-view">
      <div className="audit-header">
        <h2>Audit log</h2>
        <span className="audit-count">
          {entries.length} of {state.auditLog.length} entries
        </span>
      </div>

      <div className="audit-toolbar">
        <input
          type="search"
          placeholder="Search name, actor, field…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value as AuditEntityType | "all")}
        >
          <option value="all">All entities</option>
          {(Object.keys(ENTITY_LABEL) as AuditEntityType[]).map((k) => (
            <option key={k} value={k}>{ENTITY_LABEL[k]}</option>
          ))}
        </select>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as AuditAction | "all")}
        >
          <option value="all">All actions</option>
          {(Object.keys(ACTION_LABEL) as AuditAction[]).map((k) => (
            <option key={k} value={k}>{ACTION_LABEL[k]}</option>
          ))}
        </select>
        <select
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
        >
          <option value="all">All actors</option>
          {actors.map((a) => (
            <option key={a.key} value={a.key}>{a.name}</option>
          ))}
        </select>
      </div>

      {entries.length === 0 ? (
        <div className="empty">No audit entries match the current filters.</div>
      ) : (
        <div className="audit-table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Entity</th>
                <th>Name</th>
                <th>Action</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="audit-ts">{formatTs(e.ts)}</td>
                  <td className="audit-actor">{e.actorName ?? <span className="audit-muted">—</span>}</td>
                  <td>{ENTITY_LABEL[e.entityType]}</td>
                  <td className="audit-name">{e.entityName ?? <span className="audit-muted">—</span>}</td>
                  <td>
                    <span className={`audit-action audit-action-${e.action}`}>
                      {ACTION_LABEL[e.action]}
                    </span>
                  </td>
                  <td><ChangeList entry={e} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
