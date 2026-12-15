import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { listsApi, type ReasonRow } from "@/data/lists";
import { validateReasonChoice } from "@/setup/docRulesLogic";

const REASON_LISTS = [
  { key: "decline", label: "Decline an eval" },
  { key: "cancel", label: "Cancel an eval" },
  { key: "propose", label: "Propose a new time" },
  { key: "eval_feedback", label: "Eval feedback" },
  { key: "file_remove", label: "Remove a file" },
] as const;

/** Reason lists setup page (Spec 14 A5: SET-60..SET-63, A6). Admin only. */
export function ReasonListsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["l-reasons"], queryFn: listsApi.reasons });

  const [tab, setTab] = useState<string>("decline");
  const [newLabel, setNewLabel] = useState("");
  const [newDetail, setNewDetail] = useState(false);
  const [newOrder, setNewOrder] = useState("100");
  const [addErr, setAddErr] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { label: string; needs_text: boolean; sort_order: string }>>({});
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const allReasons = q.data ?? [];
  const listReasons = useMemo(() => allReasons.filter((r) => r.list === tab), [allReasons, tab]);
  const activeInList = listReasons.filter((r) => r.active).length;

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["l-reasons"] });
    void qc.invalidateQueries({ queryKey: ["file-reasons"] });
  };

  const addMut = useMutation({
    mutationFn: () =>
      listsApi.addReason({
        list: tab,
        label: newLabel,
        needs_text: newDetail,
        sort_order: Number(newOrder) || 100,
      }),
    onSuccess: () => {
      setNewLabel("");
      setNewDetail(false);
      setNewOrder("100");
      setAddErr(null);
      setToast("Choice added");
      invalidate();
    },
    onError: (e) => setAddErr(plainMessage(e)),
  });

  const saveMut = useMutation({
    mutationFn: (v: { id: string; label: string; needs_text: boolean; sort_order: number }) =>
      listsApi.updateReason(v.id, v),
    onSuccess: (_d, vars) => {
      setDrafts((p) => {
        const c = { ...p };
        delete c[vars.id];
        return c;
      });
      setRowErr(null);
      setToast("Saved");
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const toggleMut = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => listsApi.toggleReason(v.id, v.active),
    onSuccess: (_d, vars) => {
      setRowErr(null);
      setToast(vars.active ? "Turned on" : "Turned off");
      invalidate();
    },
    onError: (e) => setRowErr(plainMessage(e)),
  });

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...listReasons]
      .filter((r) => (showOff || r.active) && (!term || r.label.toLowerCase().includes(term)))
      .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label));
  }, [listReasons, showOff, search]);

  const handleToggle = (r: ReasonRow) => {
    setRowErr(null);
    if (r.active && activeInList <= 1) {
      if (tab === "file_remove") {
        const ok = window.confirm(
          "Turning off the last Remove a file choice will hide Remove file and Replace file everywhere until at least one choice is turned back on. Continue?",
        );
        if (!ok) return;
      } else {
        setRowErr("At least one choice must stay active in this list.");
        return;
      }
    }
    toggleMut.mutate({ id: r.id, active: !r.active });
  };

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        The choices people pick instead of typing notes. Candidate notes belong in Bullhorn.{" "}
        <strong>Asks for detail</strong> shows a short text box (200 characters max), for choices like Other or Needs
        retraining. Turn a choice off to retire it. Past records keep their wording.
      </p>

      {/* 5 fixed list tabs (SET-60, A6) */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Reason lists">
        {REASON_LISTS.map((l) => (
          <button
            key={l.key}
            type="button"
            role="tab"
            aria-selected={tab === l.key}
            className={`btn ${tab === l.key ? "btn-primary" : "btn-secondary"}`}
            onClick={() => {
              setTab(l.key);
              setAddErr(null);
              setRowErr(null);
              setToast(null);
            }}
          >
            {l.label}
          </button>
        ))}
      </div>

      {tab === "file_remove" && (
        <p className="text-xs text-slate-600">
          Note: Remove file and Replace file are only offered on Training records when this list has at least one active
          choice.
        </p>
      )}

      {/* Add card */}
      <form
        className="card flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const err = validateReasonChoice(newLabel, tab, allReasons);
          if (err) {
            setAddErr(err);
            return;
          }
          setAddErr(null);
          addMut.mutate();
        }}
        noValidate
      >
        <div className="min-w-64 flex-1 max-w-md">
          <label className="label" htmlFor="rl-choice">Choice *</label>
          <input
            id="rl-choice"
            maxLength={80}
            placeholder="No ; or : characters"
            className="field"
            value={newLabel}
            onChange={(e) => {
              setNewLabel(e.target.value);
              setAddErr(null);
            }}
          />
        </div>
        <div className="w-24">
          <label className="label" htmlFor="rl-order">Order</label>
          <input id="rl-order" type="number" className="field" value={newOrder} onChange={(e) => setNewOrder(e.target.value)} />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" className="h-4 w-4" checked={newDetail} onChange={(e) => setNewDetail(e.target.checked)} />
          Asks for detail
        </label>
        <button type="submit" className="btn btn-primary" disabled={addMut.isPending}>
          {addMut.isPending ? "Adding…" : "Add choice"}
        </button>
        {addErr && <p role="alert" className="w-full text-sm font-semibold text-red-800">{addErr}</p>}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <input type="search" aria-label="Search choices" className="field w-64" placeholder="Search choices…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" className="h-4 w-4" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
            Show turned off
          </label>
        </div>
        <div className="flex items-center gap-3">
          {toast && <span role="status" className="badge badge-ok">{toast}</span>}
          <span className="text-sm font-medium text-slate-700">
            {visible.length} shown · {activeInList} active
          </span>
        </div>
      </div>

      {(q.error || rowErr) && (
        <p role="alert" className="text-sm font-semibold text-red-800">{rowErr ?? plainMessage(q.error)}</p>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Reason choices</caption>
          <thead className="bg-slate-100 text-xs text-slate-700">
            <tr>
              <th className="p-2.5">Choice</th>
              <th className="p-2.5 w-36">Asks for detail</th>
              <th className="p-2.5 w-24">Order</th>
              <th className="p-2.5 w-20">Active</th>
              <th className="p-2.5 w-24">Save</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-4 text-center text-slate-600">No choices in this list.</td>
              </tr>
            ) : (
              visible.map((r) => {
                const d = drafts[r.id] ?? { label: r.label, needs_text: r.needs_text, sort_order: String(r.sort_order) };
                const dirty =
                  d.label !== r.label || d.needs_text !== r.needs_text || d.sort_order !== String(r.sort_order);

                return (
                  <tr key={r.id} className={r.active ? "" : "bg-slate-50 text-slate-500 opacity-75"}>
                    <td className="p-2">
                      <input
                        aria-label={`Choice text for ${r.label}`}
                        maxLength={80}
                        className="field min-h-9 h-9 text-sm"
                        value={d.label}
                        onChange={(e) => setDrafts((p) => ({ ...p, [r.id]: { ...d, label: e.target.value } }))}
                      />
                    </td>
                    <td className="p-2">
                      <select
                        aria-label={`Asks for detail for ${r.label}`}
                        className="field min-h-9 h-9 text-xs"
                        value={d.needs_text ? "yes" : "no"}
                        onChange={(e) => setDrafts((p) => ({ ...p, [r.id]: { ...d, needs_text: e.target.value === "yes" } }))}
                      >
                        <option value="no">No</option>
                        <option value="yes">Yes</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        aria-label={`Order for ${r.label}`}
                        className="field min-h-9 h-9 w-20 text-sm"
                        value={d.sort_order}
                        onChange={(e) => setDrafts((p) => ({ ...p, [r.id]: { ...d, sort_order: e.target.value } }))}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        aria-label={`${r.label} active`}
                        checked={r.active}
                        disabled={toggleMut.isPending}
                        onChange={() => handleToggle(r)}
                      />
                    </td>
                    <td className="p-2">
                      <button
                        type="button"
                        className={`btn min-h-9 h-9 px-3 text-xs ${dirty ? "btn-primary" : "btn-secondary opacity-50"}`}
                        disabled={!dirty || saveMut.isPending}
                        onClick={() => {
                          const err = validateReasonChoice(d.label, r.list, allReasons, r.id);
                          if (err) {
                            setRowErr(err);
                            return;
                          }
                          saveMut.mutate({
                            id: r.id,
                            label: d.label,
                            needs_text: d.needs_text,
                            sort_order: Number(d.sort_order) || 100,
                          });
                        }}
                      >
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
