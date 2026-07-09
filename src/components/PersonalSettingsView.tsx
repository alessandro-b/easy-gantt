import { useEffect, useState } from "react";
import { useAuth, evaluatePasswordStrength } from "../auth";
import { useOrgOptional } from "../state/org";
import { OrgAvatar } from "./OrgAvatar";
import { IconPlus, IconCheck, IconX } from "./Icons";
import { collection, getDocs } from "firebase/firestore";
import { getFirebase } from "../firebase";
import type { OrgRole } from "../types";

export function PersonalSettingsView() {
  return (
    <div className="entity-page">
      <div className="entity-header">
        <div>
          <h2>Personal settings</h2>
          <p className="entity-sub">
            Your account and the organizations you belong to. These settings are personal —
            they are not shared with other members.
          </p>
        </div>
      </div>

      <div className="settings-grid">
        <AccountCard />
        <OrganizationsCard />
      </div>
    </div>
  );
}

function AccountCard() {
  const { user, sendVerificationEmail, refreshUser, changePassword, signOut } = useAuth();
  const [busy, setBusy] = useState<null | "verify" | "refresh" | "password">(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showPwForm, setShowPwForm] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");

  if (!user) return null;
  const providerId = user.providerData[0]?.providerId ?? "";
  const isPasswordUser = providerId === "password";
  const verified = user.emailVerified;
  const strength = evaluatePasswordStrength(newPw);
  const pwValid = strength.score >= 2 && newPw === confirmPw && currentPw.length > 0;

  function clearMsgs() {
    setMsg(null);
    setErr(null);
  }

  async function handleVerify() {
    clearMsgs();
    setBusy("verify");
    try {
      await sendVerificationEmail();
      setMsg("Verification email sent. Check your inbox.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not send verification email");
    } finally {
      setBusy(null);
    }
  }

  async function handleRefresh() {
    clearMsgs();
    setBusy("refresh");
    try {
      await refreshUser();
      setMsg("Status refreshed.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not refresh status");
    } finally {
      setBusy(null);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    clearMsgs();
    if (!pwValid) {
      setErr("Check the new password and confirmation.");
      return;
    }
    setBusy("password");
    try {
      await changePassword(currentPw, newPw);
      setMsg("Password updated.");
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      setShowPwForm(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not change password");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="settings-card account-card">
      <h3 className="settings-card-title">Account</h3>
      <p className="settings-card-sub">Your sign-in details, email verification and password.</p>

      <div className="settings-card-body">
      <div className="account-row">
        <div className="account-avatar" aria-hidden="true">
          {(user.displayName || user.email || "?").charAt(0).toUpperCase()}
        </div>
        <div className="account-info">
          {user.displayName && <div className="account-name">{user.displayName}</div>}
          <div className="account-email">
            {user.email}
            {verified ? (
              <span className="badge badge-ok" title="Email verified">✓ Verified</span>
            ) : (
              <span className="badge badge-warn" title="Email not verified">Unverified</span>
            )}
          </div>
          <div className="account-provider">
            Signed in with {providerId === "google.com" ? "Google" : providerId === "password" ? "email & password" : providerId || "unknown"}
          </div>
        </div>
      </div>

      {!verified && (
        <div className="settings-block">
          <span className="ent-field-label">Email verification</span>
          <p className="settings-card-sub">
            We sent you a verification link. After clicking it, refresh status here.
          </p>
          <div className="account-actions">
            <button className="primary" onClick={handleVerify} disabled={busy !== null}>
              {busy === "verify" ? "Sending…" : "Send verification email"}
            </button>
            <button className="ghost" onClick={handleRefresh} disabled={busy !== null}>
              {busy === "refresh" ? "Checking…" : "I've verified, refresh"}
            </button>
          </div>
        </div>
      )}

      {isPasswordUser && (
        <div className="settings-block">
          <div className="account-block-head">
            <span className="ent-field-label">Password</span>
            {!showPwForm && (
              <button className="ghost" onClick={() => { clearMsgs(); setShowPwForm(true); }}>
                Change password
              </button>
            )}
          </div>
          {showPwForm && (
            <form onSubmit={handleChangePassword} className="account-pw-form">
              <label className="ent-field">
                <span className="ent-field-label">Current password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                />
              </label>
              <label className="ent-field">
                <span className="ent-field-label">New password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                />
              </label>
              {newPw && (
                <PasswordStrengthInline score={strength.score} label={strength.label} reason={strength.reason} />
              )}
              <label className="ent-field">
                <span className="ent-field-label">Confirm new password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                />
              </label>
              {confirmPw && newPw !== confirmPw && (
                <p className="login-error">Passwords do not match.</p>
              )}
              <div className="account-actions">
                <button type="submit" className="primary" disabled={busy !== null || !pwValid}>
                  {busy === "password" ? "Saving…" : "Update password"}
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setShowPwForm(false);
                    setCurrentPw("");
                    setNewPw("");
                    setConfirmPw("");
                    clearMsgs();
                  }}
                  disabled={busy !== null}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="settings-block">
        <button className="ghost danger" onClick={() => signOut()}>Sign out</button>
      </div>

      {msg && <p className="account-msg ok">{msg}</p>}
      {err && <p className="account-msg err">{err}</p>}
      </div>
    </section>
  );
}

function PasswordStrengthInline({ score, label, reason }: { score: 0 | 1 | 2 | 3 | 4; label: string; reason?: string }) {
  const colors = ["#9ca3af", "#ef4444", "#f59e0b", "#10b981", "#059669"];
  return (
    <div className="pw-strength">
      <div className="pw-strength-bars">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className="pw-strength-bar"
            style={{ background: i <= score ? colors[score] : "var(--border, #e5e7eb)" }}
          />
        ))}
      </div>
      <span className="pw-strength-label" style={{ color: colors[score] }}>
        {label}{reason ? ` · ${reason}` : ""}
      </span>
    </div>
  );
}

function OrganizationsCard() {
  const ctx = useOrgOptional();
  const [creating, setCreating] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [onlyOwnerMap, setOnlyOwnerMap] = useState<Record<string, boolean | null>>({});

  const orgs = ctx?.orgs ?? [];
  const activeOrg = ctx?.activeOrg ?? null;
  const me = ctx?.profile?.uid;

  useEffect(() => {
    if (!me || orgs.length === 0) return;
    let cancelled = false;
    setOnlyOwnerMap((prev) => {
      const next: Record<string, boolean | null> = {};
      for (const o of orgs) next[o.id] = prev[o.id] ?? null;
      return next;
    });
    (async () => {
      const { db } = getFirebase();
      const result: Record<string, boolean | null> = {};
      await Promise.all(
        orgs.map(async (o) => {
          try {
            const snap = await getDocs(collection(db, "organizations", o.id, "members"));
            const owners = snap.docs.filter((d) => (d.data() as { role?: OrgRole }).role === "owner");
            const meIsOwner = owners.some((d) => d.id === me);
            result[o.id] = meIsOwner && owners.length === 1;
          } catch {
            result[o.id] = true;
          }
        }),
      );
      if (!cancelled) setOnlyOwnerMap(result);
    })();
    return () => { cancelled = true; };
  }, [orgs, me]);

  if (!ctx || !activeOrg) return null;

  async function handleCreate() {
    if (!ctx) return;
    const trimmed = newOrgName.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await ctx.createOrg(trimmed);
      setNewOrgName("");
      setCreating(false);
      setMsg(`Organization "${trimmed}" created`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitch(orgId: string) {
    if (!ctx) return;
    if (orgId === activeOrg?.id) return;
    setBusy(true);
    try {
      await ctx.switchOrg(orgId);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave(orgId: string, name: string) {
    if (!ctx) return;
    if (!confirm(`Leave "${name}"? You will lose access to its data.`)) return;
    setBusy(true);
    try {
      await ctx.leaveOrg(orgId);
      setMsg(`Left "${name}".`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-card">
      <h3 className="settings-card-title">Your organizations</h3>
      <p className="settings-card-sub">
        Workspaces you belong to. Switch between them, leave one, or create a new one.
        To rename an organization or change its logo, open it from the sidebar and go to the Organization page.
      </p>
      <div className="settings-card-body">
        <div className="org-list">
          {orgs.map((o) => {
            const isActive = o.id === activeOrg.id;
            const isOnlyOwnerHere = onlyOwnerMap[o.id] !== false;
            return (
              <div key={o.id} className={`org-list-item ${isActive ? "active" : ""} static`}>
                <OrgAvatar name={o.name} logoUrl={o.logoUrl} size={22} />
                <div className="org-member-info">
                  <div className="org-member-name">{o.name}</div>
                </div>
                {isActive ? (
                  <span className="badge badge-ok">Active</span>
                ) : (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => handleSwitch(o.id)}
                    disabled={busy}
                  >
                    Switch
                  </button>
                )}
                {orgs.length > 1 && (
                  <button
                    type="button"
                    className="ghost danger"
                    onClick={() => handleLeave(o.id, o.name)}
                    disabled={busy || isOnlyOwnerHere}
                    title={
                      isOnlyOwnerHere
                        ? "You are the only owner. Promote another member to owner before leaving."
                        : "Leave organization"
                    }
                  >
                    Leave
                  </button>
                )}
              </div>
            );
          })}

          {creating ? (
            <div className="org-list-item creating">
              <div className="account-avatar small org-avatar add" aria-hidden="true">
                <IconPlus size={14} />
              </div>
              <input
                autoFocus
                placeholder="New organization name"
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreate();
                  if (e.key === "Escape") { setCreating(false); setNewOrgName(""); }
                }}
                disabled={busy}
              />
              <button className="ghost icon-btn" onClick={handleCreate} disabled={busy || !newOrgName.trim()} title="Create">
                <IconCheck size={14} />
              </button>
              <button
                className="ghost icon-btn"
                onClick={() => { setCreating(false); setNewOrgName(""); }}
                disabled={busy}
                title="Cancel"
              >
                <IconX size={14} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="org-list-item add"
              onClick={() => setCreating(true)}
              disabled={busy}
            >
              <div className="account-avatar small org-avatar add" aria-hidden="true">
                <IconPlus size={14} />
              </div>
              <div className="org-member-info">
                <div className="org-member-name muted">Create new organization</div>
              </div>
            </button>
          )}
        </div>
        {msg && <p className="account-msg ok">{msg}</p>}
      </div>
    </section>
  );
}
