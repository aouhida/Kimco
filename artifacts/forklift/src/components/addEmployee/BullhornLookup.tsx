import { useEffect, useRef, useState } from "react";
import { lookupCandidate, searchCandidates, type BullhornCandidate } from "@/lib/bullhornLookup";

interface Props {
  eid: string;
  blockedByDuplicate: boolean;
  isClient: boolean;
  onConfirmCandidate: (c: BullhornCandidate) => void;
}

/**
 * Bullhorn lookup slot (Part B / R-343 & R-344):
 * Automatically looks up the entered EID in Bullhorn and populates First Name & Last Name on match.
 * When Bullhorn is not configured, stays silent so DetailsStep works cleanly as manual entry.
 */
export function BullhornLookup({ eid, blockedByDuplicate, isClient, onConfirmCandidate }: Props) {
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [candidate, setCandidate] = useState<BullhornCandidate | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [nameQuery, setNameQuery] = useState("");
  const [results, setResults] = useState<BullhornCandidate[]>([]);
  const onConfirmRef = useRef(onConfirmCandidate);
  onConfirmRef.current = onConfirmCandidate;

  useEffect(() => {
    setCandidate(null);
    setStatusMsg(null);
    if (blockedByDuplicate || eid.length < 4) {
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const res = await lookupCandidate(eid);
      if (cancelled) return;
      setLoading(false);
      if (res.status === "not_connected") {
        setConnected(false);
        return;
      }
      setConnected(true);
      if (res.status === "found") {
        setCandidate(res.candidate);
        // Automatically populate First Name & Last Name into the form
        onConfirmRef.current(res.candidate);
      } else if (res.status === "not_found") {
        setStatusMsg("Not found in Bullhorn. You can still enter the name manually.");
      } else if (res.status === "error") {
        setStatusMsg(res.message);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [eid, blockedByDuplicate]);

  if (!connected && !loading) return null;

  const runSearch = async () => {
    setStatusMsg(null);
    const res = await searchCandidates(nameQuery.trim());
    if (res.status === "ok") {
      setResults(res.candidates.slice(0, 20));
      if (res.candidates.length === 0) setStatusMsg("No Bullhorn candidates matched that name.");
    } else if (res.status === "error") {
      setStatusMsg(res.message);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-navy-200 bg-navy-50/50 p-3 text-sm">
      {loading && <p className="text-xs font-medium text-slate-600">Looking up EID {eid} in Bullhorn…</p>}

      {!loading && candidate && (
        <div className="space-y-1">
          <p className="font-semibold text-emerald-900">
            Populated from Bullhorn: {candidate.first_name} {candidate.last_name}
          </p>
          {!isClient && (
            <div className="space-y-0.5 text-xs text-slate-700">
              {(candidate.email || candidate.phone || candidate.mobile) && (
                <p>{[candidate.email, candidate.phone, candidate.mobile].filter(Boolean).join(" · ")}</p>
              )}
              {(candidate.bullhorn_status || candidate.onboarding_status) && (
                <p>
                  {[
                    candidate.bullhorn_status ? `Status: ${candidate.bullhorn_status}` : null,
                    candidate.onboarding_status ? `Onboarding: ${candidate.onboarding_status}` : null,
                  ].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {!loading && statusMsg && <p className="text-xs text-slate-700">{statusMsg}</p>}

      {connected && (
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
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void runSearch(); } }}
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
                          onConfirmRef.current(c);
                          setCandidate(c);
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
      )}
    </div>
  );
}
