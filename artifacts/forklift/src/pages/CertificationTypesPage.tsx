import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCertificate,
  IconCirclePlus,
  IconFlag,
  IconForklift,
  IconMapPin,
  IconRefresh,
  IconSchool,
  IconShieldCheck,
  IconStar,
  IconTool,
} from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import { listsApi, type CertTypeRow } from "@/data/lists";
import { naturalCompare } from "@/equipment/equipmentLogic";

export const CERT_ICONS = [
  { key: "star", label: "Star", Icon: IconStar },
  { key: "alert-circle", label: "Alert circle", Icon: IconAlertCircle },
  { key: "alert-triangle", label: "Alert triangle", Icon: IconAlertTriangle },
  { key: "forklift", label: "Forklift", Icon: IconForklift },
  { key: "map-pin", label: "Map pin", Icon: IconMapPin },
  { key: "refresh", label: "Refresh", Icon: IconRefresh },
  { key: "shield-check", label: "Shield check", Icon: IconShieldCheck },
  { key: "school", label: "School", Icon: IconSchool },
  { key: "tool", label: "Tool", Icon: IconTool },
  { key: "flag", label: "Flag", Icon: IconFlag },
  { key: "certificate", label: "Certificate", Icon: IconCertificate },
  { key: "circle-plus", label: "Circle plus", Icon: IconCirclePlus },
] as const;

export const CERT_COLORS = [
  { key: "green", label: "Green", cls: "bg-emerald-100 text-emerald-900 border-emerald-300" },
  { key: "amber", label: "Amber", cls: "bg-amber-100 text-amber-950 border-amber-300" },
  { key: "red", label: "Red", cls: "bg-red-100 text-red-900 border-red-300" },
  { key: "blue", label: "Blue", cls: "bg-sky-100 text-sky-900 border-sky-300" },
  { key: "purple", label: "Purple", cls: "bg-purple-100 text-purple-900 border-purple-300" },
  { key: "teal", label: "Teal", cls: "bg-teal-100 text-teal-900 border-teal-300" },
  { key: "gray", label: "Gray", cls: "bg-slate-100 text-slate-800 border-slate-300" },
] as const;

export function CertTypeBadge({ name, icon, color }: { name: string; icon?: string | null; color?: string | null }) {
  const ic = CERT_ICONS.find((i) => i.key === (icon ?? "star")) ?? CERT_ICONS[0];
  const col = CERT_COLORS.find((c) => c.key === (color ?? "gray")) ?? CERT_COLORS[6];
  const IconComp = ic.Icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${col.cls}`}>
      <IconComp size={14} aria-hidden="true" />
      <span>{name}</span>
    </span>
  );
}

/** Certification types setup page (Spec 14 A4: SET-50..SET-52, A6). Admin only. */
export function CertificationTypesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["l-certs"], queryFn: listsApi.certTypes.list });

  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState("star");
  const [newColor, setNewColor] = useState("gray");
  const [newOrder, setNewOrder] = useState("100");
  const [addErr, setAddErr] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { name: string; icon: string; color: string; sort_order: string }>>({});
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const items = q.data ?? [];
  const activeCount = items.filter((i) => i.active).length;

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-certs"] });
    void qc.invalidateQueries({ queryKey: ["cert-types"] });
    void qc.invalidateQueries({ queryKey: ["cert-types-full"] });
  };

  const addMut = useMutation({
    mutationFn: () =>
      listsApi.certTypes.add({
        name: newName,
        icon: newIcon,
        color: newColor,
        sort_order: Number(newOrder) || 100,
      }),
    onSuccess: () => {
      setNewName("");
      setNewIcon("star");
      setNewColor("gray");
      setNewOrder("100");
      setAddErr(null);
      setToast("Certification type added");
      invalidate();
    },
    onError: (e) => setAddErr(plainMessage(e)),
  });

  const saveMut = useMutation({
    mutationFn: (v: { id: string; name: string; icon: string; color: string; sort_order: number }) =>
      listsApi.certTypes.update(v.id, v),
    onSuccess: (_d, vars) => {
      setDrafts((p) => {
        const c = { ...p };
        delete c[vars.id];
        return c;
      });
      setRowErr(null);
      setToast("Saved");
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const toggleMut = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => listsApi.certTypes.toggle(v.id, v.active),
    onSuccess: (_d, vars) => {
      setRowErr(null);
      setToast(vars.active ? "Turned on" : "Turned off");
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...items]
      .filter((i) => (showOff || i.active) && (!term || i.name.toLowerCase().includes(term)))
      .sort((a, b) => a.sort_order - b.sort_order || naturalCompare(a.name, b.name));
  }, [items, showOff, search]);

  const handleToggle = (c: CertTypeRow) => {
    setRowErr(null);
    if (c.active) {
      if (c.code?.toLowerCase() === "new" || c.name.toLowerCase() === "new certification") {
        setRowErr("New Certification cannot be turned off.");
        return;
      }
      if (activeCount <= 1) {
        setRowErr("At least one certification type must stay active.");
        return;
      }
    }
    toggleMut.mutate({ id: c.id, active: !c.active });
  };

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        Why a certification or record happened. Required on every record, eval and eval appointment. Icon and color show
        on the eval calendar, appointments and inbox. Turn one off to retire it without losing history.
      </p>

      <form
        className="card space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setAddErr(null);
          if (!newName.trim()) {
            setAddErr("Enter a certification type name.");
            return;
          }
          addMut.mutate();
        }}
        noValidate
      >
        <h3 className="text-base font-bold text-slate-900">Add certification type</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="label" htmlFor="ct-name">Name *</label>
            <input id="ct-name" className="field" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ct-icon">Icon</label>
            <select id="ct-icon" className="field" value={newIcon} onChange={(e) => setNewIcon(e.target.value)}>
              {CERT_ICONS.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ct-color">Color</label>
            <select id="ct-color" className="field" value={newColor} onChange={(e) => setNewColor(e.target.value)}>
              {CERT_COLORS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ct-order">Order</label>
            <input id="ct-order" type="number" className="field" value={newOrder} onChange={(e) => setNewOrder(e.target.value)} />
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary w-full" disabled={addMut.isPending}>
              {addMut.isPending ? "Adding…" : "Add"}
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>Looks like:</span>
          <CertTypeBadge name={newName.trim() || "Preview"} icon={newIcon} color={newColor} />
        </div>
        {addErr && <p role="alert" className="text-sm font-semibold text-red-800">{addErr}</p>}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <input type="search" aria-label="Search certification types" className="field w-64" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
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

      {(q.error || rowErr) && (
        <p role="alert" className="text-sm font-semibold text-red-800">{rowErr ?? plainMessage(q.error)}</p>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Certification types</caption>
          <thead className="bg-slate-100 text-xs text-slate-700">
            <tr>
              <th className="p-2.5">Name</th>
              <th className="p-2.5">Icon</th>
              <th className="p-2.5">Color</th>
              <th className="p-2.5 w-24">Order</th>
              <th className="p-2.5">Looks like</th>
              <th className="p-2.5 w-20">Active</th>
              <th className="p-2.5 w-24">Save</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visible.map((c) => {
              const d = drafts[c.id] ?? {
                name: c.name,
                icon: c.icon ?? "star",
                color: c.color ?? "gray",
                sort_order: String(c.sort_order),
              };
              const dirty =
                d.name !== c.name ||
                d.icon !== (c.icon ?? "star") ||
                d.color !== (c.color ?? "gray") ||
                d.sort_order !== String(c.sort_order);

              return (
                <tr key={c.id} className={c.active ? "" : "bg-slate-50 text-slate-500 opacity-75"}>
                  <td className="p-2">
                    <input
                      aria-label={`Name for ${c.name}`}
                      className="field min-h-9 h-9 text-sm"
                      value={d.name}
                      onChange={(e) => setDrafts((p) => ({ ...p, [c.id]: { ...d, name: e.target.value } }))}
                    />
                  </td>
                  <td className="p-2">
                    <select
                      aria-label={`Icon for ${c.name}`}
                      className="field min-h-9 h-9 text-xs"
                      value={d.icon}
                      onChange={(e) => setDrafts((p) => ({ ...p, [c.id]: { ...d, icon: e.target.value } }))}
                    >
                      {CERT_ICONS.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
                    </select>
                  </td>
                  <td className="p-2">
                    <select
                      aria-label={`Color for ${c.name}`}
                      className="field min-h-9 h-9 text-xs"
                      value={d.color}
                      onChange={(e) => setDrafts((p) => ({ ...p, [c.id]: { ...d, color: e.target.value } }))}
                    >
                      {CERT_COLORS.map((col) => <option key={col.key} value={col.key}>{col.label}</option>)}
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      aria-label={`Order for ${c.name}`}
                      className="field min-h-9 h-9 w-20 text-sm"
                      value={d.sort_order}
                      onChange={(e) => setDrafts((p) => ({ ...p, [c.id]: { ...d, sort_order: e.target.value } }))}
                    />
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    <CertTypeBadge name={d.name || c.name} icon={d.icon} color={d.color} />
                  </td>
                  <td className="p-2">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      aria-label={`${c.name} active`}
                      checked={c.active}
                      disabled={toggleMut.isPending}
                      onChange={() => handleToggle(c)}
                    />
                  </td>
                  <td className="p-2">
                    <button
                      type="button"
                      className={`btn min-h-9 h-9 px-3 text-xs ${dirty ? "btn-primary" : "btn-secondary opacity-50"}`}
                      disabled={!dirty || saveMut.isPending}
                      onClick={() =>
                        saveMut.mutate({
                          id: c.id,
                          name: d.name,
                          icon: d.icon,
                          color: d.color,
                          sort_order: Number(d.sort_order) || 100,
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
    </div>
  );
}
