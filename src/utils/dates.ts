// Date helpers (no external deps). All "iso" strings are yyyy-mm-dd in local tz.

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function addDays(iso: string, days: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function diffDays(a: string, b: string): number {
  const ms = fromISO(b).getTime() - fromISO(a).getTime();
  return Math.round(ms / 86400000);
}

export function isWorkingDay(
  iso: string,
  workingWeekdays: boolean[],
  holidays: string[],
): boolean {
  if (holidays.includes(iso)) return false;
  // JS getDay: 0=Sun..6=Sat. Map to Mon..Sun array.
  const jsDay = fromISO(iso).getDay();
  const idx = jsDay === 0 ? 6 : jsDay - 1;
  return !!workingWeekdays[idx];
}

export function addWorkingDays(
  iso: string,
  days: number,
  workingWeekdays: boolean[],
  holidays: string[],
): string {
  if (days === 0) return iso;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  let cur = iso;
  while (remaining > 0) {
    cur = addDays(cur, step);
    if (isWorkingDay(cur, workingWeekdays, holidays)) remaining--;
  }
  return cur;
}

export function networkDays(
  startISO: string,
  endISO: string,
  workingWeekdays: boolean[],
  holidays: string[],
): number {
  if (diffDays(startISO, endISO) < 0) return 0;
  let count = 0;
  let cur = startISO;
  while (diffDays(cur, endISO) >= 0) {
    if (isWorkingDay(cur, workingWeekdays, holidays)) count++;
    cur = addDays(cur, 1);
  }
  return count;
}

export function startOfWeek(iso: string, weekStart: 0 | 1): string {
  const d = fromISO(iso);
  const jsDay = d.getDay();
  const delta = (jsDay - weekStart + 7) % 7;
  d.setDate(d.getDate() - delta);
  return toISO(d);
}

export function isoWeekLabel(iso: string): string {
  // ISO week number.
  const d = fromISO(iso);
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `W${String(weekNo).padStart(2, "0")}`;
}

export function formatShort(iso: string): string {
  const d = fromISO(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function todayISO(): string {
  return toISO(new Date());
}
