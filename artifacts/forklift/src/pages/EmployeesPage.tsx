import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { rosterApi, type PersonRow } from "@/data/roster";
import { setupApi } from "@/data/setup";
import { CertsPanel } from "./CertsPanel";
import { ScheduleEvalDialog } from "@/components/calendar/ScheduleEvalDialog";

const statusBadge = (s: string | null) =>
  s === "Current" ? "badge-ok" : s === "Recert due" ? "badge-warn" : s ? "badge-bad" : "badge-off";

function Detail({ p, onClose }: { p: PersonRow; onClose: () => void }) {
  const { can, role } = useAuth();
  const qc = useQueryClient();
  const canAssign = can("employees") >= 2 && role !== "client";
  const assignments = useQuery({ queryKey: ["assignments", p.employee_id], queryFn: () => rosterApi.assignments(p.employee_id) });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const [pick, setPick] = useState("");
  const [schedOpen, setSchedOpen] = useState(false);

  const label = (buildingId: string) => {
    const l = locations.data?.find((x) => x.id === buildingId);
    const g = groups.data?.find((x) => x.id === l?.campus_id);
    const a = accounts.data?.find((x) => x.id === g?.client_id);
    return l ? `${l.code} · ${g?.name ?? ""}${a ? ` · ${a.name}` : ""}` : "A location you cannot see";
  };
  const change = useMutation({
    mutationFn: (v: { building: string; active: boolean }) => rosterApi.setAssignment(p.employee_id, v.building, v.active),
    onSuccess: () => { setPick(""); void qc.invalidateQueries({ queryKey: ["assignments", p.employee_id] }); void qc.invalidateQueries({ queryKey: ["people"] }); },
  });
  const usedIds = new Set(assignments.data?.filter((a) => a.active).map((a) => a.building_id));
  const options = locations.data?.filter((l) => l.active && l.id !== p.home_building_id && !usedIds.has(l.id)) ?? [];

  return (
    <section aria-labelledby="person-h" className="card space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div>
          <h2 id="person-h" className="text-xl font-bold">{p.first_name} {p.last_name}</h2>
          <p className="text-sm text-slate-700">Employee ID {p.bullhorn_id}</p>
        </div>
        <span className={`badge ${statusBadge(p.cert_status)}`}>{p.cert_status ?? "No certification"}</span>
        {can("schedule") >= 1 && role !== "client" && p.employee_status === "active" && <button type="button" className="btn btn-primary ml-auto" onClick={() => setSchedOpen(true)}>Schedule eval</button>}
        <button type="button" className={`btn btn-secondary ${can("schedule") >= 1 && role !== "client" && p.employee_status === "active" ? "" : "ml-auto"}`} onClick={onClose}>Close</button>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="font-semibold">Home location</dt><dd>{p.building ? `${p.building} · ${p.campus ?? ""}` : "Hidden — home is outside your account"}</dd></div>
        <div><dt className="font-semibold">Certified at</dt><dd>{p.bldg_list || "—"}</dd></div>
        <div><dt className="font-semibold">Expires</dt><dd>{p.expires_on ?? "—"}{p.days_left != null ? ` (${p.days_left} days)` : ""}</dd></div>
      </dl>

      <div>
        <h3 className="font-bold">Assignments</h3>
        <p className="text-sm text-slate-700">A person can work for several accounts at once. Each account sees the person, and only its own records.</p>
        {assignments.isLoading && <p role="status">Loading…</p>}
        <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
          {assignments.data?.length === 0 && <li className="p-3 text-sm text-slate-700">No extra assignments. The home location is the only one.</li>}
          {assignments.data?.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 p-3">
              <span className="font-semibold">{label(a.building_id)}</span>
              <span className={`badge ${a.active ? "badge-ok" : "badge-off"}`}>{a.active ? "Active" : `Ended ${a.ended_on ?? ""}`}</span>
              <span className="text-sm text-slate-700">since {a.assigned_on}</span>
              {canAssign && (
                <button type="button" className="btn btn-secondary ml-auto" disabled={change.isPending}
                  onClick={() => change.mutate({ building: a.building_id, active: !a.active })}
                  aria-label={`${a.active ? "End" : "Restart"} assignment at ${label(a.building_id)}`}>
                  {a.active ? "End assignment" : "Restart"}
                </button>
              )}
            </li>
          ))}
        </ul>
        {canAssign && (
          <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (pick) change.mutate({ building: pick, active: true }); }}>
            <div className="min-w-64 flex-1">
              <label className="label" htmlFor="assign-loc">Assign to another location</label>
              <select id="assign-loc" className="field" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose a location…</option>
                {options.map((l) => <option key={l.id} value={l.id}>{label(l.id)}</option>)}
              </select>
            </div>
            <button className="btn btn-primary" disabled={!pick || change.isPending}>Assign</button>
          </form>
        )}
        {change.error && <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{plainMessage(change.error)}</p>}
      </div>
      <CertsPanel employee={p.employee_id} />
      <ScheduleEvalDialog open={schedOpen} initialPerson={p} onClose={() => setSchedOpen(false)} />
    </section>
  );
}

export function EmployeesPage() {
  const people = useQuery({ queryKey: ["people"], queryFn: rosterApi.people });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const statuses = useMemo(() => [...new Set(people.data?.map((p) => p.cert_status).filter(Boolean) as string[])].sort(), [people.data]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (people.data ?? []).filter((p) =>
      (!status || (status === "__none" ? !p.cert_status : p.cert_status === status)) &&
      (!t || `${p.first_name} ${p.last_name} ${p.bullhorn_id}`.toLowerCase().includes(t)));
  }, [people.data, q, status]);
  const selected = people.data?.find((p) => p.employee_id === open);

  return (
    <div className="space-y-4">
      <form role="search" className="card flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
        <div className="min-w-64 flex-1">
          <label className="label" htmlFor="emp-q">Find a person</label>
          <input id="emp-q" type="search" className="field" placeholder="Name or Employee ID" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="emp-status">Certification</label>
          <select id="emp-status" className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {statuses.map((s) => <option key={s}>{s}</option>)}
            <option value="__none">No certification</option>
          </select>
        </div>
        <p role="status" className="pb-3 text-sm text-slate-700">{people.data ? `${shown.length} of ${people.data.length} people` : ""}</p>
      </form>
      {people.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(people.error)}</p>}
      {people.isLoading && <p role="status">Loading…</p>}
      {selected && <Detail p={selected} onClose={() => setOpen(null)} />}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">People you can see</caption>
          <thead className="bg-slate-100"><tr><th className="p-3">Name</th><th className="p-3">Employee ID</th><th className="p-3">Home</th><th className="p-3">Certification</th><th className="p-3">Expires</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.employee_id} className="border-t border-slate-200 hover:bg-slate-50">
                <td className="p-3"><button type="button" className="min-h-11 font-semibold text-navy-700 underline" onClick={() => setOpen(p.employee_id)}>{p.last_name}, {p.first_name}</button></td>
                <td className="p-3">{p.bullhorn_id}</td>
                <td className="p-3">{p.building ?? "—"}</td>
                <td className="p-3"><span className={`badge ${statusBadge(p.cert_status)}`}>{p.cert_status ?? "None"}</span></td>
                <td className="p-3">{p.expires_on ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
