import type { ReintersectAppDeveloperPrincipal } from "@reintersect/api/apps";
import {
  CurrentReintersectAppDeveloper,
  ReintersectAppBlockTreeSchema,
} from "@reintersect/api/apps";
import { validateBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import { Array, Duration, Effect, Match, ParseResult, Schema } from "effect";
import { consumeTokenBudget } from "#public/rateLimit";
import { isSafePathPart } from "#public/request";

export const CHECK_TREES_PER_PRINCIPAL = 60;

const CHECK_TREES_WINDOW = Duration.minutes(1);

const decodeAppTree = Schema.decodeUnknown(ReintersectAppBlockTreeSchema);

const principalKey = (developer: ReintersectAppDeveloperPrincipal) =>
  Match.value(developer).pipe(
    Match.when({ kind: "deploy" }, ({ appId, repository }) => `deploy:${appId}:${repository}`),
    Match.orElse(({ memberId }) => `member:${memberId}`),
  );

const malformedIssues = (error: ParseResult.ParseError) =>
  Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), ({ message, path }) => ({
    code: "malformed" as const,
    path: Array.filter(path, isSafePathPart),
    message,
  }));

export const consumeCheckBudget = Effect.gen(function* () {
  const developer = yield* CurrentReintersectAppDeveloper;

  yield* consumeTokenBudget({
    key: `apps:check-trees:${principalKey(developer)}`,
    limit: CHECK_TREES_PER_PRINCIPAL,
    window: CHECK_TREES_WINDOW,
    message: "Too many checks. Try again in a minute.",
    unavailableMessage: "Checking blocks is temporarily unavailable.",
  });
});

export const checkTreeIssues = Effect.fn("apps.check.treeIssues")(function* (tree: unknown) {
  return yield* decodeAppTree(tree).pipe(
    Effect.flatMap((decoded) => validateBlockUiDocument(decoded)),
    Effect.as([]),
    Effect.catchTags({
      ParseError: (error) => Effect.succeed(malformedIssues(error)),
      BlockUiInvalid: ({ issues }) =>
        Effect.succeed(
          Array.map(issues, ({ message, path, reason }) => ({ code: reason, path, message })),
        ),
    }),
  );
});
