import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFlatLocationRows,
  filterAndSortLocationRows,
  nestLocationSections,
  planAccountsImport,
  validateStateZip,
} from "../src/setup/accountsLogic.ts";

describe("accountsLogic", () => {
  const divisions = [
    { id: "d1", name: "On-Site", active: true },
    { id: "d2", name: "KOIS", active: true },
  ];
  const branches = [
    { id: "b1", name: "82", division_id: "d1", active: true },
    { id: "b2", name: "63", division_id: "d2", active: true },
  ];
  const accounts = [
    { id: "a1", name: "Alpha", code: "ALP", active: true },
    { id: "a2", name: "Empty Co", code: "EMP", active: true },
  ];
  const groups = [
    { id: "g1", name: "82 Alpha", client_id: "a1", branch_id: "b1", timezone: "America/Los_Angeles", active: true },
    { id: "g2", name: "63 Alpha", client_id: "a1", branch_id: "b2", timezone: "America/Chicago", active: false },
  ];
  const locations = [
    { id: "l1", code: "B115", campus_id: "g1", street: "100 Main St", city: "Redlands", state: "CA", zip: "92374", active: true },
    { id: "l2", code: "B26", campus_id: "g1", street: "200 Oak Ave", city: "Redlands", state: "CA", zip: "92374", active: true },
    { id: "l3", code: "B10", campus_id: "g2", street: "300 Pine Rd", city: "Dallas", state: "TX", zip: "75001", active: true },
  ];
  const usage = [
    { building_id: "l1", certs: 5, employees: 8, in_use: true },
    { building_id: "l2", certs: 0, employees: 0, in_use: false },
  ];

  it("validates 2-letter state and 5-digit/ZIP+4 zip (A8)", () => {
    assert.equal(validateStateZip("CA", "92374"), null);
    assert.equal(validateStateZip("tx", "75001-1234"), null);
    assert.ok(validateStateZip("California", "92374"));
    assert.ok(validateStateZip("CA", "9237"));
  });

  it("marks row effectiveOn only when both location and group are on (ACC-13) and sorts B26 before B115 (ACC-20)", () => {
    const flat = buildFlatLocationRows({ divisions, branches, accounts, groups, locations, usage });
    const l3 = flat.find((r) => r.locationId === "l3")!;
    assert.equal(l3.effectiveOn, false); // group g2 is off!

    const sorted = filterAndSortLocationRows(flat, {
      search: "",
      branchId: "",
      showOff: false,
      sortKey: "location",
      sortDir: "asc",
    });
    assert.deepEqual(sorted.map((r) => r.code), ["B26", "B115"]);
  });

  it("nests into Division -> Branch -> Group sections and lists accounts with no locations (ACC-30..ACC-36)", () => {
    const flat = buildFlatLocationRows({ divisions, branches, accounts, groups, locations, usage });
    const visible = filterAndSortLocationRows(flat, {
      search: "",
      branchId: "",
      showOff: false,
      sortKey: "location",
      sortDir: "asc",
    });
    const { sections, accountsWithNoLocations } = nestLocationSections({
      rows: visible,
      allLocations: locations,
      divisions,
      branches,
      groups,
      accounts,
      showOff: false,
      isFiltered: false,
    });
    assert.equal(sections.length, 2); // KOIS (empty) + On-Site
    const onSite = sections.find((s) => s.name === "On-Site")!;
    assert.equal(onSite.totalLocations, 2);
    assert.equal(onSite.totalCerts, 5);
    assert.deepEqual(accountsWithNoLocations.map((a) => a.name), ["Empty Co"]);
  });

  it("plans Accounts & Locations import with new, change, no_change, duplicate, wrong-division, and likely-move errors", () => {
    const sheet: unknown[][] = [
      ["Division", "Branch", "Account", "Location", "Group", "Street", "City", "State", "ZIP", "Status"], // row 1
      ["On-Site", "82", "Alpha", "B115", "82 Alpha", "100 Main St", "Redlands", "CA", "92374", "On"], // row 2: no_change
      ["On-Site", "82", "Alpha", "B26", "82 Alpha", "250 Oak Ave", "Redlands", "CA", "92374", "Off"], // row 3: change
      ["On-Site", "83", "BrandNew", "B99", "", "999 Elm St", "Reno", "NV", "89501", "On"], // row 4: new
      ["KOIS", "82", "Alpha", "B500", "", "500 First St", "Redlands", "CA", "92374", "On"], // row 5: wrong division
      ["On-Site", "82", "Alpha", "B200", "", "100 Main St", "Redlands", "CA", "92374", "On"], // row 6: dup
      ["On-Site", "82", "Alpha", "B200", "", "100 Main St", "Redlands", "CA", "92374", "On"], // row 7: dup
      ["KOIS", "63", "Alpha", "B115", "", "100 Main St", "Redlands", "CA", "92374", "On"], // row 8: likely move
      ["On-Site", "82", "Alpha", "B300", "", "", "Redlands", "CA", "92374", "On"], // row 9: missing street
    ];

    const plan = planAccountsImport(sheet, { divisions, branches, accounts, groups, locations });
    assert.equal(plan.fileError, null);
    assert.equal(plan.counts.noChange, 1);
    assert.equal(plan.counts.changed, 1);
    assert.equal(plan.counts.newCount, 1);
    assert.equal(plan.counts.errors, 5);
    assert.match(plan.rows[1].whatHappens, /250 Oak Ave/);
    assert.match(plan.rows[1].whatHappens, /turn off/);
    assert.match(plan.rows[2].whatHappens, /New account\./);
    assert.match(plan.rows[2].whatHappens, /New branch\./);
    assert.match(plan.rows[3].whatHappens, /Branch 82 is in On-Site, not KOIS/);
    assert.match(plan.rows[4].whatHappens, /Listed more than once/);
    assert.match(plan.rows[5].whatHappens, /Listed more than once/);
    assert.match(plan.rows[6].whatHappens, /Looks like a move/);
    assert.match(plan.rows[7].whatHappens, /Missing: Street/);
  });
});
