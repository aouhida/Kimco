import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { employeesApi, type RosterEmployee } from "@/data/employees";
import type { Group, Location } from "@/data/setup";
import { formatLocationCode } from "@/employees/employeeHelpers";

interface Props {
  employee: RosterEmployee;
  locations: Location[];
  groups: Group[];
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  onMoved: () => void;
}

/** A6 #4: Home location dropdown grouped by group + Move button inserting into transfers. */
export function HomeLocationSection({ employee, locations, groups, locById, groupById, dupCodes, onMoved }: Props) {
  const [targetId, setTargetId] = useState(employee.home_building_id);
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);

  useEffect(() => {
    setTargetId(employee.home_building_id);
    setConfirmMsg(null);
  }, [employee.id, employee.home_building_id]);

  const groupedOptions = useMemo(() => {
    const activeLocs = locations.filter((l) => l.active || l.id === employee.home_building_id);
    const byGroup = new Map<string, { groupName: string; locs: Location[] }>();
    for (const l of activeLocs) {
      const g = groupById.get(l.campus_id);
      const key = l.campus_id;
      let entry = byGroup.get(key);
      if (!entry) {
        entry = { groupName: g?.name ?? "Other", locs: [] };
        byGroup.set(key, entry);
      }
      entry.locs.push(l);
    }
    return [...byGroup.values()].sort((a, b) => a.groupName.localeCompare(b.groupName));
  }, [locations, groupById, employee.home_building_id]);

  const move = useMutation({
    mutationFn: (toBuildingId: string) => employeesApi.moveLocation(employee.id, toBuildingId),
    onSuccess: (_data, toBuildingId) => {
      const label = formatLocationCode(toBuildingId, locById, groupById, dupCodes);
      setConfirmMsg(`Moved to ${label}`);
      onMoved();
    },
  });

  const changed = Boolean(targetId && targetId !== employee.home_building_id);

  return (
    <section className="space-y-2 border-b border-slate-200 pb-3">
      <h3 className="text-sm font-bold text-slate-900">Home location</h3>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Home location"
          className="field min-h-9 h-9 min-w-44 flex-1 text-sm"
          value={targetId}
          onChange={(e) => {
            setTargetId(e.target.value);
            setConfirmMsg(null);
          }}
        >
          {groupedOptions.map((grp) => (
            <optgroup key={grp.groupName} label={grp.groupName}>
              {grp.locs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code}
                  {dupCodes.has(l.code.trim().toLowerCase()) ? ` · ${grp.groupName}` : ""}
                  {!l.active ? " (inactive)" : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-primary min-h-9 h-9 px-3 text-xs"
          disabled={!changed || move.isPending}
          onClick={() => move.mutate(targetId)}
        >
          {move.isPending ? "Moving…" : "Move"}
        </button>
      </div>
      <p className="text-xs text-slate-600">Moving keeps all certifications valid and logs a transfer.</p>
      {confirmMsg && <p role="status" className="text-xs font-semibold text-emerald-800">{confirmMsg}</p>}
      {move.error && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(move.error)}</p>}
    </section>
  );
}
