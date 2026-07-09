import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { ReactNode } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import type {
  AppState,
  Task,
  Project,
  Client,
  Person,
  Settings,
  ID,
  TaskComment,
  TimeLog,
  AuditLogEntry,
  AuditChange,
} from "../types";
import { createSampleState } from "./sampleData";
import { useAuth } from "../auth";
import { getFirebase, isFirebaseConfigured } from "../firebase";

const LEGACY_STORAGE_KEY = "gantt-tool-state-v1";
const cacheKey = (uid: string) => `easy-gantt-state-v1:${uid}`;

/** Maximum number of audit entries kept in state. Older entries are dropped. */
const AUDIT_LOG_CAP = 2000;
/** Maximum age (ms) of audit entries kept in state. Entries older than this
 *  are pruned on every LOG_AUDIT. 30 days. */
const AUDIT_LOG_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type Action =
  | { type: "REPLACE_STATE"; state: AppState }
  | { type: "UPDATE_SETTINGS"; patch: Partial<Settings> }
  | { type: "ADD_CLIENT"; client: Client }
  | { type: "UPDATE_CLIENT"; id: ID; patch: Partial<Client> }
  | { type: "DELETE_CLIENT"; id: ID }
  | { type: "ADD_PROJECT"; project: Project }
  | { type: "UPDATE_PROJECT"; id: ID; patch: Partial<Project> }
  | { type: "DELETE_PROJECT"; id: ID }
  | { type: "REORDER_PROJECT"; id: ID; order: number }
  | { type: "ADD_PERSON"; person: Person }
  | { type: "UPDATE_PERSON"; id: ID; patch: Partial<Person> }
  | { type: "DELETE_PERSON"; id: ID }
  | { type: "ADD_TASK"; task: Task }
  | { type: "UPDATE_TASK"; id: ID; patch: Partial<Task> }
  | { type: "DELETE_TASK"; id: ID }
  | { type: "REORDER_TASK"; id: ID; parentId: ID | null; order: number }
  | { type: "ADD_COMMENT"; comment: TaskComment }
  | { type: "UPDATE_COMMENT"; id: ID; patch: Partial<TaskComment> }
  | { type: "DELETE_COMMENT"; id: ID }
  | { type: "ADD_TIMELOG"; log: TimeLog }
  | { type: "ADD_TIMELOGS"; logs: TimeLog[] }
  | { type: "UPDATE_TIMELOG"; id: ID; patch: Partial<TimeLog> }
  | { type: "DELETE_TIMELOG"; id: ID }
  | { type: "LOG_AUDIT"; entry: AuditLogEntry };

/** Ensure optional collections introduced after the first release are always
 * present, so we don't have to litter every consumer with `?? []`. */
export function normalizeState(s: AppState): AppState {
  if (s.comments && s.timeLogs && s.auditLog) return s;
  return {
    ...s,
    comments: s.comments ?? [],
    timeLogs: s.timeLogs ?? [],
    auditLog: s.auditLog ?? [],
  };
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "REPLACE_STATE":
      return normalizeState(action.state);
    case "UPDATE_SETTINGS":
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case "ADD_CLIENT":
      return { ...state, clients: [...state.clients, action.client] };
    case "UPDATE_CLIENT":
      return {
        ...state,
        clients: state.clients.map((c) => (c.id === action.id ? { ...c, ...action.patch } : c)),
      };
    case "DELETE_CLIENT": {
      const projectIds = state.projects.filter((p) => p.clientId === action.id).map((p) => p.id);
      const removedTaskIds = new Set(
        state.tasks.filter((t) => projectIds.includes(t.projectId)).map((t) => t.id),
      );
      return {
        ...state,
        clients: state.clients.filter((c) => c.id !== action.id),
        projects: state.projects.filter((p) => p.clientId !== action.id),
        tasks: state.tasks.filter((t) => !projectIds.includes(t.projectId)),
        comments: state.comments.filter((c) => !removedTaskIds.has(c.taskId)),
        timeLogs: state.timeLogs.filter((l) => !removedTaskIds.has(l.taskId)),
      };
    }
    case "ADD_PROJECT":
      return { ...state, projects: [...state.projects, action.project] };
    case "UPDATE_PROJECT":
      return {
        ...state,
        projects: state.projects.map((p) => (p.id === action.id ? { ...p, ...action.patch } : p)),
      };
    case "DELETE_PROJECT": {
      const removedTaskIds = new Set(
        state.tasks.filter((t) => t.projectId === action.id).map((t) => t.id),
      );
      return {
        ...state,
        projects: state.projects.filter((p) => p.id !== action.id),
        tasks: state.tasks.filter((t) => t.projectId !== action.id),
        comments: state.comments.filter((c) => !removedTaskIds.has(c.taskId)),
        timeLogs: state.timeLogs.filter((l) => !removedTaskIds.has(l.taskId)),
      };
    }
    case "REORDER_PROJECT": {
      const from = state.projects.findIndex((p) => p.id === action.id);
      if (from < 0) return state;
      const projects = [...state.projects];
      const [moved] = projects.splice(from, 1);
      const to = Math.max(0, Math.min(action.order, projects.length));
      projects.splice(to, 0, moved);
      return { ...state, projects };
    }
    case "ADD_PERSON":
      return { ...state, people: [...state.people, action.person] };
    case "UPDATE_PERSON":
      return {
        ...state,
        people: state.people.map((p) => (p.id === action.id ? { ...p, ...action.patch } : p)),
      };
    case "DELETE_PERSON":
      return {
        ...state,
        people: state.people.filter((p) => p.id !== action.id),
        tasks: state.tasks.map((t) => ({
          ...t,
          assigneeIds: t.assigneeIds.filter((id) => id !== action.id),
        })),
      };
    case "ADD_TASK":
      return { ...state, tasks: [...state.tasks, action.task] };
    case "UPDATE_TASK":
      return {
        ...state,
        tasks: state.tasks.map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)),
      };
    case "DELETE_TASK": {
      const toDelete = new Set<ID>([action.id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const t of state.tasks) {
          if (t.parentId && toDelete.has(t.parentId) && !toDelete.has(t.id)) {
            toDelete.add(t.id);
            changed = true;
          }
        }
      }
      return {
        ...state,
        tasks: state.tasks.filter((t) => !toDelete.has(t.id)),
        comments: state.comments.filter((c) => !toDelete.has(c.taskId)),
        timeLogs: state.timeLogs.filter((l) => !toDelete.has(l.taskId)),
      };
    }
    case "REORDER_TASK": {
      const t = state.tasks.find((x) => x.id === action.id);
      if (!t) return state;
      const updated = state.tasks.map((x) =>
        x.id === action.id ? { ...x, parentId: action.parentId, order: action.order } : x,
      );
      const siblings = updated
        .filter(
          (x) =>
            x.projectId === t.projectId &&
            x.parentId === action.parentId &&
            x.id !== action.id,
        )
        .sort((a, b) => a.order - b.order);
      siblings.splice(action.order, 0, updated.find((x) => x.id === action.id)!);
      const orderMap = new Map(siblings.map((s, i) => [s.id, i]));
      return {
        ...state,
        tasks: updated.map((x) => (orderMap.has(x.id) ? { ...x, order: orderMap.get(x.id)! } : x)),
      };
    }
    case "ADD_COMMENT":
      return { ...state, comments: [...state.comments, action.comment] };
    case "UPDATE_COMMENT":
      return {
        ...state,
        comments: state.comments.map((c) =>
          c.id === action.id ? { ...c, ...action.patch } : c,
        ),
      };
    case "DELETE_COMMENT":
      return { ...state, comments: state.comments.filter((c) => c.id !== action.id) };
    case "ADD_TIMELOG":
      return { ...state, timeLogs: [...state.timeLogs, action.log] };
    case "ADD_TIMELOGS":
      return { ...state, timeLogs: [...state.timeLogs, ...action.logs] };
    case "UPDATE_TIMELOG":
      return {
        ...state,
        timeLogs: state.timeLogs.map((l) =>
          l.id === action.id ? { ...l, ...action.patch } : l,
        ),
      };
    case "DELETE_TIMELOG":
      return { ...state, timeLogs: state.timeLogs.filter((l) => l.id !== action.id) };
    case "LOG_AUDIT": {
      const entry = action.entry;
      const prev = state.auditLog[state.auditLog.length - 1];
      // Coalesce rapid consecutive edits to the same entity by the same
      // actor on the same fields. Avoids "name: New project → t → te → tes
      // → test" spam from per-keystroke updates.
      const COALESCE_MS = 30_000;
      const canCoalesce =
        prev &&
        prev.action === "update" &&
        entry.action === "update" &&
        prev.entityType === entry.entityType &&
        prev.entityId === entry.entityId &&
        prev.actorUid === entry.actorUid &&
        entry.ts - prev.ts <= COALESCE_MS &&
        prev.changes &&
        entry.changes &&
        prev.changes.length === entry.changes.length &&
        prev.changes.every((c, i) => c.field === entry.changes![i].field);
      if (canCoalesce) {
        // Merge: keep prev.before, take entry.after; if the cumulative
        // change is a no-op (before === after for every field), drop the
        // entry altogether.
        const merged: AuditChange[] = prev.changes!.map((c, i) => ({
          field: c.field,
          before: c.before,
          after: entry.changes![i].after,
        }));
        const isNoop = merged.every(
          (c) => JSON.stringify(c.before) === JSON.stringify(c.after),
        );
        const head = state.auditLog.slice(0, -1);
        if (isNoop) return { ...state, auditLog: head };
        const mergedEntry: AuditLogEntry = {
          ...prev,
          ts: entry.ts,
          entityName: entry.entityName ?? prev.entityName,
          changes: merged,
        };
        return { ...state, auditLog: [...head, mergedEntry] };
      }
      const next = [...state.auditLog, entry];
      const cutoff = entry.ts - AUDIT_LOG_MAX_AGE_MS;
      // Drop entries older than the retention window. auditLog is
      // append-ordered by ts, so we only need to find the first kept index.
      let firstKept = 0;
      while (firstKept < next.length && next[firstKept].ts < cutoff) firstKept++;
      if (firstKept > 0) next.splice(0, firstKept);
      if (next.length > AUDIT_LOG_CAP) next.splice(0, next.length - AUDIT_LOG_CAP);
      return { ...state, auditLog: next };
    }
  }
}

// ─── Audit log derivation ────────────────────────────────────────────────
// Builds an audit entry from the *previous* state and the action about to be
// applied. Returns null for actions that should not produce a log entry
// (REPLACE_STATE, LOG_AUDIT itself, no-op updates, etc.).

function diffPatch<T extends object>(before: T | undefined, patch: Partial<T>): AuditChange[] {
  if (!before) return [];
  const out: AuditChange[] = [];
  for (const key of Object.keys(patch) as (keyof T)[]) {
    const a = (before as Record<string, unknown>)[key as string];
    const b = (patch as Record<string, unknown>)[key as string];
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      out.push({ field: key as string, before: a, after: b });
    }
  }
  return out;
}

function buildAuditEntry(
  prev: AppState,
  action: Action,
  actor: { uid?: string; name?: string },
): AuditLogEntry | null {
  const base = {
    id: newId(),
    ts: Date.now(),
    actorUid: actor.uid,
    actorName: actor.name,
  };
  switch (action.type) {
    case "REPLACE_STATE":
    case "LOG_AUDIT":
      return null;

    case "UPDATE_SETTINGS": {
      const changes = diffPatch(prev.settings, action.patch);
      if (changes.length === 0) return null;
      return { ...base, entityType: "settings", action: "update", changes };
    }

    case "ADD_CLIENT":
      return {
        ...base, entityType: "client", action: "create",
        entityId: action.client.id, entityName: action.client.name,
      };
    case "UPDATE_CLIENT": {
      const c = prev.clients.find((x) => x.id === action.id);
      const changes = diffPatch(c, action.patch);
      if (changes.length === 0) return null;
      return {
        ...base, entityType: "client", action: "update",
        entityId: action.id, entityName: c?.name, changes,
      };
    }
    case "DELETE_CLIENT": {
      const c = prev.clients.find((x) => x.id === action.id);
      return {
        ...base, entityType: "client", action: "delete",
        entityId: action.id, entityName: c?.name,
      };
    }

    case "ADD_PROJECT":
      return {
        ...base, entityType: "project", action: "create",
        entityId: action.project.id, entityName: action.project.name,
      };
    case "UPDATE_PROJECT": {
      const p = prev.projects.find((x) => x.id === action.id);
      const changes = diffPatch(p, action.patch);
      if (changes.length === 0) return null;
      return {
        ...base, entityType: "project", action: "update",
        entityId: action.id, entityName: p?.name, changes,
      };
    }
    case "DELETE_PROJECT": {
      const p = prev.projects.find((x) => x.id === action.id);
      return {
        ...base, entityType: "project", action: "delete",
        entityId: action.id, entityName: p?.name,
      };
    }
    case "REORDER_PROJECT": {
      const from = prev.projects.findIndex((x) => x.id === action.id);
      if (from < 0 || from === action.order) return null;
      return {
        ...base, entityType: "project", action: "reorder",
        entityId: action.id, entityName: prev.projects[from].name,
        changes: [{ field: "order", before: from, after: action.order }],
      };
    }

    case "ADD_PERSON":
      return {
        ...base, entityType: "person", action: "create",
        entityId: action.person.id, entityName: action.person.name,
      };
    case "UPDATE_PERSON": {
      const p = prev.people.find((x) => x.id === action.id);
      const changes = diffPatch(p, action.patch);
      if (changes.length === 0) return null;
      return {
        ...base, entityType: "person", action: "update",
        entityId: action.id, entityName: p?.name, changes,
      };
    }
    case "DELETE_PERSON": {
      const p = prev.people.find((x) => x.id === action.id);
      return {
        ...base, entityType: "person", action: "delete",
        entityId: action.id, entityName: p?.name,
      };
    }

    case "ADD_TASK":
      return {
        ...base, entityType: "task", action: "create",
        entityId: action.task.id, entityName: action.task.name,
      };
    case "UPDATE_TASK": {
      const t = prev.tasks.find((x) => x.id === action.id);
      const changes = diffPatch(t, action.patch);
      if (changes.length === 0) return null;
      return {
        ...base, entityType: "task", action: "update",
        entityId: action.id, entityName: t?.name, changes,
      };
    }
    case "DELETE_TASK": {
      const t = prev.tasks.find((x) => x.id === action.id);
      return {
        ...base, entityType: "task", action: "delete",
        entityId: action.id, entityName: t?.name,
      };
    }
    case "REORDER_TASK": {
      const t = prev.tasks.find((x) => x.id === action.id);
      if (!t) return null;
      const changes: AuditChange[] = [];
      if (t.parentId !== action.parentId)
        changes.push({ field: "parentId", before: t.parentId, after: action.parentId });
      if (t.order !== action.order)
        changes.push({ field: "order", before: t.order, after: action.order });
      if (changes.length === 0) return null;
      return {
        ...base, entityType: "task", action: "reorder",
        entityId: action.id, entityName: t.name, changes,
      };
    }

    case "ADD_COMMENT": {
      const t = prev.tasks.find((x) => x.id === action.comment.taskId);
      return {
        ...base, entityType: "comment", action: "create",
        entityId: action.comment.id, entityName: t?.name,
        note: action.comment.text.slice(0, 200),
      };
    }
    case "UPDATE_COMMENT": {
      const c = prev.comments.find((x) => x.id === action.id);
      const changes = diffPatch(c, action.patch);
      if (changes.length === 0) return null;
      const t = c ? prev.tasks.find((x) => x.id === c.taskId) : undefined;
      return {
        ...base, entityType: "comment", action: "update",
        entityId: action.id, entityName: t?.name, changes,
      };
    }
    case "DELETE_COMMENT": {
      const c = prev.comments.find((x) => x.id === action.id);
      const t = c ? prev.tasks.find((x) => x.id === c.taskId) : undefined;
      return {
        ...base, entityType: "comment", action: "delete",
        entityId: action.id, entityName: t?.name,
      };
    }

    case "ADD_TIMELOG": {
      const t = prev.tasks.find((x) => x.id === action.log.taskId);
      return {
        ...base, entityType: "timelog", action: "create",
        entityId: action.log.id, entityName: t?.name,
        note: `${action.log.minutes} min on ${action.log.date}`,
      };
    }
    case "ADD_TIMELOGS": {
      if (action.logs.length === 0) return null;
      const totalMin = action.logs.reduce((s, l) => s + l.minutes, 0);
      return {
        ...base, entityType: "timelog", action: "create",
        note: `Imported ${action.logs.length} entries (${totalMin} min total)`,
      };
    }
    case "UPDATE_TIMELOG": {
      const l = prev.timeLogs.find((x) => x.id === action.id);
      const changes = diffPatch(l, action.patch);
      if (changes.length === 0) return null;
      const t = l ? prev.tasks.find((x) => x.id === l.taskId) : undefined;
      return {
        ...base, entityType: "timelog", action: "update",
        entityId: action.id, entityName: t?.name, changes,
      };
    }
    case "DELETE_TIMELOG": {
      const l = prev.timeLogs.find((x) => x.id === action.id);
      const t = l ? prev.tasks.find((x) => x.id === l.taskId) : undefined;
      return {
        ...base, entityType: "timelog", action: "delete",
        entityId: action.id, entityName: t?.name,
      };
    }
  }
}

interface Ctx {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  syncing: boolean;
  readOnly: boolean;
  hydrated: boolean;
}

const StoreContext = createContext<Ctx | null>(null);

function loadCache(uid: string | null): AppState | null {
  try {
    if (uid) {
      const raw = localStorage.getItem(cacheKey(uid));
      if (raw) return JSON.parse(raw) as AppState;
    }
    // Legacy single-tenant cache (pre-Firebase) – migrate once.
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) return JSON.parse(legacy) as AppState;
  } catch {
    // ignore
  }
  return null;
}

export function StoreProvider({
  children,
  initialState,
  readOnly = false,
  orgId,
}: {
  children: ReactNode;
  initialState?: AppState;
  readOnly?: boolean;
  orgId?: string | null;
}) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  // When orgId is undefined we fall back to the legacy single-tenant path
  // (kept for the read-only viewer which doesn't need orgs).
  const usingOrg = orgId !== undefined;

  const [state, dispatch] = useReducer(reducer, undefined, () =>
    normalizeState(initialState ?? loadCache(null) ?? createSampleState()),
  );
  const [syncing, setSyncing] = useState(false);
  // hydrated = true once we've received the first snapshot from Firestore
  // (or when there's no Firestore to talk to). Until then we don't write
  // back, to avoid clobbering the server with the placeholder sample state.
  const [hydrated, setHydrated] = useState<boolean>(
    () => readOnly || !isFirebaseConfigured || initialState != null,
  );

  // Skip writing back the very first snapshot we receive from Firestore.
  const skipNextWriteRef = useRef(false);
  // Timestamp of the most recent write we've sent to Firestore. Used to
  // identify echo snapshots (server replaying our own write) so we don't
  // clobber unflushed local changes when the echo arrives.
  const lastWriteTsRef = useRef<number>(0);
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);

  // Subscribe to the active org's Firestore document. Firestore is the
  // single source of truth: no localStorage hydration to avoid stale flickers.
  useEffect(() => {
    // If a static initialState was provided (e.g. share-link viewer), skip
    // any Firestore subscription. Otherwise even read-only viewers (org role)
    // need to read live data — only writes are suppressed.
    if (initialState != null) return;
    if (!isFirebaseConfigured) {
      setHydrated(true);
      return;
    }
    if (usingOrg) {
      // No active org yet -> can't sync. Stay un-hydrated so the UI shows
      // a loader rather than the placeholder sample data.
      if (!orgId) {
        setHydrated(false);
        return;
      }
    } else if (!uid) {
      setHydrated(true);
      return;
    }
    setHydrated(false);

    const { db } = getFirebase();
    const ref = usingOrg
      ? doc(db, "organizations", orgId as string, "data", "main")
      : doc(db, "users", uid as string, "data", "main");
    setSyncing(true);
    let firstSnapshot = true;
    const unsub = onSnapshot(
      ref,
      (snap) => {
        setSyncing(false);
        if (snap.exists()) {
          const data = snap.data() as { state?: AppState; updatedAt?: number };
          // Ignore echoes of our own writes — otherwise we'd overwrite
          // unflushed local changes (e.g. CSV imports) sitting in the
          // 150ms write debounce window.
          const snapTs = typeof data.updatedAt === "number" ? data.updatedAt : 0;
          const isEcho =
            !firstSnapshot &&
            lastWriteTsRef.current > 0 &&
            snapTs > 0 &&
            snapTs <= lastWriteTsRef.current;
          if (data.state && !isEcho) {
            skipNextWriteRef.current = true;
            dispatch({ type: "REPLACE_STATE", state: data.state });
          }
        } else if (firstSnapshot && !readOnly) {
          // First-time user: seed with sample.
          const seed = createSampleState();
          skipNextWriteRef.current = true;
          dispatch({ type: "REPLACE_STATE", state: seed });
          const seedTs = Date.now();
          lastWriteTsRef.current = seedTs;
          setDoc(ref, { state: seed, updatedAt: seedTs }).catch(() => {});
        }
        firstSnapshot = false;
        setHydrated(true);
      },
      (err) => {
        console.error("Firestore subscription error:", err);
        setSyncing(false);
        // Even on error we let the UI render so the user is not stuck.
        setHydrated(true);
      },
    );

    return () => {
      unsub();
    };
  }, [uid, readOnly, orgId, usingOrg, initialState]);

  // Debounced write-back: push to Firestore (no local cache).
  const pendingFlushRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (readOnly) return;
    // Never write before we've heard from Firestore at least once,
    // otherwise we'd overwrite real data with the placeholder sample state.
    if (!hydrated) return;
    if (skipNextWriteRef.current) {
      skipNextWriteRef.current = false;
      return;
    }
    if (!isFirebaseConfigured) return;
    if (usingOrg ? !orgId : !uid) return;
    const ts = Date.now();
    const flush = () => {
      const { db } = getFirebase();
      const ref = usingOrg
        ? doc(db, "organizations", orgId as string, "data", "main")
        : doc(db, "users", uid as string, "data", "main");
      lastWriteTsRef.current = ts;
      // Firestore rejects `undefined`. Strip any undefined values
      // recursively before writing so a stray field never silently
      // breaks the sync (and reverts everything on refresh).
      const payload = stripUndefined({ state: stateRef.current, updatedAt: ts });
      setDoc(ref, payload).catch((err) => {
        console.error("Firestore write failed:", err);
      });
    };
    pendingFlushRef.current = flush;
    const handle = setTimeout(() => {
      pendingFlushRef.current = null;
      flush();
    }, 150);
    return () => clearTimeout(handle);
  }, [state, uid, readOnly, hydrated, orgId, usingOrg]);

  // Flush any pending write before the page unloads, so a quick refresh
  // after a keystroke does not lose the unsaved change.
  useEffect(() => {
    if (readOnly) return;
    function onUnload() {
      if (pendingFlushRef.current) {
        pendingFlushRef.current();
        pendingFlushRef.current = null;
      }
    }
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("pagehide", onUnload);
    };
  }, [readOnly]);

  const noopDispatch: React.Dispatch<Action> = () => {};

  // Wrap dispatch so every state-changing action also produces an audit log
  // entry. We read the most recent state via stateRef to capture the "before"
  // values when the action is enqueued.
  const actorName =
    user?.displayName ||
    (user?.email ? user.email.split("@")[0] : undefined) ||
    user?.email ||
    undefined;
  const actorUid = user?.uid;
  const auditDispatch: React.Dispatch<Action> = useCallback(
    (action) => {
      // Avoid recursion: never wrap an explicit LOG_AUDIT.
      if (action.type === "LOG_AUDIT") {
        dispatch(action);
        return;
      }
      const entry = buildAuditEntry(stateRef.current, action, {
        uid: actorUid,
        name: actorName,
      });
      dispatch(action);
      if (entry) dispatch({ type: "LOG_AUDIT", entry });
    },
    [actorUid, actorName],
  );

  const value = useMemo(
    () => ({
      state,
      dispatch: readOnly ? noopDispatch : auditDispatch,
      syncing,
      readOnly,
      hydrated,
    }),
    [state, syncing, readOnly, hydrated, auditDispatch],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Recursively remove fields whose value is `undefined`. Firestore rejects
 *  documents containing undefined values, so we strip them defensively
 *  before every write to keep sync robust. */
function stripUndefined<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = stripUndefined(v);
  }
  return out as T;
}
