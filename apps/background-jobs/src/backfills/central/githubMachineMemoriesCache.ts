import type { PlatformError } from "@effect/platform/Error";
import type { ParseError } from "effect/ParseResult";
import { KeyValueStore } from "@effect/platform";
import { makeRedisKeyValueStoreKey, RedisClientService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Schema } from "effect";

const GITHUB_MACHINE_MEMORIES_CACHE_TTL = Duration.days(14);

const AuthorKindsSchema = Schema.Struct({
  authors: Schema.Record({ key: Schema.String, value: Schema.Literal("machine", "human") }),
  complete: Schema.Boolean,
});

const PullRequestAuthorSchema = Schema.Union(
  Schema.Struct({ verdict: Schema.Literal("machine"), name: Schema.String }),
  Schema.Struct({ verdict: Schema.Literal("human") }),
);

const PullRequestAuthorsSchema = Schema.Struct({
  listedAt: Schema.Number,
  issueComments: AuthorKindsSchema,
  reviewComments: AuthorKindsSchema,
  reviews: AuthorKindsSchema,
  importVerdicts: Schema.Record({
    key: Schema.String,
    value: Schema.Literal("machine", "human", "unknown"),
  }),
  pullRequestAuthor: Schema.optional(PullRequestAuthorSchema),
});

export type PullRequestAuthor = typeof PullRequestAuthorSchema.Type;

export type PullRequestAuthors = typeof PullRequestAuthorsSchema.Type;

export interface PullRequestAuthorsKey {
  readonly organizationId: string;
  readonly externalRef: string;
}

const cacheKey = ({ organizationId, externalRef }: PullRequestAuthorsKey) =>
  `github-machine-memories::${organizationId}::${externalRef}`;

const unreadable = (error: PlatformError | ParseError) =>
  Effect.logWarning("Could not read cached GitHub pull request authors", {
    errorTag: error._tag,
  }).pipe(Effect.as(Option.none<PullRequestAuthors>()));

export const readPullRequestAuthors = Effect.fn("backfills.githubMachineMemories.readAuthors")(
  function* (key: PullRequestAuthorsKey) {
    const kv = yield* KeyValueStore.KeyValueStore;

    return yield* kv
      .forSchema(PullRequestAuthorsSchema)
      .get(cacheKey(key))
      .pipe(
        Effect.catchTags({
          BadArgument: unreadable,
          SystemError: unreadable,
          ParseError: unreadable,
        }),
      );
  },
);

interface WritePullRequestAuthorsOptions extends PullRequestAuthorsKey {
  readonly authors: PullRequestAuthors;
}

export const writePullRequestAuthors = Effect.fn("backfills.githubMachineMemories.writeAuthors")(
  function* ({ authors, ...key }: WritePullRequestAuthorsOptions) {
    const kv = yield* KeyValueStore.KeyValueStore;
    const redis = yield* RedisClientService;

    const stored = cacheKey(key);

    yield* kv.forSchema(PullRequestAuthorsSchema).set(stored, authors);
    yield* redis.expire(makeRedisKeyValueStoreKey(stored), GITHUB_MACHINE_MEMORIES_CACHE_TTL);
  },
  logAndIgnoreFailure({ label: "backfills.githubMachineMemories.writeAuthors" }),
);
