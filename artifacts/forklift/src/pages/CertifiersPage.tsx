import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { listsApi, type EvaluatorRow } from "@/data/lists";
import { setupApi } from "@/data/setup";
import { naturalCompare } from "@/equipment/equipmentLogic";

/** Certifiers setup page (Spec 14 A2: SET-10..SET-14, A6). Admin only. */
export function CertifiersPage() {
  const qc = useQueryClient();

  const evalsQ = useQuery({ queryKey: ["l-evals"], queryFn: listsApi.evaluators });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const loginsQ = useQuery({ queryKey: ["certifier-logins"], queryFn: listsApi.certifierLoginOptions });
  const reachQ = useQuery({ queryKey: ["certifier-reach"], queryFn: listsApi.certifierReach });

  const [newName, setNewName] = useState("");
  const [newCampus, setNewCampus] = useState("");
  const [newUser, setNewUser] = useState("");
  const [addErr, setAddErr] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [colName, setColName] = useState("");
  const [colGroup, setColGroup] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { full_name: string; campus_id: string; user_id: string }>>({});
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const evals = evalsQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const logins = loginsQ.data ?? [];
  const reachMap = reachQ.data ?? {};

  const activeGroups = useMemo(() => groups.filter((g) => g.active).sort((a, b) => naturalCompare(a.name, b.name)), [groups]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const takenUserMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of evals) {
      if (e.user_id) m.set(e.user_id, e.id);
    }
    return m;
  }, [evals]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-evals"] });
    void qc.invalidateQueries({ queryKey: ["certifier-reach"] });
    void qc.invalidateQueries({ queryKey: ["evaluators"] });
  };

  const addMut = useMutation({
    mutationFn: () => listsApi.addEvaluator(newName, newCampus || null, newUser || null),
    onSuccess: () => {
      setNewName("");
      setNewCampus("");
      setNewUser("");
      setAddErr(null);
      setToast("Certifier added");
      invalidate();
    },
    onError: (e) => setAddErr(plainMessage(e)),
  });

  const saveMut = useMutation({
    mutationFn: (v: { id: string; full_name: string; campus_id: string; user_id: string }) =>
      listsApi.updateEvaluator(v.id, {
        full_name: v.full_name,
        campus_id: v.campus_id || null,
        user_id: v.user_id || null,
      }),
    onSuccess: (_d, vars) => {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[vars.id];
        return next;
      });
      setRowErr(null);
      setToast("Saved");
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const toggleMut = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => listsApi.toggleEvaluator(v.id, v.active),
    onSuccess: (_d, vars) => {
      setRowErr(null);
      setToast(vars.active ? "Turned on" : "Turned off");
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const activeCount = evals.filter((e) => e.active).length;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cn = colName.trim().toLowerCase();
    const cg = colGroup.trim().toLowerCase();
    return [...evals]
      .filter((e) => {
        if (!showOff && !e.active) return false;
        const gName = e.campus_id ? (groupById.get(e.campus_id)?.name ?? "") : "All groups";
        if (q && !`${e.full_name} ${gName}`.toLowerCase().includes(q)) return false;
        if (cn && !e.full_name.toLowerCase().includes(cn)) return false;
        if (cg && !gName.toLowerCase().includes(cg)) return false;
        return true;
      })
      .sort((a, b) => naturalCompare(a.full_name, b.full_name));
  }, [evals, showOff, search, colName, colGroup, groupById]);

  const getDraft = (e: EvaluatorRow) =>
    drafts[e.id] ?? { full_name: e.full_name, campus_id: e.campus_id ?? "", user_id: e.user_id ?? "" };

  const isDirty = (e: EvaluatorRow) => {
    const d = drafts[e.id];
    if (!d) return false;
    return d.full_name !== e.full_name || d.campus_id !== (e.campus_id ?? "") || d.user_id !== (e.user_id ?? "");
  };

  const setDraftField = (e: EvaluatorRow, patch: Partial<{ full_name: string; campus_id: string; user_id: string }>) => {
    setRowErr(null);
    const next = { ...getDraft(e), ...patch };
    const unchanged =
      next.full_name === e.full_name && next.campus_id === (e.campus_id ?? "") && next.user_id === (e.user_id ?? "");
    setDrafts((prev) => {
      const copy = { ...prev };
      if (unchanged) delete copy[e.id];
      else copy[e.id] = next;
      return copy;
    });
  };

  const handleToggle = (e: EvaluatorRow) => {
    if (e.active) {
      const openEvals = reachMap[e.id]?.open_evals ?? 0;
      if (openEvals > 0) {
        const ok = window.confirm(
          `${openEvals} open eval${openEvals === 1 ? " is" : "s are"} assigned to ${e.full_name}. Reassign them first, or turn off anyway?`,
        );
        if (!ok) return;
      }
    }
    toggleMut.mutate({ id: e.id, active: !e.active });
  };

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        People who run hands-on evals. Their name prints as the instructor on the badge. Leave group blank if they cover
        all groups. Link each certifier to their app login so they see their eval appointments and receive requests in
        their inbox.
      </p>

      {/* Add card */}
      <form
        className="card space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setAddErr(null);
          if (!newName.trim()) {
            setAddErr("Enter the certifier's full name.");
            return;
          }
          addMut.mutate();
        }}
        noValidate
      >
        <h3 className="text-base font-bold text-slate-900">Add certifier</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="cert-add-name">Full name *</label>
            <input id="cert-add-name" className="field" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Prints on badge" />
          </div>
          <div>
            <label className="label" htmlFor="cert-add-grp">Home group</label>
            <select id="cert-add-grp" className="field" value={newCampus} onChange={(e) => setNewCampus(e.target.value)}>
              <option value="">All groups</option>
              {activeGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="cert-add-user">App login (gets eval requests)</label>
            <select id="cert-add-user" className="field" value={newUser} onChange={(e) => setNewUser(e.target.value)}>
              <option value="">No login linked</option>
              {logins.map((u) => {
                const taken = takenUserMap.has(u.id);
                return (
                  <option key={u.id} value={u.id} disabled={taken}>
                    {u.full_name} ({u.email}){taken ? " — linked" : ""}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary w-full" disabled={addMut.isPending}>
              {addMut.isPending ? "Adding…" : "Add certifier"}
            </button>
          </div>
        </div>
        {addErr && <p role="alert" className="text-sm font-semibold text-red-800">{addErr}</p>}
      </form>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-64">
            <label className="sr-only" htmlFor="cert-search">Search certifiers</label>
            <input id="cert-search" type="search" className="field" placeholder="Search certifiers…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" className="h-4 w-4" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
            Show turned off
          </label>
        </div>
        <div className="flex items-center gap-3">
          {toast && <span role="status" className="badge badge-ok">{toast}</span>}
          <span className="text-sm font-medium text-slate-700">
            {visible.length} shown · {activeCount} active
          </span>
        </div>
      </div>

      {(evalsQ.error || rowErr) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {rowErr ?? plainMessage(evalsQ.error)}
        </p>
      )}

      {/* Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Certifiers</caption>
          <thead className="bg-slate-100 text-xs text-slate-700">
            <tr>
              <th className="p-2.5">Full name</th>
              <th className="p-2.5">Home group</th>
              <th className="p-2.5">App login (gets eval requests)</th>
              <th className="p-2.5 w-20">Active</th>
              <th className="p-2.5 w-24">Save</th>
            </tr>
            <tr className="border-t border-slate-200 bg-slate-50">
              <th className="p-1.5"><input aria-label="Filter name" className="field min-h-8 h-8 text-xs" placeholder="Filter…" value={colName} onChange={(e) => setColName(e.target.value)} /></th>
              <th className="p-1.5"><input aria-label="Filter group" className="field min-h-8 h-8 text-xs" placeholder="Filter…" value={colGroup} onChange={(e) => setColGroup(e.target.value)} /></th>
              <th className="p-1.5" />
              <th className="p-1.5" />
              <th className="p-1.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-4 text-center text-slate-600">No certifiers match.</td>
              </tr>
            ) : (
              visible.map((e) => {
                const d = getDraft(e);
                const dirty = isDirty(e);
                const reach = reachMap[e.id];
                return (
                  <tr key={e.id} className={e.active ? "" : "bg-slate-50 text-slate-500 opacity-75"}>
                    <td className="p-2 align-top">
                      <input
                        aria-label={`Full name for ${e.full_name}`}
                        className="field min-h-9 h-9 text-sm"
                        value={d.full_name}
                        onChange={(ev) => setDraftField(e, { full_name: ev.target.value })}
                      />
                      <div className="mt-1 text-xs text-slate-600">
                        Can be booked at:{" "}
                        {!e.user_id ? (
                          <span>Any location (no login linked)</span>
                        ) : reach?.is_admin ? (
                          <span>All locations (Admin login)</span>
                        ) : reach && reach.groups.length > 0 ? (
                          <span>
                            {reach.groups.join(", ")} ({reach.location_count} location{reach.location_count === 1 ? "" : "s"})
                          </span>
                        ) : (
                          <span className="text-amber-900">No locations assigned to login</span>
                        )}{" "}
                        ·{" "}
                        <Link to="/setup/users" className="font-semibold text-navy-800 underline">
                          Users and access
                        </Link>
                      </div>
                    </td>
                    <td className="p-2 align-top">
                      <select
                        aria-label={`Home group for ${e.full_name}`}
                        className="field min-h-9 h-9 text-sm"
                        value={d.campus_id}
                        onChange={(ev) => setDraftField(e, { campus_id: ev.target.value })}
                      >
                        <option value="">All groups</option>
                        {activeGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                    </td>
                    <td className="p-2 align-top">
                      <select
                        aria-label={`App login for ${e.full_name}`}
                        className="field min-h-9 h-9 text-sm"
                        value={d.user_id}
                        onChange={(ev) => setDraftField(e, { user_id: ev.target.value })}
                      >
                        <option value="">No login linked</option>
                        {logins.map((u) => {
                          const owner = takenUserMap.get(u.id);
                          const takenByOther = Boolean(owner && owner !== e.id);
                          return (
                            <option key={u.id} value={u.id} disabled={takenByOther}>
                              {u.full_name} ({u.email}){takenByOther ? " — linked" : ""}
                            </option>
                          );
                        })}
                      </select>
                    </td>
                    <td className="p-2 align-top pt-3">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        aria-label={`${e.full_name} active`}
                        checked={e.active}
                        disabled={toggleMut.isPending}
                        onChange={() => handleToggle(e)}
                      />
                    </td>
                    <td className="p-2 align-top">
                      <button
                        type="button"
                        className={`btn min-h-9 h-9 px-3 text-xs ${dirty ? "btn-primary" : "btn-secondary opacity-50"}`}
                        disabled={!dirty || saveMut.isPending}
                        onClick={() => saveMut.mutate({ id: e.id, ...d })}
                      >
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
