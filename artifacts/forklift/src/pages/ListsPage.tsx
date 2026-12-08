import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { setupApi } from "@/data/setup";
import { listsApi, type NamedItem } from "@/data/lists";

type Tab = "equipment" | "building-eq" | "evaluators" | "docs" | "other";

function SimpleList({ title, qKey, api }: { title: string; qKey: string; api: { list: () => Promise<NamedItem[]>; add: (n: string) => Promise<unknown>; toggle: (id: string, a: boolean) => Promise<unknown> } }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [qKey], queryFn: api.list });
  const [name, setName] = useState("");
  const add = useMutation({ mutationFn: () => api.add(name), onSuccess: () => { setName(""); void qc.invalidateQueries({ queryKey: [qKey] }); } });
  const tog = useMutation({ mutationFn: (v: { id: string; a: boolean }) => api.toggle(v.id, v.a), onSuccess: () => void qc.invalidateQueries({ queryKey: [qKey] }) });
  return (
    <section className="card space-y-2">
      <h3 className="font-bold">{title}</h3>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <input aria-label={`Add ${title}`} className="field" placeholder={`New ${title.toLowerCase()}…`} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" disabled={add.isPending || !name.trim()}>Add</button>
      </form>
      {(add.error || tog.error) && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(add.error ?? tog.error)}</p>}
      <ul className="divide-y divide-slate-100 text-sm">{q.data?.map((i) => (
        <li key={i.id} className="flex items-center justify-between py-1.5">
          <span className={i.active ? "" : "line-through text-slate-400"}>{i.name}</span>
          <button type="button" className="btn btn-secondary" onClick={() => tog.mutate({ id: i.id, a: !i.active })}>{i.active ? "Turn off" : "Turn on"}</button>
        </li>))}</ul>
    </section>
  );
}

export function ListsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("equipment");
  const types = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list });
  const brands = useQuery({ queryKey: ["l-brands"], queryFn: listsApi.brands.list });
  const atts = useQuery({ queryKey: ["l-atts"], queryFn: listsApi.attachments.list });
  const powers = useQuery({ queryKey: ["l-powers"], queryFn: listsApi.powerTrains.list });
  const configs = useQuery({ queryKey: ["l-configs"], queryFn: listsApi.configs });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const evaluators = useQuery({ queryKey: ["l-evals"], queryFn: listsApi.evaluators });
  const docTypes = useQuery({ queryKey: ["l-docs"], queryFn: listsApi.docTypes });
  const gateRules = useQuery({ queryKey: ["l-gates"], queryFn: listsApi.gateRules });
  const reasons = useQuery({ queryKey: ["l-reasons"], queryFn: listsApi.reasons });

  const [cType, setCType] = useState(""); const [cBrand, setCBrand] = useState(""); const [cAtt, setCAtt] = useState(""); const [cPow, setCPow] = useState("");
  const [bldg, setBldg] = useState("");
  const bldgEq = useQuery({ queryKey: ["l-bldg-eq", bldg], queryFn: () => listsApi.buildingEquip(bldg), enabled: !!bldg });

  const [evName, setEvName] = useState(""); const [evCampus, setEvCampus] = useState("");
  const [dtName, setDtName] = useState(""); const [dtCode, setDtCode] = useState(""); const [dtTest, setDtTest] = useState(true); const [dtEval, setDtEval] = useState(true); const [dtSched, setDtSched] = useState(false);
  const [gDoc, setGDoc] = useState(""); const [gBldg, setGBldg] = useState(""); const [gTiming, setGTiming] = useState<"none" | "eval" | "schedule">("eval");
  const [rList, setRList] = useState("decline"); const [rLabel, setRLabel] = useState(""); const [rText, setRText] = useState(false);

  const addCfg = useMutation({ mutationFn: () => listsApi.addConfig({ equipment_type_id: cType, brand_id: cBrand, attachment_id: cAtt, power_train_id: cPow }), onSuccess: () => void qc.invalidateQueries({ queryKey: ["l-configs"] }) });
  const togCfg = useMutation({ mutationFn: (v: { id: string; a: boolean }) => listsApi.toggleConfig(v.id, v.a), onSuccess: () => void qc.invalidateQueries({ queryKey: ["l-configs"] }) });
  const setBE = useMutation({ mutationFn: (v: { config_id: string; active: boolean }) => listsApi.setBuildingEquip(bldg, v.config_id, v.active), onSuccess: () => void qc.invalidateQueries({ queryKey: ["l-bldg-eq", bldg] }) });
  const addEv = useMutation({ mutationFn: () => listsApi.addEvaluator(evName, evCampus || null), onSuccess: () => { setEvName(""); void qc.invalidateQueries({ queryKey: ["l-evals"] }); } });
  const togEv = useMutation({ mutationFn: (v: { id: string; a: boolean }) => listsApi.toggleEvaluator(v.id, v.a), onSuccess: () => void qc.invalidateQueries({ queryKey: ["l-evals"] }) });
  const addDt = useMutation({ mutationFn: () => listsApi.addDocType({ name: dtName.trim(), code: dtCode.trim() || null, is_test: dtTest, gates_eval: dtEval, gates_schedule: dtSched }), onSuccess: () => { setDtName(""); setDtCode(""); void qc.invalidateQueries({ queryKey: ["l-docs"] }); } });
  const togDt = useMutation({ mutationFn: (v: { id: string; a: boolean }) => listsApi.toggleDocType(v.id, v.a), onSuccess: () => void qc.invalidateQueries({ queryKey: ["l-docs"] }) });
  const saveGate = useMutation({ mutationFn: () => listsApi.saveGateRule(gDoc, gBldg, gTiming), onSuccess: () => void qc.invalidateQueries({ queryKey: ["l-gates"] }) });
  const addReason = useMutation({ mutationFn: () => listsApi.addReason({ list: rList, label: rLabel.trim(), needs_text: rText }), onSuccess: () => { setRLabel(""); void qc.invalidateQueries({ queryKey: ["l-reasons"] }); } });
  const togReason = useMutation({ mutationFn: (v: { id: string; a: boolean }) => listsApi.toggleReason(v.id, v.a), onSuccess: () => void qc.invalidateQueries({ queryKey: ["l-reasons"] }) });

  const byId = (arr: NamedItem[] | undefined, id: string) => arr?.find((x) => x.id === id)?.name ?? "?";
  const cfgLabel = (c: { equipment_type_id: string; brand_id: string; attachment_id: string; power_train_id: string }) =>
    [byId(types.data, c.equipment_type_id), byId(brands.data, c.brand_id), byId(atts.data, c.attachment_id), byId(powers.data, c.power_train_id)].join(" · ");
  const activeSet = new Set((bldgEq.data ?? []).filter((x) => x.active).map((x) => x.config_id));

  const tabs: { key: Tab; label: string }[] = [
    { key: "equipment", label: "Equipment & brands" }, { key: "building-eq", label: "Location equipment" },
    { key: "evaluators", label: "Certifiers" }, { key: "docs", label: "Documents & gates" }, { key: "other", label: "Agencies, cert types & reasons" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{tabs.map((t) => <button key={t.key} type="button" className={`btn ${tab === t.key ? "btn-primary" : "btn-secondary"}`} onClick={() => setTab(t.key)}>{t.label}</button>)}</div>

      {tab === "equipment" && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <SimpleList title="Equipment types" qKey="l-types" api={listsApi.equipmentTypes} />
            <SimpleList title="Brands" qKey="l-brands" api={listsApi.brands} />
            <SimpleList title="Attachments" qKey="l-atts" api={listsApi.attachments} />
            <SimpleList title="Power trains" qKey="l-powers" api={listsApi.powerTrains} />
          </div>
          <section className="card space-y-3">
            <h3 className="font-bold">Equipment combinations</h3>
            <form className="grid gap-2 sm:grid-cols-5" onSubmit={(e) => { e.preventDefault(); addCfg.mutate(); }}>
              <select required className="field" value={cType} onChange={(e) => setCType(e.target.value)}><option value="">Type…</option>{types.data?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <select required className="field" value={cBrand} onChange={(e) => setCBrand(e.target.value)}><option value="">Brand…</option>{brands.data?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <select required className="field" value={cAtt} onChange={(e) => setCAtt(e.target.value)}><option value="">Attachment…</option>{atts.data?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <select required className="field" value={cPow} onChange={(e) => setCPow(e.target.value)}><option value="">Power…</option>{powers.data?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <button className="btn btn-primary" disabled={addCfg.isPending}>Add combination</button>
            </form>
            {addCfg.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(addCfg.error)}</p>}
            <ul className="divide-y divide-slate-100 text-sm">{configs.data?.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-1.5">
                <span className={c.active ? "" : "line-through text-slate-400"}>{cfgLabel(c)}</span>
                <button type="button" className="btn btn-secondary" onClick={() => togCfg.mutate({ id: c.id, a: !c.active })}>{c.active ? "Turn off" : "Turn on"}</button>
              </li>))}</ul>
          </section>
        </div>)}

      {tab === "building-eq" && (
        <section className="card space-y-3">
          <div className="max-w-sm"><label className="label" htmlFor="be-loc">Location</label>
            <select id="be-loc" className="field" value={bldg} onChange={(e) => setBldg(e.target.value)}>
              <option value="">Choose a location…</option>{locations.data?.map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}
            </select></div>
          {bldg && <ul className="divide-y divide-slate-100 text-sm">{configs.data?.filter((c) => c.active).map((c) => {
            const on = activeSet.has(c.id);
            return <li key={c.id} className="flex items-center justify-between py-2">
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={on} onChange={() => setBE.mutate({ config_id: c.id, active: !on })} />{cfgLabel(c)}</label>
            </li>;
          })}</ul>}
          {setBE.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(setBE.error)}</p>}
        </section>)}

      {tab === "evaluators" && (
        <section className="card space-y-3">
          <h3 className="font-bold">Certifiers</h3>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (evName.trim()) addEv.mutate(); }}>
            <input required className="field max-w-xs" placeholder="Full name" value={evName} onChange={(e) => setEvName(e.target.value)} />
            <select className="field max-w-xs" value={evCampus} onChange={(e) => setEvCampus(e.target.value)}><option value="">Any group…</option>{groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
            <button className="btn btn-primary" disabled={addEv.isPending}>Add Certifier</button>
          </form>
          {addEv.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(addEv.error)}</p>}
          <ul className="divide-y divide-slate-100 text-sm">{evaluators.data?.map((e) => (
            <li key={e.id} className="flex items-center justify-between py-2">
              <span className={e.active ? "" : "line-through text-slate-400"}>{e.full_name}{e.campus_id ? ` · ${groups.data?.find((g) => g.id === e.campus_id)?.name ?? ""}` : ""}</span>
              <button type="button" className="btn btn-secondary" onClick={() => togEv.mutate({ id: e.id, a: !e.active })}>{e.active ? "Turn off" : "Turn on"}</button>
            </li>))}</ul>
        </section>)}

      {tab === "docs" && (
        <div className="space-y-4">
          <section className="card space-y-3">
            <h3 className="font-bold">Document and test types</h3>
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (dtName.trim()) addDt.mutate(); }}>
              <input required className="field max-w-xs" placeholder="Name (e.g. Written Test)" value={dtName} onChange={(e) => setDtName(e.target.value)} />
              <input className="field w-32" placeholder="Code" value={dtCode} onChange={(e) => setDtCode(e.target.value)} />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={dtTest} onChange={(e) => setDtTest(e.target.checked)} />Test</label>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={dtEval} onChange={(e) => setDtEval(e.target.checked)} />Required for eval</label>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={dtSched} onChange={(e) => setDtSched(e.target.checked)} />Required to schedule</label>
              <button className="btn btn-primary" disabled={addDt.isPending}>Add</button>
            </form>
            <ul className="divide-y divide-slate-100 text-sm">{docTypes.data?.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className={d.active ? "font-medium" : "line-through text-slate-400"}>{d.name}{d.code ? ` (${d.code})` : ""}</span>
                {d.gates_schedule && <span className="badge badge-warn">Before scheduling</span>}
                {!d.gates_schedule && d.gates_eval && <span className="badge badge-ok">Same visit</span>}
                <button type="button" className="btn btn-secondary ml-auto" onClick={() => togDt.mutate({ id: d.id, a: !d.active })}>{d.active ? "Turn off" : "Turn on"}</button>
              </li>))}</ul>
          </section>
          <section className="card space-y-3">
            <h3 className="font-bold">Per-location gate overrides</h3>
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (gDoc && gBldg) saveGate.mutate(); }}>
              <select required className="field max-w-xs" value={gDoc} onChange={(e) => setGDoc(e.target.value)}><option value="">Document type…</option>{docTypes.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
              <select required className="field max-w-xs" value={gBldg} onChange={(e) => setGBldg(e.target.value)}><option value="">Location…</option>{locations.data?.map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select>
              <select className="field max-w-xs" value={gTiming} onChange={(e) => setGTiming(e.target.value as "none" | "eval" | "schedule")}>
                <option value="none">Tracking only</option><option value="eval">Same visit (before eval)</option><option value="schedule">Before scheduling</option>
              </select>
              <button className="btn btn-primary" disabled={saveGate.isPending}>Save rule</button>
            </form>
            <ul className="divide-y divide-slate-100 text-sm">{gateRules.data?.map((r) => (
              <li key={r.id} className="py-1.5">{docTypes.data?.find((d) => d.id === r.doc_type_id)?.name ?? "?"} @ {locations.data?.find((l) => l.id === r.building_id)?.code ?? "?"}: <strong>{r.timing}</strong></li>))}</ul>
          </section>
        </div>)}

      {tab === "other" && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <SimpleList title="Agencies" qKey="l-agencies" api={listsApi.agencies} />
            <SimpleList title="Certification types" qKey="l-certs" api={listsApi.certTypes} />
          </div>
          <section className="card space-y-3">
            <h3 className="font-bold">Reason pick-lists</h3>
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (rLabel.trim()) addReason.mutate(); }}>
              <select className="field w-44" value={rList} onChange={(e) => setRList(e.target.value)}>
                {["decline", "cancel", "propose", "eval_feedback", "file_remove"].map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <input required className="field max-w-xs" placeholder="Reason label" value={rLabel} onChange={(e) => setRLabel(e.target.value)} />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={rText} onChange={(e) => setRText(e.target.checked)} />Requires details text</label>
              <button className="btn btn-primary" disabled={addReason.isPending}>Add</button>
            </form>
            <ul className="divide-y divide-slate-100 text-sm">{reasons.data?.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-1.5">
                <span className={r.active ? "" : "line-through text-slate-400"}><strong>{r.list}</strong> · {r.label}{r.needs_text ? " (needs details)" : ""}</span>
                <button type="button" className="btn btn-secondary" onClick={() => togReason.mutate({ id: r.id, a: !r.active })}>{r.active ? "Turn off" : "Turn on"}</button>
              </li>))}</ul>
          </section>
        </div>)}
    </div>
  );
}
