import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { IconCircle, IconCircleCheckFilled } from "@tabler/icons-react";
import { useAuth } from "@/auth/AuthProvider";
import type { RosterEmployee } from "@/data/employees";
import type { SavedRecordSummary } from "./TrainingRecordStep";
import { fmtDateShort } from "@/employees/employeeHelpers";
import { ScheduleEvalDialog } from "@/components/calendar/ScheduleEvalDialog";

interface Props {
  employee: RosterEmployee;
  locationCode: string | null;
  groupName: string | null;
  todayIso: string;
  photoStepEnabled: boolean;
  recordStepEnabled: boolean;
  hasPhoto: boolean;
  savedRecord: SavedRecordSummary | null;
  onAddAnother: () => void;
}

/** Step 4: Done summary checklist and next actions (A6). */
export function DoneStep({
  employee,
  locationCode,
  groupName,
  todayIso,
  photoStepEnabled,
  recordStepEnabled,
  hasPhoto,
  savedRecord,
  onAddAnother,
}: Props) {
  const { can, role } = useAuth();
  const navigate = useNavigate();
  const [schedOpen, setSchedOpen] = useState(false);

  const canOpenRecord = can("employees") >= 1;
  const canSchedule = role !== "client" && can("schedule") >= 1;
  const canRecordEval = can("evals") >= 1 && Boolean(savedRecord?.gatesEval);

  const recordLineText = savedRecord
    ? savedRecord.isTest
      ? `${savedRecord.docTypeName} saved, ${savedRecord.passed ? "passed" : "failed"} · ${fmtDateShort(savedRecord.date)}`
      : `${savedRecord.docTypeName} saved · ${fmtDateShort(savedRecord.date)}`
    : "No training record yet";

  const schedPerson = {
    employee_id: employee.id,
    bullhorn_id: employee.bullhorn_id,
    first_name: employee.first_name,
    last_name: employee.last_name,
    employee_status: employee.status,
    building: locationCode,
    campus: groupName,
    cert_status: null,
    expires_on: null,
    days_left: null,
    bldg_list: null,
    home_building_id: employee.home_building_id,
  };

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
              {hasPhoto ? "Badge photo saved" : "No photo yet. Add it from their record."}
            </span>
          </li>
        )}

        {recordStepEnabled && (
          <li className="flex items-start gap-2.5">
            {savedRecord ? (
              <IconCircleCheckFilled size={20} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <IconCircle size={20} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <span className={savedRecord ? "font-semibold text-slate-900" : "text-slate-700"}>
              {recordLineText}
            </span>
          </li>
        )}
      </ul>

      <div className="flex flex-col gap-2">
        <button type="button" className="btn btn-primary w-full" onClick={onAddAnother}>
          Add another
        </button>

        {canOpenRecord && (
          <Link to={`/employees/${employee.id}`} className="btn btn-secondary w-full">
            Open record
          </Link>
        )}

        {canSchedule && (
          <button type="button" className="btn btn-secondary w-full" onClick={() => setSchedOpen(true)}>
            Schedule eval
          </button>
        )}

        {canRecordEval && (
          <button
            type="button"
            className="btn btn-secondary w-full"
            onClick={() => navigate(`/evals?employee=${employee.id}`)}
          >
            Record eval
          </button>
        )}
      </div>

      <ScheduleEvalDialog
        open={schedOpen}
        initialPerson={schedPerson}
        initialDate={todayIso}
        onClose={() => setSchedOpen(false)}
      />
    </div>
  );
}
