import { useState } from "react";
import { plainMessage } from "@/lib/errors";
import type { CertRow } from "@/data/evals";
import type { Group, Location } from "@/data/setup";
import { fmtDateShort, formatLocationCode } from "@/employees/employeeHelpers";

interface Props {
  certs: CertRow[] | undefined;
  isLoading: boolean;
  error: unknown;
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
}

const CERT_BADGE: Record<string, string> = {
  Active: "badge-ok",
  Expiring: "badge-warn",
  Expired: "badge-bad",
  "Pending approval": "badge-warn",
  Void: "badge-off",
  Superseded: "badge-off",
};

const CURRENT_STATUSES = new Set(["Active", "Expiring", "Expired"]);

/** A6 #3: Certifications from v_certifications. Status is never computed in the browser. */
export function CertificationsSection({ certs, isLoading, error, locById, groupById, dupCodes }: Props) {
  const [showHistory, setShowHistory] = useState(false);

  const visible = (certs ?? []).filter((c) => showHistory || CURRENT_STATUSES.has(c.status));

  return (
    <section className="space-y-2 border-b border-slate-200 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Certifications</h3>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={showHistory}
            onChange={(e) => setShowHistory(e.target.checked)}
          />
          Show history (replaced, void, corrected)
        </label>
      </div>

      {isLoading && <p role="status" className="text-xs text-slate-600">Loading…</p>}
      {Boolean(error) && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(error)}</p>}

      {!isLoading && !error && visible.length === 0 && (
        <p className="text-xs text-slate-600">No certifications yet.</p>
      )}

      {visible.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="p-2">Equipment</th>
                <th className="p-2">Location</th>
                <th className="p-2">Expires</th>
                <th className="p-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visible.map((c) => {
                const locLabel = formatLocationCode(
                  c.cert_building_id,
                  locById,
                  groupById,
                  dupCodes,
                  c.cert_building,
                  c.cert_campus
                );
                const isHistoryRow = !CURRENT_STATUSES.has(c.status);
                return (
                  <tr key={c.certification_id} className={isHistoryRow ? "bg-slate-50/70 text-slate-500" : ""}>
                    <td className="p-2">
                      <div className="font-semibold text-slate-900">{c.equipment_type}</div>
                      <div className="text-[11px] text-slate-600">
                        {c.brand} · {c.attachment} · {c.power_train}
                      </div>
                    </td>
                    <td className="p-2 whitespace-nowrap">{locLabel}</td>
                    <td className="p-2 whitespace-nowrap">
                      <div>{fmtDateShort(c.expires_on)}</div>
                      <div className="text-[11px] text-slate-500">eval {fmtDateShort(c.issued_on)}</div>
                    </td>
                    <td className="p-2">
                      <span className={`badge ${CERT_BADGE[c.status] ?? "badge-off"}`}>{c.status}</span>
                      {c.void_reason && <div className="mt-0.5 text-[11px] text-slate-600">{c.void_reason}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
