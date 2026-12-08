import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { listsApi, type AppSettings } from "@/data/lists";

const ROLES = ["staff", "evaluator", "client"] as const;

export function SettingsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["app-settings"], queryFn: listsApi.settings });
  const [form, setForm] = useState<AppSettings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => { if (q.data && !form) setForm(q.data); }, [q.data, form]);

  const save = useMutation({
    mutationFn: async () => { if (!form) return; const { id: _, ...patch } = form; await listsApi.saveSettings(patch); },
    onSuccess: () => { setSaved(true); void qc.invalidateQueries({ queryKey: ["app-settings"] }); void qc.invalidateQueries({ queryKey: ["eval-options"] }); },
  });

  const upload = useMutation({
    mutationFn: async (f: File) => { const path = await listsApi.uploadLogo(f); await listsApi.saveSettings({ logo_path: path }); return path; },
    onSuccess: (path) => { setForm((s) => (s ? { ...s, logo_path: path } : s)); void qc.invalidateQueries({ queryKey: ["app-settings"] }); },
  });

  if (q.isLoading || !form) return <p role="status">Loading settings…</p>;
  if (q.error) return <p role="alert" className="font-semibold text-red-800">{plainMessage(q.error)}</p>;

  const permKeys = [...new Set(ROLES.flatMap((r) => Object.keys(form.role_perms?.[r] ?? {})))].sort();
  const setPerm = (role: string, key: string, val: number) => {
    setSaved(false);
    setForm((s) => s ? { ...s, role_perms: { ...(s.role_perms ?? {}), [role]: { ...(s.role_perms?.[role] ?? {}), [key]: val } } } : s);
  };

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); setSaved(false); save.mutate(); }}>
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Certification and override defaults</h2>
        <p className="text-sm text-slate-600">Accounts can override these on the Accounts and locations screen.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><label className="label" htmlFor="s-term">Cert term (years, 1–10)</label><input id="s-term" type="number" min={1} max={10} className="field" value={form.cert_term_years} onChange={(e) => setForm({ ...form, cert_term_years: Number(e.target.value) })} /></div>
          <div><label className="label" htmlFor="s-alert">Expiry alert (days, 1–365)</label><input id="s-alert" type="number" min={1} max={365} className="field" value={form.alert_days} onChange={(e) => setForm({ ...form, alert_days: Number(e.target.value) })} /></div>
          <div><label className="label" htmlFor="s-lines">Max lines per badge (1–12)</label><input id="s-lines" type="number" min={1} max={12} className="field" value={form.max_card_lines} onChange={(e) => setForm({ ...form, max_card_lines: Number(e.target.value) })} /></div>
          <div><label className="label" htmlFor="s-scan">Scan-later overdue (days, 0–30)</label><input id="s-scan" type="number" min={0} max={30} className="field" value={form.scan_due_days} onChange={(e) => setForm({ ...form, scan_due_days: Number(e.target.value) })} /></div>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={form.override_enabled} onChange={(e) => setForm({ ...form, override_enabled: e.target.checked })} />Allow Certifiers to request eval overrides</label>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Badge defaults and logo</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="s-title">Card title</label><input id="s-title" required className="field" value={form.card_title} onChange={(e) => setForm({ ...form, card_title: e.target.value })} /></div>
          <div><label className="label" htmlFor="s-auth">Issuing authority</label><input id="s-auth" required className="field" value={form.issuing_authority} onChange={(e) => setForm({ ...form, issuing_authority: e.target.value })} /></div>
        </div>
        <div><label className="label" htmlFor="s-legal">Authorization statement</label><textarea id="s-legal" required rows={3} className="field" value={form.card_legal_text} onChange={(e) => setForm({ ...form, card_legal_text: e.target.value })} /></div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="btn btn-secondary cursor-pointer">Upload default logo (PNG/JPG)<input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); }} /></label>
          <span className="text-sm text-slate-600">{form.logo_path ? `Current: ${form.logo_path}` : "No logo uploaded"}</span>
        </div>
        {upload.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(upload.error)}</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Password rules</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="s-pe">Expire after (days, 0 = never)</label><input id="s-pe" type="number" min={0} max={730} className="field" value={form.pw_expire_days} onChange={(e) => setForm({ ...form, pw_expire_days: Number(e.target.value) })} /></div>
          <div><label className="label" htmlFor="s-pw">Warn before expiry (days)</label><input id="s-pw" type="number" min={0} max={60} className="field" value={form.pw_warn_days} onChange={(e) => setForm({ ...form, pw_warn_days: Number(e.target.value) })} /></div>
          <div><label className="label" htmlFor="s-ph">Remember last passwords (1–24)</label><input id="s-ph" type="number" min={1} max={24} className="field" value={form.pw_history} onChange={(e) => setForm({ ...form, pw_history: Number(e.target.value) })} /></div>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Roles and permissions grid</h2>
        <p className="text-sm text-slate-600">0 = Off, 1 = View / Use, 2 = Edit / Full. Admin always has full access.</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr className="border-b border-slate-200"><th className="py-2 pr-3">Permission</th>{ROLES.map((r) => <th key={r} className="py-2 px-2 capitalize">{r}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{permKeys.map((k) => (
            <tr key={k}><td className="py-1.5 pr-3 font-medium">{k}</td>{ROLES.map((r) => (
              <td key={r} className="py-1.5 px-2"><select aria-label={`${r} ${k}`} className="field w-24" value={form.role_perms?.[r]?.[k] ?? 0} onChange={(e) => setPerm(r, k, Number(e.target.value))}>
                <option value={0}>Off (0)</option><option value={1}>On (1)</option><option value={2}>Full (2)</option>
              </select></td>))}</tr>))}</tbody>
        </table></div>
      </section>

      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={save.isPending}>Save settings</button>
        {saved && <span role="status" className="text-sm font-semibold text-emerald-800">Settings saved.</span>}
        {save.error && <span role="alert" className="text-sm font-semibold text-red-800">{plainMessage(save.error)}</span>}
      </div>
    </form>
  );
}
