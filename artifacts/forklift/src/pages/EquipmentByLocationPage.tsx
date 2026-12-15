import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { plainMessage } from "@/lib/errors";
import { listsApi, type EquipConfig } from "@/data/lists";
import { setupApi } from "@/data/setup";
import {
  formatComboName,
  naturalCompare,
  pickDefaultCopySource,
  planCopyFromLocation,
  planEquipmentImport,
  sortCombos,
  sortEquipmentTypes,
  type ComboLookups,
  type ImportPlan,
  type ImportPlanRow,
} from "@/equipment/equipmentLogic";

/** Equipment by location page (Spec 12 A4: EQ-50..EQ-83, A6). Admin only. */
export function EquipmentByLocationPage() {
  const qc = useQueryClient();
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const typesQ = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list });
  const brandsQ = useQuery({ queryKey: ["l-brands"], queryFn: listsApi.brands.list });
  const attsQ = useQuery({ queryKey: ["l-atts"], queryFn: listsApi.attachments.list });
  const powersQ = useQuery({ queryKey: ["l-powers"], queryFn: listsApi.powerTrains.list });
  const configsQ = useQuery({ queryKey: ["l-configs"], queryFn: listsApi.configs });
  const bldgEqQ = useQuery({ queryKey: ["l-all-bldg-eq"], queryFn: listsApi.allBuildingEquip });
  const usageQ = useQuery({ queryKey: ["eq-usage"], queryFn: listsApi.equipmentUsage });

  const [accountFilter, setAccountFilter] = useState("");
  const [locationId, setLocationId] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [onlyChecked, setOnlyChecked] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [liveMsg, setLiveMsg] = useState("");

  // Copy panel state (EQ-60..EQ-67)
  const [copyOpen, setCopyOpen] = useState(false);
  const [copySourceId, setCopySourceId] = useState("");

  // Import preview state (EQ-75..EQ-83)
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importPlan, setImportPlan] = useState<ImportPlan | null>(null);
  const [importFinished, setImportFinished] = useState(false);

  const accounts = accountsQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locations = locationsQ.data ?? [];
  const types = typesQ.data ?? [];
  const brands = brandsQ.data ?? [];
  const atts = attsQ.data ?? [];
  const powers = powersQ.data ?? [];
  const configs = configsQ.data ?? [];
  const bldgEq = bldgEqQ.data ?? [];

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);

  const lookups = useMemo<ComboLookups>(
    () => ({
      typesById: new Map(types.map((t) => [t.id, t])),
      brandsById: new Map(brands.map((b) => [b.id, b])),
      attachmentsById: new Map(atts.map((a) => [a.id, a])),
      powerTrainsById: new Map(powers.map((p) => [p.id, p])),
    }),
    [types, brands, atts, powers],
  );

  const activeLocations = useMemo(() => locations.filter((l) => l.active), [locations]);

  const filteredActiveLocations = useMemo(() => {
    return activeLocations.filter((l) => {
      if (!accountFilter) return true;
      const g = groupById.get(l.campus_id);
      return g?.client_id === accountFilter;
    });
  }, [activeLocations, accountFilter, groupById]);

  const groupedLocations = useMemo(() => {
    const map = new Map<string, { groupName: string; locs: typeof activeLocations }>();
    for (const l of filteredActiveLocations) {
      const gName = groupById.get(l.campus_id)?.name ?? "Other";
      const entry = map.get(l.campus_id) ?? { groupName: gName, locs: [] };
      entry.locs.push(l);
      map.set(l.campus_id, entry);
    }
    return [...map.values()]
      .sort((a, b) => naturalCompare(a.groupName, b.groupName))
      .map((g) => ({ ...g, locs: g.locs.sort((a, b) => naturalCompare(a.code, b.code)) }));
  }, [filteredActiveLocations, groupById]);

  // Machine counts per location (active combos only)
  const machineCountByLoc = useMemo(() => {
    const activeCfgSet = new Set(configs.filter((c) => c.active).map((c) => c.id));
    const m = new Map<string, number>();
    for (const be of bldgEq) {
      if (be.active && activeCfgSet.has(be.config_id)) {
        m.set(be.building_id, (m.get(be.building_id) ?? 0) + 1);
      }
    }
    return m;
  }, [configs, bldgEq]);

  const checkedSet = useMemo(() => {
    if (!locationId) return new Set<string>();
    return new Set(bldgEq.filter((be) => be.building_id === locationId && be.active).map((be) => be.config_id));
  }, [bldgEq, locationId]);

  const copyAdditions = useMemo(
    () => (copyOpen && copySourceId && locationId ? planCopyFromLocation(copySourceId, locationId, configs, bldgEq) : new Set<string>()),
    [copyOpen, copySourceId, locationId, configs, bldgEq],
  );

  // Checklist rows: every active combo + turned-off combos still checked at this location (EQ-51, EQ-52)
  const checklistRows = useMemo(() => {
    if (!locationId) return [];
    const sorted = sortCombos(configs, lookups);
    return sorted.filter((c) => {
      const isChecked = checkedSet.has(c.id);
      const willAdd = copyAdditions.has(c.id);
      if (!c.active && !isChecked) return false;
      if (typeFilter && c.type_id !== typeFilter) return false;
      if (onlyChecked && !isChecked && !willAdd) return false;
      return true;
    });
  }, [locationId, configs, lookups, checkedSet, copyAdditions, typeFilter, onlyChecked]);

  const selectedLoc = locById.get(locationId);
  const selectedLocLabel = selectedLoc
    ? `${groupById.get(selectedLoc.campus_id)?.name ?? ""} · ${selectedLoc.code}`
    : "";

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-all-bldg-eq"] });
    void qc.invalidateQueries({ queryKey: ["l-bldg-eq"] });
    void qc.invalidateQueries({ queryKey: ["eq-usage"] });
    void qc.invalidateQueries({ queryKey: ["equipment"] });
  };

  const toggleEquip = useMutation({
    mutationFn: (v: { configId: string; active: boolean }) =>
      listsApi.setBuildingEquip(locationId, v.configId, v.active),
    onSuccess: (_d, vars) => {
      const msg = vars.active ? "Added to location" : "Removed from location";
      setToast(msg);
      setLiveMsg(msg);
      invalidate();
    },
  });

  const applyCopy = useMutation({
    mutationFn: () => listsApi.copyLocationEquipment(copySourceId, locationId),
    onSuccess: (count) => {
      setCopyOpen(false);
      setToast(`${count} machine${count === 1 ? "" : "s"} turned on at ${selectedLoc?.code ?? "location"}.`);
      invalidate();
    },
  });

  const applyImport = useMutation({
    mutationFn: async () => {
      if (!importPlan || !importFileName) return;
      const changes = importPlan.rows
        .filter((r) => (r.status === "turn_on" || r.status === "turn_off") && r.locationId && r.configId)
        .map((r) => ({
          row_no: r.rowNo,
          location_id: r.locationId!,
          config_id: r.configId!,
          active: r.status === "turn_on",
        }));
      const results = await listsApi.importLocationEquipment(changes, importFileName);
      const resByRow = new Map(results.map((r) => [r.row_no, r]));
      let turnOn = 0;
      let turnOff = 0;
      let noChange = 0;
      let errors = 0;
      const updatedRows: ImportPlanRow[] = importPlan.rows.map((r) => {
        const res = resByRow.get(r.rowNo);
        if (res && !res.ok) {
          errors++;
          return { ...r, status: "error", note: res.message ?? "Could not save." };
        }
        if (r.status === "turn_on") turnOn++;
        else if (r.status === "turn_off") turnOff++;
        else if (r.status === "no_change") noChange++;
        else errors++;
        return r;
      });
      setImportPlan({ fileError: null, rows: updatedRows, counts: { turnOn, turnOff, noChange, errors } });
      setImportFinished(true);
      invalidate();
    },
  });

  const handleToggleCheckbox = (c: EquipConfig) => {
    if (copyOpen) return;
    setToast(null);
    const currentlyOn = checkedSet.has(c.id);
    if (currentlyOn) {
      const certCount = usageQ.data?.location_combo_certs?.[`${locationId}:${c.id}`] ?? 0;
      if (certCount > 0) {
        const ok = window.confirm(
          `${certCount} ${certCount === 1 ? "person holds" : "people hold"} an active certification on this at ${selectedLoc?.code ?? "this location"}. Their certifications stay valid, but no new evals can be recorded on it. Turn off?`,
        );
        if (!ok) return;
      }
    }
    toggleEquip.mutate({ configId: c.id, active: !currentlyOn });
  };

  const handleOpenCopy = () => {
    setImportPlan(null);
    setImportFileName(null);
    setImportFinished(false);
    setToast(null);
    const def = pickDefaultCopySource(locationId, activeLocations, configs, bldgEq);
    setCopySourceId(def);
    setCopyOpen(true);
  };

  const handleExportExcel = () => {
    const activeCombos = sortCombos(
      configs.filter((c) => c.active),
      lookups,
    );
    const activePairSet = new Set(bldgEq.filter((be) => be.active).map((be) => `${be.building_id}:${be.config_id}`));
    const sortedLocs = [...activeLocations].sort((a, b) => {
      const ga = groupById.get(a.campus_id)?.name ?? "";
      const gb = groupById.get(b.campus_id)?.name ?? "";
      return naturalCompare(ga, gb) || naturalCompare(a.code, b.code);
    });

    const rows: Record<string, string>[] = [];
    for (const loc of sortedLocs) {
      const grp = groupById.get(loc.campus_id);
      const acct = grp ? accountById.get(grp.client_id) : undefined;
      for (const c of activeCombos) {
        rows.push({
          Account: acct?.name ?? "",
          Group: grp?.name ?? "",
          Location: loc.code,
          Type: lookups.typesById.get(c.type_id)?.name ?? "",
          Brand: lookups.brandsById.get(c.brand_id)?.name ?? "",
          Attachment: lookups.attachmentsById.get(c.attachment_id)?.name ?? "",
          Power: lookups.powerTrainsById.get(c.power_train_id)?.name ?? "",
          "At location": activePairSet.has(`${loc.id}:${c.id}`) ? "Yes" : "No",
        });
      }
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Equipment_by_Location");
    XLSX.writeFile(wb, "Equipment_by_Location.xlsx");
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setCopyOpen(false);
    setToast(null);
    setImportFinished(false);
    setImportFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: "" });
      const plan = planEquipmentImport(sheetRows, {
        locations,
        groups,
        accounts,
        configs,
        lookups,
        buildingEquip: bldgEq,
      });
      setImportPlan(plan);
    } catch (err) {
      setImportPlan({
        fileError: plainMessage(err),
        rows: [],
        counts: { turnOn: 0, turnOff: 0, noChange: 0, errors: 0 },
      });
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  // Source locations for Copy dropdown (all other active locations grouped by group)
  const copySourceGroups = useMemo(() => {
    const others = activeLocations.filter((l) => l.id !== locationId);
    const map = new Map<string, { groupName: string; locs: typeof others }>();
    for (const l of others) {
      const gName = groupById.get(l.campus_id)?.name ?? "Other";
      const entry = map.get(l.campus_id) ?? { groupName: gName, locs: [] };
      entry.locs.push(l);
      map.set(l.campus_id, entry);
    }
    return [...map.values()]
      .sort((a, b) => naturalCompare(a.groupName, b.groupName))
      .map((g) => ({ ...g, locs: g.locs.sort((a, b) => naturalCompare(a.code, b.code)) }));
  }, [activeLocations, locationId, groupById]);

  const previewRows = useMemo(
    () => (importPlan ? importPlan.rows.filter((r) => r.status !== "no_change") : []),
    [importPlan],
  );
  const totalChangesToApply = importPlan ? importPlan.counts.turnOn + importPlan.counts.turnOff : 0;

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        Check the equipment that exists at each location. Evaluators can only pick checked equipment when they record an
        eval at that location.
      </p>

      <p className="sr-only" role="status" aria-live="polite">
        {liveMsg}
      </p>

      {/* Top controls: Account, Location, Type, Only checked + Copy / Export / Import */}
      <div className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="ebl-acct">Account</label>
            <select
              id="ebl-acct"
              className="field"
              value={accountFilter}
              onChange={(e) => {
                setAccountFilter(e.target.value);
                setLocationId("");
                setCopyOpen(false);
              }}
            >
              <option value="">All accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="label" htmlFor="ebl-loc">Location</label>
            <select
              id="ebl-loc"
              className="field"
              value={locationId}
              onChange={(e) => {
                const next = e.target.value;
                setLocationId(next);
                if (copyOpen && next === copySourceId) setCopyOpen(false);
              }}
            >
              <option value="">Choose a location…</option>
              {groupedLocations.map((g) => (
                <optgroup key={g.groupName} label={g.groupName}>
                  {g.locs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {g.groupName} · {l.code}
                      {l.street ? ` · ${l.street}` : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ebl-type">Type</label>
            <select id="ebl-type" className="field" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">All types</option>
              {sortEquipmentTypes(types.filter((t) => t.active)).map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={onlyChecked}
                onChange={(e) => setOnlyChecked(e.target.checked)}
              />
              Only checked
            </label>
            {locationId && (
              <span className="text-sm font-medium text-slate-700">
                {checkedSet.size} checked at this location
              </span>
            )}
            {toast && <span role="status" className="badge badge-ok">{toast}</span>}
          </div>

          <div className="flex flex-wrap gap-2">
            {locationId && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={copyOpen}
                onClick={handleOpenCopy}
              >
                Copy from another location
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={handleExportExcel}>
              Export Excel
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => importInputRef.current?.click()}
            >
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
      </div>

      {/* Copy from another location panel (EQ-60..EQ-67) */}
      {copyOpen && locationId && (
        <section className="card space-y-3 border-navy-300 bg-navy-50/40" aria-label="Copy from another location">
          {copySourceGroups.length === 0 ? (
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-800">There is no other location to copy from.</p>
              <button type="button" className="btn btn-secondary" onClick={() => setCopyOpen(false)}>Close</button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                <span>Copy equipment from</span>
                <select
                  aria-label="Source location"
                  className="field min-h-9 h-9 w-auto min-w-56 text-sm"
                  value={copySourceId}
                  onChange={(e) => setCopySourceId(e.target.value)}
                >
                  {copySourceGroups.map((g) => (
                    <optgroup key={g.groupName} label={g.groupName}>
                      {g.locs.map((l) => (
                        <option key={l.id} value={l.id}>
                          {g.groupName} · {l.code} ({machineCountByLoc.get(l.id) ?? 0} machines)
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <span>
                  to <strong>{selectedLocLabel}</strong>
                </span>
              </div>
              <p className="text-xs text-slate-700">
                Adds the machines {selectedLoc?.code} is missing. Never removes anything. Uncheck extras by hand.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <span className="badge badge-ok">
                  {copyAdditions.size} machine{copyAdditions.size === 1 ? "" : "s"} to turn on
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={copyAdditions.size === 0 || applyCopy.isPending}
                  onClick={() => applyCopy.mutate()}
                >
                  {applyCopy.isPending
                    ? "Applying…"
                    : copyAdditions.size === 0
                      ? "Nothing to add"
                      : `Apply ${copyAdditions.size} change${copyAdditions.size === 1 ? "" : "s"}`}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setCopyOpen(false)}>
                  Cancel
                </button>
              </div>
              {applyCopy.error && (
                <p role="alert" className="text-sm font-semibold text-red-800">
                  {plainMessage(applyCopy.error)}
                </p>
              )}
            </>
          )}
        </section>
      )}

      {/* Import preview card (EQ-75..EQ-83) */}
      {importPlan && importFileName && (
        <section className="card space-y-3 border-navy-300" aria-label="Import preview">
          {importPlan.fileError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">
              <span>{importPlan.fileError}</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setImportPlan(null);
                  setImportFileName(null);
                }}
              >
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
                  <span className="badge badge-ok">{importPlan.counts.turnOn} turn on</span>
                  <span className="badge badge-warn">{importPlan.counts.turnOff} turn off</span>
                  <span className="badge badge-off">{importPlan.counts.noChange} no change</span>
                  <span className={importPlan.counts.errors > 0 ? "badge badge-bad" : "badge badge-off"}>
                    {importPlan.counts.errors} error{importPlan.counts.errors === 1 ? "" : "s"}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-700">
                {importFinished
                  ? "Rows with errors were not saved. Fix them in the file and import again."
                  : "Nothing is saved yet. This only turns machines on or off at a location. It never adds new combos or deletes anything. Rows with errors are skipped."}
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
                        <th className="p-2">Group</th>
                        <th className="p-2">Location</th>
                        <th className="p-2">Type</th>
                        <th className="p-2">Brand</th>
                        <th className="p-2">Attachment</th>
                        <th className="p-2">Power</th>
                        <th className="p-2">Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {previewRows.map((r) => (
                        <tr key={`${r.rowNo}-${r.location}-${r.type}`}>
                          <td className="p-2 font-mono">{r.rowNo}</td>
                          <td className="p-2 whitespace-nowrap">
                            {r.status === "turn_on" && <span className="badge badge-ok">Turn on</span>}
                            {r.status === "turn_off" && <span className="badge badge-warn">Turn off</span>}
                            {r.status === "error" && <span className="badge badge-bad">Error</span>}
                          </td>
                          <td className="p-2">{r.group || "—"}</td>
                          <td className="p-2 font-medium">{r.location || "—"}</td>
                          <td className="p-2">{r.type}</td>
                          <td className="p-2">{r.brand}</td>
                          <td className="p-2">{r.attachment}</td>
                          <td className="p-2">{r.power}</td>
                          <td className="p-2 text-red-800">{r.note}</td>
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
                      disabled={totalChangesToApply === 0 || applyImport.isPending}
                      onClick={() => applyImport.mutate()}
                    >
                      {applyImport.isPending
                        ? "Applying…"
                        : `Apply ${totalChangesToApply} change${totalChangesToApply === 1 ? "" : "s"}`}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={applyImport.isPending}
                      onClick={() => {
                        setImportPlan(null);
                        setImportFileName(null);
                      }}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setImportPlan(null);
                      setImportFileName(null);
                      setImportFinished(false);
                    }}
                  >
                    Close
                  </button>
                )}
              </div>

              {applyImport.error && (
                <p role="alert" className="text-sm font-semibold text-red-800">
                  {plainMessage(applyImport.error)}
                </p>
              )}
            </>
          )}
        </section>
      )}

      {toggleEquip.error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {plainMessage(toggleEquip.error)}
        </p>
      )}

      {/* Location checklist table (EQ-50..EQ-55) */}
      {locationId ? (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Equipment at {selectedLocLabel}</caption>
            <thead className="bg-slate-100 text-xs text-slate-700">
              <tr>
                <th className="p-2.5 w-36">At location</th>
                <th className="p-2.5">Type</th>
                <th className="p-2.5">Brand</th>
                <th className="p-2.5">Attachment</th>
                <th className="p-2.5">Power</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {checklistRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-slate-600">
                    No equipment to show.
                  </td>
                </tr>
              ) : (
                checklistRows.map((c) => {
                  const isChecked = checkedSet.has(c.id);
                  const willAdd = copyAdditions.has(c.id);
                  const displayChecked = isChecked || willAdd;
                  const t = lookups.typesById.get(c.type_id)?.name ?? "?";
                  const b = lookups.brandsById.get(c.brand_id)?.name ?? "?";
                  const a = lookups.attachmentsById.get(c.attachment_id)?.name ?? "?";
                  const p = lookups.powerTrainsById.get(c.power_train_id)?.name ?? "?";
                  const comboName = formatComboName(c, lookups);

                  return (
                    <tr
                      key={c.id}
                      className={
                        willAdd
                          ? "bg-emerald-50/60"
                          : displayChecked
                            ? ""
                            : "bg-slate-50/60 text-slate-500"
                      }
                    >
                      <td className="p-2.5">
                        <label className="inline-flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            className="h-5 w-5"
                            aria-label={`${comboName} at ${selectedLocLabel}`}
                            checked={displayChecked}
                            disabled={copyOpen || toggleEquip.isPending}
                            onChange={() => handleToggleCheckbox(c)}
                          />
                          {willAdd && <span className="badge badge-ok">Turn on</span>}
                          {!c.active && <span className="badge badge-off">combo off</span>}
                        </label>
                      </td>
                      <td className="p-2.5 font-medium">{t}</td>
                      <td className="p-2.5">{b}</td>
                      <td className="p-2.5">{a}</td>
                      <td className="p-2.5">{p}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-slate-600">Choose a location above to view and edit its equipment checklist.</p>
      )}
    </div>
  );
}
