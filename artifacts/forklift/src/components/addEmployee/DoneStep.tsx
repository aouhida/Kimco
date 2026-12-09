import { Link } from "react-router-dom";
import { IconCircle, IconCircleCheckFilled } from "@tabler/icons-react";
import { useAuth } from "@/auth/AuthProvider";
import type { RosterEmployee } from "@/data/employees";

interface Props {
  employee: RosterEmployee;
  photoStepEnabled: boolean;
  hasPhoto: boolean;
  onAddAnother: () => void;
}

/** Final step of streamlined Add Employee wizard: profile + optional photo saved. */
export function DoneStep({ employee, photoStepEnabled, hasPhoto, onAddAnother }: Props) {
  const { can } = useAuth();
  const canOpenRecord = can("employees") >= 1;
  const canRecords = can("tests") >= 1;

  return (
    <div className="space-y-5">
      <ul className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
        <li className="flex items-start gap-2.5">
          <IconCircleCheckFilled size={20} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
          <span className="font-semibold text-slate-900">Profile saved</span>
        </li>

        {(photoStepEnabled || hasPhoto) && (
          <li className="flex items-start gap-2.5">
            {hasPhoto ? (
              <IconCircleCheckFilled size={20} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <IconCircle size={20} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <span className={hasPhoto ? "font-semibold text-slate-900" : "text-slate-700"}>
              {hasPhoto ? "Badge photo saved" : "No photo yet. Add it anytime from their profile."}
            </span>
          </li>
        )}
      </ul>

      <div className="flex flex-col gap-2">
        <button type="button" className="btn btn-primary w-full" onClick={onAddAnother}>
          Add another employee
        </button>

        {canOpenRecord && (
          <Link to={`/employees/${employee.id}`} className="btn btn-secondary w-full">
            Open employee profile
          </Link>
        )}

        {canRecords && (
          <Link to="/records" className="text-center text-xs font-semibold text-navy-800 underline pt-1">
            Continue to Training records (Certification)
          </Link>
        )}
      </div>
    </div>
  );
}
