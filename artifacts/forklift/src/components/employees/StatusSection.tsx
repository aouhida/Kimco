import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { employeesApi, type RosterEmployee } from "@/data/employees";

interface Props {
  employee: RosterEmployee;
  todayIso: string;
  onStatusChanged: () => void;
}

/** A6 #5: Terminate (two-click confirm with 4s auto-reset) or Reactivate (rehire), using group timezone today. */
export function StatusSection({ employee, todayIso, onStatusChanged }: Props) {
  const [armed, setArmed] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearArm = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setArmed(false);
  };

  useEffect(() => {
    clearArm();
    setConfirmMsg(null);
    return clearArm;
  }, [employee.id, employee.status]);

  const change = useMutation({
    mutationFn: (nextStatus: "active" | "terminated") => employeesApi.setStatus(employee.id, nextStatus, todayIso),
    onSuccess: (_data, nextStatus) => {
      clearArm();
      setConfirmMsg(
        nextStatus === "terminated"
          ? "Marked terminated. Certifications voided."
          : "Reactivated. A new eval is required."
      );
      onStatusChanged();
    },
  });

  const handleTerminateClick = () => {
    setConfirmMsg(null);
    if (!armed) {
      setArmed(true);
      timerRef.current = window.setTimeout(() => {
        setArmed(false);
        timerRef.current = null;
      }, 4000);
      return;
    }
    clearArm();
    change.mutate("terminated");
  };

  const isActive = employee.status === "active";

  return (
    <section className="space-y-2 border-b border-slate-200 pb-3">
      <h3 className="text-sm font-bold text-slate-900">Employment status</h3>

      {isActive ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-danger min-h-9 h-9 px-3 text-xs"
              disabled={change.isPending}
              onClick={handleTerminateClick}
            >
              {change.isPending ? "Saving…" : armed ? "Click again to confirm" : "Mark terminated"}
            </button>
            <span className="text-xs text-slate-600">This voids all of their certifications.</span>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary min-h-9 h-9 px-3 text-xs"
              disabled={change.isPending}
              onClick={() => {
                setConfirmMsg(null);
                change.mutate("active");
              }}
            >
              {change.isPending ? "Saving…" : "Reactivate (rehire)"}
            </button>
            <span className="text-xs text-slate-600">Old certifications stay void. A new eval is required.</span>
          </div>
        </div>
      )}

      {confirmMsg && <p role="status" className="text-xs font-semibold text-emerald-800">{confirmMsg}</p>}
      {change.error && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(change.error)}</p>}
    </section>
  );
}
