import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IconAlertTriangle,
  IconLink,
  IconLinkOff,
  IconPlus,
  IconSearch,
  IconUserCheck,
  IconX,
} from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import { listsApi, type EvaluatorRow } from "@/data/lists";
import { setupApi } from "@/data/setup";
import { naturalCompare } from "@/equipment/equipmentLogic";

type LinkFilter = "all" | "linked" | "unlinked";

/** Streamlined Evaluators setup page (Spec 14 A2: SET-10..SET-14, A6). Admin only. */
export function CertifiersPage() {
  const qc = useQueryClient();

  const evalsQ = useQuery({ queryKey: ["l-evals"], queryFn: listsApi.evaluators });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const loginsQ = useQuery({ queryKey: ["certifier-logins"], queryFn: listsApi.certifierLoginOptions });
  const reachQ = useQuery({ queryKey: ["certifier-reach"], queryFn: listsApi.certifierReach });

  // Add form state (collapsible)
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCampus, setNewCampus] = useState("");
  const [newUser, setNewUser] = useState("");
  const [addErr, setAddErr] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [linkFilter, setLinkFilter] = useState<LinkFilter>("all");
  const [groupFilter, setGroupFilter] = useState("");
  const [showOff, setShowOff] = useState(false);

  // Inline edit & turn-off confirm state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ full_name: string; campus_id: string; user_id: string }>({
    full_name: "",
    campus_id: "",
    user_id: "",
  });
  const [confirmTurnOffId, setConfirmTurnOffId] = useState<string | null>(null);

  const [rowErr, setRowErr] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const evals = evalsQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const logins = loginsQ.data ?? [];
  const reachMap = reachQ.data ?? {};

  const activeGroups = useMemo(
    () => groups.filter((g) => g.active).sort((a, b) => naturalCompare(a.name, b.name)),
    [groups],
  );
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const loginById = useMemo(() => new Map(logins.map((u) => [u.id, u])), [logins]);

  const takenUserMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of evals) {
      if (e.user_id) m.set(e.user_id, e.id);
    }
    return m;
  }, [evals]);

  // Top KPI summary
  const kpis = useMemo(() => {
    const active = evals.filter((e) => e.active);
    const linked = active.filter((e) => Boolean(e.user_id)).length;
    const unlinked = active.length - linked;
    const openEvals = active.reduce((sum, e) => sum + (reachMap[e.id]?.open_evals ?? 0), 0);
    return { active: active.length, linked, unlinked, openEvals };
  }, [evals, reachMap]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-evals"] });
    void qc.invalidateQueries({ queryKey: ["certifier-reach"] });
    void qc.invalidateQueries({ queryKey: ["evaluators"] });
  };

  const addMut = useMutation({
    mutationFn: () => listsApi.addEvaluator(newName, newCampus || null, newUser || null),
    onSuccess: () => {
      const addedName = newName.trim();
      setNewName("");
      setNewCampus("");
      setNewUser("");
      setAddErr(null);
      setAdding(false);
      setBanner(`${addedName} added.`);
      invalidate();
    },
    onError: (e) => setAddErr(plainMessage(e)),
  });

  const saveMut = useMutation({
    mutationFn: (v: { id: string; full_name: string; campus_id: string; user_id: string }) => {
      if (!v.full_name.trim()) throw new Error("Enter the evaluator's full name.");
      return listsApi.updateEvaluator(v.id, {
        full_name: v.full_name,
        campus_id: v.campus_id || null,
        user_id: v.user_id || null,
      });
    },
    onSuccess: (_d, vars) => {
      setEditingId(null);
      setRowErr(null);
      setBanner(`${vars.full_name.trim()} saved.`);
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const toggleMut = useMutation({
    mutationFn: (v: { id: string; name: string; active: boolean }) => listsApi.toggleEvaluator(v.id, v.active),
    onSuccess: (_d, vars) => {
      setConfirmTurnOffId(null);
      setRowErr(null);
      setBanner(vars.active ? `${vars.name} turned back on.` : `${vars.name} turned off.`);
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...evals]
      .filter((e) => {
        if (!showOff && !e.active) return false;
        if (linkFilter === "linked" && !e.user_id) return false;
        if (linkFilter === "unlinked" && e.user_id) return false;
        if (groupFilter === "__all_groups__" && e.campus_id) return false;
        if (groupFilter && groupFilter !== "__all_groups__" && e.campus_id !== groupFilter) return false;
        if (q) {
          const gName = e.campus_id ? (groupById.get(e.campus_id)?.name ?? "") : "All groups";
          const login = e.user_id ? loginById.get(e.user_id) : undefined;
          const hay = `${e.full_name} ${gName} ${login?.full_name ?? ""} ${login?.email ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => naturalCompare(a.full_name, b.full_name));
  }, [evals, showOff, linkFilter, groupFilter, search, groupById, loginById]);

  const startEdit = (e: EvaluatorRow) => {
    setConfirmTurnOffId(null);
    setRowErr(null);
    setEditingId(e.id);
    setEditDraft({
      full_name: e.full_name,
      campus_id: e.campus_id ?? "",
      user_id: e.user_id ?? "",
    });
  };

  const handleToggleClick = (e: EvaluatorRow) => {
    setRowErr(null);
    if (e.active) {
      const openEvals = reachMap[e.id]?.open_evals ?? 0;
      if (openEvals > 0) {
        setEditingId(null);
        setConfirmTurnOffId(e.id);
        return;
      }
    }
    toggleMut.mutate({ id: e.id, name: e.full_name, active: !e.active });
  };

  const handleAddSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    setAddErr(null);
    if (!newName.trim()) {
      setAddErr("Enter the evaluator's full name.");
      return;
    }
    addMut.mutate();
  };

  return (
    <div className="space-y-4">
      {/* KPI summary strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Active evaluators</p>
          <p className="mt-0.5 text-xl font-bold text-slate-900">{kpis.active}</p>
        </div>
        <button
          type="button"
          className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
            linkFilter === "linked" ? "border-navy-500 bg-navy-50/50 ring-1 ring-navy-500" : "border-slate-200 bg-white hover:border-slate-300"
          }`}
          onClick={() => setLinkFilter((f) => (f === "linked" ? "all" : "linked"))}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Linked to login</p>
          <p className="mt-0.5 text-xl font-bold text-emerald-800">{kpis.linked}</p>
        </button>
        <button
          type="button"
          className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
            linkFilter === "unlinked"
              ? "border-amber-500 bg-amber-50 ring-1 ring-amber-500"
              : kpis.unlinked > 0
                ? "border-amber-200 bg-amber-50/40 hover:border-amber-300"
                : "border-slate-200 bg-white hover:border-slate-300"
          }`}
          onClick={() => setLinkFilter((f) => (f === "unlinked" ? "all" : "unlinked"))}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">No login linked</p>
          <p className={`mt-0.5 text-xl font-bold ${kpis.unlinked > 0 ? "text-amber-800" : "text-slate-900"}`}>
            {kpis.unlinked}
          </p>
        </button>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Open evals assigned</p>
          <p className="mt-0.5 text-xl font-bold text-slate-900">{kpis.openEvals}</p>
        </div>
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
      {(evalsQ.error || rowErr) && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-800">
          {rowErr ?? plainMessage(evalsQ.error)}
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
              setAdding((v) => !v);
            }}
          >
            <IconPlus size={16} />
            Add evaluator
          </button>

          <div className="relative min-w-52 flex-1 max-w-xs">
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="eval-search"
              aria-label="Search evaluators"
              type="search"
              className="field pl-9 pr-8"
              placeholder="Search name, login, or group…"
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
            aria-label="Filter by home group"
            className="field w-44"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
          >
            <option value="">All home groups</option>
            <option value="__all_groups__">Covers all groups</option>
            {activeGroups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5" role="group" aria-label="Filter by login link">
            {([
              ["all", "All"],
              ["linked", "Linked"],
              ["unlinked", "No login"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={linkFilter === key}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  linkFilter === key ? "bg-white text-navy-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
                onClick={() => setLinkFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
            <input type="checkbox" className="h-3.5 w-3.5" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
            Show off
          </label>
        </div>
      </div>

      {/* Collapsible Add Evaluator card */}
      {adding && (
        <form className="space-y-3 rounded-xl border-2 border-navy-200 bg-white p-4 shadow-sm" onSubmit={handleAddSubmit} noValidate>
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Add evaluator</h3>
              <p className="text-xs text-slate-600">
                Their name prints as the instructor on badges. Link their app login so eval requests reach their inbox.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close add form"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={() => setAdding(false)}
            >
              <IconX size={18} />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label text-xs" htmlFor="eval-add-name">Full name *</label>
              <input
                id="eval-add-name"
                autoFocus
                className="field min-h-9 h-9 text-sm"
                placeholder="Prints on badge"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div>
              <label className="label text-xs" htmlFor="eval-add-grp">Home group</label>
              <select id="eval-add-grp" className="field min-h-9 h-9 text-sm" value={newCampus} onChange={(e) => setNewCampus(e.target.value)}>
                <option value="">All groups</option>
                {activeGroups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label text-xs" htmlFor="eval-add-user">App login (gets eval requests)</label>
              <select id="eval-add-user" className="field min-h-9 h-9 text-sm" value={newUser} onChange={(e) => setNewUser(e.target.value)}>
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
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button type="submit" className="btn btn-primary min-h-9 h-9 px-4 text-xs" disabled={addMut.isPending}>
              {addMut.isPending ? "Adding…" : "Add evaluator"}
            </button>
            <button type="button" className="btn btn-secondary min-h-9 h-9 px-4 text-xs" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
          {addErr && <p role="alert" className="text-sm font-semibold text-red-800">{addErr}</p>}
        </form>
      )}

      {/* Main Evaluators Table */}
      <div className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-600">
          <span>
            Showing <strong className="text-slate-900">{visible.length}</strong> of{" "}
            <strong className="text-slate-900">{evals.length}</strong> evaluator{evals.length === 1 ? "" : "s"} ·{" "}
            People who run hands-on evals (their name prints on badges).
          </span>
          <Link to="/setup/users" className="font-semibold text-navy-800 hover:underline">
            Manage login access →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Evaluators</caption>
            <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-700">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Evaluator</th>
                <th className="px-3 py-2.5 font-semibold">Home group</th>
                <th className="px-3 py-2.5 font-semibold">App login</th>
                <th className="px-3 py-2.5 font-semibold">Can be booked at</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500">
                    No evaluators match your filters.
                  </td>
                </tr>
              ) : (
                visible.map((e) => {
                  const reach = reachMap[e.id];
                  const openEvals = reach?.open_evals ?? 0;
                  const login = e.user_id ? loginById.get(e.user_id) : undefined;
                  const groupName = e.campus_id ? (groupById.get(e.campus_id)?.name ?? "—") : "All groups";

                  // Inline Edit row
                  if (editingId === e.id) {
                    return (
                      <tr key={e.id} className="bg-navy-50/40">
                        <td colSpan={6} className="p-3.5">
                          <form
                            className="space-y-3 rounded-lg border border-navy-200 bg-white p-3.5"
                            onSubmit={(ev) => {
                              ev.preventDefault();
                              saveMut.mutate({ id: e.id, ...editDraft });
                            }}
                          >
                            <div className="grid gap-3 sm:grid-cols-3">
                              <div>
                                <label className="label text-xs" htmlFor={`ed-name-${e.id}`}>Full name *</label>
                                <input
                                  id={`ed-name-${e.id}`}
                                  autoFocus
                                  className="field min-h-9 h-9 text-sm"
                                  value={editDraft.full_name}
                                  onChange={(ev) => setEditDraft((d) => ({ ...d, full_name: ev.target.value }))}
                                />
                              </div>
                              <div>
                                <label className="label text-xs" htmlFor={`ed-grp-${e.id}`}>Home group</label>
                                <select
                                  id={`ed-grp-${e.id}`}
                                  className="field min-h-9 h-9 text-sm"
                                  value={editDraft.campus_id}
                                  onChange={(ev) => setEditDraft((d) => ({ ...d, campus_id: ev.target.value }))}
                                >
                                  <option value="">All groups</option>
                                  {activeGroups.map((g) => (
                                    <option key={g.id} value={g.id}>{g.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="label text-xs" htmlFor={`ed-user-${e.id}`}>App login</label>
                                <select
                                  id={`ed-user-${e.id}`}
                                  className="field min-h-9 h-9 text-sm"
                                  value={editDraft.user_id}
                                  onChange={(ev) => setEditDraft((d) => ({ ...d, user_id: ev.target.value }))}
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
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button type="submit" className="btn btn-primary min-h-9 h-9 px-3.5 text-xs" disabled={saveMut.isPending}>
                                {saveMut.isPending ? "Saving…" : "Save changes"}
                              </button>
                              <button type="button" className="btn btn-secondary min-h-9 h-9 px-3.5 text-xs" onClick={() => setEditingId(null)}>
                                Cancel
                              </button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    );
                  }

                  // Inline turn-off confirmation row when open evals exist
                  if (confirmTurnOffId === e.id) {
                    return (
                      <tr key={e.id} className="bg-amber-50/80">
                        <td colSpan={6} className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
                            <span className="flex items-center gap-2 font-medium">
                              <IconAlertTriangle size={16} className="shrink-0 text-amber-700" />
                              <span>
                                <strong>{openEvals}</strong> open eval{openEvals === 1 ? " is" : "s are"} assigned to{" "}
                                <strong>{e.full_name}</strong>. Reassign them first, or turn off anyway?
                              </span>
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                className="btn btn-danger min-h-8 h-8 px-3 text-xs"
                                disabled={toggleMut.isPending}
                                onClick={() => toggleMut.mutate({ id: e.id, name: e.full_name, active: false })}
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
                      key={e.id}
                      className={`transition-colors hover:bg-slate-50/80 ${e.active ? "" : "bg-slate-50/60 text-slate-500 opacity-75"}`}
                    >
                      <td className="px-3.5 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{e.full_name}</span>
                          {openEvals > 0 && (
                            <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[11px] font-semibold text-navy-800 ring-1 ring-navy-200">
                              {openEvals} open eval{openEvals === 1 ? "" : "s"}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                        {e.campus_id ? (
                          <span className="font-medium">{groupName}</span>
                        ) : (
                          <span className="text-slate-500">All groups</span>
                        )}
                      </td>

                      <td className="px-3 py-3">
                        {login ? (
                          <div className="inline-flex items-center gap-1.5 text-xs">
                            <IconLink size={14} className="shrink-0 text-emerald-700" aria-hidden="true" />
                            <div>
                              <span className="font-semibold text-slate-800">{login.full_name}</span>
                              <span className="ml-1 text-slate-500">({login.email})</span>
                            </div>
                          </div>
                        ) : e.user_id ? (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                            <IconUserCheck size={14} aria-hidden="true" /> Linked login
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
                            <IconLinkOff size={13} aria-hidden="true" />
                            No login linked
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3 text-xs text-slate-600">
                        {!e.user_id ? (
                          <span>Any location</span>
                        ) : reach?.is_admin ? (
                          <span className="font-medium text-slate-800">All locations (Admin)</span>
                        ) : reach && reach.groups.length > 0 ? (
                          <span>
                            <strong className="text-slate-800">{reach.location_count}</strong> loc
                            {" · "}
                            {reach.groups.join(", ")}
                          </span>
                        ) : (
                          <span className="font-medium text-amber-900">
                            No locations assigned{" "}
                            <Link to="/setup/users" className="underline">Fix</Link>
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`badge ${e.active ? "badge-ok" : "badge-off"}`}>
                          {e.active ? "On" : "Off"}
                        </span>
                      </td>

                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            className="font-semibold text-navy-800 hover:underline"
                            onClick={() => startEdit(e)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
                            disabled={toggleMut.isPending}
                            onClick={() => handleToggleClick(e)}
                          >
                            {e.active ? "Turn off" : "Turn on"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
