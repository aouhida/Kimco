import { useState } from "react";
import { IconUser } from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import { employeesApi, type RosterEmployee } from "@/data/employees";
import { PhotoCapture } from "@/components/shared/PhotoCapture";
import { PhotoCropper } from "@/components/shared/PhotoCropper";

interface Props {
  employee: RosterEmployee;
  photoPreviewUrl: string | null;
  onPhotoSaved: (path: string, previewUrl: string) => void;
  onContinue: () => void;
}

/** Step 2: Photo (A3: ADD-20 to ADD-25). */
export function PhotoStep({ employee, photoPreviewUrl, onPhotoSaved, onContinue }: Props) {
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const hasPhoto = Boolean(photoPreviewUrl || employee.photo_path);

  const handleConfirmCrop = async (blob: Blob, previewDataUrl: string) => {
    setPickedFile(null);
    setSaving(true);
    setErr(null);
    setStatusMsg(null);
    try {
      const path = await employeesApi.uploadPhoto(employee.bullhorn_id, blob);
      onPhotoSaved(path, previewDataUrl);
      setStatusMsg("Photo saved");
    } catch (e) {
      setErr(plainMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center space-y-3">
        <div className="flex aspect-[4/5] w-48 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-slate-100 text-center">
          {saving ? (
            <span role="status" className="text-sm font-semibold text-slate-700">
              Saving…
            </span>
          ) : photoPreviewUrl ? (
            <img
              src={photoPreviewUrl}
              alt={`Badge photo for ${employee.first_name} ${employee.last_name}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-1.5 text-slate-500">
              <IconUser size={44} stroke={1.5} aria-hidden="true" />
              <span className="text-xs font-medium">No photo yet</span>
            </div>
          )}
        </div>

        <p className="text-center text-sm text-slate-700">
          Plain background, face centered, no hat or sunglasses. You can frame it after you take it.
        </p>
      </div>

      <PhotoCapture
        hasPhoto={hasPhoto}
        disabled={saving}
        onPickFile={(f) => {
          setErr(null);
          setStatusMsg(null);
          setPickedFile(f);
        }}
        onError={(msg) => setErr(msg || null)}
      />

      {statusMsg && (
        <p role="status" className="text-center text-sm font-semibold text-emerald-800">
          {statusMsg}
        </p>
      )}
      {err && (
        <p role="alert" className="text-center text-sm font-semibold text-red-800">
          {err}
        </p>
      )}

      <div className="pt-2">
        <button
          type="button"
          className={`btn w-full ${hasPhoto ? "btn-primary" : "btn-secondary"}`}
          disabled={saving}
          onClick={onContinue}
        >
          {hasPhoto ? "Continue" : "Skip for now"}
        </button>
      </div>

      <PhotoCropper
        file={pickedFile}
        onCancel={() => setPickedFile(null)}
        onConfirm={(blob, previewUrl) => void handleConfirmCrop(blob, previewUrl)}
      />
    </div>
  );
}
