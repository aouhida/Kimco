import * as XLSX from "xlsx";

export interface ExtractedPhoto {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface ParsedCertRow {
  rowNo: number;
  cardNo: number;
  excelRow: number;
  eid: string;
  fullName: string;
  firstName: string;
  lastName: string;
  agency: string;
  locationAddress: string;
  building: string;
  forkliftType: string;
  brand: string;
  attachment: string;
  powerTrain: string;
  evalDate: string;
  expirationDate: string;
  evaluator: string;
  photo: ExtractedPhoto | null;
  warnings: string[];
  isDuplicate: boolean;
  hasEidCollision: boolean;
}

export interface ParsedCertWorkbook {
  sheetName: string;
  cardCount: number;
  rows: ParsedCertRow[];
  photoCount: number;
}

export interface EquipComboOption {
  config_id: string;
  equipment_type: string;
  brand: string;
  attachment: string;
  power_train: string;
}

export interface EvaluatorOption {
  id: string;
  full_name: string;
  active: boolean;
}

// ---------------------------------------------------------------------------
// Minimal zero-dependency ZIP reader (stored + deflate-raw via Web Streams)
// ---------------------------------------------------------------------------

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(compressed as unknown as BufferSource).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export async function extractZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const entries = new Map<string, Uint8Array>();

  // Locate End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return entries;

  const cdCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const dec = new TextDecoder();

  let pos = cdOffset;
  for (let i = 0; i < cdCount && pos + 46 <= bytes.length; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    // Only decompress XML / rels / media files we actually inspect
    const needed =
      name === "xl/workbook.xml" ||
      name === "xl/_rels/workbook.xml.rels" ||
      name.startsWith("xl/worksheets/_rels/") ||
      name.startsWith("xl/drawings/") ||
      name.startsWith("xl/media/");
    if (!needed) continue;

    if (localHeaderOffset + 30 > bytes.length) continue;
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
    const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    try {
      if (method === 0) {
        entries.set(name, new Uint8Array(rawSlice));
      } else if (method === 8) {
        entries.set(name, await inflateRaw(rawSlice));
      }
    } catch {
      // Skip malformed entry gracefully
    }
  }
  return entries;
}

// ---------------------------------------------------------------------------
// Drawing XML → anchored employee photo extraction
// ---------------------------------------------------------------------------

interface ImageAnchor {
  row1: number; // 1-based Excel row
  col0: number; // 0-based Excel col
  mediaPath: string;
}

function mimeForFilename(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "image/png";
}

function parseRelsXml(xml: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /<Relationship\b[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const tag = m[0];
    const id = /\bId="([^"]+)"/.exec(tag)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(tag)?.[1];
    if (id && target) map.set(id, target);
  }
  return map;
}

function resolveZipPath(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = baseDir.split("/").filter(Boolean);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

function extractAnchorsForSheet(
  entries: Map<string, Uint8Array>,
  sheetName: string
): ImageAnchor[] {
  const dec = new TextDecoder();
  const wbBytes = entries.get("xl/workbook.xml");
  const wbRelsBytes = entries.get("xl/_rels/workbook.xml.rels");
  if (!wbBytes || !wbRelsBytes) return [];

  const wbXml = dec.decode(wbBytes);
  const wbRels = parseRelsXml(dec.decode(wbRelsBytes));

  // Find <sheet name="..." r:id="..."/>
  let sheetPath: string | null = null;
  const sheetRe = /<sheet\b[^>]*>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sheetRe.exec(wbXml))) {
    const tag = sm[0];
    const name = /\bname="([^"]+)"/.exec(tag)?.[1];
    const rid = /\br:id="([^"]+)"/.exec(tag)?.[1];
    if (name === sheetName && rid && wbRels.has(rid)) {
      sheetPath = resolveZipPath("xl", wbRels.get(rid)!);
      break;
    }
  }
  if (!sheetPath) return [];

  const sheetFile = sheetPath.split("/").pop()!;
  const sheetDir = sheetPath.slice(0, sheetPath.length - sheetFile.length - 1);
  const sheetRelsPath = `${sheetDir}/_rels/${sheetFile}.rels`;
  const sheetRelsBytes = entries.get(sheetRelsPath);
  if (!sheetRelsBytes) return [];

  const sheetRels = parseRelsXml(dec.decode(sheetRelsBytes));
  const drawingTargets = [...sheetRels.values()].filter((t) => t.includes("drawing"));
  const anchors: ImageAnchor[] = [];

  for (const dt of drawingTargets) {
    const drawingPath = resolveZipPath(sheetDir, dt);
    const drawingBytes = entries.get(drawingPath);
    if (!drawingBytes) continue;

    const dFile = drawingPath.split("/").pop()!;
    const dDir = drawingPath.slice(0, drawingPath.length - dFile.length - 1);
    const dRelsBytes = entries.get(`${dDir}/_rels/${dFile}.rels`);
    if (!dRelsBytes) continue;
    const dRels = parseRelsXml(dec.decode(dRelsBytes));

    const dXml = dec.decode(drawingBytes);
    const anchorRe = /<xdr:(?:twoCellAnchor|oneCellAnchor)\b[^>]*>([\s\S]*?)<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g;
    let am: RegExpExecArray | null;
    while ((am = anchorRe.exec(dXml))) {
      const body = am[1]!;
      const fromMatch = /<xdr:from>([\s\S]*?)<\/xdr:from>/.exec(body);
      const embedMatch = /\br:embed="([^"]+)"/.exec(body);
      if (!fromMatch || !embedMatch) continue;
      const colMatch = /<xdr:col>(\d+)<\/xdr:col>/.exec(fromMatch[1]!);
      const rowMatch = /<xdr:row>(\d+)<\/xdr:row>/.exec(fromMatch[1]!);
      const target = dRels.get(embedMatch[1]!);
      if (!colMatch || !rowMatch || !target) continue;
      anchors.push({
        row1: Number(rowMatch[1]) + 1,
        col0: Number(colMatch[1]),
        mediaPath: resolveZipPath(dDir, target),
      });
    }
  }
  return anchors;
}

// ---------------------------------------------------------------------------
// Cell & Date helpers
// ---------------------------------------------------------------------------

function normalizeDate(val: unknown): string {
  if (val == null || val === "") return "";
  if (typeof val === "number" && Number.isFinite(val) && val > 20000 && val < 90000) {
    // Excel serial date (epoch 1899-12-30)
    const ms = Date.UTC(1899, 11, 30) + Math.floor(val) * 86400_000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mdy = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (mdy) {
    const mm = mdy[1]!.padStart(2, "0");
    const dd = mdy[2]!.padStart(2, "0");
    const yr = mdy[3]!.length === 2 ? `20${mdy[3]}` : mdy[3]!;
    return `${yr}-${mm}-${dd}`;
  }
  const num = Number(s);
  if (Number.isFinite(num) && num > 20000 && num < 90000) {
    const ms = Date.UTC(1899, 11, 30) + Math.floor(num) * 86400_000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  return "";
}

function splitFullName(full: string): { firstName: string; lastName: string } {
  const cleaned = full.trim().replace(/\s+/g, " ");
  if (!cleaned) return { firstName: "", lastName: "" };
  const parts = cleaned.split(" ");
  if (parts.length === 1) return { firstName: parts[0]!, lastName: "" };
  return { firstName: parts[0]!, lastName: parts.slice(1).join(" ") };
}

function cellStr(sheet: XLSX.WorkSheet, r0: number, c0: number): string {
  const addr = XLSX.utils.encode_cell({ r: r0, c: c0 });
  const cell = sheet[addr];
  if (!cell || cell.v == null) return "";
  return String(cell.v).trim();
}

function cellRaw(sheet: XLSX.WorkSheet, r0: number, c0: number): unknown {
  const addr = XLSX.utils.encode_cell({ r: r0, c: c0 });
  const cell = sheet[addr];
  return cell ? cell.v : "";
}

function findCardSheetName(wb: XLSX.WorkBook): string | null {
  const ordered = [
    ...wb.SheetNames.filter((n) => n.toLowerCase().includes("certif")),
    ...wb.SheetNames.filter((n) => !n.toLowerCase().includes("certif")),
  ];
  for (const name of ordered) {
    const sheet = wb.Sheets[name];
    if (!sheet || !sheet["!ref"]) continue;
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    let empLabels = 0;
    let eidLabels = 0;
    const maxR = Math.min(range.e.r, 60);
    const maxC = Math.min(range.e.c, 15);
    for (let r = range.s.r; r <= maxR; r++) {
      for (let c = range.s.c; c <= maxC; c++) {
        const v = cellStr(sheet, r, c).toLowerCase();
        if (v === "employee:" || v === "employee") empLabels++;
        if (v === "eid:" || v === "eid") eidLabels++;
      }
    }
    if (empLabels >= 1 && eidLabels >= 1) return name;
  }
  return null;
}

export function isCertCardWorkbook(wb: XLSX.WorkBook): boolean {
  return findCardSheetName(wb) !== null;
}

// ---------------------------------------------------------------------------
// Main parser
// ---------------------------------------------------------------------------

export async function parseCertCardWorkbook(buffer: ArrayBuffer): Promise<ParsedCertWorkbook> {
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = findCardSheetName(wb);
  if (!sheetName) {
    throw new Error("No historical certification cards were found in this workbook.");
  }
  const sheet = wb.Sheets[sheetName]!;
  const range = XLSX.utils.decode_range(sheet["!ref"]!);

  // Locate every "Employee:" label row in columns A–E
  const empRows: { r0: number; c0: number }[] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= Math.min(range.e.c, 5); c++) {
      const v = cellStr(sheet, r, c).toLowerCase();
      if (v === "employee:" || v === "employee") {
        // Confirm EID: appears right below it to avoid false positives on headers
        const below = cellStr(sheet, r + 1, c).toLowerCase();
        if (below === "eid:" || below === "eid") {
          empRows.push({ r0: r, c0: c });
          break;
        }
      }
    }
  }

  if (empRows.length === 0) {
    throw new Error("No Employee / EID card blocks were found on the Certifications tab.");
  }

  // Extract embedded photos from ZIP drawings
  const zipEntries = await extractZipEntries(buffer);
  const anchors = extractAnchorsForSheet(zipEntries, sheetName);

  // Count how many times each media file is referenced; repeated logos (e.g., Kimco logo on every card) appear near card top
  const mediaCounts = new Map<string, number>();
  for (const a of anchors) {
    mediaCounts.set(a.mediaPath, (mediaCounts.get(a.mediaPath) ?? 0) + 1);
  }
  const logoPaths = new Set<string>();
  for (const [mp, cnt] of mediaCounts.entries()) {
    // A template logo repeats on >= 40% of cards (and at least 3 times)
    if (cnt >= 3 && cnt >= Math.ceil(empRows.length * 0.4)) {
      logoPaths.add(mp);
    }
  }

  // Build card boundaries and match photos
  interface RawCard {
    cardNo: number;
    startRow1: number;
    endRow1: number;
    fullName: string;
    firstName: string;
    lastName: string;
    eid: string;
    agency: string;
    locationAddress: string;
    expirationDate: string;
    evaluator: string;
    photo: ExtractedPhoto | null;
    equip: {
      excelRow: number;
      forkliftType: string;
      brand: string;
      attachment: string;
      powerTrain: string;
      evalDate: string;
      building: string;
    }[];
  }

  const cards: RawCard[] = [];
  for (let i = 0; i < empRows.length; i++) {
    const { r0: er0, c0: ec0 } = empRows[i]!;
    const nextEr0 = i + 1 < empRows.length ? empRows[i + 1]!.r0 - 3 : range.e.r + 1;
    const startRow1 = er0 + 1;
    const endRow1 = nextEr0;

    let fullName = "";
    let eid = "";
    let expirationDate = "";
    let locationAddress = "";
    let agency = "KIMCO";
    let evaluator = "";

    const maxLeftR = Math.min(er0 + 12, nextEr0 - 1);
    for (let r = er0; r <= maxLeftR; r++) {
      for (let c = 0; c <= Math.min(range.e.c, ec0 + 2); c++) {
        const lbl = cellStr(sheet, r, c).toLowerCase().replace(/:$/, "");
        if (!lbl) continue;
        const val = cellStr(sheet, r, c + 1) || cellStr(sheet, r, c + 2);
        const raw = cellRaw(sheet, r, c + 1) || cellRaw(sheet, r, c + 2);
        if (lbl === "employee") fullName = val;
        else if (lbl === "eid") eid = val.replace(/\s|\.0+$/g, "");
        else if (lbl === "expiration") expirationDate = normalizeDate(raw);
        else if (lbl === "location") locationAddress = val.replace(/\s+/g, " ").trim();
        else if (lbl === "agency" && val) agency = val.toUpperCase();
        else if (lbl.includes("instructor")) evaluator = val;
      }
    }

    // Find equipment table header ("Forklift Type") on the right side of the card
    let hdrRow = -1;
    const hdrCols: Record<string, number> = {};
    for (let r = er0; r < nextEr0; r++) {
      for (let c = ec0 + 3; c <= Math.min(range.e.c, 22); c++) {
        if (cellStr(sheet, r, c).toLowerCase() === "forklift type") {
          hdrRow = r;
          for (let cc = c; cc <= Math.min(range.e.c, 22); cc++) {
            const h = cellStr(sheet, r, cc).toLowerCase();
            if (h) hdrCols[h] = cc;
          }
          break;
        }
      }
      if (hdrRow >= 0) break;
    }

    const equip: RawCard["equip"] = [];
    if (hdrRow >= 0) {
      const cType = hdrCols["forklift type"] ?? -1;
      const cBrand = hdrCols["brand"] ?? -1;
      const cAttach = hdrCols["type"] ?? hdrCols["attachment"] ?? hdrCols["attach."] ?? -1;
      const cPower = hdrCols["power train"] ?? hdrCols["power"] ?? -1;
      const cEval = hdrCols["eval date"] ?? -1;
      const cBldg = hdrCols["bldg"] ?? hdrCols["building"] ?? -1;

      for (let r = hdrRow + 1; r < nextEr0; r++) {
        const forkliftType = cType >= 0 ? cellStr(sheet, r, cType) : "";
        const brand = cBrand >= 0 ? cellStr(sheet, r, cBrand) : "";
        const attachment = cAttach >= 0 ? cellStr(sheet, r, cAttach) : "";
        const powerTrain = cPower >= 0 ? cellStr(sheet, r, cPower) : "";
        const evalDate = cEval >= 0 ? normalizeDate(cellRaw(sheet, r, cEval)) : "";
        const building = (cBldg >= 0 ? cellStr(sheet, r, cBldg) : "").toUpperCase();
        if (forkliftType || brand || attachment || powerTrain || evalDate || building) {
          equip.push({
            excelRow: r + 1,
            forkliftType,
            brand,
            attachment,
            powerTrain,
            evalDate,
            building,
          });
        }
      }
    }

    // Match anchored photo for this card (anchored near employee row, excluding repeated logos)
    let photo: ExtractedPhoto | null = null;
    const cardAnchor = anchors.find(
      (a) =>
        !logoPaths.has(a.mediaPath) &&
        a.row1 >= startRow1 - 2 &&
        a.row1 <= Math.min(endRow1, startRow1 + 6)
    );
    if (cardAnchor) {
      const mediaBytes = zipEntries.get(cardAnchor.mediaPath);
      if (mediaBytes && mediaBytes.byteLength > 0) {
        const fname = cardAnchor.mediaPath.split("/").pop() ?? "photo.png";
        photo = {
          filename: fname,
          mimeType: mimeForFilename(fname),
          bytes: mediaBytes,
        };
      }
    }

    const { firstName, lastName } = splitFullName(fullName);
    cards.push({
      cardNo: i + 1,
      startRow1,
      endRow1,
      fullName,
      firstName,
      lastName,
      eid,
      agency,
      locationAddress,
      expirationDate,
      evaluator,
      photo,
      equip,
    });
  }

  // Share photo across cards for the same EID + matching name (e.g., if one duplicate card omitted the photo)
  const photoByPerson = new Map<string, ExtractedPhoto>();
  for (const c of cards) {
    const key = `${c.eid}|${c.fullName.toLowerCase()}`;
    if (c.eid && c.photo && !photoByPerson.has(key)) {
      photoByPerson.set(key, c.photo);
    }
  }
  for (const c of cards) {
    if (!c.photo && c.eid) {
      const key = `${c.eid}|${c.fullName.toLowerCase()}`;
      c.photo = photoByPerson.get(key) ?? null;
    }
  }

  // Detect EID collisions across distinct names
  const namesByEid = new Map<string, Set<string>>();
  for (const c of cards) {
    if (!c.eid) continue;
    const s = namesByEid.get(c.eid) ?? new Set<string>();
    s.add(c.fullName.toLowerCase());
    namesByEid.set(c.eid, s);
  }

  // Flatten cards into certification rows with warnings
  const rows: ParsedCertRow[] = [];
  const seenKeys = new Map<string, number>();
  let rowNo = 0;

  for (const c of cards) {
    const items = c.equip.length > 0 ? c.equip : [{
      excelRow: c.startRow1,
      forkliftType: "",
      brand: "",
      attachment: "",
      powerTrain: "",
      evalDate: "",
      building: "",
    }];

    for (const eq of items) {
      rowNo++;
      const warnings: string[] = [];
      const hasEidCollision = Boolean(c.eid && (namesByEid.get(c.eid)?.size ?? 0) > 1);
      if (hasEidCollision) {
        warnings.push("EID appears on different names in this file");
      }
      if (!eq.evalDate) {
        warnings.push("Missing eval date");
      }
      if (!eq.brand) {
        warnings.push("Blank brand");
      }
      if (eq.evalDate && c.expirationDate && c.expirationDate <= eq.evalDate) {
        warnings.push(`Sheet expiration (${c.expirationDate}) is on or before eval date — app will calculate from eval date`);
      }

      const dupKey = [
        c.eid,
        eq.building,
        eq.forkliftType.toLowerCase(),
        eq.brand.toLowerCase(),
        eq.attachment.toLowerCase(),
        eq.powerTrain.toLowerCase(),
        eq.evalDate,
      ].join("|");

      let isDuplicate = false;
      if (c.eid && eq.evalDate && seenKeys.has(dupKey)) {
        isDuplicate = true;
        warnings.push(`Duplicate of row ${seenKeys.get(dupKey)}`);
      } else if (c.eid && eq.evalDate) {
        seenKeys.set(dupKey, rowNo);
      }

      rows.push({
        rowNo,
        cardNo: c.cardNo,
        excelRow: eq.excelRow,
        eid: c.eid,
        fullName: c.fullName,
        firstName: c.firstName,
        lastName: c.lastName,
        agency: c.agency,
        locationAddress: c.locationAddress,
        building: eq.building,
        forkliftType: eq.forkliftType,
        brand: eq.brand,
        attachment: eq.attachment,
        powerTrain: eq.powerTrain,
        evalDate: eq.evalDate,
        expirationDate: c.expirationDate,
        evaluator: c.evaluator,
        photo: c.photo,
        warnings,
        isDuplicate,
        hasEidCollision,
      });
    }
  }

  const uniquePhotoEids = new Set(rows.filter((r) => r.photo && r.eid).map((r) => r.eid));
  return {
    sheetName,
    cardCount: cards.length,
    rows,
    photoCount: uniquePhotoEids.size,
  };
}

// ---------------------------------------------------------------------------
// Matching helpers for Equipment Combos & Evaluators
// ---------------------------------------------------------------------------

const TYPE_ALIASES: Record<string, string[]> = {
  "turret": ["turret truck", "turret"],
  "sit down": ["sit-down forklift", "sit down forklift", "sit-down", "sit down"],
  "sit-down": ["sit-down forklift", "sit down forklift", "sit-down", "sit down"],
  "center rider": ["center rider", "electric pallet jack", "double pallet jack"],
  "cherry picker": ["cherry picker", "order picker"],
  "reach": ["stand-up reach truck", "reach truck", "reach"],
};

const normToken = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function equipmentSignature(r: Pick<ParsedCertRow, "forkliftType" | "brand" | "attachment" | "powerTrain">): string {
  return [r.forkliftType, r.brand, r.attachment, r.powerTrain].map((x) => x.trim() || "(blank)").join(" · ");
}

export function matchEquipmentCombo(
  row: Pick<ParsedCertRow, "forkliftType" | "brand" | "attachment" | "powerTrain">,
  combos: EquipComboOption[]
): EquipComboOption | null {
  const ft = normToken(row.forkliftType);
  const br = normToken(row.brand);
  const at = normToken(row.attachment);
  const pt = normToken(row.powerTrain);
  if (!ft || !br) return null;

  // 1. Exact normalized match
  const exact = combos.find(
    (c) =>
      normToken(c.equipment_type) === ft &&
      normToken(c.brand) === br &&
      normToken(c.attachment) === at &&
      normToken(c.power_train) === pt
  );
  if (exact) return exact;

  // 2. Alias match on equipment_type with exact brand/attachment/power_train
  const candidates = TYPE_ALIASES[ft] ?? [ft];
  const aliased = combos.filter(
    (c) =>
      candidates.includes(normToken(c.equipment_type)) &&
      normToken(c.brand) === br &&
      normToken(c.attachment) === at &&
      normToken(c.power_train) === pt
  );
  if (aliased.length === 1) return aliased[0]!;
  return null;
}

export function matchEvaluator(name: string, evaluators: EvaluatorOption[]): EvaluatorOption | null {
  const target = normToken(name);
  if (!target) return null;
  const activeExact = evaluators.find((e) => e.active && normToken(e.full_name) === target);
  if (activeExact) return activeExact;
  const anyExact = evaluators.find((e) => normToken(e.full_name) === target);
  return anyExact ?? null;
}
