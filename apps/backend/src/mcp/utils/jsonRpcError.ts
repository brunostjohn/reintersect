import { HttpServerResponse } from "@effect/platform";
import { MCP_PROTECTED_RESOURCE_METADATA_URL } from "#mcp/utils/constants";

export const jsonRpcError = (options: { status: number; code: number; message: string }) =>
  HttpServerResponse.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: options.code,
        message: options.message,
      },
    },
    {
      status: options.status,
      headers:
        options.status === 401
          ? {
              "WWW-Authenticate": `Bearer resource_metadata="${MCP_PROTECTED_RESOURCE_METADATA_URL}"`,
            }
          : undefined,
    },
  );
