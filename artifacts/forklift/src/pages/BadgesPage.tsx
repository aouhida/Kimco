import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { rosterApi, type PersonRow } from "@/data/roster";
import { badgesApi, type Card } from "@/data/badges";

const fmt = (d: string) => { const [y, m, day] = d.split("-"); return `${m}/${day}/${y}`; };

function CardView({ c, name, eid, agency, photo, logo }: { c: Card; name: string; eid: number; agency: string; photo: string | null; logo: string | null }) {
  return (
    <div className="badge-fold">
      <div className="badge-face">
        <div style={{ display: "flex", alignItems: "center", gap: 6, height: "0.35in" }}>
          {logo && <img src={logo} alt="" decoding="sync" style={{ maxHeight: "0.3in", maxWidth: "0.9in" }} />}
          <strong style={{ fontSize: "8.5pt" }}>{c.card_title}</strong>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <div style={{ width: "0.95in", height: "1.2in", border: "1px solid #000", flex: "none" }}>
            {photo ? <img src={photo} alt={`Photo of ${name}`} decoding="sync" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
          </div>
          <div>
            <div style={{ fontSize: "10pt", fontWeight: 700 }}>{name}</div>
            <div>EID {eid}</div><div>Agency: {agency}</div>
            <div>Location: {c.building} ({c.group_name})</div><div style={{ fontSize: "6.5pt" }}>{c.location}</div>
            <div>Issued {fmt(c.issued_on)}</div><div><strong>Expires {fmt(c.expires_on)}</strong></div>
            <div>Card {c.card_no}</div>
          </div>
        </div>
        <div style={{ marginTop: 6, display: "flex", justifyContent: "space-between" }}>
          <span>Operator signature: ____________________</span><span>Instructor: {c.instructor ?? "—"}</span>
        </div>
      </div>
      <div className="badge-face">
        <div style={{ fontSize: "6.5pt" }}>{c.card_legal_text}</div>
        <table style={{ width: "100%", marginTop: 4, fontSize: "6.5pt", borderCollapse: "collapse" }}>
          <thead><tr>{["Type", "Brand", "Attachment", "Power", "Eval date", "Bldg"].map((h) => <th key={h} style={{ textAlign: "left", borderBottom: "1px solid #000" }}>{h}</th>)}</tr></thead>
          <tbody>{c.lines.map((l, i) => <tr key={i}><td>{l.type}</td><td>{l.brand}</td><td>{l.attachment}</td><td>{l.power}</td><td>{fmt(l.eval_date)}</td><td>{l.buildings}</td></tr>)}</tbody>
        </table>
        <div style={{ position: "relative", marginTop: 4, fontSize: "6.5pt", fontWeight: 700 }}>Valid only with active employment.{c.card_count > 1 ? ` Card ${c.card_index} of ${c.card_count} for this person.` : ""}</div>
      </div>
    </div>
  );
}

async function waitForImages(root: HTMLElement | null) {
  if (!root) return;
  const imgs = Array.from(root.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return img.decode?.().catch(() => {}) ?? Promise.resolve();
      return new Promise<void>((resolve) => {
        img.addEventListener("load", () => { void (img.decode?.().catch(() => {}) ?? Promise.resolve()).then(() => resolve()); }, { once: true });
        img.addEventListener("error", () => resolve(), { once: true });
      });
    })
  );
}

export function BadgesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const printAreaRef = useRef<HTMLDivElement | null>(null);
  const people = useQuery({ queryKey: ["people"], queryFn: rosterApi.people });
  const prints = useQuery({ queryKey: ["badge-prints"], queryFn: badgesApi.prints });
  const [q, setQ] = useState("");
  const [p, setP] = useState<PersonRow | null>(null);

  const cards = useQuery({ queryKey: ["badge-cards", p?.employee_id], queryFn: () => badgesApi.cards(p!.employee_id), enabled: !!p });
  const emp = useQuery({ queryKey: ["badge-emp", p?.employee_id], queryFn: async () => (await badgesApi.employee(p!.employee_id))[0] ?? null, enabled: !!p });
  const photo = useQuery({ queryKey: ["badge-photo", emp.data?.photo_path], queryFn: () => badgesApi.signed("employee-photos", emp.data!.photo_path!), enabled: !!emp.data?.photo_path });

  // Fetch all unique per-account logos in parallel
  const logoPaths = useMemo(
    () => [...new Set((cards.data ?? []).map((c) => c.logo_path).filter((x): x is string => !!x))].sort(),
    [cards.data]
  );
  const logos = useQuery({
    queryKey: ["badge-logos", logoPaths.join("|")],
    queryFn: async () => {
      const entries = await Promise.all(logoPaths.map(async (path) => [path, await badgesApi.signed("app-assets", path)] as const));
      return Object.fromEntries(entries) as Record<string, string | null>;
    },
    enabled: logoPaths.length > 0,
  });

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (people.data ?? []).filter((x) => x.employee_status === "active" && (!t || `${x.first_name} ${x.last_name} ${x.bullhorn_id}`.toLowerCase().includes(t))).slice(0, 30);
  }, [people.data, q]);
  const stat = (id: string) => prints.data?.find((s) => s.employee_id === id);

  const assetsLoading = photo.isLoading || (logoPaths.length > 0 && logos.isLoading);

  const print = useMutation({
    mutationFn: async () => {
      await Promise.all([
        badgesApi.issue(p!.employee_id),
        waitForImages(printAreaRef.current),
      ]);
      window.print();
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["badge-prints"] }); },
  });

  const name = p ? `${p.first_name} ${p.last_name}` : "";
  const pages: Card[][] = []; (cards.data ?? []).forEach((c, i) => { if (i % 4 === 0) pages.push([]); pages[pages.length - 1]!.push(c); });
  const problem = !p ? null : !emp.data?.photo_path && emp.data ? "This person has no photo. Upload one first." : cards.data?.length === 0 ? "No active certifications, so there is nothing to print." : null;

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <p className="max-w-3xl text-slate-700">Pick a person to preview their cards. Printing records a reprint number for each card. Print at 100% scale, cut on the solid line, fold on the dashed line, then laminate.</p>
        <div className="card max-w-2xl">
          <label className="label" htmlFor="b-q">Find a person</label>
          <input id="b-q" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or EID" />
          <ul className="mt-2 max-h-72 space-y-1 overflow-auto">{list.map((x) => { const s = stat(x.employee_id); return (
            <li key={x.employee_id}><button type="button" className={`btn w-full justify-between ${p?.employee_id === x.employee_id ? "btn-primary" : "btn-secondary"}`} onClick={() => setP(x)}>
              <span>{x.first_name} {x.last_name} ({x.bullhorn_id})</span><span className="text-xs font-normal">{s ? `Printed ${s.times_printed}×, last ${new Date(s.last_printed).toLocaleDateString()}` : "Never printed"}</span></button></li>); })}</ul>
        </div>
        {(people.error || cards.error) && <p role="alert" className="font-semibold text-red-800">{plainMessage(people.error ?? cards.error)}</p>}
        {p && problem && <p role="alert" className="font-semibold text-amber-900">{problem}</p>}
        {p && !problem && cards.data && cards.data.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold">{cards.data.length} card{cards.data.length > 1 ? "s" : ""} for {name}</span>
            {can("badges") >= 2 ? (
              <button type="button" className="btn btn-primary" disabled={print.isPending || assetsLoading} onClick={() => print.mutate()}>
                {assetsLoading ? "Loading badge photo…" : print.isPending ? "Recording print…" : "Print and record"}
              </button>
            ) : <span className="text-sm text-slate-700">Your login can preview but not print.</span>}
          </div>)}
        {print.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(print.error)}</p>}
      </div>

      {p && !problem && cards.data && (
        <div ref={printAreaRef} className="print-area overflow-x-auto space-y-3">
          {pages.map((pg, i) => (
            <div key={i} className="badge-sheet space-y-3">
              {pg.map((c) => (
                <CardView key={c.card_no} c={c} name={name} eid={p.bullhorn_id} agency={emp.data?.agencies?.name ?? "Kimco"}
                  photo={photo.data ?? null} logo={c.logo_path ? (logos.data?.[c.logo_path] ?? null) : null} />
              ))}
            </div>
          ))}
        </div>)}
    </div>
  );
}
