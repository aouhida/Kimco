import test from "node:test";
import assert from "node:assert/strict";
import { bullhornSecretStatus, extractOnboardingStatus, isValidBullhornEid, mapBullhornCandidate } from "../server/bullhorn.js";

test("bullhornSecretStatus reports missing secret names without exposing values", () => {
  const empty = bullhornSecretStatus({});
  assert.equal(empty.configured, false);
  assert.deepEqual(empty.missingKeys, [
    "BULLHORN_CLIENT_ID",
    "BULLHORN_CLIENT_SECRET",
    "BULLHORN_USERNAME",
    "BULLHORN_PASSWORD",
  ]);

  const full = bullhornSecretStatus({
    BULLHORN_CLIENT_ID: "a",
    BULLHORN_CLIENT_SECRET: "b",
    BULLHORN_USERNAME: "c",
    BULLHORN_PASSWORD: "d",
  });
  assert.equal(full.configured, true);
  assert.deepEqual(full.missingKeys, []);
});

test("isValidBullhornEid allows positive integers only", () => {
  assert.equal(isValidBullhornEid("800004"), true);
  assert.equal(isValidBullhornEid("0"), false);
  assert.equal(isValidBullhornEid("800004;drop"), false);
  assert.equal(isValidBullhornEid(""), false);
});

test("mapBullhornCandidate strips contact details for Client logins (R-350)", () => {
  const raw = {
    id: 800004,
    firstName: "Maria",
    lastName: "Lopez",
    email: "maria@example.com",
    phone: "555-0100",
    mobile: "555-0199",
    status: "Active",
    dateLastModified: 1700000000000,
  };
  const staff = mapBullhornCandidate(raw, false);
  assert.equal(staff?.eid, 800004);
  assert.equal(staff?.first_name, "Maria");
  assert.equal(staff?.last_name, "Lopez");
  assert.equal(staff?.email, "maria@example.com");

  const client = mapBullhornCandidate(raw, true);
  assert.equal(client?.first_name, "Maria");
  assert.equal(client?.last_name, "Lopez");
  assert.equal(client?.email, null);
  assert.equal(client?.phone, null);
  assert.equal(client?.mobile, null);
});

import { compareImportToBullhorn, extractCustomFields, isInactiveBullhornStatus } from "../server/bullhornSync.js";

test("isInactiveBullhornStatus flags inactive/terminated statuses without touching active ones (R-348)", () => {
  assert.equal(isInactiveBullhornStatus("Working"), false);
  assert.equal(isInactiveBullhornStatus("Active"), false);
  assert.equal(isInactiveBullhornStatus(null), false);
  assert.equal(isInactiveBullhornStatus("Inactive"), true);
  assert.equal(isInactiveBullhornStatus("Terminated"), true);
  assert.equal(isInactiveBullhornStatus("Do Not Use"), true);
});

test("extractCustomFields pulls only configured safe field names", () => {
  const raw = { customText1: "Yes", customText2: "Reach", other: "ignored" };
  const out = extractCustomFields(raw, [
    { field: "customText1", label: "Forklift Qualified", show: true },
    { field: "bad;field", label: "Injected", show: true },
  ]);
  assert.deepEqual(out, { customText1: "Yes" });
});

test("compareImportToBullhorn flags missing EIDs and name mismatches (R-349)", () => {
  const byEid = new Map([[800004, { firstName: "Boba", lastName: "Fett" }]]);
  const issues = compareImportToBullhorn([
    { eid: 800004, firstName: "Boba", lastName: "Fett" },
    { eid: 800004, firstName: "Jango", lastName: "Fett" },
    { eid: 999999, firstName: "Ghost", lastName: "User" },
  ], byEid);
  assert.equal(issues.length, 2);
  assert.equal(issues[0]?.kind, "name_mismatch");
  assert.equal(issues[1]?.kind, "not_found");
});

test("extractOnboardingStatus normalizes string and object values and strips for Clients", () => {
  assert.equal(extractOnboardingStatus({ onboardingStatus: "Completed" }), "Completed");
  assert.equal(extractOnboardingStatus({ onboardingStatus: { name: "In Progress" } }), "In Progress");
  assert.equal(extractOnboardingStatus({ onboardingStatus: null }), null);

  const staff = mapBullhornCandidate({ id: 800004, firstName: "Boba", lastName: "Fett", onboardingStatus: "Completed" }, false);
  assert.equal(staff?.onboarding_status, "Completed");
  const client = mapBullhornCandidate({ id: 800004, firstName: "Boba", lastName: "Fett", onboardingStatus: "Completed" }, true);
  assert.equal(client?.onboarding_status, null);
});
