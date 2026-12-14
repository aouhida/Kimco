import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  getBullhornStatus, runBullhornSyncNow, testBullhornConnection, type BullhornCandidate,
} from "@/lib/bullhornLookup";
import { plainMessage } from "@/lib/errors";

export function BullhornPage() {
  const statusQ = useQuery({ queryKey: ["bullhorn-status"], queryFn: getBullhornStatus });
  const [testEid, setTestEid] = useState("800004");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; candidate?: BullhornCandidate | null } | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const syncNow = useMutation({
    mutationFn: runBullhornSyncNow,
    onSuccess: (r) => {
      setSyncMsg(`Sync finished (${r.status ?? "ok"}): ${r.pulled ?? 0} pulled, ${r.updated ?? 0} updated, ${r.skipped ?? 0} skipped, ${r.failed ?? 0} failed.`);
    },
  });

  const runTest = async (withEid: boolean) => {
    setTesting(true);
    setResult(null);
    try {
      const r = await testBullhornConnection(withEid ? testEid : undefined);
      setResult({ ok: r.ok, message: r.message ?? r.error ?? (r.ok ? "Connected." : "Connection failed."), candidate: r.candidate });
      void statusQ.refetch();
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Bullhorn connection (read-only)</h2>
          {statusQ.data && (
            <span className={`badge ${statusQ.data.configured ? "badge-ok" : "badge-warn"}`}>
              {statusQ.data.configured ? "Secrets configured" : "Secrets missing"}
            </span>
          )}
        </div>

        <p className="text-sm text-slate-700">
          Strictly read-only access to Bullhorn on the server. Never writes to Bullhorn, never edits Bullhorn records, never auto-terminates employees, and never moves people between locations.
        </p>

        {statusQ.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(statusQ.error)}</p>}

        {statusQ.data && !statusQ.data.configured && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 space-y-1">
            <p className="font-semibold">Add these keys in Replit Secrets, then restart the app:</p>
            <ul className="list-disc pl-5 font-mono text-xs">{statusQ.data.missingKeys.map((k) => <li key={k}>{k}</li>)}</ul>
          </div>
        )}

        {statusQ.data?.configured && (
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3">
            <div>
              <label className="label" htmlFor="bh-test-eid">Test Candidate EID</label>
              <input id="bh-test-eid" className="field w-36" value={testEid} onChange={(e) => setTestEid(e.target.value)} placeholder="800004" />
            </div>
            <button type="button" className="btn btn-primary" disabled={testing} onClick={() => void runTest(true)}>
              {testing ? "Testing…" : "Test lookup"}
            </button>
            <button type="button" className="btn btn-secondary" disabled={testing} onClick={() => void runTest(false)}>
              Test connection
            </button>
            <button type="button" className="btn btn-secondary ml-auto" disabled={syncNow.isPending} onClick={() => { setSyncMsg(null); syncNow.mutate(); }}>
              {syncNow.isPending ? "Running sync…" : "Run sync now"}
            </button>
          </div>
        )}

        {syncNow.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(syncNow.error)}</p>}
        {syncMsg && <p role="status" className="text-sm font-semibold text-emerald-800">{syncMsg}</p>}
        {result && (
          <div role="status" className={`rounded-lg border p-3 text-sm ${result.ok ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-red-300 bg-red-50 text-red-900"}`}>
            <p className="font-semibold">{result.message}</p>
            {result.candidate && (
              <p className="mt-1 text-xs">
                EID {result.candidate.eid} · {result.candidate.first_name} {result.candidate.last_name}
                {result.candidate.bullhorn_status ? ` · Status: ${result.candidate.bullhorn_status}` : ""}
                {result.candidate.onboarding_status ? ` · Onboarding: ${result.candidate.onboarding_status}` : ""}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
