import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import {
  ALLOWED_DURATIONS, fmtTime12, suggestGroupLength, todayInTz,
  type CalAppt,
} from "@/calendar/calendarLogic";
import { appointmentsApi, type Conflict } from "@/data/appointments";
import { setupApi } from "@/data/setup";
import { rosterApi, type PersonRow } from "@/data/roster";
import { equipLabel } from "@/data/evals";

interface Props {
  open: boolean;
  initialPerson?: PersonRow | null;
  editAppt?: CalAppt | null;
  initialDate?: string;
  onClose: () => void;
  onSaved?: (apptId?: string) => void;
}

interface ExtraPerson {
  person: PersonRow;
  certTypeId: string;
  configs: string[];
}

const rawErr = (e: unknown): string =>
  e && typeof e === "object" && "message" in e && typeof (e as { message?: unknown }).message === "string"
    ? (e as { message: string }).message : String(e ?? "");

export function ScheduleEvalDialog({ open, initialPerson, editAppt, initialDate, onClose, onSaved }: Props) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const isEdit = !!editAppt;

  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations, enabled: open });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups, enabled: open });
  const evaluators = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators, enabled: open });
  const certTypes = useQuery({ queryKey: ["cert-types-full"], queryFn: appointmentsApi.certTypes, enabled: open });
  const people = useQuery({ queryKey: ["people"], queryFn: rosterApi.people, enabled: open && !isEdit });

  const primaryEmployeeId = editAppt?.employee_id ?? initialPerson?.employee_id ?? "";
  const primaryName = editAppt ? `${editAppt.first_name} ${editAppt.last_name} (${editAppt.bullhorn_id})`
    : initialPerson ? `${initialPerson.first_name} ${initialPerson.last_name} (${initialPerson.bullhorn_id})` : "";

  const [buildingId, setBuildingId] = useState(editAppt?.building_id ?? initialPerson?.home_building_id ?? "");
  const [evaluatorId, setEvaluatorId] = useState(editAppt?.evaluator_id ?? "");
  const [date, setDate] = useState(editAppt?.appt_date ?? initialDate ?? todayInTz());
  const [time, setTime] = useState(editAppt?.appt_time.slice(0, 5) ?? "08:00");
  const [duration, setDuration] = useState<number>(editAppt?.duration_min ?? 60);
  const [userPickedDuration, setUserPickedDuration] = useState(false);
  const [certTypeId, setCertTypeId] = useState(editAppt?.cert_type_id ?? "");
  const [userPickedCert, setUserPickedCert] = useState(isEdit);
  const [configs, setConfigs] = useState<string[]>(editAppt?.config_ids ?? []);
  const [notes, setNotes] = useState(editAppt?.notes ?? "");
  const [extras, setExtras] = useState<ExtraPerson[]>([]);
  const [addSearch, setAddSearch] = useState("");
  const [conflictWarn, setConflictWarn] = useState<Conflict[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setBuildingId(editAppt?.building_id ?? initialPerson?.home_building_id ?? "");
    setEvaluatorId(editAppt?.evaluator_id ?? "");
    setDate(editAppt?.appt_date ?? initialDate ?? todayInTz());
    setTime(editAppt?.appt_time.slice(0, 5) ?? "08:00");
    setDuration(editAppt?.duration_min ?? 60);
    setUserPickedDuration(false);
    setCertTypeId(editAppt?.cert_type_id ?? "");
    setUserPickedCert(!!editAppt);
    setConfigs(editAppt?.config_ids ?? []);
    setNotes(editAppt?.notes ?? "");
    setExtras([]);
    setAddSearch("");
    setConflictWarn(null);
  }, [open, editAppt?.id, initialPerson?.employee_id, initialDate]);

  const groupTz = useMemo(() => {
    const loc = locations.data?.find((l) => l.id === buildingId);
    return groups.data?.find((g) => g.id === loc?.campus_id)?.timezone;
  }, [locations.data, groups.data, buildingId]);
  const minDate = todayInTz(groupTz);

  const equipment = useQuery({
    queryKey: ["equipment", buildingId],
    queryFn: () => appointmentsApi.equipment(buildingId),
    enabled: open && !!buildingId,
  });

  // CAL-102 & CAL-103: Cert type default & pre-checked equipment by building_id
  const personCerts = useQuery({
    queryKey: ["person-certs-bldg", primaryEmployeeId, buildingId],
    queryFn: () => appointmentsApi.personCertsAtBuilding(primaryEmployeeId, buildingId),
    enabled: open && !!primaryEmployeeId && !!buildingId && !isEdit,
  });

  useEffect(() => {
    if (!personCerts.data || isEdit) return;
    if (!userPickedCert && certTypes.data) {
      const want = personCerts.data.hasExpiringOrExpired
        ? certTypes.data.find((c) => /recert/i.test(c.name))
        : certTypes.data.find((c) => /new/i.test(c.name));
      if (want) setCertTypeId(want.id);
    }
    const avail = new Set((equipment.data ?? []).map((e) => e.config_id));
    setConfigs(personCerts.data.activeConfigIds.filter((id) => avail.has(id)));
  }, [personCerts.data, equipment.data, certTypes.data, isEdit, userPickedCert]);

  // CAL-104: Required test chips via missing_gates
  const schedGates = useQuery({
    queryKey: ["gates-sched", primaryEmployeeId, buildingId, date],
    queryFn: () => appointmentsApi.missingGates(primaryEmployeeId, buildingId, "schedule", date),
    enabled: open && !!primaryEmployeeId && !!buildingId && !!date,
  });
  const evalGates = useQuery({
    queryKey: ["gates-eval", primaryEmployeeId, buildingId, date],
    queryFn: () => appointmentsApi.missingGates(primaryEmployeeId, buildingId, "eval", date),
    enabled: open && !!primaryEmployeeId && !!buildingId && !!date,
  });

  // CAL-105: Certifiers who can see every person in the eval
  const allEmpIds = useMemo(() => [primaryEmployeeId, ...extras.map((x) => x.person.employee_id)].filter(Boolean), [primaryEmployeeId, extras]);
  const allowedEvalIds = useQuery({
    queryKey: ["evals-for", allEmpIds.join(",")],
    queryFn: () => appointmentsApi.evaluatorsFor(allEmpIds),
    enabled: open && allEmpIds.length > 0,
  });
  const allowedSet = useMemo(() => new Set(allowedEvalIds.data ?? []), [allowedEvalIds.data]);

  // CAL-107: Suggest group length when people are added unless user already picked length
  useEffect(() => {
    if (extras.length === 0 || userPickedDuration) return;
    const totalMachines = configs.length + extras.reduce((sum, x) => sum + x.configs.length, 0);
    setDuration(suggestGroupLength(totalMachines));
  }, [extras, configs.length, userPickedDuration]);

  // Reset conflict warning whenever any field changes (CAL-106)
  const resetWarn = () => { if (conflictWarn) setConflictWarn(null); };

  const addMatches = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    if (!q) return [];
    const used = new Set(allEmpIds);
    return (people.data ?? [])
      .filter((p) => p.employee_status === "active" && !used.has(p.employee_id) && `${p.first_name} ${p.last_name} ${p.bullhorn_id}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [people.data, addSearch, allEmpIds]);

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!conflictWarn) {
        const hits = await appointmentsApi.conflicts({ evaluator: evaluatorId, date, time, duration, ignore: editAppt?.id ?? null });
        // CAL-106 & CAL-108: Compare by building_id, NEVER code
        const otherLoc = hits.filter((h) => h.building_id !== buildingId);
        if (otherLoc.length > 0) {
          setConflictWarn(otherLoc);
          return null;
        }
      }
      if (!isEdit && extras.length > 0) {
        const gid = await appointmentsApi.saveGroup({
          people: [
            { employee: primaryEmployeeId, cert_type: certTypeId, configs },
            ...extras.map((x) => ({ employee: x.person.employee_id, cert_type: x.certTypeId, configs: x.configs })),
          ],
          building: buildingId, evaluator: evaluatorId, date, time, duration, notes,
        });
        return gid;
      }
      return await appointmentsApi.save({
        id: editAppt?.id ?? null,
        employee: primaryEmployeeId, building: buildingId, evaluator: evaluatorId,
        date, time, duration, configs, notes, certType: certTypeId,
      });
    },
    onSuccess: (res) => {
      if (res === null) return; // Waiting for second click ("Schedule anyway")
      void qc.invalidateQueries({ queryKey: ["cal-appts"] });
      void qc.invalidateQueries({ queryKey: ["cal-needs-answer"] });
      void qc.invalidateQueries({ queryKey: ["appts"] });
      onSaved?.(res);
      onClose();
    },
  });

  if (!open) return null;

  const blockingGates = schedGates.data ?? [];
  const visitOnlyGates = (evalGates.data ?? []).filter((g) => !blockingGates.includes(g));
  const locLabel = (id: string) => {
    const l = locations.data?.find((x) => x.id === id);
    const g = groups.data?.find((x) => x.id === l?.campus_id);
    return l ? `${l.code}${g ? ` · ${g.name}` : ""}` : id;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="sched-dlg-title">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="sched-dlg-title" className="text-xl font-bold">{isEdit ? "Change eval" : "Schedule eval"}</h2>
            <p className="text-sm text-slate-700">{primaryName}</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>

        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="sd-loc">Location</label>
              <select id="sd-loc" required className="field" value={buildingId} onChange={(e) => { setBuildingId(e.target.value); setConfigs([]); resetWarn(); }}>
                <option value="">Choose location…</option>
                {locations.data?.filter((l) => l.active).map((l) => <option key={l.id} value={l.id}>{locLabel(l.id)}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sd-eval">Certifier</label>
              <select id="sd-eval" required className="field" value={evaluatorId} onChange={(e) => { setEvaluatorId(e.target.value); resetWarn(); }}>
                <option value="">Choose Certifier…</option>
                {evaluators.data?.map((v) => {
                  const canSee = allowedEvalIds.data ? allowedSet.has(v.id) : true;
                  return (
                    <option key={v.id} value={v.id} disabled={!canSee}>
                      {v.full_name}{!v.user_id ? " (no app login yet)" : ""}{!canSee ? " — no access" : ""}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sd-date">Date</label>
              <input id="sd-date" type="date" required min={isEdit ? undefined : minDate} className="field" value={date} onChange={(e) => { setDate(e.target.value); resetWarn(); }} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="sd-time">Time</label>
                <input id="sd-time" type="time" required step={300} className="field" value={time} onChange={(e) => { setTime(e.target.value); resetWarn(); }} />
              </div>
              <div>
                <label className="label" htmlFor="sd-len">Length</label>
                <select id="sd-len" className="field" value={duration} onChange={(e) => { setDuration(Number(e.target.value)); setUserPickedDuration(true); resetWarn(); }}>
                  {ALLOWED_DURATIONS.map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} hr${m > 60 ? "s" : ""}`}</option>)}
                </select>
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="sd-ct">Certification type</label>
              <select id="sd-ct" required className="field" value={certTypeId} onChange={(e) => { setCertTypeId(e.target.value); setUserPickedCert(true); resetWarn(); }}>
                <option value="">Choose certification type…</option>
                {certTypes.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {/* CAL-104: Required test chips */}
          {blockingGates.length > 0 && (
            <div role="alert" className="rounded-lg border border-red-400 bg-red-50 p-2.5 text-sm font-semibold text-red-900">
              Cannot schedule yet — required before scheduling: {blockingGates.join(", ")}
            </div>
          )}
          {visitOnlyGates.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-950">
              Reminder — due at visit: <strong>{visitOnlyGates.join(", ")}</strong>
            </div>
          )}

          {/* Equipment checkboxes */}
          {buildingId && (
            <fieldset className="space-y-1">
              <legend className="label">Equipment to evaluate (optional)</legend>
              {equipment.data?.length === 0 && <p className="text-sm text-slate-600">No equipment set up at this location.</p>}
              <div className="grid gap-1 sm:grid-cols-2">
                {equipment.data?.map((eq) => (
                  <label key={eq.config_id} className="flex min-h-10 items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={configs.includes(eq.config_id)}
                      onChange={(e) => { setConfigs((c) => e.target.checked ? [...c, eq.config_id] : c.filter((x) => x !== eq.config_id)); resetWarn(); }} />
                    {equipLabel(eq)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {/* CAL-107: Group — add up to 11 more people (12 total) */}
          {!isEdit && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Other people in this eval ({extras.length} / 11 added)</span>
              </div>
              {extras.length < 11 ? (
                <div>
                  <input className="field" placeholder="Add another active person by name or EID…" value={addSearch} onChange={(e) => setAddSearch(e.target.value)} />
                  {addMatches.length > 0 && (
                    <ul className="mt-1 space-y-1">
                      {addMatches.map((p) => (
                        <li key={p.employee_id}>
                          <button type="button" className="btn btn-secondary w-full justify-between text-left text-xs"
                            onClick={() => { setExtras((ex) => [...ex, { person: p, certTypeId: certTypeId || (certTypes.data?.[0]?.id ?? ""), configs: [] }]); setAddSearch(""); resetWarn(); }}>
                            <span>{p.first_name} {p.last_name} ({p.bullhorn_id})</span><span>+ Add</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <p className="text-xs font-semibold text-amber-900">Maximum of 12 people reached for a group eval.</p>
              )}

              {extras.map((ex, idx) => (
                <div key={ex.person.employee_id} className="rounded border border-slate-200 bg-white p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{ex.person.first_name} {ex.person.last_name} ({ex.person.bullhorn_id})</span>
                    <button type="button" className="btn btn-secondary text-xs" onClick={() => { setExtras((a) => a.filter((_, i) => i !== idx)); resetWarn(); }}>Remove</button>
                  </div>
                  <select required className="field text-sm" value={ex.certTypeId}
                    onChange={(e) => { setExtras((a) => a.map((item, i) => i === idx ? { ...item, certTypeId: e.target.value } : item)); resetWarn(); }}>
                    <option value="">Certification type…</option>
                    {certTypes.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  {(equipment.data?.length ?? 0) > 0 && (
                    <div className="grid gap-1 sm:grid-cols-2">
                      {equipment.data!.map((eq) => (
                        <label key={eq.config_id} className="flex items-center gap-1.5 text-xs">
                          <input type="checkbox" checked={ex.configs.includes(eq.config_id)}
                            onChange={(e) => {
                              setExtras((a) => a.map((item, i) => i === idx ? { ...item, configs: e.target.checked ? [...item.configs, eq.config_id] : item.configs.filter((x) => x !== eq.config_id) } : item));
                              resetWarn();
                            }} />
                          {equipLabel(eq)}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {can("appt_notes") >= 1 && (
            <div>
              <label className="label" htmlFor="sd-notes">Notes (optional, 300 chars max)</label>
              <textarea id="sd-notes" rows={2} maxLength={300} className="field" value={notes} onChange={(e) => { setNotes(e.target.value); resetWarn(); }} />
            </div>
          )}

          {conflictWarn && (
            <div role="alert" className="rounded-lg border border-red-400 bg-red-50 p-3 text-sm text-red-900 space-y-1">
              <p className="font-bold">This Certifier already has an eval at another location around this time:</p>
              <ul className="list-disc pl-5 text-xs">
                {conflictWarn.map((c) => <li key={c.id}>{fmtTime12(c.appt_time)} ({c.duration_min}m) — {c.employee} at {c.building} ({c.group_name})</li>)}
              </ul>
              <p className="text-xs">Click "Schedule anyway" to save despite this overlap.</p>
            </div>
          )}

          {saveMut.error && <p role="alert" className="text-sm font-semibold text-red-800">{rawErr(saveMut.error)}</p>}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={saveMut.isPending || blockingGates.length > 0 || !buildingId || !evaluatorId || !certTypeId}>
              {conflictWarn ? "Schedule anyway" : isEdit ? "Save changes" : extras.length > 0 ? `Schedule group (${extras.length + 1})` : "Schedule eval"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
