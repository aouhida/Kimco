import { naturalCompare } from "@/equipment/equipmentLogic";

export interface DivisionLike {
  id: string;
  name: string;
  active: boolean;
}

export interface BranchLike {
  id: string;
  name: string;
  division_id: string | null;
  active: boolean;
}

export interface AccountLike {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

export interface GroupLike {
  id: string;
  name: string;
  client_id: string;
  branch_id: string | null;
  timezone: string;
  active: boolean;
}

export interface LocationLike {
  id: string;
  code: string;
  campus_id: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  active: boolean;
}

export interface SetupUsageRow {
  building_id: string;
  certs: number;
  employees: number;
  in_use: boolean;
}

export interface FlatLocationRow {
  locationId: string;
  code: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  address: string;
  locationActive: boolean;
  groupId: string;
  groupName: string;
  groupTimezone: string;
  groupActive: boolean;
  accountId: string;
  accountName: string;
  accountActive: boolean;
  branchId: string | null;
  branchName: string;
  branchActive: boolean;
  divisionId: string | null;
  divisionName: string;
  divisionActive: boolean;
  /** Row counts as On only when both location and group are active (ACC-13). */
  effectiveOn: boolean;
  certs: number;
  employees: number;
  inUse: boolean;
}

export type LocationSortKey =
  | "division"
  | "branch"
  | "account"
  | "location"
  | "group"
  | "address"
  | "usedBy"
  | "status";

export function trimCollapse(s: unknown): string {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

export function formatAddress(l: Pick<LocationLike, "street" | "city" | "state" | "zip">): string {
  const parts = [l.street, l.city, [l.state, l.zip].filter(Boolean).join(" ")].filter(Boolean);
  return parts.join(", ");
}

export function validateStateZip(state: string, zip: string): string | null {
  const st = state.trim().toUpperCase();
  const zp = zip.trim();
  if (!/^[A-Z]{2}$/.test(st)) return "State must be 2 letters (for example CA or TX).";
  if (!/^\d{5}(-\d{4})?$/.test(zp)) return "ZIP must be 5 digits or ZIP+4 (for example 92374).";
  return null;
}

export function buildFlatLocationRows(params: {
  divisions: DivisionLike[];
  branches: BranchLike[];
  accounts: AccountLike[];
  groups: GroupLike[];
  locations: LocationLike[];
  usage: SetupUsageRow[];
}): FlatLocationRow[] {
  const divById = new Map(params.divisions.map((d) => [d.id, d]));
  const brById = new Map(params.branches.map((b) => [b.id, b]));
  const accById = new Map(params.accounts.map((a) => [a.id, a]));
  const grpById = new Map(params.groups.map((g) => [g.id, g]));
  const usageById = new Map(params.usage.map((u) => [u.building_id, u]));

  return params.locations.map((loc) => {
    const grp = grpById.get(loc.campus_id);
    const acc = grp ? accById.get(grp.client_id) : undefined;
    const br = grp?.branch_id ? brById.get(grp.branch_id) : undefined;
    const div = br?.division_id ? divById.get(br.division_id) : undefined;
    const u = usageById.get(loc.id);
    const groupActive = grp?.active ?? true;
    return {
      locationId: loc.id,
      code: loc.code,
      street: loc.street,
      city: loc.city,
      state: loc.state,
      zip: loc.zip,
      address: formatAddress(loc),
      locationActive: loc.active,
      groupId: loc.campus_id,
      groupName: grp?.name ?? "",
      groupTimezone: grp?.timezone ?? "America/Los_Angeles",
      groupActive,
      accountId: acc?.id ?? grp?.client_id ?? "",
      accountName: acc?.name ?? "",
      accountActive: acc?.active ?? true,
      branchId: br?.id ?? null,
      branchName: br?.name ?? "",
      branchActive: br?.active ?? true,
      divisionId: div?.id ?? null,
      divisionName: div?.name ?? "",
      divisionActive: div?.active ?? true,
      effectiveOn: loc.active && groupActive,
      certs: u?.certs ?? 0,
      employees: u?.employees ?? 0,
      inUse: u?.in_use ?? false,
    };
  });
}

export function filterAndSortLocationRows(
  rows: FlatLocationRow[],
  opts: {
    search: string;
    branchId: string;
    showOff: boolean;
    sortKey: LocationSortKey;
    sortDir: "asc" | "desc";
  },
): FlatLocationRow[] {
  const q = opts.search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (!opts.showOff && !r.effectiveOn) return false;
    if (opts.branchId && r.branchId !== opts.branchId) return false;
    if (q) {
      const hay = `${r.divisionName} ${r.branchName} ${r.accountName} ${r.code} ${r.groupName} ${r.address}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = opts.sortDir === "asc" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    switch (opts.sortKey) {
      case "division":
        return (naturalCompare(a.divisionName, b.divisionName) || naturalCompare(a.branchName, b.branchName) || naturalCompare(a.code, b.code)) * dir;
      case "branch":
        return (naturalCompare(a.branchName, b.branchName) || naturalCompare(a.groupName, b.groupName) || naturalCompare(a.code, b.code)) * dir;
      case "account":
        return (naturalCompare(a.accountName, b.accountName) || naturalCompare(a.code, b.code)) * dir;
      case "location":
        return naturalCompare(a.code, b.code) * dir;
      case "group":
        return (naturalCompare(a.groupName, b.groupName) || naturalCompare(a.code, b.code)) * dir;
      case "address":
        return naturalCompare(a.address, b.address) * dir;
      case "usedBy":
        return ((a.certs - b.certs) || (Number(a.inUse) - Number(b.inUse))) * dir;
      case "status":
        return (Number(a.effectiveOn) - Number(b.effectiveOn)) * dir;
    }
  });
}

export interface GroupSection {
  id: string;
  name: string;
  timezone: string;
  active: boolean;
  accountId: string;
  accountName: string;
  rows: FlatLocationRow[];
  totalLocations: number;
  onLocations: number;
  totalCerts: number;
  isEmpty: boolean;
}

export interface BranchSection {
  id: string | null; // null = "No branch yet: edit a row to set it"
  name: string;
  divisionId: string | null;
  active: boolean;
  groups: GroupSection[];
  totalGroups: number;
  totalLocations: number;
  totalCerts: number;
  isEmpty: boolean;
}

export interface DivisionSection {
  id: string | null; // null = "No division yet"
  name: string;
  active: boolean;
  branches: BranchSection[];
  totalGroups: number;
  totalLocations: number;
  totalCerts: number;
  isEmpty: boolean;
}

/** Nests filtered rows into Division -> Branch -> Group sections, including empty headings when unfiltered (ACC-30..ACC-36). */
export function nestLocationSections(params: {
  rows: FlatLocationRow[];
  allLocations: LocationLike[];
  divisions: DivisionLike[];
  branches: BranchLike[];
  groups: GroupLike[];
  accounts: AccountLike[];
  showOff: boolean;
  isFiltered: boolean;
}): { sections: DivisionSection[]; accountsWithNoLocations: AccountLike[] } {
  const { rows, allLocations, divisions, branches, groups, accounts, showOff, isFiltered } = params;
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const locCountByGroup = new Map<string, number>();
  const locCountByAccount = new Map<string, number>();
  const grpById = new Map(groups.map((g) => [g.id, g]));

  for (const l of allLocations) {
    locCountByGroup.set(l.campus_id, (locCountByGroup.get(l.campus_id) ?? 0) + 1);
    const g = grpById.get(l.campus_id);
    if (g) locCountByAccount.set(g.client_id, (locCountByAccount.get(g.client_id) ?? 0) + 1);
  }

  const accountsWithNoLocations = accounts
    .filter((a) => (locCountByAccount.get(a.id) ?? 0) === 0 && (showOff || a.active))
    .sort((a, b) => naturalCompare(a.name, b.name));

  // Build mutable maps
  const divMap = new Map<string, DivisionSection>();
  const getOrCreateDiv = (id: string | null, name: string, active: boolean) => {
    const key = id ?? "__none__";
    let d = divMap.get(key);
    if (!d) {
      d = {
        id,
        name: id ? name : "No division yet",
        active,
        branches: [],
        totalGroups: 0,
        totalLocations: 0,
        totalCerts: 0,
        isEmpty: true,
      };
      divMap.set(key, d);
    }
    return d;
  };

  const brMap = new Map<string, BranchSection>();
  const getOrCreateBr = (divSec: DivisionSection, id: string | null, name: string, active: boolean) => {
    const key = `${divSec.id ?? "__none__"}::${id ?? "__none__"}`;
    let b = brMap.get(key);
    if (!b) {
      b = {
        id,
        name: id ? name : "No branch yet: edit a row to set it",
        divisionId: divSec.id,
        active,
        groups: [],
        totalGroups: 0,
        totalLocations: 0,
        totalCerts: 0,
        isEmpty: true,
      };
      brMap.set(key, b);
      divSec.branches.push(b);
    }
    return b;
  };

  const grpMap = new Map<string, GroupSection>();
  const getOrCreateGrp = (brSec: BranchSection, g: GroupLike) => {
    let gs = grpMap.get(g.id);
    if (!gs) {
      gs = {
        id: g.id,
        name: g.name,
        timezone: g.timezone,
        active: g.active,
        accountId: g.client_id,
        accountName: accById.get(g.client_id)?.name ?? "",
        rows: [],
        totalLocations: 0,
        onLocations: 0,
        totalCerts: 0,
        isEmpty: (locCountByGroup.get(g.id) ?? 0) === 0,
      };
      grpMap.set(g.id, gs);
      brSec.groups.push(gs);
    }
    return gs;
  };

  // Seed empty divisions/branches/groups when unfiltered (ACC-34)
  if (!isFiltered) {
    for (const d of divisions) {
      if (showOff || d.active) getOrCreateDiv(d.id, d.name, d.active);
    }
    for (const b of branches) {
      if (!showOff && !b.active) continue;
      const d = b.division_id ? divisions.find((x) => x.id === b.division_id) : undefined;
      const divSec = getOrCreateDiv(d?.id ?? null, d?.name ?? "", d?.active ?? true);
      getOrCreateBr(divSec, b.id, b.name, b.active);
    }
    for (const g of groups) {
      if (!showOff && !g.active) continue;
      const b = g.branch_id ? branches.find((x) => x.id === g.branch_id) : undefined;
      const d = b?.division_id ? divisions.find((x) => x.id === b.division_id) : undefined;
      const divSec = getOrCreateDiv(d?.id ?? null, d?.name ?? "", d?.active ?? true);
      const brSec = getOrCreateBr(divSec, b?.id ?? null, b?.name ?? "", b?.active ?? true);
      getOrCreateGrp(brSec, g);
    }
  }

  // Place rows
  for (const r of rows) {
    const divSec = getOrCreateDiv(r.divisionId, r.divisionName, r.divisionActive);
    const brSec = getOrCreateBr(divSec, r.branchId, r.branchName, r.branchActive);
    const gObj = grpById.get(r.groupId) ?? {
      id: r.groupId,
      name: r.groupName,
      client_id: r.accountId,
      branch_id: r.branchId,
      timezone: r.groupTimezone,
      active: r.groupActive,
    };
    const grpSec = getOrCreateGrp(brSec, gObj);
    grpSec.rows.push(r);
  }

  // Compute totals & sort sections
  const sections = [...divMap.values()]
    .map((d) => {
      d.branches.sort((a, b) => {
        if (!a.id) return 1;
        if (!b.id) return -1;
        return naturalCompare(a.name, b.name);
      });
      for (const b of d.branches) {
        b.groups.sort((a, b2) => naturalCompare(a.name, b2.name));
        for (const g of b.groups) {
          g.totalLocations = g.rows.length;
          g.onLocations = g.rows.filter((r) => r.effectiveOn).length;
          g.totalCerts = g.rows.reduce((s, r) => s + r.certs, 0);
        }
        b.totalGroups = b.groups.length;
        b.totalLocations = b.groups.reduce((s, g) => s + g.totalLocations, 0);
        b.totalCerts = b.groups.reduce((s, g) => s + g.totalCerts, 0);
        b.isEmpty = b.groups.every((g) => g.isEmpty);
      }
      d.totalGroups = d.branches.reduce((s, b) => s + b.totalGroups, 0);
      d.totalLocations = d.branches.reduce((s, b) => s + b.totalLocations, 0);
      d.totalCerts = d.branches.reduce((s, b) => s + b.totalCerts, 0);
      d.isEmpty = d.branches.every((b) => b.isEmpty);
      return d;
    })
    .sort((a, b) => {
      if (!a.id) return 1;
      if (!b.id) return -1;
      return naturalCompare(a.name, b.name);
    });

  return { sections, accountsWithNoLocations };
}

export interface AccountsImportRow {
  rowNo: number;
  status: "new" | "change" | "no_change" | "error";
  division: string;
  branch: string;
  account: string;
  location: string;
  group: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  active: boolean;
  whatHappens: string;
  existingLocationId?: string;
}

export interface AccountsImportPlan {
  fileError: string | null;
  rows: AccountsImportRow[];
  counts: { newCount: number; changed: number; noChange: number; errors: number };
}

/** Plans an Accounts & Locations Excel/CSV import (ACC-70..ACC-78, A8). */
export function planAccountsImport(
  sheetRows: unknown[][],
  ctx: {
    divisions: DivisionLike[];
    branches: BranchLike[];
    accounts: AccountLike[];
    groups: GroupLike[];
    locations: LocationLike[];
  },
): AccountsImportPlan {
  const emptyCounts = { newCount: 0, changed: 0, noChange: 0, errors: 0 };
  let headerIdx = -1;
  for (let i = 0; i < sheetRows.length; i++) {
    if ((sheetRows[i] ?? []).some((c) => trimCollapse(c).toLowerCase() === "location")) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) {
    return {
      fileError: 'Could not find a "Location" header. Use Export Excel to get the right columns.',
      rows: [],
      counts: emptyCounts,
    };
  }

  const hdr = (sheetRows[headerIdx] ?? []).map((c) => trimCollapse(c).toLowerCase());
  const col = {
    division: hdr.indexOf("division"),
    branch: hdr.indexOf("branch"),
    account: hdr.indexOf("account"),
    location: hdr.indexOf("location"),
    group: hdr.indexOf("group"),
    street: hdr.indexOf("street"),
    city: hdr.indexOf("city"),
    state: hdr.indexOf("state"),
    zip: hdr.indexOf("zip"),
    status: hdr.indexOf("status"),
  };

  const req: [keyof typeof col, string][] = [
    ["division", "Division"],
    ["branch", "Branch"],
    ["account", "Account"],
    ["location", "Location"],
    ["street", "Street"],
    ["city", "City"],
    ["zip", "ZIP"],
  ];
  const missing = req.filter(([k]) => col[k] === -1).map(([, label]) => label);
  if (missing.length > 0) {
    return { fileError: `Missing column(s): ${missing.join(", ")}.`, rows: [], counts: emptyCounts };
  }

  const dataRows = sheetRows.slice(headerIdx + 1);
  if (!dataRows.some((r) => (r ?? []).some((c) => trimCollapse(c) !== ""))) {
    return { fileError: "The file has no rows under the headers.", rows: [], counts: emptyCounts };
  }

  const divById = new Map(ctx.divisions.map((d) => [d.id, d]));
  const brByLower = new Map(ctx.branches.map((b) => [b.name.toLowerCase(), b]));
  const accByLower = new Map(ctx.accounts.map((a) => [a.name.toLowerCase(), a]));
  const grpById = new Map(ctx.groups.map((g) => [g.id, g]));

  // Map branch+account+location (lowercased) -> existing location
  const existingByKey = new Map<string, { loc: LocationLike; grp: GroupLike }>();
  for (const loc of ctx.locations) {
    const grp = grpById.get(loc.campus_id);
    if (!grp) continue;
    const br = grp.branch_id ? ctx.branches.find((b) => b.id === grp.branch_id) : undefined;
    const acc = ctx.accounts.find((a) => a.id === grp.client_id);
    if (br && acc) {
      const k = `${br.name.toLowerCase()}|${acc.name.toLowerCase()}|${loc.code.toLowerCase()}`;
      existingByKey.set(k, { loc, grp });
    }
  }

  // First pass: collect keys to flag EVERY copy of duplicate rows (ACC-73)
  const keyCounts = new Map<string, number>();
  const rawParsed: {
    rowNo: number;
    division: string;
    branch: string;
    account: string;
    location: string;
    group: string;
    street: string;
    city: string;
    state: string;
    zip: string;
    active: boolean;
    key: string;
  }[] = [];

  for (let i = headerIdx + 1; i < sheetRows.length; i++) {
    const r = sheetRows[i] ?? [];
    if (r.every((c) => trimCollapse(c) === "")) continue;
    const division = trimCollapse(r[col.division]);
    const branch = trimCollapse(r[col.branch]);
    const account = trimCollapse(r[col.account]);
    const location = trimCollapse(r[col.location]);
    const group = col.group >= 0 ? trimCollapse(r[col.group]) : "";
    const street = trimCollapse(r[col.street]);
    const city = trimCollapse(r[col.city]);
    const state = col.state >= 0 ? trimCollapse(r[col.state]).toUpperCase() : "";
    const zip = trimCollapse(r[col.zip]);
    const statusRaw = col.status >= 0 ? trimCollapse(r[col.status]).toLowerCase() : "";
    const active = statusRaw !== "off";
    const key = `${branch.toLowerCase()}|${account.toLowerCase()}|${location.toLowerCase()}`;
    if (branch && account && location) {
      keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
    }
    rawParsed.push({ rowNo: i + 1, division, branch, account, location, group, street, city, state, zip, active, key });
  }

  const out: AccountsImportRow[] = [];
  const counts = { ...emptyCounts };

  for (const row of rawParsed) {
    const missFields: string[] = [];
    if (!row.division) missFields.push("Division");
    if (!row.branch) missFields.push("Branch");
    if (!row.account) missFields.push("Account");
    if (!row.location) missFields.push("Location");
    if (!row.street) missFields.push("Street");
    if (!row.city) missFields.push("City");
    if (!row.state) missFields.push("State");
    if (!row.zip) missFields.push("ZIP");

    if (missFields.length > 0) {
      counts.errors++;
      out.push({ ...row, status: "error", whatHappens: `Missing: ${missFields.join(", ")}` });
      continue;
    }

    const szErr = validateStateZip(row.state, row.zip);
    if (szErr) {
      counts.errors++;
      out.push({ ...row, status: "error", whatHappens: szErr });
      continue;
    }

    if ((keyCounts.get(row.key) ?? 0) > 1) {
      counts.errors++;
      out.push({ ...row, status: "error", whatHappens: "Listed more than once in the file." });
      continue;
    }

    const existingBr = brByLower.get(row.branch.toLowerCase());
    if (existingBr?.division_id) {
      const brDiv = divById.get(existingBr.division_id);
      if (brDiv && brDiv.name.toLowerCase() !== row.division.toLowerCase()) {
        counts.errors++;
        out.push({
          ...row,
          status: "error",
          whatHappens: `Branch ${row.branch} is in ${brDiv.name}, not ${row.division}.`,
        });
        continue;
      }
    }

    const match = existingByKey.get(row.key);
    if (match) {
      const diffs: string[] = [];
      if (match.loc.street !== row.street) diffs.push(`street ${match.loc.street} → ${row.street}`);
      if (match.loc.city !== row.city) diffs.push(`city ${match.loc.city} → ${row.city}`);
      if (match.loc.state.toUpperCase() !== row.state) diffs.push(`state ${match.loc.state} → ${row.state}`);
      if (match.loc.zip !== row.zip) diffs.push(`ZIP ${match.loc.zip} → ${row.zip}`);
      if (match.loc.active !== row.active) diffs.push(row.active ? "turn on" : "turn off");
      if (row.group && match.grp.name !== row.group) diffs.push(`group name ${match.grp.name} → ${row.group}`);

      if (diffs.length === 0) {
        counts.noChange++;
        out.push({ ...row, status: "no_change", whatHappens: "", existingLocationId: match.loc.id });
      } else {
        counts.changed++;
        out.push({ ...row, status: "change", whatHappens: diffs.join(", "), existingLocationId: match.loc.id });
      }
      continue;
    }

    // Check if code + street match an existing location in another group -> likely move (A8)
    const likelyMove = ctx.locations.find(
      (l) =>
        l.code.trim().toLowerCase() === row.location.toLowerCase() &&
        l.street.trim().toLowerCase() === row.street.toLowerCase(),
    );
    if (likelyMove) {
      counts.errors++;
      out.push({
        ...row,
        status: "error",
        whatHappens: "Looks like a move. Moves are done one at a time with Edit.",
      });
      continue;
    }

    // New location
    const targetGroup = row.group || `${row.branch} ${row.account}`;
    const notes = [`New location in ${targetGroup}.`];
    if (!accByLower.has(row.account.toLowerCase())) notes.push("New account.");
    if (!existingBr) notes.push("New branch.");
    counts.newCount++;
    out.push({ ...row, status: "new", whatHappens: notes.join(" ") });
  }

  return { fileError: null, rows: out, counts };
}
