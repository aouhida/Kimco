import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { listsApi, type DocTypeRow } from "@/data/lists";
import { setupApi } from "@/data/setup";
import { naturalCompare } from "@/equipment/equipmentLogic";
import {
  DOC_RULE_BY_VALUE,
  DOC_RULE_LIST,
  docRule,
  isStricterRule,
  type DocRuleValue,
} from "@/setup/docRulesLogic";

/** Documentation types + Document rules + Check-it card (Spec 14 A3: SET-20..SET-40, A6). Admin only. */
export function DocumentationTypesPage() {
  const qc = useQueryClient();

  const docTypesQ = useQuery({ queryKey: ["l-docs"], queryFn: listsApi.docTypes });
  const usageQ = useQuery({ queryKey: ["doc-type-usage"], queryFn: listsApi.docTypeUsage });
  const rulesQ = useQuery({ queryKey: ["doc-rules"], queryFn: listsApi.docRules });
  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const branchesQ = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });

  // Part 1: List of types state
  const [newName, setNewName] = useState("");
  const [newIsTest, setNewIsTest] = useState(false);
  const [newOrder, setNewOrder] = useState("100");
  const [addErr, setAddErr] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { name: string; is_test: boolean; sort_order: string }>>({});
  const [listToast, setListToast] = useState<string | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);

  // Fix spelling dialog (SET-25)
  const [fixing, setFixing] = useState<{ doc: DocTypeRow; newName: string; reason: string } | null>(null);

  // Part 2: Document rules state
  const [selectedDocId, setSelectedDocId] = useState("");
  const [acctSearch, setAcctSearch] = useState("");
  const [acctFilter, setAcctFilter] = useState("");
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());
  const [ruleToast, setRuleToast] = useState<string | null>(null);
  const [ruleErr, setRuleErr] = useState<string | null>(null);

  // Pending stricter-rule confirmation (A6)
  const [pendingRuleChange, setPendingRuleChange] = useState<{
    docTypeId: string;
    docName: string;
    clientId?: string;
    buildingId?: string;
    targetName: string;
    newRule: DocRuleValue;
    missingPeople: number;
    bookedEvals: number;
  } | null>(null);

  // Check-it card (SET-39)
  const [checkLocId, setCheckLocId] = useState("");

  const docTypes = docTypesQ.data ?? [];
  const rules = rulesQ.data ?? [];
  const accounts = accountsQ.data ?? [];
  const branches = branchesQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locations = locationsQ.data ?? [];

  const usageById = useMemo(() => new Map((usageQ.data ?? []).map((u) => [u.doc_type_id, u])), [usageQ.data]);
  const branchById = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const activeDocTypes = useMemo(
    () => [...docTypes.filter((d) => d.active)].sort((a, b) => a.sort_order - b.sort_order || naturalCompare(a.name, b.name)),
    [docTypes],
  );

  // Default selected type in Document rules to Client written test (SET-32)
  useEffect(() => {
    if (!selectedDocId && activeDocTypes.length > 0) {
      const cw = activeDocTypes.find((d) => d.code === "client_written" || d.name.toLowerCase().includes("client written"));
      setSelectedDocId(cw?.id ?? activeDocTypes[0].id);
    }
  }, [selectedDocId, activeDocTypes]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-docs"] });
    void qc.invalidateQueries({ queryKey: ["doc-types"] });
    void qc.invalidateQueries({ queryKey: ["doc-type-usage"] });
    void qc.invalidateQueries({ queryKey: ["doc-rules"] });
  };

  const addType = useMutation({
    mutationFn: () => listsApi.addDocType({ name: newName, is_test: newIsTest, sort_order: Number(newOrder) || 100 }),
    onSuccess: () => {
      setNewName("");
      setNewIsTest(false);
      setNewOrder("100");
      setAddErr(null);
      setListToast("Documentation type added");
      invalidate();
    },
    onError: (e) => setAddErr(plainMessage(e)),
  });

  const saveType = useMutation({
    mutationFn: (v: { id: string; name?: string; is_test?: boolean; sort_order: number }) =>
      listsApi.updateDocType(v.id, v),
    onSuccess: (_d, vars) => {
      setDrafts((p) => {
        const c = { ...p };
        delete c[vars.id];
        return c;
      });
      setListErr(null);
      setListToast("Saved");
      invalidate();
    },
    onError: (e) => setListErr(plainMessage(e)),
  });

  const toggleType = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => listsApi.toggleDocType(v.id, v.active),
    onSuccess: (_d, vars) => {
      setListErr(null);
      setListToast(vars.active ? "Turned on" : "Turned off");
      invalidate();
    },
    onError: (e) => setListErr(plainMessage(e)),
  });

  const fixSpelling = useMutation({
    mutationFn: () => listsApi.fixDocTypeName(fixing!.doc.id, fixing!.newName, fixing!.reason),
    onSuccess: () => {
      setFixing(null);
      setListErr(null);
      setListToast("Name fixed");
      invalidate();
    },
    onError: (e) => setListErr(plainMessage(e)),
  });

  const deleteType = useMutation({
    mutationFn: (id: string) => listsApi.deleteDocType(id),
    onSuccess: () => {
      setListErr(null);
      setListToast("Deleted");
      invalidate();
    },
    onError: (e) => setListErr(plainMessage(e)),
  });

  const setRuleMut = useMutation({
    mutationFn: (v: { docTypeId: string; clientId?: string | null; buildingId?: string | null; rule: DocRuleValue | ""; message: string }) =>
      listsApi.setDocRule(v),
    onSuccess: (_d, vars) => {
      setPendingRuleChange(null);
      setRuleErr(null);
      setRuleToast(vars.message);
      invalidate();
    },
    onError: (e) => setRuleErr(plainMessage(e)),
  });

  const handleRuleChange = async (params: {
    docType: DocTypeRow;
    clientId?: string;
    buildingId?: string;
    targetName: string;
    oldRule: DocRuleValue;
    newRule: DocRuleValue | "";
  }) => {
    setRuleErr(null);
    setRuleToast(null);
    if (params.newRule === "") {
      setRuleMut.mutate({
        docTypeId: params.docType.id,
        buildingId: params.buildingId,
        rule: "",
        message: `Saved: ${params.docType.name} is back to the account rule at ${params.targetName}`,
      });
      return;
    }

    const label = DOC_RULE_BY_VALUE[params.newRule].label;
    if (isStricterRule(params.oldRule, params.newRule)) {
      try {
        const eff = await listsApi.docRuleEffect({
          docTypeId: params.docType.id,
          clientId: params.clientId ?? null,
          buildingId: params.buildingId ?? null,
          rule: params.newRule,
        });
        if (eff.missing_people > 0 || eff.booked_evals > 0) {
          setPendingRuleChange({
            docTypeId: params.docType.id,
            docName: params.docType.name,
            clientId: params.clientId,
            buildingId: params.buildingId,
            targetName: params.targetName,
            newRule: params.newRule,
            missingPeople: eff.missing_people,
            bookedEvals: eff.booked_evals,
          });
          return;
        }
      } catch (e) {
        setRuleErr(plainMessage(e));
        return;
      }
    }

    setRuleMut.mutate({
      docTypeId: params.docType.id,
      clientId: params.clientId ?? null,
      buildingId: params.buildingId ?? null,
      rule: params.newRule,
      message: `Saved: ${params.docType.name} is ${label} at ${params.targetName}`,
    });
  };

  const visibleTypes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...docTypes]
      .filter((d) => (showOff || d.active) && (!q || d.name.toLowerCase().includes(q)))
      .sort((a, b) => a.sort_order - b.sort_order || naturalCompare(a.name, b.name));
  }, [docTypes, showOff, search]);

  const activeAccounts = useMemo(() => {
    const q = acctSearch.trim().toLowerCase();
    return accounts
      .filter((a) => a.active && (!acctFilter || a.id === acctFilter) && (!q || a.name.toLowerCase().includes(q)))
      .sort((a, b) => naturalCompare(a.name, b.name));
  }, [accounts, acctFilter, acctSearch]);

  const selectedDoc = docTypes.find((d) => d.id === selectedDocId);

  const activeLocationsSorted = useMemo(
    () =>
      locations
        .filter((l) => l.active)
        .map((l) => ({
          ...l,
          groupName: groupById.get(l.campus_id)?.name ?? "",
          accountId: groupById.get(l.campus_id)?.client_id ?? null,
        }))
        .sort((a, b) => naturalCompare(a.groupName, b.groupName) || naturalCompare(a.code, b.code)),
    [locations, groupById],
  );

  const checkLoc = activeLocationsSorted.find((l) => l.id === checkLocId);

  return (
    <div className="space-y-6">
      {/* PART 1: DOCUMENTATION TYPES */}
      <section className="space-y-4">
        <p className="max-w-3xl text-sm text-slate-700">
          What a training or certification record is. <strong>Test</strong> means it has a pass or fail result. Which
          accounts use a type, and when it is required, is set in Document rules below. Once a type has records, its
          name and Test setting are locked: use <strong>Fix spelling</strong> for a typo, or turn it off and add a new
          type.
        </p>

        <form
          className="card flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setAddErr(null);
            if (!newName.trim()) {
              setAddErr("Enter a documentation type name.");
              return;
            }
            addType.mutate();
          }}
          noValidate
        >
          <div className="min-w-56 flex-1 max-w-sm">
            <label className="label" htmlFor="dt-add-name">Name *</label>
            <input id="dt-add-name" className="field" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Site Safety Sign-In" />
          </div>
          <div className="w-28">
            <label className="label" htmlFor="dt-add-order">Order</label>
            <input id="dt-add-order" type="number" className="field" value={newOrder} onChange={(e) => setNewOrder(e.target.value)} />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" className="h-4 w-4" checked={newIsTest} onChange={(e) => setNewIsTest(e.target.checked)} />
            Test (pass/fail)
          </label>
          <button type="submit" className="btn btn-primary" disabled={addType.isPending}>
            {addType.isPending ? "Adding…" : "Add type"}
          </button>
          {addErr && <p role="alert" className="w-full text-sm font-semibold text-red-800">{addErr}</p>}
        </form>

        {/* Fix spelling dialog (SET-25) */}
        {fixing && (
          <form
            className="card space-y-3 border-amber-400 bg-amber-50/70"
            onSubmit={(e) => {
              e.preventDefault();
              fixSpelling.mutate();
            }}
          >
            <h3 className="text-sm font-bold text-slate-900">Fix spelling: {fixing.doc.name}</h3>
            <p className="text-xs text-slate-700">
              This type has records, so every record shows the new name. Use this for typos only. For a real change,
              turn this type off and add a new one.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label text-xs" htmlFor="fix-name">New name *</label>
                <input id="fix-name" required maxLength={80} className="field" value={fixing.newName} onChange={(e) => setFixing({ ...fixing, newName: e.target.value })} />
              </div>
              <div>
                <label className="label text-xs" htmlFor="fix-reason">Reason * (3–200 chars)</label>
                <input id="fix-reason" required minLength={3} maxLength={200} className="field" value={fixing.reason} onChange={(e) => setFixing({ ...fixing, reason: e.target.value })} />
              </div>
            </div>
            <div className="flex gap-2">
              <button type="submit" className="btn btn-primary" disabled={fixSpelling.isPending}>
                {fixSpelling.isPending ? "Saving…" : "Fix name"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setFixing(null)}>Cancel</button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <input type="search" aria-label="Search documentation types" className="field w-64" placeholder="Search types…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" className="h-4 w-4" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
              Show turned off
            </label>
          </div>
          <div className="flex items-center gap-3">
            {listToast && <span role="status" className="badge badge-ok">{listToast}</span>}
            <span className="text-sm font-medium text-slate-700">
              {visibleTypes.length} shown · {activeDocTypes.length} active
            </span>
          </div>
        </div>

        {listErr && <p role="alert" className="text-sm font-semibold text-red-800">{listErr}</p>}

        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Documentation types</caption>
            <thead className="bg-slate-100 text-xs text-slate-700">
              <tr>
                <th className="p-2.5">Name</th>
                <th className="p-2.5 w-28">Test</th>
                <th className="p-2.5 w-24">Order</th>
                <th className="p-2.5">Used by</th>
                <th className="p-2.5 w-20">Records</th>
                <th className="p-2.5 w-32">Action</th>
                <th className="p-2.5 w-20">Active</th>
                <th className="p-2.5 w-24">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleTypes.map((d) => {
                const u = usageById.get(d.id);
                const recCount = u?.record_count ?? 0;
                const locked = recCount > 0;
                const draft = drafts[d.id] ?? { name: d.name, is_test: d.is_test, sort_order: String(d.sort_order) };
                const dirty =
                  draft.name !== d.name || draft.is_test !== d.is_test || draft.sort_order !== String(d.sort_order);

                return (
                  <tr key={d.id} className={d.active ? "" : "bg-slate-50 text-slate-500 opacity-75"}>
                    <td className="p-2">
                      <input
                        aria-label={`Name for ${d.name}`}
                        className="field min-h-9 h-9 text-sm disabled:bg-slate-100"
                        disabled={locked}
                        title={locked ? "Locked: this type has records" : undefined}
                        value={draft.name}
                        onChange={(e) => setDrafts((p) => ({ ...p, [d.id]: { ...draft, name: e.target.value } }))}
                      />
                    </td>
                    <td className="p-2">
                      <select
                        aria-label={`Test setting for ${d.name}`}
                        className="field min-h-9 h-9 text-xs disabled:bg-slate-100"
                        disabled={locked}
                        title={locked ? "Locked: this type has records" : undefined}
                        value={draft.is_test ? "yes" : "no"}
                        onChange={(e) => setDrafts((p) => ({ ...p, [d.id]: { ...draft, is_test: e.target.value === "yes" } }))}
                      >
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        aria-label={`Order for ${d.name}`}
                        className="field min-h-9 h-9 w-20 text-sm"
                        value={draft.sort_order}
                        onChange={(e) => setDrafts((p) => ({ ...p, [d.id]: { ...draft, sort_order: e.target.value } }))}
                      />
                    </td>
                    <td className="p-2 text-xs text-slate-600">
                      {u && u.account_names.length > 0 ? u.account_names.join(", ") : "No accounts"}
                    </td>
                    <td className="p-2 font-mono text-xs">{recCount}</td>
                    <td className="p-2 text-xs whitespace-nowrap">
                      {recCount > 0 ? (
                        <button
                          type="button"
                          className="font-semibold text-navy-800 underline"
                          onClick={() => setFixing({ doc: d, newName: d.name, reason: "" })}
                        >
                          Fix spelling
                        </button>
                      ) : d.code ? (
                        <span className="badge badge-off">Built-in</span>
                      ) : (
                        <button
                          type="button"
                          className="font-semibold text-red-800 underline"
                          disabled={deleteType.isPending}
                          onClick={() => {
                            if (window.confirm(`Delete "${d.name}"? It has no records. This is kept in the activity log.`)) {
                              deleteType.mutate(d.id);
                            }
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                    <td className="p-2">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        aria-label={`${d.name} active`}
                        checked={d.active}
                        disabled={toggleType.isPending}
                        onChange={() => toggleType.mutate({ id: d.id, active: !d.active })}
                      />
                    </td>
                    <td className="p-2">
                      <button
                        type="button"
                        className={`btn min-h-9 h-9 px-3 text-xs ${dirty ? "btn-primary" : "btn-secondary opacity-50"}`}
                        disabled={!dirty || saveType.isPending}
                        onClick={() =>
                          saveType.mutate({
                            id: d.id,
                            ...(locked ? {} : { name: draft.name, is_test: draft.is_test }),
                            sort_order: Number(draft.sort_order) || 100,
                          })
                        }
                      >
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* PART 2: DOCUMENT RULES (SET-30..SET-40) */}
      <section className="card space-y-4" aria-label="Document rules">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Document rules</h2>
          <p className="mt-1 text-xs text-slate-700">
            Pick a type. Set the rule once per account. Open a group to override a single location only when it is
            different. <strong>Required at hire:</strong> employee shows Incomplete until on file (does not block an
            eval). <strong>Before scheduling:</strong> needed before an eval can be booked. <strong>Same visit:</strong>{" "}
            needed on or before the eval date. <strong>Optional:</strong> kept, nothing is blocked.{" "}
            <strong>Not used:</strong> hidden for that account.
          </p>
        </div>

        {/* Type picker buttons (SET-32) */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select documentation type for rules">
          {activeDocTypes.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={selectedDocId === d.id}
              className={`btn min-h-9 h-9 px-3 text-xs ${selectedDocId === d.id ? "btn-primary" : "btn-secondary"}`}
              onClick={() => {
                setSelectedDocId(d.id);
                setPendingRuleChange(null);
              }}
            >
              {d.name}
            </button>
          ))}
        </div>

        {/* Account filter + search (A6) */}
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Filter account" className="field w-56" value={acctFilter} onChange={(e) => setAcctFilter(e.target.value)}>
            <option value="">All accounts</option>
            {accounts.filter((a) => a.active).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <input type="search" aria-label="Search accounts" className="field w-64" placeholder="Search accounts…" value={acctSearch} onChange={(e) => setAcctSearch(e.target.value)} />
          {ruleToast && <span role="status" className="badge badge-ok">{ruleToast}</span>}
        </div>

        {ruleErr && <p role="alert" className="text-sm font-semibold text-red-800">{ruleErr}</p>}

        {/* RuleEffectConfirm (A6) */}
        {pendingRuleChange && (
          <div role="alert" className="space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
            <p className="font-bold">
              Confirm stricter rule: {pendingRuleChange.docName} →{" "}
              {DOC_RULE_BY_VALUE[pendingRuleChange.newRule].label} at {pendingRuleChange.targetName}
            </p>
            <p className="text-xs">
              <strong>{pendingRuleChange.missingPeople}</strong> active{" "}
              {pendingRuleChange.missingPeople === 1 ? "person does" : "people do"} not have this on file.{" "}
              <strong>{pendingRuleChange.bookedEvals}</strong> of them{" "}
              {pendingRuleChange.bookedEvals === 1 ? "has" : "have"} an eval booked.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-primary min-h-9 h-9 px-3 text-xs"
                disabled={setRuleMut.isPending}
                onClick={() =>
                  setRuleMut.mutate({
                    docTypeId: pendingRuleChange.docTypeId,
                    clientId: pendingRuleChange.clientId ?? null,
                    buildingId: pendingRuleChange.buildingId ?? null,
                    rule: pendingRuleChange.newRule,
                    message: `Saved: ${pendingRuleChange.docName} is ${DOC_RULE_BY_VALUE[pendingRuleChange.newRule].label} at ${pendingRuleChange.targetName}`,
                  })
                }
              >
                Save stricter rule
              </button>
              <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={() => setPendingRuleChange(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {accounts.filter((a) => a.active).length === 0 ? (
          <p className="text-sm text-slate-600">No accounts yet. Add them in Accounts and locations.</p>
        ) : (
          selectedDoc && (
            <div className="space-y-3">
              {activeAccounts.map((acct) => {
                const acctRuleInfo = docRule(selectedDoc.id, null, acct.id, rules);
                const acctMeta = DOC_RULE_BY_VALUE[acctRuleInfo.accountRule];
                const acctGroups = groups
                  .filter((g) => g.active && g.client_id === acct.id)
                  .sort((a, b) => naturalCompare(a.name, b.name));

                return (
                  <div key={acct.id} className="rounded-lg border border-slate-200 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{acct.name}</span>
                        <span className={`badge ${acctMeta.badgeClass}`}>{acctMeta.label}</span>
                        {!acctRuleInfo.hasAccountRule && (
                          <span className="badge badge-warn">Not set yet (using Optional)</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-medium text-slate-600" htmlFor={`arule-${acct.id}`}>
                          Account rule
                        </label>
                        <select
                          id={`arule-${acct.id}`}
                          className="field min-h-9 h-9 w-44 text-xs"
                          value={acctRuleInfo.accountRule}
                          onChange={(e) =>
                            void handleRuleChange({
                              docType: selectedDoc,
                              clientId: acct.id,
                              targetName: acct.name,
                              oldRule: acctRuleInfo.accountRule,
                              newRule: e.target.value as DocRuleValue,
                            })
                          }
                        >
                          {DOC_RULE_LIST.map((r) => (
                            <option key={r.value} value={r.value}>{r.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {acctGroups.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-slate-500">No groups set up for this account yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {acctGroups.map((grp) => {
                          const grpLocs = locations
                            .filter((l) => l.active && l.campus_id === grp.id)
                            .sort((a, b) => naturalCompare(a.code, b.code));
                          const overrideCount = grpLocs.filter(
                            (l) => docRule(selectedDoc.id, l.id, acct.id, rules).isOverride,
                          ).length;
                          const isOpen = openGroups.has(grp.id);
                          const brName = grp.branch_id ? branchById.get(grp.branch_id)?.name : null;

                          return (
                            <div key={grp.id}>
                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50"
                                aria-expanded={isOpen}
                                onClick={() =>
                                  setOpenGroups((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(grp.id)) next.delete(grp.id);
                                    else next.add(grp.id);
                                    return next;
                                  })
                                }
                              >
                                <span>
                                  <span className="mr-1.5">{isOpen ? "▾" : "▸"}</span>
                                  <strong className="text-slate-900">{grp.name}</strong>
                                  <span className="ml-2 text-slate-600">
                                    {brName ? `Branch ${brName} · ` : ""}
                                    {grpLocs.length} location{grpLocs.length === 1 ? "" : "s"}
                                  </span>
                                </span>
                                {overrideCount > 0 ? (
                                  <span className="badge badge-warn">
                                    {overrideCount} override{overrideCount === 1 ? "" : "s"}
                                  </span>
                                ) : (
                                  <span className="badge badge-off">Same as account</span>
                                )}
                              </button>

                              {isOpen && grpLocs.length > 0 && (
                                <div className="border-t border-slate-100 bg-slate-50/40 px-4 py-2">
                                  <table className="w-full text-left text-xs">
                                    <thead className="text-slate-500">
                                      <tr>
                                        <th className="py-1">Location</th>
                                        <th className="py-1">Rule</th>
                                        <th className="py-1">In effect</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {grpLocs.map((loc) => {
                                        const lr = docRule(selectedDoc.id, loc.id, acct.id, rules);
                                        const lm = DOC_RULE_BY_VALUE[lr.rule];
                                        return (
                                          <tr key={loc.id}>
                                            <td className="py-1.5 font-semibold text-slate-900">{loc.code}</td>
                                            <td className="py-1.5">
                                              <select
                                                aria-label={`Rule for ${selectedDoc.name} at ${loc.code}`}
                                                className="field min-h-8 h-8 w-52 text-xs"
                                                value={lr.isOverride ? lr.rule : ""}
                                                onChange={(e) =>
                                                  void handleRuleChange({
                                                    docType: selectedDoc,
                                                    buildingId: loc.id,
                                                    targetName: loc.code,
                                                    oldRule: lr.rule,
                                                    newRule: e.target.value as DocRuleValue | "",
                                                  })
                                                }
                                              >
                                                <option value="">Same as account ({acctMeta.label})</option>
                                                {DOC_RULE_LIST.map((r) => (
                                                  <option key={r.value} value={r.value}>{r.label}</option>
                                                ))}
                                              </select>
                                            </td>
                                            <td className="py-1.5">
                                              <span className={`badge ${lm.badgeClass}`}>{lm.label}</span>
                                              {lr.isOverride && <span className="ml-1.5 badge badge-warn">Override</span>}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>

      {/* PART 3: CHECK IT CARD (SET-39) */}
      <section className="card space-y-3" aria-label="Check location document rules">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-bold text-slate-900">Check it: what a new hire needs at</h3>
          <select
            aria-label="Choose location to check"
            className="field min-h-9 h-9 w-64 text-sm"
            value={checkLocId}
            onChange={(e) => setCheckLocId(e.target.value)}
          >
            <option value="">Pick a location…</option>
            {activeLocationsSorted.map((l) => (
              <option key={l.id} value={l.id}>
                {l.groupName} · {l.code}
              </option>
            ))}
          </select>
        </div>
        {checkLoc && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {activeDocTypes.map((d) => {
              const info = docRule(d.id, checkLoc.id, checkLoc.accountId, rules);
              const meta = DOC_RULE_BY_VALUE[info.rule];
              return (
                <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-900">{d.name}</span>
                  <div className="flex items-center gap-1">
                    <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                    {info.isOverride && <span className="badge badge-warn">Override</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
