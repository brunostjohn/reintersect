import "@/sentry";

// mcp-use uses express style side effects for tool registration
// it's quite nasty
import "@/tools";
import "@/prompts";
import "@/resourceTemplates";

import { log } from "@/log";
import { server } from "@/server";

import "@/lib/sentryMcpMiddleware";

server.app.get("/healthz", (c) => c.json({ status: "ok" }));

server.listen(4000).then(() => {
  log.info("Server running");
});
