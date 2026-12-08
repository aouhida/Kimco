import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { listsApi, type RemovedFileRow } from "@/data/lists";

export function RemovedFilesPanel() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["removed-files"], queryFn: listsApi.removedFiles });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["removed-files"] }); void qc.invalidateQueries({ queryKey: ["records"] }); };
  const restore = useMutation({ mutationFn: (r: RemovedFileRow) => listsApi.restoreFile(r), onSuccess: refresh });
  const purge = useMutation({ mutationFn: (r: RemovedFileRow) => listsApi.purgeFile(r), onSuccess: refresh });
  const err = list.error ?? restore.error ?? purge.error;

  return (
    <section className="card space-y-3" aria-label="Removed files">
      <h2 className="font-bold">Removed files (Admin)</h2>
      <p className="text-sm text-slate-600">Files removed from training records are held until their retention date and can be restored or purged early.</p>
      {err && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(err)}</p>}
      {list.data?.length === 0 && <p className="text-sm text-slate-600">No removed files on record.</p>}
      {(list.data?.length ?? 0) > 0 && (
        <ul className="divide-y divide-slate-200 text-sm">{list.data!.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="font-semibold">{r.first_name ? `${r.first_name} ${r.last_name} (${r.bullhorn_id})` : r.kind}</span>
            {r.record_type && <span>{r.record_type}</span>}
            <span className={`badge ${r.status === "Held" ? "badge-warn" : r.status === "Restored" ? "badge-ok" : "badge-off"}`}>{r.status}</span>
            <span className="text-slate-600">Removed {new Date(r.removed_at).toLocaleDateString()} by {r.removed_by_name ?? "—"} · {r.reason}</span>
            {(r.status === "Held" || r.status === "Due for purge") && (
              <span className="ml-auto flex gap-2">
                <button type="button" className="btn btn-secondary" disabled={restore.isPending} onClick={() => restore.mutate(r)}>Restore</button>
                <button type="button" className="btn btn-danger" disabled={purge.isPending} onClick={() => purge.mutate(r)}>Purge now</button>
              </span>)}
          </li>))}</ul>)}
    </section>
  );
}
