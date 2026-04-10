import { mcpAuthMcpUse } from "better-auth/plugins/mcp/client/adapters";
import { MCPServer } from "mcp-use/server";
import { API_URL, MCP_URL } from "@/constants";
import { RedisSessionStore } from "@/lib/sessionStore";
import { RedisStreamManager } from "@/lib/streamManager";
import { redis } from "@/redis";

export const server = new MCPServer({
  name: "reintersect",
  title: "Reintersect",
  version: "1.0.0",
  description: "Conversations built from first principles.",
  host: "0.0.0.0",
  baseUrl: MCP_URL,
  favicon: "favicon.png",
  websiteUrl: "https://reintersect.com",
  cors: {
    origin: "*",
    allowMethods: ["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Accept",
      "Authorization",
      "mcp-protocol-version",
      "mcp-session-id",
      "X-Proxy-Token",
      "X-Target-URL",
    ],
    exposeHeaders: ["mcp-session-id"],
    credentials: true,
  },
  sessionStore: new RedisSessionStore({
    client: redis,
  }),
  streamManager: new RedisStreamManager({
    client: redis,
    pubSubClient: redis.duplicate(),
  }),
  icons: [
    {
      src: "favicon.png",
      mimeType: "image/png",
      sizes: ["722x722"],
    },
  ],
  oauth: mcpAuthMcpUse({
    authURL: `${API_URL}/auth`,
  }),
});
