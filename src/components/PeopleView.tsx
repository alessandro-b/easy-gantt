import { useMemo, useState } from "react";
import { useStore, newId } from "../state/store";
import type { Person } from "../types";
import { IconPlus, IconX } from "./Icons";
import { InlineEdit } from "./InlineEdit";

const COLORS = ["#5b6cff", "#22b573", "#e36b3a", "#9c5ddb", "#e94c4c", "#34c082", "#f6c85f", "#5cb1c9"];

function deriveInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function PeopleView() {
  const { state, dispatch } = useStore();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return state.people;
    return state.people.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.role ?? "").toLowerCase().includes(q) ||
        p.initials.toLowerCase().includes(q),
    );
  }, [state.people, query]);

  // Tasks each person is assigned to.
  const assignmentCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of state.tasks) {
      for (const aid of t.assigneeIds) m.set(aid, (m.get(aid) ?? 0) + 1);
    }
    return m;
  }, [state.tasks]);

  function addPerson() {
    const idx = state.people.length;
    const p: Person = {
      id: newId(),
      name: "New person",
      initials: "NP",
      role: "",
      color: COLORS[idx % COLORS.length],
      weeklyCapacityDays: 5,
      offDays: [],
    };
    dispatch({ type: "ADD_PERSON", person: p });
  }

  function update(id: string, patch: Partial<Person>) {
    dispatch({ type: "UPDATE_PERSON", id, patch });
  }

  return (
    <div className="entity-page">
      <div className="entity-header">
        <div>
          <h2>People</h2>
          <p className="entity-sub">{state.people.length} {state.people.length === 1 ? "person" : "people"}</p>
        </div>
        <div className="entity-actions">
          <input
            className="entity-search"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="settings-grid">
        <section className="settings-card">
          <h3 className="settings-card-title">Team</h3>
          <p className="settings-card-sub">
            Members of your project team. Update names, colors, roles and weekly capacity.
          </p>

          <div className="settings-card-body">
            <div className="org-list">
              {filtered.map((p) => {
                const tasks = assignmentCount.get(p.id) ?? 0;
                return (
                  <div key={p.id} className="org-list-item person-row">
                    <label
                      className="account-avatar small person-avatar"
                      style={{ background: p.color }}
                      title="Click to change color"
                    >
                      <span>{p.initials.slice(0, 2)}</span>
                      <input
                        type="color"
                        value={p.color}
                        onChange={(e) => update(p.id, { color: e.target.value })}
                        aria-label="Avatar color"
                      />
                    </label>

                    <div className="person-fields">
                      <InlineEdit
                        className="person-name"
                        inputClassName="person-name"
                        value={p.name}
                        placeholder="Full name"
                        onSubmit={(name) => {
                          update(p.id, {
                            name,
                            initials:
                              p.initials && p.initials !== deriveInitials(p.name)
                                ? p.initials
                                : deriveInitials(name),
                          });
                        }}
                      />
                      <InlineEdit
                        className="person-role"
                        inputClassName="person-role"
                        value={p.role ?? ""}
                        placeholder="Role"
                        onSubmit={(role) => update(p.id, { role })}
                      />
                    </div>

                    <div className="person-capacity" title="Weekly capacity (days)">
                      <input
                        type="number"
                        min={0.5}
                        max={7}
                        step={0.5}
                        value={p.weeklyCapacityDays}
                        onChange={(e) => update(p.id, { weeklyCapacityDays: Number(e.target.value) })}
                      />
                      <span>d/wk</span>
                    </div>

                    <span className="badge badge-muted">{tasks} {tasks === 1 ? "task" : "tasks"}</span>

                    <button
                      className="ghost icon-btn"
                      title="Delete"
                      onClick={() => {
                        if (confirm(`Delete ${p.name}?`)) dispatch({ type: "DELETE_PERSON", id: p.id });
                      }}
                    >
                      <IconX size={14} />
                    </button>
                  </div>
                );
              })}

              {filtered.length === 0 && query && (
                <div className="entity-empty subtle">No people match your search.</div>
              )}

              <button type="button" className="org-list-item add" onClick={addPerson}>
                <div className="account-avatar small org-avatar add" aria-hidden="true">
                  <IconPlus size={12} />
                </div>
                <div className="org-member-info">
                  <div className="org-member-name muted">Add new person</div>
                </div>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
