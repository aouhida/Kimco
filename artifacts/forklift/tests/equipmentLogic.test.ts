import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findHeaderRowAndColumns,
  formatComboName,
  naturalCompare,
  parseYesNo,
  pickDefaultCopySource,
  planCopyFromLocation,
  planEquipmentImport,
  sortCombos,
  sortEquipmentTypes,
  type ComboLike,
  type ComboLookups,
} from "../src/equipment/equipmentLogic.ts";

describe("equipmentLogic", () => {
  const lookups: ComboLookups = {
    typesById: new Map([
      ["t1", { id: "t1", name: "Sitdown", sort_order: 1, active: true }],
      ["t2", { id: "t2", name: "Reach", sort_order: 2, active: true }],
    ]),
    brandsById: new Map([
      ["b1", { id: "b1", name: "Toyota", active: true }],
      ["b2", { id: "b2", name: "Crown", active: true }],
    ]),
    attachmentsById: new Map([
      ["a1", { id: "a1", name: "Forks", active: true }],
      ["a2", { id: "a2", name: "Clamp", active: true }],
    ]),
    powerTrainsById: new Map([
      ["p1", { id: "p1", name: "Electric", active: true }],
      ["p2", { id: "p2", name: "Propane", active: true }],
    ]),
  };

  const combos: ComboLike[] = [
    { id: "c1", type_id: "t2", brand_id: "b2", attachment_id: "a1", power_train_id: "p1", active: true },
    { id: "c2", type_id: "t1", brand_id: "b1", attachment_id: "a1", power_train_id: "p2", active: true },
    { id: "c3", type_id: "t1", brand_id: "b2", attachment_id: "a2", power_train_id: "p1", active: true },
    { id: "c4", type_id: "t1", brand_id: "b1", attachment_id: "a2", power_train_id: "p1", active: false },
  ];

  it("sorts names naturally with numbers as numbers (EQ-17)", () => {
    assert.ok(naturalCompare("B2", "B10") < 0);
    const sorted = sortEquipmentTypes([
      { id: "x", name: "Reach", sort_order: 2 },
      { id: "y", name: "Sitdown", sort_order: 1 },
    ]);
    assert.deepEqual(sorted.map((s) => s.name), ["Sitdown", "Reach"]);
  });

  it("formats and sorts combos by type sort_order, brand, attachment, power (EQ-38)", () => {
    assert.equal(formatComboName(combos[1], lookups), "Sitdown · Toyota · Forks · Propane");
    const sorted = sortCombos(combos, lookups);
    // t1 Crown Clamp Electric (c3) < t1 Toyota Clamp Electric (c4) < t1 Toyota Forks Propane (c2) < t2 Crown Forks Electric (c1)
    assert.deepEqual(sorted.map((c) => c.id), ["c3", "c4", "c2", "c1"]);
  });

  it("plans copy-from-location adding only missing active combos (EQ-65) and picks default source (EQ-61)", () => {
    const locs = [
      { id: "l1", code: "B1", campus_id: "g1", active: true },
      { id: "l2", code: "B2", campus_id: "g1", active: true },
      { id: "l3", code: "B3", campus_id: "g2", active: true },
    ];
    const be = [
      { building_id: "l2", config_id: "c1", active: true },
      { building_id: "l2", config_id: "c2", active: true },
      { building_id: "l2", config_id: "c4", active: true }, // c4 is inactive combo!
      { building_id: "l1", config_id: "c1", active: true }, // already at target
      { building_id: "l3", config_id: "c1", active: true },
      { building_id: "l3", config_id: "c2", active: true },
      { building_id: "l3", config_id: "c3", active: true },
    ];
    // Same group l2 is picked over l3 even though l3 has more machines
    assert.equal(pickDefaultCopySource("l1", locs, combos, be), "l2");
    // Only c2 should be added (c1 already on, c4 combo is off)
    const add = planCopyFromLocation("l2", "l1", combos, be);
    assert.deepEqual([...add], ["c2"]);
  });

  it("parses Yes/No strictly per EQ-78", () => {
    for (const v of ["yes", "YES", " y ", "X", "1", "true", "on"]) {
      assert.deepEqual(parseYesNo(v), { ok: true, value: true });
    }
    for (const v of ["no", "N", "", null, "0", "false", "OFF"]) {
      assert.deepEqual(parseYesNo(v), { ok: true, value: false });
    }
    assert.deepEqual(parseYesNo("maybe"), { ok: false, rawText: "maybe" });
  });

  it("detects missing Location header and missing columns (EQ-76)", () => {
    assert.match(findHeaderRowAndColumns([["Foo", "Bar"]]).error ?? "", /Could not find a "Location" header/);
    assert.match(findHeaderRowAndColumns([["Location", "Type"]]).error ?? "", /Missing column\(s\): Brand, Attachment, Power, At location/);
    assert.match(
      findHeaderRowAndColumns([["Location", "Type", "Brand", "Attachment", "Power", "At location"]]).error ?? "",
      /no rows under the headers/,
    );
  });

  it("plans equipment import rows with all EQ-77 error rules, duplicate detection, and 1-based row numbers", () => {
    const accounts = [
      { id: "a1", name: "Alpha" },
      { id: "a2", name: "Beta" },
    ];
    const groups = [
      { id: "g1", name: "West", client_id: "a1" },
      { id: "g2", name: "East", client_id: "a2" },
    ];
    const locations = [
      { id: "l1", code: "B100", campus_id: "g1", active: true },
      { id: "l2", code: "B100", campus_id: "g2", active: true }, // duplicate code across groups!
    ];
    const buildingEquip = [
      { building_id: "l1", config_id: "c1", active: true },
    ];

    const sheet: unknown[][] = [
      ["Equipment Export Title"], // row 1 (title row skipped)
      ["Account", "Group", "Location", "Type", "Brand", "Attachment", "Power", "At location"], // row 2 header
      ["Alpha", "West", "B100", "Sitdown", "Toyota", "Forks", "Propane", "Yes"], // row 3: turn_on (c2)
      ["Alpha", "West", "B100", "Reach", "Crown", "Forks", "Electric", "No"], // row 4: turn_off (c1)
      ["Alpha", "West", "B100", "Sitdown", "Toyota", "Forks", "Propane", "Yes"], // row 5: duplicate error
      ["", "", "B100", "Sitdown", "Crown", "Clamp", "Electric", "Yes"], // row 6: ambiguous location
      ["Alpha", "West", "B100", "Sitdown", "Toyota", "Clamp", "Electric", "Yes"], // row 7: turned-off combo (c4)
      ["Alpha", "West", "B100", "Sitdown", "Crown", "Clamp", "Electric", "maybe"], // row 8: bad yes/no
      ["Alpha", "West", "B100", "Unknown", "Crown", "Clamp", "Electric", "Yes"], // row 9: missing combo
    ];

    const plan = planEquipmentImport(sheet, { locations, groups, accounts, configs: combos, lookups, buildingEquip });
    assert.equal(plan.fileError, null);
    assert.equal(plan.counts.turnOn, 1);
    assert.equal(plan.counts.turnOff, 1);
    assert.equal(plan.counts.noChange, 0);
    assert.equal(plan.counts.errors, 5);
    assert.equal(plan.rows[0].rowNo, 3);
    assert.equal(plan.rows[0].status, "turn_on");
    assert.equal(plan.rows[1].rowNo, 4);
    assert.equal(plan.rows[1].status, "turn_off");
    assert.match(plan.rows[2].note, /Listed more than once/);
    assert.match(plan.rows[3].note, /more than one group/);
    assert.match(plan.rows[4].note, /turned off under Equipment combos/);
    assert.match(plan.rows[5].note, /must be Yes or No, not "maybe"/);
    assert.match(plan.rows[6].note, /not a combo yet/);
  });
});
