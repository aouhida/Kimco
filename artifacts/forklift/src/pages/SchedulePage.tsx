import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { rosterApi, type PersonRow } from "@/data/roster";
import { setupApi } from "@/data/setup";
import { recordsApi } from "@/data/records";
import { appointmentsApi, type Conflict } from "@/data/appointments";

const today = () => new Date().toLocaleDateString("en-CA");

export function SchedulePage() {
  const qc = useQueryClient();
  const people = useQuery({ queryKey: ["people"], queryFn: rosterApi.people });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const certs = useQuery({ queryKey: ["cert-types"], queryFn: recordsApi.certTypes });
  const evaluators = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators });
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<PersonRow[]>([]);
  const [building, setBuilding] = useState(""); const [cert, setCert] = useState(""); const [evaluator, setEvaluator] = useState("");
  const [date, setDate] = useState(today()); const [time, setTime] = useState("08:00"); const [duration, setDuration] = useState(60);
  const [configs, setConfigs] = useState<Set<string>>(new Set()); const [notes, setNotes] = useState("");
  const [warn, setWarn] = useState<Conflict[] | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const ids = picked.map((p) => p.employee_id);
  const allowed = useQuery({ queryKey: ["evaluators-for", ids], queryFn: () => appointmentsApi.evaluatorsFor(ids), enabled: ids.length > 0 });
  const equipment = useQuery({ queryKey: ["equipment", building], queryFn: () => appointmentsApi.equipment(building), enabled: !!building });
  useEffect(() => { setConfigs(new Set()); setWarn(null); }, [building]);
  useEffect(() => { setWarn(null); }, [evaluator, date, time, duration]);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return (people.data ?? []).filter((p) => p.employee_status === "active" && !ids.includes(p.employee_id) && `${p.first_name} ${p.last_name} ${p.bullhorn_id}`.toLowerCase().includes(t)).slice(0, 8);
  }, [q, people.data, ids]);

  const evalOptions = (evaluators.data ?? []).filter((e) => !allowed.data || allowed.data.includes(e.id));
  const buildings = locations.data?.filter((l) => l.active) ?? [];
  const chosenBuilding = buildings.find((b) => b.id === building);

  const save = useMutation({
    mutationFn: async (force: boolean) => {
      if (!force) {
        const c = (await appointmentsApi.conflicts({ evaluator, date, time, duration })).filter((x) => x.building !== chosenBuilding?.code);
        if (c.length) { setWarn(c); return "warned" as const; }
      }
      if (picked.length === 1) {
        await appointmentsApi.save({ employee: picked[0]!.employee_id, building, evaluator, date, time, duration, configs: [...configs], notes, certType: cert });
      } else {
        await appointmentsApi.saveGroup({ people: picked.map((p) => ({ employee: p.employee_id, cert_type: cert, configs: [...configs] })), building, evaluator, date, time, duration, notes });
      }
      return "saved" as const;
    },
    onSuccess: (r) => {
      if (r !== "saved") return;
      setDone(`Requested for ${picked.map((p) => `${p.first_name} ${p.last_name}`).join(", ")} on ${date} at ${time}. The Certifier has been notified.`);
      setPicked([]); setWarn(null); void qc.invalidateQueries({ queryKey: ["appts"] });
    },
  });

  const toggle = (id: string) => setConfigs((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const add = (p: PersonRow) => { setPicked((c) => [...c, p]); setQ(""); setDone(null); if (!building && p.home_building_id) setBuilding(p.home_building_id); };
  const canSubmit = picked.length >= 1 && picked.length <= 12 && building && cert && evaluator && date && time;

  return (
    <form className="card max-w-3xl space-y-4" onSubmit={(e) => { e.preventDefault(); setDone(null); save.mutate(false); }}>
      <p className="text-slate-700">Pick one person, or 2 to 12 for a group eval. Each person keeps their own result. If anyone fails a check, nothing is saved.</p>
      <div>
        <label className="label" htmlFor="s-find">Add a person (active employees only)</label>
        <input id="s-find" className="field max-w-md" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" disabled={picked.length >= 12} />
        <ul className="mt-1 max-w-md">{matches.map((p) => <li key={p.employee_id}><button type="button" className="btn btn-secondary mt-1 w-full justify-start" onClick={() => add(p)}>{p.first_name} {p.last_name} ({p.bullhorn_id}) {p.building ?? ""}</button></li>)}</ul>
        <ul className="mt-2 flex flex-wrap gap-2">{picked.map((p) => <li key={p.employee_id} className="badge badge-ok text-sm">{p.first_name} {p.last_name}
          <button type="button" className="ml-1 min-h-6 min-w-6 font-bold" aria-label={`Remove ${p.first_name} ${p.last_name}`} onClick={() => setPicked((c) => c.filter((x) => x.employee_id !== p.employee_id))}>×</button></li>)}</ul>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="s-bld">Location</label>
          <select id="s-bld" required className="field" value={building} onChange={(e) => setBuilding(e.target.value)}><option value="">Choose…</option>{buildings.map((l) => <option key={l.id} value={l.id}>{l.code} – {l.city}, {l.state}</option>)}</select></div>
        <div><label className="label" htmlFor="s-cert">Certification type</label>
          <select id="s-cert" required className="field" value={cert} onChange={(e) => setCert(e.target.value)}><option value="">Choose…</option>{certs.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label className="label" htmlFor="s-ev">Certifier</label>
          <select id="s-ev" required className="field" value={evaluator} onChange={(e) => setEvaluator(e.target.value)} disabled={picked.length === 0}><option value="">Choose…</option>{evalOptions.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select>
          {picked.length > 0 && allowed.data && evalOptions.length === 0 && <p className="mt-1 text-sm font-semibold text-red-800">No Certifier covers everyone picked.</p>}</div>
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2"><label className="label" htmlFor="s-date">Date</label><input id="s-date" type="date" required min={today()} className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label className="label" htmlFor="s-time">Time</label><input id="s-time" type="time" required className="field" value={time} onChange={(e) => setTime(e.target.value)} /></div></div>
        <div><label className="label" htmlFor="s-dur">Length</label>
          <select id="s-dur" className="field" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>{[30, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m >= 60 ? `${m / 60} hr${m > 60 ? "s" : ""}` : `${m} min`}</option>)}</select></div>
        <div><label className="label" htmlFor="s-notes">Note (optional)</label><input id="s-notes" className="field" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      {building && (equipment.data?.length ?? 0) > 0 && (
        <fieldset><legend className="label">Equipment at this location (optional)</legend>
          <div className="grid gap-x-4 sm:grid-cols-2">{equipment.data!.map((e) => <label key={e.config_id} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={configs.has(e.config_id)} onChange={() => toggle(e.config_id)} />{e.equipment_type} · {e.brand} · {e.attachment} · {e.power_train}</label>)}</div></fieldset>)}
      {warn && (
        <div role="alert" className="rounded-lg border border-amber-400 bg-amber-50 p-3">
          <p className="font-semibold">This Certifier already has an eval at another location around that time:</p>
          <ul className="list-disc pl-5 text-sm">{warn.map((c) => <li key={c.id}>{c.appt_time.slice(0, 5)} for {c.duration_min} min at {c.building} ({c.employee})</li>)}</ul>
          <button type="button" className="btn btn-secondary mt-2" onClick={() => save.mutate(true)} disabled={save.isPending}>Schedule anyway</button>
        </div>)}
      <button className="btn btn-primary" disabled={!canSubmit || save.isPending}>{picked.length > 1 ? `Request group eval (${picked.length})` : "Request eval"}</button>
      {done && <p role="status" className="font-semibold text-green-800">{done}</p>}
      {save.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(save.error)}</p>}
    </form>
  );
}
