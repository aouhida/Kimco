import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { plainMessage } from "@/lib/errors";
import type { FollowUpItemKey, FollowUpRow } from "@/dashboard/dashboardMath";

interface Props {
  title: string;
  rows: FollowUpRow[];
  totalOpenPeople: number;
  windowDays: number | null;
  onWindowChange: (days: number | null) => void;
  defaultOpenEvaluatorId?: string | null;
  showGroup: boolean;
  isLoading: boolean;
  error: unknown;
}

const ITEM_LABELS: Record<FollowUpItemKey, string> = {
  all: "Anything open",
  photo: "Missing photo",
  test: "Missing required test",
  scan: "Test scan owed",
  print: "Badge not printed",
};

export function FollowUpsCard({
  title, rows, totalOpenPeople, windowDays, onWindowChange, defaultOpenEvaluatorId, showGroup, isLoading, error,
}: Props) {
  const [picked, setPicked] = useState<{ evaluatorId: string; item: FollowUpItemKey } | null>(
    defaultOpenEvaluatorId ? { evaluatorId: defaultOpenEvaluatorId, item: "all" } : null
  );

  useEffect(() => {
    if (defaultOpenEvaluatorId && !picked) {
      setPicked({ evaluatorId: defaultOpenEvaluatorId, item: "all" });
    }
  }, [defaultOpenEvaluatorId, picked]);

  const selectedRow = picked ? rows.find((r) => r.evaluatorId === picked.evaluatorId) ?? null : null;
  const filteredPeople = selectedRow
    ? selectedRow.people.filter((fp) => {
        if (picked!.item === "all") return true;
        if (picked!.item === "photo") return fp.missingPhoto;
        if (picked!.item === "test") return fp.missingTest;
        if (picked!.item === "scan") return fp.scanOwed;
        return fp.badgeNotPrinted;
      })
    : [];

  return (
    <section className="no-print card space-y-3" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-bold text-slate-900">{title}</h2>
          <span className={`badge ${totalOpenPeople > 0 ? "badge-warn" : "badge-ok"}`}>{totalOpenPeople}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <label htmlFor="fu-win" className="sr-only">Evaluated window</label>
          <select id="fu-win" className="field w-auto text-sm" value={windowDays === null ? "any" : String(windowDays)}
            onChange={(e) => onWindowChange(e.target.value === "any" ? null : Number(e.target.value))}>
            <option value="7">Evaluated in last 7 days</option>
            <option value="30">Evaluated in last 30 days</option>
            <option value="90">Evaluated in last 90 days</option>
            <option value="any">Any time</option>
          </select>
          <span>Each person counts toward the certifier on their most recent eval.</span>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-24 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-600">No one evaluated in this window.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-2 pr-3">Certifier</th>
                  <th className="py-2 px-2 text-right">Evaluated</th>
                  <th className="py-2 px-2 text-right">Missing photo</th>
                  <th className="py-2 px-2 text-right">Missing required test</th>
                  <th className="py-2 px-2 text-right">Test scan owed</th>
                  <th className="py-2 pl-2 text-right">Badge not printed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const isSel = picked?.evaluatorId === r.evaluatorId;
                  const cell = (n: number, item: FollowUpItemKey) =>
                    n === 0 ? <span className="text-slate-400">0</span> : (
                      <button type="button" onClick={() => setPicked({ evaluatorId: r.evaluatorId, item })}
                        className="font-semibold text-navy-800 underline hover:text-navy-900">{n}</button>
                    );
                  return (
                    <tr key={r.evaluatorId} className={isSel ? "bg-sky-50" : ""}>
                      <td className="py-2 pr-3">
                        <button type="button" onClick={() => setPicked({ evaluatorId: r.evaluatorId, item: "all" })}
                          className="font-semibold text-navy-800 hover:underline">
                          {r.evaluatorName}{r.isMe ? " (me)" : ""}
                        </button>
                      </td>
                      <td className="py-2 px-2 text-right">{r.evaluated}</td>
                      <td className="py-2 px-2 text-right">{cell(r.missingPhoto, "photo")}</td>
                      <td className="py-2 px-2 text-right">{cell(r.missingTest, "test")}</td>
                      <td className="py-2 px-2 text-right">{cell(r.scanOwed, "scan")}</td>
                      <td className="py-2 pl-2 text-right">{cell(r.badgeNotPrinted, "print")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 pt-3">
            {!selectedRow ? (
              <p className="text-sm text-slate-600">Click a certifier or a number to see the names.</p>
            ) : (
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {selectedRow.evaluatorName} · {ITEM_LABELS[picked!.item]} · {filteredPeople.length} {filteredPeople.length === 1 ? "person" : "people"}
                </h3>
                {filteredPeople.length === 0 ? (
                  <p className="text-sm text-slate-600">Nothing open. Nice.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {filteredPeople.slice(0, 50).map((fp) => (
                      <li key={fp.person.employee_id}>
                        <Link to={`/employees?eid=${fp.person.bullhorn_id}`}
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 hover:bg-slate-50">
                          <span className="font-semibold text-navy-800">{fp.person.first_name} {fp.person.last_name}</span>
                          <span className="text-slate-600">{fp.person.building ?? "—"}{showGroup && fp.person.campus ? ` (${fp.person.campus})` : ""}</span>
                          <span className="text-xs text-slate-500">Eval {fp.evalDate}</span>
                          <span className="ml-auto flex flex-wrap gap-1">
                            {fp.openTags.map((t) => <span key={t} className="badge badge-warn text-[11px]">{t}</span>)}
                          </span>
                        </Link>
                      </li>
                    ))}
                    {filteredPeople.length > 50 && <li className="py-1.5 text-xs font-semibold text-slate-600">+{filteredPeople.length - 50} more</li>}
                  </ul>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
