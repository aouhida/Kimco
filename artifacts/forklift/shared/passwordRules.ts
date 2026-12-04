// Password rules from R-024. Used by the sign-in screens (live checklist) and by the server (the real check, defect D4).
export interface PasswordContext {
  fullName: string;
  email: string;
  /** Account (client) names read from the database. Nothing is hard-coded here (R-327). */
  blockedWords: string[];
}

export interface RuleResult {
  id: string;
  label: string;
  ok: boolean;
}

const APP_WORDS = ["kimco", "forklift"];
const COMMON_WORDS = [
  "password", "passw0rd", "letmein", "welcome", "qwerty", "admin", "login", "iloveyou", "monkey", "dragon",
  "football", "baseball", "master", "sunshine", "princess", "changeme", "abc123", "trustno1", "warehouse", "badge", "license",
];

const MIN_WORD = 3;

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function personWords(ctx: PasswordContext): string[] {
  const nameParts = ctx.fullName.split(/[\s,.-]+/).map(clean).filter((w) => w.length >= MIN_WORD);
  const emailName = clean(ctx.email.split("@")[0] ?? "");
  const out = [...nameParts];
  if (emailName.length >= MIN_WORD) out.push(emailName);
  return out;
}

export function checkPassword(password: string, ctx: PasswordContext): RuleResult[] {
  const flat = clean(password);
  const hit = (words: string[]) => words.map(clean).filter((w) => w.length >= MIN_WORD).some((w) => flat.includes(w));
  const fullNameFlat = clean(ctx.fullName);
  return [
    { id: "length", label: "At least 12 characters", ok: password.length >= 12 },
    { id: "upper", label: "An uppercase letter", ok: /[A-Z]/.test(password) },
    { id: "lower", label: "A lowercase letter", ok: /[a-z]/.test(password) },
    { id: "number", label: "A number", ok: /[0-9]/.test(password) },
    { id: "symbol", label: "A symbol, like ! or #", ok: /[^A-Za-z0-9]/.test(password) },
    {
      id: "name",
      label: "Does not contain your name",
      ok: !hit(personWords(ctx)) && !(fullNameFlat.length >= MIN_WORD && flat.includes(fullNameFlat)),
    },
    { id: "company", label: "Does not contain a company or account name", ok: !hit([...APP_WORDS, ...ctx.blockedWords]) },
    { id: "common", label: "Does not contain a common word", ok: !hit(COMMON_WORDS) },
  ];
}

export const passwordOk = (password: string, ctx: PasswordContext) => checkPassword(password, ctx).every((r) => r.ok);
