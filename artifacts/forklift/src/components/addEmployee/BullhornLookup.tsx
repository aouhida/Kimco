import { useEffect, useState } from "react";
import { lookupCandidate, searchCandidates, type BullhornCandidate } from "@/lib/bullhornLookup";

interface Props {
  eid: string;
  blockedByDuplicate: boolean;
  isClient: boolean;
  onConfirmCandidate: (c: BullhornCandidate) => void;
}

/**
 * Bullhorn lookup slot (Part B):
 * Calls lookupCandidate(eid) / searchCandidates(name).
 * When Bullhorn is not connected, stays silent so DetailsStep works as manual entry (section A2).
 * When Bullhorn is connected, renders confirmation card & name search with no layout changes needed.
 */
export function BullhornLookup({ eid, blockedByDuplicate, isClient, onConfirmCandidate }: Props) {
  const [connected, setConnected] = useState(false);
  const [candidate, setCandidate] = useState<BullhornCandidate | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [nameQuery, setNameQuery] = useState("");
  const [results, setResults] = useState<BullhornCandidate[]>([]);

  useEffect(() => {
    setCandidate(null);
    setStatusMsg(null);
    if (blockedByDuplicate || eid.length < 4) return undefined;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const res = await lookupCandidate(eid);
      if (cancelled) return;
      if (res.status === "not_connected") {
        setConnected(false);
        return;
      }
      setConnected(true);
      if (res.status === "found") setCandidate(res.candidate);
      else if (res.status === "not_found") setStatusMsg("Not found in Bullhorn.");
      else if (res.status === "error") setStatusMsg(res.message);
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [eid, blockedByDuplicate]);

  if (!connected) return null;

  const runSearch = async () => {
    const res = await searchCandidates(nameQuery.trim());
    if (res.status === "ok") setResults(res.candidates.slice(0, 20));
    else if (res.status === "error") setStatusMsg(res.message);
  };

  return (
    <div className="space-y-2 rounded-lg border border-navy-200 bg-navy-50/50 p-3 text-sm">
      {candidate && (
        <div className="space-y-2">
          <p className="font-semibold text-navy-900">
            Bullhorn match: {candidate.first_name} {candidate.last_name}
          </p>
          {!isClient && (candidate.email || candidate.phone || candidate.mobile) && (
            <p className="text-xs text-slate-700">
              {[candidate.email, candidate.phone, candidate.mobile].filter(Boolean).join(" · ")}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary min-h-9 h-9 px-3 text-xs"
            onClick={() => onConfirmCandidate(candidate)}
          >
            Use these details
          </button>
        </div>
      )}

      {statusMsg && <p className="text-xs text-slate-700">{statusMsg}</p>}

      <div>
        <button
          type="button"
          className="text-xs font-semibold text-navy-700 underline"
          onClick={() => setSearchOpen((o) => !o)}
        >
          {searchOpen ? "Hide Bullhorn name search" : "Search Bullhorn by name"}
        </button>
        {searchOpen && (
          <div className="mt-2 space-y-2">
            <div className="flex gap-2">
              <input
                type="search"
                className="field min-h-9 h-9 text-sm"
                placeholder="Candidate name…"
                value={nameQuery}
                onChange={(e) => setNameQuery(e.target.value)}
              />
              <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={() => void runSearch()}>
                Search
              </button>
            </div>
            {results.length > 0 && (
              <ul className="max-h-48 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 bg-white">
                {results.map((c) => (
                  <li key={c.eid}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between p-2 text-left text-xs hover:bg-slate-50"
                      onClick={() => {
                        onConfirmCandidate(c);
                        setSearchOpen(false);
                      }}
                    >
                      <span className="font-semibold">{c.first_name} {c.last_name}</span>
                      <span className="font-mono text-slate-600">{c.eid}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
