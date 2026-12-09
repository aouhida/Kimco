import { useRef } from "react";
import type { RosterEmployee } from "@/data/employees";

interface Props {
  employee: RosterEmployee;
  canSchedule: boolean;
  canRecordEval: boolean;
  canAddRecord: boolean;
  canViewCertificate: boolean;
  canEditDetails: boolean;
  canUploadPhoto: boolean;
  canRemovePhoto: boolean;
  canPrintBadge: boolean;
  printRecordReady: boolean;
  printingRecord: boolean;
  printingBadge: boolean;
  editingDetails: boolean;
  onScheduleEval: () => void;
  onRecordEval: () => void;
  onAddRecord: () => void;
  onViewCertificate: () => void;
  onPrintRecord: () => void;
  onToggleEditDetails: () => void;
  onTakePhoto: () => void;
  onChoosePhotoFile: (file: File) => void;
  onRemovePhoto: () => void;
  onPrintBadge: () => void;
}

/** A5: Action buttons in exact top-to-bottom order and permission visibility rules. */
export function ProfileActions({
  employee,
  canSchedule,
  canRecordEval,
  canAddRecord,
  canViewCertificate,
  canEditDetails,
  canUploadPhoto,
  canRemovePhoto,
  canPrintBadge,
  printRecordReady,
  printingRecord,
  printingBadge,
  editingDetails,
  onScheduleEval,
  onRecordEval,
  onAddRecord,
  onViewCertificate,
  onPrintRecord,
  onToggleEditDetails,
  onTakePhoto,
  onChoosePhotoFile,
  onRemovePhoto,
  onPrintBadge,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isActive = employee.status === "active";
  const hasPhoto = Boolean(employee.photo_path);

  const btnSm = "min-h-9 h-9 px-3 text-xs justify-start";

  return (
    <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3" role="group" aria-label="Employee actions">
      {isActive && canSchedule && (
        <button type="button" className={`btn btn-primary ${btnSm}`} onClick={onScheduleEval}>
          Schedule eval
        </button>
      )}

      {isActive && canRecordEval && (
        <button type="button" className={`btn btn-primary ${btnSm}`} onClick={onRecordEval}>
          Record eval
        </button>
      )}

      {isActive && canAddRecord && (
        <button type="button" className={`btn btn-secondary ${btnSm}`} onClick={onAddRecord}>
          Add training record
        </button>
      )}

      {canViewCertificate && (
        <button type="button" className={`btn btn-secondary ${btnSm}`} onClick={onViewCertificate}>
          View certificate
        </button>
      )}

      <button
        type="button"
        className={`btn btn-secondary ${btnSm}`}
        disabled={!printRecordReady || printingRecord}
        onClick={onPrintRecord}
      >
        {printingRecord ? "Preparing print…" : "Print record"}
      </button>

      {canEditDetails && (
        <button
          type="button"
          className={`btn btn-secondary ${btnSm}`}
          aria-expanded={editingDetails}
          onClick={onToggleEditDetails}
        >
          {editingDetails ? "Close edit details" : "Edit details"}
        </button>
      )}

      {isActive && canUploadPhoto && (
        <>
          <button type="button" className={`btn btn-secondary ${btnSm}`} onClick={onTakePhoto}>
            {hasPhoto ? "Retake photo" : "Take photo"}
          </button>
          <button
            type="button"
            className={`btn btn-secondary ${btnSm}`}
            onClick={() => fileInputRef.current?.click()}
          >
            Choose file
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onChoosePhotoFile(f);
              e.target.value = "";
            }}
          />
        </>
      )}

      {hasPhoto && canRemovePhoto && (
        <button type="button" className={`btn btn-secondary ${btnSm} text-red-800`} onClick={onRemovePhoto}>
          Remove photo
        </button>
      )}

      {isActive && canPrintBadge && (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            className={`btn btn-secondary ${btnSm}`}
            disabled={!hasPhoto || printingBadge}
            title={!hasPhoto ? "Add a photo first" : undefined}
            onClick={onPrintBadge}
          >
            {printingBadge ? "Preparing badge…" : "Print employee badge"}
          </button>
          {!hasPhoto && <span className="text-xs text-amber-800">Add a photo first</span>}
        </div>
      )}
    </div>
  );
}
