import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { listsApi, type EquipConfig } from "@/data/lists";
import { setupApi } from "@/data/setup";
import { buildDuplicateCodeSet, formatLocationCode } from "@/employees/employeeHelpers";
import {
  formatComboName,
  naturalCompare,
  sortCombos,
  sortEquipmentTypes,
  sortNamedItems,
  type ComboLookups,
} from "@/equipment/equipmentLogic";

/** Equipment Combos page (Spec 12 A3: EQ-30..EQ-42). Admin gets edit view; non-admins with combos_view get read-only view. */
export function EquipmentCombosPage() {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const qc = useQueryClient();

  const typesQ = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list });
  const brandsQ = useQuery({ queryKey: ["l-brands"], queryFn: listsApi.brands.list });
  const attsQ = useQuery({ queryKey: ["l-atts"], queryFn: listsApi.attachments.list });
  const powersQ = useQuery({ queryKey: ["l-powers"], queryFn: listsApi.powerTrains.list });
  const configsQ = useQuery({ queryKey: ["l-configs"], queryFn: listsApi.configs });
  const bldgEqQ = useQuery({ queryKey: ["l-all-bldg-eq"], queryFn: listsApi.allBuildingEquip });
  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const branchesQ = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const usageQ = useQuery({
    queryKey: ["eq-usage"],
    queryFn: listsApi.equipmentUsage,
    enabled: isAdmin,
  });

  const [cType, setCType] = useState("");
  const [cBrand, setCBrand] = useState("");
  const [cAtt, setCAtt] = useState("");
  const [cPow, setCPow] = useState("");
  const [addErr, setAddErr] = useState<string | null>(null);
  const [inactiveDup, setInactiveDup] = useState<EquipConfig | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);

  // Read-only scope filters (EQ-41)
  const [accountId, setAccountId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [buildingId, setBuildingId] = useState("");

  const types = typesQ.data ?? [];
  const brands = brandsQ.data ?? [];
  const atts = attsQ.data ?? [];
  const powers = powersQ.data ?? [];
  const configs = configsQ.data ?? [];
  const bldgEq = bldgEqQ.data ?? [];
  const accounts = accountsQ.data ?? [];
  const branches = branchesQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locations = locationsQ.data ?? [];

  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const dupCodes = useMemo(() => buildDuplicateCodeSet(locations), [locations]);

  const lookups = useMemo<ComboLookups>(
    () => ({
      typesById: new Map(types.map((t) => [t.id, t])),
      brandsById: new Map(brands.map((b) => [b.id, b])),
      attachmentsById: new Map(atts.map((a) => [a.id, a])),
      powerTrainsById: new Map(powers.map((p) => [p.id, p])),
    }),
    [types, brands, atts, powers],
  );

  // Active visible locations per combo
  const locsByCombo = useMemo(() => {
    const m = new Map<string, { id: string; label: string }[]>();
    for (const be of bldgEq) {
      if (!be.active) continue;
      const loc = locById.get(be.building_id);
      if (!loc || !loc.active) continue;
      const arr = m.get(be.config_id) ?? [];
      arr.push({ id: loc.id, label: formatLocationCode(loc.id, locById, groupById, dupCodes) });
      m.set(be.config_id, arr);
    }
    for (const arr of m.values()) {
      arr.sort((a, b) => naturalCompare(a.label, b.label));
    }
    return m;
  }, [bldgEq, locById, groupById, dupCodes]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-configs"] });
    void qc.invalidateQueries({ queryKey: ["eq-usage"] });
    void qc.invalidateQueries({ queryKey: ["equipment"] });
  };

  const addCfg = useMutation({
    mutationFn: () =>
      listsApi.addConfig({ type_id: cType, brand_id: cBrand, attachment_id: cAtt, power_train_id: cPow }),
    onSuccess: () => {
      setCType("");
      setCBrand("");
      setCAtt("");
      setCPow("");
      setAddErr(null);
      setInactiveDup(null);
      setToast("Combo added. Now assign it under Equipment by location.");
      invalidate();
    },
    onError: (err) => {
      const msg = plainMessage(err);
      setAddErr(/duplicate|unique/i.test(msg) ? "That combo already exists." : msg);
    },
  });

  const togCfg = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => listsApi.toggleConfig(v.id, v.active),
    onSuccess: (_data, vars) => {
      setInactiveDup(null);
      setAddErr(null);
      setToast(vars.active ? "Combo turned on" : "Combo turned off");
      invalidate();
    },
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddErr(null);
    setInactiveDup(null);
    setToast(null);
    if (!cType || !cBrand || !cAtt || !cPow) {
      setAddErr("Pick a type, brand, attachment and power.");
      return;
    }
    const existing = configs.find(
      (c) =>
        c.type_id === cType &&
        c.brand_id === cBrand &&
        c.attachment_id === cAtt &&
        c.power_train_id === cPow,
    );
    if (existing) {
      setAddErr("That combo already exists.");
      if (!existing.active) setInactiveDup(existing);
      return;
    }
    addCfg.mutate();
  };

  const handleToggleCombo = (c: EquipConfig) => {
    setToast(null);
    const nextActive = !c.active;
    if (!nextActive) {
      const certCount = usageQ.data?.combo_certs?.[c.id] ?? 0;
      if (certCount > 0) {
        const ok = window.confirm(
          `${certCount} ${certCount === 1 ? "person holds" : "people hold"} an active certification on ${formatComboName(c, lookups)}. Their certifications stay valid, but no new evals can be recorded on it. Turn off?`,
        );
        if (!ok) return;
      }
    }
    togCfg.mutate({ id: c.id, active: nextActive });
  };

  // Scope locations for read-only view
  const filteredGroups = useMemo(
    () => groups.filter((g) => (!accountId || g.client_id === accountId) && (!branchId || g.branch_id === branchId)),
    [groups, accountId, branchId],
  );
  const filteredLocs = useMemo(() => {
    const allowedGroups = new Set(filteredGroups.map((g) => g.id));
    return locations.filter((l) => {
      if (!l.active) return false;
      if (groupId && l.campus_id !== groupId) return false;
      if ((accountId || branchId) && !allowedGroups.has(l.campus_id)) return false;
      return true;
    });
  }, [locations, filteredGroups, groupId, accountId, branchId]);
  const scopeLocSet = useMemo(() => {
    if (buildingId) return new Set([buildingId]);
    if (groupId || accountId || branchId) return new Set(filteredLocs.map((l) => l.id));
    return null;
  }, [buildingId, groupId, accountId, branchId, filteredLocs]);

  const sortedCombos = useMemo(() => sortCombos(configs, lookups), [configs, lookups]);
  const activeCount = useMemo(() => configs.filter((c) => c.active).length, [configs]);

  const visibleCombos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedCombos.filter((c) => {
      if (!isAdmin && !c.active) return false;
      if (isAdmin && !showOff && !c.active) return false;
      const comboLocs = locsByCombo.get(c.id) ?? [];
      if (!isAdmin && scopeLocSet) {
        if (!comboLocs.some((l) => scopeLocSet.has(l.id))) return false;
      }
      if (q) {
        const nameHay = formatComboName(c, lookups).toLowerCase();
        const locHay = comboLocs.map((l) => l.label).join(" ").toLowerCase();
        if (!nameHay.includes(q) && (!isAdmin ? !locHay.includes(q) : true)) return false;
      }
      return true;
    });
  }, [sortedCombos, isAdmin, showOff, search, lookups, locsByCombo, scopeLocSet]);

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        {isAdmin
          ? "A combo is one real machine setup: type, brand, attachment and power. Turn a combo off to retire it everywhere. Assign combos to locations on the next page."
          : "Every active equipment setup (type, brand, attachment and power) and the locations where it can be used for evals. View only. Ask an admin to add or change a combo."}
      </p>

      {/* Admin AddComboCard (EQ-30..EQ-32) */}
      {isAdmin && (
        <form className="card space-y-3" onSubmit={handleAddSubmit} noValidate>
          <h3 className="text-base font-bold text-slate-900">Add combo</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="label" htmlFor="ac-type">Type *</label>
              <select id="ac-type" className="field" value={cType} onChange={(e) => setCType(e.target.value)}>
                <option value="">Pick a type…</option>
                {sortEquipmentTypes(types.filter((t) => t.active)).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ac-brand">Brand *</label>
              <select id="ac-brand" className="field" value={cBrand} onChange={(e) => setCBrand(e.target.value)}>
                <option value="">Pick a brand…</option>
                {sortNamedItems(brands.filter((b) => b.active)).map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ac-att">Attachment *</label>
              <select id="ac-att" className="field" value={cAtt} onChange={(e) => setCAtt(e.target.value)}>
                <option value="">Pick an attachment…</option>
                {sortNamedItems(atts.filter((a) => a.active)).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ac-pow">Power *</label>
              <select id="ac-pow" className="field" value={cPow} onChange={(e) => setCPow(e.target.value)}>
                <option value="">Pick power…</option>
                {sortNamedItems(powers.filter((p) => p.active)).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn btn-primary w-full" disabled={addCfg.isPending}>
                {addCfg.isPending ? "Adding…" : "Add combo"}
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-600">
            Missing a brand or type?{" "}
            <Link to="/setup/equipment-lists" className="font-semibold text-navy-800 underline">
              Add it under Equipment lists first.
            </Link>
          </p>
          {addErr && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm font-semibold text-red-800">
              <span>{addErr}</span>
              {inactiveDup && (
                <button
                  type="button"
                  className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs"
                  disabled={togCfg.isPending}
                  onClick={() => togCfg.mutate({ id: inactiveDup.id, active: true })}
                >
                  Turn it back on
                </button>
              )}
            </div>
          )}
        </form>
      )}

      {/* Read-only scope pickers (EQ-41) */}
      {!isAdmin && (
        <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="ro-acct">Account</label>
            <select id="ro-acct" className="field" value={accountId} onChange={(e) => { setAccountId(e.target.value); setGroupId(""); setBuildingId(""); }}>
              <option value="">All accounts</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ro-br">Branch</label>
            <select id="ro-br" className="field" value={branchId} onChange={(e) => { setBranchId(e.target.value); setGroupId(""); setBuildingId(""); }}>
              <option value="">All branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ro-grp">Group</label>
            <select id="ro-grp" className="field" value={groupId} onChange={(e) => { setGroupId(e.target.value); setBuildingId(""); }}>
              <option value="">All groups</option>
              {filteredGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ro-loc">Location</label>
            <select id="ro-loc" className="field" value={buildingId} onChange={(e) => setBuildingId(e.target.value)}>
              <option value="">All locations</option>
              {filteredLocs.map((l) => {
                const g = groupById.get(l.campus_id);
                return <option key={l.id} value={l.id}>{g ? `${g.name} · ` : ""}{l.code}</option>;
              })}
            </select>
          </div>
        </div>
      )}

      {/* Search + Show turned off + Count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-72">
            <label className="sr-only" htmlFor="ec-search">Search combos</label>
            <input
              id="ec-search"
              type="search"
              className="field"
              placeholder={isAdmin ? "Search type, brand, attachment, power…" : "Search type, brand, power, or location…"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {isAdmin && (
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" className="h-4 w-4" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
              Show turned off
            </label>
          )}
        </div>
        <div className="flex items-center gap-3">
          {toast && <span role="status" className="badge badge-ok">{toast}</span>}
          <span className="text-sm font-medium text-slate-700">
            {isAdmin
              ? `${visibleCombos.length} shown · ${activeCount} active`
              : `${visibleCombos.length} combo${visibleCombos.length === 1 ? "" : "s"}`}
          </span>
        </div>
      </div>

      {(configsQ.error || togCfg.error) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {plainMessage(configsQ.error ?? togCfg.error)}
        </p>
      )}

      {/* Combos table (EQ-35..EQ-38 / EQ-40..EQ-42) */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Equipment combos</caption>
          <thead className="bg-slate-100 text-xs text-slate-700">
            <tr>
              <th className="p-2.5">Type</th>
              <th className="p-2.5">Brand</th>
              <th className="p-2.5">Attachment</th>
              <th className="p-2.5">Power</th>
              <th className="p-2.5">Locations</th>
              {isAdmin && <th className="p-2.5 w-24">Active</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {configsQ.isLoading && (
              <tr>
                <td colSpan={isAdmin ? 6 : 5} className="p-4 text-center text-slate-600">Loading…</td>
              </tr>
            )}
            {!configsQ.isLoading && visibleCombos.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 6 : 5} className="p-4 text-center text-slate-600">No combos match.</td>
              </tr>
            )}
            {visibleCombos.map((c) => {
              const t = lookups.typesById.get(c.type_id)?.name ?? "?";
              const b = lookups.brandsById.get(c.brand_id)?.name ?? "?";
              const a = lookups.attachmentsById.get(c.attachment_id)?.name ?? "?";
              const p = lookups.powerTrainsById.get(c.power_train_id)?.name ?? "?";
              const locs = locsByCombo.get(c.id) ?? [];
              const displayLocs = !isAdmin && scopeLocSet ? locs.filter((l) => scopeLocSet.has(l.id)) : locs;
              return (
                <tr key={c.id} className={c.active ? "" : "bg-slate-50 text-slate-500 opacity-75"}>
                  <td className="p-2.5 font-medium">{t}</td>
                  <td className="p-2.5">{b}</td>
                  <td className="p-2.5">{a}</td>
                  <td className="p-2.5">{p}</td>
                  <td className="p-2.5">
                    {displayLocs.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {displayLocs.map((l) => (
                          <span key={l.id} className="badge badge-off">
                            {l.label}
                          </span>
                        ))}
                      </div>
                    ) : isAdmin ? (
                      <span className="badge badge-warn">Not assigned</span>
                    ) : (
                      <span className="text-xs text-slate-500">Not set up at a location yet</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="p-2.5">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        aria-label={`${t} ${b} ${a} ${p} active`}
                        checked={c.active}
                        disabled={togCfg.isPending}
                        onChange={() => handleToggleCombo(c)}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
