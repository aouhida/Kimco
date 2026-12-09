import { STATUS_META, fmtTime12 } from "@/calendar/calendarLogic";
import type { DashAppt } from "@/dashboard/dashboardMath";

interface Props {
  appt: DashAppt;
  todayIso: string;
  showGroup?: boolean;
  hint?: string;
  onOpen: (appt: DashAppt) => void;
}

export function AppointmentLine({ appt, todayIso, showGroup, hint, onOpen }: Props) {
  const meta = STATUS_META[appt.status] ?? { label: appt.status, bg: "bg-slate-100", border: "border-slate-300", text: "text-slate-800" };
  return (
    <button type="button" onClick={() => onOpen(appt)}
      className="flex w-full flex-col gap-0.5 rounded-lg border border-slate-200 p-2.5 text-left text-xs transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-navy-700">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-bold text-slate-900">
          {fmtTime12(appt.appt_time)}{appt.appt_date !== todayIso ? ` · ${appt.appt_date}` : ""}
        </span>
        <span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${meta.bg} ${meta.border} ${meta.text}`}>{meta.label}</span>
      </div>
      <div className="font-semibold text-slate-900">{appt.first_name} {appt.last_name}</div>
      <div className="text-slate-600">
        {appt.building}{showGroup ? ` (${appt.campus})` : ""} · {appt.evaluator}
      </div>
      {hint && <div className="font-semibold text-navy-800">{hint}</div>}
    </button>
  );
}
