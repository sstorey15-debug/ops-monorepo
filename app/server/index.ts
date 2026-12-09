/**
 * The console's HTTP server: Express for /api, Vite middleware in dev, static dist/ in production.
 * A thin shell (humble object) over server/api.ts, which holds the logic and the tests. Google AI Studio may
 * rewrite this file; keep the rule: keys come from the server's env only (RETELL_READ_KEY), never the browser.
 */
import express from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createApi } from "./api.ts";
import { reportReader } from "./integrations/bellview-read/index.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";

const app = express();
const api = createApi({ env: process.env });
const sales = reportReader(process.env.BELLVIEW_REPORT_PATH, process.env.BELLVIEW_DASHBOARD_PASSWORD);

app.use("/api", (req, res, next) => {
  if (sales.authenticated(req.get("authorization"))) {
    if (process.env.BELLVIEW_REPORT_PATH) res.set("Cache-Control", "private, no-store");
    next();
    return;
  }
  res.set("WWW-Authenticate", 'Basic realm="Bellview owner console", charset="UTF-8"');
  res.set("Cache-Control", "private, no-store");
  res.status(401).json({ error: "Owner authentication required." });
});

app.get("/api/bellview/report", async (_req, res) => {
  try {
    res.json(await sales.read());
  } catch {
    res.status(503).json({ error: "The sales report is unavailable." });
  }
});


app.get("/api/health", (_req, res) => {
  res.json(api.health());
});

app.get("/api/agents", async (_req, res) => {
  const out = await api.agents();
  res.status(out.status).json(out.body);
});

app.get("/api/agents-with-scripts", async (_req, res) => {
  const out = await api.agentsWithScripts();
  res.status(out.status).json(out.body);
});

app.get("/api/agents/:id", async (req, res) => {
  const out = await api.agentDetail(req.params.id);
  res.status(out.status).json(out.body);
});

app.get("/api/batches", async (_req, res) => {
  const out = await api.batches();
  res.status(out.status).json(out.body);
});

app.get("/api/batches/:id/validate", async (req, res) => {
  const out = await api.validateBatch(req.params.id);
  res.status(out.status).json(out.body);
});

app.get("/api/audit", async (_req, res) => {
  const out = await api.audit();
  res.status(out.status).json(out.body);
});

app.get("/api/gates", async (_req, res) => {
  const out = await api.gates();
  res.status(out.status).json(out.body);
});

if (process.env.NODE_ENV === "production") {
  app.use(express.static(join(ROOT, "dist")));
  app.get("/{*path}", (_req, res) => {
    res.sendFile(join(ROOT, "dist", "index.html"));
  });
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
}

app.listen(PORT, HOST, () => {
  console.log(`Voice ops console on http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
});
