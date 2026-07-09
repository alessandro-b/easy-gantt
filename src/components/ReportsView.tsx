import { useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import { useStore } from "../state/store";
import { usePersistentState } from "../utils/persist";
import { computeSchedule } from "../utils/scheduling";
import { todayISO, diffDays } from "../utils/dates";
import type { ID } from "../types";
import {
  isAiAvailable,
  generateProjectReport,
  type ProjectReportPayload,
} from "../ai/gemini";
import { IconSparkles } from "./Icons";

function safeFilename(s: string): string {
  return s.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 60) || "report";
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function renderMarkdownToPdf(markdown: string, projectName: string): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 48;
  const marginTop = 56;
  const marginBottom = 56;
  const maxW = pageW - marginX * 2;
  let y = marginTop;

  function newPageIfNeeded(needed: number) {
    if (y + needed > pageH - marginBottom) {
      doc.addPage();
      y = marginTop;
    }
  }

  function writeWrapped(text: string, fontSize: number, style: "normal" | "bold" | "italic") {
    doc.setFontSize(fontSize);
    doc.setFont("helvetica", style);
    const lines = doc.splitTextToSize(text, maxW);
    for (const line of lines) {
      newPageIfNeeded(fontSize + 4);
      doc.text(line, marginX, y);
      y += fontSize + 4;
    }
  }

  // Title
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text(projectName, marginX, y);
  y += 26;

  const lines = markdown.split("\n");
  for (let raw of lines) {
    const line = raw.replace(/\r$/, "");
    if (!line.trim()) {
      y += 6;
      continue;
    }
    let m = line.match(/^#\s+(.*)/);
    if (m) {
      newPageIfNeeded(28);
      writeWrapped(m[1], 16, "bold");
      y += 4;
      continue;
    }
    m = line.match(/^##\s+(.*)/);
    if (m) {
      newPageIfNeeded(22);
      y += 6;
      writeWrapped(m[1], 13, "bold");
      y += 2;
      continue;
    }
    m = line.match(/^###\s+(.*)/);
    if (m) {
      writeWrapped(m[1], 11, "bold");
      continue;
    }
    m = line.match(/^[-*]\s+(.*)/);
    if (m) {
      writeWrapped("• " + m[1].replace(/`/g, ""), 10, "normal");
      continue;
    }
    m = line.match(/^_(.*)_\s*$/);
    if (m) {
      writeWrapped(m[1], 9, "italic");
      continue;
    }
    writeWrapped(line.replace(/`/g, "").replace(/\*\*/g, ""), 10, "normal");
  }

  return doc;
}

export function ReportsView() {
  const { state } = useStore();
  const [projectId, setProjectId] = usePersistentState<ID>(
    "reports:projectId",
    state.projects[0]?.id ?? "",
  );
  const [report, setReport] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeProjectId =
    state.projects.find((p) => p.id === projectId)?.id ??
    state.projects[0]?.id ??
    "";
  const project = state.projects.find((p) => p.id === activeProjectId);
  const client = project ? state.clients.find((c) => c.id === project.clientId) : null;

  const payload: ProjectReportPayload | null = useMemo(() => {
    if (!project) return null;
    const projectTasks = state.tasks.filter((t) => t.projectId === project.id);
    const sched = computeSchedule(projectTasks, state.settings);
    const peopleById = new Map(state.people.map((p) => [p.id, p]));

    // Tasks with hours logged
    const hoursByTask = new Map<ID, number>();
    const hoursByPerson = new Map<ID, number>();
    let totalMinutes = 0;
    for (const log of state.timeLogs) {
      const task = projectTasks.find((t) => t.id === log.taskId);
      if (!task) continue;
      hoursByTask.set(task.id, (hoursByTask.get(task.id) ?? 0) + log.minutes);
      if (log.personId) {
        hoursByPerson.set(log.personId, (hoursByPerson.get(log.personId) ?? 0) + log.minutes);
      }
      totalMinutes += log.minutes;
    }

    const today = todayISO();
    const tasks = projectTasks.map((t) => {
      const s = sched.byId.get(t.id);
      const endDate = s ? s.endDate : t.startDate;
      const isLeaf = !projectTasks.some((c) => c.parentId === t.id);
      const overdue =
        isLeaf && t.status !== "done" && diffDays(today, endDate) < 0;
      const assignees = (t.assigneeIds || [])
        .map((id) => peopleById.get(id)?.name)
        .filter((n): n is string => !!n);
      // Resolve dependency WBS → name
      const taskByWbs = new Map<string, string>();
      for (const node of sched.ordered) {
        taskByWbs.set(node.wbs, node.task.name);
      }
      const deps = (t.dependencies || []).map((d) => {
        const name = taskByWbs.get(d.predecessorWbs) ?? d.predecessorWbs;
        return `${name} (${d.type}${d.lagDays ? ` ${d.lagDays}d` : ""})`;
      });
      return {
        name: t.name,
        status: t.status,
        progressPct: t.progressPct,
        startDate: t.startDate,
        endDate,
        durationDays: t.durationDays,
        isMilestone: t.isMilestone,
        overdue,
        assignees,
        notes: t.notes,
        hoursLogged: Math.round(((hoursByTask.get(t.id) ?? 0) / 60) * 100) / 100,
        dependencies: deps,
      };
    });

    const byStatus: Record<string, number> = {
      not_started: 0,
      in_progress: 0,
      blocked: 0,
      done: 0,
    };
    let progressSum = 0;
    let leafCount = 0;
    let overdueCount = 0;
    let earliestStart: string | null = null;
    let latestEnd: string | null = null;
    for (const t of tasks) {
      byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
      const isLeaf = !projectTasks.some((c) => c.parentId === projectTasks.find((p) => p.name === t.name)?.id);
      if (isLeaf) {
        progressSum += t.progressPct;
        leafCount += 1;
      }
      if (t.overdue) overdueCount += 1;
      if (!earliestStart || t.startDate < earliestStart) earliestStart = t.startDate;
      if (!latestEnd || t.endDate > latestEnd) latestEnd = t.endDate;
    }
    const weightedProgressPct = leafCount > 0 ? Math.round(progressSum / leafCount) : 0;

    const people = state.people
      .filter((p) => hoursByPerson.has(p.id))
      .map((p) => ({
        name: p.name,
        role: p.role,
        hoursLogged: Math.round(((hoursByPerson.get(p.id) ?? 0) / 60) * 100) / 100,
      }))
      .sort((a, b) => b.hoursLogged - a.hoursLogged);

    const taskById = new Map(projectTasks.map((t) => [t.id, t]));
    const comments = state.comments
      .filter((c) => taskById.has(c.taskId))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 50)
      .map((c) => ({
        taskName: taskById.get(c.taskId)!.name,
        author: c.authorName,
        date: new Date(c.createdAt).toISOString().slice(0, 10),
        text: c.text,
      }));

    const recentTimeLogs = state.timeLogs
      .filter((l) => taskById.has(l.taskId))
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 50)
      .map((l) => ({
        taskName: taskById.get(l.taskId)!.name,
        person: l.personId ? peopleById.get(l.personId)?.name ?? "" : "",
        date: l.date,
        hours: Math.round((l.minutes / 60) * 100) / 100,
        notes: l.notes,
      }));

    return {
      generatedAt: new Date().toISOString(),
      projectName: project.name,
      clientName: client?.name ?? "—",
      settings: {
        workingWeekdays: state.settings.workingWeekdays,
        overloadThresholdPct: state.settings.overloadThresholdPct,
        hoursPerDay: state.settings.hoursPerDay ?? 8,
      },
      totals: {
        taskCount: tasks.length,
        byStatus,
        weightedProgressPct,
        overdueCount,
        totalHours: Math.round((totalMinutes / 60) * 100) / 100,
        dateRange: { earliestStart, latestEnd },
      },
      tasks,
      people,
      comments,
      recentTimeLogs,
    };
  }, [project, client, state.tasks, state.people, state.comments, state.timeLogs, state.settings]);

  async function generate() {
    if (!payload) return;
    setBusy(true);
    setError(null);
    setReport("");
    try {
      const md = await generateProjectReport(payload);
      setReport(md);
    } catch (e) {
      setError((e as Error).message || "AI request failed");
    } finally {
      setBusy(false);
    }
  }

  function downloadMd() {
    if (!report || !project) return;
    const filename = `${safeFilename(project.name)}_report_${todayISO()}.md`;
    downloadBlob(new Blob([report], { type: "text/markdown;charset=utf-8" }), filename);
  }

  function downloadPdf() {
    if (!report || !project) return;
    const doc = renderMarkdownToPdf(report, project.name);
    doc.save(`${safeFilename(project.name)}_report_${todayISO()}.pdf`);
  }

  async function copyToClipboard() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      // ignore
    }
  }

  if (state.projects.length === 0) {
    return <div className="empty">Create a project first in the Clients view.</div>;
  }

  return (
    <div className="reports-page">
      <div className="reports-toolbar">
        <label>Project</label>
        <select value={activeProjectId} onChange={(e) => setProjectId(e.target.value)}>
          {state.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="sep" />
        <button
          className="reports-generate"
          onClick={generate}
          disabled={!isAiAvailable() || busy || !payload}
          title={!isAiAvailable() ? "AI not configured" : "Generate report with AI"}
        >
          <IconSparkles size={12} /> {busy ? "Generating…" : "Generate report"}
        </button>
        {report && (
          <>
            <button onClick={copyToClipboard} title="Copy markdown to clipboard">Copy</button>
            <button onClick={downloadMd} title="Download as Markdown">.md</button>
            <button onClick={downloadPdf} title="Download as PDF">.pdf</button>
          </>
        )}
      </div>

      {!isAiAvailable() && (
        <div className="reports-warn">
          AI is not configured. Configure Firebase + Gemini to generate reports.
        </div>
      )}

      {error && <div className="reports-error">{error}</div>}

      <div className="reports-body">
        {payload && (
          <aside className="reports-summary">
            <h4>Snapshot</h4>
            <ul>
              <li><span>Tasks</span><strong>{payload.totals.taskCount}</strong></li>
              <li><span>Progress</span><strong>{payload.totals.weightedProgressPct}%</strong></li>
              <li><span>Overdue</span><strong>{payload.totals.overdueCount}</strong></li>
              <li><span>Hours</span><strong>{payload.totals.totalHours}h</strong></li>
              <li><span>Comments</span><strong>{payload.comments.length}</strong></li>
              <li><span>Time logs</span><strong>{payload.recentTimeLogs.length}</strong></li>
            </ul>
            <p className="reports-summary-hint">
              Tutto questo verrà passato all'AI quando generi il report.
            </p>
          </aside>
        )}
        <div className="reports-output">
          {!report && !busy && (
            <div className="reports-empty">
              Seleziona un progetto e clicca <strong>Generate report</strong>.
              Il report aggregherà task, ore loggate, commenti e stato avanzamento
              in un documento Markdown scaricabile come .md o .pdf.
            </div>
          )}
          {busy && <div className="reports-empty">Sto generando il report…</div>}
          {report && <pre className="reports-md">{report}</pre>}
        </div>
      </div>
    </div>
  );
}
