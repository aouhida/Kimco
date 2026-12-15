import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { recordsApi, type AllRecordsFilters, type DocTypeLookup, type Lookup, type RecordRow } from "@/data/records";
import type { EquipConfig } from "@/data/lists";
import type { Account, Branch, Group, Location } from "@/data/setup";
import { EidLink } from "@/components/employees/EidLink";
import { formatLocationCode } from "@/employees/employeeHelpers";
import { formatDocTypeLabel } from "@/records/recordsLogic";
import { formatComboName, type ComboLookups } from "@/equipment/equipmentLogic";

interface Props {
  docTypes: DocTypeLookup[];
  certTypes: Lookup[];
  accounts: Account[];
  branches: Branch[];
  groups: Group[];
  locations: Location[];
  configs: EquipConfig[];
  comboLookups: ComboLookups;
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
}

const PAGE_SIZE = 50;

/** Server-paged All records table with Account/Branch/Group/Location filters, column filters, and Excel export (TR-50..TR-57, A8). */
export function AllRecordsTable({
  docTypes,
  certTypes,
  accounts,
  branches,
  groups,
  locations,
  configs,
  comboLookups,
  locById,
  groupById,
  dupCodes,
}: Props) {
  const { can } = useAuth();
  const canOpenFiles = can("test_scans") >= 1;

  const [docTypeId, setDocTypeId] = useState("");
  const [certTypeId, setCertTypeId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [autoOnly, setAutoOnly] = useState(false);
  const [scanMissingOnly, setScanMissingOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Per-column quick filters (TR-50)
  const [colDate, setColDate] = useState("");
  const [colEid, setColEid] = useState("");
  const [colName, setColName] = useState("");
  const [colDoc, setColDoc] = useState("");
  const [colCert, setColCert] = useState("");
  const [colLoc, setColLoc] = useState("");
  const [colEquip, setColEquip] = useState("");
  const [colResult, setColResult] = useState("");

  const filteredGroups = useMemo(
    () =>
      groups.filter(
        (g) => (!accountId || g.client_id === accountId) && (!branchId || g.branch_id === branchId),
      ),
    [groups, accountId, branchId],
  );

  const filteredLocations = useMemo(() => {
    const allowedGroupIds = new Set(filteredGroups.map((g) => g.id));
    return locations.filter((l) => {
      if (groupId && l.campus_id !== groupId) return false;
      if ((accountId || branchId) && !allowedGroupIds.has(l.campus_id)) return false;
      return true;
    });
  }, [locations, filteredGroups, groupId, accountId, branchId]);

  const scopeBuildingIds = useMemo<string[] | null>(() => {
    if (buildingId) return [buildingId];
    if (groupId || accountId || branchId) return filteredLocations.map((l) => l.id);
    return null;
  }, [buildingId, groupId, accountId, branchId, filteredLocations]);

  const serverFilters = useMemo<AllRecordsFilters>(
    () => ({
      docTypeId: docTypeId || undefined,
      certTypeId: certTypeId || undefined,
      buildingIds: scopeBuildingIds,
      autoLabeledOnly: autoOnly,
      scanMissingOnly,
      search: search.trim() || undefined,
    }),
    [docTypeId, certTypeId, scopeBuildingIds, autoOnly, scanMissingOnly, search],
  );

  const query = useQuery({
    queryKey: ["all-records", serverFilters, page],
    queryFn: () => recordsApi.listPaged(serverFilters, page, PAGE_SIZE),
  });

  const configById = useMemo(() => new Map(configs.map((c) => [c.id, c])), [configs]);
  const docById = useMemo(() => new Map(docTypes.map((d) => [d.id, d])), [docTypes]);

  const equipShortNames = (ids: string[] | null) =>
    (ids ?? [])
      .map((id) => {
        const cfg = configById.get(id);
        if (cfg) return formatComboName(cfg, comboLookups);
        return comboLookups.typesById.get(id)?.name ?? null;
      })
      .filter((x): x is string => Boolean(x));

  const formatRowDoc = (r: RecordRow) => {
    const dt = docById.get(r.doc_type_id);
    return formatDocTypeLabel(
      { name: r.doc_type, code: dt?.code ?? null, client_id: dt?.client_id ?? null },
      r.client,
    );
  };

  const applyColumnFilters = (list: RecordRow[]) =>
    list.filter((r) => {
      if (colDate && !r.record_date.includes(colDate.trim())) return false;
      if (colEid && !String(r.bullhorn_id).includes(colEid.trim())) return false;
      if (colName && !`${r.last_name}, ${r.first_name} ${r.first_name} ${r.last_name}`.toLowerCase().includes(colName.trim().toLowerCase())) {
        return false;
      }
      if (colDoc && !formatRowDoc(r).toLowerCase().includes(colDoc.trim().toLowerCase())) return false;
      if (colCert && !r.cert_type.toLowerCase().includes(colCert.trim().toLowerCase())) return false;
      const locText = `${r.campus} ${r.building}`.toLowerCase();
      if (colLoc && !locText.includes(colLoc.trim().toLowerCase())) return false;
      if (colEquip && !equipShortNames(r.config_ids).join(" ").toLowerCase().includes(colEquip.trim().toLowerCase())) {
        return false;
      }
      if (colResult) {
        const resText = r.is_test ? (r.passed ? "passed" : "failed") : "";
        if (!resText.includes(colResult.trim().toLowerCase())) return false;
      }
      return true;
    });

  const rows = useMemo(() => applyColumnFilters(query.data?.rows ?? []), [
    query.data?.rows,
    colDate,
    colEid,
    colName,
    colDoc,
    colCert,
    colLoc,
    colEquip,
    colResult,
  ]);

  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const openFile = useMutation({
    mutationFn: (r: RecordRow) =>
      recordsApi.openFile(r.file_path!, `${r.bullhorn_id} · ${r.doc_type} (${r.record_date})`),
    onSuccess: (url) => {
      window.open(url, "_blank", "noopener");
    },
  });

  const exportExcel = useMutation({
    mutationFn: async () => {
      const all = applyColumnFilters(await recordsApi.exportMatching(serverFilters));
      const sheetData = all.map((r) => ({
        Date: r.record_date,
        EID: r.bullhorn_id,
        "Last name": r.last_name,
        "First name": r.first_name,
        "Documentation type": formatRowDoc(r),
        "Certification type": r.cert_type,
        Account: r.client ?? "",
        Location: `${r.campus} · ${r.building}`,
        Equipment: equipShortNames(r.config_ids).join("; "),
        Result: r.is_test ? (r.passed ? "Passed" : "Failed") : "",
        Score: r.is_test && r.score != null ? r.score : "",
        Proctor: r.proctor ?? "",
        "Labeled automatically": r.auto_labeled ? "Yes" : "No",
      }));
      const ws = XLSX.utils.json_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Training_Records");
      XLSX.writeFile(wb, "Training_Records.xlsx");
    },
  });

  const resetPage = () => setPage(1);

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="label" htmlFor="ar-acct">Account</label>
            <select
              id="ar-acct"
              className="field"
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setGroupId("");
                setBuildingId("");
                resetPage();
              }}
            >
              <option value="">All accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ar-branch">Branch</label>
            <select
              id="ar-branch"
              className="field"
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                setGroupId("");
                setBuildingId("");
                resetPage();
              }}
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ar-grp">Group</label>
            <select
              id="ar-grp"
              className="field"
              value={groupId}
              onChange={(e) => {
                setGroupId(e.target.value);
                setBuildingId("");
                resetPage();
              }}
            >
              <option value="">All groups</option>
              {filteredGroups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ar-loc">Location</label>
            <select
              id="ar-loc"
              className="field"
              value={buildingId}
              onChange={(e) => {
                setBuildingId(e.target.value);
                resetPage();
              }}
            >
              <option value="">All locations</option>
              {filteredLocations.map((l) => {
                const g = groupById.get(l.campus_id);
                return (
                  <option key={l.id} value={l.id}>
                    {g ? `${g.name} · ` : ""}{l.code}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ar-doc">Documentation type</label>
            <select
              id="ar-doc"
              className="field"
              value={docTypeId}
              onChange={(e) => {
                setDocTypeId(e.target.value);
                resetPage();
              }}
            >
              <option value="">All types</option>
              {docTypes.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ar-cert">Certification type</label>
            <select
              id="ar-cert"
              className="field"
              value={certTypeId}
              onChange={(e) => {
                setCertTypeId(e.target.value);
                resetPage();
              }}
            >
              <option value="">All cert types</option>
              {certTypes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-56 flex-1 max-w-xs">
            <label className="label" htmlFor="ar-search">Search EID or name</label>
            <input
              id="ar-search"
              type="search"
              className="field"
              placeholder="Search EID or name"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetPage();
              }}
            />
          </div>
          <label className="mt-5 flex items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={autoOnly}
              onChange={(e) => {
                setAutoOnly(e.target.checked);
                resetPage();
              }}
            />
            Labeled automatically only
          </label>
          <label className="mt-5 flex items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={scanMissingOnly}
              onChange={(e) => {
                setScanMissingOnly(e.target.checked);
                resetPage();
              }}
            />
            Scan missing only
          </label>
          <div className="ml-auto mt-5 flex items-center gap-3">
            <span className="text-sm font-medium text-slate-700">
              {total} record{total === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={exportExcel.isPending || total === 0}
              onClick={() => exportExcel.mutate()}
            >
              {exportExcel.isPending ? "Exporting…" : "Excel"}
            </button>
          </div>
        </div>
      </div>

      {(openFile.error || exportExcel.error) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {plainMessage(openFile.error ?? exportExcel.error)}
        </p>
      )}

      {query.error ? (
        <div role="alert" className="card border-red-300 bg-red-50 text-sm font-semibold text-red-800">
          {plainMessage(query.error)}
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">All training records</caption>
            <thead className="bg-slate-100 text-xs text-slate-700">
              <tr>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">EID</th>
                <th className="p-2.5">Name</th>
                <th className="p-2.5">Documentation type</th>
                <th className="p-2.5">Certification type</th>
                <th className="p-2.5">Location</th>
                <th className="p-2.5">Equipment</th>
                <th className="p-2.5">Result</th>
                <th className="p-2.5">File</th>
              </tr>
              <tr className="border-t border-slate-200 bg-slate-50">
                <th className="p-1.5"><input aria-label="Filter date" className="field min-h-8 h-8 text-xs" value={colDate} onChange={(e) => setColDate(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5"><input aria-label="Filter EID" className="field min-h-8 h-8 w-24 text-xs" value={colEid} onChange={(e) => setColEid(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5"><input aria-label="Filter name" className="field min-h-8 h-8 text-xs" value={colName} onChange={(e) => setColName(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5"><input aria-label="Filter documentation type" className="field min-h-8 h-8 text-xs" value={colDoc} onChange={(e) => setColDoc(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5"><input aria-label="Filter certification type" className="field min-h-8 h-8 text-xs" value={colCert} onChange={(e) => setColCert(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5"><input aria-label="Filter location" className="field min-h-8 h-8 text-xs" value={colLoc} onChange={(e) => setColLoc(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5"><input aria-label="Filter equipment" className="field min-h-8 h-8 text-xs" value={colEquip} onChange={(e) => setColEquip(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5"><input aria-label="Filter result" className="field min-h-8 h-8 w-24 text-xs" value={colResult} onChange={(e) => setColResult(e.target.value)} placeholder="Filter…" /></th>
                <th className="p-1.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {query.isLoading && (
                <tr>
                  <td colSpan={9} className="p-4 text-center text-slate-600">Loading records…</td>
                </tr>
              )}
              {!query.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-4 text-center text-slate-600">No records match.</td>
                </tr>
              )}
              {rows.map((r) => {
                const eqList = equipShortNames(r.config_ids);
                const locLabel = formatLocationCode(r.building_id, locById, groupById, dupCodes);
                return (
                  <tr key={r.id}>
                    <td className="p-2.5 whitespace-nowrap">{r.record_date}</td>
                    <td className="p-2.5 whitespace-nowrap">
                      <EidLink employeeId={r.employee_id} eid={r.bullhorn_id} />
                    </td>
                    <td className="p-2.5 font-medium whitespace-nowrap">
                      {r.last_name}, {r.first_name}
                    </td>
                    <td className="p-2.5 space-y-1">
                      <div>{formatRowDoc(r)}</div>
                      <div className="flex flex-wrap gap-1">
                        {r.auto_labeled && <span className="badge badge-warn">Auto</span>}
                        {r.scan_status === "Missing" && <span className="badge badge-warn">Scan missing</span>}
                        {r.scan_status === "Overdue" && <span className="badge badge-bad">Scan overdue</span>}
                        {!r.file_path && r.file_removed_at && <span className="badge badge-bad">File removed</span>}
                      </div>
                    </td>
                    <td className="p-2.5">{r.cert_type}</td>
                    <td className="p-2.5 whitespace-nowrap">
                      {locLabel}
                      {r.client && <span className="block text-xs text-slate-500">{r.client}</span>}
                    </td>
                    <td className="p-2.5 text-xs">
                      {eqList.length > 0 ? eqList.map((e, i) => <div key={i}>{e}</div>) : "—"}
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      {r.is_test ? (
                        <span className={`badge ${r.passed ? "badge-ok" : "badge-bad"}`}>
                          {r.passed ? "Passed" : "Failed"}
                          {r.score != null ? ` · ${r.score}` : ""}
                        </span>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      {r.file_path && canOpenFiles ? (
                        <button
                          type="button"
                          className="font-semibold text-navy-800 underline hover:text-navy-950"
                          disabled={openFile.isPending}
                          onClick={() => openFile.mutate(r)}
                        >
                          View
                        </button>
                      ) : r.file_path ? (
                        <span className="text-xs text-slate-500">On file</span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-700">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
