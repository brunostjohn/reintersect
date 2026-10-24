import { ModelProvider, PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { readWorkspacePool } from "#services/modelAccounts/workspacePool";
import { dbFailure } from "#services/userModelCredentials/utils";

const EMPTY_POOL_STATUS = { claudeUsable: false, codexUsable: false };

export const refreshWorkspacePoolStatus = Effect.fn("ModelAccounts.refreshWorkspacePoolStatus")(
  function* (organizationId: string) {
    const db = yield* PrismaService;

    const entries = yield* readWorkspacePool({ organizationId });
    const status = {
      claudeUsable: Array.some(
        entries,
        ({ provider }) => provider === ModelProvider.AnthropicClaudeCode,
      ),
      codexUsable: Array.some(entries, ({ provider }) => provider === ModelProvider.OpenAICodex),
    };

    const stored = yield* db.workspaceModelPoolStatus
      .findUnique({
        where: { organizationId },
        select: { claudeUsable: true, codexUsable: true },
      })
      .pipe(Effect.mapError(dbFailure));
    const current = Option.getOrElse(Option.fromNullable(stored), () => EMPTY_POOL_STATUS);
    const changed =
      current.claudeUsable !== status.claudeUsable || current.codexUsable !== status.codexUsable;

    yield* db.workspaceModelPoolStatus
      .upsert({
        where: { organizationId },
        create: { organizationId, ...status },
        update: status,
      })
      .pipe(
        Effect.mapError(dbFailure),
        Effect.when(() => changed),
      );

    yield* Effect.annotateCurrentSpan({
      "model_pool.entries": entries.length,
      "model_pool.claude_usable": status.claudeUsable,
      "model_pool.codex_usable": status.codexUsable,
      "model_pool.status_changed": changed,
    });

    return { ...status, changed };
  },
);
