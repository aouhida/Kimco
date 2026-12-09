import { IconCameraPlus } from "@tabler/icons-react";
import { fmtDateShort } from "@/employees/employeeHelpers";
import type { RosterEmployee } from "@/data/employees";

interface Props {
  employee: RosterEmployee;
  agencyName: string;
  locationLabel: string;
  showPhoto: boolean;
  canUploadPhoto: boolean;
  photoUrl: string | null;
  photoLoading: boolean;
  photoError: boolean;
  onAddPhoto?: () => void;
  onClose: () => void;
  closeLabel?: string;
}

export function ProfileHeader({
  employee,
  agencyName,
  locationLabel,
  showPhoto,
  canUploadPhoto,
  photoUrl,
  photoLoading,
  photoError,
  onAddPhoto,
  onClose,
  closeLabel = "Close",
}: Props) {
  const isActive = employee.status === "active";
  const canClickAddPhoto = isActive && canUploadPhoto && !employee.photo_path && Boolean(onAddPhoto);

  return (
    <div className="space-y-3 border-b border-slate-200 pb-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="emp-profile-heading" className="truncate text-lg font-bold text-slate-900">
            {employee.first_name} {employee.last_name}
          </h2>
          <p className="text-xs text-slate-700">
            EID {employee.bullhorn_id} · {agencyName} · {locationLabel}
          </p>
        </div>
        <button type="button" className="btn btn-secondary min-h-9 h-9 shrink-0 px-3 text-sm" onClick={onClose}>
          {closeLabel}
        </button>
      </div>

      <div className="flex items-start gap-3">
        {showPhoto &&
          (canClickAddPhoto ? (
            <button
              type="button"
              onClick={onAddPhoto}
              aria-label={`Add photo for ${employee.first_name} ${employee.last_name}`}
              className="flex h-28 w-24 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 bg-slate-100 px-2 text-center text-xs text-slate-600 transition hover:border-navy-600 hover:bg-navy-50 hover:text-navy-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-navy-200"
            >
              <IconCameraPlus size={20} stroke={1.75} aria-hidden="true" />
              <span className="font-medium leading-tight">No photo yet</span>
              <span className="text-[11px] font-semibold text-navy-700">Add photo</span>
            </button>
          ) : (
            <div className="flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-slate-100 text-center text-xs text-slate-600">
              {!employee.photo_path ? (
                <span className="px-2">No photo yet</span>
              ) : photoLoading ? (
                <span className="px-2">Loading…</span>
              ) : photoError || !photoUrl ? (
                <span className="px-2 text-red-800">Photo could not load</span>
              ) : (
                <img
                  src={photoUrl}
                  alt={`Photo of ${employee.first_name} ${employee.last_name}`}
                  className="h-full w-full object-cover"
                />
              )}
            </div>
          ))}

        <div className="flex flex-col items-start gap-2">
          <span className={`badge ${isActive ? "badge-ok" : "badge-off"}`}>
            {isActive ? "Active" : `Terminated ${fmtDateShort(employee.status_date)}`}
          </span>
        </div>
      </div>
    </div>
  );
}
