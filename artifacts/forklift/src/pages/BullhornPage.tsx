import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getBullhornStatus, testBullhornConnection, type BullhornCandidate } from "@/lib/bullhornLookup";
import { plainMessage } from "@/lib/errors";

export function BullhornPage() {
  const statusQ = useQuery({ queryKey: ["bullhorn-status"], queryFn: getBullhornStatus });
  const [testEid, setTestEid] = useState("800004");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; candidate?: BullhornCandidate | null } | null>(null);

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
    <div className="space-y-4 max-w-2xl">
      <div className="card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Bullhorn connection (read-only)</h2>
          {statusQ.data && (
            <span className={`badge ${statusQ.data.configured ? "badge-ok" : "badge-warn"}`}>
              {statusQ.data.configured ? "Secrets configured" : "Secrets missing"}
            </span>
          )}
        </div>

        <p className="text-sm text-slate-700">
          When adding a new employee, entering a Bullhorn EID looks up the candidate on the server and fills in First Name and Last Name automatically. This connection is strictly read-only — it never writes to Bullhorn.
        </p>

        {statusQ.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(statusQ.error)}</p>}

        {statusQ.data && !statusQ.data.configured && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 space-y-1">
            <p className="font-semibold">Add these keys in Replit Secrets, then restart the app:</p>
            <ul className="list-disc pl-5 font-mono text-xs">
              {statusQ.data.missingKeys.map((k) => <li key={k}>{k}</li>)}
            </ul>
          </div>
        )}

        {statusQ.data?.configured && (
          <div className="space-y-3 border-t border-slate-200 pt-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="label" htmlFor="bh-test-eid">Test Candidate EID</label>
                <input id="bh-test-eid" className="field w-40" value={testEid} onChange={(e) => setTestEid(e.target.value)} placeholder="800004" />
              </div>
              <button type="button" className="btn btn-primary" disabled={testing} onClick={() => void runTest(true)}>
                {testing ? "Testing…" : "Test lookup"}
              </button>
              <button type="button" className="btn btn-secondary" disabled={testing} onClick={() => void runTest(false)}>
                Test connection only
              </button>
            </div>

            {statusQ.data.lastCheckedAt && (
              <p className="text-xs text-slate-600">Last checked: {new Date(statusQ.data.lastCheckedAt).toLocaleString()}</p>
            )}
            {statusQ.data.lastError && !result && (
              <p role="alert" className="text-xs font-semibold text-red-800">Last error: {statusQ.data.lastError}</p>
            )}
          </div>
        )}

        {result && (
          <div role="status" className={`rounded-lg border p-3 text-sm ${result.ok ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-red-300 bg-red-50 text-red-900"}`}>
            <p className="font-semibold">{result.message}</p>
            {result.candidate && (
              <p className="mt-1 text-xs">
                EID {result.candidate.eid} · {result.candidate.first_name} {result.candidate.last_name}
                {result.candidate.bullhorn_status ? ` · Status: ${result.candidate.bullhorn_status}` : ""}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
