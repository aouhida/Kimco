import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { recordsApi } from "@/data/records";
import { employeesApi } from "@/data/employees";

interface Props {
  open: boolean;
  employeeId: string;
  eid: number;
  personName: string;
  photoPath: string;
  onClose: () => void;
  onRemoved: () => void;
}

/** R-108: Admin-only photo removal with required reason from pick list. */
export function RemovePhotoDialog({ open, employeeId, eid, personName, photoPath, onClose, onRemoved }: Props) {
  const reasons = useQuery({ queryKey: ["file-reasons"], queryFn: recordsApi.removeReasons, enabled: open });
  const [reasonId, setReasonId] = useState("");
  const [details, setDetails] = useState("");
  const [purgeNow, setPurgeNow] = useState(false);

  const chosen = reasons.data?.find((r) => r.id === reasonId);

  const remove = useMutation({
    mutationFn: () => {
      const reason = chosen!.needs_text ? `${chosen!.label}: ${details.trim()}` : chosen!.label;
      return employeesApi.removePhoto({ employeeId, eid, photoPath, reason, purgeNow });
    },
    onSuccess: () => {
      setReasonId("");
      setDetails("");
      setPurgeNow(false);
      onRemoved();
      onClose();
    },
  });

  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label={`Remove photo for ${personName}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form
        className="card w-full max-w-md space-y-3 border-amber-400"
        onSubmit={(e) => {
          e.preventDefault();
          if (chosen) remove.mutate();
        }}
      >
        <h3 className="text-lg font-bold text-slate-900">Remove photo for {personName}</h3>
        <p className="text-sm text-slate-700">
          The photo is hidden right away and held for 30 days in a locked folder. An Admin can restore it during that time.
        </p>

        <div>
          <label className="label" htmlFor="rm-photo-reason">Reason</label>
          <select
            id="rm-photo-reason"
            required
            className="field"
            value={reasonId}
            onChange={(e) => setReasonId(e.target.value)}
          >
            <option value="">Choose…</option>
            {reasons.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        {chosen?.needs_text && (
          <div>
            <label className="label" htmlFor="rm-photo-details">Details</label>
            <input
              id="rm-photo-details"
              required
              className="field"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </div>
        )}

        <label className="flex items-center gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={purgeNow}
            onChange={(e) => setPurgeNow(e.target.checked)}
          />
          Delete it now (use if this is another person's personal photo)
        </label>

        <div className="flex gap-2 pt-1">
          <button type="submit" className="btn btn-danger" disabled={remove.isPending || !chosen}>
            {remove.isPending ? "Removing…" : "Remove photo"}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
        </div>

        {(remove.error || reasons.error) && (
          <p role="alert" className="text-sm font-semibold text-red-800">
            {plainMessage(remove.error ?? reasons.error)}
          </p>
        )}
      </form>
    </div>
  );
}
