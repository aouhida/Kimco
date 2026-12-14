import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bullhornDb, refreshEmployeeFromBullhorn } from "@/lib/bullhornLookup";
import { plainMessage } from "@/lib/errors";
import type { RosterEmployee } from "@/data/employees";

interface Props {
  employee: RosterEmployee;
  onRefreshed: () => Promise<void> | void;
}

/**
 * Super Admin only (R-345, R-347, R-348, R-350):
 * Read-only Bullhorn contact details, inactive review flag, and individual Refresh action.
 */
export function ContactSection({ employee, onRefreshed }: Props) {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const contactQ = useQuery({
    queryKey: ["emp-contact", employee.id],
    queryFn: () => bullhornDb.employeeContact(employee.id),
  });

  const refresh = useMutation({
    mutationFn: () => refreshEmployeeFromBullhorn(employee.id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["emp-contact", employee.id] });
      await onRefreshed();
      if (!res.found) {
        setNotice({ kind: "err", text: res.message ?? "Candidate not found in Bullhorn." });
      } else if (res.needsReview) {
        setNotice({ kind: "ok", text: `Refreshed from Bullhorn. Flagged for review (status: ${res.bullhornStatus ?? "Inactive"}).` });
      } else if (res.changed) {
        setNotice({ kind: "ok", text: `Updated from Bullhorn (${res.firstName} ${res.lastName}).` });
      } else {
        setNotice({ kind: "ok", text: "Contact details refreshed from Bullhorn (no name change)." });
      }
    },
    onError: (err) => setNotice({ kind: "err", text: plainMessage(err) }),
  });

  const dismiss = useMutation({
    mutationFn: () => bullhornDb.dismissReview(employee.id),
    onSuccess: async () => {
      await onRefreshed();
      setNotice({ kind: "ok", text: "Review flag dismissed." });
    },
    onError: (err) => setNotice({ kind: "err", text: plainMessage(err) }),
  });

  const c = contactQ.data;
  const verifiedAt = employee.bullhorn_verified_at ?? c?.synced_at ?? null;
  const onboardingStatus = typeof c?.custom?.onboardingStatus === "string" && c.custom.onboardingStatus.trim()
    ? c.custom.onboardingStatus.trim()
    : null;

  return (
    <section className="space-y-2 border-b border-slate-200 pb-3" aria-label="Bullhorn contact details">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Contact (Bullhorn · Super Admin)</h3>
        <button
          type="button"
          className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs"
          disabled={refresh.isPending}
          onClick={() => { setNotice(null); refresh.mutate(); }}
        >
          {refresh.isPending ? "Refreshing…" : "Refresh from Bullhorn"}
        </button>
      </div>

      {employee.needs_review && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          <div>
            <span className="font-bold">Needs review:</span>{" "}
            {employee.review_reason ?? "Bullhorn marked this candidate inactive."}
          </div>
          <button
            type="button"
            className="btn btn-secondary min-h-7 h-7 px-2 text-xs"
            disabled={dismiss.isPending}
            onClick={() => dismiss.mutate()}
          >
            {dismiss.isPending ? "Dismissing…" : "Dismiss"}
          </button>
        </div>
      )}

      {notice && (
        <p
          role={notice.kind === "err" ? "alert" : "status"}
          className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${
            notice.kind === "err" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"
          }`}
        >
          {notice.text}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        <div>
          <dt className="text-slate-500">Email</dt>
          <dd className="text-slate-800 break-all">{c?.email ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Phone</dt>
          <dd className="text-slate-800">{c?.phone ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Mobile</dt>
          <dd className="text-slate-800">{c?.mobile ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Bullhorn status</dt>
          <dd className="text-slate-800">{c?.bullhorn_status ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Onboarding status</dt>
          <dd className="text-slate-800">{onboardingStatus ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Verified in Bullhorn</dt>
          <dd className="text-slate-700">{verifiedAt ? new Date(verifiedAt).toLocaleString() : "Not synced yet"}</dd>
        </div>
      </dl>
    </section>
  );
}
