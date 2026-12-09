interface Props {
  canRefresh: boolean;
}

/**
 * A11 (R-345, R-348, R-350): Bullhorn contact details slot.
 * Never shown to Client logins. Fills in automatically once the Bullhorn sync phase is connected.
 */
export function ContactSection({ canRefresh }: Props) {
  return (
    <section className="space-y-2 border-b border-slate-200 pb-3" aria-label="Bullhorn contact details">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Contact (Bullhorn)</h3>
        {canRefresh && (
          <button
            type="button"
            className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs"
            disabled
            title="Available once the Bullhorn connection is enabled"
          >
            Refresh
          </button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <div>
          <dt className="text-slate-500">Email</dt>
          <dd className="text-slate-700">—</dd>
        </div>
        <div>
          <dt className="text-slate-500">Phone</dt>
          <dd className="text-slate-700">—</dd>
        </div>
        <div>
          <dt className="text-slate-500">Mobile</dt>
          <dd className="text-slate-700">—</dd>
        </div>
        <div>
          <dt className="text-slate-500">Verified in Bullhorn</dt>
          <dd className="text-slate-700">Not synced yet</dd>
        </div>
      </dl>
    </section>
  );
}
