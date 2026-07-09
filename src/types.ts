// Core domain types for the Gantt tool.

export type ID = string;

export type DependencyType = "FS" | "SS" | "FF" | "SF";

export interface Dependency {
  /** WBS code of the predecessor task within the same project. */
  predecessorWbs: string;
  type: DependencyType;
  /** Lag in working days. Negative = lead. */
  lagDays: number;
}

export type TaskStatus = "not_started" | "in_progress" | "done" | "blocked";

export interface Task {
  id: ID;
  projectId: ID;
  parentId: ID | null;
  /** Order among siblings (0-based). */
  order: number;

  name: string;
  notes?: string;

  /** ISO yyyy-mm-dd. Either start+duration or start+end is provided. */
  startDate: string;
  /** Calendar duration in days (>=0). 0 = milestone. */
  durationDays: number;

  /** Effort allocation 0..100+ (% of a person-day across calendar days of the task). */
  effortPct: number;

  /** Assigned person IDs. */
  assigneeIds: ID[];

  /** Predecessor dependencies. */
  dependencies: Dependency[];

  /** Drives start automatically from latest predecessor when true. */
  autoSchedule: boolean;

  status: TaskStatus;
  /** 0..100 */
  progressPct: number;
  isMilestone: boolean;

  tags?: string[];
  /** Optional override color. */
  color?: string;
}

export interface Project {
  id: ID;
  clientId: ID;
  name: string;
  status: "active" | "paused" | "closed";
  priority: number; // 1 (high) - 5 (low)
  color: string;
  notes?: string;
}

export interface Client {
  id: ID;
  name: string;
  contact?: string;
  notes?: string;
}

export interface Person {
  id: ID;
  name: string;
  initials: string;
  role?: string;
  color: string;
  /** Weekly capacity in person-days (default 5). */
  weeklyCapacityDays: number;
  /** ISO dates considered off (vacation/holiday). */
  offDays: string[];
}

export interface Settings {
  projectStartDate: string; // ISO
  weeksVisible: number;
  /** 0=Sun,1=Mon. */
  weekStart: 0 | 1;
  /** Working weekday flags Mon..Sun (true = working). */
  workingWeekdays: [boolean, boolean, boolean, boolean, boolean, boolean, boolean];
  /** Company-wide non-working days (ISO). */
  holidays: string[];
  /** Overload threshold in % of capacity (e.g. 80, 100). */
  overloadThresholdPct: number;
  showCriticalPath: boolean;
  /** Color mode for task bars. */
  barColorBy: "project" | "status" | "assignee";
  /** Workload display unit. Defaults to days. */
  workloadUnit?: "days" | "hours";
  /** Hours-per-working-day used when workloadUnit === "hours". Defaults to 8. */
  hoursPerDay?: number;
}

/** Free-text comment attached to a task. The AI is shown these as context. */
export interface TaskComment {
  id: ID;
  taskId: ID;
  /** Auth uid of the author when available. */
  authorUid?: string;
  /** Human-readable author name (display name, email local-part, or person name). */
  authorName: string;
  text: string;
  /** Epoch ms when the comment was created. */
  createdAt: number;
}

/** A single time-tracking entry for a task. */
export interface TimeLog {
  id: ID;
  taskId: ID;
  /** ISO yyyy-mm-dd date the work was performed. */
  date: string;
  /** Effort in minutes. */
  minutes: number;
  /** Optional free-text note (e.g. carried over from Timemator's "notes" column). */
  notes?: string;
  /** Person who logged the time, when known. */
  personId?: ID;
  /** Origin of the entry. */
  source: "manual" | "timemator";
  /** Stable key used to dedupe re-imports from Timemator (date|folder|task). */
  externalKey?: string;
}

export interface AppState {
  clients: Client[];
  projects: Project[];
  people: Person[];
  tasks: Task[];
  settings: Settings;
  comments: TaskComment[];
  timeLogs: TimeLog[];
  /** Chronological audit log of state-changing actions. Newest entries
   *  are appended at the end; the store caps the list to a fixed size. */
  auditLog: AuditLogEntry[];
}

/** Type of entity an audit entry refers to. */
export type AuditEntityType =
  | "client"
  | "project"
  | "person"
  | "task"
  | "comment"
  | "timelog"
  | "settings";

/** Action category for an audit entry. */
export type AuditAction = "create" | "update" | "delete" | "reorder";

/** A field-level change captured for `update` entries. */
export interface AuditChange {
  field: string;
  before?: unknown;
  after?: unknown;
}

/** One row in the audit log. */
export interface AuditLogEntry {
  id: ID;
  /** Epoch ms when the action was applied. */
  ts: number;
  /** Auth uid of the user who triggered the action, when known. */
  actorUid?: string;
  /** Display name (or email) of the actor, snapshotted at log time. */
  actorName?: string;
  entityType: AuditEntityType;
  /** ID of the affected entity (omitted for settings or bulk operations). */
  entityId?: ID;
  /** Human-readable label for the entity at log time. */
  entityName?: string;
  action: AuditAction;
  /** Field-level diffs for `update` (and reorder). */
  changes?: AuditChange[];
  /** Free-form note (e.g. bulk import summary). */
  note?: string;
}

// ─── Multi-tenant: organizations ─────────────────────────────
export type OrgRole = "owner" | "editor" | "viewer";

export interface Organization {
  id: ID;
  name: string;
  ownerUid: string;
  createdAt: number;
  /** Optional data-URL logo (resized to ~128px). Shown in the topbar and sidebar. */
  logoUrl?: string;
}

export interface OrgMember {
  uid: string;
  email: string;
  displayName?: string;
  role: OrgRole;
  addedAt: number;
}

export interface OrgInvite {
  /** doc id */
  id: ID;
  orgId: ID;
  orgName: string;
  /** Lowercased email used to match the invitee. */
  email: string;
  role: OrgRole;
  invitedBy: string;
  createdAt: number;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  /** Currently selected org for this user. */
  activeOrgId: ID | null;
  /** All org ids the user belongs to (denormalized for quick lookup). */
  orgIds: ID[];
}
