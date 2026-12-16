import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import {
  IconChevronDown,
  IconChevronRight,
  IconDownload,
  IconGripVertical,
  IconHierarchy2,
  IconLayoutList,
  IconPlus,
  IconSearch,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import { setupApi, TIME_ZONES, type Account } from "@/data/setup";
import { listsApi } from "@/data/lists";
import {
  buildFlatLocationRows,
  filterAndSortLocationRows,
  nestLocationSections,
  planAccountsImport,
  type AccountsImportPlan,
  type AccountsImportRow,
  type FlatLocationRow,
  type LocationSortKey,
} from "@/setup/accountsLogic";
import { AccountDetailPanel } from "@/components/setup/AccountDetailPanel";
import { LocationRowForm, type LocationPrefill } from "@/components/setup/LocationRowForm";

const SESSION_KEY = "kimco_accounts_toolbar_v1";

interface SavedToolbar {
  search: string;
  branchId: string;
  showOff: boolean;
  split: boolean;
  sortKey: LocationSortKey;
  sortDir: "asc" | "desc";
  collapsed: string[];
}

function loadToolbar(): SavedToolbar {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw) as SavedToolbar;
  } catch {
    // ignore storage errors
  }
  return { search: "", branchId: "", showOff: false, split: true, sortKey: "group", sortDir: "asc", collapsed: [] };
}

type RenameTarget =
  | { level: "division"; id: string; name: string }
  | { level: "branch"; id: string; name: string; divisionId: string }
  | { level: "group"; id: string; name: string; timezone: string };

type DeleteTarget = {
  level: "location" | "campus" | "customer" | "branch" | "division";
  id: string;
  label: string;
};

type DragItem =
  | { kind: "branch"; id: string; name: string; currentDivisionId: string | null }
  | { kind: "group"; id: string; name: string; clientId: string; accountName: string; currentBranchId: string | null }
  | { kind: "location"; id: string; code: string; currentGroupId: string };

/** Streamlined Accounts and Locations page (Spec 13: ACC-01..ACC-78, A8). Admin only. */
export function AccountsPage() {
  const qc = useQueryClient();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const deleteConfirmRef = useRef<HTMLButtonElement | null>(null);
  const addFormAnchorRef = useRef<HTMLDivElement | null>(null);

  const initial = useMemo(loadToolbar, []);
  const [search, setSearch] = useState(initial.search);
  const [branchId, setBranchId] = useState(initial.branchId);
  const [showOff, setShowOff] = useState(initial.showOff);
  const [split, setSplit] = useState(initial.split);
  const [sortKey, setSortKey] = useState<LocationSortKey>(initial.sortKey);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(initial.sortDir);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(initial.collapsed));

  const [banner, setBanner] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [addingRow, setAddingRow] = useState(false);
  const [addPrefill, setAddPrefill] = useState<LocationPrefill | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [detailAccount, setDetailAccount] = useState<Account | null>(null);
  const [renaming, setRenaming] = useState<RenameTarget | null>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const [dragItem, setDragItem] = useState<DragItem | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  // Import preview state (ACC-70..ACC-78)
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importPlan, setImportPlan] = useState<AccountsImportPlan | null>(null);
  const [importFinished, setImportFinished] = useState(false);

  // Persist toolbar in sessionStorage (ACC-17)
  useEffect(() => {
    try {
      const payload: SavedToolbar = {
        search,
        branchId,
        showOff,
        split,
        sortKey,
        sortDir,
        collapsed: [...collapsed],
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, [search, branchId, showOff, split, sortKey, sortDir, collapsed]);

  useEffect(() => {
    if (deleting) {
      setTimeout(() => deleteConfirmRef.current?.focus(), 20);
    }
  }, [deleting]);

  const divisionsQ = useQuery({ queryKey: ["setup-divisions"], queryFn: setupApi.divisions });
  const branchesQ = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches });
  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const usageQ = useQuery({ queryKey: ["setup-usage"], queryFn: setupApi.setupUsage });
  const configsQ = useQuery({ queryKey: ["l-configs"], queryFn: listsApi.configs });
  const bldgEqQ = useQuery({ queryKey: ["l-all-bldg-eq"], queryFn: listsApi.allBuildingEquip });

  const divisions = divisionsQ.data ?? [];
  const branches = branchesQ.data ?? [];
  const accounts = accountsQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locations = locationsQ.data ?? [];
  const usage = usageQ.data ?? [];

  const invalidateAll = () => {
    for (const key of [
      "setup-divisions",
      "setup-branches",
      "setup-accounts",
      "setup-groups",
      "setup-locations",
      "setup-usage",
      "l-all-bldg-eq",
      "doc-rules",
    ]) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
  };

  const flatRows = useMemo(
    () => buildFlatLocationRows({ divisions, branches, accounts, groups, locations, usage }),
    [divisions, branches, accounts, groups, locations, usage],
  );

  const visibleRows = useMemo(
    () => filterAndSortLocationRows(flatRows, { search, branchId, showOff, sortKey, sortDir }),
    [flatRows, search, branchId, showOff, sortKey, sortDir],
  );

  const isFiltered = Boolean(search.trim() || branchId);
  const { sections, accountsWithNoLocations } = useMemo(
    () =>
      nestLocationSections({
        rows: visibleRows,
        allLocations: locations,
        divisions,
        branches,
        groups,
        accounts,
        showOff,
        isFiltered,
      }),
    [visibleRows, locations, divisions, branches, groups, accounts, showOff, isFiltered],
  );

  const totalCerts = useMemo(() => visibleRows.reduce((s, r) => s + r.certs, 0), [visibleRows]);

  // Top KPI summary counts (active items)
  const kpis = useMemo(
    () => ({
      divisions: divisions.filter((d) => d.active).length,
      branches: branches.filter((b) => b.active).length,
      accounts: accounts.filter((a) => a.active).length,
      locations: flatRows.filter((r) => r.effectiveOn).length,
      certs: flatRows.reduce((s, r) => s + r.certs, 0),
    }),
    [divisions, branches, accounts, flatRows],
  );

  const openQuickAdd = (prefill: LocationPrefill | null) => {
    setEditingRowId(null);
    setAddPrefill(prefill);
    setAddingRow(true);
    setTimeout(() => {
      addFormAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 20);
  };

  const toggleSort = (key: LocationSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const toggleSection = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCollapseAll = () => {
    const keys = new Set<string>();
    for (const d of sections) {
      for (const b of d.branches) {
        keys.add(`br:${d.id ?? "none"}:${b.id ?? "none"}`);
      }
    }
    setCollapsed(keys);
  };

  const handleExpandAll = () => setCollapsed(new Set());

  const toggleLocation = useMutation({
    mutationFn: (r: FlatLocationRow) => setupApi.updateLocation(r.locationId, { active: !r.locationActive }),
    onSuccess: (_d, r) => {
      setActionErr(null);
      setBanner(r.locationActive ? `${r.code} turned off. Its certs keep the address.` : `${r.code} turned back on.`);
      invalidateAll();
    },
    onError: (e) => setActionErr(plainMessage(e)),
  });

  const toggleHeading = useMutation({
    mutationFn: async (v: { level: "division" | "branch" | "group"; id: string; name: string; active: boolean }) => {
      if (v.level === "division") await setupApi.updateDivision(v.id, { active: v.active });
      else if (v.level === "branch") await setupApi.updateBranch(v.id, { active: v.active });
      else await setupApi.updateGroup(v.id, { active: v.active });
      return v;
    },
    onSuccess: (v) => {
      setActionErr(null);
      setBanner(v.active ? `${v.name} turned back on.` : `${v.name} turned off.`);
      invalidateAll();
    },
    onError: (e) => setActionErr(plainMessage(e)),
  });

  const saveRename = useMutation({
    mutationFn: async () => {
      if (!renaming) return "";
      const trimmed = renaming.name.trim();
      if (!trimmed) throw new Error("Enter a name.");
      if (renaming.level === "division") {
        await setupApi.updateDivision(renaming.id, { name: trimmed });
      } else if (renaming.level === "branch") {
        await setupApi.updateBranch(renaming.id, { name: trimmed, division_id: renaming.divisionId || null });
      } else {
        await setupApi.updateGroup(renaming.id, { name: trimmed, timezone: renaming.timezone });
      }
      return `${trimmed} saved.`;
    },
    onSuccess: (msg) => {
      setRenaming(null);
      setActionErr(null);
      setBanner(msg);
      invalidateAll();
    },
    onError: (e) => setActionErr(plainMessage(e)),
  });

  const confirmDelete = useMutation({
    mutationFn: async (t: DeleteTarget) => {
      await setupApi.adminDeleteSetup(t.level, t.id);
    },
    onSuccess: () => {
      setDeleting(null);
      setActionErr(null);
      setBanner("Deleted. It is kept in the activity log.");
      invalidateAll();
    },
    onError: (e) => setActionErr(plainMessage(e)),
  });

  const moveByDrop = useMutation({
    mutationFn: async (
      action:
        | { kind: "branch-to-division"; branchId: string; branchName: string; targetDivisionId: string | null; targetDivisionName: string }
        | { kind: "group-to-branch"; groupId: string; groupName: string; clientId: string; accountName: string; targetBranchId: string; targetBranchName: string }
        | { kind: "location-to-group"; locationId: string; code: string; targetGroupId: string; targetGroupName: string },
    ) => {
      if (action.kind === "branch-to-division") {
        await setupApi.updateBranch(action.branchId, { division_id: action.targetDivisionId });
        return {
          message: `Moved Branch ${action.branchName} to ${action.targetDivisionName}.`,
          expandKeys: [`div:${action.targetDivisionId ?? "none"}`],
        };
      }
      if (action.kind === "group-to-branch") {
        const conflict = groups.find(
          (g) => g.id !== action.groupId && g.branch_id === action.targetBranchId && g.client_id === action.clientId,
        );
        if (conflict) {
          throw new Error(`Branch ${action.targetBranchName} already has a group for ${action.accountName} (${conflict.name}).`);
        }
        await setupApi.updateGroup(action.groupId, { branch_id: action.targetBranchId });
        const targetBranch = branches.find((b) => b.id === action.targetBranchId);
        return {
          message: `Moved ${action.groupName} to Branch ${action.targetBranchName}.`,
          expandKeys: [
            `div:${targetBranch?.division_id ?? "none"}`,
            `br:${targetBranch?.division_id ?? "none"}:${action.targetBranchId}`,
          ],
        };
      }
      const dup = locations.find(
        (l) =>
          l.id !== action.locationId &&
          l.campus_id === action.targetGroupId &&
          l.code.trim().toLowerCase() === action.code.trim().toLowerCase(),
      );
      if (dup) {
        throw new Error(`Location ${action.code} already exists in ${action.targetGroupName}.`);
      }
      await setupApi.updateLocation(action.locationId, { campus_id: action.targetGroupId });
      const targetGroup = groups.find((g) => g.id === action.targetGroupId);
      const targetBranch = targetGroup?.branch_id ? branches.find((b) => b.id === targetGroup.branch_id) : undefined;
      return {
        message: `Moved ${action.code} to ${action.targetGroupName}.`,
        expandKeys: [
          `div:${targetBranch?.division_id ?? "none"}`,
          `br:${targetBranch?.division_id ?? "none"}:${targetBranch?.id ?? "none"}`,
          `grp:${action.targetGroupId}`,
        ],
      };
    },
    onSuccess: (res) => {
      setActionErr(null);
      setBanner(res.message);
      setCollapsed((prev) => {
        const next = new Set(prev);
        for (const k of res.expandKeys) next.delete(k);
        return next;
      });
      invalidateAll();
    },
    onError: (e) => setActionErr(plainMessage(e)),
  });

  const clearDrag = () => {
    setDragItem(null);
    setDropTargetKey(null);
  };

  const handleExportExcel = () => {
    const sorted = filterAndSortLocationRows(flatRows, {
      search: "",
      branchId: "",
      showOff: true,
      sortKey: "division",
      sortDir: "asc",
    });
    const sheetData = sorted.map((r) => ({
      Division: r.divisionName,
      Branch: r.branchName,
      Account: r.accountName,
      Location: r.code,
      Group: r.groupName,
      Street: r.street,
      City: r.city,
      State: r.state,
      ZIP: r.zip,
      Status: r.effectiveOn ? "On" : "Off",
      "Used by": r.certs,
    }));
    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Accounts_and_Locations");
    XLSX.writeFile(wb, "Accounts_and_Locations.xlsx");
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setActionErr(null);
    setBanner(null);
    setImportFinished(false);
    setImportFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
      setImportPlan(planAccountsImport(rows, { divisions, branches, accounts, groups, locations }));
    } catch (e) {
      setImportPlan({
        fileError: plainMessage(e),
        rows: [],
        counts: { newCount: 0, changed: 0, noChange: 0, errors: 0 },
      });
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const applyImport = useMutation({
    mutationFn: async () => {
      if (!importPlan || !importFileName) return;
      let newOk = 0;
      let chgOk = 0;
      let errCount = 0;
      let noChg = 0;
      const updatedRows: AccountsImportRow[] = [];

      for (const r of importPlan.rows) {
        if (r.status === "no_change") {
          noChg++;
          updatedRows.push(r);
          continue;
        }
        if (r.status === "error") {
          errCount++;
          updatedRows.push(r);
          continue;
        }
        try {
          await setupApi.saveLocationRow({
            division: r.division,
            branch: r.branch,
            account: r.account,
            code: r.location,
            groupName: r.group || null,
            street: r.street,
            city: r.city,
            state: r.state,
            zip: r.zip,
            active: r.active,
            locationId: r.existingLocationId ?? null,
          });
          if (r.status === "new") newOk++;
          else chgOk++;
          updatedRows.push(r);
        } catch (err) {
          errCount++;
          updatedRows.push({ ...r, status: "error", whatHappens: plainMessage(err) });
        }
      }

      const note = `${importFileName}: ${newOk} new, ${chgOk} changed, ${errCount} error${errCount === 1 ? "" : "s"}`;
      await setupApi.logAccountsImport(note).catch(() => undefined);
      setImportPlan({
        fileError: null,
        rows: updatedRows,
        counts: { newCount: newOk, changed: chgOk, noChange: noChg, errors: errCount },
      });
      setImportFinished(true);
      setBanner(`Import finished: ${note}`);
      invalidateAll();
    },
  });

  // Grouped mode hides redundant Division/Branch/Group columns (6 crisp cols); Flat mode shows all 9 cols
  const colSpan = split ? 6 : 9;

  const SortTh = ({ col, label, className = "" }: { col: LocationSortKey; label: string; className?: string }) => {
    const active = sortKey === col;
    const arrow = active ? (sortDir === "asc" ? " ▲" : " ▼") : "";
    return (
      <th className={`px-3 py-2.5 whitespace-nowrap ${className}`}>
        <button
          type="button"
          className="inline-flex items-center font-semibold text-slate-700 hover:text-navy-900"
          aria-label={`Sort by ${label}${active ? `, currently ${sortDir === "asc" ? "ascending" : "descending"}` : ""}`}
          onClick={() => toggleSort(col)}
        >
          {label}
          {arrow}
        </button>
      </th>
    );
  };

  const renderLocationRow = (r: FlatLocationRow) => {
    if (editingRowId === r.locationId) {
      return (
        <tr key={r.locationId} className="bg-navy-50/30">
          <td colSpan={colSpan} className="p-3">
            <LocationRowForm
              editing={r}
              divisions={divisions}
              branches={branches}
              accounts={accounts}
              groups={groups}
              locations={locations}
              configs={configsQ.data ?? []}
              buildingEquip={bldgEqQ.data ?? []}
              onSaved={(msg) => {
                setEditingRowId(null);
                setBanner(msg);
                invalidateAll();
              }}
              onCancel={() => setEditingRowId(null)}
            />
          </td>
        </tr>
      );
    }

    const isDeletingThis = deleting?.level === "location" && deleting.id === r.locationId;
    const acctObj = accounts.find((a) => a.id === r.accountId);
    const isDraggingThis = dragItem?.kind === "location" && dragItem.id === r.locationId;

    return (
      <tr
        key={r.locationId}
        draggable={split && !moveByDrop.isPending}
        onDragStart={(e) => {
          if (!split) return;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", `location:${r.locationId}`);
          setDragItem({ kind: "location", id: r.locationId, code: r.code, currentGroupId: r.groupId });
        }}
        onDragEnd={clearDrag}
        className={`transition-colors hover:bg-slate-50/80 ${r.effectiveOn ? "" : "bg-slate-50/60 text-slate-500 opacity-75"} ${
          isDraggingThis ? "opacity-45 ring-2 ring-inset ring-navy-400" : ""
        }`}
      >
        {!split && <td className="px-3 py-2.5 text-slate-700">{r.divisionName || "—"}</td>}
        {!split && (
          <td className="px-3 py-2.5">
            {r.branchName ? (
              <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                {r.branchName}
              </span>
            ) : (
              <span className="badge badge-warn">Not set</span>
            )}
          </td>
        )}
        <td className={`px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap ${split ? "pl-10" : ""}`}>
          <span className="inline-flex items-center gap-1.5">
            {split && (
              <IconGripVertical
                size={14}
                aria-hidden="true"
                title="Drag to move location to another group"
                className="shrink-0 cursor-grab text-slate-400 hover:text-navy-700 active:cursor-grabbing"
              />
            )}
            {r.code}
          </span>
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          {acctObj ? (
            <button
              type="button"
              className="font-medium text-navy-800 underline decoration-navy-300 underline-offset-2 hover:text-navy-950 hover:decoration-navy-800"
              onClick={() => setDetailAccount(acctObj)}
            >
              {r.accountName}
            </button>
          ) : (
            r.accountName || "—"
          )}
        </td>
        {!split && <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{r.groupName}</td>}
        <td className="px-3 py-2.5 text-slate-700">{r.address}</td>
        <td className="px-3 py-2.5 whitespace-nowrap text-xs">
          {r.certs > 0 ? (
            <span className="font-semibold text-slate-900">
              {r.certs} cert{r.certs === 1 ? "" : "s"}
            </span>
          ) : r.inUse ? (
            <span className="text-slate-600">In use</span>
          ) : (
            <span className="text-slate-400">Unused</span>
          )}
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <span className={`badge ${r.effectiveOn ? "badge-ok" : "badge-off"}`}>
            {r.effectiveOn ? "On" : "Off"}
          </span>
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap text-right">
          {isDeletingThis ? (
            <div className="inline-flex flex-wrap items-center justify-end gap-1.5 text-xs">
              <span className="text-slate-700">Delete {r.code}?</span>
              <button
                ref={deleteConfirmRef}
                type="button"
                className="btn btn-danger min-h-7 h-7 px-2.5 text-xs"
                disabled={confirmDelete.isPending}
                onClick={() => confirmDelete.mutate(deleting)}
              >
                Delete
              </button>
              <button
                type="button"
                className="btn btn-secondary min-h-7 h-7 px-2.5 text-xs"
                onClick={() => setDeleting(null)}
              >
                Keep
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-3 text-xs">
              <button
                type="button"
                className="font-semibold text-navy-800 hover:underline"
                onClick={() => {
                  setAddingRow(false);
                  setEditingRowId(r.locationId);
                }}
              >
                Edit
              </button>
              {!r.inUse ? (
                <button
                  type="button"
                  className="font-semibold text-red-700 hover:underline"
                  onClick={() => setDeleting({ level: "location", id: r.locationId, label: `${r.code} (${r.groupName})` })}
                >
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
                  disabled={toggleLocation.isPending}
                  onClick={() => toggleLocation.mutate(r)}
                >
                  {r.locationActive ? "Turn off" : "Turn on"}
                </button>
              )}
            </div>
          )}
        </td>
      </tr>
    );
  };

  const renderInlineRename = () => {
    if (!renaming) return null;
    return (
      <tr className="bg-amber-50/70">
        <td colSpan={colSpan} className="px-4 py-2.5">
          <form
            className="flex flex-wrap items-end gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              saveRename.mutate();
            }}
          >
            <div>
              <label className="label text-xs" htmlFor="rn-name">Name</label>
              <input
                id="rn-name"
                required
                autoFocus
                className="field min-h-9 h-9 text-sm"
                value={renaming.name}
                onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
              />
            </div>
            {renaming.level === "branch" && (
              <div>
                <label className="label text-xs" htmlFor="rn-div">Division</label>
                <select
                  id="rn-div"
                  className="field min-h-9 h-9 text-sm"
                  value={renaming.divisionId}
                  onChange={(e) => setRenaming({ ...renaming, divisionId: e.target.value })}
                >
                  <option value="">No division</option>
                  {divisions.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
            )}
            {renaming.level === "group" && (
              <div>
                <label className="label text-xs" htmlFor="rn-tz">Time zone</label>
                <select
                  id="rn-tz"
                  className="field min-h-9 h-9 text-sm"
                  value={renaming.timezone}
                  onChange={(e) => setRenaming({ ...renaming, timezone: e.target.value })}
                >
                  {TIME_ZONES.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </div>
            )}
            <button type="submit" className="btn btn-primary min-h-9 h-9 px-3 text-xs" disabled={saveRename.isPending}>
              {saveRename.isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={() => setRenaming(null)}>
              Cancel
            </button>
          </form>
        </td>
      </tr>
    );
  };

  const previewRows = importPlan ? importPlan.rows.filter((r) => r.status !== "no_change") : [];
  const applyableCount = importPlan ? importPlan.counts.newCount + importPlan.counts.changed : 0;

  return (
    <div className="space-y-4">
      {/* Compact KPI summary bar */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {[
          { label: "Divisions", value: kpis.divisions },
          { label: "Branches", value: kpis.branches },
          { label: "Accounts", value: kpis.accounts },
          { label: "Active locations", value: kpis.locations },
          { label: "Active certs", value: kpis.certs },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
            <p className="mt-0.5 text-xl font-bold text-slate-900">{k.value}</p>
          </div>
        ))}
      </div>

      {/* Feedback banners */}
      {banner && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-900">
          <span>{banner}</span>
          <button type="button" aria-label="Dismiss message" className="text-emerald-700 hover:text-emerald-950" onClick={() => setBanner(null)}>
            <IconX size={16} />
          </button>
        </div>
      )}
      {(actionErr || divisionsQ.error || branchesQ.error || accountsQ.error || groupsQ.error || locationsQ.error) && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-800">
          {actionErr ??
            plainMessage(
              divisionsQ.error ?? branchesQ.error ?? accountsQ.error ?? groupsQ.error ?? locationsQ.error,
            )}
        </p>
      )}

      {/* Streamlined single-card Toolbar */}
      <div className="card space-y-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="btn btn-primary inline-flex items-center gap-1.5"
            onClick={() => (addingRow && !addPrefill ? setAddingRow(false) : openQuickAdd(null))}
          >
            <IconPlus size={16} />
            Add location
          </button>

          {/* Search with clear button */}
          <div className="relative min-w-52 flex-1 max-w-xs">
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="acc-search"
              aria-label="Search account, location or address"
              type="search"
              className="field pl-9 pr-8"
              placeholder="Search account, code, address…"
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

          <select
            id="acc-branch"
            aria-label="Filter by branch"
            className="field w-40"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>Branch {b.name}</option>
            ))}
          </select>

          {/* Segmented view toggle: Grouped vs Flat table */}
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5" role="group" aria-label="View layout">
            <button
              type="button"
              aria-pressed={split}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                split ? "bg-white text-navy-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
              onClick={() => setSplit(true)}
            >
              <IconHierarchy2 size={14} />
              Grouped
            </button>
            <button
              type="button"
              aria-pressed={!split}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                !split ? "bg-white text-navy-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
              onClick={() => setSplit(false)}
            >
              <IconLayoutList size={14} />
              Flat table
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
            <input type="checkbox" className="h-3.5 w-3.5" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
            Show off
          </label>

          {/* Mobile sort */}
          <select
            id="acc-sort-mobile"
            aria-label="Sort locations"
            className="field w-44 sm:hidden"
            value={`${sortKey}:${sortDir}`}
            onChange={(e) => {
              const [k, d] = e.target.value.split(":") as [LocationSortKey, "asc" | "desc"];
              setSortKey(k);
              setSortDir(d);
            }}
          >
            <option value="group:asc">Sort: Group (A–Z)</option>
            <option value="location:asc">Sort: Location (A–Z)</option>
            <option value="account:asc">Sort: Account (A–Z)</option>
            <option value="branch:asc">Sort: Branch (A–Z)</option>
            <option value="usedBy:desc">Sort: Most certs</option>
          </select>

          <div className="ml-auto flex items-center gap-1.5">
            <button type="button" className="btn btn-secondary inline-flex items-center gap-1.5 px-3 text-xs" onClick={handleExportExcel}>
              <IconDownload size={15} />
              Export
            </button>
            <button type="button" className="btn btn-secondary inline-flex items-center gap-1.5 px-3 text-xs" onClick={() => importInputRef.current?.click()}>
              <IconUpload size={15} />
              Import
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
          </div>
        </div>
      </div>

      {/* Slide-over Account Detail Drawer */}
      {detailAccount && (
        <AccountDetailPanel
          account={detailAccount}
          allAccounts={accounts}
          onClose={() => setDetailAccount(null)}
          onSaved={(msg) => {
            setBanner(msg);
            invalidateAll();
          }}
        />
      )}

      {/* Import Preview Card (ACC-74..ACC-78) */}
      {importPlan && importFileName && (
        <section className="card space-y-3 border-navy-300" aria-label="Accounts import preview">
          {importPlan.fileError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">
              <span>{importPlan.fileError}</span>
              <button type="button" className="btn btn-secondary" onClick={() => { setImportPlan(null); setImportFileName(null); }}>
                Close
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  {importFinished ? `Import finished: ${importFileName}` : `Check the import: ${importFileName}`}
                </h3>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="badge badge-ok">{importPlan.counts.newCount} new</span>
                  <span className="badge badge-warn">{importPlan.counts.changed} changed</span>
                  <span className="badge badge-off">{importPlan.counts.noChange} no change</span>
                  <span className={importPlan.counts.errors > 0 ? "badge badge-bad" : "badge badge-off"}>
                    {importPlan.counts.errors} error{importPlan.counts.errors === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-700">
                {importFinished
                  ? "Rows with errors were not saved. Fix them in the file and import again."
                  : "Nothing is saved yet. Rows not in the file are left alone, and an import never deletes anything. Rows with errors are skipped."}
              </p>
              {previewRows.length === 0 ? (
                <p className="text-sm font-medium text-slate-700">Everything in the file already matches.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700">
                      <tr>
                        <th className="p-2">Row</th>
                        <th className="p-2">Result</th>
                        <th className="p-2">Branch</th>
                        <th className="p-2">Account</th>
                        <th className="p-2">Location</th>
                        <th className="p-2">What happens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {previewRows.map((r) => (
                        <tr key={`${r.rowNo}-${r.location}`}>
                          <td className="p-2 font-mono">{r.rowNo}</td>
                          <td className="p-2 whitespace-nowrap">
                            {r.status === "new" && <span className="badge badge-ok">New</span>}
                            {r.status === "change" && <span className="badge badge-warn">Change</span>}
                            {r.status === "error" && <span className="badge badge-bad">Error</span>}
                          </td>
                          <td className="p-2">{r.branch}</td>
                          <td className="p-2">{r.account}</td>
                          <td className="p-2 font-medium">{r.location}</td>
                          <td className={`p-2 ${r.status === "error" ? "text-red-800" : "text-slate-700"}`}>
                            {r.whatHappens}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {!importFinished ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={applyableCount === 0 || applyImport.isPending}
                      onClick={() => applyImport.mutate()}
                    >
                      {applyImport.isPending ? "Applying…" : `Apply ${applyableCount} row${applyableCount === 1 ? "" : "s"}`}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => { setImportPlan(null); setImportFileName(null); }}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={() => { setImportPlan(null); setImportFileName(null); setImportFinished(false); }}>
                    Close
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Contextual Add Location form */}
      <div ref={addFormAnchorRef}>
        {addingRow && (
          <LocationRowForm
            key={JSON.stringify(addPrefill ?? {})}
            editing={null}
            prefill={addPrefill}
            defaultBranchId={branchId}
            divisions={divisions}
            branches={branches}
            accounts={accounts}
            groups={groups}
            locations={locations}
            configs={configsQ.data ?? []}
            buildingEquip={bldgEqQ.data ?? []}
            onSaved={(msg) => {
              setAddingRow(false);
              setAddPrefill(null);
              setBanner(msg);
              invalidateAll();
            }}
            onCancel={() => {
              setAddingRow(false);
              setAddPrefill(null);
            }}
          />
        )}
      </div>

      {/* Main Locations Table */}
      <div className="card overflow-hidden p-0">
        {/* Table sub-bar: result count + expand/collapse */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-600">
          <span>
            Showing <strong className="text-slate-900">{visibleRows.length}</strong> location
            {visibleRows.length === 1 ? "" : "s"} · <strong className="text-slate-900">{totalCerts}</strong> cert
            {totalCerts === 1 ? "" : "s"} · Click any account name to edit badge &amp; term overrides.
            {split ? " Drag branches onto divisions, groups onto branches, or locations onto groups." : ""}
          </span>
          {split && sections.length > 0 && (
            <div className="flex items-center gap-2">
              <button type="button" className="rounded px-2 py-0.5 font-semibold text-navy-800 hover:bg-navy-50" onClick={handleExpandAll}>
                Expand all
              </button>
              <span className="text-slate-300">|</span>
              <button type="button" className="rounded px-2 py-0.5 font-semibold text-navy-800 hover:bg-navy-50" onClick={handleCollapseAll}>
                Collapse all
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Accounts and locations</caption>
            <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-700">
              <tr>
                {!split && <SortTh col="division" label="Division" />}
                {!split && <SortTh col="branch" label="Branch" />}
                <SortTh col="location" label="Location" className={split ? "pl-10" : ""} />
                <SortTh col="account" label="Account" />
                {!split && <SortTh col="group" label="Group" />}
                <SortTh col="address" label="Address (prints on badge)" />
                <SortTh col="usedBy" label="Used by" />
                <SortTh col="status" label="Status" />
                <th className="px-3 py-2.5 text-right font-semibold text-slate-700">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {!split ? (
                visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={colSpan} className="p-8 text-center text-slate-500">No locations match your filters.</td>
                  </tr>
                ) : (
                  visibleRows.map(renderLocationRow)
                )
              ) : sections.length === 0 ? (
                <tr>
                  <td colSpan={colSpan} className="p-8 text-center text-slate-500">No locations match your filters.</td>
                </tr>
              ) : (
                sections.map((div) => {
                  const divKey = `div:${div.id ?? "none"}`;
                  const divClosed = collapsed.has(divKey);
                  const isDelDiv = deleting?.level === "division" && deleting.id === div.id;
                  const canDropBranchHere =
                    dragItem?.kind === "branch" && dragItem.currentDivisionId !== div.id;
                  const isDivDropActive = canDropBranchHere && dropTargetKey === divKey;
                  return (
                    <Fragment key={divKey}>
                      {/* Division Header (drop target for Branches) */}
                      <tr
                        onDragOver={(e) => {
                          if (!canDropBranchHere) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dropTargetKey !== divKey) setDropTargetKey(divKey);
                        }}
                        onDragLeave={(e) => {
                          if (dropTargetKey === divKey && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            setDropTargetKey(null);
                          }
                        }}
                        onDrop={(e) => {
                          if (!canDropBranchHere || dragItem?.kind !== "branch") return;
                          e.preventDefault();
                          const dragged = dragItem;
                          clearDrag();
                          moveByDrop.mutate({
                            kind: "branch-to-division",
                            branchId: dragged.id,
                            branchName: dragged.name,
                            targetDivisionId: div.id,
                            targetDivisionName: div.name,
                          });
                        }}
                        className={`border-l-4 border-l-navy-800 text-slate-900 transition-colors ${
                          isDivDropActive
                            ? "bg-navy-100 ring-2 ring-inset ring-navy-600"
                            : canDropBranchHere
                            ? "bg-navy-50/70"
                            : "bg-navy-900/[0.04]"
                        }`}
                      >
                        <td colSpan={colSpan} className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 text-left text-sm font-bold text-navy-950"
                              aria-expanded={!divClosed}
                              onClick={() => toggleSection(divKey)}
                            >
                              {divClosed ? <IconChevronRight size={16} /> : <IconChevronDown size={16} />}
                              <span>{div.name}</span>
                              {!div.active && <span className="badge badge-off">Off</span>}
                              <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                                {div.totalGroups} group{div.totalGroups === 1 ? "" : "s"} · {div.totalLocations} loc · {div.totalCerts} cert{div.totalCerts === 1 ? "" : "s"}
                              </span>
                              {isDivDropActive && dragItem?.kind === "branch" && (
                                <span className="ml-2 rounded-full bg-navy-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                                  Drop Branch {dragItem.name} here
                                </span>
                              )}
                            </button>
                            {div.id && (
                              <div className="flex items-center gap-3 text-xs">
                                {isDelDiv ? (
                                  <>
                                    <span>Delete {div.name}?</span>
                                    <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                                    <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep</button>
                                  </>
                                ) : (
                                  <>
                                    <button type="button" className="font-semibold text-navy-800 hover:underline" onClick={() => setRenaming({ level: "division", id: div.id!, name: div.name })}>Rename</button>
                                    {div.isEmpty ? (
                                      <button type="button" className="font-semibold text-red-700 hover:underline" onClick={() => setDeleting({ level: "division", id: div.id!, label: div.name })}>Delete</button>
                                    ) : (
                                      <button type="button" className="font-medium text-slate-600 hover:text-slate-900 hover:underline" onClick={() => toggleHeading.mutate({ level: "division", id: div.id!, name: div.name, active: !div.active })}>
                                        {div.active ? "Turn off" : "Turn on"}
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                      {renaming?.level === "division" && renaming.id === div.id && renderInlineRename()}

                      {!divClosed &&
                        div.branches.map((br) => {
                          const brKey = `br:${div.id ?? "none"}:${br.id ?? "none"}`;
                          const brClosed = collapsed.has(brKey);
                          const isDelBr = deleting?.level === "branch" && deleting.id === br.id;
                          const isDraggingBranch = dragItem?.kind === "branch" && dragItem.id === br.id;
                          const canDropGroupHere =
                            Boolean(br.id) && dragItem?.kind === "group" && dragItem.currentBranchId !== br.id;
                          const isBrDropActive = canDropGroupHere && dropTargetKey === brKey;
                          return (
                            <Fragment key={brKey}>
                              {/* Branch Header (draggable onto Divisions, drop target for Groups) */}
                              <tr
                                draggable={Boolean(br.id) && !moveByDrop.isPending}
                                onDragStart={(e) => {
                                  if (!br.id) return;
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData("text/plain", `branch:${br.id}`);
                                  setDragItem({
                                    kind: "branch",
                                    id: br.id,
                                    name: br.name,
                                    currentDivisionId: br.divisionId ?? null,
                                  });
                                }}
                                onDragEnd={clearDrag}
                                onDragOver={(e) => {
                                  if (!canDropGroupHere) return;
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = "move";
                                  if (dropTargetKey !== brKey) setDropTargetKey(brKey);
                                }}
                                onDragLeave={(e) => {
                                  if (dropTargetKey === brKey && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                    setDropTargetKey(null);
                                  }
                                }}
                                onDrop={(e) => {
                                  if (!canDropGroupHere || !br.id || dragItem?.kind !== "group") return;
                                  e.preventDefault();
                                  const dragged = dragItem;
                                  clearDrag();
                                  moveByDrop.mutate({
                                    kind: "group-to-branch",
                                    groupId: dragged.id,
                                    groupName: dragged.name,
                                    clientId: dragged.clientId,
                                    accountName: dragged.accountName,
                                    targetBranchId: br.id,
                                    targetBranchName: br.name,
                                  });
                                }}
                                className={`text-slate-900 transition-colors ${
                                  isBrDropActive
                                    ? "bg-navy-100 ring-2 ring-inset ring-navy-600"
                                    : canDropGroupHere
                                    ? "bg-navy-50/60"
                                    : "bg-slate-100/75"
                                } ${isDraggingBranch ? "opacity-45 ring-2 ring-inset ring-navy-400" : ""}`}
                              >
                                <td colSpan={colSpan} className="py-2 pl-6 pr-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="inline-flex items-center gap-1.5">
                                      {br.id && (
                                        <IconGripVertical
                                          size={15}
                                          aria-hidden="true"
                                          title="Drag to move branch to another division"
                                          className="shrink-0 cursor-grab text-slate-400 hover:text-navy-700 active:cursor-grabbing"
                                        />
                                      )}
                                      <button
                                        type="button"
                                        className="inline-flex items-center gap-1.5 text-left text-sm font-semibold text-slate-900"
                                        aria-expanded={!brClosed}
                                        onClick={() => toggleSection(brKey)}
                                      >
                                        {brClosed ? <IconChevronRight size={15} /> : <IconChevronDown size={15} />}
                                        <span>{br.id ? `Branch ${br.name}` : br.name}</span>
                                        {!br.active && <span className="badge badge-off">Off</span>}
                                        <span className="ml-2 text-xs font-normal text-slate-500">
                                          {br.totalGroups} group{br.totalGroups === 1 ? "" : "s"} · {br.totalLocations} loc · {br.totalCerts} cert{br.totalCerts === 1 ? "" : "s"}
                                        </span>
                                      </button>
                                      {isBrDropActive && dragItem?.kind === "group" && (
                                        <span className="ml-2 rounded-full bg-navy-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                                          Drop {dragItem.name} here
                                        </span>
                                      )}
                                    </div>
                                    {br.id && (
                                      <div className="flex items-center gap-3 text-xs">
                                        {isDelBr ? (
                                          <>
                                            <span>Delete Branch {br.name}?</span>
                                            <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                                            <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep</button>
                                          </>
                                        ) : (
                                          <>
                                            <button
                                              type="button"
                                              className="inline-flex items-center gap-0.5 font-semibold text-navy-800 hover:underline"
                                              onClick={() =>
                                                openQuickAdd({
                                                  divisionName: div.id ? div.name : "",
                                                  branchName: br.name,
                                                })
                                              }
                                            >
                                              <IconPlus size={13} />
                                              Location
                                            </button>
                                            <button type="button" className="font-semibold text-slate-700 hover:text-navy-900 hover:underline" onClick={() => setRenaming({ level: "branch", id: br.id!, name: br.name, divisionId: br.divisionId ?? "" })}>Rename</button>
                                            {br.isEmpty ? (
                                              <button type="button" className="font-semibold text-red-700 hover:underline" onClick={() => setDeleting({ level: "branch", id: br.id!, label: `Branch ${br.name}` })}>Delete</button>
                                            ) : (
                                              <button type="button" className="font-medium text-slate-600 hover:text-slate-900 hover:underline" onClick={() => toggleHeading.mutate({ level: "branch", id: br.id!, name: `Branch ${br.name}`, active: !br.active })}>
                                                {br.active ? "Turn off" : "Turn on"}
                                              </button>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                              {renaming?.level === "branch" && renaming.id === br.id && renderInlineRename()}

                              {!brClosed &&
                                br.groups.map((grp) => {
                                  const grpKey = `grp:${grp.id}`;
                                  const grpClosed = collapsed.has(grpKey);
                                  const isDelGrp = deleting?.level === "campus" && deleting.id === grp.id;
                                  const grpSampleState = grp.rows[0]?.state ?? "";
                                  const grpObj = groups.find((g) => g.id === grp.id);
                                  const isDraggingGrp = dragItem?.kind === "group" && dragItem.id === grp.id;
                                  const canDropLocHere =
                                    dragItem?.kind === "location" && dragItem.currentGroupId !== grp.id;
                                  const isGrpDropActive = canDropLocHere && dropTargetKey === grpKey;
                                  return (
                                    <Fragment key={grpKey}>
                                      {/* Group Header (draggable onto Branches, drop target for Locations) */}
                                      <tr
                                        draggable={!moveByDrop.isPending}
                                        onDragStart={(e) => {
                                          e.dataTransfer.effectAllowed = "move";
                                          e.dataTransfer.setData("text/plain", `group:${grp.id}`);
                                          setDragItem({
                                            kind: "group",
                                            id: grp.id,
                                            name: grp.name,
                                            clientId: grpObj?.client_id ?? "",
                                            accountName: grp.accountName,
                                            currentBranchId: br.id ?? null,
                                          });
                                        }}
                                        onDragEnd={clearDrag}
                                        onDragOver={(e) => {
                                          if (!canDropLocHere) return;
                                          e.preventDefault();
                                          e.dataTransfer.dropEffect = "move";
                                          if (dropTargetKey !== grpKey) setDropTargetKey(grpKey);
                                        }}
                                        onDragLeave={(e) => {
                                          if (dropTargetKey === grpKey && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                            setDropTargetKey(null);
                                          }
                                        }}
                                        onDrop={(e) => {
                                          if (!canDropLocHere || dragItem?.kind !== "location") return;
                                          e.preventDefault();
                                          const dragged = dragItem;
                                          clearDrag();
                                          moveByDrop.mutate({
                                            kind: "location-to-group",
                                            locationId: dragged.id,
                                            code: dragged.code,
                                            targetGroupId: grp.id,
                                            targetGroupName: grp.name,
                                          });
                                        }}
                                        className={`text-slate-800 transition-colors ${
                                          isGrpDropActive
                                            ? "bg-navy-100 ring-2 ring-inset ring-navy-600"
                                            : canDropLocHere
                                            ? "bg-navy-50/50"
                                            : "bg-slate-50/90"
                                        } ${isDraggingGrp ? "opacity-45 ring-2 ring-inset ring-navy-400" : ""}`}
                                      >
                                        <td colSpan={colSpan} className="py-1.5 pl-10 pr-3">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="inline-flex items-center gap-1.5">
                                              <IconGripVertical
                                                size={14}
                                                aria-hidden="true"
                                                title="Drag to move group to another branch"
                                                className="shrink-0 cursor-grab text-slate-400 hover:text-navy-700 active:cursor-grabbing"
                                              />
                                              <button
                                                type="button"
                                                className="inline-flex items-center gap-1.5 text-left text-xs font-bold text-slate-800"
                                                aria-expanded={!grpClosed}
                                                onClick={() => toggleSection(grpKey)}
                                              >
                                                {grpClosed ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />}
                                                <span>{grp.name}</span>
                                                {!grp.active && <span className="badge badge-off">Off</span>}
                                                <span className="ml-1.5 font-normal text-slate-500">
                                                  {grp.totalLocations} loc · {grp.totalCerts} cert{grp.totalCerts === 1 ? "" : "s"} · {grp.timezone.replace("America/", "").replace("_", " ")}
                                                </span>
                                              </button>
                                              {isGrpDropActive && dragItem?.kind === "location" && (
                                                <span className="ml-2 rounded-full bg-navy-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                                                  Drop {dragItem.code} here
                                                </span>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-3 text-xs">
                                              {isDelGrp ? (
                                                <>
                                                  <span>Delete {grp.name}?</span>
                                                  <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                                                  <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep</button>
                                                </>
                                              ) : (
                                                <>
                                                  <button
                                                    type="button"
                                                    className="inline-flex items-center gap-0.5 font-semibold text-navy-800 hover:underline"
                                                    onClick={() =>
                                                      openQuickAdd({
                                                        divisionName: div.id ? div.name : "",
                                                        branchName: br.id ? br.name : "",
                                                        accountName: grp.accountName,
                                                        groupName: grp.name,
                                                        state: grpSampleState,
                                                      })
                                                    }
                                                  >
                                                    <IconPlus size={13} />
                                                    Location
                                                  </button>
                                                  <button type="button" className="font-semibold text-slate-700 hover:text-navy-900 hover:underline" onClick={() => setRenaming({ level: "group", id: grp.id, name: grp.name, timezone: grp.timezone })}>Rename</button>
                                                  {grp.isEmpty ? (
                                                    <button type="button" className="font-semibold text-red-700 hover:underline" onClick={() => setDeleting({ level: "campus", id: grp.id, label: grp.name })}>Delete</button>
                                                  ) : (
                                                    <button type="button" className="font-medium text-slate-600 hover:text-slate-900 hover:underline" onClick={() => toggleHeading.mutate({ level: "group", id: grp.id, name: grp.name, active: !grp.active })}>
                                                      {grp.active ? "Turn off" : "Turn on"}
                                                    </button>
                                                  )}
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        </td>
                                      </tr>
                                      {renaming?.level === "group" && renaming.id === grp.id && renderInlineRename()}

                                      {!grpClosed && grp.rows.map(renderLocationRow)}

                                      {!grpClosed && grp.rows.length > 0 && (
                                        <tr className="bg-slate-50/40 text-[11px] text-slate-500">
                                          <td colSpan={3} className="py-1 pl-10 font-medium">
                                            Subtotal {grp.name}: {grp.totalLocations} location{grp.totalLocations === 1 ? "" : "s"}
                                            {grp.onLocations < grp.totalLocations ? `, ${grp.onLocations} on` : ""}
                                          </td>
                                          <td colSpan={3} className="py-1 px-3 font-medium">
                                            {grp.totalCerts} cert{grp.totalCerts === 1 ? "" : "s"}
                                          </td>
                                        </tr>
                                      )}
                                    </Fragment>
                                  );
                                })}
                            </Fragment>
                          );
                        })}
                    </Fragment>
                  );
                })
              )}
            </tbody>
            <tfoot className="border-t-2 border-slate-300 bg-slate-100/90 text-sm font-bold text-slate-900">
              <tr>
                <td colSpan={split ? 3 : 6} className="px-3 py-2.5">
                  Total: {visibleRows.length} location{visibleRows.length === 1 ? "" : "s"}
                </td>
                <td colSpan={3} className="px-3 py-2.5">
                  {totalCerts} cert{totalCerts === 1 ? "" : "s"}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Accounts with no locations (ACC-36, A8) */}
      {accountsWithNoLocations.length > 0 && (
        <section className="card space-y-2.5" aria-label="Accounts with no locations">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Accounts with no locations ({accountsWithNoLocations.length})
            </h3>
            <span className="text-xs text-slate-500">Add a first location or click an account to edit its settings.</span>
          </div>
          <ul className="divide-y divide-slate-100 text-sm">
            {accountsWithNoLocations.map((a) => {
              const isDel = deleting?.level === "customer" && deleting.id === a.id;
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <button
                    type="button"
                    className="font-semibold text-navy-800 hover:underline"
                    onClick={() => {
                      const full = accounts.find((x) => x.id === a.id);
                      if (full) setDetailAccount(full);
                    }}
                  >
                    {a.name} <span className="font-normal text-slate-500">({a.code})</span>
                  </button>
                  {isDel ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span>Delete {a.name}?</span>
                      <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                      <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep</button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 text-xs">
                      <button
                        type="button"
                        className="inline-flex items-center gap-0.5 font-semibold text-navy-800 hover:underline"
                        onClick={() => openQuickAdd({ accountName: a.name })}
                      >
                        <IconPlus size={13} />
                        Add first location
                      </button>
                      <button
                        type="button"
                        className="font-semibold text-red-700 hover:underline"
                        onClick={() => setDeleting({ level: "customer", id: a.id, label: a.name })}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-xs text-slate-500">
        <strong>Delete</strong> only appears on unused rows. Anything in use can be turned off instead so past badges
        and reports stay intact. All changes are recorded in the activity log.
      </p>
    </div>
  );
}
