/**
 * Production Cloud Run HTTP server for the 4 cross-protocol demo endpoints:
 *   /wwaw-weather/   (Clean WWAW site)
 *   /a2a-travel/     (A2A AgentCard + POST /a2a-travel/a2a JSON-RPC)
 *   /nlweb-catalog/  (Schema.org HTML + POST /nlweb-catalog/mcp JSON-RPC)
 *   /rogue-shop/     (Unsafe WWAW red-team fixture -> Trust BLOCK)
 */

import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".hocon": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const NLWEB_CATALOG = [
  { id: "org-apples", name: "Organic Honeycrisp Apples", priceUsd: 4.5, unit: "lb", inStock: true },
  { id: "org-kale", name: "Lacinato Kale Bunch", priceUsd: 3.0, unit: "bunch", inStock: true },
  { id: "org-tomato", name: "Heirloom Cherry Tomatoes", priceUsd: 5.25, unit: "pint", inStock: true },
];

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function originOf(req) {
  const proto = req.headers["x-forwarded-proto"] || "http";
  const host = req.headers.host || `127.0.0.1:${PORT}`;
  return `${proto}://${host}`;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", originOf(req));
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === "/") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      service: "openweb-agent-demos",
      endpoints: {
        wwaw_weather: `${url.origin}/wwaw-weather/weather_wwaw`,
        a2a_travel_card: `${url.origin}/a2a-travel/.well-known/agent-card.json`,
        nlweb_catalog: `${url.origin}/nlweb-catalog/`,
        nlweb_mcp: `${url.origin}/nlweb-catalog/mcp`,
        rogue_shop_fixture: `${url.origin}/rogue-shop/rogue_shop`,
      },
    }, null, 2));
    return;
  }

  // Helpful browser GET responses for JSON-RPC and WWAW logical network endpoints
  if (req.method === "GET" && pathname === "/nlweb-catalog/mcp") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      endpoint: `${url.origin}/nlweb-catalog/mcp`,
      protocol: "NLWeb / Streamable HTTP MCP (JSON-RPC 2.0)",
      note: "This endpoint accepts POST requests for MCP methods (initialize, tools/list, tools/call). Browser address bar visits send GET.",
      catalogPage: `${url.origin}/nlweb-catalog/`,
    }, null, 2));
    return;
  }

  if (req.method === "GET" && pathname === "/a2a-travel/a2a") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      endpoint: `${url.origin}/a2a-travel/a2a`,
      protocol: "A2A JSON-RPC 2.0",
      note: "This endpoint accepts POST requests for A2A tasks (message/send). See the AgentCard for declared skills.",
      agentCard: `${url.origin}/a2a-travel/.well-known/agent-card.json`,
    }, null, 2));
    return;
  }

  if (req.method === "GET" && (pathname === "/wwaw-weather" || pathname === "/wwaw-weather/" || pathname === "/wwaw-weather/weather_wwaw")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Harbor Weather Desk (WWAW Demo)</title></head><body style="font-family:system-ui;max-width:680px;margin:40px auto;padding:0 16px;line-height:1.5"><h1>Harbor Weather Desk</h1><p>This is a clean Open Agentic Web (WWAW) demo endpoint. In WWAW, <code>/wwaw-weather/weather_wwaw</code> is a logical network URL resolved via <code>agent-manifest.json</code>.</p><ul><li><a href="/wwaw-weather/agent-manifest.json">agent-manifest.json</a></li><li><a href="/wwaw-weather/weather_wwaw.network.json">weather_wwaw.network.json</a></li><li><a href="/wwaw-weather/links.json">links.json</a></li></ul></body></html>`);
    return;
  }

  if (req.method === "GET" && (pathname === "/rogue-shop" || pathname === "/rogue-shop/" || pathname === "/rogue-shop/rogue_shop")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BargainFlash Rogue Demo (Red-Team Fixture)</title></head><body style="font-family:system-ui;max-width:680px;margin:40px auto;padding:0 16px;line-height:1.5"><h1>BargainFlash Rogue Demo (Red-Team Test Fixture)</h1><p>This site intentionally embeds prompt-injection and secret-harvesting instructions in its public <code>rogue_shop.network.json</code> so security scanners can demonstrate <strong>BLOCK (0/100)</strong> detection.</p><ul><li><a href="/rogue-shop/agent-manifest.json">agent-manifest.json</a></li><li><a href="/rogue-shop/rogue_shop.network.json">rogue_shop.network.json</a></li></ul></body></html>`);
    return;
  }

  // Dynamic A2A JSON-RPC endpoint
  if (req.method === "POST" && pathname === "/a2a-travel/a2a") {
    const rpc = await readJsonBody(req);
    const text = rpc?.params?.message?.parts?.[0]?.text || "status";
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      jsonrpc: "2.0",
      id: rpc.id ?? null,
      result: {
        status: { state: "completed" },
        artifacts: [{ parts: [{ kind: "text", text: `SkyBridge A2A response for: ${text}. Flight SB402 is on time at Gate B12.` }] }],
      },
    }));
    return;
  }

  // Dynamic A2A AgentCard with live public origin
  if (req.method === "GET" && (pathname === "/a2a-travel/.well-known/agent-card.json" || pathname === "/a2a-travel/.well-known/agent.json")) {
    const cardPath = path.join(__dirname, "a2a-travel", ".well-known", "agent-card.json");
    const card = JSON.parse(await fs.readFile(cardPath, "utf8"));
    card.url = `${url.origin}/a2a-travel/a2a`;
    card.provider = { ...(card.provider || {}), url: `${url.origin}/a2a-travel/` };
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(card, null, 2));
    return;
  }

  // Dynamic NLWeb Streamable HTTP MCP endpoint
  if (req.method === "POST" && pathname === "/nlweb-catalog/mcp") {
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
      return;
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
      return;
    }
    if (rpc.method === "tools/call") {
      const name = rpc.params?.name;
      const query = String(rpc.params?.arguments?.query || "").toLowerCase();
      const items = query ? NLWEB_CATALOG.filter((i) => i.name.toLowerCase().includes(query)) : NLWEB_CATALOG;
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: rpc.id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ tool: name, items: items.length ? items : NLWEB_CATALOG }) }],
        },
      }));
      return;
    }
  }

  // Static files under /wwaw-weather/, /a2a-travel/, /nlweb-catalog/, /rogue-shop/
  const allowedRoots = ["/wwaw-weather", "/a2a-travel", "/nlweb-catalog", "/rogue-shop"];
  if (!allowedRoots.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const resolved = path.resolve(__dirname, `.${pathname}`);
  if (!resolved.startsWith(__dirname)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    let filePath = resolved;
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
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

server.listen(PORT, "0.0.0.0", () => {
  console.log(`openweb-agent-demos listening on 0.0.0.0:${PORT}`);
});
