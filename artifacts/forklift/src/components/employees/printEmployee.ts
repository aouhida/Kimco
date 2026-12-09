import { badgesApi, type Card } from "@/data/badges";
import { reportsApi } from "@/data/reports";
import type { RosterEmployee } from "@/data/employees";
import type { WrittenTestRow } from "@/data/records";
import type { CertRow, EvalLogItem } from "@/data/evals";
import type { Group, Location } from "@/data/setup";
import type { DocTypeRow } from "@/data/lists";
import type { CertType } from "@/data/appointments";
import { fmtDateShort, formatLocationCode } from "@/employees/employeeHelpers";

const esc = (s: unknown): string =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function openPrintWindow(title: string, bodyHtml: string, extraCss = ""): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    if (!win || !doc) {
      iframe.remove();
      resolve();
      return;
    }

    doc.open();
    doc.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; padding: 24px; font-size: 12px; line-height: 1.4; }
  .pr-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 2px solid #1d3d6e; padding-bottom: 10px; margin-bottom: 16px; }
  .pr-logo { max-height: 44px; max-width: 160px; object-fit: contain; }
  .pr-title { font-size: 18px; font-weight: 700; margin: 0; color: #102443; }
  .pr-sub { font-size: 12px; color: #475569; margin: 2px 0 0; }
  .pr-person { display: flex; gap: 16px; align-items: flex-start; margin-bottom: 16px; }
  .pr-photo { width: 96px; height: 120px; border: 1px solid #cbd5e1; display: flex; align-items: center; justify-content: center; font-size: 11px; color: #64748b; overflow: hidden; flex-shrink: 0; }
  .pr-photo img { width: 100%; height: 100%; object-fit: cover; }
  .pr-kv { border-collapse: collapse; flex: 1; }
  .pr-kv th, .pr-kv td { text-align: left; padding: 4px 8px; border-bottom: 1px solid #e2e8f0; }
  .pr-kv th { width: 140px; color: #475569; font-weight: 600; }
  h3 { font-size: 13px; font-weight: 700; margin: 16px 0 6px; color: #102443; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; }
  table.pr-table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 10px; }
  table.pr-table th, table.pr-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  table.pr-table th { background: #f8fafc; font-weight: 600; border-bottom: 1px solid #94a3b8; }
  .pr-foot { margin-top: 24px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
  .muted { color: #64748b; }
  .badge-sheet { width: 7.5in; break-after: page; page-break-after: always; }
  .badge-sheet:last-child { break-after: auto; page-break-after: auto; }
  ${extraCss}
  @media print {
    body { padding: 0; }
  }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`);
    doc.close();

    const cleanup = () => {
      iframe.remove();
      resolve();
    };

    const imgs = Array.from(doc.images);
    Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) return img.decode?.().catch(() => {}) ?? Promise.resolve();
        return new Promise<void>((res) => {
          img.addEventListener("load", () => { void (img.decode?.().catch(() => {}) ?? Promise.resolve()).then(() => res()); }, { once: true });
          img.addEventListener("error", () => res(), { once: true });
        });
      })
    ).then(() => {
      win.addEventListener("afterprint", cleanup, { once: true });
      win.focus();
      win.print();
      // Fallback cleanup if a browser does not fire afterprint on iframes
      setTimeout(() => { if (iframe.isConnected) cleanup(); }, 1000);
    });
  });
}

function cardHtml(
  c: Card,
  name: string,
  eid: number,
  agency: string,
  photoUrl: string | null,
  logoUrl: string | null,
  watermark: boolean
): string {
  const wm = watermark
    ? `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;font-size:10pt;font-weight:800;color:rgba(185,28,28,0.22);transform:rotate(-20deg);text-align:center;line-height:1.1">VERIFICATION COPY<br>NOT VALID AS A LICENSE</div>`
    : "";
  return `<div class="badge-fold" style="position:relative;display:flex;width:6.75in;height:2.125in;border:1px solid #000;box-sizing:border-box;background:#fff;margin-bottom:10px;page-break-inside:avoid;">
    ${wm}
    <div style="width:3.375in;height:2.125in;box-sizing:border-box;padding:0.1in;font-size:7.5pt;line-height:1.2;color:#000;overflow:hidden;">
      <div style="display:flex;align-items:center;gap:6px;height:0.35in;">
        ${logoUrl ? `<img src="${esc(logoUrl)}" alt="" style="max-height:0.3in;max-width:0.9in;" />` : ""}
        <strong style="font-size:8.5pt;">${esc(c.card_title ?? "Forklift Operator Certificate")}</strong>
      </div>
      <div style="display:flex;gap:8px;margin-top:4px;">
        <div style="width:0.95in;height:1.2in;border:1px solid #000;flex:none;overflow:hidden;">
          ${photoUrl ? `<img src="${esc(photoUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;" />` : ""}
        </div>
        <div>
          <div style="font-size:10pt;font-weight:700;">${esc(name)}</div>
          <div>EID ${eid}</div>
          <div>Agency: ${esc(agency)}</div>
          <div>Location: ${esc(c.building)} (${esc(c.group_name)})</div>
          <div style="font-size:6.5pt;">${esc(c.location)}</div>
          <div>Issued ${esc(fmtDateShort(c.issued_on))}</div>
          <div><strong>Expires ${esc(fmtDateShort(c.expires_on))}</strong></div>
          <div>Card ${esc(c.card_no)}</div>
        </div>
      </div>
      <div style="margin-top:6px;display:flex;justify-content:space-between;">
        <span>Operator signature: ____________________</span>
        <span>Instructor: ${esc(c.instructor ?? "—")}</span>
      </div>
    </div>
    <div style="width:3.375in;height:2.125in;box-sizing:border-box;padding:0.1in;font-size:7.5pt;line-height:1.2;color:#000;overflow:hidden;border-left:1px dashed #000;">
      <div style="font-size:6.5pt;">${esc(c.card_legal_text ?? "")}</div>
      <table style="width:100%;margin-top:4px;font-size:6.5pt;border-collapse:collapse;">
        <thead><tr>
          <th style="text-align:left;border-bottom:1px solid #000;">Type</th>
          <th style="text-align:left;border-bottom:1px solid #000;">Brand</th>
          <th style="text-align:left;border-bottom:1px solid #000;">Attachment</th>
          <th style="text-align:left;border-bottom:1px solid #000;">Power</th>
          <th style="text-align:left;border-bottom:1px solid #000;">Eval date</th>
          <th style="text-align:left;border-bottom:1px solid #000;">Location</th>
        </tr></thead>
        <tbody>
          ${(c.lines ?? [])
            .map(
              (l) =>
                `<tr><td>${esc(l.type)}</td><td>${esc(l.brand)}</td><td>${esc(l.attachment)}</td><td>${esc(l.power)}</td><td>${esc(
                  fmtDateShort(l.eval_date)
                )}</td><td>${esc(l.buildings || c.building)}</td></tr>`
            )
            .join("")}
        </tbody>
      </table>
      <div style="margin-top:4px;font-size:6.5pt;font-weight:700;">
        Valid only with active employment.${c.card_count > 1 ? ` Card ${c.card_index} of ${c.card_count} for this person.` : ""}
      </div>
    </div>
  </div>`;
}

/** A8 (EMP-60..62): Print clean employee certification record and log via log_print. */
export async function printEmployeeRecord(args: {
  employee: RosterEmployee;
  agencyName: string;
  homeLocationLabel: string;
  homeGroupName: string;
  photoUrl: string | null;
  logoUrl: string | null;
  printedBy: string;
  canPhotos: boolean;
  canTests: boolean;
  canEvals: boolean;
  records: WrittenTestRow[];
  certs: CertRow[];
  evals: EvalLogItem[];
  docTypes: DocTypeRow[];
  certTypes: CertType[];
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
}) {
  const {
    employee,
    agencyName,
    homeLocationLabel,
    homeGroupName,
    photoUrl,
    logoUrl,
    printedBy,
    canPhotos,
    canTests,
    canEvals,
    records,
    certs,
    evals,
    docTypes,
    certTypes,
    locById,
    groupById,
    dupCodes,
  } = args;

  const currentCerts = certs.filter((c) => ["Active", "Expiring", "Expired"].includes(c.status));
  const historyCerts = certs.filter((c) => !["Active", "Expiring", "Expired"].includes(c.status));
  const activeCerts = currentCerts.filter((c) => c.status !== "Expired");
  const cardExpires = activeCerts.length ? [...activeCerts.map((c) => c.expires_on)].sort()[0] : null;

  const docById = new Map(docTypes.map((d) => [d.id, d]));
  const certTypeById = new Map(certTypes.map((ct) => [ct.id, ct]));

  const certRowHtml = (c: CertRow) => {
    const locLabel = formatLocationCode(c.cert_building_id, locById, groupById, dupCodes, c.cert_building, c.cert_campus);
    return `<tr>
      <td>${esc(c.equipment_type)}</td>
      <td>${esc(c.brand)}</td>
      <td>${esc(c.attachment)}</td>
      <td>${esc(c.power_train)}</td>
      <td>${esc(locLabel)}</td>
      <td>${esc(fmtDateShort(c.issued_on))}</td>
      <td>${esc(fmtDateShort(c.expires_on))}</td>
      <td>${esc(c.status)}${c.void_reason ? ` · ${esc(c.void_reason)}` : ""}</td>
    </tr>`;
  };

  const certHead = `<thead><tr><th>Equipment</th><th>Brand</th><th>Attachment</th><th>Power</th><th>Location</th><th>Eval date</th><th>Expires</th><th>Status</th></tr></thead>`;

  const body = `
    <div class="pr-head">
      <div>
        <h1 class="pr-title">Employee certification record</h1>
        <p class="pr-sub">${esc(employee.first_name)} ${esc(employee.last_name)} · EID ${employee.bullhorn_id}</p>
      </div>
      ${logoUrl ? `<img class="pr-logo" src="${esc(logoUrl)}" alt="" />` : ""}
    </div>

    <div class="pr-person">
      ${canPhotos ? `<div class="pr-photo">${photoUrl ? `<img src="${esc(photoUrl)}" alt="Photo" />` : "No photo"}</div>` : ""}
      <table class="pr-kv">
        <tbody>
          <tr><th>Name</th><td>${esc(employee.first_name)} ${esc(employee.last_name)}</td></tr>
          <tr><th>EID</th><td>${employee.bullhorn_id}</td></tr>
          <tr><th>Agency</th><td>${esc(agencyName)}</td></tr>
          <tr><th>Home location</th><td>${esc(homeLocationLabel)}${homeGroupName && !homeLocationLabel.includes(homeGroupName) ? ` · ${esc(homeGroupName)}` : ""}</td></tr>
          <tr><th>Status</th><td>${employee.status === "active" ? "Active" : `Terminated ${esc(fmtDateShort(employee.status_date))}`}</td></tr>
          <tr><th>Card expires</th><td>${cardExpires ? esc(fmtDateShort(cardExpires)) : "No active certifications"}</td></tr>
        </tbody>
      </table>
    </div>

    ${
      canTests
        ? `<h3>Training and certification records</h3>
          ${
            records.length
              ? `<table class="pr-table"><thead><tr><th>Date</th><th>Documentation type</th><th>Certification type</th><th>Location</th><th>Result</th><th>Proctor</th></tr></thead><tbody>
                ${records
                  .map((r) => {
                    const dt = docById.get(r.doc_type_id);
                    const ct = certTypeById.get(r.cert_type_id);
                    const loc = formatLocationCode(r.building_id, locById, groupById, dupCodes);
                    const res = dt?.is_test ? `${r.passed ? "Pass" : "Fail"}${r.score != null ? ` (${r.score})` : ""}` : "On record";
                    return `<tr><td>${esc(fmtDateShort(r.test_date))}</td><td>${esc(dt?.name ?? "—")}</td><td>${esc(ct?.name ?? "—")}</td><td>${esc(loc)}</td><td>${esc(res)}</td><td>${esc(r.proctor ?? "—")}</td></tr>`;
                  })
                  .join("")}
              </tbody></table>`
              : `<p class="muted">No training records on file.</p>`
          }`
        : ""
    }

    <h3>Current certifications</h3>
    ${currentCerts.length ? `<table class="pr-table">${certHead}<tbody>${currentCerts.map(certRowHtml).join("")}</tbody></table>` : `<p class="muted">No current certifications.</p>`}

    <h3>Certification history</h3>
    ${historyCerts.length ? `<table class="pr-table">${certHead}<tbody>${historyCerts.map(certRowHtml).join("")}</tbody></table>` : `<p class="muted">No replaced or void certifications.</p>`}

    ${
      canEvals
        ? `<h3>Eval history</h3>
          ${
            evals.length
              ? `<table class="pr-table"><thead><tr><th>Date</th><th>Type</th><th>Equipment</th><th>Location</th><th>Certifier</th><th>Result</th><th>Notes</th></tr></thead><tbody>
                ${evals
                  .map((x) => {
                    const loc = formatLocationCode(x.building_id, locById, groupById, dupCodes, x.building, x.campus);
                    const note = x.replaced_by
                      ? `Corrected${x.correction_reason ? `: ${x.correction_reason}` : ""}`
                      : x.corrects
                      ? "Correction"
                      : x.notes ?? "";
                    return `<tr><td>${esc(fmtDateShort(x.eval_date))}</td><td>${esc(x.cert_type ?? "—")}</td><td>${esc(x.equipment_type)} · ${esc(x.brand)} · ${esc(x.attachment)} · ${esc(x.power_train)}</td><td>${esc(loc)}</td><td>${esc(x.evaluator)}</td><td>${x.passed ? "Pass" : "Fail"}</td><td>${esc(note)}</td></tr>`;
                  })
                  .join("")}
              </tbody></table>`
              : `<p class="muted">No evals on file.</p>`
          }`
        : ""
    }

    <div class="pr-foot">
      <span>Printed by ${esc(printedBy)}</span>
      <span>${esc(new Date().toLocaleString())}</span>
    </div>
  `;

  await reportsApi.logPrint("Printed employee record", employee.id);
  openPrintWindow(`Employee record — ${employee.first_name} ${employee.last_name}`, body);
}

/** A9 (EMP-72): Print verification certificate and log via log_print. */
export async function printCertificateDoc(args: {
  employee: RosterEmployee;
  agencyName: string;
  cards: Card[];
  photoUrl: string | null;
  logoUrl: string | null;
  printedBy: string;
  watermark: boolean;
}) {
  const { employee, agencyName, cards, photoUrl, logoUrl, printedBy, watermark } = args;
  const fullName = `${employee.first_name} ${employee.last_name}`;

  const body = `
    <div class="pr-head">
      <div>
        <h1 class="pr-title">Certification record</h1>
        <p class="pr-sub">${esc(fullName)} · EID ${employee.bullhorn_id}${cards[0] ? ` · Card expires ${esc(fmtDateShort(cards[0].expires_on))}` : ""}</p>
      </div>
      ${logoUrl ? `<img class="pr-logo" src="${esc(logoUrl)}" alt="" />` : ""}
    </div>
    ${watermark ? `<p class="muted" style="font-weight:600;margin-bottom:10px;">VERIFICATION COPY · NOT VALID AS A LICENSE</p>` : ""}
    ${cards.map((c) => cardHtml(c, fullName, employee.bullhorn_id, agencyName, photoUrl, logoUrl, watermark)).join("")}
    <h3>Equipment on these cards</h3>
    <table class="pr-table">
      <thead><tr><th>Card number</th><th>Equipment</th><th>Brand</th><th>Attachment</th><th>Power</th><th>Location</th><th>Eval date</th></tr></thead>
      <tbody>
        ${cards
          .flatMap((c) =>
            (c.lines ?? []).map(
              (l) =>
                `<tr><td>${esc(c.card_no)}</td><td>${esc(l.type)}</td><td>${esc(l.brand)}</td><td>${esc(l.attachment)}</td><td>${esc(l.power)}</td><td>${esc(
                  l.buildings || c.building
                )}</td><td>${esc(fmtDateShort(l.eval_date))}</td></tr>`
            )
          )
          .join("")}
      </tbody>
    </table>
    <div class="pr-foot">
      <span>Printed by ${esc(printedBy)}</span>
      <span>${esc(new Date().toLocaleString())}</span>
    </div>
  `;

  await reportsApi.logPrint("Printed certificate", employee.id);
  openPrintWindow(`Certificate — ${fullName}`, body);
}

/** EMP-41: Print official employee badge cards (calls badge_cards, then issue_badges, then prints at 100% scale). */
export async function printEmployeeBadges(args: {
  employee: RosterEmployee;
  agencyName: string;
  logoPath: string | null;
}): Promise<{ count: number; message: string }> {
  const { employee, agencyName, logoPath } = args;
  // Fetch cards and photo signed URL in parallel
  const [cards, photoUrl] = await Promise.all([
    badgesApi.cards(employee.id),
    employee.photo_path ? badgesApi.signed("employee-photos", employee.photo_path) : Promise.resolve(null),
  ]);
  if (!cards.length) {
    throw new Error("No active certifications to print.");
  }

  // Record print and fetch all unique per-card logos in parallel
  const uniqueLogos = [...new Set(cards.map((c) => c.logo_path || logoPath).filter((x): x is string => !!x))];
  const [, logoEntries] = await Promise.all([
    badgesApi.issue(employee.id),
    Promise.all(uniqueLogos.map(async (path) => [path, await badgesApi.signed("app-assets", path)] as const)),
  ]);
  const logoMap = Object.fromEntries(logoEntries) as Record<string, string | null>;

  const fullName = `${employee.first_name} ${employee.last_name}`;
  const pages: Card[][] = [];
  cards.forEach((c, i) => {
    if (i % 4 === 0) pages.push([]);
    pages[pages.length - 1]!.push(c);
  });

  const body = pages
    .map(
      (pg) =>
        `<div class="badge-sheet">${pg
          .map((c) => {
            const lp = c.logo_path || logoPath;
            return cardHtml(c, fullName, employee.bullhorn_id, agencyName, photoUrl, lp ? (logoMap[lp] ?? null) : null, false);
          })
          .join("")}</div>`
    )
    .join("");

  await openPrintWindow(
    `Employee badge — ${fullName}`,
    body,
    `@page { size: letter portrait; margin: 0.5in; } body { padding: 0; }`
  );

  return {
    count: cards.length,
    message: `${cards.length} card${cards.length === 1 ? "" : "s"} ready. Print at 100% scale (Actual size).`,
  };
}
