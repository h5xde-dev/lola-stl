import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { checkSwaggerAuth, openApiSpec, swaggerConfigured } from "@/lib/server/swagger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ASSETS = {
  "swagger-ui-bundle.js": "application/javascript; charset=utf-8",
  "swagger-ui-standalone-preset.js": "application/javascript; charset=utf-8",
  "swagger-ui.css": "text/css; charset=utf-8",
};
const cache = new Map();

const noindex = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" };
const locked = () => new Response("Нужен пароль", {
  status: 401,
  headers: { ...noindex, "WWW-Authenticate": 'Basic realm="lola-docs", charset="UTF-8"', "Content-Type": "text/plain; charset=utf-8" },
});
const off = () => new Response("Документация не настроена: задайте SWAGGER_PASSWORD", {
  status: 503, headers: { ...noindex, "Content-Type": "text/plain; charset=utf-8" },
});

function page() {
  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>lola.stl — API</title>
<link rel="stylesheet" href="/docs/swagger-ui.css">
</head>
<body>
<div id="swagger-ui"></div>
<script src="/docs/swagger-ui-bundle.js"></script>
<script src="/docs/swagger-ui-standalone-preset.js"></script>
<script>
SwaggerUIBundle({
  url: "/docs/openapi.json",
  dom_id: "#swagger-ui",
  presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
  layout: "StandaloneLayout",
  persistAuthorization: true,
  docExpansion: "list",
  defaultModelsExpandDepth: 1
});
</script>
</body>
</html>`;
  return new Response(html, { headers: { ...noindex, "Content-Type": "text/html; charset=utf-8" } });
}

async function asset(name) {
  if (!cache.has(name)) cache.set(name, await readFile(join(process.cwd(), "node_modules", "swagger-ui-dist", name)));
  return new Response(cache.get(name), { headers: { "Content-Type": ASSETS[name], "Cache-Control": "private, max-age=86400", "X-Robots-Tag": "noindex, nofollow" } });
}

export async function GET(req, { params }) {
  if (!swaggerConfigured()) return off();
  if (checkSwaggerAuth(req) !== "ok") return locked();
  const name = ((await params).path || []).join("/");
  if (!name) return page();
  if (name === "openapi.json") return Response.json(openApiSpec(), { headers: noindex });
  if (ASSETS[name]) return asset(name);
  return new Response("Not found", { status: 404, headers: noindex });
}
