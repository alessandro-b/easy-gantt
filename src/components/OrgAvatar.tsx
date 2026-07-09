/**
 * Renders an organization "avatar":
 *  - the org's logo image when `logoUrl` is set;
 *  - otherwise a colored square with the first 1–2 letters of the name.
 */
export function OrgAvatar({
  name,
  logoUrl,
  size = 22,
  className = "",
}: {
  name: string;
  logoUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const trimmed = (name || "").trim();
  const initials = (() => {
    if (!trimmed) return "?";
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return trimmed.slice(0, 2).toUpperCase();
  })();
  const style: React.CSSProperties = {
    width: size,
    height: size,
    fontSize: Math.max(9, Math.round(size * 0.45)),
  };
  if (logoUrl) {
    return (
      <span className={`org-avatar-img ${className}`} style={style} aria-hidden="true">
        <img src={logoUrl} alt="" />
      </span>
    );
  }
  return (
    <span
      className={`org-avatar-letters ${className}`}
      style={style}
      aria-hidden="true"
      data-seed={trimmed}
    >
      {initials}
    </span>
  );
}
