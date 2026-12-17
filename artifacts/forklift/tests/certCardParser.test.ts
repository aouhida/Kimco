import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  equipmentSignature,
  isCertCardWorkbook,
  matchEquipmentCombo,
  matchEvaluator,
  parseCertCardWorkbook,
  type EquipComboOption,
  type EvaluatorOption,
} from "../src/import/certCardParser.ts";

function buildWorkbookBuffer(aoa: unknown[][], sheetName = "Certifications"): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer | Uint8Array;
  if (out instanceof ArrayBuffer) return out;
  return new Uint8Array(out).buffer;
}

describe("certCardParser", () => {
  it("detects stacked card workbooks vs flat roster sheets", () => {
    const flatBuf = buildWorkbookBuffer(
      [
        ["EID", "First name", "Last name", "Building"],
        ["3703603", "Israel", "Solis", "B204"],
      ],
      "Roster"
    );
    const flatWb = XLSX.read(flatBuf, { type: "array" });
    assert.equal(isCertCardWorkbook(flatWb), false);

    const cardBuf = buildWorkbookBuffer([
      ["", "Employee:", "Israel Solis"],
      ["", "EID:", "3703603"],
      ["", "Expiration:", 47446, "", "", "", "", "", "Forklift Type", "Brand", "Type", "Power Train", "Eval Date", "Bldg"],
      ["", "Location:", "8140 Caliente Rd", "", "", "", "", "", "Cherry Picker", "Raymond", "Forks", "Electric", 46350, "B204"],
      ["", "Agency:", "KIMCO"],
      ["Instructor Signature:", "", "Art Lascano"],
    ]);
    const cardWb = XLSX.read(cardBuf, { type: "array" });
    assert.equal(isCertCardWorkbook(cardWb), true);
  });

  it("parses multiple cards, multi-equipment rows, dates, duplicates, and EID collisions", async () => {
    const rows: unknown[][] = [];
    // Card 1: normal single-equipment card (starts at row 6)
    while (rows.length < 5) rows.push([]);
    rows.push(["", "Employee:", "Israel Solis"]);
    rows.push(["", "EID:", "3703603"]);
    rows.push(["", "Expiration:", 47446, "", "", "", "", "", "Forklift Type", "", "Brand", "Type", "Power Train", "Eval Date", "Bldg"]);
    rows.push(["", "Location:", "8140 Caliente Rd", "", "", "", "", "", "Cherry Picker", "", "Raymond", "Forks", "Electric", 46350, "B204"]);
    rows.push(["", "Agency:", "KIMCO"]);
    rows.push([]);
    rows.push(["Instructor Signature:", "", "Art Lascano"]);

    // Card 2: multi-equipment card + multi-word last name (starts at row 21)
    while (rows.length < 20) rows.push([]);
    rows.push(["", "Employee:", "Edward Colmenero Cruz"]);
    rows.push(["", "EID:", "3678976"]);
    rows.push(["", "Expiration:", "06/22/2029", "", "", "", "", "", "Forklift Type", "Brand", "Type", "Power Train", "Eval Date", "Bldg"]);
    rows.push(["", "Location:", "8130 Caliente Rd", "", "", "", "", "", "Cherry Picker", "Raymond", "Forks", "Electric", "06/22/2026", "B206"]);
    rows.push(["", "Agency:", "KIMCO", "", "", "", "", "", "Turret", "Raymond", "Forks", "Electric", "08/07/2026", "B206"]);
    rows.push([]);
    rows.push(["Instructor Signature:", "", "Gus Lopez"]);

    // Card 3: exact duplicate of Card 1
    while (rows.length < 35) rows.push([]);
    rows.push(["", "Employee:", "Israel Solis"]);
    rows.push(["", "EID:", "3703603"]);
    rows.push(["", "Expiration:", 47446, "", "", "", "", "", "Forklift Type", "Brand", "Type", "Power Train", "Eval Date", "Bldg"]);
    rows.push(["", "Location:", "8140 Caliente Rd", "", "", "", "", "", "Cherry Picker", "Raymond", "Forks", "Electric", 46350, "B204"]);
    rows.push(["", "Agency:", "KIMCO"]);
    rows.push([]);
    rows.push(["Instructor Signature:", "", "Art Lascano"]);

    // Card 4 & 5: EID collision + blank brand + missing eval date
    while (rows.length < 50) rows.push([]);
    rows.push(["", "Employee:", "Karina Aguirre"]);
    rows.push(["", "EID:", "3704956"]);
    rows.push(["", "Expiration:", "10/04/2025", "", "", "", "", "", "Forklift Type", "Brand", "Type", "Power Train", "Eval Date", "Bldg"]);
    rows.push(["", "Location:", "13533 Phantom W", "", "", "", "", "", "Center rider", "", "Forks", "Electric", "12/11/2026", "B115"]);
    rows.push(["", "Agency:", "KIMCO"]);
    rows.push([]);
    rows.push(["Instructor Signature:", "", "Art Lascano"]);

    while (rows.length < 65) rows.push([]);
    rows.push(["", "Employee:", "Raymond Bravo"]);
    rows.push(["", "EID:", "3704956"]);
    rows.push(["", "Expiration:", "", "", "", "", "", "", "Forklift Type", "Brand", "Type", "Power Train", "Eval Date", "Bldg"]);
    rows.push(["", "Location:", "13533 Phantom W", "", "", "", "", "", "Sit Down", "", "Forks", "Electric", "", "B115"]);
    rows.push(["", "Agency:", "KIMCO"]);
    rows.push([]);
    rows.push(["Instructor Signature:", "", "Art Lascano"]);

    const parsed = await parseCertCardWorkbook(buildWorkbookBuffer(rows));
    assert.equal(parsed.cardCount, 5);
    assert.equal(parsed.rows.length, 6);

    // Card 1
    const r1 = parsed.rows[0]!;
    assert.equal(r1.eid, "3703603");
    assert.equal(r1.firstName, "Israel");
    assert.equal(r1.lastName, "Solis");
    assert.equal(r1.evalDate, "2026-11-24");
    assert.equal(r1.expirationDate, "2029-11-24");
    assert.equal(r1.building, "B204");
    assert.equal(r1.evaluator, "Art Lascano");
    assert.equal(r1.isDuplicate, false);
    assert.equal(r1.warnings.length, 0);

    // Card 2 (two equipment rows)
    const r2a = parsed.rows[1]!;
    const r2b = parsed.rows[2]!;
    assert.equal(r2a.firstName, "Edward");
    assert.equal(r2a.lastName, "Colmenero Cruz");
    assert.equal(r2a.forkliftType, "Cherry Picker");
    assert.equal(r2b.forkliftType, "Turret");
    assert.equal(r2b.evalDate, "2026-08-07");

    // Card 3 (duplicate of Card 1)
    const r3 = parsed.rows[3]!;
    assert.equal(r3.isDuplicate, true);
    assert.ok(r3.warnings.some((w) => w.includes("Duplicate of row 1")));

    // Card 4 (EID collision, blank brand, expiration <= evalDate)
    const r4 = parsed.rows[4]!;
    assert.equal(r4.hasEidCollision, true);
    assert.ok(r4.warnings.some((w) => w.includes("Blank brand")));
    assert.ok(r4.warnings.some((w) => w.includes("on or before eval date")));

    // Card 5 (EID collision, missing eval date)
    const r5 = parsed.rows[5]!;
    assert.equal(r5.hasEidCollision, true);
    assert.equal(r5.evalDate, "");
    assert.ok(r5.warnings.some((w) => w.includes("Missing eval date")));
  });

  it("matches equipment combos (exact + aliases) and evaluators", () => {
    const combos: EquipComboOption[] = [
      { config_id: "c1", equipment_type: "Cherry Picker", brand: "Raymond", attachment: "Forks", power_train: "Electric" },
      { config_id: "c2", equipment_type: "Turret Truck", brand: "Raymond", attachment: "Forks", power_train: "Electric" },
      { config_id: "c3", equipment_type: "Sit-Down Forklift", brand: "Crown", attachment: "Forks", power_train: "Electric" },
    ];

    assert.equal(
      matchEquipmentCombo({ forkliftType: "Cherry Picker", brand: "Raymond", attachment: "Forks", powerTrain: "Electric" }, combos)?.config_id,
      "c1"
    );
    assert.equal(
      matchEquipmentCombo({ forkliftType: "Turret", brand: "Raymond", attachment: "Forks", powerTrain: "Electric" }, combos)?.config_id,
      "c2"
    );
    assert.equal(
      matchEquipmentCombo({ forkliftType: "Sit Down", brand: "Crown", attachment: "Forks", powerTrain: "Electric" }, combos)?.config_id,
      "c3"
    );
    // Blank brand never auto-matches
    assert.equal(
      matchEquipmentCombo({ forkliftType: "Center rider", brand: "", attachment: "Forks", powerTrain: "Electric" }, combos),
      null
    );
    assert.equal(
      equipmentSignature({ forkliftType: "Center rider", brand: "", attachment: "Forks", powerTrain: "Electric" }),
      "Center rider · (blank) · Forks · Electric"
    );

    const evaluators: EvaluatorOption[] = [
      { id: "e1", full_name: "Art Lascano", active: false },
      { id: "e2", full_name: "Art Lascano", active: true },
      { id: "e3", full_name: "Gus Lopez", active: false },
    ];
    assert.equal(matchEvaluator("art lascano", evaluators)?.id, "e2");
    assert.equal(matchEvaluator("Gus Lopez", evaluators)?.id, "e3");
    assert.equal(matchEvaluator("Unknown", evaluators), null);
  });
});
