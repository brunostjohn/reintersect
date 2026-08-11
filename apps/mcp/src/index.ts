import "@/sentry";

// mcp-use uses express style side effects for tool registration
// it's quite nasty
import "@/tools";
import "@/prompts";
import "@/resourceTemplates";

import { log } from "@/log";
import { server } from "@/server";

import "@/lib/sentryMcpMiddleware";
import { API_URL, dev, MCP_URL } from "@/constants";

server.app.get("/healthz", (c) => c.json({ status: "ok" }));

if (!dev) {
  const protectedResourceMetadata = (resource: string) => ({
    resource,
    authorization_servers: [`${API_URL}/auth`],
    bearer_methods_supported: ["header"],
    resource_documentation:
      "This resource uses direct OAuth flow. Clients communicate directly with the authorization server.",
  });

  const rewriteResourceMetadataHeader = (wwwAuthenticate: string, metadataUrl: string) =>
    wwwAuthenticate.replace(`${MCP_URL}/.well-known/oauth-protected-resource`, metadataUrl);

  server.use("/mcp/*", async (c, next) => {
    await next();

    const wwwAuthenticate = c.res.headers.get("WWW-Authenticate");
    if (!wwwAuthenticate) return;

    c.res.headers.set(
      "WWW-Authenticate",
      rewriteResourceMetadataHeader(
        wwwAuthenticate,
        `${MCP_URL}/.well-known/oauth-protected-resource/mcp`,
      ),
    );
  });

  // This handles OAuth discovery for unauthenticated SSE clients, but it is not full token validation.
  server.use("/sse/*", async (c, next) => {
    const authorization = c.req.header("Authorization");
    if (!authorization) {
      c.header(
        "WWW-Authenticate",
        `Bearer error="unauthorized", error_description="Authorization needed", resource_metadata="${MCP_URL}/.well-known/oauth-protected-resource/sse"`,
      );
      return c.json({ error: "Missing Authorization header" }, 401);
    }

    await next();

    const wwwAuthenticate = c.res.headers.get("WWW-Authenticate");
    if (!wwwAuthenticate) return;

    c.res.headers.set(
      "WWW-Authenticate",
      rewriteResourceMetadataHeader(
        wwwAuthenticate,
        `${MCP_URL}/.well-known/oauth-protected-resource/sse`,
      ),
    );
  });

  server.get("/.well-known/oauth-protected-resource", (c) =>
    c.json(protectedResourceMetadata(`${MCP_URL}/mcp`)),
  );

  server.get("/.well-known/oauth-protected-resource/mcp", (c) =>
    c.json(protectedResourceMetadata(`${MCP_URL}/mcp`)),
  );

  server.get("/.well-known/oauth-protected-resource/sse", (c) =>
    c.json(protectedResourceMetadata(`${MCP_URL}/sse`)),
  );
}

server.listen(Number(process.env.STACK_MCP_PORT ?? process.env.PORT ?? 4000)).then(() => {
  log.info("Server running");
});
