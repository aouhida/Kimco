import { useMemo, useState } from "react";
import type { Branch, Division, Group, Location } from "@/data/setup";

interface Props {
  id: string;
  label?: string;
  value: string;
  onChange: (buildingId: string) => void;
  locations: Location[];
  groups: Group[];
  branches: Branch[];
  divisions: Division[];
  includeInactiveId?: string;
  required?: boolean;
  errorId?: string;
}

/**
 * Shared LocationPicker (Add Employee A2, defect D2):
 * Search box above a grouped dropdown of active locations the user can see,
 * grouped under "Division · Group" headings, always showing the group beside the code.
 */
export function LocationPicker({
  id,
  label = "Location",
  value,
  onChange,
  locations,
  groups,
  branches,
  divisions,
  includeInactiveId,
  required,
  errorId,
}: Props) {
  const [search, setSearch] = useState("");

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const branchById = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const divisionById = useMemo(() => new Map(divisions.map((d) => [d.id, d])), [divisions]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeLocs = locations.filter((l) => l.active || l.id === includeInactiveId || l.id === value);

    const map = new Map<string, { heading: string; groupName: string; locs: Location[] }>();
    for (const loc of activeLocs) {
      const grp = groupById.get(loc.campus_id);
      const br = grp?.branch_id ? branchById.get(grp.branch_id) : undefined;
      const div = br?.division_id ? divisionById.get(br.division_id) : undefined;
      const groupName = grp?.name ?? "Other";
      const heading = div ? `${div.name} · ${groupName}` : groupName;

      if (q) {
        const hay = `${loc.code} ${loc.city} ${loc.state} ${groupName} ${br?.name ?? ""} ${div?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q) && loc.id !== value) continue;
      }

      let bucket = map.get(loc.campus_id);
      if (!bucket) {
        bucket = { heading, groupName, locs: [] };
        map.set(loc.campus_id, bucket);
      }
      bucket.locs.push(loc);
    }

    return [...map.values()].sort((a, b) => a.heading.localeCompare(b.heading));
  }, [locations, groupById, branchById, divisionById, search, includeInactiveId, value]);

  const totalMatches = grouped.reduce((sum, g) => sum + g.locs.length, 0);

  return (
    <div className="space-y-1.5">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        type="search"
        aria-label={`Search ${label.toLowerCase()}`}
        placeholder="Type to find a location, group or branch"
        className="field"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <select
        id={id}
        required={required}
        aria-describedby={errorId}
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{totalMatches === 0 ? "No matching locations" : "Choose a location…"}</option>
        {grouped.map((g) => (
          <optgroup key={g.heading} label={g.heading}>
            {g.locs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} · {g.groupName}
                {l.city ? ` (${l.city}, ${l.state})` : ""}
                {!l.active ? " [inactive]" : ""}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
