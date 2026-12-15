import { useMemo, useState } from "react";
import type { RosterEmployee } from "@/data/employees";
import type { Group, Location } from "@/data/setup";
import { formatLocationCode } from "@/employees/employeeHelpers";

interface Props {
  employees: RosterEmployee[];
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  selectedId: string;
  onSelect: (emp: RosterEmployee) => void;
}

/** Shared active-employee picker (TR-10). Searches by any part of name or EID, up to 12 matches. */
export function EmployeePicker({ employees, locById, groupById, dupCodes, selectedId, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const activeEmployees = useMemo(() => employees.filter((e) => e.status === "active"), [employees]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return activeEmployees
      .filter((e) => {
        const hay = `${e.last_name}, ${e.first_name} ${e.first_name} ${e.last_name} ${e.bullhorn_id}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => `${a.last_name}, ${a.first_name}`.localeCompare(`${b.last_name}, ${b.first_name}`))
      .slice(0, 12);
  }, [activeEmployees, query]);

  const trimmed = query.trim();

  return (
    <div className="relative max-w-xl">
      <label className="label" htmlFor="tr-emp-search">
        Search name or EID
      </label>
      <input
        id="tr-emp-search"
        type="search"
        className="field"
        placeholder="Search name or EID"
        autoComplete="off"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
      />
      {open && trimmed.length > 0 && (
        <div className="mt-1 rounded-lg border border-slate-300 bg-white shadow-sm">
          {matches.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-slate-600">No active employee matches.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto" role="listbox" aria-label="Matching employees">
              {matches.map((emp) => {
                const locLabel = formatLocationCode(emp.home_building_id, locById, groupById, dupCodes);
                const isSelected = emp.id === selectedId;
                return (
                  <li key={emp.id}>
                    <button
                      type="button"
                      className={`flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition hover:bg-sky-50 ${
                        isSelected ? "bg-navy-50 font-semibold text-navy-950" : "text-slate-900"
                      }`}
                      onClick={() => {
                        onSelect(emp);
                        setQuery("");
                        setOpen(false);
                      }}
                    >
                      <span>
                        <strong>
                          {emp.last_name}, {emp.first_name}
                        </strong>{" "}
                        · {emp.bullhorn_id} · {locLabel}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
