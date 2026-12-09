import { useEffect, useMemo, useRef, useState } from "react";
import { IconPrinter, IconX } from "@tabler/icons-react";
import {
  OPEN_STATUSES,
  STATUS_META,
  fmtTime12,
  parseIsoDate,
  type CalAppt,
} from "@/calendar/calendarLogic";
import type { Equip } from "@/data/appointments";
import type { Location } from "@/data/setup";
import { equipLabel } from "@/data/evals";
import { reportsApi } from "@/data/reports";

interface Props {
  open: boolean;
  primaryAppt: CalAppt;
  members: CalAppt[];
  equipment: Equip[];
  location?: Location;
  onClose: () => void;
}

function fmtEndTime(timeStr: string, durationMin: number): string {
  const [hStr, mStr] = timeStr.split(":");
  const startMin = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
  const endMin = (startMin + durationMin) % (24 * 60);
  const eh = Math.floor(endMin / 60);
  const em = endMin % 60;
  return fmtTime12(`${String(eh).padStart(2, "0")}:${String(em).padStart(2, "0")}:00`);
}

/**
 * Printable Instructor Evaluation Roster Sheet opened from any Calendar Entry.
 * Renders a screen preview inside a dialog and prints cleanly via `.print-area` on US Letter portrait.
 */
export function InstructorRosterModal({
  open,
  primaryAppt,
  members,
  equipment,
  location,
  onClose,
}: Props) {
  const [includeInactive, setIncludeInactive] = useState(false);
  const [blankRows, setBlankRows] = useState(2);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const equipById = useMemo(
    () => new Map(equipment.map((e) => [e.config_id, equipLabel(e)])),
    [equipment]
  );

  const inactiveCount = useMemo(
    () => members.filter((m) => !OPEN_STATUSES.has(m.status)).length,
    [members]
  );

  const rows = useMemo(() => {
    const filtered = includeInactive
      ? members
      : members.filter((m) => OPEN_STATUSES.has(m.status) || members.length === 1);
    return [...filtered].sort((a, b) =>
      `${a.last_name}, ${a.first_name}`.localeCompare(`${b.last_name}, ${b.first_name}`)
    );
  }, [members, includeInactive]);

  const allSessionEquipment = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const r of rows) {
      for (const cid of r.config_ids ?? []) {
        const label = equipById.get(cid);
        if (label && !seen.has(label)) {
          seen.add(label);
          list.push(label);
        }
      }
    }
    return list;
  }, [rows, equipById]);

  const certTypesList = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.cert_type) set.add(r.cert_type);
    }
    return [...set];
  }, [rows]);

  const sessionNotes = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.notes?.trim()) set.add(r.notes.trim());
    }
    return [...set];
  }, [rows]);

  if (!open) return null;

  const dateLabel = parseIsoDate(primaryAppt.appt_date).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const timeRange = `${fmtTime12(primaryAppt.appt_time)} – ${fmtEndTime(primaryAppt.appt_time, primaryAppt.duration_min)} (${primaryAppt.duration_min} min)`;
  const addressLine = location
    ? [location.street, [location.city, location.state].filter(Boolean).join(", "), location.zip].filter(Boolean).join(" ")
    : "";
  const printedAt = new Date().toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const handlePrint = () => {
    void reportsApi.logPrint(
      "Printed instructor roster sheet",
      rows.length === 1 ? primaryAppt.employee_id : null,
      `${primaryAppt.appt_date} ${primaryAppt.building} (${rows.length} scheduled)`
    );
    const el = sheetRef.current;
    if (!el) { window.print(); return; }
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((n) => n.outerHTML).join("\n");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Instructor Roster — ${primaryAppt.appt_date} ${primaryAppt.building}</title>${styles}<style>@page{size:letter portrait;margin:0.45in}body{margin:0;background:#fff;color:#0f172a;-webkit-print-color-adjust:exact;print-color-adjust:exact}.roster-sheet{padding:0!important;max-width:none!important}.roster-row,.roster-footer{break-inside:avoid}</style></head><body>${el.outerHTML}</body></html>`;
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    if (!doc || !iframe.contentWindow) { iframe.remove(); window.print(); return; }
    doc.open(); doc.write(html); doc.close();
    const cleanup = () => { iframe.remove(); };
    iframe.contentWindow.onafterprint = cleanup;
    setTimeout(() => { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); setTimeout(cleanup, 60000); }, 150);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Instructor evaluation roster sheet"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-3 sm:p-6 print:static print:block print:bg-white print:p-0"
    >
      <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none">
        {/* Screen-only toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5 rounded-t-xl">
          <div>
            <h2 className="text-base font-bold text-slate-900">Instructor Roster Sheet</h2>
            <p className="text-xs text-slate-600">
              Ready to print on US Letter · {rows.length} {rows.length === 1 ? "person" : "people"} listed
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {inactiveCount > 0 && members.length > 1 && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                />
                Include cancelled/declined ({inactiveCount})
              </label>
            )}

            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              Walk-in rows:
              <select
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                value={blankRows}
                onChange={(e) => setBlankRows(Number(e.target.value))}
              >
                <option value={0}>0</option>
                <option value={2}>2</option>
                <option value={4}>4</option>
                <option value={6}>6</option>
              </select>
            </label>

            <button type="button" className="btn btn-primary min-h-9 h-9 px-3.5 text-xs" onClick={handlePrint}>
              <IconPrinter size={16} aria-hidden="true" />
              Print roster sheet
            </button>

            <button
              type="button"
              aria-label="Close roster sheet preview"
              className="btn btn-secondary min-h-9 h-9 px-3 text-xs"
              onClick={onClose}
            >
              <IconX size={16} aria-hidden="true" />
              Close
            </button>
          </div>
        </div>

        {/* Printable sheet area */}
        <div ref={sheetRef} className="print-area roster-sheet p-6 text-slate-950 print:p-0">
          {/* Top header */}
          <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-950">
                INSTRUCTOR EVALUATION ROSTER
              </h1>
              <p className="text-xs font-medium text-slate-600">
                Forklift Certification · Practical Evaluation Sign-In &amp; Sign-Off Sheet
              </p>
            </div>
            <div className="text-right text-xs">
              <div className="inline-block rounded border border-slate-800 bg-slate-100 px-2.5 py-0.5 font-bold uppercase tracking-wide text-slate-900">
                {rows.length > 1 ? `Group Session · ${rows.length} Scheduled` : "Individual Session"}
              </div>
              <div className="mt-1 text-[11px] text-slate-600">Printed {printedAt}</div>
            </div>
          </div>

          {/* Session details grid */}
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-slate-300 bg-slate-50/70 p-3 text-xs sm:grid-cols-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Date</div>
              <div className="font-semibold text-slate-950">{dateLabel}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Time &amp; Duration</div>
              <div className="font-semibold text-slate-950">{timeRange}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Instructor / Certifier</div>
              <div className="font-semibold text-slate-950">{primaryAppt.evaluator}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Location</div>
              <div className="font-semibold text-slate-950">
                {primaryAppt.building} · {primaryAppt.campus}
                {addressLine ? <span className="font-normal text-slate-700"> — {addressLine}</span> : null}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Certification Type</div>
              <div className="font-semibold text-slate-950">
                {certTypesList.length > 0 ? certTypesList.join(", ") : "—"}
              </div>
            </div>
          </div>

          {/* Equipment to stage + Session notes */}
          {(allSessionEquipment.length > 0 || sessionNotes.length > 0) && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {allSessionEquipment.length > 0 && (
                <div className="rounded border border-slate-300 px-3 py-2 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    Equipment Needed On Floor
                  </div>
                  <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-medium text-slate-900">
                    {allSessionEquipment.map((eq) => (
                      <li key={eq}>• {eq}</li>
                    ))}
                  </ul>
                </div>
              )}
              {sessionNotes.length > 0 && (
                <div className="rounded border border-slate-300 px-3 py-2 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    Session Notes
                  </div>
                  <p className="mt-1 text-slate-900">{sessionNotes.join(" · ")}</p>
                </div>
              )}
            </div>
          )}

          {/* Attendee roster table */}
          <div className="mt-4">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-y-2 border-slate-900 bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-900">
                  <th className="w-7 border-r border-slate-300 px-1.5 py-2 text-center">#</th>
                  <th className="border-r border-slate-300 px-2 py-2">Operator Name &amp; EID</th>
                  <th className="border-r border-slate-300 px-2 py-2">Equipment</th>
                  <th className="w-24 border-r border-slate-300 px-2 py-2 text-center">Pre-Check</th>
                  <th className="w-28 border-r border-slate-300 px-2 py-2 text-center">Result</th>
                  <th className="w-40 px-2 py-2">Operator Signature</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-400 border-b-2 border-slate-900">
                {rows.map((m, idx) => {
                  const personEquip = (m.config_ids ?? [])
                    .map((id) => equipById.get(id))
                    .filter((x): x is string => Boolean(x));
                  const statusLabel = STATUS_META[m.status]?.label ?? m.status;
                  const showCertOnRow = certTypesList.length > 1 && m.cert_type;
                  return (
                    <tr key={m.id} className="roster-row align-top">
                      <td className="border-r border-slate-300 px-1.5 py-3 text-center font-semibold text-slate-700">
                        {idx + 1}
                      </td>
                      <td className="border-r border-slate-300 px-2 py-2.5">
                        <div className="font-bold text-slate-950">
                          {m.first_name} {m.last_name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-700">
                          EID: <span className="font-mono font-semibold">{m.bullhorn_id}</span>
                          {showCertOnRow ? ` · ${m.cert_type}` : ""}
                          {!OPEN_STATUSES.has(m.status) ? ` · [${statusLabel}]` : ""}
                        </div>
                        {(m.due_at_visit?.length ?? 0) > 0 && OPEN_STATUSES.has(m.status) && (
                          <div className="mt-1 text-[10px] font-bold text-amber-900">
                            Due at visit: {m.due_at_visit!.join(", ")}
                          </div>
                        )}
                      </td>
                      <td className="border-r border-slate-300 px-2 py-2.5 text-[11px] text-slate-900">
                        {personEquip.length > 0 ? (
                          <ul className="space-y-0.5">
                            {personEquip.map((eq) => (
                              <li key={eq}>{eq}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="border-r border-slate-300 px-2 py-2.5 text-[11px] text-slate-800">
                        <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                          <span className="inline-block h-3.5 w-3.5 rounded-[2px] border border-slate-700" />
                          <span>ID / Test</span>
                        </div>
                      </td>
                      <td className="border-r border-slate-300 px-2 py-2.5 text-[11px] text-slate-900">
                        <div className="flex items-center justify-center gap-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block h-3.5 w-3.5 rounded-[2px] border border-slate-700" />
                            Pass
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block h-3.5 w-3.5 rounded-[2px] border border-slate-700" />
                            Fail
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-center gap-1 text-[10px] text-slate-600">
                          <span className="inline-block h-3 w-3 rounded-[2px] border border-slate-500" />
                          No-show
                        </div>
                      </td>
                      <td className="px-2 py-2.5 align-bottom">
                        <div className="mt-5 border-b border-slate-500" />
                      </td>
                    </tr>
                  );
                })}

                {Array.from({ length: blankRows }).map((_, idx) => (
                  <tr key={`blank-${idx}`} className="roster-row align-top">
                    <td className="border-r border-slate-300 px-1.5 py-3.5 text-center text-slate-400">
                      {rows.length + idx + 1}
                    </td>
                    <td className="border-r border-slate-300 px-2 py-3.5">
                      <div className="text-[10px] text-slate-400">Walk-in Name / EID</div>
                    </td>
                    <td className="border-r border-slate-300 px-2 py-3.5" />
                    <td className="border-r border-slate-300 px-2 py-3.5 text-[11px] text-slate-700">
                      <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                        <span className="inline-block h-3.5 w-3.5 rounded-[2px] border border-slate-500" />
                        <span>ID / Test</span>
                      </div>
                    </td>
                    <td className="border-r border-slate-300 px-2 py-3.5 text-[11px] text-slate-700">
                      <div className="flex items-center justify-center gap-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block h-3.5 w-3.5 rounded-[2px] border border-slate-500" />
                          Pass
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block h-3.5 w-3.5 rounded-[2px] border border-slate-500" />
                          Fail
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-3.5 align-bottom">
                      <div className="mt-4 border-b border-slate-400" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Instructor Sign-off Footer */}
          <div className="roster-footer mt-5 space-y-3 rounded-lg border border-slate-400 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2.5">
              <span className="font-bold uppercase tracking-wide text-slate-800">Session Tally</span>
              <div className="flex flex-wrap items-center gap-4 font-semibold text-slate-800">
                <span>Scheduled: {rows.length}</span>
                <span>Passed: ______</span>
                <span>Failed: ______</span>
                <span>No-Show: ______</span>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Instructor Remarks / Equipment Issues
              </div>
              <div className="mt-4 border-b border-slate-300" />
              <div className="mt-5 border-b border-slate-300" />
            </div>

            <div className="grid grid-cols-3 gap-6 pt-3">
              <div className="col-span-2">
                <div className="mt-4 border-b border-slate-800" />
                <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                  Instructor Signature ({primaryAppt.evaluator})
                </div>
              </div>
              <div>
                <div className="mt-4 border-b border-slate-800" />
                <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                  Date
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
