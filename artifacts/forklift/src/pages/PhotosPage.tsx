import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage, unwrap } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { rosterApi } from "@/data/roster";
import { employeesApi } from "@/data/employees";

const MAX_SIDE = 800;
type Status = "ready" | "none" | "terminated" | "bad-type" | "uploading" | "done" | "failed";
interface Item { file: File; eid: string | null; name: string | null; status: Status; note?: string }

const LABEL: Record<Status, [string, string]> = {
  ready: ["Ready", "badge-ok"], none: ["No matching EID", "badge-bad"], terminated: ["Terminated employee", "badge-warn"],
  "bad-type": ["Use JPEG or PNG", "badge-bad"], uploading: ["Uploading…", "badge-off"], done: ["Uploaded", "badge-ok"], failed: ["Failed", "badge-bad"],
};

async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("resize"))), "image/jpeg", 0.88));
}

export function PhotosPage() {
  const qc = useQueryClient();
  const people = useQuery({ queryKey: ["people"], queryFn: rosterApi.people });
  const byEid = useMemo(() => new Map(people.data?.map((p) => [String(p.bullhorn_id), p])), [people.data]);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  const classify = (file: File): Item => {
    const m = /^(\d{1,12})/.exec(file.name.replace(/\.[^.]+$/, ""));
    const eid = m ? String(Number(m[1])) : null;
    const p = eid ? byEid.get(eid) : undefined;
    const name = p ? `${p.first_name} ${p.last_name}` : null;
    if (!/^image\/(jpeg|png)$/.test(file.type)) return { file, eid, name, status: "bad-type" };
    if (!p) return { file, eid, name, status: "none" };
    return { file, eid, name, status: p.employee_status === "active" ? "ready" : "terminated" };
  };
  const pick = (files: FileList | null) => setItems(files ? Array.from(files).slice(0, 200).map(classify) : []);

  const upload = async () => {
    setBusy(true);
    const set = (i: number, patch: Partial<Item>) => setItems((cur) => cur.map((x, k) => (k === i ? { ...x, ...patch } : x)));
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.status !== "ready" || !it.eid) continue;
      set(i, { status: "uploading" });
      try {
        const blob = await shrink(it.file);
        if (blob.size > 2_000_000) throw new Error("That photo is still over 2 MB after resizing.");
        const path = `${it.eid}/photo.jpg`;
        unwrap("upload photo", await supabase().storage.from("employee-photos").upload(path, blob, { upsert: true, contentType: "image/jpeg" }));
        await employeesApi.setPhoto(Number(it.eid), path);
        set(i, { status: "done" });
      } catch (e) { set(i, { status: "failed", note: plainMessage(e) }); }
    }
    setBusy(false);
    void qc.invalidateQueries({ queryKey: ["people"] });
  };

  const ready = items.filter((i) => i.status === "ready").length;
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-slate-700">Name each photo with the Employee ID, for example <code>99000001.jpg</code>. Photos are resized here before upload. A new photo replaces the old one. JPEG or PNG only. Up to 200 at a time.</p>
      <div className="card max-w-xl"><label className="label" htmlFor="p-files">Choose photos</label>
        <input id="p-files" type="file" multiple accept="image/jpeg,image/png" className="field pt-2" onChange={(e) => pick(e.target.files)} /></div>
      {people.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(people.error)}</p>}
      {items.length > 0 && (
        <>
          <div className="flex items-center gap-3"><span>{items.length} files, {ready} ready</span>
            <button className="btn btn-primary" disabled={busy || ready === 0} onClick={() => void upload()}>Upload {ready} photo{ready === 1 ? "" : "s"}</button></div>
          <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><caption className="sr-only">Photos to upload</caption>
            <thead className="bg-slate-100"><tr><th className="p-3">File</th><th className="p-3">EID</th><th className="p-3">Person</th><th className="p-3">Status</th></tr></thead>
            <tbody>{items.map((it, i) => <tr key={i} className="border-t border-slate-200"><td className="p-3">{it.file.name}</td><td className="p-3">{it.eid}</td><td className="p-3">{it.name}</td>
              <td className="p-3"><span className={`badge ${LABEL[it.status][1]}`}>{LABEL[it.status][0]}</span>{it.note && <span className="ml-2 text-red-800">{it.note}</span>}</td></tr>)}</tbody></table></div>
        </>
      )}
    </div>
  );
}
