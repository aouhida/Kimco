import { useEffect, useState } from "react";
import { plainMessage } from "@/lib/errors";
import { employeesApi } from "@/data/employees";
import { PhotoCapture } from "@/components/shared/PhotoCapture";
import { PhotoCropper } from "@/components/shared/PhotoCropper";

interface Props {
  open: boolean;
  mode: "camera" | "file";
  eid: number;
  personName: string;
  initialFile?: File | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Shared wrapper used by EmployeeProfile to pick/crop/upload a 480x600 badge photo. */
export function PhotoCropDialog({ open, eid, personName, initialFile, onClose, onSaved }: Props) {
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPickedFile(null);
      setErr(null);
      setSaving(false);
      return;
    }
    setPickedFile(initialFile ?? null);
    setErr(null);
  }, [open, initialFile]);

  if (!open) return null;

  const handleConfirm = async (blob: Blob) => {
    setSaving(true);
    setErr(null);
    try {
      await employeesApi.uploadPhoto(eid, blob);
      onSaved();
      onClose();
    } catch (e) {
      setErr(plainMessage(e));
      setPickedFile(null);
    } finally {
      setSaving(false);
    }
  };

  if (pickedFile) {
    return (
      <PhotoCropper
        file={pickedFile}
        onCancel={() => {
          setPickedFile(null);
          if (initialFile) onClose();
        }}
        onConfirm={(blob) => void handleConfirm(blob)}
      />
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo for ${personName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="card w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Badge photo</h3>
            <p className="text-xs text-slate-600">{personName} · EID {eid}</p>
          </div>
          <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <p className="text-sm text-slate-700">
          Plain background, face centered, no hat or sunglasses. You can frame it after you take it.
        </p>

        <PhotoCapture
          disabled={saving}
          onPickFile={(f) => setPickedFile(f)}
          onError={(msg) => setErr(msg || null)}
        />

        {saving && <p role="status" className="text-sm font-medium text-slate-700">Saving…</p>}
        {err && <p role="alert" className="text-sm font-semibold text-red-800">{err}</p>}
      </div>
    </div>
  );
}
