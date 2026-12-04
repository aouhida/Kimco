import test from "node:test";
import assert from "node:assert/strict";
import { checkPassword, passwordOk } from "../shared/passwordRules.ts";

const ctx = { fullName: "Pat Rivera", email: "pat.rivera@example.com", blockedWords: ["Acme Logistics"] };
const failing = (p: string) => checkPassword(p, ctx).filter((r) => !r.ok).map((r) => r.id);

test("a strong password passes", () => assert.ok(passwordOk("Tr4ctor!Lantern#92", ctx)));
test("too short", () => assert.deepEqual(failing("Aa1!aa"), ["length"]));
test("needs all character types", () => assert.ok(failing("alllowercaseletters").length >= 3));
test("rejects the person's name", () => assert.ok(failing("Rivera-Zebra!4829x").includes("name")));
test("rejects the email name", () => assert.ok(failing("Pat.RiveraZ!4829xx").includes("name")));
test("rejects an account name from the database", () => assert.ok(failing("Zx!acmeLogistics4829").includes("company")));
test("rejects common words", () => assert.ok(failing("Zx!Password4829qq").includes("common")));
