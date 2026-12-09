import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { listsApi } from "@/data/lists";
import { plainMessage } from "@/lib/errors";

interface Props {
  selected: string[];
  onChange: (ids: string[]) => void;
  label?: string;
}

/**
 * Multi-select picker for forklift/warehouse machinery (backed by equipment_types).
 * Prepopulated with common 3PL/warehouse equipment; Admins can add new machines inline
 * or manage the full list in Setup > Lists.
 */
export function MachinePicker({ selected, onChange, label = "Machines for certification (select one or more)" }: Props) {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const qc = useQueryClient();
  const typesQ = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list });
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");

  const addMachine = useMutation({
    mutationFn: () => listsApi.equipmentTypes.add(newName.trim()),
    onSuccess: async () => {
      const added = newName.trim().toLowerCase();
      setNewName("");
      setAdding(false);
      await qc.invalidateQueries({ queryKey: ["l-types"] });
      const fresh = await listsApi.equipmentTypes.list();
      const match = fresh.find((x) => x.name.trim().toLowerCase() === added);
      if (match && !selected.includes(match.id)) {
        onChange([...selected, match.id]);
      }
    },
  });

  const activeTypes = (typesQ.data ?? []).filter((t) => t.active || selected.includes(t.id));
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label mb-0">{label}</span>
        <div className="flex items-center gap-3 text-xs">
          {activeTypes.length > 0 && (
            <>
              <button type="button" className="font-semibold text-navy-800 underline"
                onClick={() => onChange(activeTypes.filter((t) => t.active).map((t) => t.id))}>
                Select all
              </button>
              {selected.length > 0 && (
                <button type="button" className="font-semibold text-slate-600 underline" onClick={() => onChange([])}>
                  Clear ({selected.length})
                </button>
              )}
            </>
          )}
          {isAdmin && (
            <>
              <button type="button" className="font-semibold text-navy-800 underline" onClick={() => setAdding((v) => !v)}>
                {adding ? "Cancel" : "+ Add machine"}
              </button>
              <Link to="/setup/lists" className="text-slate-600 underline hover:text-navy-800">
                Manage in Setup
              </Link>
            </>
          )}
        </div>
      </div>

      {isAdmin && adding && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <input
            type="text"
            className="field min-h-9 h-9 max-w-xs text-sm"
            placeholder="e.g. Clamp Truck, Stand-up Counterbalance…"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newName.trim()) {
                e.preventDefault();
                addMachine.mutate();
              }
            }}
          />
          <button type="button" className="btn btn-primary min-h-9 h-9 px-3 text-xs"
            disabled={!newName.trim() || addMachine.isPending} onClick={() => addMachine.mutate()}>
            {addMachine.isPending ? "Adding…" : "Add"}
          </button>
          {addMachine.error && <p role="alert" className="w-full text-xs font-semibold text-red-800">{plainMessage(addMachine.error)}</p>}
        </div>
      )}

      {typesQ.isLoading ? (
        <p className="text-xs text-slate-500">Loading machines…</p>
      ) : activeTypes.length === 0 ? (
        <p className="text-xs text-slate-500">No machines configured yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {activeTypes.map((t) => {
            const on = selected.includes(t.id);
            return (
              <label
                key={t.id}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                  on ? "border-navy-800 bg-navy-900 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={on}
                  onChange={() => toggle(t.id)}
                />
                <span>{t.name}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
