export const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_NAMES = LONG_MONTHS.map((m) => m.slice(0, 3));

export const pad2 = (n: number) => String(n).padStart(2, "0");

/** "Mar" for 2026-03; used for compact chart labels. */
export function shortMonth(ym: string): string {
  return MONTH_NAMES[Number(ym.slice(5, 7)) - 1] ?? ym;
}

export function formatMonth(ym: string, long = false): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${(long ? LONG_MONTHS : MONTH_NAMES)[m - 1]} ${y}`;
}

export function formatDate(date: string | null): string {
  if (!date) return "Undated";
  if (date.length === 7) return formatMonth(date, true);
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${MONTH_NAMES[m - 1]} ${y}`;
}
