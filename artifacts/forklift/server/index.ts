import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { accountRouter } from "./account.js";
import { adminUsersRouter } from "./adminUsers.js";
import { bullhornRouter } from "./bullhorn.js";
import { logError, logInfo } from "./log.js";
import { securityHeaders } from "./security.js";
import { publicConfig } from "./supabase.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = process.env.WEB_DIR ?? path.resolve(here, "public");
const port = Number(process.env.PORT ?? 5000);

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(securityHeaders(process.env.SUPABASE_URL));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, connected: publicConfig() !== null });
});

// Only the public address and the publishable key. The service role key is never sent to a browser.
app.get("/api/config", (_req, res) => {
  const cfg = publicConfig();
  res.setHeader("Cache-Control", "no-store");
  res.json(cfg ? { connected: true, supabaseUrl: cfg.url, publishableKey: cfg.publishableKey } : { connected: false });
});

app.post("/api/client-log", express.json({ limit: "4kb" }), (req, res) => {
  const where = typeof req.body?.where === "string" ? req.body.where.slice(0, 80) : "client";
  const message = typeof req.body?.message === "string" ? req.body.message.slice(0, 500) : "";
  logError(`browser:${where}`, message);
  res.status(204).end();
});

app.use("/api/account", accountRouter);
app.use("/api/admin/users", adminUsersRouter);
app.use("/api/bullhorn", bullhornRouter);
app.use("/api", (_req, res) => void res.status(404).json({ error: "Not found." }));

app.get("/robots.txt", (_req, res) => {
  res.type("text/plain").send("User-agent: *\nDisallow: /\n");
});

app.use(express.static(webDir, { index: false, maxAge: "1h" }));
app.get(/.*/, (_req, res) => {
  res.sendFile(path.join(webDir, "index.html"));
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logError("server", err);
  res.status(500).json({ error: "Something went wrong. Try again." });
});

app.listen(port, "0.0.0.0", () => logInfo("server", `listening on ${port}`));
