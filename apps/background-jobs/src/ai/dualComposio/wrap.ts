import type { Tool, ToolSet } from "ai";
import type { DualComposioSessions } from "#ai/agentSession";
import type { ToolkitAuthTypes } from "#ai/dualComposio/routing";
import { Effect, Option, pipe, Record, Ref, Runtime, Schema } from "effect";
import {
  annotateSearchResult,
  buildToolkitAuthTypes,
  MULTI_EXECUTE_SLUG,
  routeMultiExecute,
  SEARCH_SLUG,
  stripItemAuth,
} from "#ai/dualComposio/routing";
import { dualSessionModifySchema } from "#ai/dualComposio/toolSchemaModifier";
import { MultiExecuteParamsSchema } from "#ai/schema";

const EMPTY_AUTH_TYPES: ToolkitAuthTypes = new Map();

const decodeMultiExecuteParams = Schema.decodeUnknownOption(MultiExecuteParamsSchema);

const rejectionResult = (message: string) => ({
  data: null,
  error: message,
  successful: false,
  logId: null,
});

type ToolExecute = NonNullable<Tool["execute"]>;
type ToolExecuteParams = Parameters<ToolExecute>[0];
type ToolExecuteOptions = Parameters<ToolExecute>[1];

export interface BuildDualComposioToolsOptions<R> {
  readonly sessions: DualComposioSessions;
  readonly runtime: Runtime.Runtime<R>;
}

export const buildDualComposioTools = Effect.fn("ai.dualComposio.buildTools")(function* <R>({
  sessions,
  runtime,
}: BuildDualComposioToolsOptions<R>) {
  const authTypesRef = yield* Ref.make(Option.none<ToolkitAuthTypes>());

  const loadAuthTypes = Effect.gen(function* () {
    const [personal, workspace] = yield* Effect.all(
      [
        sessions.personal.toolkits({ isConnected: true }),
        sessions.workspace.toolkits({ isConnected: true }),
      ],
      { concurrency: 2 },
    );

    const authTypes = buildToolkitAuthTypes(personal.items, workspace.items);

    yield* Ref.set(authTypesRef, Option.some(authTypes));

    return authTypes;
  }).pipe(
    Effect.catchTag("ComposioError", (error) =>
      Effect.logWarning("Could not resolve toolkit auth scopes for this run", {
        cause: error.cause._tag,
      }).pipe(Effect.as(EMPTY_AUTH_TYPES)),
    ),
  );

  const cachedOrLoadAuthTypes = Ref.get(authTypesRef).pipe(
    Effect.flatMap(Option.match({ onNone: () => loadAuthTypes, onSome: Effect.succeed })),
  );

  const tools = yield* sessions.personal.tools({ modifySchema: dualSessionModifySchema });

  const runPromise = Runtime.runPromise(runtime);

  const wrapSearch = (original: Tool): Tool => ({
    ...original,
    execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) => {
      const authTypes = await runPromise(loadAuthTypes);
      const result = await original.execute?.(params, options);

      return annotateSearchResult(result, authTypes);
    },
  });

  const wrapMultiExecute = (original: Tool): Tool => ({
    ...original,
    execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) => {
      const decoded = decodeMultiExecuteParams(params);

      if (Option.isNone(decoded)) return original.execute?.(params, options);

      const authTypes = await runPromise(cachedOrLoadAuthTypes);
      const route = routeMultiExecute(decoded.value.tools, authTypes);

      if (route.kind === "reject") return rejectionResult(route.message);

      const cleaned = { ...decoded.value, tools: stripItemAuth(decoded.value.tools) };

      if (route.kind === "personal") return original.execute?.(cleaned, options);

      return runPromise(
        sessions.workspace
          .execute({
            toolSlug: MULTI_EXECUTE_SLUG,
            arguments: { ...cleaned, sync_response_to_workbench: false },
          })
          .pipe(
            Effect.catchTag("ComposioError", () =>
              Effect.succeed(
                rejectionResult(
                  'The workspace-scoped execution failed to reach Composio. Try again, or use auth: "user" if a personal connection exists.',
                ),
              ),
            ),
          ),
      );
    },
  });

  return pipe(
    tools,
    (all) => Record.modify(all, SEARCH_SLUG, wrapSearch),
    (all) => Record.modify(all, MULTI_EXECUTE_SLUG, wrapMultiExecute),
  ) satisfies ToolSet;
});
