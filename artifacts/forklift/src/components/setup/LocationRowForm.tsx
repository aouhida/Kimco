import { useMemo, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { setupApi, type Account, type Branch, type Division, type Group, type Location, type MovePreviewResult } from "@/data/setup";
import { listsApi, type BuildingEquipRow, type EquipConfig } from "@/data/lists";
import { trimCollapse, validateStateZip, type FlatLocationRow } from "@/setup/accountsLogic";

interface Props {
  editing: FlatLocationRow | null;
  defaultBranchId?: string;
  divisions: Division[];
  branches: Branch[];
  accounts: Account[];
  groups: Group[];
  locations: Location[];
  configs: EquipConfig[];
  buildingEquip: BuildingEquipRow[];
  onSaved: (bannerMessage: string) => void;
  onCancel: () => void;
}

/** Shared Add / Edit location row form (ACC-40..ACC-51, A8). */
export function LocationRowForm({
  editing,
  defaultBranchId,
  divisions,
  branches,
  accounts,
  groups,
  locations,
  configs,
  buildingEquip,
  onSaved,
  onCancel,
}: Props) {
  const initialBranch = !editing && defaultBranchId ? branches.find((b) => b.id === defaultBranchId) : undefined;
  const initialDiv = initialBranch?.division_id ? divisions.find((d) => d.id === initialBranch.division_id) : undefined;

  // Default state to the state of the last location in the selected branch, else blank (D10: no hardcoded CA)
  const lastStateForBranch = (branchName: string) => {
    const br = branches.find((b) => b.name.toLowerCase() === branchName.trim().toLowerCase());
    if (!br) return "";
    const grpIds = new Set(groups.filter((g) => g.branch_id === br.id).map((g) => g.id));
    const locsInBr = locations.filter((l) => grpIds.has(l.campus_id) && l.state);
    return locsInBr[locsInBr.length - 1]?.state ?? "";
  };

  const [division, setDivision] = useState(editing?.divisionName ?? initialDiv?.name ?? "");
  const [branch, setBranch] = useState(editing?.branchName ?? initialBranch?.name ?? "");
  const [account, setAccount] = useState(editing?.accountName ?? "");
  const [code, setCode] = useState(editing?.code ?? "");
  const [groupName, setGroupName] = useState(editing?.groupName ?? "");
  const [street, setStreet] = useState(editing?.street ?? "");
  const [city, setCity] = useState(editing?.city ?? "");
  const [state, setState] = useState(editing?.state ?? (initialBranch ? lastStateForBranch(initialBranch.name) : ""));
  const [zip, setZip] = useState(editing?.zip ?? "");
  const [copyFromLocId, setCopyFromLocId] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);

  // Move confirmation state (ACC-51, A8)
  const [movePreview, setMovePreview] = useState<MovePreviewResult | null>(null);

  const activeDivs = useMemo(() => divisions.filter((d) => d.active), [divisions]);
  const activeBranches = useMemo(() => branches.filter((b) => b.active), [branches]);
  const activeAccounts = useMemo(() => accounts.filter((a) => a.active), [accounts]);

  const isNewDiv = Boolean(trimCollapse(division)) && !divisions.some((d) => d.name.toLowerCase() === trimCollapse(division).toLowerCase());
  const isNewBranch = Boolean(trimCollapse(branch)) && !branches.some((b) => b.name.toLowerCase() === trimCollapse(branch).toLowerCase());
  const isNewAccount = Boolean(trimCollapse(account)) && !accounts.some((a) => a.name.toLowerCase() === trimCollapse(account).toLowerCase());

  const isMoving = Boolean(
    editing &&
      (trimCollapse(branch).toLowerCase() !== editing.branchName.toLowerCase() ||
        trimCollapse(account).toLowerCase() !== editing.accountName.toLowerCase()),
  );

  // Machine counts per location for "Copy equipment from" dropdown (new rows only)
  const copyOptions = useMemo(() => {
    if (editing) return [];
    const activeCfgSet = new Set(configs.filter((c) => c.active).map((c) => c.id));
    const counts = new Map<string, number>();
    for (const be of buildingEquip) {
      if (be.active && activeCfgSet.has(be.config_id)) {
        counts.set(be.building_id, (counts.get(be.building_id) ?? 0) + 1);
      }
    }
    const grpById = new Map(groups.map((g) => [g.id, g]));
    return locations
      .filter((l) => l.active)
      .map((l) => ({
        id: l.id,
        label: `${grpById.get(l.campus_id)?.name ?? ""} · ${l.code} (${counts.get(l.id) ?? 0} machines)`,
        code: l.code,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [editing, configs, buildingEquip, groups, locations]);

  const executeSave = useMutation({
    mutationFn: async () => {
      const res = await setupApi.saveLocationRow({
        division: trimCollapse(division),
        branch: trimCollapse(branch),
        account: trimCollapse(account),
        code: trimCollapse(code),
        groupName: trimCollapse(groupName) || null,
        street: trimCollapse(street),
        city: trimCollapse(city),
        state: state.trim().toUpperCase(),
        zip: zip.trim(),
        locationId: editing?.locationId ?? null,
      });

      const created: string[] = [];
      if (res.created_division) created.push("new division");
      if (res.created_branch) created.push("new branch");
      if (res.created_account) created.push("new account");

      let msg = editing
        ? `${trimCollapse(code)} saved.`
        : `${trimCollapse(code)} added to ${res.group_name}.${created.length ? ` (Created ${created.join(", ")}.)` : ""}`;

      if (!editing && copyFromLocId) {
        try {
          const copied = await listsApi.copyLocationEquipment(copyFromLocId, res.location_id);
          const srcCode = copyOptions.find((o) => o.id === copyFromLocId)?.code ?? "source";
          msg += ` ${copied} machine${copied === 1 ? "" : "s"} copied from ${srcCode}.`;
        } catch (copyErr) {
          msg += ` Equipment was not copied: ${plainMessage(copyErr)}`;
        }
      }
      return msg;
    },
    onSuccess: (msg) => {
      setMovePreview(null);
      onSaved(msg);
    },
  });

  const previewMove = useMutation({
    mutationFn: () => setupApi.locationMovePreview(editing!.locationId, trimCollapse(branch), trimCollapse(account)),
    onSuccess: (preview) => setMovePreview(preview),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormErr(null);

    if (
      !trimCollapse(division) ||
      !trimCollapse(branch) ||
      !trimCollapse(account) ||
      !trimCollapse(code) ||
      !trimCollapse(street) ||
      !trimCollapse(city) ||
      !state.trim() ||
      !zip.trim()
    ) {
      setFormErr("Fill in every field with a *.");
      return;
    }

    const szErr = validateStateZip(state, zip);
    if (szErr) {
      setFormErr(szErr);
      return;
    }

    // Confirm newly created division/branch/account (A8)
    const newItems: string[] = [];
    if (isNewDiv) newItems.push(`division "${trimCollapse(division)}"`);
    if (isNewBranch) newItems.push(`branch "${trimCollapse(branch)}"`);
    if (isNewAccount) newItems.push(`account "${trimCollapse(account)}"`);
    if (newItems.length > 0 && !movePreview) {
      const ok = window.confirm(`This adds a new ${newItems.join(", ")}. Continue?`);
      if (!ok) return;
    }

    // If moving a location to another branch/account, fetch move preview first (ACC-51, A8)
    if (isMoving && !movePreview) {
      previewMove.mutate();
      return;
    }

    executeSave.mutate();
  };

  const defaultGroupPlaceholder =
    trimCollapse(branch) && trimCollapse(account) ? `${trimCollapse(branch)} ${trimCollapse(account)}` : "Branch Account";

  const idPrefix = editing ? `edit-${editing.locationId}` : "add-row";

  return (
    <form className="space-y-3 rounded-lg border border-navy-300 bg-navy-50/40 p-4" onSubmit={handleSubmit} noValidate>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">
          {editing ? `Edit ${editing.code} (${editing.groupName})` : "Add location row"}
        </h3>
        {editing && editing.certs > 0 && (
          <span className="text-xs font-medium text-amber-900">
            This address prints on badges for {editing.certs} cert{editing.certs === 1 ? "" : "s"}. A fix shows on all of them.
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-div`}>Division *</label>
          <input
            id={`${idPrefix}-div`}
            list={`${idPrefix}-divs`}
            className="field min-h-9 h-9 text-sm"
            value={division}
            onChange={(e) => { setDivision(e.target.value); setMovePreview(null); }}
          />
          <datalist id={`${idPrefix}-divs`}>
            {activeDivs.map((d) => <option key={d.id} value={d.name} />)}
          </datalist>
          {isNewDiv && <p className="mt-0.5 text-[11px] font-medium text-amber-900">New division &ldquo;{trimCollapse(division)}&rdquo;.</p>}
        </div>

        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-br`}>Branch *</label>
          <input
            id={`${idPrefix}-br`}
            list={`${idPrefix}-brs`}
            className="field min-h-9 h-9 text-sm"
            value={branch}
            onChange={(e) => {
              const val = e.target.value;
              setBranch(val);
              setMovePreview(null);
              const known = branches.find((b) => b.name.toLowerCase() === val.trim().toLowerCase());
              if (known?.division_id) {
                const d = divisions.find((x) => x.id === known.division_id);
                if (d) setDivision(d.name);
              }
              if (!editing && !state) {
                const st = lastStateForBranch(val);
                if (st) setState(st);
              }
            }}
          />
          <datalist id={`${idPrefix}-brs`}>
            {activeBranches.map((b) => <option key={b.id} value={b.name} />)}
          </datalist>
          {isNewBranch && <p className="mt-0.5 text-[11px] font-medium text-amber-900">New branch &ldquo;{trimCollapse(branch)}&rdquo;.</p>}
        </div>

        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-acc`}>Account *</label>
          <input
            id={`${idPrefix}-acc`}
            list={`${idPrefix}-accs`}
            className="field min-h-9 h-9 text-sm"
            value={account}
            onChange={(e) => { setAccount(e.target.value); setMovePreview(null); }}
          />
          <datalist id={`${idPrefix}-accs`}>
            {activeAccounts.map((a) => <option key={a.id} value={a.name} />)}
          </datalist>
          {isNewAccount && (
            <p className="mt-0.5 text-[11px] font-medium text-amber-900">
              New account. &ldquo;{trimCollapse(account)}&rdquo; gets added when you save.
            </p>
          )}
        </div>

        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-loc`}>Location *</label>
          <input
            id={`${idPrefix}-loc`}
            className="field min-h-9 h-9 text-sm"
            placeholder="e.g. B524"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>

        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-grp`}>Group (optional)</label>
          <input
            id={`${idPrefix}-grp`}
            className="field min-h-9 h-9 text-sm"
            placeholder={defaultGroupPlaceholder}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
          />
          <p className="mt-0.5 text-[11px] text-slate-600">
            Leave as is to keep &ldquo;{defaultGroupPlaceholder}&rdquo;. Change to rename the whole group.
          </p>
        </div>

        <div className="sm:col-span-2">
          <label className="label text-xs" htmlFor={`${idPrefix}-st`}>Street *</label>
          <input id={`${idPrefix}-st`} className="field min-h-9 h-9 text-sm" value={street} onChange={(e) => setStreet(e.target.value)} />
        </div>
        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-city`}>City *</label>
          <input id={`${idPrefix}-city`} className="field min-h-9 h-9 text-sm" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-state`}>State *</label>
          <input
            id={`${idPrefix}-state`}
            maxLength={2}
            placeholder="2 letters"
            className="field min-h-9 h-9 text-sm uppercase"
            value={state}
            onChange={(e) => setState(e.target.value.toUpperCase())}
          />
        </div>
        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-zip`}>ZIP *</label>
          <input
            id={`${idPrefix}-zip`}
            placeholder="5 digits or ZIP+4"
            className="field min-h-9 h-9 text-sm"
            value={zip}
            onChange={(e) => setZip(e.target.value)}
          />
        </div>

        {!editing && (
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="label text-xs" htmlFor={`${idPrefix}-copy`}>Copy equipment from (optional)</label>
            <select id={`${idPrefix}-copy`} className="field min-h-9 h-9 text-sm" value={copyFromLocId} onChange={(e) => setCopyFromLocId(e.target.value)}>
              <option value="">Do not copy equipment</option>
              {copyOptions.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Turns on the same machines at the new location. You can adjust them after on Equipment by location.
            </p>
          </div>
        )}
      </div>

      {/* Move warning (ACC-51) */}
      {isMoving && editing && (
        <div role="alert" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950">
          <strong>Heads-up:</strong> this moves {editing.code} out of {editing.groupName}, which changes who can see its
          people. Check Users and access after you save.
        </div>
      )}

      {/* MoveLocationConfirm (A8) */}
      {movePreview && (
        <div className="space-y-2 rounded-lg border border-red-300 bg-red-50/70 p-3 text-xs text-slate-900">
          <p className="font-bold text-red-900">
            Confirm location move: {editing?.code} from {movePreview.old_group} → {movePreview.new_group}
          </p>
          <p>
            Active employees at this location: <strong>{movePreview.people_count}</strong>
          </p>
          <p>
            Users gaining access:{" "}
            {movePreview.gaining_users.length > 0
              ? movePreview.gaining_users.map((u) => `${u.full_name} (${u.email})`).join(", ")
              : "None"}
          </p>
          <p>
            Users losing access:{" "}
            {movePreview.losing_users.length > 0
              ? movePreview.losing_users.map((u) => `${u.full_name} (${u.email})`).join(", ")
              : "None"}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          className="btn btn-primary min-h-10"
          disabled={executeSave.isPending || previewMove.isPending}
        >
          {executeSave.isPending
            ? "Saving…"
            : previewMove.isPending
              ? "Checking access impact…"
              : movePreview
                ? "Confirm move & save"
                : editing
                  ? "Save changes"
                  : "Add row"}
        </button>
        <button type="button" className="btn btn-secondary min-h-10" onClick={onCancel}>
          Cancel
        </button>
      </div>

      {(formErr || executeSave.error || previewMove.error) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {formErr ?? plainMessage(executeSave.error ?? previewMove.error)}
        </p>
      )}
    </form>
  );
}
