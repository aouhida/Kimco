import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import type { Equip } from "@/data/appointments";

interface Props {
  allEquipment: Equip[];
  locationEquipmentIds?: Set<string>;
  selected: string[];
  onChange: (ids: string[]) => void;
  compact?: boolean;
  label?: string;
}

/**
 * Enhanced multi-select equipment picker for Evaluation scheduling.
 * Shows ALL active equipment grouped by machine type so users can pick one or many,
 * highlighting equipment assigned to the selected location.
 */
export function EquipmentConfigPicker({
  allEquipment,
  locationEquipmentIds,
  selected,
  onChange,
  compact = false,
  label = "Equipment to evaluate (select one or more)",
}: Props) {
  const { role } = useAuth();
  const [query, setQuery] = useState("");
  const [onlyLocation, setOnlyLocation] = useState(false);

  const hasLocFilter = (locationEquipmentIds?.size ?? 0) > 0;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, Equip[]>();
    for (const eq of allEquipment) {
      if (onlyLocation && hasLocFilter && !locationEquipmentIds!.has(eq.config_id) && !selectedSet.has(eq.config_id)) {
        continue;
      }
      if (q) {
        const hay = `${eq.equipment_type} ${eq.brand} ${eq.attachment} ${eq.power_train}`.toLowerCase();
        if (!hay.includes(q) && !selectedSet.has(eq.config_id)) continue;
      }
      const list = map.get(eq.equipment_type) ?? [];
      list.push(eq);
      map.set(eq.equipment_type, list);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([type, items]) => ({
        type,
        items: items.sort((a, b) => {
          const aLoc = locationEquipmentIds?.has(a.config_id) ? 0 : 1;
          const bLoc = locationEquipmentIds?.has(b.config_id) ? 0 : 1;
          return aLoc - bLoc || a.brand.localeCompare(b.brand) || a.attachment.localeCompare(b.attachment);
        }),
      }));
  }, [allEquipment, locationEquipmentIds, onlyLocation, hasLocFilter, query, selectedSet]);

  const toggle = (id: string) =>
    onChange(selectedSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <fieldset className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-bold text-slate-900">
          {label}
          {selected.length > 0 && (
            <span className="ml-2 rounded-full bg-navy-900 px-2 py-0.5 text-xs font-semibold text-white">
              {selected.length} selected
            </span>
          )}
        </legend>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {hasLocFilter && (
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
              <button type="button" onClick={() => setOnlyLocation(false)}
                className={`rounded px-2 py-0.5 font-semibold ${!onlyLocation ? "bg-navy-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                All ({allEquipment.length})
              </button>
              <button type="button" onClick={() => setOnlyLocation(true)}
                className={`rounded px-2 py-0.5 font-semibold ${onlyLocation ? "bg-navy-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                At location ({locationEquipmentIds!.size})
              </button>
            </div>
          )}
          {selected.length > 0 && (
            <button type="button" className="font-semibold text-slate-600 underline" onClick={() => onChange([])}>
              Clear
            </button>
          )}
          {role === "admin" && !compact && (
            <Link to="/setup/equipment-combos" className="text-navy-800 underline">
              Manage equipment
            </Link>
          )}
        </div>
      </div>

      {allEquipment.length > 6 && (
        <input
          type="search"
          className="field min-h-9 h-9 bg-white text-xs"
          placeholder="Filter equipment by type, brand, attachment, or power…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}

      {allEquipment.length === 0 ? (
        <p className="text-xs text-slate-600">No active equipment configured yet.</p>
      ) : grouped.length === 0 ? (
        <p className="text-xs text-slate-600">No equipment matches &ldquo;{query}&rdquo;.</p>
      ) : (
        <div className={`${compact ? "max-h-44" : "max-h-64"} space-y-2.5 overflow-y-auto pr-1`}>
          {grouped.map((g) => (
            <div key={g.type} className="space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">{g.type}</div>
              <div className="flex flex-wrap gap-1.5">
                {g.items.map((eq) => {
                  const on = selectedSet.has(eq.config_id);
                  const atLoc = locationEquipmentIds?.has(eq.config_id);
                  return (
                    <label
                      key={eq.config_id}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                        on
                          ? "border-navy-800 bg-navy-900 text-white shadow-sm"
                          : "border-slate-300 bg-white text-slate-800 hover:border-navy-400 hover:bg-sky-50/60"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={on}
                        onChange={() => toggle(eq.config_id)}
                      />
                      <span>{eq.brand} · {eq.attachment} · {eq.power_train}</span>
                      {atLoc && !onlyLocation && (
                        <span className={`rounded px-1 text-[10px] font-semibold ${on ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-900"}`}>
                          Here
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
}
