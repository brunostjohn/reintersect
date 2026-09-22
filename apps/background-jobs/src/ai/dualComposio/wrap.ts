import type { Tool, ToolSet } from "ai";
import type { DualComposioSessions } from "#ai/agentSession";
import type { ToolkitAuthTypes } from "#ai/dualComposio/routing";
import type { MultiExecuteItem } from "#ai/schema";
import { publicConnectorToolName } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Option, pipe, Record, Ref, Runtime, Schema } from "effect";
import { readCachedAuthTypes, writeCachedAuthTypes } from "#ai/dualComposio/authTypesCache";
import {
  annotateSearchResult,
  buildToolkitAuthTypes,
  isGuardedGithubMutation,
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

interface ResolvedAuthTypes {
  readonly authTypes: ToolkitAuthTypes;
  readonly fresh: boolean;
}

export interface BuildDualComposioToolsOptions<R> {
  readonly blockGithubMutations: boolean;
  readonly sessions: DualComposioSessions;
  readonly runtime: Runtime.Runtime<R>;
  readonly authTypesCacheKey: string;
}

export const buildDualComposioTools = Effect.fn("ai.dualComposio.buildTools")(function* <R>({
  blockGithubMutations,
  sessions,
  runtime,
  authTypesCacheKey,
}: BuildDualComposioToolsOptions<R>) {
  const redis = yield* RedisClientService;

  const authTypesRef = yield* Ref.make(Option.none<ResolvedAuthTypes>());
  const cachedAuthTypes = readCachedAuthTypes(authTypesCacheKey).pipe(
    Effect.provideService(RedisClientService, redis),
  );
  const storeAuthTypes = (authTypes: ToolkitAuthTypes) =>
    writeCachedAuthTypes(authTypesCacheKey, authTypes).pipe(
      Effect.provideService(RedisClientService, redis),
    );

  const loadAuthTypes = Effect.gen(function* () {
    const [personal, workspace] = yield* Effect.all(
      [
        sessions.personal.toolkits({ isConnected: true }),
        sessions.workspace.toolkits({ isConnected: true }),
      ],
      { concurrency: "unbounded" },
    );

    const authTypes = buildToolkitAuthTypes(personal.items, workspace.items);

    yield* Ref.set(authTypesRef, Option.some({ authTypes, fresh: true }));
    yield* storeAuthTypes(authTypes);

    return authTypes;
  }).pipe(
    Effect.catchTag("ComposioError", (error) =>
      Effect.logWarning("Could not resolve toolkit auth scopes for this run", {
        cause: error.cause._tag,
      }).pipe(Effect.as(EMPTY_AUTH_TYPES)),
    ),
  );

  const adoptCachedAuthTypes = (authTypes: ToolkitAuthTypes) =>
    Ref.set(authTypesRef, Option.some({ authTypes, fresh: false })).pipe(
      Effect.as<ResolvedAuthTypes>({ authTypes, fresh: false }),
    );

  const resolveAuthTypes = Ref.get(authTypesRef).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          cachedAuthTypes.pipe(
            Effect.flatMap(
              Option.match({
                onNone: () =>
                  Effect.map(
                    loadAuthTypes,
                    (authTypes): ResolvedAuthTypes => ({
                      authTypes,
                      fresh: true,
                    }),
                  ),
                onSome: adoptCachedAuthTypes,
              }),
            ),
          ),
        onSome: Effect.succeed,
      }),
    ),
  );

  const routeItems = (items: ReadonlyArray<MultiExecuteItem>) =>
    Effect.gen(function* () {
      const resolved = yield* resolveAuthTypes;
      const route = routeMultiExecute(items, resolved.authTypes);

      if (route.kind !== "reject" || resolved.fresh) return route;

      return routeMultiExecute(items, yield* loadAuthTypes);
    });

  const tools = yield* sessions.personal.tools({ modifySchema: dualSessionModifySchema });

  const runPromise = Runtime.runPromise(runtime);

  const wrapSearch = (original: Tool): Tool => ({
    ...original,
    execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) => {
      const { authTypes } = await runPromise(resolveAuthTypes);
      const result = await original.execute?.(params, options);

      return annotateSearchResult(result, authTypes);
    },
  });

  const wrapMultiExecute = (original: Tool): Tool => ({
    ...original,
    execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) => {
      const decoded = decodeMultiExecuteParams(params);

      if (Option.isNone(decoded)) return original.execute?.(params, options);
      if (
        blockGithubMutations &&
        decoded.value.tools.some(({ tool_slug }) => isGuardedGithubMutation(tool_slug))
      ) {
        return rejectionResult(
          "This GitHub action changes repository content or pull request state, so it is not available through connected apps while coding tools are active. Use CommitChanges and SubmitDraftPullRequest for code and pull requests, and the sandbox gh command for reads and collaboration.",
        );
      }

      const route = await runPromise(routeItems(decoded.value.tools));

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
                  'The workspace-scoped execution could not reach the connected-app service. Try again, or use auth: "user" if a personal connection exists.',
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
    Record.mapKeys(publicConnectorToolName),
  ) satisfies ToolSet;
});
