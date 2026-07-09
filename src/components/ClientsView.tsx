import { useMemo, useState } from "react";
import { useStore, newId } from "../state/store";
import type { Client, Project } from "../types";
import { IconPlus, IconX, IconChevronDown, IconChevronRight } from "./Icons";
import { InlineEdit } from "./InlineEdit";

const COLORS = ["#5b6cff", "#22b573", "#e36b3a", "#9c5ddb", "#e94c4c", "#34c082", "#f6c85f", "#5cb1c9"];

const STATUS_LABEL: Record<Project["status"], string> = {
  active: "Active",
  paused: "Paused",
  closed: "Closed",
};

export function ClientsView() {
  const { state, dispatch } = useStore();
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const tasksByProject = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of state.tasks) m.set(t.projectId, (m.get(t.projectId) ?? 0) + 1);
    return m;
  }, [state.tasks]);

  const filteredClients = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return state.clients;
    return state.clients.filter((c) => {
      if (c.name.toLowerCase().includes(q)) return true;
      if ((c.contact ?? "").toLowerCase().includes(q)) return true;
      return state.projects.some((p) => p.clientId === c.id && p.name.toLowerCase().includes(q));
    });
  }, [state.clients, state.projects, query]);

  function addClient() {
    const c: Client = { id: newId(), name: "New client" };
    dispatch({ type: "ADD_CLIENT", client: c });
  }

  function addProject(clientId: string) {
    const idx = state.projects.length;
    const p: Project = {
      id: newId(),
      clientId,
      name: "New project",
      status: "active",
      priority: 3,
      color: COLORS[idx % COLORS.length],
    };
    dispatch({ type: "ADD_PROJECT", project: p });
  }

  function toggle(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="entity-page">
      <div className="entity-header">
        <div>
          <h2>Clients</h2>
          <p className="entity-sub">
            {state.clients.length} {state.clients.length === 1 ? "client" : "clients"} ·{" "}
            {state.projects.length} {state.projects.length === 1 ? "project" : "projects"}
          </p>
        </div>
        <div className="entity-actions">
          <input
            className="entity-search"
            placeholder="Search clients or projects…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="settings-grid">
        <section className="settings-card">
          <h3 className="settings-card-title">Clients &amp; projects</h3>
          <p className="settings-card-sub">
            All your clients and the projects assigned to them. Expand a client to manage its projects.
          </p>

          <div className="settings-card-body">
            <div className="org-list">
              {filteredClients.map((c) => {
                const projects = state.projects.filter((p) => p.clientId === c.id);
                const isCollapsed = collapsed.has(c.id);
                return (
                  <div key={c.id} className="client-block">
                    <div className="org-list-item client-row">
                      <button
                        className="ghost icon-btn"
                        onClick={() => toggle(c.id)}
                        title={isCollapsed ? "Expand" : "Collapse"}
                      >
                        {isCollapsed ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />}
                      </button>

                      <div className="person-fields">
                        <InlineEdit
                          className="person-name"
                          inputClassName="person-name"
                          value={c.name}
                          placeholder="Client name"
                          onSubmit={(name) =>
                            dispatch({ type: "UPDATE_CLIENT", id: c.id, patch: { name } })
                          }
                        />
                        <InlineEdit
                          className="person-role"
                          inputClassName="person-role"
                          value={c.contact ?? ""}
                          placeholder="Contact"
                          onSubmit={(contact) =>
                            dispatch({ type: "UPDATE_CLIENT", id: c.id, patch: { contact } })
                          }
                        />
                      </div>

                      <span className="badge badge-muted">
                        {projects.length} {projects.length === 1 ? "project" : "projects"}
                      </span>

                      <button
                        className="ghost icon-btn"
                        onClick={() => addProject(c.id)}
                        title="Add project"
                      >
                        <IconPlus size={14} />
                      </button>
                      <button
                        className="ghost icon-btn"
                        title="Delete client"
                        onClick={() => {
                          if (confirm(`Delete ${c.name} and all its projects/tasks?`))
                            dispatch({ type: "DELETE_CLIENT", id: c.id });
                        }}
                      >
                        <IconX size={14} />
                      </button>
                    </div>

                    {!isCollapsed && (
                      <div className="project-list">
                        {projects.length === 0 && (
                          <div className="entity-empty subtle">No projects yet.</div>
                        )}
                        {projects.map((p) => {
                          const taskCount = tasksByProject.get(p.id) ?? 0;
                          return (
                            <div key={p.id} className="org-list-item project-row">
                              <label
                                className="account-avatar small person-avatar"
                                style={{ background: p.color }}
                                title="Click to change project color"
                              >
                                <input
                                  type="color"
                                  value={p.color}
                                  onChange={(e) =>
                                    dispatch({ type: "UPDATE_PROJECT", id: p.id, patch: { color: e.target.value } })
                                  }
                                  aria-label="Project color"
                                />
                              </label>

                              <InlineEdit
                                className="person-name"
                                inputClassName="person-name"
                                value={p.name}
                                placeholder="Project name"
                                onSubmit={(name) =>
                                  dispatch({ type: "UPDATE_PROJECT", id: p.id, patch: { name } })
                                }
                              />

                              <select
                                value={p.status}
                                onChange={(e) =>
                                  dispatch({
                                    type: "UPDATE_PROJECT",
                                    id: p.id,
                                    patch: { status: e.target.value as Project["status"] },
                                  })
                                }
                              >
                                <option value="active">{STATUS_LABEL.active}</option>
                                <option value="paused">{STATUS_LABEL.paused}</option>
                                <option value="closed">{STATUS_LABEL.closed}</option>
                              </select>

                              <div className="person-capacity" title="Priority (1-5)">
                                <input
                                  type="number"
                                  min={1}
                                  max={5}
                                  value={p.priority}
                                  onChange={(e) =>
                                    dispatch({
                                      type: "UPDATE_PROJECT",
                                      id: p.id,
                                      patch: { priority: Number(e.target.value) },
                                    })
                                  }
                                />
                                <span>P</span>
                              </div>

                              <span className="badge badge-muted">
                                {taskCount} {taskCount === 1 ? "task" : "tasks"}
                              </span>

                              <button
                                className="ghost icon-btn"
                                title="Delete project"
                                onClick={() => {
                                  if (confirm(`Delete ${p.name} and its tasks?`))
                                    dispatch({ type: "DELETE_PROJECT", id: p.id });
                                }}
                              >
                                <IconX size={14} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredClients.length === 0 && query && (
                <div className="entity-empty subtle">No clients match your search.</div>
              )}

              <button type="button" className="org-list-item add" onClick={addClient}>
                <div className="account-avatar small org-avatar add" aria-hidden="true">
                  <IconPlus size={12} />
                </div>
                <div className="org-member-info">
                  <div className="org-member-name muted">Add new client</div>
                </div>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
