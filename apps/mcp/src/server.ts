import { mcpAuthMcpUse } from "better-auth/plugins/mcp/client/adapters";
import { MCPServer, RedisSessionStore, RedisStreamManager } from "mcp-use/server";
import { API_URL, dev, MCP_URL } from "@/constants";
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
    origin: !dev
      ? [
          "https://app.reintersect.com",
          "https://dev.dashboard-internal.corp.reintersect.com",
          "https://dev.panopticon-internal.corp.reintersect.com",
          "https://panopticon.reintersect.com",
        ]
      : [
          `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`,
          "https://app.reintersect.com",
          "http://10.3.150.142:5173",
        ],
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
    // @ts-expect-error - redis is a compatible ioredis client
    client: redis,
  }),
  streamManager: new RedisStreamManager({
    // @ts-expect-error - redis is a compatible ioredis client
    client: redis,
    // @ts-expect-error - redis is a compatible ioredis client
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
