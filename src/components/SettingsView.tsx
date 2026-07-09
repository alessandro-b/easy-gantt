import { useStore } from "../state/store";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function OrgSettingsCards() {
  const { state, dispatch } = useStore();
  const s = state.settings;

  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gantt-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJSON(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        dispatch({ type: "REPLACE_STATE", state: parsed });
      } catch {
        alert("Invalid JSON file");
      }
    };
    reader.readAsText(file);
  }

  return (
    <>
        <section className="settings-card">
          <h3 className="settings-card-title">Project &amp; calendar</h3>
          <p className="settings-card-sub">Working calendar used to compute task durations and the visible timeline.</p>
          <div className="settings-card-body">
          <div className="settings-fields">
            <label className="ent-field">
              <span className="ent-field-label">Scope start day</span>
              <input
                type="date"
                value={s.projectStartDate}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
                  dispatch({ type: "UPDATE_SETTINGS", patch: { projectStartDate: v } });
                }}
              />
            </label>
            <label className="ent-field">
              <span className="ent-field-label">Weeks visible</span>
              <input
                type="number"
                min={2}
                max={104}
                value={s.weeksVisible}
                onChange={(e) =>
                  dispatch({ type: "UPDATE_SETTINGS", patch: { weeksVisible: Math.max(2, Number(e.target.value)) } })
                }
              />
            </label>
            <label className="ent-field">
              <span className="ent-field-label">Week starts on</span>
              <select
                value={s.weekStart}
                onChange={(e) =>
                  dispatch({
                    type: "UPDATE_SETTINGS",
                    patch: { weekStart: Number(e.target.value) as 0 | 1 },
                  })
                }
              >
                <option value={1}>Monday</option>
                <option value={0}>Sunday</option>
              </select>
            </label>
          </div>

          <div className="settings-block">
            <span className="ent-field-label">Working days</span>
            <div className="weekday-row">
              {WEEKDAYS.map((d, i) => (
                <label key={d} className={`weekday-pill${s.workingWeekdays[i] ? " on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={s.workingWeekdays[i]}
                    onChange={(e) => {
                      const next = [...s.workingWeekdays] as typeof s.workingWeekdays;
                      next[i] = e.target.checked;
                      dispatch({ type: "UPDATE_SETTINGS", patch: { workingWeekdays: next } });
                    }}
                  />
                  <span>{d}</span>
                </label>
              ))}
            </div>
          </div>

          <label className="ent-field">
            <span className="ent-field-label">Holidays (ISO, comma-separated)</span>
            <input
              value={s.holidays.join(", ")}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_SETTINGS",
                  patch: { holidays: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) },
                })
              }
              placeholder="2026-12-25, 2026-12-26"
            />
          </label>
          </div>
        </section>

        <section className="settings-card">
          <h3 className="settings-card-title">Display</h3>
          <p className="settings-card-sub">How tasks and workload are rendered in the Gantt.</p>
          <div className="settings-card-body">
          <div className="settings-fields">
            <label className="ent-field">
              <span className="ent-field-label">Bar color by</span>
              <select
                value={s.barColorBy}
                onChange={(e) =>
                  dispatch({
                    type: "UPDATE_SETTINGS",
                    patch: { barColorBy: e.target.value as typeof s.barColorBy },
                  })
                }
              >
                <option value="project">Project</option>
                <option value="status">Status</option>
                <option value="assignee">Assignee</option>
              </select>
            </label>
            <label className="ent-field">
              <span className="ent-field-label">Overload threshold (%)</span>
              <input
                type="number"
                min={1}
                max={300}
                value={s.overloadThresholdPct}
                onChange={(e) =>
                  dispatch({ type: "UPDATE_SETTINGS", patch: { overloadThresholdPct: Number(e.target.value) } })
                }
              />
            </label>
            <label className="ent-field">
              <span className="ent-field-label">Workload unit</span>
              <select
                value={s.workloadUnit ?? "days"}
                onChange={(e) =>
                  dispatch({
                    type: "UPDATE_SETTINGS",
                    patch: { workloadUnit: e.target.value as "days" | "hours" },
                  })
                }
              >
                <option value="days">Days</option>
                <option value="hours">Hours</option>
              </select>
            </label>
            {(s.workloadUnit ?? "days") === "hours" && (
              <label className="ent-field">
                <span className="ent-field-label">Hours per working day</span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  step={0.5}
                  value={s.hoursPerDay ?? 8}
                  onChange={(e) =>
                    dispatch({
                      type: "UPDATE_SETTINGS",
                      patch: { hoursPerDay: Math.max(1, Number(e.target.value)) },
                    })
                  }
                />
              </label>
            )}
          </div>
          <label className="settings-toggle">
            <input
              type="checkbox"
              checked={s.showCriticalPath}
              onChange={(e) => dispatch({ type: "UPDATE_SETTINGS", patch: { showCriticalPath: e.target.checked } })}
            />
            <span>Show critical path</span>
          </label>
          </div>
        </section>

        <section className="settings-card">
          <h3 className="settings-card-title">Data</h3>
          <p className="settings-card-sub">Backup or restore your project data as JSON.</p>
          <div className="settings-card-body">
          <div className="settings-actions">
            <button className="ghost" onClick={exportJSON}>Export JSON</button>
            <label className="ghost as-button">
              <input
                type="file"
                accept="application/json"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importJSON(f);
                  e.target.value = "";
                }}
              />
              Import JSON
            </label>
          </div>
          </div>
        </section>
    </>
  );
}
