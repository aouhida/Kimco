import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { setupApi, type Account } from "@/data/setup";

interface Props {
  account: Account;
  allAccounts: Account[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Account Detail Panel (Spec 13 A8, R-300..R-305). Opened by clicking any account name. */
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
    <section className="card space-y-4 border-navy-300 bg-navy-50/30" aria-label={`Account settings for ${account.name}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">Account detail: {account.name}</h3>
          <p className="text-xs text-slate-600">Leave any override empty to use the Kimco-wide default.</p>
        </div>
        <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={onClose}>
          Close
        </button>
      </div>

      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div>
          <label className="label" htmlFor="ad-name">Account name *</label>
          <input id="ad-name" required className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="ad-code">Code (2–8 chars) *</label>
          <input id="ad-code" required maxLength={8} className="field uppercase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </div>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <input type="checkbox" className="h-5 w-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Account active
          </label>
        </div>

        <div>
          <label className="label" htmlFor="ad-term">Certification term (years)</label>
          <input id="ad-term" className="field" inputMode="numeric" placeholder="Kimco default" value={term} onChange={(e) => setTerm(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div>
          <label className="label" htmlFor="ad-alert">Alert days before expiry</label>
          <input id="ad-alert" className="field" inputMode="numeric" placeholder="Kimco default" value={alertDays} onChange={(e) => setAlertDays(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div>
          <label className="label" htmlFor="ad-lines">Most lines on a badge card</label>
          <input id="ad-lines" className="field" inputMode="numeric" placeholder="Kimco default" value={maxLines} onChange={(e) => setMaxLines(e.target.value.replace(/\D/g, ""))} />
        </div>

        <div className="sm:col-span-3">
          <label className="label" htmlFor="ad-title">Badge card title</label>
          <input id="ad-title" className="field" placeholder="Kimco default" value={cardTitle} onChange={(e) => setCardTitle(e.target.value)} />
        </div>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="ad-legal">Badge card statement</label>
          <textarea id="ad-legal" className="field min-h-20" placeholder="Kimco default" value={cardLegal} onChange={(e) => setCardLegal(e.target.value)} />
        </div>

        <div className="sm:col-span-2">
          <label className="label" htmlFor="ad-rules">Seed missing document rules from (optional)</label>
          <select id="ad-rules" className="field" value={copyRulesFrom} onChange={(e) => setCopyRulesFrom(e.target.value)}>
            <option value="">Do not change document rules</option>
            <option value="__optional__">Start every unset type on Optional</option>
            {otherAccounts.map((a) => (
              <option key={a.id} value={a.id}>Copy rules from {a.name}</option>
            ))}
          </select>
        </div>

        <div className="flex items-end gap-2 sm:col-span-3">
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save account settings"}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
        </div>
        {save.error && (
          <p role="alert" className="sm:col-span-3 text-sm font-semibold text-red-800">
            {plainMessage(save.error)}
          </p>
        )}
      </form>
    </section>
  );
}
