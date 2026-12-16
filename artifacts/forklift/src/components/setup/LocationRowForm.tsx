import { useMemo, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { IconAlertTriangle, IconX } from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import {
  setupApi,
  type Account,
  type Branch,
  type Division,
  type Group,
  type Location,
  type MovePreviewResult,
} from "@/data/setup";
import { listsApi, type BuildingEquipRow, type EquipConfig } from "@/data/lists";
import { trimCollapse, validateStateZip, type FlatLocationRow } from "@/setup/accountsLogic";

export interface LocationPrefill {
  divisionName?: string;
  branchName?: string;
  accountName?: string;
  groupName?: string;
  state?: string;
}

interface Props {
  editing: FlatLocationRow | null;
  prefill?: LocationPrefill | null;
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

/** Streamlined Add / Edit location row form (ACC-40..ACC-51, A8). Supports contextual prefill and inline confirmations. */
export function LocationRowForm({
  editing,
  prefill,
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
  const initialBranch = !editing && !prefill?.branchName && defaultBranchId
    ? branches.find((b) => b.id === defaultBranchId)
    : undefined;
  const initialDiv = initialBranch?.division_id
    ? divisions.find((d) => d.id === initialBranch.division_id)
    : undefined;

  // Default state to the state of the last location in the selected branch, else blank (D10: no hardcoded CA)
  const lastStateForBranch = (branchName: string) => {
    const br = branches.find((b) => b.name.toLowerCase() === branchName.trim().toLowerCase());
    if (!br) return "";
    const grpIds = new Set(groups.filter((g) => g.branch_id === br.id).map((g) => g.id));
    const locsInBr = locations.filter((l) => grpIds.has(l.campus_id) && l.state);
    return locsInBr[locsInBr.length - 1]?.state ?? "";
  };

  const startBranch = editing?.branchName ?? prefill?.branchName ?? initialBranch?.name ?? "";
  const [division, setDivision] = useState(editing?.divisionName ?? prefill?.divisionName ?? initialDiv?.name ?? "");
  const [branch, setBranch] = useState(startBranch);
  const [account, setAccount] = useState(editing?.accountName ?? prefill?.accountName ?? "");
  const [code, setCode] = useState(editing?.code ?? "");
  const [groupName, setGroupName] = useState(editing?.groupName ?? prefill?.groupName ?? "");
  const [street, setStreet] = useState(editing?.street ?? "");
  const [city, setCity] = useState(editing?.city ?? "");
  const [state, setState] = useState(
    editing?.state ?? prefill?.state ?? (startBranch ? lastStateForBranch(startBranch) : ""),
  );
  const [zip, setZip] = useState(editing?.zip ?? "");
  const [copyFromLocId, setCopyFromLocId] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);

  // Inline confirmation states (replaces jarring window.confirm)
  const [confirmNewItems, setConfirmNewItems] = useState<string[] | null>(null);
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
      setConfirmNewItems(null);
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
      setFormErr("Fill in every field marked with *.");
      return;
    }

    const szErr = validateStateZip(state, zip);
    if (szErr) {
      setFormErr(szErr);
      return;
    }

    // Inline confirmation for newly created division/branch/account (A8)
    const newItems: string[] = [];
    if (isNewDiv) newItems.push(`division "${trimCollapse(division)}"`);
    if (isNewBranch) newItems.push(`branch "${trimCollapse(branch)}"`);
    if (isNewAccount) newItems.push(`account "${trimCollapse(account)}"`);
    if (newItems.length > 0 && !confirmNewItems && !movePreview) {
      setConfirmNewItems(newItems);
      return;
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
    <form
      className="space-y-4 rounded-xl border-2 border-navy-200 bg-white p-4 shadow-sm"
      onSubmit={handleSubmit}
      noValidate
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {editing
              ? `Edit ${editing.code}`
              : prefill?.groupName
                ? `Add location to ${prefill.groupName}`
                : prefill?.branchName
                  ? `Add location to Branch ${prefill.branchName}`
                  : prefill?.accountName
                    ? `Add first location for ${prefill.accountName}`
                    : "Add location"}
          </h3>
          {editing && editing.certs > 0 && (
            <p className="mt-0.5 text-xs font-medium text-amber-900">
              This address prints on badges for {editing.certs} cert{editing.certs === 1 ? "" : "s"}. Changes apply to
              reprints right away.
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label="Close form"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          onClick={onCancel}
        >
          <IconX size={18} />
        </button>
      </div>

      {/* Section 1: Placement */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">1. Where it belongs</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label text-xs" htmlFor={`${idPrefix}-div`}>Division *</label>
            <input
              id={`${idPrefix}-div`}
              list={`${idPrefix}-divs`}
              className="field min-h-9 h-9 text-sm"
              placeholder="e.g. West Coast"
              value={division}
              onChange={(e) => { setDivision(e.target.value); setMovePreview(null); setConfirmNewItems(null); }}
            />
            <datalist id={`${idPrefix}-divs`}>
              {activeDivs.map((d) => <option key={d.id} value={d.name} />)}
            </datalist>
            {isNewDiv && <p className="mt-0.5 text-[11px] font-medium text-amber-900">New division will be created.</p>}
          </div>

          <div>
            <label className="label text-xs" htmlFor={`${idPrefix}-br`}>Branch *</label>
            <input
              id={`${idPrefix}-br`}
              list={`${idPrefix}-brs`}
              className="field min-h-9 h-9 text-sm"
              placeholder="e.g. 82"
              value={branch}
              onChange={(e) => {
                const val = e.target.value;
                setBranch(val);
                setMovePreview(null);
                setConfirmNewItems(null);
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
            {isNewBranch && <p className="mt-0.5 text-[11px] font-medium text-amber-900">New branch will be created.</p>}
          </div>

          <div>
            <label className="label text-xs" htmlFor={`${idPrefix}-acc`}>Account *</label>
            <input
              id={`${idPrefix}-acc`}
              list={`${idPrefix}-accs`}
              className="field min-h-9 h-9 text-sm"
              placeholder="e.g. Maersk"
              value={account}
              onChange={(e) => { setAccount(e.target.value); setMovePreview(null); setConfirmNewItems(null); }}
            />
            <datalist id={`${idPrefix}-accs`}>
              {activeAccounts.map((a) => <option key={a.id} value={a.name} />)}
            </datalist>
            {isNewAccount && (
              <p className="mt-0.5 text-[11px] font-medium text-amber-900">
                New account will be created on save.
              </p>
            )}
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
            <p className="mt-0.5 text-[11px] text-slate-500">
              Defaults to &ldquo;{defaultGroupPlaceholder}&rdquo;.
            </p>
          </div>
        </div>
      </div>

      {/* Section 2: Location & Badge Address */}
      <div className="space-y-2 border-t border-slate-100 pt-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">2. Location & badge address</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="label text-xs" htmlFor={`${idPrefix}-loc`}>Location code *</label>
            <input
              id={`${idPrefix}-loc`}
              autoFocus={Boolean(prefill?.branchName || prefill?.groupName)}
              className="field min-h-9 h-9 text-sm font-semibold"
              placeholder="e.g. B524"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div className="lg:col-span-2">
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
              placeholder="CA"
              className="field min-h-9 h-9 text-sm uppercase"
              value={state}
              onChange={(e) => setState(e.target.value.toUpperCase())}
            />
          </div>
          <div>
            <label className="label text-xs" htmlFor={`${idPrefix}-zip`}>ZIP *</label>
            <input
              id={`${idPrefix}-zip`}
              placeholder="92374"
              className="field min-h-9 h-9 text-sm"
              value={zip}
              onChange={(e) => setZip(e.target.value)}
            />
          </div>
        </div>

        {!editing && copyOptions.length > 0 && (
          <div className="max-w-md pt-1">
            <label className="label text-xs" htmlFor={`${idPrefix}-copy`}>Copy equipment from (optional)</label>
            <select id={`${idPrefix}-copy`} className="field min-h-9 h-9 text-sm" value={copyFromLocId} onChange={(e) => setCopyFromLocId(e.target.value)}>
              <option value="">Start with no equipment</option>
              {copyOptions.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Inline confirmation for new division/branch/account */}
      {confirmNewItems && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
          <span className="flex items-center gap-2">
            <IconAlertTriangle size={16} className="shrink-0 text-amber-700" />
            <span>
              This will create a new <strong>{confirmNewItems.join(", ")}</strong> along with this location.
            </span>
          </span>
          <button
            type="button"
            className="text-xs font-semibold text-slate-700 underline"
            onClick={() => setConfirmNewItems(null)}
          >
            Edit names
          </button>
        </div>
      )}

      {/* Move warning (ACC-51) */}
      {isMoving && editing && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950">
          <IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700" />
          <span>
            <strong>Heads-up:</strong> this moves {editing.code} out of {editing.groupName}, which changes who can see
            its people. Check Users and access after saving.
          </span>
        </div>
      )}

      {/* MoveLocationConfirm (A8) */}
      {movePreview && (
        <div className="space-y-1.5 rounded-lg border border-red-300 bg-red-50/70 p-3 text-xs text-slate-900">
          <p className="font-bold text-red-900">
            Confirm location move: {editing?.code} ({movePreview.old_group} → {movePreview.new_group})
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

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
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
                : confirmNewItems
                  ? "Confirm & add location"
                  : editing
                    ? "Save changes"
                    : "Add location"}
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
