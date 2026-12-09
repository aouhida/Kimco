import { useState } from "react";
import { plainMessage } from "@/lib/errors";
import { STATUS_META, fmtTime12, type CalAppt } from "@/calendar/calendarLogic";
import { certBadgeClass, certIconGlyph } from "@/components/calendar/CalendarLegend";
import { EvalDetails } from "@/components/calendar/EvalDetails";
import type { Group, Location } from "@/data/setup";
import { fmtDateShort, formatLocationCode } from "@/employees/employeeHelpers";

interface Props {
  appointments: CalAppt[] | undefined;
  isLoading: boolean;
  error: unknown;
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  onEditAppt?: (appt: CalAppt) => void;
  onRefresh: () => void;
}

/** A6 #6: Person's 20 most recent appointments; clicking opens shared EvalDetails. Never shown to Clients. */
export function AppointmentsSection({
  appointments,
  isLoading,
  error,
  locById,
  groupById,
  dupCodes,
  onEditAppt,
  onRefresh,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = (appointments ?? []).find((a) => a.id === selectedId) ?? null;

  return (
    <section className="space-y-2 border-b border-slate-200 pb-3">
      <h3 className="text-sm font-bold text-slate-900">Eval appointments</h3>

      {isLoading && <p role="status" className="text-xs text-slate-600">Loading…</p>}
      {Boolean(error) && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(error)}</p>}

      {!isLoading && !error && (appointments?.length ?? 0) === 0 && (
        <p className="text-xs text-slate-600">None scheduled.</p>
      )}

      {(appointments?.length ?? 0) > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs">
          {appointments!.map((a) => {
            const meta = STATUS_META[a.status] ?? {
              label: a.status,
              bg: "bg-slate-100",
              border: "border-slate-300",
              text: "text-slate-800",
            };
            const loc = formatLocationCode(a.building_id, locById, groupById, dupCodes, a.building, a.campus);
            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(selectedId === a.id ? null : a.id)}
                  className={`flex w-full flex-wrap items-center gap-x-2 gap-y-1 p-2.5 text-left hover:bg-slate-50 ${
                    selectedId === a.id ? "bg-navy-50" : ""
                  }`}
                >
                  <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${meta.bg} ${meta.border} ${meta.text}`}>
                    {meta.label}
                  </span>
                  {a.cert_type && (
                    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${certBadgeClass(a.cert_color)}`}>
                      <span aria-hidden="true">{certIconGlyph(a.cert_icon)}</span>
                      {a.cert_type}
                    </span>
                  )}
                  <span className="font-semibold text-slate-900">
                    {fmtDateShort(a.appt_date)} · {fmtTime12(a.appt_time)}
                  </span>
                  <span className="text-slate-700">{loc}</span>
                  <span className="text-slate-600">· {a.evaluator}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Eval appointment details"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedId(null);
              onRefresh();
            }
          }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto">
            <EvalDetails
              appt={selected}
              onClose={() => {
                setSelectedId(null);
                onRefresh();
              }}
              onSelectAppt={(id) => setSelectedId(id)}
              onEditAppt={
                onEditAppt
                  ? (a) => {
                      setSelectedId(null);
                      onEditAppt(a);
                    }
                  : undefined
              }
            />
          </div>
        </div>
      )}
    </section>
  );
}
