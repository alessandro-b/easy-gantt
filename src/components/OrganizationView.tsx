import { useMemo, useRef, useState } from "react";
import { useOrg } from "../state/org";
import type { OrgRole } from "../types";
import { IconPencil, IconCheck, IconX } from "./Icons";
import { OrgAvatar } from "./OrgAvatar";
import { fileToResizedDataUrl } from "../utils/imageResize";
import { OrgSettingsCards } from "./SettingsView";

export function OrganizationView() {
  const {
    profile,
    activeOrg,
    orgs,
    members,
    myRole,
    renameOrg,
    setOrgLogo,
    inviteMember,
    removeMember,
    changeMemberRole,
  } = useOrg();
  const [editingName, setEditingName] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrgRole>("editor");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!profile || !activeOrg) {
    return (
      <div className="entity-page">
        <div className="entity-header">
          <div>
            <h2>Organization</h2>
            <p className="entity-sub">Loading…</p>
          </div>
        </div>
      </div>
    );
  }
  const isOwner = myRole === "owner";

  // Show the current user first; others sorted by name then email.
  const sortedMembers = useMemo(() => {
    const me = profile?.uid;
    return [...members].sort((a, b) => {
      if (a.uid === me) return -1;
      if (b.uid === me) return 1;
      const an = (a.displayName || a.email || "").toLowerCase();
      const bn = (b.displayName || b.email || "").toLowerCase();
      return an.localeCompare(bn);
    });
  }, [members, profile?.uid]);

  function startRename(orgId: string, currentName: string) {
    setRenameVal(currentName);
    setEditingName(orgId);
    setMsg(null);
  }
  function cancelRename() {
    setEditingName(null);
    setRenameVal("");
  }
  async function commitRename() {
    const trimmed = renameVal.trim();
    const targetId = editingName;
    if (!targetId) return;
    const target = orgs.find((o) => o.id === targetId);
    if (!trimmed || (target && trimmed === target.name)) {
      setEditingName(null);
      return;
    }
    setBusy(true);
    try {
      await renameOrg(trimmed, targetId);
      setMsg("Organization renamed");
      setEditingName(null);
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleInvite() {
    if (!inviteEmail.trim()) return;
    setBusy(true);
    try {
      await inviteMember(inviteEmail.trim(), inviteRole);
      setInviteEmail("");
      setMsg(`Invite created for ${inviteEmail.trim()}. They will join automatically on their next sign-in.`);
    } catch (e) { setMsg(String(e)); }
    finally { setBusy(false); }
  }

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  async function handleLogoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!f) return;
    setBusy(true);
    try {
      const mime: "image/png" | "image/jpeg" =
        f.type === "image/png" ? "image/png" : "image/jpeg";
      const dataUrl = await fileToResizedDataUrl(f, 128, mime, 0.9);
      await setOrgLogo(dataUrl);
      setMsg("Logo updated");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  async function handleLogoRemove() {
    setBusy(true);
    try {
      await setOrgLogo(null);
      setMsg("Logo removed");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="entity-page">
      <div className="entity-header">
        <div className="org-header-title">
          <h2 className="org-title-row">
            <span>Organization</span>
          </h2>
          <p className="entity-sub">
            Shared with all members of the organization.
          </p>
        </div>
        <div className="org-header-meta">
          <span className={`role-pill role-${myRole}`}>{myRole}</span>
          <span className="badge badge-muted">{members.length} {members.length === 1 ? "member" : "members"}</span>
        </div>
      </div>

      <div className="settings-grid">
        <section className="settings-card">
          <h3 className="settings-card-title">Profile</h3>
          <p className="settings-card-sub">
            The organization name and logo are shown in the topbar and the sidebar.
            Square images work best — we resize them to 128px before saving.
          </p>
          <div className="settings-card-body">
            <div className="settings-fields">
              <label className="ent-field">
                <span className="ent-field-label">Name</span>
                {editingName === activeOrg.id ? (
                  <div className="org-rename-row">
                    <input
                      autoFocus
                      value={renameVal}
                      onChange={(e) => setRenameVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename();
                        if (e.key === "Escape") cancelRename();
                      }}
                      disabled={busy}
                    />
                    <button className="ghost icon-btn" onClick={commitRename} disabled={busy} title="Save">
                      <IconCheck size={14} />
                    </button>
                    <button className="ghost icon-btn" onClick={cancelRename} disabled={busy} title="Cancel">
                      <IconX size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="org-rename-row">
                    <input value={activeOrg.name} disabled readOnly />
                    {isOwner && (
                      <button
                        type="button"
                        className="ghost icon-btn"
                        onClick={() => startRename(activeOrg.id, activeOrg.name)}
                        title="Rename organization"
                        disabled={busy}
                      >
                        <IconPencil size={14} />
                      </button>
                    )}
                  </div>
                )}
              </label>
            </div>
            <div className="settings-block">
              <span className="ent-field-label">Logo</span>
              <div className="org-logo-row">
                <OrgAvatar name={activeOrg.name} logoUrl={activeOrg.logoUrl} size={56} />
                <div className="org-logo-actions">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={handleLogoFile}
                  />
                  <button
                    className="hf-btn"
                    onClick={() => logoInputRef.current?.click()}
                    disabled={busy || !isOwner}
                    title={isOwner ? undefined : "Only owners can change the logo"}
                  >
                    {activeOrg.logoUrl ? "Replace logo…" : "Upload logo…"}
                  </button>
                  {activeOrg.logoUrl && (
                    <button
                      className="hf-btn ghost"
                      onClick={handleLogoRemove}
                      disabled={busy || !isOwner}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <h3 className="settings-card-title">Members</h3>
          <p className="settings-card-sub">
            People with access to this organization's data.
          </p>

          <div className="settings-card-body">
          <div className="org-members">
            {sortedMembers.map((m) => (
              <div key={m.uid} className="org-member-row">
                <div className="account-avatar small" aria-hidden="true">
                  {(m.displayName || m.email || "?").charAt(0).toUpperCase()}
                </div>
                <div className="org-member-info">
                  <div className="org-member-name">
                    {m.displayName || m.email}
                    {m.uid === profile.uid && <span className="badge badge-muted">you</span>}
                  </div>
                  {m.displayName && <div className="org-member-email">{m.email}</div>}
                </div>
                {isOwner && m.uid !== profile.uid ? (
                  <select
                    value={m.role}
                    onChange={(e) => changeMemberRole(m.uid, e.target.value as OrgRole)}
                  >
                    <option value="owner">Owner</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                ) : (
                  <span className={`role-pill role-${m.role}`}>{m.role}</span>
                )}
                {isOwner && m.uid !== profile.uid && (
                  <button
                    className="ghost danger"
                    onClick={() => {
                      if (confirm(`Remove ${m.email} from ${activeOrg.name}?`)) removeMember(m.uid);
                    }}
                  >Remove</button>
                )}
              </div>
            ))}
          </div>

          {isOwner && (
            <div className="settings-block">
              <span className="ent-field-label">Invite member</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  type="email"
                  placeholder="email@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  style={{ flex: "1 1 200px" }}
                />
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as OrgRole)}>
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                  <option value="owner">Owner</option>
                </select>
                <button className="ghost" disabled={busy} onClick={handleInvite}>Send invite</button>
              </div>
              <p className="settings-card-sub" style={{ marginTop: 6 }}>
                The invitee will join on next sign-in if they use this email address.
              </p>
            </div>
          )}
          {msg && <p className="settings-card-sub" style={{ marginTop: 8 }}>{msg}</p>}
          </div>
        </section>

        <OrgSettingsCards />
      </div>
    </div>
  );
}
