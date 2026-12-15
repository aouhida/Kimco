export interface EquipTypeLike {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
}

export interface NamedLike {
  id: string;
  name: string;
  active: boolean;
}

export interface ComboLike {
  id: string;
  type_id: string;
  brand_id: string;
  attachment_id: string;
  power_train_id: string;
  active: boolean;
}

export interface BuildingEquipLike {
  building_id: string;
  config_id: string;
  active: boolean;
}

export interface LocationLike {
  id: string;
  code: string;
  campus_id: string;
  street?: string;
  active: boolean;
}

export interface GroupLike {
  id: string;
  name: string;
  client_id: string;
}

export interface AccountLike {
  id: string;
  name: string;
}

export interface ComboLookups {
  typesById: Map<string, EquipTypeLike>;
  brandsById: Map<string, NamedLike>;
  attachmentsById: Map<string, NamedLike>;
  powerTrainsById: Map<string, NamedLike>;
}

/** Natural alphabetical comparison so numbers inside names sort as numbers (EQ-17). */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function sortEquipmentTypes<T extends Pick<EquipTypeLike, "name" | "sort_order">>(items: T[]): T[] {
  return [...items].sort((a, b) => a.sort_order - b.sort_order || naturalCompare(a.name, b.name));
}

export function sortNamedItems<T extends Pick<NamedLike, "name">>(items: T[]): T[] {
  return [...items].sort((a, b) => naturalCompare(a.name, b.name));
}

export function formatComboName(combo: ComboLike, lookups: ComboLookups): string {
  const t = lookups.typesById.get(combo.type_id)?.name ?? "?";
  const b = lookups.brandsById.get(combo.brand_id)?.name ?? "?";
  const a = lookups.attachmentsById.get(combo.attachment_id)?.name ?? "?";
  const p = lookups.powerTrainsById.get(combo.power_train_id)?.name ?? "?";
  return `${t} · ${b} · ${a} · ${p}`;
}

/** Sort combos by type sort_order, then type name, brand, attachment, power (EQ-38). */
export function sortCombos<T extends ComboLike>(combos: T[], lookups: ComboLookups): T[] {
  return [...combos].sort((a, b) => {
    const ta = lookups.typesById.get(a.type_id);
    const tb = lookups.typesById.get(b.type_id);
    const orderDiff = (ta?.sort_order ?? 999) - (tb?.sort_order ?? 999);
    if (orderDiff !== 0) return orderDiff;
    const typeDiff = naturalCompare(ta?.name ?? "", tb?.name ?? "");
    if (typeDiff !== 0) return typeDiff;
    const brandDiff = naturalCompare(
      lookups.brandsById.get(a.brand_id)?.name ?? "",
      lookups.brandsById.get(b.brand_id)?.name ?? "",
    );
    if (brandDiff !== 0) return brandDiff;
    const attDiff = naturalCompare(
      lookups.attachmentsById.get(a.attachment_id)?.name ?? "",
      lookups.attachmentsById.get(b.attachment_id)?.name ?? "",
    );
    if (attDiff !== 0) return attDiff;
    return naturalCompare(
      lookups.powerTrainsById.get(a.power_train_id)?.name ?? "",
      lookups.powerTrainsById.get(b.power_train_id)?.name ?? "",
    );
  });
}

/** Returns config_ids that copying from source to target would turn on (EQ-65). */
export function planCopyFromLocation(
  sourceLocationId: string,
  targetLocationId: string,
  allConfigs: ComboLike[],
  allBuildingEquip: BuildingEquipLike[],
): Set<string> {
  if (!sourceLocationId || !targetLocationId || sourceLocationId === targetLocationId) {
    return new Set();
  }
  const activeConfigIds = new Set(allConfigs.filter((c) => c.active).map((c) => c.id));
  const targetActive = new Set(
    allBuildingEquip
      .filter((be) => be.building_id === targetLocationId && be.active)
      .map((be) => be.config_id),
  );
  const toAdd = new Set<string>();
  for (const be of allBuildingEquip) {
    if (
      be.building_id === sourceLocationId &&
      be.active &&
      activeConfigIds.has(be.config_id) &&
      !targetActive.has(be.config_id)
    ) {
      toAdd.add(be.config_id);
    }
  }
  return toAdd;
}

/** Picks default source location for Copy: same group with most machines, else overall with most machines (EQ-61). */
export function pickDefaultCopySource(
  targetLocationId: string,
  activeLocations: LocationLike[],
  allConfigs: ComboLike[],
  allBuildingEquip: BuildingEquipLike[],
): string {
  const target = activeLocations.find((l) => l.id === targetLocationId);
  const others = activeLocations.filter((l) => l.id !== targetLocationId);
  if (others.length === 0) return "";

  const activeConfigIds = new Set(allConfigs.filter((c) => c.active).map((c) => c.id));
  const counts = new Map<string, number>();
  for (const be of allBuildingEquip) {
    if (be.active && activeConfigIds.has(be.config_id)) {
      counts.set(be.building_id, (counts.get(be.building_id) ?? 0) + 1);
    }
  }

  const sameGroup = target ? others.filter((l) => l.campus_id === target.campus_id) : [];
  const pool = sameGroup.length > 0 ? sameGroup : others;
  const sorted = [...pool].sort(
    (a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || naturalCompare(a.code, b.code),
  );
  return sorted[0]?.id ?? "";
}

const YES_VALUES = new Set(["yes", "y", "x", "1", "true", "on"]);
const NO_VALUES = new Set(["no", "n", "", "0", "false", "off"]);

/** Parses Yes/No values strictly per EQ-78. */
export function parseYesNo(raw: unknown): { ok: true; value: boolean } | { ok: false; rawText: string } {
  const rawText = raw == null ? "" : String(raw).trim();
  const norm = rawText.toLowerCase();
  if (YES_VALUES.has(norm)) return { ok: true, value: true };
  if (NO_VALUES.has(norm)) return { ok: true, value: false };
  return { ok: false, rawText };
}

export interface HeaderParseResult {
  error: string | null;
  headerRowIndex: number;
  cols: {
    account: number;
    group: number;
    location: number;
    type: number;
    brand: number;
    attachment: number;
    power: number;
    atLocation: number;
  };
}

const REQUIRED_HEADERS: { key: keyof HeaderParseResult["cols"]; label: string }[] = [
  { key: "location", label: "Location" },
  { key: "type", label: "Type" },
  { key: "brand", label: "Brand" },
  { key: "attachment", label: "Attachment" },
  { key: "power", label: "Power" },
  { key: "atLocation", label: "At location" },
];

/** Finds the header row (first row with a cell reading "Location") and validates required columns (EQ-75, EQ-76). */
export function findHeaderRowAndColumns(rows: unknown[][]): HeaderParseResult {
  const emptyCols = { account: -1, group: -1, location: -1, type: -1, brand: -1, attachment: -1, power: -1, atLocation: -1 };
  let headerRowIndex = -1;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] ?? [];
    if (row.some((cell) => String(cell ?? "").trim().toLowerCase() === "location")) {
      headerRowIndex = i;
      break;
    }
  }

  if (headerRowIndex === -1) {
    return {
      error: 'Could not find a "Location" header. Use Export Excel to get the right columns.',
      headerRowIndex: -1,
      cols: emptyCols,
    };
  }

  const headerCells = (rows[headerRowIndex] ?? []).map((c) => String(c ?? "").trim().toLowerCase());
  const cols = {
    account: headerCells.indexOf("account"),
    group: headerCells.indexOf("group"),
    location: headerCells.indexOf("location"),
    type: headerCells.indexOf("type"),
    brand: headerCells.indexOf("brand"),
    attachment: headerCells.indexOf("attachment"),
    power: headerCells.indexOf("power"),
    atLocation: headerCells.indexOf("at location"),
  };

  const missing = REQUIRED_HEADERS.filter((h) => cols[h.key] === -1).map((h) => h.label);
  if (missing.length > 0) {
    return {
      error: `Missing column(s): ${missing.join(", ")}.`,
      headerRowIndex,
      cols,
    };
  }

  // Check if there is at least one non-blank row under headers
  const hasData = rows.slice(headerRowIndex + 1).some((r) => (r ?? []).some((c) => String(c ?? "").trim() !== ""));
  if (!hasData) {
    return {
      error: "The file has no rows under the headers.",
      headerRowIndex,
      cols,
    };
  }

  return { error: null, headerRowIndex, cols };
}

export type ImportRowStatus = "turn_on" | "turn_off" | "no_change" | "error";

export interface ImportPlanRow {
  rowNo: number; // 1-based Excel row number (EQ-79)
  status: ImportRowStatus;
  account: string;
  group: string;
  location: string;
  type: string;
  brand: string;
  attachment: string;
  power: string;
  note: string;
  locationId?: string;
  configId?: string;
  targetActive?: boolean;
}

export interface ImportPlan {
  fileError: string | null;
  rows: ImportPlanRow[];
  counts: {
    turnOn: number;
    turnOff: number;
    noChange: number;
    errors: number;
  };
}

/** Plans every row of an Equipment-by-location import sheet (EQ-75..EQ-79, A6). */
export function planEquipmentImport(
  sheetRows: unknown[][],
  ctx: {
    locations: LocationLike[];
    groups: GroupLike[];
    accounts: AccountLike[];
    configs: ComboLike[];
    lookups: ComboLookups;
    buildingEquip: BuildingEquipLike[];
  },
): ImportPlan {
  const header = findHeaderRowAndColumns(sheetRows);
  if (header.error) {
    return { fileError: header.error, rows: [], counts: { turnOn: 0, turnOff: 0, noChange: 0, errors: 0 } };
  }

  const groupById = new Map(ctx.groups.map((g) => [g.id, g]));
  const accountById = new Map(ctx.accounts.map((a) => [a.id, a]));
  const activeLocs = ctx.locations.filter((l) => l.active);

  // Build combo lookup keyed by lowercased "type|brand|attachment|power"
  const comboKey = (t: string, b: string, a: string, p: string) =>
    `${t.trim().toLowerCase()}|${b.trim().toLowerCase()}|${a.trim().toLowerCase()}|${p.trim().toLowerCase()}`;
  const comboByKey = new Map<string, ComboLike>();
  for (const c of ctx.configs) {
    const t = ctx.lookups.typesById.get(c.type_id)?.name ?? "";
    const b = ctx.lookups.brandsById.get(c.brand_id)?.name ?? "";
    const a = ctx.lookups.attachmentsById.get(c.attachment_id)?.name ?? "";
    const p = ctx.lookups.powerTrainsById.get(c.power_train_id)?.name ?? "";
    comboByKey.set(comboKey(t, b, a, p), c);
  }

  // Current active assignments
  const activePairSet = new Set(
    ctx.buildingEquip.filter((be) => be.active).map((be) => `${be.building_id}:${be.config_id}`),
  );

  const seenPairs = new Set<string>();
  const planned: ImportPlanRow[] = [];
  const counts = { turnOn: 0, turnOff: 0, noChange: 0, errors: 0 };

  const cell = (row: unknown[], idx: number) => (idx >= 0 ? String(row[idx] ?? "").trim() : "");

  for (let i = header.headerRowIndex + 1; i < sheetRows.length; i++) {
    const raw = sheetRows[i] ?? [];
    if (raw.every((c) => String(c ?? "").trim() === "")) continue;

    const rowNo = i + 1; // 1-based Excel row number
    const account = cell(raw, header.cols.account);
    const group = cell(raw, header.cols.group);
    const location = cell(raw, header.cols.location);
    const type = cell(raw, header.cols.type);
    const brand = cell(raw, header.cols.brand);
    const attachment = cell(raw, header.cols.attachment);
    const power = cell(raw, header.cols.power);
    const atLocRaw = header.cols.atLocation >= 0 ? raw[header.cols.atLocation] : "";

    const baseRow = { rowNo, account, group, location, type, brand, attachment, power };
    const fail = (note: string) => {
      counts.errors++;
      planned.push({ ...baseRow, status: "error", note });
    };

    // 1. Location check
    if (!location) {
      fail("Location is missing.");
      continue;
    }

    const locNorm = location.toLowerCase();
    const grpNorm = group.toLowerCase();
    const accNorm = account.toLowerCase();

    let candidates = activeLocs.filter((l) => l.code.trim().toLowerCase() === locNorm);
    if (accNorm) {
      candidates = candidates.filter((l) => {
        const g = groupById.get(l.campus_id);
        const acc = g ? accountById.get(g.client_id) : undefined;
        return acc?.name.trim().toLowerCase() === accNorm;
      });
    }
    if (grpNorm) {
      candidates = candidates.filter((l) => {
        const g = groupById.get(l.campus_id);
        return g?.name.trim().toLowerCase() === grpNorm;
      });
    }

    if (candidates.length === 0) {
      fail(
        group
          ? `Location ${location} in ${group} is not set up.`
          : account
            ? `Location ${location} in ${account} is not set up.`
            : `Location ${location} is not set up.`,
      );
      continue;
    }
    if (candidates.length > 1) {
      fail(`Location ${location} is in more than one group. Fill in the Group column.`);
      continue;
    }
    const matchedLoc = candidates[0];
    const matchedGroupName = groupById.get(matchedLoc.campus_id)?.name ?? group;

    // 2. Combo check
    const combo = comboByKey.get(comboKey(type, brand, attachment, power));
    if (!combo) {
      fail(`${type} / ${brand} / ${attachment} / ${power} is not a combo yet. Add it under Equipment combos first.`);
      continue;
    }
    if (!combo.active) {
      fail("That combo is turned off under Equipment combos.");
      continue;
    }

    // 3. Yes / No check
    const yn = parseYesNo(atLocRaw);
    if (!yn.ok) {
      fail(`At location must be Yes or No, not "${yn.rawText}".`);
      continue;
    }

    // 4. Duplicate row check
    const pairKey = `${matchedLoc.id}:${combo.id}`;
    if (seenPairs.has(pairKey)) {
      fail("Listed more than once in the file.");
      continue;
    }
    seenPairs.add(pairKey);

    // 5. Diff against current state
    const currentlyOn = activePairSet.has(pairKey);
    if (yn.value === currentlyOn) {
      counts.noChange++;
      planned.push({
        ...baseRow,
        group: matchedGroupName,
        status: "no_change",
        note: "",
        locationId: matchedLoc.id,
        configId: combo.id,
        targetActive: yn.value,
      });
    } else if (yn.value) {
      counts.turnOn++;
      planned.push({
        ...baseRow,
        group: matchedGroupName,
        status: "turn_on",
        note: "",
        locationId: matchedLoc.id,
        configId: combo.id,
        targetActive: true,
      });
    } else {
      counts.turnOff++;
      planned.push({
        ...baseRow,
        group: matchedGroupName,
        status: "turn_off",
        note: "",
        locationId: matchedLoc.id,
        configId: combo.id,
        targetActive: false,
      });
    }
  }

  return { fileError: null, rows: planned, counts };
}
