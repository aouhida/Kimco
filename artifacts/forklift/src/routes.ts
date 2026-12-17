import type { Role } from "@/auth/permissions";

export type NavGroup = "Overview" | "Roster" | "Certification" | "Setup" | "Program";

export interface RouteDef {
  path: string;
  title: string;
  group: NavGroup;
  /** Permission key that must be >= minPerm (defaults to 1). */
  perm?: string;
  /** Minimum permission level required for `perm` (1 = view, 2 = edit). */
  minPerm?: number;
  /** Only these roles can open it (checked on top of perm). */
  roles?: Role[];
  /** Restricted strictly to Super Admins (is_super_admin = true). */
  superAdminOnly?: boolean;
  blurb: string;
}

export const ROUTES: RouteDef[] = [
  { path: "/", title: "Dashboard", group: "Overview", perm: "dashboard", blurb: "Tiles and lists for the people you can see." },
  { path: "/employees", title: "Employees", group: "Roster", perm: "employees", blurb: "Find a person and open their profile." },
  { path: "/employees/add", title: "Add employee", group: "Roster", perm: "add_employee", blurb: "Add one person to the roster." },
  { path: "/import", title: "Import roster", group: "Roster", perm: "import", blurb: "Add or update many people from a file." },
  { path: "/photos", title: "Upload photos", group: "Roster", perm: "photo_upload", blurb: "Add badge photos by Employee ID." },
  { path: "/records", title: "Training records", group: "Certification", perm: "tests", minPerm: 2, blurb: "Written tests and other required documents." },
  { path: "/schedule", title: "Schedule evals", group: "Certification", perm: "schedule", blurb: "Book a Certifier for one person or a group." },
  { path: "/calendar", title: "Calendar", group: "Certification", perm: "calendar", roles: ["admin", "staff", "evaluator"], blurb: "Day, week and month views of appointments." },
  { path: "/inbox", title: "Inbox", group: "Certification", perm: "calendar", blurb: "Notices and replies about appointments." },
  { path: "/evals", title: "Today's evals", group: "Certification", perm: "evals", blurb: "Record pass or fail for today's appointments." },
  { path: "/overrides", title: "Overrides", group: "Certification", roles: ["admin"], blurb: "Review eval overrides." },
  { path: "/badges", title: "Badges", group: "Certification", perm: "badges", blurb: "Print badge cards and verification copies." },
  { path: "/reports", title: "Reports", group: "Program", perm: "report_certified", blurb: "Certified operators, due dates and gaps." },
  { path: "/activity", title: "Activity log", group: "Program", roles: ["admin"], blurb: "Who changed what, and when." },
  { path: "/setup/accounts", title: "Accounts and locations", group: "Setup", roles: ["admin"], blurb: "Divisions, branches, accounts, groups and locations." },
  { path: "/setup/equipment-lists", title: "Equipment lists", group: "Setup", roles: ["admin"], blurb: "Types, brands, attachments and power trains." },
  { path: "/setup/equipment-combos", title: "Equipment combos", group: "Setup", perm: "combos_view", blurb: "Machine setups and where they are used." },
  { path: "/setup/equipment-by-location", title: "Equipment by location", group: "Setup", roles: ["admin"], blurb: "Assign combos to locations, copy, export and import." },
  { path: "/setup/certifiers", title: "Evaluators", group: "Setup", roles: ["admin"], blurb: "People who run hands-on evals and their linked logins." },
  { path: "/setup/doc-types", title: "Documentation types", group: "Setup", roles: ["admin"], blurb: "Training document types and per-account rules." },
  { path: "/setup/cert-types", title: "Certification types", group: "Setup", roles: ["admin"], blurb: "Certification reasons, icons and badge colors." },
  { path: "/setup/reasons", title: "Reason lists", group: "Setup", roles: ["admin"], blurb: "Pick-list choices for declines, cancels, feedback and file removal." },
  { path: "/setup/lists", title: "Agencies", group: "Setup", roles: ["admin"], blurb: "Staffing agencies on employee records." },
  { path: "/setup/users", title: "Users and access", group: "Setup", roles: ["admin"], blurb: "Logins, roles and which accounts each person can see." },
  { path: "/setup/settings", title: "Settings", group: "Setup", roles: ["admin"], blurb: "Defaults, password rules and the permissions grid." },
  { path: "/setup/bullhorn", title: "Bullhorn connection", group: "Setup", roles: ["admin"], superAdminOnly: true, blurb: "Connection test and read-only sync for Super Admins." },
];

export const GROUP_ORDER: NavGroup[] = ["Overview", "Roster", "Certification", "Setup", "Program"];
