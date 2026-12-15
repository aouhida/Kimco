import { useEffect, useMemo, useState } from "react";
import { plainMessage } from "@/lib/errors";
import { naturalCompare } from "@/equipment/equipmentLogic";

export interface ListEditorItem {
  id: string;
  name: string;
  sort_order?: number;
  active: boolean;
}

interface Props {
  singularLabel: string; // e.g. "Equipment type", "Brand", "Attachment", "Power train"
  pluralLabel: string;
  hasSortOrder?: boolean;
  sortOrderNote?: string;
  items: ListEditorItem[];
  isLoading: boolean;
  error: unknown;
  usageCounts?: Record<string, number>;
  onAdd: (name: string, sortOrder?: number) => Promise<unknown>;
  onUpdate: (id: string, patch: { name: string; sort_order?: number }) => Promise<unknown>;
  onToggle: (id: string, active: boolean) => Promise<unknown>;
}

/** Generic reusable list editor (EQ-10..EQ-21, A6). */
export function ListEditor({
  singularLabel,
  pluralLabel,
  hasSortOrder = false,
  sortOrderNote,
  items,
  isLoading,
  error,
  usageCounts = {},
  onAdd,
  onUpdate,
  onToggle,
}: Props) {
  const [newName, setNewName] = useState("");
  const [newSort, setNewSort] = useState("99");
  const [addErr, setAddErr] = useState<string | null>(null);
  const [inactiveDup, setInactiveDup] = useState<ListEditorItem | null>(null);
  const [adding, setAdding] = useState(false);

  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [colNameFilter, setColNameFilter] = useState("");
  const [colSortFilter, setColSortFilter] = useState("");

  // Per-row unsaved edits: id -> { name, sort }
  const [drafts, setDrafts] = useState<Record<string, { name: string; sort: string }>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const hasUnsaved = Object.keys(drafts).length > 0;

  // Warn before leaving page with unsaved row edits (A6)
  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsaved]);

  const activeCount = useMemo(() => items.filter((i) => i.active).length, [items]);

  const sortedVisible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cfName = colNameFilter.trim().toLowerCase();
    const cfSort = colSortFilter.trim();

    const filtered = items.filter((item) => {
      if (!showOff && !item.active) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      if (cfName && !item.name.toLowerCase().includes(cfName)) return false;
      if (hasSortOrder && cfSort && !String(item.sort_order ?? 99).includes(cfSort)) return false;
      return true;
    });

    return filtered.sort((a, b) => {
      if (hasSortOrder) {
        const diff = (a.sort_order ?? 99) - (b.sort_order ?? 99);
        if (diff !== 0) return diff;
      }
      return naturalCompare(a.name, b.name);
    });
  }, [items, showOff, search, colNameFilter, colSortFilter, hasSortOrder]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddErr(null);
    setInactiveDup(null);
    setToast(null);

    const trimmed = newName.trim();
    if (!trimmed) {
      setAddErr(`Enter a ${singularLabel.toLowerCase()} name.`);
      return;
    }

    const existing = items.find((i) => i.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setAddErr(`That ${singularLabel.toLowerCase()} already exists.`);
      if (!existing.active) setInactiveDup(existing);
      return;
    }

    const sortNum = hasSortOrder ? (newSort.trim() === "" ? 99 : Number(newSort)) : undefined;
    if (hasSortOrder && (sortNum === undefined || Number.isNaN(sortNum))) {
      setAddErr("Sort order must be a number.");
      return;
    }

    setAdding(true);
    try {
      await onAdd(trimmed, sortNum);
      setNewName("");
      setNewSort("99");
      setToast(`${singularLabel} added`);
    } catch (err) {
      const msg = plainMessage(err);
      if (/duplicate|unique/i.test(msg)) {
        setAddErr(`That ${singularLabel.toLowerCase()} already exists.`);
      } else {
        setAddErr(msg);
      }
    } finally {
      setAdding(false);
    }
  };

  const handleTurnBackOn = async (item: ListEditorItem) => {
    setAddErr(null);
    setInactiveDup(null);
    setTogglingId(item.id);
    try {
      await onToggle(item.id, true);
      setNewName("");
      setToast(`${item.name} turned back on`);
    } catch (err) {
      setAddErr(plainMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const getDraft = (item: ListEditorItem) =>
    drafts[item.id] ?? { name: item.name, sort: String(item.sort_order ?? 99) };

  const isDirty = (item: ListEditorItem) => {
    const d = drafts[item.id];
    if (!d) return false;
    if (d.name !== item.name) return true;
    if (hasSortOrder && d.sort !== String(item.sort_order ?? 99)) return true;
    return false;
  };

  const updateDraft = (item: ListEditorItem, patch: Partial<{ name: string; sort: string }>) => {
    setRowErr(null);
    const current = getDraft(item);
    const next = { ...current, ...patch };
    const sameAsOriginal =
      next.name === item.name && (!hasSortOrder || next.sort === String(item.sort_order ?? 99));
    setDrafts((prev) => {
      const copy = { ...prev };
      if (sameAsOriginal) delete copy[item.id];
      else copy[item.id] = next;
      return copy;
    });
  };

  const handleSaveRow = async (item: ListEditorItem) => {
    const d = getDraft(item);
    const trimmed = d.name.trim();
    setRowErr(null);
    setToast(null);
    if (!trimmed) {
      setRowErr(`Enter a ${singularLabel.toLowerCase()} name.`);
      return;
    }
    const dup = items.find((i) => i.id !== item.id && i.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (dup) {
      setRowErr(`That ${singularLabel.toLowerCase()} already exists.`);
      return;
    }
    const sortNum = hasSortOrder ? (d.sort.trim() === "" ? 99 : Number(d.sort)) : undefined;
    if (hasSortOrder && (sortNum === undefined || Number.isNaN(sortNum))) {
      setRowErr("Sort order must be a number.");
      return;
    }

    setSavingId(item.id);
    try {
      await onUpdate(item.id, hasSortOrder ? { name: trimmed, sort_order: sortNum } : { name: trimmed });
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      setToast("Saved");
    } catch (err) {
      setRowErr(plainMessage(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleRow = async (item: ListEditorItem) => {
    setRowErr(null);
    setToast(null);
    const nextActive = !item.active;
    const usedBy = usageCounts[item.id] ?? 0;

    if (!nextActive && usedBy > 0) {
      const ok = window.confirm(
        `${item.name} is used by ${usedBy} active combo${usedBy === 1 ? "" : "s"}. Existing combos keep working, but it will no longer appear when adding new combos. Turn off?`,
      );
      if (!ok) return;
    }

    setTogglingId(item.id);
    try {
      await onToggle(item.id, nextActive);
      setToast(nextActive ? "Turned on" : "Turned off");
    } catch (err) {
      setRowErr(plainMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Add card (EQ-12) */}
      <form className="card space-y-3" onSubmit={(e) => void handleAdd(e)} noValidate>
        <h3 className="text-base font-bold text-slate-900">Add {singularLabel.toLowerCase()}</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1 max-w-sm">
            <label className="label" htmlFor={`le-add-name-${singularLabel}`}>
              Name *
            </label>
            <input
              id={`le-add-name-${singularLabel}`}
              className="field"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setAddErr(null);
                setInactiveDup(null);
              }}
              placeholder={`New ${singularLabel.toLowerCase()}…`}
            />
          </div>
          {hasSortOrder && (
            <div className="w-32">
              <label className="label" htmlFor={`le-add-sort-${singularLabel}`}>
                Sort order
              </label>
              <input
                id={`le-add-sort-${singularLabel}`}
                type="number"
                className="field"
                value={newSort}
                onChange={(e) => setNewSort(e.target.value)}
              />
            </div>
          )}
          <button type="submit" className="btn btn-primary" disabled={adding}>
            {adding ? "Adding…" : "Add"}
          </button>
        </div>
        {sortOrderNote && <p className="text-xs text-slate-600">{sortOrderNote}</p>}
        {addErr && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm font-semibold text-red-800">
            <span>{addErr}</span>
            {inactiveDup && (
              <button
                type="button"
                className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs"
                disabled={togglingId === inactiveDup.id}
                onClick={() => void handleTurnBackOn(inactiveDup)}
              >
                Turn &ldquo;{inactiveDup.name}&rdquo; back on
              </button>
            )}
          </div>
        )}
      </form>

      {/* Toolbar: Search, Show turned off, count (EQ-13) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-64">
            <label className="sr-only" htmlFor={`le-search-${singularLabel}`}>
              Search {pluralLabel}
            </label>
            <input
              id={`le-search-${singularLabel}`}
              type="search"
              className="field"
              placeholder={`Search ${pluralLabel.toLowerCase()}…`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={showOff}
              onChange={(e) => setShowOff(e.target.checked)}
            />
            Show turned off
          </label>
          {hasUnsaved && (
            <span className="badge badge-warn">Unsaved row changes</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {toast && (
            <span role="status" className="badge badge-ok">
              {toast}
            </span>
          )}
          <span className="text-sm font-medium text-slate-700">
            {sortedVisible.length} shown · {activeCount} active
          </span>
        </div>
      </div>

      {(error || rowErr) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {rowErr ?? plainMessage(error)}
        </p>
      )}

      {/* Table with per-column filters and inline row editing (EQ-14..EQ-18) */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{pluralLabel}</caption>
          <thead className="bg-slate-100 text-xs text-slate-700">
            <tr>
              <th className="p-2.5">Name</th>
              {hasSortOrder && <th className="p-2.5 w-32">Sort order</th>}
              <th className="p-2.5">Usage</th>
              <th className="p-2.5 w-24">Active</th>
              <th className="p-2.5 w-28">Save</th>
            </tr>
            <tr className="border-t border-slate-200 bg-slate-50">
              <th className="p-1.5">
                <input
                  aria-label={`Filter ${pluralLabel} name`}
                  className="field min-h-8 h-8 text-xs"
                  placeholder="Filter name…"
                  value={colNameFilter}
                  onChange={(e) => setColNameFilter(e.target.value)}
                />
              </th>
              {hasSortOrder && (
                <th className="p-1.5">
                  <input
                    aria-label="Filter sort order"
                    className="field min-h-8 h-8 text-xs"
                    placeholder="Filter…"
                    value={colSortFilter}
                    onChange={(e) => setColSortFilter(e.target.value)}
                  />
                </th>
              )}
              <th className="p-1.5" />
              <th className="p-1.5" />
              <th className="p-1.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {isLoading && (
              <tr>
                <td colSpan={hasSortOrder ? 5 : 4} className="p-4 text-center text-slate-600">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && sortedVisible.length === 0 && (
              <tr>
                <td colSpan={hasSortOrder ? 5 : 4} className="p-4 text-center text-slate-600">
                  No {pluralLabel.toLowerCase()} match.
                </td>
              </tr>
            )}
            {sortedVisible.map((item) => {
              const d = getDraft(item);
              const dirty = isDirty(item);
              const usedBy = usageCounts[item.id] ?? 0;
              return (
                <tr key={item.id} className={item.active ? "" : "bg-slate-50 text-slate-500 opacity-75"}>
                  <td className="p-2">
                    <input
                      aria-label={`Name for ${item.name}`}
                      className="field min-h-9 h-9 text-sm"
                      value={d.name}
                      onChange={(e) => updateDraft(item, { name: e.target.value })}
                    />
                  </td>
                  {hasSortOrder && (
                    <td className="p-2">
                      <input
                        type="number"
                        aria-label={`Sort order for ${item.name}`}
                        className="field min-h-9 h-9 w-24 text-sm"
                        value={d.sort}
                        onChange={(e) => updateDraft(item, { sort: e.target.value })}
                      />
                    </td>
                  )}
                  <td className="p-2 text-xs text-slate-600 whitespace-nowrap">
                    Used by {usedBy} active combo{usedBy === 1 ? "" : "s"}
                  </td>
                  <td className="p-2">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        aria-label={`${item.name} active`}
                        checked={item.active}
                        disabled={togglingId === item.id}
                        onChange={() => void handleToggleRow(item)}
                      />
                      <span className="sr-only">{item.active ? "Active" : "Turned off"}</span>
                    </label>
                  </td>
                  <td className="p-2">
                    <button
                      type="button"
                      className={`btn min-h-9 h-9 px-3 text-xs ${dirty ? "btn-primary" : "btn-secondary opacity-50"}`}
                      disabled={!dirty || savingId === item.id}
                      onClick={() => void handleSaveRow(item)}
                    >
                      {savingId === item.id ? "Saving…" : "Save"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
