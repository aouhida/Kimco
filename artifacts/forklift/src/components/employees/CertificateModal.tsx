import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { badgesApi } from "@/data/badges";
import { listsApi } from "@/data/lists";
import type { RosterEmployee } from "@/data/employees";
import { fmtDateShort } from "@/employees/employeeHelpers";
import { printCertificateDoc } from "./printEmployee";

interface Props {
  open: boolean;
  employee: RosterEmployee;
  agencyName: string;
  photoUrl: string | null;
  onClose: () => void;
}

/** A9 (EMP-70..73): View certificate preview modal with Client watermark and equipment table. */
export function CertificateModal({ open, employee, agencyName, photoUrl, onClose }: Props) {
  const { role, can, profile } = useAuth();
  const isClient = role === "client";
  const canPrint = !isClient || can("certificate_print") >= 1;
  const [printErr, setPrintErr] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  const cardsQ = useQuery({
    queryKey: ["badge-cards", employee.id],
    queryFn: () => badgesApi.cards(employee.id),
    enabled: open,
  });
  const settingsQ = useQuery({
    queryKey: ["app-settings"],
    queryFn: listsApi.settings,
    enabled: open,
  });
  const logoPath = cardsQ.data?.find((c) => c.logo_path)?.logo_path ?? settingsQ.data?.logo_path ?? null;
  const logoQ = useQuery({
    queryKey: ["badge-logo", logoPath],
    queryFn: () => badgesApi.signed("app-assets", logoPath!),
    enabled: open && !!logoPath,
  });

  if (!open) return null;

  const cards = cardsQ.data ?? [];
  const fullName = `${employee.first_name} ${employee.last_name}`;

  const handlePrint = async () => {
    setPrintErr(null);
    setPrinting(true);
    try {
      await printCertificateDoc({
        employee,
        agencyName,
        cards,
        photoUrl: can("photos") >= 1 ? photoUrl : null,
        logoUrl: logoQ.data ?? null,
        printedBy: profile?.full_name ?? profile?.email ?? "User",
        watermark: isClient,
      });
    } catch (e) {
      setPrintErr(plainMessage(e));
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Certificate for ${fullName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card max-h-[90vh] w-full max-w-4xl space-y-4 overflow-y-auto">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Certificate: {fullName}</h3>
            <p className="text-sm text-slate-600">
              EID {employee.bullhorn_id}
              {isClient ? " · Verification copy" : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canPrint && cards.length > 0 && (
              <button
                type="button"
                className="btn btn-primary min-h-9 h-9 px-3 text-sm"
                disabled={printing}
                onClick={() => void handlePrint()}
              >
                {printing ? "Preparing…" : "Print / Save PDF"}
              </button>
            )}
            <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {cardsQ.isLoading && <p role="status" className="text-sm text-slate-600">Loading…</p>}
        {cardsQ.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(cardsQ.error)}</p>}
        {printErr && <p role="alert" className="text-sm font-semibold text-red-800">{printErr}</p>}

        {!cardsQ.isLoading && !cardsQ.error && cards.length === 0 && (
          <p className="text-sm text-slate-700">No active certifications on file for a certificate.</p>
        )}

        {cards.length > 0 && (
          <>
            <p className="text-xs text-slate-600">
              {cards.length} card{cards.length === 1 ? "" : "s"} · Expires {fmtDateShort(cards[0]!.expires_on)}
              {isClient ? " · Verification copy only — not valid as an operator license." : ""}
            </p>

            <div className="space-y-3 overflow-x-auto">
              {cards.map((c) => (
                <div key={c.card_no} className="relative inline-block">
                  {isClient && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
                    >
                      <span className="-rotate-12 select-none text-center text-sm font-extrabold tracking-wide text-red-700/25">
                        VERIFICATION COPY · NOT VALID AS A LICENSE
                      </span>
                    </div>
                  )}
                  <div className="badge-fold">
                    <div className="badge-face">
                      <div style={{ display: "flex", alignItems: "center", gap: 6, height: "0.35in" }}>
                        {logoQ.data && <img src={logoQ.data} alt="" style={{ maxHeight: "0.3in", maxWidth: "0.9in" }} />}
                        <strong style={{ fontSize: "8.5pt" }}>{c.card_title ?? "Forklift Operator Certificate"}</strong>
                      </div>
                      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                        <div style={{ width: "0.95in", height: "1.2in", border: "1px solid #000", flex: "none" }}>
                          {can("photos") >= 1 && photoUrl ? (
                            <img src={photoUrl} alt={`Photo of ${fullName}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                          ) : null}
                        </div>
                        <div>
                          <div style={{ fontSize: "10pt", fontWeight: 700 }}>{fullName}</div>
                          <div>EID {employee.bullhorn_id}</div>
                          <div>Agency: {agencyName}</div>
                          <div>Location: {c.building} ({c.group_name})</div>
                          <div style={{ fontSize: "6.5pt" }}>{c.location}</div>
                          <div>Issued {fmtDateShort(c.issued_on)}</div>
                          <div><strong>Expires {fmtDateShort(c.expires_on)}</strong></div>
                          <div>Card {c.card_no}</div>
                        </div>
                      </div>
                      <div style={{ marginTop: 6, display: "flex", justifyContent: "space-between" }}>
                        <span>Operator signature: ____________________</span>
                        <span>Instructor: {c.instructor ?? "—"}</span>
                      </div>
                    </div>
                    <div className="badge-face">
                      <div style={{ fontSize: "6.5pt" }}>{c.card_legal_text}</div>
                      <table style={{ width: "100%", marginTop: 4, fontSize: "6.5pt", borderCollapse: "collapse" }}>
                        <thead>
                          <tr>
                            {["Type", "Brand", "Attachment", "Power", "Eval date", "Location"].map((h) => (
                              <th key={h} style={{ textAlign: "left", borderBottom: "1px solid #000" }}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {c.lines.map((l, i) => (
                            <tr key={i}>
                              <td>{l.type}</td>
                              <td>{l.brand}</td>
                              <td>{l.attachment}</td>
                              <td>{l.power}</td>
                              <td>{fmtDateShort(l.eval_date)}</td>
                              <td>{l.buildings || c.building}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div style={{ marginTop: 4, fontSize: "6.5pt", fontWeight: 700 }}>
                        Valid only with active employment.
                        {c.card_count > 1 ? ` Card ${c.card_index} of ${c.card_count} for this person.` : ""}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <h4 className="text-sm font-bold text-slate-900">Equipment on these cards</h4>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="p-2">Card number</th>
                      <th className="p-2">Equipment</th>
                      <th className="p-2">Brand</th>
                      <th className="p-2">Attachment</th>
                      <th className="p-2">Power</th>
                      <th className="p-2">Location</th>
                      <th className="p-2">Eval date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {cards.flatMap((c) =>
                      c.lines.map((l, i) => (
                        <tr key={`${c.card_no}-${i}`}>
                          <td className="p-2 font-mono">{c.card_no}</td>
                          <td className="p-2 font-medium">{l.type}</td>
                          <td className="p-2">{l.brand}</td>
                          <td className="p-2">{l.attachment}</td>
                          <td className="p-2">{l.power}</td>
                          <td className="p-2">{l.buildings || c.building}</td>
                          <td className="p-2 whitespace-nowrap">{fmtDateShort(l.eval_date)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
