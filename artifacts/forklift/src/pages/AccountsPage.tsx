import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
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
import { LocationRowForm } from "@/components/setup/LocationRowForm";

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

/** Redesigned Accounts and Locations page (Spec 13: ACC-01..ACC-78, A8). Admin only. */
export function AccountsPage() {
  const qc = useQueryClient();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const deleteConfirmRef = useRef<HTMLButtonElement | null>(null);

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
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [detailAccount, setDetailAccount] = useState<Account | null>(null);
  const [renaming, setRenaming] = useState<RenameTarget | null>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);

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

  // Focus inline delete confirm button when it appears (Accessibility)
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
    // Collapse every branch so divisions and branch headings remain showing (ACC-15)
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

  const SortTh = ({ col, label }: { col: LocationSortKey; label: string }) => {
    const active = sortKey === col;
    const arrow = active ? (sortDir === "asc" ? " ▲" : " ▼") : "";
    return (
      <th className="p-2.5 whitespace-nowrap">
        <button
          type="button"
          className="inline-flex items-center font-semibold text-slate-800 hover:text-navy-900"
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
        <tr key={r.locationId}>
          <td colSpan={9} className="p-2">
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

    return (
      <tr key={r.locationId} className={r.effectiveOn ? "" : "bg-slate-50 text-slate-500 opacity-75"}>
        <td className="p-2.5">{r.divisionName || "—"}</td>
        <td className="p-2.5">
          {r.branchName ? r.branchName : <span className="badge badge-warn">Not set</span>}
        </td>
        <td className="p-2.5">
          {acctObj ? (
            <button
              type="button"
              className="font-semibold text-navy-800 underline hover:text-navy-950"
              onClick={() => setDetailAccount(acctObj)}
            >
              {r.accountName}
            </button>
          ) : (
            r.accountName || "—"
          )}
        </td>
        <td className="p-2.5 font-semibold text-slate-900 whitespace-nowrap">{r.code}</td>
        <td className="p-2.5 whitespace-nowrap">{r.groupName}</td>
        <td className="p-2.5">{r.address}</td>
        <td className="p-2.5 whitespace-nowrap text-xs">
          {r.certs > 0 ? (
            <span className="font-semibold text-slate-900">
              {r.certs} cert{r.certs === 1 ? "" : "s"}
            </span>
          ) : r.inUse ? (
            <span className="text-slate-700">In use</span>
          ) : (
            <span className="text-slate-400">Not used yet</span>
          )}
        </td>
        <td className="p-2.5 whitespace-nowrap">
          <span className={`badge ${r.effectiveOn ? "badge-ok" : "badge-off"}`}>
            {r.effectiveOn ? "On" : "Off"}
          </span>
        </td>
        <td className="p-2.5 whitespace-nowrap">
          {isDeletingThis ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span>
                Delete <strong>{r.code}</strong> ({r.groupName}) for good? Nothing uses it yet.
              </span>
              <button
                ref={deleteConfirmRef}
                type="button"
                className="btn btn-danger min-h-8 h-8 px-2.5 text-xs"
                disabled={confirmDelete.isPending}
                onClick={() => confirmDelete.mutate(deleting)}
              >
                Delete
              </button>
              <button
                type="button"
                className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs"
                onClick={() => setDeleting(null)}
              >
                Keep it
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                className="font-semibold text-navy-800 underline hover:text-navy-950"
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
                  className="font-semibold text-red-800 underline hover:text-red-950"
                  onClick={() => setDeleting({ level: "location", id: r.locationId, label: `${r.code} (${r.groupName})` })}
                >
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  className="font-semibold text-slate-700 underline hover:text-slate-950"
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

  const renderInlineRename = (colSpan: number) => {
    if (!renaming) return null;
    return (
      <tr className="bg-amber-50/70">
        <td colSpan={colSpan} className="p-2.5">
          <form
            className="flex flex-wrap items-end gap-2"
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
      <p className="max-w-3xl text-sm text-slate-700">
        One row for each location with an address. The address prints on the badge, so keep it exact. Group fills in as
        Branch + Account, like &ldquo;82 Maersk&rdquo;. Admin only.
      </p>

      {banner && (
        <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
          {banner}
        </div>
      )}
      {(actionErr || divisionsQ.error || branchesQ.error || accountsQ.error || groupsQ.error || locationsQ.error) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {actionErr ??
            plainMessage(
              divisionsQ.error ?? branchesQ.error ?? accountsQ.error ?? groupsQ.error ?? locationsQ.error,
            )}
        </p>
      )}

      {/* Toolbar (ACC-10..ACC-17) */}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingRowId(null);
              setAddingRow((v) => !v);
            }}
          >
            Add row
          </button>

          <div className="min-w-56 flex-1 max-w-sm">
            <label className="label text-xs" htmlFor="acc-search">Search</label>
            <input
              id="acc-search"
              type="search"
              className="field"
              placeholder="Search account, location or address"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="w-44">
            <label className="label text-xs" htmlFor="acc-branch">Branch</label>
            <select id="acc-branch" className="field" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>Branch {b.name}</option>
              ))}
            </select>
          </div>

          {/* Phone sort dropdown (ACC-20) */}
          <div className="w-48 sm:hidden">
            <label className="label text-xs" htmlFor="acc-sort-mobile">Sort</label>
            <select
              id="acc-sort-mobile"
              className="field"
              value={`${sortKey}:${sortDir}`}
              onChange={(e) => {
                const [k, d] = e.target.value.split(":") as [LocationSortKey, "asc" | "desc"];
                setSortKey(k);
                setSortDir(d);
              }}
            >
              <option value="group:asc">Sort: Group (A to Z)</option>
              <option value="group:desc">Sort: Group (Z to A)</option>
              <option value="location:asc">Sort: Location (A to Z)</option>
              <option value="account:asc">Sort: Account (A to Z)</option>
              <option value="branch:asc">Sort: Branch (A to Z)</option>
              <option value="usedBy:desc">Sort: Most certs</option>
            </select>
          </div>

          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" onClick={handleExportExcel}>
              Export Excel
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => importInputRef.current?.click()}>
              Import Excel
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

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2 text-slate-800">
            <input type="checkbox" className="h-4 w-4" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
            Show turned off
          </label>
          <label className="flex items-center gap-2 text-slate-800">
            <input type="checkbox" className="h-4 w-4" checked={split} onChange={(e) => setSplit(e.target.checked)} />
            Split into sections
          </label>
          {split && (
            <div className="flex gap-2">
              <button type="button" className="text-xs font-semibold text-navy-800 underline" onClick={handleExpandAll}>
                Expand all
              </button>
              <button type="button" className="text-xs font-semibold text-navy-800 underline" onClick={handleCollapseAll}>
                Collapse all
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Account Detail Panel (A8) */}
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

      {/* Add row form at top (ACC-40) */}
      {addingRow && (
        <LocationRowForm
          editing={null}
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
            setBanner(msg);
            invalidateAll();
          }}
          onCancel={() => setAddingRow(false)}
        />
      )}

      {/* Main Locations Table — column headings ALWAYS above columns (A8) */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Accounts and locations</caption>
          <thead className="bg-slate-100 text-xs text-slate-700">
            <tr>
              <SortTh col="division" label="Division" />
              <SortTh col="branch" label="Branch" />
              <SortTh col="account" label="Account" />
              <SortTh col="location" label="Location" />
              <SortTh col="group" label="Group" />
              <SortTh col="address" label="Address" />
              <SortTh col="usedBy" label="Used by" />
              <SortTh col="status" label="Status" />
              <th className="p-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {!split ? (
              visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-4 text-center text-slate-600">No rows match.</td>
                </tr>
              ) : (
                visibleRows.map(renderLocationRow)
              )
            ) : sections.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-4 text-center text-slate-600">No rows match.</td>
              </tr>
            ) : (
              sections.map((div) => {
                const divKey = `div:${div.id ?? "none"}`;
                const divClosed = collapsed.has(divKey);
                const isDelDiv = deleting?.level === "division" && deleting.id === div.id;
                return (
                  <Fragment key={divKey}>
                    <tr className="bg-navy-900/5 font-bold text-slate-900">
                      <td colSpan={9} className="p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1.5 text-left font-bold"
                            aria-expanded={!divClosed}
                            onClick={() => toggleSection(divKey)}
                          >
                            <span>{divClosed ? "▸" : "▾"}</span>
                            <span>{div.name}</span>
                            {!div.active && <span className="badge badge-off">Off</span>}
                            <span className="ml-2 text-xs font-normal text-slate-600">
                              {div.totalGroups} group{div.totalGroups === 1 ? "" : "s"}, {div.totalLocations} location
                              {div.totalLocations === 1 ? "" : "s"}, {div.totalCerts} cert{div.totalCerts === 1 ? "" : "s"}
                            </span>
                          </button>
                          {div.id && (
                            <div className="flex items-center gap-2 text-xs font-normal">
                              {isDelDiv ? (
                                <>
                                  <span>Delete {div.name} for good?</span>
                                  <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                                  <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep it</button>
                                </>
                              ) : (
                                <>
                                  <button type="button" className="font-semibold text-navy-800 underline" onClick={() => setRenaming({ level: "division", id: div.id!, name: div.name })}>Rename</button>
                                  {div.isEmpty ? (
                                    <button type="button" className="font-semibold text-red-800 underline" onClick={() => setDeleting({ level: "division", id: div.id!, label: div.name })}>Delete</button>
                                  ) : (
                                    <button type="button" className="font-semibold text-slate-700 underline" onClick={() => toggleHeading.mutate({ level: "division", id: div.id!, name: div.name, active: !div.active })}>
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
                    {renaming?.level === "division" && renaming.id === div.id && renderInlineRename(9)}

                    {!divClosed &&
                      div.branches.map((br) => {
                        const brKey = `br:${div.id ?? "none"}:${br.id ?? "none"}`;
                        const brClosed = collapsed.has(brKey);
                        const isDelBr = deleting?.level === "branch" && deleting.id === br.id;
                        return (
                          <Fragment key={brKey}>
                            <tr className="bg-slate-100/90 font-semibold text-slate-900">
                              <td colSpan={9} className="py-2 pl-6 pr-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    className="inline-flex items-center gap-1.5 text-left font-semibold"
                                    aria-expanded={!brClosed}
                                    onClick={() => toggleSection(brKey)}
                                  >
                                    <span>{brClosed ? "▸" : "▾"}</span>
                                    <span>{br.id ? `Branch ${br.name}` : br.name}</span>
                                    {!br.active && <span className="badge badge-off">Off</span>}
                                    <span className="ml-2 text-xs font-normal text-slate-600">
                                      {br.totalGroups} group{br.totalGroups === 1 ? "" : "s"}, {br.totalLocations} location
                                      {br.totalLocations === 1 ? "" : "s"}, {br.totalCerts} cert{br.totalCerts === 1 ? "" : "s"}
                                    </span>
                                  </button>
                                  {br.id && (
                                    <div className="flex items-center gap-2 text-xs font-normal">
                                      {isDelBr ? (
                                        <>
                                          <span>Delete Branch {br.name} for good?</span>
                                          <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                                          <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep it</button>
                                        </>
                                      ) : (
                                        <>
                                          <button type="button" className="font-semibold text-navy-800 underline" onClick={() => setRenaming({ level: "branch", id: br.id!, name: br.name, divisionId: br.divisionId ?? "" })}>Rename</button>
                                          {br.isEmpty ? (
                                            <button type="button" className="font-semibold text-red-800 underline" onClick={() => setDeleting({ level: "branch", id: br.id!, label: `Branch ${br.name}` })}>Delete</button>
                                          ) : (
                                            <button type="button" className="font-semibold text-slate-700 underline" onClick={() => toggleHeading.mutate({ level: "branch", id: br.id!, name: `Branch ${br.name}`, active: !br.active })}>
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
                            {renaming?.level === "branch" && renaming.id === br.id && renderInlineRename(9)}

                            {!brClosed &&
                              br.groups.map((grp) => {
                                const grpKey = `grp:${grp.id}`;
                                const grpClosed = collapsed.has(grpKey);
                                const isDelGrp = deleting?.level === "campus" && deleting.id === grp.id;
                                return (
                                  <Fragment key={grpKey}>
                                    <tr className="bg-slate-50 font-medium text-slate-800">
                                      <td colSpan={9} className="py-1.5 pl-10 pr-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <button
                                            type="button"
                                            className="inline-flex items-center gap-1.5 text-left font-semibold"
                                            aria-expanded={!grpClosed}
                                            onClick={() => toggleSection(grpKey)}
                                          >
                                            <span>{grpClosed ? "▸" : "▾"}</span>
                                            <span>{grp.name}</span>
                                            {!grp.active && <span className="badge badge-off">Off</span>}
                                            <span className="ml-2 text-xs font-normal text-slate-600">
                                              {grp.totalLocations} location{grp.totalLocations === 1 ? "" : "s"},{" "}
                                              {grp.totalCerts} cert{grp.totalCerts === 1 ? "" : "s"} · {grp.timezone}
                                            </span>
                                          </button>
                                          <div className="flex items-center gap-2 text-xs font-normal">
                                            {isDelGrp ? (
                                              <>
                                                <span>Delete {grp.name} for good?</span>
                                                <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                                                <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep it</button>
                                              </>
                                            ) : (
                                              <>
                                                <button type="button" className="font-semibold text-navy-800 underline" onClick={() => setRenaming({ level: "group", id: grp.id, name: grp.name, timezone: grp.timezone })}>Rename</button>
                                                {grp.isEmpty ? (
                                                  <button type="button" className="font-semibold text-red-800 underline" onClick={() => setDeleting({ level: "campus", id: grp.id, label: grp.name })}>Delete</button>
                                                ) : (
                                                  <button type="button" className="font-semibold text-slate-700 underline" onClick={() => toggleHeading.mutate({ level: "group", id: grp.id, name: grp.name, active: !grp.active })}>
                                                    {grp.active ? "Turn off" : "Turn on"}
                                                  </button>
                                                )}
                                              </>
                                            )}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                    {renaming?.level === "group" && renaming.id === grp.id && renderInlineRename(9)}

                                    {!grpClosed && grp.rows.map(renderLocationRow)}

                                    {!grpClosed && grp.rows.length > 0 && (
                                      <tr className="bg-slate-50/70 text-xs text-slate-600">
                                        <td colSpan={6} className="py-1.5 pl-10 font-medium">
                                          Subtotal {grp.name}: {grp.totalLocations} location
                                          {grp.totalLocations === 1 ? "" : "s"}
                                          {grp.onLocations < grp.totalLocations ? `, ${grp.onLocations} on` : ""}
                                        </td>
                                        <td colSpan={3} className="py-1.5 font-medium">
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
          <tfoot className="border-t-2 border-slate-300 bg-slate-100 text-sm font-bold text-slate-900">
            <tr>
              <td colSpan={6} className="p-2.5">
                Total: {visibleRows.length} location{visibleRows.length === 1 ? "" : "s"}
              </td>
              <td colSpan={3} className="p-2.5">
                {totalCerts} cert{totalCerts === 1 ? "" : "s"}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-xs text-slate-600">
        <strong>Delete</strong> only shows on rows nothing uses yet. Anything in use can be turned off instead: it drops
        out of lists but stays on old certs and reports. Every change is kept in the activity log.
      </p>

      {/* Accounts with no locations (ACC-36, A8) */}
      {accountsWithNoLocations.length > 0 && (
        <section className="card space-y-2" aria-label="Accounts with no locations">
          <h3 className="text-sm font-bold text-slate-900">Accounts with no locations</h3>
          <ul className="divide-y divide-slate-100 text-sm">
            {accountsWithNoLocations.map((a) => {
              const isDel = deleting?.level === "customer" && deleting.id === a.id;
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <button
                    type="button"
                    className="font-semibold text-navy-800 underline hover:text-navy-950"
                    onClick={() => {
                      const full = accounts.find((x) => x.id === a.id);
                      if (full) setDetailAccount(full);
                    }}
                  >
                    {a.name} ({a.code})
                  </button>
                  {isDel ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span>Delete {a.name} for good?</span>
                      <button ref={deleteConfirmRef} type="button" className="btn btn-danger min-h-7 h-7 px-2 text-xs" onClick={() => confirmDelete.mutate(deleting)}>Delete</button>
                      <button type="button" className="btn btn-secondary min-h-7 h-7 px-2 text-xs" onClick={() => setDeleting(null)}>Keep it</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="text-xs font-semibold text-red-800 underline"
                      onClick={() => setDeleting({ level: "customer", id: a.id, label: a.name })}
                    >
                      Delete
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
