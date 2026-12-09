import { useEffect, useRef, useState } from "react";
import type { Account, Branch, Group, Location } from "@/data/setup";
import type { ScopeSelection } from "@/dashboard/dashboardMath";

interface PickerProps {
  label: string;
  items: { id: string; label: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

function MultiPicker({ label, items, selected, onChange }: PickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const summary = selected.length === 0 ? label : selected.length === 1 ? (items.find((i) => i.id === selected[0])?.label ?? `1 selected`) : `${selected.length} selected`;

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={`btn min-w-36 justify-between ${selected.length > 0 ? "border-navy-700 bg-sky-50 text-navy-900 border" : "btn-secondary"}`}>
        <span className="truncate">{summary}</span>
        <span aria-hidden="true" className="text-xs">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-1 max-h-64 w-64 overflow-auto rounded-lg border border-slate-300 bg-white p-2 shadow-lg">
          {selected.length > 0 && (
            <button type="button" className="mb-1.5 text-xs font-semibold text-navy-800 underline" onClick={() => onChange([])}>Clear ({selected.length})</button>
          )}
          {items.length === 0 ? (
            <p className="p-1 text-xs text-slate-500">None available</p>
          ) : (
            <ul className="space-y-0.5 text-sm">
              {items.map((it) => (
                <li key={it.id}>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded px-1.5 hover:bg-slate-50">
                    <input type="checkbox" className="h-4 w-4" checked={selected.includes(it.id)} onChange={() => toggle(it.id)} />
                    <span className="truncate">{it.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

interface Props {
  accounts: Account[];
  branches: Branch[];
  groups: Group[];
  locations: Location[];
  value: ScopeSelection;
  onChange: (next: ScopeSelection) => void;
  onPrint?: () => void;
}

export function ScopeFilter({ accounts, branches, groups, locations, value, onChange, onPrint }: Props) {
  const showAccounts = accounts.length > 1;
  const visibleGroups = groups.filter(
    (g) => (value.accountIds.length === 0 || value.accountIds.includes(g.client_id)) &&
           (value.branchIds.length === 0 || (!!g.branch_id && value.branchIds.includes(g.branch_id)))
  );
  const visibleGroupIds = new Set(visibleGroups.map((g) => g.id));
  const visibleLocs = locations.filter(
    (l) => (value.groupIds.length === 0 ? visibleGroupIds.has(l.campus_id) : value.groupIds.includes(l.campus_id))
  );
  const multiGroup = visibleGroups.length > 1;
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? "";
  const hasAny = value.accountIds.length > 0 || value.branchIds.length > 0 || value.groupIds.length > 0 || value.buildingIds.length > 0;

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      {showAccounts && (
        <MultiPicker label="All accounts" items={accounts.map((a) => ({ id: a.id, label: a.name }))}
          selected={value.accountIds} onChange={(accountIds) => onChange({ accountIds, branchIds: value.branchIds, groupIds: [], buildingIds: [] })} />
      )}
      {branches.length > 0 && (
        <MultiPicker label="All branches" items={branches.map((b) => ({ id: b.id, label: b.name }))}
          selected={value.branchIds} onChange={(branchIds) => onChange({ ...value, branchIds, groupIds: [], buildingIds: [] })} />
      )}
      <MultiPicker label="All groups" items={visibleGroups.map((g) => ({ id: g.id, label: g.name }))}
        selected={value.groupIds} onChange={(groupIds) => onChange({ ...value, groupIds, buildingIds: [] })} />
      <MultiPicker label="All locations" items={visibleLocs.map((l) => ({ id: l.id, label: multiGroup ? `${l.code} · ${groupName(l.campus_id)}` : l.code }))}
        selected={value.buildingIds} onChange={(buildingIds) => onChange({ ...value, buildingIds })} />
      {hasAny && (
        <button type="button" className="btn btn-secondary text-xs" onClick={() => onChange({ accountIds: [], branchIds: [], groupIds: [], buildingIds: [] })}>Reset filters</button>
      )}
      {onPrint && <button type="button" className="btn btn-secondary ml-auto" onClick={onPrint}>Print</button>}
    </div>
  );
}
