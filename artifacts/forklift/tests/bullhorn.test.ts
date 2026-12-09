import test from "node:test";
import assert from "node:assert/strict";
import { bullhornSecretStatus, isValidBullhornEid, mapBullhornCandidate } from "../server/bullhorn.js";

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
