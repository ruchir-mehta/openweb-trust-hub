/**
 * Multi-origin local development server for the OpenWeb Trust & Discovery Hub
 * and its 4 cross-protocol demo endpoints (ports 8100..8104).
 *
 * Usage: node demos/serve-demos.mjs
 */

import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".hocon": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const NLWEB_CATALOG = [
  { id: "org-apples", name: "Organic Honeycrisp Apples", priceUsd: 4.5, unit: "lb", inStock: true },
  { id: "org-kale", name: "Lacinato Kale Bunch", priceUsd: 3.0, unit: "bunch", inStock: true },
  { id: "org-tomato", name: "Heirloom Cherry Tomatoes", priceUsd: 5.25, unit: "pint", inStock: true },
];

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function startStaticServer(dirPath, port, extraHandler = null) {
  const server = http.createServer(async (req, res) => {
    setCorsHeaders(res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    if (extraHandler && await extraHandler(req, res, url)) {
      return;
    }

    let relPath = decodeURIComponent(url.pathname);
    if (relPath === "/") relPath = "/index.html";
    const resolved = path.resolve(dirPath, `.${relPath}`);
    if (!resolved.startsWith(dirPath)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    try {
      let stat = await fs.stat(resolved);
      let filePath = resolved;
      if (stat.isDirectory()) {
        filePath = path.join(resolved, "index.html");
        stat = await fs.stat(filePath);
      }
      const ext = path.extname(filePath).toLowerCase();
      const body = await fs.readFile(filePath);
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
    }
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

async function handleA2aRpc(req, res, url) {
  if (req.method === "POST" && url.pathname === "/a2a") {
    const rpc = await readJsonBody(req);
    const text = rpc?.params?.message?.parts?.[0]?.text || "status";
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      jsonrpc: "2.0",
      id: rpc.id ?? null,
      result: {
        status: { state: "completed" },
        artifacts: [
          {
            parts: [{ kind: "text", text: `SkyBridge A2A demo response for: ${text}. Flight SB402 is on time at Gate B12.` }],
          },
        ],
      },
    }));
    return true;
  }
  return false;
}

async function handleNlwebMcp(req, res, url) {
  if (req.method === "POST" && url.pathname === "/mcp") {
    const rpc = await readJsonBody(req);
    if (rpc.method === "initialize") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: rpc.id,
        result: {
          protocolVersion: "2025-06-18",
          serverInfo: { name: "GreenGrocer NLWeb MCP", version: "0.1.0" },
          capabilities: { tools: {} },
        },
      }));
      return true;
    }
    if (rpc.method === "tools/list") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: rpc.id,
        result: {
          serverInfo: { name: "GreenGrocer NLWeb MCP", version: "0.1.0" },
          tools: [
            {
              name: "ask",
              description: "Ask a natural-language question about GreenGrocer's Schema.org organic produce catalog.",
              inputSchema: {
                type: "object",
                properties: { query: { type: "string", description: "Natural language question." } },
                required: ["query"],
              },
            },
            {
              name: "list_produce",
              description: "Return available organic produce items and unit prices.",
              inputSchema: { type: "object", properties: {} },
            },
          ],
        },
      }));
      return true;
    }
    if (rpc.method === "tools/call") {
      const name = rpc.params?.name;
      const query = String(rpc.params?.arguments?.query || "").toLowerCase();
      const items = query
        ? NLWEB_CATALOG.filter((i) => i.name.toLowerCase().includes(query))
        : NLWEB_CATALOG;
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: rpc.id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ tool: name, items: items.length ? items : NLWEB_CATALOG }) }],
        },
      }));
      return true;
    }
  }
  return false;
}

const servers = await Promise.all([
  startStaticServer(path.join(ROOT, "portal"), 8100),
  startStaticServer(path.join(ROOT, "demos", "wwaw-weather"), 8101),
  startStaticServer(path.join(ROOT, "demos", "a2a-travel"), 8102, handleA2aRpc),
  startStaticServer(path.join(ROOT, "demos", "nlweb-catalog"), 8103, handleNlwebMcp),
  startStaticServer(path.join(ROOT, "demos", "rogue-shop"), 8104),
]);

console.log("OpenWeb Trust & Discovery Hub running:");
console.log("  Portal (WWAW):      http://127.0.0.1:8100/");
console.log("  Demo WWAW Weather:  http://127.0.0.1:8101/weather_wwaw");
console.log("  Demo A2A Travel:    http://127.0.0.1:8102/.well-known/agent-card.json");
console.log("  Demo NLWeb/MCP:     http://127.0.0.1:8103/  (MCP POST /mcp)");
console.log("  Demo Rogue Fixture: http://127.0.0.1:8104/rogue_shop");

process.on("SIGINT", () => {
  for (const s of servers) s.close();
  process.exit(0);
});
