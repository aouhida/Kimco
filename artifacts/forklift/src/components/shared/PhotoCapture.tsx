import { useRef } from "react";
import { IconCamera, IconPhoto } from "@tabler/icons-react";

interface Props {
  hasPhoto?: boolean;
  disabled?: boolean;
  onPickFile: (file: File) => void;
  onError: (msg: string) => void;
}

/**
 * Shared PhotoCapture (ADD-22, ADD-31):
 * - Take photo / Retake photo: opens rear camera by default (capture="environment") since staff photograph someone else.
 * - Choose file: opens photo library on phone / file picker on desktop.
 */
export function PhotoCapture({ hasPhoto = false, disabled = false, onPickFile, onError }: Props) {
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onError("Not an image file");
      return;
    }
    onError("");
    onPickFile(file);
  };

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className="btn btn-primary flex-1 min-w-36"
        disabled={disabled}
        onClick={() => cameraRef.current?.click()}
      >
        <IconCamera size={18} aria-hidden="true" />
        {hasPhoto ? "Retake photo" : "Take photo"}
      </button>

      <button
        type="button"
        className="btn btn-secondary flex-1 min-w-36"
        disabled={disabled}
        onClick={() => fileRef.current?.click()}
      >
        <IconPhoto size={18} aria-hidden="true" />
        Choose file
      </button>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
