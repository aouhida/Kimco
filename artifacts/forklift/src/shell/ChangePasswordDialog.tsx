import { IconX } from "@tabler/icons-react";
import { useState } from "react";
import { NewPasswordForm } from "@/auth/screens";
import { logEvent } from "@/lib/errors";

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <div role="dialog" aria-modal="true" aria-label="Change password" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <div className="card w-full max-w-md space-y-3">
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Change password</h2>
          <button aria-label="Close" onClick={onClose}><IconX /></button></div>
        {done ? (
          <>
            <p role="status" className="text-sm font-medium text-green-800">Your password was changed.</p>
            <button className="btn btn-primary w-full" onClick={onClose}>Close</button>
          </>
        ) : (
          <NewPasswordForm requireCurrent onDone={async () => { await logEvent("Password changed"); setDone(true); }} />
        )}
      </div>
    </div>
  );
}
