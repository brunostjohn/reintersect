import type { McpToolKeyOptions } from "./types";
import { createHash } from "node:crypto";
import {
  MCP_TOOL_KEY_HASH_LENGTH,
  MCP_TOOL_KEY_MAX_LENGTH,
  MCP_TOOL_KEY_PREFIX,
  MCP_TOOL_KEY_SEPARATOR,
} from "./constants";

const UNSAFE_KEY_CHARACTERS = /[^a-zA-Z0-9_-]+/g;

const keySafe = (value: string) => value.replace(UNSAFE_KEY_CHARACTERS, "_");

export const mcpToolKey = ({ connectorSlug, toolName }: McpToolKeyOptions) => {
  const key = `${MCP_TOOL_KEY_PREFIX}${keySafe(connectorSlug)}${MCP_TOOL_KEY_SEPARATOR}${keySafe(toolName)}`;

  if (key.length <= MCP_TOOL_KEY_MAX_LENGTH) return key;

  const digest = createHash("sha256")
    .update(`${connectorSlug}/${toolName}`)
    .digest("hex")
    .slice(0, MCP_TOOL_KEY_HASH_LENGTH);

  return `${key.slice(0, MCP_TOOL_KEY_MAX_LENGTH - MCP_TOOL_KEY_HASH_LENGTH - 1)}_${digest}`;
};
