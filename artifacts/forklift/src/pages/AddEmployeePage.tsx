import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { setupApi } from "@/data/setup";
import { employeesApi } from "@/data/employees";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";

export function AddEmployeePage() {
  const qc = useQueryClient();
  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const agencies = useQuery({ queryKey: ["agencies"], queryFn: async () => unwrap<{ id: string; name: string }[]>("select agencies", await supabase().from("agencies").select("id,name").eq("active", true).order("name")) });
  const [eid, setEid] = useState(""); const [first, setFirst] = useState(""); const [last, setLast] = useState("");
  const [acct, setAcct] = useState(""); const [building, setBuilding] = useState(""); const [agency, setAgency] = useState("");
  const [done, setDone] = useState<string | null>(null);

  const groupIds = new Set(groups.data?.filter((g) => g.client_id === acct).map((g) => g.id));
  const options = locations.data?.filter((l) => l.active && groupIds.has(l.campus_id)) ?? [];
  const add = useMutation({
    mutationFn: () => employeesApi.add({ eid, firstName: first, lastName: last, building, agency: agency || null }),
    onSuccess: () => { setDone(`${first} ${last} (EID ${eid}) was added.`); setEid(""); setFirst(""); setLast(""); void qc.invalidateQueries({ queryKey: ["people"] }); },
  });

  return (
    <form className="card max-w-2xl space-y-4" onSubmit={(e) => { e.preventDefault(); setDone(null); add.mutate(); }}>
      <p className="text-slate-700">The Employee ID is the Bullhorn ID. It cannot be changed later.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor="a-eid">Employee ID</label><input id="a-eid" required inputMode="numeric" pattern="\d{1,12}" className="field" value={eid} onChange={(e) => setEid(e.target.value)} /></div>
        <div><label className="label" htmlFor="a-first">First name</label><input id="a-first" required className="field" value={first} onChange={(e) => setFirst(e.target.value)} /></div>
        <div><label className="label" htmlFor="a-last">Last name</label><input id="a-last" required className="field" value={last} onChange={(e) => setLast(e.target.value)} /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor="a-acct">Account</label>
          <select id="a-acct" required className="field" value={acct} onChange={(e) => { setAcct(e.target.value); setBuilding(""); }}><option value="">Choose…</option>{accounts.data?.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div><label className="label" htmlFor="a-loc">Home location</label>
          <select id="a-loc" required className="field" value={building} onChange={(e) => setBuilding(e.target.value)} disabled={!acct}><option value="">Choose…</option>{options.map((l) => <option key={l.id} value={l.id}>{l.code} – {l.city}, {l.state}</option>)}</select></div>
        <div><label className="label" htmlFor="a-ag">Agency</label>
          <select id="a-ag" className="field" value={agency} onChange={(e) => setAgency(e.target.value)}><option value="">Kimco (default)</option>{agencies.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      </div>
      <button className="btn btn-primary" disabled={add.isPending}>Add employee</button>
      {done && <p role="status" className="font-semibold text-green-800">{done}</p>}
      {add.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(add.error)}</p>}
    </form>
  );
}
