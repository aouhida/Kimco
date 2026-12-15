import { useRef } from "react";
import { validateUploadFile } from "@/records/recordsLogic";

interface Props {
  id: string;
  label: string;
  required?: boolean;
  file: File | null;
  error: string | null;
  onChange: (file: File | null, error: string | null) => void;
}

/** Shared Take photo + Choose file control (TR-23, A8). */
export function FileCapture({ id, label, required, file, error, onChange }: Props) {
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFile = (picked: File | undefined) => {
    if (!picked) return;
    const err = validateUploadFile(picked);
    if (err) {
      onChange(null, err);
    } else {
      onChange(picked, null);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="label" htmlFor={`${id}-choose`}>
        {label}
        {required ? " *" : ""}
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secondary min-h-11"
          onClick={() => cameraRef.current?.click()}
        >
          Take photo
        </button>
        <button
          id={`${id}-choose`}
          type="button"
          className="btn btn-secondary min-h-11"
          aria-describedby={error ? `${id}-err` : undefined}
          onClick={() => fileRef.current?.click()}
        >
          Choose file
        </button>
        {file && (
          <button
            type="button"
            className="btn btn-secondary min-h-11 text-slate-600"
            onClick={() => {
              if (cameraRef.current) cameraRef.current.value = "";
              if (fileRef.current) fileRef.current.value = "";
              onChange(null, null);
            }}
          >
            Clear
          </button>
        )}
      </div>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {file && (
        <p className="text-xs font-medium text-slate-700">
          Selected: <span className="font-semibold text-slate-900">{file.name}</span>{" "}
          ({(file.size / 1024).toFixed(0)} KB)
        </p>
      )}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-xs font-semibold text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
