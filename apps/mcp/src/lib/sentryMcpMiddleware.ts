import { Tracer } from "@effect/opentelemetry";
import { SpanStatusCode } from "@opentelemetry/api";
import { captureException } from "@sentry/node";
import { Cause, Effect, Exit, Option, Schema } from "effect";
import { ReintersectRuntime } from "@/runtime";
import { server } from "@/server";

const SERVER_ATTRS = {
  "mcp.server.name": "reintersect",
  "mcp.server.version": "1.0.0",
  "mcp.transport": "http",
  "network.transport": "tcp",
  "sentry.op": "mcp.server",
} as const;

const captureMcpError = (error: unknown, errorType: string) => {
  try {
    captureException(error, {
      mechanism: {
        type: "mcp_server",
        handled: false,
        data: { error_type: errorType },
      },
    });
  } catch {}
};

const argumentAttrs = (args?: Record<string, unknown>) => {
  if (!args) return {};
  const names = Object.keys(args).sort();

  return {
    "mcp.request.argument_count": names.length,
    "mcp.request.argument_names": names.join(","),
  };
};

const annotateToolResult = (result: unknown) => {
  if (!result || typeof result !== "object") return Effect.void;
  const record = result as Record<string, unknown>;

  return Effect.gen(function* () {
    yield* Effect.annotateCurrentSpan({
      ...(typeof record.isError === "boolean"
        ? { "mcp.tool.result.is_error": record.isError }
        : {}),
      ...(Array.isArray(record.content)
        ? { "mcp.tool.result.content_count": record.content.length }
        : {}),
    });

    if (record.isError === true) {
      yield* Tracer.currentOtelSpan.pipe(
        Effect.flatMap((span) =>
          Effect.sync(() =>
            span.setStatus({ code: SpanStatusCode.ERROR, message: "mcp_error_result" }),
          ),
        ),
        Effect.catchAll(() => Effect.void),
      );
    }
  });
};

interface McpOperationOptions<A> {
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly errorType: string;
  readonly name: string;
  readonly next: () => Promise<A>;
  readonly onSuccess?: (result: A) => Effect.Effect<void>;
}

class McpOperationError extends Schema.TaggedError<McpOperationError>()("McpOperationError", {
  cause: Schema.Unknown,
}) {}

const runMcpOperation = async <A>({
  attributes,
  errorType,
  name,
  next,
  onSuccess,
}: McpOperationOptions<A>) => {
  const exit = await Effect.tryPromise({
    try: next,
    catch: (cause) => new McpOperationError({ cause }),
  }).pipe(
    Effect.tap((result) => (onSuccess ? onSuccess(result) : Effect.void)),
    Effect.tapError(({ cause }) => Effect.sync(() => captureMcpError(cause, errorType))),
    Effect.withSpan(name, {
      attributes,
      kind: "server",
      root: true,
    }),
    Effect.exit,
    ReintersectRuntime.runPromise,
  );

  if (Exit.isSuccess(exit)) return exit.value;

  const originalError = Cause.failureOption(exit.cause).pipe(
    Option.filter((error): error is McpOperationError => error._tag === "McpOperationError"),
    Option.map((error) => error.cause),
  );

  throw Option.getOrElse(originalError, () => Cause.squash(exit.cause));
};

server.use("mcp:tools/call", async (ctx, next) => {
  const { name: toolName } = ctx.params;

  return await runMcpOperation({
    attributes: {
      "mcp.method.name": "tools/call",
      "mcp.tool.name": toolName,
      ...SERVER_ATTRS,
      ...argumentAttrs(ctx.params.arguments),
    },
    errorType: "tool_execution",
    name: `mcp.tools.call ${toolName}`,
    next,
    onSuccess: annotateToolResult,
  });
});

server.use(
  "mcp:resources/read",
  async (_ctx, next) =>
    await runMcpOperation({
      attributes: {
        "mcp.method.name": "resources/read",
        ...SERVER_ATTRS,
      },
      errorType: "resource_operation",
      name: "mcp.resources.read",
      next,
    }),
);

server.use("mcp:prompts/get", async (ctx, next) => {
  const { name: promptName } = ctx.params;

  return await runMcpOperation({
    attributes: {
      "mcp.method.name": "prompts/get",
      "mcp.prompt.name": promptName,
      ...SERVER_ATTRS,
      ...argumentAttrs(ctx.params.arguments),
    },
    errorType: "prompt_execution",
    name: `mcp.prompts.get ${promptName}`,
    next,
  });
});
