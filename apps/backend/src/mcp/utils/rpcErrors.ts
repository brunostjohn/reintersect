import { jsonRpcError } from "#mcp/utils/jsonRpcError";

export const unauthorized = jsonRpcError({
  status: 401,
  code: -32_000,
  message: "Authentication required",
});

export const unsupportedProtocolVersion = jsonRpcError({
  status: 400,
  code: -32_600,
  message: "Unsupported MCP-Protocol-Version",
});

export const internalError = jsonRpcError({
  status: 500,
  code: -32_603,
  message: "Internal error",
});
