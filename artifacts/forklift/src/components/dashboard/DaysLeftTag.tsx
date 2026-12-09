import { formatDaysLeft } from "@/dashboard/dashboardMath";

export function DaysLeftTag({ daysLeft }: { daysLeft: number | null }) {
  if (daysLeft === null) return <span className="text-xs text-slate-500">—</span>;
  const { text, tone } = formatDaysLeft(daysLeft);
  const cls = tone === "red"
    ? "bg-red-100 text-red-900 font-semibold"
    : tone === "amber"
      ? "bg-amber-100 text-amber-900 font-semibold"
      : "bg-slate-100 text-slate-700";
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${cls}`}>{text}</span>;
}
