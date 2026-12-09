import { plainMessage } from "@/lib/errors";
import type { TransferRow } from "@/data/employees";
import type { Group, Location } from "@/data/setup";
import { fmtDateShort, formatLocationCode } from "@/employees/employeeHelpers";

interface Props {
  transfers: TransferRow[] | undefined;
  isLoading: boolean;
  error: unknown;
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
}

/** A6 #9: Location history (employees = edit). One line per transfer, newest first. Hidden when none. */
export function LocationHistory({ transfers, isLoading, error, locById, groupById, dupCodes }: Props) {
  if (!isLoading && !error && (!transfers || transfers.length === 0)) {
    return null;
  }

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-bold text-slate-900">Location history</h3>
      {isLoading && <p role="status" className="text-xs text-slate-600">Loading…</p>}
      {Boolean(error) && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(error)}</p>}
      {(transfers?.length ?? 0) > 0 && (
        <ul className="space-y-1 text-xs text-slate-700">
          {transfers!.map((t) => {
            const fromLabel = t.from_building_id
              ? formatLocationCode(t.from_building_id, locById, groupById, dupCodes)
              : "Initial";
            const toLabel = formatLocationCode(t.to_building_id, locById, groupById, dupCodes);
            return (
              <li key={t.id}>
                <span className="font-medium text-slate-900">{fmtDateShort(t.effective_date)}</span>: {fromLabel} → {toLabel}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
