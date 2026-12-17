import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IconAdjustments,
  IconCheck,
  IconIdBadge2,
  IconLock,
  IconSearch,
  IconShieldLock,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import { listsApi, type AppSettings } from "@/data/lists";
import { badgesApi } from "@/data/badges";
import { DEFAULT_PERMS } from "@/auth/permissions";

const ROLES = [
  { key: "staff", label: "Staff" },
  { key: "evaluator", label: "Evaluator" },
  { key: "client", label: "Client" },
] as const;

type SettingsTab = "general" | "badge" | "passwords" | "permissions";

/** R-040: Always off for Client logins regardless of saved grid. */
const NEVER_FOR_CLIENT = new Set([
  "schedule",
  "calendar",
  "messages",
  "appt_notes",
  "kudos",
  "evals",
  "eval_correct",
]);

interface PermMeta {
  label: string;
  group: "Roster & Employees" | "Records, Scheduling & Evals" | "Badges & Certificates" | "Dashboard" | "Reports";
}

const PERM_META: Record<string, PermMeta> = {
  employees: { label: "Employees roster & profiles", group: "Roster & Employees" },
  add_employee: { label: "Add employee", group: "Roster & Employees" },
  import: { label: "Import roster", group: "Roster & Employees" },
  photo_upload: { label: "Upload badge photos", group: "Roster & Employees" },
  photos: { label: "View badge photos", group: "Roster & Employees" },
  combos_view: { label: "View equipment combos", group: "Roster & Employees" },

  tests: { label: "Training records", group: "Records, Scheduling & Evals" },
  test_scans: { label: "Open attached scans", group: "Records, Scheduling & Evals" },
  schedule: { label: "Schedule evals", group: "Records, Scheduling & Evals" },
  calendar: { label: "Eval calendar & inbox", group: "Records, Scheduling & Evals" },
  evals: { label: "Record today's evals", group: "Records, Scheduling & Evals" },
  eval_correct: { label: "Correct past evals", group: "Records, Scheduling & Evals" },
  eval_feedback: { label: "Eval feedback choices", group: "Records, Scheduling & Evals" },
  messages: { label: "Appointment messages", group: "Records, Scheduling & Evals" },
  appt_notes: { label: "Appointment notes", group: "Records, Scheduling & Evals" },
  kudos: { label: "Kudos & recognition", group: "Records, Scheduling & Evals" },

  badges: { label: "Badge printing", group: "Badges & Certificates" },
  certificate: { label: "View verification certificate", group: "Badges & Certificates" },
  certificate_print: { label: "Print verification certificate", group: "Badges & Certificates" },

  dashboard: { label: "Dashboard page", group: "Dashboard" },
  dash_kpi_active: { label: "KPI: Active operators", group: "Dashboard" },
  dash_kpi_current: { label: "KPI: Current", group: "Dashboard" },
  dash_kpi_due: { label: "KPI: Recert due", group: "Dashboard" },
  dash_kpi_nocert: { label: "KPI: No active certs", group: "Dashboard" },
  dash_kpi_expired: { label: "KPI: Expired", group: "Dashboard" },
  dash_kpi_test: { label: "KPI: Missing written test", group: "Dashboard" },
  dash_kpi_photo: { label: "KPI: Missing photo", group: "Dashboard" },
  dash_kpi_print: { label: "KPI: Ready to print", group: "Dashboard" },
  dash_recert_list: { label: "Card: Recert coming up", group: "Dashboard" },
  dash_activity: { label: "Card: Recent activity", group: "Dashboard" },
  dash_schedule: { label: "Card: Eval schedule", group: "Dashboard" },
  dash_my_day: { label: "Card: My day", group: "Dashboard" },
  dash_waiting: { label: "Card: Waiting on me", group: "Dashboard" },
  dash_ready: { label: "Card: Ready to schedule", group: "Dashboard" },
  dash_eval_results: { label: "Card: Evaluator results", group: "Dashboard" },
  dash_followups: { label: "Card: Follow-ups", group: "Dashboard" },

  report_certified: { label: "Report: Certified operators", group: "Reports" },
  report_due: { label: "Report: Due for recert", group: "Reports" },
  report_gaps: { label: "Report: Missing docs / gaps", group: "Reports" },
  report_activity: { label: "Report: Activity export", group: "Reports" },
};

const GROUP_ORDER = [
  "Roster & Employees",
  "Records, Scheduling & Evals",
  "Badges & Certificates",
  "Dashboard",
  "Reports",
  "Other",
] as const;

/** Redesigned Settings screen with 4 focused tabs, live logo/badge preview, and grouped permissions grid. Admin only. */
export function SettingsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["app-settings"], queryFn: listsApi.settings });

  const [tab, setTab] = useState<SettingsTab>("general");
  const [form, setForm] = useState<AppSettings | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [permSearch, setPermSearch] = useState("");
  const [permGroup, setPermGroup] = useState<string>("all");

  useEffect(() => {
    if (q.data && !form) setForm(q.data);
  }, [q.data, form]);

  // Live signed URL for the current logo in app-assets
  const logoQ = useQuery({
    queryKey: ["settings-logo", form?.logo_path],
    queryFn: () => badgesApi.signed("app-assets", form!.logo_path!),
    enabled: Boolean(form?.logo_path),
    staleTime: 60_000,
  });

  const isDirty = useMemo(() => {
    if (!q.data || !form) return false;
    return JSON.stringify(q.data) !== JSON.stringify(form);
  }, [q.data, form]);

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const { id: _, ...patch } = form;
      await listsApi.saveSettings(patch);
    },
    onSuccess: () => {
      setSavedBanner("Settings saved.");
      void qc.invalidateQueries({ queryKey: ["app-settings"] });
      void qc.invalidateQueries({ queryKey: ["eval-options"] });
    },
  });

  const upload = useMutation({
    mutationFn: async (f: File) => {
      const path = await listsApi.uploadLogo(f);
      await listsApi.saveSettings({ logo_path: path });
      return path;
    },
    onSuccess: (path) => {
      setForm((s) => (s ? { ...s, logo_path: path } : s));
      setSavedBanner("Default badge logo updated.");
      void qc.invalidateQueries({ queryKey: ["app-settings"] });
      void qc.invalidateQueries({ queryKey: ["settings-logo"] });
    },
  });

  // Collect all permission keys from defaults + saved role_perms
  const groupedPerms = useMemo(() => {
    const allKeys = new Set<string>([
      ...Object.keys(DEFAULT_PERMS.staff),
      ...ROLES.flatMap((r) => Object.keys(form?.role_perms?.[r.key] ?? {})),
    ]);
    const term = permSearch.trim().toLowerCase();
    const byGroup = new Map<string, { key: string; label: string }[]>();

    for (const key of allKeys) {
      const meta = PERM_META[key];
      const group = meta?.group ?? "Other";
      const label = meta?.label ?? key.replace(/_/g, " ");
      if (permGroup !== "all" && group !== permGroup) continue;
      if (term && !`${label} ${key} ${group}`.toLowerCase().includes(term)) continue;
      const list = byGroup.get(group) ?? [];
      list.push({ key, label });
      byGroup.set(group, list);
    }

    return GROUP_ORDER.filter((g) => byGroup.has(g)).map((group) => ({
      group,
      items: (byGroup.get(group) ?? []).sort((a, b) => a.label.localeCompare(b.label)),
    }));
  }, [form?.role_perms, permSearch, permGroup]);

  if (q.isLoading || !form) return <p role="status" className="text-sm text-slate-600">Loading settings…</p>;
  if (q.error) return <p role="alert" className="font-semibold text-red-800">{plainMessage(q.error)}</p>;

  const updateField = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSavedBanner(null);
    setForm((s) => (s ? { ...s, [key]: value } : s));
  };

  const getPermVal = (role: "staff" | "evaluator" | "client", key: string): number => {
    if (role === "client" && NEVER_FOR_CLIENT.has(key)) return 0;
    const savedVal = form.role_perms?.[role]?.[key];
    if (savedVal !== undefined) return Number(savedVal);
    return DEFAULT_PERMS[role][key] ?? 0;
  };

  const setPerm = (role: "staff" | "evaluator" | "client", key: string, val: number) => {
    setSavedBanner(null);
    setForm((s) =>
      s
        ? {
            ...s,
            role_perms: {
              ...(s.role_perms ?? {}),
              [role]: { ...(s.role_perms?.[role] ?? {}), [key]: val },
            },
          }
        : s,
    );
  };

  const handleDiscard = () => {
    if (q.data) setForm(q.data);
    setSavedBanner(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSavedBanner(null);
    save.mutate();
  };

  const TABS: { id: SettingsTab; label: string; Icon: typeof IconAdjustments }[] = [
    { id: "general", label: "General & overrides", Icon: IconAdjustments },
    { id: "badge", label: "Badge & logo", Icon: IconIdBadge2 },
    { id: "passwords", label: "Password policy", Icon: IconLock },
    { id: "permissions", label: "Roles & permissions", Icon: IconShieldLock },
  ];

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {/* Sticky / top action bar: Tabs + Unsaved changes indicator + Save */}
      <div className="card p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Settings sections">
            {TABS.map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-navy-900 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-950"
                  }`}
                  onClick={() => setTab(id)}
                >
                  <Icon size={15} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isDirty && (
              <>
                <span className="badge badge-warn">Unsaved changes</span>
                <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={handleDiscard}>
                  Discard
                </button>
              </>
            )}
            <button
              type="submit"
              className="btn btn-primary min-h-9 h-9 px-4 text-xs"
              disabled={!isDirty || save.isPending}
            >
              {save.isPending ? "Saving…" : "Save settings"}
            </button>
          </div>
        </div>
      </div>

      {/* Feedback banners */}
      {savedBanner && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-900">
          <span className="inline-flex items-center gap-1.5">
            <IconCheck size={16} />
            {savedBanner}
          </span>
          <button type="button" aria-label="Dismiss" className="text-emerald-700 hover:text-emerald-950" onClick={() => setSavedBanner(null)}>
            <IconX size={16} />
          </button>
        </div>
      )}
      {(save.error || upload.error) && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-800">
          {plainMessage(save.error ?? upload.error)}
        </p>
      )}

      {/* TAB 1: GENERAL & OVERRIDES */}
      {tab === "general" && (
        <section className="card space-y-5" aria-label="Certification and override defaults">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Kimco-wide certification defaults</h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Applied to every account unless overridden for a specific account.
              </p>
            </div>
            <Link to="/setup/accounts" className="text-xs font-semibold text-navy-800 hover:underline">
              Set per-account overrides →
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="label text-xs" htmlFor="s-term">Certification term (years)</label>
              <input
                id="s-term"
                type="number"
                min={1}
                max={10}
                className="field"
                value={form.cert_term_years}
                onChange={(e) => updateField("cert_term_years", Number(e.target.value))}
              />
              <p className="mt-1 text-[11px] text-slate-500">Range: 1–10 years (OSHA standard is 3).</p>
            </div>

            <div>
              <label className="label text-xs" htmlFor="s-alert">Expiry alert window (days)</label>
              <input
                id="s-alert"
                type="number"
                min={1}
                max={365}
                className="field"
                value={form.alert_days}
                onChange={(e) => updateField("alert_days", Number(e.target.value))}
              />
              <p className="mt-1 text-[11px] text-slate-500">Flags operators as Recert due before expiry.</p>
            </div>

            <div>
              <label className="label text-xs" htmlFor="s-lines">Max lines per badge card</label>
              <input
                id="s-lines"
                type="number"
                min={1}
                max={12}
                className="field"
                value={form.max_card_lines}
                onChange={(e) => updateField("max_card_lines", Number(e.target.value))}
              />
              <p className="mt-1 text-[11px] text-slate-500">Splits extra equipment onto a second card.</p>
            </div>

            <div>
              <label className="label text-xs" htmlFor="s-scan">Scan-later overdue (days)</label>
              <input
                id="s-scan"
                type="number"
                min={0}
                max={30}
                className="field"
                value={form.scan_due_days}
                onChange={(e) => updateField("scan_due_days", Number(e.target.value))}
              />
              <p className="mt-1 text-[11px] text-slate-500">Days before a pending scan shows overdue.</p>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 hover:bg-slate-50">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5"
                checked={form.override_enabled}
                onChange={(e) => updateField("override_enabled", e.target.checked)}
              />
              <div>
                <p className="text-sm font-semibold text-slate-900">Allow Evaluators to request eval overrides</p>
                <p className="text-xs text-slate-600">
                  When on, Evaluators can request an Admin override if a required document is missing at eval time.
                  Every override request is reviewed on the Overrides screen.
                </p>
              </div>
            </label>
          </div>
        </section>
      )}

      {/* TAB 2: BADGE & LOGO */}
      {tab === "badge" && (
        <div className="grid gap-4 lg:grid-cols-5">
          <section className="card space-y-4 lg:col-span-3" aria-label="Badge defaults and logo">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">Default badge text & logo</h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Printed on operator wallet cards unless an account sets its own override.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label text-xs" htmlFor="s-title">Card title *</label>
                <input
                  id="s-title"
                  required
                  className="field"
                  value={form.card_title}
                  onChange={(e) => updateField("card_title", e.target.value)}
                />
              </div>
              <div>
                <label className="label text-xs" htmlFor="s-auth">Issuing authority *</label>
                <input
                  id="s-auth"
                  required
                  className="field"
                  value={form.issuing_authority}
                  onChange={(e) => updateField("issuing_authority", e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="label text-xs" htmlFor="s-legal">Authorization statement *</label>
              <textarea
                id="s-legal"
                required
                rows={4}
                className="field"
                value={form.card_legal_text}
                onChange={(e) => updateField("card_legal_text", e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              {logoQ.data ? (
                <img
                  src={logoQ.data}
                  alt="Current default badge logo"
                  className="h-12 w-24 rounded border border-slate-200 bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-12 w-24 items-center justify-center rounded border border-dashed border-slate-300 bg-white text-[11px] text-slate-400">
                  No logo
                </div>
              )}
              <div className="flex-1 min-w-44">
                <p className="text-xs font-semibold text-slate-800">Default badge logo</p>
                <p className="text-[11px] text-slate-500">
                  {form.logo_path ? `File: ${form.logo_path}` : "PNG or JPG recommended (transparent PNG looks sharpest)."}
                </p>
              </div>
              <label className="btn btn-secondary inline-flex cursor-pointer items-center gap-1.5 min-h-9 h-9 px-3 text-xs">
                <IconUpload size={15} />
                {upload.isPending ? "Uploading…" : "Upload logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload.mutate(f);
                  }}
                />
              </label>
            </div>
          </section>

          {/* Live mini badge preview */}
          <aside className="card space-y-3 lg:col-span-2" aria-label="Live badge preview">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Live card preview</h3>
            <div className="overflow-hidden rounded-xl border-2 border-navy-900 bg-white shadow-sm">
              <div className="flex items-center justify-between gap-2 bg-navy-900 px-3.5 py-2.5 text-white">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold uppercase tracking-wide">
                    {form.card_title || "Forklift Operator Card"}
                  </p>
                  <p className="truncate text-[10px] text-navy-200">
                    {form.issuing_authority || "Issuing Authority"}
                  </p>
                </div>
                {logoQ.data && (
                  <img src={logoQ.data} alt="" className="h-7 max-w-16 rounded bg-white/95 object-contain p-0.5" />
                )}
              </div>
              <div className="space-y-2 p-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded bg-slate-200 text-[10px] font-semibold text-slate-500">
                    Photo
                  </div>
                  <div className="text-xs">
                    <p className="font-bold text-slate-900">Sample Operator</p>
                    <p className="text-[11px] text-slate-500">EID 99000001 · Term: {form.cert_term_years} yrs</p>
                  </div>
                </div>
                <p className="border-t border-slate-100 pt-2 text-[10px] leading-relaxed text-slate-600">
                  {form.card_legal_text || "Authorization statement prints here."}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Preview updates as you type. Click <strong>Save settings</strong> above to apply text changes.
            </p>
          </aside>
        </div>
      )}

      {/* TAB 3: PASSWORD POLICY */}
      {tab === "passwords" && (
        <section className="card space-y-5" aria-label="Password policy">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Password rules</h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Enforced on sign-in, password changes, and admin resets for all user accounts.
              </p>
            </div>
            <span className="badge badge-ok">
              {form.pw_expire_days > 0
                ? `Expires every ${form.pw_expire_days} days (warns ${form.pw_warn_days}d before)`
                : "Passwords do not expire"}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label text-xs" htmlFor="s-pe">Expire after (days)</label>
              <input
                id="s-pe"
                type="number"
                min={0}
                max={730}
                className="field"
                value={form.pw_expire_days}
                onChange={(e) => updateField("pw_expire_days", Number(e.target.value))}
              />
              <p className="mt-1 text-[11px] text-slate-500">Set to 0 for passwords that never expire (max 730).</p>
            </div>

            <div>
              <label className="label text-xs" htmlFor="s-pw">Warn before expiry (days)</label>
              <input
                id="s-pw"
                type="number"
                min={0}
                max={60}
                disabled={form.pw_expire_days === 0}
                className="field disabled:bg-slate-100"
                value={form.pw_warn_days}
                onChange={(e) => updateField("pw_warn_days", Number(e.target.value))}
              />
              <p className="mt-1 text-[11px] text-slate-500">Shows an advance reminder banner on sign-in.</p>
            </div>

            <div>
              <label className="label text-xs" htmlFor="s-ph">Remember last passwords</label>
              <input
                id="s-ph"
                type="number"
                min={1}
                max={24}
                className="field"
                value={form.pw_history}
                onChange={(e) => updateField("pw_history", Number(e.target.value))}
              />
              <p className="mt-1 text-[11px] text-slate-500">Prevents reusing the last 1–24 passwords.</p>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: ROLES & PERMISSIONS */}
      {tab === "permissions" && (
        <section className="card space-y-4 p-0 overflow-hidden" aria-label="Roles and permissions grid">
          <div className="space-y-3 border-b border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">Roles & permissions</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  <strong>Off</strong> = hidden · <strong>View</strong> = read/use · <strong>Full</strong> = edit/manage.
                  Admins always have full access. Client scheduling/eval items are locked off by security policy.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-52 flex-1 max-w-xs">
                <IconSearch size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  aria-label="Filter permissions"
                  className="field min-h-9 h-9 pl-9 pr-8 text-xs"
                  placeholder="Search permissions…"
                  value={permSearch}
                  onChange={(e) => setPermSearch(e.target.value)}
                />
                {permSearch && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    onClick={() => setPermSearch("")}
                  >
                    <IconX size={14} />
                  </button>
                )}
              </div>

              <select
                aria-label="Filter permission category"
                className="field min-h-9 h-9 w-56 text-xs"
                value={permGroup}
                onChange={(e) => setPermGroup(e.target.value)}
              >
                <option value="all">All categories</option>
                {GROUP_ORDER.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Role permissions</caption>
              <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-700">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Feature / permission</th>
                  {ROLES.map((r) => (
                    <th key={r.key} className="px-3 py-2.5 font-semibold text-center w-44">
                      {r.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {groupedPerms.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-sm text-slate-500">
                      No permissions match your filter.
                    </td>
                  </tr>
                ) : (
                  groupedPerms.map(({ group, items }) => (
                    <Fragment key={group}>
                      <tr className="bg-navy-900/[0.04]">
                        <td colSpan={4} className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-navy-900">
                          {group}
                        </td>
                      </tr>
                      {items.map(({ key, label }) => (
                        <tr key={key} className="hover:bg-slate-50/80">
                          <td className="px-4 py-2">
                            <p className="font-medium text-slate-900">{label}</p>
                            <p className="font-mono text-[10px] text-slate-400">{key}</p>
                          </td>
                          {ROLES.map((r) => {
                            const lockedOff = r.key === "client" && NEVER_FOR_CLIENT.has(key);
                            const val = getPermVal(r.key, key);
                            return (
                              <td key={r.key} className="px-3 py-2 text-center">
                                {lockedOff ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-400">
                                    <IconLock size={12} aria-hidden="true" />
                                    Locked off
                                  </span>
                                ) : (
                                  <div
                                    className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
                                    role="group"
                                    aria-label={`${r.label} ${label}`}
                                  >
                                    {([
                                      [0, "Off"],
                                      [1, "View"],
                                      [2, "Full"],
                                    ] as const).map(([lvl, text]) => {
                                      const selected = val === lvl;
                                      const cls = selected
                                        ? lvl === 0
                                          ? "bg-white text-slate-700 shadow-sm"
                                          : lvl === 1
                                            ? "bg-sky-100 text-sky-900 shadow-sm"
                                            : "bg-navy-900 text-white shadow-sm"
                                        : "text-slate-500 hover:text-slate-800";
                                      return (
                                        <button
                                          key={lvl}
                                          type="button"
                                          aria-pressed={selected}
                                          className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${cls}`}
                                          onClick={() => setPerm(r.key, key, lvl)}
                                        >
                                          {text}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </form>
  );
}
