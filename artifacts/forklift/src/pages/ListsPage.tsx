import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listsApi } from "@/data/lists";
import { ListEditor } from "@/components/equipment/ListEditor";

/** Agencies setup page (uses shared ListEditor; equipment, certifiers, doc types, cert types and reasons now have their own dedicated pages). */
export function ListsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["l-agencies"], queryFn: listsApi.agencies.list });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-agencies"] });
    void qc.invalidateQueries({ queryKey: ["agencies"] });
  };

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        Staffing agencies shown on employee records. Turn an agency off to retire it from pickers without changing past
        records.
      </p>
      <ListEditor
        singularLabel="Agency"
        pluralLabel="Agencies"
        items={q.data ?? []}
        isLoading={q.isLoading}
        error={q.error}
        onAdd={async (name) => {
          await listsApi.agencies.add(name);
          invalidate();
        }}
        onUpdate={async (id, patch) => {
          await listsApi.agencies.update(id, patch.name);
          invalidate();
        }}
        onToggle={async (id, active) => {
          await listsApi.agencies.toggle(id, active);
          invalidate();
        }}
      />
    </div>
  );
}
