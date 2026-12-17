import { useMemo, useState, type FormEvent } from "react";
import { IconAlertTriangle, IconPlus, IconSearch, IconX } from "@tabler/icons-react";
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
  headerRight?: React.ReactNode;
  items: ListEditorItem[];
  isLoading: boolean;
  error: unknown;
  usageCounts?: Record<string, number>;
  onAdd: (name: string, sortOrder?: number) => Promise<unknown>;
  onUpdate: (id: string, patch: { name: string; sort_order?: number }) => Promise<unknown>;
  onToggle: (id: string, active: boolean) => Promise<unknown>;
}

/** Streamlined reusable list editor (EQ-10..EQ-21, A6). Read-first rows with inline edit & turn-off confirm. */
export function ListEditor({
  singularLabel,
  pluralLabel,
  hasSortOrder = false,
  sortOrderNote,
  headerRight,
  items,
  isLoading,
  error,
  usageCounts = {},
  onAdd,
  onUpdate,
  onToggle,
}: Props) {
  // Collapsible add form
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSort, setNewSort] = useState("99");
  const [addErr, setAddErr] = useState<string | null>(null);
  const [inactiveDup, setInactiveDup] = useState<ListEditorItem | null>(null);
  const [adding, setAdding] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);

  // Inline edit & turn-off confirmation
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ name: string; sort: string }>({ name: "", sort: "99" });
  const [confirmTurnOffId, setConfirmTurnOffId] = useState<string | null>(null);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const activeCount = useMemo(() => items.filter((i) => i.active).length, [items]);

  const sortedVisible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (!showOff && !item.active) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });

    return filtered.sort((a, b) => {
      if (hasSortOrder) {
        const diff = (a.sort_order ?? 99) - (b.sort_order ?? 99);
        if (diff !== 0) return diff;
      }
      return naturalCompare(a.name, b.name);
    });
  }, [items, showOff, search, hasSortOrder]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setAddErr(null);
    setInactiveDup(null);
    setBanner(null);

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
      setShowAdd(false);
      setBanner(`${trimmed} added.`);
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
      setShowAdd(false);
      setBanner(`${item.name} turned back on.`);
    } catch (err) {
      setAddErr(plainMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const startEdit = (item: ListEditorItem) => {
    setConfirmTurnOffId(null);
    setRowErr(null);
    setEditingId(item.id);
    setEditDraft({ name: item.name, sort: String(item.sort_order ?? 99) });
  };

  const handleSaveRow = async (item: ListEditorItem) => {
    const trimmed = editDraft.name.trim();
    setRowErr(null);
    setBanner(null);
    if (!trimmed) {
      setRowErr(`Enter a ${singularLabel.toLowerCase()} name.`);
      return;
    }
    const dup = items.find((i) => i.id !== item.id && i.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (dup) {
      setRowErr(`That ${singularLabel.toLowerCase()} already exists.`);
      return;
    }
    const sortNum = hasSortOrder ? (editDraft.sort.trim() === "" ? 99 : Number(editDraft.sort)) : undefined;
    if (hasSortOrder && (sortNum === undefined || Number.isNaN(sortNum))) {
      setRowErr("Sort order must be a number.");
      return;
    }

    setSavingId(item.id);
    try {
      await onUpdate(item.id, hasSortOrder ? { name: trimmed, sort_order: sortNum } : { name: trimmed });
      setEditingId(null);
      setBanner(`${trimmed} saved.`);
    } catch (err) {
      setRowErr(plainMessage(err));
    } finally {
      setSavingId(null);
    }
  };

  const executeToggle = async (item: ListEditorItem, nextActive: boolean) => {
    setRowErr(null);
    setBanner(null);
    setTogglingId(item.id);
    try {
      await onToggle(item.id, nextActive);
      setConfirmTurnOffId(null);
      setBanner(nextActive ? `${item.name} turned back on.` : `${item.name} turned off.`);
    } catch (err) {
      setRowErr(plainMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const handleToggleClick = (item: ListEditorItem) => {
    const nextActive = !item.active;
    const usedBy = usageCounts[item.id] ?? 0;
    if (!nextActive && usedBy > 0) {
      setEditingId(null);
      setConfirmTurnOffId(item.id);
      return;
    }
    void executeToggle(item, nextActive);
  };

  const colSpan = hasSortOrder ? 5 : 4;

  return (
    <div className="space-y-4">
      {/* Feedback banners */}
      {banner && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-900">
          <span>{banner}</span>
          <button type="button" aria-label="Dismiss message" className="text-emerald-700 hover:text-emerald-950" onClick={() => setBanner(null)}>
            <IconX size={16} />
          </button>
        </div>
      )}
      {(error || rowErr) && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-800">
          {rowErr ?? plainMessage(error)}
        </p>
      )}

      {/* Single-row Toolbar */}
      <div className="card p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="btn btn-primary inline-flex items-center gap-1.5"
            onClick={() => {
              setEditingId(null);
              setShowAdd((v) => !v);
            }}
          >
            <IconPlus size={16} />
            Add {singularLabel.toLowerCase()}
          </button>

          <div className="relative min-w-52 flex-1 max-w-xs">
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id={`le-search-${singularLabel}`}
              aria-label={`Search ${pluralLabel}`}
              type="search"
              className="field pl-9 pr-8"
              placeholder={`Search ${pluralLabel.toLowerCase()}…`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                onClick={() => setSearch("")}
              >
                <IconX size={15} />
              </button>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
            <input
              type="checkbox"
              className="h-3.5 w-3.5"
              checked={showOff}
              onChange={(e) => setShowOff(e.target.checked)}
            />
            Show off
          </label>

          <span className="ml-auto text-xs font-medium text-slate-600">
            {sortedVisible.length} shown · {activeCount} active
          </span>
        </div>
      </div>

      {/* Collapsible Add Card */}
      {showAdd && (
        <form
          className="space-y-3 rounded-xl border-2 border-navy-200 bg-white p-4 shadow-sm"
          onSubmit={(e) => void handleAdd(e)}
          noValidate
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Add {singularLabel.toLowerCase()}</h3>
              {sortOrderNote && <p className="text-xs text-slate-600">{sortOrderNote}</p>}
            </div>
            <button
              type="button"
              aria-label="Close add form"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={() => setShowAdd(false)}
            >
              <IconX size={18} />
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 max-w-sm">
              <label className="label text-xs" htmlFor={`le-add-name-${singularLabel}`}>Name *</label>
              <input
                id={`le-add-name-${singularLabel}`}
                autoFocus
                className="field min-h-9 h-9 text-sm"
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
              <div className="w-28">
                <label className="label text-xs" htmlFor={`le-add-sort-${singularLabel}`}>Badge order</label>
                <input
                  id={`le-add-sort-${singularLabel}`}
                  type="number"
                  className="field min-h-9 h-9 text-sm"
                  value={newSort}
                  onChange={(e) => setNewSort(e.target.value)}
                />
              </div>
            )}
            <button type="submit" className="btn btn-primary min-h-9 h-9 px-4 text-xs" disabled={adding}>
              {adding ? "Adding…" : "Add"}
            </button>
            <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={() => setShowAdd(false)}>
              Cancel
            </button>
          </div>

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
      )}

      {/* Clean Read-First Table */}
      <div className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-600">
          <span>
            {sortOrderNote ?? `Fixing a ${singularLabel.toLowerCase()} name updates it everywhere, including past certifications.`}
          </span>
          {headerRight}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{pluralLabel}</caption>
            <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-700">
              <tr>
                {hasSortOrder && <th className="px-3.5 py-2.5 w-24 font-semibold">Order</th>}
                <th className="px-3.5 py-2.5 font-semibold">Name</th>
                <th className="px-3 py-2.5 font-semibold">Usage</th>
                <th className="px-3 py-2.5 w-24 font-semibold">Status</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading && (
                <tr>
                  <td colSpan={colSpan} className="p-8 text-center text-slate-500">Loading…</td>
                </tr>
              )}
              {!isLoading && sortedVisible.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="p-8 text-center text-slate-500">
                    No {pluralLabel.toLowerCase()} match your filters.
                  </td>
                </tr>
              )}
              {sortedVisible.map((item) => {
                const usedBy = usageCounts[item.id] ?? 0;

                // Inline edit panel
                if (editingId === item.id) {
                  return (
                    <tr key={item.id} className="bg-navy-50/40">
                      <td colSpan={colSpan} className="p-3">
                        <form
                          className="flex flex-wrap items-end gap-2.5 rounded-lg border border-navy-200 bg-white p-3"
                          onSubmit={(ev) => {
                            ev.preventDefault();
                            void handleSaveRow(item);
                          }}
                          onKeyDown={(ev) => {
                            if (ev.key === "Escape") setEditingId(null);
                          }}
                        >
                          {hasSortOrder && (
                            <div className="w-24">
                              <label className="label text-xs" htmlFor={`ed-sort-${item.id}`}>Order</label>
                              <input
                                id={`ed-sort-${item.id}`}
                                type="number"
                                className="field min-h-9 h-9 text-sm"
                                value={editDraft.sort}
                                onChange={(e) => setEditDraft((d) => ({ ...d, sort: e.target.value }))}
                              />
                            </div>
                          )}
                          <div className="min-w-56 flex-1 max-w-md">
                            <label className="label text-xs" htmlFor={`ed-name-${item.id}`}>Name *</label>
                            <input
                              id={`ed-name-${item.id}`}
                              autoFocus
                              className="field min-h-9 h-9 text-sm"
                              value={editDraft.name}
                              onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                            />
                          </div>
                          <button
                            type="submit"
                            className="btn btn-primary min-h-9 h-9 px-3.5 text-xs"
                            disabled={savingId === item.id}
                          >
                            {savingId === item.id ? "Saving…" : "Save"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary min-h-9 h-9 px-3 text-xs"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                }

                // Inline turn-off confirmation when used by active combos
                if (confirmTurnOffId === item.id) {
                  return (
                    <tr key={item.id} className="bg-amber-50/80">
                      <td colSpan={colSpan} className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
                          <span className="flex items-center gap-2 font-medium">
                            <IconAlertTriangle size={16} className="shrink-0 text-amber-700" />
                            <span>
                              <strong>{item.name}</strong> is used by <strong>{usedBy}</strong> active combo
                              {usedBy === 1 ? "" : "s"}. Existing combos keep working, but it won&rsquo;t appear when
                              adding new ones.
                            </span>
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className="btn btn-danger min-h-8 h-8 px-3 text-xs"
                              disabled={togglingId === item.id}
                              onClick={() => void executeToggle(item, false)}
                            >
                              Turn off anyway
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary min-h-8 h-8 px-3 text-xs"
                              onClick={() => setConfirmTurnOffId(null)}
                            >
                              Keep on
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={item.id}
                    className={`transition-colors hover:bg-slate-50/80 ${item.active ? "" : "bg-slate-50/60 text-slate-500 opacity-75"}`}
                  >
                    {hasSortOrder && (
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex min-w-8 justify-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                          {item.sort_order ?? 99}
                        </span>
                      </td>
                    )}
                    <td className="px-3.5 py-2.5 font-semibold text-slate-900">{item.name}</td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      {usedBy > 0 ? (
                        <span className="font-medium text-slate-800">
                          {usedBy} active combo{usedBy === 1 ? "" : "s"}
                        </span>
                      ) : (
                        <span className="text-slate-400">Not used yet</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={`badge ${item.active ? "badge-ok" : "badge-off"}`}>
                        {item.active ? "On" : "Off"}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3 text-xs">
                        <button
                          type="button"
                          className="font-semibold text-navy-800 hover:underline"
                          onClick={() => startEdit(item)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
                          disabled={togglingId === item.id}
                          onClick={() => handleToggleClick(item)}
                        >
                          {item.active ? "Turn off" : "Turn on"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
