import type { Span } from "@sentry/node";
import { captureException, startSpan } from "@sentry/node";
import { server } from "@/server";

const SERVER_ATTRS = {
  "mcp.server.name": "reintersect",
  "mcp.server.version": "1.0.0",
  "mcp.transport": "http",
  "network.transport": "tcp",
} as const;

const captureMcpError = (error: unknown, errorType: string, span?: Span) => {
  try {
    if (span?.isRecording()) {
      span.setStatus({ code: 2 /* SPAN_STATUS_ERROR */, message: "internal_error" });
    }

    captureException(error, {
      mechanism: {
        type: "mcp_server",
        handled: false,
        data: { error_type: errorType },
      },
    });
  } catch {}
};

const sessionAttrs = (sessionId?: string) => (sessionId ? { "mcp.session.id": sessionId } : {});

const argumentAttrs = (args?: Record<string, unknown>) => {
  if (!args) return {};
  return Object.fromEntries(
    Object.entries(args).map(([k, v]) => [`mcp.request.argument.${k}`, String(v)]),
  );
};

const setToolResultAttrs = (span: Span, result: unknown) => {
  try {
    if (!result || typeof result !== "object") return;
    const r = result as Record<string, unknown>;

    if (typeof r.isError === "boolean") {
      span.setAttribute("mcp.tool.result.is_error", r.isError);
      if (r.isError) {
        span.setStatus({ code: 2 /* SPAN_STATUS_ERROR */, message: "internal_error" });
      }
    }

    if (Array.isArray(r.content)) {
      span.setAttribute("mcp.tool.result.content_count", r.content.length);
    }
  } catch {}
};

server.use("mcp:tools/call", async (ctx, next) => {
  const { name: toolName } = ctx.params;

  return await startSpan(
    {
      op: "mcp.server",
      name: `tools/call ${toolName}`,
      attributes: {
        "mcp.method.name": "tools/call",
        "mcp.tool.name": toolName,
        ...SERVER_ATTRS,
        ...argumentAttrs(ctx.params.arguments),
        ...sessionAttrs(ctx.session?.sessionId),
      },
    },
    async (span) => {
      try {
        const result = await next();
        setToolResultAttrs(span, result);
        return result;
      } catch (error) {
        captureMcpError(error, "tool_execution", span);
        throw error;
      }
    },
  );
});

server.use("mcp:resources/read", async (ctx, next) => {
  const { uri } = ctx.params;

  return await startSpan(
    {
      op: "mcp.server",
      name: `resources/read ${uri}`,
      attributes: {
        "mcp.method.name": "resources/read",
        "mcp.resource.uri": uri,
        ...SERVER_ATTRS,
        ...sessionAttrs(ctx.session?.sessionId),
      },
    },
    async (span) => {
      try {
        return await next();
      } catch (error) {
        captureMcpError(error, "resource_operation", span);
        throw error;
      }
    },
  );
});

server.use("mcp:prompts/get", async (ctx, next) => {
  const { name: promptName } = ctx.params;

  return await startSpan(
    {
      op: "mcp.server",
      name: `prompts/get ${promptName}`,
      attributes: {
        "mcp.method.name": "prompts/get",
        "mcp.prompt.name": promptName,
        ...SERVER_ATTRS,
        ...argumentAttrs(ctx.params.arguments),
        ...sessionAttrs(ctx.session?.sessionId),
      },
    },
    async (span) => {
      try {
        return await next();
      } catch (error) {
        captureMcpError(error, "prompt_execution", span);
        throw error;
      }
    },
  );
});
