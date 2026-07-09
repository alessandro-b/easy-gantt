import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { useAuth } from "../auth";
import { getFirebase, isFirebaseConfigured } from "../firebase";
import { newId } from "./store";
import type { Organization, OrgMember, OrgRole, UserProfile } from "../types";

interface OrgCtx {
  /** True until the user profile + active org are loaded the first time. */
  ready: boolean;
  profile: UserProfile | null;
  activeOrg: Organization | null;
  /** Org docs the user belongs to (for the switcher). */
  orgs: Organization[];
  members: OrgMember[];
  myRole: OrgRole | null;
  switchOrg: (orgId: string) => Promise<void>;
  createOrg: (name: string) => Promise<string>;
  renameOrg: (name: string, orgId?: string) => Promise<void>;
  /** Set or clear the org logo (data URL, or null to remove). */
  setOrgLogo: (logoUrl: string | null, orgId?: string) => Promise<void>;
  inviteMember: (email: string, role: OrgRole) => Promise<void>;
  removeMember: (uid: string) => Promise<void>;
  changeMemberRole: (uid: string, role: OrgRole) => Promise<void>;
  leaveOrg: (orgId?: string) => Promise<void>;
}

const OrgContext = createContext<OrgCtx | null>(null);

function userRef(uid: string) {
  const { db } = getFirebase();
  return doc(db, "users", uid);
}

function orgRef(orgId: string) {
  const { db } = getFirebase();
  return doc(db, "organizations", orgId);
}

function memberRef(orgId: string, uid: string) {
  const { db } = getFirebase();
  return doc(db, "organizations", orgId, "members", uid);
}

async function loadProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(userRef(uid));
  if (!snap.exists()) return null;
  return snap.data() as UserProfile;
}

/** Build a member doc, omitting undefined fields (Firestore rejects them). */
function buildMember(
  uid: string,
  email: string,
  displayName: string | undefined,
  role: OrgRole,
): OrgMember {
  // Email must be lowercase to satisfy the invite-acceptance rule.
  const m: OrgMember = { uid, email: email.toLowerCase(), role, addedAt: Date.now() };
  if (displayName) m.displayName = displayName;
  return m;
}

/** Build a profile doc, omitting undefined displayName. */
function buildProfile(
  uid: string,
  email: string,
  displayName: string | undefined,
  activeOrgId: string,
  orgIds: string[],
): UserProfile {
  const p: UserProfile = { uid, email, activeOrgId, orgIds };
  if (displayName) p.displayName = displayName;
  return p;
}

/**
 * On first login, create a "Personal" org and migrate any pre-existing
 * `users/{uid}/data/main` document into it.
 */
async function bootstrapNewUser(
  uid: string,
  email: string,
  displayName: string | undefined,
): Promise<UserProfile> {
  const { db } = getFirebase();
  const orgId = newId();
  const now = Date.now();

  // Look for legacy pre-multi-tenant data so we don't lose anything.
  let legacyState: unknown = null;
  try {
    const legacy = await getDoc(doc(db, "users", uid, "data", "main"));
    if (legacy.exists()) {
      const d = legacy.data() as { state?: unknown };
      legacyState = d.state ?? null;
    }
  } catch {
    // ignore – fresh user has no legacy doc
  }

  // 1) Create the org doc first so per-document rule evaluation on the
  //    member create can `get()` the org (writeBatch evaluates each write
  //    against the pre-batch snapshot, so we cannot do this in one batch).
  const orgDoc: Organization = {
    id: orgId,
    name: "Personal",
    ownerUid: uid,
    createdAt: now,
  };
  await setDoc(orgRef(orgId), orgDoc);

  // 2) Owner-member next so that subsequent writes (legacy data) pass the
  //    `canEdit(orgId)` rule which requires membership.
  const memberDoc = buildMember(uid, email, displayName, "owner");
  await setDoc(memberRef(orgId, uid), memberDoc);

  // 3) Optional legacy migration + profile (safe to batch now).
  const batch = writeBatch(db);
  if (legacyState) {
    batch.set(doc(db, "organizations", orgId, "data", "main"), {
      state: legacyState,
      updatedAt: now,
    });
  }
  const profile = buildProfile(uid, email, displayName, orgId, [orgId]);
  batch.set(userRef(uid), profile);
  await batch.commit();
  return profile;
}

/**
 * Look for invites addressed to this email and accept them automatically
 * (add the user to the org). Returns the list of org ids joined.
 */
async function acceptPendingInvites(uid: string, email: string, displayName: string | undefined): Promise<string[]> {
  const { db } = getFirebase();
  const invQ = query(
    collection(db, "invites"),
    where("email", "==", email.toLowerCase()),
  );
  const snap = await getDocs(invQ);
  if (snap.empty) return [];
  const joined: string[] = [];
  for (const d of snap.docs) {
    const inv = d.data() as { orgId: string; role: OrgRole; email?: string };
    const memberPayload = {
      ...buildMember(uid, email, displayName, inv.role),
      inviteId: d.id,
    };
    try {
      // Step 1: create the member doc (relies on the invite still existing).
      await setDoc(memberRef(inv.orgId, uid), memberPayload);
    } catch (err) {
      console.error("Failed to accept invite", d.id, err);
      continue;
    }
    try {
      // Step 2: delete the invite (best-effort; member already created).
      await deleteDoc(d.ref);
    } catch (err) {
      console.warn("Failed to delete invite", d.id, err);
    }
    joined.push(inv.orgId);
  }
  return joined;
}

/**
 * Verify the user is actually a member of every org listed in their profile.
 * If a previous bootstrap left the profile with an org id but no member doc
 * (e.g. due to an older Firestore rules version), re-create the org +
 * owner-member so the rest of the app can read it.
 */
async function repairProfile(
  p: UserProfile,
  uid: string,
  email: string,
  displayName: string | undefined,
): Promise<UserProfile> {
  const validOrgIds: string[] = [];
  let activeOrgId = p.activeOrgId;
  for (const orgId of p.orgIds ?? []) {
    try {
      const memberSnap = await getDoc(memberRef(orgId, uid));
      if (memberSnap.exists()) {
        validOrgIds.push(orgId);
        continue;
      }
      // Missing member doc — try to repair if we own the org (or it doesn't exist).
      const orgSnap = await getDoc(orgRef(orgId));
      if (!orgSnap.exists()) {
        // Recreate the org as ours.
        await setDoc(orgRef(orgId), {
          id: orgId,
          name: "Personal",
          ownerUid: uid,
          createdAt: Date.now(),
        } satisfies Organization);
      } else {
        const o = orgSnap.data() as Organization;
        if (o.ownerUid !== uid) {
          // We don't own it and we're not a member — keep the entry; if the
          // user has a pending invite it will be accepted in the next step.
          validOrgIds.push(orgId);
          continue;
        }
      }
      await setDoc(memberRef(orgId, uid), buildMember(uid, email, displayName, "owner"));
      validOrgIds.push(orgId);
    } catch (err) {
      // Permission denied usually means the user isn't a member yet but
      // might have a pending invite — keep the orgId, don't drop it here.
      console.warn("Repair: keeping orgId despite error", orgId, err);
      validOrgIds.push(orgId);
    }
  }
  if (validOrgIds.length === 0) {
    // Fall back to creating a fresh Personal org.
    return await bootstrapNewUser(uid, email, displayName);
  }
  if (!activeOrgId || !validOrgIds.includes(activeOrgId)) {
    activeOrgId = validOrgIds[0];
  }
  if (
    validOrgIds.length !== (p.orgIds ?? []).length ||
    activeOrgId !== p.activeOrgId
  ) {
    await updateDoc(userRef(uid), { orgIds: validOrgIds, activeOrgId });
    return { ...p, orgIds: validOrgIds, activeOrgId };
  }
  return p;
}

export function OrgProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const email = user?.email ?? "";
  const displayName = user?.displayName ?? undefined;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [ready, setReady] = useState(false);
  const bootstrappedRef = useRef(false);

  // Bootstrap profile + accept invites on first login.
  useEffect(() => {
    if (!isFirebaseConfigured || !uid) {
      setProfile(null);
      setOrgs([]);
      setMembers([]);
      setReady(false);
      bootstrappedRef.current = false;
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        let p = await loadProfile(uid);
        if (!p) {
          p = await bootstrapNewUser(uid, email, displayName);
        } else {
          p = await repairProfile(p, uid, email, displayName);
        }
        // Accept any invites that were waiting for this email.
        const joined = await acceptPendingInvites(uid, email, displayName);
        if (joined.length) {
          const merged = Array.from(new Set([...(p.orgIds ?? []), ...joined]));
          await updateDoc(userRef(uid), { orgIds: merged });
          p = { ...p, orgIds: merged };
        }
        if (!cancelled) {
          setProfile(p);
          bootstrappedRef.current = true;
        }
      } catch (err) {
        console.error("Org bootstrap failed", err);
        if (!cancelled) setReady(true); // unblock UI even on error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, email, displayName]);

  // Subscribe to user profile (kept in sync if changed elsewhere).
  useEffect(() => {
    if (!uid || !bootstrappedRef.current) return;
    const unsub = onSnapshot(userRef(uid), (snap) => {
      if (snap.exists()) setProfile(snap.data() as UserProfile);
    });
    return unsub;
  }, [uid, profile?.uid]);

  // Subscribe to all orgs the user belongs to.
  useEffect(() => {
    if (!profile?.orgIds?.length) {
      setOrgs([]);
      return;
    }
    const unsubs = profile.orgIds.map((id) =>
      onSnapshot(orgRef(id), (snap) => {
        if (!snap.exists()) {
          setOrgs((prev) => prev.filter((o) => o.id !== id));
          return;
        }
        const o = snap.data() as Organization;
        setOrgs((prev) => {
          const idx = prev.findIndex((x) => x.id === id);
          if (idx === -1) return [...prev, o];
          const next = prev.slice();
          next[idx] = o;
          return next;
        });
      }),
    );
    return () => unsubs.forEach((u) => u());
  }, [profile?.orgIds?.join("|")]);

  // Subscribe to members of the active org.
  useEffect(() => {
    const orgId = profile?.activeOrgId;
    if (!orgId) {
      setMembers([]);
      setReady(true);
      return;
    }
    const { db } = getFirebase();
    const unsub = onSnapshot(
      collection(db, "organizations", orgId, "members"),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as OrgMember);
        setMembers(list);
        setReady(true);
      },
      (err) => {
        console.error("Members subscription failed", err);
        setReady(true);
      },
    );
    return unsub;
  }, [profile?.activeOrgId]);

  const activeOrg = useMemo(
    () => orgs.find((o) => o.id === profile?.activeOrgId) ?? null,
    [orgs, profile?.activeOrgId],
  );
  const myRole = useMemo<OrgRole | null>(() => {
    if (!uid) return null;
    return members.find((m) => m.uid === uid)?.role ?? null;
  }, [members, uid]);

  const value = useMemo<OrgCtx>(
    () => ({
      ready,
      profile,
      activeOrg,
      orgs,
      members,
      myRole,
      async switchOrg(orgId) {
        if (!uid) return;
        await updateDoc(userRef(uid), { activeOrgId: orgId });
      },
      async createOrg(name) {
        if (!uid) throw new Error("Not signed in");
        const orgId = newId();
        const now = Date.now();
        const { db } = getFirebase();
        // Org doc must exist before member-create rules can `get()` it.
        await setDoc(orgRef(orgId), {
          id: orgId,
          name,
          ownerUid: uid,
          createdAt: now,
        } satisfies Organization);
        const batch = writeBatch(db);
        batch.set(memberRef(orgId, uid), buildMember(uid, email, displayName, "owner"));
        const nextIds = Array.from(new Set([...(profile?.orgIds ?? []), orgId]));
        batch.update(userRef(uid), { orgIds: nextIds, activeOrgId: orgId });
        await batch.commit();
        return orgId;
      },
      async renameOrg(name, orgId) {
        const targetId = orgId ?? activeOrg?.id;
        if (!targetId) return;
        await updateDoc(orgRef(targetId), { name });
      },
      async setOrgLogo(logoUrl, orgId) {
        const targetId = orgId ?? activeOrg?.id;
        if (!targetId) return;
        // Firestore rejects `undefined`; use deleteField-equivalent via empty string
        // is awkward — instead pass null which Firestore stores as null. The
        // type allows the field to be absent, and we treat null as "no logo".
        await updateDoc(orgRef(targetId), { logoUrl: logoUrl ?? null });
      },
      async inviteMember(targetEmail, role) {
        if (!activeOrg) throw new Error("No active org");
        const lower = targetEmail.trim().toLowerCase();
        if (!lower) throw new Error("Invalid email");
        const { db } = getFirebase();
        // Deterministic id so rules can verify the invite exists when the
        // invitee creates their own member doc.
        const inviteId = `${activeOrg.id}_${lower}`;
        await setDoc(doc(db, "invites", inviteId), {
          id: inviteId,
          orgId: activeOrg.id,
          orgName: activeOrg.name,
          email: lower,
          role,
          invitedBy: uid ?? "",
          createdAt: Date.now(),
        });
      },
      async removeMember(targetUid) {
        if (!activeOrg) return;
        await deleteDoc(memberRef(activeOrg.id, targetUid));
      },
      async changeMemberRole(targetUid, role) {
        if (!activeOrg) return;
        await updateDoc(memberRef(activeOrg.id, targetUid), { role });
      },
      async leaveOrg(orgId) {
        if (!uid) return;
        const targetId = orgId ?? activeOrg?.id;
        if (!targetId) return;
        const { db } = getFirebase();
        // Check ownership: cannot leave if user is the only owner.
        const membersSnap = await getDocs(collection(db, "organizations", targetId, "members"));
        const owners = membersSnap.docs.filter((d) => (d.data() as OrgMember).role === "owner");
        const meIsOwner = owners.some((d) => d.id === uid);
        if (meIsOwner && owners.length === 1) {
          throw new Error("You are the only owner of this organization. Promote another member to owner before leaving.");
        }
        const remaining = (profile?.orgIds ?? []).filter((id) => id !== targetId);
        const batch = writeBatch(db);
        batch.delete(memberRef(targetId, uid));
        const update: Record<string, unknown> = { orgIds: remaining };
        if (activeOrg?.id === targetId) {
          update.activeOrgId = remaining[0] ?? null;
        }
        batch.update(userRef(uid), update);
        await batch.commit();
      },
    }),
    [ready, profile, activeOrg, orgs, members, myRole, uid, email, displayName],
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg(): OrgCtx {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error("useOrg must be used inside OrgProvider");
  return ctx;
}

/** Returns the org context if available, or null when used outside OrgProvider. */
export function useOrgOptional(): OrgCtx | null {
  return useContext(OrgContext);
}
