import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { appointmentsApi } from "@/data/appointments";
import { evalsApi, type EvalLogItem } from "@/data/evals";
import type { Group, Location } from "@/data/setup";
import { fmtDateShort, formatLocationCode } from "@/employees/employeeHelpers";

interface Props {
  employeeId: string;
  isActiveEmployee: boolean;
  evals: EvalLogItem[] | undefined;
  isLoading: boolean;
  error: unknown;
  canCorrect: boolean;
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  onCorrected: () => void;
}

function CorrectEvalDialog({
  item,
  onClose,
  onSaved,
}: {
  item: EvalLogItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const evaluators = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators });
  const [passed, setPassed] = useState(item.passed);
  const [date, setDate] = useState(item.eval_date);
  const [evaluatorId, setEvaluatorId] = useState(item.evaluator_id);
  const [reason, setReason] = useState("");

  const save = useMutation({
    mutationFn: () =>
      evalsApi.correct({
        evalId: item.eval_id,
        building: item.building_id,
        config: item.config_id,
        evaluator: evaluatorId,
        date,
        passed,
        reason: reason.trim(),
      }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Correct eval"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        className="card w-full max-w-md space-y-3 border-amber-400"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-base font-bold text-slate-900">Correct eval</h4>
            <p className="text-xs text-slate-600">
              {item.equipment_type} · {item.brand} · {item.attachment} · {item.power_train}
            </p>
          </div>
          <button type="button" className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <label className="label text-xs" htmlFor="ce-res">Result</label>
            <select
              id="ce-res"
              className="field min-h-9 h-9 text-sm"
              value={passed ? "pass" : "fail"}
              onChange={(e) => setPassed(e.target.value === "pass")}
            >
              <option value="pass">Pass</option>
              <option value="fail">Fail</option>
            </select>
          </div>
          <div>
            <label className="label text-xs" htmlFor="ce-date">Eval date</label>
            <input
              id="ce-date"
              type="date"
              required
              className="field min-h-9 h-9 text-sm"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="label text-xs" htmlFor="ce-eval">Certifier</label>
          <select
            id="ce-eval"
            className="field min-h-9 h-9 text-sm"
            value={evaluatorId}
            onChange={(e) => setEvaluatorId(e.target.value)}
          >
            {evaluators.data?.map((v) => (
              <option key={v.id} value={v.id}>
                {v.full_name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label text-xs" htmlFor="ce-reason">Reason (5+ characters)</label>
          <input
            id="ce-reason"
            required
            minLength={5}
            maxLength={300}
            className="field min-h-9 h-9 text-sm"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary min-h-9 h-9 px-3 text-xs" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save correction"}
          </button>
          <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={onClose}>
            Cancel
          </button>
        </div>

        {save.error && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(save.error)}</p>}
      </form>
    </div>
  );
}

/** A6 #7: Evals from v_eval_log. Corrected evals hidden unless Show history is checked. */
export function EvalsSection({
  isActiveEmployee,
  evals,
  isLoading,
  error,
  canCorrect,
  locById,
  groupById,
  dupCodes,
  onCorrected,
}: Props) {
  const [showHistory, setShowHistory] = useState(false);
  const [fixing, setFixing] = useState<EvalLogItem | null>(null);

  const visible = (evals ?? []).filter((e) => showHistory || !e.replaced_by);

  return (
    <section className="space-y-2 border-b border-slate-200 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Evals</h3>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={showHistory}
            onChange={(e) => setShowHistory(e.target.checked)}
          />
          Show history
        </label>
      </div>

      {isLoading && <p role="status" className="text-xs text-slate-600">Loading…</p>}
      {Boolean(error) && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(error)}</p>}

      {!isLoading && !error && visible.length === 0 && (
        <p className="text-xs text-slate-600">No evals yet.</p>
      )}

      {visible.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="p-2">Date</th>
                <th className="p-2">Equipment</th>
                <th className="p-2">Location</th>
                <th className="p-2">Result</th>
                {canCorrect && isActiveEmployee && <th className="p-2 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visible.map((e) => {
                const isReplaced = Boolean(e.replaced_by);
                const loc = formatLocationCode(e.building_id, locById, groupById, dupCodes, e.building, e.campus);
                return (
                  <tr key={e.eval_id} className={isReplaced ? "bg-slate-50/70 text-slate-500" : ""}>
                    <td className="p-2 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{fmtDateShort(e.eval_date)}</div>
                      {e.cert_type && <div className="text-[11px] text-slate-600">{e.cert_type}</div>}
                    </td>
                    <td className="p-2">
                      <div className="font-medium text-slate-900">{e.equipment_type}</div>
                      <div className="text-[11px] text-slate-600">
                        {e.brand} · {e.attachment} · {e.power_train}
                      </div>
                      {isReplaced && e.correction_reason && (
                        <div className="mt-0.5 text-[11px] text-slate-600">Reason: {e.correction_reason}</div>
                      )}
                    </td>
                    <td className="p-2 whitespace-nowrap">{loc}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`badge ${e.passed ? "badge-ok" : "badge-bad"}`}>
                          {e.passed ? "Pass" : "Fail"}
                        </span>
                        {isReplaced && <span className="badge badge-off">Corrected</span>}
                        {e.corrects && <span className="badge badge-warn">Correction</span>}
                      </div>
                    </td>
                    {canCorrect && isActiveEmployee && (
                      <td className="p-2 text-right whitespace-nowrap">
                        {!isReplaced && (
                          <button
                            type="button"
                            className="font-semibold text-navy-700 underline hover:text-navy-900"
                            onClick={() => setFixing(e)}
                          >
                            Fix
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {fixing && (
        <CorrectEvalDialog
          item={fixing}
          onClose={() => setFixing(null)}
          onSaved={onCorrected}
        />
      )}
    </section>
  );
}
