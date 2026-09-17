import { McpServer } from "@effect/ai";
import { Encoding, Layer } from "effect";
import { McpAuth } from "#mcp/auth";
import { MCP_ICONS } from "#mcp/icons";
import icon from "./icon.svg" with { type: "text" };

declare const COMMIT_SHORT_SHA: string;

const MCP_SERVER_VERSION =
  typeof COMMIT_SHORT_SHA === "undefined" ? "unspecified" : COMMIT_SHORT_SHA;

const MCP_ICON_DATA_URI = `data:image/svg+xml;base64,${Encoding.encodeBase64(icon)}`;

export const McpTransport = McpServer.layerHttpRouter({
  name: "Reintersect",
  title: "Reintersect",
  version: MCP_SERVER_VERSION,
  description: "Conversations built from first principles.",
  websiteUrl: "https://reintersect.com",
  icons: [...MCP_ICONS, { src: MCP_ICON_DATA_URI, mimeType: "image/svg+xml", sizes: ["any"] }],
  path: "/mcp",
}).pipe(Layer.provide(McpAuth.layer));
