import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { IconX } from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import { setupApi, type Account } from "@/data/setup";

interface Props {
  account: Account;
  allAccounts: Account[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Slide-over Account Detail Drawer (Spec 13 A8, R-300..R-305). Preserves table scroll position. */
export function AccountDetailPanel({ account, allAccounts, onClose, onSaved }: Props) {
  const qc = useQueryClient();
  const [name, setName] = useState(account.name);
  const [code, setCode] = useState(account.code);
  const [active, setActive] = useState(account.active);
  const [term, setTerm] = useState(account.cert_term_years?.toString() ?? "");
  const [alertDays, setAlertDays] = useState(account.alert_days?.toString() ?? "");
  const [maxLines, setMaxLines] = useState(account.max_card_lines?.toString() ?? "");
  const [cardTitle, setCardTitle] = useState(account.card_title ?? "");
  const [cardLegal, setCardLegal] = useState(account.card_legal_text ?? "");
  const [copyRulesFrom, setCopyRulesFrom] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Account name is required.");
      if (!/^[A-Za-z0-9]{2,8}$/.test(code.trim())) {
        throw new Error("Account code must be 2 to 8 letters or numbers.");
      }
      await setupApi.updateAccount(account.id, {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        active,
        cert_term_years: term ? Number(term) : null,
        alert_days: alertDays ? Number(alertDays) : null,
        max_card_lines: maxLines ? Number(maxLines) : null,
        card_title: cardTitle.trim() || null,
        card_legal_text: cardLegal.trim() || null,
      });
      if (copyRulesFrom) {
        await setupApi.seedAccountDocRules(account.id, copyRulesFrom === "__optional__" ? null : copyRulesFrom);
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["setup-accounts"] });
      void qc.invalidateQueries({ queryKey: ["doc-rules"] });
      onSaved(`Saved account settings for ${name.trim()}.`);
      onClose();
    },
  });

  const otherAccounts = allAccounts.filter((a) => a.id !== account.id && a.active);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]" role="dialog" aria-modal="true" aria-label={`Account settings for ${account.name}`}>
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-navy-900 px-5 py-4 text-white">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-navy-200">Account settings</p>
            <h3 className="text-lg font-bold">{account.name}</h3>
            <p className="mt-0.5 text-xs text-navy-100">Leave any override empty to inherit the Kimco-wide default.</p>
          </div>
          <button
            type="button"
            aria-label="Close account settings"
            className="rounded-lg p-1.5 text-navy-100 hover:bg-white/10 hover:text-white"
            onClick={onClose}
          >
            <IconX size={20} />
          </button>
        </div>

        <form
          className="flex flex-1 flex-col overflow-y-auto"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="flex-1 space-y-5 p-5">
            {/* Identity */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Identity & status</h4>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="label text-xs" htmlFor="ad-name">Account name *</label>
                  <input id="ad-name" required className="field" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className="label text-xs" htmlFor="ad-code">Code *</label>
                  <input id="ad-code" required maxLength={8} className="field uppercase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
                </div>
              </div>
              <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800">
                <input type="checkbox" className="h-4 w-4" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Account active
              </label>
            </div>

            {/* Certification & badge overrides */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Certification & badge overrides</h4>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label text-xs" htmlFor="ad-term">Term (years)</label>
                  <input id="ad-term" className="field" inputMode="numeric" placeholder="Default" value={term} onChange={(e) => setTerm(e.target.value.replace(/\D/g, ""))} />
                </div>
                <div>
                  <label className="label text-xs" htmlFor="ad-alert">Alert days</label>
                  <input id="ad-alert" className="field" inputMode="numeric" placeholder="Default" value={alertDays} onChange={(e) => setAlertDays(e.target.value.replace(/\D/g, ""))} />
                </div>
                <div>
                  <label className="label text-xs" htmlFor="ad-lines">Max card lines</label>
                  <input id="ad-lines" className="field" inputMode="numeric" placeholder="Default" value={maxLines} onChange={(e) => setMaxLines(e.target.value.replace(/\D/g, ""))} />
                </div>
              </div>
              <div>
                <label className="label text-xs" htmlFor="ad-title">Badge card title</label>
                <input id="ad-title" className="field" placeholder="Kimco default" value={cardTitle} onChange={(e) => setCardTitle(e.target.value)} />
              </div>
              <div>
                <label className="label text-xs" htmlFor="ad-legal">Badge card statement</label>
                <textarea id="ad-legal" className="field min-h-24" placeholder="Kimco default" value={cardLegal} onChange={(e) => setCardLegal(e.target.value)} />
              </div>
            </div>

            {/* Document rules helper */}
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Document rules quick-seed</h4>
              <label className="label text-xs" htmlFor="ad-rules">Fill unset document rules from</label>
              <select id="ad-rules" className="field" value={copyRulesFrom} onChange={(e) => setCopyRulesFrom(e.target.value)}>
                <option value="">Do not change document rules</option>
                <option value="__optional__">Start every unset type on Optional</option>
                {otherAccounts.map((a) => (
                  <option key={a.id} value={a.id}>Copy rules from {a.name}</option>
                ))}
              </select>
            </div>

            {save.error && (
              <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
                {plainMessage(save.error)}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
