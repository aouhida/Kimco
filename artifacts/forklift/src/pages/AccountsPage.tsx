import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { setupApi, TIME_ZONES, type Account } from "@/data/setup";

const KEYS = ["setup-accounts", "setup-groups", "setup-locations"];

function useRefresh() {
  const qc = useQueryClient();
  return () => KEYS.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
}

function ErrorLine({ error }: { error: unknown }) {
  return error ? <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{plainMessage(error)}</p> : null;
}

function OnOff({ active, onToggle, busy, what }: { active: boolean; onToggle: () => void; busy: boolean; what: string }) {
  return (
    <button type="button" className="btn btn-secondary" disabled={busy} onClick={onToggle} aria-label={`${active ? "Turn off" : "Turn on"} ${what}`}>
      {active ? "Turn off" : "Turn on"}
    </button>
  );
}

function AccountRow({ a }: { a: Account }) {
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    term: a.cert_term_years?.toString() ?? "", alert: a.alert_days?.toString() ?? "", lines: a.max_card_lines?.toString() ?? "",
    title: a.card_title ?? "", legal: a.card_legal_text ?? "",
  });
  const save = useMutation({
    mutationFn: () => setupApi.updateAccount(a.id, {
      cert_term_years: f.term ? Number(f.term) : null, alert_days: f.alert ? Number(f.alert) : null, max_card_lines: f.lines ? Number(f.lines) : null,
      card_title: f.title.trim() || null, card_legal_text: f.legal.trim() || null,
    }),
    onSuccess: () => { refresh(); setOpen(false); },
  });
  const toggle = useMutation({ mutationFn: () => setupApi.updateAccount(a.id, { active: !a.active }), onSuccess: refresh });
  const num = (k: "term" | "alert" | "lines", label: string) => (
    <div>
      <label className="label" htmlFor={`${a.id}-${k}`}>{label}</label>
      <input id={`${a.id}-${k}`} className="field" inputMode="numeric" placeholder="Kimco default" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, "") })} />
    </div>
  );
  return (
    <li className="card">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-lg font-bold">{a.name}</h3>
        <span className="badge badge-off">Code {a.code}</span>
        <span className={`badge ${a.active ? "badge-ok" : "badge-bad"}`}>{a.active ? "On" : "Off"}</span>
        <div className="ml-auto flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Account settings"}</button>
          <OnOff active={a.active} busy={toggle.isPending} what={a.name} onToggle={() => toggle.mutate()} />
        </div>
      </div>
      <ErrorLine error={toggle.error} />
      {open && (
        <form className="mt-4 grid gap-3 sm:grid-cols-3" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
          <p className="sm:col-span-3 text-sm text-slate-700">Leave a box empty to use the Kimco-wide setting.</p>
          {num("term", "Certification term (years)")}
          {num("alert", "Alert days before expiry")}
          {num("lines", "Most lines on a badge card")}
          <div className="sm:col-span-3">
            <label className="label" htmlFor={`${a.id}-title`}>Badge card title</label>
            <input id={`${a.id}-title`} className="field" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </div>
          <div className="sm:col-span-3">
            <label className="label" htmlFor={`${a.id}-legal`}>Badge card statement</label>
            <textarea id={`${a.id}-legal`} className="field min-h-24" value={f.legal} onChange={(e) => setF({ ...f, legal: e.target.value })} />
          </div>
          <div className="sm:col-span-3"><button className="btn btn-primary" disabled={save.isPending}>Save settings</button><ErrorLine error={save.error} /></div>
        </form>
      )}
    </li>
  );
}

export function AccountsPage() {
  const refresh = useRefresh();
  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });

  const [acc, setAcc] = useState({ name: "", code: "" });
  const addAcc = useMutation({ mutationFn: () => setupApi.addAccount(acc), onSuccess: () => { setAcc({ name: "", code: "" }); refresh(); } });

  const [grp, setGrp] = useState({ name: "", client_id: "", timezone: "America/Los_Angeles" });
  const addGrp = useMutation({
    mutationFn: () => setupApi.addGroup({ ...grp, client_name: accounts.data?.find((a) => a.id === grp.client_id)?.name ?? "" }),
    onSuccess: () => { setGrp({ ...grp, name: "" }); refresh(); },
  });
  const setTz = useMutation({ mutationFn: (v: { id: string; timezone: string }) => setupApi.updateGroup(v.id, { timezone: v.timezone }), onSuccess: refresh });
  const grpOff = useMutation({ mutationFn: (v: { id: string; active: boolean }) => setupApi.updateGroup(v.id, { active: v.active }), onSuccess: refresh });

  const [loc, setLoc] = useState({ code: "", campus_id: "", street: "", city: "", state: "", zip: "" });
  const addLoc = useMutation({ mutationFn: () => setupApi.addLocation(loc), onSuccess: () => { setLoc({ ...loc, code: "", street: "" }); refresh(); } });
  const locOff = useMutation({ mutationFn: (v: { id: string; active: boolean }) => setupApi.updateLocation(v.id, { active: v.active }), onSuccess: refresh });

  const accName = (id: string) => accounts.data?.find((a) => a.id === id)?.name ?? "";
  const loading = accounts.isLoading || groups.isLoading || locations.isLoading;
  const loadError = accounts.error ?? groups.error ?? locations.error;

  return (
    <div className="space-y-8">
      <p className="max-w-3xl text-slate-700">
        An account is a client company. Each account has groups (a site or region, with its own time zone) and each group has locations.
        Nothing here is deleted. Turn an item off instead; its history stays.
      </p>
      <ErrorLine error={loadError} />
      {loading && <p role="status">Loading…</p>}

      <section aria-labelledby="h-acc" className="space-y-3">
        <h2 id="h-acc" className="text-xl font-bold">Accounts</h2>
        <ul className="space-y-3">{accounts.data?.map((a) => <AccountRow key={a.id} a={a} />)}</ul>
        <form className="card grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); addAcc.mutate(); }}>
          <div><label className="label" htmlFor="acc-name">New account name</label><input id="acc-name" required className="field" value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} /></div>
          <div><label className="label" htmlFor="acc-code">Code (2–8 letters or numbers)</label><input id="acc-code" required pattern="[A-Za-z0-9]{2,8}" className="field uppercase" value={acc.code} onChange={(e) => setAcc({ ...acc, code: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={addAcc.isPending}>Add account</button>
          <div className="sm:col-span-3"><ErrorLine error={addAcc.error} /></div>
        </form>
      </section>

      <section aria-labelledby="h-grp" className="space-y-3">
        <h2 id="h-grp" className="text-xl font-bold">Groups</h2>
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100"><tr><th className="p-3">Group</th><th className="p-3">Account</th><th className="p-3">Time zone</th><th className="p-3">Status</th><th className="p-3" /></tr></thead>
            <tbody>
              {groups.data?.map((g) => (
                <tr key={g.id} className="border-t border-slate-200">
                  <td className="p-3 font-semibold">{g.name}</td>
                  <td className="p-3">{accName(g.client_id)}</td>
                  <td className="p-3">
                    <label className="sr-only" htmlFor={`tz-${g.id}`}>Time zone for {g.name}</label>
                    <select id={`tz-${g.id}`} className="field" value={g.timezone} onChange={(e) => setTz.mutate({ id: g.id, timezone: e.target.value })}>
                      {TIME_ZONES.map((z) => <option key={z}>{z}</option>)}
                    </select>
                  </td>
                  <td className="p-3"><span className={`badge ${g.active ? "badge-ok" : "badge-bad"}`}>{g.active ? "On" : "Off"}</span></td>
                  <td className="p-3"><OnOff active={g.active} busy={grpOff.isPending} what={g.name} onToggle={() => grpOff.mutate({ id: g.id, active: !g.active })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ErrorLine error={setTz.error ?? grpOff.error} />
        <form className="card grid gap-3 sm:grid-cols-4 sm:items-end" onSubmit={(e) => { e.preventDefault(); addGrp.mutate(); }}>
          <div><label className="label" htmlFor="grp-name">New group name</label><input id="grp-name" required className="field" value={grp.name} onChange={(e) => setGrp({ ...grp, name: e.target.value })} /></div>
          <div><label className="label" htmlFor="grp-acc">Account</label>
            <select id="grp-acc" required className="field" value={grp.client_id} onChange={(e) => setGrp({ ...grp, client_id: e.target.value })}>
              <option value="">Choose…</option>{accounts.data?.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select></div>
          <div><label className="label" htmlFor="grp-tz">Time zone</label>
            <select id="grp-tz" className="field" value={grp.timezone} onChange={(e) => setGrp({ ...grp, timezone: e.target.value })}>{TIME_ZONES.map((z) => <option key={z}>{z}</option>)}</select></div>
          <button className="btn btn-primary" disabled={addGrp.isPending}>Add group</button>
          <div className="sm:col-span-4"><ErrorLine error={addGrp.error} /></div>
        </form>
      </section>

      <section aria-labelledby="h-loc" className="space-y-3">
        <h2 id="h-loc" className="text-xl font-bold">Locations</h2>
        <p className="text-sm text-slate-700">A location code only has to be unique inside its account. Two accounts can both use the same code.</p>
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100"><tr><th className="p-3">Code</th><th className="p-3">Group</th><th className="p-3">Account</th><th className="p-3">Address</th><th className="p-3">Status</th><th className="p-3" /></tr></thead>
            <tbody>
              {locations.data?.map((l) => {
                const g = groups.data?.find((x) => x.id === l.campus_id);
                return (
                  <tr key={l.id} className="border-t border-slate-200">
                    <td className="p-3 font-semibold">{l.code}</td><td className="p-3">{g?.name}</td><td className="p-3">{g ? accName(g.client_id) : ""}</td>
                    <td className="p-3">{[l.street, l.city, l.state, l.zip].filter(Boolean).join(", ")}</td>
                    <td className="p-3"><span className={`badge ${l.active ? "badge-ok" : "badge-bad"}`}>{l.active ? "On" : "Off"}</span></td>
                    <td className="p-3"><OnOff active={l.active} busy={locOff.isPending} what={l.code} onToggle={() => locOff.mutate({ id: l.id, active: !l.active })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ErrorLine error={locOff.error} />
        <form className="card grid gap-3 sm:grid-cols-6 sm:items-end" onSubmit={(e) => { e.preventDefault(); addLoc.mutate(); }}>
          <div><label className="label" htmlFor="loc-code">Code</label><input id="loc-code" required className="field" value={loc.code} onChange={(e) => setLoc({ ...loc, code: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="loc-grp">Group</label>
            <select id="loc-grp" required className="field" value={loc.campus_id} onChange={(e) => setLoc({ ...loc, campus_id: e.target.value })}>
              <option value="">Choose…</option>{groups.data?.filter((g) => g.active).map((g) => <option key={g.id} value={g.id}>{g.name} — {accName(g.client_id)}</option>)}
            </select></div>
          <div className="sm:col-span-3"><label className="label" htmlFor="loc-street">Street</label><input id="loc-street" required className="field" value={loc.street} onChange={(e) => setLoc({ ...loc, street: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="loc-city">City</label><input id="loc-city" required className="field" value={loc.city} onChange={(e) => setLoc({ ...loc, city: e.target.value })} /></div>
          <div><label className="label" htmlFor="loc-state">State</label><input id="loc-state" required maxLength={2} className="field uppercase" value={loc.state} onChange={(e) => setLoc({ ...loc, state: e.target.value.toUpperCase() })} /></div>
          <div><label className="label" htmlFor="loc-zip">ZIP</label><input id="loc-zip" required className="field" value={loc.zip} onChange={(e) => setLoc({ ...loc, zip: e.target.value })} /></div>
          <button className="btn btn-primary sm:col-span-2" disabled={addLoc.isPending}>Add location</button>
          <div className="sm:col-span-6"><ErrorLine error={addLoc.error} /></div>
        </form>
      </section>
    </div>
  );
}
