import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  docRule,
  isDocOnFile,
  isStricterRule,
  missingDocsForEval,
  missingDocsForScheduling,
  offeredDocTypesAtLocation,
  validateReasonChoice,
  type DocRuleRow,
} from "../src/setup/docRulesLogic.ts";

describe("docRulesLogic", () => {
  const docTypes = [
    { id: "dt-test", name: "Client written test", code: "client_written", is_test: true, active: true },
    { id: "dt-sign", name: "Sign-in sheet", code: null, is_test: false, active: true },
    { id: "dt-hire", name: "Hire packet", code: null, is_test: false, active: true },
    { id: "dt-off", name: "Unused form", code: null, is_test: false, active: true },
  ];

  const rules: DocRuleRow[] = [
    { id: "r1", doc_type_id: "dt-test", client_id: "acct-1", building_id: null, rule: "eval" },
    { id: "r2", doc_type_id: "dt-test", client_id: null, building_id: "loc-1", rule: "schedule" }, // override!
    { id: "r3", doc_type_id: "dt-sign", client_id: "acct-1", building_id: null, rule: "eval" },
    { id: "r4", doc_type_id: "dt-hire", client_id: "acct-1", building_id: null, rule: "hire" },
    { id: "r5", doc_type_id: "dt-off", client_id: "acct-1", building_id: null, rule: "off" },
  ];

  it("resolves rule precedence: location override -> account rule -> optional (SET-31)", () => {
    const loc1 = docRule("dt-test", "loc-1", "acct-1", rules);
    assert.equal(loc1.rule, "schedule");
    assert.equal(loc1.isOverride, true);
    assert.equal(loc1.accountRule, "eval");

    const loc2 = docRule("dt-test", "loc-2", "acct-1", rules);
    assert.equal(loc2.rule, "eval");
    assert.equal(loc2.isOverride, false);

    const unset = docRule("dt-test", "loc-9", "acct-other", rules);
    assert.equal(unset.rule, "optional");
    assert.equal(unset.hasAccountRule, false);
  });

  it("evaluates on-file for tests (must pass) vs non-tests (any record) and date cutoff (SET-30)", () => {
    const recs = [
      { doc_type_id: "dt-test", test_date: "2026-12-10", passed: false },
      { doc_type_id: "dt-sign", test_date: "2026-12-12", passed: null },
    ];
    assert.equal(isDocOnFile(docTypes[0], recs), false);
    assert.equal(isDocOnFile(docTypes[1], recs), true);
    assert.equal(isDocOnFile(docTypes[1], recs, "2026-12-11"), false);
    assert.equal(isDocOnFile(docTypes[1], recs, "2026-12-12"), true);
  });

  it("hides 'off' types at that account's locations and computes scheduling/eval blockers (SET-30..31)", () => {
    const offered = offeredDocTypesAtLocation(docTypes, "loc-1", "acct-1", rules);
    assert.deepEqual(offered.map((d) => d.id), ["dt-test", "dt-sign", "dt-hire"]);

    // Required at hire ('hire') NEVER blocks scheduling or eval!
    const schedMissing = missingDocsForScheduling(docTypes, "loc-1", "acct-1", rules, []);
    assert.deepEqual(schedMissing.map((d) => d.id), ["dt-test"]);

    const evalMissing = missingDocsForEval(docTypes, "loc-1", "acct-1", rules, [], "2026-12-14");
    assert.deepEqual(evalMissing.map((d) => d.id), ["dt-test", "dt-sign"]);
  });

  it("detects stricter rule transitions for impact confirmation (A6)", () => {
    assert.equal(isStricterRule("optional", "schedule"), true);
    assert.equal(isStricterRule("eval", "schedule"), true);
    assert.equal(isStricterRule("schedule", "eval"), false);
    assert.equal(isStricterRule("off", "optional"), false);
  });

  it("validates reason choices against ; : and case-insensitive duplicates (SET-60..63)", () => {
    const existing = [{ id: "1", list: "decline", label: "Schedule conflict" }];
    assert.equal(validateReasonChoice("Sick day", "decline", existing), null);
    assert.ok(validateReasonChoice("Bad;text", "decline", existing));
    assert.ok(validateReasonChoice("Bad:text", "decline", existing));
    assert.ok(validateReasonChoice("schedule conflict", "decline", existing));
    assert.equal(validateReasonChoice("schedule conflict", "cancel", existing), null);
  });
});
