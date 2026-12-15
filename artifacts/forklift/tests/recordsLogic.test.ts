import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applicableDocTypes,
  checkBulkRow,
  extractEidFromFileName,
  formatDocTypeLabel,
  MAX_UPLOAD_BYTES,
  requiredTestsForLocation,
  todayInTimeZone,
  validateUploadFile,
  type BulkEmployeeLike,
  type DocTypeLike,
  type GateRuleLike,
} from "../src/records/recordsLogic.ts";

describe("recordsLogic", () => {
  const docTypes: DocTypeLike[] = [
    { id: "d-shared", name: "Client written test", code: "client_written", client_id: null, is_test: true, gates_eval: true, gates_schedule: false, active: true },
    { id: "d-acct1", name: "Safety Packet", code: null, client_id: "acct-1", is_test: false, gates_eval: false, gates_schedule: true, active: true },
    { id: "d-acct2", name: "Other Account Form", code: null, client_id: "acct-2", is_test: false, gates_eval: true, gates_schedule: false, active: true },
    { id: "d-off", name: "Retired Form", code: null, client_id: null, is_test: false, gates_eval: false, gates_schedule: false, active: false },
  ];

  it("filters applicable documentation types by location account and preserves edited turned-off type", () => {
    const forAcct1 = applicableDocTypes(docTypes, "acct-1");
    assert.deepEqual(forAcct1.map((d) => d.id), ["d-shared", "d-acct1"]);

    const forEdit = applicableDocTypes(docTypes, "acct-1", "d-off");
    assert.deepEqual(forEdit.map((d) => d.id), ["d-shared", "d-acct1", "d-off"]);
  });

  it("formats client written test with account name dynamically (D10)", () => {
    assert.equal(formatDocTypeLabel(docTypes[0], "Apex Logistics"), "Client written test (Apex Logistics)");
    assert.equal(formatDocTypeLabel(docTypes[0], null), "Client written test");
    assert.equal(formatDocTypeLabel(docTypes[1], "Apex Logistics"), "Safety Packet");
  });

  it("computes required-test chips respecting location gate rule overrides (TR-12)", () => {
    const gateRules: GateRuleLike[] = [
      { doc_type_id: "d-shared", building_id: "loc-1", timing: "schedule" },
      { doc_type_id: "d-acct1", building_id: "loc-1", timing: "none" },
    ];
    const chipsMissing = requiredTestsForLocation(docTypes, gateRules, "loc-1", "acct-1", "Apex", []);
    assert.equal(chipsMissing.length, 1);
    assert.equal(chipsMissing[0].name, "Client written test (Apex)");
    assert.equal(chipsMissing[0].onFile, false);
    assert.equal(chipsMissing[0].timing, "schedule");
    assert.match(chipsMissing[0].tooltip, /before scheduling/i);

    const chipsPassed = requiredTestsForLocation(docTypes, gateRules, "loc-1", "acct-1", "Apex", [
      { id: "r1", doc_type_id: "d-shared", test_date: "2026-12-01", passed: true },
    ]);
    assert.equal(chipsPassed[0].onFile, true);

    const chipsFailedOnly = requiredTestsForLocation(docTypes, gateRules, "loc-1", "acct-1", "Apex", [
      { id: "r2", doc_type_id: "d-shared", test_date: "2026-12-01", passed: false },
    ]);
    assert.equal(chipsFailedOnly[0].onFile, false);
  });

  it("extracts the first 4-12 digit EID from file names (TR-41)", () => {
    assert.equal(extractEidFromFileName("99000001.pdf"), 99000001);
    assert.equal(extractEidFromFileName("test_12345_signed.jpg"), 12345);
    assert.equal(extractEidFromFileName("v2_99001234_20261214.pdf"), 99001234);
    assert.equal(extractEidFromFileName("123.pdf"), null);
    assert.equal(extractEidFromFileName("nodigits.pdf"), null);
  });

  it("validates upload file size and kind before upload (A8)", () => {
    assert.equal(validateUploadFile({ name: "a.pdf", type: "application/pdf", size: 1000 }), null);
    assert.equal(validateUploadFile({ name: "a.jpg", type: "image/jpeg", size: 1000 }), null);
    assert.equal(validateUploadFile({ name: "a.png", type: "image/png", size: 1000 }), null);
    assert.equal(validateUploadFile({ name: "a.pdf", type: "application/pdf", size: MAX_UPLOAD_BYTES + 1 }), "That file is over 10 MB.");
    assert.equal(validateUploadFile({ name: "a.docx", type: "application/vnd.openxmlformats", size: 1000 }), "Only PDF, JPEG or PNG.");
  });

  it("checks bulk upload rows for matching EID, account applicability, date, duplicates, and batch repeats", () => {
    const emp1: BulkEmployeeLike = { id: "e1", bullhorn_id: 99000001, first_name: "Ana", last_name: "Lopez", status: "active", home_building_id: "loc-1" };
    const activeMap = new Map([[emp1.bullhorn_id, emp1]]);
    const locAcct = new Map([["loc-1", "acct-1"]]);

    // Unmatched EID
    const r1 = checkBulkRow({
      file: { name: "88888888.pdf", type: "application/pdf", size: 500 },
      date: "2026-12-10", todayIso: "2026-12-14", docType: docTypes[0],
      activeEmployeesByEid: activeMap, locationAccountById: locAcct, existingRecords: [], batchEidCount: 1,
    });
    assert.equal(r1.blockingError, "No matching EID");
    assert.equal(r1.canSave, false);

    // Wrong account doc type
    const r2 = checkBulkRow({
      file: { name: "99000001.pdf", type: "application/pdf", size: 500 },
      date: "2026-12-10", todayIso: "2026-12-14", docType: docTypes[2], // acct-2 doc
      activeEmployeesByEid: activeMap, locationAccountById: locAcct, existingRecords: [], batchEidCount: 1,
    });
    assert.match(r2.blockingError ?? "", /does not apply/i);
    assert.equal(r2.canSave, false);

    // Future date
    const r3 = checkBulkRow({
      file: { name: "99000001.pdf", type: "application/pdf", size: 500 },
      date: "2026-12-20", todayIso: "2026-12-14", docType: docTypes[0],
      activeEmployeesByEid: activeMap, locationAccountById: locAcct, existingRecords: [], batchEidCount: 1,
    });
    assert.match(r3.blockingError ?? "", /today or earlier/i);
    assert.equal(r3.canSave, false);

    // Duplicate warning + multiple in batch (still saveable)
    const r4 = checkBulkRow({
      file: { name: "99000001.pdf", type: "application/pdf", size: 500 },
      date: "2026-12-10", todayIso: "2026-12-14", docType: docTypes[0],
      activeEmployeesByEid: activeMap, locationAccountById: locAcct,
      existingRecords: [{ employee_id: "e1", doc_type_id: "d-shared", test_date: "2026-12-10" }],
      batchEidCount: 2,
    });
    assert.equal(r4.canSave, true);
    assert.equal(r4.blockingError, null);
    assert.ok(r4.warnings.includes("Looks like a duplicate"));
    assert.ok(r4.warnings.some((w) => /Multiple files/i.test(w)));
  });

  it("formats todayInTimeZone cleanly", () => {
    const d = new Date("2026-12-15T02:00:00Z"); // Dec 14 in Los Angeles, Dec 15 in UTC
    assert.equal(todayInTimeZone("America/Los_Angeles", d), "2026-12-14");
    assert.equal(todayInTimeZone("UTC", d), "2026-12-15");
  });
});
