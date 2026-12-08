export function BullhornPage() {
  return (
    <div className="card max-w-2xl space-y-3">
      <h2 className="text-lg font-bold">Bullhorn connection (on hold)</h2>
      <p className="text-slate-700">The read-only Bullhorn integration is currently paused and no production credentials are configured.</p>
      <p className="text-sm text-slate-700">When you are ready to enable it, we will apply Script R4 for the sync status tables, verify custom field names against Bullhorn metadata, and connect candidate lookup, name search, and nightly read-only refresh.</p>
      <p className="text-sm text-slate-600">All roster, training record, scheduling, eval, badge, and reporting workflows work standalone without Bullhorn.</p>
    </div>
  );
}
