/**
 * Bullhorn candidate lookup slot (Add Employee Spec, Part B).
 *
 * Currently returns "not_connected" so Step 1 behaves as manual entry (section A2).
 * When the Bullhorn phase is connected, these functions will call:
 *   GET /api/bullhorn/candidate/:id
 *   GET /api/bullhorn/search?name=...
 * without requiring any layout changes in DetailsStep.
 */

export interface BullhornCandidate {
  eid: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
}

export type CandidateLookupResult =
  | { status: "not_connected" }
  | { status: "found"; candidate: BullhornCandidate }
  | { status: "not_found" }
  | { status: "error"; message: string };

export type CandidateSearchResult =
  | { status: "not_connected" }
  | { status: "ok"; candidates: BullhornCandidate[] }
  | { status: "error"; message: string };

export async function lookupCandidate(_eid: string): Promise<CandidateLookupResult> {
  return { status: "not_connected" };
}

export async function searchCandidates(_name: string): Promise<CandidateSearchResult> {
  return { status: "not_connected" };
}
