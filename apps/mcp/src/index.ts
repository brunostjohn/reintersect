// mcp-use uses express style side effects for tool registration
// it's quite nasty
import "@/tools";
import "@/prompts";
import "@/resourceTemplates";

import { log } from "@/log";
import { server } from "@/server";

server.listen(4000).then(() => {
  log.info("Server running");
});
