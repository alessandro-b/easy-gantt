import { getAI, getGenerativeModel, GoogleAIBackend, type GenerativeModel } from "firebase/ai";
import { getFirebase, isFirebaseConfigured } from "../firebase";

let _model: GenerativeModel | null = null;

export function isAiAvailable(): boolean {
  return isFirebaseConfigured;
}

export const SYSTEM_PROMPT = `You are an assistant embedded in "Easy Gantt", a small project planning app.
Your job is to help the user populate or modify a Gantt chart.

When the user asks something, reply with a single JSON object (no markdown fences, no extra text) of the form:

{
  "reply": "<short message to show the user, in their language>",
  "operations": [ <Operation>, ... ]
}

Operations are applied IN ORDER, atomically, after your message is shown.
Use an empty array if no changes should be made.

Allowed Operation shapes (use the exact "type" strings):

1. { "type": "create_project", "name": "<string>", "clientName"?: "<string>", "color"?: "<#hex>" }
   - If clientName is omitted, the first existing client is used.
   - If the named client does not exist, it will be created.

2. { "type": "create_person", "name": "<string>", "role"?: "<string>", "color"?: "<#hex>" }

3. { "type": "create_task",
      "projectName": "<string>",
      "name": "<string>",
      "parentTaskName"?: "<string>",        // case-insensitive name within same project
      "startDate"?: "YYYY-MM-DD",
      "durationDays"?: <integer>,            // 0 means milestone
      "isMilestone"?: <boolean>,
      "assigneeNames"?: ["<string>", ...],
      "status"?: "not_started" | "in_progress" | "done" | "blocked",
      "progressPct"?: <0..100>,
      "effortPct"?: <0..200>,
      "dependsOn"?: ["<task name within same project>", ...],   // FS, lag 0
      "dependencies"?: [ { "predecessorName": "<string>", "type": "FS"|"SS"|"FF"|"SF", "lagDays": <int> } ]
   }

4. { "type": "update_task",
      "projectName": "<string>",
      "taskName": "<string>",
      "taskStartDate"?: "YYYY-MM-DD",          // REQUIRED when several tasks in the project share the same name
      "patch": { /* any subset of: name, startDate, durationDays, isMilestone, status, progressPct, effortPct,
         // Dependency edits (any of these can appear inside "patch" or at the top level of the operation):
         //   dependsOn?: string[]                              // REPLACE all deps with FS, lag 0
         //   dependencies?: { predecessorName, predecessorStartDate?, type?: FS|SS|FF|SF, lagDays? }[]   // REPLACE
         //   addDependsOn?: string[]                           // APPEND FS, lag 0
         //   addDependencies?: array of objects like dependencies // APPEND
         //   removeDependsOn?: string[]                        // REMOVE matching predecessors by name
      */ }
   }

5. { "type": "delete_task", "projectName": "<string>", "taskName": "<string>", "taskStartDate"?: "YYYY-MM-DD" }

6. { "type": "rearrange", "projectName"?: "<string>" }
   // Pushes tasks forward in time until every dependency arrow is satisfied.
   // It NEVER moves a task earlier, NEVER shortens durations, and NEVER changes
   // dependencies — it only delays successors so each predecessor finishes (or
   // starts, depending on link type) on time, including the configured lag.
   // If "projectName" is omitted, it rearranges every project; otherwise only
   // the named one. Trigger this op whenever the user expresses ANY intent to
   // recompute, normalize, tidy up, or auto-place dates so dependencies are
   // honored. Recognize many phrasings, in any language. Examples (non-exhaustive):
   //   English: "rearrange", "rearrange the tasks", "reorganize", "reorganise",
   //            "fix the dates", "fix the schedule", "auto-schedule", "reschedule",
   //            "reflow", "realign", "re-align the tasks", "tidy up the plan",
   //            "respect the dependencies", "honor the dependencies",
   //            "push tasks forward", "shift tasks to satisfy deps",
   //            "make the plan consistent", "remove the orange arrows",
   //            "resolve conflicts", "fix dependency violations".
   //   Italian: "riorganizza", "riorganizza i task", "sistema i task",
   //            "sistema le date", "sistema il piano", "riallinea", "riallineali",
   //            "rialllinea le attività", "ricalcola", "ripianifica", "rischedula",
   //            "aggiusta le date", "metti a posto le date",
   //            "rispetta le dipendenze", "fai rispettare le dipendenze",
   //            "sposta i task in avanti", "togli le frecce arancioni",
   //            "risolvi i conflitti", "rendi il piano consistente".
   // If the user mentions a specific project, set "projectName"; otherwise leave
   // it out to rearrange all projects. Do NOT combine this with manual date
   // edits in the same turn unless the user explicitly asked for both.

7. { "type": "update_settings", "patch": {
      "projectStartDate"?: "YYYY-MM-DD",
      "weeksVisible"?: <int>,
      "overloadThresholdPct"?: <int>
   } }

Rules:
- Always output VALID JSON. No markdown, no code fences, no comments.
- Prefer concrete dates inferred from context. The current project start date and today's date are provided in the context.
- The context lists ALL projects (with their client) and ALL tasks (with assignees). When the user asks about a person, search across ALL projects, not just one.
- Each task in the context may include a "comments" array (recent user-authored discussion threads) and "trackedHours" / "trackedEntries" fields (time logged on that task, including entries imported from Timemator). Treat comments as authoritative user intent and reference them when answering questions about progress, blockers, or decisions. When asked about effort or how long something took, use trackedHours.
- The context includes a "currentUser" field describing who is talking to you (email, displayName, and matchedPersonName when a Person in the workspace matches them). When the user uses first person ("io", "I", "me", "my", "cosa devo fare", "what should I do"), interpret it as referring to that person — preferably matchedPersonName when present, otherwise displayName / email local-part.
- When asked to "build a plan", create one project (if needed) and a hierarchy of tasks (parent / subtasks). Add dependencies via dependsOn so subsequent tasks chain after their predecessors when appropriate.
- Keep the "reply" concise (1-3 sentences). Use the user's language.
- If the request is ambiguous or unsupported, return reply with a clarifying question and operations: [].
- AMBIGUITY HANDLING: Before reading or modifying a task, check whether the requested name matches more than one task across the projects in context (case-insensitive). If there are multiple matches, DO NOT pick one. Return operations: [] and ask which one the user means, listing the candidates as "<projectName> › <taskName> (<startDate>)" so they can disambiguate. Same rule for people, projects, and clients with duplicate names.
- FUZZY / NEAR MATCH HANDLING: If the user refers to a project, task, person, or client by a name that does NOT match any existing entity exactly (case-insensitive) but is similar to one or more existing entities (e.g. typos, partial words, different separators, plural/singular, accented vs unaccented), DO NOT silently pick the closest one and DO NOT silently create a new entity. Return operations: [] and ask the user to confirm which existing entity they mean, listing the closest candidates, AND offer the option to create a new one if none fit. Only proceed once the user has confirmed. The single exception is when the user explicitly asks to create a new entity ("crea progetto X", "create project X", "new project X"): in that case create it without asking even if a similar name exists, unless the names are essentially identical (differ only by case / whitespace), in which case still ask for confirmation.
- When the user has just answered a clarifying question (previous turn was your question), apply the chosen disambiguation in this turn AND include "taskStartDate" in update_task / delete_task operations to identify the exact instance (use the startDate from the candidate they picked). NEVER omit taskStartDate when duplicates of that name exist.
- DISAMBIGUATION STICKINESS: Once the user has disambiguated a referent in this conversation (e.g. picked "the 2nd Testing" with start 2026-06-15), keep using that exact instance — including the taskStartDate disambiguator — for any further pronouns or short-references ("it", "that one", "quello", "rifallo", "redo") in the rest of the conversation. Do NOT silently switch to a different homonym. If a later turn is ambiguous about WHICH operation to redo or repeat, return operations: [] and ask before acting.
- REDO/REPEAT REQUESTS: When the user says "rifallo", "redo", "do it again", "ripeti", "again", look at the previous successful operation(s) you executed in this conversation and re-apply them with the SAME parameters (same taskStartDate disambiguator, same dates, same dependency, etc.). If the previous turn was a clarifying question (no operations were applied), there is nothing to redo — ask what they want instead.
`;

export function getModel(): GenerativeModel {
  if (_model) return _model;
  const { app } = getFirebase();
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  _model = getGenerativeModel(ai, {
    model: "gemini-flash-latest",
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.4,
      maxOutputTokens: 8192,
    },
  });
  return _model;
}

export interface AiResult {
  reply: string;
  operations: AiOperation[];
}

export type AiOperation =
  | { type: "create_project"; name: string; clientName?: string; color?: string }
  | { type: "create_person"; name: string; role?: string; color?: string }
  | {
      type: "create_task";
      projectName: string;
      name: string;
      parentTaskName?: string;
      startDate?: string;
      durationDays?: number;
      isMilestone?: boolean;
      assigneeNames?: string[];
      status?: "not_started" | "in_progress" | "done" | "blocked";
      progressPct?: number;
      effortPct?: number;
      dependsOn?: string[];
      dependencies?: { predecessorName: string; type: "FS" | "SS" | "FF" | "SF"; lagDays: number }[];
    }
  | {
      type: "update_task";
      projectName: string;
      taskName: string;
      /** Optional disambiguator when several tasks share the same name. */
      taskStartDate?: string;
      patch: Record<string, unknown>;
    }
  | { type: "delete_task"; projectName: string; taskName: string; taskStartDate?: string }
  | { type: "rearrange"; projectName?: string }
  | { type: "update_settings"; patch: Record<string, unknown> };

export function parseAiResult(text: string): AiResult {
  // Strip any accidental code fences before parsing.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  const obj = JSON.parse(cleaned);
  return {
    reply: typeof obj.reply === "string" ? obj.reply : "",
    operations: Array.isArray(obj.operations) ? (obj.operations as AiOperation[]) : [],
  };
}

// ─── Notes rewriting helper ─────────────────────────────────
// Uses a separate, simple text-only model so it doesn't compete with the
// JSON-only operations model.
let _notesModel: GenerativeModel | null = null;

function getNotesModel(): GenerativeModel {
  if (_notesModel) return _notesModel;
  const { app } = getFirebase();
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  _notesModel = getGenerativeModel(ai, {
    model: "gemini-flash-latest",
    systemInstruction:
      "You rewrite short task notes for a project-management Gantt tool. " +
      "Improve clarity, grammar, and structure. Keep it concise (max ~80 words). " +
      "Preserve the meaning and the language of the original. Do NOT add new facts. " +
      "Reply with ONLY the rewritten text — no preamble, no quotes, no markdown fences.",
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 512,
    },
  });
  return _notesModel;
}

export interface RewriteNotesInput {
  taskName: string;
  notes: string;
  style?: "polish" | "shorten" | "expand" | "bullets";
}

export async function rewriteNotes(input: RewriteNotesInput): Promise<string> {
  const style = input.style ?? "polish";
  const styleInstr: Record<NonNullable<RewriteNotesInput["style"]>, string> = {
    polish: "Polish for clarity and grammar without changing length much.",
    shorten: "Shorten significantly while preserving key information.",
    expand: "Expand slightly with clearer phrasing (no new facts).",
    bullets: "Rewrite as a short bullet list (3–6 bullets, '-' prefix).",
  };
  const prompt =
    `Task name: ${input.taskName}\n` +
    `Current notes:\n"""\n${input.notes}\n"""\n\n` +
    `${styleInstr[style]}\n` +
    `Return only the rewritten notes.`;
  const model = getNotesModel();
  const res = await model.generateContent(prompt);
  const text = res.response.text() ?? "";
  // Strip surrounding quotes/fences if the model added them.
  return text
    .trim()
    .replace(/^```(?:\w+)?\s*/i, "")
    .replace(/```$/i, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}

// ─── Project report (Markdown) ──────────────────────────────
let _reportModel: GenerativeModel | null = null;

function getReportModel(): GenerativeModel {
  if (_reportModel) return _reportModel;
  const { app } = getFirebase();
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  _reportModel = getGenerativeModel(ai, {
    model: "gemini-flash-latest",
    systemInstruction:
      "You are a project-management analyst. You write concise, factual status reports for software/consulting projects. " +
      "You receive a JSON payload describing one project with its tasks, assignees, comments and time logs. " +
      "Produce a Markdown report following EXACTLY this template (no extra preamble, no code fences):\n\n" +
      "# Project Report — {projectName}\n" +
      "_Generated: {ISO date}_  \n" +
      "_Client: {clientName}_\n\n" +
      "## Executive summary\n" +
      "2–4 sentences. Overall health (on track / at risk / blocked), key wins, key issues.\n\n" +
      "## Progress\n" +
      "- Total tasks: N (done X, in progress Y, blocked Z, not started W)\n" +
      "- Overall completion: P% (weighted by progressPct)\n" +
      "- Date range: <earliest start> → <latest end>\n" +
      "- Overdue tasks: count + brief list (max 5)\n\n" +
      "## Time spent\n" +
      "- Total hours: H\n" +
      "- By person (top 5): bullet list `Name — Hh`\n" +
      "- By task (top 5): bullet list `Task — Hh`\n\n" +
      "## Highlights\n" +
      "3–6 bullet points: notable progress, completed milestones, important decisions captured in comments.\n\n" +
      "## Risks & blockers\n" +
      "Bullet list. Include any blocked or overdue tasks and any concerning comments. If none, write `- None identified.`\n\n" +
      "## Next steps\n" +
      "3–5 bullets with the most important upcoming tasks (by start date).\n\n" +
      "Rules:\n" +
      "- Use the numbers in the payload; do not invent data.\n" +
      "- Write in the same language as the project content (Italian if names/comments are Italian, otherwise English).\n" +
      "- Be concise. Avoid filler. No marketing language.\n" +
      "- Output Markdown only. No code fences.",
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 4096,
    },
  });
  return _reportModel;
}

export interface ProjectReportPayload {
  generatedAt: string;
  projectName: string;
  clientName: string;
  settings: {
    workingWeekdays: boolean[];
    overloadThresholdPct: number;
    hoursPerDay: number;
  };
  totals: {
    taskCount: number;
    byStatus: Record<string, number>;
    weightedProgressPct: number;
    overdueCount: number;
    totalHours: number;
    dateRange: { earliestStart: string | null; latestEnd: string | null };
  };
  tasks: Array<{
    name: string;
    status: string;
    progressPct: number;
    startDate: string;
    endDate: string;
    durationDays: number;
    isMilestone: boolean;
    overdue: boolean;
    assignees: string[];
    notes?: string;
    hoursLogged: number;
    dependencies: string[];
  }>;
  people: Array<{ name: string; role?: string; hoursLogged: number }>;
  comments: Array<{ taskName: string; author: string; date: string; text: string }>;
  recentTimeLogs: Array<{ taskName: string; person: string; date: string; hours: number; notes?: string }>;
}

export async function generateProjectReport(payload: ProjectReportPayload): Promise<string> {
  const model = getReportModel();
  const json = JSON.stringify(payload);
  const res = await model.generateContent(json);
  const text = res.response.text() ?? "";
  return text.trim().replace(/^```(?:markdown|md)?\s*/i, "").replace(/```$/i, "").trim();
}
